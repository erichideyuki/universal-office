var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/errors.ts
var CompareError;
var init_errors = __esm({
  "src/errors.ts"() {
    "use strict";
    CompareError = class extends Error {
      status;
      side;
      detail;
      constructor(status, message, detail = "", side = null) {
        super(message);
        this.name = "CompareError";
        this.status = status;
        this.detail = detail;
        this.side = side;
      }
    };
  }
});

// src/source.ts
function compareSource() {
  return { source, generation };
}
function setCompareSource(wasm) {
  source = wasm;
  generation++;
}
var source, generation;
var init_source = __esm({
  "src/source.ts"() {
    "use strict";
    generation = 0;
  }
});

// ../../../core/crates/uo-wasm/js/compare.mjs
function hasCompareExports(w) {
  return typeof w.uo_compare_view === "function";
}
function compareFlags(o = {}) {
  return (o.algorithm === "myers" ? 1 : 0) | (o.intraWord === false ? 2 : 0) | (o.unlimited ? 4 : 0);
}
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
var VIEW_VERSION, STATUS, CompareError2, dec, KINDS, LE;
var init_compare = __esm({
  "../../../core/crates/uo-wasm/js/compare.mjs"() {
    VIEW_VERSION = 1;
    STATUS = { 0: "ok", 5: "a document could not be read", 7: "the comparison is too large", 14: "the compare module is not available" };
    CompareError2 = class extends Error {
      constructor(status, detail) {
        super(`compare: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ""}`);
        this.name = "CompareError";
        this.status = status;
        this.detail = detail ?? "";
        this.side = status === 5 && /^[ab]:/.test(this.detail) ? this.detail[0] : null;
      }
    };
    dec = new TextDecoder();
    KINDS = ["equal", "insert", "delete", "change"];
    LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  }
});

// src/engine.ts
var engine_exports = {};
__export(engine_exports, {
  compareView: () => compareView,
  load: () => load
});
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
  const { source: source2, generation: generation2 } = compareSource();
  if (compiled && compiled.generation === generation2) return compiled.module;
  const module = compileOf(source2 ?? new URL(WASM_FILE, import.meta.url));
  const entry = { generation: generation2, module };
  compiled = entry;
  module.catch(() => {
    if (compiled === entry) compiled = null;
  });
  return module;
}
async function bindingOf() {
  const { generation: generation2 } = compareSource();
  if (live && live.generation === generation2) return live.binding;
  let binding;
  try {
    binding = bindCompare((await WebAssembly.instantiate(await moduleOf(), {})).exports);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new CompareError(14, `compare: the compare module is not available (${why})`, why);
  }
  live = { generation: generation2, binding };
  return binding;
}
async function load() {
  await bindingOf();
}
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
var WASM_FILE, compiled, live, reserveFor, own;
var init_engine = __esm({
  "src/engine.ts"() {
    "use strict";
    init_compare();
    init_errors();
    init_source();
    WASM_FILE = "uo-compare.wasm";
    compiled = null;
    live = null;
    reserveFor = (n) => Math.min(1024 << 20, (32 << 20) + 32 * n);
    own = (e) => e instanceof CompareError2 ? new CompareError(e.status, e.message, e.detail, e.side) : e;
  }
});

// src/compare.ts
init_errors();
init_source();
var DEFAULT_DOC_DIFF_OPTIONS = Object.freeze({ algorithm: "histogram", intraWord: true });
var bytesOf = (x, side) => {
  if (x instanceof Uint8Array) return x;
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  throw new CompareError(5, `compare: document ${side} is not a Uint8Array or ArrayBuffer`, "", side);
};
function configureCompare(wasm) {
  setCompareSource(wasm);
}
async function loadCompareModule() {
  await (await Promise.resolve().then(() => (init_engine(), engine_exports))).load();
}
async function compareDocx(a, b, opts = {}) {
  const ab = bytesOf(a, "a");
  const bb = bytesOf(b, "b");
  const engine = await Promise.resolve().then(() => (init_engine(), engine_exports));
  return engine.compareView(ab, bb, { algorithm: opts.algorithm ?? "histogram", intraWord: opts.intraWord ?? true });
}
async function diffDocx(a, b, opts = {}) {
  return (await compareDocx(a, b, opts)).diff;
}

