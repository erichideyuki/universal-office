//! What a printed page paints under and around its cell texts, as Excel prints it (measured: `sheet/cells` and `sheet/print`
//! of the conformance corpus): the fills, the borders, the gridlines, the headings' lines and the marks of the conditional
//! formats. The formats are those of the screen ([`PaintFrame`]: the cell's own, the table style, the conditional formats).
//!
//! - A cell is painted from 4 dots inside its edges; a line stands 4 dots inside the edge, whatever its width.
//! - The gridlines are 1 dot wide and leave out: the edges inside a merged cell, those an overflowing text crosses, those of
//!   a filled cell and those with a border. The outer frame is 8 dots wide.
//! - The lines of the headings are 8 dots wide, and the headings have them without gridlines too.
//! - In black and white there are no fills, and texts and lines are black; a draft has no fill, border, gridline or drawing.

use uo_jsnum::math;

use super::{PT, PageItems, Placed, SheetPlan};
use crate::book::Book;
use crate::grid::cf::{BarFill, CanvasOp, CfClock, CfEngine, CfLimits, bar_rects, prepare_book, printed_icon_ops};
use crate::grid::paint_rules::fill::{PATH_GRADIENT_MAX_PIXELS, path_gradient_rgba};
use crate::grid::paint_rules::{BStyle, Color, Edge, FillPaint, Palette, rank, winning_edge};
use crate::grid::{
    CellCtx, CellPaint, CfPaint, FitEnv, FormulaLang, IdentityEnv, MeasureTable, MergeIndex, MergeRect, PaintBook, PaintFrame, PaintInputs,
    RowFit, SheetGrid, SheetPaint, StyleTable, fit_row_heights,
};

/// A line stands this far inside the edge it belongs to (dots).
const INSET: f64 = 4.0;
/// The samples of a gradient.
const SAMPLES: usize = 256;
/// The rectangles of the data bars of a page: the axis of one alone has up to 65,536, and a page can have thousands of cells.
const MAX_BAR_RECTS: usize = 200_000;

/// The paint tables of a workbook.
pub(super) struct Styles {
    pub book: PaintBook,
    pub table: StyleTable,
}

/// The layers of a sheet over its cell formats.
pub(super) struct Layers {
    paint: SheetPaint,
    cf: Option<(CfEngine, CfPaint)>,
    /// The automatic heights of the rows on the screen.
    pub fit: RowFit,
}

impl Styles {
    pub fn new(book: &Book) -> Self {
        Styles { book: PaintBook::build(&book.styles).with_rules(&book.rules), table: StyleTable::build(&book.styles) }
    }

    /// The layers of sheet `si`, with the sheets and texts its conditional formats read made ready.
    pub fn layers(&mut self, book: &mut Book, si: usize, now: f64, fonts: &super::Fonts) -> Layers {
        let eng = CfEngine::for_book(book, si, CfClock::from_now_serial(now), CfLimits::default());
        // what cannot be read leaves its rules without a value
        let eng = eng.filter(|e| prepare_book(book, e).is_ok());
        let cf = eng.map(|e| {
            let p = self.book.attach_cf(&e);
            (e, p)
        });
        let paint = SheetPaint::build(&mut self.book, super::worksheet(book, si), &book.styles, &book.cx);
        let sheet = SheetGrid::open(book, si, &self.table);
        let ctx = CellCtx { date1904: book.workbook.date1904, show_zeros: true, lang: FormulaLang::PtBr, locale: None };
        let mut measures = MeasureTable::new();
        let mut fit = RowFit::default();
        // a font without measured widths is asked of the fonts of the print
        for _ in 0..4 {
            let mut env = FitEnv { fonts: &mut measures, env: &IdentityEnv, ctx };
            fit = fit_row_heights(book, si, &self.table, &sheet, &mut env);
            if !fit.needs_measure {
                break;
            }
            measures.satisfy(&Advances(fonts));
        }
        Layers { paint, cf, fit }
    }
}

impl Layers {
    /// What the conditional formats change of the texts of row `r`: hidden values and number formats.
    pub fn apply(&mut self, ctx: &mut crate::export::model::Ctx<'_>, cells: &PageCells, row: &mut crate::export::model::GridRow, r: u32) {
        let Some((eng, _)) = self.cf.as_mut() else { return };
        for (c, g) in &mut row.cells {
            if !cells.get(*c, r).has_cf {
                continue;
            }
            let Some(cell) = eng.at(&ctx.book.store, r - 1, *c - 1) else { continue };
            if cell.hide_value() {
                g.text.clear();
            }
            let code = cell.num_fmt().and_then(|i| eng.dxf(i)).and_then(|d| d.code.as_deref());
            if let (Some(code), Some(f)) = (code, g.print.as_mut())
                && let Some(x) = f.num
            {
                f.general = None;
                g.color = ctx.format_as(x, code, &mut g.text);
            }
        }
    }
}

/// The widths of the fonts of the print in whole screen pixels.
struct Advances<'a>(&'a super::Fonts);

impl crate::grid::Measurer for Advances<'_> {
    fn advance(&self, font: &crate::grid::FontDesc, cp: u32) -> i32 {
        let mut b = [0u16; 2];
        char::from_u32(cp).map_or(0, |c| self.text_width(font, c.encode_utf16(&mut b)))
    }
    fn text_width(&self, font: &crate::grid::FontDesc, s: &[u16]) -> i32 {
        let var = self.0.pick(&font.name, font.bold, font.italic);
        uo_jsnum::conv::to_int32(self.0.width(var, s, f64::from(font.ppem)))
    }
    fn font_box(&self, _: &crate::grid::FontDesc) -> (Option<f64>, Option<f64>) {
        (None, None)
    }
}

/// Lines of one width and colour.
pub(super) fn paint_lines<'l>(
    page: &mut uo_pdf::PageWriter<'_, Vec<u8>>,
    lines: impl Iterator<Item = &'l [f64; 4]>,
    width: f64,
    color: &str,
) {
    use uo_pdf::PathCmd::{L, M};
    let path: Vec<uo_pdf::PathCmd> = lines.flat_map(|l| [M { x: l[0] * PT, y: l[1] * PT }, L { x: l[2] * PT, y: l[3] * PT }]).collect();
    page.path(&path, None, Some(&uo_pdf::Stroke { color: uo_pdf::hex_color(color), width_pt: width * PT, dash: &[] }), false);
}

