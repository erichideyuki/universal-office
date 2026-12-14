// The JS side of the Sheet viewer exports of uo-wasm (src/sheet.rs, feature `sheet`; record core/docs/modules/uo-xlsx.md
// "C4 — as built"): the workbook handle with explicit free() and a FinalizationRegistry, the decoders of the result layouts and
// the two-phase measurement loop. Plain ES module (Node and WebKit tests import it as is).
//
//   const uo = bindSheet((await WebAssembly.instantiate(bytes, {})).instance.exports);
//   const book = uo.open(xlsxBytes);                   // throws SheetError
//   book.activate(0, measurer);                        // loads the sheet; measurer = { advance(font, cp), width(font, text), box(font) }
//   const bytes = book.viewport({ sheet: 0, width, height, dpr, scrollX, scrollY, zoom, selection: [1,1,1,1,1,1] }, measurer, answer);
//   // `answer(requests)` answers the drawings' requests (C4b: `uo_slides_emit`'s request objects) with an array of numbers
//   // `bytes` is one message of the Slides list stream: decodeSlidesList(bytes, tables) then SlidesPainter.paint
//   book.free();

import { bindRender } from './render.mjs';

export const STATUS = { 0: 'ok', 1: 'none', 3: 'the workbook could not be read', 4: 'the workbook is password-protected', 5: 'invalid argument', 6: 'no such sheet', 10: 'the list did not encode', 7: 'a bound of the conversion was reached', 11: 'null handle', 12: 'measurements needed', 14: 'the calc module is not available', 15: 'the sheet needs the calc module' };

