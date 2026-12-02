// Liang pattern generation (patgen's method) from break points measured in Microsoft Word (W14; record
// core/docs/modules/uo-docx-layout.md "Hyphenation equal to Word (as built)"). Used by gen_word_patterns.mjs.
//
// The input is a list of words with Word's points; a point k (letters before the hyphen) is known for 2 <= k <= n - 2
// (Word's minimums: 2 before — 1 in German, W14b; 3 after in compatibility mode 15, 2 in modes <= 14), the others are
// "don't care". Levels
// 1, 2, … alternate: an odd level adds breaks where Word has one and the patterns do not, an even level removes the
// extra ones. Per level and pattern length (letters and the word-boundary dots), the candidates are the windows around
// the slots the patterns get wrong; a candidate is kept when good * gw - bad * bw >= threshold, where good counts the
// wrong slots it fixes and bad the right slots it would break, over every word. The last two levels are STRICT (bad = 0,
// lengths up to the whole word with both dots): after them every word of the input is equal to Word.
//
// Liang's rules as uo_fonts::hyphen::Hyphenator applies them: `.` anchors, the highest value of the patterns that
// cover a slot wins, odd = break.

export const MIN_LEN = 2;
export const MAX_LEN = 8;
export const MAX_LEN_STRICT = 28;
/** The levels gen_word_patterns.mjs uses: [good weight, bad weight, threshold] or 's' (strict). */
export const LEVELS = [[1, 3, 10], [1, 3, 10], [1, 2, 4], [1, 2, 4], [1, 1, 2], [1, 1, 2], 's', 's'];

/** A word with Word's points: s = ['.', letters…, '.'], tgt[slot] (slot j lies between s[j-1] and s[j], j - 1 letters
 *  before it): 1 break, 0 none, -1 unknown; v the current pattern values. */
export function prepare(word, pts, minLeft = 2) {
  const s = ['.', ...word.toLowerCase(), '.'];
  const n = s.length - 2;
  const tgt = new Int8Array(s.length + 1).fill(-1);
  const set = new Set(pts);
  for (let k = minLeft; k <= n - 2; k++) tgt[k + 1] = set.has(k) ? 1 : 0;
  return { word, s, n, tgt, v: new Uint8Array(s.length + 1) };
}

const ok = (w, j) => w.tgt[j] < 0 || (w.v[j] & 1) === w.tgt[j];

export function wrongSlots(words) {
  let e = 0;
  for (const w of words) for (let j = 0; j < w.v.length; j++) if (!ok(w, j)) e++;
  return e;
}

function level(words, L, spec, patterns) {
  const odd = (L & 1) === 1;
  const strict = spec === 's';
  const [gw, bw, thr] = strict ? [1, 0, 1] : spec;
  let added = 0;
  for (let len = MIN_LEN; len <= (strict ? MAX_LEN_STRICT : MAX_LEN); len++) {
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
    const chosen = new Map();
    for (const [key, c] of cand) {
      const pass = strict ? c.bad === 0 && c.good > 0 : c.good > 0 && c.good * gw - c.bad * bw >= thr;
      if (!pass) continue;
      const bar = key.lastIndexOf('|');
      const str = key.slice(0, bar);
      if (!chosen.has(str)) chosen.set(str, []);
      chosen.get(str).push(+key.slice(bar + 1));
    }
    if (chosen.size === 0) continue;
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

/** Liang text of a letter string and its values ("a1b", ".ab2c"). */
export function patText(str, vals) {
  let out = vals[0] ? String(vals[0]) : '';
  [...str].forEach((ch, i) => { out += ch; if (vals[i + 1]) out += String(vals[i + 1]); });
  return out;
}

/** Trains the levels over `entries` ([word, points][]); returns the sorted pattern texts and a report. `minLeft`: the
 *  first known point (2; 1 for German, whose Word hyphenator has points after one letter, W14b). */
export function generate(entries, levels = LEVELS, minLeft = 2) {
  const words = entries.map(([w, p]) => prepare(w, p, minLeft));
  const report = [`${words.length} words, ${wrongSlots(words)} known slots wrong without patterns`];
  const patterns = new Map();
  let L = 1;
  for (const spec of levels) {
    if (L > 9) throw new Error('more than 9 levels');
    const n = level(words, L, spec, patterns);
    report.push(`level ${L} (${spec === 's' ? 'strict' : spec.join(',')}): ${n} values, ${wrongSlots(words)} wrong slots left`);
    L++;
  }
  const left = wrongSlots(words);
  return { patterns: [...patterns].map(([s, v]) => patText(s, v)).sort(), report, left };
}

/** Liang's points of a word (no minimums) over pattern texts — the uo_fonts::hyphen::Hyphenator rules. */
export class Liang {
  constructor(patterns) {
    this.trie = new Map();
    this.maxLen = 0;
    for (const t of patterns) {
      let letters = '';
      const vals = [0];
      for (const ch of t) {
        if (ch >= '0' && ch <= '9') vals[vals.length - 1] = +ch;
        else { letters += ch; vals.push(0); }
      }
      this.trie.set(letters, vals);
      this.maxLen = Math.max(this.maxLen, [...letters].length);
    }
  }

  points(word) {
    const s = ['.', ...word.toLowerCase(), '.'];
    const n = s.length - 2;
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

/** "hy-phen-a-tion" ↔ ["hyphenation", [2, 6, 7]] */
export const parseHyphenated = (line) => {
  const pts = [];
  let n = 0;
  for (const ch of line) { if (ch === '-') pts.push(n); else n++; }
  return [line.replace(/-/g, ''), pts];
};
export const hyphenated = (w, pts) => [...w].map((c, i) => (pts.includes(i) ? '-' : '') + c).join('');
