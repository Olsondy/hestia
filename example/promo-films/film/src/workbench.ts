// Workbench manifest — how each film decomposes into editable clips. Every table is imported from the film's Main.tsx,
// so there is no second copy of the timing. Copy is exposed as props; motion timing is deliberately not.
import { TARGET } from './workbench.target';
import { T } from './common';
import { EnterpriseMain, E_BGM, E_SFX, E_SHOTS, E_TOTAL } from './enterprise/Main';
import { OwnerMain, O_BGM, O_SFX, O_SHOTS, O_TOTAL } from './owner/Main';
import type { Sfx, Shot } from './timeline';

type Field = { type: string; key: string; label: string; default: unknown };
const text = (key: string, label: string, def: string): Field => ({ type: 'text', key, label, default: def });

const COPY: Record<string, Field[]> = {
  today: [text('caption', '字幕', '客户一确认，线索就到了。')],
  pills: [text('stem', '句干', '一张户型，配好'), text('closing', '收束词', '发给客户。')],
  flyover: [text('caption', '字幕', '方案、客户、跟进，都在一处。')],
  freeze: [text('note', '批注', '该回这通电话了'), text('sign', '署名', '演示方案顾问 · 跟进')],
  brand: [text('tagline', '副标', '硬装 · 软装 · 3D 方案')],
  open: [text('eyebrow', '眉题', '你家的新样子'), text('lead', '标题前半', '先看，'), text('close', '标题后半', '再定。')],
  tour: [text('caption', '字幕一', '点一下房间，走进去看。'), text('caption2', '字幕二', '换个房间，再转一圈。')],
  sweep: [text('caption', '字幕', '白天，晚上，都看一眼。')],
  picker: [text('caption', '字幕', '同一个家，三套方案。')],
  outro: [text('cta', '按钮文案', '输入企业给你的分享码')],
};

const build = (name: string, width: number, height: number, total: number, background: string, list: Shot[], sfx: Sfx[], bgm: { src: string; volume: number }, original: unknown) => ({
  name, fps: 30, width, height, total, background,
  shots: list.map((s) => {
    const schema = COPY[s.id] ?? [];
    return { id: s.id, label: s.label, from: s.from, duration: s.duration, component: s.component, props: Object.fromEntries(schema.map((f) => [f.key, f.default])), schema };
  }),
  transitions: [], captions: [], overlays: [],
  sfx: sfx.map((s) => ({ from: s.from, duration: s.duration, src: s.src, volume: s.volume })),
  bgm: [{ from: 0, duration: total, src: bgm.src, volume: bgm.volume }],
  original,
});

export const WORKBENCH = TARGET === 'owner'
  ? build('Hestia · 业主版', 1080, 1920, O_TOTAL, T.dBg, O_SHOTS, O_SFX, O_BGM, OwnerMain)
  : build('Hestia · 企业版', 1920, 1080, E_TOTAL, T.stage, E_SHOTS, E_SFX, E_BGM, EnterpriseMain);
