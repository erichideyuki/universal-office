// The script substitutes on the Slides and Sheet screens (record core/docs/modules/uo-fonts.md "Script fallbacks on the Slides and
// Sheet screens"): the fallback tail of the stacks, the `FontFace`s declared with their `unicode-range` and no download, the CJK
// placeholders replaced by the slices of the table, and the PDF's script fonts.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom, type FakeDom } from '../../../write/test-support/fake-dom.js';
import { SCRIPT_REGULAR_ONLY, SCRIPT_SUBSTITUTES, BUNDLED } from './catalog.js';
import { browserEnvironment, type FontEnvironment } from './environment.js';
import { CJK_RANGES, OFFICE_FALLBACKS, SCRIPT_FACE_RANGES } from './office-fallbacks.js';
import { PdfScriptFonts } from './pdf-fonts.js';
import { FontResolver } from './resolver.js';
import { decodeCjkSliceTable, scriptFallbackFamilies, withFallbacks } from './script-faces.js';

/** A `cjk-slices.bin` (tools/fonts/cjk/gen-table.mjs's format) of one region and the families given. */
function encodeTable(region: { id: string; slices: string[]; runs: [number, number][] }, families: { family: string; file: string; absent: [number, number][] }[]): Uint8Array {
  const out = [...'UOCJ'].map((c) => c.charCodeAt(0));
  out.push(1);
  const v = (n: number): void => { do { let b = n & 0x7f; n = Math.floor(n / 128); if (n) b |= 0x80; out.push(b); } while (n); };
  const name = (s: string): void => { v(s.length); for (const c of s) out.push(c.charCodeAt(0)); };
  v(1);
  name(region.id);
  v(region.slices.length);
  for (const s of region.slices) name(s);
  v(region.runs.length);
  let prev = 0;
  for (const [start, slice] of region.runs) { v(start - prev); prev = start; out.push(slice); }
  v(families.length);
  for (const f of families) {
    name(f.family); name(f.file); v(0); v(2); v(400); v(700);
    v(f.absent.length);
    let end = 0;
    for (const [a, b] of f.absent) { v(a - end); v(b - a); end = b; }
  }
  return new Uint8Array(out);
}

// slice "a": U+4E00-4E0F; slice "b": U+4E10-4E1F and U+AC00-AC01; then a gap
const TABLE = encodeTable(
  { id: 'jp', slices: ['a', 'b'], runs: [[0x4e00, 0], [0x4e10, 1], [0x4e20, 0xff], [0xac00, 1], [0xac02, 0xff]] },
  [{ family: 'Noto Sans JP', file: 'notosansjp', absent: [[0x4e05, 0x4e06]] }, { family: 'Noto Serif JP', file: 'notoserifjp', absent: [] }],
);

