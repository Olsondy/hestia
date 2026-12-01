import { and, desc, eq, sql } from 'drizzle-orm';
import { db, transaction } from '../../persistence/src/client';
import { workspaceSupportVisits } from '../../persistence/src/schema';
import { DomainError } from '../../contracts/src/project';
import type { Access } from '../../identity/src/session';
import { getWorkspace } from '../../workspaces/src/service';
import type { Principal } from '../../workspaces/src/access';
import { recordAudit } from './service';

// AM06 平台支持: a super administrator looking into an enterprise workbench read-only. Every request it makes is
// counted against one visit per sign-in session; the first one is an entry, written to the platform audit too.
// The enterprise's admins (and the visitor) read the visits as 访问记录.

export const SUPPORT_PAGE_LIMIT = 50;
const VISIT_LIMIT = 100;
/** Workbench paths only (/w, /w/leads/<id>, /w/settings/usage …); queries and anything else are not recorded. */
const WORKBENCH_PATH = /^\/w(?:\/[A-Za-z0-9_-]{1,64}){0,3}$/;

export type SupportVisitView = { id: string; actor: string; startedAt: string; lastSeenAt: string; pages: { path: string; at: string }[] };

type SupportAccess = Access & { support: NonNullable<Access['support']> };

/** Called for every request 平台支持 makes; the first in a session is the entry (platform audit + 访问记录). */
export async function recordSupportRequest(access: SupportAccess): Promise<void> {
  const { session, support } = access, actor = session.user.email ?? session.user.id;
  await transaction(async (_client, tx) => {
    const [row] = await tx.insert(workspaceSupportVisits)
      .values({ workspaceId: support.workspaceId, userId: session.user.id, actor, sessionId: session.session.id })
      .onConflictDoUpdate({ target: [workspaceSupportVisits.workspaceId, workspaceSupportVisits.sessionId], set: { lastSeenAt: sql`now()` } })
      .returning({ id: workspaceSupportVisits.id, entered: sql<boolean>`xmax = 0` });
    if (row.entered) await recordAudit({ actorUserId: session.user.id, actor, action: 'support_enter', target: support.slug,
      detail: { workspaceId: support.workspaceId, visitId: row.id } }, tx);
  });
}

/** A workbench page 平台支持 opened, in order; the same page twice in a row counts once, at most SUPPORT_PAGE_LIMIT per visit. */
export async function recordSupportPage(access: SupportAccess, input: unknown): Promise<void> {
  const path = typeof input === 'object' && input !== null && 'path' in input ? (input as { path: unknown }).path : null;
  if (typeof path !== 'string' || !WORKBENCH_PATH.test(path)) throw new DomainError('INVALID_INPUT', '页面路径不正确。');
  await db.update(workspaceSupportVisits)
    .set({ pages: sql`${workspaceSupportVisits.pages} || jsonb_build_array(jsonb_build_object('path', ${path}::text, 'at', to_jsonb(now())))` })
    .where(and(eq(workspaceSupportVisits.workspaceId, access.support.workspaceId), eq(workspaceSupportVisits.sessionId, access.session.session.id),
      sql`jsonb_array_length(${workspaceSupportVisits.pages}) < ${SUPPORT_PAGE_LIMIT}`,
      sql`coalesce(${workspaceSupportVisits.pages} -> -1 ->> 'path', '') <> ${path}`));
}

/** 企业设置 · 访问记录: enterprise admins and 平台支持 only, newest first. */
export async function listSupportVisits(principal: Principal, workspaceId: string): Promise<SupportVisitView[]> {
  const workspace = await getWorkspace(principal, workspaceId);
  if (workspace.role !== 'admin') throw new DomainError('FORBIDDEN', '只有企业管理员可以查看访问记录。', 403);
  const rows = await db.select().from(workspaceSupportVisits).where(eq(workspaceSupportVisits.workspaceId, workspace.id))
    .orderBy(desc(workspaceSupportVisits.startedAt), desc(workspaceSupportVisits.id)).limit(VISIT_LIMIT);
  return rows.map(row => ({ id: row.id, actor: row.actor, startedAt: row.startedAt.toISOString(), lastSeenAt: row.lastSeenAt.toISOString(), pages: row.pages }));
}
