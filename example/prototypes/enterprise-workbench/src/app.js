// 企业工作台交互原型（P02）：柔和中性 B 悬浮，浅色 / 深色两套主题。电脑端、演示数据、不接服务端。
// 规则见 docs/design/WEB_UI_DESIGN.md；按将来的 React 组件拆分：Components → Screens → 路由与状态。
import {icon} from '../../client-h5/src/icons.js';
import {stones, stoneById, layoutName, specLabel, villa, facets, facetById, kindName, makeSchemes, checkFinish, maskPhone, softStyles, softById} from '../../client-h5/src/data.js';
import {swatchURL} from '../../client-h5/src/stone.js';
import {renderImage, mountViewer} from '../../client-h5/src/render3d.js';
import {member, followName, followOrder, statusInfo, seedLeads, lastEvent, needsAction, seedAI, aiUsage, supportAgent, seedVisits} from './data.js';

const KEY = 'hestia.enterprise-workbench.v7';
const XP = {gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M21 21l-5-5', spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 17l.7 1.8 1.8.7-1.8.7L19 22l-.7-1.8-1.8-.7 1.8-.7z',
  panel: 'M3 4h18v16H3zM9 4v16', sun: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0', moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'};
const ic = (n, s = 18) => XP[n] ? `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${XP[n]}"/></svg>` : icon(n, s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 1180px)').matches;
const freshDraft = () => ({name: '', note: '', floor: 'f1', facets: ['f1-living', 'f1-dining', 'f1-wall', 's12'], stones: ['yashi', 'shaanna']});
const fresh = () => ({session: true, theme: 'system', role: 'admin', leads: seedLeads(), seq: 8, ui: {}, draft: freshDraft(), login: {email: member.email, error: null}, ai: seedAI(), modelMenu: false, visits: seedVisits()});
let state;
try { state = JSON.parse(localStorage.getItem(KEY) || 'null') || fresh(); } catch { state = fresh(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 隐私模式仅内存 */ } };

// ---------- 路由 ----------
function parse() { const raw = location.hash.replace(/^#/, '') || '/'; const [path, qs] = raw.split('?'); return {path, parts: path.split('/').filter(Boolean), q: Object.fromEntries(new URLSearchParams(qs || ''))}; }
const go = path => { if (location.hash === '#' + path) render(); else location.hash = path; };
let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));