/** An error of a Sheet export: `status` (the table above) and the module's message. */
export class SheetError extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ''}`);
    this.status = status;
    this.detail = detail ?? '';
  }
}

const dec = new TextDecoder();
const KERNING = ['current', 'none', 'normal'];
const enc = new TextEncoder();
const dvOf = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);

/** A font of a measurement table (`uo_sheet_font` layout): `{ sizePt, zoom, ppem, bold, italic, name, alt, metric }`. */
export function readFontDesc(data) {
  const d = dvOf(data);
  let at = 0;
  const f64 = () => { const v = d.getFloat64(at, true); at += 8; return v; };
  const u32 = () => { const v = d.getUint32(at, true); at += 4; return v; };
  const str = () => { const n = u32(); if (n === 0xffffffff) return null; const s = dec.decode(data.subarray(at, at + n)); at += n; return s; };
  const sizePt = f64(), zoom = f64(), ppem = d.getInt32(at, true); at += 4;
  const bold = data[at++] !== 0, italic = data[at++] !== 0;
  const name = str(), alt = str(), metric = str();
  return { sizePt, zoom, ppem, bold, italic, name, alt, metric };
}

/** The needs of a measurement table (`uo_sheet_needs` layout): `{ texts: [{ font, text }], boxes: [font] }`. */
export function decodeNeeds(data) {
  const d = dvOf(data);
  let at = 0;
  const texts = [];
  const nt = d.getUint32(at, true); at += 4;
  for (let i = 0; i < nt; i++) {
    const font = d.getUint32(at, true); at += 4;
    const n = d.getUint32(at, true); at += 4;
    const units = new Uint16Array(n);
    for (let k = 0; k < n; k++) { units[k] = d.getUint16(at, true); at += 2; }
    texts.push({ font, text: String.fromCharCode(...units) });
  }
  const boxes = [];
  const nb = d.getUint32(at, true); at += 4;
  for (let i = 0; i < nb; i++) { boxes.push(d.getUint32(at, true)); at += 4; }
  return { texts, boxes };
}

/** The answers to `needs` (`uo_sheet_provide` layout) measured by `m` (`advance(font, cp)`, `width(font, text)`, `box(font)`);
 * `fontOf(id)` reads a font of the table. */
export function encodeAnswers({ texts, boxes }, fontOf, m) {
  const parts = [];
  for (const t of texts) {
    const f = fontOf(t.font);
    const cps = [...t.text];
    if (cps.length === 1 && t.text.length === cps[0].length && (cps[0].codePointAt(0) ?? 0) < 0x110000) {
      const b = new Uint8Array(13); const d = dvOf(b);
      b[0] = 0; d.setUint32(1, t.font, true); d.setUint32(5, cps[0].codePointAt(0), true); d.setInt32(9, m.advance(f, cps[0].codePointAt(0)), true);
      parts.push(b);
    } else {
      const n = t.text.length;
      const b = new Uint8Array(1 + 4 + 4 + n * 2 + 4); const d = dvOf(b);
      b[0] = 1; d.setUint32(1, t.font, true); d.setUint32(5, n, true);
      for (let k = 0; k < n; k++) d.setUint16(9 + k * 2, t.text.charCodeAt(k), true);
      d.setInt32(9 + n * 2, m.width(f, t.text), true);
      parts.push(b);
    }
  }
  for (const id of boxes) {
    const b = new Uint8Array(21); const d = dvOf(b);
    const [a, de] = m.box(fontOf(id)) ?? [NaN, NaN];
    b[0] = 2; d.setUint32(1, id, true); d.setFloat64(5, a, true); d.setFloat64(13, de, true);
    parts.push(b);
  }
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

/** The drawings' requests (`uo_sheet_dml_needs` layout; the request objects of `slides.mjs`). */
export function decodeDmlNeeds(data) {
  const d = dvOf(data);
  let at = 0;
  const u8 = () => data[at++];
  const u32 = () => { const v = d.getUint32(at, true); at += 4; return v; };
  const f64 = () => { const v = d.getFloat64(at, true); at += 8; return v; };
  const str = () => { const n = u32(); const s = dec.decode(data.subarray(at, at + n)); at += n; return s; };
  const face = () => ({ family: str(), bold: u8() !== 0, italic: u8() !== 0 });
  const key = () => { const f = face(); return { face: f, sizePx: f64(), kerning: KERNING[u8()] ?? 'current', letterSpacingPx: f64(), text: str() }; };
  const n = u32();
  const out = [];
  for (let i = 0; i < n; i++) {
    const tag = u8();
    if (tag === 1) out.push({ kind: 'charAt1000', face: face(), ch: String.fromCodePoint(u32()) });
    else if (tag === 2) out.push({ kind: 'kernAt1000', face: face(), text: str() });
    else if (tag === 3) out.push({ kind: 'width', ...key() });
    else if (tag === 4) out.push({ kind: 'metrics', ...key() });
    else if (tag === 5) out.push({ kind: 'fontAvailable', family: str() });
    else if (tag === 6) out.push({ kind: 'imageSize', media: u32(), part: str() });
    else if (tag === 7) out.push({ kind: 'metaText', font: str(), text: str() });
    else if (tag === 9) out.push({ kind: 'symbolFace', family: str() });
    else if (tag === 8) { const k = str(); const len = u32(); out.push({ kind: 'metaDecode', key: k, data: data.slice(at, at + len) }); at += len; }
    else throw new SheetError(5, 'dml needs', `tag ${tag}`);
  }
  return out;
}

/** The column and row edges (`uo_sheet_edges` layout): `{ xs, ys }` as `Float64Array`s (an axis not asked: null). */
export function decodeEdges(data) {
  const d = dvOf(data);
  const nx = d.getUint32(0, true);
  const xs = new Float64Array(nx);
  for (let i = 0; i < nx; i++) xs[i] = d.getFloat64(4 + i * 8, true);
  const at = 4 + nx * 8;
  const ny = d.getUint32(at, true);
  const ys = new Float64Array(ny);
  for (let i = 0; i < ny; i++) ys[i] = d.getFloat64(at + 4 + i * 8, true);
  return { xs: nx ? xs : null, ys: ny ? ys : null };
}

/** A camera render (`uo_sheet_region` layout): `{ w, h, bytes }` (the message of the list stream). */
export function decodeRegion(data) {
  const d = dvOf(data);
  return { w: d.getFloat64(0, true), h: d.getFloat64(8, true), bytes: data.subarray(16) };
}

export function bindSheet(w) {
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_sheet_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const dv = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);
  const arg = (bytes) => (bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length]);
  const MAX_ROUNDS = 16;

  const readFont = readFontDesc;

  class Book {
    #ptr;
    constructor(ptr) { this.#ptr = ptr; registry.register(this, ptr, this); }
    get freed() { return this.#ptr === 0; }
    free() { if (this.#ptr) { registry.unregister(this); w.uo_sheet_free(this.#ptr); this.#ptr = 0; } }
    #live() { if (!this.#ptr) throw new SheetError(11, 'sheet handle'); return this.#ptr; }

    /** The sheets: `{ name, kind: 'sheet'|'chart'|'none', state, active }`. */
    sheets() {
      const b = take(w.uo_sheet_sheets(this.#live()));
      if (b.status !== 0) throw new SheetError(b.status, 'sheets');
      const d = dv(b.data);
      let at = 0;
      const n = d.getUint32(at, true); at += 4;
      const out = [];
      for (let i = 0; i < n; i++) {
        const kind = b.data[at++], state = b.data[at++], active = b.data[at++] !== 0;
        const len = d.getUint32(at, true); at += 4;
        out.push({ name: dec.decode(b.data.subarray(at, at + len)), kind: ['sheet', 'chart', 'none'][kind] ?? 'none', state, active });
        at += len;
      }
      return out;
    }

    /** What the shell must measure now (after a status 12): `{ texts: [{ font, text }], boxes: [font] }`. */
    #needs() {
      const b = take(w.uo_sheet_needs(this.#live()));
      const d = dv(b.data);
      let at = 0;
      const texts = [];
      const nt = d.getUint32(at, true); at += 4;
      for (let i = 0; i < nt; i++) {
        const font = d.getUint32(at, true); at += 4;
        const n = d.getUint32(at, true); at += 4;
        const units = new Uint16Array(n);
        for (let k = 0; k < n; k++) { units[k] = d.getUint16(at, true); at += 2; }
        texts.push({ font, text: String.fromCharCode(...units) });
      }
      const boxes = [];
      const nb = d.getUint32(at, true); at += 4;
      for (let i = 0; i < nb; i++) { boxes.push(d.getUint32(at, true)); at += 4; }
      return { texts, boxes };
    }

    font(id) {
      const b = take(w.uo_sheet_font(this.#live(), id));
      if (b.status !== 0) throw new SheetError(b.status, 'font');
      return readFont(b.data);
    }

    /** Answers the pending measurements with `m` (`advance(font, cp)`, `width(font, text)`, `box(font) -> [asc, desc]`). */
    #answer(m) {
      const { texts, boxes } = this.#needs();
      const parts = [];
      const fonts = new Map();
      const fontOf = (id) => { let f = fonts.get(id); if (!f) { f = this.font(id); fonts.set(id, f); } return f; };
      for (const t of texts) {
        const f = fontOf(t.font);
        const cps = [...t.text];
        if (cps.length === 1 && t.text.length === cps[0].length && (cps[0].codePointAt(0) ?? 0) < 0x110000 && !t.complex) {
          const b = new Uint8Array(13); const d = dv(b);
          b[0] = 0; d.setUint32(1, t.font, true); d.setUint32(5, cps[0].codePointAt(0), true); d.setInt32(9, m.advance(f, cps[0].codePointAt(0)), true);
          parts.push(b);
        } else {
          const n = t.text.length;
          const b = new Uint8Array(1 + 4 + 4 + n * 2 + 4); const d = dv(b);
          b[0] = 1; d.setUint32(1, t.font, true); d.setUint32(5, n, true);
          for (let k = 0; k < n; k++) d.setUint16(9 + k * 2, t.text.charCodeAt(k), true);
          d.setInt32(9 + n * 2, m.width(f, t.text), true);
          parts.push(b);
        }
      }
      for (const id of boxes) {
        const b = new Uint8Array(21); const d = dv(b);
        const [a, de] = m.box(fontOf(id)) ?? [NaN, NaN];
        b[0] = 2; d.setUint32(1, id, true); d.setFloat64(5, a, true); d.setFloat64(13, de, true);
        parts.push(b);
      }
      const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
      let o = 0;
      for (const p of parts) { all.set(p, o); o += p.length; }
      const [p, n] = arg(all);
      const st = w.uo_sheet_provide(this.#live(), p, n);
      if (st !== 0) throw new SheetError(st, 'provide');
    }

    /** The drawings' measurement requests of the last status-12 frame (C4b; the request objects of `slides.mjs`). */
    dmlNeeds() { return decodeDmlNeeds(take(w.uo_sheet_dml_needs(this.#live())).data); }

    /** The answers to `dmlNeeds()` (numbers, in order). */
    dmlAnswer(nums) {
      const f = Float64Array.from(nums);
      const [p, n] = arg(new Uint8Array(f.buffer));
      const st = w.uo_sheet_dml_answer(this.#live(), p, n);
      if (st !== 0) throw new SheetError(st, 'dml answer');
    }

    /** A picture finished decoding: its natural size (0, 0 = it failed). */
    setImageSize(media, wpx, hpx) { w.uo_sheet_set_image_size(this.#live(), media, wpx, hpx); }
    /** A picture of the list (`tables.media[index]`): `{ part, bytes }` or null. */
    media(index) {
      const b = take(w.uo_sheet_media(this.#live(), index));
      if (b.status !== 0) return null;
      const n = dv(b.data).getUint32(0, true);
      return { part: dec.decode(b.data.subarray(4, 4 + n)), bytes: b.data.slice(4 + n) };
    }
    /** Whether bitmap `handle` is a metafile/PICT/TIFF recipe (replayed by the painter) rather than RGBA. */
    isRecipe(handle) { return w.uo_sheet_is_recipe(this.#live(), handle) === 1; }
    /** The rules of the drawings and charts: `true` = the frozen TS behaviour (parity harnesses), else the Office-measured ones. */
    setTsRules(on) { w.uo_sheet_set_rules(this.#live(), on ? 1 : 0); }
    /** The font names of the styles (what the cell fonts ask), C4b. */
    fontNames() { const b = take(w.uo_sheet_font_names(this.#live())); return b.status === 0 && b.data.length ? dec.decode(b.data).split('\n') : []; }
    /** The metric family of each name (`[[name, metric]]`): a family the browser lacks is measured as Arial (the TS `cellFont`). */
    setMetrics(pairs) {
      const [p, n] = arg(enc.encode(pairs.map(([a, b]) => `${a}\t${b}`).join('\n')));
      const st = w.uo_sheet_set_metrics(this.#live(), p, n);
      if (st !== 0) throw new SheetError(st, 'metrics');
    }
    /** 1 when the open-recalc of the calc module failed (the file's values are shown). */
    recalcStatus() { return w.uo_sheet_recalc_status(this.#live()); }

    /** Makes sheet `index` the active one. */
    activate(index, m) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const st = w.uo_sheet_activate(this.#live(), index);
        if (st === 0) return;
        if (st !== 12) throw new SheetError(st, 'activate');
        this.#answer(m);
      }
      throw new SheetError(12, 'activate', 'does not settle');
    }

    setAccent(css) { const [p, n] = arg(enc.encode(css)); w.uo_sheet_set_accent(this.#live(), p, n); }
    setSpill(c1, r1, c2, r2) { w.uo_sheet_set_spill(this.#live(), c1, r1, c2, r2); }

    /** One frame: the bytes of a message of the list stream; `answer(requests)` answers the drawings (null: not now, throws). */
    viewport(q, m, answer) {
      const sel = Uint32Array.from(q.selection ?? [1, 1, 1, 1, 1, 1]);
      const sp = put(new Uint8Array(sel.buffer));
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_viewport(this.#live(), q.sheet, q.width, q.height, q.dpr ?? 1, q.scrollX ?? 0, q.scrollY ?? 0, q.zoom ?? 1, sp, q.capture ? 1 : 0, q.editing?.[0] ?? 0, q.editing?.[1] ?? 0));
        if (b.status === 0) return b.data;
        if (b.status !== 12) throw new SheetError(b.status, 'viewport');
        this.#answer(m);
        const reqs = this.dmlNeeds();
        if (reqs.length) {
          const nums = answer ? answer(reqs) : null;
          if (!nums) throw new SheetError(12, 'viewport', 'drawing measurements not answered');
          this.dmlAnswer(nums);
        }
      }
      throw new SheetError(12, 'viewport', 'does not settle');
    }

    /** The RGBA bytes of a bitmap handle of the stream. */
    bitmap(handle) { const b = take(w.uo_sheet_bitmap(this.#live(), handle)); return b.status === 0 ? b.data : null; }
    /** The facts of workbook sheet `sheet` (S1: merges, comments, links, list validations, panes, grid lines, the names and the Normal
     * font) as the module's JSON; null when there is no such sheet. */
    info(sheet) { const b = take(w.uo_sheet_info(this.#live(), sheet)); return b.status === 0 ? JSON.parse(dec.decode(b.data)) : null; }
    /** The column and row edges of the active sheet at `zoom` (`{ xs, ys }`; `which` 1 = columns, 2 = rows, 0 = both), the extents
     * grown to `minCols` × `minRows`; null without an active sheet. */
    edges(zoom, minCols = 0, minRows = 0, which = 0) {
      const b = take(w.uo_sheet_edges(this.#live(), zoom, minCols >>> 0, minRows >>> 0, which >>> 0));
      return b.status === 0 ? decodeEdges(b.data) : null;
    }
    /** `renderRegionToCanvas`: `{ w, h, bytes }` of columns 1..nCols × rows 1..nRows of the active sheet `sheet` at zoom 1. */
    region(sheet, nCols, nRows, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_region(this.#live(), sheet, nCols >>> 0, nRows >>> 0));
        if (b.status === 0) return decodeRegion(b.data);
        if (b.status !== 12) throw new SheetError(b.status, 'region');
        this.#answer(m);
        const reqs = this.dmlNeeds();
        if (reqs.length) {
          const nums = answer ? answer(reqs) : null;
          if (!nums) throw new SheetError(12, 'region', 'drawing measurements not answered');
          this.dmlAnswer(nums);
        }
      }
      throw new SheetError(12, 'region', 'does not settle');
    }
    /** `{ width, height }` of the active sheet at zoom 1 (px). */
    extent() { const b = take(w.uo_sheet_extent(this.#live())); if (b.status !== 0) return null; const d = dv(b.data); return { width: d.getFloat64(0, true), height: d.getFloat64(8, true) }; }
    /** The hyperlink target of a cell (http, https, mailto, tel; `#ref` inside the workbook) or null. */
    linkAt(sheet, col, row) { const b = take(w.uo_sheet_link_at(this.#live(), sheet, col, row)); return b.status === 0 ? dec.decode(b.data) : null; }
    /** `{ mode: 'none' | 'partial' | 'full', calc }` of the open-recalc (loads every sheet): `calc` = the recalculation can change
     * what the file shows (a formula exists), so a module with the calc must open the workbook before its first frame (SH3). */
    #plan() {
      const b = take(w.uo_sheet_recalc_plan(this.#live()));
      if (b.status !== 0) throw new SheetError(b.status, 'recalc plan');
      return { mode: ['none', 'partial', 'full'][b.data[0]] ?? 'none', calc: b.data[1] === 1 };
    }
    /** The open-recalc plan: 'none' | 'partial' | 'full'. */
    recalcPlan() { return this.#plan().mode; }
    /** Whether the workbook needs the calc before its first frame (the plan is not `none` and a formula exists). */
    needsCalc() { return this.#plan().calc; }
    /** Whether sheet `index` shows its final values without the calc, reading only that sheet (false: `needsCalc` decides). */
    sheetFinal(index) {
      const b = take(w.uo_sheet_sheet_final(this.#live(), index));
      if (b.status !== 0) throw new SheetError(b.status, 'sheet final');
      return b.data[0] === 1;
    }
  }

  return {
    /** Whether this module holds the calc (`uo-sheet-calc.wasm`): the open applies the open-recalc of the file. */
    hasCalc: () => (w.uo_sheet_has_calc ? w.uo_sheet_has_calc() === 1 : false),
    open(bytes, clock = { year: 2025, month: 1, day: 15, seconds: 43200 }) {
      const [p, n] = arg(bytes);
      const ptr = w.uo_sheet_open(p, n, clock.year, clock.month, clock.day, clock.seconds);
      if (ptr === 0) { const e = take(w.uo_sheet_error()); throw new SheetError(e.status, 'open', dec.decode(e.data)); }
      return new Book(ptr);
    },
    liveBytes: () => (w.uo_sheet_live_bytes ? Number(w.uo_sheet_live_bytes()) : 0),
    /** `formatNumeric(value, code)`: the sheet formatter (pt-BR display, the 1900 date system), as the package's `formatNumeric`. */
    formatNumeric(value, code) {
      const bytes = enc.encode(code ?? 'General');
      const [p, n] = arg(bytes);
      const b = take(w.uo_sheet_format_numeric(Number(value), p, n));
      if (b.status !== 0) throw new SheetError(b.status, 'formatNumeric');
      return dec.decode(b.data);
    },
  };
}

/**
 * The heap reserved before a `.xls` conversion (bytes): `XLS_RESERVE_MIN + XLS_RESERVE_PER_BYTE * input`, times `scale` (the
 * pattern of `pptReserveBytes`, iOS 15.4's trap on `memory.grow` inside a call). Measured over the committed `.xls` and the 9.4 MiB
 * benchmark workbook (fresh instance; record uo-xlsx.md "SH3/SH6 — as built"): the input, its stream, the cell arena, the sheet XML
 * as it grows, the parts and the stored zip — the heap reached 12.6 times the input on the benchmark workbook (124.6 MB for 9.9 MB),
 * under 1 MiB over the minimum on the small ones.
 */
export const XLS_RESERVE_MIN = 8 << 20;
export const XLS_RESERVE_PER_BYTE = 14;
/** the cap of one reservation (a larger workbook grows the rest during the call) */
export const XLS_RESERVE_MAX = 512 << 20;
export const xlsReserveBytes = (len, scale = 1) => Math.min(XLS_RESERVE_MAX, Math.ceil(scale * (XLS_RESERVE_MIN + XLS_RESERVE_PER_BYTE * len)));

/** The signature of a Compound File (`D0 CF 11 E0 A1 B1 1A E1`): a `.xls` (or another legacy Office file). */
export function isCompoundFile(bytes) {
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  return bytes.length >= 8 && sig.every((b, i) => bytes[i] === b);
}

/**
 * The `.xls` converter module (`uo-xls.wasm`, feature `sheet-xls`; decision SH6): `convert(xlsBytes)` -> the `.xlsx` bytes (the
 * parts of the C2 converter, stored). Throws `SheetError` (3 not a workbook, 4 password-protected, 7 a bound). The heap is
 * reserved first (`xlsReserveBytes`); `lastGrew()` says whether the conversion still grew memory.
 */
export function bindSheetXls(w) {
  const r = bindRender(w);
  const { Buf, put } = r;
  let grew = false;
  const reserve = (n) => {
    try { w.uo_free_bytes(w.uo_alloc_bytes(n), n); } catch { /* no reserve */ }
  };
  return {
    convert(bytes, opts) {
      reserve(xlsReserveBytes(bytes.length, opts?.reserveScale ?? 1));
      const p = bytes.length === 0 ? 0 : put(bytes);
      const before = w.memory.buffer.byteLength;
      const ptr = w.uo_xls_convert(p, bytes.length);
      grew = w.memory.buffer.byteLength !== before;
      const { status, data } = new Buf(ptr).take();
      if (status !== 0) throw new SheetError(status, 'xls convert', dec.decode(data));
      return data;
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => (w.uo_xls_live_bytes ? Number(w.uo_xls_live_bytes()) : null),
  };
}
