// The pictures a .docx does not hold become PNG before the engine (rust-picture-file.ts). The browser's codec is a stub here:
// a "bitmap" of the bytes given, whose canvas encodes to PNG_BYTES.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { htmlPictures, pictureFile, withPicture } from './rust-picture-file.js';

const bytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const b64 = (d: Uint8Array): string => btoa(String.fromCharCode(...d));
const WEBP = bytes('RIFF\x10\0\0\0WEBPVP8 data');
const PNG = bytes('\x89PNG\r\n\x1a\n....');
const JPEG = bytes('\xff\xd8\xff\xe0....');
const PNG_BYTES = bytes('\x89PNG converted');

const api = () => ({ session: {} as never, warnOnce: vi.fn() });

describe('rust-picture-file', () => {
  let decoded: number;
  let broken: boolean;
  beforeEach(() => {
    decoded = 0;
    broken = false;
    vi.stubGlobal('createImageBitmap', async () => {
      if (broken) throw new Error('InvalidStateError');
      decoded++;
      return { width: 4, height: 3, close() { /* nothing to free */ } };
    });
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() { /* no pixels here */ } }), toDataURL: () => `data:image/png;base64,${b64(PNG_BYTES)}` }),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('gives the PNG of a WebP, and nothing when it does not decode', async () => {
    const a = api();
    expect(await pictureFile(a, WEBP)).toEqual({ data: PNG_BYTES, ext: 'png' });
    broken = true;
    expect(await pictureFile(a, WEBP)).toBeNull();
    expect(a.warnOnce).toHaveBeenCalledOnce();
  });

  it('drops the picture when the document changed during the conversion', async () => {
    const a = api();
    const p = pictureFile(a, WEBP);
    a.session = {} as never;
    expect(await p).toBeNull();
    expect(a.warnOnce).not.toHaveBeenCalled();
  });

  it('withPicture goes on at once with the pictures a .docx holds', async () => {
    const go = vi.fn();
    withPicture(api(), JPEG, 'jpg', go);
    expect(go).toHaveBeenCalledWith(JPEG, 'jpg');
    withPicture(api(), WEBP, 'png', go);
    expect(go).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(go).toHaveBeenLastCalledWith(PNG_BYTES, 'png'));
  });

  it('replaces the WebP pictures embedded in pasted HTML, whatever type they declare', async () => {
    const webp = b64(WEBP);
    const png = `data:image/png;base64,${b64(PNG_BYTES)}`;
    const html = `<p>a<img src="data:image/webp;base64,${webp}" alt="x">b<img src='data:image/png;base64,${webp.slice(0, 9)}\n${webp.slice(9)}'>`
      + `<img src=data:image/webp;base64,${webp} width=9><img src="data:image/png;base64,${b64(PNG)}">c</p>`;
    expect(await htmlPictures(html)).toBe(`<p>a<img src="${png}" alt="x">b<img src='${png}'><img src="${png}" width=9><img src="data:image/png;base64,${b64(PNG)}">c</p>`);
    expect(decoded).toBe(3);
  });

  it('leaves out an embedded WebP that does not decode, and does not wait without one', async () => {
    broken = true;
    expect(await htmlPictures(`<img src="data:image/webp;base64,${b64(WEBP)}">text`)).toBe('<img src="">text');
    expect(htmlPictures(`<img src="data:image/png;base64,${b64(PNG)}">`)).toBeNull();
    expect(htmlPictures('<p>UklGR is text here</p>')).toBeNull();
  });
});
