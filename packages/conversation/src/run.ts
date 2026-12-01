import type { LanguageModel } from 'ai';
import { DomainError, spatialStateSchema } from '../../contracts/src/project';
import type { ConversationOutcome } from '../../contracts/src/tasks';
import { executeCommandInTransaction } from '../../commands/src/service';
import { and, eq, sql } from 'drizzle-orm';
import { db, pool, transaction, type Database } from '../../persistence/src/client';
import { leadContext, proposeSchemeInTransaction } from '../../finish-requests/src/agent';
import { designTasks, operations, projects, taskEvents } from '../../persistence/src/schema';
import { canAccessProject } from '../../workspaces/src/access';
import { appendEvent, taskRow, type TaskRow } from '../../tasks/src/service';
import { claimTask, fenced, type TaskClaim } from '../../tasks/src/runner';
import { resolveConversation, promptOf, MODEL_MAX_OUTPUT_TOKENS, MODEL_TIMEOUT_MS, INSTRUCTIONS_VERSION, type ModelResponse } from './model';
import { exactLocalCommand } from './intent';
import { applyBriefProposal } from './brief';
import { recentTurns } from './thread';
import { randomUUID } from 'node:crypto';
import { execution, hasRetainedWork, reserveAttempt, settleAttempt } from '../../tasks/src/budget';
import { admittedConfigurations, registryConfiguration, type ModelConfiguration } from './configurations';
import { reserveCall, settleCall } from '../../model-registry/src/grants';
import { setTimeout as delay } from 'node:timers/promises';

// Quota (ADR-0018): every registry call reserves before it is sent and settles after. A busy enterprise or service
// queues here for a bounded time; settlement is idempotent, so replays and recovery settle the same reservation once.
async function workspaceConfiguration(row: TaskRow) {
  const [project] = await db.select({ workspaceId: projects.workspaceId }).from(projects).where(eq(projects.id, row.project_id));
  return registryConfiguration(project.workspaceId, row.conversation!.selectedModel ?? null);
}
async function reserveQueued(input: Parameters<typeof reserveCall>[0]) {
  for (let waited = 0; ; waited += 2000) {
    try { return await reserveCall(input); }
    catch (error) {
      const busy = error instanceof DomainError && (error.code === 'ENTERPRISE_BUSY' || error.code === 'SERVICE_BUSY');
      if (!busy) throw error;
      if (waited >= 120_000) throw new DomainError('MODEL_QUEUE_TIMEOUT', '排队时间过长，本轮没有调用模型；已有成果保留，请稍后再试。', 429);
      await delay(2000);
    }
  }
}
async function settlePending(row: TaskRow, outcome: string) {
  const callId = row.conversation!.modelCallId;
  if (!callId) return;
  const response = row.conversation!.response as ModelResponse | null;
  await settleCall(callId, { inputTokens: response?.usage.inputTokens ?? null, outputTokens: response?.usage.outputTokens ?? null,
    outcome, elapsedMs: response?.elapsedMs !== undefined ? Math.round(response.elapsedMs) : undefined });
}
import { planRoomCandidateInTransaction } from '../../layout-planner/src/service';
import { prepareLayoutProposal } from './layout-decision';
import { selectModelProfile } from './profile';

