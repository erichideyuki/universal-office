//! The PDF of a workbook as Excel prints it ([`super::Pagination::Excel`], the default of [`super::to_pdf`]): every
//! visible sheet (or the chosen one) paginated by its page setup — paper and orientation, margins, scale or fit to
//! N × M pages, print areas (each on its own pages), repeated title rows/columns, manual and automatic breaks, page order,
//! centring, gridlines, row/column headings, headers and footers with their codes and odd/even/first variants — in
//! Excel's printer geometry ([`super::print_metrics`]). Record `core/docs/modules/uo-xlsx.md` "Print pagination — Excel
//! measured (as built)".
//!
//! Two phases: the page plans of every sheet (bands of rows and columns: cheap, gives `&N`), then each page is laid out
//! and painted at once (memory bounded by one page).

use std::collections::HashMap;
use std::sync::Arc;

use uo_fonts::FontLimits;
use uo_fonts::catalog::script_fallbacks::{FallbackStyle, OfficeApp, script_fallbacks, script_of};
use uo_fonts::cjk_slices::{CjkSliceTable, slice_family, split_slice_family};
use uo_jsnum::math;
use uo_pdf::{FontId, GlyphOptions, PdfColor, PdfDocument, PlacedGlyph, hex_color};

use super::model::{Ctx, Grid, GridRow, Scope, at, build_grid, check_cells, fill_color, select_sheets, sheet_ix, worksheet};
use super::print_metrics::{DEV, DPI, FamilyMetrics, PFont, PT, emp, known};
use super::print_setup::{PT_BR_DEFAULT_MARGINS, Rect, Setup, paper_dots, read_setup};
use super::{ExportError, PdfOptions};
use crate::book::Book;
use crate::view::drawing::{Drawings, PrintPlaced};
use print_cells::{Crossed, Layers, PageCells, Paint};
use print_text::FontCache;

#[path = "print_draw.rs"]
mod draw;
#[path = "print_cells.rs"]
mod print_cells;
#[path = "print_text.rs"]
mod print_text;
use crate::read::model::{Font, Styles};

/// The underline and the strike of a text item `w` points wide.
fn decorations(page: &mut uo_pdf::PageWriter<'_, Vec<u8>>, fonts: &Fonts, t: &TextItem, color: &PdfColor, w: f64) {
    for (down, th) in print_text::decorations(fonts, t) {
        let y = t.base * PT + down;
        page.line(t.x * PT, y, t.x * PT + w, y, color, th, &[]);
    }
}

// ───────────────────────────── fonts ─────────────────────────────

/// A caller font: the program (advances), the PDF font, its family and vertical metrics.
pub(crate) struct Var {
    pub bold: bool,
    pub italic: bool,
    pub program: uo_fonts::FontProgram,
    pub font: FontId,
    family: String,
    metrics: FamilyMetrics,
    /// the face is a serif (PANOSE): Excel's fallback of a script picks by it
    serif: bool,
    /// an open script substitute (Noto Sans Arabic, a CJK slice…): only the script fallback draws with it, never a cell
    /// whose family is absent
    script: bool,
    /// the face the shaper reads (front D: right-to-left and complex-script lines)
    #[cfg_attr(not(feature = "shape"), allow(dead_code))]
    pub face: Arc<uo_fonts::face::Face>,
    /// The advances of the ASCII characters it draws itself (font units): nearly every text is measured with them alone.
    ascii: [Option<u16>; 128],
    /// The ink of each of them ([`Var::ink`]).
    ink: std::sync::OnceLock<Vec<Option<[f64; 4]>>>,
}

impl Var {
    /// Where the ink of each ASCII character ends, in font units from its origin: at the left, the right, over the baseline and
    /// under it. `None`: another font draws it, or its outline cannot be read.
    fn ink(&self) -> &[Option<[f64; 4]>] {
        use uo_fonts::outline::OutlineCmd::{L, M, Q, Z};
        self.ink.get_or_init(|| {
            let one = |(cp, adv): (u32, &Option<u16>)| {
                (*adv)?;
                let mut ink = [0.0, 0.0, f64::NEG_INFINITY, f64::NEG_INFINITY];
                let mut add = |x: f64, y: f64| {
                    for (k, v) in ink.iter_mut().zip([-x, x, y, -y]) {
                        *k = math::max(*k, v);
                    }
                };
                for c in self.face.glyph_outline(self.program.glyph_id(cp))?.iter() {
                    match *c {
                        M { x, y } | L { x, y } => add(x, y),
                        Q { cx, cy, x, y } => {
                            add(cx, cy);
                            add(x, y);
                        }
                        Z => {}
                    }
                }
                Some(ink)
            };
            (0u32..).zip(&self.ascii).map(one).collect()
        })
    }
}

/// What a text draws outside its clip, which is written only for that: most cells of a sheet draw nothing outside, and a clip is
/// half of what one takes in the page.
#[derive(Clone, Copy, PartialEq)]
enum Outside {
    Nothing,
    /// Only over or under it (the descenders of a page printed small): the cells of a row share the clip.
    Rows,
    /// What the glyphs draw is only known of ASCII, without lines or a turn.
    Any,
}

fn outside_clip(fonts: &Fonts, t: &TextItem, clip: [f64; 4]) -> Outside {
    if t.underline != 0 || t.strike || t.turn != 0.0 || t.rtl {
        return Outside::Any;
    }
    let Some(v) = fonts.vars.get(t.var) else { return Outside::Any };
    let k = t.size_pt / PT / f64::from(v.program.units_per_em().max(1));
    // the clip in font units from the start of the text; a quarter of a dot over it (0.03 pt) shows nowhere, and is what the
    // round digits of a page printed small go under the baseline on which their row ends
    let left = (t.x - clip[0] + 0.25) / k;
    let right = (clip[2] + 0.25 - t.x) / k;
    let (over, under) = ((t.base - clip[1] + 0.25) / k, (clip[3] + 0.25 - t.base) / k);
    let ink = v.ink();
    let mut pen = 0.0;
    let mut out = Outside::Nothing;
    for &u in &t.text {
        let i = usize::from(u);
        let (Some(Some(adv)), Some(Some(g))) = (v.ascii.get(i), ink.get(i)) else { return Outside::Any };
        if g[0] - pen > left || pen + g[1] > right {
            return Outside::Any;
        }
        if g[2] > over || g[3] > under {
            out = Outside::Rows;
        }
        pen += f64::from(*adv);
    }
    out
}

/// A CSS colour; most texts are black.
type Css = std::borrow::Cow<'static, str>;
const BLACK: Css = Css::Borrowed("#000000");

fn lower(s: &str) -> String {
    s.to_lowercase()
}

/// The caller fonts and the family resolution of the workbook's font names.
pub(crate) struct Fonts {
    pub vars: Vec<Var>,
    /// the slice table of the sliced CJK substitutes (`PdfOptions::cjk_slices`)
    cjk: Option<Arc<CjkSliceTable>>,
    /// where the families the script fallback asked for and lacked are noted (`PdfOptions::wanted`)
    wanted: Option<uo_pptx::pdf::Wanted>,
    /// The fallbacks found ([`Fonts::glyph_var`]): a text in another script asks for each of its characters several times.
    drawn: std::cell::RefCell<HashMap<(usize, u32), usize>>,
}

impl Fonts {
    pub fn load(doc: &mut PdfDocument<Vec<u8>>, opts: &PdfOptions) -> Result<Self, ExportError> {
        let mut vars = Vec::with_capacity(opts.fonts.len());
        for (i, f) in opts.fonts.iter().enumerate() {
            let program =
                uo_fonts::FontProgram::parse(f.bytes.clone(), &FontLimits::default()).map_err(|e| ExportError::Font(format!("{e:?}")))?;
            let face =
                uo_fonts::face::Face::parse(f.bytes.clone(), &FontLimits::default()).map_err(|e| ExportError::Font(format!("{e:?}")))?;
            let family = uo_fonts::info::face_info(&f.bytes)
                .ok()
                .map(|fi| String::from_utf16_lossy(&fi.names.family))
                .filter(|s| !s.is_empty())
                .unwrap_or_default();
            let fm = face.metrics();
            let upem = f64::from(fm.units_per_em.max(1));
            let digit =
                (u32::from('0')..=u32::from('9')).map(|cp| f64::from(program.advance_width(program.glyph_id(cp)))).fold(0.0, math::max);
            let span_hhea = f64::from(fm.ascender) - f64::from(fm.descender);
            let span_win = f64::from(fm.us_win_ascent) + f64::from(fm.us_win_descent);
            let metrics = FamilyMetrics {
                upem,
                digit,
                win_ascent: f64::from(fm.us_win_ascent),
                top: f64::from(fm.us_win_ascent),
                win_descent: f64::from(fm.us_win_descent),
                ext_leading: math::max(0.0, f64::from(fm.line_gap) - (span_win - span_hhea)),
                row_delta: 0.0,
                desc_delta: 0.0,
            };
            let name = f.name.clone().unwrap_or_else(|| format!("Font{i}"));
            let font = doc.embed_font(&name, f.bytes.clone(), super::EmbeddedProgram::new(program.clone(), opts));
            let serif = uo_fonts::catalog::script_fallbacks::panose_serif(fm.panose.as_ref().map(|p| &p[..]));
            let family = lower(&family);
            let script = is_script_family(&family) || f.name.as_deref().is_some_and(|n| split_slice_family(n).is_some());
            let mut ascii = [None; 128];
            for (cp, slot) in (0u32..).zip(ascii.iter_mut()) {
                let g = program.glyph_id(cp);
                // as `glyph_var`: a control character and the space are never drawn with another font
                *slot = (cp <= 0x20 || g != 0).then(|| program.advance_width(g));
            }
            vars.push(Var {
                bold: f.bold,
                italic: f.italic,
                program,
                font,
                family,
                metrics,
                serif,
                script,
                face: Arc::new(face),
                ascii,
                ink: std::sync::OnceLock::new(),
            });
        }
        Ok(Fonts { vars, cjk: opts.cjk_slices.clone(), wanted: opts.wanted.clone(), drawn: std::cell::RefCell::default() })
    }

    /// The caller font that draws `cp` in a run of caller font `var`: `var` itself when it has the glyph, else Excel's
    /// fallback of the character's script (`script_fallbacks` for [`OfficeApp::Excel`], serif or sans by `var`'s face —
    /// measured: Thai in Tahoma, Arabic in Arial or Times New Roman, Han in MS Gothic or Yu Gothic…), each family the font
    /// given or its metric-compatible stand-in, else its OPEN substitute (`script_substitute`: Tahoma in Thai → Noto Sans Thai,
    /// MS Gothic → Noto Sans JP, a slice of it among the fonts given). A family none of the fonts is is noted in `wanted`.
    /// `var` when nothing has the glyph (it draws `.notdef`). Record `uo-xlsx.md` "Script fallback in the PDF".
    pub fn glyph_var(&self, var: usize, cp: u32) -> usize {
        let Some(v) = self.vars.get(var) else { return var };
        if v.ascii.get(cp as usize).is_some_and(Option::is_some) || cp <= 0x20 || v.program.glyph_id(cp) != 0 {
            return var;
        }
        if let Some(i) = self.drawn.borrow().get(&(var, cp)) {
            return *i;
        }
        let i = self.fallback(v, cp).unwrap_or(var);
        self.drawn.borrow_mut().insert((var, cp), i);
        i
    }

    fn fallback(&self, v: &Var, cp: u32) -> Option<usize> {
        let script = script_of(cp)?;
        for fam in script_fallbacks(OfficeApp::Excel, script, FallbackStyle { serif: v.serif, slot_named: false }) {
            let key = lower(fam);
            if let Some(i) = self.with_glyph(&key, v, cp) {
                return Some(i);
            }
            let Some(sub) = uo_fonts::catalog::script_substitute_for(&key, script) else {
                self.note(fam, v.bold);
                continue;
            };
            if let Some(i) = self.with_glyph(&lower(sub), v, cp) {
                return Some(i);
            }
            match self.cjk.as_ref().and_then(|t| t.slice_of(sub, cp)) {
                Some(id) => self.note(&slice_family(sub, id), v.bold),
                None => self.note(sub, v.bold),
            }
        }
        None
    }

    /// A caller font of family `key` (lower case) or of its metric-compatible stand-in with a glyph for `cp`, the style of `v`
    /// first.
    fn with_glyph(&self, key: &str, v: &Var, cp: u32) -> Option<usize> {
        let sub = uo_fonts::metric_substitute(key).map(lower);
        let ok = |w: &Var| (w.family == key || sub.as_deref() == Some(w.family.as_str())) && w.program.glyph_id(cp) != 0;
        let find = |p: &dyn Fn(&Var) -> bool| self.vars.iter().position(p);
        find(&|w| ok(w) && w.bold == v.bold && w.italic == v.italic).or_else(|| find(&|w| ok(w) && w.bold == v.bold)).or_else(|| find(&ok))
    }

