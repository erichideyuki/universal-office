// The JS side of the Write exports of uo-wasm (src/write.rs, feature `write`; record
// core/docs/modules/uo-bindings.md): the environment (fonts, hyphenation), document and layout
// handles with explicit free() and a FinalizationRegistry, the decoders of the result layouts, and
// the host import that receives the PDF in chunks. Plain ES module (the Node and WebKit tests import
// it as is); write.d.ts types it for the TS viewer.
//
//   const { imports, host } = writeImports();
//   const { instance } = await WebAssembly.instantiate(bytes, imports);
//   const uo = bindWrite(instance.exports, host);
//   const env = uo.newEnv();
//   env.pushFamily('Carlito', { source: 'bundled', faces: [{ variant: 'regular', bytes }] });
//   const doc = uo.open(docxBytes);
//   const layout = doc.layout(env, { hyphenationLanguages: ['pt-BR', 'en', 'es'] });
//   const msg = layout.encodePage(0);            // the page message of page 0: js/gen/render.ts decodes it, its
//                                                // `app` is the Write section (js/gen/write.ts `decodeWritePage`)
//   const pdf = layout.pdf();                    // { chunks: Uint8Array[], length }
//   layout.free(); doc.free(); env.free();

import { bindRender } from './render.mjs';

const CODES = { 1: 'invalid argument', 2: 'invalid operation', 3: 'invalid data', 4: 'malformed XML', 5: 'limit exceeded', 6: 'format', 7: 'overflow', 8: 'JSON', 9: 'argument out of range', 10: 'cancelled', 11: 'no font', 12: 'internal error', 13: 'output refused' };
const STAGES = ['', 'read', 'layout', 'pdf'];
const VARIANTS = ['regular', 'bold', 'italic', 'boldItalic'];
const SOURCES = ['host', 'localAccess', 'bundled', 'page', 'installed', 'substitute', 'default'];

/** An error of a Write export: `code` (record "Error codes"), `stage`, `max` (a limit), `message`. */
export class WriteError extends Error {
  constructor(code, stage, max, message, what) {
    super(`${what}: ${CODES[code] ?? code}${message ? ` (${message})` : ''}`);
    this.code = code;
    this.stage = STAGES[stage] ?? String(stage);
    this.max = max;
    this.detail = message;
  }
}

