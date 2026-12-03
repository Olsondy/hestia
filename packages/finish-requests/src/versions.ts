import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { DomainError, idSchema, spatialStateSchema, type SpatialState } from '../../contracts/src/project';
import type { StoneSpec, SurfaceDesign, Tiling } from '../../contracts/src/finishes';
import type { SoftStyle, SoftStyleReference } from '../../contracts/src/soft-styles';
import { adoptSchemeVersionSchema, setCoverSchema, type SchemeCandidateIssue, type SchemeDecision, type SchemeDiff, type SchemeVersionView, type VersionBase } from '../../contracts/src/agent-schemes';
import type { LeadView } from '../../contracts/src/finish-requests';
import type { SceneSnapshot } from '../../contracts/src/scene';
import { orm, transaction } from '../../persistence/src/client';
import { conversations, finishRequests, finishSchemeRevisions, finishSchemes, projectRenders, projects, schemeVersions } from '../../persistence/src/schema';
import { actorOf, type Principal } from '../../workspaces/src/access';
import { workspaceStones } from '../../finishes/src/catalog';
import { inspectSurfaceDesign } from '../../finishes/src/plan';
import { softStyleCatalog, workspaceSoftStyles } from '../../soft-styles/src/catalog';
import { styledState } from '../../soft-styles/src/state';
import { enqueueSchemeRender, enqueueShotRender, renderStatuses } from '../../renders/src/service';
import { coverIds, coverOf, shownRenderId, stillView } from './stills';
import type { CameraShot } from '../../contracts/src/renders';
import { lookupOf, resolveScheme } from './scheme-check';
import { MAX_SCHEMES, memberRequest, once, sha } from './agent';
import { listLeads, requestColumns, type RequestRow } from './service';

// K06-4 (ADR-0021): one working scheme per conversation, saved as versions. The application, not the model, decides
// whether a turn makes a version: something was changed, the whole check passed and the result differs from the latest
// version. Adopting a version is the only confirmation: the first adoption makes a lead scheme pending review, a later
// one updates it while it is still pending, or adds a new pending scheme once it has been published.

type TilingGroup = SchemeDecision['tilings'][number];
/** The design a turn starts from, as the loop's draft and the model's base scheme see it. */
export type BaseDesign = { label: string; name: string; summary: string; design: SurfaceDesign; softStyle: SoftStyleReference | null; softChoices: SoftStyleReference[] };

const patterns: Record<Tiling['pattern'], string> = { straight: '直铺', 'running-bond': '工字铺', herringbone: '人字铺', diagonal: '斜铺' };
const mm = (metres: number) => Math.round(metres * 1000);
const stoneName = (stones: StoneSpec[], id: string) => (stones.find(stone => stone.id === id)?.name ?? id).replace(/（示意）$/, '');
/** 「白色细纹大理石 1200×1200 直铺 + 深色金脉石波打线 180」 */
export const tilingLine = (tiling: Tiling, stones: StoneSpec[]) => `${stoneName(stones, tiling.stoneId)} ${mm(tiling.tile.length)}×${mm(tiling.tile.width)} ${patterns[tiling.pattern]}`
  + (tiling.border ? ` + ${stoneName(stones, tiling.border.stoneId)}波打线 ${mm(tiling.border.width)}` : '');
export const versionLabel = (base: VersionBase) => base.kind === 'version' ? `v${base.n}` : `方案 ${String.fromCharCode(64 + base.ordinal)}`;

/** A design's tilings as tool-call groups (one per finish), the shape the loop's draft keeps. */
export const groupsOf = (design: SurfaceDesign): TilingGroup[] => design.tilings.map(tiling => ({ finishIds: [tiling.finishId], stoneId: tiling.stoneId,
  tile: { lengthMm: mm(tiling.tile.length), widthMm: mm(tiling.tile.width) }, pattern: tiling.pattern,
  ...(tiling.border ? { border: { stoneId: tiling.border.stoneId, widthMm: mm(tiling.border.width) } } : {}) }));