/// A dashed line. The dashes of every line begin at the corner of the page, so that those of a row of cells go on.
pub(super) fn dashed(page: &mut uo_pdf::PageWriter<'_, Vec<u8>>, l: &[f64; 4], width: f64, color: &str, dash: &[f64], page_h: f64) {
    let c = rgb(color).map(|v| f64::from(v) / 255.0);
    let period: f64 = dash.iter().sum();
    let from = if l[0] == l[2] { l[1] } else { l[0] };
    // those of the thin dashed style begin where its lines do
    let from = if width < 16.0 && dash.len() == 2 { from + period - DASHED_FROM } else { from };
    let phase = if period > 0.0 { math::rem(from, period) * PT } else { 0.0 };
    let dash = dash.iter().map(|d| format!("{:.2}", d * PT)).collect::<Vec<_>>().join(" ");
    let [x0, y0, x1, y1] = l.map(|v| v * PT);
    let (y0, y1) = (page_h * PT - y0, page_h * PT - y1);
    let w = width * PT;
    let ops =
        format!("q\n{:.4} {:.4} {:.4} RG\n{w:.3} w\n[{dash}] {phase:.3} d\n{x0:.3} {y0:.3} m {x1:.3} {y1:.3} l S\nQ\n", c[0], c[1], c[2]);
    page.raw(1, ops.as_bytes());
}

/// The merged ranges of a sheet by position.
pub(super) fn merges(grid: &crate::export::model::Grid) -> MergeIndex {
    let id = |v: f64, max: f64| (v >= 1.0 && v <= max).then(|| uo_jsnum::conv::to_uint32(v));
    let rect = |m: &crate::export::model::Merge| {
        Some(MergeRect { c1: id(m.c0, 16_384.0)?, r1: id(m.r0, 1_048_576.0)?, c2: id(m.c1, 16_384.0)?, r2: id(m.r1, 1_048_576.0)? })
    };
    MergeIndex::new(grid.merges.all().iter().filter_map(rect).collect())
}

/// The formats of the cells of a page.
pub(super) struct PageCells {
    /// By run of rows, then by run of columns.
    frames: Vec<PaintFrame>,
    rows: Vec<(u32, u32)>,
    cols: Vec<(u32, u32)>,
    none: CellPaint,
    /// Whether a cell has a border, and a diagonal one.
    borders: bool,
    diagonals: bool,
}

/// The rows or columns of a page, which are in order, from the first that is not `before` to the last that is `upto`.
pub(super) fn between(p: &Placed, before: impl Fn(u32) -> bool, upto: impl Fn(u32) -> bool) -> &[(u32, f64, f64)] {
    let (a, b) = (p.partition_point(|x| before(x.0)), p.partition_point(|x| upto(x.0)));
    p.get(a..b).unwrap_or(&[])
}

/// The runs of consecutive ids of a page's rows or columns.
fn runs(placed: &Placed) -> Vec<(u32, u32)> {
    let mut out: Vec<(u32, u32)> = Vec::new();
    for &(id, ..) in placed {
        match out.last_mut() {
            // a hidden row or column between two is cheaper to resolve than another run
            Some((_, to)) if id > *to && id - *to < 16 => *to = id,
            _ => out.push((id, id)),
        }
    }
    out
}

impl PageCells {
    pub fn new(book: &Book, styles: &Styles, layers: &mut Layers, plan: &SheetPlan, rows: &Placed, cols: &Placed) -> Self {
        let inp = PaintInputs {
            book: &styles.book,
            sheet: &layers.paint,
            styles: &styles.table,
            store: &book.store,
            ix: super::sheet_ix(plan.index),
        };
        let mut frames = Vec::new();
        let (rows, cols) = (runs(rows), runs(cols));
        for &(r0, r1) in &rows {
            for &(c0, c1) in &cols {
                let mut f = PaintFrame::new();
                f.resolve(&inp, layers.cf.as_mut().map(|(e, p)| (e, &*p)), c0, c1, r0, r1);
                frames.push(f);
            }
        }
        let (mut borders, mut diagonals) = (false, false);
        for p in frames.iter().flat_map(PaintFrame::cells) {
            borders |= p.border.iter().chain(&p.table_border).any(|e| e.is_some());
            diagonals |= styles.book.border(p.border_ix).is_some_and(|s| s.up || s.down);
        }
        PageCells { frames, rows, cols, none: CellPaint::default(), borders, diagonals }
    }

    pub fn get(&self, c: u32, r: u32) -> &CellPaint {
        // a frame has the cells around its run too
        let run = |v: &[(u32, u32)], id: u32| v.partition_point(|x| x.1.saturating_add(1) < id);
        let i = run(&self.rows, r) * self.cols.len() + run(&self.cols, c);
        self.frames.get(i).and_then(|f| f.cell(c, r)).unwrap_or(&self.none)
    }
}

/// What a rectangle of a page is filled with.
#[derive(Clone, Debug)]
pub(crate) enum Paint {
    Solid(String),
    /// From one point to another, in fractions of the rectangle; RGB samples.
    Linear {
        p0: (f64, f64),
        p1: (f64, f64),
        samples: Vec<u8>,
    },
    /// 8 x 8 pixels that repeat: the bits of each row and the two colours.
    Tile {
        rows: [u8; 8],
        fg: String,
        bg: String,
    },
    Image {
        w: u32,
        h: u32,
        rgba: Vec<u8>,
    },
    /// A dotted border: 4 dots on and 4 off along it.
    Dots {
        color: String,
        down: bool,
    },
    /// The slanted dashes of a border: its first side is that much further along than the other as the line is wide.
    Slant {
        color: String,
        down: bool,
    },
}

impl Paint {
    /// What two fills that can go in one path have in common.
    fn look(&self) -> (u8, &str, &str, [u8; 8]) {
        match self {
            Paint::Solid(c) => (0, c, "", [0; 8]),
            Paint::Tile { rows, fg, bg } => (1, fg, bg, *rows),
            _ => (2, "", "", [0; 8]),
        }
    }
}

/// `SAMPLES` colours along the stops `(0 to 1, RGB)`.
fn samples(stops: &[(f64, [u8; 3])]) -> Vec<u8> {
    let mut out = Vec::with_capacity(SAMPLES * 3);
    for i in 0..SAMPLES {
        let t = i as f64 / (SAMPLES - 1) as f64;
        let after = stops.iter().position(|s| s.0 >= t).unwrap_or(stops.len());
        let (a, b) = (after.checked_sub(1).and_then(|k| stops.get(k)), stops.get(after));
        let (Some(from), Some(to)) = (a.or(b), b.or(a)) else { break };
        let k = if to.0 > from.0 { (t - from.0) / (to.0 - from.0) } else { 0.0 };
        for (x, y) in from.1.iter().zip(to.1) {
            let v = f64::from(*x) + (f64::from(y) - f64::from(*x)) * k;
            out.push(u8::try_from(uo_jsnum::conv::to_uint32(math::round(v))).unwrap_or(u8::MAX));
        }
    }
    out
}

fn rgb(css: &str) -> [u8; 3] {
    let mut p = Palette::default();
    let c = p.intern(css);
    p.hex_rgb(c)
}