    fn note(&self, family: &str, bold: bool) {
        if let Some(w) = &self.wanted {
            w.note(family, bold);
        }
    }

    /// The caller font for a workbook family and style: the same family (or its metric-compatible substitute), else
    /// the style among all, else the regular, else the first.
    pub fn pick(&self, family: &str, bold: bool, italic: bool) -> usize {
        let fam = lower(family);
        let sub = uo_fonts::metric_substitute(&fam).map(lower);
        let same = |v: &Var| v.family == fam || sub.as_deref() == Some(v.family.as_str());
        let find = |p: &dyn Fn(&Var) -> bool| self.vars.iter().position(p);
        find(&|v| same(v) && v.bold == bold && v.italic == italic)
            .or_else(|| find(&|v| same(v) && !v.bold && !v.italic))
            .or_else(|| find(&same))
            .or_else(|| find(&|v| !v.script && v.bold == bold && v.italic == italic))
            .or_else(|| find(&|v| !v.script && !v.bold && !v.italic))
            .unwrap_or(0)
    }

    /// Metrics of a workbook family: the measured table, else the caller font's.
    pub fn metrics(&self, family: &str, bold: bool, var: usize) -> FamilyMetrics {
        known(&lower(family), bold).or_else(|| self.vars.get(var).map(|v| v.metrics)).unwrap_or(FamilyMetrics {
            upem: 2048.0,
            digit: 1038.0,
            win_ascent: 1950.0,
            top: 1950.0,
            win_descent: 550.0,
            ext_leading: 0.0,
            row_delta: 0.0,
            desc_delta: 0.0,
        })
    }

    /// [`Fonts::width`] of a cell line drawn with base direction `rtl`: shaped when it needs it (front D, feature `shape`).
    pub fn line_width(&self, var: usize, text: &[u16], emp: f64, rtl: bool) -> f64 {
        #[cfg(feature = "shape")]
        if super::print_shape::needs_shaping(text, rtl)
            && let Some((_, w)) = super::print_shape::shape_line(self, var, text, emp, rtl)
        {
            return w;
        }
        let _ = rtl;
        self.width(var, text, emp)
    }

    /// Width (dots) of a text in caller font `var` at `emp` dots (each character in the font that draws it, `glyph_var`).
    pub fn width(&self, var: usize, text: &[u16], emp: f64) -> f64 {
        let Some(own) = self.vars.get(var) else { return 0.0 };
        // GDI advances at the printer resolution: whole dots per glyph (Excel's PDF adjusts each glyph to them with Tc)
        let mut w = 0.0;
        let own_upem = f64::from(own.program.units_per_em().max(1));
        for cp in code_points(text) {
            if let Some(Some(a)) = own.ascii.get(cp as usize) {
                w += math::round(f64::from(*a) * emp / own_upem);
                continue;
            }
            let Some(v) = self.vars.get(self.glyph_var(var, cp)) else { continue };
            let upem = f64::from(v.program.units_per_em().max(1));
            w += math::round(f64::from(v.program.advance_width(v.program.glyph_id(cp))) * emp / upem);
        }
        w
    }
}

/// The family (lower case) is one of the open script substitutes (`uo_fonts::catalog::SCRIPT_SUBSTITUTES`).
fn is_script_family(family: &str) -> bool {
    uo_fonts::catalog::SCRIPT_SUBSTITUTES.iter().any(|(_, _, open)| lower(open) == family)
}

/// `for (const ch of text)`: code points over UTF-16 (a lone surrogate is its own code point).
pub(crate) fn code_points(text: &[u16]) -> impl Iterator<Item = u32> + '_ {
    char::decode_utf16(text.iter().copied()).map(|r| match r {
        Ok(c) => c as u32,
        Err(e) => u32::from(e.unpaired_surrogate()),
    })
}

/// A resolved cell/header font: the caller font and the printer font.
#[derive(Clone)]
struct RFont {
    var: usize,
    family: Arc<str>,
    m: FamilyMetrics,
    emp: f64,
    /// [`Self::emp`] on a page of 100 %.
    full: f64,
    size_pt: f64,
}

impl RFont {
    /// The font as a page of 100 % has it.
    fn at_full_size(&self) -> PFont<'_> {
        PFont { emp: self.full, ..self.p() }
    }

    fn p(&self) -> PFont<'_> {
        PFont { family: &self.family, m: self.m, emp: self.emp }
    }
}

fn resolve(fonts: &Fonts, family: &str, bold: bool, italic: bool, size: f64, zoom: f64) -> RFont {
    let var = fonts.pick(family, bold, italic);
    let e = emp(size, zoom);
    RFont { var, family: lower(family).into(), m: fonts.metrics(family, bold, var), emp: e, full: emp(size, 100.0), size_pt: e * PT }
}

// ───────────────────────────── the plan of a sheet ─────────────────────────────

/// One band of a page: indices into the visible row/column lists of its area.
#[derive(Clone, Copy, Debug)]
struct Band {
    from: usize,
    to: usize,
}

/// A printed page: its area and the row/column bands.
#[derive(Clone, Copy, Debug)]
struct PagePlan {
    area: usize,
    rows: Band,
    cols: Band,
}

/// An area's visible rows and columns (1-based) and their sizes in dots.
struct AreaPlan {
    rows: Vec<(u32, f64)>,
    cols: Vec<(u32, f64)>,
}

/// Everything about one sheet the pages need.
struct SheetPlan {
    name: String,
    setup: Setup,
    /// Zoom percent of the cells, and of the headers/footers.
    zoom: f64,
    hf_zoom: f64,
    page_w: f64,
    page_h: f64,
    normal: RFont,
    areas: Vec<AreaPlan>,
    pages: Vec<PagePlan>,
    title_rows: Vec<(u32, f64)>,
    title_cols: Vec<(u32, f64)>,
    heading_w: f64,
    heading_h: f64,
    /// The page number of the first page.
    first_number: f64,
    geom: SheetGeom,
    facts: RowFacts,
    /// The theme's minor font (`&"-,…"` in a header): Aptos Narrow without a theme.
    minor_font: String,
    /// The sheet's index in the workbook.
    index: usize,
    /// The printed drawings and `&G` pictures.
    draws: draw::SheetDraws,
    /// The drawing orders that do not print (`fPrintsWithSheet="0"`).
    no_print: Vec<f64>,
    /// A right-to-left sheet (`sheetView rightToLeft`): Excel prints its columns mirrored, column A at the right, each cell's
    /// content as in a left-to-right sheet (measured, front D).
    rtl: bool,
}

/// What the accounting underlines, the single and the double one, take under the line of a row (px on the screen).
fn accounting_px(f: Option<&Font>, size: f64) -> f64 {
    let accounting = f.and_then(|f| f.underline_style).is_some_and(|s| s.ends_with("Accounting"));
    if accounting { 3.0 * math::max(1.0, math::round(f64::from(crate::grid::ppem_of(size)) / 16.0)) } else { 0.0 }
}

/// Family, size, bold, superscript or subscript, and whether the text stands at the bottom of its row.
type RunFont = (Option<String>, Option<f64>, bool, Option<&'static str>, bool);

/// The row facts of a sheet: `(row0 → meta)` and the fonts of each row's cells (for the auto height).
struct RowFacts {
    metas: Vec<(u32, uo_calc::store::RowMeta)>,
    /// Rows (1-based) whose cells use other fonts than the Normal one: the `fonts[]` ids.
    fonts: HashMap<u32, Vec<usize>>,
    /// The fonts of the cells at the bottom of a row, also of the empty ones: what the texts of the row stand on.
    stands: HashMap<u32, Vec<usize>>,
    /// The fonts of the runs of the rich texts of a row, and of the raised and lowered texts.
    runs: HashMap<u32, Vec<RunFont>>,
    /// Rows with a wrapped text (their auto height is the saved `ht`).
    wrapped: std::collections::HashSet<u32>,
    /// Rows with a turned text: the fit grows them past their fonts.
    turned: std::collections::HashSet<u32>,
    /// The automatic heights of the screen (px), which the print scales.
    fit: crate::grid::RowFit,
}

struct SheetGeom {
    /// The family of each `fonts[]` entry ([`font_families`]).
    families: Vec<Option<String>>,
    ws_default_custom: Option<f64>,
    zero_height: bool,
    normal_name: String,
    normal_size: f64,
    normal_bold: bool,
    mdw_s: f64,
    row_s: f64,
    col_px: Vec<f64>,
    hidden_cols: Vec<bool>,
    /// The default column width (px) past the table.
    def_px: f64,
}

impl SheetGeom {
    fn normal(&self, fonts: &Fonts, zoom: f64) -> RFont {
        resolve(fonts, &self.normal_name, self.normal_bold, false, self.normal_size, zoom)
    }

    fn col_dots(&self, c: u32, normal: &RFont) -> f64 {
        let i = c as usize - 1;
        if self.hidden_cols.get(i).copied().unwrap_or(false) {
            return 0.0;
        }
        let px = self.col_px.get(i).copied().unwrap_or(self.def_px);
        px * normal.p().mdw() / self.mdw_s
    }

    fn ht_dots(&self, ht: f64, normal: &RFont) -> f64 {
        math::floor(ht * 4.0 / 3.0 * normal.p().row() / self.row_s + 1e-9)
    }

    fn row_dots(&self, styles: &Styles, r: u32, facts: &RowFacts, normal: &RFont) -> f64 {
        let meta = facts.metas.binary_search_by_key(&(r - 1), |(k, _)| *k).ok().and_then(|i| facts.metas.get(i)).map(|(_, m)| *m);
        if meta.is_some_and(|m| m.flags & uo_calc::store::RowMeta::HIDDEN != 0) {
            return 0.0;
        }
        if let Some(m) = meta
            && (m.flags & uo_calc::store::RowMeta::CUSTOM_HEIGHT != 0 || facts.wrapped.contains(&r))
            && let Some(ht) = m.height.filter(|h| h.is_finite() && *h >= 0.0)
        {
            return self.ht_dots(ht, normal);
        }
        if self.zero_height {
            return 0.0;
        }
        if let Some(ht) = self.ws_default_custom
            && !facts.fonts.contains_key(&r)
            && !facts.turned.contains(&r)
        {
            return self.ht_dots(ht, normal);
        }
        let least = self.ws_default_custom.map_or(0.0, |ht| self.ht_dots(ht, normal));
        // an automatic row: Excel fits it on the SCREEN (the largest font's row in px, the grid table) and prints that
        // height scaled like a custom one (measured: a Calibri 20 cell in an Aptos Narrow 11 sheet prints 35 px ->
        // floor(35 * 127 / 20) = 222 dots)
        let mut px = facts.fit.heights.get(r).unwrap_or(self.row_s);
        // the families of a workbook without a theme are not those the fit read
        for &id in facts.fonts.get(&r).into_iter().flatten() {
            let f: Option<&Font> = styles.fonts.get(id);
            let fam = self.families.get(id).and_then(Option::as_deref);
            let size = f.and_then(|f| f.size).unwrap_or(self.normal_size);
            px = math::max(px, self.row_px(fam, size, f.is_some_and(|f| f.bold)));
        }
        if !facts.turned.contains(&r)
            && let Some(own) = self.scripts_px(styles, r, facts)
        {
            px = own;
        }
        if px == self.row_s {
            return math::max(least, normal.p().row());
        }
        math::max(least, math::floor(px * normal.p().row() / self.row_s + 1e-9))
    }

    /// The height of a row with an accounting underline or a raised or lowered text (px on the screen): what its fonts have
    /// over the line and what they have under it, each the largest. `None`: a row without them.
    fn scripts_px(&self, styles: &Styles, r: u32, facts: &RowFacts) -> Option<f64> {
        let ids = facts.fonts.get(&r).map_or(&[][..], Vec::as_slice);
        let runs = facts.runs.get(&r).map_or(&[][..], Vec::as_slice);
        let size = |s: Option<f64>| s.unwrap_or(self.normal_size);
        let lined = ids.iter().filter_map(|&id| styles.fonts.get(id)).any(|f| accounting_px(Some(f), size(f.size)) > 0.0);
        if !lined && runs.iter().all(|r| r.3.is_none()) {
            return None;
        }
        let over = |fam: Option<&str>, size: f64, bold: bool| self.row_px(fam, size, bold) - self.descent_px(fam, size, bold);
        let mut px = over(None, self.normal_size, self.normal_bold);
        for &id in ids {
            let f: Option<&Font> = styles.fonts.get(id);
            let fam = self.families.get(id).and_then(Option::as_deref);
            px = math::max(px, over(fam, size(f.and_then(|f| f.size)), f.is_some_and(|f| f.bold)));
        }
        for (fam, s, bold, va, _) in runs {
            let fam = fam.as_deref();
            px = math::max(px, over(fam, size(*s), *bold) + self.script_px(fam, size(*s), *va).0);
        }
        Some(px + self.descent_of(styles, ids, runs.iter()))
    }

    /// How much more a raised or lowered text has over and under the line than one of its size (px on the screen): its font
    /// is 2/3 as large, and goes up half a size or down a fifth of it. A lowered one takes the same over the line too.
    fn script_px(&self, family: Option<&str>, size: f64, va: Option<&str>) -> (f64, f64) {
        let name = lower(family.unwrap_or(&self.normal_name));
        let m = known(&name, false).or_else(|| known("arial", false));
        let (Some(m), Some(va)) = (m, va) else { return (0.0, 0.0) };
        let em = f64::from(crate::grid::ppem_of(size));
        let small = math::round(em * 2.0 / 3.0);
        let grows = |part: f64, shift: f64| math::round(part * small / m.upem) + shift - math::round(part * em / m.upem);
        if va == "superscript" {
            (math::max(0.0, grows(m.win_ascent, math::floor(em / 2.0))), 0.0)
        } else {
            let under = math::max(0.0, grows(m.win_descent, math::round(em * 0.2)));
            (under, under)
        }
    }

    /// The row of a font on the screen (px).
    fn row_px(&self, family: Option<&str>, size: f64, bold: bool) -> f64 {
        f64::from(crate::grid::excel_row_px(Some(family.unwrap_or(&self.normal_name)), size, bold))
    }

    /// What the texts of row `r` stand on ([`Self::under`]): the largest descent on the screen (px) of the row's fonts, those
    /// of the cells at its bottom.
    fn row_descent(&self, styles: &Styles, r: u32, facts: &RowFacts) -> f64 {
        let ids = facts.stands.get(&r).map_or(&[][..], Vec::as_slice);
        let px = self.descent_of(styles, ids, facts.runs.get(&r).into_iter().flatten().filter(|f| f.4));
        // the cells that are not there have the format of the row
        let meta = facts.metas.binary_search_by_key(&(r - 1), |(k, _)| *k).ok().and_then(|i| facts.metas.get(i));
        let xf = meta.and_then(|m| m.1.style).and_then(|s| at(&styles.cell_xfs, s));
        let own = xf.filter(|x| x.vertical.as_deref().is_none_or(|v| v == "bottom")).and_then(|x| {
            let id = uo_jsnum::conv::js_index(x.font_id, styles.fonts.len())?;
            Some(self.descent_of(styles, &[id], std::iter::empty()))
        });
        // a thick border under the row takes a pixel
        let thick = meta.is_some_and(|m| m.1.flags & uo_calc::store::RowMeta::THICK_BOT != 0);
        own.map_or(px, |own| math::max(px, own)) + f64::from(u8::from(thick))
    }

    /// The largest descent of fonts and of runs (px on the screen). The Normal font always counts.
    fn descent_of<'r>(&self, styles: &Styles, ids: &[usize], runs: impl Iterator<Item = &'r RunFont>) -> f64 {
        let mut px = self.descent_px(None, self.normal_size, self.normal_bold);
        for &id in ids {
            let f: Option<&Font> = styles.fonts.get(id);
            let fam = self.families.get(id).and_then(Option::as_deref);
            let size = f.and_then(|f| f.size).unwrap_or(self.normal_size);
            px = math::max(px, self.descent_px(fam, size, f.is_some_and(|f| f.bold)) + accounting_px(f, size));
        }
        for (fam, size, bold, va, _) in runs {
            let size = size.unwrap_or(self.normal_size);
            let more = self.script_px(fam.as_deref(), size, *va).1;
            px = math::max(px, self.descent_px(fam.as_deref(), size, *bold) + more);
        }
        px
    }

    /// The descent of a font on the screen (px).
    fn descent_px(&self, family: Option<&str>, size: f64, bold: bool) -> f64 {
        f64::from(crate::grid::row_descent_px(Some(family.unwrap_or(&self.normal_name)), size, bold).unwrap_or(0))
    }

    /// How far over the bottom of a row a text stands whose fonts go `px` pixels under their line on the screen (dots at
    /// 100 %): Excel scales the pixels by what the descent of the Normal font and the space under it are in both, 8 dots on the
    /// printer and a pixel on the screen.
    fn under(&self, px: f64, normal: &RFont) -> f64 {
        let q = (normal.at_full_size().under_row() + DEV) / (self.descent_px(None, self.normal_size, self.normal_bold) + 1.0);
        math::round(px * q)
    }
}

