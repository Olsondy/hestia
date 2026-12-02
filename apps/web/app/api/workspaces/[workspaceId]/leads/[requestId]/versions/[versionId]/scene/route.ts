import { readVersionScene } from '../../../../../../../../../../../packages/finish-requests/src/versions';
import { endpoint, reader } from '../../../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Members and 平台支持 (read-only): scene snapshot of a working-scheme version's render (K06-4). */
export async function GET(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string; versionId: string }> }) {
  return endpoint(async () => {
    const p = await workspaceParams(request, context.params);
    return { scene: await readVersionScene(await reader(request), p.workspaceId, p.requestId, p.versionId) };
  });
}