/// The paint of a cell's fill; `px` is the size of the rectangle on the screen. A page printed smaller (`k` < 1) has no more
/// pixels in its gradients than it shows: at 10 % they would be a hundred times those of the page.
fn paint_of(styles: &Styles, st: &CellPaint, px: (f64, f64), k: f64) -> Option<Paint> {
    let pal = styles.book.palette();
    let small = |v: f64| math::max(1.0, math::round(v * math::min(1.0, k)));
    Some(match styles.book.fill_paint(st.fill, 0.0, 0.0, px.0, px.1, 0.0, 0.0) {
        FillPaint::Nothing => return None,
        FillPaint::Solid(c) => Paint::Solid(pal.text(c)),
        FillPaint::Pattern { rows, fg, bg, .. } => Paint::Tile { rows: *rows, fg: pal.text(fg), bg: pal.text(bg) },
        FillPaint::Linear { p0, p1, stops } => {
            let at = |p: (f64, f64)| (p.0 / px.0, p.1 / px.1);
            let mut s: Vec<(f64, [u8; 3])> = stops.iter().map(|s| (math::max(0.0, math::min(1.0, s.pos)), s.rgb)).collect();
            s.sort_by(|a, b| a.0.total_cmp(&b.0));
            Paint::Linear { p0: at(p0), p1: at(p1), samples: samples(&s) }
        }
        FillPaint::Path { .. } => {
            let FillPaint::Path { inner, stops, w, h } = styles.book.fill_paint(st.fill, 0.0, 0.0, small(px.0), small(px.1), 0.0, 0.0)
            else {
                return None;
            };
            if u64::from(w) * u64::from(h) > PATH_GRADIENT_MAX_PIXELS {
                return stops.first().map(|s| Paint::Solid(pal.text(s.color)));
            }
            let mut rgba = Vec::new();
            path_gradient_rgba(inner, stops, w, h, &mut rgba);
            Paint::Image { w, h, rgba }
        }
    })
}

/// The text of one cell went from `x0` to `x1` in row `r`: the gridlines it crosses are not drawn.
pub(crate) type Crossed = (u32, f64, f64);

/// The stretches of the rows the texts go over, apart and in order.
pub(super) struct Crossings(std::collections::HashMap<u32, Vec<(f64, f64)>>);

impl Crossings {
    pub fn new(all: &[Crossed]) -> Self {
        let mut rows: std::collections::HashMap<u32, Vec<(f64, f64)>> = std::collections::HashMap::new();
        for &(r, a, b) in all {
            rows.entry(r).or_default().push((a, b));
        }
        for v in rows.values_mut() {
            v.sort_by(|p, q| p.0.total_cmp(&q.0));
            // two that only touch leave the line between them
            v.dedup_by(|next, kept| {
                let over = next.0 < kept.1;
                if over {
                    kept.1 = math::max(kept.1, next.1);
                }
                over
            });
        }
        Crossings(rows)
    }

    /// Whether a text of row `r` goes over the line at `x`.
    fn at(&self, r: u32, x: f64) -> bool {
        let Some(v) = self.0.get(&r) else { return false };
        // the first that ends after it
        v.get(v.partition_point(|t| t.1 <= x)).is_some_and(|t| t.0 < x)
    }
}

/// The width of a border, its dashes and whether it is two lines 8 dots apart (dots).
fn stroke(style: BStyle) -> (f64, &'static [f64], bool) {
    match style {
        BStyle::Hair => (1.0, &[], false),
        // drawn as a tile of 4 dots on and 4 off ([`Paint::Dots`])
        BStyle::Dotted => (8.0, &[4.0, 4.0], false),
        BStyle::Dashed => (8.0, &[24.0, 8.0], false),
        BStyle::DashDot => (8.0, &[72.0, 24.0, 24.0, 24.0], false),
        BStyle::DashDotDot => (8.0, &[72.0, 24.0, 24.0, 24.0, 24.0, 24.0], false),
        BStyle::Medium => (16.0, &[], false),
        BStyle::MediumDashed => (16.0, &[72.0, 24.0], false),
        BStyle::MediumDashDot | BStyle::SlantDashDot => (16.0, &[72.0, 24.0, 24.0, 24.0], false),
        BStyle::MediumDashDotDot => (16.0, &[72.0, 24.0, 24.0, 24.0, 24.0, 24.0], false),
        BStyle::Thick => (24.0, &[], false),
        BStyle::Double => (8.0, &[], true),
        _ => (8.0, &[], false),
    }
}

/// Where the dashes of [`BStyle::Dashed`] begin (dots).
const DASHED_FROM: f64 = 4.0;

/// The borders of a page by position: those that go down by the column on their right, then the row; those that go across by
/// the row under them, then the column.
#[derive(Default)]
struct Borders {
    down: Vec<Edge>,
    across: Vec<Edge>,
    cols: usize,
    rows: usize,
}

impl Borders {
    /// The border along the `j`th cell of the `i`th edge.
    fn at(&self, down: bool, i: usize, j: usize) -> Edge {
        let (v, n) = if down { (&self.down, self.rows) } else { (&self.across, self.cols) };
        if j < n { v.get(i * n + j).copied().unwrap_or(Edge::NONE) } else { Edge::NONE }
    }

    /// What meets where the `j`th cell of the `i`th edge begins.
    fn meet(&self, down: bool, i: usize, j: usize) -> Meet {
        let before = |k: usize, f: &dyn Fn(usize) -> Edge| k.checked_sub(1).map_or(Edge::NONE, f);
        Meet {
            along: [before(j, &|j| self.at(down, i, j)), self.at(down, i, j)],
            across: [before(i, &|i| self.at(!down, j, i)), self.at(!down, j, i)],
        }
    }
}

/// The four borders that meet in a corner of the cells: the ones before and after it along a line, and the ones on the two
/// sides of that line. One of them has the corner, and the others end at it.
struct Meet {
    along: [Edge; 2],
    across: [Edge; 2],
}

/// Which of two borders has a corner: the one that wins an edge of two cells, and a double one before all others when it goes
/// on over the corner, after all others when it ends there.
fn strength(e: Edge, goes_on: Edge) -> u8 {
    match (e.style, goes_on.style) {
        (BStyle::None, _) => 0,
        (BStyle::Double, BStyle::Double) => u8::MAX,
        (BStyle::Double, _) => 1,
        (s, _) => rank(s) + 1,
    }
}

/// How far a border reaches before and after the first dot of the corner.
fn reach(e: Edge) -> (f64, f64) {
    let (width, _, double) = stroke(e.style);
    let width = if double { 24.0 } else { width };
    (math::floor(width / 2.0), math::ceil(width / 2.0))
}

impl Meet {
    /// The stronger of the borders across, and what it reaches.
    fn crossing(&self) -> (u8, (f64, f64)) {
        let [a, b] = self.across;
        let (p, q) = (strength(a, b), strength(b, a));
        let (s, e) = if p > q { (p, a) } else { (q, b) };
        (s, if s == 0 { (0.0, 1.0) } else { reach(e) })
    }

    fn doubles(&self) -> [bool; 2] {
        self.across.map(|e| e.style == BStyle::Double)
    }

    /// Whether the line of `e`, on both sides of the corner, has a gap at it.
    fn breaks(&self, e: Edge) -> bool {
        self.crossing().0 > strength(e, e) || e.style == BStyle::Double && self.doubles() != [false; 2]
    }