/// The family of each `<font>` as Excel prints it: a theme font (`<scheme>`) of a package WITHOUT a theme part is the
/// Office 2023 default theme's (measured: `minor` prints in Aptos Narrow), else the reader's name.
fn font_families(book: &Book) -> Vec<Option<String>> {
    let mut out: Vec<Option<String>> = book.styles.fonts.iter().map(|f| f.name.clone()).collect();
    if book.cx.theme.minor.is_some() || book.cx.theme.major.is_some() {
        return out;
    }
    let Ok(Some(doc)) = crate::read::workbook::doc(&book.pkg, "xl/styles.xml") else { return out };
    let Some(fonts) = doc.root().first_child("fonts") else { return out };
    for (slot, f) in out.iter_mut().zip(fonts.children_named("font")) {
        match f.first_child("scheme").and_then(|s| s.attr("val")) {
            Some("minor") => *slot = Some("Aptos Narrow".to_owned()),
            Some("major") => *slot = Some("Aptos Display".to_owned()),
            _ => {}
        }
    }
    out
}

/// Whether a page shows a cell with a value or a visible fill/border.
fn page_has_content(ctx: &mut Ctx<'_>, grid: &Grid, area: &AreaPlan, page: &PagePlan) -> bool {
    let styles = ctx.styles();
    let (c0, c1) = match (area.cols.get(page.cols.from), area.cols.get(page.cols.to.saturating_sub(1))) {
        (Some(a), Some(b)) => (a.0, b.0),
        _ => return false,
    };
    let mut row = GridRow::new();
    for &(r, _) in area.rows.get(page.rows.from..page.rows.to).unwrap_or(&[]) {
        row.load(ctx, grid, r);
        for (c, g) in &row.cells {
            if *c < c0 || *c > c1 {
                continue;
            }
            let xf = g.xf.and_then(|s| at(&styles.cell_xfs, s));
            let filled = fill_color(xf.and_then(|x| at(&styles.fills, x.fill_id))).is_some_and(|c| !c.is_empty());
            let border = xf
                .and_then(|x| at(&styles.borders, x.border_id))
                .is_some_and(|b| b.left.is_some() || b.right.is_some() || b.top.is_some() || b.bottom.is_some() || b.diagonal.is_some());
            if !g.text.is_empty() || filled || border {
                return true;
            }
        }
    }
    false
}

/// One pass over the cells: the printed range of a sheet without a print area (A1 to the last cell with a value or a
/// visible fill/border, the merged areas whole: Excel's used range) and the row facts (metas, the fonts of the cells).
fn scan(book: &Book, ctx: &mut Ctx<'_>, grid: &Grid, sheet: usize) -> (Option<Rect>, RowFacts) {
    let styles = ctx.styles();
    let metas = book.store.sheet(sheet_ix(sheet)).map(|s| s.rows.clone()).unwrap_or_default();
    let mut fonts: HashMap<u32, Vec<usize>> = HashMap::new();
    let mut stands: HashMap<u32, Vec<usize>> = HashMap::new();
    let mut runs: HashMap<u32, Vec<RunFont>> = HashMap::new();
    let mut wrapped = std::collections::HashSet::new();
    let mut turned = std::collections::HashSet::new();
    let mut max_r = 0;
    let mut max_c = 0;
    // the raw cells (no formatting): a value is content
    let mut cells: Vec<(u32, super::model::TsCell)> = Vec::new();
    // the run properties and the fonts of the row seen so far: a row has up to 16,384 cells of thousands of runs
    let mut seen_props = std::collections::HashSet::new();
    let mut seen_raised = std::collections::HashSet::new();
    for r in 1..=grid.row_count {
        grid.row(book, r, &mut cells);
        seen_props.clear();
        seen_raised.clear();
        for (c, cell) in &cells {
            let has_value = match cell {
                super::model::TsCell::File(f) => f.v.is_some() || f.is.is_some(),
                _ => true,
            };
            let xf = cell.style().and_then(|s| at(&styles.cell_xfs, s));
            let filled = fill_color(xf.and_then(|x| at(&styles.fills, x.fill_id))).is_some_and(|c| !c.is_empty());
            let border = xf
                .and_then(|x| at(&styles.borders, x.border_id))
                .is_some_and(|b| b.left.is_some() || b.right.is_some() || b.top.is_some() || b.bottom.is_some() || b.diagonal.is_some());
            if has_value || filled || border {
                max_r = max_r.max(r);
                max_c = max_c.max(*c);
            }
            let bottom = xf.is_none_or(|x| x.vertical.as_deref().is_none_or(|v| v == "bottom"));
            let flat = xf.is_none_or(|x| x.text_rotation.is_none_or(|t| t == 0.0));
            let fid = xf.and_then(|x| uo_jsnum::conv::js_index(x.font_id, styles.fonts.len())).unwrap_or(0);
            if bottom && flat && fid != 0 {
                let ids = stands.entry(r).or_default();
                if !ids.contains(&fid) {
                    ids.push(fid);
                }
            }
            if !has_value {
                continue;
            }
            for props in cell.run_props(book) {
                if !seen_props.insert((props, bottom)) {
                    continue;
                }
                let Some(p) = book.run_props.get(props) else { continue };
                let f = (p.font.clone(), p.size, p.bold.unwrap_or(false), p.vert_align, bottom);
                runs.entry(r).or_default().push(f);
            }
            let Some(xf) = xf else { continue };
            if print_text::wraps(xf) {
                wrapped.insert(r);
            }
            // a turned text adds neither the line nor the descent of its font to the row
            if !flat {
                turned.insert(r);
                continue;
            }
            if let Some(f) = styles.fonts.get(fid).filter(|f| f.vert_align.is_some() && seen_raised.insert((fid, bottom))) {
                runs.entry(r).or_default().push((f.name.clone(), f.size, f.bold, f.vert_align, bottom));
            }
            if fid != 0 {
                let ids = fonts.entry(r).or_default();
                if !ids.contains(&fid) {
                    ids.push(fid);
                }
            }
        }
    }
    for m in grid.merges.all() {
        if m.r1.is_finite() && m.c1.is_finite() && m.r1 >= 1.0 && m.c1 >= 1.0 && m.r1 <= 1_048_576.0 && m.c1 <= 16_384.0 {
            max_r = max_r.max(uo_jsnum::conv::to_uint32(m.r1));
            max_c = max_c.max(uo_jsnum::conv::to_uint32(m.c1));
        }
    }
    let range = (max_r > 0).then_some(Rect { r0: 1, c0: 1, r1: max_r, c1: max_c });
    (range, RowFacts { metas, fonts, stands, runs, wrapped, turned, fit: crate::grid::RowFit::default() })
}

/// Bands of sizes: a band ends before the size that would pass `avail` (with the device pad), at a manual break, and
/// holds at least one item. `extra(i)` = the space the titles take on a band starting at item `i`.
fn bands(items: &[(u32, f64)], avail: f64, breaks: &[u32], extra: &dyn Fn(usize) -> f64) -> Vec<Band> {
    let mut out = Vec::new();
    let mut from = 0usize;
    let mut used = extra(0);
    for (i, &(id, size)) in items.iter().enumerate() {
        if i > from && used + size + DEV > avail {
            out.push(Band { from, to: i });
            from = i;
            used = extra(i);
        }
        used += size;
        if breaks.binary_search(&id).is_ok() && i + 1 < items.len() {
            out.push(Band { from, to: i + 1 });
            from = i + 1;
            used = extra(from);
        }
    }
    if from < items.len() {
        out.push(Band { from, to: items.len() });
    }
    out
}

struct Options<'a> {
    /// The automatic heights of the sheet's rows on the screen.
    fit: crate::grid::RowFit,
    fonts: &'a Fonts,
    default_margins: [f64; 6],
    default_paper: u32,
}

/// The plan of one sheet at a zoom.
struct Planned {
    normal: RFont,
    areas: Vec<AreaPlan>,
    pages: Vec<PagePlan>,
    title_rows: Vec<(u32, f64)>,
    title_cols: Vec<(u32, f64)>,
    heading_w: f64,
    heading_h: f64,
    page_w: f64,
    page_h: f64,
}

