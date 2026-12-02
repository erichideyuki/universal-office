// Hyphenation lab (W14b): probes of a language's hyphenation in Word beyond the points measure.mjs reads — the minimums
// (a point after ONE letter, mode 15 and 14; a point before the last TWO letters in mode 15 — the last ONE cannot be read
// this way: in a monospaced font n - 1 letters and the hyphen are the whole word), the other language tags that share the hyphenator (de-AT, fr-CA…: every point compared with the base tag's) and
// capitalised words (every point compared with the lower-case word's). Same paragraphs as gen.mjs (each word alone at the
// start of a line in Liberation Mono 10 pt, the first line i + 1 letters wide), so a probe item reveals the last point <= i.
//
//   node write/tools/hyphen-lab/probe.mjs gen <lang> <words.txt> <outDir> [--variants de-AT,de-CH] [--n 600]
//        → <outDir>/docx/<lang>-p<mode>-<k>.docx + manifest; export and read them with
//          measure.mjs <lang> <words.txt> <outDir> --no-gen
//   node write/tools/hyphen-lab/probe.mjs report <lang> <outDir> <base points.tsv>
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { docx } from './zip.mjs';
import { itemPara, sect, MAX_LEN } from './gen.mjs';
import { readPoints } from './compare.mjs';

const PER = 6000;
const cap1 = (w) => w[0].toUpperCase() + w.slice(1);

function docOf(items, lang, mode) {
  const body = items.map((it) => itemPara(it.w, it.i, it.lang ?? lang)).join('');
  return docx({ body, sect: sect(), font: 'Liberation Mono', sizePt: 10, lang, compat: mode });
}

/** every point item of a word (gen.mjs's): mode 15 i = 2 … n - 3, mode 14 i = n - 2 */
function full(w, extra, mode) {
  const n = [...w].length;
  if (mode === 15) return Array.from({ length: Math.max(0, n - 4) }, (_, k) => ({ w, i: k + 2, ...extra }));
  return [{ w, i: n - 2, ...extra }];
}

export function gen(lang, words, outDir, variants, nSub) {
  mkdirSync(join(outDir, 'docx'), { recursive: true });
  mkdirSync(join(outDir, 'manifest'), { recursive: true });
  const ws = words.filter((w) => { const n = [...w].length; return n >= 5 && n <= MAX_LEN; });
  const sub = ws.slice(0, nSub);
  const items = { 15: [], 14: [] };
  for (const w of ws) {
    const n = [...w].length;
    items[15].push({ w, i: 1, kind: 'L1' }, { w, i: n - 2, kind: 'R2' });
    items[14].push({ w, i: 1, kind: 'L1' });
  }
  for (const w of sub) {
    const c = cap1(w);
    for (const mode of [15, 14]) items[mode].push(...full(c, { kind: 'caps', base: w }, mode));
    for (const v of variants) for (const mode of [15, 14]) items[mode].push(...full(w, { kind: `var:${v}`, lang: v }, mode));
  }
  let docs = 0;
  for (const mode of [15, 14]) {
    for (let k = 0; k * PER < items[mode].length; k++) {
      const chunk = items[mode].slice(k * PER, (k + 1) * PER);
      const name = `${lang}-p${mode}-${String(k).padStart(3, '0')}`;
      writeFileSync(join(outDir, 'docx', `${name}.docx`), docOf(chunk, lang, mode));
      writeFileSync(join(outDir, 'manifest', `${name}.json`), JSON.stringify({ lang, mode, items: chunk }));
      docs++;
    }
  }
  return docs;
}

/** measure.mjs's fold: Word's Dutch hyphenator drops the diaeresis after its hyphen */
const fold = (s) => s.normalize('NFD').replace(/\u0308/g, '').normalize('NFC');

