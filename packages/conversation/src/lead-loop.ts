import { streamText, type LanguageModel, type ModelMessage } from 'ai';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { DomainError, spatialStateSchema } from '../../contracts/src/project';
import type { ConversationOutcome } from '../../contracts/src/tasks';
import type { SchemeCandidateIssue } from '../../contracts/src/agent-schemes';
import { db, pool, transaction } from '../../persistence/src/client';
import { agentSteps, conversationMemories, designTasks, finishRequests, projects, schemeVersions } from '../../persistence/src/schema';
import { canAccessProject } from '../../workspaces/src/access';
import { appendEvent, taskRow } from '../../tasks/src/service';
import { fenced, type TaskClaim } from '../../tasks/src/runner';
import { settleCall } from '../../model-registry/src/grants';
import { workspaceStones } from '../../finishes/src/catalog';
import { workspaceSoftStyles } from '../../soft-styles/src/catalog';
import { leadContext } from '../../finish-requests/src/agent';
import { basePrompt, groupsOf, loadBase, saveVersionInTransaction, type BaseDesign } from '../../finish-requests/src/versions';
import { admittedConfigurations, type ModelConfiguration } from './configurations';
import { recentTurns } from './thread';
import { reserveQueued, workspaceConfiguration } from './quota';
import { selectModelProfile } from './profile';
import { MODEL_MAX_OUTPUT_TOKENS, MODEL_TIMEOUT_MS } from './model';
import { changedScheme, designStep, draftDecision, emptyDraft, executeLeadTool, foldDraft, foldMemory, memoryMarkdown, type MemoryLine, LEAD_TOOL_CONTRACT_VERSION, leadTools, type LeadDraft, type LeadWorld } from './lead-tools';
import { LEAD_INSTRUCTIONS_VERSION, leadInstructions, leadMessages, leadPrompt, type ModelOutput, type ToolCall } from './lead-context';
export { LEAD_INSTRUCTIONS_VERSION, leadMessages, leadPrompt } from './lead-context';

// K06-2 (ADR-0020): a lead turn is a bounded loop. Call the model → run the tool calls it returned, one by one →
// hand the results back, until it answers in text or a limit is reached. Every model call and every tool call is
// saved as a call record (agent_steps) before the next one starts, so recovery continues from the last saved record:
// a model call is never repeated and a tool never runs twice. Each model call reserves and settles quota (AM05).

/**
 * Per turn. The time limit counts from the first model call; one real call took 25–112 s in K06-1's acceptance, so the
 * spec's initial 3 minutes would cut most multi-step turns short.
 */
export const LEAD_LIMITS = { modelCalls: 8, toolCalls: 24, ms: 6 * 60_000, contextBytes: 160_000 };

type Step = typeof agentSteps.$inferSelect;
export type LeadRunOptions = {
  model?: LanguageModel; configurations?: ModelConfiguration[]; limits?: Partial<typeof LEAD_LIMITS>;
  /** Test hook: runs right after a model call's result is saved, before any of its tools run (simulates a crash there). */
  afterModelPersisted?: (seq: number) => Promise<void>;
};

