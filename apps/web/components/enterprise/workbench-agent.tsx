'use client';
// 线索工作台的 Agent 助手（W07，ADR-0019），按定稿原型实现：右侧悬浮面板，对话为流式，关页后回来可看到进行中的任务与结果。
// Agent 只在企业石材库与软装目录内出整体方案；改了方案的一轮自动存为工作方案的新版本（K06-4，ADR-0021），客户看不到，
// 成员采用某一版后成为待审方案，再发布。
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FinishSchemeView, LeadView } from '../../../../packages/contracts/src/finish-requests';
import type { SchemeVersionView } from '../../../../packages/contracts/src/agent-schemes';
import type { CameraShot } from '../../../../packages/contracts/src/renders';
import type { TaskEvent, TaskView } from '../../../../packages/contracts/src/tasks';
import type { ConversationSummary, LeadConversationView } from '../../../../packages/finish-requests/src/conversation';
import { ClientError, get, operationId, post } from '../client/client-api';
import { Icon } from '../client/client-icons';
import { ModelPicker, ModelQuota } from './model-picker';
import { enterpriseModelsOf } from './workbench-settings';
import { Note, roProps, useWorkbench } from './workbench-app';
import { Modal } from './workbench-share';
import { RunBlock, callsText, stepsOf, type CallSummary, type StepView } from './workbench-process';
import { TraceDrawer } from './workbench-calls';
import { ReplyText } from './reply-text';

// ---------- 工作方案与版本（K06-4） ----------
/** K06-9: a still (default or any storey's) is still being made. */
export const pending = (still: { status: string } | null | undefined) => !!still && ['queued', 'running', 'retry_wait'].includes(still.status);
const rendering = (v: SchemeVersionView) => pending(v.render) || pending(v.nextCover);
export const conversationKey = (leadId: string) => ['lead-conversation', leadId];
/** The lead's open conversation: its turns, its working scheme's versions and the latest adoption. Polls while a version renders. */
export function useConversation(lead: LeadView, enabled = true) {
  const { workspace } = useWorkbench();
  return useQuery({ queryKey: conversationKey(lead.id), enabled,
    queryFn: () => get<{ conversation: LeadConversationView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/conversation`).then(r => r.conversation),
    refetchInterval: query => query.state.data?.versions.some(rendering) ? 5000 : false });
}
/** A version in the stage and the scheme list, shaped like a scheme so the stage, caption and finish lines treat both alike. */
export type Shown = FinishSchemeView & { version?: SchemeVersionView };
export const asScheme = (v: SchemeVersionView): Shown => ({ id: v.id, ordinal: 0, name: v.name, summary: v.summary, revision: 1, adoptable: true,
  issues: v.issues.filter(i => i.severity === 'hint').map(i => ({ code: i.code, objectId: i.objectId ?? '', message: i.message })),
  surfaceDesign: { ...v.surfaceDesign, stones: v.surfaceDesign.stones.map(stone => ({ ...stone, name: stone.name.replace(/（示意）$/, '') })) },
  render: v.render, nextCover: v.nextCover, softStyle: v.softStyle, softChoices: v.softChoices, pendingReview: false, version: v });
/** 「v2」for versions, 「方案 D」's letter for schemes. */
export const labelOf = (s: Shown) => s.version ? `v${s.version.n}` : String.fromCharCode(64 + s.ordinal);
export const letterOf = (lead: LeadView, schemeId: string | undefined) => { const s = lead.schemes.find(x => x.id === schemeId); return s ? String.fromCharCode(64 + s.ordinal) : '?'; };
/** Adopt and publish write through the lead endpoints, then refresh the lead list and the conversation. */
export function useSchemeActions(lead: LeadView) {
  const { workspace } = useWorkbench(), queries = useQueryClient(), base = `/api/workspaces/${workspace.id}/leads/${lead.id}`;
  const replace = (next: LeadView) => queries.setQueryData<LeadView[]>(['leads', workspace.id], list => list?.map(item => item.id === next.id ? next : item));
  const settle = () => { void queries.invalidateQueries({ queryKey: conversationKey(lead.id) }); void queries.invalidateQueries({ queryKey: ['leads', workspace.id] }); };
  return {
    adopt: useMutation({ mutationFn: (versionId: string) => post<{ lead: LeadView }>(`${base}/versions/${versionId}/adopt`, { operationId: operationId() }).then(r => r.lead),
      onSuccess: next => { replace(next); settle(); } }),
    publish: useMutation({ mutationFn: (schemeId: string) => post<{ lead: LeadView }>(`${base}/schemes/${schemeId}/publish`, { operationId: operationId() }).then(r => r.lead),
      onSuccess: next => { replace(next); settle(); } }),
  };
}

/** K06-9: frame the cover of a lead scheme or a version from the 3D camera; the still renders in the background. */
export function useCover(lead: LeadView) {
  const { workspace } = useWorkbench(), queries = useQueryClient();
  return useMutation({ mutationFn: (input: { target: { kind: 'scheme' | 'version'; id: string }; shot: CameraShot }) =>
    post<{ lead: LeadView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/cover`, { operationId: operationId(), ...input }).then(r => r.lead),
  onSuccess: next => {
    queries.setQueryData<LeadView[]>(['leads', workspace.id], list => list?.map(item => item.id === next.id ? next : item));
    void queries.invalidateQueries({ queryKey: conversationKey(lead.id) });
  } });
}

