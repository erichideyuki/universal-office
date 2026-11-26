//! The chrome helpers of `<universal-write engine="rust">` (wave B, W3; record `core/docs/modules/uo-bindings.md` "Write
//! editor chrome without the TS engine (as built)"): the engine math the bars' galleries, previews and dialogs drew with the
//! TS engine's helpers, answered by the Rust ports the session module already links. Each export is the named TS helper over
//! its inputs, nothing more (the browser compositing stays in the shell):
//!
//! | Export | TS helper | Rust |
//! |---|---|---|
//! | `uo_shell_format_number` | docx-layout `formatNumber(n, fmt, lang)` (list labels) | uo-docx `word::numbering::format_number` |
//! | `uo_shell_gradient_tile` | docx-layout `gradientTileRgba(f, w, h)` (Fill Effects swatches) | uo-render `page_fill::gradient_tile_rgba` |
//! | `uo_shell_pattern_tile` | docx-layout `patternRgba({ c1, c2, pattern: patternRows(prst) ?? [] })` | uo-drawingml `pattern_rows` + uo-render `pattern_rgba` |
//! | `uo_shell_resolve_color2`, `uo_shell_one_color_gradient_color2` | docx-core `resolveColor2`, `oneColorGradientColor2` | uo-docx-layout `resolve_color2`, uo-docx `one_color_gradient_color2` |
//! | `uo_shell_preset_outline` | drawingml `presetOutline(prst, w, h)` (shape thumbnails) | uo-drawingml `preset_outline` |
//! | `uo_shell_adjust` | drawingml `adjustSaturation`/`adjustTemperature`/`adjustBrightnessContrast`/`adjustSharpen` | uo-drawingml `adjust_*` |
//! | `uo_shell_blip_preview` | docx-layout `applyBlipFx(d, fx, theme)` of a Recolor preset or a transparency | uo-docx `recolor_preset`, `blip_fx_image_effects`, uo-drawingml `apply_*` |
//! | `uo_shell_resolve_dml_color` | the element's `resolveDmlColor(c)` (`resolveDrawingColor(dmlColorSpec(c).spec, theme)`) | uo-docx-layout `dml_color_spec`, `resolve_color_str` |
//! | `uo_shell_picture_preview` | docx-layout `paintPicture` of an effect thumbnail: the view of ONE image item with the look (JS paints it with `js/picture.ts`) | a `RenderView` |
//! | `uo_shell_image_pixel_info` | docx-layout `imagePixelInfo(bytes)` | uo-docx-layout `image_pixel_info` |
//! | `uo_shell_is_odt` | docx-core `isOdt(bytes)` | uo-docx `odf::is_odt` |
//! | `uo_shell_chrome_data` | drawingml `SHAPE_STYLE_PRESETS` (0) and `Object.keys(PRESET_PATTERNS)` (1), as JSON | uo-docx `SHAPE_STYLE_PRESETS`, uo-drawingml `preset_patterns` |
//!
//! Conventions as the other shell exports: input buffers come from `uo_alloc_bytes` and are consumed; strings are UTF-8 in
//! and UTF-16LE out where the TS answer is a string the JS compares; `UoBuf` statuses 0 ok, 1 none, 5 bad argument.

use uo_docx::js::{JsNumber, JsRecord, JsonValue};
use uo_docx::model::formatting::Theme;
use uo_docx::model::picture::{PicBlipFx, PicColor};
use uo_render::paint::PaintLimits;
use uo_render::paint::page_fill::{gradient_tile_rgba, pattern_rgba};
use uo_render::types::{self as t, PageFill, PageFillKind};
use uo_render::{ItemList, OptF64, Page, RenderView, Resources, SymbolTable};

use super::handle::BAD_ARGUMENT;
use crate::render::{NONE, OK, UoBuf, UoRenderView, adopt_view, buf, take_bytes};

fn text(ptr: *mut u8, len: usize) -> String {
    // SAFETY: every caller passes its export's input buffer (from `uo_alloc_bytes`), consumed here.
    String::from_utf8_lossy(&unsafe { take_bytes(ptr, len) }).into_owned()
}

