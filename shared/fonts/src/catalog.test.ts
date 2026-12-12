import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUNDLED, CJK_SLICED, SCRIPT_SUBSTITUTES, isScriptSubstituteFamily, parseSliceFamily, scriptSubstitute, sliceFileName } from './catalog.js';

describe('catalog — CJK slices and script substitutes', () => {
  it('CJK_SLICED is the manifest of tools/fonts/cjk (cjk-slices.json)', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../../tools/fonts/cjk/cjk-slices.json', import.meta.url), 'utf8'));
    const fams = manifest.families.map((f: { family: string; file: string; weights: { weight: number }[] }) => {
      expect(f.weights.map((w) => w.weight)).toEqual([400, 700]);
      return [f.family.toLowerCase(), { family: f.family, file: f.file }];
    });
    expect(CJK_SLICED).toEqual(Object.fromEntries(fams));
    // every CJK substitute is sliced; every other one is bundled
    for (const [, , open] of SCRIPT_SUBSTITUTES) expect(!!CJK_SLICED[open.toLowerCase()] !== !!BUNDLED[open.toLowerCase()]).toBe(true);
  });

  it('slice family names and files', () => {
    expect(parseSliceFamily('Noto Sans JP#12')).toEqual({ family: 'Noto Sans JP', file: 'notosansjp', id: '12' });
    expect(parseSliceFamily('noto serif kr#latin-ext')).toEqual({ family: 'Noto Serif KR', file: 'notoserifkr', id: 'latin-ext' });
    for (const n of ['Noto Sans JP', 'Noto Sans JP#', 'Carlito#1', '#1', 'Noto Sans JP#1 2']) expect(parseSliceFamily(n)).toBeUndefined();
    expect(sliceFileName('notosansjp', '12', 'regular')).toBe('notosansjp-400-12.ttf');
    expect(sliceFileName('notosansjp', '12', 'bold')).toBe('notosansjp-700-12.ttf');
    expect(sliceFileName('notosansjp', '12', 'boldItalic')).toBe('notosansjp-700-12.ttf');
    expect(sliceFileName('notosansjp', '12', 'italic')).toBe('notosansjp-400-12.ttf');
    expect(scriptSubstitute('MS Gothic', 'hani')).toBe('Noto Sans JP');
    expect(scriptSubstitute('Arial', 'Arab')).toBe('Noto Sans Arabic');
    expect(isScriptSubstituteFamily('Noto Sans Tamil')).toBe(true);
    expect(isScriptSubstituteFamily('Noto Serif TC')).toBe(true);
    expect(isScriptSubstituteFamily('Noto Sans TC#3')).toBe(true);
    expect(isScriptSubstituteFamily('Carlito')).toBe(false);
    expect(isScriptSubstituteFamily('Noto Sans')).toBe(false);
  });
});
