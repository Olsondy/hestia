// Generated from the legacy SQL migrations by drizzle-kit pull, then edited by hand. Keep in step with the database.
import { pgTable, index, uniqueIndex, foreignKey, unique, check, primaryKey, uuid, text, timestamp, integer, jsonb } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { projects } from './projects';

/**
 * K06-1 (ADR-0020): a conversation is one continuous exchange with the Agent on a lead's space, spanning turns (one
 * design task each). Anyone who may open the project continues the open one; starting a new conversation archives it.
 */
export const conversations = pgTable("conversations", {
	id: uuid().primaryKey().notNull(),
	projectId: uuid("project_id").notNull(),
	startedBy: text("started_by").notNull(),
	startedAt: timestamp("started_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	archivedAt: timestamp("archived_at", { withTimezone: true, mode: 'date' }),
	archivedBy: text("archived_by"),
}, (table) => [
	foreignKey({ columns: [table.projectId], foreignColumns: [projects.id], name: "conversations_project_id_fkey" }).onDelete("cascade"),
	uniqueIndex("conversations_one_open").on(table.projectId).where(sql`archived_at IS NULL`),
	index("conversations_project_recent").on(table.projectId, table.startedAt.desc()),
	check("conversations_archived_check", sql`(archived_at IS NULL) = (archived_by IS NULL)`),
]);

export const designTasks = pgTable("design_tasks", {
	id: uuid().primaryKey().notNull(),
	actorId: text("actor_id").notNull(),
	projectId: uuid("project_id").notNull(),
	requestId: uuid("request_id").notNull(),
	requestHash: text("request_hash").notNull(),
	protocol: text().notNull(),
	status: text().notNull(),
	steps: jsonb().notNull(),
	nextStep: integer("next_step").default(0).notNull(),
	expectedRevision: integer("expected_revision").notNull(),
	generation: integer().default(0).notNull(),
	leaseUntil: timestamp("lease_until", { withTimezone: true, mode: 'date' }),
	attempts: integer().default(0).notNull(),
	usageLimit: integer("usage_limit").default(8).notNull(),
	usageUsed: integer("usage_used").default(0).notNull(),
	usageReserved: integer("usage_reserved").default(0).notNull(),
	eventSeq: integer("event_seq").default(0).notNull(),
	error: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	conversation: jsonb(),
	/** K06-1: the conversation this task is a turn of, and the turn's number in it (both null outside lead conversations). */
	conversationId: uuid("conversation_id"),
	turn: integer(),
}, (table) => [
	uniqueIndex("design_tasks_one_active").on(table.projectId).where(sql`(status = ANY (ARRAY['queued'::text, 'running'::text, 'retry_wait'::text, 'waiting_input'::text, 'waiting_selection'::text]))`),
	index("design_tasks_project_recent").on(table.projectId, table.createdAt.desc().nullsFirst()),
	foreignKey({
			columns: [table.projectId],
			foreignColumns: [projects.id],
			name: "design_tasks_project_id_fkey"
		}).onDelete("cascade"),
	unique("design_tasks_actor_id_request_id_key").on(table.actorId, table.requestId),
	foreignKey({ columns: [table.conversationId], foreignColumns: [conversations.id], name: "design_tasks_conversation_id_fkey" }).onDelete("cascade"),
	unique("design_tasks_conversation_turn_key").on(table.conversationId, table.turn),
	check("design_tasks_turn_check", sql`((conversation_id IS NULL) = (turn IS NULL)) AND (turn IS NULL OR turn > 0)`),
	check("design_tasks_attempts_check", sql`attempts >= 0`),
	check("design_tasks_check", sql`(usage_used + usage_reserved) <= usage_limit`),
	check("design_tasks_conversation_check", sql`((protocol = 'deterministic-v1'::text) AND (conversation IS NULL)) OR ((protocol = 'conversation-v1'::text) AND (conversation IS NOT NULL))`),
	check("design_tasks_event_seq_check", sql`event_seq >= 0`),
	check("design_tasks_expected_revision_check", sql`expected_revision > 0`),
	check("design_tasks_generation_check", sql`generation >= 0`),
	check("design_tasks_next_step_check", sql`next_step >= 0`),
	check("design_tasks_protocol_check", sql`protocol = ANY (ARRAY['deterministic-v1'::text, 'conversation-v1'::text])`),
	check("design_tasks_status_check", sql`status = ANY (ARRAY['queued'::text, 'running'::text, 'retry_wait'::text, 'waiting_input'::text, 'waiting_selection'::text, 'completed'::text, 'partial'::text, 'failed'::text, 'cancelled'::text])`),
	check("design_tasks_usage_limit_check", sql`usage_limit > 0`),
	check("design_tasks_usage_reserved_check", sql`(usage_reserved >= 0) AND (usage_reserved <= 1)`),
	check("design_tasks_usage_used_check", sql`usage_used >= 0`),
]);

/**
 * K06-7 (ADR-0020): a conversation's background memory, one line per row — what the customer wants or does not want,
 * quoted from a member's message in this conversation. Rows are only added or marked forgotten, never rewritten. The
 * model reads the active lines on every call; members never see them. A new conversation starts without them.
 */
export const conversationMemories = pgTable("conversation_memories", {
	id: uuid().primaryKey().notNull(),
	conversationId: uuid("conversation_id").notNull(),
	text: text().notNull(),
	/** The turn whose member message the line quotes, and the quote itself. */
	sourceTurn: integer("source_turn").notNull(),
	quote: text().notNull(),
	/** The tool call that wrote it (agent_steps), so a replayed turn never writes it twice. */
	createdByStep: uuid("created_by_step").notNull(),
	status: text().$type<'active' | 'forgotten'>().default('active').notNull(),
	forgetReason: text("forget_reason"),
	forgottenByStep: uuid("forgotten_by_step"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	forgottenAt: timestamp("forgotten_at", { withTimezone: true, mode: 'date' }),
}, (table) => [
	foreignKey({ columns: [table.conversationId], foreignColumns: [conversations.id], name: "conversation_memories_conversation_id_fkey" }).onDelete("cascade"),
	index("conversation_memories_active").on(table.conversationId).where(sql`status = 'active'`),
	check("conversation_memories_status_check", sql`status = ANY (ARRAY['active'::text, 'forgotten'::text])`),
	check("conversation_memories_forgotten_check", sql`(status = 'forgotten') = (forgotten_at IS NOT NULL)`),
	check("conversation_memories_turn_check", sql`source_turn > 0`),
]);

/**
 * K06-2 (ADR-0020): call records of a lead turn, one row per model call and per tool call, in order. The loop resumes
 * from the last saved row, so a model call is never repeated and a tool is never executed twice. Raw content is for
 * platform support only (AM06); members see the design process.
 */
export const agentSteps = pgTable("agent_steps", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	taskId: uuid("task_id").notNull(),
	projectId: uuid("project_id").notNull(),
	seq: integer().notNull(),
	kind: text().$type<'model' | 'tool'>().notNull(),
	/** The model id for a model call, the tool name for a tool call. */
	name: text().notNull(),
	/** Tool calls: the model call they came from and the provider's call id. */
	modelSeq: integer("model_seq"),
	toolCallId: text("tool_call_id"),
	status: text().$type<'running' | 'ok' | 'rejected' | 'failed' | 'unknown'>().notNull(),
	/** Model calls: the complete messages sent. Tool calls: the arguments. */
	input: jsonb().notNull(),
	output: jsonb(),
	/** Model calls: configuration, instructions and tool contract versions. */
	versions: jsonb(),
	inputTokens: integer("input_tokens"),
	outputTokens: integer("output_tokens"),
	/** The quota reservation (model_calls) settled for this call. */
	modelCallId: uuid("model_call_id"),
	elapsedMs: integer("elapsed_ms"),
	startedAt: timestamp("started_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	finishedAt: timestamp("finished_at", { withTimezone: true, mode: 'date' }),
}, (table) => [
	foreignKey({ columns: [table.taskId], foreignColumns: [designTasks.id], name: "agent_steps_task_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.projectId], foreignColumns: [projects.id], name: "agent_steps_project_id_fkey" }).onDelete("cascade"),
	uniqueIndex("agent_steps_task_seq").on(table.taskId, table.seq),
	check("agent_steps_kind_check", sql`kind = ANY (ARRAY['model'::text, 'tool'::text])`),
	check("agent_steps_status_check", sql`status = ANY (ARRAY['running'::text, 'ok'::text, 'rejected'::text, 'failed'::text, 'unknown'::text])`),
	check("agent_steps_tool_check", sql`(kind = 'tool') = (tool_call_id IS NOT NULL AND model_seq IS NOT NULL)`),
]);

export const taskEvents = pgTable("task_events", {
	taskId: uuid("task_id").notNull(),
	seq: integer().notNull(),
	type: text().notNull(),
	data: jsonb().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.taskId],
			foreignColumns: [designTasks.id],
			name: "task_events_task_id_fkey"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.taskId, table.seq], name: "task_events_pkey"}),
	check("task_events_type_check", sql`type = ANY (ARRAY['status'::text, 'text'::text, 'operation'::text, 'usage'::text, 'step'::text])`),
]);
