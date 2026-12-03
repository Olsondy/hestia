import { shareImage, shareSource } from '../../../../../../../../../packages/finish-requests/src/sharing';
import { sessionFor } from '../../../../../../../../../packages/identity/src/session';
import { endpoint } from '../../../../../../../lib/server';
import { stillResponse, stillSize } from '../../../../../../../lib/image-response';
import { shareScope } from '../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Public scheme image behind a live share code (preview only). */
export async function GET(request: Request, context: { params: Promise<{ code: string; schemeId: string }> }) {
  try {
    const { code, schemeId } = await context.params, session = await sessionFor(request.headers);
    const bytes = await shareImage(code, schemeId, shareSource(request.headers), session?.user.id ?? null, await shareScope(request), stillSize(request));
    return await stillResponse(request, bytes, { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  } catch (error) { return endpoint(async () => { throw error; }); }
}
