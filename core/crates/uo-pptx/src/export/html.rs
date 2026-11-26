//! `pptx/html.ts` of the converter: one `<section class="slide">` per slide with the slide's aspect ratio, the shapes
//! absolutely positioned (EMU → %), fills, borders and text as inline styles, pictures as data URIs, tables as HTML tables.
//! Documented approximations of the TS (kept): preset geometries are rectangles (ellipse → `border-radius:50%`, roundRect →
//! 8 px), charts a `[gráfico]` placeholder, no shadows.

use std::collections::BTreeMap;

use uo_dml_render::model::{EMU_PER_PX, Fill, FillKind, Paragraph, Run, Shape, Table, TextBody};
use uo_dml_render::text::layout::format_auto_num;
use uo_jsnum::format::{to_fixed, to_js_string};
use uo_jsnum::math::{max, min, round};
use uo_jsnum::parse::parse_int;
use uo_jsnum::text::utf16_slice;

use super::model::{Loaded, data_uri};
use super::{HtmlOptions, Images};
use crate::{Deck, SlideModel};

/// `escapeHtml`: `&`, `<`, `>`, `"`.
fn escape_html(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(c),
        }
    }
    out
}

/// `String(n)`.
fn js(n: f64) -> String {
    to_js_string(n)
}

/// `toFixed(digits)` (2 and 4 are always in range).
fn fixed(x: f64, digits: u32) -> String {
    to_fixed(x, digits).unwrap_or_default()
}

/// `pct`: the share of the slide with four decimals, `/\.?0+$/` removed.
fn pct(v: f64, total: f64) -> String {
    let s = fixed(v / total * 100.0, 4);
    let zeros = s.len() - s.trim_end_matches('0').len();
    if zeros == 0 {
        return format!("{s}%");
    }
    let mut cut = s.len() - zeros;
    if s.as_bytes().get(cut.wrapping_sub(1)) == Some(&b'.') {
        cut -= 1;
    }
    format!("{}%", s.get(..cut).unwrap_or(""))
}

/// A string field the TS tests for truthiness (`if (x)`): present and not empty.
fn truthy(s: Option<&str>) -> Option<&str> {
    s.filter(|v| !v.is_empty())
}

/// The `chartXml` of the TS model is truthy: the chart part's text, not empty.
pub(super) fn chart_xml(deck: &Deck, sh: &Shape) -> bool {
    sh.x().chart.as_deref().is_some_and(|c| {
        use uo_dml_render::PartSource;
        deck.source().part(&c.part).is_some_and(|b| !b.is_empty())
    })
}

/// `Math.min(p.level ?? 0, 8)`.
pub(super) fn level_of(p: &Paragraph) -> f64 {
    min(p.level.unwrap_or(0.0), 8.0)
}

/// The per-level `buAutoNum` counters of a body (`counters: number[]` of 9, indexed by the level as JS indexes an array:
/// a level outside 0..=8 is a property of its own).
#[derive(Default)]
pub(super) struct Counters {
    levels: [i64; 9],
    other: BTreeMap<String, i64>,
}

impl Counters {
    fn slot(&mut self, level: f64) -> &mut i64 {
        if let Some(k) = (0..=8usize).find(|k| f64::from(u8::try_from(*k).unwrap_or(0)) == level)
            && let Some(v) = self.levels.get_mut(k)
        {
            return v;
        }
        self.other.entry(js(level)).or_insert(0)
    }

    /// `for (let l = level + 1; l < 9; l++) counters[l] = 0`.
    pub(super) fn reset_below(&mut self, level: f64) {
        if !level.is_finite() {
            return;
        }
        let mut l = level + 1.0;
        while l < 9.0 {
            *self.slot(l) = 0;
            l += 1.0;
        }
    }

    /// `counters[level] = (counters[level] ?? 0) + 1`: the new value.
    pub(super) fn bump(&mut self, level: f64) -> i64 {
        let v = self.slot(level);
        *v += 1;
        *v
    }
}

