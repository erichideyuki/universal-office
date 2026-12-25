//! WordprocessingML properties as ODF ones: `RPr` → `style:text-properties`, `PPr` → `style:paragraph-properties`.

use std::fmt::Write as _;

use indexmap::IndexSet;
use uo_jsnum::format::to_js_string;
use uo_jsnum::math::{abs, round};

use super::esc;
use crate::js::JsNumber;
use crate::model::formatting::Theme;
use crate::model::props::{BorderSpec, PPr, RPr};
use crate::word::resolve::{ColorRef, FontSlot, font_of_slot, highlight_hex, resolve_color, shading_fill};

pub fn num(n: Option<JsNumber>) -> Option<f64> {
    n.map(JsNumber::to_number).filter(|v| v.is_finite())
}

/// Twips as points, exact.
pub fn pt(twips: f64) -> String {
    format!("{}pt", to_js_string(round(twips / 20.0 * 1000.0) / 1000.0))
}

/// ` name="value"`.
fn attr(x: &mut String, name: &str, value: &str) {
    let _ = write!(x, " {name}=\"{value}\"");
}

fn color(c: ColorRef<'_>, theme: &Theme) -> Option<String> {
    resolve_color(Some(c), theme).filter(|c| c.len() == 6).map(|c| format!("#{c}"))
}

/// The language and the country of a tag.
fn lang(tag: &str) -> (&str, &str) {
    tag.split_once('-').map_or((tag, "none"), |(l, c)| (l, c.rsplit('-').next().unwrap_or(c)))
}

/// The attributes of `style:text-properties`. `size` is the size of the text in half points, for a raised position; `fonts`
/// takes the names used.
pub fn text_attrs(r: &RPr, size: f64, theme: &Theme, fonts: &mut IndexSet<String>) -> String {
    let mut x = String::new();
    let x = &mut x;
    for (slot, name) in
        [(FontSlot::Ascii, "style:font-name"), (FontSlot::EastAsia, "style:font-name-asian"), (FontSlot::Cs, "style:font-name-complex")]
    {
        if let Some(f) = font_of_slot(r.r_fonts.as_deref(), slot, theme).filter(|f| !f.is_empty()) {
            if !fonts.contains(f) {
                fonts.insert(f.to_owned());
            }
            attr(x, name, &esc(f));
        }
    }
    let flag = |x: &mut String, v: Option<bool>, name: &str, on: &str, off: &str| {
        v.into_iter().for_each(|v| attr(x, name, if v { on } else { off }));
    };
    flag(x, r.b, "fo:font-weight", "bold", "normal");
    flag(x, r.b_cs, "style:font-weight-complex", "bold", "normal");
    flag(x, r.i, "fo:font-style", "italic", "normal");
    flag(x, r.i_cs, "style:font-style-complex", "italic", "normal");
    flag(x, r.caps, "fo:text-transform", "uppercase", "none");
    flag(x, r.small_caps, "fo:font-variant", "small-caps", "normal");
    if r.strike.is_some() || r.dstrike.is_some() {
        let double = r.dstrike == Some(true);
        attr(x, "style:text-line-through-style", if double || r.strike == Some(true) { "solid" } else { "none" });
        if double {
            attr(x, "style:text-line-through-type", "double");
        }
    }
    flag(x, r.outline, "style:text-outline", "true", "false");
    flag(x, r.shadow, "fo:text-shadow", "1pt 1pt", "none");
    if r.emboss.is_some() || r.imprint.is_some() {
        let relief = if r.emboss == Some(true) { "embossed" } else { "engraved" };
        attr(x, "style:font-relief", if r.emboss == Some(true) || r.imprint == Some(true) { relief } else { "none" });
    }
    flag(x, r.vanish, "text:display", "none", "true");
    if let Some(c) = r.color.as_deref() {
        if c.val.as_deref() == Some("auto") && c.theme_color.is_none() {
            attr(x, "style:use-window-font-color", "true");
        } else if let Some(c) = color(ColorRef::of_color(c), theme) {
            attr(x, "fo:color", &c);
        }
    }
    num(r.spacing).into_iter().for_each(|v| attr(x, "fo:letter-spacing", &pt(v)));
    num(r.w).into_iter().for_each(|v| attr(x, "style:text-scale", &format!("{}%", to_js_string(round(v)))));
    num(r.sz).into_iter().for_each(|v| attr(x, "fo:font-size", &pt(v * 10.0)));
    num(r.sz_cs).into_iter().for_each(|v| attr(x, "style:font-size-complex", &pt(v * 10.0)));
    if let Some(u) = r.u.as_deref() {
        underline(x, &u.val);
        if let Some(c) = color(ColorRef::of_underline(u), theme).filter(|_| &*u.val != "none") {
            attr(x, "style:text-underline-color", &c);
        }
    }
    let back = highlight_hex(r.highlight.as_deref()).map(str::to_owned).or_else(|| shading_fill(r.shd.as_deref(), theme));
    if let Some(c) = back.filter(|c| c.len() == 6) {
        attr(x, "fo:background-color", &format!("#{c}"));
    } else if r.shd.is_some() || r.highlight.as_deref() == Some("none") {
        attr(x, "fo:background-color", "transparent");
    }
    if let Some(b) = r.bdr.as_deref() {
        attr(x, "fo:border", &border(b, theme));
    }
    let position = num(r.position).filter(|p| *p != 0.0 && size > 0.0);
    match (r.vert_align.as_deref(), position) {
        (Some("superscript"), _) => attr(x, "style:text-position", "super 58%"),
        (Some("subscript"), _) => attr(x, "style:text-position", "sub 58%"),
        (_, Some(p)) => attr(x, "style:text-position", &format!("{}% 100%", to_js_string(round(p / size * 100.0)))),
        (Some(_), None) => attr(x, "style:text-position", "0% 100%"),
        (None, None) => {}
    }
    if let Some(l) = r.lang.as_deref() {
        for (tag, a, b) in [
            (&l.val, "fo:language", "fo:country"),
            (&l.east_asia, "style:language-asian", "style:country-asian"),
            (&l.bidi, "style:language-complex", "style:country-complex"),
        ] {
            if let Some((l, c)) = tag.as_deref().filter(|t| !t.is_empty()).map(lang) {
                attr(x, a, &esc(l));
                attr(x, b, &esc(c));
            }
        }
    }
    std::mem::take(x)
}

