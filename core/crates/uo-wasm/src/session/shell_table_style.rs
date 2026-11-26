//! The draft of the New/Modify Table Style dialog of `<universal-write engine="rust">` (wave B, W3; record
//! `core/docs/modules/uo-bindings.md` "Write editor chrome without the TS engine (as built)").
//!
//! Declared: a port of docx-core `table-style-edit.ts` (`patchTableStyleXml`, `retitleTableStyleXml`) placed here because
//! uo-docx has no port of it and the dialog edits its draft before any session command (the session takes the finished XML:
//! `saveTableStyle`). It is built on uo-docx's `patch_style_rpr`/`patch_style_ppr`/`STYLE_ORDER` (made `pub` for it) and
//! uo-opc's lossless `split_element`/`set_kid`. Gate item: move it to uo-docx next to `styles::sheet`. `readStyleSheet` (the
//! dialog's `condState` reads the TS object) is uo-docx's `read_style_sheet_text` as its `JSON.stringify`.

use uo_docx::js::{JsNumber, JsonValue};
use uo_docx::model::props::BorderSpec;
use uo_docx::session::ops::styles::sheet::{Ch, STYLE_ORDER, StyleFormat, patch_style_ppr, patch_style_rpr};
use uo_opc::xml::raw::{Kid, join_kids, set_kid, split_element};

use super::handle::BAD_ARGUMENT;
use crate::render::{NONE, OK, UoBuf, buf, take_bytes};

const COND_ORDER: [&str; 13] = [
    "wholeTable",
    "firstRow",
    "lastRow",
    "firstCol",
    "lastCol",
    "band1Vert",
    "band2Vert",
    "band1Horz",
    "band2Horz",
    "neCell",
    "nwCell",
    "seCell",
    "swCell",
];
const TSPR_ORDER: &[&str] = &["w:pPr", "w:rPr", "w:tblPr", "w:trPr", "w:tcPr"];
const TBLPR_ORDER: &[&str] = &[
    "w:tblStyle",
    "w:tblpPr",
    "w:tblOverlap",
    "w:bidiVisual",
    "w:tblStyleRowBandSize",
    "w:tblStyleColBandSize",
    "w:tblW",
    "w:jc",
    "w:tblCellSpacing",
    "w:tblInd",
    "w:tblBorders",
    "w:shd",
    "w:tblLayout",
    "w:tblCellMar",
    "w:tblLook",
];
const TCPR_ORDER: &[&str] = &[
    "w:cnfStyle",
    "w:tcW",
    "w:gridSpan",
    "w:hMerge",
    "w:vMerge",
    "w:tcBorders",
    "w:shd",
    "w:noWrap",
    "w:tcMar",
    "w:textDirection",
    "w:tcFitText",
    "w:vAlign",
    "w:hideMark",
];
const SIDES: [&str; 6] = ["top", "left", "bottom", "right", "insideH", "insideV"];
const SIDE_TAGS: &[&str] = &["w:top", "w:left", "w:bottom", "w:right", "w:insideH", "w:insideV"];

fn text(ptr: *mut u8, len: usize) -> String {
    // SAFETY: every caller passes its export's input buffer (from `uo_alloc_bytes`), consumed here.
    String::from_utf8_lossy(&unsafe { take_bytes(ptr, len) }).into_owned()
}

fn field<'a>(v: &'a JsonValue, k: &str) -> Option<&'a JsonValue> {
    match v {
        JsonValue::Object(o) => o.get(k),
        _ => None,
    }
}

fn as_str(v: &JsonValue) -> Option<String> {
    if let JsonValue::Str(s) = v { Some(s.to_string_lossy()) } else { None }
}

fn as_num(v: &JsonValue) -> Option<f64> {
    if let JsonValue::Num(n) = v { Some(*n) } else { None }
}

fn as_bool(v: &JsonValue) -> Option<bool> {
    if let JsonValue::Bool(b) = v { Some(*b) } else { None }
}

fn string(v: &JsonValue, k: &str) -> Option<String> {
    field(v, k).and_then(as_str)
}

/// `esc` of table-style-edit.ts: `& < > "`.
fn esc_xml(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => o.push_str("&amp;"),
            '<' => o.push_str("&lt;"),
            '>' => o.push_str("&gt;"),
            '"' => o.push_str("&quot;"),
            c => o.push(c),
        }
    }
    o
}

/// The kids of an element (`splitElement`), or a new empty element (`el(raw, tag)` of the TS).
struct El {
    open: String,
    close: String,
    kids: Vec<Kid>,
    /// `w:type` of each kid (the parsed child's attribute; a kid this code adds carries its own)
    types: Vec<Option<String>>,
}

