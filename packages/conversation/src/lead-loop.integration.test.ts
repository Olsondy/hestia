import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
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
import { createTask, getTask, readTaskEvents } from '../../tasks/src/service';
import { runTask } from '../../tasks/src/runner';
import { createService, enableModel, updateModel } from '../../model-registry/src/service';
import { updateEnterprise } from '../../model-registry/src/grants';
import { createMemberRequest } from '../../finish-requests/src/service';
import { readLeadConversation, startLeadConversation } from '../../finish-requests/src/conversation';
import { LEAD_INSTRUCTIONS_VERSION } from './lead-context';
import { LEAD_TOOL_CONTRACT_VERSION } from './lead-tools';
import { promptOf, scriptedModel, type ScriptedModel, type ScriptStep } from './lead-fixture';
import type { ConversationRunOptions } from './run';

// K06-2 (ADR-0020): a lead turn as a bounded multi-step tool loop with call records. Real PostgreSQL, the real task
// runner and a scripted local fake Chat Completions service (adapter level only; no real model).
const run = randomUUID().slice(0, 8), slug = `k062-${run}`, adminEmail = `k062-admin-${run}@example.test`, password = 'synthetic-k062-password-482!';
const schema = `k062_${randomUUID().replaceAll('-', '')}`, saved = process.env.HESTIA_SECRET_KEY;
const actor = { userId: null as unknown as string, email: `k062-actor-${run}@example.test` };
let producer: PgBoss, fake: ScriptedModel, serviceId = '', workspaceId = '', member = { userId: '' }, lead = { id: '', projectId: '' };

const floor = { finishIds: ['finish-f1-living-floor'], stoneId: 'demo-white-marble', tile: { lengthMm: 1200, widthMm: 1200 }, pattern: 'straight',
  border: { stoneId: 'demo-dark-gold', widthMm: 180 } };
const style = { softStyleId: demoSoftStyles[0].id, softChoices: [demoSoftStyles[1].id] };
const tool = (name: string, args: unknown = {}) => ({ name, args });
const revision = async () => (await pool.query('SELECT revision FROM projects WHERE id=$1', [lead.projectId])).rows[0].revision as number;
async function turn(message: string, script: ScriptStep[], options: ConversationRunOptions = {}) {
  fake.script.splice(0, fake.script.length, ...script);
  const task = await createTask(member, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(), expectedRevision: await revision(), message, referenceFrame: 'plan' }, producer);
  await runTask(task.id, { conversation: options });
  return getTask(member, lead.projectId, task.id);
}
const stepsOf = async (taskId: string) => (await pool.query('SELECT * FROM agent_steps WHERE task_id=$1 ORDER BY seq', [taskId])).rows;
const replyOf = async (taskId: string) => (await pool.query(`SELECT conversation->'response'->>'reply' AS reply FROM design_tasks WHERE id=$1`, [taskId])).rows[0].reply as string | null;

