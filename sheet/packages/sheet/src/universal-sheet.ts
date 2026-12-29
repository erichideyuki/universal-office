import { FontResolver, PdfScriptFonts, variantOf } from '@universal-office/font-resolver';
import {
  ColorSchemeWatcher, PluginRegistry, forceColorScheme, onBrowserLangChange, pickLabels, reportRecovery, themeMode, uiLang,
  type BarContribution, type BarNoticeTone, type ColorScheme, type UiLang,
} from '@universal-office/ui';
import { pxToIndex, indexScreenPos, boundaryAt, MergeIndex, type MergeRect } from './grid-layout.js';
import type { NumberFormatKind } from './number-formats.js';
import type { UniversalSheetPlugin, UniversalSheetBarKit } from './plugins.js';
import { formulaTag, type FormulaTag } from './formula-tag.js';
import { FormulaAutocomplete } from './formula-autocomplete.js';
import { functionNames } from './function-names.js';
import { refToRowCol, rowColToRef } from './refs.js';
import type { SheetHost, LoadSheetOptions, SheetFacts } from '@universal-office/sheet-engine';
import type { SheetEditBook, SheetEditState, LoadSheetEditorOptions } from '@universal-office/sheet-editor-engine';
export { formatNumeric, loadFormatNumeric } from './format-numeric.js';

/**
 * <universal-sheet> — the .xlsx editor web component. The workbook lives in the Rust engine (`uo-sheet-editor.wasm`: the model,
 * the calculation, the editing session with its undo, the save, and the display list of the viewport); this element is the shell:
 * the canvas and the inline editor, the selection, the keyboard and the mouse, the scrollbars, the bars (chrome-*.ts) and the
 * measurements the engine asks of the browser (`measureText`, fonts, pictures). There is no TypeScript engine and no fallback:
 * without WebAssembly the element shows an error (record core/docs/modules/uo-xlsx.md "Sheet Rust-only (as built)").
 */

/** Texts of the interface (language: the element's `lang` or the browser's). */
const UI_TEXT = {
  en: {
    empty: 'No .xlsx loaded',
    noWasm: 'This browser cannot run WebAssembly, which the spreadsheet needs.',
    openFailed: 'The workbook could not be opened.',
    engineFailed: 'The spreadsheet engine stopped. Open the workbook again.',
    dvMessage: "This value doesn't match the data validation restrictions defined for this cell.",
    dvContinue: 'Continue?',
    retry: 'Retry',
    cancel: 'Cancel',
    yes: 'Yes',
    no: 'No',
    ok: 'OK',
  },
  pt: {
    empty: 'Nenhum .xlsx carregado',
    noWasm: 'Este navegador não executa WebAssembly, de que a planilha precisa.',
    openFailed: 'Não foi possível abrir a pasta de trabalho.',
    engineFailed: 'O motor da planilha parou. Abra a pasta de trabalho de novo.',
    dvMessage: 'Este valor não corresponde às restrições de validação de dados definidas para esta célula.',
    dvContinue: 'Deseja continuar?',
    retry: 'Repetir',
    cancel: 'Cancelar',
    yes: 'Sim',
    no: 'Não',
    ok: 'OK',
  },
  es: {
    empty: 'No se ha cargado ningún .xlsx',
    noWasm: 'Este navegador no puede ejecutar WebAssembly, que la hoja de cálculo necesita.',
    openFailed: 'No se pudo abrir el libro.',
    engineFailed: 'El motor de la hoja de cálculo se detuvo. Vuelve a abrir el libro.',
    dvMessage: 'Este valor no coincide con las restricciones de validación de datos definidas para esta celda.',
    dvContinue: '¿Desea continuar?',
    retry: 'Reintentar',
    cancel: 'Cancelar',
    yes: 'Sí',
    no: 'No',
    ok: 'Aceptar',
  },
};

/** What went wrong (`error`, the `us-error` event): no WebAssembly, the workbook did not open, the engine stopped, a command failed. */
export type SheetErrorCode = 'no-webassembly' | 'open' | 'engine' | 'command';

/**
 * Shadow-root CSS: the grid fills the element; with `topbar`/`bottombar` the bars (chrome.ts) come above and below it. An empty
 * bar disappears.
 */
const FRAME_CSS = `
.us-frame { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
.us-grid { position: relative; flex: 1 1 auto; width: 100%; min-height: 0; overflow: hidden; }
.us-topbar, .us-bottombar { flex: none; position: relative; z-index: 3; }
.us-topbar:empty, .us-bottombar:empty { display: none; }
.us-error { position: absolute; left: 0; top: 0; right: 0; padding: 16px 20px; z-index: 8; font: 14px 'Segoe UI', Arial, sans-serif;
  color: #8a1c1c; background: #fdecea; border-bottom: 1px solid #e0a3a3; }
.us-error[hidden] { display: none; }
`;

const HEADER_W = 46;
const HEADER_H = 22;
const DEFAULT_COL_W = 64;
const DEFAULT_ROW_H = 20;
const MAX_ROW_DEFAULT = 200;
const MAX_COL_DEFAULT = 52;
/** Default accent (Office green) when the theme does not define `--u-color-primary`. */
const DEFAULT_ACCENT = '#006d35';

/** Schemes a hyperlink opens by itself (Write's rule: the rest only through the host, on the cancelable `us-link-click`). */
const SAFE_LINK = /^(https?:|mailto:)/i;

/** A comment of a cell (the hover note). */
interface SheetComment { ref: string; text: string; author?: string }
/** A hyperlink of a cell: an external `target` or an in-workbook `location` ("Sheet!A1"). */
interface SheetLink { ref: string; target?: string; location?: string }

/** A sheet tab as the shell sees it: the facts of the engine the hit tests, the hover and the keyboard read. */
interface SheetView {
  /** top-left ref → merged range */
  merges: Map<string, string>;
  /** spatial index of the merges (lazy, see `mergeAt`) */
  mergeIndex?: MergeIndex;
  /** "col,row" → comment */
  commentAt: Map<string, SheetComment>;
  /** "col,row" → hyperlink (every cell of its range) */
  hyperlinkAt: Map<string, SheetLink>;
  /** ranges (1-based, inclusive) with a LIST validation: the dropdown of the selection */
  listValRanges: { c1: number; r1: number; c2: number; r2: number }[];
  showGridLines: boolean;
  frozenCols: number;
  frozenRows: number;
  /** the extents of the grid (the last edge index), from the engine's edges */
  maxCol: number;
  maxRow: number;
  /** a chart sheet (no grid) */
  chartsheet: boolean;
  /** right to left */
  rtl: boolean;
}

/**
 * The cell families the engine cannot find are measured and drawn as Arial, as Excel does (lab e31); without Arial the resolver
 * falls to Liberation Sans (same metrics).
 */
const SHEET_FALLBACKS = ['Arial'];
/** A shape's text with a missing family: the Office text engine (PowerPoint's) falls to Calibri. */
const SHAPE_FALLBACKS = ['Calibri', 'Aptos'];

/** The result of a cell write (`setCellValue`, `setActiveCellText`, the editor's commit). */
export type EditResult =
  | { readonly ok: true; readonly views: ReadonlySet<number>; readonly grew: boolean }
  | { readonly ok: false; readonly message: string };

/** The formula bar of a cell: the formula in the formula language, the text F2 edits, a spilled cell (the anchor's formula). */
interface BarText { readonly formula: string; readonly edit: string; readonly ghost: boolean }

/** A font change of `setFormat`/`setFont`: absent = kept; `color: null` = automatic. */
export interface FontChange {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  size?: number;
  name?: string;
  color?: string | null;
}

/** An alignment change of `setFormat`/`setAlignment`; `null` = back to the default (General / Bottom). */
export interface AlignChange {
  horizontal?: string | null;
  vertical?: string | null;
  wrapText?: boolean;
  indent?: number;
  /** `textRotation`: 0 none, 1 to 90 degrees counterclockwise, 91 to 180 for 1 to 90 degrees clockwise, 255 vertical text. */
  rotation?: number;
}

/** One edge of a cell border: the Excel style (`thin`, `medium`, `thick`, `dashed`, `dotted`, `double`…) and `#RRGGBB`. */
export interface BorderEdge { style?: string; color?: string }
/** The borders of a cell (`setFormat({ border })`). */
export interface Border {
  left?: BorderEdge;
  right?: BorderEdge;
  top?: BorderEdge;
  bottom?: BorderEdge;
  diagonal?: BorderEdge;
  diagonalUp?: boolean;
  diagonalDown?: boolean;
}

export class UniversalSheetElement extends HTMLElement {
  private shadow = this.attachShadow({ mode: 'open' });
  private canvas = document.createElement('canvas');
  private status = document.createElement('div');
  /** The visible message of `error` (role alert). */
  private errorBox = document.createElement('div');
  /**
   * The inline cell editor: an `<input>` floating over the active cell while an edit is in progress. CREATED in `beginEdit()` and
   * REMOVED in `commitEdit()`/`cancelEdit()`.
   */
  private editor: HTMLInputElement | null = null;
  private editing: { col: number; row: number } | null = null;
  /** The editor opened (F2/double click) over a formula the protection hides: left empty, it keeps the formula. */
  private editHidden = false;
  /** The wrapper of the canvas, the status corner and the inline editor. */
  private wrap = document.createElement('div');
  /** The shadow root's column: top bar, grid and bottom bar (empty bars disappear). */
  private frame = document.createElement('div');
  private topbarEl = document.createElement('div');
  private bottombarEl = document.createElement('div');

  private views: SheetView[] = [];
  private sheetIndex = 0;

  private zoom = 1;
  private scrollX = 0;
  private scrollY = 0;
  /** The ACTIVE cell (where typing goes; the merge origin). */
  private sel = { col: 1, row: 1 };
  /** The opposite corner of the selection (Shift+arrows, Shift+click, drag): the range goes from `sel` to `corner`. */
  private corner = { col: 1, row: 1 };
  /** The selected range (1-based, inclusive), grown to hold whole merges. */
  private range = { c1: 1, r1: 1, c2: 1, r2: 1 };

  /** Accumulated x per column edge (0..maxCol+1) at the zoom: the engine's edges. */
  private xs: Float64Array = new Float64Array(0);
  private ys: Float64Array = new Float64Array(0);
  /** Comment tooltip shown on hover. */
  private commentTip: HTMLDivElement | null = null;
  private commentTipKey = '';
  /** Capture mode: no selection or overlays (pixel comparison with the reference app). */
  capture = false;
  /** The `formula-locale` as the shell needs it (language, region, separators). */
  private fTag: FormulaTag = formulaTag(this.getAttribute('formula-locale'));
  private fileNameValue: string | undefined = undefined;
  /** Function autocomplete of the cell editor. */
  private readonly autocomplete = new FormulaAutocomplete(this.wrap, () => this.fTag);

  /**
   * `lang`: the INTERFACE language (the component's texts); without it, the browser's — English by default (@universal-office/ui).
   * Independent of `formula-locale` (the language of formulas and the region of numbers).
   */
  static get observedAttributes(): string[] {
    return ['formula-locale', 'lang', 'topbar', 'bottombar', 'toolbar', 'ribbon-look', 'ribbon-engine', 'hidden-commands', 'theme'];
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (name === 'formula-locale') { this.formulaLocale = value; }
    else if (name === 'lang') { this.showError(); this.paint(); if (this.isConnected) void this.updateChrome(); }
    // theme="light|dark" forces the color-scheme; auto/absent inherits the context's
    else if (name === 'theme') this.applyColorScheme();
    // ribbon-look="material|winui|macos…": the painted ribbon takes another look without being built again
    else if (name === 'ribbon-look') this.chromeRelayout?.();
    // topbar/bottombar turn the bars on; toolbar="compact|ribbon" picks the top one; ribbon-engine="dom" asks for the DOM ribbon
    else if (this.isConnected) void this.updateChrome();
  }

  // ─────────────────────── bars (chrome) and plugins ───────────────────────

  /** Top bar (menus and tools, like Excel): attribute `topbar`. */
  get topbar(): boolean { return this.hasAttribute('topbar'); }
  set topbar(v: boolean) { if (v) this.setAttribute('topbar', ''); else this.removeAttribute('topbar'); }

  /** Bottom bar (sheet tabs and status bar): attribute `bottombar`. */
  get bottombar(): boolean { return this.hasAttribute('bottombar'); }
  set bottombar(v: boolean) { if (v) this.setAttribute('bottombar', ''); else this.removeAttribute('bottombar'); }

  /** Optional integration with the host app (Electron: native dialogs, window theme…) — see UniversalSheetHost. */
  host: import('./chrome-host.js').UniversalSheetHost | null = null;

  private chromeSync: (() => void) | null = null;
  private chromeRelayout: (() => void) | null = null;
  private chromeNotice: ((notice: { el: HTMLElement; tone: BarNoticeTone } | null) => void) | null = null;
  private chromeReq = 0;
  private noticeState: { el: HTMLElement; tone: BarNoticeTone } | null = null;
  private hiddenCommandList: readonly string[] | null = null;

  /**
   * (Re)builds the bars from `topbar`/`bottombar`/`toolbar`/`lang`/plugins. The bars' module is imported on demand: without the
   * attributes the element loads none of it.
   */
  private async updateChrome(): Promise<void> {
    const topbar = this.topbar, bottombar = this.bottombar;
    const req = ++this.chromeReq;
    if (!topbar && !bottombar) {
      if (this.chromeSync) {
        this.chromeSync = null;
        this.chromeRelayout = null;
        this.chromeNotice = null;
        const { teardownChrome } = await import('./chrome.js');
        if (req === this.chromeReq) teardownChrome(this);
      }
      return;
    }
    const { setupChrome, prepareSheetRibbon, barKit } = await import('./chrome.js');
    if (req !== this.chromeReq || !this.isConnected) return; // superseded by another change
    // what paints the ribbon (null: the DOM ribbon) comes before the bars, so that they are built once
    const ribbonEngine = await prepareSheetRibbon(this);
    if (req !== this.chromeReq || !this.isConnected) return;
    const lang = uiLang(this);
    const handle = setupChrome(this, this.topbarEl, this.bottombarEl, { topbar, bottombar, lang, ribbonEngine, contributions: this.toolbarContributions(lang, barKit) });
    this.chromeSync = handle.sync;
    this.chromeRelayout = handle.relayout;
    this.chromeNotice = handle.setNotice;
    handle.setNotice(this.noticeState);
  }

  /** The bars sync (button states) — once per frame. */
  private syncChrome(): void { this.chromeSync?.(); }

  /**
   * Ids hidden in the bars, menus, context menu and shortcuts — commands (`new`, `open`, `print`…), menus (`file`), groups and tabs.
   * Attribute `hidden-commands` (comma or space) or this property — as in the Write.
   */
  get hiddenCommands(): readonly string[] {
    return this.hiddenCommandList ?? (this.getAttribute('hidden-commands') ?? '').split(/[\s,]+/).filter(Boolean);
  }
  set hiddenCommands(ids: readonly string[]) {
    this.hiddenCommandList = [...ids];
    if (this.isConnected) void this.updateChrome();
  }

  /**
   * The host's notice band BETWEEN the title/menus row and the tools (as the Write). Only with `topbar`; survives a change of bar
   * and of language. `null` removes it.
   */
  setNotice(el: HTMLElement | null, options: { tone?: BarNoticeTone } = {}): void {
    this.noticeState = el ? { el, tone: options.tone ?? 'info' } : null;
    this.chromeNotice?.(this.noticeState);
  }

  /** The element of the current notice ({@link setNotice}), or null. */
  get notice(): HTMLElement | null { return this.noticeState?.el ?? null; }

  /**
   * The parts of the open workbook whose damaged text (invalid UTF-8) was read with U+FFFD (gate SEC2 round 2); [] for a sound
   * file. Word and System.Xml refuse such a file; the sheet opens it, shows the recovery notice in the notice band (unless the
   * host has its own notice there) and dispatches `us-text-recovered` (`detail: { parts }`, before `us-ready`).
   */
  recoveredParts: readonly string[] = [];

  /** The open workbook had damaged text that was recovered ({@link recoveredParts}). */
  get recovered(): boolean { return this.recoveredParts.length > 0; }

  // ── light/dark: the context's color-scheme (theme="light|dark" forces) ──
  private readonly colorScheme = new ColorSchemeWatcher(this.shadow, this, (scheme) => {
    this.dispatchEvent(new CustomEvent('us-theme-change', { detail: { theme: scheme } }));
  });

  /** The effective theme of the interface ('light' | 'dark'): the context's `color-scheme` or the `theme` attribute. */
  get effectiveTheme(): ColorScheme { return this.colorScheme.scheme; }

  private applyColorScheme(): void {
    const m = themeMode(this.getAttribute('theme'));
    forceColorScheme(this.shadow, m === 'auto' ? null : m);
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }

  // ── plugins (the same model as <universal-write>) ──
  private readonly plugins = new Map<string, UniversalSheetPlugin>();
  private readonly pluginCleanups = new Map<string, () => void>();

  /** GLOBAL registry (`Quill.register`): every instance, now and later. */
  static readonly registry = new PluginRegistry<UniversalSheetPlugin, UniversalSheetElement>({
    name: 'universal-sheet',
    install: (el, p) => { if (el.plugins.has(p.id)) return false; el.use(p); return true; },
    uninstall: (el, p) => { if (el.plugins.get(p.id) === p) el.unuse(p.id); },
  });

  static register(plugin: UniversalSheetPlugin): void { UniversalSheetElement.registry.register(plugin); }
  static unregister(id: string): boolean { return UniversalSheetElement.registry.unregister(id); }

