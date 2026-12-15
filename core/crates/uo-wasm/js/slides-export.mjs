// The JS side of the Slides EXPORTERS module of uo-wasm (src/slides_export.rs, feature `slides-export` = `uo-slides-export.wasm`; record
// core/docs/modules/uo-bindings.md "Slides export in the browser (as built)"): the deck handle with explicit free() and a
// FinalizationRegistry, the PDF fonts given as bytes, the heap reserve. Plain ES module (Node tests import it).
//
//   const ux = bindSlidesExport((await WebAssembly.instantiate(bytes, {})).instance.exports);
//   const deck = ux.open(pptxBytes);                                   // throws SlidesExportError
//   const md = deck.export('md', { images: 'data' });                  // Uint8Array, UTF-8
//   deck.addFont(ttfBytes, { family: 'Liberation Sans', bold: true }); // the PDF's faces, kept by the handle
//   const pdf = deck.export('pdf');
//   deck.free();

import { bindRender } from './render.mjs';

export const STATUS = { 0: 'ok', 3: 'the presentation could not be read', 5: 'invalid argument', 7: 'a limit was reached', 8: 'every slide is hidden', 9: 'invalid count value (a negative bullet level)', 10: 'cancelled', 11: 'null handle', 12: 'the PDF could not be written', 14: 'the export module is not available' };

