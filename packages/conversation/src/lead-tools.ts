import { randomUUID } from 'node:crypto';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import type { StoneSpec } from '../../contracts/src/finishes';
import type { SpatialState } from '../../contracts/src/project';
import type { SoftStyle } from '../../contracts/src/soft-styles';
import { schemeTilingProposalSchema, type SchemeCandidateIssue, type SchemeDecision } from '../../contracts/src/agent-schemes';
import { designOf, layoutIssues, resolveScheme, resolveTilings } from '../../finish-requests/src/scheme-check';

// K06-2 (ADR-0020, ADR-0019): the enterprise tool set of a lead turn. The model proposes through these tools; the
// application validates each call against the space and the enterprise's active catalogs. A rejected call changes
// nothing and its reasons go back to the model. Tiling and soft style write only to this turn's draft, which is
// folded from the saved tool calls; the draft becomes a candidate when the turn ends.

export const LEAD_TOOL_CONTRACT_VERSION = 'enterprise-tools-2';
/** K06-7: active memory lines per conversation. */
export const MEMORY_LIMIT = 50;

const catalogId = z.string().min(1).max(120), reason = z.string().trim().min(1).max(200);
export const leadToolSchemas = {
  understand: z.object({ summary: z.string().trim().min(1).max(300), requirements: z.array(z.string().trim().min(1).max(120)).max(12),
    /** The finishes this turn is about; must belong to the space. */
    finishIds: z.array(catalogId).max(60).optional() }).strict(),
  search_stones: z.object({ query: z.string().trim().max(40).optional(), surface: z.enum(['polished', 'honed']).optional(),
    /** Only stones that can be supplied in this piece size. */
    sizeMm: z.object({ lengthMm: z.number().int().min(50).max(4000), widthMm: z.number().int().min(50).max(4000) }).strict().optional() }).strict(),
  choose_stones: z.object({ chosen: z.array(z.object({ stoneId: catalogId, reason }).strict()).min(1).max(8),
    rejected: z.array(z.object({ name: z.string().trim().min(1).max(60), reason }).strict()).max(8) }).strict(),
  set_tiling: schemeTilingProposalSchema,
  set_soft_style: z.object({ softStyleId: catalogId, softChoices: z.array(catalogId).max(3).optional() }).strict(),
  check_scheme: z.object({ name: z.string().trim().min(1).max(20), summary: z.string().trim().min(1).max(120) }).strict(),
  remember: z.object({ text: z.string().trim().min(1).max(200), turn: z.number().int().positive(), quote: z.string().trim().min(1).max(200) }).strict(),
  forget: z.object({ memoryId: z.string().trim().min(6).max(40), reason: z.string().trim().min(1).max(200) }).strict(),
};
export type LeadToolName = keyof typeof leadToolSchemas;
const descriptions: Record<LeadToolName, string> = {
  understand: '先用一两句话复述这轮要求，列出要点和涉及的饰面（finishIds）。没有副作用。',
  search_stones: '在本企业在用石材里按关键词（颜色、品类、名称）、表面和规格查找；没有匹配时返回全部在用石材供替代。',
  choose_stones: '说明选用哪些石材（stoneId 与理由）、不选哪些（名称与理由，可含目录外的石材）。',
  set_tiling: '给一组饰面设定铺贴：石材、规格（毫米）、铺法，地面可加波打线。写入本轮草稿；同一饰面再次设定会覆盖。',
  set_soft_style: '设定本套方案的软装风格，可附客户可切换的其他风格（合计不超过 3 套）。写入本轮草稿。',
  check_scheme: '给草稿起名并整体校验（石材目录、规格、排版、软装能否放下）。返回冲突与提示。',
  remember: '记住本段对话里一条长期有效的要求或禁忌（如客户不要深色石材）。turn 是那句话所在的轮次，quote 是那一轮成员消息里的原话片段；不能引用助手的答复。',
  forget: '忘掉一条已过时的记忆（客户改口、要求作废），memoryId 用记忆列表里的编号，并写原因。',
};
/** Declarations only (no execute): the loop runs each call itself and saves it as a call record. */
export const leadTools: ToolSet = Object.fromEntries((Object.keys(leadToolSchemas) as LeadToolName[])
  .map(name => [name, tool({ description: descriptions[name], inputSchema: leadToolSchemas[name] as z.ZodType<Record<string, unknown>> })]));

