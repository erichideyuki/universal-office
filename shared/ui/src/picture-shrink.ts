// The pictures of a saved file at the resolution they are shown with, as Word and Excel save them. The engine has the rule
// (`uo_image::shrink`: which pictures, how many pixels are enough) and writes the file; this resamples with the browser's codecs.
// It works on the bytes of the save, for any app: the open document keeps its originals.

export interface PictureToShrink { part: string; width: number; height: number; data: Uint8Array }

/** The two calls of the engine module (`SessionBinding` of uo-wasm). */
export interface PictureEngine {
  picturesToShrink(file: Uint8Array, ppi: number): PictureToShrink[];
  putPictures(file: Uint8Array, pictures: { part: string; data: Uint8Array }[]): Uint8Array;
}

/** The resolution Office saves with by default. */
export const PICTURE_PPI = 220;
const JPEG_QUALITY = 0.85;
/** The engine asks for nothing above this by the header of the file; the decoder has the last word. */
const MAX_PIXELS = 1e8;
/** A picture past these goes down even when its bytes do not: some readers refuse it, or take hundreds of MB to draw it. */
const HUGE_SIDE = 8192;
const HUGE_PIXELS = 1 << 24;

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function canvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function encode(c: AnyCanvas, type: string): Promise<Uint8Array | null> {
  if ('convertToBlob' in c) {
    const blob = await c.convertToBlob({ type, quality: JPEG_QUALITY });
    return blob.type === type ? new Uint8Array(await blob.arrayBuffer()) : null;
  }
  // not `toBlob`: see `toPng`
  const [head, data] = c.toDataURL(type, JPEG_QUALITY).split(',');
  return head === `data:${type};base64` && data ? Uint8Array.from(atob(data), (x) => x.charCodeAt(0)) : null;
}

function draw(from: CanvasImageSource, w: number, h: number): { c: AnyCanvas; g: CanvasRenderingContext2D } {
  const c = canvas(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(from, 0, 0, w, h);
  return { c, g };
}

/** The picture with at most `width` x `height` pixels, or null to keep it: the browser cannot read or encode it, nothing changes,
 *  or the new one has as many bytes (Word keeps a scan or a coarse JPEG then), unless it is huge. A JPEG for a JPEG or an opaque photo, else a PNG (transparency; flat
 *  drawings, where JPEG saves little and stains the edges). */
export async function shrinkPicture(data: Uint8Array, width: number, height: number): Promise<Uint8Array | null> {
  try {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(data)]));
    let last: ReturnType<typeof draw>;
    const huge = Math.max(bmp.width, bmp.height) > HUGE_SIDE || bmp.width * bmp.height > HUGE_PIXELS;
    const lighter = (d: Uint8Array | null): Uint8Array | null => (d && (huge || d.length < data.length) ? d : null);
    try {
      const w = Math.min(width, bmp.width), h = Math.min(height, bmp.height);
      if (w * h >= bmp.width * bmp.height || bmp.width * bmp.height > MAX_PIXELS) return null;
      // by halves: one big step skips pixels in the browsers that ignore the quality asked
      let from: CanvasImageSource = bmp;
      let [fw, fh] = [bmp.width, bmp.height];
      while (fw > 2 * w && fh > 2 * h) {
        [fw, fh] = [Math.ceil(fw / 2), Math.ceil(fh / 2)];
        from = draw(from, fw, fh).c;
      }
      last = draw(from, w, h);
    } finally { bmp.close(); }
    const { c, g } = last;
    if (data[0] === 0xff && data[1] === 0xd8) return lighter(await encode(c, 'image/jpeg'));
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let opaque = true;
    for (let i = 3; opaque && i < px.length; i += 4) opaque = px[i] === 255;
    const png = await encode(c, 'image/png');
    const jpeg = opaque ? await encode(c, 'image/jpeg') : null;
    return lighter(jpeg && (!png || jpeg.length * 2 < png.length) ? jpeg : png);
  } catch { return null; }
}

/** What was already resampled: the document keeps its originals, so each save would do it again. */
export class PictureShrinkCache {
  #seen = new Map<string, { of: Uint8Array; data: Uint8Array | null }>();

  async get(p: PictureToShrink): Promise<Uint8Array | null> {
    const key = `${p.width}x${p.height}:${p.data.length}`;
    const hit = this.#seen.get(key);
    if (hit && same(hit.of, p.data)) return hit.data;
    const data = await shrinkPicture(p.data, p.width, p.height);
    this.#seen.set(key, { of: p.data, data });
    return data;
  }

  /** Forgets what the last save did not ask for. */
  keep(pictures: PictureToShrink[]): void {
    const now = new Set(pictures.map((p) => `${p.width}x${p.height}:${p.data.length}`));
    for (const k of this.#seen.keys()) if (!now.has(k)) this.#seen.delete(k);
  }
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The saved `file` with its pictures at `ppi`; the same bytes when there is nothing to do or anything fails: a save is never
 *  lost for this. */
export async function shrinkPictures(engine: PictureEngine, file: Uint8Array, ppi: number, cache: PictureShrinkCache): Promise<Uint8Array> {
  try {
    const pictures = engine.picturesToShrink(file, ppi);
    cache.keep(pictures);
    const done: { part: string; data: Uint8Array }[] = [];
    // one at a time: each holds its decoded pixels
    for (const p of pictures) {
      const data = await cache.get(p);
      if (data) done.push({ part: p.part, data });
    }
    return done.length ? engine.putPictures(file, done) : file;
  } catch { return file; }
}
