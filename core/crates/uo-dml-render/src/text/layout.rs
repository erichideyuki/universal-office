//! `layoutTextBody` (`text-layout.ts:277–686`), frontier B3, ported 1:1: word wrap on the usable width (the
//! 1/8-pt line grid), autofit `fontScale`/`lnSpcReduction`, columns, vertical anchors, alignment with justify and
//! distribute, bullets and auto-numbering with hanging indents, tab stops (left/right/centre/decimal), line spacing
//! in percent and points with the measured baseline factors, `spcBef`/`spcAft`, kinsoku and hanging punctuation,
//! the kerning seam between units, and the character break of a word longer than the line by grapheme clusters.
//!
//! Positions are EMU relative to the box's top-left, as the TS. The box of a slide shape is `(cx × scale) / scale`
//! (render.ts:1621), so the layout runs per scale (`uo-pptx.md` correction 2). Widths come from a
//! [`MeasureTable`] through one of the two measurers ([`Measurer`]); a pass with missing answers returns
//! [`LayoutError::NeedMeasures`].
//!
//! Identity: the TS compares display runs by reference (`last.run === t.run`, the kerning seam); here a display run
//! is an index into the pass's run list, which is the same relation.

use std::borrow::Cow;
use std::cell::Cell;

use uo_jsnum::math::{floor, max, min, round};
use uo_jsnum::text::{is_js_space, trim_end};

use crate::color::CssColor;
use crate::model::{Fill, ImageRef, OuterShadow, Paragraph, PatternFill, Run, RunExtras, TableCell, TextBody};
use crate::symbol::{is_symbol_font, symbol_text};
use crate::text::fallback::{LangKind, font_stretches, latin_letter};
use crate::text::measure::{MFont, MeasureReq, MeasureTable, Measurer, Meter, NeedMeasures};
use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, Level, RunSpan, line_levels, resolve_utf16, visual_to_logical};

/// EMU per point (`model.ts`).
const EMU_PER_POINT: f64 = 12700.0;
/// The family the CONVERTED text of symbol fonts is drawn with (`SYMBOL_FAMILY`, text-layout.ts:6).
pub const SYMBOL_FAMILY: &str = "Segoe UI Symbol";
// PowerPoint bodyPr defaults: 0.1in sides, 0.05in top and bottom.
const DEF_INS_L: f64 = 91440.0;
const DEF_INS_T: f64 = 45720.0;
const DEF_INS_R: f64 = 91440.0;
const DEF_INS_B: f64 = 45720.0;
/// The approximate single-line factor of PowerPoint.
const LINE_FACTOR: f64 = 1.2;
/// The share of the line height above the baseline.
const BASELINE_FACTOR: f64 = 0.8;
/// The same with expanded (> 100 %) or exact line spacing (measured in 8 fonts, syn-a-tbl8).
const EXP_BASELINE_FACTOR: f64 = 0.75;
/// 1/8 pt in EMU: the width grid of the reference application.
const EIGHTH_PT: f64 = EMU_PER_POINT / 8.0;
/// `displayRuns` recursion past this depth is the TS's endless recursion (a symbol-area character the Symbol table
/// does not map stays in the symbol area): the TS throws `RangeError` (decision B3-4).
const MAX_DISPLAY_DEPTH: u32 = 64;

/// The font of a measurement or a drawn run (`LayoutFont`, `text-layout.ts:23`).
#[derive(Clone, PartialEq, Debug)]
pub struct LayoutFont {
    pub family: Box<str>,
    pub size_pt: f64,
    pub bold: bool,
    pub italic: bool,
    /// The run asks for kerning and its size reaches the threshold (the TS sets `kern: true` only then).
    pub kern: bool,
}

/// The height of a picture bullet at its size (measured in three pictures of the corpus).
pub const IMAGE_BULLET: f64 = 0.7;

/// A placed run (`PlacedRun`, `text-layout.ts:36`).
#[derive(Clone, PartialEq, Debug)]
pub struct PlacedRun {
    pub text: String,
    /// X of the run's start, EMU from the box.
    pub x: f64,
    /// Measured width, EMU.
    pub w: f64,
    pub font: LayoutFont,
    pub color: CssColor,
    pub underline: bool,
    pub hyperlink: Option<Box<str>>,
    pub shadow: Option<OuterShadow>,
    /// Vertical offset (EMU, + = up) of superscript/subscript.
    pub rise: Option<f64>,
    pub strike: bool,
    /// Extra space per character (EMU).
    pub spc: Option<f64>,
    /// Colour and width (EMU) of the letters' outline.
    pub outline: Option<(CssColor, f64)>,
    pub patt_fill: Option<PatternFill>,
    pub grad_fill: Option<Box<Fill>>,
    pub fill_image: Option<ImageRef>,
    pub fill_tile: bool,
    pub alpha: Option<f64>,
    /// The text is drawn right to left (an odd bidi level of its paragraph; front D, `!SlidesRules::ts_no_bidi`): one level
    /// only, so the painter draws it with an RTL base direction and the PDF shapes it right to left.
    pub rtl: bool,
    /// The mark the painters get before the text where they would order its letters otherwise ([`direction_mark`]).
    pub mark: Option<char>,
}

impl PlacedRun {
    /// What the painters get of the run, or of a `piece` of it: the text (UTF-16) after its [`Self::mark`].
    #[must_use]
    pub fn drawn(&self, piece: Option<&[u16]>) -> Vec<u16> {
        let mut units: Vec<u16> = self.mark.map(|c| c.encode_utf16(&mut [0; 2]).to_vec()).unwrap_or_default();
        match piece {
            Some(u) => units.extend_from_slice(u),
            None => units.extend(self.text.encode_utf16()),
        }
        units
    }
}

/// How the lines of a body run: `bodyPr vert` as the layout sees it (`vert` and `vert270` are turned horizontal text).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub enum Flow {
    #[default]
    Horizontal,
    /// `eaVert`: turned lines whose letters are centred across, the East Asian ones upright ([`upright_glyph`]).
    EastAsian,
    /// `mongolianVert`: the same with the first line at the left.
    Mongolian,
    /// `wordArtVert`: the letters one below the other, the lines from the left.
    Stacked,
    /// `wordArtVertRtl`: the lines from the right.
    StackedRtl,
}

impl Flow {
    fn stacked(self) -> bool {
        matches!(self, Flow::Stacked | Flow::StackedRtl)
    }
}

/// The bullet of a paragraph's first line (`PlacedLine.bullet`).
#[derive(Clone, PartialEq, Debug)]
pub struct PlacedBullet {
    pub text: String,
    pub x: f64,
    pub font: LayoutFont,
    pub color: CssColor,
    pub image: Option<ImageRef>,
    /// The bullet of a right-to-left paragraph: its text is ordered with an RTL base (PowerPoint draws "1." as ".1",
    /// "1)" as "(1", "a." as ".a": UAX #9 with an RTL paragraph level).
    pub rtl: bool,
    /// A number in the pieces it is drawn in (`!SlidesRules::ts_text`; empty: the text as it is).
    pub parts: Vec<BulletPart>,
    /// The address of the first run of the paragraph, which the bullet has too (`!SlidesRules::ts_links`).
    pub link: Option<Box<str>>,
}

/// A piece of the number of a list, as it reads from the left.
#[derive(Clone, PartialEq, Debug)]
pub struct BulletPart {
    pub text: String,
    /// From the start of the bullet, EMU.
    pub x: f64,
    pub size_pt: f64,
    /// Letters written right to left, in their logical order.
    pub rtl: bool,
}

/// A laid-out line (`PlacedLine`, `text-layout.ts:65`).
#[derive(Clone, PartialEq, Debug)]
pub struct PlacedLine {
    pub runs: Vec<PlacedRun>,
    /// Top of the line, EMU from the box top (always present in the TS output).
    pub top: f64,
    pub baseline: f64,
    pub height: f64,
    pub bullet: Option<PlacedBullet>,
    /// Index of the source paragraph (paragraph and unit animations).
    pub para: u32,
    /// The highlights, underlines and strikethroughs of the line (none with `SlidesRules::ts_text`: the runs say it).
    pub marks: Vec<super::marks::Mark>,
}

/// `TextLayoutResult` (`text-layout.ts:79`).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct TextLayoutResult {
    pub lines: Vec<PlacedLine>,
    /// Total height of the text block, EMU.
    pub total_h: f64,
}

/// `LayoutTextOptions` (`text-layout.ts:85`).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct LayoutTextOptions {
    pub ins_l: Option<f64>,
    pub ins_t: Option<f64>,
    pub ins_r: Option<f64>,
    pub ins_b: Option<f64>,
    pub default_sz_pt: Option<f64>,
    pub default_font: Option<Box<str>>,
    pub default_color: Option<CssColor>,
    pub default_anchor: Option<Box<str>>,
    /// The emphasis "font size" scale (animation), continuous, over the autofit's.
    pub size_scale: Option<f64>,
    /// The PowerPoint-over-TS switches (the layout reads `ts_first_baseline`); the emission passes the deck's.
    pub rules: crate::rules::SlidesRules,
    pub flow: Flow,
}

/// Why a layout pass gives no result.
#[derive(Clone, PartialEq, Debug)]
pub enum LayoutError {
    /// Measurements the table does not have: the shell answers them and the pass runs again.
    NeedMeasures(NeedMeasures),
    /// The TS throws here (`RangeError` of an endless `displayRuns` recursion): the painter skips the shape.
    Throws(&'static str),
}

/// `formatAutoNum` (`text-layout.ts:114`): the number of a `buAutoNum` in its scheme (common subset; the other
/// schemes print as `arabicPeriod`).
#[must_use]
pub fn format_auto_num(scheme: &str, n: i64) -> String {
    let roman = |v: i64| -> String {
        const TABLE: [(i64, &str); 13] = [
            (1000, "m"),
            (900, "cm"),
            (500, "d"),
            (400, "cd"),
            (100, "c"),
            (90, "xc"),
            (50, "l"),
            (40, "xl"),
            (10, "x"),
            (9, "ix"),
            (5, "v"),
            (4, "iv"),
            (1, "i"),
        ];
        let mut out = String::new();
        let mut x = v;
        for (val, sym) in TABLE {
            while x >= val {
                out.push_str(sym);
                x -= val;
            }
        }
        out
    };
    // String.fromCharCode(96 + ((v - 1) % 26) + 1): `%` keeps the dividend's sign (n = 0 gives '`')
    let alpha = |v: i64| -> String {
        let code = 96 + (v.wrapping_sub(1) % 26) + 1;
        let unit = u16::try_from(code.rem_euclid(65_536)).unwrap_or(0);
        char::from_u32(u32::from(unit)).map_or_else(|| '\u{FFFD}'.to_string(), |c| c.to_string())
    };
    let up = |s: String| uo_text::case::to_uppercase_str(&s);
    match scheme {
        "alphaLcPeriod" => format!("{}.", alpha(n)),
        "alphaUcPeriod" => format!("{}.", up(alpha(n))),
        "alphaLcParenR" => format!("{})", alpha(n)),
        "alphaUcParenR" => format!("{})", up(alpha(n))),
        "romanLcPeriod" => format!("{}.", roman(n)),
        "romanUcPeriod" => format!("{}.", up(roman(n))),
        "arabicParenR" => format!("{n})"),
        "arabicPlain" => format!("{n}"),
        _ => format!("{n}."),
    }
}

/// `cellBody` (render.ts:2160): a table cell's body as the text engine sees it: the cell's margins and anchor (the
/// application defaults 0.1" on the sides, 0.05" top and bottom, anchor at the TOP) and the table style's colour,
/// bold and italic where the run has none.
#[must_use]
pub fn cell_body(cell: &TableCell) -> Option<TextBody> {
    let src = cell.tx_body.as_deref()?;
    let mut tb = src.clone();
    tb.anchor = Some(cell.anchor.clone().unwrap_or_else(|| "t".into()));
    if let Some(v) = cell.vert.as_ref().filter(|v| !v.is_empty()) {
        tb.x_mut().vert = Some(v.clone());
    }
    tb.ins_l = Some(cell.mar_l.unwrap_or(91440.0));
    tb.ins_r = Some(cell.mar_r.unwrap_or(91440.0));
    tb.ins_t = Some(cell.mar_t.unwrap_or(45720.0));
    tb.ins_b = Some(cell.mar_b.unwrap_or(45720.0));
    if cell.tx_color.is_some() || cell.tx_bold.is_some() || cell.tx_italic.is_some() {
        for p in &mut tb.paragraphs {
            for r in &mut p.runs {
                if r.color.is_none() && cell.tx_color.is_some() {
                    r.color.clone_from(&cell.tx_color);
                }
                if r.bold.is_none() && cell.tx_bold.is_some() {
                    r.bold = cell.tx_bold;
                }
                if r.italic.is_none() && cell.tx_italic.is_some() {
                    r.italic = cell.tx_italic;
                }
            }
        }
    }
    Some(tb)
}

/// Lays out a body in the box `box_w × box_h` (EMU). Pure: depends only on the arguments.
pub fn layout_text_body(
    tb: &TextBody,
    box_w: f64,
    box_h: f64,
    measurer: Measurer,
    table: &MeasureTable,
    opts: &LayoutTextOptions,
) -> Result<TextLayoutResult, LayoutError> {
    let mut m = Meter::new(table, measurer, false);
    let out = layout(tb, box_w, box_h, &mut m, opts);
    let (missing, _) = m.into_missing();
    finish(out, missing)
}

/// The measurements this pass is missing (empty when [`layout_text_body`] can complete, or when it throws). While
/// any per-character advance is missing only those are asked; the kerning and whole-string widths of the true line
/// breaks follow in the next round.
#[must_use]
pub fn need_measures(
    tb: &TextBody,
    box_w: f64,
    box_h: f64,
    measurer: Measurer,
    table: &MeasureTable,
    opts: &LayoutTextOptions,
) -> Vec<MeasureReq> {
    let mut m = Meter::new(table, measurer, false);
    let _ = layout(tb, box_w, box_h, &mut m, opts);
    m.into_missing().0
}

/// [`layout_text_body`] that also returns every question the pass asked, answered or not (parity harnesses
/// compare it with the TS's `measureText` calls).
pub fn layout_text_body_traced(
    tb: &TextBody,
    box_w: f64,
    box_h: f64,
    measurer: Measurer,
    table: &MeasureTable,
    opts: &LayoutTextOptions,
) -> (Result<TextLayoutResult, LayoutError>, Vec<MeasureReq>) {
    let mut m = Meter::new(table, measurer, true);
    let out = layout(tb, box_w, box_h, &mut m, opts);
    let (missing, trace) = m.into_missing();
    let mut asked: Vec<MeasureReq> = trace.unwrap_or_default().into_iter().collect();
    asked.sort();
    (finish(out, missing), asked)
}

fn finish(out: Result<TextLayoutResult, LayoutError>, missing: Vec<MeasureReq>) -> Result<TextLayoutResult, LayoutError> {
    match out {
        Err(e) => Err(e),
        Ok(_) if !missing.is_empty() => Err(LayoutError::NeedMeasures(NeedMeasures(missing))),
        Ok(r) => Ok(r),
    }
}

// ------------------------------------------------------------------------------------------------ display runs

/// A display run (`DisplayRun`, text-layout.ts:139): the run as it will be DRAWN (caps, small caps, symbol fonts as
/// Unicode, superscript/subscript size), with the fields of its source run. `src` is `None` for the synthetic empty
/// run of a paragraph without characters (`{ text: '', sz }`).
struct DRun<'a> {
    src: Option<&'a Run>,
    text: String,
    sz: Option<f64>,
    font: Option<&'a str>,
    rise: Option<f64>,
    /// the size is this part of `sz` (superscript, small capitals), taken after the autofit has rounded `sz`
    /// (`!SlidesRules::ts_text`; else `sz` has it)
    part: f64,
    /// what the language of the run makes of the text (`!SlidesRules::ts_text`; else [`LangKind::Plain`])
    kind: LangKind,
    /// the stretch is drawn with the complex-script font of the language, not with the Latin one ([`font_stretches`])
    own: bool,
}

impl<'a> DRun<'a> {
    fn ex(&self) -> Option<&'a RunExtras> {
        self.src.and_then(|r| r.extras.as_deref())
    }
    fn bold(&self) -> bool {
        self.src.and_then(|r| r.bold).unwrap_or(false)
    }
    fn italic(&self) -> bool {
        self.src.and_then(|r| r.italic).unwrap_or(false)
    }
    fn lang(&self) -> &'a str {
        self.src.and_then(|r| r.lang.as_deref()).unwrap_or("")
    }
    fn spc(&self) -> Option<f64> {
        self.ex().and_then(|e| e.spc)
    }
}

/// Whether the host draws a symbol font's own codes (the font, or its open stand-in with the same codes and advances): the
/// host's answer ([`MeasureReq::SymbolFace`]), never asked under [`crate::rules::SlidesRules::ts_symbol_unicode`] (the TS
/// always converted) nor for a symbol font without a table (Monotype Sorts, Zapf Dingbats: PowerPoint's missing glyph).
struct SymbolCodes<'m, 't> {
    m: &'m mut Meter<'t>,
    rules: &'m crate::rules::SlidesRules,
}

impl SymbolCodes<'_, '_> {
    fn codes(&mut self, font: Option<&str>) -> bool {
        if self.rules.ts_symbol_unicode {
            return false;
        }
        match crate::symbol::symbol_font_of(font) {
            Some(_) => font.is_some_and(|f| self.m.symbol_face(f)),
            None => false,
        }
    }
}

/// `/[\uF020-\uF0FF]/`: the symbol area of the private use (Symbol, Wingdings codes 0x20–0xFF).
fn is_pua(c: char) -> bool {
    ('\u{F020}'..='\u{F0FF}').contains(&c)
}

fn is_thai(c: char) -> bool {
    ('\u{E00}'..='\u{E7F}').contains(&c)
}

/// `/\p{Ll}/u` over one code point.
fn is_ll(c: char) -> bool {
    uo_text::props::is_lowercase_letter(u32::from(c))
}

