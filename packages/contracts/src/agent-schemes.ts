import { z } from 'zod';
import { idSchema } from './project';
import { tilePatternSchema, type SurfaceDesign } from './finishes';
import { cameraShotSchema } from './renders';
import type { FinishSchemeView, SoftStyleSummary } from './finish-requests';

// K03 (ADR-0019): the enterprise Agent proposes a whole scheme (tiling + soft style) for a lead's space. The model names
// catalog entries only by id; the application resolves active versions, embeds them, checks and stores a candidate.

const catalogId = z.string().min(1).max(120);
/** Tile sizes in millimetres, as the catalogue shows them; the application converts to metres. */
const millimetres = z.number().int().min(50).max(4000);
export const schemeTilingProposalSchema = z.object({
  finishIds: z.array(catalogId).min(1).max(60),
  stoneId: catalogId,
  tile: z.object({ lengthMm: millimetres, widthMm: millimetres }).strict(),
  pattern: tilePatternSchema,
  border: z.object({ stoneId: catalogId, widthMm: z.number().int().min(30).max(600) }).strict().optional(),
}).strict();
export const schemeDecisionSchema = z.object({
  kind: z.literal('propose_scheme'),
  name: z.string().trim().min(1).max(20),
  summary: z.string().trim().min(1).max(120),
  tilings: z.array(schemeTilingProposalSchema).min(1).max(12),
  softStyleId: catalogId,
  /** Styles the customer may switch between (the chosen one is always included); at most 3 in all. */
  softChoices: z.array(catalogId).max(3).default([]),
}).strict();
export type SchemeDecision = z.infer<typeof schemeDecisionSchema>;

export type SchemeCandidateIssue = { code: string; objectId?: string; message: string; severity: 'conflict' | 'hint' };

/** K06-4 (ADR-0021): what a turn started from — a version of the working scheme, a lead scheme, or the blank space. */
export const versionBaseSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('version'), n: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('scheme'), schemeId: idSchema }).strict(),
]);
export type VersionBaseInput = z.infer<typeof versionBaseSchema>;
export type VersionBase = { kind: 'version'; n: number } | { kind: 'scheme'; schemeId: string; ordinal: number; revision: number };
/** Finishes and soft style that differ from the base, each side as a short line (stone, size, pattern, border). */
export type SchemeDiff = { finishes: { finishId: string; name: string; before: string | null; after: string | null }[];
  softStyle?: { before: string | null; after: string | null } };
export type SchemeVersionView = {
  id: string; conversationId: string; taskId: string; n: number; base: VersionBase | null; baseRevision: number; stale: boolean;
  name: string; summary: string; surfaceDesign: SurfaceDesign; issues: SchemeCandidateIssue[];
  softStyle: SoftStyleSummary | null; softChoices: SoftStyleSummary[]; diff: SchemeDiff;
  render: FinishSchemeView['render']; nextCover: FinishSchemeView['nextCover']; adoptedSchemeId: string | null; createdAt: string;
};
export const adoptSchemeVersionSchema = z.object({ operationId: idSchema }).strict();
/** K06-9: a member frames the cover of a lead scheme or a working scheme version in 3D. */
export const setCoverSchema = z.object({ operationId: idSchema, target: z.object({ kind: z.enum(['scheme', 'version']), id: idSchema }).strict(), shot: cameraShotSchema }).strict();
export const publishSchemeSchema = z.object({ operationId: idSchema }).strict();
