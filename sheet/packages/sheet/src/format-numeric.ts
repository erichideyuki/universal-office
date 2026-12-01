/**
 * `formatNumeric(value, code)`: the public number formatter of the package (pt-BR display, the 1900 date system), answered by the
 * Rust formatter (`uo-numfmt` through the sheet module's `uo_sheet_format_numeric`). Synchronous, so a module must be on the page:
 * any `<universal-sheet>` that opened a workbook, or `await loadFormatNumeric()` (0.10: there is no TypeScript formatter any
 * more; before a module is loaded `formatNumeric` throws — record core/docs/modules/uo-xlsx.md "Sheet Rust-only (as built)").
 */
import type { LoadSheetOptions } from '@universal-office/sheet-engine';

type Formatter = { formatNumeric(value: number, code: string): string };
let source: (() => Formatter | null) | null = null;

/** Called by the engine's module when it loads: the formatter of the sheet module on the page (or null). */
export function registerRustFormatter(f: () => Formatter | null): void { source = f; }

/** The value as Excel displays it with the format `code` (pt-BR). Throws until a sheet module is loaded (`loadFormatNumeric`). */
export function formatNumeric(value: number, code: string): string {
  const f = source?.();
  if (!f) throw new Error('formatNumeric: no sheet module is loaded — await loadFormatNumeric() first');
  return f.formatNumeric(value, code);
}

/** Loads the sheet module (`uo-sheet-editor.wasm`, unless one is already on the page) so `formatNumeric` can answer. */
export async function loadFormatNumeric(wasm?: LoadSheetOptions): Promise<void> {
  const m = await import('./rust-engine.js');
  await m.loadNumericFormatter(wasm);
}