/// The complex-script font of the language of a run, when the host has it.
fn language_font<'a>(r: &'a Run, m: &mut Meter<'_>) -> Option<&'a str> {
    let ctx = r.extras.as_deref().and_then(|e| e.font_fallback.as_deref()).map(super::fallback::FallbackCtx::from)?;
    super::fallback::language_faces(&ctx, serif_family(r.font.as_deref().unwrap_or("")), ctx.cs.and_then(serifs))
        .into_iter()
        .find(|f| m.font_available(f))
}

/// The capitals of `cap`: PowerPoint has no more letters for it than there were (`ß`, `ﬁ` and `ŉ` stay).
fn capitals(text: &str, ppt: bool) -> String {
    if !ppt {
        return uo_text::case::to_uppercase_str(text);
    }
    let one = |c: char| {
        let up = uo_text::case::to_uppercase_str(c.encode_utf8(&mut [0; 4]));
        let mut all = up.chars();
        match (all.next(), all.next()) {
            (Some(u), None) => u,
            _ => c,
        }
    };
    text.chars().map(one).collect()
}

/// `displayRuns` (text-layout.ts:147) over one run view (`r` with `text`/`font`/`sz` possibly replaced by the
/// symbol-area split, which recurses as the TS does). `draws` answers whether the host draws a symbol font's own codes
/// ([`SymbolCodes`]): then the text stays in that font, as PowerPoint draws it, else it becomes Unicode in [`SYMBOL_FAMILY`].
#[allow(clippy::too_many_arguments)] // the TS function's arguments plus the host's answer
fn display_run<'a>(
    src: Option<&'a Run>,
    text: &str,
    font: Option<&'a str>,
    sz: Option<f64>,
    default_sz: f64,
    depth: u32,
    (kind, own): (LangKind, bool),
    draws: &mut SymbolCodes<'_, '_>,
    out: &mut Vec<DRun<'a>>,
) -> Result<(), LayoutError> {
    if depth > MAX_DISPLAY_DEPTH {
        return Err(LayoutError::Throws("RangeError"));
    }
    let ex = src.and_then(|r| r.extras.as_deref());
    if text == "\n" {
        out.push(DRun { src, text: text.to_string(), sz, font, rise: None, part: 1.0, kind, own });
        return Ok(());
    }
    let mut base = DRun { src, text: text.to_string(), sz, font, rise: None, part: 1.0, kind, own };
    let ppt = !draws.rules.ts_text;
    if is_symbol_font(font) {
        if draws.codes(font) {
            // the font's own glyphs: its codes, in the symbol area as Office keeps them (the PDF copies Office's text)
            base.text = uo_fonts::symbol::symbol_area_text(text);
        } else {
            base.text = symbol_text(font, text);
            base.font = Some(SYMBOL_FAMILY);
        }
    } else if text.chars().any(is_pua) {
        // symbol-area characters (U+F0xx) use the <a:sym> symbol font (Symbol without one): γ written as U+F067
        let sym = ex.and_then(|e| e.sym_font.as_deref());
        let sf = if sym.is_some() && is_symbol_font(sym) { sym } else { Some("Symbol") };
        // text.match(/[\uF020-\uF0FF]+|[^\uF020-\uF0FF]+/g)
        let mut start = 0usize;
        let mut chars = text.char_indices().peekable();
        while let Some((_, c)) = chars.next() {
            let pua = is_pua(c);
            let end = match chars.peek() {
                Some(&(_, d)) if is_pua(d) == pua => continue,
                Some(&(j, _)) => j,
                None => text.len(),
            };
            let m = text.get(start..end).unwrap_or("");
            start = end;
            if pua && draws.codes(sf) {
                display_run(src, m, sf, sz, default_sz, depth + 1, (kind, own), draws, out)?;
            } else if pua {
                display_run(src, &symbol_text(sf, m), Some(SYMBOL_FAMILY), sz, default_sz, depth + 1, (kind, own), draws, out)?;
            } else {
                display_run(src, m, font, sz, default_sz, depth + 1, (kind, own), draws, out)?;
            }
        }
        return Ok(());
    }
    if let Some(b) = ex.and_then(|e| e.baseline).filter(|b| *b != 0.0 && !b.is_nan()) {
        let s = sz.unwrap_or(default_sz);
        if ppt {
            base.part = 2.0 / 3.0;
        } else {
            base.sz = Some((s * 2.0) / 3.0);
        }
        base.rise = Some(b * s);
    }
    if ppt && base.text.chars().any(is_thai) {
        // Thai that falls to Leelawadee UI is drawn larger, to be as large as in the Thai fonts
        let cap = ex.and_then(|e| e.cap.as_deref());
        let fb = ex.and_then(|e| e.font_fallback.as_deref());
        let face = fb.map(|fb| super::measure::encode_face(font.unwrap_or(""), fb));
        let family = drawing_family('ก', face.as_deref().or(font).unwrap_or(""));
        if family.as_deref() == Some("Leelawadee UI") {
            let text = if matches!(cap, Some("all" | "small")) { capitals(&base.text, true) } else { std::mem::take(&mut base.text) };
            let mut rest = text.as_str();
            while let Some(first) = rest.chars().next() {
                let thai = is_thai(first);
                let end = rest.find(|c| is_thai(c) != thai).unwrap_or(rest.len());
                let (a, b) = rest.split_at(end);
                let part = if thai { base.part * 1.4 } else { base.part };
                out.push(DRun { src: base.src, text: a.to_string(), sz: base.sz, font: base.font, rise: base.rise, part, kind, own });
                rest = b;
            }
            return Ok(());
        }
    }
    match ex.and_then(|e| e.cap.as_deref()) {
        Some("all") => {
            base.text = capitals(&base.text, ppt);
            out.push(base);
        }
        Some("small") => {
            let s = base.sz.unwrap_or(default_sz);
            // base.text.match(/[^\p{Ll}]+|\p{Ll}+/gu): maximal runs of lower-case letters and of the rest
            let t = std::mem::take(&mut base.text);
            let mut start = 0usize;
            let mut it = t.char_indices().peekable();
            while let Some((_, c)) = it.next() {
                let lower = is_ll(c);
                if matches!(it.peek(), Some(&(_, d)) if is_ll(d) == lower) {
                    continue;
                }
                let end = it.peek().map_or(t.len(), |&(j, _)| j);
                let m = t.get(start..end).unwrap_or("");
                start = end;
                if lower {
                    out.push(DRun {
                        src: base.src,
                        text: capitals(m, ppt),
                        sz: if ppt { base.sz } else { Some(s * 0.8) },
                        font: base.font,
                        rise: base.rise,
                        // a raised or lowered text is not reduced twice
                        part: match (ppt, base.rise) {
                            (true, None) => base.part * 0.8,
                            (true, _) => base.part,
                            _ => 1.0,
                        },
                        kind,
                        own,
                    });
                } else {
                    out.push(DRun {
                        src: base.src,
                        text: m.to_string(),
                        sz: base.sz,
                        font: base.font,
                        rise: base.rise,
                        part: base.part,
                        kind,
                        own,
                    });
                }
            }
        }
        _ => out.push(base),
    }
    Ok(())
}

// ------------------------------------------------------------------------------------------------ break units

/// CJK ideographs, kana, punctuation and full-width forms (Hangul excluded): a line breaks between any two of them
/// (measured, syn-a-tbl6 #6/#7, syn-a-tbl8 #6). One UTF-16 unit: an astral character never matches.
fn is_cjk(c: char) -> bool {
    matches!(u32::from(c), 0x2E80..=0x2FFF | 0x3000..=0x303F | 0x3040..=0x30FF | 0x3100..=0x312F | 0x3190..=0x31FF | 0x3400..=0x4DBF
        | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0xFE30..=0xFE4F | 0xFF00..=0xFFEF)
}

const KINSOKU_NO_START: &str = "!%),.:;?]}¢°’”‰′″℃、。々〉》」』】〕ぁぃぅぇぉっゃゅょゎゕゖ゛゜ゝゞァィゥェォッャュョヮヵヶ・ーヽヾ！％），．：；？］｝｡｣､･ｧｨｩｪｫｬｭｮｯｰﾞﾟ￠";
const KINSOKU_NO_END: &str = "$([\\{£¥‘“〈《「『【〔＄（［｛｢￡￥";
const KINSOKU_HANG: &str = "、。，．､｡";

/// What may not start a line of Chinese text: the closing signs, and not the signs of percent, the middle dot of Japanese nor
/// the small and the long kana (`slides/text/hanging*`).
const NO_START_ZH: &str = "!),.:;?]}¢°’”‰′″℃、。々〉》」』】〕！），．：；？］｝｡｣､…—·";

/// The signs that hang past the margin in the language of their run, one at the end of a line (`slides/text/hanging*`).
fn hanging(lang: &str) -> &'static str {
    match lang.as_bytes().first().map(u8::to_ascii_lowercase) {
        Some(b'z') => "、。，．！？：；）」』】》〉〕］｝”’.,!?:;)]}",
        Some(b'k') => ".,!?)]}”’。，、．！？）」』】》",
        _ => "、。，．.,",
    }
}

/// `/^(ja|zh|ko)\b/i`.
fn ea_lang(lang: &str) -> bool {
    let b = lang.as_bytes();
    let (Some(a), Some(c)) = (b.first(), b.get(1)) else { return false };
    let two = [a.to_ascii_lowercase(), c.to_ascii_lowercase()];
    matches!(&two, b"ja" | b"zh" | b"ko") && !b.get(2).is_some_and(|d| d.is_ascii_alphanumeric() || *d == b'_')
}

/// After these dashes a line may break (measured, syn-b-e19); not after ‐ ‑ or the soft hyphen.
fn break_after(c: char) -> bool {
    matches!(c, '-' | '–' | '—')
}

const SOFT_HYPHEN: char = '\u{ad}';

/// What `latinLnBrk="1"` lets a line break before: a letter of its own (no mark, no syllable of a complex script).
fn is_letter(c: char) -> bool {
    matches!(u32::from(c), 0x21..=0x02FF | 0x0370..=0x058F | 0x1E00..=0x1FFF | 0xAC00..=0xD7A3)
}

/// The characters of a run as they are drawn: no soft hyphens, and the non-breaking hyphen is the font's hyphen.
fn drawn(text: &str) -> Cow<'_, str> {
    if text.contains([SOFT_HYPHEN, '\u{2011}']) {
        Cow::Owned(text.chars().filter(|c| *c != SOFT_HYPHEN).map(|c| if c == '\u{2011}' { '-' } else { c }).collect())
    } else {
        Cow::Borrowed(text)
    }
}

/// The text of a run as it is measured: Arabic written from the left (in a run marked as Chinese, Japanese or Korean) joins its letters
/// the other way round, which gives them other widths.
fn shown<'t>(text: &'t str, r: &DRun<'_>) -> Cow<'t, str> {
    let joins = |c: char| uo_text::bidi::bidi_class(u32::from(c)) == uo_text::bidi::BidiClass::AL;
    if r.kind.east_asian() && text.chars().any(joins) { Cow::Owned(format!("\u{202d}{}", drawn(text))) } else { drawn(text) }
}

/// The mark that keeps the painters from ordering a text at the level `lvl` again, where its letters are not written that way by
/// themselves: Latin and Han from the right, Hebrew and Arabic from the left.
fn direction_mark(text: &str, lvl: u8) -> Option<char> {
    use uo_text::bidi::{BidiClass, bidi_class};
    let has = |of: fn(BidiClass) -> bool| text.chars().any(|c| of(bidi_class(u32::from(c))));
    if lvl & 1 == 1 && has(|c| c == BidiClass::L) {
        Some('\u{202e}')
    } else if lvl & 1 == 0 && has(|c| matches!(c, BidiClass::R | BidiClass::AL)) {
        Some('\u{202d}')
    } else {
        None
    }
}

/// A space that hosts a break (not TAB nor no-break space).
fn is_space(c: char) -> bool {
    c != '\t' && c != '\u{a0}' && is_js_space(c)
}

/// The class of a UTF-16 unit for the break test: an astral character is a surrogate pair, and a surrogate is
/// neither space, dash, no-break space nor CJK, which is what the TS sees at both of its units (U+FFFF stands for it).
fn unit_class(c: char) -> char {
    if u32::from(c) > 0xFFFF { '\u{FFFF}' } else { c }
}

/// A piece of a unit: text and its display run, and where the text starts in the run's text (bytes; the bidi of a line
/// finds each piece's levels by it).
#[derive(Clone)]
struct Piece {
    text: String,
    run: usize,
    at: usize,
}

/// `breakUnits` (text-layout.ts:236): the paragraph's break units.
///
/// `soft`: a line may break after a soft hyphen (`!SlidesRules::ts_text`); `letters`: and between any two letters
/// (`latinLnBrk="1"`).
///
/// Where the text of the runs may be broken between letters depends on their language (`soft`: as PowerPoint does): Korean only at
/// spaces and dashes, any other one between Hangul syllables too, and beside the numbers in circles and brackets.
fn break_units(runs: &[DRun<'_>], soft: bool, letters: bool) -> Vec<Vec<Piece>> {
    let mut out: Vec<Vec<Piece>> = Vec::new();
    let mut cur: Vec<Piece> = Vec::new();
    // `prev`: the last unit of the previous run (None = '')
    let mut prev: Option<char> = None;
    // the current run of spaces has a no-break space: "ipsum.  dolor" breaks nowhere (measured, syn-b-e23)
    let mut nb = false;
    fn close(out: &mut Vec<Vec<Piece>>, cur: &mut Vec<Piece>, prev: &mut Option<char>, nb: &mut bool) {
        if !cur.is_empty() {
            out.push(std::mem::take(cur));
        }
        *prev = None;
        *nb = false;
    }
    for (ri, r) in runs.iter().enumerate() {
        let cjk = |c: char| match r.kind {
            LangKind::Korean => false,
            _ if soft => is_cjk(c) || matches!(u32::from(c), 0x1100..=0x11FF | 0x2460..=0x24FF | 0x3130..=0x318F | 0xAC00..=0xD7A3),
            _ => is_cjk(c),
        };
        if r.text == "\n" {
            close(&mut out, &mut cur, &mut prev, &mut nb);
            out.push(vec![Piece { text: "\n".into(), run: ri, at: 0 }]);
            continue;
        }
        let t = r.text.as_str();
        let mut start = 0usize;
        let mut last: Option<char> = None; // the unit before i inside this run
        // between the words of Thai, in a run of any language, between Thai and a Latin letter, and to Thai
        // from a digit or a closing bracket (`slides/text/thai-mix`: not from Thai to a digit or to an opening bracket)
        let thai = if soft && t.chars().any(is_thai) { uo_text::thai::breaks(t) } else { Vec::new() };
        for (i, c0) in t.char_indices() {
            let c = unit_class(c0);
            if c0 == '\t' {
                if i > start {
                    cur.push(Piece { text: t.get(start..i).unwrap_or("").into(), run: ri, at: start });
                }
                close(&mut out, &mut cur, &mut prev, &mut nb);
                out.push(vec![Piece { text: "\t".into(), run: ri, at: i }]);
                start = i + 1;
                last = Some('\t');
                continue;
            }
            let p = if i > start { last } else { prev };
            if let Some(p) = p
                && !is_space(c)
                && c != '\u{a0}'
                && ((is_space(p) && !nb)
                    || break_after(p)
                    || (soft && p == SOFT_HYPHEN)
                    || (i > 0 && thai.binary_search(&i).is_ok())
                    || (letters && is_letter(c))
                    || (soft
                        && ((is_thai(p) && latin_letter(c))
                            || ((latin_letter(p) || matches!(p, '0'..='9' | ')' | ']' | '}')) && is_thai(c))))
                    || (p != '\u{a0}' && !is_space(p) && (cjk(c) || cjk(p))))
            {
                if i > start {
                    cur.push(Piece { text: t.get(start..i).unwrap_or("").into(), run: ri, at: start });
                }
                close(&mut out, &mut cur, &mut prev, &mut nb);
                start = i;
            }
            if c == '\u{a0}' {
                nb = true;
            } else if !is_space(c) {
                nb = false;
            }
            last = Some(c);
        }
        if t.len() > start {
            cur.push(Piece { text: t.get(start..).unwrap_or("").into(), run: ri, at: start });
            prev = t.chars().next_back().map(unit_class);
        }
    }
    close(&mut out, &mut cur, &mut prev, &mut nb);
    out
}

// ------------------------------------------------------------------------------------------------ the layout

/// The size scales: the recorded autofit's (`fontScale`) and a continuous extra one (animated emphasis).
#[derive(Clone, Copy)]
struct SizeScale {
    auto: f64,
    extra: f64,
}

/// The effective size: the autofit rounds the scaled size to the whole POINT (measured, syn-b-e23: 46 × 90% → 41).
fn scaled_sz(sz: f64, sc: SizeScale) -> f64 {
    (if sc.auto != 1.0 { max(1.0, round(sz * sc.auto)) } else { sz }) * sc.extra
}

struct Env<'o> {
    sc: SizeScale,
    default_sz: f64,
    default_font: &'o str,
    /// `!SlidesRules::ts_text`
    ppt: bool,
    /// the letters stand one below the other ([`Flow::Stacked`])
    stacked: bool,
}

/// The size of a run (pt) under the scales.
fn size_of(r: &DRun<'_>, env: &Env<'_>) -> f64 {
    scaled_sz(r.sz.unwrap_or(env.default_sz), env.sc) * r.part
}

fn font_of(r: &DRun<'_>, env: &Env<'_>) -> LayoutFont {
    let size_pt = size_of(r, env);
    let kern_at = r.src.and_then(|s| s.kern);
    // kern="1200": kerning pairs only from 12 pt on; without kern (or 0), never
    let family = r.font.unwrap_or(env.default_font);
    let kern = kern_at.is_some_and(|k| k > 0.0 && size_pt >= k) && !(env.ppt && super::face_numbers::no_kern_table(family));
    // the run's fallback context (only present under `!ts_fallback_fonts`) rides in the face name; a display run whose
    // face was converted (symbol fonts) keeps the plain family
    let own = r.own || r.src.is_some_and(|s| s.font.as_deref().is_none_or(|f| f == family));
    let fb = r.ex().and_then(|e| e.font_fallback.as_deref()).filter(|_| own);
    let family: Box<str> = match fb {
        Some(fb) => super::measure::encode_face(family, fb).into(),
        None => family.into(),
    };
    LayoutFont { family, size_pt, bold: r.bold(), italic: r.italic(), kern }
}

