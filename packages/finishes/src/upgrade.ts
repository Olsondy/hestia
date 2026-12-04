import type { PoolClient } from 'pg';
import { spatialStateSchema } from '../../contracts/src/project';
import { applyFinishConvention, FINISH_CONVENTION_VERSION } from './convention';

// 饰面约定 top-up (ADR-0026), run by the migration runner after the SQL migrations: the convention needs geometry,
// which SQL cannot express, so this is the one data step written in TypeScript (a migration-runner exception to the
// no-client.query rule, like the runner itself). Spaces that carry finishes and an older convention version get the
// new finishes added; nothing is removed and the revision is not bumped, so versions and schemes stay current.
// Idempotent: a space at the current version is never touched again.

const pending = `snapshot->'fixedFacts' ? 'finishes' AND coalesce((snapshot->'fixedFacts'->>'finishConvention')::int, 0) < $1`;

async function upgradeTable(client: PoolClient, table: 'projects' | 'project_revisions') {
  const key = table === 'projects' ? 'id::text AS key' : `project_id::text || ':' || revision AS key`;
  const where = table === 'projects' ? 'id::text = $2' : `project_id::text || ':' || revision = $2`;
  const { rows } = await client.query<{ key: string; snapshot: unknown }>(`SELECT ${key}, snapshot FROM ${table} WHERE ${pending}`, [FINISH_CONVENTION_VERSION]);
  let upgraded = 0, skipped = 0;
  for (const row of rows) {
    const parsed = spatialStateSchema.safeParse(row.snapshot);
    if (!parsed.success) { skipped++; continue; }
    const state = spatialStateSchema.parse({ ...parsed.data, fixedFacts: applyFinishConvention(parsed.data.fixedFacts) });
    await client.query(`UPDATE ${table} SET snapshot = $3 WHERE ${where} AND ${pending}`, [FINISH_CONVENTION_VERSION, row.key, JSON.stringify(state)]);
    upgraded++;
  }
  return { upgraded, skipped };
}

/** Brings every stored space up to the current 饰面约定; returns counts per table. */
export async function upgradeFinishConventions(client: PoolClient) {
  return { projects: await upgradeTable(client, 'projects'), revisions: await upgradeTable(client, 'project_revisions') };
}
