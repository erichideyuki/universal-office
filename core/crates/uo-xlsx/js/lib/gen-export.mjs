// The trap workbooks of the exporter captures (record core/docs/modules/uo-xlsx.md "Export (as built)"): small
// hand-written packages that reach the paths the generated corpus rarely does - CSV quoting, the escapes of every
// format, non-canonical values, the typed kinds, styles and alignments, merges (reversed, overlapping, invalid),
// hidden rows/columns, page breaks and landscape, sheet states and the active tab, the 1904 system, duplicates and
// rows out of order (the TS reading rules), an empty workbook. Deterministic bytes (lib zip of uo-pptx).
import { zipBytes } from '../../../uo-pptx/js/lib/zip.mjs';

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** text node: lone surrogates as numeric references (the reader decodes them back) */
const escT = (s) => esc(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, (c) => `&#x${c.charCodeAt(0).toString(16).toUpperCase()};`);

export const DEFAULT_STYLES = `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>`;

/**
 * A package from a spec: `{ sheets: [{ name, state?, xml }], sst?: string[], styles?: string (inside <styleSheet>),
 * workbookPr?: string (attributes), activeTab?: number, definedNames?: string (the whole <definedNames> element) }`; `xml` is the whole worksheet body (inside <worksheet>).
 */
export function buildPackage(spec) {
  const { sheets, sst = [], styles = DEFAULT_STYLES, workbookPr = '', activeTab, definedNames = '' } = spec;
  const ct = ['<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>',
    ...sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)];
  const rels = [...sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`),
    `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/>`,
    `<Relationship Id="rId${sheets.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/>`];
  const view = activeTab === undefined ? '' : `<bookViews><workbookView activeTab="${activeTab}"/></bookViews>`;
  const sheetEls = sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('');
  return zipBytes([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${ct.join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${NSR}"><workbookPr${workbookPr}/>${view}<sheets>${sheetEls}</sheets>${definedNames}<calcPr calcId="191029"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PKG_REL}">${rels.join('')}</Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${NS}">${styles}</styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, `${XML}<worksheet xmlns="${NS}" xmlns:r="${NSR}">${s.xml}</worksheet>`]),
    ['xl/sharedStrings.xml', `${XML}<sst xmlns="${NS}" count="${sst.length}" uniqueCount="${sst.length}">${sst.map((t) => (typeof t === 'string' ? `<si><t xml:space="preserve">${escT(t)}</t></si>` : t.raw)).join('')}</sst>`],
  ]);
}

const colName = (c) => { let s = ''; for (; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
const ref = (c, r) => `${colName(c)}${r}`;
const sd = (rows) => `<sheetData>${rows.join('')}</sheetData>`;

/** The styles of the style traps: fonts, fills, borders, alignments, number formats (the xf indices are listed). */
const RICH_STYLES = [
  '<numFmts count="6"><numFmt numFmtId="164" formatCode="0.00%"/><numFmt numFmtId="165" formatCode="[Red]-#,##0.00;#,##0.00"/>',
  '<numFmt numFmtId="166" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="167" formatCode="[h]:mm:ss"/><numFmt numFmtId="168" formatCode="&quot;d&quot;0;&quot;&lt;&amp;&gt;&quot;"/>',
  '<numFmt numFmtId="169" formatCode="hh:mm AM/PM"/></numFmts>',
  '<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF0000FF"/><name val="Arial"/></font>',
  '<font><i/><u/><strike/><sz val="9.5"/><name val="Times &amp; &quot;New&quot;"/></font><font><b/><i/><sz val="14"/><color rgb="FFFF0000"/><name val="Cambria"/></font>',
  '<font><sz val="0"/><name val=""/></font><font><b/><sz val="11"/><color theme="4"/><name val="Calibri"/></font></fonts>',
  '<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill>',
  '<fill><gradientFill degree="90"><stop position="0"><color rgb="FF00FF00"/></stop><stop position="1"><color rgb="FF0000FF"/></stop></gradientFill></fill>',
  '<fill><patternFill patternType="darkGrid"><fgColor rgb="FF808080"/></patternFill></fill>',
  '<fill><patternFill patternType="lightTrellis"><bgColor rgb="FFC0C0C0"/></patternFill></fill></fills>',
  '<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border>',
  '<border><left style="thin"><color rgb="FF000000"/></left><right style="medium"><color rgb="FFFF0000"/></right><top style="dashed"/><bottom style="double"><color theme="1"/></bottom><diagonal/></border>',
  '<border><left style="hair"/><right style="dotted"/><top style="thick"/><bottom style="mediumDashDot"/><diagonal/></border>',
  '<border><left style="slantDashDot"/><right style="dashDotDot"/><top style="mediumDashed"/><bottom style="dashDot"/><diagonal/></border></borders>',
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
  '<cellXfs count="20">',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 0
  '<xf numFmtId="164" fontId="1" fillId="2" borderId="1" xfId="0"><alignment horizontal="center" vertical="top"/></xf>', // 1
  '<xf numFmtId="165" fontId="2" fillId="3" borderId="2" xfId="0"><alignment horizontal="centerContinuous" vertical="center" wrapText="1"/></xf>', // 2
  '<xf numFmtId="14" fontId="3" fillId="4" borderId="3" xfId="0"><alignment horizontal="fill"/></xf>', // 3
  '<xf numFmtId="166" fontId="0" fillId="5" borderId="0" xfId="0"><alignment horizontal="general"/></xf>', // 4
  '<xf numFmtId="167" fontId="4" fillId="0" borderId="0" xfId="0"><alignment horizontal="right"/></xf>', // 5
  '<xf numFmtId="168" fontId="5" fillId="2" borderId="0" xfId="0"><alignment horizontal="justify" vertical="bottom"/></xf>', // 6
  '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0"><alignment horizontal="left"/></xf>', // 7
  '<xf numFmtId="4" fontId="1" fillId="0" borderId="1" xfId="0"/>', // 8
  '<xf numFmtId="169" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 9
  '<xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 10
  '<xf numFmtId="20" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 11
  '<xf numFmtId="10" fontId="3" fillId="0" borderId="0" xfId="0"/>', // 12
  '<xf numFmtId="11" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 13
  '<xf numFmtId="12" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 14
  '<xf numFmtId="999" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 15 (unknown id: General)
  '<xf numFmtId="0" fontId="9" fillId="9" borderId="9" xfId="0"/>', // 16 (dangling ids)
  '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0"><alignment horizontal="distributed"/></xf>', // 17
  '<xf numFmtId="47" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 18
  '<xf numFmtId="45" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 19
  '</cellXfs>',
].join('');

function textTraps() {
  const sst = ['a;b', 'a,b', 'say "hi"', 'line\r\nbreak', 'only\nlf', 'only\rcr', 'tab\there', 'pipe|bar', '<&>"\'', '😀 astral', 'lone \uD800 high', '',
    '  spaced  ', 'São Paulo ção', '=1+1', '#N/A', 'VERDADEIRO', 'a b'];
  const rows = [];
  rows.push(`<row r="1">${sst.map((_, i) => `<c r="${ref(i + 1, 1)}" t="s"><v>${i}</v></c>`).join('')}</row>`);
  rows.push('<row r="2"><c r="A2" t="inlineStr"><is><t>inline;"x"</t></is></c><c r="B2" t="inlineStr"><is><r><t>rich </t></r><r><rPr><b/></rPr><t>inline|</t></r></is></c>'
    + '<c r="C2" t="str"><f>"a"&amp;"b"</f><v>ab&lt;</v></c><c r="D2" t="e"><v>#N/A</v></c><c r="E2" t="e"><f>1/0</f><v>#DIV/0!</v></c>'
    + '<c r="F2" t="b"><v>1</v></c><c r="G2" t="b"><v>0</v></c><c r="H2" t="b"><v>true</v></c><c r="I2" t="d"><v>2025-01-15T00:00:00</v></c>'
    + '<c r="J2" t="s"><v>99</v></c><c r="K2" t="s"><v>1.0</v></c><c r="L2" t="s"/><c r="M2" t="inlineStr"/><c r="N2" t="str"/><c r="O2" t="x"><v>5</v></c></row>');
  const nonCanon = ['1.50', ' 7', '12abc', '0x10', '-0', '1e-7', '1E21', 'Infinity', '-Infinity', '9007199254740993', '0.1000', '+5', '.5', 'abc', '1,5', '4.9e-324', '1.7976931348623157e308', '123456789012', '0.000001234'];
  rows.push(`<row r="3">${nonCanon.map((v, i) => `<c r="${ref(i + 1, 3)}"><v>${esc(v)}</v></c>`).join('')}</row>`);
  // numbers through each style; a formula with a cached number; shared formula children (empty <f>)
  const nums = [0.25, -1234.5, 1234.5, 45672.75, 45672, 1.5, -0.5, 12.5, 7, 45672.3, 0.999999, 1e15, -0.000001, 0.5, 3.75, 2.5, 8, 45000, 0.5, 125];
  rows.push(`<row r="4">${nums.map((n, i) => `<c r="${ref(i + 1, 4)}" s="${i % 20}"><v>${n}</v></c>`).join('')}</row>`);
  rows.push('<row r="5"><c r="A5"><f>SUM(A4:B4)</f><v>-1234.25</v></c><c r="B5"><f t="shared" ref="B5:D5" si="0">A4*2</f><v>0.5</v></c><c r="C5"><f t="shared" si="0"/><v>-2469</v></c>'
    + '<c r="D5"><f t="shared" si="0"/></c><c r="E5" s="1"><f>"x"&lt;"y"</f></c><c r="F5" s="7"><v>123</v></c><c r="G5" s="7" t="s"><v>0</v></c><c r="H5" s="NaN"><v>4</v></c><c r="I5" s="-1"><v>5</v></c><c r="J5" s="1.5"><v>6</v></c></row>');
  // styled empty cells (a cell with no value), a very long text, numbers too wide for their column
  rows.push(`<row r="6"><c r="A6" s="2"/><c r="B6" s="3"/><c r="C6" t="inlineStr"><is><t>${'long text that overflows into the empty cells to its right '.repeat(3)}</t></is></c><c r="H6" s="8"><v>123456789012.5</v></c><c r="I6"><v>-98765432109876</v></c><c r="J6" s="2"><v>-5</v></c></row>`);
  return buildPackage({ sheets: [{ name: 'Texto & <números>', xml: `<cols><col min="1" max="3" width="12.7109375" customWidth="1"/><col min="9" max="9" width="4" customWidth="1"/><col min="8" max="8" width="2.5" customWidth="1"/></cols>${sd(rows)}` }], sst, styles: RICH_STYLES });
}

function mergeTraps() {
  const rows = [];
  for (let r = 1; r <= 8; r++) rows.push(`<row r="${r}">${[1, 2, 3, 4, 5].map((c) => `<c r="${ref(c, r)}"><v>${r * 10 + c}</v></c>`).join('')}</row>`);
  const merges = ['A1:B2', 'D3:C4', 'E5', 'B6:D7', 'C7:E8', 'F10:G12', 'A8:A8'];
  return buildPackage({ sheets: [{ name: 'Merges', xml: `${sd(rows)}<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` },
    { name: 'Merges only', xml: `${sd([])}<mergeCells count="1"><mergeCell ref="B2:C3"/></mergeCells>` }] });
}

function badMergeTraps() {
  const rows = ['<row r="1"><c r="A1"><v>1</v></c><c r="B1"><v>2</v></c></row>'];
  const merges = ['A1:B1', 'X:Y', ':B2', 'C3:', 'a1:b2'];
  return buildPackage({ sheets: [{ name: 'Bad merges', xml: `${sd(rows)}<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` }] });
}

function layoutTraps() {
  const rows = [];
  for (let r = 1; r <= 75; r++) {
    const attrs = r % 7 === 0 ? ' ht="30" customHeight="1"' : r === 5 ? ' hidden="1"' : r === 9 ? ' ht="0.75" customHeight="1"' : '';
    const cells = [1, 2, 3, 4, 5, 6].map((c) => (c === 3 && r % 3 === 0 ? '' : `<c r="${ref(c, r)}"><v>${r * c + 0.5}</v></c>`)).join('');
    rows.push(`<row r="${r}"${attrs}>${cells}</row>`);
  }
  rows.push('<row r="80" ht="22.5" customHeight="1"/>');
  rows.push('<row r="82" hidden="1"/>');
  const cols = '<cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="9" hidden="1"/><col min="4" max="5" width="25.5" customWidth="1"/><col min="6" max="6" width="0"/></cols>';
  const wide = '<cols><col min="1" max="12" width="18" customWidth="1"/></cols>';
  const wideRows = [1, 2, 3].map((r) => `<row r="${r}">${Array.from({ length: 12 }, (_, i) => `<c r="${ref(i + 1, r)}"><v>${r + i}</v></c>`).join('')}</row>`);
  return buildPackage({ sheets: [
    { name: 'Layout', xml: `<sheetFormatPr defaultRowHeight="13.5"/>${cols}${sd(rows)}` },
    { name: 'Wide', xml: `<sheetFormatPr baseColWidth="10" defaultRowHeight="15"/>${wide}${sd(wideRows)}` },
    { name: 'Default width', xml: `<sheetFormatPr defaultColWidth="11.5" defaultRowHeight="15"/>${sd(['<row r="2"><c r="B2"><v>1</v></c></row>'])}` },
  ] });
}

function sheetTraps() {
  const one = (v) => sd([`<row r="1"><c r="A1"><v>${v}</v></c><c r="B1" t="s"><v>0</v></c></row>`]);
  return buildPackage({
    sheets: [
      { name: 'Vis "1"', xml: one(1) },
      { name: 'Hidden', state: 'hidden', xml: one(2) },
      { name: "Very'hidden", state: 'veryHidden', xml: one(3) },
      { name: 'Vis <4>', xml: one(4) },
      { name: 'Empty', xml: sd([]) },
      { name: 'Rows only', xml: sd(['<row r="2" ht="20" customHeight="1"/>', '<row r="4"/>']) },
    ],
    sst: ['x;y'],
    activeTab: 1,
  });
}

function allHiddenTraps() {
  return buildPackage({
    sheets: [{ name: 'H1', state: 'hidden', xml: sd(['<row r="1"><c r="A1"><v>1</v></c></row>']) }, { name: 'H2', state: 'veryHidden', xml: sd(['<row r="1"><c r="A1"><v>2</v></c></row>']) }],
    activeTab: 7,
  });
}

function date1904Traps() {
  const vals = [0, 1, 366.5, 43000.25, 0.75, -1, 2.5];
  const rows = [`<row r="1">${vals.map((v, i) => `<c r="${ref(i + 1, 1)}" s="${[3, 4, 5, 9, 10, 11, 13][i]}"><v>${v}</v></c>`).join('')}</row>`];
  return buildPackage({ sheets: [{ name: '1904', xml: sd(rows) }], styles: RICH_STYLES, workbookPr: ' date1904="1"' });
}

/** Duplicates, rows out of order and a `<c r>` naming another row: the TS keeps them (file order), Excel repairs. */
function disorderTraps() {
  const rows = [
    '<row r="3"><c r="A3"><v>3</v></c><c r="B3"><v>33</v></c></row>',
    '<row r="1"><c r="A1"><v>1</v></c><c r="C1" t="inlineStr"><is><t>one</t></is></c></row>',
    '<row r="3" ht="25" customHeight="1"><c r="B3"><v>333</v></c><c r="A3"><v>3.5</v></c></row>',
    '<row r="5"><c r="A7"><v>7</v></c><c r="B5"><v>5</v></c><c r="B5"><v>55</v></c></row>',
    '<row r="2" hidden="1"><c r="D2" s="1"><v>0.5</v></c></row>',
  ];
  return buildPackage({ sheets: [{ name: 'Disorder', xml: `${sd(rows)}<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>` }], styles: RICH_STYLES });
}

function noSheets() {
  return buildPackage({ sheets: [] });
}

/** `[name, bytes]` of every trap workbook. */
export function exportTraps() {
  return [
    ['ex-text.xlsx', textTraps()],
    ['ex-merge.xlsx', mergeTraps()],
    ['ex-badmerge.xlsx', badMergeTraps()],
    ['ex-layout.xlsx', layoutTraps()],
    ['ex-sheets.xlsx', sheetTraps()],
    ['ex-hidden.xlsx', allHiddenTraps()],
    ['ex-1904.xlsx', date1904Traps()],
    ['ex-disorder.xlsx', disorderTraps()],
    ['ex-nosheets.xlsx', noSheets()],
  ];
}
