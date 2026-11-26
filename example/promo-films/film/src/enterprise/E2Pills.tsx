// Enterprise shot 2 — pill-slot-cycle (demos/typography/pill-slot-cycle/PillSlotCycle.tsx).
// Kept: stem anchored left and never moving while the slot cycles, 21f beat with an 8f swap window, in +120 / out -130px with
// velocity-driven vertical blur and rotateX page-turn, the only overshoot (back 1.4, 14f) reserved for the closing words, then a 26f
// smooth re-centre, full sentence hold ≥45f. Replaced: copy, font and palette (Hestia tokens).
import React, { useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { EASE, mix, ramp, softShadow } from '../fx/Polish';
import { T, FONT } from '../common';

const BEAT = 21, INTRO = 12, SWAP = 8, FIN = 14, CENTER = 26, HOLD = 45;
const STEM_LEFT = 330, STEM_GAP = 30;

export const e2Duration = (n: number) => INTRO + n * BEAT + FIN + HOLD;
export const E2_DURATION = e2Duration(4);

const Pill: React.FC<{ label: string; lift?: number; style?: React.CSSProperties }> = ({ label, lift = 0, style }) => (
  <div style={{
    display: 'inline-flex', alignItems: 'center', gap: 18, padding: '16px 40px 16px 30px', borderRadius: 999, background: T.surface,
    border: `1px solid ${T.line}`, boxShadow: softShadow(6 + lift * 30), fontFamily: FONT, fontWeight: 600, fontSize: 68, color: T.ink, whiteSpace: 'nowrap', ...style,
  }}>
    <span style={{ width: 18, height: 18, borderRadius: 18, background: T.accent, flexShrink: 0 }} />
    {label}
  </div>
);

const VBlur: React.FC<{ id: string; std: number }> = ({ id, std }) => (
  <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
    <filter id={id} x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation={`0 ${std.toFixed(2)}`} /></filter>
  </svg>
);

const inYAt = (bf: number) => mix(120, 0, ramp(bf, 0, SWAP, EASE.snappy));
const outYAt = (bf: number) => mix(0, -130, ramp(bf, 0, SWAP - 1, EASE.exit));
const back = Easing.out(Easing.back(1.4));

export const E2Pills: React.FC<{ stem?: string; pills?: string[]; closing?: string }> = ({
  stem = '一张户型，配好', pills = ['硬装', '软装', '3D 方案', '分享码'], closing = '发给客户。',
}) => {
  const frame = useCurrentFrame();
  const finalRef = useRef<HTMLDivElement>(null);
  const [finalW, setFinalW] = useState(1200);
  useLayoutEffect(() => { if (finalRef.current) setFinalW(finalRef.current.offsetWidth || 1200); }, []);

  const n = pills.length;
  const stemT = ramp(frame, 0, INTRO, EASE.out);
  const cycleEnd = INTRO + n * BEAT;
  const rel = frame - INTRO;
  const idx = Math.max(0, Math.min(Math.floor(rel / BEAT), n - 1));
  const bf = rel - idx * BEAT;
  const isFinale = frame >= cycleEnd;
  const finT = interpolate(frame, [cycleEnd, cycleEnd + FIN], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: back });
  const centerT = ramp(frame, cycleEnd + FIN - 2, CENTER, EASE.smooth);
  const shiftX = centerT * ((1920 - finalW) / 2 - STEM_LEFT);
  const stemStyle: React.CSSProperties = { fontFamily: FONT, fontWeight: 500, fontSize: 100, color: T.ink, letterSpacing: '-0.01em', whiteSpace: 'nowrap' };

  let slot: React.ReactNode = null;
  if (!isFinale && rel >= 0) {
    const inT = ramp(bf, 0, SWAP, EASE.snappy);
    const inBlur = Math.min(14, Math.abs(inYAt(bf + 0.5) - inYAt(bf - 0.5)) * 0.55);
    const outT = ramp(bf, 0, SWAP - 1, EASE.exit);
    const outBlur = Math.min(12, Math.abs(outYAt(bf + 0.5) - outYAt(bf - 0.5)) * 0.45);
    slot = (
      <div style={{ position: 'relative', display: 'inline-block', perspective: 1400 }}>
        <VBlur id="e2-in" std={inBlur} /><VBlur id="e2-out" std={outBlur} />
        <Pill label={pills[idx]} style={{ visibility: 'hidden' }} />
        {idx > 0 && outT < 1 && (
          <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '50% 100%', opacity: 1 - outT, filter: outBlur > 0.3 ? 'url(#e2-out)' : undefined,
            transform: `translateY(${outYAt(bf).toFixed(2)}px) rotateX(${(34 * outT).toFixed(2)}deg) scale(${mix(1, 0.94, outT).toFixed(4)})` }}>
            <Pill label={pills[idx - 1]} lift={outT} />
          </div>
        )}
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '50% 0%', opacity: idx === 0 ? inT : Math.min(1, inT * 1.6), filter: inBlur > 0.3 ? 'url(#e2-in)' : undefined,
          transform: `translateY(${inYAt(bf).toFixed(2)}px) rotateX(${(-38 * (1 - inT)).toFixed(2)}deg) scale(${mix(0.94, 1, inT).toFixed(4)})` }}>
          <Pill label={pills[idx]} lift={1 - inT} />
        </div>
      </div>
    );
  } else if (isFinale) {
    const lastOutT = ramp(frame, cycleEnd, 7, EASE.exit);
    slot = (
      <div style={{ position: 'relative', display: 'inline-block', perspective: 1400 }}>
        <VBlur id="e2-last" std={Math.min(12, lastOutT * 12)} />
        <span style={{ ...stemStyle, display: 'inline-block', marginLeft: -STEM_GAP, color: T.accent, opacity: Math.min(1, finT * 1.4), transform: `translateY(${((1 - finT) * 90).toFixed(2)}px)` }}>{closing}</span>
        {lastOutT < 1 && (
          <div style={{ position: 'absolute', left: 0, top: 8, transformOrigin: '50% 100%', opacity: 1 - lastOutT, filter: 'url(#e2-last)',
            transform: `translateY(${(-130 * lastOutT).toFixed(2)}px) rotateX(${(34 * lastOutT).toFixed(2)}deg)` }}>
            <Pill label={pills[n - 1]} lift={lastOutT} />
          </div>
        )}
      </div>
    );
  }

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1500px 900px at 60% 0%, #f7f5f1 0%, ${T.stage} 62%, #ddd9d0 100%)`, overflow: 'hidden' }}>
      {/* Hidden full sentence, measured once for the final re-centre */}
      <div ref={finalRef} style={{ position: 'absolute', visibility: 'hidden', ...stemStyle }}>{stem}{closing}</div>
      <div style={{ position: 'absolute', left: STEM_LEFT, top: 470, display: 'flex', alignItems: 'center', gap: STEM_GAP, transform: `translateX(${shiftX.toFixed(2)}px)` }}>
        <span style={{ ...stemStyle, opacity: stemT, transform: `translateY(${((1 - stemT) * 24).toFixed(2)}px)` }}>{stem}</span>
        {slot}
      </div>
    </AbsoluteFill>
  );
};
