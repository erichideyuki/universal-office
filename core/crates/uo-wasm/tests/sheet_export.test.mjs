// The Sheet EXPORTERS module (`uo-sheet-export.wasm`, src/sheet_export.rs, js/sheet-export.mjs; record uo-bindings.md "Sheet export in the
// browser (as built)") at its JS boundary: every case of tests/parity/sheet-export-cases.tsv (workbook × format × options, refusals
// included) equals the digest `uo_xlsx::export` writes natively (crates/uo-xlsx/tests/export_wasm_cases.rs, a fresh book per case) —
// here ONE handle per workbook runs all its cases, then a second handle runs them in reverse order (an export never changes what the
// next one writes); the demo exports equal the C ABI's committed digests (crates/uo-ffi/tests/parity/sheet-export-native.tsv);
// refusals, junk and null handles; M4 (10,000 handles through free() and 2,000 through the FinalizationRegistry, live bytes back) and
// the exports themselves leaving nothing.
//
//   cargo build -p uo-wasm --no-default-features --features sheet-export,count --target wasm32-unknown-unknown --profile wasm
//   UO_SHEET_EXPORT_WASM=<that .wasm> node --expose-gc --test crates/uo-wasm/tests/sheet_export.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindSheetExport, encodeExportOptions, hasSheetExportExports, SheetExportError, localSerial } from '../js/sheet-export.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const wasmPath = process.env.UO_SHEET_EXPORT_WASM ?? join(here, '../../../target/sheet-export/uo-sheet-export-count.wasm');
const module = new WebAssembly.Module(readFileSync(wasmPath));
const fresh = () => { const w = new WebAssembly.Instance(module, {}).exports; return { w, ux: bindSheetExport(w) }; };
const { w, ux } = fresh();
const SOAK = Number(process.env.UO_SHEET_EXPORT_SOAK ?? 10_000);
const gc = () => { if (globalThis.gc) { globalThis.gc(); globalThis.gc(); } };
const read = (rel) => new Uint8Array(readFileSync(join(repo, rel)));
const digest = (b) => `${b.length}:${createHash('sha256').update(b).digest('hex').slice(0, 32)}`;
const unhex = (h) => new TextDecoder().decode(Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16)));
const CLASS = { 3: 'err:read', 5: 'err:arg', 6: 'err:sheet', 7: 'err:limit', 8: 'err:nosheets', 12: 'err:pdf' };

const EN = {
  decimal: '.', group: ',',
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  monthsLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  daysLong: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ampm: ['AM', 'PM'],
  builtins: { 14: 'm/d/yyyy', 22: 'm/d/yyyy h:mm' },
};
const FONT_SETS = {
  carlito: ['shared/fonts/files', 'carlito'],
  liberation: ['site/assets/fonts', 'liberationsans'],
};
const FACES = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]];
const fontFiles = Object.fromEntries(Object.entries(FONT_SETS).map(([k, [dir, stem]]) => [k, FACES.map(([n, bold, italic]) => ({ bytes: read(`${dir}/${stem}-${n}.ttf`), bold, italic }))]));

/** The case tokens of export_wasm_cases.rs → { open, fonts, opts } of the binding. */
function parseCase(tokens) {
  const opts = {};
  let fonts = 'carlito', trusted = false, strict = false;
  for (const t of tokens.split(' ').filter(Boolean)) {
    const [k, v] = t.includes('=') ? [t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1)] : [t, ''];
    switch (k) {
      case 'sheet': opts.sheet = Number(v); break;
      case 'name': opts.sheet = unhex(v); break;
      case 'delim': opts.delimiter = unhex(v); break;
      case 'full': opts.fullDocument = true; break;
      case 'conv': opts.pagination = 'converter'; break;
      case 'margin': opts.marginPt = Number(v); break;
      case 'paper': opts.defaultPaper = Number(v); break;
      case 'pages': opts.maxPages = Number(v); break;
      case 'locale': opts.locale = EN; break;
      case 'fonts': fonts = v; break;
      case 'trusted': trusted = true; break;
      case 'strict': strict = true; break;
      case 'now': opts.now = Number(v); break;
      case 'file': opts.fileName = unhex(v); break;
      case 'path': opts.filePath = unhex(v); break;
      default: throw new Error(`token ${t}`);
    }
  }
  opts.now ??= 45678.5;
  return { fonts, trusted, strict, opts };
}

