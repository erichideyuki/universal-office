// The Write EXPORTERS module (`uo-docx-export.wasm`, src/docx_export.rs, js/docx-export.mjs; record uo-bindings.md "Converter on Rust
// (as built)") at its JS boundary:
// - Markdown and HTML: every record of crates/uo-docx/tests/parity/export.capture (the frozen TS `toHtml`/`toMarkdown` of docx-core over
//   `readFullDocument`: the 2,742 Word-oracle documents, the docx-core fixtures and the synthetic packages of `export.inputs`) through
//   the module, ONE handle per document running its five facets, byte-exact (the capture's digest of the string);
// - PDF: the cases of tests/parity/docx-export-pdf.tsv (written by the native `tests/docx_export_native.rs` over the same code with
//   the open fonts) through the module, the same fonts in the same order: the wasm PDF = the native PDF;
// - refusals (junk, empty, an unknown format, a non-font, an empty family of a nameless font, 65 fonts, a bad pattern set, freed and
//   null handles); M4 (10,000 handles through free() and 2,000 through the FinalizationRegistry, live bytes back) and the exports
//   themselves leaving nothing.
//
//   cargo build -p uo-wasm --no-default-features --features docx-export,count --target wasm32-unknown-unknown --profile wasm
//   UO_DOCX_EXPORT_WASM=<that .wasm> node --expose-gc --test crates/uo-wasm/tests/docx_export.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindDocxExport, hasDocxExportExports, DocxExportError } from '../js/docx-export.mjs';
import { Stream, fffd, readCapture, corpusPath } from '../../uo-testkit/js/testkit.mjs';

// Where the module follows Word and 0.9 did not (the native replays declare the first and read with 0.9's text rules for the
// second): a VML shape in the default look is drawn; the spaces at the ends of a w:t without its own xml:space are dropped.
const AS_WORD = ['doc/formas.word.docx', 'objects/form-fields.docx'];
const asWord = (key) => AS_WORD.some((d) => key.includes(d));

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const wasmPath = process.env.UO_DOCX_EXPORT_WASM ?? join(here, '../../../target/pkg-wasm/uo-docx-export-count.wasm');
const module = new WebAssembly.Module(readFileSync(wasmPath));
const fresh = () => { const w = new WebAssembly.Instance(module, {}).exports; return { w, ux: bindDocxExport(w) }; };
const SOAK = Number(process.env.UO_DOCX_EXPORT_SOAK ?? 10_000);
const gc = () => { if (globalThis.gc) { globalThis.gc(); globalThis.gc(); } };
const read = (p) => new Uint8Array(readFileSync(p));
const dec = new TextDecoder();
const digest = (s) => new Stream().str(fffd(s)).finish().short;
const sha = (b) => `${b.length}:${createHash('sha256').update(b).digest('hex')}`;

/** The open fonts in the order of `tests/docx_export_native.rs` (`OPEN_FONTS`). */
export const OPEN_FONTS = [
  ['Liberation Sans', 'site/assets/fonts', 'liberationsans'],
  ['Liberation Serif', 'shared/fonts/files', 'liberationserif'],
  ['Liberation Mono', 'shared/fonts/files', 'liberationmono'],
  ['Carlito', 'shared/fonts/files', 'carlito'],
  ['Caladea', 'shared/fonts/files', 'caladea'],
];
const FACES = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]];
const fonts = OPEN_FONTS.flatMap(([family, dir, stem]) => FACES.map(([n, bold, italic]) => ({ family, bold, italic, bytes: read(join(repo, dir, `${stem}-${n}.ttf`)) })));

// ── a stored zip of the synthetic packages (export.inputs holds parts, not packages) ──
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b) => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function storedZip(parts) {
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let at = 0;
  for (const [name, data] of parts) {
    const n = enc.encode(name), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    chunks.push(h, n, data); central.push(c, n);
    at += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(parts.length, 8); e.writeUInt16LE(parts.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...chunks, cd, e]));
}
/** `unescape` of the Rust support (tests/d5a_support): `\\`, `\t`, `\n`, `\r`. */
const unescape = (s) => s.replace(/\\(.)/g, (_, c) => ({ t: '\t', n: '\n', r: '\r' }[c] ?? c));
function synthetic() {
  const out = new Map();
  let key = null;
  for (const line of readFileSync(join(repo, 'core/crates/uo-docx/tests/parity/export.inputs'), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('@input ')) { key = `${line.slice(7)}#export`; out.set(key, []); continue; }
    const i = line.indexOf('\t');
    out.get(key).push([line.slice(0, i), new TextEncoder().encode(unescape(line.slice(i + 1)))]);
  }
  return out;
}

