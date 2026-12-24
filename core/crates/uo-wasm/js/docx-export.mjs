// The JS side of the Write EXPORTERS module of uo-wasm (src/docx_export.rs, feature `docx-export` = `uo-docx-export.wasm`; record
// core/docs/modules/uo-bindings.md "Converter on Rust (as built)"): the document handle with explicit free() and a
// FinalizationRegistry, the PDF fonts given as bytes, the hyphenation patterns, the heap reserve. Plain ES module (Node tests import
// it); docx-export.d.mts types it.
//
//   const ux = bindDocxExport((await WebAssembly.instantiate(bytes, {})).instance.exports);
//   const doc = ux.open(docxBytes);                                    // throws DocxExportError
//   const html = doc.export('html', { images: 'omit' });               // Uint8Array, UTF-8
//   doc.addFont(ttfBytes);                                             // a PDF face; its family and style read from the file
//   const pdf = doc.export('pdf');                                     // missing() lists the families the PDF asked for in vain
//   doc.free();

export const STATUS = { 0: 'ok', 3: 'the document could not be read', 5: 'invalid argument', 7: 'a limit was reached', 9: 'invalid count value (a list level the TS refuses)', 10: 'cancelled', 11: 'null handle', 12: 'internal error', 13: 'no font: give the PDF fonts', 14: 'the export module is not available' };