before(async () => {
  process.env.HESTIA_SECRET_KEY ||= randomBytes(32).toString('base64');
  producer = await initializeQueue(schema);
  await initializeRenderQueue();
  fake = await scriptedModel();
  const invitation = await createInvitation(adminEmail);
  await acceptInvitation(invitation.token, '合成企业成员', password);
  member = { userId: (await pool.query('SELECT id FROM hestia_auth_user WHERE email=$1', [adminEmail])).rows[0].id };
  workspaceId = (await createWorkspace({ kind: 'enterprise', slug, name: 'K06-2 合成企业', adminEmail })).workspace.id;
  await transaction(async client => { await addStones(client, workspaceId, demoStones); await addSoftStyles(client, workspaceId, demoSoftStyles); });
  serviceId = (await createService(actor, { name: `K06-2 服务-${run}`, protocol: 'chat', baseUrl: fake.base, apiKey: 'sk-k062-synthetic', timeoutSeconds: 20, concurrency: 5 })).id;
  const model = await enableModel(actor, serviceId, { modelId: `k062-${run}`, manual: true });
  await updateModel(actor, model.id, { maxOutput: 2000, price: { input: 100, output: 200 } });
  await pool.query("UPDATE models SET state='admitted' WHERE id=$1", [model.id]);
  await updateEnterprise(actor, workspaceId, { grants: [model.id], quota: null, concurrency: 2 });
  await pool.query('UPDATE workspace_models SET enabled=true, is_default=true WHERE workspace_id=$1', [workspaceId]);
  const created = await createMemberRequest(member, workspaceId, { operationId: randomUUID(), name: 'K06-2 合成线索', finishIds: ['finish-f1-living-floor', 'finish-f1-tv-wall'],
    stones: [{ stoneId: 'demo-white-marble', stoneVersion: 1 }] });
  lead = { id: created.id, projectId: created.projectId };
});
after(async () => {
  if (saved === undefined) delete process.env.HESTIA_SECRET_KEY; else process.env.HESTIA_SECRET_KEY = saved;
  await fake.close();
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

test('the tools run in order; a refused call goes back to the model, which corrects it, and the checked draft becomes a version', async () => {
  const sent = fake.requests.length;
  const task = await turn('客厅地面大气一点，白色大理石', [
    { tools: [tool('understand', { summary: '客厅地面要大气、白色', requirements: ['客厅地面', '白色大理石'] }), tool('search_stones', { query: '白' })] },
    { tools: [tool('choose_stones', { chosen: [{ stoneId: 'demo-white-marble', reason: '浅色通透' }], rejected: [{ name: '深色石材', reason: '客户要浅色' }] }),
      tool('set_tiling', { ...floor, tile: { lengthMm: 4000, widthMm: 4000 } })] },
    { tools: [tool('set_tiling', floor), tool('set_soft_style', style), tool('check_scheme', { name: '白色大气', summary: '白色大理石大板直铺加深色波打线' })] },
    { text: '客厅地面用白色大理石 1200 大板直铺，加深色波打线。' },
  ]);
  assert.equal(task.status, 'completed', JSON.stringify(task.error));
  assert.equal(task.conversation!.outcome!.kind, 'scheme_version');
  assert.equal(await replyOf(task.id), '客厅地面用白色大理石 1200 大板直铺，加深色波打线。');
  const steps = await stepsOf(task.id);
  assert.deepEqual(steps.map(s => `${s.kind}:${s.kind === 'tool' ? s.name : ''}:${s.status}`), [
    'model::ok', 'tool:understand:ok', 'tool:search_stones:ok', 'model::ok', 'tool:choose_stones:ok', 'tool:set_tiling:rejected',
    'model::ok', 'tool:set_tiling:ok', 'tool:set_soft_style:ok', 'tool:check_scheme:ok', 'model::ok']);
  assert.ok(steps[5].output.issues.some((i: { code: string }) => i.code === 'TILE_SIZE_OUT_OF_RANGE'));
  // The third call carried the refusal back to the model as a tool result.
  const third = fake.requests[sent + 2], results = JSON.stringify(third.messages.filter(m => m.role === 'tool'));
  assert.match(results, /TILE_SIZE_OUT_OF_RANGE/);
  // Call records: the full messages actually sent, the versions, and usage; every call reserved and settled once.
  const models = steps.filter(s => s.kind === 'model');
  models.forEach((step, index) => {
    const wire = fake.requests[sent + index].messages, recorded = step.input.messages as { role: string; content: unknown }[];
    assert.deepEqual([wire[0].role, wire[0].content], ['system', step.input.instructions]);
    assert.equal(wire[1].content, recorded[0].content, 'the lead prompt as sent');
    // The provider sends one wire message per tool result.
    assert.equal(wire.filter(m => m.role === 'tool').length, recorded.filter(m => m.role === 'tool').flatMap(m => m.content as unknown[]).length);
  });
  assert.ok(models.every(s => s.versions.instructionsVersion === LEAD_INSTRUCTIONS_VERSION && s.versions.toolContractVersion === LEAD_TOOL_CONTRACT_VERSION));
  assert.ok(models.every(s => s.input_tokens === 120 && s.output_tokens === 40 && s.model_call_id));
  const { rows: calls } = await pool.query('SELECT status, input_tokens FROM model_calls WHERE task_id=$1', [task.id]);
  assert.deepEqual(calls.map(c => [c.status, c.input_tokens]), models.map(() => ['settled', 120]));
  // Only the enterprise tools are offered; the stone catalog arrives through search_stones, not the prompt.
  assert.deepEqual(fake.requests[sent].tools!.map(t => t.function.name).sort(), ['check_scheme', 'choose_stones', 'forget', 'remember', 'search_stones', 'set_soft_style', 'set_tiling', 'understand']);
  assert.equal(promptOf(fake.requests[sent]).lead.stones, undefined);
  // K06-3: the design process replays from the start, in order, one step per tool call plus the render.
  const replay = (await readTaskEvents(member, lead.projectId, task.id, 0)).events.filter(e => e.type === 'step');
  assert.deepEqual(replay.map(e => `${e.data.kind}:${e.data.status}`), ['understand:done', 'select:done', 'select:done', 'tile:rejected', 'tile:done', 'furnish:done', 'check:done', 'render:done']);
  assert.deepEqual(replay[4].data.finishIds, ['finish-f1-living-floor']);
  assert.match(String(replay[3].data.summary), /没有写入/);
  assert.deepEqual((replay[2].data.picks as { mark: string }[]).map(p => p.mark), ['ok', 'no']);
  const [version] = (await readLeadConversation(member, workspaceId, lead.id))!.versions;
  assert.deepEqual([version.id, version.n, version.name, version.surfaceDesign.tilings[0].tile.length], [task.conversation!.outcome!.version!.id, 1, '白色大气', 1.2]);
});

test('limits end the turn with what is saved and say so: model calls, tool calls and time', async () => {
  const byCalls = await turn('出方案', [{ tools: [tool('set_tiling', { ...floor, stoneId: 'demo-beige-marble', tile: { lengthMm: 1800, widthMm: 900 } }), tool('set_soft_style', style)] },
    { tools: [tool('understand', { summary: '再想想', requirements: [] })] }], { leadLimits: { modelCalls: 2 } });
  assert.equal(byCalls.conversation!.outcome!.kind, 'scheme_version', 'the saved draft still becomes a version');
  assert.match(String(await replyOf(byCalls.id)), /模型调用上限（2 次）.*已保存为 v2/);
  const byTools = await turn('出方案', [{ tools: [tool('understand', { summary: '理解', requirements: [] }), tool('search_stones', {})] }], { leadLimits: { toolCalls: 1 } });
  assert.deepEqual((await stepsOf(byTools.id)).map(s => s.name).slice(1), ['understand']);
  assert.match(String(await replyOf(byTools.id)), /工具调用上限（1 次）/);
  const byTime = await turn('出方案', [{ tools: [tool('understand', { summary: '理解', requirements: [] })] }], { leadLimits: { ms: 1 } });
  assert.match(String(await replyOf(byTime.id)), /处理时间已达上限/);
  assert.equal((await stepsOf(byTime.id)).filter(s => s.kind === 'model').length, 1);
});

test('after an interruption between a saved model result and its tools, recovery neither calls the model again nor repeats a write', async () => {
  const sent = fake.requests.length;
  fake.script.splice(0, fake.script.length, { tools: [tool('understand', { summary: '理解', requirements: [] }), tool('set_soft_style', style)] }, { text: '好的。' });
  const task = await createTask(member, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(), expectedRevision: await revision(), message: '换软装', referenceFrame: 'plan' }, producer);
  await assert.rejects(runTask(task.id, { conversation: { afterModelPersisted: async () => { throw new Error('synthetic crash after the model result was saved'); } } }));
  assert.deepEqual((await stepsOf(task.id)).map(s => `${s.kind}:${s.status}`), ['model:ok']);
  await pool.query("UPDATE design_tasks SET lease_until = clock_timestamp() - interval '1 second' WHERE id=$1", [task.id]);
  await runTask(task.id);
  assert.equal((await getTask(member, lead.projectId, task.id)).status, 'completed');
  assert.equal(fake.requests.length - sent, 2, 'two model calls in all: the saved one was not repeated');
  assert.deepEqual((await stepsOf(task.id)).map(s => `${s.kind}:${s.name.startsWith('k062') ? '' : s.name}`), ['model:', 'tool:understand', 'tool:set_soft_style', 'model:']);
  const { rows: calls } = await pool.query('SELECT status FROM model_calls WHERE task_id=$1', [task.id]);
  assert.deepEqual(calls.map(c => c.status), ['settled', 'settled'], 'one reservation per model call, none for the retry');
});

test('when the quota runs out the loop stops and answers', async () => {
  const task = await turn('出方案', [{ tools: [tool('understand', { summary: '理解', requirements: [] })] }, { text: '不会走到这里' }],
    { afterModelPersisted: async () => { await pool.query('UPDATE workspace_model_settings SET monthly_quota=1 WHERE workspace_id=$1', [workspaceId]); } });
  await pool.query('UPDATE workspace_model_settings SET monthly_quota=NULL WHERE workspace_id=$1', [workspaceId]);
  assert.equal(task.status, 'completed');
  assert.match(String(await replyOf(task.id)), /额度/);
  assert.equal((await stepsOf(task.id)).filter(s => s.kind === 'model').length, 1);
});

test('a failed model call ends the turn as failed with nothing saved', async () => {
  const task = await turn('出方案', [{ status: 500 }]);
  assert.equal(task.status, 'failed');
  assert.equal(task.error!.message, '这一轮没有得到有效结果。');
  assert.deepEqual((await stepsOf(task.id)).map(s => `${s.kind}:${s.status}`), ['model:failed']);
});

test('memory: remembered from a member quote, carried to later calls, forgotten, written once on recovery, not carried into a new conversation', async () => {
  const nextTurn = async () => Number((await pool.query(`SELECT coalesce(max(t.turn), 0) + 1 AS n FROM design_tasks t JOIN conversations c ON c.id = t.conversation_id
    WHERE c.project_id=$1 AND c.archived_at IS NULL`, [lead.projectId])).rows[0].n);
  const memories = async () => (await pool.query("SELECT m.id, m.text, m.status FROM conversation_memories m JOIN conversations c ON c.id = m.conversation_id WHERE c.project_id=$1 ORDER BY m.created_at", [lead.projectId])).rows;
  let turnNo = await nextTurn();
  const said = await turn('客户说不要深色石材，太压抑', [{ tools: [tool('remember', { text: '客户不要深色石材', turn: turnNo, quote: '不要深色石材' }),
    tool('remember', { text: '客户喜欢新中式', turn: turnNo, quote: '推荐新中式' })] }, { text: '记住了。' }]);
  assert.deepEqual((await stepsOf(said.id)).filter(s => s.kind === 'tool').map(s => `${s.name}:${s.status}`), ['remember:ok', 'remember:rejected'], 'a quote not in the member message is refused');
  assert.deepEqual((await memories()).map(m => [m.text, m.status]), [['客户不要深色石材', 'active']]);
  assert.ok(!(await readTaskEvents(member, lead.projectId, said.id, 0)).events.some(e => e.type === 'step'), 'memory is not part of the design process');
  await turn('出个方案', [{ text: '好的。' }]);
  assert.match(promptOf(fake.requests.at(-1)!).memory, /客户不要深色石材（第 \d+ 轮）/);
  const [line] = await memories();
  await turn('客户改口了，深色也可以', [{ tools: [tool('forget', { memoryId: line.id.slice(0, 8), reason: '客户改口' })] }, { text: '已更新。' }]);
  await turn('再出一版', [{ text: '好的。' }]);
  assert.equal(promptOf(fake.requests.at(-1)!).memory, '', 'a forgotten line is no longer sent');
  // Recovery after the model result was saved: the memory is written once.
  turnNo = await nextTurn();
  fake.script.splice(0, fake.script.length, { tools: [tool('remember', { text: '客户要地暖友好的石材', turn: turnNo, quote: '地暖' })] }, { text: '好。' });
  const task = await createTask(member, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(), expectedRevision: await revision(), message: '家里有地暖', referenceFrame: 'plan' }, producer);
  await assert.rejects(runTask(task.id, { conversation: { afterModelPersisted: async () => { throw new Error('synthetic crash'); } } }));
  await pool.query("UPDATE design_tasks SET lease_until = clock_timestamp() - interval '1 second' WHERE id=$1", [task.id]);
  await runTask(task.id);
  assert.equal((await memories()).filter(m => m.text === '客户要地暖友好的石材').length, 1);
  await startLeadConversation(member, workspaceId, lead.id, { operationId: randomUUID() });
  await turn('新的开始', [{ text: '好的。' }]);
  assert.equal(promptOf(fake.requests.at(-1)!).memory, '', 'a new conversation starts without the old memory');
});
