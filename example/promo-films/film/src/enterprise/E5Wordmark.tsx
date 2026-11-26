// Brand lockup — letterspace-materialize (demos/opening/letterspace-materialize/LetterspaceMaterialize.tsx).
// Kept: single-line skeleton glyphs, every letter starts and finishes on the same frame (pathLength normalised, no stagger),
// continuous stroke growth over 52f on bezier(0.5,0,0.3,1), 16f rest before, long hold after, a slow push as the only other motion.
// Glyphs e/s/t/i/a come from the demo library; the capital H is added in the same skeleton. Replaced: dusk landscape → Hestia stage;
// after the strokes close they settle into the product's own Tsanger YuYang wordmark, then the tagline rises.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { bezier, ramp, EASE, mix } from '../fx/Polish';
import { T, FONT } from '../common';

const GLYPHS: Record<string, { w: number; d: string }> = {
  H: { w: 46, d: 'M 5 5 L 5 59 M 41 5 L 41 59 M 5 32 L 41 32' },
  e: { w: 46, d: 'M 4.5 40.5 L 41.5 40.5 A 18.5 18.5 0 1 0 37.2 52.4' },
  s: { w: 39, d: 'M 32.6 27.5 C 26.4 21.3, 7.9 20.6, 6.2 28.9 C 4.6 36.4, 14.1 38.4, 19.7 39.8 C 25.8 41.2, 34.8 43.9, 33.1 51.5 C 31.4 59, 9.6 60.4, 4 52.8' },
  t: { w: 26, d: 'M 12 8 L 12 59 M 3 22 L 23 22' },
  i: { w: 14, d: 'M 7 22 L 7 59 M 7 9.5 L 7 10' },
  a: { w: 46, d: 'M 41.5 40.5 A 18.5 18.5 0 0 0 4.5 40.5 A 18.5 18.5 0 0 0 41.5 40.5 M 41.5 22 L 41.5 59' },
};
const WORD = 'Hestia';
const START = 8, DUR = 46, HOLD = 30, OUT = START + DUR + HOLD, OUT_DUR = 8, IN = OUT + 6, IN_DUR = 12;
const strokeEase = bezier(0.5, 0, 0.3, 1);
export const WORDMARK_DURATION = 148;

export const Wordmark: React.FC<{
  dark?: boolean; tagline?: string; width?: number; height?: number; scale?: number; markY?: number; from?: number; children?: React.ReactNode;
}> = ({ dark, tagline = '硬装 · 软装 · 3D 方案', width = 1920, height = 1080, scale = 2.7, markY, from = 0, children }) => {
  const frame = useCurrentFrame() - from;
  const ink = dark ? T.dInk : T.ink, ink2 = dark ? T.dInk2 : T.ink2;
  const cy = markY ?? height * 0.44;
  const e = ramp(frame, START, DUR, strokeEase);
  const leave = ramp(frame, OUT, OUT_DUR, EASE.exit);
  const arrive = ramp(frame, IN, IN_DUR, EASE.out);
  const tag = ramp(frame, IN + 8, 16, EASE.out);
  const push = 1;
  const H = 64 * scale;
  const track = 30 * (scale / 1.3);
  return (
    <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: `50% ${cy}px` }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: cy - H / 2, height: H, display: 'flex', justifyContent: 'center', gap: track, opacity: 1 - leave, transform: `scale(${mix(1, 0.97, leave).toFixed(4)})` }}>
        {WORD.split('').map((ch, li) => {
          const g = GLYPHS[ch];
          return (
            <svg key={li} width={g.w * scale} height={H} viewBox={`0 0 ${g.w} 64`} style={{ overflow: 'visible', display: 'block' }}>
              {e > 0 && <path d={g.d} fill="none" stroke={ink} strokeWidth={5.5 / scale * 1.6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - e} />}
            </svg>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: cy - H * 0.62, height: H * 1.24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT, fontWeight: 600, fontSize: H * 1.02,
        color: ink, opacity: arrive, transform: `scale(${mix(0.97, 1, arrive).toFixed(4)})`, lineHeight: 1 }}>Hestia</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: cy + H * 0.78, textAlign: 'center', fontFamily: FONT, fontWeight: 400, fontSize: Math.max(40, H * 0.26), color: ink2, letterSpacing: '0.08em',
        opacity: tag, transform: `translateY(${((1 - tag) * 16).toFixed(2)}px)` }}>{tagline}</div>
      {children}
    </AbsoluteFill>
  );
};

export const E5_DURATION = WORDMARK_DURATION;
export const E5Wordmark: React.FC<{ tagline?: string }> = ({ tagline }) => (
  <AbsoluteFill style={{ background: `radial-gradient(1500px 900px at 50% 20%, #f8f6f2 0%, ${T.bg} 55%, ${T.stage} 100%)`, overflow: 'hidden' }}>
    <Wordmark tagline={tagline} />
  </AbsoluteFill>
);