/// Plans one sheet at a zoom (pages, sizes).
fn plan_at(styles: &Styles, geom: &SheetGeom, facts: &RowFacts, setup: &Setup, ranges: &[Rect], o: &Options<'_>, zoom: f64) -> Planned {
    let normal = geom.normal(o.fonts, zoom);
    // the grid is laid out at 100 % and scaled linearly (rows rounded to the dot); the fonts are created at the zoom
    let n100 = geom.normal(o.fonts, 100.0);
    let k = zoom / 100.0;
    let row_at = |r: u32| row_at(geom, styles, facts, &n100, k, r);
    let col_at = |c: u32| col_at(geom, c, &n100, k);
    let (pw, ph) = paper_dots(setup.paper).unwrap_or((4961.0, 7016.0));
    let (page_w, page_h) = if setup.landscape { (ph, pw) } else { (pw, ph) };
    let m = setup.margins.map(|x| math::round(x * DPI));
    let avail_w = page_w - m[0] - m[1];
    let avail_h = page_h - m[2] - m[3];
    let title_rows: Vec<(u32, f64)> =
        setup.title_rows.map(|(a, b)| (a..=b).map(|r| (r, row_at(r))).filter(|x| x.1 > 0.0).collect()).unwrap_or_default();
    let title_cols: Vec<(u32, f64)> =
        setup.title_cols.map(|(a, b)| (a..=b).map(|c| (c, col_at(c))).filter(|x| x.1 > 0.0).collect()).unwrap_or_default();
    let (heading_w, heading_h) = if setup.headings {
        let (w, h) = headings_size(&n100, ranges);
        (math::round(w * k), math::round(h * k))
    } else {
        (0.0, 0.0)
    };
    let mut areas = Vec::new();
    let mut pages = Vec::new();
    for (k, rect) in ranges.iter().enumerate() {
        let rows: Vec<(u32, f64)> = (rect.r0..=rect.r1).map(|r| (r, row_at(r))).filter(|x| x.1 > 0.0).collect();
        let cols: Vec<(u32, f64)> = (rect.c0..=rect.c1).map(|c| (c, col_at(c))).filter(|x| x.1 > 0.0).collect();
        let tr_end = setup.title_rows.map_or(0, |t| t.1);
        let tc_end = setup.title_cols.map_or(0, |t| t.1);
        let th: f64 = title_rows.iter().map(|x| x.1).sum();
        let tw: f64 = title_cols.iter().map(|x| x.1).sum();
        let rb = bands(&rows, avail_h - heading_h, &setup.row_breaks, &|i| {
            if rows.get(i).is_some_and(|x| x.0 > tr_end) && !title_rows.is_empty() { th } else { 0.0 }
        });
        let cb = bands(&cols, avail_w - heading_w, &setup.col_breaks, &|i| {
            if cols.get(i).is_some_and(|x| x.0 > tc_end) && !title_cols.is_empty() { tw } else { 0.0 }
        });
        if setup.over_then_down {
            for r in &rb {
                for c in &cb {
                    pages.push(PagePlan { area: k, rows: *r, cols: *c });
                }
            }
        } else {
            for c in &cb {
                for r in &rb {
                    pages.push(PagePlan { area: k, rows: *r, cols: *c });
                }
            }
        }
        areas.push(AreaPlan { rows, cols });
    }
    Planned { normal, areas, pages, title_rows, title_cols, heading_w, heading_h, page_w, page_h }
}

/// The printed height (dots) of 1-based row `r` at zoom `k` (1 = 100 %): laid out at 100 % and scaled, rounded to the dot.
fn row_at(geom: &SheetGeom, styles: &Styles, facts: &RowFacts, n100: &RFont, k: f64, r: u32) -> f64 {
    math::round(geom.row_dots(styles, r, facts, n100) * k)
}

/// The printed width (dots) of 1-based column `c` at zoom `k`: a zoomed column is a whole number of dots, rounded up
/// (measured at 10-150 %; 400 % is one dot wider); at 100 % the width keeps its fraction.
fn col_at(geom: &SheetGeom, c: u32, n100: &RFont, k: f64) -> f64 {
    if k == 1.0 { geom.col_dots(c, n100) } else { math::ceil(geom.col_dots(c, n100) * k - 1e-9) }
}

/// The row-number column width and the column-letter row height (dots at 100 %): at least three digits of the
/// Normal font plus four device units (measured: 173 dots for Calibri 11 with 70 or 130 rows), and a default row.
fn headings_size(normal: &RFont, ranges: &[Rect]) -> (f64, f64) {
    let max_row = ranges.iter().map(|r| r.r1).max().unwrap_or(1);
    let digits = max_row.to_string().len().max(3) as f64;
    (digits * normal.p().mdw() + 4.0 * DEV, normal.p().row())
}

fn plan_sheet(
    book: &Book,
    ctx: &mut Ctx<'_>,
    grid: &Grid,
    o: &Options<'_>,
    limits: &super::ExportLimits,
) -> Result<Option<SheetPlan>, ExportError> {
    let index = grid.index;
    let setup = read_setup(book, index, o.default_margins, o.default_paper);
    let (used, mut facts) = scan(book, ctx, grid, index);
    let ws = worksheet(book, index);
    let chartsheet = ws.chartsheet.is_some();
    let no_print = draw::no_print_orders(book, index);
    let printing = if setup.draft { Vec::new() } else { draw::printing(ws, &no_print) };
    if used.is_none() && setup.areas.is_empty() && printing.is_empty() && !chartsheet {
        return Ok(None);
    }
    let styles = &book.styles;
    let f0 = styles.fonts.first();
    let families = font_families(book);
    let normal_name = families.first().cloned().flatten().unwrap_or_else(|| "Calibri".to_owned());
    let normal_size = f0.and_then(|f| f.size).unwrap_or(11.0);
    let normal_bold = f0.is_some_and(|f| f.bold);
    let mdw_i = crate::grid::excel_mdw(Some(&normal_name), normal_size).unwrap_or(7);
    let mdw_s = f64::from(mdw_i);
    let row_s = f64::from(crate::grid::excel_row_px(Some(&normal_name), normal_size, normal_bold).max(1));
    // the column table reaches the printed range, the titles and every column an anchor names
    let anchor_cols = printing
        .iter()
        .flat_map(|(_, a, _)| [a.from.col, a.to.col])
        .filter(|c| c.is_finite() && *c >= 0.0)
        .map(|c| uo_jsnum::conv::to_uint32(math::min(c, 16_383.0)) + 1)
        .max()
        .unwrap_or(1);
    let max_c = used
        .iter()
        .chain(setup.areas.iter())
        .map(|r| r.c1)
        .chain(setup.title_cols.map(|t| t.1))
        .chain(std::iter::once(anchor_cols))
        .max()
        .unwrap_or(1)
        .min(16_384);
    let sfp = ws.sheet_format_pr.as_ref();
    let def_px = crate::grid::default_col_px(mdw_i, sfp.and_then(|s| s.default_col_width), sfp.and_then(|s| s.base_col_width));
    let mut col_px = vec![def_px; max_c as usize];
    let mut hidden_cols = vec![false; max_c as usize];
    for cd in &ws.cols {
        if !(cd.min.is_finite() && cd.max.is_finite()) || cd.min < 1.0 {
            continue;
        }
        let lo = uo_jsnum::conv::to_uint32(cd.min);
        let hi = uo_jsnum::conv::to_uint32(math::min(cd.max, f64::from(max_c)));
        for c in lo..=hi {
            let i = c as usize - 1;
            if let Some(w) = cd.width
                && let Some(slot) = col_px.get_mut(i)
            {
                *slot = crate::grid::col_width_to_px(w, mdw_i);
            }
            if cd.hidden
                && let Some(slot) = hidden_cols.get_mut(i)
            {
                *slot = true;
            }
        }
    }
    let geom = SheetGeom {
        families,
        ws_default_custom: sfp.filter(|s| s.custom_height).and_then(|s| s.default_row_height),
        zero_height: sfp.is_some_and(|s| s.zero_height),
        normal_name,
        normal_size,
        normal_bold,
        mdw_s,
        row_s,
        col_px,
        hidden_cols,
        def_px,
    };
    facts.fit = o.fit.clone();
    // without a print area the columns a text goes over are printed too
    let used = if setup.areas.is_empty() && !chartsheet {
        let n100 = geom.normal(o.fonts, 100.0);
        let mut row = Vec::new();
        used.map(|u| {
            let mut c1 = u.c1;
            for r in u.r0..=u.r1 {
                grid.row(book, r, &mut row);
                c1 = print_text::reach(ctx, o.fonts, &geom, &row, c1, &|c| geom.col_dots(c, &n100));
            }
            Rect { c1, ..u }
        })
    } else {
        used
    };
    // without a print area the printed range reaches the bottom-right cell of every printed object (measured: a picture or
    // a chart beyond the data, a sheet with only a shape)
    let used = if setup.areas.is_empty() && !chartsheet && !printing.is_empty() {
        let n100 = geom.normal(o.fonts, 100.0);
        let (brs, _) = draw::bottom_right_cells(ws, &no_print, &geom, styles, &facts, &n100);
        brs.into_iter().fold(used, |acc, (c, r)| match acc {
            Some(u) => Some(Rect { r0: u.r0, c0: u.c0, r1: u.r1.max(r), c1: u.c1.max(c) }),
            None => Some(Rect { r0: 1, c0: 1, r1: r, c1: c }),
        })
    } else {
        used
    };
    let ranges: Vec<Rect> = if chartsheet {
        Vec::new()
    } else if setup.areas.is_empty() {
        used.into_iter().collect()
    } else {
        setup.areas.clone()
    };
    if ranges.is_empty() && !chartsheet {
        return Ok(None);
    }
    for r in &ranges {
        check_cells(f64::from(r.r1 - r.r0 + 1), f64::from(r.c1 - r.c0 + 1), limits)?;
    }
    if chartsheet {
        // a chart sheet: one page, its chart from the margins (no cells, no zoom)
        let Planned { normal, page_w, page_h, .. } = plan_at(styles, &geom, &facts, &setup, &[], o, 100.0);
        let mut plan = SheetPlan {
            name: grid.name.clone(),
            first_number: setup.first_page.unwrap_or(f64::NAN),
            hf_zoom: 100.0,
            setup,
            zoom: 100.0,
            page_w,
            page_h,
            areas: vec![AreaPlan { rows: Vec::new(), cols: Vec::new() }],
            pages: vec![PagePlan { area: 0, rows: Band { from: 0, to: 0 }, cols: Band { from: 0, to: 0 } }],
            title_rows: Vec::new(),
            title_cols: Vec::new(),
            heading_w: 0.0,
            heading_h: 0.0,
            minor_font: book.cx.theme.minor.clone().unwrap_or_else(|| "Aptos Narrow".to_owned()),
            index,
            draws: draw::SheetDraws::default(),
            no_print,
            rtl: false,
            normal: normal.clone(),
            geom,
            facts,
        };
        plan.draws = draw::plan_draws(book, index, &plan, styles, &normal);
        return Ok(Some(plan));
    }
    // the zoom: the scale, or the largest whole percent that fits the pages asked (Excel's estimate, then checked)
    let mut zoom = setup.scale;
    if let Some((fw, fh)) = setup.fit {
        let Planned { areas, heading_w: hw, heading_h: hh, page_w: pw, page_h: ph, .. } =
            plan_at(styles, &geom, &facts, &setup, &ranges, o, 100.0);
        let m = setup.margins.map(|x| math::round(x * DPI));
        let (aw, ah) = (pw - m[0] - m[1] - hw, ph - m[2] - m[3] - hh);
        let tot_w = areas.iter().map(|a| a.cols.iter().map(|x| x.1).sum::<f64>()).fold(0.0, math::max);
        let tot_h = areas.iter().map(|a| a.rows.iter().map(|x| x.1).sum::<f64>()).fold(0.0, math::max);
        let mut z: f64 = 100.0;
        if fw > 0 && tot_w > 0.0 {
            z = math::min(z, math::floor(100.0 * aw * f64::from(fw) / tot_w));
        }
        if fh > 0 && tot_h > 0.0 {
            z = math::min(z, math::floor(100.0 * ah * f64::from(fh) / tot_h));
        }
        zoom = math::max(10.0, z);
        // shrink until the bands fit the pages asked
        while zoom > 10.0 {
            let Planned { pages, .. } = plan_at(styles, &geom, &facts, &setup, &ranges, o, zoom);
            let wide = pages.iter().map(|p| p.cols.from).collect::<std::collections::BTreeSet<_>>().len();
            let tall = pages.iter().map(|p| p.rows.from).collect::<std::collections::BTreeSet<_>>().len();
            if (fw == 0 || wide <= fw as usize) && (fh == 0 || tall <= fh as usize) {
                break;
            }
            zoom -= 1.0;
        }
    }
    let Planned { normal, areas, pages, title_rows, title_cols, heading_w, heading_h, page_w, page_h } =
        plan_at(styles, &geom, &facts, &setup, &ranges, o, zoom);
    let hf_zoom = if setup.hf.scale_with_doc { zoom } else { 100.0 };
    let n100 = geom.normal(o.fonts, 100.0);
    let mut plan = SheetPlan {
        name: grid.name.clone(),
        first_number: setup.first_page.unwrap_or(f64::NAN),
        setup,
        zoom,
        hf_zoom,
        page_w,
        page_h,
        normal,
        areas,
        pages,
        title_rows,
        title_cols,
        heading_w,
        heading_h,
        geom,
        facts,
        minor_font: book.cx.theme.minor.clone().unwrap_or_else(|| "Aptos Narrow".to_owned()),
        index,
        draws: draw::SheetDraws::default(),
        no_print,
        rtl: worksheet(book, index).right_to_left,
    };
    plan.draws = draw::plan_draws(book, index, &plan, styles, &n100);
    // without a print area Excel leaves out the empty pages at the end (measured: cal-*; an empty page between two
    // printed ones stays; a page with only a drawing prints)
    if plan.setup.areas.is_empty() {
        while plan.pages.len() > 1 {
            let Some(last) = plan.pages.last() else { break };
            let Some(area) = plan.areas.get(last.area) else { break };
            if page_has_content(ctx, grid, area, last) || plan.covers_drawing(last) {
                break;
            }
            plan.pages.pop();
        }
    }
    Ok(Some(plan))
}

