import { readLeadConversation } from '../../../../../../../../../packages/finish-requests/src/conversation';
import { endpoint, reader } from '../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Members and 平台支持 (read-only): the lead's open Agent conversation and its turns (K06-1). */
export async function GET(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string }> }) {
  return endpoint(async () => {
    const { workspaceId, requestId } = await workspaceParams(request, context.params);
    return { conversation: await readLeadConversation(await reader(request), workspaceId, requestId) };
  });
}
