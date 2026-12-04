import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { and, eq, sql } from 'drizzle-orm';
import { DomainError, idSchema, spatialStateSchema, type SpatialState } from '../../contracts/src/project';
import { effectiveLevels } from '../../contracts/src/building';
import { finishRoom, roomLabels, roomRule } from '../../finishes/src/convention';
import type { StoneSpec } from '../../contracts/src/finishes';
import type { SoftStyleReference } from '../../contracts/src/soft-styles';
import { publishSchemeSchema } from '../../contracts/src/agent-schemes';
import type { LeadView } from '../../contracts/src/finish-requests';
import { advisoryXactLock, orm, transaction } from '../../persistence/src/client';
import { finishRequests, finishSchemes, operations, projects } from '../../persistence/src/schema';
import { actorOf, type Principal } from '../../workspaces/src/access';
import { workspaceStones } from '../../finishes/src/catalog';
import { workspaceSoftStyles } from '../../soft-styles/src/catalog';
import { listLeads, lockedRequest, memberOf, requestColumns, requestFinishes, type RequestRow } from './service';

// K03 (ADR-0019): what the enterprise Agent is told about a lead, and publishing a scheme pending review. The Agent's
// results are versions of the conversation's working scheme (K06-4, ADR-0021, see versions.ts); adopting one makes or
// updates a scheme pending review, hidden from customers until a member publishes it.

export const MAX_SCHEMES = 6;
export const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const notFound = () => new DomainError('NOT_FOUND', '方案需求不存在。', 404);

/** What the model is told about a lead: its finishes by level, the enterprise's active catalogs and the existing schemes. No prices. */
export type LeadContext = {
  requestId: string; title: string; note: string | null; preferences: RequestRow['preferences'];
  levels: { id: string; name: string }[];
  /** Every room with its finishes (饰面约定, ADR-0026), then stairs and anything not in a room under 「楼梯与其他」. */
  spaces: LeadSpace[];
  stones: { id: string; name: string; surface: StoneSpec['surface']; lengthMm: [number, number]; widthMm: [number, number] }[];
  softStyles: { id: string; name: string; line: string }[];
  schemes: { name: string; summary: string; softStyle: string | null; pendingReview: boolean }[];
};
const mm = (metres: number) => Math.round(metres * 1000);
/** One room for the model: its finishes by part (「地面」「北墙 1」), the customer's requested ones marked, role tags from the furniture. */
export type LeadSpace = { room: string; outdoor?: true; finishes: { id: string; part: string; requested?: true; roles?: string[] }[] };

/** The space as the model reads it, grouped by room so a hundred-odd finishes stay compact. A room with no finishes is listed empty. */
export function leadSpaces(facts: SpatialState['fixedFacts'], layout: SpatialState['currentLayout']['objects'], requested: Set<string>): LeadSpace[] {
  const { labels } = roomLabels(facts), views = new Map(requestFinishes(facts, (facts.finishes ?? []).map(f => f.id), layout).map(view => [view.id, view]));
  const spaces = new Map<string, LeadSpace>(facts.rooms.map(room => [room.id, { room: labels.get(room.id)!, ...roomRule(room.name).outdoor ? { outdoor: true as const } : {}, finishes: [] }]));
  const other: LeadSpace = { room: '楼梯与其他', finishes: [] };
  for (const finish of facts.finishes ?? []) {
    const view = views.get(finish.id)!, roomId = finishRoom(facts, finish), space = (roomId && spaces.get(roomId)) || other;
    const part = space !== other && view.name.startsWith(space.room) ? view.name.slice(space.room.length) || view.name : view.name;
    space.finishes.push({ id: finish.id, part, ...requested.has(finish.id) ? { requested: true as const } : {}, ...view.roles ? { roles: view.roles } : {} });
  }
  return [...spaces.values(), ...other.finishes.length ? [other] : []];
}