fn underline(x: &mut String, val: &str) {
    let (style, kind, width) = match val {
        "none" => ("none", "", ""),
        "double" => ("solid", "double", ""),
        "thick" => ("solid", "", "bold"),
        "dotted" => ("dotted", "", ""),
        "dottedHeavy" => ("dotted", "", "bold"),
        "dash" => ("dash", "", ""),
        "dashedHeavy" => ("dash", "", "bold"),
        "dashLong" => ("long-dash", "", ""),
        "dashLongHeavy" => ("long-dash", "", "bold"),
        "dotDash" => ("dot-dash", "", ""),
        "dashDotHeavy" => ("dot-dash", "", "bold"),
        "dotDotDash" => ("dot-dot-dash", "", ""),
        "dashDotDotHeavy" => ("dot-dot-dash", "", "bold"),
        "wave" => ("wave", "", ""),
        "wavyHeavy" => ("wave", "", "bold"),
        "wavyDouble" => ("wave", "double", ""),
        _ => ("solid", "", ""),
    };
    attr(x, "style:text-underline-style", style);
    if style != "none" {
        attr(x, "style:text-underline-width", if width.is_empty() { "auto" } else { width });
        if !kind.is_empty() {
            attr(x, "style:text-underline-type", kind);
        }
        if val == "words" {
            attr(x, "style:text-underline-mode", "skip-white-space");
        }
    }
}

/// A border as an ODF value.
pub fn border(b: &BorderSpec, theme: &Theme) -> String {
    let style = match &*b.val {
        "nil" | "none" => return "none".to_owned(),
        "double" | "triple" => "double",
        "dashed" | "dashSmallGap" => "dashed",
        "dotted" => "dotted",
        "dotDash" | "dashDotStroked" => "dash-dot",
        "dotDotDash" => "dash-dot-dot",
        "threeDEngrave" => "groove",
        "threeDEmboss" => "ridge",
        "inset" => "inset",
        "outset" => "outset",
        _ => "solid",
    };
    // the width of a double border is of its two lines and the space between them
    let width = num(b.sz).unwrap_or(4.0) / 8.0 * if style == "double" { 3.0 } else { 1.0 };
    let c = color(ColorRef::of_border(b), theme).unwrap_or_else(|| "#000000".into());
    format!("{}pt {style} {c}", to_js_string(round(width * 1000.0) / 1000.0))
}