fn utf16_buf(units: &[u16]) -> *mut UoBuf {
    let mut out = Vec::with_capacity(units.len() * 2);
    for u in units {
        out.extend_from_slice(&u.to_le_bytes());
    }
    buf(OK, out)
}

fn field<'a>(v: &'a JsonValue, k: &str) -> Option<&'a JsonValue> {
    match v {
        JsonValue::Object(o) => o.get(k),
        _ => None,
    }
}

fn num(v: &JsonValue, k: &str) -> Option<f64> {
    match field(v, k) {
        Some(JsonValue::Num(n)) => Some(*n),
        _ => None,
    }
}

fn string(v: &JsonValue, k: &str) -> Option<String> {
    match field(v, k) {
        Some(JsonValue::Str(s)) => Some(s.to_string_lossy()),
        _ => None,
    }
}

fn parse(s: &str) -> Option<JsonValue> {
    uo_docx::read::json_parse::parse(s)
}

// ───────────────────────── list labels ─────────────────────────

/// `formatNumber(n, fmt, lang)` (docx-layout numbering.ts:41): the label text, UTF-16LE. `has_fmt` 0 = `fmt` undefined.
///
/// # Safety
/// `(fmt, fmt_len)` and `(lang, lang_len)` buffers of `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_format_number(
    n: f64,
    has_fmt: u32,
    fmt: *mut u8,
    fmt_len: usize,
    lang: *mut u8,
    lang_len: usize,
) -> *mut UoBuf {
    let fmt = text(fmt, fmt_len);
    let lang = text(lang, lang_len);
    let mut cap = uo_docx::word::numbering::TextCap::default();
    let out = uo_docx::word::numbering::format_number(n, (has_fmt != 0).then_some(fmt.as_str()), &lang, &mut cap);
    utf16_buf(out.units())
}

// ───────────────────────── Page Color › Fill Effects ─────────────────────────

fn fill_kind(s: &str) -> Option<PageFillKind> {
    Some(match s {
        "gradient" => PageFillKind::Gradient,
        "gradientRadial" => PageFillKind::GradientRadial,
        "pattern" => PageFillKind::Pattern,
        "frame" => PageFillKind::Frame,
        "tile" => PageFillKind::Tile,
        _ => return None,
    })
}

/// A `PageFillPaint` of the TS (`{ type, c1, c2, angle, focus, stops?, focusPosition?, gradientCenter?, pattern? }`) as the
/// Rust `PageFill` (no image: the dialog's swatches have none).
fn page_fill_of(v: &JsonValue, syms: &mut SymbolTable) -> Option<PageFill> {
    let kind = fill_kind(&string(v, "type")?)?;
    let c1 = syms.intern_str(&string(v, "c1").unwrap_or_default())?;
    let c2 = syms.intern_str(&string(v, "c2").unwrap_or_default())?;
    let stops = match field(v, "stops") {
        Some(JsonValue::Array(a)) => {
            let mut out = Vec::with_capacity(a.len());
            for s in a {
                let color = syms.intern_str(&string(s, "color").unwrap_or_default())?;
                out.push(t::GradStop { pos: num(s, "pos").unwrap_or(f64::NAN), color });
            }
            Some(out)
        }
        _ => None,
    };
    let focus_position = match field(v, "focusPosition") {
        Some(JsonValue::Array(a)) => match (a.first(), a.get(1)) {
            (Some(JsonValue::Num(x)), Some(JsonValue::Num(y))) => Some([*x, *y]),
            _ => None,
        },
        _ => None,
    };
    let pattern = match field(v, "pattern") {
        Some(JsonValue::Array(a)) => Some(a.iter().map(|x| if let JsonValue::Num(n) = x { *n } else { f64::NAN }).collect()),
        _ => None,
    };
    Some(PageFill {
        kind,
        c1,
        c2,
        stops,
        angle: num(v, "angle").unwrap_or(0.0),
        focus: num(v, "focus").unwrap_or(0.0),
        focus_position,
        gradient_center: matches!(field(v, "gradientCenter"), Some(JsonValue::Bool(true))),
        image: None,
        image_px: None,
        pattern,
    })
}

