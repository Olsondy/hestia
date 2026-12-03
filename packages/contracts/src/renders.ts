import { z } from 'zod';
import { idSchema, type ProjectView } from './project';

const revision = z.number().int().positive();
export const renderSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('current'), revision }).strict(),
  z.object({ kind: z.literal('candidate'), candidateId: idSchema, revision }).strict(),
]);
export const createRenderSchema = z.object({ operationId: idSchema, source: renderSourceSchema }).strict();
export type CreateRender = z.infer<typeof createRenderSchema>;
/** Internal source for a customer tiling scheme (D06); not accepted by the public render endpoint. */
/** `scheme-candidate`: an Agent whole-scheme candidate (K03); `schemeId` is the candidate id. Adopting it reuses the render. */
/** K06-9: `levelId` is the storey a per-floor still is shot on (its main tiled room); absent for the older single still. */
export type SchemeRenderSource = { kind: 'scheme' | 'scheme-candidate'; schemeId: string; revision: number; levelId?: string };
/** K06-9: output settings frozen with the job (from configuration); a wider still also gets a 1280-wide preview copy. */
export type RenderOutput = { quality: 'low' | 'medium' | 'high' | 'ultra'; width: 1280 | 1920 | 2560 | 3840; format: 'webp' };
export type RenderSource = (z.infer<typeof renderSourceSchema> | SchemeRenderSource) & { projectRevision: number; fixedFactsId: string; fixedFactsRevision: number };
export type RenderView = {
  id: string; projectId: string; status: 'queued' | 'running' | 'retry_wait' | 'completed' | 'failed';
  source: RenderSource; snapshotHash: string; assetVersion: string; rendererVersion: string;
  synthetic: boolean; scale: ProjectView['scale']; concept: boolean; label: string; stale: boolean;
  currentProjectRevision: number; currentCandidateRevision: number | null;
  resourceId: string | null; contentHref: string | null; downloadHref: string | null;
  width: number | null; height: number | null; imageHash: string | null; output: RenderOutput | null;
  /** The 1280-wide preview copy of a wider still, once completed. */
  previewHref: string | null;
  error: { code: string; message: string } | null; createdAt: string; updatedAt: string;
};
