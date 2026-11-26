// Owner shot 1 — the real page, a finger turns the 3D home; the title arrives with blur-slide (demos/typography/blur-slide/BlurSlide.tsx).
// Kept from the card: words enter one by one, y + blur + opacity share one progress and one ease-out curve; the second line waits a
// breath and its last word lands last with a longer window. Replaced: paper poster → the product's own 3D page as the picture.
// The orbit is a real touch-drag sequence captured frame by frame; the last frames cross-fade into the first frame of the tour shot.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, mix, ramp } from '../fx/Polish';
import { T, FONT } from '../common';

export const O1_DURATION = 137;
export const K = 1080 / 405; // page CSS px → frame px
const W = 1080, H = 1920, N = 60, DRAG0 = 22;
const full: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: W, height: H };
const smooth = (k: number) => k * k * (3 - 2 * k);

/** Touch indicator in frame px. `press` 0..1 shrinks it slightly, as a fingertip landing. */
export const Finger: React.FC<{ x: number; y: number; opacity: number; press?: number }> = ({ x, y, opacity, press = 0 }) => opacity <= 0.01 ? null : (
  <div style={{ position: 'absolute', left: x - 36, top: y - 36, width: 72, height: 72, borderRadius: 72, background: 'rgba(22,21,20,.26)', border: '3px solid rgba(255,255,255,.94)',
    boxShadow: '0 6px 18px rgba(0,0,0,.3)', opacity, transform: `scale(${(1.12 - 0.22 * press).toFixed(3)})` }} />
);

/** Caption on a dark pill near the top of the frame: the 3D page underneath stays uncovered. Fades in over 10f, out over the last 8f. */
export const Note: React.FC<{ text: string; from: number; dur: number; top?: number }> = ({ text, from, dur, top = 300 }) => {
  const f = useCurrentFrame() - from;
  if (f < 0 || f > dur) return null;
  const a = ramp(f, 0, 10, EASE.out) * (1 - ramp(f, dur - 8, 8, EASE.linear));
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center', opacity: a, transform: `translateY(${((1 - ramp(f, 0, 14, EASE.out)) * 14).toFixed(2)}px)` }}>
      <div style={{ padding: '22px 44px', borderRadius: 999, background: 'rgba(12,12,14,.78)', color: T.dInk, fontFamily: FONT, fontSize: 54, fontWeight: 500, lineHeight: 1.2, whiteSpace: 'nowrap', boxShadow: '0 10px 30px -12px rgba(0,0,0,.5)' }}>{text}</div>
    </div>
  );
};

const Word: React.FC<{ text: string; start: number; dur: number; dy: number; blur: number; style?: React.CSSProperties }> = ({ text, start, dur, dy, blur, style }) => {
  const p = ramp(useCurrentFrame(), start, dur, EASE.out);
  return <span style={{ display: 'inline-block', opacity: p, transform: `translateY(${((1 - p) * dy).toFixed(2)}px)`, filter: p >= 0.999 ? undefined : `blur(${((1 - p) * blur).toFixed(2)}px)`, ...style }}>{text}</span>;
};

export const O1Open: React.FC<{ eyebrow?: string; lead?: string; close?: string }> = ({ eyebrow = '你家的新样子', lead = '先看，', close = '再定。' }) => {
  const frame = useCurrentFrame();
  const idx = Math.max(0, Math.min(N - 1, Math.round(frame - DRAG0)));
  const k = smooth(Math.max(0, Math.min(1, (frame - DRAG0) / (N - 1))));
  const fx = (120 + 150 * k) * K, fy = (330 + 6 * k) * K;
  const fo = ramp(frame, DRAG0 - 12, 8, EASE.out) * (1 - ramp(frame, DRAG0 + N, 10, EASE.exit));
  const press = ramp(frame, DRAG0 - 6, 6, EASE.out);
  const hand = ramp(frame, 0, 10, EASE.out);
  const veil = ramp(frame, 0, 10, EASE.out) * (1 - ramp(frame, O1_DURATION - 22, 16, EASE.linear)); // title and its backing leave before the cut
  const toTour = ramp(frame, DRAG0 + N + 8, 12, EASE.linear);
  return (
    <AbsoluteFill style={{ background: T.dBg2, overflow: 'hidden', fontFamily: FONT }}>
      <div style={{ ...full, opacity: hand }}>
        <Img src={staticFile(`tex/o/orbit/${String(idx).padStart(2, '0')}.jpg`)} style={full} />
        {toTour > 0 && <Img src={staticFile('tex/o/tour/000.jpg')} style={{ ...full, opacity: toTour }} />}
      </div>
      <Finger x={fx} y={fy} opacity={fo} press={press} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 760, opacity: veil, background: 'linear-gradient(180deg, rgba(12,12,14,.97) 0%, rgba(12,12,14,.9) 52%, rgba(12,12,14,0) 100%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, opacity: veil, textAlign: 'center', color: T.dInk2, fontSize: 56, fontWeight: 400, letterSpacing: '0.06em' }}>
        <Word text={eyebrow} start={8} dur={22} dy={22} blur={14} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 240, opacity: veil, display: 'flex', justifyContent: 'center', alignItems: 'baseline', color: T.dInk, fontSize: 168, fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.02em', whiteSpace: 'nowrap',
        transform: `scale(${mix(1, 1.03, ramp(frame, 60, 60, EASE.smooth)).toFixed(4)})` }}>
        <Word text={lead} start={24} dur={22} dy={64} blur={18} />
        <Word text={close} start={36} dur={30} dy={64} blur={18} style={{ color: T.dAccent }} />
      </div>
    </AbsoluteFill>
  );
};
