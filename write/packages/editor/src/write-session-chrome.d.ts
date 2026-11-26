// Wave B (W3) of the Rust-only plan (record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as
// built)"): the chrome helpers of the session (core/crates/uo-wasm/js/session-chrome.mjs, typed by session-chrome.d.ts),
// declared for the editor's tsc in a file of its own (an augmentation of write-session.d.ts, as the wave-5 fronts do).
declare module '@universal-office/write-session' {
  export type ChromePathSeg =
    | { c: 'M' | 'L'; x: number; y: number }
    | { c: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { c: 'Q'; x1: number; y1: number; x: number; y: number }
    | { c: 'E'; cx: number; cy: number; rx: number; ry: number; a0: number; a1: number; ccw: boolean }
    | { c: 'Z' };
  export interface ChromeOutline { subs: ChromePathSeg[][]; fill: boolean[]; stroke: boolean[] }
  export interface ChromeFillPaint {
    type: 'gradient' | 'gradientRadial' | 'pattern' | 'frame' | 'tile';
    c1: string; c2: string; stops?: { pos: number; color: string }[]; angle: number; focus: number;
    focusPosition?: [number, number]; gradientCenter?: boolean; pattern?: number[];
  }
  export interface ChromeDmlColor { kind: string; val: string; lastClr?: string; mods?: [string, number][] }
  export type ChromeAdjust = 'saturation' | 'temperature' | 'brightContrast' | 'sharpen';
  export interface ChromeBinding {
    formatNumber(n: number, fmt: string | undefined, lang: string): string;
    gradientTile(f: ChromeFillPaint, width: number, height: number): Uint8Array;
    patternTile(prst: string, fg: string, bg: string): Uint8Array;
    resolveColor2(c2: string | undefined, c1: string): string;
    oneColorGradientColor2(degree: number): string;
    presetOutline(prst: string | undefined, width: number, height: number): ChromeOutline;
    adjust(kind: ChromeAdjust, d: Uint8ClampedArray | Uint8Array, width: number, height: number, a: number, b?: number): void;
    blipPreview(fx: { recolor: string } | { alphaModFix: number }, colors: Record<string, string>, d: Uint8ClampedArray | Uint8Array): boolean;
    resolveDmlColor(c: ChromeDmlColor, colors: Record<string, string>): string | undefined;
    paintPicturePreview(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; pic?: unknown }, bmp: CanvasImageSource): boolean;
    imagePixelInfo(b: Uint8Array): { w: number; h: number; dpi: number } | null;
    isOdt(b: Uint8Array): boolean;
    shapeStylePresets(): readonly (readonly [string, string])[];
    presetPatternNames(): readonly string[];
    /** `new SfntFont(bytes).glyphId(cp)` per code point; null for bytes the parser refuses */
    glyphIds(bytes: Uint8Array, cps: readonly number[]): number[] | null;
    /** `readStyleSheet(xml)` of docx-core (the table style dialog's `condState`) */
    readStyleSheet(xml: string): unknown;
    /** `patchTableStyleXml(xml, cond, f)` of docx-core (`f` a `TableCondFormat`) */
    patchTableStyleXml(xml: string, cond: string, f: Record<string, unknown>): string;
    /** `retitleTableStyleXml(xml, h)` of docx-core */
    retitleTableStyleXml(xml: string, h: { name?: string; basedOn?: string | null }): string;
  }
  export function bindChrome(exports: WebAssembly.Exports, uo: unknown): ChromeBinding;
}
