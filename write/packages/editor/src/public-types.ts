// Public types of `@universal-office/write` that came from docx-core (record core/docs/modules/uo-bindings.md "Write editor chrome
// without the TS engine (as built)"): re-homed in the editor package so the public surface and the editor's Rust path do not
// import the TS engine. COPIED TYPES, verbatim (the same names and members as docx-core's `document.ts`, `inspect.ts`,
// `section-ops.ts`, `style-sheet.ts` and `watermark.ts` at the frozen reference), so they stay assignable both ways with the TS
// engine's own types while it exists (the TS path keeps using docx-core's).

/**
 * Inline content defined by a plugin. In the model it takes a single U+FFFC character; `fallbackText` is the text Word shows
 * inside a `w:sdt` and also the fallback when the plugin is not installed.
 */
export interface CustomInline {
  type: string;
  data: unknown;
  fallbackText: string;
}

/** A link of the document: `address` (external: http, mailto…) or `anchor` (an internal bookmark). */
export interface DocumentLink {
  address?: string;
  anchor?: string;
  /** visible text of the link (neighbouring runs with the same target joined) */
  text: string;
}

/** The kind of a section break. */
export type SectionType = 'nextPage' | 'continuous' | 'evenPage' | 'oddPage' | 'nextColumn';

export interface ColumnSpec {
  count: number;
  /** space between equal columns (twips; default 708) */
  spaceTwips?: number;
  /** own widths (w:equalWidth="0"): width and space after each column */
  widths?: { widthTwips: number; spaceTwips: number }[];
  /** line between columns */
  sep?: boolean;
}

export type ColumnPreset = 'one' | 'two' | 'three' | 'left' | 'right';

/** A change of a style property: a value, null = inherit (removed from the style). */
type Change<T> = T | null | undefined;

export interface StyleFormat {
  fontAscii?: Change<string>;
  szHalfPt?: Change<number>;
  bold?: Change<boolean>;
  italic?: Change<boolean>;
  underline?: Change<boolean>;
  strike?: Change<boolean>;
  allCaps?: Change<boolean>;
  smallCaps?: Change<boolean>;
  color?: Change<string>;
  charSpacingTwips?: Change<number>;
  alignment?: Change<'left' | 'center' | 'right' | 'both'>;
  spaceBeforeTwips?: Change<number>;
  spaceAfterTwips?: Change<number>;
  lineTwentieths?: Change<number>;
  indentLeftTwips?: Change<number>;
  indentRightTwips?: Change<number>;
  /** >0 first line, <0 hanging */
  indentFirstLineTwips?: Change<number>;
}

export type WatermarkLayout = 'diagonal' | 'horizontal';

export interface WatermarkTextSpec {
  kind: 'text';
  text: string;
  font: string;
  /** pt; absent = Auto (font-size:1pt, the box gives the size) */
  sizePt?: number;
  /** RRGGBB */
  color: string;
  semitransparent: boolean;
  layout: WatermarkLayout;
  /** language of the text (the dialog's w:lang), BCP 47 */
  lang?: string;
}

export interface WatermarkPictureSpec {
  kind: 'picture';
  data: Uint8Array;
  ext: string;
  /** file name (o:title) */
  title: string;
  /** scale in %; absent = Auto (the width of the text area) */
  scale?: number;
  washout: boolean;
}

export type WatermarkSpec = WatermarkTextSpec | WatermarkPictureSpec;

/** A watermark read from a header (what the dialog shows as the current state). */
export type WatermarkInfo =
  | (Omit<WatermarkTextSpec, 'kind'> & { kind: 'text'; widthPt: number; heightPt: number })
  | { kind: 'picture'; rid: string; title: string; washout: boolean; widthPt: number; heightPt: number };