/** Equal when the tilings (stone, size, pattern, border per finish) and the soft styles are the same. */
const normalized = (design: SurfaceDesign, softStyle: SoftStyleReference | null, softChoices: SoftStyleReference[]) => JSON.stringify({
  tilings: [...design.tilings].sort((a, b) => a.finishId.localeCompare(b.finishId)).map(t => [t.finishId, t.stoneId, mm(t.tile.length), mm(t.tile.width), t.pattern,
    t.border ? [t.border.stoneId, mm(t.border.width)] : null]),
  softStyle: softStyle?.styleId ?? null, softChoices: softChoices.map(choice => choice.styleId).sort() });

/** What differs from the base, finish by finish, plus the soft style. */
export function diffOf(facts: SpatialState['fixedFacts'], styles: SoftStyle[], before: Pick<BaseDesign, 'design' | 'softStyle'> | null,
  after: { design: SurfaceDesign; softStyle: SoftStyleReference }): SchemeDiff {
  const stones = [...(before?.design.stones ?? []), ...after.design.stones];
  const line = (design: SurfaceDesign | undefined, id: string) => { const t = design?.tilings.find(item => item.finishId === id); return t ? tilingLine(t, stones) : null; };
  const ids = [...new Set([...(before?.design.tilings ?? []), ...after.design.tilings].map(t => t.finishId))].sort();
  const finishes = ids.flatMap(id => { const a = line(before?.design, id), b = line(after.design, id);
    return a === b ? [] : [{ finishId: id, name: facts.finishes?.find(f => f.id === id)?.name ?? id, before: a, after: b }]; });
  const styleName = (ref: SoftStyleReference | null | undefined) => ref ? styles.find(style => style.id === ref.styleId)?.name ?? ref.styleId : null;
  const softBefore = styleName(before?.softStyle), softAfter = styleName(after.softStyle);
  return { finishes, ...(softBefore !== softAfter ? { softStyle: { before: softBefore, after: softAfter } } : {}) };
}

/** The base of a turn: a version of this conversation, a lead scheme as it is now, or null for the blank space. */
export async function loadBase(client: PoolClient, conversationId: string, base: VersionBase | null | undefined): Promise<BaseDesign | null> {
  if (!base) return null;
  const tx = orm(client);
  const [row] = base.kind === 'version'
    ? await tx.select({ name: schemeVersions.name, summary: schemeVersions.summary, design: schemeVersions.surfaceDesign, softStyle: schemeVersions.softStyle, softChoices: schemeVersions.softChoices })
      .from(schemeVersions).where(and(eq(schemeVersions.conversationId, conversationId), eq(schemeVersions.n, base.n)))
    : await tx.select({ name: finishSchemes.name, summary: finishSchemes.summary, design: finishSchemes.surfaceDesign, softStyle: finishSchemes.softStyle, softChoices: finishSchemes.softChoices })
      .from(finishSchemes).where(eq(finishSchemes.id, base.schemeId));
  if (!row) return null;
  return { label: versionLabel(base), name: row.name, summary: row.summary, design: row.design as SurfaceDesign,
    softStyle: row.softStyle as SoftStyleReference | null, softChoices: row.softChoices as SoftStyleReference[] };
}

/** The base as the model reads it: names and short tiling lines, no prices. */
export function basePrompt(base: BaseDesign | null, facts: SpatialState['fixedFacts'], styles: SoftStyle[]) {
  if (!base) return null;
  return { label: base.label, name: base.name, summary: base.summary,
    tilings: base.design.tilings.map(t => ({ finishId: t.finishId, finish: facts.finishes?.find(f => f.id === t.finishId)?.name ?? t.finishId, tiling: tilingLine(t, base.design.stones) })),
    softStyle: base.softStyle ? styles.find(style => style.id === base.softStyle!.styleId)?.name ?? base.softStyle.styleId : null };
}

export type VersionResult = { status: 'version'; id: string; n: number; diff: SchemeDiff; issues: SchemeCandidateIssue[] }
  | { status: 'rejected'; message: string; issues: SchemeCandidateIssue[] } | { status: 'same'; label: string };