const rows = readFileSync(join(here, 'parity/sheet-export-cases.tsv'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [id, wb, format, options, expect] = l.split('\t'); return { id, wb, format, expect, ...parseCase(options) }; });
const byBook = new Map();
for (const r of rows) {
  const k = `${r.wb}\u0000${r.trusted}\u0000${r.strict}`;
  if (!byBook.has(k)) byBook.set(k, []);
  byBook.get(k).push(r);
}

/** Runs the cases of one workbook on ONE handle; the font set is switched only when a case asks for another. */
function runBook(api, cases) {
  const out = [];
  const { wb, trusted, strict } = cases[0];
  let book;
  try { book = api.open(read(wb), { trusted, rules: strict ? 'ts-strict' : 'excel' }); } catch (e) {
    if (!(e instanceof SheetExportError)) throw e;
    for (const r of cases) out.push([r, CLASS[e.status] ?? `status:${e.status}`]);
    return out;
  }
  let set = null;
  for (const r of cases) {
    if (r.format === 'pdf' && set !== r.fonts) {
      book.clearFonts();
      for (const f of fontFiles[r.fonts] ?? []) book.addFont(f.bytes, f);
      set = r.fonts;
    }
    try { out.push([r, digest(book.export(r.format, r.opts))]); } catch (e) {
      if (!(e instanceof SheetExportError)) throw e;
      out.push([r, CLASS[e.status] ?? `status:${e.status}`]);
    }
  }
  book.free();
  return out;
}

test('the module has the export exports and nothing of the viewer or the editor', () => {
  assert.ok(hasSheetExportExports(w));
  assert.equal(w.uo_sheet_open, undefined);
  assert.equal(w.uo_sheet_edit_open, undefined);
  assert.equal(w.uo_xls_convert, undefined);
  assert.equal(WebAssembly.Module.imports(module).length, 0);
});

