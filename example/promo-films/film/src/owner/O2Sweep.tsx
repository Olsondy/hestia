// Owner shot 2 — theme-switch-moves · theme-sweep-toggle (demos/interaction/theme-switch-moves/ThemeSweepToggle.tsx), re-laid for 1080×1920.
// Kept: close-up on the toggle (zoom 2.0 + 4% pre-push), press at f8, boundary starts at f14 right at the control and sweeps for 64f on
// bezier(0.3,0,0.35,1) with a 15° slant and over-scan, camera pulls to the full view by f40 (before the terminator crosses the middle, so
// day and night share the frame), terminator = white-hot core + warm dusk band on the day side + cool glow on the night side that widen
// with speed, lights settle after the sweep, no full-screen flash. Both layers are real captures of the same page at the same camera —
// 日景 and 夜景 of the product's own toggle. Changed: the terminator travels top → bottom because the control sits at the top of a tall frame.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, bezier, mix, ramp, velocity } from '../fx/Polish';
import { T } from '../common';
import { Note } from './O1Open';

export const O2_DURATION = 140;
const W = 1080, H = 1920;
const CLICK = 8, SWEEP0 = 14, SWEEP1 = 78, CAM0 = 10, CAM1 = 40, LIGHTS = 76;
const TOG = { x: 523, y: 192 }; // centre of the 日景/夜景 control in frame px
const T15 = Math.tan((15 * Math.PI) / 180);
const SWEEP_EASE = bezier(0.3, 0, 0.35, 1);
const pAt = (f: number) => mix(40, 2360, ramp(f, SWEEP0, SWEEP1 - SWEEP0, SWEEP_EASE)); // y of the terminator at x = W/2

export const Scrim: React.FC<{ opacity?: number; top?: number }> = ({ opacity = 1, top = 1180 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0, opacity, background: `linear-gradient(180deg, rgba(12,12,14,0) 0%, ${T.dBg2} 15%, ${T.dBg2} 100%)` }} />
);

export const O2Sweep: React.FC<{ caption?: string }> = ({ caption = '白天，晚上，都看一眼。' }) => {
  const frame = useCurrentFrame();
  const camT = ramp(frame, CAM0, CAM1 - CAM0, EASE.smooth);
  const pre = ramp(frame, 0, CAM0, EASE.linear);
  const hold = ramp(frame, CAM1, O2_DURATION - CAM1, EASE.swift);
  const z = mix(2.0 + 0.04 * pre, 1.0, camT) + 0.02 * hold;
  const cx = mix(TOG.x + 10, W / 2, camT), cy = mix(TOG.y + 330, H / 2, camT);
  const cam: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0', transform: `translate(${(W / 2 - cx * z).toFixed(2)}px, ${(H / 2 - cy * z).toFixed(2)}px) scale(${z.toFixed(4)})` };

  const p = pAt(frame);
  const v = Math.abs(velocity(pAt, frame));
  const streak = Math.min(1, v / 110);
  const sweeping = frame >= SWEEP0 && frame < SWEEP1, night = frame >= SWEEP0, dayGone = frame >= SWEEP1;
  const yl = p - (W / 2 + 400) * T15, yr = p + (W / 2 + 400) * T15; // terminator at x = -400 and x = W + 400
  const nightClip = `polygon(-400px -600px, ${W + 400}px -600px, ${W + 400}px ${yr}px, -400px ${yl}px)`;
  const edgeO = ramp(frame, SWEEP0, 3, EASE.linear) * (1 - ramp(frame, SWEEP1 - 8, 8, EASE.linear));
  const lights = ramp(frame, LIGHTS, 20, EASE.linear);
  const duskW = 70 + 170 * streak, coolW = 60 + 140 * streak;
  const band: React.CSSProperties = { position: 'absolute', left: W / 2 - 1300, width: 2600, transformOrigin: '50% 0%' };

  const ptrT = ramp(frame, 0, CLICK, EASE.out);
  const away = ramp(frame, CLICK + 6, 16, EASE.swift);
  const px = mix(TOG.x + 120, TOG.x + 6, ptrT) + 70 * away, py = mix(TOG.y + 150, TOG.y + 4, ptrT) + 90 * away;
  const press = frame < CLICK - 1 ? 1 : mix(0.8, 1, ramp(frame, CLICK + 1, 6, EASE.out));
  const ptrO = 1 - ramp(frame, 22, 10, EASE.exit);

  return (
    <AbsoluteFill style={{ background: T.dBg2, overflow: 'hidden' }}>
      <div style={cam}>
        {!dayGone && <Img src={staticFile('tex/o/day.png')} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }} />}
        {night && (
          <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, clipPath: dayGone ? undefined : nightClip }}>
            <Img src={staticFile('tex/o/night.png')} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, filter: `brightness(${(0.9 + 0.1 * lights).toFixed(3)})` }} />
          </div>
        )}
        {sweeping && (
          <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, pointerEvents: 'none', opacity: edgeO }}>
            <div style={{ ...band, top: p, height: duskW, transform: 'rotate(15deg)', background: `linear-gradient(0deg, rgba(255,150,70,0) 0%, rgba(255,150,70,${(0.06 + 0.08 * streak).toFixed(3)}) 60%, rgba(255,128,56,${(0.22 + 0.12 * streak).toFixed(3)}) 94%, rgba(60,30,30,.22) 100%)` }} />
            <div style={{ ...band, top: p - coolW, height: coolW, transformOrigin: '50% 100%', transform: 'rotate(15deg)', background: `linear-gradient(0deg, rgba(150,180,255,${(0.26 + 0.1 * streak).toFixed(3)}) 0%, rgba(90,120,255,.1) 30%, rgba(90,120,255,0) 100%)` }} />
            <div style={{ ...band, top: p - 1.5, height: 3, transformOrigin: '50% 50%', transform: 'rotate(15deg)', background: '#fffaf0', boxShadow: '0 0 8px 1px rgba(255,236,210,.9), 0 0 26px 4px rgba(255,170,90,.5)' }} />
          </div>
        )}
        {ptrO > 0.01 && (
          <div style={{ position: 'absolute', left: px - 32, top: py - 32, width: 64, height: 64, borderRadius: 64, background: 'rgba(22,21,20,.28)', border: '3px solid rgba(255,255,255,.92)', boxShadow: '0 6px 18px rgba(0,0,0,.3)', opacity: ptrO, transform: `scale(${press.toFixed(3)})` }} />
        )}
      </div>
      <Note text={caption} from={CAM1 - 6} dur={O2_DURATION - CAM1 + 6 + 20} top={300} />
    </AbsoluteFill>
  );
};
