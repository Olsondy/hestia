import { createHash } from 'node:crypto';
import sharp from 'sharp';

/**
 * K06-9: scheme stills are now stored as WebP (2560 wide, with a 1280-wide preview copy) and are sent as stored.
 * Older stills are lossless PNG (~1 MB at 1280×900). Browsers that accept WebP get a q82 WebP instead
 * (~50 KB, visually the same), which matters on slow and long-haul links. Conversions are memoised by content, so a
 * still is converted once per server process. Downloads (`attachment`) always get the original PNG.
 */
const cache = new Map<string, Uint8Array>();
const LIMIT = 64;

async function webp(png: Uint8Array) {
  const key = createHash('sha1').update(png).digest('hex');
  let out = cache.get(key);
  if (!out) {
    out = new Uint8Array(await sharp(png).webp({ quality: 82 }).toBuffer());
    cache.set(key, out);
    if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
  }
  return out;
}

/** `?size=preview` asks for the 1280-wide copy of a wider still (phones, thumbnails). */
export const stillSize = (request: Request) => new URL(request.url).searchParams.get('size') === 'preview' ? 'preview' as const : 'full' as const;
const isWebp = (bytes: Uint8Array) => bytes.length > 12 && Buffer.from(bytes.subarray(0, 4)).toString('latin1') === 'RIFF' && Buffer.from(bytes.subarray(8, 12)).toString('latin1') === 'WEBP';
export const stillExtension = (bytes: Uint8Array) => isWebp(bytes) ? 'webp' : 'png';

export async function stillResponse(request: Request, png: Uint8Array, headers: Record<string, string>, options: { download?: boolean } = {}) {
  if (isWebp(png)) return new Response(new Uint8Array(png), { headers: { ...headers, 'Content-Type': 'image/webp', 'Content-Length': String(png.length) } });
  const accepts = !options.download && /image\/webp/.test(request.headers.get('accept') ?? '');
  const body = accepts ? await webp(png).catch(() => null) : null;
  const bytes = body ?? png;
  return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': body ? 'image/webp' : 'image/png', 'Content-Length': String(bytes.length), Vary: 'Accept' } });
}
