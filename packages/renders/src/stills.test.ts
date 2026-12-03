import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { renderOutput } from './output';
import { encodeStill } from './image';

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