impl SheetPlan {
    /// Whether a printed object covers part of a page's band.
    fn covers_drawing(&self, page: &PagePlan) -> bool {
        let (Some(area), Some(e)) = (self.areas.get(page.area), self.draws.edges.as_ref()) else { return false };
        let (Some(c0), Some(c1)) = (area.cols.get(page.cols.from), area.cols.get(page.cols.to.saturating_sub(1))) else { return false };
        let (Some(r0), Some(r1)) = (area.rows.get(page.rows.from), area.rows.get(page.rows.to.saturating_sub(1))) else { return false };
        self.draws.covers([e.col_edge(c0.0 - 1), e.col_edge(c1.0)], [e.row_edge(r0.0 - 1), e.row_edge(r1.0)])
    }
}

// ───────────────────────────── page items ─────────────────────────────

/// One text run on a page (dots from the page's top-left; `clip` = the visible box).
#[derive(Clone, Debug)]
pub(crate) struct TextItem {
    pub var: usize,
    /// The family asked for (lower case), whose lines the underline follows.
    pub family: Arc<str>,
    pub size_pt: f64,
    pub x: f64,
    pub base: f64,
    pub text: Vec<u16>,
    pub color: Css,
    pub clip: Option<[f64; 4]>,
    pub underline: u8,
    pub strike: bool,
    /// the line's base direction is right to left (front D: the cell's reading order; read by the shaping path)
    #[cfg_attr(not(feature = "shape"), allow(dead_code))]
    pub rtl: bool,
    /// The box (dots, `x0, x1`) the text belongs to — its cell, or its heading — which a right-to-left sheet mirrors; `None`
    /// for the header and footer (front D)
    pub cell: Option<[f64; 2]>,
    /// centred in its box: a right-to-left sheet mirrors it whole (Excel's +DEV centring offset turns with it; measured)
    pub centered: bool,
    /// Turned about its start, clockwise (radians)
    pub turn: f64,
}

/// What a page paints, in dots (the drawings in points: they are emitted as a Slides list of the page).
#[derive(Default)]
pub(crate) struct PageItems {
    pub w: f64,
    pub h: f64,
    pub fills: Vec<([f64; 4], Paint)>,
    /// The gridlines, 1 dot wide.
    pub grid: Vec<[f64; 4]>,
    /// The icons of the conditional formats: their place, the dots of a pixel, what to draw.
    pub icons: Vec<(f64, f64, f64, Vec<crate::grid::cf::CanvasOp>)>,
    pub lines: Vec<([f64; 4], f64, String, &'static [f64])>,
    pub texts: Vec<TextItem>,
    /// The sheet (workbook index) and the zoom (1 = 100 %) of the drawings.
    pub sheet: usize,
    pub zf: f64,
    /// The objects of the page in their panes, then the `&G` pictures (box, image part).
    pub draws: Vec<PrintPlaced>,
    pub pictures: Vec<(crate::view::drawing::Rect, String)>,
}

/// A run as the oracle compares it (points, from the top).
#[derive(Clone, Debug, PartialEq)]
pub struct PrintedRun {
    pub text: String,
    pub x: f64,
    pub base: f64,
    pub size: f64,
}

/// A picture as the oracle compares it: its box on the page (points from the top: `x0, y0, x1, y1`, the transform of the
/// list applied) and its pixel size (0 for a vector picture).
#[derive(Clone, Debug, PartialEq)]
pub struct PrintedImage {
    pub rect: [f64; 4],
    pub px: (u32, u32),
}

/// A page as the oracle compares it.
#[derive(Clone, Debug, PartialEq)]
pub struct PrintedPage {
    pub width: f64,
    pub height: f64,
    pub runs: Vec<PrintedRun>,
    /// The visible part of every printed object (points from the top: `x0, y0, x1, y1`), in paint order.
    pub drawings: Vec<[f64; 4]>,
    /// The whole box of every object drawn on the page (a chart's labels past the pane are written, clipped).
    pub objects: Vec<[f64; 4]>,
    pub images: Vec<PrintedImage>,
    /// The boxes of the icons of the conditional formats.
    pub icons: Vec<[f64; 4]>,
}

/// A placed column or row of a page: id, start (dots), size.
type Placed = Vec<(u32, f64, f64)>;

struct PageCtx<'p> {
    plan: &'p SheetPlan,
    page: &'p PagePlan,
    /// Page numbers.
    number: f64,
    total: f64,
    first_of_sheet: bool,
}

/// Places the page's columns (titles first) from `x0`.
fn place(titles: &[(u32, f64)], body: &[(u32, f64)], with_titles: bool, x0: f64) -> Placed {
    let mut out = Vec::with_capacity(titles.len() + body.len());
    let mut x = x0;
    if with_titles {
        for &(id, s) in titles {
            out.push((id, x, s));
            x += s;
        }
    }
    for &(id, s) in body {
        out.push((id, x, s));
        x += s;
    }
    out
}

/// What the pages of a sheet share.
struct SheetState<'a> {
    styles: &'a print_cells::Styles,
    layers: Layers,
    merges: crate::grid::MergeIndex,
    fonts: FontCache,
    /// `SheetGeom::row_descent` of the rows drawn: a row is on as many pages as the sheet is wide.
    row_texts: HashMap<u32, f64>,
}

#[allow(clippy::too_many_lines)]
fn layout_page(
    pc: &PageCtx<'_>,
    ctx: &mut Ctx<'_>,
    grid: &mut Grid,
    fonts: &Fonts,
    o: &super::print::Fields<'_>,
    st: &mut SheetState<'_>,
) -> PageItems {
    let plan = pc.plan;
    let setup = &plan.setup;
    let area = &plan.areas[pc.page.area];
    let rows = &area.rows[pc.page.rows.from..pc.page.rows.to];
    let cols = &area.cols[pc.page.cols.from..pc.page.cols.to];
    let tr_end = setup.title_rows.map_or(0, |t| t.1);
    let tc_end = setup.title_cols.map_or(0, |t| t.1);
    let with_tr = !plan.title_rows.is_empty() && rows.first().is_some_and(|x| x.0 > tr_end);
    let with_tc = !plan.title_cols.is_empty() && cols.first().is_some_and(|x| x.0 > tc_end);
    let m = setup.margins.map(|x| math::round(x * DPI));
    let content_w: f64 = plan.heading_w
        + if with_tc { plan.title_cols.iter().map(|x| x.1).sum::<f64>() } else { 0.0 }
        + cols.iter().map(|x| x.1).sum::<f64>();
    let content_h: f64 = plan.heading_h
        + if with_tr { plan.title_rows.iter().map(|x| x.1).sum::<f64>() } else { 0.0 }
        + rows.iter().map(|x| x.1).sum::<f64>();
    let avail_w = plan.page_w - m[0] - m[1];
    let avail_h = plan.page_h - m[2] - m[3];
    let x0 = m[0] + if setup.center_h { math::max(0.0, (avail_w - (content_w + 2.0 * DEV)) / 2.0) } else { 0.0 };
    let y0 = m[2] + if setup.center_v { math::max(0.0, (avail_h - (content_h + 2.0 * DEV)) / 2.0) } else { 0.0 };
    let mut pcols = place(&plan.title_cols, cols, with_tc, x0 + plan.heading_w);
    let prows = place(&plan.title_rows, rows, with_tr, y0 + plan.heading_h);
    // a column wider than the page is cut at the margin
    let limit = plan.page_w - m[1];
    if let Some(c) = pcols.last_mut().filter(|c| c.1 + c.2 > limit && limit > c.1) {
        c.2 = limit - c.1;
    }
    let mut items = PageItems { w: plan.page_w, h: plan.page_h, sheet: plan.index, zf: plan.zoom / 100.0, ..PageItems::default() };

    // headings
    if setup.headings {
        let nf = &plan.normal;
        let p = nf.p();
        for &(c, x, w) in &pcols {
            let label: Vec<u16> = col_letters(c).encode_utf16().collect();
            let tw = fonts.width(nf.var, &label, nf.emp);
            items.texts.push(TextItem {
                var: nf.var,
                family: nf.family.clone(),
                size_pt: nf.size_pt,
                x: x + (w - tw) / 2.0 + DEV,
                base: y0 + plan.heading_h - p.descent(),
                text: label,
                color: BLACK,
                clip: Some([x, y0, x + w, y0 + plan.heading_h]),
                underline: 0,
                strike: false,
                rtl: false,
                cell: Some([x, x + w]),
                centered: true,
                turn: 0.0,
            });
        }
        for &(r, y, h) in &prows {
            let label: Vec<u16> = r.to_string().encode_utf16().collect();
            let tw = fonts.width(nf.var, &label, nf.emp);
            items.texts.push(TextItem {
                var: nf.var,
                family: nf.family.clone(),
                size_pt: nf.size_pt,
                x: x0 + (plan.heading_w - tw) / 2.0 + DEV,
                base: y + h - p.descent() - 1.0,
                text: label,
                color: BLACK,
                clip: Some([x0, y, x0 + plan.heading_w, y + h]),
                underline: 0,
                strike: false,
                rtl: false,
                cell: Some([x0, x0 + plan.heading_w]),
                centered: true,
                turn: 0.0,
            });
        }
    }

    let cells = PageCells::new(ctx.book, st.styles, &mut st.layers, plan, &prows, &pcols);
    let mut crossed: Vec<Crossed> = Vec::new();

    // cells
    let styles = ctx.styles();
    let first_x = pcols.iter().find(|c| !with_tc || c.0 > tc_end).map_or(x0, |c| c.1);
    // absolute x of every area column (for the overflow across the page edge)
    let area_x: Vec<f64> = {
        let mut v = Vec::with_capacity(area.cols.len() + 1);
        let mut x = 0.0;
        for &(_, w) in &area.cols {
            v.push(x);
            x += w;
        }
        v.push(x);
        v
    };
    let band_x0 = area_x.get(pc.page.cols.from).copied().unwrap_or(0.0);
    let band_x1 = area_x.get(pc.page.cols.to).copied().unwrap_or(0.0);
    let page_of = |ax: f64| first_x + ax - band_x0;
    let mut row = GridRow::new();
    let mut buf = uo_numfmt::FormatBuf::new();
    // the screen pixel of a column in dots, for the General numbers
    let mdw = plan.geom.normal(fonts, 100.0).p().mdw();
    let is_title = |c: u32| plan.title_cols.binary_search_by_key(&c, |t| t.0).is_ok();
    let turned = |s: Option<f64>| s.and_then(|s| at(&styles.cell_xfs, s)).and_then(|x| x.text_rotation).is_some_and(|t| t != 0.0);
    let band = (cols.first().map_or(1, |c| c.0), cols.last().map_or(0, |c| c.0));
    for &(r, y, h) in &prows {
        row.load_print(ctx, grid, r, band, &|c, s| {
            let title = with_tc && is_title(c);
            (title || area.cols.binary_search_by_key(&c, |x| x.0).is_ok()).then(|| title || turned(s))
        });
        st.layers.apply(ctx, &cells, &mut row, r);
        let row_desc = *st.row_texts.entry(r).or_insert_with(|| plan.geom.row_descent(styles, r, &plan.facts));
        // titles columns: no overflow, clipped to the cell
        let mut texts: Vec<(u32, f64, f64, &super::model::GridCell, bool)> = Vec::new();
        for &(c, x, w) in &pcols {
            if with_tc
                && is_title(c)
                && let Some(g) = row.get(c)
            {
                texts.push((c, x, w, g, false));
            }
        }
        // body texts: every cell of the area row whose text reaches the band. Of those outside it only the turned ones and the
        // nearest on each side can: a text goes on over empty cells alone
        let titles = texts.len();
        let mut before = None;
        let mut past = false;
        for (c, g) in &row.cells {
            if g.text.is_empty() {
                continue;
            }
            let Ok(ci) = area.cols.binary_search_by_key(c, |x| x.0) else { continue };
            if with_tc && *c <= tc_end && is_title(*c) {
                continue;
            }
            if ci < pc.page.cols.from && !turned(g.xf) {
                before = Some((*c, g, ci));
                continue;
            }
            if ci >= pc.page.cols.to && !turned(g.xf) && std::mem::replace(&mut past, true) {
                continue;
            }
            let ax = area_x.get(ci).copied().unwrap_or(0.0);
            let aw = area.cols.get(ci).map_or(0.0, |x| x.1);
            let inside = ci >= pc.page.cols.from && ci < pc.page.cols.to;
            texts.push((*c, page_of(ax), aw, g, !inside));
        }
        if let Some((c, g, ci)) = before {
            let ax = area_x.get(ci).copied().unwrap_or(0.0);
            texts.insert(titles, (c, page_of(ax), area.cols.get(ci).map_or(0.0, |x| x.1), g, true));
        }
        for (c, x, w, g, outside) in texts {
            let args = print_text::Args {
                book: ctx.book,
                fonts,
                cache: &mut st.fonts,
                row_desc,
                px: mdw / plan.geom.mdw_s * (plan.zoom / 100.0),
                buf: &mut buf,
                plan,
                grid,
                row: &row,
                paint: *cells.get(c, r),
                pal: st.styles.book.palette(),
                r,
                c,
                x,
                y,
                w,
                h,
                g,
                outside,
                prows: &prows,
                pcols: &pcols,
                cols: &area.cols,
                area_x: &area_x,
                page_of: &page_of,
                clip_x: [page_of(band_x0), page_of(band_x1)],
            };
            print_text::cell_text(&mut items, &mut crossed, args, ctx.loc);
        }
    }
    let page = print_cells::Page {
        plan,
        styles: st.styles,
        cells: &cells,
        merges: &st.merges,
        rows: &prows,
        cols: &pcols,
        origin: (x0, y0),
        crossed: print_cells::Crossings::new(&crossed),
    };
    print_cells::paint(&page, ctx.book, &mut st.layers, &mut items);
    // the drawings: every pane (title rows/columns, the body) draws the objects that reach it, clipped to it
    if plan.draws.chartsheet {
        items.draws = plan.draws.place_chartsheet(m, plan.page_w, plan.page_h);
    } else if let Some(e) = plan.draws.edges.as_ref()
        && !plan.draws.objs.is_empty()
    {
        let rs = draw::segs(&prows, &plan.title_rows, with_tr, &|r| e.row_edge(r));
        let cs = draw::segs(&pcols, &plan.title_cols, with_tc, &|c| e.col_edge(c));
        // the frame of the gridlines is where they end
        items.draws = plan.draws.place(&rs, &cs, if plan.setup.gridlines { 0.0 } else { DEV });
    }
    if plan.rtl {
        mirror_cells(&mut items, fonts, m[0], plan.page_w - m[1]);
    }
    header_footer(&mut items, pc, fonts, o);
    items
}

