import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pool, transaction } from '../../persistence/src/client';
import { auth } from '../../identity/src/auth';
import { acceptInvitation, createInvitation } from '../../identity/src/service';
import { addStones } from '../../finishes/src/catalog';
import { demoStones } from '../../finishes/src/demo-stones';
import { initializeRenderQueue } from '../../renders/src/queue';
import { createWorkspace, listMembers, setMember } from '../../workspaces/src/service';
import { addWorkspaceDomain } from '../../workspaces/src/domains';
import { deleteWorkspace } from '../../workspaces/src/data';
import { grantPlatformAdmin, revokePlatformAdmin } from './service';

// AM06 (ADR-0018 supplement): a super administrator signs in on an enterprise's domain and looks into its workbench
// as 平台支持 — reads like an admin, every write refused on the server (403 READ_ONLY_SUPPORT), never a member, each
// entry audited and listed in the enterprise's 访问记录, gone the moment the grant is revoked. HTTP handlers + PostgreSQL.

const run = randomUUID().slice(0, 8), slug = `am06-${run}`, host = `${slug}.example.test`;
// Same scheme as BETTER_AUTH_URL: state-changing requests are trusted only from it (identity/origins).
const scheme = new URL(process.env.BETTER_AUTH_URL!).protocol;
const password = 'synthetic-am06-password-264!';
const emails = { admin: `am06-admin-${run}@example.test`, member: `am06-member-${run}@example.test`, ops: `am06-ops-${run}@example.test`, platform: `am06-platform-${run}@example.test` };
type Who = keyof typeof emails;
const cookies = {} as Record<Who, string>;
const apiRoot = fileURLToPath(new URL('../../../apps/web/app/api/', import.meta.url));
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
// Workbench reads 平台支持 may use (GET); every other handler must refuse it.
const READS = new Set(['workspaces/by-slug/[slug]', 'workspaces/[workspaceId]', 'workspaces/[workspaceId]/leads', 'workspaces/[workspaceId]/leads/[requestId]/conversation',
  'workspaces/[workspaceId]/leads/[requestId]/conversations', 'workspaces/[workspaceId]/leads/[requestId]/conversations/[conversationId]',
  'workspaces/[workspaceId]/leads/[requestId]/tasks/[taskId]/calls',
  'workspaces/[workspaceId]/leads/[requestId]/versions/[versionId]/scene', 'workspaces/[workspaceId]/leads/[requestId]/schemes/[schemeId]/scene',
  'workspaces/[workspaceId]/catalog', 'workspaces/[workspaceId]/models', 'workspaces/[workspaceId]/usage', 'workspaces/[workspaceId]/support-visits',
  'projects/[id]/tasks', 'projects/[id]/tasks/[taskId]', 'projects/[id]/tasks/[taskId]/events', 'projects/[id]/floorplan-imports/[importId]',
  'projects/[id]/floorplan-imports/[importId]/source', 'projects/[id]/renders/[renderId]', 'projects/[id]/renders/[renderId]/content']);
// Routes that never act for a signed-in caller: sign-in itself, registration and invitations, public catalogs and share
// previews; and the session itself (checked in the first test).
const PUBLIC = new Set(['auth/[...all]', 'session', 'register', 'invitations/accept', 'catalog', 'styles/catalog', 'client/[entry]/catalog', 'share/[code]',
  'share/[code]/schemes/[schemeId]/image', 'share/[code]/schemes/[schemeId]/scene']);
let ids: Record<string, string> = {};

