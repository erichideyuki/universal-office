import { afterEach, describe, expect, it, vi } from 'vitest';
import { PictureShrinkCache, shrinkPicture, shrinkPictures, type PictureEngine } from './picture-shrink.js';

const bytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
/** as many bytes as a picture worth resampling */
const long = (head: string): Uint8Array => { const b = new Uint8Array(1000); b.set(bytes(head)); return b; };
const PNG = long('\x89PNG....');
const JPEG = long('\xff\xd8\xff\xe0');

/** A browser whose codecs answer `size` bytes of each type, with a picture of `w` x `h` and this alpha. */
function browser(w: number, h: number, o: { alpha?: number; png?: number; jpeg?: number } = {}): { drawn: [number, number][]; close: ReturnType<typeof vi.fn> } {
  const drawn: [number, number][] = [];
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', async () => ({ width: w, height: h, close }));
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(public width: number, public height: number) { drawn.push([width, height]); }
    getContext() { return { drawImage: vi.fn(), getImageData: () => ({ data: Uint8Array.of(0, 0, 0, o.alpha ?? 255) }) }; }
    async convertToBlob({ type }: { type: string }) { return new Blob([new Uint8Array(type === 'image/png' ? o.png ?? 100 : o.jpeg ?? 10)], { type }); }
  });
  return { drawn, close };
}

describe('picture-shrink', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('goes down by halves to the size asked', async () => {
    const { drawn, close } = browser(3000, 2000);
    expect((await shrinkPicture(JPEG, 700, 467))?.length).toBe(10);
    expect(drawn).toEqual([[1500, 1000], [750, 500], [700, 467]]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('never enlarges an axis, and leaves a picture that is already that size', async () => {
    const { drawn } = browser(10_001, 40);
    await shrinkPicture(PNG, 1299, 52);
    expect(drawn.at(-1)).toEqual([1299, 40]);
    browser(500, 400);
    expect(await shrinkPicture(PNG, 1299, 866)).toBeNull();
  });

  it('keeps the transparency, and a flat drawing, in PNG', async () => {
    browser(3000, 2000, { alpha: 0 });
    expect((await shrinkPicture(PNG, 1299, 866))?.length).toBe(100);
    browser(3000, 2000, { png: 13, jpeg: 10 });
    expect((await shrinkPicture(PNG, 1299, 866))?.length).toBe(13);
    browser(3000, 2000, { png: 100, jpeg: 10 });
    expect((await shrinkPicture(PNG, 1299, 866))?.length).toBe(10);
  });

  it('keeps a picture that would not have fewer bytes, unless it is huge', async () => {
    browser(3000, 2000, { jpeg: 1000 });
    expect(await shrinkPicture(JPEG, 1299, 866)).toBeNull();
    browser(10_001, 400, { png: 1000, jpeg: 900 });
    expect((await shrinkPicture(PNG, 1299, 52))?.length).toBe(1000);
  });

  it('writes what it resampled, and resamples each picture once', async () => {
    const { drawn } = browser(3000, 2000);
    const put = vi.fn((_: Uint8Array, p: { part: string; data: Uint8Array }[]) => bytes(p.map((x) => x.part).join()));
    const engine: PictureEngine = { picturesToShrink: () => [{ part: 'a', width: 1299, height: 866, data: JPEG.slice() }], putPictures: put };
    const cache = new PictureShrinkCache();
    expect(await shrinkPictures(engine, bytes('file'), 220, cache)).toEqual(bytes('a'));
    const n = drawn.length;
    expect(await shrinkPictures(engine, bytes('file'), 220, cache)).toEqual(bytes('a'));
    expect(drawn.length).toBe(n);
  });

  it('gives the file back when a codec or the engine fails', async () => {
    vi.stubGlobal('createImageBitmap', async () => { throw new Error('InvalidStateError'); });
    const file = bytes('file');
    const p = { part: 'a', width: 1, height: 1, data: PNG };
    expect(await shrinkPictures({ picturesToShrink: () => [p], putPictures: () => bytes('x') }, file, 220, new PictureShrinkCache())).toBe(file);
    expect(await shrinkPictures({ picturesToShrink: () => { throw new Error('5'); }, putPictures: () => bytes('x') }, file, 220, new PictureShrinkCache())).toBe(file);
  });
});
