'use client';
// 线索列表与线索详情（W02），按定稿原型 P02 实现。数据来自线索接口（D06–D08、S02）；成员看到完整手机号，列表中脱敏。
// 详情是方案画面铺满、左侧面板悬浮；审核发布（W03）、分享管理（W04）与右侧 Agent 助手（W07）在同一画面。
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { followStatusNames, followStatuses, type ClientCatalogView, type FinishSchemeView, type FollowStatus, type LeadView } from '../../../../packages/contracts/src/finish-requests';
import { ClientError, get, maskPhone, operationId, post } from '../client/client-api';
import { Icon, type IconName } from '../client/client-icons';
import { finishLine, letter } from '../client/client-request';
import { SchemeInfo } from '../client/scheme-info';
import { SchemeViewer } from '../client/scheme-viewer';
import type { SpatialScene } from '../../../../packages/scene-runtime/src/scene';
import type { SceneSnapshot } from '../client/client-api';
import { actionsOf, ago, leadsOf, Note, Shell, tidy, useWorkbench, who, roProps } from './workbench-app';
import { Modal, ShareDialog, useBindingActions } from './workbench-share';
import { AgentPanel, asScheme, labelOf, letterOf, pending, useConversation, useCover, useConversationById, useSchemeActions, type Process, type Shown } from './workbench-agent';
import { HistoryPanel } from './workbench-history';
import type { AgentOrigin } from '../../../../packages/contracts/src/finish-requests';
import { BusyLayer, FocusCard, levelsOf, type Focus, type StepView } from './workbench-process';
import { CompareBar, CompareStage, compareFocus, type CompareOption } from './workbench-compare';

// ---------- 共用 ----------
type Stage = 'review' | 'published' | 'confirmed';
const stageOf = (lead: LeadView): Stage => lead.status !== 'published' ? 'review' : lead.confirmation ? 'confirmed' : 'published';
const statusText: Record<LeadView['status'], string> = {
  awaiting_drawing: '待上传图纸', converting: '图纸识别中', conversion_failed: '图纸未识别', assisted_conversion: '排队待整理', pending_review: '待审核', published: '已发布',
};
function StatusTag({ lead }: { lead: LeadView }) {
  const reconfirm = lead.confirmation && !lead.confirmation.current;
  const [text, act] = lead.status === 'published'
    ? lead.confirmation ? [reconfirm ? '需重新确认' : '客户已确认', false] : ['已发布', false]
    : [statusText[lead.status], lead.status === 'pending_review' || lead.status === 'assisted_conversion'];
  return <span className={`tag${act ? ' tag--act' : ''}`}>{text}</span>;
}
const actionText: Record<NonNullable<LeadView['lastCustomerAction']>['kind'], string> = {
  submit: '客户提交了需求', confirm: '客户确认了方案', message: '客户留言', contact: '客户请求联系', apply: '有人申请绑定',
};
/** Latest thing that happened on the lead, for the list column. */
const latestOf = (lead: LeadView) => lead.lastCustomerAction ? { text: actionText[lead.lastCustomerAction.kind], at: lead.lastCustomerAction.at }
  : lead.publishedAt ? { text: lead.origin === 'member' ? '企业预置，已发布' : '方案已发布', at: lead.publishedAt } : { text: '企业预置', at: lead.createdAt };
const spacedPhone = (phone: string | null | undefined) => (phone ?? '').replace(/^\+86/, '').replace(/(\d{3})(\d{4})(\d{4})/, '$1 $2 $3');
const sourceText = (lead: LeadView) => lead.source === 'demo-villa' ? '示例别墅' : `图纸 · ${lead.drawingName ?? '未上传'}`;
/** Thumbnails (lead list, scheme list) load the 1280-wide preview copy when there is one. */
const imageOf = (scheme: FinishSchemeView | undefined) => scheme?.render?.previewHref ?? scheme?.render?.imageHref ?? null;
const stillsPending = (lead: LeadView) => lead.schemes.some(s => pending(s.render) || pending(s.nextCover));
const narrow = () => typeof window !== 'undefined' && matchMedia('(max-width: 1180px)').matches;
const day = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const when = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const preferenceText = (lead: LeadView) => {
  const p = lead.preferences; if (!p) return null;
  const tone = p.tone && { light: '浅色', warm: '暖色', dark: '深色', unsure: '色调未定' }[p.tone];
  const patterns = p.patterns?.length ? p.patterns.map(x => ({ straight: '直铺', 'running-bond': '工字铺', herringbone: '人字铺', diagonal: '斜铺' }[x])).join('、') : null;
  const border = p.border && { yes: '要波打线', no: '不要波打线', auto: '波打线听建议' }[p.border];
  return [tone, patterns, border].filter(Boolean).join(' · ') || null;
};

// ---------- 线索列表 ----------
const quickFilters: [string, string, IconName, (lead: LeadView) => boolean][] = [
  ['contact', '请求联系', 'phone', lead => actionsOf(lead).contact],
  ['todo', '待整理图纸', 'file', lead => { const a = actionsOf(lead); return a.review || a.assist; }],
  ['apply', '待批准绑定', 'link', lead => actionsOf(lead).apply],
];
const stages: [string, string][] = [['all', '全部'], ['review', '处理中'], ['published', '已发布'], ['confirmed', '客户已确认']];

