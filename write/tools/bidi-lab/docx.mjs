// The .docx of a bidi case: one paragraph (w:bidi for an RTL base) whose runs, spans (w:dir, w:bdo) and fields follow
// the case items. Fonts by NAME only (Times New Roman has Latin, Hebrew and Arabic); the paragraph mark is 6 pt so the
// extractor can tell its XPS element from the text.
import { buildDocx, docDefaults, sectPr, esc } from '../layout-oracle/docx-builder.mjs';

export const FONT = 'Times New Roman';
export const SIZE_PT = 14;
export const MARK_PT = 6;

const rPr = (it) => `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/>${it.cs ? '<w:cs/>' : ''}`
  + `<w:sz w:val="${SIZE_PT * 2}"/><w:szCs w:val="${SIZE_PT * 2}"/>${it.rtl ? '<w:rtl/>' : ''}`;

function run(it) {
  const t = typeof it === 'string' ? it : it.t;
  const parts = t.split(/(\t|\n)/).map((s) => s === '\t' ? '<w:tab/>' : s === '\n' ? '<w:br/>'
    : s ? `<w:t xml:space="preserve">${esc(s)}</w:t>` : '');
  return `<w:r><w:rPr>${rPr(typeof it === 'string' ? {} : it)}</w:rPr>${parts.join('')}</w:r>`;
}

function items(list) {
  return list.map((it) => {
    if (typeof it === 'string' || it.t !== undefined) return run(it);
    if (it.field) {
      const r = (inner) => `<w:r><w:rPr>${rPr({})}</w:rPr>${inner}</w:r>`;
      return r('<w:fldChar w:fldCharType="begin"/>') + r(`<w:instrText xml:space="preserve"> ${it.field} </w:instrText>`)
        + r('<w:fldChar w:fldCharType="separate"/>') + r(`<w:t>${esc(it.result)}</w:t>`) + r('<w:fldChar w:fldCharType="end"/>');
    }
    if (it.dir) return `<w:dir w:val="${it.dir}">${items(it.items)}</w:dir>`;
    if (it.bdo) return `<w:bdo w:val="${it.bdo}">${items(it.items)}</w:bdo>`;
    throw new Error(`unknown item ${JSON.stringify(it)}`);
  }).join('');
}

export function caseDocx(c) {
  const pPr = `${c.base === 'rtl' ? '<w:bidi/>' : ''}<w:rPr><w:sz w:val="${MARK_PT * 2}"/><w:szCs w:val="${MARK_PT * 2}"/></w:rPr>`;
  const body = `<w:p><w:pPr>${pPr}</w:pPr>${items(c.items)}</w:p>`;
  return buildDocx({
    body,
    defaults: docDefaults({ font: FONT, size: SIZE_PT, lang: 'en-US' }),
    sect: sectPr({ w: 11906, h: 16838, top: 1440, bottom: 1440, left: 1440, right: 1440 }),
  });
}
