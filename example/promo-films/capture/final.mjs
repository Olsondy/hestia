// Final asset capture for both promo films. Run from the repo root: node example/promo-films/capture/final.mjs [e|o]
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const base = 'http://127.0.0.1:3000';
const tex = new URL('../film/public/tex/', import.meta.url).pathname;
const member = JSON.parse(readFileSync('private-data/promo/demo/member.json', 'utf8'));
const only = process.argv[2];
const t = { timeout: 20000 };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const settle = async (page, ms = 800) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(ms); };
const shot = async (page, path, ms) => { await settle(page, ms); await page.screenshot({ path: tex + path, timeout: 180000 }); console.log(path); };
const boxes = (page, map) => page.evaluate(m => Object.fromEntries(Object.entries(m).map(([k, sel]) => { const el = typeof sel === 'string' ? document.querySelector(sel) : null; if (!el) return [k, null]; const r = el.getBoundingClientRect(); return [k, { x: r.x, y: r.y, w: r.width, h: r.height }]; })), map);
const textBox = async (page, locator) => { const b = await locator.first().boundingBox().catch(() => null); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; };
const login = async p => {
  await p.goto(base + '/w/login', { waitUntil: 'networkidle' });
  await p.fill('input[name=email]', member.email); await p.fill('input[name=password]', member.password);
  await p.getByRole('button', { name: '登录' }).click();
  await p.waitForURL(u => !u.pathname.endsWith('/login'), { timeout: 90000 });
};

