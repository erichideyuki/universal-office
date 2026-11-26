// W1 (wave B): the `.doc` converter module `uo-doc.wasm` (feature `write-doc`, src/doc.rs, js/doc.mjs; record
// core/docs/modules/uo-bindings.md "Write viewer and .doc without the TS engine (as built)") at its JS boundary:
//
// - over the D4 corpus (the 11 committed `.doc` and the 4,008 mutations `uo-docx/tests/parity/doc.capture` records), every
//   status and every output byte equals the native D4 export (`tests/doc_convert.digests`, written and checked natively by
//   tests/doc_native.rs, which also checks every status against the FROZEN TS class and every package's parts against the TS);
// - the viewer module opens each converted fixture and lays it out;
// - errors come back as `DocError` statuses; the heap reserve covers each conversion (no `memory.grow` inside the call: iOS
//   15.4); `convertDoc` compiles once and converts in a fresh instance each time;
// - M4 (count build): 10,000 refused and 300 accepted conversions in one instance leave the live bytes where they were.
//
//   cargo build -p uo-wasm --no-default-features --features write-doc,count --target wasm32-unknown-unknown --profile wasm  (-> UO_DOC_WASM)
//   cargo build -p uo-wasm --no-default-features --features write --target wasm32-unknown-unknown --profile wasm            (-> UO_WASM_PATH)
//   UO_DOC_WASM=<it> UO_WASM_PATH=<viewer> node --test crates/uo-wasm/tests/doc_api.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { bindDoc, convertDoc, docStats, isCompoundFile, DocError } from '../js/doc.mjs';
import { loadWrite } from '../js/write.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const docPath = process.env.UO_DOC_WASM;
if (!docPath) throw new Error('set UO_DOC_WASM to a `write-doc` (count) build of uo-wasm');
const docBytes = readFileSync(docPath);
const docModule = await WebAssembly.compile(docBytes);
const fresh = async () => bindDoc((await WebAssembly.instantiate(docModule, {})).exports);
const FIX = join(here, '../../../tests/fixtures/docx/doc');

/** the `doc/` and `mut/` records of the D4 capture, in capture order: `{ key, facets }` */
function records() {
  const out = [];
  for (const line of readFileSync(join(here, '../../uo-docx/tests/parity/doc.capture'), 'utf8').split('\n')) {
    if (!line.startsWith('doc/') && !line.startsWith('mut/')) continue;
    const [key, ...rest] = line.replace(/\r$/, '').split('\t');
    out.push({ key, facets: new Map(rest.map((f) => { const i = f.indexOf('='); return [f.slice(0, i), f.slice(i + 1)]; })) });
  }
  return out;
}

/** the input of a record: the fixture with its edits and cut (uo-docx `doc_support::input_bytes`) */
const fixtures = new Map();
function input(rec) {
  const name = rec.key.split('/')[1];
  if (!fixtures.has(name)) fixtures.set(name, new Uint8Array(readFileSync(join(FIX, `${name}.doc`))));
  const b = fixtures.get(name).slice();
  const edits = rec.facets.get('edits');
  if (edits && edits !== '-') for (const e of edits.split(',')) { const [p, v] = e.split(':').map(Number); if (p < b.length) b[p] = v; }
  const cut = rec.facets.get('cut');
  return cut && cut !== '-' ? b.subarray(0, Number(cut)) : b;
}

const sha = (b) => createHash('sha256').update(b).digest('hex');
const enc = new TextEncoder();

test('the D4 corpus: every status and every .docx byte equals the native export (doc_convert.digests)', async () => {
  const pinned = readFileSync(join(here, 'doc_convert.digests'), 'utf8').replace(/\r\n/g, '\n').split('\n').filter((l) => l && !l.startsWith('#'));
  const want = new Map(pinned.map((l) => { const [k, ...r] = l.split('\t'); return [k, r.join('\t')]; }));
  const conv = await fresh();
  const agg = createHash('sha256');
  let muts = 0, ok = 0, prot = 0, refused = 0, limit = 0, docs = 0;
  for (const rec of records()) {
    let status = 0, out;
    try { out = conv.convert(input(rec)); } catch (e) {
      assert.ok(e instanceof DocError, `${rec.key}: ${e}`);
      status = e.status;
      out = enc.encode(e.detail);
    }
    const pin = status === 0 ? `${out.length}:${sha(out)}` : '-';
    const line = `${rec.key}\t${status}\t${pin}`;
    if (rec.key.startsWith('doc/')) {
      docs++;
      assert.equal(`${status}\t${pin}`, want.get(rec.key), rec.key);
    } else {
      muts++;
      agg.update(`${line}\n`);
      if (status === 0) ok++; else if (status === 4) prot++; else if (status === 7) limit++; else refused++;
    }
  }
  assert.equal(`${muts}\tok=${ok} protected=${prot} refused=${refused} limit=${limit}\t${agg.digest('hex')}`, want.get('mut'), 'the mutations');
  console.log(`# ${docs} fixtures and ${muts} mutations: ${ok} converted, ${prot} password-protected, ${refused} refused, ${limit} at a limit — equal to the native bytes`);
});

