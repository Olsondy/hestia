// Enterprise shot 4 — speed-ramp-freeze · freeze-annotate (demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx).
// Kept: source flows at slope 1, freezes instantly at f45 (slope 0, bare render), thaws with a smootherstep over 22f; pause signal =
// 4f shutter flash + four corner brackets + status chip switching to paused; marker super-ellipse drawn in 10f (1.08 turns, not closed)
// with feTurbulence scale 6, arrow shaft 6f + head 3f, bold note + hand underline + signature; target picked up (lift + 3% scale),
// the rest dimmed; ink fades over 8f and a comment pin stays on the target. Replaced: the horizontal card rail becomes the real
// 客户与跟进 panel scrolling vertically; the frozen target is the customer's real "请求联系 · 下午" note.
import React, { useId } from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, SpeedBlur, mix, ramp, velocity } from '../fx/Polish';
import { TextReveal, springAt } from '../fx/Look';
import { T, FONT } from '../common';

export const E4_DURATION = 158;
const INK = T.accent;
const K = 2.4; // panel CSS px → world px
const PANEL = { x: 16, y: 76, w: 320, h: 718 }; // CSS px in the page capture
const NOTE = { y: 611, h: 46 }; // the request note, CSS px relative to the panel top
const PW = PANEL.w * K, PH = PANEL.h * K;
const PX0 = 250; // panel left on screen
const PXS = 17; // px per source frame
const FREEZE = 45, THAW = 112, LAND = 134;
const THAW_PX = -300; // thaw travels back up so the pinned note stays in the closing frame

const CX = PX0 + PW / 2, CY = 560;
const noteMid = (NOTE.y + NOTE.h / 2) * K;
const TOP_FREEZE = CY - noteMid;
const topAt = (f: number) => {
  if (f <= FREEZE) return TOP_FREEZE + (FREEZE - Math.max(0, f)) * PXS;
  if (f <= THAW) return TOP_FREEZE;
  const t = Math.min(1, (f - THAW) / (LAND - THAW));
  return TOP_FREEZE - THAW_PX * t * t * t * (t * (6 * t - 15) + 10);
};