type TilingGroup = SchemeDecision['tilings'][number];
/** What the executor checks against: the space at the turn's revision and the enterprise's active catalogs. */
export type LeadWorld = { state: Pick<SpatialState, 'fixedFacts' | 'currentLayout'>; stones: StoneSpec[]; styles: SoftStyle[]; requested: string[];
  /** K06-4: the draft the turn starts from (the base version or lead scheme), empty for a blank space. */
  base?: LeadDraft;
  /** K06-7: the conversation's active memory at the start of the turn, and its members' messages by turn (for quotes). */
  memory?: { active: MemoryLine[]; messages: Map<number, string> } };
export type MemoryLine = { id: string; text: string; sourceTurn: number };
export type LeadDraft = { tilings: Map<string, TilingGroup>; softStyleId: string | null; softChoices: string[]; name: string | null; summary: string | null };
export type ToolOutcome = { status: 'ok' | 'rejected'; output: Record<string, unknown> };

const rejected = (error: string, issues?: SchemeCandidateIssue[]): ToolOutcome => ({ status: 'rejected', output: { ok: false, error, ...(issues ? { issues } : {}) } });
const conflictsOf = (issues: SchemeCandidateIssue[]) => issues.filter(issue => issue.severity === 'conflict');
const hintsOf = (issues: SchemeCandidateIssue[]) => issues.filter(issue => issue.severity === 'hint').map(issue => issue.message);
const stoneView = (stone: StoneSpec) => ({ id: stone.id, name: stone.name, surface: stone.surface,
  lengthMm: [Math.round(stone.sizes.length.min * 1000), Math.round(stone.sizes.length.max * 1000)],
  widthMm: [Math.round(stone.sizes.width.min * 1000), Math.round(stone.sizes.width.max * 1000)] });

export const emptyDraft = (): LeadDraft => ({ tilings: new Map(), softStyleId: null, softChoices: [], name: null, summary: null });
/** Whether the turn changed the scheme: a tiling or soft style call was accepted. */
export const changedScheme = (calls: { name: string; status: string }[]) => calls.some(call => call.status === 'ok' && (call.name === 'set_tiling' || call.name === 'set_soft_style'));

/** The draft after the saved, accepted tool calls, in order, starting from the turn's base. Rejected calls never reach it. */
export function foldDraft(calls: { name: string; status: string; input: unknown }[], base: LeadDraft = emptyDraft()): LeadDraft {
  const draft: LeadDraft = { ...base, tilings: new Map(base.tilings), softChoices: [...base.softChoices] };
  for (const call of calls) {
    if (call.status !== 'ok') continue;
    if (call.name === 'set_tiling') {
      const group = leadToolSchemas.set_tiling.parse(call.input);
      for (const finishId of group.finishIds) draft.tilings.set(finishId, { ...group, finishIds: [finishId] });
    } else if (call.name === 'set_soft_style') {
      const value = leadToolSchemas.set_soft_style.parse(call.input);
      draft.softStyleId = value.softStyleId; draft.softChoices = value.softChoices ?? [];
    } else if (call.name === 'check_scheme') {
      const value = leadToolSchemas.check_scheme.parse(call.input);
      draft.name = value.name; draft.summary = value.summary;
    }
  }
  return draft;
}

/** The draft as one whole-scheme proposal; finishes sharing stone, size, pattern and border form one group. */
export function draftDecision(draft: LeadDraft, fallback: { name: string; summary: string }): SchemeDecision | null {
  if (!draft.tilings.size || !draft.softStyleId) return null;
  const groups = new Map<string, TilingGroup>();
  for (const [finishId, group] of draft.tilings) {
    const { finishIds: _ignored, ...rest } = group, key = JSON.stringify(rest);
    const found = groups.get(key);
    groups.set(key, found ? { ...found, finishIds: [...found.finishIds, finishId] } : { ...rest, finishIds: [finishId] });
  }
  return { kind: 'propose_scheme', name: draft.name ?? fallback.name, summary: draft.summary ?? fallback.summary, tilings: [...groups.values()],
    softStyleId: draft.softStyleId, softChoices: draft.softChoices };
}