  /** Installs a plugin on this instance (`setup` and, with bars, its `toolbar` contribution). */
  use(plugin: UniversalSheetPlugin): this {
    if (!plugin?.id) throw new Error('plugin without an id');
    if (this.plugins.has(plugin.id)) throw new Error(`plugin "${plugin.id}" is already installed`);
    this.plugins.set(plugin.id, plugin);
    try {
      const cleanup = plugin.setup?.({ sheet: this });
      if (cleanup) this.pluginCleanups.set(plugin.id, cleanup);
    } catch (e) {
      this.plugins.delete(plugin.id);
      throw e;
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    return this;
  }

  /** Removes the plugin (calls the cleanup of its `setup`). */
  unuse(id: string): boolean {
    const plugin = this.plugins.get(id);
    if (!plugin) return false;
    try { this.pluginCleanups.get(id)?.(); } finally {
      this.pluginCleanups.delete(id);
      this.plugins.delete(id);
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    return true;
  }

  pluginIds(): string[] { return [...this.plugins.keys()]; }

  /** The plugins' contributions to the bars; one that fails stays out (with a warning). */
  private toolbarContributions(lang: UiLang, ui: UniversalSheetBarKit): BarContribution[] {
    const out: BarContribution[] = [];
    const kit: UniversalSheetBarKit = { ...ui, createBarButton: (o) => ui.createBarButton({ lang, ...o }) };
    for (const plugin of this.plugins.values()) {
      if (!plugin.toolbar) continue;
      try { out.push(plugin.toolbar({ sheet: this, lang, theme: this.effectiveTheme, ui: kit })); } catch (e) {
        console.warn(`[universal-sheet] plugin "${plugin.id}": toolbar failed`, e);
      }
    }
    return out;
  }

  /** The interface texts in the current language. */
  private get uiText(): typeof UI_TEXT.en { return pickLabels(this, UI_TEXT); }
  private unsubscribeLang: (() => void) | null = null;

  /** Language/region of the formulas ("pt-BR", "en-US", …; null = the browser's). */
  get formulaLocale(): string { return this.fTag.region; }
  set formulaLocale(tag: string | null) {
    this.fTag = formulaTag(tag);
    const e = this.live();
    if (e) { try { e.cmd('set_locale', this.fTag.region || this.fTag.lang); } catch (x) { this.commandFailed('set_locale', x); } }
    if (this.views.length) { this.emitSelection(); this.paint(); }
  }

  /** The file's path/name (the bars set it from the title): the name of the exports' `&F`, the bars' title. */
  get fileName(): string | undefined { return this.fileNameValue; }
  set fileName(name: string | undefined) { this.fileNameValue = name; }

  constructor() {
    super();
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.cursor = 'cell';
    this.canvas.tabIndex = 0;
    this.canvas.style.outline = 'none';
    this.status.style.cssText =
      'position:absolute;left:0;top:0;background:#fff;border-bottom:1px solid #d3d3d3;' +
      'border-right:1px solid #d3d3d3;height:' + HEADER_H + 'px;width:' + HEADER_W + 'px;' +
      'display:flex;align-items:center;justify-content:center;font:600 11px/1 Segoe UI,Arial;' +
      'color:#1f1f1f;z-index:2;pointer-events:none;';
    this.errorBox.className = 'us-error';
    this.errorBox.setAttribute('role', 'alert');
    this.errorBox.setAttribute('part', 'error');
    this.errorBox.hidden = true;
    this.wrap.className = 'us-grid';
    this.wrap.appendChild(this.status);
    this.wrap.appendChild(this.canvas);
    this.wrap.appendChild(this.errorBox);
    // optional bars (topbar/bottombar): empty without the attributes — the grid takes everything
    const style = document.createElement('style');
    style.textContent = FRAME_CSS;
    this.frame.className = 'us-frame';
    this.topbarEl.className = 'us-topbar';
    this.topbarEl.setAttribute('part', 'topbar');
    this.bottombarEl.className = 'us-bottombar';
    this.bottombarEl.setAttribute('part', 'bottombar');
    this.frame.append(this.topbarEl, this.wrap, this.bottombarEl);
    this.shadow.append(style, this.frame);

    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('keydown', this.onKeyDown);
    this.canvas.addEventListener('dblclick', this.onDblClick);
    this.canvas.addEventListener('click', this.onClick);
    this.canvas.addEventListener('mousemove', this.onMouseMove);
    // the system clipboard (Ctrl+C/X/V with the focus on the grid)
    this.canvas.addEventListener('copy', this.onCopyEvent);
    this.canvas.addEventListener('cut', this.onCopyEvent);
    this.canvas.addEventListener('paste', this.onPasteEvent);
  }

  connectedCallback(): void {
    UniversalSheetElement.registry.connect(this);
    this.applyColorScheme();
    this.colorScheme.connect();
    this.unsubscribeFonts ??= this.fontResolver.onChange(() => this.onFontsChanged());
    this.unsubscribeLang ??= onBrowserLangChange(() => { this.showError(); this.paint(); if (!this.hasAttribute('lang')) void this.updateChrome(); });
    if (this.topbar || this.bottombar) void this.updateChrome();
    new ResizeObserver(() => { this.resize(); this.paint(); }).observe(this.canvas);
    this.resize();
    this.paint();
    // repaint when the @font-face (Aptos Narrow) finish loading
    const fontSet = (document as unknown as { fonts?: { ready: Promise<unknown>; addEventListener?: (t: string, cb: () => void) => void } }).fonts;
    fontSet?.ready.then(() => this.onFontsChanged()).catch(() => {});
    fontSet?.addEventListener?.('loadingdone', () => this.onFontsChanged());
  }

  disconnectedCallback(): void {
    UniversalSheetElement.registry.disconnect(this);
    this.colorScheme.disconnect();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
    // the bars: remove the listeners on document/window (the element may be collected)
    if (this.chromeSync) {
      this.chromeSync = null;
      this.chromeNotice = null;
      void import('./chrome.js').then((m) => { if (!this.isConnected) m.teardownChrome(this); });
    }
    // the engine's workbook is freed once the element stays out of the document (a move within one task keeps it)
    setTimeout(() => { if (!this.isConnected) this.closeSession(); }, 0);
  }

  /**
   * Fonts that arrive later (an @font-face loads on first use; the resolver found a family) change the measured widths: when the
   * workbook's fonts measure differently now, the engine's measurement tables start over (cells, autofit, row fit, the drawings),
   * the rows are fitted again and the grid repaints.
   */
  private onFontsChanged(): void {
    const e = this.live();
    if (e) {
      const sig = this.fontSignature(e);
      if (sig !== this.fontSig) {
        const first = this.fontSig === '';
        this.fontSig = sig;
        if (!first) {
          try {
            e.resetMetrics();
            const r = e.cmd('reset_measures');
            this.rustState = e.settleFit(this.host_(), r.state);
            this.recalcGrid();
            this.repositionEditor();
          } catch (x) { this.commandFailed('reset_measures', x); }
        }
      }
    }
    this.paint();
  }

  /** What the browser measures for the workbook's fonts now (a probe text per family and weight) and the metric family of each. */
  private fontSignature(e: SheetEditBook): string {
    const ctx = this.measureContext();
    const out: string[] = [];
    for (const name of ['Aptos Narrow', 'Arial', ...e.fontNames()]) {
      const host = this.host_();
      out.push(host.metricFamily?.(name) ?? name);
      for (const bold of [false, true]) {
        ctx.font = `${bold ? '700' : '400'} 64px ${this.fontResolver.officeStack('excel', name, SHEET_FALLBACKS, variantOf(bold, false))}`;
        out.push(String(ctx.measureText('0123456789 abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ').width));
      }
    }
    // a script substitute that loaded (or a CJK family's slices) changes the text of its script only: the probe does not see it
    out.push(String(this.fontResolver.scriptGeneration));
    return out.join('|');
  }

  private fontSig = '';

  private get view(): SheetView | null {
    return this.views[this.sheetIndex] ?? null;
  }

  // ───────────────────────── the engine ─────────────────────────
  // The workbook opens in `uo-sheet-editor.wasm` (the module with the viewer's display list, the calc and the editing session — one
  // download, one open, one instance); a `.xls` is converted first by `uo-xls.wasm`. The views of the element are light (the facts
  // the hit tests, the hover and the keyboard read); the edges `xs`/`ys` are the engine's `recalcGrid`; every cell read is a command
  // of the session. Record core/docs/modules/uo-xlsx.md "Sheet Rust-only (as built)".

  /** The editing session of the open workbook (null before `ready`, after a failure). */
  private session: SheetEditBook | null = null;
  private engineMod: Promise<typeof import('./rust-engine.js')> | null = null;
  private static engineSource: (LoadSheetOptions & { rules?: 'excel' | 'ts-strict' }) | undefined;
  private measureCtx: CanvasRenderingContext2D | null = null;
  /** Bumped by every load: a late answer of an earlier one is dropped. */
  private openGen = 0;
  /** The promise of the current load (`ready`). */
  private readyPromise: Promise<void> = Promise.resolve();
  /** The sheet the engine's frames were activated for (-1: none yet). */
  private paintedSheet = -1;
  /** What went wrong (`error`). */
  private errorInfo: { code: SheetErrorCode; message: string } | null = null;
  /** The names of the workbook's sheets (`getSheetNames`). */
  private sheetNames: string[] = [];
  /** The Normal font of the workbook (name, size). */
  private normalFont: [string, number] = ['Calibri', 11];
  /** The last state of the session. */
  private rustState: SheetEditState | null = null;
  /** The pointer went down on the fill handle: the click that follows is not a hyperlink click. */
  private fillGrab = false;
  /** The live preview of a header-edge drag (px at zoom 1). */
  private dragPreview: { kind: 'col' | 'row'; index: number; px: number } | null = null;

  /**
   * Where the engine's modules come from: `wasm` = `uo-sheet-editor.wasm`, `xlsWasm` = `uo-xls.wasm` (only for `.xls`), `exportWasm` =
   * `uo-sheet-export.wasm` (the first export); each a URL, bytes or a Response. Without it, the files next to the package's chunk.
   * `rules: 'ts-strict'` opens with the frozen TS's rules (only for the parity harnesses; the default is Excel's).
   */
  static configureEngine(source: LoadSheetOptions & { rules?: 'excel' | 'ts-strict' }): void {
    UniversalSheetElement.engineSource = { ...UniversalSheetElement.engineSource, ...source };
  }

  /** @deprecated 0.10: `configureEngine({ wasm, rules })` (the editor module is the only module of the element). */
  static configureEditor(source: LoadSheetEditorOptions): void {
    UniversalSheetElement.configureEngine({ ...(source.wasm !== undefined ? { wasm: source.wasm } : {}), ...(source.rules ? { rules: source.rules } : {}) });
  }

  /**
   * Resolves when the workbook of the last `loadXlsx`/`newWorkbook` is open in the engine (the session answers the reads and takes
   * the edits); rejects with the error of that load (no WebAssembly, an unreadable file). Before it the element has no sheets:
   * reads answer an empty workbook and the editing methods throw.
   */
  get ready(): Promise<void> { return this.readyPromise; }

  /** What went wrong, or null: `no-webassembly`, `open` (the last load), `engine` (the engine stopped). Also the `us-error` event. */
  get error(): { code: SheetErrorCode; message: string } | null { return this.errorInfo; }

  /** The session when it can take commands. */
  private live(): SheetEditBook | null {
    const e = this.session;
    return e && !e.freed ? e : null;
  }

  /** The session for an editing method (throws before `ready`). */
  private need(op: string): SheetEditBook {
    const e = this.live();
    if (!e) throw new Error(`universal-sheet: ${op}: no workbook is open (await loadXlsx() or the ready promise)`);
    return e;
  }

  private host_(): SheetHost {
    return {
      fontStack: (family, bold, italic) => {
        const [name, alt] = family.split('|');
        // a character the cell's font lacks: Excel's fallback of its script, each family followed by its open substitute
        return this.fontResolver.officeStack('excel', name!, alt ? [alt, ...SHEET_FALLBACKS] : SHEET_FALLBACKS, variantOf(bold, italic));
      },
      // the drawings' text: the shape fallbacks
      shapeFontStack: (family, bold, italic) => this.shapeFontStack(family, bold, italic),
      // a family the browser does not have is measured as Arial
      metricFamily: (name) => { const r = this.fontResolver.get(name); return r && r.source === 'default' ? 'arial' : name; },
      measureContext: () => this.measureContext(),
      invalidate: () => this.paint(),
    };
  }

  private measureContext(): CanvasRenderingContext2D {
    return (this.measureCtx ??= document.createElement('canvas').getContext('2d')!);
  }

  /** CSS stack of a shape's text (the single resolver; a missing family → Calibri, as in Office). */
  private readonly shapeFontStack = (family: string, bold = false, italic = false): string =>
    this.fontResolver.officeStack('powerpoint', family, SHAPE_FALLBACKS, variantOf(bold, italic));

  /** Frees the session (a new load, the element left the document). */
  private closeSession(): void {
    this.session?.free();
    this.session = null;
    this.paintedSheet = -1;
  }

  /** Something failed: `error`, the visible message, `us-error`. `engine` also drops the session and the views. */
  private fail(code: SheetErrorCode, why: unknown): Error {
    const message = why instanceof Error ? why.message : String(why);
    console.warn(`universal-sheet: ${code}`, why);
    if (code !== 'command') {
      this.errorInfo = { code, message };
      if (code === 'engine') { this.closeSession(); this.views = []; this.xs = new Float64Array(0); this.ys = new Float64Array(0); }
      this.showError();
      this.paint();
      this.syncChrome();
    }
    this.dispatchEvent(new CustomEvent('us-error', { detail: { code, message } }));
    return why instanceof Error ? why : new Error(message);
  }

  /** A command of the session failed: a trap stops the engine; a refusal is reported and nothing changes. */
  private commandFailed(op: string, why: unknown): void {
    if (typeof WebAssembly !== 'undefined' && why instanceof WebAssembly.RuntimeError) { this.fail('engine', why); return; }
    // the sheet's protection refused the change: Excel's message, not an error of the engine
    if ((why as { detail?: unknown } | null)?.detail === 'protected') { this.dispatchEvent(new CustomEvent('us-protected', { detail: { op } })); return; }
    console.warn(`universal-sheet: ${op}`, why);
    this.dispatchEvent(new CustomEvent('us-error', { detail: { code: 'command', op, message: why instanceof Error ? why.message : String(why) } }));
  }

  /** The visible message of `error` in the interface language. */
  private showError(): void {
    const err = this.errorInfo;
    this.errorBox.hidden = !err;
    if (!err) return;
    const t = this.uiText;
    this.errorBox.textContent = err.code === 'no-webassembly' ? t.noWasm : err.code === 'open' ? t.openFailed : t.engineFailed;
  }

  /**
   * Opens `.xlsx` bytes — or `.xls` (BIFF5/8, converted in memory by `uo-xls.wasm`) — in the engine. Returns (and keeps as `ready`)
   * the promise of the open: it resolves once the session answers, rejects when the workbook cannot be opened (also `error` and
   * `us-error`). `us-load` fires at once; a later load supersedes this one.
   */
  loadXlsx(bytes: Uint8Array): Promise<void> {
    const gen = ++this.openGen;
    this.closeSession();
    if (this.editing) this.cancelEdit();
    this.hideCommentTip();
    this.views = [];
    this.sheetNames = [];
    this.rustState = null;
    this.errorInfo = null;
    this.showError();
    this.fontSig = '';
    this.sheetIndex = 0;
    this.scrollX = 0;
    this.scrollY = 0;
    this.sel = { col: 1, row: 1 };
    this.corner = { col: 1, row: 1 };
    this.range = { c1: 1, r1: 1, c2: 1, r2: 1 };
    this.xs = new Float64Array(0);
    this.ys = new Float64Array(0);
    this.endPainter();
    const p = this.openSession(bytes, gen);
    // the load's promise is handled here (a caller that does not await it sees no unhandled rejection); `ready` is the same promise
    p.catch(() => {});
    this.readyPromise = p;
    this.paint();
    this.syncChrome();
    this.dispatchEvent(new CustomEvent('us-load', { detail: { reload: this.reloading } }));
    return p;
  }

  private async openSession(bytes: Uint8Array, gen: number): Promise<void> {
    if (typeof WebAssembly === 'undefined') throw this.fail('no-webassembly', new Error('WebAssembly is not available'));
    let session: SheetEditBook | null = null;
    try {
      const m = await (this.engineMod ??= import('./rust-engine.js'));
      const src = UniversalSheetElement.engineSource;
      const xlsx = m.isLegacyWorkbook(bytes) ? await m.xlsToXlsx(bytes, src) : bytes;
      if (gen !== this.openGen) return;
      await m.preloadSheetEditor(src);
      if (gen !== this.openGen) return;
      session = m.openSheetEditor(xlsx, this.fTag.region || this.fTag.lang, src);
    } catch (x) {
      if (gen !== this.openGen) return;
      throw this.fail('open', x);
    }
    if (!session) return;
    if (gen !== this.openGen) { session.free(); return; }
    this.session = session;
    this.paintedSheet = -1;
    try {
      // the session's row fit of wrapped text measures with the canvas, then the views come from the session
      this.rustState = session.settleFit(this.host_());
      this.buildViews();
    } catch (x) {
      throw this.fail('open', x);
    }
    void this.fontResolver.resolve(['Aptos Narrow', 'Arial', ...session.fontNames()]).catch(() => {});
    this.fontSig = this.fontSignature(session);
    this.emitSelection();
    this.paint();
    // gate SEC2 round 2: damaged text read with U+FFFD — opened (the replacement cannot change the structure or the links)
    this.recoveredParts = session.replacedTextParts();
    reportRecovery(this, this.recoveredParts, 'us-text-recovered');
    this.dispatchEvent(new CustomEvent('us-ready'));
  }

  /** `loadXlsx` from inside (newWorkbook when no session): the `reload` flag of `us-load`. */
  private reloading = false;

  /** A view of the element: the facts of the engine (the geometry comes from `recalcGrid`). */
  private factsView(f: SheetFacts | null): SheetView {
    const merges = new Map<string, string>(f?.merges ?? []);
    const commentAt = new Map<string, SheetComment>();
    for (const [ref, author, text] of f?.comments ?? []) {
      try { const { col, row } = refToRowCol(ref); commentAt.set(`${col},${row}`, { ref, text, ...(author !== null ? { author } : {}) }); } catch { /* invalid ref */ }
    }
    const hyperlinkAt = new Map<string, SheetLink>();
    for (const [ref, target, location] of f?.links ?? []) {
      const hl: SheetLink = { ref, ...(target !== null ? { target } : {}), ...(location !== null ? { location } : {}) };
      try {
        const [a, b] = ref.split(':');
        const s0 = refToRowCol(a!);
        const e0 = b ? refToRowCol(b) : s0;
        for (let rr = s0.row; rr <= e0.row; rr++) for (let cc = s0.col; cc <= e0.col; cc++) hyperlinkAt.set(`${cc},${rr}`, hl);
      } catch { /* invalid ref */ }
    }
    const listValRanges: { c1: number; r1: number; c2: number; r2: number }[] = [];
    for (const sq of f?.lists ?? []) {
      const [a, b] = sq.split(':');
      if (!a) continue;
      try {
        const tl = refToRowCol(a);
        const br = b ? refToRowCol(b) : tl;
        listValRanges.push({ c1: tl.col, r1: tl.row, c2: br.col, r2: br.row });
      } catch { /* invalid ref */ }
    }
    return {
      merges, commentAt, hyperlinkAt, listValRanges, showGridLines: f?.gridlines !== false,
      frozenCols: f?.frozen[0] ?? 0, frozenRows: f?.frozen[1] ?? 0, maxRow: MAX_ROW_DEFAULT, maxCol: MAX_COL_DEFAULT,
      chartsheet: !!f?.chartsheet, rtl: !!f?.rtl,
    };
  }

  /** The views of the workbook from the session (names; the active view's facts), the selection kept when the sheet stays. */
  private buildViews(): void {
    const e = this.live();
    if (!e) return;
    const st = e.state();
    this.rustState = st;
    const first = this.views.length === 0;
    this.views = st.sheets.map(() => this.factsView(null));
    this.sheetIndex = Math.max(0, Math.min(st.sheet, this.views.length - 1));
    this.hydrate(this.sheetIndex);
    if (first) { this.scrollX = 0; this.scrollY = 0; this.activate(1, 1); }
    this.recalcGrid();
    this.syncChrome();
  }

  /** The facts of view `i` from the session (again after a structural change). */
  private hydrate(i: number): void {
    const e = this.live();
    if (!e || i < 0 || i >= this.views.length) return;
    let f: SheetFacts | null = null;
    try { f = e.info(i); } catch (x) { this.commandFailed('info', x); }
    if (!f) return;
    this.sheetNames = f.names;
    this.normalFont = f.normal;
    this.views[i] = this.factsView(f);
  }

  /** After a change of the session: the facts of the active view (structure) and the edges when the extents moved. */
  private refresh(structural: boolean): void {
    const e = this.live();
    if (!e) return;
    if (this.rustState?.fit) { try { this.rustState = e.settleFit(this.host_(), this.rustState); } catch { /* measured at the next change */ } }
    if (structural) {
      if (this.rustState && this.rustState.sheets.length !== this.views.length) { this.buildViews(); return; }
      this.hydrate(this.sheetIndex);
      this.recalcGrid();
      return;
    }
    // a cell change can move the extents (a fitted row, the used range): the totals tell
    const before = [this.xs[this.xs.length - 1] ?? 0, this.ys[this.ys.length - 1] ?? 0];
    const ext = e.extent(this.sheetIndex, this.host_());
    if (!ext || this.zoom !== 1 || ext.width !== before[0] || ext.height !== before[1]) this.recalcGrid();
  }

  /** `recalcGrid`: the engine's edges of the active view (`which` 1 = columns, 2 = rows, 0 = both). */
  private recalcGrid(which = 0, minCols = 0, minRows = 0): void {
    const v = this.view;
    const e = this.live();
    if (!v || !e) { this.xs = new Float64Array(0); this.ys = new Float64Array(0); return; }
    let g: { xs: Float64Array | null; ys: Float64Array | null } | null = null;
    try { g = e.edges(this.sheetIndex, this.zoom, minCols, minRows, which, this.host_()); } catch (x) { this.commandFailed('edges', x); }
    if (!g) return;
    if (g.xs) { this.xs = g.xs; v.maxCol = Math.max(0, g.xs.length - 2); }
    if (g.ys) { this.ys = g.ys; v.maxRow = Math.max(0, g.ys.length - 2); }
  }

  /** A command of the session that only reads (`undefined`: no session, or it failed). */
  private read(op: string, ...args: (string | number | undefined)[]): unknown {
    const e = this.live();
    if (!e) return undefined;
    try {
      this.pushSelection(e);
      return (op === 'displays' ? e.query(this.host_(), op, ...args) : e.cmd(op, ...args)).result;
    } catch (x) {
      this.commandFailed(op, x);
      return undefined;
    }
  }

  /** The whole-text widths of the autofit of `cols`, measured with the canvas (the session asks, the shell answers). */
  private provideAutofit(cols: number[]): void {
    const e = this.live();
    if (!e) return;
    this.pushSelection(e);
    const ctx = this.canvas.getContext('2d') ?? this.measureContext();
    e.provideAutofit(cols.join(','), (f, text) => {
      const size = (f.sizePt || 11) * 96 / 72;
      ctx.font = `${f.italic ? 'italic ' : ''}${f.bold ? '700 ' : '400 '}${size}px ${this.fontResolver.officeStack('excel', f.name || 'Aptos Narrow', SHEET_FALLBACKS, variantOf(f.bold, f.italic))}`;
      return Math.round(ctx.measureText(text).width);
    });
  }

  // ───────────────────────── exports ─────────────────────────
  // File › Download and Print: the bytes of `saveXlsx()` (the edited session) go to `uo-sheet-export.wasm`, loaded on the first
  // export. The PDF follows Excel's print layout (record uo-bindings.md "Sheet export in the browser").
  private static exportPagination: 'excel' | 'converter' = 'excel';
  private static exportRules: 'excel' | 'ts-strict' = 'excel';

  /**
   * The exporters' options: `pagination` of the PDF — `excel` (default) or `converter` (the old converter's grid); `rules` of a
   * malformed sheet — `excel` (Excel's repair, default) or `ts-strict` (the frozen TS). The non-defaults serve the parity harnesses.
   */
  static configureExport(o: { pagination?: 'excel' | 'converter'; rules?: 'excel' | 'ts-strict' }): void {
    if (o.pagination) UniversalSheetElement.exportPagination = o.pagination;
    if (o.rules) UniversalSheetElement.exportRules = o.rules;
  }

  /**
   * `xlsx` exported by `uo-sheet-export.wasm` (`kind`: pdf, ods, csv, tsv, html, md, xml; the text formats come back as text). PDF:
   * `fonts(fallback)` gives the TrueType faces; when the module refuses one, the fallback faces are tried. Rejects on any error.
   * Gate W5 (the options of every PDF entry point): `signal` rejects with `signal.reason` (at once when already aborted or when it
   * fires; the engine writes the file in one call, which cannot be interrupted: its result is dropped); `monitor(m)` is called
   * synchronously, once, and `m` dispatches one `progress` event at the end (`ProgressEvent`: `loaded` = `total` = pages of
   * the PDF; 1 for the other formats).
   */
  exportAs(kind: string, xlsx: Uint8Array, o: {
    fonts?: (fallback: boolean) => Promise<{ bytes: Uint8Array; bold?: boolean; italic?: boolean }[]>;
    fullDocument?: boolean; fileName?: string; filePath?: string;
    signal?: AbortSignal | null; monitor?: ((monitor: EventTarget) => void) | null;
  } = {}): Promise<Uint8Array | string> {
    const signal = o.signal ?? null;
    if (signal?.aborted) return Promise.reject(signal.reason);
    let target: EventTarget | null = null;
    try {
      if (o.monitor) { target = new EventTarget(); o.monitor(target); }
    } catch (e) {
      return Promise.reject(e);
    }
    return new Promise<Uint8Array | string>((resolve, reject) => {
      let ended = false;
      const onAbort = (): void => { if (!ended) { ended = true; reject(signal!.reason); } };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.exportNow(kind, xlsx, o).then((out) => {
        if (ended) return;
        ended = true;
        signal?.removeEventListener('abort', onAbort);
        if (target) {
          let n = 1;
          if (out instanceof Uint8Array && kind === 'pdf') n = new TextDecoder('latin1').decode(out).match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
          const init = { lengthComputable: true, loaded: n, total: n };
          target.dispatchEvent(typeof ProgressEvent === 'function' ? new ProgressEvent('progress', init) : Object.assign(new Event('progress'), init));
        }
        resolve(out);
      }, (e: unknown) => {
        if (ended) return;
        ended = true;
        signal?.removeEventListener('abort', onAbort);
        reject(e);
      });
    });
  }

  private async exportNow(kind: string, xlsx: Uint8Array, o: {
    fonts?: (fallback: boolean) => Promise<{ bytes: Uint8Array; bold?: boolean; italic?: boolean }[]>;
    fullDocument?: boolean; fileName?: string; filePath?: string;
  }): Promise<Uint8Array | string> {
    const m = await (this.engineMod ??= import('./rust-engine.js'));
    const src = UniversalSheetElement.engineSource;
    const base = {
      pagination: UniversalSheetElement.exportPagination,
      rules: UniversalSheetElement.exportRules,
      ...(o.fullDocument ? { fullDocument: true } : {}),
      ...(o.fileName ?? this.fileName ? { fileName: o.fileName ?? this.fileName } : {}),
      ...(o.filePath ? { filePath: o.filePath } : {}),
    };
    let bytes: Uint8Array;
    if (kind === 'pdf') {
      // the open script substitutes the PDF's script fallback asks for (Noto Sans Thai, the slices of Noto Sans JP…)
      const more = (): { moreFonts: (w: { family: string; bold: boolean }[]) => ReturnType<PdfScriptFonts['more']> } => {
        const script = new PdfScriptFonts(this.fontResolver);
        return { moreFonts: (w) => script.more(w) };
      };
      try {
        bytes = await m.exportXlsx(xlsx, kind, { ...base, fonts: (await o.fonts?.(false)) ?? [], ...more() }, src);
      } catch (e) {
        if ((e as { status?: number } | null)?.status !== 5 || !o.fonts) throw e;
        bytes = await m.exportXlsx(xlsx, kind, { ...base, fonts: await o.fonts(true), ...more() }, src);
      }
    } else {
      bytes = await m.exportXlsx(xlsx, kind, base, src);
    }
    return kind === 'pdf' || kind === 'ods' ? bytes : new TextDecoder().decode(bytes);
  }

  private pushSelection(e: SheetEditBook): void {
    const r = this.range;
    e.cmd('selection', this.sheetIndex, this.sel.col, this.sel.row, r.c1, r.r1, Math.min(r.c2, MAX_COLS), Math.min(r.r2, MAX_ROWS));
  }

  /** The selection, the sheet and the "changed" of the session in the element. */
  private applyState(st: SheetEditState): void {
    this.rustState = st;
    if (st.sheet !== this.sheetIndex && st.sheet < this.views.length) {
      this.sheetIndex = st.sheet; this.scrollX = 0; this.scrollY = 0;
      this.hydrate(st.sheet);
      this.recalcGrid();
    }
    this.sel = { col: st.col, row: st.row };
    this.range = { c1: st.range[0], r1: st.range[1], c2: st.range[2], r2: st.range[3] };
    this.corner = { col: st.range[2], row: st.range[3] };
  }

  /** Structures that change the geometry (undo labels): their undo/redo re-reads the facts of the view. */
  private static readonly STRUCT_LABELS = new Set([
    'merge', 'unmerge', 'freeze', 'gridlines', 'columnWidth', 'rowHeight', 'hide', 'unhide',
    'insertRows', 'insertCols', 'deleteRows', 'deleteCols', 'insertCells', 'deleteCells', 'sort', 'removeDuplicates', 'filter',
    'validation', 'clearValidation', 'pasteSpecial', 'hyperlink',
  ]);

  /**
   * One operation of the session: the element's selection goes first, the state comes back. `structural`: the facts of the view are
   * read again; `kind`: the `us-change`. Throws before `ready`; a failed command is reported (`us-error`) and answers `undefined`.
   */
  private route(op: string, args: unknown[], o: { structural?: boolean; kind?: string; select?: boolean } = {}): { result: unknown; state: SheetEditState } | undefined {
    const e = this.need(op);
    try {
      // a value its cell refuses (an invalid formula, a validation alert) keeps the editor: the command waits, as in Excel
      if (this.editing && !this.commitEdit()) return undefined;
      if (o.select !== false) this.pushSelection(e);
      const r = e.cmd(op, ...(args as (string | number | boolean | undefined)[]));
      this.applyState(r.state);
      if (o.structural || o.kind) this.refresh(!!o.structural);
      if (o.kind) this.changed(o.kind);
      this.emitSelection();
      this.paint();
      return r;
    } catch (x) {
      this.commandFailed(op, x);
      return undefined;
    }
  }

  /** `numFmt` of the API as the argument of the `format` command (`kind:`, `code:`, `id:`). */
  private static numFmtArg(f: NumberFormatKind | { code: string } | { id: number; code?: string }): string {
    if (typeof f === 'string') return `kind:${f}`;
    if ('id' in f) return f.code ? `id:${f.id}:${f.code}` : `id:${f.id}`;
    return `code:${f.code}`;
  }

  /** `SheetFormatChange` as the `key=value` arguments of the `format` command. */
  private static formatArgs(change: SheetFormatChange): string[] {
    const a: string[] = [];
    const f = change.font;
    if (f) {
      for (const k of ['bold', 'italic', 'underline', 'strike'] as const) if (f[k] !== undefined) a.push(`${k}=${f[k] ? 1 : 0}`);
      if (f.size !== undefined) a.push(`size=${f.size}`);
      if (f.name !== undefined) a.push(`name=${f.name}`);
      if (f.color !== undefined) a.push(`color=${f.color ?? 'null'}`);
    }
    if (change.fill !== undefined) a.push(`fill=${change.fill ?? 'null'}`);
    if (change.border === null) a.push('border=null');
    else if (change.border) {
      for (const k of ['left', 'right', 'top', 'bottom', 'diagonal'] as const) {
        const e = change.border[k];
        if (e) a.push(`border.${k}=${e.style}:${e.color ?? '#000000'}`);
      }
    }
    const al = change.align;
    if (al) {
      if (al.horizontal !== undefined) a.push(`h=${al.horizontal ?? 'null'}`);
      if (al.vertical !== undefined) a.push(`v=${al.vertical ?? 'null'}`);
      if (al.wrapText !== undefined) a.push(`wrap=${al.wrapText ? 1 : 0}`);
      if (al.indent !== undefined) a.push(`indent=${al.indent}`);
      if (al.rotation !== undefined) a.push(`rotate=${al.rotation}`);
    }
    if (change.numFmt !== undefined) a.push(`numfmt=${UniversalSheetElement.numFmtArg(change.numFmt)}`);
    const pr = change.protection;
    if (pr?.locked !== undefined) a.push(`locked=${pr.locked ? 1 : 0}`);
    if (pr?.hidden !== undefined) a.push(`hidden=${pr.hidden ? 1 : 0}`);
    return a;
  }

  /** Find/Replace flags of the command. */
  private static findFlags(o: FindOptions): string {
    return `${o.allSheets ? 'a' : ''}${o.backwards ? 'b' : ''}${o.lookIn === 'values' ? 'v' : ''}${o.wholeCell ? 'w' : ''}${o.matchCase ? 'c' : ''}`;
  }

  /** The result of an entry of the session as an `EditResult`. */
  private static editResult(r: unknown): EditResult {
    const x = r as { ok: boolean; views?: number[]; grew?: boolean; message?: string };
    return x.ok ? { ok: true, views: new Set(x.views ?? []), grew: !!x.grew } : { ok: false, message: x.message ?? '' };
  }

  /**
   * The workbook as .xlsx bytes (the surgical save: parts that were not edited are kept as they were). Commits an edit in progress.
   * Throws before `ready`.
   */
  saveXlsx(): Uint8Array {
    const e = this.need('saveXlsx');
    if (this.editing) this.commitEdit();
    return e.save();
  }

  /** Rectangle (CSS px, zoom 1) of the data area of the used range — for captures. */
  getUsedRangeRect(): { x: number; y: number; w: number; h: number } | null {
    if (!this.view) return null;
    const u = this.read('used') as [number, number] | null | undefined;
    return u ? { x: HEADER_W, y: HEADER_H, w: this.xs[u[0]] ?? 0, h: this.ys[u[1]] ?? 0 } : null;
  }

  /**
   * DEBUG: the text shown per cell of the active sheet FOR THE WIDTH of its column (or merge) at 100% — Excel's Range.Text ("####",
   * General shortened, `*x` expanded; a hidden column counts as width 0). `maxCol`/`maxRow`: only the region A1..(maxCol,maxRow).
   */
  debugCellDisplays(maxCol = Infinity, maxRow = Infinity): { ref: string; display: string }[] {
    const lim = (n: number): string => (Number.isFinite(n) ? String(Math.max(0, Math.floor(n))) : '');
    const d = this.read('displays', lim(maxCol), lim(maxRow)) as [string, string][] | undefined;
    return (d ?? []).map(([ref, display]) => ({ ref, display }));
  }

  /** DEBUG: the edges (px at 100%) of columns 0..nCols and rows 0..nRows of sheet `index` (the extents grow to them and stay). */
  debugGridEdges(index: number, nCols: number, nRows: number): { xs: number[]; ys: number[] } {
    const e = this.live();
    if (!this.views[index] || !e) return { xs: [], ys: [] };
    let g: { xs: Float64Array | null; ys: Float64Array | null } | null = null;
    try { g = e.edges(index, 1, nCols, nRows, 0, this.host_()); } catch (x) { this.commandFailed('edges', x); }
    if (index === this.sheetIndex) this.recalcGrid();
    return { xs: g?.xs ? Array.from(g.xs.subarray(0, nCols + 1)) : [], ys: g?.ys ? Array.from(g.ys.subarray(0, nRows + 1)) : [] };
  }

  /** The names of the sheets (tabs); empty before `ready`. */
  getSheetNames(): string[] {
    return this.views.length ? [...this.sheetNames] : [];
  }

  /** Selects the sheet by its index. */
  selectSheet(i: number): void {
    if (i < 0 || i >= this.views.length || i === this.sheetIndex) return;
    // commit an edit in progress BEFORE switching sheets (Excel keeps it; a refused value stays in the editor)
    if (this.editing && !this.commitEdit()) return;
    this.hideCommentTip();
    this.sheetIndex = i;
    this.hydrate(i);
    this.scrollX = 0;
    this.scrollY = 0;
    this.activate(1, 1);
    this.recalcGrid();
    this.emitSelection();
    this.paint();
  }

  /** Sets the zoom (0.4–3) and repaints. */
  setZoom(z: number): void {
    this.zoom = Math.min(3, Math.max(0.4, z));
    this.recalcGrid();
    this.paint();
    this.dispatchEvent(new CustomEvent('us-zoom', { detail: { zoom: this.zoom } }));
    this.syncChrome();
  }

  /** Moves the selection to an A1 reference (formula bar). Inside a merge: the merge origin. */
  goToRef(ref: string): void {
    const rc = refToRowCol(ref);
    this.activate(rc.col, rc.row);
    this.ensureVisible();
    this.emitSelection();
    this.paint();
  }

  /** Callback form of `us-selection`: (ref, display, formula). */
  onSelectionChange: ((ref: string, display: string, formula: string) => void) | null = null;

  /**
   * The selection changed: `us-selection` with { ref, display (the text shown), formula (in the formula language, "=…", or ''),
   * edit (what the formula bar shows: the formula or the edit text of the constant), ghost (a spilled cell: the anchor's formula,
   * in grey) }.
   */
  private emitSelection(): void {
    const ref = rowColToRef(this.sel.col, this.sel.row);
    const bar = this.barText(this.sel.col, this.sel.row);
    const display = String(this.read('display', this.sel.col, this.sel.row) ?? '');
    this.onSelectionChange?.(ref, display, bar.formula);
    this.dispatchEvent(new CustomEvent('us-selection', {
      detail: { ref, range: this.rangeRef(), display, formula: bar.formula, edit: bar.edit, ghost: bar.ghost },
    }));
    if (this.listBox) this.closeValidationList();
    this.updatePromptTip();
    this.syncChrome();
  }

  /** The formula bar of a cell (the formula in the formula language or the edit text). */
  private barText(col: number, row: number): BarText {
    const e = this.live();
    if (!this.view || this.view.chartsheet || !e) return { formula: '', edit: '', ghost: false };
    try { this.pushSelection(e); return e.cmd('bar_text', col, row).result as BarText; } catch (x) { this.commandFailed('bar_text', x); return { formula: '', edit: '', ghost: false }; }
  }

  /** The formula bar text of the active cell (for an outside formula bar). */
  get activeCellEditText(): string { return this.barText(this.sel.col, this.sel.row).edit; }

  /** The formula bar of the active cell: the formula, the edit text and whether it is spilled (the anchor's formula, in grey). */
  activeCellBarText(): { formula: string; edit: string; ghost: boolean } {
    const b = this.barText(this.sel.col, this.sel.row);
    return { formula: b.formula, edit: b.edit, ghost: b.ghost };
  }

  /** Function autocomplete on an outside formula bar; returns the detach. */
  attachFormulaBar(input: HTMLInputElement): () => void {
    const ac = new FormulaAutocomplete(document.body, () => this.fTag);
    ac.attach(input, true);
    return () => ac.detach();
  }

  /**
   * The current accent from the CSS var `--u-color-primary` (of the page or of the bars' palette, chrome-theme.ts). From
   * `light-dark(a,b)` the light tone (the grid is always light). Fallback: Office green.
   */
  private accent(): string {
    try {
      const cs = getComputedStyle(this);
      const raw = cs.getPropertyValue('--u-color-primary').trim();
      if (!raw) return DEFAULT_ACCENT;
      const ld = raw.match(/^light-dark\(\s*([^,]+),\s*([^)]+)\)$/i);
      if (ld) return ld[1]!.trim();
      return raw;
    } catch { return DEFAULT_ACCENT; }
  }

  // ---- merges: the span of the selection ----

  /** The span of the active cell: its merge, or the cell alone. */
  private selectionSpan(): { firstCol: number; lastCol: number; firstRow: number; lastRow: number } {
    const { col, row } = this.sel;
    const m = this.mergeAt(col, row);
    if (m) return { firstCol: m.firstCol, lastCol: m.lastCol, firstRow: m.firstRow, lastRow: m.lastRow };
    return { firstCol: col, lastCol: col, firstRow: row, lastRow: row };
  }

  /** The origin of the merge that covers (col,row), else (col,row). */
  private snapToMergeOrigin(col: number, row: number): { col: number; row: number } {
    const m = this.mergeAt(col, row);
    if (!m) return { col, row };
    return { col: m.firstCol, row: m.firstRow };
  }

  /** The merge that covers (col,row), if any. */
  private mergeAt(col: number, row: number): { firstCol: number; lastCol: number; firstRow: number; lastRow: number; isOrigin: boolean } | null {
    const v = this.view;
    if (!v || v.merges.size === 0) return null;
    // the spatial index built at the first query (a linear search stalled with thousands of merges)
    if (!v.mergeIndex) {
      const rects: MergeRect[] = [];
      for (const [, range] of v.merges) {
        const [a, b] = range.split(':');
        if (!a || !b) continue;
        try {
          const s = refToRowCol(a), e = refToRowCol(b);
          rects.push({ c1: s.col, r1: s.row, c2: e.col, r2: e.row });
        } catch { /* invalid ref: the merge is ignored */ }
      }
      v.mergeIndex = new MergeIndex(rects);
    }
    const m = v.mergeIndex.at(col, row);
    if (!m) return null;
    return { firstCol: m.c1, lastCol: m.c2, firstRow: m.r1, lastRow: m.r2, isOrigin: col === m.c1 && row === m.r1 };
  }

  // ---- layout helpers (the engine's edges) ----

  private colWidth(col: number): number {
    return col >= 1 && col < this.xs.length ? (this.xs[col] ?? 0) - (this.xs[col - 1] ?? 0) : DEFAULT_COL_W * this.zoom;
  }
  private rowHeight(row: number): number {
    return row >= 1 && row < this.ys.length ? (this.ys[row] ?? 0) - (this.ys[row - 1] ?? 0) : DEFAULT_ROW_H * this.zoom;
  }

  /** Width (px, zoomed) of the frozen columns. */
  private frozenW(): number {
    const v = this.view;
    return v && v.frozenCols > 0 ? (this.xs[v.frozenCols] ?? 0) : 0;
  }
  /** Height (px) of the frozen rows. */
  private frozenH(): number {
    const v = this.view;
    return v && v.frozenRows > 0 ? (this.ys[v.frozenRows] ?? 0) : 0;
  }
  /** Screen X (content coordinates) of the column's left edge. */
  private colX(col: number): number {
    return indexScreenPos(this.xs, col, this.view?.frozenCols ?? 0, this.scrollX);
  }
  /** Screen Y (content coordinates) of the row's top edge. */
  private rowY(row: number): number {
    return indexScreenPos(this.ys, row, this.view?.frozenRows ?? 0, this.scrollY);
  }

  /** Is (px, py) (canvas px) on the fill handle, the square on the bottom-right corner of the selection? */
  private fillHandleAt(px: number, py: number): boolean {
    const r = this.range;
    if (!this.view || this.view.chartsheet || this.editing || this.capture || r.c2 >= MAX_COLS || r.r2 >= MAX_ROWS) return false;
    const hx = HEADER_W + this.colX(r.c2) + ((this.xs[r.c2] ?? 0) - (this.xs[r.c2 - 1] ?? 0));
    const hy = HEADER_H + this.rowY(r.r2) + ((this.ys[r.r2] ?? 0) - (this.ys[r.r2 - 1] ?? 0));
    // a corner scrolled under the frozen panes is hidden there
    const minX = HEADER_W + (r.c2 > this.view.frozenCols ? this.frozenW() : 0);
    const minY = HEADER_H + (r.r2 > this.view.frozenRows ? this.frozenH() : 0);
    if (hx <= minX || hy <= minY || Math.abs(px - hx) > 5 || Math.abs(py - hy) > 5) return false;
    // a filter arrow in the corner keeps its click
    const hit = this.cellAt(Math.max(0, px - HEADER_W), Math.max(0, py - HEADER_H));
    return !(hit && this.filterArrowAt(px, py, hit) !== null);
  }

  /**
   * Dragging the fill handle: the selection grows toward the pointer along the axis it moved out furthest (shown while dragging)
   * and is filled on release; Ctrl held at release swaps a series and a copy. Escape-free: releasing inside the selection does nothing.
   */
  private dragFill(): void {
    const src = { ...this.range };
    const sel = { ...this.sel };
    const corner = { ...this.corner };
    let target = { ...src };
    this.dragSelect((h) => {
      const down = h.row - src.r2, up = src.r1 - h.row, right = h.col - src.c2, left = src.c1 - h.col;
      const vOut = Math.max(down, up, 0), hOut = Math.max(right, left, 0);
      target = { ...src };
      if (vOut > 0 && vOut >= hOut) { if (down > 0) target.r2 = h.row; else target.r1 = h.row; }
      else if (hOut > 0) { if (right > 0) target.c2 = h.col; else target.c1 = h.col; }
      this.range = { ...target };
    }, (ev) => {
      this.range = src;
      this.sel = sel;
      this.corner = corner;
      if (target.c1 === src.c1 && target.c2 === src.c2 && target.r1 === src.r1 && target.r2 === src.r2) { this.emitSelection(); this.paint(); return; }
      const why = this.autoFill(target, { copy: ev.ctrlKey || ev.metaKey });
      if (why && why !== 'error' && why !== 'shape') this.dispatchEvent(new CustomEvent('us-fill-refused', { detail: { why } }));
      if (why) { this.emitSelection(); this.paint(); }
    });
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 800;
    const h = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  private maxScrollX(): number {
    const total = this.xs[this.xs.length - 1] ?? 0;
    return Math.max(0, total - (this.canvas.clientWidth - HEADER_W));
  }
  private maxScrollY(): number {
    const total = this.ys[this.ys.length - 1] ?? 0;
    return Math.max(0, total - (this.canvas.clientHeight - HEADER_H));
  }

  /**
   * Hit test px → cell in CONTENT coordinates (px after the headers, the caller adds no scroll) — the frozen quadrants map
   * directly, the rest adds the scroll (grid-layout.pxToIndex).
   */
  private cellAt(contentX: number, contentY: number): { col: number; row: number } | null {
    const v = this.view;
    if (!v) return null;
    const col = pxToIndex(this.xs, contentX, v.frozenCols, this.scrollX, v.maxCol);
    const row = pxToIndex(this.ys, contentY, v.frozenRows, this.scrollY, v.maxRow);
    if (col === null || row === null) return null;
    return { col, row };
  }

  // ---- events ----

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.shiftKey || e.ctrlKey) {
      this.scrollX = Math.min(this.maxScrollX(), Math.max(0, this.scrollX + e.deltaY));
    } else if (e.deltaX) {
      this.scrollX = Math.min(this.maxScrollX(), Math.max(0, this.scrollX + e.deltaX));
      this.scrollY = Math.min(this.maxScrollY(), Math.max(0, this.scrollY + e.deltaY));
    } else {
      this.scrollY = Math.min(this.maxScrollY(), Math.max(0, this.scrollY + e.deltaY));
    }
    this.repositionEditor();
    this.paint();
  };

