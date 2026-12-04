import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFinishConvention, conventionFinishes, finishRoles, finishRoom, FINISH_CONVENTION_VERSION } from './convention';
import { demoVillaScene } from './demo-villa-scene';
import type { Finish } from '../../contracts/src/finishes';

// A one-storey plan, plan top (−z) is north: 客厅 (0–6 × 0–4) and an unnamed room (6–10 × 0–4) share wall `mid` with a
// door; 露台 (0–10 × 4–6) is outdoor; 挑空 (10–12 × 0–4) is a void; `tv` is a free-standing partition inside 客厅.
const p = (x: number, z: number) => ({ x, z });
const rect = (x0: number, z0: number, x1: number, z1: number) => [p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)];
const wall = (id: string, a: [number, number], b: [number, number], openings: { offset: number; width: number; sill: number; head: number }[] = []) =>
  ({ id, a: p(...a), b: p(...b), thickness: .2, height: 3, openings });
const facts = {
  levels: [{ id: 'L1', name: '一层', elevation: 0, height: 3, slabThickness: .2 }],
  rooms: [{ id: 'living', name: '客厅', outline: rect(0, 0, 6, 4) }, { id: 'r2', outline: rect(6, 0, 10, 4) },
    { id: 'terrace', name: '露台', outline: rect(0, 4, 10, 6) }, { id: 'void', name: '挑空', outline: rect(10, 0, 12, 4) }],
  walls: [wall('north', [0, 0], [10, 0]), wall('south', [0, 4], [10, 4]), wall('west', [0, 0], [0, 4]),
    wall('mid', [6, 0], [6, 4], [{ offset: 1, width: .9, sill: 0, head: 2.1 }]), wall('east', [10, 0], [10, 4]), wall('tv', [2, 1.5], [4.5, 1.5])],
};
const byName = (list: Finish[]) => new Map(list.map(f => [f.name, f]));

test('the convention gives every room its floor and every room-facing wall face, named by storey, room and side', () => {
  const list = conventionFinishes(facts), named = byName(list);
  assert.deepEqual(list.filter(f => f.kind === 'floor').map(f => f.name), ['一层客厅地面', '一层房间 1地面', '一层露台地面'], 'the void has no floor; unnamed rooms are numbered');
  assert.ok(!list.some(f => f.kind === 'wall' && (f.roomId === 'terrace' || f.roomId === 'void')), 'outdoor and void rooms get no walls');
  // 客厅: north, west, south, the shared wall on its east, and both faces of the TV partition (two 「北墙」 and two 「南墙」, numbered).
  const living = list.filter(f => f.kind === 'wall' && f.roomId === 'living').map(f => f.name).sort();
  assert.deepEqual(living, ['一层客厅东墙', '一层客厅北墙 1', '一层客厅北墙 2', '一层客厅南墙 1', '一层客厅南墙 2', '一层客厅西墙'].sort());
  const shared = named.get('一层房间 1西墙')!;
  assert.ok(shared.kind === 'wall' && shared.wallId === 'mid' && shared.roomId === 'r2', 'the other side of the shared wall belongs to the next room');
  const north = list.filter(f => f.kind === 'wall' && f.wallId === 'north');
  assert.deepEqual(north.map(f => f.kind === 'wall' && [f.roomId, f.start, f.end]), [['living', 0, 6], ['r2', 6, 10]], 'a wall along two rooms splits where the room changes');
});

test('ids follow the plan, hand-made finishes are kept and what they cover is not generated again', () => {
  assert.deepEqual(conventionFinishes(facts).map(f => f.id), conventionFinishes(structuredClone(facts)).map(f => f.id), 'same plan, same ids');
  const hand: Finish[] = [{ id: 'hand-floor', kind: 'floor', name: '客厅大板区', levelId: 'L1', outline: rect(0, 0, 6, 4) },
    { id: 'hand-wall', kind: 'wall', name: '电视墙', wallId: 'tv', side: -1 }];
  const applied = applyFinishConvention({ ...facts, finishes: hand });
  assert.equal(applied.finishConvention, FINISH_CONVENTION_VERSION);
  assert.deepEqual(applied.finishes.slice(0, 2), hand, 'hand-made finishes stay first and unchanged');
  assert.ok(!applied.finishes.some(f => f.id === 'finish-floor-living'), 'a room floored by hand gets no second floor');
  assert.ok(!applied.finishes.some(f => f.kind === 'wall' && f.wallId === 'tv' && f.side === -1 && f.id !== 'hand-wall'), 'a wall side with a finish is not doubled');
  assert.deepEqual(applyFinishConvention(applied).finishes, applied.finishes, 'applying again changes nothing');
});

test('an older space is topped up: derived finishes renamed, nothing removed, a finish the rules no longer make is kept', () => {
  const old: Finish[] = [{ id: 'finish-floor-living', kind: 'floor', name: '客厅地面', roomId: 'living' },
    { id: 'finish-floor-void', kind: 'floor', name: '挑空地面', roomId: 'void' }];
  const applied = applyFinishConvention({ ...facts, finishes: old });
  assert.equal(applied.finishes.find(f => f.id === 'finish-floor-living')!.name, '一层客厅地面');
  assert.ok(applied.finishes.some(f => f.id === 'finish-floor-void'), 'kept: a scheme may tile it');
  assert.ok(applied.finishes.some(f => f.kind === 'wall'), 'walls added');
});

test('role tags follow the furniture standing against a wall', () => {
  const applied = applyFinishConvention(facts);
  const tv = { name: 'tvCabinet', position: { x: 3, z: 1.82 }, size: { depth: .4 }, yaw: 0 };
  const tagged = (objects: typeof tv[]) => [...finishRoles(applied, objects)].map(([id, roles]) => [applied.finishes.find(f => f.id === id)!.name, roles]);
  assert.deepEqual(tagged([tv]), [['一层客厅北墙 2', ['电视背景墙']]], 'the partition face behind the cabinet');
  assert.deepEqual(tagged([{ ...tv, position: { x: 3, z: 3.7 }, yaw: Math.PI }]), [['一层客厅南墙 1', ['电视背景墙']]], 'moved against the south wall, the tag moves too');
  assert.deepEqual(tagged([{ ...tv, position: { x: 3, z: 3 } }]), [], 'nothing behind it within reach');
  assert.equal(finishRoom(applied, applied.finishes.find(f => f.name === '一层客厅北墙 2')!), 'living');
});

test('the demo villa follows the convention: every room but the void, its hand-made finishes kept', () => {
  const finishes = demoVillaScene().finishes!;
  assert.ok(['finish-f1-living-floor', 'finish-f1-dining-floor', 'finish-f1-hall-floor', 'finish-f1-tv-wall', 'finish-f1-stair'].every(id => finishes.some(f => f.id === id)));
  assert.ok(finishes.some(f => f.name === '一层老人房地面') && finishes.some(f => f.name === '一层老人房南墙'));
  assert.ok(!finishes.some(f => f.id === 'finish-floor-demo-villa-f1-room-2'), 'the living / dining room is floored by hand');
  assert.ok(!finishes.some(f => f.name?.includes('挑空')));
  assert.equal(new Set(finishes.map(f => f.id)).size, finishes.length);
});
