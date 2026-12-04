import type { SceneSnapshot } from '../../contracts/src/scene';
import type { CameraShot } from '../../contracts/src/renders';
import { cameraPresets } from '../../scene-runtime/src/cameras';
import { hash } from './versions';

// Pure camera choice for scheme stills (no renderer): safe where jobs are queued.

/**
 * Tiling schemes are shown from eye level: the interior preset of the level carrying most tiled finishes (main room
 * before the stair hall). Falls back to the default aerial when the scene has no interior shot.
 */
export function schemeShot(scene: SceneSnapshot): string | undefined {
  const interiors = cameraPresets(scene).filter(preset => preset.kind === 'interior');
  const tiled = new Set(scene.surfaceDesign?.tilings.map(tiling => tiling.finishId) ?? []);
  const rooms = new Map(scene.rooms.map(room => [room.id, room.levelId]));
  const weight = (levelId: string | undefined) => (scene.finishes ?? []).filter(finish => tiled.has(finish.id) && (
    finish.kind === 'floor' ? (finish.levelId ?? (finish.roomId ? rooms.get(finish.roomId) : undefined)) === levelId : false)).length;
  return [...interiors].sort((a, b) => weight(rooms.get(b.roomId)) - weight(rooms.get(a.roomId)))[0]?.id;
}
/**
 * K06-5: which camera a scheme still was shot from, so two stills can be laid over each other only when they match:
 * a member-framed camera, or the default eye-level shot of the scene.
 */
export const cameraKey = (scene: SceneSnapshot, shot: CameraShot | null | undefined) =>
  shot ? `shot:${hash(shot).slice(0, 16)}` : `preset:${schemeShot(scene) ?? 'aerial'}`;