test('the viewer module opens every converted fixture', { skip: !process.env.UO_WASM_PATH }, async () => {
  const { uo } = await loadWrite({ engine: 'wasm', wasm: new Uint8Array(readFileSync(process.env.UO_WASM_PATH)) });
  const env = uo.newEnv();
  const fonts = join(here, '../../../../site/assets/fonts');
  for (const [v, f] of [['regular', 'regular'], ['bold', 'bold'], ['italic', 'italic'], ['boldItalic', 'bolditalic']]) {
    env.pushAsset('Liberation Sans', v, new Uint8Array(readFileSync(join(fonts, `liberationsans-${f}.ttf`))));
  }
  const conv = await fresh();
  for (const f of ['caracteres', 'cp1252', 'degrades', 'estilos', 'formas', 'imagens', 'listas', 'notas-campos', 'paragrafos', 'secoes', 'tabelas']) {
    const bytes = new Uint8Array(readFileSync(join(FIX, `${f}.doc`)));
    assert.ok(isCompoundFile(bytes), f);
    const doc = uo.open(conv.convert(bytes));
    const l = doc.layout(env, { now: 0, tzOffsetMin: 0 });
    assert.ok(l.pageCount >= 1, `${f}: pages`);
    l.free(); doc.free();
  }
  env.free();
});

test('errors: not a .doc, empty, a truncated Compound File, a password-protected one', async () => {
  const conv = await fresh();
  assert.throws(() => conv.convert(new Uint8Array([1, 2, 3])), (e) => e instanceof DocError && e.status === 3);
  assert.throws(() => conv.convert(new Uint8Array(0)), (e) => e instanceof DocError && e.status === 3);
  const b = new Uint8Array(readFileSync(join(FIX, 'caracteres.doc')));
  assert.throws(() => conv.convert(b.subarray(0, 600)), (e) => e instanceof DocError && e.status === 3);
  const enc = records().find((r) => r.facets.get('convert') === 'encrypted');
  assert.ok(enc, 'an encrypted mutation in the capture');
  assert.throws(() => conv.convert(input(enc)), (e) => e instanceof DocError && e.status === 4);
  assert.equal(isCompoundFile(new Uint8Array([0x50, 0x4b, 3, 4])), false);
});

test('the heap reserve covers each conversion (no memory.grow inside the call)', async () => {
  let start = 0;
  for (const f of ['caracteres', 'cp1252', 'degrades', 'estilos', 'formas', 'imagens', 'listas', 'notas-campos', 'paragrafos', 'secoes', 'tabelas']) {
    const conv = await fresh();
    start ||= conv.memoryBytes();
    const bytes = new Uint8Array(readFileSync(join(FIX, `${f}.doc`)));
    conv.convert(bytes);
    assert.equal(conv.lastGrew(), false, `${f}: grew during the call`);
    console.log(`# ${f}.doc: ${bytes.length} B in, memory ${(conv.memoryBytes() / 1048576).toFixed(1)} MiB (start ${(start / 1048576).toFixed(1)} MiB)`);
  }
});

test('convertDoc: one compile, a fresh instance per conversion, the same bytes', async () => {
  const bytes = new Uint8Array(readFileSync(join(FIX, 'tabelas.doc')));
  const a = await convertDoc(bytes, { wasm: docBytes });
  const b = await convertDoc(bytes, { wasm: docBytes });
  assert.deepEqual(a, b);
  assert.deepEqual(a, (await fresh()).convert(bytes));
  assert.equal(docStats.conversions, 2);
  assert.equal(docStats.instances, 2);
  await assert.rejects(convertDoc(bytes, {}), (e) => e instanceof DocError && e.status === 14);
  await assert.rejects(convertDoc(new Uint8Array([1, 2]), { wasm: docBytes }), (e) => e instanceof DocError && e.status === 3);
});

test('M4: 10,000 refused conversions and 300 conversions in one instance leave the live bytes', async () => {
  const conv = await fresh();
  assert.notEqual(conv.liveBytes(), null, 'UO_DOC_WASM must be the count build (write-doc,count)');
  const junk = new Uint8Array(4096).fill(7);
  junk.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const small = new Uint8Array(readFileSync(join(FIX, 'paragrafos.doc')));
  conv.convert(small);
  const base = conv.liveBytes();
  for (let i = 0; i < 10_000; i++) { try { conv.convert(junk); } catch { /* refused */ } }
  assert.equal(conv.liveBytes(), base, 'refused conversions');
  for (let i = 0; i < 300; i++) conv.convert(small);
  assert.equal(conv.liveBytes(), base, 'conversions');
  console.log(`# M4: live ${base} B after 10,000 refused and 300 converted (memory ${(conv.memoryBytes() / 1048576).toFixed(1)} MiB)`);
});
