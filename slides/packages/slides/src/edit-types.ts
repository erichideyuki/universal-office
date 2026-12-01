// The public types of the <universal-slides> editing API (what the methods take and return) and the lists the bars offer. The
// operations themselves run in the engine's editing session (uo-slides-editor.wasm, `SlidesEditSession`); these are only the
// shapes of their arguments (record core/docs/modules/uo-bindings.md "Slides Rust-only (as built)").

/** Position and size in EMU. */
export interface Frame { x: number; y: number; cx: number; cy: number }

/** A slide layout of the presentation (of any master). */
export interface LayoutInfo { path: string; name: string; type: string; master: string }

/** The entry transition of a slide, written in the `p:` namespace (opens in any version of the app). */
export interface TransitionSpec {
  /** fade, push, wipe, split, cover, pull, randomBar, circle, diamond, plus, wedge, wheel, zoom, dissolve, newsflash, blinds, checker, strips, comb, cut; 'none' = no effect */
  type: string;
  /** direction (push/wipe/cover/pull: l|r|u|d; split: in|out) */
  dir?: string;
  /** speed (`spd`) */
  speed?: 'fast' | 'med' | 'slow';
  /** advance on click (default true) */
  advanceOnClick?: boolean;
  /** advance by itself after N ms */
  advanceAfterMs?: number;
}

/** The effects this editor writes (all painted by the transition painter). */
export const TRANSITION_TYPES = ['none', 'fade', 'push', 'wipe', 'split', 'cover', 'pull', 'randomBar', 'circle', 'diamond', 'plus', 'wedge', 'wheel', 'zoom', 'dissolve', 'newsflash', 'blinds', 'checker', 'strips', 'comb', 'cut'] as const;

/** Shapes the editor inserts (Office preset geometries). */
export const INSERTABLE_SHAPES = ['rect', 'roundRect', 'ellipse', 'triangle', 'rtTriangle', 'diamond', 'pentagon', 'hexagon', 'parallelogram', 'trapezoid',
  'rightArrow', 'leftArrow', 'upArrow', 'downArrow', 'leftRightArrow', 'chevron', 'homePlate', 'star5', 'star6', 'heart', 'cloud', 'lightningBolt',
  'wedgeRectCallout', 'wedgeEllipseCallout', 'plus', 'donut', 'smileyFace', 'line'] as const;

/** Bring to front / Send to back (one level or all the way). */
export type ArrangeMode = 'front' | 'back' | 'forward' | 'backward';

/** Character formatting applied to the WHOLE text of a shape. */
export interface RunFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** points */
  size?: number;
  font?: string;
  /** #RRGGBB */
  color?: string;
}

/** The document properties (core.xml). */
export interface DocProperties {
  title?: string;
  subject?: string;
  author?: string;
  keywords?: string;
  description?: string;
  lastModifiedBy?: string;
  created?: string;
  modified?: string;
}

/** "Set Up Slide Show" (`<p:showPr>` of presProps). */
export interface ShowSettingsSpec {
  loop?: boolean;
  useTimings?: boolean;
  showAnimation?: boolean;
  kiosk?: boolean;
}

/** A copied shape: its XML and the relationships it cites (pictures with their bytes, to paste in another presentation). */
export interface ShapeClip {
  xml: string;
  rels: { id: string; type: string; target: string; external: boolean; bytes?: Uint8Array; contentType?: string }[];
  /** the shape's text (also goes as plain text to the system clipboard) */
  text: string;
  /** the editing session it came from (identity only: pasting into the same presentation shares the parts) */
  source: object;
  slidePath: string;
}
