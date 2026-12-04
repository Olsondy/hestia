'use client';
// 处理详情（K06-8，ADR-0020 / AM06）：一轮的调用时间线，从答复上的「处理详情」打开的侧边抽屉。
// 企业成员看到每次模型调用与工具调用的名称、状态与耗时；平台支持还能展开每一条看原始内容（长文本与 JSON 默认折叠，可复制），
// 这次查看记入访问记录。原始内容由服务端按身份裁剪，界面不做权限判断。
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { LeadView } from '../../../../packages/contracts/src/finish-requests';
import type { CallRecord, CallRecordsView } from '../../../../packages/finish-requests/src/calls';
import { get } from '../client/client-api';
import { Icon } from '../client/client-icons';
import { Note, useWorkbench } from './workbench-app';

const seconds = (ms: number | null) => ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`;
const statusText: Record<CallRecord['status'], string> = { running: '进行中', ok: '成功', rejected: '被拒', failed: '失败', unknown: '结果未知' };
const text = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value, null, 2);

/** A folded block: long text or JSON, with its size and a copy button. */
function Block({ label, value }: { label: string; value: unknown }) {
  const [copied, setCopied] = useState(false);
  if (value === null || value === undefined) return null;
  const body = text(value);
  const copy = async () => { try { await navigator.clipboard.writeText(body); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard refused */ } };
  return <details className="calls__block">
    <summary><span>{label}</span><small className="num">{body.length.toLocaleString()} 字符</small>
      <button type="button" className="text-link" onClick={e => { e.preventDefault(); void copy(); }}>{copied ? '已复制' : '复制'}</button></summary>
    <pre>{body}</pre>
  </details>;
}

/** Where each call sits on the turn's time axis, as fractions of the whole turn. */
function axisOf(records: CallRecord[]) {
  const start = (r: CallRecord) => Date.parse(r.startedAt), end = (r: CallRecord) => r.finishedAt ? Date.parse(r.finishedAt) : start(r) + (r.elapsedMs ?? 0);
  const t0 = Math.min(...records.map(start)), span = Math.max(1, Math.max(...records.map(end)) - t0);
  return (r: CallRecord) => ({ left: (start(r) - t0) / span, width: Math.max(0.006, (end(r) - start(r)) / span) });
}

/** One call on the timeline: its name, a bar for when it ran, its time; 平台支持 unfolds the raw content below. */
function Row({ record, at, raw }: { record: CallRecord; at: { left: number; width: number }; raw: boolean }) {
  const model = record.kind === 'model', input = record.input as Record<string, unknown> | null, usage = record.usage;
  const line = <>
    <span className="tl__name">{model ? <b>模型调用</b> : <code>{record.name}</code>}</span>
    <span className="tl__track"><i style={{ left: `${at.left * 100}%`, width: `${at.width * 100}%` }}/></span>
    <span className="tl__time num">{record.status === 'ok' ? seconds(record.elapsedMs) : statusText[record.status]}</span>
  </>;
  const cls = `tl__row tl__row--${record.kind} is-${record.status}`;
  if (!raw) return <li className={cls}><div className="tl__line" title={`${model ? record.name : '工具调用'} · ${statusText[record.status]} · ${seconds(record.elapsedMs)}`}>{line}</div></li>;
  return <li className={cls}><details>
    <summary className="tl__line">{line}</summary>
    <div className="tl__detail">
      <p className="calls__meta">{model ? `${record.name}${usage ? ` · 输入 ${usage.inputTokens ?? '—'} · 输出 ${usage.outputTokens ?? '—'} tokens${usage.costFen !== null ? ` · ${(usage.costFen / 100).toFixed(2)} 元` : ''}${usage.unverified ? ' · 用量未核实' : ''}` : ''}`
        : `来自第 ${record.modelSeq} 次调用 · ${record.toolCallId}`} · {statusText[record.status]} · {seconds(record.elapsedMs)}</p>
      {record.note && <p className="calls__note">{record.note}</p>}
      {model ? <>
        <Block label="指令" value={input?.instructions}/>
        <Block label="发送的消息" value={input?.messages}/>
        <Block label="可用工具" value={input?.tools}/>
        <Block label="模型返回" value={record.output}/>
        <Block label="模型配置与版本" value={record.versions}/>
      </> : <>
        <Block label="输入" value={record.input}/>
        <Block label="输出" value={record.output}/>
      </>}
    </div>
  </details></li>;
}

/** 处理详情 of one turn. The server decides what is in it: timing for members, the raw content too for 平台支持. */
export function TraceDrawer({ lead, taskId, onClose }: { lead: LeadView; taskId: string | null; onClose: () => void }) {
  const { workspace } = useWorkbench(), ref = useRef<HTMLDialogElement>(null);
  const trace = useQuery({ queryKey: ['call-records', lead.id, taskId], enabled: !!taskId,
    queryFn: () => get<{ records: CallRecordsView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/tasks/${taskId}/calls`).then(r => r.records) });
  useEffect(() => { const d = ref.current; if (!d) return; if (taskId && !d.open) d.showModal(); if (!taskId && d.open) d.close(); }, [taskId]);
  const data = trace.data, task = data?.task, records = data?.records ?? [];
  const at = records.length ? axisOf(records) : null;
  return <dialog ref={ref} className="drawer" aria-label="处理详情" onClose={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    {taskId && <>
      <header className="drawer__head">
        <div><b>处理详情{task?.turn ? ` · 第 ${task.turn} 轮` : ''}</b>
          {task && <p className="muted small">{records.filter(r => r.kind === 'model').length} 次模型调用 · {records.filter(r => r.kind === 'tool').length} 次工具调用 · {seconds(records.reduce((sum, r) => sum + (r.elapsedMs ?? 0), 0))}
            {task.resumed ? ` · 中断后恢复 ${task.resumed} 次` : ''}</p>}</div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭处理详情"><Icon name="close" size={16}/></button>
      </header>
      <div className="drawer__body">
        {trace.isPending ? <p className="muted small">正在读取…</p>
          : trace.error ? <Note kind="danger" title="读取失败">{(trace.error as Error).message}</Note>
            : <>
              {data!.raw && <p className="muted small">平台支持 · 只读 · 本次查看已记入访问记录</p>}
              {data!.raw && task?.resumed ? <p className="calls__note">这一轮被中断后由新的 Worker 接着处理了 {task.resumed} 次；已保存的调用不会重复执行。</p> : null}
              {task?.error ? <Block label="本轮错误" value={task.error}/> : null}
              {at && <ol className="tl">{records.map(record => <Row key={record.seq} record={record} at={at(record)} raw={data!.raw}/>)}</ol>}
              {!records.length && <p className="muted small">这一轮没有调用记录。</p>}
            </>}
      </div>
    </>}
  </dialog>;
}
