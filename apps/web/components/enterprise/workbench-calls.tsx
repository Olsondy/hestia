'use client';
// 调用记录（K06-8，ADR-0020 / AM06）：平台支持在设计过程旁打开的侧边抽屉，逐条查看一轮的模型调用与工具调用。
// 服务端只对平台支持开放；长文本与 JSON 默认折叠，可复制。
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

function Record({ record }: { record: CallRecord }) {
  const model = record.kind === 'model', input = record.input as Record<string, unknown> | null;
  const usage = record.usage;
  return <li className={`calls__item calls__item--${record.status}`}>
    <div className="calls__head">
      <span className="num">#{record.seq}</span><b>{model ? '模型调用' : '工具调用'}</b><code>{record.name}</code>
      <span className="calls__status">{statusText[record.status]}</span><span className="num">{seconds(record.elapsedMs)}</span>
    </div>
    <p className="calls__meta">
      {model && usage ? `输入 ${usage.inputTokens ?? '—'} · 输出 ${usage.outputTokens ?? '—'} tokens${usage.costFen !== null ? ` · ${(usage.costFen / 100).toFixed(2)} 元` : ''}${usage.unverified ? ' · 用量未核实' : ''}`
        : `来自第 ${record.modelSeq} 次调用 · ${record.toolCallId}`}
    </p>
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
  </li>;
}

/** 平台支持 only (the server refuses anyone else): the call records of one turn. */
export function CallRecordsDrawer({ lead, taskId, onClose }: { lead: LeadView; taskId: string | null; onClose: () => void }) {
  const { workspace } = useWorkbench(), ref = useRef<HTMLDialogElement>(null);
  const records = useQuery({ queryKey: ['call-records', lead.id, taskId], enabled: !!taskId,
    queryFn: () => get<{ records: CallRecordsView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/tasks/${taskId}/calls`).then(r => r.records) });
  useEffect(() => { const d = ref.current; if (!d) return; if (taskId && !d.open) d.showModal(); if (!taskId && d.open) d.close(); }, [taskId]);
  const data = records.data, task = data?.task;
  return <dialog ref={ref} className="drawer" aria-label="调用记录" onClose={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    {taskId && <>
      <header className="drawer__head">
        <div><b>调用记录{task?.turn ? ` · 第 ${task.turn} 轮` : ''}</b>
          {task && <p className="muted small">{data!.records.filter(r => r.kind === 'model').length} 次模型调用 · {data!.records.filter(r => r.kind === 'tool').length} 次工具调用 · {seconds(data!.records.reduce((sum, r) => sum + (r.elapsedMs ?? 0), 0))}
            {task.resumed ? ` · 中断后恢复 ${task.resumed} 次` : ''}</p>}</div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭调用记录"><Icon name="close" size={16}/></button>
      </header>
      <div className="drawer__body">
        {records.isPending ? <p className="muted small">正在读取…</p>
          : records.error ? <Note kind="danger" title="读取失败">{(records.error as Error).message}</Note>
            : <>
              <p className="muted small">只读 · 本次查看已记入访问记录</p>
              {task?.resumed ? <p className="calls__note">这一轮被中断后由新的 Worker 接着处理了 {task.resumed} 次；已保存的调用不会重复执行。</p> : null}
              {task?.error ? <Block label="本轮错误" value={task.error}/> : null}
              <ol className="calls">{data!.records.map(record => <Record key={record.seq} record={record}/>)}</ol>
              {!data!.records.length && <p className="muted small">这一轮没有调用记录。</p>}
            </>}
      </div>
    </>}
  </dialog>;
}
