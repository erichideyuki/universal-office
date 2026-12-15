// The JS side of the Sheet EXPORTERS module of uo-wasm (src/sheet_export.rs, feature `sheet-export` = `uo-sheet-export.wasm`; record
// core/docs/modules/uo-bindings.md "Sheet export in the browser (as built)"): the workbook handle with explicit free() and a
// FinalizationRegistry, the PDF fonts given as bytes, the options blob and the heap reserve. Plain ES module (Node tests import it).
//
//   const ux = bindSheetExport((await WebAssembly.instantiate(bytes, {})).instance.exports);
//   const book = ux.open(xlsxBytes);                                  // throws SheetExportError
//   const csv = book.export('csv', { delimiter: ',' });               // Uint8Array (UTF-8 for the text formats)
//   book.addFont(ttfBytes, { bold: true });                           // the PDF's fonts (the TS `fonts` option), kept by the handle
//   const pdf = book.export('pdf', { now: ux.localSerial(), fileName: 'Book1.xlsx' });
//   book.free();

import { bindRender } from './render.mjs';

export const STATUS = { 0: 'ok', 3: 'the workbook could not be read', 5: 'invalid argument', 6: 'no such sheet', 7: 'a limit was reached', 8: 'the workbook has no sheets', 10: 'cancelled', 11: 'null handle', 12: 'the PDF could not be written', 14: 'the export module is not available' };

