// Promo capture: act as the demo customer (targeted share), then capture client and workbench states.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const base = 'http://127.0.0.1:3000';
const out = new URL('./shots/', import.meta.url).pathname;
const member = JSON.parse(readFileSync('private-data/promo/demo/member.json', 'utf8'));
const seed = JSON.parse(readFileSync('private-data/promo/demo/seed.json', 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const say = async (page, name) => console.log(`# ${name} ${page.url().replace(base, '')}\n  ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 360)}`);
const shot = async (page, name, wait = 1500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}${name}.png`, timeout: 120000 }); await say(page, name); };
const step = async (label, fn) => { try { await fn(); } catch (e) { console.log(`! ${label}: ${String(e.message).split('\n')[0]}`); } };

const phone = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 3, colorScheme: 'dark', isMobile: true, hasTouch: true });
const m = await phone.newPage();
await m.goto(`${base}/s/${seed.targeted.code}`, { waitUntil: 'networkidle' });
await m.locator('.stage').first().waitFor({ timeout: 60000 });
await shot(m, 'o-01-image-A', 3000);
await step('view 3D', async () => {
  await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '3D' }).click();
  await m.locator('.stage__viewer canvas').waitFor({ timeout: 60000 }); await shot(m, 'o-02-3d-floor-A', 9000);
  await m.getByRole('group', { name: '切换方案' }).getByRole('button').nth(1).click(); await shot(m, 'o-03-3d-floor-B', 7000);
  await m.getByRole('group', { name: '切换方案' }).getByRole('button').nth(2).click(); await shot(m, 'o-04-3d-floor-C', 7000);
  await m.getByRole('button', { name: '餐厅 · 客厅' }).last().click(); await shot(m, 'o-05-3d-room-C', 7000);
  await m.getByRole('group', { name: '切换方案' }).getByRole('button').nth(0).click(); await shot(m, 'o-06-3d-room-A', 7000);
  await m.getByRole('button', { name: /日景|夜景/ }).click(); await shot(m, 'o-07-3d-room-night', 6000);
  await m.getByRole('button', { name: /日景|夜景/ }).click();
});
await step('plan', async () => {
  await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '平面图' }).click(); await shot(m, 'o-08-plan-real', 6000);
  await m.getByRole('button', { name: '白模' }).click(); await shot(m, 'o-09-plan-white', 5000);
  await m.getByRole('button', { name: '线框' }).click(); await shot(m, 'o-10-plan-wire', 5000);
});
await step('bind + confirm', async () => {
  await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '效果图' }).click();
  await m.getByRole('button', { name: /调整/ }).first().click();
  await m.getByRole('button', { name: '手机号登录' }).click();
  await m.getByPlaceholder('11 位手机号').fill('13800138000');
  await m.getByRole('button', { name: /获取验证码|重新获取/ }).click();
  await m.getByRole('button', { name: '填入' }).click();
  await m.getByRole('button', { name: '登录', exact: true }).click();
  await m.getByRole('heading', { name: '已绑定到你的账号' }).waitFor({ timeout: 60000 }); await shot(m, 'o-11-bound');
  await m.getByRole('link', { name: '查看并调整方案' }).click(); await m.waitForURL(/\/r\//); await shot(m, 'o-12-request', 3000);
  await m.getByRole('link', { name: /确认方案/ }).click(); await m.waitForURL(/confirm/); await shot(m, 'o-13-confirm');
  console.log('confirm controls', (await m.locator('button, label, input, textarea').evaluateAll(els => els.map(e => `${e.tagName}:${(e.innerText || e.placeholder || e.type || '').replace(/\s+/g, ' ').slice(0, 20)}`))).join(' | '));
});
await browser.close();
