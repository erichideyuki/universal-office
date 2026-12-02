// Hyphenation lab (W14): the PARAGRAPH corpus that checks line counts and break positions against Word, per language —
// generated text (function words, frequent words of the local real-document corpus, dictionary forms; numbers,
// compounds with hyphens, apostrophes, CAPITALS, soft hyphens) in left-aligned and justified paragraphs of four widths,
// compatibility modes 15 and 14, hyphenation zone, consecutive-hyphen limits, doNotHyphenateCaps, three open fonts
// (Liberation Sans, Liberation Serif, Carlito). Also `hyphword`: the earlier per-word measurement (each word alone at
// six widths, Liberation Sans 11) for pt-BR and es, re-measured here.
//
//   node write/tools/hyphen-lab/paras.mjs <outDir> [<corpus-words.tsv>]
//   node write/tools/hyphen-lab/paras.mjs --more <outDir> <wordsDir>   (W14b: fr, de, it, nl, pt-PT from words.mjs lists
//        <wordsDir>/<fr|de|it|nl|pt-pt>.txt → <outDir>/hyphpara/hp-<fr|de|it|nl|pp>-*.docx, <outDir>/hyphword/hw-*)
//
// Writes <outDir>/<name>.docx (to export with export.ps1 and read with corpus-lab/oracle_extract.py
// into <name>.word.json — run-paras.mjs does both).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { docx, esc } from './zip.mjs';
import { forms } from './words.mjs';
import { rng, earlierWords } from './sample.mjs';

const FUNCTION = {
  pt: 'a o e de do da dos das em no na nos nas um uma uns por para com sem que se não mais como ao aos à às ou seu sua seus suas este esta isso pelo pela entre sobre até após'.split(' '),
  en: 'a an the of and to in is for that with as on by at from or be it this are was not which have has its their our will may can all any such than other'.split(' '),
  es: 'a el la los las de del en y o u un una que se por para con sin no más como al su sus este esta lo le es son entre sobre hasta tras'.split(' '),
  // W14b: the languages of the Office language accessory packs (fr, de, it, nl, pt-PT)
  fr: 'le la les de des du un une et ou à au aux en dans par pour sur avec sans que qui ne pas plus se ce cette son sa ses leur est sont été entre après avant'.split(' '),
  de: 'der die das den dem des ein eine einer und oder zu im in am an auf aus mit von für bei nach über unter nicht auch als wie wird werden ist sind hat haben sich'.split(' '),
  it: 'il lo la i gli le di del della dei un una e o a al alla da in nel nella con per su tra fra che non più come si è sono suo sua loro questo questa'.split(' '),
  nl: 'de het een en of van in op aan met voor door bij naar uit over tot dat die dit deze niet ook als is zijn wordt worden heeft hebben zich er'.split(' '),
  pp: 'a o e de do da dos das em no na nos nas um uma por para com sem que se não mais como ao aos à às ou seu sua este esta pelo pela entre sobre até após'.split(' '),
};
/** elisions written with an apostrophe before a word (W14b) */
const ELISION = { fr: ['l', 'd', 'qu', 'n', 's', 'j'], it: ['l', 'dell', 'un', 'all', 'nell', 'd'] };
const LANGS = [['pt', 'pt-BR', 'pt-BR'], ['en', 'en-US', 'en-US'], ['es', 'es-ES', 'es']];

/** The frequent words of a local real-document corpus (corpus_words.py), ONLY those that are also forms of the public
 *  dictionary (any case): no name or other private word of the local documents reaches a versioned fixture. */
function realWords(file, id, dict) {
  if (!file || !existsSync(file)) return [];
  const known = new Set(dict.map((w) => w.toLowerCase()));
  const out = [];
  for (const l of readFileSync(file, 'utf8').split('\n')) {
    const [lang, w, c] = l.split('\t');
    if (!w || !lang || !lang.toLowerCase().startsWith(id)) continue;
    if (!/^\p{L}+$/u.test(w) || !known.has(w.toLowerCase())) continue;
    out.push([w, +c]);
  }
  return out;
}

function picker(next, list) {
  // weighted by sqrt(count): frequent words often, the tail too
  const cum = [];
  let t = 0;
  for (const [, c] of list) { t += Math.sqrt(c); cum.push(t); }
  return () => {
    const x = next() * t;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m; }
    return list[lo][0];
  };
}

