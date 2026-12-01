import {
  CompareError,
  compareSource
} from "./chunk-YCC4YYEM.js";
import "./chunk-WSFCRVEQ.js";

// ../../../core/crates/uo-wasm/js/compare.mjs
var VIEW_VERSION = 1;
var STATUS = { 0: "ok", 5: "a document could not be read", 7: "the comparison is too large", 14: "the compare module is not available" };
var CompareError2 = class extends Error {
  constructor(status, detail) {
    super(`compare: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.name = "CompareError";
    this.status = status;
    this.detail = detail ?? "";
    this.side = status === 5 && /^[ab]:/.test(this.detail) ? this.detail[0] : null;
  }
};
function hasCompareExports(w) {
  return typeof w.uo_compare_view === "function";
}
function compareFlags(o = {}) {
  return (o.algorithm === "myers" ? 1 : 0) | (o.intraWord === false ? 2 : 0) | (o.unlimited ? 4 : 0);
}
var dec = new TextDecoder();
function bindCompare(w) {
  if (!hasCompareExports(w)) throw new CompareError2(14, "the module has no compare export (uo-compare.wasm)");
  const put = (bytes) => {
    if (bytes.length === 0) return [0, 0];
    const p = w.uo_alloc_bytes(bytes.length);
    new Uint8Array(w.memory.buffer, p, bytes.length).set(bytes);
    return [p, bytes.length];
  };
  const take = (ptr) => {
    try {
      const n = w.uo_buf_len(ptr);
      const data = n === 0 ? new Uint8Array(0) : new Uint8Array(w.memory.buffer, w.uo_buf_ptr(ptr), n).slice();
      return { status: w.uo_buf_status(ptr), data };
    } finally {
      w.uo_buf_free(ptr);
    }
  };
  return {
    /** The raw view buffer of two .docx (`opts`: `algorithm` `'histogram'` | `'myers'`, `intraWord`, `unlimited`). */
    viewBytes(a, b, opts = {}) {
      const [ap, an] = put(a);
      let bp, bn;
      try {
        [bp, bn] = put(b);
      } catch (e) {
        if (an) w.uo_free_bytes(ap, an);
        throw e;
      }
      const r = take(w.uo_compare_view(ap, an, bp, bn, compareFlags(opts)));
      if (r.status !== 0) throw new CompareError2(r.status, dec.decode(r.data));
      return r.data;
    },
    /** The decoded `DiffView` of two .docx. */
    compare(a, b, opts = {}) {
      return decodeView(this.viewBytes(a, b, opts));
    },
    /** Grows the heap to hold `n` more bytes now (an allocation released at once; a failure is ignored). */
    reserve(n) {
      try {
        w.uo_free_bytes(w.uo_alloc_bytes(n), n);
      } catch {
      }
    },
    /** Live bytes of the module's allocator (-1 without the `count` feature). */
    liveBytes() {
      return typeof w.uo_memory_live_bytes === "function" ? w.uo_memory_live_bytes() : -1;
    },
    /** The module's linear memory (bytes). */
    memoryBytes() {
      return w.memory.buffer.byteLength;
    }
  };
}
var KINDS = ["equal", "insert", "delete", "change"];
var LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
function poolString(bytes, at, units) {
  let u16;
  if (LE && (bytes.byteOffset + at) % 2 === 0) u16 = new Uint16Array(bytes.buffer, bytes.byteOffset + at, units);
  else {
    u16 = new Uint16Array(units);
    const dv = new DataView(bytes.buffer, bytes.byteOffset + at, units * 2);
    for (let i = 0; i < units; i++) u16[i] = dv.getUint16(i * 2, true);
  }
  let s = "";
  for (let i = 0; i < units; i += 8192) s += String.fromCharCode.apply(null, u16.subarray(i, Math.min(units, i + 8192)));
  return s;
}
function decodeView(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 28 || bytes[0] !== 85 || bytes[1] !== 79 || bytes[2] !== 68 || bytes[3] !== 86) throw new CompareError2(7, "not a view buffer");
  const version = dv.getUint32(4, true);
  if (version !== VIEW_VERSION) throw new CompareError2(7, `view version ${version}`);
  const limited = (dv.getUint32(8, true) & 1) !== 0;
  const pool = poolString(bytes, dv.getUint32(12, true), dv.getUint32(16, true));
  const blobAt = dv.getUint32(20, true);
  let at = 28;
  const u8 = () => bytes[at++];
  const u16 = () => {
    const v = dv.getUint16(at, true);
    at += 2;
    return v;
  };
  const u32 = () => {
    const v = dv.getUint32(at, true);
    at += 4;
    return v;
  };
  const f64 = () => {
    const v = dv.getFloat64(at, true);
    at += 8;
    return v;
  };
  const str = () => {
    const o = u32();
    const n = u32();
    return o === 4294967295 ? void 0 : pool.slice(o, o + n);
  };
  const list = () => {
    const n = u32();
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = u32();
    return out;
  };
  const stats = { inserted: u32(), deleted: u32(), changed: u32(), formatOnly: u32(), equal: u32() };
  const edits = new Array(u32());
  for (let e = 0; e < edits.length; e++) {
    const kind = KINDS[u8()];
    const bits = u8();
    const edit = { kind, a: { start: u32(), end: u32() }, b: { start: u32(), end: u32() }, aBlocks: list(), bBlocks: list() };
    if (bits & 1) edit.formatOnly = true;
    if (bits & 2) edit.importance = bits & 4 ? "minor" : "important";
    if (bits & 8) {
      const marks = new Array(u32());
      for (let i = 0; i < marks.length; i++) marks[i] = { kind: u8() ? "delete" : "insert", side: u8() ? "b" : "a", pairOffset: u32(), startCh: u32(), endCh: u32() };
      edit.intra = marks;
    }
    if (bits & 16) {
      const tables = new Array(u32());
      for (let i = 0; i < tables.length; i++) {
        if (!u8()) {
          tables[i] = null;
          continue;
        }
        const rows = new Array(u32());
        for (let r = 0; r < rows.length; r++) {
          const row = { kind: KINDS[u8()] };
          const formatOnly = u8();
          row.aRows = list();
          row.bRows = list();
          if (formatOnly) row.formatOnly = true;
          rows[r] = row;
        }
        tables[i] = rows;
      }
      edit.tableRows = tables;
    }
    edits[e] = edit;
  }
  const paragraph = () => {
    const props = { alignment: str(), indentLeftTwips: f64(), indentRightTwips: f64(), indentFirstLineTwips: f64(), spaceBeforeTwips: f64(), spaceAfterTwips: f64(), shadingHex: str() };
    if (u8()) props.numbering = { kind: str(), ilvl: f64() };
    const runs = new Array(u32());
    for (let r = 0; r < runs.length; r++) {
      const text = str();
      const fl = u16();
      const rp = {
        bold: (fl & 1) !== 0,
        italic: (fl & 2) !== 0,
        underline: (fl & 4) !== 0,
        strike: (fl & 8) !== 0,
        doubleStrike: (fl & 16) !== 0,
        allCaps: (fl & 32) !== 0,
        smallCaps: (fl & 64) !== 0,
        isMath: (fl & 128) !== 0,
        szHalfPt: f64(),
        underlineColor: str(),
        color: str(),
        highlight: str(),
        fontAscii: str(),
        vertAlign: str(),
        link: str()
      };
      const run = { text, props: rp };
      if (fl & 256) {
        const ext = str();
        const o = u32();
        const n = u32();
        run.image = { ext, data: bytes.subarray(blobAt + o, blobAt + o + n), widthTwips: f64(), heightTwips: f64() };
      }
      runs[r] = run;
    }
    return { type: "paragraph", props, runs };
  };
  const table = () => {
    const rows = new Array(u32());
    for (let r = 0; r < rows.length; r++) {
      const cells = new Array(u32());
      for (let c = 0; c < cells.length; c++) {
        const cell = { gridSpan: f64(), shadingHex: str(), paragraphs: null, tables: null };
        const paragraphs = new Array(u32());
        for (let i = 0; i < paragraphs.length; i++) paragraphs[i] = paragraph();
        cell.paragraphs = paragraphs;
        const tables = new Array(u32());
        for (let i = 0; i < tables.length; i++) tables[i] = table();
        cell.tables = tables;
        cells[c] = cell;
      }
      rows[r] = { cells };
    }
    return { type: "table", rows };
  };
  const side = () => {
    const blocks = new Array(u32());
    for (let i = 0; i < blocks.length; i++) blocks[i] = u8() === 0 ? paragraph() : table();
    return { blocks };
  };
  const a = side();
  const b = side();
  return { diff: { edits, stats }, a, b, limited };
}

// ../compare/src/engine.ts
var WASM_FILE = "uo-compare.wasm";
var compiled = null;
var live = null;
async function compileOf(src) {
  const s = await src;
  if (typeof s === "string" || s instanceof URL || typeof Response !== "undefined" && s instanceof Response) {
    const res = typeof s === "string" || s instanceof URL ? await fetch(s) : s;
    if (!res.ok) throw new Error(`${res.url || WASM_FILE}: HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (typeof WebAssembly.compileStreaming === "function" && type === "application/wasm") return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(s);
}
function moduleOf() {
  const { source, generation } = compareSource();
  if (compiled && compiled.generation === generation) return compiled.module;
  const module = compileOf(source ?? new URL(WASM_FILE, import.meta.url));
  const entry = { generation, module };
  compiled = entry;
  module.catch(() => {
    if (compiled === entry) compiled = null;
  });
  return module;
}
async function bindingOf() {
  const { generation } = compareSource();
  if (live && live.generation === generation) return live.binding;
  let binding;
  try {
    binding = bindCompare((await WebAssembly.instantiate(await moduleOf(), {})).exports);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new CompareError(14, `compare: the compare module is not available (${why})`, why);
  }
  live = { generation, binding };
  return binding;
}
async function load() {
  await bindingOf();
}
var reserveFor = (n) => Math.min(1024 << 20, (32 << 20) + 32 * n);
var own = (e) => e instanceof CompareError2 ? new CompareError(e.status, e.message, e.detail, e.side) : e;
async function compareView(a, b, opts) {
  for (let attempt = 0; ; attempt++) {
    const binding = await bindingOf();
    try {
      return binding.compare(a, b, opts);
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 1) throw own(e);
      live = null;
      (await bindingOf()).reserve(reserveFor(a.length + b.length));
    }
  }
}
export {
  compareView,
  load
};
