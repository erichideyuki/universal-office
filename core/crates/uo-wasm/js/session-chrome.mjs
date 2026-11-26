// Wave B (W3) of the Rust-only plan (record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as
// built)"): the JS side of src/session/shell_chrome.rs — the engine math of the `<universal-write>` bars' galleries, previews
// and dialogs (list labels, Fill Effects swatches, shape outlines, picture adjustments, effect thumbnails, DrawingML colours,
// the image header, the `.odt` sniff and two data tables). Re-exported by session.mjs; the editor's chrome kit
// (`write/packages/editor/src/rust-chrome-kit.ts`) is its only user. Every answer equals the TS helper's of the same name
// (tests/write_chrome_helpers.test.mjs).
//
//   const k = bindChrome(instance.exports, uo);      // uo = bindWrite(...)
//   k.formatNumber(3, 'upperRoman', 'pt-BR');        // 'III'
//
// A status other than 0/1 or a trap throws `SessionError`.

import { decodePage, newTables } from './gen/render.ts';
import { PaintCaches } from './paint.ts';
import { paintPicture } from './picture.ts';
import { SessionError } from './session.mjs';

const enc = new TextEncoder();
const dec = new TextDecoder();

/** UTF-16LE bytes → string (chunked: no spread limit) */
function utf16(d) {
  const n = d.length >> 1;
  let s = '';
  for (let i = 0; i < n; i += 4096) {
    const u = new Uint16Array(Math.min(4096, n - i));
    for (let k = 0; k < u.length; k++) u[k] = d[(i + k) * 2] | (d[(i + k) * 2 + 1] << 8);
    s += String.fromCharCode.apply(null, u);
  }
  return s;
}

