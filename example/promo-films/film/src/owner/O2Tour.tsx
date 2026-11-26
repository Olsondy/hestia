// Owner shot 2 — room tour. The picture is a frame-by-frame capture of the real viewer (capture/tour.mjs): tap a room label, the product's
// own camera eases to the room, tap 入户查看, the camera walks in to eye level, a finger looks around, the rail slides to another room.
// Nothing is re-animated: every camera move is the product's. Added on top: the touch indicator at the captured tap positions
// (cursor-flyover grammar: indicator arrives before the press, response within a few frames). The sheet is dragged down to its
// minimum before recording, so the 3D fills the phone screen.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, mix, ramp } from '../fx/Polish';
import { T, clamp01 } from '../common';
import { Finger, K, Note } from './O1Open';

export const O2T_DURATION = 292;
export const LEAD = 14; // frames held on the first captured frame before the footage runs
const W = 1080, H = 1920, N = 262;
// Footage-frame marks from tex/o/tour/marks.json (page CSS px).
export const TAPS = [{ f: 8, x: 155.46, y: 329.36 }, { f: 38, x: 333, y: 469.42 }, { f: 158, x: 299, y: 531 }];
const DRAGS = [{ f: 72, n: 60, x0: 180, y0: 300, x1: 222, y1: 302 }, { f: 144, n: 10, x0: 318, y0: 531, x1: 236, y1: 531 }, { f: 192, n: 54, x0: 230, y0: 300, x1: 190, y1: 302 }];
const smooth = (k: number) => k * k * (3 - 2 * k);
const OX = 540, OY = 380; // zoom origin in frame px: upper part of the 3D stage, so the page header stays in view

export const O2Tour: React.FC<{ caption?: string; caption2?: string }> = ({ caption = '点一下房间，走进去看。', caption2 = '换个房间，再转一圈。' }) => {
  const frame = useCurrentFrame();
  const t = frame - LEAD; // footage time
  const idx = Math.max(0, Math.min(N - 1, Math.round(t)));
  const s = 1; // the sheet is minimised in the capture, so the 3D already fills the frame
  const scr = (x: number, y: number) => ({ x: OX + (x * K - OX) * s, y: OY + (y * K - OY) * s });
  let fx = 0, fy = 0, fo = 0, press = 0;
  for (const tap of TAPS) {
    const d = t - (tap.f - 1); // the press sits one frame before the first frame that shows the response
    if (d > -12 && d < 10) {
      const arrive = ramp(d, -12, 10, EASE.out);
      const p = scr(tap.x + 26 * (1 - arrive), tap.y + 34 * (1 - arrive));
      fx = p.x; fy = p.y; fo = ramp(d, -12, 6, EASE.out) * (1 - ramp(d, 3, 7, EASE.exit)); press = ramp(d, -3, 3, EASE.swift) * (1 - ramp(d, 1, 5, EASE.out));
    }
  }
  for (const g of DRAGS) {
    const d = t - g.f;
    if (d > -8 && d < g.n + 8) {
      const k = smooth(clamp01((d + 1) / g.n));
      const p = scr(mix(g.x0, g.x1, k), mix(g.y0, g.y1, k));
      fx = p.x; fy = p.y; fo = ramp(d, -8, 6, EASE.out) * (1 - ramp(d, g.n, 8, EASE.exit)); press = ramp(d, -4, 4, EASE.out);
    }
  }
  return (
    <AbsoluteFill style={{ background: T.dBg2, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: `${OX}px ${OY}px`, transform: `scale(${s.toFixed(4)})` }}>
        <Img src={staticFile(`tex/o/tour/${String(idx).padStart(3, '0')}.jpg`)} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }} />
      </div>
      <Finger x={fx} y={fy} opacity={fo} press={press} />
      <Note text={caption} from={LEAD + 4} dur={150} />
      <Note text={caption2} from={LEAD + 164} dur={O2T_DURATION - LEAD - 164 + 20} />
    </AbsoluteFill>
  );
};
