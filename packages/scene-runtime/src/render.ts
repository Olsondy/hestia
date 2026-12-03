import { build } from 'esbuild';
import { chromium, type Browser } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { sceneSnapshotSchema, type SceneSnapshot } from './snapshot';
import { sceneViewSchema, type SceneView } from '../../contracts/src/building';
import { z } from 'zod';
import { qualityTiers, type QualityTier } from './quality';
import { cameraShotSchema } from '../../contracts/src/renders';

const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));
/**
 * Still options: quality tier (background stills use `ultra`), output width, day/night lighting and an optional camera
 * preset ID. The page stays 1280 CSS pixels wide (the framing does not change); wider stills raise the device scale.
 */
export const STILL_CSS_WIDTH = 1280;
export const renderOptionsSchema = z.object({
  quality: z.enum(qualityTiers as [QualityTier, ...QualityTier[]]).default('ultra'),
  width: z.union([z.literal(1280), z.literal(1920), z.literal(2560), z.literal(3840)]).default(1280),
  lighting: z.enum(['day', 'night']).default('day'),
  preset: z.string().regex(/^[\w-]{1,160}$/).optional(),
  /** K06-9: a member-framed camera; takes the place of the preset. */
  shot: cameraShotSchema.optional(),
}).strict();
export type RenderOptions = z.input<typeof renderOptionsSchema>;
export async function sceneDocument(snapshot: SceneSnapshot, inspection = false, sceneView: SceneView = { mode: 'building' }, renderOptions: RenderOptions = {}) {
  const safe = JSON.stringify(sceneSnapshotSchema.parse(snapshot)).replace(/</g, '\\u003c');
  const safeView = JSON.stringify(sceneViewSchema.parse(sceneView)).replace(/</g, '\\u003c');
  const options = renderOptionsSchema.parse(renderOptions), safeOptions = JSON.stringify(options).replace(/</g, '\\u003c');
  const compiled = await build({
    stdin: { contents: `import { SpatialScene } from './scene.ts';
      ${inspection ? `import * as THREE from 'three';` : ''}
      const options = ${safeOptions};
      const view = new SpatialScene(document.getElementById('space'), id => { document.getElementById('selection').textContent = id || ''; }, { quality: options.quality });
      const snapshot = ${safe};
      view.renderer.domElement.addEventListener('webglcontextlost', () => { document.documentElement.dataset.sceneError = 'WebGL context lost'; });
      view.load(snapshot, false, ${safeView}); document.getElementById('label').textContent = snapshot.label;
      if (options.lighting !== 'day') view.setLighting({ mode: options.lighting });
      if (options.shot) view.applyShot(options.shot);
      else if (options.preset) view.applyCameraPreset(options.preset);
      ${inspection ? `// Inspection adapter is included only in the local validation harness, never production output.
        window.sceneInspection = { view, THREE };` : ''}
      requestAnimationFrame(() => {
        view.render();
        const gl = view.renderer.getContext();
        if (gl.isContextLost()) { document.documentElement.dataset.sceneError = 'WebGL context lost'; return; }
        const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let varied = false;
        for (let i = 0; i < pixels.length; i += 64) if (Math.abs(pixels[i] - pixels[0]) + Math.abs(pixels[i+1] - pixels[1]) + Math.abs(pixels[i+2] - pixels[2]) > 12) { varied = true; break; }
        if ((snapshot.rooms.length || snapshot.objects.length || snapshot.walls.length) && !varied) { document.documentElement.dataset.sceneError = 'No scene pixels rendered'; return; }
        document.documentElement.dataset.sceneReady = 'true';
      });`,
      resolveDir: sourceDirectory, loader: 'ts' },
    bundle: true, write: false, format: 'iife', target: 'es2022', minify: true,
  });
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hestia 合成空间验证</title>
  <style>html,body{margin:0;height:100%;background:#f3ece2;color:#382b29;font-family:system-ui,sans-serif}#space{position:absolute;inset:64px 0 0}header{height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 28px}h1{font-size:18px;font-weight:500;margin:0}span{font-size:13px}</style></head>
  <body><header><h1 id="label"></h1><span>合成测试空间 · 尺寸为测试输入</span></header><div id="space"></div><output id="selection" hidden></output><script>${compiled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}

/** Bounded local/headless renderer. Accepts data, not user-provided HTML or scripts. */
export async function renderSnapshotToPng(snapshot: SceneSnapshot, outputPath: string, existingBrowser?: Browser, sceneView?: SceneView, options?: RenderOptions) {
  const html = await sceneDocument(snapshot, false, sceneView, options);
  // Explicit software ANGLE keeps headless jobs independent of desktop GPU availability. A host with a usable GPU can
  // opt in with HESTIA_RENDER_ANGLE (e.g. d3d11 on Windows, metal on macOS); the context-loss and pixel checks still apply.
  const angle = process.env.HESTIA_RENDER_ANGLE?.trim() || 'swiftshader';
  if (!/^[a-z0-9-]+$/.test(angle)) throw new Error('HESTIA_RENDER_ANGLE must be an ANGLE backend name such as swiftshader, d3d11 or metal.');
  const browser = existingBrowser ?? await chromium.launch({ headless: true, args: [`--use-angle=${angle}`] });
  const scale = renderOptionsSchema.parse(options ?? {}).width / STILL_CSS_WIDTH;
  const page = await browser.newPage({ viewport: { width: STILL_CSS_WIDTH, height: 900 }, deviceScaleFactor: scale });
  try {
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    // Measured 2026-12-03 for a demo villa interior on software WebGL (SwiftShader) limited to 4 threads of a Ryzen 7
    // 9800X3D: ultra 70 s at 1280 or 2560 wide, high 22 s (1280) / 56 s (2560); a GPU (d3d11) takes ~5 s. A common
    // 4-core VPS is estimated at 100–140 s. The limits (150 + 150 + 45 s) stay inside the 360 s render lease
    // (packages/renders/src/queue.ts).
    await page.setContent(html, { waitUntil: 'load', timeout: 150000 });
    await page.waitForFunction(() => document.documentElement.dataset.sceneReady === 'true' || !!document.documentElement.dataset.sceneError, undefined, { timeout: 150000 });
    const before = await page.evaluate(() => document.documentElement.dataset.sceneError);
    if (before) throw new Error(before);
    const bytes = await page.locator('canvas').screenshot({ timeout: 45000 });
    const after = await page.evaluate(() => document.documentElement.dataset.sceneError);
    if (after) throw new Error(after);
    if (errors.length) throw new Error(errors.join('\n'));
    await writeFile(outputPath, bytes);
  } finally { await page.close(); if (!existingBrowser) await browser.close(); }
}