    /// Where the border `e` that comes before the corner ends, from the corner's first dot; for a double one, each line.
    fn end(&self, e: Edge) -> [f64; 2] {
        let next = self.along[1];
        if e.style == BStyle::Double && self.doubles() != [false; 2] {
            return self.double_ends();
        }
        let (own, other) = (strength(e, next), strength(next, e));
        let (across, (near, far)) = self.crossing();
        let stops = across > own || other > own;
        [if stops { -near } else { far }; 2]
    }

    /// Where the border `e` that comes after the corner begins.
    fn start(&self, e: Edge, down: bool) -> [f64; 2] {
        let before = self.along[0];
        if e.style == BStyle::Double && self.doubles() != [false; 2] {
            return self.double_ends().map(|v| -v);
        }
        let (own, other) = (strength(e, before), strength(before, e));
        let (across, (near, far)) = self.crossing();
        // of two alike the one that goes across has the corner, unless it begins there too
        let beaten = across == own && (!down || self.across[0].is_some());
        let stops = across > own || other > own || (beaten && other < own);
        [if stops { far } else { -near }; 2]
    }

    /// The two lines of a double border at another one: the inner line stops at the first line of it, the outer one goes
    /// around the corner.
    fn double_ends(&self) -> [f64; 2] {
        let one = |own: bool, other: bool| match (own, other) {
            (true, _) => -4.0,
            (false, true) => 12.0,
            _ => 0.0,
        };
        let [a, b] = self.doubles();
        [one(a, b), one(b, a)]
    }

    /// Where a gridline before the corner ends and one after it begins.
    fn grid(&self) -> (f64, f64) {
        if self.across.iter().any(|e| e.is_some()) {
            let (near, far) = self.crossing().1;
            (-near, far)
        } else {
            (0.5, 0.5)
        }
    }
}

/// The screen pixels of a rectangle of the page.
fn screen(plan: &SheetPlan, w: f64, h: f64) -> (f64, f64) {
    let k = plan.zoom / 100.0;
    let px = |v: f64| math::max(1.0, math::round(v * PT / 0.75 / k));
    (px(w), px(h))
}

/// The page and its cells, for [`paint`].
pub(super) struct Page<'a> {
    pub plan: &'a SheetPlan,
    pub styles: &'a Styles,
    pub cells: &'a PageCells,
    pub merges: &'a MergeIndex,
    pub rows: &'a Placed,
    pub cols: &'a Placed,
    /// The top left corner, headings included.
    pub origin: (f64, f64),
    pub crossed: Crossings,
}

