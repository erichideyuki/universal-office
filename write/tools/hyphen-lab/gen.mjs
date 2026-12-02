// Hyphenation lab: documents that make Word reveal EVERY hyphenation point of a word (W14, 2026-12-01).
//
// A word alone at the start of a line that does not fit is hyphenated at the LAST point whose piece plus the hyphen
// fits (mode 15: `hyphfit`; minimums 2 before / 3 after); with no such point Word breaks it by character. In a
// monospaced font (Liberation Mono 10 pt, every letter and the hyphen 1229/2048 em = 120.02 tw) a first line
// (i + 1) * 120 + 10 tw wide therefore ends at P(i) = the largest point <= i, or holds i + 1 letters and no hyphen
// when there is none. One paragraph per (word, i), i = 2 … n - 3, gives every point Word may use in mode 15; one more
// paragraph in a compatibility-mode-14 document (minimum 2 after) at i = n - 2 gives the point before the last two
// letters. The first line is narrowed by w:firstLine, the rest of the word goes on the (wide) second line, so every
// paragraph is two lines; pages are 22 in square with 10 columns.
//
//   node write/tools/hyphen-lab/gen.mjs <lang> <words.txt> <outDir> [--per-doc 6000] [--from 2]
//
// --from 1 (W14b, German): also i = 1 in mode 15 — Word's German hyphenator has points after ONE letter ("e-le-na"),
// which i = 2 hides when the word also has a point after two.
//
// Writes <outDir>/docx/<lang>-<mode>-<k>.docx and <outDir>/manifest/<same>.json (the items in order).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { docx, esc } from './zip.mjs';

export const CW = 120; // Liberation Mono 10 pt advance, twips (120.02)
export const MAX_LEN = 24;
const COLS = 10;
const SPACE = 200;
const PAGE = 31680;
const MARGIN = 360;
export const COL_W = Math.floor((PAGE - 2 * MARGIN - (COLS - 1) * SPACE) / COLS); // 2916 tw >= 24 letters

export function sect() {
  return `<w:sectPr><w:pgSz w:w="${PAGE}" w:h="${PAGE}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="0" w:footer="0" w:gutter="0"/><w:cols w:num="${COLS}" w:space="${SPACE}"/></w:sectPr>`;
}

/** The paragraph of one item: the first line (i + 1) letters wide (+ 10 tw), the second the whole column. */
export function itemPara(word, i, lang) {
  const first = (i + 1) * CW + 10;
  return `<w:p><w:pPr><w:widowControl w:val="0"/><w:spacing w:after="0" w:line="240" w:lineRule="exact"/><w:jc w:val="left"/><w:ind w:left="0" w:right="0" w:firstLine="${COL_W - first}"/></w:pPr>`
    + `<w:r><w:rPr><w:lang w:val="${lang}"/></w:rPr><w:t>${esc(word)}</w:t></w:r></w:p>`;
}

export function itemsOf(words, mode, from = 2) {
  const items = [];
  for (const w of words) {
    const n = [...w].length;
    if (n < 5 || n > MAX_LEN) continue;
    if (mode === 15) for (let i = from; i <= n - 3; i++) items.push({ w, i });
    else items.push({ w, i: n - 2 });
  }
  return items;
}

export function docOf(items, lang, mode) {
  const body = items.map((it) => itemPara(it.w, it.i, lang)).join('');
  return docx({ body, sect: sect(), font: 'Liberation Mono', sizePt: 10, lang, compat: mode });
}

const argv = process.argv.slice(2);
if (argv.length >= 3 && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const [lang, wordsFile, outDir] = argv;
  const per = argv.includes('--per-doc') ? +argv[argv.indexOf('--per-doc') + 1] : 6000;
  const from = argv.includes('--from') ? +argv[argv.indexOf('--from') + 1] : 2;
  const words = readFileSync(wordsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
  mkdirSync(join(outDir, 'docx'), { recursive: true });
  mkdirSync(join(outDir, 'manifest'), { recursive: true });
  let docs = 0;
  for (const mode of [15, 14]) {
    const items = itemsOf(words, mode, from);
    for (let k = 0; k * per < items.length; k++) {
      const chunk = items.slice(k * per, (k + 1) * per);
      const name = `${lang}-${mode}-${String(k).padStart(3, '0')}`;
      writeFileSync(join(outDir, 'docx', `${name}.docx`), docOf(chunk, lang, mode));
      writeFileSync(join(outDir, 'manifest', `${name}.json`), JSON.stringify({ lang, mode, items: chunk }));
      docs++;
    }
  }
  console.log(`${lang}: ${words.length} words, ${docs} documents`);
}