export function bindChrome(w, uo) {
  const { Buf, put, RenderView, rasters } = uo.render;
  const call = (what, f) => {
    try {
      return f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw new SessionError('trap', e.message, what);
      throw e;
    }
  };
  /** `{ status, data }` of a Buf: data for 0, null for 1, a SessionError otherwise */
  const take = (what, f) => {
    const { status, data } = new Buf(call(what, f)).take();
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec.decode(data), what);
    return data;
  };
  const bytes = (b) => (b.length === 0 ? [0, 0] : [put(b), b.length]);
  const text = (s) => bytes(enc.encode(s ?? ''));
  const pixels = (d) => bytes(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
  let shapeStyles = null;
  let patternNames = null;
  // the effect thumbnails' picture layers (one view per thumbnail: the TS caches on its module-level image object, by the
  // same key; a cache never changes a pixel)
  const caches = new PaintCaches({ pictureImages: 4, picturePerImage: 4 });

  return {
    /** `formatNumber(n, fmt, lang)` of docx-layout */
    formatNumber(n, fmt, lang) {
      const d = take('formatNumber', () => w.uo_shell_format_number(n, fmt === undefined ? 0 : 1, ...text(fmt ?? ''), ...text(lang)));
      return d ? utf16(d) : '';
    },
    /** `gradientTileRgba(f, w, h)` of docx-layout (screen) */
    gradientTile(f, width, height) {
      return take('gradientTile', () => w.uo_shell_gradient_tile(...text(JSON.stringify(f)), width >>> 0, height >>> 0));
    },
    /** `patternRgba({ c1: fg, c2: bg, pattern: patternRows(prst) ?? [] })` (8 × 8 RGBA) */
    patternTile(prst, fg, bg) {
      return take('patternTile', () => w.uo_shell_pattern_tile(...text(prst), ...text(fg), ...text(bg)));
    },
    /** `resolveColor2(color2, color1)` of docx-core */
    resolveColor2(c2, c1) {
      return utf16(take('resolveColor2', () => w.uo_shell_resolve_color2(c2 === undefined ? 0 : 1, ...text(c2 ?? ''), ...text(c1))) ?? new Uint8Array(0));
    },
    /** `oneColorGradientColor2(degree)` of docx-core */
    oneColorGradientColor2(degree) {
      return utf16(take('oneColorGradientColor2', () => w.uo_shell_one_color_gradient_color2(degree)) ?? new Uint8Array(0));
    },
    /** `presetOutline(prst, w, h)` of drawingml: `{ subs, fill, stroke }` */
    presetOutline(prst, width, height) {
      const d = take('presetOutline', () => w.uo_shell_preset_outline(prst === undefined ? 0 : 1, ...text(prst ?? ''), width, height));
      const v = new Float64Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      let i = 0;
      const n = v[i++];
      const subs = [], fill = [], stroke = [];
      for (let s = 0; s < n; s++) {
        fill.push(v[i++] === 1);
        stroke.push(v[i++] === 1);
        const m = v[i++];
        const sub = [];
        for (let k = 0; k < m; k++) {
          const c = v[i++];
          if (c === 0) sub.push({ c: 'M', x: v[i++], y: v[i++] });
          else if (c === 1) sub.push({ c: 'L', x: v[i++], y: v[i++] });
          else if (c === 2) sub.push({ c: 'C', x1: v[i++], y1: v[i++], x2: v[i++], y2: v[i++], x: v[i++], y: v[i++] });
          else if (c === 3) sub.push({ c: 'Q', x1: v[i++], y1: v[i++], x: v[i++], y: v[i++] });
          else if (c === 4) sub.push({ c: 'E', cx: v[i++], cy: v[i++], rx: v[i++], ry: v[i++], a0: v[i++], a1: v[i++], ccw: v[i++] === 1 });
          else sub.push({ c: 'Z' });
        }
        subs.push(sub);
      }
      return { subs, fill, stroke };
    },
    /** the picture adjustments over RGBA pixels, in place: 'saturation' (a), 'temperature' (a), 'brightContrast' (a, b),
     *  'sharpen' (a) — `adjustSaturation`… of drawingml */
    adjust(kind, d, width, height, a, b = 0) {
      const k = ['saturation', 'temperature', 'brightContrast', 'sharpen'].indexOf(kind);
      const out = take('adjust', () => w.uo_shell_adjust(k < 0 ? 99 : k, ...pixels(d), width >>> 0, height >>> 0, a, b));
      d.set(out);
    },
    /** `applyBlipFx(d, fx, { colors })` of docx-layout for a Recolor preset (`{ recolor: id }`) or a transparency
     *  (`{ alphaModFix }`), in place; false for an unknown preset (nothing applied) */
    blipPreview(fx, colors, d) {
      const out = take('blipPreview', () => w.uo_shell_blip_preview(...text(JSON.stringify({ ...fx, colors })), ...pixels(d)));
      if (!out) return false;
      d.set(out);
      return true;
    },
    /** the element's `resolveDmlColor(c)` with the theme colours `colors` (`documentThemeColors()`) */
    resolveDmlColor(c, colors) {
      const d = take('resolveDmlColor', () => w.uo_shell_resolve_dml_color(...text(JSON.stringify({ color: c, colors }))));
      return d ? utf16(d) : undefined;
    },
    /** `paintPicture(ctx, { t: 'image', x, y, w, h, pic }, bmp)` of docx-layout (an effect thumbnail; `ctx` in twips) */
    paintPicturePreview(ctx, it, bmp) {
      const ptr = call('picturePreview', () => w.uo_shell_picture_preview(...text(JSON.stringify(it))));
      if (!ptr) return false;
      const view = new RenderView(ptr);
      try {
        const tables = newTables();
        const page = decodePage(take('picturePreview', () => w.uo_render_encode_page(view.ptr, 0)), tables);
        const item = page.items[0];
        if (!item || item.t !== 'image') return false;
        paintPicture(ctx, { page, tables, index: 0, rasters: rasters(view.paint), owner: view }, 0, item, bmp, caches);
        return true;
      } finally {
        view.free();
      }
    },
    /** `imagePixelInfo(bytes)` of docx-layout */
    imagePixelInfo(b) {
      const d = take('imagePixelInfo', () => w.uo_shell_image_pixel_info(...bytes(b)));
      if (!d) return null;
      const v = new Float64Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      return { w: v[0], h: v[1], dpi: v[2] };
    },
    /** `isOdt(bytes)` of docx-core */
    isOdt(b) {
      return call('isOdt', () => w.uo_shell_is_odt(...bytes(b))) === 1;
    },
    /** `SHAPE_STYLE_PRESETS` of drawingml (`[spPr, style][]`, gallery order) */
    shapeStylePresets() {
      return (shapeStyles ??= Object.freeze(JSON.parse(dec.decode(take('chromeData', () => w.uo_shell_chrome_data(0)))).map((p) => Object.freeze(p))));
    },
    /** `new SfntFont(bytes).glyphId(cp)` per code point (the shell's font registry: shell-font.ts); null for bytes the parser refuses */
    glyphIds(b, cps) {
      const c = new Uint8Array(cps.length * 4);
      const dv = new DataView(c.buffer);
      cps.forEach((cp, i) => dv.setUint32(i * 4, cp >>> 0, true));
      const d = take('glyphIds', () => w.uo_shell_glyph_ids(...bytes(b), ...bytes(c)));
      if (!d) return null;
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
      return Array.from({ length: d.byteLength >> 2 }, (_, i) => v.getUint32(i * 4, true));
    },
    /** `readStyleSheet(xml)` of docx-core (the TS object, from its JSON) */
    readStyleSheet(xml) {
      return JSON.parse(dec.decode(take('readStyleSheet', () => w.uo_shell_read_style_sheet(...text(xml)))));
    },
    /** `patchTableStyleXml(xml, cond, f)` of docx-core */
    patchTableStyleXml(xml, cond, f) {
      return dec.decode(take('patchTableStyleXml', () => w.uo_shell_table_style_edit(0, ...text(JSON.stringify({ xml, cond, f })))));
    },
    /** `retitleTableStyleXml(xml, h)` of docx-core */
    retitleTableStyleXml(xml, h) {
      return dec.decode(take('retitleTableStyleXml', () => w.uo_shell_table_style_edit(1, ...text(JSON.stringify({ xml, h })))));
    },
    /** `Object.keys(PRESET_PATTERNS)` of drawingml */
    presetPatternNames() {
      return (patternNames ??= Object.freeze(JSON.parse(dec.decode(take('chromeData', () => w.uo_shell_chrome_data(1))))));
    },
  };
}
