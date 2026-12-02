// The JS side of the Sheet EDITOR exports of uo-wasm (src/sheet_edit.rs, features `sheet` + `sheet-edit` = `uo-sheet-editor.wasm`;
// record core/docs/modules/uo-xlsx.md "C5b — as built"): the editing session handle with explicit free() and a
// FinalizationRegistry, the command line protocol (JSON answers), the save and the viewport with the two-phase measurement loop
// (the same layouts as js/sheet.mjs). Plain ES module (Node and WebKit tests import it as is).
//
//   const ue = bindSheetEditor((await WebAssembly.instantiate(bytes, {})).instance.exports);
//   const ed = ue.open(xlsxBytes, { locale: 'pt-BR' });     // throws SheetEditError; empty bytes = a blank workbook
//   ed.cmd('select', 'B2'); const r = ed.cmd('enter', '=SOMA(A1:A3)');   // r = { result, state }
//   const bytes = ed.viewport({ sheet: 0, width, height, zoom: 1, selection: [...] }, measurer);
//   const xlsx = ed.save(); ed.free();

import { bindRender } from './render.mjs';
import { decodeDmlNeeds, decodeEdges, decodeNeeds, decodeRegion, encodeAnswers, readFontDesc } from './sheet.mjs';

export const STATUS = { 0: 'ok', 3: 'the workbook could not be read', 5: 'invalid argument', 6: 'no such sheet', 10: 'the list did not encode', 11: 'null handle', 12: 'measurements needed', 13: 'the save failed' };