/// `gradientTileRgba(f, w, h)` (page-fill.ts:121, screen): the RGBA tile; `f` a `PageFillPaint` as JSON.
///
/// # Safety
/// `(ptr, len)` a buffer of `uo_alloc_bytes(len)` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_gradient_tile(ptr: *mut u8, len: usize, w: u32, h: u32) -> *mut UoBuf {
    let s = text(ptr, len);
    let mut syms = SymbolTable::new();
    let Some(f) = parse(&s).and_then(|v| page_fill_of(&v, &mut syms)) else { return buf(BAD_ARGUMENT, b"fill".to_vec()) };
    let (Ok(w), Ok(h)) = (usize::try_from(w), usize::try_from(h)) else { return buf(BAD_ARGUMENT, Vec::new()) };
    match gradient_tile_rgba(&f, &syms, w, h, false, &PaintLimits::default()) {
        Ok(rgba) => buf(OK, rgba),
        Err(_) => buf(BAD_ARGUMENT, b"limit".to_vec()),
    }
}

/// `patternRgba({ type: 'pattern', c1: fg, c2: bg, angle: 0, focus: 0, pattern: patternRows(prst) ?? [] })` (the Fill
/// Effects › Pattern swatches): the 8 × 8 RGBA tile.
///
/// # Safety
/// The three buffers from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_pattern_tile(
    prst: *mut u8,
    prst_len: usize,
    fg: *mut u8,
    fg_len: usize,
    bg: *mut u8,
    bg_len: usize,
) -> *mut UoBuf {
    let prst = text(prst, prst_len);
    let (fg, bg) = (text(fg, fg_len), text(bg, bg_len));
    let mut syms = SymbolTable::new();
    let (Some(c1), Some(c2)) = (syms.intern_str(&fg), syms.intern_str(&bg)) else { return buf(BAD_ARGUMENT, Vec::new()) };
    let rows = uo_drawingml::pattern_rows(&prst).map_or_else(Vec::new, |r| r.iter().map(|b| f64::from(*b)).collect());
    let f = PageFill {
        kind: PageFillKind::Pattern,
        c1,
        c2,
        stops: None,
        angle: 0.0,
        focus: 0.0,
        focus_position: None,
        gradient_center: false,
        image: None,
        image_px: None,
        pattern: Some(rows),
    };
    buf(OK, pattern_rgba(&f, &syms))
}

/// `resolveColor2(color2, color1)` (docx-core page-background.ts): RRGGBB, UTF-16LE. `has2` 0 = `color2` undefined.
///
/// # Safety
/// The two buffers from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_resolve_color2(has2: u32, c2: *mut u8, c2_len: usize, c1: *mut u8, c1_len: usize) -> *mut UoBuf {
    let c2 = text(c2, c2_len);
    let c1: Vec<u16> = text(c1, c1_len).encode_utf16().collect();
    utf16_buf(&uo_docx_layout::drawing::resolve_color2((has2 != 0).then_some(c2.as_str()), &c1))
}

/// `oneColorGradientColor2(degree)` (docx-core page-background.ts): the VML `color2`, UTF-16LE.
#[unsafe(no_mangle)]
pub extern "C" fn uo_shell_one_color_gradient_color2(degree: f64) -> *mut UoBuf {
    let s = uo_docx::write::emit::background::one_color_gradient_color2(degree);
    utf16_buf(&s.encode_utf16().collect::<Vec<u16>>())
}

// ───────────────────────── shapes and pictures ─────────────────────────