/** An error of the export module: `status` (the table above) and the module's message. */
export class SlidesExportError extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ''}`);
    this.status = status;
    this.detail = detail ?? '';
  }
}

/** The format codes of `uo_slides_export_run` by the component's export kinds. */
export const FORMATS = { markdown: 0, md: 0, html: 1, pdf: 2 };

/** Whether a module instance has the export exports (`uo-slides-export.wasm`). */
export function hasSlidesExportExports(w) { return typeof w.uo_slides_export_open === 'function'; }

/**
 * The heap reserved before an export (bytes): `EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * input`, times `scale` (the pattern of
 * the Sheet export: iOS 15.4 traps on `memory.grow` inside a call). The deck keeps the stored package; HTML/Markdown with data URIs
 * hold the pictures as base64 twice (the string and its UTF-8 copy).
 */
export const EXPORT_RESERVE_MIN = 16 << 20;
export const EXPORT_RESERVE_PER_BYTE = 6;
/** the cap of one reservation (a larger export grows the rest during the call) */
export const EXPORT_RESERVE_MAX = 512 << 20;
export const exportReserveBytes = (len, scale = 1) => Math.min(EXPORT_RESERVE_MAX, Math.ceil(scale * (EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * len)));

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bindSlidesExport(w) {
  if (!hasSlidesExportExports(w)) throw new SlidesExportError(5, 'bindSlidesExport', 'the module has no export exports (uo-slides-export.wasm)');
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_slides_export_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const arg = (bytes) => (bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length]);
  const reserve = (n) => { try { w.uo_free_bytes(w.uo_alloc_bytes(n), n); } catch { /* no reserve */ } };
  let grew = false;
  const check = (signal, what) => { if (signal?.aborted) throw new SlidesExportError(10, what); };

  class SlidesExportDeck {
    #ptr;
    #fonts = 0;
    constructor(ptr) { this.#ptr = ptr; registry.register(this, ptr, this); }
    get freed() { return this.#ptr === 0; }
    free() { if (this.#ptr) { registry.unregister(this); w.uo_slides_export_free(this.#ptr); this.#ptr = 0; } }
    #live() { if (!this.#ptr) throw new SlidesExportError(11, 'slides export handle'); return this.#ptr; }

    /**
     * A TrueType face of the PDF: `{ family, bold, italic }` (`family` defaults to `name`, the TS `PdfFontSource` field, else
     * `Liberation Sans`). The first family given is the fallback of every family the deck names without a face or a metric
     * substitute in the set. Kept until `clearFonts`. Throws 5 for a program that does not parse.
     */
    addFont(bytes, f = {}) {
      const h = this.#live();
      const [p, n] = arg(bytes);
      const [np, nn] = arg(enc.encode(f.family ?? f.name ?? 'Liberation Sans'));
      const st = w.uo_slides_export_add_font(h, p, n, (f.bold ? 1 : 0) | (f.italic ? 2 : 0), np, nn);
      if (st !== 0) throw new SlidesExportError(st, 'addFont');
      this.#fonts++;
    }

    clearFonts() { w.uo_slides_export_clear_fonts(this.#live()); this.#fonts = 0; }
    get fontCount() { return this.#fonts; }

    /**
     * The families the last PDF export asked for and its fonts lacked (`{ family, bold }`; the open script substitutes among them
     * are what the browser fetches before exporting again — `@universal-office/font-resolver` `PdfScriptFonts`).
     */
    wanted() {
      const b = take(w.uo_slides_export_wanted(this.#live()));
      if (b.status !== 0) throw new SlidesExportError(b.status, 'wanted');
      return dec.decode(b.data).split('\n').filter(Boolean).map((l) => { const t = l.lastIndexOf('\t'); return { family: l.slice(0, t), bold: l.slice(t + 1) === '1' }; });
    }

    /** The CJK slice table (`cjk-slices.bin`) for the PDF exports: the sliced substitutes are then asked for per slice (`Noto Sans JP#12`). */
    setCjkSlices(bytes) {
      const [p, n] = arg(bytes);
      const st = w.uo_slides_export_set_cjk_slices(this.#live(), p, n);
      if (st !== 0) throw new SlidesExportError(st, 'setCjkSlices');
    }

    /**
     * One export: `format` = `markdown` (`md`), `html` or `pdf`; `o` = the options of the TS exporters (`images`: `'data'` or
     * `'omit'`, defaulting as the TS does — Markdown omits, HTML embeds; `fullDocument` for HTML), `compress` (PDF, default true),
     * `signal` (an `AbortSignal` read before the work and before the bytes are handed over). Returns the bytes (UTF-8 for the
     * text formats); throws `SlidesExportError`.
     */
    export(format, o = {}) {
      const code = FORMATS[format];
      if (code === undefined) throw new SlidesExportError(5, 'export', `unknown format ${format}`);
      check(o.signal, format);
      const h = this.#live();
      const images = code === 0 ? o.images === 'data' : o.images !== 'omit';
      const flags = (images ? 1 : 0) | (o.fullDocument ? 2 : 0) | (o.compress === false ? 4 : 0);
      const before = w.memory.buffer.byteLength;
      const b = take(w.uo_slides_export_run(h, code, flags));
      grew = w.memory.buffer.byteLength !== before;
      if (b.status !== 0) throw new SlidesExportError(b.status, format, dec.decode(b.data));
      check(o.signal, format);
      return b.data;
    }
  }

  return {
    /**
     * Opens `bytes` (a `.pptx`); `opts`: `trusted` (no package caps instead of the server path's), `rules` (`'powerpoint'`, the
     * default, or `'ts-strict'`: the frozen TS's reading and PDF rules, for the TS × Rust harnesses), `reserveScale` (the heap
     * reserve, `exportReserveBytes`), `signal`.
     */
    open(bytes, opts = {}) {
      check(opts.signal, 'open');
      reserve(exportReserveBytes(bytes.length, opts.reserveScale ?? 1));
      const [p, n] = arg(bytes);
      const ptr = w.uo_slides_export_open(p, n, (opts.trusted ? 1 : 0) | (opts.rules === 'ts-strict' ? 2 : 0));
      if (ptr === 0) { const e = take(w.uo_slides_export_error()); throw new SlidesExportError(e.status, 'open', dec.decode(e.data)); }
      return new SlidesExportDeck(ptr);
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => (w.uo_slides_export_live_bytes ? Number(w.uo_slides_export_live_bytes()) : null),
  };
}