/** The active memory after this turn's saved, accepted remember / forget calls, in order. */
export function foldMemory(calls: { name: string; status: string; input: unknown; output: unknown }[], initial: MemoryLine[]): MemoryLine[] {
  let active = [...initial];
  for (const call of calls) {
    if (call.status !== 'ok') continue;
    const output = call.output as { id?: string };
    if (call.name === 'remember') { const value = leadToolSchemas.remember.parse(call.input); active = [...active, { id: output.id!, text: value.text, sourceTurn: value.turn }]; }
    if (call.name === 'forget') active = active.filter(line => line.id !== output.id);
  }
  return active;
}
/** Quotes are compared without whitespace and punctuation differences. */
const plain = (text: string) => text.replace(/[\s\p{P}]/gu, '');

/** Runs one tool call against the world and the current draft. Pure: the caller saves the outcome as a call record. */
export function executeLeadTool(name: string, input: unknown, world: LeadWorld, draft: LeadDraft, memory: MemoryLine[] = []): ToolOutcome {
  if (!(name in leadToolSchemas)) return rejected(`没有工具「${name}」。可用：${Object.keys(leadToolSchemas).join('、')}。`);
  const parsed = leadToolSchemas[name as LeadToolName].safeParse(input);
  if (!parsed.success) return rejected(`参数不合法：${parsed.error.issues.slice(0, 5).map(issue => `${issue.path.join('.') || '参数'} ${issue.message}`).join('；')}`);
  const facts = world.state.fixedFacts;
  switch (name as LeadToolName) {
    case 'understand': {
      const value = parsed.data as z.infer<typeof leadToolSchemas.understand>;
      const foreign = (value.finishIds ?? []).filter(id => !facts.finishes?.some(finish => finish.id === id));
      if (foreign.length) return rejected('理解里提到的饰面必须属于这个空间。', foreign.map(id => ({ code: 'FINISH_NOT_IN_SPACE', severity: 'conflict', message: `饰面「${id}」不属于这个空间。` })));
      return { status: 'ok', output: { ok: true } };
    }
    case 'search_stones': {
      const { query, surface, sizeMm } = parsed.data as z.infer<typeof leadToolSchemas.search_stones>;
      const within = (mm: number, range: StoneSpec['sizes']['length']) => mm / 1000 >= range.min - 1e-9 && mm / 1000 <= range.max + 1e-9;
      const fits = (stone: StoneSpec) => !sizeMm || within(Math.max(sizeMm.lengthMm, sizeMm.widthMm), stone.sizes.length) && within(Math.min(sizeMm.lengthMm, sizeMm.widthMm), stone.sizes.width);
      const pool = world.stones.filter(stone => (!surface || stone.surface === surface) && fits(stone));
      const words = (query ?? '').split(/[\s,，、]+/u).filter(Boolean);
      const matches = words.length ? pool.filter(stone => words.some(word => stone.name.includes(word))) : pool;
      return { status: 'ok', output: matches.length
        ? { ok: true, exact: true, stones: matches.slice(0, 40).map(stoneView) }
        : { ok: true, exact: false, note: `在用石材里没有「${query}」，以下是全部在用石材，可从中选替代。`, stones: pool.slice(0, 40).map(stoneView) } };
    }
    case 'choose_stones': {
      const value = parsed.data as z.infer<typeof leadToolSchemas.choose_stones>;
      const unknown = value.chosen.filter(item => !world.stones.some(stone => stone.id === item.stoneId));
      if (unknown.length) return rejected('选用的石材必须来自在用目录，请先查石材。', unknown.map(item => ({ code: 'STONE_NOT_IN_CATALOG', severity: 'conflict',
        message: `石材「${item.stoneId}」不在本企业在用的石材目录里。` })));
      return { status: 'ok', output: { ok: true, chosen: value.chosen.map(item => world.stones.find(stone => stone.id === item.stoneId)!.name) } };
    }
    case 'set_tiling': {
      const group = parsed.data as TilingGroup;
      const resolved = resolveTilings(world.state, [group], world.stones);
      const conflicts = conflictsOf(resolved.issues);
      if (conflicts.length) return rejected('这组铺贴没有写入草稿。', conflicts);
      const issues = layoutIssues(facts, designOf(resolved.tilings, world.stones), world.stones);
      if (conflictsOf(issues).length) return rejected('这组铺贴没有写入草稿。', conflictsOf(issues));
      return { status: 'ok', output: { ok: true, applied: group.finishIds.map(id => facts.finishes?.find(finish => finish.id === id)?.name ?? id), hints: hintsOf(issues) } };
    }
    case 'set_soft_style': {
      const value = parsed.data as z.infer<typeof leadToolSchemas.set_soft_style>;
      const missing = [value.softStyleId, ...value.softChoices ?? []].filter(id => !world.styles.some(style => style.id === id));
      if (missing.length) return rejected('软装风格必须来自本企业在用的软装风格。', missing.map(id => ({ code: 'SOFT_STYLE_NOT_IN_CATALOG', severity: 'conflict',
        message: `软装风格「${id}」不在本企业在用的软装风格里。` })));
      if (new Set([value.softStyleId, ...value.softChoices ?? []]).size > 3) return rejected('可切换的软装风格合计不超过 3 套。');
      return { status: 'ok', output: { ok: true, softStyle: world.styles.find(style => style.id === value.softStyleId)!.name } };
    }
    case 'check_scheme': {
      const value = parsed.data as z.infer<typeof leadToolSchemas.check_scheme>;
      const decision = draftDecision({ ...draft, name: value.name, summary: value.summary }, value);
      if (!decision) return rejected(!draft.tilings.size ? '草稿里还没有铺贴，先用 set_tiling。' : '草稿还没有软装风格，先用 set_soft_style。');
      const result = resolveScheme(world.state, decision, world.stones, world.styles, world.requested);
      const conflicts = conflictsOf(result.issues);
      if (conflicts.length || !('design' in result)) return rejected('整体校验没有通过。', conflicts);
      return { status: 'ok', output: { ok: true, hints: hintsOf(result.issues) } };
    }
    case 'remember': {
      const value = parsed.data as z.infer<typeof leadToolSchemas.remember>, said = world.memory?.messages.get(value.turn);
      if (memory.length >= MEMORY_LIMIT) return rejected(`有效记忆已满 ${MEMORY_LIMIT} 条，先用 forget 忘掉过时的条目。`);
      if (said === undefined) return rejected(`本段对话没有第 ${value.turn} 轮的成员消息。`);
      if (!plain(said).includes(plain(value.quote))) return rejected(`quote 必须是第 ${value.turn} 轮成员消息里的原话；助手的答复和推测不能成为记忆。`);
      if (memory.some(line => plain(line.text) === plain(value.text))) return rejected('已经记住了同样的内容。');
      return { status: 'ok', output: { ok: true, id: randomUUID() } };
    }
    case 'forget': {
      const value = parsed.data as z.infer<typeof leadToolSchemas.forget>, found = memory.filter(line => line.id.startsWith(value.memoryId));
      if (found.length !== 1) return rejected(`没有编号为「${value.memoryId}」的有效记忆。`);
      return { status: 'ok', output: { ok: true, id: found[0].id } };
    }
  }
}

