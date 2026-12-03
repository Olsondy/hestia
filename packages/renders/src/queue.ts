import { PgBoss, getConstructionPlans } from 'pg-boss';
import type { PoolClient } from 'pg';
import { pool } from '../../persistence/src/client';
import { createProducer, producerSchema, queueInstalled, validatedQueueSchema } from '../../tasks/src/queue';
import { fairJobOptions, projectWorkspace, PRIORITY_FLOOR } from '../../tasks/src/fairness';
export const RENDER_QUEUE = 'hestia-static-render';
export const RENDER_SCHEMA = 'hestia_renders';
/**
 * An ultra eye-level still, 1280 or 2560 wide, took 70 s on software rendering limited to 4 threads (2026-12-03, see
 * packages/scene-runtime/src/render.ts); a 4-core VPS is estimated at 100–140 s. Each storey is its own job (K06-9). The
 * render lease and the queue expiry leave headroom for a busy host; a lapsed lease would otherwise retry a working render.
 */
export const RENDER_LEASE_SECONDS = 360, RENDER_EXPIRE_SECONDS = 420;
export const createRenderQueue = (schema = RENDER_SCHEMA) => createProducer(schema);
export const renderQueue = createRenderQueue();
export async function initializeRenderQueue(schema = RENDER_SCHEMA) {
  validatedQueueSchema(schema);
  if (!(await queueInstalled(schema))) await pool.query(getConstructionPlans(schema));
  const queue = createRenderQueue(schema);
  await queue.createQueue(RENDER_QUEUE, { policy: 'standard', retryLimit: 10, retryDelay: 2, retryBackoff: true,
    retryDelayMax: 30, expireInSeconds: RENDER_EXPIRE_SECONDS, retentionSeconds: 86400, deleteAfterSeconds: 604800 });
  // Existing queues keep their creation options; carry the expiry forward on re-initialisation.
  await queue.updateQueue(RENDER_QUEUE, { expireInSeconds: RENDER_EXPIRE_SECONDS });
  return queue;
}
/** `behind`: a scheme's other storeys (K06-9) wait behind default stills, which customers and share previews show first. */
export async function enqueueRender(client: PoolClient, id: string, queue = renderQueue, behind = false) {
  const { rows: [render] } = await client.query<{ project_id: string }>('SELECT project_id FROM project_renders WHERE id = $1', [id]);
  if (!render) throw new Error('Render job has no render');
  const fairness = await fairJobOptions(client, producerSchema(queue, RENDER_SCHEMA), RENDER_QUEUE, await projectWorkspace(client, render.project_id));
  const fair = behind ? { ...fairness, priority: Math.max(PRIORITY_FLOOR, (fairness.priority ?? 0) - 100) } : fairness;
  if (!await queue.send(RENDER_QUEUE, { renderId: id }, { id, ...fair, db: { executeSql: (sql, values) => client.query(sql, values) } }))
    throw new Error('Render was not enqueued');
}