fn mfont(f: &LayoutFont) -> MFont<'_> {
    MFont { family: &f.family, size_pt: f.size_pt, bold: f.bold, italic: f.italic, kern: f.kern }
}

/// `[...text].length`.
fn cp_len(s: &str) -> f64 {
    s.chars().count() as f64
}

/// `measureEmu`.
fn measure_emu(m: &mut Meter<'_>, text: &str, f: &LayoutFont) -> f64 {
    m.measure(text, &mfont(f)) * EMU_PER_POINT
}

/// The character spacing of a raised or lowered text, and of small capitals, is reduced with it (`!SlidesRules::ts_text`, whose size
/// is in `part`; the TS reduced only the raised and the lowered).
fn spc_part(r: &DRun<'_>, ppt: bool) -> f64 {
    if ppt {
        min(r.part, 1.0)
    } else if r.rise.is_some() && r.part != 1.0 {
        2.0 / 3.0
    } else {
        1.0
    }
}

/// `measureRun`: with the character spacing (`spc`; the autofit does NOT scale it — measured, syn-b-e27).
fn measure_run(m: &mut Meter<'_>, text: &str, r: &DRun<'_>, f: &LayoutFont, env: &Env<'_>) -> f64 {
    let sc = env.sc;
    let spc = r.spc().filter(|s| *s != 0.0 && !s.is_nan()).map(|s| s * spc_part(r, env.ppt));
    let text = if env.ppt { shown(text, r) } else { Cow::Borrowed(text) };
    let text = text.as_ref();
    if env.stacked {
        let mut cells = Cells::new(f);
        return uo_text::grapheme::graphemes(text)
            .map(|g| cells.of(first_char(g)).0 * EMU_PER_POINT + spc.map_or(0.0, |s| s * EMU_PER_POINT * sc.extra))
            .sum();
    }
    // the letters of a raised or lowered text are not rounded one by one (`slides/text/decoration`, b6a/0021), but an autofit's
    // are (`slides/text/autofit`)
    let width = if env.ppt && r.rise.is_some() && sc.auto == 1.0 {
        const FINE: f64 = 256.0;
        measure_emu(m, text, &LayoutFont { size_pt: f.size_pt * FINE, ..f.clone() }) / FINE
    } else {
        measure_emu(m, text, f)
    };
    width + spc.map_or(0.0, |s| s * EMU_PER_POINT * sc.extra * cp_len(text))
}

fn first_char(g: &str) -> char {
    g.chars().next().unwrap_or(' ')
}

/// The cells of the letters of a run of stacked text, looked up again only for a letter another font draws.
struct Cells<'f> {
    font: &'f LayoutFont,
    families: Families<'f>,
    /// of the last letter: what decides its font, whether it is a space; its cell and the descent of its font, pt
    last: Option<((Drawer, bool), (f64, f64))>,
}

impl<'f> Cells<'f> {
    fn new(font: &'f LayoutFont) -> Cells<'f> {
        Cells { font, families: Families::new(&font.family), last: None }
    }

    /// The cell of a letter and the descent of the font that draws it, pt.
    fn of(&mut self, c: char) -> (f64, f64) {
        let key = (self.families.drawer(c), c == ' ');
        if let Some((_, v)) = self.last.filter(|l| l.0 == key) {
            return v;
        }
        let family = self.families.drawing(c);
        let n = super::face_numbers::face_numbers(family.unwrap_or(&self.font.family), self.font.bold, self.font.italic);
        let v = (cell(c, &n, family.is_some(), self.font.size_pt), n.descent / 1000.0 * self.font.size_pt);
        self.last = Some((key, v));
        v
    }
}

/// How far a letter takes the pen down in stacked text, pt, in whole dots of 1/600 inch: the line of its font and a sixth of it
/// more (measured in Liberation Sans, Serif and Mono, Carlito and Caladea from 12 to 40 pt: `slides/text/stacked`). A
/// letter of the font of another script (`other`) has the line with its gap and 0.15 em (Yu Gothic: `slides/text/vertical`).
fn cell(c: char, n: &super::face_numbers::FaceNumbers, other: bool, size_pt: f64) -> f64 {
    let dots = |part: f64| round(part * size_pt * 600.0 / 72.0 / 1000.0);
    let cell = if other {
        n.line.iter().map(|v| dots(*v)).sum::<f64>() + dots(150.0)
    } else {
        // (a space is 3 dots less at 18 pt and 1 or 2 more at 40: an approximation)
        floor((dots(n.ascent) + dots(n.descent)) * 7.0 / 6.0) - if c == ' ' { 3.0 } else { 0.0 }
    };
    cell * 72.0 / 600.0
}

/// The East Asian and the complex-script fonts whose numbers are known, by the script they have.
fn has_script(family: &str, c: char) -> bool {
    use uo_fonts::catalog::script_fallbacks::{Script, script_of};
    let name = super::face_numbers::english(family);
    let is = |names: &[&str]| names.iter().any(|n| n.eq_ignore_ascii_case(name));
    match script_of(u32::from(c)) {
        Some(Script::Arab) => is(&["arial", "times new roman", "courier new", "tahoma", "segoe ui", "microsoft sans serif"]),
        Some(Script::Hebr) => is(&[
            "arial",
            "times new roman",
            "courier new",
            "tahoma",
            "segoe ui",
            "microsoft sans serif",
            "liberation sans",
            "liberation serif",
            "liberation mono",
        ]),
        // the fonts of Japanese and Chinese have no Hangul (`slides/text/lang-breaks`)
        Some(Script::Hang)
            if is(&[
                "ms gothic",
                "ms pgothic",
                "ms ui gothic",
                "ms mincho",
                "ms pmincho",
                "yu gothic",
                "yu gothic ui",
                "yu mincho",
                "meiryo",
                "meiryo ui",
                "simsun",
                "nsimsun",
                "simhei",
                "dengxian",
                "microsoft yahei",
                "microsoft jhenghei",
                "mingliu",
                "pmingliu",
            ]) =>
        {
            false
        }
        // a latin font of the list has no other script
        _ => ![
            "arial",
            "times new roman",
            "courier new",
            "liberation sans",
            "liberation serif",
            "liberation mono",
            "carlito",
            "caladea",
            "calibri",
            "calibri light",
            "cambria",
            "aptos",
            "aptos display",
            "aptos narrow",
            "verdana",
            "georgia",
            "tahoma",
            "segoe ui",
            "trebuchet ms",
        ]
        .iter()
        .any(|n| n.eq_ignore_ascii_case(family)),
    }
}

/// The family PowerPoint draws `c` with where that is not the run's own (`face`: its name with the fallback context): the one of
/// the East Asian or complex-script slot, else the first of the script's defaults. `None`: a latin character.
fn drawing_family(c: char, face: &str) -> Option<Box<str>> {
    Families::new(face).drawing(c).map(Into::into)
}

/// What decides the font of a character, whatever the run: its class in the run, its script, and whether it is Bopomofo.
#[derive(Clone, Copy, PartialEq)]
struct Drawer(super::fallback::CharClass, Option<uo_fonts::catalog::script_fallbacks::Script>, bool);

/// [`drawing_family`] of the characters of a run, looked up again only where the [`Drawer`] changes.
struct Families<'f> {
    face: &'f str,
    /// the family and the fallback context `face` has, split when the first letter asks
    split: Option<(&'f str, Option<crate::model::FontFallback>)>,
    last: Option<(Drawer, Option<Box<str>>)>,
}

impl<'f> Families<'f> {
    fn new(face: &'f str) -> Families<'f> {
        Families { face, split: None, last: None }
    }

    fn drawer(&mut self, c: char) -> Drawer {
        use super::fallback::{CharClass, FallbackCtx, bopomofo, char_class};
        let u = u32::from(c);
        if u < 0x0590 && !super::fallback::asian_sign(u) {
            return Drawer(CharClass::Latin, None, false);
        }
        let (_, own) = self.split.get_or_insert_with(|| super::measure::split_face(self.face));
        let ctx = own.as_ref().map(FallbackCtx::from).unwrap_or_default();
        Drawer(char_class(u, &ctx), uo_fonts::catalog::script_fallbacks::script_of(u), bopomofo(u))
    }

    fn drawing(&mut self, c: char) -> Option<&str> {
        let key = self.drawer(c);
        if key.0 == super::fallback::CharClass::Latin {
            return None;
        }
        if self.last.as_ref().is_none_or(|l| l.0 != key) {
            let (family, own) = self.split.get_or_insert_with(|| super::measure::split_face(self.face));
            let ctx = own.as_ref().map(super::fallback::FallbackCtx::from).unwrap_or_default();
            self.last = Some((key, family_of(c, key.0, family, &ctx)));
        }
        self.last.as_ref().and_then(|l| l.1.as_deref())
    }
}

fn family_of(c: char, class: super::fallback::CharClass, family: &str, ctx: &super::fallback::FallbackCtx<'_>) -> Option<Box<str>> {
    use super::fallback::{CharClass, fallback_families};
    match class {
        CharClass::Latin => return None,
        CharClass::EastAsian if has_script(family, c) => return None,
        _ => {}
    }
    let serif = serif_family(family);
    let slot = super::fallback::slot_face(u32::from(c), ctx);
    // Office fetches these from its cloud for a run that names them, not for a character another font lacks
    let absent = |f: &str| (f.eq_ignore_ascii_case("MS Mincho") || f.eq_ignore_ascii_case("PMingLiU")) && slot != Some(f);
    fallback_families(u32::from(c), ctx, serif).into_iter().find(|f| has_script(f, c) && !absent(f)).map(Into::into)
}

/// Whether a family has serifs, where its name tells.
fn serifs(family: &str) -> Option<bool> {
    let sans = ["aptos", "arial", "calibri", "carlito", "liberation sans", "segoe ui", "tahoma", "trebuchet ms", "verdana"];
    if serif_family(family) { Some(true) } else { sans.iter().any(|n| n.eq_ignore_ascii_case(family)).then_some(false) }
}

/// The Latin families with serifs.
fn serif_family(family: &str) -> bool {
    [
        "times new roman",
        "liberation serif",
        "cambria",
        "caladea",
        "georgia",
        "garamond",
        "constantia",
        "book antiqua",
        "bookman old style",
        "century",
        "palatino linotype",
    ]
    .iter()
    .any(|n| n.eq_ignore_ascii_case(family))
}

/// Whether an East Asian character stands upright in a turned line (`eaVert`, `mongolianVert`); the brackets and the long marks
/// turn with it.
#[must_use]
pub fn upright_glyph(c: char) -> bool {
    let turned = matches!(u32::from(c), 0x3008..=0x3011 | 0x3014..=0x301F | 0x30FC | 0xFF08 | 0xFF09 | 0xFF0D | 0xFF1A..=0xFF1E
        | 0xFF3B..=0xFF3D | 0xFF3F | 0xFF5B..=0xFF60 | 0xFF62 | 0xFF63 | 0xFFE3);
    !turned && (is_cjk(c) || matches!(u32::from(c), 0x1100..=0x11FF | 0x3130..=0x318F | 0xAC00..=0xD7A3))
}

/// Where the glyphs of the upright characters of a run start in a turned line, from the line's pen and baseline.
pub(crate) struct Uprights<'f> {
    font: &'f LayoutFont,
    families: Families<'f>,
    own: super::face_numbers::FaceNumbers,
    last: Option<(Drawer, (f64, f64))>,
}

impl<'f> Uprights<'f> {
    pub(crate) fn new(font: &'f LayoutFont) -> Uprights<'f> {
        let own = super::face_numbers::face_numbers(&font.family, font.bold, font.italic);
        Uprights { font, families: Families::new(&font.family), own, last: None }
    }

    /// How far along (its ascent) and how far below the baseline of the run, EMU.
    pub(crate) fn origin(&mut self, c: char) -> (f64, f64) {
        let key = self.families.drawer(c);
        if let Some((_, v)) = self.last.filter(|l| l.0 == key) {
            return v;
        }
        let f = self.font;
        let n = super::face_numbers::face_numbers(self.families.drawing(c).unwrap_or(&f.family), f.bold, f.italic);
        let em = f.size_pt * EMU_PER_POINT / 1000.0;
        // both are centred across the line
        let v = (n.ascent * em, ((n.ascent + n.descent) - (self.own.ascent - self.own.descent)) / 2.0 * em);
        self.last = Some((key, v));
        v
    }
}

/// The ascent and the descent of the font of a run, EMU.
fn real_box(f: &LayoutFont) -> (f64, f64) {
    let n = super::face_numbers::face_numbers(&f.family, f.bold, f.italic);
    let em = f.size_pt * EMU_PER_POINT / 1000.0;
    (n.ascent * em, n.descent * em)
}

/// How far the baseline of a run is from the middle of a turned East Asian line, EMU.
fn off_middle(f: &LayoutFont) -> f64 {
    let n = super::face_numbers::face_numbers(&f.family, f.bold, f.italic);
    (n.ascent - n.descent) / 2.0 * f.size_pt * EMU_PER_POINT / 1000.0
}

/// The tab stops of a paragraph (`tabTo`, text-layout.ts:384).
struct TabCtx<'a> {
    p: &'a Paragraph,
    def_tab: f64,
    indent: f64,
    mar_l: f64,
}

impl TabCtx<'_> {
    fn tab_to(&self, x_rel: f64, seg: (f64, f64), first: bool) -> f64 {
        let mut next = if self.def_tab > 0.0 { (floor(x_rel / self.def_tab) + 1.0) * self.def_tab } else { x_rel };
        let mut algn = "l";
        for t in self.p.x().tabs.as_deref().unwrap_or(&[]) {
            if t.pos > x_rel + 1.0 || (first && t.pos >= x_rel - 1.0) {
                next = t.pos;
                algn = &t.algn;
                break;
            }
        }
        if self.indent < 0.0 && x_rel < self.mar_l - 1.0 && self.mar_l < next {
            return self.mar_l;
        }
        match algn {
            "r" => max(x_rel, next - seg.0),
            "ctr" => max(x_rel, next - seg.0 / 2.0),
            "dec" => max(x_rel, next - seg.1),
            _ => next,
        }
    }
}

/// What a language puts between the thousands of a number: a comma, a period or neither of them (a space, an apostrophe).
fn thousands_sign(lang: &str) -> Option<char> {
    let lang = lang.to_ascii_lowercase().replace('_', "-");
    let main = lang.split('-').next().unwrap_or("");
    match lang.as_str() {
        "en-za" | "de-at" | "de-ch" | "de-li" | "it-ch" | "es-cr" | "pt-pt" => return None,
        "es-mx" | "es-us" | "es-pr" | "es-do" | "es-gt" | "es-hn" | "es-ni" | "es-pa" | "es-pe" | "es-sv" | "es-419" => return Some(','),
        "fr-be" => return Some('.'),
        _ => {}
    }
    match main {
        "" | "en" | "ja" | "zh" | "ko" | "he" | "th" | "ar" | "fa" | "ur" | "hi" | "bn" | "gu" | "kn" | "ml" | "mr" | "ne" | "or"
        | "pa" | "si" | "ta" | "te" | "as" | "kok" | "sa" | "am" | "sw" | "ms" | "fil" | "cy" | "ga" | "mt" | "mn" | "my" | "km" | "hy"
        | "zu" => Some(','),
        "pt" | "es" | "de" | "it" | "nl" | "da" | "id" | "tr" | "ro" | "vi" | "el" | "hr" | "sr" | "bs" | "sl" | "ca" | "eu" | "gl"
        | "is" | "fo" | "fy" | "az" | "mk" | "lo" => Some('.'),
        _ => None,
    }
}

/// Where a decimal tab puts its place in `text`: behind the whole part of the first number (digits and the thousands sign of
/// the language), or at the first period or comma that is not that sign when no digit is before it. `digits`: whether a digit
/// was seen, in the pieces before too. Measured in 64 languages (`slides/text/decimal-tab*`).
fn number_end(text: &str, lang: &str, digits: &mut bool) -> Option<usize> {
    let group = thousands_sign(lang);
    for (i, c) in text.char_indices() {
        if c.is_ascii_digit() {
            *digits = true;
        } else if Some(c) != group && (*digits || c == '.' || c == ',') {
            return Some(i);
        }
    }
    None
}

/// `segOf`: the width of the stretch after a tab and its part before the decimal separator.
///
/// In a Hebrew or Arabic run of a paragraph that runs from the left (`from_left`) the space after the number stands before it.
fn seg_of(m: &mut Meter<'_>, items: &[Piece], from: usize, runs: &[DRun<'_>], env: &Env<'_>, from_left: bool) -> (f64, f64) {
    let mut w_all = 0.0;
    let mut w_dec = -1.0;
    let mut digits = false;
    for (k, it) in items.iter().skip(from).enumerate() {
        if it.text == "\t" || it.text == "\n" {
            break;
        }
        let Some(r) = runs.get(it.run) else { continue };
        let fo = font_of(r, env);
        if w_dec < 0.0
            && let Some(ix) = if env.ppt { number_end(&it.text, r.lang(), &mut digits) } else { it.text.find(['.', ',']) }
        {
            w_dec = w_all + measure_run(m, it.text.get(..ix).unwrap_or(""), r, &fo, env);
            if from_left && r.kind.rtl() {
                let of_number = |c: char| c.is_ascii_digit() || matches!(c, '.' | ',');
                let same = items.iter().skip(from + k + 1).take_while(|n| n.run == it.run && !matches!(&*n.text, "\t" | "\n"));
                let after: String = it.text.get(ix..).into_iter().chain(same.map(|n| &*n.text)).collect();
                let rest = after.trim_start_matches(of_number);
                let blank = rest.len() - rest.trim_start_matches(is_js_space).len();
                w_dec += measure_run(m, rest.get(..blank).unwrap_or(""), r, &fo, env);
            }
        }
        w_all += measure_run(m, &it.text, r, &fo, env);
    }
    (w_all, if w_dec < 0.0 { w_all } else { w_dec })
}

