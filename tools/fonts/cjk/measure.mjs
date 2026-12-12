// Measures the generated CJK slices (record core/docs/modules/uo-fonts.md, "CJK slices (2026-12)"): per family and
// weight the number of slices and the total bytes as TTF, gzip (level 6, what a server compresses on the fly) and brotli
// (quality 11, a precompressed static file); and, for the business texts of samples/ (~1,000 characters each), which
// slices a document touches and what it downloads, against the whole static instance.
//
//   node tools/fonts/cjk/measure.mjs [--out <dir>] [--cache <dir>]
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const out = resolve(arg('--out', join(here, 'out')));
const cache = resolve(arg('--cache', process.env.UO_CJK_CACHE || join(tmpdir(), 'uo-cjk')));
const manifest = JSON.parse(readFileSync(join(out, 'cjk-slices.json'), 'utf8'));

const sizes = new Map();
function size(file) {
  let s = sizes.get(file);
  if (!s) {
    const b = readFileSync(file);
    s = {
      ttf: b.length,
      gz: gzipSync(b, { level: 6 }).length,
      br: brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length,
    };
    sizes.set(file, s);
  }
  return s;
}
const add = (a, b) => ({ ttf: a.ttf + b.ttf, gz: a.gz + b.gz, br: a.br + b.br });
const zero = { ttf: 0, gz: 0, br: 0 };
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
const fmt = (s, unit = mb) => `${unit(s.ttf)} TTF, ${unit(s.gz)} gzip, ${unit(s.br)} brotli`;

console.log('## Per family and weight');
for (const f of manifest.families) {
  for (const w of f.weights) {
    const total = w.files.reduce((t, s) => add(t, size(join(out, s.file))), zero);
    const extra = w.files.filter((s) => s.id.startsWith('x')).length;
    console.log(`${f.family} ${w.weight}: ${w.files.length} slices (${extra} extra), ${fmt(total)}`);
  }
}

/** code point -> slice id, the last slice wins (manifest.mjs) */
function owners(f) {
  const m = new Map();
  for (const s of f.slices) {
    for (const item of s.ranges.split(' ')) {
      const [a, b] = item.split('-').map((x) => parseInt(x, 16));
      for (let cp = a; cp <= (b ?? a); cp++) m.set(cp, s.id);
    }
  }
  return m;
}

const SAMPLES = [['ja', ['notosansjp', 'notoserifjp']], ['zh-Hans', ['notosanssc', 'notoserifsc']], ['zh-Hant', ['notosanstc', 'notoseriftc']], ['ko', ['notosanskr', 'notoserifkr']]];
console.log('\n## Business texts (samples/), weight 400');
for (const [lang, files] of SAMPLES) {
  const text = readFileSync(join(here, 'samples', `${lang}.txt`), 'utf8');
  const chars = [...text].filter((c) => !/\s/.test(c));
  for (const file of files) {
    const f = manifest.families.find((x) => x.file === file);
    const own = owners(f);
    const w = f.weights.find((x) => x.weight === 400);
    for (const [label, pick] of [['all characters', () => true], ['East Asian only (no Latin, digits, ASCII punctuation)', (cp) => cp >= 0x2e80]]) {
      const cps = new Set(chars.map((c) => c.codePointAt(0)).filter(pick));
      const ids = new Set();
      let missing = 0;
      for (const cp of cps) {
        const id = own.get(cp);
        if (id) ids.add(id);
        else missing++;
      }
      const got = [...ids].reduce((t, id) => add(t, size(join(out, w.files.find((s) => s.id === id).file))), zero);
      console.log(`${lang} ${f.family}, ${label}: ${chars.filter((c) => pick(c.codePointAt(0))).length} chars, ${cps.size} distinct, ${ids.size} slices, ${fmt(got, kb)}${missing ? `, ${missing} not in the font` : ''}`);
    }
    const inst = join(cache, 'instances', `${f.source.url.split('/').pop().replace(/%5Bwght%5D\.ttf$/, '')}-400.ttf`);
    if (existsSync(inst)) console.log(`  whole static instance: ${fmt(size(inst))}`);
  }
}
