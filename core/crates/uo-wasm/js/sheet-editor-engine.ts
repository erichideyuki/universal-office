// The JS side of `<universal-sheet engine="rust">` EDITING (frontier C5b; record core/docs/modules/uo-xlsx.md "C5b — as built"):
// the loader of `uo-sheet-editor.wasm` (the viewer exports + `sheet-edit`, once per page), the editing session handle
// (`SheetEditBook`: commands, state, save) and the painter of its viewport (the same Slides list stream as the viewer's
// `SheetBook`). Typed for the component by the ambient `sheet/packages/sheet/src/sheet-engine.d.ts`
// (alias `@universal-office/sheet-editor-engine`). Erasable TypeScript only.
import { bindSheetEditor, SheetEditError } from './sheet-editor.mjs';
import { instantiateSheetWasm, rememberFormatter, sheetMeasurer, SheetFrames } from './sheet-engine.ts';
import type { SheetFacts, SheetViewportQuery } from './sheet-engine.ts';

export { SheetEditError };

type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

export interface LoadSheetEditorOptions {
  wasm?: Bytes;
  /**
   * The behaviour rules of the sessions opened afterwards: `'excel'` (the default: Excel as measured) or `'ts-strict'` (the frozen
   * TS's, only for the TS × Rust harness `tests/sheet_edit_element.mjs`). Each load call with the option replaces it.
   */
  rules?: 'excel' | 'ts-strict';
}

/** What the host (the component) gives the painter and the measurement loop (the viewer's `SheetHost`). */
export type { SheetHost } from './sheet-engine.ts';
import type { SheetHost } from './sheet-engine.ts';

/** The state of the session after a command (what the shell shows). */
export interface SheetEditState {
  sheet: number; col: number; row: number; range: [number, number, number, number];
  sheets: string[]; canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null;
  dirty: boolean; frozen: [number, number]; gridlines: boolean; clip: boolean;
  bar: { formula: string; edit: string; ghost: boolean };
  editing: { col: number; row: number; text: string } | null;
  /** the row fit waits for the shell's measurements (`settleFit`) */
  fit: boolean;
}

type Ue = ReturnType<typeof bindSheetEditor>;
let current: Ue | null = null;
let loading: Promise<Ue> | null = null;
let rules: 'excel' | 'ts-strict' = 'excel';

/** Loads (once per page) the editor module. */
export function loadSheetEditorModule(opts: LoadSheetEditorOptions): Promise<SheetEditorModule> {
  if (opts.rules) rules = opts.rules;
  if (current) return Promise.resolve(new SheetEditorModule(current));
  loading ??= (async () => {
    if (opts.wasm === undefined) throw new Error('loadSheetEditorModule: no wasm source');
    // the same instance as the calc viewer's when both come from one URL (SH3: the editor module is the component's calc module)
    const instance = await instantiateSheetWasm(opts.wasm);
    current = bindSheetEditor(instance.exports);
    rememberFormatter(instance.exports);
    return current;
  })().catch((e) => { loading = null; throw e; });
  return loading.then((u) => new SheetEditorModule(u));
}

/** The editor module when it is already instantiated, else null. */
export function currentSheetEditorModule(): SheetEditorModule | null { return current ? new SheetEditorModule(current) : null; }

