import test from 'node:test';
import assert from 'node:assert/strict';
import { demoVillaScene } from '../../finishes/src/demo-villa-scene';
import { demoStones } from '../../finishes/src/demo-stones';
import { demoSoftStyles } from '../../soft-styles/src/demo-styles';
import type { LeadContext } from '../../finish-requests/src/agent';
import { draftDecision, emptyDraft, executeLeadTool, foldDraft, foldMemory, leadTools, MEMORY_LIMIT, memoryMarkdown, type LeadWorld, type MemoryLine } from './lead-tools';
import { leadMessages, leadPrompt } from './lead-context';

// K06-2 (ADR-0020): the enterprise tool set and the context of each model call, without a database or a model.
const world: LeadWorld = { state: { fixedFacts: demoVillaScene(), currentLayout: { objects: [] } } as never, stones: demoStones, styles: demoSoftStyles,
  requested: ['finish-f1-living-floor'] };
const floor = { finishIds: ['finish-f1-living-floor'], stoneId: 'demo-white-marble', tile: { lengthMm: 1200, widthMm: 1200 }, pattern: 'straight' };
const run = (name: string, input: unknown, calls: { name: string; status: string; input: unknown }[] = []) => executeLeadTool(name, input, world, foldDraft(calls));
const codes = (output: Record<string, unknown>) => ((output.issues ?? []) as { code: string }[]).map(issue => issue.code);

test('only the enterprise tools are offered; personal move, rotate and layout tools are not', () => {
  assert.deepEqual(Object.keys(leadTools).sort(), ['check_scheme', 'choose_stones', 'forget', 'remember', 'search_stones', 'set_soft_style', 'set_tiling', 'understand']);
});

test('stone search finds catalog stones; a stone outside the catalog returns the whole catalog to pick a substitute', () => {
  const white = run('search_stones', { query: '白' });
  assert.equal(white.output.exact, true);
  assert.ok((white.output.stones as { name: string }[]).every(stone => stone.name.includes('白')));
  const jazz = run('search_stones', { query: '爵士白' });
  assert.equal(jazz.output.exact, false);
  assert.match(String(jazz.output.note), /没有「爵士白」/);
  assert.equal((jazz.output.stones as unknown[]).length, demoStones.length);
  const large = run('search_stones', { sizeMm: { lengthMm: 2400, widthMm: 1200 } }).output.stones as { lengthMm: number[]; widthMm: number[] }[];
  assert.ok(large.length > 0 && large.length < demoStones.length && large.every(stone => stone.lengthMm[1] >= 2400 && stone.widthMm[1] >= 1200));
});

test('understanding may only name finishes of the space', () => {
  assert.equal(run('understand', { summary: '客厅', requirements: [], finishIds: ['finish-f1-living-floor'] }).status, 'ok');
  assert.deepEqual(codes(run('understand', { summary: '客厅', requirements: [], finishIds: ['finish-elsewhere'] }).output), ['FINISH_NOT_IN_SPACE']);
});

test('a refused call explains why and leaves the draft as it was; a later valid call is applied', () => {
  const oversize = run('set_tiling', { ...floor, tile: { lengthMm: 4000, widthMm: 4000 } });
  assert.equal(oversize.status, 'rejected');
  assert.ok(codes(oversize.output).includes('TILE_SIZE_OUT_OF_RANGE'), JSON.stringify(oversize.output));
  const foreign = run('set_tiling', { ...floor, stoneId: 'another-enterprise-stone' });
  assert.deepEqual(codes(foreign.output), ['STONE_NOT_IN_CATALOG']);
  assert.deepEqual(codes(run('set_tiling', { ...floor, finishIds: ['finish-f1-tv-wall'], border: { stoneId: 'demo-dark-gold', widthMm: 180 } }).output), ['BORDER_FLOOR_ONLY']);
  assert.match(String(run('set_tiling', { ...floor, pattern: 'zigzag' }).output.error), /参数不合法/);
  assert.match(String(run('move', {}).output.error), /没有工具「move」/);
  const calls = [{ name: 'set_tiling', status: 'rejected', input: { ...floor, tile: { lengthMm: 4000, widthMm: 4000 } } }, { name: 'set_tiling', status: 'ok', input: floor }];
  assert.deepEqual([...foldDraft(calls).tilings.values()].map(group => group.tile.lengthMm), [1200]);
});

test('the whole check needs tiling and a soft style; the draft folds into one proposal, later settings winning', () => {
  assert.match(String(run('check_scheme', { name: '浅色', summary: '白色大理石' }).output.error), /还没有铺贴/);
  const tiled = [{ name: 'set_tiling', status: 'ok', input: floor }];
  assert.match(String(run('check_scheme', { name: '浅色', summary: '白色大理石' }, tiled).output.error), /没有软装风格/);
  const styled = [...tiled, { name: 'set_soft_style', status: 'ok', input: { softStyleId: demoSoftStyles[0].id } }];
  assert.equal(run('check_scheme', { name: '浅色', summary: '白色大理石' }, styled).status, 'ok');
  const draft = foldDraft([...styled, { name: 'set_tiling', status: 'ok', input: { ...floor, finishIds: ['finish-f1-living-floor', 'finish-f1-dining-floor'], stoneId: 'demo-beige-marble' } },
    { name: 'check_scheme', status: 'ok', input: { name: '米黄', summary: '米黄大理石' } }]);
  const decision = draftDecision(draft, { name: '默认', summary: '默认' })!;
  assert.deepEqual([decision.name, decision.tilings.length, decision.tilings[0].stoneId, decision.tilings[0].finishIds.length], ['米黄', 1, 'demo-beige-marble', 2]);
  assert.equal(draftDecision(emptyDraft(), { name: '默认', summary: '默认' }), null);
});

