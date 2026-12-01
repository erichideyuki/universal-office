import {
  bindRender
} from "./chunk-WATTS2EI.js";
import {
  FontResolver
} from "./chunk-PVVTCEPO.js";

// ../../../core/crates/uo-wasm/js/slides-export.mjs
var STATUS = { 0: "ok", 3: "the presentation could not be read", 5: "invalid argument", 7: "a limit was reached", 8: "every slide is hidden", 9: "invalid count value (a negative bullet level)", 10: "cancelled", 11: "null handle", 12: "the PDF could not be written", 14: "the export module is not available" };
var SlidesExportError = class extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.status = status;
    this.detail = detail ?? "";
  }
};
var FORMATS = { markdown: 0, md: 0, html: 1, pdf: 2 };
function hasSlidesExportExports(w) {
  return typeof w.uo_slides_export_open === "function";
}
var EXPORT_RESERVE_MIN = 16 << 20;
var EXPORT_RESERVE_PER_BYTE = 6;
var EXPORT_RESERVE_MAX = 512 << 20;
var exportReserveBytes = (len, scale = 1) => Math.min(EXPORT_RESERVE_MAX, Math.ceil(scale * (EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * len)));
var enc = new TextEncoder();
var dec = new TextDecoder();
function bindSlidesExport(w) {
  if (!hasSlidesExportExports(w)) throw new SlidesExportError(5, "bindSlidesExport", "the module has no export exports (uo-slides-export.wasm)");
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_slides_export_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const reserve = (n) => {
    try {
      w.uo_free_bytes(w.uo_alloc_bytes(n), n);
    } catch {
    }
  };
  let grew = false;
  const check = (signal, what) => {
    if (signal?.aborted) throw new SlidesExportError(10, what);
  };
  class SlidesExportDeck {
    #ptr;
    #fonts = 0;
    constructor(ptr) {
      this.#ptr = ptr;
      registry.register(this, ptr, this);
    }
    get freed() {
      return this.#ptr === 0;
    }
    free() {
      if (this.#ptr) {
        registry.unregister(this);
        w.uo_slides_export_free(this.#ptr);
        this.#ptr = 0;
      }
    }
    #live() {
      if (!this.#ptr) throw new SlidesExportError(11, "slides export handle");
      return this.#ptr;
    }
    /**
     * A TrueType face of the PDF: `{ family, bold, italic }` (`family` defaults to `name`, the TS `PdfFontSource` field, else
     * `Liberation Sans`). The first family given is the fallback of every family the deck names without a face or a metric
     * substitute in the set. Kept until `clearFonts`. Throws 5 for a program that does not parse.
     */
    addFont(bytes, f = {}) {
      const h = this.#live();
      const [p, n] = arg(bytes);
      const [np, nn] = arg(enc.encode(f.family ?? f.name ?? "Liberation Sans"));
      const st = w.uo_slides_export_add_font(h, p, n, (f.bold ? 1 : 0) | (f.italic ? 2 : 0), np, nn);
      if (st !== 0) throw new SlidesExportError(st, "addFont");
      this.#fonts++;
    }
    clearFonts() {
      w.uo_slides_export_clear_fonts(this.#live());
      this.#fonts = 0;
    }
    get fontCount() {
      return this.#fonts;
    }
    /**
     * One export: `format` = `markdown` (`md`), `html` or `pdf`; `o` = the options of the TS exporters (`images`: `'data'` or
     * `'omit'`, defaulting as the TS does — Markdown omits, HTML embeds; `fullDocument` for HTML), `compress` (PDF, default true),
     * `signal` (an `AbortSignal` read before the work and before the bytes are handed over). Returns the bytes (UTF-8 for the
     * text formats); throws `SlidesExportError`.
     */
    export(format, o = {}) {
      const code = FORMATS[format];
      if (code === void 0) throw new SlidesExportError(5, "export", `unknown format ${format}`);
      check(o.signal, format);
      const h = this.#live();
      const images = code === 0 ? o.images === "data" : o.images !== "omit";
      const flags = (images ? 1 : 0) | (o.fullDocument ? 2 : 0) | (o.compress === false ? 4 : 0);
      const before = w.memory.buffer.byteLength;
      const b = take(w.uo_slides_export_run(h, code, flags));
      grew = w.memory.buffer.byteLength !== before;
      if (b.status !== 0) throw new SlidesExportError(b.status, format, dec.decode(b.data));
      check(o.signal, format);
      return b.data;
    }
  }
  return {
    /**
     * Opens `bytes` (a `.pptx`); `opts`: `trusted` (no package caps instead of the server path's), `rules` (`'powerpoint'`, the
     * default, or `'ts-strict'`: the frozen TS's reading and PDF rules, for the TS × Rust harnesses), `reserveScale` (the heap
     * reserve, `exportReserveBytes`), `signal`.
     */
    open(bytes, opts = {}) {
      check(opts.signal, "open");
      reserve(exportReserveBytes(bytes.length, opts.reserveScale ?? 1));
      const [p, n] = arg(bytes);
      const ptr = w.uo_slides_export_open(p, n, (opts.trusted ? 1 : 0) | (opts.rules === "ts-strict" ? 2 : 0));
      if (ptr === 0) {
        const e = take(w.uo_slides_export_error());
        throw new SlidesExportError(e.status, "open", dec.decode(e.data));
      }
      return new SlidesExportDeck(ptr);
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => w.uo_slides_export_live_bytes ? Number(w.uo_slides_export_live_bytes()) : null
  };
}

// ../../../core/crates/uo-wasm/js/slides-export-engine.ts
var compiled = /* @__PURE__ */ new Map();
async function compileOf(src) {
  const s = await src;
  if (typeof s === "string" || s instanceof URL || typeof Response !== "undefined" && s instanceof Response) {
    const res = typeof s === "string" || s instanceof URL ? await fetch(s) : s;
    if (!res.ok) throw new Error(`${res.url || "wasm"}: HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (typeof WebAssembly.compileStreaming === "function" && type === "application/wasm") return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(s);
}
function compileExport(src) {
  const key = typeof src === "string" ? src : src instanceof URL ? src.href : null;
  if (key === null) return compileOf(src);
  let p = compiled.get(key);
  if (!p) {
    const q = compileOf(src);
    p = q;
    compiled.set(key, q);
    q.catch(() => {
      if (compiled.get(key) === q) compiled.delete(key);
    });
  }
  return p;
}
async function exportPresentation(pptx, format, o, wasm) {
  if (wasm === void 0) throw new SlidesExportError(14, "export", "no export module configured");
  const module = await compileExport(wasm);
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const ux = bindSlidesExport((await WebAssembly.instantiate(module, {})).exports);
    try {
      const deck = ux.open(pptx, { trusted: o.trusted, rules: o.rules, reserveScale: scale, signal: o.signal });
      try {
        if (format === "pdf") for (const f of o.fonts ?? []) deck.addFont(f.bytes, f);
        return deck.export(format, o);
      } finally {
        deck.free();
      }
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, 2 * ux.memoryBytes() / exportReserveBytes(pptx.length));
    }
  }
}

// src/rust-export.ts
var WASM_FILE = "uo-slides-export.wasm";
var source;
function configureSlidesExport(wasm) {
  source = wasm;
}
var FAMILIES = ["Liberation Sans", "Liberation Serif", "Liberation Mono", "Carlito", "Caladea"];
var VARIANTS = [["regular", false, false], ["bold", true, false], ["italic", false, true], ["boldItalic", true, true]];
async function pdfFonts() {
  const out = [];
  for (const family of FAMILIES) {
    let faces;
    try {
      faces = await FontResolver.shared().bundledFaces(family, VARIANTS.map((v) => v[0]));
    } catch {
      continue;
    }
    for (const [v, bold, italic] of VARIANTS) {
      const bytes = faces[v];
      if (bytes) out.push({ bytes, family, bold, italic });
    }
  }
  return out;
}
async function exportWithRust(pptx, kind, fonts) {
  const wasm = source ?? new URL(WASM_FILE, import.meta.url);
  if (kind === "pdf") return exportPresentation(pptx, "pdf", { fonts: fonts ?? await pdfFonts() }, wasm);
  const bytes = await exportPresentation(pptx, kind, kind === "html" ? { images: "data", fullDocument: true } : { images: "data" }, wasm);
  return new TextDecoder().decode(bytes);
}
export {
  configureSlidesExport,
  exportWithRust,
  pdfFonts
};
