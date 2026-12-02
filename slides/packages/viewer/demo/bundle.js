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

// ../../../core/crates/uo-wasm/js/render.mjs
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
    const dec2 = (b, what, f) => {
      const d = lenient(b, what);
      return d ? f(d) : null;
    };
    return {
      fxLayer: (page, item, ppt) => dec2(ops.fxLayers(page, item, ppt), "fxLayers", decoders.fxLayer),
      fxLayerSet: (page, item, ppt) => dec2(ops.fxLayerSet(page, item, ppt), "fxLayerSet", decoders.fxLayerSet),
      pattern: (page, item) => dec2(ops.pattern(page, item), "pattern", decoders.pattern),
      rectGradient: (page, item) => {
        const d = lenient(ops.rectGradient(page, item), "rectGradient", [5]);
        return d ? decoders.raster(d) : null;
      },
      blipTiles: (page, item) => dec2(ops.blipTiles(page, item), "blipTiles", decoders.blipTiles),
      pageFillTileTw: (page, devicePxTw) => dec2(ops.pageFillTileTw(page, devicePxTw), "pageFillTileTw", decoders.pair),
      pageFillRaster: (page) => dec2(ops.pageFillRaster(page), "pageFillRaster", decoders.raster),
      pictureBounds: (page, item) => dec2(ops.pictureBounds(page, item), "pictureBounds", decoders.bounds),
      picturePolys: (page, item, ppt, ox, oy) => dec2(ops.picturePolys(page, item, ppt, ox, oy), "picturePolys", decoders.polygons),
      pictureSilhouette: (page, item, ppt, ox, oy, W, H) => dec2(ops.pictureSilhouette(page, item, ppt, ox, oy, W, H), "pictureSilhouette", decoders.mask),
      pictureBevel: (page, item, ppt, ox, oy, W, H, rgba) => lenient(ops.pictureBevel(page, item, ppt, ox, oy, W, H, rgba), "pictureBevel"),
      pictureAdjust: (page, item, rgba) => lenient(ops.pictureAdjust(page, item, rgba), "pictureAdjust"),
      outerShadow: (page, item, sil, W, H, box, dirDeg, ppt) => dec2(ops.outerShadow(page, item, sil, W, H, box, dirDeg, ppt), "outerShadow", decoders.mask),
      reflectionAlphas: (page, item, top, hPpt, rows) => dec2(ops.reflectionAlphas(page, item, top, hPpt, rows), "reflectionAlphas", decoders.f64s),
      innerShadow: (sil, W, H, blurPt, distPt, dirDeg, ppt) => dec2(ops.innerShadow(sil, W, H, blurPt, distPt, dirDeg, ppt), "innerShadow", decoders.mask),
      glow: (sil, W, H, radPt, ppt) => dec2(ops.glow(sil, W, H, radPt, ppt), "glow", decoders.mask),
      softEdge: (sil, W, H, radPt, ppt) => dec2(ops.softEdge(sil, W, H, radPt, ppt), "softEdge", decoders.mask),
      gaussianBlur: (m, W, H, sigma) => dec2(ops.gaussianBlur(m, W, H, sigma), "gaussianBlur", decoders.mask),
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
var STATUS, RenderError;
var init_render = __esm({
  "../../../core/crates/uo-wasm/js/render.mjs"() {
    STATUS = { 0: "ok", 1: "none", 2: "version mismatch", 3: "malformed message", 4: "limit exceeded", 5: "invalid argument", 6: "no such page or item", 7: "wrong item", 8: "missing resource", 9: "not a font", 10: "page did not encode", 11: "null handle" };
    RenderError = class extends Error {
      constructor(status, what) {
        super(`${what}: ${STATUS[status] ?? status}`);
        this.status = status;
      }
    };
  }
});

// ../../../core/crates/uo-wasm/js/slides.mjs
function bindSlides(w) {
  const r = bindRender(w);
  const { Buf, put } = r;
  const deckRegistry = new FinalizationRegistry((ptr) => w.uo_slides_deck_free(ptr));
  const viewRegistry = new FinalizationRegistry((ptr) => w.uo_slides_view_free(ptr));
  const showRegistry = new FinalizationRegistry((ptr) => w.uo_slides_show_free(ptr));
  const timelineRegistry = new FinalizationRegistry((ptr) => w.uo_slides_timeline_free(ptr));
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const take = (ptr) => new Buf(ptr).take();
  const dv = (data) => new DataView(data.buffer, data.byteOffset, data.byteLength);
  const reader = (data) => {
    const d = dv(data);
    let at2 = 0;
    return {
      get at() {
        return at2;
      },
      u8: () => d.getUint8(at2++),
      u32: () => {
        const v = d.getUint32(at2, true);
        at2 += 4;
        return v;
      },
      i32: () => {
        const v = d.getInt32(at2, true);
        at2 += 4;
        return v;
      },
      f64: () => {
        const v = d.getFloat64(at2, true);
        at2 += 8;
        return v;
      },
      str: () => {
        const n = d.getUint32(at2, true);
        at2 += 4;
        const s = dec.decode(data.subarray(at2, at2 + n));
        at2 += n;
        return s;
      },
      bytes: (n) => {
        const b = data.subarray(at2, at2 + n);
        at2 += n;
        return b;
      },
      rest: () => data.subarray(at2)
    };
  };
  const ok = (b, what) => {
    const { status, data } = b;
    if (status !== 0) throw new SlidesError(status, what);
    return data;
  };
  const face = (rd) => ({ family: rd.str(), bold: rd.u8() !== 0, italic: rd.u8() !== 0 });
  const key = (rd) => {
    const f = face(rd);
    return { face: f, sizePx: rd.f64(), kerning: KERNING[rd.u8()] ?? "current", letterSpacingPx: rd.f64(), text: rd.str() };
  };
  const requests = (data) => {
    const rd = reader(data);
    const n = rd.u32();
    const out = [];
    for (let i = 0; i < n; i++) {
      const tag2 = rd.u8();
      if (tag2 === 1) out.push({ kind: "charAt1000", face: face(rd), ch: String.fromCodePoint(rd.u32()) });
      else if (tag2 === 2) out.push({ kind: "kernAt1000", face: face(rd), text: rd.str() });
      else if (tag2 === 3) out.push({ kind: "width", ...key(rd) });
      else if (tag2 === 4) out.push({ kind: "metrics", ...key(rd) });
      else if (tag2 === 5) out.push({ kind: "fontAvailable", family: rd.str() });
      else if (tag2 === 6) out.push({ kind: "imageSize", media: rd.u32(), part: rd.str() });
      else if (tag2 === 7) out.push({ kind: "metaText", font: rd.str(), text: rd.str() });
      else if (tag2 === 8) {
        const key2 = rd.str();
        const n2 = rd.u32();
        out.push({ kind: "metaDecode", key: key2, data: rd.bytes(n2) });
      } else throw new Error(`slides: unknown request tag ${tag2}`);
    }
    return out;
  };
  const transition = (rd) => {
    if (rd.u8() === 0) return null;
    const kind = rd.str(), ns = rd.str();
    const n = rd.u32();
    const attrs = {};
    for (let i = 0; i < n; i++) {
      const k = rd.str();
      attrs[k] = rd.str();
    }
    const durMs = rd.f64(), adv = rd.f64(), advClick = rd.u8() !== 0;
    return { type: kind, ns, attrs, durMs, ...Number.isNaN(adv) ? {} : { advTmMs: adv }, advClick };
  };
  class SlidesView {
    #ptr;
    constructor(ptr) {
      if (!ptr) throw new Error("null view");
      this.#ptr = ptr;
      viewRegistry.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    /** the RGBA bytes of a generated bitmap (`Bitmap.data` of the decoded tables) */
    bitmap(handle) {
      const b = take(w.uo_slides_view_bitmap(this.#ptr, handle));
      return b.status === 0 ? b.data : null;
    }
    /** whether the bytes of bitmap `handle` are a metafile/PICT/TIFF recipe (B5b), replayed by meta-player.ts, not RGBA */
    isRecipe(handle) {
      return w.uo_slides_view_is_recipe(this.#ptr, handle) === 1;
    }
    /** B4b: drops both stages and empties the slot-evaluation caches */
    clearStage() {
      const s = w.uo_slides_stage_clear(this.#ptr);
      if (s !== 0) throw new SlidesError(s, "stage_clear");
    }
    free() {
      if (this.#ptr === 0) return;
      viewRegistry.unregister(this);
      w.uo_slides_view_free(this.#ptr);
      this.#ptr = 0;
    }
  }
  class SlidesShow {
    #ptr;
    constructor(ptr) {
      if (!ptr) throw new Error("null show");
      this.#ptr = ptr;
      showRegistry.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    #cmd(c, arg2, now2, mouse) {
      const a = w.uo_slides_show_command(this.#ptr, c, arg2, now2, mouse ? 1 : 0);
      if (a < 0) throw new SlidesError(-a, "show command");
      return ACTIONS[a];
    }
    next(now2, mouse = false) {
      return this.#cmd(0, 0, now2, mouse);
    }
    prev(now2) {
      return this.#cmd(1, 0, now2, false);
    }
    goTo(index, now2) {
      return this.#cmd(2, index, now2, false);
    }
    first(now2) {
      return this.#cmd(3, 0, now2, false);
    }
    last(now2) {
      return this.#cmd(4, 0, now2, false);
    }
    update(now2) {
      return this.#cmd(5, 0, now2, false);
    }
    dueAt() {
      return w.uo_slides_show_due_at(this.#ptr);
    }
    wakeAt(now2) {
      return w.uo_slides_show_wake_at(this.#ptr, now2);
    }
    /** the frame at `now`: the slide on stage (`index`, -1 = the end screen), the animation clock, the transition */
    frame(now2) {
      const rd = reader(ok(take(w.uo_slides_show_frame(this.#ptr, now2)), "show frame"));
      const index = rd.i32(), step = rd.u32(), steps = rd.u32(), ended = rd.u8() !== 0, animMs = rd.f64(), progress = rd.f64(), effects = rd.u32();
      let from = null;
      if (rd.u8() === 1) from = { index: rd.i32(), animMs: rd.f64(), key: rd.u32(), effects: rd.u32() };
      return { index, step, steps, ended, animMs, transitionProgress: progress, effects, from, transition: transition(rd) };
    }
    free() {
      if (this.#ptr === 0) return;
      showRegistry.unregister(this);
      w.uo_slides_show_free(this.#ptr);
      this.#ptr = 0;
    }
  }
  class SlidesTimeline {
    #ptr;
    constructor(ptr) {
      if (!ptr) throw new Error("null timeline");
      this.#ptr = ptr;
      timelineRegistry.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    info() {
      const rd = reader(ok(take(w.uo_slides_timeline_info(this.#ptr)), "timeline info"));
      const durationMs = rd.f64(), tickMs = rd.f64(), mediaClock = rd.f64(), n = rd.u32();
      const slides = [];
      for (let i = 0; i < n; i++) slides.push({ index: rd.u32(), startMs: rd.f64(), endMs: rd.f64(), animStartMs: rd.f64(), transitionMs: rd.f64(), animEndMs: rd.f64() });
      return { durationMs, tickMs, mediaClock, slides };
    }
    stateAt(t) {
      const rd = reader(ok(take(w.uo_slides_timeline_state(this.#ptr, t)), "timeline state"));
      const pos = rd.i32(), index = rd.i32(), from = rd.i32(), progress = rd.f64(), animMs = rd.f64(), ended = rd.u8() !== 0, effects = rd.u32();
      return { pos, index, from, transitionProgress: progress, animMs, ended, effects, transition: transition(rd) };
    }
    free() {
      if (this.#ptr === 0) return;
      timelineRegistry.unregister(this);
      w.uo_slides_timeline_free(this.#ptr);
      this.#ptr = 0;
    }
  }
  const emitResult = (b) => {
    if (b.status === 0) {
      const rd = reader(b.data);
      const flags = rd.u8(), n = rd.u32();
      const charts = [];
      for (let i = 0; i < n; i++) charts.push({ shape: rd.u32(), x: rd.f64(), y: rd.f64(), w: rd.f64(), h: rd.f64() });
      return { status: 0, flags, newGeneration: (flags & 1) !== 0, charts, message: rd.rest() };
    }
    if (b.status === 12) return { status: 12, requests: requests(b.data) };
    return { status: b.status };
  };
  const tri = (v) => v === 2 ? void 0 : v === 1;
  const paras = (rd) => {
    const n = rd.u32(), out = [];
    for (let i = 0; i < n; i++) out.push(rd.str());
    return out;
  };
  const outline = (data) => {
    const rd = reader(data);
    const n = rd.u32(), shapes = [];
    for (let i = 0; i < n; i++) {
      const f = rd.u8();
      const phType = rd.str(), descr = rd.str();
      const sh = {
        inherited: (f & 1) !== 0,
        image: (f & 2) !== 0,
        media: (f & 4) !== 0,
        phType: phType || void 0,
        descr: (f & 32) !== 0 ? descr : void 0,
        hasText: (f & 8) !== 0,
        paragraphs: paras(rd),
        table: null,
        hidden: (f & 64) !== 0
      };
      if (f & 16) {
        const rows = [], nr = rd.u32();
        for (let r2 = 0; r2 < nr; r2++) {
          const cells = [], nc = rd.u32();
          for (let c = 0; c < nc; c++) {
            const cf = rd.u8();
            cells.push({ hMerge: (cf & 1) !== 0, vMerge: (cf & 2) !== 0, paragraphs: paras(rd) });
          }
          rows.push(cells);
        }
        sh.table = rows;
      }
      shapes.push(sh);
    }
    return shapes;
  };
  const SOURCES = ["run", "shape", "jump"];
  const JUMPS = ["next", "previous", "first", "last", "lastViewed", "end"];
  const links = (data) => {
    const rd = reader(data);
    const n = rd.u32(), out = [];
    for (let i = 0; i < n; i++) {
      const shape = rd.u32(), source = SOURCES[rd.u8()] ?? "run";
      const x = rd.f64(), y = rd.f64(), w2 = rd.f64(), h = rd.f64();
      const k = rd.u8();
      const target = k === 0 ? { url: rd.str() } : k === 1 ? { slide: rd.i32() } : { show: JUMPS[rd.u8()] ?? "next" };
      out.push({ shape, source, x, y, w: w2, h, target });
    }
    return out;
  };
  const linkMarks = (data) => {
    const rd = reader(data);
    const runs = /* @__PURE__ */ new Map();
    for (let i = 0, n = rd.u32(); i < n; i++) {
      const run = rd.u32(), shape = rd.u32();
      const x = rd.f64(), y = rd.f64(), w2 = rd.f64(), h = rd.f64();
      const k = rd.u8();
      const target = k === 0 ? { url: rd.str() } : k === 1 ? { slide: rd.i32() } : { show: JUMPS[rd.u8()] ?? "next" };
      if (!runs.has(run)) runs.set(run, { shape, x, y, w: w2, h, target });
    }
    const covers = [];
    for (let i = 0, n = rd.u32(); i < n; i++) {
      const at2 = rd.u32(), shape = rd.u32();
      covers.push({ at: at2, shape, x: rd.f64(), y: rd.f64(), w: rd.f64(), h: rd.f64() });
    }
    covers.sort((a, b) => a.at - b.at);
    return { runs, covers };
  };
  const assets = (data) => {
    const rd = reader(data);
    const images = [];
    for (let i = 0, n = rd.u32(); i < n; i++) {
      const part = rd.str(), mime = rd.str(), f = rd.u8();
      images.push({ part, mime, gif: (f & 1) !== 0, special: (f & 2) !== 0 });
    }
    const media = [];
    for (let i = 0, n = rd.u32(); i < n; i++) {
      const shape = rd.u32(), inherited = rd.u8() !== 0, spid = rd.str();
      const gifPart = rd.u8() === 1 ? rd.str() : null;
      const kind = rd.u8();
      let ref = null;
      if (kind !== 0) {
        const part = rd.str(), url = rd.str(), mime = rd.str();
        const ts = rd.f64(), te = rd.f64(), fi = rd.f64(), fo = rd.f64();
        ref = { kind: kind === 1 ? "video" : "audio", mime };
        if (part) ref.part = part;
        if (url) ref.url = url;
        if (!Number.isNaN(ts)) ref.trim = { startMs: ts, endMs: te };
        if (!Number.isNaN(fi)) ref.fade = { inMs: fi, outMs: fo };
      }
      let info = null;
      if (rd.u8() === 1) {
        const vol = rd.f64();
        info = { spid, kind: ref?.kind ?? "video" };
        if (!Number.isNaN(vol)) info.vol = vol;
        for (const k2 of ["mute", "showWhenStopped", "rewind", "loop", "fullScreen"]) {
          const v = tri(rd.u8());
          if (v !== void 0) info[k2] = v;
        }
      }
      media.push({ shape, inherited, spid, gifPart, media: ref, info });
    }
    return { images, media };
  };
  const mediaStates = (data) => {
    const rd = reader(data);
    if (rd.u8() === 0) return null;
    const index = rd.i32(), animMs = rd.f64(), gifMs = rd.f64();
    const states = /* @__PURE__ */ new Map();
    for (let i = 0, n = rd.u32(); i < n; i++) {
      const shape = rd.u32(), started = rd.u8() !== 0, playing2 = rd.u8() !== 0, ended = rd.u8() !== 0, timeSec = rd.f64(), dur = rd.f64();
      const st = { started, playing: playing2, timeSec };
      if (!Number.isNaN(dur)) st.durMs = dur;
      if (ended) st.ended = true;
      states.set(shape, st);
    }
    return { index, animMs, gifMs, states };
  };
  const VARIANTS2 = ["regular", "bold", "italic", "boldItalic"];
  class SlidesDeck {
    #ptr;
    constructor(ptr) {
      if (!ptr) throw new Error("null deck");
      this.#ptr = ptr;
      deckRegistry.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    get count() {
      return w.uo_slides_count(this.#ptr);
    }
    /**
     * The PowerPoint-over-TS switches (Slides wave 5; default after `open` = PowerPoint's rules): bit 0 every TS switch (the
     * parity harnesses), bit 1 sysClr, 2 first-line baseline, 3 fallback fonts, 4 date fields, 5 warp. Empties the deck's caches.
     */
    setRules(flags) {
      const st = w.uo_slides_set_rules(this.#ptr, flags >>> 0);
      if (st !== 0) throw new SlidesError(st, "setRules", "");
    }
    /**
     * The viewer leaves out the hidden slides (`show="0"`; every slide hidden = all shown) or keeps them (the default; the
     * editor): every slide index of the deck (count, emit, outline, links, shows) follows.
     */
    setSkipHidden(on) {
      const st = w.uo_slides_set_skip_hidden(this.#ptr, on ? 1 : 0);
      if (st !== 0) throw new SlidesError(st, "setSkipHidden", "");
    }
    /**
     * The clickable-area marks of `view`'s last still emission (`which` -1) or of its stage `which` (0, 1): the linked runs and
     * the boxes that cover links; null when the view has no such list.
     */
    linkMarks(view, which = -1) {
      const b = take(w.uo_slides_view_link_marks(this.#ptr, view.ptr, which));
      if (b.status === 6) return null;
      return linkMarks(ok(b, "linkMarks"));
    }
    /** The clock of the date/time fields: a `Date` (its LOCAL fields) and the language of fields without one; null = none. */
    setFieldClock(date, lang) {
      let st;
      if (!date) st = w.uo_slides_set_field_clock(this.#ptr, 0, 0, 0, 0, 0, 0, 0, 0);
      else {
        const [p, n] = lang ? arg(enc.encode(lang)) : [0, 0];
        st = w.uo_slides_set_field_clock(this.#ptr, date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds(), p, n);
      }
      if (st !== 0) throw new SlidesError(st, "setFieldClock", "");
    }
    /** `{ w, h, count }`: the slide size in EMU */
    size() {
      const rd = reader(ok(take(w.uo_slides_size(this.#ptr)), "size"));
      return { w: rd.f64(), h: rd.f64(), count: rd.u32() };
    }
    notes(i) {
      const b = take(w.uo_slides_notes(this.#ptr, i));
      return b.status === 0 ? dec.decode(b.data) : "";
    }
    /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) is read with U+FFFD; [] for a sound file */
    replacedTextParts() {
      if (typeof w.uo_slides_replaced_text !== "function") return [];
      const b = take(w.uo_slides_replaced_text(this.#ptr));
      return b.status === 0 ? dec.decode(b.data).split("\n").filter((l) => l) : [];
    }
    /** the bytes of a package part, or null */
    part(name) {
      const [p, n] = arg(enc.encode(name));
      const b = take(w.uo_slides_part(this.#ptr, p, n));
      return b.status === 0 ? b.data : null;
    }
    /** the compressed bitmaps of the EMF+ picture in part `name` (what the TS `prepareSpecialImage` decodes); [] for any other part */
    metaBitmaps(name) {
      const [p, n] = arg(enc.encode(name));
      const b = take(w.uo_slides_meta_bitmaps(this.#ptr, p, n));
      if (b.status !== 0 || b.data.length < 4) return [];
      const d = b.data, dv2 = new DataView(d.buffer, d.byteOffset, d.byteLength), out = [];
      for (let i = 0, q = 4, m = dv2.getUint32(0, true); i < m && q + 4 <= d.length; i++) {
        const k = dv2.getUint32(q, true);
        out.push(d.slice(q + 4, q + 4 + k));
        q += 4 + k;
      }
      return out;
    }
    /** `{ fontKerning, letterSpacing, segmenter, fontBoundingBox }` of the canvas (changing them empties the answers) */
    setCaps(c) {
      const bits = (c.fontKerning ? 1 : 0) | (c.letterSpacing ? 2 : 0) | (c.segmenter ? 4 : 0) | (c.fontBoundingBox ? 8 : 0);
      const s = w.uo_slides_set_caps(this.#ptr, bits);
      if (s !== 0) throw new SlidesError(s, "set_caps");
    }
    setGeneration(g) {
      const s = w.uo_slides_set_generation(this.#ptr, g);
      if (s !== 0) throw new SlidesError(s, "set_generation");
    }
    setImageSize(media, wpx, hpx) {
      const s = w.uo_slides_set_image_size(this.#ptr, media, wpx, hpx);
      if (s !== 0) throw new SlidesError(s, "set_image_size");
    }
    clearCaches() {
      const s = w.uo_slides_clear_caches(this.#ptr);
      if (s !== 0) throw new SlidesError(s, "clear_caches");
    }
    /**
     * One pass of the emission: `{ status: 0, flags, newGeneration, charts, message }` (the list message for
     * js/gen/slides.ts), `{ status: 12, requests }` (answer them, emit again) or `{ status }` for an error status.
     */
    emit(view, index, scale, ox, oy) {
      return emitResult(take(w.uo_slides_emit(this.#ptr, view.ptr, index, scale, ox, oy)));
    }
    /** `emit` with the text of shape `shape` (an index of the slide's shapes) left out: the editor's inline overlay covers it */
    emitSuppress(view, index, scale, ox, oy, shape) {
      return emitResult(take(w.uo_slides_emit_suppress(this.#ptr, view.ptr, index, scale, ox, oy, shape)));
    }
    /** the answers to the requests of the last status-12 emit, in order (layout in src/slides.rs) */
    answer(nums) {
      const bytes = new Uint8Array(nums.buffer, nums.byteOffset, nums.byteLength);
      const [p, n] = arg(bytes.slice());
      const s = w.uo_slides_answer(this.#ptr, p, n);
      if (s !== 0) throw new SlidesError(s, "answer");
    }
    /** the accessible outline of slide `i` (per shape: flags, placeholder type, alternative text, paragraphs, table cells) */
    outline(i) {
      return outline(ok(take(w.uo_slides_outline(this.#ptr, i)), "outline"));
    }
    /** the link boxes of slide `i` at `scale` px per EMU and origin `(ox, oy)` */
    links(i, scale, ox, oy) {
      return links(ok(take(w.uo_slides_links(this.#ptr, i, scale, ox, oy)), "links"));
    }
    /** the pictures to decode and the media/GIF shapes of slide `i` */
    assets(i) {
      return assets(ok(take(w.uo_slides_assets(this.#ptr, i)), "assets"));
    }
    /** the media states of a playback stage (`src` a SlidesShow at `at` = now or a SlidesTimeline at `at` = t), or null */
    mediaStates(src, at2, which, clock2 = {}) {
      const lat = clock2.latencyMs ?? NaN, k = clock2.scale ?? NaN;
      return mediaStates(ok(take(src instanceof SlidesTimeline ? w.uo_slides_media_timeline(this.#ptr, src.ptr, at2, which, lat, k) : w.uo_slides_media_show(this.#ptr, src.ptr, at2, which, lat, k)), "media states"));
    }
    /** the fonts embedded in the package */
    fonts() {
      const rd = reader(ok(take(w.uo_slides_fonts(this.#ptr)), "fonts"));
      const out = [];
      for (let i = 0, n = rd.u32(); i < n; i++) {
        const family = rd.str(), variant = VARIANTS2[rd.u8()] ?? "regular", weight = rd.i32(), italic = tri(rd.u8());
        const data = rd.bytes(rd.u32()).slice();
        const f = { family, variant, data };
        if (weight >= 0) f.weight = weight;
        if (italic !== void 0) f.italic = italic;
        out.push(f);
      }
      return out;
    }
    /** the typefaces the slides, layouts and masters name literally */
    typefaces() {
      const rd = reader(ok(take(w.uo_slides_typefaces(this.#ptr)), "typefaces"));
      const out = [];
      for (let i = 0, n = rd.u32(); i < n; i++) out.push(rd.str());
      return out;
    }
    /** `<p:showPr>`: `{ loop?, useTimings?, showAnimation?, kiosk?, range? }` or null */
    showSettings() {
      const rd = reader(ok(take(w.uo_slides_show_settings(this.#ptr)), "show settings"));
      if (rd.u8() === 0) return null;
      const out = {};
      for (const k of ["loop", "useTimings", "showAnimation", "kiosk"]) {
        const v = tri(rd.u8());
        if (v !== void 0) out[k] = v;
      }
      const lo = rd.f64(), hi = rd.f64();
      if (!Number.isNaN(lo)) out.range = [lo, hi];
      return out;
    }
    /**
     * B4b: one pass of a playback frame (`src` a SlidesShow at clock `at` = now, or a SlidesTimeline at `at` = t): `which` 0 =
     * the slide on stage, 1 = the transition origin. `{ status: 0, flags, empty, animMs, list, frame }` (`list` = a new
     * `SlidesList` message or null: decode it before the frame; `frame` = the `SlotFrame` message), `{ status: 12, requests }`
     * or `{ status }`. `media` = wire the media frames; `clock` = `{ latencyMs, scale }` of the media clock.
     */
    stage(view, src, at2, which, scale, ox, oy, media = false, clock2 = {}) {
      const lat = clock2.latencyMs ?? NaN, k = clock2.scale ?? NaN;
      const b = take(src instanceof SlidesTimeline ? w.uo_slides_stage_timeline(this.#ptr, view.ptr, src.ptr, at2, which, scale, ox, oy, media ? 1 : 0, lat, k) : w.uo_slides_stage_show(this.#ptr, view.ptr, src.ptr, at2, which, scale, ox, oy, media ? 1 : 0, lat, k));
      if (b.status === 0) {
        const rd = reader(b.data);
        const flags = rd.u8(), animMs = rd.f64();
        if (flags & 2) return { status: 0, flags, empty: true, animMs, list: null, frame: null };
        let list = null;
        if (flags & 4) {
          const n = rd.u32();
          list = rd.bytes(n);
        }
        return { status: 0, flags, empty: false, newGeneration: (flags & 1) !== 0, animMs, list, frame: rd.rest() };
      }
      if (b.status === 12) return { status: 12, requests: requests(b.data) };
      return { status: b.status };
    }
    /** a click slide show; `from` -1 = the first visible slide, flags -1 default / 0 / 1, `range` = [lo, hi] or null */
    newShow({ from = -1, now: now2 = 0, useTimings = -1, loop = -1, animations = -1, range = null } = {}) {
      const p = w.uo_slides_show_new(this.#ptr, from, now2, useTimings, loop, animations, range ? range[0] : -1, range ? range[1] : -1);
      return new SlidesShow(p);
    }
    newTimeline({ useTimings = -1, defaultSlideMs = NaN, tickMs = NaN, transitionFps = NaN } = {}) {
      return new SlidesTimeline(w.uo_slides_timeline_new(this.#ptr, useTimings, defaultSlideMs, tickMs, transitionFps));
    }
    free() {
      if (this.#ptr === 0) return;
      deckRegistry.unregister(this);
      w.uo_slides_deck_free(this.#ptr);
      this.#ptr = 0;
    }
  }
  const lastError = (what) => {
    const { status, data } = take(w.uo_slides_error());
    return new SlidesError(status || 3, what, dec.decode(data));
  };
  return {
    /**
     * opens a `.pptx`; throws a SlidesError (status 14: a legacy `.ppt`, convert it with `bindSlidesPpt` first). `opts.tsStrict`:
     * every TS switch (the parity harnesses); otherwise PowerPoint's rules, with the date fields at `opts.clock` (default: now)
     * in `opts.fieldLang` for fields without a language (default `navigator.language`); `opts.clock === null`: no clock.
     */
    open(bytes, opts) {
      const [p, n] = arg(bytes.slice());
      const ptr = w.uo_slides_open(p, n);
      if (!ptr) throw lastError("open");
      const deck = new SlidesDeck(ptr);
      if (opts?.tsStrict) deck.setRules(1);
      else if (opts?.clock !== null) {
        const lang = opts?.fieldLang ?? (typeof navigator !== "undefined" && navigator.language || "en-US");
        deck.setFieldClock(opts?.clock ?? /* @__PURE__ */ new Date(), lang);
      }
      return deck;
    },
    newView(generation) {
      return new SlidesView(w.uo_slides_view_new(generation));
    },
    /** the bevel light table of a rig and material (uo-drawingml `light_table`; `''`/undefined = absent), or undefined */
    lightTable(rig, mat) {
      const [rp, rn] = arg(enc.encode(rig ?? ""));
      const [mp, mn] = arg(enc.encode(mat ?? ""));
      const { status, data } = take(w.uo_slides_light_table(rp, rn, mp, mn));
      return status === 0 && data.length ? data : void 0;
    },
    /** the 8 rows of a preset pattern (uo-drawingml `pattern_rows`), or undefined */
    patternRows(prst) {
      const [p, n] = arg(enc.encode(prst));
      const { status, data } = take(w.uo_slides_pattern_rows(p, n));
      return status === 0 ? Array.from(data) : void 0;
    },
    maxRounds: w.uo_slides_max_rounds(),
    /** the live bytes of the module (the count build), or -1 */
    liveBytes: () => w.uo_memory_live_bytes(),
    SlidesDeck,
    SlidesView
  };
}
function bindSlidesPpt(w) {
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
    /**
     * `.ppt` → `.pptx` bytes; `opts.tsStrict`: the TS converter's rules (the parity harnesses; default PowerPoint's);
     * `opts.reserveScale`: the multiple of `pptReserveBytes` reserved first (default 1)
     */
    convert(bytes, opts) {
      reserve(pptReserveBytes(bytes.length, opts?.reserveScale ?? 1));
      const p = bytes.length === 0 ? 0 : put(bytes);
      const before = w.memory.buffer.byteLength;
      grew = false;
      const ts = opts?.tsStrict && typeof w.uo_slides_ppt_convert_with === "function";
      const ptr = ts ? w.uo_slides_ppt_convert_with(p, bytes.length, 1) : w.uo_slides_ppt_convert(p, bytes.length);
      grew = w.memory.buffer.byteLength !== before;
      const { status, data } = new Buf(ptr).take();
      if (status !== 0) throw new SlidesError(status, "ppt convert", dec.decode(data));
      return data;
    },
    /** whether the last conversion grew the module's memory during the call (the reserve was short) */
    lastGrew: () => grew,
    /** the bytes of the module's memory */
    memoryBytes: () => w.memory.buffer.byteLength
  };
}
var STATUS2, SlidesError, enc, dec, KERNING, ACTIONS, PPT_RESERVE_MIN, PPT_RESERVE_PER_BYTE, PPT_RESERVE_MAX, pptReserveBytes;
var init_slides = __esm({
  "../../../core/crates/uo-wasm/js/slides.mjs"() {
    init_render();
    STATUS2 = { 0: "ok", 1: "none", 3: "the deck could not be read", 4: "limit exceeded", 5: "invalid argument", 6: "no such slide, part or media", 10: "the list did not encode", 11: "null handle", 12: "measurements needed", 14: "not an OOXML package (a .ppt)" };
    SlidesError = class extends Error {
      constructor(status, what, detail) {
        super(`${what}: ${STATUS2[status] ?? status}${detail ? ` (${detail})` : ""}`);
        this.status = status;
        this.detail = detail ?? "";
      }
    };
    enc = new TextEncoder();
    dec = new TextDecoder();
    KERNING = ["current", "none", "normal"];
    ACTIONS = ["none", "transition", "step", "slide", "end", "exit"];
    PPT_RESERVE_MIN = 8 << 20;
    PPT_RESERVE_PER_BYTE = 4;
    PPT_RESERVE_MAX = 512 << 20;
    pptReserveBytes = (len, scale = 1) => Math.min(PPT_RESERVE_MAX, Math.ceil(scale * (PPT_RESERVE_MIN + PPT_RESERVE_PER_BYTE * len)));
  }
});

// ../../../core/crates/uo-codec/js/runtime.ts
function bitAt(bits, i) {
  const b = bits[i >> 3];
  return b !== void 0 && (b >> (i & 7) & 1) === 1;
}
var DEFAULT_LIMITS, MAX_TABLES, DecodeError, SymTable, Reader;
var init_runtime = __esm({
  "../../../core/crates/uo-codec/js/runtime.ts"() {
    DEFAULT_LIMITS = { maxDepth: 64, maxListLen: 1 << 24, maxTotal: 1 << 26 };
    MAX_TABLES = 16;
    DecodeError = class extends Error {
      code;
      constructor(code, detail) {
        super(detail === void 0 ? code : `${code}: ${detail}`);
        this.name = "DecodeError";
        this.code = code;
      }
    };
    SymTable = class {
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
    Reader = class {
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
  }
});

// ../../../core/crates/uo-wasm/js/gen/slides.ts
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
  const tag2 = r.u32();
  let out;
  switch (tag2) {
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
      throw new DecodeError("BadTag", `${tag2} is not a variant of PathOp`);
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
function readRepeat(r, t) {
  void t;
  return REPEAT_TAGS[r.tag("Repeat", REPEAT_TAGS.length)];
}
function readPatternSrc(r, t) {
  void t;
  const tag2 = r.u32();
  let out;
  switch (tag2) {
    case 0:
      out = { kind: "bitmap", v: r.ref(4, "bitmaps") };
      break;
    case 1:
      out = { kind: "image", v: readImageSrc(r, t) };
      break;
    default:
      throw new DecodeError("BadTag", `${tag2} is not a variant of PatternSrc`);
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
  const tag2 = r.u32();
  let out;
  switch (tag2) {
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
      throw new DecodeError("BadTag", `${tag2} is not a variant of ImageSrc`);
  }
  return out;
}
function readPaint(r, t) {
  void t;
  const tag2 = r.u32();
  let out;
  switch (tag2) {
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
      throw new DecodeError("BadTag", `${tag2} is not a variant of Paint`);
  }
  return out;
}
function readCompositeOp(r, t) {
  void t;
  return COMPOSITE_OP_TAGS[r.tag("CompositeOp", COMPOSITE_OP_TAGS.length)];
}
function readJoin(r, t) {
  void t;
  return JOIN_TAGS[r.tag("Join", JOIN_TAGS.length)];
}
function readCap(r, t) {
  void t;
  return CAP_TAGS[r.tag("Cap", CAP_TAGS.length)];
}
function readAlign(r, t) {
  void t;
  return ALIGN_TAGS[r.tag("Align", ALIGN_TAGS.length)];
}
function readBaseline(r, t) {
  void t;
  return BASELINE_TAGS[r.tag("Baseline", BASELINE_TAGS.length)];
}
function readFillRule(r, t) {
  void t;
  return FILL_RULE_TAGS[r.tag("FillRule", FILL_RULE_TAGS.length)];
}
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
  const tag2 = r.u32();
  let out;
  switch (tag2) {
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
      throw new DecodeError("BadTag", `${tag2} is not a variant of SItem`);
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
  const tag2 = r.u32();
  let out;
  switch (tag2) {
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
      throw new DecodeError("BadTag", `${tag2} is not a variant of Effect`);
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
var MAGIC, SCHEMA_HASH, MSG_SLIDES_LIST, REPEAT_TAGS, REPEAT_INDEX, COMPOSITE_OP_TAGS, COMPOSITE_OP_INDEX, JOIN_TAGS, JOIN_INDEX, CAP_TAGS, CAP_INDEX, ALIGN_TAGS, ALIGN_INDEX, BASELINE_TAGS, BASELINE_INDEX, FILL_RULE_TAGS, FILL_RULE_INDEX, CTM_AXIS_TAGS, CTM_AXIS_INDEX, LAYER_THEN_TAGS, LAYER_THEN_INDEX, WARP_PAINT_KIND_TAGS, WARP_PAINT_KIND_INDEX, SLOT_KIND_TAGS, SLOT_KIND_INDEX;
var init_slides2 = __esm({
  "../../../core/crates/uo-wasm/js/gen/slides.ts"() {
    init_runtime();
    MAGIC = new Uint8Array([85, 79, 82, 83]);
    SCHEMA_HASH = new Uint8Array([13, 188, 81, 31, 50, 77, 3, 130]);
    MSG_SLIDES_LIST = 0;
    REPEAT_TAGS = ["repeat", "repeat-x", "repeat-y", "no-repeat"];
    REPEAT_INDEX = new Map(REPEAT_TAGS.map((s, i) => [s, i]));
    COMPOSITE_OP_TAGS = ["source-over", "destination-in", "destination-out", "source-in", "multiply", "screen", "darken", "lighten"];
    COMPOSITE_OP_INDEX = new Map(COMPOSITE_OP_TAGS.map((s, i) => [s, i]));
    JOIN_TAGS = ["round", "bevel", "miter"];
    JOIN_INDEX = new Map(JOIN_TAGS.map((s, i) => [s, i]));
    CAP_TAGS = ["butt", "round", "square"];
    CAP_INDEX = new Map(CAP_TAGS.map((s, i) => [s, i]));
    ALIGN_TAGS = ["left", "right", "center", "start", "end"];
    ALIGN_INDEX = new Map(ALIGN_TAGS.map((s, i) => [s, i]));
    BASELINE_TAGS = ["alphabetic", "top", "hanging", "middle", "ideographic", "bottom"];
    BASELINE_INDEX = new Map(BASELINE_TAGS.map((s, i) => [s, i]));
    FILL_RULE_TAGS = ["nonzero", "evenodd"];
    FILL_RULE_INDEX = new Map(FILL_RULE_TAGS.map((s, i) => [s, i]));
    CTM_AXIS_TAGS = ["a", "b"];
    CTM_AXIS_INDEX = new Map(CTM_AXIS_TAGS.map((s, i) => [s, i]));
    LAYER_THEN_TAGS = ["composite", "keep"];
    LAYER_THEN_INDEX = new Map(LAYER_THEN_TAGS.map((s, i) => [s, i]));
    WARP_PAINT_KIND_TAGS = ["linear", "radial", "path", "image"];
    WARP_PAINT_KIND_INDEX = new Map(WARP_PAINT_KIND_TAGS.map((s, i) => [s, i]));
    SLOT_KIND_TAGS = ["shape", "background", "paragraph", "unit", "chartPart", "media", "unitGate", "boundsPass"];
    SLOT_KIND_INDEX = new Map(SLOT_KIND_TAGS.map((s, i) => [s, i]));
  }
});

// ../../../core/crates/uo-wasm/js/gen/slots.ts
function readPartState(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_visible = bitAt(bm, 0);
  const f_opacity = r.f64();
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_rot = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_mx = r.f64();
  const f_my = r.f64();
  const f_filters = r.list(80, () => readAnimFilter(r, t));
  const o = { visible: f_visible, opacity: f_opacity, x: f_x, y: f_y, w: f_w, h: f_h, rot: f_rot, sx: f_sx, sy: f_sy, mx: f_mx, my: f_my, filters: f_filters };
  return o;
}
function readAnimFilter(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_filter = t.sym.list[r.ref(0, "sym")];
  const f_out = bitAt(bm, 0);
  const f_p = r.f64();
  const o = { filter: f_filter, out: f_out, p: f_p };
  return o;
}
function readShapeState(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_op = r.f64();
  let f_all;
  if (bitAt(bm, 0)) f_all = readPartState(r, t);
  const o = { op: f_op };
  if (f_all !== void 0) o.all = f_all;
  return o;
}
function readSlotValue(r, t) {
  void t;
  const tag2 = r.u32();
  let out;
  switch (tag2) {
    case 0:
      out = { t: "static" };
      break;
    case 1:
      out = { t: "hidden" };
      break;
    case 2:
      out = Object.assign(readPartState(r, t), { t: "state" });
      break;
    case 3:
      out = Object.assign(readShapeState(r, t), { t: "shape" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag2} is not a variant of SlotValue`);
  }
  return out;
}
function readReplacement(r, t) {
  void t;
  const f_shape = r.u32();
  const f_list = r.bytes();
  const f_values = r.list(8, () => readSlotValue(r, t));
  const o = { shape: f_shape, list: f_list, values: f_values };
  return o;
}
function readSlotFrame(r, t) {
  void t;
  const f_frame = r.u32();
  const f_values = r.list(8, () => readSlotValue(r, t));
  const f_replacements = r.list(24, () => readReplacement(r, t));
  const o = { frame: f_frame, values: f_values, replacements: f_replacements };
  return o;
}
function newTables2() {
  return { generation: void 0, sym: new SymTable() };
}
function tableLens2(t) {
  return [t.sym.length];
}
function decodeSlotFrame(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC2, SCHEMA_HASH2);
  if (head.message !== MSG_SLOT_FRAME) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SLOT_FRAME}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation, sym: tables.sym } : void 0;
  if (reset) Object.assign(tables, newTables2());
  const lens = tableLens2(tables);
  try {
    const n_sym = r.tableHeader(0, "sym", tables.sym.length, 8);
    for (let i = 0; i < n_sym; i++) tables.sym.push(r.utf16());
    const msg = readSlotFrame(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    } else {
      tables.sym.truncate(lens[0]);
    }
    throw e;
  }
}
var MAGIC2, SCHEMA_HASH2, MSG_SLOT_FRAME;
var init_slots = __esm({
  "../../../core/crates/uo-wasm/js/gen/slots.ts"() {
    init_runtime();
    MAGIC2 = new Uint8Array([85, 79, 82, 70]);
    SCHEMA_HASH2 = new Uint8Array([6, 117, 30, 202, 246, 34, 7, 176]);
    MSG_SLOT_FRAME = 0;
  }
});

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
var WIPE_SOFT;
var init_slides_reveal = __esm({
  "../../../core/crates/uo-wasm/js/slides-reveal.ts"() {
    WIPE_SOFT = 0.14;
  }
});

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
function fxImage(img, fx, scratch2) {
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
  const cv = w > 0 && h > 0 ? scratch2(w, h) : void 0;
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
function applyBevel(ctx, e, ops, scratch2, light) {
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
  const mc = scratch2(W, H);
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
function pathGradient(ctx, scratch2, cache, path, fillTo, rawStops, x, y, w, h) {
  const stops = rawStops.map((s) => ({ pos: Math.max(0, Math.min(1, s.pos)), rgb: hexRgb(s.color), a: s.alpha ?? 1 }));
  if (stops.length < 2 || !(w > 0) || !(h > 0)) return null;
  const ft = fillTo ?? { l: 0.5, t: 0.5, r: 0.5, b: 0.5 };
  const k = 192 / Math.max(w, h);
  const gw = Math.max(2, Math.round(w * k)), gh = Math.max(2, Math.round(h * k));
  const key = JSON.stringify([path, ft, gw, gh, rawStops]);
  let img = cache.get(key);
  if (!img) {
    const cv = scratch2(gw, gh);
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
var fxCache, hexRgb, u8, SRGB_LIN, LIN_SRGB, TILE_ALIGN, flipCache, SIGMA0;
var init_slides_effects = __esm({
  "../../../core/crates/uo-wasm/js/slides-effects.ts"() {
    fxCache = /* @__PURE__ */ new WeakMap();
    hexRgb = (h) => {
      const n = parseInt(h.replace("#", ""), 16);
      return [n >> 16 & 255, n >> 8 & 255, n & 255];
    };
    u8 = (v) => {
      if (!(v > 0)) return 0;
      if (v >= 255) return 255;
      const f = Math.floor(v), d = v - f;
      return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1;
    };
    SRGB_LIN = new Float32Array(256).map((_, i) => {
      const v = i / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    LIN_SRGB = new Uint8ClampedArray(4096).map((_, i) => {
      const v = i / 4095;
      return Math.round(255 * (v <= 31308e-7 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
    });
    TILE_ALIGN = {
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
    flipCache = /* @__PURE__ */ new WeakMap();
    SIGMA0 = normCdf(-2);
  }
});

// ../../../core/crates/uo-wasm/js/meta-player.ts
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
var Reader2, COMP, CAP, JOIN, RULE;
var init_meta_player = __esm({
  "../../../core/crates/uo-wasm/js/meta-player.ts"() {
    init_slides_effects();
    Reader2 = class {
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
    COMP = ["source-over", "difference", "multiply", "lighten"];
    CAP = ["butt", "round", "square"];
    JOIN = ["round", "bevel", "miter"];
    RULE = ["nonzero", "evenodd"];
  }
});

// ../../../core/crates/uo-wasm/js/slides-warp.ts
function setSpacing(c, px) {
  const l = c;
  if (l.letterSpacing !== void 0) l.letterSpacing = `${px}px`;
}
function sampled(pts) {
  const cum = [0];
  for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  return { pts, cum, len: cum[cum.length - 1] };
}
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
var DEFAULTS, SINGLE, PathB, pin;
var init_slides_warp = __esm({
  "../../../core/crates/uo-wasm/js/slides-warp.ts"() {
    DEFAULTS = {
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
    SINGLE = /* @__PURE__ */ new Set(["textArchUp", "textArchDown", "textCircle", "textButton"]);
    PathB = class {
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
    pin = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
  }
});

// ../../../core/crates/uo-wasm/js/paint-slides.ts
function elementCanvas(w, h) {
  const doc = globalThis.document;
  if (!doc) return scratchCanvas(w, h);
  const c = doc.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function hitLinkArea(areas, x, y) {
  for (let i = areas.length - 1; i >= 0; i--) {
    const r = areas[i];
    const { a, b, c, d, e, f } = r.m;
    const det = a * d - b * c;
    if (!(Math.abs(det) > 1e-12)) continue;
    const dx = x - e, dy = y - f;
    const lx = (d * dx - c * dy) / det, ly = (a * dy - b * dx) / det;
    if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) return r;
  }
  return null;
}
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
var MAX_DERIVED_CACHE, MAX_BITMAP_CACHE, DEFAULT_FONT_STACK, layerPool, layerBusy, SlidesPainter;
var init_paint_slides = __esm({
  "../../../core/crates/uo-wasm/js/paint-slides.ts"() {
    init_slides_reveal();
    init_meta_player();
    init_slides_warp();
    init_slides_effects();
    MAX_DERIVED_CACHE = 256;
    MAX_BITMAP_CACHE = 128;
    DEFAULT_FONT_STACK = (family) => `'${family}', 'Aptos', Calibri, 'Liberation Sans', Arial, sans-serif`;
    layerPool = /* @__PURE__ */ new WeakMap();
    layerBusy = /* @__PURE__ */ new WeakSet();
    SlidesPainter = class {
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
        const css2 = `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        const { x, y, w, h } = e.rect;
        const x0 = x, y0 = y, x1 = x + w, y1 = y + h;
        const r3 = e.rop >>> 16 & 255;
        if (r3 === 90 && xorRect(ctx, rgb, x0, y0, x1, y1, clipped)) return;
        const mix = r3 === 0 ? { color: "#000000" } : r3 === 255 ? { color: "#ffffff" } : r3 === 85 ? { color: "#ffffff", op: "difference" } : r3 === 240 ? { color: css2 } : r3 === 90 ? { color: css2, op: "difference" } : void 0;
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
  }
});

// ../../../core/crates/uo-wasm/js/slides-light.ts
function lightAt(t, dir, thetaDeg, phiDeg, out) {
  const th = ((thetaDeg + (DIR[dir ?? "t"] ?? 0)) % 360 + 360) % 360;
  const ti = th / 15, t0 = Math.floor(ti) % 24, t1 = (t0 + 1) % 24, ft = ti - Math.floor(ti);
  const ph = Math.max(0, Math.min(85, phiDeg));
  let p0 = 0;
  while (p0 < PH.length - 2 && PH[p0 + 1] <= ph) p0++;
  const fp = Math.max(0, Math.min(1, (ph - PH[p0]) / (PH[p0 + 1] - PH[p0])));
  for (let c = 0; c < 4; c++) {
    const v = (ti2, pi2) => t[(ti2 * PH.length + pi2) * 4 + c];
    const a = v(t0, p0) * (1 - fp) + v(t0, p0 + 1) * fp, b = v(t1, p0) * (1 - fp) + v(t1, p0 + 1) * fp;
    const q = a * (1 - ft) + b * ft;
    out[c] = c < 3 ? q * 0.02 : q / 255;
  }
}
function lightFace(t, out) {
  const o = 24 * PH.length * 4;
  for (let c = 0; c < 4; c++) out[c] = c < 3 ? t[o + c] * 0.02 : t[o + c] / 255;
}
function bevelPhi(prst, t, hw) {
  const u = Math.max(1e-3, Math.min(1, t));
  const tab = prst ? PROFILES[prst] : void 0;
  let tan;
  if (tab) {
    const p = Math.max(0, Math.min(tab.length - 1, u * 24 - 0.5)), i = Math.floor(p), f = p - i;
    const deg = tab[i] * (1 - f) + tab[Math.min(tab.length - 1, i + 1)] * f;
    tan = Math.tan(deg * Math.PI / 180);
  } else if (prst === "angle") tan = 1;
  else {
    const s = 1 - u;
    tan = s / Math.sqrt(Math.max(1e-6, 1 - s * s));
  }
  return Math.atan(tan * hw) * 180 / Math.PI;
}
function wasmLight(src) {
  let l = lights.get(src);
  if (!l) {
    const cache = /* @__PURE__ */ new Map();
    l = {
      lightTable(rig, mat) {
        const key = `${rig ?? ""}|${mat ?? ""}`;
        if (!cache.has(key)) cache.set(key, src.lightTable(rig, mat));
        return cache.get(key);
      },
      lightAt,
      lightFace,
      bevelPhi
    };
    lights.set(src, l);
  }
  return l;
}
function patternRowsOf(src) {
  let p = patterns.get(src);
  if (!p) {
    const cache = /* @__PURE__ */ new Map();
    p = (prst) => {
      if (!cache.has(prst)) cache.set(prst, src.patternRows(prst));
      return cache.get(prst);
    };
    patterns.set(src, p);
  }
  return p;
}
var PH, DIR, PROFILES, lights, patterns;
var init_slides_light = __esm({
  "../../../core/crates/uo-wasm/js/slides-light.ts"() {
    PH = [0, 10, 20, 30, 40, 50, 60, 70, 75, 80, 85];
    DIR = { t: 0, tl: 45, l: 90, bl: 135, b: 180, br: -135, r: -90, tr: -45 };
    PROFILES = {
      relaxedInset: [81, 73, 67.5, 61.5, 54.5, 50, 48, 42.5, 38, 34, 30.5, -40.5, -50, -50, -50, -48.5, -44.5, -40, -36, -28, -20, -14, -7, -1.5],
      softRound: [80, 80, 68, -39, -53, -60.5, -60.5, -57, -52, -50, -49, -45.5, -39.5, -36, -32.5, -30.5, -26.5, -17.5, -18, -15, -10.5, -6.5, -3.5, -0.5],
      convex: [4, 4, 4, 10.5, 16, 20, 23.5, 28.5, 32, 34.5, 37.5, 40, 43.5, 46.5, 49, 50, 50.5, 53.5, 58.5, 62.5, 69, 67, 39.5, 1],
      coolSlant: [73.5, 69.5, 68, 67, 66.5, 66, 63, 51.5, 45, 33.5, 26.5, 11, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    };
    lights = /* @__PURE__ */ new WeakMap();
    patterns = /* @__PURE__ */ new WeakMap();
  }
});

// ../../../core/crates/uo-wasm/js/slides-transition.ts
function easeInOut(p) {
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, p)));
}
function easeOut3(p) {
  const q = 1 - Math.max(0, Math.min(1, p));
  return 1 - q * q * q;
}
function easePow(p, k, end = 1) {
  const t = clamp01(p / end);
  return t < 0.5 ? 0.5 * Math.pow(2 * t, k) : 1 - 0.5 * Math.pow(2 * (1 - t), k);
}
function hash012(a, b) {
  let h = a * 374761393 + b * 668265263 | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function scratch(slot, w, h) {
  let c = scratches[slot];
  if (!c) {
    c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
    scratches[slot] = c;
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const x = c.getContext("2d");
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "source-over";
  x.clearRect(0, 0, w, h);
  return { c, x };
}
function conicMask(m, r, pts, ccw = false) {
  const mk = m;
  if (typeof mk.createConicGradient !== "function") return false;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const g = mk.createConicGradient.call(m, -Math.PI / 2, cx, cy);
  const list = ccw ? pts.map(([o, a]) => [1 - o, a]).reverse() : pts;
  let last = 0;
  for (const [o, a] of list) {
    last = Math.max(last, clamp01(o));
    g.addColorStop(last, `rgba(255,255,255,${clamp01(a)})`);
  }
  m.fillStyle = g;
  m.fillRect(r.x, r.y, r.w, r.h);
  return true;
}
function wheelPts(n, q, soft) {
  const span = 1 / n, pts = [];
  const s = Math.min(soft, span * q * 2, span * (1 - q) * 2);
  for (let i = 0; i < n; i++) {
    const a0 = i * span, front = a0 + span * q;
    pts.push([a0, 1], [front - s / 2, 1], [front + s / 2, 0], [a0 + span, 0]);
  }
  return pts;
}
function cornerColor(img, r) {
  const t = scratch(3, 1, 1);
  t.x.drawImage(img, r.x + r.w * 5e-3, r.y + r.h * 0.955, r.w * 0.03, r.h * 0.04, 0, 0, 1, 1);
  const d = t.x.getImageData(0, 0, 1, 1).data;
  return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
}
function softOver(ctx, from, to, r, cw, ch, paintMask) {
  draw(ctx, from, r);
  const t = scratch(0, cw, ch);
  t.x.drawImage(to, 0, 0);
  t.x.globalCompositeOperation = "destination-in";
  paintMask(t.x);
  ctx.drawImage(t.c, 0, 0);
}
function linearMask(m, ax, ay, bx, by, q, band, r) {
  const s = q * (1 + band) - band;
  const dx = bx - ax, dy = by - ay;
  const x0 = ax + dx * s, y0 = ay + dy * s;
  const g = m.createLinearGradient(x0, y0, x0 + dx * band, y0 + dy * band);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  m.fillStyle = g;
  m.fillRect(r.x, r.y, r.w, r.h);
}
function softShape(m, q, band, shape, steps = 12) {
  const mk = scratch(1, m.canvas.width, m.canvas.height);
  mk.x.globalCompositeOperation = "lighter";
  mk.x.fillStyle = `rgba(255,255,255,${(1 / steps).toFixed(4)})`;
  for (let i = 0; i < steps; i++) {
    const k = q + band * (0.5 - (i + 0.5) / steps);
    if (k <= 0) continue;
    mk.x.beginPath();
    shape(k, mk.x);
    mk.x.fill();
  }
  m.drawImage(mk.c, 0, 0);
}
function flipTile(ctx, from, to, x, y, w, h, f, horizontalAxis) {
  const ff = clamp01(f);
  const img = ff < 0.5 ? from : to;
  const k = Math.abs(Math.cos(Math.PI * ff));
  if (k < 0.01) return;
  ctx.save();
  if (horizontalAxis) {
    const cy = y + h / 2;
    ctx.translate(0, cy);
    ctx.scale(1, k);
    ctx.translate(0, -cy);
  } else {
    const cx = x + w / 2;
    ctx.translate(cx, 0);
    ctx.scale(k, 1);
    ctx.translate(-cx, 0);
  }
  ctx.globalAlpha *= 0.75 + 0.25 * k;
  ctx.drawImage(img, x, y, w, h, x, y, w, h);
  ctx.restore();
}
function draw(ctx, img, r, dx = 0, dy = 0) {
  ctx.drawImage(img, r.x, r.y, r.w, r.h, r.x + dx, r.y + dy, r.w, r.h);
}
function dirVec(dir) {
  switch (dir) {
    case "r":
      return [1, 0];
    case "u":
      return [0, -1];
    case "d":
      return [0, 1];
    case "lu":
      return [-1, -1];
    case "ru":
      return [1, -1];
    case "ld":
      return [-1, 1];
    case "rd":
      return [1, 1];
    default:
      return [-1, 0];
  }
}
function revealOver(ctx, from, to, r, filter, q) {
  draw(ctx, from, r);
  ctx.save();
  const a = applyReveal(ctx, filter, q, r.x, r.y, r.w, r.h);
  ctx.globalAlpha *= a;
  draw(ctx, to, r);
  ctx.restore();
}
function drawScaled(ctx, img, r, kx, ky, rot = 0, alpha = 1, cx = r.x + r.w / 2, cy = r.y + r.h / 2) {
  if (kx <= 1e-3 || ky <= 1e-3 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.scale(kx, ky);
  ctx.translate(-cx, -cy);
  draw(ctx, img, r);
  ctx.restore();
}
function paintTransition(ctx, from, to, tr, p, r, canvasW, canvasH) {
  const a = tr.attrs;
  const dir = a["dir"] ?? "";
  const thruBlk = a["thruBlk"] === "1" || a["thruBlk"] === "true";
  ctx.save();
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  switch (tr.type) {
    case "cut": {
      if (thruBlk) {
        if (p < 0.5) draw(ctx, from, r);
      } else draw(ctx, p > 0 ? to : from, r);
      break;
    }
    case "fade": {
      if (thruBlk) {
        ctx.globalAlpha = p < 0.5 ? 1 - easeInOut(2 * p) : easeInOut(2 * p - 1);
        draw(ctx, p < 0.5 ? from : to, r);
      } else {
        draw(ctx, from, r);
        ctx.globalAlpha = easeInOut(p);
        draw(ctx, to, r);
      }
      break;
    }
    case "push": {
      const e = easeInOut(p);
      const [vx, vy] = dirVec(dir || "l");
      draw(ctx, from, r, vx * r.w * e, vy * r.h * e);
      draw(ctx, to, r, vx * r.w * (e - 1), vy * r.h * (e - 1));
      break;
    }
    case "cover": {
      const [vx, vy] = dirVec(dir || "l");
      const e = vx !== 0 && vy !== 0 ? easeOut3(p) : easePow(p, 3);
      draw(ctx, from, r);
      draw(ctx, to, r, -vx * r.w * (1 - e), -vy * r.h * (1 - e));
      break;
    }
    case "pull": {
      const [vx, vy] = dirVec(dir || "l");
      const t = clamp01((p - 0.07) / 0.31);
      const e = vx !== 0 && vy !== 0 ? t * t * (3 - 2 * t) : easePow(p, 1.8, 0.9);
      draw(ctx, to, r);
      draw(ctx, from, r, vx * r.w * e, vy * r.h * e);
      break;
    }
    case "wipe": {
      const [vx, vy] = dirVec(dir || "l");
      const ax = vx > 0 ? r.x : vx < 0 ? r.x + r.w : r.x, ay = vy > 0 ? r.y : vy < 0 ? r.y + r.h : r.y;
      const bx = vx > 0 ? r.x + r.w : vx < 0 ? r.x : r.x, by = vy > 0 ? r.y + r.h : vy < 0 ? r.y : r.y;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => linearMask(m, ax, ay, bx, by, p, 1, r));
      break;
    }
    case "split": {
      const vert = a["orient"] === "vert";
      const inward = a["dir"] === "in";
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        const half = (x0, y0, x1, y1, clip) => {
          m.save();
          m.beginPath();
          m.rect(...clip);
          m.clip();
          linearMask(m, x0, y0, x1, y1, p, 1, r);
          m.restore();
        };
        if (vert) {
          if (inward) {
            half(r.x, cy, cx, cy, [r.x, r.y, r.w / 2, r.h]);
            half(r.x + r.w, cy, cx, cy, [cx, r.y, r.w / 2, r.h]);
          } else {
            half(cx, cy, r.x, cy, [r.x, r.y, r.w / 2, r.h]);
            half(cx, cy, r.x + r.w, cy, [cx, r.y, r.w / 2, r.h]);
          }
        } else if (inward) {
          half(cx, r.y, cx, cy, [r.x, r.y, r.w, r.h / 2]);
          half(cx, r.y + r.h, cx, cy, [r.x, cy, r.w, r.h / 2]);
        } else {
          half(cx, cy, cx, r.y, [r.x, r.y, r.w, r.h / 2]);
          half(cx, cy, cx, r.y + r.h, [r.x, cy, r.w, r.h / 2]);
        }
      });
      break;
    }
    case "randomBar": {
      const vert = dir === "vert";
      const n = Math.max(60, Math.round((vert ? r.w : r.h) / 2));
      draw(ctx, from, r);
      for (let i = 0; i < n; i++) {
        const u = (hash012(i, 11) + hash012(i, 29)) / 2;
        const al = clamp01((p - 0.18 - 0.4 * u) / 0.3);
        if (al <= 0) continue;
        ctx.globalAlpha = al;
        if (vert) {
          const bx = r.x + i * r.w / n, bw = r.w / n + 0.5;
          ctx.drawImage(to, bx, r.y, bw, r.h, bx, r.y, bw, r.h);
        } else {
          const by = r.y + i * r.h / n, bh = r.h / n + 0.5;
          ctx.drawImage(to, r.x, by, r.w, bh, r.x, by, r.w, bh);
        }
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "blinds": {
      const vert = dir === "vert";
      const n = 12;
      for (let i = 0; i < n; i++) {
        const f = (p - 0.1 - 0.4 * i / (n - 1)) / 0.35;
        if (vert) flipTile(ctx, from, to, r.x + i * r.w / n, r.y, r.w / n + 0.5, r.h, f, false);
        else flipTile(ctx, from, to, r.x, r.y + i * r.h / n, r.w, r.h / n + 0.5, f, true);
      }
      break;
    }
    case "checker": {
      const vert = dir === "vert";
      const cols = 10, rows = 6;
      for (let rI = 0; rI < rows; rI++) {
        for (let c = 0; c < cols; c++) {
          const lead = vert ? rI / (rows - 1) : c / (cols - 1);
          const f = (p - 0.5 * lead - 0.05 * hash012(c, rI)) / 0.45;
          flipTile(ctx, from, to, r.x + c * r.w / cols, r.y + rI * r.h / rows, r.w / cols + 0.5, r.h / rows + 0.5, f, vert);
        }
      }
      break;
    }
    case "strips": {
      const [vx, vy] = dirVec(dir || "lu");
      const ax = vx > 0 ? r.x : r.x + r.w, ay = vy > 0 ? r.y : r.y + r.h;
      const bx = vx > 0 ? r.x + r.w : r.x, by = vy > 0 ? r.y + r.h : r.y;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => linearMask(m, ax, ay, bx, by, p, 1, r));
      break;
    }
    case "circle":
    case "diamond":
    case "plus": {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const R = Math.hypot(r.w, r.h) / 2;
      const band = 0.5;
      const q = p * (1 + band) - band / 2;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => softShape(m, q, band, (k, x) => {
        if (tr.type === "circle") x.arc(cx, cy, R * k, 0, Math.PI * 2);
        else if (tr.type === "diamond") {
          x.moveTo(cx, cy - r.h * k);
          x.lineTo(cx + r.w * k, cy);
          x.lineTo(cx, cy + r.h * k);
          x.lineTo(cx - r.w * k, cy);
          x.closePath();
        } else {
          const aw = r.w / 2 * k * 1.2, ah = r.h / 2 * k * 1.2;
          x.rect(cx - aw, r.y, aw * 2, r.h);
          x.rect(r.x, cy - ah, r.w, ah * 2);
        }
      }, 16));
      break;
    }
    case "zoom": {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const soft = 0.06;
      if (dir === "in") {
        const k = clamp01(1 - 2 * p);
        draw(ctx, to, r);
        if (k > 0) softOver(ctx, to, from, r, canvasW, canvasH, (m) => softShape(m, k, soft, (kk, x) => {
          x.rect(cx - r.w * kk / 2, cy - r.h * kk / 2, r.w * kk, r.h * kk);
        }, 8));
      } else {
        const k = clamp01(2 * p - 1);
        if (k <= 0) draw(ctx, from, r);
        else softOver(ctx, from, to, r, canvasW, canvasH, (m) => softShape(m, k, soft, (kk, x) => {
          x.rect(cx - r.w * kk / 2, cy - r.h * kk / 2, r.w * kk, r.h * kk);
        }, 8));
      }
      break;
    }
    case "wedge": {
      const h = p / 2, sw = Math.min(0.06, p, 1 - p);
      let ok = false;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        ok = conicMask(m, r, [[0, 1], [h - sw / 2, 1], [h + sw / 2, 0], [1 - h - sw / 2, 0], [1 - h + sw / 2, 1], [1, 1]]);
      });
      if (!ok) revealOver(ctx, from, to, r, "wedge", p);
      break;
    }
    case "wheel": {
      const n = Math.max(1, parseInt(a["spokes"] ?? "4", 10) || 4);
      let ok = false;
      if (n <= 2) softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        ok = conicMask(m, r, wheelPts(n, p, 0.06));
      });
      if (!ok) revealOver(ctx, from, to, r, `wheel(${n})`, p);
      break;
    }
    case "wheelReverse": {
      const n = Math.max(1, parseInt(a["spokes"] ?? "1", 10) || 1);
      let ok = false;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        ok = conicMask(m, r, wheelPts(n, p, 0.06), true);
      });
      if (ok) break;
      draw(ctx, from, r);
      ctx.save();
      ctx.translate(r.x + r.w, 0);
      ctx.scale(-1, 1);
      ctx.translate(-r.x, 0);
      applyReveal(ctx, `wheel(${a["spokes"] ?? "1"})`, p, r.x, r.y, r.w, r.h);
      ctx.translate(r.x + r.w, 0);
      ctx.scale(-1, 1);
      ctx.translate(-r.x, 0);
      draw(ctx, to, r);
      ctx.restore();
      break;
    }
    case "dissolve":
      revealOver(ctx, from, to, r, "dissolve", p);
      break;
    case "comb": {
      const n = 8, e = easeInOut(p);
      draw(ctx, from, r);
      const vert = dir === "vert";
      for (let i = 0; i < n; i++) {
        ctx.save();
        ctx.beginPath();
        if (vert) ctx.rect(r.x + i * r.w / n, r.y, r.w / n + 0.5, r.h);
        else ctx.rect(r.x, r.y + i * r.h / n, r.w, r.h / n + 0.5);
        ctx.clip();
        const s = i % 2 === 0 ? 1 : -1;
        if (vert) draw(ctx, to, r, 0, s * r.h * (1 - e));
        else draw(ctx, to, r, s * r.w * (1 - e), 0);
        ctx.restore();
      }
      break;
    }
    case "newsflash": {
      draw(ctx, from, r);
      drawScaled(ctx, to, r, p, p, (1 - p) * Math.PI * 4);
      break;
    }
    case "flash": {
      if (p < 0.62) {
        draw(ctx, from, r);
        ctx.fillStyle = `rgba(255,255,255,${clamp01(p / 0.12).toFixed(3)})`;
      } else {
        draw(ctx, to, r);
        ctx.fillStyle = `rgba(255,255,255,${clamp01((0.95 - p) / 0.33).toFixed(3)})`;
      }
      ctx.fillRect(r.x, r.y, r.w, r.h);
      break;
    }
    case "reveal": {
      const [vx] = dirVec(dir === "r" ? "r" : "l");
      if (thruBlk) {
        const out = clamp01(p / 0.45);
        if (out < 1) {
          ctx.globalAlpha = 1 - out;
          draw(ctx, from, r, vx * r.w * 0.15 * out, 0);
        }
        const inn = clamp01((p - 0.6) / 0.2);
        if (inn > 0) {
          ctx.globalAlpha = inn;
          draw(ctx, to, r);
        }
      } else {
        draw(ctx, from, r);
        ctx.globalAlpha = p;
        draw(ctx, to, r);
        const w = 1 - Math.abs(2 * p - 1);
        if (w > 0) {
          const c0 = cornerColor(from, r), c1 = cornerColor(to, r);
          const mix = (i) => Math.round(c0[i] + (c1[i] - c0[i]) * p);
          ctx.globalAlpha = w;
          ctx.fillStyle = `rgb(${mix(0)},${mix(1)},${mix(2)})`;
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }
      }
      break;
    }
    // ── aproximações 2D das transições 3D/dinâmicas ──
    case "pan":
    case "conveyor":
    case "gallery":
    case "ferris": {
      const e = easeInOut(p);
      const [vx, vy] = dirVec(dir === "r" ? "r" : dir === "u" ? "u" : dir === "d" ? "d" : "l");
      const k = tr.type === "pan" ? 1 : 1 - 0.15 * Math.sin(Math.PI * p);
      drawScaled(ctx, from, r, k, k, 0, 1, r.x + r.w / 2 + vx * r.w * e, r.y + r.h / 2 + vy * r.h * e);
      drawScaled(ctx, to, r, k, k, 0, 1, r.x + r.w / 2 + vx * r.w * (e - 1), r.y + r.h / 2 + vy * r.h * (e - 1));
      break;
    }
    case "prism": {
      const e = easeInOut(p);
      const [vx] = dirVec(dir === "r" ? "r" : "l");
      const fromW = 1 - e, toW = e;
      ctx.save();
      ctx.translate(vx < 0 ? r.x : r.x + r.w, 0);
      ctx.scale(fromW || 1e-3, 1);
      ctx.translate(-(vx < 0 ? r.x : r.x + r.w), 0);
      draw(ctx, from, r);
      ctx.restore();
      ctx.save();
      ctx.translate(vx < 0 ? r.x + r.w : r.x, 0);
      ctx.scale(toW || 1e-3, 1);
      ctx.translate(-(vx < 0 ? r.x + r.w : r.x), 0);
      draw(ctx, to, r);
      ctx.restore();
      break;
    }
    case "flip":
    case "switch": {
      const e = easeInOut(p);
      if (e < 0.5) drawScaled(ctx, from, r, 1 - 2 * e, 1 - 0.1 * e);
      else drawScaled(ctx, to, r, 2 * e - 1, 1 - 0.1 * (1 - e));
      break;
    }
    case "doors":
    case "window": {
      const e = easeInOut(p);
      const vert = (a["dir"] ?? "vert") === "vert";
      drawScaled(ctx, to, r, 0.8 + 0.2 * e, 0.8 + 0.2 * e, 0, Math.min(1, e * 1.4));
      for (const side of [0, 1]) {
        ctx.save();
        ctx.beginPath();
        if (vert) ctx.rect(r.x + side * r.w / 2, r.y, r.w / 2, r.h);
        else ctx.rect(r.x, r.y + side * r.h / 2, r.w, r.h / 2);
        ctx.clip();
        const ox = vert ? side === 0 ? r.x : r.x + r.w : r.x + r.w / 2;
        const oy = vert ? r.y + r.h / 2 : side === 0 ? r.y : r.y + r.h;
        ctx.translate(ox, oy);
        if (vert) ctx.scale(Math.max(1e-3, 1 - e), 1);
        else ctx.scale(1, Math.max(1e-3, 1 - e));
        ctx.translate(-ox, -oy);
        draw(ctx, from, r);
        ctx.restore();
      }
      break;
    }
    case "warp":
    case "flythrough": {
      const e = easeInOut(p);
      const inward = (a["dir"] ?? "in") === "in";
      if (inward) {
        drawScaled(ctx, from, r, 1 + e, 1 + e, 0, 1 - e);
        drawScaled(ctx, to, r, 0.5 + 0.5 * e, 0.5 + 0.5 * e, 0, e);
      } else {
        drawScaled(ctx, from, r, 1 - 0.5 * e, 1 - 0.5 * e, 0, 1 - e);
        drawScaled(ctx, to, r, 2 - e, 2 - e, 0, e);
      }
      break;
    }
    case "prstTrans": {
      const e = easeInOut(p);
      draw(ctx, to, r);
      const prst = a["prst"] ?? "";
      if (prst === "fallOver") drawScaled(ctx, from, r, 1, Math.max(1e-3, Math.cos(e * Math.PI / 2)), 0, 1, r.x + r.w / 2, r.y + r.h);
      else if (prst === "curtains" || prst === "drape") {
        for (const side of [0, 1]) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(r.x + side * r.w / 2, r.y, r.w / 2, r.h);
          ctx.clip();
          const ox = side === 0 ? r.x : r.x + r.w;
          ctx.translate(ox, 0);
          ctx.scale(Math.max(1e-3, 1 - e), 1);
          ctx.translate(-ox, 0);
          draw(ctx, from, r);
          ctx.restore();
        }
      } else {
        ctx.globalAlpha = 1 - e;
        draw(ctx, from, r, (a["invX"] === "1" ? 1 : -1) * r.w * e * 0.2, 0);
      }
      break;
    }
    default: {
      draw(ctx, from, r);
      ctx.globalAlpha = p;
      draw(ctx, to, r);
    }
  }
  ctx.restore();
}
var clamp01, scratches;
var init_slides_transition = __esm({
  "../../../core/crates/uo-wasm/js/slides-transition.ts"() {
    init_slides_reveal();
    clamp01 = (v) => Math.max(0, Math.min(1, v));
    scratches = [];
  }
});

// ../../../core/crates/uo-wasm/js/slides-engine.ts
async function convertPpt(src, bytes, tsStrict) {
  pptModule ??= fetchBytes(src).then(async (b) => {
    const module = await WebAssembly.compile(b);
    return { module, conv: bindSlidesPpt((await WebAssembly.instantiate(module, {})).exports) };
  });
  const m = await pptModule.catch((e) => {
    pptModule = null;
    throw e;
  });
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    try {
      return m.conv.convert(bytes, { tsStrict, reserveScale: scale });
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, 2 * m.conv.memoryBytes() / pptReserveBytes(bytes.length));
      m.conv = bindSlidesPpt((await WebAssembly.instantiate(m.module, {})).exports);
    }
  }
}
function kill(inst) {
  inst.dead = true;
  inst.handles = 0;
  if (current === inst) {
    current = null;
    loading = null;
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
function loadSlidesModule(opts) {
  if (current && !current.dead) return Promise.resolve(new SlidesModule(current, opts));
  loading ??= (async () => {
    if (opts.wasm === void 0) throw new Error("loadSlidesModule: no wasm source");
    const { instance } = await WebAssembly.instantiate(await fetchBytes(opts.wasm), {});
    const inst = new Instance(bindSlides(instance.exports), instance.exports);
    current = inst;
    return inst;
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading.then((inst) => new SlidesModule(inst, opts));
}
function currentSlidesModule(opts) {
  return current && !current.dead ? new SlidesModule(current, opts) : null;
}
function slidesHandles() {
  return current?.handles ?? 0;
}
function fontStackWithFallback(host, family, bold, italic) {
  const cut = family.indexOf("");
  if (cut < 0) return host(family, bold, italic);
  const parts = family.slice(cut + 1).split("");
  const extra = [];
  const add = (f) => {
    if (f && !extra.includes(f)) extra.push(f);
  };
  add(parts[1]);
  for (let i = 5; i + 1 < parts.length; i += 2) add(parts[i + 1]);
  add(parts[3]);
  const base = host(family.slice(0, cut), bold, italic);
  if (!extra.length) return base;
  const items = base.split(",").map((s) => s.trim());
  let at2 = items.findIndex((s) => GENERIC_FAMILIES.has(s.toLowerCase()));
  if (at2 < 0) at2 = items.length;
  const quoted = extra.map((f) => `"${f.replace(/["\\]/g, "")}"`).filter((q) => !items.includes(q));
  items.splice(at2, 0, ...quoted);
  return items.join(", ");
}
function bitmapKey(d) {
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
var STOPPED, Instance, current, loading, pptModule, fetchBytes, isCfb, GENERIC_FAMILIES, FONT_PROBE, PENDING, CHARTS_LEFT, RAW, SlidesModule, MIN_VIEW_GEN, SlidesDocument, SlidesShowHandle, SlidesTimelineHandle;
var init_slides_engine = __esm({
  "../../../core/crates/uo-wasm/js/slides-engine.ts"() {
    init_slides();
    init_slides2();
    init_slots();
    init_paint_slides();
    init_slides_effects();
    init_slides_light();
    init_slides_transition();
    STOPPED = "uo-wasm: the Slides engine instance stopped after a trap; open the deck again";
    Instance = class {
      dead = false;
      /** the live handles (decks, views, shows, timelines) of this instance */
      handles = 0;
      uo;
      exports;
      constructor(uo, exports) {
        this.uo = uo;
        this.exports = exports;
      }
    };
    current = null;
    loading = null;
    pptModule = null;
    fetchBytes = async (src) => {
      const r = await src;
      if (r instanceof Uint8Array) return r;
      if (r instanceof ArrayBuffer) return new Uint8Array(r);
      const res = typeof r === "string" || r instanceof URL ? await fetch(r) : r;
      if (!res.ok) throw new Error(`${res.url || "wasm"}: HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    };
    isCfb = (b) => b.length > 3 && b[0] === 208 && b[1] === 207 && b[2] === 17 && b[3] === 224;
    GENERIC_FAMILIES = /* @__PURE__ */ new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "math", "emoji"]);
    FONT_PROBE = "mmmmmmmmmmlli0WQ@";
    PENDING = 13;
    CHARTS_LEFT = 15;
    RAW = /* @__PURE__ */ new WeakMap();
    SlidesModule = class {
      #inst;
      #opts;
      constructor(inst, opts) {
        this.#inst = inst;
        this.#opts = opts;
      }
      get maxRounds() {
        return this.#inst.uo.maxRounds;
      }
      /** The open options of the binding: PowerPoint's rules with a field clock, or every TS switch (`tsStrict`). */
      #openOptions() {
        const o = this.#opts;
        if (o.tsStrict) return { tsStrict: true };
        return { clock: o.now ? o.now() : /* @__PURE__ */ new Date(), ...o.fieldLang !== void 0 ? { fieldLang: o.fieldLang } : {} };
      }
      /** The instance's exports (the editor routing calls its own exports over the same instance). */
      get exports() {
        return this.#inst.exports;
      }
      /**
       * Opens a deck (`.pptx`, or a `.ppt` through the lazily loaded converter module of `opts.ppt`). Throws `SlidesError`;
       * a corrupt file throws and nothing stays open.
       */
      /** Opens a `.pptx` now (a `.ppt` needs the converter module: status 14). Throws `SlidesError`. */
      openSync(bytes) {
        if (isCfb(bytes)) throw new SlidesError(14, "open", "a .ppt needs the converter module (open)");
        const deck = call(this.#inst, () => this.#inst.uo.open(bytes, this.#openOptions()));
        return new SlidesDocument(this.#inst, deck);
      }
      async open(bytes) {
        let src = bytes;
        if (isCfb(bytes)) {
          if (this.#opts.ppt === void 0) throw new SlidesError(14, "open", "no .ppt converter module configured");
          src = await convertPpt(this.#opts.ppt, bytes, this.#opts.tsStrict === true);
        }
        const deck = call(this.#inst, () => this.#inst.uo.open(src, this.#openOptions()));
        return new SlidesDocument(this.#inst, deck);
      }
    };
    MIN_VIEW_GEN = 1;
    SlidesDocument = class _SlidesDocument {
      #inst;
      #deck;
      #view;
      #tables = newTables();
      #painter = null;
      #host = null;
      #gen = MIN_VIEW_GEN;
      #fontGen = 0;
      #freed = false;
      #capsDone = false;
      /** B4b: the decoded lists of the two stages of the view (the slide on stage, the transition origin) and the frame stream */
      #stage = [null, null];
      /** the link marks of each stage's list (undefined = not read yet for the current list) */
      #stageMarks = [void 0, void 0];
      #slotTables = newTables2();
      #mediaFrame = void 0;
      /** package part -> media ids whose size a request asked for (to answer them when the image finishes decoding) */
      #sizeAsked = /* @__PURE__ */ new Map();
      /**
       * The CSS fonts the layout was measured with, each with the metrics of `FONT_PROBE` in it at that time (the advance and the ink
       * box: a metric-compatible fallback has the same advances, Courier New and Liberation Mono, but not the same ink, which the warp
       * places by). Every paint measures the
       * probe again first and asks the whole layout again when one changed: Safari applies a face added to `document.fonts` to canvas
       * text only at a later rendering update, with no event, so answers kept from before that update would lay out the text with the
       * fallback face's widths (the TS engine measures at every paint and never keeps them)
       */
      #probes = /* @__PURE__ */ new Map();
      /** `MetaDecode`: the decoded compressed EMF+ bitmaps by `bitmapKey` (null = the browser could not decode it) and the decodes running */
      #decoded = /* @__PURE__ */ new Map();
      #decoding = /* @__PURE__ */ new Map();
      /** the read model, per slide (dropped by `refresh`) */
      #outlines = /* @__PURE__ */ new Map();
      #assets = /* @__PURE__ */ new Map();
      #links = /* @__PURE__ */ new Map();
      #count;
      #slideW;
      #slideH;
      constructor(inst, deck) {
        this.#inst = inst;
        this.#deck = deck;
        const sz = deck.size();
        this.#count = sz.count;
        this.#slideW = sz.w;
        this.#slideH = sz.h;
        this.#view = inst.uo.newView(this.#gen);
        inst.handles += 2;
      }
      get count() {
        return this.#count;
      }
      get slideW() {
        return this.#slideW;
      }
      get slideH() {
        return this.#slideH;
      }
      get freed() {
        return this.#freed || this.#inst.dead;
      }
      /** The wasm deck pointer (the editor routing passes it to its own exports of the same instance). */
      get deckPtr() {
        return this.#live().ptr;
      }
      /** After an edit changed the package: the slide count and size are read again and the stages laid out again. */
      refresh() {
        const sz = call(this.#inst, () => this.#live().size());
        this.#count = sz.count;
        this.#slideW = sz.w;
        this.#slideH = sz.h;
        this.#dropReadModel();
        this.#clearStage();
      }
      /**
       * The viewer leaves out the hidden slides (`show="0"`, 0.9.4: navigation, count, thumbnails, accessible text, shows; every
       * slide hidden = all shown) or keeps them (the default; the editor). The slide indexes of every call follow.
       */
      setSkipHidden(on) {
        const deck = this.#live();
        if (typeof deck.setSkipHidden !== "function") return;
        call(this.#inst, () => deck.setSkipHidden(on));
        this.refresh();
      }
      #dropReadModel() {
        this.#outlines = /* @__PURE__ */ new Map();
        this.#assets = /* @__PURE__ */ new Map();
        this.#links = /* @__PURE__ */ new Map();
      }
      // ── the read model (wave 4): what the viewer used to read from the TS model ──
      /** The accessible outline of slide `i` (cached per slide). */
      outline(i) {
        let o = this.#outlines.get(i);
        if (!o) {
          o = call(this.#inst, () => this.#live().outline(i));
          this.#outlines.set(i, o);
        }
        return o;
      }
      /** The link boxes of slide `i` at `scale` px per EMU and origin `(ox, oy)` (cached for the last few views). */
      links(i, scale, ox, oy) {
        const k = `${i}:${scale}:${ox}:${oy}`;
        let l = this.#links.get(k);
        if (!l) {
          l = call(this.#inst, () => this.#live().links(i, scale, ox, oy));
          if (this.#links.size >= 64) this.#links = /* @__PURE__ */ new Map();
          this.#links.set(k, l);
        }
        return l;
      }
      /** The pictures to decode and the media/GIF shapes of slide `i` (cached per slide). */
      assets(i) {
        let a = this.#assets.get(i);
        if (!a) {
          a = call(this.#inst, () => this.#live().assets(i));
          this.#assets.set(i, a);
        }
        return a;
      }
      /** The media states of a playback stage: `src` a show at `at` = now or a timeline at `at` = t; null = nothing on that stage. */
      mediaStates(src, at2, which, clock2 = {}) {
        const raw = RAW.get(src);
        if (!raw) throw new Error("uo-wasm: not a handle of this document");
        return call(this.#inst, () => this.#live().mediaStates(raw, at2, which, clock2));
      }
      /** Compressed EMF+ bitmaps still decoding (the `MetaDecode` prepare phase): a paint that met them returned `PENDING`. */
      get preparing() {
        return this.#decoding.size;
      }
      /** Compressed EMF+ bitmaps decoded so far (`[decoded, failed]`). */
      get prepared() {
        let f = 0;
        for (const v of this.#decoded.values()) if (!v) f++;
        return [this.#decoded.size - f, f];
      }
      /** The fonts embedded in the package. */
      fonts() {
        return call(this.#inst, () => this.#live().fonts());
      }
      /** The typefaces the slides, layouts and masters name literally. */
      typefaces() {
        return call(this.#inst, () => this.#live().typefaces());
      }
      /** `<p:showPr>` of the presentation, or null. */
      showSettings() {
        return call(this.#inst, () => this.#live().showSettings());
      }
      #live() {
        if (this.#freed) throw new Error("uo-wasm: the Slides document was freed");
        if (this.#inst.dead) throw new Error(STOPPED);
        return this.#deck;
      }
      notes(i) {
        return call(this.#inst, () => this.#live().notes(i));
      }
      /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) is read with U+FFFD; [] for a sound file */
      replacedTextParts() {
        return call(this.#inst, () => this.#live().replacedTextParts());
      }
      part(name) {
        return call(this.#inst, () => this.#live().part(name));
      }
      /** The metrics of `FONT_PROBE` in `font` (1000 px, no kerning) on `ctx`: advance and ink box. */
      static #probeWidth(ctx, font) {
        ctx.font = font;
        const prev = ctx.fontKerning;
        if (prev !== void 0) ctx.fontKerning = "none";
        const m = ctx.measureText(FONT_PROBE);
        if (prev !== void 0) ctx.fontKerning = prev;
        return `${m.width} ${m.actualBoundingBoxLeft} ${m.actualBoundingBoxRight} ${m.actualBoundingBoxAscent} ${m.actualBoundingBoxDescent}`;
      }
      /**
       * Before a paint, on the context being painted (where the TS engine measures): a font the layout was measured with now measures
       * differently (its face reached canvas text), so the host's measuring context is dropped and the layout asked again.
       */
      #checkFonts(ctx, host) {
        if (!this.#probes.size || this.freed) return;
        const prevFont = ctx.font;
        let changed = false;
        for (const [font, w] of this.#probes) if (_SlidesDocument.#probeWidth(ctx, font) !== w) {
          changed = true;
          break;
        }
        ctx.font = prevFont;
        if (changed) {
          host.fontsChanged?.();
          this.fontsChanged();
        }
      }
      /** A font loaded (or the font stack answers changed): every advance may change, the layout is asked again. */
      fontsChanged() {
        this.#probes.clear();
        if (this.freed) return;
        call(this.#inst, () => this.#live().setGeneration(++this.#fontGen));
        this.#clearStage();
      }
      /** The stages are laid out with the old answers: the next frame emits them again. */
      #clearStage() {
        if (this.freed) return;
        call(this.#inst, () => this.#view.clearStage());
        this.#stage = [null, null];
        this.#stageMarks = [void 0, void 0];
      }
      /** The image of `part` finished decoding: the layout that was given 0 x 0 for it learns its size. */
      imageReady(part, img) {
        if (this.freed) return;
        const ids = this.#sizeAsked.get(part);
        if (!ids) return;
        const w = imgW(img), h = imgH(img);
        call(this.#inst, () => {
          for (const id of ids) this.#live().setImageSize(id, w, h);
        });
        this.#sizeAsked.delete(part);
        this.#clearStage();
      }
      /** Starts a new generation of the list stream (the caches overflowed, or a decode failed and the stream is unusable). */
      #rotate() {
        this.#view.free();
        this.#view = this.#inst.uo.newView(++this.#gen);
        this.#tables = newTables();
        this.#stage = [null, null];
        this.#stageMarks = [void 0, void 0];
        this.#slotTables = newTables2();
        this.#painter?.clear();
      }
      /** Starts decoding a compressed EMF+ bitmap (once per key); `host.prepared` is told when it is done. */
      #decode(key, data, host) {
        if (this.#decoding.has(key)) return;
        const g = globalThis;
        const job = (async () => {
          let img = null;
          if (typeof g.createImageBitmap === "function" && typeof Blob === "function") {
            try {
              img = await g.createImageBitmap(new Blob([data.slice()]));
            } catch {
              img = null;
            }
          }
          if (this.#freed) {
            img?.close?.();
            return;
          }
          this.#decoded.set(key, img);
          this.#decoding.delete(key);
          host.prepared?.();
        })();
        this.#decoding.set(key, job);
      }
      /**
       * Starts decoding the compressed EMF+ bitmaps of the metafile picture in `part` (the TS `warmImage` → `prepareSpecialImage`,
       * run when the viewer opens the deck): a later paint finds them decoded instead of returning `PENDING`. A part that is no
       * EMF+ picture has none.
       */
      prepareSpecial(part, host) {
        if (this.freed) return;
        const blobs = call(this.#inst, () => this.#live().metaBitmaps(part));
        for (const b of blobs) {
          const k = bitmapKey(b);
          if (!this.#decoded.has(k)) this.#decode(k, b, host);
        }
      }
      /** The answers to a request list, or null when a picture still decodes (the paint returns `PENDING`). */
      #answers(reqs, host) {
        let pending = false;
        const ctx = host.measureCtx;
        const kern = ctx.fontKerning !== void 0;
        const stack = (f) => fontStackWithFallback((x, y, z) => host.fontStack(x, y, z), f.family, f.bold, f.italic);
        const font = (f, px) => `${f.italic ? "italic " : ""}${f.bold ? "700 " : "400 "}${px}px ${stack(f)}`;
        const out = [];
        for (const r of reqs) {
          if (r.kind === "charAt1000") {
            ctx.font = font(r.face, 1e3);
            const prev = ctx.fontKerning;
            if (kern) ctx.fontKerning = "none";
            out.push(ctx.measureText(r.ch).width);
            if (kern) ctx.fontKerning = prev;
          } else if (r.kind === "kernAt1000") {
            ctx.font = font(r.face, 1e3);
            const prev = ctx.fontKerning;
            if (kern) ctx.fontKerning = "none";
            const w0 = ctx.measureText(r.text).width;
            if (kern) ctx.fontKerning = "normal";
            const w1 = ctx.measureText(r.text).width;
            if (kern) ctx.fontKerning = prev;
            out.push(w0, w1);
          } else if (r.kind === "width" || r.kind === "metrics") {
            ctx.font = r.face.family === "" ? "10px sans-serif" : font(r.face, r.sizePx);
            const prevK = ctx.fontKerning, prevL = ctx.letterSpacing;
            if (kern && r.kerning !== "current") ctx.fontKerning = r.kerning;
            if (prevL !== void 0) ctx.letterSpacing = `${r.letterSpacingPx}px`;
            const m = ctx.measureText(r.text);
            if (kern && r.kerning !== "current") ctx.fontKerning = prevK;
            if (prevL !== void 0) ctx.letterSpacing = prevL;
            if (r.kind === "width") out.push(m.width);
            else {
              const fa = m.fontBoundingBoxAscent;
              const fd = m.fontBoundingBoxDescent;
              out.push(m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, fa ?? NaN, fd ?? NaN);
            }
          } else if (r.kind === "metaText") {
            ctx.font = r.font;
            const m = ctx.measureText(r.text);
            out.push(m.width, m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN);
          } else if (r.kind === "metaDecode") {
            if (this.#decoded.has(r.key)) {
              const img = this.#decoded.get(r.key);
              if (img) out.push(imgW(img), imgH(img));
              else out.push(NaN, NaN);
            } else {
              this.#decode(r.key, r.data, host);
              pending = true;
              out.push(NaN, NaN);
            }
          } else if (r.kind === "fontAvailable") {
            ctx.font = `40px ${r.family}`;
            const a = ctx.measureText("mmmmmmmmmmlli").width;
            ctx.font = "40px monospace";
            out.push(a !== ctx.measureText("mmmmmmmmmmlli").width ? 1 : 0);
          } else {
            const img = host.image(r.part);
            if (img) out.push(imgW(img), imgH(img));
            else {
              out.push(0, 0);
              let s = this.#sizeAsked.get(r.part);
              if (!s) this.#sizeAsked.set(r.part, s = /* @__PURE__ */ new Set());
              s.add(r.media);
            }
          }
        }
        for (const r of reqs) {
          if ((r.kind === "charAt1000" || r.kind === "kernAt1000" || r.kind === "width" || r.kind === "metrics") && r.face.family !== "") {
            const f = font(r.face, 1e3);
            if (!this.#probes.has(f)) this.#probes.set(f, _SlidesDocument.#probeWidth(ctx, f));
          }
        }
        return pending ? null : Float64Array.from(out);
      }
      #painterFor(host) {
        if (!this.#painter || this.#host !== host) {
          const tables = () => this.#tables;
          const env = {
            fontStack: (f, b, i) => fontStackWithFallback((x, y, z) => host.fontStack(x, y, z), f, b, i),
            media: (index) => {
              const m = tables().media[index];
              return m ? host.image(m.part) : null;
            },
            bitmap: (index) => {
              const b = tables().bitmaps[index];
              return b ? this.#view.bitmap(b.data) : null;
            },
            // B5b: a metafile, PICT or TIFF picture is a recipe the painter replays (meta-player.ts), not RGBA
            recipe: (index) => {
              const b = tables().bitmaps[index];
              return b && this.#view.isRecipe(b.data) ? this.#view.bitmap(b.data) : null;
            },
            decodeBlob: (data) => this.#decoded.get(bitmapKey(data)) ?? null,
            mediaFrame: (shape) => this.#mediaFrame?.(shape),
            // the bevel light tables and the pattern rows of uo-drawingml, from the module (P5: no drawingml engine module in the
            // viewer's Rust path); a host may still inject its own
            light: wasmLight(this.#inst.uo),
            patternRows: patternRowsOf(this.#inst.uo),
            ...host.extra
          };
          this.#host = host;
          this.#painter = new SlidesPainter(env);
        }
        return this.#painter;
      }
      /**
       * Paints slide `index` into `ctx` at `scale` px per EMU, origin `(ox, oy)` px: emit (the measure loop), decode, interpret. The
       * context's transform is the caller's (the TS `paintSlideTo` is called under the same transform).
       */
      paint(ctx, index, scale, ox, oy, host, o = {}) {
        const deck = this.#live();
        this.#caps(deck, host);
        this.#checkFonts(ctx, host);
        const painter = this.#painterFor(host);
        const max = this.#inst.uo.maxRounds;
        for (let round = 1; round <= max + 1; round++) {
          const sup = o.suppressText;
          const r = call(this.#inst, () => sup !== void 0 && sup >= 0 ? deck.emitSuppress(this.#view, index, scale, ox, oy, sup) : deck.emit(this.#view, index, scale, ox, oy));
          if (r.status === 12 && "requests" in r) {
            if (round > max) return { status: 12, charts: 0, rounds: round };
            const nums = this.#answers(r.requests, host);
            if (!nums) return { status: PENDING, charts: 0, rounds: round };
            call(this.#inst, () => deck.answer(nums));
            continue;
          }
          if (r.status !== 0 || !("message" in r)) return { status: r.status, charts: 0, rounds: round };
          let list;
          try {
            list = decodeSlidesList(r.message, this.#tables);
          } catch (e) {
            this.#rotate();
            throw e;
          }
          const left = o.skipCharts === true && r.charts.length > 0;
          const marks = !left && o.linkAreas ? this.#linkMarks(deck, -1) : null;
          if (!left) painter.paint(ctx, list, this.#tables, void 0, void 0, marks && o.linkAreas ? { marks, out: o.linkAreas } : void 0);
          if (r.newGeneration) this.#rotate();
          return { status: left ? CHARTS_LEFT : 0, charts: r.charts.length, rounds: round };
        }
        return { status: 12, charts: 0, rounds: max + 1 };
      }
      /** The link marks of the view's last still list (`which` -1) or of stage `which`; null when there are none (an older module). */
      #linkMarks(deck, which) {
        if (typeof deck.linkMarks !== "function") return null;
        try {
          return call(this.#inst, () => deck.linkMarks(this.#view, which));
        } catch (e) {
          if (e instanceof SlidesError) return null;
          throw e;
        }
      }
      /** The canvas capabilities change the layout (the TS tests each at every site): the table keeps them (set once). */
      #caps(deck, host) {
        if (this.#capsDone) return;
        const m = host.measureCtx;
        call(this.#inst, () => deck.setCaps({
          fontKerning: "fontKerning" in m,
          letterSpacing: "letterSpacing" in m,
          segmenter: typeof Intl.Segmenter === "function",
          fontBoundingBox: typeof TextMetrics !== "undefined" && "fontBoundingBoxAscent" in TextMetrics.prototype
        }));
        this.#capsDone = true;
      }
      /**
       * B4b: paints a playback frame — `src` a show handle at clock `at` (= now) or a timeline handle at `at` (= t); `which` 0 = the
       * slide on stage, 1 = the origin of the running transition (frozen at its animation time). The stage's list (with slots) is
       * emitted when the slide, the viewport or the hooks' structure changes; every frame evaluates the slots in Rust and the
       * painter applies the values (and paints the shapes the frame re-emitted).
       */
      paintStage(ctx, src, at2, which, scale, ox, oy, host, o = {}) {
        const deck = this.#live();
        const raw = RAW.get(src);
        if (!raw) throw new Error("uo-wasm: not a handle of this document");
        this.#caps(deck, host);
        if (which === 0) this.#checkFonts(ctx, host);
        const painter = this.#painterFor(host);
        const max = this.#inst.uo.maxRounds;
        for (let round = 1; round <= max + 1; round++) {
          const r = call(this.#inst, () => deck.stage(this.#view, raw, at2, which, scale, ox, oy, o.media === true, o.clock ?? {}));
          if (r.status === 12 && "requests" in r) {
            if (round > max) return { status: 12, charts: 0, rounds: round };
            const nums = this.#answers(r.requests, host);
            if (!nums) return { status: PENDING, charts: 0, rounds: round };
            call(this.#inst, () => deck.answer(nums));
            continue;
          }
          if (r.status !== 0 || !("animMs" in r)) return { status: r.status, charts: 0, rounds: round };
          if (r.empty) {
            this.#stage[which] = null;
            this.#stageMarks[which] = void 0;
            return { status: 0, charts: 0, rounds: round, empty: true, animMs: r.animMs };
          }
          const replacements = /* @__PURE__ */ new Map();
          let frame;
          try {
            if (r.list) this.#stage[which] = decodeSlidesList(r.list, this.#tables);
            frame = decodeSlotFrame(r.frame, this.#slotTables);
            for (const rep of frame.replacements) replacements.set(rep.shape, { list: decodeSlidesList(rep.list, this.#tables), values: rep.values });
          } catch (e) {
            this.#rotate();
            throw e;
          }
          const list = this.#stage[which];
          if (!list) return { status: 10, charts: 0, rounds: round };
          if (r.list) this.#stageMarks[which] = void 0;
          let marks = null;
          if (o.linkAreas) {
            if (this.#stageMarks[which] === void 0) this.#stageMarks[which] = this.#linkMarks(deck, which);
            marks = this.#stageMarks[which] ?? null;
          }
          this.#mediaFrame = o.mediaFrame;
          try {
            painter.paint(ctx, list, this.#tables, frame, replacements, marks && o.linkAreas ? { marks, out: o.linkAreas } : void 0);
          } finally {
            this.#mediaFrame = void 0;
          }
          if (r.newGeneration) this.#rotate();
          return { status: 0, charts: 0, rounds: round, animMs: r.animMs, replaced: replacements.size };
        }
        return { status: 12, charts: 0, rounds: max + 1 };
      }
      /** Drops what a long session accumulated (the deck's caches, the painter's canvases). */
      clearCaches() {
        if (this.freed) return;
        call(this.#inst, () => this.#live().clearCaches());
        this.#painter?.clear();
      }
      /** A click slide show over the deck (`from` -1 = the first visible slide). */
      newShow(o) {
        const s = call(this.#inst, () => this.#live().newShow(o));
        this.#inst.handles++;
        return new SlidesShowHandle(this.#inst, s);
      }
      newTimeline(o) {
        const t = call(this.#inst, () => this.#live().newTimeline(o));
        this.#inst.handles++;
        return new SlidesTimelineHandle(this.#inst, t);
      }
      /** Sizes of the painter's caches (the memory tests). */
      cacheSizes() {
        return this.#painter?.cacheSizes() ?? { derived: 0, bitmaps: 0 };
      }
      /** The generation of the list stream (it grows when the caches overflow). */
      get generation() {
        return this.#gen;
      }
      free() {
        if (this.#freed) return;
        this.#freed = true;
        this.#painter?.clear();
        for (const img of this.#decoded.values()) img?.close?.();
        this.#decoded.clear();
        this.#dropReadModel();
        if (!this.#inst.dead) {
          this.#view.free();
          this.#deck.free();
          this.#inst.handles = Math.max(0, this.#inst.handles - 2);
        }
      }
    };
    SlidesShowHandle = class {
      #inst;
      #s;
      #freed = false;
      constructor(inst, s) {
        this.#inst = inst;
        this.#s = s;
        RAW.set(this, s);
      }
      next(now2, mouse = false) {
        return call(this.#inst, () => this.#s.next(now2, mouse));
      }
      prev(now2) {
        return call(this.#inst, () => this.#s.prev(now2));
      }
      goTo(i, now2) {
        return call(this.#inst, () => this.#s.goTo(i, now2));
      }
      first(now2) {
        return call(this.#inst, () => this.#s.first(now2));
      }
      last(now2) {
        return call(this.#inst, () => this.#s.last(now2));
      }
      update(now2) {
        return call(this.#inst, () => this.#s.update(now2));
      }
      dueAt() {
        return call(this.#inst, () => this.#s.dueAt());
      }
      wakeAt(now2) {
        return call(this.#inst, () => this.#s.wakeAt(now2));
      }
      frame(now2) {
        return call(this.#inst, () => this.#s.frame(now2));
      }
      free() {
        if (this.#freed) return;
        this.#freed = true;
        if (!this.#inst.dead) {
          this.#s.free();
          this.#inst.handles = Math.max(0, this.#inst.handles - 1);
        }
      }
    };
    SlidesTimelineHandle = class {
      #inst;
      #t;
      #freed = false;
      constructor(inst, t) {
        this.#inst = inst;
        this.#t = t;
        RAW.set(this, t);
      }
      info() {
        return call(this.#inst, () => this.#t.info());
      }
      stateAt(t) {
        return call(this.#inst, () => this.#t.stateAt(t));
      }
      free() {
        if (this.#freed) return;
        this.#freed = true;
        if (!this.#inst.dead) {
          this.#t.free();
          this.#inst.handles = Math.max(0, this.#inst.handles - 1);
        }
      }
    };
  }
});

// src/rust-engine.ts
var rust_engine_exports = {};
__export(rust_engine_exports, {
  RustSlides: () => RustSlides,
  hitLinkArea: () => hitLinkArea,
  paintTransition: () => paintTransition,
  preloadSlidesEngine: () => preloadSlidesEngine,
  slidesEngineReady: () => slidesEngineReady
});
function withDefaults(s) {
  return { ...s, wasm: s?.wasm ?? new URL(WASM_FILE, import.meta.url), ppt: s?.ppt ?? new URL(PPT_FILE, import.meta.url) };
}
async function preloadSlidesEngine(source) {
  await loadSlidesModule(withDefaults(source));
}
function slidesEngineReady() {
  return currentSlidesModule(withDefaults(void 0)) !== null;
}
function scratchContext() {
  if (measureCtx) return measureCtx;
  const c = typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(1, 1);
  c.width = 1;
  c.height = 1;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  measureCtx = ctx;
  return measureCtx;
}
var WASM_FILE, PPT_FILE, FONT_SETTLE_MS, now, measureCtx, RustSlides;
var init_rust_engine = __esm({
  "src/rust-engine.ts"() {
    "use strict";
    init_slides_engine();
    WASM_FILE = "uo-slides.wasm";
    PPT_FILE = "uo-slides-ppt.wasm";
    FONT_SETTLE_MS = 1e3;
    now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
    measureCtx = null;
    RustSlides = class {
      doc = null;
      hostApi;
      disposed = false;
      paintHost;
      /** o contexto da pintura em curso: mede-se nele quando não há contexto de medir (`scratchContext` null) */
      paintCtx = null;
      constructor(host) {
        this.hostApi = host;
        const self = this;
        this.paintHost = {
          fontStack: (f, b, i) => host.fontStack(f, b, i),
          image: (part) => host.image(part),
          get measureCtx() {
            const m = scratchContext() ?? self.paintCtx;
            if (!m) throw new Error("uo-slides: no 2d context to measure text");
            return m;
          },
          prepared: () => host.prepared?.(),
          // the engine saw a font of the layout measure differently on the painted context (Safari applied a face late): a fresh
          // measuring context, as `fontsChanged` below
          fontsChanged: () => {
            measureCtx = null;
          }
        };
      }
      source() {
        return withDefaults(this.hostApi.source());
      }
      /**
       * Abre um `.pptx` agora, com o módulo já instanciado: o documento, ou null quando o módulo ainda não carregou ou o arquivo é um
       * `.ppt` (o conversor é assíncrono). Lança `SlidesError` para um arquivo inválido; o deck anterior fica.
       */
      openSync(bytes) {
        const mod = currentSlidesModule(this.source());
        if (!mod || bytes.length > 3 && bytes[0] === 208 && bytes[1] === 207 && bytes[2] === 17 && bytes[3] === 224) return null;
        const doc = mod.openSync(bytes);
        this.doc?.free();
        this.doc = doc;
        this.prepareSpecials();
        return doc;
      }
      /** Abre o deck (`.pptx`; um `.ppt` passa antes pelo conversor, módulo à parte). Lança `SlidesError`; o deck anterior fica. */
      async open(bytes) {
        const mod = await loadSlidesModule(this.source());
        const doc = await mod.open(bytes);
        if (this.disposed) {
          doc.free();
          throw new Error("uo-slides: the viewer was disconnected");
        }
        this.doc?.free();
        this.doc = doc;
        this.prepareSpecials();
        return doc;
      }
      /** Toma um documento já aberto (o editor abre o deck no módulo e o compartilha); o anterior é liberado. */
      adopt(doc) {
        if (this.doc === doc) return;
        this.doc?.free();
        this.doc = doc;
        this.prepareSpecials();
      }
      /**
       * As the TS viewer's `warmImage` at open (`prepareSpecialImage` of every EMF+ picture with a compressed PNG/JPEG): their
       * decode starts now, for every slide, so a paint finds them ready instead of waiting (`PENDING`) for them.
       */
      prepareSpecials() {
        const doc = this.doc;
        if (!doc || doc.freed) return;
        const seen = /* @__PURE__ */ new Set();
        try {
          for (let i = 0; i < doc.count; i++) {
            for (const im of doc.assets(i).images) if (im.special && !seen.has(im.part)) {
              seen.add(im.part);
              doc.prepareSpecial(im.part, this.paintHost);
            }
          }
        } catch {
        }
      }
      get document() {
        return this.doc;
      }
      get count() {
        return this.doc?.count ?? 0;
      }
      /** Uma fonte carregou (ou a pilha de uma família mudou): as medidas são pedidas de novo. */
      fontsChanged() {
        measureCtx = null;
        this.doc?.fontsChanged();
        this.fontSettleUntil = now() + FONT_SETTLE_MS;
      }
      /**
       * Até quando as medidas são pedidas de novo a CADA pintura (como o TS, que mede ao pintar). Uma face posta no `document.fonts`
       * pode chegar ao texto do canvas só depois (o Safari a aplica numa atualização de renderização posterior, sem evento): medidas
       * guardadas nesse intervalo seriam as da substituta, e o texto sairia disposto com as larguras dela e desenhado com a certa.
       */
      fontSettleUntil = 0;
      settleFonts() {
        if (this.fontSettleUntil && now() < this.fontSettleUntil) this.doc?.fontsChanged();
      }
      /** A imagem de `part` terminou de decodificar: o layout que a viu 0 x 0 aprende o tamanho. */
      imageReady(part, img) {
        this.doc?.imageReady(part, img);
      }
      notes(i) {
        return this.doc?.notes(i) ?? "";
      }
      /**
       * Pinta o slide `i` (índice do viewer); `status` 0 = pintou, 11 = o módulo parou (um trap), 13 = uma imagem ainda decodifica.
       * `linkAreas`: recebe as áreas clicáveis do que foi pintado (links de texto e as caixas que os cobrem).
       */
      paint(ctx, i, scale, ox, oy, suppress, linkAreas) {
        if (!this.doc || this.doc.freed) return { status: 11, charts: 0, rounds: 0 };
        this.settleFonts();
        this.paintCtx = ctx;
        try {
          return this.doc.paint(ctx, i, scale, ox, oy, this.paintHost, {
            ...suppress !== void 0 ? { suppressText: suppress } : {},
            ...linkAreas ? { linkAreas } : {}
          });
        } finally {
          this.paintCtx = null;
        }
      }
      /** A apresentação do motor (a máquina de estados do F5); null sem deck aberto. */
      newShow(o) {
        if (!this.doc || this.doc.freed) return null;
        const b = (v) => v ? 1 : 0;
        return this.doc.newShow({ from: o.from, now: o.now, useTimings: b(o.useTimings), loop: b(o.loop), animations: b(o.animations), range: o.range });
      }
      /** A linha do tempo da reprodução (`play()`); null sem deck aberto. */
      newTimeline(o) {
        if (!this.doc || this.doc.freed) return null;
        return this.doc.newTimeline({
          useTimings: o.useTimings === void 0 ? -1 : o.useTimings ? 1 : 0,
          defaultSlideMs: o.defaultSlideMs ?? NaN,
          tickMs: o.tickMs ?? NaN,
          transitionFps: o.transitionFps ?? NaN
        });
      }
      /** Pinta um quadro do palco (`which` 0 = slide em cena, 1 = origem da transição); `status` 0 = pintou, 11 = o módulo parou. */
      paintStage(ctx, src, at2, which, scale, ox, oy, o) {
        if (!this.doc || this.doc.freed) return { status: 11, charts: 0, rounds: 0 };
        if (which === 0) this.settleFonts();
        this.paintCtx = ctx;
        try {
          return this.doc.paintStage(ctx, src, at2, which, scale, ox, oy, this.paintHost, o);
        } finally {
          this.paintCtx = null;
        }
      }
      /** Handles vivos do módulo (testes de memória: 0 depois de fechar tudo). */
      static handles() {
        return slidesHandles();
      }
      dispose() {
        this.disposed = true;
        this.doc?.free();
        this.doc = null;
      }
    };
  }
});

// ../../../shared/fonts/src/catalog.ts
var DEFAULT_FAMILY = "Liberation Sans";
var BUNDLED = {
  "liberation sans": { family: "Liberation Sans", file: "liberationsans" },
  "liberation serif": { family: "Liberation Serif", file: "liberationserif" },
  "liberation mono": { family: "Liberation Mono", file: "liberationmono" },
  carlito: { family: "Carlito", file: "carlito" },
  caladea: { family: "Caladea", file: "caladea" }
};
function bundledFileName(file, v) {
  return `${file}-${v.toLowerCase()}.ttf`;
}
var METRIC_SUBSTITUTES = {
  calibri: "Carlito",
  cambria: "Caladea",
  arial: "Liberation Sans",
  "arial mt": "Liberation Sans",
  // ausente, o PowerPoint a desenha com as métricas da Arial (oráculo syn-b-e29:
  // "Arial Unicode MS" mede 354,01 pt = Arial; família desconhecida = Calibri)
  "arial unicode ms": "Liberation Sans",
  helvetica: "Liberation Sans",
  arimo: "Liberation Sans",
  "times new roman": "Liberation Serif",
  times: "Liberation Serif",
  tinos: "Liberation Serif",
  "courier new": "Liberation Mono",
  courier: "Liberation Mono",
  cousine: "Liberation Mono"
};
var PROBE_FAMILIES = [
  // Windows
  "Arial",
  "Arial Black",
  "Bahnschrift",
  "Calibri",
  "Calibri Light",
  "Cambria",
  "Cambria Math",
  "Candara",
  "Comic Sans MS",
  "Consolas",
  "Constantia",
  "Corbel",
  "Courier New",
  "Ebrima",
  "Franklin Gothic Medium",
  "Gabriola",
  "Gadugi",
  "Georgia",
  "Impact",
  "Ink Free",
  "Javanese Text",
  "Leelawadee UI",
  "Lucida Console",
  "Lucida Sans Unicode",
  "Malgun Gothic",
  "Microsoft Himalaya",
  "Microsoft JhengHei",
  "Microsoft New Tai Lue",
  "Microsoft PhagsPa",
  "Microsoft Sans Serif",
  "Microsoft Tai Le",
  "Microsoft YaHei",
  "Microsoft Yi Baiti",
  "MingLiU-ExtB",
  "Mongolian Baiti",
  "MS Gothic",
  "MV Boli",
  "Myanmar Text",
  "Nirmala UI",
  "Palatino Linotype",
  "Segoe Print",
  "Segoe Script",
  "Segoe UI",
  "Segoe UI Black",
  "Segoe UI Emoji",
  "Segoe UI Historic",
  "Segoe UI Light",
  "Segoe UI Semibold",
  "Segoe UI Semilight",
  "Segoe UI Symbol",
  "SimSun",
  "Sitka Text",
  "Sylfaen",
  "Symbol",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
  "Webdings",
  "Wingdings",
  "Yu Gothic",
  // instaladas pelo Office (pasta de fontes do Windows)
  "Agency FB",
  "Algerian",
  "Arial Narrow",
  "Arial Rounded MT Bold",
  "Baskerville Old Face",
  "Bauhaus 93",
  "Bell MT",
  "Berlin Sans FB",
  "Bernard MT Condensed",
  "Book Antiqua",
  "Bookman Old Style",
  "Bradley Hand ITC",
  "Britannic Bold",
  "Broadway",
  "Brush Script MT",
  "Californian FB",
  "Calisto MT",
  "Castellar",
  "Centaur",
  "Century",
  "Century Gothic",
  "Century Schoolbook",
  "Chiller",
  "Colonna MT",
  "Cooper Black",
  "Copperplate Gothic Bold",
  "Curlz MT",
  "Edwardian Script ITC",
  "Elephant",
  "Engravers MT",
  "Eras Medium ITC",
  "Felix Titling",
  "Footlight MT Light",
  "Forte",
  "Franklin Gothic Book",
  "Freestyle Script",
  "French Script MT",
  "Garamond",
  "Gigi",
  "Gill Sans MT",
  "Gloucester MT Extra Condensed",
  "Goudy Old Style",
  "Haettenschweiler",
  "Harlow Solid Italic",
  "Harrington",
  "High Tower Text",
  "Imprint MT Shadow",
  "Informal Roman",
  "Jokerman",
  "Juice ITC",
  "Kristen ITC",
  "Kunstler Script",
  "Lucida Bright",
  "Lucida Calligraphy",
  "Lucida Fax",
  "Lucida Handwriting",
  "Lucida Sans",
  "Lucida Sans Typewriter",
  "Magneto",
  "Maiandra GD",
  "Matura MT Script Capitals",
  "Mistral",
  "Modern No. 20",
  "Monotype Corsiva",
  "Niagara Engraved",
  "Old English Text MT",
  "Onyx",
  "Palace Script MT",
  "Papyrus",
  "Parchment",
  "Perpetua",
  "Playbill",
  "Poor Richard",
  "Pristina",
  "Rage Italic",
  "Ravie",
  "Rockwell",
  "Script MT Bold",
  "Showcard Gothic",
  "Snap ITC",
  "Stencil",
  "Tempus Sans ITC",
  "Tw Cen MT",
  "Viner Hand ITC",
  "Vivaldi",
  "Vladimir Script",
  "Wide Latin",
  // macOS
  "American Typewriter",
  "Andale Mono",
  "Apple Chancery",
  "Avenir",
  "Avenir Next",
  "Baskerville",
  "Big Caslon",
  "Chalkboard",
  "Charter",
  "Cochin",
  "Copperplate",
  "Didot",
  "Futura",
  "Geneva",
  "Gill Sans",
  "Helvetica",
  "Helvetica Neue",
  "Hoefler Text",
  "Lucida Grande",
  "Marker Felt",
  "Menlo",
  "Monaco",
  "Optima",
  "Palatino",
  "Rockwell",
  "SF Pro",
  "Skia",
  "Snell Roundhand",
  "Times",
  "Trattatello",
  "Zapfino",
  // Linux / abertas comuns
  "Cantarell",
  "DejaVu Sans",
  "DejaVu Sans Mono",
  "DejaVu Serif",
  "Droid Sans",
  "Fira Sans",
  "Fira Mono",
  "Inter",
  "Lato",
  "Montserrat",
  "Noto Sans",
  "Noto Serif",
  "Noto Sans Mono",
  "Open Sans",
  "Oswald",
  "Poppins",
  "PT Sans",
  "PT Serif",
  "Raleway",
  "Roboto",
  "Roboto Mono",
  "Source Sans Pro",
  "Source Serif Pro",
  "Ubuntu",
  "Ubuntu Mono"
];

// ../../../shared/fonts/src/types.ts
var VARIANTS = ["regular", "bold", "italic", "boldItalic"];
function variantOf(bold, italic) {
  return bold && italic ? "boldItalic" : bold ? "bold" : italic ? "italic" : "regular";
}
function isBoldVariant(v) {
  return v === "bold" || v === "boldItalic";
}
function isItalicVariant(v) {
  return v === "italic" || v === "boldItalic";
}
function faceDescriptors(v) {
  return { weight: isBoldVariant(v) ? "700" : "400", style: isItalicVariant(v) ? "italic" : "normal" };
}
function variantOfStyle(style) {
  const s = (style ?? "Regular").toLowerCase().replace(/\s+/g, " ").trim();
  switch (s) {
    case "regular":
    case "normal":
    case "roman":
    case "":
      return "regular";
    case "bold":
      return "bold";
    case "italic":
    case "oblique":
      return "italic";
    case "bold italic":
    case "bold oblique":
      return "boldItalic";
    default:
      return null;
  }
}

// ../../../shared/fonts/src/environment.ts
var PROBE_TEXT = "mmmmmmmmmmlli1WQ@#\u03A9\u03B2";
var GENERICS = ["monospace", "serif", "sans-serif"];
var cssName = (family) => `"${family.replace(/["\\]/g, "\\$&")}"`;
var unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, "$2");
function browserEnvironment() {
  let ctx = null;
  const context = () => {
    if (ctx) return ctx;
    ctx = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(8, 8).getContext("2d") : document.createElement("canvas").getContext("2d");
    return ctx;
  };
  const width = (font) => {
    const c = context();
    if (!c) return 0;
    c.font = font;
    return c.measureText(PROBE_TEXT).width;
  };
  const baseWidths = /* @__PURE__ */ new Map();
  const generic = (g) => {
    let w = baseWidths.get(g);
    if (w === void 0) baseWidths.set(g, w = width(`72px ${g}`));
    return w;
  };
  const qlf = typeof window !== "undefined" ? window.queryLocalFonts : void 0;
  return {
    // Mede o texto com a família + uma genérica; se a largura mudar em
    // alguma das três genéricas, o navegador achou a família.
    isInstalled(family) {
      return GENERICS.some((g) => width(`72px ${cssName(family)}, ${g}`) !== generic(g));
    },
    async loadLocal(family, v) {
      const names = v === "regular" ? [family, `${family} Regular`] : v === "bold" ? [`${family} Bold`] : v === "italic" ? [`${family} Italic`] : [`${family} Bold Italic`];
      for (const n of names) {
        try {
          const face = new FontFace(family, `local(${cssName(n)})`, faceDescriptors(v));
          await face.load();
          document.fonts.add(face);
          return true;
        } catch {
        }
      }
      return false;
    },
    async addFace(family, v, bytes) {
      try {
        const face = new FontFace(family, bytes.slice().buffer, faceDescriptors(v));
        await face.load();
        document.fonts.add(face);
        return true;
      } catch {
        return false;
      }
    },
    pageFamilies(exclude) {
      const out = /* @__PURE__ */ new Map();
      if (typeof document === "undefined" || !document.fonts) return out;
      for (const f of document.fonts) {
        const name = unquote(f.family);
        const key = name.toLowerCase();
        if (!exclude.has(key)) out.set(key, name);
      }
      return out;
    },
    async loadPageFamily(family) {
      const n = cssName(family);
      await Promise.allSettled([
        document.fonts.load(`16px ${n}`),
        document.fonts.load(`bold 16px ${n}`),
        document.fonts.load(`italic 16px ${n}`),
        document.fonts.load(`italic bold 16px ${n}`)
      ]);
    },
    async fetchBytes(url) {
      try {
        const res = await fetch(url);
        return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
      } catch {
        return null;
      }
    },
    localAccess: typeof qlf === "function" ? {
      async granted() {
        try {
          const st = await navigator.permissions.query({ name: "local-fonts" });
          return st.state === "granted";
        } catch {
          return false;
        }
      },
      query: () => qlf.call(window)
    } : null
  };
}

// ../../../shared/fonts/src/sfnt.ts
var tag = (v, p) => String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
function tableOf(v, base, want) {
  const num = v.getUint16(base + 4);
  for (let i = 0; i < num; i++) {
    const p = base + 12 + i * 16;
    if (tag(v, p) === want) return { off: v.getUint32(p + 8), len: v.getUint32(p + 12) };
  }
  return null;
}
function isEmbeddable(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const os2 = tableOf(v, 0, "OS/2");
    if (!os2 || os2.len < 10) return true;
    const fsType = v.getUint16(os2.off + 8);
    return !(fsType & 2 && !(fsType & 12)) && !(fsType & 512);
  } catch {
    return true;
  }
}
function postscriptName(v, base) {
  const name = tableOf(v, base, "name");
  if (!name) return null;
  const count = v.getUint16(name.off + 2);
  const strOff = name.off + v.getUint16(name.off + 4);
  for (let i = 0; i < count; i++) {
    const r = name.off + 6 + i * 12;
    if (v.getUint16(r + 6) !== 6) continue;
    const platform = v.getUint16(r), len = v.getUint16(r + 8), o = strOff + v.getUint16(r + 10);
    let s = "";
    if (platform === 3 || platform === 0) for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(v.getUint16(o + k));
    else for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint8(o + k));
    if (s) return s;
  }
  return null;
}
function standaloneFace(bytes, wantPostscript) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tag(v, 0) !== "ttcf") return bytes;
  const numFonts = v.getUint32(8);
  let base = v.getUint32(12);
  if (wantPostscript) {
    for (let i = 0; i < numFonts; i++) {
      const b = v.getUint32(12 + i * 4);
      if (postscriptName(v, b) === wantPostscript) {
        base = b;
        break;
      }
    }
  }
  const num = v.getUint16(base + 4);
  const recs = [];
  for (let i = 0; i < num; i++) {
    const o = base + 12 + i * 16;
    const off = v.getUint32(o + 8), len = v.getUint32(o + 12);
    if (off + len > bytes.length) throw new RangeError("table outside the file");
    recs.push({ o, off, len });
  }
  const headerLen = 12 + num * 16;
  const out = new Uint8Array(recs.reduce((n, r) => n + (r.len + 3 & ~3), headerLen));
  const ov = new DataView(out.buffer);
  out.set(bytes.subarray(base, base + 12), 0);
  let pos = headerLen;
  recs.forEach((r, i) => {
    const d = 12 + i * 16;
    out.set(bytes.subarray(r.o, r.o + 8), d);
    ov.setUint32(d + 8, pos);
    ov.setUint32(d + 12, r.len);
    out.set(bytes.subarray(r.off, r.off + r.len), pos);
    pos += r.len + 3 & ~3;
  });
  return out;
}

// ../../../shared/fonts/src/resolver.ts
var needsFile = (r) => r.source === "installed" || r.source === "page";
var css = (family) => `"${family.replace(/["\\]/g, "\\$&")}"`;
var FontResolver = class _FontResolver {
  constructor(env) {
    this.env = env;
  }
  env;
  static sharedInstance = null;
  /** O resolvedor da página (as fontes de `document.fonts` são globais). */
  static shared() {
    return _FontResolver.sharedInstance ??= new _FontResolver(browserEnvironment());
  }
  baseUrl = null;
  host = null;
  resolved = /* @__PURE__ */ new Map();
  pending = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  /** Famílias (minúsculas) cujos FontFaces fomos NÓS que registramos. */
  own = /* @__PURE__ */ new Set();
  bundledLoads = /* @__PURE__ */ new Map();
  /** Variante de embarcada sendo baixada (arquivo|variante). */
  faceLoads = /* @__PURE__ */ new Map();
  localFonts = null;
  /** Substituta/padrão COM arquivo das famílias só-pelo-nome (getWithFile). */
  fileFallbacks = /* @__PURE__ */ new Map();
  pendingFile = /* @__PURE__ */ new Map();
  hostList = null;
  /** Configura base das embarcadas e/ou host. Trocar o host refaz as resoluções. */
  configure(opts) {
    if (opts.baseUrl !== void 0) this.baseUrl = opts.baseUrl ? opts.baseUrl.replace(/\/$/, "") : null;
    if (opts.host !== void 0 && opts.host !== this.host) {
      this.host = opts.host;
      this.hostList = null;
      this.invalidate(() => true);
    }
  }
  /** Base sugerida por um componente (atributo `fonts`): só vale se ninguém configurou. */
  suggestBaseUrl(url) {
    if (url && this.baseUrl === null) this.baseUrl = url.replace(/\/$/, "");
  }
  get hasHost() {
    return !!this.host;
  }
  /** Resolução já pronta (síncrono); undefined se ainda não resolvida. */
  get(family) {
    return this.resolved.get(family.toLowerCase());
  }
  /** Avisa quando famílias (re)resolvem — repintar/medir de novo. */
  onChange(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  /**
   * Pilha CSS para desenhar a família (síncrono). Ainda não resolvida: dispara
   * a resolução em segundo plano e devolve o nome pedido + os substitutos + o
   * padrão (o navegador já usa a instalada, se houver); ao resolver,
   * `onChange` avisa.
   *
   * `fallbacks`: o SUBSTITUTO DO APP para família que não existe em lugar
   * nenhum (resolvida como `default`) — cada app imita o seu programa de
   * referência (o PowerPoint desenha família ausente com métricas da Calibri;
   * o Excel cai na Aptos Narrow). O primeiro que resolver para uma fonte de
   * verdade vence; nenhum: o padrão (Liberation Sans).
   */
  cssStack(family, fallbacks = [], variant = "regular") {
    const tail = `${css(DEFAULT_FAMILY)}, sans-serif`;
    if (!family) return tail;
    const r = this.get(family);
    if (!r) {
      void this.resolve([family, ...fallbacks]);
      return [family, ...fallbacks].map(css).join(", ") + `, ${tail}`;
    }
    const use = (x) => {
      this.wantVariant(x, variant);
      return x.cssFamily === DEFAULT_FAMILY ? tail : `${css(x.cssFamily)}, ${tail}`;
    };
    if (r.source !== "default") return use(r);
    for (const fb of fallbacks) {
      const f = this.get(fb);
      if (!f) {
        void this.resolve([fb]);
        return `${css(fb)}, ${tail}`;
      }
      if (f.source !== "default") return use(f);
    }
    return use(r);
  }
  /** Quem desenha usa uma variante que a embarcada ainda não baixou (só a
   *  regular vem de início): baixa essa face, uma vez — o onChange repinta. */
  wantVariant(r, v) {
    if (v === "regular" || r.faces[v]) return;
    if (r.source !== "bundled" && r.source !== "substitute" && r.source !== "default") return;
    void this.loadFace(r, v);
  }
  /** Resolve as famílias (idempotente; pedidos em andamento são reaproveitados). */
  async resolve(families) {
    const wanted = /* @__PURE__ */ new Map();
    for (const f of families) if (f && !wanted.has(f.toLowerCase())) wanted.set(f.toLowerCase(), f);
    const missing = [...wanted].filter(([k]) => !this.resolved.has(k) && !this.pending.has(k)).map(([, f]) => f);
    if (missing.length) {
      const batch = this.resolveBatch(missing).then((rs) => {
        for (const r of rs) this.resolved.set(r.family.toLowerCase(), r);
        return rs;
      });
      missing.forEach((f, i) => {
        const key = f.toLowerCase();
        const p = batch.then((rs) => rs[i]);
        this.pending.set(key, p);
        void p.finally(() => this.pending.delete(key)).catch(() => {
        });
      });
      void batch.then((rs) => this.emit(rs.map((r) => r.family)), () => {
      });
    }
    return Promise.all([...wanted].map(([k]) => this.resolved.get(k) ?? this.pending.get(k)));
  }
  /** Bytes de uma família ABERTA embarcada (ex.: o padrão) — das variantes pedidas. */
  async bundledFaces(family = DEFAULT_FAMILY, variants = ["regular"]) {
    const faces = await this.loadBundled(family);
    const b = BUNDLED[family.toLowerCase()];
    if (b) await Promise.all(variants.map((v) => this.loadBundledFace(b, faces, v)));
    return faces;
  }
  /**
   * Bytes de UMA variante da família resolvida, baixando se preciso — as
   * embarcadas (bundled/substituta/padrão) chegam só com a regular; as outras
   * vêm quando alguém mede/embute aquela variante. undefined: não há o arquivo.
   */
  async loadFace(r, v) {
    if (r.faces[v]) return r.faces[v];
    if (r.source !== "bundled" && r.source !== "substitute" && r.source !== "default") return void 0;
    const b = BUNDLED[r.cssFamily.toLowerCase()];
    if (!b) return void 0;
    return this.loadBundledFace(b, await this.loadBundled(b.family), v);
  }
  /**
   * Resolução que EXIGE o arquivo da fonte (síncrono) — para quem mede e embute
   * o texto com as métricas do arquivo (o Write). Família que o navegador só
   * expõe PELO NOME (`installed`/`page`, sem bytes) vira a substituta
   * métrico-compatível ou o padrão — como um editor que não acha a fonte, e
   * igual na tela e no PDF. undefined: ainda não resolvida (ver resolveWithFile).
   */
  getWithFile(family) {
    const r = this.get(family);
    if (!r || !needsFile(r)) return r;
    return this.fileFallbacks.get(family.toLowerCase());
  }
  /** resolve() exigindo o arquivo (ver getWithFile); avisa por onChange. */
  async resolveWithFile(families) {
    const rs = await this.resolve(families);
    return Promise.all(rs.map((r) => needsFile(r) ? this.fileFallback(r) : r));
  }
  /**
   * Famílias para um seletor de fonte. Com host: as dele. Senão, as que a
   * Local Font Access já entregou (se permitida) ou as SONDADAS pelo nome
   * (lista PROBE_FAMILIES) + as embarcadas e as que têm substituta.
   * `withFile`: só as que dá para usar COM o arquivo (sem as sondadas pelo
   * nome nem as `@font-face` da página) — o seletor do Write.
   */
  async listFamilies(opts = {}) {
    const names = /* @__PURE__ */ new Map();
    const add = (n) => {
      if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
    };
    for (const b of Object.values(BUNDLED)) add(b.family);
    for (const k of Object.keys(METRIC_SUBSTITUTES)) {
      const r = PROBE_FAMILIES.find((p) => p.toLowerCase() === k);
      if (r) add(r);
    }
    for (const r of this.resolved.values()) if (r.source !== "default" && !(opts.withFile && needsFile(r))) add(r.family);
    if (!opts.withFile) for (const n of this.env.pageFamilies(this.own).values()) add(n);
    if (this.host) {
      try {
        for (const n of await (this.hostList ??= this.host.list())) add(n);
      } catch {
      }
    } else if (await this.localAccessFonts()) {
      for (const f of this.localFonts) add(f.family);
    } else if (!opts.withFile) {
      for (const p of PROBE_FAMILIES) if (this.env.isInstalled(p)) add(p);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }
  /**
   * Pede a Local Font Access (Chromium): CHAMAR NUM GESTO DO USUÁRIO (abrir o
   * seletor de fonte, exportar). Concedida, refaz as famílias que ficaram sem
   * bytes (instaladas/substitutas/padrão) para usar a fonte real.
   */
  async requestLocalAccess() {
    if (this.host || !this.env.localAccess) return false;
    if (this.localFonts) return true;
    try {
      this.localFonts = await this.env.localAccess.query();
    } catch {
      return false;
    }
    this.invalidate((r) => r.source === "installed" || r.source === "substitute" || r.source === "default");
    return true;
  }
  // ───────────────────────── internos ─────────────────────────
  emit(families) {
    if (!families.length) return;
    for (const cb of this.listeners) {
      try {
        cb(families);
      } catch {
      }
    }
  }
  /** Substituta (ou padrão) COM arquivo para uma família só-pelo-nome; uma vez. */
  fileFallback(r) {
    const key = r.family.toLowerCase();
    const done = this.fileFallbacks.get(key);
    if (done) return Promise.resolve(done);
    let p = this.pendingFile.get(key);
    if (!p) {
      p = (async () => {
        const sub = METRIC_SUBSTITUTES[key];
        const subFaces = sub ? await this.loadBundled(sub) : {};
        const out = Object.keys(subFaces).length ? { family: r.family, cssFamily: sub, source: "substitute", faces: subFaces, embeddable: true } : { family: r.family, cssFamily: DEFAULT_FAMILY, source: "default", faces: await this.loadBundled(DEFAULT_FAMILY), embeddable: true };
        this.fileFallbacks.set(key, out);
        this.pendingFile.delete(key);
        this.emit([r.family]);
        return out;
      })();
      this.pendingFile.set(key, p);
    }
    return p;
  }
  /** Esquece resoluções (para refazer com uma fonte melhor) e avisa. */
  invalidate(which) {
    this.fileFallbacks.clear();
    const again = [];
    for (const [k, r] of this.resolved) if (which(r)) {
      this.resolved.delete(k);
      again.push(r.family);
    }
    if (again.length) void this.resolve(again);
  }
  async localAccessFonts() {
    if (this.localFonts) return true;
    const la = this.env.localAccess;
    if (!la || !await la.granted()) return false;
    try {
      this.localFonts = await la.query();
      return true;
    } catch {
      return false;
    }
  }
  async resolveBatch(families) {
    let hostFaces = [];
    if (this.host) {
      try {
        hostFaces = await this.host.resolve(families);
      } catch {
        hostFaces = [];
      }
    }
    const byFamily = /* @__PURE__ */ new Map();
    for (const f of hostFaces) {
      const k = f.family.toLowerCase();
      byFamily.set(k, [...byFamily.get(k) ?? [], f]);
    }
    const hasLocal = !this.host && await this.localAccessFonts();
    const out = [];
    for (const family of families) {
      out.push(await this.resolveOne(family, byFamily.get(family.toLowerCase()) ?? [], hasLocal));
    }
    return out;
  }
  async resolveOne(family, hostFaces, hasLocal) {
    const key = family.toLowerCase();
    const result = (source, cssFamily, faces = {}, embeddable = true) => ({ family, cssFamily, source, faces, embeddable });
    if (hostFaces.length) {
      const faces = {};
      let embeddable = true;
      for (const f of hostFaces) {
        const v = variantOf(f.bold ?? Number(f.weight) >= 600, f.style === "italic");
        if (faces[v]) continue;
        const bytes = new Uint8Array(f.bytes);
        if (await this.env.addFace(family, v, bytes)) {
          faces[v] = bytes;
          if (f.embeddable === false) embeddable = false;
        }
      }
      if (Object.keys(faces).length) {
        this.own.add(key);
        return result("host", family, faces, embeddable);
      }
    }
    if (hasLocal && this.localFonts) {
      const faces = {};
      let embeddable = true;
      const byFull = /* @__PURE__ */ new Map([
        [key, "regular"],
        [`${key} regular`, "regular"],
        [`${key} bold`, "bold"],
        [`${key} italic`, "italic"],
        [`${key} bold italic`, "boldItalic"]
      ]);
      for (const fd of this.localFonts) {
        const v = fd.family.toLowerCase() === key ? variantOfStyle(fd.style) : byFull.get((fd.fullName ?? "").toLowerCase());
        if (!v) continue;
        if (faces[v]) continue;
        try {
          const bytes = standaloneFace(new Uint8Array(await (await fd.blob()).arrayBuffer()), fd.postscriptName);
          if (await this.env.addFace(family, v, bytes)) {
            faces[v] = bytes;
            if (!isEmbeddable(bytes)) embeddable = false;
          }
        } catch {
        }
      }
      if (Object.keys(faces).length) {
        this.own.add(key);
        return result("local-access", family, faces, embeddable);
      }
    }
    if (BUNDLED[key]) {
      const faces = await this.loadBundled(family);
      if (Object.keys(faces).length) return result("bundled", BUNDLED[key].family, faces);
    }
    const page = this.env.pageFamilies(this.own).get(key);
    if (page) {
      await this.env.loadPageFamily(page);
      return result("page", page);
    }
    if (this.env.isInstalled(family)) return result("installed", family);
    if (await this.env.loadLocal(family, "regular")) {
      this.own.add(key);
      await Promise.all(VARIANTS.slice(1).map((v) => this.env.loadLocal(family, v)));
      return result("installed", family);
    }
    const sub = METRIC_SUBSTITUTES[key];
    if (sub) {
      const faces = await this.loadBundled(sub);
      if (Object.keys(faces).length) return result("substitute", sub, faces);
    }
    return result("default", DEFAULT_FAMILY, await this.loadBundled(DEFAULT_FAMILY));
  }
  /**
   * Família embarcada da `baseUrl`, uma vez: baixa SÓ a regular. As outras
   * variantes vêm quando alguém as usa — quem desenha avisa pelo cssStack
   * (variante), quem mede/embute pede loadFace — e chegam UMA vez, para todos.
   * O objeto `Faces` é compartilhado: variantes que chegarem depois aparecem
   * em toda resolução que usa o arquivo.
   */
  loadBundled(family) {
    const b = BUNDLED[family.toLowerCase()];
    if (!b || !this.baseUrl) return Promise.resolve({});
    let p = this.bundledLoads.get(b.file);
    if (!p) {
      const base = this.baseUrl;
      p = (async () => {
        const faces = {};
        const bytes = await this.env.fetchBytes(`${base}/${bundledFileName(b.file, "regular")}`);
        if (!bytes || !await this.env.addFace(b.family, "regular", bytes)) {
          this.bundledLoads.delete(b.file);
          return faces;
        }
        faces.regular = bytes;
        this.own.add(b.family.toLowerCase());
        return faces;
      })();
      this.bundledLoads.set(b.file, p);
    }
    return p;
  }
  /** Baixa (uma vez) os bytes de uma variante de família embarcada e avisa. */
  loadBundledFace(b, faces, v) {
    if (faces[v]) return Promise.resolve(faces[v]);
    if (!this.baseUrl || !faces.regular) return Promise.resolve(void 0);
    const key = `${b.file}|${v}`;
    let p = this.faceLoads.get(key);
    if (!p) {
      const url = `${this.baseUrl}/${bundledFileName(b.file, v)}`;
      p = (async () => {
        const bytes = await this.env.fetchBytes(url);
        if (!bytes) return void 0;
        faces[v] = bytes;
        await this.env.addFace(b.family, v, bytes);
        const fams = [...this.resolved.values(), ...this.fileFallbacks.values()].filter((r) => r.faces === faces).map((r) => r.family);
        this.emit([...new Set(fams)]);
        return bytes;
      })();
      this.faceLoads.set(key, p);
    }
    return p;
  }
};

// src/media-math.ts
function mediaFadeAlpha(fade, playedMs, lenMs) {
  if (!fade) return 1;
  let a = 1;
  if (fade.inMs > 0) a = Math.min(a, Math.max(0, playedMs / fade.inMs));
  if (fade.outMs > 0 && lenMs !== void 0 && Number.isFinite(lenMs)) a = Math.min(a, Math.max(0, (lenMs - playedMs) / fade.outMs));
  return a;
}
function gifFrameAt(delaysMs, elapsedMs, repeat = Infinity) {
  const n = delaysMs.length;
  if (n <= 1 || !(elapsedMs > 0)) return 0;
  const d = delaysMs.map((x) => x > 10 ? x : 100);
  const total = d.reduce((a, b) => a + b, 0);
  const round = Math.floor(elapsedMs / total);
  if (round > repeat) return n - 1;
  let t = elapsedMs - round * total;
  for (let i = 0; i < n; i++) {
    if (t < d[i]) return i;
    t -= d[i];
  }
  return n - 1;
}

// src/media-player.ts
var MediaPlayer = class {
  constructor(repaint) {
    this.repaint = repaint;
  }
  repaint;
  mode = "realtime";
  els = /* @__PURE__ */ new Map();
  urls = [];
  gifs = /* @__PURE__ */ new Map();
  gifJobs = /* @__PURE__ */ new Map();
  /** Posições pedidas no último quadro pintado (elemento → estado). */
  wanted = /* @__PURE__ */ new Map();
  /** Quadros de GIF mostrados no último quadro (parte → índice). */
  gifShown = /* @__PURE__ */ new Map();
  /** Relógio da mídia (export emulado: 2 ticks de latência, 1/30 s por quadro). */
  clock = {};
  /** Vídeo em TELA CHEIA tocando no quadro em curso (a pintura cobre o slide com ele). */
  fullScreen = null;
  /** Mudo geral (botão de som dos controles): vale por cima do volume gravado no arquivo. */
  muted = false;
  /** Elemento (criado sob demanda) de uma mídia (a do modelo de leitura do motor). */
  elementOf(media, bytes) {
    const k = media.part ?? media.url;
    if (!k) return null;
    let el = this.els.get(k);
    if (el) return el;
    let src;
    if (media.part) {
      const b = bytes(media.part);
      if (!b) return null;
      src = URL.createObjectURL(new Blob([new Uint8Array(b)], { type: media.mime }));
      this.urls.push(src);
    } else src = media.url;
    if (!src) return null;
    el = document.createElement(media.kind === "audio" ? "audio" : "video");
    el.preload = "auto";
    el.muted = this.mode === "seek";
    el.playsInline = true;
    el.addEventListener("loadeddata", () => this.repaint());
    el.src = src;
    this.els.set(k, el);
    return el;
  }
  /** Geração do deck: decodificação que termina depois de `dispose()` é de outro deck. */
  gen = 0;
  /** Decodifica (uma vez) o GIF animado da parte `part` (os bytes do pacote no motor). */
  warmGif(part, bytes) {
    if (this.gifs.has(part) || this.gifJobs.has(part)) return;
    const b = bytes();
    if (!b) return;
    const gen = this.gen;
    this.gifJobs.set(part, this.decodeGif(part, b).then((g) => {
      if (gen !== this.gen) {
        g?.frames.forEach((f) => f.close());
        return;
      }
      this.gifs.set(part, g);
      this.gifJobs.delete(part);
      if (g) this.repaint();
    }));
  }
  async decodeGif(part, bytes) {
    const Ctor = globalThis.ImageDecoder;
    if (!Ctor) return null;
    try {
      const dec2 = new Ctor({ data: new Uint8Array(bytes), type: "image/gif" });
      await dec2.tracks.ready;
      const tr = dec2.tracks.selectedTrack;
      if (!tr || tr.frameCount <= 1) {
        dec2.close();
        return null;
      }
      const frames = [], delays = [];
      for (let i = 0; i < tr.frameCount; i++) {
        const { image } = await dec2.decode({ frameIndex: i });
        delays.push((image.duration ?? 0) / 1e3);
        frames.push(await createImageBitmap(image));
        image.close();
      }
      const repeat = Number.isFinite(tr.repetitionCount) ? tr.repetitionCount : Infinity;
      dec2.close();
      void part;
      return { frames, delays, repeat };
    } catch {
      return null;
    }
  }
  /**
   * O quadro de um vídeo/áudio no estado `st` (o do motor, `SlidesDocument.mediaStates`): pede a
   * posição ao elemento e devolve o vídeo (com o esmaecer) ou null (a capa).
   */
  mediaFrame(media, st, bytes, info) {
    {
      const el = this.elementOf(media, bytes);
      if (!el || el.error) return null;
      const trimSt = (media.trim?.startMs ?? 0) / 1e3;
      const trimEnd = (media.trim?.endMs ?? 0) / 1e3;
      const fileDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : void 0;
      const lenSec = fileDur !== void 0 ? Math.max(0, fileDur - trimSt - trimEnd) : (st.durMs ?? Infinity) / 1e3;
      let t = st.timeSec;
      if (info?.loop && this.mode === "realtime" && lenSec > 0 && Number.isFinite(lenSec)) t %= lenSec;
      const played = Math.max(0, Math.min(t, Math.max(0, lenSec - 1e-3)));
      if (st.started) {
        this.wanted.set(el, {
          time: trimSt + played,
          playing: st.playing && t < lenSec,
          volume: info?.vol ?? 1,
          muted: info?.mute ?? false
        });
      }
      if (media.kind !== "video" || !st.started) return null;
      if (st.ended && info?.rewind) return null;
      if (el.readyState < 2) return null;
      const video = el;
      if (info?.fullScreen && st.playing) this.fullScreen = video;
      const alpha = st.ended && media.fade?.outMs ? 0 : mediaFadeAlpha(media.fade, played * 1e3, lenSec * 1e3);
      if (alpha <= 0) return null;
      return alpha >= 1 ? video : { image: video, alpha };
    }
  }
  /** O quadro do GIF animado `part` em `t` ms desde o início das animações do slide (no estado final, a duração do slide). */
  gifFrame(part, t) {
    const g = this.gifs.get(part);
    if (!g) return null;
    const elapsed = Math.max(0, t) * (this.clock.scale ?? 1);
    const i = gifFrameAt(g.delays, elapsed, g.repeat);
    this.gifShown.set(part, i);
    return g.frames[i] ?? null;
  }
  /** `play()` em andamento (a promessa ainda não resolveu): não buscar de novo a cada quadro. */
  starting = /* @__PURE__ */ new WeakSet();
  /** Autoplay recusado (sem gesto do usuário): tentou mudo; se nem assim, fica parado. */
  forcedMute = /* @__PURE__ */ new WeakSet();
  blocked = /* @__PURE__ */ new WeakSet();
  start(el, time) {
    el.currentTime = time;
    this.starting.add(el);
    el.play().then(() => this.starting.delete(el), (err) => {
      this.starting.delete(el);
      if (err?.name === "NotAllowedError" && !this.forcedMute.has(el)) {
        this.forcedMute.add(el);
        el.muted = true;
        this.starting.add(el);
        el.play().then(() => this.starting.delete(el), () => {
          this.starting.delete(el);
          this.blocked.add(el);
        });
      } else this.blocked.add(el);
    });
  }
  /** Modo tempo real: toca/pausa/corrige os elementos conforme o último quadro. */
  syncRealtime() {
    for (const [, el] of this.els) {
      const w = this.wanted.get(el);
      if (!w) {
        if (!el.paused) el.pause();
        continue;
      }
      el.volume = Math.max(0, Math.min(1, w.volume));
      el.muted = this.muted || w.muted || this.forcedMute.has(el);
      if (w.playing) {
        if (this.starting.has(el)) continue;
        if (this.blocked.has(el)) {
          if (Math.abs(el.currentTime - w.time) > 0.3) el.currentTime = w.time;
          continue;
        }
        if (el.paused) this.start(el, w.time);
        else if (Math.abs(el.currentTime - w.time) > 0.3) el.currentTime = w.time;
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - w.time) > 0.05) el.currentTime = w.time;
      }
    }
    this.wanted.clear();
  }
  /** Liga/desliga o mudo geral já (o desmudo volta no próximo quadro, com o volume do arquivo). */
  setMuted(muted) {
    this.muted = muted;
    if (muted) for (const [, el] of this.els) el.muted = true;
  }
  /** Esquece as posições pedidas (antes de recalcular um quadro). */
  resetWanted() {
    this.wanted.clear();
    this.gifShown.clear();
  }
  /** Assinatura das posições do último quadro (vídeo em ms, quadro de GIF). */
  signature() {
    const parts = [];
    for (const [el, w] of this.wanted) parts.push(`${el.currentSrc.slice(-12)}@${Math.round(w.time * 1e3)}`);
    for (const [k, i] of this.gifShown) parts.push(`${k}#${i}`);
    return parts.join("|");
  }
  /**
   * Modo busca: posiciona cada vídeo pedido no instante exato e espera o
   * quadro decodificado (+ GIFs pendentes). Chamar após um quadro "seco"
   * (que registra as posições) e antes do quadro definitivo.
   */
  async seekAll(timeoutMs = 3e3) {
    const jobs = [...this.gifJobs.values()];
    for (const [el, w] of this.wanted) {
      if (!(el instanceof HTMLVideoElement)) continue;
      jobs.push(seekTo(el, w.time + 1 / 60, timeoutMs));
    }
    await Promise.all(jobs);
  }
  /** Para tudo (fim da reprodução). */
  stop() {
    for (const [, el] of this.els) if (!el.paused) el.pause();
    this.wanted.clear();
  }
  /** Libera elementos/URLs/quadros (troca de deck). */
  dispose() {
    this.gen++;
    this.stop();
    for (const [, el] of this.els) {
      el.removeAttribute("src");
      el.load();
    }
    this.els.clear();
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
    for (const [, g] of this.gifs) g?.frames.forEach((f) => f.close());
    this.gifs.clear();
    this.gifJobs.clear();
  }
};
async function seekTo(el, time, timeoutMs) {
  if (el.error || el.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) return;
  const wait = (ev) => new Promise((res) => {
    const t = setTimeout(res, timeoutMs);
    const done = () => {
      clearTimeout(t);
      el.removeEventListener(ev, done);
      el.removeEventListener("error", done);
      res();
    };
    el.addEventListener(ev, done, { once: true });
    el.addEventListener("error", done, { once: true });
  });
  if (el.readyState < 1) await wait("loadedmetadata");
  if (el.error) return;
  const target = Math.max(0, Math.min(time, Number.isFinite(el.duration) ? Math.max(0, el.duration - 1e-3) : time));
  if (Math.abs(el.currentTime - target) > 5e-4 || el.readyState < 2) {
    const done = wait("seeked");
    el.currentTime = target;
    await done;
  }
  if (el.readyState < 2) await wait("loadeddata");
}

// ../../../shared/ui/src/i18n.ts
var DEFAULT_UI_LANG = "en";
function matchUiLang(tag2) {
  if (!tag2) return null;
  if (/^pt\b/i.test(tag2)) return "pt";
  if (/^es\b/i.test(tag2)) return "es";
  if (/^en\b/i.test(tag2)) return "en";
  return null;
}
function browserUiLang() {
  const nav = typeof navigator !== "undefined" ? navigator : void 0;
  const prefs = nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
  for (const tag2 of prefs) {
    const m = matchUiLang(tag2);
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

// ../../../shared/ui/src/viewer-controls.ts
var SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
var ICONS = {
  // navegação
  "skip-prev": '<path d="M5 5v14"/><path d="M19 5v14L8 12z" fill="currentColor"/>',
  "skip-next": '<path d="M19 5v14"/><path d="M5 5v14l11-7z" fill="currentColor"/>',
  "chevron-up": '<path d="M6 15l6-6 6 6"/>',
  "chevron-down": '<path d="M6 9l6 6 6-6"/>',
  // reprodução e som
  play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>',
  muted: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  // painéis
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  notes: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  outline: '<path d="M9 6h11M12 12h8M12 18h8"/><circle cx="5" cy="6" r="1.2" fill="currentColor"/><circle cx="8" cy="12" r="1.2" fill="currentColor"/><circle cx="8" cy="18" r="1.2" fill="currentColor"/>',
  comment: '<path d="M4 5h16v11H10l-4.5 3.5V16H4z"/><path d="M8 9h8M8 12.5h5"/>',
  // modos de exibição (documento)
  "view-read": '<path d="M3 5.5c3-1 6-1 9 1.2 3-2.2 6-2.2 9-1.2v13c-3-1-6-1-9 1.2-3-2.2-6-2.2-9-1.2z"/><path d="M12 6.7v13.2"/>',
  "view-print": '<path d="M6 3h8.5L19 7.5V21H6z"/><path d="M14 3v5h5M9 12h7M9 15.5h7"/>',
  "view-web": '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17"/>',
  // zoom
  "zoom-out": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M7.5 10.5h6M20 20l-4.8-4.8"/>',
  "zoom-in": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M7.5 10.5h6M10.5 7.5v6M20 20l-4.8-4.8"/>',
  // arquivo
  download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  print: '<path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
  // apresentação e tela cheia
  present: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M10.5 7.5v5l4-2.5z" fill="currentColor"/>',
  unpresent: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M10 8l4 4M14 8l-4 4"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  unfullscreen: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'
};
var icon = (name) => `<svg ${SVG_ATTRS}>${ICONS[name] ?? ""}</svg>`;
var cssVar = (prefix, name, def) => `var(--${prefix}-${name}, var(--uo-${name}, ${def}))`;
function controlsCss(prefix, defaults = {}) {
  const v = (name, def) => cssVar(prefix, name, def);
  return `
:host {
  --uoc-c: ${v("controls-color", defaults.color ?? "#fff")};
  --uoc-s: ${v("controls-size", "22px")};
  --uoc-hover: ${v("controls-hover-bg", defaults.hoverBg ?? "rgba(255,255,255,.16)")};
  --uoc-progress: ${v("progress-color", defaults.progressColor ?? "#fff")};
}
.uoc-ui [hidden] { display: none !important; }
.uoc-ui { position: absolute; left: 0; top: 0; right: 0; bottom: 0; pointer-events: none; overflow: hidden; }
.uoc-bar {
  position: absolute; left: 0; right: 0; bottom: 0; pointer-events: auto;
  display: flex; align-items: center; gap: 2px;
  padding: calc(var(--uoc-s) * 1.9) 10px 6px;
  background: ${v("controls-bg", defaults.bg ?? "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,.35) 40%, rgba(0,0,0,.8))")};
  color: var(--uoc-c); font: 400 calc(var(--uoc-s) * .6)/1 system-ui, "Segoe UI", sans-serif;
  /* aparecer: vis\xEDvel J\xC1 (o Tab precisa achar os bot\xF5es no mesmo instante); sumir: esmaece e s\xF3 ent\xE3o esconde */
  transition: opacity .25s, visibility 0s;
}
.uoc-hidden .uoc-bar { opacity: 0; visibility: hidden; transition: opacity .25s, visibility 0s .25s; }
.uoc-btn {
  all: unset; box-sizing: border-box; flex: none; cursor: pointer; color: inherit;
  width: calc(var(--uoc-s) * 1.8); height: calc(var(--uoc-s) * 1.8);
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: calc(var(--uoc-s) * .35); opacity: .9;
}
.uoc-btn:hover, .uoc-btn[aria-pressed="true"], .uoc-btn[aria-expanded="true"] { background: var(--uoc-hover); opacity: 1; }
.uoc-btn:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: -2px; }
.uoc-btn svg { width: var(--uoc-s); height: var(--uoc-s); display: block; }
.uoc-counter { padding: 0 8px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.uoc-spacer { flex: 1; }
.uoc-progress {
  position: absolute; left: 12px; right: 12px; top: calc(var(--uoc-s) * 1.9 - 10px);
  height: 14px; cursor: pointer; display: flex; align-items: center;
}
.uoc-track { position: relative; width: 100%; height: ${v("progress-height", "3px")}; background: ${v("progress-track", defaults.progressTrack ?? "rgba(255,255,255,.28)")}; transition: height .1s; }
.uoc-progress:hover .uoc-track { height: calc(${v("progress-height", "3px")} + 2px); }
.uoc-progress:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: 2px; border-radius: 2px; }
.uoc-value { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: var(--uoc-progress); }
`;
}
var SR_ONLY = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;";
var LiveRegion = class {
  el = document.createElement("div");
  timer = 0;
  constructor() {
    this.el.setAttribute("role", "status");
    this.el.setAttribute("aria-live", "polite");
    this.el.setAttribute("aria-atomic", "true");
    this.el.setAttribute("part", "live");
    this.el.style.cssText = SR_ONLY;
  }
  /** Anuncia `text` (o mesmo texto de novo também é anunciado). */
  announce(text) {
    clearTimeout(this.timer);
    this.el.textContent = "";
    this.timer = window.setTimeout(() => {
      this.el.textContent = text;
    }, 60);
  }
};
var IDLE_MS = 2500;
var ControlBar = class {
  constructor(o) {
    this.o = o;
    this.ui.className = "uoc-ui";
    this.bar.className = "uoc-bar";
    this.bar.setAttribute("part", "controls");
    this.bar.setAttribute("role", "toolbar");
    this.progress.className = "uoc-progress";
    this.progress.setAttribute("part", "progress");
    this.progress.setAttribute("role", "slider");
    this.progress.setAttribute("aria-orientation", "horizontal");
    this.progress.tabIndex = 0;
    this.progress.dataset["item"] = o.progressItem;
    this.progress.addEventListener("keydown", (e) => {
      const step = {
        ArrowRight: "next",
        ArrowUp: "next",
        ArrowLeft: "prev",
        ArrowDown: "prev",
        PageUp: "pagenext",
        PageDown: "pageprev",
        Home: "home",
        End: "end"
      }[e.key];
      if (!step || !o.onStep) return;
      e.preventDefault();
      e.stopPropagation();
      o.onStep(step);
      this.wake();
    });
    const track = document.createElement("div");
    track.className = "uoc-track";
    this.value.className = "uoc-value";
    this.value.setAttribute("part", "progress-value");
    track.appendChild(this.value);
    this.progress.appendChild(track);
    this.progress.addEventListener("click", (e) => {
      const r = this.progress.getBoundingClientRect();
      o.onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))));
      this.wake();
    });
    this.bar.appendChild(this.progress);
    this.counter.className = "uoc-counter";
    this.counter.setAttribute("part", "counter");
    this.counter.dataset["item"] = o.counterItem;
    for (const s of o.start) this.bar.appendChild(s === "counter" ? this.counter : this.button(s));
    const spacer = document.createElement("span");
    spacer.className = "uoc-spacer";
    this.bar.appendChild(spacer);
    for (const s of o.end) this.bar.appendChild(this.button(s));
    this.ui.appendChild(this.bar);
    this.bar.addEventListener("click", (e) => e.stopPropagation());
    this.bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.bar.addEventListener("pointerenter", () => {
      this.pointerInBar = true;
      this.wake();
    });
    this.bar.addEventListener("pointerleave", () => {
      this.pointerInBar = false;
      this.wake();
    });
    this.bar.addEventListener("focusin", () => this.wake());
    o.wrap.addEventListener("keydown", (e) => {
      if (e.key === "Tab" || e.key === "F6") this.wake();
    }, true);
    o.wrap.addEventListener("focusin", () => this.wake());
  }
  o;
  ui = document.createElement("div");
  bar = document.createElement("div");
  progress = document.createElement("div");
  value = document.createElement("div");
  counter = document.createElement("span");
  buttons = /* @__PURE__ */ new Map();
  removed = /* @__PURE__ */ new Set();
  enabledFlag = false;
  hideTimer = 0;
  pointerInBar = false;
  button(s) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = s.className ? `uoc-btn ${s.className}` : "uoc-btn";
    b.setAttribute("part", `button button-${s.name}`);
    b.dataset["item"] = s.item;
    if (s.icon) {
      b.innerHTML = icon(s.icon);
      b.dataset["icon"] = s.icon;
    }
    b.addEventListener("click", () => {
      s.run();
      this.wake();
    });
    this.buttons.set(s.name, b);
    return b;
  }
  get enabled() {
    return this.enabledFlag;
  }
  /** Liga/desliga a barra e guarda os itens tirados (`no<item>`). Devolve true se mudou de ligada↔desligada. */
  configure(enabled, removed) {
    this.removed = new Set(removed);
    if (enabled === this.enabledFlag && enabled === this.ui.isConnected) return false;
    this.enabledFlag = enabled;
    if (enabled) {
      this.o.wrap.appendChild(this.ui);
      this.wake();
    } else {
      clearTimeout(this.hideTimer);
      this.ui.remove();
    }
    return true;
  }
  isRemoved(item) {
    return this.removed.has(item);
  }
  /** Atividade do usuário: mostra a barra e reagenda o sumiço. */
  wake = () => {
    if (!this.enabledFlag) return;
    this.o.wrap.classList.remove("uoc-hidden");
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(this.idle, IDLE_MS);
  };
  /** O ponteiro saiu do viewer: some já (se nada prende a barra). */
  leave = () => {
    if (this.enabledFlag) this.idle();
  };
  idle = () => {
    clearTimeout(this.hideTimer);
    if (this.pointerInBar || this.o.keepVisible?.() || this.bar.contains(this.o.root.activeElement)) return;
    this.o.wrap.classList.add("uoc-hidden");
  };
  /**
   * Visibilidade dos itens: o atributo `no<item>` tira; `available(item)`
   * esconde o que não se aplica agora (sem mídia, sem anotações, deck vazio…).
   */
  applyVisibility(available) {
    for (const el of this.bar.querySelectorAll("[data-item]")) {
      const it = el.dataset["item"];
      el.hidden = this.removed.has(it) || !available(it);
    }
  }
  /** Nome da barra (role=toolbar) para o leitor de tela. */
  setLabel(label) {
    this.bar.setAttribute("aria-label", label);
  }
  setProgress(fraction, aria) {
    this.value.style.width = `${(Math.max(0, Math.min(1, fraction)) * 100).toFixed(2)}%`;
    this.progress.setAttribute("aria-label", aria.label);
    this.progress.setAttribute("aria-valuemin", String(aria.min));
    this.progress.setAttribute("aria-valuemax", String(aria.max));
    this.progress.setAttribute("aria-valuenow", String(aria.now));
    if (aria.text) this.progress.setAttribute("aria-valuetext", aria.text);
    else this.progress.removeAttribute("aria-valuetext");
  }
  setCounter(text) {
    this.counter.textContent = text;
  }
  setButton(name, st) {
    const b = this.buttons.get(name);
    if (!b) return;
    b.setAttribute("aria-label", st.label);
    b.title = st.label;
    if (st.icon && b.dataset["icon"] !== st.icon) {
      b.innerHTML = icon(st.icon);
      b.dataset["icon"] = st.icon;
    }
    if (st.text !== void 0) b.textContent = st.text;
    if (st.pressed !== void 0) b.setAttribute("aria-pressed", String(st.pressed));
    if (st.expanded !== void 0) b.setAttribute("aria-expanded", String(st.expanded));
  }
  buttonEl(name) {
    return this.buttons.get(name);
  }
  dispose() {
    clearTimeout(this.hideTimer);
  }
};

// ../../../shared/ui/src/toolbar/recovery-notice.ts
var LABELS = {
  en: {
    text: "This file had damaged text, which was recovered: characters that could not be read are shown as \uFFFD. Check the document before saving it.",
    close: "Dismiss"
  },
  pt: {
    text: "Este arquivo tinha texto danificado, que foi recuperado: os caracteres que n\xE3o puderam ser lidos aparecem como \uFFFD. Confira o documento antes de salv\xE1-lo.",
    close: "Fechar"
  },
  es: {
    text: "Este archivo ten\xEDa texto da\xF1ado, que se recuper\xF3: los caracteres que no se pudieron leer aparecen como \uFFFD. Revisa el documento antes de guardarlo.",
    close: "Cerrar"
  }
};
function createRecoveryNotice(lang, onDismiss) {
  const l = pickLabels(lang, LABELS);
  const el = document.createElement("div");
  el.className = "uo-notice-body";
  el.dataset["notice"] = "recovered";
  const text = document.createElement("span");
  text.className = "uo-notice-text";
  text.textContent = l.text;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "uo-notice-close";
  close.textContent = l.close;
  close.addEventListener("click", () => onDismiss());
  el.append(text, close);
  return el;
}
var shown = /* @__PURE__ */ new WeakMap();
function reportRecovery(host, parts, eventName) {
  const mine = shown.get(host);
  const ownsBand = !!mine && host.notice === mine;
  if (!parts.length) {
    if (ownsBand) host.setNotice?.(null);
    shown.delete(host);
    return;
  }
  if (host.setNotice && (!host.notice || ownsBand)) {
    const el = createRecoveryNotice(host, () => {
      if (host.notice === el) host.setNotice?.(null);
      shown.delete(host);
    });
    shown.set(host, el);
    host.setNotice(el, { tone: "warning" });
  }
  host.dispatchEvent(new CustomEvent(eventName, { detail: { parts: [...parts] } }));
}

// src/controls.ts
var CONTROL_ITEMS = ["nav", "counter", "play", "mute", "thumbnails", "notes", "download", "present", "fullscreen", "progress"];
var CSS = controlsCss("upv") + `
.upv-notes[hidden] { display: none !important; }
.upv-notes-open .uoc-ui { bottom: var(--upv-notes-height, 28%); }
.upv-notes-open > canvas { height: calc(100% - var(--upv-notes-height, 28%)) !important; }
.uoc-hidden .upv-thumbs { opacity: 0; visibility: hidden; transition: opacity .25s, visibility 0s .25s; }
.uoc-hidden.upv-presenting { cursor: none; }
.upv-thumbs {
  position: absolute; left: 0; right: 0; pointer-events: auto;
  bottom: calc(var(--uoc-s) * 3.9 + 6px);
  display: flex; gap: 8px; padding: 8px 12px; overflow-x: auto; scrollbar-width: thin;
  background: var(--upv-thumbnails-bg, rgba(0,0,0,.6));
  transition: opacity .25s, visibility 0s;
}
.upv-thumb {
  all: unset; flex: none; cursor: pointer; position: relative; border-radius: 3px;
  outline: 2px solid transparent; outline-offset: 1px; background: #444;
}
.upv-thumb canvas { display: block; width: 100%; height: 100%; border-radius: 3px; }
.upv-thumb[aria-current="true"] { outline-color: ${cssVar("upv", "progress-color", "#fff")}; }
.upv-thumb:focus-visible { outline-color: var(--uoc-c); }
.upv-thumb span {
  position: absolute; left: 4px; bottom: 3px; padding: 0 4px; border-radius: 3px;
  background: rgba(0,0,0,.6); color: #fff; font: 11px/1.4 system-ui, sans-serif;
}
.upv-notes {
  position: absolute; left: 0; right: 0; bottom: 0; height: var(--upv-notes-height, 28%);
  box-sizing: border-box; overflow: auto; padding: 10px 16px; white-space: pre-wrap;
  background: #1e1e1e; color: #e6e6e6; border-top: 1px solid #333;
  font: 14px/1.5 system-ui, "Segoe UI", sans-serif;
}
.upv-notes:empty::before { content: attr(data-empty); color: #9a9a9a; }
`;
var LABELS2 = {
  pt: {
    prev: "Slide anterior",
    next: "Pr\xF3ximo slide",
    play: "Reproduzir",
    pause: "Pausar",
    mute: "Desativar som",
    unmute: "Ativar som",
    thumbnails: "Miniaturas",
    notes: "Anota\xE7\xF5es",
    download: "Baixar",
    present: "Apresentar",
    unpresent: "Encerrar apresenta\xE7\xE3o",
    fullscreen: "Tela cheia",
    unfullscreen: "Sair da tela cheia",
    progress: "Progresso",
    slide: "Slide",
    noNotes: "Sem anota\xE7\xF5es neste slide.",
    toolbar: "Controles da apresenta\xE7\xE3o",
    slideOf: (n, m) => `Slide ${n} de ${m}`
  },
  es: {
    prev: "Diapositiva anterior",
    next: "Diapositiva siguiente",
    play: "Reproducir",
    pause: "Pausar",
    mute: "Silenciar",
    unmute: "Activar sonido",
    thumbnails: "Miniaturas",
    notes: "Notas",
    download: "Descargar",
    present: "Presentar",
    unpresent: "Finalizar presentaci\xF3n",
    fullscreen: "Pantalla completa",
    unfullscreen: "Salir de pantalla completa",
    progress: "Progreso",
    slide: "Diapositiva",
    noNotes: "No hay notas en esta diapositiva.",
    toolbar: "Controles de la presentaci\xF3n",
    slideOf: (n, m) => `Diapositiva ${n} de ${m}`
  },
  en: {
    prev: "Previous slide",
    next: "Next slide",
    play: "Play",
    pause: "Pause",
    mute: "Mute",
    unmute: "Unmute",
    thumbnails: "Thumbnails",
    notes: "Notes",
    download: "Download",
    present: "Present",
    unpresent: "End presentation",
    fullscreen: "Full screen",
    unfullscreen: "Exit full screen",
    progress: "Progress",
    slide: "Slide",
    noNotes: "No notes on this slide.",
    toolbar: "Presentation controls",
    slideOf: (n, m) => `Slide ${n} of ${m}`
  }
};
var ViewerControls = class {
  constructor(host, root, wrap) {
    this.host = host;
    this.root = root;
    this.wrap = wrap;
    this.style.textContent = CSS;
    const r = (f) => () => {
      f();
      this.sync();
    };
    this.bar = new ControlBar({
      root,
      wrap,
      counterItem: "counter",
      progressItem: "progress",
      start: [
        { name: "prev", item: "nav", icon: "skip-prev", run: r(() => host.prev()) },
        { name: "play", item: "play", icon: "play", run: r(() => host.togglePlay()) },
        { name: "next", item: "nav", icon: "skip-next", run: r(() => host.next()) },
        { name: "mute", item: "mute", icon: "volume", run: r(() => host.setMuted(!host.isMuted())) },
        "counter"
      ],
      end: [
        { name: "thumbnails", item: "thumbnails", icon: "grid", run: r(() => this.setThumbsOpen(!this.thumbsOpen)) },
        { name: "notes", item: "notes", icon: "notes", run: r(() => this.setNotesOpen(!this.notesOpen)) },
        { name: "download", item: "download", icon: "download", run: r(() => host.download()) },
        { name: "present", item: "present", icon: "present", run: r(() => host.togglePresent()) },
        { name: "fullscreen", item: "fullscreen", icon: "fullscreen", run: r(() => host.toggleFullscreen()) }
      ],
      onStep: (st) => {
        const n = host.count(), i = host.index();
        const to = st === "home" ? 0 : st === "end" ? n - 1 : st === "next" ? i + 1 : st === "prev" ? i - 1 : st === "pagenext" ? i + 5 : i - 5;
        if (n) host.goTo(Math.max(0, Math.min(n - 1, to)));
        this.sync();
      },
      onSeek: (f) => {
        if (host.isPlaying()) host.playFrom(f);
        else {
          const n = host.count();
          if (n) host.goTo(Math.min(n - 1, Math.floor(f * n)));
        }
      },
      keepVisible: () => this.thumbsOpen
    });
    this.thumbs.className = "upv-thumbs";
    this.thumbs.setAttribute("part", "thumbnails");
    this.thumbs.hidden = true;
    this.thumbs.addEventListener("click", (e) => {
      const b = e.target.closest(".upv-thumb");
      if (b) host.goTo(Number(b.dataset["i"]));
    });
    this.notesEl.className = "upv-notes";
    this.notesEl.setAttribute("part", "notes");
    this.notesEl.setAttribute("role", "note");
    this.notesEl.hidden = true;
    this.bar.ui.insertBefore(this.thumbs, this.bar.bar);
    for (const el of [this.thumbs, this.notesEl]) {
      el.addEventListener("click", (e) => e.stopPropagation());
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
    }
  }
  host;
  root;
  wrap;
  bar;
  thumbs = document.createElement("div");
  notesEl = document.createElement("div");
  style = document.createElement("style");
  thumbsOpen = false;
  notesOpen = false;
  labels = LABELS2.en;
  /** Último estado aplicado (evita mexer no DOM a cada quadro da reprodução). */
  last = "";
  thumbsKey = "";
  /** Monta (ou desmonta) a barra conforme `nocontrols` e os `no<item>`. */
  configure(enabled, removed, lang) {
    this.labels = pickLabels(lang, LABELS2);
    this.bar.setLabel(this.labels.toolbar);
    this.notesEl.dataset["empty"] = this.labels.noNotes;
    if (enabled && !this.style.isConnected) this.root.appendChild(this.style);
    if (!enabled) {
      this.setThumbsOpen(false);
      this.setNotesOpen(false);
    }
    if (this.bar.configure(enabled, removed)) {
      if (enabled) this.wrap.appendChild(this.notesEl);
      else this.notesEl.remove();
    }
    if (this.bar.isRemoved("thumbnails")) this.setThumbsOpen(false);
    if (this.bar.isRemoved("notes")) this.setNotesOpen(false);
    this.last = "";
    this.sync();
  }
  wake = () => this.bar.wake();
  leave = () => this.bar.leave();
  setThumbsOpen(open) {
    this.thumbsOpen = open;
    this.thumbs.hidden = !open;
    if (open) {
      this.thumbsKey = "";
      this.renderThumbs();
    }
    this.last = "";
  }
  setNotesOpen(open) {
    if (open === this.notesOpen) return;
    this.notesOpen = open;
    this.notesEl.hidden = !open;
    this.wrap.classList.toggle("upv-notes-open", open);
    this.last = "";
  }
  /** Miniaturas (re)pintadas: ao abrir, ao trocar de deck e quando imagens chegam. */
  renderThumbs() {
    if (!this.thumbsOpen) return;
    const n = this.host.count();
    const h = Math.max(48, Math.min(96, Math.round(this.wrap.clientHeight * 0.14)));
    const w = Math.round(h * this.host.slideAspect());
    const key = `${n}:${w}x${h}`;
    if (key !== this.thumbsKey) {
      this.thumbsKey = key;
      this.thumbs.textContent = "";
      for (let i = 0; i < n; i++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "upv-thumb";
        b.setAttribute("part", "thumbnail");
        b.dataset["i"] = String(i);
        b.style.width = `${w}px`;
        b.style.height = `${h}px`;
        b.setAttribute("aria-label", `${this.labels.slide} ${i + 1}`);
        const cv = document.createElement("canvas");
        const tag2 = document.createElement("span");
        tag2.textContent = String(i + 1);
        b.append(cv, tag2);
        this.thumbs.appendChild(b);
      }
    }
    for (const cv of this.thumbs.querySelectorAll("canvas")) {
      this.host.renderThumbnail(Number(cv.parentElement.dataset["i"]), cv);
    }
    this.last = "";
    this.sync();
  }
  /** Reflete o estado do viewer (chamado a cada pintura; só mexe no DOM quando muda). */
  sync() {
    if (!this.bar.enabled) return;
    const h = this.host, L = this.labels, b = this.bar;
    const n = h.count(), i = h.index();
    const playing2 = h.isPlaying(), presenting = h.isPresenting(), full = h.isFullscreen();
    const frac = h.playbackFraction();
    b.setProgress(n ? frac ?? (i + 1) / n : 0, { label: L.progress, min: 1, max: n, now: i + 1, text: n ? L.slideOf(i + 1, n) : "" });
    const muted = h.isMuted(), media = h.hasMedia(), notes = h.hasNotes();
    const state = [
      n,
      i,
      playing2,
      presenting,
      full,
      muted,
      media,
      notes,
      this.thumbsOpen,
      this.notesOpen,
      CONTROL_ITEMS.filter((it) => b.isRemoved(it)).join()
    ].join("|");
    if (state === this.last) return;
    this.last = state;
    b.applyVisibility((it) => n > 0 && (it === "mute" ? media : it === "notes" ? notes : true));
    b.setCounter(n ? `${i + 1} / ${n}` : "");
    b.setButton("prev", { label: L.prev });
    b.setButton("next", { label: L.next });
    b.setButton("play", { label: playing2 ? L.pause : L.play, icon: playing2 ? "pause" : "play" });
    b.setButton("mute", { label: muted ? L.unmute : L.mute, icon: muted ? "muted" : "volume" });
    b.setButton("thumbnails", { label: L.thumbnails, pressed: this.thumbsOpen });
    b.setButton("notes", { label: L.notes, pressed: this.notesOpen });
    b.setButton("download", { label: L.download });
    b.setButton("present", { label: presenting ? L.unpresent : L.present, icon: presenting ? "unpresent" : "present" });
    b.setButton("fullscreen", { label: full ? L.unfullscreen : L.fullscreen, icon: full ? "unfullscreen" : "fullscreen" });
    this.wrap.classList.toggle("upv-presenting", presenting);
    if (this.notesOpen) this.notesEl.textContent = h.notes(i);
    for (const t of this.thumbs.children) {
      const cur = Number(t.dataset["i"]) === i;
      t.setAttribute("aria-current", String(cur));
      if (cur && this.thumbsOpen) {
        const s = this.thumbs, l = t.offsetLeft, rr = l + t.offsetWidth;
        if (l < s.scrollLeft) s.scrollLeft = l - 12;
        else if (rr > s.scrollLeft + s.clientWidth) s.scrollLeft = rr - s.clientWidth + 12;
      }
    }
  }
  dispose() {
    this.bar.dispose();
  }
};

// src/a11y.ts
var LABELS3 = {
  pt: {
    slide: (n, m) => `Slide ${n} de ${m}`,
    untitled: "Sem t\xEDtulo",
    presentation: "Apresenta\xE7\xE3o",
    content: "Conte\xFAdo do slide",
    roledesc: "slide",
    image: "Imagem"
  },
  es: {
    slide: (n, m) => `Diapositiva ${n} de ${m}`,
    untitled: "Sin t\xEDtulo",
    presentation: "Presentaci\xF3n",
    content: "Contenido de la diapositiva",
    roledesc: "diapositiva",
    image: "Imagen"
  },
  en: {
    slide: (n, m) => `Slide ${n} of ${m}`,
    untitled: "Untitled",
    presentation: "Presentation",
    content: "Slide content",
    roledesc: "slide",
    image: "Image"
  }
};
var TITLE_PH = /* @__PURE__ */ new Set(["title", "ctrTitle"]);
var SKIP_PH = /* @__PURE__ */ new Set(["sldNum", "dt", "ftr", "hdr"]);
var usefulAlt = (d) => d && !/^[\w .()-]+\.(png|jpe?g|gif|svg|emf|wmf|bmp|tiff?|webp)$/i.test(d.trim()) ? d.trim() : void 0;
var norm = (t) => t.replace(/\s+/g, " ").trim();
function slideTitle(shapes) {
  if (!shapes) return "";
  const own = shapes.filter((s) => !s.inherited && !s.hidden);
  const t = own.find((s) => s.phType && TITLE_PH.has(s.phType) && s.hasText);
  const text = t?.paragraphs.map(norm).filter(Boolean).join(" ");
  if (text) return text;
  for (const s of own) for (const p of s.paragraphs) {
    const x = norm(p);
    if (x) return x;
  }
  return "";
}
var SlideA11y = class {
  constructor(canvas, wrap) {
    this.canvas = canvas;
    this.wrap = wrap;
    this.content.style.cssText = SR_ONLY;
    this.content.setAttribute("role", "group");
    this.content.setAttribute("part", "slide-text");
    canvas.setAttribute("role", "img");
    wrap.setAttribute("role", "region");
    wrap.append(this.content, this.live.el);
  }
  canvas;
  wrap;
  /** conteúdo do slide em cena (oculto, na árvore de acessibilidade) */
  content = document.createElement("div");
  live = new LiveRegion();
  labels = LABELS3.en;
  shown = -1;
  skipText = null;
  count = 0;
  setLang(lang) {
    this.labels = pickLabels(lang, LABELS3);
    this.canvas.setAttribute("aria-roledescription", this.labels.roledesc);
    this.shown = -1;
  }
  /** Nome da região do viewer (o arquivo, quando houver). */
  setName(fileName2) {
    this.wrap.setAttribute("aria-label", fileName2 ? `${this.labels.presentation}: ${fileName2}` : this.labels.presentation);
  }
  /**
   * Slide em cena mudou (ou o deck): refaz o texto e, se `announce`, anuncia. `shapesOf(i)` dá as formas do slide `i` (do modelo
   * de leitura do motor); só é chamado quando o slide ou a contagem mudou.
   */
  show(count, index, shapesOf, announce) {
    if (index === this.shown && count === this.count) return;
    const first = this.shown < 0;
    this.shown = index;
    this.count = count;
    const L = this.labels;
    const slide = index >= 0 && index < count ? shapesOf(index) : void 0;
    if (!slide) {
      this.canvas.setAttribute("aria-label", L.presentation);
      this.content.textContent = "";
      return;
    }
    const title = slideTitle(slide);
    const where = L.slide(index + 1, count);
    const label = `${where}: ${title || L.untitled}`;
    this.canvas.setAttribute("aria-label", label);
    this.content.setAttribute("aria-label", `${L.content} \u2014 ${where}`);
    this.content.textContent = "";
    const h = document.createElement("h2");
    h.textContent = label;
    this.content.appendChild(h);
    this.skipText = slide.some((s) => !s.inherited && !s.hidden && s.phType && TITLE_PH.has(s.phType) && s.hasText) ? null : title;
    for (const s of slide) this.appendShape(s);
    if (announce && !first) this.live.announce(label);
  }
  appendShape(s) {
    if (s.inherited || s.hidden || s.phType && (SKIP_PH.has(s.phType) || TITLE_PH.has(s.phType))) return;
    const alt = usefulAlt(s.descr);
    if (alt && (s.image || s.media || !s.paragraphs.some((p) => norm(p)))) {
      const img = document.createElement("div");
      img.setAttribute("role", "img");
      img.setAttribute("aria-label", alt);
      this.content.appendChild(img);
    }
    for (const p of s.paragraphs) {
      const t = norm(p);
      if (!t) continue;
      if (t === this.skipText) {
        this.skipText = null;
        continue;
      }
      const el = document.createElement("p");
      el.textContent = t;
      this.content.appendChild(el);
    }
    if (s.table) {
      const table = document.createElement("table");
      for (const row of s.table) {
        const tr = document.createElement("tr");
        for (const cell of row) {
          if (cell.hMerge || cell.vMerge) continue;
          const td = document.createElement("td");
          td.textContent = cell.paragraphs.map(norm).filter(Boolean).join(" ");
          tr.appendChild(td);
        }
        table.appendChild(tr);
      }
      this.content.appendChild(table);
    }
  }
};

// src/universal-slides-viewer.ts
var SAFE_LINK = /^(https?:|mailto:)/i;
var HAS_WASM = typeof WebAssembly === "object" && WebAssembly !== null && typeof WebAssembly.instantiate === "function";
var TEXT = {
  en: {
    endOfShow: "End of slide show, click to exit.",
    empty: "No .pptx loaded",
    noWasm: "This presentation cannot be shown: the browser does not allow WebAssembly.",
    loadFailed: "This presentation cannot be shown: the presentation engine could not be loaded."
  },
  pt: {
    endOfShow: "Fim da apresenta\xE7\xE3o de slides. Clique para sair.",
    empty: "Nenhum .pptx carregado",
    noWasm: "N\xE3o \xE9 poss\xEDvel mostrar a apresenta\xE7\xE3o: o navegador n\xE3o permite WebAssembly.",
    loadFailed: "N\xE3o \xE9 poss\xEDvel mostrar a apresenta\xE7\xE3o: o mecanismo de apresenta\xE7\xF5es n\xE3o p\xF4de ser carregado."
  },
  es: {
    endOfShow: "Fin de la presentaci\xF3n. Haz clic para salir.",
    empty: "No se ha cargado ning\xFAn .pptx",
    noWasm: "No se puede mostrar la presentaci\xF3n: el explorador no permite WebAssembly.",
    loadFailed: "No se puede mostrar la presentaci\xF3n: no se pudo cargar el motor de presentaciones."
  }
};
var ShowMachine = class {
  constructor(h, now2) {
    this.h = h;
    this.f = h.frame(now2);
  }
  h;
  f;
  after(now2, a) {
    this.f = this.h.frame(now2);
    return a;
  }
  get index() {
    return this.f.index;
  }
  get step() {
    return this.f.step;
  }
  get steps() {
    return this.f.steps;
  }
  get ended() {
    return this.f.ended;
  }
  next(now2, mouse = false) {
    return this.after(now2, this.h.next(now2, mouse));
  }
  prev(now2) {
    return this.after(now2, this.h.prev(now2));
  }
  goTo(index, now2) {
    return this.after(now2, this.h.goTo(index, now2));
  }
  first(now2) {
    return this.after(now2, this.h.first(now2));
  }
  last(now2) {
    return this.after(now2, this.h.last(now2));
  }
  update(now2) {
    return this.after(now2, this.h.update(now2));
  }
  wakeAt(now2) {
    return this.h.wakeAt(now2);
  }
  frame(now2) {
    this.f = this.h.frame(now2);
    return this.f;
  }
};
var MISSING_FONT_FALLBACKS = ["Calibri", "Aptos"];
var NEXT_KEYS = /* @__PURE__ */ new Set(["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"]);
var PREV_KEYS = /* @__PURE__ */ new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"]);
var stopped = () => new Error("uo-slides: the engine instance stopped");
var UniversalSlidesViewerElement = class _UniversalSlidesViewerElement extends HTMLElement {
  host = this.attachShadow({ mode: "open" });
  canvas = document.createElement("canvas");
  badge = document.createElement("div");
  /** Wrapper hosting canvas + badge (+ overlays of subclasses). */
  wrap = document.createElement("div");
  index = 0;
  /**
   * The clickable areas of the last frame painted on the canvas (0.9.4 `linkAreas`): each text hyperlink where it was drawn
   * (rotated, animated…) and the boxes of the shapes that take the click, which hide the links under them. Canvas pixels.
   */
  linkAreas = [];
  /**
   * Decoded pictures (`<p:pic>`, backgrounds, fills…). Key = the part name. Shared between slides (a logo on every slide decodes
   * ONCE); a paint never waits: a picture still decoding is skipped and its `onload` paints again.
   */
  imageCache = /* @__PURE__ */ new Map();
  /** Automatic playback in progress (`play()`): the engine's timeline + the clock. `null` = none. */
  auto = null;
  /** Presentation in progress (`present()`): the engine's show machine + the schedule of the next frame. `null` = none. */
  show = null;
  /** the engine session (loaded on demand) and the module that defines it */
  rust = null;
  /** the session came from the editor (`adoptRust`): it survives `disconnectedCallback` (moving the element keeps the history) */
  rustAdopted = false;
  /** the open of the deck in progress or done (`rustReady`) */
  rustOpening = Promise.resolve();
  rustSeq = 0;
  static engineSource;
  /** the engine code (one per page, shared by every element): the load in progress, and the module once loaded (the synchronous
   *  open of `loadPptx` needs it) */
  static rustMod = null;
  static rustModShared = null;
  get rustModLoaded() {
    return _UniversalSlidesViewerElement.rustModShared;
  }
  /** identity of the loaded deck: what finishes later (embedded fonts, an asynchronous open) for an older deck does not count */
  deckToken = {};
  /** the visible error box (no WebAssembly, the module could not be loaded) */
  errorBox = null;
  errorKind = null;
  /**
   * Where the engine comes from: the viewer's .wasm and the `.ppt` converter's (bytes, URL or Response). Without it, the package's
   * (`chunks/uo-slides.wasm`, `chunks/uo-slides-ppt.wasm`, next to the engine code). ONE module per page: the first load wins.
   */
  static configureEngine(source) {
    _UniversalSlidesViewerElement.engineSource = source;
  }
  /**
   * The TS-parity harnesses' mode (`configureEngine({ tsStrict: true })`, every `SlidesRules::ts_*` switch): the viewer also
   * keeps the frozen 0.9.2 TS viewer's rules of 0.9.4's changes — every slide (no hidden one skipped) and the shape-wide link
   * hit-test of the read model. No product path sets it.
   */
  static tsStrict() {
    return _UniversalSlidesViewerElement.engineSource?.tsStrict === true;
  }
  /** Resolves when the open of the deck in the engine finished (with or without success: `us-loaded` / `us-engine-error`). */
  rustReady() {
    return this.rustOpening;
  }
  /** The engine's JS side (imported on demand, shared with the editor). */
  loadRustEngine() {
    const V = _UniversalSlidesViewerElement;
    return V.rustMod ??= Promise.resolve().then(() => (init_rust_engine(), rust_engine_exports)).then(
      (m) => {
        V.rustModShared = m;
        return m;
      },
      (e) => {
        V.rustMod = null;
        throw e;
      }
    );
  }
  /** The viewer opens its own decks (`loadPptx`, `src`, the reopen after a trap); the editor opens them in its session. */
  opensOwnDecks() {
    return true;
  }
  /** Loads the engine code and instantiates the .wasm before the deck arrives (the open is then synchronous). */
  preloadRust() {
    if (!HAS_WASM) return Promise.resolve();
    return this.loadRustEngine().then((m) => m.preloadSlidesEngine(_UniversalSlidesViewerElement.engineSource));
  }
  /** WebAssembly is available (the element can show presentations). */
  wasmAvailable() {
    return HAS_WASM;
  }
  /**
   * The engine cannot run: no WebAssembly, or the module could not be loaded (network, CSP). A visible message in the element and
   * `us-engine-error` (`reason` `no-webassembly` | `load`).
   */
  engineUnavailable(kind, error) {
    this.errorKind = kind;
    if (!this.errorBox) {
      const d = document.createElement("div");
      d.setAttribute("role", "alert");
      d.setAttribute("part", "error");
      d.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center;font:14px/1.5 system-ui,"Segoe UI",Arial,sans-serif;color:#fff;background:rgba(40,40,40,.94);z-index:6;';
      this.wrap.appendChild(d);
      this.errorBox = d;
    }
    this.errorBox.textContent = pickLabels(this, TEXT)[kind];
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", reason: kind === "noWasm" ? "no-webassembly" : "load", error } }));
  }
  /** The module loaded after all (a later open succeeded): the error box goes. */
  clearEngineError() {
    this.errorKind = null;
    this.errorBox?.remove();
    this.errorBox = null;
  }
  /** What the session asks of the element: the font stack, decoded pictures, the .wasm and the notice of a prepared picture. */
  rustHost() {
    return {
      fontStack: this.fontStackFor,
      image: (part) => {
        const e = this.imageCache.get(part);
        return e?.ready ? e.img : null;
      },
      source: () => _UniversalSlidesViewerElement.engineSource,
      prepared: () => {
        if (this.isConnected) {
          this.paint();
          this.controls?.renderThumbs();
        }
      }
    };
  }
  /**
   * Opens the deck now, the module being ready. null = it cannot open like this (the code or the .wasm is not loaded yet, a `.ppt`:
   * the converter is asynchronous); throws when the engine refuses the file.
   */
  openRustOnly(bytes) {
    const mod = this.rustModLoaded;
    if (!mod || !mod.slidesEngineReady()) return null;
    const rs = new mod.RustSlides(this.rustHost());
    try {
      if (!rs.openSync(bytes)) {
        rs.dispose();
        return null;
      }
    } catch (e) {
      rs.dispose();
      throw e;
    }
    return rs;
  }
  /** The open document (or null). */
  rustDoc() {
    const d = this.rust?.document;
    return d && !d.freed ? d : null;
  }
  /** Number of slides of the open deck. */
  slideCount() {
    this.healRust();
    return this.rustDoc()?.count ?? 0;
  }
  /** Slide size in EMU, or null without a deck. */
  slideSize() {
    this.healRust();
    const d = this.rustDoc();
    return d ? { w: d.slideW, h: d.slideH } : null;
  }
  /** The module died (a trap) under the open deck: the notice goes out at once, before any count or size question. */
  healRust() {
    if (!this.rust || this.rustDoc() || !this.rust.document) return;
    this.rustFailed(stopped());
  }
  /** automatic reopens after a trap on this deck (one: a deck that kills the module every time does not loop) */
  healTries = 0;
  /**
   * The module failed (a trap): a presentation or playback in progress stops, the notice goes out once and the viewer reopens the
   * file in a fresh instance (`us-engine-recovered` when it is back). A session adopted from the editor is the editor's to recover.
   */
  rustFailed(error) {
    if (this.rustAdopted) {
      this.rustStopped(error);
      return;
    }
    this.stopStageLater();
    this.disposeRust();
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
    if (this.opensOwnDecks() && this.fileBytes && this.healTries < 1) {
      this.healTries++;
      this.openRust(this.fileBytes, true);
    }
  }
  /** an exception of the engine code that did not stop the module was reported for this deck (once) */
  faultReported = false;
  /**
   * An exception from an engine call. The module stopped (a trap: the document is gone) → `rustFailed`; otherwise a bug of the
   * call (the deck goes on): `us-engine-error` with `fatal: false`, once per deck.
   */
  engineFault(error) {
    if (!this.rustDoc()) {
      this.rustFailed(error);
      return;
    }
    if (this.faultReported) return;
    this.faultReported = true;
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error, fatal: false } }));
  }
  /** The presentation / playback of a deck whose engine stopped end (outside the paint that found it). */
  stopStageLater() {
    const s = this.show, a = this.auto;
    if (s) queueMicrotask(() => {
      if (this.show === s) this.stopPresentation();
    });
    if (a) queueMicrotask(() => {
      if (this.auto === a) this.stopPlayback();
    });
  }
  /**
   * The engine stopped under a session the editor gave (`adoptRust`). The viewer's part: the stage stops and the session goes; the
   * editor overrides this with its own recovery.
   */
  rustStopped(error) {
    this.stopStageLater();
    this.disposeRust();
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
  }
  /**
   * The module not ready (or a `.ppt`): the deck opens when the module arrives; the current deck stays until then. A file the
   * engine refuses is `us-engine-error`; a module that cannot load shows the error box too.
   */
  openRustLater(bytes) {
    const seq = ++this.rustSeq;
    const load = ++this.loadSeq;
    this.rustOpening = (async () => {
      let mod;
      try {
        mod = await this.loadRustEngine();
        await mod.preloadSlidesEngine(_UniversalSlidesViewerElement.engineSource);
      } catch (error) {
        if (seq === this.rustSeq) this.engineUnavailable("loadFailed", error);
        return;
      }
      try {
        const rs = new mod.RustSlides(this.rustHost());
        try {
          await rs.open(bytes);
        } catch (e) {
          rs.dispose();
          throw e;
        }
        if (seq !== this.rustSeq || load !== this.loadSeq) {
          rs.dispose();
          return;
        }
        this.installDeck(bytes, rs);
      } catch (error) {
        if (seq !== this.rustSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
      }
    })();
  }
  /** Reopens the current file in the engine (a fresh instance after a trap, or after a reconnection): index and caches stay. */
  openRust(bytes, recovered = false) {
    const seq = ++this.rustSeq;
    const tok = this.deckToken;
    this.disposeRust();
    this.rustOpening = (async () => {
      try {
        const mod = await this.loadRustEngine();
        const rs = new mod.RustSlides(this.rustHost());
        await rs.open(bytes);
        if (seq !== this.rustSeq || this.deckToken !== tok) {
          rs.dispose();
          return;
        }
        this.rust = rs;
        this.notesCache = [];
        this.clearEngineError();
        this.index = Math.max(0, Math.min(this.index, rs.count - 1));
        this.paint();
        this.controls?.renderThumbs();
        if (recovered) this.dispatchEvent(new CustomEvent("us-engine-recovered", { detail: { engine: "rust" } }));
      } catch (error) {
        if (seq !== this.rustSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
      }
    })();
  }
  /** The editor (subclass) hands its session over: the viewer paints through it (stills, thumbnails, notes, show, playback). */
  adoptRust(rs) {
    this.rustSeq++;
    this.disposeRust();
    this.rust = rs;
    this.rustAdopted = rs !== null;
    this.notesCache = [];
    this.paint();
    this.controls?.renderThumbs();
  }
  /** The engine session in use (or null). */
  rustSession() {
    return this.rust;
  }
  /**
   * The editor opened a presentation in its own session: the viewer shows it as a deck opened by `loadPptx`; the session is the
   * editor's (it survives `disconnectedCallback`). `quiet` (a recovery): no `us-loaded`, the slide `index` is kept.
   */
  installRustDeck(bytes, rs, quiet = false, index = 0) {
    this.installDeck(bytes, rs, quiet, index);
    this.rustAdopted = true;
  }
  /** The editor changed the package in its session: notes and pictures are read again, `index` becomes the current slide. */
  rustDeckChanged(index) {
    this.notesCache = [];
    this.anyNotes = null;
    this.warmAllImages();
    this.index = Math.max(0, Math.min(index, this.slideCount() - 1));
    this.resize();
    this.paint();
    this.controls?.renderThumbs();
  }
  disposeRust() {
    if (this.show) {
      this.show.ss.h.free();
    }
    if (this.auto) {
      this.auto.rtl?.free();
      this.auto.rtl = null;
    }
    this.rust?.dispose();
    this.rust = null;
    this.rustAdopted = false;
  }
  /** A font loaded or the font stack changed: the engine asks for the measurements again; paint. */
  fontsChanged() {
    this.rust?.fontsChanged();
    this.paint();
    this.remeasureLater();
  }
  /**
   * A face added to `document.fonts` may reach canvas text only in a later rendering update (Safari): what is measured and painted
   * now (in the task of the `add`) can still come out with the substitute, and no event comes later. The engine KEEPS its
   * measurements: for 1 s it measures at every paint (`RustSlides.fontSettleUntil`), and after two frames and again at the end
   * of that window the measurements are asked again and the screen painted (seen on Safari 26.4/iOS 26.5).
   */
  remeasureFrame = 0;
  remeasureTimer = 0;
  remeasureLater() {
    const again = () => {
      if (this.isConnected) {
        this.rust?.fontsChanged();
        this.paint();
      }
    };
    if (!this.remeasureFrame && typeof requestAnimationFrame === "function") {
      this.remeasureFrame = requestAnimationFrame(() => {
        this.remeasureFrame = requestAnimationFrame(() => {
          this.remeasureFrame = 0;
          again();
        });
      });
    }
    clearTimeout(this.remeasureTimer);
    this.remeasureTimer = window.setTimeout(() => {
      this.remeasureTimer = 0;
      again();
    }, 1100);
  }
  /**
   * Paints the STILL slide `i` (navigation, thumbnail, export). The inline text editor's shape (`suppress`) goes to the engine; a
   * stopped module is the trap path (`rustFailed`).
   */
  paintStill(ctx, i, scale, ox, oy, suppress, linkAreas) {
    const rs = this.rust;
    if (!rs) return;
    try {
      const r = rs.paint(ctx, i, scale, ox, oy, suppress, linkAreas);
      if (r.status === 11) this.rustFailed(stopped());
    } catch (error) {
      this.engineFault(error);
    }
  }
  /** The text of the end screen of the show (PowerPoint's, in the interface language). */
  get endOfShowText() {
    return pickLabels(this, TEXT).endOfShow;
  }
  /** Work canvases of the transition (origin/destination). */
  fromCanvas = null;
  toCanvas = null;
  fromKey = "";
  /** Video/audio/GIF of the stage. */
  media = new MediaPlayer(() => this.paint());
  static get observedAttributes() {
    return ["src", "nocontrols", ...CONTROL_ITEMS.map((it) => `no${it}`), "lang", "link-schemes"];
  }
  /** Built-in control bar. The editor (subclass) has its own interface: off, keeping the "n / N" badge. */
  controlsBuiltIn() {
    return true;
  }
  controls = null;
  /** Accessible text of the slide on screen + announcements (screen readers). */
  a11y = null;
  /** Bytes of the loaded file (download button, the reopen after a trap). */
  fileBytes = null;
  notesCache = [];
  anyNotes = null;
  constructor() {
    super();
    this.canvas.style.cssText = "display:block;width:100%;height:100%;outline:none;background:#3c3c3c;";
    this.canvas.tabIndex = 0;
    this.badge.style.cssText = "position:absolute;right:10px;bottom:8px;padding:2px 8px;border-radius:10px;background:rgba(0,0,0,.55);color:#fff;font:600 12px/1.4 Segoe UI,Arial;pointer-events:none;";
    this.wrap.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden;";
    this.wrap.appendChild(this.canvas);
    this.wrap.appendChild(this.badge);
    this.host.appendChild(this.wrap);
    this.canvas.addEventListener("keydown", this.onKeyDown);
    this.canvas.addEventListener("click", this.onClick);
    this.canvas.addEventListener("mousemove", this.onMouseMove);
    if (this.controlsBuiltIn()) {
      this.badge.style.display = "none";
      this.canvas.style.background = "var(--upv-background, var(--uo-background, #000))";
      this.controls = new ViewerControls(this.controlsHost(), this.host, this.wrap);
      this.a11y = new SlideA11y(this.canvas, this.wrap);
      this.canvas.style.outline = "";
      const focusCss = document.createElement("style");
      focusCss.textContent = "canvas:focus-visible { outline: 2px solid var(--upv-focus-color, var(--uo-focus-color, #4ea1ff)); outline-offset: -3px; }";
      this.host.appendChild(focusCss);
      this.wrap.addEventListener("pointermove", () => this.controls?.wake());
      this.wrap.addEventListener("pointerdown", () => this.controls?.wake());
      this.wrap.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "mouse") this.controls?.leave();
      });
      this.addEventListener("us-image", () => this.controls?.renderThumbs());
    }
  }
  /** Configures the bar from the attributes (on connect and when they change). */
  configureControls() {
    const lang = uiLang(this);
    this.a11y?.setLang(lang);
    this.a11y?.setName(this.fileName());
    this.controls?.configure(!this.hasAttribute("nocontrols"), CONTROL_ITEMS.filter((it) => this.hasAttribute(`no${it}`)), lang);
    if (this.errorBox && this.errorKind) this.errorBox.textContent = pickLabels(this, TEXT)[this.errorKind];
  }
  /** The control bar's bridge to the public API. */
  controlsHost() {
    return {
      count: () => this.slideCount(),
      index: () => this.index,
      goTo: (i) => this.selectSlide(i),
      next: () => this.next(),
      prev: () => this.prev(),
      isPlaying: () => this.isPlaying(),
      playbackFraction: () => {
        const a = this.auto;
        if (!a || a.ended || a.tl.durationMs <= 0) return null;
        return Math.max(0, Math.min(1, (this.now() - a.t0) / a.tl.durationMs));
      },
      togglePlay: () => {
        if (this.isPlaying()) {
          this.stopPlayback();
          return;
        }
        this.play({ from: this.index >= this.slideCount() - 1 ? 0 : this.index });
      },
      playFrom: (f) => {
        const a = this.auto;
        if (!a || a.ended) return;
        a.t0 = this.now() - f * a.tl.durationMs;
        a.pos = -1;
        this.fromKey = "";
      },
      hasMedia: () => this.deckHasMedia(),
      isMuted: () => this.media.muted,
      setMuted: (m) => {
        this.media.setMuted(m);
        this.paint();
      },
      notes: (i) => this.slideNotes(i),
      hasNotes: () => this.anyNotes ??= Array.from({ length: this.slideCount() }, (_, i) => i).some((i) => this.slideNotes(i) !== ""),
      download: () => this.downloadFile(),
      isPresenting: () => this.isPresenting(),
      togglePresent: () => this.show ? this.stopPresentation() : this.present(this.index),
      isFullscreen: () => this.host.fullscreenElement === this.wrap,
      toggleFullscreen: () => this.toggleFullscreen(),
      renderThumbnail: (i, c) => this.renderThumbnail(i, c),
      slideAspect: () => {
        const z = this.slideSize();
        return z ? z.w / z.h : 16 / 9;
      }
    };
  }
  /** Speaker notes of slide `i` (plain text; read on demand). */
  getSlideNotes(i) {
    return this.slideNotes(i);
  }
  /** Some slide has video/audio (the sound button). */
  deckHasMedia() {
    const doc = this.rustDoc();
    if (!doc) return false;
    for (let i = 0; i < doc.count; i++) {
      try {
        if (doc.assets(i).media.some((m) => m.media)) return true;
      } catch {
      }
    }
    return false;
  }
  slideNotes(i) {
    let t = this.notesCache[i];
    if (t === void 0) {
      try {
        t = this.rust?.document ? this.rust.notes(i) : "";
      } catch {
        t = "";
      }
      this.notesCache[i] = t;
    }
    return t;
  }
  /** Full screen of the viewer (without presenting). During the presentation, leaving it ends it. */
  toggleFullscreen() {
    if (this.host.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {
    });
    else if (document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {
    });
  }
  /** Download button: `us-download` (cancelable, with the bytes and the name); if nobody cancels, downloads the original file. */
  downloadFile() {
    const bytes = this.fileBytes;
    if (!bytes) return;
    const ole = bytes[0] === 208 && bytes[1] === 207;
    const src = this.getAttribute("src");
    let name = "";
    try {
      name = src ? decodeURIComponent(src.split(/[?#]/)[0].split("/").pop() ?? "") : "";
    } catch {
    }
    if (!/\.(pptx|pptm|ppsx|ppsm|potx|ppt|pps)$/i.test(name)) name = `apresentacao.${ole ? "ppt" : "pptx"}`;
    const ev = new CustomEvent("us-download", { cancelable: true, detail: { bytes, filename: name } });
    if (!this.dispatchEvent(ev)) return;
    const type = ole ? "application/vnd.ms-powerpoint" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  onAnyFullscreenChange = () => {
    this.controls?.wake();
    this.paint();
  };
  /** `document.fonts` finished loading faces (the engine's measurements depend on them). */
  onFontsDone = () => {
    if (this.isConnected) this.fontsChanged();
  };
  resizeObs = null;
  /** devicePixelRatio change (window moved to another monitor): the CSS size does not change, the backing store does. */
  dprWatch = null;
  /** Load generation: an old `src` answer does not overwrite a newer deck. */
  loadSeq = 0;
  /** `src` already loaded/requested (the element's upgrade fires attributeChanged AND connected). */
  srcUrl = null;
  connectedCallback() {
    this.resizeObs ??= new ResizeObserver(() => {
      this.resize();
      this.paint();
    });
    this.resizeObs.observe(this.canvas);
    this.watchDpr();
    this.restoreParkedFonts();
    this.unsubscribeFonts ??= this.fontResolver.onChange(() => this.fontsChanged());
    document.fonts?.addEventListener?.("loadingdone", this.onFontsDone);
    this.unsubscribeLang ??= onBrowserLangChange(() => {
      this.configureControls();
      this.paint();
    });
    this.configureControls();
    document.addEventListener("fullscreenchange", this.onAnyFullscreenChange);
    this.resize();
    this.paint();
    document.fonts?.ready.then(() => this.fontsChanged()).catch(() => {
    });
    if (!HAS_WASM) {
      if (!this.errorKind) this.engineUnavailable("noWasm", new Error("WebAssembly is not available"));
      return;
    }
    void this.preloadRust().catch(() => {
    });
    if (this.opensOwnDecks() && this.fileBytes && !this.rust) {
      let rs = null;
      try {
        rs = this.openRustOnly(this.fileBytes);
      } catch {
        rs = null;
      }
      if (rs) {
        this.rust = rs;
        this.rustOpening = Promise.resolve();
        this.notesCache = [];
      } else this.openRust(this.fileBytes);
    }
    const src = this.getAttribute("src");
    if (src && src !== this.srcUrl) void this.loadSrc(src);
  }
  /**
   * Left the document: nothing may keep running — frame loops, timers, audio/video, media URLs, observers and the embedded fonts
   * THIS viewer registered.
   */
  disconnectedCallback() {
    this.resizeObs?.disconnect();
    this.unwatchDpr();
    document.removeEventListener("fullscreenchange", this.onAnyFullscreenChange);
    this.controls?.dispose();
    this.stopPresentation();
    this.stopPlayback();
    this.media.dispose();
    this.parkFonts();
    document.fonts?.removeEventListener?.("loadingdone", this.onFontsDone);
    if (!this.rustAdopted) this.disposeRust();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
  }
  attributeChangedCallback(name, oldV, newV) {
    if (name === "src" && newV && newV !== oldV && this.isConnected && newV !== this.srcUrl) void this.loadSrc(newV);
    else if (name !== "src" && name !== "link-schemes" && this.isConnected) {
      this.configureControls();
      if (name === "lang") this.paint();
    }
  }
  /**
   * Loads a .pptx by URL (same origin or CORS). Only the MOST RECENT load counts. Failure → `us-error`.
   */
  async loadSrc(url) {
    const seq = ++this.loadSeq;
    this.srcUrl = url;
    try {
      const [res] = await Promise.all([fetch(url), this.preloadRust().catch(() => {
      })]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (seq !== this.loadSeq) return;
      this.loadPptx(bytes);
    } catch (error) {
      if (seq !== this.loadSeq) return;
      this.dispatchEvent(new CustomEvent("us-error", { detail: { src: url, error } }));
    }
  }
  watchDpr() {
    this.unwatchDpr();
    const mq = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    if (!mq) return;
    const onChange = () => {
      this.resize();
      this.paint();
      this.watchDpr();
    };
    mq.addEventListener("change", onChange);
    this.dprWatch = { mq, onChange };
  }
  unwatchDpr() {
    if (!this.dprWatch) return;
    this.dprWatch.mq.removeEventListener("change", this.dprWatch.onChange);
    this.dprWatch = null;
  }
  // ───────────────────────── FONTS ─────────────────────────
  // Fonts EMBEDDED in the file (p:embeddedFontLst) are this viewer's (life cycle of the deck); everything else — the default
  // (Liberation Sans, the base of the `fonts` attribute), host/system fonts, installed, open substitutes — comes from the apps'
  // ONE resolver (shared/fonts), the same as Write and Sheet.
  /** Families with a loaded FontFace (embedded/system/default). */
  loadedFamilyNames = /* @__PURE__ */ new Set();
  defaultFontsInstalled = false;
  /** The default font (Liberation Sans) from the base of the `fonts` attribute, through the one resolver. */
  async installDefaultFonts() {
    if (this.defaultFontsInstalled) return;
    this.defaultFontsInstalled = true;
    this.fontResolver.suggestBaseUrl(this.getAttribute("fonts"));
    const faces = await this.fontResolver.bundledFaces();
    if (!Object.keys(faces).length) return;
    this.loadedFamilyNames.add("Liberation Sans");
    this.fontsChanged();
  }
  /** Loads of the embedded fonts of the current deck (see `fontsReady`). */
  embeddedFontLoads = [];
  /** Decoding/registering the embedded fonts (deferred until after the first paint). */
  embeddedFontsTask = Promise.resolve();
  /** The resolution of the families the deck names (the resolver: host, installed, open substitutes…). */
  deckFontsTask = Promise.resolve();
  /** EMBEDDED faces this viewer put in `document.fonts` (of the current deck): out on a deck change and on disconnection. */
  ownFaces = /* @__PURE__ */ new Set();
  embeddedFamilies = /* @__PURE__ */ new Set();
  parkedFaces = [];
  /** Registers embedded fonts; `tok` = their deck (a face that loads after a deck change is stale). */
  registerFontList(fonts, tok) {
    this.embeddedFontLoads = [];
    for (const f of fonts) {
      const weight = f.weight !== void 0 ? String(f.weight) : f.variant === "bold" || f.variant === "boldItalic" ? "700" : "400";
      const style = f.italic ?? (f.variant === "italic" || f.variant === "boldItalic") ? "italic" : "normal";
      try {
        const buf = f.data.slice().buffer;
        const face = new FontFace(f.family, buf, { weight, style });
        this.embeddedFontLoads.push(face.load().then(() => {
          if (this.deckToken !== tok) return;
          document.fonts.add(face);
          this.ownFaces.add(face);
          this.embeddedFamilies.add(f.family);
          this.loadedFamilyNames.add(f.family);
          this.fontsChanged();
        }).catch(() => {
        }));
      } catch {
      }
    }
  }
  /** Removes this viewer's embedded faces from the document (deck change). */
  releaseFonts() {
    for (const f of this.ownFaces) document.fonts.delete(f);
    this.ownFaces.clear();
    for (const fam of this.embeddedFamilies) this.loadedFamilyNames.delete(fam);
    this.embeddedFamilies.clear();
    this.parkedFaces = [];
  }
  /** Disconnected: the faces leave the document, kept for a reconnection. */
  parkFonts() {
    for (const f of this.ownFaces) document.fonts.delete(f);
    this.parkedFaces = [...this.ownFaces];
  }
  restoreParkedFonts() {
    for (const f of this.parkedFaces) document.fonts.add(f);
    this.parkedFaces = [];
  }
  /** The apps' ONE font resolver (shared/fonts): host, Local Font Access, installed by name, open substitutes, default. */
  fontResolver = FontResolver.shared();
  unsubscribeFonts = null;
  unsubscribeLang = null;
  /** CSS stack of a text family: the one EMBEDDED in the deck, if any; else the one the resolver chose. */
  fontStackFor = (family, bold = false, italic = false) => this.embeddedFamilies.has(family) ? `"${family.replace(/["\\]/g, "\\$&")}", "Liberation Sans", sans-serif` : this.fontResolver.cssStack(family, MISSING_FONT_FALLBACKS, variantOf(bold, italic));
  /**
   * Resolves when the families the deck names are resolved, its EMBEDDED fonts finished loading (or failed) and the document's
   * font set settled — before that the text comes out in the substitute (thumbnails, export, capture).
   */
  async fontsReady() {
    await this.embeddedFontsTask;
    await this.deckFontsTask;
    await Promise.allSettled(this.embeddedFontLoads);
    await document.fonts?.ready;
  }
  async ensureFamilies(families, tok) {
    const wanted = families.filter((fam) => !this.embeddedFamilies.has(fam));
    if (!wanted.length) return;
    await this.fontResolver.resolve(wanted);
    if (this.deckToken === tok) this.fontsChanged();
  }
  /** True while a subclass has inline editing open (viewer: never). */
  isEditing() {
    return false;
  }
  /** Index of the shape whose text must NOT be painted (inline editing). */
  suppressTextIdx() {
    return void 0;
  }
  /**
   * Loads .pptx (or .ppt) bytes. With the module ready the deck opens at once, and an invalid file THROWS (the current deck stays);
   * before that, or for a `.ppt`, it opens when the module arrives (`rustReady()`, `us-loaded` or `us-engine-error`).
   */
  loadPptx(bytes) {
    if (!HAS_WASM) {
      this.engineUnavailable("noWasm", new Error("WebAssembly is not available"));
      return;
    }
    const rs = this.openRustOnly(bytes);
    if (rs) {
      this.installDeck(bytes, rs);
      return;
    }
    this.openRustLater(bytes);
  }
  /**
   * Hidden slides (`show="0"`) stay out of the viewer: navigation, counter, thumbnails, screen-reader text, `getSlideCount()` and
   * `us-loaded` see only the visible ones (as PowerPoint's slide show; every slide hidden = all shown). The slide-show range
   * (`sldRg`) still counts by the position in the file. The editor keeps them all (`false`).
   */
  skipHiddenSlides() {
    return true;
  }
  /** Switches the state to the new deck, already open in `rs`. `quiet` (an editor's recovery): no `us-loaded`, `index` kept. */
  installDeck(bytes, rs, quiet = false, index = 0) {
    if (this.skipHiddenSlides() && !_UniversalSlidesViewerElement.tsStrict()) {
      try {
        rs.document?.setSkipHidden(true);
      } catch {
      }
    }
    this.loadSeq++;
    this.srcUrl = this.getAttribute("src");
    this.stopPresentation();
    this.stopPlayback();
    this.media.dispose();
    this.releaseFonts();
    this.clearEngineError();
    const tok = this.deckToken = {};
    this.notesCache = [];
    this.anyNotes = null;
    this.fileBytes = bytes;
    this.healTries = 0;
    this.faultReported = false;
    this.rustSeq++;
    this.disposeRust();
    this.rust = rs;
    this.rustOpening = Promise.resolve();
    void this.installDefaultFonts();
    this.embeddedFontsTask = new Promise((resolve) => setTimeout(() => {
      try {
        if (this.deckToken === tok) this.registerFontList(this.rustDoc()?.fonts() ?? [], tok);
      } catch {
      } finally {
        resolve();
      }
    }, 0));
    this.deckFontsTask = this.ensureFamilies(this.deckFamilies(), tok).catch(() => {
    });
    this.imageCache.clear();
    this.warmAllImages();
    this.index = Math.max(0, Math.min(index, this.slideCount() - 1));
    this.resize();
    this.paint();
    this.controls?.renderThumbs();
    this.a11y?.setName(this.fileName());
    if (!quiet) {
      try {
        this.recoveredParts = this.rustDoc()?.replacedTextParts() ?? [];
      } catch {
        this.recoveredParts = [];
      }
      reportRecovery(this, this.recoveredParts, "us-text-recovered");
    }
    if (!quiet) this.dispatchEvent(new CustomEvent("us-loaded", { detail: { count: this.slideCount() } }));
  }
  /**
   * The parts of the open presentation whose damaged text (invalid UTF-8) is read with U+FFFD; [] for a sound file. Word and
   * System.Xml refuse such a file; the component opens it and dispatches `us-text-recovered` (`detail: { parts }`); the
   * editor (`<universal-slides>`) also shows the recovery notice in its notice band.
   */
  recoveredParts = [];
  /** The open presentation had damaged text that was recovered ({@link recoveredParts}). */
  get recovered() {
    return this.recoveredParts.length > 0;
  }
  /** The families the deck names. */
  deckFamilies() {
    try {
      return this.rustDoc()?.typefaces() ?? [];
    } catch {
      return [];
    }
  }
  /** The pictures of every slide in the cache. */
  warmAllImages() {
    const n = this.slideCount();
    for (let i = 0; i < n; i++) this.warmRustSlide(i);
  }
  /** The pictures of slide `i` the browser decodes (metafiles, PICT and TIFF the engine rasterizes by itself). */
  warmRustSlide(i) {
    const doc = this.rustDoc();
    if (!doc) return;
    let a;
    try {
      a = doc.assets(i);
    } catch {
      return;
    }
    for (const im of a.images) if (!im.special) this.warmPart(im.part, im.mime, () => doc.part(im.part));
  }
  /** The animated GIFs of slide `i` into the media player. */
  warmGifsOf(i) {
    const doc = this.rustDoc();
    if (!doc) return;
    let a;
    try {
      a = doc.assets(i);
    } catch {
      return;
    }
    for (const m of a.media) {
      const gp = m.gifPart;
      if (gp) this.media.warmGif(gp, () => doc.part(gp));
    }
  }
  /** Desk colour around the slide in editing mode (a themed subclass changes it). */
  deskColor() {
    return "#3c3c3c";
  }
  // ───────────────────────── PRESENTATION ─────────────────────────
  /**
   * PRESENTATION — PowerPoint's F5: full screen, black background, the same animations and transitions as the playback, but the
   * presenter advances (the engine's show machine):
   *  - click / Space / → / ↓ / Enter / PageDown / N (and `next()`): the next "on click" step; without one, the next slide; during a
   *    transition, completes it;
   *  - ← / ↑ / PageUp / Backspace / P (and `prev()`): undoes the last step; at the start of the slide, the previous one in its
   *    final state;
   *  - Home/End (and `selectSlide(i)`): jumps; Esc (or leaving full screen): leaves;
   *  - a slide with a recorded timing (`useTimings`): steps and advance by themselves;
   *  - after the last slide, the end screen; the next command leaves.
   * `from` = first slide: an index (a hidden one too, if asked), `'start'` = the F5 "from the beginning" (first VISIBLE slide of the
   * range) or absent = the current one. Emits `us-slide` per slide, `us-step` per step and `us-present-end` when it ends. Call it
   * from a user gesture (full screen needs one).
   */
  present(from, opts = {}) {
    if (!this.slideCount()) return;
    this.stopPlayback();
    const full = opts.fullscreen ?? true;
    const already = this.host.fullscreenElement === this.wrap;
    this.endShow(full && already);
    const doc = this.rustDoc();
    if (!doc || !this.rust) return;
    const cfg = doc.showSettings() ?? {};
    const range = cfg.range;
    const kiosk = opts.kiosk ?? cfg.kiosk ?? false;
    const now2 = this.now();
    const rs = this.rust.newShow({
      from: from === "start" ? -1 : from ?? this.index,
      now: now2,
      useTimings: opts.useTimings ?? cfg.useTimings ?? true,
      loop: opts.loop ?? (cfg.loop || kiosk || false),
      animations: opts.animations ?? cfg.showAnimation ?? true,
      range: range ? [range[0], range[1]] : null
    });
    if (!rs) return;
    this.media.mode = "realtime";
    this.media.clock = {};
    for (let i = 0; i < this.slideCount(); i++) this.warmGifsOf(i);
    this.show = { ss: new ShowMachine(rs, now2), rafId: 0, timer: 0, fullscreen: full, kiosk };
    this.fromKey = "";
    this.badge.style.display = "none";
    if (full) {
      document.addEventListener("fullscreenchange", this.onFullscreenChange);
      if (!already && document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {
      });
    }
    this.canvas.focus();
    this.afterShowCommand(-1, -1);
  }
  /** Ends the presentation (leaves full screen); the viewer stays on the slide on screen. */
  stopPresentation() {
    this.endShow(false);
  }
  /** Ends the presentation; `keepFullscreen` = another one starts next (no flicker). */
  endShow(keepFullscreen) {
    const s = this.show;
    if (!s) return;
    if (s.rafId) cancelAnimationFrame(s.rafId);
    if (s.timer) clearTimeout(s.timer);
    try {
      s.ss.h.free();
    } catch {
    }
    this.show = null;
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    if (!keepFullscreen && this.host.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {
    });
    this.media.stop();
    if (!this.controls) this.badge.style.display = "";
    this.paint();
    this.dispatchEvent(new CustomEvent("us-present-end", { detail: { index: this.index } }));
  }
  isPresenting() {
    return this.show !== null;
  }
  /** Left full screen (the browser's Esc…) → the presentation ends with it. */
  onFullscreenChange = () => {
    if (this.show?.fullscreen && this.host.fullscreenElement !== this.wrap) this.stopPresentation();
  };
  now() {
    return (window.performance ?? Date).now();
  }
  /** Applies a presenter command and emits the events of what changed. */
  showCommand(cmd) {
    const s = this.show;
    if (!s) return;
    const index = s.ss.index, step = s.ss.step;
    let action;
    try {
      action = cmd(s.ss, this.now());
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (action === "exit") {
      this.stopPresentation();
      return;
    }
    this.afterShowCommand(index, step);
  }
  /** `us-slide`/`us-step` (against the state before) and the next frame. */
  afterShowCommand(index, step) {
    const s = this.show;
    if (!s) return;
    const ss = s.ss;
    const detail = { index: ss.index, step: ss.step, steps: ss.steps };
    if (ss.index !== index) {
      if (ss.index >= 0) {
        this.index = ss.index;
        this.dispatchEvent(new CustomEvent("us-slide", { detail }));
      }
    } else if (ss.step !== step) {
      this.dispatchEvent(new CustomEvent("us-step", { detail }));
    }
    this.wakeShow();
  }
  /** Paints in the next frame (cancels the scheduled wait). */
  wakeShow() {
    const s = this.show;
    if (!s || s.rafId) return;
    if (s.timer) {
      clearTimeout(s.timer);
      s.timer = 0;
    }
    s.rafId = requestAnimationFrame(this.showTick);
  }
  /**
   * A frame of the presentation: a due automatic advance, the paint and the next schedule — every frame while something animates
   * (transition, effect, media), a timer until the next scheduled change, or nothing (still).
   */
  showTick = () => {
    const s = this.show;
    if (!s) return;
    s.rafId = 0;
    const now2 = this.now();
    const index = s.ss.index, step = s.ss.step;
    try {
      s.ss.update(now2);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (s.ss.index !== index || s.ss.step !== step) {
      this.afterShowCommand(index, step);
      return;
    }
    this.paint();
    if (this.show !== s) return;
    const media = this.slideHasMedia(s.ss.index);
    let at2;
    try {
      at2 = media ? now2 : s.ss.wakeAt(now2);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (at2 <= now2) s.rafId = requestAnimationFrame(this.showTick);
    else if (Number.isFinite(at2)) s.timer = window.setTimeout(() => {
      s.timer = 0;
      this.wakeShow();
    }, at2 - now2);
  };
  /** Decodes a picture of the package and paints again when it loads. */
  warmPart(part, mime, bytes) {
    if (this.imageCache.has(part)) return;
    const b = bytes();
    if (!b) return;
    const img = new Image();
    const entry = { img, ready: false };
    this.imageCache.set(part, entry);
    const buf = new Uint8Array(b);
    const blob = new Blob([buf], { type: mime });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      entry.ready = true;
      this.rust?.imageReady(part, img);
      this.paint();
      URL.revokeObjectURL(url);
      this.dispatchEvent(new CustomEvent("us-image", { detail: { part } }));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }
  /** Slide `i` has video, audio or a GIF (the stage animates every frame). */
  slideHasMedia(i) {
    const doc = this.rustDoc();
    if (!doc || i < 0 || i >= doc.count) return false;
    try {
      return doc.assets(i).media.length > 0;
    } catch {
      return false;
    }
  }
  getSlideCount() {
    return this.slideCount();
  }
  getSlideIndex() {
    return this.index;
  }
  /** Goes to slide `i`. In the presentation it jumps (entering by the transition); in the playback it stops it; else switches. */
  selectSlide(i) {
    if (this.show) {
      this.showCommand((ss, now2) => ss.goTo(i, now2));
      return;
    }
    if (this.auto) this.stopPlayback();
    if (i < 0 || i >= this.slideCount() || i === this.index) return;
    this.index = i;
    this.paint();
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: i } }));
  }
  /** Next — in the presentation, the next "on click" step (or slide). */
  next() {
    if (this.show) this.showCommand((ss, now2) => ss.next(now2));
    else this.selectSlide(Math.min(this.slideCount() - 1, this.index + 1));
  }
  /** Previous — in the presentation, undoes the last step (or goes back one slide). */
  prev() {
    if (this.show) this.showCommand((ss, now2) => ss.prev(now2));
    else this.selectSlide(Math.max(0, this.index - 1));
  }
  // ───────────────────────── AUTOMATIC PLAYBACK ─────────────────────────
  /**
   * AUTOMATIC PLAYBACK (kiosk / "use timings"): the presentation plays by itself — entry transition, animations (click steps
   * fire at the times of the reference app's video export), advance by `advTm` (or `defaultSlideMs`), hidden slides skipped.
   * Paints in slide-show mode (black background, the slide fitted without margin, no badge). Every frame is a pure function of
   * `performance.now() − start` (the engine's timeline): deterministic under a virtual clock. Emits `us-slide` per change and
   * `us-playback-end` at the end. Returns the timeline (the times of each slide).
   */
  play(opts = {}) {
    this.stopPresentation();
    this.stopPlayback();
    const rtl = this.rust?.newTimeline(opts) ?? null;
    const info = rtl?.info() ?? { durationMs: 0, tickMs: 0, mediaClock: 1, slides: [] };
    const tl = { slides: info.slides, durationMs: info.durationMs, tickMs: info.tickMs, mediaClock: info.mediaClock };
    this.media.mode = opts.media ?? "realtime";
    this.media.clock = tl.tickMs > 0 ? { latencyMs: 2 * tl.tickMs, scale: tl.mediaClock } : {};
    for (let i = 0; i < this.slideCount(); i++) this.warmGifsOf(i);
    const from = opts.from ?? 0;
    const first = tl.slides.find((s) => s.index >= from);
    const now2 = (window.performance ?? Date).now();
    this.auto = { tl, t0: now2 - (first?.startMs ?? 0), loop: opts.loop ?? false, rafId: 0, pos: -1, ended: false, rtl };
    this.fromKey = "";
    this.badge.style.display = "none";
    const finish = (a) => {
      a.rafId = 0;
      a.ended = true;
      this.media.stop();
      this.dispatchEvent(new CustomEvent("us-playback-end"));
    };
    const tick = () => {
      const a = this.auto;
      if (!a) return;
      const t = (window.performance ?? Date).now() - a.t0;
      if (t >= a.tl.durationMs && a.loop && a.tl.durationMs > 0) a.t0 += a.tl.durationMs;
      this.paint();
      if (this.auto !== a) return;
      if (t >= a.tl.durationMs && (!a.loop || a.tl.durationMs <= 0)) {
        finish(a);
        return;
      }
      a.rafId = requestAnimationFrame(tick);
    };
    this.paint();
    if (tl.durationMs <= 0) {
      const a = this.auto;
      queueMicrotask(() => {
        if (this.auto === a) finish(a);
      });
      return tl;
    }
    this.auto.rafId = requestAnimationFrame(tick);
    return tl;
  }
  /** Stops the automatic playback; the viewer stays on the slide on screen. */
  stopPlayback() {
    if (!this.auto) return;
    if (this.auto.rafId) cancelAnimationFrame(this.auto.rafId);
    try {
      this.auto.rtl?.free();
    } catch {
    }
    this.auto = null;
    this.media.stop();
    if (!this.controls) this.badge.style.display = "";
    this.paint();
  }
  /** Playing now (after the end the last frame stays on the stage but this is false). */
  isPlaying() {
    return this.auto !== null && !this.auto.ended;
  }
  /** The timeline of the playback in progress (debug / the playback lab). */
  getPlaybackTimeline() {
    return this.auto?.tl ?? null;
  }
  /** Time (ms) of the playback in progress, or null. */
  getPlaybackTime() {
    return this.auto ? (window.performance ?? Date).now() - this.auto.t0 : null;
  }
  /**
   * `media: 'seek'` (capture): positions the videos/GIFs of the current frame at the exact instant and waits for the decoded
   * frames. Returns a signature of the positions (it changes when the media frame changes).
   */
  async syncMedia() {
    if (!this.auto) return "";
    this.media.resetWanted();
    this.paint();
    await this.media.seekAll();
    return this.media.signature();
  }
  /** A full-screen video playing: it covers the whole slide (black bars if the proportion differs). */
  paintFullScreenVideo(ctx, fit) {
    const v = this.media.fullScreen;
    const z = this.slideSize();
    if (!v || !z) return;
    const w = z.w * fit.scale, h = z.h * fit.scale;
    ctx.fillStyle = "#000";
    ctx.fillRect(fit.ox, fit.oy, w, h);
    const vw = v.videoWidth || w, vh = v.videoHeight || h;
    const k = Math.min(w / vw, h / vh);
    ctx.drawImage(v, fit.ox + (w - vw * k) / 2, fit.oy + (h - vh * k) / 2, vw * k, vh * k);
  }
  /** A work canvas of the main canvas's size. */
  workCanvas(c) {
    const cv = c ?? document.createElement("canvas");
    if (cv.width !== this.canvas.width) cv.width = this.canvas.width;
    if (cv.height !== this.canvas.height) cv.height = this.canvas.height;
    return cv;
  }
  /**
   * A stage frame of slide `index`: the slide's list with slots and the hooks evaluated in the engine, and the media player fed by
   * the read model (the shape's media, its timing entry) and by the media states the engine computes for the same instant.
   * `media = false`: video/GIF stay on their poster (frozen picture).
   */
  paintStageSlide(ctx, index, fit, media, stage, which, linkAreas) {
    const rs = this.rust, doc = this.rustDoc();
    if (!rs || !doc || !stage) return;
    let assets = null;
    try {
      assets = doc.assets(index);
    } catch {
      assets = null;
    }
    const hasMedia = media && !!assets && assets.media.length > 0;
    try {
      const ms = hasMedia ? doc.mediaStates(stage.h, stage.at, which, this.media.clock) : null;
      const byShape = new Map((assets?.media ?? []).map((m) => [m.shape, m]));
      const bytes = (part) => doc.part(part);
      const frameOf = (i) => {
        const m = byShape.get(i);
        if (!m || m.inherited) return null;
        let mf = null;
        if (m.media) {
          const st = ms?.states.get(m.shape);
          if (st) mf = this.media.mediaFrame(m.media, st, bytes, m.info);
        } else if (m.gifPart) mf = this.media.gifFrame(m.gifPart, ms?.gifMs ?? 0);
        return mf && typeof mf === "object" && "image" in mf && "alpha" in mf ? { image: mf.image, alpha: mf.alpha } : mf ? { image: mf, alpha: 1 } : null;
      };
      const r = rs.paintStage(ctx, stage.h, stage.at, which, fit.scale, fit.ox, fit.oy, {
        media: hasMedia,
        clock: this.media.clock,
        mediaFrame: (i) => hasMedia ? frameOf(i) : null,
        ...linkAreas ? { linkAreas } : {}
      });
      if (r.status === 11) this.rustFailed(stopped());
    } catch (error) {
      this.engineFault(error);
    }
  }
  /** A frame of the automatic playback: the timeline's current instant, on the stage. */
  paintPlayback(ctx) {
    const a = this.auto;
    const t = this.now() - a.t0;
    if (!a.rtl) {
      this.paintStage(ctx, null, 1, null);
      return;
    }
    let st;
    try {
      st = a.rtl.stateAt(t);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (st.index >= 0 && st.pos !== a.pos) {
      a.pos = st.pos;
      this.index = st.index;
      const detail = { index: st.index };
      queueMicrotask(() => this.dispatchEvent(new CustomEvent("us-slide", { detail })));
    }
    this.paintStage(
      ctx,
      st.index >= 0 ? { index: st.index, transition: st.transition } : null,
      st.transitionProgress,
      st.from >= 0 ? { slide: { index: st.from, transition: null }, key: `a${st.from}`, media: true } : null,
      { h: a.rtl, at: t }
    );
  }
  /** A frame of the presentation, on the stage; on the end screen, the notice over black. */
  paintShow(ctx) {
    const s = this.show;
    const now2 = this.now();
    let rf;
    try {
      rf = s.ss.frame(now2);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    const ro = rf.from;
    this.paintStage(
      ctx,
      rf.index >= 0 && !rf.ended ? { index: rf.index, transition: rf.transition } : null,
      rf.transitionProgress,
      ro ? { slide: { index: ro.index, transition: null }, key: `p${ro.key}`, media: false } : null,
      { h: s.ss.h, at: now2 }
    );
    if (rf.ended) this.paintEndOfShow(ctx);
  }
  /** The notice of the end screen of the show, over black. */
  paintEndOfShow(ctx) {
    const W = this.canvas.clientWidth;
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.font = '600 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(this.endOfShowText, W / 2, 5);
    ctx.restore();
    this.media.syncRealtime();
  }
  /**
   * The STAGE of the presentation and the playback: black background, the slide fitted without margin. During the transition it
   * composes ORIGIN (`from`; null = black) × DESTINATION. `from.key` identifies the origin picture (painted once per pass).
   */
  paintStage(ctx, slide, progress, from, rstage) {
    const dpr = window.devicePixelRatio || 1;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const fit = this.fit();
    const z = this.slideSize();
    if (!slide || !fit || !z) return;
    this.media.fullScreen = null;
    if (progress >= 1) {
      this.paintStageSlide(ctx, slide.index, fit, true, rstage, 0, this.linkAreas);
      this.paintFullScreenVideo(ctx, fit);
      if (this.media.mode === "realtime") this.media.syncRealtime();
      return;
    }
    const to = this.toCanvas = this.workCanvas(this.toCanvas);
    const tctx = to.getContext("2d");
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.fillStyle = "#000";
    tctx.fillRect(0, 0, W, H);
    this.paintStageSlide(tctx, slide.index, fit, true, rstage, 0);
    const fromCv = this.fromCanvas = this.workCanvas(this.fromCanvas);
    const key = `${from?.key ?? "black"}:${fromCv.width}x${fromCv.height}`;
    if (key !== this.fromKey) {
      const fctx = fromCv.getContext("2d");
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.fillStyle = "#000";
      fctx.fillRect(0, 0, W, H);
      if (from) this.paintStageSlide(fctx, from.slide.index, fit, from.media, rstage, 1);
      this.fromKey = key;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tr = slide.transition ?? { type: "fade", ns: "p", attrs: {}, durMs: 0, advClick: true };
    const rect = {
      x: fit.ox * dpr,
      y: fit.oy * dpr,
      w: z.w * fit.scale * dpr,
      h: z.h * fit.scale * dpr
    };
    this.rustModLoaded?.paintTransition(ctx, fromCv, to, tr, progress, rect, this.canvas.width, this.canvas.height);
    ctx.restore();
    if (this.media.mode === "realtime") this.media.syncRealtime();
  }
  /**
   * Paints slide `i` on an external canvas (the thumbnail pane) with the SAME engine paint as the main slide. Returns `false`
   * without a deck; a picture still decoding paints again on `us-image`.
   */
  renderThumbnail(i, target) {
    const z = this.slideSize();
    if (!z || i < 0 || i >= this.slideCount()) return false;
    const ctx = target.getContext("2d");
    if (!ctx) return false;
    const dpr = window.devicePixelRatio || 1;
    const cssW = target.clientWidth || 200;
    const cssH = target.clientHeight || Math.round(cssW * z.h / z.w);
    if (target.width !== Math.round(cssW * dpr)) target.width = Math.round(cssW * dpr);
    if (target.height !== Math.round(cssH * dpr)) target.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / z.w, cssH / z.h);
    const sw = z.w * scale, sh = z.h * scale;
    this.paintStill(ctx, i, scale, (cssW - sw) / 2, (cssH - sh) / 2);
    return true;
  }
  /**
   * Paints slide `i` on an external canvas at EXACT SIZE: the canvas becomes `pxWidth × (slide proportion)` and the slide fills it
   * (no margins/chrome). Use: export, 1:1 comparison with the reference app, printing.
   */
  renderSlideToCanvas(i, target, pxWidth = 1280) {
    const z = this.slideSize();
    if (!z || i < 0 || i >= this.slideCount()) return false;
    const ctx = target.getContext("2d");
    if (!ctx) return false;
    const pxHeight = Math.round(pxWidth * z.h / z.w);
    if (target.width !== pxWidth) target.width = pxWidth;
    if (target.height !== pxHeight) target.height = pxHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxWidth, pxHeight);
    this.paintStill(ctx, i, pxWidth / z.w, 0, 0);
    return true;
  }
  onKeyDown = (e) => {
    if (this.isEditing()) return;
    if (this.show) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === "Escape") this.stopPresentation();
      else if (k === "F5") {
      } else if (this.show.kiosk) return;
      else if (NEXT_KEYS.has(k)) this.next();
      else if (PREV_KEYS.has(k)) this.prev();
      else if (k === "Home") this.showCommand((ss, now2) => ss.first(now2));
      else if (k === "End") this.showCommand((ss, now2) => ss.last(now2));
      else return;
      e.preventDefault();
      return;
    }
    if (this.auto && e.key === "Escape") {
      this.stopPlayback();
      e.preventDefault();
      return;
    }
    if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.toggleFullscreen();
      e.preventDefault();
      return;
    }
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
      this.next();
      e.preventDefault();
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      this.prev();
      e.preventDefault();
    } else if (e.key === "Home") {
      this.selectSlide(0);
      e.preventDefault();
    } else if (e.key === "End") {
      this.selectSlide(this.slideCount() - 1);
      e.preventDefault();
    }
  };
  /**
   * A hyperlink the viewer does not open by itself (a scheme other than http/https/mailto, a file path): nothing here; the
   * editor hands it to its host's `openLink` (the desktop app shows Word's hyperlink security notice first).
   */
  openOtherLink(_url) {
  }
  /** A hyperlink at the position: opens the address, or jumps to the slide / the position of the show. */
  onClick = (e) => {
    if (this.isEditing()) return;
    const hit = this.hitTestLink(e);
    if (hit) {
      if ("url" in hit) {
        if (this.getAttribute("link-schemes") === "any") window.open(hit.url, "_blank", "noopener,noreferrer");
        else if (SAFE_LINK.test(hit.url.trim())) window.open(hit.url.trim(), "_blank", "noopener,noreferrer");
        else this.openOtherLink(hit.url.trim());
      } else this.followJump(hit);
      e.preventDefault();
      return;
    }
    if (this.show && !this.show.kiosk && e.button === 0) this.showCommand((ss, now2) => ss.next(now2, true));
  };
  onMouseMove = (e) => {
    if (this.isEditing()) return;
    this.canvas.style.cursor = this.hitTestLink(e) ? "pointer" : "default";
  };
  /** Follows a jump (`ppaction://hlinksldjump` / `hlinkshowjump`): in the presentation by `goTo`, outside it by changing slides. */
  followJump(t) {
    const n = this.slideCount();
    const cur = this.show ? this.show.ss.index : this.index;
    let to;
    if ("slide" in t) to = t.slide;
    else if (t.show === "end") {
      if (this.show) this.stopPresentation();
      return;
    } else to = t.show === "next" ? cur + 1 : t.show === "previous" ? cur - 1 : t.show === "first" ? 0 : n - 1;
    if (to < 0 || to >= n) return;
    this.selectSlide(to);
  }
  /** The address of the hyperlink under (clientX, clientY), or null (a jump is not an address). */
  hitTestHyperlink(e) {
    const h = this.hitTestLink(e);
    return h && "url" in h ? h.url : null;
  }
  /**
   * The hyperlink under the pointer (0.9.4): the clickable areas of the last frame painted (`linkAreas`) — each text hyperlink
   * where it was drawn, the area on top winning, so a shape that takes the click (a fill, a picture, a table, a chart) hides the
   * links under it and answers with its own click action, if any. Where no area is, the click action of a shape without a fill
   * (the read model's boxes, `SlidesDocument.links`).
   */
  hitTestLink(e) {
    if (this.show?.ss.ended) return null;
    const fit = this.fit();
    if (!fit || this.index < 0 || this.index >= this.slideCount()) return null;
    const doc = this.rustDoc();
    if (!doc) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let boxes;
    try {
      boxes = doc.links(this.index, fit.scale, fit.ox, fit.oy);
    } catch {
      boxes = [];
    }
    if (_UniversalSlidesViewerElement.tsStrict()) return this.hitModelBoxes(boxes, x, y);
    const dpr = window.devicePixelRatio || 1;
    const area = this.linkAreas.length ? this.rustModLoaded?.hitLinkArea(this.linkAreas, x * dpr, y * dpr) ?? null : null;
    if (area?.target) return this.linkHit(area.target);
    const clicks = boxes.filter((b) => b.source === "shape");
    if (area) {
      const own = clicks.find((b) => b.shape === area.shape);
      return own ? this.linkHit(own.target) : null;
    }
    for (let k = clicks.length - 1; k >= 0; k--) {
      const b = clicks[k];
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const hit = this.linkHit(b.target);
      if (hit) return hit;
    }
    return null;
  }
  /**
   * The TS-parity hit-test (`tsStrict`): the read model's boxes (the run's address, the shape's click and the jumps), from the
   * top shape down, the run's address first in a shape — the frozen 0.9.2 viewer's shape-wide rule.
   */
  hitModelBoxes(boxes, x, y) {
    let hit = null;
    for (let k = boxes.length - 1; k >= 0; k--) {
      const b = boxes[k];
      if (hit && b.shape !== hit.shape) break;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const t = b.target;
      if ("show" in t && (t.show === "lastViewed" || t.show === "end" && !this.show)) continue;
      hit = b;
    }
    return hit ? this.linkHit(hit.target) : null;
  }
  /** A link target the viewer follows: an address, a slide (-1: one the viewer does not show), or a show jump that means something here. */
  linkHit(t) {
    if ("url" in t) return { url: t.url };
    if ("slide" in t) return { slide: t.slide };
    if (t.show === "lastViewed" || t.show === "end" && !this.show) return null;
    return { show: t.show };
  }
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 800, h = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }
  /** The fit of the slide in the canvas (origin + EMU→px scale). On the stage (presentation/playback) the slide touches the edges. */
  fit() {
    const z = this.slideSize();
    if (!z) return null;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const margin = this.auto || this.show || this.controlsBuiltIn() ? 0 : 16;
    const aw = W - margin * 2, ah = H - margin * 2;
    if (aw <= 0 || ah <= 0) return null;
    const scale = Math.min(aw / z.w, ah / z.h);
    const sw = z.w * scale, sh = z.h * scale;
    return { ox: (W - sw) / 2, oy: (H - sh) / 2, scale, sw, sh };
  }
  paint() {
    this.paintFrame();
    this.controls?.sync();
    this.a11y?.show(this.slideCount(), this.index, (i) => this.a11yShapes(i), true);
  }
  /** The shapes of slide `i` for the accessible text (the engine's read model). */
  a11yShapes(i) {
    try {
      return this.rustDoc()?.outline(i);
    } catch {
      return void 0;
    }
  }
  /** The file name (from `src`), for the screen reader and the download. */
  fileName() {
    const src = this.getAttribute("src");
    try {
      return src ? decodeURIComponent(src.split(/[?#]/)[0].split("/").pop() ?? "") || null : null;
    } catch {
      return null;
    }
  }
  paintFrame() {
    this.linkAreas = [];
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    if (this.auto) {
      this.paintPlayback(ctx);
      return;
    }
    if (this.show) {
      this.paintShow(ctx);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (this.controlsBuiltIn()) ctx.clearRect(0, 0, W, H);
    else {
      ctx.fillStyle = this.deskColor();
      ctx.fillRect(0, 0, W, H);
    }
    const fit = this.fit();
    if (!fit || this.index < 0 || this.index >= this.slideCount()) {
      if (!this.errorKind) {
        ctx.fillStyle = "#bbb";
        ctx.font = "14px Segoe UI, Arial";
        ctx.fillText(pickLabels(this, TEXT).empty, 20, 30);
      }
      this.badge.textContent = "";
      return;
    }
    this.paintStill(ctx, this.index, fit.scale, fit.ox, fit.oy, this.suppressTextIdx(), this.linkAreas);
    if (!this.controlsBuiltIn()) {
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(fit.ox + 0.5, fit.oy + 0.5, fit.sw - 1, fit.sh - 1);
    }
    this.badge.textContent = `${this.index + 1} / ${this.slideCount()}`;
  }
};
customElements.define("universal-slides-viewer", UniversalSlidesViewerElement);

// demo/main.ts
var pv = document.getElementById("pv");
var $ = (id) => document.getElementById(id);
var fileInput = $("file");
var samples = $("samples");
var thumbs = $("thumbs");
var statusEl = $("status");
var playBtn = $("play");
var fileName = "";
var playing = false;
var openSeq = 0;
function setStatus(msg, error = false) {
  statusEl.textContent = msg;
  statusEl.className = error ? "error" : "";
}
async function openBytes(bytes, name) {
  const t0 = performance.now();
  const legacy = bytes[0] === 208 && bytes[1] === 207;
  let failure = null;
  const onError = (e) => {
    failure ??= e.detail?.error ?? "engine error";
  };
  pv.addEventListener("us-engine-error", onError);
  try {
    pv.loadPptx(bytes);
    await pv.rustReady();
  } catch (e) {
    failure = e;
  } finally {
    pv.removeEventListener("us-engine-error", onError);
  }
  if (failure) {
    setStatus(`"${name}" n\xE3o abriu: ${failure instanceof Error ? failure.message : String(failure)}`, true);
    console.error(failure);
    return;
  }
  fileName = name;
  if (playing) endPlay("");
  document.title = `${name} \u2014 Viewer`;
  $("fileName").textContent = name;
  $("empty").style.display = "none";
  const n = pv.getSlideCount();
  setStatus(`"${name}": ${n} slide${n === 1 ? "" : "s"}${legacy ? " (.ppt convertido)" : ""} em ${Math.round(performance.now() - t0)} ms`);
  for (const id of ["prev", "next", "play", "full"]) $(id).disabled = n === 0;
  buildThumbs();
  updateNav();
  void pv.fontsReady().then(paintThumbs);
}
async function openFile(file) {
  const seq = ++openSeq;
  setStatus(`Abrindo "${file.name}"\u2026`);
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (e) {
    if (seq === openSeq) setStatus(`"${file.name}" n\xE3o p\xF4de ser lido: ${e instanceof Error ? e.message : String(e)}`, true);
    return;
  }
  if (seq === openSeq) void openBytes(bytes, file.name);
}
$("open").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const f = fileInput.files?.[0];
  if (f) void openFile(f);
  fileInput.value = "";
});
var dragDepth = 0;
document.addEventListener("dragenter", (e) => {
  if (e.dataTransfer?.types.includes("Files")) {
    dragDepth++;
    document.body.classList.add("dragging");
  }
});
document.addEventListener("dragleave", () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    document.body.classList.remove("dragging");
  }
});
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove("dragging");
  const f = e.dataTransfer?.files[0];
  if (f) void openFile(f);
});
void fetch("./samples.json").then((r) => r.ok ? r.json() : []).then((list) => {
  for (const s of list) samples.add(new Option(s.name, s.url));
}).catch(() => {
  samples.style.display = "none";
});
samples.addEventListener("change", async () => {
  const url = samples.value;
  const name = samples.selectedOptions[0]?.text ?? url;
  samples.value = "";
  if (!url) return;
  const seq = ++openSeq;
  setStatus(`Baixando "${name}"\u2026`);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (seq === openSeq) void openBytes(bytes, name.split("/").pop());
  } catch (e) {
    if (seq === openSeq) setStatus(`"${name}" n\xE3o baixou: ${e instanceof Error ? e.message : String(e)}`, true);
  }
});
var thumbCanvases = [];
function buildThumbs() {
  thumbs.replaceChildren();
  const probe = document.createElement("canvas");
  const ratio = pv.renderSlideToCanvas(0, probe, 160) ? `${probe.width} / ${probe.height}` : "16 / 9";
  thumbCanvases = [];
  for (let i = 0; i < pv.getSlideCount(); i++) {
    const item = document.createElement("div");
    item.className = "thumb";
    item.title = `Slide ${i + 1}`;
    const num = document.createElement("span");
    num.textContent = String(i + 1);
    const cv = document.createElement("canvas");
    cv.style.aspectRatio = ratio;
    item.append(num, cv);
    item.addEventListener("click", () => {
      pv.selectSlide(i);
      updateNav();
    });
    thumbs.appendChild(item);
    thumbCanvases.push(cv);
  }
  paintThumbs();
}
var thumbRaf = 0;
function paintThumbs() {
  if (thumbRaf) return;
  thumbRaf = requestAnimationFrame(() => {
    thumbRaf = 0;
    thumbCanvases.forEach((cv, i) => pv.renderThumbnail(i, cv));
  });
}
pv.addEventListener("us-image", paintThumbs);
document.fonts?.addEventListener?.("loadingdone", paintThumbs);
function updateNav() {
  const n = pv.getSlideCount(), i = pv.getSlideIndex();
  $("counter").textContent = n ? `${i + 1} / ${n}` : "\u2013";
  $("prev").disabled = !n || i === 0;
  $("next").disabled = !n || i >= n - 1;
  thumbs.querySelectorAll(".thumb").forEach((el, k) => el.classList.toggle("current", k === i));
  thumbs.children[i]?.scrollIntoView({ block: "nearest" });
}
pv.addEventListener("us-slide", updateNav);
$("prev").addEventListener("click", () => {
  pv.prev();
  updateNav();
});
$("next").addEventListener("click", () => {
  pv.next();
  updateNav();
});
function present(from) {
  if (!pv.getSlideCount()) return;
  if (playing) {
    pv.stopPlayback();
    endPlay("Reprodu\xE7\xE3o parada");
  }
  pv.present(from, {
    useTimings: $("useTimings").checked,
    loop: $("loop").checked
  });
}
function presentStatus(d) {
  const passos = d.steps ? ` \xB7 passo ${d.step ?? 0}/${d.steps}` : "";
  setStatus(`"${fileName}" \xB7 apresentando slide ${d.index + 1}${passos} \u2014 clique/\u2192 avan\xE7a, \u2190 volta, Esc sai`);
}
$("full").addEventListener("click", () => present(pv.getSlideIndex()));
pv.addEventListener("us-slide", (e) => {
  if (pv.isPresenting()) presentStatus(e.detail);
});
pv.addEventListener("us-step", (e) => presentStatus(e.detail));
pv.addEventListener("us-present-end", () => {
  setStatus("Apresenta\xE7\xE3o encerrada");
  updateNav();
});
function togglePlay() {
  if (!pv.getSlideCount()) return;
  if (playing) {
    pv.stopPlayback();
    return endPlay("Reprodu\xE7\xE3o parada");
  }
  const secs = Math.max(0.5, Number($("defaultSec").value) || 3);
  const tl = pv.play({
    from: pv.getSlideIndex(),
    loop: $("loop").checked,
    useTimings: $("useTimings").checked,
    defaultSlideMs: secs * 1e3
  });
  playing = true;
  playBtn.textContent = "\u25A0 Parar";
  const total = (tl.durationMs / 1e3).toFixed(1).replace(".", ",");
  const tick = () => {
    const t = pv.getPlaybackTime();
    if (t !== null) setStatus(`"${fileName}" \xB7 reproduzindo ${(t / 1e3).toFixed(1).replace(".", ",")} / ${total} s`);
  };
  tick();
  window.clearInterval(clock);
  clock = window.setInterval(tick, 200);
}
var clock = 0;
function endPlay(msg) {
  window.clearInterval(clock);
  playing = false;
  playBtn.textContent = "\u25B6 Reproduzir";
  if (msg) setStatus(msg);
  updateNav();
}
playBtn.addEventListener("click", togglePlay);
pv.addEventListener("us-playback-end", () => endPlay("Reprodu\xE7\xE3o terminou"));
pv.addEventListener("us-slide", () => {
  if (playing && !pv.isPlaying()) endPlay("Reprodu\xE7\xE3o parada");
});
document.addEventListener("keydown", (e) => {
  const t = e.target;
  if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement) return;
  const k = e.key.toLowerCase();
  if (pv.isPresenting()) {
    if (k === "f5") e.preventDefault();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === "f5") {
    present(e.shiftKey ? pv.getSlideIndex() : "start");
    e.preventDefault();
    return;
  }
  if (k === "f") {
    present(pv.getSlideIndex());
    e.preventDefault();
    return;
  }
  if (k === "p") {
    togglePlay();
    e.preventDefault();
    return;
  }
  if (k === "escape" && playing) {
    pv.stopPlayback();
    endPlay("Reprodu\xE7\xE3o parada");
    return;
  }
  if (t === pv) {
    queueMicrotask(updateNav);
    return;
  }
  if (k === "arrowright" || k === "pagedown" || k === " ") {
    pv.next();
    updateNav();
    e.preventDefault();
  } else if (k === "arrowleft" || k === "pageup") {
    pv.prev();
    updateNav();
    e.preventDefault();
  } else if (k === "home") {
    pv.selectSlide(0);
    updateNav();
    e.preventDefault();
  } else if (k === "end") {
    pv.selectSlide(pv.getSlideCount() - 1);
    updateNav();
    e.preventDefault();
  }
});