// ../../../shared/ui/src/i18n.ts
var DEFAULT_UI_LANG = "en";
function matchUiLang(tag) {
  if (!tag) return null;
  if (/^pt\b/i.test(tag)) return "pt";
  if (/^es\b/i.test(tag)) return "es";
  if (/^en\b/i.test(tag)) return "en";
  return null;
}
function browserUiLang() {
  const nav = typeof navigator !== "undefined" ? navigator : void 0;
  const prefs = nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
  for (const tag of prefs) {
    const m = matchUiLang(tag);
    if (m) return m;
  }
  return DEFAULT_UI_LANG;
}
function uiLang(el) {
  const forced = el?.getAttribute("lang");
  if (forced) return matchUiLang(forced) ?? DEFAULT_UI_LANG;
  return browserUiLang();
}
function pickLabels(lang, labels) {
  const l = typeof lang === "string" ? lang : uiLang(lang);
  return labels[l] ?? labels.en;
}
function onBrowserLangChange(cb) {
  if (typeof window === "undefined") return () => {
  };
  window.addEventListener("languagechange", cb);
  return () => window.removeEventListener("languagechange", cb);
}

// src/universal-write-diff.ts
var s_ = (n) => n === 1 ? "" : "s";
var LABELS = {
  en: {
    noComparison: "No comparison loaded \u2014 call loadPair(aBytes, bBytes).",
    empty: "Empty documents.",
    left: "Original",
    right: "Modified",
    identical: "Identical documents",
    onlyChanges: "Only changes",
    close: "Close comparison",
    formatting: "formatting",
    inserted: (n) => `${n} inserted`,
    deleted: (n) => `${n} deleted`,
    changed: (n) => `${n} changed`,
    formatOnly: (n) => `${n} formatting`,
    unchanged: (n) => `\u2026 ${n} unchanged block${s_(n)} \u2026`
  },
  pt: {
    noComparison: "Nenhuma compara\xE7\xE3o carregada \u2014 chame loadPair(aBytes, bBytes).",
    empty: "Documentos vazios.",
    left: "Original",
    right: "Revisado",
    identical: "Documentos id\xEAnticos",
    onlyChanges: "S\xF3 as altera\xE7\xF5es",
    close: "Fechar compara\xE7\xE3o",
    formatting: "formata\xE7\xE3o",
    inserted: (n) => `${n} inserido${s_(n)}`,
    deleted: (n) => `${n} exclu\xEDdo${s_(n)}`,
    changed: (n) => `${n} alterado${s_(n)}`,
    formatOnly: (n) => `${n} de formata\xE7\xE3o`,
    unchanged: (n) => `\u2026 ${n} bloco${s_(n)} sem altera\xE7\xE3o \u2026`
  },
  es: {
    noComparison: "No hay ninguna comparaci\xF3n cargada \u2014 llama a loadPair(aBytes, bBytes).",
    empty: "Documentos vac\xEDos.",
    left: "Original",
    right: "Revisado",
    identical: "Documentos id\xE9nticos",
    onlyChanges: "Solo los cambios",
    close: "Cerrar comparaci\xF3n",
    formatting: "formato",
    inserted: (n) => `${n} insertado${s_(n)}`,
    deleted: (n) => `${n} eliminado${s_(n)}`,
    changed: (n) => `${n} modificado${s_(n)}`,
    formatOnly: (n) => `${n} de formato`,
    unchanged: (n) => `\u2026 ${n} bloque${n === 1 ? "" : "s"} sin cambios \u2026`
  }
};
var Base = typeof HTMLElement !== "undefined" ? HTMLElement : class {
};
var HIGHLIGHT = {
  yellow: "#ffff00",
  green: "#00ff00",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  blue: "#0000ff",
  red: "#ff0000",
  darkBlue: "#00008b",
  darkCyan: "#008b8b",
  darkGreen: "#006400",
  darkMagenta: "#8b008b",
  darkRed: "#8b0000",
  darkYellow: "#808000",
  darkGray: "#a9a9a9",
  lightGray: "#d3d3d3",
  black: "#000000",
  white: "#ffffff"
};
var hex6 = (s) => s && /^[0-9a-fA-F]{6}$/.test(s) ? `#${s}` : null;
var MIME = {
  png: "image/png",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  webp: "image/webp",
  svg: "image/svg+xml",
  emf: "image/emf"
};
var STYLE = (
  /* css */
  `
:host {
  display: flex;
  flex-direction: column;
  min-height: 0;
  font-family: system-ui, sans-serif;
  /* Conven\xE7\xF5es de cor do OpenCompare (insert verde, delete vermelho,
     change vermelho no par, minor/formata\xE7\xE3o azul). */
  --uwd-insert-bg: light-dark(rgba(63,185,80,0.15), rgba(63,185,80,0.18));
  --uwd-insert-bg-intra: light-dark(rgba(63,185,80,0.40), rgba(63,185,80,0.45));
  --uwd-delete-bg: light-dark(rgba(248,81,73,0.15), rgba(248,81,73,0.18));
  --uwd-delete-bg-intra: light-dark(rgba(248,81,73,0.40), rgba(248,81,73,0.45));
  --uwd-minor-bg: light-dark(rgba(59,130,246,0.12), rgba(59,130,246,0.16));
  --uwd-stripe-insert: #3fb950;
  --uwd-stripe-delete: #f85149;
  --uwd-stripe-minor: #3b82f6;
  --uwd-border: light-dark(#d0d7de, #3d444d);
  --uwd-text: light-dark(#1f2328, #e6edf3);
  --uwd-text-2: light-dark(#59636e, #9198a1);
  --uwd-chrome: light-dark(#f6f8fa, #151b23);
  --uwd-page: light-dark(#ffffff, #0d1117);
  color: var(--uwd-text);
  background: var(--uwd-page);
}
.uwd-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--uwd-border);
  background: var(--uwd-chrome);
  font-size: 13px;
  flex: none;
}
.uwd-header .uwd-stats { display: flex; gap: 10px; color: var(--uwd-text-2); }
.uwd-stat::before { content: "\u25CF"; margin-right: 4px; font-size: 10px; }
.uwd-stat--ins::before { color: var(--uwd-stripe-insert); }
.uwd-stat--del::before { color: var(--uwd-stripe-delete); }
.uwd-stat--chg::before { color: var(--uwd-stripe-delete); }
.uwd-stat--fmt::before { color: var(--uwd-stripe-minor); }
.uwd-header .uwd-spacer { flex: 1; }
.uwd-header button {
  border: 1px solid var(--uwd-border);
  background: transparent;
  color: var(--uwd-text);
  border-radius: 6px;
  padding: 3px 10px;
  font-size: 12px;
  cursor: pointer;
}
.uwd-header button[data-on="1"] { background: var(--uwd-minor-bg); border-color: var(--uwd-stripe-minor); }
.uwd-header .uwd-close { border: none; font-size: 16px; line-height: 1; padding: 2px 8px; }
.uwd-body { flex: 1; overflow: auto; min-height: 0; }
.uwd-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: stretch;
}
.uwd-pane-header {
  position: sticky;
  top: 0;
  z-index: 1;
  grid-column: span 2;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--uwd-text-2);
  background: var(--uwd-chrome);
  border-bottom: 1px solid var(--uwd-border);
}
.uwd-gutter {
  padding: 4px 8px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--uwd-text-2);
  text-align: right;
  user-select: none;
  border-right: 1px solid var(--uwd-border);
}
.uwd-cell {
  position: relative;
  padding: 4px 12px 4px 14px;
  overflow-wrap: anywhere;
  border-right: 1px solid var(--uwd-border);
}
.uwd-cell::before {
  content: "";
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 3px;
  background: var(--stripe, transparent);
}
.uwd-cell[data-kind="insert"] { --stripe: var(--uwd-stripe-insert); background: var(--uwd-insert-bg); }
.uwd-cell[data-kind="delete"] { --stripe: var(--uwd-stripe-delete); background: var(--uwd-delete-bg); }
.uwd-cell[data-kind="change"] { --stripe: var(--uwd-stripe-delete); background: var(--uwd-delete-bg); }
.uwd-cell[data-kind="format"] { --stripe: var(--uwd-stripe-minor); background: var(--uwd-minor-bg); }
.uwd-cell[data-kind="pad"] {
  background:
    repeating-linear-gradient(45deg, transparent, transparent 6px,
      light-dark(rgba(0,0,0,0.04), rgba(255,255,255,0.05)) 6px,
      light-dark(rgba(0,0,0,0.04), rgba(255,255,255,0.05)) 8px);
}
.uwd-intra--ins { background: var(--uwd-insert-bg-intra); border-radius: 2px; }
.uwd-intra--del { background: var(--uwd-delete-bg-intra); border-radius: 2px; }
.uwd-band {
  grid-column: 1 / -1;
  text-align: center;
  padding: 4px;
  font-size: 12px;
  color: var(--uwd-text-2);
  background: var(--uwd-chrome);
  border-top: 1px solid var(--uwd-border);
  border-bottom: 1px solid var(--uwd-border);
  cursor: pointer;
  user-select: none;
}
.uwd-band:hover { background: var(--uwd-minor-bg); }
.uwd-para { margin: 0; min-height: 1.2em; }
.uwd-para img { max-width: 100%; height: auto; vertical-align: bottom; }
.uwd-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 8px;
  font-size: 10px;
  background: var(--uwd-minor-bg);
  color: var(--uwd-text-2);
  vertical-align: middle;
}
table.uwd-table { border-collapse: collapse; margin: 2px 0; width: 100%; }
table.uwd-table td {
  border: 1px solid var(--uwd-border);
  padding: 2px 6px;
  vertical-align: top;
}
tr.uwd-row--insert { background: var(--uwd-insert-bg); }
tr.uwd-row--delete { background: var(--uwd-delete-bg); }
tr.uwd-row--change { background: var(--uwd-delete-bg); }
tr.uwd-row--format { background: var(--uwd-minor-bg); }
.uwd-empty { color: var(--uwd-text-2); font-style: italic; padding: 24px; text-align: center; }
`
);
var UniversalWriteDiffElement = class extends Base {
  static get observedAttributes() {
    return ["view", "left-label", "right-label", "lang"];
  }
  _shadow;
  _view = null;
  _diff = null;
  _seq = 0;
  _blobUrls = [];
  _expandedBands = /* @__PURE__ */ new Set();
  _renderScheduled = false;
  _unsubscribeLang = null;
  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: "open" });
  }
  attributeChangedCallback() {
    this._schedule();
  }
  connectedCallback() {
    if (this._diff) this._schedule();
    this._unsubscribeLang ??= onBrowserLangChange(() => this._schedule());
  }
  disconnectedCallback() {
    this._revokeBlobs();
    this._unsubscribeLang?.();
    this._unsubscribeLang = null;
  }
  /** Textos no idioma da interface. */
  get _L() {
    return pickLabels(this, LABELS);
  }
  get view() {
    return this.getAttribute("view") === "diffs" ? "diffs" : "all";
  }
  set view(v) {
    this.setAttribute("view", v);
  }
  /**
   * Compara dois .docx (bytes) com o motor Rust (`uo-compare.wasm`, carregado na 1ª comparação) e mostra o resultado.
   * Resolve quando a comparação está montada (o evento `ready` vem em seguida); rejeita com um `CompareError` quando um
   * documento não é um .docx legível (a comparação anterior continua na tela). Uma chamada mais nova vence uma em curso.
   */
  async loadPair(aBytes, bBytes, opts = {}) {
    const seq = ++this._seq;
    const view = await compareDocx(aBytes, bBytes, { algorithm: opts.algorithm, intraWord: opts.intraWord });
    if (seq !== this._seq) return;
    this._show(view, opts);
  }
  /** Mostra uma comparação já calculada (`compareDocx`). */
  loadView(view, opts = {}) {
    ++this._seq;
    this._show(view, opts);
  }
  _show(view, opts) {
    this._view = view;
    if (opts.leftLabel !== void 0) this.setAttribute("left-label", opts.leftLabel);
    if (opts.rightLabel !== void 0) this.setAttribute("right-label", opts.rightLabel);
    this._diff = view.diff;
    this._expandedBands.clear();
    this._schedule();
    queueMicrotask(() => {
      this.dispatchEvent(new CustomEvent("ready", {
        detail: { stats: this._diff.stats },
        bubbles: true,
        composed: true
      }));
    });
  }
  get stats() {
    return this._diff?.stats ?? null;
  }
  _schedule() {
    if (this._renderScheduled) return;
    this._renderScheduled = true;
    queueMicrotask(() => {
      this._renderScheduled = false;
      this._render();
    });
  }
  _revokeBlobs() {
    for (const u of this._blobUrls) URL.revokeObjectURL(u);
    this._blobUrls = [];
  }
  // ───────────────────────── render ─────────────────────────
  _render() {
    if (!this.isConnected) return;
    this._revokeBlobs();
    const doc = this.ownerDocument;
    const root = doc.createElement("div");
    root.style.cssText = "display:flex;flex-direction:column;min-height:0;height:100%;";
    const style = doc.createElement("style");
    style.textContent = STYLE;
    if (!this._diff || !this._view) {
      const empty = doc.createElement("div");
      empty.className = "uwd-empty";
      empty.textContent = this._L.noComparison;
      root.append(empty);
      this._shadow.replaceChildren(style, root);
      return;
    }
    root.append(this._renderHeader(doc));
    const body = doc.createElement("div");
    body.className = "uwd-body";
    const grid = doc.createElement("div");
    grid.className = "uwd-grid";
    const headA = doc.createElement("div");
    headA.className = "uwd-pane-header";
    headA.textContent = this.getAttribute("left-label") ?? this._L.left;
    const headB = doc.createElement("div");
    headB.className = "uwd-pane-header";
    headB.textContent = this.getAttribute("right-label") ?? this._L.right;
    grid.append(headA, headB);
    const rows = this._buildRows();
    const showAll = this.view !== "diffs";
    let i = 0;
    while (i < rows.length) {
      const row = rows[i];
      if (!showAll && row.kind === "equal" && !this._expandedBands.has(row.editIndex)) {
        let j = i;
        while (j < rows.length && rows[j].kind === "equal" && rows[j].editIndex === row.editIndex) j++;
        grid.append(this._renderBand(doc, row.editIndex, j - i));
        i = j;
        continue;
      }
      this._renderRow(doc, grid, row);
      i++;
    }
    if (rows.length === 0) {
      const empty = doc.createElement("div");
      empty.className = "uwd-empty";
      empty.style.gridColumn = "1 / -1";
      empty.textContent = this._L.empty;
      grid.append(empty);
    }
    body.append(grid);
    root.append(body);
    this._shadow.replaceChildren(style, root);
  }
  _renderHeader(doc) {
    const stats = this._diff.stats;
    const header = doc.createElement("div");
    header.className = "uwd-header";
    const statsBox = doc.createElement("div");
    statsBox.className = "uwd-stats";
    const L = this._L;
    const stat = (cls, label, n) => {
      if (n === 0) return;
      const s = doc.createElement("span");
      s.className = `uwd-stat uwd-stat--${cls}`;
      s.textContent = label(n);
      statsBox.append(s);
    };
    stat("ins", L.inserted, stats.inserted);
    stat("del", L.deleted, stats.deleted);
    stat("chg", L.changed, stats.changed);
    stat("fmt", L.formatOnly, stats.formatOnly);
    if (statsBox.childElementCount === 0) {
      const s = doc.createElement("span");
      s.textContent = L.identical;
      statsBox.append(s);
    }
    header.append(statsBox);
    const spacer = doc.createElement("div");
    spacer.className = "uwd-spacer";
    header.append(spacer);
    const toggle = doc.createElement("button");
    toggle.textContent = L.onlyChanges;
    toggle.dataset["on"] = this.view === "diffs" ? "1" : "0";
    toggle.addEventListener("click", () => {
      this.view = this.view === "diffs" ? "all" : "diffs";
    });
    header.append(toggle);
    const close = doc.createElement("button");
    close.className = "uwd-close";
    close.title = L.close;
    close.setAttribute("aria-label", L.close);
    close.textContent = "\u2715";
    close.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("close-request", { bubbles: true, composed: true }));
    });
    header.append(close);
    return header;
  }
  _buildRows() {
    const rows = [];
    const edits = this._diff.edits;
    for (let e = 0; e < edits.length; e++) {
      const edit = edits[e];
      const kind = edit.kind === "change" && edit.formatOnly ? "format" : edit.kind;
      const n = Math.max(edit.aBlocks.length, edit.bBlocks.length);
      for (let p = 0; p < n; p++) {
        rows.push({
          kind,
          editIndex: e,
          pairOffset: p,
          aBlock: edit.aBlocks[p] ?? null,
          bBlock: edit.bBlocks[p] ?? null
        });
      }
    }
    return rows;
  }
  _renderBand(doc, editIndex, count) {
    const band = doc.createElement("div");
    band.className = "uwd-band";
    band.textContent = this._L.unchanged(count);
    band.addEventListener("click", () => {
      this._expandedBands.add(editIndex);
      this._schedule();
    });
    return band;
  }
  _renderRow(doc, grid, row) {
    const edit = this._diff.edits[row.editIndex];
    grid.append(this._gutter(doc, row.aBlock));
    grid.append(this._cell(doc, "a", row, edit));
    grid.append(this._gutter(doc, row.bBlock));
    grid.append(this._cell(doc, "b", row, edit));
  }
  _gutter(doc, blockIdx) {
    const g = doc.createElement("div");
    g.className = "uwd-gutter";
    g.textContent = blockIdx === null ? "" : String(blockIdx + 1);
    return g;
  }
  _cell(doc, side, row, edit) {
    const cell = doc.createElement("div");
    cell.className = "uwd-cell";
    const blockIdx = side === "a" ? row.aBlock : row.bBlock;
    const docModel = side === "a" ? this._view.a : this._view.b;
    if (blockIdx === null) {
      cell.dataset["kind"] = "pad";
      return cell;
    }
    if (row.kind !== "equal") cell.dataset["kind"] = row.kind;
    const block = docModel.blocks[blockIdx];
    const marks = row.kind === "change" ? (edit.intra ?? []).filter((m) => m.side === side && m.pairOffset === row.pairOffset) : [];
    const rowDiff = row.kind === "change" ? edit.tableRows?.[row.pairOffset] ?? null : null;
    if (block.type === "paragraph") {
      cell.append(this._renderParagraph(doc, block, marks));
      if (row.kind === "format") {
        const badge = doc.createElement("span");
        badge.className = "uwd-badge";
        badge.textContent = this._L.formatting;
        cell.append(badge);
      }
    } else {
      cell.append(this._renderTable(doc, block, side, rowDiff));
    }
    cell.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("block-click", {
        detail: { editIndex: row.editIndex, side, blockIndex: blockIdx },
        bubbles: true,
        composed: true
      }));
    });
    return cell;
  }
  // ─────────────── blocos ───────────────
  _renderParagraph(doc, p, marks) {
    const el = doc.createElement("div");
    el.className = "uwd-para";
    const pr = p.props;
    if (pr.alignment && pr.alignment !== "left") {
      el.style.textAlign = pr.alignment === "both" ? "justify" : pr.alignment;
    }
    if (pr.indentLeftTwips) el.style.paddingLeft = `${pr.indentLeftTwips / 20}pt`;
    if (pr.indentRightTwips) el.style.paddingRight = `${pr.indentRightTwips / 20}pt`;
    if (pr.indentFirstLineTwips) el.style.textIndent = `${pr.indentFirstLineTwips / 20}pt`;
    if (pr.spaceBeforeTwips) el.style.marginTop = `${pr.spaceBeforeTwips / 20}pt`;
    if (pr.spaceAfterTwips) el.style.marginBottom = `${pr.spaceAfterTwips / 20}pt`;
    const shd = hex6(pr.shadingHex);
    if (shd) el.style.background = shd;
    if (pr.numbering) {
      const marker = doc.createElement("span");
      marker.textContent = pr.numbering.kind === "bullet" ? "\u2022 " : "# ";
      marker.style.paddingLeft = `${pr.numbering.ilvl * 18}pt`;
      el.append(marker);
    }
    let offset = 0;
    for (const r of p.runs) {
      const len = r.text.length;
      const runMarks = marks.filter((m) => m.startCh < offset + len && m.endCh > offset).map((m) => ({
        start: Math.max(0, m.startCh - offset),
        end: Math.min(len, m.endCh - offset),
        kind: m.kind
      })).sort((x, y) => x.start - y.start);
      el.append(...this._renderRun(doc, r, runMarks));
      offset += len;
    }
    return el;
  }
  _renderRun(doc, r, marks) {
    if (r.image) {
      const img = doc.createElement("img");
      const mime = MIME[r.image.ext.toLowerCase()] ?? "application/octet-stream";
      const bytes = r.image.data;
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const url = URL.createObjectURL(new Blob([buf], { type: mime }));
      this._blobUrls.push(url);
      img.src = url;
      img.width = Math.round(r.image.widthTwips / 15);
      img.height = Math.round(r.image.heightTwips / 15);
      if (marks.length > 0) {
        const wrap = doc.createElement("span");
        wrap.className = marks[0].kind === "insert" ? "uwd-intra--ins" : "uwd-intra--del";
        wrap.append(img);
        return [wrap];
      }
      return [img];
    }
    const base = this._styledSpan(doc, r);
    const text = r.text;
    if (marks.length === 0) {
      base.textContent = text;
      return [base];
    }
    let pos = 0;
    for (const m of marks) {
      if (m.start > pos) base.append(doc.createTextNode(text.slice(pos, m.start)));
      const mark = doc.createElement("span");
      mark.className = m.kind === "insert" ? "uwd-intra--ins" : "uwd-intra--del";
      mark.textContent = text.slice(m.start, m.end);
      base.append(mark);
      pos = m.end;
    }
    if (pos < text.length) base.append(doc.createTextNode(text.slice(pos)));
    return [base];
  }
  _styledSpan(doc, r) {
    const s = doc.createElement("span");
    const p = r.props;
    if (p.bold) s.style.fontWeight = "700";
    if (p.italic || p.isMath) s.style.fontStyle = "italic";
    const deco = [];
    if (p.underline) deco.push("underline");
    if (p.strike || p.doubleStrike) deco.push("line-through");
    if (deco.length) s.style.textDecoration = deco.join(" ");
    const uc = hex6(p.underlineColor);
    if (uc) s.style.textDecorationColor = uc;
    if (p.szHalfPt) s.style.fontSize = `${p.szHalfPt / 2}pt`;
    const fg = hex6(p.color);
    if (fg) s.style.color = fg;
    if (p.highlight && HIGHLIGHT[p.highlight]) s.style.background = HIGHLIGHT[p.highlight];
    if (p.fontAscii) s.style.fontFamily = `"${p.fontAscii}", sans-serif`;
    if (p.allCaps) s.style.textTransform = "uppercase";
    if (p.smallCaps) s.style.fontVariant = "small-caps";
    if (p.vertAlign === "superscript") {
      s.style.verticalAlign = "super";
      s.style.fontSize = "smaller";
    }
    if (p.vertAlign === "subscript") {
      s.style.verticalAlign = "sub";
      s.style.fontSize = "smaller";
    }
    if (p.link) {
      s.style.color = "#0563c1";
      s.style.textDecoration = "underline";
      s.title = p.link;
    }
    return s;
  }
  _renderTable(doc, t, side, rowDiff) {
    const rowKind = /* @__PURE__ */ new Map();
    if (rowDiff) {
      for (const rd of rowDiff) {
        const idxs = side === "a" ? rd.aRows : rd.bRows;
        const kind = rd.kind === "change" && rd.formatOnly ? "format" : rd.kind === "change" ? "change" : rd.kind;
        for (const idx of idxs) {
          if (kind !== "equal") rowKind.set(idx, kind);
        }
      }
    }
    const el = doc.createElement("table");
    el.className = "uwd-table";
    for (let ri = 0; ri < t.rows.length; ri++) {
      const tr = doc.createElement("tr");
      const kind = rowKind.get(ri);
      if (kind && kind !== "equal") tr.className = `uwd-row--${kind}`;
      for (const c of t.rows[ri].cells) {
        const td = doc.createElement("td");
        if (c.gridSpan > 1) td.colSpan = c.gridSpan;
        const cellShd = hex6(c.shadingHex);
        if (cellShd) td.style.background = cellShd;
        for (const cp of c.paragraphs) td.append(this._renderParagraph(doc, cp, []));
        for (const nested of c.tables) td.append(this._renderTable(doc, nested, side, null));
        tr.append(td);
      }
      el.append(tr);
    }
    return el;
  }
};
if (typeof customElements !== "undefined" && !customElements.get("universal-write-diff")) {
  customElements.define("universal-write-diff", UniversalWriteDiffElement);
}
export {
  CompareError,
  DEFAULT_DOC_DIFF_OPTIONS,
  UniversalWriteDiffElement,
  compareDocx,
  configureCompare,
  diffDocx,
  loadCompareModule
};
