// Generates the bidi tables of uo-text (`src/bidi/tables.rs`) from the Unicode 17.0.0 Character Database files kept in
// `data/unicode-17.0/` (sha256-pinned below; Unicode License v3, `core/licenses/texts/unicode`). V8 exposes no
// Bidi_Class, so unlike the other uo-text tables these come from the UCD files and V8 is the cross-check: its
// `\p{Bidi_Control}` must be exactly the explicit formatting characters plus LRM/RLM/ALM, its `\p{Bidi_Mirrored}` must
// hold every mirrored character and every paired bracket, and the canonical equivalents of the brackets (BD16) come
// from `normalize('NFD')`. The output depends only on the three files (any Node whose V8 is on Unicode 17.0 runs it).
//   node crates/uo-text/js/gen-bidi.mjs            writes src/bidi/tables.rs
//   node crates/uo-text/js/gen-bidi.mjs --check    exits 1 when the committed file differs
// Tables:
//   ASCII          Bidi_Class of U+0000..U+007F
//   CLASS_RUNS     Bidi_Class as runs (first, last | class << 24) of every code point whose class is not L
//   BRACKETS       Bidi_Paired_Bracket and Bidi_Paired_Bracket_Type: (cp, paired | type << 24), type 1 open, 2 close
//   BRACKET_CANON  the brackets whose NFD is another single code point: (cp, canonical), BD16's equivalence
//   MIRRORS        Bidi_Mirroring_Glyph: (cp, mirror)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const check = process.argv.includes('--check');
const here = (p) => new URL(p, import.meta.url);

const VERSION = '17.0.0';
const PINNED = {
  'DerivedBidiClass.txt': '4867b4b7f0731ed1bfcd34cc6251211ff1542541fce0734b6fbda139ee80b3a4',
  'BidiBrackets.txt': 'dadbaf38a0d0246e5b805bf8725cb81b7c621f93d030595635f5ba2c2f179428',
  'BidiMirroring.txt': 'a2f16fb873ab4fcdf3221cb1a8a85a134ddd6ed03603181823ff5206af3741ce',
};
// the order of `BidiClass` in src/bidi/mod.rs
const CLASSES = ['L', 'R', 'AL', 'EN', 'ES', 'ET', 'AN', 'CS', 'NSM', 'BN', 'B', 'S', 'WS', 'ON', 'LRE', 'LRO', 'RLE', 'RLO', 'PDF', 'LRI', 'RLI', 'FSI', 'PDI'];
const LONG = {
  Left_To_Right: 'L', Right_To_Left: 'R', Arabic_Letter: 'AL', European_Number: 'EN', European_Separator: 'ES',
  European_Terminator: 'ET', Arabic_Number: 'AN', Common_Separator: 'CS', Nonspacing_Mark: 'NSM', Boundary_Neutral: 'BN',
  Paragraph_Separator: 'B', Segment_Separator: 'S', White_Space: 'WS', Other_Neutral: 'ON',
};
const MAX = 0x10ffff;
const hex = (n) => `0x${n.toString(16).toUpperCase()}`;
const fail = (why) => { throw new Error(why); };

const text = {};
for (const [name, pin] of Object.entries(PINNED)) {
  const bytes = readFileSync(here(`../data/unicode-17.0/${name}`));
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== pin) fail(`${name}: sha256 ${digest}, pinned ${pin}`);
  text[name] = bytes.toString('utf8');
  const first = text[name].split('\n', 1)[0];
  if (!first.includes(`-${VERSION}.txt`)) fail(`${name} is not the ${VERSION} file: ${first}`);
}
/** `XXXX` or `XXXX..YYYY` → [first, last] */
const range = (field) => {
  const [a, b] = field.trim().split('..');
  return [parseInt(a, 16), parseInt(b ?? a, 16)];
};
/** the data lines of a UCD file: fields split on `;`, comment dropped */
const dataLines = (name) => text[name].split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean).map((l) => l.split(';').map((f) => f.trim()));

// ---------------------------------------------------------------- Bidi_Class
// the @missing lines give the defaults (applied in file order, later ones more specific), then every listed range
const cls = new Uint8Array(MAX + 1);
for (const l of text['DerivedBidiClass.txt'].split('\n')) {
  const m = /^#\s*@missing:\s*([0-9A-F.]+)\s*;\s*(\w+)/.exec(l);
  if (!m) continue;
  const short = LONG[m[2]] ?? fail(`unknown @missing value ${m[2]}`);
  const [a, b] = range(m[1]);
  cls.fill(CLASSES.indexOf(short), a, b + 1);
}
for (const [r, v] of dataLines('DerivedBidiClass.txt')) {
  const k = CLASSES.indexOf(v);
  if (k < 0) fail(`unknown class ${v}`);
  const [a, b] = range(r);
  cls.fill(k, a, b + 1);
}
const C = Object.fromEntries(CLASSES.map((c, i) => [c, i]));

// ---------------------------------------------------------------- brackets and mirroring
const brackets = dataLines('BidiBrackets.txt').map(([cp, pair, type]) => {
  if (type !== 'o' && type !== 'c') fail(`bracket type ${type}`);
  return [parseInt(cp, 16), parseInt(pair, 16), type === 'o' ? 1 : 2];
}).sort((x, y) => x[0] - y[0]);
const mirrors = dataLines('BidiMirroring.txt').map(([cp, m]) => [parseInt(cp, 16), parseInt(m, 16)]).sort((x, y) => x[0] - y[0]);
const canon = [];
for (const [cp] of brackets) {
  const d = [...String.fromCodePoint(cp).normalize('NFD')].map((c) => c.codePointAt(0));
  if (d.length === 1 && d[0] !== cp) canon.push([cp, d[0]]);
}
// BD16: a pair matches through canonical equivalence; every canonical target must be a bracket itself
for (const [, c] of canon) if (!brackets.some(([b]) => b === c)) fail(`canonical ${hex(c)} is not a bracket`);