export class SheetEditorModule {
  #ue: Ue;
  constructor(ue: Ue) { this.#ue = ue; }
  /** Opens a workbook for editing (`locale` = the `formula-locale`; empty bytes = the blank workbook). */
  open(bytes: Uint8Array, opts: { locale?: string; seed?: number; nowSerial?: number } = {}): SheetEditBook {
    return new SheetEditBook(this.#ue.open(bytes, { ...opts, rules }));
  }
}

type Ed = ReturnType<Ue['open']>;

/** One workbook in the editor module: commands, state, save, the painter of its frames (`SheetFrames`, as the viewer's) and the reads
 * of the element without its TS model (S1/S2, record uo-xlsx.md "Sheet without the TS mirror (as built)"). */
export class SheetEditBook {
  #e: Ed;
  #frames: SheetFrames;
  constructor(e: Ed) {
    this.#e = e;
    this.#frames = new SheetFrames({
      get freed() { return e.freed; },
      viewport: (q, m, answer) => e.viewport(q, m, answer),
      region: (sheet, nCols, nRows, m, answer) => e.region(sheet, nCols, nRows, m, answer),
      media: (i) => e.media(i),
      setImageSize: (i, w, h) => e.setImageSize(i, w, h),
      isRecipe: (h) => e.isRecipe(h),
      bitmap: (h) => e.bitmap(h),
      fontNames: () => e.fontNames(),
      setMetrics: (pairs) => e.setMetrics(pairs),
    });
  }
  get freed(): boolean { return this.#e.freed; }
  free(): void { this.#e.free(); }

  /** One command (`op` + arguments); `{ result, state }`; a refusal throws `SheetEditError` (status 0, `state` attached). */
  cmd(op: string, ...args: (string | number | boolean | undefined)[]): { result: unknown; state: SheetEditState } {
    return this.#e.cmd(op, ...args.map((a) => (typeof a === 'boolean' ? (a ? '1' : '0') : a))) as { result: unknown; state: SheetEditState };
  }

  /** A command whose answer may need the session's measurements (`displays`): answered with the host's canvas and asked again. */
  query(host: SheetHost, op: string, ...args: (string | number | undefined)[]): { result: unknown; state: SheetEditState } {
    return this.#e.query(sheetMeasurer(host), op, ...args) as { result: unknown; state: SheetEditState };
  }

  /** The row fit that waited for measurements (`state.fit`): measured with the host's canvas until it settles; the last state. */
  settleFit(host: SheetHost, state?: SheetEditState): SheetEditState {
    return this.#e.settleFit(sheetMeasurer(host), state) as SheetEditState;
  }

  /** The whole-text widths of the autofit of `cols` (`a,b,c`; empty = the selection), measured as the TS `autofitCol` does. */
  provideAutofit(cols: string, width: (font: { name: string; sizePt: number; bold: boolean; italic: boolean }, text: string) => number): number {
    return this.#e.provideAutofit(cols, width);
  }

  state(): SheetEditState { return this.#e.state() as SheetEditState; }
  save(): Uint8Array { return this.#e.save(); }
  /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
  replacedTextParts(): string[] { return this.#e.replacedTextParts(); }
  setAccent(css: string): void { this.#e.setAccent(css); }
  /** The drawings and charts with the frozen TS rules (`true`; the parity harnesses) or the Office-measured ones (default). */
  setTsRules(on: boolean): void { this.#e.setTsRules(on); }
  /** The font names of the workbook's styles. */
  fontNames(): string[] { return this.#e.fontNames(); }
  /** The facts of view `index` (merges, comments, links, list validations, panes, grid lines, the names, the Normal font). */
  info(index: number): SheetFacts | null {
    try { return this.cmd('info', index).result as SheetFacts; } catch { return null; }
  }

  /** The metric families are sent again at the next frame (fonts arrived: a family the browser lacked may be there now). */
  resetMetrics(): void { this.#frames.resetMetrics(); }

  /** The viewer's `activate`: the metric families once (the editor activates the sheet of each frame itself). */
  activate(_index: number, host: SheetHost): void { this.#frames.ensureMetrics(host); }

  extent(sheet: number, host: SheetHost): { width: number; height: number } | null {
    this.#frames.ensureMetrics(host);
    return this.#e.extent(sheet, sheetMeasurer(host), (reqs: never[]) => this.#frames.answers(reqs, host));
  }

  /** The column and row edges of view `sheet` at `zoom` (`which` 1 = columns, 2 = rows, 0 = both), the extents grown to `minCols` ×
   * `minRows` (the shell's `recalcGrid` from the painting viewer's grid). */
  edges(sheet: number, zoom: number, minCols: number, minRows: number, which: number, host: SheetHost): { xs: Float64Array | null; ys: Float64Array | null } | null {
    this.#frames.ensureMetrics(host);
    return this.#e.edges(sheet, zoom, minCols, minRows, which, sheetMeasurer(host), (reqs: never[]) => this.#frames.answers(reqs, host));
  }

  /** `renderRegionToCanvas` of view `sheet`. */
  region(canvas: HTMLCanvasElement | OffscreenCanvas, sheet: number, nCols: number, nRows: number, host: SheetHost): { w: number; h: number } {
    this.#frames.ensureMetrics(host);
    return this.#frames.region(canvas, sheet, nCols, nRows, host);
  }

  /** Resolves when the pictures asked so far are decoded. */
  settled(): Promise<void> { return this.#frames.settled(); }

  /** Paints one frame of view `q.sheet` on `ctx` (the session's sheet index). */
  paint(ctx: CanvasRenderingContext2D, q: SheetViewportQuery, host: SheetHost): void {
    this.#frames.ensureMetrics(host);
    this.#frames.paint(ctx, q, host);
  }
}
