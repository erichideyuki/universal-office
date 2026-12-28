import { afterEach, describe, expect, it, vi } from 'vitest';
import { needsPng, toPng } from './picture-file.js';

const bytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const WEBP = bytes('RIFF\x10\0\0\0WEBPVP8 data');
const PNG = bytes('\x89PNG\r\n\x1a\n....');

describe('picture-file', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('tells the format by the bytes', () => {
    expect(needsPng(WEBP)).toBe(true);
    expect(needsPng(bytes('\0\0\0\x20ftypavif'))).toBe(true);
    for (const d of [PNG, bytes('\xff\xd8\xff\xe0'), bytes('GIF89a'), bytes('RIFF\x10\0\0\0WAVE'), new Uint8Array()]) expect(needsPng(d)).toBe(false);
  });

  it('draws the picture at its size and encodes a PNG', async () => {
    const close = vi.fn();
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toDataURL: (type: string) => `data:${type};base64,${btoa(String.fromCharCode(...PNG))}` };
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 3, close }));
    vi.stubGlobal('document', { createElement: () => canvas });
    expect(await toPng(WEBP)).toEqual(PNG);
    expect([canvas.width, canvas.height]).toEqual([4, 3]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('gives null for a canvas the browser does not encode (too large)', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1e5, height: 1e5, close: vi.fn() }));
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: vi.fn() }), toDataURL: () => 'data:,' }) });
    expect(await toPng(WEBP)).toBeNull();
  });

  it('gives null for what the browser does not decode', async () => {
    vi.stubGlobal('createImageBitmap', async () => { throw new Error('InvalidStateError'); });
    expect(await toPng(WEBP)).toBeNull();
  });
});
