import {
  registerRustFormatter
} from "./chunk-V3VHJHMS.js";

// ../../../core/crates/uo-wasm/js/render.mjs
var STATUS = { 0: "ok", 1: "none", 2: "version mismatch", 3: "malformed message", 4: "limit exceeded", 5: "invalid argument", 6: "no such page or item", 7: "wrong item", 8: "missing resource", 9: "not a font", 10: "page did not encode", 11: "null handle" };
var RenderError = class extends Error {
  constructor(status, what) {
    super(`${what}: ${STATUS[status] ?? status}`);
    this.status = status;
  }
};
function bindRender(w) {
  const viewRegistry = new FinalizationRegistry((ptr) => w.uo_render_view_free(ptr));
  const bufRegistry = new FinalizationRegistry((ptr) => w.uo_buf_free(ptr));
  const put = (bytes) => {
    const p = w.uo_alloc_bytes(bytes.length);
    new Uint8Array(w.memory.buffer, p, bytes.length).set(bytes);
    return p;
  };
  class Buf {
    #ptr;
    constructor(ptr) {
      this.#ptr = ptr;
      bufRegistry.register(this, ptr, this);
    }
    get status() {
      return w.uo_buf_status(this.#ptr);
    }
    get length() {
      return w.uo_buf_len(this.#ptr);
    }
    /** a copy of the bytes (the memory may move when wasm grows) */
    bytes() {
      const n = w.uo_buf_len(this.#ptr);
      return n === 0 ? new Uint8Array(0) : new Uint8Array(w.memory.buffer, w.uo_buf_ptr(this.#ptr), n).slice();
    }
    free() {
      if (this.#ptr === 0) return;
      bufRegistry.unregister(this);
      w.uo_buf_free(this.#ptr);
      this.#ptr = 0;
    }
    /** status + a copy of the bytes, then free */
    take() {
      const out = { status: this.status, data: this.bytes() };
      this.free();
      return out;
    }
  }
  const ok = (b, what) => {
    const { status, data } = b.take();
    if (status === 1) return null;
    if (status !== 0) throw new RenderError(status, what);
    return data;
  };
  class RenderView {
    #ptr;
    constructor(ptr) {
      if (!ptr) throw new Error("null view");
      this.#ptr = ptr;
      viewRegistry.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    get pageCount() {
      return w.uo_render_view_page_count(this.#ptr);
    }
    free() {
      if (this.#ptr === 0) return;
      viewRegistry.unregister(this);
      w.uo_render_view_free(this.#ptr);
      this.#ptr = 0;
    }
    /** Appends a page from an encoded message; the page index. */
    pushMessage(bytes) {
      const r = w.uo_render_view_push_message(this.#ptr, put(bytes), bytes.length);
      if (r < 0) throw new RenderError(-r, "push_message");
      return r;
    }
    setFaceBytes(face, bytes) {
      const s = w.uo_render_view_set_face_bytes(this.#ptr, face, put(bytes), bytes.length);
      if (s !== 0) throw new RenderError(s, "set_face_bytes");
    }
    setImageBytes(image, bytes, naturalW = 0, naturalH = 0) {
      const s = w.uo_render_view_set_image_bytes(this.#ptr, image, put(bytes), bytes.length, naturalW, naturalH);
      if (s !== 0) throw new RenderError(s, "set_image_bytes");
    }
    setApp(page, bytes) {
      const s = w.uo_render_view_set_app(this.#ptr, page, put(bytes), bytes.length);
      if (s !== 0) throw new RenderError(s, "set_app");
    }
    setMaxFxPx(px) {
      const s = w.uo_render_view_set_max_fx_px(this.#ptr, px);
      if (s !== 0) throw new RenderError(s, "set_max_fx_px");
    }
    // the raw operations: a Buf each (call take()/free() on it)
    encodePage(page) {
      return new Buf(w.uo_render_encode_page(this.#ptr, page));
    }
    fxLayers(page, item, ppt) {
      return new Buf(w.uo_render_fx_layers(this.#ptr, page, item, ppt));
    }
    fxLayerSet(page, item, ppt) {
      return new Buf(w.uo_render_fx_layer_set(this.#ptr, page, item, ppt));
    }
    pattern(page, item) {
      return new Buf(w.uo_render_pattern(this.#ptr, page, item));
    }
    rectGradient(page, item) {
      return new Buf(w.uo_render_rect_gradient(this.#ptr, page, item));
    }
    blipTiles(page, item) {
      return new Buf(w.uo_render_blip_tiles(this.#ptr, page, item));
    }
    pageFillTileTw(page, devicePxTw) {
      return new Buf(w.uo_render_page_fill_tile_tw(this.#ptr, page, devicePxTw));
    }
    pageFillRaster(page) {
      return new Buf(w.uo_render_page_fill_raster(this.#ptr, page));
    }
    pictureBounds(page, item) {
      return new Buf(w.uo_render_picture_bounds(this.#ptr, page, item));
    }
    pictureSubs(page, item) {
      return new Buf(w.uo_render_picture_subs(this.#ptr, page, item));
    }
    /** the item-addressed operations (a Buf each), the object `rasters()` takes */
    get paint() {
      return paintOps(() => this.#ptr);
    }
  }
  const putBytes = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const putF32 = (a) => putBytes(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const putU8 = (a) => putBytes(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const utf16 = (s) => {
    const b = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) {
      b[i * 2] = s.charCodeAt(i) & 255;
      b[i * 2 + 1] = s.charCodeAt(i) >> 8;
    }
    return b;
  };
  const paintOps = (v) => ({
    encodePage: (page) => new Buf(w.uo_render_encode_page(v(), page)),
    fxLayers: (page, item, ppt) => new Buf(w.uo_render_fx_layers(v(), page, item, ppt)),
    fxLayerSet: (page, item, ppt) => new Buf(w.uo_render_fx_layer_set(v(), page, item, ppt)),
    pattern: (page, item) => new Buf(w.uo_render_pattern(v(), page, item)),
    rectGradient: (page, item) => new Buf(w.uo_render_rect_gradient(v(), page, item)),
    blipTiles: (page, item) => new Buf(w.uo_render_blip_tiles(v(), page, item)),
    pageFillTileTw: (page, devicePxTw) => new Buf(w.uo_render_page_fill_tile_tw(v(), page, devicePxTw)),
    pageFillRaster: (page) => new Buf(w.uo_render_page_fill_raster(v(), page)),
    pictureBounds: (page, item) => new Buf(w.uo_render_picture_bounds(v(), page, item)),
    pictureSubs: (page, item) => new Buf(w.uo_render_picture_subs(v(), page, item)),
    picturePolys: (page, item, ppt, ox, oy) => new Buf(w.uo_render_picture_polys(v(), page, item, ppt, ox, oy)),
    pictureSilhouette: (page, item, ppt, ox, oy, W, H) => new Buf(w.uo_render_picture_silhouette(v(), page, item, ppt, ox, oy, W, H)),
    pictureBevel: (page, item, ppt, ox, oy, W, H, rgba) => new Buf(w.uo_render_picture_bevel(v(), page, item, ppt, ox, oy, W, H, ...putU8(rgba))),
    pictureAdjust: (page, item, rgba) => new Buf(w.uo_render_picture_adjust(v(), page, item, ...putU8(rgba))),
    outerShadow: (page, item, sil, W, H, box, dirDeg, ppt) => new Buf(w.uo_render_outer_shadow(v(), page, item, ...putF32(sil), W, H, box.x, box.y, box.w, box.h, dirDeg, ppt)),
    reflectionAlphas: (page, item, top, hPpt, rows) => new Buf(w.uo_render_reflection_alphas(v(), page, item, top, hPpt, rows)),
    innerShadow: (sil, W, H, blurPt, distPt, dirDeg, ppt) => new Buf(w.uo_render_inner_shadow(v(), ...putF32(sil), W, H, blurPt, distPt, dirDeg, ppt)),
    glow: (sil, W, H, radPt, ppt) => new Buf(w.uo_render_glow(v(), ...putF32(sil), W, H, radPt, ppt)),
    softEdge: (sil, W, H, radPt, ppt) => new Buf(w.uo_render_soft_edge(v(), ...putF32(sil), W, H, radPt, ppt)),
    gaussianBlur: (m, W, H, sigma) => new Buf(w.uo_render_gaussian_blur(v(), ...putF32(m), W, H, sigma)),
    setMaxFxPx: (px) => w.uo_render_view_set_max_fx_px(v(), px)
  });
  const dv = (data) => new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoders = {
    /** `x0, y0` (twips), `w, h`, RGBA */
    fxLayer(data) {
      if (!data) return null;
      const d = dv(data);
      const w_ = d.getUint32(16, true), h = d.getUint32(20, true);
      return { x0: d.getFloat64(0, true), y0: d.getFloat64(8, true), w: w_, h, data: data.subarray(24, 24 + w_ * h * 4) };
    },
    /** `n`, then per layer `ppt` (its pixels per point), `x0, y0` (twips), `w, h`, RGBA */
    fxLayerSet(data) {
      if (!data) return null;
      const d = dv(data);
      const out = [];
      let o = 4;
      for (let i = 0, n = d.getUint32(0, true); i < n; i++) {
        const w_ = d.getUint32(o + 24, true), h = d.getUint32(o + 28, true);
        out.push({ ppt: d.getFloat64(o, true), x0: d.getFloat64(o + 8, true), y0: d.getFloat64(o + 16, true), w: w_, h, data: data.subarray(o + 32, o + 32 + w_ * h * 4) });
        o += 32 + w_ * h * 4;
      }
      return out;
    },
    /** the pattern raster: grid corner, size in cells, pixel size, RGBA */
    pattern(data) {
      if (!data) return null;
      const d = dv(data);
      const w_ = d.getUint32(32, true), h = d.getUint32(36, true);
      return { x: d.getFloat64(0, true), y: d.getFloat64(8, true), cellsW: d.getFloat64(16, true), cellsH: d.getFloat64(24, true), w: w_, h, data: data.subarray(40, 40 + w_ * h * 4) };
    },
    /** `w, h`, RGBA (the rectangular gradient and the page-fill source tile) */
    raster(data) {
      if (!data) return null;
      const d = dv(data);
      const w_ = d.getUint32(0, true), h = d.getUint32(4, true);
      return { w: w_, h, data: data.subarray(8, 8 + w_ * h * 4) };
    },
    blipTiles(data) {
      const d = dv(data);
      const n = d.getUint32(0, true);
      return Array.from({ length: n }, (_, i) => ({ x: d.getFloat64(4 + i * 32, true), y: d.getFloat64(12 + i * 32, true), w: d.getFloat64(20 + i * 32, true), h: d.getFloat64(28 + i * 32, true) }));
    },
    /** a mask: `w * h` coverage values (a copy, so it survives memory growth) */
    mask(data) {
      return new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    },
    /** polygons: one Float64Array of `[x0, y0, x1, y1, ...]` each */
    polygons(data) {
      const d = dv(data);
      const n = d.getUint32(0, true);
      let at2 = 4;
      const out = [];
      for (let i = 0; i < n; i++) {
        const m = d.getUint32(at2, true);
        at2 += 4;
        const p = new Float64Array(m);
        for (let j = 0; j < m; j++, at2 += 8) p[j] = d.getFloat64(at2, true);
        out.push(p);
      }
      return out;
    },
    f64s(data) {
      return new Float64Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    },
    pair(data) {
      if (!data) return null;
      const d = dv(data);
      return { w: d.getFloat64(0, true), h: d.getFloat64(8, true) };
    },
    bounds(data) {
      const d = dv(data);
      return { x0: d.getFloat64(0, true), y0: d.getFloat64(8, true), x1: d.getFloat64(16, true), y1: d.getFloat64(24, true) };
    },
    subpaths(data) {
      const d = dv(data);
      let at2 = 0;
      const u32 = () => {
        const v = d.getUint32(at2, true);
        at2 += 4;
        return v;
      };
      const f64 = () => {
        const v = d.getFloat64(at2, true);
        at2 += 8;
        return v;
      };
      const out = [];
      for (let i = 0, n = u32(); i < n; i++) {
        const sub = [];
        for (let j = 0, m = u32(); j < m; j++) {
          const c = String.fromCharCode(d.getUint8(at2++));
          if (c === "M" || c === "L") sub.push({ c, x: f64(), y: f64() });
          else if (c === "C") sub.push({ c, x1: f64(), y1: f64(), x2: f64(), y2: f64(), x: f64(), y: f64() });
          else if (c === "Q") sub.push({ c, x1: f64(), y1: f64(), x: f64(), y: f64() });
          else if (c === "E") {
            const o = { c, cx: f64(), cy: f64(), rx: f64(), ry: f64(), a0: f64(), a1: f64() };
            o.ccw = d.getUint8(at2++) === 1;
            sub.push(o);
          } else sub.push({ c });
        }
        out.push(sub);
      }
      return out;
    }
  };
  const dashArray = (d) => {
    const v = dv(d);
    return Array.from({ length: v.getUint32(0, true) }, (_, i) => v.getFloat64(4 + i * 8, true));
  };
  const coloredMaskBuf = (mask, width, height, hex, alpha) => {
    const hexBytes = utf16(hex);
    const maskBytes = new Uint8Array(mask.buffer, mask.byteOffset, mask.byteLength);
    return new Buf(w.uo_render_colored_mask(put(maskBytes), maskBytes.length, width, height, put(hexBytes), hexBytes.length, alpha));
  };
  function rasters(ops) {
    const lenient = (b, what, soft = []) => {
      const { status, data } = b.take();
      if (status === 1 || status === 4 || soft.includes(status)) return null;
      if (status !== 0) throw new RenderError(status, what);
      return data;
    };
    const dashes = /* @__PURE__ */ new Map();
    const dec4 = (b, what, f) => {
      const d = lenient(b, what);
      return d ? f(d) : null;
    };
    return {
      fxLayer: (page, item, ppt) => dec4(ops.fxLayers(page, item, ppt), "fxLayers", decoders.fxLayer),
      fxLayerSet: (page, item, ppt) => dec4(ops.fxLayerSet(page, item, ppt), "fxLayerSet", decoders.fxLayerSet),
      pattern: (page, item) => dec4(ops.pattern(page, item), "pattern", decoders.pattern),
      rectGradient: (page, item) => {
        const d = lenient(ops.rectGradient(page, item), "rectGradient", [5]);
        return d ? decoders.raster(d) : null;
      },
      blipTiles: (page, item) => dec4(ops.blipTiles(page, item), "blipTiles", decoders.blipTiles),
      pageFillTileTw: (page, devicePxTw) => dec4(ops.pageFillTileTw(page, devicePxTw), "pageFillTileTw", decoders.pair),
      pageFillRaster: (page) => dec4(ops.pageFillRaster(page), "pageFillRaster", decoders.raster),
      pictureBounds: (page, item) => dec4(ops.pictureBounds(page, item), "pictureBounds", decoders.bounds),
      picturePolys: (page, item, ppt, ox, oy) => dec4(ops.picturePolys(page, item, ppt, ox, oy), "picturePolys", decoders.polygons),
      pictureSilhouette: (page, item, ppt, ox, oy, W, H) => dec4(ops.pictureSilhouette(page, item, ppt, ox, oy, W, H), "pictureSilhouette", decoders.mask),
      pictureBevel: (page, item, ppt, ox, oy, W, H, rgba) => lenient(ops.pictureBevel(page, item, ppt, ox, oy, W, H, rgba), "pictureBevel"),
      pictureAdjust: (page, item, rgba) => lenient(ops.pictureAdjust(page, item, rgba), "pictureAdjust"),
      outerShadow: (page, item, sil, W, H, box, dirDeg, ppt) => dec4(ops.outerShadow(page, item, sil, W, H, box, dirDeg, ppt), "outerShadow", decoders.mask),
      reflectionAlphas: (page, item, top, hPpt, rows) => dec4(ops.reflectionAlphas(page, item, top, hPpt, rows), "reflectionAlphas", decoders.f64s),
      innerShadow: (sil, W, H, blurPt, distPt, dirDeg, ppt) => dec4(ops.innerShadow(sil, W, H, blurPt, distPt, dirDeg, ppt), "innerShadow", decoders.mask),
      glow: (sil, W, H, radPt, ppt) => dec4(ops.glow(sil, W, H, radPt, ppt), "glow", decoders.mask),
      softEdge: (sil, W, H, radPt, ppt) => dec4(ops.softEdge(sil, W, H, radPt, ppt), "softEdge", decoders.mask),
      gaussianBlur: (m, W, H, sigma) => dec4(ops.gaussianBlur(m, W, H, sigma), "gaussianBlur", decoders.mask),
      coloredMask: (mask, W, H, hex, alpha) => lenient(coloredMaskBuf(mask, W, H, hex, alpha), "coloredMask"),
      /** `DASH[name]` of the picture outline (a small cache: the table has nine names) */
      dash(name) {
        const hit = dashes.get(name);
        if (hit !== void 0) return hit;
        const d = lenient(new Buf(w.uo_render_dash(...putBytes(utf16(name)))), "dash");
        const out = d ? dashArray(d) : null;
        if (dashes.size >= 64) dashes.clear();
        dashes.set(name, out);
        return out;
      }
    };
  }
  return {
    RenderView,
    Buf,
    ok,
    put,
    decoders,
    /** a new view fed by pushMessage */
    newView: (generation) => new RenderView(w.uo_render_view_new(generation)),
    /** the test fixture views (feature render-fixture) */
    fixture: (kind) => new RenderView(w.uo_render_fixture(kind)),
    paintOps,
    /** `maskToCanvas(mask, hex, alpha)`: `mask` a Float32Array, `hex` a string */
    coloredMask(mask, width, height, hex, alpha) {
      return ok(coloredMaskBuf(mask, width, height, hex, alpha), "colored_mask");
    },
    rasters,
    /** `DASH[name]` of the picture outline, or null */
    dash(name) {
      const data = ok(new Buf(w.uo_render_dash(...putBytes(utf16(name)))), "dash");
      return data ? dashArray(data) : null;
    }
  };
}

// ../../../core/crates/uo-wasm/js/sheet.mjs
var STATUS2 = { 0: "ok", 1: "none", 3: "the workbook could not be read", 4: "the workbook is password-protected", 5: "invalid argument", 6: "no such sheet", 10: "the list did not encode", 7: "a bound of the conversion was reached", 11: "null handle", 12: "measurements needed", 14: "the calc module is not available", 15: "the sheet needs the calc module" };
var SheetError = class extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS2[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.status = status;
    this.detail = detail ?? "";
  }
};
var dec = new TextDecoder();
var KERNING = ["current", "none", "normal"];
var enc = new TextEncoder();
var dvOf = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);
function readFontDesc(data) {
  const d = dvOf(data);
  let at2 = 0;
  const f64 = () => {
    const v = d.getFloat64(at2, true);
    at2 += 8;
    return v;
  };
  const u32 = () => {
    const v = d.getUint32(at2, true);
    at2 += 4;
    return v;
  };
  const str = () => {
    const n = u32();
    if (n === 4294967295) return null;
    const s = dec.decode(data.subarray(at2, at2 + n));
    at2 += n;
    return s;
  };
  const sizePt = f64(), zoom = f64(), ppem = d.getInt32(at2, true);
  at2 += 4;
  const bold = data[at2++] !== 0, italic = data[at2++] !== 0;
  const name = str(), alt = str(), metric = str();
  return { sizePt, zoom, ppem, bold, italic, name, alt, metric };
}
function decodeNeeds(data) {
  const d = dvOf(data);
  let at2 = 0;
  const texts = [];
  const nt = d.getUint32(at2, true);
  at2 += 4;
  for (let i = 0; i < nt; i++) {
    const font = d.getUint32(at2, true);
    at2 += 4;
    const n = d.getUint32(at2, true);
    at2 += 4;
    const units = new Uint16Array(n);
    for (let k = 0; k < n; k++) {
      units[k] = d.getUint16(at2, true);
      at2 += 2;
    }
    texts.push({ font, text: String.fromCharCode(...units) });
  }
  const boxes = [];
  const nb = d.getUint32(at2, true);
  at2 += 4;
  for (let i = 0; i < nb; i++) {
    boxes.push(d.getUint32(at2, true));
    at2 += 4;
  }
  return { texts, boxes };
}
function encodeAnswers({ texts, boxes }, fontOf, m) {
  const parts = [];
  for (const t of texts) {
    const f = fontOf(t.font);
    const cps = [...t.text];
    if (cps.length === 1 && t.text.length === cps[0].length && (cps[0].codePointAt(0) ?? 0) < 1114112) {
      const b = new Uint8Array(13);
      const d = dvOf(b);
      b[0] = 0;
      d.setUint32(1, t.font, true);
      d.setUint32(5, cps[0].codePointAt(0), true);
      d.setInt32(9, m.advance(f, cps[0].codePointAt(0)), true);
      parts.push(b);
    } else {
      const n = t.text.length;
      const b = new Uint8Array(1 + 4 + 4 + n * 2 + 4);
      const d = dvOf(b);
      b[0] = 1;
      d.setUint32(1, t.font, true);
      d.setUint32(5, n, true);
      for (let k = 0; k < n; k++) d.setUint16(9 + k * 2, t.text.charCodeAt(k), true);
      d.setInt32(9 + n * 2, m.width(f, t.text), true);
      parts.push(b);
    }
  }
  for (const id of boxes) {
    const b = new Uint8Array(21);
    const d = dvOf(b);
    const [a, de] = m.box(fontOf(id)) ?? [NaN, NaN];
    b[0] = 2;
    d.setUint32(1, id, true);
    d.setFloat64(5, a, true);
    d.setFloat64(13, de, true);
    parts.push(b);
  }
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return all;
}
function decodeDmlNeeds(data) {
  const d = dvOf(data);
  let at2 = 0;
  const u82 = () => data[at2++];
  const u32 = () => {
    const v = d.getUint32(at2, true);
    at2 += 4;
    return v;
  };
  const f64 = () => {
    const v = d.getFloat64(at2, true);
    at2 += 8;
    return v;
  };
  const str = () => {
    const n2 = u32();
    const s = dec.decode(data.subarray(at2, at2 + n2));
    at2 += n2;
    return s;
  };
  const face = () => ({ family: str(), bold: u82() !== 0, italic: u82() !== 0 });
  const key = () => {
    const f = face();
    return { face: f, sizePx: f64(), kerning: KERNING[u82()] ?? "current", letterSpacingPx: f64(), text: str() };
  };
  const n = u32();
  const out = [];
  for (let i = 0; i < n; i++) {
    const tag = u82();
    if (tag === 1) out.push({ kind: "charAt1000", face: face(), ch: String.fromCodePoint(u32()) });
    else if (tag === 2) out.push({ kind: "kernAt1000", face: face(), text: str() });
    else if (tag === 3) out.push({ kind: "width", ...key() });
    else if (tag === 4) out.push({ kind: "metrics", ...key() });
    else if (tag === 5) out.push({ kind: "fontAvailable", family: str() });
    else if (tag === 6) out.push({ kind: "imageSize", media: u32(), part: str() });
    else if (tag === 7) out.push({ kind: "metaText", font: str(), text: str() });
    else if (tag === 8) {
      const k = str();
      const len = u32();
      out.push({ kind: "metaDecode", key: k, data: data.slice(at2, at2 + len) });
      at2 += len;
    } else throw new SheetError(5, "dml needs", `tag ${tag}`);
  }
  return out;
}
function decodeEdges(data) {
  const d = dvOf(data);
  const nx = d.getUint32(0, true);
  const xs = new Float64Array(nx);
  for (let i = 0; i < nx; i++) xs[i] = d.getFloat64(4 + i * 8, true);
  const at2 = 4 + nx * 8;
  const ny = d.getUint32(at2, true);
  const ys = new Float64Array(ny);
  for (let i = 0; i < ny; i++) ys[i] = d.getFloat64(at2 + 4 + i * 8, true);
  return { xs: nx ? xs : null, ys: ny ? ys : null };
}
function decodeRegion(data) {
  const d = dvOf(data);
  return { w: d.getFloat64(0, true), h: d.getFloat64(8, true), bytes: data.subarray(16) };
}
function bindSheet(w) {
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_sheet_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const dv = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const MAX_ROUNDS = 16;
  const readFont = readFontDesc;
  class Book {
    #ptr;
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
        w.uo_sheet_free(this.#ptr);
        this.#ptr = 0;
      }
    }
    #live() {
      if (!this.#ptr) throw new SheetError(11, "sheet handle");
      return this.#ptr;
    }
    /** The sheets: `{ name, kind: 'sheet'|'chart'|'none', state, active }`. */
    sheets() {
      const b = take(w.uo_sheet_sheets(this.#live()));
      if (b.status !== 0) throw new SheetError(b.status, "sheets");
      const d = dv(b.data);
      let at2 = 0;
      const n = d.getUint32(at2, true);
      at2 += 4;
      const out = [];
      for (let i = 0; i < n; i++) {
        const kind = b.data[at2++], state = b.data[at2++], active = b.data[at2++] !== 0;
        const len = d.getUint32(at2, true);
        at2 += 4;
        out.push({ name: dec.decode(b.data.subarray(at2, at2 + len)), kind: ["sheet", "chart", "none"][kind] ?? "none", state, active });
        at2 += len;
      }
      return out;
    }
    /** What the shell must measure now (after a status 12): `{ texts: [{ font, text }], boxes: [font] }`. */
    #needs() {
      const b = take(w.uo_sheet_needs(this.#live()));
      const d = dv(b.data);
      let at2 = 0;
      const texts = [];
      const nt = d.getUint32(at2, true);
      at2 += 4;
      for (let i = 0; i < nt; i++) {
        const font = d.getUint32(at2, true);
        at2 += 4;
        const n = d.getUint32(at2, true);
        at2 += 4;
        const units = new Uint16Array(n);
        for (let k = 0; k < n; k++) {
          units[k] = d.getUint16(at2, true);
          at2 += 2;
        }
        texts.push({ font, text: String.fromCharCode(...units) });
      }
      const boxes = [];
      const nb = d.getUint32(at2, true);
      at2 += 4;
      for (let i = 0; i < nb; i++) {
        boxes.push(d.getUint32(at2, true));
        at2 += 4;
      }
      return { texts, boxes };
    }
    font(id) {
      const b = take(w.uo_sheet_font(this.#live(), id));
      if (b.status !== 0) throw new SheetError(b.status, "font");
      return readFont(b.data);
    }
    /** Answers the pending measurements with `m` (`advance(font, cp)`, `width(font, text)`, `box(font) -> [asc, desc]`). */
    #answer(m) {
      const { texts, boxes } = this.#needs();
      const parts = [];
      const fonts = /* @__PURE__ */ new Map();
      const fontOf = (id) => {
        let f = fonts.get(id);
        if (!f) {
          f = this.font(id);
          fonts.set(id, f);
        }
        return f;
      };
      for (const t of texts) {
        const f = fontOf(t.font);
        const cps = [...t.text];
        if (cps.length === 1 && t.text.length === cps[0].length && (cps[0].codePointAt(0) ?? 0) < 1114112 && !t.complex) {
          const b = new Uint8Array(13);
          const d = dv(b);
          b[0] = 0;
          d.setUint32(1, t.font, true);
          d.setUint32(5, cps[0].codePointAt(0), true);
          d.setInt32(9, m.advance(f, cps[0].codePointAt(0)), true);
          parts.push(b);
        } else {
          const n2 = t.text.length;
          const b = new Uint8Array(1 + 4 + 4 + n2 * 2 + 4);
          const d = dv(b);
          b[0] = 1;
          d.setUint32(1, t.font, true);
          d.setUint32(5, n2, true);
          for (let k = 0; k < n2; k++) d.setUint16(9 + k * 2, t.text.charCodeAt(k), true);
          d.setInt32(9 + n2 * 2, m.width(f, t.text), true);
          parts.push(b);
        }
      }
      for (const id of boxes) {
        const b = new Uint8Array(21);
        const d = dv(b);
        const [a, de] = m.box(fontOf(id)) ?? [NaN, NaN];
        b[0] = 2;
        d.setUint32(1, id, true);
        d.setFloat64(5, a, true);
        d.setFloat64(13, de, true);
        parts.push(b);
      }
      const all = new Uint8Array(parts.reduce((s, p2) => s + p2.length, 0));
      let o = 0;
      for (const p2 of parts) {
        all.set(p2, o);
        o += p2.length;
      }
      const [p, n] = arg(all);
      const st = w.uo_sheet_provide(this.#live(), p, n);
      if (st !== 0) throw new SheetError(st, "provide");
    }
    /** The drawings' measurement requests of the last status-12 frame (C4b; the request objects of `slides.mjs`). */
    dmlNeeds() {
      return decodeDmlNeeds(take(w.uo_sheet_dml_needs(this.#live())).data);
    }
    /** The answers to `dmlNeeds()` (numbers, in order). */
    dmlAnswer(nums) {
      const f = Float64Array.from(nums);
      const [p, n] = arg(new Uint8Array(f.buffer));
      const st = w.uo_sheet_dml_answer(this.#live(), p, n);
      if (st !== 0) throw new SheetError(st, "dml answer");
    }
    /** A picture finished decoding: its natural size (0, 0 = it failed). */
    setImageSize(media, wpx, hpx) {
      w.uo_sheet_set_image_size(this.#live(), media, wpx, hpx);
    }
    /** A picture of the list (`tables.media[index]`): `{ part, bytes }` or null. */
    media(index) {
      const b = take(w.uo_sheet_media(this.#live(), index));
      if (b.status !== 0) return null;
      const n = dv(b.data).getUint32(0, true);
      return { part: dec.decode(b.data.subarray(4, 4 + n)), bytes: b.data.slice(4 + n) };
    }
    /** Whether bitmap `handle` is a metafile/PICT/TIFF recipe (replayed by the painter) rather than RGBA. */
    isRecipe(handle) {
      return w.uo_sheet_is_recipe(this.#live(), handle) === 1;
    }
    /** The rules of the drawings and charts: `true` = the frozen TS behaviour (parity harnesses), else the Office-measured ones. */
    setTsRules(on) {
      w.uo_sheet_set_rules(this.#live(), on ? 1 : 0);
    }
    /** The font names of the styles (what the cell fonts ask), C4b. */
    fontNames() {
      const b = take(w.uo_sheet_font_names(this.#live()));
      return b.status === 0 && b.data.length ? dec.decode(b.data).split("\n") : [];
    }
    /** The metric family of each name (`[[name, metric]]`): a family the browser lacks is measured as Arial (the TS `cellFont`). */
    setMetrics(pairs) {
      const [p, n] = arg(enc.encode(pairs.map(([a, b]) => `${a}	${b}`).join("\n")));
      const st = w.uo_sheet_set_metrics(this.#live(), p, n);
      if (st !== 0) throw new SheetError(st, "metrics");
    }
    /** 1 when the open-recalc of the calc module failed (the file's values are shown). */
    recalcStatus() {
      return w.uo_sheet_recalc_status(this.#live());
    }
    /** Makes sheet `index` the active one. */
    activate(index, m) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const st = w.uo_sheet_activate(this.#live(), index);
        if (st === 0) return;
        if (st !== 12) throw new SheetError(st, "activate");
        this.#answer(m);
      }
      throw new SheetError(12, "activate", "does not settle");
    }
    setAccent(css) {
      const [p, n] = arg(enc.encode(css));
      w.uo_sheet_set_accent(this.#live(), p, n);
    }
    setSpill(c1, r1, c2, r2) {
      w.uo_sheet_set_spill(this.#live(), c1, r1, c2, r2);
    }
    /** One frame: the bytes of a message of the list stream; `answer(requests)` answers the drawings (null: not now, throws). */
    viewport(q, m, answer) {
      const sel = Uint32Array.from(q.selection ?? [1, 1, 1, 1, 1, 1]);
      const sp = put(new Uint8Array(sel.buffer));
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_viewport(this.#live(), q.sheet, q.width, q.height, q.dpr ?? 1, q.scrollX ?? 0, q.scrollY ?? 0, q.zoom ?? 1, sp, q.capture ? 1 : 0, q.editing?.[0] ?? 0, q.editing?.[1] ?? 0));
        if (b.status === 0) return b.data;
        if (b.status !== 12) throw new SheetError(b.status, "viewport");
        this.#answer(m);
        const reqs = this.dmlNeeds();
        if (reqs.length) {
          const nums = answer ? answer(reqs) : null;
          if (!nums) throw new SheetError(12, "viewport", "drawing measurements not answered");
          this.dmlAnswer(nums);
        }
      }
      throw new SheetError(12, "viewport", "does not settle");
    }
    /** The RGBA bytes of a bitmap handle of the stream. */
    bitmap(handle) {
      const b = take(w.uo_sheet_bitmap(this.#live(), handle));
      return b.status === 0 ? b.data : null;
    }
    /** The facts of workbook sheet `sheet` (S1: merges, comments, links, list validations, panes, grid lines, the names and the Normal
     * font) as the module's JSON; null when there is no such sheet. */
    info(sheet) {
      const b = take(w.uo_sheet_info(this.#live(), sheet));
      return b.status === 0 ? JSON.parse(dec.decode(b.data)) : null;
    }
    /** The column and row edges of the active sheet at `zoom` (`{ xs, ys }`; `which` 1 = columns, 2 = rows, 0 = both), the extents
     * grown to `minCols` × `minRows`; null without an active sheet. */
    edges(zoom, minCols = 0, minRows = 0, which = 0) {
      const b = take(w.uo_sheet_edges(this.#live(), zoom, minCols >>> 0, minRows >>> 0, which >>> 0));
      return b.status === 0 ? decodeEdges(b.data) : null;
    }
    /** `renderRegionToCanvas`: `{ w, h, bytes }` of columns 1..nCols × rows 1..nRows of the active sheet `sheet` at zoom 1. */
    region(sheet, nCols, nRows, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_region(this.#live(), sheet, nCols >>> 0, nRows >>> 0));
        if (b.status === 0) return decodeRegion(b.data);
        if (b.status !== 12) throw new SheetError(b.status, "region");
        this.#answer(m);
        const reqs = this.dmlNeeds();
        if (reqs.length) {
          const nums = answer ? answer(reqs) : null;
          if (!nums) throw new SheetError(12, "region", "drawing measurements not answered");
          this.dmlAnswer(nums);
        }
      }
      throw new SheetError(12, "region", "does not settle");
    }
    /** `{ width, height }` of the active sheet at zoom 1 (px). */
    extent() {
      const b = take(w.uo_sheet_extent(this.#live()));
      if (b.status !== 0) return null;
      const d = dv(b.data);
      return { width: d.getFloat64(0, true), height: d.getFloat64(8, true) };
    }
    /** The hyperlink target of a cell (http, https, mailto, tel; `#ref` inside the workbook) or null. */
    linkAt(sheet, col, row) {
      const b = take(w.uo_sheet_link_at(this.#live(), sheet, col, row));
      return b.status === 0 ? dec.decode(b.data) : null;
    }
    /** `{ mode: 'none' | 'partial' | 'full', calc }` of the open-recalc (loads every sheet): `calc` = the recalculation can change
     * what the file shows (a formula exists), so a module with the calc must open the workbook before its first frame (SH3). */
    #plan() {
      const b = take(w.uo_sheet_recalc_plan(this.#live()));
      if (b.status !== 0) throw new SheetError(b.status, "recalc plan");
      return { mode: ["none", "partial", "full"][b.data[0]] ?? "none", calc: b.data[1] === 1 };
    }
    /** The open-recalc plan: 'none' | 'partial' | 'full'. */
    recalcPlan() {
      return this.#plan().mode;
    }
    /** Whether the workbook needs the calc before its first frame (the plan is not `none` and a formula exists). */
    needsCalc() {
      return this.#plan().calc;
    }
    /** Whether sheet `index` shows its final values without the calc, reading only that sheet (false: `needsCalc` decides). */
    sheetFinal(index) {
      const b = take(w.uo_sheet_sheet_final(this.#live(), index));
      if (b.status !== 0) throw new SheetError(b.status, "sheet final");
      return b.data[0] === 1;
    }
  }
  return {
    /** Whether this module holds the calc (`uo-sheet-calc.wasm`): the open applies the open-recalc of the file. */
    hasCalc: () => w.uo_sheet_has_calc ? w.uo_sheet_has_calc() === 1 : false,
    open(bytes, clock = { year: 2025, month: 1, day: 15, seconds: 43200 }) {
      const [p, n] = arg(bytes);
      const ptr = w.uo_sheet_open(p, n, clock.year, clock.month, clock.day, clock.seconds);
      if (ptr === 0) {
        const e = take(w.uo_sheet_error());
        throw new SheetError(e.status, "open", dec.decode(e.data));
      }
      return new Book(ptr);
    },
    liveBytes: () => w.uo_sheet_live_bytes ? Number(w.uo_sheet_live_bytes()) : 0,
    /** `formatNumeric(value, code)`: the sheet formatter (pt-BR display, the 1900 date system), as the package's `formatNumeric`. */
    formatNumeric(value, code) {
      const bytes = enc.encode(code ?? "General");
      const [p, n] = arg(bytes);
      const b = take(w.uo_sheet_format_numeric(Number(value), p, n));
      if (b.status !== 0) throw new SheetError(b.status, "formatNumeric");
      return dec.decode(b.data);
    }
  };
}
var XLS_RESERVE_MIN = 8 << 20;
var XLS_RESERVE_PER_BYTE = 14;
var XLS_RESERVE_MAX = 512 << 20;
var xlsReserveBytes = (len, scale = 1) => Math.min(XLS_RESERVE_MAX, Math.ceil(scale * (XLS_RESERVE_MIN + XLS_RESERVE_PER_BYTE * len)));
function isCompoundFile(bytes) {
  const sig = [208, 207, 17, 224, 161, 177, 26, 225];
  return bytes.length >= 8 && sig.every((b, i) => bytes[i] === b);
}
function bindSheetXls(w) {
  const r = bindRender(w);
  const { Buf, put } = r;
  let grew = false;
  const reserve = (n) => {
    try {
      w.uo_free_bytes(w.uo_alloc_bytes(n), n);
    } catch {
    }
  };
  return {
    convert(bytes, opts) {
      reserve(xlsReserveBytes(bytes.length, opts?.reserveScale ?? 1));
      const p = bytes.length === 0 ? 0 : put(bytes);
      const before = w.memory.buffer.byteLength;
      const ptr = w.uo_xls_convert(p, bytes.length);
      grew = w.memory.buffer.byteLength !== before;
      const { status, data } = new Buf(ptr).take();
      if (status !== 0) throw new SheetError(status, "xls convert", dec.decode(data));
      return data;
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => w.uo_xls_live_bytes ? Number(w.uo_xls_live_bytes()) : null
  };
}

// ../../../core/crates/uo-codec/js/runtime.ts
var DEFAULT_LIMITS = { maxDepth: 64, maxListLen: 1 << 24, maxTotal: 1 << 26 };
var MAX_TABLES = 16;
var DecodeError = class extends Error {
  code;
  constructor(code, detail) {
    super(detail === void 0 ? code : `${code}: ${detail}`);
    this.name = "DecodeError";
    this.code = code;
  }
};
var SymTable = class {
  list = [];
  map = /* @__PURE__ */ new Map();
  get length() {
    return this.list.length;
  }
  /** Appends an entry; for a repeated string the first id stays the one `intern` answers. */
  push(s) {
    this.list.push(s);
    if (!this.map.has(s)) this.map.set(s, this.list.length - 1);
  }
  /** The id of `s`, appended when it is new. */
  intern(s) {
    let id = this.map.get(s);
    if (id === void 0) {
      id = this.list.length;
      this.push(s);
    }
    return id;
  }
  /** Drops the entries from `n` on. */
  truncate(n) {
    for (let i = this.list.length - 1; i >= n; i--) {
      const s = this.list[i];
      if (this.map.get(s) === i) this.map.delete(s);
    }
    this.list.length = n;
  }
};
function bitAt(bits, i) {
  const b = bits[i >> 3];
  return b !== void 0 && (b >> (i & 7) & 1) === 1;
}
var Reader = class {
  buf;
  view;
  pos = 0;
  limits;
  depth = 0;
  total = 0;
  bounds = new Array(MAX_TABLES).fill(0);
  constructor(buf, limits = DEFAULT_LIMITS) {
    this.buf = buf;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.limits = limits;
  }
  remaining() {
    return this.buf.length - this.pos;
  }
  /** The message must end here. */
  end() {
    if (this.pos !== this.buf.length) throw new DecodeError("TrailingBytes");
  }
  take(n) {
    if (n > this.buf.length - this.pos) throw new DecodeError("Truncated");
    const at2 = this.pos;
    this.pos += n;
    return at2;
  }
  u8() {
    if (this.pos >= this.buf.length) throw new DecodeError("Truncated");
    return this.buf[this.pos++];
  }
  bool() {
    const b = this.u8();
    if (b > 1) throw new DecodeError("BadBool");
    return b === 1;
  }
  /** LEB128 `u32`: at most 5 bytes, nothing over 2^32 - 1, shortest form only. */
  u32() {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.u8();
      if (i === 4 && (b & 240) !== 0) throw new DecodeError("BadVarint");
      value += (b & 127) * 2 ** (7 * i);
      if ((b & 128) === 0) {
        if (i > 0 && b === 0) throw new DecodeError("BadVarint");
        return value;
      }
    }
    throw new DecodeError("BadVarint");
  }
  u16() {
    const v = this.u32();
    if (v > 65535) throw new DecodeError("BadVarint");
    return v;
  }
  i32() {
    const z = this.u32();
    return z >>> 1 ^ -(z & 1);
  }
  /** 8 raw bytes; a NaN other than the canonical one is refused. */
  f64() {
    const at2 = this.take(8);
    const v = this.view.getFloat64(at2, true);
    if (v !== v && (this.view.getUint32(at2, true) !== 0 || this.view.getUint32(at2 + 4, true) !== 2146959360)) {
      throw new DecodeError("NonCanonicalNaN");
    }
    return v;
  }
  charge(n) {
    this.total += n;
    if (this.total > this.limits.maxTotal) throw new DecodeError("Limit", "total elements");
  }
  /** The count of a list or table whose elements take at least `minBits` bits each. */
  listLen(minBits) {
    const n = this.u32();
    if (n > this.limits.maxListLen) throw new DecodeError("Limit", "list length");
    if (n * minBits > this.remaining() * 8) throw new DecodeError("Truncated");
    this.charge(n);
    return n;
  }
  /** A list: the count (checked against `minBits` per element), then `read` for each element. */
  list(minBits, read) {
    const n = this.listLen(minBits);
    const out = [];
    for (let i = 0; i < n; i++) out.push(read());
    return out;
  }
  /** A string of UTF-16 code units (lone surrogates kept). */
  utf16() {
    const n = this.listLen(16);
    const at2 = this.take(n * 2);
    let out = "";
    const chunk = [];
    for (let i = 0; i < n; i++) {
      chunk.push(this.view.getUint16(at2 + i * 2, true));
      if (chunk.length === 4096) {
        out += String.fromCharCode.apply(null, chunk);
        chunk.length = 0;
      }
    }
    if (chunk.length > 0) out += String.fromCharCode.apply(null, chunk);
    return out;
  }
  /** An inline byte string (a copy). */
  bytes() {
    const n = this.listLen(8);
    const at2 = this.take(n);
    return this.buf.slice(at2, at2 + n);
  }
  /** `n` bit-packed booleans: ceil(n/8) bytes whose padding bits are zero (read with `bitAt`). */
  bits(n) {
    const bytes = Math.ceil(n / 8);
    const at2 = this.take(bytes);
    const s = this.buf.subarray(at2, at2 + bytes);
    if (n % 8 !== 0 && s[bytes - 1] >> n % 8 !== 0) throw new DecodeError("NonZeroPadding");
    return s;
  }
  /** The bitmap of a struct with `n` bit fields (read with `bitAt`). */
  bitmap(n) {
    return this.bits(n);
  }
  bitList() {
    const n = this.listLen(1);
    const bits = this.bits(n);
    const out = [];
    for (let i = 0; i < n; i++) out.push(bitAt(bits, i));
    return out;
  }
  enter() {
    if (++this.depth > this.limits.maxDepth) throw new DecodeError("Limit", "depth");
  }
  leave() {
    this.depth--;
  }
  /** An enum tag below `count`. */
  tag(ty, count) {
    const t = this.u32();
    if (t >= count) throw new DecodeError("BadTag", `${t} is not a variant of ${ty}`);
    return t;
  }
  /** Checks magic and schema hash; answers the message id and the generation. */
  header(magic, hash) {
    const m = this.take(4);
    for (let i = 0; i < 4; i++) if (this.buf[m + i] !== magic[i]) throw new DecodeError("BadMagic");
    const h = this.take(8);
    for (let i = 0; i < 8; i++) if (this.buf[h + i] !== hash[i]) throw new DecodeError("VersionMismatch");
    return { message: this.u32(), generation: this.u32() };
  }
  /** `from` and `count` of one table's entries; `from` must be the table's length. Sets the bound of ids into it. */
  tableHeader(table, name, len, minBits) {
    const from = this.u32();
    if (from !== len) throw new DecodeError("TableGap", `${name}: entries start at ${from}, expected ${len}`);
    const count = this.listLen(minBits);
    if (len + count > 4294967295) throw new DecodeError("Limit", "table length");
    this.bounds[table] = len + count;
    return count;
  }
  /** An id into table `table`, below the bound set by `tableHeader`. */
  ref(table, name) {
    const i = this.u32();
    const bound = this.bounds[table] ?? 0;
    if (i >= bound) throw new DecodeError("BadRef", `${name} id ${i} out of range (bound ${bound})`);
    return i;
  }
};

// ../../../core/crates/uo-wasm/js/gen/slides.ts
var MAGIC = new Uint8Array([85, 79, 82, 83]);
var SCHEMA_HASH = new Uint8Array([13, 188, 81, 31, 50, 77, 3, 130]);
var MSG_SLIDES_LIST = 0;
function readFaceKey(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_family = t.sym.list[r.ref(0, "sym")];
  const f_bold = bitAt(bm, 0);
  const f_italic = bitAt(bm, 1);
  const o = { family: f_family, bold: f_bold, italic: f_italic };
  return o;
}
function readMedia(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_part = t.sym.list[r.ref(0, "sym")];
  const f_ext = t.sym.list[r.ref(0, "sym")];
  const f_byte_len = r.u32();
  const f_has_svg = bitAt(bm, 0);
  let f_natural;
  if (bitAt(bm, 1)) f_natural = readPxSize(r, t);
  const o = { part: f_part, ext: f_ext, byteLen: f_byte_len, hasSvg: f_has_svg };
  if (f_natural !== void 0) o.natural = f_natural;
  return o;
}
function readPxSize(r, t) {
  void t;
  const f_w = r.u32();
  const f_h = r.u32();
  const o = { w: f_w, h: f_h };
  return o;
}
function readDerived(r, t) {
  void t;
  const f_image = r.ref(2, "media");
  const f_fx = readImageFx(r, t);
  const o = { image: f_image, fx: f_fx };
  return o;
}
function readImageFx(r, t) {
  void t;
  const bm = r.bitmap(6);
  let f_duotone;
  if (bitAt(bm, 0)) f_duotone = readDuotone(r, t);
  const f_gray = bitAt(bm, 1);
  let f_bi_level;
  if (bitAt(bm, 2)) f_bi_level = r.f64();
  let f_bright;
  if (bitAt(bm, 3)) f_bright = r.f64();
  let f_contrast;
  if (bitAt(bm, 4)) f_contrast = r.f64();
  let f_clr_change;
  if (bitAt(bm, 5)) f_clr_change = readClrChange(r, t);
  const o = { gray: f_gray };
  if (f_duotone !== void 0) o.duotone = f_duotone;
  if (f_bi_level !== void 0) o.biLevel = f_bi_level;
  if (f_bright !== void 0) o.bright = f_bright;
  if (f_contrast !== void 0) o.contrast = f_contrast;
  if (f_clr_change !== void 0) o.clrChange = f_clr_change;
  return o;
}
function readDuotone(r, t) {
  void t;
  const f_first = t.sym.list[r.ref(0, "sym")];
  const f_second = t.sym.list[r.ref(0, "sym")];
  const o = { first: f_first, second: f_second };
  return o;
}
function readClrChange(r, t) {
  void t;
  const f_from = t.sym.list[r.ref(0, "sym")];
  const f_to = t.sym.list[r.ref(0, "sym")];
  const f_to_alpha = r.f64();
  const o = { from: f_from, to: f_to, toAlpha: f_to_alpha };
  return o;
}
function readBitmap(r, t) {
  void t;
  const f_w = r.u32();
  const f_h = r.u32();
  const f_data = r.u32();
  const o = { w: f_w, h: f_h, data: f_data };
  return o;
}
function readPair(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { x: f_x, y: f_y };
  return o;
}
function readMat6(r, t) {
  void t;
  const f_a = r.f64();
  const f_b = r.f64();
  const f_c = r.f64();
  const f_d = r.f64();
  const f_e = r.f64();
  const f_f = r.f64();
  const o = { a: f_a, b: f_b, c: f_c, d: f_d, e: f_e, f: f_f };
  return o;
}
function readRect4(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const o = { x: f_x, y: f_y, w: f_w, h: f_h };
  return o;
}
function readSpan(r, t) {
  void t;
  const f_start = r.u32();
  const f_len = r.u32();
  const o = { start: f_start, len: f_len };
  return o;
}
function readViewBox(r, t) {
  void t;
  const f_ox = r.f64();
  const f_oy = r.f64();
  const f_scale = r.f64();
  const f_sw = r.f64();
  const f_sh = r.f64();
  const o = { ox: f_ox, oy: f_oy, scale: f_scale, sw: f_sw, sh: f_sh };
  return o;
}
function readSlidesList(r, t) {
  void t;
  const f_view = readViewBox(r, t);
  const f_items = r.list(8, () => readSItem(r, t));
  const f_paths = r.list(8, () => readPathOp(r, t));
  const f_stops = r.list(72, () => readStop(r, t));
  const f_dashes = r.list(64, () => r.f64());
  const f_texts = r.utf16();
  const f_gradients = r.list(400, () => readGradient(r, t));
  const f_patterns = r.list(32, () => readPatternRes(r, t));
  const f_runs = r.list(312, () => readTextRun(r, t));
  const f_effects = r.list(280, () => readEffect(r, t));
  const f_slots = r.list(608, () => readSlotDef(r, t));
  const f_advances = r.list(8, () => r.i32());
  const o = { view: f_view, items: f_items, paths: f_paths, stops: f_stops, dashes: f_dashes, texts: f_texts, gradients: f_gradients, patterns: f_patterns, runs: f_runs, effects: f_effects, slots: f_slots, advances: f_advances };
  return o;
}
function readPathOp(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPair(r, t), { op: "moveTo" });
      break;
    case 1:
      out = Object.assign(readPair(r, t), { op: "lineTo" });
      break;
    case 2:
      out = Object.assign(readCubic(r, t), { op: "bezierTo" });
      break;
    case 3:
      out = Object.assign(readQuad(r, t), { op: "quadTo" });
      break;
    case 4:
      out = Object.assign(readArcOp(r, t), { op: "arc" });
      break;
    case 5:
      out = Object.assign(readArcToOp(r, t), { op: "arcTo" });
      break;
    case 6:
      out = Object.assign(readEllipseOp(r, t), { op: "ellipse" });
      break;
    case 7:
      out = Object.assign(readRect4(r, t), { op: "rect" });
      break;
    case 8:
      out = { op: "close" };
      break;
    case 9:
      out = Object.assign(readRoundRectOp(r, t), { op: "roundRect" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of PathOp`);
  }
  return out;
}
function readCubic(r, t) {
  void t;
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x2 = r.f64();
  const f_y2 = r.f64();
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { x1: f_x1, y1: f_y1, x2: f_x2, y2: f_y2, x: f_x, y: f_y };
  return o;
}
function readQuad(r, t) {
  void t;
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { x1: f_x1, y1: f_y1, x: f_x, y: f_y };
  return o;
}
function readArcOp(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_cx = r.f64();
  const f_cy = r.f64();
  const f_r = r.f64();
  const f_a0 = r.f64();
  const f_a1 = r.f64();
  const f_ccw = bitAt(bm, 0);
  const o = { cx: f_cx, cy: f_cy, r: f_r, a0: f_a0, a1: f_a1, ccw: f_ccw };
  return o;
}
function readArcToOp(r, t) {
  void t;
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x2 = r.f64();
  const f_y2 = r.f64();
  const f_r = r.f64();
  const o = { x1: f_x1, y1: f_y1, x2: f_x2, y2: f_y2, r: f_r };
  return o;
}
function readRoundRectOp(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_r = r.f64();
  const o = { x: f_x, y: f_y, w: f_w, h: f_h, r: f_r };
  return o;
}
function readEllipseOp(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_rx = r.f64();
  const f_ry = r.f64();
  const f_rot = r.f64();
  const f_a0 = r.f64();
  const f_a1 = r.f64();
  const f_ccw = bitAt(bm, 0);
  const o = { x: f_x, y: f_y, rx: f_rx, ry: f_ry, rot: f_rot, a0: f_a0, a1: f_a1, ccw: f_ccw };
  return o;
}
function readStop(r, t) {
  void t;
  const f_offset = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  const o = { offset: f_offset, color: f_color };
  return o;
}
function readGradient(r, t) {
  void t;
  const f_g0 = r.f64();
  const f_g1 = r.f64();
  const f_g2 = r.f64();
  const f_g3 = r.f64();
  const f_g4 = r.f64();
  const f_g5 = r.f64();
  const f_stops = readSpan(r, t);
  const o = { g0: f_g0, g1: f_g1, g2: f_g2, g3: f_g3, g4: f_g4, g5: f_g5, stops: f_stops };
  return o;
}
var REPEAT_TAGS = ["repeat", "repeat-x", "repeat-y", "no-repeat"];
var REPEAT_INDEX = new Map(REPEAT_TAGS.map((s, i) => [s, i]));
function readRepeat(r, t) {
  void t;
  return REPEAT_TAGS[r.tag("Repeat", REPEAT_TAGS.length)];
}
function readPatternSrc(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { kind: "bitmap", v: r.ref(4, "bitmaps") };
      break;
    case 1:
      out = { kind: "image", v: readImageSrc(r, t) };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of PatternSrc`);
  }
  return out;
}
function readPatternRes(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_src = readPatternSrc(r, t);
  const f_repeat = readRepeat(r, t);
  let f_transform;
  if (bitAt(bm, 0)) f_transform = readMat6(r, t);
  let f_tile;
  if (bitAt(bm, 1)) f_tile = readTileDef(r, t);
  const o = { src: f_src, repeat: f_repeat };
  if (f_transform !== void 0) o.transform = f_transform;
  if (f_tile !== void 0) o.tile = f_tile;
  return o;
}
function readTileParams(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_unit_x = r.f64();
  const f_unit_y = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_tx = r.f64();
  const f_ty = r.f64();
  let f_algn;
  if (bitAt(bm, 0)) f_algn = t.sym.list[r.ref(0, "sym")];
  let f_flip;
  if (bitAt(bm, 1)) f_flip = t.sym.list[r.ref(0, "sym")];
  const o = { unitX: f_unit_x, unitY: f_unit_y, sx: f_sx, sy: f_sy, tx: f_tx, ty: f_ty };
  if (f_algn !== void 0) o.algn = f_algn;
  if (f_flip !== void 0) o.flip = f_flip;
  return o;
}
function readTileDef(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_params = readTileParams(r, t);
  const f_scale = r.f64();
  const f_bx = readRect4(r, t);
  let f_nat;
  if (bitAt(bm, 0)) f_nat = readPair(r, t);
  const o = { params: f_params, scale: f_scale, bx: f_bx };
  if (f_nat !== void 0) o.nat = f_nat;
  return o;
}
function readEdges(r, t) {
  void t;
  const f_l = r.f64();
  const f_t = r.f64();
  const f_r = r.f64();
  const f_b = r.f64();
  const o = { l: f_l, t: f_t, r: f_r, b: f_b };
  return o;
}
function readImageSrc(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { kind: "media", v: r.ref(2, "media") };
      break;
    case 1:
      out = { kind: "derived", v: r.ref(3, "derived") };
      break;
    case 2:
      out = { kind: "bitmap", v: r.ref(4, "bitmaps") };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ImageSrc`);
  }
  return out;
}
function readPaint(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { kind: "css", v: t.sym.list[r.ref(0, "sym")] };
      break;
    case 1:
      out = { kind: "linear", v: r.u32() };
      break;
    case 2:
      out = { kind: "radial", v: r.u32() };
      break;
    case 3:
      out = { kind: "conic", v: r.u32() };
      break;
    case 4:
      out = { kind: "pattern", v: r.u32() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Paint`);
  }
  return out;
}
var COMPOSITE_OP_TAGS = ["source-over", "destination-in", "destination-out", "source-in", "multiply", "screen", "darken", "lighten"];
var COMPOSITE_OP_INDEX = new Map(COMPOSITE_OP_TAGS.map((s, i) => [s, i]));
function readCompositeOp(r, t) {
  void t;
  return COMPOSITE_OP_TAGS[r.tag("CompositeOp", COMPOSITE_OP_TAGS.length)];
}
var JOIN_TAGS = ["round", "bevel", "miter"];
var JOIN_INDEX = new Map(JOIN_TAGS.map((s, i) => [s, i]));
function readJoin(r, t) {
  void t;
  return JOIN_TAGS[r.tag("Join", JOIN_TAGS.length)];
}
var CAP_TAGS = ["butt", "round", "square"];
var CAP_INDEX = new Map(CAP_TAGS.map((s, i) => [s, i]));
function readCap(r, t) {
  void t;
  return CAP_TAGS[r.tag("Cap", CAP_TAGS.length)];
}
var ALIGN_TAGS = ["left", "right", "center", "start", "end"];
var ALIGN_INDEX = new Map(ALIGN_TAGS.map((s, i) => [s, i]));
function readAlign(r, t) {
  void t;
  return ALIGN_TAGS[r.tag("Align", ALIGN_TAGS.length)];
}
var BASELINE_TAGS = ["alphabetic", "top", "hanging", "middle", "ideographic", "bottom"];
var BASELINE_INDEX = new Map(BASELINE_TAGS.map((s, i) => [s, i]));
function readBaseline(r, t) {
  void t;
  return BASELINE_TAGS[r.tag("Baseline", BASELINE_TAGS.length)];
}
var FILL_RULE_TAGS = ["nonzero", "evenodd"];
var FILL_RULE_INDEX = new Map(FILL_RULE_TAGS.map((s, i) => [s, i]));
function readFillRule(r, t) {
  void t;
  return FILL_RULE_TAGS[r.tag("FillRule", FILL_RULE_TAGS.length)];
}
var CTM_AXIS_TAGS = ["a", "b"];
var CTM_AXIS_INDEX = new Map(CTM_AXIS_TAGS.map((s, i) => [s, i]));
function readCtmAxis(r, t) {
  void t;
  return CTM_AXIS_TAGS[r.tag("CtmAxis", CTM_AXIS_TAGS.length)];
}
function readCtmOperand(r, t) {
  void t;
  const f_add = r.f64();
  const f_k = r.f64();
  const f_axis = readCtmAxis(r, t);
  const o = { add: f_add, k: f_k, axis: f_axis };
  return o;
}
function readShadowOff(r, t) {
  void t;
  const f_x = readCtmOperand(r, t);
  const f_y = readCtmOperand(r, t);
  const o = { x: f_x, y: f_y };
  return o;
}
function readFontRef(r, t) {
  void t;
  const f_face = r.ref(1, "faces");
  const f_size_px = r.f64();
  const o = { face: f_face, sizePx: f_size_px };
  return o;
}
function readFillTextItem(r, t) {
  void t;
  const f_text = readSpan(r, t);
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { text: f_text, x: f_x, y: f_y };
  return o;
}
function readDrawImageItem(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_src = readImageSrc(r, t);
  let f_s;
  if (bitAt(bm, 0)) f_s = readRect4(r, t);
  const f_d = readRect4(r, t);
  const o = { src: f_src, d: f_d };
  if (f_s !== void 0) o.s = f_s;
  return o;
}
function readLayerBeginItem(r, t) {
  void t;
  const f_layer = r.u32();
  const f_fallback_end = r.u32();
  const o = { layer: f_layer, fallbackEnd: f_fallback_end };
  return o;
}
var LAYER_THEN_TAGS = ["composite", "keep"];
var LAYER_THEN_INDEX = new Map(LAYER_THEN_TAGS.map((s, i) => [s, i]));
function readLayerThen(r, t) {
  void t;
  return LAYER_THEN_TAGS[r.tag("LayerThen", LAYER_THEN_TAGS.length)];
}
function readLayerEndItem(r, t) {
  void t;
  const f_layer = r.u32();
  const f_then = readLayerThen(r, t);
  const o = { layer: f_layer, then: f_then };
  return o;
}
function readMediaFrameItem(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_shape = r.u32();
  const f_d = readRect4(r, t);
  let f_crop;
  if (bitAt(bm, 0)) f_crop = readEdges(r, t);
  let f_poster;
  if (bitAt(bm, 1)) f_poster = readDrawImageItem(r, t);
  const o = { shape: f_shape, d: f_d };
  if (f_crop !== void 0) o.crop = f_crop;
  if (f_poster !== void 0) o.poster = f_poster;
  return o;
}
function readSItem(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { op: "save" };
      break;
    case 1:
      out = { op: "restore" };
      break;
    case 2:
      out = Object.assign(readPair(r, t), { op: "translate" });
      break;
    case 3:
      out = { op: "rotate", v: r.f64() };
      break;
    case 4:
      out = Object.assign(readPair(r, t), { op: "scale" });
      break;
    case 5:
      out = Object.assign(readMat6(r, t), { op: "transform" });
      break;
    case 6:
      out = Object.assign(readMat6(r, t), { op: "setTransform" });
      break;
    case 7:
      out = { op: "resetTransform" };
      break;
    case 8:
      out = { op: "captureCtm", v: r.u32() };
      break;
    case 9:
      out = { op: "transformByInverseOf", v: r.u32() };
      break;
    case 10:
      out = { op: "transformUnshape", v: r.u32() };
      break;
    case 11:
      out = { op: "setTransformReg", v: r.u32() };
      break;
    case 12:
      out = { op: "globalAlpha", v: r.f64() };
      break;
    case 13:
      out = { op: "globalAlphaMul", v: r.f64() };
      break;
    case 14:
      out = { op: "composite", v: readCompositeOp(r, t) };
      break;
    case 15:
      out = { op: "filterSet", v: t.sym.list[r.ref(0, "sym")] };
      break;
    case 16:
      out = { op: "filterNone" };
      break;
    case 17:
      out = { op: "fillStyle", v: readPaint(r, t) };
      break;
    case 18:
      out = { op: "strokeStyle", v: readPaint(r, t) };
      break;
    case 19:
      out = { op: "lineWidth", v: r.f64() };
      break;
    case 20:
      out = { op: "lineJoin", v: readJoin(r, t) };
      break;
    case 21:
      out = { op: "lineCap", v: readCap(r, t) };
      break;
    case 22:
      out = { op: "miterLimit", v: r.f64() };
      break;
    case 23:
      out = Object.assign(readSpan(r, t), { op: "lineDash" });
      break;
    case 24:
      out = { op: "shadowColor", v: t.sym.list[r.ref(0, "sym")] };
      break;
    case 25:
      out = { op: "shadowBlur", v: r.f64() };
      break;
    case 26:
      out = Object.assign(readShadowOff(r, t), { op: "shadowOffset" });
      break;
    case 27:
      out = Object.assign(readFontRef(r, t), { op: "font" });
      break;
    case 28:
      out = Object.assign(readFontRef(r, t), { op: "chartFont" });
      break;
    case 29:
      out = Object.assign(readFillTextItem(r, t), { op: "fillText" });
      break;
    case 30:
      out = { op: "textAlign", v: readAlign(r, t) };
      break;
    case 31:
      out = { op: "textBaseline", v: readBaseline(r, t) };
      break;
    case 32:
      out = { op: "imageSmoothing", v: r.bool() };
      break;
    case 33:
      out = { op: "beginPath" };
      break;
    case 34:
      out = Object.assign(readSpan(r, t), { op: "appendPath" });
      break;
    case 35:
      out = { op: "fill", v: readFillRule(r, t) };
      break;
    case 36:
      out = { op: "stroke" };
      break;
    case 37:
      out = { op: "clip", v: readFillRule(r, t) };
      break;
    case 38:
      out = Object.assign(readRect4(r, t), { op: "fillRect" });
      break;
    case 39:
      out = Object.assign(readRect4(r, t), { op: "strokeRect" });
      break;
    case 40:
      out = Object.assign(readRect4(r, t), { op: "clearRect" });
      break;
    case 41:
      out = Object.assign(readDrawImageItem(r, t), { op: "drawImage" });
      break;
    case 42:
      out = { op: "prepare", v: readImageSrc(r, t) };
      break;
    case 43:
      out = { op: "text", v: r.u32() };
      break;
    case 44:
      out = Object.assign(readLayerBeginItem(r, t), { op: "layerBegin" });
      break;
    case 45:
      out = Object.assign(readLayerEndItem(r, t), { op: "layerEnd" });
      break;
    case 46:
      out = { op: "drawLayer", v: r.u32() };
      break;
    case 47:
      out = { op: "releaseLayer", v: r.u32() };
      break;
    case 48:
      out = { op: "effect", v: r.u32() };
      break;
    case 49:
      out = { op: "slotBegin", v: r.u32() };
      break;
    case 50:
      out = { op: "slotEnd" };
      break;
    case 51:
      out = Object.assign(readMediaFrameItem(r, t), { op: "mediaFrame" });
      break;
    case 52:
      out = Object.assign(readSheetFontItem(r, t), { op: "sheetFont" });
      break;
    case 53:
      out = Object.assign(readGlyphRunItem(r, t), { op: "glyphRun" });
      break;
    case 54:
      out = Object.assign(readCellTextItem(r, t), { op: "cellText" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SItem`);
  }
  return out;
}
function readSheetFontItem(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_font;
  if (bitAt(bm, 0)) f_font = readFontRef(r, t);
  const f_italic = bitAt(bm, 1);
  let f_css;
  if (bitAt(bm, 2)) f_css = t.sym.list[r.ref(0, "sym")];
  const o = { italic: f_italic };
  if (f_font !== void 0) o.font = f_font;
  if (f_css !== void 0) o.css = f_css;
  return o;
}
function readCellTextItem(r, t) {
  void t;
  const bm = r.bitmap(7);
  const f_shift = r.u32();
  const f_x0 = r.i32();
  const f_cw = r.i32();
  const f_top = r.i32();
  const f_h = r.i32();
  const f_dx = r.i32();
  const f_dy = r.i32();
  const f_len = r.u32();
  const f_units = r.u32();
  let f_face;
  if (bitAt(bm, 0)) f_face = r.u32();
  const f_ppem = r.u32();
  const f_same_font = bitAt(bm, 1);
  const f_rel = bitAt(bm, 2);
  const f_italic = bitAt(bm, 3);
  const f_complex = bitAt(bm, 4);
  const f_mirrored = bitAt(bm, 5);
  let f_width;
  if (bitAt(bm, 6)) f_width = r.f64();
  const o = { shift: f_shift, x0: f_x0, cw: f_cw, top: f_top, h: f_h, dx: f_dx, dy: f_dy, len: f_len, units: f_units, ppem: f_ppem, sameFont: f_same_font, rel: f_rel, italic: f_italic, complex: f_complex, mirrored: f_mirrored };
  if (f_face !== void 0) o.face = f_face;
  if (f_width !== void 0) o.width = f_width;
  return o;
}
function readGlyphRunItem(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_text = readSpan(r, t);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_advances = readSpan(r, t);
  const f_min_x = r.f64();
  const f_max_x = r.f64();
  const f_width = r.f64();
  const f_complex = bitAt(bm, 0);
  const f_mirrored = bitAt(bm, 1);
  const o = { text: f_text, x: f_x, y: f_y, advances: f_advances, minX: f_min_x, maxX: f_max_x, width: f_width, complex: f_complex, mirrored: f_mirrored };
  return o;
}
function readTextShadow(r, t) {
  void t;
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_blur = r.f64();
  const f_dx = r.f64();
  const f_dy = r.f64();
  const o = { color: f_color, blur: f_blur, dx: f_dx, dy: f_dy };
  return o;
}
function readTextOutline(r, t) {
  void t;
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_width = r.f64();
  const o = { color: f_color, width: f_width };
  return o;
}
function readDecoration(r, t) {
  void t;
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_width = r.f64();
  const f_y = r.f64();
  const o = { color: f_color, width: f_width, y: f_y };
  return o;
}
function readTextRun(r, t) {
  void t;
  const bm = r.bitmap(10);
  const f_text = readSpan(r, t);
  const f_font = readFontRef(r, t);
  const f_x = r.f64();
  const f_y = r.f64();
  let f_laid_w;
  if (bitAt(bm, 0)) f_laid_w = r.f64();
  const f_fit_allowed = bitAt(bm, 1);
  const f_letter_spacing_px = r.f64();
  const f_kern = bitAt(bm, 2);
  const f_fill = readPaint(r, t);
  const f_bullet = bitAt(bm, 3);
  let f_alpha_mul;
  if (bitAt(bm, 4)) f_alpha_mul = r.f64();
  let f_shadow;
  if (bitAt(bm, 5)) f_shadow = readTextShadow(r, t);
  const f_fill_text = bitAt(bm, 6);
  let f_outline;
  if (bitAt(bm, 7)) f_outline = readTextOutline(r, t);
  let f_underline;
  if (bitAt(bm, 8)) f_underline = readDecoration(r, t);
  let f_strike;
  if (bitAt(bm, 9)) f_strike = readDecoration(r, t);
  const o = { text: f_text, font: f_font, x: f_x, y: f_y, fitAllowed: f_fit_allowed, letterSpacingPx: f_letter_spacing_px, kern: f_kern, fill: f_fill, bullet: f_bullet, fillText: f_fill_text };
  if (f_laid_w !== void 0) o.laidW = f_laid_w;
  if (f_alpha_mul !== void 0) o.alphaMul = f_alpha_mul;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_outline !== void 0) o.outline = f_outline;
  if (f_underline !== void 0) o.underline = f_underline;
  if (f_strike !== void 0) o.strike = f_strike;
  return o;
}
function readEffect(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readBevelEffect(r, t), { kind: "bevel" });
      break;
    case 1:
      out = Object.assign(readWarpEffect(r, t), { kind: "warp" });
      break;
    case 2:
      out = Object.assign(readMetafileRopEffect(r, t), { kind: "metafileRop" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Effect`);
  }
  return out;
}
function readBevelEffect(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_path = readSpan(r, t);
  const f_rule = readFillRule(r, t);
  const f_bx = readRect4(r, t);
  const f_w = r.f64();
  const f_h = r.f64();
  const f_scale = r.f64();
  let f_prst;
  if (bitAt(bm, 0)) f_prst = t.sym.list[r.ref(0, "sym")];
  let f_rig;
  if (bitAt(bm, 1)) f_rig = t.sym.list[r.ref(0, "sym")];
  let f_mat;
  if (bitAt(bm, 2)) f_mat = t.sym.list[r.ref(0, "sym")];
  let f_dir;
  if (bitAt(bm, 3)) f_dir = t.sym.list[r.ref(0, "sym")];
  const o = { path: f_path, rule: f_rule, bx: f_bx, w: f_w, h: f_h, scale: f_scale };
  if (f_prst !== void 0) o.prst = f_prst;
  if (f_rig !== void 0) o.rig = f_rig;
  if (f_mat !== void 0) o.mat = f_mat;
  if (f_dir !== void 0) o.dir = f_dir;
  return o;
}
function readWarpEffect(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_prst = t.sym.list[r.ref(0, "sym")];
  let f_adj;
  if (bitAt(bm, 0)) f_adj = r.list(64, () => r.f64());
  const f_from_word_art = bitAt(bm, 1);
  const f_bx = readRect4(r, t);
  const f_px_per_pt = r.f64();
  const f_lines = r.list(152, () => readWarpLine(r, t));
  let f_shadow;
  if (bitAt(bm, 2)) f_shadow = readTextShadow(r, t);
  let f_tile;
  if (bitAt(bm, 3)) f_tile = readWarpTile(r, t);
  const o = { prst: f_prst, fromWordArt: f_from_word_art, bx: f_bx, pxPerPt: f_px_per_pt, lines: f_lines };
  if (f_adj !== void 0) o.adj = f_adj;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_tile !== void 0) o.tile = f_tile;
  return o;
}
function readWarpTile(r, t) {
  void t;
  const f_image = readImageSrc(r, t);
  const f_tile = readTileDef(r, t);
  const o = { image: f_image, tile: f_tile };
  return o;
}
function readWarpLine(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_runs = r.list(160, () => readWarpRun(r, t));
  const f_baseline = r.f64();
  const f_size_pt = r.f64();
  let f_height;
  if (bitAt(bm, 0)) f_height = r.f64();
  let f_ln_pct;
  if (bitAt(bm, 1)) f_ln_pct = r.f64();
  const f_align = t.sym.list[r.ref(0, "sym")];
  let f_trailing;
  if (bitAt(bm, 2)) f_trailing = r.f64();
  const o = { runs: f_runs, baseline: f_baseline, sizePt: f_size_pt, align: f_align };
  if (f_height !== void 0) o.height = f_height;
  if (f_ln_pct !== void 0) o.lnPct = f_ln_pct;
  if (f_trailing !== void 0) o.trailing = f_trailing;
  return o;
}
function readWarpFont(r, t) {
  void t;
  const f_face = r.ref(1, "faces");
  const f_size_pt = r.f64();
  const o = { face: f_face, sizePt: f_size_pt };
  return o;
}
function readWarpPattern(r, t) {
  void t;
  const f_prst = t.sym.list[r.ref(0, "sym")];
  const f_fg = t.sym.list[r.ref(0, "sym")];
  const f_bg = t.sym.list[r.ref(0, "sym")];
  const o = { prst: f_prst, fg: f_fg, bg: f_bg };
  return o;
}
function readWarpStroke(r, t) {
  void t;
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_width = r.f64();
  const o = { color: f_color, width: f_width };
  return o;
}
var WARP_PAINT_KIND_TAGS = ["linear", "radial", "path", "image"];
var WARP_PAINT_KIND_INDEX = new Map(WARP_PAINT_KIND_TAGS.map((s, i) => [s, i]));
function readWarpPaintKind(r, t) {
  void t;
  return WARP_PAINT_KIND_TAGS[r.tag("WarpPaintKind", WARP_PAINT_KIND_TAGS.length)];
}
function readWarpPaint(r, t) {
  void t;
  const bm = r.bitmap(7);
  const f_kind = readWarpPaintKind(r, t);
  let f_angle;
  if (bitAt(bm, 0)) f_angle = r.f64();
  const f_scaled = bitAt(bm, 1);
  const f_stops = r.list(72, () => readStop(r, t));
  let f_path;
  if (bitAt(bm, 2)) f_path = t.sym.list[r.ref(0, "sym")];
  let f_fill_to;
  if (bitAt(bm, 3)) f_fill_to = readEdges(r, t);
  const f_raw = r.list(136, () => readRawStop(r, t));
  let f_image;
  if (bitAt(bm, 4)) f_image = readImageSrc(r, t);
  let f_tile;
  if (bitAt(bm, 5)) f_tile = readTileParams(r, t);
  let f_fill_rect;
  if (bitAt(bm, 6)) f_fill_rect = readEdges(r, t);
  const o = { kind: f_kind, scaled: f_scaled, stops: f_stops, raw: f_raw };
  if (f_angle !== void 0) o.angle = f_angle;
  if (f_path !== void 0) o.path = f_path;
  if (f_fill_to !== void 0) o.fillTo = f_fill_to;
  if (f_image !== void 0) o.image = f_image;
  if (f_tile !== void 0) o.tile = f_tile;
  if (f_fill_rect !== void 0) o.fillRect = f_fill_rect;
  return o;
}
function readRawStop(r, t) {
  void t;
  const f_pos = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const o = { pos: f_pos, color: f_color, alpha: f_alpha };
  return o;
}
function readWarpRun(r, t) {
  void t;
  const bm = r.bitmap(5);
  const f_text = r.utf16();
  const f_font = readWarpFont(r, t);
  const f_x = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  let f_stroke;
  if (bitAt(bm, 0)) f_stroke = readWarpStroke(r, t);
  let f_pattern;
  if (bitAt(bm, 1)) f_pattern = readWarpPattern(r, t);
  let f_spc;
  if (bitAt(bm, 2)) f_spc = r.f64();
  let f_paint;
  if (bitAt(bm, 3)) f_paint = readWarpPaint(r, t);
  let f_alpha;
  if (bitAt(bm, 4)) f_alpha = r.f64();
  const o = { text: f_text, font: f_font, x: f_x, color: f_color };
  if (f_stroke !== void 0) o.stroke = f_stroke;
  if (f_pattern !== void 0) o.pattern = f_pattern;
  if (f_spc !== void 0) o.spc = f_spc;
  if (f_paint !== void 0) o.paint = f_paint;
  if (f_alpha !== void 0) o.alpha = f_alpha;
  return o;
}
function readMetafileRopEffect(r, t) {
  void t;
  const f_rop = r.u32();
  const f_rect = readRect4(r, t);
  const f_operand = r.ref(4, "bitmaps");
  const o = { rop: f_rop, rect: f_rect, operand: f_operand };
  return o;
}
var SLOT_KIND_TAGS = ["shape", "background", "paragraph", "unit", "chartPart", "media", "unitGate", "boundsPass"];
var SLOT_KIND_INDEX = new Map(SLOT_KIND_TAGS.map((s, i) => [s, i]));
function readSlotKind(r, t) {
  void t;
  return SLOT_KIND_TAGS[r.tag("SlotKind", SLOT_KIND_TAGS.length)];
}
function readSlotDef(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = readSlotKind(r, t);
  const f_shape = r.u32();
  const f_index = r.u32();
  const f_base = readRect4(r, t);
  const f_bx = readRect4(r, t);
  const f_base_rot_rad = r.f64();
  const f_words = bitAt(bm, 0);
  const o = { kind: f_kind, shape: f_shape, index: f_index, base: f_base, bx: f_bx, baseRotRad: f_base_rot_rad, words: f_words };
  return o;
}
function newTables() {
  return { generation: void 0, sym: new SymTable(), faces: [], media: [], derived: [], bitmaps: [] };
}
function tableLens(t) {
  return [t.sym.length, t.faces.length, t.media.length, t.derived.length, t.bitmaps.length];
}
function decodeSlidesList(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_SLIDES_LIST) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SLIDES_LIST}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation, sym: tables.sym, faces: tables.faces, media: tables.media, derived: tables.derived, bitmaps: tables.bitmaps } : void 0;
  if (reset) Object.assign(tables, newTables());
  const lens = tableLens(tables);
  try {
    const n_sym = r.tableHeader(0, "sym", tables.sym.length, 8);
    const n_faces = r.tableHeader(1, "faces", tables.faces.length, 16);
    const n_media = r.tableHeader(2, "media", tables.media.length, 32);
    const n_derived = r.tableHeader(3, "derived", tables.derived.length, 16);
    const n_bitmaps = r.tableHeader(4, "bitmaps", tables.bitmaps.length, 24);
    for (let i = 0; i < n_sym; i++) tables.sym.push(r.utf16());
    for (let i = 0; i < n_faces; i++) tables.faces.push(readFaceKey(r, tables));
    for (let i = 0; i < n_media; i++) tables.media.push(readMedia(r, tables));
    for (let i = 0; i < n_derived; i++) tables.derived.push(readDerived(r, tables));
    for (let i = 0; i < n_bitmaps; i++) tables.bitmaps.push(readBitmap(r, tables));
    const msg = readSlidesList(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    } else {
      tables.sym.truncate(lens[0]);
      tables.faces.length = lens[1];
      tables.media.length = lens[2];
      tables.derived.length = lens[3];
      tables.bitmaps.length = lens[4];
    }
    throw e;
  }
}

// ../../../core/crates/uo-wasm/js/slides-reveal.ts
function hash01(a, b) {
  let h = a * 374761393 + b * 668265263 | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function parseFilter(filter) {
  const m = /^([a-zA-Z]+)(?:\(([^)]*)\))?$/.exec(filter.trim());
  return m ? [m[1].toLowerCase(), (m[2] ?? "").trim()] : [filter.toLowerCase(), ""];
}
var WIPE_SOFT = 0.14;
function softRevealFilter(filter) {
  return parseFilter(filter)[0] === "wipe";
}
function applySoftReveal(ctx, filter, q, x, y, w, h) {
  q = Math.max(0, Math.min(1, q));
  const arg = parseFilter(filter)[1];
  const vertical = arg === "down" || arg === "up";
  const b = Math.max(1e-3, WIPE_SOFT * (vertical ? h : w));
  const travel = q * ((vertical ? h : w) + b);
  let g;
  if (arg === "down") {
    const f = y + h - travel;
    g = ctx.createLinearGradient(0, f, 0, f + b);
  } else if (arg === "up") {
    const f = y + travel;
    g = ctx.createLinearGradient(0, f, 0, f - b);
  } else if (arg === "left") {
    const f = x + travel;
    g = ctx.createLinearGradient(f, 0, f - b, 0);
  } else {
    const f = x + w - travel;
    g = ctx.createLinearGradient(f, 0, f + b, 0);
  }
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,1)");
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.globalAlpha = 1;
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
function sector(ctx, cx, cy, r, a0, a1) {
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, a0 - Math.PI / 2, a1 - Math.PI / 2, false);
  ctx.closePath();
}
function applyReveal(ctx, filter, q, x, y, w, h) {
  q = Math.max(0, Math.min(1, q));
  if (q >= 1) return 1;
  const [name, arg] = parseFilter(filter);
  if (name === "fade") return q;
  if (q <= 0) {
    ctx.beginPath();
    ctx.rect(x, y, 0, 0);
    ctx.clip();
    return 1;
  }
  const cx = x + w / 2, cy = y + h / 2;
  ctx.beginPath();
  switch (name) {
    case "wipe": {
      if (arg === "down") ctx.rect(x, y + h * (1 - q), w, h * q);
      else if (arg === "up") ctx.rect(x, y, w, h * q);
      else if (arg === "left") ctx.rect(x, y, w * q, h);
      else ctx.rect(x + w * (1 - q), y, w * q, h);
      break;
    }
    case "barn": {
      const vertical = arg.includes("Vertical");
      const inward = arg.startsWith("in");
      if (vertical) {
        if (inward) {
          ctx.rect(x, y, w * q / 2, h);
          ctx.rect(x + w - w * q / 2, y, w * q / 2, h);
        } else ctx.rect(cx - w * q / 2, y, w * q, h);
      } else if (inward) {
        ctx.rect(x, y, w, h * q / 2);
        ctx.rect(x, y + h - h * q / 2, w, h * q / 2);
      } else ctx.rect(x, cy - h * q / 2, w, h * q);
      break;
    }
    case "blinds": {
      const n = 6;
      if (arg === "vertical") {
        const bw = w / n;
        for (let i = 0; i < n; i++) ctx.rect(x + i * bw, y, bw * q, h);
      } else {
        const bh = h / n;
        for (let i = 0; i < n; i++) ctx.rect(x, y + i * bh, w, bh * q);
      }
      break;
    }
    case "box": {
      if (arg === "in") {
        const iw = w * (1 - q), ih = h * (1 - q);
        ctx.rect(x, y, w, h);
        ctx.rect(cx + iw / 2, cy - ih / 2, -iw, ih);
      } else ctx.rect(cx - w * q / 2, cy - h * q / 2, w * q, h * q);
      break;
    }
    case "circle": {
      const R = Math.hypot(w, h) / 2;
      if (arg === "in") {
        ctx.rect(x, y, w, h);
        ctx.moveTo(cx + R * (1 - q), cy);
        ctx.arc(cx, cy, R * (1 - q), 0, Math.PI * 2, true);
      } else ctx.arc(cx, cy, R * q, 0, Math.PI * 2);
      break;
    }
    case "diamond": {
      const dx = w * q, dy = h * q;
      if (arg === "in") {
        const ix = w * (1 - q), iy = h * (1 - q);
        ctx.rect(x, y, w, h);
        ctx.moveTo(cx, cy - iy);
        ctx.lineTo(cx - ix, cy);
        ctx.lineTo(cx, cy + iy);
        ctx.lineTo(cx + ix, cy);
        ctx.closePath();
      } else {
        ctx.moveTo(cx, cy - dy);
        ctx.lineTo(cx + dx, cy);
        ctx.lineTo(cx, cy + dy);
        ctx.lineTo(cx - dx, cy);
        ctx.closePath();
      }
      break;
    }
    case "plus": {
      if (arg === "in") {
        const aw = w / 2 * (1 - q), ah = h / 2 * (1 - q);
        ctx.rect(x, y, w, h);
        ctx.moveTo(cx - aw, y);
        ctx.lineTo(cx - aw, cy - ah);
        ctx.lineTo(x, cy - ah);
        ctx.lineTo(x, cy + ah);
        ctx.lineTo(cx - aw, cy + ah);
        ctx.lineTo(cx - aw, y + h);
        ctx.lineTo(cx + aw, y + h);
        ctx.lineTo(cx + aw, cy + ah);
        ctx.lineTo(x + w, cy + ah);
        ctx.lineTo(x + w, cy - ah);
        ctx.lineTo(cx + aw, cy - ah);
        ctx.lineTo(cx + aw, y);
        ctx.closePath();
      } else {
        const aw = w / 2 * q, ah = h / 2 * q;
        ctx.rect(cx - aw, y, aw * 2, h);
        ctx.rect(x, cy - ah, w, ah * 2);
      }
      break;
    }
    case "checkerboard": {
      const cols = 8, rows = 8;
      const cw = w / cols, ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const odd = (r + c) % 2;
          const f = Math.max(0, Math.min(1, q * 2 - odd));
          if (f <= 0) continue;
          if (arg === "down") ctx.rect(x + c * cw, y + r * ch, cw, ch * f);
          else ctx.rect(x + c * cw, y + r * ch, cw * f, ch);
        }
      }
      break;
    }
    case "dissolve": {
      const cols = Math.max(24, Math.round(w / 8)), rows = Math.max(1, Math.round(cols * h / Math.max(1, w)));
      const cw = w / cols, ch = h / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (hash01(c, r) < q) ctx.rect(x + c * cw, y + r * ch, cw + 0.5, ch + 0.5);
      break;
    }
    case "randombar": {
      const n = 64;
      if (arg === "vertical") {
        const bw = w / n;
        for (let i = 0; i < n; i++) if (hash01(i, 7) < q) ctx.rect(x + i * bw, y, bw + 0.5, h);
      } else {
        const bh = h / n;
        for (let i = 0; i < n; i++) if (hash01(i, 3) < q) ctx.rect(x, y + i * bh, w, bh + 0.5);
      }
      break;
    }
    case "strips": {
      const steps = 16;
      const fromRight = arg.includes("Left"), fromTop = arg.startsWith("down");
      const cw = w / steps, ch = h / steps;
      for (let r = 0; r < steps; r++) {
        for (let c = 0; c < steps; c++) {
          const u = fromRight ? steps - 1 - c : c;
          const v = fromTop ? r : steps - 1 - r;
          if ((u + v) / (2 * steps - 2) <= q) ctx.rect(x + c * cw, y + r * ch, cw + 0.5, ch + 0.5);
        }
      }
      break;
    }
    case "wedge": {
      const R = Math.hypot(w, h);
      sector(ctx, cx, cy, R, 2 * Math.PI - Math.PI * q, 2 * Math.PI);
      sector(ctx, cx, cy, R, 0, Math.PI * q);
      break;
    }
    case "wheel": {
      const n = Math.max(1, parseInt(arg, 10) || 1);
      const R = Math.hypot(w, h);
      const span = 2 * Math.PI / n;
      for (let i = 0; i < n; i++) sector(ctx, cx, cy, R, i * span, i * span + span * q);
      break;
    }
    case "slide": {
      ctx.rect(x, y, w, h);
      ctx.clip();
      const off = 1 - q;
      if (arg === "fromBottom") ctx.translate(0, h * off);
      else if (arg === "fromTop") ctx.translate(0, -h * off);
      else if (arg === "fromLeft") ctx.translate(-w * off, 0);
      else ctx.translate(w * off, 0);
      return 1;
    }
    default:
      return q;
  }
  ctx.clip();
  return 1;
}

// ../../../core/crates/uo-wasm/js/slides-effects.ts
function toTsFx(fx) {
  const o = {};
  if (fx.duotone) o.duotone = [fx.duotone.first, fx.duotone.second];
  if (fx.gray) o.gray = true;
  if (fx.biLevel !== void 0) o.biLevel = fx.biLevel;
  if (fx.bright !== void 0) o.bright = fx.bright;
  if (fx.contrast !== void 0) o.contrast = fx.contrast;
  if (fx.clrChange) o.clrChange = { from: fx.clrChange.from, to: fx.clrChange.to, toAlpha: fx.clrChange.toAlpha };
  return o;
}
function imgW(img) {
  const vw = img.videoWidth;
  if (typeof vw === "number" && vw > 0) return vw;
  return typeof img.naturalWidth === "number" && img.naturalWidth > 0 ? img.naturalWidth : typeof img.width === "number" ? img.width : 0;
}
function imgH(img) {
  const vh = img.videoHeight;
  if (typeof vh === "number" && vh > 0) return vh;
  return typeof img.naturalHeight === "number" && img.naturalHeight > 0 ? img.naturalHeight : typeof img.height === "number" ? img.height : 0;
}
function scratchCanvas(w, h) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const doc = globalThis.document;
  if (!doc) return void 0;
  const c = doc.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
var fxCache = /* @__PURE__ */ new WeakMap();
var hexRgb = (h) => {
  const n = parseInt(h.replace("#", ""), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
};
var u8 = (v) => {
  if (!(v > 0)) return 0;
  if (v >= 255) return 255;
  const f = Math.floor(v), d = v - f;
  return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1;
};
function fxImage(img, fx, scratch) {
  if (!fx || !(fx.duotone || fx.gray || fx.biLevel !== void 0 || fx.bright || fx.contrast || fx.clrChange)) return img;
  const key = JSON.stringify([fx.duotone, fx.gray, fx.biLevel, fx.bright, fx.contrast, fx.clrChange]);
  let m = fxCache.get(img);
  if (!m) {
    m = /* @__PURE__ */ new Map();
    fxCache.set(img, m);
  }
  const hit = m.get(key);
  if (hit) return hit;
  const w = imgW(img), h = imgH(img);
  const cv = w > 0 && h > 0 ? scratch(w, h) : void 0;
  const c2 = cv?.getContext("2d");
  if (!cv || !c2) return img;
  try {
    c2.drawImage(img, 0, 0, w, h);
    const id = c2.getImageData(0, 0, w, h);
    const d = id.data;
    const from = fx.clrChange ? hexRgb(fx.clrChange.from) : void 0;
    const to = fx.clrChange ? hexRgb(fx.clrChange.to) : void 0;
    const d0 = fx.duotone ? hexRgb(fx.duotone[0]) : void 0, d1 = fx.duotone ? hexRgb(fx.duotone[1]) : void 0;
    const b = fx.bright ?? 0, c = fx.contrast ?? 0;
    const k = c >= 0 ? 1 / Math.max(1e-4, 1 - c) : 1 + c;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], bl = d[i + 2];
      if (from && to && Math.abs(r - from[0]) <= 2 && Math.abs(g - from[1]) <= 2 && Math.abs(bl - from[2]) <= 2) {
        d[i] = to[0];
        d[i + 1] = to[1];
        d[i + 2] = to[2];
        d[i + 3] = Math.round(d[i + 3] * fx.clrChange.toAlpha);
        continue;
      }
      if (b || c) {
        const adj = (v) => ((v / 255 - 0.5) * k + 0.5 + b * (1 + k) / 2) * 255;
        r = adj(r);
        g = adj(g);
        bl = adj(bl);
      }
      const y = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255;
      if (fx.biLevel !== void 0) {
        r = g = bl = y >= fx.biLevel ? 255 : 0;
      } else if (d0 && d1) {
        r = d0[0] + (d1[0] - d0[0]) * y;
        g = d0[1] + (d1[1] - d0[1]) * y;
        bl = d0[2] + (d1[2] - d0[2]) * y;
      } else if (fx.gray) {
        r = g = bl = y * 255;
      }
      d[i] = u8(r);
      d[i + 1] = u8(g);
      d[i + 2] = u8(bl);
    }
    c2.putImageData(id, 0, 0);
  } catch {
    return img;
  }
  const out = cv;
  m.set(key, out);
  return out;
}
function replayPath(ctx, ops) {
  for (const p of ops) {
    switch (p.op) {
      case "moveTo":
        ctx.moveTo(p.x, p.y);
        break;
      case "lineTo":
        ctx.lineTo(p.x, p.y);
        break;
      case "bezierTo":
        ctx.bezierCurveTo(p.x1, p.y1, p.x2, p.y2, p.x, p.y);
        break;
      case "quadTo":
        ctx.quadraticCurveTo(p.x1, p.y1, p.x, p.y);
        break;
      case "arc":
        ctx.arc(p.cx, p.cy, p.r, p.a0, p.a1, !!p.ccw);
        break;
      case "arcTo":
        ctx.arcTo(p.x1, p.y1, p.x2, p.y2, p.r);
        break;
      case "ellipse":
        ctx.ellipse(p.x, p.y, p.rx, p.ry, p.rot, p.a0, p.a1, !!p.ccw);
        break;
      case "rect":
        ctx.rect(p.x, p.y, p.w, p.h);
        break;
      case "close":
        ctx.closePath();
        break;
      // the chart engine's rounded frame (C-6): one radius
      case "roundRect":
        ctx.roundRect(p.x, p.y, p.w, p.h, p.r);
        break;
    }
  }
}
var SRGB_LIN = new Float32Array(256).map((_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
var LIN_SRGB = new Uint8ClampedArray(4096).map((_, i) => {
  const v = i / 4095;
  return Math.round(255 * (v <= 31308e-7 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
});
function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}
function applyBevel(ctx, e, ops, scratch, light) {
  const b = { w: e.w, h: e.h, prst: e.prst, rig: e.rig, dir: e.dir, mat: e.mat };
  const { x, y, w, h } = e.bx;
  const scale = e.scale;
  const tab = light.lightTable(b.rig, b.mat);
  if (!tab) return;
  const M = ctx.getTransform();
  const kpx = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1;
  const bw = b.w * scale * kpx;
  const hw = b.h / b.w;
  const cv = ctx.canvas;
  if (!cv || !(bw > 0.5)) return;
  const pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px2, py]) => [M.a * px2 + M.c * py + M.e, M.b * px2 + M.d * py + M.f]);
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))) - 1), y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))) - 1);
  const x1 = Math.min(cv.width, Math.ceil(Math.max(...pts.map((p) => p[0]))) + 1), y1 = Math.min(cv.height, Math.ceil(Math.max(...pts.map((p) => p[1]))) + 1);
  const W = x1 - x0, H = y1 - y0;
  if (W <= 2 || H <= 2 || W * H > 6e6) return;
  const mc = scratch(W, H);
  const m2 = mc?.getContext("2d");
  if (!m2) return;
  m2.setTransform(M.a, M.b, M.c, M.d, M.e - x0, M.f - y0);
  m2.beginPath();
  replayPath(m2, ops);
  m2.fillStyle = "#fff";
  m2.fill(e.rule);
  const mask = m2.getImageData(0, 0, W, H).data;
  const N = Math.max(W, H) + 2, f = new Float64Array(N), dd = new Float64Array(N), vv = new Int32Array(N), zz = new Float64Array(N + 1);
  const D2 = new Float64Array(W * H);
  const INF = 1e20;
  for (let c = 0; c < W; c++) {
    f[0] = 0;
    for (let r = 0; r < H; r++) f[r + 1] = mask[(r * W + c) * 4 + 3] > 127 ? INF : 0;
    f[H + 1] = 0;
    edt1d(f, H + 2, dd, vv, zz);
    for (let r = 0; r < H; r++) D2[r * W + c] = dd[r + 1];
  }
  const dist = new Float32Array(W * H);
  for (let r = 0; r < H; r++) {
    f[0] = 0;
    for (let c = 0; c < W; c++) f[c + 1] = D2[r * W + c];
    f[W + 1] = 0;
    edt1d(f, W + 2, dd, vv, zz);
    for (let c = 0; c < W; c++) dist[r * W + c] = Math.sqrt(dd[c + 1]);
  }
  const img = ctx.getImageData(x0, y0, W, H), px = img.data;
  const L = new Float32Array(4), face = new Float32Array(4);
  light.lightFace(tab, face);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = r * W + c, a = mask[i * 4 + 3] / 255;
    if (a <= 0) continue;
    const d = dist[i];
    let lt = face;
    if (d < bw) {
      const dl = c > 0 ? dist[i - 1] : 0, dr = c < W - 1 ? dist[i + 1] : 0, du = r > 0 ? dist[i - W] : 0, dn = r < H - 1 ? dist[i + W] : 0;
      const gx = dl - dr, gy = du - dn;
      const th = Math.atan2(gy, gx) * 180 / Math.PI;
      const ph = light.bevelPhi(b.prst, d / bw, hw);
      light.lightAt(tab, b.dir, ph < 0 ? th + 180 : th, Math.abs(ph), L);
      lt = L;
    }
    const o = i * 4;
    for (let k = 0; k < 3; k++) {
      const v = SRGB_LIN[px[o + k]] * lt[k] + lt[3];
      const nv = LIN_SRGB[Math.max(0, Math.min(4095, Math.round(v * 4095)))];
      px[o + k] = a >= 1 ? nv : Math.round(px[o + k] + (nv - px[o + k]) * a);
    }
  }
  ctx.putImageData(img, x0, y0);
}
function xorRect(ctx, rgb, x0, y0, x1, y1, clipped) {
  if (clipped || typeof ctx.getImageData !== "function") return false;
  const t = ctx.getTransform();
  if (t.b || t.c) return false;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const X0 = Math.max(0, Math.round(Math.min(x0 * t.a, x1 * t.a) + t.e)), X1 = Math.min(W, Math.round(Math.max(x0 * t.a, x1 * t.a) + t.e));
  const Y0 = Math.max(0, Math.round(Math.min(y0 * t.d, y1 * t.d) + t.f)), Y1 = Math.min(H, Math.round(Math.max(y0 * t.d, y1 * t.d) + t.f));
  if (X1 <= X0 || Y1 <= Y0) return true;
  const [r, g, b] = rgb;
  const img = ctx.getImageData(X0, Y0, X1 - X0, Y1 - Y0), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i] ^ r;
    d[i + 1] = d[i + 1] ^ g;
    d[i + 2] = d[i + 2] ^ b;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, X0, Y0);
  return true;
}
var TILE_ALIGN = {
  tl: [0, 0],
  t: [0.5, 0],
  tr: [1, 0],
  l: [0, 0.5],
  ctr: [0.5, 0.5],
  r: [1, 0.5],
  bl: [0, 1],
  b: [0.5, 1],
  br: [1, 1]
};
var flipCache = /* @__PURE__ */ new WeakMap();
function flippedTile(src, w, h, flip) {
  if (typeof OffscreenCanvas === "undefined") return src;
  let cache = flipCache.get(src);
  if (!cache) flipCache.set(src, cache = /* @__PURE__ */ new Map());
  const key = `${flip}|${w}|${h}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fx = flip !== "y", fy = flip !== "x";
  const cv = new OffscreenCanvas(w * (fx ? 2 : 1), h * (fy ? 2 : 1));
  const g = cv.getContext("2d");
  if (!g) return src;
  for (const [ix, iy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    if (ix && !fx || iy && !fy) continue;
    g.save();
    g.translate(ix ? 2 * w : 0, iy ? 2 * h : 0);
    g.scale(ix ? -1 : 1, iy ? -1 : 1);
    g.drawImage(src, 0, 0, w, h);
    g.restore();
  }
  cache.set(key, cv);
  return cv;
}
function tilePattern(ctx, src, iw, ih, natW, natH, t, box) {
  if (!(iw > 0 && ih > 0)) return null;
  const pat = ctx.createPattern(t.flip ? flippedTile(src, iw, ih, t.flip) : src, "repeat");
  if (!pat) return null;
  let tw = natW * t.sx, th = natH * t.sy;
  const d = typeof ctx.getTransform === "function" ? ctx.getTransform() : void 0;
  const kx = d ? Math.hypot(d.a, d.b) || 1 : 1, ky = d ? Math.hypot(d.c, d.d) || 1 : 1;
  if (tw * kx < iw) tw = Math.max(1, Math.round(tw * kx)) / kx;
  if (th * ky < ih) th = Math.max(1, Math.round(th * ky)) / ky;
  const [ah, av] = TILE_ALIGN[t.algn ?? "tl"] ?? [0, 0];
  if (typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined") {
    pat.setTransform(new DOMMatrix([tw / iw, 0, 0, th / ih, box.x + (box.w - tw) * ah + t.tx, box.y + (box.h - th) * av + t.ty]));
  }
  return pat;
}
function normCdf(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
var SIGMA0 = normCdf(-2);
function sigmaT(u) {
  return (normCdf((u - 0.5) / 0.25) - SIGMA0) / (1 - 2 * SIGMA0);
}
function gradMode(stops) {
  const n = stops.length;
  if (n < 2 || stops[0].pos > 0 || stops[n - 1].pos < 1) return "srgb";
  if (n === 2) return "sigma";
  if (n === 3 && stops[0].color.toLowerCase() === stops[2].color.toLowerCase() && (stops[0].alpha ?? 1) === (stops[2].alpha ?? 1)) return "sym";
  return "srgb";
}
function pathGradient(ctx, scratch, cache, path, fillTo, rawStops, x, y, w, h) {
  const stops = rawStops.map((s) => ({ pos: Math.max(0, Math.min(1, s.pos)), rgb: hexRgb(s.color), a: s.alpha ?? 1 }));
  if (stops.length < 2 || !(w > 0) || !(h > 0)) return null;
  const ft = fillTo ?? { l: 0.5, t: 0.5, r: 0.5, b: 0.5 };
  const k = 192 / Math.max(w, h);
  const gw = Math.max(2, Math.round(w * k)), gh = Math.max(2, Math.round(h * k));
  const key = JSON.stringify([path, ft, gw, gh, rawStops]);
  let img = cache.get(key);
  if (!img) {
    const cv = scratch(gw, gh);
    const c2 = cv?.getContext("2d");
    if (!cv || !c2) return null;
    const id = c2.createImageData(gw, gh);
    const fl = ft.l * gw, fT = ft.t * gh;
    const fr = Math.max(fl, gw - ft.r * gw), fb = Math.max(fT, gh - ft.b * gh);
    const circle = path === "circle";
    const Fx = (fl + fr) / 2, Fy = (fT + fb) / 2, Ex = gw / 2 - Fx, Ey = gh / 2 - Fy;
    const R = Math.hypot(gw, gh) / 2, qa = Ex * Ex + Ey * Ey - R * R;
    const tCircle = (px, py) => {
      const dx = px - Fx, dy = py - Fy, bq = dx * Ex + dy * Ey, c = dx * dx + dy * dy;
      if (Math.abs(qa) < 1e-9) return bq > 0 ? c / (2 * bq) : 1;
      const disc = bq * bq - qa * c;
      if (disc < 0) return 1;
      return Math.max(0, (bq - Math.sqrt(disc)) / qa);
    };
    const lin = (v) => Math.pow(v / 255, 2.2);
    const srgb = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2) * 255;
    const mode = gradMode(rawStops);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const px = i + 0.5, py = j + 0.5;
      let t;
      if (circle) t = tCircle(px, py);
      else {
        const tx = px < fl ? (fl - px) / (fl || 1) : px > fr ? (px - fr) / (gw - fr || 1) : 0;
        const ty = py < fT ? (fT - py) / (fT || 1) : py > fb ? (py - fb) / (gh - fb || 1) : 0;
        t = Math.max(tx, ty);
      }
      t = Math.max(0, Math.min(1, t));
      let a = stops[0], b = stops[stops.length - 1];
      for (let s = 0; s + 1 < stops.length; s++) if (t >= stops[s].pos && t <= stops[s + 1].pos) {
        a = stops[s];
        b = stops[s + 1];
        break;
      }
      let u = t <= a.pos ? 0 : t >= b.pos ? 1 : (t - a.pos) / (b.pos - a.pos || 1);
      const o = (j * gw + i) * 4;
      if (mode === "srgb") for (let c = 0; c < 3; c++) id.data[o + c] = u8(a.rgb[c] * (1 - u) + b.rgb[c] * u);
      else {
        if (mode === "sigma") u = sigmaT(u);
        for (let c = 0; c < 3; c++) id.data[o + c] = u8(srgb(lin(a.rgb[c]) * (1 - u) + lin(b.rgb[c]) * u));
      }
      id.data[o + 3] = Math.round((a.a * (1 - u) + b.a * u) * 255);
    }
    c2.putImageData(id, 0, 0);
    img = cv;
    if (cache.size > 64) cache.clear();
    cache.set(key, img);
  }
  const pat = ctx.createPattern(img, "no-repeat");
  if (!pat) return null;
  if (typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined") {
    pat.setTransform(new DOMMatrix([w / gw, 0, 0, h / gh, x, y]));
  }
  return pat;
}

// ../../../core/crates/uo-wasm/js/meta-player.ts
var Reader2 = class {
  p = 0;
  dv;
  b;
  constructor(b) {
    this.b = b;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8() {
    return this.b[this.p++];
  }
  u32() {
    const v = this.dv.getUint32(this.p, true);
    this.p += 4;
    return v;
  }
  f64() {
    const v = this.dv.getFloat64(this.p, true);
    this.p += 8;
    return v;
  }
  /** a JS string of UTF-16 code units (a lone surrogate survives) */
  str() {
    const n = this.u32();
    let s = "";
    for (let i = 0; i < n; i += 4096) {
      const m = Math.min(4096, n - i);
      const units = new Array(m);
      for (let k = 0; k < m; k++) units[k] = this.dv.getUint16(this.p + (i + k) * 2, true);
      s += String.fromCharCode(...units);
    }
    this.p += n * 2;
    return s;
  }
  f64s(n) {
    const a = [];
    for (let i = 0; i < n; i++) a.push(this.f64());
    return a;
  }
};
var COMP = ["source-over", "difference", "multiply", "lighten"];
var CAP = ["butt", "round", "square"];
var JOIN = ["round", "bevel", "miter"];
var RULE = ["nonzero", "evenodd"];
function recipeInfo(bytes) {
  if (bytes.length < 14 || bytes[0] !== 85 || bytes[1] !== 79 || bytes[2] !== 77 || bytes[3] !== 70 || bytes[4] !== 1) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: dv.getUint32(5, true), h: dv.getUint32(9, true), truncated: bytes[13] !== 0 };
}
function decodeFxRecipe(bytes) {
  if (bytes.length < 19 || bytes[0] !== 85 || bytes[1] !== 79 || bytes[2] !== 77 || bytes[3] !== 70 || bytes[4] !== 2) return null;
  const r = new Reader2(bytes);
  r.p = 14;
  const base = r.u32();
  const mask = r.u8();
  const fx = {};
  if (mask & 1) fx.duotone = [r.str(), r.str()];
  if (mask & 2) fx.gray = true;
  if (mask & 4) fx.biLevel = r.f64();
  if (mask & 8) fx.bright = r.f64();
  if (mask & 16) fx.contrast = r.f64();
  if (mask & 32) {
    const from = r.str(), to = r.str();
    fx.clrChange = { from, to, toAlpha: r.f64() };
  }
  return { base, fx };
}
function replayRecipe(bytes, env) {
  const info = recipeInfo(bytes);
  if (!info) return null;
  const r = new Reader2(bytes);
  r.p = 14;
  const nBlobs = r.u32();
  const blobs = [];
  for (let i = 0; i < nBlobs; i++) {
    const n = r.u32();
    blobs.push(bytes.subarray(r.p, r.p + n));
    r.p += n;
  }
  const nOps = r.u32();
  const root = env.createCanvas(info.w, info.h);
  if (!root) return null;
  const canvases = [root];
  const ctxs = [];
  const ctxOf = (k) => ctxs[k] ??= canvases[k].getContext("2d");
  const grads = [];
  const pats = [];
  let cur = ctxOf(0);
  const style = () => {
    const t = r.u8();
    if (t === 0) return r.str();
    const i = r.u32();
    return t === 1 ? grads[i] : pats[i];
  };
  try {
    for (let n = 0; n < nOps; n++) {
      const op = r.u8();
      if (globalThis.__metaTrace) console.error("op", n, op);
      switch (op) {
        case 0:
          cur = ctxOf(r.u32());
          break;
        case 1: {
          const w = r.u32(), h = r.u32();
          const c = env.createCanvas(w, h);
          if (!c) throw new Error("canvas");
          canvases.push(c);
          break;
        }
        case 2:
          cur.save();
          break;
        case 3:
          cur.restore();
          break;
        case 4: {
          const [x, y] = r.f64s(2);
          cur.translate(x, y);
          break;
        }
        case 5:
          cur.rotate(r.f64());
          break;
        case 6: {
          const [x, y] = r.f64s(2);
          cur.scale(x, y);
          break;
        }
        case 7: {
          const m = r.f64s(6);
          cur.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
          break;
        }
        case 8:
          cur.fillStyle = style();
          break;
        case 9:
          cur.strokeStyle = style();
          break;
        case 10:
          cur.lineWidth = r.f64();
          break;
        case 11:
          cur.lineCap = CAP[r.u8()];
          break;
        case 12:
          cur.lineJoin = JOIN[r.u8()];
          break;
        case 13:
          cur.miterLimit = r.f64();
          break;
        case 14:
          cur.lineDashOffset = r.f64();
          break;
        case 15:
          cur.globalAlpha = r.f64();
          break;
        case 16:
          cur.globalCompositeOperation = COMP[r.u8()];
          break;
        case 17:
          cur.font = r.str();
          break;
        case 18:
          cur.textBaseline = "alphabetic";
          break;
        case 19:
          cur.imageSmoothingEnabled = r.u8() !== 0;
          break;
        case 20:
          cur.imageSmoothingQuality = "high";
          break;
        case 21: {
          const m = r.u32();
          cur.setLineDash(r.f64s(m));
          break;
        }
        case 22:
          cur.beginPath();
          break;
        case 23:
          cur.closePath();
          break;
        case 24: {
          const [x, y] = r.f64s(2);
          cur.moveTo(x, y);
          break;
        }
        case 25: {
          const [x, y] = r.f64s(2);
          cur.lineTo(x, y);
          break;
        }
        case 26: {
          const m = r.f64s(6);
          cur.bezierCurveTo(m[0], m[1], m[2], m[3], m[4], m[5]);
          break;
        }
        case 27: {
          const m = r.f64s(4);
          cur.rect(m[0], m[1], m[2], m[3]);
          break;
        }
        case 28: {
          const m = r.f64s(5);
          cur.arc(m[0], m[1], m[2], m[3], m[4], r.u8() !== 0);
          break;
        }
        case 29: {
          const m = r.f64s(7);
          cur.ellipse(m[0], m[1], m[2], m[3], m[4], m[5], m[6], r.u8() !== 0);
          break;
        }
        case 30:
          cur.fill(RULE[r.u8()]);
          break;
        case 31:
          cur.stroke();
          break;
        case 32:
          cur.clip(RULE[r.u8()]);
          break;
        case 33: {
          const m = r.f64s(4);
          cur.fillRect(m[0], m[1], m[2], m[3]);
          break;
        }
        case 34: {
          const t = r.str();
          const [x, y] = r.f64s(2);
          cur.fillText(t, x, y);
          break;
        }
        case 35: {
          const kind = r.u8(), k = r.u32(), n2 = r.u8();
          const a = r.f64s(n2 - 1);
          let src;
          if (kind === 0) src = canvases[k];
          else src = env.decode?.(blobs[k]);
          if (!src) break;
          if (n2 === 3) cur.drawImage(src, a[0], a[1]);
          else if (n2 === 5) cur.drawImage(src, a[0], a[1], a[2], a[3]);
          else cur.drawImage(src, a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]);
          break;
        }
        case 36: {
          const m = r.f64s(4);
          grads.push(cur.createLinearGradient(m[0], m[1], m[2], m[3]));
          break;
        }
        case 37: {
          const g = r.u32(), off = r.f64(), c = r.str();
          grads[g].addColorStop(off, c);
          break;
        }
        case 38:
          pats.push(cur.createPattern(canvases[r.u32()], "repeat"));
          break;
        case 39: {
          const p = r.u32(), m = r.f64s(6);
          const pat = pats[p];
          if (pat && typeof DOMMatrix !== "undefined") pat.setTransform(new DOMMatrix(m));
          break;
        }
        case 40: {
          const blob = r.u32(), w = r.u32(), h = r.u32();
          const [x, y] = r.f64s(2);
          const id = cur.createImageData(w, h);
          id.data.set(blobs[blob].subarray(0, w * h * 4));
          cur.putImageData(id, x, y);
          break;
        }
        case 41: {
          const c = r.u32();
          const [x0, y0, x1, y1] = r.f64s(4);
          const skip = r.u32();
          if (xorRect(cur, [c >> 16 & 255, c >> 8 & 255, c & 255], x0, y0, x1, y1, false)) {
            for (let i = 0; i < skip; i++) skipOp(r);
            n += skip;
          }
          break;
        }
        default:
          throw new Error(`bad recipe op ${op}`);
      }
    }
  } catch (e) {
    if (globalThis.__metaDebug) console.error("meta-player:", e);
  }
  return root;
}
function skipOp(r) {
  const op = r.u8();
  if (globalThis.__metaTrace) console.error("  skip", op);
  const f = (n) => {
    r.p += n * 8;
  };
  const s = () => {
    const n = r.u32();
    r.p += n * 2;
  };
  const st = () => {
    const t = r.u8();
    if (t === 0) s();
    else r.p += 4;
  };
  switch (op) {
    case 0:
      r.p += 4;
      break;
    case 1:
      r.p += 8;
      break;
    case 2:
    case 3:
    case 18:
    case 20:
    case 22:
    case 23:
    case 31:
      break;
    case 4:
    case 6:
    case 24:
    case 25:
      f(2);
      break;
    case 5:
    case 10:
    case 13:
    case 14:
    case 15:
      f(1);
      break;
    case 7:
    case 26:
      f(6);
      break;
    case 8:
    case 9:
      st();
      break;
    case 11:
    case 12:
    case 16:
    case 19:
    case 30:
    case 32:
      r.p += 1;
      break;
    case 17:
      s();
      break;
    case 21: {
      const n = r.u32();
      f(n);
      break;
    }
    case 27:
    case 33:
    case 36:
      f(4);
      break;
    case 28:
      f(5);
      r.p += 1;
      break;
    case 29:
      f(7);
      r.p += 1;
      break;
    case 34:
      s();
      f(2);
      break;
    case 35: {
      r.p += 1 + 4;
      const n = r.u8();
      f(n - 1);
      break;
    }
    case 37:
      r.p += 4;
      f(1);
      s();
      break;
    case 38:
      r.p += 4;
      break;
    case 39:
      r.p += 4;
      f(6);
      break;
    case 40:
      r.p += 12;
      f(2);
      break;
    case 41:
      r.p += 4;
      f(4);
      r.p += 4;
      break;
    default:
      throw new Error(`bad recipe op ${op}`);
  }
}

// ../../../core/crates/uo-wasm/js/slides-warp.ts
function setSpacing(c, px) {
  const l = c;
  if (l.letterSpacing !== void 0) l.letterSpacing = `${px}px`;
}
var DEFAULTS = {
  textPlain: [5e4],
  textStop: [25e3],
  textTriangle: [5e4],
  textTriangleInverted: [5e4],
  textChevron: [25e3],
  textChevronInverted: [75e3],
  textRingInside: [6e4],
  textRingOutside: [6e4],
  textArchUp: [108e5],
  textArchDown: [0],
  textCircle: [108e5],
  textButton: [108e5],
  textArchUpPour: [108e5, 5e4],
  textArchDownPour: [0, 25e3],
  textCirclePour: [108e5, 5e4],
  textButtonPour: [108e5, 5e4],
  textCurveUp: [45977],
  textCurveDown: [45977],
  textCascadeUp: [44444],
  textCascadeDown: [44444],
  textWave1: [12500, 0],
  textWave2: [12500, 0],
  textDoubleWave1: [6250, 0],
  textWave4: [6250, 0],
  textInflate: [18750],
  textDeflate: [18750],
  textInflateBottom: [6e4],
  textDeflateBottom: [5e4],
  textInflateTop: [4e4],
  textDeflateTop: [5e4],
  textDeflateInflate: [35e3],
  textDeflateInflateDeflate: [25e3],
  textFadeRight: [33333],
  textFadeLeft: [33333],
  textFadeUp: [33333],
  textFadeDown: [33333],
  textSlantUp: [55556],
  textSlantDown: [44444],
  textCanUp: [85714],
  textCanDown: [14286]
};
var SINGLE = /* @__PURE__ */ new Set(["textArchUp", "textArchDown", "textCircle", "textButton"]);
var PathB = class {
  pts = [];
  full;
  x = 0;
  y = 0;
  move(x, y) {
    this.pts.push(x, y);
    this.x = x;
    this.y = y;
    return this;
  }
  line(x, y) {
    return this.move(x, y);
  }
  quad(cx, cy, x, y) {
    const x0 = this.x, y0 = this.y;
    for (let i = 1; i <= 48; i++) {
      const t = i / 48, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
      this.pts.push(a * x0 + b * cx + c * x, a * y0 + b * cy + c * y);
    }
    this.x = x;
    this.y = y;
    return this;
  }
  cubic(c1x, c1y, c2x, c2y, x, y) {
    const x0 = this.x, y0 = this.y;
    for (let i = 1; i <= 64; i++) {
      const t = i / 64, m = 1 - t, a = m * m * m, b = 3 * t * m * m, c = 3 * t * t * m, d = t * t * t;
      this.pts.push(a * x0 + b * c1x + c * c2x + d * x, a * y0 + b * c1y + c * c2y + d * y);
    }
    this.x = x;
    this.y = y;
    return this;
  }
  /**
   * Arco de elipse (centro cx,cy) do ângulo st por sw graus (positivo = horário na
   * tela). Os ângulos são PARAMÉTRICOS (x = rx·cos t, y = ry·sin t) — medido no
   * archUp com ajuste 210° e fromWordArt: o texto cobre o arco paramétrico.
   */
  arc(cx, cy, rx, ry, stDeg, swDeg) {
    const t0 = stDeg * Math.PI / 180, t1 = (stDeg + swDeg) * Math.PI / 180;
    const n = Math.max(8, Math.ceil(Math.abs(t1 - t0) * 180 / Math.PI) * 2);
    if (!this.pts.length) this.pts.push(cx + rx * Math.cos(t0), cy + ry * Math.sin(t0));
    for (let i = 1; i <= n; i++) {
      const t = t0 + (t1 - t0) * i / n;
      this.pts.push(cx + rx * Math.cos(t), cy + ry * Math.sin(t));
    }
    const f = [], dir = t1 >= t0 ? 1 : -1;
    for (let i = 0; i <= 720; i++) {
      const t = t0 + dir * i * 2 * Math.PI / 720;
      f.push(cx + rx * Math.cos(t), cy + ry * Math.sin(t));
    }
    this.full = sampled(f);
    this.x = cx + rx * Math.cos(t1);
    this.y = cy + ry * Math.sin(t1);
    return this;
  }
  done() {
    const p = sampled(this.pts);
    return this.full ? { ...p, full: this.full } : p;
  }
};
function sampled(pts) {
  const cum = [0];
  for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  return { pts, cum, len: cum[cum.length - 1] };
}
var pin = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
function archUpAngles(adj) {
  const a = pin(0, adj, 21599999) / 6e4;
  const v1 = 180 - a, v2 = 540 - a, end = v1 > 0 ? v1 : v2;
  const w1 = 90 - a, w2 = 270 - a, d1 = end - a, d2 = 360 + d1;
  const c2 = w2 > 0 ? d1 : d2, c1 = v1 > 0 ? d2 : c2, c0 = w1 > 0 ? d1 : c1;
  return [a, adj > 0 ? c0 : 360];
}
function archDownAngles(adj) {
  const a = pin(0, adj, 21599999) / 6e4;
  let st = 180 - a;
  if (st <= 0) st += 360;
  let sw = (st - a) % 360;
  if (sw <= 0) sw += 360;
  return [st, -sw];
}
function warpGeometry(prst, adjIn, w, h) {
  const def = DEFAULTS[prst] ?? [];
  const adj = (i) => adjIn?.[i] ?? def[i] ?? 0;
  const hc = w / 2, vc = h / 2, wd2 = w / 2, hd2 = h / 2;
  const P = () => new PathB();
  const flat = (y0, y1 = y0, x0 = 0, x1 = w) => P().move(x0, y0).line(x1, y1).done();
  switch (prst) {
    case "textPlain": {
      const a = pin(3e4, adj(0), 7e4) / 1e5, mid = a * w, dir = mid - hc;
      const dx = dir > 0 ? 2 * (w - mid) : 2 * mid, xr = dx, xl = w - dx;
      return [flat(0, 0, dir > 0 ? 0 : xl, dir > 0 ? xr : w), flat(h, h, dir > 0 ? xl : 0, dir > 0 ? w : xr)];
    }
    case "textStop": {
      const dy = pin(14286, adj(0), 5e4) / 1e5 * h, dx = w / 3;
      return [P().move(0, dy).line(dx, 0).line(w - dx, 0).line(w, dy).done(), P().move(0, h - dy).line(dx, h).line(w - dx, h).line(w, h - dy).done()];
    }
    case "textTriangle": {
      const y = pin(0, adj(0), 1e5) / 1e5 * h;
      return [P().move(0, y).line(hc, 0).line(w, y).done(), flat(h)];
    }
    case "textTriangleInverted": {
      const y = pin(0, adj(0), 1e5) / 1e5 * h;
      return [flat(0), P().move(0, y).line(hc, h).line(w, y).done()];
    }
    case "textChevron": {
      const y = pin(0, adj(0), 5e4) / 1e5 * h;
      return [P().move(0, y).line(hc, 0).line(w, y).done(), P().move(0, h).line(hc, h - y).line(w, h).done()];
    }
    case "textChevronInverted": {
      const y = pin(5e4, adj(0), 1e5) / 1e5 * h;
      return [P().move(0, 0).line(hc, h - y).line(w, 0).done(), P().move(0, y).line(hc, h).line(w, y).done()];
    }
    case "textRingInside":
    case "textRingOutside": {
      const r = pin(5e4, adj(0), 99e3) / 1e5 * h / 2, sw = prst === "textRingInside" ? 360 : -360;
      return [P().arc(hc, r, wd2, r, 180, sw).done(), P().arc(hc, h - r, wd2, r, 180, sw).done()];
    }
    case "textArchUp": {
      const [st, sw] = archUpAngles(adj(0));
      return [P().arc(hc, vc, wd2, hd2, st, sw).done()];
    }
    case "textArchDown": {
      const [st, sw] = archDownAngles(adj(0));
      return [P().arc(hc, vc, wd2, hd2, st, sw).done()];
    }
    case "textCircle": {
      const a = pin(0, adj(0), 21599999) / 6e4;
      const sw = a === 180 ? 360 : 360 - 2 * Math.abs(a - 180);
      return [P().arc(hc, vc, wd2, hd2, a, sw > 0 ? sw : 360).done()];
    }
    case "textButton": {
      const [st, sw] = archUpAngles(adj(0));
      return [P().arc(hc, vc, wd2, hd2, st, sw).done(), flat(vc), P().arc(hc, vc, wd2, hd2, 360 - st, -sw).done()];
    }
    case "textArchUpPour":
    case "textCirclePour":
    case "textButtonPour":
    case "textArchDownPour": {
      const k = pin(0, adj(1), 99e3) / 1e5, iw = wd2 * k, ih = hd2 * k;
      if (prst === "textArchDownPour") {
        const [st2, sw2] = archDownAngles(adj(0));
        return [P().arc(hc, vc, iw, ih, st2, sw2).done(), P().arc(hc, vc, wd2, hd2, st2, sw2).done()];
      }
      if (prst === "textCirclePour") {
        const a = pin(0, adj(0), 21599999) / 6e4;
        return [P().arc(hc, vc, wd2, hd2, a, 360).done(), P().arc(hc, vc, iw, ih, a, 360).done()];
      }
      const [st, sw] = archUpAngles(adj(0));
      const up = [P().arc(hc, vc, wd2, hd2, st, sw).done(), P().arc(hc, vc, iw, ih, st, sw).done()];
      if (prst === "textArchUpPour") return up;
      return [...up, P().arc(hc, vc, iw, ih, 360 - st, -sw).done(), P().arc(hc, vc, wd2, hd2, 360 - st, -sw).done()];
    }
    case "textCurveUp":
    case "textCurveDown": {
      const y = pin(0, adj(0), 56338) / 1e5 * h, bot = P().move(0, h - 3 * y / 8).cubic(w / 3, h + y / 8, 2 * w / 3, h + y / 8, w, h - 3 * y / 8).done();
      return prst === "textCurveUp" ? [P().move(0, y).cubic(w / 3, 1.25 * y, 2 * w / 3, 0.75 * y, w, 0).done(), bot] : [P().move(0, 0).cubic(w / 3, 0.75 * y, 2 * w / 3, 1.25 * y, w, y).done(), bot];
    }
    case "textCascadeUp":
    case "textCascadeDown": {
      const dy = pin(28570, adj(0), 1e5) / 1e5 * h, dy3 = (h - dy) / 4;
      return prst === "textCascadeUp" ? [flat(dy3, 0), flat(h, dy)] : [flat(0, dy3), flat(dy, h)];
    }
    case "textWave1":
    case "textWave2":
    case "textDoubleWave1":
    case "textWave4": {
      const dbl = prst === "textDoubleWave1" || prst === "textWave4";
      const y1 = pin(0, adj(0), dbl ? 12500 : 2e4) / 1e5 * h, dy2 = y1 * 10 / 3;
      const up = prst === "textWave1" || prst === "textDoubleWave1";
      const ya = up ? -dy2 : dy2;
      const of2 = pin(-1e4, adj(1), 1e4) / 5e4 * w;
      const xs = of2 > 0 ? 0 : -of2, xe = of2 > 0 ? w - of2 : w;
      const bs = of2 > 0 ? of2 : 0, be = of2 > 0 ? w : w + of2;
      const wave = (x0, x1, yb) => {
        const p = P().move(x0, yb);
        const n = dbl ? 2 : 1, seg = (x1 - x0) / n;
        for (let i = 0; i < n; i++) {
          const s = x0 + i * seg;
          p.cubic(s + seg / 3, yb + ya, s + 2 * seg / 3, yb - ya, s + seg, yb);
        }
        return p.done();
      };
      return [wave(xs, xe, y1), wave(bs, be, h - y1)];
    }
    case "textInflate": {
      const dy = pin(0, adj(0), 2e4) / 1e5 * h;
      return [P().move(0, dy).quad(hc, -dy, w, dy).done(), P().move(0, h - dy).quad(hc, h + dy, w, h - dy).done()];
    }
    case "textDeflate": {
      const dy = pin(0, adj(0), 37500) / 1e5 * h;
      return [P().move(0, 0).quad(hc, 2 * dy, w, 0).done(), P().move(0, h).quad(hc, h - 2 * dy, w, h).done()];
    }
    case "textInflateBottom": {
      const dy = pin(6250, adj(0), 1e5) / 1e5 * h;
      return [flat(0), P().move(0, dy).quad(hc, h, w, dy).done()];
    }
    case "textInflateTop": {
      const dy = pin(0, adj(0), 93750) / 1e5 * h;
      return [P().move(0, dy).quad(hc, 0, w, dy).done(), flat(h)];
    }
    case "textDeflateBottom": {
      const dy = pin(6250, adj(0), 1e5) / 1e5 * h;
      return [flat(0), P().move(0, h).quad(hc, 2 * dy - h, w, h).done()];
    }
    case "textDeflateTop": {
      const dy = pin(0, adj(0), 93750) / 1e5 * h;
      return [P().move(0, 0).quad(hc, 2 * dy, w, 0).done(), flat(h)];
    }
    case "textDeflateInflate": {
      const dy = pin(5e3, adj(0), 95e3) / 1e5 * h, del = h / 20, e = vc - del, c = 2 * (dy - del) - e;
      return [flat(0), P().move(0, e).quad(hc, c, w, e).done(), P().move(0, e + 2 * del).quad(hc, c + 2 * del, w, e + 2 * del).done(), flat(h)];
    }
    case "textDeflateInflateDeflate": {
      const dy = pin(1e3, adj(0), 33333) / 1e5 * h, del = h / 30, e = h / 3 - del, c = 2 * (dy - del) - e;
      const q = (ye, yc) => P().move(0, ye).quad(hc, yc, w, ye).done();
      return [flat(0), q(e, c), q(e + 2 * del, c + 2 * del), q(h - e - 2 * del, h - c - 2 * del), q(h - e, h - c), flat(h)];
    }
    case "textFadeRight": {
      const dy = pin(0, adj(0), 49999) / 1e5 * h;
      return [flat(0, dy), flat(h, h - dy)];
    }
    case "textFadeLeft": {
      const dy = pin(0, adj(0), 49999) / 1e5 * h;
      return [flat(dy, 0), flat(h - dy, h)];
    }
    case "textFadeUp": {
      const dx = pin(0, adj(0), 49999) / 1e5 * w;
      return [flat(0, 0, dx, w - dx), flat(h)];
    }
    case "textFadeDown": {
      const dx = pin(0, adj(0), 49999) / 1e5 * w;
      return [flat(0), flat(h, h, dx, w - dx)];
    }
    case "textSlantUp": {
      const dy = pin(0, adj(0), 1e5) / 1e5 * h;
      return [flat(dy, 0), flat(h, h - dy)];
    }
    case "textSlantDown": {
      const dy = pin(0, adj(0), 1e5) / 1e5 * h;
      return [flat(0, h - dy), flat(dy, h)];
    }
    case "textCanUp": {
      const y = h - pin(5e4, adj(0), 1e5) / 1e5 * h;
      return [P().arc(hc, y, wd2, y, 180, 180).done(), P().arc(hc, h, wd2, y, 180, 180).done()];
    }
    case "textCanDown": {
      const y = pin(0, adj(0), 5e4) / 1e5 * h;
      return [P().arc(hc, 0, wd2, y, 180, -180).done(), P().arc(hc, h - y, wd2, y, 180, -180).done()];
    }
    default:
      return [flat(0), flat(h)];
  }
}
function pathAt(p, s) {
  const n = p.cum.length;
  if (n < 2 || p.len <= 0) return [p.pts[0] ?? 0, p.pts[1] ?? 0, 1, 0];
  if (p.full && (s < 0 || s > p.len) && p.full.len > 0) return pathAt(p.full, (s % p.full.len + p.full.len) % p.full.len);
  if (s <= 0 || s >= p.len) {
    const i = s <= 0 ? 0 : n - 2;
    const x02 = p.pts[2 * i], y02 = p.pts[2 * i + 1], x12 = p.pts[2 * i + 2], y12 = p.pts[2 * i + 3];
    const L2 = Math.hypot(x12 - x02, y12 - y02) || 1, tx = (x12 - x02) / L2, ty = (y12 - y02) / L2;
    const bx = s <= 0 ? x02 : x12, by = s <= 0 ? y02 : y12, d = s <= 0 ? s : s - p.len;
    return [bx + tx * d, by + ty * d, tx, ty];
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = lo + hi >> 1;
    if (p.cum[m] <= s) lo = m;
    else hi = m;
  }
  const seg = p.cum[hi] - p.cum[lo] || 1, f = (s - p.cum[lo]) / seg;
  const x0 = p.pts[2 * lo], y0 = p.pts[2 * lo + 1], x1 = p.pts[2 * hi], y1 = p.pts[2 * hi + 1];
  const L = Math.hypot(x1 - x0, y1 - y0) || 1;
  return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, (x1 - x0) / L, (y1 - y0) / L];
}
function offsetPath(p, d) {
  const n = p.pts.length / 2, out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = p.pts[2 * b] - p.pts[2 * a], dy = p.pts[2 * b + 1] - p.pts[2 * a + 1], l = Math.hypot(dx, dy) || 1;
    out.push(p.pts[2 * i] + dy / l * d, p.pts[2 * i + 1] - dx / l * d);
  }
  const q = sampled(out);
  return p.full ? { ...q, full: offsetPath(p.full, d) } : q;
}
function measureLine(ctx, line, withCells) {
  let inkAsc = 0, inkDesc = 0, fAsc = 0, fDesc = 0, rx0 = Infinity, rx1 = -Infinity, extL = Infinity, extR = -Infinity, visible = false, maxStroke = 0;
  const runs = line.runs.filter((r) => r.text.length);
  const M = 10;
  const meas = (r, text) => {
    ctx.font = r.font(M);
    setSpacing(ctx, (r.spc ?? 0) * M);
    const m = ctx.measureText(text);
    return {
      w: m.width / M,
      l: m.actualBoundingBoxLeft / M,
      r: m.actualBoundingBoxRight / M,
      a: m.actualBoundingBoxAscent / M,
      d: m.actualBoundingBoxDescent / M,
      fa: (m.fontBoundingBoxAscent || m.actualBoundingBoxAscent) / M,
      fd: (m.fontBoundingBoxDescent || m.actualBoundingBoxDescent) / M
    };
  };
  const cells = [];
  runs.forEach((r, i) => {
    const m = meas(r, r.text);
    const vis = /\S/.test(r.text);
    if (vis) {
      visible = true;
      inkAsc = Math.max(inkAsc, m.a);
      inkDesc = Math.max(inkDesc, m.d);
    }
    fAsc = Math.max(fAsc, m.fa);
    fDesc = Math.max(fDesc, m.fd);
    rx0 = Math.min(rx0, r.x - Math.max(0, m.l));
    rx1 = Math.max(rx1, r.x + Math.max(m.w, m.r));
    maxStroke = Math.max(maxStroke, r.stroke?.width ?? 0);
    if (i === 0) extL = /^\s/.test(r.text) || !vis ? r.x : r.x - m.l;
    if (i === runs.length - 1) extR = /\s$/.test(r.text) || !vis ? r.x + m.w : r.x + m.r;
    if (vis && withCells) {
      const chars = Array.from(r.text);
      let pre = "", x0 = r.x;
      for (const ch of chars) {
        pre += ch;
        const x1 = r.x + meas(r, pre).w;
        if (/\S/.test(ch)) {
          if (/\p{M}/u.test(ch) && cells.length) cells[cells.length - 1][1] = x1;
          else cells.push([x0, x1]);
        }
        x0 = x1;
      }
    }
  });
  if (line.trailing && runs.length) {
    const last = runs[runs.length - 1];
    extR = Math.max(extR, last.x + meas(last, last.text).w + line.trailing);
  }
  const first = runs[0], lastRun = runs[runs.length - 1];
  const penL = first ? first.x : 0, penR = lastRun ? lastRun.x + meas(lastRun, lastRun.text.replace(/\s+$/, "")).w : 0;
  const pad = line.sizePt * 0.08 + maxStroke;
  return {
    line,
    visible,
    extL,
    extR,
    inkAsc,
    inkDesc,
    penL,
    penR,
    cells,
    rx0: rx0 - pad,
    rx1: rx1 + pad,
    ry0: line.baseline - Math.max(fAsc, inkAsc) - pad,
    ry1: line.baseline + Math.max(fDesc, inkDesc) + pad
  };
}
function rasterLine(li, k, makeCanvas, rowsOf, strokeK = k, fillBox) {
  const w = Math.max(1, Math.ceil((li.rx1 - li.rx0) * k)), h = Math.max(1, Math.ceil((li.ry1 - li.ry0) * k));
  const cv = makeCanvas(w, h);
  const c2 = cv?.getContext("2d");
  if (!cv || !c2) return void 0;
  c2.textBaseline = "alphabetic";
  const by = (li.line.baseline - li.ry0) * k;
  for (const r of li.line.runs) {
    if (!r.text.trim()) continue;
    c2.font = r.font(k);
    setSpacing(c2, (r.spc ?? 0) * k);
    c2.fillStyle = r.color;
    if (r.pattern) {
      const rows = rowsOf(r.pattern.prst);
      const pc = rows ? makeCanvas(8, 8) : void 0;
      const p2 = pc?.getContext("2d");
      if (rows && pc && p2) {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          p2.fillStyle = rows[y] >> 7 - x & 1 ? r.pattern.fg : r.pattern.bg;
          p2.fillRect(x, y, 1, 1);
        }
        const pat = c2.createPattern(pc, "repeat");
        if (pat) {
          const s = Math.max(1, li.line.sizePt * k / 30);
          if (typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined") pat.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0]));
          c2.fillStyle = pat;
        }
      }
    }
    if (r.paint && fillBox) {
      const fs = r.paint(c2, [(fillBox[0] - li.rx0) * k, (fillBox[1] - li.ry0) * k, (fillBox[2] - fillBox[0]) * k, (fillBox[3] - fillBox[1]) * k], k);
      if (fs) c2.fillStyle = fs;
    }
    const tx = (r.x - li.rx0) * k;
    if ((r.alpha ?? 1) > 0) {
      c2.globalAlpha = r.alpha ?? 1;
      c2.fillText(r.text, tx, by);
      c2.globalAlpha = 1;
    }
    if (r.stroke) {
      c2.strokeStyle = r.stroke.color;
      c2.lineWidth = Math.max(0.5, r.stroke.width * strokeK);
      c2.lineJoin = "round";
      c2.strokeText(r.text, tx, by);
    }
  }
  return { cv, w, h };
}
function strip(ctx, cv, c0, c1, rh, Q) {
  const sw = c1 - c0;
  if (sw <= 0 || rh <= 0) return;
  const [ax, ay] = Q(c0, 0), [bx, by] = Q(c1, 0), [cx, cy] = Q(c0, rh), [dx, dy] = Q(c1, rh);
  const lt = Math.hypot(bx - ax, by - ay), lb = Math.hypot(dx - cx, dy - cy);
  const m = Math.max(1, Math.min(48, Math.ceil(Math.abs(lb - lt) / 0.75)));
  for (let i = 0; i < m; i++) {
    const r0 = rh * i / m, r1 = rh * (i + 1) / m, rm = (r0 + r1) / 2, sh = r1 - r0;
    const [ox, oy] = m === 1 ? [ax, ay] : Q(c0, r0), [fx, fy] = m === 1 ? [cx, cy] : Q(c0, r1);
    const [lx, ly] = m === 1 ? [ax, ay] : Q(c0, rm), [rx, ry] = m === 1 ? [bx, by] : Q(c1, rm);
    const X = [(rx - lx) / sw, (ry - ly) / sw], Y = [(fx - ox) / sh, (fy - oy) / sh];
    const lx1 = Math.hypot(X[0], X[1]), ly1 = Math.hypot(Y[0], Y[1]);
    const ov = lx1 > 0 ? Math.min(1, 0.6 / lx1) : 0, ovy = m > 1 && ly1 > 0 ? Math.min(1, 0.6 / ly1) : 0;
    ctx.save();
    ctx.transform(X[0], X[1], Y[0], Y[1], ox, oy);
    ctx.drawImage(cv, c0, r0, sw, sh, 0, 0, sw + ov, sh + ovy);
    ctx.restore();
  }
}
function arcLift(p) {
  if (p === void 0) return 0.154;
  const T = [[0.5, 0.0625], [0.8, 0.1], [1, 0.152], [1.2, 0.148], [1.5, 0.181], [2, 0.244]];
  if (p <= 0.5) return Math.max(0, 0.0625 + (p - 0.5) * 0.125);
  if (p >= 2) return 0.244 + (p - 2) * 0.125;
  for (let i = 1; i < T.length; i++) {
    const [p0, v0] = T[i - 1], [p1, v1] = T[i];
    if (p <= p1) return v0 + (v1 - v0) * (p - p0) / (p1 - p0);
  }
  return 0.154;
}
function lineBoxOf(li) {
  const h = li.line.height ?? li.line.sizePt * 1.2;
  return [li.penL, li.line.baseline - 0.8 * h, li.penR, li.line.baseline + 0.2 * h];
}
function groups(items, n) {
  const out = [];
  let i = 0;
  for (let g = 0; g < n; g++) {
    const k = Math.ceil((items.length - i) / (n - g));
    out.push(items.slice(i, i + k));
    i += k;
  }
  return out;
}
function paintWarpedText(ctx, prst, adj, fromWordArt, lines, bx, by, bw, bh, pxPerPt, makeCanvas, rowsOf) {
  if (!lines.length || bw <= 0 || bh <= 0) return;
  const infos = lines.map((l) => {
    ctx.save();
    const li = measureLine(ctx, l, SINGLE.has(prst));
    ctx.restore();
    return li;
  });
  if (!infos.some((i) => i.visible)) return;
  const paths = warpGeometry(prst, adj, bw, bh);
  const cap = (k, li) => Math.min(k, 4096 / Math.max(1e-6, li.rx1 - li.rx0), 4096 / Math.max(1e-6, li.ry1 - li.ry0));
  ctx.save();
  ctx.translate(bx, by);
  if (SINGLE.has(prst)) {
    const gs2 = groups(infos, paths.length);
    gs2.forEach((g, gi) => {
      const base = paths[gi];
      const vis = g.filter((i) => i.visible);
      if (!g.length || !vis.length) return;
      const last = g[g.length - 1];
      const yRefLast = last.line.baseline - arcLift(last.line.lnPct) * last.line.sizePt;
      const blockL = Math.min(...vis.map((i) => i.penL)), blockR = Math.max(...vis.map((i) => i.penR));
      const wMax = Math.max(...vis.map((i) => i.penR - i.penL));
      const sc = fromWordArt ? blockR > blockL ? base.len / pxPerPt / (blockR - blockL) : 1 : wMax > 0 ? Math.min(1, base.len / pxPerPt / wMax) : 1;
      const f = sc * pxPerPt;
      for (const li of vis) {
        const yRef = li.line.baseline - arcLift(li.line.lnPct) * li.line.sizePt;
        const delta = (yRefLast - yRef) * f;
        const path = Math.abs(delta) > 0.01 ? offsetPath(base, delta) : base;
        const k = cap(f * 1.25, li);
        const r = rasterLine(li, k, makeCanvas, rowsOf, k * pxPerPt / f, lineBoxOf(li));
        if (!r) continue;
        const pc = (li.penL + li.penR) / 2;
        const sOf = fromWordArt ? (x) => (x - blockL) * f : li.line.align === "r" ? (x) => path.len - (li.penR - x) * f : li.line.align === "ctr" ? (x) => path.len / 2 + (x - pc) * f : (x) => (x - li.penL) * f;
        const cells = li.cells;
        cells.forEach(([x0, x1], ci) => {
          const a = ci === 0 ? li.rx0 : x0, b = ci === cells.length - 1 ? li.rx1 : x1;
          const xc = (x0 + x1) / 2;
          const [px, py, tx, ty] = pathAt(path, sOf(xc));
          const nx = ty, ny = -tx;
          const u0 = (a - xc) * f, d0 = (yRef - li.ry0) * f;
          const c0 = (a - li.rx0) * k, c1 = (b - li.rx0) * k;
          if (c1 <= c0) return;
          ctx.save();
          ctx.transform(tx * f / k, ty * f / k, -nx * f / k, -ny * f / k, px + tx * u0 + nx * d0, py + ty * u0 + ny * d0);
          ctx.drawImage(r.cv, c0, 0, c1 - c0, r.h, 0, 0, c1 - c0, r.h);
          ctx.restore();
        });
      }
    });
    ctx.restore();
    return;
  }
  const nReg = Math.max(1, Math.floor(paths.length / 2));
  const gs = groups(infos, nReg);
  const slots = Math.ceil(infos.length / nReg);
  gs.forEach((g, gi) => {
    const T = paths[2 * gi], B = paths[2 * gi + 1];
    const vis = g.filter((i) => i.visible);
    if (!vis.length) return;
    const all = infos.filter((i) => i.visible);
    const x0 = Math.min(...all.map((i) => i.extL)), x1 = Math.max(...all.map((i) => i.extR));
    const y0 = Math.min(...vis.map((i) => i.line.baseline - i.inkAsc));
    let y1 = Math.max(...vis.map((i) => i.line.baseline + i.inkDesc));
    if (g.length < slots) {
      const pitch = g.length > 1 ? (g[g.length - 1].line.baseline - g[0].line.baseline) / (g.length - 1) : g[0].line.height ?? g[0].line.sizePt * 1.2;
      y1 += (slots - g.length) * pitch;
    }
    if (!(x1 > x0) || !(y1 > y0)) return;
    const P = (u, v) => {
      const [tx, ty] = pathAt(T, u * T.len), [qx, qy] = pathAt(B, u * B.len);
      return [tx + (qx - tx) * v, ty + (qy - ty) * v];
    };
    const span = Math.max(T.len, B.len);
    const kx = span / (x1 - x0), ky = bh / (y1 - y0);
    const boxes = vis.map(lineBoxOf);
    const blockBox = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
    for (const li of vis) {
      const k = cap(Math.max(kx, ky, pxPerPt) * 1.25, li);
      const r = rasterLine(li, k, makeCanvas, rowsOf, k * pxPerPt / Math.sqrt(kx * ky), blockBox);
      if (!r) continue;
      const outW = (li.rx1 - li.rx0) / (x1 - x0) * span;
      const n = Math.max(4, Math.min(1500, Math.ceil(outW / 1.5)));
      const QR = (c, row) => P((li.rx0 + c / k - x0) / (x1 - x0), (li.ry0 + row / k - y0) / (y1 - y0));
      for (let j = 0; j < n; j++) strip(ctx, r.cv, j * r.w / n, (j + 1) * r.w / n, r.h, QR);
    }
  });
  ctx.restore();
}

// ../../../core/crates/uo-wasm/js/paint-slides.ts
var MAX_DERIVED_CACHE = 256;
var MAX_BITMAP_CACHE = 128;
function elementCanvas(w, h) {
  const doc = globalThis.document;
  if (!doc) return scratchCanvas(w, h);
  const c = doc.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
var DEFAULT_FONT_STACK = (family) => `'${family}', 'Aptos', Calibri, 'Liberation Sans', Arial, sans-serif`;
var layerPool = /* @__PURE__ */ new WeakMap();
var layerBusy = /* @__PURE__ */ new WeakSet();
function matrixOf(ctx) {
  const t = typeof ctx.getTransform === "function" ? ctx.getTransform() : void 0;
  return { a: t?.a ?? 1, b: t?.b ?? 0, c: t?.c ?? 0, d: t?.d ?? 1, e: t?.e ?? 0, f: t?.f ?? 0 };
}
function at(a, i, what) {
  const v = a[i];
  if (v === void 0) throw new RangeError(`${what} ${i} out of range (${a.length})`);
  return v;
}
function spanOf(a, s, what) {
  if (s.start + s.len > a.length || s.start < 0 || s.len < 0) throw new RangeError(`${what} span ${s.start}+${s.len} out of range (${a.length})`);
  return a.slice(s.start, s.start + s.len);
}
function fontStr(env, face, sizePx) {
  return fontStrStack(env.fontStack ?? DEFAULT_FONT_STACK, face, sizePx);
}
function fontStrStack(stack, face, sizePx) {
  const bold = !!face.bold, italic = !!face.italic;
  return `${italic ? "italic " : ""}${bold ? "700 " : "400 "}${sizePx}px ${stack(face.family, bold, italic)}`;
}
function paintGlyphRun(c, list, g) {
  if (g.text.start + g.text.len > list.texts.length || g.advances.start + g.advances.len > list.advances.length) throw new RangeError("glyph run span out of range");
  const s = list.texts.slice(g.text.start, g.text.start + g.text.len);
  paintGlyphRunOf(c, s, list.advances, g.advances.start, g.x, g.y, g.minX, g.maxX, g.width, !!g.complex, !!g.mirrored);
}
function paintGlyphRunOf(c, s, adv, k0, x, y, minX, maxX, width, complex, mirrored) {
  c.textAlign = "left";
  if (mirrored) {
    c.save();
    c.translate(x + width, 0);
    c.scale(-1, 1);
    if (complex) c.fillText(s, 0, y);
    else {
      let cx2 = 0, k2 = k0;
      for (const ch of s) {
        if (ch !== " ") c.fillText(ch, cx2, y);
        cx2 += adv[k2++] ?? 0;
      }
    }
    c.restore();
    return;
  }
  if (complex) {
    c.fillText(s, x, y);
    return;
  }
  let cx = x, k = k0;
  for (const ch of s) {
    const w = adv[k++] ?? 0;
    if (cx > maxX) break;
    if (cx + w >= minX && ch !== " ") c.fillText(ch, cx, y);
    cx += w;
  }
}
function chartFontStr(env, face, sizePx) {
  const bold = !!face.bold, italic = !!face.italic;
  return `${italic ? "italic " : ""}${bold ? "bold " : ""}${sizePx.toFixed(2)}px ${(env.fontStack ?? DEFAULT_FONT_STACK)(face.family, bold, italic)}`;
}
function applyPart(ctx, st, base, x, y, w, h, m, baseRotRad = 0, soft) {
  if (!st.visible || st.opacity <= 0) return false;
  const kx = (base.w > 0 ? st.w / base.w : 1) * st.sx;
  const ky = (base.h > 0 ? st.h / base.h : 1) * st.sy;
  if (!Number.isFinite(kx) || !Number.isFinite(ky) || Math.abs(kx) < 1e-4 || Math.abs(ky) < 1e-4) return false;
  ctx.globalAlpha = ctx.globalAlpha * st.opacity;
  const bcx = x + w / 2, bcy = y + h / 2;
  const ncx = m.ox + (st.x + st.mx) * m.sw, ncy = m.oy + (st.y + st.my) * m.sh;
  if (Math.abs(ncx - bcx) > 1e-3 || Math.abs(ncy - bcy) > 1e-3 || st.rot || Math.abs(kx - 1) > 1e-6 || Math.abs(ky - 1) > 1e-6) {
    ctx.translate(ncx, ncy);
    if (st.rot) ctx.rotate(st.rot * Math.PI / 180);
    if (baseRotRad && (kx !== 1 || ky !== 1)) {
      ctx.rotate(baseRotRad);
      ctx.scale(kx, ky);
      ctx.rotate(-baseRotRad);
    } else ctx.scale(kx, ky);
    ctx.translate(-bcx, -bcy);
  }
  for (const f of st.filters) {
    const q = f.out ? 1 - f.p : f.p;
    if (soft && q > 0 && q < 1 && softRevealFilter(f.filter)) {
      soft.push({ filter: f.filter, q });
      continue;
    }
    ctx.globalAlpha = ctx.globalAlpha * applyReveal(ctx, f.filter, q, x, y, w, h);
    if (ctx.globalAlpha <= 0) return false;
  }
  return true;
}
var SlidesPainter = class {
  env;
  derived = /* @__PURE__ */ new Map();
  bitmaps = /* @__PURE__ */ new Map();
  constructor(env) {
    this.env = env;
  }
  /** Drop the cached derived images and bitmap canvases (a new generation or a resize). */
  clear() {
    this.derived.clear();
    this.bitmaps.clear();
  }
  /** Entries held by the caches (for the memory tests). */
  cacheSizes() {
    return { derived: this.derived.size, bitmaps: this.bitmaps.size };
  }
  scratch = (w, h) => (this.env.createCanvas ?? scratchCanvas)(w, h);
  // ------------------------------------------------------------------ layers (render.ts 145-200, copied; the canvas factory is the env's)
  /**
   * Camada do tamanho do canvas de `ctx`, limpa e com a MESMA transformação
   * (as coordenadas de pintura valem nas duas). null sem canvas/OffscreenCanvas
   * (ex.: testes) — quem chama cai no recorte seco.
   */
  acquireLayer(ctx) {
    const c = ctx.canvas;
    if (!c || !c.width || !c.height || typeof ctx.getTransform !== "function") return null;
    let pool = layerPool.get(c);
    if (!pool) layerPool.set(c, pool = []);
    let lc = pool.find((l) => !layerBusy.has(l) && l.canvas.width === c.width && l.canvas.height === c.height);
    if (!lc) {
      for (let k = pool.length - 1; k >= 0; k--) {
        const l = pool[k];
        if (!layerBusy.has(l) && (l.canvas.width !== c.width || l.canvas.height !== c.height)) pool.splice(k, 1);
      }
      const cv = this.scratch(c.width, c.height);
      const got = cv?.getContext("2d");
      if (!got) return null;
      lc = got;
      pool.push(lc);
    }
    layerBusy.add(lc);
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalAlpha = 1;
    lc.globalCompositeOperation = "source-over";
    lc.clearRect(0, 0, c.width, c.height);
    lc.setTransform(ctx.getTransform());
    return lc;
  }
  /** Camada que falhou no meio da pintura (pilha save/restore desequilibrada): sai do pool. */
  discardLayer(ctx, lc) {
    const c = ctx.canvas;
    const pool = c ? layerPool.get(c) : void 0;
    if (pool) {
      const k = pool.indexOf(lc);
      if (k >= 0) pool.splice(k, 1);
    }
    layerBusy.delete(lc);
  }
  /** Aplica as máscaras esfumadas na camada, compõe em `ctx` (alfa e recorte de `ctx` valem) e a devolve ao pool. */
  compositeLayer(ctx, lc, soft, x, y, w, h) {
    for (const s of soft) applySoftReveal(lc, s.filter, s.q, x, y, w, h);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(lc.canvas, 0, 0);
    ctx.restore();
    layerBusy.delete(lc);
  }
  // ------------------------------------------------------------------ resources
  media(index) {
    return this.env.media(index) ?? null;
  }
  bitmapCanvas(tables, index) {
    const key = String(index);
    if (this.bitmaps.has(key)) return this.bitmaps.get(key) ?? null;
    const b = at(tables.bitmaps, index, "bitmap");
    const recipe = this.env.recipe?.(index);
    const bytes = recipe ? null : this.env.bitmap(index);
    let out = null;
    const derived = recipe ? decodeFxRecipe(recipe) : null;
    if (derived) {
      const base = derived.base !== index ? this.bitmapCanvas(tables, derived.base) : null;
      out = base ? fxImage(base, derived.fx, this.scratch) : null;
    } else if (recipe) {
      const mk = (w, h) => (this.env.metaCanvas ?? this.env.createCanvas ?? elementCanvas)(w, h);
      out = replayRecipe(recipe, { createCanvas: mk, ...this.env.decodeBlob ? { decode: this.env.decodeBlob } : {} });
    } else if (bytes && b.w > 0 && b.h > 0 && bytes.length >= b.w * b.h * 4) {
      const cv = this.scratch(b.w, b.h);
      const c2 = cv?.getContext("2d");
      if (cv && c2) {
        const id = c2.createImageData(b.w, b.h);
        id.data.set(bytes.subarray(0, b.w * b.h * 4));
        c2.putImageData(id, 0, 0);
        out = cv;
      }
    }
    if (this.bitmaps.size >= MAX_BITMAP_CACHE) this.bitmaps.delete(this.bitmaps.keys().next().value);
    this.bitmaps.set(key, out);
    return out;
  }
  image(tables, s) {
    if (s.kind === "media") return this.media(s.v);
    if (s.kind === "bitmap") return this.bitmapCanvas(tables, s.v);
    const key = String(s.v);
    const hit = this.derived.get(key);
    if (hit !== void 0) return hit;
    const d = at(tables.derived, s.v, "derived");
    const base = this.media(d.image);
    const out = base ? fxImage(base, toTsFx(d.fx), this.scratch) : null;
    if (base) {
      if (this.derived.size >= MAX_DERIVED_CACHE) this.derived.delete(this.derived.keys().next().value);
      this.derived.set(key, out);
    }
    return out;
  }
  gradientStops(g, list, span) {
    for (const s of spanOf(list.stops, span, "stops")) g.addColorStop(s.offset, s.color);
  }
  /** A `Paint` as the canvas value to assign (undefined: an unavailable picture: the assignment is skipped). */
  paintValue(ctx, list, tables, p) {
    switch (p.kind) {
      case "css":
        return p.v;
      case "linear": {
        const g = at(list.gradients, p.v, "gradient");
        const cg = ctx.createLinearGradient(g.g0, g.g1, g.g2, g.g3);
        this.gradientStops(cg, list, g.stops);
        return cg;
      }
      case "radial": {
        const g = at(list.gradients, p.v, "gradient");
        const cg = ctx.createRadialGradient(g.g0, g.g1, g.g2, g.g3, g.g4, g.g5);
        this.gradientStops(cg, list, g.stops);
        return cg;
      }
      case "conic": {
        const g = at(list.gradients, p.v, "gradient");
        const cg = ctx.createConicGradient(g.g0, g.g1, g.g2);
        this.gradientStops(cg, list, g.stops);
        return cg;
      }
      case "pattern": {
        const pr = at(list.patterns, p.v, "pattern");
        const img = pr.src.kind === "bitmap" ? this.bitmapCanvas(tables, pr.src.v) : this.image(tables, pr.src.v);
        if (!img) return void 0;
        if (pr.tile) return this.tilePatternOf(ctx, img, pr.tile.params, pr.tile.scale, pr.tile.bx, pr.tile.nat) ?? void 0;
        const pat = ctx.createPattern(img, pr.repeat);
        if (!pat) return void 0;
        const t = pr.transform;
        if (t && typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined") {
          pat.setTransform(new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]));
        }
        return pat;
      }
    }
  }
  /** `imageTile` (render.ts 522-530): the tile parameters of the list with the decoded size and the live transform. */
  tilePatternOf(ctx, img, t, scale, box, nat) {
    const iw = imgW(img), ih = imgH(img);
    return tilePattern(
      ctx,
      img,
      iw,
      ih,
      nat ? nat.x : iw * t.unitX * scale,
      nat ? nat.y : ih * t.unitY * scale,
      { sx: t.sx, sy: t.sy, tx: t.tx * scale, ty: t.ty * scale, ...t.algn ? { algn: t.algn } : {}, ...t.flip ? { flip: t.flip } : {} },
      { x: box.x, y: box.y, w: box.w, h: box.h }
    );
  }
  pathGradCache = /* @__PURE__ */ new Map();
  // ------------------------------------------------------------------ text (drawText of render.ts 1638-1707)
  drawText(ctx, list, tables, r) {
    const text = list.texts.slice(r.text.start, r.text.start + r.text.len);
    if (r.text.start + r.text.len > list.texts.length) throw new RangeError("text span out of range");
    ctx.font = fontStr(this.env, at(tables.faces, r.font.face, "face"), r.font.sizePx);
    const tx = r.x, by = r.y;
    if (r.bullet) {
      const bfs = this.paintValue(ctx, list, tables, r.fill);
      if (bfs !== void 0) ctx.fillStyle = bfs;
      ctx.fillText(text, tx, by);
      return;
    }
    const ls = r.letterSpacingPx;
    const lsCtx = ctx;
    const prevLs = lsCtx.letterSpacing;
    const prevKern = lsCtx.fontKerning;
    if (prevKern !== void 0) lsCtx.fontKerning = r.kern ? "normal" : "none";
    let fit = 0;
    if (!ls && r.fitAllowed && r.laidW !== void 0 && prevLs !== void 0) {
      const n = [...text].length;
      if (n > 1) {
        const d = r.laidW - ctx.measureText(text).width;
        if (Math.abs(d) > 0.25) fit = d / n;
      }
    }
    if ((ls || fit) && prevLs !== void 0) lsCtx.letterSpacing = `${ls || fit}px`;
    const fs = this.paintValue(ctx, list, tables, r.fill);
    if (fs !== void 0) ctx.fillStyle = fs;
    const prevA = ctx.globalAlpha;
    if (r.alphaMul !== void 0) ctx.globalAlpha = prevA * r.alphaMul;
    if (r.fillText === false) {
    } else if (r.shadow) {
      const sc = r.shadow;
      ctx.save();
      ctx.shadowColor = sc.color;
      ctx.shadowBlur = sc.blur;
      ctx.shadowOffsetX = sc.dx;
      ctx.shadowOffsetY = sc.dy;
      ctx.fillText(text, tx, by);
      ctx.restore();
    } else {
      ctx.fillText(text, tx, by);
    }
    ctx.globalAlpha = prevA;
    if (r.outline) {
      ctx.save();
      ctx.strokeStyle = r.outline.color;
      ctx.lineWidth = r.outline.width;
      ctx.lineJoin = "round";
      ctx.strokeText(text, tx, by);
      ctx.restore();
    }
    if (r.underline) {
      ctx.strokeStyle = r.underline.color;
      ctx.lineWidth = r.underline.width;
      const uy = r.underline.y;
      const tw = r.laidW ?? ctx.measureText(text).width;
      ctx.beginPath();
      ctx.moveTo(tx, uy);
      ctx.lineTo(tx + tw, uy);
      ctx.stroke();
    }
    if (r.strike) {
      ctx.strokeStyle = r.strike.color;
      ctx.lineWidth = r.strike.width;
      const sy = r.strike.y;
      const tw = r.laidW ?? ctx.measureText(text).width;
      ctx.beginPath();
      ctx.moveTo(tx, sy);
      ctx.lineTo(tx + tw, sy);
      ctx.stroke();
    }
    if ((ls || fit) && prevLs !== void 0) lsCtx.letterSpacing = prevLs;
    if (prevKern !== void 0) lsCtx.fontKerning = prevKern;
  }
  // ------------------------------------------------------------------ effects
  /**
   * `letterFill` (render.ts 1840-1854) on the raster box of the warp: `k` is the raster's px per pt. Gradients are
   * `makeLinearGradient` (the producer expanded the PowerPoint sub-stops), a path gradient is rasterized here from the
   * model stops (`pathGradient`), pictures are tiles (`imageTile`) or a stretched no-repeat pattern.
   */
  letterPaint(c, tables, wp, box, k) {
    const [bx, by, bw, bh] = box;
    if (!(bw > 0) || !(bh > 0)) return null;
    if (wp.kind === "linear" || wp.kind === "radial" || wp.kind === "path") {
      if (wp.kind === "path" && wp.path) {
        const raw = wp.raw.map((r) => r.alpha === 1 ? { pos: r.pos, color: r.color } : { pos: r.pos, color: r.color, alpha: r.alpha });
        const pat2 = pathGradient(c, this.scratch, this.pathGradCache, wp.path, wp.fillTo, raw, bx, by, bw, bh);
        if (pat2) return pat2;
      }
      if (wp.kind !== "linear") {
        const cx2 = bx + bw / 2, cy2 = by + bh / 2;
        const g2 = c.createRadialGradient(cx2, cy2, 0, cx2, cy2, Math.max(bw, bh) / 2);
        for (const s of wp.stops) g2.addColorStop(s.offset, s.color);
        return g2;
      }
      const ang = (wp.angle ?? 0) * Math.PI / 180;
      let dx = Math.cos(ang), dy = Math.sin(ang);
      if (wp.scaled) {
        dx = Math.cos(ang) * bh;
        dy = Math.sin(ang) * bw;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
      }
      const cx = bx + bw / 2, cy = by + bh / 2;
      const half = (Math.abs(dx) * bw + Math.abs(dy) * bh) / 2;
      const g = c.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
      for (const s of wp.stops) g.addColorStop(s.offset, s.color);
      return g;
    }
    const img = wp.image ? this.image(tables, wp.image) : null;
    if (!img) return null;
    if (wp.tile) return this.tilePatternOf(c, img, wp.tile, k / 12700, { x: bx, y: by, w: bw, h: bh });
    const fr = wp.fillRect;
    const rr = fr ? { x: bx + fr.l * bw, y: by + fr.t * bh, w: bw * (1 - fr.l - fr.r), h: bh * (1 - fr.t - fr.b) } : { x: bx, y: by, w: bw, h: bh };
    const pat = c.createPattern(img, "no-repeat");
    if (pat && typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined" && imgW(img) > 0 && imgH(img) > 0) {
      pat.setTransform(new DOMMatrix([rr.w / imgW(img), 0, 0, rr.h / imgH(img), rr.x, rr.y]));
    }
    return pat;
  }
  warpLines(tables, lines) {
    return lines.map((l) => {
      const runs = l.runs.map((r) => {
        const face = at(tables.faces, r.font.face, "face");
        const run = {
          text: r.text,
          font: (k) => fontStr(this.env, face, r.font.sizePt * k),
          x: r.x,
          color: r.color
        };
        if (r.stroke) run.stroke = { color: r.stroke.color, width: r.stroke.width };
        if (r.pattern) run.pattern = { prst: r.pattern.prst, fg: r.pattern.fg, bg: r.pattern.bg };
        if (r.spc !== void 0) run.spc = r.spc;
        const wp = r.paint;
        if (wp) run.paint = (c, box, k) => this.letterPaint(c, tables, wp, box, k);
        if (r.alpha !== void 0) run.alpha = r.alpha;
        return run;
      });
      const o = { runs, baseline: l.baseline, sizePt: l.sizePt, align: l.align };
      if (l.height !== void 0) o.height = l.height;
      if (l.lnPct !== void 0) o.lnPct = l.lnPct;
      if (l.trailing !== void 0) o.trailing = l.trailing;
      return o;
    });
  }
  /** `paintWarp` from the laid-out lines on (render.ts 1923-1957): the layer, the tiled picture and the shadow composite. */
  paintWarp(ctx, tables, e) {
    const { x, y, w, h } = e.bx;
    const lines = this.warpLines(tables, e.lines);
    const tileImg = e.tile ? this.image(tables, e.tile.image) : null;
    const layer = e.shadow || tileImg ? this.acquireLayer(ctx) : null;
    const target = layer ?? ctx;
    const rowsOf = this.env.patternRows ?? (() => void 0);
    paintWarpedText(target, e.prst, e.adj, !!e.fromWordArt, lines, x, y, w, h, e.pxPerPt, (cw, ch) => this.scratch(cw, ch), rowsOf);
    if (layer && tileImg && e.tile) {
      const pat = this.tilePatternOf(layer, tileImg, e.tile.tile.params, e.tile.tile.scale, e.tile.tile.bx);
      if (pat) {
        layer.save();
        layer.globalCompositeOperation = "source-in";
        layer.fillStyle = pat;
        layer.fillRect(x - 4 * w, y - 4 * h, 9 * w, 9 * h);
        layer.restore();
      }
    }
    if (layer) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (e.shadow) {
        ctx.shadowColor = e.shadow.color;
        ctx.shadowBlur = e.shadow.blur;
        ctx.shadowOffsetX = e.shadow.dx;
        ctx.shadowOffsetY = e.shadow.dy;
      }
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
      layerBusy.delete(layer);
    }
  }
  /** The raster-op path of metafile.ts (1372-1385 `patBlt`): the operand bitmap is the brush (pixel 0), PATINVERT is the exact XOR. */
  metafileRop(ctx, tables, e, clipped) {
    const bytes = this.env.bitmap(e.operand);
    at(tables.bitmaps, e.operand, "bitmap");
    const rgb = bytes && bytes.length >= 3 ? [bytes[0], bytes[1], bytes[2]] : [0, 0, 0];
    const css = `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    const { x, y, w, h } = e.rect;
    const x0 = x, y0 = y, x1 = x + w, y1 = y + h;
    const r3 = e.rop >>> 16 & 255;
    if (r3 === 90 && xorRect(ctx, rgb, x0, y0, x1, y1, clipped)) return;
    const mix = r3 === 0 ? { color: "#000000" } : r3 === 255 ? { color: "#ffffff" } : r3 === 85 ? { color: "#ffffff", op: "difference" } : r3 === 240 ? { color: css } : r3 === 90 ? { color: css, op: "difference" } : void 0;
    if (!mix) return;
    ctx.save();
    if ("op" in mix && mix.op) ctx.globalCompositeOperation = mix.op;
    ctx.fillStyle = mix.color;
    ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.restore();
  }
  effect(ctx, list, tables, e, clipped) {
    switch (e.kind) {
      case "bevel": {
        if (!this.env.light) return;
        applyBevel(ctx, e, spanOf(list.paths, e.path, "paths"), this.scratch, this.env.light);
        return;
      }
      case "warp":
        this.paintWarp(ctx, tables, e);
        return;
      case "metafileRop":
        this.metafileRop(ctx, tables, e, clipped);
        return;
    }
  }
  // ------------------------------------------------------------------ the interpreter
  /**
   * Run the list. `frame` gives the slot values (positional over `list.slots`; missing = static). A throw inside a guarded
   * range is contained (that shape is skipped); a throw outside every range propagates after the saves are undone. `links`:
   * collect the clickable areas of what is drawn (0.9.4 `linkAreas`) — each linked run under the transform it is drawn with
   * (once: a run drawn again in a layer's fallback is not), each covering box at its item; the items of a re-emitted shape
   * (`replacements`) collect none.
   */
  paint(ctx, list, tables, frame, replacements, links) {
    const items = list.items;
    const n = items.length;
    const covers = links?.marks.covers ?? [];
    let coverAt = 0;
    const runsSeen = /* @__PURE__ */ new Set();
    const coversSeen = /* @__PURE__ */ new Set();
    const takeCovers = (at0, c) => {
      while (coverAt < covers.length && covers[coverAt].at <= at0) {
        const cv = covers[coverAt++];
        if (cv.at === at0 && !coversSeen.has(cv.shape)) {
          coversSeen.add(cv.shape);
          links.out.push({ target: null, shape: cv.shape, x: cv.x, y: cv.y, w: cv.w, h: cv.h, m: matrixOf(c) });
        }
      }
    };
    const markRun = (c, run) => {
      const mk = links.marks.runs.get(run);
      if (!mk || runsSeen.has(run) || !(mk.w > 0 && mk.h > 0)) return;
      runsSeen.add(run);
      const al = c.textAlign;
      const x = al === "center" ? mk.x - mk.w / 2 : al === "right" || al === "end" ? mk.x - mk.w : mk.x;
      links.out.push({ target: mk.target, shape: mk.shape, x, y: mk.y, w: mk.w, h: mk.h, m: matrixOf(c) });
    };
    const view = list.view;
    const m = { ox: view.ox, oy: view.oy, sw: view.sw, sh: view.sh };
    const main = { ctx, saves: 0, clips: [0], layer: -1 };
    let t = main;
    const stack = [];
    const layers = [];
    const regs = [];
    const slots = [];
    let itemDepth = 0;
    let range;
    const acquired = [];
    let pc = 0;
    let advCursor = 0;
    let cellFont;
    let cellEnd = 0, cellTop = 0;
    const skipTo = (from) => {
      let d = 1;
      for (let j = from; j < n; j++) {
        const op = items[j].op;
        if (op === "save" || op === "slotBegin") d++;
        else if (op === "restore" || op === "slotEnd") {
          d--;
          if (d === 0) return j + 1;
        }
      }
      return n;
    };
    const closeRange = () => {
      if (range && itemDepth === 1) range = void 0;
    };
    const openRange = (at0) => {
      if (itemDepth === 1 && !range) range = { itemDepth: 1, mainSaves: main.saves, layersAcquired: [...acquired], stackLen: stack.length, slotLen: slots.length, pc: at0 };
    };
    const afterLayerEnd = (from, layer) => {
      for (let j = from; j < n; j++) {
        const it = items[j];
        if (it.op === "layerEnd" && it.layer === layer) return j + 1;
      }
      return n;
    };
    const alphaK = (tt) => {
      let k = 1;
      for (const s of slots) if (s.target === tt && s.k !== 1) k *= s.k;
      return k;
    };
    const repair = (r) => {
      while (main.saves > r.mainSaves) {
        main.ctx.restore();
        main.saves--;
      }
      for (let i = acquired.length - 1; i >= 0; i--) {
        const li = acquired[i];
        if (r.layersAcquired.includes(li)) continue;
        this.discardLayer(main.ctx, li.lc);
        acquired.splice(i, 1);
      }
      stack.length = r.stackLen;
      slots.length = r.slotLen;
      t = stack.length ? stack[stack.length - 1] : main;
      main.clips.length = main.saves + 1;
      itemDepth = r.itemDepth;
    };
    while (pc < n) {
      try {
        while (pc < n) {
          const at0 = pc;
          const it = items[pc++];
          const c = t.ctx;
          if (links && coverAt < covers.length) takeCovers(at0, c);
          switch (it.op) {
            case "save": {
              openRange(at0);
              c.save();
              t.saves++;
              t.clips.push(t.clips[t.clips.length - 1] ?? 0);
              itemDepth++;
              break;
            }
            case "restore": {
              c.restore();
              if (t.saves > 0) {
                t.saves--;
                t.clips.pop();
              }
              itemDepth--;
              closeRange();
              break;
            }
            case "translate":
              c.translate(it.x, it.y);
              break;
            case "rotate":
              c.rotate(it.v);
              break;
            case "scale":
              c.scale(it.x, it.y);
              break;
            case "transform":
              c.transform(it.a, it.b, it.c, it.d, it.e, it.f);
              break;
            case "setTransform":
              c.setTransform(it.a, it.b, it.c, it.d, it.e, it.f);
              break;
            case "resetTransform":
              c.resetTransform();
              break;
            case "captureCtm": {
              if (it.v < 0 || it.v > 3) throw new RangeError(`register ${it.v}`);
              regs[it.v] = c.getTransform();
              break;
            }
            case "transformByInverseOf": {
              const r = regs[it.v];
              if (!r) throw new RangeError(`register ${it.v} not captured`);
              const inv = r.inverse();
              c.transform(inv.a, inv.b, inv.c, inv.d, inv.e, inv.f);
              break;
            }
            case "transformUnshape": {
              const r = regs[it.v];
              if (!r) throw new RangeError(`register ${it.v} not captured`);
              const u = c.getTransform().inverse().multiply(r);
              c.transform(u.a, u.b, u.c, u.d, u.e, u.f);
              break;
            }
            case "setTransformReg": {
              const r = regs[it.v];
              if (!r) throw new RangeError(`register ${it.v} not captured`);
              c.setTransform(r);
              break;
            }
            case "globalAlpha": {
              const k = slots.length ? alphaK(t) : 1;
              c.globalAlpha = k === 1 ? it.v : it.v * k;
              break;
            }
            case "globalAlphaMul":
              c.globalAlpha = c.globalAlpha * it.v;
              break;
            case "composite":
              c.globalCompositeOperation = it.v;
              break;
            case "filterSet":
              c.filter = it.v;
              break;
            case "filterNone":
              c.filter = "none";
              break;
            case "fillStyle": {
              const v = this.paintValue(c, list, tables, it.v);
              if (v !== void 0) c.fillStyle = v;
              break;
            }
            case "strokeStyle": {
              const v = this.paintValue(c, list, tables, it.v);
              if (v !== void 0) c.strokeStyle = v;
              break;
            }
            case "lineWidth":
              c.lineWidth = it.v;
              break;
            case "lineJoin":
              c.lineJoin = it.v;
              break;
            case "lineCap":
              c.lineCap = it.v;
              break;
            case "miterLimit":
              c.miterLimit = it.v;
              break;
            case "lineDash":
              c.setLineDash(spanOf(list.dashes, it, "dashes"));
              break;
            case "shadowColor":
              c.shadowColor = it.v;
              break;
            case "shadowBlur":
              c.shadowBlur = it.v;
              break;
            case "shadowOffset": {
              const mt = c.getTransform();
              c.shadowOffsetX = it.x.add + (it.x.axis === "a" ? mt.a : mt.b) * it.x.k;
              c.shadowOffsetY = it.y.add + (it.y.axis === "a" ? mt.a : mt.b) * it.y.k;
              break;
            }
            case "font":
              c.font = fontStr(this.env, at(tables.faces, it.face, "face"), it.sizePx);
              break;
            case "chartFont":
              c.font = chartFontStr(this.env, at(tables.faces, it.face, "face"), it.sizePx);
              break;
            // Sheet lists (frontier C4): `text-metrics.ts` CellFont string, or a literal font string (the headers)
            case "sheetFont": {
              if (it.css !== void 0) c.font = it.css;
              else if (it.font) {
                const face = at(tables.faces, it.font.face, "face");
                c.font = fontStrStack(this.env.cellFontStack ?? this.env.fontStack ?? DEFAULT_FONT_STACK, face, it.font.sizePx).replace(/^(italic )?/, it.italic ? "italic " : "");
              }
              break;
            }
            // `drawCellText` (text-metrics.ts:104-130) of one piece; the font and `textAlign` were set by the items before it
            case "glyphRun": {
              paintGlyphRun(c, list, it);
              advCursor = it.advances.start + it.advances.len;
              break;
            }
            // a plain cell text in one item (C4b): `save; beginPath; rect; clip; [font]; drawCellText; restore` from the fixed point
            case "cellText": {
              const k = 2 ** it.shift;
              const cw = it.cw / k, h = it.h / k;
              const x0 = it.rel ? cellEnd + it.x0 / k : it.x0 / k, top = it.rel ? cellTop + it.top / k : it.top / k;
              cellEnd = x0 + cw;
              cellTop = top;
              const d = list.advances, s0 = advCursor, nu = it.units;
              if (s0 + it.len > d.length || nu > it.len) throw new RangeError("cell text span out of range");
              advCursor += it.len;
              if (it.face !== void 0) cellFont = { face: it.face, ppem: it.ppem, italic: !!it.italic };
              c.save();
              c.beginPath();
              c.rect(x0 + 1, top + 1, Math.max(0, cw - 1), Math.max(0, h - 1));
              c.clip();
              if ((it.face !== void 0 || it.sameFont) && cellFont) {
                const face = at(tables.faces, cellFont.face, "face");
                c.font = fontStrStack(this.env.cellFontStack ?? this.env.fontStack ?? DEFAULT_FONT_STACK, face, cellFont.ppem).replace(/^(italic )?/, cellFont.italic ? "italic " : "");
              }
              let text = "";
              for (let i = 0; i < nu; i++) text += String.fromCharCode(d[s0 + i]);
              const nAdv = it.len - nu;
              let width = it.width;
              if (width === void 0) {
                width = 0;
                for (let i = 0; i < nAdv; i++) width += d[s0 + nu + i];
              }
              paintGlyphRunOf(c, text, d, s0 + nu, x0 + it.dx / k, top + it.dy / k, x0, x0 + cw, width, !!it.complex, !!it.mirrored);
              c.restore();
              break;
            }
            case "fillText": {
              if (it.text.start + it.text.len > list.texts.length) throw new RangeError("text span out of range");
              c.fillText(list.texts.slice(it.text.start, it.text.start + it.text.len), it.x, it.y);
              break;
            }
            case "textAlign":
              c.textAlign = it.v;
              break;
            case "textBaseline":
              c.textBaseline = it.v;
              break;
            case "imageSmoothing":
              c.imageSmoothingEnabled = it.v;
              break;
            case "beginPath":
              c.beginPath();
              break;
            case "appendPath":
              replayPath(c, spanOf(list.paths, it, "paths"));
              break;
            case "fill":
              c.fill(it.v);
              break;
            case "stroke":
              c.stroke();
              break;
            case "clip":
              c.clip(it.v);
              t.clips[t.clips.length - 1] = (t.clips[t.clips.length - 1] ?? 0) + 1;
              break;
            case "fillRect":
              c.fillRect(it.x, it.y, it.w, it.h);
              break;
            case "strokeRect":
              c.strokeRect(it.x, it.y, it.w, it.h);
              break;
            case "clearRect":
              c.clearRect(it.x, it.y, it.w, it.h);
              break;
            case "drawImage": {
              const img = this.image(tables, it.src);
              if (!img) break;
              if (it.s) c.drawImage(img, it.s.x, it.s.y, it.s.w, it.s.h, it.d.x, it.d.y, it.d.w, it.d.h);
              else c.drawImage(img, it.d.x, it.d.y, it.d.w, it.d.h);
              break;
            }
            case "prepare":
              this.image(tables, it.v);
              break;
            case "text": {
              this.drawText(c, list, tables, at(list.runs, it.v, "run"));
              if (links) markRun(c, it.v);
              break;
            }
            case "layerBegin": {
              if (it.layer < 0 || it.layer >= 16) throw new RangeError(`layer ${it.layer}`);
              const prev = items[at0 - 1];
              const shapeSlot = prev && prev.op === "slotBegin" ? slots[slots.length - 1] : void 0;
              const softLayer = shapeSlot !== void 0 && (shapeSlot.def.kind === "shape" && it.layer === 15 || shapeSlot.def.kind === "chartPart" && it.layer === 14);
              const pending = softLayer ? shapeSlot.soft : void 0;
              let lc = null;
              if (!softLayer || pending && pending.length) lc = this.acquireLayer(c);
              if (!lc) {
                if (pending && pending.length) {
                  const bx = shapeSlot.def.bx;
                  for (const s of pending) c.globalAlpha = c.globalAlpha * applyReveal(c, s.filter, s.q, bx.x, bx.y, bx.w, bx.h);
                }
                pc = Math.min(afterLayerEnd(pc, it.layer), n);
                break;
              }
              const old = layers[it.layer];
              if (old) {
                this.discardLayer(c, old.lc);
              }
              const li = { lc, fallbackEnd: it.fallbackEnd, begin: at0, ...softLayer ? { soft: shapeSlot } : {} };
              layers[it.layer] = li;
              acquired.push(li);
              stack.push(t);
              t = { ctx: lc, saves: 0, clips: [0], layer: it.layer };
              break;
            }
            case "layerEnd": {
              const li = layers[it.layer];
              if (!li || t.layer !== it.layer) break;
              t = stack.pop() ?? main;
              if (it.then === "composite") {
                const sh = li.soft;
                const bx = sh ? sh.def.bx : { x: 0, y: 0, w: 0, h: 0 };
                this.compositeLayer(t.ctx, li.lc, sh ? sh.soft : [], bx.x, bx.y, bx.w, bx.h);
                layers[it.layer] = void 0;
                const k = acquired.indexOf(li);
                if (k >= 0) acquired.splice(k, 1);
              }
              pc = Math.max(pc, Math.min(li.fallbackEnd, n));
              break;
            }
            case "drawLayer": {
              const li = layers[it.v];
              if (li) c.drawImage(li.lc.canvas, 0, 0);
              break;
            }
            case "releaseLayer": {
              const li = layers[it.v];
              if (li) {
                layerBusy.delete(li.lc);
                layers[it.v] = void 0;
                const k = acquired.indexOf(li);
                if (k >= 0) acquired.splice(k, 1);
              }
              break;
            }
            case "effect":
              this.effect(c, list, tables, at(list.effects, it.v, "effect"), (t.clips[t.clips.length - 1] ?? 0) > 0);
              break;
            case "slotBegin": {
              const def = at(list.slots, it.v, "slot");
              const value = frame?.values[it.v] ?? { t: "static" };
              if (value.t === "hidden" || value.t === "state" && !value.visible && (def.kind === "paragraph" || def.kind === "unit")) {
                pc = skipTo(pc);
                break;
              }
              if (def.kind === "unitGate") {
                if (value.t === "state" && !(value.visible && value.opacity > 0)) {
                  pc = skipTo(pc);
                  break;
                }
                slots.push({ def, soft: [], begin: at0, noSave: true, target: t, k: 1 });
                break;
              }
              if (def.kind === "boundsPass") {
                slots.push({ def, soft: [], begin: at0, noSave: true, target: t, k: 1 });
                break;
              }
              const rep = def.kind === "shape" ? replacements?.get(def.shape) : void 0;
              if (rep) {
                openRange(at0);
                this.paint(c, rep.list, tables, { values: rep.values });
                closeRange();
                pc = skipTo(pc);
                break;
              }
              const own = def.kind !== "chartPart";
              if (own) openRange(at0);
              const before = c.globalAlpha;
              if (own) {
                c.save();
                t.saves++;
                t.clips.push(t.clips[t.clips.length - 1] ?? 0);
                itemDepth++;
              }
              const run = { def, soft: [], begin: at0, target: t, k: 1, ...own ? {} : { noSave: true } };
              const soft = def.kind === "shape" || def.kind === "chartPart" ? run.soft : void 0;
              let ok = true;
              if (value.t === "shape") {
                if (value.op <= 0) ok = false;
                else {
                  if (value.op < 1) c.globalAlpha = c.globalAlpha * value.op;
                  if (value.all) ok = applyPart(c, value.all, def.base, def.bx.x, def.bx.y, def.bx.w, def.bx.h, m, def.baseRotRad, soft);
                }
              } else if (value.t === "state") {
                ok = applyPart(c, value, def.base, def.bx.x, def.bx.y, def.bx.w, def.bx.h, m, def.baseRotRad, soft);
              }
              if (!ok) {
                if (own) {
                  c.restore();
                  t.saves--;
                  t.clips.pop();
                  itemDepth--;
                  closeRange();
                }
                pc = skipTo(pc);
                break;
              }
              const after = c.globalAlpha;
              if (after !== before && before > 0) run.k = after / before;
              slots.push(run);
              break;
            }
            case "slotEnd": {
              if (!slots.length) throw new RangeError("slotEnd without slotBegin");
              const run = slots.pop();
              if (run.noSave) break;
              c.restore();
              if (t.saves > 0) {
                t.saves--;
                t.clips.pop();
              }
              itemDepth--;
              closeRange();
              break;
            }
            case "mediaFrame": {
              const f = this.env.mediaFrame?.(it.shape);
              const drawCropped = (im) => {
                const cr = it.crop;
                if (cr) {
                  const iw = imgW(im), ih = imgH(im);
                  c.drawImage(im, cr.l * iw, cr.t * ih, iw - (cr.l + cr.r) * iw, ih - (cr.t + cr.b) * ih, it.d.x, it.d.y, it.d.w, it.d.h);
                } else c.drawImage(im, it.d.x, it.d.y, it.d.w, it.d.h);
              };
              if (f && f.alpha >= 1) {
                drawCropped(f.image);
                break;
              }
              const p = it.poster;
              const poster = p ? this.image(tables, p.src) : null;
              if (!p || !poster) break;
              if (p.s) c.drawImage(poster, p.s.x, p.s.y, p.s.w, p.s.h, p.d.x, p.d.y, p.d.w, p.d.h);
              else c.drawImage(poster, p.d.x, p.d.y, p.d.w, p.d.h);
              if (f && f.alpha > 0 && f.alpha < 1) {
                c.save();
                c.globalAlpha = c.globalAlpha * f.alpha;
                drawCropped(f.image);
                c.restore();
              }
              break;
            }
          }
        }
      } catch (e) {
        if (!range) {
          repair({ itemDepth: 0, mainSaves: 0, layersAcquired: [], stackLen: 0, slotLen: 0, pc: 0 });
          throw e;
        }
        const r = range;
        range = void 0;
        repair(r);
        pc = skipTo(r.pc + 1);
      }
    }
    if (links && coverAt < covers.length) takeCovers(n, main.ctx);
    for (const li of acquired) layerBusy.delete(li.lc);
  }
};

// ../../../core/crates/uo-wasm/js/sheet-export.mjs
var STATUS3 = { 0: "ok", 3: "the workbook could not be read", 5: "invalid argument", 6: "no such sheet", 7: "a limit was reached", 8: "the workbook has no sheets", 10: "cancelled", 11: "null handle", 12: "the PDF could not be written", 14: "the export module is not available" };
var SheetExportError = class extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${STATUS3[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.status = status;
    this.detail = detail ?? "";
  }
};
var FORMATS = { csv: 0, tsv: 1, ods: 2, xml2003: 3, xml: 3, html: 4, markdown: 5, md: 5, pdf: 6 };
function hasSheetExportExports(w) {
  return typeof w.uo_sheet_export_open === "function";
}
var EXPORT_RESERVE_MIN = 16 << 20;
var EXPORT_RESERVE_PER_BYTE = 8;
var EXPORT_RESERVE_MAX = 512 << 20;
var exportReserveBytes = (len, scale = 1) => Math.min(EXPORT_RESERVE_MAX, Math.ceil(scale * (EXPORT_RESERVE_MIN + EXPORT_RESERVE_PER_BYTE * len)));
function localSerial(date = /* @__PURE__ */ new Date()) {
  return (date.getTime() - date.getTimezoneOffset() * 6e4) / 864e5 + 25569;
}
var enc2 = new TextEncoder();
var dec2 = new TextDecoder();
function encodeExportOptions(o = {}) {
  const parts = [];
  let size = 0;
  const push = (b) => {
    parts.push(b);
    size += b.length;
  };
  const u82 = (v) => push(Uint8Array.of(v & 255));
  const u32 = (v) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, true);
    push(b);
  };
  const i32 = (v) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v | 0, true);
    push(b);
  };
  const f64 = (v) => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, v, true);
    push(b);
  };
  const str = (s) => {
    if (s === void 0 || s === null) {
      u32(4294967295);
      return;
    }
    const b = enc2.encode(String(s));
    u32(b.length);
    push(b);
  };
  u32(1);
  const sheet = o.sheet;
  if (typeof sheet === "number") {
    i32(Number.isInteger(sheet) && sheet >= 0 && sheet <= 2147483647 ? sheet : 2147483647);
    str(null);
  } else if (typeof sheet === "string") {
    i32(-1);
    str(sheet);
  } else {
    i32(-1);
    str(null);
  }
  str(o.delimiter ?? null);
  u82(o.fullDocument ? 1 : 0);
  u82(o.pagination === "converter" ? 1 : 0);
  f64(o.marginPt ?? NaN);
  u32(o.defaultPaper ?? 0);
  f64(o.now ?? localSerial());
  str(o.fileName ?? null);
  str(o.filePath ?? null);
  u32(o.maxPages ?? 0);
  const L = o.locale;
  if (!L) u82(0);
  else {
    u82(1);
    str(L.decimal);
    str(L.group);
    for (const k of ["monthsShort", "monthsLong", "daysShort", "daysLong", "ampm"]) for (const s of L[k]) str(s);
    const b = Object.entries(L.builtins ?? {});
    u32(b.length);
    for (const [id, code] of b) {
      u32(Number(id));
      str(code);
    }
    str(L.sysDate ?? null);
    str(L.sysTime ?? null);
  }
  const all = new Uint8Array(size);
  let at2 = 0;
  for (const p of parts) {
    all.set(p, at2);
    at2 += p.length;
  }
  return all;
}
function bindSheetExport(w) {
  if (!hasSheetExportExports(w)) throw new SheetExportError(5, "bindSheetExport", "the module has no export exports (uo-sheet-export.wasm)");
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_sheet_export_free(ptr));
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
    if (signal?.aborted) throw new SheetExportError(10, what);
  };
  class SheetExportBook {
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
        w.uo_sheet_export_free(this.#ptr);
        this.#ptr = 0;
      }
    }
    #live() {
      if (!this.#ptr) throw new SheetExportError(11, "sheet export handle");
      return this.#ptr;
    }
    /** A TrueType font for the PDF exports (`PdfFontSource` of the TS: `{ bold, italic, name }`); kept until `clearFonts`. */
    addFont(bytes, f = {}) {
      const h = this.#live();
      const [p, n] = arg(bytes);
      const [np, nn] = arg(enc2.encode(f.name ?? ""));
      const st = w.uo_sheet_export_add_font(h, p, n, (f.bold ? 1 : 0) | (f.italic ? 2 : 0), np, nn);
      if (st !== 0) throw new SheetExportError(st, "addFont");
      this.#fonts++;
    }
    clearFonts() {
      w.uo_sheet_export_clear_fonts(this.#live());
      this.#fonts = 0;
    }
    get fontCount() {
      return this.#fonts;
    }
    /**
     * One export: `format` = `csv`, `tsv`, `ods`, `xml2003` (`xml`), `html`, `markdown` (`md`) or `pdf`; `o` = the options of the TS
     * exporters (`sheet` index or name, `locale` (FormatLocale), `delimiter`, `fullDocument`, `marginPt`) and of the C ABI's print
     * (`pagination` `'excel'` (the default) or `'converter'`, `now` (serial, default the host's local clock), `fileName`, `filePath`,
     * `defaultPaper`, `maxPages`), `signal` (an `AbortSignal` read before the work and before the bytes are handed over). Returns
     * the bytes (UTF-8 without a BOM for the text formats); throws `SheetExportError`.
     */
    export(format, o = {}) {
      const code = FORMATS[format];
      if (code === void 0) throw new SheetExportError(5, "export", `unknown format ${format}`);
      check(o.signal, format);
      const h = this.#live();
      const [p, n] = arg(encodeExportOptions(o));
      const before = w.memory.buffer.byteLength;
      const b = take(w.uo_sheet_export_run(h, code, p, n));
      grew = w.memory.buffer.byteLength !== before;
      if (b.status !== 0) throw new SheetExportError(b.status, format, dec2.decode(b.data));
      check(o.signal, format);
      return b.data;
    }
  }
  return {
    /**
     * Opens `bytes` (a `.xlsx`); `opts`: `trusted` (the default limits instead of the untrusted caps: a 2^24-cell dense grid, 100,000
     * pages), `rules` (`'excel'`, the default, or `'ts-strict'`: the frozen TS's reading of a malformed sheet, for the TS × Rust
     * harnesses), `reserveScale` (the heap reserve, `exportReserveBytes`), `signal`.
     */
    open(bytes, opts = {}) {
      check(opts.signal, "open");
      reserve(exportReserveBytes(bytes.length, opts.reserveScale ?? 1));
      const [p, n] = arg(bytes);
      const ptr = w.uo_sheet_export_open(p, n, (opts.trusted ? 1 : 0) | (opts.rules === "ts-strict" ? 2 : 0));
      if (ptr === 0) {
        const e = take(w.uo_sheet_export_error());
        throw new SheetExportError(e.status, "open", dec2.decode(e.data));
      }
      return new SheetExportBook(ptr);
    },
    lastGrew: () => grew,
    memoryBytes: () => w.memory.buffer.byteLength,
    /** the live bytes of the module's allocator (the `count` build), or null */
    liveBytes: () => w.uo_sheet_export_live_bytes ? Number(w.uo_sheet_export_live_bytes()) : null
  };
}

// ../../../core/crates/uo-wasm/js/sheet-engine.ts
var CHART_TAG = "";
var compiled = /* @__PURE__ */ new Map();
var instances = /* @__PURE__ */ new Map();
async function compileOf(src, signal) {
  const s = await src;
  if (typeof s === "string" || s instanceof URL || typeof Response !== "undefined" && s instanceof Response) {
    const res = typeof s === "string" || s instanceof URL ? await fetch(s, signal ? { signal } : {}) : s;
    if (!res.ok) throw new Error(`${res.url || "wasm"}: HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (typeof WebAssembly.compileStreaming === "function" && type === "application/wasm") return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(s);
}
var keyOf = (src) => typeof src === "string" ? src : src instanceof URL ? src.href : null;
function compileSheetWasm(src, signal) {
  const key = keyOf(src);
  if (key === null) return compileOf(src);
  let p = compiled.get(key);
  if (!p) {
    const q = compileOf(src, signal);
    p = q;
    compiled.set(key, q);
    q.catch(() => {
      if (compiled.get(key) === q) compiled.delete(key);
    });
  }
  return p;
}
function instantiateSheetWasm(src, signal) {
  const make = async () => WebAssembly.instantiate(await compileSheetWasm(src, signal), {});
  const key = keyOf(src);
  if (key === null) return make();
  let p = instances.get(key);
  if (!p) {
    const q = make();
    p = q;
    instances.set(key, q);
    q.catch(() => {
      if (instances.get(key) === q) instances.delete(key);
    });
  }
  return p;
}
var viewerSource;
var calcSource;
var xlsSource;
var exportSource;
var viewer = null;
var calc = null;
function remember(opts) {
  if (opts.wasm !== void 0) viewerSource ??= opts.wasm;
  if (opts.calcWasm !== void 0) calcSource ??= opts.calcWasm;
  if (opts.xlsWasm !== void 0) xlsSource ??= opts.xlsWasm;
  if (opts.exportWasm !== void 0) exportSource ??= opts.exportWasm;
}
var SNIFF_BYTES = 256 << 10;
var decoder = new TextDecoder();
var xlsCompiled = null;
async function convertXls(bytes, opts = {}) {
  remember(opts);
  if (xlsSource === void 0) throw new SheetError(14, "xls", "no .xls converter module configured");
  const src = xlsSource;
  xlsCompiled ??= compileSheetWasm(src).catch((e) => {
    xlsCompiled = null;
    throw e;
  });
  const module = await xlsCompiled;
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const conv = bindSheetXls((await WebAssembly.instantiate(module, {})).exports);
    try {
      return conv.convert(bytes, { reserveScale: scale });
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, 2 * conv.memoryBytes() / xlsReserveBytes(bytes.length));
    }
  }
}
var exportCompiled = null;
async function exportWorkbook(xlsx, format, o = {}, opts = {}) {
  remember(opts);
  if (exportSource === void 0) throw new SheetExportError(14, "export", "no export module configured");
  const src = exportSource;
  exportCompiled ??= compileSheetWasm(src).catch((e) => {
    exportCompiled = null;
    throw e;
  });
  const module = await exportCompiled;
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const ux = bindSheetExport((await WebAssembly.instantiate(module, {})).exports);
    try {
      const book = ux.open(xlsx, { trusted: o.trusted, rules: o.rules, reserveScale: scale, signal: o.signal });
      try {
        if (format === "pdf") for (const f of o.fonts ?? []) book.addFont(f.bytes, f);
        return book.export(format, { ...o, now: o.now ?? localSerial() });
      } finally {
        book.free();
      }
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, 2 * ux.memoryBytes() / exportReserveBytes(xlsx.length));
    }
  }
}
function sheetMeasurer(host) {
  const ctx = host.measureContext();
  const css = (f) => {
    const alt = f.alt ? `${f.name}|${f.alt}` : f.name;
    return `${f.italic ? "italic " : ""}${f.bold ? "700 " : "400 "}${f.ppem}px ${host.fontStack(alt, f.bold, f.italic)}`;
  };
  const use = (f) => {
    const c = css(f);
    if (ctx.font !== c) ctx.font = c;
  };
  return {
    advance: (f, cp) => {
      use(f);
      return Math.round(ctx.measureText(String.fromCodePoint(cp)).width);
    },
    width: (f, t) => {
      use(f);
      return Math.round(ctx.measureText(t).width);
    },
    box: (f) => {
      use(f);
      const m = ctx.measureText("Hg");
      return [m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN];
    }
  };
}
var SheetFrames = class _SheetFrames {
  #src;
  #tables = newTables();
  #painter = null;
  #host = null;
  /** the part of each media index of the current stream generation */
  #partOf = /* @__PURE__ */ new Map();
  #images = /* @__PURE__ */ new Map();
  #sizes = /* @__PURE__ */ new Map();
  #decoding = /* @__PURE__ */ new Map();
  #blobs = /* @__PURE__ */ new Map();
  #metricsSet = false;
  constructor(src) {
    this.#src = src;
  }
  /** The metric families of the workbook's font names, once (C4b-8: a family the browser lacks is measured as Arial). */
  ensureMetrics(host) {
    if (this.#metricsSet || !host.metricFamily) return;
    this.#metricsSet = true;
    this.#src.setMetrics(this.#src.fontNames().map((n) => [n, host.metricFamily(n)]));
  }
  /** The metric families are sent again by the next `ensureMetrics` (fonts arrived after the first frame). */
  resetMetrics() {
    this.#metricsSet = false;
  }
  /** Resolves when the pictures asked so far are decoded (or failed). */
  async settled() {
    while (this.#decoding.size) await Promise.all([...this.#decoding.values()]);
  }
  /** The stack of a drawing face: a chart face (tagged) takes `paintChart`'s stack, a shape face the host's shape stack. */
  static stack(host, family, bold, italic) {
    if (family.startsWith(CHART_TAG)) return `'${family.slice(1)}', Calibri, 'Liberation Sans', Arial, sans-serif`;
    return (host.shapeFontStack ?? host.fontStack)(family, bold, italic);
  }
  #part(index) {
    const p = this.#partOf.get(index);
    if (p !== void 0) return { part: p, bytes: null };
    const m = this.#src.media(index);
    if (!m) return null;
    this.#partOf.set(index, m.part);
    return m;
  }
  /** The decoded picture of `tables.media[index]` (null while it decodes or when it cannot be decoded). */
  #image(index, host) {
    const p = this.#part(index);
    if (!p) return null;
    const hit = this.#images.get(p.part);
    if (hit !== void 0) return hit;
    this.#decode(index, host, p);
    return null;
  }
  #decode(index, host, known) {
    const p = known ?? this.#part(index);
    if (!p) {
      this.#src.setImageSize(index, 0, 0);
      return;
    }
    const part = p.part;
    const done = this.#sizes.get(part);
    if (done) {
      this.#src.setImageSize(index, done[0], done[1]);
      return;
    }
    if (this.#decoding.has(part)) return;
    const bytes = p.bytes ?? this.#src.media(index)?.bytes ?? null;
    if (!bytes || typeof createImageBitmap !== "function") {
      this.#images.set(part, null);
      this.#sizes.set(part, [0, 0]);
      this.#src.setImageSize(index, 0, 0);
      return;
    }
    const ext = (part.split(".").pop() ?? "").toLowerCase();
    const type = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "svg" ? "image/svg+xml" : `image/${ext}`;
    const job = createImageBitmap(new Blob([bytes], { type })).then(
      (img) => {
        this.#images.set(part, img);
        this.#sizes.set(part, [img.width, img.height]);
      },
      () => {
        this.#images.set(part, null);
        this.#sizes.set(part, [0, 0]);
      }
    ).finally(() => {
      this.#decoding.delete(part);
      if (this.#src.freed) return;
      const s = this.#sizes.get(part) ?? [0, 0];
      if (this.#partOf.get(index) === part) this.#src.setImageSize(index, s[0], s[1]);
      host.invalidate?.();
    });
    this.#decoding.set(part, job);
  }
  /** The answers of the drawings' requests (the Slides module's rules: `slides-engine.ts` `#answers`). */
  answers(reqs, host) {
    const ctx = host.measureContext();
    const kern = ctx.fontKerning !== void 0;
    const font = (f, px) => `${f.italic ? "italic " : ""}${f.bold ? "700 " : "400 "}${px}px ${_SheetFrames.stack(host, f.family, f.bold, f.italic)}`;
    const out = [];
    for (const r of reqs) {
      if (r.kind === "charAt1000" || r.kind === "kernAt1000") {
        ctx.font = font(r.face, 1e3);
        const prev = ctx.fontKerning;
        if (kern) ctx.fontKerning = "none";
        const w0 = ctx.measureText(r.kind === "charAt1000" ? r.ch : r.text).width;
        if (r.kind === "charAt1000") out.push(w0);
        else {
          if (kern) ctx.fontKerning = "normal";
          out.push(w0, ctx.measureText(r.text).width);
        }
        if (kern) ctx.fontKerning = prev;
      } else if (r.kind === "width" || r.kind === "metrics") {
        ctx.font = r.face.family === "" ? "10px sans-serif" : font(r.face, r.sizePx);
        const prevK = ctx.fontKerning, prevL = ctx.letterSpacing;
        if (kern && r.kerning !== "current") ctx.fontKerning = r.kerning;
        if (prevL !== void 0) ctx.letterSpacing = `${r.letterSpacingPx}px`;
        const m = ctx.measureText(r.text);
        if (kern && r.kerning !== "current") ctx.fontKerning = prevK;
        if (prevL !== void 0) ctx.letterSpacing = prevL;
        if (r.kind === "width") out.push(m.width);
        else out.push(m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN);
      } else if (r.kind === "metaText") {
        ctx.font = r.font;
        const m = ctx.measureText(r.text);
        out.push(m.width, m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN);
      } else if (r.kind === "metaDecode") {
        const hit = this.#blobs.get(r.key);
        if (hit) out.push(hit.width, hit.height);
        else {
          out.push(NaN, NaN);
          if (hit === void 0 && typeof createImageBitmap === "function") {
            this.#blobs.set(r.key, null);
            void createImageBitmap(new Blob([r.data])).then((b) => {
              this.#blobs.set(r.key, b);
              host.invalidate?.();
            }, () => {
            });
          }
        }
      } else if (r.kind === "fontAvailable") {
        ctx.font = `40px ${r.family}`;
        const a = ctx.measureText("mmmmmmmmmmlli").width;
        ctx.font = "40px monospace";
        out.push(a !== ctx.measureText("mmmmmmmmmmlli").width ? 1 : 0);
      } else if (r.kind === "imageSize") {
        this.#partOf.set(r.media, r.part);
        const s = this.#sizes.get(r.part);
        if (s) out.push(s[0], s[1]);
        else {
          out.push(0, 0);
          this.#decode(r.media, host);
        }
      }
    }
    return out;
  }
  #painterFor(host) {
    if (!this.#painter || this.#host !== host) {
      this.#host = host;
      const src = this.#src;
      this.#painter = new SlidesPainter({
        fontStack: (f, b, i) => _SheetFrames.stack(host, f, b, i),
        cellFontStack: (f, b, i) => host.fontStack(f, b, i),
        media: (index) => this.#image(index, host),
        bitmap: (index) => {
          const t = this.#tables.bitmaps[index];
          return t && !src.isRecipe(t.data) ? src.bitmap(t.data) : null;
        },
        recipe: (index) => {
          const t = this.#tables.bitmaps[index];
          return t && src.isRecipe(t.data) ? src.bitmap(t.data) : null;
        },
        decodeBlob: (data) => this.#blobs.get(bitmapKeyOf(data)) ?? null
      });
    }
    return this.#painter;
  }
  #decodeList(bytes) {
    const gen = this.#tables.generation;
    const list = decodeSlidesList(bytes, this.#tables);
    if (this.#tables.generation !== gen) this.#partOf.clear();
    return list;
  }
  /** Paints one frame on `ctx` (whose transform is the caller's identity). */
  paint(ctx, q, host) {
    const bytes = this.#src.viewport(q, sheetMeasurer(host), (reqs) => this.answers(reqs, host));
    const list = this.#decodeList(bytes);
    this.#painterFor(host).paint(ctx, list, this.#tables, void 0);
  }
  /** `renderRegionToCanvas`: columns 1..nCols × rows 1..nRows of `sheet` at zoom 1 on `canvas` (resized to the region); `{ w, h }`. */
  region(canvas, sheet, nCols, nRows, host) {
    const r = this.#src.region(sheet, nCols, nRows, sheetMeasurer(host), (reqs) => this.answers(reqs, host));
    const list = this.#decodeList(r.bytes);
    canvas.width = r.w;
    canvas.height = r.h;
    const ctx = canvas.getContext("2d");
    if (ctx) this.#painterFor(host).paint(ctx, list, this.#tables, void 0);
    return { w: r.w, h: r.h };
  }
};
var formatter = null;
function currentFormatter() {
  if (formatter) return formatter;
  const u = viewer ?? calc;
  if (u) formatter = u;
  return formatter;
}
function rememberFormatter(exports) {
  if (!formatter && typeof exports.uo_sheet_format_numeric === "function") formatter = bindSheet(exports);
}
function bitmapKeyOf(d) {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(d.length / 4096));
  for (let i = 0; i < d.length; i += step) {
    h ^= d[i];
    h = Math.imul(h, 16777619);
  }
  for (let i = Math.max(0, d.length - 64); i < d.length; i++) {
    h ^= d[i];
    h = Math.imul(h, 16777619);
  }
  return `${d.length}:${(h >>> 0).toString(36)}`;
}

// ../../../core/crates/uo-wasm/js/sheet-editor.mjs
var STATUS4 = { 0: "ok", 3: "the workbook could not be read", 5: "invalid argument", 6: "no such sheet", 10: "the list did not encode", 11: "null handle", 12: "measurements needed", 13: "the save failed" };
var SheetEditError = class extends Error {
  constructor(status, what, detail) {
    super(`${what}: ${status === 0 ? "refused" : STATUS4[status] ?? status}${detail ? ` (${detail})` : ""}`);
    this.status = status;
    this.detail = detail ?? "";
  }
};
function hasSheetEditorExports(w) {
  return typeof w.uo_sheet_edit_open === "function";
}
var dec3 = new TextDecoder();
var enc3 = new TextEncoder();
function bindSheetEditor(w) {
  if (!hasSheetEditorExports(w)) throw new SheetEditError(5, "bindSheetEditor", "the module has no editor exports (uo-sheet-editor.wasm)");
  const r = bindRender(w);
  const { Buf, put } = r;
  const registry = new FinalizationRegistry((ptr) => w.uo_sheet_edit_free(ptr));
  const take = (ptr) => new Buf(ptr).take();
  const dv = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const MAX_ROUNDS = 8;
  const readFont = readFontDesc;
  class SheetEditor {
    #ptr;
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
        w.uo_sheet_edit_free(this.#ptr);
        this.#ptr = 0;
      }
    }
    #live() {
      if (!this.#ptr) throw new SheetEditError(11, "sheet editor handle");
      return this.#ptr;
    }
    /** One command: `op` and its arguments (strings; numbers are written as text). Returns `{ result, state }`; a refusal throws. */
    cmd(op, ...args) {
      const esc = (a) => a === void 0 || a === null ? "" : String(a).replace(/\\/g, "\\\\").replace(/\t/g, "\\t");
      const line = [op, ...args.map(esc)].join("	");
      const [p, n] = arg(enc3.encode(line));
      const b = take(w.uo_sheet_edit_cmd(this.#live(), p, n));
      if (b.status !== 0) throw new SheetEditError(b.status, op);
      const j = JSON.parse(dec3.decode(b.data));
      if (!j.ok) {
        const e = new SheetEditError(0, op, j.error);
        e.state = j.state;
        throw e;
      }
      return { result: j.result, state: j.state };
    }
    /** The state of the session (selection, sheets, undo/redo, dirty, panes, grid lines, the formula bar, the editor, `fit`: the row
     * fit waits for measurements). */
    state() {
      return this.cmd("state").state;
    }
    /**
     * A command whose answer may need the session's measurements (`{"$need":1}`: `displays`): the table is answered with `m` (the
     * fit protocol) and the command asked again.
     */
    query(m, op, ...args) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const r2 = this.cmd(op, ...args);
        const x = r2.result;
        if (!(x && typeof x === "object" && !Array.isArray(x) && x.$need)) return r2;
        this.#fitAnswer(m);
      }
      throw new SheetEditError(12, op, "does not settle");
    }
    /** Answers the session's measurement table (the row fit of wrapped text, `debugCellDisplays`) with `m`. */
    #fitAnswer(m) {
      const needs = decodeNeeds(take(w.uo_sheet_edit_fit_needs(this.#live())).data);
      if (!needs.texts.length && !needs.boxes.length) return false;
      const fonts = /* @__PURE__ */ new Map();
      const fontOf = (id) => {
        let f = fonts.get(id);
        if (!f) {
          const b = take(w.uo_sheet_edit_fit_font(this.#live(), id));
          if (b.status !== 0) throw new SheetEditError(b.status, "fit font");
          f = readFontDesc(b.data);
          fonts.set(id, f);
        }
        return f;
      };
      const [p, n] = arg(encodeAnswers(needs, fontOf, m));
      const st = w.uo_sheet_edit_fit_provide(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, "fit provide");
      return true;
    }
    /**
     * The row fit that waited for measurements (`state.fit`): answers the session's table with `m` and fits again, until it settles
     * (S2: the measurer of the editor module). Returns the last state.
     */
    settleFit(m, state) {
      let st = state ?? this.state();
      for (let i = 0; i < MAX_ROUNDS && st.fit; i++) {
        this.#fitAnswer(m);
        st = this.cmd("refit").state;
      }
      return st;
    }
    /** The whole-text widths the autofit of `cols` (comma-separated; empty = the selection) needs: measured by `width(font, text)`
     * and given to the session (S2). */
    provideAutofit(cols, width) {
      const needs = this.cmd("autofit_needs", cols ?? "").result;
      if (!needs.length) return 0;
      const args = [];
      for (const [key, name, size, bold, italic, text] of needs) args.push(key, text, String(width({ name, sizePt: size, bold, italic }, text)));
      this.cmd("text_widths", ...args);
      return needs.length;
    }
    /** The `.xlsx` bytes (the surgical save). */
    save() {
      const b = take(w.uo_sheet_edit_save(this.#live()));
      if (b.status !== 0) throw new SheetEditError(b.status, "save", dec3.decode(b.data));
      return b.data;
    }
    /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
    replacedTextParts() {
      if (typeof w.uo_sheet_edit_replaced_text !== "function") return [];
      const b = take(w.uo_sheet_edit_replaced_text(this.#live()));
      return b.status === 0 ? dec3.decode(b.data).split("\n").filter((l) => l) : [];
    }
    setAccent(css) {
      const [p, n] = arg(enc3.encode(css));
      w.uo_sheet_edit_set_accent(this.#live(), p, n);
    }
    font(id) {
      const b = take(w.uo_sheet_edit_font(this.#live(), id));
      if (b.status !== 0) throw new SheetEditError(b.status, "font");
      return readFont(b.data);
    }
    /** Answers the viewer's cell measurements (after a status 12) with `m`, then the drawings' requests with `answer`. */
    #answer(m, answer) {
      const needs = decodeNeeds(take(w.uo_sheet_edit_needs(this.#live())).data);
      const fonts = /* @__PURE__ */ new Map();
      const fontOf = (id) => {
        let f = fonts.get(id);
        if (!f) {
          f = this.font(id);
          fonts.set(id, f);
        }
        return f;
      };
      const [p, n] = arg(encodeAnswers(needs, fontOf, m));
      const st = w.uo_sheet_edit_provide(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, "provide");
      const reqs = this.dmlNeeds();
      if (reqs.length) {
        const nums = answer ? answer(reqs) : null;
        if (!nums) throw new SheetEditError(12, "viewport", "drawing measurements not answered");
        this.dmlAnswer(nums);
      }
    }
    /** One frame of view `q.sheet` (the session's sheet index): a message of the Slides list stream; `answer(requests)` answers the
     * drawings' measurements (the viewer's protocol). */
    viewport(q, m, answer) {
      const s = q.selection ?? [1, 1, 1, 1, 1, 1];
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_viewport(this.#live(), q.sheet, q.width, q.height, q.dpr ?? 1, q.scrollX ?? 0, q.scrollY ?? 0, q.zoom ?? 1, s[0], s[1], s[2], s[3], s[4], s[5], q.capture ? 1 : 0, q.editing?.[0] ?? 0, q.editing?.[1] ?? 0));
        if (b.status === 0) return b.data;
        if (b.status !== 12) throw new SheetEditError(b.status, "viewport");
        this.#answer(m, answer);
      }
      throw new SheetEditError(12, "viewport", "does not settle");
    }
    /** `{ width, height }` of view `sheet` at zoom 1 (px). */
    extent(sheet, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_extent(this.#live(), sheet));
        if (b.status === 0) {
          const d = dv(b.data);
          return { width: d.getFloat64(0, true), height: d.getFloat64(8, true) };
        }
        if (b.status !== 12 || !m) return null;
        this.#answer(m, answer);
      }
      return null;
    }
    /** The column and row edges of view `sheet` at `zoom` (`{ xs, ys }`; `which` 1 = columns, 2 = rows, 0 = both), the extents grown to
     * `minCols` × `minRows`; null when there is no such view. */
    edges(sheet, zoom, minCols, minRows, which, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_edges(this.#live(), sheet, zoom, minCols >>> 0, minRows >>> 0, which >>> 0));
        if (b.status === 0) return decodeEdges(b.data);
        if (b.status !== 12 || !m) return null;
        this.#answer(m, answer);
      }
      return null;
    }
    /** `renderRegionToCanvas`: `{ w, h, bytes }` of columns 1..nCols × rows 1..nRows of view `sheet` at zoom 1. */
    region(sheet, nCols, nRows, m, answer) {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const b = take(w.uo_sheet_edit_region(this.#live(), sheet, nCols >>> 0, nRows >>> 0));
        if (b.status === 0) return decodeRegion(b.data);
        if (b.status !== 12) throw new SheetEditError(b.status, "region");
        this.#answer(m, answer);
      }
      throw new SheetEditError(12, "region", "does not settle");
    }
    /** The drawings' measurement requests of the last status-12 frame. */
    dmlNeeds() {
      return decodeDmlNeeds(take(w.uo_sheet_edit_dml_needs(this.#live())).data);
    }
    /** The answers to `dmlNeeds()` (numbers, in order). */
    dmlAnswer(nums) {
      const f = Float64Array.from(nums);
      const [p, n] = arg(new Uint8Array(f.buffer));
      const st = w.uo_sheet_edit_dml_answer(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, "dml answer");
    }
    /** A picture finished decoding: its natural size (0, 0 = it failed). */
    setImageSize(media, wpx, hpx) {
      w.uo_sheet_edit_set_image_size(this.#live(), media, wpx, hpx);
    }
    /** A picture of the list (`tables.media[index]`): `{ part, bytes }` or null. */
    media(index) {
      const b = take(w.uo_sheet_edit_media(this.#live(), index));
      if (b.status !== 0) return null;
      const k = dv(b.data).getUint32(0, true);
      return { part: dec3.decode(b.data.subarray(4, 4 + k)), bytes: b.data.slice(4 + k) };
    }
    /** Whether bitmap `handle` is a metafile/PICT/TIFF recipe rather than RGBA. */
    isRecipe(handle) {
      return w.uo_sheet_edit_is_recipe(this.#live(), handle) === 1;
    }
    /** The drawings' rules: `true` = the frozen TS behaviour (parity harnesses), else the Office-measured ones. */
    setTsRules(on) {
      w.uo_sheet_edit_set_rules(this.#live(), on ? 1 : 0);
    }
    /** The font names of the styles. */
    fontNames() {
      const b = take(w.uo_sheet_edit_font_names(this.#live()));
      return b.status === 0 && b.data.length ? dec3.decode(b.data).split("\n") : [];
    }
    /** The metric family of each name (`[[name, metric]]`, as the viewer's). */
    setMetrics(pairs) {
      const [p, n] = arg(enc3.encode(pairs.map(([a, b]) => `${a}	${b}`).join("\n")));
      const st = w.uo_sheet_edit_set_metrics(this.#live(), p, n);
      if (st !== 0) throw new SheetEditError(st, "metrics");
    }
    /** The RGBA bytes of a bitmap handle of the stream. */
    bitmap(handle) {
      const b = take(w.uo_sheet_edit_bitmap(this.#live(), handle));
      return b.status === 0 ? b.data : null;
    }
  }
  const cap = (v) => (v == null ? 0 : Math.min(Math.max(Math.floor(Number(v)) || 0, 0), 4294967295)) >>> 0;
  return {
    /**
     * Opens `bytes` (empty = the blank workbook); `opts`: `locale` (the `formula-locale`), `clock`, `nowSerial`, `seed`, `rules`
     * (`'excel'`, the default, or `'ts-strict'`: the frozen TS's behaviour, for the TS × Rust harnesses only), `historyMaxSteps` and
     * `historyMaxBytes` (the undo history's caps; absent or 0: 100 steps, 64 MiB; at most 2^32 − 1 bytes).
     */
    open(bytes, opts = {}) {
      const c = opts.clock ?? { year: 2025, month: 1, day: 15, seconds: 43200 };
      const [p, n] = arg(bytes ?? new Uint8Array());
      const [lp, ln] = arg(enc3.encode(opts.locale ?? "pt-BR"));
      const ptr = w.uo_sheet_edit_open(
        p,
        n,
        lp,
        ln,
        c.year,
        c.month,
        c.day,
        c.seconds,
        opts.nowSerial ?? 45672.5,
        (opts.seed ?? 1) >>> 0,
        opts.rules === "ts-strict" ? 1 : 0,
        cap(opts.historyMaxSteps),
        cap(opts.historyMaxBytes)
      );
      if (ptr === 0) {
        const e = take(w.uo_sheet_edit_error());
        throw new SheetEditError(e.status, "open", dec3.decode(e.data));
      }
      return new SheetEditor(ptr);
    },
    liveBytes: () => w.uo_sheet_edit_live_bytes ? Number(w.uo_sheet_edit_live_bytes()) : 0
  };
}

// ../../../core/crates/uo-wasm/js/sheet-editor-engine.ts
var current = null;
var loading = null;
var rules = "excel";
function loadSheetEditorModule(opts) {
  if (opts.rules) rules = opts.rules;
  if (current) return Promise.resolve(new SheetEditorModule(current));
  loading ??= (async () => {
    if (opts.wasm === void 0) throw new Error("loadSheetEditorModule: no wasm source");
    const instance = await instantiateSheetWasm(opts.wasm);
    current = bindSheetEditor(instance.exports);
    rememberFormatter(instance.exports);
    return current;
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading.then((u) => new SheetEditorModule(u));
}
function currentSheetEditorModule() {
  return current ? new SheetEditorModule(current) : null;
}
var SheetEditorModule = class {
  #ue;
  constructor(ue) {
    this.#ue = ue;
  }
  /** Opens a workbook for editing (`locale` = the `formula-locale`; empty bytes = the blank workbook). */
  open(bytes, opts = {}) {
    return new SheetEditBook(this.#ue.open(bytes, { ...opts, rules }));
  }
};
var SheetEditBook = class {
  #e;
  #frames;
  constructor(e) {
    this.#e = e;
    this.#frames = new SheetFrames({
      get freed() {
        return e.freed;
      },
      viewport: (q, m, answer) => e.viewport(q, m, answer),
      region: (sheet, nCols, nRows, m, answer) => e.region(sheet, nCols, nRows, m, answer),
      media: (i) => e.media(i),
      setImageSize: (i, w, h) => e.setImageSize(i, w, h),
      isRecipe: (h) => e.isRecipe(h),
      bitmap: (h) => e.bitmap(h),
      fontNames: () => e.fontNames(),
      setMetrics: (pairs) => e.setMetrics(pairs)
    });
  }
  get freed() {
    return this.#e.freed;
  }
  free() {
    this.#e.free();
  }
  /** One command (`op` + arguments); `{ result, state }`; a refusal throws `SheetEditError` (status 0, `state` attached). */
  cmd(op, ...args) {
    return this.#e.cmd(op, ...args.map((a) => typeof a === "boolean" ? a ? "1" : "0" : a));
  }
  /** A command whose answer may need the session's measurements (`displays`): answered with the host's canvas and asked again. */
  query(host, op, ...args) {
    return this.#e.query(sheetMeasurer(host), op, ...args);
  }
  /** The row fit that waited for measurements (`state.fit`): measured with the host's canvas until it settles; the last state. */
  settleFit(host, state) {
    return this.#e.settleFit(sheetMeasurer(host), state);
  }
  /** The whole-text widths of the autofit of `cols` (`a,b,c`; empty = the selection), measured as the TS `autofitCol` does. */
  provideAutofit(cols, width) {
    return this.#e.provideAutofit(cols, width);
  }
  state() {
    return this.#e.state();
  }
  save() {
    return this.#e.save();
  }
  /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
  replacedTextParts() {
    return this.#e.replacedTextParts();
  }
  setAccent(css) {
    this.#e.setAccent(css);
  }
  /** The drawings and charts with the frozen TS rules (`true`; the parity harnesses) or the Office-measured ones (default). */
  setTsRules(on) {
    this.#e.setTsRules(on);
  }
  /** The font names of the workbook's styles. */
  fontNames() {
    return this.#e.fontNames();
  }
  /** The facts of view `index` (merges, comments, links, list validations, panes, grid lines, the names, the Normal font). */
  info(index) {
    try {
      return this.cmd("info", index).result;
    } catch {
      return null;
    }
  }
  /** The metric families are sent again at the next frame (fonts arrived: a family the browser lacked may be there now). */
  resetMetrics() {
    this.#frames.resetMetrics();
  }
  /** The viewer's `activate`: the metric families once (the editor activates the sheet of each frame itself). */
  activate(_index, host) {
    this.#frames.ensureMetrics(host);
  }
  extent(sheet, host) {
    this.#frames.ensureMetrics(host);
    return this.#e.extent(sheet, sheetMeasurer(host), (reqs) => this.#frames.answers(reqs, host));
  }
  /** The column and row edges of view `sheet` at `zoom` (`which` 1 = columns, 2 = rows, 0 = both), the extents grown to `minCols` ×
   * `minRows` (the shell's `recalcGrid` from the painting viewer's grid). */
  edges(sheet, zoom, minCols, minRows, which, host) {
    this.#frames.ensureMetrics(host);
    return this.#e.edges(sheet, zoom, minCols, minRows, which, sheetMeasurer(host), (reqs) => this.#frames.answers(reqs, host));
  }
  /** `renderRegionToCanvas` of view `sheet`. */
  region(canvas, sheet, nCols, nRows, host) {
    this.#frames.ensureMetrics(host);
    return this.#frames.region(canvas, sheet, nCols, nRows, host);
  }
  /** Resolves when the pictures asked so far are decoded. */
  settled() {
    return this.#frames.settled();
  }
  /** Paints one frame of view `q.sheet` on `ctx` (the session's sheet index). */
  paint(ctx, q, host) {
    this.#frames.ensureMetrics(host);
    this.#frames.paint(ctx, q, host);
  }
};

// src/rust-engine.ts
registerRustFormatter(currentFormatter);
var EDITOR_WASM_FILE = "uo-sheet-editor.wasm";
var XLS_WASM_FILE = "uo-xls.wasm";
var EXPORT_WASM_FILE = "uo-sheet-export.wasm";
function withDefaults(s) {
  return {
    xlsWasm: s?.xlsWasm ?? new URL(XLS_WASM_FILE, import.meta.url),
    exportWasm: s?.exportWasm ?? new URL(EXPORT_WASM_FILE, import.meta.url)
  };
}
var editorWasm = (s) => s?.wasm ?? new URL(EDITOR_WASM_FILE, import.meta.url);
function isLegacyWorkbook(bytes) {
  return isCompoundFile(bytes);
}
function xlsToXlsx(bytes, source) {
  return convertXls(bytes, withDefaults(source));
}
async function preloadSheetEditor(source) {
  await loadSheetEditorModule({ wasm: editorWasm(source), ...source?.rules ? { rules: source.rules } : {} });
}
function openSheetEditor(bytes, locale, _source) {
  const m = currentSheetEditorModule();
  if (!m) throw new Error("universal-sheet: the editor module is not instantiated");
  return m.open(bytes, { locale, seed: Math.random() * 4294967295 >>> 0 || 1 });
}
async function loadNumericFormatter(source) {
  await preloadSheetEditor(source);
}
var EXPORT_FORMAT = { pdf: "pdf", ods: "ods", csv: "csv", tsv: "tsv", html: "html", md: "markdown", xml: "xml2003" };
function exportXlsx(xlsx, kind, o, source) {
  const format = EXPORT_FORMAT[kind];
  if (!format) return Promise.reject(new Error(`export: unknown kind ${kind}`));
  return exportWorkbook(xlsx, format, o, withDefaults(source));
}
export {
  exportXlsx,
  isLegacyWorkbook,
  loadNumericFormatter,
  openSheetEditor,
  preloadSheetEditor,
  xlsToXlsx
};