impl Page<'_> {
    /// The merged range of a cell: its first cell and the box of what this page has of it.
    fn merged(&self, c: u32, r: u32) -> Option<((u32, u32), [f64; 4])> {
        let m = self.merges.merge_at(c, r)?;
        let of = |p: &Placed, a: u32, b: u32| -> (f64, f64) {
            let inside = between(p, |id| id < a, |id| id <= b);
            (inside.first().map_or(f64::INFINITY, |x| x.1), inside.last().map_or(0.0, |x| x.1 + x.2))
        };
        let ((x0, x1), (y0, y1)) = (of(self.cols, m.first_col, m.last_col), of(self.rows, m.first_row, m.last_row));
        Some(((m.first_col, m.first_row), [x0, y0, x1 - x0, y1 - y0]))
    }

    fn same_merge(&self, a: (u32, u32), b: (u32, u32)) -> bool {
        if self.merges.is_empty() {
            return false;
        }
        let first = |(c, r)| self.merges.merge_at(c, r).map(|m| (m.first_col, m.first_row));
        first(a).is_some_and(|m| first(b) == Some(m))
    }

    /// The fills of the cells and the bars and icons of the conditional formats.
    fn fills(&self, items: &mut PageItems, book: &Book, layers: &mut Layers) {
        let mut seen = std::collections::HashSet::new();
        let mut bars = 0;
        for &(r, y, h) in self.rows {
            for &(c, x, w) in self.cols {
                let ((c, r), b) = match self.merged(c, r) {
                    Some((first, b)) => {
                        if !seen.insert(first) {
                            continue;
                        }
                        (first, b)
                    }
                    None => ((c, r), [x, y, w, h]),
                };
                let st = self.cells.get(c, r);
                let (pw, ph) = screen(self.plan, b[2], b[3]);
                let box4 = [b[0] + INSET, b[1] + INSET, b[2], b[3]];
                if !self.plan.setup.black_and_white
                    && let Some(p) = paint_of(self.styles, st, (pw, ph), self.plan.zoom / 100.0)
                {
                    items.fills.push((box4, p));
                }
                if !st.has_cf {
                    continue;
                }
                let Some((eng, _)) = layers.cf.as_mut() else { continue };
                let Some(cell) = eng.at(&book.store, r - 1, c - 1) else { continue };
                if let Some(bar) = eng.bar_paint(&cell).filter(|_| bars < MAX_BAR_RECTS) {
                    for q in bar_rects(&bar, 0.0, 0.0, pw, ph) {
                        // the bar's pixels, 2 to width - 1 and 2 to height - 2, are 16 to width - 8 and 16 to height - 16 dots
                        // (a cell smaller than that, on a page printed smaller, has no place for them)
                        let k = math::max(0.0, b[2] - 24.0) / math::max(1.0, pw - 3.0);
                        let kv = math::max(0.0, b[3] - 32.0) / math::max(1.0, ph - 4.0);
                        let r = [b[0] + 16.0 + (q.x - 2.0) * k, b[1] + 16.0 + (q.y - 2.0) * kv, q.w * k, q.h * kv];
                        let fill = match q.fill {
                            BarFill::Solid(c) => Paint::Solid(c),
                            BarFill::Linear { x0, x1, c0, c1 } => {
                                let at = |x: f64| ((x - q.x) / q.w, 0.0);
                                Paint::Linear { p0: at(x0), p1: at(x1), samples: samples(&[(0.0, rgb(&c0)), (1.0, rgb(&c1))]) }
                            }
                        };
                        items.fills.push((r, fill));
                        bars += 1;
                    }
                }
                if let Some(icon) = cell.icon()
                    && let Some((set, index)) = eng.icon_of(&icon)
                {
                    // 16 px at the bottom left of the cell (Excel: 100 dots, 12 from the left, 1 from the bottom)
                    let k = self.plan.zoom / 100.0;
                    let at = (b[0] + 12.0 * k, b[1] + b[3] - 101.0 * k);
                    items.icons.push((at.0, at.1, 100.0 * k / 16.0, printed_icon_ops(set, index)));
                }
            }
        }
        // the cells do not cover each other (a bar covers its cell): those of one look go together
        if bars == 0 {
            items.fills.sort_by(|a, b| a.1.look().cmp(&b.1.look()));
        }
    }

    /// The winning border between two cells (`side` of the first, the opposite one of the second).
    fn border(&self, a: (u32, u32), b: (u32, u32), side: usize) -> Edge {
        let (p, q) = (self.cells.get(a.0, a.1), self.cells.get(b.0, b.1));
        let of = |s: &[Edge; 4], i: usize| s.get(i).copied().unwrap_or(Edge::NONE);
        let own = winning_edge(of(&p.border, side), of(&q.border, side - 1));
        let e = if own.is_some() { own } else { winning_edge(of(&p.table_border, side), of(&q.table_border, side - 1)) };
        if e.is_some() && self.same_merge(a, b) { Edge::NONE } else { e }
    }

    /// The border of an edge, by the cell on each of its sides (0: this page has no cell there, and the border is the other's).
    fn edge(&self, down: bool, prev: u32, next: u32, k: u32) -> Edge {
        let cell = |o: u32| if down { (o, k) } else { (k, o) };
        // sides: 0 left, 1 right, 2 top, 3 bottom
        let (c, side) = match (prev, next) {
            (0, 0) => return Edge::NONE,
            (0, n) => (cell(n), if down { 0 } else { 2 }),
            (p, 0) => (cell(p), if down { 1 } else { 3 }),
            (p, n) => return self.border(cell(p), cell(n), if down { 1 } else { 3 }),
        };
        let st = self.cells.get(c.0, c.1);
        let of = |s: &[Edge; 4]| s.get(side).copied().unwrap_or(Edge::NONE);
        if of(&st.border).is_some() { of(&st.border) } else { of(&st.table_border) }
    }

    /// Where the borders of a page with gridlines are drawn: from the inner side of the frame at the left and at the top to
    /// its outer side at the right and at the bottom.
    fn inside_frame(&self) -> Option<[f64; 4]> {
        let (c, r) = (self.cols.first()?, self.rows.first()?);
        let (right, bottom) = (self.cols.last()?, self.rows.last()?);
        let end = |x: &(u32, f64, f64)| x.1 + x.2 + 2.0 * INSET;
        self.plan.setup.gridlines.then(|| [c.1 + 2.0 * INSET, r.1 + 2.0 * INSET, end(right), end(bottom)])
    }

    /// The border from `a` to `b` (its ends without what crosses it) at `at`. `ends` moves them, for each of
    /// the two lines of a double border.
    fn border_line(&self, items: &mut PageItems, down: bool, at: f64, e: Edge, (a, b): (f64, f64), ends: [(f64, f64); 2]) {
        let (width, dash, double) = stroke(e.style);
        let color = if self.plan.setup.black_and_white { "#000000".to_owned() } else { self.styles.book.palette().text(e.color) };
        // the dashes of this style, and with them its ends, are half a line further along
        let late = if e.style == BStyle::Dashed { DASHED_FROM } else { 0.0 };
        // a hairline is the dot at the edge, a wider line has it in its middle
        let at = at + INSET + if e.style == BStyle::Hair { 0.5 } else { 0.0 };
        let lines: &[(f64, usize)] = if double { &[(-8.0, 0), (8.0, 1)] } else { &[(0.0, 0)] };
        for &(o, i) in lines {
            let (from, to) = ends.get(i).copied().unwrap_or_default();
            let (mut at, mut a, mut b, mut width) = (at + o, a + INSET + from + late, b + INSET + to + late, width);
            if let Some([x0, y0, x1, y1]) = self.inside_frame() {
                let ((from, to), (first, last)) = if down { ((y0, y1), (x0, x1)) } else { ((x0, x1), (y0, y1)) };
                (a, b) = (math::max(a, from), math::min(b, to));
                // of a line that stands out only the part inside is drawn, which is thinner
                let (p, q) = (math::max(at - width / 2.0, first), math::min(at + width / 2.0, last));
                (at, width) = ((p + q) / 2.0, q - p);
            }
            if b <= a || width <= 0.0 {
                continue;
            }
            if e.style == BStyle::Dotted {
                let r = if down { [at - width / 2.0, a, width, b - a] } else { [a, at - width / 2.0, b - a, width] };
                items.fills.push((r, Paint::Dots { color: color.clone(), down }));
            } else if e.style == BStyle::SlantDashDot {
                let r = if down { [at - width / 2.0, a, width, b - a] } else { [a, at - width / 2.0, b - a, width] };
                items.fills.push((r, Paint::Slant { color: color.clone(), down }));
            } else {
                items.lines.push((if down { [at, a, at, b] } else { [a, at, b, at] }, width, color.clone(), dash));
            }
        }
    }

    /// Whether the edge between two cells shows a gridline.
    fn has_grid(&self, a: (u32, u32), b: (u32, u32)) -> bool {
        // the colours of a black and white page do not cover the lines
        let filled = |c: (u32, u32)| !self.plan.setup.black_and_white && self.fill_cell(c).filled;
        !self.same_merge(a, b) && !filled(a) && !filled(b)
    }

    fn fill_cell(&self, (c, r): (u32, u32)) -> &CellPaint {
        let first = self.merges.merge_at(c, r).map_or((c, r), |m| (m.first_col, m.first_row));
        self.cells.get(first.0, first.1)
    }

    /// The borders of the page's cells, without the ones a text goes over.
    fn border_grid(&self) -> Borders {
        let (rows, cols) = (self.rows, self.cols);
        let id = |p: &Placed, i: usize| p.get(i).map_or(0, |x| x.0);
        let of = |down: bool, over: &Placed, along: &Placed| {
            let mut v = Vec::with_capacity((over.len() + 1) * along.len());
            for i in 0..=over.len() {
                let (prev, next) = (i.checked_sub(1).map_or(0, |k| id(over, k)), id(over, i));
                for &(k, ..) in along {
                    // a text that goes on past the page is cut at its last edge
                    let crossed = down && over.get(i).is_some_and(|x| self.crossed.at(k, x.1));
                    v.push(if crossed { Edge::NONE } else { self.edge(down, prev, next, k) });
                }
            }
            v
        };
        Borders { down: of(true, cols, rows), across: of(false, rows, cols), cols: cols.len(), rows: rows.len() }
    }

    /// The borders and the gridlines: along each row's and column's edges, the pieces that go on joined.
    fn edges(&self, items: &mut PageItems) {
        let grid = self.plan.setup.gridlines;
        if !grid && !self.cells.borders {
            return;
        }
        let all = if self.cells.borders { self.border_grid() } else { Borders::default() };
        let id = |p: &Placed, i: usize| p.get(i).map(|x| x.0);
        for down in [true, false] {
            // `along` is the line's direction, `over` the cells on its two sides
            let (over, along) = if down { (self.cols, self.rows) } else { (self.rows, self.cols) };
            for i in 0..=over.len() {
                let before = i.checked_sub(1).and_then(|k| over.get(k));
                let at = over.get(i).map(|x| x.1).or(before.map(|x| x.1 + x.2));
                let Some(at) = at else { continue };
                // past the page's cells is the neighbour on the sheet
                let next = id(over, i).or(before.and_then(|x| x.0.checked_add(1)));
                let prev = before.map(|x| x.0).or(next.and_then(|n| n.checked_sub(1)));
                let (Some(prev), Some(next)) = (prev, next) else { continue };
                // the border, where it began and with which ends, and where it is so far
                let mut last: Option<(Edge, f64, [f64; 2], f64)> = None;
                for (j, &(k, from, size)) in along.iter().enumerate() {
                    let cell = |o: u32| if down { (o, k) } else { (k, o) };
                    let e = all.at(down, i, j);
                    let start = all.meet(down, i, j);
                    if let Some((was, a, first, to)) = last.take() {
                        if was == e && to == from && !start.breaks(e) {
                            last = Some((was, a, first, to));
                        } else {
                            let end = start.end(was);
                            self.border_line(items, down, at, was, (a, to), [(first[0], end[0]), (first[1], end[1])]);
                        }
                    }
                    last = match last {
                        Some((was, a, first, _)) => Some((was, a, first, from + size)),
                        None => e.is_some().then(|| (e, from, start.start(e, down), from + size)),
                    };
                    // Excel draws the last one under the frame, and not the first
                    if grid && i > 0 && !e.is_some() {
                        // a text that goes on past the page is cut at its last edge
                        let crossed = down && i < over.len() && self.crossed.at(k, at);
                        if !crossed && self.has_grid(cell(prev), cell(next)) {
                            // up to the borders that cross it
                            let (a, b) = (start.grid().1, all.meet(down, i, j + 1).grid().0);
                            push_line(&mut items.grid, down, at + INSET + 0.5, from + INSET + a, from + size + INSET + b);
                        }
                    }
                }
                if let Some((was, a, first, to)) = last {
                    let end = all.meet(down, i, along.len()).end(was);
                    self.border_line(items, down, at, was, (a, to), [(first[0], end[0]), (first[1], end[1])]);
                }
            }
        }
    }

    /// The outer frame and the lines of the headings.
    fn frame(&self, items: &mut PageItems) {
        let (s, (x0, y0)) = (&self.plan.setup, self.origin);
        let right = self.cols.last().map_or(x0, |c| c.1 + c.2);
        let bottom = self.rows.last().map_or(y0, |r| r.1 + r.2);
        let mut wide = |down: bool, at: f64, a: f64, b: f64| {
            let (at, a, b) = (at + INSET, a, b + 2.0 * INSET);
            let l = if down { [at, a, at, b] } else { [a, at, b, at] };
            items.lines.push((l, 8.0, "#000000".into(), &[]));
        };
        if s.headings {
            let (hx, hy) = (x0 + self.plan.heading_w, y0 + self.plan.heading_h);
            wide(true, hx, y0, bottom);
            wide(false, hy, x0, right);
            for r in self.rows.iter().take(self.rows.len().saturating_sub(1)) {
                wide(false, r.1 + r.2 - 0.5, x0, hx);
            }
            for c in self.cols.iter().take(self.cols.len().saturating_sub(1)) {
                wide(true, c.1 + c.2 - 0.5, y0, hy);
            }
        }
        wide(true, x0, y0, bottom);
        wide(true, right, y0, bottom);
        wide(false, y0, x0, right);
        wide(false, bottom, x0, right);
    }
}