/// `fillCss`: a solid colour (with its alpha) or a linear gradient (DrawingML 0° = left to right; CSS = 90 + angle).
fn fill_css(fill: Option<&Fill>, fill_alpha: Option<f64>) -> Option<String> {
    let fill = fill?;
    if fill.kind == FillKind::None {
        return None;
    }
    if fill.kind == FillKind::Gradient
        && let Some(stops) = fill.stops.as_deref().filter(|s| s.len() >= 2)
    {
        let ang = 90.0 + fill.angle_deg.unwrap_or(0.0);
        let list: Vec<String> = stops.iter().map(|s| format!("{} {}%", s.color.as_str(), js(round(s.pos * 100.0)))).collect();
        return Some(format!("background:linear-gradient({}deg, {})", js(ang), list.join(", ")));
    }
    if fill.kind == FillKind::Solid
        && let Some(color) = truthy(fill.color.as_ref().map(|c| c.as_str()))
    {
        if let Some(a) = fill_alpha.filter(|a| *a < 1.0) {
            let h = color.replacen('#', "", 1);
            let ch = |from: i64| parse_int(&utf16_slice(&h, from, from + 2), 16);
            return Some(format!("background-color:rgba({},{},{},{})", js(ch(0)), js(ch(2)), js(ch(4)), js(round(a * 1000.0) / 1000.0)));
        }
        return Some(format!("background-color:{color}"));
    }
    None
}

/// `transformCss`: rotation and flips.
fn transform_css(sh: &Shape) -> Option<String> {
    let x = sh.xfrm.as_ref()?;
    let rot = x.rot.filter(|r| *r != 0.0 && !r.is_nan());
    let fh = x.flip_h == Some(true);
    let fv = x.flip_v == Some(true);
    if rot.is_none() && !fh && !fv {
        return None;
    }
    let mut parts = Vec::new();
    if let Some(r) = rot {
        parts.push(format!("rotate({}deg)", js(round(r / 60000.0 * 100.0) / 100.0)));
    }
    if fh {
        parts.push("scaleX(-1)".to_owned());
    }
    if fv {
        parts.push("scaleY(-1)".to_owned());
    }
    Some(format!("transform:{}", parts.join(" ")))
}

/// `runHtml`: an inline span (size, bold, italic, underline, colour, font) inside a link when the run has one.
fn run_html(r: &Run, default_sz: f64) -> String {
    let mut css = vec![format!("font-size:{}pt", js(r.sz.unwrap_or(default_sz)))];
    if r.bold == Some(true) {
        css.push("font-weight:700".to_owned());
    }
    if r.italic == Some(true) {
        css.push("font-style:italic".to_owned());
    }
    if r.underline == Some(true) {
        css.push("text-decoration:underline".to_owned());
    }
    if let Some(c) = truthy(r.color.as_ref().map(|c| c.as_str())) {
        css.push(format!("color:{c}"));
    }
    if let Some(f) = truthy(r.font.as_deref()) {
        css.push(format!("font-family:'{f}'"));
    }
    let inner = escape_html(&r.text).replace('\n', "<br>");
    let span = format!("<span style=\"{}\">{inner}</span>", css.join(";"));
    match truthy(r.x().hyperlink.as_deref()) {
        Some(h) => format!("<a href=\"{}\">{span}</a>", escape_html(h)),
        None => span,
    }
}

/// `bodyHtml`: one `<p>` per paragraph, the bullet as a prefix span, the level as left padding.
fn body_html(tb: &TextBody, is_title: bool) -> String {
    let default_sz = if is_title { 40.0 } else { 18.0 };
    let mut out = String::new();
    let mut counters = Counters::default();
    for p in &tb.paragraphs {
        let level = level_of(p);
        let align = match p.align.as_deref() {
            Some("ctr") => "center",
            Some("r") => "right",
            Some("just") => "justify",
            _ => "left",
        };
        let mut css = vec!["margin:0".to_owned(), format!("text-align:{align}")];
        if level > 0.0 {
            css.push(format!("padding-left:{}px", js(level * 24.0)));
        }
        let mut bullet = String::new();
        if p.bullet == Some(true) {
            counters.reset_below(level);
            if let Some(scheme) = p.bu().bullet_auto_num.as_deref() {
                let n = counters.bump(level);
                bullet = format!("{} ", format_auto_num(scheme, n));
            } else {
                bullet = format!("{} ", p.bu().bullet_char.as_deref().unwrap_or("•"));
            }
        }
        let runs: String = p.runs.iter().map(|r| run_html(r, default_sz)).collect();
        let bullet_span = if bullet.is_empty() {
            String::new()
        } else {
            let first = p.runs.first();
            let color = first.and_then(|r| truthy(r.color.as_ref().map(|c| c.as_str()))).map(|c| format!(";color:{c}")).unwrap_or_default();
            format!(
                "<span style=\"font-size:{}pt{color}\">{}</span>",
                js(first.and_then(|r| r.sz).unwrap_or(default_sz)),
                escape_html(&bullet)
            )
        };
        let body = if runs.is_empty() { "&nbsp;".to_owned() } else { runs };
        out.push_str(&format!("<p style=\"{}\">{bullet_span}{body}</p>", css.join(";")));
    }
    out
}