/// A line before materialization (`ProtoLine`).
struct ProtoLine {
    runs: Vec<Piece>,
    mar_l: f64,
    align: Box<str>,
    bullet: Option<PlacedBullet>,
    para: usize,
    /// The bullet's width (EMU), which a right-to-left paragraph mirrors around.
    bullet_w: f64,
    /// The width of the sign that hangs past the margin (EMU).
    hang: f64,
    /// The run of the break that ends a line without characters.
    broken: Option<usize>,
}

/// `unitW`: the width of a unit and the part of it WITHOUT the trailing spaces (which hang past the line).
fn unit_w(m: &mut Meter<'_>, u: &[Piece], runs: &[DRun<'_>], env: &Env<'_>) -> (f64, f64) {
    let mut w = 0.0;
    let mut trail = 0.0;
    let mut trailing = true;
    for pc in u.iter().rev() {
        let Some(r) = runs.get(pc.run) else { continue };
        let f = font_of(r, env);
        let full = measure_run(m, &pc.text, r, &f, env);
        w += full;
        if trailing {
            let core = trim_end(&pc.text);
            trail += full - if core.is_empty() { 0.0 } else { measure_run(m, core, r, &f, env) };
            if !core.is_empty() {
                trailing = false;
            }
        }
    }
    (w, w - trail)
}

/// The last UTF-16 unit of a string as `String.fromCodePoint(s.codePointAt(s.length - 1))` gives it: a BMP
/// character, or the lone low surrogate of an astral one (written U+FFFD, decision B3-3); always one unit.
fn last_unit(s: &str) -> char {
    match s.chars().next_back() {
        Some(c) if u32::from(c) > 0xFFFF => '\u{FFFD}',
        Some(c) => c,
        None => ' ',
    }
}

