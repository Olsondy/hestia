import { createHash } from 'node:crypto';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { DomainError, idSchema } from '../../contracts/src/project';
import type { TaskEvent, TaskView } from '../../contracts/src/tasks';
import type { SchemeVersionView } from '../../contracts/src/agent-schemes';
import { advisoryXactLock, transaction, type Database } from '../../persistence/src/client';
import { agentSteps, conversations, designTasks, finishRequests, finishSchemes, operations, projects, schemeVersions, taskEvents } from '../../persistence/src/schema';
import { actorOf, type Principal } from '../../workspaces/src/access';
import { restartConversation } from '../../conversation/src/thread';
import { finishWaitingTurns, taskRow, taskView } from '../../tasks/src/service';
import { memberOf, requestColumns, type RequestRow } from './service';
import { adoptionOf, versionViews } from './versions';

// K06-1 (ADR-0020): a lead's Agent conversation. Members (and 平台支持, read-only) read the open one; any member may
// start a new one, which archives the current conversation with its turns.

/**
 * K06-4: a conversation with its turns, its working scheme's versions and the latest adoption (which version, into which
 * lead scheme). K06-6: each turn's design-process steps (replayed `step` events), and whether it is archived (read-only).
 */
export type LeadConversationView = { id: string; startedAt: string; endedAt: string | null; archived: boolean; turns: TaskView[]; versions: SchemeVersionView[];
  adopted: { n: number; schemeId: string } | null; steps: Record<string, TaskEvent[]>;
  /** K06-8: per turn, how many model and tool calls its call records hold and their total time (处理详情). */
  calls: Record<string, CallSummary> } | null;
export type CallSummary = { models: number; tools: number; ms: number };
/** K06-6: one archived conversation in the history list. */
export type ConversationSummary = { id: string; title: string; startedAt: string; endedAt: string | null; turns: number; versions: number;
  /** The latest adoption: which version, into which lead scheme (its letter). */
  adopted: { n: number; scheme: string } | null };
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

type ConversationRow = typeof conversations.$inferSelect;
async function viewOf(client: Parameters<typeof versionViews>[0], tx: Database, row: RequestRow, conversation: ConversationRow): Promise<NonNullable<LeadConversationView>> {
  const rows = (await tx.select().from(designTasks).where(eq(designTasks.conversationId, conversation.id)).orderBy(asc(designTasks.turn))).slice(-MAX_TURNS_SHOWN);
  const events = rows.length ? await tx.select().from(taskEvents).where(and(inArray(taskEvents.taskId, rows.map(task => task.id)), eq(taskEvents.type, 'step')))
    .orderBy(taskEvents.taskId, asc(taskEvents.seq)) : [];
  const steps: Record<string, TaskEvent[]> = {};
  for (const e of events) (steps[e.taskId] ??= []).push({ seq: e.seq, taskId: e.taskId, type: 'step', data: e.data as Record<string, unknown>, createdAt: e.createdAt.toISOString() });
  const counted = rows.length ? await tx.select({ taskId: agentSteps.taskId, models: sql<number>`count(*) filter (where ${agentSteps.kind} = 'model')::int`,
    tools: sql<number>`count(*) filter (where ${agentSteps.kind} = 'tool')::int`, ms: sql<number>`coalesce(sum(${agentSteps.elapsedMs}), 0)::int` })
    .from(agentSteps).where(inArray(agentSteps.taskId, rows.map(task => task.id))).groupBy(agentSteps.taskId) : [];
  const calls = Object.fromEntries(counted.map(({ taskId, ...summary }) => [taskId, summary]));
  return { id: conversation.id, startedAt: conversation.startedAt.toISOString(), endedAt: conversation.archivedAt?.toISOString() ?? null, archived: !!conversation.archivedAt,
    turns: rows.map(task => taskView(taskRow(task))), versions: await versionViews(client, row, conversation.id), adopted: await adoptionOf(client, conversation.id), steps, calls };
}
async function openView(client: Parameters<typeof versionViews>[0], tx: Database, row: RequestRow): Promise<LeadConversationView> {
  const [open] = await tx.select().from(conversations).where(and(eq(conversations.projectId, row.project_id!), isNull(conversations.archivedAt)));
  return open ? viewOf(client, tx, row, open) : null;
}

/** The lead's open conversation with its turns, oldest first; null before the first message. */
export async function readLeadConversation(principal: Principal, workspaceId: string, requestId: string) {
  actorOf(principal);
  return transaction(async (client, tx) => openView(client, tx, await leadOf(tx, client, principal, workspaceId, requestId)));
}

/** K06-6: one conversation of the lead (open or archived), read-only for archived ones; for history and scheme tracing. */
export async function readLeadConversationById(principal: Principal, workspaceId: string, requestId: string, conversationId: string) {
  actorOf(principal);
  return transaction(async (client, tx) => {
    const row = await leadOf(tx, client, principal, workspaceId, requestId);
    const [found] = await tx.select().from(conversations).where(and(eq(conversations.id, idSchema.parse(conversationId)), eq(conversations.projectId, row.project_id!)));
    if (!found) throw new DomainError('NOT_FOUND', '对话不存在。', 404);
    return viewOf(client, tx, row, found);
  });
}

/** K06-6: the lead's archived conversations, newest first, with title (first message), span, turns and what became of their working scheme. */
export async function listLeadConversations(principal: Principal, workspaceId: string, requestId: string): Promise<ConversationSummary[]> {
  actorOf(principal);
  return transaction(async (client, tx) => {
    const row = await leadOf(tx, client, principal, workspaceId, requestId);
    const past = await tx.select().from(conversations).where(and(eq(conversations.projectId, row.project_id!), isNotNull(conversations.archivedAt)))
      .orderBy(desc(conversations.startedAt));
    if (!past.length) return [];
    const ids = past.map(c => c.id);
    const turns = await tx.select({ conversationId: designTasks.conversationId, turn: designTasks.turn, message: sql<string>`${designTasks.conversation}->'input'->>'message'` })
      .from(designTasks).where(inArray(designTasks.conversationId, ids)).orderBy(asc(designTasks.turn));
    const versions = await tx.select({ conversationId: schemeVersions.conversationId, n: schemeVersions.n, adoptedAt: schemeVersions.adoptedAt, ordinal: finishSchemes.ordinal })
      .from(schemeVersions).leftJoin(finishSchemes, eq(finishSchemes.id, schemeVersions.adoptedSchemeId)).where(inArray(schemeVersions.conversationId, ids));
    return past.map(c => {
      const own = turns.filter(t => t.conversationId === c.id), made = versions.filter(v => v.conversationId === c.id);
      const last = made.filter(v => v.adoptedAt && v.ordinal).sort((a, b) => b.adoptedAt!.getTime() - a.adoptedAt!.getTime())[0];
      return { id: c.id, title: own[0]?.message ?? '', startedAt: c.startedAt.toISOString(), endedAt: c.archivedAt?.toISOString() ?? null, turns: own.length,
        versions: made.length, adopted: last ? { n: last.n, scheme: String.fromCharCode(64 + last.ordinal!) } : null };
    });
  });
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
