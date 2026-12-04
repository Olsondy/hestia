import { readFileSync } from 'node:fs';
import type { Finish } from '../../contracts/src/finishes';
import { sceneSnapshotSchema, type SceneSnapshot } from '../../contracts/src/scene';
import { convertHouseSpecBuilding, buildingCandidateToScene } from '../../floorplan-import/src/building';
import { demoVillaDesign, demoVillaFinishes, demoVillaUntiledRooms } from './demo-villa';

/**
 * A floor for every room the demo finishes leave out, like a space imported from drawings: `finish-floor-<roomId>`,
 * named with its storey (「一层老人房地面」), so members can have the Agent tile any room.
 */
export function demoVillaRoomFloors(scene: Pick<SceneSnapshot, 'rooms' | 'levels'>): Finish[] {
  const named = new Map((scene.levels ?? []).map(level => [level.id, level.name ?? ''])), taken = new Set(demoVillaFinishes.flatMap(f => f.kind === 'floor' && f.roomId ? [f.roomId] : []));
  return scene.rooms.filter(room => !taken.has(room.id) && !demoVillaUntiledRooms.includes(room.id))
    .map(room => ({ id: `finish-floor-${room.id}`, kind: 'floor', name: `${named.get(room.levelId ?? '') ?? ''}${room.name ?? '房间'}地面`, roomId: room.id }));
}

/** Demo villa preview scene (demo data, illustrative sizes) with demo finishes and the example surface design. */
export function demoVillaScene(label = '演示别墅（演示数据，示意尺寸，示意素材）'): SceneSnapshot {
  const source = JSON.parse(readFileSync(new URL('../../floorplan-import/fixtures/demo-villa.housespec.json', import.meta.url), 'utf8'));
  const candidate = convertHouseSpecBuilding(source, { sourceId: 'demo-villa', sourceFormat: 'housespec-mm-v1', scaleEvidence: { status: 'estimated' } });
  const scene = buildingCandidateToScene(candidate, label, true);
  return sceneSnapshotSchema.parse({ ...scene, finishes: [...demoVillaFinishes, ...demoVillaRoomFloors(scene)], surfaceDesign: demoVillaDesign() });
}
