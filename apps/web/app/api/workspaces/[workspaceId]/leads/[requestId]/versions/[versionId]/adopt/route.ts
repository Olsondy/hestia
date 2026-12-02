import { adoptSchemeVersion } from '../../../../../../../../../../../packages/finish-requests/src/versions';
import { body, endpoint, principal, sameOrigin } from '../../../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Members only (K06-4, ADR-0021): adopt a working-scheme version into a scheme pending review; customers see it once published. */
export async function POST(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string; versionId: string }> }) {
  return endpoint(async () => {
    await sameOrigin(request);
    const p = await workspaceParams(request, context.params);
    return { lead: await adoptSchemeVersion(await principal(request), p.workspaceId, p.requestId, p.versionId, await body(request)) };
  });
}
