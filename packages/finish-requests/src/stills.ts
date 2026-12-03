import type { RoomStillView, StillView } from '../../contracts/src/finish-requests';
import type { RenderView } from '../../contracts/src/renders';
import type { RoomRender } from '../../renders/src/service';

/**
 * A scheme still as members or customers see it. `customerHref` (customers, share previews) replaces the project
 * route and hides the trace; `previewHref` is the 1280-wide copy of a wider still (K06-9), for phones and thumbnails.
 */
export function stillView(render: RenderView, customerHref?: string): StillView {
  const done = render.status === 'completed', preview = done && !!render.previewHref;
  return { id: render.id, status: render.status, width: render.width, height: render.height, error: render.error, label: render.label, updatedAt: render.updatedAt,
    imageHref: done ? customerHref ?? render.contentHref : null,
    previewHref: preview ? customerHref ? `${customerHref}?size=preview` : render.previewHref : null,
    trace: customerHref ? null : { snapshotHash: render.snapshotHash, assetVersion: render.assetVersion, rendererVersion: render.rendererVersion } };
}
/** K06-9 (members): the per-room stills, in storey order. */
export const roomStills = (floors: RoomRender[], renders: Map<string, RenderView>): RoomStillView[] =>
  floors.flatMap(floor => { const render = renders.get(floor.renderId); return render ? [{ ...stillView(render), levelId: floor.levelId, roomId: floor.roomId, name: floor.name }] : []; });
