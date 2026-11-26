// The public comparison API of @universal-office/compare (0.10): two .docx as bytes in, the diff and both documents as
// the view shows them out. The Rust engine (`uo-compare.wasm`, uo-docx `compare`) does the reading and the diff; this
// module only loads it on demand (the first call fetches `chunks/uo-compare.wasm` next to the package, or the source
// given to `configureCompare`).
import { CompareError } from './errors.js';
import { setCompareSource, type CompareWasmSource } from './source.js';
import type { DiffView, DocDiff, DocDiffOptions } from './view.js';

export { CompareError };
export type { CompareWasmSource };

/** The defaults of a comparison: the histogram diff with word-level marks. */
export const DEFAULT_DOC_DIFF_OPTIONS: Readonly<Required<DocDiffOptions>> = Object.freeze({ algorithm: 'histogram', intraWord: true });

/** The bytes of a document: a `Uint8Array` (or an `ArrayBuffer`). */
export type DocxBytes = Uint8Array | ArrayBuffer;

const bytesOf = (x: DocxBytes, side: 'a' | 'b'): Uint8Array => {
  if (x instanceof Uint8Array) return x;
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  throw new CompareError(5, `compare: document ${side} is not a Uint8Array or ArrayBuffer`, '', side);
};

/**
 * Where `uo-compare.wasm` comes from, for the whole page: bytes, a URL or a `Response` (default: the file next to the
 * package's chunks). A module already loaded from another source is dropped.
 */
export function configureCompare(wasm: CompareWasmSource | undefined): void {
  setCompareSource(wasm);
}

/** Loads the compare module now (optional: the first comparison does it). Rejects with a `CompareError` (14). */
export async function loadCompareModule(): Promise<void> {
  await (await import('./engine.js')).load();
}

/**
 * Compares two .docx: the bodies in the final view of tracked changes, block by block (paragraphs and tables), with
 * word-level marks inside changed paragraphs and a row diff inside changed tables. Rejects with a `CompareError`
 * (5 when a document is not a readable .docx).
 */
export async function compareDocx(a: DocxBytes, b: DocxBytes, opts: DocDiffOptions = {}): Promise<DiffView> {
  const ab = bytesOf(a, 'a');
  const bb = bytesOf(b, 'b');
  const engine = await import('./engine.js');
  return engine.compareView(ab, bb, { algorithm: opts.algorithm ?? 'histogram', intraWord: opts.intraWord ?? true });
}

/** Only the diff of two .docx (the shape of the 0.9 `diffDocuments` result, over bytes). */
export async function diffDocx(a: DocxBytes, b: DocxBytes, opts: DocDiffOptions = {}): Promise<DocDiff> {
  return (await compareDocx(a, b, opts)).diff;
}
