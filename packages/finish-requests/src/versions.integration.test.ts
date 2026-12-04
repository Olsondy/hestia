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
import { cancelTask, createTask, getTask } from '../../tasks/src/service';
import { runTask } from '../../tasks/src/runner';
import { promptOf, scriptedModel, type ScriptedModel, type ScriptStep } from '../../conversation/src/lead-fixture';
import { createService, enableModel, updateModel } from '../../model-registry/src/service';
import { updateEnterprise } from '../../model-registry/src/grants';
import type { VersionBaseInput } from '../../contracts/src/agent-schemes';
import { createMemberRequest, lockedRequest, view } from './service';
import { publishScheme } from './agent';
import { listLeadConversations, readLeadConversation, readLeadConversationById, startLeadConversation } from './conversation';
import { adoptSchemeVersion, readVersionScene, setCover } from './versions';
import { readCallRecords } from './calls';
import { runRender } from '../../renders/src/runner';
import { LocalPrivateFileStore } from '../../files/src/storage';
import type { CameraShot } from '../../contracts/src/renders';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

// K06-4 (ADR-0021, with K03's ADR-0019 checks): the working scheme of a lead conversation, saved as versions, and
// adoption as the only confirmation. Real PostgreSQL, the real task runner and a scripted local fake Chat Completions
// service driving the K06-2 tool loop (adapter level only; no real model). Renders are queued, not executed.
const run = randomUUID().slice(0, 8), slug = `k064-${run}`, adminEmail = `k064-admin-${run}@example.test`, password = 'synthetic-k064-password-482!';
const schema = `k064_${randomUUID().replaceAll('-', '')}`, saved = process.env.HESTIA_SECRET_KEY;
const actor = { userId: null as unknown as string, email: `k064-actor-${run}@example.test` }, outsider = { userId: `k064-outsider-${randomUUID()}` };
const requested = ['finish-f1-living-floor', 'finish-f1-tv-wall', 'finish-f1-stair'];
let producer: PgBoss, fake: ScriptedModel, serviceId = '', workspaceId = '', member = { userId: '' }, lead = { id: '', projectId: '' };

const white = { finishIds: ['finish-f1-living-floor'], stoneId: 'demo-white-marble', tile: { lengthMm: 1200, widthMm: 1200 }, pattern: 'straight', border: { stoneId: 'demo-dark-gold', widthMm: 180 } };
const wall = { finishIds: ['finish-f1-tv-wall'], stoneId: 'demo-grey-woodgrain', tile: { lengthMm: 1200, widthMm: 600 }, pattern: 'running-bond' };
const beige = { ...white, stoneId: 'demo-beige-marble', tile: { lengthMm: 1800, widthMm: 900 }, border: undefined };
const style = { softStyleId: demoSoftStyles[0].id, softChoices: [demoSoftStyles[1].id] };
const call = (name: string, args: unknown) => ({ name, args });
/** The model sets these tilings (and soft style), checks, then answers. */
const change = (tilings: unknown[], soft: unknown = style): ScriptStep[] => [{ tools: [...tilings.map(t => call('set_tiling', t)), ...soft ? [call('set_soft_style', soft)] : [],
  call('check_scheme', { name: '暖白大气', summary: '白色大理石大板直铺、深色波打线' })] }, { text: '按要求调整好了。' }];
const revision = async () => (await pool.query('SELECT revision FROM projects WHERE id=$1', [lead.projectId])).rows[0].revision as number;
async function turn(script: ScriptStep[], base?: VersionBaseInput, message = '客厅大气一点') {
  fake.script.splice(0, fake.script.length, ...script);
  const task = await createTask(member, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(), expectedRevision: await revision(), message, referenceFrame: 'plan',
    ...base ? { base } : {} }, producer);
  await runTask(task.id);
  return getTask(member, lead.projectId, task.id);
}
const replyOf = async (taskId: string) => (await pool.query(`SELECT conversation->'response'->>'reply' AS reply FROM design_tasks WHERE id=$1`, [taskId])).rows[0].reply as string;
const conversation = async () => (await readLeadConversation(member, workspaceId, lead.id))!;
const customerSchemes = () => transaction(async client => (await view(client, await lockedRequest(client, lead.id), 'customer')).schemes.map(s => s.id));
const customerViews = () => transaction(async client => (await view(client, await lockedRequest(client, lead.id), 'customer')).schemes);
let store: LocalPrivateFileStore, directory = '', png: Buffer;
const adopt = (versionId: string, operationId = randomUUID()) => adoptSchemeVersion(member, workspaceId, lead.id, versionId, { operationId });

