import {
  convertXls, exportWorkbook, isCompoundFile, currentFormatter,
  type LoadSheetOptions, type SheetExportOptions,
} from '@universal-office/sheet-engine';
import { loadSheetEditorModule, currentSheetEditorModule, type SheetEditBook } from '@universal-office/sheet-editor-engine';
import { registerRustFormatter } from './format-numeric.js';

// `formatNumeric` answers from the sheet module on the page from now on
registerRustFormatter(currentFormatter);

/**
 * The engine of `<universal-sheet>` (record core/docs/modules/uo-xlsx.md "Sheet Rust-only (as built)"): loaded by a dynamic
 * `import()` on the first workbook, so the element's entry chunk carries no engine code. The modules (all next to this chunk):
 * `uo-sheet-editor.wasm` — the workbook, the calc, the editing session and the viewport's display list, one instance per page;
 * `uo-xls.wasm` — the `.xls` converter, fetched only when a `.xls` is opened; `uo-sheet-export.wasm` — the exporters, fetched on the
 * first export.
 */
const EDITOR_WASM_FILE = 'uo-sheet-editor.wasm';
const XLS_WASM_FILE = 'uo-xls.wasm';
const EXPORT_WASM_FILE = 'uo-sheet-export.wasm';

/** The sources of the element (`configureEngine`): `wasm` is the editor module. */
export type EngineSource = LoadSheetOptions & { rules?: 'excel' | 'ts-strict' };

function withDefaults(s: EngineSource | undefined): LoadSheetOptions {
  return {
    xlsWasm: s?.xlsWasm ?? new URL(XLS_WASM_FILE, import.meta.url),
    exportWasm: s?.exportWasm ?? new URL(EXPORT_WASM_FILE, import.meta.url),
  };
}

const editorWasm = (s: EngineSource | undefined): NonNullable<LoadSheetOptions['wasm']> => s?.wasm ?? new URL(EDITOR_WASM_FILE, import.meta.url);

/** A legacy Office file (a Compound File: `.xls`): it goes through the converter module first. */
export function isLegacyWorkbook(bytes: Uint8Array): boolean { return isCompoundFile(bytes); }

/** `.xls` → `.xlsx` bytes (the converter module); rejects when the file cannot be converted. */
export function xlsToXlsx(bytes: Uint8Array, source: EngineSource | undefined): Promise<Uint8Array> {
  return convertXls(bytes, withDefaults(source));
}

export type { SheetEditBook };

/** Instantiates the editor module (once per page); rejects when the file is not there or does not compile. */
export async function preloadSheetEditor(source: EngineSource | undefined): Promise<void> {
  await loadSheetEditorModule({ wasm: editorWasm(source), ...(source?.rules ? { rules: source.rules } : {}) });
}

/** The workbook in the editor module (`locale` = the `formula-locale`; empty bytes = a blank workbook); throws when it cannot open. */
export function openSheetEditor(bytes: Uint8Array, locale: string, _source?: EngineSource): SheetEditBook {
  const m = currentSheetEditorModule();
  if (!m) throw new Error('universal-sheet: the editor module is not instantiated');
  return m.open(bytes, { locale, seed: (Math.random() * 0xffffffff) >>> 0 || 1 });
}

/** Loads the editor module (when no sheet module is on the page) for `formatNumeric`. */
export async function loadNumericFormatter(source: EngineSource | undefined): Promise<void> {
  await preloadSheetEditor(source);
}

// ───────────────────────── exporters ─────────────────────────
// File > Download and Print export with `uo-sheet-export.wasm` (fetched on the first export, a fresh instance per export): the bytes
// are what `saveXlsx()` returns, so the edited session is exported as it is now.

export type { SheetExportOptions };

/** The format names of the module by the component's export kinds. */
const EXPORT_FORMAT: Record<string, string> = { pdf: 'pdf', ods: 'ods', csv: 'csv', tsv: 'tsv', html: 'html', md: 'markdown', xml: 'xml2003' };

/** One export of `xlsx` (`kind`: the component's export kind); rejects on any error. */
export function exportXlsx(xlsx: Uint8Array, kind: string, o: SheetExportOptions, source: EngineSource | undefined): Promise<Uint8Array> {
  const format = EXPORT_FORMAT[kind];
  if (!format) return Promise.reject(new Error(`export: unknown kind ${kind}`));
  return exportWorkbook(xlsx, format, o, withDefaults(source));
}
