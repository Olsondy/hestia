// Owner shot 6 — ui-strip-away-outro (demos/outro/ui-strip-away-outro/UiStripAwayOutro.tsx), 1080×1920.
// Kept: a terminal action triggers it (the real "确认方案 A" button), press spring (damping 12, stiffness 220), layers evaporate from the
// outside in, one every 4f, each 14f on ease-in quad with its own outward drift and 0→7px blur; each layer is a complete UI block;
// the button is the last survivor, stays on top, migrates to the centre over 18f with a growing halo, fades at +52, the wordmark takes
// over at +62 on a spring (damping 14, stiffness 90) and holds ≥1s; the pointer leaves within 10f of the click.
// Changed: the page is already dark, so the "blackout" is subtle; the button is nearly frame-wide, so it lifts to the centre without the
// card's ×1.5 enlargement. The layers are slices of the real confirm page capture.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { EASE, mix, ramp } from '../fx/Polish';
import { T, FONT } from '../common';

export const O6_DURATION = 160;
const W = 1080, H = 1920;
const CLICK = 34, STRIP_DUR = 14, BTN_MOVE = CLICK + 24, BTN_FADE = CLICK + 52, LOGO_IN = CLICK + 62;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
// Complete UI blocks of the confirm page (frame px), outermost first.
const LAYERS = [
  { y: 0, h: 760, at: CLICK + 4, dx: 0, dy: -140 },     // 硬装清单
  { y: 780, h: 130, at: CLICK + 8, dx: -90, dy: -20 },   // 给企业留言
  { y: 910, h: 300, at: CLICK + 12, dx: 80, dy: 30 },    // 留言内容
  { y: 1210, h: 500, at: CLICK + 16, dx: -70, dy: 60 },  // 请企业联系我
];
const BTN = { x: 55, y: 1740, w: 972, h: 137 }; // exact pill bounds of 确认方案 A in the capture
const BTN_TO_Y = 900;

const Slice: React.FC<{ y: number; h: number; x?: number; w?: number; style?: React.CSSProperties }> = ({ y, h, x = 0, w = W, style }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden', ...style }}>
    <Img src={staticFile('tex/o/confirm.png')} style={{ position: 'absolute', left: -x, top: -y, width: W, height: H, maxWidth: 'none' }} />
  </div>
);

export const O6Strip: React.FC<{ cta?: string }> = ({ cta = '输入企业给你的分享码' }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const strip = (start: number, dx: number, dy: number): React.CSSProperties => {
    const p = interpolate(frame, [start, start + STRIP_DUR], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
    return { opacity: 1 - p, transform: `translate(${dx * p}px, ${dy * p}px)`, filter: p > 0.001 ? `blur(${(p * 7).toFixed(2)}px)` : undefined };
  };
  const bgDark = interpolate(frame, [CLICK + 20, CLICK + 20 + STRIP_DUR + 6], [0, 1], clamp);
  const press = spring({ frame: frame - CLICK, fps, config: { damping: 12, stiffness: 220 } });
  const pressScale = frame < CLICK ? 1 : 1 - 0.06 * Math.sin(Math.min(1, press) * Math.PI);
  const move = interpolate(frame, [BTN_MOVE, BTN_MOVE + 18], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const btnOp = 1 - ramp(frame, BTN_FADE, 12, EASE.exit);
  const btnRelease = ramp(frame, BTN_FADE, 12, EASE.out);
  const btnY = mix(BTN.y, BTN_TO_Y - BTN.h / 2, move);
  const logoP = spring({ frame: frame - LOGO_IN, fps, config: { damping: 14, stiffness: 90 } });
  const ctaP = ramp(frame, LOGO_IN + 10, 16, EASE.out);
  const tp = interpolate(frame, [4, CLICK - 2], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const fx = mix(820, 600, tp), fy = mix(1380, BTN.y + BTN.h / 2 + 6, tp);
  const fOp = ramp(frame, 2, 8, EASE.out) * (1 - ramp(frame, CLICK + 6, 10, EASE.out));
  const fPress = frame >= CLICK - 1 && frame < CLICK + 3 ? 0.84 : 1;

  return (
    <AbsoluteFill style={{ background: T.dBg2, overflow: 'hidden', fontFamily: FONT }}>
      <AbsoluteFill style={{ background: '#0e0e10', opacity: 1 - bgDark }} />
      {LAYERS.map((l, i) => <Slice key={i} y={l.y} h={l.h} style={strip(l.at, l.dx, l.dy)} />)}
      <div style={{ position: 'absolute', left: 0, top: btnY, width: W, height: BTN.h, zIndex: 30, opacity: btnOp, transform: `scale(${(pressScale * (1 - 0.2 * move + 0.05 * btnRelease)).toFixed(4)})` }}>
        <div style={{ position: 'absolute', left: -100, right: -100, top: -160, height: BTN.h + 320, borderRadius: '50%', opacity: move * bgDark,
          background: 'radial-gradient(ellipse at center, rgba(241,240,236,.22) 0%, rgba(241,240,236,.07) 40%, rgba(241,240,236,0) 70%)' }} />
        <div style={{ position: 'absolute', left: BTN.x, top: 0, width: BTN.w, height: BTN.h, overflow: 'hidden', borderRadius: BTN.h / 2 }}>
          <Img src={staticFile('tex/o/confirm.png')} style={{ position: 'absolute', left: -BTN.x, top: -BTN.y, width: W, height: H, maxWidth: 'none' }} />
        </div>
      </div>
      {frame >= LOGO_IN && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 760, textAlign: 'center', fontSize: 210, fontWeight: 600, color: T.dInk, lineHeight: 1, opacity: Math.min(1, logoP * 1.4),
          transform: `scale(${(0.86 + 0.14 * logoP).toFixed(4)})`, filter: logoP < 0.995 ? `blur(${((1 - logoP) * 9).toFixed(2)}px)` : undefined }}>Hestia</div>
      )}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1060, display: 'flex', justifyContent: 'center', opacity: ctaP, transform: `translateY(${((1 - ctaP) * 20).toFixed(2)}px)` }}>
        <div style={{ height: 104, padding: '0 56px', borderRadius: 52, border: `2px solid ${T.dLine}`, background: T.dSurface, color: T.dInk, fontSize: 44, fontWeight: 500, display: 'flex', alignItems: 'center' }}>{cta}</div>
      </div>
      <div style={{ position: 'absolute', left: fx - 32, top: fy - 32, width: 64, height: 64, borderRadius: 64, zIndex: 40, background: 'rgba(22,21,20,.3)', border: '3px solid rgba(255,255,255,.92)', boxShadow: '0 6px 18px rgba(0,0,0,.4)', opacity: fOp, transform: `scale(${fPress})` }} />
    </AbsoluteFill>
  );
};
