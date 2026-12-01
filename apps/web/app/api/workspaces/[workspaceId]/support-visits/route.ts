import { listSupportVisits, recordSupportPage } from '../../../../../../../packages/platform-admin/src/support';
import { body, endpoint, reader, sameOrigin, supporter } from '../../../../../lib/server';
import { workspaceParams } from '../../../../../lib/host';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ workspaceId: string }> };
/** 企业设置 · 访问记录 (AM06): enterprise admins and 平台支持. */
export async function GET(request: Request, context: Context) {
  return endpoint(async () => ({ visits: await listSupportVisits(await reader(request), (await workspaceParams(request, context.params)).workspaceId) }));
}
/** 平台支持 records a workbench page it opened ({ path }); the domain's enterprise is the one it is looking into. */
export async function POST(request: Request, context: Context) {
  return endpoint(async () => {
    await sameOrigin(request);
    await workspaceParams(request, context.params);
    await recordSupportPage(await supporter(request), await body(request));
    return { ok: true };
  });
}
