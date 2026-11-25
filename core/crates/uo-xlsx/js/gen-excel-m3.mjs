// The synthetic workbooks of the Excel oracle for the M3/M5 gate questions (record core/docs/modules/uo-xlsx.md
// "Excel oracle for the M3/M5 questions"): SH1 (a `<c r>` on another `<row r>`, cells/rows without `r`, out of
// order), SH7 (duplicate `<row>` elements and cells), SH8 (a row emptied by a clear), SH3 (cached values of a
// workbook that recalculates on open). Pure Node, deterministic (the zip of uo-pptx/js/lib/zip.mjs).
//
//   node core/crates/uo-xlsx/js/gen-excel-m3.mjs            writes tests/oracle/excel-m3/in/*.xlsx + cases.json
//   node core/crates/uo-xlsx/js/gen-excel-m3.mjs --check    committed == regenerated
//
// The measurement is tools/excel-m3.ps1 (Excel COM, invisible) through tools/parallel/word-lock.mjs; this script's
// `--collect <dir>` turns Excel's saved copies into the committed `saved/<case>.sheet1.xml`.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipBytes } from '../../uo-pptx/js/lib/zip.mjs';
import { unzip } from './lib/unzip.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
export const ORACLE_DIR = resolve(here, '..', 'tests', 'oracle', 'excel-m3');

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const FULL = '<calcPr calcId="191029" fullCalcOnLoad="1"/>';