  // ---- resizing a column/row by its header ----

  private resizing: {
    kind: 'col' | 'row'; index: number; startClient: number; origPx: number;
  } | null = null;

  /** A header edge under (px,py)? A ±3 px zone on the end edge. */
  private resizeHitAt(px: number, py: number): { kind: 'col' | 'row'; index: number } | null {
    const v = this.view;
    if (!v) return null;
    const tol = 3;
    if (py < HEADER_H && px >= HEADER_W) {
      const col = boundaryAt(this.xs, px - HEADER_W, v.frozenCols, this.scrollX, v.maxCol, tol);
      if (col !== null) return { kind: 'col', index: col };
    } else if (px < HEADER_W && py >= HEADER_H) {
      const row = boundaryAt(this.ys, py - HEADER_H, v.frozenRows, this.scrollY, v.maxRow, tol);
      if (row !== null) return { kind: 'row', index: row };
    }
    return null;
  }

  /**
   * The live preview of a drag (px at zoom 1): the session shows it (the frames, the edges and the size reads) until the drag ends
   * with `resize_drag`.
   */
  private applyResizePreview(kind: 'col' | 'row', index: number, sizePx: number): void {
    const px = Math.max(0, Math.round(sizePx));
    const e = this.live();
    if (!e) return;
    this.dragPreview = { kind, index, px };
    try { e.cmd('preview_size', kind, index, px); } catch (x) { this.commandFailed('preview_size', x); }
    this.recalcGrid(kind === 'col' ? 1 : 2);
    this.repositionEditor();
    this.paint();
  }