/// A gridline; the piece before it goes on when it is the same line.
fn push_line(grid: &mut Vec<[f64; 4]>, down: bool, at: f64, a: f64, b: f64) {
    if let Some(l) = grid.last_mut() {
        if down && l[0] == at && l[2] == at && l[3] == a {
            l[3] = b;
            return;
        }
        if !down && l[1] == at && l[3] == at && l[2] == a {
            l[2] = b;
            return;
        }
    }
    grid.push(if down { [at, a, at, b] } else { [a, at, b, at] });
}

/// The page's fills, lines and marks into `items`.
pub(super) fn paint(p: &Page<'_>, book: &Book, layers: &mut Layers, items: &mut PageItems) {
    if p.plan.setup.draft {
        return;
    }
    p.fills(items, book, layers);
    p.edges(items);
    diagonals(p, items);
    if (p.plan.setup.gridlines || p.plan.setup.headings) && !p.rows.is_empty() && !p.cols.is_empty() {
        p.frame(items);
    }
}

fn diagonals(p: &Page<'_>, items: &mut PageItems) {
    if !p.cells.diagonals {
        return;
    }
    let pal = p.styles.book.palette();
    for &(r, y, h) in p.rows {
        for &(c, x, w) in p.cols {
            let st = p.cells.get(c, r);
            let Some(set) = p.styles.book.border(st.border_ix).filter(|s| s.up || s.down) else { continue };
            let b = match p.merged(c, r) {
                Some((first, _)) if first != (c, r) => continue,
                Some((_, b)) => b,
                None => [x, y, w, h],
            };
            let (width, dash, double) = stroke(set.diagonal.style);
            let color: Color = if p.plan.setup.black_and_white { Color::BLACK } else { set.diagonal.color };
            let long = math::max(1.0, math::sqrt(b[2] * b[2] + b[3] * b[3]));
            for o in if double { &[-8.0, 8.0][..] } else { &[0.0] } {
                // two lines stand apart across their direction
                let (dx, dy) = (b[3] / long * o, b[2] / long * o);
                let (x0, y0, x1, y1) = (b[0] + INSET, b[1] + INSET, b[0] + b[2] + INSET, b[1] + b[3] + INSET);
                if set.down {
                    items.lines.push(([x0 + dx, y0 - dy, x1 + dx, y1 - dy], width, pal.text(color), dash));
                }
                if set.up {
                    items.lines.push(([x0 + dx, y1 + dy, x1 + dx, y0 + dy], width, pal.text(color), dash));
                }
            }
        }
    }
}

// ───────────────────────────── into the PDF ─────────────────────────────

/// The shadings, tiles and images of the fills, made before the page is begun.
pub(super) enum Made {
    Solid(uo_pdf::PdfColor),
    Shading(uo_pdf::PdfShading),
    Tile(u32),
    Image(uo_pdf::PdfImage),
    Slant(uo_pdf::PdfColor, bool),
}

pub(super) fn make(
    doc: &mut uo_pdf::PdfDocument<Vec<u8>>,
    fills: &[([f64; 4], Paint)],
    page_h: f64,
    zf: f64,
) -> Result<Vec<Made>, uo_pdf::PdfError> {
    let mut out = Vec::with_capacity(fills.len());
    let mut tiles: Vec<([u8; 8], &str, &str, u32)> = Vec::new();
    for (r, p) in fills {
        out.push(match p {
            Paint::Solid(c) => Made::Solid(uo_pdf::hex_color(c)),
            Paint::Linear { p0, p1, samples } => {
                let at = |p: &(f64, f64)| ((r[0] + p.0 * r[2]) * PT, (r[1] + p.1 * r[3]) * PT);
                let ((x0, y0), (x1, y1)) = (at(p0), at(p1));
                Made::Shading(doc.add_shading_shared(&uo_pdf::ShadingGeom::Axial { x0, y0, x1, y1 }, samples, page_h * PT)?)
            }
            Paint::Image { w, h, rgba } => Made::Image(doc.embed_rgba(rgba, *w, *h)?),
            Paint::Slant { color, down } => Made::Slant(uo_pdf::hex_color(color), *down),
            Paint::Dots { color, down } => {
                let rows = if *down { [0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0] } else { [0xf0; 8] };
                let known = tiles.iter().find(|t| t.0 == rows && t.1 == color && t.2.is_empty()).map(|t| t.3);
                Made::Tile(match known {
                    Some(i) => i,
                    None => {
                        let i = tile(doc, &rows, color, None, page_h, PT)?;
                        tiles.push((rows, color, "", i));
                        i
                    }
                })
            }
            Paint::Tile { rows, fg, bg } => {
                let known = tiles.iter().find(|t| t.0 == *rows && t.1 == fg && t.2 == bg).map(|t| t.3);
                Made::Tile(match known {
                    Some(i) => i,
                    None => {
                        let i = tile(doc, rows, fg, Some(bg), page_h, 0.75 * zf)?;
                        tiles.push((*rows, fg, bg, i));
                        i
                    }
                })
            }
        });
    }
    Ok(out)
}

