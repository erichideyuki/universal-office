// What a save as .docx does with its pictures (0.12.1; record core/docs/modules/uo-image.md "Pictures at save"): smaller by
// default, as they are with `nopicturecompression`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PictureShrinkCache } from '@universal-office/ui';
import { RustEditor } from './rust-engine.js';

const SAVED = Uint8Array.of(1, 2, 3);
const SMALLER = Uint8Array.of(9);

function editor(attributes: string[]): { save(): Promise<Uint8Array>; asked: ReturnType<typeof vi.fn> } {
  const asked = vi.fn(() => [{ part: 'word/media/image1.jpeg', width: 10, height: 10, data: new Uint8Array(500).fill(0xff, 0, 1).fill(0xd8, 1, 2) }]);
  const self = {
    session: { fontRequests: () => ({ requests: [] }), saveWithFonts: () => ({ bytes: SAVED, events: [] }) },
    ss: { picturesToShrink: asked, putPictures: () => SMALLER },
    el: { hasAttribute: (n: string) => attributes.includes(n) },
    shrunk: new PictureShrinkCache(),
    dispatch() { /* */ },
  };
  return { save: () => RustEditor.prototype.saveDocxWithFonts.call(self as unknown as RustEditor), asked };
}

describe('save as .docx', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('writes the pictures at the size they are shown with', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 100, height: 100, close() { /* */ } }));
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() { return { drawImage() { /* */ } }; }
      async convertToBlob({ type }: { type: string }) { return new Blob([new Uint8Array(5)], { type }); }
    });
    const e = editor([]);
    expect(await e.save()).toBe(SMALLER);
    expect(e.asked).toHaveBeenCalledWith(SAVED, 220);
  });

  it('leaves them with nopicturecompression', async () => {
    const e = editor(['nopicturecompression']);
    expect(await e.save()).toBe(SAVED);
    expect(e.asked).not.toHaveBeenCalled();
  });
});