/** An error of the export module: `status` (the table above) and the module's message. */
export class SheetExportError extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ''}`);
    this.status = status;
    this.detail = detail ?? '';
  }
}

/** The format codes of `uo_sheet_export_run` by the names of the TS exporters and of the component's export kinds. */
export const FORMATS = { csv: 0, tsv: 1, ods: 2, xml2003: 3, xml: 3, html: 4, markdown: 5, md: 5, pdf: 6 };

/** Whether a module instance has the export exports (`uo-sheet-export.wasm`). */
export function hasSheetExportExports(w) { return typeof w.uo_sheet_export_open === 'function'; }

/**
 * The heap reserved before an export (bytes): `EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * input`, times `scale` (the pattern of
 * `xlsReserveBytes`: iOS 15.4 traps on `memory.grow` inside a call). Measured on a fresh instance (record "Sheet export in the
 * browser"): the stored package, the store and the largest format's output.
 */
export const EXPORT_RESERVE_MIN = 16 << 20;
export const EXPORT_RESERVE_PER_BYTE = 8;
/** the cap of one reservation (a larger export grows the rest during the call) */
export const EXPORT_RESERVE_MAX = 512 << 20;
export const exportReserveBytes = (len, scale = 1) => Math.min(EXPORT_RESERVE_MAX, Math.ceil(scale * (EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * len)));

/** The host's local wall clock as a serial date of the 1900 system (`&D`/`&T`; Excel prints the local time). */
export function localSerial(date = new Date()) {
  return (date.getTime() - date.getTimezoneOffset() * 60000) / 86400000 + 25569;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/** The options blob of `uo_sheet_export_run` (layout in src/sheet_export.rs). */
export function encodeExportOptions(o = {}) {
  const parts = [];
  let size = 0;
  const push = (b) => { parts.push(b); size += b.length; };
  const u8 = (v) => push(Uint8Array.of(v & 0xff));
  const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); push(b); };
  const i32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v | 0, true); push(b); };
  const f64 = (v) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); push(b); };
  const str = (s) => { if (s === undefined || s === null) { u32(0xffffffff); return; } const b = enc.encode(String(s)); u32(b.length); push(b); };
  u32(1);
  const sheet = o.sheet;
  if (typeof sheet === 'number') {
    // the TS takes `workbook.sheets[i]`: a fraction or a negative is out of range (status 6 through an impossible index)
    i32(Number.isInteger(sheet) && sheet >= 0 && sheet <= 0x7fffffff ? sheet : 0x7fffffff); str(null);
  } else if (typeof sheet === 'string') { i32(-1); str(sheet); } else { i32(-1); str(null); }
  str(o.delimiter ?? null);
  u8(o.fullDocument ? 1 : 0);
  u8(o.pagination === 'converter' ? 1 : 0);
  f64(o.marginPt ?? NaN);
  u32(o.defaultPaper ?? 0);
  f64(o.now ?? localSerial());
  str(o.fileName ?? null);
  str(o.filePath ?? null);
  u32(o.maxPages ?? 0);
  const L = o.locale;
  if (!L) u8(0);
  else {
    u8(1);
    str(L.decimal); str(L.group);
    for (const k of ['monthsShort', 'monthsLong', 'daysShort', 'daysLong', 'ampm']) for (const s of L[k]) str(s);
    const b = Object.entries(L.builtins ?? {});
    u32(b.length);
    for (const [id, code] of b) { u32(Number(id)); str(code); }
    str(L.sysDate ?? null); str(L.sysTime ?? null);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

export function bindSheetExport(w) {
  if (!hasSheetExportExports(w)) throw new SheetExportError(5, 'bindSheetExport', 'the module has no export exports (uo-sheet-export.wasm)');
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_sheet_export_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const arg = (bytes) => (bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length]);
  const reserve = (n) => { try { w.uo_free_bytes(w.uo_alloc_bytes(n), n); } catch { /* no reserve */ } };
  let grew = false;
  const check = (signal, what) => { if (signal?.aborted) throw new SheetExportError(10, what); };

  class SheetExportBook {
    #ptr;
    #fonts = 0;
    constructor(ptr) { this.#ptr = ptr; registry.register(this, ptr, this); }
    get freed() { return this.#ptr === 0; }
    free() { if (this.#ptr) { registry.unregister(this); w.uo_sheet_export_free(this.#ptr); this.#ptr = 0; } }
    #live() { if (!this.#ptr) throw new SheetExportError(11, 'sheet export handle'); return this.#ptr; }

    /** A TrueType font for the PDF exports (`PdfFontSource` of the TS: `{ bold, italic, name }`); kept until `clearFonts`. */
    addFont(bytes, f = {}) {
      const h = this.#live();
      const [p, n] = arg(bytes);
      const [np, nn] = arg(enc.encode(f.name ?? ''));
      const st = w.uo_sheet_export_add_font(h, p, n, (f.bold ? 1 : 0) | (f.italic ? 2 : 0), np, nn);
      if (st !== 0) throw new SheetExportError(st, 'addFont');
      this.#fonts++;
    }

    clearFonts() { w.uo_sheet_export_clear_fonts(this.#live()); this.#fonts = 0; }
    get fontCount() { return this.#fonts; }

    /**
     * The families the last PDF export asked for and its fonts lacked (`{ family, bold }`; the open script substitutes among them
     * are what the browser fetches before exporting again — `@universal-office/font-resolver` `PdfScriptFonts`).
     */
    wanted() {
      const b = take(w.uo_sheet_export_wanted(this.#live()));
      if (b.status !== 0) throw new SheetExportError(b.status, 'wanted');
      return dec.decode(b.data).split('\n').filter(Boolean).map((l) => { const t = l.lastIndexOf('\t'); return { family: l.slice(0, t), bold: l.slice(t + 1) === '1' }; });
    }

    /** The CJK slice table (`cjk-slices.bin`) for the PDF exports: the sliced substitutes are then asked for per slice (`Noto Sans JP#12`). */
    setCjkSlices(bytes) {
      const [p, n] = arg(bytes);
      const st = w.uo_sheet_export_set_cjk_slices(this.#live(), p, n);
      if (st !== 0) throw new SheetExportError(st, 'setCjkSlices');
    }

    /**
     * One export: `format` = `csv`, `tsv`, `ods`, `xml2003` (`xml`), `html`, `markdown` (`md`) or `pdf`; `o` = the options of the TS
     * exporters (`sheet` index or name, `locale` (FormatLocale), `delimiter`, `fullDocument`, `marginPt`) and of the C ABI's print
     * (`pagination` `'excel'` (the default) or `'converter'`, `now` (serial, default the host's local clock), `fileName`, `filePath`,
     * `defaultPaper`, `maxPages`), `signal` (an `AbortSignal` read before the work and before the bytes are handed over). Returns
     * the bytes (UTF-8 without a BOM for the text formats); throws `SheetExportError`.
     */
    export(format, o = {}) {
      const code = FORMATS[format];
      if (code === undefined) throw new SheetExportError(5, 'export', `unknown format ${format}`);
      check(o.signal, format);
      const h = this.#live();
      const [p, n] = arg(encodeExportOptions(o));
      const before = w.memory.buffer.byteLength;
      const b = take(w.uo_sheet_export_run(h, code, p, n));
      grew = w.memory.buffer.byteLength !== before;
      if (b.status !== 0) throw new SheetExportError(b.status, format, dec.decode(b.data));
      check(o.signal, format);
      return b.data;
    }
  }

  return {
    /**
     * Opens `bytes` (a `.xlsx`); `opts`: `trusted` (the default limits instead of the untrusted caps: a 2^24-cell dense grid, 100,000
     * pages), `rules` (`'excel'`, the default, or `'ts-strict'`: the frozen TS's reading of a malformed sheet, for the TS × Rust
     * harnesses), `reserveScale` (the heap reserve, `exportReserveBytes`), `signal`.
     */
    open(bytes, opts = {}) {
      check(opts.signal, 'open');
      reserve(exportReserveBytes(bytes.length, opts.reserveScale ?? 1));
      const [p, n] = arg(bytes);
      const ptr = w.uo_sheet_export_open(p, n, (opts.trusted ? 1 : 0) | (opts.rules === 'ts-strict' ? 2 : 0));
      if (ptr === 0) { const e = take(w.uo_sheet_export_error()); throw new SheetExportError(e.status, 'open', dec.decode(e.data)); }
      return new SheetExportBook(ptr);
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => (w.uo_sheet_export_live_bytes ? Number(w.uo_sheet_export_live_bytes()) : null),
  };
}