/// A pattern of 8 x 8 squares of `k` points.
fn tile(
    doc: &mut uo_pdf::PdfDocument<Vec<u8>>,
    rows: &[u8; 8],
    fg: &str,
    bg: Option<&str>,
    page_h: f64,
    k: f64,
) -> Result<u32, uo_pdf::PdfError> {
    use std::fmt::Write as _;
    let set = |c: &str| {
        let v = rgb(c).map(|v| f64::from(v) / 255.0);
        format!("{:.4} {:.4} {:.4} rg\n", v[0], v[1], v[2])
    };
    let mut c = bg.map_or(String::new(), |bg| format!("{}0 0 8 8 re f\n", set(bg)));
    c.push_str(&set(fg));
    for (y, bits) in rows.iter().enumerate() {
        for x in 0..8usize {
            if bits & (0x80 >> x) != 0 {
                let _ = writeln!(c, "{x} {} 1 1 re", 7 - y);
            }
        }
    }
    c.push_str("f\n");
    doc.add_pattern(&format!("/BBox [0 0 8 8] /XStep 8 /YStep 8 /Matrix [{k} 0 0 {k} 0 {}]", page_h * PT), c.into_bytes())
}

/// The fills of a page; those of one colour or one pattern that follow each other go in one path.
pub(super) fn paint_fills(page: &mut uo_pdf::PageWriter<'_, Vec<u8>>, fills: &[([f64; 4], Paint)], made: &[Made], page_h: f64) {
    let mut rects = Vec::new();
    let mut i = 0;
    while let (Some((r, _)), Some(m)) = (fills.get(i), made.get(i)) {
        let same = |n: &Made| match (m, n) {
            (Made::Solid(a), Made::Solid(b)) => a == b,
            (Made::Tile(a), Made::Tile(b)) => a == b,
            _ => false,
        };
        rects.clear();
        while let (Some((r, _)), Some(n)) = (fills.get(i), made.get(i))
            && same(n)
        {
            rects.push(r.map(|v| v * PT));
            i += 1;
        }
        match m {
            Made::Solid(c) => page.fill_rects(&rects, c),
            Made::Tile(t) => {
                use std::fmt::Write as _;
                let mut out = format!("q\n/Pattern cs\n/Pt{t} scn\n");
                for [x, y, w, h] in &rects {
                    let _ = writeln!(out, "{x:.3} {:.3} {w:.3} {h:.3} re", page_h * PT - y - h);
                }
                out.push_str("f\nQ\n");
                page.raw(rects.len() as u64, out.as_bytes());
            }
            _ => {
                paint_fill(page, r, m);
                i += 1;
            }
        }
    }
}

fn paint_fill(page: &mut uo_pdf::PageWriter<'_, Vec<u8>>, r: &[f64; 4], made: &Made) {
    use uo_pdf::PathCmd::{L, M, Z};
    let [x, y, w, h] = r.map(|v| v * PT);
    match made {
        Made::Shading(s) => {
            let path = [M { x, y }, L { x: x + w, y }, L { x: x + w, y: y + h }, L { x, y: y + h }, Z];
            page.fill_shaded(&path, *s, false);
        }
        Made::Slant(color, down) => page.path(&slanted(r, *down), Some(color), None, false),
        Made::Solid(_) | Made::Tile(_) => {}
        Made::Image(i) => page.draw_image(*i, x, y, w, h),
    }
}

/// The slanted dashes in the strip `r` (dots), cut at its ends.
fn slanted(r: &[f64; 4], down: bool) -> Vec<uo_pdf::PathCmd> {
    use uo_pdf::PathCmd::{L, M, Z};
    let [x, y, w, h] = *r;
    let (from, to, wide) = if down { (y, y + h, w) } else { (x, x + w, h) };
    let point = |along: f64, far: f64| if down { ((x + far) * PT, along * PT) } else { (along * PT, (y + far) * PT) };
    let mut out = Vec::new();
    let dash = stroke(BStyle::SlantDashDot).1;
    let period: f64 = dash.iter().sum();
    let mut at = math::floor((from - wide) / period) * period;
    for (i, d) in dash.iter().cycle().enumerate() {
        if at >= to {
            break;
        }
        let (a, b) = (at, at + d);
        at = b;
        if i % 2 == 1 || b + wide <= from {
            continue;
        }
        // from the near side, which is `wide` further along, to the far one, without what is over an end
        let mut path: Vec<(f64, f64)> = Vec::new();
        let corners = [(a + wide, 0.0), (b + wide, 0.0), (b, wide), (a, wide)];
        for (p, q) in corners.into_iter().zip(corners.into_iter().cycle().skip(1)) {
            let on = |v: f64| (v, p.1 + (q.1 - p.1) * if q.0 == p.0 { 0.0 } else { (v - p.0) / (q.0 - p.0) });
            let mut cuts = [from, to].map(|v| (v > math::min(p.0, q.0) && v < math::max(p.0, q.0)).then(|| on(v)));
            if p.0 > q.0 {
                cuts.reverse();
            }
            path.extend(std::iter::once(p).filter(|p| p.0 >= from && p.0 <= to).chain(cuts.into_iter().flatten()));
        }
        // Excel takes the height of the piece that the end leaves of a slanted beginning from the other side
        if a < to && a + wide > to {
            path.iter_mut().filter(|p| p.0 == to && p.1 < wide).for_each(|p| p.1 = wide - p.1);
        }
        for (k, &(along, far)) in path.iter().enumerate() {
            let (x, y) = point(along, far);
            out.push(if k == 0 { M { x, y } } else { L { x, y } });
        }
        if !path.is_empty() {
            out.push(Z);
        }
    }
    out
}

