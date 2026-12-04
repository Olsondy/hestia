'use client';
// K06-6：Agent 面板内的历史对话，按定稿原型（审阅 →「历史对话」）。列表 → 打开一段（只读，含设计过程）→ 回看其中的版本；
// 历史对话不再提供给 Agent，其中的版本只能回看、不能采用。
import { useEffect, useRef, useState } from 'react';
import type { LeadView } from '../../../../packages/contracts/src/finish-requests';
import type { ConversationSummary } from '../../../../packages/finish-requests/src/conversation';
import { Icon } from '../client/client-icons';
import { Note, useWorkbench } from './workbench-app';
import { TraceDrawer } from './workbench-calls';
import type { StepView } from './workbench-process';
import { AgentLine, linesOf, savedSteps, useConversationById, useConversationList, useModelName } from './workbench-agent';

const day = (iso: string) => new Date(iso).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
const span = (c: { startedAt: string; endedAt: string | null }) => `${day(c.startedAt)}${c.endedAt && day(c.endedAt) !== day(c.startedAt) ? `–${day(c.endedAt)}` : ''}`;
const titleOf = (text: string) => !text ? '（空对话）' : text.length > 22 ? `${text.slice(0, 22)}…` : text;
/** 「工作方案 v1–v3 · v2 已采用为方案 D」「工作方案 v1 · 未采用」「没有方案」 */
export const outcomeOf = (c: ConversationSummary) => !c.versions ? '没有方案'
  : `工作方案 ${c.versions > 1 ? `v1–v${c.versions}` : 'v1'} · ${c.adopted ? `v${c.adopted.n} 已采用为方案 ${c.adopted.scheme}` : '未采用'}`;

export function HistoryPanel({ lead, view, target, onList, onOpen, onBack, onClose, onPeek, onFocus }: { lead: LeadView; view: 'list' | string; target: string | null;
  onList: () => void; onOpen: (id: string) => void; onBack: () => void; onClose: () => void;
  /** Look at a version of an archived conversation on the stage, read-only. */ onPeek: (conversationId: string, versionId: string) => void;
  onFocus: (conversationId: string, step: StepView, versionId: string | null) => void }) {
  const list = useConversationList(lead), id = view === 'list' ? null : view, one = useConversationById(lead, id), modelName = useModelName();
  const log = useRef<HTMLDivElement>(null), conv = one.data, summary = list.data?.find(c => c.id === id);
  const [trace, setTrace] = useState<string | null>(null), { workspace } = useWorkbench(), traced = !!workspace.support || workspace.role === 'admin';
  useEffect(() => { log.current?.querySelector('.msg--target')?.scrollIntoView({ block: 'center' }); }, [target, conv?.id]);
  const turns = conv?.turns ?? [], lines = linesOf(turns, '');
  const versionOf = (versionId?: string) => conv?.versions.find(v => v.id === versionId);
  const head = id
    ? <><button type="button" className="back-link" onClick={onList}><Icon name="back" size={14}/> 历史对话</button>
      <b className="float__title">{titleOf(summary?.title ?? turns[0]?.conversation?.input.message ?? '')}</b>
      <p className="muted">{conv ? `${span(conv)} · ` : ''}只读 · Agent 不再参考</p></>
    : <><button type="button" className="back-link" onClick={onBack}><Icon name="back" size={14}/> 当前对话</button>
      <b className="float__title">历史对话</b><p className="muted">{list.data ? `共 ${list.data.length} 段 · ` : ''}只读，不能恢复</p></>;
  const error = (id ? one.error : list.error) as Error | null;
  const body = error ? <Note kind="danger" title="读取失败">{error.message}</Note>
    : id ? !conv ? <p className="muted small">正在读取对话…</p>
      : lines.map(line => line.role === 'me' ? <div key={line.key} className={`msg msg--me${line.task?.id === target ? ' msg--target' : ''}`}>{line.text}</div>
        : <AgentLine key={line.key} line={line} model={line.task ? modelName(line.task) : null} version={versionOf(line.task?.conversation?.outcome?.version?.id)}
          calls={line.task ? conv.calls[line.task.id] : null} onTrace={traced ? setTrace : undefined}
          adopted={conv.adopted} ro archived={conv.archived} target={line.task?.id === target} steps={savedSteps(conv, line.task)} latestN={conv.versions.at(-1)?.n ?? null}
          onShow={versionId => onPeek(conv.id, versionId)} onAdopt={() => {}}
          onFocus={step => onFocus(conv.id, step, line.task?.conversation?.outcome?.version?.id ?? null)}/>)
      : !list.data ? <p className="muted small">正在读取…</p>
        : list.data.length ? <ul className="hist-list">{list.data.map(c => <li key={c.id}><button type="button" className="hist-item" onClick={() => onOpen(c.id)}>
          <span className="hist-item__top"><b>{titleOf(c.title)}</b><small>{span(c)} · {c.turns} 轮</small></span>
          <span className={`hist-out${c.adopted ? ' hist-out--adopted' : ''}`}>{outcomeOf(c)}</span></button></li>)}</ul>
          : <p className="agent-intro">还没有历史对话。开始新对话后，之前的对话会放在这里。</p>;
  return <aside className="float float--right" aria-label="Agent 助手 · 历史对话">
    <header className="float__head row"><div>{head}</div>
      <span className="float__acts"><button className="icon-btn" onClick={onClose} aria-label="收起 Agent 助手"><Icon name="close" size={16}/></button></span></header>
    <div className="float__body chat" ref={log}>{body}</div>
    <div className="agent-foot hist-foot"><button className="btn btn--secondary btn--grow" onClick={onBack}>返回当前对话</button></div>
    <TraceDrawer lead={lead} taskId={trace} onClose={() => setTrace(null)}/>
  </aside>;
}
