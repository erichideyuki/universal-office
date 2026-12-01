// Liang's algorithm over a uo-fonts pattern file (core/crates/uo-fonts/data/hyphen/<id>.txt), the same rules as
// uo_fonts::hyphen::Hyphenator (exceptions first, lower case, `.` word boundaries, odd = break) — for the lab only.
import { readFileSync } from 'node:fs';

export function parsePatternFile(text) {
  const lines = text.split('\n');
  const head = {};
  let sec = null;
  const pats = [];
  const exc = [];
  for (const raw of lines) {
    const l = raw.replace(/\r$/, '');
    if (l === '[patterns]') { sec = 'p'; continue; }
    if (l === '[exceptions]') { sec = 'e'; continue; }
    if (!sec) {
      if (l.startsWith('#')) continue;
      const m = l.match(/^(\w+) (.*)$/);
      if (m) head[m[1]] = m[2].trim();
      continue;
    }
    for (const t of l.split(/\s+/)) if (t) (sec === 'p' ? pats : exc).push(t);
  }
  return { id: head.id, left: +head.left, right: +head.right, patterns: pats, exceptions: exc };
}

export class Liang {
  constructor({ patterns = [], exceptions = [] }) {
    this.trie = new Map();
    this.maxLen = 0;
    for (const t of patterns) this.addPattern(t);
    this.exc = new Map();
    for (const e of exceptions) this.addException(e);
  }

  addPattern(t) {
    let letters = '';
    const vals = [0];
    for (const ch of t) {
      if (ch >= '0' && ch <= '9') vals[vals.length - 1] = +ch;
      else { letters += ch; vals.push(0); }
    }
    this.trie.set(letters, vals);
    this.maxLen = Math.max(this.maxLen, [...letters].length);
  }

  addException(e) {
    const pts = [];
    let n = 0;
    for (const ch of e) { if (ch === '-') pts.push(n); else n++; }
    this.exc.set(e.replace(/-/g, '').toLowerCase(), pts);
  }

  /** points without minimums (letters before each hyphen) */
  points(word) {
    const low = word.toLowerCase();
    const n = [...low].length;
    const e = this.exc.get(low);
    if (e) return e.filter((k) => k > 0 && k < n);
    const s = ['.', ...low, '.'];
    const v = new Array(s.length + 1).fill(0);
    for (let i = 0; i < s.length; i++) {
      let key = '';
      for (let j = i; j < Math.min(s.length, i + this.maxLen); j++) {
        key += s[j];
        const p = this.trie.get(key);
        if (p) for (let q = 0; q < p.length; q++) if (p[q] > v[i + q]) v[i + q] = p[q];
      }
    }
    const out = [];
    for (let k = 1; k < n; k++) if (v[k + 1] & 1) out.push(k);
    return out;
  }
}

export function loadLiang(file) {
  return new Liang(parsePatternFile(readFileSync(file, 'utf8')));
}

/** points kept by Word's minimums: 2 before; 3 after (mode 15) or 2 (mode <= 14) */
export const inside = (pts, n, right = 2) => pts.filter((k) => k >= 2 && n - k >= right);
