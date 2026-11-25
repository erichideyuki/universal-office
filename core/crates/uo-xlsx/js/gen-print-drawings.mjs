// The synthetic workbooks of the DRAWINGS print oracle (record core/docs/modules/uo-xlsx.md "Drawings on paper — Excel
// measured (as built)"): charts of several families, pictures (PNG with and without alpha, JPEG, GIF, BMP, EMF), shapes,
// text boxes, groups and connectors, under the three anchor kinds, across page breaks, scaled and fitted pages, hidden
// rows/columns, print areas, objects that do not print, objects outside the data, chart sheets and `&G` header/footer
// pictures; rich-text cells. Every cell text names its cell ("B7"). The pictures come from tools/gen-print-images.py
// (generated patterns, Pillow).
//
//   node core/crates/uo-xlsx/js/gen-print-drawings.mjs [--out <dir>]   (default tests/oracle/excel-print/dr/in)
//
// Then Excel prints them: tools/excel-print.ps1 -Dir core/crates/uo-xlsx/tests/oracle/excel-print/dr …
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipBytes } from '../../uo-pptx/js/lib/zip.mjs';
import { args, coreDir, crateDir } from './lib/common.mjs';
import { THEME } from './lib/gen-drawings.mjs';

const a = args();
const out = a.opt('--out', join(crateDir, 'tests', 'oracle', 'excel-print', 'dr', 'in'));
mkdirSync(out, { recursive: true });
const mediaDir = join(coreDir, 'target', 'excel-print', 'dr-media');
execFileSync('python', ['-I', join(crateDir, 'tools', 'gen-print-images.py'), mediaDir], { stdio: 'inherit' });
const media = (f) => readFileSync(join(mediaDir, f));

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const CNS = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const EMU = 9525; // per px
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (c) => { let s = ''; for (; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
const ref = (c, r) => `${colName(c)}${r}`;
const str = (c, r, t, s) => `<c r="${ref(c, r)}"${s ? ` s="${s}"` : ''} t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
const num = (c, r, v, s) => `<c r="${ref(c, r)}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`;
const MARGINS = '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>';
const col = (min, max, width, extra = '') => `<col min="${min}" max="${max}" width="${width}" customWidth="1"${extra}/>`;

const STYLES = '<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFF0000"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="16"/><name val="Calibri"/><family val="2"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1"/></xf></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>';

/** Rows r0..r1 × columns 1..c1 of cell-name texts. */
function grid(r1, c1, { rowAttr = () => '', cell = null, r0 = 1 } = {}) {
  const rows = [];
  for (let r = r0; r <= r1; r++) {
    const cells = [];
    for (let c = 1; c <= c1; c++) {
      const x = cell ? cell(c, r) : undefined;
      if (x === null) continue;
      cells.push(x === undefined ? str(c, r, ref(c, r)) : x);
    }
    rows.push(`<row r="${r}"${rowAttr(r)}>${cells.join('')}</row>`);
  }
  return rows;
}

// ------------------------------------------------------------------------------------------------ drawing objects
const from = (c, co, r, ro) => `<xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>${co}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${ro}</xdr:rowOff></xdr:from>`;
const to = (c, co, r, ro) => `<xdr:to><xdr:col>${c}</xdr:col><xdr:colOff>${co}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${ro}</xdr:rowOff></xdr:to>`;
const client = (print = true) => (print ? '<xdr:clientData/>' : '<xdr:clientData fPrintsWithSheet="0"/>');
/** Anchors: `two` [c0, co0, r0, ro0, c1, co1, r1, ro1, editAs?], `one` [c, co, r, ro, cxPx, cyPx], `abs` [xPx, yPx, cxPx, cyPx]. */
function anchor(kind, p, body, print = true) {
  if (kind === 'one') return `<xdr:oneCellAnchor>${from(p[0], p[1], p[2], p[3])}<xdr:ext cx="${p[4] * EMU}" cy="${p[5] * EMU}"/>${body}${client(print)}</xdr:oneCellAnchor>`;
  if (kind === 'abs') return `<xdr:absoluteAnchor><xdr:pos x="${p[0] * EMU}" y="${p[1] * EMU}"/><xdr:ext cx="${p[2] * EMU}" cy="${p[3] * EMU}"/>${body}${client(print)}</xdr:absoluteAnchor>`;
  return `<xdr:twoCellAnchor${p[8] ? ` editAs="${p[8]}"` : ''}>${from(p[0], p[1], p[2], p[3])}${to(p[4], p[5], p[6], p[7])}${body}${client(print)}</xdr:twoCellAnchor>`;
}
const xf = (x = 0, y = 0, cx = 0, cy = 0, extra = '') => `<a:xfrm${extra}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`;
let ids = 2;
function pic(rid, { name = 'Picture', crop = '', rot = '', ln = '', descr = 'img' } = {}) {
  const id = ids++;
  return `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${name} ${id}" descr="${descr}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/>${crop}<a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr>${xf(0, 0, 0, 0, rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${ln}</xdr:spPr></xdr:pic>`;
}
const solid = (hex) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
const lnEl = (w, hex, extra = '') => `<a:ln w="${w}">${solid(hex)}${extra}</a:ln>`;
function txBody(paras, bodyPr = '<a:bodyPr rtlCol="0" anchor="ctr"/>') {
  return `<xdr:txBody>${bodyPr}<a:lstStyle/>${paras.map(([algn, runs]) => `<a:p><a:pPr algn="${algn}"/>${runs.map(([t, rpr = '']) => `<a:r><a:rPr lang="en-US" sz="1100"${rpr}><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:rPr><a:t>${esc(t)}</a:t></a:r>`).join('')}</a:p>`).join('')}</xdr:txBody>`;
}
function sp(prst, { fill = solid('4472C4'), ln = lnEl(12700, '2F528F'), text = null, rot = '', txBox = false, extra = '', xfrm = null } = {}) {
  const id = ids++;
  return `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="${txBox ? 'TextBox' : 'Shape'} ${id}"/><xdr:cNvSpPr${txBox ? ' txBox="1"' : ''}/></xdr:nvSpPr><xdr:spPr>${xfrm ?? xf(0, 0, 0, 0, rot)}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fill}${ln}${extra}</xdr:spPr>${text ? txBody(text) : ''}</xdr:sp>`;
}
function cxn(prst, xfrm, { w = 19050, hex = 'C00000', tail = '<a:tailEnd type="triangle"/>' } = {}) {
  const id = ids++;
  return `<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="${id}" name="Connector ${id}"/><xdr:cNvCxnSpPr/></xdr:nvCxnSpPr><xdr:spPr>${xfrm}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom><a:ln w="${w}">${solid(hex)}${tail}</a:ln></xdr:spPr></xdr:cxnSp>`;
}
function grp(kids, xfrm) {
  const id = ids++;
  return `<xdr:grpSp><xdr:nvGrpSpPr><xdr:cNvPr id="${id}" name="Group ${id}"/><xdr:cNvGrpSpPr/></xdr:nvGrpSpPr><xdr:grpSpPr>${xfrm}</xdr:grpSpPr>${kids.join('')}</xdr:grpSp>`;
}
function chartFrame(rid, xfrm = '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>') {
  const id = ids++;
  return `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>${xfrm}<a:graphic><a:graphicData uri="${CNS}"><c:chart xmlns:c="${CNS}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame>`;
}

// ------------------------------------------------------------------------------------------------ charts
/** The data block every chart reads: A1:D7 of sheet `Data` (categories, three series). */
const DATA = { cats: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'], series: [['North', [12, 19, 7, 15, 22, 9]], ['South', [8, 11, 16, 6, 13, 18]], ['West', [5, 9, 12, 10, 4, 14]]] };
function dataRows(sheet, c0 = 1, r0 = 1) {
  const rows = [`<row r="${r0}">${str(c0, r0, 'Month')}${DATA.series.map(([n], i) => str(c0 + 1 + i, r0, n)).join('')}</row>`];
  DATA.cats.forEach((cat, k) => {
    const r = r0 + 1 + k;
    rows.push(`<row r="${r}">${str(c0, r, cat)}${DATA.series.map(([, v], i) => num(c0 + 1 + i, r, v[k])).join('')}</row>`);
  });
  return rows;
}
function chartXml(kind, sheet, { title = 'Sales', legend = 'r', labels = false, nser = 3 } = {}) {
  const sh = `'${sheet}'`;
  const n = DATA.cats.length;
  const cat = `<c:cat><c:strRef><c:f>${esc(sh)}!$A$2:$A$${n + 1}</c:f><c:strCache><c:ptCount val="${n}"/>${DATA.cats.map((c, i) => `<c:pt idx="${i}"><c:v>${c}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const val = (s, tag = 'c:val') => `<${tag}><c:numRef><c:f>${esc(sh)}!$${colName(2 + s)}$2:$${colName(2 + s)}$${n + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${DATA.series[s][1].map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></${tag}>`;
  const tx = (s) => `<c:tx><c:strRef><c:f>${esc(sh)}!$${colName(2 + s)}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${DATA.series[s][0]}</c:v></c:pt></c:strCache></c:strRef></c:tx>`;
  const lbl = labels ? '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>' : '';
  const count = kind === 'pie' || kind === 'doughnut' ? 1 : nser;
  const sers = Array.from({ length: count }, (_, s) => {
    const marker = kind === 'line' ? '<c:marker><c:symbol val="circle"/><c:size val="5"/></c:marker>' : '';
    if (kind === 'scatter') return `<c:ser><c:idx val="${s}"/><c:order val="${s}"/>${tx(s)}<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr>${lbl}<c:xVal><c:numRef><c:f>${esc(sh)}!$D$2:$D$${n + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${DATA.series[2][1].map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:xVal>${val(s, 'c:yVal')}<c:smooth val="0"/></c:ser>`;
    return `<c:ser><c:idx val="${s}"/><c:order val="${s}"/>${tx(s)}${marker}${lbl}${cat}${val(s)}${kind === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  }).join('');
  const axes = '<c:axId val="10"/><c:axId val="20"/>';
  const catAx = (pos) => `<c:catAx><c:axId val="10"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="20"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const valAx = (pos, id = 20, cross = 10, grid = true) => `<c:valAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${grid ? '<c:majorGridlines/>' : ''}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cross}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  let plot;
  if (kind === 'col' || kind === 'bar') plot = `<c:barChart><c:barDir val="${kind}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${sers}<c:gapWidth val="219"/><c:overlap val="-27"/>${axes}</c:barChart>${catAx(kind === 'col' ? 'b' : 'l')}${valAx(kind === 'col' ? 'l' : 'b')}`;
  else if (kind === 'stacked') plot = `<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>${sers}<c:gapWidth val="150"/><c:overlap val="100"/>${axes}</c:barChart>${catAx('b')}${valAx('l')}`;
  else if (kind === 'line') plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/>${axes}</c:lineChart>${catAx('b')}${valAx('l')}`;
  else if (kind === 'area') plot = `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}${axes}</c:areaChart>${catAx('b')}${valAx('l')}`;
  else if (kind === 'pie') plot = `<c:pieChart><c:varyColors val="1"/>${sers}<c:firstSliceAng val="0"/></c:pieChart>`;
  else if (kind === 'doughnut') plot = `<c:doughnutChart><c:varyColors val="1"/>${sers}<c:firstSliceAng val="0"/><c:holeSize val="50"/></c:doughnutChart>`;
  else if (kind === 'scatter') plot = `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${sers}${axes}</c:scatterChart>${valAx('b', 10, 20, false)}${valAx('l', 20, 10)}`;
  else throw new Error(kind);
  const t = title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1400" b="0"/><a:t>${esc(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  const lg = legend ? `<c:legend><c:legendPos val="${legend}"/><c:overlay val="0"/></c:legend>` : '';
  return `${XML}<c:chartSpace xmlns:c="${CNS}" xmlns:a="${A}" xmlns:r="${NSR}"><c:roundedCorners val="0"/><c:chart>${t}<c:plotArea><c:layout/>${plot}</c:plotArea>${lg}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:ln w="9525"><a:solidFill><a:schemeClr val="tx1"><a:lumMod val="15000"/><a:lumOff val="85000"/></a:schemeClr></a:solidFill></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr/></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr></c:chartSpace>`;
}

// ------------------------------------------------------------------------------------------------ the package
/**
 * `{ sheets: [{ name, kind?: 'ws'|'cs', body, drawing?: [objXml], media?: { rid: file }, charts?: { rid: chartXml },
 * hf?: { ids: {LH: file…} } }], definedNames? }`; `body(tail)` returns the worksheet body with the drawing elements in
 * schema order (`tail` = `<drawing/>` / `<legacyDrawingHF/>`).
 */
function build(spec) {
  const parts = [];
  const ct = new Set(['<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>']);
  const defaults = new Set(['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="xml" ContentType="application/xml"/>']);
  const MIME = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', emf: 'image/x-emf', vml: 'application/vnd.openxmlformats-officedocument.vmlDrawing' };
  let mediaSeq = 0, chartSeq = 0, drawSeq = 0, vmlSeq = 0;
  const wbRels = [];
  spec.sheets.forEach((s, i) => {
    const cs = s.kind === 'cs';
    const dir = cs ? 'chartsheets' : 'worksheets';
    const sheetRels = [];
    let tail = '';
    if (s.drawing) {
      const d = ++drawSeq;
      const rels = [];
      for (const [rid, file] of Object.entries(s.media ?? {})) {
        const ext = file.split('.').pop();
        const k = ++mediaSeq;
        parts.push([`xl/media/image${k}.${ext}`, media(file)]);
        defaults.add(`<Default Extension="${ext}" ContentType="${MIME[ext]}"/>`);
        rels.push(`<Relationship Id="${rid}" Type="${REL}/image" Target="../media/image${k}.${ext}"/>`);
      }
      for (const [rid, xml] of Object.entries(s.charts ?? {})) {
        const k = ++chartSeq;
        parts.push([`xl/charts/chart${k}.xml`, xml]);
        ct.add(`<Override PartName="/xl/charts/chart${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        rels.push(`<Relationship Id="${rid}" Type="${REL}/chart" Target="../charts/chart${k}.xml"/>`);
      }
      parts.push([`xl/drawings/drawing${d}.xml`, `${XML}<xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${A}" xmlns:r="${NSR}">${s.drawing.join('')}</xdr:wsDr>`]);
      if (rels.length) parts.push([`xl/drawings/_rels/drawing${d}.xml.rels`, `${XML}<Relationships xmlns="${PKG_REL}">${rels.join('')}</Relationships>`]);
      ct.add(`<Override PartName="/xl/drawings/drawing${d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      sheetRels.push(`<Relationship Id="rIdD" Type="${REL}/drawing" Target="../drawings/drawing${d}.xml"/>`);
      tail += '<drawing r:id="rIdD"/>';
    }
    if (s.hf) {
      const v = ++vmlSeq;
      const rels = [];
      const shapes = Object.entries(s.hf).map(([id, [file, wPt, hPt]], k) => {
        const ext = file.split('.').pop();
        const m = ++mediaSeq;
        parts.push([`xl/media/image${m}.${ext}`, media(file)]);
        defaults.add(`<Default Extension="${ext}" ContentType="${MIME[ext]}"/>`);
        rels.push(`<Relationship Id="rId${k + 1}" Type="${REL}/image" Target="../media/image${m}.${ext}"/>`);
        return `<v:shape id="${id}" o:spid="_x0000_s${1025 + k}" type="#_x0000_t75" style='position:absolute;margin-left:0;margin-top:0;width:${wPt}pt;height:${hPt}pt;z-index:${k + 1}'><v:imagedata o:relid="rId${k + 1}" o:title="${file.split('.')[0]}"/><o:lock v:ext="edit" rotation="t"/></v:shape>`;
      });
      const vml = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${v}"/></o:shapelayout><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>${shapes.join('')}</xml>`;
      parts.push([`xl/drawings/vmlDrawingHF${v}.vml`, vml]);
      parts.push([`xl/drawings/_rels/vmlDrawingHF${v}.vml.rels`, `${XML}<Relationships xmlns="${PKG_REL}">${rels.join('')}</Relationships>`]);
      defaults.add(`<Default Extension="vml" ContentType="${MIME.vml}"/>`);
      sheetRels.push(`<Relationship Id="rIdH" Type="${REL}/vmlDrawing" Target="../drawings/vmlDrawingHF${v}.vml"/>`);
      tail += '<legacyDrawingHF r:id="rIdH"/>';
    }
    const part = `xl/${dir}/sheet${i + 1}.xml`;
    const root = cs ? 'chartsheet' : 'worksheet';
    parts.push([part, `${XML}<${root} xmlns="${NS}" xmlns:r="${NSR}">${s.body(tail)}</${root}>`]);
    if (sheetRels.length) parts.push([`xl/${dir}/_rels/sheet${i + 1}.xml.rels`, `${XML}<Relationships xmlns="${PKG_REL}">${sheetRels.join('')}</Relationships>`]);
    ct.add(`<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${cs ? 'chartsheet' : 'worksheet'}+xml"/>`);
    wbRels.push(`<Relationship Id="rId${i + 1}" Type="${REL}/${cs ? 'chartsheet' : 'worksheet'}" Target="${dir}/sheet${i + 1}.xml"/>`);
  });
  const n = spec.sheets.length;
  wbRels.push(`<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/>`, `<Relationship Id="rId${n + 2}" Type="${REL}/theme" Target="theme/theme1.xml"/>`);
  const sheetEls = spec.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  return zipBytes([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${[...defaults].join('')}${[...ct].join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${NSR}"><workbookPr/><sheets>${sheetEls}</sheets>${spec.definedNames ?? ''}<calcPr calcId="191029"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PKG_REL}">${wbRels.join('')}</Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${NS}">${spec.styles ?? STYLES}</styleSheet>`],
    ['xl/theme/theme1.xml', THEME],
    ...parts,
  ]);
}

/** A worksheet body in schema order; `tail` = the drawing elements. */
const ws = ({ pr = '', fmt = '<sheetFormatPr defaultRowHeight="15"/>', cols = '', rows = [], po = '', setup = 'paperSize="9"', hf = '', rowBreaks = [], colBreaks = [] } = {}) => (tail) => {
  const brk = (tag, list, max) => (list.length ? `<${tag} count="${list.length}" manualBreakCount="${list.length}">${list.map((i) => `<brk id="${i}" max="${max}" man="1"/>`).join('')}</${tag}>` : '');
  return [pr ? `<sheetPr>${pr}</sheetPr>` : '', fmt, cols ? `<cols>${cols}</cols>` : '', `<sheetData>${rows.join('')}</sheetData>`, po ? `<printOptions ${po}/>` : '', MARGINS, setup ? `<pageSetup ${setup}/>` : '', hf, brk('rowBreaks', rowBreaks, 16383), brk('colBreaks', colBreaks, 1048575), tail].join('');
};
const hfEl = (attrs, parts) => `<headerFooter${attrs ? ` ${attrs}` : ''}>${Object.entries(parts).map(([k, v]) => `<${k}>${esc(v)}</${k}>`).join('')}</headerFooter>`;
/** One sheet `Data` with the chart data in A1:D7 and cell names below, plus the drawing. */
const dataSheet = (drawing, { rows = 40, cols = 10, media = {}, charts = {}, ...o } = {}) => ({
  name: 'Data', drawing, media, charts,
  body: ws({ rows: [...dataRows('Data'), ...grid(rows, cols, { r0: 8 })], po: 'gridLines="1"', ...o }),
});

const cases = {};
const one = (sheet, extra = {}) => ({ sheets: [sheet], ...extra });
const P1 = { rId1: 'p1.png' };

// ── pictures: anchors and formats ──
cases['dr-pic-two'] = one(dataSheet([anchor('two', [5, 4 * EMU, 2, 3 * EMU, 8, 10 * EMU, 12, 5 * EMU], pic('rId1'))], { media: P1 }));
cases['dr-pic-one'] = one(dataSheet([anchor('one', [5, 4 * EMU, 2, 3 * EMU, 96, 64], pic('rId1'))], { media: P1 }));
cases['dr-pic-abs'] = one(dataSheet([anchor('abs', [333, 77, 144, 96], pic('rId1'))], { media: P1 }));
cases['dr-pic-offsets'] = one(dataSheet([
  anchor('two', [1, 2000000, 10, -95250, 2, 0, 14, 0], pic('rId1')), // offset past the cell, negative offset
  anchor('two', [4, 0, 20, 0, 4, 30 * EMU, 20, 10 * EMU], pic('rId1')), // inside one cell
], { media: P1 }));
cases['dr-formats'] = one(dataSheet([
  anchor('one', [0, 0, 9, 0, 96, 64], pic('rId1')), anchor('one', [2, 0, 9, 0, 80, 80], pic('rId2')), anchor('one', [4, 0, 9, 0, 128, 96], pic('rId3')),
  anchor('one', [0, 0, 16, 0, 64, 48], pic('rId4')), anchor('one', [2, 0, 16, 0, 60, 40], pic('rId5')), anchor('one', [4, 0, 16, 0, 100, 60], pic('rId6')),
], { media: { rId1: 'p1.png', rId2: 'p2.png', rId3: 'j1.jpeg', rId4: 'g1.gif', rId5: 'b1.bmp', rId6: 'm1.emf' } }));
cases['dr-crop-rot'] = one(dataSheet([
  anchor('two', [1, 0, 9, 0, 3, 0, 15, 0], pic('rId1', { crop: '<a:srcRect l="10000" t="5000" r="20000" b="0"/>' })),
  anchor('two', [4, 0, 9, 0, 6, 0, 15, 0], pic('rId1', { rot: ' rot="5400000"' })),
  anchor('two', [7, 0, 9, 0, 9, 0, 15, 0], pic('rId1', { rot: ' rot="1800000"', ln: lnEl(28575, '00B050') })),
  anchor('two', [1, 0, 17, 0, 3, 0, 22, 0], pic('rId1', { rot: ' flipH="1"' })),
], { media: P1 }));
cases['dr-widths'] = one({ ...dataSheet([anchor('two', [1, 5 * EMU, 9, 2 * EMU, 5, 7 * EMU, 16, 9 * EMU], pic('rId1')), anchor('one', [6, 3 * EMU, 12, 0, 120, 70], pic('rId1'))], { media: P1,
  cols: [col(2, 2, 3), col(3, 3, 25), col(4, 4, 0.5), col(5, 5, 14), col(7, 7, 40)].join(''),
  rows: 30 }), body: ws({ cols: [col(2, 2, 3), col(3, 3, 25), col(4, 4, 0.5), col(5, 5, 14), col(7, 7, 40)].join(''), rows: [...dataRows('Data'), ...grid(30, 10, { r0: 8, rowAttr: (r) => ({ 10: 6, 11: 33, 13: 50, 14: 9 }[r] ? ` ht="${({ 10: 6, 11: 33, 13: 50, 14: 9 })[r]}" customHeight="1"` : '') })], po: 'gridLines="1"' }) });
cases['dr-hidden'] = one({ ...dataSheet([
  anchor('two', [1, 0, 9, 0, 4, 0, 16, 0], pic('rId1')),
  anchor('two', [5, 0, 9, 0, 8, 0, 16, 0, 'oneCell'], pic('rId1')),
  anchor('one', [1, 0, 20, 0, 100, 70], pic('rId1')),
  anchor('abs', [400, 450, 100, 70], pic('rId1')),
], { media: P1 }), body: ws({ cols: col(3, 3, '8.7109375', ' hidden="1"') + col(7, 7, '8.7109375', ' hidden="1"'), rows: [...dataRows('Data'), ...grid(40, 10, { r0: 8, rowAttr: (r) => ((r >= 12 && r <= 13) || r === 22 || r === 23 ? ' hidden="1"' : '') })], po: 'gridLines="1"' }) });
// a picture across the automatic row break (Calibri 11 rows on A4: 49 rows per page) and across a column break
cases['dr-break-row'] = one(dataSheet([anchor('two', [2, 3 * EMU, 44, 7 * EMU, 5, 11 * EMU, 56, 2 * EMU], pic('rId1')), anchor('two', [6, 0, 46, 0, 9, 0, 53, 0], chartFrame('rId9'))], { rows: 110, media: P1, charts: { rId9: chartXml('col', 'Data', { legend: 'b' }) } }));
cases['dr-break-col'] = one(dataSheet([anchor('two', [9, 7 * EMU, 3, 0, 13, 5 * EMU, 12, 0], pic('rId1')), anchor('two', [8, 0, 14, 0, 14, 0, 30, 0], chartFrame('rId9'))], { rows: 40, cols: 20, media: P1, charts: { rId9: chartXml('line', 'Data') } }));
cases['dr-break-man'] = one(dataSheet([anchor('two', [2, 0, 15, 0, 6, 0, 25, 0], pic('rId1'))], { rows: 40, media: P1, rowBreaks: [20], colBreaks: [4] }));
for (const s of [50, 150]) cases[`dr-scale${s}`] = one(dataSheet([anchor('two', [2, 3 * EMU, 9, 7 * EMU, 6, 11 * EMU, 20, 2 * EMU], pic('rId1')), anchor('two', [7, 0, 12, 0, 13, 0, 30, 0], chartFrame('rId9'))], { rows: 80, cols: 14, media: P1, charts: { rId9: chartXml('col', 'Data') }, setup: `paperSize="9" scale="${s}"` }));
cases['dr-fit'] = one(dataSheet([anchor('two', [2, 0, 9, 0, 6, 0, 20, 0], pic('rId1')), anchor('two', [7, 0, 30, 0, 14, 0, 50, 0], chartFrame('rId9'))], { rows: 150, cols: 18, media: P1, charts: { rId9: chartXml('pie', 'Data', { labels: true }) }, pr: '<pageSetUpPr fitToPage="1"/>', setup: 'paperSize="9" fitToWidth="1" fitToHeight="1"' }));
cases['dr-center-head'] = one(dataSheet([anchor('two', [1, 0, 8, 0, 4, 0, 14, 0], pic('rId1'))], { rows: 15, cols: 5, media: P1, po: 'gridLines="1" headings="1" horizontalCentered="1" verticalCentered="1"' }));
cases['dr-land'] = one(dataSheet([anchor('two', [2, 0, 9, 0, 9, 0, 22, 0], chartFrame('rId9'))], { rows: 30, cols: 12, charts: { rId9: chartXml('bar', 'Data', { labels: true }) }, setup: 'paperSize="9" orientation="landscape"' }));

// ── the printed range and printing flags ──
cases['dr-outside'] = one({ name: 'Data', drawing: [anchor('two', [9, 0, 35, 0, 12, 0, 42, 0], pic('rId1'))], media: P1, body: ws({ rows: grid(5, 3) }) });
cases['dr-outside-chart'] = one({ name: 'Data', drawing: [anchor('two', [14, 0, 60, 0, 20, 0, 75, 0], chartFrame('rId9'))], charts: { rId9: chartXml('col', 'Data') }, body: ws({ rows: dataRows('Data') }) });
cases['dr-only'] = one({ name: 'Data', drawing: [anchor('two', [3, 0, 5, 0, 7, 0, 12, 0], sp('rect', { text: [['ctr', [['Only a shape']]]] }))], body: ws({ rows: [] }) });
cases['dr-noprint'] = one(dataSheet([
  anchor('two', [1, 0, 9, 0, 3, 0, 15, 0], pic('rId1'), false),
  anchor('two', [4, 0, 9, 0, 6, 0, 15, 0], sp('ellipse'), false),
  anchor('two', [7, 0, 9, 0, 9, 0, 15, 0], pic('rId1')),
  anchor('two', [1, 0, 17, 0, 6, 0, 30, 0], chartFrame('rId9'), false),
], { media: P1, charts: { rId9: chartXml('col', 'Data') } }));
cases['dr-area'] = one(dataSheet([anchor('two', [2, 0, 10, 0, 7, 0, 20, 0], pic('rId1')), anchor('two', [1, 0, 22, 0, 4, 0, 26, 0], sp('rect'))], { media: P1 }), { definedNames: '<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Data!$A$1:$E$15</definedName></definedNames>' });
cases['dr-titles'] = one(dataSheet([anchor('two', [5, 0, 0, 0, 7, 0, 2, 0], sp('rect', { fill: solid('FFC000') })), anchor('two', [2, 0, 60, 0, 4, 0, 65, 0], pic('rId1'))], { rows: 120, media: P1 }), { definedNames: '<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Data!$1:$2</definedName></definedNames>' });
cases['dr-draft'] = one(dataSheet([anchor('two', [2, 0, 9, 0, 5, 0, 15, 0], pic('rId1')), anchor('two', [6, 0, 9, 0, 9, 0, 15, 0], sp('rect'))], { media: P1, setup: 'paperSize="9" draft="1"' }));

// ── charts ──
for (const [k, o] of [['col', {}], ['bar', { labels: true }], ['stacked', { legend: 'b' }], ['line', { legend: 't' }], ['area', {}], ['pie', { labels: true, title: 'Share' }], ['doughnut', { legend: 'l' }], ['scatter', { title: null }]]) {
  cases[`dr-chart-${k}`] = one(dataSheet([anchor('two', [5, 0, 1, 0, 12, 0, 18, 0], chartFrame('rId9'))], { rows: 25, charts: { rId9: chartXml(k, 'Data', o) } }));
}
cases['dr-chart-one'] = one(dataSheet([anchor('one', [1, 0, 9, 0, 480, 288], chartFrame('rId9'))], { rows: 30, charts: { rId9: chartXml('col', 'Data', { title: 'One cell' }) } }));
cases['dr-chartsheet'] = { sheets: [
  { name: 'Data', body: ws({ rows: dataRows('Data') }) },
  { name: 'Chart1', kind: 'cs', drawing: [`<xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="8670000" cy="6300000"/>${chartFrame('rId9')}<xdr:clientData/></xdr:absoluteAnchor>`], charts: { rId9: chartXml('col', 'Data', { title: 'Chart sheet' }) },
    body: (tail) => `<sheetPr/><sheetViews><sheetView zoomScale="85" workbookViewId="0" zoomToFit="1"/></sheetViews>${MARGINS}<pageSetup paperSize="9" orientation="landscape"/>${tail}` },
] };
cases['dr-chartsheet-p'] = { sheets: [
  { name: 'Data', body: ws({ rows: dataRows('Data') }) },
  { name: 'Chart1', kind: 'cs', drawing: [`<xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="8670000" cy="6300000"/>${chartFrame('rId9')}<xdr:clientData/></xdr:absoluteAnchor>`], charts: { rId9: chartXml('pie', 'Data', { labels: true }) },
    body: (tail) => `<sheetPr/><sheetViews><sheetView workbookViewId="0"/></sheetViews><pageMargins left="1" right="0.5" top="1.5" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait"/>${hfEl('', { oddHeader: '&CChart &P', oddFooter: '&R&A' })}${tail}` },
] };

// ── shapes, text boxes, groups, connectors ──
cases['dr-shapes'] = one(dataSheet([
  anchor('two', [1, 0, 9, 0, 3, 0, 14, 0], sp('rect', { text: [['ctr', [['Rect text']]]] })),
  anchor('two', [4, 0, 9, 0, 6, 0, 14, 0], sp('ellipse', { fill: '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FFFF00"/></a:gs><a:gs pos="100000"><a:srgbClr val="FF0000"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="1"/></a:gradFill>' })),
  anchor('two', [7, 0, 9, 0, 9, 0, 14, 0], sp('roundRect', { fill: solid('70AD47'), ln: lnEl(28575, '000000', '<a:prstDash val="dash"/>'), text: [['l', [['Left '], ['bold', ' b="1"']]], ['r', [['right line']]]] })),
  anchor('two', [1, 0, 16, 0, 3, 0, 21, 0], sp('rightArrow', { rot: ' rot="1800000"' })),
  anchor('two', [4, 0, 16, 0, 6, 0, 21, 0], sp('star5', { fill: solid('FFC000'), ln: '<a:ln><a:noFill/></a:ln>' })),
  anchor('two', [7, 0, 16, 0, 9, 0, 21, 0], sp('rect', { txBox: true, fill: '<a:noFill/>', ln: '<a:ln w="9525"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>', text: [['l', [['A text box with a longer text that wraps']]]] })),
  anchor('two', [1, 0, 23, 0, 4, 0, 28, 0], sp('wedgeRectCallout', { fill: solid('DEEBF7'), text: [['ctr', [['Callout', ' i="1"']]]] })),
  anchor('two', [5, 0, 23, 0, 9, 0, 28, 0], sp('rect', { fill: solid('FFFFFF'), extra: '<a:effectLst><a:outerShdw blurRad="50800" dist="38100" dir="2700000" algn="tl" rotWithShape="0"><a:prstClr val="black"><a:alpha val="40000"/></a:prstClr></a:outerShdw></a:effectLst>', text: [['ctr', [['Shadow']]]] })),
], { rows: 35 }));
cases['dr-group-cxn'] = one(dataSheet([
  anchor('two', [1, 0, 9, 0, 6, 0, 20, 0], grp([
    sp('rect', { xfrm: xf(0, 0, 1000000, 600000) }),
    sp('ellipse', { fill: solid('ED7D31'), xfrm: xf(1200000, 700000, 900000, 900000), text: [['ctr', [['In group']]]] }),
    pic('rId1').replace(xf(0, 0, 0, 0, ''), xf(200000, 900000, 800000, 500000)),
  ], `<a:xfrm><a:off x="0" y="0"/><a:ext cx="2200000" cy="1700000"/><a:chOff x="0" y="0"/><a:chExt cx="2200000" cy="1700000"/></a:xfrm>`)),
  anchor('two', [7, 0, 9, 0, 9, 0, 20, 0], cxn('straightConnector1', xf(0, 0, 0, 0))),
  anchor('two', [1, 0, 22, 0, 6, 0, 26, 0], cxn('bentConnector3', xf(0, 0, 0, 0, ' flipV="1"'), { tail: '<a:headEnd type="oval"/><a:tailEnd type="arrow"/>' })),
  anchor('two', [7, 0, 22, 0, 9, 0, 30, 0], grp([
    sp('triangle', { xfrm: xf(0, 0, 500000, 500000) }), chartFrame('rId9', '<xdr:xfrm><a:off x="0" y="600000"/><a:ext cx="1500000" cy="1000000"/></xdr:xfrm>'),
  ], '<a:xfrm><a:off x="0" y="0"/><a:ext cx="1500000" cy="1600000"/><a:chOff x="0" y="0"/><a:chExt cx="1500000" cy="1600000"/></a:xfrm>')),
], { rows: 35, media: P1, charts: { rId9: chartXml('pie', 'Data', { title: null, legend: null }) } }));

// ── header/footer pictures ──
cases['dr-hf-image'] = one({ name: 'Data', hf: { LH: ['hf.png', 45, 22.5], CF: ['p1.png', 36, 24] }, body: ws({ rows: grid(60, 4), hf: hfEl('', { oddHeader: '&L&G&CHeader &P&R&D', oddFooter: '&LLeft&C&G' }) }) });
cases['dr-hf-image2'] = one({ name: 'Data', hf: { RH: ['hf.png', 90, 45], LF: ['j1.jpeg', 30, 22.5] }, body: ws({ rows: grid(60, 4), hf: hfEl('', { oddHeader: '&R&G', oddFooter: '&L&G&RRight' }), setup: 'paperSize="9" scale="70"' }) });

// ── second run: what the first one left assumed ──
cases['dr-chartsheet-default'] = { sheets: [
  { name: 'Data', body: ws({ rows: dataRows('Data') }) },
  { name: 'Chart1', kind: 'cs', drawing: [`<xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="8670000" cy="6300000"/>${chartFrame('rId9')}<xdr:clientData/></xdr:absoluteAnchor>`], charts: { rId9: chartXml('line', 'Data', { title: 'Default' }) },
    body: (tail) => `<sheetPr/><sheetViews><sheetView workbookViewId="0"/></sheetViews>${tail}` },
] };
cases['dr-one-scale'] = one(dataSheet([
  anchor('one', [1, 3 * EMU, 9, 2 * EMU, 96, 64], pic('rId1')), anchor('abs', [300, 200, 120, 80], pic('rId1')), anchor('two', [6, 0, 14, 0, 9, 0, 20, 0], pic('rId1')),
], { media: P1, setup: 'paperSize="9" scale="60"' }));
cases['dr-hf-text-image'] = one({ name: 'Data', hf: { LH: ['hf.png', 45, 22.5], CH: ['p1.png', 30, 20], RF: ['hf.png', 30, 15] }, body: ws({ rows: grid(30, 4), hf: hfEl('', { oddHeader: '&L&GLeft text&C&G&RRight', oddFooter: '&LFoot&RRight &G' }) }) });
cases['dr-titlecols'] = one(dataSheet([anchor('two', [0, 10 * EMU, 9, 0, 1, 20 * EMU, 13, 0], sp('rect', { fill: solid('92D050') })), anchor('two', [11, 0, 9, 0, 17, 0, 24, 0], chartFrame('rId9'))], { rows: 30, cols: 24, charts: { rId9: chartXml('area', 'Data') } }), { definedNames: '<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Data!$A:$B</definedName></definedNames>' });
cases['dr-areas2'] = one(dataSheet([anchor('two', [1, 0, 3, 0, 4, 0, 12, 0], pic('rId1'))], { media: P1 }), { definedNames: '<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Data!$A$1:$C$6,Data!$C$8:$F$20</definedName></definedNames>' });

// ── rich-text cells ──
const rich = (c, r, runs) => `<c r="${ref(c, r)}" t="inlineStr"><is>${runs.map(([t, rpr]) => `<r>${rpr ? `<rPr>${rpr}</rPr>` : ''}<t xml:space="preserve">${esc(t)}</t></r>`).join('')}</is></c>`;
const RPR = (o) => `${o.b ? '<b/>' : ''}${o.i ? '<i/>' : ''}${o.u ? '<u/>' : ''}<sz val="${o.sz ?? 11}"/>${o.color ? `<color rgb="FF${o.color}"/>` : ''}<rFont val="${o.font ?? 'Calibri'}"/><family val="2"/>`;
cases['dr-rich'] = one({ name: 'Data', body: ws({ cols: col(1, 3, 30), rows: [
  `<row r="1">${rich(1, 1, [['plain ', null], ['bold', RPR({ b: true })], [' red', RPR({ color: 'FF0000' })]])}${rich(2, 1, [['big ', RPR({ sz: 16 })], ['small', RPR({ sz: 8 })]])}</row>`,
  `<row r="2">${rich(1, 2, [['italic ', RPR({ i: true })], ['Times', RPR({ font: 'Times New Roman' })], [' end', null]])}${rich(3, 2, [['under', RPR({ u: true })], ['line', null]])}</row>`,
  `<row r="3">${rich(1, 3, [['A1', RPR({ sz: 20, b: true })], [' and more', RPR({ sz: 11 })]])}</row>`,
  ...grid(10, 3, { r0: 4 }),
], po: 'gridLines="1"' }) });

const list = [];
for (const [id, spec] of Object.entries(cases)) {
  writeFileSync(join(out, `${id}.xlsx`), build(spec));
  list.push(id);
}
writeFileSync(join(out, '..', 'cases.json'), `${JSON.stringify(list, null, 1)}\n`);
console.log(`${list.length} workbooks in ${out}`);
