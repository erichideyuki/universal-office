// The synthetic workbooks of the Excel print-layout oracle (record core/docs/modules/uo-xlsx.md "Print pagination — Excel
// measured (as built)"): one small package per print feature (page setup, margins, scale and fit, print areas and titles,
// manual and automatic breaks, headers and footers, hidden rows/columns, merges, overflow, the printed range, several
// sheets). Every cell text names its cell ("B7"), so the oracle can tell which cell landed on which page.
//
//   node core/crates/uo-xlsx/js/gen-print.mjs [--out <dir>]   (default tests/oracle/excel-print/in)
//
// Then Excel prints them (tools/excel-print.ps1) and tools/pdf-geom.py reads the geometry of its PDFs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { args, crateDir } from './lib/common.mjs';
import { DEFAULT_STYLES, buildPackage } from './lib/gen-export.mjs';

const a = args();
const out = a.opt('--out', join(crateDir, 'tests', 'oracle', 'excel-print', 'in'));
mkdirSync(out, { recursive: true });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (c) => { let s = ''; for (; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
const ref = (c, r) => `${colName(c)}${r}`;
const str = (c, r, t, s) => `<c r="${ref(c, r)}"${s ? ` s="${s}"` : ''} t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
const num = (c, r, v, s) => `<c r="${ref(c, r)}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`;
const NORMAL = '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>';

/** Rows r0..r1 × columns c0..c1 of cell-name texts; `rowAttr(r)` adds attributes, `cell(c, r)` overrides a cell. */
function grid({ r0 = 1, r1, c0 = 1, c1, rowAttr = () => '', cell = null, skip = () => false }) {
  const rows = [];
  for (let r = r0; r <= r1; r++) {
    const cells = [];
    for (let c = c0; c <= c1; c++) {
      if (skip(c, r)) continue;
      const x = cell ? cell(c, r) : undefined;
      cells.push(x === undefined ? str(c, r, ref(c, r)) : x);
    }
    rows.push(`<row r="${r}"${rowAttr(r)}>${cells.join('')}</row>`);
  }
  return rows;
}

/** A worksheet body in schema order. */
function ws({ pr = '', views = '', fmt = '<sheetFormatPr defaultRowHeight="15"/>', cols = '', rows = [], extraRows = [], merges = [], po = '', margins = NORMAL, setup = '', hf = '', rowBreaks = [], colBreaks = [] }) {
  const all = [...rows, ...extraRows].sort((x, y) => Number(/r="(\d+)"/.exec(x)[1]) - Number(/r="(\d+)"/.exec(y)[1]));
  const brk = (tag, ids, max) => (ids.length ? `<${tag} count="${ids.length}" manualBreakCount="${ids.length}">${ids.map((i) => `<brk id="${i}" max="${max}" man="1"/>`).join('')}</${tag}>` : '');
  return [pr ? `<sheetPr>${pr}</sheetPr>` : '', views, fmt, cols ? `<cols>${cols}</cols>` : '', `<sheetData>${all.join('')}</sheetData>`,
    merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '',
    po ? `<printOptions ${po}/>` : '', margins, setup ? `<pageSetup ${setup}/>` : '', hf, brk('rowBreaks', rowBreaks, 16383), brk('colBreaks', colBreaks, 1048575)].join('');
}
const hfEl = (attrs, parts) => `<headerFooter${attrs ? ` ${attrs}` : ''}>${Object.entries(parts).map(([k, v]) => `<${k}>${esc(v)}</${k}>`).join('')}</headerFooter>`;
const col = (min, max, width, extra = '') => `<col min="${min}" max="${max}" width="${width}" customWidth="1"${extra}/>`;
const dn = (items) => `<definedNames>${items.map(([n, sheet, f]) => `<definedName name="${n}" localSheetId="${sheet}">${esc(f)}</definedName>`).join('')}</definedNames>`;
const one = (xml, extra = {}) => ({ sheets: [{ name: 'Sheet1', xml }], ...extra });

// Styles of the font/alignment cases: xf 1 bold, 2 italic, 3 size 8, 4 size 20, 5 right, 6 center, 7 wrap, 8 top,
// 9 vcenter, 10 fill yellow, 11 thin border all, 12 red font, 13 size 36 bold italic, 14 number 0.00, 15 date
const RICH = [
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>',
  '<fonts count="7"><font><sz val="11"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>',
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="11"/><name val="Calibri"/><family val="2"/></font>',
  '<font><sz val="8"/><name val="Calibri"/><family val="2"/></font><font><sz val="20"/><name val="Calibri"/><family val="2"/></font>',
  '<font><sz val="11"/><color rgb="FFFF0000"/><name val="Calibri"/><family val="2"/></font><font><b/><i/><sz val="36"/><name val="Calibri"/><family val="2"/></font></fonts>',
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>',
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>',
  '<border><left style="thin"><color indexed="64"/></left><right style="thin"><color indexed="64"/></right><top style="thin"><color indexed="64"/></top><bottom style="thin"><color indexed="64"/></bottom><diagonal/></border></borders>',
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
  '<cellXfs count="16"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>',
  '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>',
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
].join('');

const G = (r1, c1, extra = {}) => grid({ r1, c1, ...extra });
const cases = {};

// ── page setup ──
cases['default'] = one(ws({ rows: G(70, 12), margins: '' }));
cases['normal-a4'] = one(ws({ rows: G(70, 12), setup: 'paperSize="9" orientation="portrait"' }));
cases['gridlines'] = one(ws({ rows: G(70, 12), po: 'gridLines="1"', setup: 'paperSize="9"' }));
cases['headings'] = one(ws({ rows: G(70, 12), po: 'headings="1"', setup: 'paperSize="9"' }));
cases['grid-head'] = one(ws({ rows: G(130, 30), po: 'gridLines="1" headings="1"', setup: 'paperSize="9"' }));
cases['widths'] = one(ws({
  cols: [col(1, 1, 2), col(2, 2, 5), col(4, 4, 13), col(5, 5, '20.7109375'), col(6, 6, 30), col(7, 7, 0.5), col(8, 8, 50), col(9, 9, 1)].join(''),
  rows: G(50, 10, { rowAttr: (r) => ({ 2: 8, 3: 21.75, 4: 30, 5: 45.5, 6: 4.5, 7: 60, 8: 0.75, 9: 100 }[r] !== undefined ? ` ht="${({ 2: 8, 3: 21.75, 4: 30, 5: 45.5, 6: 4.5, 7: 60, 8: 0.75, 9: 100 })[r]}" customHeight="1"` : '') }),
  po: 'gridLines="1"', setup: 'paperSize="9"',
}));
cases['margins'] = one(ws({ rows: G(70, 12), po: 'gridLines="1"', margins: '<pageMargins left="0.25" right="1.5" top="2" bottom="0.4" header="0.1" footer="1"/>', setup: 'paperSize="9"', hf: hfEl('', { oddHeader: '&CHEAD', oddFooter: '&CFOOT' }) }));
cases['letter-land'] = one(ws({ rows: G(70, 12), po: 'gridLines="1"', setup: 'paperSize="1" orientation="landscape"' }));
cases['land-nopaper'] = one(ws({ rows: G(70, 12), setup: 'orientation="landscape"' }));
cases['papers'] = { sheets: [[1, 'portrait'], [5, 'portrait'], [8, 'portrait'], [11, 'landscape'], [13, 'portrait'], [20, 'portrait'], [9, 'landscape'], [70, 'portrait']].map(([p, o], i) => ({
  name: `P${p}${o[0]}`, xml: ws({ rows: G(3, 2), setup: `paperSize="${p}" orientation="${o}"`, hf: hfEl('', { oddHeader: `&Cpaper ${p} ${o}` }) }),
})) };
cases['center'] = one(ws({ rows: G(10, 3), po: 'horizontalCentered="1" verticalCentered="1" gridLines="1"', setup: 'paperSize="9"' }));
cases['center-h'] = one(ws({ rows: G(70, 3), po: 'horizontalCentered="1"', setup: 'paperSize="9"' }));
for (const s of [10, 50, 75, 150, 400]) cases[`scale${s}`] = one(ws({ rows: G(130, 25), po: 'gridLines="1"', setup: `paperSize="9" scale="${s}"`, hf: hfEl('', { oddHeader: '&CHeader &P', oddFooter: '&LFooter left' }) }));
const FIT = '<pageSetUpPr fitToPage="1"/>';
cases['fit11'] = one(ws({ pr: FIT, rows: G(200, 20), setup: 'paperSize="9" fitToWidth="1" fitToHeight="1"' }));
cases['fit10'] = one(ws({ pr: FIT, rows: G(200, 20), setup: 'paperSize="9" fitToWidth="1" fitToHeight="0"' }));
cases['fit01'] = one(ws({ pr: FIT, rows: G(200, 20), setup: 'paperSize="9" fitToWidth="0" fitToHeight="1"' }));
cases['fit23'] = one(ws({ pr: FIT, rows: G(300, 40), setup: 'paperSize="9" fitToWidth="2" fitToHeight="3"' }));
cases['fit-small'] = one(ws({ pr: FIT, rows: G(10, 3), setup: 'paperSize="9" fitToWidth="1" fitToHeight="1"' }));
cases['fit-default'] = one(ws({ pr: FIT, rows: G(200, 20), setup: 'paperSize="9"' }));
cases['fit-breaks'] = one(ws({ pr: FIT, rows: G(60, 8), setup: 'paperSize="9" fitToWidth="1" fitToHeight="0"', rowBreaks: [20] }));
cases['fit-off-attrs'] = one(ws({ rows: G(200, 20), setup: 'paperSize="9" fitToWidth="1" fitToHeight="1"' }));
cases['order-down'] = one(ws({ rows: G(100, 20), setup: 'paperSize="9"', hf: hfEl('', { oddFooter: '&C&P' }) }));
cases['order-over'] = one(ws({ rows: G(100, 20), setup: 'paperSize="9" pageOrder="overThenDown"', hf: hfEl('', { oddFooter: '&C&P' }) }));
cases['firstpage'] = one(ws({ rows: G(100, 3), setup: 'paperSize="9" useFirstPageNumber="1" firstPageNumber="7"', hf: hfEl('', { oddFooter: '&CPage &P of &N' }) }));
cases['bw-draft'] = one(ws({ rows: G(10, 3, { cell: (c, r) => (r === 2 ? str(c, r, ref(c, r), 10) : r === 3 ? str(c, r, ref(c, r), 12) : undefined) }), setup: 'paperSize="9" blackAndWhite="1" draft="1"', po: 'gridLines="1"' }), { styles: RICH });
cases['rowheight-default'] = one(ws({ fmt: '<sheetFormatPr defaultRowHeight="20" customHeight="1"/>', rows: G(70, 3), po: 'gridLines="1"', setup: 'paperSize="9"' }));
cases['colwidth-default'] = one(ws({ fmt: '<sheetFormatPr defaultColWidth="15.7109375" defaultRowHeight="15"/>', rows: G(10, 12), po: 'gridLines="1"', setup: 'paperSize="9"' }));

// ── print areas, titles, breaks ──
cases['area'] = one(ws({ rows: G(40, 10), setup: 'paperSize="9"' }), { definedNames: dn([['_xlnm.Print_Area', 0, 'Sheet1!$B$3:$F$20']]) });
cases['areas'] = one(ws({ rows: G(40, 10), setup: 'paperSize="9"', hf: hfEl('', { oddFooter: '&C&P/&N' }) }), { definedNames: dn([['_xlnm.Print_Area', 0, 'Sheet1!$B$3:$C$5,Sheet1!$E$10:$G$12,Sheet1!$A$30:$J$90']]) });
cases['area-big'] = one(ws({ rows: G(20, 5), setup: 'paperSize="9"' }), { definedNames: dn([['_xlnm.Print_Area', 0, 'Sheet1!$A$1:$P$80']]) });
cases['titles'] = one(ws({ rows: G(150, 25), setup: 'paperSize="9"', hf: hfEl('', { oddFooter: '&C&P' }) }), { definedNames: dn([['_xlnm.Print_Titles', 0, 'Sheet1!$A:$A,Sheet1!$1:$2']]) });
cases['titles-rows'] = one(ws({ rows: G(150, 5), setup: 'paperSize="9"' }), { definedNames: dn([['_xlnm.Print_Titles', 0, 'Sheet1!$3:$4']]) });
cases['titles-area'] = one(ws({ rows: G(150, 8), setup: 'paperSize="9"' }), { definedNames: dn([['_xlnm.Print_Area', 0, 'Sheet1!$B$10:$H$140'], ['_xlnm.Print_Titles', 0, 'Sheet1!$1:$1']]) });
cases['breaks'] = one(ws({ rows: G(60, 8), setup: 'paperSize="9"', rowBreaks: [10, 25], colBreaks: [3] }));
cases['breaks-mixed'] = one(ws({ rows: G(120, 4), setup: 'paperSize="9"', rowBreaks: [70] }));
cases['breaks-outside'] = one(ws({ rows: G(20, 4), setup: 'paperSize="9"', rowBreaks: [40], colBreaks: [8] }));

// ── headers and footers ──
cases['hf-codes'] = one(ws({ rows: G(70, 3), setup: 'paperSize="9"', hf: hfEl('', {
  oddHeader: '&L&"Arial,Bold"&14Left &BB&B&CPage &P of &N&R&D &T', oddFooter: '&L&F&C&A&R&Z',
}) }));
cases['hf-styles'] = one(ws({ rows: G(10, 3), setup: 'paperSize="9"', hf: hfEl('', {
  oddHeader: '&Lit &Ihello&I u&Uline&U e&Edbl&E s&Sstrike&S&Cx&Xsup&X y&Ysub&Y a&&b&R&KFF0000red&K000000 black', oddFooter: '&L&12twelve &8eight&C&"-,Bold Italic"bi &"-,Regular"reg&R&20big',
}) }));
cases['hf-multiline'] = one(ws({ rows: G(10, 3), setup: 'paperSize="9"', hf: hfEl('', { oddHeader: '&LLine one\nLine two\nLine three&RRight', oddFooter: '&CA rather long footer text that goes on and on to see how the center section behaves when wide' }) }));
cases['hf-oddeven-first'] = one(ws({ rows: G(200, 3), setup: 'paperSize="9"', hf: hfEl('differentOddEven="1" differentFirst="1"', {
  oddHeader: '&LOdd &P', oddFooter: '&ROdd footer', evenHeader: '&LEven &P', evenFooter: '&REven footer', firstHeader: '&LFirst &P', firstFooter: '&RFirst footer',
}) }));
cases['hf-first-only'] = one(ws({ rows: G(100, 3), setup: 'paperSize="9"', hf: hfEl('differentFirst="1"', { oddHeader: '&COdd &P', firstHeader: '' }) }));
cases['hf-scale50'] = one(ws({ rows: G(130, 25), setup: 'paperSize="9" scale="50"', hf: hfEl('', { oddHeader: '&LLeft&CCenter&RRight', oddFooter: '&C&P' }) }));
cases['hf-noscale50'] = one(ws({ rows: G(130, 25), setup: 'paperSize="9" scale="50"', hf: hfEl('scaleWithDoc="0"', { oddHeader: '&LLeft&CCenter&RRight', oddFooter: '&C&P' }) }));
cases['hf-noalign'] = one(ws({ rows: G(30, 3), margins: '<pageMargins left="1.5" right="2" top="1" bottom="1" header="0.5" footer="0.5"/>', setup: 'paperSize="9"', hf: hfEl('alignWithMargins="0"', { oddHeader: '&LLeft&CCenter&RRight', oddFooter: '&LL&RR' }) }));
cases['hf-align'] = one(ws({ rows: G(30, 3), margins: '<pageMargins left="1.5" right="2" top="1" bottom="1" header="0.5" footer="0.5"/>', setup: 'paperSize="9"', hf: hfEl('', { oddHeader: '&LLeft&CCenter&RRight', oddFooter: '&LL&RR' }) }));
cases['hf-tall'] = one(ws({ rows: G(70, 3), margins: '<pageMargins left="0.7" right="0.7" top="0.2" bottom="0.2" header="0.3" footer="0.3"/>', setup: 'paperSize="9"', hf: hfEl('', { oddHeader: '&L&20Big header&R&36X', oddFooter: '&L&20Big footer' }) }));

// ── content ──
const hid = (r) => (r >= 5 && r <= 8 ? ' hidden="1"' : '');
cases['hidden'] = one(ws({ cols: col(3, 3, '8.7109375', ' hidden="1"'), rows: G(70, 12, { rowAttr: hid }), po: 'gridLines="1"', setup: 'paperSize="9"' }));
cases['merge-break'] = one(ws({
  rows: G(100, 12, { skip: (c, r) => (c >= 2 && c <= 3 && r >= 40 && r <= 60) || (r >= 5 && r <= 6 && c >= 9 && c <= 12), cell: (c, r) => undefined }),
  extraRows: [], merges: ['B40:C60', 'I5:L6'], po: 'gridLines="1"', setup: 'paperSize="9"',
}));
cases['overflow'] = one(ws({
  rows: G(5, 14, { cell: (c, r) => (r === 1 && c === 10 ? str(c, r, 'A long left text in J1 that overflows to the right across the break') : r === 1 && c > 10 ? null : r === 2 && c === 11 ? str(c, r, 'Right aligned text in K2 overflowing left', 5) : r === 2 && c < 11 && c > 6 ? null : r === 3 && c === 10 ? str(c, r, 'Centered text in J3 that spills both ways', 6) : (r === 3 && c >= 8 && c <= 12 && c !== 10) ? null : undefined) }).map((x) => x.replace(/null/g, '')),
  setup: 'paperSize="9"',
}), { styles: RICH });
cases['used-format'] = one(ws({ rows: G(5, 3), extraRows: [`<row r="40">${str(8, 40, '', 10).replace(/ t="inlineStr"><is>.*<\/is><\/c>/, '/>')}</row>`], setup: 'paperSize="9"' }), { styles: RICH });
cases['used-border'] = one(ws({ rows: G(5, 3), extraRows: [`<row r="30"><c r="M30" s="11"/></row>`], setup: 'paperSize="9"' }), { styles: RICH });
cases['used-rowstyle'] = one(ws({ rows: G(5, 3), extraRows: ['<row r="50" s="10" customFormat="1"/>'], cols: '<col min="15" max="15" width="9.140625" style="10"/>', setup: 'paperSize="9"' }), { styles: RICH });
cases['used-height'] = one(ws({ rows: G(5, 3), extraRows: ['<row r="45" ht="30" customHeight="1"/>'], cols: col(20, 20, 30), setup: 'paperSize="9"' }));
cases['sparse'] = one(ws({ rows: [`<row r="3">${str(4, 3, 'D3')}</row>`, `<row r="90">${str(15, 90, 'O90')}</row>`], setup: 'paperSize="9"' }));
cases['fonts'] = one(ws({
  cols: col(1, 6, 18),
  rows: [
    `<row r="1">${str(1, 1, 'bold', 1)}${str(2, 1, 'italic', 2)}${str(3, 1, 'eight', 3)}${str(4, 1, 'twenty', 4)}${str(5, 1, 'right', 5)}${str(6, 1, 'center', 6)}</row>`,
    `<row r="2" ht="45" customHeight="1">${str(1, 2, 'wrap this text into lines please', 7)}${str(2, 2, 'top', 8)}${str(3, 2, 'vcenter', 9)}${str(4, 2, 'fill', 10)}${str(5, 2, 'border', 11)}${str(6, 2, 'red', 12)}</row>`,
    `<row r="3">${num(1, 3, 1234.5)}${num(2, 3, 1234.5, 14)}${num(3, 3, 46000, 15)}${num(4, 3, -7)}${num(5, 3, '0.1')}${num(6, 3, 123456789012)}</row>`,
    `<row r="4" ht="46.5" customHeight="1">${str(1, 4, 'Big', 13)}</row>`,
  ],
  setup: 'paperSize="9"', po: 'gridLines="1"',
}), { styles: RICH });
cases['numbers-hash'] = one(ws({ cols: col(1, 3, 3), rows: [`<row r="1">${num(1, 1, 123456)}${num(2, 1, 1.5)}${num(3, 1, 7)}</row>`], setup: 'paperSize="9"' }));

// ── sheets ──
cases['sheets'] = { sheets: [
  { name: 'First', xml: ws({ rows: G(60, 3), setup: 'paperSize="9"', hf: hfEl('', { oddFooter: '&L&A&C&P/&N' }) }) },
  { name: 'Hidden', state: 'hidden', xml: ws({ rows: G(5, 3), setup: 'paperSize="9"' }) },
  { name: 'Third', xml: ws({ rows: G(60, 3), setup: 'paperSize="9" useFirstPageNumber="1" firstPageNumber="20"', hf: hfEl('', { oddFooter: '&L&A&C&P/&N' }) }) },
  { name: 'Fourth', xml: ws({ rows: G(5, 3), setup: 'paperSize="9"', hf: hfEl('', { oddFooter: '&L&A&C&P/&N' }) }) },
] };
cases['empty-sheet'] = { sheets: [
  { name: 'Empty', xml: ws({ rows: [], setup: 'paperSize="9"' }) },
  { name: 'Data', xml: ws({ rows: G(3, 2), setup: 'paperSize="9"' }) },
] };

// ── calibration: column widths and row heights at print, per Normal font ──
const CAL_W = [1, 1.5, 2.2857, 3, 4.5714, 5, 6.8571, 8, 8.43, 9.1406, 10, 11.7109, 12, 15, 17.2857, 20, 25.5714, 30, 41, 55.7109];
const CAL_H = [3, 6.75, 9, 12, 12.75, 15, 15.75, 18, 20.25, 24, 27.75, 33, 40.5, 51, 66, 81.75, 99, 120, 150, 200.25];
const fontStyles = (font) => DEFAULT_STYLES.replace('<sz val="11"/><name val="Calibri"/>', font);
for (const [id, font, dh] of [['cal-calibri', '<sz val="11"/><name val="Calibri"/>', 15], ['cal-arial10', '<sz val="10"/><name val="Arial"/>', 12.75], ['cal-aptosn', '<sz val="11"/><name val="Aptos Narrow"/>', 14.4], ['cal-calibri16', '<sz val="16"/><name val="Calibri"/>', 21], ['cal-liberation', '<sz val="11"/><name val="Liberation Sans"/>', 14.4]]) {
  cases[id] = one(ws({
    fmt: `<sheetFormatPr defaultRowHeight="${dh}"/>`,
    cols: CAL_W.map((w, i) => col(i + 1, i + 1, w)).join(''),
    rows: [`<row r="1">${CAL_W.map((_, i) => str(i + 1, 1, 'x')).join('')}</row>`, ...CAL_H.map((h, i) => `<row r="${i + 2}" ht="${h}" customHeight="1">${str(1, i + 2, 'y')}</row>`)],
    po: 'gridLines="1"', setup: 'paperSize="9"',
  }), { styles: fontStyles(font) });
}

// ── the Normal font's printed row height and digit width: 60 default rows, a 50-character column ──
for (const [fam, sizes] of [['Calibri', [8, 9, 10, 12, 14, 20]], ['Arial', [8, 11, 12]], ['Aptos Narrow', [10, 12]], ['Aptos', [11]], ['Liberation Sans', [10]], ['Times New Roman', [11, 12]], ['Verdana', [10]], ['Cambria', [11]], ['Segoe UI', [9]], ['Tahoma', [10]], ['Courier New', [10]]]) {
  for (const sz of sizes) {
    cases[`nf-${fam.toLowerCase().replace(/ /g, '')}-${sz}`] = one(ws({
      fmt: '', cols: col(2, 2, 50),
      rows: G(60, 3, { cell: (c, r) => (c === 1 ? str(c, r, `r${r}`) : c === 2 && r === 1 ? str(c, r, '0123456789') : c === 3 && r === 1 ? str(c, r, 'z') : null) }),
      po: 'gridLines="1"', setup: 'paperSize="9"',
    }), { styles: DEFAULT_STYLES.replace('<sz val="11"/><name val="Calibri"/>', `<sz val="${sz}"/><name val="${fam}"/>`) });
  }
}

// the same content cases with the Normal font written without <scheme> (Calibri: Carlito is metric-compatible)
const RICH_CAL = RICH.replace('<font><sz val="11"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>', '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>');
cases['fonts-cal'] = { ...cases.fonts, styles: RICH_CAL };
cases['overflow-cal'] = { ...cases.overflow, styles: RICH_CAL };
cases['hf-fonts'] = one(ws({ rows: G(10, 3), setup: 'paperSize="9"', hf: hfEl('', {
  oddHeader: '&L&"Calibri,Bold"Bold left&C&"Calibri,Italic"&14Italic center&R&"Arial,Regular"&9Arial right', oddFooter: '&L&"Times New Roman,Regular"Times&C&"Calibri,Bold Italic"&16BI&R&8small &12big',
}) }));

const list = [];
for (const [id, spec] of Object.entries(cases)) {
  writeFileSync(join(out, `${id}.xlsx`), buildPackage({ styles: DEFAULT_STYLES, ...spec }));
  list.push(id);
}
console.log(`${list.length} workbooks in ${out}`);
// real workbooks (repository paths, not copied): the samples and part of the committed C1a corpus
const samples = {
  's-demo': 'sheet/samples/demo.xlsx', 's-showcase': 'sheet/samples/showcase.xlsx', 's-smoke': 'sheet/samples/smoke.xlsx',
  's-gaps-smoke': 'sheet/samples/gaps-smoke.xlsx', 's-merge-smoke': 'sheet/samples/merge-smoke.xlsx',
  // the exporter traps Excel opens without repair (the generated x1/paint1 corpus needs Excel's repair)
  // the exporter traps that Excel opens without its repair (the generated x1/paint1/dr1 corpus and the other traps need it)
  's-ex-layout': 'core/crates/uo-xlsx/tests/captures/workbooks/export/ex-layout.xlsx',
  's-ex-sheets': 'core/crates/uo-xlsx/tests/captures/workbooks/export/ex-sheets.xlsx',
};
list.push(...Object.keys(samples));
writeFileSync(join(out, '..', 'samples.json'), `${JSON.stringify(samples, null, 1)}\n`);
writeFileSync(join(out, '..', 'cases.json'), `${JSON.stringify(list, null, 1)}\n`);
