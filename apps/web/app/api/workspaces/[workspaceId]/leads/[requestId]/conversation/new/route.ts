import { startLeadConversation } from '../../../../../../../../../../packages/finish-requests/src/conversation';
import { body, endpoint, principal, sameOrigin } from '../../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Members only (K06-1): archive the open Agent conversation and start an empty one. */
export async function POST(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string }> }) {
  return endpoint(async () => {
    await sameOrigin(request);
    const { workspaceId, requestId } = await workspaceParams(request, context.params);
    return { conversation: await startLeadConversation(await principal(request), workspaceId, requestId, await body(request)) };
  });
}
