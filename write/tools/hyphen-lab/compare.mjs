// Hyphenation lab: Word's points (measure.mjs <lang>.points.tsv) against a pattern file's.
//
//   node write/tools/hyphen-lab/compare.mjs <points.tsv> <patterns.txt> [--list 30]
//
// Per word: equal when the points in 2 … n - 2 are the same (n - 2 is Word's mode-14 point). Also the points: Word,
// ours, common; and the words equal in the mode-15 window (2 … n - 3) only.
import { readFileSync } from 'node:fs';
import { loadLiang, inside } from './liang.mjs';

export function readPoints(file) {
  const out = new Map();
  for (const l of readFileSync(file, 'utf8').split('\n')) {
    if (!l) continue;
    const [w, p] = l.split('\t');
    if (p === '?') continue;
    out.set(w, p ? p.split(',').map(Number) : []);
  }
  return out;
}

export function compare(word, h) {
  let eq = 0, eq15 = 0, pw = 0, po = 0, pc = 0;
  const bad = [];
  for (const [w, wp] of word) {
    const n = [...w].length;
    const op = inside(h.points(w), n, 2);
    const a = new Set(wp);
    pw += wp.length; po += op.length; pc += op.filter((k) => a.has(k)).length;
    const same = op.length === wp.length && op.every((k) => a.has(k));
    if (same) eq++; else bad.push([w, wp, op]);
    const f = (ps) => ps.filter((k) => n - k >= 3).join(',');
    if (f(op) === f(wp)) eq15++;
  }
  return { n: word.size, eq, eq15, pw, po, pc, bad };
}

const fmt = (w, ps) => { const c = [...w]; let s = ''; c.forEach((ch, i) => { if (ps.includes(i)) s += '-'; s += ch; }); return s; };

if (process.argv[1]?.endsWith('compare.mjs')) {
  const [pf, pat] = process.argv.slice(2);
  const list = process.argv.includes('--list') ? +process.argv[process.argv.indexOf('--list') + 1] : 20;
  const r = compare(readPoints(pf), loadLiang(pat));
  const pct = (x) => (100 * x / r.n).toFixed(2);
  console.log(`${r.n} words: equal ${r.eq} (${pct(r.eq)} %), mode-15 window ${r.eq15} (${pct(r.eq15)} %); points Word ${r.pw}, ours ${r.po}, common ${r.pc}`);
  for (const [w, wp, op] of r.bad.slice(0, list)) console.log(`  Word ${fmt(w, wp)}  ours ${fmt(w, op)}`);
}
