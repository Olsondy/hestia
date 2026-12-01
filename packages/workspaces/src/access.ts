import { and, eq, exists, inArray, sql, type SQL } from 'drizzle-orm';
import { QueryBuilder, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { DomainError } from '../../contracts/src/project';
import { projectAccess as accessView } from '../../persistence/src/schema/workspaces';

/**
 * Authenticated caller. `workspaceId` selects the workspace for list/create; omitted means the personal workspace.
 * `support` (AM06) is the enterprise a super administrator is looking into read-only; only read handlers that accept
 * 平台支持 ever pass a principal with it, and only the checks below honour it.
 */
export type Principal = { userId: string; workspaceId?: string; support?: string };

/** The enterprise this caller may read as 平台支持, or null for everyone else. */
export const supportOf = (principal: Principal | string): string | null => typeof principal === 'string' ? null : principal.support ?? null;

/**
 * Relations (project_access.via) that grant each capability. D01 only knows workspace membership.
 * Customer relations (D02/D08) add new `via` values and their own capabilities; existing workbench
 * capabilities keep accepting members only unless a capability explicitly lists another relation.
 */
const relations = { workbench: ['member'] } as const;
export type ProjectCapability = keyof typeof relations;

export function actorOf(principal: Principal) {
  if (!principal?.userId) throw new DomainError('UNAUTHENTICATED', '请先登录。', 401);
  return principal.userId;
}

/**
 * Drizzle predicate: `who` may use the project identified by `project` (a column or SQL expression). A user id gets
 * its own relations; a 平台支持 principal reads the projects its enterprise's members work on (AM06, reads only).
 */
export function canAccessProject(project: AnyPgColumn | SQL, who: string | Principal, capability: ProjectCapability = 'workbench') {
  const support = supportOf(who);
  if (support) return exists(new QueryBuilder().select({ one: sql`1` }).from(accessView)
    .where(and(eq(accessView.projectId, project), eq(accessView.workspaceId, support), inArray(accessView.via, [...relations[capability]]))));
  const userId = typeof who === 'string' ? who : actorOf(who);
  return exists(new QueryBuilder().select({ one: sql`1` }).from(accessView)
    .where(and(eq(accessView.projectId, project), eq(accessView.userId, userId), inArray(accessView.via, [...relations[capability]]))));
}

/**
 * Raw-SQL form of `canAccessProject` for queries not yet on Drizzle. SQL predicate that the user bound at `userParam` may use the project identified by `projectRef`.
 * Both arguments are trusted SQL fragments written by services (a column reference and a bind placeholder).
 */
export function projectAccess(projectRef: string, userParam: string, capability: ProjectCapability = 'workbench') {
  const via = relations[capability].map(value => `'${value}'`).join(',');
  return `EXISTS (SELECT 1 FROM project_access pa WHERE pa.project_id=${projectRef} AND pa.user_id=${userParam} AND pa.via IN (${via}))`;
}