describe('the Office fallback tail', () => {
  it('follows PowerPoint and Excel per script, each family followed by its open substitute', () => {
    const ppt = scriptFallbackFamilies('powerpoint', false);
    expect(ppt.slice(0, 2)).toEqual(['MS Gothic', 'Noto Sans JP']);
    expect(ppt.indexOf('Noto Serif Thai')).toBe(ppt.indexOf('Angsana New') + 1);
    const xl = scriptFallbackFamilies('excel', false);
    expect(xl.indexOf('Noto Sans Thai')).toBe(xl.indexOf('Tahoma') + 1);
    expect(xl).not.toContain('Angsana New');
    // serif: Han in Yu Gothic (Excel), MS Mincho first (PowerPoint); Arabic and Hebrew in Times New Roman (Excel)
    expect(scriptFallbackFamilies('excel', true).slice(0, 2)).toEqual(['Yu Gothic', 'Noto Sans JP']);
    expect(scriptFallbackFamilies('powerpoint', true).slice(0, 2)).toEqual(['MS Mincho', 'Noto Serif JP']);
    expect(scriptFallbackFamilies('excel', true)).toContain('Noto Naskh Arabic');
    // every open family of the tail is a script substitute
    const open = new Set(SCRIPT_SUBSTITUTES.map(([, , o]) => o));
    for (const list of [OFFICE_FALLBACKS.powerpoint.sans, OFFICE_FALLBACKS.excel.serif]) {
      for (const f of list) if (f.startsWith('Noto')) expect(open.has(f)).toBe(true);
    }
  });

  it('puts the run slot faces first, each with its substitutes, without duplicates', () => {
    const fams = scriptFallbackFamilies('powerpoint', false, ['MS Mincho', 'Arial']);
    expect(fams.slice(0, 5)).toEqual(['MS Mincho', 'Noto Serif JP', 'Arial', 'Noto Sans Arabic', 'Noto Sans Hebrew']);
    expect(fams.filter((f) => f === 'Arial')).toHaveLength(1);
  });

  it('is inserted before the generic family of a stack', () => {
    expect(withFallbacks('"Carlito", "Liberation Sans", sans-serif', ['MS Gothic', 'Noto Sans JP', 'Carlito']))
      .toBe('"Carlito", "Liberation Sans", "MS Gothic", "Noto Sans JP", sans-serif');
    expect(withFallbacks('"X"', ['Y'])).toBe('"X", "Y"');
  });

  it('every bundled substitute has a range; the regular-only ones are the manifest\'s', () => {
    for (const k of Object.keys(SCRIPT_FACE_RANGES)) expect(BUNDLED[k]).toBeDefined();
    expect(SCRIPT_FACE_RANGES['noto sans thai']).toBe('U+E00-E7F');
    expect(CJK_RANGES).toContain('U+4E00-9FFF');
    const manifest = JSON.parse(readFileSync(new URL('../../../tools/fonts/scripts/script-fonts.json', import.meta.url), 'utf8')) as {
      families: { family: string; files: { variant: string }[] }[];
    };
    const regularOnly = manifest.families.filter((f) => !f.files.some((x) => x.variant === 'bold')).map((f) => f.family.toLowerCase());
    expect([...SCRIPT_REGULAR_ONLY].sort()).toEqual(regularOnly.sort());
  });
});

describe('the slice table', () => {
  it('gives each family its slices less what it lacks', () => {
    const [jp, serif] = decodeCjkSliceTable(TABLE);
    expect(jp).toEqual({
      family: 'Noto Sans JP', file: 'notosansjp', weights: [400, 700],
      slices: [{ id: 'a', range: 'U+4E00-4E04, U+4E07-4E0F' }, { id: 'b', range: 'U+4E10-4E1F, U+AC00-AC01' }],
    });
    expect(serif!.slices[0]).toEqual({ id: 'a', range: 'U+4E00-4E0F' });
    expect(() => decodeCjkSliceTable(new Uint8Array([1, 2, 3, 4, 5, 6]))).toThrow();
  });

  it('reads the generated table (when `npm run fonts:cjk` made it)', () => {
    const bin = new URL('../../../tools/fonts/cjk/out/cjk-slices.bin', import.meta.url);
    if (!existsSync(bin)) return;
    const fams = decodeCjkSliceTable(new Uint8Array(readFileSync(bin)));
    expect(fams.map((f) => f.family)).toEqual([
      'Noto Sans JP', 'Noto Serif JP', 'Noto Sans SC', 'Noto Serif SC', 'Noto Sans TC', 'Noto Serif TC', 'Noto Sans KR', 'Noto Serif KR',
    ]);
    // 日 (U+65E5) is in exactly one slice of Noto Sans JP
    const inRange = (range: string, cp: number): boolean => range.split(', ').some((r) => {
      const [a, b] = r.slice(2).split('-').map((x) => parseInt(x, 16));
      return cp >= a! && cp <= (b ?? a!);
    });
    expect(fams[0]!.slices.filter((s) => inRange(s.range, 0x65e5))).toHaveLength(1);
  });
});

