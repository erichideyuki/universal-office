// Gate W5 follow-up: the PDF of an EDITED document with tracked changes by several authors has the screen's marks and colours.
// The editor writes its PDF from the saved bytes (the worker, or the calling thread's fallback) with the session's revision view
// (`sessionRevisionView`, write/packages/editor/src/pdf-revisions.ts → `LayoutOptions.revisionView` → uo_write_document_revision_view):
// the Display for Review mode, the "Show Markup" filters and the session's author order, which the tracked-change colours come
// from and a reopened document would not keep. Compared here, per author, with the session's own layout (what the screen
// paints): the colours of the PDF content streams. Needs the session build (the editor's module):
//   cargo build -p uo-wasm --features session,count --target wasm32-unknown-unknown --profile wasm
//   UO_WASM_PATH=<that .wasm> node --test crates/uo-wasm/tests/write_pdf_revisions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadViewerModule, setPdfWorker } from '../js/viewer.ts';
import { bindSession } from '../js/session.mjs';
import { runPdfRequest } from '../js/pdf-worker.mjs';
import { sessionRevisionView } from '../../../../write/packages/editor/src/pdf-revisions.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const wasmPath = process.env.UO_WASM_PATH ?? join(here, '../../../target/wasm32-unknown-unknown/wasm/uo_wasm.wasm');
const bytes = readFileSync(wasmPath);
const names = WebAssembly.Module.exports(new WebAssembly.Module(bytes)).map((e) => e.name);
const skip = names.includes('uo_session_open') && names.includes('uo_write_document_revision_view') ? false : 'needs the session build with uo_write_document_revision_view';
const mod = skip ? null : await loadViewerModule({ wasm: bytes });
const ss = skip ? null : bindSession(mod.exports, mod.binding);

const OPEN_FONTS = [
  ['Liberation Sans', 'site/assets/fonts', 'liberationsans'],
  ['Liberation Serif', 'shared/fonts/files', 'liberationserif'],
  ['Liberation Mono', 'shared/fonts/files', 'liberationmono'],
  ['Carlito', 'shared/fonts/files', 'carlito'],
  ['Caladea', 'shared/fonts/files', 'caladea'],
];
const VARIANTS = ['regular', 'bold', 'italic', 'boldItalic'];
const env = mod?.newEnv({ page: true });
for (const [family, dir, stem] of skip ? [] : OPEN_FONTS) {
  const faces = ['regular', 'bold', 'italic', 'bolditalic'].map((s, i) => ({ variant: VARIANTS[i], bytes: new Uint8Array(readFileSync(join(repo, dir, `${stem}-${s}.ttf`))) }));
  env.pushFamily(family, { source: 'installed', embeddable: true, faces });
}
// four authors' insertions and deletions (Word oracle fixture)
const docx = skip ? null : new Uint8Array(readFileSync(join(repo, 'core/tests/fixtures/word-layout-oracle/revisions/mk-text.docx')));
const OPTS = { now: 1_768_478_400_000, tzOffsetMin: 0, hyphenationLanguages: ['pt-BR', 'en', 'es'], view: 'print' };
const decoder = new TextDecoder('latin1');

/** The colours of the uncompressed PDF content (fill `rg` and stroke `RG`), as a sorted multiset. */
const colours = (pdf) => {
  const out = [];
  for (const m of decoder.decode(pdf).matchAll(/(?:^|\s)([\d.]+) ([\d.]+) ([\d.]+) (rg|RG)(?=\s)/g)) out.push(`${m[1]} ${m[2]} ${m[3]} ${m[4]}`);
  return out.sort();
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fakeWorker = () => {
  const w = { onmessage: null, onerror: null, terminate() { w.dead = true; }, postMessage(req) {
    const copy = structuredClone(req);
    setTimeout(() => void runPdfRequest(copy, (m) => { if (!w.dead) setTimeout(() => w.onmessage?.({ data: structuredClone(m) }), 0); }), 0);
  } };
  return w;
};

/** A session of the fixture with a tracked insertion by a NEW author at the start (so a reopened document reads them in another order). */
function edited() {
  const s = ss.open(docx, { protected: false, author: 'Zed', env: env.inner });
  s.command({ t: 'settings', v: { t: 'setTracking', on: true } });
  s.setSelection({ para: 0, offset: 0 }, { para: 0, offset: 0 });
  s.type('Zed was here. ');
  return s;
}

/** The session's own layout (the screen) as a PDF, and the three paths of the editor's PDF from the saved bytes. */
async function paths(s) {
  const inner = s.layout(env.inner, OPTS);
  const screen = mod.adopt(inner).pdf({ compress: false });
  const revisionView = sessionRevisionView(s);
  const src = { docx: s.save(), env, layout: { ...OPTS, revisionView }, pdf: { compress: false } };
  setPdfWorker(false);
  const thread = await mod.pdf(src);
  setPdfWorker(fakeWorker);
  const worker = await mod.pdf(src);
  setPdfWorker(null);
  // what 0.10 wrote before the follow-up: the mode only, the reopened document's author order
  const modeOnly = await (setPdfWorker(false), mod.pdf({ ...src, layout: { ...OPTS, revisions: revisionView.mode } }));
  setPdfWorker(null);
  return { screen, thread, worker, modeOnly, revisionView };
}

test('fixture and edit: tracked changes by five authors, the new one first in the document', { skip }, () => {
  const s = edited();
  const v = sessionRevisionView(s);
  assert.ok(v.order.length >= 5, `authors ${v.order.join(', ')}`);
  assert.ok(v.order.includes('Zed'));
  s.free();
});

test('All Markup: every author\'s colour in the PDF (worker and calling thread) equals the screen\'s', { skip }, async () => {
  const s = edited();
  const p = await paths(s);
  const screen = colours(p.screen);
  assert.ok(screen.length > 0);
  assert.ok(same(colours(p.worker), screen), 'worker = screen');
  assert.ok(same(colours(p.thread), screen), 'calling thread = screen');
  // the guard of this test: without the session's author order (the mode alone, the reopened document's order) they differ
  assert.ok(!same(colours(p.modeOnly), screen), 'the mode alone gives other colours (the case this fixes)');
  console.log(`order ${p.revisionView.order.join(' > ')}; ${new Set(screen).size} distinct colours; the mode alone ${same(colours(p.modeOnly), screen) ? 'agrees' : 'DIFFERS (the reopened order)'}`);
  s.free();
});

test('Show Markup filters (one author hidden, no formatting) and Simple Markup: the PDF equals the screen too', { skip }, async () => {
  const s = edited();
  const order = sessionRevisionView(s).order;
  s.command({ t: 'revision', v: { t: 'setMarkupOptions', formatting: false, authors: { value: order.filter((a) => a !== order[1]) } } });
  let p = await paths(s);
  assert.equal(p.revisionView.formatting, false);
  assert.ok(Array.isArray(p.revisionView.authors) && p.revisionView.authors.length === order.length - 1, JSON.stringify(p.revisionView.authors));
  assert.ok(same(colours(p.worker), colours(p.screen)), 'filters: worker = screen');
  assert.ok(same(colours(p.thread), colours(p.screen)), 'filters: calling thread = screen');
  s.command({ t: 'settings', v: { t: 'setMarkup', mode: 'simple' } });
  p = await paths(s);
  assert.equal(p.revisionView.mode, 'simple');
  assert.ok(same(colours(p.worker), colours(p.screen)), 'simple: worker = screen');
  s.free();
});