/**
 * Inside a turn's commit: the draft becomes the conversation's next version when it passes the whole check and
 * differs from the latest version (or, before the first, from the base). One version per turn, so a replay returns it.
 */
export async function saveVersionInTransaction(client: PoolClient, input: { conversationId: string; projectId: string; taskId: string; actorId: string;
  base: VersionBase | null; baseDesign: BaseDesign | null; baseRevision: number; decision: SchemeDecision; renderQueue?: PgBoss }): Promise<VersionResult> {
  const tx = orm(client);
  const [existing] = await tx.select().from(schemeVersions).where(eq(schemeVersions.taskId, input.taskId));
  if (existing) return { status: 'version', id: existing.id, n: existing.n, diff: existing.diff as SchemeDiff, issues: (existing.report as { issues: SchemeCandidateIssue[] }).issues };
  const [row] = await tx.select(requestColumns).from(finishRequests).where(eq(finishRequests.projectId, input.projectId)) as RequestRow[];
  const [project] = await tx.select({ revision: projects.revision, snapshot: projects.snapshot }).from(projects).where(eq(projects.id, input.projectId));
  if (!row || project.revision !== input.baseRevision) throw new DomainError('REVISION_CONFLICT', '项目已有新修订，本轮结果未保存；请重新发起。', 409);
  const state = spatialStateSchema.parse(project.snapshot), styles = await workspaceSoftStyles(client, row.workspace_id);
  const resolved = resolveScheme(state, input.decision, await workspaceStones(client, row.workspace_id), styles, row.finish_ids);
  const conflicts = resolved.issues.filter(issue => issue.severity === 'conflict');
  if (!('design' in resolved) || conflicts.length) {
    const reasons = conflicts.slice(0, 3).map(issue => issue.message).join('；');
    return { status: 'rejected', message: `这一轮的改动没有通过校验：${reasons}${conflicts.length > 3 ? ` 等 ${conflicts.length} 处` : ''}。`, issues: resolved.issues };
  }
  const softStyle = { styleId: resolved.style.id, styleVersion: resolved.style.version };
  const [latest] = await tx.select().from(schemeVersions).where(eq(schemeVersions.conversationId, input.conversationId)).orderBy(desc(schemeVersions.n)).limit(1);
  const next = normalized(resolved.design, softStyle, resolved.choices);
  if (latest && normalized(latest.surfaceDesign as SurfaceDesign, latest.softStyle as SoftStyleReference, latest.softChoices as SoftStyleReference[]) === next)
    return { status: 'same', label: `v${latest.n}` };
  if (!latest && input.baseDesign && normalized(input.baseDesign.design, input.baseDesign.softStyle, input.baseDesign.softChoices) === next)
    return { status: 'same', label: input.baseDesign.label };
  // K06-9: a cover camera framed on the latest version carries to the next one.
  const shot = (latest?.coverShot as CameraShot | null) ?? null;
  const id = randomUUID(), n = (latest?.n ?? 0) + 1, diff = diffOf(state.fixedFacts, styles, input.baseDesign, { design: resolved.design, softStyle });
  await tx.insert(schemeVersions).values({ id, conversationId: input.conversationId, requestId: row.id, projectId: input.projectId, taskId: input.taskId, n,
    base: input.base, baseRevision: project.revision, name: input.decision.name, summary: input.decision.summary, surfaceDesign: resolved.design,
    report: { adoptable: true, issues: resolved.issues }, softStyle, softChoices: resolved.choices, diff, coverShot: shot, createdBy: input.actorId });
  const renderId = await enqueueSchemeRender(client, { projectId: input.projectId, actorId: input.actorId, projectRevision: project.revision, kind: 'scheme-candidate', shot,
    state: spatialStateSchema.parse(styledState({ ...state, surfaceDesign: resolved.design }, resolved.style)), scheme: { schemeId: id, revision: 1 },
    label: `工作方案 v${n} ${input.decision.name} · ${resolved.style.name}` }, input.renderQueue);
  await tx.update(schemeVersions).set({ renderId }).where(eq(schemeVersions.id, id));
  return { status: 'version', id, n, diff, issues: resolved.issues };
}

