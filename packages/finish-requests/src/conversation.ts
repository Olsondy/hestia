import { createHash } from 'node:crypto';
import { z } from 'zod';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DomainError, idSchema } from '../../contracts/src/project';
import type { TaskView } from '../../contracts/src/tasks';
import type { SchemeVersionView } from '../../contracts/src/agent-schemes';
import { advisoryXactLock, transaction, type Database } from '../../persistence/src/client';
import { conversations, designTasks, finishRequests, operations, projects } from '../../persistence/src/schema';
import { actorOf, type Principal } from '../../workspaces/src/access';
import { restartConversation } from '../../conversation/src/thread';
import { finishWaitingTurns, taskRow, taskView } from '../../tasks/src/service';
import { memberOf, requestColumns, type RequestRow } from './service';
import { adoptionOf, versionViews } from './versions';

// K06-1 (ADR-0020): a lead's Agent conversation. Members (and 平台支持, read-only) read the open one; any member may
// start a new one, which archives the current conversation with its turns.

/** K06-4: the open conversation with its turns, its working scheme's versions and the latest adoption (which version, into which lead scheme). */
export type LeadConversationView = { id: string; startedAt: string; turns: TaskView[]; versions: SchemeVersionView[]; adopted: { n: number; schemeId: string } | null } | null;
const MAX_TURNS_SHOWN = 200;
const running = ['queued', 'running', 'retry_wait'];
const notFound = () => new DomainError('NOT_FOUND', '方案需求不存在。', 404);
const startSchema = z.object({ operationId: idSchema }).strict();

async function leadOf(tx: Database, client: Parameters<typeof memberOf>[0], who: string | Principal, workspaceId: string, requestId: string) {
  const [row] = await tx.select(requestColumns).from(finishRequests).where(eq(finishRequests.id, idSchema.parse(requestId))) as RequestRow[];
  if (!row || row.workspace_id !== idSchema.parse(workspaceId)) throw notFound();
  await memberOf(client, who, row.workspace_id);
  return row;
}

async function openView(client: Parameters<typeof versionViews>[0], tx: Database, row: RequestRow): Promise<LeadConversationView> {
  const projectId = row.project_id!;
  const [open] = await tx.select().from(conversations).where(and(eq(conversations.projectId, projectId), isNull(conversations.archivedAt)));
  if (!open) return null;
  const rows = await tx.select().from(designTasks).where(eq(designTasks.conversationId, open.id)).orderBy(asc(designTasks.turn));
  return { id: open.id, startedAt: open.startedAt.toISOString(), turns: rows.slice(-MAX_TURNS_SHOWN).map(task => taskView(taskRow(task))),
    versions: await versionViews(client, row, open.id), adopted: await adoptionOf(client, open.id) };
}

/** The lead's open conversation with its turns, oldest first; null before the first message. */
export async function readLeadConversation(principal: Principal, workspaceId: string, requestId: string) {
  actorOf(principal);
  return transaction(async (client, tx) => openView(client, tx, await leadOf(tx, client, principal, workspaceId, requestId)));
}

/**
 * A member starts a new conversation: the open one is archived (its memory is not carried over) and an empty one opens.
 * Refused while a turn is running; idempotent per operation id.
 */
export async function startLeadConversation(principal: Principal, workspaceId: string, requestId: string, input: unknown) {
  const userId = actorOf(principal), { operationId } = startSchema.parse(input);
  return transaction(async (client, tx) => {
    const row = await leadOf(tx, client, userId, workspaceId, requestId), projectId = row.project_id!;
    const hash = createHash('sha256').update(JSON.stringify({ kind: 'start-lead-conversation', requestId: row.id })).digest('hex');
    await advisoryXactLock(tx, `${userId}:${operationId}`);
    const [previous] = await tx.select({ requestHash: operations.requestHash }).from(operations)
      .where(and(eq(operations.actorId, userId), eq(operations.id, operationId)));
    if (previous) {
      if (previous.requestHash !== hash) throw new DomainError('IDEMPOTENCY_CONFLICT', '此操作标识已用于不同请求。', 409);
      return openView(client, tx, row);
    }
    // The project row lock orders this against a turn being created at the same moment.
    await tx.select({ one: sql`1` }).from(projects).where(eq(projects.id, projectId)).for('update');
    await finishWaitingTurns(client, tx, projectId);
    if ((await tx.select({ one: sql`1` }).from(designTasks).where(and(eq(designTasks.projectId, projectId), inArray(designTasks.status, running)))).length)
      throw new DomainError('TASK_ACTIVE', 'Agent 正在处理这一轮，等它完成或停止后再开始新对话。', 409);
    await restartConversation(tx, projectId, userId);
    await tx.insert(operations).values({ actorId: userId, id: operationId, projectId, requestHash: hash, result: { kind: 'start-lead-conversation' } });
    return openView(client, tx, row);
  });
}