export function LeadsView({ query }: { query: URLSearchParams }) {
  const { base, workspace, go } = useWorkbench();
  const leads = useQuery({ queryKey: ['leads', workspace.id], queryFn: () => leadsOf(workspace.id), refetchInterval: 60_000 });
  const s = query.get('s') ?? 'all', f = query.get('f') ?? '', text = (query.get('t') ?? '').trim();
  const link = (patch: Record<string, string>) => {
    const params = new URLSearchParams(Object.entries({ s, f, t: text, ...patch }).filter(([, v]) => v && v !== 'all'));
    return `${base}/leads${params.size ? `?${params}` : ''}`;
  };
  const all = leads.data ?? [];
  const rows = useMemo(() => {
    let list = all.filter(lead => s === 'all' || stageOf(lead) === s);
    const quick = quickFilters.find(([key]) => key === f);
    if (quick) list = list.filter(quick[3]);
    else if ((followStatuses as readonly string[]).includes(f)) list = list.filter(lead => lead.follow.status === f);
    if (text) {
      const digits = text.replace(/\s/g, '');
      list = list.filter(lead => lead.title.includes(text) || (lead.customer?.name ?? '').includes(text) || (!!digits && (lead.customer?.phone ?? '').includes(digits)));
    }
    return [...list].sort((a, b) => Date.parse(latestOf(b).at) - Date.parse(latestOf(a).at));
  }, [all, s, f, text]);

  return <Shell nav="leads"><div className="page">
    <header className="page__head"><div><h1 className="page__title">线索</h1>
      <p className="page__sub">客户自助提交的需求，以及企业为客户预置并分享的方案。跟进状态与备注只有企业成员能看到。</p></div>
      <Link className="btn btn--primary" href={`${base}/new`}><Icon name="plus" size={16} strokeWidth={1.6}/>预置方案</Link></header>
    <div className="quick">{quickFilters.map(([key, label, icon, test]) =>
      <Link key={key} className="quick__item" aria-pressed={f === key} href={link({ f: f === key ? '' : key })}><Icon name={icon} size={20} strokeWidth={1.6}/>
        <span><b>{all.filter(test).length}</b><small>{label}</small></span></Link>)}</div>
    <div className="list-tools">
      <div className="segmented" role="group" aria-label="状态">{stages.map(([key, label]) =>
        <button key={key} aria-pressed={s === key} onClick={() => go(link({ s: key }), true)}>{label}<small>{all.filter(lead => key === 'all' || stageOf(lead) === key).length}</small></button>)}</div>
      <div className="chips" role="group" aria-label="跟进状态">{followStatuses.map(key =>
        <button key={key} className="chip" aria-pressed={f === key} onClick={() => go(link({ f: f === key ? '' : key }), true)}>{followStatusNames[key]}</button>)}</div>
      <label className="search"><Icon name="search" size={15} strokeWidth={1.6}/>
        <input key={text} placeholder="手机号、称呼或项目名" aria-label="搜索线索" defaultValue={text}
          onKeyDown={e => { if (e.key === 'Enter') go(link({ t: e.currentTarget.value.trim() }), true); }}
          onBlur={e => { if (e.currentTarget.value.trim() !== text) go(link({ t: e.currentTarget.value.trim() }), true); }}/></label>
    </div>
    {leads.isPending ? <p className="page-loading">正在读取线索…</p>
      : leads.error ? <Note kind="danger" title="线索读取失败">{leads.error.message}</Note>
        : rows.length ? <div className="table" role="table" aria-label="线索列表">
          <div className="table__head" role="row"><span/><span>项目 / 客户</span><span>状态</span><span>跟进</span><span>最近动作</span><span/></div>
          {rows.map(lead => { const a = actionsOf(lead), latest = latestOf(lead), image = imageOf(lead.schemes.find(imageOf));
            return <Link key={lead.id} className="table__row" role="row" href={`${base}/leads/${lead.id}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="thumb">{image ? <img src={image} alt=""/> : <Icon name="file" size={20} strokeWidth={1.6}/>}</span>
              <span className="cell-main"><b>{lead.title}</b><small>{who(lead)} · {lead.origin === 'member' ? '企业预置' : '客户自助'}</small>
                {a.contact && <em className="flag"><Icon name="phone" size={13}/> 请求联系</em>}{a.apply && <em className="flag"><Icon name="link" size={13}/> 绑定申请待批准</em>}</span>
              <span><StatusTag lead={lead}/></span>
              <span className={`follow follow--${lead.follow.status}`}>{followStatusNames[lead.follow.status]}</span>
              <span className="cell-event">{latest.text}<small>{ago(latest.at)}</small></span>
              <span className="chev"><Icon name="right" size={16} strokeWidth={1.6}/></span></Link>; })}
        </div>
          : <div className="panel" style={{ marginTop: 16 }}><div className="empty"><b>{all.length ? '没有符合条件的线索' : '还没有线索'}</b>
            {all.length ? <>换一个筛选条件，或 <Link className="text-link" href={`${base}/leads`}>清空筛选</Link></> : '客户在 H5 提交需求，或企业预置方案后，会出现在这里。'}</div></div>}
  </div></Shell>;
}

// ---------- 线索详情 ----------
type Tab = 'scheme' | 'client' | 'share';

export function LeadDetailView({ id }: { id: string }) {
  const { base, workspace } = useWorkbench();
  // Polls faster while this lead's scheme stills are being made (K06-9: each storey finishes on its own).
  const leads = useQuery({ queryKey: ['leads', workspace.id], queryFn: () => leadsOf(workspace.id),
    refetchInterval: query => { const found = query.state.data?.find(item => item.id === id); return found && stillsPending(found) ? 5000 : 30_000; } });
  const lead = leads.data?.find(item => item.id === id);
  if (leads.isPending) return <Shell nav="leads"><p className="page-loading">正在打开线索…</p></Shell>;
  if (!lead) return <Shell nav="leads"><div className="page"><div className="empty"><b>找不到这条线索</b>可能已被删除，或不属于本企业。
    <p style={{ marginTop: 16 }}><Link className="btn btn--secondary" href={`${base}/leads`}>回到线索</Link></p></div></div></Shell>;
  return <LeadWorkspace key={lead.id} lead={lead}/>;
}

function LeadWorkspace({ lead }: { lead: LeadView }) {
  const { base, workspace } = useWorkbench(), ro = !!workspace.support;
  const confirmedId = lead.confirmation?.schemeId;
  // Agent needs a space with finishes: drawings must be converted (or assisted) first.
  const agentBlocked = !lead.finishes.length || ['awaiting_drawing', 'converting', 'assisted_conversion', 'conversion_failed'].includes(lead.status)
    ? lead.status === 'assisted_conversion' ? '图纸完成辅助转换后，才能让 Agent 出方案。' : '空间还没有可铺贴的饰面，暂时不能让 Agent 出方案。' : '';
  // K06-4 (ADR-0021): the open conversation's working scheme sits in the scheme list as one entry, showing one version at a time.
  const conversation = useConversation(lead, !agentBlocked);
  const versions = conversation.data?.versions ?? [], adopted = conversation.data?.adopted ?? null;
  // ADR-0024: what the member is looking at lives in the address (?scheme=…&v=…&agent=1), so a refresh or a shared link
  // opens the same view. Without it (or when it no longer exists) the default is the confirmed scheme, else the first.
  const search = useSearchParams(), defaultId = confirmedId ?? lead.schemes[0]?.id;
  const [ver, setVer] = useState<number | null>(() => Number(search.get('v')) || null), shownN = Math.min(ver ?? versions.length, versions.length);
  const working = versions.length ? asScheme(versions[shownN - 1]) : undefined;
  const list: Shown[] = [...lead.schemes, ...working ? [working] : []];
  const [schemeId, setSchemeId] = useState(() => { const asked = search.get('scheme');
    return asked === 'work' || lead.schemes.some(s => s.id === asked) ? asked! : defaultId; });
  const [tab, setTab] = useState<Tab>('scheme'), [left, setLeft] = useState(true), [agent, setAgent] = useState(() => search.get('agent') === '1'), [view, setView] = useState<'image' | '3d' | 'plan'>('3d');
  const levels = levelsOf(lead.finishes), [level, setLevel] = useState(levels[0]?.[0] ?? '');
  const fallback = list.find(s => s.id === defaultId) ?? list[0];
  const current = schemeId === 'work' ? working ?? fallback : list.find(s => s.id === schemeId) ?? fallback;
  // K06-6: the Agent panel shows the open conversation or the history; a version of an archived conversation can be
  // looked at on the stage (read-only, never adopted) until the member goes back to the current view.
  const [history, setHistory] = useState<'list' | string | null>(null), [target, setTarget] = useState<string | null>(null);
  const [peek, setPeek] = useState<{ conversationId: string; versionId: string } | null>(null);
  const peeked = useConversationById(lead, peek?.conversationId ?? null).data?.versions.find(item => item.id === peek?.versionId);
  const scheme = peeked ? asScheme(peeked) : current;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const put = (key: string, value: string | null) => { if (value) params.set(key, value); else params.delete(key); };
    put('scheme', schemeId && schemeId !== defaultId ? schemeId : null);
    put('v', schemeId === 'work' && ver ? String(ver) : null);
    put('agent', agent ? '1' : null);
    const query = params.toString(), next = `${window.location.pathname}${query ? `?${query}` : ''}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', next);
  }, [schemeId, ver, agent, defaultId]);
  const latestN = versions.length, olderVersion = !!scheme?.version && scheme.version.n < latestN;
  const adoptedLetter = adopted ? letterOf(lead, adopted.schemeId) : '', adoptedPending = !!lead.schemes.find(s => s.id === adopted?.schemeId)?.pendingReview;
  const still = scheme?.render, a = actionsOf(lead);
  const scenePath = scheme?.version ? `versions/${scheme.id}/scene` : `schemes/${scheme?.id}/scene`;
  const scene = useQuery({ queryKey: ['lead-scene', lead.id, scheme?.id, scheme?.revision], enabled: view !== 'image' && !!scheme?.render,
    queryFn: () => get<{ scene: SceneSnapshot }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/${scenePath}`).then(r => r.scene) });
  // K06-9: the member frames the cover in 3D; the still is rendered in the background and replaces the cover when done.
  const [viewer, setViewer] = useState<SpatialScene | null>(null), cover = useCover(lead);
  const coverable = !!scheme?.render && !peeked && !ro;
  const framing = cover.isPending || pending(scheme?.nextCover);
  const coverNote = pending(scheme?.nextCover) ? '新封面出图中' : scheme?.nextCover?.status === 'failed' ? '新封面出图失败' : cover.error ? (cover.error as Error).message : '';
  const frame = () => { const shot = viewer?.getShot(); if (!shot || !scheme) return;
    cover.mutate({ target: scheme.version ? { kind: 'version', id: scheme.version.id } : { kind: 'scheme', id: scheme.id }, shot }); };
  const levelName = levels.find(([key]) => key === level)?.[1] ?? '';
  const follow = useFollow(lead), schemeActions = useSchemeActions(lead);
  const toggleLeft = () => { const next = !left; setLeft(next); if (next && narrow()) setAgent(false); };
  const toggleAgent = () => { const next = !agent; setAgent(next); if (next && narrow()) setLeft(false); };
  const pickScheme = (id: string) => { setPeek(null); const isVersion = versions.some(item => item.id === id); setSchemeId(isVersion ? 'work' : id); if (isVersion) setVer(null); };
  const showVersion = (id: string) => { const found = versions.find(item => item.id === id); if (!found) return;
    setPeek(null); setSchemeId('work'); setVer(found.n === latestN ? null : found.n); setView('image'); setTab('scheme'); if (!narrow()) setLeft(true); };

  const media = !scheme ? <div className="stage__plan"><p>{lead.status === 'assisted_conversion' ? '图纸在排队，整理户型并出方案后在这里显示' : lead.status === 'awaiting_drawing' ? '客户还没有上传图纸' : lead.status === 'conversion_failed' ? '客户的图纸没能自动识别' : '方案生成后在这里显示'}</p></div>
    : view !== 'image' ? <div className="stage__3d"><SchemeViewer scene={scene.data} plan={view === 'plan'} onReady={setViewer}
      tools={coverable && <button type="button" className="media-tag" onClick={frame} disabled={framing} title="按现在的角度出一张高清效果图，作为这套方案的封面">
        <Icon name="image" size={14}/>{framing ? '封面出图中…' : '用这个角度出图'}</button>}/></div>
      // eslint-disable-next-line @next/next/no-img-element
      : still?.imageHref ? <img className="stage__img" src={still.imageHref} alt={`${scheme.version ? `工作方案 v${scheme.version.n}` : `方案 ${labelOf(scheme)}`} 效果图（示意）`}/>
        : <div className="stage__plan"><p>{still?.status === 'failed' ? '效果图生成失败' : '效果图生成中，完成后在这里显示'}</p>
          {scheme.render && <button type="button" className="text-link" onClick={() => setView('3d')}>看 3D</button>}</div>;
  const reconfirm = lead.confirmation && !lead.confirmation.current;
  const hidden = !!scheme && (!!scheme.version || scheme.pendingReview || lead.status !== 'published');
  const tabs: [Tab, string][] = [['scheme', '方案'], ['client', '客户与跟进'], ['share', '分享与绑定']];
  const publish = usePublish(lead), [sharing, setSharing] = useState(false);
  const shareable = lead.origin === 'member' && lead.status === 'published' && !lead.customer;
  const actionError = (schemeActions.adopt.error ?? schemeActions.publish.error) as Error | null;
  // Adopting and publishing are confirmed in the workbench's own modal (same as binding actions), not window.confirm.
  const [ask, setAsk] = useState<{ title: string; text: string; action: string; danger?: boolean; run: () => void } | null>(null);
  const adopt = (id: string) => { const found = versions.find(item => item.id === id); if (!found) return;
    setAsk({ title: `采用 v${found.n}`, text: adopted && adoptedPending ? `会更新待审方案 ${adoptedLetter}（现在是 v${adopted.n}），客户仍看不到；核对后再发布。`
      : '采用后成为线索的一套待审方案，客户仍看不到；核对后再发布。', action: '采用', run: () => schemeActions.adopt.mutate(id) }); };
  const v = scheme?.version;
  const foot = peeked ? <><span className="hint">历史对话里的版本，只读，不能采用。</span>
      <button className="btn btn--secondary btn--grow" onClick={() => setPeek(null)}>回到当前画面</button></>
    : v ? adopted?.n === v.n
      ? <><span className="hint">{`v${v.n} 已采用为方案 ${adoptedLetter}。继续和 Agent 改出新版本后，可以再采用来更新它。`}</span>
        <button className="btn btn--secondary btn--grow" onClick={() => setSchemeId(adopted.schemeId)}>查看方案 {adoptedLetter}</button></>
      : <><span className="hint">{actionError ? actionError.message : v.stale ? '空间在这一版生成后已经变化，不能采用，请让 Agent 按现在的空间重新出方案。'
          : `工作方案客户看不到。${adopted ? adoptedPending ? `采用后更新方案 ${adoptedLetter}（现在是 v${adopted.n}）` : `方案 ${adoptedLetter} 已发布，采用后另成一套待审方案` : '采用后成为待审方案'}，核对后再发布。`}</span>
        <button className="btn btn--primary btn--grow" disabled={ro || v.stale || schemeActions.adopt.isPending} {...roProps(ro)} onClick={() => adopt(v.id)}>{schemeActions.adopt.isPending ? '正在采用…' : `采用 v${v.n}`}</button></>
    : scheme?.pendingReview ? <><span className="hint">{actionError ? actionError.message : `待审方案 ${labelOf(scheme)} 客户看不到。核对效果图与清单后发布${lead.status === 'published' ? '' : '；线索发布后客户才能看到'}。`}</span>
      <button className="btn btn--primary btn--grow" disabled={ro || schemeActions.publish.isPending} {...roProps(ro)} onClick={() => setAsk({ title: `发布方案 ${labelOf(scheme)}`, text: '发布后客户就能看到这套方案。', action: '发布', run: () => schemeActions.publish.mutate(scheme.id) })}>{schemeActions.publish.isPending ? '正在发布…' : `发布方案 ${labelOf(scheme)}`}</button></>
    : lead.status === 'assisted_conversion' ? <><span className="hint">客户的图纸在排队：整理户型后出方案，直接发布给客户。</span>
    <Link className="btn btn--primary btn--grow" href={`${base}/leads/${lead.id}/assist`}>整理图纸</Link></>
    : lead.status === 'pending_review' ? <><span className="hint">{publish.error ? (publish.error as Error).message : `${lead.reviewReason ?? '企业设置为全部审核后发布'}。核对方案后发布给客户。`}</span>
      <button className="btn btn--primary btn--grow" disabled={ro || publish.isPending} {...roProps(ro)} onClick={() => setAsk({ title: '发布给客户', text: '发布后客户就能看到这些方案。', action: '发布', run: () => publish.mutate() })}>{publish.isPending ? '正在发布…' : '发布给客户'}</button></>
    : shareable && !a.contact ? <><span className="hint">{lead.sharing.shares.some(s => !s.revokedAt && !s.usedAt) ? '已有有效的分享码；可以再新建一个，发给另一个联系方式。' : '还没有绑定客户。生成分享码发给客户。'}</span>
      <button className="btn btn--primary btn--grow" disabled={ro} {...roProps(ro)} onClick={() => setSharing(true)}><Icon name="link" size={16} strokeWidth={1.6}/>分享给客户</button></>
    : a.contact ? <><span className="hint">客户请求联系{lastPreferred(lead) ? `，方便时间：${lastPreferred(lead)}` : ''}。回电后标记，线索会移出「今日」的请求联系。</span>
    <button className="btn btn--primary btn--grow" disabled={ro || follow.isPending} {...roProps(ro)} onClick={() => follow.mutate('contacted')}>已回电，标记为已联系</button></> : null;
  const showAgent = agent && !agentBlocked;
  // K06-3: while the Agent works the stage gets a busy layer, and (unless the member took over) follows its current step's floor.
  const { slug } = useWorkbench();
  const catalog = useQuery({ queryKey: ['catalog', slug], queryFn: () => get<{ catalog: ClientCatalogView }>(`/api/client/${encodeURIComponent(slug)}/catalog`).then(r => r.catalog), staleTime: 5 * 60_000 });
  const [process, setProcess] = useState<Process>({ running: false, step: null, count: 0 });
  const [focus, setFocus] = useState<Focus | null>(null), [following, setFollowing] = useState(true);
  const levelOfFinish = (id: string | undefined) => (lead.spaceFinishes ?? lead.finishes).find(f => f.id === id)?.levelId ?? '';
  useEffect(() => { if (process.running) setFollowing(true); else setFocus(current => current?.live ? null : current); }, [process.running]);
  useEffect(() => {
    const step = process.step;
    if (!process.running || !step) return;
    setFocus({ finishIds: step.finishIds, title: step.title, summary: step.summary, live: true });
    if (following && step.finishIds.length && levelOfFinish(step.finishIds[0])) setLevel(levelOfFinish(step.finishIds[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [process.step?.seq, process.running]);
  const takeOver = () => { if (process.running) setFollowing(false); };
  // K06-5: compare the stage's scheme (right) with any version or lead scheme (left); 3D first, a split line when the covers match.
  const [cmpKey, setCmpKey] = useState<string | null>(null), [cmpCard, setCmpCard] = useState(true);
  const keyOf = (s: Shown) => s.version ? `ver:${s.id}` : `scheme:${s.id}`, nameOf = (s: Shown) => s.version ? `v${s.version.n}` : `方案 ${labelOf(s)}`;
  const byKey = (key: string): Shown | undefined => { const [kind, id] = key.split(':'); const found = kind === 'ver' ? versions.find(x => x.id === id) : undefined;
    return found ? asScheme(found) : kind === 'scheme' ? lead.schemes.find(x => x.id === id) : undefined; };
  const baseKey = (s: Shown | undefined) => { const b = s?.version?.base; if (!b) return null;
    if (b.kind === 'scheme') return `scheme:${b.schemeId}`; const found = versions.find(x => x.n === b.n); return found ? `ver:${found.id}` : null; };
  const cmpOptions: CompareOption[] = [...versions.map(x => ({ key: `ver:${x.id}`, label: `v${x.n}` })), ...lead.schemes.map(x => ({ key: `scheme:${x.id}`, label: `方案 ${labelOf(x)}` }))]
    .filter(option => !scheme || option.key !== keyOf(scheme));
  const cmpLeft = cmpKey ? byKey(cmpKey) : undefined;
  const cmp = cmpLeft && scheme && !peeked && view !== 'plan' && cmpLeft.id !== scheme.id ? { left: cmpLeft, right: scheme } : null;
  const leftScene = useQuery({ queryKey: ['lead-scene', lead.id, cmpLeft?.id, cmpLeft?.revision], enabled: !!cmp && view === '3d' && !!cmpLeft?.render,
    queryFn: () => get<{ scene: SceneSnapshot }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/${cmpLeft?.version ? `versions/${cmpLeft.id}` : `schemes/${cmpLeft?.id}`}/scene`).then(r => r.scene) });
  const compare = (left?: string | null) => { const next = left ?? baseKey(scheme) ?? cmpOptions.at(-1)?.key ?? null; if (!next) return;
    setCmpKey(next); setCmpCard(true); setFocus(null); if (view === 'plan') setView('3d'); };
  useEffect(() => { if (process.running) setCmpKey(null); }, [process.running]);
  const cmpFocus = cmp && cmpCard ? compareFocus(lead, cmp.left, cmp.right, nameOf(cmp.left), nameOf(cmp.right)) : null;
  // K06-9: a new version opens on the stage at once in live 3D (drawn by this browser); its stills render in the background.
  // A member who picked 效果图 during the turn keeps it and sees the still being made.
  const [imagePinned, setImagePinned] = useState(false), seenN = useRef<number | null>(null);
  useEffect(() => { if (process.running) setImagePinned(false); }, [process.running]);
  useEffect(() => {
    if (!conversation.data) return;
    const before = seenN.current; seenN.current = latestN;
    if (before === null || latestN <= before) return;
    setPeek(null); setSchemeId('work'); setVer(null);
    if (view === 'image' && !imagePinned) setView('3d');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestN, !!conversation.data]);
  const pickView = (next: typeof view) => { setView(next); if (next === 'image' && process.running) setImagePinned(true); takeOver(); };
  const focusStep = (step: StepView) => {
    if (step.finishIds.length && levelOfFinish(step.finishIds[0])) setLevel(levelOfFinish(step.finishIds[0]));
    setFocus({ finishIds: step.finishIds, title: step.title, summary: step.summary, live: false });
  };
  const peekAt = (conversationId: string, versionId: string) => { setPeek({ conversationId, versionId }); setView('image'); setTab('scheme'); if (!narrow()) setLeft(true); };
  /** From a lead scheme to the turn that made it: the open conversation, or that archived conversation in the history. */
  const trace = (origin: AgentOrigin) => { setAgent(true); setHistory(origin.current ? null : origin.conversationId); setTarget(origin.taskId); if (narrow()) setLeft(false); };
  const lookBack = (step: StepView, n: number | null) => {
    const found = n ? versions.find(item => item.n === n) : undefined;
    if (found) showVersion(found.id);
    if (step.finishIds.length && levelOfFinish(step.finishIds[0])) setLevel(levelOfFinish(step.finishIds[0]));
    setFocus({ finishIds: step.finishIds, title: step.title, summary: step.summary, live: process.running });
  };

  return <Shell nav="leads"><section className={`canvas${left ? ' has-left' : ''}${showAgent ? ' has-right' : ''}`}>
    <div className={`stage${cmp ? ' is-cmp' : ''}`}>{cmp ? <CompareStage left={cmp.left} right={cmp.right} leftLabel={nameOf(cmp.left)} rightLabel={nameOf(cmp.right)}
      view={view === 'image' ? 'image' : '3d'} leftScene={leftScene.data} rightScene={scene.data} onThreeD={() => setView('3d')}/> : media}
      {process.running && <BusyLayer step={process.step} count={process.count}/>}</div>
    {(cmpFocus ?? focus) && <FocusCard focus={(cmpFocus ?? focus)!} levelName={levelName} levelId={level} plan={catalog.data?.demoVilla.plan} planFinishes={catalog.data?.demoVilla.finishes ?? []}
      following={following} onFollow={() => { setFollowing(true); const id = process.step?.finishIds[0]; if (levelOfFinish(id)) setLevel(levelOfFinish(id)); }}
      onClose={() => cmpFocus ? setCmpCard(false) : setFocus(null)}/>}
    {cmp ? <CompareBar options={cmpOptions} leftKey={keyOf(cmp.left)} rightLabel={nameOf(cmp.right)} onPick={key => { setCmpKey(key); setCmpCard(true); }} onExit={() => setCmpKey(null)}/>
    : <div className="caption"><b>{scheme ? peeked ? `历史对话 v${peeked.n} · ${scheme.name}` : v ? `工作方案 v${v.n}${olderVersion ? '（历史版本）' : ''} · ${scheme.name}` : `方案 ${labelOf(scheme)} · ${scheme.name}` : '还没有方案'}</b>
      {scheme && <span>{peeked ? '只读 · 客户不可见' : hidden ? v ? `客户不可见${adopted?.n === v.n ? ` · 已采用为方案 ${adoptedLetter}` : ''}` : '待审 · 客户不可见' : `修订 ${scheme.revision}${scheme.id === confirmedId ? (reconfirm ? ' · 确认后又调整过' : ' · 客户已确认') : ''}`} · {view === 'image' ? '效果图示意' : view === 'plan' ? '平面图 · 拖动平移' : '拖动旋转'}{coverNote ? ` · ${coverNote}` : ''}</span>}
      {scheme && <SchemeInfo scheme={scheme} title={`${labelOf(scheme)} · ${scheme.name}`} className="caption__info"/>}</div>}
    {left && <aside className="float float--left" aria-label="方案与客户">
      <header className="float__head"><Link className="back" href={`${base}/leads`}><Icon name="back" size={16}/> 线索</Link>
        <h1 className="lead-title">{lead.title}</h1>
        <p className="muted"><StatusTag lead={lead}/> {lead.origin === 'member' ? '企业预置' : '客户自助'} · {ago(lead.createdAt)}
          {a.contact && <span className="tag tag--act">请求联系</span>}{a.apply && <span className="tag tag--act">绑定申请</span>}</p>
        <div className="segmented" role="tablist">{tabs.map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
      </header>
      <div className="float__body">{tab === 'scheme' ? <SchemeTab lead={lead} list={list} scheme={scheme} latestN={latestN} onPick={pickScheme} level={level} levelName={levelName} onTrace={agentBlocked ? undefined : trace}/>
        : tab === 'client' ? <ClientTab lead={lead} follow={follow}/> : <ShareTab lead={lead} onShare={() => setSharing(true)}/>}</div>
      {foot && <footer className="float__foot">{foot}</footer>}
    </aside>}
    {showAgent && (history
      ? <HistoryPanel lead={lead} view={history} target={target} onList={() => { setHistory('list'); setTarget(null); }} onOpen={id => { setHistory(id); setTarget(null); }}
        onBack={() => { setHistory(null); setTarget(null); }} onClose={() => setAgent(false)} onPeek={peekAt}
        onFocus={(conversationId, step, versionId) => { if (versionId) peekAt(conversationId, versionId); focusStep(step); }}/>
      // The turn starts from what the member looks at; a peeked archived version is not a base, so the current view is sent.
      : <AgentPanel lead={lead} shown={current} onClose={() => setAgent(false)} onShow={showVersion} onAdopt={adopt} onProcess={setProcess} onFocus={lookBack}
        onCompare={id => { const found = versions.find(x => x.id === id); if (!found) return; showVersion(id); compare(baseKey(asScheme(found))); setView('3d'); }}
        onHistory={view => { setHistory(view); setTarget(null); }} target={target}/>)}
    <ShareDialog lead={lead} open={sharing} onClose={() => setSharing(false)}/>
    <Modal open={!!ask} onClose={() => setAsk(null)} label={ask?.title ?? '确认'}>{ask && <>
      <h2>{ask.title}</h2><p>{ask.text}</p>
      <div className="modal-actions"><button className="btn btn--secondary" onClick={() => setAsk(null)}>取消</button>
        <button className={`btn ${ask.danger ? 'btn--danger' : 'btn--primary'}`} onClick={() => { ask.run(); setAsk(null); }}>{ask.action}</button></div>
    </>}</Modal>
    <div className="toolbar" role="toolbar" aria-label="画面">
      <button className="tool" aria-pressed={left} onClick={toggleLeft} aria-label={left ? '收起方案面板' : '打开方案面板'}><Icon name="panel" size={18} strokeWidth={1.6}/></button>
      {levels.length > 1 && <><span className="toolbar__sep"/><div className="segmented segmented--bare" role="group" aria-label="楼层">{levels.map(([key, name]) =>
        <button key={key} aria-pressed={level === key} onClick={() => { setLevel(key); takeOver(); }}>{name}</button>)}</div></>}
      {scheme && <><span className="toolbar__sep"/><div className="segmented segmented--bare" role="group" aria-label="查看方式">
        <button aria-pressed={view === '3d'} onClick={() => pickView('3d')} disabled={!scheme.render}><Icon name="cube" size={15} strokeWidth={1.6}/>3D</button>
        <button aria-pressed={view === 'image'} onClick={() => pickView('image')}><Icon name="image" size={15} strokeWidth={1.6}/>效果图</button>
        <button aria-pressed={view === 'plan'} onClick={() => pickView('plan')} disabled={!scheme.render}><Icon name="plan" size={15} strokeWidth={1.6}/>平面图</button></div></>}
      {v && !peeked && latestN > 1 && <><span className="toolbar__sep"/><div className="segmented segmented--bare" role="radiogroup" aria-label="版本">{versions.slice(-5).map(item =>
        <button key={item.id} role="radio" aria-checked={item.n === v.n} aria-pressed={item.n === v.n} onClick={() => setVer(item.n === latestN ? null : item.n)}
          title={adopted?.n === item.n ? `已采用为方案 ${adoptedLetter}` : undefined}>v{item.n}{adopted?.n === item.n && <i className="ver-dot" aria-label="已采用"/>}</button>)}</div></>}
      {scheme && !peeked && cmpOptions.length > 0 && view !== 'plan' && !process.running && <button className="tool tool--label" aria-pressed={!!cmp}
        onClick={() => cmp ? setCmpKey(null) : compare()}><Icon name="layers" size={15} strokeWidth={1.6}/> 对比</button>}
      <span className="toolbar__sep"/>
      <button className="tool tool--label" aria-pressed={showAgent} onClick={toggleAgent} disabled={!!agentBlocked} title={agentBlocked || undefined}><Icon name="spark" size={16} strokeWidth={1.6}/> Agent</button>
    </div>
  </section></Shell>;
}
const lastPreferred = (lead: LeadView) => lead.events.filter(e => e.contactRequested).at(-1)?.preferredTime ?? null;

/** Follow status and notes write through the server, then replace the lead in the shared list cache. */
function useFollow(lead: LeadView) {
  const { workspace } = useWorkbench(), queries = useQueryClient();
  const replace = (next: LeadView) => queries.setQueryData<LeadView[]>(['leads', workspace.id], list => list?.map(item => item.id === next.id ? next : item));
  return useMutation({
    mutationFn: (status: FollowStatus) => post<{ lead: LeadView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/follow`, { operationId: operationId(), status }).then(r => tidy(r.lead)),
    onSuccess: replace,
  });
}
/** Review-all workspaces only (ADR-0013): publish a request that waits for a member. */
function usePublish(lead: LeadView) {
  const { workspace } = useWorkbench(), queries = useQueryClient();
  return useMutation({
    mutationFn: () => post<{ lead: LeadView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/publish`, { operationId: operationId() }).then(r => tidy(r.lead)),
    onSuccess: next => queries.setQueryData<LeadView[]>(['leads', workspace.id], list => list?.map(item => item.id === next.id ? next : item)),
  });
}
function useAddNote(lead: LeadView) {
  const { workspace } = useWorkbench(), queries = useQueryClient();
  return useMutation({
    mutationFn: (note: string) => post<{ lead: LeadView }>(`/api/workspaces/${workspace.id}/leads/${lead.id}/notes`, { operationId: operationId(), note }).then(r => tidy(r.lead)),
    onSuccess: next => queries.setQueryData<LeadView[]>(['leads', workspace.id], list => list?.map(item => item.id === next.id ? next : item)),
  });
}

function SchemeTab({ lead, list, scheme, latestN, onPick, level, levelName, onTrace }: { lead: LeadView; list: Shown[]; scheme: Shown | undefined; latestN: number; onPick: (id: string) => void;
  level: string; levelName: string; /** K06-6: open the conversation turn a scheme came from. */ onTrace?: (origin: AgentOrigin) => void }) {
  if (!scheme) return <p className="muted">{lead.status === 'assisted_conversion' ? '客户的图纸在排队，整理户型后出方案。'
    : lead.status === 'conversion_failed' ? `图纸没能自动识别：${lead.conversionError ?? ''}客户可以重新上传，或交给企业整理。`
      : lead.status === 'converting' ? '图纸正在自动识别。' : lead.status === 'awaiting_drawing' ? '客户还没有上传图纸。' : '还没有方案。可以打开 Agent 助手，让它在企业目录内出整体方案。'}</p>;
  const confirmedId = lead.confirmation?.schemeId;
  // ADR-0026: what the customer asked for plus whatever this scheme or version tiles, grouped by room on this storey.
  const tiled = new Set([...lead.finishIds, ...scheme.surfaceDesign.tilings.map(t => t.finishId)]), soft = scheme.softStyle;
  const here = (lead.spaceFinishes ?? lead.finishes).filter(f => (f.levelId ?? '') === level && tiled.has(f.id));
  const rooms = [...new Map(here.map(f => [f.room ?? '', here.filter(x => (x.room ?? '') === (f.room ?? ''))])).entries()];
  const partOf = (f: (typeof here)[number]) => `${f.room && f.name.startsWith(f.room) ? f.name.slice(f.room.length) || f.name : f.name}${f.roles?.length ? `（${f.roles.join('、')}）` : ''}`;
  return <>
    <ul className="schemes">{list.map(item => <li key={item.id}><button className={`scheme${item.version ? ' scheme--cand' : ''}`} aria-pressed={item.id === scheme.id} onClick={() => onPick(item.id)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {imageOf(item) ? <img className="scheme__thumb" src={imageOf(item)!} alt=""/> : <span className="scheme__thumb"/>}
      <span className="scheme__main"><b>{item.version ? '工作方案' : labelOf(item)} · {item.name}</b><small>{item.summary}</small></span>
      <span className="scheme__meta">{item.id === confirmedId ? '客户已确认' : item.version ? <span className="tag tag--act">{item.version.stale ? '已过期' : `v${latestN}`}</span>
        : item.pendingReview || lead.status !== 'published' ? <span className="tag tag--act">待审</span> : `修订 ${item.revision}`}</span>
    </button></li>)}</ul>
    {!scheme.version && scheme.agentOrigin && onTrace && <p className="origin"><Icon name="spark" size={14} strokeWidth={1.6}/>
      <span>来自 Agent 对话 · {new Date(scheme.agentOrigin.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</span>
      <button type="button" className="text-link" onClick={() => onTrace(scheme.agentOrigin!)}>查看对话</button></p>}
    <section className="sect" style={{ marginTop: 22 }}><h3 className="sect__title">{levelName}硬装<small>{scheme.version ? `工作方案 v${scheme.version.n}` : `方案 ${labelOf(scheme)}`} · 示意素材</small></h3>
      {here.length ? rooms.map(([room, finishes]) => <div key={room} className="kv-group">
        {rooms.length > 1 && <h4 className="kv-group__room">{room.replace(levelName, '') || '楼梯与其他'}</h4>}
        {finishes.map(finish => <div key={finish.id} className="kv"><span>{rooms.length > 1 ? partOf(finish) : finish.name}</span><b>{finishLine(scheme, finish)}</b></div>)}</div>)
        : <p className="muted small">本层没有铺贴饰面</p>}</section>
    {soft && <section className="sect"><h3 className="sect__title">软装 · {soft.name}</h3><p className="muted small">{soft.line}</p>
      <div className="palette">{soft.palette.map(color => <i key={color} style={{ background: color }}/>)}</div>
      {scheme.softChoices.length > 1 && <p className="muted small" style={{ marginTop: 8 }}>客户可切换：{scheme.softChoices.map(c => c.name).join('、')}</p>}</section>}
    {scheme.issues.length > 0 && <section className="sect"><h3 className="sect__title">校验提示</h3>
      {scheme.issues.map((issue, i) => <Note key={i} kind="hint" title={scheme.version ? '提示' : '排版'}>{issue.message}</Note>)}</section>}
  </>;
}

function ClientTab({ lead, follow }: { lead: LeadView; follow: ReturnType<typeof useFollow> }) {
  const { slug, workspace } = useWorkbench(), ro = !!workspace.support;
  const catalog = useQuery({ queryKey: ['catalog', slug], queryFn: () => get<{ catalog: { stones: { id: string; version: number; name: string }[] } }>(`/api/client/${encodeURIComponent(slug)}/catalog`).then(r => r.catalog), staleTime: 5 * 60_000 });
  // Names from the schemes' own stone data first (always present), then the catalog; never show internal IDs.
  const known = [...lead.schemes.flatMap(s => s.surfaceDesign.stones), ...(catalog.data?.stones ?? [])];
  const stones = lead.stones.map(ref => known.find(s => s.id === ref.stoneId && s.version === ref.stoneVersion)?.name.replace(/（示意）$/, '') ?? (catalog.isPending ? '…' : '已下架的石材'));
  const [note, setNote] = useState(''), addNote = useAddNote(lead);
  const submit = (event: FormEvent) => { event.preventDefault(); const text = note.trim(); if (!text || addNote.isPending) return; addNote.mutate(text, { onSuccess: () => setNote('') }); };
  const levels = levelsOf(lead.finishes).map(([, name]) => name);
  const feed = [
    ...(lead.origin === 'customer' ? [{ at: lead.createdAt, text: lead.source === 'drawing' ? '提交了图纸需求' : '提交了方案需求', strong: false, quote: lead.note }] : []),
    ...lead.events.map(e => ({ at: e.createdAt, strong: e.contactRequested, quote: e.message,
      text: e.kind === 'confirmation' ? `确认了方案 ${String.fromCharCode(64 + (lead.schemes.find(s => s.id === e.schemeId)?.ordinal ?? 1))} · 修订 ${e.schemeRevision}` : e.contactRequested ? `请求联系${e.preferredTime ? ` · ${e.preferredTime}` : ''}` : '留言' })),
    ...lead.sharing.applications.map(x => ({ at: x.createdAt, text: `${maskPhone(x.applicant.phone)} 申请绑定`, strong: false, quote: x.note })),
  ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
  const error = (follow.error ?? addNote.error) as ClientError | null;
  return <>
    <section className="sect"><div className="kv"><span>客户</span>{lead.customer ? <><b className="phone-full">{spacedPhone(lead.customer.phone)}</b>
      <small className="muted">{lead.customer.name && !lead.customer.name.startsWith('手机用户') ? lead.customer.name : '未留称呼'} · 已验证手机号</small></> : <b className="muted">尚未绑定</b>}</div>
      <div className="kv"><span>户型</span><b>{sourceText(lead)}</b></div>
      <div className="kv"><span>饰面</span><b>{lead.finishes.length ? `${lead.finishes.length} 处 · ${levels.join('、')}` : '图纸转换后确定'}</b></div>
      <div className="kv"><span>石材</span><b>{stones.join('、') || '—'}</b></div>
      {preferenceText(lead) && <div className="kv"><span>偏好</span><b>{preferenceText(lead)}</b></div>}
      {lead.note && <div className="kv"><span>说明</span><b>{lead.note}</b></div>}</section>
    <section className="sect"><h3 className="sect__title">跟进<small>仅企业成员可见</small></h3>
      <div className="segmented segmented--wrap" role="radiogroup" aria-label="跟进状态">{followStatuses.map(key =>
        <button key={key} role="radio" aria-checked={lead.follow.status === key} disabled={ro || follow.isPending} {...roProps(ro)} onClick={() => { if (lead.follow.status !== key) follow.mutate(key); }}>{followStatusNames[key]}</button>)}</div>
      <form onSubmit={submit} style={{ marginTop: 10 }}>
        <textarea className="input" rows={2} maxLength={500} aria-label="内部备注" value={note} disabled={ro} placeholder={ro ? '平台支持为只读访问，不能添加备注。' : '内部备注，例如：已约周六到店看样。'} onChange={e => setNote(e.target.value)}/>
        <div style={{ marginTop: 8 }}><button className="btn btn--secondary btn--sm" type="submit" disabled={ro || !note.trim() || addNote.isPending} {...roProps(ro)}>{addNote.isPending ? '正在添加…' : '添加备注'}</button></div></form>
      {error && <Note kind="danger" title="没有保存">{error.message}</Note>}
      {(lead.follow.notes.length > 0 || lead.follow.history.length > 0) && <ol className="feed" style={{ marginTop: 8 }}>{[
        ...lead.follow.notes.map(n => ({ key: n.id, at: n.at, body: <>{n.text}<small className="muted">{n.by.name ?? '成员'}</small></> })),
        ...lead.follow.history.map((h, i) => ({ key: `h${i}`, at: h.at, body: <span className="muted">{h.by.name ?? '成员'} 改为「{followStatusNames[h.status]}」</span> })),
      ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at)).map(item => <li key={item.key}><time dateTime={item.at}>{when(item.at)}</time><span>{item.body}</span></li>)}</ol>}
    </section>
    <section className="sect"><h3 className="sect__title">客户动作</h3>{feed.length ? <ol className="feed">{feed.map((item, i) =>
      <li key={i}><time dateTime={item.at}>{when(item.at)}</time><span className={item.strong ? 'strong' : undefined}>{item.text}{item.quote && <q>{item.quote}</q>}</span></li>)}</ol>
      : <p className="muted small">还没有客户动作。</p>}</section>
  </>;
}

const historyText: Record<string, string> = { share: '分享', bind: '绑定客户', unbind: '解绑客户', revoke: '撤销分享码', apply: '提交绑定申请', approve: '批准绑定', reject: '拒绝绑定' };
const methodText: Record<string, string> = { phone: '指定手机号', code: '分享码', approval: '成员批准' };
function ShareTab({ lead, onShare }: { lead: LeadView; onShare: () => void }) {
  const ro = !!useWorkbench().workspace.support;
  const { ask, dialog } = useBindingActions(lead);
  if (lead.origin === 'customer') return <p className="muted">客户自助提交的项目属于客户本人，不需要分享与绑定。</p>;
  const { shares, applications, history } = lead.sharing, now = Date.now();
  const shareState = (s: LeadView['sharing']['shares'][number]) => s.revokedAt ? '已撤销' : s.usedAt ? '已使用' : s.expiresAt && Date.parse(s.expiresAt) < now ? '已过期' : '有效';
  return <>
    {dialog}
    {lead.customer && <div className="share"><div className="share__head"><b>主客户 · {lead.customer.name && !lead.customer.name.startsWith('手机用户') ? lead.customer.name : '客户'}</b>
      <button className="btn btn--danger btn--sm" disabled={ro} {...roProps(ro)} onClick={() => ask({ kind: 'unbind' })}>解绑</button></div>
      <p className="num">{spacedPhone(lead.customer.phone)} · 解绑后客户不能再打开这个方案，可以重新分享给其他人。</p></div>}
    {applications.filter(x => x.status === 'pending').map(x => <div key={x.id} className="share"><div className="share__head"><b>绑定申请 · <span className="num">{spacedPhone(x.applicant.phone)}</span></b><span className="tag tag--act">待批准</span></div>
      <p>{x.note ?? '未填写说明'} · {ago(x.createdAt)}</p>
      <div className="row-actions"><button className="btn btn--primary btn--sm" disabled={ro} {...roProps(ro)} onClick={() => ask({ kind: 'approve', applicationId: x.id, phone: x.applicant.phone })}>核对无误，批准绑定</button>
        <button className="btn btn--danger btn--sm" disabled={ro} {...roProps(ro)} onClick={() => ask({ kind: 'reject', applicationId: x.id, phone: x.applicant.phone })}>拒绝</button></div></div>)}
    {shares.map(s => <div key={s.id} className="share"><div className="share__head"><b>{s.targetPhone ? <>指定手机号 · <span className="num">{s.targetPhone.replace(/^\+86/, '').replace(/\*+/, ' **** ')}</span></> : '分享码 · 不指定手机号'}</b>
      <span className="tag">{shareState(s)}</span></div>
      <p>{s.targetPhone ? '客户用该手机号登录即自动绑定；其他号码只能预览或提交申请。' : '第一位登录的客户绑定。'}{s.expiresAt && <>有效至 <span className="num">{day(s.expiresAt)}</span>。</>}</p>
      {shareState(s) === '有效' && <div className="row-actions"><button className="btn btn--secondary btn--sm" disabled={ro} {...roProps(ro)} onClick={() => ask({ kind: 'revoke', shareId: s.id })}>撤销分享码</button></div>}</div>)}
    {!shares.length && !lead.customer && <p className="muted small">还没有分享。</p>}
    {lead.status === 'published' && !lead.customer && <div style={{ marginTop: 12 }}><button className="btn btn--secondary btn--sm" disabled={ro} {...roProps(ro)} onClick={onShare}><Icon name="plus" size={14}/>新建分享</button></div>}
    {history.length > 0 && <section className="sect"><h3 className="sect__title">记录</h3><ol className="feed">{[...history].reverse().map((h, i) =>
      <li key={i}><time dateTime={h.createdAt}>{when(h.createdAt)}</time><span>{historyText[h.kind] ?? h.kind}{h.method ? ` · ${methodText[h.method] ?? h.method}` : ''}</span></li>)}</ol></section>}
  </>;
}