/// `splitElement(raw)`; `None` for XML that does not parse (the TS throws).
fn split_el(raw: &str) -> Option<El> {
    let s = split_element(raw, &uo_docx::read::DOCX_POS, &uo_opc::Limits::DEFAULT).ok()?;
    let types = s.kids.iter().map(|k| k.el.and_then(|id| s.doc.element(id)).and_then(|e| e.attr("w:type")).map(str::to_owned)).collect();
    Some(El { open: s.open, close: s.close, kids: s.kids, types })
}

fn el_or_new(raw: Option<&str>, tag: &str) -> Option<El> {
    match raw {
        Some(r) => split_el(r),
        None => Some(El { open: format!("<{tag}>"), close: format!("</{tag}>"), kids: Vec::new(), types: Vec::new() }),
    }
}

/// `open + kids + close` (even without kids).
fn whole(open: &str, kids: &[Kid], close: &str) -> String {
    let mut s = String::with_capacity(open.len() + close.len() + kids.iter().map(|k| k.raw.len()).sum::<usize>());
    s.push_str(open);
    for k in kids {
        s.push_str(&k.raw);
    }
    s.push_str(close);
    s
}

fn kid_of<'k>(kids: &'k [Kid], n: &str) -> Option<&'k str> {
    kids.iter().find(|k| k.name == n).map(|k| k.raw.as_str())
}

fn non_empty(s: String) -> Option<String> {
    (!s.is_empty()).then_some(s)
}

/// A `Change<T>`: absent = keep, null = remove, a value.
fn ch_of<T>(v: &JsonValue, k: &str, f: impl Fn(&JsonValue) -> Option<T>) -> Ch<T> {
    match field(v, k) {
        None => Ch::Keep,
        Some(JsonValue::Null) => Ch::Null,
        Some(x) => f(x).map_or(Ch::Keep, Ch::Val),
    }
}

const RUN_KEYS: [&str; 10] =
    ["fontAscii", "szHalfPt", "bold", "italic", "underline", "strike", "allCaps", "smallCaps", "color", "charSpacingTwips"];
const PARA_KEYS: [&str; 7] =
    ["alignment", "spaceBeforeTwips", "spaceAfterTwips", "lineTwentieths", "indentLeftTwips", "indentRightTwips", "indentFirstLineTwips"];

/// The run part (`rf`) and the paragraph part (`pf`) of a `TableCondFormat` (each `None` without keys).
fn formats_of(f: &JsonValue) -> (Option<StyleFormat>, Option<StyleFormat>) {
    let has = |keys: &[&str]| keys.iter().any(|k| field(f, k).is_some());
    let rf = has(&RUN_KEYS).then(|| StyleFormat {
        font_ascii: ch_of(f, "fontAscii", as_str),
        sz_half_pt: ch_of(f, "szHalfPt", as_num),
        bold: ch_of(f, "bold", as_bool),
        italic: ch_of(f, "italic", as_bool),
        underline: ch_of(f, "underline", as_bool),
        strike: ch_of(f, "strike", as_bool),
        all_caps: ch_of(f, "allCaps", as_bool),
        small_caps: ch_of(f, "smallCaps", as_bool),
        color: ch_of(f, "color", as_str),
        char_spacing_twips: ch_of(f, "charSpacingTwips", as_num),
        ..StyleFormat::default()
    });
    let pf = has(&PARA_KEYS).then(|| StyleFormat {
        alignment: ch_of(f, "alignment", as_str),
        space_before_twips: ch_of(f, "spaceBeforeTwips", as_num),
        space_after_twips: ch_of(f, "spaceAfterTwips", as_num),
        line_twentieths: ch_of(f, "lineTwentieths", as_num),
        indent_left_twips: ch_of(f, "indentLeftTwips", as_num),
        indent_right_twips: ch_of(f, "indentRightTwips", as_num),
        indent_first_line_twips: ch_of(f, "indentFirstLineTwips", as_num),
        ..StyleFormat::default()
    });
    (rf, pf)
}

fn border_of(v: &JsonValue) -> Option<BorderSpec> {
    let opt_num = |k: &str| field(v, k).and_then(as_num).map(JsNumber::from);
    let opt_bool = |k: &str| field(v, k).and_then(as_bool);
    Some(BorderSpec {
        val: string(v, "val")?.into(),
        sz: opt_num("sz"),
        space: opt_num("space"),
        color: string(v, "color").map(Into::into),
        theme_color: string(v, "themeColor").map(Into::into),
        theme_tint: string(v, "themeTint").map(Into::into),
        theme_shade: string(v, "themeShade").map(Into::into),
        shadow: opt_bool("shadow"),
        frame: opt_bool("frame"),
        ..BorderSpec::default()
    })
}

