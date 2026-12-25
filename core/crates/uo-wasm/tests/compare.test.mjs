// W5 (rust-only plan): the comparison module `uo-compare.wasm` (feature `compare`, src/compare.rs, `bindCompare` of js/compare.mjs;
// record core/docs/modules/uo-bindings.md "Diff on Rust (as built)") at its JS boundary:
//   - parity through the module and the JS decoder: for every pair of the D5a capture (uo-docx tests/parity/compare.capture: the
//     frozen TS `JSON.stringify(diffDocuments(a, b, opts))`), the digest of `JSON.stringify(view.diff)` equals the captured facet
//     (`diff`, `diff-myers`, `diff-nointra`), with the module's unlimited flag as the native replay; and with the shipped default
//     limits, every pair that is not `limited` has the same digest;
//   - the views of both sides are complete (every block index of the diff exists, every intra mark is inside its paragraph);
//   - statuses: an unreadable side is 5 with `a:`/`b:`;
//   - M4: 1,000 comparisons in one instance (pairs of the corpus, a refused input, the largest pair) leave the live bytes of the
//     counting allocator where they were; the peak of the heap is reported.
//
//   cargo build -p uo-wasm --features compare,count --target wasm32-unknown-unknown --profile wasm   (-> UO_COMPARE_WASM)
//   UO_COMPARE_WASM=<it> node --test crates/uo-wasm/tests/compare.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindCompare, decodeView, CompareError } from '../js/compare.mjs';
import { Stream, corpusPath, readCapture } from '../../uo-testkit/js/testkit.mjs';

// Where the module follows Word and 0.9 did not (the native replays declare the first and read with 0.9's text rules for the
// second): a VML shape in the default look is drawn; the spaces at the ends of a w:t without its own xml:space are dropped.
const AS_WORD = ['doc/formas.word.docx', 'objects/form-fields.docx'];
const asWord = (key) => AS_WORD.some((d) => key.includes(d));

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const wasmPath = process.env.UO_COMPARE_WASM ?? join(here, '../../../target/pkg-wasm/uo-compare.wasm');
const module = await WebAssembly.compile(readFileSync(wasmPath));
const fresh = async () => {
  const exports = (await WebAssembly.instantiate(module, {})).exports;
  return { uc: bindCompare(exports), exports };
};
const digest = (s) => new Stream().str(s).finish().short;

/** A stored zip of `[name, bytes]`. */
function zip(files) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const te = new TextEncoder();
  const chunks = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const n = te.encode(name), c = crc(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    chunks.push(new Uint8Array(h.buffer), n, data);
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint32(16, c, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, off, true);
    central.push(new Uint8Array(d.buffer), n);
    off += 30 + n.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  const all = [...chunks, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of all) { out.set(c, at); at += c.length; }
  return out;
}

/** The synthetic packages of tests/parity/compare.inputs (`@input <key>`, then `<path>\t<escaped text>`), as zips. */
function inputs() {
  const out = new Map();
  let parts = null;
  const te = new TextEncoder();
  const unesc = (x) => x.replace(/\\(\\|n|r|t)/g, (_, c) => ({ '\\': '\\', n: '\n', r: '\r', t: '\t' })[c]);
  for (const line of readFileSync(join(here, '../../uo-docx/tests/parity/compare.inputs'), 'utf8').split('\n')) {
    if (line.startsWith('#') || !line) continue;
    if (line.startsWith('@input ')) { parts = []; out.set(line.slice(7), parts); continue; }
    const i = line.indexOf('\t');
    parts.push([line.slice(0, i), te.encode(unesc(line.slice(i + 1)))]);
  }
  return new Map([...out].map(([k, p]) => [k, zip(p)]));
}

const cap = readCapture(join(here, '../../uo-docx/tests/parity/compare.capture'));
const synthetic = inputs();
const files = new Map();
const bytesOf = (key) => {
  if (synthetic.has(key)) return synthetic.get(key);
  let b = files.get(key);
  if (!b) { b = new Uint8Array(readFileSync(corpusPath(repo, key))); if (files.size > 64) files.clear(); files.set(key, b); }
  return b;
};
/** The two sides of a capture key (`<a>|<b>#diff` or `quirk/d5a-pair/<name>#diff`). */
function sides(key) {
  const k = key.slice(0, -'#diff'.length);
  if (k.startsWith('quirk/')) return [bytesOf(`${k}#a`), bytesOf(`${k}#b`)];
  const [a, b] = k.split('|');
  return [bytesOf(a), bytesOf(b)];
}

