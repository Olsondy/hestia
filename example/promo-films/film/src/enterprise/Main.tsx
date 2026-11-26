// Enterprise film (1920×1080, 30fps, 900f). E_SHOTS is the single timing source; SFX and the workbench manifest derive from it.
// Cuts sit on the beat grid of the music (122.02 BPM → 14.752f per beat, first beat trimmed to frame 0).
import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { Fonts, T } from '../common';
import { AudioLayer, beatF, cue, shots, type Sfx } from '../timeline';
import { E1Crane } from './E1Crane';
import { E2Pills } from './E2Pills';
import { E3Flyover } from './E3Flyover';
import { E4Freeze } from './E4Freeze';
import { E5Wordmark } from './E5Wordmark';

export const E_BEAT = 14.752;
const b = (n: number) => beatF(E_BEAT, n);
export const E_TOTAL = 900;
export const E_SHOTS = shots([
  ['today', 'S1 今日 · 升降臂拉升', b(12), E1Crane],
  ['pills', 'S2 整体方案 · 词槽轮换', b(23), E2Pills],
  ['flyover', 'S3 线索详情 · 光标巡览', b(40), E3Flyover],
  ['freeze', 'S4 客户确认回流 · 定格圈注', b(51), E4Freeze],
  ['brand', 'S5 品牌收尾', E_TOTAL, E5Wordmark],
]);
const at = (id: string) => E_SHOTS.find((s) => s.id === id)!.from;

export const E_SFX: Sfx[] = [
  cue('whooshLong', at('today') + 44, 0.5, 'S1 crane lift-off (peak speed ≈ f43)'),
  cue('ting', at('today') + 134, 0.4, 'S1 badge pulse'),
  ...[0, 1, 2, 3].map((k) => cue('flip', at('pills') + 12 + k * 21 + 4, 1.8, `S2 slot swap ${k + 1}`)),
  cue('whoosh', at('pills') + 12 + 4 * 21 + 5, 0.3, 'S2 closing words land'),
  ...[0, 1, 2, 3].map((k) => cue('click', at('flyover') + 44 + k * 44, 0.5, `S3 click ${k + 1}`)),
  cue('whoosh', at('flyover') + 208, 0.22, 'S3 pull back to overview'),
  cue('shutter', at('freeze') + 48, 0.3, 'S4 freeze (clip hit measured 3f early in the render)'),
  cue('scribble', at('freeze') + 54 - 24, 2.2, 'S4 marker circle (loud part of the clip sits ~1s in)'),
  cue('whoosh', at('freeze') + 120, 0.2, 'S4 thaw'),
  cue('ting', at('brand') + 54, 0.5, 'S5 strokes close'),
];
export const E_BGM = { src: 'audio/bgm-enterprise.mp3', volume: 0.3, trimBefore: 2 };

export const EnterpriseMain: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
  <AbsoluteFill style={{ background: T.stage }}>
    <Fonts />
    {E_SHOTS.map((s) => (
      <Sequence key={s.id} from={s.from} durationInFrames={s.duration} name={s.label}><s.component /></Sequence>
    ))}
    <AudioLayer sfx={E_SFX} bgm={bgm ? E_BGM : null} total={E_TOTAL} />
  </AbsoluteFill>
);