type Borders = Vec<(String, Option<BorderSpec>)>;

/// `f.borders` as `(side, spec | null)`, or `None` without keys.
fn borders_of(f: &JsonValue) -> Option<Borders> {
    let JsonValue::Object(o) = field(f, "borders")? else { return None };
    if o.is_empty() {
        return None;
    }
    Some(o.iter().map(|(k, v)| (k.to_owned(), if matches!(v, JsonValue::Null) { None } else { border_of(v) })).collect())
}

/// `patchBorderSet(raw, tag, b)`.
fn patch_border_set(raw: Option<&str>, tag: &str, b: &Borders) -> Option<String> {
    let mut o = el_or_new(raw, tag)?;
    let nil = BorderSpec { val: "nil".into(), ..BorderSpec::default() };
    for s in SIDES {
        let Some((_, spec)) = b.iter().find(|(k, _)| k == s) else { continue };
        let xml = uo_docx::write::emit::table::border_xml(s, spec.as_ref().unwrap_or(&nil));
        set_kid(&mut o.kids, SIDE_TAGS, &format!("w:{s}"), Some(&xml));
    }
    Some(join_kids(&o.open, &o.kids, &o.close))
}

/// `patchTcPr(raw, f, bordersHere)`.
fn patch_tc_pr(raw: Option<&str>, f: &JsonValue, borders: Option<&Borders>, borders_here: bool) -> Option<String> {
    let mut o = el_or_new(raw, "w:tcPr")?;
    if borders_here && let Some(b) = borders {
        let set = patch_border_set(kid_of(&o.kids, "w:tcBorders"), "w:tcBorders", b)?;
        set_kid(&mut o.kids, TCPR_ORDER, "w:tcBorders", non_empty(set).as_deref());
    }
    match field(f, "fill") {
        None => {}
        Some(JsonValue::Null) => set_kid(&mut o.kids, TCPR_ORDER, "w:shd", None),
        Some(v) => {
            let xml = format!("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{}\"/>", esc_xml(&as_str(v).unwrap_or_default()));
            set_kid(&mut o.kids, TCPR_ORDER, "w:shd", Some(&xml));
        }
    }
    if let Some(v) = field(f, "vAlign") {
        match as_str(v) {
            Some(a) if a != "top" => set_kid(&mut o.kids, TCPR_ORDER, "w:vAlign", Some(&format!("<w:vAlign w:val=\"{a}\"/>"))),
            _ => set_kid(&mut o.kids, TCPR_ORDER, "w:vAlign", None),
        }
    }
    Some(join_kids(&o.open, &o.kids, &o.close))
}

/// `patchParts(kids, order, f, whole)`.
fn patch_parts(kids: &mut Vec<Kid>, order: &[&str], f: &JsonValue, whole_table: bool) -> Option<()> {
    let (rf, pf) = formats_of(f);
    let borders = borders_of(f);
    if let Some(pf) = &pf {
        let x = patch_style_ppr(kid_of(kids, "w:pPr"), pf);
        set_kid(kids, order, "w:pPr", non_empty(x).as_deref());
    }
    if let Some(rf) = &rf {
        let x = patch_style_rpr(kid_of(kids, "w:rPr"), rf);
        set_kid(kids, order, "w:rPr", non_empty(x).as_deref());
    }
    if whole_table && let Some(b) = &borders {
        let mut t = el_or_new(kid_of(kids, "w:tblPr"), "w:tblPr")?;
        let set = patch_border_set(kid_of(&t.kids, "w:tblBorders"), "w:tblBorders", b)?;
        set_kid(&mut t.kids, TBLPR_ORDER, "w:tblBorders", non_empty(set).as_deref());
        let x = join_kids(&t.open, &t.kids, &t.close);
        set_kid(kids, order, "w:tblPr", non_empty(x).as_deref());
    }
    if field(f, "fill").is_some() || field(f, "vAlign").is_some() || (!whole_table && borders.is_some()) {
        let x = patch_tc_pr(kid_of(kids, "w:tcPr"), f, borders.as_ref(), !whole_table)?;
        set_kid(kids, order, "w:tcPr", non_empty(x).as_deref());
    }
    Some(())
}

/// `COND_ORDER.indexOf(t)`.
fn rank_of(t: Option<&str>) -> i64 {
    COND_ORDER.iter().position(|c| Some(*c) == t).map_or(-1, |p| i64::try_from(p).unwrap_or(-1))
}

