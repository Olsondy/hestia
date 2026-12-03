'use client';
// 选择模型（AM05，ADR-0018）：列出本空间已启用的模型（显示名称、模型 ID 与说明，不含地址、密钥或单价），默认选中空间默认模型。
// 放在 Agent 输入框底部工具条里，名称完整显示（过长时折行，不截断）；菜单从输入框上方弹出。
// 切换只影响之后的调用；额度用完时不可切换。所选 id 随消息作为 modelId 提交。额度以小字显示在输入框下方（ModelQuota）。
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../client/client-icons';
import { enterpriseModelsOf, yuan } from './workbench-settings';

const useModels = (workspaceId: string) => useQuery({ queryKey: ['enterprise-models', workspaceId], queryFn: () => enterpriseModelsOf(workspaceId), staleTime: 30_000 });

export function ModelPicker({ workspaceId, value, onChange }: { workspaceId: string; value: string | null; onChange: (modelId: string) => void }) {
  const models = useModels(workspaceId);
  const [open, setOpen] = useState(false), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  if (!models.data) return null;
  const list = models.data.models.filter(m => !('availability' in m) || (m.enabled && m.availability === 'ok'));
  if (!list.length) return null;
  const picked = list.find(m => m.id === value) ?? list.find(m => m.id === models.data.defaultModel) ?? list[0];
  return <div className="model-bar" ref={root}>
    {open && <div className="model-menu" role="listbox" aria-label="选择模型">{list.map(m =>
      <button type="button" key={m.id} role="option" aria-selected={m.id === picked.id} onClick={() => { onChange(m.id); setOpen(false); }}>
        <span><b>{m.name}{m.id === models.data.defaultModel && <em>默认</em>}</b><small><span className="mono">{m.modelId}</span>{m.description ? ` · ${m.description}` : ''}</small></span>
        {m.id === picked.id && <Icon name="check" size={14}/>}</button>)}
      <p>切换后从下一步起生效，已完成的步骤不重做。</p></div>}
    <button type="button" className="model-pick" aria-haspopup="listbox" aria-expanded={open} aria-label={`选择模型，当前：${picked.name}`} title="选择模型"
      disabled={models.data.quota.exhausted} onClick={() => setOpen(o => !o)}><b>{picked.name}</b><Icon name="down" size={14}/></button>
  </div>;
}

export function ModelQuota({ workspaceId }: { workspaceId: string }) {
  const quota = useModels(workspaceId).data?.quota;
  if (!quota) return null;
  const text = quota.exhausted ? '本月额度已用完' : quota.limit === null ? '本月额度不限' : `本月剩余 ${yuan(Math.max(0, quota.limit - quota.used - quota.reserved))}`;
  return <p className={`composer-quota num${quota.exhausted ? ' danger' : ''}`}>{text}</p>;
}
