// Types of compare.mjs (the JS side of `uo-compare.wasm`; record core/docs/modules/uo-bindings.md "Diff on Rust (as built)").

export declare const VIEW_VERSION: 1;
export declare const STATUS: Record<number, string>;

/** An error of the compare module: 5 a document does not read (`side` says which), 7 too large, 14 no module. */
export declare class CompareError extends Error {
  constructor(status: number, detail?: string);
  readonly status: number;
  readonly detail: string;
  readonly side: 'a' | 'b' | null;
}

/** `DocEditKind` of the TS diff. */
export type DocEditKind = 'equal' | 'insert' | 'delete' | 'change';

/** 1-based, inclusive; `end = start - 1` is an empty range. */
export interface BlockRange { start: number; end: number }

/** A word inserted or deleted inside an aligned pair of a `change` edit (offsets in UTF-16 code units of the paragraph). */
export interface DocIntraEdit {
  kind: 'insert' | 'delete';
  side: 'a' | 'b';
  /** 0-based, the i-th aligned pair of the edit */
  pairOffset: number;
  startCh: number;
  endCh: number;
}

/** A row of the nested diff of a changed pair of tables (0-based rows). */
export interface TableRowEdit {
  kind: DocEditKind;
  aRows: number[];
  bRows: number[];
  formatOnly?: boolean;
}

export interface DocEdit {
  kind: DocEditKind;
  a: BlockRange;
  b: BlockRange;
  /** 0-based indices of the blocks of this edit in each document (`DiffView.a.blocks` / `.b.blocks`) */
  aBlocks: number[];
  bBlocks: number[];
  /** equal content, only the formatting changed */
  formatOnly?: boolean;
  importance?: 'important' | 'minor';
  intra?: DocIntraEdit[];
  /** per aligned pair: the diff of the rows (`null` when the pair is not table ↔ table) */
  tableRows?: (TableRowEdit[] | null)[];
}

export interface DocDiffStats { inserted: number; deleted: number; changed: number; formatOnly: number; equal: number }

/** The diff: the shape of the 0.9 `diffDocuments` result (`JSON.stringify` gives the same text). */
export interface DocDiff { edits: DocEdit[]; stats: DocDiffStats }

export interface DocDiffOptions {
  /** `histogram` (default) or `myers` */
  algorithm?: 'histogram' | 'myers';
  /** word-level marks inside changed paragraphs (default true) */
  intraWord?: boolean;
}

/** The low-level options: `unlimited` lifts the work limits (trusted input and parity harnesses only). */
export interface CompareCallOptions extends DocDiffOptions { unlimited?: boolean }

/**
 * Paragraph properties the view carries. Numbers are twips; an absent number is 0 (the element tests them for truth).
 */
export interface DiffParaProps {
  alignment?: string;
  indentLeftTwips: number;
  indentRightTwips: number;
  indentFirstLineTwips: number;
  spaceBeforeTwips: number;
  spaceAfterTwips: number;
  /** `w:shd` fill as written (RRGGBB, `auto`…) */
  shadingHex?: string;
  numbering?: { kind: string; ilvl: number };
}

export interface DiffRunProps {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  doubleStrike: boolean;
  allCaps: boolean;
  smallCaps: boolean;
  isMath: boolean;
  /** font size in half points (0 when the run does not say) */
  szHalfPt: number;
  underlineColor?: string;
  color?: string;
  highlight?: string;
  fontAscii?: string;
  /** `superscript` | `subscript` */
  vertAlign?: string;
  link?: string;
}

export interface DiffImage {
  /** the media's extension (png, jpeg, emf…) */
  ext: string;
  /** the image bytes (a view into the view buffer) */
  data: Uint8Array;
  widthTwips: number;
  heightTwips: number;
}

export interface DiffRun {
  /** the run's text (U+FFFC for an object) */
  text: string;
  props: DiffRunProps;
  image?: DiffImage;
}

export interface DiffParagraph { type: 'paragraph'; props: DiffParaProps; runs: DiffRun[] }

export interface DiffCell {
  gridSpan: number;
  shadingHex?: string;
  paragraphs: DiffParagraph[];
  /** tables nested in the cell (after its paragraphs) */
  tables: DiffTable[];
}

export interface DiffTable { type: 'table'; rows: { cells: DiffCell[] }[] }

export type DiffBlock = DiffParagraph | DiffTable;

/** One side: the blocks of the body in the final view of tracked changes (what the diff compared). */
export interface DiffDocument { blocks: DiffBlock[] }

/** The result of a comparison: the diff and both documents as the view shows them. */
export interface DiffView {
  diff: DocDiff;
  a: DiffDocument;
  b: DiffDocument;
  /** a work limit was reached: part of the script is coarse (valid, not minimal) or word marks were left out */
  limited: boolean;
}

export interface CompareBinding {
  viewBytes(a: Uint8Array, b: Uint8Array, opts?: CompareCallOptions): Uint8Array;
  compare(a: Uint8Array, b: Uint8Array, opts?: CompareCallOptions): DiffView;
  reserve(n: number): void;
  liveBytes(): number;
  memoryBytes(): number;
}

export declare function hasCompareExports(w: WebAssembly.Exports | Record<string, unknown>): boolean;
export declare function compareFlags(o?: CompareCallOptions): number;
export declare function bindCompare(w: WebAssembly.Exports | Record<string, unknown>): CompareBinding;
export declare function decodeView(bytes: Uint8Array): DiffView;
