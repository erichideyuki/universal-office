// The open script substitutes on the SCREEN of Slides and Sheet (record core/docs/modules/uo-fonts.md "Script fallbacks on the
// Slides and Sheet screens"). Those apps draw text with canvas `measureText`/`fillText` over CSS font stacks, so the browser
// picks the face per character: the stacks end with PowerPoint's or Excel's measured fallback families, each followed by its
// open substitute (`OFFICE_FALLBACKS`, generated from `uo_fonts::catalog`), and the substitutes are declared here as
// `FontFace`s the browser loads only when text needs them:
//
// - the 34 bundled Noto families (`<base>/<file>-regular|bold.ttf`), each with the `unicode-range` of the scripts it stands in
//   for (`SCRIPT_FACE_RANGES`);
// - the 8 sliced CJK families: first one placeholder each over Han, Hangul and Bopomofo (`CJK_RANGES`, a source that cannot
//   load). The browser tries it only when CJK text reaches that family; its failure fetches the slice table
//   (`cjk-slices.bin`, the one the Write engine reads) and declares the family's slices, one `FontFace` per slice and weight
//   with the slice's own ranges, so the browser downloads only the slices of the text on screen.
//
// Every load (and the slices' arrival) is told through `onChange` (coalesced), so the apps measure again.
import { BUNDLED, CJK_SLICED, SCRIPT_REGULAR_ONLY, bundledFileName, substitutesOf } from './catalog.js';
import type { DeclaredFace, FontEnvironment } from './environment.js';
import { CJK_RANGES, OFFICE_FALLBACKS, SCRIPT_FACE_RANGES } from './office-fallbacks.js';

/** The Office application whose fallback a stack follows: Slides (and Sheet's drawings) PowerPoint's, Sheet's cells Excel's. */
export type OfficeFallbackApp = 'powerpoint' | 'excel';

/**
 * The families a stack tries after the run's own face, in order: each of the run's slot faces (PowerPoint's `a:ea`, the theme's
 * script faces, `a:cs`) followed by its open substitutes, then the app's fallback families of every script (each followed by
 * its substitute; `serif` = the latin face is a serif, PANOSE). No duplicates.
 */
export function scriptFallbackFamilies(app: OfficeFallbackApp, serif: boolean, slotFaces: readonly string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (f: string): void => {
    const k = f.toLowerCase();
    if (f && !seen.has(k)) { seen.add(k); out.push(f); }
  };
  for (const f of slotFaces) {
    add(f);
    for (const s of substitutesOf(f)) add(s);
  }
  for (const f of OFFICE_FALLBACKS[app][serif ? 'serif' : 'sans']) add(f);
  return out;
}

const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'math', 'emoji']);
const quote = (f: string): string => `"${f.replace(/["\\]/g, '\\$&')}"`;