/// `presetOutline(prst, w, h)` (drawingml outline.ts:23) as f64s: the subpath count, then per subpath `fill` (0/1),
/// `stroke` (0/1), the segment count and the segments (`code` 0 M x y, 1 L x y, 2 C x1 y1 x2 y2 x y, 3 Q x1 y1 x y,
/// 4 E cx cy rx ry a0 a1 ccw, 5 Z).
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed); `has_prst` 0 = `prst` undefined.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_preset_outline(has_prst: u32, ptr: *mut u8, len: usize, w: f64, h: f64) -> *mut UoBuf {
    use uo_drawingml::PathSeg as S;
    let prst = text(ptr, len);
    let o = uo_drawingml::preset_outline((has_prst != 0).then_some(prst.as_str()), w, h, None);
    let mut v: Vec<f64> = Vec::new();
    let n = o.subs.len();
    v.push(n as f64);
    for (i, sub) in o.subs.iter().enumerate() {
        v.push(if o.fill.get(i).copied().unwrap_or(false) { 1.0 } else { 0.0 });
        v.push(if o.stroke.get(i).copied().unwrap_or(false) { 1.0 } else { 0.0 });
        v.push(sub.len() as f64);
        for g in sub {
            match *g {
                S::M { x, y } => v.extend_from_slice(&[0.0, x, y]),
                S::L { x, y } => v.extend_from_slice(&[1.0, x, y]),
                S::C { x1, y1, x2, y2, x, y } => v.extend_from_slice(&[2.0, x1, y1, x2, y2, x, y]),
                S::Q { x1, y1, x, y } => v.extend_from_slice(&[3.0, x1, y1, x, y]),
                S::E { cx, cy, rx, ry, a0, a1, ccw } => v.extend_from_slice(&[4.0, cx, cy, rx, ry, a0, a1, if ccw { 1.0 } else { 0.0 }]),
                S::Z => v.push(5.0),
            }
        }
    }
    let mut out = Vec::with_capacity(v.len() * 8);
    for x in v {
        out.extend_from_slice(&x.to_le_bytes());
    }
    buf(OK, out)
}

/// The picture-adjust thumbnails (Corrections, Color): `kind` 0 `adjustSaturation(d, a)`, 1 `adjustTemperature(d, a)`,
/// 2 `adjustBrightnessContrast(d, a, b)`, 3 `adjustSharpen(d, w, h, a)` over RGBA pixels (consumed), answered adjusted.
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_adjust(kind: u32, ptr: *mut u8, len: usize, w: u32, h: u32, a: f64, b: f64) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer; consumed here.
    let mut d = unsafe { take_bytes(ptr, len) };
    match kind {
        0 => uo_drawingml::adjust_saturation(&mut d, a),
        1 => uo_drawingml::adjust_temperature(&mut d, a),
        2 => uo_drawingml::adjust_brightness_contrast(&mut d, a, b),
        3 => {
            if uo_drawingml::adjust_sharpen(&mut d, w, h, a, &uo_drawingml::Limits::default()).is_err() {
                return buf(BAD_ARGUMENT, b"limit".to_vec());
            }
        }
        _ => return buf(BAD_ARGUMENT, Vec::new()),
    }
    buf(OK, d)
}

/// A theme with the colours of `documentThemeColors()` (`{ major, minor, colors }`: the chrome's `docTheme`).
fn theme_of(colors: &JsonValue) -> Theme {
    let mut map = JsRecord::new();
    if let JsonValue::Object(o) = colors {
        for (k, v) in o.iter() {
            if let JsonValue::Str(s) = v {
                map.insert(k, s.to_string_lossy().into());
            }
        }
    }
    Theme { colors: map, ..Theme::default() }
}

/// A `DmlColor` (`{ kind, val, lastClr?, mods? }`) of the model.
fn pic_color_of(v: &JsonValue) -> Option<PicColor> {
    let mods = match field(v, "mods") {
        Some(JsonValue::Array(a)) => Some(
            a.iter()
                .filter_map(|m| match m {
                    JsonValue::Array(p) => match (p.first(), p.get(1)) {
                        (Some(JsonValue::Str(k)), Some(JsonValue::Num(n))) => Some((k.to_string_lossy().into(), JsNumber::from(*n))),
                        _ => None,
                    },
                    _ => None,
                })
                .collect(),
        ),
        _ => None,
    };
    Some(PicColor {
        kind: string(v, "kind")?.into(),
        val: string(v, "val")?.into(),
        last_clr: string(v, "lastClr").map(Into::into),
        mods,
        ..PicColor::default()
    })
}

/// `color(c, theme)` of docx-layout picture.ts (`pic_color` of uo-docx-layout): RRGGBB and alpha.
fn resolve_pic_color(c: &PicColor, theme: &Theme) -> Option<(String, f64)> {
    let (spec, alpha) = uo_docx_layout::drawing::dml_color_spec(c);
    uo_docx_layout::drawing::resolve_color_str(&spec, theme).map(|hex| (hex, alpha))
}