/** Null when the project is not a lead's space (personal projects keep the existing tools only). */
export async function leadContext(client: Pool | PoolClient, projectId: string): Promise<LeadContext | null> {
  const tx = orm(client as PoolClient);
  const [row] = await tx.select(requestColumns).from(finishRequests).where(eq(finishRequests.projectId, projectId)) as RequestRow[];
  if (!row) return null;
  const [project] = await tx.select({ name: projects.name, snapshot: projects.snapshot }).from(projects).where(eq(projects.id, projectId));
  const state = spatialStateSchema.parse(project.snapshot), facts = state.fixedFacts, levels = effectiveLevels(facts);
  const levelNames = new Map((facts.levels ?? []).map((level, index) => [level.id, level.name ?? `${index + 1} 层`]));
  const requested = new Set(row.finish_ids);
  const [stones, styles, schemes] = await Promise.all([workspaceStones(client, row.workspace_id), workspaceSoftStyles(client, row.workspace_id),
    tx.select({ name: finishSchemes.name, summary: finishSchemes.summary, softStyle: finishSchemes.softStyle, pendingReview: finishSchemes.pendingReview })
      .from(finishSchemes).where(eq(finishSchemes.requestId, row.id)).orderBy(finishSchemes.ordinal)]);
  return {
    requestId: row.id, title: project.name, note: row.note, preferences: row.preferences,
    levels: levels.map((level, index) => ({ id: level.id, name: levelNames.get(level.id) ?? `${index + 1} 层` })),
    spaces: leadSpaces(facts, state.currentLayout.objects, requested),
    stones: stones.map(stone => ({ id: stone.id, name: stone.name, surface: stone.surface,
      lengthMm: [mm(stone.sizes.length.min), mm(stone.sizes.length.max)], widthMm: [mm(stone.sizes.width.min), mm(stone.sizes.width.max)] })),
    softStyles: styles.map(style => ({ id: style.id, name: style.name, line: style.line })),
    schemes: schemes.map(scheme => ({ name: scheme.name, summary: scheme.summary, pendingReview: scheme.pendingReview,
      softStyle: styles.find(style => style.id === (scheme.softStyle as SoftStyleReference | null)?.styleId)?.name ?? null })),
  };
}

export async function memberRequest(client: PoolClient, userId: string | Principal, workspaceId: string, requestId: string, lock = false) {
  const tx = orm(client);
  const row = lock ? await lockedRequest(client, requestId)
    : (await tx.select(requestColumns).from(finishRequests).where(eq(finishRequests.id, idSchema.parse(requestId))) as RequestRow[])[0];
  if (!row || row.workspace_id !== idSchema.parse(workspaceId)) throw notFound();
  await memberOf(client, userId, row.workspace_id);
  return row;
}

/** Run a member's write once per operation id (same request → same result; a different request with the id → conflict). */
export async function once(client: PoolClient, userId: string, operationId: string, projectId: string, hash: string, work: () => Promise<void>) {
  const tx = orm(client);
  await advisoryXactLock(tx, `${userId}:${operationId}`);
  const [previous] = await tx.select({ requestHash: operations.requestHash }).from(operations).where(and(eq(operations.actorId, userId), eq(operations.id, operationId)));
  if (previous) { if (previous.requestHash !== hash) throw new DomainError('IDEMPOTENCY_CONFLICT', '此操作标识已用于不同请求。', 409); return; }
  await work();
  await tx.insert(operations).values({ actorId: userId, id: operationId, projectId, requestHash: hash, result: {} });
}

/** A member publishes a pending scheme; customers see it once the lead itself is published. */
export async function publishScheme(principal: Principal, workspaceId: string, requestId: string, schemeId: string, input: unknown): Promise<LeadView> {
  const userId = actorOf(principal), value = publishSchemeSchema.parse(input), id = idSchema.parse(schemeId);
  await transaction(async (client, tx) => {
    const row = await memberRequest(client, userId, workspaceId, requestId, true);
    await once(client, userId, value.operationId, row.project_id, sha({ kind: 'publish-scheme', requestId: row.id, schemeId: id }), async () => {
      const [scheme] = await tx.select({ pending: finishSchemes.pendingReview }).from(finishSchemes).where(and(eq(finishSchemes.id, id), eq(finishSchemes.requestId, row.id))).for('update');
      if (!scheme) throw new DomainError('NOT_FOUND', '方案不存在。', 404);
      if (!scheme.pending) throw new DomainError('SCHEME_ALREADY_PUBLISHED', '这套方案已经发布。', 409);
      await tx.update(finishSchemes).set({ pendingReview: false, updatedAt: sql`now()` }).where(eq(finishSchemes.id, id));
      await tx.update(finishRequests).set({ updatedAt: sql`now()` }).where(eq(finishRequests.id, row.id));
    });
  });
  return (await listLeads(principal, workspaceId)).find(lead => lead.id === requestId)!;
}