async function callModel(options: { model: LanguageModel; messages: ModelMessage[]; signal: AbortSignal; maxOutputTokens: number;
  providerOptions?: Parameters<typeof streamText>[0]['providerOptions']; onText: (text: string) => Promise<void> }) {
  const started = performance.now(), calls: ToolCall[] = [];
  let text = '', finishReason: string | null = null, failure: string | null = null, providerStatus: number | null = null, providerError: string | undefined;
  let usage: { inputTokens: number | null; outputTokens: number | null } = { inputTokens: null, outputTokens: null }, messages: ModelMessage[] = [];
  const record = (error: unknown) => {
    if (typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number') providerStatus = error.statusCode;
    providerError ??= (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 500);
  };
  try {
    const result = streamText({ model: options.model, instructions: leadInstructions, messages: options.messages, tools: leadTools,
      maxOutputTokens: options.maxOutputTokens, maxRetries: 0, abortSignal: options.signal, providerOptions: options.providerOptions, onError: event => { record(event.error); } });
    for await (const part of result.fullStream) {
      if (part.type === 'text-delta') { text += part.text; await options.onText(part.text); }
      if (part.type === 'tool-call') calls.push({ toolCallId: part.toolCallId, toolName: part.toolName, input: part.input });
      if (part.type === 'error') { failure = 'MODEL_STREAM_ERROR'; record(part.error); }
      if (part.type === 'abort') failure = 'MODEL_ABORTED';
      if (part.type === 'finish') { finishReason = part.finishReason; usage = { inputTokens: part.totalUsage.inputTokens ?? null, outputTokens: part.totalUsage.outputTokens ?? null }; }
    }
    if (!failure) messages = (await result.response).messages;
  } catch (error) { record(error); failure ??= options.signal.aborted ? 'MODEL_ABORTED' : 'MODEL_STREAM_ERROR'; }
  if (!failure && finishReason !== 'stop' && finishReason !== 'tool-calls') failure = 'MODEL_INCOMPLETE';
  if (!failure && !calls.length && !text.trim()) failure = 'MODEL_MISSING_FINAL_REPLY';
  const output: ModelOutput = { messages, text, calls, finishReason, failure, providerStatus, ...(providerError ? { providerError } : {}) };
  return { output, usage, elapsedMs: Math.round(performance.now() - started) };
}

const readSteps = (taskId: string) => db.select().from(agentSteps).where(eq(agentSteps.taskId, taskId)).orderBy(asc(agentSteps.seq));
async function readTask(taskId: string) {
  const [row] = await db.select().from(designTasks).where(eq(designTasks.id, taskId));
  return taskRow(row);
}
const intentOf = (row: Awaited<ReturnType<typeof readTask>>) => row.conversation!.brief?.intentVersion ?? 1;

async function leadWorld(projectId: string, revision: number): Promise<LeadWorld> {
  const [project] = await db.select({ revision: projects.revision, snapshot: projects.snapshot, workspaceId: projects.workspaceId }).from(projects).where(eq(projects.id, projectId));
  if (project.revision !== revision) throw new DomainError('REVISION_CONFLICT', '项目已更新，本轮未调用模型。', 409);
  const [request] = await db.select({ finishIds: finishRequests.finishIds }).from(finishRequests).where(eq(finishRequests.projectId, projectId));
  const [stones, styles] = await Promise.all([workspaceStones(pool, project.workspaceId), workspaceSoftStyles(pool, project.workspaceId)]);
  return { state: spatialStateSchema.parse(project.snapshot), stones, styles, requested: (request?.finishIds as string[] | undefined) ?? [] };
}

/** The conversation's active memory lines and its members' messages up to this turn (turn → message). */
async function conversationMemory(conversationId: string, turn: number) {
  const active = await db.select({ id: conversationMemories.id, text: conversationMemories.text, sourceTurn: conversationMemories.sourceTurn }).from(conversationMemories)
    .where(and(eq(conversationMemories.conversationId, conversationId), eq(conversationMemories.status, 'active'))).orderBy(asc(conversationMemories.createdAt));
  const turns = await db.select({ turn: designTasks.turn, conversation: designTasks.conversation }).from(designTasks)
    .where(and(eq(designTasks.conversationId, conversationId), sql`${designTasks.turn} <= ${turn}`));
  return { active, messages: new Map(turns.map(t => [t.turn!, (t.conversation as { input: { message: string } }).input.message])) };
}

type Stop = { code: string; message: string };
const stops = {
  MODEL_CALL_LIMIT: (n: number) => `本轮已达到模型调用上限（${n} 次），按已完成的部分收尾。`,
  TOOL_LIMIT: (n: number) => `本轮已达到工具调用上限（${n} 次），按已完成的部分收尾。`,
  TIME_LIMIT: (ms: number) => `本轮处理时间已达上限（${Math.round(ms / 60000)} 分钟），按已完成的部分收尾。`,
  CONTEXT_LIMIT: () => '本轮资料超出处理上限，按已完成的部分收尾。',
  MODEL_OUTCOME_UNKNOWN: () => '上一次模型调用的结果没有保存下来，为避免重复调用和重复计费，本轮已停止。',
};

/** One lead turn, resumable. Called with a claimed task; throws DomainError for the caller's failure handling. */
export async function runLeadTurn(claim: TaskClaim, abort: AbortSignal, options: LeadRunOptions) {
  const taskId = claim.taskId, limits = { ...LEAD_LIMITS, ...options.limits };
  const row = await readTask(taskId), conversation = row.conversation!;
  const lead = await leadContext(pool, row.project_id);
  if (!lead || !row.conversation_id) throw new DomainError('NOT_LEAD', '这个项目不是企业线索的空间。');
  // K06-4: the turn starts from the version or lead scheme the member was looking at; the draft begins as that design.
  const base = await transaction(client => loadBase(client, row.conversation_id!, conversation.base));
  // K06-7: the conversation's active memory, and its members' messages by turn so remember can check its quote.
  const memory = await conversationMemory(row.conversation_id, row.turn!);
  const world = { ...await leadWorld(row.project_id, row.expected_revision), base: draftOf(base), baseDesign: base, memory };
  const prompt = leadPrompt({ lead, baseScheme: basePrompt(base, world.state.fixedFacts, world.styles), memory: memoryMarkdown(memory.active),
    recentTurns: await recentTurns(pool, row.conversation_id, row.turn!), currentTurn: row.turn!, userMessage: conversation.input.message });
  let steps = await readSteps(taskId);
  // A result saved before an interruption may not have been settled yet; settlement is idempotent.
  for (const step of steps) if (step.kind === 'model' && step.modelCallId && step.status !== 'running')
    await settleCall(step.modelCallId, { inputTokens: step.inputTokens, outputTokens: step.outputTokens, outcome: step.status === 'ok' ? 'ok' : 'failed', elapsedMs: step.elapsedMs ?? undefined });
  let configuration: ModelConfiguration | null = null;
  for (;;) {
    const models = steps.filter(step => step.kind === 'model'), tools = steps.filter(step => step.kind === 'tool'), last = models.at(-1);
    if (last?.status === 'running') {
      // Sent, but its result was never saved: do not call again; usage stays at the reservation, marked unverified.
      if (last.modelCallId) await settleCall(last.modelCallId, { inputTokens: null, outputTokens: null, outcome: 'unknown' });
      await transaction(async (client, tx) => { await fenced(client, claim); await tx.update(agentSteps).set({ status: 'unknown', finishedAt: sql`now()` }).where(eq(agentSteps.id, last.id)); });
      return finishLeadTurn(claim, world, await readSteps(taskId), { stop: { code: 'MODEL_OUTCOME_UNKNOWN', message: stops.MODEL_OUTCOME_UNKNOWN() }, failed: true });
    }
    if (last?.status === 'failed' || last?.status === 'unknown') {
      const failure = (last.output as ModelOutput | null)?.failure ?? 'MODEL_STREAM_ERROR';
      return finishLeadTurn(claim, world, steps, { stop: { code: failure, message: '这一轮没有得到有效结果。' }, failed: true });
    }
    if (last?.status === 'ok') {
      const output = last.output as ModelOutput;
      if (!output.calls.length) return finishLeadTurn(claim, world, steps, { reply: output.text.trim() });
      const pending = output.calls.find(call => !tools.some(tool => tool.modelSeq === last.seq && tool.toolCallId === call.toolCallId));
      if (pending) {
        if (tools.length >= limits.toolCalls) return finishLeadTurn(claim, world, steps, { stop: { code: 'TOOL_LIMIT', message: stops.TOOL_LIMIT(limits.toolCalls) } });
        await runTool(claim, last.seq, steps.length + 1, pending, world, foldDraft(tools, world.base), foldMemory(tools, world.memory.active));
        steps = await readSteps(taskId); continue;
      }
    }
    if (models.length >= limits.modelCalls) return finishLeadTurn(claim, world, steps, { stop: { code: 'MODEL_CALL_LIMIT', message: stops.MODEL_CALL_LIMIT(limits.modelCalls) } });
    const turnStarted = models[0]?.startedAt.getTime() ?? Date.now(), remaining = limits.ms - (Date.now() - turnStarted);
    if (remaining <= 0) return finishLeadTurn(claim, world, steps, { stop: { code: 'TIME_LIMIT', message: stops.TIME_LIMIT(limits.ms) } });
    const messages = leadMessages(prompt, steps), bytes = Buffer.byteLength(JSON.stringify(messages) + leadInstructions, 'utf8');
    if (bytes > limits.contextBytes) return finishLeadTurn(claim, world, steps, { stop: { code: 'CONTEXT_LIMIT', message: stops.CONTEXT_LIMIT() } });

    const current = await readTask(taskId);
    configuration ??= admittedConfigurations(options.configurations ?? (options.model ? [{ id: 'test-primary', modelId: 'injected-test-model',
      profiles: ['edit_fast', 'design_quality'], admission: { accepted: true, evidence: 'controlled SDK protocol fixture', kind: 'protocol-fixture' },
      createModel: () => options.model! }] : [await workspaceConfiguration(current)]), selectModelProfile(conversation.input, spatialStateSchema.parse(conversation.context)))[0] ?? null;
    if (!configuration) throw new DomainError('MODEL_NOT_ADMITTED', '没有匹配此任务的已验收平台配置，已有成果保留。');
    const model = configuration.createModel(() => {});
    let reservation: Awaited<ReturnType<typeof reserveQueued>> | null = null;
    try {
      reservation = configuration.quota ? await reserveQueued({ ...configuration.quota, inputTokens: bytes, userId: row.actor_id, taskId }) : null;
    } catch (error) {
      // Quota used up or the queue too long: stop and answer with what is saved.
      if (error instanceof DomainError) return finishLeadTurn(claim, world, steps, { stop: { code: error.code, message: error.message }, failed: !models.length });
      throw error;
    }
    const seq = steps.length + 1, timeoutMs = configuration.timeoutMs ?? MODEL_TIMEOUT_MS;
    const versions = { model: configuration.modelId, configurationId: configuration.id, instructionsVersion: LEAD_INSTRUCTIONS_VERSION,
      toolContractVersion: LEAD_TOOL_CONTRACT_VERSION, timeoutMs, maxOutputTokens: configuration.maxOutputTokens ?? MODEL_MAX_OUTPUT_TOKENS };
    try {
      await transaction(async (client, tx) => {
        const task = await fenced(client, claim);
        await tx.insert(agentSteps).values({ taskId, projectId: task.project_id, seq, kind: 'model', name: configuration!.modelId, status: 'running',
          input: { instructions: leadInstructions, messages, tools: Object.keys(leadTools) }, versions, modelCallId: reservation?.callId ?? null });
        task.conversation!.phase = 'calling_model';
        task.conversation!.configuration ??= { model: versions.model, configurationId: versions.configurationId, profile: 'design_quality', instructionsVersion: versions.instructionsVersion,
          toolContractVersion: versions.toolContractVersion, policyVersion: 'lead-loop-1', timeoutMs, maxOutputTokens: versions.maxOutputTokens, maxRetries: 0 };
        await tx.update(designTasks).set({ conversation: task.conversation, usageReserved: 1 }).where(eq(designTasks.id, taskId));
        // A new call replaces the text streamed by the previous one in the panel.
        if (models.length) await appendEvent(client, taskId, 'text', { text: '', source: 'model', provisional: true, completeReply: true, generation: claim.generation, intentVersion: intentOf(task) });
        await appendEvent(client, taskId, 'status', { status: 'running', phase: 'calling_model', step: models.length + 1, generation: claim.generation, intentVersion: intentOf(task) });
      });
    } catch (error) {
      if (reservation) await settleCall(reservation.callId, { inputTokens: 0, outputTokens: 0, outcome: 'not_sent' });
      throw error;
    }
    const signal = AbortSignal.any([abort, AbortSignal.timeout(Math.min(timeoutMs, Math.max(remaining, 30_000)))]);
    const { output, usage, elapsedMs } = await callModel({ model, messages, signal, maxOutputTokens: versions.maxOutputTokens, providerOptions: configuration.providerOptions,
      onText: text => transaction(async client => { const task = await fenced(client, claim);
        await appendEvent(client, taskId, 'text', { text, source: 'model', provisional: true, generation: claim.generation, intentVersion: intentOf(task) }); }) });
    await transaction(async (client, tx) => {
      await fenced(client, claim);
      await tx.update(agentSteps).set({ status: output.failure ? 'failed' : 'ok', output, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, elapsedMs, finishedAt: sql`now()` })
        .where(and(eq(agentSteps.taskId, taskId), eq(agentSteps.seq, seq)));
      await tx.update(designTasks).set({ usageUsed: sql`${designTasks.usageUsed} + 1`, usageReserved: 0 }).where(eq(designTasks.id, taskId));
      await appendEvent(client, taskId, 'usage', { ...usage, unit: 'token', elapsedMs, step: models.length + 1 });
    });
    if (reservation) await settleCall(reservation.callId, { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, outcome: output.failure ? 'failed' : 'ok', elapsedMs });
    if (options.afterModelPersisted) await options.afterModelPersisted(seq);
    steps = await readSteps(taskId);
  }
}

/** Run one tool call and save it with its result in the same transaction: a saved call never runs again. */
async function runTool(claim: TaskClaim, modelSeq: number, seq: number, call: ToolCall, world: LeadWorld, draft: LeadDraft, memory: MemoryLine[]) {
  const started = performance.now(), result = executeLeadTool(call.toolName, call.input, world, draft, memory);
  await transaction(async (client, tx) => {
    const task = await fenced(client, claim);
    const [{ id: stepId }] = await tx.insert(agentSteps).values({ taskId: claim.taskId, projectId: task.project_id, seq, kind: 'tool', name: call.toolName, modelSeq, toolCallId: call.toolCallId,
      status: result.status, input: (call.input ?? {}) as object, output: result.output, elapsedMs: Math.round(performance.now() - started), finishedAt: sql`now()` })
      .returning({ id: agentSteps.id });
    // K06-7: the memory write shares the call record's transaction, so a replayed turn never writes it twice.
    if (result.status === 'ok' && call.toolName === 'remember') {
      const value = call.input as { text: string; turn: number; quote: string };
      await tx.insert(conversationMemories).values({ id: String(result.output.id), conversationId: task.conversation_id!, text: value.text.trim(), sourceTurn: value.turn,
        quote: value.quote.trim(), createdByStep: stepId });
    }
    if (result.status === 'ok' && call.toolName === 'forget')
      await tx.update(conversationMemories).set({ status: 'forgotten', forgetReason: String((call.input as { reason: string }).reason).trim(), forgottenByStep: stepId,
        forgottenAt: sql`now()` }).where(and(eq(conversationMemories.id, String(result.output.id)), eq(conversationMemories.conversationId, task.conversation_id!)));
    if (task.conversation!.phase !== 'using_tools') {
      task.conversation!.phase = 'using_tools';
      await tx.update(designTasks).set({ conversation: task.conversation }).where(eq(designTasks.id, claim.taskId));
    }
    await appendEvent(client, claim.taskId, 'status', { status: 'running', phase: 'using_tools', tool: call.toolName, result: result.status, generation: claim.generation, intentVersion: intentOf(task) });
    // K06-3: the business step members see, saved with the call record so the process replays in order after a reconnect.
    const step = designStep(call.toolName, call.input, result, world);
    if (step) await appendEvent(client, claim.taskId, 'step', { ...step, seq, elapsedMs: Math.round(performance.now() - started), generation: claim.generation, intentVersion: intentOf(task) });
  });
}

/** A base design as the loop's starting draft. */
const draftOf = (base: BaseDesign | null): LeadDraft => base ? { tilings: new Map(groupsOf(base.design).map(group => [group.finishIds[0], group])),
  softStyleId: base.softStyle?.styleId ?? null, softChoices: base.softChoices.map(choice => choice.styleId), name: null, summary: null } : emptyDraft();
type TurnWorld = LeadWorld & { baseDesign: BaseDesign | null };

/**
 * End the turn with what is saved (K06-4, ADR-0021). The application decides whether the turn makes a version: the
 * scheme was changed, the whole check passes (checked again here) and the result differs from the latest version.
 * Otherwise the outcome carries the application's conclusion (note) — no change, still vN, or the same as vN.
 */
async function finishLeadTurn(claim: TaskClaim, world: TurnWorld, steps: Step[], end: { reply?: string; stop?: Stop; failed?: boolean }) {
  await transaction(async (client, tx) => {
    const row = await fenced(client, claim), conversation = row.conversation!;
    const [project] = await tx.select({ revision: projects.revision }).from(projects)
      .where(and(eq(projects.id, row.project_id), canAccessProject(projects.id, row.actor_id))).for('update');
    if (!project || project.revision !== row.expected_revision) throw new DomainError('REVISION_CONFLICT', '项目已有新修订，本轮结果未保存；请重新发起。', 409);
    const tools = steps.filter(step => step.kind === 'tool'), models = steps.filter(step => step.kind === 'model'), draft = foldDraft(tools, world.base);
    const [latest] = await tx.select({ n: schemeVersions.n }).from(schemeVersions).where(eq(schemeVersions.conversationId, row.conversation_id!)).orderBy(desc(schemeVersions.n)).limit(1);
    const still = latest ? `仍是 v${latest.n}` : world.baseDesign ? `仍是${world.baseDesign.label}` : '';
    const unchanged = (why = '') => `${why}方案没有改变${still ? `，${still}` : ''}。`;
    // outcome.message is the full sentence (the model reads it in later turns); note is the short form on the reply's meta line.
    const decision = draftDecision(draft, { name: world.baseDesign?.name ?? `第 ${row.turn ?? 1} 轮方案`, summary: world.baseDesign?.summary ?? 'Agent 按本轮要求出的整体方案' });
    let outcome: ConversationOutcome, conclusion: string | null = null;
    if (changedScheme(tools) && decision) {
      const result = await saveVersionInTransaction(client, { conversationId: row.conversation_id!, projectId: row.project_id, taskId: row.id, actorId: row.actor_id,
        base: conversation.base ?? null, baseDesign: world.baseDesign, baseRevision: row.expected_revision, decision });
      await fenced(client, claim);
      if (result.status === 'version') await appendEvent(client, row.id, 'step', { kind: 'render', title: '出图', summary: `v${result.n} · ${!result.rooms.length ? '效果图已排队' : result.rooms.length > 3 ? `${result.rooms.slice(0, 3).join('、')}等 ${result.rooms.length} 间` : result.rooms.join('、')}`, status: 'done',
        finishIds: [], points: [], version: result.n, seq: steps.length + 1, elapsedMs: 0, generation: claim.generation, intentVersion: intentOf(row) });
      if (result.status === 'version') outcome = { kind: 'scheme_version', message: `已生成 v${result.n}，正在出图；客户看不到，采用后才会成为待审方案。`,
        version: { id: result.id, n: result.n }, schemeIssues: result.issues };
      else if (result.status === 'same') outcome = { kind: 'no_change', message: `结果和 ${result.label} 相同，没有生成新版本。`, note: `结果和 ${result.label} 相同` };
      else outcome = { kind: 'no_change', message: `${result.message}${unchanged()}`, schemeIssues: result.issues, note: still ? `没通过校验，${still}` : '没通过校验' };
    } else if (changedScheme(tools)) {
      const issue: SchemeCandidateIssue = draft.tilings.size ? { code: 'SOFT_STYLE_MISSING', severity: 'conflict', message: '草稿没有软装风格' }
        : { code: 'DRAFT_EMPTY', severity: 'conflict', message: '草稿没有铺贴' };
      outcome = { kind: 'no_change', message: unchanged(`草稿不完整（${issue.message}），`), schemeIssues: [issue], note: still ? `草稿不完整，${still}` : '草稿不完整' };
    } else outcome = { kind: 'answer', message: '本轮已回复，空间未修改。' };
    const saved = outcome.kind === 'scheme_version', failed = !!end.failed && !saved;
    const said = end.reply || (end.stop ? `${end.stop.message}${saved ? `已完成的改动已保存为 v${outcome.version!.n}。` : ''}` : '');
    // The conclusion stays out of the reply: the panel shows it as a quiet line under it (outcome.note).
    const reply = said || null;
    const known = (key: 'inputTokens' | 'outputTokens') => models.every(step => step[key] !== null) ? models.reduce((sum, step) => sum + (step[key] ?? 0), 0) : null;
    const usage = { inputTokens: known('inputTokens'), outputTokens: known('outputTokens') };
    const lastOutput = models.at(-1)?.output as ModelOutput | undefined;
    conversation.modelUsage = usage;
    conversation.response = { reply: failed ? null : reply, failure: end.stop?.code ?? null, usage, finishReason: lastOutput?.finishReason ?? null,
      elapsedMs: models.reduce((sum, step) => sum + (step.elapsedMs ?? 0), 0), providerStatus: lastOutput?.providerStatus ?? null,
      ...(lastOutput?.providerError ? { providerError: lastOutput.providerError } : {}), modelCalls: models.length, toolCalls: tools.length,
      decision: null, text: '', streamedReply: '', firstReplyMs: null };
    conversation.phase = 'finished';
    if (!failed) conversation.outcome = outcome;
    const status = failed ? 'failed' : 'completed', error = failed ? { code: end.stop!.code, message: end.stop!.message } : null;
    await tx.update(designTasks).set({ conversation, status, nextStep: 1, leaseUntil: null, usageReserved: 0, error }).where(eq(designTasks.id, row.id));
    if (!failed && reply) await appendEvent(client, row.id, 'text', { text: reply, source: 'model', provisional: true, completeReply: true, generation: claim.generation, intentVersion: intentOf(row) });
    await appendEvent(client, row.id, 'status', { status, phase: 'finished', ...(failed ? { message: error!.message } : { outcome }), intentVersion: intentOf(row) });
  });
}
