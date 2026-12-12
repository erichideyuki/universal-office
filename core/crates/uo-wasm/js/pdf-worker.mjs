// Gate W5: the Web Worker that writes the PDF of a Write document off the page's main thread (record
// core/docs/modules/uo-bindings.md "Cancellable PDF (gate W5)"). The page (js/pdf-task.mjs `runPdf`) sends ONE request and the
// worker answers with progress messages and the file; an abort terminates the worker (the reliable cancel: its wasm memory goes
// with it), and the next PDF starts a new one. Plain ES module with no DOM: the published packages ship it bundled as
// `chunks/uo-pdf-worker.js` (tools/build-pkg.mjs, tools/lib/engine-wasm.mjs), loaded by URL (CSP `worker-src 'self'`, no blob:).
//
// Request (posted once): `{ module, docx, ops, layout, pdf }`
//   module  the compiled WebAssembly.Module of the page's Write module (instantiated here: no fetch, no compile)
//   docx    the document's bytes
//   ops     the page environment's fonts and hyphenation patterns, in order (`ViewerEnv.ops()` of js/viewer.ts):
//           { t: 'asset', family, variant, bytes, advances } | { t: 'family', family, source, embeddable, faces } | { t: 'hyph', text }
//           | { t: 'cjk', bytes } (the CJK slice table)
//   layout  the layout options (`WriteDocument.layout`)
//   pdf     the PDF options (`{ compress, untrusted }`)
// Answers: { t: 'pages', total } once laid out, { t: 'page', done, total } after each page, then { t: 'done', chunks, length }
// (the chunks' buffers transferred) or { t: 'error', name, message, code, stage }.

import { bindWrite, writeImports } from './write.mjs';

const scope = /** @type {any} */ (globalThis);

/** Runs one request; `post(message, transfer?)` answers. Exported for the tests (an in-process transport). */
export async function runPdfRequest(req, post) {
  try {
    const { imports, host } = writeImports();
    const instance = await WebAssembly.instantiate(req.module, imports);
    const uo = bindWrite(instance.exports, host);
    const env = uo.newEnv();
    for (const op of req.ops ?? []) {
      try {
        if (op.t === 'asset') env.pushAsset(op.family, op.variant, op.bytes, op.advances);
        else if (op.t === 'family') env.pushFamily(op.family, { source: op.source, embeddable: op.embeddable, faces: op.faces });
        else if (op.t === 'hyph') env.registerHyphenation(op.text);
        else if (op.t === 'cjk') env.setCjkSlices(op.bytes);
      } catch { /* the page's environment refused it too (or will): the layout falls back as there */ }
    }
    const doc = uo.open(req.docx);
    const layout = doc.layout(env, req.layout ?? {});
    const job = layout.pdfJob(req.pdf ?? {});
    const total = job.pages;
    post({ t: 'pages', total });
    while (job.done < total) post({ t: 'page', done: job.step(), total });
    const { chunks, length } = job.finish();
    post({ t: 'done', chunks, length }, chunks.map((c) => c.buffer));
  } catch (e) {
    const err = /** @type {any} */ (e);
    post({ t: 'error', name: err?.name ?? 'Error', message: err?.message ?? String(e), code: err?.code, stage: err?.stage });
  }
}

// a dedicated worker: answer the one request (the page terminates the worker afterwards)
if (typeof scope.WorkerGlobalScope === 'function' && scope instanceof scope.WorkerGlobalScope) {
  scope.onmessage = (ev) => { void runPdfRequest(ev.data, (m, t) => scope.postMessage(m, t ?? [])); };
}
