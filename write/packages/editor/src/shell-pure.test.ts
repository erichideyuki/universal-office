// The data and pure helpers moved into the editor shell (shell-pure.ts, shell-rules.ts, ole-sheet's blankXlsx; record
// core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as built)") against the TS engine's originals,
// over generated inputs. Deleted with docx-core (Step 3 of the Rust-only plan).
import { describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import {
  COLUMN_SPACE_DEFAULT as CORE_SPACE, DEFAULT_WRAP_POLYGON as CORE_POLY, DocxPackage, FORMULA_FUNCTIONS as CORE_FUNCS, isLanguageTag as coreIsLang,
  newTableStyleXml as coreNewTableStyle, TABLE_STYLE_CONDS as CORE_CONDS, WATERMARK_TEXTS as CORE_WM, WORD_PATTERNS as CORE_PATTERNS,
  columnsPresetOf as coreColumnsPresetOf, columnWidths as coreColumnWidths, contentWidth as coreContentWidth, maxColumns as coreMaxColumns,
  type SectPr,
} from '@universal-office/docx-core';
import {
  COLUMN_SPACE_DEFAULT, DEFAULT_WRAP_POLYGON, FORMULA_FUNCTIONS, isLanguageTag, newTableStyleXml, TABLE_STYLE_CONDS, WATERMARK_TEXTS, WORD_PATTERNS,
  columnsPresetOf, columnWidths, contentWidth, maxColumns,
} from './shell-pure.js';
import { blankXlsx } from './ole-sheet.js';

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

describe('shell-pure: the moved data equals docx-core', () => {
  it('the tables', () => {
    expect(WATERMARK_TEXTS).toEqual(CORE_WM);
    expect([...FORMULA_FUNCTIONS]).toEqual([...CORE_FUNCS]);
    expect(WORD_PATTERNS).toEqual(CORE_PATTERNS);
    expect(DEFAULT_WRAP_POLYGON).toEqual(CORE_POLY);
    expect([...TABLE_STYLE_CONDS]).toEqual([...CORE_CONDS]);
    expect(COLUMN_SPACE_DEFAULT).toBe(CORE_SPACE);
  });
});

describe('shell-pure: the moved helpers equal docx-core over generated inputs', () => {
  it('isLanguageTag', () => {
    const r = rng(3);
    const alpha = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_ é';
    const cases: (string | null | undefined)[] = [null, undefined, '', 'pt-BR', 'en', 'es-419', 'x', 'toolongtag', 'pt_BR', 'pt-', 'zh-Hant-TW'];
    for (let i = 0; i < 3000; i++) cases.push(Array.from({ length: Math.floor(r() * 12) }, () => alpha[Math.floor(r() * alpha.length)]).join(''));
    for (const c of cases) expect(isLanguageTag(c)).toBe(coreIsLang(c));
  });

  it('the columns of a section', () => {
    const r = rng(5);
    let n = 0;
    for (let i = 0; i < 4000; i++) {
      const sp = {
        pageWidthTwips: 8000 + Math.floor(r() * 12000), pageHeightTwips: 16838, marginLeftTwips: Math.floor(r() * 3000), marginRightTwips: Math.floor(r() * 3000),
        marginTopTwips: 1440, marginBottomTwips: 1440,
      } as unknown as SectPr;
      if (r() < 0.8) {
        const count = 1 + Math.floor(r() * 5), spaceTwips = Math.floor(r() * 1500);
        const cols: NonNullable<SectPr['cols']> = { count, spaceTwips, sep: r() < 0.5 };
        if (r() < 0.5) cols.widths = Array.from({ length: count }, () => ({ widthTwips: Math.floor(r() * 6000), spaceTwips: Math.floor(r() * 800) }));
        // the presets' own widths, so `columnsPresetOf` meets left/right
        if (count === 2 && r() < 0.3) {
          const W = coreContentWidth(sp), narrow = Math.round((W - 2 * spaceTwips) / 3), wide = W - narrow - spaceTwips, d = Math.floor(r() * 40) - 20;
          cols.widths = (r() < 0.5 ? [narrow + d, wide] : [wide, narrow + d]).map((w) => ({ widthTwips: w, spaceTwips }));
        }
        sp.cols = cols;
      }
      expect(contentWidth(sp)).toBe(coreContentWidth(sp));
      expect(maxColumns(sp)).toBe(coreMaxColumns(sp));
      expect(columnWidths(sp)).toEqual(coreColumnWidths(sp));
      expect(columnsPresetOf(sp)).toBe(coreColumnsPresetOf(sp));
      n++;
    }
    expect(n).toBe(4000);
  });

  it('newTableStyleXml', () => {
    const r = rng(9);
    const chars = 'aZ 1&<>"\'çé_-';
    for (let i = 0; i < 500; i++) {
      const s = (): string => Array.from({ length: Math.floor(r() * 10) }, () => chars[Math.floor(r() * chars.length)]).join('');
      const o = { id: s(), name: s(), ...(r() < 0.6 ? { basedOn: s() } : {}) };
      expect(newTableStyleXml(o)).toBe(coreNewTableStyle(o));
    }
  });
});

describe('ole-sheet: blankXlsx without the TS package', () => {
  /** the TS engine's version (before wave B): DocxPackage.empty(), parts replaced, save() */
  function before(lang: 'en' | 'pt' | 'es'): Uint8Array {
    const ref = blankXlsx(lang);
    // the same parts in the same order, through the engine's package
    const parts = unzipSync(ref);
    const pkg = DocxPackage.empty();
    for (const p of pkg.partNames()) pkg.removePart(p);
    for (const [name, data] of Object.entries(parts)) pkg.setPartText(name, new TextDecoder().decode(data));
    return pkg.save();
  }
  it('the same bytes as DocxPackage.save() for every language (one clock)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 25, 12, 0, 0));
    try {
      for (const lang of ['en', 'pt', 'es'] as const) expect(blankXlsx(lang)).toEqual(before(lang));
    } finally {
      vi.useRealTimers();
    }
  });
});