/** The versions of a conversation, oldest first, with their renders and soft styles. */
export async function versionViews(client: PoolClient, row: RequestRow, conversationId: string): Promise<SchemeVersionView[]> {
  const tx = orm(client);
  const rows = await tx.select().from(schemeVersions).where(eq(schemeVersions.conversationId, conversationId)).orderBy(asc(schemeVersions.n));
  if (!rows.length) return [];
  const [project] = await tx.select({ revision: projects.revision }).from(projects).where(eq(projects.id, row.project_id));
  const renders = await renderStatuses(row.project_id, rows.flatMap(v => coverIds(v.renderId, v.nextRenderId)), client);
  const catalog = await softStyleCatalog(client, row.workspace_id);
  const summary = (ref: SoftStyleReference | null) => {
    const style = ref && catalog.find(e => e.style.id === ref.styleId && e.style.version === ref.styleVersion)?.style;
    return style ? { id: style.id, version: style.version, name: style.name, line: style.line, palette: style.palette } : null;
  };
  return rows.map(v => {
    const { shown: render, next } = coverOf(v.renderId, v.nextRenderId, renders);
    return { id: v.id, conversationId: v.conversationId, taskId: v.taskId, n: v.n, base: v.base as VersionBase | null, baseRevision: v.baseRevision, stale: v.baseRevision !== project.revision,
      name: v.name, summary: v.summary, surfaceDesign: v.surfaceDesign as SurfaceDesign, issues: (v.report as { issues: SchemeCandidateIssue[] }).issues,
      softStyle: summary(v.softStyle as SoftStyleReference), softChoices: (v.softChoices as SoftStyleReference[]).map(summary).filter((x): x is NonNullable<typeof x> => !!x),
      diff: v.diff as SchemeDiff, adoptedSchemeId: v.adoptedSchemeId, createdAt: v.createdAt.toISOString(),
      render: render ? stillView(render) : null, nextCover: next ? { id: next.id, status: next.status, error: next.error } : null };
  });
}

/** The conversation's latest adoption: which version, into which lead scheme. */
export async function adoptionOf(client: PoolClient, conversationId: string) {
  const [row] = await orm(client).select({ n: schemeVersions.n, schemeId: schemeVersions.adoptedSchemeId }).from(schemeVersions)
    .where(and(eq(schemeVersions.conversationId, conversationId), isNotNull(schemeVersions.adoptedSchemeId))).orderBy(desc(schemeVersions.adoptedAt)).limit(1);
  return row ? { n: row.n, schemeId: row.schemeId! } : null;
}

/**
 * A member adopts a version of the open conversation's working scheme (ADR-0021): the first adoption makes a scheme
 * pending review; while that scheme is still pending, adopting again updates it (revision + 1); once it is published,
 * adopting again adds a new pending scheme and the published one stays as customers see it.
 */
