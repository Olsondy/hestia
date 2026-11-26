// Owner film room tour: frame-by-frame capture of the real viewer (overview → room → 入户查看 → look around → next room).
// The page clock is stepped 1/30 s per screenshot, so the product's own camera easing is recorded at film frame rate.
// Run from the repo root: DPR=4 node example/promo-films/capture/tour.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
const base = 'http://127.0.0.1:3000';
const out = new URL('../film/public/tex/o/tour/', import.meta.url).pathname;
const seed = JSON.parse(readFileSync('private-data/promo/demo/seed.json', 'utf8'));
const dpr = Number(process.env.DPR ?? 4), ROOMS = (process.env.ROOMS ?? '餐厅 · 客厅,老人房').split(',');
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const tex = new URL('../film/public/tex/o/', import.meta.url).pathname;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
// Opens the share in 3D with the bottom sheet dragged down to its minimum, so the 3D stage fills most of the phone screen.
const open = async scale => {
  const page = await (await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: scale, colorScheme: 'dark', isMobile: true, hasTouch: true })).newPage();
  await page.goto(`${base}/s/${seed.open.code}`, { waitUntil: 'networkidle' });
  await page.locator('.stage').first().waitFor({ timeout: 60000 });
  await page.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '3D' }).click({ timeout: 20000 });
  await page.locator('.stage__viewer canvas').waitFor({ timeout: 60000 }); await page.waitForTimeout(6000);
  const session = await page.context().newCDPSession(page);
  const send = (type, x, y) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const g = await page.locator('button.panel__grip').boundingBox(), gx = g.x + g.width / 2, gy = g.y + g.height / 2;
  await send('touchStart', gx, gy);
  for (let i = 1; i <= 12; i++) { await send('touchMove', gx, gy + i * 10); await page.waitForTimeout(30); }
  await send('touchEnd', gx, gy + 120); await page.waitForTimeout(4000);
  return { page, send };
};
const orbitDrag = async (page, send, each) => {
  await send('touchStart', 120, 330);
  for (let i = 0; i < 60; i++) { const k = i / 59, e = k * k * (3 - 2 * k); await send('touchMove', 120 + e * 150, 330 + e * 6); await each(i); }
  await send('touchEnd', 270, 336);
};
// Pass 1 (6x): the opening orbit, then day and night stills from the pose it ends on.
if (!process.env.TOUR_ONLY) {
  const { page, send } = await open(6);
  mkdirSync(tex + 'orbit', { recursive: true });
  await orbitDrag(page, send, async i => { await page.waitForTimeout(150); await page.screenshot({ path: `${tex}orbit/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 90, timeout: 180000 }); });
  await page.waitForTimeout(2500);
  const toggle = await page.getByRole('button', { name: /日景|夜景/ }).boundingBox(), stage = await page.locator('.stage').first().boundingBox();
  await page.screenshot({ path: tex + 'day.png', timeout: 180000 });
  await page.getByRole('button', { name: /日景|夜景/ }).click({ timeout: 20000 }); await page.waitForTimeout(5000);
  await page.screenshot({ path: tex + 'night.png', timeout: 180000 });
  writeFileSync(tex + 'layout-min.json', JSON.stringify({ toggle, stage }, null, 1)); console.log('min layout', JSON.stringify({ toggle, stage }));
  await page.context().close();
}
// Pass 2: the tour, starting from the same pose.
const { page: m, send: touch } = await open(dpr);
console.log('labels:', await m.locator('.room-label').evaluateAll(els => els.map(el => `${el.getAttribute('aria-label')}${el.hidden ? '(hidden)' : ''}`)).then(a => a.join(' ')));
console.log('rail:', (await m.getByRole('group', { name: '视角' }).getByRole('button').allInnerTexts()).join(' | '));
await orbitDrag(m, touch, () => m.waitForTimeout(30)); await m.waitForTimeout(2500);

await m.clock.install(); await m.clock.pauseAt(Date.now() + 1000);
let n = 0; const marks = [];
const rec = async frames => { for (let i = 0; i < frames; i++) { await m.clock.runFor(1000 / 30); await m.screenshot({ path: `${out}${String(n++).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 90, timeout: 180000 }); } };
const centre = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const tap = async (name, loc) => { const p = await centre(loc); marks.push({ name, frame: n, ...p }); await loc.evaluate(el => el.click()); console.log(name, n, JSON.stringify(p)); };
const drag = async (name, from, to, frames) => {
  marks.push({ name, frame: n, ...from, to, frames });
  await touch('touchStart', from.x, from.y);
  for (let i = 0; i < frames; i++) { const k = (i + 1) / frames, e = k * k * (3 - 2 * k); await touch('touchMove', from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e); await rec(1); }
  await touch('touchEnd', to.x, to.y); console.log(name, n);
};
const rail = m.getByRole('group', { name: '视角' });
await rec(8);
await tap('room', m.locator(`.room-label[aria-label="${ROOMS[0]}"]`)); await rec(30);
await tap('enter', m.locator('.stage__room-enter')); await rec(34);
await drag('look1', { x: 180, y: 300 }, { x: 222, y: 302 }, 60); await rec(12);
// The next room's chip sits off-screen on the rail: slide the rail to it over 10 frames, as a finger swipe would.
const chip = rail.getByRole('button', { name: ROOMS[1], exact: true });
const slide = await chip.evaluate(el => { const r = el.parentElement, a = r.scrollLeft; el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }); const b = r.scrollLeft; r.scrollLeft = a; return { a, b }; });
marks.push({ name: 'rail', frame: n, frames: 10 });
for (let i = 1; i <= 10; i++) { const k = i / 10, e = k * k * (3 - 2 * k); await chip.evaluate((el, x) => { el.parentElement.scrollLeft = x; }, slide.a + (slide.b - slide.a) * e); await rec(1); }
await rec(4);
await tap('next', chip); await rec(34);
await drag('look2', { x: 230, y: 300 }, { x: 190, y: 302 }, 54); await rec(16);
writeFileSync(out + 'marks.json', JSON.stringify({ frames: n, dpr, marks }, null, 1));
console.log('frames', n);
await browser.close();
