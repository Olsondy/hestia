import { eq } from 'drizzle-orm';
import { setTimeout as delay } from 'node:timers/promises';
import { DomainError } from '../../contracts/src/project';
import { db } from '../../persistence/src/client';
import { projects } from '../../persistence/src/schema';
import { reserveCall } from '../../model-registry/src/grants';
import type { TaskRow } from '../../tasks/src/service';
import { registryConfiguration } from './configurations';

// Quota (ADR-0018): every registry call reserves before it is sent and settles after. A busy enterprise or service
// queues here for a bounded time; settlement is idempotent, so replays and recovery settle the same reservation once.
export async function workspaceConfiguration(row: TaskRow) {
  const [project] = await db.select({ workspaceId: projects.workspaceId }).from(projects).where(eq(projects.id, row.project_id));
  return registryConfiguration(project.workspaceId, row.conversation!.selectedModel ?? null);
}
export async function reserveQueued(input: Parameters<typeof reserveCall>[0]) {
  for (let waited = 0; ; waited += 2000) {
    try { return await reserveCall(input); }
    catch (error) {
      const busy = error instanceof DomainError && (error.code === 'ENTERPRISE_BUSY' || error.code === 'SERVICE_BUSY');
      if (!busy) throw error;
      if (waited >= 120_000) throw new DomainError('MODEL_QUEUE_TIMEOUT', '排队时间过长，本轮没有调用模型；已有成果保留，请稍后再试。', 429);
      await delay(2000);
    }
  }
}