/** The capture's facets of one document through a handle. */
function facets(doc) {
  const out = new Map();
  const text = (f, o) => dec.decode(doc.export(f, { ...o, tsLosses: true }));
  out.set('html', digest(text('html')));
  out.set('html-frag', digest(text('html', { fullDocument: false, images: 'omit' })));
  out.set('html-title', digest(text('html', { title: 'T <&> "x"' })));
  try {
    out.set('md', digest(text('md')));
    try { out.set('md-omit', digest(text('md', { images: 'omit', title: 'Doc' }))); } catch (e) { if (!(e instanceof DocxExportError)) throw e; out.set('error-md', 'err'); }
  } catch (e) {
    if (!(e instanceof DocxExportError)) throw e;
    out.set('error-md', 'err');
  }
  return out;
}

/** The D5a limit the native replay accepts too (tests/parity_export.rs `accepted_reason`). */
const ACCEPTED = new Set(['quirk/d5a/export-list-huge.docx#export']);

test('the module has the export exports and nothing of the viewer, the editor or the other exporters', () => {
  const { w } = fresh();
  assert.ok(hasDocxExportExports(w));
  for (const name of ['uo_write_open', 'uo_write_layout', 'uo_session_open', 'uo_render_view_new', 'uo_slides_export_open', 'uo_sheet_export_open', 'uo_compare_view']) assert.equal(typeof w[name], 'undefined', name);
  assert.equal(WebAssembly.Module.imports(module).length, 0, 'imports nothing');
});