// ---------- 对话 ----------
const prompts = ['客厅大气一点，整体浅色，加深色波打线', '整体换成另一套软装风格，地面保持浅色', '背景墙用纹理明显的石材工字铺'];
const phaseText: Record<string, string> = { accepted: '已接收，正在排队', calling_model: '正在出方案', using_tools: '正在查目录、铺贴与校验', validating: '正在校验目录、规格与排版', committing: '正在保存候选', finished: '正在完成本轮' };
export const busy = (task: TaskView | undefined) => !!task && ['queued', 'running', 'retry_wait'].includes(task.status);
export type Line = { key: string; role: 'me' | 'ai' | 'sys'; text: string; task?: TaskView; current?: boolean };

/** The turns of the lead's open conversation (K06-1), oldest first: one task each. Only the newest turn streams. */
export function linesOf(turns: TaskView[], live: string): Line[] {
  return turns.flatMap((task, index) => {
    const c = task.conversation; if (!c) return [];
    const newest = index === turns.length - 1;
    return [{ key: `${task.id}-q`, role: 'me' as const, text: c.input.message },
      { key: `${task.id}-a`, role: 'ai' as const, text: newest && live ? live : c.reply ?? '', task, current: newest }];
  });
}
/** K06-6: the lead's archived conversations, newest first. */
export const historyKey = (leadId: string) => ['lead-conversations', leadId];
export function useConversationList(lead: LeadView, enabled = true) {
  const { workspace } = useWorkbench();
  return useQuery({ queryKey: historyKey(lead.id), enabled,
    queryFn: () => get<{ conversations: ConversationSummary[] }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/conversations`).then(r => r.conversations) });
}
/** K06-6: one conversation by id (open or archived), with each turn's steps; archived ones are read-only. */
export function useConversationById(lead: LeadView, id: string | null) {
  const { workspace } = useWorkbench();
  return useQuery({ queryKey: [...conversationKey(lead.id), id], enabled: !!id, staleTime: 30_000,
    queryFn: () => get<{ conversation: LeadConversationView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/conversations/${id}`).then(r => r.conversation) });
}
/** The enterprise's name for the model a turn ran on (its id when the model is no longer listed). */
export function useModelName() {
  const { workspace } = useWorkbench();
  const models = useQuery({ queryKey: ['enterprise-models', workspace.id], queryFn: () => enterpriseModelsOf(workspace.id), staleTime: 30_000 });
  return (task: TaskView) => { const id = task.conversation?.model; return models.data?.models.find(m => m.modelId === id)?.name ?? id ?? null; };
}
/** A finished turn's design process from the conversation view (the running turn streams its own). */
export const savedSteps = (view: LeadConversationView | undefined, task: TaskView | undefined) => task ? stepsOf(view?.steps[task.id] ?? [], task.generation) : [];

