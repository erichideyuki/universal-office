// Hyphenation lab: the versioned Word captures (core/tools/hyphen/word-points/<id>.txt.gz, the input of
// core/tools/hyphen/gen_word_patterns.mjs) from measure.mjs's <lang>.points.tsv files. Only words of PUBLIC word lists are
// kept — the forms of the repository's three Hunspell dictionaries (any of them: "software" is measured in Spanish too)
// and the Moby list given with --moby: a word measured from the local real-document corpus that no public list has (a
// name, a private term) never reaches git.
//
//   node write/tools/hyphen-lab/captures.mjs <id: en-us|pt|es> <points.tsv>[,<points.tsv>…] [--moby <words.txt>]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { forms } from './words.mjs';
import { readPoints } from './compare.mjs';

const [id, files] = process.argv.slice(2);
const pub = new Set([...forms('pt-BR'), ...forms('en-US'), ...forms('es')]);
const mi = process.argv.indexOf('--moby');
if (mi > 0) for (const w of readFileSync(process.argv[mi + 1], 'utf8').split('\n')) if (w) pub.add(w.trim());
const all = new Map();
let dropped = 0;
for (const f of files.split(',')) {
  for (const [w, p] of readPoints(f)) {
    if (!pub.has(w)) { dropped++; continue; }
    all.set(w, p);
  }
}
const lines = [...all].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([w, p]) => [...w].map((c, i) => (p.includes(i) ? '-' : '') + c).join(''));
const dir = new URL('../../../core/tools/hyphen/word-points/', import.meta.url);
mkdirSync(dir, { recursive: true });
const gz = gzipSync(Buffer.from(`${lines.join('\n')}\n`), { level: 9 });
writeFileSync(new URL(`${id}.txt.gz`, dir), gz);
console.log(`${id}: ${lines.length} words (${dropped} not in a public list left out), ${gz.length} bytes gzip`);