/** A one-sheet package; styles: xf 0 = default, xf 1 = bold. */
export function book(sheetData, { calcPr = FULL, sheetPr = '' } = {}) {
  const sheet = `${XML}<worksheet xmlns="${NS}" xmlns:r="${NSR}">${sheetPr}<sheetData>${sheetData}</sheetData></worksheet>`;
  const ct = ['<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'];
  const rels = [`<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>`, `<Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/>`];
  return zipBytes([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${ct.join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${NSR}"><fileVersion appName="xl" lastEdited="7" lowestEdited="7" rupBuild="27425"/><workbookPr/><sheets><sheet name="Plan1" sheetId="1" r:id="rId1"/></sheets>${calcPr}</workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PKG_REL}">${rels.join('')}</Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', sheet],
  ]);
}

const v = (r, x) => `<c r="${r}"><v>${x}</v></c>`;
const f = (r, x) => `<c r="${r}"><f>${x}</f></c>`;
/** A formula row 20 that shows what the calculation sees at the probed positions. */
const probes = (...refs) => `<row r="20">${refs.map((x, i) => f(`${String.fromCharCode(65 + i)}20`, x)).join('')}</row>`;

/**
 * The cases. `probe`: cells whose Value2/Formula/Text the script reads (besides the used range); `ops`: the
 * operations of the SH8/SH3 modes (`tools/excel-m3.ps1`).
 */
export const CASES = [
  // ---- SH1: the position of a cell whose `r` names another row
  { id: 'sh1-other-row', q: 'SH1', xml: `<row r="3">${v('A3', 1)}${v('B5', 7)}</row>${probes('B3', 'B5', 'SUM(A1:Z9)', 'COUNT(A3:Z3)', 'COUNT(A5:Z5)')}` },
  { id: 'sh1-earlier-row', q: 'SH1', xml: `<row r="5">${v('B3', 7)}</row>${probes('B3', 'B5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-collide', q: 'SH1', xml: `<row r="3">${v('B5', 7)}</row><row r="5">${v('B5', 8)}</row>${probes('B3', 'B5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-collide-later', q: 'SH1', xml: `<row r="3">${v('B3', 1)}</row><row r="5">${v('B3', 8)}</row>${probes('B3', 'B5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-noref-after-other', q: 'SH1', xml: `<row r="3">${v('B5', 7)}<c><v>8</v></c></row>${probes('B3', 'B5', 'C3', 'C5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-noref-cells', q: 'SH1', xml: `<row r="3">${v('A3', 1)}<c><v>2</v></c>${v('E3', 5)}<c><v>6</v></c></row>${probes('A3', 'B3', 'E3', 'F3', 'SUM(A1:Z9)')}` },
  { id: 'sh1-noref-rows', q: 'SH1', xml: `<row r="2">${v('A2', 1)}</row><row>${v('A3', 2)}</row><row><c><v>3</v></c></row>${probes('A2', 'A3', 'A4', 'SUM(A1:Z9)')}` },
  { id: 'sh1-noref-row-first', q: 'SH1', xml: `<row><c><v>1</v></c></row><row><c><v>2</v></c></row>${probes('A1', 'A2', 'SUM(A1:Z9)')}` },
  { id: 'sh1-cells-out-of-order', q: 'SH1', xml: `<row r="3">${v('C3', 3)}${v('A3', 1)}</row>${probes('A3', 'C3', 'SUM(A1:Z9)')}` },
  { id: 'sh1-rows-out-of-order', q: 'SH1', xml: `<row r="5">${v('A5', 5)}</row><row r="3">${v('A3', 3)}</row>${probes('A3', 'A5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-bad-ref', q: 'SH1', xml: `<row r="3">${v('A3', 1)}<c r="zz"><v>2</v></c></row>${probes('A3', 'B3', 'SUM(A1:Z9)')}` },
  // ---- SH7: duplicate `<row r>` elements and duplicate cells
  { id: 'sh7-dup-row-adjacent', q: 'SH7', xml: `<row r="3">${v('A3', 1)}${v('B3', 2)}</row><row r="3">${v('B3', 20)}${v('C3', 30)}</row>${probes('A3', 'B3', 'C3', 'SUM(A3:Z3)')}` },
  { id: 'sh7-dup-row-apart', q: 'SH7', xml: `<row r="3">${v('A3', 1)}${v('B3', 2)}</row><row r="4">${v('A4', 4)}</row><row r="3">${v('B3', 20)}${v('C3', 30)}</row>${probes('A3', 'B3', 'C3', 'A4', 'SUM(A3:Z3)')}` },
  { id: 'sh7-dup-cell', q: 'SH7', xml: `<row r="3">${v('B3', 2)}${v('B3', 20)}</row>${probes('B3', 'SUM(A3:Z3)')}` },
  { id: 'sh7-dup-row-attrs', q: 'SH7', xml: `<row r="3" ht="30" customHeight="1">${v('A3', 1)}</row><row r="3" hidden="1">${v('B3', 2)}</row>${probes('A3', 'B3', 'SUM(A3:Z3)')}` },
  // second pass (after the first results): the state the rules keep
  { id: 'sh7-dup-row-attrs-none', q: 'SH7', xml: `<row r="3" ht="30" customHeight="1">${v('A3', 1)}</row><row r="3">${v('B3', 2)}</row>${probes('A3', 'B3', 'SUM(A3:Z3)')}` },
  { id: 'sh7-dup-row-lower-col', q: 'SH7', xml: `<row r="3">${v('B3', 2)}${v('C3', 3)}</row><row r="3">${v('A3', 10)}</row>${probes('A3', 'B3', 'C3', 'SUM(A3:Z3)')}` },
  { id: 'sh7-dup-row-noref', q: 'SH7', xml: `<row r="3">${v('A3', 1)}${v('B3', 2)}</row><row r="3"><c><v>10</v></c></row>${probes('A3', 'B3', 'C3', 'SUM(A3:Z3)')}` },
  { id: 'sh1-rows-5-3-4', q: 'SH1', xml: `<row r="5">${v('A5', 5)}</row><row r="3">${v('A3', 3)}</row><row r="4">${v('A4', 4)}</row>${probes('A3', 'A4', 'A5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-rows-5-3-6', q: 'SH1', xml: `<row r="5">${v('A5', 5)}</row><row r="3">${v('A3', 3)}</row><row r="6">${v('A6', 6)}</row>${probes('A3', 'A5', 'A6', 'SUM(A1:Z9)')}` },
  { id: 'sh1-rows-5-3-noref', q: 'SH1', xml: `<row r="5">${v('A5', 5)}</row><row r="3">${v('A3', 3)}</row><row><c><v>9</v></c></row>${probes('A3', 'A4', 'A5', 'A6', 'SUM(A1:Z9)')}` },
  { id: 'sh1-rows-back-attrs', q: 'SH1', xml: `<row r="5">${v('A5', 5)}</row><row r="3" ht="30" customHeight="1">${v('A3', 3)}</row>${probes('A3', 'A5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-cells-c-a-b', q: 'SH1', xml: `<row r="3">${v('C3', 3)}${v('A3', 1)}${v('B3', 2)}</row>${probes('A3', 'B3', 'C3', 'SUM(A1:Z9)')}` },
  { id: 'sh1-other-then-lower', q: 'SH1', xml: `<row r="3">${v('B5', 7)}${v('A3', 1)}</row>${probes('A3', 'B3', 'B5', 'SUM(A1:Z9)')}` },
  { id: 'sh1-dropped-then-noref', q: 'SH1', xml: `<row r="3">${v('C3', 3)}${v('A3', 1)}<c><v>2</v></c></row>${probes('A3', 'B3', 'C3', 'D3', 'SUM(A1:Z9)')}` },
  // ---- SH8: rows emptied by a clear (ops in excel-m3.ps1), and empty rows in the file
  {
    id: 'sh8-base', q: 'SH8',
    xml: `<row r="2">${v('A2', 1)}</row><row r="3" ht="30" customHeight="1">${v('A3', 1)}</row><row r="4"><c r="A4" s="1"><v>1</v></c></row><row r="5">${v('A5', 1)}${v('B5', 2)}</row><row r="6" spans="1:2"/><row r="7"/><row r="8" ht="20" customHeight="1"/><row r="9" s="1" customFormat="1">${v('A9', 1)}</row><row r="10" hidden="1">${v('A10', 1)}</row>`,
    ops: ['clear:A2', 'clear:A3', 'clear:A4', 'clear:A5', 'clear:A9', 'clear:A10'],
  },
  { id: 'sh8-noop', q: 'SH8', xml: `<row r="2">${v('A2', 1)}</row><row r="6" spans="1:2"/><row r="7"/><row r="8" ht="20" customHeight="1"/>`, ops: [] },
  { id: 'sh8-clearall', q: 'SH8', xml: `<row r="2"><c r="A2" s="1"><v>1</v></c></row><row r="3" ht="30" customHeight="1"><c r="A3" s="1"><v>1</v></c></row>`, ops: ['clearall:A2', 'clearall:A3'] },
  // ---- multi-cell writes: the counters of tools/excel-m3.ps1 -Mode multi as a file (the session test replays the steps)
  {
    id: 'mc-counters', q: 'MC',
    xml: `<row r="1"><c r="A1"><f>A1+1</f></c><c r="B1"><f>RAND()</f></c><c r="G1"><f>G1+1+0*RAND()</f></c><c r="K1"><f>SUM(C1:J10)</f></c></row>`,
    calcPr: '<calcPr calcId="191029" fullCalcOnLoad="1" iterate="1" iterateCount="1" iterateDelta="0.001"/>',
  },
  // ---- circular references: empty books with the iteration settings of the `cycles` scenarios (the session test replays
  // the Excel entries and operations on them)
  { id: 'cy-iter1', q: 'CY', xml: '', calcPr: '<calcPr calcId="191029" iterate="1" iterateCount="1" iterateDelta="0.001"/>' },
  { id: 'cy-iter5', q: 'CY', xml: '', calcPr: '<calcPr calcId="191029" iterate="1" iterateCount="5" iterateDelta="0.001"/>' },
  { id: 'cy-iter100', q: 'CY', xml: '', calcPr: '<calcPr calcId="191029" iterate="1" iterateCount="100" iterateDelta="0.001"/>' },
  { id: 'cy-noiter', q: 'CY', xml: '', calcPr: '<calcPr calcId="191029"/>' },
  // ---- SH3: cached values of a workbook that recalculates on open
  { id: 'sh3-fullcalc', q: 'SH3', xml: `<row r="1">${v('A1', 1)}<c r="B1"><f>A1+1</f><v>99</v></c><c r="C1"><f>RAND()</f><v>5</v></c></row>`, calcPr: '<calcPr calcId="191029" fullCalcOnLoad="1"/>' },
  { id: 'sh3-oldcalcid', q: 'SH3', xml: `<row r="1">${v('A1', 1)}<c r="B1"><f>A1+1</f><v>99</v></c><c r="C1"><f>RAND()</f><v>5</v></c></row>`, calcPr: '<calcPr calcId="124519"/>' },
  { id: 'sh3-current', q: 'SH3', xml: `<row r="1">${v('A1', 1)}<c r="B1"><f>A1+1</f><v>99</v></c><c r="C1"><f>RAND()</f><v>5</v></c></row>`, calcPr: '<calcPr calcId="191029"/>' },
];

/**
 * SH2: the texts written in A1:A<n> and the queries Excel's Range.Replace (case-insensitive, part and whole cell)
 * runs over them; letters whose case mapping depends on the locale or is not one-to-one.
 */
export const SH2 = {
  texts: ['İstanbul', 'ISTANBUL', 'istanbul', 'ıstanbul', 'i̇x', 'Straße', 'STRASSE', 'ΣΑΣ', 'σας',
    'ǅ', 'ǆ', 'Ǆ', 'Éa', 'éa', 'éa', 'Ａｂ', 'ab', 'K', 'Kk', 'ſ', 'ﬃ', 'ffi',
    'Å', 'å', 'Å', '𐐀', '𐐨', 'Ⓐ', 'ⓐ', 'Ꭰ', 'ꭰ', 'ǈ', 'ǉ'],
  queries: ['i', 'I', 'İ', 'ı', 'i̇', 'ß', 'ss', 'SS', 'σ', 'ς', 'Σ', 'ǅ', 'ǆ', 'é', 'e', 'É',
    'ａ', 'a', 'A', 'k', 'K', 's', 'ſ', 'ffi', 'ﬃ', 'å', 'Å', '𐐨', '𐐀', 'ⓐ', 'Ⓐ', 'ꭰ', 'Ꭰ',
    'ǈ', 'istanbul', 'İSTANBUL', 'ISTANBUL', 'straße', 'STRASSE'],
};

/**
 * SH2, every case pair: the code points that JavaScript's single-code-point toLowerCase/toUpperCase connect (union of
 * the classes, BMP and astral up to U+1FFFF), as ordered pairs [query, cell text]. Committed with the Unicode version of
 * the Node that wrote it (`--check` compares against the committed file, so regenerate only with the same Unicode).
 */
export function sh2Pairs() {
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  const join = (a, b) => { for (const x of [a, b]) if (!parent.has(x)) parent.set(x, x); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(Math.max(ra, rb), Math.min(ra, rb)); };
  for (let cp = 0; cp <= 0x1ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const s = String.fromCodePoint(cp);
    for (const t of [s.toLowerCase(), s.toUpperCase()]) { const a = [...t]; if (a.length === 1 && a[0] !== s) join(cp, a[0].codePointAt(0)); }
  }
  const classes = new Map();
  for (const k of [...parent.keys()].sort((a, b) => a - b)) { const r = find(k); if (!classes.has(r)) classes.set(r, []); classes.get(r).push(k); }
  const pairs = [];
  for (const c of classes.values()) for (const a of c) for (const b of c) if (a !== b) pairs.push([a, b]);
  return { unicode: process.versions.unicode, pairs };
}

/**
 * Find/Replace wildcards (`*`, `?`, `~`): texts written as text in A1:A<n>, the queries Excel's Range.Replace (part and
 * whole cell, match case off and on) and Range.Find/FindNext run over them, replacement texts with wildcard characters,
 * and `vals`: typed cells (numbers, a date, formulas, a boolean) searched through Find in formulas and in values and
 * changed through Replace (mode `wild` of tools/excel-m3.ps1).
 */
export const WILD = {
  texts: ['abc', 'aXc', 'ac', 'abbc', 'a*c', 'a?c', 'a~c', 'a~*c', 'x𐐀y', 'xéy', 'XÉY', 'a(b)c(d)e', 'banana', 'abcabc',
    '~', 'a~', '*', '?', 'a\nb', 'İstanbul', 'ab', 'aaa', 'x𐐀𐐀y', 'é', '~~', 'a~b', 'AbC', 'x\uD800y', 'a~?c', 'b',
    // second pass: backtracking (the first fit of each piece after a lazy star)
    'aab', 'abxbc', 'abcabxd', 'a*b*c', 'xaaab'],
  queries: ['a*c', 'a?c', 'a??c', '*', '?', '??', 'a*', '*c', '*b*', '~*', '~?', '~~', '~', 'a~', 'a~c', 'a~~c', 'a~*c',
    '~a', 'a~b', 'x?y', 'x??y', 'x*y', '(*)', 'b*c', 'an*a', 'a*a', '?a', 'a?', '*a', 'a**c', '*?', '?*', 'ABC', 'a?C',
    '~*~?', 'a?b', 'a*b', 'X?Y', 'i*', 'e?', '*~', 'a~?c', 'b?', 'a*~', 'a~~', 'x?', 'b',
    '*ab', 'a*bc', 'a*b?d', '?*?', '*?*', 'a*?', '*~*', 'a*a*b', 'x*a?b'],
  // third pass (mode `wildx`): an escaped wildcard right after a star (`*~*` matched only "a*b*c" in part, nothing whole)
  x: {
    texts: ['*', 'a*', 'a*c', '*a', 'a*b*c', 'a**c', '~', 'a~', 'a~c', '?', 'a?', 'a?b?c', '**', 'a~b~c', 'ab', 'a*b', 'xa*b*c'],
    queries: ['*~*', '*~?', '*~~', 'x*~*', '*~*c', '*~*~*', '?~*', 'a~*', '*a~*', '*b~*', 'a*~*', '*~*b', '**~*', '*?~*', '~**'],
  },
  repl: [['b', '*'], ['b', '~*'], ['b', '?'], ['b', '~'], ['b', '~~'], ['a*c', '[*]'], ['?', '#'], ['*', ''], ['b*', '']],
  vals: {
    queries: ['1*5', '1?3*', '*,5', '*.5', '1.234*', '1234,5', '1234.5', '*2025', '15/*', '=*', 'A1*', '*A1*', 'SOMA*', 'SUM*',
      '*def', 'abc*', '50%', '0,5', '*%', 'VERD*', 'TRUE', '-7*', '2469', '12?45', '?2345', '*', '45672', '*;*', '*,*'],
    replace: [['1*5', '{}'], ['SOMA', 'MÁXIMO'], ['SUM', 'MAX'], ['1234,5', '99'], ['1234.5', '99'], ['/2025', '/2026'],
      ['2', '9'], ['A?', 'B1'], ['*', 'x']],
  },
};

function generate() {
  const files = new Map();
  files.set('wild.json', `${JSON.stringify(WILD, null, 1)}\n`);
  for (const c of CASES) files.set(`in/${c.id}.xlsx`, book(c.xml, { calcPr: c.calcPr ?? FULL }));
  files.set('cases.json', `${JSON.stringify(CASES.map(({ id, q, ops }) => ({ id, q, ops: ops ?? null })), null, 1)}\n`);
  files.set('sh2.json', `${JSON.stringify(SH2, null, 1)}\n`);
  files.set('sh2-pairs.json', `${JSON.stringify(sh2Pairs())}\n`);
  return files;
}

/** Excel's saved copies (`<dir>/<case>.xlsx`) -> `saved/<case>.sheet1.xml` (the worksheet part only). */
function collect(dir) {
  mkdirSync(join(ORACLE_DIR, 'saved'), { recursive: true });
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.xlsx')).sort()) {
    const parts = unzip(readFileSync(join(dir, name)));
    const ws = parts.find((p) => p.name === 'xl/worksheets/sheet1.xml');
    if (!ws) continue;
    writeFileSync(join(ORACLE_DIR, 'saved', name.replace(/\.xlsx$/, '.sheet1.xml')), ws.data);
  }
}

/**
 * The JSON lines of tools/excel-m3.ps1 (`<dir>/excel-m3-<mode>.jsonl`) -> `results/<mode>.jsonl`: LF line ends, and the
 * absolute paths of Excel's repair logs cut to the file name.
 */
function results(dir) {
  mkdirSync(join(ORACLE_DIR, 'results'), { recursive: true });
  for (const mode of ['files', 'sh3', 'multi', 'sh2', 'sh2pairs', 'undo', 'wild', 'wildx', 'cycles']) {
    const src = join(dir, `excel-m3-${mode}.jsonl`);
    if (!existsSync(src)) continue;
    const lines = readFileSync(src, 'utf8').split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
    const out = lines.map((l) => {
      const o = JSON.parse(l);
      if (typeof o.log === 'string') o.log = o.log.replace(/[A-Za-z]:\\[^']*\\(?=[^\\']+\.xlsx')/g, '');
      return JSON.stringify(o);
    });
    writeFileSync(join(ORACLE_DIR, 'results', `${mode}.jsonl`), `${out.join('\n')}\n`);
  }
}

const argv = process.argv.slice(2);
if (argv[0] === '--collect') {
  collect(resolve(argv[1]));
} else if (argv[0] === '--results') {
  results(resolve(argv[1]));
} else {
  const files = generate();
  let bad = 0;
  for (const [rel, data] of files) {
    const p = join(ORACLE_DIR, rel);
    if (argv.includes('--check')) {
      if (!existsSync(p) || !Buffer.from(data).equals(readFileSync(p))) { console.error(`differs: ${rel}`); bad++; }
    } else {
      mkdirSync(join(p, '..'), { recursive: true });
      writeFileSync(p, data);
    }
  }
  if (bad) process.exit(1);
  console.log(`${argv.includes('--check') ? 'checked' : 'wrote'} ${files.size} files in ${ORACLE_DIR}`);
}
