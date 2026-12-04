import { and, asc, eq, inArray } from 'drizzle-orm';
import { DomainError, idSchema } from '../../contracts/src/project';
import { transaction } from '../../persistence/src/client';
import { agentSteps, designTasks, modelCalls, workspaceMembers } from '../../persistence/src/schema';
import { actorOf, supportOf, type Principal } from '../../workspaces/src/access';
import { memberRequest } from './agent';

// K06-8 (ADR-0020, AM06): one lead turn's call records, shown in 处理详情 as a timeline. Enterprise admins get the
// business content — the messages sent to the model (lead data, conversation, memory), what came back, each tool call's
// input and output. Our system instructions and the model / contract versions are 平台支持 only, and the route writes a
// 平台支持 read into the visit's 访问记录. Plain members do not get 处理详情.

export type CallRecord = {
  seq: number; kind: 'model' | 'tool'; name: string; status: 'running' | 'ok' | 'rejected' | 'failed' | 'unknown';
  /** Tool calls: the model call they came from and the provider's call id. */
  modelSeq: number | null; toolCallId: string | null;
  /** Model calls: instructions, the complete messages and the tool names sent. Tool calls: the arguments. */
  input: unknown; output: unknown;
  /** Model calls: model, configuration, instructions and tool contract versions, time and output limits. */
  versions: unknown;
  usage: { inputTokens: number | null; outputTokens: number | null; costFen: number | null; unverified: boolean } | null;
  elapsedMs: number | null; startedAt: string; finishedAt: string | null;
  /** Why a call failed, was refused, or was not repeated after an interruption; null when it went through. */
  note: string | null;
};
export type CallRecordsView = {
  task: { id: string; turn: number | null; status: string; attempts: number; error: unknown; createdAt: string; updatedAt: string;
    /** How many times the turn was taken up again after a Worker stopped; saved calls are never repeated. */
    resumed: number };
  records: CallRecord[];
  /** True for 平台支持: model calls also carry the system instructions and the versions (null for members). */
  raw: boolean;
};

type Row = typeof agentSteps.$inferSelect;
function noteOf(row: Row): string | null {
  const output = (row.output ?? {}) as Record<string, unknown>;
  if (row.kind === 'model') {
    if (row.status === 'unknown') return '调用已发出，但结果没有保存（处理中断）；按规则不再重发，本轮按已保存的记录结束。';
    if (row.status === 'running') return '进行中，或处理中断后尚未恢复。';
    if (row.status === 'failed') {
      const status = typeof output.providerStatus === 'number' ? ` · HTTP ${output.providerStatus}` : '';
      const detail = typeof output.providerError === 'string' ? ` · ${output.providerError}` : '';
      return `模型调用没有得到有效结果：${String(output.failure ?? 'MODEL_STREAM_ERROR')}${status}${detail}`;
    }
    return null;
  }
  if (row.status === 'ok') return null;
  const issues = Array.isArray(output.issues) ? (output.issues as { message?: string }[]).map(issue => issue.message).filter(Boolean) : [];
  return [typeof output.error === 'string' ? output.error : null, ...issues].filter(Boolean).join('；') || '工具没有执行成功。';
}

/** Enterprise admins and 平台支持 (AM06); plain members are refused, other enterprises do not find the turn. Instructions and versions are 平台支持 only. */
export async function readCallRecords(principal: Principal, workspaceId: string, requestId: string, taskId: string): Promise<CallRecordsView> {
  return transaction(async (client, tx) => {
    const row = await memberRequest(client, principal, workspaceId, requestId);
    const raw = supportOf(principal) === row.workspace_id;
    if (!raw) {
      const [me] = await tx.select({ role: workspaceMembers.role }).from(workspaceMembers)
        .where(and(eq(workspaceMembers.workspaceId, row.workspace_id), eq(workspaceMembers.userId, actorOf(principal))));
      if (me?.role !== 'admin') throw new DomainError('CALL_RECORDS_FORBIDDEN', '处理详情只对企业管理员开放。', 403);
    }
    const [task] = await tx.select().from(designTasks).where(and(eq(designTasks.id, idSchema.parse(taskId)), eq(designTasks.projectId, row.project_id)));
    if (!task?.conversationId) throw new DomainError('NOT_FOUND', '这一轮不存在。', 404);
    const rows = await tx.select().from(agentSteps).where(eq(agentSteps.taskId, task.id)).orderBy(asc(agentSteps.seq));
    const callIds = rows.flatMap(step => step.modelCallId ? [step.modelCallId] : []);
    const usage = new Map((callIds.length ? await tx.select({ id: modelCalls.id, costFen: modelCalls.costFen, unverified: modelCalls.unverified })
      .from(modelCalls).where(inArray(modelCalls.id, callIds)) : []).map(call => [call.id, call]));
    return {
      raw,
      task: { id: task.id, turn: task.turn, status: task.status, attempts: task.attempts, error: task.error, createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(), resumed: Math.max(0, task.attempts - 1) },
      records: rows.map(step => {
        const call = step.modelCallId ? usage.get(step.modelCallId) : undefined;
        // The instructions are ours, not the enterprise's data: members get the model input without them.
        const input = raw || step.kind !== 'model' ? step.input : { ...step.input as Record<string, unknown>, instructions: null };
        return { seq: step.seq, kind: step.kind, name: step.name, status: step.status, modelSeq: step.modelSeq,
          elapsedMs: step.elapsedMs, startedAt: step.startedAt.toISOString(), finishedAt: step.finishedAt?.toISOString() ?? null,
          toolCallId: step.toolCallId, input, output: step.output, versions: raw ? step.versions : null,
          usage: step.kind === 'model' ? { inputTokens: step.inputTokens, outputTokens: step.outputTokens, costFen: call?.costFen ?? null, unverified: call?.unverified ?? false } : null,
          note: noteOf(step) };
      }),
    };
  });
}
