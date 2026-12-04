import { readCallRecords } from '../../../../../../../../../../../packages/finish-requests/src/calls';
import { endpoint, reader, supportPage } from '../../../../../../../../../lib/server';
import { workspaceParams } from '../../../../../../../../../lib/host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** K06-8: one lead turn's call records (处理详情); 平台支持 also gets the raw content, and that read goes into the 访问记录. */
export async function GET(request: Request, context: { params: Promise<{ workspaceId: string; requestId: string; taskId: string }> }) {
  return endpoint(async () => {
    const p = await workspaceParams(request, context.params);
    const records = await readCallRecords(await reader(request), p.workspaceId, p.requestId, p.taskId);
    if (records.raw) await supportPage(request, `/w/leads/${p.requestId}/calls`);
    return { records };
  });
}
