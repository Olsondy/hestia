import { getWorkspace } from '../../../../../../packages/workspaces/src/service';
import { endpoint, reader } from '../../../../lib/server';
type Context = { params: Promise<{ workspaceId: string }> };
import { workspaceParams } from '../../../../lib/host';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: Context) {
  return endpoint(async () => ({ workspace: await getWorkspace(await reader(request), (await workspaceParams(request, context.params)).workspaceId) }));
}
