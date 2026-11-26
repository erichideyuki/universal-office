// A font of the editor shell's registry under `engine="rust"` (wave B, W3; record core/docs/modules/uo-bindings.md "Write editor
// chrome without the TS engine (as built)"): the bytes and their glyph ids, nothing measured. Under the Rust engine the shell's
// registry (universal-write.ts `Registry`) only answers `canvasFont` (the CSS family of a face) and `markerPreview` (does the
// font have the bullet's glyph?); the TS engine's `SfntFont` parsed every font for metrics the session never uses. The glyph
// ids come from the session module (`uo_shell_glyph_ids`: uo-fonts `Face::glyph_id`, the port of `SfntFont.glyphId`), cached
// per code point. Imports nothing.

/** The glyph lookup of the session module, or null before the engine started. */
export type GlyphLookup = ((bytes: Uint8Array, cps: readonly number[]) => number[] | null) | null;

export class ShellFont {
  private readonly glyphs = new Map<number, number>();
  constructor(readonly bytes: Uint8Array, private readonly lookup: () => GlyphLookup) {}

  /** `SfntFont.glyphId(cp)` (0 = .notdef; 0 too before the engine started or for bytes the parser refuses). */
  glyphId(cp: number): number {
    const hit = this.glyphs.get(cp);
    if (hit !== undefined) return hit;
    const f = this.lookup();
    if (!f) return 0;
    const g = f(this.bytes, [cp])?.[0] ?? 0;
    if (this.glyphs.size >= 4096) this.glyphs.clear();
    this.glyphs.set(cp, g);
    return g;
  }
}
