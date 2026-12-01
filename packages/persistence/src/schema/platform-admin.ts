import { pgTable, index, uniqueIndex, check, uuid, text, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { hestiaAuthUser } from './identity';
import { workspaces } from './workspaces';

// Platform administration (ADR-0018). Granted only by a command on the server, never self-service.
// `super` also lets the account look into any enterprise workbench read-only for troubleshooting.
export const platformAdmins = pgTable("platform_admins", {
	userId: text("user_id").primaryKey().notNull().references(() => hestiaAuthUser.id, { onDelete: 'cascade' }),
	level: text().$type<'platform' | 'super'>().notNull(),
	grantedAt: timestamp("granted_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	grantedVia: text("granted_via").notNull(),
}, () => [
	check("platform_admins_level_check", sql`level = ANY (ARRAY['platform'::text, 'super'::text])`),
]);

// Every change a platform administrator makes, and every grant or revoke. Append-only; keys are only ever
// recorded as "replaced". `actor` keeps the e-mail so the record survives the account being deleted.
export const platformAudit = pgTable("platform_audit", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	// clock_timestamp, not now(): several entries written in one transaction keep the order they happened in.
	at: timestamp({ withTimezone: true, mode: 'date' }).default(sql`clock_timestamp()`).notNull(),
	actorUserId: text("actor_user_id").references(() => hestiaAuthUser.id, { onDelete: 'set null' }),
	actor: text().notNull(),
	action: text().notNull(),
	target: text().notNull(),
	detail: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
}, (table) => [
	index("platform_audit_at").on(table.at.desc()),
]);

// AM06: a super administrator looking into an enterprise workbench read-only ("平台支持"). One row per sign-in session
// and enterprise; the enterprise's admins see these as 访问记录. `pages` are the workbench paths opened, in order, capped.
export const workspaceSupportVisits = pgTable("workspace_support_visits", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
	userId: text("user_id").references(() => hestiaAuthUser.id, { onDelete: 'set null' }),
	actor: text().notNull(),
	sessionId: text("session_id").notNull(),
	startedAt: timestamp("started_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	pages: jsonb().$type<{ path: string; at: string }[]>().default([]).notNull(),
}, (table) => [
	uniqueIndex("workspace_support_visits_session").on(table.workspaceId, table.sessionId),
	index("workspace_support_visits_recent").on(table.workspaceId, table.startedAt.desc()),
]);