fn layout(tb: &TextBody, box_w: f64, box_h: f64, m: &mut Meter<'_>, opts: &LayoutTextOptions) -> Result<TextLayoutResult, LayoutError> {
    let ins_l = tb.ins_l.or(opts.ins_l).unwrap_or(DEF_INS_L);
    let ins_t = tb.ins_t.or(opts.ins_t).unwrap_or(DEF_INS_T);
    let ins_r = tb.ins_r.or(opts.ins_r).unwrap_or(DEF_INS_R);
    let ins_b = tb.ins_b.or(opts.ins_b).unwrap_or(DEF_INS_B);
    let default_sz = opts.default_sz_pt.unwrap_or(18.0);
    let default_font: &str = opts.default_font.as_deref().unwrap_or("Calibri");
    let default_color = opts.default_color.clone().unwrap_or_else(|| CssColor::new("#000000"));
    let sc = SizeScale { auto: tb.x().font_scale.unwrap_or(1.0), extra: opts.size_scale.unwrap_or(1.0) };
    // the continuous factor (character spacing, superscript)
    let font_scale = sc.auto * sc.extra;
    let ppt = !opts.rules.ts_text;
    m.hebrew = ppt;
    let reduction = tb.x().ln_spc_reduction.unwrap_or(0.0);
    let line_factor = LINE_FACTOR * (1.0 - reduction);
    // insets wider than the box leave a line in the middle of what they cross
    let (ins_l, ins_r) = if ppt { crossed(ins_l, ins_r, box_w) } else { (ins_l, ins_r) };
    let (ins_t, ins_b) = if ppt { crossed(ins_t, ins_b, box_h) } else { (ins_t, ins_b) };
    let usable_w = max(0.0, box_w - ins_l - ins_r);
    // columns: break at the COLUMN width and flow to the next when the usable height runs out
    let num_col = max(1.0, tb.x().num_col.unwrap_or(1.0));
    let spc_col = tb.x().spc_col.unwrap_or(0.0);
    let col_w = if num_col > 1.0 { max(0.0, (usable_w - (num_col - 1.0) * spc_col) / num_col) } else { usable_w };
    // several columns break their lines even with `wrap="none"` (`slides/text/columns-nowrap`)
    let wrap = tb.wrap.as_deref() != Some("none") || (ppt && num_col > 1.0);
    let env = Env { sc, default_sz, default_font, ppt, stacked: opts.flow.stacked() };
    let caps = m.caps();

    let mut proto: Vec<ProtoLine> = Vec::new();
    let mut proto_runs: Vec<usize> = Vec::new(); // the paragraph (display-run list) of each proto line
    let mut heights: Vec<f64> = Vec::new();
    let mut singles: Vec<f64> = Vec::new();
    // EXTRA space (EMU) before each line (spcBef/spcAft of the paragraphs)
    let mut spacers: Vec<f64> = Vec::new();
    // per line: share of the base with expanded/exact spacing (0 = normal) and the largest font's size (EMU)
    let mut line_exp: Vec<f64> = Vec::new();
    let mut line_sz: Vec<f64> = Vec::new();
    let mut pending_spacer = 0.0;
    // auto-number counter per level (restarts when the level "goes up")
    let mut auto_num = Counters::default();
    let mut lists = Lists::default();
    // the display runs of every paragraph and the tab contexts (the materialization needs them)
    let mut para_runs: Vec<Vec<DRun<'_>>> = Vec::with_capacity(tb.paragraphs.len());
    let mut tab_ctx: Vec<TabCtx<'_>> = Vec::with_capacity(tb.paragraphs.len());
    // front D: the bidi of every paragraph that has any (None: a left-to-right paragraph of left-to-right text, or the TS)
    let bidi_on = !opts.rules.ts_no_bidi;
    let mut para_bidi: Vec<Option<ParaBidi>> = Vec::with_capacity(tb.paragraphs.len());
    let mut bidi_scratch = BidiScratch::new();
    // the columns run right to left with `rtlCol`, or when the first paragraph is right to left (measured: rtlCol="0" does
    // not turn that off)
    let rtl_cols = bidi_on && (tb.x().rtl_col == Some(true) || tb.paragraphs.first().is_some_and(|p| p.x().rtl == Some(true)));
    let synthetic: Vec<Run> =
        tb.paragraphs.iter().map(|p| Run { sz: p.end_sz.or_else(|| p.runs.first().and_then(|r| r.sz)), ..Run::default() }).collect();

    for (pi, p) in tb.paragraphs.iter().enumerate() {
        let level = min(p.level.unwrap_or(0.0), 8.0);
        let mar_l = p.mar_l.unwrap_or(0.0);
        let indent = p.indent.unwrap_or(0.0);
        let rtl_para = bidi_on && p.x().rtl == Some(true);
        // a right-to-left paragraph is laid out in the mirrored box (margins, indents, tab stops and the bullet from the right
        // edge; measured): its absolute alignments swap there and swap back with the mirror
        let align: Box<str> = match (p.align.as_deref().unwrap_or("l"), rtl_para) {
            ("l", true) => "r".into(),
            ("r", true) => "l".into(),
            // Hebrew and Arabic are not spread
            ("justLow", true) if ppt && p.runs.iter().any(|r| r.text.chars().any(maybe_rtl)) => "l".into(),
            ("justLow" | "thaiDist", _) if ppt => "just".into(),
            // there is no width to fill
            ("just" | "dist", _) if ppt && !wrap => {
                if rtl_para {
                    "r".into()
                } else {
                    "l".into()
                }
            }
            (a, _) => a.into(),
        };
        // a paragraph WITHOUT characters: the line height comes from endParaRPr, as in the application
        let has_chars = p.runs.iter().any(|r| !r.text.is_empty());
        let mut runs: Vec<DRun<'_>> = Vec::new();
        if has_chars {
            for r in &p.runs {
                let kind = if ppt { LangKind::of(r.lang.as_deref().unwrap_or("")) } else { LangKind::Plain };
                let stretches = if kind.complex() && !is_symbol_font(r.font.as_deref()) {
                    font_stretches(&r.text, kind)
                } else {
                    vec![(&*r.text, false)]
                };
                let own_font = if stretches.iter().any(|s| s.1) { language_font(r, m) } else { None };
                for (text, own) in stretches {
                    let font = if own { own_font.or(r.font.as_deref()) } else { r.font.as_deref() };
                    let draws = &mut SymbolCodes { m, rules: &opts.rules };
                    display_run(Some(r), text, font, r.sz, default_sz, 0, (kind, own), draws, &mut runs)?;
                }
            }
        } else {
            let s = synthetic.get(pi).and_then(|r| r.sz);
            runs.push(DRun { src: None, text: String::new(), sz: s, font: None, rise: None, part: 1.0, kind: LangKind::Plain, own: false });
        }
        if runs.is_empty() {
            // unreachable with the TS rules (a run with characters always displays): the TS would throw on runs[0]
            return Err(LayoutError::Throws("TypeError"));
        }

        // the paragraph's bullet (first line only). An EMPTY paragraph shows no bullet and takes no number
        let mut bullet: Option<PlacedBullet> = None;
        let mut bullet_text_x: Option<f64> = None;
        let mut bullet_w = 0.0;
        if p.bullet == Some(true) && runs.iter().any(|r| !r.text.is_empty()) {
            // restart the counters of deeper levels (`for (l = level + 1; l < 9; l++) counters[l] = 0`)
            auto_num.reset_from(level + 1.0);
            let mut btext: String;
            let mut wingdings: Option<char> = None;
            if let Some(scheme) = p.bu().bullet_auto_num.as_ref().filter(|_| ppt) {
                let n = lists.next(level, scheme, p.x().start_at());
                btext = super::number::auto_number(scheme, n);
                // the numbers in circles of Word's lists are signs of Wingdings
                wingdings = match &**scheme {
                    "circleNumWdWhitePlain" => Some(0xF081),
                    "circleNumWdBlackPlain" => Some(0xF08C),
                    _ => None,
                }
                .filter(|_| (SymbolCodes { m, rules: &opts.rules }).codes(Some("Wingdings")))
                .and_then(|first| char::from_u32(first + u32::try_from(n.saturating_sub(1).rem_euclid(10)).unwrap_or(0)));
                if let Some(c) = wingdings {
                    btext = c.to_string();
                }
            } else if let Some(scheme) = &p.bu().bullet_auto_num {
                let n = auto_num.get(level).saturating_add(1);
                auto_num.set(level, n);
                btext = format_auto_num(scheme, n);
            } else {
                btext = p.bu().bullet_char.as_deref().unwrap_or("•").to_string();
            }
            // own font/colour/size (buFont/buClr/buSz) or those of the first run; symbol font → Unicode
            let first = runs.iter().position(|r| !r.text.is_empty() && r.text != "\n").unwrap_or(0);
            let first_run = runs.get(first).ok_or(LayoutError::Throws("TypeError"))?;
            let mut tf = font_of(first_run, &env);
            if ppt {
                // the bullet of a raised text, and of small capitals, is not reduced
                tf.size_pt = scaled_sz(first_run.sz.unwrap_or(default_sz), sc);
                // a number is as bold and as slanted as the text, a character is not
                if p.bu().bullet_auto_num.is_none() {
                    (tf.bold, tf.italic) = (false, false);
                }
            }
            // numbering with a SYMBOL buFont (Wingdings): the digits come out in the text font (oracle, gd-183528 #11)
            let num_in_text = p.bu().bullet_auto_num.is_some() && is_symbol_font(p.bu().bullet_font.as_deref());
            let mut family: Box<str> =
                if num_in_text { tf.family.clone() } else { p.bu().bullet_font.clone().unwrap_or_else(|| tf.family.clone()) };
            if wingdings.is_some() {
                family = "Wingdings".into();
            }
            if p.bu().bullet_auto_num.is_none() && is_symbol_font(p.bu().bullet_font.as_deref()) {
                if (SymbolCodes { m, rules: &opts.rules }).codes(p.bu().bullet_font.as_deref()) {
                    // the font's own glyph (PowerPoint), its code in the symbol area as in a run
                    btext = uo_fonts::symbol::symbol_area_text(&btext);
                } else {
                    btext = symbol_text(p.bu().bullet_font.as_deref(), &btext);
                    family = SYMBOL_FAMILY.into();
                }
            }
            let size_pt = match p.bu().bullet_size_pt {
                // in points: the autofit leaves it
                Some(pt) if ppt => round(pt) * sc.extra,
                Some(pt) => pt * font_scale,
                None => tf.size_pt * p.bu().bullet_size_pct.unwrap_or(1.0),
            };
            // the bullet at the SMALLER of marL and marL+indent, the text at the larger (indent > 0 swaps); left of
            // the box the whole first line slides in. The text never starts before the END of the bullet — the
            // character's width at the BULLET size (buSzPct/buSzPts; measured, syn-b-e20/e25/e26)
            let lo = min(mar_l, mar_l + indent);
            let hi = max(mar_l, mar_l + indent);
            let shift = if lo < 0.0 { -lo } else { 0.0 };
            let raw_bullet: Cow<'_, str> = if p.bu().bullet_auto_num.is_none() {
                Cow::Borrowed(p.bu().bullet_char.as_deref().unwrap_or("•"))
            } else {
                Cow::Borrowed(btext.as_str())
            };
            let mut parts = Vec::new();
            let bw = if let Some(img) = p.bu().bullet_image.as_deref() {
                // PowerPoint makes room for the picture as for a character
                let size = if ppt { m.image_size(img.media).filter(|(w, h)| *w > 0.0 && *h > 0.0) } else { None };
                size.map_or(0.0, |(w, h)| size_pt * EMU_PER_POINT * IMAGE_BULLET * w / h)
            } else {
                let bf = LayoutFont {
                    family: if wingdings.is_some() {
                        family.clone()
                    } else if num_in_text {
                        tf.family.clone()
                    } else {
                        p.bu().bullet_font.clone().unwrap_or_else(|| tf.family.clone())
                    },
                    size_pt,
                    bold: tf.bold,
                    italic: tf.italic,
                    kern: false,
                };
                if env.stacked {
                    let mut cells = Cells::new(&bf);
                    raw_bullet.chars().map(|c| cells.of(c).0 * EMU_PER_POINT).sum()
                } else if ppt && p.bu().bullet_auto_num.is_some() && wingdings.is_none() {
                    let mut at = 0.0;
                    for (text, rtl) in number_parts(&raw_bullet, rtl_para) {
                        // PowerPoint writes the Thai letters of a number larger than the text
                        let size_pt = if text.chars().any(is_thai) { size_pt * 1.4 } else { size_pt };
                        let w = measure_emu(m, &text, &LayoutFont { size_pt, ..bf.clone() });
                        parts.push(BulletPart { text, x: at, size_pt, rtl });
                        at += w;
                    }
                    at
                } else {
                    measure_emu(m, &raw_bullet, &bf)
                }
            };
            bullet_text_x = Some(ins_l + max(hi + shift, lo + shift + bw));
            // the width the mirror of a right-to-left paragraph turns the bullet around (a picture: its box at the text size)
            bullet_w = if p.bu().bullet_image.is_some() && !ppt { size_pt * EMU_PER_POINT * 0.8 } else { bw };
            let color = p
                .bu()
                .bullet_color
                .clone()
                .or_else(|| first_run.src.and_then(|r| r.color.clone()))
                .unwrap_or_else(|| default_color.clone());
            bullet = Some(PlacedBullet {
                text: btext,
                x: ins_l + lo + shift,
                font: LayoutFont { family, size_pt, ..tf },
                color,
                image: p.bu().bullet_image.as_deref().cloned(),
                rtl: rtl_para,
                parts,
                link: first_run.ex().filter(|_| !opts.rules.ts_links).and_then(|e| e.hyperlink.clone()),
            });
        }
        // a paragraph that does not count ends the lists of its level and the deeper ones; an empty one that would, does not
        if ppt && !(p.bullet == Some(true) && p.bu().bullet_auto_num.is_some()) {
            lists.stop(level);
        }

        // the first-line indent only applies to the paragraph's FIRST line; continuations go back to marL
        let cont_x = ins_l + mar_l;
        let first_x = bullet_text_x.unwrap_or(if p.bullet == Some(true) { cont_x } else { ins_l + max(0.0, mar_l + indent) });
        let units = break_units(&runs, ppt, p.x().latin_ln_brk == Some(true));
        let words: Vec<Piece> = units.iter().flatten().cloned().collect();
        let def_tab = match p.def_tab_sz {
            Some(d) if d > 0.0 || (ppt && d == 0.0) => d,
            _ => 914400.0,
        };
        let tabs = TabCtx { p, def_tab, indent, mar_l };

        // grouping into lines by width
        let mut cur =
            ProtoLine { runs: Vec::new(), mar_l: first_x, align: align.clone(), bullet, para: pi, bullet_w, hang: 0.0, broken: None };
        let mut cur_w = 0.0;
        // where each unit of the current line starts in `cur.runs` (kinsoku moves the last one down)
        let mut u_starts: Vec<usize> = Vec::new();
        let mut first_line_of_para = true;
        // the size of a line without characters: of the break that ends it, or of the end of the paragraph
        let empty_pt = Cell::new(scaled_sz(runs.first().and_then(|r| r.sz).unwrap_or(default_sz), sc));
        let mut last_max_pt = empty_pt.get();
        // the line being closed has the end of the paragraph, with a format of its own
        let ends = Cell::new(false);
        // the paragraph's spacing: spcPct multiplies the single line; spcPts is absolute
        let para_factor = p.line_spacing.unwrap_or(1.0);

        let mut flush = |cur: &mut ProtoLine,
                         cur_w: &mut f64,
                         u_starts: &mut Vec<usize>,
                         first_line_of_para: &mut bool,
                         pending_spacer: &mut f64,
                         last_max_pt: &mut f64| {
            let line = std::mem::replace(
                cur,
                ProtoLine {
                    runs: Vec::new(),
                    mar_l: cont_x,
                    align: align.clone(),
                    bullet: None,
                    para: pi,
                    bullet_w: 0.0,
                    hang: 0.0,
                    broken: None,
                },
            );
            // line height = the largest size present (an empty line uses the paragraph's size)
            let mut max_pt = if line.runs.is_empty() { empty_pt.get() } else { 0.0 };
            if ppt && line.bullet.is_some() && !line.runs.is_empty() {
                // the bullet of small capitals has the size of the capitals
                let first = runs.iter().find(|r| !r.text.is_empty() && r.text != "\n");
                let part = |r: &DRun<'_>| if r.rise.is_some() { 2.0 / 3.0 } else { 1.0 };
                max_pt = first.map_or(max_pt, |r| scaled_sz(r.sz.unwrap_or(default_sz), sc) * part(r));
            }
            for t in &line.runs {
                max_pt = max(max_pt, runs.get(t.run).map_or_else(|| scaled_sz(default_sz, sc), |r| size_of(r, &env)));
            }
            if ends.get()
                && let Some(r) = line.runs.last().and_then(|t| runs.get(t.run))
            {
                // it is as large as the last run, not raised nor in small capitals
                max_pt = max(max_pt, scaled_sz(r.sz.unwrap_or(default_sz), sc));
            }
            // stacked letters: the lines are as far apart as the letters are
            let single = if env.stacked {
                let cells = line.runs.chunk_by(|a, b| a.run == b.run).filter_map(|pcs| {
                    let f = font_of(runs.get(pcs.first()?.run)?, &env);
                    let mut cells = Cells::new(&f);
                    Some(pcs.iter().flat_map(|t| t.text.chars()).filter(|c| !is_js_space(*c)).fold(0.0, |w, c| max(w, cells.of(c).0)))
                });
                let widest = cells.fold(0.0, max);
                (if widest > 0.0 { widest } else { 1.3 * max_pt }) * EMU_PER_POINT
            } else {
                max_pt * EMU_PER_POINT * LINE_FACTOR
            };
            singles.push(single);
            heights.push(match p.line_spacing_pt {
                // whole points
                Some(pt) if ppt => round(pt) * EMU_PER_POINT,
                Some(pt) => pt * EMU_PER_POINT,
                // the reduction of the autofit is taken from the percentage, not a part of it
                None if ppt => single * max(0.0, para_factor - reduction),
                None => max_pt * EMU_PER_POINT * line_factor * para_factor,
            });
            // EXPANDED (> 100 %) or exact spacing: the base at 0.75 of the line (fontAlgn t/ctr/b shift it —
            // measured, syn-a-tbl10) and the foot of the last line not scaled (see below)
            let exp = if ppt {
                heights.last().is_some_and(|h| *h > single * (1.0 + 1e-9))
            } else {
                p.line_spacing_pt.is_some() || line_factor * para_factor > LINE_FACTOR + 1e-9
            };
            line_exp.push(if exp {
                match p.x().font_algn.as_deref() {
                    Some("t") => 0.84,
                    Some("ctr") => 0.86,
                    Some("b") => 0.68,
                    _ => EXP_BASELINE_FACTOR,
                }
            } else {
                0.0
            });
            line_sz.push(max_pt * EMU_PER_POINT);
            // spcBef goes before the paragraph's 1st line (+ the pending spcAft of the previous one); spcPct is a
            // share of ONE single line (size × line factor) of the 1st line
            let bef = match p.space_before_pt {
                Some(pt) => (if ppt { round(pt) } else { pt }) * EMU_PER_POINT,
                None => p.space_before_pct.unwrap_or(0.0) * max_pt * EMU_PER_POINT * if ppt { LINE_FACTOR } else { line_factor },
            };
            // the application IGNORES the spcBef of the box's 1st paragraph (measured: 0, 40 pt and 100% → same
            // position) — unless `spcFirstLastPara="1"` in the bodyPr (Google Slides exports)
            let first_para_bef = pi > 0 || tb.x().spc_first_last_para == Some(true);
            spacers.push(if *first_line_of_para { *pending_spacer + if first_para_bef { bef } else { 0.0 } } else { 0.0 });
            *last_max_pt = max_pt;
            if *first_line_of_para {
                *pending_spacer = 0.0;
            }
            *first_line_of_para = false;
            proto.push(line);
            proto_runs.push(pi);
            *cur_w = 0.0;
            u_starts.clear();
        };
        // the usable line width on the 1/8-pt grid ROUNDED DOWN: the application measures the line on it
        // (measured, syn-b-e18: the box W+0.02 pt does not fit what measures W+0.005)
        let avail_of = |x: f64| -> f64 { floor(max(0.0, col_w - (x - ins_l)) / EIGHTH_PT + 1e-6) * EIGHTH_PT };
        let mut wi = 0usize; // index of the unit's 1st piece in `words`
        for (ui, u) in units.iter().enumerate() {
            let Some(wd) = u.first() else { continue };
            let at = wi;
            wi += u.len();
            if wd.text == "\n" {
                if ppt {
                    empty_pt.set(scaled_sz(runs.get(wd.run).and_then(|r| r.sz).unwrap_or(default_sz), sc));
                    cur.broken = cur.runs.is_empty().then_some(wd.run);
                }
                flush(&mut cur, &mut cur_w, &mut u_starts, &mut first_line_of_para, &mut pending_spacer, &mut last_max_pt);
                continue;
            }
            if wd.text == "\t" {
                let mut x_rel = cur.mar_l - ins_l + cur_w;
                let mut first = cur.runs.is_empty();
                let seg = seg_of(m, &words, at + 1, &runs, &env, !rtl_para);
                let mut target = tabs.tab_to(x_rel, seg, first);
                // the TAB is not a break opportunity: it sticks to the next unit — if the pair does not fit, both go
                // down and the TAB applies on the new line (gd-082972)
                let next_w = match units.get(ui + 1) {
                    Some(nu) if nu.first().is_some_and(|x| x.text != "\t" && x.text != "\n") => unit_w(m, nu, &runs, &env).1,
                    _ => 0.0,
                };
                if wrap && !first && target + next_w - (cur.mar_l - ins_l) > avail_of(cur.mar_l) {
                    flush(&mut cur, &mut cur_w, &mut u_starts, &mut first_line_of_para, &mut pending_spacer, &mut last_max_pt);
                    x_rel = cur.mar_l - ins_l + cur_w;
                    first = true;
                    let seg = seg_of(m, &words, at + 1, &runs, &env, !rtl_para);
                    target = tabs.tab_to(x_rel, seg, first);
                }
                u_starts.push(cur.runs.len());
                cur.runs.push(Piece { text: "\t".into(), run: wd.run, at: wd.at });
                cur_w += target - x_rel;
                continue;
            }
            let (w_emu, mut w_core) = unit_w(m, u, &runs, &env);
            // a line that ends at a soft hyphen has room for the hyphen
            if ppt
                && let Some(pc) = u.last().filter(|pc| pc.text.ends_with(SOFT_HYPHEN))
                && let Some(r) = runs.get(pc.run)
            {
                w_core += measure_run(m, "-", r, &font_of(r, &env), &env);
            }
            let mut avail_w = avail_of(cur.mar_l);
            // the application measures the WHOLE line: the kerning pair at the seam with the previous unit counts
            let mut kp = 0.0;
            if let Some(prev_pc) = cur.runs.last().filter(|pc| pc.text != "\t" && !pc.text.is_empty())
                && let (Some(rb), Some(ra)) = (runs.get(wd.run), runs.get(prev_pc.run))
            {
                let fb = font_of(rb, &env);
                if fb.kern {
                    let fa = if prev_pc.run == wd.run { fb.clone() } else { font_of(ra, &env) };
                    if fa.family == fb.family && fa.size_pt == fb.size_pt && fa.bold == fb.bold && fa.italic == fb.italic {
                        let a = last_unit(&prev_pc.text);
                        let b = wd.text.chars().next().unwrap_or(' ');
                        if u32::from(b) <= 0xFFFF {
                            let mut ab = String::new();
                            ab.push(a);
                            ab.push(b);
                            let wab = measure_emu(m, &ab, &fb);
                            let wa = measure_emu(m, a.encode_utf8(&mut [0; 4]), &fb);
                            let wb = measure_emu(m, b.encode_utf8(&mut [0; 4]), &fb);
                            kp = wab - wa - wb;
                        }
                    }
                }
            }
            // it fits when the width up to the last visible character does not pass the line (no slack, syn-b-e18)
            if wrap && !cur.runs.is_empty() && cur_w + kp + w_core > avail_w {
                // kinsoku (East Asian language and eaLnBrk != 0 — measured, syn-a-tbl9)
                let joined: String = u.iter().map(|pc| pc.text.as_str()).collect();
                let chars: Vec<char> = trim_end(&joined).chars().collect();
                let ea_text = ea_lang(runs.get(wd.run).map_or("", |r| r.lang()));
                let ea = p.x().ea_ln_brk != Some(false) && ea_text;
                let lang = runs.get(wd.run).map_or("", |r| r.lang());
                let last = chars.last().copied();
                let no_start_in = if ppt && lang.starts_with(['z', 'Z']) { NO_START_ZH } else { KINSOKU_NO_START };
                // 、。 hang past the margin, also with `eaLnBrk="0"`; and so does the sign at the end of a word
                let hangs = if !ppt {
                    ea && chars.len() == 1 && last.is_some_and(|c| KINSOKU_HANG.contains(c))
                } else if !ea_text || !last.is_some_and(|c| hanging(lang).contains(c)) {
                    false
                } else if chars.len() == 1 {
                    // one sign alone: with another before or after it the letter before them goes down
                    let sign = |pc: Option<&Piece>, last: bool| {
                        let c = pc.and_then(|pc| if last { trim_end(&pc.text).chars().next_back() } else { pc.text.chars().next() });
                        c.is_some_and(|c| no_start_in.contains(c))
                    };
                    !(ea && lang.starts_with(['z', 'Z']) && sign(units.get(ui + 1).and_then(|u| u.first()), false))
                } else {
                    let sign = u.iter().rev().find(|pc| !trim_end(&pc.text).is_empty()).and_then(|pc| runs.get(pc.run)).zip(last);
                    let w = sign.map_or(0.0, |(r, c)| measure_run(m, c.encode_utf8(&mut [0; 4]), r, &font_of(r, &env), &env));
                    // (a Korean word, when a space comes after it)
                    let ends = !lang.starts_with(['k', 'K']) || joined.ends_with(is_js_space);
                    ends && cur_w + kp + w_core - w <= avail_w
                };
                if p.x().hanging_punct != Some(false) && hangs {
                    let sign =
                        u.iter().rev().find(|pc| !trim_end(&pc.text).is_empty()).and_then(|pc| runs.get(pc.run)).zip(last).filter(|_| ppt);
                    cur.hang = sign.map_or(0.0, |(r, c)| measure_run(m, c.encode_utf8(&mut [0; 4]), r, &font_of(r, &env), &env));
                    u_starts.push(cur.runs.len());
                    cur.runs.extend(u.iter().cloned());
                    cur_w += kp + w_emu;
                    continue;
                }
                let mut back = 1;
                if ppt {
                    // the unit that would go down with this one may not start a line either
                    let first_of = |n: usize| {
                        let at = u_starts.len().checked_sub(n).and_then(|i| u_starts.get(i)).copied()?;
                        let pc = cur.runs.get(at)?;
                        let own = p.x().ea_ln_brk != Some(false) && ea_lang(runs.get(pc.run).map_or("", |r| r.lang()));
                        pc.text.chars().next().filter(|_| own)
                    };
                    while u_starts.len() > back + 1 && first_of(back).is_some_and(|c| no_start_in.contains(c)) {
                        back += 1;
                    }
                }
                let last_start = u_starts.len().checked_sub(back).and_then(|i| u_starts.get(i)).copied().unwrap_or(0);
                let prev_u: Vec<Piece> = cur.runs.get(last_start..).unwrap_or(&[]).to_vec();
                let prev_joined: String = prev_u.iter().map(|pc| pc.text.as_str()).collect();
                let prev_ch = trim_end(&prev_joined).chars().next_back();
                let prev_ea =
                    p.x().ea_ln_brk != Some(false) && ea_lang(prev_u.last().and_then(|pc| runs.get(pc.run)).map_or("", |r| r.lang()));
                kp = 0.0;
                let no_start = ea && chars.first().is_some_and(|c| no_start_in.contains(*c));
                let no_end = prev_ea && prev_ch.is_some_and(|c| KINSOKU_NO_END.contains(c));
                if u_starts.len() > 1 && prev_u.first().is_none_or(|pc| pc.text != "\t") && (no_start || no_end) {
                    // the previous unit goes down too (it cannot end the line / the next cannot start it)
                    cur.runs.truncate(last_start);
                    u_starts.truncate(u_starts.len().saturating_sub(back));
                    flush(&mut cur, &mut cur_w, &mut u_starts, &mut first_line_of_para, &mut pending_spacer, &mut last_max_pt);
                    u_starts.push(cur.runs.len());
                    cur.runs.extend(prev_u.iter().cloned());
                    cur_w = unit_w(m, &prev_u, &runs, &env).0;
                } else {
                    flush(&mut cur, &mut cur_w, &mut u_starts, &mut first_line_of_para, &mut pending_spacer, &mut last_max_pt);
                }
                avail_w = avail_of(cur.mar_l);
            }
            if wrap && cur.runs.is_empty() && w_core > avail_w {
                // a word longer than the whole line: break by CHARACTER at the longest prefix that fits, at least one
                // per line (measured, syn-b-e19: "Supercal|ifragilisti|c")
                for pc in u {
                    let Some(r) = runs.get(pc.run) else { continue };
                    let f = font_of(r, &env);
                    let mut buf = String::new();
                    // where `buf` starts in the run's text
                    let mut buf_at = pc.at;
                    let mut ch_at = pc.at;
                    let clusters: Vec<&str> = if caps.segmenter {
                        uo_text::grapheme::graphemes(&pc.text).collect()
                    } else {
                        pc.text.char_indices().map(|(i, c)| pc.text.get(i..i + c.len_utf8()).unwrap_or("")).collect()
                    };
                    for ch in clusters {
                        let cw = measure_run(m, ch, r, &f, &env);
                        if !ch.chars().any(is_js_space) && (!cur.runs.is_empty() || !buf.is_empty()) && cur_w + cw > avail_w {
                            if !buf.is_empty() {
                                u_starts.push(cur.runs.len());
                                cur.runs.push(Piece { text: std::mem::take(&mut buf), run: pc.run, at: buf_at });
                            }
                            buf_at = ch_at;
                            flush(&mut cur, &mut cur_w, &mut u_starts, &mut first_line_of_para, &mut pending_spacer, &mut last_max_pt);
                            avail_w = avail_of(cur.mar_l);
                        }
                        buf.push_str(ch);
                        ch_at += ch.len();
                        cur_w += cw;
                    }
                    if !buf.is_empty() {
                        u_starts.push(cur.runs.len());
                        cur.runs.push(Piece { text: buf, run: pc.run, at: buf_at });
                    }
                }
                continue;
            }
            u_starts.push(cur.runs.len());
            cur.runs.extend(u.iter().cloned());
            cur_w += kp + w_emu;
        }
        if ppt && has_chars {
            // without `a:endParaRPr` the end of the paragraph is as its last run, or its last break
            let last = runs.last().filter(|_| p.x().end_font().is_none()).and_then(|r| r.sz);
            empty_pt.set(scaled_sz(last.or(p.end_sz).unwrap_or(default_sz), sc));
            ends.set(p.x().end_font().is_some());
        }
        flush(&mut cur, &mut cur_w, &mut u_starts, &mut first_line_of_para, &mut pending_spacer, &mut last_max_pt);
        drop(flush);
        if let Some(pt) = p.space_after_pt {
            pending_spacer += if ppt { round(pt) } else { pt } * EMU_PER_POINT;
        } else if let Some(pct) = p.space_after_pct {
            pending_spacer += pct * last_max_pt * EMU_PER_POINT * if ppt { LINE_FACTOR } else { line_factor };
        }
        para_bidi.push(if bidi_on { ParaBidi::of(&runs, rtl_para, ppt, &mut bidi_scratch) } else { None });
        para_runs.push(runs);
        tab_ctx.push(tabs);
    }

    // expanded (> 100 %) or exact spacing (measured, syn-a-tbl6 #4/#5 and syn-a-tbl8, every font): the base sits
    // at 0.75 of the spacing from the line top (not 0.8) and the LAST line ends 0.2 × (1.2 × size) below the base,
    // not scaled
    let n_l = heights.len();
    // PowerPoint's baseline in each line and the line's descent (Slides wave 5, `!ts_first_baseline`): known before the
    // anchor, because PowerPoint's block ends one descent below the LAST baseline, whatever the spacing (measured,
    // b3-foot-b/ctr)
    let mut ppt_lines: Vec<Option<(f64, f64)>> = Vec::new();
    if !opts.rules.ts_first_baseline {
        for (i, pl) in proto.iter().enumerate() {
            let runs = proto_runs.get(i).and_then(|&p| para_runs.get(p));
            let mut faces: Vec<(f64, f64)> = Vec::with_capacity(pl.runs.len());
            // (a line of ideographs has a piece for each)
            for pcs in pl.runs.chunk_by(|a, b| a.run == b.run) {
                if let Some(r) = pcs.first().and_then(|pc| runs.and_then(|rs| rs.get(pc.run))) {
                    let f = font_of(r, &env);
                    // the letters another font draws have the box of that one
                    let mut latin = !ppt;
                    let mut last: Option<Box<str>> = None;
                    let mut families = Families::new(&f.family);
                    for c in pcs.iter().filter(|_| ppt).flat_map(|pc| pc.text.chars()) {
                        match families.drawing(c) {
                            None => latin = true,
                            Some(fam) if last.as_deref() != Some(fam) => {
                                let n = super::face_numbers::face_numbers(fam, f.bold, f.italic);
                                faces.push((f.size_pt, n.ascent / (n.ascent + n.descent)));
                                last = Some(fam.into());
                            }
                            Some(_) => {}
                        }
                    }
                    if latin {
                        faces.push((f.size_pt, face_ratio(m, &f)));
                    }
                }
            }
            if let Some(r) = pl.broken.and_then(|k| runs.and_then(|rs| rs.get(k))) {
                let f = font_of(r, &env);
                faces.push((f.size_pt, face_ratio(m, &f)));
            }
            // the end of the paragraph is on its last line, in the latin font of `endParaRPr` or of its last run
            let ends = proto.get(i + 1).is_none_or(|n| n.para != pl.para);
            if ppt
                && ends
                && let Some(r) = pl.runs.last().and_then(|pc| runs.and_then(|rs| rs.get(pc.run)))
            {
                let mut f = font_of(r, &env);
                if let Some(own) = tb.paragraphs.get(pl.para).and_then(|p| p.x().end_font().map(Box::from)) {
                    f.family = own;
                    f.size_pt = scaled_sz(r.sz.unwrap_or(default_sz), sc);
                } else if r.kind == LangKind::Complex
                    && !r.own
                    && let Some(own) = r.src.and_then(|run| language_font(run, m))
                {
                    // the end is of the language of the run, whatever its last letters are (`slides/text/thai-mix`)
                    f.family = own.into();
                }
                faces.push((f.size_pt, face_ratio(m, &f)));
            }
            let (h, sz, le) =
                (heights.get(i).copied().unwrap_or(0.0), line_sz.get(i).copied().unwrap_or(0.0), line_exp.get(i).copied().unwrap_or(0.0));
            let algn = tb.paragraphs.get(pl.para).filter(|_| ppt).and_then(|p| p.x().font_algn.as_deref());
            ppt_lines.push(match opts.flow {
                Flow::Horizontal if faces.is_empty() => None,
                Flow::Horizontal if algn.is_some() => {
                    // the letters stand against the top, the middle or the foot of a single line, each run by itself
                    let of_line = pl.runs.iter().filter_map(|pc| runs.and_then(|rs| rs.get(pc.run)));
                    let fonts = of_line.map(|r| font_of(r, &env));
                    let single = LINE_FACTOR * sz;
                    let shift = if h >= single { h - single } else { 0.75 * (h - single) };
                    let base = match algn {
                        Some("t") => shift + fonts.map(|f| real_box(&f).0).fold(0.0, max),
                        Some("ctr") => shift + single / 2.0 + fonts.map(|f| off_middle(&f)).fold(0.0, max),
                        _ => {
                            // the foot of the fonts together, or, with more room, half that of the first
                            let below: Vec<f64> = fonts.map(|f| real_box(&f).1).collect();
                            if h > single * (1.0 + 1e-9) {
                                0.75 * h - below.first().copied().unwrap_or(0.0) / 2.0
                            } else {
                                h - below.iter().sum::<f64>() / max(1.0, below.len() as f64)
                            }
                        }
                    };
                    Some((base, h - base))
                }
                Flow::Horizontal => ppt_baseline(h, sz, le, &faces),
                // the letters stand in the middle of a single line at the foot of the space of the line
                Flow::EastAsian | Flow::Mongolian => {
                    let pieces = pl.runs.chunk_by(|a, b| a.run == b.run).filter_map(<[Piece]>::first);
                    let runs = pieces.filter_map(|pc| runs.and_then(|rs| rs.get(pc.run)));
                    let below = runs.map(|r| off_middle(&font_of(r, &env))).fold(0.0, max);
                    let base = h - 0.5 * LINE_FACTOR * sz + below;
                    Some((base, h - base))
                }
                Flow::Stacked | Flow::StackedRtl => Some((h, 0.0)),
            });
        }
    }
    let ppt_last = n_l.checked_sub(1).and_then(|i| ppt_lines.get(i).copied().flatten().map(|v| (i, v)));
    let last_adj = match (n_l.checked_sub(1).and_then(|i| line_exp.get(i)), n_l.checked_sub(1)) {
        _ if ppt_last.is_some() => ppt_last.map_or(0.0, |(i, (off, d))| off + d - heights.get(i).copied().unwrap_or(0.0)),
        (Some(&e), Some(i)) if e != 0.0 => {
            (1.0 - BASELINE_FACTOR) * line_sz.get(i).copied().unwrap_or(0.0) * line_factor
                - (1.0 - e) * heights.get(i).copied().unwrap_or(0.0)
        }
        _ => 0.0,
    };
    // vertical anchor (paragraph spacers included); spcFirstLastPara: the spcAft of the LAST paragraph takes height
    let mut total_h = 0.0;
    for h in &heights {
        total_h += *h;
    }
    let mut sp_sum = 0.0;
    for s in &spacers {
        sp_sum += *s;
    }
    let total_h = total_h + sp_sum + if tb.x().spc_first_last_para == Some(true) { pending_spacer } else { 0.0 } + last_adj;
    let usable_h = max(0.0, box_h - ins_t - ins_b);
    let anchor = tb.anchor.as_deref().or(opts.default_anchor.as_deref()).unwrap_or("t");
    // PowerPoint does not spread the lines
    let anchor = if ppt && matches!(anchor, "just" | "dist") { "b" } else { anchor };
    let mut y = ins_t;
    // several columns: as high as the box, or higher until the lines have room; the highest one is anchored
    let mut room = usable_h;
    if ppt && num_col > 1.0 {
        let tallest;
        let feet: Vec<f64> = (0..n_l).map(|i| ppt_lines.get(i).copied().flatten().map_or(0.0, |(off, d)| off + d)).collect();
        (room, tallest) = column_room(&heights, &spacers, &feet, num_col, usable_h);
        if anchor == "ctr" {
            y = ins_t + (usable_h - tallest) / 2.0;
        } else if anchor == "b" {
            y = ins_t + usable_h - tallest;
        }
    }
    let col_top = y;
    // several columns flow from the top (the reference application anchors columns at the top)
    if num_col == 1.0 {
        if anchor == "ctr" {
            y = ins_t + (usable_h - total_h) / 2.0;
        } else if anchor == "b" {
            y = ins_t + usable_h - total_h;
        }
    }
    let mut col_idx = 0.0;
    // how far a line with a sign past the margin moved the rest of its centred paragraph
    let mut carried: (u32, f64) = (0, 0.0);
    let mut reach = (f64::INFINITY, f64::NEG_INFINITY);

    // materialize the lines: join contiguous pieces of the SAME run, measure and align
    let mut lines: Vec<PlacedLine> = Vec::with_capacity(proto.len());
    let mut proto_it = proto.into_iter().enumerate().peekable();
    while let Some((i, mut pl)) = proto_it.next() {
        let next_para = proto_it.peek().map(|(_, n)| n.para);
        let h = heights.get(i).copied().unwrap_or(0.0);
        let space = spacers.get(i).copied().unwrap_or(0.0);
        // with the first line at the left, the space before a paragraph is on the other side of its line
        let after = matches!(opts.flow, Flow::Mongolian | Flow::Stacked);
        if !after {
            y += space;
        }
        // overflow to the next column when the usable height runs out
        if num_col > 1.0 && col_idx < num_col - 1.0 && y + h > col_top + room + 1e-6 {
            col_idx += 1.0;
            y = col_top;
        }
        // right-to-left columns fill from the right (front D)
        let col_shift = if rtl_cols { (num_col - 1.0 - col_idx) * (col_w + spc_col) } else { col_idx * (col_w + spc_col) };
        let pr_ix = proto_runs.get(i).copied().unwrap_or(0);
        let (Some(runs), Some(tabs)) = (para_runs.get(pr_ix), tab_ctx.get(pr_ix)) else { continue };
        let pb = para_bidi.get(pr_ix).and_then(Option::as_ref);
        let rtl_para = pb.is_some_and(|b| b.rtl);
        let mut merged: Vec<Piece> = Vec::new();
        for t in pl.runs.drain(..) {
            match merged.last_mut() {
                // a TAB stays alone (its position is computed on the spot)
                Some(last) if last.run == t.run && t.text != "\t" && last.text != "\t" => last.text.push_str(&t.text),
                _ => merged.push(t),
            }
        }
        // trailing white space of the last piece does not count for the alignment
        let mut tail = 0.0;
        if let Some(last) = merged.last_mut() {
            let keep = trim_end(&last.text).len();
            if ppt
                && next_para == Some(pl.para)
                && keep < last.text.len()
                && last.text != "\t"
                && let Some(r) = runs.get(last.run).filter(|r| r.ex().is_some_and(|e| e.highlight().is_some()))
            {
                // a highlight has them, but at the end of the paragraph
                tail = measure_run(m, last.text.get(keep..).unwrap_or(""), r, &font_of(r, &env), &env);
            }
            // the space a line breaks at stays with a text that runs against the paragraph: it is inside the line
            let against = ppt && next_para == Some(pl.para) && keep > 0 && pb.is_some_and(|b| b.against(last, keep));
            if !against {
                last.text.truncate(keep);
            }
        }
        // front D: the pieces cut where the line's bidi level changes, each with its level (empty without bidi)
        let mut lvls: Vec<u8> = Vec::new();
        if let Some(b) = pb {
            (merged, lvls) = b.split_line(merged, &mut bidi_scratch);
        }
        // per placed run: its tab segment and level (front D)
        let mut meta: Vec<(u32, u8)> = Vec::new();
        let mut seg_no = 0u32;
        let mut placed: Vec<PlacedRun> = Vec::with_capacity(merged.len());
        let mut kinds: Vec<super::marks::Kind> = Vec::new();
        let last_of_para = next_para != Some(pl.para);
        let last_piece = merged.len().saturating_sub(1);
        let mut w = 0.0;
        for mi in 0..merged.len() {
            let Some(mm) = merged.get(mi) else { break };
            if mm.text == "\t" {
                let x_rel = pl.mar_l - ins_l + w;
                let seg = seg_of(m, &merged, mi + 1, runs, &env, !rtl_para);
                let from = pl.mar_l + w;
                w += tabs.tab_to(x_rel, seg, mi == 0) - x_rel;
                seg_no += 1;
                // the lines and the highlight of the text go through a tab
                if ppt
                    && matches!(&*pl.align, "l" | "ctr" | "r")
                    && let Some(r) = runs.get(mm.run).filter(|r| {
                        r.src.is_some_and(|s| s.underline == Some(true))
                            || r.ex().is_some_and(|e| e.highlight().is_some() || e.strike == Some(true))
                    })
                {
                    placed.push(PlacedRun {
                        text: mm.text.clone(),
                        x: from,
                        w: pl.mar_l + w - from,
                        font: font_of(r, &env),
                        color: r
                            .ex()
                            .and_then(|e| e.link_color.clone())
                            .or_else(|| r.src.and_then(|s| s.color.clone()))
                            .unwrap_or_else(|| default_color.clone()),
                        underline: r.src.is_some_and(|s| s.underline == Some(true)),
                        hyperlink: None,
                        shadow: None,
                        rise: None,
                        strike: r.ex().is_some_and(|e| e.strike == Some(true)),
                        spc: None,
                        outline: None,
                        patt_fill: None,
                        grad_fill: None,
                        fill_image: None,
                        fill_tile: false,
                        alpha: None,
                        rtl: false,
                        mark: None,
                    });
                    meta.push((seg_no, lvls.get(mi).copied().unwrap_or(0)));
                    seg_no += 1;
                    kinds.push(kind_of(r, mm.run, &env));
                }
                continue;
            }
            let lvl = lvls.get(mi).copied().unwrap_or(0);
            let Some(r) = runs.get(mm.run) else { continue };
            let f = font_of(r, &env);
            let mut text: Cow<'_, str> = if ppt { drawn(&mm.text) } else { Cow::Borrowed(&mm.text) };
            if ppt && mi == last_piece && !last_of_para && mm.text.ends_with(SOFT_HYPHEN) {
                text.to_mut().push('-');
            }
            let mw = measure_run(m, &text, r, &f, &env);
            let ex = r.ex();
            let src_color = r.src.and_then(|s| s.color.clone());
            let link = ex.and_then(|e| e.link_color.clone());
            let underline = r.src.and_then(|s| s.underline).unwrap_or(false) || link.is_some();
            let pr = PlacedRun {
                text: text.into_owned(),
                x: pl.mar_l + w,
                w: mw,
                font: f,
                color: link.or(src_color).unwrap_or_else(|| default_color.clone()),
                underline,
                hyperlink: ex.and_then(|e| e.hyperlink.clone()),
                shadow: ex.and_then(|e| e.fx().shadow.clone()),
                rise: r.rise.filter(|v| *v != 0.0 && !v.is_nan()).map(|v| {
                    if ppt {
                        let full = r.sz.unwrap_or(default_sz);
                        v / full * scaled_sz(full, sc) * EMU_PER_POINT
                    } else {
                        v * EMU_PER_POINT * font_scale
                    }
                }),
                strike: ex.and_then(|e| e.strike).unwrap_or(false),
                spc: r.spc().filter(|v| *v != 0.0 && !v.is_nan()).map(|v| v * spc_part(r, ppt) * EMU_PER_POINT * sc.extra),
                outline: ex.and_then(|e| e.fx().outline.clone()),
                patt_fill: ex.and_then(|e| e.fx().patt_fill.clone()),
                grad_fill: ex.and_then(|e| e.fx().grad_fill.clone()),
                fill_image: ex.and_then(|e| e.fx().fill_image.clone()),
                fill_tile: ex.and_then(|e| e.fx().fill_image.as_ref().and(e.fx().fill_tile)).unwrap_or(false),
                alpha: ex.and_then(|e| e.alpha),
                rtl: lvl & 1 == 1,
                mark: None,
            };
            if ppt {
                kinds.push(kind_of(r, mm.run, &env));
            }
            placed.push(pr);
            meta.push((seg_no, lvl));
            w += mw;
        }
        // horizontal alignment shifts the runs (the bullet stays at marL+indent); with columns relative to the
        // COLUMN width
        let mut dx = 0.0;
        let just = &*pl.align == "just";
        // a right-to-left paragraph's distributed single word is centred, its letters not spread (measured, rtl-dist)
        let dist_centre =
            rtl_para && &*pl.align == "dist" && placed.len() == 1 && placed.first().is_some_and(|p0| space_tokens(&p0.text).len() <= 1);
        // PowerPoint spreads all the characters of a distributed line alike, spaces too, from the first one that is no space and
        // after the last tab; a single one is centred
        // (a line with a complex script gives it to its word gaps only)
        let words = |c: char| maybe_rtl(c) || super::fallback::complex_script(c);
        let spread = ppt && !dist_centre && &*pl.align == "dist" && !merged.iter().any(|p| p.text.chars().any(words));
        let mut from = if spread {
            merged.iter().rposition(|p| p.text == "\t").map_or(0, |i| merged.iter().take(i).filter(|p| p.text != "\t").count())
        } else {
            0
        };
        while spread && placed.get(from).is_some_and(|p| p.text.chars().all(is_js_space)) {
            from += 1;
        }
        // spaces at the start of a run that has letters too stay in front of it
        if spread
            && let Some(p) = placed.get(from).cloned()
            && let lead = p.text.len() - p.text.trim_start_matches(is_js_space).len()
            && lead > 0
            && let Some(r) = merged.iter().filter(|p| p.text != "\t").nth(from).and_then(|pc| runs.get(pc.run))
        {
            let (blank, rest) = p.text.split_at(lead);
            let bw = measure_run(m, blank, r, &p.font, &env);
            let (a, b) = (
                PlacedRun { text: blank.into(), w: bw, ..p.clone() },
                PlacedRun { text: rest.into(), x: p.x + bw, w: p.w - bw, ..p.clone() },
            );
            placed.splice(from..=from, [a, b]);
            if let Some(k) = kinds.get(from).cloned() {
                kinds.insert(from, k);
            }
            if let Some(k) = meta.get(from).copied() {
                meta.insert(from, k);
            }
            from += 1;
        }
        let letters: f64 = placed.iter().skip(from).map(|p| cp_len(&p.text)).sum();
        let dist_centre = dist_centre || (spread && letters <= 1.0);
        if spread && !dist_centre && !placed.is_empty() {
            let extra = col_w - (pl.mar_l - ins_l) - w;
            if extra > 0.0 {
                // a space takes a quarter of its size first, as in justified East Asian text
                let spaces = |p: &PlacedRun| p.text.chars().filter(|c| is_js_space(*c)).count() as f64;
                let own = |p: &PlacedRun| p.font.size_pt / 4.0 * EMU_PER_POINT;
                let most: f64 = placed.iter().skip(from).map(|p| spaces(p) * own(p)).sum();
                let part = min(1.0, if most > 0.0 { extra / most } else { 0.0 });
                let gap = (extra - most * part) / (letters - 1.0);
                if most > 0.0 {
                    // the spaces apart from the words
                    let cut: Vec<PlacedRun> = placed.split_off(from);
                    let (cut_kinds, cut_meta) = (kinds.split_off(from), meta.split_off(from));
                    for ((p, k), mt) in cut.into_iter().zip(cut_kinds).zip(cut_meta) {
                        let r = runs.get(k.run);
                        let mut x = p.x;
                        for t in space_tokens(&p.text) {
                            let tw = r.map_or(0.0, |r| measure_run(m, t, r, &p.font, &env));
                            placed.push(PlacedRun { text: t.to_string(), x, w: tw, ..p.clone() });
                            kinds.push(k.clone());
                            meta.push(mt);
                            x += tw;
                        }
                    }
                }
                let mut add = 0.0;
                for p in placed.iter_mut().skip(from) {
                    p.x += add;
                    let blank = spaces(p) * own(p) * part;
                    let grown = gap * cp_len(&p.text) + blank;
                    p.w += grown;
                    // (a piece is all spaces or has none)
                    p.spc = Some(p.spc.unwrap_or(0.0) + grown / max(1.0, cp_len(&p.text)));
                    add += grown;
                }
                w += extra;
            }
        }
        let dist = !spread && &*pl.align == "dist" && !dist_centre;
        // the justified pieces keep their spaces until the bidi order is applied (front D)
        let mut drop_spaces = false;
        let lit = ppt && just && kinds.iter().any(|k| k.highlight.is_some());
        if (just || dist) && (!last_of_para || dist || lit) && !placed.is_empty() {
            // justified: the space left goes to the SPACES between words (dist: the last line too)
            // (the sign that hangs past the margin takes no part)
            let extra = if last_of_para && lit { 0.0 } else { col_w - (pl.mar_l - ins_l) - w + pl.hang };
            // merged.find((m) => m.text === pr.text)?.run ?? merged[0].run
            // (the TS; the text of a piece is not always the one of its run: a soft hyphen is not drawn)
            let run_by_text = |text: &str| -> Option<usize> { merged.iter().find(|x| x.text == text).or(merged.first()).map(|x| x.run) };
            let run_of = |kind: Option<&super::marks::Kind>, text: &str| if ppt { kind.map(|k| k.run) } else { run_by_text(text) };
            let mut pieces: Vec<PlacedRun> = Vec::new();
            let mut pmeta: Vec<(u32, u8)> = Vec::new();
            let mut pkinds: Vec<super::marks::Kind> = Vec::new();
            for (k, pr) in placed.iter().enumerate() {
                let mt = meta.get(k).copied().unwrap_or((0, 0));
                let toks = space_tokens(&pr.text);
                if toks.len() <= 1 {
                    pieces.push(pr.clone());
                    pmeta.push(mt);
                    pkinds.extend(kinds.get(k).cloned());
                    continue;
                }
                let mut x0 = pr.x;
                let rr = run_of(kinds.get(k), &pr.text).and_then(|ix| runs.get(ix));
                for t in toks {
                    let tw = match rr {
                        Some(r) => measure_run(m, t, r, &pr.font, &env),
                        None => 0.0,
                    };
                    pieces.push(PlacedRun { text: t.to_string(), x: x0, w: tw, ..pr.clone() });
                    pmeta.push(mt);
                    pkinds.extend(kinds.get(k).cloned());
                    x0 += tw;
                }
            }
            // dist with a single word: the space goes between the CHARACTERS (measured, syn-just)
            if dist && pieces.len() == 1 && pieces.first().is_some_and(|p0| p0.text.chars().nth(1).is_some()) {
                let p0 = pieces.remove(0);
                let chars: Vec<char> = p0.text.chars().collect();
                let rr = run_of(pkinds.first(), &p0.text).and_then(|ix| runs.get(ix));
                let mut x0 = p0.x;
                let g = if extra > 0.0 { extra / (chars.len() as f64 - 1.0) } else { 0.0 };
                let mt = pmeta.first().copied().unwrap_or((0, 0));
                pmeta.clear();
                for ch in chars {
                    let s = ch.to_string();
                    let cw = match rr {
                        Some(r) => measure_run(m, &s, r, &p0.font, &env),
                        None => 0.0,
                    };
                    pieces.push(PlacedRun { text: s, x: x0, w: cw, ..p0.clone() });
                    pmeta.push(mt);
                    x0 += cw + g;
                }
                placed = pieces.clone();
                meta.clone_from(&pmeta);
            }
            let all_space = |s: &str| !s.is_empty() && s.chars().all(is_js_space);
            let n = pieces.len();
            let gaps = pieces.iter().enumerate().filter(|(k, p)| all_space(&p.text) && k + 1 < n).count();
            // in Chinese, Japanese and Korean a space takes a quarter of its size at most, and all the letters share the rest
            // (`slides/text/justify-asian`; not in a paragraph of `thaiDist` or `justLow`)
            let mut shared = 0.0;
            if ppt
                && just
                && tb.paragraphs.get(pl.para).is_some_and(|p| p.align.as_deref() == Some("just"))
                && extra > 0.0
                && !last_of_para
                && merged.first().and_then(|pc| runs.get(pc.run)).is_some_and(|r| r.kind.east_asian())
            {
                let most: f64 =
                    pieces.iter().take(n - 1).filter(|p| all_space(&p.text)).map(|p| p.font.size_pt / 4.0 * EMU_PER_POINT).sum();
                let letters: f64 = pieces.iter().map(|p| cp_len(&p.text)).sum();
                if extra > most && letters > 1.0 {
                    shared = extra - most;
                    let each = shared / (letters - 1.0);
                    let mut add = 0.0;
                    for p in &mut pieces {
                        p.x += add;
                        let grown = each * cp_len(&p.text);
                        p.w += grown;
                        p.spc = Some(p.spc.unwrap_or(0.0) + each);
                        add += grown;
                    }
                    if gaps == 0 {
                        placed = pieces.clone();
                        meta.clone_from(&pmeta);
                        kinds.clone_from(&pkinds);
                        w += extra;
                    }
                }
            }
            let extra = extra - shared;
            if (extra > 0.0 || lit) && gaps > 0 {
                let extra = max(extra, 0.0);
                let g = extra / gaps as f64;
                let mut add = 0.0;
                for (k, p) in pieces.iter_mut().enumerate() {
                    p.x += add;
                    if all_space(&p.text) && k + 1 < n {
                        add += g;
                        if ppt {
                            // an underline and a highlight go through the wider space
                            p.w += g;
                        }
                    }
                }
                w += extra + shared;
                if ppt {
                    kinds = pkinds;
                }
                if ppt || pb.is_some() {
                    placed = pieces;
                    meta = pmeta;
                    drop_spaces = true;
                } else {
                    placed = pieces.into_iter().filter(|p| !all_space(&p.text)).collect();
                }
            }
        } else if &*pl.align == "ctr" || dist_centre {
            dx = (col_w - (pl.mar_l - ins_l) - w) / 2.0;
            if ppt {
                let para = u32::try_from(pl.para).unwrap_or(u32::MAX);
                dx += if carried.0 == para { carried.1 } else { 0.0 };
                if pl.hang > 0.0 && dx < 0.0 {
                    carried = (para, dx);
                }
            }
        } else if &*pl.align == "r" {
            dx = col_w - (pl.mar_l - ins_l) - w;
        }
        // a line longer than a box that does not wrap reaches out of it on the side of its alignment
        // (and a centred one that has a sign past the margin goes past both)
        if dx > 0.0 || (ppt && (!wrap || (pl.hang > 0.0 && &*pl.align == "ctr"))) {
            for pr in &mut placed {
                pr.x += dx;
            }
            // a right-to-left paragraph's bullet keeps its distance to the text when the alignment moves it (measured,
            // rtl-bu-char-l: left-aligned, the bullet stands right of the text, not at the box's edge)
            if (rtl_para || ppt)
                && let Some(b) = pl.bullet.as_mut()
            {
                b.x += dx;
            }
        }
        // front D: each tab segment in its visual order, and a right-to-left paragraph mirrored in the column (its bullet too)
        if pb.is_some() {
            if ppt {
                for (p, (_, level)) in placed.iter_mut().zip(&meta) {
                    p.mark = direction_mark(&p.text, *level);
                }
            }
            let mirror = rtl_para.then_some(2.0 * ins_l + col_w);
            bidi_reposition(&mut placed, &meta, mirror);
            if drop_spaces && !ppt {
                placed.retain(|p| !(!p.text.is_empty() && p.text.chars().all(is_js_space)));
            }
            if let (Some(c), Some(b)) = (mirror, pl.bullet.as_mut()) {
                b.x = c - b.x - pl.bullet_w;
            }
        }
        if col_shift > 0.0 {
            for pr in &mut placed {
                pr.x += col_shift;
            }
            if let Some(b) = &mut pl.bullet {
                b.x += col_shift;
            }
        }
        let le = line_exp.get(i).copied().unwrap_or(0.0);
        let ts_base = h * if le != 0.0 { le } else { BASELINE_FACTOR };
        let base = ppt_lines.get(i).copied().flatten().map_or(ts_base, |(off, _)| off);
        // how far the line reaches, from where its alignment lets it start
        let dx = if dx > 0.0 || !wrap { dx } else { 0.0 };
        let (from, to) = if rtl_para { (col_w - (pl.mar_l - ins_l) - w - dx, col_w - dx) } else { (dx, pl.mar_l - ins_l + w + dx) };
        reach = (min(reach.0, from), max(reach.1, to));
        let algn = tb.paragraphs.get(pl.para).filter(|_| ppt).and_then(|p| p.x().font_algn.as_deref());
        let turned = matches!(opts.flow, Flow::EastAsian | Flow::Mongolian);
        if turned || matches!(algn, Some("t" | "ctr")) {
            // each run is centred (or against the top) on its own
            let below = |f: &LayoutFont| if turned || algn == Some("ctr") { off_middle(f) } else { real_box(f).0 };
            let lowest = placed.iter().map(|p| below(&p.font)).fold(0.0, max);
            for p in &mut placed {
                let up = lowest - below(&p.font) + p.rise.unwrap_or(0.0);
                p.rise = Some(up).filter(|v| *v != 0.0);
            }
        }
        let mut marks = Vec::new();
        if ppt && !env.stacked && (kinds.iter().any(|k| k.highlight.is_some()) || placed.iter().any(|p| p.underline || p.strike)) {
            marks = super::marks::marks(&placed, &kinds, line_feet(&placed));
            if tail > 0.0
                && let Some(i) = marks.iter().rposition(|k| k.behind)
                && let Some(k) = marks.get_mut(i)
            {
                if just {
                    let after = super::marks::Mark { x0: k.x1, x1: k.x1 + tail, ..k.clone() };
                    marks.push(after);
                } else {
                    k.x1 += tail;
                }
            }
            // the strikethrough of the first run goes through its bullet
            if let (Some(b), Some(first)) = (pl.bullet.as_ref(), placed.first().filter(|p| p.strike))
                && !rtl_para
            {
                for k in marks.iter_mut().filter(|k| !k.behind && k.y0 < 0.0 && k.x0 == first.x) {
                    k.x0 = b.x;
                }
            }
        }
        if ppt {
            placed.retain(|p| p.text != "\t");
            // the spaces of a justified line were kept for the marks and the bidi order
            if drop_spaces || (just && placed.len() > 1) {
                placed.retain(|p| !(!p.text.is_empty() && p.text.chars().all(is_js_space)));
            }
        }
        if env.stacked {
            let single = min(h, singles.get(i).copied().unwrap_or(h));
            stack_line(&mut lines, m, placed, pl.bullet.take(), (y, h, single), box_h, opts.flow, pl.para);
            y += h + if after { space } else { 0.0 };
            continue;
        }
        lines.push(PlacedLine {
            runs: placed,
            top: y,
            baseline: y + base,
            height: h,
            bullet: pl.bullet.take(),
            para: u32::try_from(pl.para).unwrap_or(u32::MAX),
            marks,
        });
        y += h;
        if after {
            y += space;
        }
    }
    if tb.x().anchor_ctr == Some(true) {
        // the block of the lines as they are aligned is centred
        let dx = if reach.0.is_finite() && reach.1.is_finite() { (col_w - reach.0 - reach.1) / 2.0 } else { 0.0 };
        for l in &mut lines {
            if env.stacked {
                l.baseline += dx;
                l.top += dx;
                continue;
            }
            l.runs.iter_mut().for_each(|r| r.x += dx);
            l.marks.iter_mut().for_each(|k| (k.x0, k.x1) = (k.x0 + dx, k.x1 + dx));
            if let Some(b) = l.bullet.as_mut() {
                b.x += dx;
            }
        }
    }
    if opts.flow == Flow::Mongolian {
        // the first line is at the other side
        for l in &mut lines {
            let base = l.baseline - l.top;
            l.top = box_h - l.top - l.height;
            l.baseline = l.top + base;
        }
    }
    Ok(TextLayoutResult { lines, total_h })
}