test('Markdown and HTML: every record of the D5a export capture, byte-exact', () => {
  const cap = readCapture(join(repo, 'core/crates/uo-docx/tests/parity/export.capture'));
  const synth = synthetic();
  const { ux } = fresh();
  let docs = 0, equal = 0, errors = 0, accepted = 0, missing = 0;
  const diffs = [];
  for (const [key, want] of cap.records) {
    let bytes;
    if (synth.has(key)) bytes = storedZip(synth.get(key));
    else {
      const file = corpusPath(repo, key.replace(/#export$/, ''));
      if (!existsSync(file)) { missing++; continue; }
      bytes = read(file);
    }
    docs++;
    let got;
    try {
      const doc = ux.open(bytes, { trusted: true });
      try { got = facets(doc); } finally { doc.free(); }
    } catch (e) {
      if (!(e instanceof DocxExportError)) throw e;
      got = new Map([['error', 'err']]);
    }
    const same = [...want].every(([f, v]) => got.get(f) === v) && got.size === want.size;
    if (same) equal++;
    else if (ACCEPTED.has(key)) accepted++;
    else diffs.push(`${key}: ${[...want].filter(([f, v]) => got.get(f) !== v).map(([f]) => f).join(',')} (got ${[...got.keys()].join(',')})`);
    if (got.has('error')) errors++;
  }
  console.log(`export capture: ${docs} documents (${synth.size} synthetic), ${equal} equal, ${accepted} accepted (D5a limit), ${errors} unreadable on both sides, ${missing} files absent`);
  assert.deepEqual(diffs.filter((d) => !asWord(d)).slice(0, 20), []);
  assert.equal(diffs.filter(asWord).length, AS_WORD.length, 'each declared document still differs from 0.9');
  assert.equal(missing, 0);
  assert.ok(docs >= 3000, `${docs} documents`);
});

test('PDF: the native digests of docx-export-pdf.tsv', () => {
  const rows = readFileSync(join(here, 'parity/docx-export-pdf.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  assert.ok(rows.length >= 40, `${rows.length} cases`);
  let n = 0;
  for (const [key, want] of rows) {
    const { ux } = fresh();
    const doc = ux.open(read(corpusPath(repo, key)), { trusted: true });
    try {
      for (const f of fonts) doc.addFont(f.bytes, f);
      let got;
      try { got = sha(doc.export('pdf', { now: 0, tzOffsetMin: 0 })); } catch (e) { if (!(e instanceof DocxExportError)) throw e; got = `err:${e.status}`; }
      assert.equal(got, want, key);
      n++;
    } finally { doc.free(); }
  }
  console.log(`PDF: ${n}/${rows.length} equal to native`);
});

test('the families a PDF lacks are reported, and the open fonts complete it', () => {
  const { ux } = fresh();
  const doc = ux.open(read(join(repo, 'converter/packages/converter/test/fixtures/synthetic.docx')));
  try {
    assert.throws(() => doc.export('pdf'), (e) => e instanceof DocxExportError && e.status === 13);
    assert.ok(doc.missing().includes('Liberation Sans'));
    // Carlito alone: the serif text has no face in Word's chain (Times New Roman → Liberation Serif → Cambria → Caladea → …)
    for (const f of fonts.filter((x) => x.family === 'Carlito')) doc.addFont(f.bytes, f);
    assert.throws(() => doc.export('pdf'), (e) => e instanceof DocxExportError && e.status === 13);
    assert.ok(doc.missing().includes('Liberation Serif'), 'serif text asked for its substitute');
    for (const f of fonts) doc.addFont(f.bytes, {}); // the family and the style read from the files
    doc.export('pdf');
    assert.ok(!doc.missing().some((m) => ['Liberation Serif', 'Liberation Sans', 'Caladea', 'Carlito'].includes(m)), doc.missing().join());
  } finally { doc.free(); }
});

test('refusals', () => {
  const { w, ux } = fresh();
  const status = (fn) => { try { fn(); return 0; } catch (e) { assert.ok(e instanceof DocxExportError, String(e)); return e.status; } };
  assert.equal(status(() => ux.open(new Uint8Array(0))), 3);
  assert.equal(status(() => ux.open(new TextEncoder().encode('not a zip'))), 3);
  assert.equal(status(() => ux.open(read(join(repo, 'converter/packages/converter/test/fixtures/showcase.xlsx')))), 3);
  const doc = ux.open(read(join(repo, 'converter/packages/converter/test/fixtures/synthetic.docx')));
  assert.equal(status(() => doc.export('odt')), 5);
  assert.equal(w.uo_buf_status(w.uo_docx_export_run(0, 0, 0, 0, 0, 0, 0)), 11);
  assert.equal(status(() => doc.addFont(new TextEncoder().encode('not a font'))), 5);
  assert.equal(status(() => doc.addFont(new Uint8Array(0))), 5);
  assert.equal(status(() => doc.addHyphenation('not patterns')), 5);
  for (let i = 0; i < 64; i++) doc.addFont(fonts[i % fonts.length].bytes, fonts[i % fonts.length]);
  assert.equal(status(() => doc.addFont(fonts[0].bytes, fonts[0])), 5);
  doc.clearFonts();
  assert.equal(doc.fontCount, 0);
  const signal = AbortSignal.abort();
  assert.equal(status(() => doc.export('md', { signal })), 10);
  assert.equal(status(() => ux.open(new Uint8Array(4), { signal })), 10);
  doc.free();
  assert.equal(status(() => doc.export('md')), 11);
});

test('M4: handles and exports leave nothing', async () => {
  const { ux } = fresh();
  const bytes = read(join(repo, 'converter/packages/converter/test/fixtures/synthetic.docx'));
  const round = () => {
    const doc = ux.open(bytes);
    for (const f of fonts) doc.addFont(f.bytes, f);
    doc.export('md'); doc.export('html'); doc.export('html', { images: 'omit', fullDocument: false }); doc.export('pdf');
    try { doc.export('bad'); } catch { /* refused */ }
    // gate W5: the PDF page by page, finished, dropped half-way, and left in progress when the handle is freed
    const whole = doc.pdfSteps({ now: 0, tzOffsetMin: 0 });
    while (whole.done < whole.pages) whole.step();
    whole.finish();
    const dropped = doc.pdfSteps();
    dropped.step();
    dropped.free();
    doc.pdfSteps().step();
    doc.free();
  };
  for (let i = 0; i < 3; i++) round();
  const start = ux.liveBytes();
  assert.notEqual(start, null, 'the count build');
  for (let i = 0; i < 10; i++) round();
  assert.equal(ux.liveBytes(), start, 'ten rounds of every format');
  for (let i = 0; i < SOAK; i++) ux.open(bytes).free();
  for (let i = 0; i < 200; i++) { try { ux.open(new Uint8Array(8)); } catch { /* refused */ } }
  assert.equal(ux.liveBytes(), start, 'open/free and refused opens');
  for (let i = 0; i < 2000; i++) ux.open(bytes);
  for (let i = 0; i < 20 && ux.liveBytes() !== start; i++) { gc(); await new Promise((r) => setTimeout(r, 50)); }
  assert.equal(ux.liveBytes(), start, 'handles through the FinalizationRegistry');
});

test('gate W5: the PDF page by page is the one-call PDF; a step past a refusal fails cleanly', () => {
  const { ux } = fresh();
  const doc = ux.open(read(join(repo, 'converter/packages/converter/test/fixtures/synthetic.docx')));
  for (const f of fonts) doc.addFont(f.bytes, f);
  const whole = doc.export('pdf', { now: 0, tzOffsetMin: 0 });
  const steps = doc.pdfSteps({ now: 0, tzOffsetMin: 0 });
  assert.ok(steps.pages >= 1);
  const done = [];
  while (steps.done < steps.pages) done.push(steps.step());
  assert.deepEqual(done, Array.from({ length: steps.pages }, (_, i) => i + 1));
  assert.deepEqual(Buffer.from(steps.finish()), Buffer.from(whole));
  assert.throws(() => steps.step(), (e) => e.status === 5);
  const cancelled = doc.pdfSteps();
  cancelled.free();
  assert.throws(() => cancelled.finish(), (e) => e.status === 5);
  doc.free();
});
