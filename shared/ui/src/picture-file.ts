// The pictures a browser shows and an Office file does not hold (WebP; AVIF and HEIC where the browser reads them): they
// become PNG before they reach the engine, as Word and PowerPoint do with a WebP on insert (measured, 16.0.20625) — the PDF
// writer has no decoder for them either. Told by the bytes: the browser takes the type of a file from its name. The types an
// Office file does hold are the engine's business (`uo_image::picture_ext`, by the bytes too).

const is = (d: Uint8Array, at: number, sig: string): boolean => [...sig].every((c, i) => d[at + i] === c.charCodeAt(0));

/** WebP (`RIFF….WEBP`), or the ISO container of AVIF and HEIC (`….ftyp`). */
export function needsPng(d: Uint8Array): boolean {
  return (is(d, 0, 'RIFF') && is(d, 8, 'WEBP')) || is(d, 4, 'ftyp');
}

/** The picture as a PNG of the same size in pixels; null when the browser cannot read or draw it. */
export async function toPng(d: Uint8Array): Promise<Uint8Array | null> {
  try {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(d)]));
    try {
      // a canvas element: `OffscreenCanvas` is newer than the oldest Safari supported
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d')!.drawImage(bmp, 0, 0);
      // not `toBlob`: Chromium encodes it when the page is idle (measured: up to 1 s), and what is typed meanwhile, or a save,
      // would come before the picture
      const [type, data] = c.toDataURL('image/png').split(',');
      return type === 'data:image/png;base64' && data ? Uint8Array.from(atob(data), (x) => x.charCodeAt(0)) : null;
    } finally { bmp.close(); }
  } catch { return null; }
}