/// `patchTableStyleXml(raw, cond, f)`.
pub fn patch_table_style_xml(raw: &str, cond: &str, f: &JsonValue) -> Option<String> {
    let mut o = split_el(raw)?;
    if cond == "wholeTable" {
        patch_parts(&mut o.kids, STYLE_ORDER, f, true)?;
        let x = join_kids(&o.open, &o.kids, &o.close);
        return Some(if x.is_empty() { raw.to_owned() } else { x });
    }
    let i = o.kids.iter().zip(&o.types).position(|(k, t)| k.name == "w:tblStylePr" && t.as_deref() == Some(cond));
    let mut cur = match i {
        Some(i) => split_el(&o.kids.get(i)?.raw)?,
        None => El {
            open: format!("<w:tblStylePr w:type=\"{cond}\">"),
            close: "</w:tblStylePr>".to_owned(),
            kids: Vec::new(),
            types: Vec::new(),
        },
    };
    patch_parts(&mut cur.kids, TSPR_ORDER, f, false)?;
    let xml = (!cur.kids.is_empty()).then(|| whole(&cur.open, &cur.kids, &cur.close));
    match (i, xml) {
        (Some(i), None) => {
            o.kids.remove(i);
            o.types.remove(i);
        }
        (Some(i), Some(x)) => {
            if let Some(k) = o.kids.get_mut(i) {
                k.raw = x;
            }
        }
        (None, Some(x)) => {
            // in Word's order: after the tblStylePr of earlier types
            let rank = rank_of(Some(cond));
            let at = o
                .kids
                .iter()
                .zip(&o.types)
                .position(|(k, t)| k.name == "w:tblStylePr" && rank_of(t.as_deref()) > rank)
                .unwrap_or(o.kids.len());
            o.kids.insert(at, Kid { name: "w:tblStylePr".to_owned(), raw: x, el: None });
            o.types.insert(at, Some(cond.to_owned()));
        }
        (None, None) => {}
    }
    Some(whole(&o.open, &o.kids, &o.close))
}

/// `retitleTableStyleXml(raw, { name?, basedOn? })`.
pub fn retitle_table_style_xml(raw: &str, h: &JsonValue) -> Option<String> {
    let mut o = split_el(raw)?;
    if let Some(n) = field(h, "name") {
        let xml = format!("<w:name w:val=\"{}\"/>", esc_xml(&as_str(n).unwrap_or_default()));
        set_kid(&mut o.kids, STYLE_ORDER, "w:name", Some(&xml));
    }
    if let Some(b) = field(h, "basedOn") {
        match as_str(b).filter(|s| !s.is_empty()) {
            Some(b) => set_kid(&mut o.kids, STYLE_ORDER, "w:basedOn", Some(&format!("<w:basedOn w:val=\"{}\"/>", esc_xml(&b)))),
            None => set_kid(&mut o.kids, STYLE_ORDER, "w:basedOn", None),
        }
    }
    Some(whole(&o.open, &o.kids, &o.close))
}

/// The dialog's draft edits, JSON in, the XML (UTF-8) out: `op` 0 `patchTableStyleXml(xml, cond, f)` (`{ xml, cond, f }`),
/// 1 `retitleTableStyleXml(xml, h)` (`{ xml, h }`). Status 5 for XML that does not parse (the TS throws).
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_table_style_edit(op: u32, ptr: *mut u8, len: usize) -> *mut UoBuf {
    let s = text(ptr, len);
    let Some(v) = uo_docx::read::json_parse::parse(&s) else { return buf(BAD_ARGUMENT, b"json".to_vec()) };
    let xml = string(&v, "xml").unwrap_or_default();
    let out = match op {
        0 => patch_table_style_xml(&xml, &string(&v, "cond").unwrap_or_default(), field(&v, "f").unwrap_or(&JsonValue::Null)),
        1 => retitle_table_style_xml(&xml, field(&v, "h").unwrap_or(&JsonValue::Null)),
        _ => None,
    };
    match out {
        Some(x) => buf(OK, x.into_bytes()),
        None => buf(BAD_ARGUMENT, b"xml".to_vec()),
    }
}

/// `readStyleSheet(xml)` of docx-core as its `JSON.stringify` (the dialog's `condState` reads the TS object of the same
/// shape). Status 5 for XML that does not parse.
///
/// # Safety
/// `(ptr, len)` from `uo_alloc_bytes` (consumed).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_shell_read_style_sheet(ptr: *mut u8, len: usize) -> *mut UoBuf {
    let s = text(ptr, len);
    match uo_docx::read::parts::read_style_sheet_text(&s) {
        Ok(sheet) => match uo_docx::js::JsonWriter::stringify(&sheet, None) {
            Some(j) => buf(OK, j.into_bytes()),
            None => buf(NONE, Vec::new()),
        },
        Err(_) => buf(BAD_ARGUMENT, b"xml".to_vec()),
    }
}
