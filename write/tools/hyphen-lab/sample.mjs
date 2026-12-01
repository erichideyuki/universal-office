// Hyphenation lab: the word sample of a language for measure.mjs — the words of the earlier measurements (hyphword:
// 150 per language; hyphword1k: 1,000 English), then a seeded random sample of the dictionary's forms (words.mjs).
//
//   node write/tools/hyphen-lab/sample.mjs <pt-BR|en-US|es> <count> <seed> <out.txt> [--exclude a.txt,b.txt]
import { readFileSync, writeFileSync } from 'node:fs';
import { forms, readDict } from './words.mjs';

/** mulberry32 (the hyphword generators' generator) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** hyphword.mjs's and hyphword1k.mjs's words (the same draws) */
export function earlierWords(id) {
  const stems = [];
  {
    const out = new Set();
    for (const line of readDict(id).dic.split('\n').slice(1)) {
      const w = line.split('/')[0].trim();
      if (w.length >= 11 && w.length <= 16 && /^\p{Ll}+$/u.test(w)) out.add(w);
    }
    stems.push(...[...out].sort());
  }
  const key = { 'pt-BR': 'p', 'en-US': 'e', es: 'e' }[id];
  // hyphword: ids pt/en/es → seeds 7 + 'p' / 'e' / 'e'
  const next = rng(7 + key.charCodeAt(0));
  const old = new Set();
  while (old.size < 150 && old.size < stems.length) old.add(stems[Math.floor(next() * stems.length)]);
  const out = [...old];
  if (id === 'en-US') {
    const n2 = rng(20261113);
    const pick = new Set();
    while (pick.size < 1000) { const w = stems[Math.floor(n2() * stems.length)]; if (!old.has(w)) pick.add(w); }
    out.push(...pick);
  }
  return out;
}

if (process.argv[1]?.endsWith('sample.mjs')) {
  const [id, count, seed, out] = process.argv.slice(2);
  const ex = new Set();
  const xi = process.argv.indexOf('--exclude');
  if (xi > 0) for (const f of process.argv[xi + 1].split(',')) for (const w of readFileSync(f, 'utf8').split('\n')) if (w) ex.add(w.split('\t')[0]);
  const list = new Set(earlierWords(id).filter((w) => !ex.has(w)));
  const all = forms(id);
  const next = rng(+seed);
  const target = list.size + +count;
  while (list.size < target && list.size < all.length) { const w = all[Math.floor(next() * all.length)]; if (!ex.has(w)) list.add(w); }
  writeFileSync(out, `${[...list].join('\n')}\n`);
  console.log(`${id}: ${list.size} words`);
}
