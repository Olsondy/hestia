// Owner shot 4 — picker-carousel-feature-cycle (demos/interaction/picker-carousel-feature-cycle/PickerCarouselFeatureCycle.tsx), 1080×1920.
// Kept: the focus pill never moves — the list travels through it; each step is an outQuint snap followed by a true standstill
// (HOLD = 5/14 of the step), distance falloff on opacity / size / colour, the marker only on the focused row, the pill breathes
// scaleY ≤ 1.06 once after landing, alpha mask on the viewport edges, odd number of visible rows. Changed: three real schemes instead of
// seven feature names (two snaps, each given a longer standstill so the 3D behind can be read); the backdrop is the product's own
// night render of each scheme and changes with the focused row.
import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, SpeedBlur, ramp } from '../fx/Polish';
import { T, FONT, Cap, clamp01, lerp } from '../common';

export const O4_DURATION = 135;
const W = 1080, PH = 1304;
const ROW_H = 132, VIEW_W = 820, VIEW_TOP = 1296;
const STEP_AT = [26, 70], STEP_LEN = 30, HOLD = 5 / 14;
const outQuint = Easing.out(Easing.poly(5));
const stepAt = (f: number, k: number) => { const local = clamp01((f - STEP_AT[k]) / STEP_LEN); return { mv: outQuint(Math.min(1, local / (1 - HOLD))), land: Math.max(0, (local - (1 - HOLD)) / HOLD) }; };
const posAt = (f: number) => stepAt(f, 0).mv + stepAt(f, 1).mv;

export const O4_DEFAULT_ITEMS = [
  { name: '方案 A · 留白', note: '', plate: 'A' },
  { name: '方案 B · 暖调', note: '', plate: 'B' },
  { name: '方案 C · 肌理', note: '', plate: 'C' },
];

export const O4Picker: React.FC<{ caption?: string }> = ({ caption = '同一个家，三套方案。' }) => {
  const frame = useCurrentFrame();
  const items = O4_DEFAULT_ITEMS;
  const pos = posAt(frame);
  const vy = -(posAt(frame + 0.5) - posAt(frame - 0.5)) * ROW_H;
  const land = Math.max(frame >= STEP_AT[1] ? stepAt(frame, 1).land : stepAt(frame, 0).land, 0);
  const breath = land > 0 ? Math.sin(Math.min(1, land / 0.6) * Math.PI) * 0.06 : 0;
  const intro = ramp(frame, 0, 12, EASE.out);
  const push = 1.04 + 0.03 * ramp(frame, 0, O4_DURATION, EASE.linear);
  return (
    <AbsoluteFill style={{ background: T.dBg2, overflow: 'hidden', fontFamily: FONT }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: PH, transform: `scale(${push.toFixed(4)})`, transformOrigin: '50% 40%' }}>
        {items.map((it, i) => {
          const o = i === 0 ? 1 : clamp01((pos - (i - 1) - 0.2) / 0.5);
          return o > 0 ? <Img key={i} src={staticFile(`tex/o/plate-night-${it.plate}.png`)} style={{ position: 'absolute', left: 0, top: 0, width: W, height: PH, opacity: o }} /> : null;
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 860, bottom: 0, background: `linear-gradient(180deg, rgba(12,12,14,0) 0%, rgba(12,12,14,.9) 26%, ${T.dBg2} 44%)` }} />
      <Cap dark text={caption} from={4} dur={O4_DURATION + 40} size={64} style={{ top: 1120 }} />
      <div style={{ position: 'absolute', left: (W - VIEW_W) / 2, top: VIEW_TOP, width: VIEW_W, height: ROW_H * 3, overflow: 'hidden', opacity: intro,
        WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 26%, #000 74%, transparent 100%)', maskImage: 'linear-gradient(180deg, transparent 0%, #000 26%, #000 74%, transparent 100%)' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: ROW_H, height: ROW_H, boxSizing: 'border-box', borderRadius: 999, background: T.dInk, boxShadow: '0 10px 30px -10px rgba(0,0,0,.6)', transform: `scaleY(${1 + breath})` }} />
        <SpeedBlur vx={0} vy={vy} amount={0.06} max={3}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, transform: `translateY(${(ROW_H - pos * ROW_H).toFixed(2)}px)` }}>
            {items.map((it, i) => {
              const d = Math.abs(i - pos), k2 = Math.min(2, d);
              const o = k2 <= 1 ? lerp(1, 0.55, k2) : lerp(0.55, 0.18, k2 - 1);
              const focus = d < 0.5;
              return (
                <div key={i} style={{ height: ROW_H, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, fontWeight: 600, fontSize: lerp(52, 42, Math.min(1, d / 2)), lineHeight: 1, color: focus ? T.dBg : T.dInk2, opacity: o }}>
                  <span style={{ width: 16, height: 16, borderRadius: 16, background: T.accent, opacity: Math.max(0, 1 - d * 1.6) }} />
                  <span>{it.name}</span>
                  {it.note ? <span style={{ fontSize: 34, fontWeight: 400, color: focus ? T.ink2 : T.dInk2, opacity: Math.max(0, 1 - d * 1.6) }}>{it.note}</span> : null}
                </div>
              );
            })}
          </div>
        </SpeedBlur>
      </div>
    </AbsoluteFill>
  );
};
