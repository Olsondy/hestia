// Owner film re-capture at 6x: the open (not yet confirmed) demo share, same camera for every scheme, overlays truly hidden on plates.
// Run from the repo root: node example/promo-films/capture/owner2.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const base = 'http://127.0.0.1:3000';
const tex = new URL('../film/public/tex/o/', import.meta.url).pathname;
const seed = JSON.parse(readFileSync('private-data/promo/demo/seed.json', 'utf8'));
const t = { timeout: 20000 };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const m = await (await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 6, colorScheme: 'dark', isMobile: true, hasTouch: true })).newPage();
await m.goto(`${base}/s/${seed.open.code}`, { waitUntil: 'networkidle' });
await m.locator('.stage').first().waitFor({ timeout: 60000 });
await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '3D' }).click(t);
await m.locator('.stage__viewer canvas').waitFor({ timeout: 60000 }); await m.waitForTimeout(9000);
console.log('page:', (await m.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 260));
const cdp = await m.context().newCDPSession(m);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
mkdirSync(tex + 'orbit', { recursive: true });
const N = 60;
await touch('touchStart', 120, 330);
for (let i = 0; i < N; i++) {
  const k = i / (N - 1); const e = k * k * (3 - 2 * k);
  await touch('touchMove', 120 + e * 150, 330 + e * 6);
  await m.waitForTimeout(150);
  await m.screenshot({ path: `${tex}orbit/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 90, timeout: 180000 });
}
await touch('touchEnd', 270, 336); console.log('orbit x' + N);
const tb = await m.getByRole('button', { name: /日景|夜景/ }).boundingBox();
const shot = async (name, ms) => { await m.evaluate(() => document.fonts.ready); await m.waitForTimeout(ms); await m.screenshot({ path: tex + name, timeout: 180000 }); console.log(name); };
await shot('day.png', 1200);
await m.getByRole('button', { name: /日景|夜景/ }).click(t); await shot('night.png', 5000);
// Plates: hide every element that is not the canvas or one of its ancestors, then capture the stage box.
const sb = await m.locator('.stage').first().boundingBox();
const overlays = on => m.evaluate(show => { const c = document.querySelector('.stage__viewer canvas'); document.querySelectorAll('body *').forEach(el => { if (el !== c && !el.contains(c)) el.style.visibility = show ? '' : 'hidden'; }); }, on);
const plate = async name => { await overlays(false); await m.waitForTimeout(400); await m.screenshot({ path: `${tex}${name}.png`, clip: { x: sb.x, y: sb.y, width: sb.width, height: sb.height }, timeout: 180000 }); await overlays(true); console.log(name); };
const scheme = async i => { await m.getByRole('group', { name: '切换方案' }).getByRole('button').nth(i).click(t); await m.waitForTimeout(6000); };
// Visit B and C first so that A is captured after the same camera reset as the others.
await scheme(1); await plate('plate-night-B'); await scheme(2); await plate('plate-night-C'); await scheme(0); await plate('plate-night-A');
const names = await m.getByRole('group', { name: '切换方案' }).getByRole('button').allInnerTexts();
await m.getByRole('button', { name: /日景|夜景/ }).click(t); await m.waitForTimeout(3000);
await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '平面图' }).click(t); await m.waitForTimeout(6000); await plate('plate-plan-real');
await m.getByRole('button', { name: '白模' }).click(t); await m.waitForTimeout(5000); await plate('plate-plan-white');
writeFileSync(tex + 'layout.json', JSON.stringify({ toggle: tb, stage: sb, schemes: names }, null, 1));
console.log(JSON.stringify({ toggle: tb, stage: sb, schemes: names }));
await browser.close();
