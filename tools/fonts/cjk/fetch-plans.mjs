// Fetches the slicing PLAN of each CJK family from Google Fonts once: the css2 stylesheet of every weight, asked with a
// desktop Chrome User-Agent so it answers with the woff2 unicode-range slices (~120 per family, ordered by frequency),
// and writes the boundaries to plans/<file>.json (committed — the plan is the data; the woff2 files of Google are never
// downloaded or redistributed: fonts-cjk.mjs cuts our own TTF slices from the google/fonts TTF sources along it).
//
//   node tools/fonts/cjk/fetch-plans.mjs            # writes plans/*.json
//   node tools/fonts/cjk/fetch-plans.mjs --check    # fetches again and fails when Google's plan moved
//
// A slice id is the woff2 file's index (`…/v57/<hash>.12.woff2` → "12") or, for the alphabetic slices without an
// index, the stylesheet's comment before the block (`/* latin-ext */` → "latin-ext"). The weights must share one plan
// (the generator cuts both along it); a difference fails.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, WEIGHTS } from './families.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const plansDir = join(here, 'plans');
const check = process.argv.includes('--check');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** `U+4e00-4e0f, U+3000` → [[0x4e00, 0x4e0f], [0x3000, 0x3000]] (as written, not sorted). */
function parseRanges(s) {
  return s.split(',').map((part) => {
    const m = /^\s*U\+([0-9a-f]+)(?:-([0-9a-f]+))?\s*$/i.exec(part);
    if (!m) throw new Error(`unexpected unicode-range item ${JSON.stringify(part)}`);
    const a = parseInt(m[1], 16), b = m[2] ? parseInt(m[2], 16) : a;
    if (!(a <= b && b <= 0x10ffff)) throw new Error(`bad range ${part}`);
    return [a, b];
  });
}

function parseCss(css) {
  const slices = [];
  const re = /(?:\/\*\s*([^*]+?)\s*\*\/\s*)?@font-face\s*\{([^}]*)\}/g;
  for (const m of css.matchAll(re)) {
    const body = m[2];
    const src = /src:\s*url\(([^)]+)\)\s*format\('woff2'\)/.exec(body);
    const range = /unicode-range:\s*([^;]+);/.exec(body);
    if (!src || !range) throw new Error(`a block without woff2 src or unicode-range: ${body.slice(0, 200)}`);
    const idx = /\.(\d+)\.woff2$/.exec(src[1]);
    const id = idx ? idx[1] : m[1];
    if (!id || !/^[a-z0-9-]+$/.test(id)) throw new Error(`no slice id for ${src[1]}`);
    slices.push({ id, ranges: parseRanges(range[1]) });
  }
  if (slices.length < 10) throw new Error(`only ${slices.length} slices: not the woff2 unicode-range stylesheet`);
  if (new Set(slices.map((s) => s.id)).size !== slices.length) throw new Error('duplicate slice ids');
  return slices;
}

async function fetchCss(family, weight) {
  const url = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return { url, css: await res.text() };
}

mkdirSync(plansDir, { recursive: true });
let drift = 0;
for (const f of FAMILIES) {
  let plan = null, source = null;
  for (const w of WEIGHTS) {
    const { url, css } = await fetchCss(f.family, w);
    const slices = parseCss(css);
    if (!plan) { plan = slices; source = url.replace(/wght@\d+$/, `wght@${WEIGHTS.join(';')}`); continue; }
    if (JSON.stringify(slices) !== JSON.stringify(plan)) throw new Error(`${f.family}: the ${w} plan differs from the ${WEIGHTS[0]} plan`);
  }
  const out = {
    family: f.family,
    source,
    note: 'Google Fonts unicode-range slice boundaries (css2, desktop Chrome User-Agent); the order is the stylesheet\'s',
    slices: plan.map((s) => ({ id: s.id, ranges: s.ranges.map(([a, b]) => (a === b ? a.toString(16) : `${a.toString(16)}-${b.toString(16)}`)).join(' ') })),
  };
  const text = `${JSON.stringify(out, null, 1)}\n`;
  const file = join(plansDir, `${f.file}.json`);
  if (check) {
    let old = '';
    try { old = readFileSync(file, 'utf8'); } catch { /* missing */ }
    if (old !== text) { drift++; console.error(`${f.family}: Google's plan differs from plans/${f.file}.json`); }
    else console.log(`${f.family}: ${plan.length} slices, unchanged`);
  } else {
    writeFileSync(file, text);
    console.log(`${f.family}: ${plan.length} slices → plans/${f.file}.json`);
  }
}
if (drift) process.exit(1);
