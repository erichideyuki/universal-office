// Gate W5 (uo-bindings.md "Cancellable PDF (gate W5)"): `ViewerModule.pdf` of js/viewer.ts — the PDF of the Write products in a
// Web Worker (js/pdf-worker.mjs) or on the calling thread page by page, with `{ signal, monitor }`. Node has no Web Worker: the
// calling-thread path runs as is, the worker path through an in-process stand-in that runs the worker's own `runPdfRequest`
// (the request is structured-cloned, as `postMessage` does). Same build as write_api.test.mjs (any build with the write
// exports; the published one is fine):
//   cargo build -p uo-wasm --features write --target wasm32-unknown-unknown --profile wasm
//   UO_WASM_PATH=<that .wasm> node --test crates/uo-wasm/tests/write_pdf_task.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadViewerModule, setPdfWorker } from '../js/viewer.ts';
import { runPdfRequest } from '../js/pdf-worker.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const wasmPath = process.env.UO_WASM_PATH ?? join(here, '../../../target/wasm32-unknown-unknown/wasm/uo_wasm.wasm');
const bytes = readFileSync(wasmPath);
const exportsOf = WebAssembly.Module.exports(new WebAssembly.Module(bytes)).map((e) => e.name);
const skip = exportsOf.includes('uo_layout_pdf_begin') ? false : 'this build has no write exports with the PDF job (--features write)';
const mod = skip ? null : await loadViewerModule({ wasm: bytes });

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
const docsDir = join(repo, 'core/crates/uo-docx-layout/tests/captures/f8/docs');
// the largest committed fixture: several pages
const biggest = skip ? '' : readdirSync(docsDir).filter((f) => f.endsWith('.docx')).map((f) => [f, statSync(join(docsDir, f)).size]).sort((a, b) => b[1] - a[1])[0][0];
const docx = skip ? null : new Uint8Array(readFileSync(join(docsDir, biggest)));
const LAYOUT = { now: 1_768_478_400_000, tzOffsetMin: 0, hyphenationLanguages: ['pt-BR', 'en', 'es'], view: 'print' };
// the hyphenation patterns the document needs, registered as the viewer does (the worker gets them through `ops()`)
let patterns = 0;
if (!skip) {
  const d = mod.open(docx);
  for (const id of d.hyphenationPatterns(env, LAYOUT.hyphenationLanguages)) {
    const text = await mod.patternText(id);
    if (text) { env.registerHyphenation(text); patterns++; }
  }
  d.free();
}
const reference = (() => {
  if (skip) return null;
  const doc = mod.open(docx);
  const l = doc.layout(env, LAYOUT);
  const out = { pdf: l.pdf(), pages: l.pages.length };
  l.free();
  doc.free();
  return out;
})();
const src = () => ({ docx, env, layout: LAYOUT });
const same = (a, b) => a.length === b.length && Buffer.from(a).equals(Buffer.from(b));
const recorder = () => {
  const events = [];
  return { events, monitor: (m) => m.addEventListener('progress', (e) => { assert.equal(e.lengthComputable, true); events.push([e.loaded, e.total]); }) };
};
const progressOk = (events, pages) => {
  assert.deepEqual(events.map((e) => e[0]), Array.from({ length: pages + 1 }, (_, i) => i), 'loaded 0..pages, one event each');
  assert.ok(events.every((e) => e[1] === pages), 'total = pages, constant');
};

/** The stand-in of a module worker: runs the worker's `runPdfRequest` on a clone of the request, answering asynchronously. */
function fakeWorker(o = {}) {
  const w = {
    terminated: false, posted: 0, onmessage: null, onerror: null,
    terminate() { w.terminated = true; },
    postMessage(req) {
      w.posted++;
      const copy = structuredClone(req);
      setTimeout(() => {
        if (o.failToStart) { w.onerror?.({ preventDefault() {}, message: 'Failed to load the worker script' }); return; }
        void runPdfRequest(copy, (m) => { if (!w.terminated) setTimeout(() => { if (!w.terminated) w.onmessage?.({ data: structuredClone(m) }); }, 0); });
      }, 0);
    },
  };
  return w;
}

test('fixture: a document of several pages', { skip }, () => {
  assert.ok(reference.pages > 2, `${biggest}: ${reference.pages} pages`);
  assert.equal(env.ops().length, OPEN_FONTS.length + patterns, 'the fonts and patterns recorded for the worker');
  console.log(`${biggest}: ${reference.pages} pages, ${patterns} hyphenation pattern set(s)`);
});

test('an aborted signal rejects at once with its reason (no work, no monitor call)', { skip }, async () => {
  setPdfWorker(false);
  const before = mod.stats().handles;
  const ac = new AbortController();
  ac.abort();
  let called = false;
  const p = mod.pdf(src(), { signal: ac.signal, monitor: () => { called = true; } });
  await assert.rejects(p, (e) => e === ac.signal.reason && e.name === 'AbortError');
  assert.equal(called, false);
  assert.equal(mod.stats().handles, before);
});

