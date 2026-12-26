// SH6: the `.xls` converter module `uo-xls.wasm` (feature `sheet-xls`, src/sheet_xls.rs, `bindSheetXls` of js/sheet.mjs; record
// core/docs/modules/uo-xlsx.md "SH3/SH6 — as built") at its JS boundary: every committed `.xls` converts to a zip whose parts are,
// name by name and byte by byte, the C2 capture's (`uo-xlsx/tests/captures/xls.capture`: the frozen TS converter) for the files the
// converter does not read closer to Excel (`uo-xlsx/tests/xls_parity.rs`, DIVERGENCES; those are compared natively), and the viewer
// module opens the result and paints a frame; errors come back as statuses; the heap reserve covers each conversion (no
// `memory.grow` inside the call: iOS 15.4); M4: 10,000 conversions of a refused input and 300 of a workbook in one instance leave the
// live bytes where they were.
//
//   cargo build -p uo-wasm --no-default-features --features sheet-xls,count --target wasm32-unknown-unknown --profile wasm   (-> UO_XLS_WASM)
//   UO_XLS_WASM=<it> UO_SHEET_WASM=<viewer> [UO_XLS_HEAVY=<a large .xls>] node --test crates/uo-wasm/tests/sheet_xls.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { bindSheet, bindSheetXls, isCompoundFile, SheetError } from '../js/sheet.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkgWasm = join(here, '../../../target/pkg-wasm');
const xlsModule = await WebAssembly.compile(readFileSync(process.env.UO_XLS_WASM ?? join(pkgWasm, 'uo-xls.wasm')));
const fresh = async () => bindSheetXls((await WebAssembly.instantiate(xlsModule, {})).exports);
const viewer = bindSheet((await WebAssembly.instantiate(readFileSync(process.env.UO_SHEET_WASM ?? join(pkgWasm, 'uo-sheet.wasm')), {})).instance.exports);
const XLS = join(here, '../../uo-xlsx/tests/captures/workbooks/xls');
const files = readdirSync(XLS).filter((f) => f.endsWith('.xls')).sort();
const measurer = { advance: (_f, cp) => (cp > 0xffff ? 12 : 6), width: (_f, t) => 6 * t.length, box: () => [9, 3] };
const answer = (reqs) => reqs.flatMap((r) => (r.kind === 'metrics' ? [6 * r.text.length, 0, 6 * r.text.length, 8, 2, 9, 3] : r.kind === 'kernAt1000' ? [500, 500] : r.kind === 'imageSize' ? [40, 30] : r.kind === 'metaText' ? [10, 9, 3] : r.kind === 'metaDecode' ? [NaN, NaN] : [r.kind === 'charAt1000' ? 500 : 6 * (r.text?.length ?? 1)]));

/** The capture's facets of a key (`key \t facet=value ...`). */
function capture() {
  const out = new Map();
  for (const line of readFileSync(join(here, '../../uo-xlsx/tests/captures/xls.capture'), 'utf8').split('\n')) {
    if (!line || line.startsWith('#') || line.startsWith('@')) continue;
    const [key, ...facets] = line.split('\t');
    out.set(key, new Map(facets.map((f) => { const i = f.indexOf('='); return [f.slice(0, i), f.slice(i + 1)]; })));
  }
  return out;
}

/** The entries of a zip of stored entries (what the converter writes): `[name, bytes]` in archive order. */
function unzipStored(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = b.length - 22;
  while (eocd >= 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  assert.ok(eocd >= 0, 'end of central directory');
  const n = dv.getUint16(eocd + 10, true);
  let at = dv.getUint32(eocd + 16, true);
  const out = [];
  for (let k = 0; k < n; k++) {
    assert.equal(dv.getUint32(at, true), 0x02014b50);
    assert.equal(dv.getUint16(at + 10, true), 0, 'stored');
    const size = dv.getUint32(at + 20, true), nl = dv.getUint16(at + 28, true), xl = dv.getUint16(at + 30, true), cl = dv.getUint16(at + 32, true);
    const off = dv.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nl));
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    out.push([name, b.subarray(start, start + size)]);
    at += 46 + nl + xl + cl;
  }
  return out;
}