export async function adoptSchemeVersion(principal: Principal, workspaceId: string, requestId: string, versionId: string, input: unknown, deps: { renderQueue?: PgBoss } = {}): Promise<LeadView> {
  const userId = actorOf(principal), value = adoptSchemeVersionSchema.parse(input), id = idSchema.parse(versionId);
  await transaction(async (client, tx) => {
    const row = await memberRequest(client, userId, workspaceId, requestId, true);
    await once(client, userId, value.operationId, row.project_id, sha({ kind: 'adopt-scheme-version', requestId: row.id, versionId: id }), async () => {
      const [version] = await tx.select().from(schemeVersions).where(and(eq(schemeVersions.id, id), eq(schemeVersions.requestId, row.id))).for('update');
      if (!version) throw new DomainError('NOT_FOUND', '方案版本不存在。', 404);
      const [conversation] = await tx.select({ archivedAt: conversations.archivedAt }).from(conversations).where(eq(conversations.id, version.conversationId));
      if (conversation?.archivedAt) throw new DomainError('VERSION_ARCHIVED', '历史对话里的版本只能回看，不能采用。', 409);
      const [project] = await tx.select({ revision: projects.revision, snapshot: projects.snapshot }).from(projects).where(eq(projects.id, row.project_id));
      if (project.revision !== version.baseRevision) throw new DomainError('VERSION_STALE', '空间在这一版生成后已经变化，请让 Agent 按现在的空间重新出方案。', 409);
      const state = spatialStateSchema.parse(project.snapshot), design = version.surfaceDesign as SurfaceDesign;
      const check = inspectSurfaceDesign(state.fixedFacts, design, lookupOf(await workspaceStones(client, row.workspace_id)));
      if (!check.adoptable) throw new DomainError('VERSION_CHECK_FAILED', `这一版已不能通过校验：${check.issues.find(i => i.severity === 'conflict')?.message ?? '石材目录已变化'}`, 409);
      const ref = version.softStyle as SoftStyleReference;
      const style = (await workspaceSoftStyles(client, row.workspace_id)).find(s => s.id === ref.styleId && s.version === ref.styleVersion);
      if (!style) throw new DomainError('VERSION_CHECK_FAILED', '这一版用的软装风格已下架，请让 Agent 重新出方案。', 409);
      const report = { adoptable: true, issues: check.issues.map(i => ({ code: i.code, objectId: i.objectId, message: i.message })) };
      const adopted = await adoptionOf(client, version.conversationId);
      const [target] = adopted ? await tx.select({ id: finishSchemes.id, revision: finishSchemes.revision, pending: finishSchemes.pendingReview, ordinal: finishSchemes.ordinal })
        .from(finishSchemes).where(eq(finishSchemes.id, adopted.schemeId)).for('update') : [];
      // K06-9: the lead scheme gets its own stills per storey, the same storeys as the version's.
      const shot = (version.coverShot as CameraShot | null) ?? null;
      const render = (schemeId: string, revision: number, label: string) => enqueueSchemeRender(client, { shot, projectId: row.project_id, actorId: userId, projectRevision: project.revision,
        state: spatialStateSchema.parse(styledState({ ...state, surfaceDesign: design }, style)), scheme: { schemeId, revision }, label: `${label} · ${style.name}` }, deps.renderQueue);
      const change = { agentVersion: { conversationId: version.conversationId, n: version.n, versionId: version.id } };
      let schemeId: string;
      if (target?.pending) {
        schemeId = target.id;
        const revision = target.revision + 1, renderId = await render(schemeId, revision, `方案 ${String.fromCharCode(64 + target.ordinal)} ${version.name}`);
        await tx.update(finishSchemes).set({ name: version.name, summary: version.summary, surfaceDesign: design, report, softStyle: ref, softChoices: version.softChoices,
          revision, renderId, nextRenderId: null, coverShot: shot, updatedAt: sql`now()` }).where(eq(finishSchemes.id, schemeId));
        await tx.insert(finishSchemeRevisions).values({ schemeId, revision, surfaceDesign: design, report, renderId, softStyle: ref, change, createdBy: userId });
      } else {
        const [{ last }] = await tx.select({ last: sql<number>`coalesce(max(${finishSchemes.ordinal}), 0)::int` }).from(finishSchemes).where(eq(finishSchemes.requestId, row.id));
        if (last >= MAX_SCHEMES) throw new DomainError('SCHEMES_FULL', `这条线索已有 ${MAX_SCHEMES} 套方案，不能再添加。`, 409);
        schemeId = randomUUID();
        await tx.insert(finishSchemes).values({ id: schemeId, requestId: row.id, ordinal: last + 1, name: version.name, summary: version.summary, surfaceDesign: design, report,
          softStyle: ref, softChoices: version.softChoices, pendingReview: true });
        const renderId = await render(schemeId, 1, `方案 ${String.fromCharCode(64 + last + 1)} ${version.name}`);
        await tx.update(finishSchemes).set({ renderId, coverShot: shot }).where(eq(finishSchemes.id, schemeId));
        await tx.insert(finishSchemeRevisions).values({ schemeId, revision: 1, surfaceDesign: design, report, renderId, softStyle: ref, change, createdBy: userId });
      }
      await tx.update(schemeVersions).set({ adoptedSchemeId: schemeId, adoptedBy: userId, adoptedAt: sql`clock_timestamp()` }).where(eq(schemeVersions.id, version.id));
      await tx.update(finishRequests).set({ updatedAt: sql`now()` }).where(eq(finishRequests.id, row.id));
    });
  });
  return (await listLeads(principal, workspaceId)).find(lead => lead.id === requestId)!;
}

