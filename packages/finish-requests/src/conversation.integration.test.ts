import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';
import { pool, transaction } from '../../persistence/src/client';
import { acceptInvitation, createInvitation } from '../../identity/src/service';
import { createWorkspace } from '../../workspaces/src/service';
import { deleteWorkspace } from '../../workspaces/src/data';
import { addStones } from '../../finishes/src/catalog';
import { demoStones } from '../../finishes/src/demo-stones';
import { addSoftStyles } from '../../soft-styles/src/catalog';
import { demoSoftStyles } from '../../soft-styles/src/demo-styles';
import { initializeRenderQueue } from '../../renders/src/queue';
import { initializeQueue } from '../../tasks/src/queue';
import { appendConversationInput, cancelTask, createTask, getTask } from '../../tasks/src/service';
import { runTask } from '../../tasks/src/runner';
import { chunk } from '../../model-validation/src/protocol-fixture';
import { createService, enableModel, updateModel } from '../../model-registry/src/service';
import { updateEnterprise } from '../../model-registry/src/grants';
import { RECENT_TURNS } from '../../conversation/src/thread';
import { createMemberRequest } from './service';
import { readLeadConversation, startLeadConversation } from './conversation';

// K06-1 (ADR-0020): a lead's Agent conversation spans turns, one design task each. Real PostgreSQL, the real task
// runner and a local fake Chat Completions service (adapter level only; no real model).
const run = randomUUID().slice(0, 8), slug = `k061-${run}`, adminEmail = `k061-admin-${run}@example.test`, password = 'synthetic-k061-password-482!';
const schema = `k061_${randomUUID().replaceAll('-', '')}`, saved = process.env.HESTIA_SECRET_KEY;
const actor = { userId: null as unknown as string, email: `k061-actor-${run}@example.test` }, outsider = { userId: `k061-outsider-${randomUUID()}` };
let producer: PgBoss, server: Server, serviceId = '', workspaceId = '', member = { userId: '' }, lead = { id: '', projectId: '' };
let failNext = false;
const prompts: { recentTurns: { turn: number; message: string; reply: string | null; status: string }[]; userMessage: string }[] = [];
const revision = async () => (await pool.query('SELECT revision FROM projects WHERE id=$1', [lead.projectId])).rows[0].revision as number;
const message = async (text: string) => createTask(member, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(),
  expectedRevision: await revision(), message: text, referenceFrame: 'plan' }, producer);
async function say(text: string) {
  const task = await message(text);
  await runTask(task.id);
  return getTask(member, lead.projectId, task.id);
}
const openCount = async () => Number((await pool.query('SELECT count(*) FROM conversations WHERE project_id=$1 AND archived_at IS NULL', [lead.projectId])).rows[0].count);