const dig = (b) => `${b.length}:${createHash('sha256').update(b).digest('hex').slice(0, 32)}`;

/** The files read as the TS did (`uo-xlsx/tests/viewport_parity.rs`, XLS_AS_THE_TS), but for the silver of their fills (`xls_parity.rs`, SILVER). */
const AS_THE_TS = new Set(['biff5-merge.xls', 'biff5-smoke.xls']);

test('every committed .xls: the parts of the C2 capture, byte for byte, and a frame in the viewer module', async () => {
  const cap = capture();
  const conv = await fresh();
  let parts = 0;
  for (const f of files) {
    const want = cap.get(`xls/${f}`);
    assert.ok(want, `xls/${f} in the capture`);
    const bytes = new Uint8Array(readFileSync(join(XLS, f)));
    assert.ok(isCompoundFile(bytes), f);
    if (want.get('read') !== 'ok') {
      assert.throws(() => conv.convert(bytes), SheetError, f);
      continue;
    }
    const zip = conv.convert(bytes);
    const entries = unzipStored(zip);
    parts += entries.length;
    if (AS_THE_TS.has(f)) {
      assert.equal(entries.map(([n]) => n).join('|'), want.get('names'), `${f}: part names`);
      entries.forEach(([n, d], i) => assert.equal(dig(d) === want.get(`p${i}`), n !== 'xl/styles.xml', `${f}: ${n}`));
    }
    const book = viewer.open(zip);
    const sheets = book.sheets();
    const si = Math.max(0, sheets.findIndex((s) => s.active && s.kind === 'sheet'));
    book.activate(si, measurer);
    const frame = book.viewport({ sheet: si, width: 640, height: 360, selection: [1, 1, 1, 1, 1, 1] }, measurer, answer);
    assert.ok(frame.length > 100, `${f}: a frame`);
    book.free();
  }
  assert.ok(parts > 150, `${parts} parts`);
});

test('errors: not a .xls, empty, a truncated Compound File', async () => {
  const conv = await fresh();
  assert.throws(() => conv.convert(new Uint8Array([1, 2, 3])), (e) => e instanceof SheetError && e.status === 3);
  assert.throws(() => conv.convert(new Uint8Array(0)), (e) => e instanceof SheetError && e.status === 3);
  const b = new Uint8Array(readFileSync(join(XLS, files[0])));
  assert.throws(() => conv.convert(b.subarray(0, 600)), (e) => e instanceof SheetError && e.status === 3);
});

test('the heap reserve covers each conversion (no memory.grow inside the call)', async () => {
  const heavy = process.env.UO_XLS_HEAVY && existsSync(process.env.UO_XLS_HEAVY) ? [process.env.UO_XLS_HEAVY] : [];
  for (const f of [...files.map((x) => join(XLS, x)), ...heavy]) {
    const conv = await fresh();
    const bytes = new Uint8Array(readFileSync(f));
    const before = conv.memoryBytes();
    try { conv.convert(bytes); } catch { continue; }
    assert.equal(conv.lastGrew(), false, `${f}: grew during the call (memory ${before} -> ${conv.memoryBytes()} B for ${bytes.length} B in)`);
    console.log(`# ${f.split(/[\\/]/).pop()}: ${bytes.length} B in, memory ${(conv.memoryBytes() / 1048576).toFixed(1)} MiB (${(conv.memoryBytes() / bytes.length).toFixed(1)}x)`);
  }
});

test('M4: 10,000 refused conversions and 300 conversions in one instance leave the live bytes', { skip: !process.env.UO_XLS_WASM }, async () => {
  const conv = await fresh();
  assert.notEqual(conv.liveBytes(), null, 'UO_XLS_WASM must be the count build (sheet-xls,count)');
  const junk = new Uint8Array(4096).fill(7);
  const small = new Uint8Array(readFileSync(join(XLS, 'smoke.xls')));
  conv.convert(small);
  const base = conv.liveBytes();
  for (let i = 0; i < 10_000; i++) { try { conv.convert(junk); } catch { /* refused */ } }
  assert.equal(conv.liveBytes(), base, 'refused conversions');
  for (let i = 0; i < 300; i++) conv.convert(small);
  assert.equal(conv.liveBytes(), base, 'conversions');
});
