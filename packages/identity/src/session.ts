import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../persistence/src/client';
import { hestiaAuthUser, platformAdmins, workspaceCustomers, workspaceMembers } from '../../persistence/src/schema';
import { requestHost, workspaceForHost } from '../../workspaces/src/domains';
import { auth } from './auth';

// Sessions on the shared deployment (ADR-0017, M02). On a registered entry domain a session counts only for an account
// of that enterprise: its own customer account, or a platform account (members' e-mail accounts) that is a member or
// customer there. Anything else reads as signed out. Unregistered hosts are not scoped.
//
// AM06: a super administrator's platform account on an enterprise's domain is that enterprise's 平台支持 visitor:
// signed in, but read-only and only through handlers that accept it. `sessionFor` keeps reading it as signed out, so
// nothing written for members or customers ever sees it; `accessFor` tells the two apart.

export type ScopedSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
export type Support = { workspaceId: string; slug: string };
export type Access = { session: ScopedSession; support: Support | null };

export async function accountBelongs(userId: string, workspaceId: string): Promise<boolean> {
  const [row] = await db.select({ one: sql`1` }).from(hestiaAuthUser).where(and(eq(hestiaAuthUser.id, userId), or(
    eq(hestiaAuthUser.workspaceId, workspaceId),
    and(isNull(hestiaAuthUser.workspaceId), or(
      sql`EXISTS (SELECT 1 FROM ${workspaceMembers} WHERE ${workspaceMembers.workspaceId} = ${workspaceId} AND ${workspaceMembers.userId} = ${userId})`,
      sql`EXISTS (SELECT 1 FROM ${workspaceCustomers} WHERE ${workspaceCustomers.workspaceId} = ${workspaceId} AND ${workspaceCustomers.userId} = ${userId})`)))));
  return !!row;
}

/** A platform account (not an enterprise's customer account) currently granted `super`. Read on every request, so a revoke is immediate. */
async function isSuperAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ one: sql`1` }).from(platformAdmins).innerJoin(hestiaAuthUser, eq(hestiaAuthUser.id, platformAdmins.userId))
    .where(and(eq(platformAdmins.userId, userId), eq(platformAdmins.level, 'super'), isNull(hestiaAuthUser.workspaceId)));
  return !!row;
}

/** The request's session and whether it is 平台支持 on this enterprise domain; null when it does not count here. */
export async function accessFor(headers: Headers): Promise<Access | null> {
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  const host = await workspaceForHost(requestHost(headers));
  if (!host || await accountBelongs(session.user.id, host.id)) return { session, support: null };
  return await isSuperAdmin(session.user.id) ? { session, support: { workspaceId: host.id, slug: host.slug } } : null;
}

export async function sessionFor(headers: Headers): Promise<ScopedSession | null> {
  const access = await accessFor(headers);
  return access && !access.support ? access.session : null;
}
