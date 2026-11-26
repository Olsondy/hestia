// Enterprise shot 3 — cursor-flyover (demos/camera/cursor-flyover/CursorFlyover.tsx).
// Kept: camera as a step table eased by bezier(0.55,0,0.18,1) over 20f with an 8% hop pull-out between stations, 44f per station,
// cursor leaves 2f before the camera on a 16f swift arc, click at leg+22 with press/overshoot, 18f ripple, 24f smooth pull-back to the
// overview, speed blur amount 0.09 capped at 8px. Replaced: the fake dashboard becomes real captures of the lead detail page; each click
// swaps in the page state that the real control produces (3D view → scheme B → 客户与跟进 → 分享与绑定).
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, SpeedBlur, bezier, mix, ramp } from '../fx/Polish';
import { T, Cap, Cursor, clamp01 } from '../common';

export const E3_DURATION = 240;
const WW = 1440, WH = 810; // world = the page in CSS px
const OV = { x: 720, y: 452, s: 1.1 };
const CAMS = [OV, { x: 905, y: 565, s: 2.2 }, { x: 440, y: 385, s: 2.2 }, { x: 400, y: 330, s: 2.2 }, { x: 420, y: 400, s: 2.2 }];
const TARGETS = [{ x: 911, y: 774 }, { x: 150, y: 352 }, { x: 174, y: 241 }, { x: 270, y: 241 }];
const LEG0 = 22, LEG = 44, BACK = 198;
const legStart = (k: number) => LEG0 + k * LEG;
const clickAt = (k: number) => legStart(k) + 22;
const CAM_EASE = bezier(0.55, 0, 0.18, 1);
const ORBIT_N = 48;

const camAt = (f: number) => {
  let { x, y, s } = CAMS[0];
  s *= mix(0.94, 1, ramp(f, 0, 22, EASE.snappy));
  let hop = 0;
  for (let k = 0; k < 4; k++) {
    const u = ramp(f, legStart(k) + 2, 20, CAM_EASE);
    const to = CAMS[k + 1];
    x = mix(x, to.x, u); y = mix(y, to.y, u); s = mix(s, to.s, u);
    if (k > 0 && u > 0 && u < 1) hop = 0.08 * Math.sin(Math.PI * u);
  }
  const b = ramp(f, BACK, 24, EASE.smooth);
  x = mix(x, OV.x, b); y = mix(y, OV.y, b); s = mix(s, OV.s, b);
  s *= (1 - hop) * (1 + 0.01 * ramp(f, 222, 18, EASE.smooth));
  return { x, y, s };
};

const cursorAt = (f: number) => {
  let x = WW / 2 + 60, y = WH / 2 + 60;
  for (let k = 0; k < 4; k++) {
    const u = ramp(f, legStart(k), 16, EASE.swift);
    const to = TARGETS[k];
    const dx = to.x - x, dy = to.y - y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const bow = Math.sin(Math.PI * u) * Math.min(60, len * 0.12);
    const nx = mix(x, to.x, u) + (-dy / len) * bow, ny = mix(y, to.y, u) + (dx / len) * bow;
    x = nx; y = ny;
  }
  return { x, y };
};

const layer: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: WW, height: WH };

export const E3Flyover: React.FC<{ caption?: string }> = ({ caption = '方案、客户、跟进，都在一处。' }) => {
  const frame = useCurrentFrame();
  const cam = camAt(frame);
  const scr = (f: number) => { const c = camAt(f); return { x: 960 - c.x * c.s, y: 540 - c.y * c.s }; };
  const a = scr(frame + 0.5), b = scr(frame - 0.5);
  const cur = cursorAt(frame);
  const cx = 960 + (cur.x - cam.x) * cam.s, cy = 540 + (cur.y - cam.y) * cam.s;
  let press = 0, ripple = -1;
  for (let k = 0; k < 4; k++) {
    const pf = frame - clickAt(k);
    if (pf > -2 && pf < 8) press = Math.max(press, pf < 1 ? ramp(pf, -2, 3, EASE.swift) : 1 - ramp(pf, 1, 6, EASE.overshoot));
    if (pf >= 0 && pf < 18) ripple = pf / 18;
  }
  const intro = ramp(frame, 0, 14, EASE.out);
  // Page state after each click: the response lands within 8f of the press.
  const on = (k: number) => clamp01((frame - clickAt(k) - 2) / 3);
  const orbitIdx = Math.max(0, Math.min(ORBIT_N - 1, Math.round(frame - clickAt(0) - 4)));
  const cursorOut = 1 - ramp(frame, BACK + 4, 12, EASE.linear);

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1500px 900px at 60% 0%, #f7f5f1 0%, ${T.stage} 62%, #ddd9d0 100%)`, overflow: 'hidden' }}>
      <SpeedBlur vx={a.x - b.x} vy={a.y - b.y} amount={0.09} max={8}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: WW, height: WH, transformOrigin: '0 0', opacity: intro,
          transform: `translate(${(960 - cam.x * cam.s).toFixed(2)}px, ${(540 - cam.y * cam.s).toFixed(2)}px) scale(${cam.s.toFixed(5)})` }}>
          <div style={{ ...layer, borderRadius: 14, overflow: 'hidden', boxShadow: '0 22px 60px rgba(40,30,20,.16), 0 1px 3px rgba(40,30,20,.12)' }}>
            <Img src={staticFile('tex/e/lead-image.png')} style={layer} />
            {on(0) > 0 && on(1) < 1 ? <Img src={staticFile(`tex/e/orbit/${String(orbitIdx).padStart(2, '0')}.jpg`)} style={{ ...layer, opacity: on(0) }} /> : null}
            {on(1) > 0 && on(2) < 1 ? <Img src={staticFile('tex/e/lead-3d-b.png')} style={{ ...layer, opacity: on(1) }} /> : null}
            {on(2) > 0 && on(3) < 1 ? <Img src={staticFile('tex/e/lead-customer.png')} style={{ ...layer, opacity: on(2) }} /> : null}
            {on(3) > 0 ? <Img src={staticFile('tex/e/lead-share.png')} style={{ ...layer, opacity: on(3) }} /> : null}
          </div>
        </div>
      </SpeedBlur>
      {ripple >= 0 && (
        <div style={{ position: 'absolute', left: cx - 40, top: cy - 40, width: 80, height: 80, borderRadius: 40,
          border: `3px solid rgba(154,91,63,${(1 - ripple) * 0.9})`, background: `rgba(154,91,63,${(1 - ripple) * 0.12})`, transform: `scale(${(0.3 + EASE.out(ripple) * 1.2).toFixed(3)})` }} />
      )}
      <Cursor x={cx} y={cy} press={press} opacity={intro * cursorOut} />
      <Cap text={caption} from={BACK + 6} dur={E3_DURATION - BACK - 6 + 20} size={56} style={{ top: 948 }} />
    </AbsoluteFill>
  );
};