/// The element's `resolveDmlColor(c)`: `resolveDrawingColor(dmlColorSpec(c).spec, theme)` with the theme of
/// `documentThemeColors()`. JSON `{ color, colors }` in; RRGGBB (UTF-16LE) out, status 1 when it does not resolve.
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_resolve_dml_color(ptr: *mut u8, len: usize) -> *mut UoBuf {
    let s = text(ptr, len);
    let Some(v) = parse(&s) else { return buf(BAD_ARGUMENT, b"json".to_vec()) };
    let Some(c) = field(&v, "color").and_then(pic_color_of) else { return buf(BAD_ARGUMENT, b"color".to_vec()) };
    let theme = theme_of(field(&v, "colors").unwrap_or(&JsonValue::Null));
    let (spec, _) = uo_docx_layout::drawing::dml_color_spec(&c);
    match uo_docx_layout::drawing::resolve_color_str(&spec, &theme) {
        Some(hex) => utf16_buf(&hex.encode_utf16().collect::<Vec<u16>>()),
        None => buf(NONE, Vec::new()),
    }
}

/// `applyBlipFx(d, fx, theme)` (docx-layout picture.ts:97): `blipFxImageEffects` then `applyPictureAdjust(blipLook(fx,
/// theme))`.
fn apply_blip_fx(d: &mut [u8], fx: &PicBlipFx, theme: &Theme) {
    if let Some(e) = uo_docx::read::inline_objects::blip_fx_image_effects(fx) {
        // `{ ...effects }` of the model as the painters' `ImageEffects` (uo-docx-layout `effects_of`)
        let e = uo_drawingml::ImageEffects {
            gray: e.gray == Some(true),
            gain: e.gain.and_then(JsNumber::as_f64),
            bright: e.bright.and_then(JsNumber::as_f64),
            floor: e.floor == Some(true),
            bi_level: e.bi_level.and_then(JsNumber::as_f64),
        };
        uo_drawingml::apply_image_effects(d, &e);
    }
    let alpha = fx.alpha_mod_fix.map(JsNumber::to_number).filter(|a| *a < 100_000.0).map(|a| a / 100_000.0);
    let duotone = fx.duotone.as_deref().and_then(|(a, b)| Some((resolve_pic_color(a, theme)?.0, resolve_pic_color(b, theme)?.0)));
    let clr = fx.clr_change.as_deref().and_then(|cc| {
        let from = resolve_pic_color(&cc.from, theme)?;
        let to = resolve_pic_color(&cc.to, theme)?;
        Some((from.0, to.0, to.1))
    });
    uo_drawingml::apply_picture_adjust(
        d,
        &uo_drawingml::PictureAdjust {
            alpha,
            duotone: duotone.as_ref().map(|(a, b)| (a.as_str(), b.as_str())),
            clr_change: clr.as_ref().map(|(f, t, ta)| uo_drawingml::ClrChange { from: f.as_str(), to: t.as_str(), to_alpha: *ta }),
        },
    );
}

/// The Color and Transparency thumbnails: `applyBlipFx(d, fx, docTheme)` where `fx` is the Recolor preset `recolor` (JSON
/// `{ recolor: id, colors }`) or `{ alphaModFix }` (JSON `{ alphaModFix, colors }`), over RGBA pixels (consumed). Status 1:
/// an unknown preset (the TS draws the plain preview).
///
/// # Safety
/// The two buffers from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_blip_preview(json: *mut u8, json_len: usize, ptr: *mut u8, len: usize) -> *mut UoBuf {
    let s = text(json, json_len);
    // SAFETY: the caller guarantees the buffer; consumed here.
    let mut d = unsafe { take_bytes(ptr, len) };
    let Some(v) = parse(&s) else { return buf(BAD_ARGUMENT, b"json".to_vec()) };
    let theme = theme_of(field(&v, "colors").unwrap_or(&JsonValue::Null));
    let fx = match (string(&v, "recolor"), num(&v, "alphaModFix")) {
        (Some(id), _) => match uo_docx::session::ops::drawing::pure::recolor_preset(&id) {
            Some(fx) => fx,
            None => return buf(NONE, Vec::new()),
        },
        (None, Some(a)) => PicBlipFx { alpha_mod_fix: Some(JsNumber::from(a)), ..PicBlipFx::default() },
        _ => return buf(BAD_ARGUMENT, b"fx".to_vec()),
    };
    apply_blip_fx(&mut d, &fx, &theme);
    buf(OK, d)
}