  private onResizeDragMove = (e: MouseEvent): void => {
    const rs = this.resizing;
    if (!rs) return;
    const cur = rs.kind === 'col' ? e.clientX : e.clientY;
    const delta = (cur - rs.startClient) / this.zoom;
    this.applyResizePreview(rs.kind, rs.index, rs.origPx + delta);
  };

  private onResizeDragEnd = (): void => {
    const rs = this.resizing;
    if (!rs) return;
    this.resizing = null;
    window.removeEventListener('mousemove', this.onResizeDragMove);
    window.removeEventListener('mouseup', this.onResizeDragEnd);
    const pv = this.dragPreview;
    this.dragPreview = null;
    if (!this.live()) return;
    const px = pv && pv.kind === rs.kind && pv.index === rs.index
      ? pv.px
      : Math.round((rs.kind === 'col' ? this.colWidth(rs.index) : this.rowHeight(rs.index)) / this.zoom);
    this.route('resize_drag', [rs.kind, rs.index, px], { structural: true, kind: 'resize' });
  };

  private onMouseDown = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    this.canvas.focus();
    // a header edge → start a resize drag
    const rh = this.resizeHitAt(px, py);
    if (rh) {
      e.preventDefault();
      const origPx = (rh.kind === 'col' ? this.colWidth(rh.index) : this.rowHeight(rh.index)) / this.zoom;
      this.resizing = {
        kind: rh.kind, index: rh.index,
        startClient: rh.kind === 'col' ? e.clientX : e.clientY,
        origPx,
      };
      window.addEventListener('mousemove', this.onResizeDragMove);
      window.addEventListener('mouseup', this.onResizeDragEnd);
      return;
    }
    const v = this.view;
    if (!v) return;
    if (e.button > 0) {
      // right button outside the selection: selects the cell (the context menu acts on it, as in Excel)
      if (e.button === 2 && px >= HEADER_W && py >= HEADER_H) {
        const h = this.cellAt(px - HEADER_W, py - HEADER_H);
        const r = this.range;
        if (h && (h.col < r.c1 || h.col > r.c2 || h.row < r.r1 || h.row > r.r2)) {
          if (this.editing && !this.commitEdit()) return;
          this.activate(h.col, h.row);
          this.emitSelection();
          this.paint();
        }
      }
      return;
    }
    if (this.editing && !this.commitEdit()) return;
    // headers: the corner = all; a letter = columns; a number = rows (Shift extends, dragging too)
    if (px < HEADER_W && py < HEADER_H) { this.selectAll(); return; }
    if (py < HEADER_H || px < HEADER_W) {
      const isCol = py < HEADER_H;
      const hit = this.cellAt(Math.max(0, px - HEADER_W), Math.max(0, py - HEADER_H));
      if (!hit) return;
      const at = (h: { col: number; row: number }): void => {
        if (isCol) this.selectLines('cols', e.shiftKey ? this.sel.col : h.col, h.col);
        else this.selectLines('rows', e.shiftKey ? this.sel.row : h.row, h.row);
      };
      const first = { ...hit };
      at(first);
      this.emitSelection();
      this.paint();
      this.dragSelect((h) => {
        if (isCol) this.selectLines('cols', e.shiftKey ? this.sel.col : first.col, h.col);
        else this.selectLines('rows', e.shiftKey ? this.sel.row : first.row, h.row);
      }, this.paintSelection);
      return;
    }
    if (!e.shiftKey && this.fillHandleAt(px, py)) { e.preventDefault(); this.fillGrab = true; this.dragFill(); return; }
    // the list dropdown beside the active cell
    if (!e.shiftKey && this.listArrowAt(px, py)) { e.preventDefault(); this.openValidationList(); return; }
    const hit = this.cellAt(px - HEADER_W, py - HEADER_H);
    if (!hit) return;
    // a filter arrow opens its menu (the chrome listens), the selection stays
    const arrow = e.shiftKey ? null : this.filterArrowAt(px, py, hit);
    if (arrow !== null) {
      const box = this.canvas.getBoundingClientRect();
      const x = box.left + HEADER_W + this.colX(arrow) + ((this.xs[arrow] ?? 0) - (this.xs[arrow - 1] ?? 0));
      const y = box.top + HEADER_H + this.rowY(hit.row) + ((this.ys[hit.row] ?? 0) - (this.ys[hit.row - 1] ?? 0));
      this.dispatchEvent(new CustomEvent('us-filter-menu', { detail: { col: arrow, x, y } }));
      return;
    }
    // a click inside a merge → the active cell is its origin; Shift+click extends
    if (e.shiftKey) this.extendTo(hit.col, hit.row);
    else this.activate(hit.col, hit.row);
    this.emitSelection();
    this.paint();
    this.dragSelect((h) => this.extendTo(h.col, h.row), this.paintSelection);
  };

  /** Dragging with the button down extends the selection (scrolls at the edges). */
  private dragSelect(onCell: (h: { col: number; row: number }) => void, onEnd?: (ev: MouseEvent) => void): void {
    const move = (ev: MouseEvent): void => {
      const r = this.canvas.getBoundingClientRect();
      const x = ev.clientX - r.left, y = ev.clientY - r.top;
      // outside the data area: one scroll step in that direction
      const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
      if (x > W - 8) this.scrollX = Math.min(this.maxScrollX(), this.scrollX + 20);
      else if (x < HEADER_W && this.scrollX > 0) this.scrollX = Math.max(0, this.scrollX - 20);
      if (y > H - 8) this.scrollY = Math.min(this.maxScrollY(), this.scrollY + 20);
      else if (y < HEADER_H && this.scrollY > 0) this.scrollY = Math.max(0, this.scrollY - 20);
      const h = this.cellAt(Math.min(Math.max(0, x - HEADER_W), W - HEADER_W - 1), Math.min(Math.max(0, y - HEADER_H), H - HEADER_H - 1));
      if (!h) return;
      onCell(h);
      this.emitSelection();
      this.paint();
    };
    const up = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      onEnd?.(ev);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  /** A simple click follows a hyperlink (as the reference app). */
  private onClick = (e: MouseEvent): void => {
    // the click that ends a grab of the fill handle follows no link
    const grab = this.fillGrab;
    this.fillGrab = false;
    if (grab || e.detail > 1) return; // the 2nd click of a double click → the dblclick acts
    const v = this.view;
    if (!v || v.hyperlinkAt.size === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < HEADER_W || py < HEADER_H) return;
    const hit = this.cellAt(px - HEADER_W, py - HEADER_H);
    if (!hit) return;
    // a hyperlink covers the whole merge, not only its anchor cell
    const o = this.snapToMergeOrigin(hit.col, hit.row);
    const hl = v.hyperlinkAt.get(`${o.col},${o.row}`);
    if (hl) this.followHyperlink(hl);
  };

  /** Cursor: resize on the header edges, pointer over a hyperlink, cell elsewhere. */
  private onMouseMove = (e: MouseEvent): void => {
    if (this.resizing) return; // during the drag the cursor is the OS's
    const v = this.view;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    let cursor = 'cell';
    let overComment: string | null = null;
    const rh = v ? this.resizeHitAt(px, py) : null;
    if (rh) {
      cursor = rh.kind === 'col' ? 'col-resize' : 'row-resize';
    } else if (this.fillHandleAt(px, py)) {
      cursor = 'crosshair';
    } else if (v && px >= HEADER_W && py >= HEADER_H) {
      const hit = this.cellAt(px - HEADER_W, py - HEADER_H);
      if (hit) {
        const o = this.snapToMergeOrigin(hit.col, hit.row);
        if (v.hyperlinkAt.size > 0 && v.hyperlinkAt.has(`${o.col},${o.row}`)) cursor = 'pointer';
        if (v.commentAt.size > 0 && v.commentAt.has(`${o.col},${o.row}`)) overComment = `${o.col},${o.row}`;
      }
    }
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
    // the comment tooltip (the yellow note of the reference app) on hover
    if (overComment) this.showCommentTip(overComment, px, py);
    else this.hideCommentTip();
  };

  /** The SINGLE font resolver of the apps (shared/fonts): host, Local Font Access, installed by name, open substitutes, default. */
  private readonly fontResolver = FontResolver.shared();
  private unsubscribeFonts: (() => void) | null = null;

  /** The floating note of a comment: the author in bold + the text, by the cursor. */
  private showCommentTip(key: string, px: number, py: number): void {
    const c = this.view?.commentAt.get(key);
    if (!c) { this.hideCommentTip(); return; }
    if (!this.commentTip) {
      this.commentTip = document.createElement('div');
      this.commentTip.style.cssText =
        'position:absolute;z-index:30;max-width:280px;padding:6px 8px;' +
        'background:#FFFFE1;border:1px solid #A0A0A0;box-shadow:2px 2px 5px rgba(0,0,0,.3);' +
        "font:12px 'Segoe UI', Tahoma, sans-serif;color:#1f1f1f;pointer-events:none;white-space:pre-wrap;";
      this.wrap.appendChild(this.commentTip);
    }
    if (this.commentTipKey !== key) {
      this.commentTip.replaceChildren();
      if (c.author) {
        const b = document.createElement('b');
        b.textContent = c.author + ':';
        this.commentTip.appendChild(b);
        this.commentTip.appendChild(document.createElement('br'));
      }
      this.commentTip.appendChild(document.createTextNode(c.text));
      this.commentTipKey = key;
    }
    this.commentTip.style.left = `${px + 14}px`;
    this.commentTip.style.top = `${py + 16}px`;
    this.commentTip.style.display = 'block';
  }

  private hideCommentTip(): void {
    if (this.commentTip) { this.commentTip.style.display = 'none'; this.commentTipKey = ''; }
  }

  /**
   * Follows a hyperlink with Write's rule: the cancelable `us-link-click` first (`detail: { ref, address, location }`; the host may
   * handle any scheme); not cancelled → an `http:`, `https:` or `mailto:` address opens in a new window (`noopener,noreferrer`),
   * other schemes go to the host's `openLink` (none: they do not open); an internal location ("Sheet!A1") selects that sheet and cell.
   */
  private followHyperlink(hl: SheetLink): void {
    const detail = { ref: hl.ref, address: hl.target ?? null, location: hl.location ?? null };
    if (!this.dispatchEvent(new CustomEvent('us-link-click', { detail, cancelable: true }))) return;
    if (hl.target) {
      const target = hl.target.trim();
      if (SAFE_LINK.test(target)) window.open(target, '_blank', 'noopener,noreferrer');
      else if (target) {
        // file:, paths, registered protocols: the host's openLink (desktop: Word's hyperlink security notice), else nothing
        const host = this.host;
        try { if (host?.openLink) void Promise.resolve(host.openLink(target)).catch(() => undefined); } catch { /* host error */ }
      }
      return;
    }
    if (!hl.location) return;
    const m = /^(?:'([^']+)'|([^!]+))!(.+)$/.exec(hl.location);
    const sheetName = m ? (m[1] ?? m[2] ?? '') : '';
    const refPart = m ? (m[3] ?? 'A1') : hl.location;
    const ref = (refPart.split(':')[0] ?? 'A1').replace(/\$/g, '');
    if (sheetName) {
      const idx = this.sheetNames.findIndex((s) => s === sheetName);
      if (idx >= 0) this.selectSheet(idx);
    }
    try { this.goToRef(ref); } catch { /* an invalid ref in the location */ }
  }

  private onDblClick = (e: MouseEvent): void => {
    // a double click on a column header edge = autofit (as Excel)
    const rect = this.canvas.getBoundingClientRect();
    const rh = this.resizeHitAt(e.clientX - rect.left, e.clientY - rect.top);
    if (rh) {
      if (rh.kind === 'col' && this.live()) { this.provideAutofit([rh.index]); this.route('autofit_cols', [String(rh.index)], { structural: true, kind: 'resize' }); }
      return;
    }
    // a double click on the fill handle fills down beside the data
    if (this.fillHandleAt(e.clientX - rect.left, e.clientY - rect.top)) {
      const why = this.autoFillDown();
      if (why && why !== 'error' && why !== 'shape') this.dispatchEvent(new CustomEvent('us-fill-refused', { detail: { why } }));
      return;
    }
    // Excel: a double click on the active cell edits it with its content (caret at the end, no selection)
    this.beginEdit(this.sel.col, this.sel.row, undefined, true);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const v = this.view;
    if (!v) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    // Escape ends the Format Painter
    if (k === 'Escape' && this.painterMode !== 'off' && !this.editing) {
      e.preventDefault();
      this.cancelFormatPainter();
      return;
    }
    // Alt+Down opens the list of a cell with a list validation (Excel)
    if (e.altKey && !ctrl && k === 'ArrowDown' && !this.editing && this.activeHasList()) {
      e.preventDefault();
      this.openValidationList();
      return;
    }

    // ── Excel's editing shortcuts that belong to the grid (the bars handle formatting/file) ──
    if (ctrl && !e.altKey) {
      const key = k.length === 1 ? k.toLowerCase() : k;
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
      if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); this.redo(); return; }
      if (key === 'a' && !e.shiftKey) { e.preventDefault(); this.selectAll(); return; }
      if (key === ' ' || e.code === 'Space') { e.preventDefault(); this.selectLines('cols', this.range.c1, this.range.c2); this.emitSelection(); this.paint(); return; }
      if (key === 'PageDown' || key === 'PageUp') {
        e.preventDefault();
        const n = this.views.length;
        if (n > 1) this.selectSheet((this.sheetIndex + (key === 'PageDown' ? 1 : n - 1)) % n);
        return;
      }
      if (key === 'Home' || key === 'End') {
        e.preventDefault();
        const end = key === 'End' ? this.lastUsedCell() : { col: 1, row: 1 };
        if (e.shiftKey) this.extendTo(end.col, end.row); else this.activate(end.col, end.row);
        this.ensureVisible(e.shiftKey ? this.corner : this.sel);
        this.emitSelection(); this.paint();
        return;
      }
    }
    if (e.shiftKey && !ctrl && (k === ' ' || e.code === 'Space') && !e.altKey) {
      e.preventDefault();
      this.selectLines('rows', this.range.r1, this.range.r2);
      this.emitSelection(); this.paint();
      return;
    }

    // ── editing keys (only when NOT editing) ──
    if (k === 'F2' || k === 'Enter') {
      e.preventDefault();
      this.beginEdit(this.sel.col, this.sel.row, undefined, true);
      return;
    }
    if (k === 'Delete' || k === 'Backspace') {
      e.preventDefault();
      if (this.isRange()) { this.clear('contents'); return; }
      this.route('delete', [], { kind: 'edit' });
      return;
    }
    // direct typing (1 printable character): starts editing, replacing the content (no Ctrl/Alt/Meta)
    if (k.length === 1 && !ctrl && !e.altKey) {
      e.preventDefault();
      this.beginEdit(this.sel.col, this.sel.row, k, false);
      return;
    }
    // Tab / Shift+Tab outside the editor: moves along the row (as Excel)
    if (k === 'Tab' && !ctrl && !e.altKey) {
      e.preventDefault();
      const span = this.selectionSpan();
      const col = e.shiftKey ? Math.max(1, span.firstCol - 1) : Math.min(v.maxCol, span.lastCol + 1);
      this.activate(col, span.firstRow);
      this.ensureVisible();
      this.emitSelection(); this.paint();
      return;
    }

    // Shift: extends by the opposite corner; Ctrl: to the edge of the data (Ctrl+arrows)
    if (e.shiftKey && /^(Arrow|Page|Home$|End$)/.test(k)) {
      let { col, row } = this.corner;
      switch (k) {
        case 'ArrowLeft': col = ctrl ? this.dataEdge(col, row, -1, 0).col : Math.max(1, col - 1); break;
        case 'ArrowRight': col = ctrl ? this.dataEdge(col, row, 1, 0).col : Math.min(v.maxCol, col + 1); break;
        case 'ArrowUp': row = ctrl ? this.dataEdge(col, row, 0, -1).row : Math.max(1, row - 1); break;
        case 'ArrowDown': row = ctrl ? this.dataEdge(col, row, 0, 1).row : Math.min(v.maxRow, row + 1); break;
        case 'Home': col = 1; break;
        case 'End': col = v.maxCol; break;
        case 'PageDown': row = Math.min(v.maxRow, row + 10); break;
        case 'PageUp': row = Math.max(1, row - 10); break;
        default: return;
      }
      e.preventDefault();
      this.extendTo(col, row);
      this.ensureVisible(this.corner);
      this.emitSelection();
      this.paint();
      return;
    }

    // the starting point: from a merge we leave by its EDGE (to the real neighbour, never into a covered cell)
    const span = this.selectionSpan();
    let col = this.sel.col, row = this.sel.row;
    switch (k) {
      case 'ArrowLeft':  if (ctrl) ({ col, row } = this.dataEdge(span.firstCol, span.firstRow, -1, 0)); else { col = Math.max(1, span.firstCol - 1); row = span.firstRow; } break;
      case 'ArrowRight': if (ctrl) ({ col, row } = this.dataEdge(span.lastCol, span.firstRow, 1, 0)); else { col = Math.min(v.maxCol, span.lastCol + 1); row = span.firstRow; } break;
      case 'ArrowUp':    if (ctrl) ({ col, row } = this.dataEdge(span.firstCol, span.firstRow, 0, -1)); else { row = Math.max(1, span.firstRow - 1); col = span.firstCol; } break;
      case 'ArrowDown':  if (ctrl) ({ col, row } = this.dataEdge(span.firstCol, span.lastRow, 0, 1)); else { row = Math.min(v.maxRow, span.lastRow + 1); col = span.firstCol; } break;
      case 'Home':       col = 1; break;
      case 'End':        col = v.maxCol; break;
      case 'PageDown':   row = Math.min(v.maxRow, row + 10); break;
      case 'PageUp':     row = Math.max(1, row - 10); break;
      default: return;
    }
    e.preventDefault();
    // landing inside another merge snaps to its origin (active = origin)
    this.activate(col, row);
    this.ensureVisible();
    this.emitSelection();
    this.paint();
  };

  // ───────────────────────── RANGE SELECTION ─────────────────────────

  /** Makes (col,row) the active cell — the merge origin — and the selection only it. */
  private activate(col: number, row: number): void {
    this.sel = this.snapToMergeOrigin(col, row);
    this.corner = { ...this.sel };
    this.range = this.expandMerges({ c1: this.sel.col, r1: this.sel.row, c2: this.sel.col, r2: this.sel.row });
  }

  /** Extends the selection from the active cell to (col,row) — Shift+click, Shift+arrows, drag. */
  private extendTo(col: number, row: number): void {
    this.corner = { col, row };
    const s = this.sel;
    this.range = this.expandMerges({ c1: Math.min(s.col, col), r1: Math.min(s.row, row), c2: Math.max(s.col, col), r2: Math.max(s.row, row) });
  }

  /** Grows the rectangle until it holds whole the merges it touches (as Excel). */
  private expandMerges(r: { c1: number; r1: number; c2: number; r2: number }): { c1: number; r1: number; c2: number; r2: number } {
    const v = this.view;
    if (!v || v.merges.size === 0 || r.r2 >= MAX_ROWS || r.c2 >= MAX_COLS) return r;
    const out = { ...r };
    for (let grew = true, guard = 0; grew && guard < 50; guard++) {
      grew = false;
      for (const range of v.merges.values()) {
        const m = parseRange(range);
        if (!m || m.c2 < out.c1 || m.c1 > out.c2 || m.r2 < out.r1 || m.r1 > out.r2) continue;
        if (m.c1 < out.c1) { out.c1 = m.c1; grew = true; }
        if (m.r1 < out.r1) { out.r1 = m.r1; grew = true; }
        if (m.c2 > out.c2) { out.c2 = m.c2; grew = true; }
        if (m.r2 > out.r2) { out.r2 = m.r2; grew = true; }
      }
    }
    return out;
  }

  /** Whole columns (or rows) from `a` to `b` — a header click, Ctrl/Shift+Space. */
  private selectLines(kind: 'cols' | 'rows', a: number, b: number): void {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (kind === 'cols') {
      if (this.sel.col < lo || this.sel.col > hi) this.sel = { col: a, row: this.sel.row };
      this.corner = { col: b, row: MAX_ROWS };
      this.range = { c1: lo, r1: 1, c2: hi, r2: MAX_ROWS };
    } else {
      if (this.sel.row < lo || this.sel.row > hi) this.sel = { col: this.sel.col, row: a };
      this.corner = { col: MAX_COLS, row: b };
      this.range = { c1: 1, r1: lo, c2: MAX_COLS, r2: hi };
    }
  }

  /** Select All (Ctrl+A, the headers' corner). The active cell stays. */
  selectAll(): void {
    if (!this.view) return;
    if (this.editing && !this.commitEdit()) return;
    this.range = { c1: 1, r1: 1, c2: MAX_COLS, r2: MAX_ROWS };
    this.corner = { col: MAX_COLS, row: MAX_ROWS };
    this.emitSelection();
    this.paint();
  }

  /** The selection holds more than one cell (a lone merge is one)? */
  private isRange(): boolean {
    const r = this.range, m = this.selectionSpan();
    return !(r.c1 === m.firstCol && r.c2 === m.lastCol && r.r1 === m.firstRow && r.r2 === m.lastRow);
  }

  /** The selected range in A1 ("B2", "A1:C5", "C:C", "3:4"). */
  private rangeRef(r = this.range): string {
    const wholeCols = r.r1 === 1 && r.r2 >= MAX_ROWS, wholeRows = r.c1 === 1 && r.c2 >= MAX_COLS;
    if (wholeCols && wholeRows) return `A1:${colLetters(MAX_COLS)}${MAX_ROWS}`;
    if (wholeCols) return `${colLetters(r.c1)}:${colLetters(r.c2)}`;
    if (wholeRows) return `${r.r1}:${r.r2}`;
    const a = rowColToRef(r.c1, r.r1), b = rowColToRef(r.c2, r.r2);
    return a === b ? a : `${a}:${b}`;
  }

  /**
   * The selection: the sheet, the active cell and the range (1-based, inclusive; whole columns go to row 1048576, whole rows to
   * column XFD).
   */
  getSelection(): { sheet: number; ref: string; range: string; col: number; row: number; c1: number; r1: number; c2: number; r2: number } {
    const r = this.range;
    return { sheet: this.sheetIndex, ref: rowColToRef(this.sel.col, this.sel.row), range: this.rangeRef(), col: this.sel.col, row: this.sel.row, ...r };
  }

  /** Selects a range in A1 ("B2:D8", "C:C", "3:5", "Plan2!A1"); the active cell is the first. */
  selectRange(ref: string): void {
    const m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(ref.trim());
    if (m) {
      const name = (m[1] ?? m[2] ?? '').replace(/''/g, "'");
      const idx = this.sheetNames.findIndex((s) => s.toLowerCase() === name.toLowerCase());
      if (idx < 0) throw new Error(`no such sheet: ${name}`);
      this.selectSheet(idx);
      ref = m[3]!;
    }
    const rg = parseRange(ref.replace(/\$/g, '').toUpperCase());
    if (!rg) throw new Error(`invalid reference: ${ref}`);
    if (this.editing) this.commitEdit();
    this.activate(rg.c1 === 0 ? 1 : rg.c1, rg.r1 === 0 ? 1 : rg.r1);
    if (rg.r1 === 0) this.selectLines('cols', rg.c1, rg.c2);
    else if (rg.c1 === 0) this.selectLines('rows', rg.r1, rg.r2);
    else if (rg.c2 !== rg.c1 || rg.r2 !== rg.r1) this.extendTo(rg.c2, rg.r2);
    this.ensureVisible();
    this.emitSelection();
    this.paint();
  }

  /** Ctrl+arrow: to the edge of the data region in the direction (or the end of the grid). */
  private dataEdge(col: number, row: number, dc: number, dr: number): { col: number; row: number } {
    const v = this.view!;
    const e = this.read('data_edge', col, row, dc, dr, v.maxCol, v.maxRow) as [number, number] | undefined;
    return e ? { col: e[0], row: e[1] } : { col, row };
  }

  /** The last used cell of the sheet (Ctrl+End). */
  private lastUsedCell(): { col: number; row: number } {
    const e = this.read('last_cell') as [number, number] | undefined;
    return e ? { col: e[0], row: e[1] } : { col: 1, row: 1 };
  }

  /**
   * The status-bar statistics of the selection (as Excel): `count` = non-empty cells, `numericCount` = with a number, and the
   * sum/average/minimum/maximum of the numbers (undefined without numbers).
   */
  selectionStats(): { cells: number; count: number; numericCount: number; sum?: number; average?: number; min?: number; max?: number } {
    const r = this.range;
    const cells = (Math.min(r.c2, MAX_COLS) - r.c1 + 1) * (Math.min(r.r2, MAX_ROWS) - r.r1 + 1);
    return (this.read('stats') as ReturnType<UniversalSheetElement['selectionStats']> | undefined) ?? { cells, count: 0, numericCount: 0 };
  }

  /** The text of a number for the status bar, in the active cell's format (as Excel). */
  formatStat(n: number): string { return String(this.read('format_stat', n) ?? ''); }

  // ───────────────────────── UNDO / REDO ─────────────────────────

  /** The label of the next Undo/Redo (the tooltip), or null. */
  get undoLabel(): string | null { return this.stateOrNull()?.undoLabel ?? null; }
  get redoLabel(): string | null { return this.stateOrNull()?.redoLabel ?? null; }
  canUndo(): boolean { return this.stateOrNull()?.canUndo ?? false; }
  canRedo(): boolean { return this.stateOrNull()?.canRedo ?? false; }

  /** The state of the session (null before `ready`). */
  private stateOrNull(): SheetEditState | null {
    const e = this.live();
    if (!e) return null;
    try { return e.state(); } catch (x) { this.commandFailed('state', x); return null; }
  }

  /** Undoes the last change (Ctrl+Z): content, formatting, sizes, merges, panes… (false before `ready`). */
  undo(): boolean {
    if (this.editing) { this.cancelEdit(); return true; }
    if (!this.live()) return false;
    const label = this.stateOrNull()?.undoLabel ?? '';
    const r = this.route('undo', [], { select: false, kind: 'undo', structural: UniversalSheetElement.STRUCT_LABELS.has(label) });
    return r ? r.result as boolean : false;
  }

  /** Redoes what was undone (Ctrl+Y) (false before `ready`). */
  redo(): boolean {
    if (!this.live()) return false;
    const label = this.stateOrNull()?.redoLabel ?? '';
    const r = this.route('redo', [], { select: false, kind: 'redo', structural: UniversalSheetElement.STRUCT_LABELS.has(label) });
    return r ? r.result as boolean : false;
  }

  // ───────────────────────── "CHANGED" STATE ─────────────────────────

  private changePending: string | null = null;

  /** Changed since the load (or since `setDirty(false)`, which the host calls after saving)? */
  isDirty(): boolean { return this.stateOrNull()?.dirty ?? false; }
  /** Marks the workbook changed or saved (nothing before `ready`: a new workbook is not changed). */
  setDirty(v: boolean): void {
    const e = this.live();
    if (e) { try { this.rustState = e.cmd('set_dirty', v ? 1 : 0).state; } catch (x) { this.commandFailed('set_dirty', x); } }
    this.syncChrome();
  }

  /** The model changed: tell the bars and the host (`us-change`, once per task). */
  private changed(kind: string): void {
    if (this.changePending !== null) return;
    this.changePending = kind;
    queueMicrotask(() => {
      const k = this.changePending ?? kind;
      this.changePending = null;
      this.dispatchEvent(new CustomEvent('us-change', { detail: { kind: k } }));
      this.syncChrome();
    });
  }

  // ───────────────────────── FILE ─────────────────────────

  /**
   * A blank workbook (File › New): one sheet, Normal font Aptos Narrow 11. With an open workbook the session replaces it (one undo
   * history); before one, a new session opens (the promise of `ready`).
   */
  newWorkbook(): Promise<void> {
    if (this.live()) {
      this.fileName = undefined;
      if (this.editing) this.cancelEdit();
      this.route('new_workbook', [], { select: false, structural: true, kind: 'new' });
      this.endPainter();
      this.recoveredParts = [];
      reportRecovery(this, [], 'us-text-recovered');
      // a new workbook in the element (the bars rename the title on it), as a load
      this.dispatchEvent(new CustomEvent('us-load', { detail: { reload: this.reloading } }));
      return Promise.resolve();
    }
    this.fileName = undefined;
    return this.loadXlsx(new Uint8Array(0));
  }

  /** The index of the active sheet. */
  get activeSheet(): number { return this.sheetIndex; }

  /** The workbook's Normal font (style 0) — the one of the column widths and of the exported PDF. */
  get defaultFontName(): string { return this.normalFont[0]; }

  /** Repaints the grid (e.g. the page's accent changed). */
  repaint(): void { this.paint(); }

  /** Focus on the grid (typing goes to the active cell). */
  override focus(options?: FocusOptions): void { this.canvas.focus(options); }

  /** The zoom (0.4–3). */
  getZoom(): number { return this.zoom; }

  /** Inserts a new (empty) sheet at the end and selects it — Insert › Sheet. Returns the name given. Throws before `ready`. */
  addSheet(name?: string): string {
    const r = this.route('add_sheet', [name ?? ''], { structural: true, kind: 'sheet' });
    if (!r) throw new Error('universal-sheet: addSheet failed');
    return r.result as string;
  }

  /** Recalculates the whole workbook (Formulas › Calculate Now, F9). */
  recalculate(): void { this.route('recalc', [], { kind: 'recalc' }); }

  /** The function names in the formula language (Insert Function). */
  getFunctionNames(): string[] {
    return functionNames(this.fTag.lang).map((f) => f.name);
  }

  /** Starts editing the active cell with `=FUNCTION(` (Insert Function). */
  insertFunction(name: string): void {
    if (!this.view) return;
    this.beginEdit(this.sel.col, this.sel.row, `=${name}(`, false);
  }

  /**
   * AutoSum (Σ, Alt+=) with SUM/AVERAGE/COUNT/MAX/MIN: one cell → the formula over the numbers just above (or to the left), being
   * edited, as Excel; a range → the result of each column in the cell below it.
   */
  autoSum(fn: 'SUM' | 'AVERAGE' | 'COUNT' | 'MAX' | 'MIN' = 'SUM'): void {
    const r = this.route('autosum', [fn], { kind: 'edit' });
    if (r && typeof r.result === 'string') {
      try { this.live()?.cmd('cancel'); } catch (x) { this.commandFailed('cancel', x); }
      this.beginEdit(this.sel.col, this.sel.row, r.result, false);
    }
  }

  // ───────────────────────── CLEAR / FILL / COPY ─────────────────────────

  /** Clear (Home › Editing): the contents, the formats or everything of the selection. */
  clear(what: 'contents' | 'formats' | 'all' = 'contents'): void {
    this.route('clear', [what], { kind: what === 'contents' ? 'clearContents' : what === 'formats' ? 'clearFormats' : 'clearAll' });
  }

  /** Fill Down (Ctrl+D) / Right (Ctrl+R): copies the first row/column (or the neighbour, for one) adjusting the formulas. */
  fill(dir: 'down' | 'right'): void {
    this.route(dir === 'down' ? 'fill_down' : 'fill_right', [], { kind: 'fill' });
  }

  /**
   * AutoFill, the fill handle: fills `target`, which extends the selection down, up, right or left, from the selection as Excel
   * does (copies, number and date series, month and weekday names, text ending in a number; formulas shifted). `copy` (Ctrl
   * held) swaps a series and a copy. The selection becomes `target`. Null when filled, or why nothing changed.
   */
  autoFill(target: SheetRange, o: { copy?: boolean } = {}): FillRefusal | null {
    return this.fillOp('auto_fill', [UniversalSheetElement.rectArg(target), o.copy ? 1 : 0]);
  }

  /** The double click on the fill handle: fills the selection down as far as the column beside it holds data. */
  autoFillDown(): FillRefusal | null {
    return this.fillOp('auto_fill_down', []);
  }

  /** An AutoFill command: the change (and its `us-change`) only when cells were filled. */
  private fillOp(op: string, args: unknown[]): FillRefusal | null {
    const r = this.route(op, args);
    if (!r) return 'error';
    if (r.result !== 'ok') return r.result === 'none' ? null : (r.result as FillRefusal);
    this.refresh(false);
    this.changed('fill');
    this.paint();
    return null;
  }

  /**
   * Copy (Ctrl+C): the text of the selection (the shown values, tab-separated, as Excel puts it on the clipboard) and the internal
   * copy, which pasted here brings formulas (adjusted) and formats.
   */
  copy(cut = false): string {
    const r = this.route(cut ? 'cut' : 'copy', []);
    return (r?.result as string | undefined) ?? '';
  }

  /** Cut (Ctrl+X): as copy; pasting MOVES the content (formulas unchanged). */
  cut(): string { return this.copy(true); }

  /**
   * Paste (Ctrl+V) at the active cell. Without `text` (or with the text of the last copy from here): the internal copy, with
   * adjusted formulas and the formats; `valuesOnly` pastes only the values. Outside text: lines and tabs become cells, as typed.
   */
  paste(text?: string, opts: { valuesOnly?: boolean } = {}): void {
    this.route('paste', text === undefined ? [opts.valuesOnly ? 1 : 0] : [opts.valuesOnly ? 1 : 0, text], { kind: 'paste' });
  }

  /** Is there an internal copy to paste? */
  get hasClipboard(): boolean { return !!this.stateOrNull()?.clip; }

  /** The internal copy as Paste Special sees it: one is held, it was a Cut, the Format Painter holds formats. */
  getClipState(): { has: boolean; cut: boolean; painter: boolean } {
    const r = this.read('clip_state') as { has: boolean; cut: boolean; painter: boolean } | undefined;
    return r ?? { has: false, cut: false, painter: false };
  }

  /**
   * Paste Special (Ctrl+Alt+V) of the last Copy made here: what is pasted, an operation with the destination's values, Skip blanks,
   * Transpose. One copy at the selection's top-left, or tiled over a selection that holds a whole number of copies. One undo step.
   */
  pasteSpecial(o: PasteSpecialOptions): 'ok' | 'same' | PasteRefusal {
    const flags = [o.skipBlanks, o.transpose].map((b) => (b ? '1' : '0')).join('');
    const r = this.route('paste_special', [o.what, o.operation ?? 'none', flags], { structural: true, kind: 'paste' });
    return r ? (r.result as 'ok' | 'same' | PasteRefusal) : 'error';
  }

  /** Paste Link: formulas pointing at the copied cells (`=$A$1` for one cell, relative references for a range). */
  pasteLink(): 'ok' | 'same' | PasteRefusal {
    const r = this.route('paste_link', [], { kind: 'paste' });
    return r ? (r.result as 'ok' | 'same' | PasteRefusal) : 'error';
  }

  /**
   * Format Painter: the selection's formats are picked and painted on the next selection made with the mouse (`lock`: on every one,
   * until Escape or {@link cancelFormatPainter}, as a double click in Excel).
   */
  formatPainter(lock = false): boolean {
    // picking changes nothing in the workbook (no `us-change`)
    const r = this.route('painter_pick', []);
    if (r?.result !== 'ok') return false;
    this.painterMode = lock ? 'locked' : 'once';
    this.canvas.style.cursor = 'copy';
    this.dispatchEvent(new CustomEvent('us-painter', { detail: { active: true, locked: lock } }));
    return true;
  }

  /** Ends the Format Painter. */
  cancelFormatPainter(): void {
    if (this.painterMode === 'off') return;
    this.live()?.cmd('painter_clear');
    this.endPainter();
  }

  /** The element's side of the Format Painter turned off (the session's is already gone after a load). */
  private endPainter(): void {
    if (this.painterMode === 'off') return;
    this.painterMode = 'off';
    this.canvas.style.cursor = '';
    this.dispatchEvent(new CustomEvent('us-painter', { detail: { active: false, locked: false } }));
  }

  /** The Format Painter is on (`locked`: it stays on after painting). */
  get formatPainterMode(): 'off' | 'once' | 'locked' { return this.painterMode; }

  private painterMode: 'off' | 'once' | 'locked' = 'off';

  /** A mouse selection ended: the Format Painter, when on, paints it. */
  private paintSelection = (): void => {
    if (this.painterMode === 'off') return;
    // only a paint that changed something is a change
    const r = this.route('painter_apply', []);
    if (r?.result === 'ok') {
      this.refresh(false);
      this.changed('format');
      this.paint();
    }
    if (this.painterMode === 'once') this.cancelFormatPainter();
  };

  private onCopyEvent = (e: ClipboardEvent): void => {
    if (this.editing || !this.view) return;
    e.preventDefault();
    e.clipboardData?.setData('text/plain', this.copy(e.type === 'cut'));
    if (e.type === 'cut') this.paint();
  };

  private onPasteEvent = (e: ClipboardEvent): void => {
    if (this.editing || !this.view) return;
    e.preventDefault();
    this.paste(e.clipboardData?.getData('text/plain') ?? '');
  };

  // ───────────────────────── FORMAT ─────────────────────────

  /**
   * The format of the active cell (the bars' checked buttons): font, fill, alignment, wrap, number format and whether it is
   * merged. Before `ready`: the defaults.
   */
  getCellFormat(): {
    bold: boolean; italic: boolean; underline: boolean; strike: boolean; fontName: string; fontSize: number; color?: string;
    fill?: string; horizontal?: string; vertical?: string; wrap: boolean; indent: number; rotation: number; numFmtCode: string; merged: boolean;
    /** Format Cells › Protection: the cell is locked (the default) / its formula is hidden, once the sheet is protected */
    locked: boolean; hidden: boolean;
  } {
    const f = this.read('cell_format') as Record<string, unknown> | undefined;
    if (!f) return { bold: false, italic: false, underline: false, strike: false, fontName: this.normalFont[0], fontSize: this.normalFont[1], wrap: false, indent: 0, rotation: 0, numFmtCode: 'General', merged: false, locked: true, hidden: false };
    const out = { ...f } as Record<string, unknown>;
    for (const k of ['color', 'fill', 'horizontal', 'vertical']) if (out[k] === null) delete out[k];
    return out as ReturnType<UniversalSheetElement['getCellFormat']>;
  }

  /**
   * Formats the selection at once (one Undo step): font, fill (`#RRGGBB`; null = none), borders, alignment and number format (an
   * item of the list, `{ code }` or `{ id, code }`).
   */
  setFormat(change: SheetFormatChange): void {
    this.route('format', UniversalSheetElement.formatArgs(change), { kind: 'format' });
  }

  /** The workbook's properties (docProps/core.xml and app.xml) and the sheet names. */
  getProperties(): { title?: string; subject?: string; creator?: string; lastModifiedBy?: string; created?: string; modified?: string; application?: string; sheets: string[] } {
    const part = (name: string): string => String(this.read('part', name) ?? '');
    const core = part('docProps/core.xml');
    const app = part('docProps/app.xml');
    const tag = (xml: string, name: string): string | undefined => {
      const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(xml);
      const v = m?.[1]?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
      return v || undefined;
    };
    const out: ReturnType<UniversalSheetElement['getProperties']> = { sheets: this.getSheetNames() };
    const set = (k: 'title' | 'subject' | 'creator' | 'lastModifiedBy' | 'created' | 'modified' | 'application', v: string | undefined): void => { if (v) out[k] = v; };
    set('title', tag(core, 'title'));
    set('subject', tag(core, 'subject'));
    set('creator', tag(core, 'creator'));
    set('lastModifiedBy', tag(core, 'lastModifiedBy'));
    set('created', tag(core, 'created'));
    set('modified', tag(core, 'modified'));
    set('application', tag(app, 'Application'));
    return out;
  }

  /** The font of the selection (bold, italic, size, colour…). */
  setFont(font: FontChange): void { this.setFormat({ font }); }

  /** The alignment of the selection (horizontal, vertical, wrap text, indent, rotation). */
  setAlignment(align: AlignChange): void { this.setFormat({ align }); }

  /** The number format of the selection: an item of Excel's list or a code (More Formats). */
  setNumberFormat(fmt: NumberFormatKind | { code: string }): void {
    this.setFormat({ numFmt: fmt });
  }

  /** Increase (+1) / Decrease (−1) Decimal, from the format of each cell. */
  adjustDecimals(delta: 1 | -1): void {
    this.route('decimals', [delta > 0 ? '+1' : '-1'], { kind: 'format' });
  }

  /**
   * Borders of the selection, as Excel's Borders button: `all`, `outside`, `thickOutside`, `top`/`bottom`/`left`/`right` (only that
   * edge of the range), `none`. `color` #RRGGBB.
   */
  setBorders(kind: 'all' | 'outside' | 'thickOutside' | 'top' | 'bottom' | 'left' | 'right' | 'none', color = '#000000'): void {
    this.route('border', [kind, color], { kind: 'borders' });
  }

  /**
   * Format Cells › Border: each edge of the selection drawn with a pen, cleared (`null`) or left as it is (key left out). The
   * outline edges are the range's sides, `insideH`/`insideV` the lines between its rows/columns, `diagUp`/`diagDown` the cells'
   * diagonals (one line style serves both). `color` #RRGGBB.
   */
  setBorderEdges(edges: BorderEdges): void {
    const args: string[] = [];
    for (const k of BORDER_EDGE_KEYS) {
      const p = edges[k];
      if (p === undefined) continue;
      args.push(p ? `${k}=${p.style}:${p.color.toUpperCase()}` : `${k}=none`);
    }
    if (args.length) this.route('border_edges', args, { kind: 'borders' });
  }

  /** The eight edges of the selection as the Border tab shows them: a pen, `null` (no line) or `'mixed'`. */
  getBorderState(): BorderState {
    const r = this.read('border_state') as BorderState | undefined;
    const none = { ...Object.fromEntries(BORDER_EDGE_KEYS.map((k) => [k, null])), multiRow: false, multiCol: false } as BorderState;
    return r ? { ...none, ...r } : none;
  }

  // ───────────────────────── PAGE SETUP ─────────────────────────

  /** Page Setup of the active sheet (`null`: a chart sheet or nothing open). */
  getPageSetup(): SheetPageSetup | null {
    return (this.read('page_setup') as SheetPageSetup | null | undefined) ?? null;
  }

  /**
   * Page Setup's OK (and the Page Layout ribbon): `p` written to the active sheet as one undo step. `paper: null` and `margins: null`
   * keep what the sheet has; a `<pageSetup>` made for another change names A4 when `paper` is `null`.
   */
  setPageSetup(p: SheetPageSetup): 'ok' | 'same' | PageSetupRefusal {
    const flags = [p.overThenDown, p.blackAndWhite, p.draft, p.centerH, p.centerV, p.gridlines, p.headings, p.scaleWithDoc, p.alignWithMargins]
      .map((b) => (b ? '1' : '0')).join('');
    const r = this.route('set_page_setup', [
      p.paper === null ? '' : String(p.paper), p.landscape ? 'landscape' : 'portrait', String(p.scale), p.fit ? p.fit.join(',') : '',
      p.firstPage === null ? '' : String(p.firstPage), flags, p.margins ? p.margins.join(',') : '', ...p.header, ...p.footer,
      p.printArea, p.titleRows, p.titleCols,
    ], { kind: 'pageSetup' });
    return r ? (r.result as 'ok' | 'same' | PageSetupRefusal) : 'error';
  }

  // ───────────────────────── DEFINED NAMES ─────────────────────────

  /** The Name Manager's list: the names the user made (no hidden or built-in ones), in the workbook's order. */
  getDefinedNames(): SheetDefinedName[] {
    return (this.read('defined_names') as SheetDefinedName[] | undefined) ?? [];
  }

  /**
   * New Name (`old` absent) or Edit Name (`old`: the name and scope as listed). `refersTo` is in the formula language (`=Plan1!$A$1`, or a
   * constant); references without a sheet take the active sheet's. A new name, or a changed formula, is one undo step; a rename rewrites
   * every formula that uses the name and, like renaming a sheet, starts the undo history over. An edited name keeps its scope.
   */
  setDefinedName(name: string, scope: number | null, refersTo: string, old?: { name: string; scope: number | null }): 'ok' | 'same' | NameRefusal {
    const sc = (v: number | null) => (v === null ? '' : String(v));
    const r = this.route('set_name', [old ? old.name : '', old ? sc(old.scope) : '', name, sc(scope), refersTo], { structural: !!old, kind: 'name' });
    return r ? (r.result as 'ok' | 'same' | NameRefusal) : 'error';
  }

  /** The Name Manager's Delete: the names go in one undo step; formulas that use them show `#NAME?`. */
  deleteDefinedNames(names: { name: string; scope: number | null }[]): 'ok' | 'same' | NameRefusal {
    if (!names.length) return 'same';
    const r = this.route('delete_names', names.map((n) => `${n.scope === null ? '' : n.scope}:${n.name}`), { kind: 'name' });
    return r ? (r.result as 'ok' | 'same' | NameRefusal) : 'error';
  }

  // ───────────────────────── HYPERLINKS ─────────────────────────

  /** What Insert Link opens on: the active cell's hyperlink, and the text to display (`null`: a formula or several cells, not editable). */
  getHyperlinkState(): HyperlinkState {
    const r = this.read('hyperlink_state') as HyperlinkState | undefined;
    return r ?? { has: false, target: null, location: null, tooltip: null, text: null };
  }

  /**
   * Insert Link's OK: an address (`target`: a web page, a file or `mailto:`) or a place in the workbook (`location`: `Sheet!A1` or a
   * defined name), one of the two, on the selection. An empty cell gets the address or the place as its text; `text` replaces the
   * active cell's text (one cell, no formula). The cells take the Hyperlink look (underline, the theme's hyperlink color). Links inside
   * the selection are replaced. One undo step.
   */
  setHyperlink(link: { target?: string; location?: string; tooltip?: string; text?: string }): 'ok' | 'same' | HyperlinkRefusal {
    const r = this.route('set_hyperlink', [link.target ?? '', link.location ?? '', link.tooltip ?? '', link.text ?? ''],
      { structural: true, kind: 'hyperlink' });
    return r ? (r.result as 'ok' | 'same' | HyperlinkRefusal) : 'error';
  }

  /** Clear Hyperlinks (Home › Clear) and Remove Link: the selection's links go; the cells keep their text and look. One undo step. */
  clearHyperlinks(): 'ok' | 'same' | HyperlinkRefusal {
    const r = this.route('clear_hyperlinks', [], { structural: true, kind: 'hyperlink' });
    return r ? (r.result as 'ok' | 'same' | HyperlinkRefusal) : 'error';
  }

  // ───────────────────────── SHEET PROTECTION ─────────────────────────

  /** Whether the active sheet is protected, with a password or not, and what its users may still do (Protect Sheet's boxes). */
  getSheetProtection(): SheetProtection {
    const r = this.read('sheet_protection') as SheetProtection | undefined;
    return r ?? { on: false, password: false, allow: { ...DEFAULT_PROTECT_ALLOW } };
  }

  /** Whether the protection of the active sheet lets cell `(col,row)`'s content change (always on an unprotected sheet). */
  canEditCell(col: number, row: number): boolean {
    return this.read('can_edit', col, row) !== false;
  }

  /**
   * Protect Sheet's OK: the active sheet is protected; `password` (may be empty) is written as Excel writes it (SHA-512, salted, 100,000
   * rounds), never in clear; `allow` sets the boxes (the others take Excel's defaults: select locked and unlocked cells). Locked cells
   * (Format Cells › Protection, every cell by default) then refuse changes. The undo history is cleared, as Excel does.
   */
  protectSheet(password: string, allow: Partial<Record<ProtectBox, boolean>> = {}): 'ok' | 'same' | ProtectRefusal {
    const bits = PROTECT_BOXES.map((k) => ((allow[k] ?? DEFAULT_PROTECT_ALLOW[k]) ? '1' : '0')).join('');
    // the hash's salt from the browser's entropy (the engine's own random source is RAND's)
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    const r = this.route('protect_sheet', [password, bits, salt], { structural: true });
    const why = r ? (r.result as 'ok' | 'same' | ProtectRefusal) : 'error';
    if (why === 'ok') this.changed('protection');
    return why;
  }

  /** Unprotect Sheet: `password` must match the sheet's (any, when it has none). The undo history is cleared, as Excel does. */
  unprotectSheet(password = ''): 'ok' | 'same' | ProtectRefusal {
    const r = this.route('unprotect_sheet', [password], { structural: true });
    const why = r ? (r.result as 'ok' | 'same' | ProtectRefusal) : 'error';
    if (why === 'ok') this.changed('protection');
    return why;
  }

  // ───────────────────────── DATA VALIDATION ─────────────────────────

  /** What Data Validation opens on: the active cell's validation and what the selection holds. */
  getValidationState(): ValidationState {
    const r = this.read('validation_state') as ValidationState | undefined;
    return r ?? { rule: null, mixed: false, partial: false, locked: false };
  }

  /** Data Validation's OK: `rule` on the selection (its cells taken out of any other validation first). One undo step. */
  setValidation(rule: SheetValidation): 'ok' | 'same' | ValidationRefusal {
    const flags = [rule.ignoreBlank, rule.dropdown, rule.showInput, rule.showError].map((b) => (b ? '1' : '0')).join('');
    const r = this.route('set_validation', [
      rule.kind, rule.operator, rule.source1, rule.source2, flags, rule.errorStyle, rule.promptTitle, rule.prompt, rule.errorTitle, rule.error,
    ], { structural: true, kind: 'validation' });
    return r ? (r.result as 'ok' | 'same' | ValidationRefusal) : 'error';
  }

  /** Data Validation's Clear All: the selection's cells leave every validation. */
  clearValidation(): 'ok' | 'same' | ValidationRefusal {
    const r = this.route('clear_validation', [], { structural: true, kind: 'validation' });
    return r ? (r.result as 'ok' | 'same' | ValidationRefusal) : 'error';
  }

  /** The items of a cell's list dropdown (as displayed), or null when it has none this editor can read. */
  validationList(col: number, row: number): string[] | null {
    const r = this.read('validation_list', col, row) as string[] | null | undefined;
    return r ?? null;
  }

  /** The input message of a cell (shown while it is selected), or null. */
  validationPrompt(col: number, row: number): { title: string; text: string } | null {
    const r = this.read('validation_prompt', col, row) as { title: string; text: string } | null | undefined;
    return r ?? null;
  }

  /** The alert Excel shows when `text` typed in (`col`, `row`) breaks the cell's validation, or null. */
  private entryAlert(col: number, row: number, text: string): ValidationAlert | null {
    const e = this.live();
    if (!e || text === '') return null;
    try {
      e.cmd('selection', this.sheetIndex, col, row, col, row, col, row);
      return (e.cmd('check_entry', text).result as ValidationAlert | null) ?? null;
    } catch (x) {
      this.commandFailed('check_entry', x);
      return null;
    }
  }

  /** The list validation of the active cell holds it (the arrow beside it shows). */
  private activeHasList(): boolean {
    const { col, row } = this.sel;
    return !!this.view?.listValRanges.some((r) => col >= r.c1 && col <= r.c2 && row >= r.r1 && row <= r.r2);
  }

  /** The dropdown button beside the active cell under a click (CSS px of the canvas), as the core paints it. */
  private listArrowAt(px: number, py: number): boolean {
    if (!this.view || this.editing || !this.activeHasList()) return false;
    const { col, row } = this.sel;
    const w = (this.xs[col] ?? 0) - (this.xs[col - 1] ?? 0);
    const h = (this.ys[row] ?? 0) - (this.ys[row - 1] ?? 0);
    if (!(w > 0 && h > 0)) return false;
    const x = HEADER_W + this.colX(col) + w;
    const y = HEADER_H + this.rowY(row);
    // a cell scrolled under the frozen panes has its arrow hidden there
    const minX = HEADER_W + (col > this.view.frozenCols ? this.frozenW() : 0);
    const minY = HEADER_H + (row > this.view.frozenRows ? this.frozenH() : 0);
    if (x < minX || y < minY) return false;
    return px >= x && px <= x + h && py >= y && py <= y + h;
  }

  private listBox: HTMLDivElement | null = null;
  private listClose: AbortController | null = null;

  /** Opens the list of the active cell under it (the dropdown button or Alt+Down); a pick writes the item, as typed. */
  openValidationList(): boolean {
    this.closeValidationList();
    if (!this.view || !this.activeHasList()) return false;
    const { col, row } = this.sel;
    const items = this.validationList(col, row);
    if (!items || items.length === 0) return false;
    const w = (this.xs[col] ?? 0) - (this.xs[col - 1] ?? 0);
    const h = (this.ys[row] ?? 0) - (this.ys[row - 1] ?? 0);
    const box = document.createElement('div');
    box.className = 'us-dv-list';
    box.setAttribute('role', 'listbox');
    box.tabIndex = -1;
    box.style.cssText =
      `position:absolute;left:${HEADER_W + this.colX(col)}px;top:${HEADER_H + this.rowY(row) + h}px;` +
      `min-width:${Math.max(w + h, 80)}px;max-height:${Math.round(8 * 20)}px;overflow-y:auto;z-index:31;` +
      'background:#ffffff;color:#1f1f1f;border:1px solid #8a8a8a;box-shadow:2px 2px 6px rgba(0,0,0,.25);' +
      "font:12px 'Segoe UI', Tahoma, sans-serif;outline:none;";
    const current = this.cellText(col, row);
    let at = Math.max(0, items.indexOf(current));
    const rows: HTMLDivElement[] = items.map((text, i) => {
      const it = document.createElement('div');
      it.setAttribute('role', 'option');
      it.textContent = text || '\u00a0';
      it.style.cssText = 'padding:2px 6px;white-space:pre;cursor:default;min-height:16px;';
      it.addEventListener('mousemove', () => mark(i));
      it.addEventListener('mousedown', (ev) => { ev.preventDefault(); pick(i); });
      box.appendChild(it);
      return it;
    });
    const mark = (i: number): void => {
      rows[at]?.removeAttribute('aria-selected');
      if (rows[at]) rows[at]!.style.background = '';
      at = Math.max(0, Math.min(rows.length - 1, i));
      const r = rows[at]!;
      r.setAttribute('aria-selected', 'true');
      r.style.background = '#cfe3f8';
      r.scrollIntoView({ block: 'nearest' });
    };
    const pick = (i: number): void => {
      const text = items[i] ?? '';
      this.closeValidationList();
      this.canvas.focus();
      this.setActiveCellText(text);
      this.paint();
    };
    const ctl = new AbortController();
    this.listClose = ctl;
    box.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); mark(at + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); mark(at - 1); }
      else if (ev.key === 'Home') { ev.preventDefault(); mark(0); }
      else if (ev.key === 'End') { ev.preventDefault(); mark(rows.length - 1); }
      else if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); pick(at); }
      else if (ev.key === 'Escape') { ev.preventDefault(); this.closeValidationList(); this.canvas.focus(); }
    }, { signal: ctl.signal });
    box.addEventListener('focusout', (ev) => {
      if (!box.contains(ev.relatedTarget as Node | null)) this.closeValidationList();
    }, { signal: ctl.signal });
    this.wrap.appendChild(box);
    this.listBox = box;
    mark(at);
    box.focus();
    return true;
  }

  private closeValidationList(): void {
    this.listClose?.abort();
    this.listClose = null;
    this.listBox?.remove();
    this.listBox = null;
  }

  private promptTip: HTMLDivElement | null = null;

  /** The input message of the active cell, beside it (hidden while editing or when the cell has none). */
  private updatePromptTip(): void {
    const p = this.view && !this.editing ? this.validationPrompt(this.sel.col, this.sel.row) : null;
    if (!p) { this.promptTip?.remove(); return; }
    const tip = this.promptTip ??= document.createElement('div');
    tip.replaceChildren();
    if (p.title) {
      const b = document.createElement('b');
      b.textContent = p.title;
      tip.append(b, document.createElement('br'));
    }
    tip.append(document.createTextNode(p.text));
    const { col, row } = this.sel;
    const h = (this.ys[row] ?? 0) - (this.ys[row - 1] ?? 0);
    tip.style.cssText =
      `position:absolute;left:${HEADER_W + this.colX(col) + 8}px;top:${HEADER_H + this.rowY(row) + h + 6}px;` +
      'z-index:29;max-width:260px;padding:6px 8px;background:#FFFFE1;border:1px solid #A0A0A0;' +
      "box-shadow:2px 2px 5px rgba(0,0,0,.3);font:12px 'Segoe UI', Tahoma, sans-serif;color:#1f1f1f;pointer-events:none;white-space:pre-wrap;";
    if (!tip.isConnected) this.wrap.appendChild(tip);
  }

  /** Text typed past the validation alert (Yes / OK), committed without asking again. */
  private validationPass: string | null = null;
  private alertBox: HTMLDivElement | null = null;

  /**
   * The error alert of a typed value under the editor (Excel's box): Stop offers Retry and Cancel, Warning asks to continue (Yes,
   * No, Cancel), Information offers OK and Cancel. Cancel drops the edit; Retry and No go back to the text.
   */
  private showValidationAlert(a: ValidationAlert, text: string): void {
    this.hideValidationAlert();
    if (!this.editor) return;
    const L = this.uiText;
    const box = document.createElement('div');
    box.setAttribute('role', 'alertdialog');
    box.style.cssText =
      `position:absolute;left:${this.editor.offsetLeft}px;top:${this.editor.offsetTop + this.editor.offsetHeight + 2}px;` +
      'z-index:32;max-width:320px;padding:8px 10px;background:#ffffff;color:#1f1f1f;border:1px solid #8a8a8a;border-radius:4px;' +
      "box-shadow:0 2px 8px rgba(0,0,0,.25);font:12px 'Segoe UI', Tahoma, sans-serif;white-space:pre-wrap;";
    // a click in the box must not take the focus from the editor (its blur would commit again)
    box.addEventListener('mousedown', (ev) => ev.preventDefault());
    if (a.title) {
      const b = document.createElement('b');
      b.textContent = a.title;
      box.append(b, document.createElement('br'));
    }
    const msg = a.message || L.dvMessage;
    box.append(document.createTextNode(a.style === 'warning' ? `${msg}\n${L.dvContinue}` : msg));
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;margin-top:8px;';
    const button = (label: string, act: () => void): void => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'font:inherit;padding:2px 12px;';
      b.addEventListener('click', act);
      bar.appendChild(b);
    };
    const retry = (): void => { this.hideValidationAlert(); this.editor?.focus(); this.editor?.select(); };
    const cancel = (): void => { this.hideValidationAlert(); this.cancelEdit(); this.canvas.focus(); };
    const accept = (): void => {
      this.hideValidationAlert();
      this.validationPass = text;
      if (this.commitEdit()) this.canvas.focus();
    };
    if (a.style === 'stop') { button(L.retry, retry); button(L.cancel, cancel); }
    else if (a.style === 'warning') { button(L.yes, accept); button(L.no, retry); button(L.cancel, cancel); }
    else { button(L.ok, accept); button(L.cancel, cancel); }
    box.appendChild(bar);
    this.wrap.appendChild(box);
    this.alertBox = box;
    this.dispatchEvent(new CustomEvent('us-validation-alert', { detail: { ...a } }));
    this.editor.addEventListener('input', () => this.hideValidationAlert(), { once: true });
  }

  private hideValidationAlert(): void {
    this.alertBox?.remove();
    this.alertBox = null;
  }

  // ───────────────────────── MERGE ─────────────────────────

  /** Do the other cells of the selection hold content (a merge keeps only the upper-left one)? */
  mergeLosesData(): boolean { return this.read('merge_loses_data') === true; }

  /**
   * Merge (Home › Alignment): `center` = Merge & Center, `across` = Merge Across (one merge per row), `cells` = Merge Cells. As
   * Excel, only the upper-left content stays.
   */
  merge(kind: 'center' | 'across' | 'cells' = 'center'): void {
    this.route('merge', [kind], { structural: true, kind: 'merge' });
  }

  /** Unmerge the merges the selection touches. */
  unmerge(): void {
    this.route('unmerge', [], { structural: true, kind: 'merge' });
  }

  // ───────────────────────── INSERT AND DELETE ─────────────────────────

  /** Whole rows (`rows`), whole columns (`cols`) or neither in the selection, as Insert and Delete read it. */
  selectionLines(): 'rows' | 'cols' | null {
    const r = this.range;
    if (r.c1 === 1 && r.c2 >= MAX_COLS) return 'rows';
    if (r.r1 === 1 && r.r2 >= MAX_ROWS) return 'cols';
    return null;
  }

  /**
   * Insert (Home › Cells › Insert): `rows` / `cols` = Insert Sheet Rows / Columns at the rows or columns of the selection, `down` /
   * `right` = Insert Cells shifting the selected cells. As Excel, formulas, defined names, merges, validations, conditional formats
   * and links follow. Null when done, else why nothing changed (`LinesRefusal`).
   */
  insertCells(mode: 'down' | 'right' | 'rows' | 'cols'): LinesRefusal | null {
    return this.lines(mode === 'rows' || mode === 'cols' ? 'insert_lines' : 'insert_cells', mode);
  }

  /** Delete (Home › Cells › Delete): `rows` / `cols` = Delete Sheet Rows / Columns, `up` / `left` = Delete Cells shifting the rest. */
  deleteCells(mode: 'up' | 'left' | 'rows' | 'cols'): LinesRefusal | null {
    return this.lines(mode === 'rows' || mode === 'cols' ? 'delete_lines' : 'delete_cells', mode);
  }

  private lines(op: string, mode: string): LinesRefusal | null {
    const r = this.route(op, [mode], { structural: true, kind: 'structure' });
    if (!r) return 'error';
    return r.result === 'ok' ? null : (r.result as LinesRefusal);
  }

  // ───────────────────────── SHEET TABS ─────────────────────────
  // Rename, Delete, Move, Hide/Unhide and Tab Color. As in Excel they cannot be undone: the session saves, edits the package and
  // opens it again (the undo restarts, the unsaved changes stay). Indexes are those of `getSheetNames()`.

  /** The visibility of every sheet, in the order of `getSheetNames()` (`hidden` sheets are listed by Unhide, `veryHidden` ones are not). */
  getSheetStates(): SheetVisibility[] {
    const st = this.rustState?.sheetStates;
    return this.getSheetNames().map((_, i) => st?.[i] ?? 'visible');
  }

  /** The tab color of every sheet (`#RRGGBB`), or `null`. */
  getTabColors(): (string | null)[] {
    const c = this.rustState?.tabColors;
    return this.getSheetNames().map((_, i) => c?.[i] ?? null);
  }

  /**
   * Renames sheet `i`. Formulas, defined names, links, charts and pivot sources that name it follow. Refused (`badName`): empty,
   * over 31 characters, `: \ / ? * [ ]`, a leading or trailing `'`, or `History`; `taken`: another sheet has the name (case ignored).
   */
  renameSheet(i: number, name: string): SheetTabResult { return this.tabOp('rename_sheet', [i, name]); }

  /** Deletes sheet `i`: references to it become `#REF!`, its tables, drawings and comments go. `lastVisible` keeps one visible sheet. */
  deleteSheet(i: number): SheetTabResult { return this.tabOp('delete_sheet', [i]); }

  /** Moves sheet `i` to tab position `to` (an index after the move) and shows it. */
  moveSheet(i: number, to: number): SheetTabResult { return this.tabOp('move_sheet', [i, to]); }

  /** Hides (or shows) sheet `i`. Hiding the active sheet shows the next visible one; `lastVisible` keeps one visible sheet. */
  setSheetHidden(i: number, hidden: boolean): SheetTabResult { return this.tabOp('set_sheet_hidden', [i, hidden ? '1' : '0']); }

  /** The tab color of sheet `i` (`#RRGGBB`), or `null` for No Color. */
  setTabColor(i: number, color: string | null): SheetTabResult { return this.tabOp('set_tab_color', [i, color ?? '']); }

  /** A tab command: on `ok` the workbook was opened again, so every view is rebuilt. */
  private tabOp(op: string, args: (string | number)[]): SheetTabResult {
    const e = this.need(op);
    try {
      if (this.editing) this.commitEdit();
      this.pushSelection(e);
      const r = e.cmd(op, ...args);
      if (r.result !== 'ok') { this.applyState(r.state); this.syncChrome(); return r.result as SheetTabResult; }
      this.hideCommentTip();
      // the book was opened again: its rows to fit are measured before the views read their sizes
      if (r.state.fit) { try { e.settleFit(this.host_(), r.state); } catch { /* measured at the next change */ } }
      // the name the active sheet has after the command: when it is still shown, its scroll and selection stay
      const keep = op === 'rename_sheet' && args[0] === this.sheetIndex ? String(args[1]) : this.sheetNames[this.sheetIndex];
      const [sx, sy] = [this.scrollX, this.scrollY];
      this.views = [];
      this.buildViews();
      if (keep !== undefined && this.sheetNames[this.sheetIndex] === keep && this.rustState) {
        this.scrollX = sx;
        this.scrollY = sy;
        this.applyState(this.rustState);
      }
      this.changed('sheet');
      this.emitSelection();
      this.paint();
      return 'ok';
    } catch (x) {
      this.commandFailed(op, x);
      return 'error';
    }
  }

  // ───────────────────────── SORT AND FILTER ─────────────────────────

  /**
   * The block around the active cell, as Excel's Sort and Filter take it (a multi-cell selection: itself), with Excel's guess of
   * a header row. Null before `ready`.
   */
  currentRegion(): (SheetRange & { header: boolean }) | null {
    const r = this.read('current_region') as { c1: number; r1: number; c2: number; r2: number; header: boolean } | undefined;
    return r ? { c1: r.c1, r1: r.r1, c2: r.c2, r2: r.r2, header: r.header } : null;
  }

  /**
   * Sort (Data › Sort): `keys` are 1-based sheet columns, the first decides. As Excel: numbers, then text (locale order, case
   * ignored), then logicals, then errors, blanks last in either direction; ties keep their order; formulas move with their rows.
   * `range` absent = the current region. With filter criteria on rows of the range, only its shown rows move. Null when done, else
   * why nothing changed.
   */
  sort(keys: { col: number; descending?: boolean }[], o: { header?: boolean; range?: SheetRange } = {}): SortRefusal | null {
    if (!keys.length) return null;
    const k = keys.map((x) => `${x.col}:${x.descending ? 'd' : 'a'}`).join(',');
    return this.sortOp('sort', [o.header ? 1 : 0, k, UniversalSheetElement.rectArg(o.range)]);
  }

  /** Sort A to Z / Z to A (Home › Editing): the current region by the active cell's column, its header guessed as Excel does. */
  sortQuick(descending = false): SortRefusal | null {
    const region = this.currentRegion();
    if (!region) return 'noSheet';
    const col = Math.min(Math.max(this.sel.col, region.c1), region.c2);
    return this.sort([{ col, descending }], { header: region.header, range: region });
  }

  /**
   * Remove Duplicates (Data › Data Tools): rows equal in `cols` (case ignored) after the first are removed and the kept rows packed
   * up. Refused (`hidden`) over hidden or filtered rows. `{ removed, remaining }`, or why nothing changed.
   */
  removeDuplicates(cols: number[], o: { header?: boolean; range?: SheetRange } = {}): { removed: number; remaining: number } | SortRefusal {
    const r = this.route('remove_duplicates', [o.header ? 1 : 0, cols.join(','), UniversalSheetElement.rectArg(o.range)], { structural: true, kind: 'structure' });
    if (!r) return 'error';
    return typeof r.result === 'string' ? (r.result as SortRefusal) : (r.result as { removed: number; remaining: number });
  }

  /** Filter (Ctrl+Shift+L): turns the AutoFilter of the current region on, or off with every row shown. True when it is now on. */
  toggleFilter(): boolean | SortRefusal {
    const r = this.route('toggle_filter', [], { structural: true, kind: 'structure' });
    if (!r) return 'error';
    return r.result === 'on' ? true : r.result === 'off' ? false : (r.result as SortRefusal);
  }

  /** The text a cell displays (its number format applied), '' before `ready`. */
  cellText(col: number, row: number): string {
    return String(this.read('display', col, row) ?? '');
  }

  /** The AutoFilter range of the active sheet (its first row holds the arrows), or null. */
  get filterRange(): SheetRange | null {
    const r = this.read('filter_range') as SheetRange | null | undefined;
    return r ?? null;
  }

  /**
   * The values of the filter menu of `col` (as displayed, one per case-insensitive value, sorted): `shown` = ticked. `blanks`: the (Blanks) item,
   * null when the column has no blank cell. `active`: the column has criteria; `other`: criteria this editor cannot show (date
   * groups, custom, top 10, colors), which a new value list replaces; `truncated`: the column has more values than listed (10,000).
   * Null outside the filter.
   */
  filterItems(col: number): SheetFilterItems | null {
    const r = this.read('filter_items', col) as { values: [string, boolean][]; blanks: boolean | null; active: boolean; other: boolean; truncated: boolean } | null | undefined;
    if (!r) return null;
    return { values: r.values.map(([text, shown]) => ({ text, shown })), blanks: r.blanks, active: r.active, other: r.other, truncated: r.truncated };
  }

  /** Keeps the rows of `col` whose displayed value is in `values` (and the blank ones when `blanks`); null clears the column. */
  setFilter(col: number, values: string[] | null, blanks = false): SortRefusal | null {
    return this.sortOp('set_filter', values ? [col, blanks ? 1 : 0, ...values] : [col, '-']);
  }

  /**
   * Keeps every value of `col` but `excluded` (and the blank cells when `blanks`): for a menu that lists only part of a column
   * (`filterItems(col).truncated`), so the values it never listed stay shown.
   */
  setFilterExcept(col: number, excluded: string[], blanks = true): SortRefusal | null {
    return this.sortOp('set_filter_except', [col, blanks ? 1 : 0, ...excluded]);
  }

  /** Clear (Data › Sort & Filter): every criterion off, every row shown, the arrows stay. */
  clearFilters(): SortRefusal | null {
    return this.sortOp('clear_filters', []);
  }

  /** Reapply: the criteria evaluated again against the current values. */
  reapplyFilter(): SortRefusal | null {
    return this.sortOp('reapply_filter', []);
  }

  /** Sort A to Z / Z to A of the filter menu: the filter range below its header, by `col`. */
  sortFilterColumn(col: number, descending = false): SortRefusal | null {
    return this.sortOp('sort_filter', [col, descending ? 'd' : 'a']);
  }

  private sortOp(op: string, args: unknown[]): SortRefusal | null {
    const r = this.route(op, args, { structural: true, kind: 'structure' });
    if (!r) return 'error';
    return r.result === 'ok' ? null : (r.result as SortRefusal);
  }

  private static rectArg(r?: SheetRange): string {
    return r ? `${r.c1},${r.r1},${r.c2},${r.r2}` : '-';
  }

  /**
   * The filter arrow under a click (CSS px of the canvas): its column, or null. The arrow sits at the right and bottom of the
   * header cell, as the core paints it.
   */
  private filterArrowAt(px: number, py: number, hit: { col: number; row: number }): number | null {
    const f = this.filterRange;
    if (!f || hit.row !== f.r1 || hit.col < f.c1 || hit.col > f.c2) return null;
    const right = HEADER_W + this.colX(hit.col) + ((this.xs[hit.col] ?? 0) - (this.xs[hit.col - 1] ?? 0));
    const bottom = HEADER_H + this.rowY(hit.row) + ((this.ys[hit.row] ?? 0) - (this.ys[hit.row - 1] ?? 0));
    const size = Math.max(9, Math.round(17 * this.zoom));
    return px >= right - size && py >= bottom - size ? hit.col : null;
  }

  // ───────────────────────── VIEW: PANES AND GRID ─────────────────────────

  /** The frozen panes of the active sheet (0 = none). */
  get frozenPanes(): { cols: number; rows: number } {
    const v = this.view;
    return { cols: v?.frozenCols ?? 0, rows: v?.frozenRows ?? 0 };
  }

  /**
   * Freeze Panes: `cols` columns at the left and `rows` rows at the top (0, 0 unfreezes). Without arguments: at the active cell
   * (what is above and to the left of it), as Excel.
   */
  freezePanes(cols?: number, rows?: number): void {
    if (this.route('freeze', [cols ?? '', rows ?? ''], { structural: true, kind: 'view' })) { this.scrollX = 0; this.scrollY = 0; this.paint(); }
  }

  /** Gridlines shown on the active sheet (View › Gridlines); saved in the file. */
  get showGridlines(): boolean { return this.view?.showGridLines !== false; }
  set showGridlines(on: boolean) {
    if (this.showGridlines !== on) this.route('gridlines', [on ? 1 : 0], { structural: true, kind: 'view' });
  }

  // ───────────────────────── WIDTH, HEIGHT, HIDE ─────────────────────────

  /** The columns (or rows) of the selection, clipped to the grid. */
  private selectedLines(kind: 'cols' | 'rows'): number[] {
    const v = this.view;
    if (!v) return [];
    const r = this.range;
    const out: number[] = [];
    if (kind === 'cols') for (let c = r.c1; c <= Math.min(r.c2, Math.max(v.maxCol, r.c1)); c++) out.push(c);
    else for (let k = r.r1; k <= Math.min(r.r2, Math.max(v.maxRow, r.r1)); k++) out.push(k);
    return out;
  }

  /**
   * The column width as Excel shows it (Column Width, `ColumnWidth`): characters of the Normal font's maximum digit, without the 5 px
   * padding — 8.43 on the default 64 px column with MDW 7. During a header drag: the width being dragged.
   */
  columnWidth(col = this.sel.col): number {
    if (!this.view) return 0;
    return Number(this.read('column_width', col) ?? 0);
  }

  /** The row height (points). During a header drag: the height being dragged. */
  rowHeightPt(row = this.sel.row): number {
    if (!this.view) return 0;
    return Number(this.read('row_height_pt', row) ?? 0);
  }

  /** Column Width (Format): in characters as Excel shows it (see columnWidth), on the selection's columns (0 hides). */
  setColumnWidth(width: number, cols = this.selectedLines('cols')): void {
    this.route('col_width', [width, cols.join(',')], { structural: true, kind: 'resize' });
  }

  /** Row Height (Format): in points, on the selection's rows (0 hides). */
  setRowHeight(pt: number, rows = this.selectedLines('rows')): void {
    this.route('row_height', [pt, rows.join(',')], { structural: true, kind: 'resize' });
  }

  /** AutoFit Column Width on the selection's columns. */
  autofitColumns(cols = this.selectedLines('cols')): void {
    this.need('autofitColumns');
    this.provideAutofit(cols);
    this.route('autofit_cols', [cols.join(',')], { structural: true, kind: 'resize' });
  }

  /** AutoFit Row Height: the rows go back to the automatic height. */
  autofitRows(rows = this.selectedLines('rows')): void {
    this.route('autofit_rows', [rows.join(',')], { structural: true, kind: 'resize' });
  }

  /** Hide/Unhide the selection's columns or rows (Unhide: the hidden ones INSIDE it and next to it). */
  setHidden(kind: 'cols' | 'rows', hidden: boolean): void {
    this.route(hidden ? 'hide' : 'unhide', [kind], { structural: true, kind: 'resize' });
  }

  // ───────────────────────── FIND AND REPLACE ─────────────────────────

  /**
   * Find (Ctrl+F): the next cell (or the previous, `backwards`) whose text contains `query`, from the active one, by rows; with
   * `allSheets` through the other sheets. Selects the cell found and returns it (null = nothing).
   */
  find(query: string, opts: FindOptions = {}): { sheet: number; ref: string } | null {
    const r = this.route('find', [query, UniversalSheetElement.findFlags(opts)]);
    return (r?.result as { sheet: number; ref: string } | null | undefined) ?? null;
  }

  /** Replace: replaces in the active cell (when it matches) and goes to the next match. */
  replace(query: string, replacement: string, opts: FindOptions = {}): { sheet: number; ref: string } | null {
    const r = this.route('replace', [query, replacement, UniversalSheetElement.findFlags(opts)], { kind: 'edit' });
    return (r?.result as { sheet: number; ref: string } | null | undefined) ?? null;
  }

  /** Replace All: on the active sheet (or all, `allSheets`); returns how many cells changed. */
  replaceAll(query: string, replacement: string, opts: FindOptions = {}): number {
    const r = this.route('replace_all', [query, replacement, UniversalSheetElement.findFlags(opts)], { kind: 'edit' });
    return (r?.result as number | undefined) ?? 0;
  }

  // ───────────────────────── CELL EDITING ─────────────────────────

  /**
   * Starts editing a cell: an `<input>` over the cell. `initialText` given → the input starts WITH it (typing into the cell);
   * absent + `keepCurrent` → the current text; absent → empty. Enter/Tab commit, Escape cancels, blur commits.
   */
  beginEdit(col: number, row: number, initialText?: string, keepCurrent = false): void {
    if (!this.view || !this.live()) return;
    // editing another cell: commit it first (a refused value keeps its editor)
    if (this.editing && !this.commitEdit()) return;
    const origin = this.snapToMergeOrigin(col, row);
    // a locked cell of a protected sheet opens no editor (Excel's message instead)
    if (!this.canEditCell(origin.col, origin.row)) {
      this.activate(origin.col, origin.row);
      this.paint();
      this.emitSelection();
      this.dispatchEvent(new CustomEvent('us-protected', { detail: { op: 'begin_edit' } }));
      return;
    }
    this.activate(origin.col, origin.row);
    this.ensureVisible();
    this.paint();
    this.editing = origin;

    let text: string;
    if (initialText !== undefined) text = initialText;
    // the formula in the formula language or the edit text of the constant (date, %, 15 digits)
    else if (keepCurrent) text = this.barText(origin.col, origin.row).edit;
    else text = '';
    // a Hidden formula of a protected sheet opens empty: committing that empty text must not erase it
    this.editHidden = initialText === undefined && keepCurrent && text === '' && this.getCellFormat().hidden && this.getSheetProtection().on;

    // position in canvas coordinates (CSS px relative to the wrap)
    const merge = this.mergeAt(origin.col, origin.row);
    const firstCol = merge ? merge.firstCol : origin.col;
    const lastCol = merge ? merge.lastCol : origin.col;
    const firstRow = merge ? merge.firstRow : origin.row;
    const lastRow = merge ? merge.lastRow : origin.row;
    const left = HEADER_W + this.colX(firstCol);
    const top = HEADER_H + this.rowY(firstRow);
    const w = (this.xs[lastCol] ?? 0) - (this.xs[firstCol - 1] ?? 0);
    const h = (this.ys[lastRow] ?? 0) - (this.ys[firstRow - 1] ?? 0);

    const input = document.createElement('input');
    input.type = 'text';
    // front D: Hebrew or Arabic typed in the cell runs right to left (the direction of its first strong character, as
    // Excel's context reading order; the cell's own reading order is not exposed to the shell yet)
    input.dir = 'auto';
    input.value = text;
    input.style.cssText =
      `position:absolute;left:${left}px;top:${top}px;` +
      `width:${Math.max(w, 60)}px;height:${Math.max(h, 18)}px;` +
      `padding:0 3px;margin:0;border:2px solid #1f6f4f;outline:none;` +
      `background:#ffffff;color:#1f1f1f;` +
      `font:${11 * this.zoom}px 'Aptos Narrow', Segoe UI, Arial, sans-serif;` +
      `box-shadow:0 1px 4px rgba(0,0,0,.15);z-index:5;`;
    this.wrap.appendChild(input);
    this.editor = input;
    this.promptTip?.remove();
    this.closeValidationList();
    input.focus();
    if (keepCurrent && initialText === undefined) {
      // F2/double click: caret at the end, no selection (Excel)
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (initialText !== undefined && initialText.length > 0) {
      // typing into the cell: caret at the end (the text was replaced)
      input.setSelectionRange(input.value.length, input.value.length);
    } else input.select();
    // function autocomplete in the formula language (a list under the editor; Tab completes with "(")
    this.autocomplete.attach(input);

    let suppressBlur = false;
    input.addEventListener('keydown', (ev) => {
      if (this.autocomplete.handleKey(ev)) return;
      if ((ev.key === 'Enter' || ev.key === 'Tab') && !this.commitEdit()) {
        // a refused entry (invalid formula): Excel warns and keeps editing
        ev.preventDefault();
        return;
      }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        suppressBlur = true;
        // Enter goes one row down in Excel
        if (this.view && this.sel.row < this.view.maxRow) {
          this.activate(this.sel.col, this.sel.row + 1);
          this.ensureVisible(); this.emitSelection(); this.paint();
        }
        this.canvas.focus();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        suppressBlur = true;
        this.cancelEdit();
        this.canvas.focus();
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        suppressBlur = true;
        // Tab moves one column
        const dir = ev.shiftKey ? -1 : 1;
        const next = Math.max(1, Math.min(this.view!.maxCol, this.sel.col + dir));
        this.activate(next, this.sel.row);
        this.ensureVisible(); this.emitSelection(); this.paint();
        this.canvas.focus();
      }
    });
    input.addEventListener('blur', () => {
      if (suppressBlur || !this.editing || this.autocomplete.holdsFocus()) return;
      this.commitEdit();
    });
  }

  /**
   * Commits the editor's content (an entry of the session). A refused entry (invalid formula, part of an array): warns, keeps
   * editing and returns false.
   */
  commitEdit(): boolean {
    if (!this.editor || !this.editing) return true;
    const text = this.editor.value;
    const { col, row } = this.editing;
    if (this.editHidden && text === '') { this.cancelEdit(); return true; }
    // Excel's data validation: a value that breaks the cell's rule opens its alert and the edit stays
    if (this.validationPass !== text) {
      const alert = this.entryAlert(col, row, text);
      if (alert) {
        if (!this.alertBox) this.showValidationAlert(alert, text);
        this.editor?.focus();
        return false;
      }
    }
    this.validationPass = null;
    this.hideValidationAlert();
    const res = this.commitCell(col, row, text);
    if (!res.ok) {
      this.showEntryError(res.message);
      this.editor?.focus();
      return false;
    }
    // detach the editor BEFORE removing it: the removal fires the blur (which would commit again)
    const ed = this.editor;
    this.editor = null;
    this.editing = null;
    this.autocomplete.detach();
    ed?.remove();
    this.emitSelection();
    this.paint();
    return true;
  }

  /** The editor's commit: the cell being edited takes the text as typed (one `typing` entry). */
  private commitCell(col: number, row: number, text: string): EditResult {
    const e = this.live();
    if (!e) return { ok: true, views: new Set(), grew: false };
    try {
      e.cmd('selection', this.sheetIndex, col, row, col, row, col, row);
      const r = e.cmd('enter', text);
      const res = UniversalSheetElement.editResult(r.result);
      if (res.ok) { this.hideEntryError(); this.applyState(r.state); this.refresh(false); this.edited(col, row, text); this.changed('edit'); }
      return res;
    } catch (x) {
      this.commandFailed('enter', x);
      // a protected cell drops the typed text (the message was shown); anything else keeps the editor
      if ((x as { detail?: unknown } | null)?.detail === 'protected') return { ok: true, views: new Set(), grew: false };
      return { ok: false, message: '' };
    }
  }

  /** `us-edit` of a written cell. */
  private edited(col: number, row: number, text: string): void {
    this.dispatchEvent(new CustomEvent('us-edit', { detail: { ref: rowColToRef(col, row), text } }));
  }

  /** Discards the edit in progress without changing the model. */
  cancelEdit(): void {
    if (!this.editor) return;
    const ed = this.editor;
    this.editor = null;
    this.editing = null;
    this.autocomplete.detach();
    this.hideEntryError();
    this.hideValidationAlert();
    this.validationPass = null;
    ed.remove();
    this.updatePromptTip();
    this.paint();
  }

  /**
   * Writes `text` — as typed, in the formula language — to cell `(col,row)` of the active sheet: "" clears; "=…" a formula; the rest
   * becomes a constant typed as Excel does (number, date, %, currency, boolean, error, text) with the format the entry applies. The
   * engine recalculates the dependents (every sheet). An invalid formula is refused (`ok: false` with the message), as Excel.
   */
  setCellValue(col: number, row: number, text: string): EditResult {
    const r = this.route('set_cell', [col, row, text], { kind: 'edit' });
    if (!r) return { ok: false, message: '' };
    const res = UniversalSheetElement.editResult(r.result);
    if (res.ok) { this.hideEntryError(); this.edited(col, row, text); }
    return res;
  }

  /** For an outside formula bar: commits its text to the active cell (one undo step). */
  setActiveCellText(text: string, o: { validate?: boolean } = {}): EditResult {
    const { col, row } = this.sel;
    // `validate` (the formula bar): the cell's data validation runs as when typing; Stop refuses, Warning and Information ask
    const alert = o.validate && !this.editing ? this.entryAlert(col, row, text) : null;
    if (alert) {
      const L = this.uiText;
      const msg = [alert.title, alert.message || L.dvMessage].filter(Boolean).join('\n');
      this.dispatchEvent(new CustomEvent('us-validation-alert', { detail: { ...alert } }));
      const ask = (q: string): boolean => { try { return window.confirm(q); } catch { return true; } };
      if (alert.style === 'stop' || !ask(alert.style === 'warning' ? `${msg}\n${L.dvContinue}` : msg)) {
        return { ok: false, message: alert.message || L.dvMessage };
      }
    }
    const r = this.route('enter', [text], { kind: 'edit' });
    if (!r) return { ok: false, message: '' };
    const res = UniversalSheetElement.editResult(r.result);
    if (!res.ok) this.dispatchEvent(new CustomEvent('us-entry-error', { detail: { message: res.message } }));
    else this.edited(col, row, text);
    return res;
  }

  /** A refused entry (Excel opens a box; here a label under the editor + the event). */
  private entryError: HTMLDivElement | null = null;
  private showEntryError(message: string): void {
    this.dispatchEvent(new CustomEvent('us-entry-error', { detail: { message } }));
    if (!message || !this.editor) return;
    const tip = this.entryError ??= document.createElement('div');
    tip.textContent = message;
    tip.setAttribute('role', 'alert');
    tip.style.cssText =
      `position:absolute;left:${this.editor.offsetLeft}px;top:${this.editor.offsetTop + this.editor.offsetHeight + 2}px;` +
      'z-index:7;background:#fdecea;color:#8a1c1c;border:1px solid #e0a3a3;border-radius:3px;' +
      'padding:3px 8px;font:12px Segoe UI,Arial,sans-serif;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.15);';
    if (!tip.isConnected) this.wrap.appendChild(tip);
    this.editor.addEventListener('input', () => this.hideEntryError(), { once: true });
  }
  private hideEntryError(): void {
    this.entryError?.remove();
  }

  /** Repositions the editor (scroll/zoom). Without an edit in progress: nothing. */
  private repositionEditor(): void {
    // the list, the input message and the alert are placed from the grid: a scroll closes or moves them
    if (this.listBox) this.closeValidationList();
    if (this.promptTip?.isConnected) this.updatePromptTip();
    if (!this.editor || !this.editing) return;
    const merge = this.mergeAt(this.editing.col, this.editing.row);
    const firstCol = merge ? merge.firstCol : this.editing.col;
    const lastCol = merge ? merge.lastCol : this.editing.col;
    const firstRow = merge ? merge.firstRow : this.editing.row;
    const lastRow = merge ? merge.lastRow : this.editing.row;
    const left = HEADER_W + this.colX(firstCol);
    const top = HEADER_H + this.rowY(firstRow);
    const w = (this.xs[lastCol] ?? 0) - (this.xs[firstCol - 1] ?? 0);
    const h = (this.ys[lastRow] ?? 0) - (this.ys[firstRow - 1] ?? 0);
    this.editor.style.left = `${left}px`;
    this.editor.style.top = `${top}px`;
    this.editor.style.width = `${Math.max(w, 60)}px`;
    this.editor.style.height = `${Math.max(h, 18)}px`;
    if (this.alertBox) {
      this.alertBox.style.left = `${left}px`;
      this.alertBox.style.top = `${top + Math.max(h, 18) + 2}px`;
    }
  }

  private ensureVisible(target: { col: number; row: number } = this.sel): void {
    const v = this.view;
    if (!v) return;
    const col = Math.min(target.col, v.maxCol), row = Math.min(target.row, v.maxRow);
    const vw = this.canvas.clientWidth - HEADER_W;
    const vh = this.canvas.clientHeight - HEADER_H;
    const fw = this.frozenW();
    const fh = this.frozenH();
    // frozen cells are always visible; the others scroll the [frozen..viewport] window of the main quadrant
    if (col > v.frozenCols) {
      const left = this.xs[col - 1] ?? 0;
      const right = this.xs[col] ?? 0;
      if (left - this.scrollX < fw) this.scrollX = left - fw;
      else if (right - this.scrollX > vw) this.scrollX = right - vw;
    }
    if (row > v.frozenRows) {
      const top = this.ys[row - 1] ?? 0;
      const bottom = this.ys[row] ?? 0;
      if (top - this.scrollY < fh) this.scrollY = top - fh;
      else if (bottom - this.scrollY > vh) this.scrollY = bottom - vh;
    }
    this.scrollX = Math.max(0, this.scrollX);
    this.scrollY = Math.max(0, this.scrollY);
  }

  // ---- painting ----

  private paint(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);

    const v = this.view;
    if (!v) {
      // opening (the session is on its way) or an error (the message box shows it): nothing to draw
      if (this.openGen > 0 || this.errorInfo) return;
      ctx.fillStyle = '#888';
      ctx.font = '14px Segoe UI, Arial';
      ctx.fillText(this.uiText.empty, 20, 30);
      return;
    }
    if (this.paintFrame(ctx, W, H) && !v.chartsheet && this.xs.length) this.paintScrollbars(ctx, W, H);
  }

  /** One frame of the engine's display list on the canvas; false when it could not be made (it stays blank until the next one). */
  private paintFrame(ctx: CanvasRenderingContext2D, W: number, H: number): boolean {
    const b = this.live();
    if (!b) return false;
    try {
      const host = this.host_();
      if (this.paintedSheet !== this.sheetIndex) { b.activate(this.sheetIndex, host); this.paintedSheet = this.sheetIndex; }
      b.setAccent(this.accent());
      this.status.textContent = rowColToRef(this.sel.col, this.sel.row);
      b.paint(ctx, {
        sheet: this.sheetIndex, width: W, height: H, dpr: window.devicePixelRatio || 1, scrollX: this.scrollX, scrollY: this.scrollY, zoom: this.zoom,
        selection: [this.sel.col, this.sel.row, this.range.c1, this.range.r1, this.range.c2, this.range.r2],
        capture: this.capture, ...(this.editing ? { editing: [this.editing.col, this.editing.row] as [number, number] } : {}),
      }, host);
      return true;
    } catch (e) {
      this.paintedSheet = -1;
      this.commandFailed('paint', e);
      return false;
    }
  }

  /**
   * Paints columns 1..nCols × rows 1..nRows of sheet `index` at 100%, without headers, selection or frozen panes, on a canvas of
   * the EXACT size of the region — what Excel draws in a linked picture (camera) of the same range. The extents of the sheet grow to
   * the region and stay. Returns the size in px.
   */
  renderRegionToCanvas(index: number, canvas: HTMLCanvasElement, nCols: number, nRows: number): { w: number; h: number } {
    const e = this.live();
    if (!this.views[index] || !e) return { w: 0, h: 0 };
    try {
      e.setAccent(this.accent());
      const out = e.region(canvas, index, nCols, nRows, this.host_());
      this.paintedSheet = -1;
      if (index === this.sheetIndex) this.recalcGrid();
      return out;
    } catch (x) { this.commandFailed('region', x); return { w: 0, h: 0 }; }
  }

  /**
   * Resolves when the workbook is open, the fonts of its styles are resolved, a frame asked its pictures and they are decoded
   * (captures, exports, harnesses). Resolves (without waiting) when the load failed.
   */
  async drawingsReady(): Promise<void> {
    try { await this.readyPromise; } catch { return; }
    const e = this.live();
    if (!e) return;
    await this.fontResolver.resolve(['Aptos Narrow', 'Arial', ...e.fontNames()]).catch(() => {});
    this.paint();
    await e.settled();
  }

  private paintScrollbars(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const mx = this.maxScrollX();
    const my = this.maxScrollY();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    if (my > 0) {
      const track = H - HEADER_H;
      const thumb = Math.max(24, (track * (this.canvas.clientHeight - HEADER_H)) / (this.ys[this.ys.length - 1] ?? 1));
      const top = HEADER_H + (track - thumb) * (this.scrollY / my);
      ctx.fillRect(W - 10, top, 8, thumb);
    }
    if (mx > 0) {
      const track = W - HEADER_W;
      const thumb = Math.max(24, (track * (this.canvas.clientWidth - HEADER_W)) / (this.xs[this.xs.length - 1] ?? 1));
      const left = HEADER_W + (track - thumb) * (this.scrollX / mx);
      ctx.fillRect(left, H - 10, thumb, 8);
    }
  }
}