/** The active memory as the model reads it: a markdown list with short ids for forget. */
export const memoryMarkdown = (lines: MemoryLine[]) => lines.map(line => `- [${line.id.slice(0, 8)}] ${line.text}（第 ${line.sourceTurn} 轮）`).join('\n');

/**
 * K06-3 (ADR-0020): one design-process step per tool call, as members see it — what was done, to which finishes, why.
 * Searching and choosing stones are both 「选石材」; the panel shows consecutive ones as one step.
 */
export type DesignStep = { kind: 'understand' | 'select' | 'tile' | 'furnish' | 'check' | 'render'; title: string; summary: string; status: 'done' | 'rejected';
  finishIds: string[]; points: string[]; picks?: { mark: 'ok' | 'no'; stoneId?: string; name: string; reason: string }[]; tiling?: TilingGroup; softStyleId?: string; version?: number };
const patternNames: Record<TilingGroup['pattern'], string> = { straight: '直铺', 'running-bond': '工字铺', herringbone: '人字铺', diagonal: '斜铺' };
const plainName = (world: LeadWorld, id: string) => (world.stones.find(stone => stone.id === id)?.name ?? id).replace(/（示意）$/, '');
const groupLine = (world: LeadWorld, group: TilingGroup) => `${plainName(world, group.stoneId)} ${group.tile.lengthMm}×${group.tile.widthMm} ${patternNames[group.pattern]}`
  + (group.border ? ` + ${plainName(world, group.border.stoneId)}波打线` : '');
