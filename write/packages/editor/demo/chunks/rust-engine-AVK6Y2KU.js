import {
  bindRender,
  fnv
} from "./chunk-BD7YB27T.js";
import {
  bindCompletion,
  bindFormat,
  bindObjects,
  bindSession,
  bindStories,
  decodePage,
  defaultCaches,
  encodePaste,
  moduleChromeBinding,
  newTables,
  paintItems,
  paintPageBackground
} from "./chunk-XWA5HCGN.js";
import {
  DEFAULT_LIMITS,
  DecodeError,
  Reader,
  bitAt
} from "./chunk-7RQDFV5K.js";
import {
  galleryKind,
  hfBandLabel,
  sameAsPreviousLabel
} from "./chunk-P7M2B3K4.js";
import {
  COLUMN_SPACE_DEFAULT,
  DEFAULT_WRAP_POLYGON,
  columnWidths,
  columnsPresetOf,
  contentWidth,
  dedupeTabs,
  lineNumberingInfo,
  maxColumns,
  styleKey,
  tabInfo,
  validBookmarkName
} from "./chunk-3YUDTD4S.js";
import {
  spellcheckAvailable
} from "./chunk-3C5HC2QA.js";
import {
  FontResolver,
  isFontFile
} from "./chunk-YYO3O35S.js";
import {
  openDialog,
  reportRecovery
} from "./chunk-AJWW33KP.js";
import {
  pickLabels,
  uiLang,
  uiLocale
} from "./chunk-UQLZENDR.js";
import "./chunk-WSFCRVEQ.js";

// ../../../core/crates/uo-wasm/js/write.mjs
var CODES = { 1: "invalid argument", 2: "invalid operation", 3: "invalid data", 4: "malformed XML", 5: "limit exceeded", 6: "format", 7: "overflow", 8: "JSON", 9: "argument out of range", 10: "cancelled", 11: "no font", 12: "internal error", 13: "output refused" };
var STAGES = ["", "read", "layout", "pdf"];
var VARIANTS = ["regular", "bold", "italic", "boldItalic"];
var SOURCES = ["host", "localAccess", "bundled", "page", "installed", "substitute", "default"];
var WriteError = class extends Error {
  constructor(code, stage, max, message, what) {
    super(`${what}: ${CODES[code] ?? code}${message ? ` (${message})` : ""}`);
    this.code = code;
    this.stage = STAGES[stage] ?? String(stage);
    this.max = max;
    this.detail = message;
  }
};
function writeImports() {
  const host = { memory: null, sink: null, poll: null, busy: false };
  const imports = {
    uo_host: {
      // G4: the layout asks every few ms whether to stop; a throwing callback counts as a cancel
      // (an exception must never unwind through the wasm frames) and the callback calls nothing back
      layout_poll() {
        try {
          return host.poll && host.poll() ? 1 : 0;
        } catch {
          return 1;
        }
      },
      // copies the chunk out of wasm memory (which may move when it grows) and calls nothing back
      pdf_chunk(ptr, len2) {
        if (!host.sink) return 1;
        host.sink(new Uint8Array(host.memory.buffer, ptr, len2).slice());
        return 0;
      }
    }
  };
  return { imports, host };
}
var enc = new TextEncoder();
var dec = new TextDecoder();
function bindWrite(w, host) {
  host.memory = w.memory;
  const r = bindRender(w);
  const { Buf, put } = r;
  const envRegistry = new FinalizationRegistry((ptr) => w.uo_write_env_free(ptr));
  const docRegistry = new FinalizationRegistry((ptr) => w.uo_write_document_free(ptr));
  const layoutRegistry = new FinalizationRegistry((ptr) => w.uo_layout_free(ptr));
  const lastError = (what) => {
    const info = w.uo_alloc_bytes(24);
    const code = w.uo_last_error(info);
    const d = new DataView(w.memory.buffer, info, 24);
    const stage = d.getInt32(4, true), max = Number(d.getBigUint64(8, true)), n = Number(d.getBigUint64(16, true));
    w.uo_free_bytes(info, 24);
    let message = "";
    if (n > 0) {
      const p = w.uo_alloc_bytes(n);
      w.uo_last_error_message(p, n);
      message = dec.decode(new Uint8Array(w.memory.buffer, p, n).slice());
      w.uo_free_bytes(p, n);
    }
    w.uo_last_error_clear();
    return new WriteError(code, stage, max, message, what);
  };
  const check = (status, what) => {
    if (status !== 0) throw lastError(what);
  };
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const text = (s) => arg(enc.encode(s ?? ""));
  const take = (ptr, what) => {
    const { status, data } = new Buf(ptr).take();
    if (status === 1) return null;
    if (status !== 0) throw new Error(`${what}: status ${status}`);
    return data;
  };
  const dv = (data) => new DataView(data.buffer, data.byteOffset, data.byteLength);
  const reader = (data) => {
    const d = dv(data);
    let at = 0;
    return {
      u8: () => d.getUint8(at++),
      u32: () => {
        const v = d.getUint32(at, true);
        at += 4;
        return v;
      },
      i32: () => {
        const v = d.getInt32(at, true);
        at += 4;
        return v;
      },
      f64: () => {
        const v = d.getFloat64(at, true);
        at += 8;
        return v;
      },
      str: () => {
        const n = d.getUint32(at, true);
        at += 4;
        let s = "";
        for (let i2 = 0; i2 < n; i2++) {
          s += String.fromCharCode(d.getUint16(at, true));
          at += 2;
        }
        return s;
      }
    };
  };
  const lines = (data) => data && data.length ? dec.decode(data).split("\n").filter((l) => l) : [];
  class WriteEnv {
    #ptr;
    constructor(phone) {
      this.#ptr = w.uo_write_env_new(phone ? 1 : 0);
      envRegistry.register(this, this.#ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    #live() {
      if (!this.#ptr) throw new Error("environment freed");
      return this.#ptr;
    }
    free() {
      if (!this.#ptr) return;
      envRegistry.unregister(this);
      w.uo_write_env_free(this.#ptr);
      this.#ptr = 0;
    }
    /** `resolver.getWithFile(family)`: `{ source, embeddable, faces: [{ variant, bytes, ttcIndex? }] }` */
    pushFamily(family, { source = "host", embeddable = true, faces = [] } = {}) {
      const parts = [];
      for (const f of faces) {
        const head = new Uint8Array(9);
        const d = new DataView(head.buffer);
        head[0] = VARIANTS.indexOf(f.variant ?? "regular");
        d.setInt32(1, f.ttcIndex ?? -1, true);
        d.setUint32(5, f.bytes.length, true);
        parts.push(head, f.bytes);
      }
      const total = parts.reduce((n, p) => n + p.length, 0);
      const all = new Uint8Array(total);
      let at = 0;
      for (const p of parts) {
        all.set(p, at);
        at += p.length;
      }
      const s = SOURCES.indexOf(source);
      check(w.uo_write_env_push_family(this.#live(), ...text(family), s, embeddable ? 1 : 0, ...arg(all)), "pushFamily");
    }
    /** one hosted asset face, with its `*-advances.json` text when there is one */
    pushAsset(family, variant, bytes, advancesJson) {
      check(w.uo_write_env_push_asset(this.#live(), ...text(family), VARIANTS.indexOf(variant), ...arg(bytes), ...text(advancesJson)), "pushAsset");
    }
    clearFonts() {
      w.uo_write_env_clear_fonts(this.#live());
    }
    /** `[{ family, variants }]` the layouts asked for and nothing answered (each pair once) */
    takeMissing() {
      return lines(take(w.uo_write_env_take_missing(this.#live()), "takeMissing")).map((l) => {
        const [family, v] = l.split("	");
        return { family, variants: v.split(",") };
      });
    }
    registerHyphenation(patternText) {
      check(w.uo_write_env_register_hyphenation(this.#live(), ...text(patternText)), "registerHyphenation");
    }
  }
  class WriteDocument {
    #ptr;
    constructor(ptr) {
      this.#ptr = ptr;
      docRegistry.register(this, ptr, this);
    }
    #live() {
      if (!this.#ptr) throw new Error("document freed");
      return this.#ptr;
    }
    free() {
      if (!this.#ptr) return;
      docRegistry.unregister(this);
      w.uo_write_document_free(this.#ptr);
      this.#ptr = 0;
    }
    /** the pattern ids to fetch and `env.registerHyphenation` before laying out; `o.tsHyphenation`: the layout will run under
     *  the frozen TS's English data (bit 16, parity tests only), else English is Word's `en-us-word` (WordCraft study, D1) */
    hyphenationPatterns(env, appLanguages = ["pt-BR", "en", "es"], o = {}) {
      const flags = o.tsHyphenation ? 1 << 16 : 0;
      return lines(take(w.uo_write_hyphenation_patterns(this.#live(), env.ptr, ...text(appLanguages.join("\n")), flags), "hyphenationPatterns"));
    }
    /** wave B (W2): `getLinks()` = `documentLinks(full.blocks)`: `[{ address?, anchor?, text }]` in document order */
    links() {
      return JSON.parse(dec.decode(take(w.uo_write_links(this.#live()), "links")));
    }
    /** wave B (W2): `getCustomInlines(type?)` = `documentCustomInlines(full.blocks, type)`: `[{ type, data, fallbackText }]` */
    customInlines(type) {
      const has = type !== void 0 && type !== null;
      return JSON.parse(dec.decode(take(w.uo_write_custom_inlines(this.#live(), ...has ? text(String(type)) : [0, 0], has ? 1 : 0), "customInlines")));
    }
    /** wave B (W2): the body block bookmark `name` starts in (`full.bookmarks.get(name)`), or null */
    bookmarkBlock(name) {
      const b = w.uo_write_bookmark_block(this.#live(), ...text(String(name)));
      return b < 0 ? null : b;
    }
    /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
    replacedTextParts() {
      if (typeof w.uo_write_replaced_text !== "function") return [];
      return lines(take(w.uo_write_replaced_text(this.#live()), "replacedTextParts"));
    }
    /** `layoutDocument(full, viewer provider, options)` */
    layout(env, o = {}) {
      const now2 = o.now instanceof Date ? o.now.getTime() : o.now ?? Date.now();
      const tz = o.tzOffsetMin ?? -new Date(now2).getTimezoneOffset();
      let flags = ["on", "off", "force"].indexOf(o.hyphenation ?? "on");
      flags |= ["print", "web", "draft"].indexOf(o.view ?? "print") << 2;
      flags |= [void 0, "final", "simple", "all", "original"].indexOf(o.revisions) << 4;
      if (o.hyphenationLanguages) flags |= 1 << 8;
      if (typeof o.cancelCheck === "function") flags |= 1 << 9;
      if (o.tsEmptyTheme) flags |= 1 << 10;
      if (o.tsPagerefWithoutChapter) flags |= 1 << 11;
      if (o.tsThemeTint) flags |= 1 << 12;
      if (o.tsMissingSettings) flags |= 1 << 13;
      if (o.tsLinkedCell) flags |= 1 << 14;
      if (o.tsRefBookmarks) flags |= 1 << 15;
      if (o.tsHyphenation) flags |= 1 << 16;
      if (o.tsKeepLines) flags |= 1 << 17;
      if (o.tsWcLines) flags |= 1 << 18;
      if (o.tsWcPage) flags |= 1 << 19;
      if (o.tsWcTables) flags |= 1 << 20;
      if (o.tsWcFields) flags |= 1 << 21;
      if (host.busy) throw new Error("layout() cannot be called from cancelCheck or while another layout runs");
      const rv = o.revisionView;
      if (rv) {
        const names = (a) => a.map((n) => String(n).replace(/[\u001f\n]/g, " ")).join("");
        const lines2 = [rv.mode, rv.insDel === false ? "0" : "1", rv.formatting === false ? "0" : "1", rv.authors ? names(rv.authors) : "*", names(rv.order ?? [])];
        check(w.uo_write_document_revision_view(this.#live(), ...text(lines2.join("\n"))), "revisionView");
      }
      host.busy = true;
      host.poll = o.cancelCheck ?? null;
      let p;
      try {
        p = w.uo_write_layout(this.#live(), env.ptr, now2, tz, flags, o.webWidthTw ?? 0, ...text(o.lang), ...text((o.hyphenationLanguages ?? []).join("\n")), o.maxPages ?? 0, o.generation ?? 0);
      } finally {
        host.poll = null;
        host.busy = false;
        if (rv) w.uo_write_document_revision_view(this.#live(), 0, 0);
      }
      if (!p) throw lastError("layout");
      return new WriteLayout(p);
    }
  }
  class WriteLayout {
    #ptr;
    constructor(ptr) {
      this.#ptr = ptr;
      layoutRegistry.register(this, ptr, this);
    }
    /** the handle (the session's caret exports take it; 0 once freed) */
    get ptr() {
      return this.#ptr;
    }
    #live() {
      if (!this.#ptr) throw new Error("layout freed");
      return this.#ptr;
    }
    free() {
      if (!this.#ptr) return;
      layoutRegistry.unregister(this);
      w.uo_layout_free(this.#ptr);
      this.#ptr = 0;
    }
    get pageCount() {
      return w.uo_layout_page_count(this.#live());
    }
    /** `{ w, h, section, number, hfItems }` (twips) */
    pageInfo(i2) {
      const g = reader(take(w.uo_layout_page_info(this.#live(), i2), "pageInfo"));
      const out = { w: g.f64(), h: g.f64(), section: g.u32(), number: g.f64() };
      const hf = g.i32();
      return hf < 0 ? out : { ...out, hfItems: hf };
    }
    /** `[{ w, h, background? }]` of every page (twips; the colour string as `decodePage` gives it): what the viewer reads of
     *  all pages before it decodes the ones it paints */
    pageHeads() {
      const g = reader(take(w.uo_layout_page_heads(this.#live()), "pageHeads"));
      const out = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) {
        const h = { w: g.f64(), h: g.f64() };
        if (g.u8() === 1) h.background = g.str();
        out.push(h);
      }
      return out;
    }
    /** the page message of page `i` (resource deltas since the last page this layout encoded) with the
     *  Write section as its `app`: lines, chars, formats, objects, cells and the text layer's paragraphs */
    encodePage(i2) {
      return take(w.uo_layout_encode_page(this.#live(), i2), "encodePage");
    }
    /** `collectAnnotations` of the viewer: `{ comments: [{ id, author?, text, rects }], headings: [{ level, text, page, y }] }` (twips) */
    annotations() {
      const g = reader(take(w.uo_layout_annotations(this.#live()), "annotations"));
      const comments = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) {
        const id = g.f64();
        const c = g.u8() === 1 ? { id, author: g.str() } : { id };
        c.text = g.str();
        c.rects = [];
        for (let k = 0, m = g.u32(); k < m; k++) c.rects.push({ page: g.u32(), x: g.f64(), y: g.f64(), w: g.f64(), h: g.f64() });
        comments.push(c);
      }
      const headings = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) {
        const level = g.f64(), page = g.u32(), y = g.f64();
        headings.push({ level, text: g.str(), page, y });
      }
      return { comments, headings };
    }
    /** the item-addressed paint operations of render.mjs, on this layout's view (Buf results) */
    get paint() {
      return r.paintOps(() => w.uo_layout_view(this.#live()));
    }
    /** the decoded facade of the paint operations (render.mjs `rasters`): the `RasterSource` of the TS painter (js/paint.ts) */
    rasters() {
      return r.rasters(this.paint);
    }
    /** `{ links: [{ page, x, y, w, h, uri } | { page, x, y, w, h, dest: { page, top } }], outline: [{ title, level, page, top }] }` (points) */
    navigation() {
      const g = reader(take(w.uo_layout_navigation(this.#live()), "navigation"));
      const links = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) {
        const l = { page: g.u32(), x: g.f64(), y: g.f64(), w: g.f64(), h: g.f64() };
        if (g.u8() === 0) l.uri = g.str();
        else l.dest = { page: g.u32(), top: g.f64() };
        links.push(l);
      }
      const outline = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) {
        const level = g.u32(), page = g.u32(), top = g.f64();
        outline.push({ title: g.str(), level, page, top });
      }
      return { links, outline };
    }
    /** `runBoxes`: `'links'` or `'inlines'` → `[{ page, x, y, w, h, baseline, value }]` (twips) */
    runBoxes(kind = "links") {
      const g = reader(take(w.uo_layout_run_boxes(this.#live(), kind === "links" ? 0 : 1), "runBoxes"));
      const out = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) out.push({ page: g.u32(), x: g.f64(), y: g.f64(), w: g.f64(), h: g.f64(), baseline: g.f64(), value: g.str() });
      return out;
    }
    /**
     * wave B (W2): the plugin inlines' boxes with what a renderer needs: `[{ page, x, y, w, h, baseline, value: { type, data,
     * fallbackText }, props, face, sizePt, color }]` (twips; `face` the index of the glyph run's face, -1 without one)
     */
    inlineBoxes() {
      return JSON.parse(dec.decode(take(w.uo_layout_inline_boxes(this.#live()), "inlineBoxes")));
    }
    /** wave B (W2): a renderer's `measureText(text)` in face `face` (-1: none) at `sizePt`, twips */
    measureText(face, sizePt, s) {
      return w.uo_layout_measure_text(this.#live(), face, sizePt, ...text(s));
    }
    /** wave B (W2): the text of each link box's run (`runBoxes('links')` order): the TS box's `run.text` (`udv-link-click`) */
    linkTexts() {
      const g = reader(take(w.uo_layout_link_texts(this.#live()), "linkTexts"));
      const out = [];
      for (let i2 = 0, n = g.u32(); i2 < n; i2++) out.push(g.str());
      return out;
    }
    /** `blockLine(layout, block)`: `{ page, y }` or null */
    blockLine(block) {
      const data = take(w.uo_layout_block_line(this.#live(), block), "blockLine");
      if (!data) return null;
      const g = reader(data);
      return { page: g.u32(), y: g.f64() };
    }
    warnings() {
      return lines(take(w.uo_layout_warnings(this.#live()), "warnings"));
    }
    missingFaces() {
      return lines(take(w.uo_layout_missing_faces(this.#live()), "missingFaces")).map((l) => {
        const [family, b, i2] = l.split("	");
        return { family, bold: b === "1", italic: i2 === "1" };
      });
    }
    /** the font file of face `i` of the messages (for a `FontFace`), or null */
    faceBytes(i2) {
      const { status, data } = new Buf(w.uo_layout_face_bytes(this.#live(), i2)).take();
      return status === 0 ? data : null;
    }
    imageBytes(i2) {
      const { status, data } = new Buf(w.uo_layout_image_bytes(this.#live(), i2)).take();
      return status === 0 ? data : null;
    }
    /** the SVG version of image `i` (the vector the viewer paints in place of the raster), or null */
    imageSvg(i2) {
      const { status, data } = new Buf(w.uo_layout_image_svg(this.#live(), i2)).take();
      return status === 0 ? data : null;
    }
    /** image `i` decoded by the engine (PNG, GIF, BMP, TIFF): `{ width, height, data }` (RGBA8), or null (wave 7, F2) */
    imageRgba(i2) {
      const { status, data } = new Buf(w.uo_layout_image_rgba(this.#live(), i2)).take();
      if (status !== 0 || data.length < 8) return null;
      const d = new DataView(data.buffer, data.byteOffset, 8);
      return { width: d.getUint32(0, true), height: d.getUint32(4, true), data: data.subarray(8) };
    }
    /** the PDF in chunks: `{ chunks, length }` (`new Blob(chunks, { type: 'application/pdf' })` in a browser) */
    pdf({ compress: compress2 = true, untrusted = false, chunk = 0 } = {}) {
      const chunks = [];
      host.sink = (c) => chunks.push(c);
      let n;
      try {
        n = w.uo_layout_pdf(this.#live(), (compress2 ? 1 : 0) | (untrusted ? 2 : 0), chunk);
      } finally {
        host.sink = null;
      }
      if (n < 0) throw lastError("pdf");
      return { chunks, length: n };
    }
    /**
     * Gate W5: the PDF of `pdf()` page by page, so the caller may stop between two pages (an abort) and report progress:
     * `{ pages, done, step(), finish(), free() }`. `step()` paints the next page and answers the pages done; `finish()` writes the
     * rest and answers `{ chunks, length }` (the bytes of `pdf()`); `free()` drops an unfinished job. A failed step spends the job
     * (it is freed; the error is thrown). The layout must stay alive and unchanged until the job is finished or freed.
     */
    pdfJob({ compress: compress2 = true, untrusted = false, chunk = 0 } = {}) {
      const layout = this;
      let job = w.uo_layout_pdf_begin(this.#live(), (compress2 ? 1 : 0) | (untrusted ? 2 : 0), chunk);
      if (!job) throw lastError("pdf");
      const chunks = [];
      const pages = w.uo_pdf_job_pages(job);
      let done2 = 0;
      const live4 = () => {
        if (!job) throw new Error("PDF job finished or freed");
        return job;
      };
      const fed = (f) => {
        host.sink = (c) => chunks.push(c);
        try {
          return f();
        } finally {
          host.sink = null;
        }
      };
      return {
        pages,
        get done() {
          return done2;
        },
        step() {
          const j = live4();
          const n = fed(() => w.uo_pdf_job_step(j, layout.#live()));
          if (n < 0) {
            this.free();
            throw lastError("pdf");
          }
          return done2 = n;
        },
        finish() {
          const j = live4();
          const l = layout.#live();
          job = 0;
          const n = fed(() => w.uo_pdf_job_finish(j, l));
          if (n < 0) throw lastError("pdf");
          return { chunks, length: n };
        },
        free() {
          if (!job) return;
          w.uo_pdf_job_free(job);
          job = 0;
          chunks.length = 0;
        }
      };
    }
  }
  return {
    WriteEnv,
    WriteDocument,
    WriteLayout,
    render: r,
    newEnv: ({ phone = false } = {}) => new WriteEnv(phone),
    /** a layout handle another export made (the session's `uo_session_layout`): owned, freed by `free()` or the registry */
    wrapLayout: (ptr) => new WriteLayout(ptr),
    /** the last error of the module as a WriteError (after an export answered null) */
    lastError,
    /** opens docx bytes; throws a WriteError */
    open(bytes) {
      const p = w.uo_write_open(...arg(bytes));
      if (!p) throw lastError("open");
      return new WriteDocument(p);
    }
  };
}
function canCompileWasm() {
  if (typeof WebAssembly !== "object" || typeof WebAssembly.Module !== "function") return false;
  try {
    new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return true;
  } catch {
    return false;
  }
}
var fetchBytes = async (src) => {
  const r = await src;
  if (r instanceof Uint8Array) return r;
  if (r instanceof ArrayBuffer || ArrayBuffer.isView(r)) return new Uint8Array(r.buffer ?? r, r.byteOffset ?? 0, r.byteLength);
  const res = typeof r === "string" || r instanceof URL ? await fetch(r) : r;
  if (!res.ok) throw new Error(`${res.url || "wasm"}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};
var compileSource = async (src) => {
  const r = await src;
  const res = typeof r === "string" || r instanceof URL ? await fetch(r) : r;
  if (typeof Response === "undefined" || !(res instanceof Response)) return WebAssembly.compile(await fetchBytes(res));
  if (!res.ok) throw new Error(`${res.url || "wasm"}: HTTP ${res.status}`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (typeof WebAssembly.compileStreaming === "function" && type === "application/wasm") return WebAssembly.compileStreaming(res);
  return WebAssembly.compile(new Uint8Array(await res.arrayBuffer()));
};
var compiledByUrl = /* @__PURE__ */ new Map();
var compiledByObject = /* @__PURE__ */ new WeakMap();
function compiled(src) {
  const url = typeof src === "string" ? src : src instanceof URL ? src.href : null;
  const hit = url !== null ? compiledByUrl.get(url) : compiledByObject.get(src);
  if (hit) return hit;
  const p = compileSource(src);
  if (url !== null) compiledByUrl.set(url, p);
  else compiledByObject.set(src, p);
  p.catch(() => {
    if (url !== null) {
      if (compiledByUrl.get(url) === p) compiledByUrl.delete(url);
    } else compiledByObject.delete(src);
  });
  return p;
}
async function loadWrite({ engine = "auto", wasm, js } = {}) {
  const viaWasm = async () => {
    if (wasm === void 0) throw new Error("loadWrite: no wasm source");
    const { imports, host } = writeImports();
    const module = await compiled(wasm);
    const instance = await WebAssembly.instantiate(module, imports);
    return { uo: bindWrite(instance.exports, host), engine: "wasm", exports: instance.exports, module };
  };
  const viaJs = async () => {
    if (js === void 0) throw new Error("loadWrite: no js (wasm2js) source");
    let m = typeof js === "string" || js instanceof URL ? await import(
      /* @vite-ignore */
      String(js)
    ) : js;
    if (typeof m === "function" && m.length === 0) m = await m();
    const factory = typeof m === "function" ? m : m.default;
    const { imports, host } = writeImports();
    const exports = factory(imports);
    return { uo: bindWrite(exports, host), engine: "js", exports };
  };
  if (engine === "wasm") return viaWasm();
  if (engine === "js") return viaJs();
  if (engine !== "auto") throw new Error(`loadWrite: unknown engine '${engine}'`);
  if (!canCompileWasm()) return viaJs();
  try {
    return await viaWasm();
  } catch (e) {
    if (js !== void 0 && (e instanceof EvalError || typeof WebAssembly === "object" && e instanceof WebAssembly.CompileError)) return viaJs();
    throw e;
  }
}

// ../../../core/crates/uo-wasm/js/gen/write.ts
var MAGIC = new Uint8Array([85, 79, 87, 76]);
var SCHEMA_HASH = new Uint8Array([72, 19, 91, 28, 131, 101, 200, 94]);
var MSG_WRITE_PAGE = 0;
function readWritePage(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_section = r.u32();
  const f_number = r.f64();
  let f_hf_items;
  if (bitAt(bm, 0)) f_hf_items = r.u32();
  const f_lines = r.list(352, () => readLaidOutLine(r, t));
  const f_pfmts = r.list(200, () => readLineParaFormat(r, t));
  let f_objects;
  if (bitAt(bm, 1)) f_objects = r.list(272, () => readPlacedObject(r, t));
  let f_cells;
  if (bitAt(bm, 2)) f_cells = r.list(328, () => readPlacedCell(r, t));
  const f_clip_src = r.list(16, () => readClipSrc(r, t));
  const f_paras = r.list(16, () => readTextPara(r, t));
  const o = { section: f_section, number: f_number, lines: f_lines, pfmts: f_pfmts, clipSrc: f_clip_src, paras: f_paras };
  if (f_hf_items !== void 0) o.hfItems = f_hf_items;
  if (f_objects !== void 0) o.objects = f_objects;
  if (f_cells !== void 0) o.cells = f_cells;
  return o;
}
function readTextPara(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_text = r.utf16();
  let f_level;
  if (bitAt(bm, 0)) f_level = r.f64();
  const o = { text: f_text };
  if (f_level !== void 0) o.level = f_level;
  return o;
}
function readLineCharColumns(r, t) {
  void t;
  const n = r.listLen(136);
  const out = [];
  for (let i2 = 0; i2 < n; i2++) out.push({});
  for (let i2 = 0; i2 < n; i2++) out[i2].o = r.u32();
  for (let i2 = 0; i2 < n; i2++) out[i2].x = r.f64();
  for (let i2 = 0; i2 < n; i2++) out[i2].w = r.f64();
  return out;
}
function readRevBar(r, t) {
  void t;
  const f_before = r.f64();
  const f_after = r.f64();
  const o = { before: f_before, after: f_after };
  return o;
}
function readLineFrame(r, t) {
  void t;
  const f_l = r.f64();
  const f_r = r.f64();
  const o = { l: f_l, r: f_r };
  return o;
}
function readLaidOutLine(r, t) {
  void t;
  const bm = r.bitmap(6);
  const f_ref = r.utf16();
  const f_start = r.u32();
  const f_end = r.u32();
  const f_x = r.f64();
  const f_y = r.f64();
  const f_height = r.f64();
  const f_baseline = r.f64();
  const f_width = r.f64();
  let f_chars;
  if (bitAt(bm, 0)) f_chars = readLineCharColumns(r, t);
  let f_hyph;
  if (bitAt(bm, 1)) f_hyph = r.u32();
  let f_rev;
  if (bitAt(bm, 2)) f_rev = readRevBar(r, t);
  let f_frame;
  if (bitAt(bm, 3)) f_frame = readLineFrame(r, t);
  let f_pfmt;
  if (bitAt(bm, 4)) f_pfmt = r.u32();
  let f_para;
  if (bitAt(bm, 5)) f_para = r.u32();
  const o = { ref: f_ref, start: f_start, end: f_end, x: f_x, y: f_y, height: f_height, baseline: f_baseline, width: f_width };
  if (f_chars !== void 0) o.chars = f_chars;
  if (f_hyph !== void 0) o.hyph = f_hyph;
  if (f_rev !== void 0) o.rev = f_rev;
  if (f_frame !== void 0) o.frame = f_frame;
  if (f_pfmt !== void 0) o.pfmt = f_pfmt;
  if (f_para !== void 0) o.para = f_para;
  return o;
}
var TAB_ALIGN_TAGS = ["left", "center", "right", "decimal", "bar", "clear", "num"];
var TAB_ALIGN_INDEX = new Map(TAB_ALIGN_TAGS.map((s, i2) => [s, i2]));
function readTabAlign(r, t) {
  void t;
  return TAB_ALIGN_TAGS[r.tag("TabAlign", TAB_ALIGN_TAGS.length)];
}
var TAB_LEADER_TAGS = ["none", "dot", "hyphen", "underscore", "heavy", "middleDot"];
var TAB_LEADER_INDEX = new Map(TAB_LEADER_TAGS.map((s, i2) => [s, i2]));
function readTabLeader(r, t) {
  void t;
  return TAB_LEADER_TAGS[r.tag("TabLeader", TAB_LEADER_TAGS.length)];
}
function readTabSpec(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_val = readTabAlign(r, t);
  const f_pos = r.f64();
  let f_leader;
  if (bitAt(bm, 0)) f_leader = readTabLeader(r, t);
  const o = { val: f_val, pos: f_pos };
  if (f_leader !== void 0) o.leader = f_leader;
  return o;
}
function readLineParaFormat(r, t) {
  void t;
  const f_left = r.f64();
  const f_right = r.f64();
  const f_first_line = r.f64();
  const f_tabs = r.list(80, () => readTabSpec(r, t));
  const o = { left: f_left, right: f_right, firstLine: f_first_line, tabs: f_tabs };
  return o;
}
var LAYER_TAGS = ["behind", "front"];
var LAYER_INDEX = new Map(LAYER_TAGS.map((s, i2) => [s, i2]));
function readLayer(r, t) {
  void t;
  return LAYER_TAGS[r.tag("Layer", LAYER_TAGS.length)];
}
function readObjectFrame(r, t) {
  void t;
  const f_col_x = r.f64();
  const f_col_w = r.f64();
  const f_para_top = r.f64();
  const f_page_w = r.f64();
  const f_page_h = r.f64();
  const f_mar_l = r.f64();
  const f_mar_r = r.f64();
  const f_mar_t = r.f64();
  const f_mar_b = r.f64();
  const f_body_top = r.f64();
  const o = { colX: f_col_x, colW: f_col_w, paraTop: f_para_top, pageW: f_page_w, pageH: f_page_h, marL: f_mar_l, marR: f_mar_r, marT: f_mar_t, marB: f_mar_b, bodyTop: f_body_top };
  return o;
}
function readObjectContent(r, t) {
  void t;
  const f_lines = r.list(352, () => readLaidOutLine(r, t));
  const f_xf = r.list(64, () => r.f64());
  const o = { lines: f_lines, xf: f_xf };
  return o;
}
function readPlacedObject(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_run;
  if (bitAt(bm, 0)) f_run = r.utf16();
  let f_drawing;
  if (bitAt(bm, 1)) f_drawing = r.u32();
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_layer = readLayer(r, t);
  const f_hf = bitAt(bm, 2);
  let f_frame;
  if (bitAt(bm, 3)) f_frame = readObjectFrame(r, t);
  let f_content;
  if (bitAt(bm, 4)) f_content = readObjectContent(r, t);
  const o = { x: f_x, y: f_y, w: f_w, h: f_h, layer: f_layer, hf: f_hf };
  if (f_run !== void 0) o.run = f_run;
  if (f_drawing !== void 0) o.drawing = f_drawing;
  if (f_frame !== void 0) o.frame = f_frame;
  if (f_content !== void 0) o.content = f_content;
  return o;
}
function readPlacedCell(r, t) {
  void t;
  const f_ref = r.utf16();
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_span = r.f64();
  const o = { ref: f_ref, x: f_x, y: f_y, w: f_w, h: f_h, span: f_span };
  return o;
}
function readClipSrc(r, t) {
  void t;
  const f_item = r.u32();
  const f_image = r.u32();
  const o = { item: f_item, image: f_image };
  return o;
}
function newTables2() {
  return { generation: void 0 };
}
function decodeWritePage(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_WRITE_PAGE) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_WRITE_PAGE}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables2());
  try {
    const msg = readWritePage(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}

// ../../../core/crates/uo-wasm/js/band.ts
var REFS = {
  face: "faces",
  image: "images",
  fx: "textFx",
  backgroundFill: "pageFills",
  cust: "cust"
};
var Cmp = class {
  #memo = /* @__PURE__ */ new Map();
  a;
  b;
  shared;
  constructor(a, b, shared) {
    this.a = a;
    this.b = b;
    this.shared = shared;
  }
  /** entry `i` of table `t` paints the same in both layouts (faces and images: the same bytes too) */
  ref(t, i2) {
    const k = `${t}:${i2}`;
    const had = this.#memo.get(k);
    if (had !== void 0) return had;
    this.#memo.set(k, false);
    const x2 = this.a[t][i2], y = this.b[t][i2];
    const bytes = t === "faces" ? this.shared.faces[i2] === true : t === "images" ? this.shared.images[i2] === true : true;
    const r = bytes && x2 !== void 0 && y !== void 0 && this.eq(x2, y);
    this.#memo.set(k, r);
    return r;
  }
  /** structural equality; a table index is equal when it is the same index of an entry that paints the same */
  eq(a, b) {
    if (a === b) return true;
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      for (let i2 = 0; i2 < a.length; i2++) if (!this.eq(a[i2], b[i2])) return false;
      return true;
    }
    if (ArrayBuffer.isView(a)) {
      if (!ArrayBuffer.isView(b) || a.constructor !== b.constructor) return false;
      const x2 = a, y = b;
      if (x2.length !== y.length) return false;
      for (let i2 = 0; i2 < x2.length; i2++) if (x2[i2] !== y[i2]) return false;
      return true;
    }
    if (Array.isArray(b) || ArrayBuffer.isView(b)) return false;
    const oa = a, ob = b;
    const ka = Object.keys(oa);
    if (ka.length !== Object.keys(ob).length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(ob, k)) return false;
      const va = oa[k], vb = ob[k];
      const t = REFS[k];
      if (t !== void 0 && typeof va === "number") {
        if (va !== vb || !this.ref(t, va)) return false;
        continue;
      }
      if (k === "glyphs" && Array.isArray(va) && Array.isArray(vb)) {
        if (va.length !== vb.length) return false;
        for (let i2 = 0; i2 < va.length; i2++) {
          const g = va[i2], h = vb[i2];
          if (g.cp !== h.cp || g.x !== h.x || g.gid !== h.gid || Object.keys(g).length !== Object.keys(h).length) return false;
        }
        continue;
      }
      if (!this.eq(va, vb)) return false;
    }
    return true;
  }
};
function extent(it) {
  switch (it.t) {
    case "glyphs": {
      if (it.fx !== void 0) return null;
      const em = it.sizePt * 20;
      return [it.y - 2 * em, it.y + em];
    }
    case "rect":
      return [Math.min(it.y, it.y + it.h), Math.max(it.y, it.y + it.h)];
    case "line": {
      const lw = it.widthPt * 20;
      return [Math.min(it.y1, it.y2) - lw, Math.max(it.y1, it.y2) + lw];
    }
    default:
      return null;
  }
}
function pathExtent(cmds) {
  let lo = Infinity, hi = -Infinity;
  for (const c of cmds) {
    for (const [k, v] of Object.entries(c)) {
      if (k[0] === "y" && typeof v === "number") {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  return lo <= hi ? [lo, hi] : null;
}
function objectExtent(it) {
  switch (it.t) {
    case "image": {
      if (it.pic !== void 0) return null;
      const r = Math.hypot(it.w, it.h) / 2, cy = it.y + it.h / 2;
      return [cy - r, cy + r];
    }
    case "shape": {
      if (it.shadow !== void 0 || it.fx !== void 0) return null;
      const r = Math.hypot(it.w, it.h) / 2 + (it.stroke ? it.stroke.widthPt * 20 : 0), cy = it.y + it.h / 2;
      return [cy - r, cy + r];
    }
    case "path": {
      const e = pathExtent(it.cmds);
      const sw = it.stroke ? it.stroke.widthPt * 20 : 0;
      return e ? [e[0] - sw, e[1] + sw] : null;
    }
    default:
      return null;
  }
}
function changedBand(a, b, shared, slackTw = 0) {
  const pa = a.page, pb = b.page;
  if (pa.widthTw !== pb.widthTw || pa.heightTw !== pb.heightTw || pa.background !== pb.background || !!pa.backgroundShow !== !!pb.backgroundShow) return null;
  if (a.hf !== b.hf) return null;
  const c = new Cmp(a.tables, b.tables, shared);
  if (pa.backgroundFill !== pb.backgroundFill || pa.backgroundFill !== void 0 && !c.ref("pageFills", pa.backgroundFill)) return null;
  const A = pa.items, B = pb.items;
  const m = A.length, n = B.length;
  const stack = [];
  let p = 0;
  while (p < m && p < n && c.eq(A[p], B[p])) {
    const it = A[p];
    if (it.t === "clip") {
      if (it.op === "push") stack.push(false);
      else stack.pop();
    } else if (it.t === "xform") {
      if (it.op === "push" && it.m) stack.push(true);
      else stack.pop();
    }
    p++;
  }
  if (p === m && p === n) return "same";
  let s = 0;
  while (s < m - p && s < n - p && c.eq(A[m - 1 - s], B[n - 1 - s])) s++;
  if (p < a.hf || stack.includes(true)) return null;
  let y0 = Infinity, y1 = -Infinity;
  for (const [items, end] of [[A, m - s], [B, n - s]]) {
    for (let i2 = p; i2 < end; i2++) {
      const e = extent(items[i2]);
      if (!e || !Number.isFinite(e[0]) || !Number.isFinite(e[1])) return null;
      if (e[0] < y0) y0 = e[0];
      if (e[1] > y1) y1 = e[1];
    }
  }
  if (!(y0 <= y1)) return null;
  const lo = y0 - slackTw, hi = y1 + slackTw;
  let xf = 0;
  const xs = [];
  for (const it of B) {
    if (it.t === "clip") {
      if (it.op === "push") xs.push(false);
      else if (xs.pop()) xf--;
      continue;
    }
    if (it.t === "xform") {
      if (it.op === "push" && it.m) {
        xs.push(true);
        xf++;
      } else if (xs.pop()) xf--;
      continue;
    }
    if (it.t !== "image" && it.t !== "shape" && it.t !== "path") continue;
    if (xf > 0) return null;
    const e = objectExtent(it);
    if (!e || !Number.isFinite(e[0]) || !Number.isFinite(e[1])) return null;
    if (e[1] >= lo && e[0] <= hi) return null;
  }
  return { y0, y1 };
}

// ../../../core/crates/uo-wasm/js/hyphen-patterns.mjs
var LOADERS = {
  pt: () => import("./pt-H7BH2TJF.js"),
  "en-us": () => import("./en-us-PFWDBP2T.js"),
  es: () => import("./es-SREKPYHT.js"),
  fr: () => import("./fr-2Z2H6B4F.js"),
  "de-1996": () => import("./de-1996-WDCMFLQQ.js"),
  it: () => import("./it-5TW3D3UI.js"),
  nl: () => import("./nl-6OLQEKC2.js"),
  // Word's data (W14): English, Portuguese and Spanish under Word's rules — patterns learned from Word's measured break
  // points (generated by core/tools/hyphen/gen_word_patterns.mjs, not part of the frozen TS)
  "en-us-word": () => import("./en-us-word-SMPJJ5RC.js"),
  "pt-word": () => import("./pt-word-TPHY6NMU.js"),
  "es-word": () => import("./es-word-AXTRHNNA.js"),
  // W14b: French, German, Italian, Dutch and Portugal's Portuguese (Office language accessory packs), the same way
  "fr-word": () => import("./fr-word-HTZ3ZY2B.js"),
  "de-word": () => import("./de-word-2LYM55DP.js"),
  "it-word": () => import("./it-word-QHNM34ZE.js"),
  "nl-word": () => import("./nl-word-TQJSMR53.js"),
  "pt-pt-word": () => import("./pt-pt-word-HI7W2WGV.js")
};
async function hyphenationPatternText(id) {
  if (!Object.hasOwn(LOADERS, id)) return null;
  const d = (await LOADERS[id]()).default;
  return `id ${d.id}
left ${d.left}
right ${d.right}
[patterns]
${d.patterns}
[exceptions]
${d.exceptions}
`;
}

// ../../../core/crates/uo-wasm/js/doc.mjs
var dec2 = new TextDecoder();
var STATUS = { 3: "not a readable Word 97-2003 document", 4: "the document is password-protected", 7: "a limit of the conversion was reached", 11: "null result", 14: "no .doc converter module" };
var DocError = class extends Error {
  constructor(status, what, detail = "") {
    super(`${what}: ${STATUS[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.name = "DocError";
    this.status = status;
    this.detail = detail;
  }
};
function isCompoundFile(bytes) {
  const sig = [208, 207, 17, 224, 161, 177, 26, 225];
  return !!bytes && bytes.length >= 8 && sig.every((b, i2) => bytes[i2] === b);
}
var DOC_RESERVE_MIN = 8 << 20;
var DOC_RESERVE_PER_BYTE = 16;
var DOC_RESERVE_MAX = 512 << 20;
var docReserveBytes = (len2, scale = 1) => Math.min(DOC_RESERVE_MAX, Math.ceil(scale * (DOC_RESERVE_MIN + DOC_RESERVE_PER_BYTE * len2)));
function bindDoc(w) {
  const { Buf, put } = bindRender(w);
  let grew = false;
  const reserve = (n) => {
    try {
      w.uo_free_bytes(w.uo_alloc_bytes(n), n);
    } catch {
    }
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
      if (status !== 0) throw new DocError(status, "doc convert", dec2.decode(data));
      return data;
    },
    /** whether the last conversion grew the module's memory during the call (the reserve was short) */
    lastGrew: () => grew,
    /** the bytes of the module's memory */
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => w.uo_doc_live_bytes ? Number(w.uo_doc_live_bytes()) : null
  };
}
var fetchBytes2 = async (src) => {
  const r = await src;
  if (r instanceof Uint8Array) return r;
  if (r instanceof ArrayBuffer || ArrayBuffer.isView(r)) return new Uint8Array(r.buffer ?? r, r.byteOffset ?? 0, r.byteLength);
  const res = typeof r === "string" || r instanceof URL ? await fetch(r) : r;
  if (!res.ok) throw new Error(`${res.url || "uo-doc.wasm"}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};
var compiled2 = /* @__PURE__ */ new Map();
var keyOf = (src) => typeof src === "string" || src instanceof URL ? String(src) : src;
var docStats = { conversions: 0, instances: 0 };
async function convertDoc(bytes, opts = {}) {
  const src = opts.wasm;
  if (src === void 0) throw new DocError(14, "doc convert");
  const key = keyOf(src);
  let m = compiled2.get(key);
  if (!m) {
    m = fetchBytes2(src).then((b) => WebAssembly.compile(b));
    compiled2.set(key, m);
    m.catch(() => {
      if (compiled2.get(key) === m) compiled2.delete(key);
    });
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
      scale = Math.max(scale * 4, 2 * conv.memoryBytes() / docReserveBytes(bytes.length));
    }
  }
}

// ../../../core/crates/uo-wasm/js/pdf-task.mjs
function abortReason(signal) {
  if (signal.reason !== void 0) return signal.reason;
  return typeof DOMException === "function" ? new DOMException("The operation was aborted.", "AbortError") : Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
}
function progressEvent(loaded2, total) {
  if (typeof ProgressEvent === "function") return new ProgressEvent("progress", { lengthComputable: true, loaded: loaded2, total });
  const e = new Event("progress");
  Object.defineProperties(e, { lengthComputable: { value: true }, loaded: { value: loaded2 }, total: { value: total } });
  return e;
}
function createMonitor(monitor) {
  if (!monitor) return () => {
  };
  const target = new EventTarget();
  monitor(target);
  let last = -1;
  let lastTotal = -1;
  return (loaded2, total) => {
    if (total === lastTotal && loaded2 <= last) return;
    last = loaded2;
    lastTotal = total;
    target.dispatchEvent(progressEvent(loaded2, total));
  };
}
var now = () => typeof performance === "object" ? performance.now() : Date.now();
var yieldToHost = () => new Promise((r) => setTimeout(r, 0));
var SLICE_MS = 12;
function joined(out) {
  if (out instanceof Uint8Array) return out;
  if (out.chunks.length === 1 && out.chunks[0].length === out.length) return out.chunks[0];
  const bytes = new Uint8Array(out.length);
  let at = 0;
  for (const c of out.chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  return bytes;
}
function workerOf(src) {
  if (src === false || src == null) return null;
  if (typeof src === "function") {
    try {
      return src();
    } catch {
      return null;
    }
  }
  if (typeof Worker !== "function") return null;
  try {
    return new Worker(src, { type: "module", name: "universal-office-pdf" });
  } catch {
    return null;
  }
}
function workerError(m) {
  const e = new Error(m.message ?? "the PDF worker failed");
  if (m.name && m.name !== "Error") e.name = m.name;
  if (m.code !== void 0) e.code = m.code;
  if (m.stage !== void 0) e.stage = m.stage;
  return e;
}
function runPdf(o, prepare, worker) {
  const signal = o?.signal ?? null;
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  let report;
  try {
    report = o?.report ?? createMonitor(o?.monitor);
  } catch (e) {
    return Promise.reject(e);
  }
  return new Promise((resolve, reject) => {
    let ended = false;
    let w = null;
    let plan = null;
    const end = () => {
      ended = true;
      signal?.removeEventListener("abort", onAbort);
      if (w) {
        w.onmessage = null;
        w.onerror = null;
        w.terminate();
        w = null;
      }
      const p = plan;
      plan = null;
      try {
        p?.release?.();
      } catch {
      }
    };
    const fail = (e) => {
      if (!ended) {
        end();
        reject(e);
      }
    };
    const done2 = (bytes) => {
      if (!ended) {
        end();
        resolve(bytes);
      }
    };
    function onAbort() {
      fail(abortReason(signal));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    const onThread = async () => {
      const job = plan.main();
      try {
        report(0, job.pages);
        let slice = now();
        while (job.done < job.pages) {
          if (ended) return;
          report(job.step(), job.pages);
          if (now() - slice > SLICE_MS) {
            await yieldToHost();
            slice = now();
          }
        }
        if (ended) return;
        await yieldToHost();
        if (ended) return;
        done2(joined(job.finish()));
      } finally {
        job.free();
      }
    };
    const inWorker = (req) => {
      const ww = workerOf(worker);
      if (!ww) return false;
      w = ww;
      let heard = false;
      const drop = () => {
        w = null;
        ww.onmessage = null;
        ww.onerror = null;
        ww.terminate();
      };
      ww.onmessage = (ev) => {
        if (ended || w !== ww) return;
        heard = true;
        const m = ev.data;
        if (m.t === "pages") report(0, m.total);
        else if (m.t === "page") report(m.done, m.total);
        else if (m.t === "done") done2(joined({ chunks: m.chunks, length: m.length }));
        else if (m.t === "error") fail(workerError(m));
      };
      ww.onerror = (ev) => {
        ev?.preventDefault?.();
        if (ended || w !== ww) return;
        drop();
        if (!heard) onThread().catch(fail);
        else fail(new Error(`the PDF worker failed: ${ev?.message ?? "error"}`));
      };
      try {
        ww.postMessage(req);
      } catch {
        drop();
        return false;
      }
      return true;
    };
    void (async () => {
      try {
        const p = await prepare();
        if (ended) {
          try {
            p.release?.();
          } catch {
          }
          return;
        }
        plan = p;
        if (p.request && inWorker(p.request)) return;
        await onThread();
      } catch (e) {
        fail(e);
      }
    })();
  });
}

// ../../../core/crates/uo-wasm/js/viewer.ts
var Instance = class {
  dead = false;
  /** the live per-document handles (documents, layouts, element-lifetime environments): 0 after everything was freed */
  handles = 0;
  /** the live page-lifetime environments (`newEnv({ page: true })`): fonts and hyphenation shared by every viewer of the page */
  pageEnvs = 0;
  /** gate W3: holders that keep the instance alive with no handle (an editor: its session is not counted in `handles`) */
  pins = 0;
  exports;
  constructor(exports) {
    this.exports = exports;
  }
};
var STOPPED = "uo-wasm: the engine instance stopped after a trap; open the document again";
function kill(inst) {
  inst.dead = true;
  inst.handles = 0;
  inst.pageEnvs = 0;
  if (current === inst) {
    current = null;
    loading = null;
    loaded = false;
  }
}
function call(inst, f) {
  if (inst.dead) throw new Error(STOPPED);
  try {
    return f();
  } catch (e) {
    if (e instanceof WebAssembly.RuntimeError) kill(inst);
    throw e;
  }
}
var ViewerEnv = class {
  inner;
  #inst;
  #page;
  #freed = false;
  #ops = /* @__PURE__ */ new Map();
  constructor(inst, inner, page = false) {
    this.inner = inner;
    this.#inst = inst;
    this.#page = page;
    if (page) inst.pageEnvs++;
    else inst.handles++;
  }
  #record(key, op) {
    this.#ops.delete(key);
    this.#ops.set(key, op);
  }
  pushAsset(family, variant, bytes, advancesJson) {
    call(this.#inst, () => this.inner.pushAsset(family, variant, bytes, advancesJson));
    this.#record(`	a	${family.toLowerCase()}	${variant}`, { t: "asset", family, variant, bytes, advances: advancesJson });
  }
  pushFamily(family, o) {
    call(this.#inst, () => this.inner.pushFamily(family, o));
    this.#record(`	f	${family.toLowerCase()}`, { t: "family", family, source: o?.source, embeddable: o?.embeddable, faces: o?.faces });
  }
  takeMissing() {
    return call(this.#inst, () => this.inner.takeMissing());
  }
  registerHyphenation(patternText) {
    call(this.#inst, () => this.inner.registerHyphenation(patternText));
    this.#record(patternText, { t: "hyph", text: patternText });
  }
  clearFonts() {
    call(this.#inst, () => this.inner.clearFonts());
    for (const [k, op] of this.#ops) if (op.t !== "hyph") this.#ops.delete(k);
  }
  /** gate W5: the pushes of this environment, in order (`EnvOp`) */
  ops() {
    return [...this.#ops.values()];
  }
  /** freed, or its instance stopped after a trap (the caller makes a new environment on the fresh module) */
  get freed() {
    return this.#freed || this.#inst.dead;
  }
  free() {
    if (this.#freed) return;
    this.#freed = true;
    if (this.#inst.dead) return;
    if (this.#page) this.#inst.pageEnvs--;
    else this.#inst.handles--;
    call(this.#inst, () => this.inner.free());
  }
};
var ViewerDocument = class {
  inner;
  #inst;
  #freed = false;
  constructor(inst, inner) {
    this.inner = inner;
    this.#inst = inst;
    inst.handles++;
  }
  hyphenationPatterns(env, langs) {
    return call(this.#inst, () => this.inner.hyphenationPatterns(env.inner, langs));
  }
  /** Lays the document out and decodes every page. Throws a `WriteError` (code 10 when `opts.cancelCheck` stopped it). */
  layout(env, opts) {
    return new DecodedLayout(this.#inst, call(this.#inst, () => this.inner.layout(env.inner, opts)));
  }
  /** wave B (W2): the viewer's `getLinks()` (`documentLinks(full.blocks)` of the TS) */
  links() {
    return call(this.#inst, () => this.inner.links());
  }
  /** wave B (W2): the viewer's `getCustomInlines(type?)` (`documentCustomInlines(full.blocks, type)` of the TS) */
  customInlines(type) {
    return call(this.#inst, () => this.inner.customInlines(type));
  }
  /** wave B (W2): the body block bookmark `name` starts in (`full.bookmarks.get(name)` of the TS), or null */
  bookmarkBlock(name) {
    return call(this.#inst, () => this.inner.bookmarkBlock(name));
  }
  /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
  replacedTextParts() {
    return call(this.#inst, () => this.inner.replacedTextParts());
  }
  get freed() {
    return this.#freed || this.#inst.dead;
  }
  free() {
    if (this.#freed) return;
    this.#freed = true;
    if (this.#inst.dead) return;
    this.#inst.handles--;
    call(this.#inst, () => this.inner.free());
  }
};
var LazyPage = class {
  index;
  widthTw;
  heightTw;
  background;
  #owner;
  constructor(owner, index, head) {
    this.#owner = owner;
    this.index = index;
    this.widthTw = head.w;
    this.heightTw = head.h;
    if (head.background !== void 0) this.background = head.background;
  }
  get items() {
    return this.#owner.decoded(this.index).items;
  }
  get lines() {
    return this.#owner.decoded(this.index).lines;
  }
  get paras() {
    return this.#owner.decoded(this.index).paras;
  }
};
var NO_PAGE = Object.freeze({
  items: Object.freeze([]),
  lines: Object.freeze([]),
  paras: Object.freeze([])
});
var layoutSerials = 0;
var layoutGone = new FinalizationRegistry((inst) => {
  if (!inst.dead) inst.handles--;
});
var DecodedLayout = class {
  /** the discriminant of the viewer's `LayoutResult | DecodedLayout` union */
  engine = "rust";
  pages = [];
  tables = newTables();
  inner;
  #inst;
  #paint = [];
  /** pages whose decode failed: never encoded again (the encoder's resource deltas already advanced) */
  #failed = /* @__PURE__ */ new Set();
  #lines = [];
  #wt = newTables2();
  #rasters = null;
  #warned = false;
  #faceKeys = /* @__PURE__ */ new Map();
  /** the bytes `faceKey` fetched, until `faceBytes` hands them over once (one copy out of the wasm memory, not two) */
  #faceHeld = /* @__PURE__ */ new Map();
  #navigation = null;
  #freed = false;
  /** wave 6 (L, D-L4): this layout's serial and the one of the layout it was adopted after (`inner.shared` is against it) */
  #serial = ++layoutSerials;
  #prevSerial;
  constructor(inst, inner, prev) {
    this.inner = inner;
    this.#inst = inst;
    this.#prevSerial = prev ? prev.#serial : -1;
    inst.handles++;
    layoutGone.register(this, inst, this);
    try {
      this.#rasters = call(inst, () => inner.rasters());
      call(inst, () => inner.pageHeads()).forEach((h, i2) => this.pages.push(new LazyPage(this, i2, h)));
    } catch (e) {
      this.free();
      throw e;
    }
    const shared = inner.shared?.faces;
    if (prev && shared) {
      for (const [i2, k] of prev.#faceKeys) if (shared[i2]) this.#faceKeys.set(i2, k);
    }
  }
  /** freed, its instance dead, or STALE (wave 6, L: an editor shell layout whose pages went back to the engine) */
  get freed() {
    return this.#freed || this.#inst.dead || this.inner.stale === true;
  }
  /** wave 6 (L): whether image `i`'s bytes are those of the previous layout's image `i` (`inner.shared`) */
  sharedImage(i2) {
    return this.inner.shared?.images[i2] === true;
  }
  /** wave 7 (A2): the painter's picture caches of the images this layout shares with `prev` are `prev`'s (as the TS keeps them on the image) */
  inheritPaint(prev) {
    defaultCaches.inherit(prev, this, (i2) => this.sharedImage(i2));
  }
  /**
   * Page `i` decoded (once): its render message and Write section, encoded and decoded together so the tables see the
   * messages in encoder order (the encoder serves the pages in any order; the resource deltas go up to the highest id).
   * A failure is logged once per layout and the page is empty (an error at paint time, not at layout time).
   */
  decoded(i2) {
    const p = this.#decode(i2);
    if (!p) return NO_PAGE;
    const sec = this.#lines[i2];
    return { items: p.page.items, lines: sec.lines, paras: sec.paras };
  }
  #decode(i2) {
    const had = this.#paint[i2];
    if (had || this.freed || i2 < 0 || i2 >= this.pages.length || this.#failed.has(i2)) return had;
    try {
      const page = decodePage(call(this.#inst, () => this.inner.encodePage(i2)), this.tables);
      const sec = decodeWritePage(page.app, this.#wt);
      page.app = new Uint8Array(0);
      this.#lines[i2] = { lines: sec.lines, paras: sec.paras };
      return this.#paint[i2] = { page, tables: this.tables, index: i2, rasters: this.#rasters, owner: this };
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw e;
      this.#failed.add(i2);
      if (!this.#warned) {
        this.#warned = true;
        console.error("uo-wasm: decoding page", i2, "failed", e);
      }
      return void 0;
    }
  }
  /**
   * wave 6 (L, D-L4): page `i` as decoded so far, kept for `bandSince` of the next layout (null when it was not decoded; never
   * decodes). `hf`: the page's header/footer item count.
   */
  bandSnap(i2, hf) {
    const p = this.#paint[i2];
    return p ? { page: p.page, tables: this.tables, hf, serial: this.#serial } : null;
  }
  /**
   * wave 6 (L, D-L4): the band (twips) of page `i` that paints differently from `prev` (a `bandSnap` of the layout this one
   * was adopted after): `'same'`, the band, or null (unknown: repaint the whole page). Decodes page `i`. `slackTw`: the
   * caller's margin around the band, in twips (no picture, shape or path may reach into it).
   */
  bandSince(i2, prev, hf, slackTw = 0) {
    const shared = this.inner.shared;
    if (prev.serial !== this.#prevSerial || !shared) return null;
    const p = this.#decode(i2);
    if (!p) return null;
    return changedBand(prev, { page: p.page, tables: this.tables, hf }, shared, slackTw);
  }
  /** the page background (colour and fill effect) in a context already in twips; a no-op after `free()` */
  paintBackground(ctx, i2, env, opts) {
    const p = this.#decode(i2);
    if (p) paintPageBackground(ctx, p, env, opts, defaultCaches);
  }
  /** the page items in a context already in twips; a no-op after `free()` */
  paintItems(ctx, i2, env, opts = {}) {
    const p = this.#decode(i2);
    if (p) paintItems(ctx, p, env, opts, defaultCaches);
  }
  /** the index of a face of the page's tables (the `face` of its glyph runs) */
  faceIndex(face) {
    return this.tables.faces.indexOf(face);
  }
  /** a content key of the font file of face `i` (FNV-1a of the bytes and their length), null when it has no file */
  faceKey(i2) {
    if (this.freed) return null;
    let k = this.#faceKeys.get(i2);
    if (k === void 0) {
      const b = call(this.#inst, () => this.inner.faceBytes(i2));
      k = b ? `${fnv(b)}-${b.length}` : null;
      if (b) this.#faceHeld.set(i2, b);
      this.#faceKeys.set(i2, k);
    }
    return k;
  }
  /** drops the bytes `faceKey` kept for face `i` (the caller already has a font entry for its key) */
  dropFaceBytes(i2) {
    this.#faceHeld.delete(i2);
  }
  faceBytes(i2) {
    if (this.freed) return null;
    const held = this.#faceHeld.get(i2);
    if (held) {
      this.#faceHeld.delete(i2);
      return held;
    }
    return call(this.#inst, () => this.inner.faceBytes(i2));
  }
  imageBytes(i2) {
    return this.freed ? null : call(this.#inst, () => this.inner.imageBytes(i2));
  }
  imageSvg(i2) {
    return this.freed ? null : call(this.#inst, () => this.inner.imageSvg(i2));
  }
  /** wave 7 (F2): image `i` decoded by the engine (the editor's fallback when the browser refuses the raster), or null */
  imageRgba(i2) {
    return this.freed ? null : call(this.#inst, () => this.inner.imageRgba(i2));
  }
  annotations() {
    return call(this.#inst, () => this.inner.annotations());
  }
  runBoxes(kind) {
    return call(this.#inst, () => this.inner.runBoxes(kind));
  }
  navigation() {
    return this.#navigation ??= call(this.#inst, () => this.inner.navigation());
  }
  blockLine(block) {
    return call(this.#inst, () => this.inner.blockLine(block));
  }
  /**
   * wave B (W2): the plugin inlines' boxes (twips) with their value (`{ type, data, fallbackText }`), the run's props and what the
   * TS `paintCustomInlines` reads of the page: the glyph run's face (`face`: the decoded `Face` of this layout's tables, null
   * without a glyph run over the box; reading it decodes the box's page), its size and its colour. Empty after `free()`.
   */
  inlineBoxes() {
    if (this.freed) return [];
    return call(this.#inst, () => this.inner.inlineBoxes()).map((b) => {
      if (b.face >= 0) this.#decode(b.page);
      return { ...b, faceIndex: b.face, face: b.face >= 0 ? this.tables.faces[b.face] ?? null : null };
    });
  }
  /** wave B (W2): the text of each link box's run, in `runBoxes('links')` order (the TS box's `run.text`, `udv-link-click`) */
  linkTexts() {
    return this.freed ? [] : call(this.#inst, () => this.inner.linkTexts());
  }
  /** wave B (W2): a plugin renderer's `measureText(text)` in face `faceIndex` (-1: none) at `sizePt`, twips (0 after `free()`) */
  measureText(faceIndex, sizePt, text) {
    return this.freed ? 0 : call(this.#inst, () => this.inner.measureText(faceIndex, sizePt, text));
  }
  /** the PDF of this layout (compressed, as the TS `renderPdf`), the chunks joined */
  pdf(o = {}) {
    const { chunks, length } = call(this.#inst, () => this.inner.pdf(o));
    const out = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }
  /** Gate W5: the PDF of `pdf()` page by page (js/pdf-task.mjs runs it); the layout must stay alive until it is finished or freed. */
  pdfJob(o = {}) {
    const inst = this.#inst;
    const job = call(inst, () => this.inner.pdfJob(o));
    const live4 = () => {
      if (this.freed) throw new Error("uo-wasm: the layout changed or was freed while its PDF was written");
    };
    return {
      get pages() {
        return job.pages;
      },
      get done() {
        return job.done;
      },
      step: () => {
        live4();
        return call(inst, () => job.step());
      },
      finish: () => {
        live4();
        return call(inst, () => job.finish());
      },
      free: () => {
        if (!inst.dead) job.free();
      }
    };
  }
  /** Frees the layout handle (idempotent); every paint call afterwards is a no-op. */
  free() {
    if (this.#freed) return;
    this.#freed = true;
    this.#paint = [];
    this.#lines = [];
    this.#failed.clear();
    this.#faceHeld.clear();
    layoutGone.unregister(this);
    if (this.#inst.dead) return;
    this.#inst.handles--;
    call(this.#inst, () => this.inner.free());
  }
};
var pdfWorkerSource = null;
var PDF_WORKER_FILE = "uo-pdf-worker.js";
function pdfWorker() {
  if (pdfWorkerSource !== null) return pdfWorkerSource;
  try {
    return new URL(PDF_WORKER_FILE, import.meta.url);
  } catch {
    return false;
  }
}
var loading = null;
var current = null;
var loaded = false;
function loadViewerModule(src = {}) {
  if (!loading) {
    const p = loadWrite(src).then(({ uo, engine, exports, module }) => {
      const inst = new Instance(exports);
      current = inst;
      loaded = true;
      return makeModule(inst, uo, engine, exports, module ?? null);
    });
    loading = p;
    p.catch(() => {
      if (loading === p) loading = null;
    });
  }
  return loading;
}
function makeModule(inst, uo, engine, exports, compiled3) {
  const memory = exports["memory"];
  const live4 = exports["uo_memory_live_bytes"];
  const pdf = (src, o) => runPdf(o, async () => {
    const docx = typeof src.docx === "function" ? await src.docx() : src.docx;
    const layout = { view: "print", ...src.layout, now: src.layout?.now ?? Date.now() };
    const owned = [];
    return {
      // the wasm2js engine has no module to hand over: its PDF stays on this thread
      request: compiled3 && !src.env.freed && src.worker !== false ? { module: compiled3, docx, ops: src.env.ops(), layout: { ...layout, cancelCheck: void 0 }, ...src.pdf ? { pdf: src.pdf } : {} } : null,
      main: () => {
        let dl = src.laidOut?.() ?? null;
        if (!dl || dl.freed) {
          const doc = new ViewerDocument(inst, call(inst, () => uo.open(docx)));
          owned.push(doc);
          dl = doc.layout(src.env, layout);
          owned.push(dl);
        }
        return dl.pdfJob(src.pdf);
      },
      release: () => {
        for (const h of owned.reverse()) h.free();
      }
    };
  }, pdfWorker());
  return {
    engine,
    get dead() {
      return inst.dead;
    },
    newEnv: (o) => {
      const page = o?.page === true;
      const inner = call(inst, () => uo.newEnv());
      return new ViewerEnv(inst, inner, page);
    },
    open: (docx) => new ViewerDocument(inst, call(inst, () => uo.open(docx))),
    patternText: hyphenationPatternText,
    stats: () => ({
      buffer: memory.buffer.byteLength,
      live: !inst.dead && typeof live4 === "function" ? Number(live4()) : null,
      handles: inst.handles,
      pageEnvs: inst.pageEnvs
    }),
    exports,
    binding: uo,
    adopt: (inner, prev) => new DecodedLayout(inst, inner, prev),
    kill: () => kill(inst),
    pin: () => {
      inst.pins++;
    },
    releaseIfIdle: () => {
      if (inst.dead || inst.handles !== 0 || inst.pins !== 0) return false;
      kill(inst);
      return true;
    },
    pdf
  };
}
function convertDoc2(bytes, src) {
  return convertDoc(bytes, { wasm: src });
}

// ../viewer/src/font-assets.ts
var ASSET_FILES = [
  ["Liberation Sans", "liberationsans-regular.ttf", "regular"],
  ["Liberation Sans", "liberationsans-bold.ttf", "bold"],
  ["Liberation Sans", "liberationsans-italic.ttf", "italic"],
  ["Liberation Sans", "liberationsans-bolditalic.ttf", "boldItalic"],
  ["Aptos", "aptos-regular.ttf", "regular"],
  ["Aptos", "aptos-bold.ttf", "bold"],
  ["Aptos", "aptos-italic.ttf", "italic"],
  ["Aptos", "aptos-bolditalic.ttf", "boldItalic"],
  ["Calibri", "calibri.ttf", "regular"],
  ["Calibri", "calibrib.ttf", "bold"],
  ["Calibri", "calibrii.ttf", "italic"],
  ["Calibri", "calibriz.ttf", "boldItalic"]
];
var ADVANCES_FAMILIES = /* @__PURE__ */ new Set(["Aptos", "Calibri"]);
function advancesFile(family, variant) {
  const prefix = family.toLowerCase().replace(/\s+/g, "");
  const suffix = variant === "regular" ? "" : variant === "boldItalic" ? "-bolditalic" : `-${variant}`;
  return `${prefix}${suffix}-advances.json`;
}

// ../viewer/src/image-decode.ts
var PX_PER_TWIP = 96 / 1440;
function decodeImage(img, done2) {
  const svg = img.svg;
  if (svg) {
    const url = URL.createObjectURL(new Blob([new Uint8Array(svg)], { type: "image/svg+xml" }));
    const el = new Image();
    el.onload = () => {
      try {
        const SS = 3;
        const wt = img.widthTwips, ht = img.heightTwips;
        const oc = document.createElement("canvas");
        oc.width = Math.min(4096, Math.max(1, Math.round((wt ?? el.width / PX_PER_TWIP) * PX_PER_TWIP * SS)));
        oc.height = Math.min(4096, Math.max(1, Math.round((ht ?? el.height / PX_PER_TWIP) * PX_PER_TWIP * SS)));
        oc.getContext("2d").drawImage(el, 0, 0, oc.width, oc.height);
        done2(oc);
      } catch {
        done2(null);
      }
      URL.revokeObjectURL(url);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      done2(null);
    };
    el.src = url;
    return;
  }
  const ext = img.ext === "jpg" ? "jpeg" : img.ext;
  void createImageBitmap(new Blob([new Uint8Array(img.data)], { type: `image/${ext}` })).then(done2, () => done2(null));
}

// ../viewer/src/rust-engine.ts
var WASM_FILE = "uo-write.wasm";
var DOC_WASM_FILE = "uo-doc.wasm";
async function docxOf(bytes, src) {
  return isCompoundFile(bytes) ? convertDoc2(bytes, src ?? new URL(DOC_WASM_FILE, import.meta.url)) : bytes;
}
var LANGS = ["pt-BR", "en", "es"];
var MAX_PASSES = 5;
var patternsWarned = false;
var VARIANTS2 = ["regular", "bold", "italic", "boldItalic"];
var assetFiles = /* @__PURE__ */ new Map();
function fetchAssets(base) {
  let p = assetFiles.get(base);
  if (!p) {
    p = Promise.all(ASSET_FILES.map(async ([family, file, variant]) => {
      const resp = await fetch(`${base}/${file}`).catch(() => null);
      if (!resp?.ok) return null;
      try {
        const bytes = new Uint8Array(await resp.arrayBuffer());
        if (!isFontFile(bytes)) return null;
        let advances;
        if (ADVANCES_FAMILIES.has(family)) try {
          const r = await fetch(`${base}/${advancesFile(family, variant)}`);
          if (r.ok) advances = await r.text();
        } catch {
        }
        return { family, variant, bytes, advances };
      } catch {
        return null;
      }
    })).then((all) => all.filter((x2) => x2 !== null));
    assetFiles.set(base, p);
  }
  return p;
}
var pageFonts = /* @__PURE__ */ new Map();
function pageFontsFor(mod2, base) {
  const key = String(base);
  let p = pageFonts.get(key);
  if (!p || p.env.freed) {
    p = { env: mod2.newEnv({ page: true }), pushed: /* @__PURE__ */ new Map(), pushedNames: /* @__PURE__ */ new Map(), patterns: /* @__PURE__ */ new Map(), assets: null };
    pageFonts.set(key, p);
  }
  return p;
}
var sourceOf = (s) => s === "local-access" ? "localAccess" : s;
var faceEntries = /* @__PURE__ */ new Map();
var faceSeq = 0;
var RustSession = class {
  constructor(host) {
    this.host = host;
  }
  host;
  mod = null;
  page = null;
  doc = null;
  /** gate W5: the .docx bytes of the open document (what the PDF worker opens); null for an adopted session */
  docx = null;
  layouts = /* @__PURE__ */ new Set();
  disposed = false;
  envs = /* @__PURE__ */ new WeakMap();
  texts = /* @__PURE__ */ new WeakMap();
  images = /* @__PURE__ */ new WeakMap();
  /** wave 6 (L): the decoded images a layout took over from the one it replaced (`inherit`), with the entry they were decoded for */
  inherited = /* @__PURE__ */ new WeakMap();
  notified = /* @__PURE__ */ new Set();
  /**
   * wave 7c (V, fix round 1): how many times a paint met an image still decoding (`imageOf` answered null for `loading`).
   * The editor's page caches compare it around a base paint: a base painted without one of its pictures is not reused —
   * the layout it was painted for may be replaced before the decode ends (its `done` repaints nothing then), and the
   * successor's band check would keep the picture-less canvas (measured: an inline picture inserted in a blank document
   * and dragged at once painted blank on every live frame; the TS decodes before it paints).
   */
  pendingImages = 0;
  get hasDocument() {
    return this.doc !== null;
  }
  /** o ambiente do motor da página (o mesmo de todos os elementos), null antes do 1º layout */
  get env() {
    return this.page?.env ?? null;
  }
  /** wave 7 (A2): the families the engine asked for and the resolver answered (pushed to the page's environment), as asked */
  pushedFamilies() {
    return [...this.page?.pushedNames.values() ?? []];
  }
  /** O ambiente da página para a base de fontes de agora (a base é o atributo `fonts`, que pode mudar). */
  ensurePage() {
    if (!this.mod || this.mod.dead) return null;
    return this.page = pageFontsFor(this.mod, this.host.fontsBase());
  }
  stats() {
    return this.mod?.stats() ?? null;
  }
  /** De onde vem o módulo: o configurado; só `js` = o build wasm2js; nada = o .wasm do pacote, ao lado deste código. */
  moduleSource() {
    const src = this.host.source();
    if (!src || src.wasm === void 0 && src.js === void 0) return { ...src, wasm: new URL(WASM_FILE, import.meta.url) };
    return src.wasm === void 0 && src.engine === void 0 ? { ...src, engine: "js" } : src;
  }
  /**
   * Abre o documento (.docx ou .doc: wave B, W1, pelo `uo-doc.wasm`). LANÇA em arquivo inválido ANTES de mudar qualquer estado.
   * `false`: a sessão acabou no meio.
   */
  async open(bytes) {
    const docx = await docxOf(bytes, this.host.docSource?.());
    if (this.disposed) return false;
    if (!this.mod || this.mod.dead) this.mod = await loadViewerModule(this.moduleSource());
    const mod2 = this.mod;
    const doc = mod2.open(docx);
    if (this.disposed) {
      doc.free();
      return false;
    }
    this.releaseLayouts();
    this.doc?.free();
    this.doc = doc;
    this.docx = docx;
    return true;
  }
  /**
   * Gate W5: the PDF of the print layout (`ViewerModule.pdf`: in a Web Worker, or on this thread page by page), cancellable,
   * with progress. `docx`: the bytes to write (default: the open document's); `laidOut`: the layout of the calling-thread path
   * when one exists. Rejects without a document.
   */
  pdf(o, src = {}) {
    const docx = src.docx ?? this.docx;
    const page = this.ensurePage();
    if (!this.mod || !page || !docx) {
      if (o?.signal?.aborted) return Promise.reject(o.signal.reason);
      return Promise.reject(new Error("document not loaded"));
    }
    const layout = { hyphenationLanguages: LANGS, view: "print", ...src.now !== void 0 ? { now: src.now } : {}, ...src.revisionView ? { revisionView: src.revisionView } : {} };
    return this.mod.pdf({ docx, env: page.env, layout, ...src.laidOut ? { laidOut: src.laidOut } : {}, ...src.worker === false ? { worker: false } : {} }, o);
  }
  /**
   * Adota um documento aberto fora daqui (a sessão do editor) no módulo `mod`: o mesmo fim de `open()` (layouts e documento
   * anteriores liberados).
   */
  adoptDocument(mod2, doc) {
    this.releaseLayouts();
    this.doc?.free();
    this.mod = mod2;
    this.doc = doc;
    this.docx = null;
  }
  /** wave B (W2): `getLinks()` from the engine (`documentLinks(full.blocks)` of the TS); [] without a document */
  links() {
    return this.doc?.links() ?? [];
  }
  /** wave B (W2): `getCustomInlines(type?)` from the engine (`documentCustomInlines(full.blocks, type)` of the TS) */
  customInlines(type) {
    return this.doc?.customInlines(type) ?? [];
  }
  /** wave B (W2): the body block a bookmark starts in (`full.bookmarks.get(name)` of the TS), or null */
  bookmarkBlock(name) {
    return this.doc?.bookmarkBlock(name) ?? null;
  }
  /** gate SEC2 round 2: the parts of the open document whose damaged text (invalid UTF-8) was read with U+FFFD */
  replacedTextParts() {
    try {
      return this.doc?.replacedTextParts?.() ?? [];
    } catch {
      return [];
    }
  }
  /** Libera um layout (idempotente). */
  release(dl) {
    this.layouts.delete(dl);
    dl.free();
  }
  releaseLayouts() {
    for (const dl of this.layouts) dl.free();
    this.layouts.clear();
  }
  /**
   * Libera layouts e documento (idempotente). Gate W3: when that was the last thing open in the page's module (no other viewer
   * holds a document, no editor pinned it), the module is released — the page environment with it — and its WebAssembly memory
   * is returned; the next open instantiates it again (`loadViewerModule`) and pushes the fonts again.
   */
  dispose() {
    this.disposed = true;
    this.releaseLayouts();
    this.doc?.free();
    this.doc = null;
    this.docx = null;
    this.page = null;
    if (this.mod?.releaseIfIdle()) pageFonts.clear();
    this.mod = null;
  }
  async prepare(page, doc) {
    const { env } = page;
    const base = this.host.fontsBase();
    this.host.resolver.suggestBaseUrl(base);
    if (!page.assets && base !== null) {
      const assets = fetchAssets(base).then((files) => {
        for (const f of files) {
          try {
            env.pushAsset(f.family, f.variant, f.bytes, f.advances);
          } catch {
          }
        }
      });
      page.assets = assets;
      assets.catch(() => {
        if (page.assets === assets) page.assets = null;
      });
    }
    if (page.assets) await page.assets;
    const gone = () => this.disposed || this.doc !== doc || env.freed;
    if (gone()) return;
    try {
      const mod2 = this.mod;
      for (const id of doc.hyphenationPatterns(env, LANGS)) {
        let reg = page.patterns.get(id);
        if (!reg) {
          const made = mod2.patternText(id).then((text) => {
            if (text && !env.freed) env.registerHyphenation(text);
          });
          reg = made;
          page.patterns.set(id, made);
          made.catch(() => {
            if (page.patterns.get(id) === made) page.patterns.delete(id);
          });
        }
        await reg;
        if (gone()) return;
      }
    } catch (e) {
      if (gone()) return;
      if (!patternsWarned) {
        patternsWarned = true;
        console.warn("uo-wasm: hyphenation patterns not registered", e);
      }
    }
  }
  /** Empurra a resposta do resolvedor para `family` se ela mudou; true se empurrou. */
  push(page, family) {
    const r = this.host.resolver.getWithFile(family);
    if (!r) return false;
    const faces = VARIANTS2.flatMap((variant) => {
      const bytes = r.faces[variant];
      return bytes ? [{ variant, bytes }] : [];
    });
    const key = [r.source, r.embeddable ? 1 : 0, ...faces.map((f) => `${f.variant}:${f.bytes.length}`)].join("|");
    const k = family.toLowerCase();
    if (page.pushed.get(k) === key) return false;
    try {
      page.env.pushFamily(family, { source: sourceOf(r.source), embeddable: r.embeddable, faces });
    } catch (e) {
      if (!(e instanceof WriteError)) throw e;
      page.pushed.set(k, key);
      console.warn(`uo-wasm: the engine refused the font "${family}" (${e.message}); using the substitute`);
      return false;
    }
    page.pushed.set(k, key);
    page.pushedNames.set(k, family);
    return true;
  }
  /** Empurra já o que o resolvedor responde de imediato; `later` é o que precisa de busca (arquivo, `loadFace`). */
  pushNow(page, missing) {
    let any = false;
    const later = [];
    for (const m of missing) {
      if (!this.push(page, m.family)) {
        later.push(m);
        continue;
      }
      any = true;
      const r = this.host.resolver.getWithFile(m.family);
      if (r && m.variants.some((v) => !r.faces[v])) later.push(m);
    }
    return { any, later };
  }
  /**
   * wave 7 (B, gate-O5): missing fonts taken from the environment outside `relayout` (the editor's synchronous relayout)
   * go to the next pass here instead of being lost (the engine reports each face once per environment).
   */
  carryMissing(list2) {
    for (const m of list2) {
      const hit = this.carried.find((c) => c.family === m.family);
      if (!hit) this.carried.push({ family: m.family, variants: [...m.variants] });
      else for (const v of m.variants) if (!hit.variants.includes(v)) hit.variants.push(v);
    }
  }
  carried = [];
  /** Busca o que `pushNow` deixou para depois e empurra; true se algo novo foi empurrado (refazer o layout). */
  async fetchLater(page, later) {
    let any = false;
    const resolver = this.host.resolver;
    try {
      const want = new Map(later.map((m) => [m.family, new Set(m.variants)]));
      const rs = await resolver.resolveWithFile(want.keys());
      await Promise.all(rs.flatMap((r) => [...want.get(r.family) ?? []].filter((v) => !r.faces[v]).map((v) => resolver.loadFace(r, v))));
    } catch {
      return false;
    }
    for (const m of later) if (this.push(page, m.family)) any = true;
    return any;
  }
  /**
   * Diagrama e repete enquanto o motor pede fontes que chegam. Cada passada entrega o layout a `onLayout(dl, pass)`, que
   * assume a posse (libera o anterior por `release`). Para quando `stale()` ou o documento muda; o layout em andamento é
   * cancelado pelo `cancelCheck` do motor (G4).
   */
  async relayout(stale, o, onLayout) {
    const { doc } = this;
    const page = this.ensurePage();
    if (!page || !doc) return;
    const { env } = page;
    await this.prepare(page, doc);
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      if (stale() || this.doc !== doc || this.disposed) return;
      for (const name of [...page.pushedNames.values()]) this.push(page, name);
      let dl;
      try {
        dl = doc.layout(env, {
          hyphenationLanguages: LANGS,
          view: o.view,
          ...o.view === "web" ? { webWidthTw: o.webWidthTw } : {},
          cancelCheck: () => stale() || this.doc !== doc || this.disposed
        });
      } catch (e) {
        if (e instanceof WriteError && e.code === 10) return;
        throw e;
      }
      const missing = env.takeMissing();
      if (this.carried.length) {
        this.carryMissing(missing);
        missing.splice(0, missing.length, ...this.carried);
        this.carried = [];
      }
      const { any, later } = this.pushNow(page, missing);
      if (any && !later.length && pass < MAX_PASSES - 1) {
        dl.free();
        continue;
      }
      this.layouts.add(dl);
      onLayout(dl, pass);
      if (!missing.length) return;
      const more = later.length ? await this.fetchLater(page, later) : false;
      if (!(any || more)) return;
    }
  }
  /** Uma passada só, sem o laço de fontes: o layout de impressão sob demanda (como o `printLayout` do motor TS). */
  layoutSync() {
    const { doc } = this;
    const page = this.ensurePage();
    if (!page || !doc) return null;
    const dl = doc.layout(page.env, { hyphenationLanguages: LANGS, view: "print" });
    this.layouts.add(dl);
    return dl;
  }
  // ───────────────────────── pintura ─────────────────────────
  paintEnv(dl) {
    let e = this.envs.get(dl);
    if (!e) {
      e = { fontOf: (face) => this.fontOf(dl, face), image: (id) => this.imageOf(dl, id), color: (hex) => `#${hex}` };
      this.envs.set(dl, e);
    }
    return e;
  }
  fontOf(dl, face) {
    const i2 = face.hasBytes ? dl.faceIndex(face) : -1;
    const key = i2 >= 0 ? dl.faceKey(i2) : null;
    if (key === null) {
      return { family: `"${face.family.replace(/["\\]/g, "")}", "Liberation Sans", sans-serif`, weight: face.bold && !face.synthBold ? 700 : 400, italic: !!face.italic && !face.synthItalic };
    }
    let entry = faceEntries.get(key);
    if (entry) dl.dropFaceBytes(i2);
    else {
      const name = `udv-rface-${++faceSeq}`;
      entry = { name, ready: false, loaded: Promise.resolve() };
      faceEntries.set(key, entry);
      const bytes = dl.faceBytes(i2);
      try {
        if (!bytes) throw new Error("no bytes");
        const exact = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
        const ff = new FontFace(name, exact ? bytes.buffer : bytes.slice().buffer);
        document.fonts.add(ff);
        const e = entry;
        entry.loaded = ff.load().then(() => {
          e.ready = true;
        }, () => {
        });
      } catch {
      }
    }
    if (!entry.ready && !this.notified.has(key)) {
      this.notified.add(key);
      void entry.loaded.then(() => {
        if (!this.disposed) this.host.repaint();
      });
    }
    return { family: `"${entry.name}", "Liberation Sans", sans-serif`, weight: 400, italic: false };
  }
  /**
   * Wave 6 (L, the editor's relayouts): `dl` replaces `prev`; the images `prev` decoded whose bytes the engine says `dl` shares
   * (the same bytes at the same index) are kept for `dl` — no decode again on every keystroke. `imageOf` uses one only when
   * `dl`'s entry asks for the same decode (format, SVG, size).
   */
  inherit(dl, prev) {
    dl.inheritPaint(prev);
    const pm = this.images.get(prev);
    const kept = /* @__PURE__ */ new Map();
    if (pm) {
      for (const [id, c] of pm) if (c && c !== "loading" && dl.sharedImage(id)) kept.set(id, { image: c, entry: prev.tables.images[id] });
    }
    const pi = this.inherited.get(prev);
    if (pi) {
      for (const [id, v] of pi) if (!kept.has(id) && dl.sharedImage(id)) kept.set(id, v);
    }
    if (kept.size) this.inherited.set(dl, kept);
  }
  /**
   * The decode state of image `id` of `dl` (wave 7, A1: the editor's print waits for the `loading` ones and not for the
   * `failed`, as the TS resolves an undecodable picture to its placeholder at once): `idle` before the first `imageOf`.
   */
  imageState(dl, id) {
    const c = this.images.get(dl)?.get(id);
    return c === void 0 ? "idle" : c === "loading" ? "loading" : c === null ? "failed" : "ready";
  }
  imageOf(dl, id) {
    let m = this.images.get(dl);
    if (!m) this.images.set(dl, m = /* @__PURE__ */ new Map());
    const c = m.get(id);
    if (c === "loading") {
      this.pendingImages++;
      return null;
    }
    if (c === null) return null;
    if (c) return c;
    const h = this.inherited.get(dl)?.get(id);
    const e = dl.tables.images[id];
    if (h && h.entry && e && h.entry.ext === e.ext && h.entry.hasSvg === e.hasSvg && h.entry.widthTwips === e.widthTwips && h.entry.heightTwips === e.heightTwips) {
      m.set(id, h.image);
      return h.image;
    }
    m.set(id, "loading");
    const done2 = (b) => {
      m.set(id, b);
      if (b && !this.disposed) this.host.repaint();
    };
    const entry = dl.tables.images[id];
    if (!entry) {
      done2(null);
      return null;
    }
    const svg = entry.hasSvg ? dl.imageSvg(id) : null;
    const data = svg ? new Uint8Array(0) : dl.imageBytes(id);
    if (!svg && !data) {
      done2(null);
      return null;
    }
    const fallback = !svg && this.host.rasterFallback ? (b) => {
      if (b) {
        done2(b);
        return;
      }
      try {
        const r = dl.freed || this.disposed ? null : dl.imageRgba(id);
        if (!r) {
          done2(null);
          return;
        }
        void createImageBitmap(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height)).then(done2, () => done2(null));
      } catch {
        done2(null);
      }
    } : done2;
    decodeImage({ data: data ?? new Uint8Array(0), ext: entry.ext, svg: svg ?? void 0, widthTwips: entry.widthTwips, heightTwips: entry.heightTwips }, fallback);
    if (m.get(id) === "loading") this.pendingImages++;
    return null;
  }
  // ───────────────────────── inlines de plugin (wave B, W2) ─────────────────────────
  /**
   * The plugin inlines' boxes of `dl`, per page (the TS `runBoxes(full, layout, (r) => r.custom)` grouped by page): the value
   * (`{ type, data, fallbackText }`) and what a renderer reads of the page, from the engine (SW-7 closed).
   */
  inlineBoxes(dl) {
    const out = dl.pages.map(() => []);
    for (const b of dl.inlineBoxes()) {
      const value = { type: b.value.type, data: b.value.data, fallbackText: b.value.fallbackText };
      out[b.page]?.push({ page: b.page, x: b.x, y: b.y, w: b.w, h: b.h, baseline: b.baseline, value, inline: b });
    }
    return out;
  }
  /**
   * Paints the plugin inlines of a page over what the engine drew: the TS `paintCustomInlines` (docx-layout inline-renderer.ts)
   * step for step on the engine's data — the fallback text's box cleared, the renderer's `draw` called with the glyph run's face
   * (the engine's `FontFace`), size and colour, and `measureText` answered by the engine (`advanceWidth` of the same font file).
   * `ctx` comes in twips (as `paintItems`); the renderer gets device px and the px/twip scale.
   */
  paintInlines(ctx, dl, boxes, renderers, opts = {}) {
    const env = this.paintEnv(dl);
    const m = ctx.getTransform();
    const scale = m.a;
    for (const box of boxes) {
      const renderer = renderers.get(box.value.type);
      if (!renderer?.draw) continue;
      const b = box.inline;
      const sizePt = b.sizePt;
      const measureText = (text) => dl.measureText(b.faceIndex, sizePt, text);
      const css = b.face ? env.fontOf(b.face) : { family: "sans-serif", weight: 400, italic: false };
      const ink = env.color(b.color);
      const fallbackText = renderer.toText?.(box.value.data) ?? box.value.fallbackText;
      ctx.save();
      ctx.fillStyle = opts.paper ?? (opts.dark ? "#1e1e1e" : "#ffffff");
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.setTransform(1, 0, 0, 1, m.e, m.f);
      ctx.font = `${css.italic ? "italic " : ""}${css.weight} ${sizePt * 20 * scale}px ${css.family}`;
      ctx.fillStyle = ink;
      try {
        renderer.draw({
          data: box.value.data,
          fallbackText,
          props: b.props,
          sizePt,
          measureText,
          ctx,
          xTwips: box.x,
          yTwips: box.y,
          baselineTwips: box.baseline,
          widthTwips: box.w,
          heightTwips: box.h,
          scale,
          dark: !!opts.dark,
          color: ink
        });
      } catch {
      }
      ctx.restore();
    }
  }
  // ───────────────────────── texto ─────────────────────────
  /** As linhas da página `i` e o resolvedor de parágrafo por `ref` para `fillTextLayer`. */
  textOf(dl, i2) {
    const page = dl.pages[i2];
    let m = this.texts.get(dl);
    if (!m) this.texts.set(dl, m = /* @__PURE__ */ new Map());
    let t = m.get(i2);
    if (!t) {
      const objs = [];
      const byRef = /* @__PURE__ */ new Map();
      for (const l of page.lines) {
        if (l.para === void 0 || byRef.has(l.ref)) continue;
        const src = page.paras[l.para];
        if (!src) continue;
        const o = objs[l.para] ??= { runs: [{ text: src.text }], level: src.level };
        byRef.set(l.ref, o);
      }
      t = { para: (ref) => byRef.get(ref) ?? null };
      m.set(i2, t);
    }
    return { lines: page.lines, para: t.para };
  }
};

// src/rust-objects-jobs.ts
var jobKinds = /* @__PURE__ */ new Map();
var active = /* @__PURE__ */ new WeakSet();
function jobsBusy(api) {
  return active.has(api);
}
var mimeOf = (ext) => `image/${ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext}`;
async function decode(job, pixels) {
  try {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(job.bytes ?? new Uint8Array())], { type: mimeOf((job.ext ?? "").toLowerCase()) }));
    try {
      if (!pixels) return { t: "image", width: bmp.width, height: bmp.height };
      const c = new OffscreenCanvas(Math.max(1, bmp.width), Math.max(1, bmp.height));
      const x2 = c.getContext("2d");
      x2.drawImage(bmp, 0, 0);
      const id = x2.getImageData(0, 0, c.width, c.height);
      return { t: "image", width: id.width, height: id.height, rgba: new Uint8Array(id.data.buffer, id.data.byteOffset, id.data.byteLength) };
    } finally {
      bmp.close();
    }
  } catch {
    return { t: "failed" };
  }
}
async function encode(job) {
  try {
    const w = job.width ?? 0, h = job.height ?? 0;
    const rgba = job.rgba ?? new Uint8Array();
    if (w < 1 || h < 1 || rgba.length !== w * h * 4) return { t: "failed" };
    const c = new OffscreenCanvas(w, h);
    c.getContext("2d").putImageData(new ImageData(Uint8ClampedArray.from(rgba), w, h), 0, 0);
    const mime = job.mime || "image/png";
    const blob = await c.convertToBlob(job.quality !== void 0 && mime === "image/jpeg" ? { type: mime, quality: job.quality } : { type: mime });
    return { t: "bytes", v: new Uint8Array(await blob.arrayBuffer()) };
  } catch {
    return { t: "failed" };
  }
}
async function runJobs(api, first, what, pixels) {
  let o = first;
  const s0 = api.session;
  if (!s0) return null;
  active.add(api);
  try {
    while (o && o.t === "jobs") {
      const jobs = o.jobs;
      let next = null;
      for (const job of jobs) {
        const r = job.t === "decodeImage" ? await decode(job, pixels) : job.t === "encodeImage" ? await encode(job) : jobKinds.has(job.t) ? await jobKinds.get(job.t)(job, api).catch(() => ({ t: "failed" })) : { t: "failed" };
        if (api.session !== s0) return null;
        next = s0.complete(job.id, r);
      }
      o = next;
    }
  } catch (err2) {
    if (api.session === s0) {
      try {
        api.apply(s0.cancelPending(), what);
      } catch {
      }
    }
    api.warnOnce(`jobs:${what}`, `[universal-write] engine="rust": the two-phase command "${what}" failed and was cancelled`, err2);
    return null;
  } finally {
    active.delete(api);
  }
  if (o && api.session === s0) api.apply(o, what);
  return o;
}

// src/rust-objects-core.ts
var PX_PER_TWIP2 = 96 / 1440;
var states = /* @__PURE__ */ new WeakMap();
function stateOf(ed) {
  let s = states.get(ed);
  if (!s) {
    const api = typeof ed.frontApi === "function" ? ed.frontApi() : null;
    s = { ed, api, ob: null, sb: null, cache: null, mode: null, crop: null, drag: null, liveCrop: null, zoomBeforeRead: null, readFirst: 0, bitmaps: /* @__PURE__ */ new Map() };
    states.set(ed, s);
  }
  return s;
}
var omit = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0));
var locked = (o) => !o.api?.session || o.api.locked();
function binding(o) {
  if (o.ob) return o.ob;
  const mod2 = o.api?.module;
  if (!mod2) return null;
  try {
    o.ob = bindObjects(mod2.exports, mod2.binding);
  } catch {
    o.ob = null;
  }
  return o.ob;
}
function stories(o) {
  if (o.sb) return o.sb;
  const mod2 = o.api?.module;
  if (!mod2) return null;
  try {
    o.sb = bindStories(mod2.exports, mod2.binding);
  } catch {
    o.sb = null;
  }
  return o.sb;
}
function storyCtx(o) {
  const s = o.api?.session, sb = stories(o);
  if (!s || !sb) return null;
  try {
    return sb.storyContext(s);
  } catch {
    return null;
  }
}
function outerCtx(c) {
  return c.kind === "textbox" ? outerCtx(c.outer) : c;
}
function hfPageNow(o) {
  const c = storyCtx(o);
  const x2 = c ? outerCtx(c.ctx) : null;
  return x2?.kind === "hf" ? x2.page : -1;
}
function hfSectionNow(o) {
  const pg = hfPageNow(o);
  const s = o.api?.session, dl = o.api?.dl, sb = stories(o);
  if (pg < 0 || !s || !dl || !sb) return -1;
  try {
    return sb.hfPage(s, dl.inner, pg)?.section ?? -1;
  } catch {
    return -1;
  }
}
function objects(o) {
  const api = o.api;
  const dl = api?.dl, s = api?.session;
  const ob = binding(o);
  if (!dl || !s || !ob) return null;
  const gen = api.gen;
  if (o.cache && o.cache.dl === dl && o.cache.gen === gen) return o.cache.v;
  let v;
  try {
    v = ob.objects(s, dl.inner, hfPageNow(o));
  } catch {
    return null;
  }
  o.cache = { dl, gen, v };
  return v;
}
function objectsInBox(o) {
  const dl = o.api?.dl, s = o.api?.session;
  const ob = binding(o);
  if (!dl || !s || !ob) return null;
  try {
    return ob.objects(s, dl.inner, hfPageNow(o), true);
  } catch {
    return null;
  }
}
function textboxHit(o, page, x2, y, tol) {
  const s = o.api?.session, dl = o.api?.dl, sb = stories(o);
  if (!s || !dl || !sb) return null;
  try {
    return sb.textboxAt(s, dl.inner, page, x2, y, tol);
  } catch {
    return null;
  }
}
function floatHandle(f) {
  return { kind: f.kind, id: f.id, page: f.page, rect: { x: f.x, y: f.y, w: f.w, h: f.h }, rot: f.rot, inline: false, index: f.i, frame: f.frame, editable: f.editable, ...f.image !== null ? { image: f.image } : {}, ...f.key !== null ? { key: f.key } : {} };
}
function inlineHandle(p) {
  return { kind: "image", id: p.id, page: p.page, rect: { x: p.x, y: p.y, w: p.w, h: p.h }, rot: p.rot, inline: true, at: { para: p.para, run: p.run }, frame: null, editable: true, image: p.image };
}
function selectedHandle(o) {
  const v = objects(o);
  const id = v?.sel[0];
  if (!v || id === void 0) return null;
  const f = v.floats.find((x2) => x2.id === id);
  if (f) return floatHandle(f);
  const p = v.inline.find((x2) => x2.id === id);
  return p ? inlineHandle(p) : null;
}
function selectedHandles(o) {
  const v = objects(o);
  if (!v) return [];
  const out = [];
  for (const id of v.sel) {
    const f = v.floats.find((x2) => x2.id === id);
    if (f) out.push(floatHandle(f));
    else {
      const p = v.inline.find((x2) => x2.id === id);
      if (p) out.push(inlineHandle(p));
    }
  }
  return out;
}
function sectionInfo(o) {
  const s = o.api?.session;
  const ob = binding(o);
  if (!s || !ob) return null;
  try {
    return ob.sectionInfo(s, hfSectionNow(o));
  } catch {
    return null;
  }
}
function send(o, cmd2, what, pixels = true) {
  const s = o.api?.session;
  if (!s) return false;
  const out = s.command(cmd2);
  if (out?.t === "jobs") return runJobs(o.api, out, what, pixels);
  return o.api.apply(out, what);
}
function cmd(o, c, what) {
  const r = send(o, c, what);
  return typeof r === "boolean" ? r : true;
}
function wireColor(c) {
  return { kind: c.kind, val: c.val, ...c.lastClr !== void 0 ? { lastClr: c.lastClr } : {}, ...c.mods ? { mods: c.mods.map(([f0, f1]) => ({ f0, f1 })) } : {} };
}
function nullable(x2, f) {
  if (x2 === void 0) return void 0;
  return x2 === null ? { t: "null" } : { t: "val", ...f(x2) };
}
var omitUndef = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0));
function wireLine(l) {
  const { fill, ...rest } = l;
  return omitUndef({ ...rest, fill: nullable(fill, wireColor) });
}
function withColor(x2) {
  const { color, ...rest } = x2;
  return { ...rest, color: wireColor(color) };
}
function wire3d(t) {
  const { extrusionClr, contourClr, ...rest } = t;
  return omitUndef({ ...rest, extrusionClr: extrusionClr ? wireColor(extrusionClr) : void 0, contourClr: contourClr ? wireColor(contourClr) : void 0 });
}
function wireFormat(o) {
  return omitUndef({
    line: nullable(o["line"], wireLine),
    shadow: nullable(o["shadow"], withColor),
    reflection: nullable(o["reflection"], (x2) => x2),
    glow: nullable(o["glow"], withColor),
    softEdge: o["softEdge"] === void 0 ? void 0 : o["softEdge"] === null ? { t: "null" } : { t: "val", v: o["softEdge"] },
    threeD: nullable(o["threeD"], wire3d)
  });
}
function wireShapeFill(f) {
  const { kind, ...r } = f;
  switch (kind) {
    case "solid":
      return { t: "solid", ...wireColor(r["color"]) };
    case "gradient": {
      const lin = r["lin"];
      const path = r["path"];
      return omitUndef({
        t: "gradient",
        stops: r["stops"].map((s) => ({ pos: s.pos, color: wireColor(s.color) })),
        lin: lin ? omitUndef({ f0: lin.ang, f1: lin.scaled || void 0 }) : void 0,
        path: path ? omitUndef({ f0: path.path, f1: path.fillToRect }) : void 0,
        rotWithShape: r["rotWithShape"],
        flip: r["flip"],
        tileRect: r["tileRect"]
      });
    }
    case "pattern":
      return { t: "pattern", prst: r["prst"], fg: wireColor(r["fg"]), bg: wireColor(r["bg"]) };
    case "picture":
      return omitUndef({ t: "picture", embed: r["embed"], tile: r["tile"], alpha: r["alpha"] });
    case "raw":
      return { t: "raw", v: r["xml"] };
    default:
      return { t: String(kind) };
  }
}
function fromWire(v, key = "") {
  if (Array.isArray(v)) {
    if (key === "adj") return Object.fromEntries(v.map((p) => [p.f0, p.f1]));
    return v.map((x2) => fromWire(x2));
  }
  if (!v || typeof v !== "object" || v instanceof Uint8Array) return v;
  const o = v;
  if (o["t"] === "null" && Object.keys(o).length === 1) return null;
  if (o["t"] === "val") {
    const { t: _t, ...rest } = o;
    void _t;
    return "v" in rest && Object.keys(rest).length === 1 ? rest["v"] : fromWire(rest);
  }
  const keys = Object.keys(o);
  if (keys.length > 0 && keys.every((k) => k === "f0" || k === "f1")) return [fromWire(o["f0"]), fromWire(o["f1"])];
  const out = {};
  for (const k of keys) out[k] = fromWire(o[k], k);
  return out;
}
function pageLang(l) {
  return l === "pt" || l === "es" ? l : "en";
}

// src/rust-completion-core.ts
var PX_PER_TWIP3 = 96 / 1440;
var states2 = /* @__PURE__ */ new WeakMap();
function cstate(ed) {
  let s = states2.get(ed);
  if (!s) {
    const api = typeof ed.frontApi === "function" ? ed.frontApi() : null;
    s = { ed, api, o: stateOf(ed), cb: null, sb: null, tableHover: null, tableDrag: null, wrap: null, wrapLive: null, picking: false, lasso: null, multiDrag: null, pushedPath: null };
    states2.set(ed, s);
  }
  return s;
}
function cb(c) {
  if (c.cb) return c.cb;
  const mod2 = c.api?.module;
  if (!mod2) return null;
  try {
    c.cb = bindCompletion(mod2.exports, mod2.binding);
  } catch {
    c.cb = null;
  }
  return c.cb;
}
var session = (c) => c.api?.session ?? null;
var locked2 = (c) => !c.api?.session || c.api.locked();
function command(c, cmd2, what) {
  if (!c.api?.session) return false;
  return c.api.command(cmd2, what);
}
function edit(c, e, what) {
  const s = c.api?.session, b = cb(c);
  if (!s || !b) return false;
  let o = null;
  try {
    o = b.edit(s, e);
  } catch (err2) {
    c.api.warnOnce(`edit:${what}`, `[universal-write] engine="rust": ${what} failed`, err2);
    return false;
  }
  const t = e.t;
  if (t === "liveBegin" || t === "liveCancel") return applyBare(c, o, what);
  return t === "filledTable" || t === "drawNew" ? c.api.apply(o, what) : applyNoScroll(c, o, what);
}
function applyBare(c, o, what) {
  const ed = c.ed;
  const el = c.ed?.el;
  if (!ed || !el) return c.api.apply(o, what);
  const shadow = [[ed, "paint"], [ed, "positionProxy"], [ed, "scrollCaretIntoView"], [el, "onSelectionChange"], [el, "chromeSync"]];
  const kept = shadow.map(([obj, k]) => [Object.prototype.hasOwnProperty.call(obj, k), obj[k]]);
  for (const [obj, k] of shadow) obj[k] = k === "onSelectionChange" || k === "chromeSync" ? null : () => {
  };
  try {
    return c.api.apply(o, what);
  } finally {
    shadow.forEach(([obj, k], i2) => {
      const [own, v] = kept[i2];
      if (own) obj[k] = v;
      else delete obj[k];
    });
  }
}
function applyNoScroll(c, o, what) {
  const el = c.ed?.el;
  if (!el) return c.api.apply(o, what);
  const own = Object.prototype.hasOwnProperty.call(el, "animateScrollTo") ? el.animateScrollTo : void 0;
  el.animateScrollTo = () => {
  };
  try {
    return c.api.apply(o, what);
  } finally {
    if (own) el.animateScrollTo = own;
    else delete el.animateScrollTo;
  }
}
function ask(c, what, f) {
  const s = c.api?.session, b = cb(c);
  if (!s || !b) return null;
  try {
    return f(b, s);
  } catch (err2) {
    c.api.warnOnce(`ask:${what}`, `[universal-write] engine="rust": ${what} failed`, err2);
    return null;
  }
}
function through(c, name, args) {
  const el = c.ed?.el;
  if (!el) return void 0;
  const proto = Object.getPrototypeOf(el);
  const f = proto[name];
  try {
    return typeof f === "function" ? f.apply(el, args) : void 0;
  } catch (e) {
    c.api?.warnOnce(`through:${name}`, `[universal-write] engine="rust": ${name} (the TS shell code) failed`, e);
    return void 0;
  }
}
function pagePoint(c, e) {
  const el = c.ed.el;
  const scale = PX_PER_TWIP3 * el.zoom;
  for (let pg = 0; pg < el.canvases.length; pg++) {
    const rc = el.canvases[pg].getBoundingClientRect();
    if (e.clientY < rc.top || e.clientY > rc.bottom || e.clientX < rc.left || e.clientX > rc.right) continue;
    return { pg, x: (e.clientX - rc.left) / scale, y: (e.clientY - rc.top) / scale };
  }
  return null;
}
var pxTw = (c) => 1 / (PX_PER_TWIP3 * c.ed.el.zoom);
function sync(c) {
  const el = c.ed.el;
  el.onSelectionChange?.();
  el.chromeSync?.();
}

// src/rust-objects-page.ts
var lang = (o) => o.api ? pageLang(uiLang(o.ed.el)) : "en";
function getSection(o) {
  const si = sectionInfo(o);
  const sp = si?.touched[0];
  if (!si || !sp) return null;
  const cols = sp.cols;
  return {
    index: si.index,
    count: si.count,
    type: sp.type ?? "nextPage",
    orientation: sp.pageWidthTwips > sp.pageHeightTwips ? "landscape" : "portrait",
    pageWidthTwips: sp.pageWidthTwips,
    pageHeightTwips: sp.pageHeightTwips,
    margins: { top: sp.marginTopTwips, right: sp.marginRightTwips, bottom: sp.marginBottomTwips, left: sp.marginLeftTwips },
    columns: {
      count: cols?.count ?? 1,
      spaceTwips: cols?.spaceTwips ?? COLUMN_SPACE_DEFAULT,
      sep: !!cols?.sep,
      equalWidth: !cols?.widths,
      widths: columnWidths(sp),
      preset: columnsPresetOf(sp),
      max: maxColumns(sp),
      contentWidthTwips: contentWidth(sp)
    },
    verticalAlignment: sp.vAlign ?? "top",
    lineNumbering: lineNumberingInfo(sp)
  };
}
function contentWidthTwips(o) {
  const sp = sectionInfo(o)?.lastSect;
  return sp ? sp.pageWidthTwips - sp.marginLeftTwips - sp.marginRightTwips : void 0;
}
function hfAt(o) {
  const dl = o.api.dl;
  const page = Math.max(0, Math.min(o.api.caret()?.page ?? 0, (dl?.pages.length ?? 1) - 1));
  const si = sectionInfo(o);
  const info = dl?.inner.pageInfo(page);
  const section = Math.min(info?.section ?? 0, Math.max(0, (si?.count ?? 1) - 1));
  if (!dl || !info) return { section, slot: page === 0 && si?.titlePg[section] ? "first" : "default" };
  let sectPage = 0;
  for (let i2 = page - 1; i2 >= 0 && dl.inner.pageInfo(i2).section === info.section; i2--) sectPage++;
  const slot = sectPage === 0 && si?.titlePg[info.section] ? "first" : si?.evenOdd && info.number % 2 === 0 ? "even" : "default";
  return { section, slot };
}
function fitReadZoom(o) {
  const el = o.ed.el;
  const sp = sectionInfo(o)?.lastSect;
  if (!sp) return;
  const n = el.readPagesPerView();
  const availW = (el.pagesViewportWidth() || 1200) - 8;
  const availH = (el.clientHeight || 800) - 8;
  el.zoom = Math.max(0.1, Math.min(5, availW / (n * sp.pageWidthTwips * PX_PER_TWIP2), availH / (sp.pageHeightTwips * PX_PER_TWIP2)));
}
function afterCanvases(o) {
  const el = o.ed.el;
  if (el.view === "read") el.applyReadSpread?.call(el);
  else for (const c of el.canvases) if (c.style.display === "none") c.style.display = "";
}
function pageHandlers(o) {
  const sec = (v, what) => {
    if (!locked(o)) cmd(o, { t: "section", v }, what);
  };
  const page = (v, what) => {
    if (!locked(o)) cmd(o, { t: "page", v }, what);
  };
  const textLayout = (v, what) => {
    if (!locked(o)) cmd(o, { t: "textLayout", v }, what);
  };
  const h = {
    setPageSetup: (opts) => {
      const m = opts.customMargins;
      sec(omit({
        t: "setPageSetup",
        orientation: opts.orientation,
        size: opts.size ? opts.size === "A4" ? "a4" : "letter" : void 0,
        margins: opts.margins,
        customMargins: m ? [m.top, m.right, m.bottom, m.left] : void 0,
        sectionStart: opts.sectionStart,
        verticalAlignment: opts.verticalAlignment,
        lineNumbering: opts.lineNumbering,
        applyTo: opts.applyTo
      }), "setPageSetup");
    },
    setColumns: (spec) => {
      if (typeof spec === "string") {
        sec({ t: "setColumns", v: { t: "preset", v: spec } }, "setColumns");
        return;
      }
      const { applyTo, startNewColumn, widths, ...rest } = spec;
      sec({ t: "setColumns", v: omit({ t: "spec", spec: omit({ ...rest, widths: widths?.map((w) => ({ f0: w.widthTwips, f1: w.spaceTwips })) }), applyTo, startNewColumn: startNewColumn || void 0 }) }, "setColumns");
    },
    insertPageBreak: () => sec({ t: "insertPageBreak" }, "insertPageBreak"),
    insertColumnBreak: () => sec({ t: "insertColumnBreak" }, "insertColumnBreak"),
    insertSectionBreak: (kind = "nextPage") => sec({ t: "insertSectionBreak", kind }, "insertSectionBreak"),
    insertBlankPage: () => sec({ t: "insertBlankPage" }, "insertBlankPage"),
    setSectionStart: (kind, applyTo = "section") => sec({ t: "setSectionStart", kind, applyTo }, "setSectionStart"),
    setVerticalAlignment: (v, applyTo = "section") => sec({ t: "setVerticalAlignment", v, applyTo }, "setVerticalAlignment"),
    setLineNumbering: (mode) => sec({ t: "setLineNumbering", mode }, "setLineNumbering"),
    setLineNumberingOptions: (opts, applyTo = "section") => sec({ t: "setLineNumberingOptions", o: opts, applyTo }, "setLineNumberingOptions"),
    toggleLineNumberSuppression: () => sec({ t: "toggleLineNumberSuppression" }, "toggleLineNumberSuppression"),
    lineNumbersSuppressed: () => !!sectionInfo(o)?.suppressed,
    getLineNumbering: () => {
      const si = sectionInfo(o);
      if (!si || !si.touched.length) return null;
      const infos = si.touched.map((sp) => lineNumberingInfo(sp));
      return { ...infos[0], mixed: infos.some((i2) => i2.mode !== infos[0].mode) };
    },
    getSection: () => getSection(o),
    setPageBorders: (pb, applyTo = "document") => sec(omit({ t: "setPageBorders", borders: pb ?? void 0, documentWide: applyTo === "document" || void 0 }), "setPageBorders"),
    getPageBorders: () => {
      const si = sectionInfo(o);
      if (!si) return null;
      const s = si.pageBorderSection;
      const pb = s.pgBorders === void 0 ? si.firstSect?.pgBorders : s.pgBorders;
      return pb ? JSON.parse(JSON.stringify(pb)) : null;
    },
    setHyphenation: (mode) => textLayout({ t: "setHyphenation", auto: mode === "auto" || void 0 }, "setHyphenation"),
    setHyphenationOptions: (opts) => textLayout({ t: "setHyphenationOptions", o: omit(opts) }, "setHyphenationOptions"),
    getHyphenation: () => {
      const a = o.api?.session?.query({ t: "hyphenation" });
      return { auto: !!a?.auto, caps: !!a?.caps, zoneTwips: a?.zoneTwips ?? 425, limit: a?.limit ?? 0 };
    },
    setPageColor: (color) => {
      const c = color === null ? void 0 : typeof color === "string" ? { t: "hex", v: color.replace(/^#/, "").toUpperCase() } : omit({ t: "theme", ...color });
      page(omit({ t: "setPageColor", color: c }), "setPageColor");
    },
    setPageFill: (fill) => {
      let f;
      if (fill) {
        const { type, colors, ...r } = fill;
        if (type === "gradient") f = { t: colors === "one" ? "gradientOne" : colors === "two" ? "gradientTwo" : "gradientPreset", ...r };
        else if (type === "pattern") f = { t: "pattern", ...r };
        else f = { t: "picture", ...type === "texture" ? { texture: true } : {}, data: r["data"], ext: r["ext"], name: r["name"] };
      }
      page(omit({ t: "setPageFill", fill: f, lang: lang(o) }), "setPageFill");
    },
    pageBackground: () => {
      const si = sectionInfo(o);
      const bg = si?.background;
      if (!si || !bg) return null;
      const t = bg.themeTint ? 1 - parseInt(bg.themeTint, 16) / 255 : void 0;
      const sh = bg.themeShade ? 1 - parseInt(bg.themeShade, 16) / 255 : void 0;
      const { image, ...fill } = bg.fill ?? {};
      return {
        ...bg.color ? { color: bg.color.toUpperCase() } : {},
        ...bg.themeColor ? { themeColor: bg.themeColor } : {},
        ...t !== void 0 ? { tint: Math.round(t * 100) / 100 } : {},
        ...sh !== void 0 ? { shade: Math.round(sh * 100) / 100 } : {},
        ...bg.fill ? { fill: { ...fill, ...image ? { hasImage: true } : {} } } : {},
        shown: si.bgShown
      };
    },
    setWatermark: (spec) => {
      if (locked(o)) return;
      let arg;
      if (typeof spec === "string") arg = { t: "gallery", v: spec };
      else if (spec.kind === "text") {
        const { kind: _k, ...s } = spec;
        void _k;
        const env = o.api?.pageEnv, ss = o.api?.session;
        let measuredBox;
        if (s["sizePt"] && env && ss) {
          const c = cstate(o.ed);
          measuredBox = ask(c, "watermarkTextBox", (b, x2) => b.watermarkTextBox(x2, env.inner, String(s["text"] ?? ""), String(s["font"] ?? ""), Number(s["sizePt"])));
        }
        arg = omit({ t: "text", spec: omit(s), measuredBox: measuredBox ?? void 0 });
      } else {
        const { kind: _k, ...s } = spec;
        void _k;
        const info = o.api?.module ? moduleChromeBinding(o.api.module).imagePixelInfo(s["data"]) : null;
        arg = omit({ t: "picture", spec: omit(s), pixelInfo: info ? [info.w, info.h, info.dpi] : void 0 });
      }
      page({ t: "setWatermark", spec: arg, at: hfAt(o), lang: lang(o) }, "setWatermark");
    },
    removeWatermark: () => page({ t: "removeWatermark" }, "removeWatermark"),
    watermark: () => {
      const s = o.api?.session;
      if (!s) return null;
      const a = s.query({ t: "watermark", at: hfAt(o) });
      if (!a?.value) return null;
      const { t: _t, ...info } = a.value.f0;
      void _t;
      return a.value.f1 ? { ...info, image: a.value.f1 } : info;
    },
    watermarkTexts: () => o.api?.session?.query({ t: "watermarkTexts", lang: lang(o) })?.v ?? [],
    watermarkGallery: () => {
      const v = o.api?.session?.query({ t: "watermarkGalleryEntries", lang: lang(o) })?.v ?? [];
      return v.map(({ item, label, categoryLabel }) => {
        const { textPt, textEn, textEs, boxPt, boxEn, boxEs, ...rest } = item;
        return { ...rest, text: { en: textEn, pt: textPt, es: textEs }, box: { en: boxEn, pt: boxPt, es: boxEs }, label, categoryLabel };
      });
    },
    insertCoverPage: (id) => page({ t: "insertCoverPage", id, lang: lang(o) }, "insertCoverPage"),
    removeCoverPage: () => {
      if (locked(o) || !o.api.session.query({ t: "hasCoverPage" }).v) return false;
      return cmd(o, { t: "page", v: { t: "removeCoverPage" } }, "removeCoverPage");
    },
    hasCoverPage: () => !!o.api?.session?.query({ t: "hasCoverPage" }).v,
    coverPages: () => (o.api?.session?.query({ t: "coverPages", lang: lang(o) })?.v ?? []).map((x2) => ({ id: x2.f0, name: x2.f1 })),
    /**
     * `setView` (print e read; web/draft/outline não roteados nesta onda: ED-209). O Modo de Leitura é casca (raias de
     * N páginas, zoom que cabe) + `settings.setReadView` (a sessão recusa edições).
     */
    setView: (v) => {
      const el = o.ed.el;
      if (v !== "print" && v !== "read") {
        o.api?.warnOnce(`view:${v}`, `[universal-write] engine="rust": the ${v} view is not routed in this wave`);
        return;
      }
      if (!o.api?.session) return;
      const prev = el.view;
      const z0 = el.zoom;
      if (v === "read" && prev !== "read") o.zoomBeforeRead = el.zoom;
      el.view = v;
      el.classList.remove("view-print", "view-web", "view-draft", "view-read", "view-outline");
      el.classList.add(`view-${v}`);
      if (v === "read") {
        el.readFirstPage = 0;
        fitReadZoom(o);
      } else if (prev === "read" && o.zoomBeforeRead !== null) el.zoom = o.zoomBeforeRead;
      const s = o.api.session;
      const out = s.command({ t: "settings", v: { t: "setReadView", on: v === "read" } });
      if (out?.t === "done") o.api.bumpGen();
      el.refresh();
      el.scrollTop = 0;
      if (el.zoom !== z0) el.dispatchEvent(new CustomEvent("uw-zoom", { detail: { zoom: el.zoom } }));
      el.chromeSync?.();
    }
  };
  return h;
}

// src/rust-objects-pictures.ts
function factsOf(h) {
  if (!h || h.inline) return {};
  return omit({ rect: { ...h.rect }, frame: h.frame ?? void 0 });
}
function objectState(o, wantImage) {
  const a = o.api?.session?.query({ t: "selectedObjectState", ...wantImage ? { wantImage } : {} });
  return a?.value ?? null;
}
function naturalPt(o, h) {
  const b = bitmapOf(o, h);
  return b ? { w: b.width * 0.75, h: b.height * 0.75 } : null;
}
function bitmapOf(o, h) {
  if (!h || h.image === void 0) return null;
  const hit = o.bitmaps.get(h.id);
  if (hit && hit !== "loading") return hit;
  if (hit === "loading") return null;
  const bytes = o.api?.dl?.imageBytes(h.image);
  if (!bytes) return null;
  o.bitmaps.set(h.id, "loading");
  void createImageBitmap(new Blob([new Uint8Array(bytes)])).then((b) => {
    o.bitmaps.set(h.id, b);
    o.ed.el.chromeSync?.();
  }, () => {
    o.bitmaps.delete(h.id);
  });
  return null;
}
async function naturalPtAsync(o, h) {
  for (let i2 = 0; i2 < 50; i2++) {
    const n = naturalPt(o, h);
    if (n || !h || o.bitmaps.get(h.id) !== "loading") return n;
    await new Promise((r) => setTimeout(r, 10));
  }
  return null;
}
function picturesHandlers(o) {
  const pic = (v, what) => locked(o) ? false : cmd(o, { t: "picture", v }, what);
  const picJobs = (v, what, pixels) => {
    if (locked(o)) return Promise.resolve(void 0);
    const r = send(o, { t: "picture", v }, what, pixels);
    return Promise.resolve(r).then(() => void 0);
  };
  const draw = (v, what) => locked(o) ? false : cmd(o, { t: "drawing", v }, what);
  const onShape = (v, what) => draw({ t: "onShape", v }, what);
  const sel = () => selectedHandle(o);
  const relTo = (r) => r ?? (o.ed.el.imageAlignTo ?? "margin");
  const setWrap = async (kind, shape) => {
    if (locked(o)) return;
    const before = sel();
    const v = { $t: "setWrap", kind };
    const r = send(o, shape ? { t: "drawing", v: { t: "onShape", v } } : { t: "picture", v }, shape ? "setShapeWrap" : "setImageWrap", true);
    await r;
    placeAfterFloat(before);
  };
  const placeAfterFloat = (before) => {
    if (!before || !before.inline) return;
    const now2 = objects(o)?.floats.find((f) => f.id === before.id);
    if (!now2?.frame) return;
    cmd(o, { t: "drawing", v: { t: "placeAt", frame: now2.frame, x: before.rect.x, y: before.rect.y } }, "placeAt");
  };
  const setLayout = async (opts, shape) => {
    if (locked(o)) return;
    const before = sel();
    const { distPt, relWidth, relHeight, ...rest } = opts;
    const rel = (x2) => x2 === void 0 ? void 0 : x2 === null ? {} : { value: { f0: x2.relativeFrom, f1: x2.pct } };
    const o2 = omit({
      ...rest,
      distPt: distPt ? [distPt.t, distPt.b, distPt.l, distPt.r].map((x2) => x2 === void 0 ? {} : { value: x2 }) : void 0,
      relWidth: rel(relWidth),
      relHeight: rel(relHeight)
    });
    const v = { $t: "setLayout", o: o2, facts: factsOf(before) };
    await send(o, shape ? { t: "drawing", v: { t: "onShape", v } } : { t: "picture", v }, shape ? "setShapeLayout" : "setImageLayout", true);
    if (opts["wrap"] !== void 0 && opts["wrap"] !== "inline" && opts["posH"] === void 0 && opts["posV"] === void 0) placeAfterFloat(before);
  };
  const align = (kind, relativeTo, shape) => {
    if (!relativeTo && selectedHandles(o).filter((x2) => !x2.inline).length > 1) {
      h["alignObjects"](kind);
      return;
    }
    const v = omit({ $t: "align", kind, relativeTo: relTo(relativeTo), rects: [factsOf(sel())] });
    if (shape) onShape(v, "alignShape");
    else pic(v, "alignImage");
  };
  const imageState = () => {
    const s = objectState(o, true);
    if (!s) return null;
    const f = fromWire(s["format"]);
    return {
      inline: !!s["inline"],
      wrap: s["wrap"],
      widthPt: s["cx"] / 12700,
      heightPt: s["cy"] / 12700,
      rotation: s["rot"] / 6e4,
      flipH: !!s["flipH"],
      flipV: !!s["flipV"],
      lockAspect: !!s["lockAspect"],
      moveWithText: !!s["moveWithText"],
      lockAnchor: !!s["lockAnchor"],
      name: s["name"] ?? "",
      altText: s["altText"] ?? "",
      decorative: !!s["decorative"],
      naturalPt: naturalPt(o, sel()),
      format: f
    };
  };
  const shapeParts = () => {
    const c = cstate(o.ed);
    return ask(c, "shapeParts", (b, ss) => b.shapeParts(ss));
  };
  const shapeState = () => {
    const s = objectState(o, false);
    if (!s || s["kind"] === "image") return null;
    const out = {
      kind: s["kind"],
      inline: !!s["inline"],
      wrap: s["wrap"],
      widthPt: s["cx"] / 12700,
      heightPt: s["cy"] / 12700,
      rotation: s["rot"] / 6e4,
      flipH: !!s["flipH"],
      flipV: !!s["flipV"],
      lockAspect: !!s["lockAspect"],
      moveWithText: !!s["moveWithText"],
      lockAnchor: !!s["lockAnchor"],
      name: s["name"] ?? "",
      altText: s["altText"] ?? "",
      decorative: !!s["decorative"],
      geometry: s["geometry"] ?? "",
      styleIndex: s["styleIndex"] ?? 0,
      editingText: !!s["editingText"],
      // the TS ShapeFormat has no `blip` nor `srcRect` (the wire's PictureFormat base always has them); a group's format IS
      // a PictureFormat (the TS `readPictureFormat(raw, { anyShape: true })`): it keeps both. wave 7 (A2, ED-213 closed): the
      // shape parts (`fill`, `style`, `textbox`, `body`, `story`) come from the session's `readShapeFormat`
      format: s["kind"] === "group" ? fromWire(s["format"]) : { ...(({ blip: _b2, srcRect: _s, ...rest }) => {
        void _b2;
        void _s;
        return rest;
      })(fromWire(s["format"])), ...shapeParts() ?? {} }
    };
    const t = s["text"];
    if (t) {
      const [l, tt, r, b] = t.marginsEmu;
      out["text"] = { marginsPt: { l: l / 12700, t: tt / 12700, r: r / 12700, b: b / 12700 }, anchor: t.anchor, direction: t.direction, wrap: !!t.wrap, autofit: t.autofit, upright: !!t.upright };
    }
    if (s["kind"] === "textbox") out["link"] = { next: !!s["linkNext"], previous: !!s["linkPrevious"] };
    return out;
  };
  const h = {
    // ── inserir ──
    insertImage: async (data, ext, obj) => {
      if (locked(o)) return;
      const maxW = contentWidthTwips(o);
      const ole = obj ? { progId: obj.ole.progId, data: new Uint8Array(obj.ole.data), ext: obj.ole.ext, widthTwips: obj.widthTwips, heightTwips: obj.heightTwips } : void 0;
      await send(o, { t: "picture", v: omit({ $t: "insert", data: new Uint8Array(data), ext, ole, maxWidthTwips: maxW }) }, "insertImage", false);
    },
    insertTextbox: (id = "simple") => {
      if (locked(o)) return false;
      let user;
      if (String(id).startsWith("user:")) {
        const proto = Object.getPrototypeOf(o.ed.el);
        const u = proto.userTextboxes?.call(o.ed.el).find((x2) => x2.id === id);
        if (!u) return false;
        user = { xml: u.xml };
      }
      return draw(omit({ t: "insertTextbox", id, page: o.api.caret()?.page ?? 0, lang: uiLang(o.ed.el), user }), "insertTextbox");
    },
    // ── estado ──
    selectedImage: () => imageState(),
    selectedShape: () => shapeState(),
    selectedImagePreview: (w, hh) => {
      const s = objectState(o, true);
      const src = bitmapOf(o, sel());
      if (!s || !src) return null;
      const f = s["format"];
      const sr = f.srcRect;
      const sx = Math.max(0, sr.l / 1e5) * src.width, sy = Math.max(0, sr.t / 1e5) * src.height;
      const sw = Math.max(1, (1 - (Math.max(0, sr.l) + Math.max(0, sr.r)) / 1e5) * src.width);
      const sh = Math.max(1, (1 - (Math.max(0, sr.t) + Math.max(0, sr.b)) / 1e5) * src.height);
      const k = Math.min(w / sw, hh / sh);
      const cw = Math.max(1, Math.round(sw * k)), ch2 = Math.max(1, Math.round(sh * k));
      const c = new OffscreenCanvas(cw, ch2);
      const x2 = c.getContext("2d");
      x2.translate(f.flipH ? cw : 0, f.flipV ? ch2 : 0);
      x2.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
      x2.drawImage(src, sx, sy, sw, sh, 0, 0, cw, ch2);
      return x2.getImageData(0, 0, cw, ch2);
    },
    selectedObjectCount: () => o.api?.session?.query({ t: "selectedObjectCount" }).v ?? 0,
    // ── Formato da Imagem ──
    deleteSelectedImage: () => pic({ $t: "deleteSelectedImage" }, "deleteSelectedImage"),
    setImageWrap: (kind) => setWrap(kind, false),
    setImagePosition: async (preset) => {
      if (preset === "inline") {
        await setWrap("inline", false);
        return;
      }
      const before = sel();
      pic({ $t: "setPosition", preset, facts: factsOf(before) }, "setImagePosition");
    },
    setImageMoveWithText: (on) => pic(omit({ $t: "setMoveWithText", on: on || void 0, facts: factsOf(sel()) }), "setImageMoveWithText"),
    setImageLockAnchor: (on) => pic(omit({ $t: "setLockAnchor", on: on || void 0 }), "setImageLockAnchor"),
    alignImage: (kind, relativeTo) => align(kind, relativeTo, false),
    setImageSize: (opts) => pic({ $t: "setSize", ...omit(opts) }, "setImageSize"),
    setImageRotation: (deg) => pic({ $t: "setRotation", deg }, "setImageRotation"),
    rotateImage: (deg) => pic({ $t: "rotate", deg }, "rotateImage"),
    flipImage: (axis) => pic(omit({ $t: "flip", vertical: axis === "v" || void 0 }), "flipImage"),
    setImageAltText: (opts) => pic({ $t: "setAltText", ...omit(opts) }, "setImageAltText"),
    arrangeImage: (op) => pic({ $t: "arrange", op }, "arrangeImage"),
    setImageLayout: (opts) => setLayout(opts, false),
    setImageBorder: (opts) => pic(omit({ $t: "setBorder", color: nullable(opts.color, wireColor), weightPt: opts.weightPt, dash: opts.dash }), "setImageBorder"),
    setImageFormat: (opts) => pic({ $t: "setFormat", fmt: wireFormat(opts) }, "setImageFormat"),
    setImageEffect: (kind, preset) => pic(omit({ $t: "setEffect", kind, preset: preset ?? void 0 }), "setImageEffect"),
    cropImageFillFit: async (mode) => {
      const nat = await naturalPtAsync(o, sel());
      if (!nat) return;
      pic({ $t: "cropFillFit", ...mode === "fill" ? { fill: true } : {}, naturalPt: { f0: nat.w, f1: nat.h } }, "cropImageFillFit");
    },
    cropImageToAspect: (w, hh) => pic({ $t: "cropToAspect", w, h: hh }, "cropImageToAspect"),
    cropImageToShape: (prst) => pic({ $t: "cropToShape", prst }, "cropImageToShape"),
    setImageTransparency: (pct) => pic({ $t: "setTransparency", pct }, "setImageTransparency"),
    setImageRecolor: (preset) => pic({ $t: "setRecolor", arg: typeof preset === "string" ? { t: "preset", v: preset } : { t: "color", ...wireColor(preset) } }, "setImageRecolor"),
    setImageTransparentColor: (hex) => pic(omit({ $t: "setTransparentColor", hex: hex ?? void 0 }), "setImageTransparentColor"),
    setImageCrop: (c) => pic({ $t: "setCrop", l: c.l, t: c.t, r: c.r, b: c.b }, "setImageCrop"),
    resetImage: async (size = false) => {
      const nat = size ? await naturalPtAsync(o, sel()) : null;
      pic(omit({ $t: "reset", size: size || void 0, naturalPt: nat ? { f0: nat.w, f1: nat.h } : void 0 }), "resetImage");
    },
    setImageAdjust: (opts) => picJobs({ $t: "setAdjust", o: omit(opts) }, "setImageAdjust", true),
    changeImage: (data, ext) => {
      const before = sel();
      if (before) o.bitmaps.delete(before.id);
      return picJobs({ $t: "change", data: new Uint8Array(data), ext }, "changeImage", false);
    },
    changeImageFromFile: () => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.style.display = "none";
      inp.addEventListener("change", async () => {
        const file = inp.files?.[0];
        inp.remove();
        if (!file) return;
        const buf = new Uint8Array(await file.arrayBuffer());
        const ext = (file.name.split(".").pop() || "png").toLowerCase();
        await h["changeImage"](buf, ext);
      });
      document.body.appendChild(inp);
      inp.click();
    },
    compressImages: async (opts) => {
      if (locked(o)) return 0;
      await send(o, { t: "picture", v: omit({ $t: "compress", ppi: opts.ppi, deleteCropped: opts.deleteCropped || void 0, all: opts.all || void 0 }) }, "compressImages", true);
      o.bitmaps.clear();
      return o.api?.session?.query({ t: "compressResult" }).v ?? 0;
    },
    // ── Formato da Forma ──
    setShapeFill: (fill) => {
      const isFill = (x2) => ["none", "style", "solid", "gradient", "pattern", "picture", "raw"].includes(x2["kind"]);
      const f = fill === null ? { t: "none" } : isFill(fill) ? wireShapeFill(fill) : { t: "solid", ...wireColor(fill) };
      draw({ t: "setShapeFill", fill: f }, "setShapeFill");
    },
    setShapePictureFill: async (data, ext, tile = false) => {
      if (locked(o)) return;
      await send(o, { t: "drawing", v: omit({ t: "setShapePictureFill", data: new Uint8Array(data), ext, tile: tile || void 0 }) }, "setShapePictureFill", false);
    },
    setShapeOutline: (opts) => draw(omit({ t: "setShapeOutline", color: nullable(opts.color, wireColor), weightPt: opts.weightPt, dash: opts.dash, compound: opts.compound }), "setShapeOutline"),
    setShapeFormat: (opts) => draw({ t: "setShapeFormat", fmt: wireFormat(opts) }, "setShapeFormat"),
    setShapeStyle: (n) => draw({ t: "setShapeStyle", n }, "setShapeStyle"),
    changeShape: (prst) => draw({ t: "changeShape", prst }, "changeShape"),
    setTextboxOptions: (opts) => {
      const m = opts.marginsPt;
      draw({ t: "setTextboxOptions", o: omit({ marginLPt: m?.l, marginTPt: m?.t, marginRPt: m?.r, marginBPt: m?.b, anchor: opts.anchor, direction: opts.direction, wrap: opts.wrap, autofit: opts.autofit, upright: opts.upright }) }, "setTextboxOptions");
    },
    setShapeEffect: (kind, preset) => draw(omit({ t: "setShapeEffect", kind, preset: preset ?? void 0 }), "setShapeEffect"),
    deleteSelectedShape: () => draw({ t: "deleteSelectedShape" }, "deleteSelectedShape"),
    setShapeWrap: (kind) => setWrap(kind, true),
    setShapePosition: (preset) => {
      if (preset === "inline") return setWrap("inline", true);
      const before = sel();
      onShape({ $t: "setPosition", preset, facts: factsOf(before) }, "setShapePosition");
      return void 0;
    },
    setShapeMoveWithText: (on) => onShape(omit({ $t: "setMoveWithText", on: on || void 0, facts: factsOf(sel()) }), "setShapeMoveWithText"),
    setShapeLockAnchor: (on) => onShape(omit({ $t: "setLockAnchor", on: on || void 0 }), "setShapeLockAnchor"),
    setShapeSize: (opts) => onShape({ $t: "setSize", ...omit(opts) }, "setShapeSize"),
    setShapeRotation: (deg) => onShape({ $t: "setRotation", deg }, "setShapeRotation"),
    setShapeAltText: (opts) => onShape({ $t: "setAltText", ...omit(opts) }, "setShapeAltText"),
    setShapeLayout: (opts) => setLayout(opts, true),
    alignShape: (kind, relativeTo) => align(kind, relativeTo, true),
    arrangeShape: (op) => onShape({ $t: "arrange", op }, "arrangeShape"),
    flipShape: (axis) => onShape(omit({ $t: "flip", vertical: axis === "v" || void 0 }), "flipShape"),
    rotateShape: (deg) => onShape({ $t: "rotate", deg }, "rotateShape"),
    alignObjects: (kind) => draw({ t: "alignObjects", kind, rects: selectedHandles(o).map(factsOf) }, "alignObjects"),
    setAsDefaultTextbox: () => draw({ t: "setAsDefaultTextbox" }, "setAsDefaultTextbox"),
    linkTextboxTo: (key) => draw({ t: "linkTextboxTo", key }, "linkTextboxTo"),
    breakTextboxLink: () => draw({ t: "breakTextboxLink" }, "breakTextboxLink"),
    // ── Painel de Seleção ──
    selectionPaneItems: () => (o.api?.session?.query({ t: "selectionPaneItems" }).v ?? []).map((x2) => ({ key: x2.key, name: x2.name, hidden: !!x2.hidden, selected: !!x2.selected, kind: x2.kind })),
    selectPaneItem: (key, add = false) => {
      o.crop = null;
      draw(omit({ t: "selectPaneItem", key, add: add || void 0 }), "selectPaneItem");
    },
    selectPaneItems: (keys) => draw({ t: "selectPaneItems", keys }, "selectPaneItems"),
    renamePaneItem: (key, name) => draw({ t: "renamePaneItem", key, name }, "renamePaneItem"),
    setPaneItemHidden: (key, hidden) => draw(omit({ t: "setPaneItemHidden", key: key ?? void 0, hidden: hidden || void 0 }), "setPaneItemHidden")
  };
  void wireLine;
  return h;
}

// src/rust-objects-pointer.ts
var FLOAT_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
var ROT_HANDLE_GAP = 22;
var elOf = (o) => o.ed.el;
var scaleOf = (o) => PX_PER_TWIP2 * elOf(o).zoom;
var dprOf = () => window.devicePixelRatio || 1;
function localPoint(h, xT, yT) {
  const a = -(h.rot ?? 0) * Math.PI / 180;
  const dx = xT - (h.rect.x + h.rect.w / 2), dy = yT - (h.rect.y + h.rect.h / 2);
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}
function refRect(from, axis, f) {
  if (axis === "h") {
    switch (from) {
      case "page":
        return { o: 0, span: f.pageW };
      case "margin":
        return { o: f.marL, span: f.pageW - f.marL - f.marR };
      case "leftMargin":
      case "insideMargin":
        return { o: 0, span: f.marL };
      case "rightMargin":
      case "outsideMargin":
        return { o: f.pageW - f.marR, span: f.marR };
      default:
        return { o: f.colX, span: f.colW };
    }
  }
  switch (from) {
    case "page":
      return { o: 0, span: f.pageH };
    case "margin":
      return { o: f.bodyTop, span: f.pageH - f.bodyTop - f.marB };
    case "topMargin":
    case "insideMargin":
      return { o: 0, span: f.marT };
    case "bottomMargin":
    case "outsideMargin":
      return { o: f.pageH - f.marB, span: f.marB };
    default:
      return { o: f.paraTop, span: 0 };
  }
}
function layoutPosFor(cur, axis, xy, frame) {
  if (!cur) return void 0;
  const ref = refRect(cur.relativeFrom, axis, frame);
  if (cur.pct !== void 0 && cur.align === void 0) {
    const span = axis === "h" ? frame.pageW : frame.pageH;
    return { relativeFrom: cur.relativeFrom, pct: (xy - ref.o) / span * 100 };
  }
  return { relativeFrom: cur.relativeFrom, offsetPt: (xy - ref.o) / 20 };
}
function resizeRect(d, dxT, dyT, lockAspect, fromCenter, rotDeg) {
  const MIN = 120;
  const hn = d.handle;
  let L = -d.startW / 2, R = d.startW / 2, T = -d.startH / 2, B = d.startH / 2;
  if (hn.includes("e")) {
    R += dxT;
    if (fromCenter) L -= dxT;
  }
  if (hn.includes("w")) {
    L += dxT;
    if (fromCenter) R -= dxT;
  }
  if (hn.includes("s")) {
    B += dyT;
    if (fromCenter) T -= dyT;
  }
  if (hn.includes("n")) {
    T += dyT;
    if (fromCenter) B -= dyT;
  }
  if (lockAspect && hn.length === 2 && d.startW > 0 && d.startH > 0) {
    const rw = (R - L) / d.startW, rh = (B - T) / d.startH;
    const r = Math.abs(rw - 1) >= Math.abs(rh - 1) ? rw : rh;
    const nw = d.startW * r, nh = d.startH * r;
    if (fromCenter) {
      L = -nw / 2;
      R = nw / 2;
      T = -nh / 2;
      B = nh / 2;
    } else {
      if (hn.includes("w")) L = R - nw;
      else R = L + nw;
      if (hn.includes("n")) T = B - nh;
      else B = T + nh;
    }
  }
  const w = Math.max(MIN, R - L), h = Math.max(MIN, B - T);
  const a = rotDeg * Math.PI / 180;
  const cxl = (L + R) / 2, cyl = (T + B) / 2;
  const cx = cxl * Math.cos(a) - cyl * Math.sin(a), cy = cxl * Math.sin(a) + cyl * Math.cos(a);
  return { w: Math.round(w), h: Math.round(h), dx: Math.round(d.startW / 2 + cx - w / 2), dy: Math.round(d.startH / 2 + cy - h / 2) };
}
function cursorForHandle(hn, rot = 0) {
  if (hn === "rot") return "grab";
  const base = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
  const ang = (((base[hn] ?? 0) + rot) % 180 + 180) % 180;
  const k = Math.round(ang / 45) % 4;
  return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][k];
}
function pagePoint2(o, page, e) {
  const cv = elOf(o).canvases[page];
  if (!cv) return null;
  const rect = cv.getBoundingClientRect();
  const s = scaleOf(o);
  return { x: (e.clientX - rect.left) / s, y: (e.clientY - rect.top) / s, rect };
}
function hitFloat(o, e, kind) {
  const v = objects(o);
  if (!v || v.scope === "tb") return null;
  const s = scaleOf(o);
  let best = null;
  for (const f of v.floats) {
    if (kind && f.kind !== kind) continue;
    const p = pagePoint2(o, f.page, e);
    if (!p) continue;
    const pageW = p.rect.width / s, pageH = p.rect.height / s;
    if (f.w * f.h >= 0.55 * pageW * pageH) continue;
    const h = floatHandle(f);
    const l = localPoint(h, p.x, p.y);
    if (Math.abs(l.x) <= f.w / 2 && Math.abs(l.y) <= f.h / 2) best = h;
  }
  return best;
}
function hitTextbox(o, e) {
  const v = objects(o);
  if (!v || v.scope === "tb") return null;
  const el = elOf(o);
  const s = scaleOf(o);
  for (let pg = 0; pg < el.canvases.length; pg++) {
    const cr = el.canvases[pg].getBoundingClientRect();
    if (e.clientY < cr.top || e.clientY > cr.bottom || e.clientX < cr.left || e.clientX > cr.right) continue;
    const hit = textboxHit(o, pg, (e.clientX - cr.left) / s, (e.clientY - cr.top) / s, 5 / s);
    if (hit) return { page: hit.page, rect: hit.rect, rot: hit.rot };
  }
  return null;
}
function floatOfBox(o, b) {
  const f = objects(o)?.floats.find((x2) => x2.kind === "textbox" && x2.page === b.page && x2.x === b.rect.x && x2.y === b.rect.y && x2.w === b.rect.w && x2.h === b.rect.h);
  return f ? floatHandle(f) : null;
}
function hitInline(o, e) {
  const v = objects(o);
  if (!v || v.scope === "tb") return null;
  for (const p of v.inline) {
    const q = pagePoint2(o, p.page, e);
    if (q && q.x >= p.x && q.x <= p.x + p.w && q.y >= p.y && q.y <= p.y + p.h) return inlineHandle(p);
  }
  return null;
}
function onBorder(o, e, h) {
  const p = pagePoint2(o, h.page, e);
  if (!p) return false;
  const s = scaleOf(o);
  const l = localPoint(h, p.x, p.y);
  const tol = 5 / s;
  const ax = Math.abs(l.x), ay = Math.abs(l.y), hw = h.rect.w / 2, hh = h.rect.h / 2;
  if (ax > hw + tol || ay > hh + tol) return false;
  return ax >= hw - tol || ay >= hh - tol;
}
function handleCenters(o, h) {
  const cv = elOf(o).canvases[h.page];
  if (!cv) return null;
  const rect = cv.getBoundingClientRect();
  const s = scaleOf(o);
  const w = h.rect.w * s, hh = h.rect.h * s;
  const cx0 = rect.left + h.rect.x * s + w / 2, cy0 = rect.top + h.rect.y * s + hh / 2;
  const a = h.rot * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const at = (dx, dy) => ({ cx: cx0 + dx * cos - dy * sin, cy: cy0 + dx * sin + dy * cos });
  const out = {
    nw: at(-w / 2, -hh / 2),
    n: at(0, -hh / 2),
    ne: at(w / 2, -hh / 2),
    e: at(w / 2, 0),
    se: at(w / 2, hh / 2),
    s: at(0, hh / 2),
    sw: at(-w / 2, hh / 2),
    w: at(-w / 2, 0)
  };
  if (h.kind === "image" ? !h.editing : !h.inline && h.editable) out["rot"] = at(0, -hh / 2 - ROT_HANDLE_GAP);
  return out;
}
function handleAt(o, e) {
  const h = activeHandle(o);
  if (!h) return null;
  const centers = handleCenters(o, h);
  if (!centers) return null;
  const R = 7 * dprOf();
  for (const name of [...FLOAT_HANDLES, "rot"]) {
    const c = centers[name];
    if (c && Math.abs(e.clientX - c.cx) <= R && Math.abs(e.clientY - c.cy) <= R) return name;
  }
  return null;
}
function activeHandle(o) {
  const v = objects(o);
  if (!v) return null;
  const g = o.drag;
  if (v.scope === "tb" && g?.box) {
    const f0 = v.floats.find((x2) => x2.id === v.box) ?? v.boxFloat ?? void 0;
    if (f0) return { ...floatHandle(f0), editing: true, page: g.page, rect: { ...g.rect } };
  }
  if (v.scope === "tb") {
    const f = v.floats.find((x2) => x2.id === v.box) ?? v.boxFloat ?? void 0;
    return f ? { ...floatHandle(f), editing: true } : null;
  }
  return selectedHandle(o);
}
function selectCmd(o, v, what) {
  const s = o.api?.session;
  if (!s) return;
  applyNoScroll(cstate(o.ed), s.command({ t: "drawing", v }), what);
}
function selectHandle(o, h) {
  const v = objects(o);
  if (v?.sel[0] === h.id && v.sel.length === 1) return;
  if (h.inline && h.at) selectCmd(o, { t: "selectInline", para: h.at.para, run: h.at.run }, "selectInline");
  else selectCmd(o, { t: "selectObject", index: h.index }, "selectObject");
}
function deselect(o) {
  const v = objects(o);
  if (v && v.sel.length) selectCmd(o, { t: "selectObject" }, "selectObject");
}
function formatNow(o, h) {
  const a = o.api.session?.query({ t: "selectedObjectState", ...h.kind === "image" ? { wantImage: true } : {} });
  return a?.value?.format ?? null;
}
function startFloatDrag(o, e, mode, handle) {
  const h = activeHandle(o);
  if (!h) return;
  e.preventDefault();
  if (h.inline && mode === "move") {
    startInlineDrag(o, e, h);
    return;
  }
  const f = formatNow(o, h);
  if (!f) return;
  const s = scaleOf(o);
  const startW = f.cx / 635, startH = f.cy / 635;
  const startRot = h.rot;
  const sx = e.clientX, sy = e.clientY;
  const cr = elOf(o).canvases[h.page]?.getBoundingClientRect();
  const center = cr ? { x: cr.left + (h.rect.x + h.rect.w / 2) * s, y: cr.top + (h.rect.y + h.rect.h / 2) * s } : { x: sx, y: sy };
  const a0 = Math.atan2(sy - center.y, sx - center.x);
  let moved = false;
  let rot = startRot;
  let res = { w: startW, h: startH, dx: 0, dy: 0 };
  const lock0 = h.kind === "image" ? f.noChangeAspect ?? true : !!f.noChangeAspect;
  const engStart = !h.editing && !h.inline;
  const c2 = cstate(o.ed);
  edit(c2, { t: "liveBegin" }, "dragBegin");
  let frame = 0;
  const liveForm = () => {
    if (mode === "rotate") return { t: "liveSet", rot };
    return {
      t: "liveSet",
      ...mode === "resize" ? { size: [res.w, res.h] } : {},
      ...engStart ? { pageAt: [h.rect.x + res.dx, h.rect.y + res.dy] } : {}
    };
  };
  const move = (ev) => {
    if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 2) moved = true;
    if (!moved) return;
    if (mode === "rotate") {
      let r = startRot + (Math.atan2(ev.clientY - center.y, ev.clientX - center.x) - a0) * 180 / Math.PI;
      if (ev.shiftKey) r = Math.round(r / 15) * 15;
      rot = (r % 360 + 360) % 360;
    } else if (mode === "move") {
      res = { w: startW, h: startH, dx: Math.round((ev.clientX - sx) / s), dy: Math.round((ev.clientY - sy) / s) };
    } else {
      const rx = (ev.clientX - sx) / s, ry = (ev.clientY - sy) / s;
      const ar = -startRot * Math.PI / 180;
      const dxT = rx * Math.cos(ar) - ry * Math.sin(ar), dyT = rx * Math.sin(ar) + ry * Math.cos(ar);
      res = resizeRect({ handle, startW, startH }, dxT, dyT, lock0 !== ev.shiftKey, ev.ctrlKey, startRot);
    }
    o.drag = { page: h.page, rect: { x: h.rect.x + res.dx, y: h.rect.y + res.dy, w: res.w, h: res.h }, rot, ghost: false, ...h.editing ? { box: true } : {} };
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      edit(c2, liveForm(), "dragLive");
    });
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    cancelAnimationFrame(frame);
    frame = 0;
    o.drag = null;
    if (!moved) edit(c2, { t: "liveCancel" }, "dragCancel");
    else commitDrag(o, h, f, mode, rot, res, startW, startH);
    const el = elOf(o);
    el.onSelectionChange?.();
    el.chromeSync?.();
    o.ed.refresh?.();
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}
function commitDrag(o, h, f, mode, rot, res, startW, startH) {
  const at = h.frame && !h.inline && !f.inline && mode !== "rotate" ? { at: [h.rect.x + res.dx, h.rect.y + res.dy], frame: h.frame } : {};
  const group = h.kind === "group" && mode !== "rotate" ? { groupStart: [startW, startH] } : {};
  const e = mode === "rotate" ? { t: "commitDrag", rot } : { t: "commitDrag", size: [res.w, res.h], resetRel: true, ...at, ...group };
  edit(cstate(o.ed), { t: "liveEnd", commit: e }, mode === "rotate" ? "dragRotate" : mode === "move" ? "dragMove" : "dragResize");
}
function startInlineDrag(o, e, h) {
  e.preventDefault();
  const at = h.at;
  if (!at) return;
  const sx = e.clientX, sy = e.clientY;
  let moved = false;
  let target = null;
  const el = elOf(o);
  const keep = { anchor: { ...el.selection.anchor }, focus: { ...el.selection.focus } };
  const caretTo = (a, f, what) => {
    const s = o.api.session;
    if (!s) return;
    applyNoScroll(cstate(o.ed), s.setSelection(a, f), what);
  };
  const move = (ev) => {
    if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 4) moved = true;
    if (!moved) return;
    target = o.api.hitAt(ev);
    if (target) caretTo(target, target, "inlineDragCaret");
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    if (moved && target) edit(cstate(o.ed), { t: "moveInline", para: at.para, run: at.run, toPara: target.para, toOffset: target.offset }, "moveInlineRun");
    else caretTo(keep.anchor, keep.focus, "inlineDragCancel");
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}
function nudge(o, dx, dy) {
  for (const h of selectedHandles(o)) {
    if (h.inline || !h.frame) continue;
    const f = h.kind === "image" ? formatNow(o, h) : formatNow(o, h);
    if (!f) continue;
    const lo = {};
    const nh = layoutPosFor(f.posH, "h", h.rect.x + dx, h.frame), nv = layoutPosFor(f.posV, "v", h.rect.y + dy, h.frame);
    if (dx && nh) lo["posH"] = nh;
    if (dy && nv) lo["posV"] = nv;
    const v = { $t: "setLayout", o: lo, facts: { rect: { ...h.rect }, frame: h.frame } };
    cmd(o, h.kind === "image" ? { t: "picture", v } : { t: "drawing", v: { t: "onShape", v } }, "nudge");
    break;
  }
}
function cropGeom(h, f) {
  const s = f.srcRect ?? { l: 0, t: 0, r: 0, b: 0 };
  const c = { l: s.l / 1e5, t: s.t / 1e5, r: s.r / 1e5, b: s.b / 1e5 };
  const fx = f.flipH ? { a: c.r, b: c.l } : { a: c.l, b: c.r };
  const fy = f.flipV ? { a: c.b, b: c.t } : { a: c.t, b: c.b };
  const w = h.rect.w, hh = h.rect.h;
  const fW = w / Math.max(1e-3, 1 - fx.a - fx.b), fH = hh / Math.max(1e-3, 1 - fy.a - fy.b);
  return { L: -w / 2, R: w / 2, T: -hh / 2, B: hh / 2, fL: -w / 2 - fx.a * fW, fT: -hh / 2 - fy.a * fH, fW, fH };
}
function cropHandle(o) {
  const h = activeHandle(o);
  if (o.crop === null || !h || h.id !== o.crop) {
    o.crop = null;
    return null;
  }
  return h;
}
function cropHit(o, e) {
  const h = cropHandle(o);
  const f = h && formatNow(o, h);
  const cv = h && elOf(o).canvases[h.page];
  if (!h || !f || !cv) return null;
  const r = cv.getBoundingClientRect(), s = scaleOf(o);
  const a = -h.rot * Math.PI / 180;
  const dx = e.clientX - (r.left + (h.rect.x + h.rect.w / 2) * s), dy = e.clientY - (r.top + (h.rect.y + h.rect.h / 2) * s);
  const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / s, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / s;
  const g = cropGeom(h, f);
  const tol = 9 * dprOf() / s;
  const xs = { w: g.L, c: 0, e: g.R }, ys = { n: g.T, c: 0, s: g.B };
  for (const hn of FLOAT_HANDLES) {
    const hx = xs[hn.includes("w") ? "w" : hn.includes("e") ? "e" : "c"], hy = ys[hn.includes("n") ? "n" : hn.includes("s") ? "s" : "c"];
    if (Math.abs(lx - hx) <= tol && Math.abs(ly - hy) <= tol) return hn;
  }
  const inFull = lx >= g.fL && lx <= g.fL + g.fW && ly >= g.fT && ly <= g.fT + g.fH;
  const inFrame = lx >= g.L && lx <= g.R && ly >= g.T && ly <= g.B;
  return inFull || inFrame ? "pan" : null;
}
function startCropDrag(o, e, handle) {
  const h = cropHandle(o);
  const f = h && formatNow(o, h);
  if (!h || !f) return;
  e.preventDefault();
  const c2 = cstate(o.ed);
  edit(c2, { t: "liveBegin" }, "cropBegin");
  let frame = 0;
  const s = scaleOf(o);
  const g0 = cropGeom(h, f);
  const rot = h.rot;
  const sx = e.clientX, sy = e.clientY;
  const MIN = 120;
  let moved = false;
  const R0 = Math.round;
  let crop = { l: 0, t: 0, r: 0, b: 0 };
  let last = { L: g0.L, R: g0.R, T: g0.T, B: g0.B };
  const move = (ev) => {
    if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) <= 2) return;
    moved = true;
    const rx = (ev.clientX - sx) / s, ry = (ev.clientY - sy) / s;
    const ar = -rot * Math.PI / 180;
    const dx = rx * Math.cos(ar) - ry * Math.sin(ar), dy = rx * Math.sin(ar) + ry * Math.cos(ar);
    let { L, R, T, B, fL, fT } = g0;
    if (handle === "pan") {
      fL += dx;
      fT += dy;
    } else {
      if (handle.includes("w")) L = Math.min(R - MIN, L + dx);
      if (handle.includes("e")) R = Math.max(L + MIN, R + dx);
      if (handle.includes("n")) T = Math.min(B - MIN, T + dy);
      if (handle.includes("s")) B = Math.max(T + MIN, B + dy);
    }
    const dl = (L - fL) / g0.fW, dr = (fL + g0.fW - R) / g0.fW, dt = (T - fT) / g0.fH, db = (fT + g0.fH - B) / g0.fH;
    crop = { l: f.flipH ? dr : dl, r: f.flipH ? dl : dr, t: f.flipV ? db : dt, b: f.flipV ? dt : db };
    last = { L, R, T, B };
    o.drag = { page: h.page, rect: { x: h.rect.x + h.rect.w / 2 + L, y: h.rect.y + h.rect.h / 2 + T, w: R - L, h: B - T }, rot, ghost: false };
    o.liveCrop = { ...crop };
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      edit(c2, liveForm(), "cropLive");
    });
  };
  const liveForm = () => {
    const w = R0(last.R - last.L), hh = R0(last.B - last.T);
    const a = rot * Math.PI / 180, cxl = (last.L + last.R) / 2, cyl = (last.T + last.B) / 2;
    const cx = cxl * Math.cos(a) - cyl * Math.sin(a), cy = cxl * Math.sin(a) + cyl * Math.cos(a);
    const nx = h.rect.x + R0(h.rect.w / 2 + cx - (last.R - last.L) / 2), ny = h.rect.y + R0(h.rect.h / 2 + cy - (last.B - last.T) / 2);
    return { t: "liveSet", crop: [crop.l, crop.t, crop.r, crop.b], size: [w, hh], ...!h.inline && !f.inline ? { pageAt: [nx, ny] } : {} };
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    cancelAnimationFrame(frame);
    frame = 0;
    o.drag = null;
    o.liveCrop = null;
    if (!moved) {
      edit(c2, { t: "liveCancel" }, "cropCancel");
      o.api.paint();
      return;
    }
    const w = Math.round(last.R - last.L), hh = Math.round(last.B - last.T);
    const a = rot * Math.PI / 180, cxl = (last.L + last.R) / 2, cyl = (last.T + last.B) / 2;
    const cx = cxl * Math.cos(a) - cyl * Math.sin(a), cy = cxl * Math.sin(a) + cyl * Math.cos(a);
    const nx = h.rect.x + Math.round(h.rect.w / 2 + cx - (last.R - last.L) / 2), ny = h.rect.y + Math.round(h.rect.h / 2 + cy - (last.B - last.T) / 2);
    const pos = h.frame && !h.inline && !f.inline ? { at: [nx, ny], frame: h.frame } : {};
    edit(c2, { t: "liveEnd", commit: { t: "commitDrag", srcRect: [crop.l, crop.t, crop.r, crop.b], size: [w, hh], ...pos } }, "cropDrag");
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}
function drawMouseDown(o, e) {
  const dm = o.mode?.t === "draw" ? o.mode : null;
  if (!dm || e.button !== 0) return false;
  const el = elOf(o);
  const s = scaleOf(o);
  const page = el.canvases.findIndex((c) => {
    const r = c.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  });
  if (page < 0) {
    cancelDraw(o);
    return true;
  }
  e.preventDefault();
  const cr = el.canvases[page].getBoundingClientRect();
  const at = (ev) => ({ x: (ev.clientX - cr.left) / s, y: (ev.clientY - cr.top) / s });
  const p0 = at(e);
  let p1 = p0;
  const anchor = o.api.session && o.api.dl ? o.api.session.hitTest(o.api.dl.inner, page, p0.x, p0.y) : null;
  const show = () => {
    o.drag = { page, rect: { x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), w: Math.abs(p1.x - p0.x), h: Math.abs(p1.y - p0.y) }, rot: 0 };
    o.api.paint();
  };
  show();
  const move = (ev) => {
    p1 = at(ev);
    show();
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    o.drag = null;
    o.mode = null;
    el.style.cursor = "";
    let x2 = Math.min(p0.x, p1.x), y = Math.min(p0.y, p1.y), w = Math.abs(p1.x - p0.x), h = Math.abs(p1.y - p0.y);
    if (w < 60 && h < 60) {
      w = 1440;
      h = 1440;
      x2 = p0.x;
      y = p0.y;
    }
    const before = new Set((objectsInBox(o)?.floats ?? []).map((f) => f.id));
    const ok = cmd(o, { t: "drawing", v: { t: "createDrawnTextbox", page, rect: { x: x2, y, w, h }, ...dm.vertical ? { vertical: true } : {}, ...anchor ? { anchorPara: anchor.para } : {}, lang: uiLang(o.ed.el) } }, "createDrawnTextbox");
    const now2 = ok ? (objectsInBox(o)?.floats ?? []).find((f) => !before.has(f.id)) : void 0;
    if (now2?.frame) cmd(o, { t: "drawing", v: { t: "placeAt", frame: now2.frame, x: x2, y } }, "placeAt");
    el.chromeSync?.();
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
  return true;
}
function cancelDraw(o) {
  if (o.mode?.t !== "draw") return;
  o.mode = null;
  elOf(o).style.cursor = "";
  o.api?.paint();
  elOf(o).chromeSync?.();
}
function linkMouseDown(o, e) {
  if (o.mode?.t !== "link" || e.button !== 0) return false;
  e.preventDefault();
  const box = hitTextbox(o, e);
  const hit = (box && floatOfBox(o, box)) ?? hitFloat(o, e, "textbox");
  o.mode = null;
  const el = elOf(o);
  el.style.cursor = "";
  if (hit) {
    if (hit.key === void 0) el.dispatchEvent(new CustomEvent("uw-blocked", { detail: { reason: "linkTarget" } }));
    else {
      const ok = cmd(o, { t: "drawing", v: { t: "linkTextboxTo", key: hit.key } }, "linkTextboxTo");
      void ok;
    }
  }
  el.chromeSync?.();
  return true;
}
var a2Hooks = /* @__PURE__ */ new WeakMap();
function onPointerFirst(o, e) {
  if (!o.api?.session) return false;
  if (jobsBusy(o.api)) {
    e.preventDefault();
    return true;
  }
  const el = elOf(o);
  if (e.button !== 0 || el.protectedMode) return false;
  const a2 = a2Hooks.get(o);
  if (a2?.first(e)) return true;
  if (drawMouseDown(o, e) || linkMouseDown(o, e)) {
    el.focusEditor();
    return true;
  }
  if (a2?.wrap(e)) {
    el.focusEditor();
    return true;
  }
  if (o.crop !== null) {
    const ch2 = cropHit(o, e);
    if (ch2) {
      el.focusEditor();
      startCropDrag(o, e, ch2);
      return true;
    }
    endCrop(o);
  }
  const hn = handleAt(o, e);
  if (hn) {
    el.focusEditor();
    startFloatDrag(o, e, hn === "rot" ? "rotate" : "resize", hn);
    return true;
  }
  return false;
}
function onPointer(o, e) {
  if (!o.api?.session || jobsBusy(o.api)) return false;
  const el = elOf(o);
  if (e.button === 0 && !el.protectedMode) {
    const v = objects(o);
    if (!v) return false;
    if (v.scope === "tb") {
      const ab = activeHandle(o);
      if (ab && onBorder(o, e, ab)) {
        el.focusEditor();
        startFloatDrag(o, e, "move", "");
        return true;
      }
      return false;
    }
    let tb = hitTextbox(o, e);
    const img = tb ? hitFloat(o, e, "image") : null;
    if (tb && img && img.rect.w * img.rect.h < tb.rect.w * tb.rect.h) tb = null;
    if (tb && onBorder(o, e, tb)) {
      const fh2 = floatOfBox(o, tb);
      if (fh2) selectHandle(o, fh2);
      el.focusEditor();
      startFloatDrag(o, e, "move", "");
      el.onSelectionChange?.();
      el.chromeSync?.();
      return true;
    }
    if (tb) return false;
    const fh = img ?? hitFloat(o, e) ?? hitInline(o, e);
    if (fh) {
      const v0 = objects(o);
      const already = !!v0 && v0.sel[0] === fh.id && v0.sel.length === 1;
      selectHandle(o, fh);
      if (fh.inline && already) {
        o.api.paint();
        o.ed.positionProxy?.();
        el.onSelectionChange?.();
        el.chromeSync?.();
      }
      el.focusEditor();
      startFloatDrag(o, e, "move", "");
      el.onSelectionChange?.();
      el.chromeSync?.();
      return true;
    }
    deselect(o);
    return false;
  }
  if (e.button === 2) {
    const v = objects(o);
    if (!v || v.scope === "tb") return false;
    const f2 = hitFloat(o, e);
    const ph = (f2 && f2.kind !== "textbox" ? f2 : null) ?? hitInline(o, e);
    if (ph) {
      selectHandle(o, ph);
      el.focusEditor();
      return true;
    }
  }
  return false;
}
function onKey(o, e) {
  if (!o.api?.session) return false;
  const el = elOf(o);
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  const done2 = () => {
    e.preventDefault();
    return true;
  };
  if (jobsBusy(o.api)) return done2();
  if (k === "Escape" && o.mode) {
    if (o.mode.t === "draw") cancelDraw(o);
    else {
      o.mode = null;
      el.style.cursor = "";
      el.chromeSync?.();
    }
    return done2();
  }
  if (el.view === "read") {
    if (k === "ArrowRight" || k === "PageDown") {
      e.preventDefault();
      el.nudgeRead?.call(el, 1);
    } else if (k === "ArrowLeft" || k === "PageUp") {
      e.preventDefault();
      el.nudgeRead?.call(el, -1);
    }
    return false;
  }
  const v = objects(o);
  if (k === "Escape" && v?.scope === "tb" && v.box !== null) {
    const box = v.box;
    queueMicrotask(() => {
      const now2 = objects(o);
      const f = now2 && now2.scope !== "tb" ? now2.floats.find((x2) => x2.id === box) : void 0;
      if (f) {
        cmd(o, { t: "drawing", v: { t: "selectObject", index: f.i } }, "selectObject");
        el.chromeSync?.();
      }
    });
    return false;
  }
  const sel = v && v.scope !== "tb" ? selectedHandle(o) : null;
  if (a2Hooks.get(o)?.key(e)) return true;
  if (sel) {
    if (sel.kind === "textbox" && k.length === 1 && !ctrl && !e.altKey) return false;
    if ((k === "Escape" || k === "Enter") && o.crop !== null) {
      endCrop(o);
      return done2();
    }
    if (k === "Escape") {
      cmd(o, { t: "drawing", v: { t: "selectObject" } }, "selectObject");
      if (sel.inline) {
        const { anchor, focus } = el.selection;
        const end = anchor.para > focus.para || anchor.para === focus.para && anchor.offset > focus.offset ? anchor : focus;
        el.setSelection(end, end);
      }
      el.chromeSync?.();
      return done2();
    }
    if ((k === "Delete" || k === "Backspace") && !ctrl) {
      if (!o.api.locked()) {
        const all = selectedHandles(o);
        for (let i2 = 0; i2 < Math.max(1, all.length); i2++) {
          const cur = selectedHandle(o);
          if (!cur) break;
          cmd(o, cur.kind === "image" ? { t: "picture", v: { $t: "deleteSelectedImage" } } : { t: "drawing", v: { t: "deleteSelectedShape" } }, "deleteSelectedFloats");
        }
      }
      return done2();
    }
    if (!sel.inline && (k === "ArrowUp" || k === "ArrowDown" || !ctrl && (k === "ArrowLeft" || k === "ArrowRight"))) {
      e.preventDefault();
      if (o.api.locked()) return true;
      const step = e.ctrlKey ? 15 : 90;
      nudge(o, k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0, k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0);
      return true;
    }
  }
  if (k === "Enter" && ctrl && !e.altKey) {
    const c = storyCtx(o);
    if (c && (outerCtx(c.ctx).kind === "note" || c.ctx.kind === "cell" && e.shiftKey && !c.locked)) return false;
    e.preventDefault();
    if (e.shiftKey) el.insertColumnBreak();
    else el.insertPageBreak();
    return true;
  }
  return false;
}
function onHover(o, e) {
  if (!o.api?.session || o.drag && o.mode?.t !== "draw") return;
  const a2 = a2Hooks.get(o);
  if (a2?.wrapHover(e)) return;
  const el = elOf(o);
  if (o.crop !== null) {
    const ch2 = cropHit(o, e);
    if (ch2) {
      el.style.cursor = ch2 === "pan" ? "move" : cursorForHandle(ch2, activeHandle(o)?.rot ?? 0);
      return;
    }
  }
  const hn = handleAt(o, e);
  if (hn) {
    el.style.cursor = cursorForHandle(hn, activeHandle(o)?.rot ?? 0);
    return;
  }
  if (objects(o)?.scope !== "tb" && hitFloat(o, e)) {
    el.style.cursor = "move";
    return;
  }
  if (a2?.tableHover(e)) return;
  if (el.style.cursor === "move" || el.style.cursor.endsWith("-resize") || el.style.cursor === "grab") el.style.cursor = "";
}
function hideTextSelection(o) {
  const v = objects(o);
  const id = v?.sel[0];
  return id !== void 0 && !!v && v.scope !== "tb" && v.inline.some((p) => p.id === id);
}
function paintPage(o, ctx, page, scale) {
  const el = elOf(o);
  if (el.view === "read") return;
  const dpr = dprOf();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  try {
    const h = activeHandle(o);
    if (h && h.page === page) {
      const crop0 = o.crop !== null && h.id === o.crop && h.kind === "image" ? formatNow(o, h) : null;
      const lc2 = o.liveCrop;
      const crop = crop0 && lc2 ? { ...crop0, srcRect: { l: lc2.l * 1e5, t: lc2.t * 1e5, r: lc2.r * 1e5, b: lc2.b * 1e5 } } : crop0;
      if (crop) paintCrop(o, ctx, h, crop, scale, dpr);
      else if (!a2Hooks.get(o)?.paintHandle(h, ctx, scale, dpr)) paintHandles(ctx, h, scale, dpr, h.kind === "image" && !h.editing || h.editable);
    }
    const g = o.drag;
    if (g && g.page === page && g.ghost !== false) {
      ctx.save();
      ctx.translate((g.rect.x + g.rect.w / 2) * scale, (g.rect.y + g.rect.h / 2) * scale);
      if (g.rot) ctx.rotate(g.rot * Math.PI / 180);
      ctx.strokeStyle = "#2b579a";
      ctx.lineWidth = Math.max(1, dpr);
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeRect(-g.rect.w / 2 * scale, -g.rect.h / 2 * scale, g.rect.w * scale, g.rect.h * scale);
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }
}
function paintHandles(ctx, h, scale, dpr, round) {
  const w = h.rect.w * scale, hh = h.rect.h * scale;
  const cx = h.rect.x * scale + w / 2, cy = h.rect.y * scale + hh / 2;
  ctx.save();
  ctx.translate(cx, cy);
  if (h.rot) ctx.rotate(h.rot * Math.PI / 180);
  ctx.strokeStyle = "#2b579a";
  if (h.editing) ctx.setLineDash([4, 3]);
  ctx.lineWidth = Math.max(1, dpr);
  ctx.strokeRect(-w / 2, -hh / 2, w, hh);
  ctx.setLineDash([]);
  const hs = 6 * dpr;
  const pts = [[-w / 2, -hh / 2], [0, -hh / 2], [w / 2, -hh / 2], [w / 2, 0], [w / 2, hh / 2], [0, hh / 2], [-w / 2, hh / 2], [-w / 2, 0]];
  ctx.fillStyle = "#ffffff";
  for (const [px, py] of pts) {
    if (round) {
      ctx.beginPath();
      ctx.arc(px, py, hs / 2 + 0.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(px - hs / 2, py - hs / 2, hs, hs);
      ctx.strokeRect(px - hs / 2, py - hs / 2, hs, hs);
    }
  }
  if (round) {
    const gy = -hh / 2 - ROT_HANDLE_GAP * dpr;
    const r = 5 * dpr;
    ctx.beginPath();
    ctx.arc(0, gy, r, -Math.PI * 0.15, Math.PI * 1.55);
    ctx.lineWidth = 1.6 * dpr;
    ctx.stroke();
    const ex = r * Math.cos(-Math.PI * 0.15), ey = gy + r * Math.sin(-Math.PI * 0.15);
    ctx.beginPath();
    ctx.moveTo(ex - 3 * dpr, ey - 2.5 * dpr);
    ctx.lineTo(ex + 0.8 * dpr, ey + 0.5 * dpr);
    ctx.lineTo(ex + 2.5 * dpr, ey - 3.5 * dpr);
    ctx.stroke();
  }
  ctx.restore();
}
function paintCrop(o, ctx, h, f, scale, dpr) {
  const g = cropGeom(h, f);
  const s = (v) => v * scale;
  ctx.save();
  ctx.translate(s(h.rect.x + h.rect.w / 2), s(h.rect.y + h.rect.h / 2));
  if (h.rot) ctx.rotate(h.rot * Math.PI / 180);
  const bmp = bitmapOf(o, h);
  if (bmp) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(s(g.fL), s(g.fT), s(g.fW), s(g.fH));
    ctx.rect(s(g.L), s(g.T), s(g.R - g.L), s(g.B - g.T));
    ctx.clip("evenodd");
    ctx.globalAlpha = 0.45;
    ctx.translate(s(g.fL + g.fW / 2), s(g.fT + g.fH / 2));
    ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
    ctx.drawImage(bmp, -s(g.fW) / 2, -s(g.fH) / 2, s(g.fW), s(g.fH));
    ctx.restore();
  }
  ctx.lineWidth = Math.max(1, dpr);
  ctx.strokeStyle = "#7f7f7f";
  ctx.strokeRect(s(g.fL), s(g.fT), s(g.fW), s(g.fH));
  ctx.strokeStyle = "#2b579a";
  ctx.strokeRect(s(g.L), s(g.T), s(g.R - g.L), s(g.B - g.T));
  const len2 = 12 * dpr, th = 4 * dpr;
  const L = s(g.L), R = s(g.R), T = s(g.T), B = s(g.B), mx = (L + R) / 2, my = (T + B) / 2;
  const bars = [
    [L, T, len2, th],
    [L, T, th, len2],
    [R - len2, T, len2, th],
    [R - th, T, th, len2],
    [L, B - th, len2, th],
    [L, B - len2, th, len2],
    [R - len2, B - th, len2, th],
    [R - th, B - len2, th, len2],
    [mx - len2 / 2, T, len2, th],
    [mx - len2 / 2, B - th, len2, th],
    [L, my - len2 / 2, th, len2],
    [R - th, my - len2 / 2, th, len2]
  ];
  ctx.fillStyle = "#ffffff";
  for (const [x2, y, w, hh] of bars) ctx.fillRect(x2 - dpr, y - dpr, w + 2 * dpr, hh + 2 * dpr);
  ctx.fillStyle = "#000000";
  for (const [x2, y, w, hh] of bars) ctx.fillRect(x2, y, w, hh);
  ctx.restore();
}
function endCrop(o) {
  if (o.crop === null) return;
  o.crop = null;
  o.api?.paint();
  elOf(o).chromeSync?.();
}
function modeHandlers(o) {
  const h = {
    startImageCrop: () => {
      const s = selectedHandle(o);
      if (!s || s.kind !== "image" || !o.api?.session || o.api.locked()) return;
      o.crop = s.id;
      o.api.paint();
      elOf(o).chromeSync?.();
    },
    endImageCrop: () => endCrop(o),
    croppingImage: () => !!cropHandle(o),
    drawTextbox: (vertical = false) => {
      const el = elOf(o);
      if (!o.api?.session || o.api.locked() || el.view !== "print") return;
      deselect(o);
      o.mode = { t: "draw", vertical };
      el.style.cursor = "crosshair";
      el.chromeSync?.();
    },
    drawingTextbox: () => o.mode?.t === "draw",
    cancelDrawTextbox: () => cancelDraw(o),
    createTextboxLink: () => {
      const st = o.api?.session?.query({ t: "selectedObjectState" });
      if (!st?.value || st.value.kind !== "textbox" || st.value.linkNext || o.api.locked()) return false;
      o.mode = { t: "link" };
      const el = elOf(o);
      el.style.cursor = "copy";
      el.chromeSync?.();
      return true;
    },
    linkingTextbox: () => o.mode?.t === "link",
    cancelTextboxLink: () => {
      if (o.mode?.t !== "link") return;
      o.mode = null;
      const el = elOf(o);
      el.style.cursor = "";
      el.chromeSync?.();
    }
  };
  return h;
}

// src/rust-engine-objects.ts
var hooked = /* @__PURE__ */ new WeakSet();
function objectsHandlers(ed) {
  const o = stateOf(ed);
  if (o.api && !hooked.has(ed) && ed.hooks) {
    hooked.add(ed);
    ed.hooks.pointer.unshift((e) => onPointer(o, e));
    ed.hooks.key.unshift((e) => onKey(o, e));
    const hk = ed.hooks;
    (hk.overlay ?? hk.paint).push(Object.assign((ctx, page, scale) => paintPage(o, ctx, page, scale), { front: "O" }));
    hk.hideSelection?.push(() => hideTextSelection(o));
    ed.hooks.adopt.push(() => {
      o.cache = null;
      o.crop = null;
      o.mode = null;
      o.drag = null;
      for (const b of o.bitmaps.values()) if (b !== "loading") b.close();
      o.bitmaps.clear();
    });
    const el = ed.el;
    el.addEventListener("mousemove", (e) => onHover(o, e));
  }
  const all = { ...pageHandlers(o), ...picturesHandlers(o), ...modeHandlers(o) };
  for (const [k, f] of Object.entries(all)) {
    all[k] = (...a) => {
      if (o.api?.session) return f(...a);
      try {
        const r = f(...a);
        return r instanceof Promise ? r.catch(() => void 0) : r;
      } catch {
        return void 0;
      }
    };
  }
  return all;
}
function objectsPointerFirst(ed, e) {
  return onPointerFirst(stateOf(ed), e);
}
function objectsAfterCanvases(ed) {
  afterCanvases(stateOf(ed));
}
function objectsJobs(ed, o, what) {
  const s = stateOf(ed);
  if (!s.api || o.t !== "jobs") return false;
  void runJobs(s.api, o, what, true);
  return true;
}
async function objectsPasteImage(ed, file, plain) {
  const s = stateOf(ed);
  const session2 = s.api?.session;
  if (!session2 || s.api.locked()) return;
  const ext = { "image/jpeg": "jpeg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp" }[file.type] ?? "png";
  const data = new Uint8Array(await file.arrayBuffer());
  const out = session2.command({ t: "clipboard", v: { t: "pasteData", text: "", image: { ext, data }, rich: "withRich", ...plain ? { mode: "text" } : {}, layout: {} } });
  if (out?.t === "jobs") await runJobs(s.api, out, "paste", false);
  else s.api.apply(out, "paste");
}

// src/paste-html.ts
function fragmentOf(html) {
  const a = html.indexOf("<!--StartFragment-->"), b = html.indexOf("<!--EndFragment-->");
  return a >= 0 && b > a ? html.slice(a + 20, b) : html;
}

// src/rust-review-core.ts
var PX_PER_TWIP4 = 96 / 1440;
function apiOf(ed) {
  const f = ed.frontApi;
  return typeof f === "function" ? f.call(ed) : null;
}
var Ctx = class {
  constructor(ed, api) {
    this.ed = ed;
    this.api = api;
  }
  ed;
  api;
  get s() {
    return this.api?.session ?? null;
  }
  get dl() {
    return this.api?.dl ?? null;
  }
  get el() {
    return this.api?.el ?? null;
  }
  /** Uma consulta da sessão: `v` quando a resposta tem um valor, senão o objeto sem `t` (ou null sem sessão). */
  q(op) {
    const s = this.s;
    if (!s) return null;
    try {
      const a = s.query(op);
      if ("v" in a) return a["v"];
      const { t: _t, ...rest } = a;
      return rest;
    } catch (e) {
      this.api?.warnOnce(`query:${op.t}`, `[universal-write] engine="rust": query ${op.t} failed`, e);
      return null;
    }
  }
  /** Executa um comando e aplica a resposta; devolve a resposta (para o valor de retorno do TS). */
  run(cmd2, what) {
    const s = this.s;
    if (!s || !this.api) return null;
    const o = s.command(cmd2);
    this.api.apply(o, what);
    return o;
  }
  /** Executa um comando SEM aplicar (consultas de duas fases: `pasteSpecialFormats`). */
  raw(cmd2) {
    return this.s?.command(cmd2) ?? null;
  }
  locked() {
    return !this.api || this.api.locked();
  }
};
function changed(o) {
  return !!o && o.t === "done" && (o.stories.length > 0 || !!o.formatting || o.events.length > 0);
}
var pageCache = /* @__PURE__ */ new WeakMap();
var paraCache = /* @__PURE__ */ new WeakMap();
function pageLines(c, page) {
  const s = c.s, dl = c.dl;
  if (!s || !dl) return [];
  let m = pageCache.get(dl);
  if (!m) {
    m = /* @__PURE__ */ new Map();
    pageCache.set(dl, m);
  }
  let v = m.get(page);
  if (!v) {
    try {
      v = s.pageLines(dl.inner, page);
    } catch {
      v = [];
    }
    m.set(page, v);
  }
  return v;
}
function paraLines(c, para) {
  const s = c.s, dl = c.dl;
  if (!s || !dl) return [];
  let m = paraCache.get(dl);
  if (!m) {
    m = /* @__PURE__ */ new Map();
    paraCache.set(dl, m);
  }
  let v = m.get(para);
  if (!v) {
    try {
      v = s.paraLines(dl.inner, para);
    } catch {
      v = [];
    }
    m.set(para, v);
  }
  return v;
}
var storyCache = /* @__PURE__ */ new WeakMap();
function storyLines(c, page, fallback = "pt-BR") {
  const s = c.s, dl = c.dl;
  if (!s || !dl || typeof s.storyLines !== "function") return [];
  let m = storyCache.get(dl);
  if (!m) {
    m = /* @__PURE__ */ new Map();
    storyCache.set(dl, m);
  }
  const k = `${page}|${fallback}`;
  let v = m.get(k);
  if (!v) {
    let r;
    try {
      r = s.storyLines(dl.inner, page, fallback);
    } catch {
      r = { lines: [], paras: [] };
    }
    const paras = r.paras.map((p) => {
      let acc = 0;
      return { ...p, runs: p.runs.map((x2) => {
        const a = acc;
        acc += x2.n;
        return { ...x2, a, z: acc };
      }) };
    });
    v = r.lines.map((l) => {
      const p = paras[l.p];
      return { para: -1, page, x: l.x, y: l.y, height: l.height, baseline: l.baseline, width: l.width, start: l.start, end: l.end, ...l.xf ? { xf: l.xf } : {}, o: l.o, cx: l.cx, cw: l.cw, kind: l.kind, key: p.key, text: p.text, runs: p.runs, bm: p.bm, desc: l.desc };
    });
    m.set(k, v);
  }
  return v;
}
function searchLocKey(loc) {
  if (loc.t === "cell") return `c${loc.anchor ?? 0}/${(loc.hops ?? []).map((h) => `${h.row}.${h.col}.${h.block ?? ""}`).join("/")}|${loc.para ?? 0}`;
  return `b${loc.para ?? 0}`;
}
function charExtent(l, a, b) {
  let x1 = Infinity, x2 = -Infinity;
  for (let i2 = 0; i2 < l.o.length; i2++) {
    const o = l.o[i2];
    if (o < a || o >= b) continue;
    x1 = Math.min(x1, l.cx[i2]);
    x2 = Math.max(x2, l.cx[i2] + l.cw[i2]);
  }
  return x2 > x1 ? [x1, x2] : null;
}
function onLine(ctx, l, draw) {
  if (l.xf) {
    ctx.save();
    ctx.transform(l.xf[0], l.xf[1], l.xf[2], l.xf[3], l.xf[4], l.xf[5]);
    draw();
    ctx.restore();
  } else draw();
}
function linePx(el, l) {
  const canvas = el.canvases[l.page];
  if (!canvas) return null;
  const scale = PX_PER_TWIP4 * el.zoom;
  return { topPx: canvas.offsetTop + l.y * scale, heightPx: l.height * scale, page: l.page };
}
function scrollToPos(c, at, fraction = 1 / 3) {
  const el = c.el;
  if (!el) return;
  const lines = paraLines(c, at.para);
  const l = lines.find((x2) => at.offset >= x2.start && at.offset <= x2.end) ?? lines[0];
  const px = l ? linePx(el, l) : null;
  if (!px) return;
  el.animateScrollTo(Math.max(0, px.topPx - (el.clientHeight || 900) * fraction));
}
var SEL_FILL = "rgba(58,114,196,0.35)";
var storiesCache = /* @__PURE__ */ new WeakMap();
function storyCtx2(c) {
  const api = c.api, s = c.s;
  if (!api || !s) return null;
  const mod2 = api.module;
  if (!mod2) return null;
  let sb = storiesCache.get(mod2);
  if (sb === void 0) {
    try {
      sb = bindStories(mod2.exports, mod2.binding);
    } catch {
      sb = null;
    }
    storiesCache.set(mod2, sb);
  }
  if (!sb) return null;
  try {
    return sb.storyContext(s).ctx;
  } catch {
    return null;
  }
}
function outerCtx2(x2) {
  return x2 && x2.kind === "textbox" ? outerCtx2(x2.outer) : x2;
}
function toBody(c, what) {
  const exit = (kind, t) => {
    if (storyCtx2(c)?.kind === kind) c.run({ t: "context", v: { t } }, what);
  };
  exit("note", "exitNote");
  exit("textbox", "exitTextbox");
  exit("hf", "exitHeaderFooter");
  exit("cell", "exitCell");
}

// src/rust-completion-lists.ts
function shellFonts(c) {
  const el = c.ed?.el;
  if (!el) return;
  const apply2 = Object.getPrototypeOf(el).applyResolvedFont;
  if (typeof apply2 !== "function") return;
  const rs = c.ed.rs;
  const fams = /* @__PURE__ */ new Set([...rs?.pushedFamilies?.() ?? [], ...(c.api?.dl?.tables.faces ?? []).map((x2) => x2.family)]);
  for (const f of fams) apply2.call(el, f);
}
var wireLevel = (l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== void 0));
var wireLevels = (ls) => (ls ?? []).map(wireLevel);
function imageSize(b) {
  if (b.length > 24 && b[0] === 137 && b[1] === 80) return { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 };
  if (b.length > 10 && b[0] === 71 && b[1] === 73) return { w: b[6] | b[7] << 8, h: b[8] | b[9] << 8 };
  if (b[0] === 255 && b[1] === 216) {
    for (let i2 = 2; i2 + 9 < b.length; ) {
      if (b[i2] !== 255) {
        i2++;
        continue;
      }
      const m = b[i2 + 1], len2 = b[i2 + 2] << 8 | b[i2 + 3];
      if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) return { h: b[i2 + 5] << 8 | b[i2 + 6], w: b[i2 + 7] << 8 | b[i2 + 8] };
      i2 += 2 + len2;
    }
  }
  return null;
}
function list(c, v, what) {
  if (locked2(c)) return;
  command(c, { t: "list", v }, what);
}
function listsHandlers(ed) {
  const c = cstate(ed);
  const info = () => ask(c, "listInfo", (b, s) => b.listInfo(s));
  const h = {
    listInfo: () => {
      const i2 = info();
      if (!i2) return null;
      const { canContinue: _c, ...rest } = i2;
      return rest;
    },
    documentLists: () => ask(c, "documentLists", (b, s) => b.documentLists(s)) ?? [],
    listStylesInDocument: () => ask(c, "listStyles", (b, s) => b.listStyles(s)) ?? [],
    numberingValueInfo: () => ask(c, "numberingValue", (b, s) => b.numberingValue(s)),
    listLibrary: ((kind) => ask(c, "listLibrary", (b, s) => b.listLibrary(s, kind)) ?? []),
    markerPreview: ((text, font) => {
      shellFonts(c);
      return through(c, "shellMarkerPreview", [text, font]);
    }),
    applyListLibrary: ((kind, index) => list(c, { t: "applyListLibrary", bullet: kind === "bullet", ...index === null || index === void 0 ? {} : { index } }, "applyListLibrary")),
    applyMultilevelLibrary: ((index) => list(c, { t: "applyMultilevelLibrary", ...index === null || index === void 0 ? {} : { index } }, "applyMultilevelLibrary")),
    applyListLevels: ((levels) => {
      if (levels?.length) list(c, { t: "applyListLevels", levels: wireLevels(levels) }, "applyListLevels");
    }),
    setListLevel: ((ilvl) => list(c, { t: "setListLevel", ilvl }, "setListLevel")),
    restartNumbering: ((start) => list(c, { t: "restartNumbering", ...start === void 0 ? {} : { start } }, "restartNumbering")),
    continueNumbering: () => {
      if (locked2(c)) return false;
      const can = !!info()?.canContinue;
      if (!can) return false;
      list(c, { t: "continueNumbering" }, "continueNumbering");
      return true;
    },
    setNumberingValue: ((o) => list(c, { t: "setNumberingValue", newList: o?.mode === "new", ...o?.value === void 0 ? {} : { value: o.value } }, "setNumberingValue")),
    defineListLevel: ((o) => {
      if (!o) return;
      const { picture: pic, ...rest } = o;
      if (pic) {
        if (locked2(c)) return;
        const px = imageSize(pic.data);
        const out = ask(c, "defineListLevelPicture", (b, s) => b.defineListLevelPicture(s, wireLevel(rest), {
          data: new Uint8Array(pic.data),
          ext: pic.ext,
          wPt: (px?.w ?? 96) * 0.75,
          hPt: (px?.h ?? 96) * 0.75,
          name: pic.name ?? "bullet"
        }));
        if (out) c.api.apply(out, "defineListLevel");
        return;
      }
      list(c, { t: "defineListLevel", format: wireLevel(rest) }, "defineListLevel");
    }),
    defineMultilevelList: ((levels, o = {}) => list(c, { t: "defineMultilevelList", levels: wireLevels(levels), ...o?.applyTo === "forward" ? { forward: true } : {} }, "defineMultilevelList")),
    createListStyle: ((name, levels = [], o = {}) => {
      if (locked2(c) || !(name ?? "").trim()) return void 0;
      const before = new Set((ask(c, "listStyles", (b, s) => b.listStyles(s)) ?? []).map((x2) => x2.id));
      list(c, { t: "createListStyle", name, levels: wireLevels(levels), ...o?.apply === false ? {} : { apply: true } }, "createListStyle");
      return (ask(c, "listStyles", (b, s) => b.listStyles(s)) ?? []).find((x2) => !before.has(x2.id))?.id;
    }),
    applyListStyle: ((styleId) => list(c, { t: "applyListStyle", styleId }, "applyListStyle")),
    modifyListStyle: ((styleId, levels) => list(c, { t: "modifyListStyle", styleId, levels: wireLevels(levels) }, "modifyListStyle"))
  };
  return h;
}

// src/rust-completion-objects.ts
var elOf2 = (c) => c.ed.el;
function wrapPoints(c) {
  const pts = (elOf2(c).selectedImage()?.format?.polygon?.pts ?? DEFAULT_WRAP_POLYGON).map(([x2, y]) => [x2, y]);
  const a = pts[0], b = pts[pts.length - 1];
  if (pts.length > 1 && a && b && a[0] === b[0] && a[1] === b[1]) pts.pop();
  return pts;
}
function wrapHandle(c) {
  if (c.wrap === null) return null;
  const h = selectedHandle(c.o);
  if (!h || h.id !== c.wrap || h.kind !== "image") {
    c.wrap = null;
    c.wrapLive = null;
    return null;
  }
  return h;
}
function wrapLocal(c, e, h) {
  const el = elOf2(c);
  const cv = el.canvases[h.page];
  if (!cv) return null;
  const r = cv.getBoundingClientRect(), scale = PX_PER_TWIP3 * el.zoom;
  const a = -(h.rot ?? 0) * Math.PI / 180;
  const dx = e.clientX - (r.left + (h.rect.x + h.rect.w / 2) * scale), dy = e.clientY - (r.top + (h.rect.y + h.rect.h / 2) * scale);
  const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / scale + h.rect.w / 2, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / scale + h.rect.h / 2;
  return { u: lx / h.rect.w * 21600, v: ly / h.rect.h * 21600, scale };
}
function wrapPointsMouseDown(c, e) {
  const h = wrapHandle(c);
  if (!h || e.button !== 0) return false;
  const at = wrapLocal(c, e, h);
  if (!at) return false;
  const pts = wrapPoints(c);
  const dpr = window.devicePixelRatio || 1;
  const tu = 6 * dpr / at.scale / h.rect.w * 21600, tv = 6 * dpr / at.scale / h.rect.h * 21600;
  const vi = pts.findIndex(([x2, y]) => Math.abs(x2 - at.u) <= tu && Math.abs(y - at.v) <= tv);
  const commit = (next) => {
    edit(c, { t: "wrapPolygon", pts: next }, "editWrapPoints");
  };
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    if (vi >= 0) {
      if (pts.length > 3) commit(pts.filter((_, i2) => i2 !== vi));
      return true;
    }
    let best = -1, bd = Infinity;
    for (let i2 = 0; i2 < pts.length; i2++) {
      const [ax, ay] = pts[i2], [bx, by] = pts[(i2 + 1) % pts.length];
      const sx2 = (bx - ax) / tu, sy2 = (by - ay) / tv, px = (at.u - ax) / tu, py = (at.v - ay) / tv;
      const t = Math.max(0, Math.min(1, (px * sx2 + py * sy2) / (sx2 * sx2 + sy2 * sy2 || 1)));
      const d = Math.hypot(px - t * sx2, py - t * sy2);
      if (d < bd) {
        bd = d;
        best = i2;
      }
    }
    if (best >= 0 && bd <= 1.5) {
      const next = [...pts];
      next.splice(best + 1, 0, [Math.round(at.u), Math.round(at.v)]);
      commit(next);
      return true;
    }
    return false;
  }
  if (vi < 0) return false;
  e.preventDefault();
  edit(c, { t: "liveBegin" }, "wrapPointsBegin");
  const live4 = [...pts];
  const sx = e.clientX, sy = e.clientY;
  let moved = false, frame = 0;
  const move = (ev) => {
    if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) <= 2) return;
    moved = true;
    const p = wrapLocal(c, ev, h);
    if (!p) return;
    live4[vi] = [Math.round(p.u), Math.round(p.v)];
    c.wrapLive = [...live4];
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      edit(c, { t: "liveSet", wrap: [...live4] }, "wrapPointsLive");
    });
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    cancelAnimationFrame(frame);
    frame = 0;
    c.wrapLive = null;
    if (!moved) {
      edit(c, { t: "liveCancel" }, "wrapPointsCancel");
      c.api.paint();
      return;
    }
    edit(c, { t: "liveEnd", commit: { t: "wrapPolygon", pts: live4 } }, "editWrapPoints");
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
  return true;
}
function paintWrapHandle(c, h, ctx, scale, dpr) {
  const w = wrapHandle(c);
  if (!w || w.id !== h.id) return false;
  const pts = c.wrapLive ?? wrapPoints(c);
  const W = h.rect.w * scale, H = h.rect.h * scale;
  ctx.save();
  ctx.translate((h.rect.x + h.rect.w / 2) * scale, (h.rect.y + h.rect.h / 2) * scale);
  if (h.rot) ctx.rotate(h.rot * Math.PI / 180);
  ctx.translate(-W / 2, -H / 2);
  ctx.strokeStyle = "#2b579a";
  ctx.lineWidth = Math.max(1, dpr);
  ctx.strokeRect(0, 0, W, H);
  ctx.beginPath();
  pts.forEach(([x2, y], i2) => {
    const px = x2 / 21600 * W, py = y / 21600 * H;
    if (i2) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = "#e00000";
  ctx.setLineDash([4 * dpr, 3 * dpr]);
  ctx.stroke();
  ctx.setLineDash([]);
  const s = 6 * dpr;
  ctx.fillStyle = "#000000";
  for (const [x2, y] of pts) ctx.fillRect(x2 / 21600 * W - s / 2, y / 21600 * H - s / 2, s, s);
  ctx.restore();
  return true;
}
function wrapPointAt(c, e) {
  const h = wrapHandle(c);
  if (!h) return false;
  const at = wrapLocal(c, e, h);
  if (!at) return false;
  const dpr = window.devicePixelRatio || 1;
  const tu = 6 * dpr / at.scale / h.rect.w * 21600, tv = 6 * dpr / at.scale / h.rect.h * 21600;
  return wrapPoints(c).some(([x2, y]) => Math.abs(x2 - at.u) <= tu && Math.abs(y - at.v) <= tv);
}
async function pictureColorAt(c, e) {
  const el = elOf2(c);
  const h = selectedHandle(c.o);
  const st = el.selectedImage();
  if (!h || !st || h.image === void 0) return null;
  const cv = el.canvases[h.page];
  if (!cv) return null;
  const r = cv.getBoundingClientRect(), scale = PX_PER_TWIP3 * el.zoom;
  const a = -(h.rot ?? 0) * Math.PI / 180;
  const cx = r.left + (h.rect.x + h.rect.w / 2) * scale, cy = r.top + (h.rect.y + h.rect.h / 2) * scale;
  const dx = e.clientX - cx, dy = e.clientY - cy;
  const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / scale + h.rect.w / 2, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / scale + h.rect.h / 2;
  const s = st.format?.srcRect ?? { l: 0, t: 0, r: 0, b: 0 };
  const visW = 1 - (s.l + s.r) / 1e5, visH = 1 - (s.t + s.b) / 1e5;
  let u = s.l / 1e5 + lx / h.rect.w * visW, v = s.t / 1e5 + ly / h.rect.h * visH;
  if (st.flipH) u = 1 - u;
  if (st.flipV) v = 1 - v;
  if (u < 0 || v < 0 || u > 1 || v > 1) return null;
  const bytes = c.api.dl?.imageBytes(h.image);
  if (!bytes) return null;
  const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  const oc = new OffscreenCanvas(bmp.width, bmp.height);
  const x2 = oc.getContext("2d");
  x2.drawImage(bmp, 0, 0);
  const id = x2.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  const k = (Math.min(id.height - 1, Math.floor(v * id.height)) * id.width + Math.min(id.width - 1, Math.floor(u * id.width))) * 4;
  return [id.data[k], id.data[k + 1], id.data[k + 2]].map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
}
function pickMouseDown(c, e) {
  if (!c.picking || e.button !== 0) return false;
  e.preventDefault();
  c.picking = false;
  elOf2(c).style.cursor = "";
  void pictureColorAt(c, e).then((hex) => {
    if (hex) elOf2(c).setImageTransparentColor(hex);
  });
  return true;
}
var selectMode = (c) => !!through(c, "isSelectObjectsMode", []);
function factsAll(c) {
  return selectedHandles(c.o).map((h) => h.inline ? {} : factsOf(h));
}
function moveSelectedBy(c, dx, dy) {
  if (locked2(c) || !dx && !dy) return;
  edit(c, { t: "moveSelected", dx, dy, facts: factsAll(c) }, "moveSelectedFloatsBy");
}
function deleteSelected(c) {
  if (locked2(c)) return;
  edit(c, { t: "deleteSelected" }, "deleteSelectedFloats");
}
function keyOf2(h) {
  return h.key;
}
function floatAt(c, e) {
  const p = pagePoint(c, e);
  const v = objects(c.o);
  if (!p || !v || v.scope === "tb") return null;
  for (let i2 = v.floats.length - 1; i2 >= 0; i2--) {
    const f = v.floats[i2];
    if (f.page === p.pg && p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) {
      return { kind: f.kind, id: f.id, page: f.page, rect: { x: f.x, y: f.y, w: f.w, h: f.h }, rot: f.rot, inline: false, index: f.i, frame: f.frame, editable: f.editable, ...f.key ? { key: f.key } : {} };
    }
  }
  return null;
}
function selectObjectsMouseDown(c, e) {
  const el = elOf2(c);
  if (e.button !== 0 || !c.api?.dl || el.view !== "print" || el.protectedMode) return false;
  const fh = floatAt(c, e);
  const sel = selectedHandles(c.o);
  const on = selectMode(c);
  if (fh && (e.shiftKey || e.ctrlKey) && (sel.length || on)) {
    e.preventDefault();
    const k = keyOf2(fh);
    if (k) command(c, { t: "drawing", v: { t: "selectPaneItem", key: k, add: true } }, "toggleFloatInSelection");
    el.focusEditor();
    sync(c);
    return true;
  }
  if (fh && sel.length > 1 && sel.some((h) => h.id === fh.id)) {
    e.preventDefault();
    el.focusEditor();
    const scale = PX_PER_TWIP3 * el.zoom;
    const x0 = e.clientX, y0 = e.clientY;
    c.multiDrag = { dx: 0, dy: 0 };
    const move2 = (ev) => {
      c.multiDrag = { dx: Math.round((ev.clientX - x0) / scale), dy: Math.round((ev.clientY - y0) / scale) };
      c.api.paint();
    };
    const up2 = () => {
      window.removeEventListener("mousemove", move2);
      window.removeEventListener("mouseup", up2);
      const d = c.multiDrag;
      c.multiDrag = null;
      if (d && (Math.abs(d.dx) > 30 || Math.abs(d.dy) > 30)) moveSelectedBy(c, d.dx, d.dy);
      else c.api.paint();
    };
    window.addEventListener("mousemove", move2);
    window.addEventListener("mouseup", up2);
    return true;
  }
  if (!on) return false;
  e.preventDefault();
  el.focusEditor();
  if (fh) {
    if (fh.index !== void 0) cmd(c.o, { t: "drawing", v: { t: "selectObject", index: fh.index } }, "selectObject");
    sync(c);
    return false;
  }
  const p0 = pagePoint(c, e);
  if (!p0) return true;
  const add = e.shiftKey || e.ctrlKey;
  if (!add && sel.length) cmd(c.o, { t: "drawing", v: { t: "selectObject" } }, "selectObject");
  c.lasso = { page: p0.pg, x: p0.x, y: p0.y, w: 0, h: 0 };
  const move = (ev) => {
    const p = pagePoint(c, ev);
    if (!p || p.pg !== p0.pg || !c.lasso) return;
    c.lasso = { page: p0.pg, x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
    c.api.paint();
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    const l = c.lasso;
    c.lasso = null;
    if (l && l.w > 20 && l.h > 20) {
      const v = objects(c.o);
      const inside = (v?.floats ?? []).filter((f) => f.page === l.page && f.x >= l.x && f.y >= l.y && f.x + f.w <= l.x + l.w && f.y + f.h <= l.y + l.h);
      const keep = add ? selectedHandles(c.o).map((h) => h.key).filter((k) => !!k) : [];
      const keys = [.../* @__PURE__ */ new Set([...keep, ...inside.map((f) => f.key).filter((k) => !!k)])];
      if (keys.length) command(c, { t: "drawing", v: { t: "selectPaneItems", keys } }, "selectFloatsIn");
    }
    c.api.paint();
    sync(c);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
  c.api.paint();
  return true;
}
function paintMulti(c, ctx, pg) {
  const lw = 15;
  const all = selectedHandles(c.o);
  if (all.length > 1 || c.multiDrag) {
    const d = c.multiDrag ?? { dx: 0, dy: 0 };
    for (const h of all) {
      if (h.page !== pg) continue;
      ctx.save();
      ctx.strokeStyle = "#3a72c4";
      ctx.lineWidth = lw;
      ctx.setLineDash([60, 40]);
      ctx.strokeRect(h.rect.x + d.dx, h.rect.y + d.dy, h.rect.w, h.rect.h);
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffffff";
      for (const [x2, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const cx = h.rect.x + d.dx + x2 * h.rect.w, cy = h.rect.y + d.dy + y * h.rect.h;
        ctx.fillRect(cx - 50, cy - 50, 100, 100);
        ctx.strokeRect(cx - 50, cy - 50, 100, 100);
      }
      ctx.restore();
    }
  }
  if (c.lasso && c.lasso.page === pg) {
    const r = c.lasso;
    ctx.save();
    ctx.fillStyle = "rgba(58,114,196,0.12)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = "#3a72c4";
    ctx.lineWidth = lw;
    ctx.setLineDash([45, 30]);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }
}
function paintObjects(c, ctx, pg) {
  paintMulti(c, ctx, pg);
}
function objectsKey(c, e) {
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  if (k === "Escape" && c.picking) {
    c.picking = false;
    elOf2(c).style.cursor = "";
  }
  if ((k === "Escape" || k === "Enter") && wrapHandle(c)) {
    e.preventDefault();
    c.wrap = null;
    c.wrapLive = null;
    c.api.paint();
    elOf2(c).chromeSync?.();
    return true;
  }
  const sel = selectedHandles(c.o);
  if (k === "Escape" && selectMode(c) && !sel.length) {
    e.preventDefault();
    through(c, "shellSetSelectObjectsMode", [false]);
    return true;
  }
  if (k === "Escape" && sel.length && selectMode(c)) {
    through(c, "shellSetSelectObjectsMode", [false]);
    return false;
  }
  if (sel.length < 2) return false;
  if ((k === "Delete" || k === "Backspace") && !ctrl) {
    e.preventDefault();
    deleteSelected(c);
    return true;
  }
  if (k === "ArrowUp" || k === "ArrowDown" || !ctrl && (k === "ArrowLeft" || k === "ArrowRight")) {
    e.preventDefault();
    const step = e.ctrlKey ? 15 : 90;
    moveSelectedBy(c, k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0, k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0);
    return true;
  }
  return false;
}
function objectsHandlersA2(ed) {
  const c = cstate(ed);
  return {
    startEditWrapPoints: () => {
      const el = elOf2(c);
      const st = el.selectedImage();
      const h = selectedHandle(c.o);
      if (!st || !h || locked2(c) || st.inline) return;
      if (st.wrap !== "tight" && st.wrap !== "through") el.setImageWrap("tight");
      el.endImageCrop();
      c.wrap = h.id;
      c.api.paint();
      el.chromeSync?.();
    },
    endEditWrapPoints: () => {
      if (c.wrap === null) return;
      c.wrap = null;
      c.wrapLive = null;
      c.api.paint();
      elOf2(c).chromeSync?.();
    },
    editingWrapPoints: () => !!wrapHandle(c),
    startTransparentColorPick: () => {
      if (!elOf2(c).selectedImage()) return;
      c.picking = true;
      elOf2(c).style.cursor = "crosshair";
    },
    editSelectedTextbox: () => {
      const h = selectedHandle(c.o);
      if (!h || h.kind !== "textbox" || locked2(c)) return false;
      command(c, { t: "drawing", v: { t: "editSelectedTextbox", page: h.page } }, "editSelectedTextbox");
      sync(c);
      return storyCtx(c.o)?.ctx.kind === "textbox";
    },
    // the TS bodies read the host's storage, the language of the interface, or call routed methods
    // the shell's state (the TS bodies: the mode flag, the cursor, `uw-select-objects`, the bars; its lasso is this module's)
    setSelectObjectsMode: ((on) => {
      c.lasso = null;
      through(c, "shellSetSelectObjectsMode", [on]);
    }),
    // `saveSelectionToTextboxGallery(name)` 14636: the session writes the box's drawing with its content (`serializeBlocks`);
    // the item and the host's storage are the TS code's (`userTextboxes`/`storeUserTextboxes`)
    saveSelectionToTextboxGallery: ((name) => {
      const it = ask(c, "textboxGalleryItem", (b, s) => b.textboxGalleryItem(s));
      if (!it) return false;
      const items = (through(c, "userTextboxes", []) ?? []).slice();
      items.push({ id: `user:${Date.now().toString(36)}`, name: (name ?? "").trim() || it.name || "Text Box", xml: it.xml });
      through(c, "storeUserTextboxes", [items]);
      return true;
    }),
    // wave B (W3): the TS body (`resolveDrawingColor(dmlColorSpec(c).spec, theme)` with the colours of the routed
    // `documentThemeColors()`) as the module's port; nothing of the TS engine runs
    resolveDmlColor: ((col) => {
      const mod2 = c.api?.module;
      if (!mod2) return void 0;
      const colors = c.ed.el.documentThemeColors();
      return moduleChromeBinding(mod2).resolveDmlColor(col, colors);
    })
  };
}

// src/rust-completion-paste.ts
function completionClipKinds(c, items) {
  const b = cb(c);
  if (!b) return;
  let kinds;
  try {
    kinds = b.clipboardKinds();
  } catch {
    return;
  }
  for (const it of items) it.kind = kinds.get(it.id) ?? it.kind;
}
function pushDocumentPath(c) {
  const el = c.ed.el;
  const p = el.documentPath ?? "";
  if (!c.api?.session || p === (c.pushedPath ?? "")) return;
  c.pushedPath = p;
  c.api.session.command({ t: "clipboard", v: { t: "setDocumentPath", ...p ? { path: p } : {} } });
}
function installDocumentPath(c) {
  const el = c.ed.el;
  const own = Object.getOwnPropertyDescriptor(el, "documentPath");
  if (own?.get) return;
  let path = own?.value ?? void 0;
  Object.defineProperty(el, "documentPath", {
    configurable: true,
    enumerable: true,
    get: () => path,
    set: (v) => {
      path = v;
      pushDocumentPath(c);
    }
  });
  pushDocumentPath(c);
}
var live = /* @__PURE__ */ new Set();
function registerLinkSource(c) {
  for (const r of live) if (r.deref() === c) return;
  live.add(new WeakRef(c));
}
function editorOf(id) {
  for (const r of [...live]) {
    const x2 = r.deref();
    if (!x2) {
      live.delete(r);
      continue;
    }
    const s = x2.api?.session;
    if (!s || !x2.ed.el.isConnected) continue;
    const o = ask(x2, "linkOrigin", (b, ss) => b.linkOrigin(ss));
    if (o?.me === id) return x2;
  }
  return null;
}
function completionPasteLink(ed, format, o = {}) {
  const c = cstate(ed);
  if (!o?.link || !["rtf", "html", "text", "unicode"].includes(format) || !c.api?.session) return false;
  const lo = ask(c, "linkOrigin", (b, s) => b.linkOrigin(s));
  if (!lo?.link || !lo.clip || lo.clip === lo.me) return false;
  const src = editorOf(lo.clip);
  const ss = src?.api?.session;
  if (!src || !ss) return true;
  src.api.command({ t: "clipboard", v: { t: "addLinkSource" } }, "addLinkSource");
  let name = null;
  try {
    const a = ss.query({ t: "linkSourceName" });
    name = ("v" in a ? a["v"] : a["value"]) ?? null;
  } catch {
    name = null;
  }
  if (!name) return true;
  command(c, { t: "clipboard", v: { t: "pasteLinkWith", name, text: format === "text" || format === "unicode", layout: {} } }, "pasteSpecial");
  return true;
}
function pasteHandlers(ed) {
  const c = cstate(ed);
  registerLinkSource(c);
  return {
    hasCellsClip: () => !!ask(c, "hasCellsClip", (b) => b.hasCellsClip()),
    pasteCells: ((mode = "overwrite") => {
      if (locked2(c) || c.ed.el.view === "read" || !ask(c, "hasCellsClip", (b) => b.hasCellsClip())) return false;
      return command(c, { t: "clipboard", v: { t: "pasteCells", mode, layout: {} } }, "pasteCells");
    }),
    pasteData: ((d, mode, list2 = null) => {
      if (locked2(c) || !d) return;
      pushDocumentPath(c);
      let tree;
      if (d.html) {
        try {
          tree = encodePaste(d.html, fragmentOf).bytes;
        } catch (err2) {
          c.api.warnOnce("pasteData-tree", '[universal-write] engine="rust": the HTML paste tree failed (pasting the text)', err2);
        }
      }
      if (d.rich) c.api.warnOnce("pasteData-rich", '[universal-write] engine="rust": pasteData ignores a TS RichClip (d.rich); the text, HTML and image are pasted');
      const v = {
        t: "pasteData",
        text: d.text ?? "",
        ...tree ? { html: tree } : {},
        ...d.image ? { image: { ext: d.image.ext, data: new Uint8Array(d.image.data) } } : {},
        rich: "none",
        ...mode ? { mode } : {},
        ...list2 ? { list: list2 } : {},
        layout: {}
      };
      command(c, { t: "clipboard", v }, "pasteData");
    })
    // the TS body reads `navigator.clipboard` and calls `this.changeImage` (routed: front O's two-phase change)
  };
}

// src/rust-completion-previews.ts
var bindings = /* @__PURE__ */ new WeakMap();
function binding2(api) {
  const mod2 = api?.module;
  if (!mod2) return null;
  let b = bindings.get(mod2);
  if (!b) {
    try {
      b = bindCompletion(mod2.exports, mod2.binding);
    } catch {
      return null;
    }
    bindings.set(mod2, b);
  }
  return b;
}
function previewLayout(api, kind, args) {
  const s = api?.session, env = api?.pageEnv, b = binding2(api);
  if (!s || !env || !b) return null;
  try {
    return api.module.adopt(b.preview(s, env.inner, kind, args, /* @__PURE__ */ new Date()));
  } catch {
    return null;
  }
}
var lang2 = (api) => uiLang(api.el);
function paintPage2(api, dl, canvas, cssWidth) {
  const page = dl.pages[0];
  if (!page) return false;
  const dpr = window.devicePixelRatio || 1;
  const scale = cssWidth / page.widthTw;
  canvas.width = Math.max(1, Math.round(page.widthTw * scale * dpr));
  canvas.height = Math.max(1, Math.round(page.heightTw * scale * dpr));
  canvas.style.width = `${Math.round(page.widthTw * scale)}px`;
  canvas.style.height = `${Math.round(page.heightTw * scale)}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  const penv = api.paintEnv(dl);
  if (penv) dl.paintItems(ctx, 0, penv, {});
  return true;
}
function pagePreview(api, kind, id, canvas, cssWidth) {
  const dl = previewLayout(api, kind, { id, lang: lang2(api) });
  if (!dl) return false;
  try {
    return paintPage2(api, dl, canvas, cssWidth);
  } catch {
    return false;
  } finally {
    dl.free();
  }
}
function paintTableThumb(api, kind, args, canvas) {
  const sample = kind === "tableStyleXml";
  const W = sample ? 1440 * 4 : 1440 * 1.2, rowH = sample ? 300 : 150;
  const dl = previewLayout(api, kind, args);
  if (!dl) return;
  try {
    const ctx = canvas.getContext("2d");
    if (!dl.pages[0] || !ctx) return;
    const scale = Math.min(canvas.width / (W + 240), canvas.height / (rowH * 5 + 240));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, -120 * scale + (canvas.width - W * scale) / 2, -120 * scale + (canvas.height - rowH * 5 * scale) / 2);
    const penv = api.paintEnv(dl);
    if (penv) dl.paintItems(ctx, 0, penv, {});
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } catch {
  } finally {
    dl.free();
  }
}
function completionTableStyleThumb(ed, canvas, name, look) {
  const api = cstate(ed).api;
  if (api) paintTableThumb(api, "tableStyle", { name, ...look ? { look } : {} }, canvas);
  return Promise.resolve();
}
function completionHfThumb(ed, gallery, id, canvas, cssWidth, at) {
  const api = cstate(ed).api;
  if (!api) return false;
  const dl = previewLayout(api, "headerFooter", { gallery, id, lang: lang2(api), section: at?.section ?? 0 });
  if (!dl) return false;
  try {
    const page = dl.pages[0];
    if (!page) return false;
    const sp = { marginTopTwips: at?.marginTop ?? 1440, marginBottomTwips: at?.marginBottom ?? 1440, marginLeftTwips: at?.marginLeft ?? 1440, marginRightTwips: at?.marginRight ?? 1440 };
    const current2 = gallery === "pageCurrent";
    const kind = gallery === "footer" || gallery === "pageBottom" ? "footer" : "header";
    let top = 0, bottom = page.heightTw;
    if (gallery === "pageMargin") {
    } else if (current2) {
      const l = page.lines[0];
      top = Math.max(0, (l?.y ?? sp.marginTopTwips) - 240);
      bottom = top + (l?.height ?? 300) + 480;
    } else if (kind === "header") {
      top = 0;
      bottom = Math.max(sp.marginTopTwips, ...page.lines.filter((l) => l.y < page.heightTw / 2).map((l) => l.y + l.height)) + 120;
    } else {
      top = Math.min(page.heightTw - sp.marginBottomTwips, ...page.lines.filter((l) => l.y > page.heightTw / 2).map((l) => l.y)) - 120;
      bottom = page.heightTw;
    }
    const left = gallery === "pageMargin" ? 0 : Math.max(0, sp.marginLeftTwips - 360);
    const right = gallery === "pageMargin" ? page.widthTw : Math.min(page.widthTw, page.widthTw - sp.marginRightTwips + 360);
    const dpr = window.devicePixelRatio || 1;
    const scale = cssWidth / (right - left);
    const hTw = bottom - top;
    canvas.width = Math.max(1, Math.round((right - left) * scale * dpr));
    canvas.height = Math.max(1, Math.round(hTw * scale * dpr));
    canvas.style.width = `${Math.round((right - left) * scale)}px`;
    canvas.style.height = `${Math.round(hTw * scale)}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = api.el.pageDark ? "#1e1e1e" : "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, -left * scale * dpr, -top * scale * dpr);
    const penv = api.paintEnv(dl);
    if (penv) dl.paintItems(ctx, 0, penv, {});
    return true;
  } catch {
    return false;
  } finally {
    dl.free();
  }
}
function completionHfTemplateXml(ed, gallery, id) {
  const c = cstate(ed), s = c.api?.session, b = c.api && binding2(c.api);
  if (!s || !b) return null;
  try {
    return b.hfTemplateXml(s, gallery, id, lang2(c.api));
  } catch {
    return null;
  }
}
function previewHandlers(ed) {
  const c = cstate(ed);
  return {
    paintCoverTemplate: ((id, canvas, cssWidth) => pagePreview(c.api, "cover", id, canvas, cssWidth)),
    sectPrAt: ((k) => {
      const c2 = cstate(ed), s = c2.api?.session, b = c2.api && binding2(c2.api);
      if (!s || !b) return void 0;
      try {
        return b.sectPrAt(s, k) ?? void 0;
      } catch {
        return void 0;
      }
    }),
    headerFooterTemplateXml: ((gallery, id) => completionHfTemplateXml(ed, gallery, id)),
    paintWatermarkTemplate: ((id, canvas, cssWidth) => pagePreview(c.api, "watermark", id, canvas, cssWidth)),
    renderTableStyleXmlThumb: ((canvas, styleXml, look) => {
      paintTableThumb(c.api, "tableStyleXml", { xml: styleXml, lang: lang2(c.api), ...look ? { look } : {} }, canvas);
    })
  };
}
jobKinds.set("renderClip", async (_job, api) => {
  const s = api?.session, b = api && binding2(api);
  if (!s || !b) return { t: "failed" };
  const m = b.renderClipMargins(s);
  const dl = m ? previewLayout(api, "renderClip", {}) : null;
  if (!dl || !m) return { t: "failed" };
  let canvas;
  let w = 0, h = 0;
  try {
    const page = dl.pages[0];
    if (!page?.lines.length) return { t: "failed" };
    const top = Math.min(...page.lines.map((l) => l.y)), bottom = Math.max(...page.lines.map((l) => l.y + l.height));
    const left = m.left, right = page.widthTw - m.right;
    const scale = PX_PER_TWIP3 * 2;
    canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((right - left) * scale));
    canvas.height = Math.max(1, Math.round((bottom - top) * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    const penv = api.paintEnv(dl);
    if (penv) dl.paintItems(ctx, 0, penv, {});
    w = right - left;
    h = bottom - top;
  } finally {
    dl.free();
  }
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) return { t: "failed" };
  return { t: "rendered", png: new Uint8Array(await blob.arrayBuffer()), widthTwips: w, heightTwips: h };
});

// ../../../../../../write/node_modules/fflate/esm/browser.js
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start += 1 << eb[i2 - 1];
  }
  var r = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flm = /* @__PURE__ */ hMap(flt, 9, 0);
var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var wbits = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
};
var wbits16 = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
  d[o + 2] |= v >> 16;
};
var hTree = function(d, mb) {
  var t = [];
  for (var i2 = 0; i2 < d.length; ++i2) {
    if (d[i2])
      t.push({ s: i2, f: d[i2] });
  }
  var s = t.length;
  var t2 = t.slice();
  if (!s)
    return { t: et, l: 0 };
  if (s == 1) {
    var v = new u8(t[0].s + 1);
    v[t[0].s] = 1;
    return { t: v, l: 1 };
  }
  t.sort(function(a, b) {
    return a.f - b.f;
  });
  t.push({ s: -1, f: 25001 });
  var l = t[0], r = t[1], i0 = 0, i1 = 1, i22 = 2;
  t[0] = { s: -1, f: l.f + r.f, l, r };
  while (i1 != s - 1) {
    l = t[t[i0].f < t[i22].f ? i0++ : i22++];
    r = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
    t[i1++] = { s: -1, f: l.f + r.f, l, r };
  }
  var maxSym = t2[0].s;
  for (var i2 = 1; i2 < s; ++i2) {
    if (t2[i2].s > maxSym)
      maxSym = t2[i2].s;
  }
  var tr = new u16(maxSym + 1);
  var mbt = ln(t[i1 - 1], tr, 0);
  if (mbt > mb) {
    var i2 = 0, dt = 0;
    var lft = mbt - mb, cst = 1 << lft;
    t2.sort(function(a, b) {
      return tr[b.s] - tr[a.s] || a.f - b.f;
    });
    for (; i2 < s; ++i2) {
      var i2_1 = t2[i2].s;
      if (tr[i2_1] > mb) {
        dt += cst - (1 << mbt - tr[i2_1]);
        tr[i2_1] = mb;
      } else
        break;
    }
    dt >>= lft;
    while (dt > 0) {
      var i2_2 = t2[i2].s;
      if (tr[i2_2] < mb)
        dt -= 1 << mb - tr[i2_2]++ - 1;
      else
        ++i2;
    }
    for (; i2 >= 0 && dt; --i2) {
      var i2_3 = t2[i2].s;
      if (tr[i2_3] == mb) {
        --tr[i2_3];
        ++dt;
      }
    }
    mbt = mb;
  }
  return { t: new u8(tr), l: mbt };
};
var ln = function(n, l, d) {
  return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
};
var lc = function(c) {
  var s = c.length;
  while (s && !c[--s])
    ;
  var cl = new u16(++s);
  var cli = 0, cln = c[0], cls = 1;
  var w = function(v) {
    cl[cli++] = v;
  };
  for (var i2 = 1; i2 <= s; ++i2) {
    if (c[i2] == cln && i2 != s)
      ++cls;
    else {
      if (!cln && cls > 2) {
        for (; cls > 138; cls -= 138)
          w(32754);
        if (cls > 2) {
          w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
          cls = 0;
        }
      } else if (cls > 3) {
        w(cln), --cls;
        for (; cls > 6; cls -= 6)
          w(8304);
        if (cls > 2)
          w(cls - 3 << 5 | 8208), cls = 0;
      }
      while (cls--)
        w(cln);
      cls = 1;
      cln = c[i2];
    }
  }
  return { c: cl.subarray(0, cli), n: s };
};
var clen = function(cf, cl) {
  var l = 0;
  for (var i2 = 0; i2 < cl.length; ++i2)
    l += cf[i2] * cl[i2];
  return l;
};
var wfblk = function(out, pos, dat) {
  var s = dat.length;
  var o = shft(pos + 2);
  out[o] = s & 255;
  out[o + 1] = s >> 8;
  out[o + 2] = out[o] ^ 255;
  out[o + 3] = out[o + 1] ^ 255;
  for (var i2 = 0; i2 < s; ++i2)
    out[o + i2 + 4] = dat[i2];
  return (o + 4 + s) * 8;
};
var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
  wbits(out, p++, final);
  ++lf[256];
  var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
  var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
  var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
  var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
  var lcfreq = new u16(19);
  for (var i2 = 0; i2 < lclt.length; ++i2)
    ++lcfreq[lclt[i2] & 31];
  for (var i2 = 0; i2 < lcdt.length; ++i2)
    ++lcfreq[lcdt[i2] & 31];
  var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
  var nlcc = 19;
  for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
    ;
  var flen = bl + 5 << 3;
  var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
  var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
  if (bs >= 0 && flen <= ftlen && flen <= dtlen)
    return wfblk(out, p, dat.subarray(bs, bs + bl));
  var lm, ll, dm, dl;
  wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
  if (dtlen < ftlen) {
    lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
    var llm = hMap(lct, mlcb, 0);
    wbits(out, p, nlc - 257);
    wbits(out, p + 5, ndc - 1);
    wbits(out, p + 10, nlcc - 4);
    p += 14;
    for (var i2 = 0; i2 < nlcc; ++i2)
      wbits(out, p + 3 * i2, lct[clim[i2]]);
    p += 3 * nlcc;
    var lcts = [lclt, lcdt];
    for (var it = 0; it < 2; ++it) {
      var clct = lcts[it];
      for (var i2 = 0; i2 < clct.length; ++i2) {
        var len2 = clct[i2] & 31;
        wbits(out, p, llm[len2]), p += lct[len2];
        if (len2 > 15)
          wbits(out, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
      }
    }
  } else {
    lm = flm, ll = flt, dm = fdm, dl = fdt;
  }
  for (var i2 = 0; i2 < li; ++i2) {
    var sym = syms[i2];
    if (sym > 255) {
      var len2 = sym >> 18 & 31;
      wbits16(out, p, lm[len2 + 257]), p += ll[len2 + 257];
      if (len2 > 7)
        wbits(out, p, sym >> 23 & 31), p += fleb[len2];
      var dst = sym & 31;
      wbits16(out, p, dm[dst]), p += dl[dst];
      if (dst > 3)
        wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
    } else {
      wbits16(out, p, lm[sym]), p += ll[sym];
    }
  }
  wbits16(out, p, lm[256]);
  return p + ll[256];
};
var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
var et = /* @__PURE__ */ new u8(0);
var dflt = function(dat, lvl, plvl, pre, post, st) {
  var s = st.z || dat.length;
  var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
  var w = o.subarray(pre, o.length - post);
  var lst = st.l;
  var pos = (st.r || 0) & 7;
  if (lvl) {
    if (pos)
      w[0] = st.r >> 3;
    var opt2 = deo[lvl - 1];
    var n = opt2 >> 13, c = opt2 & 8191;
    var msk_1 = (1 << plvl) - 1;
    var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
    var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
    var hsh = function(i3) {
      return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
    };
    var syms = new i32(25e3);
    var lf = new u16(288), df = new u16(32);
    var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
    for (; i2 + 2 < s; ++i2) {
      var hv = hsh(i2);
      var imod = i2 & 32767, pimod = head[hv];
      prev[imod] = pimod;
      head[hv] = imod;
      if (wi <= i2) {
        var rem = s - i2;
        if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
          pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
          li = lc_1 = eb = 0, bs = i2;
          for (var j = 0; j < 286; ++j)
            lf[j] = 0;
          for (var j = 0; j < 30; ++j)
            df[j] = 0;
        }
        var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
        if (rem > 2 && hv == hsh(i2 - dif)) {
          var maxn = Math.min(n, rem) - 1;
          var maxd = Math.min(32767, i2);
          var ml = Math.min(258, rem);
          while (dif <= maxd && --ch_1 && imod != pimod) {
            if (dat[i2 + l] == dat[i2 + l - dif]) {
              var nl = 0;
              for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                ;
              if (nl > l) {
                l = nl, d = dif;
                if (nl > maxn)
                  break;
                var mmd = Math.min(dif, nl - 2);
                var md = 0;
                for (var j = 0; j < mmd; ++j) {
                  var ti = i2 - dif + j & 32767;
                  var pti = prev[ti];
                  var cd = ti - pti & 32767;
                  if (cd > md)
                    md = cd, pimod = ti;
                }
              }
            }
            imod = pimod, pimod = prev[imod];
            dif += imod - pimod & 32767;
          }
        }
        if (d) {
          syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
          var lin = revfl[l] & 31, din = revfd[d] & 31;
          eb += fleb[lin] + fdeb[din];
          ++lf[257 + lin];
          ++df[din];
          wi = i2 + l;
          ++lc_1;
        } else {
          syms[li++] = dat[i2];
          ++lf[dat[i2]];
        }
      }
    }
    for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
      syms[li++] = dat[i2];
      ++lf[dat[i2]];
    }
    pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
    if (!lst) {
      st.r = pos & 7 | w[pos / 8 | 0] << 3;
      pos -= 7;
      st.h = head, st.p = prev, st.i = i2, st.w = wi;
    }
  } else {
    for (var i2 = st.w || 0; i2 < s + lst; i2 += 65535) {
      var e = i2 + 65535;
      if (e >= s) {
        w[pos / 8 | 0] = lst;
        e = s;
      }
      pos = wfblk(w, pos + 1, dat.subarray(i2, e));
    }
    st.i = s;
  }
  return slc(o, 0, pre + shft(pos) + post);
};
var crct = /* @__PURE__ */ (function() {
  var t = new Int32Array(256);
  for (var i2 = 0; i2 < 256; ++i2) {
    var c = i2, k = 9;
    while (--k)
      c = (c & 1 && -306674912) ^ c >>> 1;
    t[i2] = c;
  }
  return t;
})();
var crc = function() {
  var c = -1;
  return {
    p: function(d) {
      var cr = c;
      for (var i2 = 0; i2 < d.length; ++i2)
        cr = crct[cr & 255 ^ d[i2]] ^ cr >>> 8;
      c = cr;
    },
    d: function() {
      return ~c;
    }
  };
};
var dopt = function(dat, opt2, pre, post, st) {
  if (!st) {
    st = { l: 1 };
    if (opt2.dictionary) {
      var dict = opt2.dictionary.subarray(-32768);
      var newDat = new u8(dict.length + dat.length);
      newDat.set(dict);
      newDat.set(dat, dict.length);
      dat = newDat;
      st.w = dict.length;
    }
  }
  return dflt(dat, opt2.level == null ? 6 : opt2.level, opt2.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt2.mem, pre, post, st);
};
var mrg = function(a, b) {
  var o = {};
  for (var k in a)
    o[k] = a[k];
  for (var k in b)
    o[k] = b[k];
  return o;
};
var wbytes = function(d, b, v) {
  for (; v; ++b)
    d[b] = v, v >>>= 8;
};
function deflateSync(data, opts) {
  return dopt(data, opts || {}, 0, 0);
}
var fltn = function(d, p, t, o) {
  for (var k in d) {
    var val = d[k], n = p + k, op = o;
    if (Array.isArray(val))
      op = mrg(o, val[1]), val = val[0];
    if (ArrayBuffer.isView(val))
      t[n] = [val, op];
    else {
      t[n += "/"] = [new u8(0), op];
      fltn(val, n, t, o);
    }
  }
};
var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
function strToU8(str, latin1) {
  if (latin1) {
    var ar_1 = new u8(str.length);
    for (var i2 = 0; i2 < str.length; ++i2)
      ar_1[i2] = str.charCodeAt(i2);
    return ar_1;
  }
  if (te)
    return te.encode(str);
  var l = str.length;
  var ar = new u8(str.length + (str.length >> 1));
  var ai = 0;
  var w = function(v) {
    ar[ai++] = v;
  };
  for (var i2 = 0; i2 < l; ++i2) {
    if (ai + 5 > ar.length) {
      var n = new u8(ai + 8 + (l - i2 << 1));
      n.set(ar);
      ar = n;
    }
    var c = str.charCodeAt(i2);
    if (c < 128 || latin1)
      w(c);
    else if (c < 2048)
      w(192 | c >> 6), w(128 | c & 63);
    else if (c > 55295 && c < 57344)
      c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i2) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
    else
      w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
  }
  return slc(ar, 0, ai);
}
var exfl = function(ex) {
  var le = 0;
  if (ex) {
    for (var k in ex) {
      var l = ex[k].length;
      if (l > 65535)
        err(9);
      le += l + 4;
    }
  }
  return le;
};
var wzh = function(d, b, f, fn, u, c, ce, co) {
  var fl2 = fn.length, ex = f.extra, col = co && co.length;
  var exl = exfl(ex);
  wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
  if (ce != null)
    d[b++] = 20, d[b++] = f.os;
  d[b] = 20, b += 2;
  d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
  d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
  var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
  if (y < 0 || y > 119)
    err(10);
  wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
  if (c != -1) {
    wbytes(d, b, f.crc);
    wbytes(d, b + 4, c < 0 ? -c - 2 : c);
    wbytes(d, b + 8, f.size);
  }
  wbytes(d, b + 12, fl2);
  wbytes(d, b + 14, exl), b += 16;
  if (ce != null) {
    wbytes(d, b, col);
    wbytes(d, b + 6, f.attrs);
    wbytes(d, b + 10, ce), b += 14;
  }
  d.set(fn, b);
  b += fl2;
  if (exl) {
    for (var k in ex) {
      var exf = ex[k], l = exf.length;
      wbytes(d, b, +k);
      wbytes(d, b + 2, l);
      d.set(exf, b + 4), b += 4 + l;
    }
  }
  if (col)
    d.set(co, b), b += col;
  return b;
};
var wzf = function(o, b, c, d, e) {
  wbytes(o, b, 101010256);
  wbytes(o, b + 8, c);
  wbytes(o, b + 10, c);
  wbytes(o, b + 12, d);
  wbytes(o, b + 16, e);
};
function zipSync(data, opts) {
  if (!opts)
    opts = {};
  var r = {};
  var files = [];
  fltn(data, "", r, opts);
  var o = 0;
  var tot = 0;
  for (var fn in r) {
    var _a2 = r[fn], file = _a2[0], p = _a2[1];
    var compression = p.level == 0 ? 0 : 8;
    var f = strToU8(fn), s = f.length;
    var com = p.comment, m = com && strToU8(com), ms = m && m.length;
    var exl = exfl(p.extra);
    if (s > 65535)
      err(11);
    var d = compression ? deflateSync(file, p) : file, l = d.length;
    var c = crc();
    c.p(file);
    files.push(mrg(p, {
      size: file.length,
      crc: c.d(),
      c: d,
      f,
      m,
      u: s != fn.length || m && com.length != ms,
      o,
      compression
    }));
    o += 30 + s + exl + l;
    tot += 76 + 2 * (s + exl) + (ms || 0) + l;
  }
  var out = new u8(tot + 22), oe = o, cdl = tot - o;
  for (var i2 = 0; i2 < files.length; ++i2) {
    var f = files[i2];
    wzh(out, f.o, f, f.f, f.u, f.c.length);
    var badd = 30 + f.f.length + exfl(f.extra);
    out.set(f.c, f.o + badd);
    wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
  }
  wzf(out, o, files.length, cdl, oe);
  return out;
}

// src/ole-sheet.ts
var NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
var RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
var XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
function blankXlsx(lang3) {
  const enc2 = new TextEncoder();
  const parts = {};
  const pkg = { setPartText: (path, text) => {
    parts[path] = enc2.encode(text);
  } };
  pkg.setPartText("[Content_Types].xml", XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  pkg.setPartText("_rels/.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  const name = pickLabels(lang3, { en: "Sheet1", pt: "Planilha1", es: "Hoja1" });
  pkg.setPartText("xl/workbook.xml", XML + `<workbook xmlns="${NS}" xmlns:r="${RNS}"><bookViews><workbookView/></bookViews><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  pkg.setPartText("xl/_rels/workbook.xml.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  pkg.setPartText("xl/worksheets/sheet1.xml", XML + `<worksheet xmlns="${NS}" xmlns:r="${RNS}"><dimension ref="A1"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData/></worksheet>`);
  pkg.setPartText("xl/styles.xml", XML + `<styleSheet xmlns="${NS}"><fonts count="1"><font><sz val="11"/><color theme="1"/><name val="Aptos Narrow"/><family val="2"/><scheme val="minor"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="${pickLabels(lang3, { en: "Normal", pt: "Normal", es: "Normal" })}" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  return zipSync(parts, { level: 6 });
}
async function sheetAvailable(loader) {
  if (customElements.get("universal-sheet")) return true;
  if (!loader) return false;
  try {
    await loader();
  } catch {
    return false;
  }
  return !!customElements.get("universal-sheet");
}
function usedSize(el, minCols, minRows) {
  let cols = minCols, rows = minRows;
  for (const c of el.debugCellDisplays(60, 400)) {
    if (!c.display) continue;
    const m = /^([A-Z]+)(\d+)$/.exec(c.ref);
    if (!m) continue;
    let n = 0;
    for (const ch2 of m[1]) n = n * 26 + ch2.charCodeAt(0) - 64;
    cols = Math.max(cols, n);
    rows = Math.max(rows, +m[2]);
  }
  return { cols, rows };
}
async function previewPng(canvas, w, h) {
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  const png = new Uint8Array(await (blob ?? new Blob()).arrayBuffer());
  return { png, widthTwips: Math.round((w || canvas.width) * 15), heightTwips: Math.round((h || canvas.height) * 15) };
}
async function editSpreadsheet(layer, lang3, xlsx) {
  const el = document.createElement("universal-sheet");
  el.setAttribute("lang", lang3);
  el.style.cssText = "display:block;width:min(820px,86vw);height:min(460px,60vh)";
  const body = document.createElement("div");
  body.append(el);
  let saved = null;
  const h = openDialog({
    title: pickLabels(lang3, { en: "Excel Spreadsheet", pt: "Planilha do Excel", es: "Hoja de c\xE1lculo de Excel" }),
    body,
    layer,
    lang: lang3,
    width: 880,
    actions: [{ id: "cancel", label: pickLabels(lang3, { en: "Cancel", pt: "Cancelar", es: "Cancelar" }) }, { id: "ok", label: "OK", primary: true }],
    onAction: (id) => {
      if (id !== "ok") return;
      try {
        const out = el.saveXlsx();
        const { cols, rows } = usedSize(el, 3, 4);
        const canvas = document.createElement("canvas");
        const d = el.renderRegionToCanvas(0, canvas, cols, rows);
        saved = { xlsx: out, canvas, w: d.w, h: d.h };
      } catch (err2) {
        console.error(err2);
        return false;
      }
    }
  });
  await new Promise((r) => requestAnimationFrame(r));
  el.loadXlsx(xlsx);
  if (await h.result !== "ok" || !saved) return null;
  const s = saved;
  return { xlsx: s.xlsx, ...await previewPng(s.canvas, s.w, s.h) };
}

// src/rust-completion-tables.ts
var elOf3 = (c) => c.ed.el;
function mod(c) {
  return c.api?.module ?? null;
}
function layoutJson(c, name, ...args) {
  const m = mod(c), s = session(c), dl = c.api?.dl;
  if (!m || !s || !dl) return null;
  const f = m.exports[name];
  if (typeof f !== "function") return null;
  try {
    const { status, data } = new m.binding.render.Buf(f(s.ptr, dl.inner.ptr, ...args)).take();
    return status === 0 ? JSON.parse(new TextDecoder().decode(data)) : null;
  } catch {
    return null;
  }
}
function textArg(c, s) {
  const b = new TextEncoder().encode(s);
  return b.length ? [mod(c).binding.render.put(b), b.length] : [0, 0];
}
var hopsJson = (path) => JSON.stringify(path.map((h) => [h.r, h.c, h.b ?? -1]));
function pageCells(c, pg) {
  return layoutJson(c, "uo_shell_page_cells", pg >>> 0) ?? [];
}
function tableRows(c, anchor, path) {
  if (!mod(c)) return null;
  return layoutJson(c, "uo_shell_table_rows", anchor >>> 0, ...textArg(c, hopsJson(path)));
}
function rowHeights(c, anchor, path, r1, r2) {
  const all = tableRows(c, anchor, path)?.rowHeights ?? [];
  const out = [];
  for (let r = r1; r <= r2; r++) out.push(all[r] ?? 0);
  return out;
}
function cellAtPoint(c, pg, x2, y) {
  let best = null;
  for (const b of pageCells(c, pg)) {
    if (x2 < b.x || x2 > b.x + b.w || y < b.y || y > b.y + b.h) continue;
    if (!best || b.path.length + 1 > best.path.length + 1) best = b;
  }
  return best;
}
function tableEdgeAt(c, e) {
  const p = pagePoint(c, e);
  if (!p) return null;
  const tol = 4 * pxTw(c);
  let best = null;
  for (const box of pageCells(c, p.pg)) {
    const base = { anchor: box.anchor, path: box.path, pg: p.pg, r: box.r, c: box.c };
    if (p.y >= box.y && p.y <= box.y + box.h) {
      for (const [x2, b] of [[box.x, box.c], [box.x + box.w, box.c + box.span]]) {
        const d = Math.abs(p.x - x2);
        if (d <= tol && (!best || d < best.d)) best = { ...base, kind: "col", boundary: b, pos: x2, d };
      }
    }
    if (p.x >= box.x && p.x <= box.x + box.w) {
      const y = box.y + box.h, d = Math.abs(p.y - y);
      if (d <= tol && (!best || d < best.d)) best = { ...base, kind: "row", boundary: box.r, pos: y, d };
    }
  }
  if (!best) return null;
  const { d: _d, ...edge } = best;
  return edge;
}
function tableBBox(c, anchor) {
  const boxes = tableRows(c, anchor, [])?.boxes ?? [];
  if (!boxes.length) return null;
  const pg0 = Math.min(...boxes.map((b) => b.pg)), pg1 = Math.max(...boxes.map((b) => b.pg));
  const on0 = boxes.filter((b) => b.pg === pg0), on1 = boxes.filter((b) => b.pg === pg1);
  return {
    first: { pg: pg0, x: Math.min(...on0.map((b) => b.x)), y: Math.min(...on0.map((b) => b.y)) },
    last: { pg: pg1, x: Math.max(...on1.map((b) => b.x + b.w)), y: Math.max(...on1.map((b) => b.y + b.h)) }
  };
}
function tableHandleAt(c, e) {
  if (c.tableHover === null) return null;
  const bb = tableBBox(c, c.tableHover);
  const p = pagePoint(c, e);
  if (!bb || !p) return null;
  const px = pxTw(c);
  if (p.pg === bb.first.pg && p.x >= bb.first.x - 20 * px && p.x <= bb.first.x - 4 * px && p.y >= bb.first.y - 20 * px && p.y <= bb.first.y - 4 * px) return { kind: "move", anchor: c.tableHover };
  if (p.pg === bb.last.pg && p.x >= bb.last.x && p.x <= bb.last.x + 10 * px && p.y >= bb.last.y && p.y <= bb.last.y + 10 * px) return { kind: "size", anchor: c.tableHover };
  return null;
}
var tool = (c) => through(c, "getTableTool", []) ?? null;
function tableScope(c, needEditable) {
  const el = elOf3(c);
  if (!c.api?.session || !c.api.dl || el.view !== "print") return false;
  if (needEditable && c.api.locked()) return false;
  const ctx = storyCtx(c.o);
  return !ctx || ctx.ctx.kind !== "textbox" && outerCtx(ctx.ctx).kind !== "hf";
}
function tableToolClick(c, e, t) {
  const p = pagePoint(c, e);
  const hit = p ? cellAtPoint(c, p.pg, p.x, p.y) : null;
  if (!hit || !p) return;
  const ds = [["top", Math.abs(p.y - hit.y)], ["bottom", Math.abs(p.y - hit.y - hit.h)], ["left", Math.abs(p.x - hit.x)], ["right", Math.abs(p.x - hit.x - hit.w)]];
  const side = ds.sort((a, z) => a[1] - z[1])[0][0];
  if (t === "painter") {
    const pen = through(c, "getBorderPen", []) ?? { val: "single", sz: 4, space: 0, color: "auto" };
    edit(c, { t: "paint", anchor: hit.anchor, path: hit.path, r: hit.r, c: hit.c, side, pen: Object.fromEntries(Object.entries(pen).filter(([, v]) => v !== void 0)) }, "tableToolClick");
    return;
  }
  edit(c, { t: "erase", anchor: hit.anchor, path: hit.path, r: hit.r, c: hit.c, side }, "tableToolClick");
}
function finishTableDrag(c, d, ev) {
  const dx = Math.round(d.x - d.sx), dy = Math.round(d.y - d.sy);
  if (d.kind === "col" || d.kind === "row") {
    const delta = d.kind === "col" ? dx : dy;
    if (Math.abs(delta) < 2) {
      c.api.paint();
      return;
    }
    const rh = d.kind === "row" ? rowHeights(c, d.anchor, d.path, d.boundary, d.boundary)[0] ?? 0 : 0;
    if (!edit(c, { t: "edge", col: d.kind === "col", anchor: d.anchor, path: d.path, boundary: d.boundary, delta, rowHeight: rh }, "resizeTableEdge")) c.api.paint();
    return;
  }
  if (d.kind === "move") {
    edit(c, { t: "move", anchor: d.anchor, dx, dy }, "tableMove");
    return;
  }
  if (d.kind === "size") {
    const bb = tableBBox(c, d.anchor);
    if (!bb || Math.abs(dx) < 2 && Math.abs(dy) < 2) {
      c.api.paint();
      return;
    }
    const rows = dy && bb.first.pg === bb.last.pg ? tableRows(c, d.anchor, [])?.rowHeights : void 0;
    edit(c, { t: "size", anchor: d.anchor, dx, dy, ...rows ? { rowHeights: rows } : {} }, "tableSize");
    return;
  }
  const w = Math.abs(d.x - d.sx), h = Math.abs(d.y - d.sy);
  if (w < 60 && h < 60) {
    c.api.paint();
    return;
  }
  const start = cellAtPoint(c, d.pg, d.sx, d.sy);
  if (start) {
    const vertical = h >= w;
    const left = Math.max(100, Math.min(start.w - 100, Math.round((d.sx + d.x) / 2 - start.x)));
    edit(c, {
      t: "drawSplit",
      anchor: start.anchor,
      path: start.path,
      r: start.r,
      c: start.c,
      vertical,
      left,
      boxW: start.w,
      rowHeights: rowHeights(c, start.anchor, start.path, start.r, start.r)
    }, "finishDraw");
    return;
  }
  const ctx = storyCtx(c.o);
  if (!ctx || ctx.ctx.kind !== "cell") {
    const pos = c.api.hitAt(ev);
    if (pos) elOf3(c).setSelection?.(pos, pos);
  }
  edit(c, { t: "drawNew", w, h }, "finishDraw");
}
function trackTableDrag(c, e0) {
  e0.preventDefault();
  const move = (ev) => {
    const d = c.tableDrag;
    const p = pagePoint(c, ev);
    if (!d || !p || p.pg !== d.pg) return;
    const clamp = (v) => Math.max(d.min ?? -Infinity, Math.min(d.max ?? Infinity, v));
    if (d.kind === "col") d.x = clamp(p.x);
    else if (d.kind === "row") d.y = clamp(p.y);
    else {
      d.x = p.x;
      d.y = p.y;
    }
    c.api.paint();
  };
  const up = (ev) => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    const d = c.tableDrag;
    c.tableDrag = null;
    if (!d) return;
    finishTableDrag(c, d, ev);
    sync(c);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}
function tableMouseDown(c, e) {
  if (e.button !== 0 || !tableScope(c, true)) return false;
  const el = elOf3(c);
  const t = tool(c);
  if (t === "painter" || t === "eraser") {
    e.preventDefault();
    el.focusEditor();
    tableToolClick(c, e, t);
    sync(c);
    return true;
  }
  if (t === "draw") {
    const p = pagePoint(c, e);
    if (!p) return false;
    c.tableDrag = { kind: "draw", anchor: -1, path: [], boundary: 0, pg: p.pg, sx: p.x, sy: p.y, x: p.x, y: p.y };
    el.focusEditor();
    trackTableDrag(c, e);
    return true;
  }
  const hd = tableHandleAt(c, e);
  if (hd) {
    const p = pagePoint(c, e);
    c.tableDrag = { kind: hd.kind, anchor: hd.anchor, path: [], boundary: 0, pg: p.pg, sx: p.x, sy: p.y, x: p.x, y: p.y };
    el.focusEditor();
    trackTableDrag(c, e);
    return true;
  }
  const edge = tableEdgeAt(c, e);
  if (edge) {
    el.focusEditor();
    const g = ask(c, "tableGrid", (b2, s) => b2.tableGrid(s, edge.anchor, edge.path)) ?? [];
    let min = -Infinity, max = Infinity;
    const b = edge.boundary, MIN = 100;
    if (edge.kind === "col") {
      if (b > 0) min = edge.pos - (g[b - 1] ?? 0) + MIN;
      if (b < g.length) max = edge.pos + (g[b] ?? 0) - MIN;
    } else {
      const h = rowHeights(c, edge.anchor, edge.path, b, b)[0] ?? 0;
      min = edge.pos - h + MIN;
    }
    c.tableDrag = { kind: edge.kind, anchor: edge.anchor, path: edge.path, boundary: b, pg: edge.pg, sx: edge.pos, sy: edge.pos, x: edge.pos, y: edge.pos, min, max };
    trackTableDrag(c, e);
    return true;
  }
  return false;
}
function tableMouseMove(c, e) {
  if (c.tableDrag || !tableScope(c, false)) {
    const ctx = storyCtx(c.o);
    if (c.tableDrag || ctx?.ctx.kind !== "textbox" || outerCtx(ctx.ctx).kind === "hf" || !c.api?.session || !c.api.dl || elOf3(c).view !== "print") return false;
  }
  const el = elOf3(c);
  if (tool(c)) {
    el.style.cursor = "crosshair";
    return true;
  }
  const p = pagePoint(c, e);
  const hit = p ? cellAtPoint(c, p.pg, p.x, p.y) : null;
  const hover = hit && !hit.path.length ? hit.anchor : tableHandleAt(c, e)?.anchor ?? null;
  if (hover !== c.tableHover) {
    c.tableHover = hover;
    c.api.paint();
  }
  if (c.api.locked()) return false;
  const hd = tableHandleAt(c, e);
  if (hd) {
    el.style.cursor = hd.kind === "move" ? "move" : "nwse-resize";
    return true;
  }
  const edge = tableEdgeAt(c, e);
  if (edge) {
    el.style.cursor = edge.kind === "col" ? "col-resize" : "row-resize";
    return true;
  }
  if (el.style.cursor === "col-resize" || el.style.cursor === "row-resize" || el.style.cursor === "nwse-resize" || el.style.cursor === "crosshair") el.style.cursor = "";
  return false;
}
function paintTableAdorners(c, ctx, pg) {
  const el = elOf3(c);
  const px = pxTw(c);
  const dark = !!el.pageDark;
  if (c.tableHover !== null && !el.printRender && !tool(c)) {
    const bb = tableBBox(c, c.tableHover);
    if (bb) {
      ctx.save();
      ctx.lineWidth = px;
      ctx.strokeStyle = dark ? "#9aa0a6" : "#5f6368";
      ctx.fillStyle = dark ? "#303134" : "#ffffff";
      if (bb.first.pg === pg) {
        const x2 = bb.first.x - 18 * px, y = bb.first.y - 18 * px, s = 13 * px;
        ctx.fillRect(x2, y, s, s);
        ctx.strokeRect(x2, y, s, s);
        const cx = x2 + s / 2, cy = y + s / 2, a = 4.5 * px;
        ctx.beginPath();
        ctx.moveTo(cx - a, cy);
        ctx.lineTo(cx + a, cy);
        ctx.moveTo(cx, cy - a);
        ctx.lineTo(cx, cy + a);
        ctx.stroke();
      }
      if (bb.last.pg === pg) {
        const x2 = bb.last.x + 2 * px, y = bb.last.y + 2 * px, s = 7 * px;
        ctx.fillRect(x2, y, s, s);
        ctx.strokeRect(x2, y, s, s);
      }
      ctx.restore();
    }
  }
  const d = c.tableDrag;
  if (!d || d.pg !== pg) return;
  ctx.save();
  ctx.strokeStyle = dark ? "#8ab4f8" : "#1a73e8";
  ctx.lineWidth = px;
  ctx.setLineDash([3 * px, 3 * px]);
  ctx.beginPath();
  if (d.kind === "col") {
    ctx.moveTo(d.x, 0);
    ctx.lineTo(d.x, 1e5);
  } else if (d.kind === "row") {
    ctx.moveTo(0, d.y);
    ctx.lineTo(1e5, d.y);
  } else ctx.rect(Math.min(d.sx, d.x), Math.min(d.sy, d.y), Math.abs(d.x - d.sx), Math.abs(d.y - d.sy));
  ctx.stroke();
  ctx.restore();
}
function tableKey(c, e) {
  if (e.key !== "Escape" || !tool(c)) return false;
  e.preventDefault();
  through(c, "setTableTool", [null]);
  return true;
}
function quickTable(lang3, id) {
  const tr = (en, pt2, es) => pickLabels(lang3, { en, pt: pt2, es });
  let rows;
  let style;
  let merge = [];
  switch (id) {
    case "calendar": {
      const now2 = /* @__PURE__ */ new Date();
      const y = now2.getFullYear(), mo = now2.getMonth();
      const month = new Intl.DateTimeFormat(uiLocale(lang3), { month: "long", year: "numeric" }).format(now2);
      const days = { pt: ["D", "S", "T", "Q", "Q", "S", "S"], en: ["S", "M", "T", "W", "T", "F", "S"], es: ["D", "L", "M", "X", "J", "V", "S"] }[lang3];
      const first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate();
      rows = [[month.charAt(0).toUpperCase() + month.slice(1), "", "", "", "", "", ""], days];
      let week = Array(7).fill("");
      for (let d = 1, wd = first; d <= n; d++, wd++) {
        if (wd === 7) {
          rows.push(week);
          week = Array(7).fill("");
          wd = 0;
        }
        week[wd] = String(d);
      }
      rows.push(week);
      merge = [{ r: 0, c1: 0, c2: 6 }];
      style = "Grid Table 1 Light";
      break;
    }
    case "tabular":
      rows = [
        [tr("Item", "Item", "Art\xEDculo"), tr("Needed", "Necess\xE1rio", "Necesario")],
        [tr("Notebooks", "Cadernos", "Cuadernos"), "12"],
        [tr("Pens", "Canetas", "Bol\xEDgrafos"), "30"],
        [tr("Folders", "Pastas", "Carpetas"), "8"],
        [tr("Sticky notes", "Blocos adesivos", "Notas adhesivas"), "15"],
        [tr("Staplers", "Grampeadores", "Grapadoras"), "3"]
      ];
      style = "List Table 4 Accent 1";
      break;
    case "matrix":
      rows = [
        [tr("Region", "Regi\xE3o", "Regi\xF3n"), "T1", "T2", "T3", "T4"],
        [tr("North", "Norte", "Norte"), "120", "135", "150", "162"],
        [tr("South", "Sul", "Sur"), "98", "104", "117", "125"],
        [tr("East", "Leste", "Este"), "143", "139", "151", "170"],
        [tr("West", "Oeste", "Oeste"), "87", "96", "101", "110"]
      ];
      style = "Grid Table 4 Accent 1";
      break;
    case "subheads":
      rows = [
        [tr("Course", "Curso", "Curso"), tr("Students", "Alunos", "Alumnos"), tr("Change", "Varia\xE7\xE3o", "Variaci\xF3n")],
        [tr("Undergraduate", "Gradua\xE7\xE3o", "Grado"), "", ""],
        [tr("Engineering", "Engenharia", "Ingenier\xEDa"), "420", "+12"],
        [tr("Design", "Design", "Dise\xF1o"), "185", "+4"],
        [tr("Graduate", "P\xF3s-gradua\xE7\xE3o", "Posgrado"), "", ""],
        [tr("Data science", "Ci\xEAncia de dados", "Ciencia de datos"), "96", "+21"],
        [tr("Management", "Gest\xE3o", "Gesti\xF3n"), "133", "-3"],
        [tr("Total", "Total", "Total"), "834", "+34"]
      ];
      style = "Plain Table 2";
      break;
    case "double":
      rows = [
        [tr("Team", "Equipe", "Equipo"), tr("Points", "Pontos", "Puntos"), "", tr("Team", "Equipe", "Equipo"), tr("Points", "Pontos", "Puntos")],
        ["A", "18", "", "E", "12"],
        ["B", "16", "", "F", "11"],
        ["C", "14", "", "G", "9"],
        ["D", "13", "", "H", "7"]
      ];
      style = "List Table 1 Light Accent 1";
      break;
    default:
      return null;
  }
  return { rows, style, merge };
}
function sortStyles(out) {
  const rank = (i2) => {
    if (i2.group !== "plain") return 0;
    return i2.name === "Table Grid" ? 0 : i2.name === "Grid Table Light" ? 1 : 2;
  };
  return out.sort((a, b) => a.group === b.group && a.group === "plain" ? rank(a) - rank(b) || a.name.localeCompare(b.name) : 0);
}
function tableStyleListNow(c) {
  const v = ask(c, "tableStyles", (b, s) => b.tableStyles(s));
  return v ? sortStyles(v) : null;
}
async function editEmbedded(c, at) {
  const el = elOf3(c);
  const pos = at && typeof at.para === "number" && typeof at.offset === "number" ? { para: at.para, offset: at.offset } : el.selection?.anchor;
  if (!pos || locked2(c)) return false;
  const o = ask(c, "oleAt", (b, s) => b.oleAt(s, pos.para, pos.offset));
  if (!o || !/^Excel\.Sheet/i.test(o.progId) || o.ext !== "xlsx") return false;
  const data = ask(c, "oleData", (b, s) => b.oleData(s, pos.para, pos.offset));
  if (!data) return false;
  if (!await sheetAvailable(el.sheetLoader ?? void 0)) return false;
  const layer = el.shadowRoot?.querySelector(".uw-layer") ?? document.body;
  const r = await editSpreadsheet(layer, uiLang(c.ed.el), data);
  if (!r || !c.api?.session) return false;
  const out = ask(c, "replaceOle", (b, s) => b.replaceOle(s, o.para, o.run, r.xlsx, r.png, r.widthTwips, r.heightTwips));
  return !!out && applyNoScroll(c, out, "editEmbeddedObject");
}
function oleDblClick(c, e) {
  const el = c.ed.el;
  if (!c.api?.session || el.protectedMode || storyCtx(c.o)?.ctx.kind === "textbox") return false;
  const pos = c.api.hitAt(e);
  if (!pos) return false;
  const o = ask(c, "oleAt", (b, s) => b.oleAt(s, pos.para, pos.offset));
  if (!o || !through(c, "canEmbedSpreadsheet", [])) return false;
  e.preventDefault();
  command(c, { t: "drawing", v: { t: "selectInline", para: o.para, run: o.run } }, "selectInline");
  void editEmbedded(c, pos);
  return true;
}
function tablesHandlers(ed) {
  const c = cstate(ed);
  return {
    // the tool is the shell's state (the TS body: cursor, `uw-tabletool`, chromeSync); its gestures are this module's
    insertQuickTable: (async (id) => {
      if (locked2(c)) return false;
      const ctx = storyCtx(c.o);
      if (ctx && (ctx.ctx.kind === "textbox" || outerCtx(ctx.ctx).kind === "hf")) return false;
      const q = quickTable(uiLang(c.ed.el), id);
      if (!q) return false;
      return edit(c, { t: "filledTable", rows: q.rows, style: q.style, firstColumnOff: id === "double" || id === "calendar", merges: q.merge, centerBody: id === "calendar" }, "insertQuickTable");
    }),
    insertSpreadsheet: (async () => {
      const el = elOf3(c);
      if (locked2(c)) return false;
      const ctx = storyCtx(c.o);
      if (ctx && (ctx.ctx.kind === "textbox" || outerCtx(ctx.ctx).kind === "hf")) return false;
      if (!await sheetAvailable(el.sheetLoader ?? void 0)) return false;
      const lang3 = uiLang(c.ed.el);
      const sel = { anchor: { ...el.selection.anchor }, focus: { ...el.selection.focus } };
      const layer = el.shadowRoot?.querySelector(".uw-layer") ?? document.body;
      const r = await editSpreadsheet(layer, lang3, blankXlsx(lang3));
      if (!r || !c.api?.session) return false;
      el.setSelection?.(sel.anchor, sel.focus);
      await el.insertImage(r.png, "png", { ole: { progId: "Excel.Sheet.12", data: r.xlsx, ext: "xlsx" }, widthTwips: r.widthTwips, heightTwips: r.heightTwips });
      return true;
    }),
    editEmbeddedObject: ((run2) => editEmbedded(c, run2)),
    tableStyleList: (async () => tableStyleListNow(c) ?? []),
    tableStyleXml: (async (nameOrId) => ask(c, "tableStyleXml", (b, s) => b.tableStyleXml(s, nameOrId))),
    tableStyleBases: () => ask(c, "tableStyleBases", (b, s) => b.tableStyleBases(s)) ?? [],
    newTableStyleId: ((name) => ask(c, "newTableStyleId", (b, s) => b.newTableStyleId(s, name)) ?? name),
    saveTableStyle: ((xml, opts = {}) => {
      if (locked2(c) || !/w:styleId="([^"]+)"/.test(xml ?? "")) return false;
      return command(c, { t: "table", v: { t: "saveTableStyle", xml, ...opts?.apply ? { apply: true } : {}, ...opts?.basedOnName ? { basedOnName: opts.basedOnName } : {} } }, "saveTableStyle");
    })
  };
}

// src/rust-engine-completion.ts
var hooked2 = /* @__PURE__ */ new WeakSet();
function install(c) {
  const ed = c.ed;
  a2Hooks.set(c.o, {
    first: (e) => pickMouseDown(c, e) || tableMouseDown(c, e) || selectObjectsMouseDown(c, e),
    wrap: (e) => {
      if (c.wrap === null) return false;
      if (wrapPointsMouseDown(c, e)) return true;
      c.wrap = null;
      c.wrapLive = null;
      return false;
    },
    key: (e) => tableKey(c, e) || objectsKey(c, e),
    paintHandle: (h, ctx, scale, dpr) => paintWrapHandle(c, h, ctx, scale, dpr),
    wrapHover: (e) => {
      if (wrapPointAt(c, e)) {
        ed.el.style.cursor = "move";
        return true;
      }
      return false;
    },
    tableHover: (e) => tableMouseMove(c, e)
  });
  const hk = ed.hooks;
  const elx = ed.el;
  elx.paintTableAdorners = (ctx, page) => paintTableAdorners(c, ctx, page);
  (hk.overlay ?? hk.paint).unshift((ctx, page) => {
    elx.paintTableAdorners(ctx, page);
    paintObjects(c, ctx, page);
  });
  ed.hooks.dbl.unshift((e) => oleDblClick(c, e));
  ed.hooks.adopt.push(() => {
    c.tableHover = null;
    c.tableDrag = null;
    c.wrap = null;
    c.wrapLive = null;
    c.picking = false;
    c.lasso = null;
    c.multiDrag = null;
    c.pushedPath = null;
    pushDocumentPath(c);
  });
  installDocumentPath(c);
}
function completionHandlers(ed) {
  const c = cstate(ed);
  if (c.api && !hooked2.has(ed) && ed.hooks) {
    hooked2.add(ed);
    install(c);
  }
  const all = { ...listsHandlers(ed), ...pasteHandlers(ed), ...tablesHandlers(ed), ...objectsHandlersA2(ed), ...previewHandlers(ed) };
  for (const [k, f] of Object.entries(all)) {
    all[k] = (...a) => {
      if (c.api?.session) return f(...a);
      try {
        const r = f(...a);
        return r instanceof Promise ? r.catch(() => void 0) : r;
      } catch {
        return void 0;
      }
    };
  }
  return all;
}
function completionTableStyles(ed) {
  return tableStyleListNow(cstate(ed));
}
var completionTableStyleThumb2 = completionTableStyleThumb;
function completionRingKinds(api, items) {
  if (!api?.module) return items;
  completionClipKinds({ api }, items);
  return items;
}

// src/rust-review-clipboard.ts
var DEFAULTS = { within: "keep", between: "keep", other: "default" };
async function writeClipboard(text, html) {
  try {
    const CI = globalThis.ClipboardItem;
    if (html && CI && navigator.clipboard?.write) {
      await navigator.clipboard.write([new CI({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
      return;
    }
    await navigator.clipboard?.writeText(text);
  } catch {
  }
}
async function readClipboard() {
  const d = { text: "" };
  try {
    const cb2 = navigator.clipboard;
    if (cb2?.read) {
      for (const it of await cb2.read()) {
        if (it.types.includes("text/plain")) d.text = await (await it.getType("text/plain")).text();
        if (it.types.includes("text/html")) d.html = await (await it.getType("text/html")).text();
        const img = it.types.find((t) => /^image\/(png|jpeg|gif|bmp|webp)$/.test(t));
        if (img) d.image = { data: new Uint8Array(await (await it.getType(img)).arrayBuffer()), ext: img.slice(6).replace("jpeg", "jpg") };
      }
    } else d.text = await cb2?.readText() ?? "";
  } catch {
    return null;
  }
  return d;
}
jobKinds.set("readClipboard", async () => {
  const d = await readClipboard();
  if (!d) return { t: "failed" };
  let tree;
  if (d.html) {
    try {
      tree = encodePaste(d.html, fragmentOf).bytes;
    } catch {
      tree = void 0;
    }
  }
  return { t: "clipboard", text: d.text, ...tree ? { htmlTree: tree } : {}, ...d.image ? { image: d.image } : {} };
});
function clipboardHandlers(c) {
  let defaults = { ...DEFAULTS };
  let pushed = "";
  const pushDefaults = () => {
    if (!c.s) return;
    const now2 = JSON.stringify(defaults);
    if (now2 === pushed) return;
    pushed = now2;
    c.raw({ t: "clipboard", v: { t: "setPasteDefaults", defaults } });
  };
  const listeners = /* @__PURE__ */ new Set();
  const notify = () => {
    for (const f of listeners) f();
  };
  const copy = async () => {
    const s = c.s;
    if (!s) return;
    s.command({ t: "clipboard", v: { t: "copy" } });
    const cp = s.copied();
    if (!cp) return;
    notify();
    await writeClipboard(cp.text, cp.html || void 0);
  };
  const paste = async (mode) => {
    if (!c.s || c.locked()) return;
    const d = await readClipboard();
    if (!c.s) return;
    pushDefaults();
    let tree;
    if (d?.html) {
      try {
        tree = encodePaste(d.html, fragmentOf).bytes;
      } catch (err2) {
        c.api?.warnOnce("paste-tree", '[universal-write] engine="rust": the HTML paste tree failed (pasting the text)', err2);
      }
    }
    const text = d?.text ?? (c.s.copied()?.text ?? "");
    c.run({ t: "clipboard", v: { t: "pasteData", text, ...tree ? { html: tree } : {}, ...d?.image ? { image: d.image } : {}, rich: "withRich", ...mode ? { mode } : {}, layout: {} } }, "paste");
  };
  const items = () => {
    const r = c.q({ t: "clipboardItems" });
    return completionRingKinds(c.api, (r?.items ?? []).map((x2) => ({ id: x2.id, text: x2.text, kind: "text", at: Date.UTC(x2.at.utc.year, x2.at.utc.month - 1, x2.at.utc.day, x2.at.utc.hour, x2.at.utc.minute) })));
  };
  const handlers = {
    copy: (() => copy()),
    /** the TS `cut()`: the session's cut (a drawing object, the cells' rules, the text) copies first; then the system
     *  clipboard gets the copy (the TS awaits the write before deleting: the same end state) */
    cut: (async () => {
      const s = c.s;
      if (!s) return;
      c.run({ t: "clipboard", v: { t: "cut" } }, "cut");
      const cp = s.copied();
      if (!cp) return;
      notify();
      await writeClipboard(cp.text, cp.html || void 0);
    }),
    paste: ((mode) => paste(mode)),
    pastePlain: (() => paste("text")),
    pasteSpecialFormats: (async () => {
      const s = c.s, api = c.api;
      if (!s || !api) return { formats: [], link: false, source: "" };
      const o = s.command({ t: "clipboard", v: { t: "pasteSpecialFormats" } });
      if (o?.t === "jobs") await runJobs(api, o, "pasteSpecialFormats", false);
      if (c.s !== s) return { formats: [], link: false, source: "" };
      const v = c.q({ t: "pasteSpecialFormats" })?.value;
      return { formats: v?.formats ?? [], link: !!v?.link, source: v?.source ?? "" };
    }),
    pasteSpecial: (async (format, o = {}) => {
      if (!c.s || c.locked()) return;
      if (completionPasteLink(c.ed, format, o)) return;
      c.run({ t: "clipboard", v: { t: "pasteSpecial", format, link: !!o.link, layout: {} } }, "pasteSpecial");
    }),
    /** ED-305: the ring of THIS session (the TS ring is page-global) */
    clipboardItems: (() => items()),
    pasteClipboardItem: ((id, mode) => {
      pushDefaults();
      c.run({ t: "clipboard", v: { t: "pasteClipboardItem", id, ...mode ? { mode } : {}, layout: {} } }, "pasteClipboardItem");
    }),
    pasteAllClipboardItems: (() => {
      pushDefaults();
      c.run({ t: "clipboard", v: { t: "pasteAllClipboardItems", layout: {} } }, "pasteAllClipboardItems");
    }),
    removeClipboardItem: ((id) => {
      c.run({ t: "clipboard", v: { t: "removeClipboardItem", id } }, "removeClipboardItem");
      notify();
    }),
    clearClipboardItems: (() => {
      c.run({ t: "clipboard", v: { t: "clearClipboardItems" } }, "clearClipboardItems");
      notify();
    }),
    onClipboardChange: ((f) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    })
  };
  const installDefaults = () => {
    const el = c.el;
    if (!el) return;
    const own = Object.getOwnPropertyDescriptor(el, "pasteDefaults");
    if (own?.value && typeof own.value === "object") defaults = { ...DEFAULTS, ...own.value };
    Object.defineProperty(el, "pasteDefaults", {
      configurable: true,
      enumerable: true,
      get: () => defaults,
      set: (v) => {
        defaults = { ...DEFAULTS, ...v };
        pushDefaults();
      }
    });
  };
  const adopt = () => {
    pushed = "";
    pushDefaults();
  };
  return { handlers, adopt, installDefaults, notify, pushDefaults };
}
function keyHook(c, h, pushDefaults) {
  const el = () => c.el;
  const sync3 = () => {
    const x2 = c.el;
    x2?.onSelectionChange?.();
    x2?.chromeSync?.();
  };
  const ed = () => c.ed;
  return (e) => {
    if (!c.s) return false;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const lk = k.toLowerCase();
    const done2 = (f) => {
      e.preventDefault();
      f();
      sync3();
      return true;
    };
    const call2 = (m, ...a) => el()[m]?.(...a);
    if (k === "F9" && !ctrl && !e.altKey && !e.shiftKey) {
      return done2(() => {
        if (c.q({ t: "inTableOfContents" })) {
          const ev = new CustomEvent("uw-toc-update", { cancelable: true, detail: { scope: "selection" } });
          if (!c.el.dispatchEvent(ev)) return;
        }
        call2("updateFields", "selection");
      });
    }
    if (ctrl && !e.altKey && e.code === "KeyV") {
      pushDefaults();
      return false;
    }
    if (ctrl && !e.altKey && (e.code === "Minus" || e.code === "NumpadSubtract")) {
      return done2(() => {
        if (!c.locked()) call2("pasteText", e.shiftKey ? "\u2011" : "\xAD");
      });
    }
    const docEdge = () => {
      const info = c.s.storyInfo();
      const to = k === "Home" ? { para: 0, offset: 0 } : { para: Math.max(0, info.paras - 1), offset: info.lastLength };
      ed()["setSelection"]?.call(c.ed, e.shiftKey ? c.el.selection.anchor : to, to);
    };
    const page = () => {
      const host = c.el;
      host.scrollTop += host.clientHeight * 0.9 * (k === "PageUp" ? -1 : 1);
      for (let i2 = 0; i2 < 20; i2++) call2("moveCaret", k === "PageUp" ? "up" : "down", e.shiftKey);
    };
    if ((k === "PageUp" || k === "PageDown") && (ctrl || e.altKey)) return done2(page);
    if (k === "Tab" && (ctrl || e.altKey)) return done2(() => {
      ed()["tab"]?.call(c.ed, e.shiftKey);
    });
    if (!e.altKey) return false;
    if (ctrl) {
      if (!e.shiftKey && (lk === "f" || lk === "d")) return false;
      if (k === "ArrowLeft" || k === "ArrowRight") return done2(() => call2("moveWord", k === "ArrowRight" ? 1 : -1, e.shiftKey));
      if (k === "Backspace" || k === "Delete") return done2(() => call2("deleteWord", k === "Delete" ? 1 : -1));
      if (lk === "c") return done2(() => {
        void h["copy"]();
      });
      if (lk === "x") return done2(() => {
        void h["cut"]();
      });
      if (lk === "v" && e.code === "KeyV") return done2(() => {
        c.el.dispatchEvent(new CustomEvent("uw-paste-special"));
      });
      const map = {
        b: () => call2("toggleRunProp", "bold"),
        i: () => call2("toggleRunProp", "italic"),
        u: () => call2("toggleRunProp", "underline"),
        z: () => call2("undo"),
        y: () => call2("redo"),
        a: () => call2("selectAll"),
        e: () => call2("setAlignment", "center"),
        l: () => call2("setAlignment", "left"),
        r: () => call2("setAlignment", "right"),
        j: () => call2("setAlignment", "both")
      };
      const fn2 = map[lk];
      if (fn2) return done2(() => {
        if (c.locked() && lk !== "a" && lk !== "z" && lk !== "y") return;
        fn2();
      });
      if (k === "Home" || k === "End") return done2(docEdge);
      if (k === "Enter") {
        return done2(() => {
          if (storyCtx2(c)?.kind === "note") return;
          call2(e.shiftKey ? "insertColumnBreak" : "insertPageBreak");
        });
      }
      if (k === "ArrowUp" || k === "ArrowDown") return done2(() => call2("moveCaret", k === "ArrowUp" ? "up" : "down", e.shiftKey));
      return false;
    }
    const nav = {
      ArrowLeft: () => call2("moveCaret", "left", e.shiftKey),
      ArrowRight: () => call2("moveCaret", "right", e.shiftKey),
      ArrowUp: () => call2("moveCaret", "up", e.shiftKey),
      ArrowDown: () => call2("moveCaret", "down", e.shiftKey),
      Home: () => call2("moveCaret", "home", e.shiftKey),
      End: () => call2("moveCaret", "end", e.shiftKey),
      Enter: () => call2("pressEnter"),
      Backspace: () => {
        if (!c.locked()) c.api.apply(c.s.backspace(), "backspace");
      },
      Delete: () => {
        if (!c.locked()) c.api.apply(c.s.delete(), "delete");
      }
    };
    const fn = nav[k];
    return fn ? done2(fn) : false;
  };
}

// src/external-link.ts
var EXTERNAL_LINK = /^(https?|mailto):/i;
var EXTERNAL_LINK_FEATURES = "noopener,noreferrer";
function openExternalLink(url, open = (u, t, f) => window.open(u, t, f)) {
  if (!EXTERNAL_LINK.test(url)) return false;
  open(url, "_blank", EXTERNAL_LINK_FEATURES);
  return true;
}
function openHostLink(host, url) {
  const target = url.trim();
  if (!host?.openLink || !target || target.startsWith("#")) return false;
  try {
    void Promise.resolve(host.openLink(target)).catch(() => void 0);
  } catch {
  }
  return true;
}

// src/revisions.ts
var COLOR_NAMES = {
  C00000: { en: "Dark Red", pt: "Vermelho Escuro", es: "Rojo oscuro" },
  FF0000: { en: "Red", pt: "Vermelho", es: "Rojo" },
  FFC000: { en: "Orange", pt: "Laranja", es: "Naranja" },
  FFFF00: { en: "Yellow", pt: "Amarelo", es: "Amarillo" },
  "92D050": { en: "Light Green", pt: "Verde Claro", es: "Verde claro" },
  "00B050": { en: "Green", pt: "Verde", es: "Verde" },
  "00B0F0": { en: "Light Blue", pt: "Azul Claro", es: "Azul claro" },
  "0070C0": { en: "Blue", pt: "Azul", es: "Azul" },
  "002060": { en: "Dark Blue", pt: "Azul Escuro", es: "Azul oscuro" },
  "7030A0": { en: "Purple", pt: "Roxo", es: "P\xFArpura" },
  "000000": { en: "Black", pt: "Preto", es: "Negro" },
  FFFFFF: { en: "White", pt: "Branco", es: "Blanco" }
};
var tx = (lang3, en, pt2, es) => lang3 === "en" ? en : lang3 === "es" ? es : pt2;
var len = (tw, lang3) => lang3 !== "en" ? `${(Math.round(tw / 1440 * 2.54 * 100) / 100).toLocaleString(uiLocale(lang3))} cm` : `${Math.round(tw / 1440 * 100) / 100}"`;
var pt = (v, lang3) => `${lang3 !== "en" ? String(v).replace(".", ",") : v} pt`;
function runParts(old, now2, lang3) {
  const en = lang3 === "en";
  const T = (e, p, s) => tx(lang3, e, p, s);
  const font = [];
  const rest = [];
  if (!!now2.bold !== !!old.bold) font.push(now2.bold ? T("Bold", "Negrito", "Negrita") : T("Not Bold", "N\xE3o Negrito", "No Negrita"));
  if (!!now2.italic !== !!old.italic) font.push(now2.italic ? T("Italic", "It\xE1lico", "Cursiva") : T("Not Italic", "N\xE3o It\xE1lico", "No Cursiva"));
  if (now2.szHalfPt !== old.szHalfPt && now2.szHalfPt !== void 0) font.push(pt(now2.szHalfPt / 2, lang3));
  if (now2.fontAscii !== old.fontAscii && now2.fontAscii) font.push(`${T("(Default)", "(Padr\xE3o)", "(Predeterminado)")} ${now2.fontAscii}`);
  if (!!now2.underline !== !!old.underline || now2.underlineStyle !== old.underlineStyle) rest.push(now2.underline ? T("Underline", "Sublinhado", "Subrayado") : T("No underline", "Sem sublinhado", "Sin subrayado"));
  if (!!now2.strike !== !!old.strike) rest.push(now2.strike ? T("Strikethrough", "Tachado", "Tachado") : T("Not Strikethrough", "N\xE3o Tachado", "No Tachado"));
  if (!!now2.doubleStrike !== !!old.doubleStrike) rest.push(now2.doubleStrike ? T("Double strikethrough", "Tachado duplo", "Doble tachado") : T("Not Double strikethrough", "N\xE3o Tachado duplo", "No Doble tachado"));
  if (now2.vertAlign !== old.vertAlign) {
    rest.push(now2.vertAlign === "superscript" ? T("Superscript", "Sobrescrito", "Super\xEDndice") : now2.vertAlign === "subscript" ? T("Subscript", "Subscrito", "Sub\xEDndice") : T("Not Superscript/ Subscript", "N\xE3o Sobrescrito/ Subscrito", "No Super\xEDndice/ Sub\xEDndice"));
  }
  if (!!now2.allCaps !== !!old.allCaps) rest.push(now2.allCaps ? T("All caps", "Todas em Mai\xFAsculas", "May\xFAsculas") : T("Not All caps", "N\xE3o Todas em Mai\xFAsculas", "No May\xFAsculas"));
  if (!!now2.smallCaps !== !!old.smallCaps) rest.push(now2.smallCaps ? T("Small caps", "Versalete", "Versalitas") : T("Not Small caps", "N\xE3o Versalete", "No Versalitas"));
  if (now2.color !== old.color) {
    const c = (now2.color ?? "").toUpperCase();
    const name = COLOR_NAMES[c]?.[lang3];
    const rgb = c.length === 6 ? [0, 2, 4].map((i2) => parseInt(c.slice(i2, i2 + 2), 16)) : null;
    const label = !c ? T("Auto", "Autom\xE1tica", "Autom\xE1tico") : name ?? (rgb ? en ? `Custom Color(RGB(${rgb.join(",")}))` : `${T("", "Cor Personalizada", "Color personalizado")}(RGB(${rgb.join(";")}))` : c);
    rest.push(`${T("Font color", "Cor da fonte", "Color de fuente")}: ${label}`);
  }
  if (now2.highlight !== old.highlight) rest.push(now2.highlight ? T("Highlight", "Realce", "Resaltar") : T("Not Highlight", "Sem realce", "No Resaltar"));
  if ((now2.charSpacingTwips ?? 0) !== (old.charSpacingTwips ?? 0)) {
    const v = (now2.charSpacingTwips ?? 0) / 20;
    rest.push(v === 0 ? T("Not Expanded by / Condensed by", "N\xE3o Expandido por / Condensado por", "No Expandido / Comprimido") : v > 0 ? `${T("Expanded by", "Expandido por", "Expandido")}  ${pt(v, lang3)}` : `${T("Condensed by", "Condensado por", "Comprimido")}  ${pt(-v, lang3)}`);
  }
  return [...font.length ? [`${T("Font", "Fonte", "Fuente")}: ${font.join(", ")}`] : [], ...rest];
}
function paraParts(old, now2, lang3, styleName) {
  const en = lang3 === "en";
  const T = (e, p, s) => tx(lang3, e, p, s);
  const out = [];
  if (now2.styleId !== old.styleId) out.push(now2.styleId ? styleName(now2.styleId) : "Normal");
  if (now2.numbering?.kind !== old.numbering?.kind) {
    out.push(!now2.numbering ? T("No bullets or numbering", "Sem marcadores ou numera\xE7\xE3o", "Sin vi\xF1etas ni numeraci\xF3n") : now2.numbering.kind === "bullet" ? T("Bulleted", "Com marcadores", "Con vi\xF1etas") : T("Numbered", "Numerada", "Numerado"));
  }
  if ((now2.alignment ?? "left") !== (old.alignment ?? "left")) {
    const a = now2.alignment ?? "left";
    out.push({ en: { left: "Left", center: "Centered", right: "Right", both: "Justified" }, pt: { left: "\xC0 esquerda", center: "Centralizado", right: "\xC0 direita", both: "Justificado" }, es: { left: "Izquierda", center: "Centrado", right: "Derecha", both: "Justificado" } }[lang3][a]);
  }
  const ind = [];
  if ((now2.indentLeftTwips ?? 0) !== (old.indentLeftTwips ?? 0) || (now2.indentFirstLineTwips ?? 0) < 0 && now2.indentFirstLineTwips !== old.indentFirstLineTwips) {
    ind.push(`${T("Left", "\xC0 esquerda", "Izquierda")}:  ${len(now2.indentLeftTwips ?? 0, lang3)}`);
  }
  if ((now2.indentFirstLineTwips ?? 0) !== (old.indentFirstLineTwips ?? 0)) {
    const f = now2.indentFirstLineTwips ?? 0;
    ind.push(f < 0 ? `${T("Hanging", "Deslocamento", "Francesa")}:  ${len(-f, lang3)}` : `${T("First line", "Primeira linha", "Primera l\xEDnea")}:  ${len(f, lang3)}`);
  }
  if (ind.length) out.push(`${T("Indent", "Recuo", "Sangr\xEDa")}: ${ind.join(", ")}`);
  if ((now2.indentRightTwips ?? 0) !== (old.indentRightTwips ?? 0)) out.push(`${T("Right", "\xC0 direita", "Derecha")}:  ${len(now2.indentRightTwips ?? 0, lang3)}`);
  if (now2.spaceBeforeTwips !== old.spaceBeforeTwips) out.push(`${T("Space Before", "Espa\xE7o Antes", "Espacio Antes")}:  ${pt((now2.spaceBeforeTwips ?? 0) / 20, lang3)}`);
  if (now2.spaceAfterTwips !== old.spaceAfterTwips) out.push(`${T("Space After", "Espa\xE7o Depois de", "Espacio Despu\xE9s")}:  ${pt((now2.spaceAfterTwips ?? 0) / 20, lang3)}`);
  if (now2.lineTwentieths !== old.lineTwentieths) {
    const l = now2.lineTwentieths ?? 240;
    const v = l === 240 ? T("single", "simples", "sencillo") : l === 480 ? T("Double", "Duplo", "Doble") : `${en ? l / 240 : String(l / 240).replace(".", ",")} ${T("lines", "linhas", "l\xEDneas")}`;
    out.push(`${T("Line spacing", "Espa\xE7amento entre linhas", "Interlineado")}:  ${v}`);
  }
  if (now2.shadingHex !== old.shadingHex) out.push(T("Pattern: Clear", "Padr\xE3o: Transparente", "Trama: Claro"));
  if (JSON.stringify(now2.borders ?? null) !== JSON.stringify(old.borders ?? null) || !!now2.boxBorder !== !!old.boxBorder) out.push(T("Border", "Borda", "Borde"));
  if (!!now2.pageBreakBefore !== !!old.pageBreakBefore) out.push(now2.pageBreakBefore ? T("Page break before", "Quebra de p\xE1gina antes", "Salto de p\xE1gina anterior") : T("No page break before", "Sem quebra de p\xE1gina antes", "Sin salto de p\xE1gina anterior"));
  return out;
}
function formatDescription(s, lang3, styleName = (id) => id) {
  if (s.kind !== "format" && s.kind !== "paraFormat" || !s.old || !s.now) return "";
  const parts = s.kind === "format" ? runParts(s.old, s.now, lang3) : paraParts(s.old, s.now, lang3, styleName);
  return `${tx(lang3, "Formatted", "Formatado", "Con formato")}: ${parts.join(", ")}`;
}

// src/rust-review-revisions.ts
var cmpPos = (a, b) => a.para - b.para || a.offset - b.offset;
function propsOf(p) {
  if (!p) return void 0;
  const { t: _t, ...rest } = p;
  const src = rest["src"];
  if (src && typeof src === "object" && "value" in src) rest["src"] = src.value;
  return rest;
}
function withMarkupDetail(o, mode) {
  if (!o || o.t !== "done") return o;
  return { ...o, events: o.events.map((e) => e.t === "uw-markup" ? { ...e, mode } : e) };
}
function authorSync(c) {
  let pushed = null;
  const sync3 = () => {
    const el = c.el;
    if (!el || !c.s) return;
    const a = el.author;
    if (a === pushed) return;
    pushed = a;
    c.raw({ t: "settings", v: { t: "setAuthor", name: a } });
  };
  const adopt = () => {
    pushed = null;
    sync3();
  };
  const install2 = () => {
    const el = c.el;
    if (!el) return;
    try {
      new MutationObserver(sync3).observe(el, { attributes: true, attributeFilter: ["author", "lang"] });
    } catch {
    }
    let proto = Object.getPrototypeOf(el);
    let d;
    while (proto && !(d = Object.getOwnPropertyDescriptor(proto, "author"))) proto = Object.getPrototypeOf(proto);
    const get = d?.get, set = d?.set;
    if (!get || !set || Object.getOwnPropertyDescriptor(el, "author")) return;
    Object.defineProperty(el, "author", {
      configurable: true,
      enumerable: !!d?.enumerable,
      get: () => get.call(el),
      set: (v) => {
        set.call(el, v);
        sync3();
      }
    });
  };
  return { sync: sync3, adopt, install: install2 };
}
function revisionHandlers(c, syncAuthor = () => {
}) {
  const tracking = () => c.q({ t: "tracking" }) ?? false;
  const markupMode = () => c.q({ t: "markupMode" }) ?? "all";
  const entries = () => c.q({ t: "revisionEntries" }) ?? [];
  const revCount = () => c.q({ t: "revisionCount" }) ?? 0;
  const authorColor = (a) => c.q({ t: "authorColorOf", author: a }) ?? "";
  const markupOptions = () => {
    const m = c.q({ t: "markupOptions" });
    if (!m) return { insertionsDeletions: true, formatting: true, comments: true, balloons: "mixed", authors: null };
    return { insertionsDeletions: !!m.insDel, formatting: !!m.formatting, comments: !!m.comments, balloons: m.balloons, authors: m.authors ? [...m.authors] : null };
  };
  const styleNames = () => {
    const ps = c.el?.paragraphStyles?.() ?? [];
    return new Map(ps.map((s) => [s.id, s.name]));
  };
  const getRevisions = () => {
    const el = c.el;
    if (!el || !c.s) return [];
    const lang3 = uiLang(el);
    const names = styleNames();
    const colors = /* @__PURE__ */ new Map();
    return entries().map(({ span: s, story }) => {
      let color = colors.get(s.author);
      if (color === void 0) {
        color = authorColor(s.author);
        colors.set(s.author, color);
      }
      const fmt = s.kind === "format" || s.kind === "paraFormat";
      const span = { ...s, old: propsOf(s.old), now: propsOf(s.now) };
      return {
        kind: s.kind,
        author: s.author,
        ...s.date ? { date: s.date } : {},
        ...s.dateUtc ? { dateUtc: s.dateUtc } : {},
        ...s.move ? { move: true } : {},
        ...s.mark ? { mark: true } : {},
        text: s.text,
        ...fmt ? { description: formatDescription(span, lang3, (id) => names.get(id) ?? id) } : {},
        story,
        color
      };
    });
  };
  const atCaret = () => {
    const el = c.el;
    if (!el) return -1;
    const f = el.selection.focus;
    const all = entries();
    const body = all.map((e, i2) => ({ s: e.span, i: i2, body: e.loc.t === "body" })).filter((x2) => x2.body);
    const text = body.filter((x2) => x2.s.kind !== "paraFormat");
    const end = (s) => ({ para: s.endPara ?? s.para, offset: s.mark ? s.end + 1 : s.end });
    const hit = text.find((x2) => cmpPos({ para: x2.s.para, offset: x2.s.start }, f) <= 0 && cmpPos(f, end(x2.s)) < 0) ?? text.find((x2) => cmpPos(f, { para: x2.s.endPara ?? x2.s.para, offset: x2.s.end }) === 0) ?? body.find((x2) => x2.s.para === f.para && x2.s.kind === "paraFormat");
    return hit ? hit.i : -1;
  };
  const scrollSel = () => {
    const el = c.el;
    if (el) scrollToPos(c, el.selection.anchor);
  };
  return {
    toggleTrackChanges: ((on) => {
      if (!c.s) return;
      const next = on ?? !tracking();
      if (next === tracking()) return;
      syncAuthor();
      c.run({ t: "settings", v: { t: "setTracking", on: next } }, "toggleTrackChanges");
    }),
    isTrackingChanges: (() => tracking()),
    setMarkupMode: ((mode) => {
      if (!c.s || mode === markupMode()) return;
      const o = withMarkupDetail(c.s.command({ t: "settings", v: { t: "setMarkup", mode } }), mode);
      c.api.apply(o, "setMarkupMode");
      if (!(o?.t === "done" && (o.stories.length > 0 || o.formatting))) {
        c.api.relayoutNow();
        c.api.bumpGen();
      }
    }),
    getMarkupMode: (() => markupMode()),
    setMarkupOptions: ((opts) => {
      if (!c.s) return;
      const p = {};
      if (opts.insertionsDeletions !== void 0) p["insDel"] = opts.insertionsDeletions;
      if (opts.formatting !== void 0) p["formatting"] = opts.formatting;
      if (opts.comments !== void 0) p["comments"] = opts.comments;
      if (opts.balloons !== void 0) p["balloons"] = opts.balloons;
      if (opts.authors !== void 0) p["authors"] = opts.authors === null ? {} : { value: [...opts.authors] };
      const o = withMarkupDetail(c.s.command({ t: "revision", v: { t: "setMarkupOptions", ...p } }), markupMode());
      c.api.apply(o, "setMarkupOptions");
      if (!(o?.t === "done" && (o.stories.length > 0 || o.formatting))) {
        c.api.relayoutNow();
        c.api.bumpGen();
      }
    }),
    getMarkupOptions: (() => markupOptions()),
    revisionAuthors: (() => c.q({ t: "revisionAuthorsNow" }) ?? []),
    authorColor: ((a) => authorColor(a)),
    getRevisions: (() => getRevisions()),
    /** the TS `RevisionEntry` holds model objects (`para`, `list`, `owner`): the session's entries in the wire form (ED-312) */
    revisionSpans: (() => entries()),
    acceptRevisionAt: ((i2) => changed(c.run({ t: "revision", v: { t: "acceptAt", index: i2 } }, "acceptRevisionAt"))),
    rejectRevisionAt: ((i2) => changed(c.run({ t: "revision", v: { t: "rejectAt", index: i2 } }, "rejectRevisionAt"))),
    acceptChange: ((opts = {}) => {
      const o = c.run({ t: "revision", v: { t: "accept", moveNext: opts.moveNext ?? true } }, "acceptChange");
      if (o?.t === "done") scrollSel();
      return changed(o);
    }),
    rejectChange: ((opts = {}) => {
      const o = c.run({ t: "revision", v: { t: "reject", moveNext: opts.moveNext ?? true } }, "rejectChange");
      if (o?.t === "done") scrollSel();
      return changed(o);
    }),
    acceptAllChanges: ((opts = {}) => {
      if (!c.s || c.locked()) return 0;
      const n = revCount();
      syncAuthor();
      c.run({ t: "revision", v: { t: "acceptAll", shown: !!opts.shown, stopTracking: !!opts.stopTracking } }, "acceptAllChanges");
      return n - revCount();
    }),
    rejectAllChanges: ((opts = {}) => {
      if (!c.s || c.locked()) return 0;
      const n = revCount();
      c.run({ t: "revision", v: { t: "rejectAll", shown: !!opts.shown, stopTracking: !!opts.stopTracking } }, "rejectAllChanges");
      return n - revCount();
    }),
    nextChange: (() => {
      const o = c.run({ t: "revision", v: { t: "nextChange" } }, "nextChange");
      const ok = !!o && o.t === "done" && entries().some((e) => e.loc.t === "body");
      if (ok) scrollSel();
      return ok;
    }),
    previousChange: (() => {
      const o = c.run({ t: "revision", v: { t: "previousChange" } }, "previousChange");
      const ok = !!o && o.t === "done" && entries().some((e) => e.loc.t === "body");
      if (ok) scrollSel();
      return ok;
    }),
    selectRevision: ((i2) => {
      const e = entries()[i2];
      if (!e || !c.s) return false;
      if (e.loc.t === "body") {
        c.run({ t: "revision", v: { t: "selectRevision", index: i2 } }, "selectRevision");
        scrollSel();
        return true;
      }
      return false;
    }),
    revisionAtCaret: (() => {
      const i2 = atCaret();
      if (i2 < 0) return null;
      const r = getRevisions()[i2];
      return r ? { ...r, index: i2 } : null;
    }),
    /** balloons: the first line of each BODY entry's paragraph that holds the span (cells, headers/footers, notes: none, ED-304) */
    revisionAnchors: (() => {
      const el = c.el;
      const out = [];
      if (!el || !c.dl) return out;
      entries().forEach((e, index) => {
        if (e.loc.t !== "body") return;
        const s = e.span;
        for (const l of paraLines(c, s.para)) {
          let ls = l.start, le = l.end;
          if (l.o.length) {
            ls = Math.min(...l.o);
            le = Math.max(...l.o) + 1;
          }
          if (!s.mark && s.kind !== "paraFormat" && (le < s.start || ls > Math.max(s.start, s.end - 1))) continue;
          const px = linePx(el, l);
          if (px) out.push({ index, ...px });
          break;
        }
      });
      return out;
    })
  };
}
var runsCache = /* @__PURE__ */ new WeakMap();
function runsOf(c, para, fallback = "pt-BR") {
  const dl = c.dl;
  const key = `${para}|${fallback}`;
  let m = dl ? runsCache.get(dl) : void 0;
  if (dl && !m) {
    m = /* @__PURE__ */ new Map();
    runsCache.set(dl, m);
  }
  const hit = m?.get(key);
  if (hit) return hit;
  const rs = c.q({ t: "paraRuns", para, fallback }) ?? [];
  let acc = 0;
  const out = rs.map((r) => {
    const a = acc;
    acc += r.len;
    return { ...r, a, z: acc };
  });
  m?.set(key, out);
  return out;
}
function commentHandlers(c) {
  const comments = () => (c.q({ t: "comments" }) ?? []).map((x2) => ({ id: x2.id, ...x2.author !== void 0 ? { author: x2.author } : {}, text: x2.text }));
  const firstRun = (id) => {
    const n = c.s?.storyInfo().paras ?? 0;
    for (let p = 0; p < n; p++) {
      const r = runsOf(c, p).find((x2) => x2.commentIds?.includes(id));
      if (r) return { para: p, a: r.a, z: r.z };
    }
    return null;
  };
  return {
    getComments: (() => comments()),
    addComment: ((text, author) => {
      const el = c.el;
      if (!el || !c.s || !text.trim() || c.locked()) return null;
      const { anchor, focus } = el.selection;
      if (anchor.para === focus.para && anchor.offset === focus.offset) return null;
      const before = new Set(comments().map((x2) => x2.id));
      c.run({ t: "comment", v: { t: "add", text, author: author ?? el.author } }, "addComment");
      const added = comments().find((x2) => !before.has(x2.id));
      return added ? added.id : null;
    }),
    removeComment: ((id) => {
      c.run({ t: "comment", v: { t: "remove", id } }, "removeComment");
    }),
    goToComment: ((id) => {
      const r = firstRun(id);
      if (!r || !c.s || !c.api) return;
      c.api.apply(c.s.setSelection({ para: r.para, offset: r.a }, { para: r.para, offset: r.z }), "goToComment");
      const el = c.el;
      const l = paraLines(c, r.para)[0];
      const px = l ? linePx(el, l) : null;
      if (px) el.animateScrollTo(Math.max(0, px.topPx - 60));
    }),
    commentAnchorPx: ((id) => {
      const el = c.el;
      if (!el || !c.dl) return null;
      const r = firstRun(id);
      if (!r) return null;
      const l = paraLines(c, r.para)[0];
      return l ? linePx(el, l) : null;
    })
  };
}

// src/rust-review-find.ts
function errorText(el, e) {
  const pt2 = /^pt\b/i.test(el?.getAttribute("lang") ?? navigator.language ?? "");
  if (e.t === "pattern") return pt2 ? 'O texto em "Localizar" cont\xE9m uma express\xE3o n\xE3o v\xE1lida para o padr\xE3o coincidente.' : "The Find What text contains a Pattern Match expression which is not valid.";
  const v = e.t === "special" || e.t === "syntax" ? e.v : "";
  return pt2 ? `"${v}" n\xE3o \xE9 um caractere especial v\xE1lido para a caixa Localizar.` : `"${v}" is not a valid special character for the Find What box.`;
}
function findHandlers(c, view) {
  const nav = () => c.q({ t: "navigationResult" })?.value ?? null;
  const ref = () => c.q({ t: "referencesResult" })?.value ?? null;
  const query2 = (q) => ({ ...q, text: String(q["text"] ?? "") });
  const outcome = (f) => {
    if (!f) return { found: false };
    if (f.error) return { found: false, error: errorText(c.el, f.error) };
    return { found: !!f.found, ...f.wrapped ? { wrapped: true } : {} };
  };
  const headings = () => c.q({ t: "headings" }) ?? [];
  const boolOf = (r, o) => r?.t === "bool" ? r.v : changed(o);
  const scrollSel = () => {
    const el = c.el;
    if (el) scrollToPos(c, el.selection.anchor);
  };
  const setSel = (a, f, what) => {
    if (c.s && c.api) c.api.apply(c.s.setSelection(a, f), what);
  };
  const goToBookmark = (name) => {
    const o = c.run({ t: "find", v: { t: "goToBookmark", name } }, "goToBookmark");
    return boolOf(nav(), o);
  };
  const navigateTo = (link) => {
    if (typeof link !== "string" || !link.startsWith("#") || !c.s) return false;
    if (/^#_top$/i.test(link)) {
      toBody(c, "navigateTo");
      setSel({ para: 0, offset: 0 }, { para: 0, offset: 0 }, "navigateTo");
      c.el?.animateScrollTo(0);
      return true;
    }
    if (!/^#para:\d+$/.test(link) && goToBookmark(link.slice(1))) return true;
    if (storyCtx2(c)?.kind === "cell") c.run({ t: "context", v: { t: "exitCell" } }, "navigateTo");
    const pm = /^#para:(\d+)$/.exec(link);
    if (!pm) return false;
    const para = parseInt(pm[1], 10);
    const l = paraLines(c, para)[0];
    const px = l && c.el ? linePx(c.el, l) : null;
    if (!px) return false;
    c.el.animateScrollTo(Math.max(0, px.topPx - 60));
    return true;
  };
  const linkGroupAt = () => {
    const el = c.el;
    if (!el || !c.s) return null;
    const { anchor, focus } = el.selection;
    const at = anchor.para < focus.para || anchor.para === focus.para && anchor.offset <= focus.offset ? anchor : focus;
    const spans = runsOf(c, at.para).map((r) => ({ a: r.a, z: r.z, link: r.link, tip: r.linkTip }));
    const hit = spans.find((s) => s.link && s.a <= at.offset && at.offset <= s.z && s.z > s.a);
    if (!hit) return null;
    let from = hit.a, to = hit.z;
    for (const s of spans) if (s.link === hit.link) {
      if (s.z === from || s.a < from && s.z >= from) from = Math.min(from, s.a);
    }
    for (const s of spans) if (s.link === hit.link && s.a <= to && s.z > to) to = s.z;
    return { para: at.para, from, to, link: hit.link, ...hit.tip ? { tip: hit.tip } : {} };
  };
  const getBookmarks = (opts = {}) => {
    const list2 = (c.q({ t: "bookmarks", hidden: !!opts.hidden, byLocation: opts.sort === "location" }) ?? []).map((b) => ({ name: b.name, hidden: !!b.hidden, text: b.text }));
    if (opts.sort !== "location") list2.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "accent" }));
    return list2;
  };
  const getHeadings = () => headings().map((h) => ({ ...h, page: paraLines(c, h.para)[0]?.page ?? -1 }));
  return {
    // ── localizar e substituir ──
    findNextMatch: ((q, o = {}) => {
      if (!c.s) return { found: false };
      c.run({ t: "find", v: { t: "findNext", query: query2(q), direction: o.direction ?? "all" } }, "findNextMatch");
      const r = nav();
      return outcome(r?.t === "find" ? r : void 0);
    }),
    replaceMatch: ((q, replacement, o = {}) => {
      if (!c.s) return { found: false, replaced: false };
      c.run({ t: "find", v: { t: "replaceMatch", query: query2(q), replacement, direction: o.direction ?? "all", ...o.replaceFormat ? { replaceFormat: o.replaceFormat } : {} } }, "replaceMatch");
      const r = nav();
      if (r?.t === "replace") return { ...outcome(r.find), replaced: !!r.replaced };
      return { ...outcome(r?.t === "find" ? r : void 0), replaced: false };
    }),
    replaceAllMatches: ((q, replacement, o = {}) => {
      if (!c.s) return { count: 0 };
      c.run({ t: "find", v: { t: "replaceAll", query: query2(q), replacement, within: o.within ?? "document", ...o.replaceFormat ? { replaceFormat: o.replaceFormat } : {} } }, "replaceAllMatches");
      const r = nav();
      if (r?.t === "replace") {
        const e = outcome(r.find).error;
        return e ? { count: 0, error: e } : { count: r.count };
      }
      if (r?.t === "find" && r.error) return { count: 0, error: errorText(c.el, r.error) };
      return { count: r?.t === "count" ? r.v : 0 };
    }),
    highlightMatches: ((q, o = {}) => {
      if (!c.s) return 0;
      c.run({ t: "find", v: { t: "highlightMatches", query: query2(q), within: o.within ?? "document" } }, "highlightMatches");
      view.results = [];
      view.show = true;
      c.api?.paint();
      const r = nav();
      return r?.t === "count" ? r.v : 0;
    }),
    selectAllMatches: ((q, o = {}) => {
      if (!c.s) return 0;
      c.run({ t: "find", v: { t: "selectAllMatches", query: query2(q), within: o.within ?? "document" } }, "selectAllMatches");
      const r = nav();
      return r?.t === "count" ? r.v : 0;
    }),
    goTo: ((what, target = "") => {
      if (!c.s) return false;
      if (what === "page" || what === "line") {
        const el = c.el, dl = c.dl;
        if (!dl) return false;
        const t = target.trim();
        const rel = /^[+-]\d*$/.test(t) ? t.length > 1 ? parseInt(t, 10) : t[0] === "-" ? -1 : 1 : t === "" ? 1 : null;
        const abs = rel === null && /^\d+$/.test(t) ? parseInt(t, 10) : null;
        if (what === "page") {
          const n = dl.pages.length;
          if (!n) return false;
          const cur2 = c.api?.caret()?.page ?? 0;
          const page = abs !== null ? Math.min(n, Math.max(1, abs)) - 1 : Math.min(n - 1, Math.max(0, cur2 + (rel ?? 1)));
          c.el.goToPage(page);
          return true;
        }
        const lines = Array.from({ length: dl.pages.length }, (_, p) => c.s.pageLines(dl.inner, p)).flat();
        if (!lines.length) return false;
        const f = el.selection.focus;
        const own = lines.filter((l2) => l2.para === f.para);
        const ci = lines.findIndex((l2) => l2.para === f.para && f.offset >= l2.start && (f.offset < l2.end || l2 === own[own.length - 1]));
        const cur = ci < 0 ? -0.5 : ci;
        let l;
        if (abs !== null) l = lines[Math.min(lines.length, Math.max(1, abs)) - 1];
        else {
          const r = rel ?? 1;
          const i2 = r > 0 ? Math.floor(cur) + r : Math.ceil(cur) + r;
          l = lines[Math.min(lines.length - 1, Math.max(0, i2))];
        }
        if (!l) return false;
        setSel({ para: l.para, offset: l.start }, { para: l.para, offset: l.start }, "goTo");
        return true;
      }
      const o = c.run({ t: "find", v: { t: "goTo", what, target } }, "goTo");
      return boolOf(nav(), o);
    }),
    goToPage: ((page) => {
      const el = c.el;
      const view2 = el?.view;
      if (el && (view2 === "web" || view2 === "draft" || view2 === "outline")) {
        const cuts = c.ed.continuousCuts?.(0) ?? [];
        const cv0 = el.canvases[0];
        const top = page === 0 ? 0 : cuts[page]?.[0];
        if (cv0 && top !== void 0) el.scrollTop = Math.max(0, cv0.offsetTop + top - 8);
        return;
      }
      const cv = el?.canvases[page];
      if (!el || !cv) return;
      el.scrollTop = Math.max(0, cv.offsetTop - 8);
      const first = c.s ? c.s.pageLines(c.dl.inner, page)[0] : void 0;
      if (first) setSel({ para: first.para, offset: first.start }, { para: first.para, offset: first.start }, "goToPage");
    }),
    getSelectionRanges: (() => c.q({ t: "selectionRanges" }) ?? []),
    setSelectionRanges: ((ranges) => {
      c.run({ t: "navigation", v: { t: "setSelectionRanges", ranges } }, "setSelectionRanges");
    }),
    // ── painel de navegação ──
    search: ((text, opts = {}) => {
      if (!c.s) return [];
      if (!text) {
        c.run({ t: "navigation", v: { t: "clearSearch" } }, "clearSearch");
        view.results = [];
        view.show = false;
        c.api?.paint();
        return [];
      }
      c.run({ t: "navigation", v: { t: "search", text, opts: { ...opts.matchCase ? { matchCase: true } : {}, ...opts.wholeWord ? { wholeWord: true } : {} } } }, "search");
      const rs = c.q({ t: "searchResults" }) ?? [];
      view.results = rs.map((r) => ({ key: searchLocKey(r.loc), start: r.start, end: r.end }));
      view.show = opts.highlight !== false;
      c.api?.paint();
      const pages = c.dl?.pages.length ?? 0;
      const all = Array.from({ length: pages }, (_, pg) => storyLines(c, pg));
      return rs.map((r) => {
        const key = searchLocKey(r.loc);
        let page = -1;
        all.forEach((ls, pg) => {
          if (ls.some((l) => l.key === key && l.kind !== "tb" && l.start <= r.start)) page = pg;
        });
        return { index: r.index, start: r.start, end: r.end, ...r.snippet, page, heading: r.heading, inTable: !!r.inTable };
      });
    }),
    clearSearch: (() => {
      if (!c.s) return;
      c.run({ t: "navigation", v: { t: "clearSearch" } }, "clearSearch");
      view.results = [];
      view.show = false;
      c.api?.paint();
    }),
    goToSearchResult: ((index) => {
      const o = c.run({ t: "navigation", v: { t: "goToSearchResult", index } }, "goToSearchResult");
      return boolOf(nav(), o);
    }),
    getHeadings: (() => getHeadings()),
    currentHeading: (() => c.q({ t: "currentHeading" }) ?? -1),
    goToHeading: ((index) => {
      const h = headings()[index];
      c.run({ t: "navigation", v: { t: "goToHeading", index } }, "goToHeading");
      if (h) scrollToPos(c, { para: h.para, offset: 0 }, 0);
    }),
    selectHeading: ((index) => {
      c.run({ t: "navigation", v: { t: "selectHeading", index } }, "selectHeading");
    }),
    promoteHeading: ((index) => changed(c.run({ t: "navigation", v: { t: "promoteHeading", index } }, "promoteHeading"))),
    demoteHeading: ((index) => changed(c.run({ t: "navigation", v: { t: "demoteHeading", index } }, "demoteHeading"))),
    moveHeading: ((index, before) => changed(c.run({ t: "navigation", v: { t: "moveHeading", index, before } }, "moveHeading"))),
    insertHeading: ((index, at) => changed(c.run({ t: "navigation", v: { t: "insertHeading", index, at } }, "insertHeading"))),
    deleteHeading: ((index) => changed(c.run({ t: "navigation", v: { t: "deleteHeading", index } }, "deleteHeading"))),
    // ── campos ──
    insertField: ((kind) => {
      const k = { PAGE: "page", NUMPAGES: "numPages", DATE: "date" }[kind];
      if (k) c.run({ t: "reference", v: { t: "insertField", kind: k } }, "insertField");
    }),
    insertDateTime: ((pattern, update = false, lang3) => {
      c.run({ t: "reference", v: { t: "insertDateTime", pattern, update, ...lang3 ? { lang: lang3 } : {} } }, "insertDateTime");
    }),
    dateTimeFormats: ((lang3) => (c.q({ t: "dateTimeFormats", ...lang3 ? { lang: lang3 } : {} }) ?? []).map((x2) => ({ pattern: x2.f0, sample: x2.f1 }))),
    insertDocumentInfo: ((kind, fileName = "") => {
      c.run({ t: "reference", v: { t: "insertDocumentInfo", kind, fileName } }, "insertDocumentInfo");
    }),
    insertAlignmentTab: ((alignment, relativeTo = "margin", leader = "none") => {
      c.run({ t: "reference", v: { t: "insertAlignmentTab", alignment, relativeTo, leader } }, "insertAlignmentTab");
    }),
    updateFields: ((scope = "all", toc = "all") => {
      if (!c.s || c.locked()) return 0;
      c.run({ t: "reference", v: { t: "updateFields", scope, toc } }, "updateFields");
      const r = ref();
      return r?.t === "count" ? r.v : 0;
    }),
    canInsertField: (() => c.q({ t: "canInsertField" }) ?? false),
    // ── sumário ──
    insertTableOfContents: ((opts = {}, replace) => boolOf(ref(), c.run({ t: "reference", v: { t: "insertTableOfContents", opts, ...replace !== void 0 ? { replace } : {} } }, "insertTableOfContents"))),
    insertTocTemplate: ((id) => boolOf(ref(), c.run({ t: "reference", v: { t: "insertTocTemplate", id } }, "insertTocTemplate"))),
    updateToc: ((mode = "all") => boolOf(ref(), c.run({ t: "reference", v: { t: "updateToc", mode } }, "updateToc"))),
    removeTableOfContents: (() => boolOf(ref(), c.run({ t: "reference", v: { t: "removeTableOfContents" } }, "removeTableOfContents"))),
    setTocLevel: ((level) => {
      c.run({ t: "reference", v: { t: "setTocLevel", level } }, "setTocLevel");
    }),
    markTocEntry: ((o) => boolOf(ref(), c.run({ t: "reference", v: { t: "markTocEntry", text: o.text, ...o.identifier !== void 0 ? { identifier: o.identifier } : {}, ...o.level !== void 0 ? { level: o.level } : {} } }, "markTocEntry"))),
    getTocLevel: (() => c.q({ t: "tocLevel" }) ?? 0),
    hasTableOfContents: (() => c.q({ t: "hasTableOfContents" }) ?? false),
    inTableOfContents: (() => c.q({ t: "inTableOfContents" }) ?? false),
    getTableOfContentsOptions: (() => c.q({ t: "tableOfContentsOptions" })?.value ?? null),
    tocTemplates: (() => (c.q({ t: "tocTemplates" }) ?? []).map((x2) => ({ id: x2.f0, name: x2.f1 }))),
    // ── legendas, referência cruzada, índice de ilustrações ──
    getCaptionLabels: (() => c.q({ t: "captionLabels" }) ?? []),
    addCaptionLabel: ((name) => boolOf(ref(), c.run({ t: "reference", v: { t: "addCaptionLabel", name } }, "addCaptionLabel"))),
    deleteCaptionLabel: ((name) => boolOf(ref(), c.run({ t: "reference", v: { t: "deleteCaptionLabel", name } }, "deleteCaptionLabel"))),
    getCaptionNumbering: ((label) => c.q({ t: "captionNumbering", label })),
    setCaptionNumbering: ((label, numbering) => {
      c.run({ t: "reference", v: { t: "setCaptionNumbering", label, numbering } }, "setCaptionNumbering");
    }),
    getAutoCaption: (() => {
      const v = c.q({ t: "autoCaption" })?.value;
      return v ? { table: { label: v.f0, position: v.f1 } } : void 0;
    }),
    setAutoCaption: ((auto) => {
      c.run({ t: "reference", v: { t: "setAutoCaption", ...auto?.table ? { auto: { f0: auto.table.label, f1: auto.table.position } } : {} } }, "setAutoCaption");
    }),
    captionTarget: (() => c.q({ t: "captionTarget" })?.value ?? null),
    nextCaptionNumber: ((label) => c.q({ t: "nextCaptionNumber", label }) ?? ""),
    insertCaption: ((opts) => boolOf(ref(), c.run({ t: "reference", v: { t: "insertCaption", ...opts } }, "insertCaption"))),
    crossReferenceKinds: ((type) => c.q({ t: "crossReferenceKinds", ty: type }) ?? []),
    getCrossReferenceItems: ((type, label) => c.q({ t: "crossReferenceItems", ty: type, ...label !== void 0 ? { label } : {} }) ?? []),
    insertCrossReference: ((opts) => {
      const { type, ...rest } = opts;
      return boolOf(ref(), c.run({ t: "reference", v: { t: "insertCrossReference", ty: type ?? rest["ty"], ...rest } }, "insertCrossReference"));
    }),
    getTableOfFiguresOptions: (() => c.q({ t: "tableOfFiguresOptions" })?.value ?? null),
    insertTableOfFigures: ((opts) => boolOf(ref(), c.run({ t: "reference", v: { t: "insertTableOfFigures", ...opts } }, "insertTableOfFigures"))),
    updateTableOfFigures: (() => boolOf(ref(), c.run({ t: "reference", v: { t: "updateTableOfFigures" } }, "updateTableOfFigures"))),
    // ── indicadores ──
    getBookmarks: ((opts) => getBookmarks(opts)),
    hasBookmark: ((name) => c.q({ t: "hasBookmark", name }) ?? false),
    insertBookmark: ((name) => {
      if (!c.s || c.locked() || !validBookmarkName(name)) return false;
      return c.run({ t: "bookmark", v: { t: "insert", name } }, "insertBookmark")?.t === "done";
    }),
    deleteBookmark: ((name) => {
      if (!c.s || c.locked() || !c.q({ t: "hasBookmark", name })) return false;
      return c.run({ t: "bookmark", v: { t: "delete", name } }, "deleteBookmark")?.t === "done";
    }),
    goToBookmark: ((name) => goToBookmark(name)),
    // ── hiperlinks ──
    insertHyperlink: ((opts) => {
      if (!c.s || c.locked()) return false;
      const o = {};
      for (const k of ["address", "anchor", "tip", "text"]) if (opts[k] !== void 0) o[k] = opts[k];
      return changed(c.run({ t: "bookmark", v: { t: "insertHyperlink", ...o } }, "insertHyperlink"));
    }),
    // 0.9.4: a boolean (false: nothing done), and without a selection the address goes in as typed (`text`) while the link is
    // the normalized one (the element checks it against `link-schemes` first)
    setLink: ((url, text) => {
      if (!c.s || c.locked() || url && !(c.q({ t: "canInsertField" }) ?? false)) return false;
      c.run({ t: "bookmark", v: { t: "setLink", ...url ? { url } : {}, ...url && text && text !== url ? { text } : {} } }, "setLink");
      return true;
    }),
    removeLink: (() => changed(c.run({ t: "bookmark", v: { t: "removeLink" } }, "removeLink"))),
    getLink: (() => {
      const g = linkGroupAt();
      if (!g || !c.s) return null;
      const text = (c.s.paraText(g.para) ?? "").slice(g.from, g.to);
      return { ...g.link.startsWith("#") ? { anchor: g.link.slice(1) } : { address: g.link }, ...g.tip ? { tip: g.tip } : {}, text };
    }),
    getLinkTargets: (() => ({
      headings: getHeadings().map((h) => ({ id: `p:${h.para}`, level: h.level, text: h.text })),
      bookmarks: getBookmarks({ sort: "name" }).map((b) => b.name)
    })),
    navigateTo: ((link) => navigateTo(link)),
    /** Ctrl+click on a hyperlink (pointer hook, universal-write.ts 10297): the external link or the internal target */
    __ctrlClick: ((e, hit) => {
      if (!e.ctrlKey || e.button !== 0 || !c.s) return false;
      for (const r of runsOf(c, hit.para)) {
        if (hit.offset >= r.a && hit.offset <= r.z && r.link) {
          if (openExternalLink(r.link)) return true;
          if (navigateTo(r.link)) return true;
          if (openHostLink(c.el?.host, r.link)) return true;
        }
      }
      return false;
    }),
    __scrollSel: (() => scrollSel())
  };
}

// src/rust-format-core.ts
var FormatCtx = class extends Ctx {
  st = { painter: false, painterLock: false, grid: false, bookmarks: false, hyph: false };
  /** the view family's `applyView(v)` (the shell engine's view; set by rust-format-view.ts): File > Save as XPS lays out the pages */
  viewApply = null;
  /** the format binding of the module of now (null without session or exports) */
  get fb() {
    return formatBindingOf(this);
  }
  /** `loadedFormat` (save('auto')): the session's (`Session::loaded_format`) */
  get loaded() {
    return loadedState(this)?.format ?? "docx";
  }
  /** a JSON read of the session (null without session or binding) */
  json(what, args = []) {
    const s = this.s, fb = this.fb;
    if (!s || !fb) return null;
    try {
      return fb.json(s, what, args);
    } catch (e) {
      this.api?.warnOnce(`fmt:${what}`, `[universal-write] engine="rust": read ${what} failed`, e);
      return null;
    }
  }
  /** a native-only command applied (the outcome, or null) */
  exec(what, args, name) {
    const s = this.s, fb = this.fb, api = this.api;
    if (!s || !fb || !api) return null;
    const o = fb.exec(s, what, args);
    api.apply(o, name);
    return o;
  }
  constructor(ed) {
    super(ed, apiOf(ed));
  }
};
var bindings2 = /* @__PURE__ */ new WeakMap();
function formatBindingOf(c) {
  const mod2 = c.api?.module;
  if (!mod2) return null;
  let b = bindings2.get(mod2);
  if (b === void 0) {
    try {
      b = bindFormat(mod2.exports, mod2.binding);
    } catch {
      b = null;
    }
    bindings2.set(mod2, b);
  }
  return b;
}
function loadedState(c) {
  const s = c.s, fb = formatBindingOf(c);
  if (!s || !fb) return null;
  try {
    return fb.json(s, 18);
  } catch {
    return null;
  }
}
function sync2(c) {
  const el = c.el;
  el?.onSelectionChange?.();
  el?.chromeSync?.();
}
function sectionColumns(sp, sect) {
  const marL = sp.marginLeftTwips;
  const contentW = Math.max(720, sp.pageWidthTwips - marL - sp.marginRightTwips);
  const n = Math.max(1, sp.cols?.count ?? 1);
  const defs = sect?.colDefs;
  const out = [];
  if (n > 1 && defs && defs.length >= n && sect?.equalWidth === false) {
    let x2 = marL;
    for (const d of defs.slice(0, n)) {
      out.push({ x: x2, w: d.w });
      x2 += d.w + d.space;
    }
  } else if (n > 1) {
    const space = sp.cols?.spaceTwips ?? 720;
    const w = (contentW - space * (n - 1)) / n;
    for (let k = 0; k < n; k++) out.push({ x: marL + k * (w + space), w });
  } else out.push({ x: marL, w: contentW });
  return out;
}

// src/rust-format-file.ts
function isOdt(bytes) {
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75) return false;
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(2e3, bytes.length)));
  return head.includes("application/vnd.oasis.opendocument.text");
}
var MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", bmp: "image/bmp", webp: "image/webp" };
var mimeFor = (ext) => MIME[ext.toLowerCase()] ?? `image/${ext.toLowerCase()}`;
function toBase64(bytes) {
  let bin = "";
  const chunk = 32768;
  for (let i2 = 0; i2 < bytes.length; i2 += chunk) bin += String.fromCharCode(...bytes.subarray(i2, i2 + chunk));
  return btoa(bin);
}
async function compress(images) {
  const MAX_DIM2 = 1200, QUALITY = 0.78, PASSTHROUGH_KB = 32;
  return Promise.all(images.map(async (img) => {
    if (img.data.byteLength <= PASSTHROUGH_KB * 1024) return [img.id, `data:${mimeFor(img.ext)};base64,${toBase64(img.data)}`];
    try {
      const blob = new Blob([img.data.slice().buffer], { type: mimeFor(img.ext) });
      const bmp = await createImageBitmap(blob);
      const scale = Math.min(1, MAX_DIM2 / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close?.();
      const uri = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => {
          if (!b) {
            reject(new Error("canvas.toBlob returned null"));
            return;
          }
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.onerror = () => reject(fr.error);
          fr.readAsDataURL(b);
        }, "image/jpeg", QUALITY);
      });
      return [img.id, uri];
    } catch {
      return [img.id, `data:${mimeFor(img.ext)};base64,${toBase64(img.data)}`];
    }
  }));
}
function fileHandlers(c, prev) {
  const ed = c.ed;
  const base = (name, args) => {
    const f = prev[name] ?? ed[name];
    return typeof f === "function" ? f.apply(prev[name] ? void 0 : c.ed, args) : void 0;
  };
  const session2 = () => {
    const s = c.s;
    if (!s) throw new Error("document not loaded");
    return s;
  };
  const exportText = async (markdown, title, opts = {}) => {
    const s = session2(), fb = c.fb;
    if (!fb) throw new Error('engine="rust": the export module is missing');
    const omit2 = opts.images === "omit";
    const uris = omit2 ? [] : await compress(fb.images(s));
    if (c.s !== s) throw new Error("document changed during the export");
    return fb.exportText(s, markdown, title, omit2, uris);
  };
  const exportOdt = (opts = {}) => {
    const s = session2(), fb = c.fb;
    if (!fb) throw new Error('engine="rust": the export module is missing');
    return fb.exportOdt(s, opts.images === "omit");
  };
  const loadOdt = (bytes, opts = {}) => {
    const api = c.api, fb = c.fb;
    if (!api || !fb) return;
    const prot = opts.protected ?? false;
    const s = fb.openOdt(api.ss, bytes, { protected: prot, author: api.el.author, clock: /* @__PURE__ */ new Date(), seed: 1 });
    api.adoptSession(s, null, prot);
  };
  const exportXps = () => {
    const fb = c.fb, api = c.api;
    if (!c.s || !c.dl || !fb || !api) throw new Error("document not loaded");
    const e = c.el;
    const view = e?.view ?? "print";
    const continuous = view === "web" || view === "draft" || view === "outline";
    const ed2 = c.ed;
    if (!continuous || !c.viewApply) {
      if (storyCtx2(c)?.kind === "cell") c.run({ t: "context", v: { t: "exitCell" } }, "exportXps");
      const dl = c.dl;
      if (!dl) throw new Error("no layout");
      try {
        return fb.xps(dl.inner);
      } finally {
        ed2.refresh();
      }
    }
    c.viewApply("print");
    try {
      api.relayoutNow();
      const dl = c.dl;
      if (!dl) throw new Error("no layout");
      return fb.xps(dl.inner);
    } finally {
      c.viewApply(view);
      api.relayoutNow();
    }
  };
  return {
    load: ((bytes, format = "auto", opts = {}) => {
      if (format === "odt" || format === "auto" && isOdt(bytes)) {
        loadOdt(bytes, { protected: opts.protected ?? false });
        return;
      }
      base("load", [bytes, format === "auto" ? "docx" : format, opts]);
    }),
    loadOdt,
    save: (async (format = "auto", opts = {}) => {
      const embed = opts.images !== false;
      const fmt = format === "auto" ? c.loaded : format;
      const el = c.el;
      switch (fmt) {
        case "odt":
          return exportOdt({ images: embed ? "embed" : "omit" });
        case "pdf":
          return el.exportPdf({ signal: opts.signal ?? null, monitor: opts.monitor ?? null });
        // gate W5
        case "html":
          return exportText(false, opts.title, { images: embed ? "data" : "omit" });
        case "markdown":
          return exportText(true, opts.title, { images: embed ? "data" : "omit" });
        case "xps":
          return exportXps();
        default:
          return el.saveDocxWithFonts();
      }
    }),
    exportOdt,
    exportHtml: ((title, opts) => exportText(false, title, opts)),
    exportMarkdown: ((title, opts) => exportText(true, title, opts)),
    exportXps,
    // ── imprimir: o código TS do elemento (setView, pageImageForPrint sobre a pintura roteada com printRender) ──
    /**
     * every image of the layout decoded (the TS awaits the decode promises before printing, 22924): each image asked once
     * (starts its decode), then the wait lasts while one is still LOADING — a failed decode (an undecodable picture) is
     * settled, as the TS placeholder; 30 s bound only against a decode that never ends
     */
    ensureImagesDecoded: (async () => {
      const dl = c.dl, api = c.api;
      const env = api?.paintEnv();
      if (!dl || !env || !api) return;
      for (const p of dl.pages) void p.items;
      const ids = dl.tables.images.map((_, i2) => i2);
      for (const i2 of ids) env.image(i2);
      const deadline = performance.now() + 3e4;
      while (c.dl === dl && performance.now() < deadline && ids.some((i2) => api.imageState(i2) === "loading")) {
        await new Promise((r) => setTimeout(r, 16));
      }
    })
  };
}

// src/rust-format-text.ts
function colorArg(c) {
  return typeof c === "string" ? { t: "hex", v: c.replace(/^#/, "").toUpperCase() } : { t: "theme", ...c };
}
function optColor(c) {
  if (c === void 0) return void 0;
  return c === null ? {} : { value: colorArg(c) };
}
var FX_KEYS = ["fill", "outline", "shadow", "reflection", "glow", "scene3d", "props3d"];
function fxToWire(v) {
  if (Array.isArray(v)) return v.map(fxToWire);
  if (!v || typeof v !== "object") return v;
  const o = {};
  for (const [k, x2] of Object.entries(v)) {
    o[k] = k === "mods" && Array.isArray(x2) ? x2.map((m) => Array.isArray(m) ? { f0: m[0], f1: m[1] } : m) : fxToWire(x2);
  }
  return o;
}
function fxFromWire(v) {
  if (Array.isArray(v)) return v.map(fxFromWire);
  if (!v || typeof v !== "object") return v;
  const o = {};
  for (const [k, x2] of Object.entries(v)) {
    o[k] = k === "mods" && Array.isArray(x2) ? x2.map((m) => m && typeof m === "object" && "f0" in m ? [m.f0, m.f1] : m) : fxFromWire(x2);
  }
  return o;
}
var OT_KEYS = ["ligatures", "numForm", "numSpacing", "stylisticSets", "cntxtAlts"];
function textHandlers(c) {
  const cmd2 = (v, what) => {
    c.run(v, what);
  };
  const fmt = (v, what) => cmd2({ t: "format", v }, what);
  const para = (v, what) => cmd2({ t: "paragraph", v }, what);
  const btn = () => {
    const el = c.el;
    return el?.underlineButtonStyle?.() ?? "single";
  };
  const runState = () => {
    const el = c.el;
    return el?.getSelectionState?.()?.run ?? {};
  };
  const F10 = () => c.q({ t: "referencesResult" })?.value ?? null;
  let statsCache = null;
  const F9 = () => c.q({ t: "navigationResult" })?.value ?? null;
  return {
    // ── Fonte ──
    setUnderlineColor: ((color) => {
      fmt({ t: "setUnderlineColor", ...color === null || color === void 0 ? {} : { color: colorArg(color) }, button: btn() }, "setUnderlineColor");
    }),
    setTextEffects: ((patch) => {
      const parts = Object.entries(patch ?? {}).filter(([k]) => FX_KEYS.includes(k)).map(([k, v]) => v === null || v === void 0 ? { t: k } : { t: k, value: fxToWire(v) });
      fmt({ t: "setTextEffects", patch: parts }, "setTextEffects");
    }),
    applyTextEffectPreset: ((index) => {
      fmt({ t: "applyTextEffectPreset", ...index === null || index === void 0 ? {} : { index } }, "applyTextEffectPreset");
    }),
    setOpenType: ((patch) => {
      const parts = Object.entries(patch ?? {}).filter(([k]) => OT_KEYS.includes(k)).map(([k, v]) => v === null || v === void 0 ? { t: k } : { t: k, value: v });
      fmt({ t: "setOpenType", patch: parts }, "setOpenType");
    }),
    setTextGradient: ((v) => {
      fmt({ t: "setTextGradient", ...v ? { v: { angleDeg: v.angleDeg, light: !!v.light } } : {} }, "setTextGradient");
    }),
    setFontFormat: ((f) => {
      if (!f) return;
      const el = c.el;
      if (typeof f["fontFamily"] === "string") void el?.ensureFontLoaded?.(f["fontFamily"]);
      if (typeof f["underline"] === "string" && f["underline"] !== "none") c.api?.setUlButton(f["underline"]);
      const w = {};
      for (const k of ["fontFamily", "sizePt", "bold", "italic", "underline", "strike", "doubleStrike", "superscript", "subscript", "smallCaps", "allCaps", "hidden", "scalePct", "spacingTwips", "positionHalfPt", "kernMinHalfPt"]) {
        if (f[k] !== void 0) w[k] = f[k];
      }
      const uc = optColor(f["underlineColor"]), col = optColor(f["color"]);
      if (uc) w["underlineColor"] = uc;
      if (col) w["color"] = col;
      fmt({ t: "setFontFormat", f: w }, "setFontFormat");
    }),
    /** `textEffects()`: the effects and typography at the caret (pending props first, as the toolbar state) */
    textEffects: (() => {
      const r = runState();
      const fx = r["textFx"], ot = r["openType"];
      return { ...fx ? { fx: fxFromWire(structuredClone(fx)) } : {}, ...ot ? { ot: { ...ot } } : {} };
    }),
    documentThemeColors: (() => c.json(5) ?? {
      dk1: "000000",
      lt1: "FFFFFF",
      dk2: "0E2841",
      lt2: "E8E8E8",
      accent1: "156082",
      accent2: "E97132",
      accent3: "196B24",
      accent4: "0F9ED5",
      accent5: "A02B93",
      accent6: "4EA72E",
      hlink: "467886",
      folHlink: "96607D"
    }),
    // ── Pincel de Formatação (o pincel fica no handle da sessão: CopyFormat; a trava e o estado na casca, como no TS) ──
    copyFormat: ((sticky = false) => {
      if (!c.s) return;
      const ok = c.q({ t: "copyFormat" });
      c.st.painter = ok !== false;
      c.st.painterLock = !!sticky;
      sync2(c);
    }),
    painterActive: (() => c.st.painter),
    painterSticky: (() => c.st.painter && c.st.painterLock),
    cancelFormatPainter: (() => {
      if (!c.st.painter) return;
      c.st.painter = false;
      c.st.painterLock = false;
      sync2(c);
    }),
    // ── Parágrafo ──
    getParagraphIndents: (() => {
      const a = c.q({ t: "paragraphIndents" });
      return a ? { left: a.left, right: a.right, firstLine: a.firstLine } : { left: 0, right: 0, firstLine: 0 };
    }),
    setParagraphIndents: ((ind) => {
      const p = {};
      for (const k of ["left", "right", "firstLine"]) if (ind?.[k] !== void 0) p[k] = ind[k];
      para({ t: "setParagraphIndents", ind: p }, "setParagraphIndents");
    }),
    setSpecialIndent: ((kind) => para({ t: "setSpecialIndent", kind }, "setSpecialIndent")),
    setIndentRight: ((twips) => para({ t: "setIndentRight", ...twips !== void 0 ? { twips } : {} }, "setIndentRight")),
    getTabStops: (() => {
      const tabs = (c.q({ t: "paragraphTabStops" }) ?? []).map((t) => ({ pos: t.pos, align: t.align, ...t.leader !== void 0 ? { leader: t.leader } : {} }));
      return { tabs: dedupeTabs(tabs), defaultTabTwips: c.json(4) ?? 708 };
    }),
    setTabStops: ((tabs, only) => {
      const t = (x2) => ({ pos: x2.pos, align: x2.align, ...x2.leader !== void 0 ? { leader: x2.leader } : {} });
      const o = only ? { ...only.add ? { add: only.add.map(t) } : {}, ...only.remove ? { remove: only.remove } : {} } : void 0;
      para({ t: "setTabStops", tabs: (tabs ?? []).map(t), ...o ? { only: o } : {} }, "setTabStops");
    }),
    getDefaultTabStop: (() => c.json(4) ?? 708),
    setDefaultTabStop: ((twips) => cmd2({ t: "textLayout", v: { t: "setDefaultTabStop", twips } }, "setDefaultTabStop")),
    getParagraphFlow: (() => c.s ? c.json(1) : null),
    setParagraphFlow: ((f) => {
      const w = {};
      for (const k of ["widowControl", "keepNext", "keepLines", "pageBreakBefore", "suppressLineNumbers", "suppressAutoHyphens", "textboxTightWrap"]) if (f?.[k] !== void 0) w[k] = f[k];
      para({ t: "setParagraphFlow", f: w }, "setParagraphFlow");
    }),
    getParagraphLayout: (() => c.s ? c.json(2) : null),
    setParagraphLayout: ((v) => {
      const sp = (x2) => x2 === "auto" ? { t: "auto" } : { t: "twips", v: x2 };
      const w = {};
      if (v?.left !== void 0) w["left"] = v.left;
      if (v?.right !== void 0) w["right"] = v.right;
      if (v?.before !== void 0) w["before"] = sp(v.before);
      if (v?.after !== void 0) w["after"] = sp(v.after);
      para({ t: "setParagraphLayout", v: w }, "setParagraphLayout");
    }),
    getParagraphBorders: (() => c.json(3) ?? {}),
    paragraphBorderSides: (() => c.q({ t: "paragraphBorderSides" }) ?? []),
    setParagraphBorders: ((sides) => {
      if (!sides) {
        para({ t: "setParagraphBorders" }, "setParagraphBorders");
        return;
      }
      const list2 = Object.entries(sides).filter(([, b]) => b !== void 0).map(([side, b]) => b === null ? { f0: side } : { f0: side, f1: b });
      para({ t: "setParagraphBorders", sides: list2 }, "setParagraphBorders");
    }),
    paragraphBorderPreset: ((kind) => para({ t: "paragraphBorderPreset", kind }, "paragraphBorderPreset")),
    toggleBorder: (() => para({ t: "toggleBorder" }, "toggleBorder")),
    insertHorizontalLine: (() => para({ t: "insertHorizontalLine" }, "insertHorizontalLine")),
    // ── Selecionar Texto com Formatação Semelhante ──
    selectSimilarFormatting: (() => {
      if (!c.s) return 0;
      const o = c.run({ t: "format", v: { t: "selectSimilarFormatting" } }, "selectSimilarFormatting");
      if (!o || o.t !== "done") return 0;
      const ranges = c.q({ t: "selectionRanges" }) ?? [];
      return Math.max(ranges.length, 1);
    }),
    // ── Hifenização Manual (a palavra proposta pela sessão, os padrões do ambiente da página) ──
    nextManualHyphenation: (async () => {
      const s = c.s, api = c.api, fb = c.fb;
      if (!s || !api || !fb) return null;
      const env = api.pageEnv;
      if (env) {
        try {
          for (const id of s.hyphenationPatterns(env.inner, ["pt-BR", "en", "es"])) {
            const text = await api.module.patternText(id);
            if (text) env.registerHyphenation(text);
          }
        } catch {
        }
        if (c.s !== s) return null;
        fb.hyphenation(s, env.inner);
      }
      c.st.hyph = true;
      c.run({ t: "reference", v: { t: "nextManualHyphenation" } }, "nextManualHyphenation");
      const r = F10();
      const v = r?.t === "hyphenation" ? r.value : void 0;
      if (!v) {
        c.st.hyph = false;
        return null;
      }
      return { word: v.word, lang: v.lang, points: [...v.points], suggested: v.suggested, limit: v.limit };
    }),
    applyManualHyphenation: ((letters) => cmd2({ t: "reference", v: { t: "applyManualHyphenation", letters } }, "applyManualHyphenation")),
    skipManualHyphenation: (() => cmd2({ t: "reference", v: { t: "skipManualHyphenation" } }, "skipManualHyphenation")),
    endManualHyphenation: (() => {
      c.st.hyph = false;
      cmd2({ t: "reference", v: { t: "endManualHyphenation" } }, "endManualHyphenation");
    }),
    // ── localizar / substituir simples (universal-write.ts 4741/4764: o texto dos parágrafos do modelo em edição) ──
    findNext: ((needle) => {
      const s = c.s, el = c.el;
      if (!s || !el || !needle) return false;
      const lower = String(needle).toLowerCase();
      const { para: startP, offset: startO } = el.selection.focus;
      const n = s.storyInfo().paras;
      for (let k = 0; k <= n; k++) {
        const pi = (startP + k) % n;
        const text = (s.paraText(pi) ?? "").toLowerCase();
        const idx = text.indexOf(lower, k === 0 ? startO : 0);
        if (idx >= 0) {
          c.api?.apply(s.setSelection({ para: pi, offset: idx }, { para: pi, offset: idx + needle.length }), "findNext");
          return true;
        }
      }
      return false;
    }),
    replaceAll: ((needle, replacement) => {
      if (!c.s || !needle) return 0;
      c.exec(3, [String(needle), String(replacement ?? "")], "replaceAll");
      const r = F9();
      return r?.t === "count" ? r.v : 0;
    }),
    countMatches: ((q, o = {}) => {
      if (!c.s || !q) return 0;
      return c.q({ t: "countMatches", query: { ...q, text: String(q["text"] ?? "") }, within: o.within ?? "document" }) ?? 0;
    }),
    getLinks: (() => c.json(7) ?? []),
    getCustomInlines: ((type) => c.json(8, type === void 0 ? [] : [type]) ?? []),
    hasExternalFields: (() => c.json(6) ?? false),
    styleKeyOf: ((id) => c.json(9, [String(id)]) ?? String(id)),
    ensureBuiltinStyle: ((name) => {
      if (!c.s) return name;
      c.exec(2, [String(name)], "ensureBuiltinStyle");
      return c.json(10, [String(name)]) ?? name;
    }),
    insertCustomInline: ((type, data, options = {}) => {
      const el = c.el;
      if (!c.s || c.locked()) return;
      const renderer = el?.inlineRenderers?.get(type)?.renderer;
      const fallbackText = options?.fallbackText ?? renderer?.toText?.(data) ?? String(data ?? "");
      let json = "null";
      try {
        json = JSON.stringify(data) ?? "null";
      } catch {
        json = "null";
      }
      const s = c.s, fb = c.fb, api = c.api;
      if (!fb || !api) return;
      const o = fb.exec(s, 1, [String(type), json, fallbackText]);
      if (o && o.t === "done") o.events = o.events.filter((e) => e.t !== "uw-custom-inline-inserted");
      if (!api.apply(o, "insertCustomInline")) return;
      c.el?.dispatchEvent(new CustomEvent("uw-custom-inline-inserted", { detail: { type, data, fallbackText } }));
    }),
    /** `stats()` (8919): pages, page and paragraph of the shell (RustEditor), the words and characters over `plainTextSlice` (a
     *  plugin inline counts as its alternative text, note marks not: the session's plain text, wave 7 — ED-20 superseded) */
    stats: (() => {
      const base = c.ed.stats();
      const dl = c.dl;
      if (!statsCache || statsCache.dl !== dl) {
        let words = 0, chars = 0;
        for (const t2 of c.json(16) ?? []) {
          chars += t2.length;
          words += (t2.match(/\S+/g) ?? []).length;
        }
        statsCache = { dl, words, chars };
      }
      const cont = continuousView(c);
      return { ...base, ...cont ? { pages: 1, page: 1 } : {}, words: statsCache.words, chars: statsCache.chars };
    }),
    /** `layoutPageCount()` (18539): the engine layout's pages; the TS Web/Draft/Outline views have no engine layout (0) */
    layoutPageCount: (() => continuousView(c) ? 0 : c.ed.layoutPageCount()),
    /** `currentPage()` (8831): one logical page in the continuous views */
    currentPage: (() => continuousView(c) ? 1 : c.ed.currentPage()),
    // ── consultas que o TS responde do estado da casca (o código TS no elemento) ──
    validBookmarkName: ((name) => validBookmarkName(name)),
    tocEntrySuggestion: (() => {
      const el = c.el;
      return (el?.selectedText?.() ?? "").replace(/[\r\n\t\u000B\f]+/g, " ").trim();
    })
  };
}
function continuousView(c) {
  const v = c.el?.view;
  return v === "web" || v === "draft" || v === "outline";
}
function pfmtTab(t) {
  return tabInfo(t);
}

// ../viewer/src/views.ts
var WEB_MARGIN = 288;
function webPageHeight(p) {
  let bottom = 0;
  for (const l of p.lines) if (/^b\d/.test(l.ref)) bottom = Math.max(bottom, l.y + l.height);
  const limit = bottom + 14400;
  for (const it of p.items) {
    const b = it.t === "rect" || it.t === "image" || it.t === "shape" ? it.y + it.h : it.t === "line" ? Math.max(it.y1, it.y2) : it.t === "glyphs" ? it.y : 0;
    if (b <= limit) bottom = Math.max(bottom, b);
  }
  return Math.min(p.heightTw, Math.max(1440, bottom + WEB_MARGIN));
}

// src/rust-format-view.ts
var DEFAULT_FONT_CSS = '"Liberation Sans"';
var BREAK_MARK_LABELS = {
  en: { page: "Page Break", column: "Column Break", section: "Section Break", nextPage: "Next Page", continuous: "Continuous", evenPage: "Even Page", oddPage: "Odd Page", nextColumn: "Next Column" },
  pt: { page: "Quebra de p\xE1gina", column: "Quebra de coluna", section: "Quebra de se\xE7\xE3o", nextPage: "Pr\xF3xima p\xE1gina", continuous: "Cont\xEDnua", evenPage: "P\xE1gina par", oddPage: "P\xE1gina \xEDmpar", nextColumn: "Pr\xF3xima coluna" },
  es: { page: "Salto de p\xE1gina", column: "Salto de columna", section: "Salto de secci\xF3n", nextPage: "P\xE1gina siguiente", continuous: "Continua", evenPage: "P\xE1gina par", oddPage: "P\xE1gina impar", nextColumn: "Columna siguiente" }
};
function viewHandlers(c, prev) {
  let zoomHooked = false;
  const vs = { sb: null, sections: /* @__PURE__ */ new Map(), sectionsOf: null };
  const mod2 = () => c.api?.module ?? null;
  const sb = () => {
    const m = mod2();
    if (!m) return null;
    if (!vs.sb) {
      try {
        vs.sb = bindStories(m.exports, m.binding);
      } catch {
        vs.sb = null;
      }
    }
    return vs.sb;
  };
  const section = (i2) => {
    if (vs.sectionsOf !== c.dl) {
      vs.sections.clear();
      vs.sectionsOf = c.dl;
    }
    if (!vs.sections.has(i2)) vs.sections.set(i2, c.json(12, [i2]));
    return vs.sections.get(i2) ?? null;
  };
  const sectionOfPage = (pg) => {
    const dl = c.dl;
    try {
      return dl && pg < dl.pages.length ? dl.inner.pageInfo(pg).section : 0;
    } catch {
      return 0;
    }
  };
  const el = () => c.el;
  const getRulerInfo = () => {
    const e = el(), s = c.s, dl = c.dl, fb = c.fb;
    if (!e || !s || !dl || !fb || e.view === "read" || e.view === "outline") return null;
    let rl = null;
    try {
      rl = fb.ruler(s, dl.inner);
    } catch {
      rl = null;
    }
    const pg = rl?.page ?? 0;
    const continuous = !!viewKind(e.view);
    const sec = section(continuous ? (c.json(17) ?? []).length : sectionOfPage(pg));
    const sp = sec?.sectPr;
    if (!sp) return null;
    const margins = { top: sp.marginTopTwips, right: sp.marginRightTwips, bottom: sp.marginBottomTwips, left: sp.marginLeftTwips };
    let columns = sectionColumns(sp, sec?.sect);
    let frame;
    let indents;
    let tabs;
    if (rl?.frame && rl.pfmt) {
      frame = { x0: rl.x + rl.frame[0], x1: rl.x + rl.frame[1] };
      indents = { left: rl.pfmt.left, right: rl.pfmt.right, firstLine: rl.pfmt.firstLine };
      tabs = rl.pfmt.tabs.map(pfmtTab);
    } else {
      const x0 = sp.marginLeftTwips;
      frame = { x0, x1: x0 + Math.max(720, sp.pageWidthTwips - sp.marginLeftTwips - sp.marginRightTwips) };
      const h = e;
      indents = h.getParagraphIndents();
      tabs = h.getTabStops().tabs;
    }
    if (e.view === "web") {
      const m = contMargin();
      frame = { x0: m, x1: m + webWidth() - 2 * m };
    }
    if (continuous) columns = [{ x: frame.x0, w: frame.x1 - frame.x0 }];
    const k = storyCtx2(c);
    const o = outerCtx2(k);
    const where = o?.kind === "hf" ? o.hfKind : k?.kind === "textbox" ? "textbox" : k?.kind === "cell" ? "cell" : "body";
    let table = null;
    if (k?.kind === "cell") {
      const b = sb();
      const last = k.hops[k.hops.length - 1];
      const outerPath = JSON.stringify(k.hops.slice(0, -1).map((h) => [h.r, h.c]));
      if (b && last) {
        const boxes = [];
        for (const bx of b.cellBoxes(dl.inner, pg)) {
          const cell = b.cellAt(s, dl.inner, pg, bx.x + bx.w / 2, bx.y + bx.h / 2);
          if (!cell || cell.anchor !== k.anchor || JSON.stringify(cell.path.slice(0, -1).map((h) => [h.r, h.c])) !== outerPath) continue;
          if (boxes.some((x2) => x2.r === cell.r && x2.c === cell.c)) continue;
          boxes.push({ r: cell.r, c: cell.c, span: cell.span, x: cell.x, y: cell.y, w: cell.w, h: cell.h });
        }
        const inRow = boxes.filter((x2) => x2.r === last.r).sort((a, b2) => a.x - b2.x);
        const cols = inRow.map((x2) => ({ x: x2.x, boundary: x2.c }));
        const end = inRow[inRow.length - 1];
        if (end) cols.push({ x: end.x + end.w, boundary: end.c + end.span });
        const rows = /* @__PURE__ */ new Map();
        for (const x2 of boxes) {
          const r = rows.get(x2.r);
          if (r) {
            r.top = Math.min(r.top, x2.y);
            r.bottom = Math.max(r.bottom, x2.y + x2.h);
          } else rows.set(x2.r, { top: x2.y, bottom: x2.y + x2.h, row: x2.r });
        }
        table = { cols, rows: [...rows.values()].sort((a, b2) => a.top - b2.top), current: inRow.findIndex((x2) => x2.c === last.c) };
      }
    }
    return {
      page: pg,
      pageWidthTwips: sp.pageWidthTwips,
      pageHeightTwips: sp.pageHeightTwips,
      margins,
      columns,
      frame,
      indents,
      tabs,
      defaultTabTwips: c.json(4) ?? 708,
      where,
      table,
      lineTop: rl?.y ?? margins.top,
      readOnly: c.locked() || e.classList.contains("uw-comparing")
    };
  };
  const paintDocGrid = (ctx, pg, scale) => {
    const dl = c.dl, e = el();
    if (!c.st.grid || !dl || !e || e.printRender) return;
    const p = dl.pages[pg];
    if (!p) return;
    const g = c.json(11, [sectionOfPage(pg), p.widthTw, p.heightTw]);
    if (!g) return;
    const [x0, y0, x1, y1] = g.box;
    ctx.save();
    ctx.strokeStyle = e.pageDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.14)";
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (const x2 of g.xs) {
      ctx.moveTo(x2, y0);
      ctx.lineTo(x2, y1);
    }
    for (const y of g.ys) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
    }
    ctx.stroke();
    ctx.restore();
  };
  const caretXIn = (l, at) => {
    let x2 = null, end = l.x;
    for (let i2 = 0; i2 < l.o.length; i2++) {
      if (l.o[i2] === at) {
        x2 = l.cx[i2];
        break;
      }
      if (l.o[i2] < at) end = Math.max(end, l.cx[i2] + l.cw[i2]);
    }
    return x2 ?? end;
  };
  const paintBookmarkMarks = (ctx, pg) => {
    const e = el(), s = c.s;
    if (!c.st.bookmarks || !e || !s || !c.dl) return;
    ctx.save();
    ctx.strokeStyle = e.pageDark ? "#9aa0a6" : "#808080";
    ctx.lineWidth = 14;
    for (const l of storyLines(c, pg)) {
      if (l.kind === "tb") continue;
      const ms = l.bm;
      if (!ms.length) continue;
      const plen = l.text.length;
      onLine(ctx, l, () => {
        for (let i2 = 0; i2 < ms.length; i2++) {
          const b = ms[i2];
          if (b.hidden) continue;
          if (b.at < l.start || b.at > l.end || b.at === l.end && b.at < plen && !b.end) continue;
          const x2 = caretXIn(l, b.at);
          const y0 = l.y + 10, y1 = l.y + l.height - 10, w = 50;
          const nx = ms[i2 + 1];
          const point = !b.end && nx?.end && nx.id === b.id && nx.at === b.at;
          ctx.beginPath();
          ctx.moveTo(x2, y0);
          ctx.lineTo(x2, y1);
          if (point) {
            ctx.moveTo(x2 - w, y0);
            ctx.lineTo(x2 + w, y0);
            ctx.moveTo(x2 - w, y1);
            ctx.lineTo(x2 + w, y1);
            i2++;
          } else {
            const d = b.end ? -w : w;
            ctx.moveTo(x2, y0);
            ctx.lineTo(x2 + d, y0);
            ctx.moveTo(x2, y1);
            ctx.lineTo(x2 + d, y1);
          }
          ctx.stroke();
        }
      });
    }
    ctx.restore();
  };
  const paintBreakMark = (ctx, x0, x1, baseline, fs, kind, double) => {
    const L = pickLabels(c.el, BREAK_MARK_LABELS);
    const label = kind === "page" ? L["page"] : kind === "column" ? L["column"] : `${L["section"]} (${L[kind] ?? kind})`;
    const right = Math.max(x1, x0 + 600);
    ctx.save();
    ctx.font = `400 ${fs * 0.8}px ${DEFAULT_FONT_CSS}`;
    ctx.textAlign = "center";
    const tw = ctx.measureText(label).width + 120;
    const mid = (x0 + right) / 2;
    const y = baseline - fs * 0.3;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 8;
    ctx.setLineDash([16, 24]);
    for (const dy of double ? [-14, 14] : [0]) {
      ctx.beginPath();
      if (tw < right - x0) {
        ctx.moveTo(x0, y + dy);
        ctx.lineTo(mid - tw / 2, y + dy);
        ctx.moveTo(mid + tw / 2, y + dy);
        ctx.lineTo(right, y + dy);
      } else {
        ctx.moveTo(x0, y + dy);
        ctx.lineTo(right, y + dy);
      }
      ctx.stroke();
    }
    if (tw < right - x0) ctx.fillText(label, mid, baseline);
    ctx.restore();
  };
  const columnRightAt = (secIdx, x2) => {
    const sec = section(secIdx);
    if (!sec) return x2;
    const cols = sectionColumns(sec.sectPr, sec.sect);
    const f = cols.find((r) => x2 <= r.x + r.w + 30) ?? cols[cols.length - 1];
    return f.x + f.w;
  };
  const paintOutlineSymbols = (ctx, pg) => {
    const e = el(), s = c.s;
    if (!e || e.view !== "outline" || tsStrict() || !s || !c.dl || storyCtx2(c)?.kind !== "body") return;
    const heads = new Map((c.q({ t: "headings" }) ?? []).map((h) => [h.para, h.level]));
    const n = s.storyInfo().paras;
    const seen = /* @__PURE__ */ new Set();
    ctx.save();
    for (const l of pageLines(c, pg)) {
      if (seen.has(l.para) || l.start !== 0) continue;
      seen.add(l.para);
      const lvl = heads.get(l.para);
      const r = lvl !== void 0 ? 105 : 60;
      const left = l.o.length ? l.cx[0] : l.x;
      const cx = left - 262.5, cy = l.y + l.height / 2 - 15;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 7.5, 0, Math.PI * 2);
      ctx.fillStyle = "#e1e1e1";
      ctx.fill();
      ctx.strokeStyle = "#777777";
      ctx.lineWidth = 15;
      ctx.stroke();
      if (lvl !== void 0) {
        const next = l.para + 1 < n ? heads.get(l.para + 1) : 0;
        const sub = l.para + 1 < n && (next === void 0 || next > lvl);
        ctx.strokeStyle = "#444444";
        ctx.lineWidth = 30;
        ctx.beginPath();
        ctx.moveTo(cx - 60, cy);
        ctx.lineTo(cx + 60, cy);
        if (sub) {
          ctx.moveTo(cx, cy - 60);
          ctx.lineTo(cx, cy + 60);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  };
  const paintWordBreak = (ctx, pg, yTw, kind) => {
    const e = el(), p = c.dl?.pages[pg];
    if (!e || !p) return;
    const L = pickLabels(c.el, BREAK_MARK_LABELS);
    const label = kind === "page" ? L["page"] : kind === "column" ? L["column"] : `${L["section"]} (${L[kind] ?? kind})`;
    const m = ctx.getTransform();
    const k = m.a / (PX_PER_TWIP4 * e.zoom);
    const d = Math.max(1, Math.round(k));
    const x0 = m.e, x1 = m.a * p.widthTw + m.e;
    const y = Math.round(m.d * yTw + m.f);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `400 ${12 * k}px "Segoe UI", system-ui, sans-serif`;
    const mid = (x0 + x1) / 2, half = ctx.measureText(label).width / 2 + 3 * k;
    ctx.fillStyle = e.pageDark ? "#e8eaed" : "#000000";
    const step = (kind === "column" ? 4 : 2) * d;
    for (const yy of kind === "page" || kind === "column" ? [y] : [y, y + 2 * d]) {
      for (let x2 = Math.ceil(x0); x2 + d <= x1; x2 += step) if (x2 + d <= mid - half || x2 >= mid + half) ctx.fillRect(x2, yy, d, d);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, mid, y + 2 * k);
    ctx.restore();
  };
  const paintWordBreaks = (ctx, pg) => {
    const s = c.s;
    if (!s || !c.dl || storyCtx2(c)?.kind !== "body") return;
    const texts = /* @__PURE__ */ new Map();
    const textOf = (p) => {
      let t = texts.get(p);
      if (t === void 0) {
        t = s.paraText(p) ?? "";
        texts.set(p, t);
      }
      return t;
    };
    const ends = c.json(17) ?? [];
    const secOfPara = (p) => ends.filter((x2) => x2 < p).length;
    for (const l of pageLines(c, pg)) {
      const text = textOf(l.para);
      const ch2 = l.end - l.start === 1 ? text[l.start] : void 0;
      if (ch2 === "\f" || ch2 === "\v") {
        paintWordBreak(ctx, pg, l.baseline - 34, ch2 === "\f" ? "page" : "column");
        continue;
      }
      if (!ends.includes(l.para)) continue;
      const all = paraLines(c, l.para);
      const last = all[all.length - 1];
      if (last !== l && !(last && last.y === l.y && last.start === l.start)) continue;
      const type = section(secOfPara(l.para) + 1)?.sectPr.type ?? "nextPage";
      paintWordBreak(ctx, pg, (text.length ? l.y + l.height : l.y) + (l.baseline - l.y) - 34, type);
    }
  };
  const paintMarks = (ctx, pg) => {
    const e = el(), s = c.s;
    paintOutlineSymbols(ctx, pg);
    const wordBreaks = !!e && (e.view === "draft" || e.view === "outline") && !tsStrict();
    if (wordBreaks) paintWordBreaks(ctx, pg);
    if (!e?.showMarks || !s || !c.dl || !e) return;
    ctx.save();
    ctx.fillStyle = e.pageDark ? "#9aa0a6" : "#888";
    ctx.textAlign = "center";
    const secIdx = sectionOfPage(pg);
    const lines = pageLines(c, pg);
    const texts = /* @__PURE__ */ new Map();
    const textOf = (p) => {
      let t = texts.get(p);
      if (t === void 0) {
        t = s.paraText(p) ?? "";
        texts.set(p, t);
      }
      return t;
    };
    const body = storyCtx2(c)?.kind === "body";
    const ends = body ? c.json(17) ?? [] : [];
    const secOfPara = (p) => body ? ends.filter((e2) => e2 < p).length : secIdx;
    const breaks = /* @__PURE__ */ new Map();
    const sectionBreakOf = (p) => {
      let b = breaks.get(p);
      if (b === void 0) {
        b = !!c.q({ t: "paraPropsAt", para: p })?.sectionBreak;
        breaks.set(p, b);
      }
      return b;
    };
    for (const l of lines) {
      const text = textOf(l.para);
      const fs = Math.max(160, l.height * 0.6);
      onLine(ctx, l, () => {
        ctx.font = `400 ${fs}px ${DEFAULT_FONT_CSS}`;
        for (let i2 = 0; i2 < l.o.length; i2++) {
          const ch2 = text[l.o[i2]];
          const cx = l.cx[i2] + l.cw[i2] / 2;
          if (ch2 === " " || ch2 === "\xA0") ctx.fillText(ch2 === " " ? "\xB7" : "\xB0", cx, l.baseline);
          else if (ch2 === "	") ctx.fillText("\u2192", cx, l.baseline);
        }
        const breakOnly = text === "\f" || text === "\v";
        for (let o = breakOnly ? 0 : Math.max(1, l.start); o < Math.min(l.end, text.length); o++) {
          const ch2 = text[o];
          if (ch2 !== "\f" && ch2 !== "\v") continue;
          const bx = caretXIn(l, o);
          if (!wordBreaks) paintBreakMark(ctx, bx, columnRightAt(secOfPara(l.para), bx), l.baseline, fs, ch2 === "\f" ? "page" : "column", false);
        }
        const all = paraLines(c, l.para);
        if (all[all.length - 1] === l || all.length && all[all.length - 1].page === l.page && all[all.length - 1].y === l.y && all[all.length - 1].start === l.start) {
          ctx.textAlign = "left";
          const x2 = caretXIn(l, text.length);
          const nextType = (k) => section(secOfPara(k) + 1)?.sectPr.type ?? "nextPage";
          const sx = secOfPara(l.para);
          if (body && sectionBreakOf(l.para)) {
            if (!wordBreaks) paintBreakMark(ctx, x2 + 20, columnRightAt(sx, x2), l.baseline, fs, nextType(l.para), true);
          } else if (!breakOnly) {
            ctx.fillText("\xB6", x2 + 20, l.baseline);
            const x0 = x2 + 20 + ctx.measureText("\xB6").width + 60;
            const nt = textOf(l.para + 1);
            if (body && sectionBreakOf(l.para + 1) && !paraLines(c, l.para + 1).length) {
              if (!wordBreaks) paintBreakMark(ctx, x0, columnRightAt(sx, x2), l.baseline, fs, nextType(l.para + 1), true);
            } else {
              const c0 = nt.length > 1 ? nt[0] : void 0;
              if (!wordBreaks && (c0 === "\f" || c0 === "\v")) paintBreakMark(ctx, x0, columnRightAt(sx, x2), l.baseline, fs, c0 === "\f" ? "page" : "column", false);
            }
          }
          ctx.textAlign = "center";
        }
      });
    }
    ctx.restore();
  };
  let tocMeasure = null;
  const tocBoxes = () => {
    const e = el();
    if (!e || !c.s || !c.dl || e.printRender || e.view !== "print" || storyCtx2(c)?.kind !== "body") return [];
    const r = c.json(14, [e.selection.focus.para]);
    if (!r) return [];
    const by = /* @__PURE__ */ new Map();
    for (let pi = r[0]; pi <= r[1]; pi++) {
      for (const l of paraLines(c, pi)) {
        const b = by.get(l.page);
        by.set(l.page, b ? { y0: Math.min(b.y0, l.y), y1: Math.max(b.y1, l.y + l.height) } : { y0: l.y, y1: l.y + l.height });
      }
    }
    return [...by].sort((a, b) => a[0] - b[0]).flatMap(([pg, b]) => {
      const sp = section(sectionOfPage(pg))?.sectPr;
      if (!sp) return [];
      const x2 = sp.marginLeftTwips;
      return [{ pg, x: x2, y: b.y0, w: sp.pageWidthTwips - sp.marginRightTwips - x2, h: b.y1 - b.y0 }];
    });
  };
  const tocTabGeom = () => {
    const e = el();
    const b = tocBoxes()[0];
    if (!b || !e) return null;
    const px = 1 / (PX_PER_TWIP4 * e.zoom);
    const pad = 3 * px, th = 20 * px, fs = 11.5 * px;
    const label = pickLabels(e, { en: "Update Table\u2026", pt: "Atualizar Sum\xE1rio\u2026", es: "Actualizar tabla\u2026" });
    tocMeasure ??= document.createElement("canvas").getContext("2d");
    let tw = label.length * fs * 0.55;
    if (tocMeasure) {
      tocMeasure.font = `400 ${fs}px ${DEFAULT_FONT_CSS}`;
      tw = tocMeasure.measureText(label).width;
    }
    const x0 = b.x - pad, y0 = b.y - pad - th;
    return { pg: b.pg, th, fs, label, menu: [x0, y0, th, th], update: [x0 + th, y0, tw + 14 * px, th] };
  };
  const paintTocControl = (ctx, pg) => {
    const e = el();
    if (!e) return;
    const boxes = tocBoxes();
    const b = boxes.find((x2) => x2.pg === pg);
    if (!b) return;
    const px = 1 / (PX_PER_TWIP4 * e.zoom);
    const dark = e.pageDark;
    const line = dark ? "#5f6b7a" : "#a9bcd0", bg = dark ? "#2b3138" : "#eef3f8", ink = dark ? "#e3e3e3" : "#3c4043";
    ctx.save();
    ctx.lineWidth = px;
    ctx.strokeStyle = line;
    const pad = 3 * px;
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad);
    const g = boxes[0] === b ? tocTabGeom() : null;
    if (g) {
      for (const r of [g.menu, g.update]) {
        ctx.fillStyle = bg;
        ctx.fillRect(...r);
        ctx.strokeRect(...r);
      }
      const [mx, my, mw] = g.menu;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      const ls = [[0.25, 0.3, 0.75], [0.33, 0.45, 0.75], [0.33, 0.6, 0.75], [0.25, 0.75, 0.75]];
      for (const [x1, y, x2] of ls) {
        ctx.moveTo(mx + mw * x1, my + mw * y);
        ctx.lineTo(mx + mw * x2, my + mw * y);
      }
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.font = `400 ${g.fs}px ${DEFAULT_FONT_CSS}`;
      ctx.textBaseline = "middle";
      ctx.fillText(g.label, g.update[0] + 7 * px, g.update[1] + g.th / 2);
    }
    ctx.restore();
  };
  const engPoint = (e) => {
    const h = el();
    if (!h) return null;
    const scale = PX_PER_TWIP4 * h.zoom;
    for (let pg = 0; pg < h.canvases.length; pg++) {
      const r = h.canvases[pg].getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return { pg, x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    }
    return null;
  };
  const tocTabMouseDown = (e) => {
    if (e.button !== 0) return false;
    const g = tocTabGeom();
    const p = g ? engPoint(e) : null;
    if (!g || !p || p.pg !== g.pg) return false;
    const inR = (r) => p.x >= r[0] && p.x <= r[0] + r[2] && p.y >= r[1] && p.y <= r[1] + r[3];
    if (inR(g.update)) {
      e.preventDefault();
      if (!c.locked()) {
        const ev = new CustomEvent("uw-toc-update", { cancelable: true, detail: { scope: "caret" } });
        if (c.el?.dispatchEvent(ev)) {
          c.el.updateToc("all");
          sync2(c);
        }
      }
      return true;
    }
    if (inR(g.menu)) {
      e.preventDefault();
      c.el?.dispatchEvent(new CustomEvent("uw-toc-menu", { detail: { x: e.clientX, y: e.clientY } }));
      return true;
    }
    return false;
  };
  const paintEngineInlines = (ctx, pg, scale) => {
    const h = c.el;
    if (!h?.inlineRenderers?.size || !c.s || !c.dl) return;
    const inl = /* @__PURE__ */ new Map();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const l of pageLines(c, pg)) {
      let list2 = inl.get(l.para);
      if (!list2) {
        list2 = c.json(15, [l.para]) ?? [];
        inl.set(l.para, list2);
      }
      for (const it of list2) {
        const renderer = h.inlineRenderers.get(it.custom.type)?.renderer;
        const k = l.o.indexOf(it.at);
        if (!renderer?.draw || k < 0) continue;
        const cx = l.cx[k], cw = l.cw[k];
        const sizePt = (it.props["szHalfPt"] ?? 22) / 2;
        const family = it.props["fontAscii"] ?? "Liberation Sans";
        const css = { family: `"${family}", ${DEFAULT_FONT_CSS}`, weight: it.props["bold"] ? 700 : 400, italic: !!it.props["italic"] };
        const color = it.props["color"];
        const ink = color && color !== "auto" ? `#${color}` : h.pageDark ? "#e8eaed" : "#000000";
        const fallbackText = renderer.toText?.(it.custom.data) ?? it.custom.fallbackText;
        const measure = document.createElement("canvas").getContext("2d");
        const measureText = (text) => {
          if (!measure) return text.length * sizePt * 10;
          measure.font = `${css.italic ? "italic " : ""}${css.weight} ${sizePt * 20}px ${css.family}`;
          return measure.measureText(text).width;
        };
        onLine(ctx, { ...l, xf: l.xf ? [l.xf[0], l.xf[1], l.xf[2], l.xf[3], l.xf[4] * scale, l.xf[5] * scale] : void 0 }, () => {
          ctx.fillStyle = h.pageDark ? "#1e1e1e" : "#ffffff";
          ctx.fillRect(cx * scale, l.y * scale, cw * scale, l.height * scale);
          ctx.font = `${css.italic ? "italic " : ""}${css.weight} ${sizePt * 20 * scale}px ${css.family}`;
          ctx.fillStyle = ink;
          renderer.draw({
            data: it.custom.data,
            fallbackText,
            props: it.props,
            sizePt,
            measureText,
            ctx,
            xTwips: cx,
            yTwips: l.y,
            baselineTwips: l.baseline,
            widthTwips: cw,
            heightTwips: l.height,
            scale,
            dark: h.pageDark,
            color: ink
          });
        });
      }
    }
    ctx.restore();
  };
  const pointer = (e) => {
    if (e.button === 0 && tocTabMouseDown(e)) return true;
    return false;
  };
  const painterUp = () => {
    const s = c.s, api = c.api;
    if (!s || !api || !c.st.painter) return;
    if (!c.st.painterLock) c.st.painter = false;
    api.apply(s.applyPainter(), "applyPainter");
    sync2(c);
  };
  const key = (e) => {
    if (e.key !== "Escape") return false;
    if (c.st.painter) {
      e.preventDefault();
      c.st.painter = false;
      c.st.painterLock = false;
      sync2(c);
      return true;
    }
    return false;
  };
  const viewKind = (v) => v === "web" ? 1 : v === "draft" ? 2 : v === "outline" ? 3 : 0;
  const contMargin = () => {
    const e = el();
    return typeof e?.contMarginTwips === "function" ? e.contMarginTwips() : 600;
  };
  const contGutter = () => {
    const e = el();
    return typeof e?.contGutterPx === "function" ? e.contGutterPx() : 48;
  };
  const webWidth = () => {
    const e = el();
    if (!e) return 0;
    const m = contMargin();
    return Math.max(2e3, (e.pagesViewportWidth() - contGutter()) / (PX_PER_TWIP4 * e.zoom) - 2 * m) + 2 * m;
  };
  const tsStrict = () => !!c.ed.tsStrict;
  let appliedWeb = null;
  const applyView = (v) => {
    const eng = c.api?.shellEngine, fb = c.fb;
    if (!eng || !fb) return;
    const k = viewKind(v);
    appliedWeb = k === 1 ? webWidth() : null;
    const f = fb;
    if (k && typeof f.setContinuous === "function") f.setContinuous(eng, k, k === 1 ? webWidth() : 0, contMargin(), tsStrict());
    else fb.setView(eng, k, k === 1 ? webWidth() : 0);
  };
  c.viewApply = applyView;
  const webRelayout = () => {
    const e = el();
    if (!e || e.view !== "web" || !c.s || !c.api) return false;
    if (appliedWeb !== null && Math.abs(webWidth() - appliedWeb) < 0.5) return false;
    applyView("web");
    c.api.relayoutNow();
    return true;
  };
  const setView = (v) => {
    const e = el();
    if (!e || !c.api?.session) return;
    const base = prev["setView"];
    if (v === "print" || v === "read") {
      if (v === "read" && storyCtx2(c)?.kind === "cell") c.run({ t: "context", v: { t: "exitCell" } }, "setView");
      applyView("print");
      base?.(v);
      return;
    }
    if (v !== "web" && v !== "draft" && v !== "outline") return;
    if (storyCtx2(c)?.kind === "cell") c.run({ t: "context", v: { t: "exitCell" } }, "setView");
    const wasRead = e.view === "read";
    if (wasRead) {
      base?.("print");
    }
    const z0 = e.zoom;
    e.view = v;
    e.classList.remove("view-print", "view-web", "view-draft", "view-read", "view-outline");
    e.classList.add(`view-${v}`);
    applyView(v);
    e.refresh();
    e.scrollTop = 0;
    if (e.zoom !== z0) e.dispatchEvent(new CustomEvent("uw-zoom", { detail: { zoom: e.zoom } }));
    e.chromeSync?.();
  };
  const paintTocTemplate = (id, canvas, cssWidth) => {
    const s = c.s, api = c.api, fb = c.fb, env = api?.pageEnv;
    const idx = ["auto1", "auto2", "manual"].indexOf(id);
    if (!s || !api || !fb || !env || idx < 0) return false;
    const crop = fb.tocCrop(s, idx);
    let dl = null;
    try {
      dl = api.module.adopt(fb.tocTemplate(s, env.inner, idx, /* @__PURE__ */ new Date()));
      const page = dl.pages[0];
      const lines = page?.lines ?? [];
      if (!page || !lines.length || !crop) return false;
      const top = Math.max(0, Math.min(...lines.map((l) => l.y)) - 160);
      const bottom = Math.max(...lines.map((l) => l.y + l.height)) + 160;
      const left = Math.max(0, crop.cropLeft), right = Math.min(page.widthTw, page.widthTw - crop.marginRight + 240);
      const dpr = window.devicePixelRatio || 1;
      const scale = cssWidth / (right - left);
      canvas.width = Math.max(1, Math.round((right - left) * scale * dpr));
      canvas.height = Math.max(1, Math.round((bottom - top) * scale * dpr));
      canvas.style.width = `${Math.round((right - left) * scale)}px`;
      canvas.style.height = `${Math.round((bottom - top) * scale)}px`;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = el()?.pageDark ? "#1e1e1e" : "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, -left * scale * dpr, -top * scale * dpr);
      const penv = api.paintEnv(dl);
      if (penv) dl.paintItems(ctx, 0, penv, {});
      return true;
    } catch {
      return false;
    } finally {
      dl?.free();
    }
  };
  return {
    handlers: {
      getRulerInfo,
      /** `refresh()`: in Web view the sheet follows the viewport's width first (the TS relays the Web view out on refresh: side
       *  panels, 1586), then the shell's refresh */
      refresh: (() => {
        const e = el();
        if (e?.view === "web") applyView("web");
        c.ed.refresh();
      }),
      showGridlines: ((on) => {
        if (c.st.grid === !!on) return;
        c.st.grid = !!on;
        c.api?.invalidateBase();
        c.api?.paint();
        c.el?.chromeSync?.();
      }),
      gridlinesShown: (() => c.st.grid),
      paintTocTemplate,
      showBookmarks: ((on) => {
        c.st.bookmarks = on ?? !c.st.bookmarks;
        c.el?.refreshView?.();
        return c.st.bookmarks;
      }),
      bookmarksShown: (() => c.st.bookmarks),
      setView,
      // the private paint methods (an `el[m] = () => {}` switches them off in both engines)
      paintBookmarkMarks,
      paintTocControl,
      paintEngineInlines,
      paintDocGrid,
      tocTabMouseDown
    },
    paintBase: (ctx, page, scale) => {
      const m = c.el?.paintDocGrid;
      m?.call(c.el, ctx, page, scale);
    },
    paintOver: (ctx, page, scale) => {
      const h = c.el;
      h?.paintTocControl?.call(c.el, ctx, page);
    },
    paintContent: (ctx, page, scale) => {
      const h = c.el;
      h?.paintEngineInlines?.call(c.el, ctx, page, scale);
    },
    /**
     * The shown height of sheet `i` in the Web/Draft/Outline views (null in Print/Read): the engine lays each section out
     * on one 633,600-twip sheet (`WEB_PAGE_H`, D-A1-1); the canvas ends at the body's content plus the 288-twip margin, as
     * the viewer's Web view (`webPageHeight`, the same function: views.ts 62) — the TS legacy view ends its strip at the
     * content plus 600 (its margin, ED-707). Hit-testing reads the canvas box (`engPoint`/`hitAt`), so it follows.
     */
    pageHeight: (i2) => {
      const e = el(), p = c.dl?.pages[i2];
      if (!e || !p || !viewKind(e.view)) return null;
      const m = contMargin();
      return Math.min(p.heightTw, Math.max(2 * m, webPageHeight(p) - 288 + m));
    },
    pointer,
    painterUp,
    key,
    adopt: () => {
      if (!zoomHooked && c.el) {
        zoomHooked = true;
        c.el.addEventListener("uw-zoom", () => {
          if (el()?.view === "web" && c.s) {
            applyView("web");
            c.ed.refresh();
          }
        });
        if (typeof ResizeObserver !== "undefined") {
          new ResizeObserver(() => {
            if (!tsStrict()) webRelayout();
          }).observe(c.el);
        }
      }
      c.st.painter = false;
      c.st.painterLock = false;
      c.st.hyph = false;
      vs.sections.clear();
      const e = el();
      if (e && viewKind(e.view)) applyView(e.view);
    },
    paintMarks,
    selectionRelayout: () => webRelayout()
  };
}

// src/rust-format-tiles.ts
var STRIP_PX = 4e3;
var MAX_DIM = 16384;
function offsetContext(ctx, oy) {
  const set = ctx.setTransform.bind(ctx);
  const get = ctx.getTransform.bind(ctx);
  const patched = ctx;
  patched.setTransform = (a, b, c, d, e, f) => {
    if (typeof a === "number") {
      set(a, b, c, d, e, f - oy);
      return;
    }
    const m = DOMMatrix.fromMatrix(a ?? {});
    set(m.a, m.b, m.c, m.d, m.e, m.f - oy);
  };
  patched.resetTransform = () => set(1, 0, 0, 1, 0, -oy);
  patched.getTransform = () => {
    const m = get();
    m.f += oy;
    return m;
  };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return ctx;
}
function bufferScale(cssW, cssH) {
  const dpr = window.devicePixelRatio || 1;
  return Math.min(dpr, MAX_DIM / cssW, MAX_DIM / cssH, Math.sqrt(MAX_DIM * MAX_DIM / (cssW * cssH)));
}
function tiler(c, continuous) {
  const strips = /* @__PURE__ */ new Map();
  const emptied = /* @__PURE__ */ new WeakSet();
  const el = () => c.el ?? null;
  const release = (i2) => {
    for (const s of strips.get(i2) ?? []) s.canvas.remove();
    strips.delete(i2);
  };
  const tall = (cv) => (parseFloat(cv.style.height) || 0) > STRIP_PX;
  const cutsOf = (i2, cssH) => {
    const e = el(), p = c.dl?.pages?.[i2];
    const s = PX_PER_TWIP4 * (e?.zoom ?? 1);
    const lines = (p?.lines ?? []).map((l) => [l.y * s, (l.y + l.height) * s]).sort((a, b) => a[0] - b[0]);
    const out = [];
    let start = 0, prev = 0;
    for (const [y0, y1] of lines) {
      if (y0 >= cssH) break;
      while (y1 - start > STRIP_PX && y0 > start) {
        const cut = y0 - start <= STRIP_PX ? y0 : prev > start ? prev : start + STRIP_PX;
        out.push([start, cut]);
        start = cut;
      }
      prev = Math.max(prev, y1);
    }
    while (cssH - start > STRIP_PX) {
      out.push([start, start + STRIP_PX]);
      start += STRIP_PX;
    }
    out.push([start, cssH]);
    return out;
  };
  const wanted = (e, cv, i2) => {
    const cssH = parseFloat(cv.style.height) || 0;
    const viewH = e.clientHeight || 900;
    const from = e.scrollTop - viewH, to = e.scrollTop + viewH * 2;
    const out = [];
    cutsOf(i2, cssH).forEach(([a, b], k) => {
      const y0 = cv.offsetTop + a, y1 = cv.offsetTop + b;
      if (y1 >= from && y0 <= to) out.push(k);
    });
    return out;
  };
  const tiles = (i2, cv) => {
    const e = el();
    if (!e || !continuous() || !tall(cv) || cv.style.display === "none") {
      if (strips.has(i2)) release(i2);
      if (emptied.has(cv)) {
        emptied.delete(cv);
        const w = parseFloat(cv.style.width) || 1, h = parseFloat(cv.style.height) || 1;
        const bs = bufferScale(w, h);
        cv.width = Math.round(w * bs);
        cv.height = Math.round(h * bs);
      }
      return null;
    }
    const cssW = parseFloat(cv.style.width) || 1, cssH = parseFloat(cv.style.height) || 1;
    if (cv.width > 1 || cv.height > 1) {
      cv.width = 1;
      cv.height = 1;
    }
    emptied.add(cv);
    const want = wanted(e, cv, i2);
    const cuts = cutsOf(i2, cssH);
    const have = (strips.get(i2) ?? []).filter((s) => {
      const ok = s.canvas.isConnected && s.cssW === cssW && want.includes(s.k) && s.canvas.style.top === `${cv.offsetTop + (cuts[s.k]?.[0] ?? -1)}px` && s.cssH === cuts[s.k][1] - cuts[s.k][0];
      if (!ok) s.canvas.remove();
      return ok;
    });
    let after = have.length ? have[have.length - 1].canvas : cv;
    for (const k of want) {
      if (have.some((s) => s.k === k)) continue;
      const [top, bottom] = cuts[k];
      const h = bottom - top;
      const bs = bufferScale(cssW, Math.max(h, 1));
      const canvas = document.createElement("canvas");
      canvas.className = "page-strip";
      canvas.setAttribute("aria-hidden", "true");
      const st = canvas.style;
      st.position = "absolute";
      st.pointerEvents = "none";
      st.left = `${cv.offsetLeft}px`;
      st.top = `${cv.offsetTop + top}px`;
      st.width = `${cssW}px`;
      st.height = `${h}px`;
      st.margin = "0";
      canvas.width = Math.max(1, Math.round(cssW * bs));
      canvas.height = Math.max(1, Math.round(h * bs));
      const oy = Math.round(top * bs);
      after.after(canvas);
      after = canvas;
      const base = document.createElement("canvas");
      base.width = canvas.width;
      base.height = canvas.height;
      have.push({ canvas, ctx: offsetContext(canvas.getContext("2d"), oy), base, baseCtx: offsetContext(base.getContext("2d"), oy), k, oy, bs, cssW, cssH: h });
    }
    have.sort((a, b) => a.k - b.k);
    strips.set(i2, have);
    return have.map((s) => ({ ref: s, ctx: s.ctx, base: s.base, baseCtx: s.baseCtx, w: s.canvas.width, h: s.canvas.height, oy: s.oy, scale: PX_PER_TWIP4 * e.zoom * s.bs }));
  };
  const scrolled = () => {
    const e = el();
    if (!e || !continuous()) return;
    const again = /* @__PURE__ */ new Set();
    e.canvases.forEach((cv, i2) => {
      if (!tall(cv)) return;
      if (!e.allocatedPages.has(i2)) {
        if (strips.has(i2)) release(i2);
        return;
      }
      const want = wanted(e, cv, i2);
      const have = strips.get(i2) ?? [];
      if (want.length !== have.length || want.some((k) => !have.some((s) => s.k === k))) again.add(i2);
    });
    if (again.size) c.ed.paint(again);
  };
  return {
    tiles,
    scrolled,
    reset: () => {
      for (const i2 of [...strips.keys()]) release(i2);
    },
    stripsOf: (i2) => (strips.get(i2) ?? []).map((s) => ({ cssW: s.cssW, cssH: s.cssH, w: s.canvas.width, h: s.canvas.height })),
    cutsOf: (i2) => {
      const cv = el()?.canvases[i2];
      return cv && tall(cv) ? cutsOf(i2, parseFloat(cv.style.height) || 0) : [];
    }
  };
}

// src/rust-engine-format.ts
var hooked3 = /* @__PURE__ */ new WeakSet();
var marksOf = /* @__PURE__ */ new WeakMap();
function paintFormattingMarks(ed, ctx, page) {
  marksOf.get(ed)?.(ctx, page);
}
function formatHandlers(ed, prev) {
  const c = new FormatCtx(ed);
  const view = viewHandlers(c, prev);
  const out = {
    ...textHandlers(c),
    ...fileHandlers(c, prev),
    ...view.handlers
  };
  marksOf.set(ed, view.paintMarks);
  if (c.api && !hooked3.has(ed) && ed.hooks) {
    hooked3.add(ed);
    const hooks = ed.hooks;
    hooks.key.unshift((e) => view.key(e));
    hooks.pointer.unshift((e) => view.pointer(e));
    hooks.clickUp.push(() => view.painterUp());
    hooks.under.push((ctx, page, scale) => view.paintBase(ctx, page, scale));
    hooks.baseKey.push(() => c.st.grid ? "|grid" : "");
    hooks.content.push((ctx, page, scale) => view.paintContent(ctx, page, scale));
    hooks.overlay.push((ctx, page, scale) => view.paintOver(ctx, page, scale));
    hooks.adopt.push(() => view.adopt());
    hooks.adopt.push(() => {
      const el = c.el;
      if (!el) return;
      let parts = [];
      try {
        parts = (c.s && c.fb ? c.fb.json(c.s, 19)?.parts : null) ?? [];
      } catch {
        parts = [];
      }
      el.recoveredParts = parts;
      reportRecovery(el, el.recoveredParts, "uw-text-recovered");
    });
    hooks.pageHeight = (i2) => view.pageHeight(i2);
    if (hooks.selection) hooks.selection.push(() => view.selectionRelayout());
    const tl = tiler(c, () => {
      const v = c.el?.view;
      return v === "web" || v === "draft" || v === "outline";
    });
    hooks.tiles = (i2, cv) => tl.tiles(i2, cv);
    hooks.adopt.push(() => tl.reset());
    c.el?.addEventListener("scroll", () => tl.scrolled(), { passive: true });
    Object.defineProperty(ed, "continuousStrips", { configurable: true, value: (i2) => tl.stripsOf(i2) });
    Object.defineProperty(ed, "continuousCuts", { configurable: true, value: (i2) => tl.cutsOf(i2) });
    hooks.state.push((v) => {
      const run2 = v["run"];
      if (run2?.["textFx"]) run2["textFx"] = fxFromWire(run2["textFx"]);
    });
  }
  const raw = /* @__PURE__ */ new Set(["load", "loadOdt", "save", "exportOdt", "exportHtml", "exportMarkdown", "exportXps", "print", "printPages"]);
  for (const [k, f] of Object.entries(out)) {
    if (raw.has(k)) continue;
    out[k] = (...a) => {
      if (c.s) return f(...a);
      try {
        const r = f(...a);
        return r instanceof Promise ? r.catch(() => void 0) : r;
      } catch {
        return void 0;
      }
    };
  }
  return out;
}

// src/rust-review-overlays.ts
var OVERLAY_METHODS = ["paintEngineMarks", "paintBookmarkMarks", "paintEngineSpelling", "paintSearchHits"];
function overlayHandlers(c, view) {
  return {
    /** the formatting marks (wave 7, A1: ED-309 closed), the field shading and the comment highlight — over EVERY story's
     *  lines, the TS `eng.lines` (16770–16795; wave 7c, V: ED-304 closed), the text boxes' content excluded as in the TS */
    paintEngineMarks: ((ctx, page) => {
      if (!c.s || !c.dl) return;
      paintFormattingMarks(c.ed, ctx, page);
      if (!tsShading(c)) return;
      const dark = !!c.el?.pageDark;
      for (const l of storyLines(c, page)) {
        if (l.kind === "tb") continue;
        for (const r of l.runs) {
          const comment = !!r.c?.length;
          if (!r.f && !comment) continue;
          const ext = charExtent(l, r.a, r.z);
          if (!ext) continue;
          ctx.fillStyle = comment ? "rgba(255, 187, 0, 0.28)" : dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)";
          ctx.fillRect(ext[0], l.y, ext[1] - ext[0], l.height);
        }
      }
    }),
    /** the search hits (the Navigation pane's results, else the last `highlightMatches`), keyed by the story paragraph as
     *  the TS `searchHits` (a `Paragraph` → ranges map, 18440): body and table cells, whatever the edit scope */
    paintSearchHits: ((ctx, page) => {
      if (!view.show || !c.s || !c.dl) return;
      let hits = view.results;
      if (!hits.length) {
        const spans = c.q({ t: "highlightSpans" }) ?? [];
        hits = spans.map((s) => ({ key: searchLocKey(s.f0), start: s.f1, end: s.f2 }));
      }
      if (!hits.length) return;
      const dark = !!c.el?.pageDark;
      ctx.save();
      ctx.fillStyle = dark ? "rgba(255, 213, 0, 0.45)" : "rgba(255, 230, 0, 0.6)";
      ctx.globalCompositeOperation = dark ? "screen" : "multiply";
      for (const l of storyLines(c, page)) {
        if (l.kind === "tb") continue;
        for (const h of hits) {
          if (h.key !== l.key || h.end <= l.start || h.start >= l.end) continue;
          const ext = charExtent(l, h.start, h.end);
          if (ext) ctx.fillRect(ext[0], l.y, ext[1] - ext[0], l.height);
        }
      }
      ctx.restore();
    })
  };
}
function paintExtraRanges(c, ctx, page) {
  const s = c.s, dl = c.dl, el = c.el;
  if (!s || !dl || !el) return;
  const ranges = c.q({ t: "selectionRanges" }) ?? [];
  if (ranges.length < 2) return;
  const { anchor, focus } = el.selection;
  const same = (r) => {
    const a = (p, q) => p.para === q.para && p.offset === q.offset;
    return a(r.start, anchor) && a(r.end, focus) || a(r.start, focus) && a(r.end, anchor);
  };
  ctx.save();
  ctx.fillStyle = SEL_FILL;
  for (const r of ranges) {
    if (same(r)) continue;
    for (const x2 of s.rangeRects(dl.inner, page, r.start, r.end)) {
      if (x2.xf) {
        ctx.save();
        ctx.transform(x2.xf[0], x2.xf[1], x2.xf[2], x2.xf[3], x2.xf[4], x2.xf[5]);
      }
      ctx.fillRect(x2.x, x2.y, Math.max(0, x2.w), x2.h);
      if (x2.xf) ctx.restore();
    }
  }
  ctx.restore();
}
function tsShading(c) {
  const e = c.ed;
  return !!(e.tsStrict || e.tsShading);
}
function selectionKey(c) {
  const el = c.el;
  if (!el) return null;
  const { anchor, focus } = el.selection;
  if (anchor.para !== focus.para) return null;
  const a = Math.min(anchor.offset, focus.offset), z = Math.max(anchor.offset, focus.offset);
  const x2 = storyCtx2(c);
  if (!x2 || x2.kind === "body") return { key: `b${focus.para}`, a, z };
  if (x2.kind === "cell") return { key: searchLocKey({ t: "cell", para: focus.para, anchor: x2.anchor, hops: x2.hops.map((h) => ({ row: h.r, col: h.c, ...h.b !== void 0 ? { block: h.b } : {} })) }), a, z };
  const kind = x2.kind === "hf" ? "hf" : x2.kind === "note" ? "note" : "tb";
  const car = c.api?.caret();
  if (!car) return null;
  const sameXf = (p, q) => !p && !q || !!p && !!q && p.every((v, i2) => Math.abs(v - q[i2]) < 0.01);
  const mid = car.y + car.h / 2;
  const l = storyLines(c, car.page).find((ln2) => ln2.kind === kind && sameXf(ln2.xf, car.xf) && mid >= ln2.y - 0.5 && mid <= ln2.y + ln2.height + 0.5 && focus.offset >= ln2.start && focus.offset <= ln2.end && car.x >= ln2.x - 15 && car.x <= ln2.x + ln2.width + 15);
  return l ? { key: l.key, a, z } : null;
}
function selectedField(c, l, sel) {
  if (!sel || sel.key !== l.key) return -1;
  return l.runs.findIndex((r) => r.f && (sel.a === sel.z ? sel.a >= r.a && sel.a < r.z : sel.a < r.z && sel.z > r.a));
}
function bandHeight(l) {
  const asc = l.baseline - l.y;
  if (Math.abs(asc - l.height * 0.8) < 0.01) return l.height;
  const below = l.height - asc;
  return asc + Math.min(below, Number.isFinite(l.desc) ? l.desc : below);
}
var keyedSel = /* @__PURE__ */ new WeakMap();
function wordMarksKey(c) {
  if (tsShading(c) || !c.s || !c.dl) return "";
  const sel = selectionKey(c);
  keyedSel.set(c, sel);
  const para = c.el?.selection.focus.para;
  if (!sel || para === void 0) return "|fs:-";
  const car = c.api?.caret();
  const line = car ? storyLines(c, car.page).find((l) => l.key === sel.key) : void 0;
  const runs = line ? line.runs.map((r) => ({ field: r.f, a: r.a, z: r.z })) : runsOf(c, para);
  const i2 = runs.findIndex((r) => r.field && (sel.a === sel.z ? sel.a >= r.a && sel.a < r.z : sel.a < r.z && sel.z > r.a));
  return i2 < 0 ? "|fs:-" : `|fs:${sel.key}:${i2}`;
}
function paintWordMarks(c, ctx, page, scale) {
  if (tsShading(c) || !c.s || !c.dl || c.el?.printRender) return;
  const dark = !!c.el?.pageDark;
  const sel = keyedSel.has(c) ? keyedSel.get(c) : selectionKey(c);
  const px = (v) => Math.round(v * scale) / scale;
  const one = 1 / scale;
  ctx.save();
  for (const l of storyLines(c, page)) {
    const y0 = px(l.y), y1 = px(l.y + bandHeight(l));
    const band = (a, z, fill) => {
      const ext = charExtent(l, a, z);
      if (!ext) return null;
      const x0 = px(ext[0]), x1 = px(ext[1]);
      ctx.fillStyle = fill;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      return [x0, x1];
    };
    const fi = selectedField(c, l, sel);
    l.runs.forEach((r, i2) => {
      if (r.c?.length) {
        const ext = band(r.a, r.z, dark ? "#787878" : "#e8e8e8");
        if (ext) {
          ctx.fillStyle = dark ? "#ffffff" : "#424242";
          const prev = l.runs[i2 - 1], next = l.runs[i2 + 1];
          const startsHere = !prev?.c?.length && r.a >= l.start, endsHere = !next?.c?.length && r.z <= l.end;
          if (startsHere) ctx.fillRect(ext[0], y0, one, y1 - y0);
          if (endsHere) ctx.fillRect(ext[1] - one, y0, one, y1 - y0);
        }
      }
      if (i2 === fi) band(r.a, r.z, "#c0c0c0");
    });
  }
  ctx.restore();
}

// src/spell.ts
var DEFAULT_SPELL_LANG = "pt-BR";
function misspellingAt(list2, offset) {
  return list2?.find((m) => offset >= m.start && offset <= m.end);
}
function wavePath(ctx, x1, x2, y, amp = 18, period = 60) {
  ctx.beginPath();
  ctx.moveTo(x1, y);
  let up = true;
  for (let x3 = x1; x3 < x2; x3 += period / 2) {
    const nx = Math.min(x2, x3 + period / 2);
    ctx.quadraticCurveTo((x3 + nx) / 2, y + (up ? -amp : amp), nx, y);
    up = !up;
  }
}

// src/rust-review-spell.ts
function sessionSpellSpans(text, runs) {
  if (!/\p{L}/u.test(text)) return [];
  const byLang = /* @__PURE__ */ new Map();
  for (const r of runs) {
    if (!r.spell) continue;
    let arr = byLang.get(r.lang);
    if (!arr) {
      arr = Array.from({ length: text.length }, () => " ");
      byLang.set(r.lang, arr);
    }
    for (let k = r.a; k < r.z && k < text.length; k++) arr[k] = text[k];
  }
  return [...byLang].map(([lang3, chars]) => ({ lang: lang3, text: chars.join("") }));
}
var keyOf3 = (spans) => spans.map((s) => `${s.lang}${s.text}`).join("");
var SessionSpell = class {
  constructor(engine, onUpdate, delay = 120) {
    this.engine = engine;
    this.onUpdate = onUpdate;
    this.delay = delay;
    this.offChange = engine.onChange(() => this.invalidate());
  }
  engine;
  onUpdate;
  delay;
  byKey = /* @__PURE__ */ new Map();
  queue = /* @__PURE__ */ new Map();
  timer = null;
  generation = 0;
  offChange;
  /** released: no check reaches the shared checker again (a call after its last `dispose` would start a new engine) */
  disposed = false;
  /** pending batches (the harness waits for 0) */
  pending = 0;
  invalidate() {
    this.generation++;
    this.byKey.clear();
    this.onUpdate();
  }
  dispose() {
    this.disposed = true;
    this.generation++;
    this.offChange();
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      this.pending--;
    }
    this.queue.clear();
    this.byKey.clear();
  }
  /** Erros dos trechos (síncrono): o guardado, ou agenda a revisão e devolve undefined. */
  get(spans) {
    if (!spans.length) return [];
    const key = keyOf3(spans);
    const known = this.byKey.get(key);
    if (known) return known;
    this.queue.set(key, spans);
    this.schedule();
    return void 0;
  }
  async check(spans) {
    if (!spans.length) return [];
    const key = keyOf3(spans);
    const known = this.byKey.get(key);
    if (known) return known;
    const list2 = await this.run(spans);
    this.store(key, list2);
    return list2;
  }
  schedule() {
    if (this.timer || this.disposed) return;
    this.pending++;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().finally(() => {
        this.pending--;
      });
    }, this.delay);
  }
  async flush() {
    const batch = [...this.queue];
    this.queue.clear();
    const gen = this.generation;
    let changedAny = false;
    for (const [key, spans] of batch) {
      let list2;
      try {
        list2 = await this.run(spans);
      } catch {
        list2 = [];
      }
      if (gen !== this.generation) return;
      this.store(key, list2);
      changedAny = true;
    }
    if (changedAny) this.onUpdate();
  }
  store(key, list2) {
    if (this.byKey.size > 4e3) this.byKey.clear();
    this.byKey.set(key, list2);
  }
  async run(spans) {
    const out = [];
    for (const s of spans) {
      if (this.disposed) throw new Error("SessionSpell disposed");
      const dict = this.engine.resolve(s.lang);
      if (!dict) continue;
      for (const m of await this.engine.checkText(s.text, dict.id)) out.push({ ...m, lang: dict.id });
    }
    return out.sort((a, b) => a.start - b.start);
  }
};
function spellHandlers(c) {
  const state = { spell: null, engine: null, loading: false, raf: 0 };
  const dispose = () => {
    if (state.raf) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
    state.spell?.dispose();
    state.engine?.dispose();
    state.spell = null;
    state.engine = null;
  };
  const host = () => c.el;
  const active2 = () => {
    const el = host();
    return !!el && !el.spellOff && !el.hasAttribute("nospellcheck") && !el.protectedMode && el.view !== "read";
  };
  const fallback = () => c.el?.spellDefaultLang() ?? DEFAULT_SPELL_LANG;
  const repaint = () => {
    if (state.raf) return;
    state.raf = requestAnimationFrame(() => {
      state.raf = 0;
      if (c.dl && host()?.isConnected) c.api?.paint();
    });
  };
  const ensure = () => {
    if (state.spell || state.loading) return state.spell;
    if (!spellcheckAvailable()) return null;
    state.loading = true;
    void import("./src-GU2YLOXQ.js").then(({ SpellChecker }) => {
      const el = host();
      if (!el?.isConnected) return;
      const store = el.host?.userDictionary;
      const engine = SpellChecker.shared(store ? { store } : void 0);
      state.engine = engine;
      state.spell = new SessionSpell(engine, repaint);
      repaint();
    }).catch(() => {
    }).finally(() => {
      state.loading = false;
    });
    return null;
  };
  const spansOf = (para) => {
    const s = c.s;
    if (!s) return [];
    const text = s.paraText(para) ?? "";
    if (!/\p{L}/u.test(text)) return [];
    return sessionSpellSpans(text, runsOf(c, para, fallback()));
  };
  const getPara = (para) => ensure()?.get(spansOf(para));
  const paint = (ctx, page) => {
    const el = c.el;
    el?.paintEngineSpelling?.(ctx, page);
  };
  const paintEngineSpelling = (ctx, page) => {
    if (!active2() || !c.s || !c.dl) return;
    const spell = ensure();
    if (!spell) return;
    ctx.save();
    ctx.strokeStyle = c.el?.pageDark ? "#ff6b6b" : "#e81123";
    ctx.lineWidth = 11;
    const cache = /* @__PURE__ */ new Map();
    for (const l of storyLines(c, page, fallback())) {
      let list2 = cache.get(l.key);
      if (!cache.has(l.key)) {
        list2 = /\p{L}/u.test(l.text) ? spell.get(sessionSpellSpans(l.text, l.runs.map((r) => ({ a: r.a, z: r.z, spell: r.sp, lang: r.lang })))) : [];
        cache.set(l.key, list2);
      }
      if (!list2?.length) continue;
      onLine(ctx, l, () => {
        for (const m of list2) {
          const ext = charExtent(l, m.start, m.end);
          if (!ext) continue;
          wavePath(ctx, ext[0], ext[1], l.baseline + 50);
          ctx.stroke();
        }
      });
    }
    ctx.restore();
  };
  const handlers = {
    paintEngineSpelling,
    toggleSpellCheck: ((on) => {
      const el = host();
      if (!el) return;
      el.spellOff = on === void 0 ? !el.spellOff : !on;
      c.api?.paint();
      c.el?.chromeSync?.();
    }),
    spellingAtCaret: (() => {
      const el = c.el;
      if (!el || !c.s || !active2()) return null;
      const pos = el.selection.focus;
      const m = misspellingAt(getPara(pos.para), pos.offset);
      return m ? { ...m, para: pos.para } : null;
    }),
    spellingSuggestions: (async (m, limit = 5) => {
      if (!state.engine) return [];
      return (await state.engine.suggest(m.word, m.lang)).slice(0, limit);
    }),
    /** ED-306: the session's `type` over the selected word (the TS: trackedDelete/deleteRange + insertTyped) */
    replaceSpelling: ((m, text) => {
      const s = c.s;
      if (!s || !c.api || c.locked()) return false;
      if ((s.paraText(m.para) ?? "").slice(m.start, m.end) !== m.word) return false;
      s.setSelection({ para: m.para, offset: m.start }, { para: m.para, offset: m.end });
      const d = s.delete();
      if (d?.t !== "done") {
        c.api.apply(d, "replaceSpelling");
        return false;
      }
      return c.api.apply(s.type(text), "replaceSpelling");
    }),
    ignoreSpelling: ((word) => {
      state.engine?.ignore(word);
    }),
    /** 0.9.4 `spellingState`: the shared checker's state (`idle` until it is asked for) */
    spellEngineState: (() => state.engine?.engineState ?? "idle"),
    /** 0.9.4 `retrySpelling`: another chance for an engine that did not start (F7 asks before checking) */
    retrySpelling: (() => {
      state.engine?.retry?.();
      ensure();
    }),
    addToDictionary: (async (word) => {
      await state.engine?.add(word);
    }),
    nextMisspelling: (async (skip = /* @__PURE__ */ new Set()) => {
      const s = c.s;
      const el = c.el;
      if (!s || !el || !spellcheckAvailable()) return null;
      ensure();
      for (let i2 = 0; i2 < 100 && !state.spell; i2++) await new Promise((r) => setTimeout(r, 30));
      const spell = state.spell;
      if (!spell) return null;
      const n = s.storyInfo().paras;
      const { anchor, focus } = el.selection;
      const startP = Math.min(focus.para, n - 1);
      const end = anchor.para > focus.para || anchor.para === focus.para && anchor.offset > focus.offset ? anchor : focus;
      const startO = end.offset;
      for (let k = 0; k <= n; k++) {
        const pi = (startP + k) % n;
        const list2 = await spell.check(spansOf(pi));
        if (c.s !== s) return null;
        const m = list2.find((x2) => (k > 0 || pi !== startP || x2.start >= startO) && !skip.has(`${pi}:${x2.start}:${x2.word}`));
        if (m) {
          c.api?.apply(s.setSelection({ para: pi, offset: m.start }, { para: pi, offset: m.end }), "nextMisspelling");
          return { ...m, para: pi };
        }
      }
      return null;
    }),
    /** the harness: the spelling cache's misspellings of a paragraph (undefined = not checked yet) and the pending batches */
    __spellProbe: ((para) => ({ list: state.spell ? getPara(para) : void 0, pending: state.spell?.pending ?? -1, loaded: !!state.spell }))
  };
  return { handlers, paint, state, dispose };
}

// src/rust-review-styles.ts
var cmpPos2 = (a, b) => a.para - b.para || a.offset - b.offset;
function chFormat(f) {
  const keys = [
    "fontAscii",
    "szHalfPt",
    "bold",
    "italic",
    "underline",
    "strike",
    "allCaps",
    "smallCaps",
    "color",
    "charSpacingTwips",
    "alignment",
    "spaceBeforeTwips",
    "spaceAfterTwips",
    "lineTwentieths",
    "indentLeftTwips",
    "indentRightTwips",
    "indentFirstLineTwips"
  ];
  const out = {};
  for (const k of keys) {
    const v = f?.[k];
    out[k] = v === void 0 ? { t: "keep" } : v === null ? { t: "null" } : { t: "val", v };
  }
  return out;
}
var ch = (v) => v === void 0 ? { t: "keep" } : v === null ? { t: "null" } : { t: "val", v };
function policyStyleOk(s, rp) {
  const set = s.kind === "character" ? rp.charStyles : rp.styles;
  return !set || set.has(styleKey(s.rawName)) || set.has(styleKey(s.id));
}
function styleHandlers(c) {
  const all = () => (c.q({ t: "listStyles" }) ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    rawName: s.rawName,
    kind: s.kind,
    builtIn: !!s.builtIn,
    defined: !!s.defined,
    quick: !!s.quick,
    hidden: !!s.hidden,
    priority: s.priority,
    inUse: !!s.inUse,
    isDefault: !!s.isDefault,
    basedOn: s.basedOn,
    next: s.next,
    link: s.link,
    autoUpdate: !!s.autoUpdate
  }));
  const listStyles = (filter = "recommended") => {
    const el = c.el;
    if (!el || !c.s) return [];
    const lang3 = uiLang(el);
    const out = all();
    if (loadedState(c)?.odtStyles) return out.sort((a, b) => a.name.localeCompare(b.name));
    const headingInUse = (n) => out.some((s) => s.rawName.toLowerCase() === `heading ${n}` && s.inUse);
    const nextHeading = (s) => {
      const h = /^heading (\d)$/.exec(s.rawName.toLowerCase());
      return !!h && +h[1] > 1 && headingInUse(+h[1] - 1);
    };
    const keep = (s) => {
      switch (filter) {
        case "gallery":
          return s.quick && (!s.hidden || nextHeading(s));
        case "recommended":
          return !s.hidden || s.inUse || nextHeading(s);
        case "inUse":
          return s.inUse;
        case "document":
          return s.defined;
        default:
          return true;
      }
    };
    const coll = new Intl.Collator(uiLocale(lang3));
    const list2 = out.filter(keep).sort((a, b) => a.priority - b.priority || coll.compare(a.name, b.name));
    const rp = el.resolvedFormattingPolicy?.() ?? null;
    return rp && filter !== "all" && (rp.styles || rp.charStyles) ? list2.filter((s) => policyStyleOk(s, rp)) : list2;
  };
  const look = (id) => {
    const v = c.q({ t: "styleLook", id })?.value;
    if (!v) return null;
    const b = (k) => !!v[k];
    return {
      fontFamily: v["fontFamily"],
      sizePt: v["sizePt"],
      bold: b("bold"),
      italic: b("italic"),
      underline: b("underline"),
      strike: b("strike"),
      allCaps: b("allCaps"),
      smallCaps: b("smallCaps"),
      color: v["color"],
      charSpacingTwips: v["charSpacingTwips"],
      alignment: v["alignment"],
      spaceBeforeTwips: v["spaceBeforeTwips"],
      spaceAfterTwips: v["spaceAfterTwips"],
      lineTwentieths: v["lineTwentieths"],
      indentLeftTwips: v["indentLeftTwips"],
      indentRightTwips: v["indentRightTwips"],
      indentFirstLineTwips: v["indentFirstLineTwips"],
      shadingHex: v["shadingHex"],
      borderTop: v["borderTop"],
      borderBottom: v["borderBottom"]
    };
  };
  const flat = (o) => {
    const r = { ...o ?? {} };
    delete r["t"];
    const src = r["src"];
    if (src && typeof src === "object" && "value" in src) r["src"] = src.value;
    return r;
  };
  const firstRun = () => {
    const el = c.el;
    const { anchor, focus } = el.selection;
    const has = anchor.para !== focus.para || anchor.offset !== focus.offset;
    const start = cmpPos2(anchor, focus) <= 0 ? anchor : focus;
    if (has) return flat(c.q({ t: "runPropsAt", pos: { para: start.para, offset: start.offset + 1 } }) ?? {});
    const st = c.s.selectionState();
    if (st.pending) return flat(st.run);
    return flat(c.q({ t: "runPropsAt", pos: focus }) ?? {});
  };
  const paraProps = (para) => flat(c.q({ t: "paraPropsAt", para }) ?? {});
  const nameOf = (id) => {
    const w = c.q({ t: "listStyles" }) ?? [];
    return w.find((s) => s.id === id)?.name ?? w.find((s) => s.link === id && s.linkName)?.linkName ?? id;
  };
  return {
    listStyles: ((filter) => listStyles(filter)),
    paragraphStyles: (() => listStyles("recommended").filter((s) => s.kind !== "character").map((s) => ({ id: s.id, name: s.name }))),
    styleFormatting: ((id) => c.s ? look(id) : null),
    /** ED-303: the TS key uses its undo stacks' lengths; here the session's flags (the key changes when the list can) */
    stylesKey: (() => {
      const el = c.el;
      if (!el || !c.s) return "";
      const ed = c.ed;
      return `${c.q({ t: "stylesVersion" }) ?? 0}:${c.q({ t: "editsSinceLoad" }) ?? 0}:${ed.canUndo() ? 1 : 0}:${ed.canRedo() ? 1 : 0}:${outerCtx2(storyCtx2(c))?.kind === "hf" ? 1 : 0}:${uiLang(el)}`;
    }),
    /** the wave-4 `currentStyles` (ED-23) with the document's default paragraph style instead of `Normal` (gate item 15) */
    currentStyles: (() => {
      const r = c.ed.currentStyles();
      if (!c.s) return r;
      const own = c.s.selectionState().para.styleId;
      return own ? r : { ...r, paragraph: c.q({ t: "defaultParagraphStyle" }) ?? r.paragraph };
    }),
    inspectStyle: (() => {
      const el = c.el;
      if (!el || !c.s) return { paragraph: { id: "Normal", name: "Normal", direct: {} }, text: { id: "", name: "", direct: {} } };
      const pp = paraProps(el.selection.focus.para);
      const run2 = firstRun();
      const pid = pp["styleId"] ?? c.q({ t: "defaultParagraphStyle" }) ?? "Normal";
      const cid = run2["charStyle"] ?? c.q({ t: "defaultCharacterStyle" }) ?? "";
      const pd = {};
      for (const k of [
        "alignment",
        "spaceBeforeTwips",
        "spaceAfterTwips",
        "lineTwentieths",
        "indentLeftTwips",
        "indentRightTwips",
        "indentFirstLineTwips",
        "numbering",
        "borders",
        "shadingHex",
        "tabStops",
        "pageBreakBefore"
      ]) {
        const v = pp[k];
        if (v !== void 0 && v !== false) pd[k] = v;
      }
      const rd = {};
      for (const k of [
        "fontAscii",
        "szHalfPt",
        "bold",
        "italic",
        "underline",
        "strike",
        "doubleStrike",
        "allCaps",
        "smallCaps",
        "color",
        "highlight",
        "vertAlign",
        "charSpacingTwips"
      ]) {
        const v = run2[k];
        if (v === void 0 || v === false) continue;
        if (run2["link"] && (k === "underline" && !run2["underlineStyle"] || k === "color" && v === "0563C1")) continue;
        rd[k] = v;
      }
      return { paragraph: { id: pid, name: nameOf(pid), direct: pd }, text: { id: cid, name: nameOf(cid), direct: rd } };
    }),
    /** ED-313: the TS `selectionFormat('linked')` composed from the raw first run props and the toolbar's paragraph props */
    selectionStyleFormat: (() => {
      if (!c.s || !c.el) return {};
      const run2 = firstRun();
      const { anchor, focus } = c.el.selection;
      const pp = paraProps(Math.min(anchor.para, focus.para));
      const f = {};
      if (run2["fontAscii"]) f["fontAscii"] = run2["fontAscii"];
      if (run2["szHalfPt"] !== void 0) f["szHalfPt"] = run2["szHalfPt"];
      for (const k of ["bold", "italic", "strike", "allCaps", "smallCaps"]) if (run2[k]) f[k] = true;
      if (run2["underline"] && !run2["link"]) f["underline"] = true;
      if (run2["color"] && !(run2["link"] && run2["color"] === "0563C1")) f["color"] = run2["color"];
      if (run2["charSpacingTwips"]) f["charSpacingTwips"] = run2["charSpacingTwips"];
      if (pp["alignment"] && pp["alignment"] !== "left") f["alignment"] = pp["alignment"];
      for (const k of ["spaceBeforeTwips", "spaceAfterTwips", "lineTwentieths"]) if (pp[k] !== void 0) f[k] = pp[k];
      for (const k of ["indentLeftTwips", "indentRightTwips", "indentFirstLineTwips"]) if (pp[k]) f[k] = pp[k];
      return f;
    }),
    createStyle: ((opts) => {
      if (!c.s || c.locked()) return null;
      const before = new Set(all().map((s) => s.id));
      const spec = { name: opts.name };
      if (opts.type !== void 0) spec["kind"] = opts.type;
      for (const k of ["basedOn", "next", "quick", "autoUpdate", "fromSelection", "apply"]) if (opts[k] !== void 0) spec[k] = opts[k];
      if (opts.format !== void 0) spec["format"] = chFormat(opts.format);
      const o = c.run({ t: "style", v: { t: "createStyle", spec } }, "createStyle");
      if (!changed(o)) return null;
      return all().find((s) => s.defined && !before.has(s.id))?.id ?? null;
    }),
    modifyStyle: ((id, opts) => {
      const spec = { next: ch(opts.next), format: chFormat(opts.format) };
      for (const k of ["name", "basedOn", "quick", "autoUpdate"]) if (opts[k] !== void 0) spec[k] = opts[k];
      return changed(c.run({ t: "style", v: { t: "modifyStyle", id, spec } }, "modifyStyle"));
    }),
    setDefaultFont: ((f) => {
      const font = { color: f.color === void 0 ? { t: "keep" } : f.color === null ? { t: "null" } : { t: "val", v: String(f.color).replace(/^#/, "").toUpperCase() } };
      for (const k of ["fontFamily", "sizePt", "bold", "italic", "strike", "allCaps", "smallCaps", "spacingTwips"]) if (f[k] !== void 0) font[k] = f[k];
      if (f.underline !== void 0) font["underline"] = f.underline !== "none";
      return changed(c.run({ t: "style", v: { t: "setDefaultFont", font } }, "setDefaultFont"));
    }),
    updateStyleFromSelection: ((id) => changed(c.run({ t: "style", v: { t: "updateStyleFromSelection", ...id !== void 0 ? { id } : {} } }, "updateStyleFromSelection"))),
    renameStyle: ((id, name) => changed(c.run({ t: "style", v: { t: "renameStyle", id, name } }, "renameStyle"))),
    deleteStyle: ((id) => changed(c.run({ t: "style", v: { t: "deleteStyle", id } }, "deleteStyle"))),
    setStyleInGallery: ((id, on) => {
      c.run({ t: "style", v: { t: "setStyleInGallery", id, on } }, "setStyleInGallery");
    }),
    clearParagraphStyle: (() => {
      c.run({ t: "style", v: { t: "clearParagraphStyle" } }, "clearParagraphStyle");
    }),
    clearCharacterStyle: (() => {
      c.run({ t: "style", v: { t: "clearCharacterStyle" } }, "clearCharacterStyle");
    }),
    /** the shell's families (the installed fonts) and the document's embedded ones (gate item 14) */
    knownFontFamilies: (() => {
      const el = c.el;
      const base = el ? Object.getPrototypeOf(el).shellKnownFontFamilies?.call(el) ?? [] : [];
      let emb = [];
      try {
        emb = c.s?.embeddedFamilies() ?? [];
      } catch {
      }
      return [.../* @__PURE__ */ new Set([...base, ...emb])].sort((a, b) => a.localeCompare(b));
    })
  };
}

// src/rust-engine-review.ts
function reviewHandlers(ed) {
  const api = apiOf(ed);
  const c = new Ctx(ed, api);
  const view = { show: false, results: [] };
  const author = authorSync(c);
  const find = findHandlers(c, view);
  const spell = spellHandlers(c);
  const clip = clipboardHandlers(c);
  const out = {
    ...revisionHandlers(c, author.sync),
    ...commentHandlers(c),
    ...find,
    ...styleHandlers(c),
    ...spell.handlers,
    ...clip.handlers,
    ...overlayHandlers(c, view)
  };
  const ctrlClick = out["__ctrlClick"];
  delete out["__ctrlClick"];
  delete out["__scrollSel"];
  const probe = out["__spellProbe"];
  delete out["__spellProbe"];
  if (!api) return out;
  Object.defineProperty(ed, "reviewProbe", { value: { spell: probe, spellState: spell.state, view }, configurable: true });
  const hooks = ed.hooks;
  if (hooks) {
    hooks.key.unshift(() => {
      author.sync();
      return false;
    });
    hooks.pointer.unshift(() => {
      author.sync();
      return false;
    });
    hooks.key.push(keyHook(c, out, clip.pushDefaults));
    hooks.pointer.push((e, hit) => {
      if (!hit) return false;
      if (ctrlClick(e, hit)) {
        e.preventDefault();
        return true;
      }
      if (e.button === 0 && c.s) {
        const r = runsOf(c, hit.para).find((x2) => hit.offset >= x2.a && hit.offset < x2.z && x2.commentIds?.length);
        if (r) c.el?.dispatchEvent(new CustomEvent("uw-comment-click", { detail: { ids: r.commentIds } }));
      }
      return false;
    });
    hooks.paint.push((ctx, page) => {
      const el = c.el;
      for (const m of OVERLAY_METHODS) el?.[m]?.(ctx, page);
    });
    hooks.under.push((ctx, page, scale) => paintWordMarks(c, ctx, page, scale));
    hooks.baseKey.push(() => wordMarksKey(c));
    hooks.overlay.push((ctx, page) => paintExtraRanges(c, ctx, page));
    hooks.adopt.push(() => {
      view.show = false;
      view.results = [];
      clip.adopt();
      author.adopt();
    });
    hooks.park.push(() => spell.dispose());
    hooks.copied.push(() => clip.notify());
  }
  author.install();
  clip.installDefaults();
  return out;
}

// src/rust-stories-input.ts
function mapEvents(o, f) {
  if (!o || o.t !== "done") return o;
  const events = o.events.map((e) => f(e)).filter((e) => e !== null);
  return { ...o, events };
}
function enterHf(st, kind, page, silent = false) {
  const l = live2(st);
  const c = ctxOf(st);
  if (!l || !c || hfEditOf(st) || c.locked) return false;
  const n = l.dl.pages.length;
  const pg = Math.max(0, Math.min(page, n - 1));
  let hp = hfPageOf(st, pg);
  if (!hp) return false;
  let side = kind === "header" ? hp.header : hp.footer;
  if (side.part === null) {
    const o2 = run(st, { t: "headerFooter", v: { t: "createHeaderFooterPart", kind, section: side.section, slot: side.slot } }, "enterHeaderFooter");
    apply(st, o2, "enterHeaderFooter");
    hp = hfPageOf(st, pg);
    if (!hp) return false;
    side = kind === "header" ? hp.header : hp.footer;
    if (side.part === null) return false;
  }
  const o = run(st, { t: "context", v: { t: "enterHeaderFooter", part: side.part, page: pg } }, "enterHeaderFooter");
  return apply(st, mapEvents(o, (ev) => ev.t === "uw-hfmode" ? silent ? null : { ...ev, active: true, kind } : ev), "enterHeaderFooter");
}
function exitHf(st, silent = false) {
  if (!hfEditOf(st)) return false;
  const o = run(st, { t: "context", v: { t: "exitHeaderFooter" } }, "exitHeaderFooter");
  return apply(st, mapEvents(o, (ev) => ev.t === "uw-hfmode" ? silent ? null : { t: "uw-hfmode", active: false } : ev), "exitHeaderFooter");
}
function switchHf(st, kind, page) {
  const hf = hfEditOf(st);
  if (!hf || hf.kind === kind && hf.page === page) return;
  exitHf(st);
  enterHf(st, kind, page);
}
function hfZone(st, e, inclusive) {
  const p = pageAt(st, e);
  if (!p) return null;
  const hp = hfPageOf(st, p.page);
  if (!hp) return null;
  if (inclusive ? p.y <= hp.header.bottom : p.y < hp.header.bottom) return { kind: "header", page: p.page };
  if (inclusive ? p.y >= hp.footer.top : p.y > hp.footer.top) return { kind: "footer", page: p.page };
  return null;
}
function textboxAt(st, e) {
  const l = live2(st);
  const p = pageAt(st, e);
  if (!l || !p) return null;
  const hf = hfEditOf(st);
  if (hf && p.page !== hf.page) return null;
  const tol = 5 / (96 / 1440 * st.ed.el.zoom);
  try {
    return l.sb.textboxAt(l.s, l.dl.inner, p.page, p.x, p.y, tol);
  } catch {
    return null;
  }
}
var tbRects = /* @__PURE__ */ new WeakMap();
function pointInTb(st, e) {
  const r = tbRects.get(st);
  if (!r || ctxOf(st)?.ctx.kind !== "textbox") return false;
  const p = pointOn(st, e, r.page);
  const c = st.ed.el.canvases[r.page];
  if (!p || !c) return false;
  const cr = c.getBoundingClientRect();
  if (e.clientY < cr.top || e.clientY > cr.bottom) return false;
  const tol = 30;
  return p.x >= r.rect.x - tol && p.x <= r.rect.x + r.rect.w + tol && p.y >= r.rect.y - tol && p.y <= r.rect.y + r.rect.h + tol;
}
function enterTextbox(st, tb) {
  const c = ctxOf(st);
  if (!c || c.locked || c.ctx.kind === "textbox") return false;
  if (c.ctx.kind === "cell") exec(st, { t: "context", v: { t: "exitCell" } }, "exitCell");
  if (ctxOf(st)?.ctx.kind === "note") exec(st, { t: "context", v: { t: "exitNote" } }, "exitNote");
  const o = run(st, { t: "context", v: { t: "enterTextboxAt", focus: tb.focus, page: tb.page } }, "enterTextbox");
  const ok = apply(st, o, "enterTextbox");
  if (ok && ctxOf(st)?.ctx.kind === "textbox") tbRects.set(st, { page: tb.page, rect: tb.rect });
  st.ed.focusEditor();
  return ok;
}
function exitTextbox(st) {
  if (ctxOf(st)?.ctx.kind !== "textbox") return false;
  tbRects.delete(st);
  return exec(st, { t: "context", v: { t: "exitTextbox" } }, "exitTextbox");
}
function routeClick(st, e) {
  const c = ctxOf(st);
  const l = live2(st);
  if (!c || !l || c.locked) return;
  const o = outerOf(c.ctx);
  if (o.kind === "hf" || c.ctx.kind === "textbox") return;
  const p = pageAt(st, e);
  if (!p) return;
  let at;
  try {
    at = l.sb.locateAt(l.s, l.dl.inner, p.page, p.x, p.y);
  } catch {
    at = null;
  }
  if (!at) return;
  if (at.kind === "note") {
    const cur = c.ctx;
    if (cur.kind !== "note" || cur.footnote !== at.footnote || cur.id !== at.id) {
      exec(st, { t: "context", v: { t: "enterNote", footnote: at.footnote, id: at.id } }, "enterNote");
    }
    return;
  }
  if (c.ctx.kind === "note") exec(st, { t: "context", v: { t: "exitNote" } }, "exitNote");
  const now2 = ctxOf(st)?.ctx;
  if (at.kind === "cell") {
    if (now2 && now2.kind === "cell" && now2.anchor === at.anchor && sameHops(now2.hops, at.hops)) return;
    exec(st, { t: "context", v: { t: "enterCell", anchor: at.anchor, hops: wireHops(at.hops) } }, "enterCell");
  } else if (at.kind === "body" && now2?.kind === "cell") {
    exec(st, { t: "context", v: { t: "exitCell" } }, "exitCell");
  }
}
function dragCellSel(st, e) {
  const l = live2(st);
  const p = pageAt(st, e);
  if (!l) return false;
  if (p) {
    let o = null;
    try {
      o = l.sb.dragCellSel(l.s, l.dl.inner, p.page, p.x, p.y);
    } catch {
      o = null;
    }
    if (o) apply(st, o, "dragCellSel");
  }
  return !!ctxOf(st)?.tableSel;
}
function defaultClick(st, e) {
  const startCell = ctxOf(st)?.ctx.kind === "cell";
  st.api?.defaultClick(e, startCell ? (ev) => dragCellSel(st, ev) : void 0);
}
function textboxPointer(st, e) {
  const c = ctxOf(st);
  if (!c || e.button !== 0 || st.ed.el.protectedMode) return false;
  if (c.ctx.kind === "textbox" && pointInTb(st, e)) return false;
  let changedScope = false;
  if (c.ctx.kind === "textbox") {
    exitTextbox(st);
    changedScope = true;
  }
  const tb = textboxAt(st, e);
  if (tb && !tb.onBorder) {
    if (enterTextbox(st, tb)) changedScope = true;
  }
  if (!changedScope) return false;
  lateRest(st, e);
  return true;
}
function lateRest(st, e) {
  const c = ctxOf(st);
  if (!c) return;
  const hf = hfEditOf(st);
  if (e.button === 0 && hf && c.ctx.kind !== "textbox") {
    const region = hfZone(st, e, true);
    if (region && (region.kind !== hf.kind || region.page !== hf.page)) {
      switchHf(st, region.kind, region.page);
      const pos = st.api?.hitAt(e);
      if (pos) st.ed.setSelection(pos);
      st.ed.focusEditor();
      e.preventDefault();
      return;
    }
  }
  if (e.button === 0 && e.shiftKey && c.ctx.kind === "cell") {
    if (dragCellSel(st, e)) {
      e.preventDefault();
      st.ed.focusEditor();
      return;
    }
  }
  noScroll(st, () => {
    if (e.button === 0 && ctxOf(st)?.tableSel && !e.shiftKey) exec(st, { t: "table", v: { t: "clearTableSelection" } }, "clearTableSelection");
    if (e.button === 0 && !e.shiftKey) routeClick(st, e);
  });
  defaultClick(st, e);
}
function noScroll(st, fn) {
  const el = st.ed.el;
  const own = Object.prototype.hasOwnProperty.call(el, "animateScrollTo") ? el.animateScrollTo : void 0;
  el.animateScrollTo = () => {
  };
  try {
    fn();
  } finally {
    if (own) el.animateScrollTo = own;
    else delete el.animateScrollTo;
  }
}
function latePointer(st, e) {
  const c = ctxOf(st);
  const l = live2(st);
  if (!c || !l) return false;
  let involved = c.ctx.kind !== "body" || !!c.tableSel;
  if (!involved && e.button === 0 && !e.shiftKey && !c.locked) {
    const p = pageAt(st, e);
    let at = null;
    try {
      at = p ? l.sb.locateAt(l.s, l.dl.inner, p.page, p.x, p.y) : null;
    } catch {
      at = null;
    }
    involved = !!at && (at.kind === "cell" || at.kind === "note");
  }
  if (!involved) return false;
  lateRest(st, e);
  return true;
}
function dblHook(st, e) {
  const c = ctxOf(st);
  const ed = st.ed;
  if (!c) return false;
  const hf = hfEditOf(st);
  if (hf && c.ctx.kind !== "textbox") {
    const region = hfZone(st, e, true);
    if (region && (region.kind !== hf.kind || region.page !== hf.page)) switchHf(st, region.kind, region.page);
  }
  const now2 = ctxOf(st);
  if (!now2) return false;
  if (now2.ctx.kind !== "textbox" && !ed.el.protectedMode) {
    const tb = textboxAt(st, e);
    if (tb && enterTextbox(st, tb)) {
      const pos = st.api?.hitAt(e);
      if (pos) ed.setSelection(pos);
      return true;
    }
  }
  if (now2.ctx.kind === "textbox" && !pointInTb(st, e)) {
    exitTextbox(st);
    return true;
  }
  if (ed.el.view === "print" && !hfEditOf(st) && now2.ctx.kind !== "textbox") {
    const zone = hfZone(st, e, false);
    if (zone) {
      if (ed.el.protectedMode) {
        ed.el.dispatchEvent(new CustomEvent("uw-blocked", { detail: { reason: "protected" } }));
        return true;
      }
      enterHf(st, zone.kind, zone.page);
      const pos = hfEditOf(st) ? st.api?.hitAt(e) : null;
      if (pos) ed.setSelection(pos);
      return true;
    }
  }
  if (hfEditOf(st) && !hfZone(st, e, true)) {
    exitHf(st);
    return true;
  }
  const hit = st.api?.hitAt(e);
  const l = live2(st);
  if (!hit || !l) return false;
  let nr = null;
  try {
    nr = l.sb.noteAt(l.s, hit.para, hit.offset);
  } catch {
    nr = null;
  }
  const cur = ctxOf(st)?.ctx;
  if (nr?.ref && cur?.kind !== "note") {
    openNote(st, nr.ref.footnote, nr.ref.id);
    return true;
  }
  if (nr && cur?.kind === "note" && nr.mark) {
    goToNoteRef(st, cur.footnote, cur.id);
    return true;
  }
  return false;
}
function openNote(st, footnote, id) {
  const c = ctxOf(st);
  if (!c || c.locked) return false;
  const o = run(st, { t: "note", v: { t: "open", footnote, id } }, "openNote");
  apply(st, o, "openNote");
  const n = ctxOf(st)?.ctx;
  return !!n && n.kind === "note" && n.id === id && n.footnote === footnote;
}
function goToNoteRef(st, footnote, id) {
  const refs = query(st, { t: "noteRefs", kind: footnote })?.v;
  if (refs && !refs.some((r) => r.id === id)) {
    if (ctxOf(st)?.ctx.kind === "note") exec(st, { t: "context", v: { t: "exitNote" } }, "exitNote");
    return false;
  }
  const before = JSON.stringify(st.ed.el.selection);
  const o = run(st, { t: "note", v: { t: "goToRef", footnote, id } }, "goToNoteRef");
  apply(st, o, "goToNoteRef");
  return !!o && o.t === "done" && (JSON.stringify(st.ed.el.selection) !== before || ctxOf(st)?.ctx.kind === "body");
}
var done = (e) => {
  e.preventDefault();
  e.stopImmediatePropagation();
  return true;
};
function keyHook2(st, e) {
  const c = ctxOf(st);
  if (!c) return false;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key;
  if (c.tableSel) {
    const arrows = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
    if (arrows[k] && !e.ctrlKey && !e.altKey) {
      done(e);
      exec(st, { t: "table", v: { t: "tableSelArrow", key: arrows[k], shift: e.shiftKey } }, "tableSelArrow");
      return true;
    }
    if (k === "Escape") {
      done(e);
      exec(st, { t: "table", v: { t: "clearTableSelection" } }, "clearTableSelection");
      return true;
    }
    if (k === "Delete" || k === "Backspace") {
      done(e);
      exec(st, { t: "table", v: { t: "tableSelDelete", backspace: k === "Backspace" } }, "tableSelDelete");
      return true;
    }
    if (k === "Tab") exec(st, { t: "table", v: { t: "clearTableSelection" } }, "clearTableSelection");
  }
  const now2 = ctxOf(st)?.ctx;
  if (!now2) return false;
  if (now2.kind === "cell" && !c.locked) {
    if (ctrl && e.shiftKey && k === "Enter") {
      done(e);
      exec(st, { t: "table", v: { t: "splitTable" } }, "splitTable");
      return true;
    }
    if (e.altKey && e.shiftKey && (k === "ArrowUp" || k === "ArrowDown")) {
      done(e);
      exec(st, { t: "table", v: { t: "moveTableRow", dir: k === "ArrowUp" ? -1 : 1 } }, "moveTableRow");
      return true;
    }
  }
  if (ctrl && e.altKey && !e.shiftKey && (k.toLowerCase() === "f" || k.toLowerCase() === "d")) {
    done(e);
    insertNote(st, k.toLowerCase() === "f");
    return true;
  }
  if (ctrl && (k === "Home" || k === "End") && now2.kind === "cell" && !e.shiftKey) {
    exec(st, { t: "context", v: { t: "exitCell" } }, "exitCell");
    return false;
  }
  if (k === "Tab" && !ctrl && now2.kind === "cell") {
    done(e);
    const l = live2(st);
    if (!l) return true;
    let o = null;
    try {
      o = l.sb.moveCell(l.s, l.dl.inner, e.shiftKey ? -1 : 1);
    } catch {
      o = null;
    }
    if (o) apply(st, o, "moveCell");
    return true;
  }
  return false;
}
function lateKeyHook(st, e) {
  if (e.key !== "Escape") return false;
  const c = ctxOf(st);
  if (!c) return false;
  if (c.ctx.kind === "textbox") {
    done(e);
    exitTextbox(st);
    return true;
  }
  if (c.ctx.kind === "note") {
    done(e);
    goToNoteRef(st, c.ctx.footnote, c.ctx.id);
    return true;
  }
  if (hfEditOf(st)) {
    done(e);
    exitHf(st);
    return true;
  }
  if (c.ctx.kind === "cell") {
    done(e);
    exec(st, { t: "context", v: { t: "exitCell" } }, "exitCell");
    return true;
  }
  return false;
}
function moveHook(st, dir, extend) {
  if (dir !== "left" && dir !== "right" && dir !== "up" && dir !== "down") return false;
  const l = live2(st);
  if (!l) return false;
  let o = null;
  try {
    o = l.sb.tableNavigate(l.s, l.dl.inner, dir, extend);
  } catch {
    o = null;
  }
  if (!o) return false;
  apply(st, o, "tableNavigate");
  return true;
}
function insertNote(st, footnote, mark) {
  const o = run(st, { t: "note", v: { t: "insert", footnote, ...mark !== void 0 ? { mark } : {} } }, footnote ? "insertFootnote" : "insertEndnote");
  if (!apply(st, o, footnote ? "insertFootnote" : "insertEndnote") || !changed2(o)) return null;
  const c = ctxOf(st)?.ctx;
  return c && c.kind === "note" ? c.id : null;
}
function changed2(o) {
  return !!o && o.t === "done" && o.stories.length > 0;
}

// src/rust-stories.ts
var PX_PER_TWIP5 = 96 / 1440;
var TWIPS_PER_PT = 20;
var SEL_FILL2 = "rgba(58,114,196,0.35)";
var DEFAULT_FONT_CSS2 = '"Liberation Sans"';
var states3 = /* @__PURE__ */ new WeakMap();
function stOf(ed) {
  let s = states3.get(ed);
  if (!s) {
    const api = typeof ed.frontApi === "function" ? ed.frontApi() : null;
    s = { ed, api, sb: null, hideDocText: false, ctxCache: null, hooked: false, lateHooked: false };
    states3.set(ed, s);
  }
  return s;
}
function sbOf(st) {
  if (st.sb) return st.sb;
  const mod2 = st.api?.module;
  if (!mod2) return null;
  try {
    st.sb = bindStories(mod2.exports, mod2.binding);
  } catch {
    st.sb = null;
  }
  return st.sb;
}
function live2(st) {
  const api = st.api;
  const s = api?.session;
  const dl = api?.dl;
  const sb = sbOf(st);
  if (!api || !s || !dl || !sb) return null;
  return { api, s, dl, sb };
}
function ctxOf(st) {
  const api = st.api;
  const s = api?.session;
  const sb = sbOf(st);
  if (!s || !sb) return null;
  const gen = api.gen;
  if (st.ctxCache && st.ctxCache.gen === gen && st.ctxCache.session === s) return st.ctxCache.v;
  const v = sb.storyContext(s);
  st.ctxCache = { gen, session: s, v };
  return v;
}
function outerOf(c) {
  return c.kind === "textbox" ? outerOf(c.outer) : c;
}
function hfEditOf(st) {
  const c = ctxOf(st);
  if (!c) return null;
  const o = outerOf(c.ctx);
  return o.kind === "hf" ? { kind: o.hfKind, part: o.part, page: o.page } : null;
}
function sameHops(a, b) {
  return a.length === b.length && a.every((h, i2) => h.r === b[i2].r && h.c === b[i2].c && (i2 === a.length - 1 || h.b === b[i2].b));
}
function wireHops(hops) {
  return hops.map((h) => h.b !== void 0 ? { row: h.r, col: h.c, block: h.b } : { row: h.r, col: h.c });
}
function pageAt(st, e) {
  const el = st.ed.el;
  const scale = PX_PER_TWIP5 * el.zoom;
  for (let pg = 0; pg < el.canvases.length; pg++) {
    const r = el.canvases[pg].getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) continue;
    return { page: pg, x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }
  return null;
}
function pointOn(st, e, pg) {
  const c = st.ed.el.canvases[pg];
  if (!c) return null;
  const r = c.getBoundingClientRect();
  const scale = PX_PER_TWIP5 * st.ed.el.zoom;
  return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
}
function apply(st, o, what) {
  if (!st.api) return false;
  st.ctxCache = null;
  return st.api.apply(noteEvents(o), what);
}
function noteEvents(o) {
  if (!o || o.t !== "done" || !o.events.some((e) => e.t === "uw-notemode")) return o;
  const events = o.events.map((e) => {
    if (e.t !== "uw-notemode") return e;
    const v = e;
    return v.active ? { t: "uw-notemode", active: true, kind: v.footnote ? "footnote" : "endnote", id: v.id ?? 0 } : { t: "uw-notemode", active: false };
  });
  return { ...o, events };
}
function run(st, cmd2, what) {
  const s = st.api?.session;
  if (!s) return null;
  try {
    return s.command(cmd2);
  } catch (err2) {
    st.api?.warnOnce(`stories:${what}`, `[universal-write] engine="rust": ${what} failed`, err2);
    return null;
  }
}
function exec(st, cmd2, what) {
  return apply(st, run(st, cmd2, what), what);
}
function query(st, q) {
  const s = st.api?.session;
  if (!s) return null;
  try {
    return s.query(q);
  } catch {
    return null;
  }
}
function changed3(o) {
  return !!o && o.t === "done" && (o.stories.length > 0 || !!o.formatting);
}
var tableCache = /* @__PURE__ */ new WeakMap();
function tableStateOf(st) {
  const api = st.api;
  const s = api?.session;
  const sb = sbOf(st);
  if (!s || !sb) return null;
  const gen = api?.gen ?? 0;
  const dl = api?.dl ?? null;
  const c = tableCache.get(st);
  if (c && c.gen === gen && c.dl === dl) return c.v;
  let v = null;
  try {
    v = sb.tableState(s, dl ? dl.inner : null);
  } catch {
    v = null;
  }
  tableCache.set(st, { gen, dl, v });
  return v;
}
function tsTableState(v) {
  if (!v) return null;
  const { anchor: _a2, path: _p, layoutIn: _l, ...rest } = v;
  return rest;
}
function layoutIn(st) {
  return { rowHeights: tableStateOf(st)?.layoutIn.rowHeights ?? [] };
}
function hfPageOf(st, pg) {
  const l = live2(st);
  if (!l) return null;
  try {
    return l.sb.hfPage(l.s, l.dl.inner, pg);
  } catch {
    return null;
  }
}
function caretPage(st) {
  if (!st.api) return 0;
  const hf = hfEditOf(st);
  if (hf) return hf.page;
  const n = st.api?.dl?.pages.length ?? 1;
  const c = ctxOf(st)?.ctx;
  const p = c && c.kind === "body" ? st.api?.caret()?.page : void 0;
  return Math.max(0, Math.min(p ?? st.ed.currentPage() - 1, n - 1));
}
function paintHfBands(st, ctx, scale, pg, hf) {
  const hp = hfPageOf(st, pg);
  if (!hp) return;
  const el = st.ed.el;
  const dark = el.pageDark;
  const dpr = window.devicePixelRatio || 1;
  const pageW = hp.width;
  const mL = hp.marginLeft ?? 1440, mR = hp.marginRight ?? 1440;
  const lang3 = uiLang(el);
  const draw = (kind) => {
    const side = kind === "header" ? hp.header : hp.footer;
    const lineY = kind === "header" ? side.bottom : side.top;
    const bandTop = kind === "header" ? 0 : lineY;
    const bandBot = kind === "header" ? lineY : hp.height;
    const active2 = kind === hf.kind && pg === hf.page;
    ctx.save();
    ctx.fillStyle = active2 ? dark ? "rgba(80,130,200,0.16)" : "rgba(43,87,154,0.09)" : dark ? "rgba(120,120,120,0.10)" : "rgba(120,120,120,0.06)";
    ctx.fillRect(0, bandTop * scale, pageW * scale, (bandBot - bandTop) * scale);
    ctx.strokeStyle = active2 ? dark ? "#5b8def" : "#2b579a" : dark ? "#777" : "#9aa0a6";
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = Math.max(1, dpr);
    ctx.beginPath();
    ctx.moveTo(mL * scale, lineY * scale);
    ctx.lineTo((pageW - mR) * scale, lineY * scale);
    ctx.stroke();
    ctx.setLineDash([]);
    const name = hfBandLabel(kind, hp.type, hp.evenOdd, Math.min(hp.section, hp.sections - 1), hp.sections, lang3);
    const same = side.linked ? sameAsPreviousLabel(lang3) : null;
    ctx.font = `${8 * TWIPS_PER_PT * scale}px ${DEFAULT_FONT_CSS2}`;
    const th = 13 * TWIPS_PER_PT * scale, pad = 4 * TWIPS_PER_PT * scale;
    const ty = kind === "header" ? lineY * scale : lineY * scale - th;
    const tag = (text, x2, right) => {
      const w = ctx.measureText(text).width + pad * 2;
      const x0 = right ? x2 - w : x2;
      ctx.fillStyle = dark ? "#2d2f33" : "#eef2f8";
      ctx.fillRect(x0, ty, w, th);
      ctx.strokeStyle = active2 ? dark ? "#5b8def" : "#2b579a" : dark ? "#777" : "#9aa0a6";
      ctx.lineWidth = Math.max(1, dpr) * 0.75;
      ctx.strokeRect(x0, ty, w, th);
      ctx.fillStyle = active2 ? dark ? "#9bc0ff" : "#2b579a" : dark ? "#c4c7c5" : "#5f6368";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x0 + pad, ty + th / 2);
    };
    tag(name, mL * scale, false);
    if (same) tag(same, (pageW - mR) * scale, true);
    ctx.restore();
  };
  draw("header");
  draw("footer");
}
function paintGridlines(st, ctx, pg, scale) {
  const l = live2(st);
  if (!l) return;
  const boxes = l.sb.cellBoxes(l.dl.inner, pg);
  if (!boxes.length) return;
  ctx.save();
  ctx.strokeStyle = st.ed.el.pageDark ? "rgba(120,170,230,0.75)" : "rgba(80,140,210,0.75)";
  ctx.lineWidth = 1 / scale;
  ctx.setLineDash([2 / scale, 2 / scale]);
  ctx.beginPath();
  for (const b of boxes) ctx.rect(b.x, b.y, b.w, b.h);
  ctx.stroke();
  ctx.restore();
}
function mine(f) {
  return Object.assign(f, { front: "S" });
}
function hook(st) {
  if (st.hooked) return;
  st.hooked = true;
  const ed = st.ed;
  const hooks = ed.hooks;
  if (!hooks || !st.api) return;
  hooks.key.push((e) => keyHook2(st, e));
  hooks.pointer.push((e) => textboxPointer(st, e));
  hooks.pointerLate.push((e) => latePointer(st, e));
  hooks.dbl.push((e) => dblHook(st, e));
  hooks.move.push((dir, extend) => moveHook(st, dir, extend));
  hooks.state.push((v) => {
    v["table"] = tsTableState(tableStateOf(st));
  });
  hooks.hideSelection.push(() => !!ctxOf(st)?.tableSel);
  hooks.baseKey.push(() => {
    const hf = hfEditOf(st);
    return hf ? `|hf${st.hideDocText ? 2 : 1}` : "";
  });
  const prevLayers = hooks.layers;
  hooks.layers = (page, hf, n, dim) => {
    if (hfEditOf(st)) {
      const out = [[0, hf, 1]];
      if (!(st.hideDocText && !st.ed.el.printRender)) out.push([hf, n, dim]);
      return out;
    }
    return prevLayers ? prevLayers(page, hf, n, dim) : null;
  };
  const gridOn = () => !!st.ed.el.gridlines;
  hooks.baseKey.push(() => gridOn() ? "|grid" : "");
  hooks.under.push((ctx, page, scale) => {
    if (gridOn()) paintGridlines(st, ctx, page, scale);
  });
  hooks.overlay.push(mine((ctx, page, scale) => {
    const c = ctxOf(st);
    if (!c) return;
    const l = live2(st);
    if (c.tableSel && l) {
      ctx.fillStyle = SEL_FILL2;
      for (const b of l.sb.tableSelRects(l.s, l.dl.inner, page)) ctx.fillRect(b.x, b.y, b.w, b.h);
    }
    const hf = hfEditOf(st);
    if (hf) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      paintHfBands(st, ctx, scale, page, hf);
      ctx.restore();
    }
  }));
  hooks.adopt.push(() => {
    st.ctxCache = null;
    if (st.lateHooked) return;
    st.lateHooked = true;
    hooks.key.push((e) => lateKeyHook(st, e));
  });
}

// src/rust-engine-stories.ts
var opt = (v) => v === void 0 ? void 0 : v === null ? {} : { value: v };
function sepWire(s) {
  if (s === void 0) return void 0;
  return typeof s === "object" ? { t: "char", v: s.char } : { t: s };
}
function propsWire(p) {
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0));
  const out = {};
  if (p.table) out["table"] = clean({ ...p.table, width: opt(p.table.width) });
  if (p.row) out["row"] = clean({ ...p.row, height: p.row.height === void 0 ? void 0 : p.row.height === null ? {} : { value: { f0: p.row.height.twips, f1: p.row.height.rule } } });
  if (p.column && p.column.width !== void 0) out["columnWidth"] = opt(p.column.width);
  if (p.cell) out["cell"] = clean({ ...p.cell, width: opt(p.cell.width), margins: opt(p.cell.margins) });
  return out;
}
function hfAt2(st) {
  const page = caretPage(st);
  const hp = hfPageOf(st, page);
  if (!hp) return null;
  const hf = hfEditOf(st);
  const side = hf ? hf.kind === "header" ? hp.header : hp.footer : null;
  return { page, at: { section: Math.min(hp.section, hp.sections - 1), slot: side?.slot ?? hp.type }, kind: hf?.kind ?? null };
}
function hfOp(st, cmd2, what) {
  const hf = hfEditOf(st);
  const o = run(st, { t: "headerFooter", v: cmd2 }, what);
  apply(st, mapEvents(o, (ev) => ev.t === "uw-hfmode" ? null : ev), what);
  if (!hf) return;
  const now2 = hfEditOf(st);
  const hp = hfPageOf(st, Math.min(hf.page, Math.max(0, (st.api?.dl?.pages.length ?? 1) - 1)));
  const shown = hp ? hf.kind === "header" ? hp.header.part : hp.footer.part : null;
  if (now2 && shown !== now2.part) {
    exitHf(st, true);
    enterHf(st, hf.kind, now2.page, true);
  }
  st.ed.el.dispatchEvent(new CustomEvent("uw-hfmode", { detail: { active: !!hfEditOf(st), kind: hf.kind } }));
}
var qv = (st, q) => query(st, q)?.v;
function shellThrough(st, name, args) {
  const el = st.ed?.el;
  if (!el) return void 0;
  const proto = Object.getPrototypeOf(el);
  const f = proto[name];
  try {
    return typeof f === "function" ? f.apply(el, args) : void 0;
  } catch (e) {
    st.api?.warnOnce(`shell:${name}`, `[universal-write] engine="rust": ${name} (shell state through the TS code) failed`, e);
    return void 0;
  }
}
function penOf(st) {
  const p = shellThrough(st, "getBorderPen", []);
  return p ? Object.fromEntries(Object.entries(p).filter(([, v]) => v !== void 0)) : null;
}
function storiesHandlers(ed) {
  const st = stOf(ed);
  hook(st);
  const t = (v, what) => exec(st, { t: "table", v }, what);
  const L = () => layoutIn(st);
  const h = {
    // ───────────── tabelas ─────────────
    insertTable: (rows, cols, opts = {}) => {
      t({ t: "insertTable", rows, cols, ...opts.autofit ? { autofit: opts.autofit } : {}, ...opts.colWidthTwips !== void 0 ? { colWidthTwips: opts.colWidthTwips } : {}, layout: { rowHeights: [] } }, "insertTable");
    },
    insertRowAbove: () => {
      t({ t: "insertRowAbove" }, "insertRowAbove");
    },
    insertRowBelow: () => {
      t({ t: "insertRowBelow" }, "insertRowBelow");
    },
    insertColumnLeft: () => {
      t({ t: "insertColumnLeft" }, "insertColumnLeft");
    },
    insertColumnRight: () => {
      t({ t: "insertColumnRight" }, "insertColumnRight");
    },
    insertCells: (shift = "down") => {
      t({ t: "insertCells", shift }, "insertCells");
    },
    deleteCells: (shift = "left") => {
      t({ t: "deleteCells", shift }, "deleteCells");
    },
    deleteRow: () => {
      t({ t: "deleteRow" }, "deleteRow");
    },
    deleteColumn: () => {
      t({ t: "deleteColumn" }, "deleteColumn");
    },
    deleteTable: () => {
      t({ t: "deleteTable" }, "deleteTable");
    },
    mergeCells: () => {
      t({ t: "mergeCells" }, "mergeCells");
    },
    splitCell: (cols = 2, rows = 1, mergeFirst = true) => {
      t({ t: "splitCell", cols, rows, mergeFirst, layout: L() }, "splitCell");
    },
    splitTable: () => {
      t({ t: "splitTable" }, "splitTable");
    },
    selectCell: () => {
      t({ t: "selectCell" }, "selectCell");
    },
    selectRow: () => {
      t({ t: "selectRow" }, "selectRow");
    },
    selectColumn: () => {
      t({ t: "selectColumn" }, "selectColumn");
    },
    selectTable: () => {
      t({ t: "selectTable" }, "selectTable");
    },
    distributeRows: () => {
      t({ t: "distributeRows", layout: L() }, "distributeRows");
    },
    distributeColumns: () => {
      t({ t: "distributeColumns" }, "distributeColumns");
    },
    setRowHeight: (twips, rule = "atLeast") => {
      t({ t: "setRowHeight", twips, exact: rule === "exact" }, "setRowHeight");
    },
    setColumnWidth: (twips) => {
      t({ t: "setColumnWidth", twips }, "setColumnWidth");
    },
    autoFitTable: (mode) => {
      t({ t: "autoFitTable", mode, layout: L() }, "autoFitTable");
    },
    setCellAlignment: (horizontal, vertical) => {
      t({ t: "setCellAlignment", horizontal, vertical }, "setCellAlignment");
    },
    setTextDirection: (dir) => {
      t({ t: "setTextDirection", dir }, "setTextDirection");
    },
    cycleTextDirection: () => {
      t({ t: "cycleTextDirection" }, "cycleTextDirection");
    },
    toggleRepeatHeaderRows: () => {
      t({ t: "toggleRepeatHeaderRows" }, "toggleRepeatHeaderRows");
    },
    setTableCellMargins: (m, spacingTwips, autoResize) => {
      t({ t: "setTableCellMargins", margins: { ...m }, ...spacingTwips !== void 0 ? { spacingTwips } : {}, ...autoResize !== void 0 ? { autoResize } : {} }, "setTableCellMargins");
    },
    sort: (req) => {
      if (!req?.keys?.length) return false;
      const o = run(st, {
        t: "table",
        v: {
          t: "sort",
          keys: req.keys.map((k) => ({ f0: k.column, f1: k.type, ...k.desc ? { f2: true } : {} })),
          ...req.header !== void 0 ? { header: req.header } : {},
          ...req.caseSensitive !== void 0 ? { caseSensitive: req.caseSensitive } : {},
          ...req.separator !== void 0 ? { separator: sepWire(req.separator) } : {}
        }
      }, "sort");
      apply(st, o, "sort");
      return changed3(o);
    },
    sortInfo: (separator) => {
      const l = live2(st);
      if (!l) return null;
      try {
        return l.sb.sortInfo(l.s, separator);
      } catch {
        return null;
      }
    },
    convertTableToText: (separator = "tab") => {
      t({ t: "convertTableToText", separator: sepWire(separator) }, "convertTableToText");
    },
    convertTextToTable: (o = {}) => {
      const r = run(st, {
        t: "table",
        v: {
          t: "convertTextToTable",
          ...o.separator !== void 0 ? { separator: sepWire(o.separator) } : {},
          ...o.cols !== void 0 ? { cols: o.cols } : {},
          ...o.autofit !== void 0 ? { autofit: o.autofit } : {},
          ...o.colWidthTwips !== void 0 ? { colWidthTwips: o.colWidthTwips } : {},
          layout: { rowHeights: [] }
        }
      }, "convertTextToTable");
      apply(st, r, "convertTextToTable");
      return changed3(r);
    },
    textToTableGuess: (separator, cols) => {
      const l = live2(st);
      if (!l) return null;
      try {
        return l.sb.textToTableGuess(l.s, separator, cols);
      } catch {
        return null;
      }
    },
    setTableStyle: async (name) => {
      t({ t: "setTableStyle", ...name ? { name } : {} }, "setTableStyle");
    },
    setTableStyleOptions: (o) => {
      t({ t: "setTableStyleOptions", ...o }, "setTableStyleOptions");
    },
    setCellShading: (color, pattern, applyTo) => {
      const c = color === null || color === void 0 ? void 0 : typeof color === "string" ? { t: "hex", v: color } : { t: "theme", ...color };
      t({ t: "setCellShading", ...c ? { color: c } : {}, ...pattern ? { pattern } : {}, ...applyTo ? { applyTo } : {} }, "setCellShading");
    },
    setTableBorderSides: (sides, applyTo = "cell") => {
      const list2 = Object.entries(sides).filter(([, v]) => v !== void 0).map(([k, v]) => v ? { f0: k, f1: v } : { f0: k });
      t({ t: "setTableBorderSides", sides: list2, applyTo }, "setTableBorderSides");
    },
    setCellBorders: (kind, spec) => {
      const pen = spec === void 0 ? penOf(st) : spec;
      t({ t: "setCellBorders", kind, ...pen ? { spec: pen } : {} }, "setCellBorders");
    },
    setTableProperties: (p) => {
      t({ t: "setTableProperties", input: propsWire(p ?? {}), layout: L() }, "setTableProperties");
    },
    insertFormula: (formula, numberFormat) => {
      const o = run(st, { t: "table", v: { t: "insertFormula", ...formula !== void 0 ? { formula } : {}, ...numberFormat ? { numberFormat } : {} } }, "insertFormula");
      apply(st, o, "insertFormula");
      return changed3(o);
    },
    suggestFormula: () => qv(st, { t: "suggestFormula" }) ?? "=",
    previewFormula: (formula, numberFormat) => query(st, { t: "previewFormula", formula, ...numberFormat ? { numberFormat } : {} })?.value ?? "",
    resizeTableColumn: (boundary, deltaTwips) => {
      const o = run(st, { t: "table", v: { t: "resizeTableColumn", boundary, deltaTwips } }, "resizeTableColumn");
      apply(st, o, "resizeTableColumn");
      return changed3(o);
    },
    resizeTableRow: (row, deltaTwips) => {
      const o = run(st, { t: "table", v: { t: "resizeTableRow", row, deltaTwips, layout: L() } }, "resizeTableRow");
      apply(st, o, "resizeTableRow");
      return changed3(o);
    },
    editingTableCell: () => ctxOf(st)?.ctx.kind === "cell",
    getTableState: () => tsTableState(tableStateOf(st)),
    // shell-through (estado da casca; ED-105): a caneta das bordas, a ferramenta, as linhas de grade, a galeria
    tableStyleListNow: () => completionTableStyles(st.ed),
    // wave 7 (A2): the session's gallery (ED-105 for the list closed)
    // wave 7 (A2): the session's mini-document (the document's styles and theme; uo_shell_preview)
    renderTableStyleThumb: (canvas, name, look) => completionTableStyleThumb2(st.ed, canvas, name, look),
    // the session's style-sheet counter (frontier R's query): a cache key of the galleries (ED-105)
    stylesVersion: () => qv(st, { t: "stylesVersion" }) ?? 0,
    // ───────────── cabeçalho e rodapé ─────────────
    enterHeaderFooter: (kind, activePage = 0, silent = false) => {
      enterHf(st, kind, activePage, silent);
    },
    exitHeaderFooter: (silent = false) => {
      exitHf(st, silent);
    },
    editingHeaderFooter: () => hfEditOf(st)?.kind ?? null,
    getHeaderFooterOptions: () => {
      const c = hfAt2(st);
      if (!c) return null;
      const a = query(st, { t: "headerFooterOptions", at: c.at });
      if (!a) return null;
      return {
        section: a.section,
        sectionCount: a.sectionCount,
        page: c.page,
        part: c.kind ? { kind: c.kind, type: c.at.slot } : null,
        differentFirstPage: !!a.differentFirstPage,
        differentOddEven: !!a.differentOddEven,
        headerDistance: a.headerDistance,
        footerDistance: a.footerDistance,
        linkToPrevious: c.kind && a.section > 0 ? !!a.linkToPrevious : false,
        documentTextShown: !st.hideDocText
      };
    },
    getPageNumberFormat: () => {
      const c = hfAt2(st);
      if (!c) return null;
      const a = query(st, { t: "pageNumberFormat", at: c.at });
      if (!a) return null;
      return { format: a.format, chapter: a.chapter ? { level: a.chapter.f0, separator: a.chapter.f1 } : null, start: a.start ?? null };
    },
    setDifferentFirstPage: (on) => {
      const c = hfAt2(st);
      if (c && !ctxOf(st)?.locked) hfOp(st, { t: "setDifferentFirstPage", on, at: c.at }, "setDifferentFirstPage");
    },
    setDifferentOddEven: (on) => {
      if (!ctxOf(st)?.locked) hfOp(st, { t: "setDifferentOddEven", on }, "setDifferentOddEven");
    },
    setHeaderFooterDistance: (d) => {
      const c = hfAt2(st);
      if (c && !ctxOf(st)?.locked) hfOp(st, { t: "setHeaderFooterDistance", ...d.header !== void 0 ? { header: d.header } : {}, ...d.footer !== void 0 ? { footer: d.footer } : {}, at: c.at }, "setHeaderFooterDistance");
    },
    setLinkToPrevious: (on, kind) => {
      const c = hfAt2(st);
      if (!c || c.at.section === 0 || ctxOf(st)?.locked) return;
      hfOp(st, { t: "setLinkToPrevious", on, ...kind ?? c.kind ? { kind: kind ?? c.kind } : {}, at: c.at }, "setLinkToPrevious");
    },
    removeHeaderFooter: (kind) => {
      const c = hfAt2(st);
      if (c && !ctxOf(st)?.locked) exec(st, { t: "headerFooter", v: { t: "removeHeaderFooter", kind, at: c.at } }, "removeHeaderFooter");
    },
    removePageNumbers: () => {
      const c = hfAt2(st);
      if (c && !ctxOf(st)?.locked) exec(st, { t: "headerFooter", v: { t: "removePageNumbers", at: c.at } }, "removePageNumbers");
    },
    setPageNumberFormat: (f) => {
      const c = hfAt2(st);
      if (!c || ctxOf(st)?.locked) return;
      const patch = {};
      if (f.format !== void 0) patch["format"] = f.format;
      if (f.chapter !== void 0) patch["chapter"] = f.chapter ? { value: { f0: f.chapter.level, f1: f.chapter.separator } } : {};
      if (f.start !== void 0) patch["start"] = f.start === null ? {} : { value: f.start };
      hfOp(st, { t: "setPageNumberFormat", f: patch, at: c.at }, "setPageNumberFormat");
    },
    insertHeaderFooterTemplate: (gallery, id) => {
      const c = ctxOf(st);
      if (!c || c.locked) return;
      const kind = galleryKind(gallery);
      const lang3 = uiLang(st.ed.el);
      if (kind) {
        const hf = hfEditOf(st);
        if (!hf || hf.kind !== kind) {
          const page = caretPage(st);
          if (hf) exitHf(st, true);
          enterHf(st, kind, page, true);
          st.ed.el.dispatchEvent(new CustomEvent("uw-hfmode", { detail: { active: !!hfEditOf(st), kind } }));
        }
        if (!hfEditOf(st)) return;
        exec(st, { t: "headerFooter", v: { t: "insertTemplate", gallery, id, lang: lang3 } }, "insertHeaderFooterTemplate");
        st.ed.focusEditor();
        return;
      }
      const pg = caretPage(st);
      const n = st.api?.dl?.pages.length ?? 1;
      const num = hfPageOf(st, pg)?.number ?? pg + 1;
      exec(st, { t: "headerFooter", v: { t: "insertTemplate", gallery, id, lang: lang3, pageNumbers: { f0: n, f1: num } } }, "insertHeaderFooterTemplate");
    },
    // wave 7 (A2, decision 5): the gallery's thumbnails from the session's preview mini-document (ED-106 closed)
    paintHeaderFooterTemplate: (gallery, id, canvas, cssWidth) => completionHfThumb(st.ed, gallery, id, canvas, cssWidth, hfPageOf(st, caretPage(st))),
    goToHeaderFooter: (kind) => {
      const c = ctxOf(st);
      if (!c || c.locked) return;
      const hf = hfEditOf(st);
      if (hf) {
        const k = kind ?? (hf.kind === "header" ? "footer" : "header");
        if (k !== hf.kind) {
          exitHf(st, true);
          enterHf(st, k, hf.page, true);
          st.ed.el.dispatchEvent(new CustomEvent("uw-hfmode", { detail: { active: true, kind: k } }));
        }
      } else enterHf(st, kind ?? "header", caretPage(st));
      st.ed.focusEditor();
    },
    nextHeaderFooter: () => {
      stepHf(st, 1);
    },
    previousHeaderFooter: () => {
      stepHf(st, -1);
    },
    showDocumentText: (on) => {
      if (st.hideDocText === !on) return;
      st.hideDocText = !on;
      st.api?.repaint();
    },
    documentTextShown: () => !st.hideDocText,
    // ───────────── notas ─────────────
    insertFootnote: (o = {}) => insertNote(st, true, o.mark),
    insertEndnote: (o = {}) => insertNote(st, false, o.mark),
    openNote: (kind, id) => openNote(st, kind !== "endnote", id),
    goToNoteRef: (kind, id) => goToNoteRef(st, kind !== "endnote", id),
    nextNote: (kind = "footnote", dir = 1) => {
      const before = JSON.stringify(st.ed.el.selection);
      const o = run(st, { t: "note", v: { t: "next", footnote: kind !== "endnote", forward: dir > 0 } }, "nextNote");
      apply(st, o, "nextNote");
      return !!o && o.t === "done" && JSON.stringify(st.ed.el.selection) !== before;
    },
    showNotes: (kind) => {
      const before = JSON.stringify(ctxOf(st)?.ctx ?? null) + JSON.stringify(st.ed.el.selection);
      const o = run(st, { t: "note", v: { t: "show", ...kind ? { footnote: kind !== "endnote" } : {} } }, "showNotes");
      apply(st, o, "showNotes");
      return !!o && o.t === "done" && JSON.stringify(ctxOf(st)?.ctx ?? null) + JSON.stringify(st.ed.el.selection) !== before;
    },
    setNoteOptions: (kind, o, scope = "document") => {
      exec(st, { t: "note", v: { t: "setOptions", footnote: kind !== "endnote", patch: { ...o }, scope } }, "setNoteOptions");
    },
    getNoteOptions: (kind = "footnote") => {
      const a = query(st, { t: "noteOptions", footnote: kind !== "endnote" });
      if (!a) return null;
      return { position: a.position, numberFormat: a.numberFormat, startAt: a.startAt, restart: a.restart, ...a.columns !== void 0 ? { columns: a.columns } : {} };
    },
    convertNotes: (mode, only) => {
      const o = run(st, { t: "note", v: { t: "convert", mode, ...only ? { only: { f0: only.kind !== "endnote", f1: only.id } } : {} } }, "convertNotes");
      apply(st, o, "convertNotes");
      return qv(st, { t: "lastConvertedNotes" }) ?? 0;
    },
    noteCount: (kind) => qv(st, { t: "noteCount", footnote: kind !== "endnote" }) ?? 0,
    canInsertNote: () => !!qv(st, { t: "canInsertNote" }),
    editingNote: () => {
      const c = ctxOf(st)?.ctx;
      return c && c.kind === "note" ? { kind: c.footnote ? "footnote" : "endnote", id: c.id } : null;
    },
    // ───────────── a caixa de texto (o texto; o objeto é da frente O) ─────────────
    exitTextbox: () => {
      exitTextbox(st);
    },
    editingTextbox: () => ctxOf(st)?.ctx.kind === "textbox"
  };
  return h;
}
function stepHf(st, dir) {
  const c = ctxOf(st);
  if (!c || c.locked) return;
  const n = st.api?.dl?.pages.length ?? 0;
  const kind = hfEditOf(st)?.kind ?? "header";
  const order = (t) => t === "first" ? 0 : t === "even" ? 1 : 2;
  const stops = /* @__PURE__ */ new Map();
  for (let pg = 0; pg < n; pg++) {
    const hp2 = hfPageOf(st, pg);
    if (!hp2) continue;
    const sec = hp2.section, type = hp2.type;
    if (!stops.has(`${sec}:${type}`)) stops.set(`${sec}:${type}`, { sec, type, page: pg });
  }
  const list2 = [...stops.values()].sort((a, b) => a.sec - b.sec || order(a.type) - order(b.type));
  const page = caretPage(st);
  const hp = hfPageOf(st, page);
  if (!hp) return;
  const hf = hfEditOf(st);
  const curType = hf ? hf.kind === "header" ? hp.header.slot : hp.footer.slot : hp.type;
  const curSec = Math.min(hp.section, hp.sections - 1);
  const at = list2.findIndex((s) => s.sec === curSec && s.type === curType);
  const next = list2[at < 0 ? dir > 0 ? 0 : list2.length - 1 : at + dir];
  if (!next) return;
  if (hf) exitHf(st, true);
  enterHf(st, kind, next.page, true);
  st.ed.el.dispatchEvent(new CustomEvent("uw-hfmode", { detail: { active: !!hfEditOf(st), kind } }));
  const cv = st.ed.el.canvases[next.page];
  const el = st.ed.el;
  if (cv) {
    const top = cv.offsetTop, bottom = top + cv.offsetHeight;
    if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - 24);
  }
  st.ed.focusEditor();
}

// src/pdf-revisions.ts
function sessionRevisionView(session2) {
  const query2 = (t) => {
    try {
      const a = session2.query({ t });
      if ("v" in a) return a["v"];
      const { t: _t, ...rest } = a;
      return rest;
    } catch {
      return void 0;
    }
  };
  const mode = { all: "all", simple: "simple", none: "final", original: "original" }[query2("markupMode")] ?? "all";
  const m = query2("markupOptions");
  const order = query2("revisionAuthors");
  return {
    mode,
    insDel: m?.insDel !== false,
    formatting: m?.formatting !== false,
    authors: Array.isArray(m?.authors) ? [...m.authors] : null,
    order: Array.isArray(order) ? [...order] : []
  };
}

// src/rust-engine.ts
var WASM_FILE2 = "uo-write-editor.wasm";
var LANGS2 = ["pt-BR", "en", "es"];
var PX_PER_TWIP6 = 96 / 1440;
var HF_DIM_ALPHA = 0.5;
var SEL_FILL3 = "rgba(58,114,196,0.35)";
var BAND_MARGIN_PX = 8;
var VARIANTS3 = ["regular", "bold", "italic", "boldItalic"];
var live3 = { sessions: 0, shellEngines: 0, editors: 0 };
var lastModule = null;
var parkedGone = new FinalizationRegistry((h) => {
  live3.sessions -= h.sessions;
  live3.shellEngines -= h.shellEngines;
});
var sessionBindings = /* @__PURE__ */ new WeakMap();
var POLICY_FLAGS = [
  "font",
  "fontSize",
  "alignment",
  "spacing",
  "borders",
  "shading",
  "tabs",
  "styleEditing",
  "formatPainter",
  "pageSetup",
  "pageBackground",
  "headersFooters",
  "columns",
  "pageBreaks",
  "sectionBreaks",
  "tables",
  "images",
  "imageFormatting",
  "shapes"
];
var POLICY_CHARS = /* @__PURE__ */ new Set([
  "bold",
  "italic",
  "underline",
  "underlineStyles",
  "strike",
  "doubleStrike",
  "superscript",
  "subscript",
  "color",
  "highlight",
  "link",
  "caps",
  "hidden",
  "charSpacing",
  "textEffects"
]);
function wirePolicy(p) {
  if (!p || typeof p !== "object") return void 0;
  const q = p;
  const strs = (v) => Array.isArray(v) ? v.filter((x2) => typeof x2 === "string") : void 0;
  const out = { denied: POLICY_FLAGS.filter((f) => q[f] === false) };
  const ps = strs(q["paragraphStyles"]), cs = strs(q["characterStyles"]);
  if (ps) out["paragraphStyles"] = ps;
  if (cs) out["characterStyles"] = cs;
  const l = q["lists"];
  if (l && typeof l === "object") {
    const kinds = (strs(l.kinds) ?? []).filter((k) => k === "bullet" || k === "decimal");
    out["lists"] = { f0: kinds, ...typeof l.levels === "number" ? { f1: l.levels } : {} };
  }
  const ch2 = strs(q["character"]);
  if (ch2) out["character"] = ch2.filter((c) => POLICY_CHARS.has(c));
  const ind = q["indentation"];
  if (ind !== void 0) out["indentation"] = ind === true ? "all" : ind === "steps" ? "steps" : "none";
  return out;
}
var range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, k) => a + k);
var samePos = (a, b) => a.para === b.para && a.offset === b.offset;
var cmpPos3 = (a, b) => a.para - b.para || a.offset - b.offset;
var RustEditor = class {
  el;
  mod;
  ss;
  rs;
  source;
  session = null;
  shell = null;
  dl = null;
  /** o relógio dos campos de data: fixo por época (aberto, ou o último refresh(); D-LA7-24) */
  clock = /* @__PURE__ */ new Date();
  /** os bytes abertos (PDF sem edições, como o TS) */
  loaded = null;
  /** wave 7c (S): what this editor counts in `live` (the held value of `parkedGone` while detached) */
  held = { sessions: 0, shellEngines: 0 };
  /** wave 7c (S): the font loop was cut by a detach before it finished (re-attaching runs it again) */
  loopCut = false;
  epoch = 0;
  fontLoop = Promise.resolve();
  /**
   * the page cache (`engineBase`); wave 6 (L, D-L4): `hf` the header/footer item count it was painted with, `dirty` set when
   * a relayout changed the page (the canvas is painted again before use: the band since `prev`, or whole)
   */
  base = /* @__PURE__ */ new Map();
  hfItems = [];
  /** wave 6 (L, D-L4): the scratch canvas a changed band is painted in */
  bandCanvas = null;
  caretCache = null;
  stateCache = null;
  gen = 0;
  /** a geração do TEXTO do documento (stats(): palavras e caracteres em cache) */
  textGen = 0;
  textStats = null;
  canUndoV = false;
  canRedoV = false;
  ulButton = "single";
  warned = /* @__PURE__ */ new Set();
  pushedFonts = /* @__PURE__ */ new WeakSet();
  composing = false;
  /** WordCraft study (page, F-1): the caret canvas and its offsets when the proxy was last placed */
  proxyCanvasAt = null;
  drag = null;
  /** o elemento está conectado (desconectado: estacionado, fora de `live.editors`) */
  attached = true;
  /** o próximo evento paste é o de Ctrl+Shift+V (o `plainPasteNext` do TS) */
  plainNext = false;
  marks = [];
  markOn = false;
  constructor(el, mod2, ss, source) {
    this.el = el;
    this.mod = mod2;
    this.ss = ss;
    this.source = source;
    this.rs = this.newRustSession();
    live3.editors++;
    this.listen();
  }
  /** O lado do viewer (laço de fontes, ambiente da página, pintura); um descartado não volta, então cada vida tem o seu. */
  newRustSession() {
    return new RustSession({
      fontsBase: () => this.el.getAttribute("fonts"),
      resolver: FontResolver.shared(),
      repaint: () => {
        this.base.clear();
        this.paint();
      },
      source: this.source,
      // wave 7 (F2): the TS editor's decodeImage falls back to the engine's decodeRaster (the viewer does not)
      rasterFallback: true
    });
  }
  /** Um método público ainda sem rota: no-op, avisado uma vez. */
  warnDisabled(name) {
    this.warnOnce(`disabled:${name}`, `[universal-write] engine="rust": ${name}() is not routed in this wave (disabled)`);
  }
  // ───────────────────────── documento ─────────────────────────
  /** O documento que o `RustSession` diagrama: a sessão (o layout pelo motor incremental). */
  adapter(session2, shell) {
    return {
      layout: (env) => {
        this.pushElementFonts(env);
        const prev = this.dl && !this.dl.freed && this.shell === shell ? this.dl : null;
        return this.adoptAfter(shell.relayout(session2, env.inner, { hyphenationLanguages: LANGS2, now: this.clock, prev: prev?.inner ?? null }), prev);
      },
      hyphenationPatterns: (env, langs) => session2.hyphenationPatterns(env.inner, langs),
      // the element answers getLinks/getCustomInlines/goToBookmark through its own routes (the format and find fronts): the
      // viewer side's queries are not asked of an editor's document
      links: () => [],
      customInlines: () => [],
      bookmarkBlock: () => null,
      free: () => {
        session2.free();
        live3.sessions--;
        this.held.sessions--;
        shell.free();
        live3.shellEngines--;
        this.held.shellEngines--;
        if (this.session === session2) {
          this.session = null;
          this.shell = null;
        }
      }
    };
  }
  /** Sem base de fontes (`fonts`), as fontes que o elemento instalou (initialize({ fonts })) vão ao ambiente. */
  pushElementFonts(env) {
    if (this.pushedFonts.has(env) || this.el.getAttribute("fonts") !== null) return;
    this.pushedFonts.add(env);
    for (const [family, faces] of Object.entries(this.el.fontBytes)) {
      for (const v of VARIANTS3) {
        const b = faces[v];
        if (b) try {
          env.pushAsset(family, v, b);
        } catch {
        }
      }
    }
  }
  /** A new document (load, `newDocument`, an adopted `.odt` session): the hooks of the fronts reset their state. */
  adopt(session2, bytes, prot) {
    const shell = this.ss.newShellEngine();
    live3.sessions++;
    this.held.sessions++;
    live3.shellEngines++;
    this.held.shellEngines++;
    this.epoch++;
    if (this.dl) {
      this.rs.release(this.dl);
      this.dl = null;
    }
    this.rs.adoptDocument(this.mod, this.adapter(session2, shell));
    this.session = session2;
    this.shell = shell;
    this.dl = null;
    this.base.clear();
    this.hfItems = [];
    this.caretCache = null;
    this.loaded = bytes;
    this.gen++;
    this.textGen++;
    session2.setUiLang(uiLang(this.el));
    const el = this.el;
    this.canUndoV = false;
    this.canRedoV = false;
    el.protectedMode = prot;
    el.selection = { anchor: { para: 0, offset: 0 }, focus: { para: 0, offset: 0 } };
    if (el.dirty) {
      el.dirty = false;
      el.dispatchEvent(new CustomEvent("uw-dirty-change", { detail: { dirty: false } }));
    }
    if (this.rs.env && !this.rs.env.freed) {
      try {
        const dl = this.rs.layoutSync();
        if (dl) this.install(dl, null);
      } catch {
      }
    }
    this.runFontLoop();
    el.dispatchEvent(new CustomEvent("uw-protected", { detail: { active: prot, hasFields: this.hasFields() } }));
    this.syncFormattingPolicy();
    this.syncLinkSchemes();
    for (const f of this.hooks.adopt) f();
  }
  /**
   * W4 (record uo-bindings.md "Write Rust-only (as built)"): the element's formatting policy in the session
   * (`SettingsCmd::SetPolicy`): the session's paste converts what is pasted to it, Increase Indent stops at its list levels,
   * the lists take the library's format, and its own guards refuse what it does not allow (session/policy.rs, D2b-F8: the
   * port of 0.9's paste conversion, compared with the frozen TS in `parity_d2b_f8_session`). Pushed at every new document
   * and when the policy changes (the element's `policyChanged`); the element dispatches `uw-formatting-policy-change`, so
   * the session's own event of the change is not re-dispatched.
   */
  syncFormattingPolicy() {
    const s = this.session;
    if (!s) return;
    const wire = wirePolicy(this.el.formattingPolicy ?? null);
    const key = JSON.stringify(wire ?? null);
    if (this.policyPushed?.s === s && this.policyPushed.key === key) return;
    this.policyPushed = { s, key };
    try {
      s.command({ t: "settings", v: { t: "setPolicy", ...wire ? { policy: wire } : {} } });
    } catch (err2) {
      this.warnOnce("policy", "[universal-write] the formatting policy could not be applied to the engine", err2);
    }
    this.gen++;
  }
  policyPushed = null;
  /**
   * 0.9.4 (record core/docs/rust-only-plan.md "0.9.4 brought into 0.10"): the element's `link-schemes` in the session
   * (`SettingsCmd::SetLinkSchemes`): what is pasted keeps a link only when its address passes them (uo-docx
   * `session::link_address`, the port of `normalizeLinkAddress`); the Link dialog and the API check in the element. Pushed at
   * every new document and when the attribute or the property changes.
   */
  syncLinkSchemes() {
    const s = this.session;
    if (!s) return;
    const list2 = this.el.linkSchemes ?? null;
    const key = JSON.stringify(list2);
    if (this.schemesPushed?.s === s && this.schemesPushed.key === key) return;
    this.schemesPushed = { s, key };
    try {
      s.command({ t: "settings", v: { t: "setLinkSchemes", ...list2 ? { schemes: [...list2] } : {} } });
    } catch (err2) {
      this.warnOnce("link-schemes", "[universal-write] the link schemes could not be applied to the engine", err2);
    }
  }
  schemesPushed = null;
  /** O laço de fontes do viewer (passadas até as fontes pedidas chegarem). */
  runFontLoop() {
    const epoch = this.epoch;
    const stale = () => epoch !== this.epoch || !this.attached;
    this.loopCut = false;
    const run2 = this.fontLoop.then(async () => {
      await this.rs.relayout(stale, { view: "print", webWidthTw: 0 }, (dl) => this.install(dl, this.shell?.report() ?? null));
      if (epoch === this.epoch && !this.attached) this.loopCut = true;
    });
    this.fontLoop = run2.catch((e) => {
      console.error('[universal-write] engine="rust": layout failed', e);
    });
  }
  /** Espera o laço de fontes e o layout ficarem quietos (o harness usa). */
  async idle() {
    let seen = null;
    while (seen !== this.fontLoop) {
      seen = this.fontLoop;
      await seen;
    }
  }
  loadDocx(bytes, opts = {}) {
    const prot = opts.protected ?? true;
    this.docLoads++;
    if (isCompoundFile(bytes)) {
      this.loadDoc(bytes, prot);
      return;
    }
    const session2 = this.ss.open(bytes, { protected: prot, author: this.el.author, clock: this.clock = /* @__PURE__ */ new Date(), seed: 1 });
    this.adopt(session2, bytes, prot);
  }
  /** wave B (W1): loads since this editor started (a .doc converting is dropped when another load comes first) */
  docLoads = 0;
  /**
   * wave B (W1): a `.doc` (Word 97-2003) is converted to `.docx` by the `uo-doc.wasm` module (the Rust D4), loaded only when a
   * `.doc` is opened (the configured `configureEngine({ doc })`, or `chunks/uo-doc.wasm` next to this module), then opened as the
   * `.docx`. The conversion is ASYNCHRONOUS (the module compiles on the first `.doc` of the page): `loadDocx` returns at once and
   * the document is adopted when the conversion ends, unless another load or `newDocument()` came first; `idle()` waits for it.
   * A refused file (`DocError`: not a `.doc`, password-protected, a limit) is reported on the console and the current document
   * stays (the TS threw from `loadDocx`).
   */
  loadDoc(bytes, prot) {
    const seq = this.docLoads;
    const src = this.source()?.doc;
    const run2 = docxOf(bytes, src).then((docx) => {
      if (seq === this.docLoads) this.loadDocx(docx, { protected: prot });
    }).catch((e) => {
      console.error('[universal-write] engine="rust": the .doc could not be opened', e);
    });
    this.fontLoop = this.fontLoop.then(() => run2);
  }
  load(bytes, format = "auto", opts = {}) {
    if (format === "odt") {
      this.loadOdt();
      return;
    }
    this.loadDocx(bytes, { protected: opts.protected ?? false });
  }
  loadOdt() {
    this.warnOnce("odt", 'engine="rust": .odt is not routed in this wave');
  }
  newDocument() {
    this.docLoads++;
    const session2 = this.ss.newBlank({ protected: false, author: this.el.author, lang: this.el.spellDefaultLang() ?? "pt-BR", clock: this.clock = /* @__PURE__ */ new Date(), seed: 1 });
    this.adopt(session2, null, false);
  }
  /**
   * Desconectado (wave 7c, S): nothing of the document is freed, as the TS `disconnectedCallback` (universal-write.ts
   * 1765–1793 frees no model, layout, history, selection, painter, search or crop state): the session, the shell engine,
   * the layout and every front's state stay, and every API works while detached (queries, edits, undo, save). Only the
   * font loop stops (`stale`) and the spell checker lets its reference go (`hooks.park`, as the TS). An element removed
   * for good frees its document when it is collected (`parkedGone` and the session binding's registries).
   */
  park() {
    if (this.attached) {
      this.attached = false;
      live3.editors--;
    }
    for (const f of this.hooks.park) f();
    parkedGone.register(this, this.held, this);
  }
  /** Reconectado (wave 7c, S): the same document and element state (no `adopt`: the fronts' state is kept, as the TS). */
  unpark() {
    parkedGone.unregister(this);
    if (!this.attached) {
      this.attached = true;
      live3.editors++;
    }
    if (this.session && (this.loopCut || !this.dl)) this.runFontLoop();
  }
  // ───────────────────────── layout e pintura ─────────────────────────
  /** O layout depois de uma edição: síncrono, pelo motor incremental; as páginas refeitas perdem a pintura em cache. */
  relayoutNow() {
    const { session: session2, shell } = this;
    const env = this.rs.env;
    if (!session2 || !shell || !env || env.freed) {
      this.runFontLoop();
      return;
    }
    const t0 = performance.now();
    const prev = this.dl && !this.dl.freed ? this.dl : null;
    let inner;
    try {
      inner = shell.relayout(session2, env.inner, { hyphenationLanguages: LANGS2, now: this.clock, prev: prev?.inner ?? null });
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) {
        this.mod.kill();
        throw e;
      }
      this.runFontLoop();
      return;
    }
    const t1 = performance.now();
    const dl = this.adoptAfter(inner, prev);
    const report = shell.report();
    const t2 = performance.now();
    this.install(dl, report);
    if (this.markOn) {
      const m = this.marks[this.marks.length - 1];
      if (m) {
        m.relayout = t1 - t0;
        m.adopt = t2 - t1;
        m.paint = performance.now() - t2;
        m.path = report?.path ?? "full";
        m.reason = report?.reason ?? null;
      }
    }
    const miss = env.takeMissing();
    if (miss.length) {
      this.rs.carryMissing(miss);
      this.runFontLoop();
    }
  }
  /** wave 6 (L): a relayout's layout adopted after `prev`: the font keys and decoded images of the shared faces and images */
  adoptAfter(inner, prev) {
    const dl = this.mod.adopt(inner, prev);
    if (prev) this.rs.inherit(dl, prev);
    return dl;
  }
  install(dl, report) {
    const old = this.dl;
    this.dl = dl;
    this.hfItems = [];
    this.caretCache = null;
    if (!report || report.path === "full" || !old || old.pages.length !== dl.pages.length) this.base.clear();
    else for (const i2 of report.changed ?? range(report.relaid[0], report.relaid[1])) {
      const hit = this.base.get(i2);
      if (hit) hit.dirty = { prev: old.bandSnap(i2, hit.hf) };
    }
    if (old) this.rs.release(old);
    const kept = this.rebuildCanvases(true);
    objectsAfterCanvases(this);
    let repaint = null;
    if (kept) {
      const el = this.el;
      repaint = /* @__PURE__ */ new Set();
      for (const i2 of [...el.allocatedPages]) {
        if (this.inVisibleWindow(i2)) repaint.add(i2);
        else {
          const c = el.canvases[i2];
          if (c) {
            c.width = 1;
            c.height = 1;
          }
          el.allocatedPages.delete(i2);
        }
      }
    }
    this.el.ensureVisiblePainted();
    if (repaint && repaint.size) this.paint(repaint);
    this.positionProxy();
  }
  /**
   * Whether `ensureVisiblePainted` allocates page `i` (universal-write.ts `ensureVisiblePainted`, the same window: one
   * screen before, two after; hidden canvases out) — wave 6 (L, D-L3).
   */
  inVisibleWindow(i2) {
    const el = this.el;
    const c = el.canvases[i2];
    if (!c || c.style.display === "none") return false;
    const viewH = el.clientHeight || 900;
    const top = c.offsetTop;
    const bottom = top + c.offsetHeight;
    return bottom >= el.scrollTop - viewH && top <= el.scrollTop + viewH * 2;
  }
  /** `keep` (wave 6, L): with the same sizes the buffers stay (answers true: the caller paints the allocated pages) */
  rebuildCanvases(keep = false) {
    const el = this.el;
    const dl = this.dl;
    if (!dl) return false;
    const scale = PX_PER_TWIP6 * el.zoom;
    const css = (i2) => {
      const p = dl.pages[i2];
      const hTw = this.hooks.pageHeight?.(i2) ?? p.heightTw;
      return { w: `${Math.round(p.widthTw * scale)}px`, h: `${Math.round(hTw * scale)}px` };
    };
    const n = dl.pages.length;
    const same = el.canvases.length === n && el.canvases.every((c, i2) => {
      const s = css(i2);
      return c.style.width === s.w && c.style.height === s.h;
    });
    if (same) {
      if (keep) return true;
      for (const i2 of el.allocatedPages) {
        const c = el.canvases[i2];
        if (c) {
          c.width = 1;
          c.height = 1;
        }
      }
      el.allocatedPages.clear();
      return false;
    }
    el.container.replaceChildren();
    el.canvases = [];
    el.allocatedPages.clear();
    this.base.clear();
    for (let i2 = 0; i2 < n; i2++) {
      const s = css(i2);
      const c = document.createElement("canvas");
      c.className = "page";
      c.width = 1;
      c.height = 1;
      c.style.width = s.w;
      c.style.height = s.h;
      el.container.append(c);
      el.canvases.push(c);
    }
    return false;
  }
  hfOf(i2) {
    let h = this.hfItems[i2];
    if (h === void 0 && this.dl) {
      h = this.dl.inner.pageInfo(i2).hfItems ?? 0;
      this.hfItems[i2] = h;
    }
    return h ?? 0;
  }
  /** A página `i` (fundo + itens, o cabeçalho/rodapé esmaecido) num canvas em cache, como o `engineBase` do TS. */
  baseOf(i2, w, h, scale) {
    const el = this.el;
    const dl = this.dl;
    const hooked4 = this.hooks.baseKey.map((f) => f()).join("");
    const key = `${w}x${h}|${scale.toFixed(6)}|${el.printRender ? 1 : 0}|${el.pageDark ? 1 : 0}` + hooked4;
    const hit = this.base.get(i2);
    if (hit && hit.key === key && !hit.dirty && !hit.incomplete) return hit.canvas;
    if (hit && hit.key === key && hit.dirty && !hit.incomplete) {
      const prev = hit.dirty.prev;
      hit.dirty = void 0;
      const hf2 = Math.min(this.hfOf(i2), dl.pages[i2].items.length);
      const band = prev && hooked4 === "" ? dl.bandSince(i2, prev, hf2, BAND_MARGIN_PX / scale) : null;
      if (band === "same") return hit.canvas;
      if (band) {
        const y0 = Math.max(0, Math.floor(band.y0 * scale) - BAND_MARGIN_PX), y1 = Math.min(h, Math.ceil(band.y1 * scale) + BAND_MARGIN_PX);
        if (y1 > y0) {
          const s0 = Math.max(0, y0 - BAND_MARGIN_PX), s1 = Math.min(h, y1 + BAND_MARGIN_PX);
          const sc = this.bandCanvas ??= document.createElement("canvas");
          sc.width = w;
          sc.height = s1 - s0;
          const sctx = sc.getContext("2d");
          sctx.imageSmoothingEnabled = true;
          sctx.imageSmoothingQuality = "high";
          sctx.setTransform(scale, 0, 0, scale, 0, -s0);
          const p02 = this.rs.pendingImages;
          this.paintBase(sctx, i2, dl, scale);
          if (this.rs.pendingImages !== p02) hit.incomplete = true;
          const ctx2 = hit.canvas.getContext("2d");
          ctx2.setTransform(1, 0, 0, 1, 0, 0);
          ctx2.clearRect(0, y0, w, y1 - y0);
          ctx2.drawImage(sc, 0, y0 - s0, w, y1 - y0, 0, y0, w, y1 - y0);
        }
        return hit.canvas;
      }
    }
    const off = hit?.canvas ?? document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const p0 = this.rs.pendingImages;
    const hf = this.paintBase(ctx, i2, dl, scale);
    this.base.set(i2, { key, canvas: off, hf, ...this.rs.pendingImages !== p0 ? { incomplete: true } : {} });
    return off;
  }
  /** the page base painted in `ctx` (already in twips): background, the `under` hooks, the items; answers the hf count */
  paintBase(ctx, i2, dl, scale) {
    const el = this.el;
    const env = this.rs.paintEnv(dl);
    const page = dl.pages[i2];
    if (el.printRender) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, page.widthTw, page.heightTw);
    } else dl.paintBackground(ctx, i2, env, { devicePxTw: 1 / (PX_PER_TWIP6 * el.zoom), screen: true, paper: el.pageDark ? "#1e1e1e" : "#ffffff" });
    if (!el.printRender) for (const f of this.hooks.under) f(ctx, i2, scale);
    const n = page.items.length;
    const hf = Math.min(this.hfOf(i2), n);
    const dim = el.printRender ? 1 : HF_DIM_ALPHA;
    const layers = this.hooks.layers?.(i2, hf, n, dim);
    if (layers) {
      for (const [from, to, alpha] of layers) if (to > from) dl.paintItems(ctx, i2, env, { from, to, alpha });
    } else {
      if (hf > 0) dl.paintItems(ctx, i2, env, { from: 0, to: hf, alpha: dim });
      if (n > hf) dl.paintItems(ctx, i2, env, { from: hf, to: n, alpha: 1 });
    }
    return hf;
  }
  /** O cursor da seleção no layout de agora (cache por layout e seleção). */
  caret() {
    const { dl, session: session2 } = this;
    if (!dl || !session2) return null;
    const sel = JSON.stringify(this.el.selection);
    if (this.caretCache && this.caretCache.dl === dl && this.caretCache.sel === sel) return this.caretCache.caret;
    const caret = session2.caretRect(dl.inner);
    this.caretCache = { dl, sel, caret };
    return caret;
  }
  paint(filter) {
    const el = this.el;
    const dl = this.dl;
    if (!dl || !this.session || el.canvases.length === 0) return;
    if (dl.inner.stale) return;
    const active2 = filter ?? el.allocatedPages;
    const dpr = window.devicePixelRatio || 1;
    const { anchor, focus } = el.selection;
    const hasSel = !samePos(anchor, focus);
    const hideSel = this.hooks.hideSelection.some((f) => f());
    const caret = !hasSel && !hideSel && el.caretVisible && !el.printRender && el.view !== "read" ? this.caret() : null;
    for (const i2 of active2) {
      const c = el.canvases[i2];
      if (!c || !dl.pages[i2]) continue;
      const tiles = this.hooks.tiles?.(i2, c) ?? null;
      if (tiles) {
        for (const t of tiles) this.paintOn(i2, t.ctx, t.w, t.h, t.oy, t.scale, this.stripBaseOf(i2, t, dl), hasSel, hideSel, caret, dpr);
        continue;
      }
      if (c.width <= 1) continue;
      const bs = c.width / (parseFloat(c.style.width) || c.width);
      const scale = PX_PER_TWIP6 * el.zoom * bs;
      this.paintOn(i2, c.getContext("2d"), c.width, c.height, 0, scale, this.baseOf(i2, c.width, c.height, scale), hasSel, hideSel, caret, dpr);
    }
  }
  /** wave 7 (A1): the base of each strip of a tall continuous sheet (the page's base cache, per strip: by layout and key) */
  stripBases = /* @__PURE__ */ new WeakMap();
  /** wave 7 (A1): strip `t`'s base (background, `under` hooks, items) for page `i`, painted again when the layout or the key changes */
  stripBaseOf(i2, t, dl) {
    const el = this.el;
    const key = `${t.w}x${t.h}|${t.oy}|${t.scale.toFixed(6)}|${el.printRender ? 1 : 0}|${el.pageDark ? 1 : 0}` + this.hooks.baseKey.map((f) => f()).join("");
    const hit = this.stripBases.get(t.ref);
    if (hit && hit.dl === dl && hit.key === key && !hit.incomplete) return hit.canvas;
    const off = t.base, ctx = t.baseCtx;
    if (off.width !== t.w || off.height !== t.h) {
      off.width = t.w;
      off.height = t.h;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, t.oy, t.w, t.h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.setTransform(t.scale, 0, 0, t.scale, 0, 0);
    const p0 = this.rs.pendingImages;
    this.paintBase(ctx, i2, dl, t.scale);
    this.stripBases.set(t.ref, { dl, key, canvas: off, ...this.rs.pendingImages !== p0 ? { incomplete: true } : {} });
    return off;
  }
  /**
   * Page `i` painted on `ctx` (`w` × `h` device px, the page's rows from `oy`): the base (the cached `base` canvas, or painted
   * directly), the hooks, the selection, the caret. Wave 7 (A1): split from `paint` for the strips of the continuous views.
   */
  paintOn(i2, ctx, w, h, oy, scale, base, hasSel, hideSel, caret, dpr) {
    const el = this.el;
    const dl = this.dl;
    {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, oy, w, h);
      if (base) ctx.drawImage(base, 0, oy);
      else {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        this.paintBase(ctx, i2, dl, scale);
        ctx.restore();
      }
      if (this.hooks.content.length) {
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        for (const f of this.hooks.content) f(ctx, i2, scale);
        ctx.restore();
      }
      if (!el.printRender && this.hooks.paint.length) {
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        for (const f of this.hooks.paint) f(ctx, i2, scale);
        ctx.restore();
      }
      if (hasSel && !hideSel && !el.printRender) {
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.fillStyle = SEL_FILL3;
        for (const r of this.session.selectionRects(dl.inner, i2)) {
          if (r.xf) {
            ctx.save();
            ctx.transform(r.xf[0], r.xf[1], r.xf[2], r.xf[3], r.xf[4], r.xf[5]);
          }
          ctx.fillRect(r.x, r.y, Math.max(0, r.w), r.h);
          if (r.xf) ctx.restore();
        }
        ctx.restore();
      }
      if (!el.printRender && this.hooks.overlay.length) {
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        for (const f of this.hooks.overlay) f(ctx, i2, scale);
        ctx.restore();
      }
      if (caret && caret.page === i2) {
        ctx.fillStyle = el.pageDark ? "#e8eaed" : "#000";
        const xf = caret.xf;
        if (xf) {
          const ap = (x2, y) => [xf[0] * x2 + xf[2] * y + xf[4], xf[1] * x2 + xf[3] * y + xf[5]];
          const [ax, ay] = ap(caret.x, caret.y), [bx, by] = ap(caret.x, caret.y + caret.h);
          ctx.save();
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = Math.max(1, dpr);
          ctx.beginPath();
          ctx.moveTo(ax * scale, ay * scale);
          ctx.lineTo(bx * scale, by * scale);
          ctx.stroke();
          ctx.restore();
        } else ctx.fillRect(caret.x * scale, caret.y * scale, Math.max(1, dpr), caret.h * scale);
      }
    }
  }
  /** A textarea junto ao cursor (o navegador rola o elemento focado; o IME aparece no lugar). */
  positionProxy() {
    const el = this.el;
    const c = this.caret();
    const canvas = c ? el.canvases[c.page] : void 0;
    if (!c || !canvas) {
      el.input.style.top = "0px";
      el.input.style.left = "0px";
      this.proxyCanvasAt = null;
      return;
    }
    const scale = PX_PER_TWIP6 * el.zoom;
    this.proxyCanvasAt = [canvas, canvas.offsetLeft, canvas.offsetTop];
    el.input.style.left = `${Math.round(canvas.offsetLeft + c.x * scale)}px`;
    el.input.style.top = `${Math.round(canvas.offsetTop + c.y * scale)}px`;
    el.input.style.height = `${Math.max(8, Math.round(c.h * scale))}px`;
  }
  scrollCaretIntoView() {
    const el = this.el;
    const c = this.caret();
    const canvas = c ? el.canvases[c.page] : void 0;
    if (!c || !canvas) return;
    const scale = PX_PER_TWIP6 * el.zoom;
    const top = canvas.offsetTop + c.y * scale;
    const bottom = top + c.h * scale;
    const viewH = el.clientHeight || 900;
    const MARGIN = 8;
    if (top >= el.scrollTop + MARGIN && bottom <= el.scrollTop + viewH - MARGIN) return;
    el.animateScrollTo(Math.max(0, top < el.scrollTop + MARGIN ? top - MARGIN - 32 : bottom - viewH + MARGIN + 32));
  }
  refresh() {
    this.el.cancelQueuedRefresh();
    if (!this.session) return;
    this.clock = /* @__PURE__ */ new Date();
    this.relayoutNow();
    this.el.onSelectionChange?.();
    this.el.chromeSync?.();
  }
  refreshView() {
    this.rebuildCanvases();
    this.base.clear();
    for (const i2 of this.el.allocatedPages) {
      const c = this.el.canvases[i2];
      if (c) {
        c.width = 1;
        c.height = 1;
      }
    }
    this.el.allocatedPages.clear();
    objectsAfterCanvases(this);
    this.el.ensureVisiblePainted();
    this.positionProxy();
    this.el.onSelectionChange?.();
    this.el.chromeSync?.();
  }
  refreshSelection() {
    if (this.hooks.selection.some((f) => f())) {
      this.el.onSelectionChange?.();
      this.el.chromeSync?.();
      return;
    }
    this.paint();
    this.positionProxy();
    this.el.onSelectionChange?.();
    this.el.chromeSync?.();
  }
  repaint() {
    this.base.clear();
    this.paint();
  }
  layoutPageCount() {
    return this.dl?.pages.length ?? 0;
  }
  /** A página visível (centro da vista), 1-based: o `currentPage` do TS sobre as páginas do layout da sessão. */
  currentPage() {
    const el = this.el;
    const center = el.scrollTop + (el.clientHeight || 900) / 2;
    let best = 0;
    let bestDist = Infinity;
    el.canvases.forEach((c, i2) => {
      const d = Math.abs(c.offsetTop + c.offsetHeight / 2 - center);
      if (d < bestDist) {
        bestDist = d;
        best = i2;
      }
    });
    return Math.max(1, Math.min(best + 1, this.layoutPageCount()));
  }
  /**
   * O zoom de "Largura da página" (o `pageWidthZoom` do TS): a largura da página do cursor (a da seção do foco no
   * modo de impressão, o único desta onda) em vez de `sect().pageWidthTwips`.
   */
  pageWidthZoom() {
    const el = this.el;
    const dl = this.dl;
    if (!dl || dl.pages.length === 0) return el.zoom;
    const page = dl.pages[this.caret()?.page ?? 0] ?? dl.pages[0];
    const cs = getComputedStyle(el.container);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const avail = el.pagesViewportWidth() - pad - 2;
    return Math.min(5, Math.max(0.1, Math.floor(avail / (page.widthTw * PX_PER_TWIP6) * 100) / 100));
  }
  /**
   * A barra de status (o `stats` do TS): palavras e caracteres pelo texto dos parágrafos do corpo da sessão
   * (`paraText`; ED-20: a marca de referência de nota e o texto de um inline de plugin contam como o texto do run),
   * em cache até a próxima mudança do documento.
   */
  stats() {
    if (!this.textStats || this.textStats.gen !== this.textGen) {
      let words = 0, chars = 0;
      const s = this.session;
      const n = s?.storyInfo().paras ?? 0;
      for (let i2 = 0; i2 < n; i2++) {
        const t = s.paraText(i2) ?? "";
        chars += t.length;
        words += (t.match(/\S+/g) ?? []).length;
      }
      this.textStats = { gen: this.textGen, words, chars };
    }
    return {
      pages: this.layoutPageCount(),
      page: this.currentPage(),
      words: this.textStats.words,
      chars: this.textStats.chars,
      paragraph: this.el.selection.focus.para + 1
    };
  }
  paintPageThumbnail(page, canvas, cssWidth) {
    const dl = this.dl;
    const p = dl?.pages[page];
    if (!dl || !p) return false;
    const dpr = window.devicePixelRatio || 1;
    const scale = cssWidth / p.widthTw;
    canvas.width = Math.max(1, Math.round(p.widthTw * scale * dpr));
    canvas.height = Math.max(1, Math.round(p.heightTw * scale * dpr));
    canvas.style.width = `${Math.round(p.widthTw * scale)}px`;
    canvas.style.height = `${Math.round(p.heightTw * scale)}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    const env = this.rs.paintEnv(dl);
    dl.paintBackground(ctx, page, env, { devicePxTw: 1 / scale, screen: true, paper: this.el.pageDark ? "#1e1e1e" : "#ffffff" });
    dl.paintItems(ctx, page, env, {});
    return true;
  }
  /** A fonte resolvida mudou (o resolvedor único): o laço de fontes de novo. */
  onFontsResolved() {
    if (this.session) this.runFontLoop();
  }
  queueRefresh() {
    if (this.session) this.runFontLoop();
  }
  // ───────────────────────── edição ─────────────────────────
  warnOnce(key, msg, detail) {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(msg, detail ?? "");
  }
  /** Aplica a resposta da sessão: seleção, histórico, layout (só se algo mudou), eventos, barras. */
  apply(o, what = "command") {
    if (!o) return false;
    if (o.t === "error") {
      this.warnOnce(`error:${what}`, `[universal-write] engine="rust": ${what} refused`, o.v);
      return false;
    }
    if (o.t === "jobs") {
      if (objectsJobs(this, o, what)) return true;
      this.session?.cancelPending();
      this.warnOnce(`jobs:${what}`, `[universal-write] engine="rust": ${what} needs jobs, not routed`);
      return false;
    }
    const el = this.el;
    const cs = o;
    el.selection = { anchor: { ...cs.selection.anchor }, focus: { ...cs.selection.focus } };
    el.dirty = cs.dirty ?? false;
    this.canUndoV = cs.canUndo ?? false;
    this.canRedoV = cs.canRedo ?? false;
    this.gen++;
    el.caretVisible = true;
    const changed4 = cs.stories.length > 0 || !!cs.formatting;
    if (changed4 && this.markOn) this.marks.push({ exec: 0, relayout: 0, adopt: 0, paint: 0, path: "", reason: null });
    if (changed4) {
      this.textGen++;
      this.relayoutNow();
    } else if (!this.hooks.selection.some((f) => f())) {
      this.caretCache = null;
      this.paint();
      this.positionProxy();
    }
    for (const ev of cs.events) this.dispatch(ev);
    this.scrollCaretIntoView();
    el.onSelectionChange?.();
    el.chromeSync?.();
    return true;
  }
  dispatch(ev) {
    if (ev.t === "uw-pasted") {
      this.el.dispatchEvent(new CustomEvent("uw-pasted", { detail: this.pasteOptions() }));
      return;
    }
    const { t, ...rest } = ev;
    this.el.dispatchEvent(Object.keys(rest).length ? new CustomEvent(t, { detail: rest }) : new CustomEvent(t));
  }
  command(cmd2, what) {
    if (!this.session) return false;
    return this.apply(this.session.command(cmd2), what);
  }
  /** The TS `locked()` (universal-write.ts 2124: `protectedMode || view === 'read'`), and no session. Wave 7 (F1): the read
   *  view too — the session refuses there as well, but the shell answered as if the edit ran (`pasteCells` true). */
  locked() {
    return this.el.protectedMode || this.el.view === "read" || !this.session;
  }
  type(text) {
    if (this.locked()) return;
    const before = new CustomEvent("uw-before-input", { cancelable: true, detail: { text } });
    if (!this.el.dispatchEvent(before)) return;
    const t0 = performance.now();
    const o = this.session.type(text);
    const exec2 = performance.now() - t0;
    this.apply(o, "type");
    if (this.markOn) {
      const m = this.marks[this.marks.length - 1];
      if (m) m.exec = exec2;
    }
  }
  pressEnter() {
    if (!this.locked()) this.apply(this.session.enter(), "enter");
  }
  /**
   * Tab / Shift+Tab (the TS `bindEvents`): at the start of a list item (or with several paragraphs selected) the list
   * level changes; otherwise Tab types a tab and Shift+Tab does nothing. The session's `changeListLevel` answers no
   * change when no selected paragraph is a list item (the TS `false`): then the tab. ED-26: the TS asks whether the
   * FOCUS paragraph is a list item, the session whether any selected one is (they differ only for a multi-paragraph
   * selection whose focus paragraph is not in a list).
   */
  tab(shift) {
    const s = this.session;
    if (!s || this.locked()) return;
    const { anchor, focus } = this.el.selection;
    const start = cmpPos3(anchor, focus) <= 0 ? anchor : focus;
    if (anchor.para !== focus.para || start.offset === 0) {
      const o = s.command({ t: "list", v: { t: "changeListLevel", delta: shift ? -1 : 1 } });
      if (o?.t === "done" && (o.stories.length > 0 || o.events.length > 0 || o.formatting)) {
        this.apply(o, "changeListLevel");
        return;
      }
      if (!shift) {
        const el = this.el;
        if (el.resolvedFormattingPolicy()?.lists && el.listInfo()) return;
      }
    }
    if (!shift) this.type("	");
  }
  moveCaret(dir, extend) {
    if (!this.session) return;
    if (this.hooks.move.some((f) => f(dir, extend))) return;
    this.apply(this.session.moveCaret(dir, extend, this.dl?.inner ?? null), "moveCaret");
  }
  moveWord(dir, extend) {
    this.moveCaret(dir < 0 ? "wordLeft" : "wordRight", extend);
  }
  /** Ctrl+Backspace/Delete (o `deleteWord` do TS composto: sem seleção, seleciona até a palavra e apaga; ED-deleteWord). */
  deleteWord(dir) {
    const s = this.session;
    if (!s || this.locked()) return;
    const { anchor, focus } = this.el.selection;
    if (samePos(anchor, focus)) {
      const r = s.moveCaret(dir < 0 ? "wordLeft" : "wordRight", true, null);
      if (r?.t !== "done") return;
      const to = r.selection.focus;
      if (samePos(to, focus)) return;
    }
    this.apply(dir < 0 ? s.backspace() : s.delete(), "deleteWord");
  }
  undo() {
    if (this.session) this.apply(this.session.undo(), "undo");
  }
  redo() {
    if (this.session) this.apply(this.session.redo(), "redo");
  }
  popHistory() {
  }
  canUndo() {
    return this.canUndoV;
  }
  canRedo() {
    return this.canRedoV;
  }
  isDirty() {
    return this.el.dirty;
  }
  setDirty(dirty) {
    if (this.session) this.apply(this.session.setDirty(dirty), "setDirty");
  }
  isProtected() {
    return this.el.protectedMode;
  }
  enableEditing() {
    if (!this.el.protectedMode || !this.session) return;
    const o = this.session.command({ t: "settings", v: { t: "setProtected", on: false } });
    this.el.protectedMode = false;
    const had = o?.t === "done" && o.events.some((e) => e.t === "uw-protected");
    this.apply(o, "enableEditing");
    if (!had) this.el.dispatchEvent(new CustomEvent("uw-protected", { detail: { active: false, hasFields: this.hasFields() } }));
    this.el.input.focus({ preventScroll: true });
  }
  /** wave 7 (A1): `hasExternalFields()` of the element (front A1's handler over the session) for the uw-protected detail */
  hasFields() {
    const f = this.el.hasExternalFields;
    try {
      return !!f?.call(this.el);
    } catch {
      return false;
    }
  }
  isEmpty() {
    const i2 = this.session?.storyInfo();
    return !i2 || i2.paras <= 1 && i2.lastLength === 0;
  }
  setSelection(anchor, focus = anchor) {
    if (!this.session) return;
    this.apply(this.session.setSelection(anchor, focus), "setSelection");
  }
  selectAll() {
    this.command({ t: "navigation", v: { t: "selectAll" } }, "selectAll");
  }
  selectedText() {
    if (!this.session || samePos(this.el.selection.anchor, this.el.selection.focus)) return "";
    const a = this.session.query({ t: "selectedText" });
    return typeof a.v === "string" ? a.v : "";
  }
  /** Retângulo do cursor (coordenadas da tela): só o do foco da seleção (outra posição: null, ED-caretRectAt). */
  caretRectAt(pos) {
    if (!samePos(pos, this.el.selection.focus)) return null;
    const c = this.caret();
    const canvas = c ? this.el.canvases[c.page] : void 0;
    if (!c || !canvas) return null;
    const scale = PX_PER_TWIP6 * this.el.zoom;
    const rc = canvas.getBoundingClientRect();
    return { x: rc.left + c.x * scale, y: rc.top + c.y * scale, h: c.h * scale };
  }
  getSelectionState() {
    if (this.stateCache && this.stateCache.gen === this.gen) return this.stateCache.v;
    const s = this.session?.selectionState();
    const flat = (o) => {
      const r = { ...o };
      const src = r["src"];
      if (src && typeof src === "object" && "value" in src) r["src"] = src.value;
      return r;
    };
    const v = { run: flat(s?.run ?? {}), para: flat(s?.para ?? {}), view: this.el.view, marks: this.el.showMarks, table: null };
    for (const f of this.hooks.state) f(v);
    this.stateCache = { gen: this.gen, v };
    return v;
  }
  // ── formatação (comandos da sessão; o estado de casca que o TS guarda é replicado: o estilo do botão Sublinhado) ──
  toggleRunProp(key) {
    if (key === "underline") {
      this.toggleUnderline();
      return;
    }
    this.command({ t: "format", v: { t: "toggleRunProp", key, button: this.ulButton } }, "toggleRunProp");
  }
  toggleUnderline(style = this.ulButton) {
    this.command({ t: "format", v: { t: "toggleUnderline", style, button: this.ulButton } }, "toggleUnderline");
  }
  setUnderline(style) {
    if (style !== "none") this.ulButton = style;
    this.command({ t: "format", v: { t: "setUnderline", style } }, "setUnderline");
  }
  underlineButtonStyle() {
    return this.ulButton;
  }
  setFontFamily(name) {
    this.command({ t: "format", v: { t: "setFontFamily", name } }, "setFontFamily");
  }
  setFontSize(pt2) {
    this.command({ t: "format", v: { t: "setFontSize", pt: pt2 } }, "setFontSize");
  }
  growFont(delta) {
    this.command({ t: "format", v: { t: "growFont", delta } }, "growFont");
  }
  setColor(color) {
    const c = color === void 0 ? void 0 : typeof color === "string" ? { t: "hex", v: color.replace(/^#/, "").toUpperCase() } : { t: "theme", ...color };
    this.command({ t: "format", v: { t: "setColor", ...c ? { color: c } : {} } }, "setColor");
  }
  setHighlight(name) {
    this.command({ t: "format", v: { t: "setHighlight", ...name !== void 0 ? { name } : {} } }, "setHighlight");
  }
  clearFormatting() {
    this.command({ t: "format", v: { t: "clearFormatting" } }, "clearFormatting");
  }
  clearCharacterFormatting() {
    this.command({ t: "style", v: { t: "clearCharacterFormatting" } }, "clearCharacterFormatting");
  }
  changeCase(mode) {
    this.command({ t: "format", v: { t: "changeCase", mode } }, "changeCase");
  }
  toggleVertAlign(kind) {
    this.command({ t: "format", v: { t: "toggleVertAlign", kind } }, "toggleVertAlign");
  }
  setCharSpacing(twips) {
    this.command({ t: "format", v: { t: "setCharSpacing", ...twips !== void 0 ? { twips } : {} } }, "setCharSpacing");
  }
  setAlignment(alignment) {
    this.command({ t: "paragraph", v: { t: "setAlignment", alignment } }, "setAlignment");
  }
  indent(delta) {
    this.command({ t: "paragraph", v: { t: "indent", delta } }, "indent");
  }
  setLineSpacing(line) {
    this.command({ t: "paragraph", v: { t: "setLineSpacing", line } }, "setLineSpacing");
  }
  setSpaceBefore(twips) {
    this.command({ t: "paragraph", v: { t: "setSpaceBefore", ...twips !== void 0 ? { twips } : {} } }, "setSpaceBefore");
  }
  setSpaceAfter(twips) {
    this.command({ t: "paragraph", v: { t: "setSpaceAfter", ...twips !== void 0 ? { twips } : {} } }, "setSpaceAfter");
  }
  setShading(hex) {
    this.command({ t: "paragraph", v: { t: "setShading", ...hex !== void 0 ? { hex } : {} } }, "setShading");
  }
  clearParagraphFormatting() {
    this.command({ t: "paragraph", v: { t: "clearParagraphFormatting" } }, "clearParagraphFormatting");
  }
  toggleList(kind) {
    this.command({ t: "list", v: { t: "toggleList", bullet: kind === "bullet" } }, "toggleList");
  }
  removeList() {
    this.command({ t: "list", v: { t: "removeList" } }, "removeList");
  }
  changeListLevel(delta) {
    return this.command({ t: "list", v: { t: "changeListLevel", delta } }, "changeListLevel");
  }
  applyStyle(styleId) {
    this.command({ t: "style", v: { t: "applyStyle", ...styleId !== void 0 ? { styleId } : {} } }, "applyStyle");
  }
  /**
   * `currentStyles()` (o TS: o estilo do parágrafo do foco, senão o padrão do documento; o de caractere de
   * `pendingProps ?? currentProps()`) pelo estado da barra da sessão. ED-23: sem estilo no parágrafo, `Normal` (a
   * sessão não expõe o `w:default` de parágrafo do documento).
   */
  currentStyles() {
    const s = this.session?.selectionState();
    return { paragraph: s?.para.styleId ?? "Normal", character: s?.run.charStyle };
  }
  // ── fontes no arquivo (as opções do DOCUMENTO: lidas da sessão, que as leu do pacote ao abrir) ──
  getFontEmbedding() {
    const a = this.session?.query({ t: "fontEmbedding" });
    return { embed: !!a?.embed, subset: !!a?.subset, skipCommonFonts: !!a?.skipCommonFonts };
  }
  /** O TS: nada quando nada muda; senão as opções novas e o documento alterado (a sessão: `set fontEmbedding`). */
  setFontEmbedding(patch) {
    const s = this.session;
    if (!s) return;
    const cur = this.getFontEmbedding();
    const keys = ["embed", "subset", "skipCommonFonts"];
    if (keys.every((k) => patch[k] === void 0 || patch[k] === cur[k])) return;
    const p = {};
    for (const k of keys) if (patch[k] !== void 0) p[k] = !!patch[k];
    this.apply(s.setFontEmbedding(p), "setFontEmbedding");
  }
  // ── área de transferência (recortar/copiar: texto e HTML do recorte; colar pelo teclado: `pasteData`, ED-16) ──
  clip(e, cut) {
    if (!this.session) return;
    e.preventDefault();
    const o = this.session.command({ t: "clipboard", v: { t: cut ? "cut" : "copy" } });
    const c = this.session.copied();
    if (c && e.clipboardData) {
      e.clipboardData.setData("text/plain", c.text);
      if (c.html) e.clipboardData.setData("text/html", c.html);
    }
    if (cut) this.apply(o, "cut");
    if (c) for (const f of this.hooks.copied) f();
  }
  // the TS methods are `async` (the bars chain `.then` on them)
  async copy() {
    this.warnOnce("copy()", '[universal-write] engine="rust": copy() without a clipboard event is not routed (Ctrl+C works)');
  }
  async cut() {
    this.warnOnce("cut()", '[universal-write] engine="rust": cut() without a clipboard event is not routed (Ctrl+X works)');
  }
  async paste() {
    this.warnOnce("paste()", '[universal-write] engine="rust": paste() without a clipboard event is not routed (Ctrl+V works)');
  }
  async pastePlain() {
    await this.paste();
  }
  pasteText(text) {
    if (!this.locked()) this.command({ t: "clipboard", v: { t: "pasteText", text } }, "pasteText");
  }
  /**
   * O evento paste (Ctrl+V, Ctrl+Shift+V): o ouvinte `paste` do `bindEvents` do TS — `text/plain`, `text/html` (a
   * árvore do DOMParser codificada por `encodePaste`, a fronteira D2b-F8), `withRich` (a cópia interna, se o texto do
   * sistema ainda é o dela) e o modo `text` depois de Ctrl+Shift+V — pela `clipboard.pasteData` da sessão (o port de
   * `pasteData`: o anel, `uw-pasted`). A largura do conteúdo vai ausente: a da seção do corpo (F8-D3; ED-16). Uma imagem
   * sem texto nem HTML (a decodificação de duas fases) não é roteada nesta onda.
   */
  onPaste(e) {
    e.preventDefault();
    const cd = e.clipboardData;
    const plain = this.plainNext;
    this.plainNext = false;
    const text = cd?.getData("text/plain") ?? "";
    const html = cd?.getData("text/html") ?? "";
    const file = cd ? [...cd.files].find((x2) => /^image\/(png|jpeg|gif|bmp|webp)$/.test(x2.type)) : void 0;
    if (file && !text && !html) {
      void objectsPasteImage(this, file, plain);
      return;
    }
    let tree;
    if (html) {
      try {
        tree = encodePaste(html, fragmentOf).bytes;
      } catch (err2) {
        this.warnOnce("paste-tree", '[universal-write] engine="rust": the HTML paste tree failed (pasting the text)', err2);
      }
    }
    this.command({
      t: "clipboard",
      v: { t: "pasteData", text, ...tree ? { html: tree } : {}, rich: "withRich", ...plain ? { mode: "text" } : {}, layout: {} }
    }, "paste");
  }
  /**
   * As Opções de Colagem da última colagem (`pasteOptions()` da sessão, na forma do TS: `nomerge`, `current` e
   * `currentList` só enquanto a última colagem pode ser refeita).
   */
  pasteOptions() {
    const a = this.session?.query({ t: "pasteOptions" });
    const lst = (l) => l === "noMerge" ? "nomerge" : l;
    const o = { modes: a?.modes ?? [], list: (a?.list ?? []).map(lst) };
    return a?.current ? { ...o, current: a.current.f0, currentList: a.current.f1 !== void 0 ? lst(a.current.f1) : null } : o;
  }
  /** Refaz a última colagem com outra opção (o botão e o menu Ctrl das Opções de Colagem: K, M, T, U; listas). */
  repaste(mode, list2) {
    if (this.locked()) return;
    const l = list2 === void 0 ? void 0 : list2 === "nomerge" ? "noMerge" : list2;
    this.command({ t: "clipboard", v: { t: "repaste", mode, ...l !== void 0 ? { list: l } : {}, layout: {} } }, "repaste");
  }
  /** Onde fica o botão das Opções de Colagem: abaixo do fim da última colagem (só quando o cursor está nele, ED-5). */
  pasteButtonRect() {
    const r = this.session?.query({ t: "lastPasteRange" });
    const c = r?.value ? this.caretRectAt(r.value.end) : null;
    return c ? { x: c.x + 4, y: c.y + c.h + 2 } : null;
  }
  // os formatos que esta onda não exporta: um erro claro (o TS de um mutador desligado devolveria undefined: o
  // Salvar Como .odt da barra gravaria nada; ED-18)
  exportOdt() {
    throw new Error('engine="rust": exporting .odt is not routed in this wave');
  }
  exportXps() {
    throw new Error('engine="rust": exporting .xps is not routed in this wave');
  }
  async exportHtml() {
    throw new Error('engine="rust": exporting HTML is not routed in this wave');
  }
  async exportMarkdown() {
    throw new Error('engine="rust": exporting Markdown is not routed in this wave');
  }
  // ── salvar ──
  saveDocx() {
    if (!this.session) throw new Error("document not loaded");
    return this.session.save();
  }
  async saveDocxWithFonts() {
    const s = this.session;
    if (!s) throw new Error("document not loaded");
    const req = s.fontRequests();
    const resolver = FontResolver.shared();
    const faces = await Promise.all(req.requests.map(async (r) => {
      try {
        const [res] = await resolver.resolveWithFile([r.family]);
        if (res && !res.faces[r.variant]) await resolver.loadFace(res, r.variant);
        return res?.faces[r.variant] ?? void 0;
      } catch {
        return void 0;
      }
    }));
    const out = s.saveWithFonts(faces);
    if (!out) throw new Error("save failed");
    for (const ev of out.events) this.dispatch(ev);
    return out.bytes;
  }
  /**
   * Gate W5: the PDF of the document as it is now (the TS rule: serialized, laid out, painted; without edits the ORIGINAL bytes,
   * D12), written in a Web Worker (`ViewerModule.pdf`; without one, on this thread page by page), cancellable through
   * `o.signal` and with `progress` events through `o.monitor`.
   */
  exportPdf(o) {
    const session2 = this.session;
    if (!session2) return Promise.reject(o?.signal?.aborted ? o.signal.reason : new Error("document not loaded"));
    const docx = async () => {
      await this.idle();
      if (this.session !== session2) throw new Error("document replaced while the PDF was being prepared");
      const edits = session2.query({ t: "editsSinceLoad" }).v;
      return edits === 0 && this.loaded ? this.loaded : session2.save();
    };
    return this.rs.pdf(o, { docx, now: this.clock, revisionView: sessionRevisionView(session2) });
  }
  /**
   * Gate W5: the print images of every page, painted page by page on this thread with the abort and progress of `o` (the
   * images of `printPages()`; the element's `print(o)` hands them to the host or a print window).
   */
  printPagesSteps(o, prepare) {
    const out = [];
    return runPdf(o, async () => {
      const p = await prepare();
      return {
        request: null,
        main: () => ({
          pages: p.pages,
          get done() {
            return out.length;
          },
          step: () => {
            out.push(p.paint(out.length));
            return out.length;
          },
          finish: () => new Uint8Array(0),
          free: () => {
          }
        }),
        release: p.release
      };
    }).then(() => out);
  }
  async save(format = "auto", o) {
    if (format === "pdf") return this.exportPdf(o);
    if (format === "auto" || format === "docx") return this.saveDocxWithFonts();
    throw new Error(`engine="rust": saving as ${format} is not routed in this wave`);
  }
  focusEditor() {
    this.el.input.focus({ preventScroll: true });
  }
  hitTest() {
    return null;
  }
  hitTestRaw() {
    return null;
  }
  updateTouchHandles() {
  }
  layout() {
  }
  // ───────────────────────── entrada ─────────────────────────
  /** A posição sob o ponteiro (a página pela regra do `hitTestRaw` do TS). */
  hitAt(e) {
    const el = this.el;
    const dl = this.dl;
    if (!dl || !this.session) return null;
    const order = [...el.canvases.keys()].sort((a, b) => {
      const ra = el.canvases[a].getBoundingClientRect(), rb = el.canvases[b].getBoundingClientRect();
      return Math.max(0, ra.left - e.clientX, e.clientX - ra.right) - Math.max(0, rb.left - e.clientX, e.clientX - rb.right);
    });
    for (const pg of order) {
      const rect = el.canvases[pg].getBoundingClientRect();
      if (e.clientY < rect.top || e.clientY > rect.bottom) continue;
      const scale = PX_PER_TWIP6 * el.zoom;
      return this.session.hitTest(dl.inner, pg, (e.clientX - rect.left) / scale, (e.clientY - rect.top) / scale);
    }
    return null;
  }
  /**
   * Um evento de ponteiro nas páginas: o caminho passa pelo contêiner das páginas, ou pela textarea oculta (posicionada no
   * cursor, 1 px de largura: o 2º e o 3º clique de um duplo/triplo clique no cursor caem nela, como no TS).
   */
  inPages(e) {
    const p = e.composedPath();
    return p.includes(this.el.container) || p.includes(this.el.input);
  }
  listen() {
    const el = this.el;
    const input = el.input;
    const own = (e) => {
      e.stopImmediatePropagation();
    };
    input.addEventListener("compositionstart", (e) => {
      if (!this.session) return;
      own(e);
      this.composing = true;
    }, true);
    input.addEventListener("compositionend", (e) => {
      if (!this.session) return;
      own(e);
      this.composing = false;
      input.value = "";
      if (e.data) this.type(e.data);
    }, true);
    input.addEventListener("input", (e) => {
      if (!this.session) return;
      own(e);
      if (this.composing) return;
      const v = input.value;
      if (v) {
        input.value = "";
        this.type(v);
      }
    }, true);
    input.addEventListener("keydown", (e) => {
      if (this.session) this.onKey(e);
    }, true);
    input.addEventListener("copy", (e) => {
      if (this.session) {
        own(e);
        this.clip(e, false);
      }
    }, true);
    input.addEventListener("cut", (e) => {
      if (this.session) {
        own(e);
        this.clip(e, true);
      }
    }, true);
    input.addEventListener("paste", (e) => {
      if (this.session) {
        own(e);
        this.onPaste(e);
      }
    }, true);
    el.addEventListener("mousedown", (e) => {
      if (this.session && this.inPages(e)) {
        own(e);
        this.onMouseDown(e);
      }
    }, true);
    el.addEventListener("dblclick", (e) => {
      if (this.session && this.inPages(e)) {
        own(e);
        this.onDblClick(e);
      }
    }, true);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        if (this.session && this.proxyMoved()) this.positionProxy();
      });
      ro.observe(el.container);
      for (const c of Array.from(el.shadowRoot?.children ?? [])) if (c instanceof HTMLElement && c !== el.container) ro.observe(c);
      ro.observe(el);
    }
  }
  /** WordCraft study (page, F-1): whether the caret's page canvas moved since the proxy was placed. */
  proxyMoved() {
    const c = this.caret();
    const canvas = c ? this.el.canvases[c.page] : void 0;
    if (!canvas) return false;
    const at = this.proxyCanvasAt;
    return !at || at[0] !== canvas || at[1] !== canvas.offsetLeft || at[2] !== canvas.offsetTop;
  }
  onMouseDown(e) {
    if (objectsPointerFirst(this, e)) return;
    const hit = this.hitAt(e);
    if (this.hooks.pointer.some((f) => f(e, hit))) return;
    if (!hit) return;
    if (this.hooks.pointerLate.some((f) => f(e, hit))) return;
    this.clickAt(e, hit);
  }
  /** The default click at `hit`: caret, Shift, triple click, drag (`moveFirst`: a front's drag step, true = handled). */
  clickAt(e, hit, moveFirst) {
    const el = this.el;
    if (e.button !== 0) {
      const { anchor: anchor2, focus } = el.selection;
      const [a, b] = cmpPos3(anchor2, focus) <= 0 ? [anchor2, focus] : [focus, anchor2];
      if (cmpPos3(hit, a) < 0 || cmpPos3(hit, b) > 0) this.setSelection(hit);
      this.focusEditor();
      return;
    }
    this.focusEditor();
    e.preventDefault();
    const anchor = e.shiftKey ? el.selection.anchor : hit;
    this.setSelection(anchor, hit);
    if (e.detail === 3) {
      const text = this.session?.paraText(hit.para) ?? "";
      this.setSelection({ para: hit.para, offset: 0 }, { para: hit.para, offset: text.length });
      const up3 = () => {
        window.removeEventListener("mouseup", up3);
        for (const f of this.hooks.clickUp) f();
      };
      window.addEventListener("mouseup", up3);
      return;
    }
    if (this.drag) {
      window.removeEventListener("mousemove", this.drag.move);
      window.removeEventListener("mouseup", this.drag.up);
    }
    const move = (ev) => {
      if (moveFirst?.(ev)) return;
      const h = this.hitAt(ev);
      if (h && !samePos(h, el.selection.focus)) this.setSelection(anchor, h);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      this.drag = null;
      for (const f of this.hooks.clickUp) f();
    };
    this.drag = { anchor, move, up };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }
  onDblClick(e) {
    if (this.hooks.dbl.some((f) => f(e))) return;
    const hit = this.hitAt(e);
    if (!hit || !this.session) return;
    const text = this.session.paraText(hit.para) ?? "";
    let a = hit.offset, b = hit.offset;
    while (a > 0 && !/[\s]/.test(text[a - 1])) a--;
    while (b < text.length && !/[\s]/.test(text[b])) b++;
    this.setSelection({ para: hit.para, offset: a }, { para: hit.para, offset: b });
  }
  /**
   * A tecla que a casca não trata: os ouvintes TS da textarea (bindEvents) não a veem, mas os do elemento sim (os
   * atalhos das barras de chrome.ts, `bindDocumentFeatures`, e os do hospedeiro): uma cópia sintética despachada no
   * elemento (a textarea fica dentro da shadow root; a propagação do original para nela). Se alguém a tratou
   * (`preventDefault`), o original também. `owned` = uma tecla que o `bindEvents` do TS sempre previne (`tsOwned`):
   * o padrão do navegador fica de fora também aqui. O resto segue o padrão, como no TS — AltGr (Ctrl+Alt) e Option
   * digitam pelo evento input, F5/F11 agem. Declarado (ED-21 do registro).
   */
  forward(e, owned) {
    e.stopImmediatePropagation();
    const copy = new KeyboardEvent("keydown", {
      key: e.key,
      code: e.code,
      location: e.location,
      repeat: e.repeat,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      bubbles: true,
      cancelable: true,
      composed: true
    });
    this.el.dispatchEvent(copy);
    if (owned || copy.defaultPrevented) e.preventDefault();
  }
  /**
   * As teclas que o ouvinte `keydown` do `bindEvents` do TS previne sempre (fora dos contextos que a casca não abre,
   * ED-7: Esc de recorte, tabela, nota…): a navegação (setas, Home/End, PageUp/Down, com qualquer modificador),
   * Enter, Backspace, Delete, Tab, F9, Ctrl+Alt+F/D, Ctrl+Alt+V, Ctrl+hífen e os mapas de Ctrl (`map[k]`) e
   * Ctrl+Shift (`sh[e.code]`). A casca roda as que roteia; as outras (funções desligadas) não deixam o padrão do
   * navegador agir, como no TS (Alt+Seta não volta a página, Shift+Tab não tira o foco).
   */
  tsOwned(e) {
    const k = e.key;
    const lk = k.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    if (/^(Arrow(Left|Right|Up|Down)|Home|End|PageUp|PageDown|Enter|Backspace|Delete|Tab)$/.test(k)) return true;
    if (k === "F9" && !ctrl && !e.altKey && !e.shiftKey) return true;
    if (k === "F3" && e.shiftKey && !ctrl && !e.altKey) return true;
    if (!ctrl) return false;
    if (e.altKey && !e.shiftKey && (lk === "f" || lk === "d")) return true;
    if (e.altKey && lk === "v" && e.code === "KeyV") return true;
    if (!e.altKey && (e.code === "Minus" || e.code === "NumpadSubtract")) return true;
    if (e.shiftKey && !e.altKey && /^Key[DWHKA]$/.test(e.code)) return true;
    return /^[biuzyaelrj]$/.test(lk);
  }
  onKey(e) {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const done2 = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (k === "Control" || k === "Shift" || k === "Alt" || k === "Meta" || this.composing || e.isComposing) {
      e.stopImmediatePropagation();
      return;
    }
    if (this.hooks.key.some((f) => f(e))) {
      e.stopImmediatePropagation();
      return;
    }
    const arrows = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
    if (arrows[k] && !e.altKey) {
      done2();
      if (ctrl && (k === "ArrowLeft" || k === "ArrowRight")) this.moveCaret(k === "ArrowLeft" ? "wordLeft" : "wordRight", e.shiftKey);
      else this.moveCaret(arrows[k], e.shiftKey);
      return;
    }
    if ((k === "Home" || k === "End") && !e.altKey) {
      done2();
      if (ctrl) this.apply(this.session.moveCaret(k === "Home" ? "docStart" : "docEnd", e.shiftKey, null), "moveCaret");
      else this.moveCaret(k === "Home" ? "home" : "end", e.shiftKey);
      return;
    }
    if ((k === "PageUp" || k === "PageDown") && !e.altKey) {
      done2();
      this.el.scrollTop += this.el.clientHeight * 0.9 * (k === "PageUp" ? -1 : 1);
      for (let i2 = 0; i2 < 20; i2++) this.moveCaret(k === "PageUp" ? "up" : "down", e.shiftKey);
      return;
    }
    if (k === "Enter" && !ctrl && !e.altKey) {
      done2();
      this.pressEnter();
      return;
    }
    if (k === "Backspace" && !e.altKey) {
      done2();
      if (ctrl) this.deleteWord(-1);
      else if (!this.locked()) this.apply(this.session.backspace(), "backspace");
      return;
    }
    if (k === "Delete" && !e.altKey) {
      done2();
      if (ctrl) this.deleteWord(1);
      else if (!this.locked()) this.apply(this.session.delete(), "delete");
      return;
    }
    if (k === "Tab" && !ctrl && !e.altKey) {
      done2();
      this.tab(e.shiftKey);
      return;
    }
    if (k === "F3" && e.shiftKey && !ctrl && !e.altKey) {
      done2();
      if (!this.locked()) this.changeCase("next");
      return;
    }
    if (ctrl && !e.altKey) {
      if (e.code === "KeyV") this.plainNext = e.shiftKey;
      if (e.code === "KeyC" || e.code === "KeyX") {
        done2();
        const host = this.el;
        void (e.code === "KeyC" ? host.copy() : host.cut());
        return;
      }
      if (e.code === "KeyV") {
        e.stopImmediatePropagation();
        return;
      }
      const fmt = this.el;
      const shiftMap = {
        KeyD: () => fmt.toggleUnderline("double"),
        KeyW: () => fmt.toggleUnderline("words"),
        KeyH: () => fmt.toggleRunProp("hidden"),
        KeyK: () => fmt.toggleRunProp("smallCaps"),
        KeyA: () => fmt.toggleRunProp("allCaps"),
        KeyZ: () => this.redo()
      };
      const map = {
        KeyB: () => fmt.toggleRunProp("bold"),
        KeyI: () => fmt.toggleRunProp("italic"),
        KeyU: () => fmt.toggleUnderline(),
        KeyE: () => fmt.setAlignment("center"),
        KeyL: () => fmt.setAlignment("left"),
        KeyR: () => fmt.setAlignment("right"),
        KeyJ: () => fmt.setAlignment("both"),
        KeyZ: () => this.undo(),
        KeyY: () => this.redo(),
        KeyA: () => this.selectAll()
      };
      const fn = (e.shiftKey ? shiftMap : map)[e.code];
      if (!fn) {
        this.forward(e, this.tsOwned(e));
        return;
      }
      done2();
      if (this.locked() && e.code !== "KeyA") return;
      fn();
      return;
    }
    this.forward(e, this.tsOwned(e));
  }
  // ───────────────────────── medidas ─────────────────────────
  /** Liga as marcas de tempo do teclado (modo latency do harness). */
  setMarks(on) {
    this.markOn = on;
    this.marks.length = 0;
  }
  // ── wave 5 fronts (S, O, R): hooks ──
  /** what the fronts' modules add to the shell's input and paint (registered once by their handler factories) */
  hooks = {
    /** a keydown the front handles (true: handled; the shell stops it) */
    key: [],
    /** a mousedown on the pages at `hit` (true: handled; `hit` null off the text lines, wave 6) */
    pointer: [],
    /** a screen overlay of page `page` (page twips: the context is scaled by `scale`), under the selection */
    paint: [],
    /** after each new document */
    adopt: [],
    // ── wave 5 (S): hooks ──
    /** wave 7 (A1): the strips page `i` is painted on instead of its canvas `c` (null: the canvas): each `{ ctx, w, h, oy, scale }`,
     *  `oy` the strip's first row in the page's device rows (its context's transforms are offset by it) */
    tiles: null,
    /** wave 7 (A1): the end of the default text click (its mouseup; the TS `up` of 10311: the Format Painter) */
    clickUp: [],
    /** a mousedown after `pointer` (true: handled) */
    pointerLate: [],
    /** a dblclick on the pages (true: handled) */
    dbl: [],
    /** a caret move (true: handled; the TS tableNavigate) */
    move: [],
    /** the toolbar state (`getSelectionState()`) before it is cached */
    state: [],
    /** a screen overlay over the selection (page twips) */
    overlay: [],
    /** the text selection and the caret are not painted */
    hideSelection: [],
    /** a suffix of the page base cache key */
    baseKey: [],
    /** the layers of the page base: [from, to, alpha] items (null: the default two) */
    layers: null,
    /** painted into the page base over the background, under the content (page twips; keyed by `baseKey`) */
    under: [],
    // ── wave 5 (R): hooks ──
    /** the element disconnected (before the session is parked) */
    park: [],
    /** a keyboard copy/cut (the clipboard event) put an item in the session's ring */
    copied: [],
    // ── wave 7 (A1): hooks ──
    /** painted over the page base before the screen overlays, ALSO when printing (page twips) */
    content: [],
    /** the SHOWN height of page `i` in twips (null: the page's own): the Web/Draft/Outline sheets end at the content */
    pageHeight: null,
    /** wave 7c (V, fix round 2): a selection-only change (no story changed), before its paint (true: the front laid the
     *  document out again and painted — the TS `refreshSelection` without an engine line runs `refresh()`, 21379) */
    selection: []
  };
  /** The editor's internals the fronts' modules read (getters: the current session and layout). */
  frontApi() {
    const ed = this;
    return {
      get el() {
        return ed.el;
      },
      get session() {
        return ed.session;
      },
      get dl() {
        return ed.dl;
      },
      apply: (o, what) => ed.apply(o, what),
      command: (cmd2, what) => ed.command(cmd2, what),
      relayoutNow: () => ed.relayoutNow(),
      repaint: () => {
        ed.base.clear();
        ed.paint();
      },
      paint: () => ed.paint(),
      caret: () => ed.caret(),
      warnOnce: (key, msg, detail) => ed.warnOnce(key, msg, detail),
      locked: () => ed.locked(),
      bumpGen: () => {
        ed.gen++;
      },
      // wave 5 (S): the selection mirrored without a relayout, the page bases dropped
      invalidateBase: () => {
        ed.base.clear();
      },
      hitAt: (e) => ed.hitAt(e),
      // wave 5 (S): the default click and the module/generation (no cast of the privates)
      defaultClick: (e, moveFirst) => {
        const h = ed.hitAt(e);
        if (h) ed.clickAt(e, h, moveFirst);
      },
      // wave 7 (A1): the page paint environment (image decodes), a session adopted as the document (.odt), the Underline button
      paintEnv: (dl) => {
        const d = dl ?? ed.dl;
        return d && !d.freed ? ed.rs.paintEnv(d) : null;
      },
      adoptSession: (session2, bytes, prot) => ed.adopt(session2, bytes, prot),
      setUlButton: (style) => {
        ed.ulButton = style;
      },
      get ss() {
        return ed.ss;
      },
      get pageEnv() {
        const e = ed.rs.env;
        return e && !e.freed ? e : null;
      },
      get shellEngine() {
        return ed.shell;
      },
      imageState: (id) => {
        const d = ed.dl;
        return d && !d.freed ? ed.rs.imageState(d, id) : "idle";
      },
      get module() {
        return ed.mod;
      },
      get gen() {
        return ed.gen;
      }
    };
  }
  engineCounts() {
    return { ...live3, layout: this.dl !== null };
  }
};
function engineStats() {
  const m = lastModule?.stats();
  return m ? { ...m, ...live3 } : null;
}
function engineImpl(editor) {
  const rec = editor;
  const fronts = { ...storiesHandlers(editor), ...objectsHandlers(editor), ...reviewHandlers(editor), ...completionHandlers(editor) };
  Object.assign(fronts, formatHandlers(editor, { ...fronts }));
  const cache = /* @__PURE__ */ new Map();
  return (name) => {
    let f = cache.get(name);
    if (f) return f;
    const g = Object.prototype.hasOwnProperty.call(fronts, name) ? fronts[name] : void 0;
    const m = typeof g === "function" ? void 0 : rec[name];
    if (typeof g === "function") f = g;
    else if (typeof m === "function" && name !== "constructor") f = m.bind(editor);
    if (f) cache.set(name, f);
    return f;
  };
}
async function startRustEditor(el, source) {
  const src = source();
  const mod2 = await loadViewerModule(!src || src.wasm === void 0 && src.js === void 0 ? { ...src, wasm: new URL(WASM_FILE2, import.meta.url) } : src);
  if (typeof mod2.exports["uo_session_open"] !== "function") {
    throw new Error("<universal-write>: the engine module of this page has no session exports (load the editor build, uo-write-editor.wasm, before any viewer)");
  }
  lastModule = mod2;
  mod2.pin();
  let ss = sessionBindings.get(mod2);
  if (!ss) {
    ss = bindSession(mod2.exports, mod2.binding);
    sessionBindings.set(mod2, ss);
  }
  return new RustEditor(el, mod2, ss, source);
}
export {
  RustEditor,
  engineImpl,
  engineStats,
  startRustEditor,
  wirePolicy
};
