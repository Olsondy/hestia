// Shared tokens, fonts and small helpers for both Hestia films. Tokens come from the product's own CSS.
import React from 'react';
import { continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ramp } from './fx/Polish';

export const T = {
  bg: '#f2f1ee', stage: '#e8e5de', surface: '#ffffff', ink: '#161514', ink2: '#5f5b54', line: '#e2ded6', accent: '#9a5b3f',
  dBg: '#121214', dBg2: '#0c0c0e', dSurface: '#1c1c1f', dInk: '#f1f0ec', dInk2: '#9d9a93', dLine: '#2b2b2f', dAccent: '#e0a184',
};
export const FONT = '"Tsanger YuYang", "PingFang SC", sans-serif';
export const ease = EASE;

const WEIGHTS: [string, number][] = [['W01-300', 300], ['W02-400', 400], ['W03-500', 500], ['W04-600', 600], ['W05-700', 700]];
const loadFonts = (): Promise<unknown> => {
  if (typeof document === 'undefined') return Promise.resolve();
  const faces = WEIGHTS.map(([file, weight]) => new FontFace('Tsanger YuYang', `url(${staticFile(`fonts/tsanger-yuyang-${file}.woff2`)})`, { weight: String(weight) }));
  faces.forEach((face) => document.fonts.add(face));
  return Promise.all(faces.map((face) => face.load()));
};
let fontsReady: Promise<unknown> | null = null;
/** Mount once per film: holds the frame until the product typeface is loaded. */
export const Fonts: React.FC = () => {
  const [handle] = React.useState(() => delayRender('fonts', { timeoutInMilliseconds: 60000 }));
  React.useEffect(() => {
    fontsReady = fontsReady ?? loadFonts();
    const done = () => continueRender(handle);
    fontsReady.then(done, done);
  }, [handle]);
  return null;
};

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Narrative caption: fades and rises in over 10f, fades out over the last 8f of its window. */
export const Cap: React.FC<{
  text: string; from: number; dur: number; dark?: boolean; size?: number;
  style?: React.CSSProperties; sub?: string;
}> = ({ text, from, dur, dark, size = 60, style, sub }) => {
  const frame = useCurrentFrame() - from;
  if (frame < 0 || frame > dur) return null;
  const a = ramp(frame, 0, 10, EASE.out) * (1 - ramp(frame, dur - 8, 8, EASE.linear));
  return (
    <div style={{
      position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: FONT, fontSize: size, fontWeight: 500, lineHeight: 1.25,
      color: dark ? T.dInk : T.ink, letterSpacing: '-0.01em', opacity: a, transform: `translateY(${(1 - ramp(frame, 0, 14, EASE.out)) * 18}px)`, ...style,
    }}>
      {text}
      {sub ? <div style={{ fontSize: size * 0.5, fontWeight: 400, color: dark ? T.dInk2 : T.ink2, marginTop: size * 0.3, letterSpacing: '0.02em' }}>{sub}</div> : null}
    </div>
  );
};

/** Arrow cursor drawn in screen space. */
export const Cursor: React.FC<{ x: number; y: number; press?: number; size?: number; dark?: boolean; opacity?: number }> = ({ x, y, press = 0, size = 40, dark, opacity = 1 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ position: 'absolute', left: x - size * 0.17, top: y - size * 0.08, opacity, transform: `scale(${1 - 0.16 * press})`, transformOrigin: '17% 8%', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.28))' }}>
    <path d="M4 2l15 9-7 1.6L8.5 20z" fill={dark ? T.dInk : T.ink} stroke={dark ? T.dBg : '#fff'} strokeWidth={1.4} strokeLinejoin="round" />
  </svg>
);

/** Click ripple ring (18f, scale 0.3 → 1.5). */
export const Ripple: React.FC<{ x: number; y: number; at: number; color?: string; size?: number }> = ({ x, y, at, color = T.accent, size = 80 }) => {
  const f = useCurrentFrame() - at;
  if (f < 0 || f > 18) return null;
  const p = ramp(f, 0, 18, EASE.out);
  return <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size, border: `3px solid ${color}`, opacity: 1 - p, transform: `scale(${lerp(0.3, 1.5, p)})` }} />;
};
