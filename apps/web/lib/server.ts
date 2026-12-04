import { ZodError } from 'zod';
import { DomainError } from '../../../packages/contracts/src/project';
import { trustedOriginFor } from '../../../packages/identity/src/origins';
import { accessFor, type Access } from '../../../packages/identity/src/session';
import { recordSupportPage, recordSupportRequest } from '../../../packages/platform-admin/src/support';
import type { Principal } from '../../../packages/workspaces/src/access';

export const readOnlySupport = () => new DomainError('READ_ONLY_SUPPORT', '平台支持为只读访问，不能进行这个操作。', 403);
type Supported = Access & { support: NonNullable<Access['support']> };
/** The signed-in caller; a 平台支持 session (AM06) is refused unless the handler accepts it. */
async function caller(request: Request): Promise<Access> {
  const access = await accessFor(request.headers);
  if (!access) throw new DomainError('UNAUTHENTICATED', '请先登录。', 401);
  return access;
}
/** Every handler's caller. 平台支持 is refused here, so no write handler can ever act for it. */
export async function principal(request: Request): Promise<Principal> {
  const access = await caller(request);
  if (access.support) throw readOnlySupport();
  return { userId: access.session.user.id };
}
/**
 * Read handlers of the enterprise workbench (AM06): members as with `principal`, and 平台支持 for the domain's
 * enterprise — on GET only, each request counted in its visit. Services check membership with the returned principal.
 */
export async function reader(request: Request): Promise<Principal> {
  const access = await caller(request);
  if (!access.support) return { userId: access.session.user.id };
  if (request.method !== 'GET' && request.method !== 'HEAD') throw readOnlySupport();
  await recordSupportRequest(access as Supported);
  return { userId: access.session.user.id, support: access.support.workspaceId };
}
/** 平台支持 only: the session behind it (recording the pages it opens). */
export async function supporter(request: Request): Promise<Supported> {
  const access = await caller(request);
  if (!access.support) throw new DomainError('NOT_SUPPORT', '只有平台支持需要记录访问。', 403);
  await recordSupportRequest(access as Supported);
  return access as Supported;
}
/** A read 平台支持 made on the server's side (K06-8: call records), listed in the visit's 访问记录; nothing for members. */
export async function supportPage(request: Request, path: string) {
  const access = await caller(request);
  if (access.support) await recordSupportPage(access as Supported, { path });
}
/** State-changing requests must come from the app's own origin: BETTER_AUTH_URL or this request's registered entry domain. */
export async function sameOrigin(request: Request) {
  if (!(await trustedOriginFor(request.headers))) throw new DomainError('ORIGIN_REJECTED', '请求来源不匹配，请从应用页面重新操作。', 403);
}
export async function body(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new DomainError('INVALID_CONTENT_TYPE', '请使用 JSON 请求。', 415);
  // Bound the actual stream; a missing or falsified Content-Length must not bypass the cap.
  const reader = request.body?.getReader();
  if (!reader) throw new DomainError('INVALID_INPUT', '请求内容为空。');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > 64 * 1024) { await reader.cancel(); throw new DomainError('INPUT_TOO_LARGE', '请求内容过大。', 413); }
      chunks.push(next.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError('INVALID_INPUT', '请求内容无法解析。');
  } finally { reader.releaseLock(); }
}
export async function endpoint(work: () => Promise<unknown>, status = 200) {
  try { return Response.json(await work(), { status, headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) {
    if (error instanceof ZodError) return Response.json({ error: { code: 'INVALID_INPUT', message: '输入格式不正确。' } }, { status: 400 });
    if (error instanceof DomainError) return Response.json({ error: { code: error.code, message: error.message, details: error.details } }, { status: error.status });
    // Never include a database connection string or stack trace in a browser response.
    console.error('request_failed', { type: error instanceof Error ? error.name : 'unknown' });
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: '暂时无法完成请求，请稍后重试。' } }, { status: 500 });
  }
}
