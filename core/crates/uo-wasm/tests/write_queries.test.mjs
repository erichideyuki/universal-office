// W2 (wave B): the viewer module's document queries (src/write.rs `uo_write_links`, `uo_write_custom_inlines`,
// `uo_write_bookmark_block`, `uo_layout_inline_boxes`, `uo_layout_measure_text`, `uo_layout_link_texts`; record
// core/docs/modules/uo-bindings.md "Write viewer and .doc without the TS engine (as built)") through js/write.mjs, over the f8
// fixtures (links, bookmarks and plugin inlines): shapes and invariants, null handles, and M4 at the boundary (10,000 calls of
// each query leave the live bytes where they were). Their parity with the frozen TS viewer (`getLinks`, `getCustomInlines`,
// `goToBookmark`, the plugin renderer's draw contexts and `measureText`, the click details) is the Chromium harness's
// (tests/browser/viewer_switch.mjs, facets links/inlines/bookmarks/inlineDraws/clicks).
//   cargo build -p uo-wasm --no-default-features --features count,write --target wasm32-unknown-unknown --profile wasm
//   UO_WASM_PATH=<that .wasm> node --test crates/uo-wasm/tests/write_queries.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeImports, bindWrite } from '../js/write.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const wasmPath = process.env.UO_WASM_PATH;
if (!wasmPath) throw new Error('set UO_WASM_PATH to a `count,write` build of uo-wasm');
const { imports, host } = writeImports();
const { instance } = await WebAssembly.instantiate(readFileSync(wasmPath), imports);
const w = instance.exports;
const uo = bindWrite(w, host);
const live = () => w.uo_memory_live_bytes();
const DOCS = join(repo, 'core/crates/uo-docx-layout/tests/captures/f8/docs');
const files = readdirSync(DOCS).filter((f) => f.endsWith('.docx')).sort().slice(0, 12);
const env = uo.newEnv();
for (const [family, dir, stem] of [['Liberation Sans', 'site/assets/fonts', 'liberationsans'], ['Carlito', 'shared/fonts/files', 'carlito']]) {
  env.pushFamily(family, { source: 'installed', embeddable: true, faces: ['regular', 'bold', 'italic', 'bolditalic'].map((s, i) => ({ variant: ['regular', 'bold', 'italic', 'boldItalic'][i], bytes: readFileSync(join(repo, dir, `${stem}-${s}.ttf`)) })) });
}
const OPTS = { generation: 1, now: 1_768_478_400_000, tzOffsetMin: 0 };

test('links, plugin inlines, bookmarks, inline boxes, link texts: shapes and invariants over the f8 fixtures', () => {
  let links = 0, inlines = 0, boxes = 0, marks = 0;
  for (const f of files) {
    const doc = uo.open(new Uint8Array(readFileSync(join(DOCS, f))));
    const l = doc.layout(env, OPTS);
    const ls = doc.links();
    for (const k of ls) {
      assert.equal(typeof k.text, 'string', f);
      assert.ok((k.address === undefined) !== (k.anchor === undefined), `${f}: address xor anchor`);
      if (k.anchor !== undefined) { const b = doc.bookmarkBlock(k.anchor); if (b !== null) { marks++; assert.ok(Number.isInteger(b) && b >= 0, f); } }
    }
    assert.equal(doc.bookmarkBlock('\u0000 no such bookmark'), null);
    const ci = doc.customInlines();
    for (const c of ci) {
      assert.equal(typeof c.type, 'string'); assert.equal(typeof c.fallbackText, 'string');
      assert.ok(doc.customInlines(c.type).length >= 1, `${f}: by type ${c.type}`);
    }
    assert.deepEqual(doc.customInlines('no.such.type'), []);
    const ib = l.inlineBoxes();
    const types = new Set(ci.map((c) => c.type));
    for (const b of ib) {
      assert.ok(types.has(b.value.type), `${f}: box of a known inline`);
      assert.ok(b.w > 0 && b.h > 0 && b.sizePt > 0 && /^[0-9A-Fa-f]{6}$|^auto$/.test(b.color), `${f}: ${JSON.stringify(b).slice(0, 200)}`);
      assert.equal(typeof b.props, 'object');
      const m = l.measureText(b.face, b.sizePt, b.value.fallbackText);
      assert.ok(Number.isFinite(m) && m >= 0, `${f}: measureText`);
    }
    // without a face: `text.length * sizePt * 10` (UTF-16 units), as the TS
    assert.equal(l.measureText(-1, 12, 'abç😀'), 5 * 12 * 10);
    assert.equal(l.linkTexts().length, l.runBoxes('links').length, `${f}: one text per link box`);
    links += ls.length; inlines += ci.length; boxes += ib.length;
    l.free(); doc.free();
  }
  console.log(`# ${files.length} documents: ${links} links (${marks} anchors with a bookmark), ${inlines} plugin inlines, ${boxes} inline boxes`);
  assert.ok(links > 0 && inlines > 0 && boxes > 0 && marks > 0, 'the fixtures exercise every query');
});

test('null handles and a text that is not UTF-8', () => {
  const take = (p) => { const s = w.uo_buf_status(p); w.uo_buf_free(p); return s; };
  assert.equal(take(w.uo_write_links(0)), 11);
  assert.equal(take(w.uo_write_custom_inlines(0, 0, 0, 0)), 11);
  assert.equal(w.uo_write_bookmark_block(0, 0, 0), -1);
  assert.equal(take(w.uo_layout_inline_boxes(0)), 11);
  assert.equal(take(w.uo_layout_link_texts(0)), 11);
  assert.ok(Number.isNaN(w.uo_layout_measure_text(0, -1, 10, 0, 0)));
  const doc = uo.open(new Uint8Array(readFileSync(join(DOCS, files[0]))));
  const bad = w.uo_alloc_bytes(2);
  new Uint8Array(w.memory.buffer, bad, 2).set([0xff, 0xfe]);
  // the private handle of the binding is not reachable: a bad type string through the export of a fresh document handle
  const ptr = w.uo_write_open(...(() => { const b = readFileSync(join(DOCS, files[0])); const p = w.uo_alloc_bytes(b.length); new Uint8Array(w.memory.buffer, p, b.length).set(b); return [p, b.length]; })());
  assert.equal(take(w.uo_write_custom_inlines(ptr, bad, 2, 1)), 5);
  w.uo_write_document_free(ptr);
  doc.free();
});

test('M4: 10,000 calls of each query leave the live bytes', () => {
  assert.ok(live() >= 0, 'UO_WASM_PATH must be the count build (count,write)');
  const doc = uo.open(new Uint8Array(readFileSync(join(DOCS, files[0]))));
  const l = doc.layout(env, OPTS);
  const once = () => { doc.links(); doc.customInlines(); doc.customInlines('chip'); doc.bookmarkBlock('bm1'); l.inlineBoxes(); l.linkTexts(); l.measureText(0, 11, 'Integridade'); };
  once();
  const base = live();
  for (let i = 0; i < 10_000; i++) once();
  assert.equal(live(), base);
  l.free(); doc.free();
  console.log(`# M4: live ${base} B before and after 10,000 rounds of the six queries`);
});