/** An error of an editor export, or a command the session refused (`status` 0 then, `detail` its message). */
export class SheetEditError extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${status === 0 ? 'refused' : STATUS[status] ?? status}${detail ? ` (${detail})` : ''}`);
    this.status = status;
    this.detail = detail ?? '';
  }
}

/** Whether a module instance has the editor exports (`uo-sheet-editor.wasm`, not the viewer's `uo-sheet.wasm`). */
export function hasSheetEditorExports(w) { return typeof w.uo_sheet_edit_open === 'function'; }

const dec = new TextDecoder();
const enc = new TextEncoder();

export function bindSheetEditor(w) {
  if (!hasSheetEditorExports(w)) throw new SheetEditError(5, 'bindSheetEditor', 'the module has no editor exports (uo-sheet-editor.wasm)');
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_sheet_edit_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const dv = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);
  const arg = (bytes) => (bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length]);
  const MAX_ROUNDS = 8;

  const readFont = readFontDesc;

  class SheetEditor {
    #ptr;
    constructor(ptr) { this.#ptr = ptr; registry.register(this, ptr, this); }
    get freed() { return this.#ptr === 0; }
    free() { if (this.#ptr) { registry.unregister(this); w.uo_sheet_edit_free(this.#ptr); this.#ptr = 0; } }
    #live() { if (!this.#ptr) throw new SheetEditError(11, 'sheet editor handle'); return this.#ptr; }

    /** One command: `op` and its arguments (strings; numbers are written as text). Returns `{ result, state }`; a refusal throws. */
    cmd(op, ...args) {
      // the arguments are tab-separated: a backslash and a tab inside one are escaped (`\\`, `\t`)
      const esc = (a) => (a === undefined || a === null ? '' : String(a).replace(/\\/g, '\\\\').replace(/\t/g, '\\t'));
      const line = [op, ...args.map(esc)].join('\t');
      const [p, n] = arg(enc.encode(line));
      const b = take(w.uo_sheet_edit_cmd(this.#live(), p, n));
      if (b.status !== 0) throw new SheetEditError(b.status, op);
      const j = JSON.parse(dec.decode(b.data));
      if (!j.ok) { const e = new SheetEditError(0, op, j.error); e.state = j.state; throw e; }
      return { result: j.result, state: j.state };
    }

    /** The state of the session (selection, sheets, undo/redo, dirty, panes, grid lines, the formula bar, the editor, `fit`: the row
     * fit waits for measurements). */
    state() { return this.cmd('state').state; }

    /**
     * A command whose answer may need the session's measurements (`{"$need":1}`: `displays`): the table is answered with `m` (the
     * fit protocol) and the command asked again.
     */
    query(m, op, ...args) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const r = this.cmd(op, ...args);
        const x = r.result;
        if (!(x && typeof x === 'object' && !Array.isArray(x) && x.$need)) return r;
        this.#fitAnswer(m);
      }
      throw new SheetEditError(12, op, 'does not settle');
    }

    /** Answers the session's measurement table (the row fit of wrapped text, `debugCellDisplays`) with `m`. */
    #fitAnswer(m) {
      const needs = decodeNeeds(take(w.uo_sheet_edit_fit_needs(this.#live())).data);
      if (!needs.texts.length && !needs.boxes.length) return false;
      const fonts = new Map();
      const fontOf = (id) => {
        let f = fonts.get(id);
        if (!f) {
          const b = take(w.uo_sheet_edit_fit_font(this.#live(), id));
          if (b.status !== 0) throw new SheetEditError(b.status, 'fit font');
          f = readFontDesc(b.data);
          fonts.set(id, f);
        }
        return f;
      };
      const [p, n] = arg(encodeAnswers(needs, fontOf, m));
      const st = w.uo_sheet_edit_fit_provide(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, 'fit provide');
      return true;
    }

    /**
     * The row fit that waited for measurements (`state.fit`): answers the session's table with `m` and fits again, until it settles
     * (S2: the measurer of the editor module). Returns the last state.
     */
    settleFit(m, state) {
      let st = state ?? this.state();
      for (let i = 0; i < MAX_ROUNDS && st.fit; i++) {
        this.#fitAnswer(m);
        st = this.cmd('refit').state;
      }
      return st;
    }

    /** The whole-text widths the autofit of `cols` (comma-separated; empty = the selection) needs: measured by `width(font, text)`
     * and given to the session (S2). */
    provideAutofit(cols, width) {
      const needs = this.cmd('autofit_needs', cols ?? '').result;
      if (!needs.length) return 0;
      const args = [];
      for (const [key, name, size, bold, italic, text] of needs) args.push(key, text, String(width({ name, sizePt: size, bold, italic }, text)));
      this.cmd('text_widths', ...args);
      return needs.length;
    }

    /** The `.xlsx` bytes (the surgical save). */
    save() {
      const b = take(w.uo_sheet_edit_save(this.#live()));
      if (b.status !== 0) throw new SheetEditError(b.status, 'save', dec.decode(b.data));
      return b.data;
    }

    /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
    replacedTextParts() {
      // a module built before the export (gate SEC2 round 2) reports none
      if (typeof w.uo_sheet_edit_replaced_text !== 'function') return [];
      const b = take(w.uo_sheet_edit_replaced_text(this.#live()));
      return b.status === 0 ? dec.decode(b.data).split('\n').filter((l) => l) : [];
    }

    setAccent(css) { const [p, n] = arg(enc.encode(css)); w.uo_sheet_edit_set_accent(this.#live(), p, n); }

    font(id) {
      const b = take(w.uo_sheet_edit_font(this.#live(), id));
      if (b.status !== 0) throw new SheetEditError(b.status, 'font');
      return readFont(b.data);
    }

    /** Answers the viewer's cell measurements (after a status 12) with `m`, then the drawings' requests with `answer`. */
    #answer(m, answer) {
      const needs = decodeNeeds(take(w.uo_sheet_edit_needs(this.#live())).data);
      const fonts = new Map();
      const fontOf = (id) => { let f = fonts.get(id); if (!f) { f = this.font(id); fonts.set(id, f); } return f; };
      const [p, n] = arg(encodeAnswers(needs, fontOf, m));
      const st = w.uo_sheet_edit_provide(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, 'provide');
      const reqs = this.dmlNeeds();
      if (reqs.length) {
        const nums = answer ? answer(reqs) : null;
        if (!nums) throw new SheetEditError(12, 'viewport', 'drawing measurements not answered');
        this.dmlAnswer(nums);
      }
    }

    /** One frame of view `q.sheet` (the session's sheet index): a message of the Slides list stream; `answer(requests)` answers the
     * drawings' measurements (the viewer's protocol). */
    viewport(q, m, answer) {
      const s = q.selection ?? [1, 1, 1, 1, 1, 1];
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_viewport(this.#live(), q.sheet, q.width, q.height, q.dpr ?? 1, q.scrollX ?? 0, q.scrollY ?? 0, q.zoom ?? 1, s[0], s[1], s[2], s[3], s[4], s[5], q.capture ? 1 : 0, q.editing?.[0] ?? 0, q.editing?.[1] ?? 0));
        if (b.status === 0) return b.data;
        if (b.status !== 12) throw new SheetEditError(b.status, 'viewport');
        this.#answer(m, answer);
      }
      throw new SheetEditError(12, 'viewport', 'does not settle');
    }

    /** `{ width, height }` of view `sheet` at zoom 1 (px). */
    extent(sheet, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_extent(this.#live(), sheet));
        if (b.status === 0) { const d = dv(b.data); return { width: d.getFloat64(0, true), height: d.getFloat64(8, true) }; }
        if (b.status !== 12 || !m) return null;
        this.#answer(m, answer);
      }
      return null;
    }

    /** The column and row edges of view `sheet` at `zoom` (`{ xs, ys }`; `which` 1 = columns, 2 = rows, 0 = both), the extents grown to
     * `minCols` × `minRows`; null when there is no such view. */
    edges(sheet, zoom, minCols, minRows, which, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_edges(this.#live(), sheet, zoom, minCols >>> 0, minRows >>> 0, which >>> 0));
        if (b.status === 0) return decodeEdges(b.data);
        if (b.status !== 12 || !m) return null;
        this.#answer(m, answer);
      }
      return null;
    }

    /** `renderRegionToCanvas`: `{ w, h, bytes }` of columns 1..nCols × rows 1..nRows of view `sheet` at zoom 1. */
    region(sheet, nCols, nRows, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_region(this.#live(), sheet, nCols >>> 0, nRows >>> 0));
        if (b.status === 0) return decodeRegion(b.data);
        if (b.status !== 12) throw new SheetEditError(b.status, 'region');
        this.#answer(m, answer);
      }
      throw new SheetEditError(12, 'region', 'does not settle');
    }

    /** The drawings' measurement requests of the last status-12 frame. */
    dmlNeeds() { return decodeDmlNeeds(take(w.uo_sheet_edit_dml_needs(this.#live())).data); }
    /** The answers to `dmlNeeds()` (numbers, in order). */
    dmlAnswer(nums) {
      const f = Float64Array.from(nums);
      const [p, n] = arg(new Uint8Array(f.buffer));
      const st = w.uo_sheet_edit_dml_answer(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, 'dml answer');
    }
    /** A picture finished decoding: its natural size (0, 0 = it failed). */
    setImageSize(media, wpx, hpx) { w.uo_sheet_edit_set_image_size(this.#live(), media, wpx, hpx); }
    /** A picture of the list (`tables.media[index]`): `{ part, bytes }` or null. */
    media(index) {
      const b = take(w.uo_sheet_edit_media(this.#live(), index));
      if (b.status !== 0) return null;
      const k = dv(b.data).getUint32(0, true);
      return { part: dec.decode(b.data.subarray(4, 4 + k)), bytes: b.data.slice(4 + k) };
    }
    /** Whether bitmap `handle` is a metafile/PICT/TIFF recipe rather than RGBA. */
    isRecipe(handle) { return w.uo_sheet_edit_is_recipe(this.#live(), handle) === 1; }
    /** The drawings' rules: `true` = the frozen TS behaviour (parity harnesses), else the Office-measured ones. */
    setTsRules(on) { w.uo_sheet_edit_set_rules(this.#live(), on ? 1 : 0); }
    /** The font names of the styles. */
    fontNames() { const b = take(w.uo_sheet_edit_font_names(this.#live())); return b.status === 0 && b.data.length ? dec.decode(b.data).split('\n') : []; }
    /** The metric family of each name (`[[name, metric]]`, as the viewer's). */
    setMetrics(pairs) {
      const [p, n] = arg(enc.encode(pairs.map(([a, b]) => `${a}\t${b}`).join('\n')));
      const st = w.uo_sheet_edit_set_metrics(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, 'metrics');
    }

    /** The RGBA bytes of a bitmap handle of the stream. */
    bitmap(handle) { const b = take(w.uo_sheet_edit_bitmap(this.#live(), handle)); return b.status === 0 ? b.data : null; }
  }

  /** A cap of the options as the module's u32: absent → 0 (the default), over 2^32 − 1 → 2^32 − 1. */
  const cap = (v) => (v == null ? 0 : Math.min(Math.max(Math.floor(Number(v)) || 0, 0), 0xffffffff)) >>> 0;

  return {
    /**
     * Opens `bytes` (empty = the blank workbook); `opts`: `locale` (the `formula-locale`), `clock`, `nowSerial`, `seed`, `rules`
     * (`'excel'`, the default, or `'ts-strict'`: the frozen TS's behaviour, for the TS × Rust harnesses only), `historyMaxSteps` and
     * `historyMaxBytes` (the undo history's caps; absent or 0: 100 steps, 64 MiB; at most 2^32 − 1 bytes).
     */
    open(bytes, opts = {}) {
      const c = opts.clock ?? { year: 2025, month: 1, day: 15, seconds: 43200 };
      const [p, n] = arg(bytes ?? new Uint8Array());
      const [lp, ln] = arg(enc.encode(opts.locale ?? 'pt-BR'));
      const ptr = w.uo_sheet_edit_open(p, n, lp, ln, c.year, c.month, c.day, c.seconds, opts.nowSerial ?? 45672.5, (opts.seed ?? 1) >>> 0, opts.rules === 'ts-strict' ? 1 : 0,
        cap(opts.historyMaxSteps), cap(opts.historyMaxBytes));
      if (ptr === 0) { const e = take(w.uo_sheet_edit_error()); throw new SheetEditError(e.status, 'open', dec.decode(e.data)); }
      return new SheetEditor(ptr);
    },
    liveBytes: () => (w.uo_sheet_edit_live_bytes ? Number(w.uo_sheet_edit_live_bytes()) : 0),
  };
}
