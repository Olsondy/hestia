import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { demoVillaScene } from '../../finishes/src/demo-villa-scene';
import type { SceneSnapshot } from '../../contracts/src/scene';
import { defaultShot, floorShot, floorShots } from './shots';
import { renderOutput } from './output';
import { encodeStill, schemeShot } from './image';

/** The demo villa with tiled floors added on storeys 2 (master bedroom) and 3 (tea room); `declared` adds an untiled one. */
function upstairs(declared = false): SceneSnapshot {
  const scene = demoVillaScene(), sample = scene.surfaceDesign!.tilings[0];
  const extra = [{ id: 't-f2-bed', room: 'demo-villa-f2-room-6', name: '二层主卧地面' }, { id: 't-f3-tea', room: 'demo-villa-f3-room-1', name: '三层茶室地面' }];
  return { ...scene,
    finishes: [...scene.finishes!, ...extra.map(e => ({ id: e.id, kind: 'floor' as const, name: e.name, roomId: e.room })),
      ...declared ? [{ id: 't-f2-hall', kind: 'floor' as const, name: '二层过厅地面', roomId: 'demo-villa-f2-room-3' }] : []],
    surfaceDesign: { ...scene.surfaceDesign!, tilings: [...scene.surfaceDesign!.tilings, ...extra.map(e => ({ ...sample, finishId: e.id }))] } };
}

test('one still per tiled storey, each from the storey\'s largest tiled room; the default is the storey with most tiled floors', () => {
  const villa = demoVillaScene(), only = floorShots(villa);
  assert.deepEqual(only, [{ levelId: 'demo-villa-level-1', preset: 'interior-demo-villa-f1-room-2' }], 'the demo villa tiles only the ground floor, from the living room');
  assert.equal(only[0].preset, schemeShot(villa), 'the same shot the single still used, so customers see the same default');
  const three = floorShots(upstairs(true));
  assert.deepEqual(three, [{ levelId: 'demo-villa-level-1', preset: 'interior-demo-villa-f1-room-2' },
    { levelId: 'demo-villa-level-2', preset: 'interior-demo-villa-f2-room-6' }, { levelId: 'demo-villa-level-3', preset: 'interior-demo-villa-f3-room-1' }],
  'storey order; an untiled declared finish does not pull the shot');
  assert.equal(defaultShot(upstairs(), three)?.levelId, 'demo-villa-level-1');
  assert.equal(floorShot(upstairs(), 'demo-villa-level-3'), 'interior-demo-villa-f3-room-1');
  assert.equal(floorShot(villa, 'demo-villa-level-2'), undefined, 'a storey without tiling has no shot');
});

test('output settings: 2560-wide ultra WebP by default, configurable, refused when unknown', () => {
  assert.deepEqual(renderOutput({}), { quality: 'ultra', width: 2560, format: 'webp' });
  assert.deepEqual(renderOutput({ HESTIA_RENDER_WIDTH: '3840', HESTIA_RENDER_QUALITY: 'high' }), { quality: 'high', width: 3840, format: 'webp' });
  assert.throws(() => renderOutput({ HESTIA_RENDER_WIDTH: '2000' }), /HESTIA_RENDER_WIDTH/);
  assert.throws(() => renderOutput({ HESTIA_RENDER_QUALITY: 'max' }), /HESTIA_RENDER_QUALITY/);
});

test('a wide scheme still becomes WebP with a 1280-wide preview; stills without settings stay PNG', async () => {
  const png = await sharp({ create: { width: 2560, height: 1672, channels: 4, background: '#b2bca0' } }).png().toBuffer();
  const wide = await encodeStill(png, { quality: 'ultra', width: 2560, format: 'webp' });
  assert.deepEqual([(await sharp(wide.bytes).metadata()).format, (await sharp(wide.bytes).metadata()).width], ['webp', 2560]);
  assert.deepEqual([(await sharp(wide.preview!).metadata()).format, (await sharp(wide.preview!).metadata()).width], ['webp', 1280]);
  assert.equal((await encodeStill(png, { quality: 'ultra', width: 1280, format: 'webp' })).preview, null, 'a 1280 still is its own preview');
  assert.equal((await encodeStill(png, null)).bytes, png);
});