// ---------------------------------------------------------------- V8 cross-checks
if (process.versions.unicode !== '17.0') fail(`the V8 cross-check needs a Node on Unicode 17.0, this one is ${process.versions.unicode}`);
const CONTROL = /^\p{Bidi_Control}$/u;
const MIRRORED = /^\p{Bidi_Mirrored}$/u;
const explicit = new Set([C.LRE, C.LRO, C.RLE, C.RLO, C.PDF, C.LRI, C.RLI, C.FSI, C.PDI]);
const marks = new Map([[0x200e, C.L], [0x200f, C.R], [0x61c, C.AL]]);
const mirroredSet = new Set([...mirrors.map(([c]) => c), ...brackets.map(([c]) => c)]);
let checked = 0;
for (let cp = 0; cp <= MAX; cp++) {
  if (cp >= 0xd800 && cp <= 0xdfff) continue;
  const s = String.fromCodePoint(cp);
  const isControl = explicit.has(cls[cp]) || marks.get(cp) === cls[cp];
  if (CONTROL.test(s) !== isControl) fail(`${hex(cp)}: \\p{Bidi_Control} ${CONTROL.test(s)}, class ${CLASSES[cls[cp]]}`);
  if (mirroredSet.has(cp) && !MIRRORED.test(s)) fail(`${hex(cp)} mirrors or pairs but is not \\p{Bidi_Mirrored}`);
  if (mirroredSet.has(cp) && cls[cp] !== C.ON) fail(`${hex(cp)} mirrors or pairs but its class is ${CLASSES[cls[cp]]}`);
  checked++;
}
for (const [cp, pair, type] of brackets) {
  const back = brackets.find(([c]) => c === pair);
  if (!back || back[1] !== cp || back[2] === type) fail(`bracket ${hex(cp)} does not pair back`);
}

// ---------------------------------------------------------------- output
const runs = [];
for (let cp = 0; cp <= MAX; cp++) {
  const v = cls[cp];
  if (v === C.L) continue;
  const last = runs[runs.length - 1];
  if (last && last.end + 1 === cp && last.v === v) last.end = cp;
  else runs.push({ start: cp, end: cp, v });
}
function arrayText(name, type, items, fmt, perLine, doc) {
  const body = [];
  for (let i = 0; i < items.length; i += perLine) body.push('    ' + items.slice(i, i + perLine).map(fmt).join(', ') + ',');
  return `/// ${doc}\npub static ${name}: [${type}; ${items.length}] = [\n${body.join('\n')}\n];\n`;
}
const out =
  `// @generated by js/gen-bidi.mjs from the Unicode ${VERSION} Character Database (DerivedBidiClass.txt, BidiBrackets.txt,\n` +
  '// BidiMirroring.txt in data/unicode-17.0, sha256-pinned; cross-checked with V8). Do not edit: rerun the generator.\n\n' +
  `/// The Unicode version of the bidi tables.\npub const UNICODE_VERSION: &str = "${VERSION}";\n\n` +
  arrayText('ASCII', 'u8', [...cls.subarray(0, 128)], (v) => String(v), 16, 'Bidi_Class of U+0000..U+007F (the order of `BidiClass`).') +
  '\n' +
  arrayText('CLASS_RUNS', '(u32, u32)', runs, (r) => `(${hex(r.start)}, ${hex(r.end | (r.v << 24))})`, 4,
    `Bidi_Class as runs (first, last | class << 24) of every code point whose class is not L, sorted. Classes: ${CLASSES.map((k, i) => `${i} ${k}`).join(', ')}.`) +
  '\n' +
  arrayText('BRACKETS', '(u32, u32)', brackets, ([c, p, t]) => `(${hex(c)}, ${hex(p | (t << 24))})`, 4,
    'Bidi_Paired_Bracket and Bidi_Paired_Bracket_Type: (cp, paired | type << 24), type 1 open, 2 close; sorted.') +
  '\n' +
  arrayText('BRACKET_CANON', '(u32, u32)', canon, ([c, d]) => `(${hex(c)}, ${hex(d)})`, 4,
    'The paired brackets whose canonical decomposition is another single code point: (cp, canonical); BD16 pairs them as that code point.') +
  '\n' +
  arrayText('MIRRORS', '(u32, u32)', mirrors, ([c, m]) => `(${hex(c)}, ${hex(m)})`, 4, 'Bidi_Mirroring_Glyph: (cp, mirror), sorted.');

const path = '../src/bidi/tables.rs';
let differs = false;
if (check) {
  let have = '';
  try { have = readFileSync(here(path), 'utf8'); } catch { have = ''; }
  if (have !== out) { console.error(`${path} differs from what the generator produces`); differs = true; }
} else writeFileSync(here(path), out);
console.log(`${check ? 'checked' : 'wrote'} bidi tables: Unicode ${VERSION}; ${runs.length} class runs, ${brackets.length} brackets (${canon.length} canonical), ${mirrors.length} mirrors; V8 cross-check over ${checked} code points (Unicode ${process.versions.unicode})`);
process.exit(differs ? 1 : 0);