function textMaker(id, next, real, dict) {
  const pickReal = real.length ? picker(next, real) : null;
  const fw = FUNCTION[id];
  const word = () => {
    const r = next();
    if (r < 0.42) return fw[Math.floor(next() * fw.length)];
    if (r < 0.75 && pickReal) return pickReal();
    return dict[Math.floor(next() * dict.length)];
  };
  return ({ caps = 0, shy = 0 } = {}) => {
    const n = 40 + Math.floor(next() * 70);
    const toks = [];
    for (let i = 0; i < n; i++) {
      let w = word();
      const r = next();
      if (r < 0.03) w = String(Math.floor(next() * 3000));
      else if (r < 0.045) w = `${w}-${word()}`;
      else if (r < 0.055 && id === 'en') w = next() < 0.5 ? `${w}'s` : `${w}'t`;
      else if (r < 0.075 && ELISION[id]) w = `${ELISION[id][Math.floor(next() * ELISION[id].length)]}'${w}`;
      else if (r < 0.06) w = `${w}${Math.floor(next() * 90)}`;
      if (caps && next() < caps) w = w.toUpperCase();
      else if (next() < 0.06) w = w[0].toUpperCase() + w.slice(1);
      if (shy && [...w].length >= 9 && /^\p{L}+$/u.test(w) && next() < shy) {
        const cs = [...w];
        const k = 3 + Math.floor(next() * (cs.length - 5));
        w = `${cs.slice(0, k).join('')}­${cs.slice(k).join('')}`;
      }
      toks.push(w);
      if (next() < 0.07) toks[toks.length - 1] += next() < 0.6 ? ',' : '.';
    }
    toks[0] = toks[0][0].toUpperCase() + toks[0].slice(1);
    return `${toks.join(' ')}.`;
  };
}

const A4 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';
const TEXTW = 11906 - 2 * 1134;
const WIDTHS = [2400, 3600, 5000, TEXTW];