test('calling thread: the bytes of layout.pdf(); monitor called synchronously; progress 0..pages', { skip }, async () => {
  setPdfWorker(false);
  const before = mod.stats().handles;
  const r = recorder();
  let sync = false;
  const p = mod.pdf(src(), { monitor: (m) => { sync = true; r.monitor(m); } });
  assert.equal(sync, true, 'monitor called before pdf() returned');
  const pdf = await p;
  assert.ok(same(pdf, reference.pdf), 'equal to the one-call PDF');
  progressOk(r.events, reference.pages);
  assert.equal(mod.stats().handles, before, 'the layout made for the PDF is freed');
});

test('calling thread: abort half-way rejects with the reason, frees everything, the next PDF works', { skip }, async () => {
  setPdfWorker(false);
  const before = mod.stats().handles;
  const ac = new AbortController();
  const reason = new Error('half-way');
  const seen = [];
  const half = Math.floor(reference.pages / 2);
  const p = mod.pdf(src(), {
    signal: ac.signal,
    monitor: (m) => m.addEventListener('progress', (e) => { seen.push(e.loaded); if (e.loaded === half) ac.abort(reason); }),
  });
  await assert.rejects(p, (e) => e === reason);
  assert.equal(seen.at(-1), half, 'no page after the abort');
  await new Promise((r) => setTimeout(r, 20)); // the loop sees the abort at its next turn and drops the job
  assert.equal(mod.stats().handles, before);
  assert.ok(same(await mod.pdf(src()), reference.pdf));
});

test('calling thread: AbortSignal.timeout rejects with a TimeoutError', { skip }, async () => {
  setPdfWorker(false);
  await assert.rejects(mod.pdf(src(), { signal: AbortSignal.timeout(1) }), (e) => e.name === 'TimeoutError');
});

test('worker: the replayed fonts and patterns give the same bytes; progress 0..pages; the worker is terminated', { skip }, async () => {
  const workers = [];
  setPdfWorker(() => { const w = fakeWorker(); workers.push(w); return w; });
  try {
    const r = recorder();
    const pdf = await mod.pdf(src(), { monitor: r.monitor });
    assert.equal(workers.length, 1);
    assert.equal(workers[0].terminated, true, 'one worker per PDF, terminated at the end');
    assert.ok(same(pdf, reference.pdf), 'the worker\'s PDF = the page\'s');
    progressOk(r.events, reference.pages);
  } finally {
    setPdfWorker(null);
  }
});

test('worker: abort half-way terminates it and rejects with the reason; the next PDF works', { skip }, async () => {
  const workers = [];
  setPdfWorker(() => { const w = fakeWorker(); workers.push(w); return w; });
  try {
    const ac = new AbortController();
    const half = Math.floor(reference.pages / 2);
    const p = mod.pdf(src(), { signal: ac.signal, monitor: (m) => m.addEventListener('progress', (e) => { if (e.loaded === half) ac.abort('stop'); }) });
    await assert.rejects(p, (e) => e === 'stop');
    assert.equal(workers[0].terminated, true);
    assert.ok(same(await mod.pdf(src()), reference.pdf));
    assert.equal(workers.length, 2, 'a new worker for the next PDF');
  } finally {
    setPdfWorker(null);
  }
});

test('worker that does not start (its file does not load): the calling thread writes the PDF', { skip }, async () => {
  const w = fakeWorker({ failToStart: true });
  setPdfWorker(() => w);
  try {
    const r = recorder();
    const pdf = await mod.pdf(src(), { monitor: r.monitor });
    assert.equal(w.terminated, true);
    assert.ok(same(pdf, reference.pdf));
    progressOk(r.events, reference.pages);
  } finally {
    setPdfWorker(null);
  }
});

test('no Worker in the environment (Node): the default source falls back to the calling thread', { skip }, async () => {
  setPdfWorker(null);
  assert.equal(typeof Worker, 'undefined');
  assert.ok(same(await mod.pdf(src()), reference.pdf));
});

test('count build: finished and aborted PDFs leave no live bytes', { skip: skip || (mod.stats().live === null ? 'not the count build' : false) }, async () => {
  setPdfWorker(false);
  await mod.pdf(src()); // warm-up: the environment's face caches
  const before = mod.stats().live;
  for (let i = 0; i < 3; i++) {
    await mod.pdf(src());
    const ac = new AbortController();
    await assert.rejects(mod.pdf(src(), { signal: ac.signal, monitor: (m) => m.addEventListener('progress', (e) => { if (e.loaded === 2) ac.abort(); }) }));
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(mod.stats().live, before);
});