/** The import object the module needs (`uo_host.pdf_chunk` + `uo_host.layout_poll`) and the slot `bindWrite` fills. */
export function writeImports() {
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
      pdf_chunk(ptr, len) {
        if (!host.sink) return 1;
        host.sink(new Uint8Array(host.memory.buffer, ptr, len).slice());
        return 0;
      },
    },
  };
  return { imports, host };
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bindWrite(w, host) {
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
    let message = '';
    if (n > 0) {
      const p = w.uo_alloc_bytes(n);
      w.uo_last_error_message(p, n);
      message = dec.decode(new Uint8Array(w.memory.buffer, p, n).slice());
      w.uo_free_bytes(p, n);
    }
    w.uo_last_error_clear();
    return new WriteError(code, stage, max, message, what);
  };
  const check = (status, what) => { if (status !== 0) throw lastError(what); };
  /** a consumed input buffer: `[ptr, len]` */
  const arg = (bytes) => (bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length]);
  const text = (s) => arg(enc.encode(s ?? ''));
  /** status + bytes of a Buf; null for "none"; throws on the other statuses */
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
      u32: () => { const v = d.getUint32(at, true); at += 4; return v; },
      i32: () => { const v = d.getInt32(at, true); at += 4; return v; },
      f64: () => { const v = d.getFloat64(at, true); at += 8; return v; },
      str: () => { const n = d.getUint32(at, true); at += 4; let s = ''; for (let i = 0; i < n; i++) { s += String.fromCharCode(d.getUint16(at, true)); at += 2; } return s; },
    };
  };
  const lines = (data) => (data && data.length ? dec.decode(data).split('\n').filter((l) => l) : []);

  class WriteEnv {
    #ptr;
    constructor(phone) {
      this.#ptr = w.uo_write_env_new(phone ? 1 : 0);
      envRegistry.register(this, this.#ptr, this);
    }
    get ptr() { return this.#ptr; }
    #live() { if (!this.#ptr) throw new Error('environment freed'); return this.#ptr; }
    free() {
      if (!this.#ptr) return;
      envRegistry.unregister(this);
      w.uo_write_env_free(this.#ptr);
      this.#ptr = 0;
    }
    /** `resolver.getWithFile(family)`: `{ source, embeddable, faces: [{ variant, bytes, ttcIndex? }] }` */
    pushFamily(family, { source = 'host', embeddable = true, faces = [] } = {}) {
      const parts = [];
      for (const f of faces) {
        const head = new Uint8Array(9);
        const d = new DataView(head.buffer);
        head[0] = VARIANTS.indexOf(f.variant ?? 'regular');
        d.setInt32(1, f.ttcIndex ?? -1, true);
        d.setUint32(5, f.bytes.length, true);
        parts.push(head, f.bytes);
      }
      const total = parts.reduce((n, p) => n + p.length, 0);
      const all = new Uint8Array(total);
      let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      const s = SOURCES.indexOf(source);
      check(w.uo_write_env_push_family(this.#live(), ...text(family), s, embeddable ? 1 : 0, ...arg(all)), 'pushFamily');
    }
    /** one hosted asset face, with its `*-advances.json` text when there is one */
    pushAsset(family, variant, bytes, advancesJson) {
      check(w.uo_write_env_push_asset(this.#live(), ...text(family), VARIANTS.indexOf(variant), ...arg(bytes), ...text(advancesJson)), 'pushAsset');
    }
    clearFonts() { w.uo_write_env_clear_fonts(this.#live()); }
    /** `[{ family, variants }]` the layouts asked for and nothing answered (each pair once) */
    takeMissing() {
      return lines(take(w.uo_write_env_take_missing(this.#live()), 'takeMissing')).map((l) => {
        const [family, v] = l.split('\t');
        return { family, variants: v.split(',') };
      });
    }
    registerHyphenation(patternText) {
      check(w.uo_write_env_register_hyphenation(this.#live(), ...text(patternText)), 'registerHyphenation');
    }
    /** the CJK slice table (`cjk-slices.bin`): the layouts then ask for `"<Family>#<slice id>"` families; empty turns it off */
    setCjkSlices(bytes) {
      check(w.uo_write_env_set_cjk_slices(this.#live(), ...arg(bytes ?? new Uint8Array(0))), 'setCjkSlices');
    }
  }

  class WriteDocument {
    #ptr;
    constructor(ptr) {
      this.#ptr = ptr;
      docRegistry.register(this, ptr, this);
    }
    #live() { if (!this.#ptr) throw new Error('document freed'); return this.#ptr; }
    free() {
      if (!this.#ptr) return;
      docRegistry.unregister(this);
      w.uo_write_document_free(this.#ptr);
      this.#ptr = 0;
    }
    /** the pattern ids to fetch and `env.registerHyphenation` before laying out; `o.tsHyphenation`: the layout will run under
     *  the frozen TS's English data (bit 16, parity tests only), else English is Word's `en-us-word` (WordCraft study, D1) */
    hyphenationPatterns(env, appLanguages = ['pt-BR', 'en', 'es'], o = {}) {
      const flags = o.tsHyphenation ? 1 << 16 : 0;
      return lines(take(w.uo_write_hyphenation_patterns(this.#live(), env.ptr, ...text(appLanguages.join('\n')), flags), 'hyphenationPatterns'));
    }
    /** wave B (W2): `getLinks()` = `documentLinks(full.blocks)`: `[{ address?, anchor?, text }]` in document order */
    links() {
      return JSON.parse(dec.decode(take(w.uo_write_links(this.#live()), 'links')));
    }
    /** wave B (W2): `getCustomInlines(type?)` = `documentCustomInlines(full.blocks, type)`: `[{ type, data, fallbackText }]` */
    customInlines(type) {
      const has = type !== undefined && type !== null;
      return JSON.parse(dec.decode(take(w.uo_write_custom_inlines(this.#live(), ...(has ? text(String(type)) : [0, 0]), has ? 1 : 0), 'customInlines')));
    }
    /** wave B (W2): the body block bookmark `name` starts in (`full.bookmarks.get(name)`), or null */
    bookmarkBlock(name) {
      const b = w.uo_write_bookmark_block(this.#live(), ...text(String(name)));
      return b < 0 ? null : b;
    }
    /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
    replacedTextParts() {
      // a module built before the export (gate SEC2 round 2) reports none
      if (typeof w.uo_write_replaced_text !== 'function') return [];
      return lines(take(w.uo_write_replaced_text(this.#live()), 'replacedTextParts'));
    }
    /** `layoutDocument(full, viewer provider, options)` */
    layout(env, o = {}) {
      const now = o.now instanceof Date ? o.now.getTime() : (o.now ?? Date.now());
      const tz = o.tzOffsetMin ?? -new Date(now).getTimezoneOffset();
      let flags = ['on', 'off', 'force'].indexOf(o.hyphenation ?? 'on');
      flags |= ['print', 'web', 'draft'].indexOf(o.view ?? 'print') << 2;
      flags |= [undefined, 'final', 'simple', 'all', 'original'].indexOf(o.revisions) << 4;
      if (o.hyphenationLanguages) flags |= 1 << 8;
      if (typeof o.cancelCheck === 'function') flags |= 1 << 9;
      if (o.tsEmptyTheme) flags |= 1 << 10; // wave 7 (B, gate-O3): parity tests against the frozen TS only
      if (o.tsPagerefWithoutChapter) flags |= 1 << 11; // ED-713: parity tests against the frozen TS only
      // wave 7c (W): the frozen TS's behaviour where Word differs — parity tests against the frozen TS only
      if (o.tsThemeTint) flags |= 1 << 12;
      if (o.tsMissingSettings) flags |= 1 << 13;
      if (o.tsLinkedCell) flags |= 1 << 14;
      if (o.tsRefBookmarks) flags |= 1 << 15;
      if (o.tsHyphenation) flags |= 1 << 16;
      if (o.tsKeepLines) flags |= 1 << 17;
      if (o.tsWcLines) flags |= 1 << 18; // WordCraft study (lines): the lines area's TS rules, parity tests only
      if (o.tsWcPage) flags |= 1 << 19; // WordCraft study (page): the page area's TS rules, parity tests only
      if (o.tsWcTables) flags |= 1 << 20; // WordCraft study (tables): the tables area's TS rules, parity tests only
      if (o.tsWcFields) flags |= 1 << 21; // WordCraft study (fields): the fields area's TS rules, parity tests only
      // a nested layout() from cancelCheck would re-enter the module mid-call and reset host.poll
      if (host.busy) throw new Error('layout() cannot be called from cancelCheck or while another layout runs');
      // gate W5: an editor's revision view (mode, "Show Markup" filters, the author order of its colours) for this layout only
      const rv = o.revisionView;
      if (rv) {
        const names = (a) => a.map((n) => String(n).replace(/[\u001f\n]/g, ' ')).join('\u001f');
        const lines = [rv.mode, rv.insDel === false ? '0' : '1', rv.formatting === false ? '0' : '1', rv.authors ? names(rv.authors) : '*', names(rv.order ?? [])];
        check(w.uo_write_document_revision_view(this.#live(), ...text(lines.join('\n'))), 'revisionView');
      }
      host.busy = true;
      host.poll = o.cancelCheck ?? null;
      let p;
      try {
        p = w.uo_write_layout(this.#live(), env.ptr, now, tz, flags, o.webWidthTw ?? 0, ...text(o.lang), ...text((o.hyphenationLanguages ?? []).join('\n')), o.maxPages ?? 0, o.generation ?? 0);
      } finally {
        host.poll = null;
        host.busy = false;
        if (rv) w.uo_write_document_revision_view(this.#live(), 0, 0);
      }
      if (!p) throw lastError('layout');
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
    get ptr() { return this.#ptr; }
    #live() { if (!this.#ptr) throw new Error('layout freed'); return this.#ptr; }
    free() {
      if (!this.#ptr) return;
      layoutRegistry.unregister(this);
      w.uo_layout_free(this.#ptr);
      this.#ptr = 0;
    }
    get pageCount() { return w.uo_layout_page_count(this.#live()); }
    /** `{ w, h, section, number, hfItems }` (twips) */
    pageInfo(i) {
      const g = reader(take(w.uo_layout_page_info(this.#live(), i), 'pageInfo'));
      const out = { w: g.f64(), h: g.f64(), section: g.u32(), number: g.f64() };
      const hf = g.i32();
      return hf < 0 ? out : { ...out, hfItems: hf };
    }
    /** `[{ w, h, background? }]` of every page (twips; the colour string as `decodePage` gives it): what the viewer reads of
     *  all pages before it decodes the ones it paints */
    pageHeads() {
      const g = reader(take(w.uo_layout_page_heads(this.#live()), 'pageHeads'));
      const out = [];
      for (let i = 0, n = g.u32(); i < n; i++) {
        const h = { w: g.f64(), h: g.f64() };
        if (g.u8() === 1) h.background = g.str();
        out.push(h);
      }
      return out;
    }
    /** the page message of page `i` (resource deltas since the last page this layout encoded) with the
     *  Write section as its `app`: lines, chars, formats, objects, cells and the text layer's paragraphs */
    encodePage(i) { return take(w.uo_layout_encode_page(this.#live(), i), 'encodePage'); }
    /** `collectAnnotations` of the viewer: `{ comments: [{ id, author?, text, rects }], headings: [{ level, text, page, y }] }` (twips) */
    annotations() {
      const g = reader(take(w.uo_layout_annotations(this.#live()), 'annotations'));
      const comments = [];
      for (let i = 0, n = g.u32(); i < n; i++) {
        const id = g.f64();
        const c = g.u8() === 1 ? { id, author: g.str() } : { id };
        c.text = g.str();
        c.rects = [];
        for (let k = 0, m = g.u32(); k < m; k++) c.rects.push({ page: g.u32(), x: g.f64(), y: g.f64(), w: g.f64(), h: g.f64() });
        comments.push(c);
      }
      const headings = [];
      for (let i = 0, n = g.u32(); i < n; i++) {
        const level = g.f64(), page = g.u32(), y = g.f64();
        headings.push({ level, text: g.str(), page, y });
      }
      return { comments, headings };
    }
    /** the item-addressed paint operations of render.mjs, on this layout's view (Buf results) */
    get paint() {
      // `encodePage` here is the render message alone (no Write section), on the same resource mark as the layout's
      return r.paintOps(() => w.uo_layout_view(this.#live()));
    }
    /** the decoded facade of the paint operations (render.mjs `rasters`): the `RasterSource` of the TS painter (js/paint.ts) */
    rasters() { return r.rasters(this.paint); }
    /** `{ links: [{ page, x, y, w, h, uri } | { page, x, y, w, h, dest: { page, top } }], outline: [{ title, level, page, top }] }` (points) */
    navigation() {
      const g = reader(take(w.uo_layout_navigation(this.#live()), 'navigation'));
      const links = [];
      for (let i = 0, n = g.u32(); i < n; i++) {
        const l = { page: g.u32(), x: g.f64(), y: g.f64(), w: g.f64(), h: g.f64() };
        if (g.u8() === 0) l.uri = g.str(); else l.dest = { page: g.u32(), top: g.f64() };
        links.push(l);
      }
      const outline = [];
      for (let i = 0, n = g.u32(); i < n; i++) {
        const level = g.u32(), page = g.u32(), top = g.f64();
        outline.push({ title: g.str(), level, page, top });
      }
      return { links, outline };
    }
    /** `runBoxes`: `'links'` or `'inlines'` → `[{ page, x, y, w, h, baseline, value }]` (twips) */
    runBoxes(kind = 'links') {
      const g = reader(take(w.uo_layout_run_boxes(this.#live(), kind === 'links' ? 0 : 1), 'runBoxes'));
      const out = [];
      for (let i = 0, n = g.u32(); i < n; i++) out.push({ page: g.u32(), x: g.f64(), y: g.f64(), w: g.f64(), h: g.f64(), baseline: g.f64(), value: g.str() });
      return out;
    }
    /**
     * wave B (W2): the plugin inlines' boxes with what a renderer needs: `[{ page, x, y, w, h, baseline, value: { type, data,
     * fallbackText }, props, face, sizePt, color }]` (twips; `face` the index of the glyph run's face, -1 without one)
     */
    inlineBoxes() {
      return JSON.parse(dec.decode(take(w.uo_layout_inline_boxes(this.#live()), 'inlineBoxes')));
    }
    /** wave B (W2): a renderer's `measureText(text)` in face `face` (-1: none) at `sizePt`, twips */
    measureText(face, sizePt, s) {
      return w.uo_layout_measure_text(this.#live(), face, sizePt, ...text(s));
    }
    /** wave B (W2): the text of each link box's run (`runBoxes('links')` order): the TS box's `run.text` (`udv-link-click`) */
    linkTexts() {
      const g = reader(take(w.uo_layout_link_texts(this.#live()), 'linkTexts'));
      const out = [];
      for (let i = 0, n = g.u32(); i < n; i++) out.push(g.str());
      return out;
    }
    /** `blockLine(layout, block)`: `{ page, y }` or null */
    blockLine(block) {
      const data = take(w.uo_layout_block_line(this.#live(), block), 'blockLine');
      if (!data) return null;
      const g = reader(data);
      return { page: g.u32(), y: g.f64() };
    }
    warnings() { return lines(take(w.uo_layout_warnings(this.#live()), 'warnings')); }
    missingFaces() {
      return lines(take(w.uo_layout_missing_faces(this.#live()), 'missingFaces')).map((l) => {
        const [family, b, i] = l.split('\t');
        return { family, bold: b === '1', italic: i === '1' };
      });
    }
    /** the font file of face `i` of the messages (for a `FontFace`), or null */
    faceBytes(i) { const { status, data } = new Buf(w.uo_layout_face_bytes(this.#live(), i)).take(); return status === 0 ? data : null; }
    imageBytes(i) { const { status, data } = new Buf(w.uo_layout_image_bytes(this.#live(), i)).take(); return status === 0 ? data : null; }
    /** the SVG version of image `i` (the vector the viewer paints in place of the raster), or null */
    imageSvg(i) { const { status, data } = new Buf(w.uo_layout_image_svg(this.#live(), i)).take(); return status === 0 ? data : null; }
    /** image `i` decoded by the engine (PNG, GIF, BMP, TIFF): `{ width, height, data }` (RGBA8), or null (wave 7, F2) */
    imageRgba(i) {
      const { status, data } = new Buf(w.uo_layout_image_rgba(this.#live(), i)).take();
      if (status !== 0 || data.length < 8) return null;
      const d = new DataView(data.buffer, data.byteOffset, 8);
      return { width: d.getUint32(0, true), height: d.getUint32(4, true), data: data.subarray(8) };
    }
    /** the PDF in chunks: `{ chunks, length }` (`new Blob(chunks, { type: 'application/pdf' })` in a browser) */
    pdf({ compress = true, untrusted = false, chunk = 0 } = {}) {
      const chunks = [];
      host.sink = (c) => chunks.push(c);
      let n;
      try {
        n = w.uo_layout_pdf(this.#live(), (compress ? 1 : 0) | (untrusted ? 2 : 0), chunk);
      } finally {
        host.sink = null;
      }
      if (n < 0) throw lastError('pdf');
      return { chunks, length: n };
    }
    /**
     * Gate W5: the PDF of `pdf()` page by page, so the caller may stop between two pages (an abort) and report progress:
     * `{ pages, done, step(), finish(), free() }`. `step()` paints the next page and answers the pages done; `finish()` writes the
     * rest and answers `{ chunks, length }` (the bytes of `pdf()`); `free()` drops an unfinished job. A failed step spends the job
     * (it is freed; the error is thrown). The layout must stay alive and unchanged until the job is finished or freed.
     */
    pdfJob({ compress = true, untrusted = false, chunk = 0 } = {}) {
      const layout = this;
      let job = w.uo_layout_pdf_begin(this.#live(), (compress ? 1 : 0) | (untrusted ? 2 : 0), chunk);
      if (!job) throw lastError('pdf');
      const chunks = [];
      const pages = w.uo_pdf_job_pages(job);
      let done = 0;
      const live = () => { if (!job) throw new Error('PDF job finished or freed'); return job; };
      const fed = (f) => {
        host.sink = (c) => chunks.push(c);
        try { return f(); } finally { host.sink = null; }
      };
      return {
        pages,
        get done() { return done; },
        step() {
          const j = live();
          const n = fed(() => w.uo_pdf_job_step(j, layout.#live()));
          if (n < 0) { this.free(); throw lastError('pdf'); }
          return (done = n);
        },
        finish() {
          const j = live();
          const l = layout.#live();
          job = 0; // the finish frees the job, also when it fails
          const n = fed(() => w.uo_pdf_job_finish(j, l));
          if (n < 0) throw lastError('pdf');
          return { chunks, length: n };
        },
        free() {
          if (!job) return;
          w.uo_pdf_job_free(job);
          job = 0;
          chunks.length = 0;
        },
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
      if (!p) throw lastError('open');
      return new WriteDocument(p);
    },
  };
}

// ---- the loader: WebAssembly, or the wasm2js build when the page forbids WebAssembly ----------------------------
// A page whose Content-Security-Policy `script-src` has neither 'wasm-unsafe-eval' nor 'unsafe-eval' (Safari 15 knows no
// 'wasm-unsafe-eval' at all) refuses to compile WebAssembly. `tools/build-wasm2js.mjs` turns the same module into plain
// JavaScript (`export default function (imports)`), which needs neither. Record: core/docs/modules/uo-bindings.md.
//
//   const { uo, engine } = await loadWrite({ wasm: '/uo_wasm.wasm', js: '/uo_wasm.js' });   // engine: 'wasm' | 'js'
//   const { uo } = await loadWrite({ engine: 'js', js: () => import('./uo_wasm.js') });

/** `true` when this page may compile WebAssembly (an 8-byte module goes through the same CSP check as a real one). */
export function canCompileWasm() {
  if (typeof WebAssembly !== 'object' || typeof WebAssembly.Module !== 'function') return false;
  try {
    new WebAssembly.Module(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
    return true;
  } catch {
    return false;
  }
}

const fetchBytes = async (src) => {
  const r = await src;
  if (r instanceof Uint8Array) return r;
  if (r instanceof ArrayBuffer || ArrayBuffer.isView(r)) return new Uint8Array(r.buffer ?? r, r.byteOffset ?? 0, r.byteLength);
  const res = typeof r === 'string' || r instanceof URL ? await fetch(r) : r; // a Response
  if (!res.ok) throw new Error(`${res.url || 'wasm'}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

/**
 * Gate W7: a URL or a `Response` served as `application/wasm` compiles with `WebAssembly.compileStreaming` (the same
 * module): compiling overlaps the download, and Chromium caches the optimized (TurboFan) code of a streamed module in its
 * code cache, so a later visit starts with the hot functions already optimized instead of re-optimizing them during the
 * first layouts (`WebAssembly.compile` of bytes is never cached). Other MIME types and sources go through the bytes.
 */
const compileSource = async (src) => {
  const r = await src;
  const res = typeof r === 'string' || r instanceof URL ? await fetch(r) : r;
  if (typeof Response === 'undefined' || !(res instanceof Response)) return WebAssembly.compile(await fetchBytes(res));
  if (!res.ok) throw new Error(`${res.url || 'wasm'}: HTTP ${res.status}`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (typeof WebAssembly.compileStreaming === 'function' && type === 'application/wasm') return WebAssembly.compileStreaming(res);
  return WebAssembly.compile(new Uint8Array(await res.arrayBuffer()));
};

/**
 * Gate W3: the compiled module of each source, kept for the page, so that a viewer module released while idle
 * (`ViewerModule.releaseIfIdle`) is instantiated again without fetching and compiling it again — and so that a source that
 * can be read only once (a `Response`, a promise of one) still works for the second instance. URL strings and `URL`s are
 * keyed by their text, other objects by identity. A failed compile is forgotten (a later load retries).
 */
const compiledByUrl = new Map();
const compiledByObject = new WeakMap();
function compiled(src) {
  const url = typeof src === 'string' ? src : src instanceof URL ? src.href : null;
  const hit = url !== null ? compiledByUrl.get(url) : compiledByObject.get(src);
  if (hit) return hit;
  const p = compileSource(src);
  if (url !== null) compiledByUrl.set(url, p); else compiledByObject.set(src, p);
  p.catch(() => { if (url !== null) { if (compiledByUrl.get(url) === p) compiledByUrl.delete(url); } else compiledByObject.delete(src); });
  return p;
}

/**
 * Loads the Write module and binds it. `engine`: `'wasm'`, `'js'` (the wasm2js build) or `'auto'` (default: WebAssembly
 * when the page may compile it, else `js`; an `'auto'` load whose WebAssembly compile or instantiate still throws
 * falls back to `js` too, when given). `wasm`: bytes, a URL, a Response or a promise of one. `js`: the factory module's
 * URL, the module namespace, the factory, or a function returning either (`() => import('./uo_wasm.js')`).
 * Resolves to `{ uo, engine, exports, module }` (`module`: the compiled `WebAssembly.Module`, absent for `js`); `uo` is `bindWrite`'s result. Never touches `WebAssembly` when `engine` is `'js'`.
 */
export async function loadWrite({ engine = 'auto', wasm, js } = {}) {
  const viaWasm = async () => {
    if (wasm === undefined) throw new Error('loadWrite: no wasm source');
    const { imports, host } = writeImports();
    const module = await compiled(wasm);
    const instance = await WebAssembly.instantiate(module, imports);
    // `module`: the compiled module (gate W5: a worker instantiates it again without fetching or compiling)
    return { uo: bindWrite(instance.exports, host), engine: 'wasm', exports: instance.exports, module };
  };
  const viaJs = async () => {
    if (js === undefined) throw new Error('loadWrite: no js (wasm2js) source');
    let m = typeof js === 'string' || js instanceof URL ? await import(/* @vite-ignore */ String(js)) : js;
    if (typeof m === 'function' && m.length === 0) m = await m(); // a loader thunk (the factory takes 1 argument)
    const factory = typeof m === 'function' ? m : m.default;
    const { imports, host } = writeImports();
    const exports = factory(imports);
    return { uo: bindWrite(exports, host), engine: 'js', exports };
  };
  if (engine === 'wasm') return viaWasm();
  if (engine === 'js') return viaJs();
  if (engine !== 'auto') throw new Error(`loadWrite: unknown engine '${engine}'`);
  if (!canCompileWasm()) return viaJs();
  try {
    return await viaWasm();
  } catch (e) {
    // a refused compile is a CompileError (Chromium) or an EvalError (older engines); other failures are the caller's
    if (js !== undefined && (e instanceof EvalError || (typeof WebAssembly === 'object' && e instanceof WebAssembly.CompileError))) return viaJs();
    throw e;
  }
}