/** A column index (1-based) as letters (1→A, 27→AA). */
function colLetters(col: number): string {
  let s = '';
  let c = col;
  while (c > 0) { const r = (c - 1) % 26; s = String.fromCharCode(65 + r) + s; c = Math.floor((c - 1) / 26); }
  return s;
}

/** A block of cells, 1-based and inclusive. */
export interface SheetRange { c1: number; r1: number; c2: number; r2: number }

/** The visibility of a sheet (`<sheet state>`). */
export type SheetVisibility = 'visible' | 'hidden' | 'veryHidden';

/** The answer of a sheet tab command: `ok`, or why nothing changed. */
export type SheetTabResult = 'ok' | 'noSheet' | 'badName' | 'taken' | 'lastVisible' | 'pivot' | 'protected' | 'error';

/** Why Sort, Remove Duplicates or Filter changed nothing. */
export type SortRefusal = 'noSheet' | 'empty' | 'merge' | 'array' | 'table' | 'object' | 'hidden' | 'error';

/** The filter menu of one column (`filterItems`). */
export interface SheetFilterItems {
  values: { text: string; shown: boolean }[];
  blanks: boolean | null;
  active: boolean;
  other: boolean;
  truncated: boolean;
}

/** The line styles of a cell border, in the order of Excel's Style list. */
export const BORDER_LINE_STYLES = [
  'hair', 'dotted', 'dashDotDot', 'dashDot', 'dashed', 'thin', 'mediumDashDotDot', 'slantDashDot', 'mediumDashDot', 'mediumDashed', 'medium', 'thick', 'double',
] as const;
export type BorderLineStyle = (typeof BORDER_LINE_STYLES)[number];
/** A border line: style and #RRGGBB colour. */
export interface BorderPen { style: BorderLineStyle; color: string }
/** The edges of a selection the Border tab sets. */
export const BORDER_EDGE_KEYS = ['top', 'bottom', 'left', 'right', 'insideH', 'insideV', 'diagUp', 'diagDown'] as const;
export type BorderEdgeKey = (typeof BORDER_EDGE_KEYS)[number];
/** `setBorderEdges`: a pen draws the edge, `null` clears it, a key left out keeps it. */
export type BorderEdges = Partial<Record<BorderEdgeKey, BorderPen | null>>;
/**
 * `getBorderState`: each edge's pen, `null` (no line) or `'mixed'` (lines that differ); `multiRow`/`multiCol` say whether the
 * selection (cut at the used area, a single merged cell counting as one) has lines inside it.
 */
