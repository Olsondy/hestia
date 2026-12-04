import { createHash } from 'node:crypto';
import polygonClipping, { type Polygon } from 'polygon-clipping';
import { effectiveLevels, levelOf, type Level, type PointXZ, type Stair } from '../../contracts/src/building';
import type { Finish, FloorFinish, WallFinish } from '../../contracts/src/finishes';

// 饰面约定 (ADR-0026): every way a space is made (DXF conversion, assisted import, the demo villa) gets its finishes from
// this one function, so whatever the plan shows, the Agent can tile. A floor per room, every room-facing wall face,
// treads and risers per stair; ceilings, cabinets and countertops are outside the convention. Pure and deterministic:
// ids follow from room / wall / stair ids, so they stay stable while the plan does.

/** Raise it when the rules change; spaces made with an older version are topped up (add only). */
export const FINISH_CONVENTION_VERSION = 1;

/** Room types by name, first match wins; anything else gets its floor and all its walls. Platform-maintained (ADR-0026). */
export const ROOM_RULES: { match: RegExp; floor: boolean; walls: boolean; outdoor?: boolean }[] = [
  { match: /挑空|中空/, floor: false, walls: false },
  { match: /设备平台|空调位/, floor: false, walls: false },
  { match: /庭院|院子|花园|露台|天台/, floor: true, walls: false, outdoor: true },
];
export const roomRule = (name: string | undefined): { floor: boolean; walls: boolean; outdoor?: boolean } => ROOM_RULES.find(rule => name && rule.match.test(name)) ?? { floor: true, walls: true };

type Room = { id: string; levelId?: string; name?: string; outline: PointXZ[] };
type Wall = { id: string; levelId?: string; a: PointXZ; b: PointXZ; thickness: number; height: number; openings: { offset: number; width: number; sill: number; head: number }[] };
export type ConventionFacts = { levels?: Level[]; rooms: Room[]; walls: Wall[]; stairs?: Stair[]; finishes?: Finish[] };

/** Faces shorter than this along the wall, or with less stone area than MIN_FACE_AREA once openings are cut, are skipped. */
const MIN_FACE = .3, MIN_FACE_AREA = .3, SAMPLE = .1;
const ring = (points: PointXZ[]) => points.map(p => [p.x, p.z] as [number, number]);
const area = (polygon: Polygon) => polygon.reduce((sum, r, i) => { let s = 0; for (let k = 0; k < r.length; k++) { const [x1, z1] = r[k], [x2, z2] = r[(k + 1) % r.length]; s += x1 * z2 - x2 * z1; } return sum + (i ? -1 : 1) * Math.abs(s) / 2; }, 0);
function inside(p: PointXZ, outline: PointXZ[]) {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}
const short = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 10);
/** Walls by where they stand seen from the room; the top of the plan (−z) is north. */
const compass = (inward: { x: number; z: number }) => Math.abs(inward.z) >= Math.abs(inward.x) ? (inward.z > 0 ? '北' : '南') : (inward.x > 0 ? '西' : '东');

/** 「一层」「一层老人房」「一层房间 2」: storey name, then the room's name (unnamed rooms numbered per storey). */
export function roomLabels(facts: Pick<ConventionFacts, 'levels' | 'rooms'>) {
  const levels = effectiveLevels(facts), named = new Map((facts.levels ?? []).map((level, i) => [level.id, level.name ?? `${i + 1} 层`]));
  const storey = (item: { levelId?: string }) => facts.levels?.length ? named.get(levelOf(item, levels)) ?? '' : '';
  const counts = new Map<string, number>(), labels = new Map<string, string>();
  for (const room of facts.rooms) {
    const level = levelOf(room, levels), n = room.name ? 0 : (counts.get(level) ?? 0) + 1;
    if (!room.name) counts.set(level, n);
    labels.set(room.id, `${storey(room)}${room.name ?? `房间 ${n}`}`);
  }
  return { labels, storey, levels, named };
}

/** Which room a finish belongs to: the room of a room floor, the room an outlined floor sits in, the room a wall face faces. */
export function finishRoom(facts: ConventionFacts, finish: Finish): string | null {
  if (finish.kind === 'floor') {
    if (finish.roomId) return finish.roomId;
    const levels = effectiveLevels(facts), level = finish.levelId ?? levels[0]?.id, o = finish.outline ?? [];
    const c = { x: o.reduce((s, p) => s + p.x, 0) / (o.length || 1), z: o.reduce((s, p) => s + p.z, 0) / (o.length || 1) };
    return facts.rooms.find(room => levelOf(room, levels) === level && inside(c, room.outline))?.id ?? null;
  }
  if (finish.kind === 'wall') {
    if (finish.roomId) return finish.roomId;
    const wall = facts.walls.find(w => w.id === finish.wallId); if (!wall) return null;
    const levels = effectiveLevels(facts), L = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z), t = ((finish.start ?? 0) + (finish.end ?? L)) / 2;
    const u = { x: (wall.b.x - wall.a.x) / L, z: (wall.b.z - wall.a.z) / L }, n = { x: -u.z * finish.side, z: u.x * finish.side }, d = wall.thickness / 2 + .08;
    const p = { x: wall.a.x + u.x * t + n.x * d, z: wall.a.z + u.z * t + n.z * d };
    return facts.rooms.find(room => levelOf(room, levels) === levelOf(wall, levels) && inside(p, room.outline))?.id ?? null;
  }
  return null;
}

