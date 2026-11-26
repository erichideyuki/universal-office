// The engine math of the bars (record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as
// built)"): what the galleries, previews and dialogs of the chrome draw or compute with the ENGINE's helpers — list labels,
// the Fill Effects swatches, the shape outlines, the picture adjustments and effect thumbnails, the Shape Styles presets,
// the pattern names, the `.odt` sniff. The chrome is engine-agnostic and asks the kit of its element:
//
// - `engine="rust"`: `rust-chrome-kit.ts` over the editor's wasm module (src/session/shell_chrome.rs; the Rust ports of the
//   same helpers, equal outputs: tests/write_chrome_helpers.test.mjs and the gallery mode of editor_switch_completion.mjs);
// - the TS engine: `chrome-kit-ts.ts` (docx-core, docx-layout, drawingml), loaded only by a TS editor — Step 3 of the
//   Rust-only plan deletes it with the TS engine.
//
// This module imports no engine package; `kitOf(ed)` is synchronous once `prepareChromeKit(ed)` resolved (the chrome mounts
// after it).

/** `PathSeg` of drawingml. */
export type KitPathSeg =
  | { c: 'M' | 'L'; x: number; y: number }
  | { c: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { c: 'Q'; x1: number; y1: number; x: number; y: number }
  | { c: 'E'; cx: number; cy: number; rx: number; ry: number; a0: number; a1: number; ccw: boolean }
  | { c: 'Z' };

/** `Outline` of drawingml (`presetOutline`). */
export interface KitOutline { subs: KitPathSeg[][]; fill: boolean[]; stroke: boolean[] }

/** A `PageFillPaint` of docx-layout without an image (the Fill Effects swatches). */
export interface KitFillPaint {
  type: 'gradient' | 'gradientRadial' | 'pattern' | 'frame' | 'tile';
  c1: string;
  c2: string;
  stops?: { pos: number; color: string }[];
  angle: number;
  focus: number;
  focusPosition?: [number, number];
  gradientCenter?: boolean;
  pattern?: number[];
}

/** The picture look of an effect thumbnail (`PictureLook` of docx-layout: the members the effect galleries set). */
export interface KitPictureLook {
  shadow?: { kind: 'outer' | 'inner'; color: string; alpha: number; blurPt: number; distPt: number; dirDeg: number; sx?: number; sy?: number; kxDeg?: number; kyDeg?: number; algn?: string; rotWithShape?: boolean };
  reflection?: { blurPt: number; stA: number; stPos: number; endA: number; endPos: number; distPt: number; dirDeg: number; sy: number; algn?: string; rotWithShape?: boolean };
  glow?: { color: string; alpha: number; radPt: number };
  softEdgePt?: number;
}

export type KitAdjust = 'saturation' | 'temperature' | 'brightContrast' | 'sharpen';

export interface ChromeKit {
  /** `formatNumber(n, fmt, lang)` of docx-layout (a list label) */
  formatNumber(n: number, fmt: string | undefined, lang: string): string;
  /** `gradientTileRgba(f, w, h)` of docx-layout */
  gradientTile(f: KitFillPaint, w: number, h: number): Uint8Array;
  /** `patternRgba({ type: 'pattern', c1: fg, c2: bg, angle: 0, focus: 0, pattern: patternRows(prst) ?? [] })` */
  patternTile(prst: string, fg: string, bg: string): Uint8Array;
  /** `resolveColor2(color2, color1)` of docx-core */
  resolveColor2(c2: string | undefined, c1: string): string;
  /** `oneColorGradientColor2(degree)` of docx-core */
  oneColorGradientColor2(degree: number): string;
  /** `presetOutline(prst, w, h)` of drawingml */
  presetOutline(prst: string | undefined, w: number, h: number): KitOutline;
  /** `adjustSaturation(d, a)`, `adjustTemperature(d, a)`, `adjustBrightnessContrast(d, a, b)`, `adjustSharpen(d, w, h, a)` */
  adjust(kind: KitAdjust, d: Uint8ClampedArray, w: number, h: number, a: number, b?: number): void;
  /** `applyBlipFx(d, fx, { colors })` of a Recolor preset or a transparency; false for an unknown preset */
  blipPreview(fx: { recolor: string } | { alphaModFix: number }, colors: Record<string, string>, d: Uint8ClampedArray): boolean;
  /** `paintPicture(ctx, { t: 'image', x, y, w, h, pic }, bmp)` of docx-layout (`ctx` in twips) */
  paintPicturePreview(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; pic: KitPictureLook }, bmp: CanvasImageSource): void;
  /** `isOdt(bytes)` of docx-core */
  isOdt(b: Uint8Array): boolean;
  /** `SHAPE_STYLE_PRESETS` of drawingml (`[spPr, style]`, gallery order) */
  shapeStylePresets(): readonly (readonly [string, string])[];
  /** `Object.keys(PRESET_PATTERNS)` of drawingml */
  presetPatternNames(): readonly string[];
  /** `readStyleSheet(xml)` of docx-core (the table style dialog's `condState`) */
  readStyleSheet(xml: string): unknown;
  /** `patchTableStyleXml(xml, cond, f)` of docx-core (`f` a `TableCondFormat`) */
  patchTableStyleXml(xml: string, cond: string, f: Record<string, unknown>): string;
  /** `retitleTableStyleXml(xml, h)` of docx-core */
  retitleTableStyleXml(xml: string, h: { name?: string; basedOn?: string | null }): string;
}

interface KitOwner { readonly engine: 'ts' | 'rust' }

let tsKit: ChromeKit | null = null;
let rustKitOf: ((ed: KitOwner) => ChromeKit | null) | null = null;

/** The kit of an element (the chrome's galleries, previews and dialogs); `prepareChromeKit(ed)` must have resolved. */
export function kitOf(ed: KitOwner): ChromeKit {
  const k = ed.engine === 'rust' ? rustKitOf?.(ed) : tsKit;
  if (!k) throw new Error(`chrome kit of the ${ed.engine === 'rust' ? 'Rust' : 'TS'} engine not loaded (prepareChromeKit)`);
  return k;
}

/** Loads the kit of the element's engine (the TS kit only for a TS editor, the Rust one only under `engine="rust"`). */
export async function prepareChromeKit(ed: KitOwner): Promise<ChromeKit> {
  if (ed.engine === 'rust') {
    if (!rustKitOf) rustKitOf = (await import('./rust-chrome-kit.js')).rustChromeKit;
  } else if (!tsKit) {
    tsKit = (await import('./chrome-kit-ts.js')).TS_KIT;
  }
  return kitOf(ed);
}