test('each model call carries, in order: lead data, base scheme, recent turns and this message, then this turn\'s tool calls and results', () => {
  const lead = { requestId: 'r', title: '线索', note: null, preferences: { style: '喜欢深色背景墙' }, levels: [], rooms: [], finishes: [], softStyles: [], schemes: [],
    stones: [{ id: 's', name: '石', surface: 'polished', lengthMm: [600, 1200], widthMm: [600, 1200] }] } as unknown as LeadContext;
  const memory = memoryMarkdown([{ id: 'abcdef12-0000-4000-8000-000000000000', text: '客户不要深色石材', sourceTurn: 1 }]);
  const prompt = leadPrompt({ lead, baseScheme: null, memory, recentTurns: [{ turn: 1, message: '之前', reply: '好', status: 'completed', outcome: 'answer' }], currentTurn: 2, userMessage: '这轮' });
  const parsed = JSON.parse(prompt);
  // K06-7: memory sits after the lead data and base scheme, before the recent turns.
  assert.deepEqual(Object.keys(parsed), ['lead', 'baseScheme', 'memory', 'recentTurns', 'currentTurn', 'userMessage']);
  assert.equal(parsed.memory, '- [abcdef12] 客户不要深色石材（第 1 轮）');
  assert.equal(parsed.lead.preferences.style, '喜欢深色背景墙', 'a memory in conflict with the lead data does not hide it; both reach the model');
  assert.equal(parsed.lead.stones, undefined, 'the stone catalog is read through search_stones');
  assert.equal(parsed.lead.stoneCount, 1);
  const call = { type: 'tool-call', toolCallId: 'c1', toolName: 'search_stones', input: { query: '白' } };
  const steps = [
    { kind: 'model', seq: 1, status: 'ok', modelSeq: null, toolCallId: null, name: 'm', output: { messages: [{ role: 'assistant', content: [call] }] } },
    { kind: 'tool', seq: 2, status: 'ok', modelSeq: 1, toolCallId: 'c1', name: 'search_stones', output: { ok: true } },
    { kind: 'model', seq: 3, status: 'running', modelSeq: null, toolCallId: null, name: 'm', output: null },
  ] as never;
  const messages = leadMessages(prompt, steps);
  assert.deepEqual(messages.map(message => message.role), ['user', 'assistant', 'tool']);
  assert.equal(messages[0].content, prompt);
  assert.deepEqual((messages[2].content as { toolCallId: string; output: unknown }[]).map(part => [part.toolCallId, part.output]), [['c1', { type: 'json', value: { ok: true } }]]);
});

test('remember quotes a member message of this conversation; forget names an active line; both fold in order', () => {
  const memoryWorld: LeadWorld = { ...world, memory: { active: [], messages: new Map([[1, '客户说不要深色石材，太压抑'], [2, '客厅大气一点']]) } };
  const remember = (input: unknown, active: MemoryLine[] = []) => executeLeadTool('remember', input, memoryWorld, emptyDraft(), active);
  const ok = remember({ text: '客户不要深色石材', turn: 1, quote: '不要深色石材' });
  assert.equal(ok.status, 'ok');
  assert.match(String(remember({ text: '客户不要深色石材', turn: 7, quote: '不要深色石材' }).output.error), /没有第 7 轮/);
  assert.match(String(remember({ text: '客户喜欢新中式', turn: 2, quote: '推荐新中式软装' }).output.error), /原话/, 'a phrase from the assistant reply is not a member quote');
  const full = Array.from({ length: MEMORY_LIMIT }, (_, i) => ({ id: `m${i}-000000`, text: `第 ${i} 条`, sourceTurn: 1 }));
  assert.match(String(remember({ text: '再记一条', turn: 2, quote: '大气' }, full).output.error), /已满 50 条/);
  const line = { id: String(ok.output.id), text: '客户不要深色石材', sourceTurn: 1 };
  assert.match(String(remember({ text: '客户不要深色石材', turn: 1, quote: '不要深色石材' }, [line]).output.error), /同样的内容/);
  const forget = executeLeadTool('forget', { memoryId: line.id.slice(0, 8), reason: '客户改口' }, memoryWorld, emptyDraft(), [line]);
  assert.deepEqual([forget.status, forget.output.id], ['ok', line.id]);
  assert.match(String(executeLeadTool('forget', { memoryId: 'zzzzzzzz', reason: '无' }, memoryWorld, emptyDraft(), [line]).output.error), /没有编号/);
  const calls = [{ name: 'remember', status: 'ok', input: { text: '客户不要深色石材', turn: 1, quote: '不要深色石材' }, output: ok.output },
    { name: 'remember', status: 'rejected', input: { text: '无效', turn: 9, quote: 'x' }, output: {} }, { name: 'forget', status: 'ok', input: {}, output: forget.output }];
  assert.deepEqual(foldMemory(calls.slice(0, 2), []).map(m => m.text), ['客户不要深色石材']);
  assert.deepEqual(foldMemory(calls, []), []);
});