export type BorderState = Record<BorderEdgeKey, BorderPen | null | 'mixed'> & { multiRow: boolean; multiCol: boolean };

/** Data Validation: what the cell accepts (`any` = any value, still with an input message). */
export type ValidationKind = 'any' | 'whole' | 'decimal' | 'list' | 'date' | 'time' | 'textLength' | 'custom';
/** The comparison of a whole number, decimal, date, time or text length. */
export type ValidationOperator =
  | 'between' | 'notBetween' | 'equal' | 'notEqual' | 'greaterThan' | 'lessThan' | 'greaterThanOrEqual' | 'lessThanOrEqual';
/** The error alert: Stop refuses, Warning asks to continue, Information only tells. */
export type ValidationErrorStyle = 'stop' | 'warning' | 'information';
/**
 * One validation as the dialog shows it. `source1`/`source2` are typed in the formula language of the workbook's locale: a
 * number, a date or a time, `=` and a formula or reference, or for a list its items separated by the locale's list separator.
 */
export interface SheetValidation {
  kind: ValidationKind;
  operator: ValidationOperator;
  source1: string;
  source2: string;
  ignoreBlank: boolean;
  dropdown: boolean;
  showInput: boolean;
  promptTitle: string;
  prompt: string;
  showError: boolean;
  errorStyle: ValidationErrorStyle;
  errorTitle: string;
  error: string;
}
/**
 * `getValidationState`: the active cell's validation; `mixed` = the selection holds more than one, `partial` = one covers only part
 * of it, `locked` = the selection touches a validation this editor does not change.
 */