before(async () => {
  process.env.HESTIA_SECRET_KEY ||= randomBytes(32).toString('base64');
  producer = await initializeQueue(schema);
  await initializeRenderQueue();
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    if (failNext) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":{"message":"synthetic outage"}}'); return; }
    const prompt = JSON.parse(body.messages?.find((m: { role: string }) => m.role === 'user')?.content ?? '{}');
    prompts.push(prompt);
    const reply = `收到：${prompt.userMessage}`;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    // K06-2: a lead turn ends when the model answers in text without calling tools.
    const parts = [chunk({ role: 'assistant', content: reply }), chunk({}, 'stop'),
      { id: 'k061', object: 'chat.completion.chunk', created: 1, model: 'synthetic-model', choices: [], usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130 } }];
    res.end(parts.map(c => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`;
  const invitation = await createInvitation(adminEmail);
  await acceptInvitation(invitation.token, '合成企业成员', password);
  member = { userId: (await pool.query('SELECT id FROM hestia_auth_user WHERE email=$1', [adminEmail])).rows[0].id };
  workspaceId = (await createWorkspace({ kind: 'enterprise', slug, name: 'K06-1 合成企业', adminEmail })).workspace.id;
  await transaction(async client => { await addStones(client, workspaceId, demoStones); await addSoftStyles(client, workspaceId, demoSoftStyles); });
  serviceId = (await createService(actor, { name: `K06-1 服务-${run}`, protocol: 'chat', baseUrl: base, apiKey: 'sk-k061-synthetic', timeoutSeconds: 20, concurrency: 5 })).id;
  const model = await enableModel(actor, serviceId, { modelId: `k061-${run}`, manual: true });
  await updateModel(actor, model.id, { maxOutput: 2000, price: { input: 100, output: 200 } });
  await pool.query("UPDATE models SET state='admitted' WHERE id=$1", [model.id]);
  await updateEnterprise(actor, workspaceId, { grants: [model.id], quota: null, concurrency: 2 });
  await pool.query('UPDATE workspace_models SET enabled=true, is_default=true WHERE workspace_id=$1', [workspaceId]);
  const created = await createMemberRequest(member, workspaceId, { operationId: randomUUID(), name: 'K06-1 合成线索', finishIds: ['finish-f1-living-floor'],
    stones: [{ stoneId: 'demo-white-marble', stoneVersion: 1 }] });
  lead = { id: created.id, projectId: created.projectId };
});
after(async () => {
  if (saved === undefined) delete process.env.HESTIA_SECRET_KEY; else process.env.HESTIA_SECRET_KEY = saved;
  await new Promise<void>(resolve => server.close(() => resolve()));
  try {
    await deleteWorkspace(slug, slug);
    await pool.query('DELETE FROM models WHERE service_id=$1', [serviceId]); await pool.query('DELETE FROM model_services WHERE id=$1', [serviceId]);
    await pool.query('DELETE FROM platform_audit WHERE actor=$1', [actor.email]);
    await pool.query('DELETE FROM hestia_invitation WHERE email=$1', [adminEmail]);
    await pool.query('DELETE FROM workspaces WHERE personal_user_id=$1', [member.userId]);
    await pool.query('DELETE FROM hestia_auth_user WHERE id=$1', [member.userId]);
    await pool.query(`DROP SCHEMA ${schema} CASCADE`);
  } finally { await pool.end(); }
});

test('each message is a new turn of the same conversation, and the model sees the earlier turns', async () => {
  assert.equal(await readLeadConversation(member, workspaceId, lead.id), null);
  const first = await say('客厅要大气一点');
  const second = await say('地面保持浅色');
  assert.deepEqual([first.status, second.status], ['completed', 'completed']);
  assert.equal(first.conversationId, second.conversationId);
  assert.deepEqual([first.turn, second.turn], [1, 2]);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(prompts.at(-1)!.recentTurns.map(t => [t.turn, t.message, t.reply, t.status]), [[1, '客厅要大气一点', '收到：客厅要大气一点', 'completed']]);
  const view = await readLeadConversation(member, workspaceId, lead.id);
  assert.deepEqual(view?.turns.map(t => [t.turn, t.conversation?.input.message]), [[1, '客厅要大气一点'], [2, '地面保持浅色']]);
  // A lead turn is never appended to; the next message is a new turn.
  await assert.rejects(appendConversationInput(member, lead.projectId, second.id, { operationId: randomUUID(), kind: 'message',
    expectedIntentVersion: 1, expectedRevision: await revision(), message: '再补一句' }, producer), { code: 'TASK_NOT_CONTINUABLE' });
});

test('a failed or cancelled turn stays in the conversation and the next message continues it', async () => {
  const before = (await readLeadConversation(member, workspaceId, lead.id))!;
  failNext = true;
  const failed = await say('背景墙换深色');
  failNext = false;
  assert.equal(failed.status, 'failed');
  const cancelled = await message('先别出图');
  assert.equal((await cancelTask(member, lead.projectId, cancelled.id)).status, 'cancelled');
  const next = await say('继续');
  assert.equal(next.conversationId, before.id);
  assert.deepEqual(prompts.at(-1)!.recentTurns.slice(-3).map(t => [t.message, t.status, t.reply]),
    [['地面保持浅色', 'completed', '收到：地面保持浅色'], ['背景墙换深色', 'failed', null], ['先别出图', 'cancelled', null]]);
  assert.equal(await openCount(), 1);
});

test(`only the last ${RECENT_TURNS} turns are sent to the model`, async () => {
  for (let i = 0; i < RECENT_TURNS; i++) await cancelTask(member, lead.projectId, (await message(`第 ${i} 条`)).id);
  const latest = await say('最新的一条');
  const sent = prompts.at(-1)!.recentTurns;
  assert.equal(sent.length, RECENT_TURNS);
  assert.deepEqual([sent[0].turn, sent.at(-1)!.turn], [latest.turn! - RECENT_TURNS, latest.turn! - 1]);
  assert.ok(!sent.some(t => t.message === '客厅要大气一点'));
});

test('one turn runs at a time; a new conversation archives the old one and starts without its context', async () => {
  const pending = await message('出一套方案');
  await assert.rejects(message('再来一条'), { code: 'TASK_ACTIVE', message: /正在处理上一条消息/ });
  await assert.rejects(startLeadConversation(member, workspaceId, lead.id, { operationId: randomUUID() }), { code: 'TASK_ACTIVE' });
  await runTask(pending.id);
  const old = (await readLeadConversation(member, workspaceId, lead.id))!;
  const operationId = randomUUID();
  const fresh = await startLeadConversation(member, workspaceId, lead.id, { operationId });
  assert.ok(fresh && fresh.id !== old.id && fresh.turns.length === 0);
  // Replaying the same request returns the same conversation instead of archiving again.
  assert.equal((await startLeadConversation(member, workspaceId, lead.id, { operationId }))?.id, fresh!.id);
  assert.equal(await openCount(), 1);
  const { rows: [archived] } = await pool.query('SELECT archived_at, archived_by FROM conversations WHERE id=$1', [old.id]);
  assert.ok(archived.archived_at); assert.equal(archived.archived_by, member.userId);
  const first = await say('换个思路，整体轻奢');
  assert.deepEqual([first.conversationId, first.turn], [fresh!.id, 1]);
  assert.deepEqual(prompts.at(-1)!.recentTurns, []);
});

test('a turn left waiting for input (made before conversations) does not block the next message', async () => {
  const task = await say('有个问题');
  await pool.query("UPDATE design_tasks SET status='waiting_input' WHERE id=$1", [task.id]);
  const next = await say('接着说');
  assert.equal(next.status, 'completed');
  assert.equal((await getTask(member, lead.projectId, task.id)).status, 'completed');
});

test('only members of the enterprise can read the conversation or start a new one', async () => {
  await assert.rejects(readLeadConversation(outsider, workspaceId, lead.id), { code: 'NOT_FOUND' });
  await assert.rejects(startLeadConversation(outsider, workspaceId, lead.id, { operationId: randomUUID() }), { code: 'NOT_FOUND' });
  await assert.rejects(createTask(outsider, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(), expectedRevision: await revision(),
    message: '越权', referenceFrame: 'plan' }, producer), { code: 'NOT_FOUND' });
});