/** Every block index of the diff exists in the views, every intra mark is inside its paragraph's text. */
function checkView(v) {
  for (const e of v.diff.edits) {
    for (const i of e.aBlocks) assert.ok(v.a.blocks[i], 'a block');
    for (const i of e.bBlocks) assert.ok(v.b.blocks[i], 'b block');
    for (const m of e.intra ?? []) {
      const block = (m.side === 'a' ? v.a.blocks[e.aBlocks[m.pairOffset]] : v.b.blocks[e.bBlocks[m.pairOffset]]);
      assert.equal(block.type, 'paragraph');
      const len = block.runs.reduce((s, r) => s + r.text.length, 0);
      assert.ok(m.startCh <= m.endCh && m.endCh <= len, 'intra mark inside the paragraph');
    }
  }
}

test('parity through the module: every capture facet (unlimited), the default limits where not limited', async () => {
  const { uc } = await fresh();
  let facets = 0, pairs = 0, limited = 0, defaults = 0;
  const mismatches = [];
  for (const [key, rec] of cap.records) {
    const [a, b] = sides(key);
    if (rec.has('error')) {
      assert.throws(() => uc.viewBytes(a, b), CompareError, key);
      continue;
    }
    pairs++;
    for (const [facet, opts] of [['diff', {}], ['diff-myers', { algorithm: 'myers' }], ['diff-nointra', { intraWord: false }]]) {
      if (!rec.has(facet)) continue;
      const v = uc.compare(a, b, { ...opts, unlimited: true });
      assert.equal(v.limited, false, key);
      if (facet === 'diff') checkView(v);
      facets++;
      if (digest(JSON.stringify(v.diff)) !== rec.get(facet)) mismatches.push(`${key} ${facet}`);
    }
    const d = uc.compare(a, b);
    if (d.limited) limited++;
    else { defaults++; if (digest(JSON.stringify(d.diff)) !== rec.get('diff')) mismatches.push(`${key} diff (default limits)`); }
  }
  console.log(`compare module parity: ${pairs} pairs, ${facets} facets (unlimited) + ${defaults} default-limit diffs equal; ${limited} limited; ${mismatches.length} mismatches`);
  assert.deepEqual(mismatches.filter((d) => !asWord(d)).slice(0, 20), []);
  for (const d of AS_WORD) assert.ok(mismatches.some((m) => m.includes(d)), `${d} still differs from 0.9`);
  assert.ok(pairs > 6000);
});

test('statuses: an unreadable side names the side', async () => {
  const { uc } = await fresh();
  const [ok] = sides([...cap.records.keys()][0]);
  for (const [a, b, side] of [[new Uint8Array(0), ok, 'a'], [ok, new Uint8Array([80, 75, 3, 4]), 'b'], [ok, ok.subarray(0, 100), 'b']]) {
    const e = (() => { try { uc.viewBytes(a, b); } catch (x) { return x; } return null; })();
    assert.ok(e instanceof CompareError);
    assert.equal(e.status, 5);
    assert.equal(e.side, side);
  }
  assert.throws(() => decodeView(new Uint8Array(10)), CompareError);
});

test('M4: 1,000 comparisons in one instance leave the live bytes where they were', async (t) => {
  const { uc, exports } = await fresh();
  if (uc.liveBytes() < 0) { t.skip('not a count build (the `count` feature)'); return; }
  const keys = [...cap.records.keys()].filter((k) => !cap.records.get(k).has('error'));
  const sample = keys.filter((_, i) => i % 211 === 0);
  // the largest pair of the capture by bytes
  let big = keys[0], bigLen = 0;
  for (const k of keys.filter((_, i) => i % 7 === 0)) { const [a, b] = sides(k); if (a.length + b.length > bigLen) { bigLen = a.length + b.length; big = k; } }
  const work = [...sample.map(sides), sides(big)];
  uc.compare(...work[0]);
  const base = uc.liveBytes();
  let peakMem = 0;
  for (let i = 0; i < 1000; i++) {
    const [a, b] = work[i % work.length];
    const v = uc.viewBytes(a, b, i % 3 === 0 ? { algorithm: 'myers' } : i % 3 === 1 ? { intraWord: false } : {});
    assert.ok(v.length > 28);
    if (i % 50 === 0) assert.throws(() => uc.viewBytes(a, new Uint8Array([1, 2, 3])), CompareError);
    assert.equal(uc.liveBytes(), base, `cycle ${i}`);
    peakMem = Math.max(peakMem, exports.memory.buffer.byteLength);
  }
  console.log(`compare M4: ${work.length} pairs (largest ${big}, ${bigLen} B of packages), live ${base} B after each of 1,000 cycles, heap ${peakMem} B`);
});
