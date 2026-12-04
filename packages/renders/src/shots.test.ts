import test from 'node:test';
import assert from 'node:assert/strict';
import { demoVillaScene } from '../../finishes/src/demo-villa-scene';
import type { CameraShot } from '../../contracts/src/renders';
import { cameraKey, schemeShot } from './shots';

test('K06-5: two stills share a camera key only when shot from the same camera', () => {
  const scene = demoVillaScene(), other = { ...scene, label: '另一套方案' };
  const shot: CameraShot = { view: { mode: 'level', levelId: 'demo-villa-level-1' }, position: [2, 1.5, 3], target: [0, 1.2, 0], fov: 50, aspect: 1.8, presentation: 'interior', lighting: 'day' };
  assert.equal(cameraKey(scene, null), `preset:${schemeShot(scene)}`, 'the default eye-level shot');
  assert.equal(cameraKey(scene, null), cameraKey(other, undefined), 'two schemes of the same space share the default');
  assert.equal(cameraKey(scene, shot), cameraKey(other, { ...shot }), 'the same framed camera');
  assert.notEqual(cameraKey(scene, shot), cameraKey(scene, null));
  assert.notEqual(cameraKey(scene, shot), cameraKey(scene, { ...shot, lighting: 'night' }));
});