fn shadow_of(v: &JsonValue, syms: &mut SymbolTable) -> Option<t::PicShadow> {
    let opt = |k: &str| num(v, k).map_or(OptF64::NONE, OptF64::some);
    Some(t::PicShadow {
        kind: if string(v, "kind").as_deref() == Some("inner") { t::ShadowKind::Inner } else { t::ShadowKind::Outer },
        color: syms.intern_str(&string(v, "color").unwrap_or_default())?,
        alpha: num(v, "alpha").unwrap_or(f64::NAN),
        blur_pt: num(v, "blurPt").unwrap_or(f64::NAN),
        dist_pt: num(v, "distPt").unwrap_or(f64::NAN),
        dir_deg: num(v, "dirDeg").unwrap_or(f64::NAN),
        sx: opt("sx"),
        sy: opt("sy"),
        kx_deg: opt("kxDeg"),
        ky_deg: opt("kyDeg"),
        algn: match string(v, "algn") {
            Some(a) => Some(syms.intern_str(&a)?),
            None => None,
        },
        rot_with_shape: matches!(field(v, "rotWithShape"), Some(JsonValue::Bool(true))),
    })
}

/// The effect thumbnails of Picture/Shape Effects (`effectThumb` of chrome-picture.ts): a view of ONE page with ONE image
/// item `{ x, y, w, h, pic }` (twips; `pic` a `PictureLook` with `shadow`, `reflection`, `glow` or `softEdgePt`, the kinds the
/// galleries draw) over a 32 × 24 px sample image. JS decodes the page and paints the item with the viewer's picture painter
/// (`js/picture.ts`, the port of the TS `paintPicture`) and the sample bitmap. Null for JSON that does not decode.
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_picture_preview(ptr: *mut u8, len: usize) -> *mut UoRenderView {
    let s = text(ptr, len);
    parse(&s).and_then(|v| picture_preview(&v)).map_or(std::ptr::null_mut(), adopt_view)
}

fn picture_preview(v: &JsonValue) -> Option<RenderView> {
    let mut res = Resources::new();
    let png = res.symbols.intern_str("png")?;
    let img = res.add_image(uo_render::ImageRes {
        bytes: std::sync::Arc::from(Vec::new()),
        ext: png,
        svg: None,
        effects: None,
        width_twips: 0.0,
        height_twips: 0.0,
        natural_px: Some((32, 24)),
    })?;
    let mut pic = t::PictureLook::default();
    let look = field(v, "pic");
    if let Some(l) = look {
        let syms = &mut res.symbols;
        if let Some(sh) = field(l, "shadow") {
            pic.shadow = Some(shadow_of(sh, syms)?);
        }
        if let Some(r) = field(l, "reflection") {
            pic.reflection = Some(t::PicReflection {
                blur_pt: num(r, "blurPt").unwrap_or(f64::NAN),
                st_a: num(r, "stA").unwrap_or(f64::NAN),
                st_pos: num(r, "stPos").unwrap_or(f64::NAN),
                end_a: num(r, "endA").unwrap_or(f64::NAN),
                end_pos: num(r, "endPos").unwrap_or(f64::NAN),
                dist_pt: num(r, "distPt").unwrap_or(f64::NAN),
                dir_deg: num(r, "dirDeg").unwrap_or(f64::NAN),
                sy: num(r, "sy").unwrap_or(f64::NAN),
                algn: match string(r, "algn") {
                    Some(a) => Some(syms.intern_str(&a)?),
                    None => None,
                },
                rot_with_shape: matches!(field(r, "rotWithShape"), Some(JsonValue::Bool(true))),
            });
        }
        if let Some(g) = field(l, "glow") {
            pic.glow = Some(t::PicGlow {
                color: syms.intern_str(&string(g, "color").unwrap_or_default())?,
                alpha: num(g, "alpha").unwrap_or(f64::NAN),
                rad_pt: num(g, "radPt").unwrap_or(f64::NAN),
            });
        }
        if let Some(se) = num(l, "softEdgePt") {
            pic.soft_edge_pt = OptF64::some(se);
        }
    }
    let mut list = ItemList::new();
    list.push_plain(t::Item::Image(Box::new(t::ImageItem {
        x: num(v, "x")?,
        y: num(v, "y")?,
        w: num(v, "w")?,
        h: num(v, "h")?,
        image: img,
        crop: None,
        rot: OptF64::NONE,
        flip_h: false,
        flip_v: false,
        pic: look.map(|_| Box::new(pic)),
    })));
    let page = Page { w: 1440.0, h: 1440.0, list, background: None, background_fill: None, background_show: false };
    Some(RenderView::new(0, res, vec![page]))
}

