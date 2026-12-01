// Hyphenation lab: pattern levels learned from Word's measured points (W14), on top of a base pattern set — Liang's
// pattern generation (patgen's method: per level and pattern length, the candidate patterns around the positions the
// current patterns get wrong, kept when good * gw - bad * bw >= threshold), with two STRICT closing levels (bad = 0)
// so every training word ends equal to Word: an odd level adds the missing breaks, the next even level removes the
// extra ones, and neither undoes a correct position.
//
//   node write/tools/hyphen-lab/train.mjs <base.txt> <out.txt> <points.tsv>[,<points.tsv>…]
//        [--holdout 10] [--seed 1] [--levels "1,2,4;1,2,4;s;s"] [--id pt-word] [--header file] [--right 3]
//
// --levels: one entry per new level (odd, even, odd, …, starting above the base's highest digit): "gw,bw,thr" (patgen
// weights and threshold) or "s" (strict). Lengths 2…8 (letters and dots) are tried in increasing order.
// --holdout p: p % of the words (seeded) are left out of training and reported separately (generalisation).
import { readFileSync, writeFileSync } from 'node:fs';
import { parsePatternFile, Liang } from './liang.mjs';
import { readPoints } from './compare.mjs';
import { rng } from './sample.mjs';

const MIN_LEN = 2;
const MAX_LEN = 8;
// strict levels go on to whole words (with both dots): a slot no 8-letter window can tell apart
const MAX_LEN_STRICT = 28;

/** One training word: s = ['.', letters…, '.'], tgt[slot] (slot j = between s[j-1] and s[j]; letters before = j - 1):
 *  1 break, 0 no break, -1 unknown. */
function prepare(word, pts) {
  const s = ['.', ...word.toLowerCase(), '.'];
  const n = s.length - 2;
  const tgt = new Int8Array(s.length + 1).fill(-1);
  const set = new Set(pts);
  for (let k = 2; k <= n - 2; k++) tgt[k + 1] = set.has(k) ? 1 : 0;
  return { word, s, n, tgt, v: new Uint8Array(s.length + 1) };
}

/** The base patterns' values of a word (as Liang; exceptions are dropped: the levels replace them). */
function baseValues(w, trie, maxLen) {
  const { s, v } = w;
  v.fill(0);
  for (let i = 0; i < s.length; i++) {
    let key = '';
    for (let j = i; j < Math.min(s.length, i + maxLen); j++) {
      key += s[j];
      const p = trie.get(key);
      if (p) for (let q = 0; q < p.length; q++) if (p[q] > v[i + q]) v[i + q] = p[q];
    }
  }
}

const ok = (w, j) => w.tgt[j] < 0 || (w.v[j] & 1) === w.tgt[j];

function errors(words) {
  let e = 0;
  for (const w of words) for (let j = 0; j < w.v.length; j++) if (!ok(w, j)) e++;
  return e;
}

/** One level: odd = add breaks where Word has one, even = remove the extra ones. */
function level(words, L, spec, patterns) {
  const odd = (L & 1) === 1;
  const strict = spec === 's';
  const [gw, bw, thr] = strict ? [1, 0, 1] : spec;
  let added = 0;
  for (let len = MIN_LEN; len <= (strict ? MAX_LEN_STRICT : MAX_LEN); len++) {
    // candidates: every window of this length around a wrong slot (offset = slot - start, 0 … len)
    const cand = new Map();
    for (const w of words) {
      for (let j = 1; j < w.v.length - 1; j++) {
        if (w.tgt[j] < 0 || ok(w, j) || (w.tgt[j] === 1) !== odd) continue;
        for (let a = Math.max(0, j - len); a <= j && a + len <= w.s.length; a++) {
          const key = `${w.s.slice(a, a + len).join('')}|${j - a}`;
          if (!cand.has(key)) cand.set(key, { good: 0, bad: 0 });
        }
      }
    }
    if (cand.size === 0) continue;
    // counts over every word
    for (const w of words) {
      for (let a = 0; a + len <= w.s.length; a++) {
        const str = w.s.slice(a, a + len).join('');
        for (let off = 0; off <= len; off++) {
          const c = cand.get(`${str}|${off}`);
          if (!c) continue;
          const j = a + off;
          if (w.tgt[j] < 0) continue;
          const want = w.tgt[j] === 1;
          const isBreak = (w.v[j] & 1) === 1;
          if (want !== isBreak && want === odd) c.good++;
          else if (want === isBreak && want !== odd) c.bad++;
        }
      }
    }
    const chosen = new Map(); // letters -> offsets
    for (const [key, c] of cand) {
      const pass = strict ? c.bad === 0 && c.good > 0 : c.good * gw - c.bad * bw >= thr && c.good > 0;
      if (!pass) continue;
      const [str, off] = key.split('|');
      if (!chosen.has(str)) chosen.set(str, []);
      chosen.get(str).push(+off);
    }
    if (chosen.size === 0) continue;
    // apply
    for (const w of words) {
      for (let a = 0; a + len <= w.s.length; a++) {
        const offs = chosen.get(w.s.slice(a, a + len).join(''));
        if (offs) for (const off of offs) if (w.v[a + off] < L) w.v[a + off] = L;
      }
    }
    for (const [str, offs] of chosen) {
      if (!patterns.has(str)) patterns.set(str, new Array([...str].length + 1).fill(0));
      for (const off of offs) patterns.get(str)[off] = Math.max(patterns.get(str)[off], L);
      added += offs.length;
    }
  }
  return added;
}