test(`every case of sheet-export-cases.tsv equals the native export (${rows.length} cases, one handle per workbook)`, () => {
  let equal = 0;
  const bad = [];
  for (const cases of byBook.values()) {
    for (const [r, got] of runBook(ux, cases)) {
      if (got === r.expect) equal++; else bad.push(`${r.id} ${r.wb} ${r.format}: ${got} != ${r.expect}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.equal(equal, rows.length);
  console.log(`# ${equal}/${rows.length} cases equal to the native digests (${byBook.size} workbooks)`);
});

test('the same cases in reverse order on a second handle: an export never changes the next one', () => {
  const bad = [];
  for (const cases of byBook.values()) {
    for (const [r, got] of runBook(ux, [...cases].reverse())) if (got !== r.expect) bad.push(`${r.id} ${r.wb} ${r.format}: ${got}`);
  }
  assert.deepEqual(bad, []);
});

test('demo.xlsx equals the C ABI digests (sheet-export-native.tsv: trusted, the converter grid, Carlito)', () => {
  const native = Object.fromEntries(readFileSync(join(repo, 'core/crates/uo-ffi/tests/parity/sheet-export-native.tsv'), 'utf8')
    .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')));
  const book = ux.open(read('sheet/samples/demo.xlsx'), { trusted: true });
  for (const f of fontFiles.carlito) book.addFont(f.bytes, f);
  for (const [name, fmt] of [['csv', 'csv'], ['tsv', 'tsv'], ['ods', 'ods'], ['xml2003', 'xml2003'], ['html', 'html'], ['markdown', 'markdown'], ['pdf', 'pdf']]) {
    assert.equal(digest(book.export(fmt, { pagination: 'converter', now: 45678.5 })), native[name], name);
  }
  book.free();
});

test('refusals, junk, bad options and null handles', () => {
  assert.throws(() => ux.open(new Uint8Array([1, 2, 3, 4])), (e) => e.status === 3);
  assert.throws(() => ux.open(new Uint8Array()), (e) => e.status === 3);
  assert.throws(() => ux.open(read('core/crates/uo-xlsx/tests/captures/workbooks/xls/smoke.xls')), (e) => e.status === 3, 'a .xls goes through uo-xls.wasm first');
  const book = ux.open(read('sheet/samples/demo.xlsx'));
  assert.throws(() => book.export('docx'), (e) => e.status === 5);
  assert.throws(() => book.export('csv', { delimiter: 'x'.repeat(17) }), (e) => e.status === 5);
  assert.throws(() => book.export('csv', { delimiter: 'é'.repeat(9) }), (e) => e.status === 5, '18 bytes');
  assert.equal(new TextDecoder().decode(book.export('csv', { delimiter: 'é'.repeat(8) })).includes('é'.repeat(8)), true);
  assert.throws(() => book.export('pdf', { pagination: 'converter', marginPt: -1 }), (e) => e.status === 5);
  assert.throws(() => book.export('pdf', { pagination: 'converter', marginPt: Infinity }), (e) => e.status === 5);
  assert.throws(() => book.export('pdf'), (e) => e.status === 5, 'no fonts');
  book.addFont(new Uint8Array([0, 1, 0, 0, 9, 9, 9]));
  assert.throws(() => book.export('pdf'), (e) => e.status === 5, 'not a TrueType program');
  book.clearFonts();
  for (let i = 0; i < 512; i++) book.addFont(fontFiles.carlito[0].bytes);
  assert.throws(() => book.addFont(fontFiles.carlito[0].bytes), (e) => e.status === 5, '513 fonts (MAX_FONTS)');
  book.clearFonts();
  book.addFont(fontFiles.carlito[0].bytes, { name: '\ud800' }); // a lone surrogate encodes as U+FFFD: a valid name
  assert.equal(book.fontCount, 1);
  book.clearFonts();
  // raw options blobs: version, truncation, trailing bytes, a non-finite clock, an unknown pagination, a sheet index below -1
  const h = book;
  const raw = (blob, format = 0) => {
    const p = blob.length ? (() => { const q = w.uo_alloc_bytes(blob.length); new Uint8Array(w.memory.buffer, q, blob.length).set(blob); return q; })() : 0;
    const b = w.uo_sheet_export_run(rawPtr(h), format, p, blob.length);
    const s = w.uo_buf_status(b); w.uo_buf_free(b); return s;
  };
  const good = encodeExportOptions({ now: 45000 });
  assert.equal(raw(good), 0);
  const v2 = good.slice(); v2[0] = 2; assert.equal(raw(v2), 5);
  assert.equal(raw(good.subarray(0, good.length - 1)), 5);
  assert.equal(raw(Uint8Array.from([...good, 0])), 5);
  assert.equal(raw(new Uint8Array()), 5);
  assert.equal(raw(encodeExportOptions({ now: NaN })), 5);
  assert.equal(raw(encodeExportOptions({ now: Infinity })), 5);
  const pag = encodeExportOptions({ now: 45000 }); pag[4 + 4 + 4 + 4 + 1] = 7; assert.equal(raw(pag), 5);
  const idx = encodeExportOptions({ now: 45000 }); new DataView(idx.buffer).setInt32(4, -2, true); assert.equal(raw(idx), 5);
  assert.equal(raw(good, 99), 5);
  // a locale blob whose built-in count runs past the blob
  const loc = encodeExportOptions({ now: 45000, locale: { ...EN, builtins: {} } });
  new DataView(loc.buffer).setUint32(loc.length - 12, 0x7fffffff, true);
  assert.equal(raw(loc), 5);
  // sheets: fractions, negatives, a missing name
  assert.throws(() => book.export('csv', { sheet: 1.5 }), (e) => e.status === 6);
  assert.throws(() => book.export('csv', { sheet: -1 }), (e) => e.status === 6);
  assert.throws(() => book.export('ods', { sheet: 'nope' }), (e) => e.status === 6);
  // cancellation: before the work and before the bytes are handed over
  const ac = new AbortController(); ac.abort();
  assert.throws(() => book.export('csv', { signal: ac.signal }), (e) => e.status === 10);
  assert.throws(() => ux.open(read('sheet/samples/demo.xlsx'), { signal: ac.signal }), (e) => e.status === 10);
  w.uo_sheet_export_free(rawPtr(book));
  book.free();
  book.free();
  assert.throws(() => book.export('csv'), (e) => e.status === 11);
  assert.throws(() => book.addFont(new Uint8Array(4)), (e) => e.status === 11);
  // null handles straight at the exports
  const nb = w.uo_sheet_export_run(0, 0, 0, 0);
  assert.equal(w.uo_buf_status(nb), 11); w.uo_buf_free(nb);
  assert.equal(w.uo_sheet_export_add_font(0, 0, 0, 0, 0, 0), 11);
  w.uo_sheet_export_clear_fonts(0);
  w.uo_sheet_export_free(0);
  const eb = w.uo_sheet_export_error(); assert.equal(w.uo_buf_status(eb), 0); w.uo_buf_free(eb);
});

// the handle pointer of a book (the binding keeps it private): reopen through the raw export for the blob tests
const handles = new WeakMap();
function rawPtr(book) {
  if (!handles.has(book)) {
    const bytes = read('sheet/samples/demo.xlsx');
    const p = w.uo_alloc_bytes(bytes.length);
    new Uint8Array(w.memory.buffer, p, bytes.length).set(bytes);
    handles.set(book, w.uo_sheet_export_open(p, bytes.length, 0));
  }
  return handles.get(book);
}

test('localSerial is the host wall clock in the 1900 system', () => {
  const d = new Date(2024, 2, 12, 18, 0, 0);
  assert.equal(localSerial(d), 45363.75);
});

test(`M4: ${SOAK} handles created and dropped (free and finalizer), exports and refusals leave the live bytes where they were`, async () => {
  const { w: w2, ux: u } = fresh();
  const bytes = read('sheet/samples/showcase.xlsx');
  const warm = () => {
    const b = u.open(bytes);
    for (const f of fontFiles.carlito) b.addFont(f.bytes, f);
    for (const fmt of ['csv', 'tsv', 'ods', 'xml2003', 'html', 'markdown']) b.export(fmt, { locale: EN });
    b.export('pdf', { now: 45000 }); b.export('pdf', { now: 45000, pagination: 'converter' });
    try { b.export('csv', { sheet: 9 }); } catch { /* refused */ }
    b.free();
  };
  // warm-up: the one-time statics (locale tables, metrics, the chart engine's tables)
  for (let i = 0; i < 3; i++) warm();
  gc();
  const base = u.liveBytes();
  assert.ok(base !== null && base > 0, 'the count build');
  for (let i = 0; i < 20; i++) warm();
  assert.equal(u.liveBytes(), base, 'every format, both PDFs and a refusal, 20 times');
  const small = read('sheet/samples/demo.xlsx');
  for (let i = 0; i < SOAK; i++) u.open(small).free();
  for (let i = 0; i < 200; i++) { try { u.open(new Uint8Array([80, 75, 3, 4, i & 255])); } catch { /* refused */ } }
  assert.equal(u.liveBytes(), base, 'explicit free');
  const n = Math.min(SOAK, 2000);
  for (let i = 0; i < n; i++) u.open(small);
  for (let k = 0; k < 50 && u.liveBytes() !== base; k++) { gc(); await new Promise((r) => setTimeout(r, 20)); }
  assert.equal(u.liveBytes(), base, 'finalizer');
  void w2;
});

test('the heap reserve covers the exports of the committed workbooks (no memory.grow inside a call)', () => {
  const grew = [];
  for (const wb of ['sheet/samples/demo.xlsx', 'sheet/samples/showcase.xlsx', 'core/crates/uo-xlsx/tests/oracle/excel-print/dr/in/dr-chart-col.xlsx', 'core/crates/uo-xlsx/tests/oracle/excel-print/dr/in/dr-pic-two.xlsx']) {
    for (const fmt of ['csv', 'ods', 'xml2003', 'html', 'markdown', 'pdf']) {
      const { ux: u } = fresh();
      const b = u.open(read(wb));
      for (const f of fontFiles.carlito) b.addFont(f.bytes, f);
      b.export(fmt, { now: 45000 });
      if (u.lastGrew()) grew.push(`${wb} ${fmt} ${u.memoryBytes()}`);
      b.free();
    }
  }
  assert.deepEqual(grew, []);
});

test('large workbooks: the heap per input byte (UO_SHEET_EXPORT_HEAVY=1: giant-200k / giant-1m, a fresh instance per format)', { skip: !process.env.UO_SHEET_EXPORT_HEAVY }, () => {
  for (const wb of ['sheet/samples/giant-200k.xlsx', 'sheet/samples/giant-1m.xlsx']) {
    const input = read(wb);
    for (const fmt of ['csv', 'ods', 'xml2003', 'html', 'markdown', 'pdf']) {
      const { ux: u } = fresh();
      const t0 = performance.now();
      const b = u.open(input, { trusted: true });
      for (const f of fontFiles.carlito) b.addFont(f.bytes, f);
      const out = b.export(fmt, { now: 45000 });
      const ms = performance.now() - t0;
      console.log(`# ${wb} ${fmt}: ${ms.toFixed(0)} ms, out ${out.length} B, heap ${(u.memoryBytes() / 1048576).toFixed(1)} MiB = ${(u.memoryBytes() / input.length).toFixed(1)} x input, grew ${u.lastGrew()}`);
      b.free();
    }
  }
});