describe('ScriptFaces on the page (fake DOM)', () => {
  let dom: FakeDom;
  /** every FontFace made: family, src, descriptors and the hooks of its `loaded` */
  let made: { family: string; src: string; d: FontFaceDescriptors; resolve: () => void; reject: () => void }[];
  let fetched: string[];

  beforeEach(() => {
    dom = installFakeDom();
    made = [];
    fetched = [];
    class TestFontFace {
      readonly loaded: Promise<unknown>;
      constructor(readonly family: string, src: string, d: FontFaceDescriptors = {}) {
        let resolve!: () => void, reject!: () => void;
        this.loaded = new Promise<void>((y, n) => { resolve = y; reject = () => n(new Error('no font')); });
        // (the resolver's own `local()` probes are not ours)
        if (!src.startsWith('local(')) made.push({ family, src, d, resolve, reject });
      }
    }
    vi.stubGlobal('FontFace', TestFontFace);
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      const ok = url === '/fonts/cjk/cjk-slices.bin';
      return { ok, arrayBuffer: async () => TABLE.slice().buffer } as Response;
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('declares the substitutes with their ranges, fetches nothing, and swaps a CJK placeholder for its slices', async () => {
    const r = new FontResolver(browserEnvironment());
    expect(r.scriptFallbacks('excel', 'Calibri')).toContain('Noto Sans Thai');
    expect(made).toHaveLength(0); // no base yet: nothing declared
    r.configure({ baseUrl: '/fonts/' });
    const stack = r.officeStack('excel', 'Calibri', ['Arial']);
    expect(stack).toMatch(/"Tahoma", "Noto Sans Thai"/);
    expect(stack.endsWith(', sans-serif')).toBe(true);
    const bundled = Object.keys(SCRIPT_FACE_RANGES).length;
    const regularOnly = Object.keys(SCRIPT_FACE_RANGES).filter((k) => SCRIPT_REGULAR_ONLY.has(k)).length;
    expect(made).toHaveLength(bundled * 2 - regularOnly + 8);
    expect(dom.document.fonts.size).toBeGreaterThanOrEqual(made.length);
    const arabic = made.filter((m) => m.family === 'Noto Sans Arabic');
    expect(arabic.map((m) => [m.src, m.d.weight, m.d.unicodeRange])).toEqual([
      ['url("/fonts/notosansarabic-regular.ttf")', '400', SCRIPT_FACE_RANGES['noto sans arabic']],
      ['url("/fonts/notosansarabic-bold.ttf")', '700', SCRIPT_FACE_RANGES['noto sans arabic']],
    ]);
    expect(made.filter((m) => m.family === 'Noto Sans Math')).toHaveLength(1);
    expect(fetched.filter((u) => u.includes('noto') || u.includes('/cjk/'))).toEqual([]); // declared, not downloaded
    // ours, not the page's @font-face: never offered in a font picker
    const listed = await r.listFamilies();
    expect(listed.filter((f) => f.startsWith('Noto'))).toEqual([]);
    // declared once for the base
    r.officeStack('powerpoint', 'Cambria');
    expect(made).toHaveLength(bundled * 2 - regularOnly + 8);

    const changed: string[][] = [];
    r.onChange((f) => changed.push(f));
    // the browser needed Noto Sans JP for CJK text: its placeholder fails, the table comes, the slices are declared
    const ph = made.find((m) => m.family === 'Noto Sans JP' && m.d.unicodeRange === CJK_RANGES)!;
    const before = made.length;
    ph.reject();
    await vi.waitFor(() => expect(made.length).toBe(before + 4));
    expect(fetched.filter((u) => u.includes('noto') || u.includes('/cjk/'))).toEqual(['/fonts/cjk/cjk-slices.bin']);
    expect(made.slice(before).map((m) => [m.family, m.src, m.d.weight, m.d.unicodeRange])).toEqual([
      ['Noto Sans JP', 'url("/fonts/cjk/notosansjp-400-a.ttf")', '400', 'U+4E00-4E04, U+4E07-4E0F'],
      ['Noto Sans JP', 'url("/fonts/cjk/notosansjp-700-a.ttf")', '700', 'U+4E00-4E04, U+4E07-4E0F'],
      ['Noto Sans JP', 'url("/fonts/cjk/notosansjp-400-b.ttf")', '400', 'U+4E10-4E1F, U+AC00-AC01'],
      ['Noto Sans JP', 'url("/fonts/cjk/notosansjp-700-b.ttf")', '700', 'U+4E10-4E1F, U+AC00-AC01'],
    ]);
    expect(made.filter((m) => m.family === 'Noto Sans JP' && m.d.unicodeRange === CJK_RANGES)).toHaveLength(1);
    await vi.waitFor(() => expect(changed.flat()).toContain('Noto Sans JP'));
    // a slice loading is told too (the apps measure again)
    const gen = r.scriptGeneration;
    made[before]!.resolve();
    await vi.waitFor(() => expect(r.scriptGeneration).toBe(gen + 1));
  });
});

describe('PdfScriptFonts', () => {
  function env(files: Record<string, number>): { env: FontEnvironment; asked: string[] } {
    const asked: string[] = [];
    return {
      asked,
      env: {
        isInstalled: () => false,
        loadLocal: async () => false,
        addFace: async () => true,
        pageFamilies: () => new Map(),
        loadPageFamily: async () => {},
        fetchBytes: async (url) => { asked.push(url); const n = files[url]; return n ? new Uint8Array([n]) : null; },
        localAccess: null,
      },
    };
  }

  it('gives the open substitutes the export lacked, then the slice table, then the slices', async () => {
    const { env: e, asked } = env({
      '/f/liberationsans-regular.ttf': 1, '/f/notosansarabic-regular.ttf': 2, '/f/notosansarabic-bold.ttf': 3,
      '/f/notosansmath-regular.ttf': 4, '/f/cjk/cjk-slices.bin': 5, '/f/cjk/notosansjp-400-12.ttf': 6, '/f/cjk/notosansjp-700-12.ttf': 7,
    });
    const r = new FontResolver(e);
    r.configure({ baseUrl: '/f' });
    const p = new PdfScriptFonts(r);
    const first = await p.more([
      { family: 'Aptos', bold: false }, { family: 'MS Gothic', bold: false }, { family: 'Noto Sans JP', bold: false },
      { family: 'Noto Sans Arabic', bold: false }, { family: 'Noto Sans Arabic', bold: true }, { family: 'Noto Sans Math', bold: true },
    ]);
    expect(first!.cjkSlices).toEqual(new Uint8Array([5]));
    expect(first!.fonts.map((f) => [f.family, f.bold ?? false, f.bytes[0]])).toEqual([
      ['Noto Sans Arabic', false, 2], ['Noto Sans Arabic', true, 3], ['Noto Sans Math', false, 4],
    ]);
    expect(asked.some((u) => u.includes('aptos') || u.includes('msgothic'))).toBe(false);
    const second = await p.more([{ family: 'Noto Sans JP', bold: false }, { family: 'Noto Sans JP#12', bold: false }, { family: 'Noto Sans JP#12', bold: true }]);
    expect(second!.cjkSlices).toBeUndefined();
    expect(second!.fonts.map((f) => [f.family, f.name, f.bold ?? false, f.bytes[0]])).toEqual([
      ['Noto Sans JP#12', 'Noto Sans JP#12', false, 6], ['Noto Sans JP#12', 'Noto Sans JP#12', true, 7],
    ]);
    // nothing new: the export is final
    expect(await p.more([{ family: 'Noto Sans JP#12', bold: false }, { family: 'Noto Sans Arabic', bold: false }])).toBeNull();
  });
});
