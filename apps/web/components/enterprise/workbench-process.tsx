'use client';
// Agent 的设计过程（K06-3，ADR-0020），按定稿原型实现：答复上方的过程（默认收起，运行中点阵“思考中”），画面上的加载层与跟随浮层。
// 每一步对应一次工具调用（理解要求、选石材、铺贴、校验、软装）以及应用收尾时的出图；步骤事件随任务事件持久化，断线重连后按序号重放。
import { useState } from 'react';
import type { TaskEvent } from '../../../../packages/contracts/src/tasks';
import type { ClientCatalogView, RequestFinishView, StillView } from '../../../../packages/contracts/src/finish-requests';
import { PlanDrawing } from '../client/client-parts';
import { Icon } from '../client/client-icons';

export type StepView = { seq: number; kind: 'understand' | 'select' | 'tile' | 'furnish' | 'check' | 'render'; title: string; summary: string;
  status: 'done' | 'rejected'; finishIds: string[]; points: string[]; elapsedMs: number; version?: number;
  /** K06-8 (处理详情): the tool call(s) behind the step; absent for the application's 出图 step and older events. */
  tools?: string[];
  picks?: { mark: 'ok' | 'no'; stoneId?: string; name: string; reason: string }[] };
/** What the canvas shows about a step: live while the Agent works on it, or a member looking back at one. */
export type Focus = { finishIds: string[]; title: string; summary: string; live: boolean;
  /** K06-5: the small line above the title (the comparison's difference card). */ kicker?: string };

/** The current generation's steps, in order; consecutive stone searches and choices are one 「选石材」 step. */
export function stepsOf(events: TaskEvent[], generation: number | undefined): StepView[] {
  const raw = events.filter(e => e.type === 'step' && (typeof e.data.generation !== 'number' || e.data.generation === generation))
    .map(e => ({ ...e.data as unknown as StepView, tools: typeof e.data.tool === 'string' ? [e.data.tool] : [] }));
  return raw.reduce<StepView[]>((all, step) => {
    const last = all.at(-1);
    if (step.kind !== 'select' || last?.kind !== 'select') return [...all, step];
    const merged = { ...last, seq: step.seq, status: step.status === 'rejected' ? step.status : last.status, elapsedMs: last.elapsedMs + step.elapsedMs,
      summary: step.picks || !last.picks ? step.summary : last.summary, picks: step.picks ?? last.picks, points: [...last.points, ...step.points],
      tools: [...last.tools ?? [], ...step.tools ?? []] };
    return [...all.slice(0, -1), merged];
  }, []);
}

/** The lead's storeys that carry finishes, in order: `[levelId, name]` (the floor switcher and the 出图 step's thumbnails). */
export const levelsOf = (finishes: RequestFinishView[]) => [...new Map(finishes.map(f => [f.levelId ?? '', f.levelName ?? '本层'])).entries()];

/** 3×3 dots: a diagonal wave while the Agent works, still when done. */
export const Dots = ({ state }: { state: 'live' | 'done' | 'fail' | 'stopped' }) => <span className={`dots dots--${state}`} aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i}/>)}</span>;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const openByDefault = new Set(['understand', 'select', 'tile', 'check', 'render']);

/** The design process above a reply: collapsed by default; while running the head shows the current step. */
/** K06-8: the turn's call records counted on the server (处理详情 agrees with 调用记录). */
export type CallSummary = { models: number; tools: number; ms: number };
export function RunBlock({ steps, running, phase, stopped, version, elapsedMs, cover, calls, onRecords, onFocus }: { steps: StepView[]; running: boolean; phase: string | null; stopped: boolean;
  calls?: CallSummary | null;
  /** 平台支持 only: open this turn's raw call records. */ onRecords?: () => void;
  /** K06-9: the version's cover still, shown in the 出图 step. */ cover?: StillView | null;
  /** The whole turn, model time included; the steps only time the tools. */
  elapsedMs?: number | null;
  version: number | null; onFocus: (step: StepView) => void }) {
  const [open, setOpen] = useState(false), [detail, setDetail] = useState(false);
  if (!running && !steps.length) return null;
  const now = running ? steps.at(-1) : undefined, failed = !running && !version && steps.some(s => s.kind === 'check' && s.status === 'rejected');
  const state = running ? 'live' : stopped ? 'stopped' : failed ? 'fail' : 'done';
  const total = elapsedMs ?? steps.reduce((sum, s) => sum + s.elapsedMs, 0);
  return <div className={`run run--${state}${open ? ' is-open' : ''}`}>
    <button type="button" className="run__head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Dots state={state}/>
      {running ? <><b>思考中</b><span>{now ? `${now.title} · ${now.summary}` : phase ?? '正在理解要求'}</span><em className="num">{steps.length}</em></>
        : <><b>设计过程</b><span>{stopped ? `在第 ${steps.length + 1} 步停止` : `${steps.length} 步 · ${seconds(total)}`}</span></>}
      {version && <em className="ver-tag">v{version}</em>}
      <Icon name="down" size={14}/>
    </button>
    <div className="run__wrap"><div className="run__inner">
      <ol className="trace">{steps.map((step, i) => {
        const current = running && i === steps.length - 1, status = current ? 'now' : step.status === 'rejected' ? 'fail' : 'done';
        return <li key={step.seq} className={`trace__step is-${status}`}>
          <button type="button" className="trace__head" onClick={() => onFocus(step)} title={version ? `在画面中查看 v${version} 的这一步` : '在画面中定位这一步'}>
            <b>{step.title}</b><span>{step.summary}</span></button>
          {detail && !!step.tools?.length && <small className="trace__tool"><span className="mono">{[...new Set(step.tools)].join(' · ')}</span> · {seconds(step.elapsedMs)}</small>}
          {(current || openByDefault.has(step.kind)) && <StepBody step={step} live={current} cover={step.kind === 'render' ? cover : undefined}/>}
        </li>;
      })}</ol>
      {!running && !version && steps.length > 0 && <p className="trace__note">这一轮没有生成新版本，不能在画面中回看结果。</p>}
      {!running && calls && <div className="trace__foot">
        <button type="button" className="trace__toggle" aria-expanded={detail} onClick={() => setDetail(!detail)}>
          {detail ? `收起处理详情 · 共 ${calls.tools} 次工具调用、${calls.models} 次模型调用 · 用时 ${seconds(calls.ms)}` : '处理详情'}</button>
        {onRecords && <button type="button" className="trace__toggle" onClick={onRecords}>调用记录</button>}</div>}
    </div></div>
  </div>;
}