/** The room-facing faces of one wall: for each side, runs of samples next to the face that fall in the same room. */
function wallFaces(wall: Wall, rooms: Room[], levels: Level[]) {
  const L = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z); if (L < MIN_FACE) return [];
  const u = { x: (wall.b.x - wall.a.x) / L, z: (wall.b.z - wall.a.z) / L }, d = wall.thickness / 2 + .08, level = levelOf(wall, levels);
  const here = rooms.filter(room => levelOf(room, levels) === level), steps = Math.max(4, Math.ceil(L / SAMPLE)), step = L / steps;
  const faces: { side: 1 | -1; room: Room; start: number; end: number; inward: { x: number; z: number } }[] = [];
  for (const side of [1, -1] as const) {
    const n = { x: -u.z * side, z: u.x * side };
    const at = (t: number) => { const p = { x: wall.a.x + u.x * t + n.x * d, z: wall.a.z + u.z * t + n.z * d }; return here.find(r => inside(p, r.outline)); };
    // Where the room next to the face changes between two samples, to the millimetre.
    const edge = (lo: number, hi: number, id: string | undefined) => { for (let k = 0; k < 12 && hi - lo > .001; k++) { const mid = (lo + hi) / 2; if (at(mid)?.id === id) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    let run: { room: Room; start: number } | null = null, previous: Room | undefined, last = 0;
    for (let i = 0; i <= steps; i++) {
      const t = (i + .5) * step, room = i < steps ? at(t) : undefined;
      const boundary = i === 0 ? 0 : i === steps ? L : edge(last, t, previous?.id);
      if (run && room?.id !== run.room.id) { faces.push({ side, room: run.room, start: run.start, end: boundary, inward: n }); run = null; }
      if (room && !run) run = { room, start: boundary };
      previous = room; last = t;
    }
  }
  return faces.filter(face => {
    const length = face.end - face.start, holes = wall.openings.reduce((sum, o) => sum + Math.max(0, Math.min(face.end, o.offset + o.width) - Math.max(face.start, o.offset)) * (o.head - o.sill), 0);
    return length >= MIN_FACE && length * wall.height - holes >= MIN_FACE_AREA;
  });
}

/**
 * The convention's finishes for these facts, leaving out what `kept` (hand-made finishes) already covers: a room whose
 * floor is drawn by hand, a wall side that already carries a finish, a stair that already has one.
 */
export function conventionFinishes(facts: ConventionFacts, kept: Finish[] = []): Finish[] {
  const { labels, levels, named } = roomLabels(facts);
  const floors: FloorFinish[] = [], walls: (WallFinish & { order: number; label: string })[] = [];
  const outlined = kept.filter((f): f is FloorFinish => f.kind === 'floor' && !!f.outline);
  for (const room of facts.rooms) {
    if (!roomRule(room.name).floor || kept.some(f => f.kind === 'floor' && f.roomId === room.id)) continue;
    const level = levelOf(room, levels), own = [ring(room.outline)] as Polygon;
    const covered = outlined.filter(f => (f.levelId ?? levels[0]?.id) === level)
      .reduce((sum, f) => sum + polygonClipping.intersection(own, [ring(f.outline!)] as Polygon).reduce((s, p) => s + area(p), 0), 0);
    if (covered >= area(own) / 2) continue;
    floors.push({ id: `finish-floor-${room.id}`, kind: 'floor', name: `${labels.get(room.id)}地面`, roomId: room.id });
  }
  for (const wall of facts.walls) {
    const faces = wallFaces(wall, facts.rooms.filter(room => roomRule(room.name).walls), levels);
    const seen = new Map<string, number>();
    for (const face of faces) {
      if (kept.some(f => f.kind === 'wall' && f.wallId === wall.id && f.side === face.side && (f.start ?? 0) < face.end && (f.end ?? Infinity) > face.start)) continue;
      const key = `${wall.id}|${face.side}|${face.room.id}`, k = (seen.get(key) ?? 0) + 1; seen.set(key, k);
      const L = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z), mid = (face.start + face.end) / 2 / L;
      const along = Math.abs(face.inward.z) >= Math.abs(face.inward.x) ? wall.a.x + (wall.b.x - wall.a.x) * mid : wall.a.z + (wall.b.z - wall.a.z) * mid;
      walls.push({ id: `finish-wall-${short(`${key}|${k}`)}`, kind: 'wall', name: '', wallId: wall.id, side: face.side, roomId: face.room.id,
        start: Math.round(face.start * 1000) / 1000, end: Math.round(face.end * 1000) / 1000, order: along, label: `${labels.get(face.room.id)}${compass(face.inward)}墙` });
    }
  }
  // Several walls on the same side of a room are numbered along it: 「北墙 1」「北墙 2」.
  const groups = new Map<string, typeof walls>();
  for (const wall of walls) groups.set(wall.label, [...groups.get(wall.label) ?? [], wall]);
  for (const [label, group] of groups) [...group].sort((a, b) => a.order - b.order).forEach((wall, i) => { wall.name = group.length > 1 ? `${label} ${i + 1}` : label; });
  const stairs = (facts.stairs ?? []).filter(stair => !kept.some(f => f.kind === 'stair' && f.stairId === stair.id)).map(stair => ({
    id: `finish-stair-${stair.id}`, kind: 'stair' as const, risers: true, stairId: stair.id,
    name: facts.levels?.length ? `${named.get(stair.fromLevelId) ?? ''}至${named.get(stair.toLevelId) ?? ''}楼梯` : '楼梯' }));
  return [...floors, ...walls.map(({ order: _o, label: _l, ...wall }) => wall), ...stairs];
}