const finishNames = (world: LeadWorld, ids: string[]) => ids.map(id => world.state.fixedFacts.finishes?.find(f => f.id === id)?.name ?? id).join('、');

export function designStep(name: string, input: unknown, outcome: ToolOutcome, world: LeadWorld): DesignStep | null {
  const ok = outcome.status === 'ok', status = ok ? 'done' as const : 'rejected' as const;
  const issues = (outcome.output.issues ?? []) as SchemeCandidateIssue[], why = issues[0]?.message ?? String(outcome.output.error ?? '');
  const parsed = name in leadToolSchemas ? leadToolSchemas[name as LeadToolName].safeParse(input) : null;
  if (!parsed?.success) return null;
  const value = parsed.data as Record<string, unknown>;
  switch (name as LeadToolName) {
    case 'understand': { const v = value as z.infer<typeof leadToolSchemas.understand>;
      return { kind: 'understand', title: '理解要求', summary: v.summary, status, finishIds: v.finishIds ?? [], points: v.requirements }; }
    case 'search_stones': { const v = value as z.infer<typeof leadToolSchemas.search_stones>, found = (outcome.output.stones ?? []) as unknown[];
      return { kind: 'select', title: '选石材', status, finishIds: [], points: [],
        summary: outcome.output.exact === false ? `目录里没有「${v.query}」` : `${v.query ? `「${v.query}」` : '在用石材'} · ${found.length} 种` }; }
    case 'choose_stones': { const v = value as z.infer<typeof leadToolSchemas.choose_stones>;
      return { kind: 'select', title: '选石材', status, finishIds: [], points: ok ? [] : [why],
        summary: ok ? `选用 ${v.chosen.map(item => plainName(world, item.stoneId)).join('、')}` : `未通过 · ${why}`,
        picks: [...v.chosen.map(item => ({ mark: 'ok' as const, stoneId: item.stoneId, name: plainName(world, item.stoneId), reason: item.reason })),
          ...v.rejected.map(item => ({ mark: 'no' as const, name: item.name, reason: item.reason }))] }; }
    case 'set_tiling': { const v = value as TilingGroup;
      return { kind: 'tile', title: '铺贴', status, finishIds: v.finishIds, points: ok ? (outcome.output.hints ?? []) as string[] : issues.map(issue => issue.message),
        summary: `${finishNames(world, v.finishIds)} · ${ok ? groupLine(world, v) : `没有写入：${why}`}`, ...(ok ? { tiling: v } : {}) }; }
    case 'set_soft_style': { const v = value as z.infer<typeof leadToolSchemas.set_soft_style>;
      const style = world.styles.find(item => item.id === v.softStyleId);
      return { kind: 'furnish', title: '软装', status, finishIds: [], points: ok ? [] : [why], summary: ok ? style?.name ?? v.softStyleId : `未通过 · ${why}`,
        ...(ok ? { softStyleId: v.softStyleId } : {}) }; }
    case 'check_scheme': { const hints = (outcome.output.hints ?? []) as string[];
      return { kind: 'check', title: '校验', status, points: ok ? hints : issues.map(issue => issue.message),
        finishIds: [...new Set(issues.flatMap(issue => issue.objectId && world.state.fixedFacts.finishes?.some(f => f.id === issue.objectId) ? [issue.objectId] : []))],
        summary: ok ? `通过${hints.length ? ` · ${hints.length} 处提示` : ''}` : `未通过 · ${why}` }; }
    // Memory stays in the background: it has call records but is not part of the design process.
    case 'remember': case 'forget': return null;
  }
}