/// A right-to-left sheet's page (front D, measured: Excel prints column A at the right; a cell's text keeps its place inside
/// the cell, a left-aligned text at the cell's left): the fills, gridlines and borders mirrored about the print area
/// (`left`..`right`, dots; Excel's +4/+4.5-dot stroke offsets kept to the right), each cell text and heading moved with its
/// box (a centred one mirrored whole). The drawings are not mirrored (follow-up). Overflowing text keeps the extent of its left-to-right sheet.
fn mirror_cells(items: &mut PageItems, fonts: &Fonts, left: f64, right: f64) {
    let axis = left + right;
    for (r, _) in &mut items.fills {
        r[0] = axis - r[0] - r[2] + 8.0;
    }
    for (l, ..) in &mut items.lines {
        l[0] = axis - l[0] + 8.0;
        l[2] = axis - l[2] + 8.0;
    }
    for l in &mut items.grid {
        l[0] = axis - l[0] + 9.0;
        l[2] = axis - l[2] + 9.0;
    }
    for i in &mut items.icons {
        i.0 = axis - i.0 - 16.0 * i.2;
    }
    for t in &mut items.texts {
        let Some([c0, c1]) = t.cell else { continue };
        let shift = (axis - c1) - c0;
        if t.centered {
            let tw = fonts.line_width(t.var, &t.text, t.size_pt / PT, t.rtl);
            t.x = axis - t.x - tw;
        } else {
            t.x += shift;
        }
        t.cell = Some([c0 + shift, c1 + shift]);
        if let Some(c) = t.clip.as_mut() {
            c[0] += shift;
            c[2] += shift;
        }
    }
}

fn col_letters(mut c: u32) -> String {
    let mut s = Vec::new();
    while c > 0 {
        let d = (c - 1) % 26;
        s.push(b'A' + u8::try_from(d).unwrap_or(0));
        c = (c - 1) / 26;
    }
    s.reverse();
    String::from_utf8(s).unwrap_or_default()
}

// ───────────────────────────── headers and footers ─────────────────────────────

/// The values of the header/footer fields.
pub(crate) struct Fields<'a> {
    pub date: String,
    pub time: String,
    pub file_name: &'a str,
    pub file_path: &'a str,
}

#[derive(Clone, Debug, Default)]
struct HfRun {
    text: Vec<u16>,
    font: Option<String>,
    bold: bool,
    italic: bool,
    underline: u8,
    strike: bool,
    size: Option<f64>,
    color: Option<String>,
    vert: i8,
    /// `&G`: the picture of the section, in the line with its text.
    image: bool,
}

#[derive(Default)]
struct HfSection {
    lines: Vec<Vec<HfRun>>,
    /// No formatting code and one line: Excel draws it 8 dots inside.
    plain: bool,
    /// `&G`: the section's picture.
    image: bool,
}

fn parse_hf(s: &str, page: f64, total: f64, sheet: &str, f: &Fields<'_>, minor: &str) -> [HfSection; 3] {
    let mut secs: [HfSection; 3] = Default::default();
    for sec in &mut secs {
        sec.plain = true;
        sec.lines.push(Vec::new());
    }
    let mut cur = 1usize; // a text before any section code is centred
    let mut st = HfRun::default();
    let mut chars: Vec<char> = s.chars().collect();
    // Excel reads the letter of a code as a capital, also after the second `&` of `&&`, which is none: `a&&b` prints `a&B`
    for k in 1..chars.len() {
        if chars.get(k - 1) == Some(&'&')
            && let Some(c) = chars.get_mut(k).filter(|c| "abcdefghiklnoprstuxyz".contains(**c))
        {
            c.make_ascii_uppercase();
        }
    }
    let mut i = 0;
    let push = |secs: &mut [HfSection; 3], cur: usize, st: &HfRun, text: &str| {
        if text.is_empty() {
            return;
        }
        let Some(sec) = secs.get_mut(cur) else { return };
        let Some(line) = sec.lines.last_mut() else { return };
        match line.last_mut() {
            Some(last)
                if !last.image
                    && last.font == st.font
                    && last.bold == st.bold
                    && last.italic == st.italic
                    && last.underline == st.underline
                    && last.strike == st.strike
                    && last.size == st.size
                    && last.color == st.color
                    && last.vert == st.vert =>
            {
                last.text.extend(text.encode_utf16());
            }
            _ => {
                let mut r = st.clone();
                r.text = text.encode_utf16().collect();
                line.push(r);
            }
        }
    };
    let styled = |secs: &mut [HfSection; 3], cur: usize| {
        if let Some(sec) = secs.get_mut(cur) {
            sec.plain = false;
        }
    };
    while let Some(&ch) = chars.get(i) {
        if ch == '\n' {
            if let Some(sec) = secs.get_mut(cur) {
                sec.lines.push(Vec::new());
                sec.plain = false;
            }
            i += 1;
            continue;
        }
        if ch == '\r' {
            i += 1;
            continue;
        }
        if ch != '&' {
            push(&mut secs, cur, &st, &ch.to_string());
            i += 1;
            continue;
        }
        let Some(&code) = chars.get(i + 1) else { break };
        i += 2;
        match code {
            '&' => push(&mut secs, cur, &st, "&"),
            'L' | 'l' => {
                cur = 0;
                st = HfRun::default();
            }
            'C' | 'c' => {
                cur = 1;
                st = HfRun::default();
            }
            'R' | 'r' => {
                cur = 2;
                st = HfRun::default();
            }
            'P' | 'p' => {
                // &P, &P+n, &P-n
                let mut v = page;
                if let Some(&sign) = chars.get(i)
                    && (sign == '+' || sign == '-')
                {
                    let mut j = i + 1;
                    let mut n = 0.0;
                    while let Some(d) = chars.get(j).and_then(|c| c.to_digit(10)) {
                        n = n * 10.0 + f64::from(d);
                        j += 1;
                    }
                    if j > i + 1 {
                        v = if sign == '+' { v + n } else { v - n };
                        i = j;
                    }
                }
                push(&mut secs, cur, &st, &uo_jsnum::format::to_js_string(v));
            }
            'N' | 'n' => push(&mut secs, cur, &st, &uo_jsnum::format::to_js_string(total)),
            'D' | 'd' => push(&mut secs, cur, &st, &f.date),
            'T' | 't' => push(&mut secs, cur, &st, &f.time),
            'A' | 'a' => push(&mut secs, cur, &st, sheet),
            'F' | 'f' => push(&mut secs, cur, &st, f.file_name),
            'Z' | 'z' => push(&mut secs, cur, &st, f.file_path),
            'G' | 'g' => {
                if let Some(sec) = secs.get_mut(cur) {
                    sec.image = true;
                    if let Some(line) = sec.lines.last_mut() {
                        line.push(HfRun { image: true, ..HfRun::default() });
                    }
                }
            }
            'B' | 'b' => {
                st.bold = !st.bold;
                styled(&mut secs, cur);
            }
            'I' | 'i' => {
                st.italic = !st.italic;
                styled(&mut secs, cur);
            }
            'U' | 'u' => {
                st.underline = if st.underline == 1 { 0 } else { 1 };
                styled(&mut secs, cur);
            }
            'E' | 'e' => {
                st.underline = if st.underline == 2 { 0 } else { 2 };
                styled(&mut secs, cur);
            }
            'S' | 's' => {
                st.strike = !st.strike;
                styled(&mut secs, cur);
            }
            'X' | 'x' => {
                st.vert = if st.vert == 1 { 0 } else { 1 };
                styled(&mut secs, cur);
            }
            'Y' | 'y' => {
                st.vert = if st.vert == -1 { 0 } else { -1 };
                styled(&mut secs, cur);
            }
            'K' | 'k' => {
                let hex: String = chars.iter().skip(i).take(6).collect();
                if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
                    st.color = Some(format!("#{}", hex.to_ascii_lowercase()));
                    i += 6;
                } else if hex.len() == 6 {
                    // a theme colour (`&K01+000`): black here
                    st.color = Some("#000000".into());
                    i += 6;
                }
                styled(&mut secs, cur);
            }
            '"' => {
                let mut j = i;
                while chars.get(j).is_some_and(|&c| c != '"') {
                    j += 1;
                }
                let spec: String = chars.get(i..j).map(|s| s.iter().collect()).unwrap_or_default();
                i = j + 1;
                let (name, style) = spec.split_once(',').unwrap_or((spec.as_str(), ""));
                if name == "-" {
                    // the default font of a header: the theme's minor font (Aptos Narrow without a theme, measured)
                    st.font = Some(minor.to_owned());
                } else if !name.is_empty() {
                    st.font = Some(name.to_owned());
                }
                let sl = style.to_ascii_lowercase();
                if !sl.is_empty() {
                    st.bold = sl.contains("bold");
                    st.italic = sl.contains("italic");
                }
                styled(&mut secs, cur);
            }
            d if d.is_ascii_digit() => {
                let mut j = i - 1;
                let mut n = 0.0;
                while let Some(dd) = chars.get(j).and_then(|c| c.to_digit(10)) {
                    n = n * 10.0 + f64::from(dd);
                    j += 1;
                }
                i = j;
                if n > 0.0 {
                    st.size = Some(n);
                }
                styled(&mut secs, cur);
            }
            _ => {}
        }
    }
    // Excel draws a section of ONE line and ONE run 8 dots inside (measured: a size code alone keeps it, a second
    // run or a font/style code that splits the text does not)
    for sec in &mut secs {
        sec.plain = sec.lines.len() == 1 && sec.lines.first().is_some_and(|l| l.len() <= 1);
    }
    secs
}

