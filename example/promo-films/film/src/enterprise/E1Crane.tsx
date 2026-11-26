// Enterprise shot 1 — crane-rise-reveal (demos/opening/crane-rise-reveal/CraneRiseReveal.tsx).
// Kept from the demo: one bezier(0.2,0,0.25,1) drives focus point and scale together, 24f close-up hold with a 1.5% breath,
// 102f rise, motion blur only on the fast first part, focus dimming released ~26f after lift-off, accent wash when a block enters view,
// one small aftermath event during the hold. Replaced: the fake render queue becomes the real "今日" page capture (4x).
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { CameraMotionBlur } from '@remotion/motion-blur';
import { bezier, ramp, mix, EASE } from '../fx/Polish';
import { springAt } from '../fx/Look';
import { T, Cap } from '../common';

export const E1_DURATION = 165;
const HOLD = 24, MOVE_END = 126, BLUR_END = 64, FLIP = 134;
const crane = bezier(0.2, 0, 0.25, 1);

// World: the page capture (1440×810 CSS px) sits 1:1 as a window on the stage.
const K = 1.085; // window scale on the stage
const WX = (1920 - 1440 * K) / 2, WY = 28, WW = 1440, WH = 810;
const S0 = 3.0, BREATH = 0.015;
const F0 = { x: WX + 420 * K, y: WY + 262 * K }; // the "临水别墅 … 138 **** 8000 · 下午" row inside the 请求联系 card
const F1 = { x: 960, y: 540 };
const camAt = (frame: number) => {
  const breath = ramp(frame, 0, HOLD, EASE.smooth);
  const e = crane(Math.min(1, Math.max(0, (frame - HOLD) / (MOVE_END - HOLD))));
  const s0 = S0 * (1 + BREATH * breath);
  const s = mix(s0, 1, e);
  const fx = mix(F0.x, F1.x, e), fy = mix(F0.y, F1.y, e);
  return { s, e, tx: 960 - fx * s, ty: 540 - fy * s, right: fx + 960 / s, bottom: fy + 540 / s };
};

// Blocks that wash with the accent colour when the widening view first reaches them (CSS px inside the page).
const BLOCKS = [
  { x: 529, y: 180, w: 382, h: 127, edge: 'right' as const },   // 待整理图纸
  { x: 927, y: 180, w: 381, h: 127, edge: 'right' as const },   // 待批准绑定
  { x: 132, y: 323, w: 1176, h: 155, edge: 'bottom' as const }, // 最近动态
].map((b) => {
  let trig = MOVE_END;
  for (let f = HOLD; f <= MOVE_END; f++) {
    const c = camAt(f);
    const hit = b.edge === 'right' ? c.right >= WX + (b.x + b.w * 0.5) * K : c.bottom >= WY + (b.y + b.h * 0.6) * K;
    if (hit) { trig = f; break; }
  }
  return { ...b, trig };
});

const Cam: React.FC<{ frame: number; children: React.ReactNode }> = ({ frame, children }) => {
  const { s, tx, ty } = camAt(frame);
  return <div style={{ position: 'absolute', width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>{children}</div>;
};

const Stage: React.FC = () => (
  <AbsoluteFill style={{ background: `radial-gradient(1500px 900px at 60% 0%, #f7f5f1 0%, ${T.stage} 62%, #ddd9d0 100%)` }} />
);

const Page: React.FC = () => {
  const frame = useCurrentFrame();
  const { e } = camAt(frame);
  const focus = 1 - ramp(frame, HOLD, 26, EASE.out); // 1 = only the tracked card is fully readable
  const lift = mix(6, 40, e);
  const beat = 0.5 + 0.5 * Math.sin(frame / 5.5);
  const flip = springAt(frame, FLIP, { damping: 16, stiffness: 190 });
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage />
      <Cam frame={frame}>
        <div style={{ position: 'absolute', left: WX, top: WY, width: WW, height: WH, transform: `scale(${K})`, transformOrigin: '0 0', borderRadius: 18, overflow: 'hidden', boxShadow: `0 ${lift * 0.5}px ${lift * 2}px rgba(40,30,20,${0.1 + 0.08 * e}), 0 1px 3px rgba(40,30,20,.12)` }}>
          <Img src={staticFile('tex/e/today.png')} style={{ width: WW, height: WH, display: 'block' }} />
          {/* Focus: everything except the 请求联系 card recedes during the close-up */}
          <div style={{ position: 'absolute', inset: 0, background: T.bg, opacity: 0.62 * focus, clipPath: 'polygon(0 0,100% 0,100% 100%,0 100%,0 0,132px 180px,132px 307px,513px 307px,513px 180px,132px 180px)' }} />
          {/* Tracking dot at the head of the row */}
          <div style={{ position: 'absolute', left: 139, top: 244, width: 6, height: 6, borderRadius: 6, background: T.accent, opacity: 0.55 + 0.45 * beat, boxShadow: `0 0 0 ${2 + 3 * beat}px rgba(154,91,63,${0.18 * (1 - beat * 0.5)})` }} />
          {/* Aftermath: the "今日 1" badge pulses once — the single small event of the hold */}
          <div style={{ position: 'absolute', left: 228, top: 21, width: 18, height: 18, borderRadius: 18, border: `2px solid ${T.accent}`, opacity: frame >= FLIP ? Math.max(0, 1 - ramp(frame, FLIP, 22, EASE.out)) : 0, transform: `scale(${1 + 1.6 * flip})` }} />
        </div>
      </Cam>
    </AbsoluteFill>
  );
};

const Sweeps: React.FC<{ frame: number }> = ({ frame }) => (
  <AbsoluteFill style={{ overflow: 'hidden', pointerEvents: 'none' }}>
    <Cam frame={frame}>
      {BLOCKS.map((b, i) => {
        const p = ramp(frame, b.trig, 20, EASE.out);
        const op = Math.min(1, ramp(frame, b.trig, 3, EASE.linear)) * (1 - ramp(frame, b.trig + 6, 18, EASE.out));
        if (op <= 0.002) return null;
        const head = mix(-0.2, 1.1, p);
        return <div key={i} style={{
          position: 'absolute', left: WX + b.x * K, top: WY + b.y * K, width: b.w * K, height: b.h * K, borderRadius: 16, opacity: op,
          background: `linear-gradient(90deg, rgba(154,91,63,.03) 0%, rgba(154,91,63,.14) ${(head * 100).toFixed(1)}%, rgba(154,91,63,0) ${((head + 0.22) * 100).toFixed(1)}%)`,
          boxShadow: 'inset 0 0 0 1px rgba(154,91,63,.2)',
        }} />;
      })}
    </Cam>
  </AbsoluteFill>
);

export const E1Crane: React.FC<{ caption?: string }> = ({ caption = '客户一确认，线索就到了。' }) => {
  const frame = useCurrentFrame();
  const fast = frame > HOLD + 1 && frame < BLUR_END;
  const vig = 1 - ramp(frame, HOLD, 60, EASE.swift);
  return (
    <AbsoluteFill style={{ background: T.stage, overflow: 'hidden' }}>
      {fast ? <CameraMotionBlur shutterAngle={150} samples={10}><Page /></CameraMotionBlur> : <Page />}
      <Sweeps frame={frame} />
      <AbsoluteFill style={{ pointerEvents: 'none', opacity: vig, background: 'radial-gradient(ellipse 75% 70% at 45% 55%, rgba(40,30,20,0) 55%, rgba(40,30,20,.18) 100%)' }} />
      <Cap text={caption} from={104} dur={E1_DURATION - 104 + 30} size={64} style={{ top: 936 }} />
    </AbsoluteFill>
  );
};