/** `families` inserted (quoted) before the generic family of a CSS stack (at the end when it has none); those already in it are skipped. */
export function withFallbacks(stack: string, families: readonly string[]): string {
  if (!families.length) return stack;
  const items = stack.split(',').map((s) => s.trim()).filter(Boolean);
  let at = items.findIndex((s) => GENERIC_FAMILIES.has(s.toLowerCase()));
  if (at < 0) at = items.length;
  const have = new Set(items.map((s) => s.replace(/^["']|["']$/g, '').toLowerCase()));
  const extra = families.filter((f) => !have.has(f.toLowerCase())).map(quote);
  items.splice(at, 0, ...extra);
  return items.join(', ');
}

// ───────────────────────── the slice table (cjk-slices.bin) ─────────────────────────

/** One sliced family of the table: its file stem, its weights and the CSS `unicode-range` of each slice id it has glyphs in. */
export interface CjkTableFamily {
  family: string;
  file: string;
  weights: number[];
  slices: { id: string; range: string }[];
}

/**
 * Reads `cjk-slices.bin` (format: tools/fonts/cjk/gen-table.mjs, `uo_fonts::cjk_slices::CjkSliceTable`): LEB128 varints after
 * `UOCJ` 01, the regions (id, slice ids, runs `start` delta + slice index byte, 0xFF a gap; a run covers up to the next start),
 * then the families (name, file, region, weights, absent ranges). Each family's slices get the region's runs less what the
 * family lacks. Throws on a table this code does not read.
 */
export function decodeCjkSliceTable(bytes: Uint8Array): CjkTableFamily[] {
  let p = 0;
  const byte = (): number => {
    if (p >= bytes.length) throw new RangeError('cjk-slices.bin: truncated');
    return bytes[p++]!;
  };
  const v = (): number => {
    let n = 0, mul = 1, b: number;
    do { b = byte(); n += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80 && mul < 2 ** 35);
    return n;
  };
  const name = (): string => {
    const n = v();
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(byte());
    return s;
  };
  if (String.fromCharCode(byte(), byte(), byte(), byte()) !== 'UOCJ' || byte() !== 1) throw new Error('cjk-slices.bin: not a slice table');
  const regions: { slices: string[]; runs: [number, number, number][] }[] = [];
  for (let r = v(); r > 0; r--) {
    name();
    const slices: string[] = [];
    for (let n = v(); n > 0; n--) slices.push(name());
    const starts: [number, number][] = [];
    let start = 0;
    for (let n = v(); n > 0; n--) { start += v(); starts.push([start, byte()]); }
    // [first, last, slice index] of every run that is not a gap
    const runs: [number, number, number][] = [];
    starts.forEach(([s, idx], i) => { if (idx !== 0xff && i + 1 < starts.length) runs.push([s, starts[i + 1]![0] - 1, idx]); });
    regions.push({ slices, runs });
  }
  const out: CjkTableFamily[] = [];
  for (let n = v(); n > 0; n--) {
    const family = name(), file = name(), region = regions[v()];
    const weights: number[] = [];
    for (let k = v(); k > 0; k--) weights.push(v());
    const absent: [number, number][] = [];
    let end = 0;
    for (let k = v(); k > 0; k--) { const a = end + v(); end = a + v(); absent.push([a, end]); }
    if (!region) throw new Error('cjk-slices.bin: a family of no region');
    const per = region.slices.map(() => [] as [number, number][]);
    let ai = 0;
    for (const [a0, b, idx] of region.runs) {
      let a = a0;
      while (ai < absent.length && absent[ai]![1] < a) ai++;
      for (let k = ai; k < absent.length && absent[k]![0] <= b && a <= b; k++) {
        const [x, y] = absent[k]!;
        if (x > a) per[idx]?.push([a, x - 1]);
        a = Math.max(a, y + 1);
      }
      if (a <= b) per[idx]?.push([a, b]);
    }
    const hex = (c: number): string => c.toString(16).toUpperCase();
    const slices = region.slices
      .map((id, i) => ({ id, range: per[i]!.map(([a, b]) => (a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`)).join(', ') }))
      .filter((s) => s.range);
    out.push({ family, file, weights, slices });
  }
  return out;
}

// ───────────────────────── the faces ─────────────────────────

/** A source that never loads: the placeholder of a CJK family until its slices are known. */
const PLACEHOLDER_SRC = 'url("data:font/ttf;base64,AAAA")';
const css = (url: string): string => `url("${url.replace(/["\\]/g, '\\$&')}")`;

export interface ScriptFacesHost {
  /** the base of the open fonts (`<base>/notosansarabic-regular.ttf`), null while there is none */
  baseUrl(): string | null;
  /** the slice table and the folder that served it (`FontResolver.cjkSliceTable`) */
  cjkSliceTable(): Promise<{ bytes: Uint8Array; dir: string } | undefined>;
  /** the faces of these families changed (loaded, declared): measure again */
  changed(families: string[]): void;
  /** a family now has faces declared here (the resolver counts them as its own, not the page's `@font-face`) */
  declared?(family: string): void;
}

/**
 * The script substitutes declared for the page (one per resolver). `declare()` is idempotent and does nothing until the base of
 * the open fonts is known; `generation` counts the changes (a face loaded, a family's slices declared).
 */
export class ScriptFaces {
  private declaredBase: string | null = null;
  private faces: DeclaredFace[] = [];
  private placeholders = new Map<string, DeclaredFace>();
  private table: Promise<{ fams: Map<string, CjkTableFamily>; dir: string } | undefined> | null = null;
  private pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped by every change told through `changed`. */
  generation = 0;

  constructor(private readonly env: FontEnvironment, private readonly host: ScriptFacesHost) {}

  /** Declares the faces once the base is known (again for a new base). */
  declare(): void {
    const base = this.host.baseUrl();
    if (!base || base === this.declaredBase || !this.env.declareFace) return;
    this.clear();
    this.declaredBase = base;
    for (const [key, range] of Object.entries(SCRIPT_FACE_RANGES)) {
      const b = BUNDLED[key];
      if (!b) continue;
      this.add(b.family, css(`${base}/${bundledFileName(b.file, 'regular')}`), { weight: '400', unicodeRange: range });
      if (!SCRIPT_REGULAR_ONLY.has(key)) this.add(b.family, css(`${base}/${bundledFileName(b.file, 'bold')}`), { weight: '700', unicodeRange: range });
    }
    for (const { family } of Object.values(CJK_SLICED)) {
      const ph = this.env.declareFace(family, PLACEHOLDER_SRC, { unicodeRange: CJK_RANGES });
      if (!ph) continue;
      this.host.declared?.(family);
      this.placeholders.set(family, ph);
      // the browser tried the family for CJK text and the placeholder failed: the family's slices come in
      ph.loaded.then(() => {}, () => { if (this.placeholders.get(family) === ph) void this.slicesOf(family); });
    }
  }

  /** Every face declared now (tests, a new base). */
  get count(): number {
    return this.faces.length + this.placeholders.size;
  }

  private add(family: string, src: string, d: FontFaceDescriptors): void {
    const f = this.env.declareFace?.(family, src, d);
    if (!f) return;
    this.host.declared?.(family);
    this.faces.push(f);
    f.loaded.then(() => this.tell(family), () => {});
  }

  private clear(): void {
    for (const f of this.faces) f.remove();
    for (const f of this.placeholders.values()) f.remove();
    this.faces = [];
    this.placeholders.clear();
  }

  /** The slices of a CJK family replace its placeholder. */
  private async slicesOf(family: string): Promise<void> {
    this.table ??= this.host.cjkSliceTable().then((t) => {
      if (!t) return undefined;
      const fams = new Map<string, CjkTableFamily>();
      for (const f of decodeCjkSliceTable(t.bytes)) fams.set(f.family.toLowerCase(), f);
      return { fams, dir: t.dir };
    }).catch(() => undefined);
    const p = this.table;
    const t = await p;
    if (!t) {
      if (this.table === p) this.table = null; // no table served: asked again by the next placeholder
      return;
    }
    const ph = this.placeholders.get(family);
    const f = t.fams.get(family.toLowerCase());
    if (!ph || !f) return;
    this.placeholders.delete(family);
    ph.remove();
    for (const s of f.slices) {
      for (const w of f.weights) {
        this.add(family, css(`${t.dir}/${f.file}-${w}-${s.id}.ttf`), { weight: String(w), unicodeRange: s.range });
      }
    }
    this.tell(family);
  }

  /** Tells the change, coalesced over a frame (many slices load together). */
  private tell(family: string): void {
    this.generation++;
    this.pending.add(family);
    this.timer ??= setTimeout(() => {
      this.timer = null;
      const fams = [...this.pending];
      this.pending.clear();
      this.host.changed(fams);
    }, 16);
  }
}
