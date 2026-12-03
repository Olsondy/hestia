import type { PoolClient } from 'pg';
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { AgentOrigin } from '../../contracts/src/finish-requests';
import { orm } from '../../persistence/src/client';
import { conversations, designTasks, finishSchemeRevisions, schemeVersions } from '../../persistence/src/schema';

/**
 * K06-6: where a lead scheme came from in an Agent conversation — the turn whose version was adopted into it most
 * recently (adopting again while it is pending review revises the scheme, so the latest Agent revision wins). Schemes
 * never adopted from a version have no origin. Members only.
 */
export async function agentOrigins(client: Pick<PoolClient, 'query'>, schemeIds: string[]): Promise<Map<string, AgentOrigin>> {
  const origins = new Map<string, AgentOrigin>();
  if (!schemeIds.length) return origins;
  const tx = orm(client as PoolClient), versionId = sql<string>`(${finishSchemeRevisions.change}->'agentVersion'->>'versionId')::uuid`;
  const revisions = await tx.select({ schemeId: finishSchemeRevisions.schemeId, versionId, at: finishSchemeRevisions.createdAt }).from(finishSchemeRevisions)
    .where(and(inArray(finishSchemeRevisions.schemeId, schemeIds), isNotNull(sql`${finishSchemeRevisions.change}->'agentVersion'`)))
    .orderBy(finishSchemeRevisions.schemeId, desc(finishSchemeRevisions.revision));
  const latest = new Map<string, { versionId: string; at: Date }>();
  for (const r of revisions) if (!latest.has(r.schemeId)) latest.set(r.schemeId, { versionId: r.versionId, at: r.at });
  if (!latest.size) return origins;
  const versions = await tx.select({ id: schemeVersions.id, n: schemeVersions.n, conversationId: schemeVersions.conversationId, taskId: schemeVersions.taskId,
    turn: designTasks.turn, archivedAt: conversations.archivedAt }).from(schemeVersions)
    .innerJoin(designTasks, eq(designTasks.id, schemeVersions.taskId)).innerJoin(conversations, eq(conversations.id, schemeVersions.conversationId))
    .where(inArray(schemeVersions.id, [...latest.values()].map(v => v.versionId)));
  for (const [schemeId, { versionId: id, at }] of latest) {
    const v = versions.find(item => item.id === id);
    if (v) origins.set(schemeId, { conversationId: v.conversationId, taskId: v.taskId, turn: v.turn ?? 0, n: v.n, at: at.toISOString(), current: !v.archivedAt });
  }
  return origins;
}