/** Finishes this convention owns (regenerated on upgrade); anything else was made by hand and is kept as it is. */
export const conventionOwned = (id: string) => /^finish-(floor|wall|stair)-/.test(id);

/**
 * The facts with the convention applied: hand-made finishes kept, owned ones refreshed (names, ranges), new ones
 * appended, and none removed — an owned finish the rules no longer produce stays, since schemes may tile it.
 */
export function applyFinishConvention<T extends ConventionFacts>(facts: T): T & { finishes: Finish[]; finishConvention: number } {
  const current = facts.finishes ?? [], kept = current.filter(f => !conventionOwned(f.id));
  const generated = new Map(conventionFinishes(facts, kept).map(f => [f.id, f]));
  const refreshed = current.map(f => generated.get(f.id) ?? f), have = new Set(refreshed.map(f => f.id));
  return { ...facts, finishes: [...refreshed, ...[...generated.values()].filter(f => !have.has(f.id))], finishConvention: FINISH_CONVENTION_VERSION };
}

type Placed = { levelId?: string; name?: string; position: { x: number; z: number }; size: { depth: number }; yaw: number; softStyle?: { base?: string } };
/** Well-known walls by what stands against them (ADR-0026): the furniture key, then the name it is known by. */
export const ROLE_RULES: { match: RegExp; role: string }[] = [
  { match: /^tv|tvCabinet|tvStand/i, role: '电视背景墙' },
  { match: /^bed\d*$|^bed[A-Z]/, role: '床头背景墙' },
  { match: /^(l|curved)?sofa$/i, role: '沙发背景墙' },
];
/**
 * Role tags of wall finishes from the furniture now standing against them, worked out on every read so they follow the
 * layout. The back of a piece is its −z side turned by its yaw; the nearest wall face behind it within 0.35 m gets the tag.
 */
export function finishRoles(facts: ConventionFacts, objects: Placed[]): Map<string, string[]> {
  const levels = effectiveLevels(facts), roles = new Map<string, string[]>();
  for (const object of objects) {
    const key = object.softStyle?.base ?? object.name ?? '', role = ROLE_RULES.find(rule => rule.match.test(key))?.role;
    if (!role) continue;
    const back = { x: -Math.sin(object.yaw), z: -Math.cos(object.yaw) }, half = object.size.depth / 2;
    const p = { x: object.position.x + back.x * half, z: object.position.z + back.z * half }, level = levelOf(object, levels);
    let best: { id: string; gap: number } | null = null;
    for (const finish of facts.finishes ?? []) {
      if (finish.kind !== 'wall') continue;
      const wall = facts.walls.find(w => w.id === finish.wallId);
      if (!wall || levelOf(wall, levels) !== level) continue;
      const L = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z), u = { x: (wall.b.x - wall.a.x) / L, z: (wall.b.z - wall.a.z) / L };
      const n = { x: -u.z * finish.side, z: u.x * finish.side }, rel = { x: p.x - wall.a.x, z: p.z - wall.a.z };
      const t = rel.x * u.x + rel.z * u.z, offset = rel.x * n.x + rel.z * n.z, gap = offset - wall.thickness / 2;
      if (t < (finish.start ?? 0) - .05 || t > (finish.end ?? L) + .05 || offset <= 0 || gap > .35) continue;
      if (back.x * n.x + back.z * n.z > -.5) continue; // the face must look at the piece's back
      if (!best || gap < best.gap) best = { id: finish.id, gap };
    }
    if (best && !roles.get(best.id)?.includes(role)) roles.set(best.id, [...roles.get(best.id) ?? [], role]);
  }
  return roles;
}
