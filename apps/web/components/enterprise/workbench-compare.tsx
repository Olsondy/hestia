'use client';
// 方案对比（K06-5，ADR-0021 / ADR-0025），按定稿原型「版本与对比」实现，以 3D 为主：左右分屏同步视角；两边封面是同一角度时
// 才能用分割线对比效果图。左边可换成任一版本或线索方案，右边是画面当前的方案；差异浮层在平面上高亮有差别的饰面。
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { FinishSchemeView, LeadView } from '../../../../packages/contracts/src/finish-requests';
import type { SpatialScene } from '../../../../packages/scene-runtime/src/scene';
import { differenceLines, schemeDifference } from '../../../../packages/finish-requests/src/difference';
import type { SceneSnapshot } from '../client/client-api';
import { SchemeViewer } from '../client/scheme-viewer';
import type { Focus } from './workbench-process';

/** Turning one 3D view turns the other: the camera is copied after each frame the other did not cause. */
function useCameraSync(a: SpatialScene | null, b: SpatialScene | null) {
  useEffect(() => {
    if (!a || !b) return;
    let copying = false;
    const copy = (from: SpatialScene, to: SpatialScene) => {
      const next = from.getCamera();
      if (JSON.stringify(next) === JSON.stringify(to.getCamera())) return;
      copying = true;
      try { to.setCamera(next); } finally { copying = false; }
    };
    const link = (from: SpatialScene, to: SpatialScene) => from.onFrame(() => { if (!copying) copy(from, to); });
    copy(a, b);
    const offA = link(a, b), offB = link(b, a);
    return () => { offA(); offB(); };
  }, [a, b]);
}

function Split({ left, right, leftLabel, rightLabel }: { left: string; right: string; leftLabel: string; rightLabel: string }) {
  const [split, setSplit] = useState(50), box = useRef<HTMLDivElement>(null), dragging = useRef(false);
  const at = (x: number) => { const r = box.current?.getBoundingClientRect(); if (r) setSplit(Math.min(98, Math.max(2, (x - r.left) / r.width * 100))); };
  const down = (e: PointerEvent<HTMLDivElement>) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e.clientX); };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') { setSplit(s => Math.max(2, s - step)); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setSplit(s => Math.min(98, s + step)); e.preventDefault(); }
  };
  return <div className="cmp" ref={box} style={{ '--split': `${split}%` } as CSSProperties} onPointerDown={down}
    onPointerMove={e => { if (dragging.current) at(e.clientX); }} onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="cmp__img" src={right} alt={`${rightLabel} 效果图（示意）`} draggable={false}/>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <div className="cmp__left"><img className="cmp__img" src={left} alt={`${leftLabel} 效果图（示意）`} draggable={false}/></div>
    <div className="cmp__line"><button type="button" className="cmp__handle" role="slider" aria-label="分割线：拖动或用左右方向键对比"
      aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(split)} onKeyDown={key}/></div>
    <span className="cmp__tag cmp__tag--l">{leftLabel}</span><span className="cmp__tag cmp__tag--r">{rightLabel}</span>
  </div>;
}

/** Why two covers cannot be laid over each other, or null when they can. */
export function splitBlocker(left: FinishSchemeView, right: FinishSchemeView) {
  const l = left.render, r = right.render;
  if (!l?.imageHref || !r?.imageHref) return l?.status === 'failed' || r?.status === 'failed' ? '有一边的效果图生成失败，先用 3D 对比。' : '效果图还在出图，先用 3D 对比。';
  if (!l.camera || l.camera !== r.camera) return '两边的封面不是同一个角度，不能用分割线对比，请用 3D 对比。';
  return null;
}

export function CompareStage({ left, right, leftLabel, rightLabel, view, leftScene, rightScene, onThreeD }: { left: FinishSchemeView; right: FinishSchemeView;
  leftLabel: string; rightLabel: string; view: 'image' | '3d'; leftScene: SceneSnapshot | undefined; rightScene: SceneSnapshot | undefined; onThreeD: () => void }) {
  const [a, setA] = useState<SpatialScene | null>(null), [b, setB] = useState<SpatialScene | null>(null);
  useCameraSync(view === '3d' ? a : null, view === '3d' ? b : null);
  if (view === '3d') return <div className="cmp3d">
    <div className="cmp3d__pane"><div className="stage__3d"><SchemeViewer scene={leftScene} onReady={setA}/></div><span className="cmp__tag">{leftLabel}</span></div>
    <div className="cmp3d__pane"><div className="stage__3d"><SchemeViewer scene={rightScene} onReady={setB}/></div><span className="cmp__tag">{rightLabel}</span></div>
  </div>;
  const blocked = splitBlocker(left, right);
  return blocked ? <div className="stage__plan"><p>{blocked}</p><button type="button" className="text-link" onClick={onThreeD}>用 3D 对比</button></div>
    : <Split left={left.render!.imageHref!} right={right.render!.imageHref!} leftLabel={leftLabel} rightLabel={rightLabel}/>;
}

export type CompareOption = { key: string; label: string };
export function CompareBar({ options, leftKey, rightLabel, onPick, onExit }: { options: CompareOption[]; leftKey: string; rightLabel: string;
  onPick: (key: string) => void; onExit: () => void }) {
  return <div className="caption cmp-bar"><b>对比</b>
    <span className="cmp-bar__opts" role="radiogroup" aria-label="左边">{options.map(option =>
      <button key={option.key} type="button" className="chip" role="radio" aria-checked={option.key === leftKey} onClick={() => onPick(option.key)}>{option.label}</button>)}</span>
    <span className="cmp-bar__vs">↔ {rightLabel}</span>
    <button type="button" className="text-link" onClick={onExit}>退出对比</button></div>;
}

/** The difference card: finishes that differ highlighted on the plan, the first differences listed. */
export function compareFocus(lead: LeadView, left: FinishSchemeView, right: FinishSchemeView, leftLabel: string, rightLabel: string): Focus {
  const name = (id: string) => (lead.spaceFinishes ?? lead.finishes).find(f => f.id === id)?.name ?? id;
  const diff = schemeDifference(name, { design: left.surfaceDesign, softStyle: left.softStyle?.name ?? null }, { design: right.surfaceDesign, softStyle: right.softStyle?.name ?? null });
  const lines = differenceLines(diff);
  return { finishIds: diff.finishes.map(f => f.finishId), title: `${leftLabel} → ${rightLabel} 的差别`, live: false, kicker: '对比 · 高亮有差别的饰面',
    summary: lines.length ? `${lines.slice(0, 3).join('；')}${lines.length > 3 ? ` 等 ${lines.length} 处` : ''}` : '两者没有差别' };
}