export type ConversationRunOptions = {
  /** Test injection into the real SDK boundary, not a production alternative. */
  model?: LanguageModel;
  /** Controlled protocol-test registry; never accepted from HTTP or model output. */
  configurations?: ModelConfiguration[];
  afterResponsePersisted?: () => Promise<void>;
  beforeCommit?: () => Promise<void>;
  intentVersion?: number;
};
async function saveConversation(tx: Database, row: TaskRow) {
  await tx.update(designTasks).set({ conversation: row.conversation }).where(eq(designTasks.id, row.id));
}
/** Full task row in the snake_case shape shared with the tasks runner. */
async function readTask(taskId: string) {
  const [t] = await db.select().from(designTasks).where(eq(designTasks.id, taskId));
  return taskRow(t);
}
const leaseFromNow = sql`clock_timestamp() + interval '15 seconds'`;
async function fail(claim: TaskClaim, code: string, message: string) {
  await transaction(async (client, tx) => {
    const row = await fenced(client, claim);
    row.conversation!.phase = 'finished';
    settleAttempt(row); execution(row).stopReason = code;
    await saveConversation(tx, row);
    const unknownCall = row.conversation!.callStarted && !row.conversation!.response;
    const status = hasRetainedWork(row) ? 'partial' : 'failed';
    await tx.update(designTasks).set({ status, leaseUntil: null, usageUsed: sql`${designTasks.usageUsed} + ${unknownCall ? row.usage_reserved : 0}`,
      usageReserved: 0, error: { code, message } }).where(eq(designTasks.id, row.id));
    await appendEvent(client, row.id, 'status', { status, phase: 'finished', message, intentVersion: row.conversation!.brief?.intentVersion ?? 1 });
  });
}
async function preserveRetryOnLostFence(claim: TaskClaim, error: unknown) {
  const [row] = await db.select({ status: designTasks.status, generation: designTasks.generation }).from(designTasks).where(eq(designTasks.id, claim.taskId));
  // A cancelled task or newer owner needs no acknowledgement from this attempt. An expired
  // current owner must fail the queue callback, otherwise ACK would strand the saved response.
  if (row?.status === 'running' && row.generation === claim.generation) throw error;
}
async function heartbeat(claim: TaskClaim) {
  await transaction(async (client, tx) => {
    await fenced(client, claim);
    await tx.update(designTasks).set({ leaseUntil: leaseFromNow }).where(eq(designTasks.id, claim.taskId));
  });
}
async function commitResponse(claim: TaskClaim, response: ModelResponse) {
  await transaction(async (client, tx) => {
    const row = await fenced(client, claim), conversation = row.conversation!;
    const decision = response.decision;
    if (response.failure || !decision) throw new DomainError(response.failure ?? 'MODEL_EMPTY_RESPONSE', '模型没有返回完整、有效的本轮结果；空间未修改。');
    if (typeof response.reply !== 'string' || !response.reply.trim())
      throw new DomainError('MODEL_REPLY_REQUIRED', '旧版或不完整响应缺少本轮答复，空间未修改；请重新发起本轮。');
    // Even read-only answers are explicitly tied to the accepted project revision.
    const [project] = await tx.select({ revision: projects.revision }).from(projects)
      .where(and(eq(projects.id, row.project_id), canAccessProject(projects.id, row.actor_id))).for('update');
    if (!project || project.revision !== row.expected_revision) throw new DomainError('REVISION_CONFLICT', '项目已有新修订，本轮旧结果未应用；请重新发起。', 409);
    // UI discards abandoned-generation drafts. Replaying a durable, complete response in the
    // current generation preserves the answer after recovery without invoking the model again.
    const [hasCurrentReply] = await tx.select({ one: sql`1` }).from(taskEvents).where(and(eq(taskEvents.taskId, row.id), eq(taskEvents.type, 'text'),
      sql`${taskEvents.data}->>'source' = 'model'`, sql`${taskEvents.data}->>'generation' = ${String(claim.generation)}`)).limit(1);
    if (!hasCurrentReply) await appendEvent(client, row.id, 'text', { text: response.reply, source: 'model', provisional: true,
      completeReply: true, replayedFromCheckpoint: true, generation: claim.generation, intentVersion: conversation.brief?.intentVersion ?? 1 });
    if (decision.kind !== 'propose_layout' && response.brief && conversation.brief) {
      applyBriefProposal(conversation.brief, response.brief);
      await saveConversation(tx, row);
    }
    let outcome: ConversationOutcome;
    if (decision.kind === 'propose_scheme') {
      // K03 (ADR-0019): the application checks and stores the candidate; a rejected proposal stores nothing.
      const result = await proposeSchemeInTransaction(client, { projectId: row.project_id, actorId: row.actor_id, taskId: row.id,
        operationId: conversation.operationId, baseRevision: row.expected_revision, decision });
      await fenced(client, claim);
      outcome = result.status === 'candidate'
        ? { kind: 'scheme_candidate', message: '整体方案候选已生成并通过校验，正在出图；空间和已有方案都没有改变，采用后才会成为待审方案。',
          schemeCandidateId: result.candidateId, schemeIssues: result.issues }
        : { kind: 'no_change', message: result.message, schemeIssues: result.issues };
    }
    else if (decision.kind === 'answer' || decision.kind === 'clarification') {
      // Generated prose is never promoted to an authoritative claim that a mutation occurred.
      outcome = { kind: decision.kind, message: decision.kind === 'answer' ? '本轮已回复，空间未修改。' : '本轮需要补充信息，空间未修改。' };
    }
    else if (decision.kind === 'propose_layout') {
      if (!conversation.brief) throw new DomainError('BRIEF_REQUIRED', '请先提供可追溯的居住需求。');
      const prepared = prepareLayoutProposal(conversation.brief, decision, response.brief);
      conversation.brief = prepared.brief;
      const effectiveDecision = prepared.decision;
      conversation.effectiveDecision = effectiveDecision; await saveConversation(tx, row);
      const result = await planRoomCandidateInTransaction(client, { ownerId: row.actor_id, projectId: row.project_id,
        baseRevision: row.expected_revision, operationId: conversation.operationId, taskId: row.id,
        intentVersion: conversation.brief.intentVersion, decision: effectiveDecision, brief: conversation.brief, input: conversation.input });
      // Planner adds only independently verified application-owned input IDs to its provenance.
      conversation.effectiveDecision = { ...effectiveDecision, sourceInputIds: result.report.source.inputIds };
      await fenced(client, claim);
      if (result.status === 'recommended') {
        conversation.brief.scope = 'single_room_candidate';
        outcome = { kind: 'candidate', message: '单房间推荐已生成并检查，当前方案尚未改变；请查看后选择是否采用。',
          candidateId: result.candidateId, candidateRevision: result.candidateRevision, checkId: result.checkId, planReport: result.report };
      } else outcome = { kind: result.status === 'needs_input' ? 'clarification' : 'no_change', message: result.report.reason, planReport: result.report };
    }
    else {
      const state = spatialStateSchema.parse(conversation.context), intent = conversation.brief?.inputs.at(-1)?.kind === 'confirmation'
        ? { clarification: '本轮只确认居住需求，不授权空间修改。' } : exactLocalCommand(conversation.input, state, decision);
      if ('clarification' in intent) outcome = { kind: 'clarification', message: intent.clarification };
      else {
        await executeCommandInTransaction(client, { userId: row.actor_id }, row.project_id,
          { operationId: conversation.operationId, expectedRevision: row.expected_revision, command: intent.command });
        const result = (await tx.select({ result: operations.result }).from(operations)
          .where(and(eq(operations.actorId, row.actor_id), eq(operations.id, conversation.operationId))))[0].result as { revision: number };
        await fenced(client, claim); // Project lock waits cannot allow a stale generation to commit.
        const object = state.currentLayout.objects.find(item => item.id === intent.objectId)!;
        const after = intent.command as Extract<typeof intent.command, { type: 'move-furniture' }>;
        outcome = { kind: 'applied', message: decision.kind === 'move' ? '已按原请求的方向和距离移动所选家具，可在空间中查看并撤销。' : '已按原请求旋转所选家具，可在空间中查看并撤销。',
          operationId: conversation.operationId, projectRevision: result.revision, objectId: intent.objectId };
        await appendEvent(client, row.id, 'operation', { operationId: conversation.operationId, revision: result.revision, objectId: intent.objectId,
          before: { x: object.position.x, z: object.position.z, yaw: object.yaw }, after: { x: after.x, z: after.z, yaw: after.yaw }, authoritative: true });
        row.expected_revision = result.revision;
      }
    }
    const brief = conversation.brief;
    if (brief && outcome.kind === 'clarification' && !brief.questions.some(question => question.status === 'open')) {
      const prompt = decision.kind === 'clarification' ? response.reply : outcome.message;
      const key = 'clarification-' + prompt.replace(/[\s\p{P}]/gu, '').slice(0, 60);
      if (!brief.questions.some(question => question.key === key || question.prompt === prompt))
        brief.questions.push({ id: randomUUID(), key, prompt: prompt.slice(0, 600), status: 'open', createdAtIntentVersion: brief.intentVersion, answerInputId: null });
    }
    if (brief) {
      if (!response.brief) brief.workCompleted = ['已保存本轮答复'];
      if (outcome.kind === 'applied') brief.workCompleted.push('已提交精确局部修改');
      if (outcome.kind === 'candidate') brief.workCompleted.push('已生成并检查单房间候选');
      if (outcome.kind === 'scheme_candidate') brief.workCompleted.push('已生成并检查整体方案候选');
      if (response.brief && outcome.kind === 'answer') outcome.message = '本轮需求整理已保存，空间未修改；尚未生成或采用设计方案。';
    }
    // A scheme candidate lives on the lead, not in the task: the turn completes, so other members can keep working on the lead.
    // K06-1: a lead turn never waits for input; open questions stay in its reply and the conversation carries them.
    const status = outcome.kind === 'candidate' ? 'waiting_selection' : outcome.planReport?.status === 'not_found' ? 'partial'
      : !row.conversation_id && brief?.questions.some(question => question.status === 'open') ? 'waiting_input' : 'completed';
    conversation.phase = 'finished'; conversation.outcome = outcome;
    await saveConversation(tx, row);
    await fenced(client, claim);
    await tx.update(designTasks).set({ status, nextStep: 1, expectedRevision: row.expected_revision, leaseUntil: null, usageReserved: 0,
      error: status === 'partial' ? { code: 'LAYOUT_NOT_FOUND', message: outcome.message } : null }).where(eq(designTasks.id, row.id));
    await appendEvent(client, row.id, 'status', { status, phase: 'finished', outcome, intentVersion: brief?.intentVersion ?? 1 });
  });
}
/** One bounded invocation using the existing task lease/state machine. No daemon or queue polling. */
export async function runConversationTask(taskId: string, options: ConversationRunOptions = {}) {
  const claim = await claimTask(taskId, options.intentVersion);
  if (!claim) return;
  const abort = new AbortController();
  let heartbeatWork: Promise<void> | null = null;
  const timer = setInterval(() => {
    if (heartbeatWork) return;
    heartbeatWork = heartbeat(claim).catch(() => abort.abort()).finally(() => { heartbeatWork = null; });
  }, 4000);
  try {
    // At most initial + one known-rejection retry + one admitted fallback per intent.
    for (let cycle = 0; cycle < 4; cycle++) {
    let row = await readTask(taskId);
    let response = row.conversation!.response as ModelResponse | null;
    // Saved complete results are reusable even if the current provider configuration is gone.
    if (response) await settlePending(row, response.failure ? 'failed' : 'ok');
    if (response && !response.failure) {
      if (options.beforeCommit) await options.beforeCommit();
      await commitResponse(claim, response); return;
    }
    const budget = execution(row), intentVersion = row.conversation!.brief?.intentVersion ?? 1;
    const attempts = budget.attempts.filter(attempt => attempt.intentVersion === intentVersion);
    if (response?.failure) {
      const previous = attempts.at(-1);
      if (previous?.outcome !== 'rejected') {
        await commitResponse(claim, response); return;
      }
      if (attempts.length >= 3) throw new DomainError('MODEL_RETRY_LIMIT', '平台模型仍不可用，已停止有限重试；已有成果保留。');
    }
    if (!response && row.conversation!.callStarted) {
      await settlePending(row, 'unknown');
      await fail(claim, 'MODEL_OUTCOME_UNKNOWN', '先前模型调用的完整结果未保存，用量待核对；为避免重复调用，本轮已停止。'); return;
    }
    const profile = selectModelProfile(row.conversation!.input, spatialStateSchema.parse(row.conversation!.context));
    const registry = admittedConfigurations(options.configurations ?? (options.model ? [{ id: 'test-primary', modelId: 'injected-test-model',
      profiles: ['edit_fast', 'design_quality'], admission: { accepted: true, evidence: 'controlled SDK protocol fixture', kind: 'protocol-fixture' },
      createModel: () => options.model! }] : [await workspaceConfiguration(row)]), profile);
    const configuration = registry[attempts.length >= 2 ? 1 : 0];
    if (!configuration) throw new DomainError(attempts.length ? 'MODEL_NO_ADMITTED_FALLBACK' : 'MODEL_NOT_ADMITTED',
      attempts.length ? '所选模型暂不可用，不会自动换用其他模型；请改选模型后再试，已有成果保留。' : '没有匹配此任务的已验收平台配置，已有成果保留。');
    if (response) {
      // Durable retry preparation: a restart sees the same rejected attempt and next config.
      await transaction(async (client, tx) => {
        const current = await fenced(client, claim);
        current.conversation!.callStarted = false; current.conversation!.response = null; current.conversation!.phase = 'accepted';
        await saveConversation(tx, current);
        await tx.update(designTasks).set({ generation: sql`${designTasks.generation} + 1`, leaseUntil: leaseFromNow }).where(eq(designTasks.id, taskId));
        claim.generation++;
        await appendEvent(client, taskId, 'status', { status: 'running', phase: 'accepted', generation: claim.generation,
          intentVersion, reason: attempts.length === 1 ? 'retry' : 'fallback', message: attempts.length === 1 ? '平台请求被拒绝，进行一次有限重试。' : '切换到已验收的备用配置。' });
      });
      response = null;
    }
    if (!response) {
      let model: LanguageModel; let networkDispatches = 0;
      try { model = configuration.createModel(() => { networkDispatches++; }); } catch {
        await fail(claim, 'MODEL_NOT_CONFIGURED', '平台模型配置不可用；空间未修改。'); return;
      }
      const enterprise = await leadContext(pool, row.project_id);
      // K06-1: earlier turns of the lead conversation, so a failed or cancelled turn never loses the context.
      const turns = enterprise && row.conversation_id ? await recentTurns(pool, row.conversation_id, row.turn!) : undefined;
      // The limit bounds what is actually sent: a lead's turn sends its catalog context instead of the full geometry.
      const promptBytes = (conversation: NonNullable<TaskRow['conversation']>) => Buffer.byteLength(JSON.stringify(promptOf({ input: conversation.input,
        state: spatialStateSchema.parse(conversation.context), brief: conversation.brief, enterprise, recentTurns: turns })), 'utf8');
      const contextBytes = promptBytes(row.conversation!);
      // Bytes over-count tokens, so the input estimate never under-reserves.
      const reservation = configuration.quota ? await reserveQueued({ ...configuration.quota, inputTokens: contextBytes + 8000, userId: row.actor_id, taskId }) : null;
      try {
      row = await transaction(async (client, tx) => {
        const current = await fenced(client, claim);
        const [project] = await tx.select({ revision: projects.revision }).from(projects)
          .where(and(eq(projects.id, current.project_id), canAccessProject(projects.id, current.actor_id)));
        if (!project || project.revision !== current.expected_revision) throw new DomainError('REVISION_CONFLICT', '项目已更新，本轮未调用模型。', 409);
        reserveAttempt(current, { configurationId: configuration.id, profile,
          reason: attempts.length === 0 ? 'initial' : attempts.length === 1 ? 'retry' : 'fallback',
          contextBytes: promptBytes(current.conversation!) });
        current.conversation!.callStarted = true; current.conversation!.phase = 'calling_model'; current.conversation!.modelCallId = reservation?.callId ?? null;
        current.conversation!.configuration = { model: configuration.modelId, configurationId: configuration.id, profile,
          instructionsVersion: INSTRUCTIONS_VERSION, toolContractVersion: 'resolve-turn-5-scheme', policyVersion: 'bounded-execution-1',
          timeoutMs: configuration.timeoutMs ?? MODEL_TIMEOUT_MS, maxOutputTokens: configuration.maxOutputTokens ?? MODEL_MAX_OUTPUT_TOKENS, maxRetries: 0 };
        await saveConversation(tx, current);
        await tx.update(designTasks).set({ usageReserved: 1 }).where(eq(designTasks.id, taskId));
        await appendEvent(client, taskId, 'status', { status: 'running', phase: 'calling_model', generation: claim.generation, intentVersion: current.conversation!.brief?.intentVersion ?? 1 });
        return current;
      });
      } catch (error) {
        // Nothing was sent: release the reservation at zero.
        if (reservation) await settleCall(reservation.callId, { inputTokens: 0, outputTokens: 0, outcome: 'not_sent' });
        throw error;
      }
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(configuration.timeoutMs ?? MODEL_TIMEOUT_MS)]);
      response = await resolveConversation({ model, providerOptions: configuration.providerOptions, maxOutputTokens: configuration.maxOutputTokens, enterprise, recentTurns: turns, input: row.conversation!.input, brief: row.conversation!.brief, state: spatialStateSchema.parse(row.conversation!.context), signal,
        onText: text => transaction(async client => { const current = await fenced(client, claim); await appendEvent(client, taskId, 'text', { text, source: 'model', provisional: true, generation: claim.generation, intentVersion: current.conversation!.brief?.intentVersion ?? 1 }); }) });
      response.networkDispatches = networkDispatches;
      await transaction(async (client, tx) => {
        const current = await fenced(client, claim);
        current.conversation!.response = response; current.conversation!.modelUsage = response!.usage; current.conversation!.phase = 'validating';
        settleAttempt(current, response!);
        await saveConversation(tx, current);
        // The complete reply and response checkpoint share a transaction. Replay never appends it twice.
        if (!response!.failure && response!.reply && response!.reply !== response!.streamedReply)
          await appendEvent(client, taskId, 'text', { text: response!.reply, source: 'model', provisional: true, completeReply: true, generation: claim.generation, intentVersion: current.conversation!.brief?.intentVersion ?? 1 });
        // Response existence proves this call was settled: both writes share this transaction.
        await tx.update(designTasks).set({ usageUsed: sql`${designTasks.usageUsed} + 1`, usageReserved: 0 }).where(eq(designTasks.id, taskId));
        await appendEvent(client, taskId, 'usage', { ...response!.usage, unit: 'token', elapsedMs: response!.elapsedMs });
        await appendEvent(client, taskId, 'status', { status: 'running', phase: 'validating' });
      });
      if (reservation) await settleCall(reservation.callId, { inputTokens: response.usage.inputTokens, outputTokens: response.usage.outputTokens,
        outcome: response.failure ? 'failed' : 'ok', elapsedMs: Math.round(response.elapsedMs) });
      // Test hook simulates a process disappearing only after the durable response commit.
      if (options.afterResponsePersisted) { await options.afterResponsePersisted(); }
    }
    if (response.failure) continue;
    if (options.beforeCommit) await options.beforeCommit();
    await commitResponse(claim, response); return;
    }
    throw new DomainError('MODEL_RETRY_LIMIT', '本轮执行达到有限重试上限，已有成果保留。');
  } catch (error) {
    if (options.afterResponsePersisted && !(error instanceof DomainError)) throw error;
    const domain = error instanceof DomainError ? error : null;
    if (domain?.code === 'TASK_FENCE_LOST') await preserveRetryOnLostFence(claim, error);
    else {
      try { await fail(claim, domain?.code ?? 'CONVERSATION_FAILED', domain?.message ?? '本轮处理未完成；空间修改以已记录的操作结果为准。'); }
      catch (failure) { if (failure instanceof DomainError && failure.code === 'TASK_FENCE_LOST') await preserveRetryOnLostFence(claim, failure); else throw failure; }
    }
  } finally {
    clearInterval(timer); abort.abort(); if (heartbeatWork) await heartbeatWork;
  }
}