/// `tableHtml`: `<table>` with `<col>` widths, merges and inline cell styles.
fn table_html(t: &Table, pos_css: &str) -> String {
    let sum = t.col_widths_emu.iter().fold(0.0, |a, b| a + b);
    let total = if sum == 0.0 || sum.is_nan() { 1.0 } else { sum };
    let cols: String = t.col_widths_emu.iter().map(|w| format!("<col style=\"width:{}%\">", fixed(w / total * 100.0, 2))).collect();
    let mut rows = String::new();
    for row in &t.rows {
        let mut cells = String::new();
        for cell in &row.cells {
            if cell.h_merge == Some(true) || cell.v_merge == Some(true) {
                continue;
            }
            let mut attrs = Vec::new();
            if let Some(g) = cell.grid_span.filter(|g| *g > 1.0) {
                attrs.push(format!("colspan=\"{}\"", js(g)));
            }
            if let Some(r) = cell.row_span.filter(|r| *r > 1.0) {
                attrs.push(format!("rowspan=\"{}\"", js(r)));
            }
            let border = cell.border_color.as_ref().map_or("#CBD5E1", |c| c.as_str());
            let mut css = vec!["padding:2px 6px".to_owned(), format!("border:1px solid {border}")];
            if let Some(f) = truthy(cell.fill.as_ref().map(|c| c.as_str())) {
                css.push(format!("background-color:{f}"));
            }
            match cell.anchor.as_deref() {
                Some("ctr") => css.push("vertical-align:middle".to_owned()),
                Some("b") => css.push("vertical-align:bottom".to_owned()),
                _ => {}
            }
            let body = cell.tx_body.as_deref().map(|tb| body_html(tb, false)).unwrap_or_default();
            cells.push_str(&format!("<td {} style=\"{}\">{body}</td>", attrs.join(" "), css.join(";")));
        }
        rows.push_str(&format!("<tr>{cells}</tr>"));
    }
    format!("<table style=\"{pos_css};border-collapse:collapse;table-layout:fixed\">{cols}{rows}</table>")
}