/** Liang text of letters + values ("a1b", ".ab2c") */
function patText(str, vals) {
  const cs = [...str];
  let out = vals[0] ? String(vals[0]) : '';
  cs.forEach((ch, i) => { out += ch; if (vals[i + 1]) out += String(vals[i + 1]); });
  return out;
}

export function train({ base, data, levels, holdout = 0, seed = 1 }) {
  const all = [...data.entries()].map(([w, p]) => prepare(w, p));
  const next = rng(seed);
  const test = [];
  const words = [];
  for (const w of all) (next() * 100 < holdout ? test : words).push(w);
  const b = new Liang({ patterns: base.patterns });
  const baseMax = Math.max(0, ...[...b.trie.values()].flat());
  for (const w of [...words, ...test]) baseValues(w, b.trie, b.maxLen);
  const report = [`base: ${errors(words)} wrong slots in ${words.length} training words`];
  const patterns = new Map();
  let L = baseMax + 1;
  if (L % 2 === 0) L++; // the first new level adds breaks
  for (const spec of levels) {
    if (L > 9) throw new Error('more than 9 levels');
    const n = level(words, L, spec, patterns);
    report.push(`level ${L} (${spec === 's' ? 'strict' : spec.join(',')}): ${n} values, ${errors(words)} wrong slots left`);
    L++;
  }
  // merged pattern set: the base's patterns with the new values (per-slot maximum)
  const merged = new Map();
  for (const [str, vals] of b.trie) merged.set(str, [...vals]);
  for (const [str, vals] of patterns) {
    const m = merged.get(str) ?? new Array(vals.length).fill(0);
    merged.set(str, vals.map((x, i) => Math.max(x, m[i] ?? 0)));
  }
  return { merged, words, test, report, added: patterns.size };
}

/** Words equal to Word (every known slot) under a pattern set. */
export function score(list, liang) {
  let eq = 0;
  for (const w of list) {
    const pts = new Set(liang.points(w.word));
    let same = true;
    for (let k = 2; k <= w.n - 2; k++) if (w.tgt[k + 1] >= 0 && (pts.has(k) ? 1 : 0) !== w.tgt[k + 1]) { same = false; break; }
    if (same) eq++;
  }
  return eq;
}

if (process.argv[1]?.endsWith('train.mjs')) {
  const argv = process.argv.slice(2);
  const [basePath, outPath, pointFiles] = argv;
  const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const base = parsePatternFile(readFileSync(basePath, 'utf8'));
  const data = new Map();
  for (const f of pointFiles.split(',')) for (const [w, p] of readPoints(f)) data.set(w, p);
  const levels = opt('--levels', '1,2,4;1,2,4;s;s').split(';').map((x) => (x === 's' ? 's' : x.split(',').map(Number)));
  const t0 = Date.now();
  const r = train({ base, data, levels, holdout: +opt('--holdout', '0'), seed: +opt('--seed', '1') });
  for (const l of r.report) console.log(l);
  const pats = [...r.merged].map(([s, v]) => patText(s, v)).sort();
  const liang = new Liang({ patterns: pats });
  const pct = (a, n) => `${a}/${n} (${(100 * a / Math.max(1, n)).toFixed(2)} %)`;
  const baseL = new Liang({ patterns: base.patterns });
  console.log(`training: base ${pct(score(r.words, baseL), r.words.length)} → ${pct(score(r.words, liang), r.words.length)}`);
  if (r.test.length) console.log(`held out: base ${pct(score(r.test, baseL), r.test.length)} → ${pct(score(r.test, liang), r.test.length)}`);
  if (argv.includes('--dump')) {
    const fmt = (w, ps) => { let s = ''; [...w].forEach((ch, i) => { if (ps.includes(i)) s += '-'; s += ch; }); return s; };
    for (const w of r.test) {
      const pts = liang.points(w.word).filter((k) => k >= 2 && k <= w.n - 2);
      const want = []; for (let k = 2; k <= w.n - 2; k++) if (w.tgt[k + 1] === 1) want.push(k);
      if (pts.join() !== want.join()) console.log(`  Word ${fmt(w.word, want)}  ours ${fmt(w.word, pts)}`);
    }
  }
  console.log(`${pats.length} patterns (${r.added} new or changed letter strings), ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const header = argv.includes('--header') ? readFileSync(opt('--header'), 'utf8') : '';
  const id = opt('--id', base.id);
  const right = opt('--right', String(base.right));
  // 12 patterns a line
  const body = [];
  for (let i = 0; i < pats.length; i += 12) body.push(pats.slice(i, i + 12).join(' '));
  writeFileSync(outPath, `${header}id ${id}\nleft ${base.left}\nright ${right}\n[patterns]\n${body.join('\n')}\n[exceptions]\n`);
}
