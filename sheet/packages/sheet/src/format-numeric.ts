/**
 * `formatNumeric(value, code)`: the public number formatter of the package (pt-BR display, the 1900 date system). The name and the
 * signature stay (decision recorded in core/docs/modules/uo-xlsx.md "Sheet without the TS mirror (as built)"): the text comes from
 * the Rust formatter (`uo-numfmt` through the sheet module's `uo_sheet_format_numeric`) as soon as a sheet module is on the page
 * (any `<universal-sheet engine="rust">`, or after `await loadFormatNumeric()`); before that, until the TS engine is removed (0.10
 * step 3), the TS formatter answers — afterwards `formatNumeric` throws until `loadFormatNumeric()` resolves.
 */
import { formatValue } from '@universal-office/sheet-core';
import type { LoadSheetOptions } from '@universal-office/sheet-engine';

type Formatter = { formatNumeric(value: number, code: string): string };
let source: (() => Formatter | null) | null = null;

/** Called by the Rust engine's module when it loads: the formatter of the sheet module on the page (or null). */
export function registerRustFormatter(f: () => Formatter | null): void { source = f; }

/** The value as Excel displays it with the format `code` (pt-BR). */
export function formatNumeric(value: number, code: string): string {
  const f = source?.();
  if (f) return f.formatNumeric(value, code);
  return formatValue(value, code).text;
}

/** Loads a sheet module (the viewer's `uo-sheet.wasm`, unless one is already on the page) so `formatNumeric` answers from Rust. */
export async function loadFormatNumeric(wasm?: LoadSheetOptions): Promise<void> {
  const m = await import('./rust-engine.js');
  await m.loadNumericFormatter(wasm);
}