/// `shapeHtml`: `None` for a shape without a frame, an omitted picture or nothing visible.
fn shape_html(deck: &Deck, sh: &Shape, w: f64, h: f64, options: &HtmlOptions) -> Option<String> {
    let x = sh.xfrm.as_ref()?;
    let pos = format!(
        "position:absolute;left:{};top:{};width:{};height:{};box-sizing:border-box",
        pct(x.x, w),
        pct(x.y, h),
        pct(x.cx, w),
        pct(x.cy, h)
    );
    let xform = transform_css(sh);
    if let Some(t) = sh.x().table.as_deref() {
        let p = match &xform {
            Some(xf) => format!("{pos};{xf}"),
            None => pos,
        };
        return Some(table_html(t, &p));
    }
    if chart_xml(deck, sh) {
        return Some(format!(
            "<div style=\"{pos};border:1px dashed #94A3B8;color:#64748B;display:flex;align-items:center;justify-content:center;font-size:12px\">[gráfico]</div>"
        ));
    }
    let paint = sh.paint();
    if let Some(img) = paint.image.as_deref() {
        if options.images == Images::Omit {
            return None;
        }
        let mut css = vec![pos, "object-fit:fill".to_owned()];
        if let Some(xf) = xform {
            css.push(xf);
        }
        if let Some(a) = paint.alpha.filter(|a| *a < 1.0) {
            css.push(format!("opacity:{}", js(a)));
        }
        return Some(format!("<img src=\"{}\" alt=\"{}\" style=\"{}\">", data_uri(deck, img), escape_html(&sh.name), css.join(";")));
    }
    let mut css = vec![pos];
    if let Some(xf) = xform {
        css.push(xf);
    }
    let bg = fill_css(sh.fill.as_deref(), paint.fill_alpha);
    if let Some(b) = &bg {
        css.push(b.clone());
    }
    if let Some(fi) = paint.fill_image.as_deref()
        && options.images != Images::Omit
    {
        css.push(format!("background-image:url({})", data_uri(deck, fi)));
        css.push("background-size:100% 100%".to_owned());
    }
    let line = truthy(sh.line_color.as_ref().map(|c| c.as_str()));
    if let Some(lc) = line {
        let wpx = max(1.0, round(sh.line_width.unwrap_or(9525.0) / EMU_PER_PX));
        let style = match truthy(sh.x().line_dash.as_deref()) {
            Some(d) if d.contains("ot") => "dotted",
            Some(_) => "dashed",
            None => "solid",
        };
        css.push(format!("border:{}px {style} {lc}", js(wpx)));
    }
    match sh.geom.as_deref() {
        Some("ellipse") => css.push("border-radius:50%".to_owned()),
        Some("roundRect") => css.push("border-radius:8px".to_owned()),
        _ => {}
    }
    let mut inner = String::new();
    if let Some(tb) = sh.tx_body.as_deref() {
        let title = matches!(sh.ph_type.as_deref(), Some("title" | "ctrTitle"));
        let anchor = tb.anchor.as_deref().unwrap_or(if title { "ctr" } else { "t" });
        let justify = match anchor {
            "ctr" => "center",
            "b" => "flex-end",
            _ => "flex-start",
        };
        css.push("display:flex".to_owned());
        css.push("flex-direction:column".to_owned());
        css.push(format!("justify-content:{justify}"));
        css.push("overflow:hidden".to_owned());
        css.push("padding:4.8px 9.6px".to_owned());
        inner = body_html(tb, title);
    }
    if inner.is_empty() && bg.is_none() && line.is_none() && paint.fill_image.is_none() {
        return None;
    }
    Some(format!("<div style=\"{}\">{inner}</div>", css.join(";")))
}

/// `slideHtml`.
fn slide_html(deck: &Deck, slide: &SlideModel, w: f64, h: f64, options: &HtmlOptions) -> String {
    let bg = slide.bg.as_ref().and_then(|b| b.color.as_ref()).map_or("#ffffff", |c| c.as_str());
    let mut css = vec![
        "position:relative".to_owned(),
        format!("width:{}px", js(round(w / EMU_PER_PX))),
        format!("aspect-ratio:{}/{}", js(w), js(h)),
        "overflow:hidden".to_owned(),
        format!("background-color:{bg}"),
        "font-family:'Aptos',Calibri,Arial,sans-serif".to_owned(),
    ];
    if let Some(img) = slide.bg_image.as_ref()
        && options.images != Images::Omit
    {
        css.push(format!("background-image:url({})", data_uri(deck, img)));
        css.push("background-size:100% 100%".to_owned());
    }
    let shapes: Vec<String> = slide.shapes.iter().filter_map(|sh| shape_html(deck, sh, w, h, options)).collect();
    format!("<section class=\"slide\" style=\"{}\">\n{}\n</section>", css.join(";"), shapes.join("\n"))
}

/// `pptxToHtml`.
pub(super) fn write(deck: &Deck, loaded: &Loaded, options: &HtmlOptions) -> String {
    let body: Vec<String> = loaded.slides.iter().map(|ds| slide_html(deck, &ds.slide, loaded.slide_w, loaded.slide_h, options)).collect();
    let body = body.join("\n");
    if !options.full_document {
        return body;
    }
    format!(
        "<!DOCTYPE html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n<title>Apresentação</title>\n</head>\n<body>\n{body}\n</body>\n</html>\n"
    )
}
