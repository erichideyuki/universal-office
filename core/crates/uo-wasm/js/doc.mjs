// The JS side of the Write `.doc` converter module `uo-doc.wasm` (feature `write-doc`, src/doc.rs; record
// core/docs/modules/uo-bindings.md "Write viewer and .doc without the TS engine (as built)"): `.doc` (Word 97-2003) bytes in, the
// `.docx` bytes of the D4 port out, which the viewer or the editor module then opens. Loaded ONLY when a `.doc` is opened.
//
//   const conv = bindDoc((await WebAssembly.instantiate(moduleBytes, {})).instance.exports);
//   const docx = conv.convert(docBytes);           // throws DocError (3 not a .doc, 4 password-protected, 7 a limit)
//
//   // or, once per page: compile the module once, convert each file in a FRESH instance that is dropped afterwards
//   const docx = await convertDoc(docBytes, { wasm: new URL('uo-doc.wasm', import.meta.url) });
//
// The result comes back in a `Buf` of render.mjs (explicit `free()` + a FinalizationRegistry): `take()` copies the bytes out and
// frees the result. Each conversion of `convertDoc` runs in a fresh instance, so the heap a conversion grows (several times the
// input) is not kept by the page; a trap retries once on a fresh instance with a larger reserve (iOS 15.4, as the `.ppt`/`.xls`
// converters).
import { bindRender } from './render.mjs';

const dec = new TextDecoder();
const STATUS = { 3: 'not a readable Word 97-2003 document', 4: 'the document is password-protected', 7: 'a limit of the conversion was reached', 11: 'null result', 14: 'no .doc converter module' };

/** A refused conversion: `status` 3 not a `.doc` (or damaged, Word 6/95), 4 password-protected, 7 a limit; `detail` the converter's message. */
export class DocError extends Error {
  constructor(status, what, detail = '') {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ''}`);
    this.name = 'DocError';
    this.status = status;
    this.detail = detail;
  }
}

/** The signature of a Compound File (`D0 CF 11 E0 A1 B1 1A E1`): a `.doc` (or another legacy Office file). */
export function isCompoundFile(bytes) {
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  return !!bytes && bytes.length >= 8 && sig.every((b, i) => bytes[i] === b);
}

/**
 * The heap reserved before a conversion (bytes): `DOC_RESERVE_MIN + DOC_RESERVE_PER_BYTE * input`, times `scale` (the pattern of
 * `pptReserveBytes`: iOS 15.4 traps on `memory.grow` inside a call). Measured over the 11 committed `.doc` (fresh instance, no
 * reserve): a conversion grew the heap by 0.56–0.63 MiB for 23–38 KB in (17–25 times the input, mostly the fixed cost of the reader
 * and the zip); the 8 MiB floor covers those many times over, and 16 bytes per input byte keeps a margin for large files
 * (tests/doc_api.test.mjs asserts that no fixture grows memory inside the call).
 */
export const DOC_RESERVE_MIN = 8 << 20;
export const DOC_RESERVE_PER_BYTE = 16;
/** the cap of one reservation (a larger document grows the rest during the call) */
export const DOC_RESERVE_MAX = 512 << 20;
export const docReserveBytes = (len, scale = 1) => Math.min(DOC_RESERVE_MAX, Math.ceil(scale * (DOC_RESERVE_MIN + DOC_RESERVE_PER_BYTE * len)));

/** The converter over one instance's exports. */
export function bindDoc(w) {
  const { Buf, put } = bindRender(w);
  let grew = false;
  const reserve = (n) => {
    try { w.uo_free_bytes(w.uo_alloc_bytes(n), n); } catch { /* no reserve: the conversion grows on its own */ }
  };
  return {
    /** `.doc` → `.docx` bytes; `opts.reserveScale`: the multiple of `docReserveBytes` reserved first (default 1) */
    convert(bytes, opts) {
      reserve(docReserveBytes(bytes.length, opts?.reserveScale ?? 1));
      const p = bytes.length === 0 ? 0 : put(bytes);
      const before = w.memory.buffer.byteLength;
      const ptr = w.uo_doc_convert(p, bytes.length);
      grew = w.memory.buffer.byteLength !== before;
      const { status, data } = new Buf(ptr).take();
      if (status !== 0) throw new DocError(status, 'doc convert', dec.decode(data));
      return data;
    },
    /** whether the last conversion grew the module's memory during the call (the reserve was short) */
    lastGrew: () => grew,
    /** the bytes of the module's memory */
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => (w.uo_doc_live_bytes ? Number(w.uo_doc_live_bytes()) : null),
  };
}

const fetchBytes = async (src) => {
  const r = await src;
  if (r instanceof Uint8Array) return r;
  if (r instanceof ArrayBuffer || ArrayBuffer.isView(r)) return new Uint8Array(r.buffer ?? r, r.byteOffset ?? 0, r.byteLength);
  const res = typeof r === 'string' || r instanceof URL ? await fetch(r) : r; // a Response
  if (!res.ok) throw new Error(`${res.url || 'uo-doc.wasm'}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

/** compiled modules by source (a URL string, or the source object itself): compiled once per page */
const compiled = new Map();
const keyOf = (src) => (typeof src === 'string' || src instanceof URL ? String(src) : src);

/** How many conversions ran and how many instances were made (the harnesses read it). */
export const docStats = { conversions: 0, instances: 0 };

/**
 * `.doc` → `.docx` bytes with the converter module `opts.wasm` (bytes, URL, `Response` or a promise of one), compiled once per page
 * and source; every conversion runs in a FRESH instance dropped afterwards. Throws `DocError`, or the module's load error.
 */
export async function convertDoc(bytes, opts = {}) {
  const src = opts.wasm;
  if (src === undefined) throw new DocError(14, 'doc convert');
  const key = keyOf(src);
  let m = compiled.get(key);
  if (!m) {
    m = fetchBytes(src).then((b) => WebAssembly.compile(b));
    compiled.set(key, m);
    m.catch(() => { if (compiled.get(key) === m) compiled.delete(key); });
  }
  const module = await m;
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const conv = bindDoc((await WebAssembly.instantiate(module, {})).exports);
    docStats.instances++;
    try {
      const out = conv.convert(bytes, { reserveScale: scale });
      docStats.conversions++;
      return out;
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 1) throw e;
      scale = Math.max(scale * 4, (2 * conv.memoryBytes()) / docReserveBytes(bytes.length));
    }
  }
}