const cookieOf = (response: Response) => response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
type Handler = (request: Request, context: never) => Promise<Response>;
async function call(handler: Handler, method: string, cookie: string, params: Record<string, string>, payload: unknown = { operationId: randomUUID() }, url = `${scheme}//${host}/api/test`) {
  const headers: Record<string, string> = { Host: host, Origin: `${scheme}//${host}`, 'X-Real-IP': `10.6.${randomInt(0, 255)}.${randomInt(1, 255)}` };
  if (cookie) headers.Cookie = cookie;
  const hasBody = method !== 'GET' && method !== 'DELETE';
  if (hasBody) headers['Content-Type'] = 'application/json';
  const response = await handler(new Request(url, { method, headers, body: hasBody ? JSON.stringify(payload) : undefined }), { params: Promise.resolve(params) } as never);
  const body = response.headers.get('content-type')?.includes('json') ? await response.json().catch(() => null) : null;
  if (!body) await response.body?.cancel().catch(() => {});
  return { status: response.status, code: (body?.error?.code as string | undefined) ?? null, body };
}
async function routes(dir = apiRoot): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await routes(full));
    else if (entry.name === 'route.ts') found.push(path.relative(apiRoot, dir).split(path.sep).join('/'));
  }
  return found.sort();
}
const paramsOf = (route: string) => Object.fromEntries([...route.matchAll(/\[(?:\.\.\.)?([A-Za-z]+)\]/g)].map(([, name]) => [name, ids[name] ?? randomUUID()]));
const route = (name: string) => import(pathToFileURL(path.join(apiRoot, name, 'route.ts')).href) as Promise<Record<string, Handler>>;
const auditCount = async () => Number((await pool.query(`SELECT count(*) FROM platform_audit WHERE action='support_enter' AND target=$1`, [slug])).rows[0].count);

before(async () => {
  await initializeRenderQueue();
  for (const who of Object.keys(emails) as Who[]) {
    await acceptInvitation((await createInvitation(emails[who])).token, `合成${who}`, password);
    cookies[who] = cookieOf(await auth.api.signInEmail({ body: { email: emails[who], password }, asResponse: true }));
  }
  const workspaceId = (await createWorkspace({ kind: 'enterprise', slug, name: '平台支持测试企业', adminEmail: emails.admin })).workspace.id;
  await transaction(client => addStones(client, workspaceId, demoStones));
  await addWorkspaceDomain(slug, host);
  const adminId = (await pool.query('SELECT id FROM hestia_auth_user WHERE email=$1', [emails.admin])).rows[0].id;
  await setMember({ userId: adminId }, workspaceId, { email: emails.member, role: 'member' });
  await grantPlatformAdmin(emails.ops, 'super');
  await grantPlatformAdmin(emails.platform, 'platform');
  const leads = await route('workspaces/[workspaceId]/leads');
  const created = await call(leads.POST, 'POST', cookies.admin, { workspaceId }, { operationId: randomUUID(), name: '演示方案', finishIds: ['finish-f1-living-floor', 'finish-f1-stair'],
    stones: [{ stoneId: 'demo-white-marble', stoneVersion: 1 }, { stoneId: 'demo-beige-marble', stoneVersion: 1 }] }), lead = created.body?.lead;
  assert.ok(lead?.id, `the enterprise has a lead: ${JSON.stringify(created)}`);
  const projectId = (await pool.query('SELECT project_id FROM finish_requests WHERE id=$1', [lead.id])).rows[0].project_id;
  ids = { workspaceId, slug, entry: slug, requestId: lead.id, schemeId: lead.schemes[0].id, renderId: lead.schemes[0].render.id, id: projectId };
});
after(async () => {
  try {
    await deleteWorkspace(slug, slug).catch(e => { if (e.code !== 'NOT_FOUND') throw e; });
    const users = (await pool.query('SELECT id FROM hestia_auth_user WHERE email=ANY($1)', [Object.values(emails)])).rows.map(r => r.id);
    await pool.query('DELETE FROM platform_audit WHERE target=ANY($1)', [[slug, ...Object.values(emails)]]);
    await pool.query('DELETE FROM workspaces WHERE personal_user_id=ANY($1)', [users]);
    await pool.query('DELETE FROM hestia_invitation WHERE email=ANY($1)', [Object.values(emails)]);
    await pool.query('DELETE FROM hestia_auth_user WHERE id=ANY($1)', [users]);
  } finally { await pool.end(); }
});