fn header_footer(items: &mut PageItems, pc: &PageCtx<'_>, fonts: &Fonts, f: &Fields<'_>) {
    let plan = pc.plan;
    let hf = &plan.setup.hf;
    let even = pc.number.is_finite() && math::rem(pc.number, 2.0) == 0.0;
    let (head, foot, variant) = if hf.different_first && pc.first_of_sheet {
        (hf.first_header.as_deref(), hf.first_footer.as_deref(), "FIRST")
    } else if hf.different_odd_even && even {
        (hf.even_header.as_deref(), hf.even_footer.as_deref(), "EVEN")
    } else {
        (hf.odd_header.as_deref(), hf.odd_footer.as_deref(), "")
    };
    // a `&G` picture is scaled like the cells: the column / row ratio of the printer at the header zoom (measured)
    let n100 = plan.geom.normal(fonts, 100.0);
    let kh = plan.hf_zoom / 100.0;
    let pic_k = (n100.p().mdw() / plan.geom.mdw_s * kh, n100.p().row() / plan.geom.row_s * kh);
    let m = plan.setup.margins.map(|x| math::round(x * DPI));
    let (left, right) =
        if hf.align_with_margins { (m[0], plan.page_w - m[1]) } else { (math::round(0.75 * DPI), plan.page_w - math::round(0.75 * DPI)) };
    for (text, is_head) in [(head, true), (foot, false)] {
        let Some(text) = text.filter(|t| !t.is_empty()) else { continue };
        let secs = parse_hf(text, pc.number, pc.total, &plan.name, f, &plan.minor_font);
        for (k, sec) in secs.iter().enumerate() {
            let edge = if is_head { m[4] } else { plan.page_h - m[5] };
            let picture = if sec.image { plan.draws.hf_picture(is_head, k, variant, (left, right), edge, pic_k) } else { None };
            let has_text = sec.lines.iter().flatten().any(|r| !r.text.is_empty());
            if let Some(p) = picture.as_ref().filter(|_| !has_text) {
                items.pictures.push((p.r, p.part.to_owned()));
            }
            if !has_text {
                continue;
            }
            hf_section(items, plan, fonts, sec, picture.as_ref(), k, is_head, left, right, edge);
        }
    }
}

/// A laid-out header/footer line: the runs (font, run, x offset, baseline shift), the ascent, the line height, the width.
type HfLine<'r> = (Vec<(RFont, &'r HfRun, f64, f64)>, f64, f64, f64, f64);

#[allow(clippy::too_many_arguments)]
fn hf_section(
    items: &mut PageItems,
    plan: &SheetPlan,
    fonts: &Fonts,
    sec: &HfSection,
    picture: Option<&crate::view::drawing::PrintPicture<'_>>,
    k: usize,
    head: bool,
    left: f64,
    right: f64,
    edge: f64,
) {
    let off = if sec.plain { DEV } else { 0.0 };
    // per line: the resolved runs, the ascent above the baseline, the line height
    let mut lines: Vec<HfLine<'_>> = Vec::new();
    // the picture: its line, where it begins in it, its size
    let mut placed: Vec<(usize, f64, f64, f64)> = Vec::new();
    for line in &sec.lines {
        let mut runs = Vec::new();
        // over the line in the height of the line, and where it is drawn
        let (mut asc, mut top): (f64, f64) = (0.0, 0.0);
        let mut lh: f64 = 0.0;
        let mut width = 0.0;
        let mut prev_italic: Option<f64> = None;
        // what a picture needs over the baseline
        let mut tall: f64 = 0.0;
        for (i, run) in line.iter().enumerate() {
            if run.image {
                let Some(p) = picture else { continue };
                // a picture stands in the line 16 dots under the baseline and has 12 dots between it and the text (measured:
                // `sheet/print/dr-hf-text-image`; after a text it is as much wider)
                let (w, h) = (p.r.w / PT, p.r.h / PT);
                let after_text = i > 0;
                placed.push((lines.len(), width, w + if after_text { 12.0 } else { 0.0 }, h));
                tall = math::max(tall, h - 16.0);
                width += w + 12.0;
                continue;
            }
            let fam = run.font.as_deref().unwrap_or(&plan.normal.family);
            let size = run.size.unwrap_or_else(|| plan.normal.size_pt / PT * 72.0 / DPI * 100.0 / plan.zoom);
            let mut rf = resolve(fonts, fam, run.bold, run.italic, size, plan.hf_zoom);
            let base_emp = rf.emp;
            let mut shift = 0.0;
            if run.vert != 0 {
                rf.emp = math::round(base_emp * 2.0 / 3.0);
                rf.size_pt = rf.emp * PT;
                shift = if run.vert > 0 { -math::round(base_emp / 2.0) } else { math::round(base_emp * 0.2) };
            }
            let p = rf.p();
            asc = math::max(asc, p.ascent() - shift);
            top = math::max(top, p.top() - shift);
            lh = math::max(lh, PFont { family: &rf.family, m: rf.m, emp: base_emp }.row());
            // after an italic run Excel leaves its overhang (measured: 17 dots at an 11 pt em of 92)
            if let Some(e) = prev_italic
                && !run.italic
            {
                width += math::round(e * 0.2);
            }
            prev_italic = run.italic.then_some(rf.emp);
            let w = fonts.width(rf.var, &run.text, rf.emp);
            runs.push((rf, run, width, shift));
            width += w;
        }
        if let Some(e) = prev_italic {
            width += math::round(e * 0.2);
        }
        if tall > 0.0 {
            let under = math::max(16.0, lh - asc);
            asc = math::max(asc, tall);
            top = math::max(top, tall);
            lh = asc + under;
        }
        if runs.is_empty() && tall == 0.0 {
            let nf =
                resolve(fonts, &plan.normal.family, false, false, plan.normal.size_pt / PT * 72.0 / DPI * 100.0 / plan.zoom, plan.hf_zoom);
            (asc, top) = (nf.p().ascent(), nf.p().top());
            lh = nf.p().row();
        }
        lines.push((runs, asc, lh, width, top));
    }
    let n = lines.len();
    let total_h: f64 = lines.iter().take(n.saturating_sub(1)).map(|l| l.2).sum();
    let base0 = if head {
        // a line with a picture begins 16 dots lower
        let down = if placed.iter().any(|p| p.0 == 0) { 16.0 } else { 0.0 };
        edge + lines.first().map_or(0.0, |l| l.4) + off + down
    } else {
        let last = lines.last().map_or((0.0, 0.0), |l| (l.1, l.2));
        edge - (last.1 - last.0) - if sec.plain { DEV - 1.0 } else { -1.0 } - total_h
    };
    let mut base = base0;
    for (i, (runs, _, lh, width, _)) in lines.iter().enumerate() {
        let x0 = match k {
            0 => left + off,
            2 => right - width - off,
            _ => (left + right) / 2.0 - width / 2.0,
        };
        for &(_, dx, w, h) in placed.iter().filter(|p| p.0 == i) {
            if let Some(p) = picture {
                let r = crate::view::drawing::Rect { x: (x0 + dx) * PT, y: (base + 16.0 - h) * PT, w: w * PT, h: h * PT };
                items.pictures.push((r, p.part.to_owned()));
            }
        }
        for (rf, run, dx, shift) in runs {
            if run.text.is_empty() {
                continue;
            }
            items.texts.push(TextItem {
                var: rf.var,
                family: rf.family.clone(),
                size_pt: rf.size_pt,
                x: x0 + dx,
                base: base + shift,
                text: run.text.clone(),
                color: run.color.clone().map_or(BLACK, Css::from),
                clip: None,
                underline: run.underline,
                strike: run.strike,
                rtl: false,
                cell: None,
                centered: false,
                turn: 0.0,
            });
        }
        base += lh;
    }
}

// ───────────────────────────── the export ─────────────────────────────

/// The plans of every printed sheet and the total page count.
struct Job {
    plans: Vec<(SheetPlan, Grid, Layers)>,
    styles: print_cells::Styles,
    total: f64,
}

fn plan_job(book: &mut Book, opts: &PdfOptions, fonts: &Fonts) -> Result<Job, ExportError> {
    let base = &opts.base;
    let sheets = select_sheets(book, &base.sheet, Scope::Printed)?;
    let mut styles = print_cells::Styles::new(book);
    let now = now_of(opts);
    let mut layers: Vec<Layers> = sheets.iter().map(|s| styles.layers(book, s.index, now, fonts)).collect();
    layers.reverse();
    let loc = base.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let mut ctx = Ctx::new(book, &loc);
    let mut o = Options {
        fit: crate::grid::RowFit::default(),
        fonts,
        default_margins: opts.print.default_margins.unwrap_or(PT_BR_DEFAULT_MARGINS),
        default_paper: opts.print.default_paper.unwrap_or(9),
    };
    let mut plans = Vec::new();
    let mut total = 0.0;
    for sel in &sheets {
        let grid = build_grid(book, sel, &base.limits)?;
        let Some(mut over) = layers.pop() else { break };
        o.fit = std::mem::take(&mut over.fit);
        if let Some(plan) = plan_sheet(book, &mut ctx, &grid, &o, &base.limits)? {
            total += plan.pages.len() as f64;
            if let Some(max) = opts.print.max_pages
                && total > f64::from(max)
            {
                return Err(ExportError::Limit("printed pages"));
            }
            plans.push((plan, grid, over));
        }
    }
    Ok(Job { plans, styles, total })
}

/// The time of the print as a serial date.
fn now_of(opts: &PdfOptions) -> f64 {
    opts.print.now.unwrap_or_else(|| {
        let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64());
        secs / 86_400.0 + 25_569.0
    })
}

fn fields(opts: &PdfOptions, loc: &uo_numfmt::FormatLocale) -> (String, String) {
    let now = now_of(opts);
    let fo = uo_numfmt::FormatOptions { locale: Some(loc), col_width_chars: None, date1904: false, show_zeros: true };
    let fmt = |code: &str| {
        uo_numfmt::format_value(uo_numfmt::Value::Num(now), Some(&code.encode_utf16().collect::<Vec<u16>>()), &fo).text_lossy()
    };
    (fmt("dd/mm/yyyy"), fmt("hh:mm"))
}

/// The drawings' state of an export: the viewer's drawing caches over the book (parsed objects, chart models, the media
/// table, the measure table) and the caller fonts as the face set the emission measures with and the PDF embeds.
struct DrawCtx {
    dr: Drawings,
}

/// The caller fonts as the face set the drawings measure with and the PDF embeds (fallback: Liberation Sans when given,
/// the shared fonts rule, else the first family).
fn face_set(opts: &PdfOptions) -> uo_pptx::pdf::FaceSet {
    let mut families = Vec::new();
    let mut faces = Vec::new();
    for f in &opts.fonts {
        let Ok(face) = uo_fonts::Face::parse(f.bytes.clone(), &FontLimits::default()) else { continue };
        let family = uo_fonts::info::face_info(&f.bytes)
            .ok()
            .map(|fi| String::from_utf16_lossy(&fi.names.family))
            .filter(|s| !s.is_empty())
            .unwrap_or_default();
        // a CJK slice keeps its slice family ("Noto Sans JP#12"), as the fallback asks for it
        let family = f.name.as_deref().filter(|n| split_slice_family(n).is_some()).map_or(family, str::to_owned);
        families.push(lower(&family));
        faces.push((family, f.bold, f.italic, std::sync::Arc::new(face)));
    }
    // the fallback face: Liberation Sans when given (the shared fonts rule), else the first
    let fallback = families.iter().find(|f| f.as_str() == "liberation sans").or_else(|| families.first()).cloned().unwrap_or_default();
    let mut set = uo_pptx::pdf::FaceSet::new(&fallback);
    for (family, bold, italic, face) in faces {
        set.insert(&family, bold, italic, face);
    }
    if let Some(w) = &opts.wanted {
        set.record_wanted(w.clone());
    }
    if let Some(t) = &opts.cjk_slices {
        set.set_cjk_slices(Arc::clone(t));
    }
    set
}

