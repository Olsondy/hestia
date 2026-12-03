import type { RenderOutput } from '../../contracts/src/renders';

const widths = [1280, 1920, 2560, 3840] as const, qualities = ['low', 'medium', 'high', 'ultra'] as const;
/** The preview copy of a wider still: phones (H5, share preview) and thumbnails load this one. */
export const PREVIEW_WIDTH = 1280;

/**
 * K06-9: scheme stills are WebP, `HESTIA_RENDER_WIDTH` wide (default 2560; 3840 for hosts with a GPU) at
 * `HESTIA_RENDER_QUALITY` (default ultra). Read when a job is queued and frozen with it, so the record states its settings.
 */
export function renderOutput(env: Record<string, string | undefined> = process.env): RenderOutput {
  const width = Number(env.HESTIA_RENDER_WIDTH?.trim() || 2560), quality = env.HESTIA_RENDER_QUALITY?.trim() || 'ultra';
  if (!widths.includes(width as RenderOutput['width'])) throw new Error(`HESTIA_RENDER_WIDTH must be one of ${widths.join(', ')}.`);
  if (!qualities.includes(quality as RenderOutput['quality'])) throw new Error(`HESTIA_RENDER_QUALITY must be one of ${qualities.join(', ')}.`);
  return { quality: quality as RenderOutput['quality'], width: width as RenderOutput['width'], format: 'webp' };
}
