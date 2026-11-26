// Timeline helpers shared by both films: shot table builder, SFX cue type and the audio layer.
import React from 'react';
import { Audio, Sequence, interpolate, staticFile } from 'remotion';

export type Shot = { id: string; label: string; from: number; duration: number; component: React.FC<any> };
/** Cuts are given as absolute frames (beat-locked); each shot runs from the previous cut to its own. */
export const shots = (list: [string, string, number, React.FC<any>][]): Shot[] => {
  let from = 0;
  return list.map(([id, label, cut, component]) => { const s = { id, label, from, duration: cut - from, component }; from = cut; return s; });
};
export const beatF = (beat: number, n: number) => Math.round(n * beat);

export type Sfx = { from: number; src: string; volume: number; duration: number; note: string };
// Freesound CC0 clips (public/audio/sfx/audio-manifest.json). `peak` = frames from file start to the audible hit.
export const CLIP = {
  whooshLong: { src: 'audio/sfx/fs-701104.mp3', peak: 15, len: 70 },
  whoosh: { src: 'audio/sfx/fs-427823.mp3', peak: 6, len: 24 },
  click: { src: 'audio/sfx/fs-534103.mp3', peak: 1, len: 10 },
  shutter: { src: 'audio/sfx/fs-231286.mp3', peak: 4, len: 8 },
  scribble: { src: 'audio/sfx/fs-257518.mp3', peak: 0, len: 38 },
  switch: { src: 'audio/sfx/fs-788643.mp3', peak: 3, len: 7 },
  flip: { src: 'audio/sfx/fs-828802.mp3', peak: 11, len: 18 },
  tap: { src: 'audio/sfx/fs-478284.mp3', peak: 0, len: 6 },
  ting: { src: 'audio/sfx/fs-170237.mp3', peak: 0, len: 62 },
} as const;
/** A cue whose audible hit lands on `hit` (absolute frame). */
export const cue = (clip: keyof typeof CLIP, hit: number, volume: number, note: string): Sfx => {
  const c = CLIP[clip];
  return { from: Math.max(0, hit - c.peak), src: c.src, volume, duration: c.len, note };
};

/** One voice-over clip: `from` absolute frame; optional trims (frames) cut one take into phrases. */
export type Vo = { from: number; src: string; frames: number; trimBefore?: number; trimAfter?: number; note: string };
/** BGM gain while someone speaks: −8 dB, 6f down before the phrase, 10f back up after it. */
const DUCK = 0.4;
const duckAt = (f: number, vo: Vo[]) => vo.reduce((g, v) => {
  const end = v.from + v.frames;
  const k = interpolate(f, [v.from - 6, v.from, end, end + 10], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return Math.min(g, 1 - (1 - DUCK) * k);
}, 1);

export const AudioLayer: React.FC<{ sfx: Sfx[]; bgm: { src: string; volume: number; trimBefore: number } | null; total: number; vo?: Vo[] }> = ({ sfx, bgm, total, vo = [] }) => (
  <>
    {sfx.map((s, i) => (
      <Sequence key={i} from={s.from} durationInFrames={s.duration} name={s.note}><Audio src={staticFile(s.src)} volume={s.volume} /></Sequence>
    ))}
    {vo.map((v, i) => (
      <Sequence key={`vo${i}`} from={v.from} durationInFrames={v.frames} name={`VO ${v.note}`}>
        <Audio src={staticFile(v.src)} trimBefore={v.trimBefore} trimAfter={v.trimAfter} />
      </Sequence>
    ))}
    {bgm ? (
      <Audio src={staticFile(bgm.src)} trimBefore={bgm.trimBefore}
        volume={(f) => bgm.volume * duckAt(f, vo) * interpolate(f, [0, 12, total - 45, total - 2], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    ) : null}
  </>
);