/**
 * K06-9: a member frames the cover of a lead scheme or a working scheme version in the 3D view. The same frozen scene
 * is rendered from that camera; it replaces the shown still once done (customers keep the current one until then), and
 * later revisions, the next versions and an adoption keep the camera. A cover already done but not yet shown takes over first.
 */
export async function setCover(principal: Principal, workspaceId: string, requestId: string, input: unknown, deps: { renderQueue?: PgBoss } = {}): Promise<LeadView> {
  const userId = actorOf(principal), value = setCoverSchema.parse(input);
  await transaction(async (client, tx) => {
    const row = await memberRequest(client, userId, workspaceId, requestId, true);
    await once(client, userId, value.operationId, row.project_id, sha({ kind: 'set-cover', requestId: row.id, target: value.target, shot: value.shot }), async () => {
      const table = value.target.kind === 'scheme' ? finishSchemes : schemeVersions;
      const [item] = await tx.select({ renderId: table.renderId, nextRenderId: table.nextRenderId }).from(table)
        .where(and(eq(table.id, value.target.id), eq(table.requestId, row.id))).for('update');
      if (!item) throw new DomainError('NOT_FOUND', value.target.kind === 'scheme' ? '方案不存在。' : '方案版本不存在。', 404);
      if (value.target.kind === 'version') {
        const [{ archivedAt }] = await tx.select({ archivedAt: conversations.archivedAt }).from(schemeVersions)
          .innerJoin(conversations, eq(conversations.id, schemeVersions.conversationId)).where(eq(schemeVersions.id, value.target.id));
        if (archivedAt) throw new DomainError('VERSION_ARCHIVED', '历史对话里的版本只能回看。', 409);
      }
      const current = await shownRenderId(client, row.project_id, item.renderId, item.nextRenderId);
      if (!current) throw new DomainError('OUTPUT_NOT_READY', '还没有可用的效果图场景，请稍后再试。', 409);
      const next = await enqueueShotRender(client, { fromRenderId: current, projectId: row.project_id, actorId: userId, shot: value.shot }, deps.renderQueue);
      await tx.update(table).set({ renderId: current, nextRenderId: next, coverShot: value.shot }).where(eq(table.id, value.target.id));
    });
  });
  return (await listLeads(principal, workspaceId)).find(lead => lead.id === requestId)!;
}

/** Members (and 平台支持, read-only): the frozen scene a version's render was made from (3D view in the workbench). */
export async function readVersionScene(principal: Principal, workspaceId: string, requestId: string, versionId: string): Promise<SceneSnapshot> {
  actorOf(principal);
  return transaction(async (client, tx) => {
    const row = await memberRequest(client, principal, workspaceId, requestId);
    const [found] = await tx.select({ snapshot: projectRenders.snapshot }).from(schemeVersions)
      .innerJoin(projectRenders, and(eq(projectRenders.id, schemeVersions.renderId), eq(projectRenders.projectId, row.project_id)))
      .where(and(eq(schemeVersions.id, idSchema.parse(versionId)), eq(schemeVersions.requestId, row.id)));
    if (!found) throw new DomainError('NOT_FOUND', '方案版本不存在。', 404);
    return found.snapshot as SceneSnapshot;
  });
}
