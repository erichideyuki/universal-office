/** Where the compare module (`uo-compare.wasm`) comes from: bytes, a URL or a `Response` (or a promise of one). */
export type CompareWasmSource =
  | Uint8Array
  | ArrayBuffer
  | string
  | URL
  | Response
  | Promise<Uint8Array | ArrayBuffer | Response>;

let source: CompareWasmSource | undefined;
let generation = 0;

/** The configured source (`undefined`: the package's `chunks/uo-compare.wasm`) and its generation. */
export function compareSource(): { source: CompareWasmSource | undefined; generation: number } {
  return { source, generation };
}

/** Sets the source for the whole page; a module already loaded from another source is dropped. */
export function setCompareSource(wasm: CompareWasmSource | undefined): void {
  source = wasm;
  generation++;
}
