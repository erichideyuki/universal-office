// Types of js/doc.mjs (the `.doc` converter module `uo-doc.wasm`) for its TS callers (TS7016: an `.mjs` module typed for `.ts`).

export type DocSource = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

export class DocError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, what: string, detail?: string);
}

export function isCompoundFile(bytes: Uint8Array | null | undefined): boolean;

export const DOC_RESERVE_MIN: number;
export const DOC_RESERVE_PER_BYTE: number;
export const DOC_RESERVE_MAX: number;
export function docReserveBytes(len: number, scale?: number): number;

export interface DocConverter {
  convert(bytes: Uint8Array, opts?: { reserveScale?: number }): Uint8Array;
  lastGrew(): boolean;
  memoryBytes(): number;
  liveBytes(): number | null;
}

export function bindDoc(exports: WebAssembly.Exports): DocConverter;

export const docStats: { conversions: number; instances: number };

export function convertDoc(bytes: Uint8Array, opts?: { wasm?: DocSource }): Promise<Uint8Array>;