/** runs of a paragraph text: soft hyphens as w:softHyphen */
function runs(text, lang) {
  const parts = text.split('­');
  const r = (t) => `<w:r><w:rPr><w:lang w:val="${lang}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  return parts.map(r).join(`<w:r><w:rPr><w:lang w:val="${lang}"/></w:rPr><w:softHyphen/></w:r>`);
}

function para(text, lang, jc, w) {
  return `<w:p><w:pPr><w:spacing w:after="120"/><w:jc w:val="${jc}"/><w:ind w:left="0" w:right="${TEXTW - w}"/></w:pPr>${runs(text, lang)}</w:p>`;
}

function hyphXml({ limit, zone, noCaps }) {
  return '<w:autoHyphenation/>' + (limit !== undefined ? `<w:consecutiveHyphenLimit w:val="${limit}"/>` : '')
    + (zone !== undefined ? `<w:hyphenationZone w:val="${zone}"/>` : '') + (noCaps ? '<w:doNotHyphenateCaps/>' : '');
}

const VARIANTS = [
  { name: 'left15', jc: 'left', compat: 15 },
  { name: 'both15', jc: 'both', compat: 15 },
  { name: 'left14', jc: 'left', compat: 14 },
  { name: 'both14z', jc: 'both', compat: 14, zone: 1440 },
  { name: 'left14z', jc: 'left', compat: 14, zone: 180 },
  { name: 'lim1', jc: 'both', compat: 15, limit: 1 },
  { name: 'lim2', jc: 'left', compat: 14, limit: 2 },
  { name: 'caps', jc: 'both', compat: 15, noCaps: true, caps: 0.15 },
  { name: 'capson', jc: 'left', compat: 15, caps: 0.15 },
  { name: 'shy', jc: 'left', compat: 15, shy: 0.3 },
  { name: 'serif', jc: 'both', compat: 15, font: 'Liberation Serif', size: 10 },
  { name: 'carlito', jc: 'left', compat: 15, font: 'Carlito', size: 12 },
];

const PER_DOC = 24;

export function build(outDir, corpusFile) {
  mkdirSync(outDir, { recursive: true });
  const names = [];
  for (const [id, lang, dictId] of LANGS) {
    const next = rng(20261201 + id.charCodeAt(0) * 7 + id.charCodeAt(1));
    const dict = forms(dictId);
    const make = textMaker(id, next, realWords(corpusFile, id, dict), dict);
    for (const v of VARIANTS) {
      const body = [];
      for (let k = 0; k < PER_DOC; k++) body.push(para(make(v), lang, v.jc, WIDTHS[k % WIDTHS.length]));
      const name = `hp-${id}-${v.name}`;
      writeFileSync(join(outDir, `${name}.docx`), docx({ body: body.join(''), sect: A4, font: v.font ?? 'Liberation Sans', sizePt: v.size ?? 11, lang, compat: v.compat, hyph: hyphXml(v) }));
      names.push(name);
    }
  }
  return names;
}

/** W14b: the same corpus for the languages of the Office language accessory packs, from a word list file per language
 *  (words.mjs --aff/--dic forms of the LibreOffice dictionaries; the lists are not versioned, the generated documents
 *  hold only their words). `tags`: regional tags that share the language's hyphenator, used by every 4th paragraph
 *  (de-AT/de-CH, fr-CA/fr-BE, …). Plus the `hyphword` documents of each language (150 seeded words of 11–16 letters,
 *  each alone at six widths). */
export const MORE = [
  { id: 'fr', lang: 'fr-FR', tags: ['fr-CA', 'fr-BE', 'fr-CH'] },
  { id: 'de', lang: 'de-DE', tags: ['de-AT', 'de-CH'] },
  { id: 'it', lang: 'it-IT', tags: ['it-CH'] },
  { id: 'nl', lang: 'nl-NL', tags: ['nl-BE'] },
  { id: 'pp', lang: 'pt-PT', tags: [] },
];

export function buildMore(outDir, wordsDir) {
  mkdirSync(join(outDir, 'hyphpara'), { recursive: true });
  mkdirSync(join(outDir, 'hyphword'), { recursive: true });
  const NARROW = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="0" w:footer="0" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';
  const NARROW_TEXTW = 11906 - 2 * 567;
  const names = [];
  for (const { id, lang, tags } of MORE) {
    const file = join(wordsDir, `${id === 'pp' ? 'pt-pt' : id}.txt`);
    const dict = readFileSync(file, 'utf8').split('\n').filter((w) => w && [...w].length <= 24);
    const next = rng(20261202 + id.charCodeAt(0) * 7 + id.charCodeAt(1));
    const make = textMaker(id, next, [], dict);
    for (const v of VARIANTS) {
      const body = [];
      for (let k = 0; k < PER_DOC; k++) {
        const tag = tags.length && k % 4 === 3 ? tags[Math.floor(k / 4) % tags.length] : lang;
        body.push(para(make(v), tag, v.jc, WIDTHS[k % WIDTHS.length]));
      }
      const name = `hp-${id}-${v.name}`;
      writeFileSync(join(outDir, 'hyphpara', `${name}.docx`), docx({ body: body.join(''), sect: A4, font: v.font ?? 'Liberation Sans', sizePt: v.size ?? 11, lang, compat: v.compat, hyph: hyphXml(v) }));
      names.push(name);
    }
    const long = dict.filter((w) => { const n = [...w].length; return n >= 11 && n <= 16; });
    const nw = rng(7 + id.charCodeAt(0) * 3 + id.charCodeAt(1));
    const pick = new Set();
    while (pick.size < 150 && pick.size < long.length) pick.add(long[Math.floor(nw() * long.length)]);
    const list = [...pick];
    for (let d = 0; d * 50 < list.length; d++) {
      const body = list.slice(d * 50, (d + 1) * 50).map((w) => [30, 40, 50, 60, 70, 80].map((wPt) => `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="left"/><w:ind w:left="0" w:right="${NARROW_TEXTW - wPt * 20}"/></w:pPr><w:r><w:rPr><w:lang w:val="${lang}"/></w:rPr><w:t>${esc(w)}</w:t></w:r></w:p>`).join('')).join('');
      const name = `hw-${id}-${d}`;
      writeFileSync(join(outDir, 'hyphword', `${name}.docx`), docx({ body, sect: NARROW, font: 'Liberation Sans', sizePt: 11, lang, compat: 15, hyph: hyphXml({ zone: 1 }) }));
      names.push(name);
    }
  }
  return names;
}

/** hyphword (the per-word measurement, wave 7c) for pt-BR, es and en: each word alone at 30 … 80 pt, Liberation Sans 11,
 *  zone 1 (layout-oracle/cases/hyphword.mjs, same words and paragraphs) */
export function buildHyphword(outDir) {
  mkdirSync(outDir, { recursive: true });
  const NARROW = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="0" w:footer="0" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';
  const NARROW_TEXTW = 11906 - 2 * 567;
  const names = [];
  for (const [id, lang, dictId] of [['pt', 'pt-BR', 'pt-BR'], ['en', 'en-US', 'en-US'], ['es', 'es-ES', 'es']]) {
    const list = earlierWords(dictId).slice(0, 150);
    for (let d = 0; d * 50 < list.length; d++) {
      const body = list.slice(d * 50, (d + 1) * 50).map((w) => [30, 40, 50, 60, 70, 80].map((wPt) => `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="left"/><w:ind w:left="0" w:right="${NARROW_TEXTW - wPt * 20}"/></w:pPr><w:r><w:rPr><w:lang w:val="${lang}"/></w:rPr><w:t>${esc(w)}</w:t></w:r></w:p>`).join('')).join('');
      const name = `hw-${id}-${d}`;
      writeFileSync(join(outDir, `${name}.docx`), docx({ body, sect: NARROW, font: 'Liberation Sans', sizePt: 11, lang, compat: 15, hyph: hyphXml({ zone: 1 }) }));
      names.push(name);
    }
  }
  return names;
}

if (process.argv[1]?.endsWith('paras.mjs') && process.argv[2] === '--more') {
  const [, outDir, wordsDir] = process.argv.slice(2);
  console.log(`${buildMore(outDir, wordsDir).length} documents`);
} else if (process.argv[1]?.endsWith('paras.mjs')) {
  const [outDir, corpus] = process.argv.slice(2);
  const a = build(join(outDir, 'hyphpara'), corpus);
  const b = buildHyphword(join(outDir, 'hyphword'));
  console.log(`${a.length} paragraph documents, ${b.length} hyphword documents`);
}
