import { PgBoss } from 'pg-boss';
import { fairWorkOptions } from '../../packages/tasks/src/fairness';
import { setTimeout as delay } from 'node:timers/promises';
import { pool } from '../../packages/persistence/src/client';
import { MODEL_CHECK_QUEUE, QUEUE_SCHEMA, TASK_QUEUE, validatedQueueSchema } from '../../packages/tasks/src/queue';
import { runCheck } from '../../packages/model-registry/src/check';
import { runTask } from '../../packages/tasks/src/runner';
import { eq } from 'drizzle-orm';
import { db } from '../../packages/persistence/src/client';
import { designTasks } from '../../packages/persistence/src/schema';
import { logged } from './job-log';

type Response = { failure?: string | null; finishReason?: string | null; elapsedMs?: number; providerStatus?: number | null; providerError?: string;
  usage?: { inputTokens: number | null; outputTokens: number | null } } | null;
/** The model call behind a conversation turn: duration, tokens and, on failure, the provider's cause. No user content. */
async function taskOutcome(id: string) {
  const [row] = await db.select({ status: designTasks.status, error: designTasks.error, conversation: designTasks.conversation }).from(designTasks).where(eq(designTasks.id, id));
  if (!row) return undefined;
  const r = (row.conversation as { response?: Response } | null)?.response;
  const detail = r ? [`模型 ${((r.elapsedMs ?? 0) / 1000).toFixed(1)}s`, `输入 ${r.usage?.inputTokens ?? '?'} / 输出 ${r.usage?.outputTokens ?? '?'} token`,
    r.failure && `${r.failure}${r.providerStatus ? ` HTTP ${r.providerStatus}` : ''}${r.finishReason ? ` finish=${r.finishReason}` : ''}`, r.providerError].filter(Boolean).join(' · ') : undefined;
  return { status: row.status, error: row.error, detail };
}

// Explicit service entry. Importing domain/API modules never starts this process.
const schema = validatedQueueSchema(process.env.HESTIA_TASK_QUEUE_SCHEMA ?? QUEUE_SCHEMA);
const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, schema, migrate: false,
  schedule: false, superviseIntervalSeconds: 10, instanceName: 'hestia-task-worker' });
boss.on('error', error => console.error('worker_queue_error', { type: error.name }));
await boss.start();
await boss.work<{ taskId: string; intentVersion?: number }>(TASK_QUEUE, { batchSize: 1, pollingIntervalSeconds: 1, ...fairWorkOptions('TASK') }, async jobs => {
  // Legacy dispatches belong to the first input; a delayed job cannot claim a newer intent.
  for (const job of jobs) await logged('任务', job.data.taskId, () => runTask(job.data.taskId, { intentVersion: job.data.intentVersion ?? 1, betweenSteps: () => delay(750) }),
    () => taskOutcome(job.data.taskId));
});
await boss.work<{ checkId: string }>(MODEL_CHECK_QUEUE, { batchSize: 1, pollingIntervalSeconds: 2 }, async jobs => {
  for (const job of jobs) await runCheck(job.data.checkId);
});
console.log('Hestia task Worker ready. Conversation tasks use the configured platform model.');
async function shutdown() { await boss.stop({ graceful: true, timeout: 20000 }); await pool.end(); }
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