export interface ValidationState { rule: SheetValidation | null; mixed: boolean; partial: boolean; locked: boolean }
/**
 * Why a validation was not set: no worksheet, a locked validation there, a bad kind or style, a source missing or unreadable, the
 * minimum above the maximum, a typed list over 255 characters or an item with a comma, a title or message too long; `error` = the
 * command failed.
 */
export type ValidationRefusal =
  | 'noSheet' | 'locked' | 'bad' | 'source1' | 'source2' | 'order' | 'listTooLong' | 'listComma' | 'tooLong' | 'error';
/** What Paste Special pastes. */
export type PasteWhat =
  | 'all' | 'formulas' | 'values' | 'formats' | 'validation' | 'allExceptBorders' | 'columnWidths' | 'formulasAndNumberFormats'
  | 'valuesAndNumberFormats';
/** Paste Special's operation with the destination's values. */
export type PasteOperation = 'none' | 'add' | 'subtract' | 'multiply' | 'divide';
/** The options of Paste Special. */
export interface PasteSpecialOptions { what: PasteWhat; operation?: PasteOperation; skipBlanks?: boolean; transpose?: boolean }
/**
 * Why Paste Special did nothing: no copy made here (`noClip`), the copy was a Cut, the selection is not a whole number of copies
 * (`size`), the paste runs past the sheet's edge, a validation this editor does not rewrite (`locked`); `error` = the command failed.
 */
