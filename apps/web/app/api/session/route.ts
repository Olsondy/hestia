import { accessFor } from '../../../../../packages/identity/src/session';
import { pool } from '../../../../../packages/persistence/src/client';
import { endpoint } from '../../../lib/server';
import { platformAdminOf } from '../../../../../packages/platform-admin/src/service';
import { adminHost } from '../../../../../packages/workspaces/src/domains';
import { authOrigin } from '../../../../../packages/identity/src/origins';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  return endpoint(async () => {
    // AM06: 平台支持 is signed in only for the workbench (?for=workbench); the H5 client keeps reading it as signed out.
    const access = await accessFor(request.headers), workbench = new URL(request.url).searchParams.get('for') === 'workbench';
    if (!access || (access.support && !workbench)) return { user: null };
    const { session } = access;
    // Phone-verified customers have no e-mail; the client shows the masked number they signed in with.
    const phone = (await pool.query<{ phone_number: string | null }>('SELECT phone_number FROM hestia_auth_user WHERE id=$1', [session.user.id])).rows[0]?.phone_number ?? null;
    // ADR-0018: accounts with console rights get its address, so the workbench can link to model settings there.
    // Same scheme and port as the deployment's auth origin (a local dev port included); production uses default ports.
    const host = adminHost(), level = host ? await platformAdminOf(session.user.id) : null, { protocol, port } = new URL(authOrigin);
    return { user: { id: session.user.id, name: session.user.name, email: session.user.email, phoneNumber: phone }, ...(access.support ? { support: true } : {}),
      ...(level && host ? { console: { level, origin: `${protocol}//${host}${port ? `:${port}` : ''}` } } : {}) };
  });
}
