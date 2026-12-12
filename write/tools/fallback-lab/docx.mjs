// The .docx of one Word configuration (cases.mjs WORD_CONFIGS) and run font: one paragraph per sample, `#<n> ` then
// the sample, both in one run. Fonts by NAME only (nothing embedded).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocx, sectPr, esc } from '../layout-oracle/docx-builder.mjs';
import { samples, marker } from './cases.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// a theme Word 365 wrote (Aptos, the a:font script list of the Office theme)
const THEME = join(here, '..', '..', '..', 'sheet', 'tools', 'excel-lab', 'fonts', '_embed', 'word', 'theme', 'theme1.xml');
export const SIZE_PT = 11;

const langXml = (s) => {
  if (!s.lang) return '';
  if (s.kind === 'ea') return `<w:lang w:eastAsia="${s.lang}"/>`;
  if (s.kind === 'cs') return `<w:lang w:bidi="${s.lang}"/>`;
  return `<w:lang w:val="${s.lang}"/>`;
};

function rFonts(config, font) {
  const f = esc(font);
  return config === 'set'
    ? `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`
    : `<w:rFonts w:ascii="${f}" w:hAnsi="${f}"/>`;
}

export function configDocx(config, font) {
  const body = samples().map((s) => {
    const rPr = `${rFonts(config, font)}<w:sz w:val="${SIZE_PT * 2}"/><w:szCs w:val="${SIZE_PT * 2}"/>${langXml(s)}`;
    return `<w:p><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${esc(marker(s.n) + s.text)}</w:t></w:r></w:p>`;
  }).join('');
  const theme = config === 'theme';
  const defaults = theme
    ? '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorEastAsia" '
      + 'w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/><w:sz w:val="22"/><w:szCs w:val="22"/>'
      + '<w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>'
      + '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    : '<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>'
      + '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>';
  return buildDocx({
    body,
    defaults,
    sect: sectPr({ w: 11906, h: 16838, top: 720, bottom: 720, left: 1440, right: 1440 }),
    extraParts: theme ? { 'word/theme/theme1.xml': readFileSync(THEME) } : {},
  });
}