/** measure.mjs's matcher, per item: the point (0 = broken by character) or null when the lines lost sync */
function matchItems(items, ls) {
  const out = [];
  let k = 0;
  for (const it of items) {
    const t = ls[k++] ?? '';
    let point = null;
    const h = t.indexOf('-');
    if (h >= 0) {
      if (fold(t.slice(0, h) + t.slice(h + 1)) === fold(it.w)) point = [...t.slice(0, h)].length;
    } else if (t !== it.w && it.w.startsWith(t) && fold(ls[k] ?? '') === fold(it.w.slice(t.length))) { k++; point = 0; }
    out.push(point);
    if (point === null) { out.lost = { at: out.length - 1, near: ls.slice(Math.max(0, k - 3), k + 2) }; break; }
  }
  return out;
}

export function report(lang, outDir, baseTsv) {
  const base = readPoints(baseTsv);
  const kinds = new Map();
  const per = new Map(); // `${kind}|${base word}` -> Set of points / bad
  const lost = [];
  for (const f of readdirSync(join(outDir, 'manifest')).filter((x) => x.startsWith(`${lang}-p`)).sort()) {
    const m = JSON.parse(readFileSync(join(outDir, 'manifest', f), 'utf8'));
    const lf = join(outDir, 'lines', f.replace(/\.json$/, '.lines.json'));
    if (!existsSync(lf)) { lost.push(`${f}: no lines`); continue; }
    const pts = matchItems(m.items, JSON.parse(readFileSync(lf, 'utf8')));
    if (pts.lost) lost.push(`${f}: lost at ${pts.lost.at} ${JSON.stringify(m.items[pts.lost.at])} near ${JSON.stringify(pts.lost.near)}`);
    m.items.forEach((it, q) => {
      const p = pts[q];
      const n = [...it.w].length;
      if (it.kind === 'L1' || it.kind === 'R2') {
        const key = `${it.kind}${m.mode}`;
        const e = kinds.get(key) ?? { n: 0, hit: 0, bad: 0, ex: [] };
        if (p === null || p === undefined) e.bad++;
        else {
          e.n++;
          const hit = it.kind === 'L1' ? p === 1 : p === n - 2;
          if (hit) { e.hit++; if (e.ex.length < 12) e.ex.push(it.w); }
        }
        kinds.set(key, e);
        return;
      }
      const bw = it.base ?? it.w;
      const key = `${it.kind}|${bw}`;
      const e = per.get(key) ?? { pts: new Set(), bad: false };
      if (p === null || p === undefined || p > it.i) e.bad = true;
      else if (p > 0) e.pts.add(p);
      per.set(key, e);
    });
  }
  const out = [];
  for (const [k, e] of [...kinds].sort()) out.push(`${k}: ${e.hit} of ${e.n} words have that point${e.bad ? ` (${e.bad} unread)` : ''}${e.ex.length ? ` e.g. ${e.ex.join(' ')}` : ''}`);
  const agg = new Map();
  for (const [key, e] of per) {
    const [kind, w] = key.split('|');
    const a = agg.get(kind) ?? { n: 0, eq: 0, bad: 0, ex: [] };
    const b = base.get(w);
    if (e.bad || !b) { a.bad++; agg.set(kind, a); continue; }
    a.n++;
    const got = [...e.pts].sort((x, y) => x - y).join(',');
    if (got === b.join(',')) a.eq++; else if (a.ex.length < 12) a.ex.push(`${w} ${b.join(',')}→${got}`);
    agg.set(kind, a);
  }
  for (const [k, a] of [...agg].sort()) out.push(`${k}: ${a.eq} of ${a.n} words equal to the base${a.bad ? ` (${a.bad} unread)` : ''}${a.ex.length ? ` differ: ${a.ex.join('; ')}` : ''}`);
  out.push(...lost);
  return out.join('\n');
}

const argv = process.argv.slice(2);
if (process.argv[1]?.endsWith('probe.mjs')) {
  if (argv[0] === 'gen') {
    const [, lang, wordsFile, outDir] = argv;
    const vi = argv.indexOf('--variants');
    const variants = vi > 0 ? argv[vi + 1].split(',') : [];
    const ni = argv.indexOf('--n');
    const words = readFileSync(wordsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
    console.log(`${lang}: ${gen(lang, words, outDir, variants, ni > 0 ? +argv[ni + 1] : 600)} probe documents`);
  } else if (argv[0] === 'report') {
    console.log(report(argv[1], argv[2], argv[3]));
  }
}
