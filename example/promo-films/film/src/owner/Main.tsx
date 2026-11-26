// Owner film (1080×1920, 30fps, 900f). O_SHOTS is the single timing source; SFX and the workbench manifest derive from it.
// Cuts sit on the beat grid of the music (104.98 BPM → 17.146f per beat, first beat trimmed to frame 0).
import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { Fonts, T } from '../common';
import { AudioLayer, beatF, cue, shots, type Sfx, type Vo } from '../timeline';
import { O1Open } from './O1Open';
import { LEAD, O2Tour, TAPS } from './O2Tour';
import { O2Sweep } from './O2Sweep';
import { O4Picker } from './O4Picker';
import { O6Strip } from './O6Strip';
import { VO_LINES, VO_TIMING } from './voTiming';

export const O_BEAT = 17.146;
const b = (n: number) => beatF(O_BEAT, n);
export const O_TOTAL = 900;
export const O_SHOTS = shots([
  ['open', 'S1 开场 · 手指转动 3D', b(8), O1Open],
  ['tour', 'S2 入户 room tour', b(25), O2Tour],
  ['sweep', 'S3 日景夜景 · 晨昏线', b(34), O2Sweep],
  ['picker', 'S4 三套方案 · 选择器', b(43), O4Picker],
  ['outro', 'S5 确认并收尾', O_TOTAL, O6Strip],
]);
const at = (id: string) => O_SHOTS.find((s) => s.id === id)!.from;
const tourAt = (footage: number) => at('tour') + LEAD + footage;

export const O_SFX: Sfx[] = [
  cue('whoosh', at('open') + 30, 0.22, 'S1 finger turns the home'),
  cue('tap', tourAt(TAPS[0].f - 1), 6, 'S2 tap the room label'),
  cue('tap', tourAt(TAPS[1].f - 1), 6, 'S2 tap 入户查看'),
  cue('whooshLong', tourAt(TAPS[1].f + 8), 0.24, 'S2 camera walks in'),
  cue('tap', tourAt(TAPS[2].f - 1), 6, 'S2 tap the next room'),
  cue('whoosh', tourAt(TAPS[2].f + 6), 0.3, 'S2 camera moves to the next room'),
  cue('switch', at('sweep') + 8, 0.6, 'S3 day/night control pressed'),
  cue('whooshLong', at('sweep') + 40, 0.28, 'S3 terminator sweeps'),
  cue('flip', at('picker') + 26 + 14, 1.8, 'S4 snap to B'),
  cue('flip', at('picker') + 70 + 14, 1.8, 'S4 snap to C'),
  cue('tap', at('outro') + 34, 6, 'S5 press 确认方案 A'),
  cue('whooshLong', at('outro') + 34 + 26, 0.24, 'S5 interface evaporates'),
  cue('ting', at('outro') + 34 + 62, 0.7, 'S5 wordmark'),
];
// Music options (all Mixkit Stock Music Free License). None has a drum grid the cuts must follow; the cuts keep the earlier grid.
// Volumes bring each track to about −20 LUFS before ducking.
export const O_MUSIC = {
  piano: { src: 'audio/bgm-owner-piano.mp3', volume: 0.5, trimBefore: 0 },   // "Piano Reflections", Ahjay Stelino
  guitar: { src: 'audio/bgm-owner-guitar.mp3', volume: 0.5, trimBefore: 0 }, // "Walking in the Park", Diego Nava
};
export type OwnerMusic = keyof typeof O_MUSIC;
/** Without a voice-over the music carries the film alone: +4 dB, so the mix sits near −16 LUFS like the voice-over cut. */
const MUSIC_ALONE = 1.6;
export const O_BGM = O_MUSIC.piano; // without voice-over; the voice-over cut uses guitar (props-vo.json), chosen by the user

// Voice-over (Fish Audio TTS via tts.py; script in voiceover-owner.md). Timing is measured from the clips by tts.py: line 1 is split at
// its full stop so that 再去卧室 lands on the tap that moves to the bedroom; the last line ends before the music fades out.
const voFor = (key: string): Vo[] => (VO_TIMING[key] ?? []).map(([from, line, trimBefore, trimAfter, frames]) => ({
  from, frames, src: `audio/vo/${key}/owner-${line}.mp3`, trimBefore: trimBefore ?? undefined, trimAfter: trimAfter ?? undefined, note: VO_LINES[line],
}));

/** `voice`: false, or a voice key from voTiming.ts (true = 'a'). `music`: which track plays when `bgm` is on. */
export const OwnerMain: React.FC<{ bgm?: boolean; voice?: boolean | string; music?: OwnerMusic }> = ({ bgm = true, voice = false, music = 'piano' }) => (
  <AbsoluteFill style={{ background: T.dBg }}>
    <Fonts />
    {O_SHOTS.map((s) => (
      <Sequence key={s.id} from={s.from} durationInFrames={s.duration} name={s.label}><s.component /></Sequence>
    ))}
    <AudioLayer sfx={O_SFX} bgm={bgm ? (voice ? O_MUSIC[music] : { ...O_MUSIC[music], volume: O_MUSIC[music].volume * MUSIC_ALONE }) : null} total={O_TOTAL} vo={voice ? voFor(voice === true ? 'a' : voice) : []} />
  </AbsoluteFill>
);
