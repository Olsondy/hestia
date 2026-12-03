import { effectiveLevels, levelOf } from '../../contracts/src/building';
import type { SceneSnapshot } from '../../contracts/src/scene';
import { cameraPresets } from '../../scene-runtime/src/cameras';
import { inside } from '../../scene-runtime/src/architecture';

// Pure camera choice for scheme stills (no renderer dependency): safe to import where jobs are queued.

type Point = { x: number; z: number };
type Room = SceneSnapshot['rooms'][number];
const area = (points: Point[]) => Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.z - q.x * p.z; }, 0) / 2);
const centroid = (points: Point[]) => points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, z: sum.z + p.z / points.length }), { x: 0, z: 0 });
/** Distance from a point to a room's boundary: a wall face outside every room belongs to the nearest one. */
function edgeDistance(point: Point, outline: Point[]) {
  return Math.min(...outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length], dx = b.x - a.x, dz = b.z - a.z, length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / length)) : 0;
    return Math.hypot(point.x - (a.x + t * dx), point.z - (a.z + t * dz));
  }));
}

/**
 * Tiled finishes per room: floors (by room, or an outline floor by its centre), walls (the room on the tiled face's side)
 * and stair treads (the room the stair starts in). `floor` is the tiled floor area, which orders the rooms.
 */
function tiledRooms(scene: SceneSnapshot) {
  const levels = effectiveLevels(scene), tiled = new Set(scene.surfaceDesign?.tilings.map(tiling => tiling.finishId) ?? []);
  const levelOfRoom = (room: Room) => levelOf(room, levels);
  const on = (levelId: string | undefined) => scene.rooms.filter(room => levelOfRoom(room) === levelId);
  const rooms = new Map<string, { finishes: number; floor: number }>();
  const add = (room: Room | undefined, floor = 0) => {
    if (!room) return;
    const count = rooms.get(room.id) ?? { finishes: 0, floor: 0 };
    rooms.set(room.id, { finishes: count.finishes + 1, floor: count.floor + floor });
  };
  for (const finish of scene.finishes ?? []) {
    if (!tiled.has(finish.id)) continue;
    if (finish.kind === 'floor') {
      const room = finish.roomId ? scene.rooms.find(item => item.id === finish.roomId)
        : on(finish.levelId ?? levels[0]?.id).find(item => inside(centroid(finish.outline!), item.outline));
      add(room, room ? area(finish.outline ?? room.outline) : 0);
    } else if (finish.kind === 'wall') {
      const wall = scene.walls.find(item => item.id === finish.wallId);
      if (!wall) continue;
      // The tiled face's side of the wall (left-hand normal of a→b for side 1), half a wall thickness plus a little beyond the face.
      const dx = wall.b.x - wall.a.x, dz = wall.b.z - wall.a.z, length = Math.hypot(dx, dz) || 1, offset = (wall.thickness / 2 + .15) * finish.side;
      const t = Math.min(length, ((finish.start ?? 0) + (finish.end ?? length)) / 2) / length;
      const face = { x: wall.a.x + dx * t - dz / length * offset, z: wall.a.z + dz * t + dx / length * offset };
      const here = on(levelOf(wall, levels));
      add(here.find(room => inside(face, room.outline))
        ?? here.map(room => ({ room, distance: edgeDistance(face, room.outline) })).sort((a, b) => a.distance - b.distance)[0]?.room);
    } else {
      const stair = scene.stairs?.find(item => item.id === finish.stairId);
      if (stair) add(on(stair.fromLevelId).find(room => inside(stair.position, room.outline)));
    }
  }
  return { levels, rooms, levelOfRoom };
}

export type RoomShot = { levelId: string; roomId: string; name: string; preset: string };
/**
 * K06-9: one eye-level still per room that carries tiled finishes (floor, wall or stair), from that room's interior
 * shot. Rooms without an interior shot (outdoor, unnamed) get none. Storey order, then the largest tiled floor first.
 */
export function roomShots(scene: SceneSnapshot): RoomShot[] {
  const { levels, rooms, levelOfRoom } = tiledRooms(scene);
  const shots = new Map(cameraPresets(scene).flatMap(preset => preset.kind === 'interior' ? [[preset.roomId, preset.id] as const] : []));
  const order = new Map(levels.map((level, index) => [level.id, index]));
  return scene.rooms.filter(room => rooms.has(room.id) && shots.has(room.id))
    .sort((a, b) => (order.get(levelOfRoom(a)) ?? 0) - (order.get(levelOfRoom(b)) ?? 0) || rooms.get(b.id)!.floor - rooms.get(a.id)!.floor)
    .map(room => ({ levelId: levelOfRoom(room), roomId: room.id, name: room.name ?? '', preset: shots.get(room.id)! }));
}
/**
 * The order stills are queued in: the default (the largest tiled floor on the storey with most tiled floor area, which
 * customers and share previews show) first, then each other storey's main room, then the rest.
 */
export function queueOrder(shots: RoomShot[], scene: SceneSnapshot): RoomShot[] {
  const { rooms } = tiledRooms(scene), floor = (shot: RoomShot) => rooms.get(shot.roomId)?.floor ?? 0;
  const perLevel = new Map<string, number>();
  for (const shot of shots) perLevel.set(shot.levelId, (perLevel.get(shot.levelId) ?? 0) + floor(shot));
  // Shots are in storey order with the largest tiled floor first, so each storey's first shot is its main room.
  const mains = shots.filter((shot, index) => shots.findIndex(item => item.levelId === shot.levelId) === index);
  const lead = mains.reduce<RoomShot | undefined>((pick, shot) => !pick || (perLevel.get(shot.levelId) ?? 0) > (perLevel.get(pick.levelId) ?? 0) ? shot : pick, undefined);
  if (!lead) return [];
  const heads = [lead, ...mains.filter(shot => shot !== lead)];
  return [...heads, ...shots.filter(shot => !heads.includes(shot))];
}
/** The shot a queued room still uses; undefined when the room no longer has one. */
export const roomShot = (scene: SceneSnapshot, roomId: string) => roomShots(scene).find(shot => shot.roomId === roomId)?.preset;