impl DrawCtx {
    /// The drawings of a page as one Slides list (the measure rounds answered from the face set); `None` without any.
    fn emit(
        &mut self,
        book: &Book,
        items: &PageItems,
        faces: &uo_pptx::pdf::FaceSet,
    ) -> Option<(uo_render::slides::SlidesList, uo_render::slides::SlidesResources)> {
        if items.draws.is_empty() && items.pictures.is_empty() {
            return None;
        }
        let ws = worksheet(book, items.sheet);
        let pics: Vec<crate::view::drawing::PrintPicture<'_>> =
            items.pictures.iter().map(|(r, p)| crate::view::drawing::PrintPicture { r: *r, part: p }).collect();
        let rounds = uo_dml_render::text::MAX_ROUNDS;
        for round in 0..=rounds {
            let mut res = uo_render::slides::SlidesResources::new();
            let mut caches = uo_dml_render::emit::EmitCaches::new();
            let (list, needs) = crate::view::drawing::emit_print_page(
                &mut self.dr,
                book,
                items.sheet,
                ws,
                &items.draws,
                &pics,
                items.zf,
                (items.w * PT, items.h * PT),
                &mut res,
                &mut caches,
            );
            if needs.is_empty() || round == rounds {
                return Some((list, res));
            }
            let src = crate::view::source::BookSource { pkg: &book.pkg, cache: &self.dr.src, rules: self.dr.rules };
            uo_pptx::pdf::fill_measures_with(faces, &mut self.dr.table, &needs, &uo_pptx::pdf::MeasureRules::default(), &src);
        }
        None
    }
}

/// A page laid out: its items and the Slides list of its drawings.
type Laid = (PageItems, Option<(uo_render::slides::SlidesList, uo_render::slides::SlidesResources)>);

/// Lays out every page, calling `paint` with each (and the package the drawings' parts come from).
fn run(
    book: &mut Book,
    opts: &PdfOptions,
    fonts: &Fonts,
    dc: &mut DrawCtx,
    faces: &uo_pptx::pdf::FaceSet,
    mut paint: impl FnMut(Laid, &dyn uo_dml_render::PartSource) -> Result<(), ExportError>,
) -> Result<(), ExportError> {
    let job = plan_job(book, opts, fonts)?;
    let loc = opts.base.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let (date, time) = fields(opts, &loc);
    let f = Fields {
        date,
        time,
        file_name: opts.print.file_name.as_deref().unwrap_or(""),
        file_path: opts.print.file_path.as_deref().unwrap_or(""),
    };
    let book: &Book = book;
    let mut ctx = Ctx::new(book, &loc);
    let mut number = 1.0;
    for (plan, mut grid, layers) in job.plans {
        if plan.first_number.is_finite() {
            number = plan.first_number;
        }
        let mut st = SheetState {
            styles: &job.styles,
            layers,
            merges: print_cells::merges(&grid),
            fonts: FontCache::new(),
            row_texts: HashMap::new(),
        };
        for (k, page) in plan.pages.iter().enumerate() {
            let pc = PageCtx { plan: &plan, page, number, total: job.total, first_of_sheet: k == 0 };
            let items = layout_page(&pc, &mut ctx, &mut grid, fonts, &f, &mut st);
            let list = dc.emit(book, &items, faces);
            let src = crate::view::source::BookSource { pkg: &book.pkg, cache: &dc.dr.src, rules: dc.dr.rules };
            paint((items, list), &src)?;
            number += 1.0;
        }
    }
    Ok(())
}

/// The Slides PDF options of the drawings: the caller fonts, the export's cancellation (none) and limits.
fn overlay_options(faces: &uo_pptx::pdf::FaceSet) -> uo_pptx::pdf::PdfOptions<'_> {
    uo_pptx::pdf::PdfOptions::new(faces)
}

/// The PDF.
pub(crate) fn to_pdf(book: &mut Book, opts: &PdfOptions) -> Result<Vec<u8>, ExportError> {
    if opts.fonts.is_empty() {
        return Err(ExportError::NoFonts);
    }
    let mut dc = DrawCtx { dr: Drawings::default() };
    let faces = face_set(opts);
    let popts = overlay_options(&faces);
    uo_pptx::pdf::with_overlay(&popts, |ov| {
        let Some(doc) = ov.document() else { return Err(ExportError::Pdf(uo_pdf::PdfError::Invalid("the document is closed"))) };
        let fonts = Fonts::load(doc, opts)?;
        run(book, opts, &fonts, &mut dc, &faces, |(items, list), src| {
            let drawn = match &list {
                Some((l, r)) => Some(ov.paint(l, r, src).map_err(pdf_fail)?),
                None => None,
            };
            let Some(doc) = ov.document() else { return Err(ExportError::Pdf(uo_pdf::PdfError::Invalid("the document is closed"))) };
            paint_page(doc, &fonts, &items, drawn.as_ref())
        })?;
        ov.build().map_err(pdf_fail)
    })
}

fn pdf_fail(e: uo_pptx::pdf::PdfFail) -> ExportError {
    match e {
        uo_pptx::pdf::PdfFail::Pdf(e) => ExportError::Pdf(e),
        other => ExportError::Pdf(uo_pdf::PdfError::Invalid(if matches!(other, uo_pptx::pdf::PdfFail::NoVisibleSlides) {
            "no page"
        } else {
            "the drawings could not be painted"
        })),
    }
}

/// The text runs of every page and its drawings (the oracle replay).
pub(crate) fn printed_pages(book: &mut Book, opts: &PdfOptions) -> Result<Vec<PrintedPage>, ExportError> {
    if opts.fonts.is_empty() {
        return Err(ExportError::NoFonts);
    }
    let mut doc = PdfDocument::new(Vec::new(), true);
    let fonts = Fonts::load(&mut doc, opts)?;
    let mut dc = DrawCtx { dr: Drawings::default() };
    let faces = face_set(opts);
    let mut out = Vec::new();
    run(book, opts, &fonts, &mut dc, &faces, |(items, list), src| {
        let mut runs = Vec::new();
        for t in &items.texts {
            // what is visible: Excel writes clipped runs too, the comparison keeps those whose origin is on the page
            if let Some(c) = t.clip
                && (t.x >= c[2] || t.x + fonts.width(t.var, &t.text, t.size_pt / PT) <= c[0])
            {
                continue;
            }
            runs.push(PrintedRun { text: String::from_utf16_lossy(&t.text), x: r2(t.x * PT), base: r2(t.base * PT), size: r2(t.size_pt) });
        }
        // the visible part of every placed object, and the pictures the list draws
        let mut drawings = Vec::new();
        let objects = items.draws.iter().map(|p| [r2(p.r.x), r2(p.r.y), r2(p.r.x + p.r.w), r2(p.r.y + p.r.h)]).collect();
        for p in &items.draws {
            let x0 = math::max(p.r.x, p.clip.x);
            let y0 = math::max(p.r.y, p.clip.y);
            let x1 = math::min(p.r.x + p.r.w, p.clip.x + p.clip.w);
            let y1 = math::min(p.r.y + p.r.h, p.clip.y + p.clip.h);
            if x1 > x0 && y1 > y0 {
                drawings.push([r2(x0), r2(y0), r2(x1), r2(y1)]);
            }
        }
        let images = list.as_ref().map(|(l, r)| draw::list_images(l, r, src)).unwrap_or_default();
        // (an icon has 16 of its units a side)
        let icons = items.icons.iter().map(|(x, y, k, _)| [*x, *y, x + 16.0 * k, y + 16.0 * k].map(|v| r2(v * PT))).collect();
        out.push(PrintedPage { width: r2(items.w * PT), height: r2(items.h * PT), runs, drawings, objects, images, icons });
        Ok(())
    })?;
    Ok(out)
}

fn r2(x: f64) -> f64 {
    math::round(x * 100.0) / 100.0
}

fn paint_page(doc: &mut PdfDocument<Vec<u8>>, fonts: &Fonts, items: &PageItems, drawn: Option<&(u64, Vec<u8>)>) -> Result<(), ExportError> {
    let made = print_cells::make(doc, &items.fills, items.h, items.zf)?;
    let mut page = doc.add_page(items.w * PT, items.h * PT);
    print_cells::paint_fills(&mut page, &items.fills, &made, items.h);
    for (x, y, k, ops) in &items.icons {
        print_cells::paint_icon(&mut page, *x, *y, *k, ops);
    }
    // the lines of one look that follow each other go in one path: a page of cells has thousands
    print_cells::paint_lines(&mut page, items.grid.iter(), 1.0, "#000000");
    for g in items.lines.chunk_by(|a, b| a.1 == b.1 && a.2 == b.2 && a.3.is_empty() && b.3.is_empty()) {
        let Some((l, w, color, dash)) = g.first() else { continue };
        if dash.is_empty() {
            print_cells::paint_lines(&mut page, g.iter().map(|x| &x.0), *w, color);
        } else {
            print_cells::dashed(&mut page, l, *w, color, dash, items.h);
        }
    }
    // the clip of a row (its top and bottom), open while the texts are of it
    let mut open: Option<[f64; 2]> = None;
    let mut glyphs = Vec::new();
    for t in &items.texts {
        if fonts.vars.get(t.var).is_none() {
            continue;
        }
        let color: PdfColor = hex_color(&t.color);
        let out = t.clip.map_or(Outside::Nothing, |c| outside_clip(fonts, t, c));
        let row = t.clip.filter(|_| out != Outside::Any).map(|c| [c[1], c[3]]);
        if open.is_some() && open != row {
            open = None;
            page.pop_clip();
        }
        if out == Outside::Rows
            && open.is_none()
            && let Some([top, bottom]) = row
        {
            open = row;
            page.push_clip_rect(0.0, top * PT, items.w * PT, (bottom - top) * PT);
        }
        let clip = t.clip.filter(|_| out == Outside::Any);
        if let Some(c) = clip {
            page.push_clip_rect(c[0] * PT, c[1] * PT, (c[2] - c[0]) * PT, (c[3] - c[1]) * PT);
        }
        if t.turn != 0.0 {
            // about the start of the baseline; the page's y goes up
            let (x, y) = (t.x * PT, (items.h - t.base) * PT);
            let (sin, cos) = (math::sin(-t.turn), math::cos(t.turn));
            page.push_transform(cos, sin, -sin, cos, x - x * cos + y * sin, y - x * sin - y * cos);
        }
        // front D: a right-to-left or complex-script line, ordered and shaped (one shaped run per caller font)
        #[cfg(feature = "shape")]
        if super::print_shape::needs_shaping(&t.text, t.rtl)
            && let Some((line, w)) = super::print_shape::shape_line(fonts, t.var, &t.text, t.size_pt / PT, t.rtl)
        {
            let mut i = 0;
            while let Some(g0) = line.get(i) {
                let mut j = i + 1;
                while line.get(j).is_some_and(|g| g.var == g0.var) {
                    j += 1;
                }
                if let Some(v) = fonts.vars.get(g0.var) {
                    let placed: Vec<uo_pdf::PlacedShapedGlyph<'_>> = line[i..j]
                        .iter()
                        .map(|g| uo_pdf::PlacedShapedGlyph {
                            gid: g.gid,
                            cluster: &g.cluster,
                            x_pt: (t.x + g.x) * PT,
                            baseline_from_top_pt: (t.base - g.dy) * PT,
                        })
                        .collect();
                    page.shaped_glyphs(v.font, t.size_pt, &color, &placed, &GlyphOptions { runs: true, ..GlyphOptions::default() });
                }
                i = j;
            }
            decorations(&mut page, fonts, t, &color, w * PT);
            if t.turn != 0.0 {
                page.pop_clip();
            }
            if clip.is_some() {
                page.pop_clip();
            }
            continue;
        }
        // one glyph run per font: a character the run's font lacks is drawn in its script fallback (`Fonts::glyph_var`)
        glyphs.clear();
        let mut pen = t.x * PT;
        let mut cur = t.var;
        for cp in code_points(&t.text) {
            let gv = fonts.glyph_var(t.var, cp);
            let Some(v) = fonts.vars.get(gv) else { continue };
            if gv != cur && !glyphs.is_empty() {
                if let Some(c) = fonts.vars.get(cur) {
                    page.glyphs(c.font, t.size_pt, &color, &glyphs, &GlyphOptions { runs: true, ..GlyphOptions::default() });
                }
                glyphs.clear();
            }
            cur = gv;
            let Some(enc) = page.encode(v.font, cp) else { continue };
            glyphs.push(PlacedGlyph { gid: enc.gid, code_point: cp, x_pt: pen, baseline_from_top_pt: t.base * PT });
            pen += enc.advance_width * t.size_pt / f64::from(v.program.units_per_em().max(1));
        }
        if let Some(c) = fonts.vars.get(cur)
            && !glyphs.is_empty()
        {
            page.glyphs(c.font, t.size_pt, &color, &glyphs, &GlyphOptions { runs: true, ..GlyphOptions::default() });
        }
        decorations(&mut page, fonts, t, &color, pen - t.x * PT);
        if t.turn != 0.0 {
            page.pop_clip();
        }
        if clip.is_some() {
            page.pop_clip();
        }
    }
    if open.is_some() {
        page.pop_clip();
    }
    // the drawings over the cells (Excel: cells, gridlines, then the objects)
    if let Some((ops, content)) = drawn {
        page.raw(*ops, content);
    }
    page.finish()?;
    Ok(())
}