test('a super administrator is signed in on the enterprise domain as 平台支持, for the workbench only', async () => {
  const session = await route('session');
  const workbench = await call(session.GET, 'GET', cookies.ops, {}, undefined, `${scheme}//${host}/api/session?for=workbench`);
  assert.equal(workbench.body.user.email, emails.ops);
  assert.equal(workbench.body.support, true);
  // The H5 client on the same domain keeps reading it as signed out.
  assert.equal((await call(session.GET, 'GET', cookies.ops, {}, undefined, `${scheme}//${host}/api/session`)).body.user, null);
  const entry = await call((await route('workspaces/by-slug/[slug]')).GET, 'GET', cookies.ops, { slug });
  assert.equal(entry.status, 200);
  assert.equal(entry.body.workspace.support, true);
  assert.equal(entry.body.workspace.role, 'admin');
  // Not a member, and not listed as one.
  const adminId = (await pool.query('SELECT id FROM hestia_auth_user WHERE email=$1', [emails.admin])).rows[0].id;
  assert.deepEqual((await listMembers({ userId: adminId }, ids.workspaceId)).map(m => m.email).sort(), [emails.admin, emails.member].sort());
});

test('平台支持 reads what the workbench shows', async () => {
  const read = async (name: string, extra: Record<string, string> = {}) => call((await route(name)).GET, 'GET', cookies.ops, { ...paramsOf(name), ...extra });
  const leads = await read('workspaces/[workspaceId]/leads');
  assert.equal(leads.status, 200);
  assert.deepEqual(leads.body.leads.map((l: { id: string }) => l.id), [ids.requestId]);
  for (const name of ['workspaces/[workspaceId]', 'workspaces/[workspaceId]/catalog', 'workspaces/[workspaceId]/models', 'workspaces/[workspaceId]/usage',
    'workspaces/[workspaceId]/leads/[requestId]/conversation', 'workspaces/[workspaceId]/leads/[requestId]/conversations', 'projects/[id]/tasks', 'projects/[id]/renders/[renderId]'])
    assert.equal((await read(name)).status, 200, name);
  assert.ok(Array.isArray((await read('workspaces/[workspaceId]/models')).body.models), 'admin-level model view');
});