/// The number of a list in the pieces it is drawn in, from the left: the Thai letters apart, for they have a size of their own,
/// and in a right-to-left paragraph (`rtl`) by its order, with the brackets that face the other way written so, as in
/// PowerPoint's own file (`1)` is `(1` there). Letters written right to left stay in their order, marked.
fn number_parts(text: &str, rtl: bool) -> Vec<(String, bool)> {
    if rtl && text.chars().any(maybe_rtl) {
        return vec![(text.to_owned(), true)];
    }
    let mut shown = text.to_owned();
    if rtl {
        // a number or Latin letters, and the signs around it: these go to the other side
        let word = |c: char| c.is_alphanumeric();
        let from = text.find(word).unwrap_or(0);
        let to = text.rfind(word).and_then(|i| text.get(i..)?.chars().next().map(|c| i + c.len_utf8())).unwrap_or(text.len());
        let turned = |s: &str| {
            s.chars().rev().map(|c| uo_text::bidi::mirror(u32::from(c)).and_then(char::from_u32).unwrap_or(c)).collect::<String>()
        };
        if let (Some(before), Some(middle), Some(after)) = (text.get(..from), text.get(from..to), text.get(to..)) {
            shown = format!("{}{middle}{}", turned(after), turned(before));
        }
    }
    let mut out: Vec<(String, bool)> = Vec::new();
    for c in shown.chars() {
        match out.last_mut() {
            Some((t, _)) if t.chars().any(is_thai) == is_thai(c) => t.push(c),
            _ => out.push((c.to_string(), false)),
        }
    }
    out
}