/// An icon at (`x`, `y`), `k` dots a pixel.
pub(super) fn paint_icon(page: &mut uo_pdf::PageWriter<'_, Vec<u8>>, x: f64, y: f64, k: f64, ops: &[CanvasOp]) {
    use uo_pdf::PathCmd;
    // where a point of the icon is on the page, and the scale
    let mut at = (x * PT, y * PT, k * PT, k * PT);
    let mut saved = Vec::new();
    let mut path: Vec<PathCmd> = Vec::new();
    let mut width = 1.0;
    let p = |at: (f64, f64, f64, f64), x: f64, y: f64| (at.0 + x * at.2, at.1 + y * at.3);
    let rect = |at: (f64, f64, f64, f64), x: f64, y: f64, w: f64, h: f64| {
        let c = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)].map(|q| p(at, q.0, q.1));
        [
            PathCmd::M { x: c[0].0, y: c[0].1 },
            PathCmd::L { x: c[1].0, y: c[1].1 },
            PathCmd::L { x: c[2].0, y: c[2].1 },
            PathCmd::L { x: c[3].0, y: c[3].1 },
            PathCmd::Z,
        ]
    };
    let mut clips = Vec::new();
    for op in ops {
        match *op {
            CanvasOp::Save => saved.push((at, clips.len())),
            CanvasOp::Restore => {
                if let Some((was, n)) = saved.pop() {
                    at = was;
                    while clips.len() > n {
                        clips.pop();
                        page.pop_clip();
                    }
                }
            }
            CanvasOp::Translate(x, y) => (at.0, at.1) = p(at, x, y),
            CanvasOp::Scale(x, y) => (at.2, at.3) = (at.2 * x, at.3 * y),
            CanvasOp::LineWidth(w) => width = w,
            CanvasOp::LineJoinMiter | CanvasOp::LineCapButt => {}
            CanvasOp::BeginPath => path.clear(),
            CanvasOp::MoveTo(x, y) => {
                let (x, y) = p(at, x, y);
                path.push(PathCmd::M { x, y });
            }
            CanvasOp::LineTo(x, y) => {
                let (x, y) = p(at, x, y);
                path.push(PathCmd::L { x, y });
            }
            CanvasOp::Arc(cx, cy, r, a0, a1) => arc(&mut path, |x, y| p(at, x, y), (cx, cy, r), a0, a1),
            CanvasOp::Rect(x, y, w, h) => path.extend(rect(at, x, y, w, h)),
            CanvasOp::RoundRect(x, y, w, h, r) => {
                let q = std::f64::consts::PI / 2.0;
                let to = |x: f64, y: f64| p(at, x, y);
                let (sx, sy) = to(x + r, y);
                path.push(PathCmd::M { x: sx, y: sy });
                arc(&mut path, to, (x + w - r, y + r, r), -q, 0.0);
                arc(&mut path, to, (x + w - r, y + h - r, r), 0.0, q);
                arc(&mut path, to, (x + r, y + h - r, r), q, 2.0 * q);
                arc(&mut path, to, (x + r, y + r, r), 2.0 * q, 3.0 * q);
                path.push(PathCmd::Z);
            }
            CanvasOp::ClosePath => path.push(PathCmd::Z),
            CanvasOp::Fill(c) => page.path(&path, Some(&uo_pdf::hex_color(c)), None, false),
            CanvasOp::Stroke(c) => {
                let s = uo_pdf::Stroke { color: uo_pdf::hex_color(c), width_pt: width * at.2, dash: &[] };
                page.path(&path, None, Some(&s), false);
            }
            CanvasOp::Clip => {
                page.push_clip_path(&path, false);
                clips.push(());
            }
            CanvasOp::FillRect(c, x, y, w, h) => page.path(&rect(at, x, y, w, h), Some(&uo_pdf::hex_color(c)), None, false),
            CanvasOp::StrokeRect(c, x, y, w, h) => {
                let s = uo_pdf::Stroke { color: uo_pdf::hex_color(c), width_pt: width * at.2, dash: &[] };
                page.path(&rect(at, x, y, w, h), None, Some(&s), false);
            }
        }
    }
    for () in clips {
        page.pop_clip();
    }
}

/// A clockwise arc as curves; joined to the path so far by a line, as a canvas does.
fn arc(path: &mut Vec<uo_pdf::PathCmd>, p: impl Fn(f64, f64) -> (f64, f64), (cx, cy, r): (f64, f64, f64), a0: f64, a1: f64) {
    use uo_pdf::PathCmd;
    const PARTS: usize = 4;
    let on = |a: f64| (cx + r * math::cos(a), cy + r * math::sin(a));
    let start = on(a0);
    let (x, y) = p(start.0, start.1);
    path.push(if path.is_empty() || matches!(path.last(), Some(PathCmd::Z)) { PathCmd::M { x, y } } else { PathCmd::L { x, y } });
    let step = (a1 - a0) / PARTS as f64;
    let k = 4.0 / 3.0 * math::tan(step / 4.0) * r;
    for i in 0..PARTS {
        let (a, b) = (a0 + step * i as f64, a0 + step * (i + 1) as f64);
        let (s, e) = (on(a), on(b));
        let c1 = p(s.0 - k * math::sin(a), s.1 + k * math::cos(a));
        let c2 = p(e.0 + k * math::sin(b), e.1 - k * math::cos(b));
        let e = p(e.0, e.1);
        path.push(PathCmd::C { x1: c1.0, y1: c1.1, x2: c2.0, y2: c2.1, x: e.0, y: e.1 });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn samples_follow_the_stops() {
        let s = samples(&[(0.0, [0, 0, 0]), (0.5, [255, 0, 0]), (1.0, [255, 255, 255])]);
        assert_eq!(s.len(), SAMPLES * 3);
        assert_eq!((&s[..3], &s[s.len() - 3..]), (&[0, 0, 0][..], &[255, 255, 255][..]));
        // one stop, or none
        assert!(samples(&[(0.3, [1, 2, 3])]).chunks(3).all(|c| c == [1, 2, 3]));
        assert!(samples(&[]).is_empty());
    }

    #[test]
    fn crossings_answer_as_each_text_does() {
        let all: Vec<Crossed> =
            [(1, 0.0, 10.0), (1, 10.0, 20.0), (1, 12.0, 15.0), (1, 14.0, 30.0), (1, 40.0, 41.0), (2, 5.0, 6.0), (1, -3.0, 2.0)].to_vec();
        let c = Crossings::new(&all);
        for r in 0..4 {
            for x in (-10..100).map(|i| f64::from(i) / 2.0) {
                assert_eq!(c.at(r, x), all.iter().any(|t| t.0 == r && t.1 < x && t.2 > x), "{r} {x}");
            }
        }
    }

    #[test]
    fn a_gridline_goes_on_over_the_next_cell() {
        let mut g = Vec::new();
        push_line(&mut g, true, 10.0, 0.0, 5.0);
        push_line(&mut g, true, 10.0, 5.0, 9.0);
        push_line(&mut g, true, 10.0, 12.0, 15.0);
        push_line(&mut g, false, 15.0, 10.0, 20.0);
        assert_eq!(g, [[10.0, 0.0, 10.0, 9.0], [10.0, 12.0, 10.0, 15.0], [10.0, 15.0, 20.0, 15.0]]);
    }
}
