// Gate W5: the PDF worker of the Write products (core/crates/uo-wasm/js/pdf-worker.mjs) as ONE self-contained ES module,
// `uo-pdf-worker.js`, next to the output that holds core/crates/uo-wasm/js/viewer.ts — that code starts it with
// `new URL('uo-pdf-worker.js', import.meta.url)`, a same-origin module worker (CSP `worker-src 'self'`; no blob:, no eval). It
// instantiates the page's compiled WebAssembly.Module (sent by the page), so it carries no .wasm of its own.
// Used by tools/build-pkg.mjs (the published packages: chunks/uo-pdf-worker.js) and tools/lib/engine-wasm.mjs (the demos and
// the site's live bundles).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The worker's file name (js/viewer.ts `PDF_WORKER_FILE`). */
export const PDF_WORKER_FILE = 'uo-pdf-worker.js';
/** The repository source whose output starts the worker: the worker goes next to that output. */
export const PDF_WORKER_HOLDER = 'core/crates/uo-wasm/js/viewer.ts';
/** The worker's source. */
export const PDF_WORKER_SOURCE = path.join(ROOT, 'core', 'crates', 'uo-wasm', 'js', 'pdf-worker.mjs');

const options = (outfile) => ({
  entryPoints: [PDF_WORKER_SOURCE], outfile, bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
  minify: true, legalComments: 'none', logLevel: 'warning',
});

/** Bundles the worker into `outfile` with the caller's esbuild (async). */
export async function buildPdfWorker(esbuild, outfile, { label = 'bundle' } = {}) {
  await esbuild.build(options(outfile));
  console.log(`${label}: ${path.relative(ROOT, outfile).replace(/\\/g, '/')} (the PDF worker)`);
}

/** The same, synchronously (esbuild's `buildSync`). */
export function buildPdfWorkerSync(esbuild, outfile, { label = 'bundle' } = {}) {
  esbuild.buildSync(options(outfile));
  console.log(`${label}: ${path.relative(ROOT, outfile).replace(/\\/g, '/')} (the PDF worker)`);
}
