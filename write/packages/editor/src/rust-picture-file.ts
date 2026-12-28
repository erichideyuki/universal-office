// The pictures that go into the document as PNG (`needsPng`/`toPng` of @universal-office/ui, the rule Slides shares) at each
// place of the Write shell where a picture comes in: with its session, which may change during the conversion, and inside the
// HTML of a paste.
import { needsPng, toPng } from '@universal-office/ui';
import type { FrontApi } from './rust-engine.js';

type Api = Pick<FrontApi, 'session' | 'warnOnce'>;
export interface PictureFile { data: Uint8Array; ext: string }

/** The PNG of a picture that needs it (`needsPng` first: the others go in without waiting). Null (nothing goes in) when the
 *  browser cannot convert it, as when a picture does not decode, or when the document changed meanwhile. */
export async function pictureFile(api: Api, data: Uint8Array): Promise<PictureFile | null> {
  const session = api.session;
  const png = await toPng(data);
  if (!png) {
    api.warnOnce('picture-png', '[universal-write] a picture was left out: the browser could not convert it to PNG');
    return null;
  }
  return api.session === session ? { data: png, ext: 'png' } : null;
}

/** `go` with the picture as the document takes it: at once when there is nothing to convert. */
export function withPicture(api: Api, data: Uint8Array, ext: string, go: (data: Uint8Array, ext: string) => void): void {
  if (needsPng(data)) void pictureFile(api, data).then((p) => { if (p) go(p.data, p.ext); });
  else go(data, ext);
}

/** A `data:` URL of a WebP in an HTML attribute, whatever type it declares: `UklGR` is `RIFF` in base64. */
const WEBP_URL = /(["'])\s*data:image\/[\w.+-]+;base64,\s*(UklGR[\w+/=\s]*)\1|=data:image\/[\w.+-]+;base64,(UklGR[\w+/=]*)/g;

const base64 = (d: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
  return btoa(s);
};

/** The HTML of a paste with its embedded WebP pictures as PNG; one that cannot be converted goes without its picture. Null
 *  when it has none: the paste goes on at once. */
export function htmlPictures(html: string): Promise<string> | null {
  const urls = html.includes('UklGR') ? [...html.matchAll(WEBP_URL)] : [];
  if (!urls.length) return null;
  return Promise.all(urls.map(async (m) => {
    let png: Uint8Array | null = null;
    try { png = await toPng(Uint8Array.from(atob((m[2] ?? m[3]!).replace(/\s+/g, '')), (c) => c.charCodeAt(0))); } catch { /* not base64 */ }
    const url = png ? `data:image/png;base64,${base64(png)}` : '';
    return m[1] ? m[1] + url + m[1] : `="${url}"`;
  })).then((out) => {
    let at = 0;
    let s = '';
    urls.forEach((m, i) => { s += html.slice(at, m.index) + out[i]; at = m.index + m[0].length; });
    return s + html.slice(at);
  });
}
