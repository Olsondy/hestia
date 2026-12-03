import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { orm, type Database } from '../../persistence/src/client';
import { conversations, designTasks, finishRequests, finishSchemes, schemeVersions } from '../../persistence/src/schema';
import { DomainError } from '../../contracts/src/project';
import type { VersionBase, VersionBaseInput } from '../../contracts/src/agent-schemes';
import type { ConversationOutcome, TaskStatus } from '../../contracts/src/tasks';

// K06-1 (ADR-0020): on a lead's space every member message is one turn (one design task) of the project's open
// conversation. Context continues through the conversation, so a failed or cancelled task never loses it.

/** Earlier turns sent to the model; older ones are not sent (long-lived facts belong to conversation memory). */
export const RECENT_TURNS = 12;

/** What the model sees of one earlier turn, oldest first. */
export type RecentTurn = { turn: number; message: string; reply: string | null; status: TaskStatus; outcome: ConversationOutcome['kind'] | null };

/** Lead projects hold their Agent work in conversations; personal projects keep task-scoped context. */
export async function isLeadProject(tx: Database, projectId: string) {
  return (await tx.select({ one: sql`1` }).from(finishRequests).where(eq(finishRequests.projectId, projectId)).limit(1)).length > 0;
}

/** The project's open conversation, started by `userId` when there is none. The caller holds the project row lock. */
export async function openConversation(tx: Database, projectId: string, userId: string) {
  const [open] = await tx.select({ id: conversations.id }).from(conversations)
    .where(and(eq(conversations.projectId, projectId), isNull(conversations.archivedAt)));
  if (open) return open.id;
  const id = randomUUID();
  await tx.insert(conversations).values({ id, projectId, startedBy: userId });
  return id;
}

/** Archive the open conversation (if any) and start an empty one. The caller holds the project row lock. */
export async function restartConversation(tx: Database, projectId: string, userId: string) {
  await tx.update(conversations).set({ archivedAt: sql`now()`, archivedBy: userId })
    .where(and(eq(conversations.projectId, projectId), isNull(conversations.archivedAt)));
  const id = randomUUID();
  await tx.insert(conversations).values({ id, projectId, startedBy: userId });
  return id;
}

export async function nextTurn(tx: Database, conversationId: string) {
  const [{ last }] = await tx.select({ last: sql<number>`coalesce(max(${designTasks.turn}), 0)::int` }).from(designTasks)
    .where(eq(designTasks.conversationId, conversationId));
  return last + 1;
}

/** The last `RECENT_TURNS` turns before `turn`, oldest first, as the model is told them. */
export async function recentTurns(client: Pool | PoolClient, conversationId: string, turn: number): Promise<RecentTurn[]> {
  const rows = await orm(client as PoolClient).select({ turn: designTasks.turn, status: designTasks.status, conversation: designTasks.conversation })
    .from(designTasks).where(and(eq(designTasks.conversationId, conversationId), lt(designTasks.turn, turn)))
    .orderBy(desc(designTasks.turn)).limit(RECENT_TURNS);
  return rows.reverse().map(row => {
    const c = row.conversation as { input: { message: string }; response?: { reply?: string | null } | null; outcome?: ConversationOutcome | null };
    return { turn: row.turn!, message: c.input.message, reply: [c.response?.reply, c.outcome?.note].filter(Boolean).join('\n\n') || c.outcome?.message || null,
      status: row.status as TaskStatus, outcome: c.outcome?.kind ?? null };
  });
}

/**
 * K06-4 (ADR-0021): what a lead turn starts from — the version or lead scheme the member is looking at, by default the
 * conversation's latest version, or the blank space before the first one.
 */
export async function turnBase(tx: Database, conversationId: string, projectId: string, input?: VersionBaseInput): Promise<VersionBase | null> {
  if (input?.kind === 'scheme') {
    const [scheme] = await tx.select({ ordinal: finishSchemes.ordinal, revision: finishSchemes.revision }).from(finishSchemes)
      .innerJoin(finishRequests, eq(finishRequests.id, finishSchemes.requestId))
      .where(and(eq(finishSchemes.id, input.schemeId), eq(finishRequests.projectId, projectId)));
    if (!scheme) throw new DomainError('BASE_NOT_FOUND', '所选方案不属于这条线索。', 404);
    return { kind: 'scheme', schemeId: input.schemeId, ordinal: scheme.ordinal, revision: scheme.revision };
  }
  const versions = await tx.select({ n: schemeVersions.n }).from(schemeVersions).where(eq(schemeVersions.conversationId, conversationId)).orderBy(desc(schemeVersions.n));
  if (input?.kind === 'version') {
    if (!versions.some(version => version.n === input.n)) throw new DomainError('BASE_NOT_FOUND', `这段对话没有 v${input.n}。`, 404);
    return { kind: 'version', n: input.n };
  }
  return versions[0] ? { kind: 'version', n: versions[0].n } : null;
}
