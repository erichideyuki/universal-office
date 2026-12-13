// Writers of the front D layout cases: a .pptx built on a PowerPoint-saved template (its master, layouts and theme; the
// slides' trees replaced by the cases' text boxes) and a .xlsx written from scratch. Both stay in .out/ or %TEMP%.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { FONT, XL_COLS, XL_FONT_SZ } from './layout-cases.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const EMU = 12700;

function rPr(r, sz = 2400) {
  const font = r.font ?? FONT;
  const lang = r.lang === null ? null : r.lang ?? (/[֐-׿]/.test(r.t) ? 'he-IL' : /[؀-ۿ]/.test(r.t) ? 'ar-SA' : 'en-US');
  const attrs = [...(lang ? [`lang="${lang}"`] : []), `sz="${r.sz ?? sz}"`];
  if (r.b) attrs.push('b="1"');
  if (r.spc) attrs.push(`spc="${r.spc}"`);
  const rtl = r.rtl === undefined ? '' : `<a:rtl val="${r.rtl}"/>`;
  return `<a:rPr ${attrs.join(' ')} dirty="0"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:latin typeface="${font}"/><a:cs typeface="${font}"/>${rtl}</a:rPr>`;
}

function paraXml(pa) {
  const attrs = Object.entries(pa.ppr).map(([k, v]) => `${k}="${v}"`).join(' ');
  const runs = pa.runs.map((r) => {
    const parts = r.t.split('\t');
    return parts.map((s, i) => (i ? `<a:r>${rPr(r)}<a:t>\t</a:t></a:r>` : '') + (s ? `<a:r>${rPr(r)}<a:t>${esc(s)}</a:t></a:r>` : '')).join('');
  }).join('');
  const inner = pa.pprInner || '';
  const ppr = attrs || inner ? `<a:pPr${attrs ? ` ${attrs}` : ''}${inner ? `>${inner}</a:pPr>` : '/>'}` : '';
  return `<a:p>${ppr}${runs}<a:endParaRPr lang="he-IL" sz="2400" dirty="0"><a:latin typeface="${FONT}"/><a:cs typeface="${FONT}"/></a:endParaRPr></a:p>`;
}

function boxXml(b, id) {
  const body = Object.entries({ wrap: 'square', ...b.body }).map(([k, v]) => `${k}="${v}"`).join(' ');
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(b.id)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`
    + `<p:spPr><a:xfrm><a:off x="${Math.round(b.x * EMU)}" y="${Math.round(b.y * EMU)}"/><a:ext cx="${Math.round(b.w * EMU)}" cy="${Math.round(b.h * EMU)}"/></a:xfrm>`
    + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>'
    + `<p:txBody><a:bodyPr ${body} anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${b.paras.map(paraXml).join('')}</p:txBody></p:sp>`;
}

function slideXml(slide) {
  const shapes = slide ? slide.boxes.map((b, i) => boxXml(b, i + 2)).join('') : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
    + '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
    + `${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

/** The deck of `slides` on the template's package (which has at least as many slides; the rest are left empty). */
export function pptxOf(template, slides) {
  const z = unzipSync(template);
  const names = Object.keys(z).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.slice(16), 10) - parseInt(b.slice(16), 10));
  if (names.length < slides.length) throw new Error(`template has ${names.length} slides, ${slides.length} needed`);
  // slide rels: only the layout (the template's slides may point at media of their own)
  names.forEach((n, i) => {
    z[n] = strToU8(slideXml(slides[i]));
    const rel = n.replace('slides/', 'slides/_rels/') + '.rels';
    const xml = strFromU8(z[rel]);
    const layout = /<Relationship [^>]*slideLayout[^>]*\/>/.exec(xml)?.[0];
    z[rel] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${layout}</Relationships>`);
  });
  return zipSync(z);
}

// ------------------------------------------------------------------------------------------------ Excel

const col = (c) => String.fromCharCode(65 + c);

/** A workbook: one sheet per entry of `sheets`, the case in column C of its row; styles deduplicated. */
export function xlsxOf(sheets) {
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const xfOf = (r) => {
    const a = [];
    if (r.h) a.push(`horizontal="${r.h}"`);
    if (r.ro) a.push(`readingOrder="${r.ro}"`);
    if (r.indent) a.push(`indent="${r.indent}"`);
    if (r.wrap) a.push('wrapText="1"');
    if (!a.length) return 0;
    const xml = `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment ${a.join(' ')}/></xf>`;
    let i = xfs.indexOf(xml);
    if (i < 0) { xfs.push(xml); i = xfs.length - 1; }
    return i;
  };
  const files = {};
  sheets.forEach((s, si) => {
    const rows = s.rows.map((r, ri) => {
      const ref = `C${ri + 1}`, st = xfOf(r);
      const cell = typeof r.v === 'number' ? `<c r="${ref}" s="${st}"><v>${r.v}</v></c>`
        : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(r.v)}</t></is></c>`;
      return `<row r="${ri + 1}"${r.wrap ? ' ht="60" customHeight="1"' : ''}>${cell}</row>`;
    }).join('');
    const cols = XL_COLS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    files[`xl/worksheets/sheet${si + 1}.xml`] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheetViews><sheetView ${s.rtl ? 'rightToLeft="1" ' : ''}workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${cols}</cols>`
      + `<sheetData>${rows}</sheetData><pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>`
      + '<pageSetup paperSize="8" orientation="landscape"/></worksheet>';
  });
  files['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + `<fonts count="1"><font><sz val="${XL_FONT_SZ}"/><name val="${FONT}"/><family val="1"/></font></fonts>`
    + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  files['xl/workbook.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  files['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>';
  const z = {};
  for (const [k, v] of Object.entries(files)) z[k] = strToU8(v);
  return zipSync(z);
}

export { col };
