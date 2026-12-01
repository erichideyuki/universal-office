// vitest setup of the Write packages (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"): the components
// fetch their engine next to their module (`new URL('uo-write-editor.wasm', import.meta.url)`, a file: URL under vitest, which
// Node's fetch refuses). This answers those URLs with the builds of write-engine.ts (UO_WRITE_EDITOR_WASM, UO_WRITE_WASM,
// UO_DOC_WASM; a missing build answers 404, so the element reports its engine error and the test that needs it fails or is
// skipped by `hasEditorEngine`).
import { existsSync, readFileSync } from 'node:fs';
import { EDITOR_WASM, VIEWER_WASM } from './write-engine.js';

const DOC_WASM = process.env.UO_DOC_WASM ?? '';
const FILES: Record<string, string> = { 'uo-write-editor.wasm': EDITOR_WASM, 'uo-write.wasm': VIEWER_WASM, 'uo-doc.wasm': DOC_WASM };
const cache = new Map<string, Uint8Array>();
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const name = url.startsWith('file:') ? url.split(/[?#]/)[0]!.split('/').pop()! : '';
  const file = FILES[name];
  if (file !== undefined) {
    if (!file || !existsSync(file)) return new Response(null, { status: 404 });
    let bytes = cache.get(file);
    if (!bytes) { bytes = new Uint8Array(readFileSync(file)); cache.set(file, bytes); }
    return new Response(bytes.slice(), { status: 200, headers: { 'content-type': 'application/wasm' } });
  }
  return realFetch(input, init);
}) as typeof fetch;
