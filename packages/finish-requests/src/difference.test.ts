import test from 'node:test';
import assert from 'node:assert/strict';
import { demoVillaDesign, demoVillaFinishes } from '../../finishes/src/demo-villa';
import { differenceLines, schemeDifference } from './difference';

const name = (id: string) => demoVillaFinishes.find(f => f.id === id)?.name ?? id;

test('the difference between two schemes lists the finishes that differ and the soft style', () => {
  const left = demoVillaDesign(), living = left.tilings.find(t => t.finishId === 'finish-f1-living-floor')!;
  const right = { ...left, tilings: [...left.tilings.filter(t => t !== living && t.finishId !== 'finish-f1-hall-floor'),
    { ...living, stoneId: 'demo-beige-marble', tile: { length: .75, width: 1.5 }, pattern: 'straight' as const, border: undefined }] };
  const diff = schemeDifference(name, { design: left, softStyle: '现代简约' }, { design: right, softStyle: '轻奢' });
  assert.deepEqual(diff.finishes.map(f => [f.finishId, f.before !== null, f.after]),
    [['finish-f1-hall-floor', true, null], ['finish-f1-living-floor', true, diff.finishes[1].after]]);
  assert.match(diff.finishes[1].after!, /750×1500 直铺$/);
  assert.deepEqual(diff.softStyle, { before: '现代简约', after: '轻奢' });
  const lines = differenceLines(diff);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^一层楼梯过厅地面：.+ → 未铺$/);
  assert.equal(lines[2], '软装：现代简约 → 轻奢');
});

test('the same scheme on both sides has no difference', () => {
  const design = demoVillaDesign(), diff = schemeDifference(name, { design, softStyle: '轻奢' }, { design, softStyle: '轻奢' });
  assert.deepEqual(diff, { finishes: [] });
  assert.deepEqual(differenceLines(diff), []);
});