/// What the marks of a line need of a run.
fn kind_of(r: &DRun<'_>, run: usize, env: &Env<'_>) -> super::marks::Kind {
    let deco = r.ex().and_then(|e| e.deco());
    super::marks::Kind {
        highlight: r.ex().and_then(|e| e.highlight().cloned()),
        underline: deco.and_then(|d| d.underline.clone()),
        underline_color: deco.and_then(|d| d.underline_color.clone()),
        double_strike: deco.is_some_and(|d| d.double_strike),
        full_size: scaled_sz(r.sz.unwrap_or(env.default_sz), env.sc),
        run,
    }
}

/// The foot of the letters of a line below its baseline and the height of a highlight (EMU): the descent of the line and the real
/// height of the fonts on it.
fn line_feet(runs: &[PlacedRun]) -> (f64, f64) {
    let (mut foot, mut up, mut down) = (0.0, 0.0, 0.0);
    for r in runs {
        let n = super::face_numbers::face_numbers(&r.font.family, r.font.bold, r.font.italic);
        let sz = r.font.size_pt * EMU_PER_POINT;
        foot = max(foot, LINE_FACTOR * sz * n.descent / (n.ascent + n.descent));
        (up, down) = (max(up, n.ascent * sz / 1000.0), max(down, n.descent * sz / 1000.0));
    }
    (foot, up + down)
}

/// The letters of a line of stacked text, each in its place on the page: the lines of the layout are its columns.
#[allow(clippy::too_many_arguments)]
fn stack_line(
    lines: &mut Vec<PlacedLine>,
    m: &mut Meter<'_>,
    placed: Vec<PlacedRun>,
    bullet: Option<PlacedBullet>,
    (top, height, single): (f64, f64, f64),
    page_w: f64,
    flow: Flow,
    para: usize,
) {
    // the letters stand at the left of the room of the line, whichever side it starts from
    let middle = if flow == Flow::StackedRtl { page_w - top - height } else { top } + single / 2.0;
    let para = u32::try_from(para).unwrap_or(u32::MAX);
    let mut put = |line: PlacedLine| lines.push(line);
    // from the top of its cell to the baseline of a letter
    let down = |(cell, descent): (f64, f64)| (cell - descent) * EMU_PER_POINT;
    if let Some(mut b) = bullet {
        let c = b.text.chars().next().unwrap_or(' ');
        let baseline = b.x + down(Cells::new(&b.font).of(c));
        b.x = middle - measure_emu(m, &b.text, &b.font) / 2.0;
        put(PlacedLine { runs: Vec::new(), top: b.x, baseline, height, bullet: Some(b), para, marks: Vec::new() });
    }
    for mut r in placed {
        let mut at = r.x;
        // (each letter is a copy of the run without the text of the others)
        let text = std::mem::take(&mut r.text);
        let mut cells = Cells::new(&r.font);
        for g in uo_text::grapheme::graphemes(&text) {
            let c = first_char(g);
            let room = cells.of(c);
            let step = room.0 * EMU_PER_POINT + r.spc.unwrap_or(0.0);
            if !is_js_space(c) {
                let w = measure_emu(m, g, &r.font);
                let run = PlacedRun {
                    text: g.to_string(),
                    x: middle - w / 2.0,
                    w,
                    spc: None,
                    underline: false,
                    strike: false,
                    mark: None,
                    ..r.clone()
                };
                let baseline = at + down(room);
                put(PlacedLine { runs: vec![run], top: baseline, baseline, height: 0.0, bullet: None, para, marks: Vec::new() });
            }
            at += step;
        }
    }
}

/// The share of the ascent in the line box of a run's own face.
fn face_ratio(m: &mut Meter<'_>, f: &LayoutFont) -> f64 {
    let known = super::measure::known_line_box(&f.family);
    let asked = if known.is_some() { None } else { m.font_box(&mfont(f)) };
    match known.or(asked) {
        Some((a, d)) if a.is_finite() && d.is_finite() && a > 0.0 && d >= 0.0 => a / (a + d),
        _ => ABSENT_FACE_RATIO,
    }
}

/// The height the columns of a body are filled to and the height of the tallest one: the box, and where the lines do not fit in
/// all the columns, one more line at a time until they do.
fn column_room(heights: &[f64], spacers: &[f64], feet: &[f64], columns: f64, box_h: f64) -> (f64, f64) {
    let fill = |room: f64| -> (Option<f64>, f64) {
        let (mut col, mut y, mut tallest) = (1.0, 0.0, 0.0);
        for (i, h) in heights.iter().enumerate() {
            y += spacers.get(i).copied().unwrap_or(0.0);
            if y + h > room + 1e-6 && y > 0.0 {
                if col >= columns {
                    return (Some(*h), tallest);
                }
                col += 1.0;
                y = 0.0;
            }
            // columns taller than the box end at the foot of their last letters
            let foot = feet.get(i).copied().filter(|f| *f > 0.0 && room > box_h);
            tallest = max(tallest, y + foot.unwrap_or(*h));
            y += h;
        }
        (None, tallest)
    };
    let mut room = box_h;
    // no column can be lower than its part of the lines
    let part = heights.iter().sum::<f64>() / columns;
    let first = heights.first().copied().unwrap_or(0.0);
    if first > 0.0 && part.is_finite() && part > room {
        room += max(0.0, floor((part - room) / first) - 1.0) * first;
    }
    for _ in 0..256 {
        match fill(room) {
            (None, tallest) => return (room, tallest),
            (Some(line), _) if line > 0.0 => room += line,
            _ => break,
        }
    }
    (room, room)
}

