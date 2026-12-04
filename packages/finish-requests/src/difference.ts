import type { StoneSpec, SurfaceDesign, Tiling } from '../../contracts/src/finishes';
import type { SchemeDiff } from '../../contracts/src/agent-schemes';

// Pure (no database): what differs between two schemes, finish by finish, plus the soft style. Used by the versions
// (K06-4: a version against its base) and the workbench's comparison (K06-5: any two versions or lead schemes).

const patterns: Record<Tiling['pattern'], string> = { straight: '直铺', 'running-bond': '工字铺', herringbone: '人字铺', diagonal: '斜铺' };
export const mm = (metres: number) => Math.round(metres * 1000);
const stoneName = (stones: StoneSpec[], id: string) => (stones.find(stone => stone.id === id)?.name ?? id).replace(/（示意）$/, '');
/** 「白色细纹大理石 1200×1200 直铺 + 深色金脉石波打线 180」 */
export const tilingLine = (tiling: Tiling, stones: StoneSpec[]) => `${stoneName(stones, tiling.stoneId)} ${mm(tiling.tile.length)}×${mm(tiling.tile.width)} ${patterns[tiling.pattern]}`
  + (tiling.border ? ` + ${stoneName(stones, tiling.border.stoneId)}波打线 ${mm(tiling.border.width)}` : '');

/** One side of a comparison: its surface design and its soft style's name (null without one). */
export type SchemeSide = { design: SurfaceDesign; softStyle: string | null };
/** `before` null is the blank space. Finishes are named by `finishName`; finishes the same on both sides are left out. */
export function schemeDifference(finishName: (id: string) => string, before: SchemeSide | null, after: SchemeSide): SchemeDiff {
  const stones = [...(before?.design.stones ?? []), ...after.design.stones];
  const line = (design: SurfaceDesign | undefined, id: string) => { const t = design?.tilings.find(item => item.finishId === id); return t ? tilingLine(t, stones) : null; };
  const ids = [...new Set([...(before?.design.tilings ?? []), ...after.design.tilings].map(t => t.finishId))].sort();
  const finishes = ids.flatMap(id => { const a = line(before?.design, id), b = line(after.design, id);
    return a === b ? [] : [{ finishId: id, name: finishName(id), before: a, after: b }]; });
  const softBefore = before?.softStyle ?? null, softAfter = after.softStyle;
  return { finishes, ...(softBefore !== softAfter ? { softStyle: { before: softBefore, after: softAfter } } : {}) };
}
/** 「客厅地面：雅士白 800×800 斜铺 → 鱼肚白 750×1500 直铺」, one per difference, soft style last. */
export function differenceLines(diff: SchemeDiff): string[] {
  return [...diff.finishes.map(f => `${f.name}：${f.before ?? '未铺'} → ${f.after ?? '未铺'}`),
    ...diff.softStyle ? [`软装：${diff.softStyle.before ?? '无'} → ${diff.softStyle.after ?? '无'}`] : []];
}