// ───────────────────────── files ─────────────────────────

/// `imagePixelInfo(bytes)` (docx-layout page-fill.ts:176): `[w, h, dpi]` as three f64s, status 1 for bytes that are not a
/// PNG/JPEG/GIF/BMP.
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_image_pixel_info(ptr: *mut u8, len: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer; consumed here.
    let b = unsafe { take_bytes(ptr, len) };
    match uo_docx_layout::drawing::image_pixel_info(&b) {
        Some(v) => buf(OK, v.iter().flat_map(|x| x.to_le_bytes()).collect()),
        None => buf(NONE, Vec::new()),
    }
}

/// `isOdt(bytes)` (docx-core odf): 1 for an `.odt` package, 0 otherwise.
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_is_odt(ptr: *mut u8, len: usize) -> u32 {
    // SAFETY: the caller guarantees the buffer; consumed here.
    let b = unsafe { take_bytes(ptr, len) };
    u32::from(uo_docx::odf::is_odt(&b, &uo_docx::DocxLimits::default()))
}

// ───────────────────────── data ─────────────────────────

/// The chrome's engine data as JSON: `kind` 0 `SHAPE_STYLE_PRESETS` (`[[spPr, style], …]`, gallery order), 1 the names of
/// `PRESET_PATTERNS` in the TS key order.
#[unsafe(no_mangle)]
pub extern "C" fn uo_shell_chrome_data(kind: u32) -> *mut UoBuf {
    use uo_jsnum::json::push_string;
    let mut out = String::from("[");
    match kind {
        0 => {
            for (i, p) in uo_docx::drawing::SHAPE_STYLE_PRESETS.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push('[');
                push_string(&mut out, p.sp_pr);
                out.push(',');
                push_string(&mut out, p.style);
                out.push(']');
            }
        }
        1 => {
            for (i, (name, _)) in uo_drawingml::preset_patterns().iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                push_string(&mut out, name);
            }
        }
        _ => return buf(BAD_ARGUMENT, Vec::new()),
    }
    out.push(']');
    buf(OK, out.into_bytes())
}

// ───────────────────────── the shell's font coverage ─────────────────────────

/// `new SfntFont(bytes).glyphId(cp)` for each code point (`cps`, u32 little-endian; consumed): the glyph ids as u32
/// little-endian, status 1 for bytes the font parser refuses (the TS constructor throws). The editor shell's font registry
/// under `engine="rust"` (`shell-font.ts`: `markerPreview` asks whether a font has a bullet's glyph) holds the bytes and
/// asks here, instead of the TS engine's sfnt parser.
///
/// # Safety
/// The two buffers from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_glyph_ids(ptr: *mut u8, len: usize, cps: *mut u8, cps_len: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffers; consumed here.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: as above.
    let cps = unsafe { take_bytes(cps, cps_len) };
    let Ok(face) = uo_fonts::Face::parse(std::sync::Arc::from(bytes), &uo_fonts::FontLimits::default()) else {
        return buf(NONE, Vec::new());
    };
    let out: Vec<u8> = cps.as_chunks::<4>().0.iter().flat_map(|c| face.glyph_id(u32::from_le_bytes(*c)).to_le_bytes()).collect();
    buf(OK, out)
}
