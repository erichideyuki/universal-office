// The engine side of the Slides EXPORT in the browser (record core/docs/modules/uo-bindings.md "Slides export in the browser (as
// built)"): `uo-slides-export.wasm` compiled once (cached by URL, streaming when the server says `application/wasm`), a FRESH instance
// per export dropped afterwards, the heap reserved first, a trap retried twice with a larger reserve (the pattern of the Sheet export).
// Typed for the editor by the ambient `slides/packages/slides/src/slides-export-engine.d.ts` (alias
// `@universal-office/slides-export-engine`; `slides-export-engine.check.ts` fails tsc when the two drift). Erasable TypeScript only.

import { bindSlidesExport, exportReserveBytes, SlidesExportError } from './slides-export.mjs';

export { SlidesExportError };

type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

/** A TrueType face of the PDF (`PdfFontSource` of the TS exporter, plus the family it draws). */
export interface SlidesPdfFont { bytes: Uint8Array; family?: string; name?: string; bold?: boolean; italic?: boolean }

/** The options of an export (those of the TS exporters, the PDF's faces). */
export interface SlidesExportOptions {
  /** `data` (data URIs) or `omit`; absent = the TS default of the format (Markdown omits, HTML embeds) */
  images?: 'data' | 'omit';
  /** HTML: a whole HTML5 document */
  fullDocument?: boolean;
  /** PDF: the TrueType faces (required); the first family is the fallback */
  fonts?: SlidesPdfFont[];
  /** PDF: compress the content streams (default true) */
  compress?: boolean;
  trusted?: boolean;
  /** `powerpoint` (the default) or `ts-strict` (the frozen TS's reading and PDF rules, for the TS × Rust harnesses) */
  rules?: 'powerpoint' | 'ts-strict';
  signal?: AbortSignal;
}

const compiled = new Map<string, Promise<WebAssembly.Module>>();

async function compileOf(src: Bytes): Promise<WebAssembly.Module> {
  const s = await src;
  if (typeof s === 'string' || s instanceof URL || (typeof Response !== 'undefined' && s instanceof Response)) {
    const res = typeof s === 'string' || s instanceof URL ? await fetch(s) : s;
    if (!res.ok) throw new Error(`${res.url || 'wasm'}: HTTP ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
    if (typeof WebAssembly.compileStreaming === 'function' && type === 'application/wasm') return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(s as BufferSource);
}

/** The compiled module of `src` (cached by URL; a failure is forgotten so a later call retries). */
function compileExport(src: Bytes): Promise<WebAssembly.Module> {
  const key = typeof src === 'string' ? src : src instanceof URL ? src.href : null;
  if (key === null) return compileOf(src);
  let p = compiled.get(key);
  if (!p) {
    const q = compileOf(src);
    p = q;
    compiled.set(key, q);
    q.catch(() => { if (compiled.get(key) === q) compiled.delete(key); });
  }
  return p;
}

/**
 * One export of the `.pptx` bytes (`format` = `md`/`markdown`, `html` or `pdf`) with the exporters module `wasm`: a fresh instance
 * per export, dropped afterwards; a trap retries on a fresh instance with a larger reserve, twice (iOS 15.4). Returns the bytes
 * (UTF-8 for the text formats). Throws `SlidesExportError` (3 unreadable, 5 argument or font, 7 a limit, 8 every slide hidden,
 * 9 a negative bullet level in Markdown, 10 cancelled, 14 no module).
 */
export async function exportPresentation(pptx: Uint8Array, format: string, o: SlidesExportOptions, wasm: Bytes | undefined): Promise<Uint8Array> {
  if (wasm === undefined) throw new SlidesExportError(14, 'export', 'no export module configured');
  const module = await compileExport(wasm);
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const ux = bindSlidesExport((await WebAssembly.instantiate(module, {})).exports);
    try {
      const deck = ux.open(pptx, { trusted: o.trusted, rules: o.rules, reserveScale: scale, signal: o.signal });
      try {
        if (format === 'pdf') for (const f of o.fonts ?? []) deck.addFont(f.bytes, f);
        return deck.export(format, o);
      } finally { deck.free(); }
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, (2 * ux.memoryBytes()) / exportReserveBytes(pptx.length));
    }
  }
}
