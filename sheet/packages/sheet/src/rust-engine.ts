import {
  openSheetWorkbook, convertXls, exportWorkbook, isCompoundFile, currentFormatter, loadFormatter,
  type LoadSheetOptions, type SheetBook, type SheetExportOptions,
} from '@universal-office/sheet-engine';
import { loadSheetEditorModule, currentSheetEditorModule, type LoadSheetEditorOptions, type SheetEditBook } from '@universal-office/sheet-editor-engine';
import { registerRustFormatter } from './format-numeric.js';

// `formatNumeric` answers from the sheet module on the page from now on (S2)
registerRustFormatter(currentFormatter);

/**
 * `engine="rust"` of `<universal-sheet>` (read path: open, scroll, zoom, sheet tabs, selection display, frozen panes): the side of
 * the component of the TS/Rust switch (record core/docs/modules/uo-xlsx.md "C4 — as built", "SH3/SH6 — as built"). Loaded ONLY by a
 * dynamic `import()` when the attribute asks for the Rust engine — a sheet without it never downloads this module or the .wasm. The
 * Rust side lays out and emits the display list of the viewport; text measures (`measureText`), fonts and the canvas stay in the
 * browser, as do the scrollbars and the empty-state text.
 *
 * The modules (all next to this chunk): `uo-sheet.wasm`, the viewer, for a workbook whose open-recalc changes nothing;
 * `uo-sheet-editor.wasm`, the editor, which holds the calc and is the module of the workbooks that need the recalculation (SH3: their
 * first frame is already recalculated, as Excel's open) — one download serves both; `uo-xls.wasm`, the `.xls` converter, fetched
 * only when a `.xls` is opened (SH6).
 */
const WASM_FILE = 'uo-sheet.wasm';
const EDITOR_WASM_FILE = 'uo-sheet-editor.wasm';
const XLS_WASM_FILE = 'uo-xls.wasm';
const EXPORT_WASM_FILE = 'uo-sheet-export.wasm';

function withDefaults(s: LoadSheetOptions | undefined): LoadSheetOptions {
  return {
    ...s,
    wasm: s?.wasm ?? new URL(WASM_FILE, import.meta.url),
    calcWasm: s?.calcWasm ?? new URL(EDITOR_WASM_FILE, import.meta.url),
    xlsWasm: s?.xlsWasm ?? new URL(XLS_WASM_FILE, import.meta.url),
    exportWasm: s?.exportWasm ?? new URL(EXPORT_WASM_FILE, import.meta.url),
  };
}

/** A legacy Office file (a Compound File: `.xls`): it goes through the converter module first. */
export function isLegacyWorkbook(bytes: Uint8Array): boolean { return isCompoundFile(bytes); }

/** `.xls` → `.xlsx` bytes (the converter module); rejects when the file cannot be converted (the TS engine then opens it). */
export function xlsToXlsx(bytes: Uint8Array, source: LoadSheetOptions | undefined): Promise<Uint8Array> {
  return convertXls(bytes, withDefaults(source));
}

/** The workbook in the module that paints its first frame correctly (the viewer, or the calc module when the open recalculates). */
export function openSheetBook(bytes: Uint8Array, source: LoadSheetOptions | undefined): Promise<SheetBook> {
  return openSheetWorkbook(bytes, withDefaults(source));
}

// ───────────────────────── editor (frontier C5b) ─────────────────────────
// With `engine="rust"` the EDIT operations go to the editing session of `uo-sheet-editor.wasm` (the viewer's exports, the calc and
// `sheet-edit`; with the default sources the same instance as the calc viewer of SH3); its viewport replaces the viewer's frames once
// a workbook is open in it. The TS engine stays the default and takes over again when the module is missing or a command fails (the
// element reloads its model from the editor's last good save).

export type { SheetEditBook };

/** Instantiates the editor module (the component calls it with `engine="rust"`); rejects when the file is not there. */
export async function preloadSheetEditor(source: LoadSheetEditorOptions | undefined): Promise<void> {
  await loadSheetEditorModule({ ...source, wasm: source?.wasm ?? new URL(EDITOR_WASM_FILE, import.meta.url) });
}

/** The workbook in the editor module (`locale` = the `formula-locale`), or null while the module is not instantiated. */
export function openSheetEditor(bytes: Uint8Array, locale: string): SheetEditBook | null {
  return currentSheetEditorModule()?.open(bytes, { locale, seed: (Math.random() * 0xffffffff) >>> 0 || 1 }) ?? null;
}

/** Loads the viewer module (when no sheet module is on the page) for `formatNumeric`. */
export function loadNumericFormatter(source: LoadSheetOptions | undefined): Promise<void> {
  return loadFormatter(withDefaults(source));
}

// ───────────────────────── exporters ─────────────────────────
// With `engine="rust"` File > Download and Print export with `uo-sheet-export.wasm` (fetched on the first export, a fresh instance per
// export): the bytes are what `saveXlsx()` returns, so the edited session is exported as it is now, as the TS does. The TS exporters
// stay the fallback.

export type { SheetExportOptions };

/** The format names of the module by the component's export kinds. */
const EXPORT_FORMAT: Record<string, string> = { pdf: 'pdf', ods: 'ods', csv: 'csv', tsv: 'tsv', html: 'html', md: 'markdown', xml: 'xml2003' };

/** One export of `xlsx` (`kind`: the component's export kind); rejects on any error (the caller then exports with the TS). */
export function exportXlsx(xlsx: Uint8Array, kind: string, o: SheetExportOptions, source: LoadSheetOptions | undefined): Promise<Uint8Array> {
  const format = EXPORT_FORMAT[kind];
  if (!format) return Promise.reject(new Error(`export: unknown kind ${kind}`));
  return exportWorkbook(xlsx, format, o, withDefaults(source));
}
