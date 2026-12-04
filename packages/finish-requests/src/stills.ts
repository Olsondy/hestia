import type { PoolClient } from 'pg';
import type { StillView } from '../../contracts/src/finish-requests';
import type { RenderView } from '../../contracts/src/renders';
import { renderStatuses } from '../../renders/src/service';

/**
 * A scheme still as members or customers see it. `customerHref` (customers, share previews) replaces the project
 * route and hides the trace; `previewHref` is the 1280-wide copy of a wider still (K06-9), for phones and thumbnails.
 */
export function stillView(render: RenderView, customerHref?: string): StillView {
  const done = render.status === 'completed', preview = done && !!render.previewHref;
  return { id: render.id, status: render.status, width: render.width, height: render.height, error: render.error, label: render.label, updatedAt: render.updatedAt,
    imageHref: done ? customerHref ?? render.contentHref : null,
    previewHref: preview ? customerHref ? `${customerHref}?size=preview` : render.previewHref : null,
    trace: customerHref ? null : { snapshotHash: render.snapshotHash, assetVersion: render.assetVersion, rendererVersion: render.rendererVersion },
    camera: 'camera' in render.source ? render.source.camera ?? null : null };
}
/**
 * K06-9: the cover a scheme or version shows. A cover a member asked for (`next`) takes over once completed; until then
 * the current still stays (customers keep seeing it) and `next` is the one still rendering or failed.
 */
export function coverOf(renderId: string | null, nextRenderId: string | null, renders: Map<string, RenderView>) {
  const next = nextRenderId ? renders.get(nextRenderId) : undefined;
  if (next?.status === 'completed') return { shown: next, next: undefined };
  return { shown: renderId ? renders.get(renderId) : undefined, next };
}
/** The still to read for an image or a scene: the asked-for cover once completed, else the current one. */
export async function shownRenderId(client: Pick<PoolClient, 'query'>, projectId: string, renderId: string | null, nextRenderId: string | null) {
  if (!nextRenderId) return renderId;
  return (await renderStatuses(projectId, [nextRenderId], client)).get(nextRenderId)?.status === 'completed' ? nextRenderId : renderId;
}
/** Render ids a view needs statuses for. */
export const coverIds = (renderId: string | null, nextRenderId: string | null) => [renderId, nextRenderId].filter((id): id is string => !!id);
