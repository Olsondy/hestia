import { readLeadConversationById } from '../../../../../../../../../../packages/finish-requests/src/conversation';
import { endpoint, reader } from '../../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Members and 平台支持 (read-only): one of the lead's Agent conversations, open or archived, with its turns, steps and versions (K06-6). */
export async function GET(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string; conversationId: string }> }) {
  return endpoint(async () => {
    const { workspaceId, requestId, conversationId } = await workspaceParams(request, context.params);
    return { conversation: await readLeadConversationById(await reader(request), workspaceId, requestId, conversationId) };
  });
}
