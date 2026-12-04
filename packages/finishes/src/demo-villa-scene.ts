import { readFileSync } from 'node:fs';
import { sceneSnapshotSchema, type SceneSnapshot } from '../../contracts/src/scene';
import { convertHouseSpecBuilding, buildingCandidateToScene } from '../../floorplan-import/src/building';
import { applyFinishConvention } from './convention';
import { demoVillaDesign, demoVillaFinishes } from './demo-villa';

/**
 * Demo villa preview scene (demo data, illustrative sizes) with the example surface design. Its finishes follow the
 * 饰面约定 (ADR-0026) like any other space; the hand-made demo finishes (living and dining floors, the TV wall, the
 * stairs) are kept and what they cover is not generated again.
 */
export function demoVillaScene(label = '演示别墅（演示数据，示意尺寸，示意素材）'): SceneSnapshot {
  const source = JSON.parse(readFileSync(new URL('../../floorplan-import/fixtures/demo-villa.housespec.json', import.meta.url), 'utf8'));
  const candidate = convertHouseSpecBuilding(source, { sourceId: 'demo-villa', sourceFormat: 'housespec-mm-v1', scaleEvidence: { status: 'estimated' } });
  const scene = buildingCandidateToScene(candidate, label, true);
  return sceneSnapshotSchema.parse({ ...scene, finishes: applyFinishConvention({ ...scene, finishes: demoVillaFinishes }).finishes, surfaceDesign: demoVillaDesign() });
}