const RX = PW / 2 * 1.06, RY = (NOTE.h * K) / 2 * 1.5, SE = 2 / 3;
const circlePath = (() => {
  const N = 140, a0 = -2.3, pts: string[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = a0 + u * Math.PI * 2 * 1.08, k = 1 - 0.04 * u;
    const c = Math.cos(a), sn = Math.sin(a);
    pts.push(`${(CX + Math.sign(c) * Math.pow(Math.abs(c), SE) * RX * k).toFixed(1)} ${(CY + Math.sign(sn) * Math.pow(Math.abs(sn), SE) * RY * k).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')}`;
})();

const Bracket: React.FC<{ x: number; y: number; sx: 1 | -1; sy: 1 | -1; s: number }> = ({ x, y, sx, sy, s }) => (
  <div style={{
    position: 'absolute', left: sx === 1 ? x : x - 64, top: sy === 1 ? y : y - 64, width: 64, height: 64,
    borderLeft: sx === 1 ? `4px solid ${INK}` : undefined, borderRight: sx === -1 ? `4px solid ${INK}` : undefined,
    borderTop: sy === 1 ? `4px solid ${INK}` : undefined, borderBottom: sy === -1 ? `4px solid ${INK}` : undefined,
    transform: `translate(${(-sx * (1 - s) * 40).toFixed(1)}px, ${(-sy * (1 - s) * 40).toFixed(1)}px)`, opacity: Math.min(1, s * 1.5),
  }} />
);

const PanelImg: React.FC = () => (
  <Img src={staticFile('tex/e/lead-customer.png')} style={{ position: 'absolute', left: -PANEL.x * K, top: -PANEL.y * K, width: 1440 * K, height: 810 * K, maxWidth: 'none' }} />
);

export const E4Freeze: React.FC<{ note?: string; sign?: string }> = ({ note = '该回这通电话了', sign: signText = '演示方案顾问 · 跟进' }) => {
  const frame = useCurrentFrame();
  const roughId = `rough-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const top = topAt(frame);
  const v = velocity(topAt, frame);
  const frozen = frame >= FREEZE && frame < THAW;
  const blurV = frozen ? 0 : Math.sign(v) * Math.max(0, Math.abs(v) - 8);

  const focus = ramp(frame, FREEZE, 10, EASE.snappy) * (1 - ramp(frame, THAW - 8, 12, EASE.swift));
  const flash = frame >= FREEZE ? 1 - ramp(frame, FREEZE, 4, EASE.out) : 0;
  const frameIn = frame >= FREEZE ? springAt(frame, FREEZE, { damping: 16, stiffness: 260 }) : 0;
  const bracket = frameIn * (1 - ramp(frame, 104, 8, EASE.exit));
  const draw = ramp(frame, 54, 10, EASE.swift);
  const shaft = ramp(frame, 64, 6, EASE.out);
  const head = ramp(frame, 70, 3, EASE.out);
  const under = ramp(frame, 78, 10, EASE.swift);
  const sign = ramp(frame, 84, 12, EASE.out);
  const fade = 1 - ramp(frame, 104, 8, EASE.out);
  const showInk = frame >= 54 && fade > 0.001;
  const pin = frame >= 104 ? springAt(frame, 104, { damping: 13, stiffness: 240 }) : 0;

  const ax0 = 1150, ay0 = 470, ax1 = CX + RX * 0.9, ay1 = CY - RY * 0.55;
  const qx = ax1 + 60, qy = ay0 + 6;
  const arrowD = `M ${ax0} ${ay0} Q ${qx} ${qy} ${ax1} ${ay1}`;
  const ang = Math.atan2(ay1 - qy, ax1 - qx);
  const wing = (s: number) => `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${(ax1 - Math.cos(ang + s * 0.5) * 34).toFixed(1)} ${(ay1 - Math.sin(ang + s * 0.5) * 34).toFixed(1)}`;
  const noteTop = NOTE.y * K, noteH = NOTE.h * K;

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1500px 900px at 60% 0%, #f7f5f1 0%, ${T.stage} 62%, #ddd9d0 100%)`, overflow: 'hidden', fontFamily: FONT }}>
      <SpeedBlur vx={0} vy={blurV} amount={0.3} max={26}>
        <div style={{ position: 'absolute', left: PX0, top: 0, width: PW, height: PH, transform: `translateY(${top.toFixed(2)}px)` }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 14 * K, overflow: 'hidden', background: T.surface, boxShadow: '0 30px 80px -20px rgba(40,30,20,.28), 0 2px 4px rgba(40,30,20,.08)' }}>
            <PanelImg />
            <div style={{ position: 'absolute', inset: 0, background: T.surface, opacity: 0.55 * focus }} />
          </div>
          {/* The target note, picked up while frozen */}
          <div style={{ position: 'absolute', left: -8, top: noteTop - 12, width: PW + 16, height: noteH + 22, borderRadius: 18, overflow: 'hidden', background: T.surface, opacity: focus > 0.001 ? 1 : 0,
            transform: `translateY(${(-10 * focus).toFixed(2)}px) scale(${(1 + 0.03 * focus).toFixed(4)})`, boxShadow: `0 ${(18 + 20 * focus).toFixed(0)}px ${(40 + 30 * focus).toFixed(0)}px -14px rgba(40,30,20,${0.2 * focus})` }}>
            <div style={{ position: 'absolute', left: 8, top: -(noteTop - 12), width: PW, height: PH }}><PanelImg /></div>
          </div>
          {pin > 0.001 && (
            <div style={{ position: 'absolute', right: -24, top: noteTop - 40, width: 52, height: 52, borderRadius: '26px 26px 26px 6px', background: INK, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              transform: `scale(${pin.toFixed(4)})`, transformOrigin: '0% 100%', boxShadow: '0 8px 20px -6px rgba(154,91,63,.6)', fontSize: 26, fontWeight: 700 }}>1</div>
          )}
        </div>
      </SpeedBlur>

      {/* Status chip: stops with the frame */}
      <div style={{ position: 'absolute', left: 1120, top: 96, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', borderRadius: 999, background: frozen ? INK : 'rgba(22,21,20,.06)', color: frozen ? '#fff' : T.ink2, fontSize: 32, fontWeight: 500, letterSpacing: '0.08em' }}>
        {frozen ? <span style={{ display: 'flex', gap: 5 }}><span style={{ width: 6, height: 20, background: '#fff', borderRadius: 1 }} /><span style={{ width: 6, height: 20, background: '#fff', borderRadius: 1 }} /></span>
          : <span style={{ width: 12, height: 12, borderRadius: 6, background: INK }} />}
        {frozen ? '定格' : '客户与跟进'}
      </div>

      {showInk && (
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: fade, mixBlendMode: 'multiply' }}>
          <defs><filter id={roughId}><feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="11" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="6" /></filter></defs>
          <g filter={`url(#${roughId})`} fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round" opacity={0.92}>
            <path d={circlePath} strokeWidth={10} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} transform={`rotate(-1.5 ${CX} ${CY})`} />
            {shaft > 0 && <path d={arrowD} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - shaft} />}
            {head > 0 && <><path d={wing(1)} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - head} /><path d={wing(-1)} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - head} /></>}
            {under > 0 && <path d="M 1166 432 C 1290 424 1500 428 1668 420" strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - under} />}
          </g>
        </svg>
      )}
      {showInk && frame >= 66 && (
        <div style={{ position: 'absolute', left: 1166, top: 322, opacity: fade, transform: 'rotate(-2deg)', transformOrigin: '0% 100%', fontSize: 72, fontWeight: 700, color: INK, whiteSpace: 'nowrap' }}>
          <TextReveal text={note} by="char" variant="rise" start={66} each={14} gap={1.6} />
        </div>
      )}
      {showInk && sign > 0 && (
        <div style={{ position: 'absolute', left: 1170, top: 462, opacity: sign * fade, transform: `translateY(${mix(10, 0, sign).toFixed(2)}px)`, display: 'flex', alignItems: 'center', gap: 12, fontSize: 34, fontWeight: 400, color: T.ink2 }}>
          <span style={{ width: 38, height: 38, borderRadius: 19, background: '#e4dfd6', color: T.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 500 }}>演</span>
          {signText}
        </div>
      )}
      {bracket > 0.001 && (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <Bracket x={48} y={48} sx={1} sy={1} s={bracket} /><Bracket x={1872} y={48} sx={-1} sy={1} s={bracket} />
          <Bracket x={48} y={1032} sx={1} sy={-1} s={bracket} /><Bracket x={1872} y={1032} sx={-1} sy={-1} s={bracket} />
        </AbsoluteFill>
      )}
      {flash > 0.001 && <AbsoluteFill style={{ background: '#fff', opacity: 0.7 * flash, pointerEvents: 'none' }} />}
    </AbsoluteFill>
  );
};
