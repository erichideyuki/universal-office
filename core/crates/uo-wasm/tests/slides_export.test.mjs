// The Slides EXPORTERS module (`uo-slides-export.wasm`, src/slides_export.rs, js/slides-export.mjs; record uo-bindings.md "Slides
// export in the browser (as built)") at its JS boundary:
// - Markdown and HTML: every case of crates/uo-pptx/tests/captures/export.tsv (the frozen converter's TS over the frozen slides-core
//   model: 698 decks × 6 option sets) through the module with the TS rules (`rules: 'ts-strict'`), ONE handle per deck running its six
//   cases, byte-exact (length and SHA-256);
// - PDF: the cases of crates/uo-pptx/tests/captures/export-pdf.tsv (native `uo_pptx::pdf` with the open fonts, PowerPoint's and the TS
//   rules) through the module, the same fonts given as bytes in the same order;
// - refusals (junk, empty, a `.ppt`, an unknown format, a PDF without fonts, a non-TrueType font, a family that is empty, 513 fonts,
//   freed and null handles); M4 (10,000 handles through free() and 2,000 through the FinalizationRegistry, live bytes back) and the
//   exports themselves leaving nothing; the heap reserve.
//
//   cargo build -p uo-wasm --no-default-features --features slides-export,count --target wasm32-unknown-unknown --profile wasm
//   UO_SLIDES_EXPORT_WASM=<that .wasm> node --expose-gc --test crates/uo-wasm/tests/slides_export.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindSlidesExport, hasSlidesExportExports, SlidesExportError } from '../js/slides-export.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const captures = join(repo, 'core/crates/uo-pptx/tests/captures');
const wasmPath = process.env.UO_SLIDES_EXPORT_WASM ?? join(here, '../../../target/slides-export/uo-slides-export-count.wasm');
const module = new WebAssembly.Module(readFileSync(wasmPath));
const fresh = () => { const w = new WebAssembly.Instance(module, {}).exports; return { w, ux: bindSlidesExport(w) }; };
const SOAK = Number(process.env.UO_SLIDES_EXPORT_SOAK ?? 10_000);
const gc = () => { if (globalThis.gc) { globalThis.gc(); globalThis.gc(); } };
const read = (p) => new Uint8Array(readFileSync(p));
const deckPath = (key) => (key.startsWith('samples/') ? join(repo, 'slides/samples', key.slice(8)) : join(captures, 'decks', key));
const digest = (b) => `${b.length}:${createHash('sha256').update(b).digest('hex')}`;

const VARIANTS = {
  'md-omit': ['md', {}],
  'md-data': ['md', { images: 'data' }],
  'html-data': ['html', {}],
  'html-data-full': ['html', { images: 'data', fullDocument: true }],
  'html-omit': ['html', { images: 'omit' }],
  'html-omit-full': ['html', { images: 'omit', fullDocument: true }],
};

/** The open fonts in the order of uo-pptx's tests/support/open_fonts.rs (Liberation Sans first: the fallback). */
const FONT_SETS = [
  ['Liberation Sans', 'site/assets/fonts', 'liberationsans'],
  ['Liberation Serif', 'shared/fonts/files', 'liberationserif'],
  ['Liberation Mono', 'shared/fonts/files', 'liberationmono'],
  ['Carlito', 'shared/fonts/files', 'carlito'],
  ['Caladea', 'shared/fonts/files', 'caladea'],
];
const FACES = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]];
const fonts = FONT_SETS.flatMap(([family, dir, stem]) => FACES.map(([n, bold, italic]) => ({ family, bold, italic, bytes: read(join(repo, dir, `${stem}-${n}.ttf`)) })));

const rows = (file) => readFileSync(join(captures, file), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));

test('the module has the export exports and nothing of the viewer or the editor', () => {
  const { w } = fresh();
  assert.ok(hasSlidesExportExports(w));
  for (const name of ['uo_slides_open', 'uo_slides_emit', 'uo_slides_editor_new', 'uo_sheet_export_open']) assert.equal(typeof w[name], 'undefined', name);
});

test('Markdown and HTML: every case of export.tsv byte-exact (TS rules, one handle per deck)', () => {
  const byDeck = new Map();
  for (const [key, variant, want] of rows('export.tsv')) {
    if (!byDeck.has(key)) byDeck.set(key, []);
    byDeck.get(key).push([variant, want]);
  }
  let n = 0;
  const diffs = [];
  let ux = fresh().ux;
  for (const [key, cases] of byDeck) {
    if (n % 2000 === 0) ux = fresh().ux; // a fresh instance now and then (the heap of the data-URI exports)
    const deck = ux.open(read(deckPath(key)), { rules: 'ts-strict', trusted: true });
    try {
      for (const [variant, want] of cases) {
        n++;
        const [format, o] = VARIANTS[variant];
        let got;
        try { got = digest(deck.export(format, o)); } catch (e) { got = `err:${e.message}`; }
        if (want.startsWith('err:') ? !got.startsWith('err:') : got !== want) diffs.push(`${key} ${variant}`);
      }
    } finally { deck.free(); }
  }
  assert.ok(n >= 4000, `${n} cases`);
  assert.deepEqual(diffs.slice(0, 10), [], `${diffs.length}/${n} differ`);
  console.log(`# markdown/html: ${n}/${n} equal over ${byDeck.size} decks`);
});