function StepBody({ step, live, cover }: { step: StepView; live: boolean; cover?: StillView | null }) {
  const rows = step.kind === 'understand' ? step.points.map(p => ['要点', p]) : step.points.map(p => [step.status === 'rejected' ? '原因' : '提示', p]);
  if (!rows.length && !step.picks?.length && !cover && !(live && step.kind === 'understand')) return null;
  return <div className="trace__body">
    {rows.map(([k, v], i) => <div key={i} className="trace__row"><span>{k}</span><b>{v}</b></div>)}
    {step.picks?.length ? <><ul className="trace__picks">{step.picks.map((pick, i) => <li key={i} className={`pick pick--${pick.mark}`}>
      <i className="sw sw--none"/><span><b>{pick.name}</b><em>{pick.mark === 'ok' ? '选用' : '排除'}</em><small>{pick.reason}</small></span></li>)}</ul>
      <p className="trace__note">取舍理由由 Agent 给出</p></> : null}
    {cover && <div className="trace__renders">{cover.previewHref ?? cover.imageHref
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={cover.previewHref ?? cover.imageHref!} alt="效果图" loading="lazy"/>
      : <span className={`trace__ph${cover.status === 'failed' ? ' trace__ph--fail' : ''}`} role="img" aria-label={cover.status === 'failed' ? '出图失败' : '出图中'}
        title={cover.status === 'failed' ? '出图失败' : '出图中'}/>}</div>}
    {live && step.kind === 'understand' && <p className="trace__note">理解得不对？随时点「停止」，补充后再发。</p>}
  </div>;
}

/** Over the stage while the Agent works: a soft veil, a progress bar and the current step. It never blocks the stage. */
export function BusyLayer({ step, count }: { step: StepView | null; count: number }) {
  return <div className="stage-busy" role="status"><div className="stage-busy__bar"><i style={{ width: `${Math.min(92, 8 + count * 9)}%` }}/></div>
    <div className="stage-busy__badge"><Dots state="live"/><b>Agent 正在设计</b>{step && <span>{step.title} · {step.summary}</span>}<em className="num">{count}</em></div></div>;
}

type Plan = ClientCatalogView['demoVilla']['plan'];
/** Where the Agent is working (or which step a member looks back at): a small plan with the finishes marked, when the space has one. */
export function FocusCard({ focus, levelName, levelId, plan, planFinishes, following, onFollow, onClose }: { focus: Focus; levelName: string; levelId: string;
  plan: Plan | undefined; planFinishes: ClientCatalogView['demoVilla']['finishes']; following: boolean; onFollow: () => void; onClose: () => void }) {
  const drawable = !!plan && focus.finishIds.length > 0 && focus.finishIds.every(id => planFinishes.some(f => f.id === id));
  return <div className={`agent-focus${focus.live ? ' is-live' : ''}`} role="status">
    {drawable && <div className="agent-focus__plan plan-box"><PlanDrawing plan={plan!} finishes={planFinishes} levelId={levelId} selected={focus.finishIds} small/></div>}
    <div className="agent-focus__text"><small>{focus.kicker ?? (focus.live ? `Agent 正在 · ${levelName}` : `回看 · ${levelName}`)}</small><b>{focus.title}</b><span>{focus.summary}</span>
      {focus.live && (following ? <em>画面跟随中 · 切换楼层或视图即停止跟随</em> : <button type="button" className="text-link" onClick={onFollow}>跟随 Agent</button>)}</div>
    {!focus.live && <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭回看"><Icon name="close" size={14}/></button>}
  </div>;
}
