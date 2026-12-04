import { z } from 'zod';
import { idSchema, type ProjectView } from './project';
import { sceneViewSchema } from './building';

const revision = z.number().int().positive();
export const renderSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('current'), revision }).strict(),
  z.object({ kind: z.literal('candidate'), candidateId: idSchema, revision }).strict(),
]);
export const createRenderSchema = z.object({ operationId: idSchema, source: renderSourceSchema }).strict();
export type CreateRender = z.infer<typeof createRenderSchema>;
/** Internal source for a customer tiling scheme (D06); not accepted by the public render endpoint. */
/** `scheme-candidate`: an Agent whole-scheme candidate (K03); `schemeId` is the candidate id. Adopting it reuses the render. */
/**
 * K06-9: the camera a member framed in the 3D view for a scheme's cover still: the storey shown, eye and target points,
 * the vertical field of view at the viewer's aspect (the still keeps the horizontal field), the look (dollhouse overview
 * or realistic) and day or night.
 */
const point = z.tuple([z.number().finite().min(-1000).max(1000), z.number().finite().min(-1000).max(1000), z.number().finite().min(-1000).max(1000)]);
export const cameraShotSchema = z.object({
  view: sceneViewSchema, position: point, target: point, fov: z.number().min(10).max(100), aspect: z.number().min(.3).max(4),
  presentation: z.enum(['standard', 'overview', 'interior']), lighting: z.enum(['day', 'night']),
}).strict();
export type CameraShot = z.infer<typeof cameraShotSchema>;
/** `shot`: a member-framed cover camera (K06-9); without it the still uses the default eye-level shot. */
export type SchemeRenderSource = { kind: 'scheme' | 'scheme-candidate'; schemeId: string; revision: number; shot?: CameraShot;
  /** K06-5: the camera key (framed shot or default preset); stills with the same key can be compared with a split line. */
  camera?: string };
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