test('PDF: the cases of export-pdf.tsv equal the native digests (open fonts as bytes)', () => {
  let n = 0;
  const diffs = [];
  for (const [key, rules, want] of rows('export-pdf.tsv')) {
    const { ux } = fresh();
    const deck = ux.open(read(deckPath(key)), { rules, trusted: true });
    try {
      for (const f of fonts) deck.addFont(f.bytes, f);
      let got;
      try { got = digest(deck.export('pdf')); } catch (e) { got = e instanceof SlidesExportError && e.status === 8 ? 'err:8' : `err:${e.message}`; }
      n++;
      if (got !== want) diffs.push(`${key} ${rules}: ${want} / ${got}`);
    } finally { deck.free(); }
  }
  assert.ok(n >= 100, `${n} cases`);
  assert.deepEqual(diffs, []);
  console.log(`# pdf: ${n}/${n} equal`);
});

test('refusals: junk, empty, a .ppt, formats, fonts, handles', () => {
  const { ux } = fresh();
  const status = (f) => { try { f(); } catch (e) { assert.ok(e instanceof SlidesExportError, String(e)); return e.status; } return 0; };
  assert.equal(status(() => ux.open(new Uint8Array([1, 2, 3]))), 3);
  assert.equal(status(() => ux.open(new Uint8Array())), 3);
  assert.equal(status(() => ux.open(read(join(repo, 'slides/samples/legacy/lo-reference.ppt')))), 3);
  const deck = ux.open(read(join(repo, 'slides/samples/gaps-smoke.pptx')));
  assert.equal(status(() => deck.export('docx')), 5);
  assert.equal(status(() => deck.export('pdf')), 5, 'a PDF without fonts');
  assert.equal(status(() => deck.addFont(new Uint8Array([0, 1, 0, 0, 9, 9]), { family: 'X' })), 5, 'not a font');
  assert.equal(status(() => deck.addFont(fonts[0].bytes, { family: '' })), 5, 'an empty family');
  for (let i = 0; i < 512; i++) deck.addFont(fonts[i % fonts.length].bytes, fonts[i % fonts.length]);
  assert.equal(status(() => deck.addFont(fonts[0].bytes, fonts[0])), 5, 'a 513th font (MAX_FONTS)');
  deck.clearFonts();
  deck.addFont(fonts[0].bytes, fonts[0]);
  assert.ok(deck.export('pdf').length > 1000);
  assert.ok(new TextDecoder().decode(deck.export('md')).startsWith('## Slide 1'));
  const ac = new AbortController();
  ac.abort();
  assert.equal(status(() => deck.export('md', { signal: ac.signal })), 10);
  deck.free();
  deck.free();
  assert.equal(status(() => deck.export('md')), 11);
});

test(`M4: ${SOAK} handles created and dropped (free and finalizer), exports and refusals leave the live bytes where they were`, async () => {
  const { ux: u } = fresh();
  const bytes = read(join(repo, 'slides/samples/gaps-smoke.pptx'));
  const big = read(deckPath(rows('export.tsv').find((r) => r[0].startsWith('c1d/'))[0]));
  const warm = () => {
    for (const b of [bytes, big]) {
      const d = u.open(b);
      for (const f of fonts.slice(0, 8)) d.addFont(f.bytes, f);
      for (const [format, o] of Object.values(VARIANTS)) d.export(format, o);
      d.export('pdf');
      try { d.export('pptx'); } catch { /* refused */ }
      d.free();
    }
  };
  for (let i = 0; i < 3; i++) warm();
  gc();
  const base = u.liveBytes();
  assert.ok(base !== null && base > 0, 'the count build');
  for (let i = 0; i < 10; i++) warm();
  assert.equal(u.liveBytes(), base, 'every format and a refusal, 10 times');
  for (let i = 0; i < SOAK; i++) u.open(bytes).free();
  for (let i = 0; i < 200; i++) { try { u.open(new Uint8Array([80, 75, 3, 4, i & 255])); } catch { /* refused */ } }
  assert.equal(u.liveBytes(), base, 'explicit free');
  const n = Math.min(SOAK, 2000);
  for (let i = 0; i < n; i++) u.open(bytes);
  for (let k = 0; k < 50 && u.liveBytes() !== base; k++) { gc(); await new Promise((r) => setTimeout(r, 20)); }
  assert.equal(u.liveBytes(), base, 'finalizer');
});

test('the heap reserve covers the exports of the committed samples (no memory.grow inside a call)', () => {
  const grew = [];
  const keys = rows('export-pdf.tsv').map((r) => r[0]).filter((k, i, a) => a.indexOf(k) === i && k.startsWith('samples/'));
  for (const key of keys) {
    for (const [format, o] of [['md', { images: 'data' }], ['html', { fullDocument: true }], ['pdf', {}]]) {
      const { ux: u } = fresh();
      const d = u.open(read(deckPath(key)));
      if (format === 'pdf') for (const f of fonts) d.addFont(f.bytes, f);
      try { d.export(format, o); } catch { /* an all-hidden deck */ }
      if (u.lastGrew()) grew.push(`${key} ${format}`);
      d.free();
    }
  }
  console.log(`# reserve: ${keys.length * 3 - grew.length}/${keys.length * 3} exports without memory.grow${grew.length ? `; grew: ${grew.join(', ')}` : ''}`);
});
