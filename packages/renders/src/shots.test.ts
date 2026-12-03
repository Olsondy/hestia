import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { demoVillaScene } from '../../finishes/src/demo-villa-scene';
import type { SceneSnapshot } from '../../contracts/src/scene';
import { queueOrder, roomShot, roomShots } from './shots';
import { renderOutput } from './output';
import { encodeStill, schemeShot } from './image';

/** The demo villa with tiled floors added in the master bedroom (storey 2) and tea room (storey 3), and an untiled declared one. */
function upstairs(): SceneSnapshot {
  const scene = demoVillaScene(), sample = scene.surfaceDesign!.tilings[0];
  const extra = [{ id: 't-f2-bed', room: 'demo-villa-f2-room-6' }, { id: 't-f3-tea', room: 'demo-villa-f3-room-1' }];
  return { ...scene,
    finishes: [...scene.finishes!, ...extra.map(e => ({ id: e.id, kind: 'floor' as const, name: e.id, roomId: e.room })),
      { id: 't-f2-hall', kind: 'floor' as const, name: '二层过厅地面', roomId: 'demo-villa-f2-room-3' }],
    surfaceDesign: { ...scene.surfaceDesign!, tilings: [...scene.surfaceDesign!.tilings, ...extra.map(e => ({ ...sample, finishId: e.id }))] } };
}

test('one still per tiled room, from the interior shot of that room; walls go to the room on their tiled face', () => {
  const villa = demoVillaScene(), shots = roomShots(villa);
  // Ground floor: living/dining floors and the TV wall (living room side), the hall floor and the stair treads (hall).
  assert.deepEqual(shots.map(s => [s.roomId, s.name, s.preset]), [['demo-villa-f1-room-2', '餐厅 · 客厅', 'interior-demo-villa-f1-room-2'],
    ['demo-villa-f1-room-3', '楼梯 · 过厅', 'interior-demo-villa-f1-room-3']], 'largest tiled floor first; the kitchen behind the TV wall gets none');
  assert.equal(shots[0].preset, schemeShot(villa), 'the default is the shot the single still used, so customers see the same image');
  const more = roomShots(upstairs());
  assert.deepEqual(more.map(s => s.roomId), ['demo-villa-f1-room-2', 'demo-villa-f1-room-3', 'demo-villa-f2-room-6', 'demo-villa-f3-room-1'],
    'storey order; an untiled declared finish gets no still');
  assert.deepEqual(queueOrder(more, upstairs()).map(s => s.roomId), ['demo-villa-f1-room-2', 'demo-villa-f2-room-6', 'demo-villa-f3-room-1', 'demo-villa-f1-room-3'],
    'the default first, then the main room of each storey, then the rest');
  assert.equal(roomShot(upstairs(), 'demo-villa-f3-room-1'), 'interior-demo-villa-f3-room-1');
  assert.equal(roomShot(villa, 'demo-villa-f1-room-1'), undefined, 'an untiled room has no shot');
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
