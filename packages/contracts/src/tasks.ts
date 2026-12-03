import { z } from 'zod';
import { versionBaseSchema, type SchemeCandidateIssue, type VersionBase } from './agent-schemes';
import { commandSchema } from './commands';
import { idSchema } from './project';
import type { LayoutPlan } from '../../layout-planner/src/contract';

export const taskStepSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(2000) }).strict(),
  z.object({ type: z.literal('command'), command: commandSchema }).strict(),
]);
export const createDeterministicTaskSchema = z.object({
  operationId: idSchema, expectedRevision: z.number().int().positive(),
  protocol: z.literal('deterministic-v1'), steps: z.array(taskStepSchema).min(1).max(12),
}).strict();
export const createConversationTaskSchema = z.object({
  operationId: idSchema, expectedRevision: z.number().int().positive(),
  protocol: z.literal('conversation-v1'), message: z.string().trim().min(1).max(4000),
  selectedObjectId: z.string().min(1).max(120).optional(), referenceFrame: z.literal('plan'),
  /** The member's pick among the workspace's enabled models (ADR-0018); omitted means the workspace default. */
  modelId: z.string().uuid().optional(),
  /** K06-4: on a lead, the version or lead scheme the member is looking at; omitted means the latest version. */
  base: versionBaseSchema.optional(),
}).strict();
export const createTaskSchema = z.discriminatedUnion('protocol', [createDeterministicTaskSchema, createConversationTaskSchema]);
export type TaskStep = z.infer<typeof taskStepSchema>;
/** Retained name for the T07 protocol UI. New clients use CreateConversationTask. */
export type CreateTask = z.infer<typeof createDeterministicTaskSchema>;
export type CreateConversationTask = z.infer<typeof createConversationTaskSchema>;
export type ConversationOutcome = { kind: 'answer' | 'clarification' | 'applied' | 'no_change' | 'candidate' | 'scheme_version'; message: string;
  operationId?: string; projectRevision?: number; objectId?: string; candidateId?: string; candidateRevision?: number; checkId?: string; planReport?: LayoutPlan;
  /** K06-4: the working-scheme version this turn saved, or why the proposal was not saved. */
  version?: { id: string; n: number }; schemeIssues?: SchemeCandidateIssue[];
  /** K06-4: when a change made no version, the short conclusion on the reply's meta line ("结果和 v1 相同", "没通过校验，仍是 v1"). */
  note?: string };
export const conversationInputSchema = z.discriminatedUnion('kind', [
  z.object({ operationId: idSchema, expectedIntentVersion: z.number().int().positive(), expectedRevision: z.number().int().positive(),
    kind: z.literal('message'), message: z.string().trim().min(1).max(4000), questionId: idSchema.optional(),
    selectedObjectId: z.string().min(1).max(120).optional(), modelId: z.string().uuid().optional() }).strict(),
  z.object({ operationId: idSchema, expectedIntentVersion: z.number().int().positive(), expectedRevision: z.number().int().positive(),
    kind: z.literal('confirm_requirement'), requirementId: idSchema, requirementRevision: z.number().int().positive() }).strict(),
]);
export type AppendConversationInput = z.infer<typeof conversationInputSchema>;
export type ConversationInputRecord = { id: string; intentVersion: number; kind: 'message' | 'confirmation'; text: string;
  author: 'user'; questionId: string | null; requirementId: string | null; createdAt: string };
export type RequirementRecord = { id: string; revision: number; content: string;
  sourceKind: 'user_explicit' | 'user_confirmed' | 'assistant_suggestion'; sourceInputIds: string[];
  createdAtIntentVersion: number; confirmedByInputId: string | null };
export type ConversationQuestion = { id: string; key: string; prompt: string; status: 'open' | 'answered';
  createdAtIntentVersion: number; answerInputId: string | null };
export type ConversationTurn = { intentVersion: number; input: ConversationState['input']; reply: string | null;
  outcome: ConversationOutcome | null; modelUsage: ConversationState['modelUsage']; status: 'finished' | 'superseded'; unknownUsage: boolean };
export type ConversationBrief = { intentVersion: number; inputs: ConversationInputRecord[]; requirements: RequirementRecord[];
  questions: ConversationQuestion[]; history: ConversationTurn[]; scope: 'requirements_and_local_changes' | 'single_room_candidate';
  summary: string | null; workCompleted: string[] };
export type ModelProfile = 'edit_fast' | 'design_quality';
export type ModelAttempt = { id: string; intentVersion: number; generation: number; profile: ModelProfile; configurationId: string;
  reason: 'initial' | 'retry' | 'fallback'; status: 'in_flight' | 'settled' | 'usage_unknown'; outcome: 'pending' | 'complete' | 'rejected' | 'unknown';
  inputTokens: number | null; outputTokens: number | null; reservedTokens: number; providerStatus: number | null;
  failureCode: string | null; startedAt: string; finishedAt: string | null };
export type ExecutionBudget = { profile: ModelProfile; callLimit: number; tokenLimit: number; knownInputTokens: number; knownOutputTokens: number;
  reservedTokens: number; unresolvedAttempts: number; attempts: ModelAttempt[]; stopReason: string | null };
export type ConversationState = {
  input: { message: string; selectedObjectId: string | null; referenceFrame: 'plan' };
  phase: 'accepted' | 'calling_model' | 'using_tools' | 'validating' | 'committing' | 'finished';
  outcome: ConversationOutcome | null;
  /** The finished turn's reply as saved, so earlier turns show their answer (the running turn streams it as events). */
  reply?: string;
  /** The model id the turn ran on (shown by name in the Agent panel). */
  model?: string;
  modelUsage: { inputTokens: number | null; outputTokens: number | null };
  /** K06-4: what a lead turn starts from, resolved when the turn is created. */
  base?: VersionBase | null;
  brief?: ConversationBrief;
  execution?: ExecutionBudget;
  retained?: { answerCount: number; requirementCount: number; candidateIds: string[] };
};
export type TaskStatus = 'queued' | 'running' | 'retry_wait' | 'waiting_input' | 'waiting_selection' | 'completed' | 'partial' | 'failed' | 'cancelled';
export const terminalTaskStatuses: ReadonlySet<TaskStatus> = new Set(['completed', 'partial', 'failed', 'cancelled']);
export type TaskError = { code: string; message: string };
export type TaskView = {
  id: string; projectId: string; protocol: 'deterministic-v1' | 'conversation-v1'; label: string; status: TaskStatus;
  checkpoint: { nextStep: number; totalSteps: number; expectedRevision: number };
  generation: number; usage: { limit: number; used: number; reserved: number; unit: 'protocol-step' | 'model-call' };
  conversation?: ConversationState;
  /** K06-1: set on turns of a lead conversation. */
  conversationId?: string; turn?: number;
  eventsCursor: number; error: TaskError | null; createdAt: string; updatedAt: string;
};
export type TaskEvent = {
  seq: number; taskId: string; type: 'status' | 'text' | 'operation' | 'usage' | 'step';
  data: Record<string, unknown>; createdAt: string;
};
