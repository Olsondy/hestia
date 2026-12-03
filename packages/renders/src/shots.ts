import { effectiveLevels, levelOf } from '../../contracts/src/building';
import type { SceneSnapshot } from '../../contracts/src/scene';
import { cameraPresets } from '../../scene-runtime/src/cameras';
import { inside } from '../../scene-runtime/src/architecture';

type Point = { x: number; z: number };
const area = (points: Point[]) => Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.z - q.x * p.z; }, 0) / 2);
const centroid = (points: Point[]) => points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, z: sum.z + p.z / points.length }), { x: 0, z: 0 });

// Pure camera choice for scheme stills (no renderer dependency): safe to import where jobs are queued.

/** Tiled finishes per storey (floors, walls and stair treads) and tiled floor area per room (outline floors by their centre). */
function tiledOf(scene: SceneSnapshot) {
  const levels = effectiveLevels(scene), tiled = new Set(scene.surfaceDesign?.tilings.map(tiling => tiling.finishId) ?? []);
  const roomLevel = new Map(scene.rooms.map(room => [room.id, levelOf(room, levels)]));
  const wallLevel = new Map(scene.walls.map(wall => [wall.id, levelOf(wall, levels)]));
  const stairLevel = new Map((scene.stairs ?? []).map(stair => [stair.id, stair.fromLevelId]));
  const perLevel = new Map<string, { all: number; floors: number }>(), perRoom = new Map<string, number>();
  for (const finish of scene.finishes ?? []) {
    if (!tiled.has(finish.id)) continue;
    const levelId = finish.kind === 'floor' ? finish.levelId ?? (finish.roomId ? roomLevel.get(finish.roomId) : undefined)
      : finish.kind === 'wall' ? wallLevel.get(finish.wallId) : stairLevel.get(finish.stairId);
    if (levelId === undefined) continue;
    const count = perLevel.get(levelId) ?? { all: 0, floors: 0 };
    perLevel.set(levelId, { all: count.all + 1, floors: count.floors + (finish.kind === 'floor' ? 1 : 0) });
    if (finish.kind !== 'floor') continue;
    const room = finish.roomId ? scene.rooms.find(item => item.id === finish.roomId)
      : scene.rooms.find(item => roomLevel.get(item.id) === levelId && inside(centroid(finish.outline!), item.outline));
    if (room) perRoom.set(room.id, (perRoom.get(room.id) ?? 0) + area(finish.outline ?? room.outline));
  }
  return { levels, perLevel, perRoom };
}

export type FloorShot = { levelId: string; preset: string };
/**
 * K06-9: one eye-level shot per storey that carries tiled finishes, in storey order: the interior shot of the room with
 * the largest tiled floor (the storey's main room first on a tie, e.g. a storey with only a tiled wall or stair). A storey without an interior shot gets no still.
 */
export function floorShots(scene: SceneSnapshot): FloorShot[] {
  const { levels, perLevel, perRoom } = tiledOf(scene), interiors = cameraPresets(scene).filter(preset => preset.kind === 'interior');
  return levels.flatMap(level => {
    if (!perLevel.get(level.id)?.all) return [];
    const here = interiors.filter(preset => levelOf(scene.rooms.find(room => room.id === preset.roomId) ?? {}, levels) === level.id);
    const best = here.reduce<typeof here[number] | undefined>((pick, preset) => !pick || (perRoom.get(preset.roomId) ?? 0) > (perRoom.get(pick.roomId) ?? 0) ? preset : pick, undefined);
    return best ? [{ levelId: level.id, preset: best.id }] : [];
  });
}
/** The default still among the floor shots: the storey carrying most tiled floor finishes (the first on a tie). */
export function defaultShot(scene: SceneSnapshot, shots: FloorShot[]) {
  const { perLevel } = tiledOf(scene);
  return shots.reduce<FloorShot | undefined>((pick, shot) => !pick || (perLevel.get(shot.levelId)?.floors ?? 0) > (perLevel.get(pick.levelId)?.floors ?? 0) ? shot : pick, undefined);
}
/** The shot a queued per-floor still uses; undefined when the storey no longer has one. */
export const floorShot = (scene: SceneSnapshot, levelId: string) => floorShots(scene).find(shot => shot.levelId === levelId)?.preset;