before(async () => {
  process.env.HESTIA_SECRET_KEY ||= randomBytes(32).toString('base64');
  directory = await mkdtemp(path.join(os.tmpdir(), 'hestia-k069-')); store = new LocalPrivateFileStore(directory);
  png = await sharp({ create: { width: 64, height: 40, channels: 4, background: '#b2bca0' } }).png().toBuffer();
  producer = await initializeQueue(schema);
  await initializeRenderQueue();
  fake = await scriptedModel();
  const invitation = await createInvitation(adminEmail);
  await acceptInvitation(invitation.token, '合成企业成员', password);
  member = { userId: (await pool.query('SELECT id FROM hestia_auth_user WHERE email=$1', [adminEmail])).rows[0].id };
  workspaceId = (await createWorkspace({ kind: 'enterprise', slug, name: 'K06-4 合成企业', adminEmail })).workspace.id;
  await transaction(async client => { await addStones(client, workspaceId, demoStones); await addSoftStyles(client, workspaceId, demoSoftStyles); });
  serviceId = (await createService(actor, { name: `K06-4 服务-${run}`, protocol: 'chat', baseUrl: fake.base, apiKey: 'sk-k064-synthetic', timeoutSeconds: 20, concurrency: 5 })).id;
  const model = await enableModel(actor, serviceId, { modelId: `k064-${run}`, manual: true });
  await updateModel(actor, model.id, { maxOutput: 2000, price: { input: 100, output: 200 } });
  await pool.query("UPDATE models SET state='admitted' WHERE id=$1", [model.id]);
  await updateEnterprise(actor, workspaceId, { grants: [model.id], quota: null, concurrency: 2 });
  await pool.query('UPDATE workspace_models SET enabled=true, is_default=true WHERE workspace_id=$1', [workspaceId]);
  const created = await createMemberRequest(member, workspaceId, { operationId: randomUUID(), name: 'K06-4 合成线索', finishIds: requested,
    stones: [{ stoneId: 'demo-white-marble', stoneVersion: 1 }] });
  lead = { id: created.id, projectId: created.projectId };
});
after(async () => {
  if (saved === undefined) delete process.env.HESTIA_SECRET_KEY; else process.env.HESTIA_SECRET_KEY = saved;
  await fake.close();
  await rm(directory, { recursive: true, force: true });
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

test('a turn that changes the scheme makes v1 with a queued render; the space and the customer\'s schemes stay as they were', async () => {
  const [before, schemesBefore] = [await revision(), (await customerSchemes()).length];
  const task = await turn([{ tools: [call('search_stones', {})] }, ...change([white, wall])]);
  assert.equal(task.status, 'completed', JSON.stringify(task.error));
  assert.deepEqual([task.conversation!.outcome!.kind, task.conversation!.outcome!.version?.n], ['scheme_version', 1]);
  const prompt = promptOf(fake.requests.at(-3)!);
  assert.equal(prompt.baseScheme, null, 'the first turn starts from the blank space');
  const finishes = (prompt.lead.spaces as { room: string; finishes: { id: string; part: string; requested?: boolean; roles?: string[] }[] }[]).flatMap(s => s.finishes.map(f => ({ ...f, room: s.room })));
  assert.ok(finishes.some(f => f.id === 'finish-f1-living-floor' && f.requested), 'the requested finishes are marked');
  assert.ok(finishes.some(f => f.room === '一层老人房' && f.part === '南墙' && f.roles?.includes('床头背景墙')), 'walls by room and side, tagged from the furniture (ADR-0026)');
  assert.ok(!/price|单价/.test(JSON.stringify(fake.requests.at(-2)!.messages)));
  const [v1] = (await conversation()).versions;
  assert.deepEqual([v1.n, v1.base, v1.stale, v1.render?.status, v1.softStyle?.id], [1, null, false, 'queued', demoSoftStyles[0].id]);
  assert.deepEqual(v1.diff.finishes.map(f => [f.finishId, f.before]).sort(), [['finish-f1-living-floor', null], ['finish-f1-tv-wall', null]]);
  const { rows: [render] } = await pool.query("SELECT source->>'kind' AS kind, source->'shot' AS shot, output FROM project_renders WHERE id=$1", [v1.render!.id]);
  assert.deepEqual([render.kind, render.shot, render.output], ['scheme-candidate', null, { quality: 'ultra', width: 2560, format: 'webp' }],
    'K06-9: one still from the default shot, its output settings recorded');
  assert.match(v1.render!.camera ?? '', /^preset:interior-/, 'K06-5: the default camera key, for the split-line comparison');
  assert.deepEqual([await revision(), (await customerSchemes()).length], [before, schemesBefore]);
  assert.ok((await readVersionScene(member, workspaceId, lead.id, v1.id)).rooms.length > 0);
  await assert.rejects(readVersionScene(outsider, workspaceId, lead.id, v1.id), { code: 'NOT_FOUND' });
});

test('no version for a question, the same result, a refused change or a stopped turn; the outcome says why', async () => {
  const asked = await turn([{ text: '客厅地面现在是白色大理石。' }], undefined, '客厅现在用的什么石材？');
  assert.equal(asked.conversation!.outcome!.kind, 'answer');
  assert.equal(asked.conversation!.outcome!.note, undefined, 'a question carries no conclusion');
  assert.equal(await replyOf(asked.id), '客厅地面现在是白色大理石。', 'the conclusion stays out of the model reply');
  const same = await turn(change([white]));
  assert.equal(same.conversation!.outcome!.kind, 'no_change');
  assert.equal(same.conversation!.outcome!.note, '结果和 v1 相同');
  const refused = await turn([{ tools: [call('set_tiling', { ...white, stoneId: 'another-enterprise-stone' })] }, { text: '这块石材不在目录里。' }]);
  assert.equal(refused.conversation!.outcome!.kind, 'answer', 'a refused call changes nothing');
  assert.equal(refused.conversation!.outcome!.note, undefined);
  fake.script.splice(0, fake.script.length, ...change([beige]));
  const stopped = await createTask(member, lead.projectId, { protocol: 'conversation-v1', operationId: randomUUID(), expectedRevision: await revision(), message: '换米黄', referenceFrame: 'plan' }, producer);
  await cancelTask(member, lead.projectId, stopped.id); await runTask(stopped.id);
  assert.equal((await conversation()).versions.length, 1);
});

test('continuing from v1 after v2 gives v3 based on v1, with the difference from v1', async () => {
  const v2 = await turn(change([beige]));
  assert.equal(v2.conversation!.outcome!.version?.n, 2);
  assert.match(promptOf(fake.requests.at(-2)!).baseScheme.label, /^v1$/);
  const v3 = await turn(change([{ ...wall, stoneId: 'demo-white-marble', pattern: 'straight' }]), { kind: 'version', n: 1 }, '背景墙换白色');
  assert.equal(v3.conversation!.outcome!.version?.n, 3);
  const version = (await conversation()).versions.find(v => v.n === 3)!;
  assert.deepEqual(version.base, { kind: 'version', n: 1 });
  assert.deepEqual(version.diff.finishes.map(f => f.finishId), ['finish-f1-tv-wall'], 'only the wall differs from v1; the floor stays white as in v1');
  assert.equal(version.surfaceDesign.tilings.find(t => t.finishId === 'finish-f1-living-floor')?.stoneId, 'demo-white-marble');
  await assert.rejects(turn([], { kind: 'version', n: 9 }), { code: 'BASE_NOT_FOUND' });
});

test('adopting: the first makes a pending scheme, again while pending updates it, after publishing adds a new one', async () => {
  const { versions } = await conversation(), [v1, v2, v3] = versions, schemes = () => customerSchemes();
  const operationId = randomUUID();
  const first = await adopt(v2.id, operationId), pending = first.schemes.find(s => s.pendingReview)!;
  assert.deepEqual([pending.revision, pending.surfaceDesign.tilings.find(t => t.finishId === 'finish-f1-living-floor')?.stoneId], [1, 'demo-beige-marble']);
  assert.ok(!(await schemes()).includes(pending.id), 'customers do not see a pending scheme');
  assert.equal((await adopt(v2.id, operationId)).schemes.length, first.schemes.length, 'the same operation counts once');
  assert.deepEqual((await conversation()).adopted, { n: 2, schemeId: pending.id });
  const updated = (await adopt(v3.id)).schemes.find(s => s.id === pending.id)!;
  assert.deepEqual([updated.revision, updated.pendingReview, (await conversation()).adopted?.n], [2, true, 3]);
  await publishScheme(member, workspaceId, lead.id, pending.id, { operationId: randomUUID() });
  assert.ok((await schemes()).includes(pending.id));
  const after = await adopt(v1.id), added = after.schemes.find(s => s.pendingReview)!;
  assert.notEqual(added.id, pending.id, 'a published scheme stays as customers see it');
  assert.equal(after.schemes.find(s => s.id === pending.id)?.revision, 2);
  assert.deepEqual((await conversation()).adopted, { n: 1, schemeId: added.id });
});

test('K06-9: a member frames the cover in 3D; the new still replaces the old once done and carries into adoption', async () => {
  const shot: CameraShot = { view: { mode: 'level', levelId: 'demo-villa-level-1' }, position: [2, 1.5, 3], target: [0, 1.2, 0], fov: 50, aspect: 1.8,
    presentation: 'interior', lighting: 'day' };
  const cover = (kind: 'scheme' | 'version', id: string, value = shot) => setCover(member, workspaceId, lead.id, { operationId: randomUUID(), target: { kind, id }, shot: value });
  // v1: its adoption into the pending scheme stays the latest, as the history test below expects.
  const { versions } = await conversation(), v1 = versions[0], before = v1.render!.id;
  await cover('version', v1.id);
  let now = (await conversation()).versions[0];
  assert.deepEqual([now.render?.id, now.nextCover?.status], [before, 'queued'], 'the old still stays until the new one is done');
  const { rows: [queued] } = await pool.query("SELECT source->'shot' AS shot, (SELECT snapshot FROM project_renders WHERE id=$2) = snapshot AS same FROM project_renders WHERE id=$1",
    [now.nextCover!.id, before]);
  assert.deepEqual([queued.shot, queued.same], [shot, true], 'the same frozen scene from the framed camera');
  await runRender(now.nextCover!.id, { store, render: async (...args) => { assert.deepEqual(args[4]?.shot, shot); return png; } });
  now = (await conversation()).versions[0];
  assert.equal(now.nextCover, null); assert.notEqual(now.render?.id, before, 'the framed still is the cover once done');
  assert.match(now.render?.camera ?? '', /^shot:/, 'K06-5: a framed cover no longer shares the default camera');
  // Adopting the version renders the lead scheme from the same camera and keeps it for later revisions.
  const adopted = (await adopt(v1.id)).schemes.find(s => s.pendingReview)!;
  const { rows: [scheme] } = await pool.query("SELECT s.cover_shot, r.source->'shot' AS shot FROM finish_schemes s JOIN project_renders r ON r.id = s.render_id WHERE s.id=$1", [adopted.id]);
  assert.deepEqual([scheme.cover_shot, scheme.shot], [shot, shot]);
  // Customers keep the published scheme's still until its new cover is done.
  const published = (await customerViews()).find(s => !s.pendingReview)!, old = published.render!.id;
  await cover('scheme', published.id, { ...shot, lighting: 'night' });
  assert.equal((await customerViews()).find(s => s.id === published.id)!.render!.id, old);
  const { rows: [{ next }] } = await pool.query('SELECT next_render_id AS next FROM finish_schemes WHERE id=$1', [published.id]);
  await runRender(next, { store, render: async () => png });
  assert.equal((await customerViews()).find(s => s.id === published.id)!.render!.id, next);
  await assert.rejects(setCover(outsider, workspaceId, lead.id, { operationId: randomUUID(), target: { kind: 'scheme', id: published.id }, shot }), { code: 'NOT_FOUND' });
});

test('K06-8: 处理详情 gives enterprise admins the business content and 平台支持 also the instructions; other enterprises are refused', async () => {
  const open = await conversation(), task = open.turns[0], summary = open.calls[task.id];
  assert.ok(summary.models >= 2 && summary.tools >= 3, JSON.stringify(summary));
  const support = { userId: `k068-support-${run}`, support: workspaceId };
  const { task: turn, records } = await readCallRecords(support, workspaceId, lead.id, task.id);
  assert.deepEqual([records.filter(r => r.kind === 'model').length, records.filter(r => r.kind === 'tool').length, records.reduce((sum, r) => sum + (r.elapsedMs ?? 0), 0)],
    [summary.models, summary.tools, summary.ms], '处理详情 counts the same records');
  const model = records.find(r => r.kind === 'model')!, tool = records.find(r => r.kind === 'tool')!;
  assert.ok(Array.isArray((model.input as { messages: unknown[] }).messages) && (model.versions as { instructionsVersion: string }).instructionsVersion);
  assert.ok(model.usage && tool.modelSeq === model.seq && tool.input && turn.turn === 1);
  // The steps members see name the tool behind each step.
  assert.ok(open.steps[task.id].some(e => e.data.tool === 'set_tiling'));
  const slim = await readCallRecords(member, workspaceId, lead.id, task.id);
  assert.equal(slim.raw, false);
  const strip = (r: typeof records[number]) => r.kind === 'model' ? { ...r, input: { ...r.input as object, instructions: null }, versions: null } : r;
  assert.deepEqual(slim.records, records.map(strip), 'admins get everything but our instructions and versions');
  assert.ok(Array.isArray((slim.records.find(r => r.kind === 'model')!.input as { messages: unknown[] }).messages));
  await assert.rejects(readCallRecords({ userId: support.userId, support: randomUUID() }, workspaceId, lead.id, task.id), { code: 'NOT_FOUND' });
  await assert.rejects(readCallRecords(outsider, workspaceId, lead.id, task.id), { code: 'NOT_FOUND' });
  await assert.rejects(readCallRecords(support, workspaceId, lead.id, randomUUID()), { code: 'NOT_FOUND' });
});

test('adoption is refused after the space changed, for an archived conversation, and for outsiders', async () => {
  const [v1] = (await conversation()).versions;
  await pool.query('UPDATE projects SET revision=revision+1 WHERE id=$1', [lead.projectId]);
  try {
    assert.equal((await conversation()).versions[0].stale, true);
    await assert.rejects(adopt(v1.id), { code: 'VERSION_STALE' });
  } finally { await pool.query('UPDATE projects SET revision=revision-1 WHERE id=$1', [lead.projectId]); }
  await assert.rejects(adoptSchemeVersion(outsider, workspaceId, lead.id, v1.id, { operationId: randomUUID() }), { code: 'NOT_FOUND' });
  await startLeadConversation(member, workspaceId, lead.id, { operationId: randomUUID() });
  assert.deepEqual((await conversation()).versions, [], 'a new conversation starts without versions');
  await assert.rejects(adopt(v1.id), { code: 'VERSION_ARCHIVED' });
  const fresh = await turn(change([white], null), undefined, '只铺客厅地面');
  assert.equal(fresh.conversation!.outcome!.kind, 'no_change', 'a blank start without a soft style is incomplete');
  assert.equal(fresh.conversation!.outcome!.note, '草稿不完整');
});

test('history: archived conversations newest first with turns and outcome; read-only reading; lead schemes trace back to their turn', async () => {
  const restart = () => startLeadConversation(member, workspaceId, lead.id, { operationId: randomUUID() });
  const noScheme = (await conversation()).id;
  await restart();
  const unadopted = (await conversation()).id;
  await turn(change([white]), undefined, '客厅换白色');
  await restart();
  const open = await conversation();
  const made = await turn(change([wall]), undefined, '电视墙用木纹石');
  await adopt(made.conversation!.outcome!.version!.id);

  const list = await listLeadConversations(member, workspaceId, lead.id), first = list.at(-1)!;
  assert.deepEqual(list.map(c => c.id).slice(0, 2), [unadopted, noScheme], 'newest first; the open conversation is not listed');
  assert.ok(!list.some(c => c.id === open.id));
  const count = async (id: string) => Number((await pool.query('SELECT count(*) FROM design_tasks WHERE conversation_id=$1', [id])).rows[0].count);
  const none = list.find(c => c.id === noScheme)!;
  assert.deepEqual([none.title, none.turns, none.versions, none.adopted], ['只铺客厅地面', 1, 0, null], 'no scheme');
  assert.deepEqual([list[0].title, list[0].turns, list[0].versions, list[0].adopted], ['客厅换白色', 1, 1, null], 'made a version, never adopted');
  assert.equal(first.turns, await count(first.id));
  assert.ok(first.endedAt && first.startedAt <= first.endedAt);

  // The first conversation: v2 adopted as a pending scheme, updated to v3, published; then v1 adopted as a new scheme.
  const lead_ = await transaction(async client => view(client, await lockedRequest(client, lead.id), 'member'));
  const letter = (id: string) => String.fromCharCode(64 + lead_.schemes.find(s => s.id === id)!.ordinal);
  const old = (await readLeadConversationById(member, workspaceId, lead.id, first.id))!;
  const traced = lead_.schemes.filter(s => s.agentOrigin && !s.agentOrigin.current);
  assert.deepEqual(traced.map(s => s.agentOrigin!.n).sort(), [1, 3], 'the updated scheme traces to v3, its latest adoption; the other to v1');
  const byV1 = traced.find(s => s.agentOrigin!.n === 1)!, byV3 = traced.find(s => s.agentOrigin!.n === 3)!;
  assert.deepEqual(first.adopted, { n: 1, scheme: letter(byV1.id) }, 'the list shows the latest adoption');
  const turnOf = (n: number) => old.turns.find(t => t.id === old.versions.find(v => v.n === n)!.taskId)!.turn;
  assert.deepEqual([byV3.agentOrigin!.conversationId, byV3.agentOrigin!.turn, byV3.agentOrigin!.taskId], [first.id, turnOf(3), old.versions[2].taskId]);
  assert.equal(byV1.agentOrigin!.turn, turnOf(1));
  const current = lead_.schemes.find(s => s.agentOrigin?.current)!;
  assert.deepEqual([current.agentOrigin!.conversationId, current.agentOrigin!.n], [open.id, 1], 'a scheme from the open conversation traces there');
  const customer = await transaction(async client => view(client, await lockedRequest(client, lead.id), 'customer'));
  assert.ok(customer.schemes.every(s => !s.agentOrigin), 'customers never see where a scheme came from');

  assert.deepEqual([old.archived, old.versions.length, old.turns.length], [true, 3, first.turns]);
  assert.ok(old.steps[old.versions[0].taskId]?.some(e => e.data.kind === 'tile'), 'each turn keeps its design process');
  await assert.rejects(adopt(old.versions[0].id), { code: 'VERSION_ARCHIVED' }, 'a version of an archived conversation can only be looked at');
  assert.ok((await readVersionScene(member, workspaceId, lead.id, old.versions[0].id)).rooms.length > 0, 'but its scene can still be read');
  assert.equal((await readLeadConversationById(member, workspaceId, lead.id, open.id))!.archived, false);
  await assert.rejects(readLeadConversationById(outsider, workspaceId, lead.id, first.id), { code: 'NOT_FOUND' });
  await assert.rejects(listLeadConversations(outsider, workspaceId, lead.id), { code: 'NOT_FOUND' });
  await assert.rejects(readLeadConversationById(member, workspaceId, lead.id, randomUUID()), { code: 'NOT_FOUND' });
});