test('every write, and every handler outside the workbench reads, refuses 平台支持', async () => {
  const unexpected: string[] = [], seen = new Map<string, number>();
  for (const name of (await routes()).filter(r => !PUBLIC.has(r))) {
    const module = await route(name);
    for (const method of METHODS) {
      const handler = module[method];
      if (typeof handler !== 'function' || (method === 'GET' && READS.has(name)) || (method === 'POST' && name === 'workspaces/[workspaceId]/support-visits')) continue;
      const result = await call(handler, method, cookies.ops, paramsOf(name)), key = `${result.status} ${result.code}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      const admin = name.startsWith('admin/') && result.status === 404; // the console does not exist off its own host
      const browserUser = /candidates\/\[candidateId\]\/(presentations|selections)$/.test(name) && result.status === 401; // reads 平台支持 as signed out
      if (!(result.status === 403 && result.code === 'READ_ONLY_SUPPORT') && !admin && !browserUser) unexpected.push(`${method} /api/${name}: ${key}`);
    }
  }
  assert.deepEqual(unexpected, []);
  assert.ok((seen.get('403 READ_ONLY_SUPPORT') ?? 0) > 50, JSON.stringify(Object.fromEntries(seen)));
  // Nothing changed: still the one lead, no follow-up or notes written.
  const [row] = (await pool.query('SELECT follow_status FROM finish_requests WHERE workspace_id=$1', [ids.workspaceId])).rows;
  assert.equal(row.follow_status, 'new');
});

test('entries are audited once per session and listed, with pages, for enterprise admins and 平台支持 only', async () => {
  assert.equal(await auditCount(), 1, 'many requests in one session are one entry');
  const visits = await route('workspaces/[workspaceId]/support-visits');
  for (const page of ['/w', '/w/leads', '/w/leads', `/w/leads/${ids.requestId}`, '/w/settings/usage'])
    assert.equal((await call(visits.POST, 'POST', cookies.ops, { workspaceId: ids.workspaceId }, { path: page })).status, 200, page);
  assert.equal((await call(visits.POST, 'POST', cookies.ops, { workspaceId: ids.workspaceId }, { path: 'https://elsewhere.test/' })).code, 'INVALID_INPUT');
  // Members cannot write into the log.
  assert.equal((await call(visits.POST, 'POST', cookies.admin, { workspaceId: ids.workspaceId }, { path: '/w' })).code, 'NOT_SUPPORT');

  const asAdmin = await call(visits.GET, 'GET', cookies.admin, { workspaceId: ids.workspaceId });
  assert.equal(asAdmin.status, 200);
  assert.equal(asAdmin.body.visits.length, 1);
  assert.equal(asAdmin.body.visits[0].actor, emails.ops);
  assert.deepEqual(asAdmin.body.visits[0].pages.map((p: { path: string }) => p.path), ['/w', '/w/leads', `/w/leads/${ids.requestId}`, '/w/settings/usage']);
  assert.equal((await call(visits.GET, 'GET', cookies.ops, { workspaceId: ids.workspaceId })).status, 200);
  assert.equal((await call(visits.GET, 'GET', cookies.member, { workspaceId: ids.workspaceId })).code, 'FORBIDDEN');

  // A new sign-in is a new entry.
  const again = cookieOf(await auth.api.signInEmail({ body: { email: emails.ops, password }, asResponse: true }));
  assert.equal((await call((await route('workspaces/[workspaceId]/leads')).GET, 'GET', again, { workspaceId: ids.workspaceId })).status, 200);
  assert.equal(await auditCount(), 2);
});

test('K06-8: 平台支持 reads the call records of a turn, listed in its 访问记录; members and admins are refused', async () => {
  // A finished lead turn with one tool call record (no model is called in this test).
  const conversationId = randomUUID(), taskId = randomUUID();
  await pool.query('INSERT INTO conversations (id, project_id, started_by) VALUES ($1, $2, $3)', [conversationId, ids.id, 'am06-test']);
  await pool.query(`INSERT INTO design_tasks (id, actor_id, project_id, request_id, request_hash, protocol, status, steps, expected_revision, conversation, conversation_id, turn, attempts)
    VALUES ($1, 'am06-test', $2, $3, 'h', 'conversation-v1', 'completed', '[]', 1, '{}', $4, 1, 1)`, [taskId, ids.id, randomUUID(), conversationId]);
  await pool.query(`INSERT INTO agent_steps (task_id, project_id, seq, kind, name, model_seq, tool_call_id, status, input, output, elapsed_ms)
    VALUES ($1, $2, 1, 'tool', 'check_scheme', 1, 'call-1', 'rejected', '{"name":"x"}', '{"error":"草稿没有铺贴"}', 3)`, [taskId, ids.id]);
  const calls = await route('workspaces/[workspaceId]/leads/[requestId]/tasks/[taskId]/calls'), params = { workspaceId: ids.workspaceId, requestId: ids.requestId, taskId };
  const read = await call(calls.GET, 'GET', cookies.ops, params);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.deepEqual(read.body.records.records.map((r: { name: string; note: string }) => [r.name, r.note]), [['check_scheme', '草稿没有铺贴']]);
  const slim = await call(calls.GET, 'GET', cookies.admin, params);
  assert.deepEqual([slim.status, slim.body.records.raw, slim.body.records.records.map((r: { name: string; note: string | null }) => [r.name, r.note])],
    [200, false, [['check_scheme', '草稿没有铺贴']]], 'the enterprise admin');
  assert.equal((await call(calls.GET, 'GET', cookies.member, params)).code, 'CALL_RECORDS_FORBIDDEN', 'a plain member');
  const visits = await call((await route('workspaces/[workspaceId]/support-visits')).GET, 'GET', cookies.admin, { workspaceId: ids.workspaceId });
  assert.ok(visits.body.visits.some((v: { pages: { path: string }[] }) => v.pages.some(p => p.path === `/w/leads/${ids.requestId}/calls`)), 'the read is in 访问记录');
});

test('a platform administrator who is not super, and a revoked super administrator, are signed out here', async () => {
  const leads = await route('workspaces/[workspaceId]/leads'), session = await route('session');
  assert.equal((await call(leads.GET, 'GET', cookies.platform, { workspaceId: ids.workspaceId })).status, 401);
  assert.equal((await call(session.GET, 'GET', cookies.platform, {}, undefined, `${scheme}//${host}/api/session?for=workbench`)).body.user, null);
  await revokePlatformAdmin(emails.ops);
  assert.equal((await call(leads.GET, 'GET', cookies.ops, { workspaceId: ids.workspaceId })).status, 401);
  assert.equal((await call((await route('workspaces/by-slug/[slug]')).GET, 'GET', cookies.ops, { slug })).status, 401);
});
