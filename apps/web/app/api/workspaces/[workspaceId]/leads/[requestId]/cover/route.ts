import { setCover } from '../../../../../../../../../packages/finish-requests/src/versions';
import { body, endpoint, principal, sameOrigin } from '../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Members only (K06-9): the cover still of a lead scheme or a working scheme version, from a camera framed in 3D. */
export async function POST(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string }> }) {
  return endpoint(async () => {
    await sameOrigin(request);
    const p = await workspaceParams(request, context.params);
    return { lead: await setCover(await principal(request), p.workspaceId, p.requestId, await body(request)) };
  });
}