if (!only || only === 'e') {
  const layout = {};
  // Today page at 4x for the crane close-up.
  const hi = await (await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4, colorScheme: 'light' })).newPage();
  await login(hi); await hi.goto(base + '/w', { waitUntil: 'networkidle' });
  await shot(hi, 'e/today.png', 2500);
  layout.today = {
    row: await textBox(hi, hi.getByText('临水别墅').first()),
    card: await textBox(hi, hi.getByText('请求联系').first()),
    meta: await textBox(hi, hi.getByText(/138 \*+ 8000/).first()),
    recent: await textBox(hi, hi.getByText('最近动态').first()),
    confirmed: await textBox(hi, hi.getByText(/客户确认了方案/).first()),
  };
  await hi.context().close();

  const p = await (await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 3, colorScheme: 'light' })).newPage();
  await login(p); await p.goto(base + '/w/leads', { waitUntil: 'networkidle' });
  await p.getByText('临水别墅').first().click(); await p.waitForURL(/\/w\/leads\/.+/);
  await p.getByRole('tab', { name: '方案', exact: true }).click(t);
  await shot(p, 'e/lead-image.png', 2500);
  layout.lead = {
    view3d: await textBox(p, p.getByRole('button', { name: '3D' })),
    schemeB: await textBox(p, p.getByText(/^B\s*·/).first()),
    tabCustomer: await textBox(p, p.getByRole('tab', { name: '客户与跟进' })),
    tabShare: await textBox(p, p.getByRole('tab', { name: '分享与绑定' })),
  };
  await p.getByRole('button', { name: '3D' }).click(t);
  await p.locator('canvas').first().waitFor({ timeout: 60000 }); await p.waitForTimeout(9000);
  // Orbit: drag across the viewer and grab one page frame per step.
  mkdirSync(tex + 'e/orbit', { recursive: true });
  const N = 48;
  await p.mouse.move(980, 430); await p.mouse.down();
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1); const e = k * k * (3 - 2 * k);
    await p.mouse.move(980 + e * 150, 430 + e * 10, { steps: 2 });
    await p.waitForTimeout(120);
    await p.screenshot({ path: `${tex}e/orbit/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 92, timeout: 180000 });
  }
  await p.mouse.up(); console.log('e/orbit x' + N);
  await shot(p, 'e/lead-3d-a.png', 1500);
  await p.getByText(/^B\s*·/).first().click(t); await shot(p, 'e/lead-3d-b.png', 7000);
  await p.getByRole('tab', { name: '客户与跟进' }).click(t); await shot(p, 'e/lead-customer.png', 2500);
  layout.customer = {
    tag: await textBox(p, p.getByText('请求联系').first()),
    phone: await textBox(p, p.getByText('138 0013 8000').first()),
    note: await textBox(p, p.getByText(/客户请求联系/).first()),
    panel: (await boxes(p, { panel: 'aside' })).panel,
  };
  await p.getByRole('tab', { name: '分享与绑定' }).click(t); await shot(p, 'e/lead-share.png', 2500);
  writeFileSync(tex + 'e/layout.json', JSON.stringify(layout, null, 1));
  console.log(JSON.stringify(layout));
  await p.context().close();
}

if (!only || only === 'o') {
  const m = await (await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 3, colorScheme: 'dark', isMobile: true, hasTouch: true })).newPage();
  await m.goto(`${base}/c/login?next=${encodeURIComponent('/c/projects')}`, { waitUntil: 'networkidle' });
  await m.getByPlaceholder('11 位手机号').fill('13800138000');
  await m.getByRole('button', { name: /获取验证码|重新获取/ }).click(t);
  await m.getByRole('button', { name: '填入' }).click(t);
  await m.getByRole('button', { name: '登录', exact: true }).click(t);
  await m.waitForURL(/projects/, { timeout: 60000 });
  await m.locator('a.project').first().click(t); await m.waitForURL(/\/r\//, { timeout: 60000 });
  await m.locator('.stage').first().waitFor({ timeout: 60000 });
  console.log('request page:', (await m.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300));
  await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '3D' }).click(t);
  const canvas = m.locator('.stage__viewer canvas'); await canvas.waitFor({ timeout: 60000 }); await m.waitForTimeout(9000);
  const cdp = await m.context().newCDPSession(m);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  mkdirSync(tex + 'o/orbit', { recursive: true });
  const N = 60;
  await touch('touchStart', 120, 330);
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1); const e = k * k * (3 - 2 * k);
    await touch('touchMove', 120 + e * 150, 330 + e * 6);
    await m.waitForTimeout(120);
    await m.screenshot({ path: `${tex}o/orbit/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 92, timeout: 180000 });
  }
  await touch('touchEnd', 270, 336); console.log('o/orbit x' + N);
  const layout = { toggle: await textBox(m, m.getByRole('button', { name: /日景|夜景/ })), stage: (await boxes(m, { s: '.stage' })).s };
  const overlays = on => m.evaluate(show => { const c = document.querySelector('.stage__viewer canvas'); document.querySelectorAll('.stage *').forEach(el => { if (el !== c && !el.contains(c)) el.style.visibility = show ? '' : 'hidden'; }); }, on);
  const plate = async name => { await overlays(false); await m.waitForTimeout(300); await m.locator('.stage').first().screenshot({ path: `${tex}o/${name}.png`, timeout: 120000 }); await overlays(true); console.log(name); };
  const scheme = async i => { await m.getByRole('group', { name: '切换方案' }).getByRole('button').nth(i).click(t); await m.waitForTimeout(6000); };
  await shot(m, 'o/day.png', 1200);
  await m.getByRole('button', { name: /日景|夜景/ }).click(t); await shot(m, 'o/night.png', 5000);
  await plate('plate-night-A'); await scheme(1); await plate('plate-night-B'); await scheme(2); await plate('plate-night-C'); await scheme(0);
  await m.getByRole('button', { name: /日景|夜景/ }).click(t); await m.waitForTimeout(3000);
  await m.getByRole('group', { name: '查看方式' }).getByRole('button', { name: '平面图' }).click(t); await shot(m, 'o/plan-real.png', 6000);
  await plate('plate-plan-real');
  await m.getByRole('button', { name: '白模' }).click(t); await shot(m, 'o/plan-white.png', 5000);
  await plate('plate-plan-white');
  writeFileSync(tex + 'o/layout.json', JSON.stringify(layout, null, 1));
  console.log(JSON.stringify(layout));
}
await browser.close();