/// The attributes and the children of `style:paragraph-properties`. `effective` has what the paragraph or the style ends with:
/// the tab stops are the whole list, from the left margin.
pub fn para_xml(p: &PPr, effective: &PPr, theme: &Theme) -> (String, String) {
    let mut x = String::new();
    let x = &mut x;
    if let Some(v) = p.jc.as_deref() {
        let v = match v {
            "center" => "center",
            "right" | "end" => "end",
            "both" | "distribute" | "lowKashida" | "mediumKashida" | "highKashida" | "thaiDistribute" => "justify",
            _ => "start",
        };
        attr(x, "fo:text-align", v);
        if p.jc.as_deref() == Some("distribute") {
            attr(x, "fo:text-align-last", "justify");
        }
    }
    if let Some(i) = p.ind.as_deref() {
        num(i.left).into_iter().for_each(|v| attr(x, "fo:margin-left", &pt(v)));
        num(i.right).into_iter().for_each(|v| attr(x, "fo:margin-right", &pt(v)));
        let first = num(i.hanging).filter(|v| *v != 0.0).map(|v| -v).or(num(i.first_line)).or(num(i.hanging));
        first.into_iter().for_each(|v| attr(x, "fo:text-indent", &pt(v)));
    }
    if let Some(s) = p.spacing.as_deref() {
        num(s.before).into_iter().for_each(|v| attr(x, "fo:margin-top", &pt(v)));
        num(s.after).into_iter().for_each(|v| attr(x, "fo:margin-bottom", &pt(v)));
        if let Some(v) = num(s.line) {
            match s.line_rule.as_deref() {
                Some("exact") => attr(x, "fo:line-height", &pt(abs(v))),
                Some("atLeast") => attr(x, "style:line-height-at-least", &pt(abs(v))),
                _ => attr(x, "fo:line-height", &format!("{}%", to_js_string(round(v / 2.4 * 100.0) / 100.0))),
            }
        }
    }
    let flag = |x: &mut String, v: Option<bool>, name: &str, on: &str, off: &str| {
        v.into_iter().for_each(|v| attr(x, name, if v { on } else { off }));
    };
    flag(x, p.contextual_spacing, "style:contextual-spacing", "true", "false");
    flag(x, p.keep_next, "fo:keep-with-next", "always", "auto");
    flag(x, p.keep_lines, "fo:keep-together", "always", "auto");
    flag(x, p.page_break_before, "fo:break-before", "page", "auto");
    if let Some(w) = p.widow_control {
        attr(x, "fo:widows", if w { "2" } else { "0" });
        attr(x, "fo:orphans", if w { "2" } else { "0" });
    }
    flag(x, p.suppress_line_numbers, "text:number-lines", "false", "true");
    flag(x, p.bidi, "style:writing-mode", "rl-tb", "lr-tb");
    if p.shd.is_some() {
        let c = shading_fill(p.shd.as_deref(), theme).filter(|c| c.len() == 6);
        attr(x, "fo:background-color", &c.map_or_else(|| "transparent".into(), |c| format!("#{c}")));
    }
    if let Some(b) = p.p_bdr.as_deref() {
        for (side, b) in [("top", &b.top), ("bottom", &b.bottom), ("left", &b.left), ("right", &b.right)] {
            if let Some(b) = b.as_deref() {
                attr(x, &format!("fo:border-{side}"), &border(b, theme));
                num(b.space).into_iter().for_each(|v| attr(x, &format!("fo:padding-{side}"), &pt(v * 20.0)));
            }
        }
    }
    let mut stops = String::new();
    if p.tabs.is_some() {
        let left = effective.ind.as_deref().and_then(|i| num(i.left)).unwrap_or(0.0);
        for t in effective.tabs.iter().flatten().filter(|t| !matches!(&*t.val, "clear" | "bar" | "num")) {
            let kind = match &*t.val {
                "right" | "end" => " style:type=\"right\"",
                "center" => " style:type=\"center\"",
                "decimal" => " style:type=\"char\" style:char=\",\"",
                _ => "",
            };
            let leader = match t.leader.as_deref() {
                Some("dot" | "middleDot") => " style:leader-style=\"dotted\" style:leader-text=\".\"",
                Some("hyphen") => " style:leader-style=\"dash\" style:leader-text=\"-\"",
                Some("underscore" | "heavy") => " style:leader-style=\"solid\" style:leader-text=\"_\"",
                _ => "",
            };
            let _ = write!(stops, "<style:tab-stop style:position=\"{}\"{kind}{leader}/>", pt(t.pos.to_number() - left));
        }
        stops = format!("<style:tab-stops>{stops}</style:tab-stops>");
    }
    (std::mem::take(x), stops)
}