/** What the canvas needs from a running turn (K06-3): whether it runs, its current step and how many steps so far. */
export type Process = { running: boolean; step: StepView | null; count: number };
export function AgentPanel({ lead, shown, onClose, onShow, onAdopt, onProcess, onFocus, onHistory, target, onCompare }: { lead: LeadView; shown: Shown | undefined; onClose: () => void;
  /** K06-5: compare a version with the version or scheme it was based on. */ onCompare?: (versionId: string) => void;
  onShow: (versionId: string) => void; onAdopt: (versionId: string) => void; onProcess: (process: Process) => void; onFocus: (step: StepView, version: number | null) => void;
  /** K06-6: open the history list, or one archived conversation. */ onHistory: (view: 'list' | string) => void;
  /** K06-6: the turn (task id) a scheme was traced to; highlighted and scrolled into view. */ target: string | null }) {
  const { workspace, base } = useWorkbench(), queries = useQueryClient(), project = lead.projectId;
  const leadBase = `/api/workspaces/${workspace.id}/leads/${lead.id}`;
  const conversation = useConversation(lead), [trace, setTrace] = useState<string | null>(null);
  const turns = conversation.data?.turns ?? [], versions = conversation.data?.versions ?? [], adopted = conversation.data?.adopted ?? null;
  const models = useQuery({ queryKey: ['enterprise-models', workspace.id], queryFn: () => enterpriseModelsOf(workspace.id), staleTime: 30_000 });
  const latest = turns.at(-1);
  const [text, setText] = useState(''), [modelId, setModelId] = useState<string | null>(null), [events, setEvents] = useState<TaskEvent[]>([]);
  const [subscription, setSubscription] = useState(0), attempt = useRef<string | null>(null), log = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  // The input grows with its text up to the CSS max-height, then scrolls.
  useLayoutEffect(() => { const el = input.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }, [text]);
  const usable = models.data?.models.filter(m => m.enabled && m.availability === 'ok') ?? [];
  const block = !models.data ? null : !usable.length ? 'none' : models.data.quota.exhausted ? 'quota' : null;
  const refresh = () => { void queries.invalidateQueries({ queryKey: conversationKey(lead.id) }); void queries.invalidateQueries({ queryKey: ['enterprise-models', workspace.id] }); };

  // Live events of the newest task. Replay starts at 0, so a reopened page sees the whole current turn again.
  const latestId = latest?.id, latestGeneration = latest?.generation, settled = !!latest && !busy(latest);
  useEffect(() => {
    setEvents([]); if (!latestId) return;
    let cursor = 0;
    const source = new EventSource(`/api/projects/${project}/tasks/${latestId}/events?after=0`);
    const receive = (raw: Event) => {
      try {
        const event = JSON.parse((raw as MessageEvent).data) as TaskEvent;
        if (event.taskId !== latestId || event.seq <= cursor) return;
        cursor = event.seq; setEvents(current => [...current, event]);
        if (event.type === 'status') refresh();
      } catch { /* a malformed frame is skipped; the next status refetch corrects the view */ }
    };
    for (const type of ['status', 'text', 'operation', 'usage', 'step']) source.addEventListener(type, receive);
    source.onerror = () => { if (settled) source.close(); };
    return () => source.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, latestId, latestGeneration, settled, subscription]);
  const intent = latest?.conversation?.brief?.intentVersion;
  const live = events.filter(e => e.type === 'text' && typeof e.data.text === 'string'
    && (typeof e.data.generation !== 'number' || e.data.generation === latest?.generation) && (typeof e.data.intentVersion !== 'number' || e.data.intentVersion === intent))
    .reduce((all, e) => e.data.completeReply ? String(e.data.text) : all + String(e.data.text), '');
  const lines = linesOf(turns, live);
  // K06-3: the current turn's design process; the canvas follows its current step.
  const steps = stepsOf(events, latest?.generation), running = busy(latest), lastStep = steps.at(-1) ?? null;
  useEffect(() => { onProcess({ running, step: lastStep, count: steps.length }); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [running, steps.length, lastStep?.seq, latestId]);
  useEffect(() => () => onProcess({ running: false, step: null, count: 0 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [lines.length, live]);
  useEffect(() => { if (target) log.current?.querySelector('.msg--target')?.scrollIntoView({ block: 'center' }); }, [target, lines.length]);
  const past = useConversationList(lead, !conversation.isPending && !turns.length), previous = past.data?.[0];

  const send = useMutation({
    mutationFn: async (message: string) => {
      attempt.current ??= operationId();
      const pick = modelId ? { modelId } : {};
      // Every message is a new turn of the lead's open conversation; earlier turns reach the model as context. The turn
      // starts from what the member is looking at: a version of the working scheme or a lead scheme (K06-4).
      const from = shown?.version ? { base: { kind: 'version', n: shown.version.n } } : shown ? { base: { kind: 'scheme', schemeId: shown.id } } : {};
      return post<{ task: TaskView }>(`/api/projects/${project}/tasks`, { protocol: 'conversation-v1', operationId: attempt.current,
        expectedRevision: lead.projectRevision, message, referenceFrame: 'plan', ...pick, ...from });
    },
    onSuccess: () => { attempt.current = null; setText(''); refresh(); setSubscription(n => n + 1); },
    onError: error => { if (error instanceof ClientError && error.code === 'REVISION_CONFLICT') { attempt.current = null; void queries.invalidateQueries({ queryKey: ['leads', workspace.id] }); } },
  });
  // Stopping cancels the turn: nothing it drafted is saved, the scheme stays as it was.
  const stop = useMutation({ mutationFn: () => post(`/api/projects/${project}/tasks/${latestId}/cancel`, {}), onSuccess: refresh });
  const restart = useMutation({
    mutationFn: () => post<{ conversation: LeadConversationView }>(`${leadBase}/conversation/new`, { operationId: operationId() }).then(r => r.conversation),
    onSuccess: next => { queries.setQueryData(conversationKey(lead.id), next); void queries.invalidateQueries({ queryKey: historyKey(lead.id) }); send.reset(); setText(''); },
  });
  const uncertain = send.error instanceof ClientError && (send.error.code === 'NETWORK_ERROR' || send.error.status >= 500);
  // K06-8: 处理详情 is for enterprise admins and 平台支持; plain members do not see the entry (the server refuses them too).
  const traced = !!workspace.support || workspace.role === 'admin';
  const ro = !!workspace.support, sending = running || send.isPending, locked = ro || block === 'none' || block === 'quota', off = locked || sending;
  const submit = (event: FormEvent | null, value = text) => { event?.preventDefault(); const message = value.trim(); if (!message || off) return; if (value !== text) attempt.current = null; send.mutate(message); };
  const modelName = useModelName();
  const versionOf = (id?: string) => versions.find(v => v.id === id);
  const startingPoint = shown ? shown.version ? `工作方案 v${shown.version.n}` : `方案 ${labelOf(shown)} · ${shown.name}` : '空白户型';

  return <aside className="float float--right" aria-label="Agent 助手">
    <header className="float__head row"><div><b className="float__title"><Icon name="spark" size={16} strokeWidth={1.6}/> Agent 助手</b>
      <p className="muted">基于「{startingPoint}」· 改了方案自动存为新版本</p></div>
      <span className="float__acts">
        <button className="icon-btn" onClick={() => onHistory('list')} aria-label="历史对话" title="历史对话"><Icon name="clock" size={16}/></button>
        {!ro && <button className="icon-btn" onClick={() => { restart.reset(); setAsking(true); }} aria-label="开始新对话" title="开始新对话"
          disabled={!turns.length || sending}><Icon name="plus" size={16}/></button>}
        <button className="icon-btn" onClick={onClose} aria-label="收起 Agent 助手"><Icon name="close" size={16}/></button></span></header>
    <div className="float__body chat" ref={log} aria-live="polite">
      {conversation.isPending ? <p className="muted small">正在读取对话…</p>
        : conversation.error ? <Note kind="danger" title="对话读取失败">{(conversation.error as Error).message}</Note>
          : !lines.length && block !== 'none' && <p className="agent-intro">说出客户的要求，Agent 在企业石材库与软装目录内出整体方案（硬装 + 软装）。改了方案就存为工作方案的新版本，客户看不到，由你决定采用哪一版。</p>}
      {lines.map(line => line.role === 'me' ? <div key={line.key} className={`msg msg--me${line.task?.id === target ? ' msg--target' : ''}`}>{line.text}</div>
        : <AgentLine key={line.key} line={line} model={line.task ? modelName(line.task) : null} version={versionOf(line.task?.conversation?.outcome?.version?.id)} target={line.task?.id === target}
          calls={line.task ? conversation.data?.calls[line.task.id] : null} onTrace={traced ? setTrace : undefined}
          adopted={adopted} ro={ro} onShow={onShow} onAdopt={onAdopt} onCompare={onCompare} steps={line.current ? steps : savedSteps(conversation.data, line.task)} latestN={versions.at(-1)?.n ?? null} onFocus={onFocus}
          onRetry={line.current && line.task?.status === 'failed' && !off ? () => submit(null, line.task!.conversation!.input.message) : undefined}/>)}
      {ro && <Note kind="info" title="平台支持 · 只读">可以查看对话、设计过程与方案版本，不能发送消息、停止、采用或发布。</Note>}
      {block === 'none' && <Note kind="hint" title="未开通">本企业还没有可用的模型，Agent 暂时不能出方案，不会模拟结果。{ro ? '模型在平台后台分配。' : workspace.role === 'admin'
        ? <>可在<Link className="text-link" href={`${base}/settings/models`}>企业设置</Link>里启用模型；没有可启用的模型时请联系我方开通。</> : '请联系企业管理员。'}</Note>}
      {block === 'quota' && <Note kind="hint" title="本月额度已用完">新的请求不会发出；已有版本与方案不受影响。{workspace.role === 'admin' ? '需要增加额度请联系我方。' : '请联系企业管理员。'}</Note>}
      {!lines.length && previous && <p className="hist-prev">上一段对话：{previous.title || '（空对话）'} · <button type="button" className="text-link" onClick={() => onHistory(previous.id)}>查看</button></p>}
      {!off && !lines.length && !conversation.isPending && <div className="agent-prompts">{prompts.map(p => <button key={p} className="chip" onClick={() => submit(null, p)}>{p}</button>)}</div>}
    </div>
    <div className="agent-foot">
      {send.error && <p className="small danger agent-foot__error" role="alert">{uncertain ? '发送结果尚未确认，再发一次会核对同一条消息，不会重复创建。'
        : (send.error as ClientError).code === 'REVISION_CONFLICT' ? '空间刚刚更新，已重新读取，请再发一次。' : (send.error as Error).message}</p>}
      {/* One box: the text on top, a bar below with the model (left) and send / stop (right); the quota sits under the box. */}
      <form className={`composer${locked ? ' composer--off' : ''}`} onSubmit={submit}>
        <textarea ref={input} rows={3} maxLength={300} aria-label="给 Agent 的要求" value={text} disabled={off && !uncertain}
          placeholder={shown?.version ? `基于 v${shown.version.n} 继续调整…` : '描述客户的要求，例如：客厅大气一点，整体浅色'}
          onChange={e => { setText(e.target.value); attempt.current = null; send.reset(); }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }}/>
        <div className="composer__bar">
          {block !== 'none' && <ModelPicker workspaceId={workspace.id} value={modelId} onChange={id => { setModelId(id); attempt.current = null; }}/>}
          {running ? <button className="composer__send composer__send--stop" type="button" title="停止" disabled={ro || stop.isPending} {...roProps(ro)}
            onClick={() => stop.mutate()} aria-label={stop.isPending ? '正在停止' : '停止'}><span/></button>
            : <button className="composer__send" type="submit" aria-label={uncertain ? '重试同一条消息' : '发送'} title="发送（回车）" disabled={off || !text.trim()}>
              <Icon name="send" size={16} strokeWidth={1.6}/></button>}
        </div>
      </form>
      {block !== 'none' && <ModelQuota workspaceId={workspace.id}/>}
    </div>
    <TraceDrawer lead={lead} taskId={trace} onClose={() => setTrace(null)}/>
    <Modal open={asking} onClose={() => setAsking(false)} label="开始新对话">{asking && <>
      <h2>开始新对话？</h2>
      <p>当前对话会归档，不再提供给 Agent，新对话从空白开始。没采用的工作方案版本随旧对话归档，线索方案不受影响。</p>
      {restart.error && <p className="small danger" role="alert">{(restart.error as Error).message}</p>}
      <div className="modal-actions"><button className="btn btn--secondary" onClick={() => setAsking(false)}>取消</button>
        <button className="btn btn--primary" disabled={restart.isPending} onClick={() => restart.mutate(undefined, { onSuccess: () => setAsking(false) })}>开始新对话</button></div>
    </>}</Modal>
  </aside>;
}

export function AgentLine({ line, model, version, adopted, ro, onShow, onAdopt, steps, latestN, onFocus, onRetry, archived, target, calls, onTrace, onCompare }: { line: Line; model: string | null; version: SchemeVersionView | undefined;
  onCompare?: (versionId: string) => void;
  /** K06-8: the turn's call records counted; 处理详情 opens their timeline. */ calls?: CallSummary | null; onTrace?: (taskId: string) => void;
  /** K06-6: a turn of an archived conversation — its version can be looked at, never adopted. */ archived?: boolean; target?: boolean;
  adopted: { n: number } | null; ro: boolean; onShow: (id: string) => void; onAdopt: (id: string) => void; steps: StepView[]; latestN: number | null;
  onFocus: (step: StepView, version: number | null) => void; onRetry?: () => void }) {
  const task = line.task, outcome = task?.conversation?.outcome, conflicts = outcome?.schemeIssues?.filter(i => i.severity === 'conflict') ?? [];
  if (!task) return line.text ? <div className="msg msg--ai"><ReplyText className="msg__text" text={line.text}/></div> : null;
  const phase = busy(task) ? task.status === 'queued' ? '已接收，正在排队' : task.status === 'retry_wait' ? '处理中断，正在恢复' : phaseText[task.conversation?.phase ?? 'accepted'] : null;
  const running = busy(task), stopped = task.status === 'cancelled';
  const note = stopped ? `已停止${latestN ? ` · 仍是 v${latestN}` : ''}` : outcome?.kind === 'no_change' ? outcome.note : undefined;
  return <div className={`msg msg--ai${steps.length || running ? ' msg--run' : ''}${target ? ' msg--target' : ''}`}>
    {(model || calls) && <div className="msg__by">{model && <small>{model}</small>}
      {calls && !running && onTrace && <button type="button" className="msg__trace" title={callsText(calls)} onClick={() => onTrace(task.id)}>处理详情</button>}</div>}
    <RunBlock steps={steps} running={running} phase={phase} stopped={stopped} version={version?.n ?? null}
      elapsedMs={running ? null : Date.parse(task.updatedAt) - Date.parse(task.createdAt)}
      cover={version?.render} onFocus={step => onFocus(step, version?.n ?? null)}/>
    {line.text && <ReplyText className="msg__text" text={line.text}/>}
    {phase && !steps.length && !running && <ol className="steps"><li className="now">{phase}</li></ol>}
    {conflicts.length > 0 && <ul className="issues">{conflicts.slice(0, 5).map((issue, i) => <li key={i}>{issue.message}</li>)}</ul>}
    {/* A failed turn is a small tinted bubble: icon and text on one line, the text wrapping inside it. */}
    {task.error ? <p className="msg__err"><Icon name="alert" size={14} strokeWidth={1.6}/><span>{task.error.message}
      {onRetry && <><span className="msg__sep" aria-hidden="true">·</span><button type="button" className="msg__retry" onClick={onRetry}>重新发送</button></>}</span></p>
      // Under the reply only when there is something to say: a change that made no version ("结果和 v1 相同"), or a stop.
      : !running && note && <small className="msg__meta">{note}</small>}
    {version && <span className="msg__acts"><button className="btn btn--secondary btn--sm" onClick={() => onShow(version.id)}>查看 v{version.n}</button>
      {!archived && version.base && onCompare && <button className="btn btn--secondary btn--sm" onClick={() => onCompare(version.id)}>
        和{version.base.kind === 'version' ? ` v${version.base.n} ` : `方案 ${String.fromCharCode(64 + version.base.ordinal)}`}对比</button>}
      {!archived && adopted?.n !== version.n && <button className="btn btn--secondary btn--sm" disabled={ro || version.stale} {...roProps(ro)} onClick={() => onAdopt(version.id)}>采用 v{version.n}</button>}</span>}
  </div>;
}