/// Two insets of a side of `size` that cross each other meet in the middle.
fn crossed(a: f64, b: f64, size: f64) -> (f64, f64) {
    if a + b <= size {
        return (a, b);
    }
    let middle = (a + size - b) / 2.0;
    (middle, size - middle)
}

/// The numbered lists of a body as PowerPoint counts them (`!SlidesRules::ts_text`): a level goes on while the scheme and the
/// start value stay the same, and starts again when they change, after a paragraph of its level or above that has no number
/// (an empty one too), and after a number of a level above.
#[derive(Default)]
struct Lists(Vec<(f64, Box<str>, Option<f64>, i64)>);

impl Lists {
    fn next(&mut self, level: f64, scheme: &str, start: Option<f64>) -> i64 {
        self.0.retain(|l| l.0 <= level);
        if let Some(l) = self.0.iter_mut().find(|l| l.0 == level && &*l.1 == scheme && l.2 == start) {
            l.3 = l.3.saturating_add(1);
            return l.3;
        }
        self.0.retain(|l| l.0 < level);
        let first = start.filter(|s| s.is_finite()).map_or(1, |s| i64::from(uo_jsnum::conv::to_int32(s)));
        self.0.push((level, scheme.into(), start, first));
        first
    }

    fn stop(&mut self, level: f64) {
        self.0.retain(|l| l.0 < level);
    }
}

/// The ascent share of a face PowerPoint has no metrics for: it draws an absent family with Calibri's metrics
/// (`usWinAscent` 1950 / `usWinDescent` 550; measured, `browser-font-facts`).
const ABSENT_FACE_RATIO: f64 = 1950.0 / 2500.0;

/// PowerPoint's baseline in a line (Slides wave 5, measured: `uo-dml-render.md` "First-line baseline"), from the line
/// top, EMU. `h` = the line height, `line_sz` = the largest size of the line (EMU), `le` = the TS factor of expanded or
/// exact spacing (0 = single or reduced), `faces` = `(size pt, ascent share)` of each run of the line. Each face's
/// single line (1.2 × size) splits at its ascent share `r` = ascent / (ascent + descent) (win metrics, or typo + gap
/// with `USE_TYPO_METRICS`); the line takes the largest ascent `A` and the largest descent `D` of its faces, normalized
/// to 1.2 × the largest size: `A' = 1.2·M·A/(A+D)`, `D' = 1.2·M − A'`. Then, with the descent overshoot
/// `x = max(0, D' − 0.3·M)` (0.3·M = the TS descent: 0.25 of a single line):
/// - single or reduced spacing (`h ≤ 1.2·M`): `max(0.75·h − x, A' − (1.2·M − h))` (= `A'` at 100 %);
/// - expanded or exact: `le·h − x` (`le` = 0.75, the TS factor; a face whose descent overshoots sits higher).
///
/// Returns the baseline offset and `D'`, the descent the block keeps below the last baseline (every spacing, measured).
/// Mixed faces under reduced and expanded spacing measured too (b3-mix-80/150/x50, 12 cases within the drift).
fn ppt_baseline(h: f64, line_sz: f64, le: f64, faces: &[(f64, f64)]) -> Option<(f64, f64)> {
    let (mut a, mut d) = (0.0_f64, 0.0_f64);
    for &(sz, r) in faces {
        if !(sz.is_finite() && sz > 0.0 && r.is_finite()) {
            continue;
        }
        a = max(a, 1.2 * sz * r);
        d = max(d, 1.2 * sz * (1.0 - r));
    }
    if a + d <= 0.0 || line_sz.is_nan() || line_sz <= 0.0 {
        return None;
    }
    let single = 1.2 * line_sz;
    let a1 = single * a / (a + d);
    let x = max(0.0, (single - a1) - 0.3 * line_sz);
    let off = if le != 0.0 { le * h - x } else { max(0.75 * h - x, a1 - (single - h)) };
    Some((off, single - a1))
}

/// `text.match(/\s+|\S+/g) ?? [text]`: alternating runs of JS white space and of the rest.
fn space_tokens(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut start = 0usize;
    let mut it = text.char_indices().peekable();
    while let Some((_, c)) = it.next() {
        let sp = is_js_space(c);
        if matches!(it.peek(), Some(&(_, d)) if is_js_space(d) == sp) {
            continue;
        }
        let end = it.peek().map_or(text.len(), |&(j, _)| j);
        out.push(text.get(start..end).unwrap_or(""));
        start = end;
    }
    if out.is_empty() {
        out.push(text);
    }
    out
}

// ------------------------------------------------------------------------------------------------ bidi (front D)

/// The bidi of one paragraph (front D, `!SlidesRules::ts_no_bidi`): levels over the text of its display runs (a line break
/// stands as a space, so it does not end the bidi paragraph), by the languages of the runs
/// ([`BidiRules::POWERPOINT_LANGUAGES`], `uo-text-bidi.md`); a run without one counts as left to right.
struct ParaBidi {
    para: BidiParagraph,
    /// the byte where each display run starts in the paragraph text
    starts: Vec<usize>,
    /// the UTF-16 unit of each byte of it, and its length
    units: Vec<u32>,
    /// the paragraph is right to left (`a:pPr rtl`)
    rtl: bool,
}

impl ParaBidi {
    /// `None` for a left-to-right paragraph whose text resolves all at level 0 (Latin text costs one scan, no allocation
    /// past the text).
    fn of(runs: &[DRun<'_>], rtl: bool, ppt: bool, scratch: &mut BidiScratch) -> Option<ParaBidi> {
        let rtl_run = |r: &DRun<'_>| r.kind.rtl() || (!r.kind.east_asian() && r.text.chars().any(maybe_rtl));
        // (Hebrew in a run marked as Chinese is left to right, but the painters have to be told)
        if !rtl && !runs.iter().any(|r| rtl_run(r) || r.text.chars().any(maybe_rtl)) {
            return None;
        }
        let mut starts = Vec::with_capacity(runs.len());
        let mut len = 0;
        // each unit as the language of its run orders it, and the unit of each byte of the text
        let (mut text, mut units): (Vec<u16>, Vec<u32>) = (Vec::new(), Vec::new());
        let to32 = |v: usize| u32::try_from(v).unwrap_or(u32::MAX);
        let mut spans: Vec<RunSpan> = Vec::new();
        for r in runs {
            starts.push(len);
            len += r.text.len();
            let from = to32(text.len());
            if r.text == "\n" {
                units.push(from);
                text.push(u16::from(b' '));
            } else {
                for c in r.text.chars() {
                    units.extend(std::iter::repeat_n(to32(text.len()), c.len_utf8()));
                    text.extend_from_slice(ordered_as(c, r.kind).encode_utf16(&mut [0; 2]));
                }
            }
            if ppt {
                spans.push(RunSpan { range: from..to32(text.len()), rtl: r.kind.rtl() });
            }
        }
        units.push(to32(text.len()));
        let base = if rtl { BaseDirection::Rtl } else { BaseDirection::Ltr };
        let mut para = BidiParagraph::default();
        let rules = if ppt { &BidiRules::POWERPOINT_LANGUAGES } else { &BidiRules::POWERPOINT };
        resolve_utf16(&text, base, &spans, &[], rules, scratch, &mut para);
        if ppt && turn_brackets(&mut text, runs, &spans, &para) {
            resolve_utf16(&text, base, &spans, &[], rules, scratch, &mut para);
        }
        if !rtl && para.is_all_ltr() && !(ppt && runs.iter().any(|r| r.text.chars().any(maybe_rtl))) {
            return None;
        }
        Some(ParaBidi { para, starts, units, rtl })
    }

    /// The unit of a byte of the text.
    fn unit(&self, byte: usize) -> u32 {
        self.units.get(byte).or(self.units.last()).copied().unwrap_or(0)
    }

    /// Whether the character before `at` in a piece runs in the direction opposite to the paragraph's.
    fn against(&self, pc: &Piece, at: usize) -> bool {
        let i = self.starts.get(pc.run).copied().unwrap_or(0) + pc.at + at;
        let unit = i.checked_sub(1).map(|i| self.unit(i));
        unit.is_some_and(|u| self.para.level_at(u).is_rtl() != self.para.base_level().is_rtl())
    }

    /// The pieces of one line cut where the level or the island changes, with each piece's level (a tab gets the
    /// paragraph's) and [`ISLAND`].
    fn split_line(&self, merged: Vec<Piece>, scratch: &mut BidiScratch) -> (Vec<Piece>, Vec<u8>) {
        let abs = |pc: &Piece| self.starts.get(pc.run).copied().unwrap_or(0) + pc.at;
        let (Some(first), Some(last)) = (merged.first(), merged.last()) else { return (merged, Vec::new()) };
        let start = abs(first);
        let end = abs(last) + last.text.len();
        if end <= start {
            return (merged, Vec::new());
        }
        let mut lv: Vec<Level> = Vec::new();
        let from = self.unit(start);
        line_levels(&self.para, from..self.unit(end), scratch, &mut lv);
        let base = self.para.base_level().number();
        // the parity of the island a character is in, next to its level: [`bidi_reposition`] orders the islands apart
        let island = |u: u32| if self.para.islands().partition_point(|&v| v <= u) & 1 == 1 { ISLAND } else { 0 };
        let level_at = |i: usize| {
            let u = self.unit(i);
            let level = u.checked_sub(from).and_then(|k| lv.get(usize::try_from(k).ok()?));
            level.map_or(base, |l| l.number()) | island(u)
        };
        let mut out: Vec<Piece> = Vec::with_capacity(merged.len());
        let mut lvls: Vec<u8> = Vec::with_capacity(merged.len());
        for pc in merged {
            let a = abs(&pc);
            if pc.text == "\t" {
                lvls.push(base);
                out.push(pc);
                continue;
            }
            let mut cut = 0usize;
            let mut cur = level_at(a);
            for (i, _) in pc.text.char_indices().skip(1) {
                let l = level_at(a + i);
                if l != cur {
                    out.push(Piece { text: pc.text.get(cut..i).unwrap_or("").into(), run: pc.run, at: pc.at + cut });
                    lvls.push(cur);
                    cut = i;
                    cur = l;
                }
            }
            out.push(Piece { text: pc.text.get(cut..).unwrap_or("").into(), run: pc.run, at: pc.at + cut });
            lvls.push(cur);
        }
        (out, lvls)
    }
}

/// A character standing for `c` with the direction the language of its run gives it, of the same length in UTF-16: in Hebrew and
/// Arabic every letter that is not Latin runs from the right and the digits of an Arabic run are Arabic numbers; in Chinese,
/// Japanese and Korean the letters of Hebrew and Arabic run from the left.
fn ordered_as(c: char, kind: LangKind) -> char {
    use uo_text::bidi::{BidiClass, bidi_class};
    let class = bidi_class(u32::from(c));
    let same = |one: char, two: char| if c.len_utf16() == 1 { one } else { two };
    match class {
        BidiClass::R | BidiClass::AL if kind.east_asian() => same('a', '\u{10000}'),
        BidiClass::L if kind.rtl() && !super::fallback::latin_letter(c) => same('א', '\u{10800}'),
        BidiClass::EN if kind == LangKind::Arabic => same('\u{661}', c),
        _ => c,
    }
}

/// In a run written from the right PowerPoint gives a stretch in the Latin font one direction once it has met a closing bracket that
/// runs from the right: `(abc) def` after Hebrew comes out as `fed )cba(`. Turns the Latin letters of these stretches; `true`: some were.
fn turn_brackets(text: &mut [u16], runs: &[DRun<'_>], spans: &[RunSpan], para: &BidiParagraph) -> bool {
    let mut open: Vec<u16> = Vec::new();
    let mut turned = false;
    for (r, span) in runs.iter().zip(spans) {
        let range = span.range.start as usize..span.range.end as usize;
        let Some(units) = text.get_mut(range.clone()) else { continue };
        let mut met = false;
        for (i, u) in units.iter().enumerate() {
            let pair = match u {
                0x28 | 0x5B | 0x7B => {
                    open.push(*u);
                    continue;
                }
                0x29 => 0x28,
                0x5D => 0x5B,
                0x7D => 0x7B,
                _ => continue,
            };
            if let Some(at) = open.iter().rposition(|o| *o == pair) {
                open.truncate(at);
                met |= para.level_at(span.range.start.saturating_add(u32::try_from(i).unwrap_or(u32::MAX))).is_rtl();
            }
        }
        if met && r.kind.rtl() && !r.own {
            let latin = |u: u16| char::from_u32(u32::from(u)).is_some_and(super::fallback::latin_letter);
            for u in units.iter_mut().filter(|u| latin(**u)) {
                *u = 0x5D0;
                turned = true;
            }
        }
    }
    turned
}

/// The bit over a piece's level (at most 126) that tells one island of the paragraph from the next.
const ISLAND: u8 = 0x80;

/// A character that may resolve right to left: a strong R or AL, or an explicit control (the quick test that keeps a Latin
/// paragraph off the bidi).
fn maybe_rtl(c: char) -> bool {
    use uo_text::bidi::{BidiClass, bidi_class};
    let u = u32::from(c);
    u >= 0x0590
        && matches!(
            bidi_class(u),
            BidiClass::R | BidiClass::AL | BidiClass::AN | BidiClass::RLE | BidiClass::RLO | BidiClass::RLI | BidiClass::FSI
        )
}

/// Places each tab segment of a line in visual order: the pieces of a segment keep their advances (`x` of the next piece of
/// the segment minus their own `x`, so the justification's gaps travel with the space before them) and follow the L2 order
/// of their levels from the segment's start; `mirror` (`left + right` of the column) turns the segment around the column
/// first (a right-to-left paragraph laid out in the mirrored box).
fn bidi_reposition(placed: &mut [PlacedRun], meta: &[(u32, u8)], mirror: Option<f64>) {
    let n = placed.len().min(meta.len());
    let mut order: Vec<u32> = Vec::new();
    let mut adv: Vec<f64> = Vec::new();
    let mut levels: Vec<Level> = Vec::new();
    let mut items: Vec<Option<usize>> = Vec::new();
    let mut i = 0usize;
    while i < n {
        let seg = meta.get(i).map_or(0, |m| m.0);
        let mut j = i;
        while j < n && meta.get(j).is_some_and(|m| m.0 == seg) {
            j += 1;
        }
        adv.clear();
        levels.clear();
        items.clear();
        for k in i..j {
            let lvl = meta.get(k).map_or(0, |m| m.1);
            if k > i && meta.get(k - 1).is_some_and(|m| (m.1 ^ lvl) & ISLAND != 0) {
                // nothing, at the paragraph's level, keeps the two islands apart
                adv.push(0.0);
                levels.push(if mirror.is_some() { Level::RTL } else { Level::LTR });
                items.push(None);
            }
            let x = placed.get(k).map_or(0.0, |p| p.x);
            let a = if k + 1 < j { placed.get(k + 1).map_or(0.0, |p| p.x) - x } else { placed.get(k).map_or(0.0, |p| p.w) };
            adv.push(a);
            levels.push(Level::new(lvl & !ISLAND).unwrap_or(Level::LTR));
            items.push(Some(k));
        }
        let total: f64 = adv.iter().sum();
        let s0 = placed.get(i).map_or(0.0, |p| p.x);
        let mut cur = match mirror {
            Some(c) => c - (s0 + total),
            None => s0,
        };
        visual_to_logical(&levels, &mut order);
        for &v in &order {
            let v = v as usize;
            if let Some(p) = items.get(v).copied().flatten().and_then(|k| placed.get_mut(k)) {
                p.x = cur;
            }
            cur += adv.get(v).copied().unwrap_or(0.0);
        }
        i = j;
    }
}

/// `autoNumCounters` (text-layout.ts:315): a 9-element array indexed by the paragraph level, which the reader gives
/// as `parseInt(lvl)` clamped by `Math.min(…, 8)` — so a negative or `NaN` level indexes a PROPERTY of the array
/// that persists like an element. Keyed by the number as `String(level)` names it (`-0` is `0`, every `NaN` is
/// one key); absent reads as `?? 0`.
#[derive(Default)]
struct Counters(Vec<(u64, i64)>);

impl Counters {
    fn key(level: f64) -> u64 {
        if level.is_nan() {
            f64::NAN.to_bits()
        } else if level == 0.0 {
            0
        } else {
            level.to_bits()
        }
    }

    fn get(&self, level: f64) -> i64 {
        let k = Self::key(level);
        self.0.iter().find(|e| e.0 == k).map_or(0, |e| e.1)
    }

    fn set(&mut self, level: f64, v: i64) {
        let k = Self::key(level);
        match self.0.iter_mut().find(|e| e.0 == k) {
            Some(e) => e.1 = v,
            None => self.0.push((k, v)),
        }
    }

    /// `for (let l = from; l < 9; l++) counters[l] = 0`: every key the loop reaches (`from`, `from + 1`, … below 9).
    /// Absent keys already read as 0, so only present ones change; a `NaN` start runs no iteration.
    fn reset_from(&mut self, from: f64) {
        for e in &mut self.0 {
            let k = f64::from_bits(e.0);
            if !k.is_nan() && k >= from && k < 9.0 && (k - from).fract() == 0.0 {
                e.1 = 0;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::number_end;

    #[test]
    fn a_decimal_tab_ends_the_whole_part_of_the_first_number() {
        for (text, lang, at) in [
            ("12.345,6 x", "en-US", Some(2)),
            ("12.345,6 x", "pt-BR", Some(6)),
            // neither a period nor a comma groups the thousands
            ("12.345,6 x", "fr-FR", Some(2)),
            ("7,89.5", "de-CH", Some(1)),
            ("7,89.5", "hi-IN", Some(4)),
            ("12 kg", "pt-BR", Some(2)),
            ("12%", "en-US", Some(2)),
            ("3,5", "en-US", None),
            ("abc.def", "en-US", Some(3)),
            ("abc.def", "pt-BR", None),
        ] {
            assert_eq!(number_end(text, lang, &mut false), at, "{text} {lang}");
        }
        // the digits may be in the run before
        assert_eq!(number_end(" kg", "en-US", &mut true), Some(0));
    }
}