// ---------- 小工具 ----------
const leadById = id => state.leads.find(l => l.id === id);
const when = t => { const m = Math.round((Date.now() - t) / 60e3); if (m < 1) return '刚刚'; if (m < 60) return `${m} 分钟前`; const h = Math.round(m / 60); if (h < 24) return `${h} 小时前`; const d = new Date(t); return `${d.getMonth() + 1} 月 ${d.getDate()} 日`; };
const clock = t => { const d = new Date(t); return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const spacedPhone = p => p.replace(/(\d{3})(\d{4})(\d{4})/, '$1 $2 $3');
const who = l => l.customer ? `${esc(l.customer.name || '客户')} · ${maskPhone(l.customer.phone)}` : '未绑定客户';
const sourceName = l => l.source === 'sample' ? '示例别墅' : l.source === 'dxf' ? `DXF 图纸 · ${esc(l.fileName)}` : `${esc(l.fileName)} · 需辅助转换`;
const confirmed = l => l.events.filter(e => e.kind === 'confirm').at(-1);
const floorsOf = l => villa.floors.filter(fl => l.facets.some(id => facetById[id]?.floor === fl.id));
const finishLine = (fid, fin) => { const f = facetById[fid]; if (!fin) return '未铺石材'; const s = stoneById[fin.stone].name; return f.kind === 'stair' ? `${s} · 整板踏步` : `${s} · ${specLabel(fin.spec)} · ${layoutName[fin.layout]}${fin.border ? ` · ${stoneById[fin.borderStone].name}波打线` : ''}`; };
const kinds = l => (l.kinds || []).map(k => ({floor: '各层地面', wall: '背景墙', stair: '楼梯踏面'}[k])).join('、');
function planSVG(floorId, selected) {
  const fl = villa.floors.find(f => f.id === floorId), s = 100 / 12;
  const sel = new Set(selected.map(id => facetById[id]).filter(f => f && f.floor === floorId).map(f => f.kind === 'wall' ? f.room + ':wall' : f.room));
  return `<svg class="plan-svg" viewBox="-1 -1 ${fl.footprint[0] * s + 2} ${fl.footprint[1] * s + 2}" role="img" aria-label="${fl.name}平面示意">${fl.rooms.map(r => {
    const [x, z, w, d] = r.rect, on = sel.has(r.id);
    const steps = r.stair ? Array.from({length: 6}, (_, i) => `<line x1="${x * s}" x2="${(x + w) * s}" y1="${(z + .4 + i * (d - .8) / 5) * s}" y2="${(z + .4 + i * (d - .8) / 5) * s}"/>`).join('') : '';
    const wall = sel.has(r.id + ':wall') ? `<rect class="pl-wall" x="${(x + w / 2 - 2.1) * s}" y="${z * s}" width="${4.2 * s}" height="${.35 * s}"/>` : '';
    return `<g class="${on ? 'on' : ''}"><rect x="${x * s}" y="${z * s}" width="${w * s}" height="${d * s}"/>${steps}${wall}<text x="${(x + w / 2) * s}" y="${(z + d / 2) * s + 1.3}">${r.name}</text></g>`;
  }).join('')}</svg>`;
}

// ========== Components ==========
// 状态标签：中性底 + 文字；只有需要成员处理的状态用强调色（准则 C4 / C5）
const Tag = (text, act = false) => `<span class="tag${act ? ' tag--act' : ''}">${text}</span>`;
const StatusTag = st => Tag(statusInfo[st][0], ['review', 'assist', 'drafting'].includes(st));
const Note = (kind, title, text) => `<p class="note note--${kind}"${kind === 'danger' ? ' role="alert"' : ''}>${icon(kind === 'danger' ? 'alert' : kind === 'ok' ? 'check' : 'info', 16)}<span><b>${title}</b>${text}</span></p>`;
const Btn = (label, {kind = 'primary', act, k, v, href, sm, grow, lead, disabled, attrs = ''} = {}) => {
  const cls = `btn btn--${kind}${sm ? ' btn--sm' : ''}${grow ? ' btn--grow' : ''}`, inner = `${lead ? ic(lead, sm ? 14 : 16) : ''}${label}`;
  return href && !disabled ? `<a class="${cls}" href="#${href}">${inner}</a>` : `<button class="${cls}"${act ? ` data-act="${act}"` : ''}${k ? ` data-k="${k}"` : ''}${v != null ? ` data-v="${esc(v)}"` : ''}${disabled ? ' disabled' : ''} ${attrs}>${inner}</button>`;
};
const Switch = (on, act, v, label, disabled = false) => `<button class="switch" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-act="${act}" data-v="${esc(v)}"${disabled ? ' disabled' : ''}><i></i></button>`;
const ActionBar = (hint, actions) => `<div class="action-bar"><span class="hint">${hint}</span>${actions}</div>`;
const Steps = (labels, at) => `<ol class="steps-row">${labels.map((t, i) => `<li data-s="${i < at ? 'done' : i === at ? 'now' : 'todo'}"><i>${i < at ? icon('check', 12) : ''}</i>${t}</li>`).join('')}</ol>`;
const isDark = () => document.documentElement.dataset.theme === 'dark' || (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
function TopBar(nav) {
  const counts = state.leads.reduce((n, l) => { const a = needsAction(l); return n + (a.review || a.assist || a.contact || a.apply ? 1 : 0); }, 0), dark = isDark();
  return `<header class="topbar"><a class="brand" href="#/"><span class="brand-mark" aria-label="演示家装企业标志（占位）">标志</span><b>演示家装企业</b></a>
    ${nav === false ? '' : `<nav class="topnav" aria-label="工作台">${[['today', '/', '今日', counts], ['leads', '/leads', '线索'], ['new', '/new', '预置方案'], ['stones', '/stones', '石材与软装']].map(([k, href, t, n]) => `<a href="#${href}"${nav === k ? ' aria-current="page"' : ''}>${t}${n ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</nav>`}
    <div class="topbar__end">${nav === false ? '' : `<label class="search">${ic('search', 15)}<input id="gsearch" placeholder="搜索客户或项目"></label>`}
      <button class="icon-btn" data-act="theme" aria-label="${dark ? '切换到浅色' : '切换到深色'}">${ic(dark ? 'sun' : 'moon', 17)}</button>
      ${state.session && nav !== false && (state.role === 'admin' || readonly()) ? `<a class="icon-btn${nav === 'settings' ? ' icon-btn--on' : ''}" href="#/settings/models" aria-label="企业设置"${nav === 'settings' ? ' aria-current="page"' : ''} title="企业设置">${ic('gear', 17)}</a>` : ''}
      ${state.session && nav !== false ? `${readonly() ? `<span class="member"><span class="member__name">${supportAgent.name} · ${supportAgent.org}</span><span class="tag tag--act">只读</span></span>` : `<span class="member"><span class="member__name">${member.name}</span><span class="avatar" title="${member.name}">顾</span></span>`}<button class="icon-btn" data-act="logout" aria-label="退出登录">${icon('logout', 16)}</button>` : ''}
      <button class="proto-btn" data-act="font" title="对比两种字体规则（审阅用，不属于产品界面）">字体：${fontMode() === 'brand' ? '全部渔阳体（原）' : '标题渔阳体 · 正文系统（新）'}</button>
      <button class="proto-btn" data-act="review">审阅</button></div></header>${state.session && nav !== false && readonly() ? `<div class="support-bar" role="status">${icon('info', 15)}<span><b>平台支持 · 只读</b>你正以超级管理员身份查看本企业的工作台，不能修改方案、发消息或改设置。本次进入已记入企业的访问记录。</span></div>` : ''}`;
}
const Shell = (content, nav) => `${TopBar(nav)}<main id="page">${content}</main>`;

// ========== Screens ==========
// 登录 / 无权访问：效果图铺底，登录面板悬浮
function LoginScreen() {
  const L = state.login;
  return Shell(`<section class="auth"><img data-render="f1" data-demo="1" data-w="1600" data-h="900" alt="">
    <form class="panel" data-form="login"><h1>登录企业工作台</h1><p class="muted" style="margin-top:6px">使用企业邀请时设置的邮箱和密码。工作台不开放注册。</p>
      <label class="field"><span>邮箱</span><input class="input" name="email" type="email" autocomplete="username" value="${esc(L.email)}"></label>
      <label class="field"><span>密码</span><input class="input" name="password" type="password" autocomplete="current-password" placeholder="演示密码：${member.password}"></label>
      ${L.error ? Note('danger', L.error === 'wrong' ? '登录失败' : '无权访问', L.error === 'wrong' ? '邮箱或密码不正确，请检查后重试。' : '这个账号不是本企业的成员。') : ''}
      <button class="btn btn--primary" type="submit">登录</button>
      <p class="muted small" style="margin-top:14px">客户请从企业的 H5 入口用手机号登录。</p></form>
    <span class="auth__caption">示例别墅一层客厅 · 效果图示意</span></section>`, false);
}
function DeniedScreen() {
  return Shell(`<section class="auth"><img data-render="f1" data-demo="1" data-w="1600" data-h="900" alt="">
    <div class="panel"><h1>这个账号不是本企业成员</h1><p class="muted" style="margin-top:8px">企业工作台只对企业成员开放。客户请使用企业的 H5 入口；如需成为成员，请联系企业管理员邀请。</p>
      ${Btn('换一个账号登录', {kind: 'secondary', act: 'logout'})}</div></section>`, false);
}

// 今日
function TodayScreen() {
  const act = state.leads.map(l => [l, needsAction(l)]), n = pred => act.filter(([, a]) => pred(a)).length;
  const list = (pred, line) => { const items = act.filter(([, a]) => pred(a)).map(([l]) => l); return items.length ? `<ul class="todo">${items.map(l => `<li><a href="#/lead/${l.id}"><b>${esc(l.title)}</b><small>${line(l)}</small></a></li>`).join('')}</ul>` : '<p class="todo none">暂无</p>'; };
  const col = (title, count, body) => `<section class="panel"><header class="panel__head"><h2 class="panel__title">${title}</h2><span class="muted small num">${count}</span></header><div class="panel__body">${body}</div></section>`;
  const recent = state.leads.flatMap(l => l.events.map(e => ({...e, l}))).sort((a, b) => b.at - a.at).slice(0, 7);
  return Shell(`<div class="page"><header class="page__head"><div><h1 class="page__title">今日</h1><p class="page__sub">${n(a => a.review || a.assist || a.contact || a.apply)} 件需要处理：客户请求联系的先回电，自动转换的图纸核对后再发布，绑定申请核对身份后批准。</p></div>
      <div class="chips">${Btn('全部线索', {kind: 'secondary', href: '/leads'})}${Btn('预置方案', {href: '/new', lead: 'plus'})}</div></header>
    <div class="page__grid today">
      ${col('请求联系', n(a => a.contact), list(a => a.contact, l => `${who(l)} · ${esc(l.events.find(e => e.kind === 'contact').text.split(' · ')[1] || '')} · ${when(lastEvent(l).at)}`))}
      ${col('待审核与辅助转换', n(a => a.review || a.assist), list(a => a.review || a.assist, l => `${l.status === 'review' ? 'DXF 已自动转换，待核对' : '非 DXF 图纸，需导入户型'} · ${when(l.createdAt)}`))}
      ${col('待批准绑定', n(a => a.apply), list(a => a.apply, l => { const a = l.applications.find(x => x.status === 'pending'); return `${maskPhone(a.phone)} · ${esc(a.note.split('：')[0])} · ${when(a.at)}`; }))}
    </div>
    <section class="panel recent" style="margin-top:16px"><header class="panel__head"><h2 class="panel__title">最近动态</h2><a class="text-link" href="#/leads">全部线索</a></header>
      <div class="panel__body"><ol class="feed">${recent.map(e => `<li><time>${when(e.at)}</time><span><a class="strong" href="#/lead/${e.l.id}">${esc(e.l.title)}</a> · ${esc(e.text)}</span></li>`).join('')}</ol></div></section></div>`, 'today');
}

// 线索列表
const stageOf = l => ['assist', 'review', 'drafting'].includes(l.status) ? 'review' : l.status === 'confirmed' ? 'confirmed' : 'published';
function LeadsScreen(q) {
  const s = q.s || 'all', f = q.f || '', text = (q.t || '').trim();
  let rows = state.leads.filter(l => s === 'all' || stageOf(l) === s);
  if (f === 'contact') rows = rows.filter(l => needsAction(l).contact);
  else if (f === 'apply') rows = rows.filter(l => needsAction(l).apply);
  else if (f === 'todo') rows = rows.filter(l => needsAction(l).review || needsAction(l).assist);
  else if (followOrder.includes(f)) rows = rows.filter(l => l.follow === f);
  if (text) rows = rows.filter(l => (l.customer?.phone || '').includes(text) || (l.customer?.name || '').includes(text) || l.title.includes(text));
  rows.sort((a, b) => lastEvent(b).at - lastEvent(a).at);
  const count = v => state.leads.filter(l => v === 'all' || stageOf(l) === v).length;
  const link = patch => '#/leads?' + new URLSearchParams(Object.entries({s, f, t: text, ...patch}).filter(([, v]) => v && v !== 'all')).toString();
  const quick = [['contact', '请求联系', 'phone', l => needsAction(l).contact], ['todo', '待审核 / 辅助转换', 'file', l => needsAction(l).review || needsAction(l).assist], ['apply', '待批准绑定', 'link', l => needsAction(l).apply]];
  return Shell(`<div class="page"><header class="page__head"><div><h1 class="page__title">线索</h1><p class="page__sub">客户自助提交的需求，以及企业为客户预置并分享的方案。跟进状态只有企业成员能看到。</p></div>${Btn('预置方案', {href: '/new', lead: 'plus'})}</header>
    <div class="quick">${quick.map(([v, t, i, pred]) => `<button class="quick__item" aria-pressed="${f === v}" data-act="nav" data-v="${link({f: f === v ? '' : v})}">${icon(i, 20)}<span><b>${state.leads.filter(pred).length}</b><small>${t}</small></span></button>`).join('')}</div>
    <div class="list-tools"><div class="segmented" role="group" aria-label="状态">${[['all', '全部'], ['review', '待审核'], ['published', '已发布'], ['confirmed', '客户已确认']].map(([v, t]) => `<button aria-pressed="${s === v}" data-act="nav" data-v="${link({s: v})}">${t}<small>${count(v)}</small></button>`).join('')}</div>
      <div class="chips" role="group" aria-label="跟进">${followOrder.map(k => `<button class="chip" aria-pressed="${f === k}" data-act="nav" data-v="${link({f: f === k ? '' : k})}">${followName[k]}</button>`).join('')}</div>
      <label class="search">${ic('search', 15)}<input id="search" placeholder="手机号、称呼或项目名" value="${esc(text)}"></label></div>
    ${rows.length ? `<div class="table" role="table" aria-label="线索列表"><div class="table__head" role="row"><span></span><span>项目 / 客户</span><span>状态</span><span>跟进</span><span>最近动作</span><span></span></div>
      ${rows.map(l => { const a = needsAction(l), e = lastEvent(l); return `<a class="table__row" role="row" href="#/lead/${l.id}">
        <span class="thumb">${l.schemes ? `<img data-render="f1" data-lead="${l.id}" data-w="240" data-h="160" alt="">` : icon('file', 20)}</span>
        <span class="cell-main"><b>${esc(l.title)}</b><small>${who(l)} · ${l.origin === 'member' ? '企业预置' : '客户自助'}</small>${a.contact ? `<em class="flag">${icon('phone', 13)} 请求联系</em>` : ''}${a.apply ? `<em class="flag">${icon('link', 13)} 绑定申请待批准</em>` : ''}</span>
        <span>${StatusTag(l.status)}</span><span class="follow follow--${l.follow}">${followName[l.follow]}</span>
        <span class="cell-event">${esc(e.text)}<small>${when(e.at)}</small></span><span class="chev">${icon('chevron', 16)}</span></a>`; }).join('')}</div>`
      : `<div class="panel" style="margin-top:16px"><div class="empty"><b>没有符合条件的线索</b>换一个筛选条件，或 <a class="text-link" href="#/leads">清空筛选</a></div></div>`}</div>`, 'leads');
}

// 线索详情 = 方案工作台：画面铺满，左侧方案与客户面板、右侧 Agent 助手
// 工作方案 W：当前对话的工作方案在画面上显示的那一版（运行中是正在生成的下一版）；H：临时以只读方式显示历史对话里的某一版
const candidateOf = l => { const A = l.agent, w = A?.work;
  if (A?.draft) return {...A.draft, id: 'W', title: A.draft.title || w?.title || '工作方案', work: true, candidate: true, building: true, n: (w?.versions.length || 0) + 1};
  if (!w?.versions.length) return null;
  const n = Math.min(uiOf(l).ver || w.versions.length, w.versions.length);
  return {...w.versions[n - 1], id: 'W', work: true, candidate: true, n, latest: n === w.versions.length}; };
const peekOf = l => { const p = uiOf(l).peek, v = p && versionOf(l, p.conv, p.n); return v ? {...v, id: 'H', work: false, archived: true, candidate: true, n: p.n} : null; };
const schemesOf = l => [...(l.schemes || []), ...[candidateOf(l), peekOf(l)].filter(Boolean)];
// 对比：key 为 ver:n（当前工作方案的某一版）或 scheme:A（线索方案）
const cmpScheme = (l, key) => { const [k, v] = (key || '').split(':'); return k === 'ver' ? versionOf(l, l.agent?.convId, +v) : (l.schemes || []).find(x => x.id === v) || null; };
function defaultLeft(l, s) { const w = l.agent?.work;
  if (s?.work) return s.n > 1 ? `ver:${s.n - 1}` : w.versions[0].base || `scheme:${l.schemes?.[0]?.id}`;
  return w?.versions.length ? `ver:${w.versions.length}` : `scheme:${(l.schemes || []).find(x => x.id !== s?.id)?.id || 'A'}`; }
const imgAttrs = (l, x) => x.archived ? `data-peek="${l.id}" data-n="${x.n}"` : x.work ? `data-cand="${l.id}" data-n="${x.n}${x.building ? 'b' : ''}"` : x.ver ? `data-ver="${x.ver}"` : `data-lead="${l.id}" data-scheme="${x.id}"`;
function CompareStage(l, cmp, view, ui) {
  const L = cmp.left, R = cmp.right, la = L.work ? `data-ver="${l.id}:${l.agent.convId}:${L.n}"` : `data-lead="${l.id}" data-scheme="${L.id}"`;
  const tags = `<span class="cmp__tag cmp__tag--l">${label(L)}</span><span class="cmp__tag cmp__tag--r">${label(R)}</span>`;
  if (view === '3d') return `<div class="cmp3d"><div class="cmp3d__pane"><div class="stage__3d" data-viewer="${l.id}" data-floor="${ui.floor}" data-side="left" aria-label="${label(L)} 3D"></div><span class="cmp__tag">${label(L)}</span></div>
    <div class="cmp3d__pane"><div class="stage__3d" data-viewer="${l.id}" data-floor="${ui.floor}" data-side="right" aria-label="${label(R)} 3D"></div><span class="cmp__tag">${label(R)}</span></div></div>`;
  return `<div class="cmp" data-cmp style="--split:${ui.split != null ? `${ui.split}%` : 'var(--cx)'}"><img class="cmp__img" data-render="${ui.floor}" ${imgAttrs(l, R)} data-w="1600" data-h="900" alt="${label(R)} 效果图">
    <div class="cmp__left"><img class="cmp__img" data-render="${ui.floor}" ${la} data-w="1600" data-h="900" alt="${label(L)} 效果图"></div>
    <div class="cmp__line"><button type="button" class="cmp__handle" data-cmp-handle aria-label="拖动分割线对比；也可以用左右方向键">${icon('chevron', 14)}</button></div>${tags}</div>`;
}
function CompareBar(l, cmp) {
  const w = l.agent?.work, R = cmp.right, rightKey = R.work ? `ver:${R.n}` : `scheme:${R.id}`;
  const opts = [...(w?.versions || []).map(v => [`ver:${v.n}`, `v${v.n}`]), ...(l.schemes || []).map(x => [`scheme:${x.id}`, `方案 ${x.id}`])].filter(([k]) => k !== rightKey);
  return `<div class="caption cmp-bar"><b>对比</b><span class="cmp-bar__opts" role="radiogroup" aria-label="左边">${opts.map(([k, t]) => `<button class="chip" role="radio" aria-checked="${uiOf(l).cmp.left === k}" data-act="cmp-left" data-v="${k}">${t}</button>`).join('')}</span><span class="cmp-bar__vs">↔ ${label(R)}</span><button type="button" class="text-link" data-act="cmp-exit">退出对比</button></div>`;
}
const uiOf = l => { const u = state.ui[l.id] ||= {}; return Object.assign(u, {scheme: u.scheme || confirmed(l)?.text.match(/方案 (\w)/)?.[1] || 'A', floor: u.floor || 'f1', view: u.view || 'image', tab: u.tab || 'scheme', left: u.left ?? true, agent: u.agent ?? false}); };
function WorkspaceScreen(l) {
  const ui = uiOf(l), list = schemesOf(l), floors = list.length ? floorsOf(l) : [];
  if (narrow() && ui.left && ui.agent) ui.left = false;
  if (floors.length && !floors.some(f => f.id === ui.floor)) ui.floor = floors[0].id;
  if (list.length && !list.some(x => x.id === ui.scheme)) ui.scheme = list[0].id;
  const listed = list.filter(x => !x.archived), s = list.find(x => x.id === ui.scheme), conf = confirmed(l), a = needsAction(l), confId = conf?.text.match(/方案 (\w)/)?.[1];
  const floorName = villa.floors.find(f => f.id === ui.floor).name, view = s ? ui.view : (l.source === 'sample' ? '3d' : 'plan');
  const blocked = l.status === 'assist' ? '图纸完成辅助转换后，才能让 Agent 出方案。' : '';
  const hidden = s && (s.candidate || s.pending), w = l.agent?.work;
  const cmpL = ui.cmp && s && !s.building && !s.archived && l.agent?.status !== 'running' && cmpScheme(l, ui.cmp.left), cmp = cmpL && view !== 'plan' ? {left: cmpL, right: s} : null;
  // 画面
  const media = cmp ? CompareStage(l, cmp, view, ui) : view === 'image' ? `<img class="stage__img"${stageURL ? ` src="${stageURL}"` : ''} data-render="${ui.floor}" ${imgAttrs(l, s)} data-w="1600" data-h="900" alt="${esc(label(s))} 效果图（示意）">`
    : view === '3d' ? `<div class="stage__3d" data-viewer="${l.id}" data-floor="${ui.floor}" aria-label="${floorName} 3D 视图，拖动旋转"></div>`
      : `<div class="stage__plan">${l.status === 'review' ? `<div class="levels">${villa.floors.map(fl => `<figure><div class="plan-box">${planSVG(fl.id, l.facets)}</div><figcaption>${fl.name}</figcaption></figure>`).join('')}</div><p>自动转换的户型 · 核对后生成待审方案</p>` : '<p>图纸需要辅助转换，导入户型并生成方案后在这里显示</p>'}</div>`;
  const name = !s ? '还没有方案' : s.archived ? `历史对话 · 工作方案 v${s.n} · ${esc(s.title)}` : s.work ? `工作方案 v${s.n}${s.building || s.latest ? '' : '（历史版本）'} · ${esc(s.title)}` : `方案 ${s.id} · ${esc(s.title)}`;
  const caption = cmp ? CompareBar(l, cmp) : `<div class="caption"><b>${name}</b><span>${s ? `${s.building ? '生成中 · 客户不可见' : s.archived ? '只读 · 已归档' : s.work ? `客户不可见${adoptedText(w, s.n)}` : hidden ? '客户不可见' : `修订 ${l.revisions?.[s.id] || 1}${s.id === confId ? ' · 客户已确认' : ''}`} · ${floorName} · ${view === 'image' ? '效果图示意' : '拖动旋转'}` : view === '3d' ? '示例别墅 · 未铺石材 · 拖动旋转' : '平面示意'}</span></div>`;
  const toolbar = `<div class="toolbar" role="toolbar" aria-label="画面">
    <button class="tool" aria-pressed="${ui.left}" data-act="left" aria-label="${ui.left ? '收起方案面板' : '打开方案面板'}">${ic('panel', 18)}</button>
    ${floors.length > 1 ? `<span class="toolbar__sep"></span><div class="segmented segmented--bare">${floors.map(f => `<button aria-pressed="${ui.floor === f.id}" data-act="floor" data-v="${f.id}">${f.name}</button>`).join('')}</div>` : ''}
    ${s ? `<span class="toolbar__sep"></span><div class="segmented segmented--bare">${[['image', '效果图', 'image'], ['3d', '3D', 'cube']].map(([v, t, i]) => `<button aria-pressed="${ui.view === v}" data-act="view" data-v="${v}">${ic(i, 15)}${t}</button>`).join('')}</div>` : ''}
    ${s?.work && w?.versions.length > 1 && !s.building ? `<span class="toolbar__sep"></span><div class="segmented segmented--bare" role="radiogroup" aria-label="版本">${w.versions.slice(-5).map(v => `<button role="radio" aria-checked="${v.n === s.n}" aria-pressed="${v.n === s.n}" data-act="ver" data-v="${v.n}"${w.adopted?.n === v.n ? ` title="已采用为方案 ${w.adopted.scheme}"` : ''}>v${v.n}${w.adopted?.n === v.n ? '<i class="ver-dot"></i>' : ''}</button>`).join('')}</div>` : ''}
    ${s && !s.building && !s.archived && listed.length > 1 && view !== 'plan' ? `<button class="tool tool--label" aria-pressed="${!!cmp}" data-act="cmp">${icon('layers', 15)} 对比</button>` : ''}
    <span class="toolbar__sep"></span><button class="tool tool--label" aria-pressed="${ui.agent && !blocked}" data-act="agent"${blocked ? ` disabled title="${blocked}"` : ''}>${ic('spark', 16)} Agent</button></div>`;
  // 左侧面板
  const facetsHere = s ? l.facets.filter(id => facetById[id].floor === ui.floor && s.finishes[id]) : [];
  const soft = s && softById[s.soft];
  const schemeTab = listed.length ? `<ul class="schemes">${listed.map(x => { const fid = l.facets.find(id => x.finishes[id]); return `<li><button class="scheme${x.candidate ? ' scheme--cand' : ''}" aria-pressed="${x.id === s.id}" data-act="scheme" data-v="${x.id}">
        <img class="scheme__thumb" data-render="f1" ${imgAttrs(l, x)} data-w="200" data-h="140" alt="">
        <span class="scheme__main"><b>${x.work ? `工作方案 · ${esc(x.title)}` : `${x.id} · ${esc(x.title)}`}</b><small>${softById[x.soft]?.name || '—'} · ${fid ? stoneById[x.finishes[fid].stone].name : '—'}</small></span>
        <span class="scheme__meta">${x.id === confId ? '客户已确认' : x.work ? (x.building ? Tag('生成中', true) : Tag(`v${w.versions.length}`, true)) : x.pending ? Tag('待审', true) : `修订 ${l.revisions?.[x.id] || 1}`}</span></button></li>`; }).join('')}</ul>
      ${s.origin && l.agent && convById(l.agent, s.origin.conv) ? `<p class="origin">${ic('spark', 14)}<span>来自 Agent 对话 · ${day(s.origin.at || Date.now())}</span><button type="button" class="text-link" data-act="hist-from" data-v="${s.id}">查看对话</button></p>` : ''}
      <section class="sect" style="margin-top:22px"><h3 class="sect__title">${floorName}硬装<small>${s.work ? `工作方案 v${s.n}` : s.archived ? `历史版本 v${s.n}` : `方案 ${s.id}`}</small></h3>${facetsHere.map(id => `<div class="kv"><span>${facetById[id].name}</span><b><i class="sw" style="background-image:url(${swatchURL(s.finishes[id].stone, 32)})"></i>${finishLine(id, s.finishes[id])}</b></div>`).join('') || '<p class="muted small">本层没有铺贴饰面</p>'}</section>
      ${soft ? `<section class="sect"><h3 class="sect__title">软装 · ${soft.name}</h3><p class="muted small">${esc(soft.line)}</p>${villa.floors.find(f => f.id === ui.floor).rooms.map(r => r.name).filter(n => soft.rooms[n]).map(n => `<div class="kv"><span>${n}</span><b>${esc(soft.rooms[n])}</b></div>`).join('')}<div class="palette">${Object.values(soft.palette).map(c => `<i style="background:${c}"></i>`).join('')}</div></section>` : ''}`
    : `<p class="muted">${l.status === 'review' ? '图纸已自动转换，核对后生成待审方案。' : l.status === 'assist' ? '图纸不能自动识别，需要导入整理好的户型。' : '还没有方案。可以打开 Agent 助手，让它在企业目录内出整体方案。'}</p>`;
  const clientTab = `<section class="sect"><div class="kv"><span>客户</span>${l.customer ? `<b class="phone-full">${spacedPhone(l.customer.phone)}</b><small class="muted">${esc(l.customer.name || '未留称呼')} · 已验证手机号</small>` : '<b class="muted">尚未绑定</b>'}</div>
      <div class="kv"><span>户型</span><b>${sourceName(l)}</b></div><div class="kv"><span>饰面</span><b>${l.facets.length ? `${l.facets.length} 处 · ${floorsOf(l).map(f => f.name).join('、')}` : `${kinds(l)}（待确认）`}</b></div>
      <div class="kv"><span>石材</span><b>${l.stones.map(id => stoneById[id].name).join('、')}</b></div><div class="kv"><span>偏好</span><b>${esc(l.prefs)}</b></div>${l.note ? `<div class="kv"><span>说明</span><b>${esc(l.note)}</b></div>` : ''}</section>
    <section class="sect"><h3 class="sect__title">跟进<small>仅企业成员可见</small></h3><div class="segmented segmented--wrap" role="radiogroup" aria-label="跟进状态">${followOrder.map(k => `<button role="radio" aria-checked="${l.follow === k}" data-act="follow" data-v="${k}">${followName[k]}</button>`).join('')}</div>
      <form data-form="note" style="margin-top:10px"><textarea class="input" name="note" rows="2" maxlength="500" placeholder="内部备注，例如：已约周六到店看样。"></textarea><div style="margin-top:8px">${Btn('添加备注', {kind: 'secondary', sm: true, attrs: 'type="submit"'})}</div></form>
      ${l.notes.length ? `<ol class="feed" style="margin-top:8px">${[...l.notes].reverse().map(n => `<li><time>${clock(n.at)}</time><span>${esc(n.text)}<small class="muted">${esc(n.by)}</small></span></li>`).join('')}</ol>` : ''}</section>
    <section class="sect"><h3 class="sect__title">客户动作</h3><ol class="feed">${[...l.events].reverse().map(e => `<li><time>${clock(e.at)}</time><span${e.kind === 'contact' ? ' class="strong"' : ''}>${esc(e.text)}${e.message ? `<q>${esc(e.message)}</q>` : ''}</span></li>`).join('')}</ol></section>`;
  const shareTab = l.origin === 'customer' ? '<p class="muted">客户自助提交的项目属于客户本人，不需要分享与绑定。</p>' : `
    ${l.customer ? `<div class="share"><div class="share__head"><b>主客户 · ${esc(l.customer.name || '客户')}</b>${Btn('解绑', {kind: 'danger', sm: true, act: 'confirm', k: 'unbind', v: l.id})}</div><p class="num">${spacedPhone(l.customer.phone)} · 解绑后客户不能再打开这个项目，可以重新分享给其他人。</p></div>` : ''}
    ${l.applications.filter(x => x.status === 'pending').map(x => `<div class="share"><div class="share__head"><b>绑定申请 · <span class="num">${maskPhone(x.phone)}</span></b>${Tag('待批准', true)}</div><p>${esc(x.note)} · ${when(x.at)}</p>
      <div class="row-actions">${Btn('核对无误，批准绑定', {sm: true, act: 'confirm', k: 'approve', v: `${l.id}:${x.id}`})}${Btn('拒绝', {kind: 'danger', sm: true, act: 'confirm', k: 'reject', v: `${l.id}:${x.id}`})}</div></div>`).join('')}
    ${l.shares.map(sh => `<div class="share"><div class="share__head"><b>${sh.mode === 'phone' ? `定向分享 · <span class="num">${maskPhone(sh.phone)}</span>` : '绑定码分享'}</b>${Tag(sh.status === 'active' ? '有效' : '已撤销')}</div>
      <p>${sh.mode === 'phone' ? '客户用该手机号登录即自动绑定；其他号码只能预览或提交申请。' : `一次性绑定码，${sh.codeExpires ? `有效至 ${sh.codeExpires}` : '48 小时内有效'}。`}链接有效至 <span class="num">${sh.expires}</span>。</p>
      ${sh.status === 'active' ? `<div class="row-actions">${Btn('撤销链接', {kind: 'secondary', sm: true, act: 'confirm', k: 'revoke', v: `${l.id}:${sh.id}`})}</div>` : ''}</div>`).join('')}
    ${!l.shares.length && !l.customer ? '<p class="muted small">还没有分享。</p>' : ''}
    ${l.schemes && l.status === 'published' ? `<div style="margin-top:12px">${Btn('新建分享', {kind: 'secondary', sm: true, act: 'share', v: l.id, lead: 'plus'})}</div>` : ''}
    ${l.history.length ? `<section class="sect"><h3 class="sect__title">记录</h3><ol class="feed">${[...l.history].reverse().map(h => `<li><time>${clock(h.at)}</time><span>${esc(h.text)}</span></li>`).join('')}</ol></section>` : ''}`;
  const foot = s?.archived ? `<span class="hint">历史对话里的版本，只读，不能采用。</span>${Btn('回到当前画面', {kind: 'secondary', grow: true, act: 'peek-close'})}`
    : s?.work ? (s.building ? `<span class="hint">Agent 正在生成 v${s.n}，完成后可以采用。</span>${Btn('采用为待审方案', {grow: true, disabled: true})}`
      : w.adopted?.n === s.n ? `<span class="hint">v${s.n} 已采用为方案 ${w.adopted.scheme}。继续和 Agent 改出新版本后，可以再采用来更新它。</span>${Btn(`查看方案 ${w.adopted.scheme}`, {kind: 'secondary', grow: true, act: 'scheme', v: w.adopted.scheme})}`
        : `<span class="hint">工作方案客户看不到。${w.adopted ? `采用后更新方案 ${w.adopted.scheme}（现在是 v${w.adopted.n}）` : '采用后成为待审方案'}，核对后再发布。</span>${Btn(`采用 v${s.n}`, {grow: true, act: 'confirm', k: 'adopt', v: `${l.id}:${s.n}`})}`)
    : s?.pending ? `<span class="hint">待审方案 ${s.id} 客户看不到。核对效果图与清单后发布。</span>${Btn(`发布方案 ${s.id}`, {grow: true, act: 'confirm', k: 'publishD', v: `${l.id}:${s.id}`})}`
      : l.status === 'review' ? `<span class="hint">图纸自动转换的结果需要核对后才能发布给客户。</span>${Btn('审核并发布', {grow: true, href: `/lead/${l.id}/review`})}`
        : l.status === 'assist' ? `<span class="hint">这份图纸不能自动识别，需要导入整理好的户型。</span>${Btn('辅助转换', {grow: true, href: `/lead/${l.id}/assist`})}`
          : l.origin === 'member' ? (l.schemes ? `<span class="hint">${l.customer ? `已绑定 ${maskPhone(l.customer.phone)}` : '还没有绑定客户。'}</span>${Btn('分享给客户', {grow: true, act: 'share', v: l.id, lead: 'link'})}` : '<span class="hint">让 Agent 出方案，采用并发布后才能分享。</span>')
            : a.contact ? `<span class="hint">客户确认后请求联系，方便时间：下午。</span>${Btn('已回电，标记为已联系', {grow: true, act: 'follow', v: 'contacted'})}` : '';
  const tabs = [['scheme', '方案'], ['client', '客户与跟进'], ['share', '分享与绑定']];
  const left = ui.left ? `<aside class="float float--left" aria-label="方案与客户">
      <header class="float__head"><a class="back" href="#/leads">${icon('back', 16)} 线索</a><h1 class="lead-title">${esc(l.title)}</h1>
        <p class="muted">${StatusTag(l.status)} ${l.origin === 'member' ? '企业预置' : '客户自助'} · ${when(l.createdAt)}${a.contact ? ` · ${Tag('请求联系', true)}` : ''}${a.apply ? ` · ${Tag('绑定申请', true)}` : ''}</p>
        <div class="segmented">${tabs.map(([k, t]) => `<button aria-pressed="${ui.tab === k}" data-act="tab" data-v="${k}">${t}</button>`).join('')}</div></header>
      <div class="float__body">${ui.tab === 'scheme' ? schemeTab : ui.tab === 'client' ? clientTab : shareTab}</div>${foot ? `<footer class="float__foot">${foot}</footer>` : ''}</aside>` : '';
  const agent = ui.agent && !blocked ? AgentPanel(l, s) : '';
  return Shell(`<section class="canvas${ui.left ? ' has-left' : ''}${agent ? ' has-right' : ''}"><div class="stage${s?.building ? ' is-building' : ''}${cmp ? ' is-cmp' : ''}${l.agent?.status === 'running' ? ' is-busy' : ''}">${media}${BusyLayer(l)}</div>${caption}${FocusLayer(l, cmp)}${left}${agent}${toolbar}</section>`, 'leads');
}

// Agent 助手：辅助面板，以当前方案为起点，结果作为候选进入同一画面
const prompts = ['客厅大气一点，二层主卧做新中式', '整体换成轻奢风，地面保持浅色', '客厅地面用爵士白大板'];
// 模型（ADR-0018）：成员只在企业已启用的模型里选；额度用完、模型不可用、企业未开通时如实说明，不模拟结果、不自动换模型
const yuan = cents => `¥${(cents / 100).toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
const usable = () => state.ai.models.filter(m => m.enabled && m.platform === 'ok');
const quotaLeft = () => state.ai.quota == null ? Infinity : state.ai.quota - state.ai.used - state.ai.reserved;
const readonly = () => state.role === 'support';
const pickedModel = A => state.ai.models.find(m => m.id === (A.model || state.ai.defaultModel)) || usable()[0];
function agentBlock(A) {
  if (!usable().length) return 'none';
  if (quotaLeft() <= 0) return 'quota';
  const m = pickedModel(A); return !m || !m.enabled || m.platform !== 'ok' ? 'model' : null;
}
function ModelPick(A, block) {
  if (block === 'none') return '';
  const m = pickedModel(A), bad = block === 'model';
  const menu = state.modelMenu ? `<div class="model-menu" role="listbox" aria-label="选择模型">${usable().map(x => `<button type="button" role="option" aria-selected="${x.id === m?.id}" data-act="model-set" data-v="${x.id}"><span><b>${esc(x.name)}${x.id === state.ai.defaultModel ? '<em>默认</em>' : ''}</b><small><span class="mono">${esc(x.modelId)}</span> · ${esc(x.description)}</small></span>${x.id === m?.id ? icon('check', 14) : ''}</button>`).join('')}
    <p>切换后从下一步起生效</p></div>` : '';
  return `<div class="model-bar">${menu}<button type="button" class="model-pick${bad ? ' model-pick--bad' : ''}" data-act="model-menu" aria-haspopup="listbox" aria-expanded="${state.modelMenu}" aria-label="选择模型，当前：${esc(m?.name || '未选择')}" title="选择模型"><b>${esc(m?.name || '选择模型')}</b>${bad ? '<em>不可用</em>' : ''}${icon('down', 14)}</button></div>`;
}
const Quota = block => block === 'none' ? '' : `<p class="composer-quota${block === 'quota' ? ' danger' : ''}">${block === 'quota' ? '本月额度已用完' : state.ai.quota == null ? '本月额度不限' : `本月剩余 <span class="num">${yuan(quotaLeft())}</span>`}</p>`;
// 输入框：一个整体，上为文字、下为工具条（模型在左、名称完整显示，发送 / 停止在右），额度小字在框下；回车发送，Shift+回车换行
function Composer(l, A, block, s, off) {
  const st = A.status, text = uiOf(l).say || '';
  const hint = s?.archived ? '正在查看历史版本，回到当前画面后再继续' : s?.work ? `基于 v${s.n} 继续调整，例如：背景墙再浅一点` : '描述客户的要求，例如：二层主卧换成轻奢风';
  const act = st === 'running' ? `<button class="composer__send composer__send--stop" type="button" data-act="agent-stop" aria-label="停止" title="停止"><span></span></button>`
    : `<button class="composer__send" type="submit" aria-label="发送" title="发送（回车）"${off || !text.trim() ? ' disabled' : ''}>${icon('send', 16)}</button>`;
  return `<form class="composer${off && st !== 'running' ? ' composer--off' : ''}" data-form="agent"><label class="sr-only" for="agent-text">告诉 Agent 客户的要求</label><textarea id="agent-text" name="text" rows="3" maxlength="300" placeholder="${hint}"${off ? ' disabled' : ''}>${esc(text)}</textarea>
    <div class="composer__bar">${ModelPick(A, block)}${act}</div></form>${Quota(block)}`;
}
// ---------- 对话（ADR-0020 修订）：始终一个窗口，先后多段对话；只有成员点「开始新对话」才结束当前对话，结束后只读、不能恢复。
// 记忆由 Agent 在后台维护，不在界面展示；界面展示的是对话本身和设计过程。
const day = t => { const d = new Date(t); return `${d.getMonth() + 1} 月 ${d.getDate()} 日`; };

// ---------- 设计过程（原型模拟）：每一步对应一次真实的工具调用，带业务引用（饰面、石材、风格、校验位置），画面跟随 Agent 正在处理的地方。
const sec = ms => `${(ms / 1000).toFixed(1)} s`;
const floorFin = (stone, spec, layout) => ({stone, spec, layout, border: true, borderStone: 'heijin'});
function designPlan(text) {
  if (/爵士白/.test(text)) return {title: null, reply: '企业石材库中没有「爵士白」，这一轮没有生成候选。最接近的是雅士白和鱼肚白，鱼肚白有 750×1500 大板。要改用鱼肚白大板吗？', steps: [
    {kind: 'understand', title: '理解要求', sum: '客厅地面 · 爵士白大板', rows: [['范围', '一层客厅地面'], ['要求', '爵士白 · 大板']], facets: ['f1-living'], floor: 'f1', tool: 'read_lead', ms: 800},
    {kind: 'select', title: '选石材', sum: '企业石材库没有「爵士白」', fail: true, facets: ['f1-living'], floor: 'f1', tool: 'search_stones', ms: 900,
      picks: [['no', null, '爵士白', '不在企业石材库，不能用目录外的石材'], ['alt', 'yashi', '雅士白', '白底细灰纹，观感最接近'], ['alt', 'yudu', '鱼肚白', '白底舒展灰纹，有 750×1500 大板']]}]};
  const lux = /轻奢/.test(text);
  const [floorStone, spec, layout, wall, soft, title] = lux ? ['yudu', '750x1500', 'straight', {stone: 'yudu', spec: '1200x2400', layout: 'straight'}, 'luxury', '浅色轻奢']
    : ['yashi', '800x800', 'diagonal', {stone: 'feiwang', spec: '600x1200', layout: 'running'}, 'chinese', '雅致新中式'];
  const tileLine = `${stoneById[floorStone].name} ${specLabel(spec)} ${layoutName[layout]} · 黑金花波打线`;
  return {title, reply: `候选「${title}」已放到画面里：硬装与软装都通过校验，客户看不到。可以继续调整，或在左侧采用为待审方案。`, steps: [
    {kind: 'understand', title: '理解要求', sum: lux ? '整体轻奢 · 地面保持浅色' : '客厅要大气 · 二层主卧新中式', facets: ['f1-living', 'f1-dining', 'f1-wall'], floor: 'f1', tool: 'read_lead', ms: 1100,
      rows: lux ? [['范围', '一层客厅、餐厅地面 · 客厅背景墙 · 全屋软装'], ['要求', '轻奢 · 地面浅色'], ['保留', '二、三层铺贴不动']]
        : [['范围', '一层客厅、餐厅地面 · 客厅背景墙 · 全屋软装'], ['要求', '大气：大规格、深色收边 · 新中式'], ['保留', '二、三层铺贴不动']]},
    {kind: 'select', title: '选石材', sum: lux ? '鱼肚白大板，黑金花只做收边' : '雅士白 + 啡网纹，黑金花收边', facets: ['f1-living', 'f1-dining', 'f1-wall'], floor: 'f1', tool: 'search_stones', ms: 1200,
      picks: lux ? [['ok', 'yudu', '鱼肚白 750×1500', '浅色大板，轻奢常用，规格在供货范围内'], ['ok', 'heijin', '黑金花', '只做波打线，地面仍是浅色'], ['no', 'feiwang', '啡网纹', '深色大面，违背“地面保持浅色”'], ['no', 'huimu', '灰木纹', '木纹偏自然风，和轻奢不搭']]
        : [['ok', 'yashi', '雅士白 800×800', '浅底衬托新中式木色，规格在供货范围内'], ['ok', 'feiwang', '啡网纹 600×1200', '背景墙用深色网纹，呼应实木家具'], ['ok', 'heijin', '黑金花', '只做波打线，给客厅一圈“大气”的边'], ['no', 'shaanna', '莎安娜米黄', '偏暖黄，和红木色相冲']]},
    {kind: 'tile', title: '铺贴', sum: `客厅地面 · ${tileLine}`, facets: ['f1-living'], floor: 'f1', tool: 'check_scheme', ms: 1000, apply: {'f1-living': floorFin(floorStone, spec, layout)},
      rows: [['理由', lux ? '大板直铺缝少，显得干净利落' : '斜铺拉长纵深，波打线让客厅有完整的边界']]},
    {kind: 'tile', title: '铺贴', sum: '餐厅地面 · 与客厅同款，连续铺贴', facets: ['f1-dining'], floor: 'f1', tool: 'check_scheme', ms: 900, apply: {'f1-dining': floorFin(floorStone, spec, layout)}},
    {kind: 'tile', title: '铺贴', sum: `客厅背景墙 · ${stoneById[wall.stone].name} ${specLabel(wall.spec)} ${layoutName[wall.layout]}`, facets: ['f1-wall'], floor: 'f1', tool: 'check_scheme', ms: 900, apply: {'f1-wall': wall}},
    {kind: 'check', title: '校验', sum: '通过 · 1 处提示', facets: ['f1-dining'], floor: 'f1', tool: 'check_scheme', ms: 900, marker: [9.5, 4.8],
      rows: [['冲突', '无'], ['提示', lux ? '餐厅门口大板切出 120 mm 窄条，建议由门口起铺' : '餐厅门口斜铺切出 58 mm 窄条，建议由门口起铺']]},
    {kind: 'furnish', title: '软装', sum: `${softById[soft].name} · 客厅换 5 件，补 2 件陈设`, facets: ['f1-living'], floor: 'f1', tool: 'furnish', ms: 1200, soft,
      rows: [['客厅', softById[soft].rooms.客厅], ['二层主卧', softById[soft].rooms.主卧], ['跳过', '餐厅落地灯放不下，已记为提示']]},
    {kind: 'render', title: '出图', sum: '客厅 · 起居厅 · 茶室', facets: [], floor: 'f1', tool: 'propose_scheme', ms: 1600, renders: ['f1', 'f2', 'f3']},
  ]};
}
const stepFor = (st, status) => ({...st, status});
function applyStep(cand, st) { return {...cand, finishes: {...cand.finishes, ...(st.apply || {})}, soft: st.soft || cand.soft}; }
// 方案的称呼：工作方案的某一版写成 v2，线索方案写成「方案 A」
const label = x => !x ? '空白户型' : x.work || x.archived ? `v${x.n}` : `方案 ${x.id}`;
const sameDesign = (a, b) => !!a && !!b && a.soft === b.soft && JSON.stringify(a.finishes) === JSON.stringify(b.finishes);
const finText = f => !f ? '未铺' : `${stoneById[f.stone].name}${f.spec ? ` ${specLabel(f.spec)}` : ''}${f.layout ? ` ${layoutName[f.layout]}` : ''}`;
function changesOf(a, b) {
  const ids = [...new Set([...Object.keys(a?.finishes || {}), ...Object.keys(b.finishes)])].filter(id => JSON.stringify(a?.finishes?.[id]) !== JSON.stringify(b.finishes[id]));
  return {ids, lines: [...ids.map(id => `${facetById[id].name}：${finText(a?.finishes?.[id])} → ${finText(b.finishes[id])}`), ...(a?.soft !== b.soft ? [`软装：${softById[a?.soft]?.name || '无'} → ${softById[b.soft].name}`] : [])]};
}
// 一轮设计（场景与实时运行共用的确定性结果）：在 base 上按步骤改，得到这一轮的方案
function completedRun(text, base, model = 'GPT-6.2 Sol（经 Magpie 订阅）') {
  const plan = designPlan(text);
  let cand = {title: plan.title, soft: base?.soft || 'modern', finishes: {...(base?.finishes || {})}};
  plan.steps.forEach(st => { cand = applyStep(cand, st); });
  return {plan, msg: {role: 'ai', model, trace: plan.steps.map(st => stepFor(st, st.fail ? 'fail' : 'done')), text: plan.reply}, scheme: plan.title ? cand : null};
}
// 闭环：一段对话围绕一个工作方案；每轮改了方案（写入成功、通过校验、和上一版不同）就自动成为新的一版；采用是唯一的确认
function recordVersion(work, scheme, base, mi, at = Date.now()) {
  const latest = work.versions.at(-1);
  if (latest && sameDesign(latest, scheme)) return {same: latest.n};
  const n = work.versions.length + 1, baseKey = base ? (base.work ? `ver:${base.n}` : `scheme:${base.id}`) : null;
  work.versions = [...work.versions, {n, title: scheme.title, finishes: scheme.finishes, soft: scheme.soft, mi, at, base: baseKey, baseLabel: label(base)}];
  work.title = scheme.title;
  return {n};
}
// 场景用：按顺序跑几轮，每轮基于上一版
function demoConv(l, texts, startMinutesAgo = 50) {
  let base = l.schemes?.[0] || null; const messages = [], work = {title: '', versions: [], adopted: null};
  texts.forEach((t, k) => {
    const at = Date.now() - (startMinutesAgo - k * 8) * 60e3, {msg, scheme} = completedRun(t, base);
    messages.push({role: 'user', text: t});
    if (scheme) {
      const r = recordVersion(work, scheme, base, messages.length, at);
      if (r.same) msg.same = r.same;
      else { msg.result = {n: r.n}; base = {...work.versions[r.n - 1], id: 'W', work: true}; }
    }
    messages.push(msg);
  });
  return {messages, work: work.versions.length ? work : null};
}
const pickMark = {ok: '选用', no: '排除', alt: '可替代'};
// 某段对话里某一版的方案数据（当前对话或历史对话）
const versionOf = (l, convId, n) => { const v = convById(l.agent, convId)?.work?.versions[n - 1]; return v && {...v, id: 'W', work: true}; };
function traceHTML(l, m, ref, mi) {
  const finished = !m.trace.some(st => st.status === 'now'), n = m.result?.n;
  const total = m.trace.filter(st => st.status !== 'todo').reduce((a, st) => a + st.ms, 0);
  const steps = m.trace.map((st, si) => {
    const open = st.status === 'now' || st.status === 'fail' || st.status === 'done' && (['understand', 'select', 'check', 'render'].includes(st.kind) || m.open === si);
    const imgs = st.renders && st.status === 'done' && n;
    const body = !open ? '' : `<div class="trace__body">
      ${st.rows ? st.rows.map(([k, v]) => `<div class="trace__row"><span>${k}</span><b>${esc(v)}</b></div>`).join('') : ''}
      ${st.picks ? `<ul class="trace__picks">${st.picks.map(([mark, id, name, why]) => `<li class="pick pick--${mark}">${id ? `<i class="sw" style="background-image:url(${swatchURL(id, 32)})"></i>` : '<i class="sw sw--none"></i>'}<span><b>${esc(name)}</b><em>${pickMark[mark]}</em><small>${esc(why)}</small></span></li>`).join('')}</ul><p class="trace__note">取舍理由由 Agent 给出</p>` : ''}
      ${st.renders && (st.status !== 'done' || n) ? `<div class="trace__renders">${st.renders.map(f => imgs ? `<img data-render="${f}" data-ver="${l.id}:${ref}:${n}" data-w="192" data-h="128" alt="${villa.floors.find(x => x.id === f).name}效果图">` : '<span class="trace__ph"></span>').join('')}</div>` : ''}
      ${st.status === 'now' && st.kind === 'understand' ? '<p class="trace__note">理解得不对？随时点「停止」，补充后再发。</p>' : ''}</div>`;
    const head = `<b>${st.title}</b><span>${esc(st.sum)}</span>`;
    return `<li class="trace__step is-${st.status}">${st.status === 'todo' ? `<div class="trace__head">${head}</div>` : `<button type="button" class="trace__head" data-act="step-focus" data-v="${ref}:${mi}:${si}"${n ? ` title="在画面中查看 v${n} 的这一步"` : ''}>${head}</button>`}${body}</li>`;
  }).join('');
  const calls = m.trace.filter(st => st.status !== 'todo').length;
  const now = m.trace.find(st => st.status === 'now'), failAt = m.trace.findIndex(st => st.status === 'fail'), stopAt = m.trace.findIndex(st => st.status === 'stopped');
  const state = now ? 'live' : failAt >= 0 ? 'fail' : stopAt >= 0 ? 'stopped' : 'done', open = !!m.expanded;
  const head = now ? `<b>思考中</b><span>${now.title} · ${esc(now.sum)}</span><em class="num">${calls}/${m.trace.length}</em>`
    : failAt >= 0 ? `<b>设计过程</b><span>第 ${failAt + 1} 步未通过 · ${esc(m.trace[failAt].sum)}</span>`
      : stopAt >= 0 ? `<b>设计过程</b><span>在第 ${stopAt + 1} 步停止</span>` : `<b>设计过程</b><span>${m.trace.length} 步 · ${sec(total)}</span>`;
  return `<div class="run run--${state}${open ? ' is-open' : ''}"><button type="button" class="run__head" data-act="trace-toggle" data-v="${ref}:${mi}" aria-expanded="${open}">${dots(state)}${head}${n ? `<em class="ver-tag">v${n}</em>` : ''}${icon('down', 14)}</button>
    <div class="run__wrap"><div class="run__inner"><ol class="trace">${steps}</ol>${finished && !n ? '<p class="trace__note">这一轮没有改动方案，不能在画面中回看。</p>' : ''}</div></div></div>`;
}
// ---------- 处理详情（K06-8 修订）：一轮的调用时间线，从答复顶部的「处理详情」打开右侧抽屉，不再挂在设计过程底部。
// 普通成员：只看时间线（名称、起止、耗时），不能展开；企业管理员：每条可展开，看发给模型的消息、模型返回、工具输入输出；
// 平台支持：另外能看系统指令与模型版本，查看记入访问记录。原型里的调用内容是示意。
const json = v => esc(JSON.stringify(v, null, 2));
const callStatus = {ok: '成功', rejected: '被拒', failed: '失败'};
function callsOf(l, msgs, mi) {
  const m = msgs[mi], ask = msgs[turnOf(msgs, mi)]?.text || '', steps = m.trace.filter(st => st.status === 'done' || st.status === 'fail');
  const lead = {title: l.title, finishes: ['一层客厅地面', '一层餐厅地面', '客厅背景墙'].map(name => ({name, requested: true})), softStyles: softStyles.map(s => s.name)};
  const recs = [], sent = [{role: 'user', content: {lead, baseScheme: '方案 A', memory: '- (1) 客户不喜欢太亮的金色 · 第 1 轮', userMessage: ask}}];
  let t = 0, seq = 0;
  const model = (ms, out) => { const tokens = 4200 + sent.length * 900; recs.push({seq: ++seq, kind: 'model', t, ms, status: 'ok', messages: sent.slice(), out, usage: `输入 ${tokens.toLocaleString()} · 输出 ${(180 + seq * 40)} tokens · ¥${(tokens / 100000 * 2.4).toFixed(2)}`}); t += ms; };
  steps.forEach((st, i) => {
    const input = st.facets?.length ? {finishIds: st.facets, summary: st.sum} : {summary: st.sum};
    model(1300 + (i * 37 % 5) * 220, {toolCalls: [{name: st.tool, input}]});
    const output = st.fail ? {error: st.sum, alternatives: (st.picks || []).filter(p => p[0] === 'alt').map(p => p[2])} : st.picks ? {chosen: st.picks.filter(p => p[0] === 'ok').map(p => p[2])} : st.rows ? Object.fromEntries(st.rows) : {ok: true};
    recs.push({seq: ++seq, kind: 'tool', name: st.tool, modelSeq: seq - 1, t, ms: st.ms, status: st.fail ? 'rejected' : 'ok', input, output, note: st.fail ? st.sum : null}); t += st.ms;
    sent.push({role: 'assistant', toolCall: st.tool}, {role: 'tool', name: st.tool, result: output});
  });
  if (m.text) model(2100, {text: m.text});
  return {recs, total: t};
}
function traceDrawer(l, ref, mi) {
  const c = convById(l.agent, ref), m = c.messages[mi], role = state.role, open = uiOf(l).callOpen;
  const turn = c.messages.slice(0, mi).filter(x => x.role === 'user').length, {recs, total} = callsOf(l, c.messages, mi);
  const block = (label, v) => `<details class="calls__block"><summary><span>${label}</span><small class="num">${JSON.stringify(v).length.toLocaleString()} 字符</small><button type="button" class="text-link" data-act="toast" data-v="已复制">复制</button></summary><pre>${typeof v === 'string' ? esc(v) : json(v)}</pre></details>`;
  const rows = recs.map(r => {
    const name = r.kind === 'model' ? '<b>模型调用</b>' : `<code>${r.name}</code>`, bar = `<i style="left:${r.t / total * 100}%;width:${Math.max(.6, r.ms / total * 100)}%"></i>`;
    const line = `<span class="tl__name">${name}</span><span class="tl__track">${bar}</span><span class="tl__time num">${r.status === 'ok' ? sec(r.ms) : callStatus[r.status]}</span>`;
    const cls = `tl__row tl__row--${r.kind} is-${r.status}`;
    if (role === 'member') return `<li class="${cls}"><div class="tl__line">${line}</div></li>`;
    const detail = r.kind === 'model' ? `<p class="calls__meta">${esc(m.model)} · ${r.usage}</p>${role === 'support' ? block('指令', '你是 Hestia 企业工作台的设计助手，为一条客户线索出整体方案：石材铺贴 + 软装风格。……（系统指令全文）') : ''}${block('发送的消息', r.messages)}${block('可用工具', ['understand', 'search_stones', 'choose_stones', 'set_tiling', 'set_soft_style', 'check_scheme', 'remember', 'forget'])}${block('模型返回', r.out)}${role === 'support' ? block('模型配置与版本', {model: 'gpt-6.2-sol', configurationId: 'cfg-7', instructionsVersion: 'enterprise-loop-3', toolContractVersion: 'lead-tools-2', timeoutMs: 120000, maxOutputTokens: 4096}) : ''}`
      : `<p class="calls__meta">来自第 ${r.modelSeq} 次调用 · call_${r.seq}${r.modelSeq}a</p>${r.note ? `<p class="calls__note">${esc(r.note)}</p>` : ''}${block('输入', r.input)}${block('输出', r.output)}`;
    return `<li class="${cls}"><details${open === r.seq ? ' open' : ''}><summary class="tl__line">${line}</summary><div class="tl__detail">${detail}</div></details></li>`;
  }).join('');
  const models = recs.filter(r => r.kind === 'model').length;
  openDrawer(`<header class="drawer__head"><div><b>处理详情 · 第 ${turn} 轮</b><p class="muted small">${models} 次模型调用 · ${recs.length - models} 次工具调用 · ${sec(total)}</p></div><button class="icon-btn" data-act="close" aria-label="关闭处理详情">${icon('close', 16)}</button></header>
    <div class="drawer__body">${role === 'support' ? '<p class="muted small">平台支持 · 只读 · 本次查看已记入访问记录</p>' : ''}<ol class="tl">${rows}</ol></div>`);
  const visit = readonly() && state.visits[0]?.live ? state.visits[0] : null, page = `处理详情 · 第 ${turn} 轮`;
  if (visit && !visit.pages.includes(page)) visit.pages.push(page);
}

// 思考中的点阵：3×3，运行时斜向波动，结束后静止
const dots = kind => `<span class="dots dots--${kind}" aria-hidden="true">${'<i></i>'.repeat(9)}</span>`;
const adoptedText = (work, n) => n && work?.adopted && work.adopted.n === n ? ` · 已采用为方案 ${work.adopted.scheme}` : '';
// ctx：ref 对话标识、mi 消息序号、live 当前对话、target 从方案追溯到的那一轮
// 模型失败：红色小字 + 文字链接「重新发送」，不再另起按钮
const errHTML = `<p class="msg__err">${ic('alert', 14)}<span>这一轮没有得到有效结果<span class="msg__sep" aria-hidden="true">·</span><button type="button" class="msg__retry" data-act="toast" data-v="演示：按原话重新发送这一轮">重新发送</button></span></p>`;
// 答复下方的一行小字，只在有话要说时出现：改了但没出新版本的原因、停止时仍是哪一版、这一版已采用为哪套方案
const metaText = (m, n, work) => m.stopped != null ? `已停止${m.stopped ? ` · 仍是 v${m.stopped}` : ''}`
  : m.same ? `结果和 v${m.same} 相同` : m.note ? esc(m.note) : adoptedText(work, n).replace(/^ · /, '');
function msgHTML(l, m, ctx) {
  if (m.role === 'user') return `<div class="msg msg--me${ctx.target ? ' msg--target' : ''}">${esc(m.text)}</div>`;
  if (m.role === 'sys') return `<p class="msg msg--sys">${esc(m.text)}</p>`;
  const work = convById(l.agent, ctx.ref)?.work, n = m.result?.n, v = n && work?.versions[n - 1], busy = l.agent.status === 'running';
  const acts = ctx.live && v && !busy ? `<div class="msg__acts">${Btn(`查看 v${n}`, {kind: 'secondary', sm: true, act: 'ver', v: n})}${v.base ? Btn(`和${v.baseLabel}对比`, {kind: 'secondary', sm: true, act: 'cmp-from', v: n}) : ''}${work.adopted?.n === n ? '' : Btn(`采用 v${n}`, {kind: 'secondary', sm: true, act: 'confirm', k: 'adopt', v: `${l.id}:${n}`})}</div>` : '';
  return `<div class="msg msg--ai${m.trace ? ' msg--run' : ''}${ctx.target ? ' msg--target' : ''}">${m.model ? `<div class="msg__by"><small>${esc(m.model)}</small>${m.trace && !m.trace.some(st => st.status === 'now') ? `<button type="button" class="msg__trace" data-act="trace-open" data-v="${ctx.ref}:${ctx.mi}">处理详情</button>` : ''}</div>` : ''}${m.trace ? traceHTML(l, m, ctx.ref, ctx.mi) : ''}${m.text ? `<p>${esc(m.text)}</p>` : ''}${m.issues ? `<ul class="msg__issues">${m.issues.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${m.failed ? errHTML : m.model && metaText(m, n, work) ? `<small class="msg__meta">${metaText(m, n, work)}</small>` : ''}${acts}${ctx.live && m.fallback ? Btn('打开预先出好的演示方案', {kind: 'secondary', sm: true, act: 'agent-fallback', v: l.id}) : ''}</div>`;
}
// 用户消息与其后的回复是同一轮：追溯定位时两条一起高亮
const turnOf = (msgs, mi) => { let u = mi; while (u > 0 && msgs[u].role !== 'user') u--; return u; };
function ChatLog(l, A) {
  const t = uiOf(l).histTurn, ref = A.convId, u = t?.conv === ref ? turnOf(A.messages, t.mi) : -1;
  return A.messages.map((m, i) => msgHTML(l, m, {ref, mi: i, live: true, target: u >= 0 && (i === u || i === t.mi)})).join('');
}
// ---------- 历史对话（面板内视图）：只读，Agent 不再参考；也可以从方案追溯到产出它的那一轮
const convById = (A, id) => !A ? null : id === A.convId ? {id, startedAt: A.startedAt, messages: A.messages, work: A.work, current: true} : (A.past || []).find(p => p.id === id);
const convTitle = c => { const t = c.messages.find(m => m.role === 'user')?.text || '（空对话）'; return t.length > 22 ? t.slice(0, 22) + '…' : t; };
const convOutcome = c => !c.work ? '没有改动方案' : `工作方案 ${c.work.versions.length > 1 ? `v1–v${c.work.versions.length}` : 'v1'}${c.work.adopted ? ` · v${c.work.adopted.n} 已采用为方案 ${c.work.adopted.scheme}` : ' · 未采用'}`;
const span = c => `${day(c.startedAt)}${c.endedAt && day(c.endedAt) !== day(c.startedAt) ? `–${day(c.endedAt)}` : ''}`;
function HistoryPanel(l, A) {
  const ui = uiOf(l), conv = ui.histView !== 'list' && convById(A, ui.histView), past = [...(A.past || [])].reverse();
  const head = conv ? `<button type="button" class="back-link" data-act="hist-list">${icon('back', 14)} 历史对话</button><b class="float__title">${esc(convTitle(conv))}</b><p class="muted">${span(conv)} · 只读 · Agent 不再参考</p>`
    : `<button type="button" class="back-link" data-act="hist-close">${icon('back', 14)} 当前对话</button><b class="float__title">历史对话</b><p class="muted">共 ${past.length} 段 · 只读，不能恢复</p>`;
  const t = ui.histTurn, u = conv && t?.conv === conv.id ? turnOf(conv.messages, t.mi) : -1;
  const body = conv ? conv.messages.map((m, i) => msgHTML(l, m, {ref: conv.id, mi: i, live: false, target: u >= 0 && (i === u || i === t.mi)})).join('')
    : past.length ? `<ul class="hist-list">${past.map(c => `<li><button type="button" class="hist-item" data-act="hist-view" data-v="${c.id}"><span class="hist-item__top"><b>${esc(convTitle(c))}</b><small>${span(c)} · ${c.messages.filter(m => m.role === 'user').length} 轮</small></span>
        <span class="hist-out${c.work?.adopted ? ' hist-out--adopted' : ''}">${convOutcome(c)}</span></button></li>`).join('')}</ul>`
      : '<p class="agent-intro">还没有历史对话。开始新对话后，之前的对话会放在这里。</p>';
  return `<aside class="float float--right" aria-label="Agent 助手 · 历史对话">
    <header class="float__head row"><div>${head}</div><button class="icon-btn" data-act="agent" aria-label="收起 Agent 助手">${icon('close', 16)}</button></header>
    <div class="float__body chat" id="agent-log">${body}</div>
    <div class="agent-foot hist-foot">${Btn('返回当前对话', {kind: 'secondary', grow: true, act: 'hist-close'})}</div></aside>`;
}
function newChatModal(l) {
  const w = l.agent.work;
  openModal(`<h2>开始新对话？</h2><p>当前对话将不再提供给 Agent，新对话从空白开始。${w && !w.adopted ? `这段对话的工作方案（v1–v${w.versions.length}）没有采用，会随对话一起归档，可在历史里查看。` : ''}已采用的方案不受影响。</p><div class="modal-actions">${Btn('取消', {kind: 'secondary', act: 'close'})}${Btn('开始新对话', {act: 'newchat', v: l.id})}</div>`);
}
// 画面加载层：Agent 运行时半透明遮罩 + 进度条 + 当前步骤；不拦截操作，成员仍可拖动或切换楼层
function BusyLayer(l) {
  const A = l.agent, m = A?.status === 'running' && A.messages.findLast(x => x.trace);
  if (!m) return '';
  const now = m.trace.find(st => st.status === 'now'), done = m.trace.filter(st => st.status === 'done').length;
  return `<div class="stage-busy" role="status"><div class="stage-busy__bar"><i style="width:${Math.round((done + (now ? .5 : 0)) / m.trace.length * 100)}%"></i></div>
    <div class="stage-busy__badge">${dots('live')}<b>Agent 正在设计</b>${now ? `<span>${now.title} · ${esc(now.sum)}</span>` : ''}<em class="num">${done + (now ? 1 : 0)}/${m.trace.length}</em></div></div>`;
}
// 画面上的过程浮层：Agent 正在处理（或成员回看、对比）的饰面，在本层平面上高亮；校验提示标在对应位置
function FocusLayer(l, cmp) {
  const A = l.agent, ui = uiOf(l);
  const f = A?.focus || cmp && (() => { const c = changesOf(cmp.left, cmp.right);
    return {floor: ui.floor, facets: c.ids, title: `${label(cmp.left)} → ${label(cmp.right)} 的差别`, sum: c.lines.length ? c.lines.slice(0, 3).join('；') + (c.lines.length > 3 ? ` 等 ${c.lines.length} 处` : '') : '两者没有差别', cmp: true}; })();
  if (!f) return '';
  const fl = villa.floors.find(x => x.id === f.floor), s = 100 / 12;
  const svg = planSVG(f.floor, f.facets).replace('</svg>', f.marker ? `<circle class="pl-mark" cx="${f.marker[0] * s}" cy="${f.marker[1] * s}" r="2.6"/></svg>` : '</svg>');
  const live = A?.status === 'running' && !f.cmp;
  return `<div class="agent-focus${live ? ' is-live' : ''}" role="status"><div class="agent-focus__plan">${svg}</div>
    <div class="agent-focus__text"><small>${live ? `Agent 正在 · ${fl.name}` : f.cmp ? `对比 · ${fl.name}高亮有差别的饰面` : `回看 · ${fl.name}`}</small><b>${esc(f.title)}</b><span>${esc(f.sum)}</span>
    ${live && ui.follow === false ? '<button type="button" class="text-link" data-act="agent-follow">跟随 Agent</button>' : live ? '<em>画面跟随中 · 切换楼层或视图即停止跟随</em>' : ''}</div>
    ${live || f.cmp ? '' : `<button type="button" class="icon-btn" data-act="focus-close" aria-label="关闭回看">${icon('close', 14)}</button>`}</div>`;
}
function AgentPanel(l, s) {
  const A = l.agent ||= {status: 'idle', messages: []}, st = A.status, block = agentBlock(A);
  A.startedAt ||= Date.now(); A.convId ||= 'C' + state.seq++;
  if (A.past?.some(p => !p.id)) A.past = A.past.map((p, i) => p.id ? p : {...p, id: `P${i + 1}`}); // 早期演示数据里的旧对话没有编号
  if (uiOf(l).histView) return HistoryPanel(l, A);
  const prev = A.past?.at(-1);
  const base = !s ? '空白户型' : s.work ? `工作方案 v${s.n}${s.building ? '（生成中）' : s.n < (A.work?.versions.length || 0) ? '（历史版本）' : ''}` : s.archived ? '历史版本（只读）' : `方案 ${s.id} · ${esc(s.title)}`;
  const msgs = A.messages.length ? ChatLog(l, A) : '';
  const blocked = block === 'none' ? Note('hint', '未开通', `本企业还没有可用的模型，Agent 暂时不能出方案，不会模拟结果。${state.role === 'admin' ? '可在<a class="text-link" href="#/settings/models">企业设置</a>里启用模型；没有可启用的模型时请联系我方开通。' : '请联系企业管理员。'}`) + `<div>${Btn('打开预先出好的演示方案', {kind: 'secondary', sm: true, act: 'agent-fallback', v: l.id})}</div>`
    : block === 'quota' ? Note('hint', '本月额度已用完', `新的请求不会发出；已有方案不受影响。${state.role === 'admin' ? '需要增加额度请联系我方。' : '请联系企业管理员。'}`) : '';
  const off = st === 'running' || block === 'none' || block === 'quota' || !!s?.archived;
  return `<aside class="float float--right" aria-label="Agent 助手">
    <header class="float__head row"><div><b class="float__title">${ic('spark', 16)} Agent 助手</b><p class="muted">基于「${base}」继续 · 每改一次自动成为新的一版</p></div><span class="float__acts"><button class="icon-btn" data-act="hist-open" aria-label="历史对话" title="历史对话">${icon('clock', 16)}</button>${readonly() ? '' : `<button class="icon-btn" data-act="newchat-ask" aria-label="开始新对话" title="开始新对话"${!A.messages.length || st === 'running' ? ' disabled' : ''}>${icon('plus', 16)}</button>`}<button class="icon-btn" data-act="agent" aria-label="收起 Agent 助手">${icon('close', 16)}</button></span></header>
    <div class="float__body chat" id="agent-log">${msgs}${!A.messages.length && prev ? `<p class="hist-prev">上一段对话：${esc(convTitle(prev))} · <button type="button" class="text-link" data-act="hist-view" data-v="${prev.id}">查看</button></p>` : ''}${A.messages.length || block === 'none' ? '' : '<p class="agent-intro">说出客户的要求，Agent 在企业石材库与软装目录内出整体方案（硬装 + 软装）。每改一次自动记成新的一版，可以随时切换、对比；满意的版本采用后成为待审方案，客户才可能看到。</p>'}
      ${blocked}${!off && !A.work && !A.messages.length ? `<div class="agent-prompts">${prompts.map(t => `<button class="chip" data-act="agent-say" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}</div>
    <div class="agent-foot">${Composer(l, A, block, s, off)}</div></aside>`;
}
function agentRun(l, text) {
  const A = l.agent ||= {status: 'idle', messages: []};
  const block = agentBlock(A);
  if (block === 'none' || block === 'quota') return;
  A.messages.push({role: 'user', text});
  if (block === 'model') { A.messages.push({role: 'ai', text: `「${pickedModel(A).name}」已不可用（平台已停用），这一步没有执行，方案没有改变。请在下方改选模型后重试，不会自动换用其他模型。`}); return; }
  if (A.forceNoModel) { A.status = 'nomodel'; A.messages.push({role: 'ai', text: `「${pickedModel(A).name}」的服务暂时没有响应，这次请求没有执行，不会模拟结果。可以稍后重试或改选其他模型。`, fallback: true}); return; }
  A.convId ||= 'C' + state.seq++;
  const ui = uiOf(l), shown = schemesOf(l).find(x => x.id === ui.scheme && !x.building && !x.archived);
  const base = shown || (A.work ? versionOf(l, A.convId, A.work.versions.length) : l.schemes?.[0] || null), plan = designPlan(text);
  const m = {role: 'ai', model: pickedModel(A).name, trace: plan.steps.map(st => stepFor(st, 'todo'))};
  A.messages.push(m); Object.assign(A, {status: 'running', stop: false, draft: null}); Object.assign(ui, {follow: true, histTurn: null, cmp: null, peek: null}); state.ai.used += 2860;
  let draft = {title: plan.title, soft: base?.soft || 'modern', finishes: {...(base?.finishes || {})}}, i = 0;
  const follow = st => { A.focus = {floor: st.floor, facets: st.facets, marker: st.marker, title: st.title, sum: st.sum};
    if (ui.follow !== false) Object.assign(ui, {floor: st.floor, view: 'image', ...(A.draft ? {scheme: 'W'} : {})}); };
  const halt = () => { m.trace = m.trace.map((st, k) => k === i ? stepFor(st, 'stopped') : st);
    m.stopped = A.work?.versions.length || 0; Object.assign(A, {status: 'idle', focus: null, stop: false, draft: null});
    if (ui.scheme === 'W' && !A.work) ui.scheme = base?.id && !base.work ? base.id : l.schemes?.[0]?.id || 'A'; save(); render(); };
  const finish = () => {
    Object.assign(m, {text: plan.reply});
    if (plan.title) {
      const work = A.work ||= {title: plan.title, versions: [], adopted: null}, r = recordVersion(work, draft, base, A.messages.indexOf(m));
      if (r.same) m.same = r.same;
      else { m.result = {n: r.n}; Object.assign(ui, {scheme: 'W', ver: null, view: 'image', tab: 'scheme'}); if (!narrow()) ui.left = true; }
    }
    if (!A.work && ui.scheme === 'W') ui.scheme = l.schemes?.[0]?.id || 'A';
    Object.assign(A, {status: 'idle', focus: null, draft: null}); save(); render(); };
  const tick = () => {
    if (A.stop) return halt();
    const st = m.trace[i]; m.trace[i] = stepFor(st, 'now'); follow(st); save(); render();
    setTimeout(() => {
      if (A.stop) return halt();
      if (st.apply || st.soft) { draft = applyStep(draft, st); A.draft = draft; if (ui.follow !== false) Object.assign(ui, {scheme: 'W', ver: null}); }
      m.trace[i] = stepFor(st, st.fail ? 'fail' : 'done'); i++;
      if (st.fail || i >= m.trace.length) finish(); else tick();
    }, st.ms);
  };
  setTimeout(tick, 300);
}

// 审核发布（DXF 待审核）
function ReviewScreen(l) {
  const stage = l.stage || 'converted', at = {converted: 1, generating: 1, ready: 2}[stage];
  let body;
  if (stage === 'converted') body = `<section class="panel"><header class="panel__head"><h2 class="panel__title">自动转换结果</h2><span class="muted small">${l.convert.levels} 层 · ${l.convert.finishes} 处可铺贴饰面 · ${l.convert.scale}</span></header>
      <div class="panel__body"><div class="levels">${villa.floors.map(fl => `<figure><div class="plan-box">${planSVG(fl.id, l.facets)}</div><figcaption>${fl.name} · 深色为派生的铺贴饰面</figcaption></figure>`).join('')}</div>
      ${l.convert.hints.map(h => Note('hint', '请核对', esc(h))).join('')}<p class="muted small" style="margin-top:12px">核对无误后生成待审方案：系统按房间派生地面与楼梯饰面，用客户选择的石材按规则生成 3 个方案并出图。客户在发布前看不到这些方案。</p></div></section>`;
  else if (stage === 'generating') body = `<section class="panel"><div class="empty"><b>正在生成待审方案</b>排版、校验并后台出图 · 每张约 1–2 分钟（原型中加速）<div class="bar-progress" style="max-width:360px;margin:16px auto 0"><i></i></div></div></section>`;
  else { const hints = l.schemes.map(sc => Object.entries(sc.finishes).flatMap(([id, fin]) => checkFinish(id, fin)));
    body = `<div class="page__head" style="margin-bottom:12px"><h2 class="panel__title">待审方案 <span class="muted small">只有企业成员可见</span></h2>${Btn('重新生成', {kind: 'secondary', sm: true, act: 'regen', v: l.id})}</div>
      <div class="review-grid">${l.schemes.map((sc, i) => `<article class="panel review-card"><img data-render="f1" data-lead="${l.id}" data-scheme="${sc.id}" data-w="720" data-h="540" alt="方案 ${sc.id} 效果图（示意）">
        <div class="panel__body"><b>${sc.id} · ${esc(sc.title)}</b><p>${esc(sc.line)}</p><ul class="hint-lines">${hints[i].length ? hints[i].map(h => `<li class="hint-line hint-line--${h.level === 'conflict' ? 'danger' : 'hint'}">${icon(h.level === 'conflict' ? 'alert' : 'info', 14)}<span><b>${h.level === 'conflict' ? '冲突' : '提示'}</b>${esc(h.text)}</span></li>`).join('') : `<li class="hint-line">${icon('check', 14)}<span><b>排版校验通过</b></span></li>`}</ul></div></article>`).join('')}</div>`; }
  return Shell(`<div class="page"><a class="back" href="#/lead/${l.id}">${icon('back', 16)} 返回方案工作台</a>
    <header class="page__head" style="margin-top:12px"><div><h1 class="page__title">审核 ${esc(l.fileName)}</h1><p class="page__sub">${l.reviewReason}。为避免尺寸或饰面边界不准确的方案误导客户，核对后再发布。</p></div></header>
    <div class="flow"><aside class="panel"><div class="panel__body" style="padding-top:16px">${Steps(['图纸已转换', '生成待审方案', '核对效果图与提示', '发布给客户'], at)}
      <section class="sect"><div class="kv"><span>客户</span><b>${who(l)}</b></div><div class="kv"><span>石材</span><b>${l.stones.map(id => stoneById[id].name).join('、')}</b></div><div class="kv"><span>偏好</span><b>${esc(l.prefs)}</b></div></section></div></aside>
      <div>${body}</div></div></div>
    ${ActionBar(stage === 'converted' ? '转换结果有误时，可改为辅助转换：导入整理好的户型。' : stage === 'generating' ? '出图完成后可以发布。' : '只发布通过排版校验的方案；有「提示」的方案可以发布。',
      stage === 'converted' ? `${Btn('改为辅助转换', {kind: 'secondary', href: `/lead/${l.id}/assist`})}${Btn('生成待审方案', {act: 'generate', v: l.id})}` : stage === 'generating' ? Btn('发布给客户', {disabled: true}) : Btn('发布给客户', {act: 'confirm', k: 'publish', v: l.id}))}`, 'leads');
}

// 辅助转换
function AssistScreen(l) {
  const st = l.assistStage || 'waiting', at = {waiting: 2, validating: 2, invalid: 2, valid: 3}[st];
  const drop = st === 'waiting' ? `<div class="drop">${icon('upload', 24)}<b>拖入或选择户型文件</b><span class="small">HouseSpec（JSON，单位毫米），包含楼层、墙体、门窗与楼梯；导入后先校验，再派生铺贴饰面</span>
      <div class="row-actions">${Btn('使用演示户型文件', {kind: 'secondary', sm: true, act: 'assist', v: 'ok'})}${Btn('演示校验失败', {kind: 'secondary', sm: true, act: 'assist', v: 'bad'})}</div></div>`
    : st === 'validating' ? `<div class="drop"><b>正在校验户型…</b><div class="bar-progress" style="width:300px"><i></i></div></div>`
      : st === 'invalid' ? `${Note('danger', '户型未通过校验', '二层楼梯开洞与楼梯位置不一致；三层外墙未闭合（东北角缺 0.4 m）。修正后重新导入。')}<div style="margin-top:12px">${Btn('重新导入', {kind: 'secondary', sm: true, act: 'assist', v: 'reset'})}</div>`
        : `${Note('ok', '户型校验通过', '3 层 · 墙体闭合 · 楼梯与开洞对齐 · 派生 8 处地面与楼梯饰面')}<div class="levels" style="margin-top:14px">${villa.floors.map(fl => `<figure><div class="plan-box">${planSVG(fl.id, ['f1-living', 'f1-dining', 'f1-foyer', 's12', 'f2-lounge', 's23', 'f3-tea', 'f3-hall'])}</div><figcaption>${fl.name}</figcaption></figure>`).join('')}</div>`;
  return Shell(`<div class="page"><a class="back" href="#/lead/${l.id}">${icon('back', 16)} 返回方案工作台</a>
    <header class="page__head" style="margin-top:12px"><div><h1 class="page__title">辅助转换图纸</h1><p class="page__sub">「${esc(l.fileName)}」不能自动识别。由企业按图纸整理户型（墙体、门窗、楼层与楼梯），导入后再按同样的规则出方案。</p></div></header>
    <div class="flow"><aside class="panel"><div class="panel__body" style="padding-top:16px">${Steps(['下载客户图纸', '整理户型', '导入户型', '生成待审方案'], at)}
      <section class="sect"><div class="kv"><span>客户</span><b>${who(l)}</b></div><div class="kv"><span>范围</span><b>${kinds(l)}</b></div><div class="kv"><span>说明</span><b>${esc(l.note || '—')}</b></div></section></div></aside>
      <div class="page__grid" style="margin-top:0">
        <section class="panel"><header class="panel__head"><h2 class="panel__title">客户图纸</h2></header><div class="panel__body" style="display:flex;align-items:center;gap:12px">${icon('file', 20)}<b style="font-weight:500">${esc(l.fileName)}</b>${Btn('下载原图', {kind: 'secondary', sm: true, act: 'toast', v: '原型操作：下载客户上传的原始图纸'})}</div></section>
        <section class="panel"><header class="panel__head"><h2 class="panel__title">导入整理好的户型</h2></header><div class="panel__body">${drop}</div></section></div></div></div>
    ${ActionBar('生成后进入审核：核对效果图，再发布给客户。', Btn('生成待审方案', {act: 'assist-generate', v: l.id, disabled: st !== 'valid'}))}`, 'leads');
}

// 预置方案
function NewScreen() {
  const d = state.draft, floorFacets = facets.filter(f => f.floor === d.floor), count = fl => d.facets.filter(id => facetById[id].floor === fl).length;
  return Shell(`<div class="page"><header class="page__head"><div><h1 class="page__title">预置方案</h1><p class="page__sub">在示例别墅上选择饰面和石材，按规则生成 3 个方案，或交给 Agent 出整体方案。生成后分享给客户：指定手机号，或给一次性绑定码。</p></div></header>
    <div class="compose"><aside class="panel"><div class="panel__body" style="padding-top:4px">
        <label class="field"><span>方案名称</span><input class="input" id="dname" maxlength="40" placeholder="例如：临水别墅 · 企业预置方案" value="${esc(d.name)}"></label>
        <label class="field"><span>内部说明（选填）</span><textarea class="input" id="dnote" rows="3" maxlength="200" placeholder="例如：客户上周到店，偏好暖色。">${esc(d.note)}</textarea></label></div></aside>
      <div class="page__grid" style="margin-top:0">
        <section class="panel"><header class="panel__head"><h2 class="panel__title">饰面 <span class="muted small num">已选 ${d.facets.length} 处</span></h2>
          <div class="segmented" role="group" aria-label="楼层">${villa.floors.map(fl => `<button aria-pressed="${fl.id === d.floor}" data-act="dfloor" data-v="${fl.id}">${fl.name}<small>${count(fl.id)}</small></button>`).join('')}</div></header>
          <div class="panel__body facet-pick"><div class="plan-box">${planSVG(d.floor, d.facets)}</div>
            <div>${floorFacets.map(f => `<button class="facet" aria-pressed="${d.facets.includes(f.id)}" data-act="dfacet" data-v="${f.id}"><span class="check">${icon('check', 13)}</span><span><b>${f.name}</b><small>${kindName[f.kind]} · ${f.kind === 'stair' ? `${f.steps} 级踏步` : `${f.size[0]} × ${f.size[1]} m`}</small></span></button>`).join('')}</div></div></section>
        <section class="panel"><header class="panel__head"><h2 class="panel__title">石材 <span class="muted small">最多 3 款，按顺序优先使用</span></h2><span class="muted small">示意素材</span></header>
          <div class="panel__body"><div class="stone-grid">${stones.map(s => { const n = d.stones.indexOf(s.id) + 1; return `<button class="stone-pick" aria-pressed="${n > 0}" data-act="dstone" data-v="${s.id}"><img src="${swatchURL(s.id, 240)}" alt="">${s.name}${n ? `<i>${n}</i>` : ''}</button>`; }).join('')}</div></div></section></div></div></div>
    ${ActionBar('生成后先在方案工作台查看效果图，再分享。', `${Btn('交给 Agent 出方案', {kind: 'secondary', act: 'create', k: 'agent', lead: 'spark', disabled: !d.facets.length})}${Btn('按规则生成方案', {act: 'create', disabled: !(d.facets.length && d.stones.length)})}`)}`, 'new');
}

// 石材与软装
function StonesScreen() {
  const meta = {yashi: ['抛光', '600–1500', 1], yudu: ['抛光', '600–1500', 1], shaanna: ['抛光', '300–1200', 2], huimu: ['哑光', '200–1200', 1], feiwang: ['抛光', '300–1200', 1], heijin: ['抛光', '200–800', 1]};
  return Shell(`<div class="page"><header class="page__head"><div><h1 class="page__title">石材与软装</h1><p class="page__sub">客户在 H5 只能从这里的石材与软装风格中选择，Agent 也只在这个范围内出方案。贴图与家具均为示意素材；下架的版本不再出现在客户的选择里，已用它的方案保留原样。</p></div></header>
    <h2 class="panel__title" style="margin-top:28px">石材 <span class="muted small">${stones.length} 款在售</span></h2>
    <div class="catalog" style="margin-top:12px">${[...stones, {id: 'shaanna', name: '莎安娜米黄', retired: true}].map(s => { const [surface, size, v] = meta[s.id]; return `<article class="panel cat-card${s.retired ? ' retired' : ''}"><img src="${swatchURL(s.id, 240)}" alt=""><div><b>${s.name}</b> ${s.retired ? Tag('已下架 · 版本 1') : ''}
      <dl><dt>表面</dt><dd>${surface}</dd><dt>规格</dt><dd class="num">${size} mm</dd><dt>纹理</dt><dd>${esc(stoneById[s.id].note || '—')}</dd><dt>版本</dt><dd>${s.retired ? '1' : `${v} · 在售`}</dd></dl></div></article>`; }).join('')}</div>
    <h2 class="panel__title" style="margin-top:32px">软装风格 <span class="muted small">按房间给出家具组合与配色 · 版本 1 · 示意素材</span></h2>
    <div class="catalog" style="margin-top:12px">${softStyles.map(st => `<article class="panel cat-card"><div class="soft-swatch">${Object.values(st.palette).slice(0, 4).map(c => `<i style="background:${c}"></i>`).join('')}</div><div><b>${st.name}</b><p class="muted small" style="margin-top:2px">${esc(st.line)}</p>
      <dl>${Object.entries(st.rooms).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div></article>`).join('')}</div></div>`, 'stones');
}

// 企业设置（ADR-0018）：只有企业管理员可见；模型由平台分配，企业只能启用、停用、设默认；额度与并发由平台设置
const SettingsNav = cur => `<div class="segmented segmented--fit" role="tablist" aria-label="设置">${[['models', '模型'], ['usage', '用量'], ['access', '访问记录']].map(([k, t]) => `<button role="tab" aria-selected="${cur === k}" aria-pressed="${cur === k}" data-act="nav" data-v="/settings/${k}">${t}</button>`).join('')}</div>`;
function SettingsShell(cur, body) {
  if (state.role !== 'admin' && !readonly()) return Shell(`<div class="page"><div class="empty"><b>只有企业管理员可以查看设置</b>需要启用模型或查看用量，请联系企业管理员。</div></div>`, 'settings');
  return Shell(`<div class="page"><header class="page__head"><div><h1 class="page__title">企业设置</h1><p class="page__sub">${readonly() ? '平台支持只读查看，不能修改。' : '只有企业管理员能看到这里。'}</p></div></header>
    <div class="list-tools">${SettingsNav(cur)}</div>${body}</div>`, 'settings');
}
function QuotaPanel() {
  const ai = state.ai, free = ai.quota == null, left = quotaLeft(), pct = ai.quota ? Math.min(100, Math.round((ai.used + ai.reserved) / ai.quota * 100)) : 0;
  return `<section class="panel"><div class="panel__head"><h2 class="panel__title">本月额度</h2><span class="small muted num">${free ? '不限' : yuan(ai.quota)}</span></div><div class="panel__body">
    <dl class="ledger"><div><dt>已用</dt><dd class="num">${yuan(ai.used)}</dd></div><div><dt>预占中</dt><dd class="num">${yuan(ai.reserved)}</dd></div><div><dt>剩余</dt><dd class="num${left <= 0 ? ' danger' : ''}">${free ? '不限' : yuan(Math.max(0, left))}</dd></div></dl>
    ${free ? '<p class="small muted">本企业的额度不设上限，只统计用量，不会因额度停止。</p>' : `<span class="meter${left <= 0 ? ' meter--full' : ''}" role="img" aria-label="已用 ${pct}%"><i style="width:${pct}%"></i></span>`}
    <p class="small muted" style="margin-top:12px">同时运行的 Agent 任务最多 <span class="num">${ai.concurrency}</span> 个，超过时排队。额度、并发与可用模型由我方设置，需要调整请联系我方。额度用完后新的请求不会发出，已有方案不受影响。</p></div></section>`;
}
function SettingsModelsScreen() {
  const ai = state.ai;
  const rows = ai.models.map(m => { const off = m.platform !== 'ok', isDefault = m.id === ai.defaultModel;
    return `<li class="model-row${off ? ' model-row--off' : ''}"><div class="model-row__main"><b>${esc(m.name)}</b>${isDefault ? Tag('默认') : ''}${off ? Tag('平台已停用', true) : ''}<small><span class="mono">${esc(m.modelId)}</span> · ${esc(m.description)}</small></div>
      <div class="model-row__actions">${m.enabled && !isDefault && !off && !readonly() ? Btn('设为默认', {kind: 'secondary', sm: true, act: 'ai-default', v: m.id}) : ''}${Switch(m.enabled && !off, 'ai-toggle', m.id, `启用「${m.name}」`, off || readonly())}</div></li>`; }).join('');
  return SettingsShell('models', `<div class="settings-grid"><section class="panel"><div class="panel__head"><h2 class="panel__title">可用模型</h2><span class="small muted">${usable().length} 个已启用</span></div><div class="panel__body">
    ${ai.models.length ? `<ul class="model-list">${rows}</ul>` : '<div class="empty"><b>还没有开通模型</b>请联系我方开通，开通后会出现在这里。</div>'}
    <p class="small muted" style="margin-top:12px">成员在 Agent 助手里只能选择已启用的模型，默认选中「默认」模型。停用某个模型后，正在用它的任务会在当前一步结束后停止，已有成果保留。</p></div></section>
    ${QuotaPanel()}</div>`);
}
function SettingsUsageScreen(q) {
  const month = q.m || '2026-11', by = q.by || 'member', rows = aiUsage[month]?.[by] || [];
  const tk = n => n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : `${(n / 1e3).toFixed(1)}K`, total = rows.reduce((a, r) => [a[0] + r[1], a[1] + r[2], a[2] + r[3], a[3] + r[4]], [0, 0, 0, 0]);
  const line = (name, c, i, o, cost, cls = '') => `<div class="table__row table__row--static ${cls}"><span class="cell-main"><b>${esc(name)}</b></span><span class="num">${c.toLocaleString('zh-CN')}</span><span class="num">${tk(i)}</span><span class="num">${tk(o)}</span><span class="num strong">${yuan(cost)}</span></div>`;
  const seg = (opts, v, k, label) => `<div class="segmented segmented--fit" role="radiogroup" aria-label="${label}">${opts.map(([x, t]) => `<button role="radio" aria-checked="${x === v}" data-act="ai-usage" data-k="${k}" data-v="${x}">${t}</button>`).join('')}</div>`;
  return SettingsShell('usage', `<div class="list-tools">${seg([['2026-11', '2026 年 11 月'], ['2026-10', '10 月']], month, 'm', '月份')}${seg([['member', '按成员'], ['model', '按模型']], by, 'by', '汇总方式')}<span class="small muted" style="margin-left:auto">合计 <span class="num">${yuan(total[3])}</span></span></div>
    <div class="table table--ai"><div class="table__head"><span>${by === 'member' ? '成员' : '模型'}</span><span>调用次数</span><span>输入 token</span><span>输出 token</span><span>金额</span></div>
    ${rows.map(r => line(...r)).join('')}${line('合计', ...total, 'table__total')}</div>
    <p class="small muted" style="margin-top:12px">金额按每次调用当时的单价折算，用于和我方结算；单价不在这里显示。</p>`);
}
function SettingsAccessScreen() {
  const rows = state.visits.map(v => `<div class="table__row table__row--static"><span class="num small muted">${clock(v.at)}</span><span class="small">${esc(v.who)} · 平台支持</span><span class="small">${v.pages.map(esc).join('、')}</span></div>`).join('');
  return SettingsShell('access', `<div class="table table--access"><div class="table__head"><span>进入时间</span><span>人员</span><span>查看了</span></div>${rows || '<div class="empty"><b>还没有访问记录</b>我方平台支持进入本企业工作台时会记在这里。</div>'}</div>
    <p class="small muted" style="margin-top:12px">我方平台支持排查问题时可以只读查看本企业的工作台，不能修改方案、发消息或改设置。每次进入都记在这里，不能删除。</p>`);
}

// ---------- 弹层 ----------
const modal = () => document.querySelector('#modal');
function openModal(html) { const m = modal(); m.className = 'modal'; m.innerHTML = `<div class="modal-body" tabindex="-1">${html}</div>`; if (!m.open) m.showModal(); m.querySelector('.modal-body').focus(); }
function openDrawer(html) { const m = modal(); m.className = 'modal modal--drawer'; m.innerHTML = html; if (!m.open) m.showModal(); m.querySelector('.drawer__body')?.focus(); }
const closeModal = () => { if (modal().open) modal().close(); };
function shareModal(id, mode = 'phone', days = 30) {
  openModal(`<h2>分享给客户</h2><p>分享链接只能预览。客户要调整和确认，需要用手机号登录并按下面的方式绑定。</p>
    <h3>绑定方式</h3><div class="segmented" role="radiogroup">${[['phone', '定向手机号（推荐）'], ['code', '一次性绑定码']].map(([v, t]) => `<button role="radio" aria-checked="${mode === v}" data-act="share-mode" data-v="${id}:${v}:${days}">${t}</button>`).join('')}</div>
    ${mode === 'phone' ? `<label class="field"><span>客户手机号</span><input class="input num" id="sphone" inputmode="numeric" maxlength="11" placeholder="11 位手机号"></label><p class="muted small" style="margin-top:8px">客户用这个号码登录即自动绑定；其他号码打开只能预览，可以提交绑定申请。</p>`
      : '<p class="muted small" style="margin-top:12px">生成 6 位绑定码，48 小时内有效、只能使用一次、错误 5 次锁定。请通过电话或微信单独告诉客户。</p>'}
    <h3>链接有效期</h3><div class="chips">${[30, 60, 90].map(n => `<button class="chip" aria-pressed="${days === n}" data-act="share-mode" data-v="${id}:${mode}:${n}">${n} 天</button>`).join('')}</div>
    <div class="modal-actions">${Btn('取消', {kind: 'secondary', act: 'close'})}${Btn('生成分享', {act: 'share-create', v: `${id}:${mode}:${days}`})}</div>`);
}
function onceModal(link, code, phone) {
  openModal(`<h2>分享已生成</h2><p>链接${code ? '和绑定码' : ''}只显示这一次，关闭后不能再查看。请现在复制，${code ? '绑定码通过电话或微信单独告诉客户。' : `发给 ${maskPhone(phone)}。`}</p>
    <dl class="once"><div><dt>链接</dt><code>${link}</code>${Btn('复制', {kind: 'secondary', sm: true, act: 'copy', v: link})}</div>${code ? `<div><dt>绑定码</dt><span class="code">${code}</span>${Btn('复制', {kind: 'secondary', sm: true, act: 'copy', v: code})}</div>` : ''}</dl>
    <div class="modal-actions">${Btn('我已复制', {act: 'close'})}</div>`);
}
const confirms = {
  publish: ['发布给客户？', '客户会在 H5 看到通过校验的方案，可以调整和确认。发布后不能撤回为待审核。', '发布'],
  publishD: ['发布这个方案？', '客户会在 H5 看到这个方案，可以调整和确认。发布后不能撤回为待审核。', '发布'],
  revoke: ['撤销这个分享链接？', '撤销后链接立即失效：未绑定的人不能再预览或绑定；已绑定的客户仍可通过自己的账号访问。', '撤销链接'],
  unbind: ['解绑这位客户？', '解绑后客户不能再打开这个项目，绑定与解绑都会留下记录。可以重新分享给其他人。', '解绑'],
  approve: ['批准绑定？', '项目会绑定到申请人的账号，申请人可以调整和确认。其他待审申请同时作废。', '批准绑定'],
  reject: ['拒绝这个申请？', '申请人仍可预览，但不能调整或确认。', '拒绝'],
  adopt: ['采用这一版？', '这一版会成为线索的待审方案；这段对话之前采用过的话，就更新那个方案（修订加一）。客户在发布前看不到，核对效果图后再发布。', '采用'],
};
function confirmModal(kind, v) { const [t, p, ok] = confirms[kind]; openModal(`<h2>${t}</h2><p>${p}</p><div class="modal-actions">${Btn('取消', {kind: 'secondary', act: 'close'})}${Btn(ok, {kind: ['revoke', 'unbind', 'reject'].includes(kind) ? 'danger' : 'primary', act: 'do', k: kind, v})}</div>`); }
let toastTimer;
function toast(text) { const t = document.querySelector('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2400); }

// ---------- 原型审阅导航（不属于产品界面） ----------
const reset = () => { const theme = state.theme; state = fresh(); state.theme = theme; };
// 演示对话：按顺序跑几轮，每轮改了方案就自动成为新的一版
const agentDemo = l => ({status: 'idle', convId: 'C9', startedAt: Date.now() - 40 * 60e3, ...demoConv(l, [prompts[0]], 40)});
// 三轮：v1 新中式 → v2 轻奢 → 再要一次轻奢（结果相同，不生成新版本）
const versionsDemo = l => ({status: 'idle', convId: 'C9', startedAt: Date.now() - 60 * 60e3, ...demoConv(l, [prompts[0], prompts[1], prompts[1]], 60)});
// 答复状态：一版 v1 之后，问答、结果相同、校验没过、中途停止、模型失败各一轮（答复下方只有一行小字，失败时一行红字）
function statusDemo(l) {
  const A = {status: 'idle', convId: 'C9', startedAt: Date.now() - 60 * 60e3, ...demoConv(l, [prompts[0]], 60)}, model = 'GPT-6.2 Sol（经 Magpie 订阅）';
  const turns = [
    ['客厅现在用的什么石材？', {text: '客厅地面是白色细纹大理石，1200×2400 大板直铺；电视墙用深色金脉石，地面四周是深色波打线。'}],
    ['保留深色金脉石波打线', {text: '波打线本来就是深色金脉石，宽 150 mm，这一轮保持不变。', same: 1}],
    ['客厅地面换成 600×600 的爵士白', {text: '已按 600×600 正铺客厅地面，其余饰面不变。', note: '没通过校验，仍是 v1', issues: ['爵士白最小供货规格 800×800，600×600 不在范围内']}],
    ['把餐厅也换成浅色', {stopped: 1}],
    ['改一下这个茶几', {failed: true}],
  ];
  for (const [q, m] of turns) A.messages.push({role: 'user', text: q}, {role: 'ai', model, ...m});
  return A;
}
function adoptDemo(l, n) { const w = l.agent.work, v = w.versions[n - 1]; w.adopted = {n, scheme: 'D'};
  l.schemes = [...l.schemes, {id: 'D', title: v.title, finishes: v.finishes, soft: v.soft, pending: true, origin: {conv: l.agent.convId, n, mi: v.mi, at: v.at}}]; l.revisions = {...l.revisions, D: 1};
  l.agent.messages.push({role: 'sys', text: `已采用 v${n} 为待审方案 D`}); return l; }
// 历史对话演示：两段已结束的对话（一段工作方案没有采用，一段 v1 采用为方案 D），当前是一段新对话
function histDemo(l) {
  const ago = d => Date.now() - d * 864e5, c1x = demoConv(l, [prompts[1]]), c2x = demoConv(l, [prompts[2], prompts[0]]), v = c2x.work.versions[0];
  c2x.work.adopted = {n: 1, scheme: 'D'};
  const c1 = {id: 'C1', startedAt: ago(6), endedAt: ago(5), work: c1x.work, messages: [...c1x.messages, {role: 'user', text: '客户觉得太亮了，先不考虑轻奢'}, {role: 'ai', text: '好的，这一版先放着。换个方向时告诉我客户更在意哪些地方。'}]};
  const c2 = {id: 'C2', startedAt: ago(3), endedAt: ago(2), work: c2x.work, messages: [...c2x.messages, {role: 'sys', text: '已采用 v1 为待审方案 D'}]};
  l.schemes = [...l.schemes, {id: 'D', title: v.title, finishes: v.finishes, soft: v.soft, pending: true, origin: {conv: 'C2', n: 1, mi: v.mi, at: ago(3)}}]; l.revisions = {...l.revisions, D: 1};
  l.agent = {status: 'idle', convId: 'C3', startedAt: Date.now() - 10 * 60e3, past: [c1, c2], messages: [], work: null};
  return l;
}
// 设计过程演示：在第 k 步「进行中」时冻结（不计时），供审阅静态状态
function frozenRun(l, text, k, follow = true, expanded = false) {
  const base = l.schemes[0], {msg, plan} = completedRun(text, base);
  let draft = {title: plan.title, soft: base.soft, finishes: {...base.finishes}};
  msg.trace.slice(0, k).forEach(st => { draft = applyStep(draft, st); });
  const st = msg.trace[k], building = msg.trace.slice(0, k).some(x => x.apply);
  l.agent = {status: 'running', frozen: true, convId: 'C9', startedAt: Date.now() - 5 * 60e3, work: null, draft: building ? draft : null,
    focus: {floor: st.floor, facets: st.facets, marker: st.marker, title: st.title, sum: st.sum},
    messages: [{role: 'user', text}, {role: 'ai', model: msg.model, expanded, trace: msg.trace.map((x, j) => stepFor(x, j < k ? 'done' : j === k ? 'now' : 'todo'))}]};
  state.ui[l.id] = {scheme: building ? 'W' : base.id, floor: st.floor, view: 'image', agent: true, follow};
}
const R = {
  'login': ['入口', '登录', () => { reset(); state.session = false; go('/login'); }],
  'login-wrong': ['入口', '登录 · 密码错误', () => { reset(); state.session = false; state.login.error = 'wrong'; go('/login'); }],
  'denied': ['入口', '无权访问（非企业成员）', () => { reset(); go('/denied'); }],
  'today': ['工作台', '今日', () => { reset(); go('/'); }],
  'leads': ['工作台', '线索列表', () => { reset(); go('/leads'); }],
  'leads-contact': ['工作台', '线索 · 请求联系', () => { reset(); go('/leads?f=contact'); }],
  'leads-empty': ['工作台', '线索 · 无结果', () => { reset(); go('/leads?t=00000'); }],
  'detail-confirmed': ['方案工作台', '客户已确认并请求联系', () => { reset(); go('/lead/L1'); }],
  'detail-client': ['方案工作台', '客户与跟进', () => { reset(); state.ui.L1 = {tab: 'client'}; go('/lead/L1'); }],
  'detail-member': ['方案工作台', '企业预置 · 已绑定（分享）', () => { reset(); state.ui.L2 = {tab: 'share'}; go('/lead/L2'); }],
  'detail-apply': ['方案工作台', '企业预置 · 绑定申请待批准', () => { reset(); state.ui.L5 = {tab: 'share'}; go('/lead/L5'); }],
  'detail-3d': ['方案工作台', '3D 查看', () => { reset(); state.ui.L1 = {view: '3d'}; go('/lead/L1'); }],
  'detail-review': ['方案工作台', 'DXF 待审核', () => { reset(); go('/lead/L3'); }],
  'detail-assist': ['方案工作台', '需辅助转换', () => { reset(); go('/lead/L4'); }],
  'agent': ['Agent 助手', '打开助手 · 快捷提示', () => { reset(); state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'agent-ready': ['Agent 助手', '候选方案在画面中', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'agent-3d': ['Agent 助手', '候选 · 3D 查看', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', view: '3d', agent: true}; go('/lead/L1'); }],
  'agent-rejected': ['Agent 助手', '超出企业目录被拒', () => { reset(); const l = leadById('L1'); l.agent = {status: 'idle', messages: [{role: 'user', text: prompts[2]}, completedRun(prompts[2], l.schemes[0]).msg]}; state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'run-live': ['设计过程', '发出要求 · 实时运行（约 9 秒）', () => { reset(); state.ui.L1 = {agent: true}; go('/lead/L1'); setTimeout(() => { agentRun(leadById('L1'), prompts[0]); save(); render(); }, 300); }],
  'run-understand': ['设计过程', '进行中 · 默认收起（点阵思考中）', () => { reset(); frozenRun(leadById('L1'), prompts[0], 0); go('/lead/L1'); }],
  'run-select': ['设计过程', '进行中 · 展开 · 选石材（取舍理由）', () => { reset(); frozenRun(leadById('L1'), prompts[0], 1, true, true); go('/lead/L1'); }],
  'run-tile': ['设计过程', '进行中 · 铺贴（画面逐面换材质）', () => { reset(); frozenRun(leadById('L1'), prompts[0], 4); go('/lead/L1'); }],
  'run-check': ['设计过程', '进行中 · 展开 · 校验（提示标在平面上）', () => { reset(); frozenRun(leadById('L1'), prompts[0], 5, true, true); go('/lead/L1'); }],
  'run-follow-off': ['设计过程', '成员切换视图后停止跟随', () => { reset(); frozenRun(leadById('L1'), prompts[0], 6, false); state.ui.L1.view = '3d'; go('/lead/L1'); }],
  'run-done': ['设计过程', '完成 · 默认收起', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'run-done-open': ['设计过程', '完成 · 展开全部步骤', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); l.agent.messages[1].expanded = true; state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'run-review': ['设计过程', '完成后回看某一步（校验）', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); l.agent.messages[1].expanded = true; const st = l.agent.messages[1].trace[5];
    l.agent.focus = {floor: st.floor, facets: st.facets, marker: st.marker, title: st.title, sum: st.sum}; state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'run-detail': ['处理详情', '企业管理员 · 展开看消息与返回', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true, callOpen: 1}; go('/lead/L1'); setTimeout(() => traceDrawer(l, 'C9', 1), 250); }],
  'run-detail-member': ['处理详情', '普通成员 · 只看时间线', () => { reset(); state.role = 'member'; const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); setTimeout(() => traceDrawer(l, 'C9', 1), 250); }],
  'run-detail-support': ['处理详情', '平台支持 · 含系统指令与版本', () => { reset(); enterSupport(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true, callOpen: 1}; go('/lead/L1'); setTimeout(() => traceDrawer(l, 'C9', 1), 250); }],
  'run-detail-rejected': ['处理详情', '企业管理员 · 被拒的工具调用', () => { reset(); const l = leadById('L1'); l.agent = {status: 'idle', convId: 'C9', startedAt: Date.now() - 5 * 60e3, messages: [{role: 'user', text: prompts[2]}, completedRun(prompts[2], l.schemes[0]).msg]}; state.ui.L1 = {agent: true, callOpen: 4}; go('/lead/L1'); setTimeout(() => traceDrawer(l, 'C9', 1), 250); }],
  'run-stopped': ['设计过程', '中途停止', () => { reset(); const l = leadById('L1'); const {msg} = completedRun(prompts[0], l.schemes[0]);
    l.agent = {status: 'idle', messages: [{role: 'user', text: prompts[0]}, {...msg, text: undefined, diff: undefined, view: false, trace: msg.trace.map((x, j) => stepFor(x, j < 3 ? 'done' : j === 3 ? 'stopped' : 'todo'))}, {role: 'sys', text: '已停止：这一轮的候选没有保存，空间和已有方案没有改变'}]}; state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'agent-newchat': ['历史对话', '开始新对话 · 确认', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); setTimeout(() => newChatModal(l), 250); }],
  'hist-new': ['历史对话', '新对话 · 衔接上一段', () => { reset(); histDemo(leadById('L1')); state.ui.L1 = {scheme: 'A', agent: true}; go('/lead/L1'); }],
  'hist-list': ['历史对话', '历史列表（每段的产出与结果）', () => { reset(); histDemo(leadById('L1')); state.ui.L1 = {scheme: 'A', agent: true, histView: 'list'}; go('/lead/L1'); }],
  'hist-conv': ['历史对话', '只读查看某段对话', () => { reset(); histDemo(leadById('L1')); state.ui.L1 = {scheme: 'A', agent: true, histView: 'C1'}; go('/lead/L1'); }],
  'hist-scheme': ['历史对话', '方案上的「来自 Agent 对话」', () => { reset(); histDemo(leadById('L1')); state.ui.L1 = {scheme: 'D'}; go('/lead/L1'); }],
  'hist-traced': ['历史对话', '从方案 D 追溯到产出它的那一轮', () => { reset(); const l = histDemo(leadById('L1')); l.agent.past[1].messages[3].expanded = true;
    state.ui.L1 = {scheme: 'D', agent: true, histView: 'C2', histTurn: {conv: 'C2', mi: 3}}; go('/lead/L1'); }],
  'hist-traced-current': ['历史对话', '从方案 D 追溯（当前对话内定位）', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); adoptDemo(l, 2); const mi = l.agent.work.versions[1].mi;
    l.agent.messages[mi].expanded = true; state.ui.L1 = {scheme: 'D', agent: true, histTurn: {conv: 'C9', mi}}; go('/lead/L1'); }],
  'hist-peek': ['历史对话', '回看历史对话里的版本（只读）', () => { reset(); const l = histDemo(leadById('L1')); const m = l.agent.past[0].messages[1], st = m.trace[2]; m.expanded = true;
    l.agent.focus = {floor: st.floor, facets: st.facets, title: st.title, sum: st.sum}; state.ui.L1 = {agent: true, histView: 'C1', scheme: 'H', peek: {conv: 'C1', n: 1}}; go('/lead/L1'); }],
  'ver-list': ['版本与对比', '工作方案 · 三轮两版（第三轮无变化）', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'ver-old': ['版本与对比', '切到历史版本 v1', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); state.ui.L1 = {scheme: 'W', ver: 1, agent: true}; go('/lead/L1'); }],
  'cmp-image': ['版本与对比', '对比 · 效果图拖动分割线（v1 ↔ v2）', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); state.ui.L1 = {scheme: 'W', agent: true, cmp: {left: 'ver:1'}}; go('/lead/L1'); }],
  'cmp-3d': ['版本与对比', '对比 · 3D 分屏同步视角', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); state.ui.L1 = {scheme: 'W', view: '3d', agent: false, cmp: {left: 'ver:1'}}; go('/lead/L1'); }],
  'cmp-scheme': ['版本与对比', '对比 · 和已有方案 A', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); state.ui.L1 = {scheme: 'W', agent: true, cmp: {left: 'scheme:A'}}; go('/lead/L1'); }],
  'adopt-confirm': ['版本与对比', '采用 v2 · 确认', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); setTimeout(() => confirmModal('adopt', 'L1:2'), 250); }],
  'adopted': ['版本与对比', '已采用 v2 为待审方案 D', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); adoptDemo(l, 2); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'adopt-update': ['版本与对比', 'v1 已采用后又改出 v2（可再采用更新方案 D）', () => { reset(); const l = leadById('L1'); l.agent = versionsDemo(l); adoptDemo(l, 1); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'agent-status': ['Agent 助手', '答复状态：问答、结果相同、校验没过、停止、失败', () => { reset(); const l = leadById('L1'); l.agent = statusDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'agent-nomodel': ['Agent 助手', '模型服务无响应', () => { reset(); leadById('L1').agent = {status: 'nomodel', forceNoModel: true, messages: [{role: 'user', text: prompts[0]}, {role: 'ai', text: '「GPT-6.2 Sol（经 Magpie 订阅）」的服务暂时没有响应，这次请求没有执行，不会模拟结果。可以稍后重试或改选其他模型。', fallback: true}], candidate: null}; state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'agent-model-menu': ['选择模型', '展开模型列表', () => { reset(); state.ui.L1 = {agent: true}; go('/lead/L1'); setTimeout(() => { state.modelMenu = true; save(); render(); }, 80); }],
  'agent-switch': ['选择模型', '候选之后切换模型', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); l.agent.messages[1].model = 'GPT-6.2 Sol（经 Magpie 订阅）'; l.agent.model = 'm2'; l.agent.messages.push({role: 'sys', text: '已切换到「DeepSeek Flash（经 Magpie）」，从下一步起使用'}); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'agent-model-off': ['选择模型', '所选模型被平台停用', () => { reset(); const l = leadById('L1'); state.ai.models[1].platform = 'disabled'; l.agent = {status: 'idle', model: 'm2', candidate: null, messages: [{role: 'user', text: prompts[1]}, {role: 'ai', text: '「DeepSeek Flash（经 Magpie）」已不可用（平台已停用），这一步没有执行，已有候选不受影响。请在下方改选模型后重试，不会自动换用其他模型。'}]}; state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'agent-quota': ['选择模型', '本月额度已用完', () => { reset(); state.ai.used = state.ai.quota; state.ai.reserved = 0; state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'agent-none': ['选择模型', '企业未开通模型', () => { reset(); state.ai.models = []; state.ui.L1 = {agent: true}; go('/lead/L1'); }],
  'settings-models': ['企业设置', '设置 · 模型（企业管理员）', () => { reset(); go('/settings/models'); }],
  'settings-off': ['企业设置', '设置 · 有模型被平台停用', () => { reset(); state.ai.models[2].platform = 'disabled'; go('/settings/models'); }],
  'settings-quota': ['企业设置', '设置 · 额度已用完', () => { reset(); state.ai.used = state.ai.quota; state.ai.reserved = 0; go('/settings/models'); }],
  'settings-usage': ['企业设置', '设置 · 用量', () => { reset(); go('/settings/usage'); }],
  'settings-member': ['企业设置', '普通成员（没有设置入口）', () => { reset(); state.role = 'member'; go('/'); }],
  'settings-unlimited': ['企业设置', '设置 · 额度不限', () => { reset(); state.ai.quota = null; go('/settings/models'); }],
  'settings-access': ['企业设置', '设置 · 访问记录（企业管理员）', () => { reset(); go('/settings/access'); }],
  'support': ['平台支持', '超级管理员进入（只读）', () => { reset(); enterSupport(); go('/'); }],
  'support-lead': ['平台支持', '只读查看方案与 Agent', () => { reset(); enterSupport(); const l = leadById('L1'); l.agent = agentDemo(l); state.ui.L1 = {scheme: 'W', agent: true}; go('/lead/L1'); }],
  'support-settings': ['平台支持', '只读查看企业设置', () => { reset(); enterSupport(); go('/settings/models'); }],
  'agent-pending': ['Agent 助手', '已采用 · 待审方案 D', () => { reset(); const l = leadById('L1'); l.agent = agentDemo(l); adoptDemo(l, 1); state.ui.L1 = {scheme: 'D'}; go('/lead/L1'); }],
  'agent-new': ['Agent 助手', '预置方案交给 Agent（空白户型）', () => { reset(); actions.create({dataset: {k: 'agent'}}); }],
  'review': ['审核与转换', '审核 · 转换结果', () => { reset(); go('/lead/L3/review'); }],
  'review-ready': ['审核与转换', '审核 · 待审方案', () => { reset(); const l = leadById('L3'); l.stage = 'ready'; l.schemes = makeSchemes(l.facets, l.stones); go('/lead/L3/review'); }],
  'assist': ['审核与转换', '辅助转换 · 导入户型', () => { reset(); go('/lead/L4/assist'); }],
  'assist-bad': ['审核与转换', '辅助转换 · 校验失败', () => { reset(); leadById('L4').assistStage = 'invalid'; go('/lead/L4/assist'); }],
  'assist-ok': ['审核与转换', '辅助转换 · 校验通过', () => { reset(); leadById('L4').assistStage = 'valid'; go('/lead/L4/assist'); }],
  'new': ['方案与分享', '预置方案', () => { reset(); go('/new'); }],
  'share': ['方案与分享', '分享 · 选择方式', () => { reset(); go('/lead/L5'); setTimeout(() => shareModal('L5'), 250); }],
  'share-once': ['方案与分享', '分享 · 链接与绑定码（只显示一次）', () => { reset(); go('/lead/L5'); setTimeout(() => onceModal('https://demo-home.example/s/Qm8x…V2Lk', 'K7M2Q9'), 250); }],
  'confirm-revoke': ['方案与分享', '撤销链接确认', () => { reset(); state.ui.L2 = {tab: 'share'}; go('/lead/L2'); setTimeout(() => confirmModal('revoke', 'L2:S1'), 250); }],
  'stones': ['目录', '石材与软装风格', () => { reset(); go('/stones'); }],
};
function openReview() {
  const groups = {};
  for (const [id, [g, label]] of Object.entries(R)) (groups[g] ||= []).push(`<li><button data-act="jump" data-v="${id}">${label}${icon('chevron', 13)}</button></li>`);
  openModal(`<h2>原型审阅导航</h2><p>直接跳到任一页面或状态，跳转会重置演示数据。这个入口不属于产品界面。</p>
    <div class="review-cols">${Object.entries(groups).map(([g, items]) => `<div><h3>${g}</h3><ul class="review-list">${items.join('')}</ul></div>`).join('')}</div>
    <div class="modal-actions">${Btn('清空演示数据', {kind: 'secondary', act: 'reset'})}${Btn('关闭', {act: 'close'})}</div>`);
}
window.__review = {ids: Object.keys(R), go: id => { closeModal(); R[id][2](); save(); render(); }, theme: t => { state.theme = t; applyTheme(); save(); render(); }};

// 平台支持只读：写操作在服务端一律拒绝，原型在这里拦截并说明
function enterSupport() { state.role = 'support'; state.visits.unshift({at: Date.now(), who: supportAgent.name, pages: [], live: true}); }
const WRITES = new Set(['follow', 'agent-say', 'newchat-ask', 'newchat', 'agent-stop', 'model-set', 'ai-toggle', 'ai-default', 'agent-fallback', 'share', 'share-create', 'confirm', 'do', 'generate', 'regen', 'assist', 'assist-generate', 'create']);
const denyReadonly = () => toast('平台支持只读，不能修改');

// ---------- 交互 ----------
const current = () => leadById(parse().parts[1]);
const log = (l, text) => l.history.push({at: Date.now(), text});
const token = () => Array.from({length: 4}, () => Math.random().toString(36).slice(2, 6)).join('');
const actions = {
  review: () => { openReview(); return false; }, close: () => { closeModal(); return false; }, jump: el => { window.__review.go(el.dataset.v); return false; },
  reset: () => { closeModal(); reset(); go('/'); },
  logout: () => { state.session = false; state.login = {email: member.email, error: null}; go('/login'); },
  theme: () => { state.theme = isDark() ? 'light' : 'dark'; applyTheme(); },
  font: () => { localStorage.setItem(fontKey, fontMode() === 'brand' ? 'split' : 'brand'); applyFont(); },
  nav: el => { go(el.dataset.v.replace(/^#/, '')); return false; },
  toast: el => { toast(el.dataset.v); return false; },
  follow: el => { const l = current(); if (l.follow !== el.dataset.v) { l.follow = el.dataset.v; l.notes.push({by: member.name, at: Date.now(), text: `跟进状态改为「${followName[l.follow]}」`}); toast(`已标记为${followName[l.follow]}`); } },
  scheme: el => { const u = uiOf(current()); u.scheme = el.dataset.v; if (el.dataset.v !== 'H') u.peek = null; if (el.dataset.v !== 'W') u.ver = null; }, floor: el => { const l = current(); if (l.agent?.status === 'running') uiOf(l).follow = false; uiOf(l).floor = el.dataset.v; }, view: el => { const l = current(); if (l.agent?.status === 'running') uiOf(l).follow = false; uiOf(l).view = el.dataset.v; }, tab: el => { uiOf(current()).tab = el.dataset.v; },
  left: () => { const u = uiOf(current()); u.left = !u.left; if (u.left && narrow()) u.agent = false; },
  agent: () => { const u = uiOf(current()); u.agent = !u.agent; if (u.agent && narrow()) u.left = false; },
  'agent-say': el => { agentRun(current(), el.dataset.v); },
  'model-menu': () => { state.modelMenu = !state.modelMenu; },
  'model-set': el => { const l = current(), A = l.agent ||= {status: 'idle', messages: [], candidate: null}, before = pickedModel(A)?.id; A.model = el.dataset.v; state.modelMenu = false;
    if (before !== A.model && A.messages.length) A.messages.push({role: 'sys', text: `已切换到「${pickedModel(A).name}」，从下一步起使用`}); },
  'ai-toggle': el => { const ai = state.ai, m = ai.models.find(x => x.id === el.dataset.v);
    if (m.enabled && m.id === ai.defaultModel) { toast('这是默认模型，先把其他模型设为默认再停用'); return false; }
    m.enabled = !m.enabled; toast(m.enabled ? `已启用「${m.name}」` : `已停用「${m.name}」`); },
  'ai-default': el => { const m = state.ai.models.find(x => x.id === el.dataset.v); state.ai.defaultModel = m.id; toast(`「${m.name}」设为默认`); },
  'ai-usage': el => { const {q} = parse(); go('/settings/usage?' + new URLSearchParams({...q, [el.dataset.k]: el.dataset.v}).toString()); return false; },
  'newchat-ask': () => { newChatModal(current()); return false; },
  newchat: el => { const l = leadById(el.dataset.v), A = l.agent; closeModal();
    l.agent = {...A, past: [...(A.past || []), {id: A.convId, startedAt: A.startedAt || Date.now(), endedAt: Date.now(), messages: A.messages, work: A.work || null}], messages: [], work: null, draft: null, focus: null, convId: 'C' + state.seq++, startedAt: Date.now(), status: 'idle'};
    const u = uiOf(l); Object.assign(u, {histView: null, histTurn: null, ver: null, cmp: null, peek: null}); if (u.scheme === 'W') u.scheme = l.schemes?.at(-1)?.id || 'A'; toast('已开始新对话'); },
  'hist-open': () => { Object.assign(uiOf(current()), {histView: 'list', histTurn: null}); },
  'hist-list': () => { Object.assign(uiOf(current()), {histView: 'list', histTurn: null}); },
  'hist-close': () => { Object.assign(uiOf(current()), {histView: null, histTurn: null}); },
  'hist-view': el => { Object.assign(uiOf(current()), {histView: el.dataset.v, histTurn: null}); },
  // 从方案追溯：打开产出它的那段对话，定位到那一轮并展开设计过程
  'hist-from': el => { const l = current(), x = schemesOf(l).find(y => y.id === el.dataset.v), o = x?.origin, conv = o && convById(l.agent, o.conv); if (!conv) return;
    const m = conv.messages[o.mi]; if (m) m.expanded = true;
    Object.assign(uiOf(l), {agent: true, histView: conv.current ? null : conv.id, histTurn: {conv: conv.id, mi: o.mi}}); if (narrow()) uiOf(l).left = false; },
  'agent-stop': () => { const l = current(), A = l.agent;
    if (!A.frozen) { A.stop = true; return; }
    const ui = uiOf(l), m = A.messages.at(-1); m.trace = m.trace.map(st => st.status === 'now' ? stepFor(st, 'stopped') : st); m.stopped = A.work?.versions.length || 0;
    l.agent = {...A, frozen: false, status: 'idle', focus: null, draft: null}; if (!A.work) ui.scheme = l.schemes?.[0]?.id || 'A'; },
  // 回看某一步：当前对话 → 画面切到那一版；历史对话 → 临时以只读方式显示那段对话里的版本
  'step-focus': el => { const l = current(), A = l.agent, [ref, mi, si] = el.dataset.v.split(':'), conv = convById(A, ref), m = conv.messages[+mi], st = m.trace[+si], n = m.result?.n;
    m.open = m.open === +si ? null : +si;
    if (A.status === 'running' || !n) return;
    A.focus = {floor: st.floor, facets: st.facets, marker: st.marker, title: `v${n} · ${st.title}`, sum: st.sum};
    Object.assign(uiOf(l), {floor: st.floor, view: 'image', cmp: null}, conv.current ? {scheme: 'W', ver: n === A.work.versions.length ? null : n, peek: null} : {scheme: 'H', peek: {conv: conv.id, n}}); },
  'focus-close': () => { const l = current(), u = uiOf(l); l.agent.focus = null; if (u.peek) Object.assign(u, {peek: null, scheme: l.agent.work ? 'W' : l.schemes?.[0]?.id || 'A'}); },
  'peek-close': () => { const l = current(), u = uiOf(l); l.agent.focus = null; Object.assign(u, {peek: null, scheme: l.agent.work ? 'W' : l.schemes?.[0]?.id || 'A'}); },
  // 版本与对比：工具条切版本；对比的左边可选其他版本或线索方案，右边是画面当前显示的方案
  ver: el => { const l = current(), w = l.agent.work, n = +el.dataset.v; Object.assign(uiOf(l), {scheme: 'W', ver: n === w.versions.length ? null : n, peek: null}); l.agent.focus = null; },
  cmp: () => { const l = current(), u = uiOf(l); if (u.cmp) { u.cmp = null; return; } u.cmp = {left: defaultLeft(l, schemesOf(l).find(x => x.id === u.scheme))}; l.agent && (l.agent.focus = null); },
  'cmp-left': el => { uiOf(current()).cmp = {left: el.dataset.v}; },
  'cmp-exit': () => { uiOf(current()).cmp = null; },
  'cmp-from': el => { const l = current(), w = l.agent.work, n = +el.dataset.v, v = w.versions[n - 1]; l.agent.focus = null;
    Object.assign(uiOf(l), {scheme: 'W', ver: n === w.versions.length ? null : n, peek: null, cmp: {left: v.base}, view: uiOf(l).view === '3d' ? '3d' : 'image'}); },
  'agent-follow': () => { const l = current(), u = uiOf(l), f = l.agent?.focus; u.follow = true; if (f) Object.assign(u, {floor: f.floor, view: 'image', ...(l.agent?.draft ? {scheme: 'W'} : {})}); },
  // 展开 / 收起设计过程：直接切换类名，让过渡在原有节点上进行（不整页重绘）
  'trace-toggle': el => { const [ref, mi] = el.dataset.v.split(':'), m = convById(current().agent, ref).messages[+mi]; m.expanded = !m.expanded;
    el.closest?.('.run')?.classList.toggle('is-open', m.expanded); el.setAttribute?.('aria-expanded', String(m.expanded)); return false; },
  'trace-open': el => { const [ref, mi] = el.dataset.v.split(':'); traceDrawer(current(), ref, +mi); return false; },
  'agent-fallback': el => { const l = leadById(el.dataset.v), A = l.agent, base = l.schemes?.[0] || null, {scheme} = completedRun(prompts[0], base), title = '雅致新中式（预先生成）';
    const work = A.work || {title, versions: [], adopted: null}, r = recordVersion(work, {...scheme, title}, base, A.messages.length);
    l.agent = {...A, status: 'idle', forceNoModel: true, work, messages: [...A.messages.map(m => ({...m, fallback: false})), {role: 'ai', text: `已打开预先出好的演示方案（演示数据，非本次生成），作为 v${r.n || r.same} 放在画面里。`, ...(r.n ? {result: {n: r.n}} : {})}]};
    Object.assign(uiOf(l), {scheme: 'W', ver: null, view: 'image'}); },
  share: el => { shareModal(el.dataset.v); return false; },
  'share-mode': el => { const [id, mode, days] = el.dataset.v.split(':'); shareModal(id, mode, +days); return false; },
  'share-create': el => {
    const [id, mode, days] = el.dataset.v.split(':'), l = leadById(id);
    const phone = mode === 'phone' ? (document.querySelector('#sphone')?.value || '').replace(/\D/g, '') : null;
    if (mode === 'phone' && !/^1\d{10}$/.test(phone)) { toast('请输入 11 位手机号'); return false; }
    const code = mode === 'code' ? Array.from({length: 6}, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('') : null;
    const exp = new Date(Date.now() + days * 864e5);
    l.shares.push({id: 'S' + state.seq++, mode, phone, createdAt: Date.now(), expires: `${exp.getFullYear()}-${String(exp.getMonth() + 1).padStart(2, '0')}-${String(exp.getDate()).padStart(2, '0')}`, status: 'active'});
    log(l, mode === 'phone' ? `定向分享给 ${maskPhone(phone)}` : '绑定码分享（一次性绑定码，48 小时有效）');
    uiOf(l).tab = 'share'; save(); render(); onceModal(`https://demo-home.example/s/${token()}`, code, phone); return false;
  },
  copy: el => { navigator.clipboard?.writeText(el.dataset.v).catch(() => {}); toast('已复制'); return false; },
  confirm: el => { confirmModal(el.dataset.k, el.dataset.v); return false; },
  do: el => {
    const kind = el.dataset.k, [id, sub] = el.dataset.v.split(':'), l = leadById(id);
    closeModal();
    if (kind === 'publish') { l.status = 'published'; l.stage = null; l.events.push({kind: 'publish', at: Date.now(), text: '企业审核后发布 3 个方案'}); toast('已发布，客户可以在 H5 查看'); go(`/lead/${id}`); return false; }
    if (kind === 'publishD') { const x = l.schemes.find(y => y.id === sub); x.pending = false; if (l.status === 'drafting') l.status = 'published'; l.events.push({kind: 'publish', at: Date.now(), text: `企业核对后发布方案 ${sub}「${x.title}」`}); toast(`方案 ${sub} 已发布，客户可以在 H5 查看`); }
    if (kind === 'revoke') { l.shares.find(s => s.id === sub).status = 'revoked'; log(l, '撤销分享链接'); toast('链接已撤销'); }
    if (kind === 'unbind') { log(l, `解绑客户 ${maskPhone(l.customer.phone)}`); l.customer = null; toast('已解绑'); }
    if (kind === 'approve') { const a = l.applications.find(x => x.id === sub); a.status = 'approved'; l.customer = {phone: a.phone, name: a.note.split('：')[0]}; log(l, `批准绑定申请，绑定 ${maskPhone(a.phone)}`); l.events.push({kind: 'bind', at: Date.now(), text: `企业批准绑定：${maskPhone(a.phone)}`}); toast('已批准，项目绑定到申请人'); }
    if (kind === 'reject') { l.applications.find(x => x.id === sub).status = 'rejected'; log(l, '拒绝绑定申请'); toast('已拒绝'); }
    // 采用工作方案的某一版：第一次采用成为新的待审方案；之后再采用新版本则更新同一个方案（修订 +1）
    if (kind === 'adopt') { const A = l.agent, w = A.work, n = +sub, v = w.versions[n - 1], prevId = w.adopted?.scheme, sid = prevId || String.fromCharCode(65 + (l.schemes || []).length);
      const scheme = {id: sid, title: v.title, finishes: v.finishes, soft: v.soft, pending: true, origin: {conv: A.convId, n, mi: v.mi, at: v.at}};
      l.schemes = prevId ? l.schemes.map(x => x.id === sid ? scheme : x) : [...(l.schemes || []), scheme];
      l.revisions = {...l.revisions, [sid]: prevId ? (l.revisions?.[sid] || 1) + 1 : 1}; w.adopted = {n, scheme: sid};
      A.messages.push({role: 'sys', text: prevId ? `已采用 v${n}，更新待审方案 ${sid}（修订 ${l.revisions[sid]}）` : `已采用 v${n} 为待审方案 ${sid}`});
      l.events.push({kind: 'agent', at: Date.now(), text: `采用 Agent 工作方案 v${n}「${v.title}」为待审方案 ${sid}`}); toast(prevId ? `方案 ${sid} 已更新为 v${n}，核对后发布` : `已采用为待审方案 ${sid}，核对后发布`); }
  },
  generate: el => { const l = leadById(el.dataset.v); l.stage = 'generating'; save(); render(); later(() => { l.stage = 'ready'; l.schemes = makeSchemes(l.facets, l.stones); save(); render(); }, 2600); return false; },
  regen: el => actions.generate(el),
  assist: el => { const l = current(), v = el.dataset.v; if (v === 'reset') { l.assistStage = 'waiting'; return; } l.assistStage = 'validating'; save(); render(); later(() => { l.assistStage = v === 'ok' ? 'valid' : 'invalid'; save(); render(); }, 1600); return false; },
  'assist-generate': el => { const l = leadById(el.dataset.v); Object.assign(l, {status: 'review', source: 'other', facets: ['f1-living', 'f1-dining', 'f1-foyer', 's12', 'f2-lounge', 's23', 'f3-tea', 'f3-hall'], convert: {levels: 3, finishes: 8, scale: '按导入户型尺寸', hints: []}, reviewReason: '辅助转换的户型需企业核对', stage: 'generating'}); l.events.push({kind: 'convert', at: Date.now(), text: '企业完成辅助转换：3 层、8 处饰面'}); save(); go(`/lead/${l.id}/review`); later(() => { l.stage = 'ready'; l.schemes = makeSchemes(l.facets, l.stones); save(); render(); }, 2600); return false; },
  dfloor: el => { state.draft.floor = el.dataset.v; },
  dfacet: el => { const a = state.draft.facets, i = a.indexOf(el.dataset.v); i < 0 ? a.push(el.dataset.v) : a.splice(i, 1); },
  dstone: el => { const a = state.draft.stones, i = a.indexOf(el.dataset.v); if (i >= 0) a.splice(i, 1); else if (a.length < 3) a.push(el.dataset.v); else toast('最多选择 3 款石材'); },
  create: el => {
    const d = state.draft, id = 'L' + state.seq++, viaAgent = el?.dataset?.k === 'agent';
    state.leads.unshift({id, title: d.name.trim() || '示例别墅 · 企业预置方案', origin: 'member', source: 'sample', status: viaAgent ? 'drafting' : 'published', customer: null, createdAt: Date.now(), facets: [...d.facets], stones: [...d.stones], prefs: '—', note: d.note,
      schemes: viaAgent ? null : makeSchemes(d.facets, d.stones), revisions: {A: 1, B: 1, C: 1}, events: [{kind: 'create', at: Date.now(), text: viaAgent ? '企业新建预置方案，交给 Agent 出整体方案' : '企业预置 3 个方案（全部通过排版校验，已发布）'}], follow: 'new', notes: [], shares: [], applications: [], history: []});
    state.draft = freshDraft(); state.ui[id] = viaAgent ? {view: '3d', agent: true, left: !narrow()} : {};
    save(); go(`/lead/${id}`); if (!viaAgent) setTimeout(() => shareModal(id), 250); return false;
  },
};
// 审阅用字体对比：split = 标题用仓耳渔阳体、正文与界面用系统字体（新）；brand = 全部仓耳渔阳体（原）。?font=brand|split 可直接指定。
const fontKey = 'hestia.enterprise-workbench.font';
const fontMode = () => localStorage.getItem(fontKey) === 'brand' ? 'brand' : 'split';
function applyFont() { document.documentElement.dataset.font = fontMode(); }
function applyTheme() { if (state.theme === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = state.theme; }

// ---------- 渲染 ----------
const demoScheme = makeSchemes(['f1-living', 'f1-dining', 'f1-wall', 's12'], ['yudu', 'shaanna'])[0];
let stageURL = ''; // 画面换图时先保留上一张，避免逐步出图时闪白
const shownURL = new Map(); // 已出过的图：重绘时同步填回，不留空白帧
const imgKey = img => [img.dataset.render, img.dataset.lead, img.dataset.cand, img.dataset.peek, img.dataset.ver, img.dataset.n, img.dataset.scheme, img.dataset.w, img.dataset.h].join('|');
function fillRenders(root) {
  const all = [...root.querySelectorAll('img[data-render]')];
  for (const img of all) { const hit = shownURL.get(imgKey(img)); if (hit && !img.dataset.demo) img.src = hit.url; }
  const imgs = all;
  let i = 0;
  const step = () => { const img = imgs[i++]; if (!img) return;
    const ver = img.dataset.ver?.split(':'), l = leadById(img.dataset.lead || img.dataset.cand || img.dataset.peek || ver?.[0]);
    const sc = img.dataset.demo ? demoScheme : ver ? versionOf(l, ver[1], +ver[2]) : img.dataset.peek ? peekOf(l) : img.dataset.cand ? candidateOf(l) : l?.schemes?.find(s => s.id === (img.dataset.scheme || 'A')) || l?.schemes?.[0];
    if (sc) { const url = renderImage(img.dataset.render, sc, +(img.dataset.w || 960), +(img.dataset.h || 600)); if (url) { img.src = url; shownURL.set(imgKey(img), {url}); if (img.classList.contains('stage__img')) stageURL = url; } }
    setTimeout(step, 0); };
  setTimeout(step, 20);
}
let unmount = [];
const cmpSync = {}; // 对比时左右两个 3D 视图共用相机：转一边，另一边跟着转
function mountViewers(root) { root.querySelectorAll('[data-viewer]').forEach(host => { const l = leadById(host.dataset.viewer), ui = uiOf(l), s = schemesOf(l).find(x => x.id === ui.scheme) || {finishes: {}};
  const sc = host.dataset.side === 'left' ? cmpScheme(l, ui.cmp?.left) || {finishes: {}} : s;
  unmount.push(mountViewer(host, sc, host.dataset.floor, 'floor', host.dataset.side ? cmpSync : undefined)); }); }
function view() {
  const {parts, q} = parse();
  if (!state.session && parts[0] !== 'login') { go('/login'); return null; }
  switch (parts[0]) {
    case 'login': return LoginScreen();
    case 'denied': return DeniedScreen();
    case 'leads': return LeadsScreen(q);
    case 'lead': { const l = leadById(parts[1]); if (!l) return LeadsScreen({});
      if (parts[2] === 'review' && l.status === 'review') return ReviewScreen(l);
      if (parts[2] === 'assist' && l.status === 'assist') return AssistScreen(l);
      if (parts[2] === 'agent') { uiOf(l).agent = true; go(`/lead/${l.id}`); return null; }
      return WorkspaceScreen(l); }
    case 'new': return NewScreen();
    case 'stones': return StonesScreen();
    case 'settings': return parts[1] === 'usage' ? SettingsUsageScreen(q) : parts[1] === 'access' ? SettingsAccessScreen() : SettingsModelsScreen();
    default: return TodayScreen();
  }
}
let lastPath = null;
function render() {
  timers.forEach(clearTimeout); timers = []; unmount.forEach(f => f()); unmount = [];
  const {path} = parse(), y = scrollY, html = view();
  if (html == null) return;
  // 原型整页重绘：已经在屏上的浮层不再重播入场动画；循环动画按时钟接续相位，避免每步“闪一下”
  const root = document.querySelector('#app'), keyOf = el => el.getAttribute('aria-label') || el.classList[0];
  const kept = new Set([...root.querySelectorAll('.float, .agent-focus, .stage-busy')].map(keyOf));
  const now = Date.now(); for (const ms of [1000, 1200, 1400, 1800, 2600]) root.style.setProperty(`--p${ms}`, `${-(now % ms)}ms`);
  root.innerHTML = html;
  root.querySelectorAll('.float, .agent-focus, .stage-busy').forEach(el => { if (kept.has(keyOf(el))) el.classList.add('is-kept'); });
  if (path !== lastPath) {
    scrollTo(0, 0);
    if (!reduced()) [...root.querySelectorAll('.page > *, .float')].slice(0, 8).forEach((el, i) => el.animate([{opacity: 0, transform: 'translateY(6px)'}, {opacity: 1, transform: 'none'}], {duration: 360, delay: i * 30, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards'}));
    document.title = `演示家装企业 · ${root.querySelector('h1')?.textContent || '企业工作台'}（原型）`;
  } else scrollTo(0, y);
  lastPath = path;
  root.querySelector('#search')?.addEventListener('change', e => { const {q} = parse(); go('/leads?' + new URLSearchParams({...q, t: e.target.value.trim()}).toString()); });
  root.querySelector('#gsearch')?.addEventListener('change', e => go('/leads?t=' + encodeURIComponent(e.target.value.trim())));
  root.querySelector('#dname')?.addEventListener('input', e => { state.draft.name = e.target.value; save(); });
  root.querySelector('#dnote')?.addEventListener('input', e => { state.draft.note = e.target.value; save(); });
  const say = root.querySelector('#agent-text');
  if (say) {
    const grow = () => { say.style.height = 'auto'; say.style.height = `${say.scrollHeight}px`; }, send = say.form.querySelector('[type=submit]');
    grow();
    say.addEventListener('input', () => { const l = current(); if (l) uiOf(l).say = say.value; if (send) send.disabled = !say.value.trim(); grow(); save(); });
    say.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (send && !send.disabled) say.form.requestSubmit(); } });
  }
  const log = root.querySelector('#agent-log'), target = root.querySelector('.msg--target');
  if (target) target.scrollIntoView({block: 'center'}); else if (log) log.scrollTop = log.scrollHeight;
  // 对比分割线：拖动或方向键；只改 CSS 变量，不重绘
  const cmpBox = root.querySelector('[data-cmp]');
  if (cmpBox) {
    const keep = pct => { const l = current(); if (l) { uiOf(l).split = Math.round(pct); save(); } };
    const at = x => { const r = cmpBox.getBoundingClientRect(), pct = Math.min(98, Math.max(2, (x - r.left) / r.width * 100)); cmpBox.style.setProperty('--split', `${pct}%`); return pct; };
    cmpBox.addEventListener('pointerdown', e => { if (e.target.closest('.caption, .float, .toolbar')) return; let pct = at(e.clientX); cmpBox.setPointerCapture(e.pointerId);
      const mv = ev => { pct = at(ev.clientX); }, up = () => { cmpBox.removeEventListener('pointermove', mv); cmpBox.removeEventListener('pointerup', up); keep(pct); };
      cmpBox.addEventListener('pointermove', mv); cmpBox.addEventListener('pointerup', up); });
    root.querySelector('[data-cmp-handle]')?.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault();
      const r = cmpBox.getBoundingClientRect(), cur = parseFloat(getComputedStyle(cmpBox).getPropertyValue('--split')) || 50;
      const pct = Math.min(98, Math.max(2, (String(getComputedStyle(cmpBox).getPropertyValue('--split')).includes('px') ? cur / r.width * 100 : cur) + (e.key === 'ArrowLeft' ? -5 : 5)));
      cmpBox.style.setProperty('--split', `${pct}%`); keep(pct); });
  }
  const visit = readonly() && state.visits[0]?.live ? state.visits[0] : null, title = root.querySelector('h1')?.textContent?.trim();
  if (visit && title && !visit.pages.includes(title)) visit.pages.push(title);
  fillRenders(root); mountViewers(root); save();
}
document.addEventListener('click', e => {
  if (state.modelMenu && !e.target.closest('.model-bar')) { state.modelMenu = false; save(); render(); }
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const fn = actions[el.dataset.act]; if (!fn) return;
  if (readonly() && WRITES.has(el.dataset.act)) { e.preventDefault(); denyReadonly(); return; }
  e.preventDefault(); const r = fn(el, e); save(); if (r !== false) render();
});
document.addEventListener('submit', e => {
  const form = e.target.closest('[data-form]'); if (!form) return;
  e.preventDefault();
  if (readonly() && form.dataset.form !== 'login') { denyReadonly(); return; }
  const data = Object.fromEntries(new FormData(form));
  if (form.dataset.form === 'login') {
    if (data.email.trim().toLowerCase() !== member.email || data.password !== member.password) { state.login = {email: data.email, error: data.email.includes('@') && data.password === member.password ? 'denied' : 'wrong'}; save(); render(); return; }
    state.session = true; state.login.error = null; save(); go('/');
  }
  if (form.dataset.form === 'agent') { const t = (data.text || '').trim(), l = current(); if (!t) return; uiOf(l).say = ''; agentRun(l, t); save(); render(); document.querySelector('#agent-text')?.focus(); return; }
  if (form.dataset.form === 'note') { const t = (data.note || '').trim(); if (!t) return; current().notes.push({by: member.name, at: Date.now(), text: t}); save(); render(); toast('备注已添加'); }
});
document.querySelector('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
addEventListener('hashchange', () => { closeModal(); state.modelMenu = false; render(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && state.modelMenu) { state.modelMenu = false; save(); render(); document.querySelector('.model-pick')?.focus(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.theme === 'system') render(); });
// 原型：从平台管理后台「进入工作台」打开时带 ?as=support
if (new URLSearchParams(location.search).get('as') === 'support') { reset(); enterSupport(); history.replaceState(null, '', location.pathname + (location.hash || '#/')); }
{ const f = new URLSearchParams(location.search).get('font'); if (f === 'brand' || f === 'split') localStorage.setItem(fontKey, f); }
applyTheme(); applyFont(); render();