export type PasteRefusal = 'noClip' | 'cut' | 'size' | 'edge' | 'locked' | 'error';
/** The alert of a typed value that breaks its cell's validation (empty title and message: the default text). */
export interface ValidationAlert { style: ValidationErrorStyle; title: string; message: string }

/**
 * Page Setup of the active sheet as the dialog shows it. `paper` is Excel's `paperSize` code (`null`: the sheet has no
 * `<pageSetup>`; print and the PDF use A4); `margins` are inches (left, right, top, bottom, header, footer; `null`: the sheet has
 * none; print and the PDF use 1.3, 1.3, 2, 2, 0.8 and 0.8 cm). `fit` = Fit to (pages wide, pages tall, 0 = automatic), `null` = Adjust to `scale` %. The header and footer are their left,
 * center and right sections with Excel's codes (`&P`, `&N`, `&D`, `&T`, `&F`, `&A`) as typed. `printArea`, `titleRows` and
 * `titleCols` are references of this sheet (`$A$1:$D$20`, `$1:$2`, `$A:$B`); empty = none.
 */
export interface SheetPageSetup {
  paper: number | null;
  landscape: boolean;
  scale: number;
  fit: [number, number] | null;
  firstPage: number | null;
  overThenDown: boolean;
  blackAndWhite: boolean;
  draft: boolean;
  margins: [number, number, number, number, number, number] | null;
  centerH: boolean;
  centerV: boolean;
  gridlines: boolean;
  headings: boolean;
  header: [string, string, string];
  footer: [string, string, string];
  scaleWithDoc: boolean;
  alignWithMargins: boolean;
  printArea: string;
  titleRows: string;
  titleCols: string;
}
/**
 * Why Page Setup was not applied: no worksheet (a chart sheet), a scale outside 10 to 400, a fit count above 32767, a negative margin,
 * a header or footer over 255 characters, a print area, rows or columns to repeat that are not of this sheet; `error` = the command
 * failed.
 */
export type PageSetupRefusal = 'noSheet' | 'scale' | 'fit' | 'firstPage' | 'margins' | 'tooLong' | 'area' | 'titleRows' | 'titleCols' | 'error';

/** The active cell's hyperlink as Insert Link opens on it; `text` is null when the text to display cannot be changed (a formula or
 * several cells). */
export interface HyperlinkState {
  has: boolean;
  target: string | null;
  location: string | null;
  tooltip: string | null;
  text: string | null;
}

/**
 * Why a link was not set or cleared: `noSheet` (no sheet open), `address` (neither an address nor a place, both, or an address over
 * 2,079 characters), `location` (the place is no cell of a known sheet and no defined name), `partial` (the selection cuts an existing
 * link), `large` (the selection is too big); `error` = the command failed.
 */
export type HyperlinkRefusal = 'noSheet' | 'address' | 'location' | 'partial' | 'large' | 'error';

/** Protect Sheet's boxes ("Allow all users of this worksheet to"), in the order of the file's attributes. */
export const PROTECT_BOXES = [
  'selectLockedCells', 'selectUnlockedCells', 'formatCells', 'formatColumns', 'formatRows', 'insertColumns', 'insertRows',
  'insertHyperlinks', 'deleteColumns', 'deleteRows', 'sort', 'autoFilter', 'pivotTables', 'objects', 'scenarios',
] as const;
export type ProtectBox = (typeof PROTECT_BOXES)[number];

/** Protect Sheet's boxes as Excel opens them: only the two selections are allowed. */
const DEFAULT_PROTECT_ALLOW: Record<ProtectBox, boolean> = Object.fromEntries(
  PROTECT_BOXES.map((k) => [k, k === 'selectLockedCells' || k === 'selectUnlockedCells']),
) as Record<ProtectBox, boolean>;

/** The active sheet's protection: `on`, whether it has a `password`, and what `allow`s its boxes give. */
export interface SheetProtection {
  on: boolean;
  password: boolean;
  allow: Record<ProtectBox, boolean>;
}

/**
 * Why a protection was not set or lifted: `nosheet` (no worksheet), `password` (the password does not match), `unsupported` (the file
 * hashes it in a way this editor cannot check), `protected` (the sheet's protection refuses the change); `error` = the command failed.
 */
export type ProtectRefusal = 'nosheet' | 'password' | 'unsupported' | 'protected' | 'failed' | 'error';

/** A defined name as the Name Manager lists it: `scope` is the index of its sheet tab (`null`: the workbook); `refersTo` is in the
 * formula language. */
export interface SheetDefinedName {
  name: string;
  scope: number | null;
  refersTo: string;
}

/**
 * Why a name was not made, changed or deleted: `noBook` (no workbook or no such sheet), `name` (Excel's rules: a letter, `_` or `\`
 * first, then letters, digits, `_`, `.`, `\`, `?`; no spaces, no cell reference, at most 255 characters), `taken` (the scope has the
 * name), `formula` (Refers to is no formula), `missing` (the name is gone); `error` = the command failed.
 */
export type NameRefusal = 'noBook' | 'name' | 'taken' | 'formula' | 'missing' | 'error';

/** Why an AutoFill changed nothing: the target does not extend the selection one way, merged cells or an array in the way. */
export type FillRefusal = 'noSheet' | 'shape' | 'merge' | 'array' | 'error';

/** Why Insert or Delete changed nothing: no worksheet, cells would leave the grid, an array or data table, merged cells, a table or
 * pivot table, a drawing, chart or comment, a filtered auto filter; `error` = the command failed (`us-error`). */
export type LinesRefusal = 'noSheet' | 'offSheet' | 'array' | 'merge' | 'table' | 'object' | 'filter' | 'error';

/** The limits of Excel's grid (row 1048576, column XFD). */
const MAX_ROWS = 1048576;
const MAX_COLS = 16384;

/** The formatting the bars apply (setFormat): font, fill, borders, alignment and number format. */
export interface SheetFormatChange {
  font?: FontChange;
  /** solid fill #RRGGBB; null = no fill */
  fill?: string | null;
  /** whole borders (they replace the cell's); null = no borders */
  border?: Border | null;
  align?: AlignChange;
  /** an item of Excel's list, a custom code or a built-in id */
  numFmt?: NumberFormatKind | { code: string } | { id: number; code?: string };
  /** Format Cells › Protection (refused while the sheet is protected) */
  protection?: { locked?: boolean; hidden?: boolean };
}

/** Find/Replace options (as Excel's box). */
export interface FindOptions {
  /** Match case */
  matchCase?: boolean;
  /** Match entire cell contents */
  wholeCell?: boolean;
  /** Look in: formulas (default) or the shown values */
  lookIn?: 'formulas' | 'values';
  /** Within: every sheet (default: the active one) */
  allSheets?: boolean;
  /** Find previous */
  backwards?: boolean;
}

/** "B2", "A1:C3", "C:E" (columns: rows 0) or "3:5" (rows: columns 0) → a 1-based rectangle. */
function parseRange(ref: string): { c1: number; r1: number; c2: number; r2: number } | null {
  const cols = /^([A-Z]{1,3}):([A-Z]{1,3})$/.exec(ref);
  if (cols) {
    const a = refToRowCol(`${cols[1]}1`).col, b = refToRowCol(`${cols[2]}1`).col;
    return { c1: Math.min(a, b), r1: 0, c2: Math.max(a, b), r2: 0 };
  }
  const rows = /^(\d+):(\d+)$/.exec(ref);
  if (rows) {
    const a = Number(rows[1]), b = Number(rows[2]);
    return a >= 1 && b >= 1 ? { c1: 0, r1: Math.min(a, b), c2: 0, r2: Math.max(a, b) } : null;
  }
  const m = /^([A-Z]{1,3}[0-9]+)(?::([A-Z]{1,3}[0-9]+))?$/.exec(ref);
  if (!m) return null;
  try {
    const s = refToRowCol(m[1]!), e = m[2] ? refToRowCol(m[2]) : s;
    if (s.row < 1 || e.row < 1) return null;
    return { c1: Math.min(s.col, e.col), r1: Math.min(s.row, e.row), c2: Math.max(s.col, e.col), r2: Math.max(s.row, e.row) };
  } catch { return null; }
}

customElements.define('universal-sheet', UniversalSheetElement);