/** An error of the export module: `status` (the table above) and the module's message. */
export class DocxExportError extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ''}`);
    this.status = status;
    this.detail = detail ?? '';
  }
}

/** The format codes of `uo_docx_export_run`. */
export const FORMATS = { markdown: 0, md: 0, html: 1, pdf: 2 };

/** Whether a module instance has the export exports (`uo-docx-export.wasm`). */
export function hasDocxExportExports(w) { return typeof w.uo_docx_export_open === 'function'; }

/**
 * The heap reserved before an export (bytes): `EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * input`, times `scale` (the pattern of
 * the Sheet and Slides exports: iOS 15.4 traps on `memory.grow` inside a call). The document keeps its pictures; HTML/Markdown with
 * data URIs hold them as base64 twice; the layout and the PDF hold the pages.
 */
export const EXPORT_RESERVE_MIN = 24 << 20;
export const EXPORT_RESERVE_PER_BYTE = 8;
/** the cap of one reservation (a larger export grows the rest during the call) */
export const EXPORT_RESERVE_MAX = 512 << 20;
export const exportReserveBytes = (len, scale = 1) => Math.min(EXPORT_RESERVE_MAX, Math.ceil(scale * (EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * len)));

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bindDocxExport(w) {
  if (!hasDocxExportExports(w)) throw new DocxExportError(5, 'bindDocxExport', 'the module has no export exports (uo-docx-export.wasm)');
  const registry = new FinalizationRegistry((ptr) => w.uo_docx_export_free(ptr));
  const put = (bytes) => {
    const p = w.uo_alloc_bytes(bytes.length);
    new Uint8Array(w.memory.buffer, p, bytes.length).set(bytes);
    return p;
  };
  /** a consumed input buffer: `[ptr, len]` */
  const arg = (bytes) => (bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length]);
  /** status + bytes of a result, the result freed */
  const take = (ptr) => {
    try {
      const status = w.uo_buf_status(ptr);
      const len = w.uo_buf_len(ptr);
      const data = len ? new Uint8Array(w.memory.buffer, w.uo_buf_ptr(ptr), len).slice() : new Uint8Array(0);
      return { status, data };
    } finally {
      w.uo_buf_free(ptr);
    }
  };
  const lines = (data) => (data.length ? dec.decode(data).split('\n').filter((l) => l) : []);
  const reserve = (n) => { try { w.uo_free_bytes(w.uo_alloc_bytes(n), n); } catch { /* no reserve */ } };
  let grew = false;
  const check = (signal, what) => { if (signal?.aborted) throw new DocxExportError(10, what); };

  class DocxExportDocument {
    #ptr;
    #fonts = 0;
    constructor(ptr) { this.#ptr = ptr; registry.register(this, ptr, this); }
    get freed() { return this.#ptr === 0; }
    free() { if (this.#ptr) { registry.unregister(this); w.uo_docx_export_free(this.#ptr); this.#ptr = 0; } }
    #live() { if (!this.#ptr) throw new DocxExportError(11, 'docx export handle'); return this.#ptr; }

    /**
     * A face of the PDF: `{ family, bold, italic }`. Without `family` the font's own family name is used; with neither `bold` nor
     * `italic` given the style is read from the font (OS/2). Kept until `clearFonts`. Throws 5 for a program that does not parse.
     */
    addFont(bytes, f = {}) {
      const h = this.#live();
      const [p, n] = arg(bytes);
      const [np, nn] = arg(enc.encode(f.family ?? ''));
      const fromFile = f.bold === undefined && f.italic === undefined;
      const st = w.uo_docx_export_add_font(h, p, n, fromFile ? 4 : (f.bold ? 1 : 0) | (f.italic ? 2 : 0), np, nn);
      if (st !== 0) throw new DocxExportError(st, 'addFont');
      this.#fonts++;
    }

    clearFonts() { w.uo_docx_export_clear_fonts(this.#live()); this.#fonts = 0; }
    get fontCount() { return this.#fonts; }

    /** The hyphenation pattern ids the document's languages need and the handle does not have yet. */
    hyphenationPatterns() {
      const b = take(w.uo_docx_export_hyphenation_patterns(this.#live()));
      if (b.status !== 0) throw new DocxExportError(b.status, 'hyphenationPatterns');
      return lines(b.data);
    }

    /** Registers a pattern set (the text of `hyphenationPatternText(id)` of js/hyphen-patterns.mjs). */
    addHyphenation(text) {
      const h = this.#live();
      const [p, n] = arg(enc.encode(text));
      const st = w.uo_docx_export_add_hyphenation(h, p, n);
      if (st !== 0) throw new DocxExportError(st, 'addHyphenation');
    }

    /** The families the last PDF export asked for and the given faces did not have, in the order asked. */
    missing() {
      const b = take(w.uo_docx_export_missing(this.#live()));
      if (b.status !== 0) throw new DocxExportError(b.status, 'missing');
      return lines(b.data);
    }

    /**
     * One export: `format` = `markdown` (`md`), `html` or `pdf`; `o` = the options of the docx exporters (`images`: `'data'`, the
     * default, or `'omit'`; `fullDocument` for HTML, default true; `title`), `compress` (PDF, default true), `now` (the clock of the
     * PDF's date fields, a `Date` or ms; default now) and `tzOffsetMin` (minutes east of UTC; default the host's), `signal` (an
     * `AbortSignal` read before the work and before the bytes are handed over). Returns the bytes (UTF-8 for the text formats);
     * throws `DocxExportError`.
     */
    export(format, o = {}) {
      const code = FORMATS[format];
      if (code === undefined) throw new DocxExportError(5, 'export', `unknown format ${format}`);
      check(o.signal, format);
      const h = this.#live();
      const hasTitle = typeof o.title === 'string';
      const flags = (o.images === 'omit' ? 1 : 0) | (o.fullDocument === false ? 2 : 0) | (o.compress === false ? 4 : 0) | (hasTitle ? 8 : 0) | (o.tsLosses ? 16 : 0);
      const [tp, tn] = arg(hasTitle ? enc.encode(o.title) : new Uint8Array(0));
      const now = o.now === undefined ? Date.now() : o.now instanceof Date ? o.now.getTime() : Number(o.now);
      const tz = o.tzOffsetMin ?? -new Date(now).getTimezoneOffset();
      const before = w.memory.buffer.byteLength;
      const b = take(w.uo_docx_export_run(h, code, flags, tp, tn, now, tz | 0));
      grew = w.memory.buffer.byteLength !== before;
      if (b.status !== 0) throw new DocxExportError(b.status, format, dec.decode(b.data));
      check(o.signal, format);
      return b.data;
    }

    /**
     * Gate W5: the PDF of `export('pdf', o)` page by page (the layout runs here; the caller may stop between two pages):
     * `{ pages, done, step(), finish(), free() }` — `step()` paints the next page and answers the pages done, `finish()` answers
     * the file, `free()` drops an unfinished PDF. `missing()` is known as soon as this returns. Throws `DocxExportError`.
     */
    pdfSteps(o = {}) {
      const h = this.#live();
      const now = o.now === undefined ? Date.now() : o.now instanceof Date ? o.now.getTime() : Number(o.now);
      const tz = o.tzOffsetMin ?? -new Date(now).getTimezoneOffset();
      const b = take(w.uo_docx_export_pdf_begin(h, o.compress === false ? 4 : 0, now, tz | 0));
      if (b.status !== 0) throw new DocxExportError(b.status, 'pdf', dec.decode(b.data));
      const pages = new DataView(b.data.buffer, b.data.byteOffset, 4).getUint32(0, true);
      const doc = this;
      let done = 0;
      let open = true;
      return {
        pages,
        get done() { return done; },
        step() {
          if (!open) throw new DocxExportError(5, 'pdf', 'no PDF in progress');
          const s = take(w.uo_docx_export_pdf_step(doc.#live()));
          if (s.status !== 0) { open = false; throw new DocxExportError(s.status, 'pdf', dec.decode(s.data)); }
          return (done = new DataView(s.data.buffer, s.data.byteOffset, 4).getUint32(0, true));
        },
        finish() {
          if (!open) throw new DocxExportError(5, 'pdf', 'no PDF in progress');
          open = false;
          const f = take(w.uo_docx_export_pdf_finish(doc.#live()));
          if (f.status !== 0) throw new DocxExportError(f.status, 'pdf', dec.decode(f.data));
          return f.data;
        },
        free() {
          if (!open) return;
          open = false;
          if (!doc.freed) w.uo_docx_export_pdf_cancel(doc.#live());
        },
      };
    }
  }

  return {
    /**
     * Opens `bytes` (a `.docx`); `opts`: `trusted` (the default limits instead of the server path's caps for untrusted input),
     * `reserveScale` (the heap reserve, `exportReserveBytes`), `signal`.
     */
    open(bytes, opts = {}) {
      check(opts.signal, 'open');
      reserve(exportReserveBytes(bytes.length, opts.reserveScale ?? 1));
      const [p, n] = arg(bytes);
      const ptr = w.uo_docx_export_open(p, n, opts.trusted ? 1 : 0);
      if (ptr === 0) { const e = take(w.uo_docx_export_error()); throw new DocxExportError(e.status, 'open', dec.decode(e.data)); }
      return new DocxExportDocument(ptr);
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => (w.uo_docx_export_live_bytes ? Number(w.uo_docx_export_live_bytes()) : null),
  };
}
