//! `!print`: the pages of `Workbook.ExportAsFixedFormat` against the PDF of [`export::to_pdf`], both read from what they
//! draw (`tools/conformance/excel-pages.py`, [`super::pdf`]). Points from the top left of the page.
//!
//! ```text
//! page W H
//! BASE SIZE [LOOK]<tab>X TEXT<tab>X TEXT  runs of the cells and the headers on one baseline; X is `=` for the X at the
//!                                         same place of the line above; LOOK: `b`, `i`, `bi`, `r90` turned, `ff0000`
//! d BASE SIZE [LOOK]<tab>X TEXT           the same of a chart or a shape
//! f COLOR<tab>X0 Y0 X1 Y1                 the fills of the cells
//! h WIDTH [dashed] [COLOR]<tab>X0 X1<tab>Y Y   the horizontal edges (borders, gridlines, underlines) from X0 to X1
//! v WIDTH [dashed] [COLOR]<tab>Y0 Y1<tab>X X   the vertical ones
//! p f COLOR<tab>X0 Y0 X1 Y1               the parts a drawing fills
//! p s COLOR WIDTH [DASH GAP …]<tab>X0 Y0 X1 Y1   the ones it strokes, and the lengths of the dashes and gaps
//! i X0 Y0 X1 Y1 W H                       a picture and its pixels (0 0: a metafile)
//! ```
//!
//! | distance | |
//! |---|---|
//! | `pages`, `pN:size` | pages too many or too few; a page of another size |
//! | `pN:lost`, `pN:extra` | runs of cells and headers only Excel, or only the engine, has |
//! | `pN:moved`, `pN:far` | runs at another place: the sum of how far (pt, across and down together; [`grade`]), and the farthest |
//! | `pN:font` | another size (pt, at most 10 each) |
//! | `pN:look` | another colour (0 to 1 each), weight, slope or turn (1 each) |
//! | `pN:drawing-lost` … `pN:drawing-look` | the same five of the texts of charts and shapes |
//! | `pN:edges`, `pN:edge-look` | edges only one side has; edges of another width, colour or dash, and ours where they are wider than any of Excel's (inches of edge) |
//! | `pN:fills` | area with another fill (square inches) |
//! | `pN:drawing-parts` | painted parts of the drawings at another place: the sum of how far their boxes are ([`grade`]) |
//! | `pN:drawing-parts-lost` | parts only one side has |
//! | `pN:drawing-parts-look` | parts of another colour (0 to 1 each) |
//! | `pN:drawing-stroke` | lines of the drawings of another width or other dashes and gaps: the sum of the differences (pt; one a line has not counts whole) |
//! | `pN:pictures` | pictures at another place or of another size in pixels, lost or left over, on both sides |
//! | `pN:pictures-by`, `pN:pictures-lost` | how far those are: their four sides and their pixels ([`grade`]); the ones without any partner |
//!
//! Not compared: the pixels of the pictures, gradients and patterns (only where they are), the form and the opacity of a
//! shape (only the box of each part), the lengths of the dashes of an edge, how much larger than its content the box of a
//! metafile is, whether a gradient of a cell is a shading or a picture ([`gradients`]), the form and the colours of an icon of a
//! conditional format ([`icons`]: only its place), the hairlines of Excel (thinner than 0.15 pt, under the fill of a chart), and the names of the fonts, since
//! the engine draws with the open twins.
//!
//! `@ printer SX SY OX OY`: the printer fitted a page to a paper of another size; that page of ours is scaled and moved the
//! same way. The headers and footers it puts on the new paper: as far from its top or bottom as the margin says, between where
//! the cells begin and the right margin (`letter-hf`, `letter-hf-land`), with the texts as much smaller.
//!
//! `UO_CONF_DUMP=<name>` prints both sides of a document (`all`: of every one) and every difference.
//!
//! `@ needs-font A, B`: Excel drew the workbook with fonts whose widths no open one has. It is compared in part, and printed three
//! times: with the font the engine takes instead, and with one 3/4 and one 1.45 times as wide in their place. A text or a part that
//! goes with the widths has to be between where the three have it; all the rest is compared as always. `UO_CONF_INSTALLED=1`
//! compares everything with this machine's fonts.
//!
//! A document with a picture, a gradient or a pattern is compared in part.

use std::path::Path;
use std::sync::Arc;

use uo_jsnum::math::{abs, log2, max, min, round, sqrt};
use uo_testkit::corpus::Case;
use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, PdfFont, PdfOptions, PrintOptions, PrintedImage, PrintedPage};
use uo_xlsx::rules::SheetRules;

use super::pdf::{self, Box4, Color, Look, Part, Run};
use super::{now, num, plain};
use crate::Outcome;

/// A run is where Excel put it within this (pt).
const TOL: f64 = 0.5;
/// The bounds of a picture; of a metafile, which pdfium bounds by its content.
const IMG_TOL: f64 = 0.5;
const FORM_TOL: f64 = 2.0;
/// An edge up to this wide is a line, as in the extractor; the pieces of one this near are one line.
const EDGE: f64 = 3.1;
const GAP: f64 = 3.6;
/// A piece of an edge as long as it is wide goes across, whatever a rounding makes of it.
const SQUARE: f64 = 0.02;
/// The end of an edge: half a line that crosses it.
const EDGE_END: f64 = 1.5;
/// The width of an edge.
const EDGE_WIDTH: f64 = 0.3;
/// A strip of another fill up to this wide is where the edges of two cells differ.
const FILL_TOL: f64 = 1.0;
/// A part of a drawing.
const PART_TOL: f64 = 1.0;
/// The width of a line of a drawing; the record has two decimals.
const PEN_TOL: f64 = 0.05;
const INCH: f64 = 72.0;

/// The open fonts, with the metric twins of Calibri, Cambria, Arial and Times New Roman.
pub fn fonts(repo: &Path) -> Vec<PdfFont> {
    let mut out = Vec::new();
    for (f, bold, italic) in [("regular", false, false), ("bold", true, false), ("italic", false, true), ("bolditalic", true, true)] {
        for family in [
            "shared/fonts/files/carlito",
            "site/assets/fonts/liberationsans",
            "shared/fonts/files/liberationserif",
            "shared/fonts/files/caladea",
        ] {
            let path = repo.join(format!("{family}-{f}.ttf"));
            let bytes: Arc<[u8]> = std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display())).into();
            // the name tells the reader of the PDF the weight and the slope
            let name = path.file_stem().map(|n| n.to_string_lossy().into_owned());
            out.push(PdfFont { bytes, bold, italic, name });
        }
    }
    out
}

/// The faces of `families` this machine has (`UO_CONF_INSTALLED=1`).
#[cfg(not(target_family = "wasm"))]
fn installed(families: &str) -> Vec<PdfFont> {
    use uo_fonts::registry::FaceSource as _;
    let index = uo_fonts::system::SystemFontIndex::shared();
    let mut out = Vec::new();
    for family in families.split(',').map(uo_jsnum::text::trim) {
        for (bold, italic) in [(false, false), (true, false), (false, true), (true, true)] {
            if let Some(f) = index.pick(family, bold, italic).filter(|f| !f.synth_bold && !f.synth_italic) {
                // the name tells the reader of the PDF the weight and the slope
                let name = format!("{family}-{}{}", if bold { "bold" } else { "" }, if italic { "italic" } else { "" });
                out.push(PdfFont { bytes: Arc::clone(f.face.bytes()), bold, italic, name: Some(name) });
            }
        }
    }
    out
}

/// WebAssembly has no installed fonts (the crate is only checked for it, with the workspace).
#[cfg(target_family = "wasm")]
fn installed(_: &str) -> Vec<PdfFont> {
    Vec::new()
}

/// Fonts called `families`, `wide` times as wide as the one the engine has in their place.
fn stand_ins(fonts: &[PdfFont], families: &str, wide: f64) -> Result<Vec<PdfFont>, String> {
    let mut out = Vec::new();
    for family in families.split(',').map(uo_jsnum::text::trim) {
        // the first four are the four styles of the first families; the engine takes the first font there is
        for (bold, italic) in [(false, false), (true, false), (false, true), (true, true)] {
            let base = fonts.iter().find(|f| f.bold == bold && f.italic == italic).ok_or("no font")?;
            let bytes = crate::word::fonts::named(&base.bytes, family, wide).ok_or("a font without metrics")?;
            out.push(PdfFont { bytes: bytes.into(), bold, italic, name: base.name.clone() });
        }
    }
    Ok(out)
}

/// Notes how far the texts and the parts of `p` go in `q`, the same page with a font of other widths.
fn moved(p: &mut pdf::Page, q: &pdf::Page) {
    let add = |m: &mut (f64, f64), d: f64| *m = (min(m.0, d), max(m.1, d));
    for (a, b) in [(&mut p.cells, &q.cells), (&mut p.drawn, &q.drawn)] {
        // other lines or other labels: nothing to say; a number that does not fit is `#` in one of them
        if a.len() == b.len() {
            for (a, b) in a.iter_mut().zip(b).filter(|(a, b)| a.text == b.text) {
                add(&mut a.moves[0], b.x - a.x);
                add(&mut a.moves[1], b.base - a.base);
            }
        }
    }
    for (a, b) in [(&mut p.parts, &q.parts), (&mut p.drawn_parts, &q.drawn_parts)] {
        if a.len() == b.len() && a.iter().zip(b).all(|(a, b)| (a.color, a.width.is_some()) == (b.color, b.width.is_some())) {
            for (a, b) in a.iter_mut().zip(b) {
                for i in 0..4 {
                    add(&mut a.moves[i], b.b[i] - a.b[i]);
                }
            }
        }
    }
}

struct Picture {
    rect: Box4,
    px: (u32, u32),
}

/// Edges from `a` to `b` at each of the positions.
struct Edges {
    across: bool,
    width: f64,
    dashed: bool,
    color: Color,
    a: f64,
    b: f64,
    at: Vec<f64>,
}

#[derive(Default)]
struct Page {
    w: f64,
    h: f64,
    cells: Vec<Run>,
    drawn: Vec<Run>,
    fills: Vec<(Color, Box4)>,
    edges: Vec<Edges>,
    parts: Vec<Part>,
    pictures: Vec<Picture>,
}

fn color(s: &str) -> Result<Color, String> {
    let byte = |i: usize| s.get(i..i + 2).and_then(|x| u8::from_str_radix(x, 16).ok());
    match (s, byte(0), byte(2), byte(4)) {
        ("g", ..) => Ok(None),
        (_, Some(r), Some(g), Some(b)) if s.len() == 6 => Ok(Some([r, g, b])),
        _ => Err(format!("\"{s}\" is not a colour")),
    }
}

fn numbers<const N: usize>(s: &str) -> Result<[f64; N], String> {
    let v = s.split(' ').map(num).collect::<Result<Vec<f64>, _>>()?;
    v.try_into().map_err(|_| format!("\"{s}\" is not {N} numbers"))
}

fn runs(line: &str, above: &mut Vec<f64>, out: &mut Vec<Run>) -> Result<(), String> {
    let mut f = line.split('\t');
    let mut head = f.next().unwrap_or_default().split(' ');
    let mut number = || num(head.next().ok_or("a line is BASE SIZE")?);
    let (base, size) = (number()?, number()?);
    let mut look = Look { bold: false, italic: false, turn: 0, color: Some([0; 3]) };
    for w in head {
        match w {
            "b" | "i" | "bi" => (look.bold, look.italic) = (w.contains('b'), w.contains('i')),
            w if w.starts_with('r') => look.turn = w[1..].parse().map_err(|_| format!("\"{w}\" is not a turn"))?,
            w => look.color = color(w)?,
        }
    }
    let mut xs = Vec::new();
    for (k, run) in f.enumerate() {
        let (x, text) = run.split_once(' ').ok_or("a run is X TEXT")?;
        let x = if x == "=" { *above.get(k).ok_or("no X above")? } else { num(x)? };
        xs.push(x);
        out.push(Run { text: plain(text), x, base, size, look: look.clone(), end: (0.0, 0.0), seen: true, moves: Default::default() });
    }
    *above = xs;
    Ok(())
}

fn parse(record: &str) -> Result<Vec<Page>, String> {
    let mut pages: Vec<Page> = Vec::new();
    let mut above = Vec::new();
    for (n, line) in record.lines().enumerate() {
        read(line, &mut pages, &mut above).map_err(|e| format!("!print line {}: {e}", n + 1))?;
    }
    Ok(pages)
}

fn read(line: &str, pages: &mut Vec<Page>, above: &mut Vec<f64>) -> Result<(), String> {
    let (kind, rest) = line.split_once(' ').ok_or("a line has a kind")?;
    if kind == "page" {
        let [w, h] = numbers(rest)?;
        pages.push(Page { w, h, ..Page::default() });
        above.clear();
        return Ok(());
    }
    let page = pages.last_mut().ok_or("before the first page")?;
    let (head, fields) = rest.split_once('\t').unwrap_or((rest, ""));
    let boxes = || fields.split('\t').map(numbers::<4>);
    match kind {
        "d" => {
            if page.drawn.is_empty() {
                above.clear();
            }
            runs(rest, above, &mut page.drawn)?;
        }
        "f" => {
            let c = color(head)?;
            for b in boxes() {
                page.fills.push((c, b?));
            }
        }
        "h" | "v" => {
            let mut e = Edges { across: kind == "h", width: 0.0, dashed: false, color: Some([0; 3]), a: 0.0, b: 0.0, at: Vec::new() };
            for (i, w) in head.split(' ').enumerate() {
                match w {
                    w if i == 0 => e.width = num(w)?,
                    "dashed" => e.dashed = true,
                    w => e.color = color(w)?,
                }
            }
            let (ends, at) = fields.split_once('\t').ok_or("an edge has its ends and its places")?;
            [e.a, e.b] = numbers(ends)?;
            e.at = at.split(' ').map(num).collect::<Result<_, _>>()?;
            page.edges.push(e);
        }
        "p" => {
            let mut words = head.split(' ');
            let (color, width) = match (words.next(), words.next(), words.next()) {
                (Some("f"), Some(c), None) => (color(c)?, None),
                (Some("s"), Some(c), Some(w)) => (color(c)?, Some(num(w)?)),
                _ => return Err("a part is f COLOR or s COLOR WIDTH".into()),
            };
            let dash = words.map(num).collect::<Result<Vec<_>, _>>()?;
            for b in boxes() {
                page.parts.push(Part { b: b?, color, width, dash: dash.clone(), phase: 0.0, moves: Default::default() });
            }
        }
        "i" => {
            let [x0, y0, x1, y1, w, h] = numbers(rest)?;
            page.pictures.push(Picture { rect: [x0, y0, x1, y1], px: (uo_jsnum::conv::to_uint32(w), uo_jsnum::conv::to_uint32(h)) });
        }
        _ => runs(line, above, &mut page.cells)?,
    }
    Ok(())
}

fn options(case: &Case, fonts: &[PdfFont]) -> Result<PdfOptions, String> {
    Ok(PdfOptions {
        fonts: fonts.to_vec(),
        print: PrintOptions {
            now: Some(now(case)?),
            file_name: Some(format!("{}.xlsx", case.name)),
            file_path: case.prop("path").map(str::to_owned),
            ..PrintOptions::default()
        },
        ..PdfOptions::default()
    })
}

fn open(case: &Case) -> Result<uo_xlsx::book::Book, String> {
    export::open(&crate::pack::bytes(case)?, ReadLimits::default(), SheetRules::default()).map_err(|e| e.to_string())
}

/// The pages the engine prints of the workbook of `case`, as the engine tells them.
pub fn printed(case: &Case, fonts: &[PdfFont]) -> Result<Vec<PrintedPage>, String> {
    export::printed_pages(&mut open(case)?, &options(case, fonts)?).map_err(|e| e.to_string())
}

pub fn check(case: &Case, record: &str, fonts: &[PdfFont], out: &mut Outcome) -> Result<(), String> {
    let mut want = parse(record)?;
    if want.iter().all(|p| p.cells.is_empty() && p.drawn.is_empty() && p.pictures.is_empty() && p.edges.is_empty()) {
        return Err("nothing to compare: Excel's pages are empty".into());
    }
    let missing = case.prop("needs-font");
    let own: Vec<PdfFont>;
    let fonts = match missing.filter(|_| crate::word::installed()) {
        Some(families) => {
            own = fonts.iter().cloned().chain(installed(families)).collect();
            &own[..]
        }
        None => fonts,
    };
    let pages = |fonts: &[PdfFont]| pdf::read(&export::to_pdf(&mut open(case)?, &options(case, fonts)?).map_err(|e| e.to_string())?);
    let mut got = pages(fonts)?;
    if let Some(families) = missing.filter(|_| !crate::word::installed()) {
        out.in_part = true;
        for wide in [0.75, 1.45] {
            let mut fonts = fonts.to_vec();
            fonts.extend(stand_ins(&fonts, families, wide)?);
            for (p, q) in got.iter_mut().zip(&pages(&fonts)?) {
                moved(p, q);
            }
        }
    }
    // a metafile is drawn part by part: only the engine tells where the pictures are
    let with_pictures = case.package().any(|p| p.name.starts_with("xl/media/"));
    let images: Vec<Vec<PrintedImage>> =
        if with_pictures { printed(case, fonts)?.into_iter().map(|p| p.images).collect() } else { Vec::new() };
    if crate::dump() {
        dump(&case.name, record, &got, &images);
    }
    if case.package().any(|p| p.data.windows(9).any(|w| w == b"<iconSet>" || w == b"<iconSet ")) {
        for ((e, p), own) in want.iter_mut().zip(&mut got).zip(printed(case, fonts)?) {
            icons(e, p, &own.icons);
        }
    }
    let printer = case.prop("printer").map(numbers::<4>).transpose()?;
    out.add("pages", want.len().abs_diff(got.len()) as f64);
    if want.len() != got.len() {
        out.note(|| format!("{} pages, Excel {}", got.len(), want.len()));
    }
    out.in_part |=
        want.iter().any(|p| !p.pictures.is_empty() || p.fills.iter().any(|f| f.0.is_none()) || p.parts.iter().any(|q| q.color.is_none()));
    for (k, (e, p)) in want.iter_mut().zip(&mut got).enumerate() {
        gradients(e, &p.parts);
        let mut d = Diff { page: k + 1, out: &mut *out };
        let mut size_tol = 0.05;
        if abs(e.w - p.w) > 0.011 || abs(e.h - p.h) > 0.011 {
            if let Some(fit) = printer {
                fitted(p, fit, (e.w, e.h), margins(case));
                // the size is a whole number of the printer's dots
                size_tol = 0.12;
            } else {
                d.add("size", 1.0, || format!("is {} x {}, Excel {} x {}", p.w, p.h, e.w, e.h));
            }
        }
        d.runs("", &e.cells, &p.cells, size_tol);
        d.runs("drawing-", &e.drawn, &p.drawn, 0.05);
        d.edges(&e.edges, &p.parts);
        d.fills(&e.fills, &p.parts);
        d.parts(&e.parts, &p.drawn_parts);
        d.pictures(&e.pictures, images.get(k).map_or(&[], Vec::as_slice));
    }
    Ok(())
}

/// `UO_CONF_DUMP=<name>`: the record and what the engine drew.
fn dump(name: &str, record: &str, got: &[pdf::Page], images: &[Vec<PrintedImage>]) {
    use std::fmt::Write as _;
    // at once: the documents run in parallel
    let mut o = String::new();
    let _ = writeln!(o, "--- Excel {name}\n{record}");
    for (k, p) in got.iter().enumerate() {
        let _ = writeln!(o, "--- the engine\npage {} {}", p.w, p.h);
        for (what, runs) in [("", &p.cells), ("d ", &p.drawn)] {
            for r in runs.iter().filter(|r| r.seen) {
                let _ = writeln!(o, "{what}{:.2} {:.2} {:?}\t{:.2} {}", r.base, r.size, r.look, r.x, r.text);
            }
        }
        for (what, parts) in [("e", &p.parts), ("p", &p.drawn_parts)] {
            for q in parts {
                let _ = writeln!(o, "{what} {:?} {:?} {:?}\t{:.2?}", q.color, q.width, q.dash, q.b);
            }
        }
        for i in images.get(k).into_iter().flatten() {
            let _ = writeln!(o, "i {:.2?} {:?}", i.rect, i.px);
        }
    }
    print!("{o}");
}

/// Excel prints an oblique gradient, and one from a rectangle, as a picture of the cell; here one is a shading and the other a
/// picture. Where a cell of ours has a gradient a picture of Excel's as large is its gradient, and no more is told of it than of
/// one that Excel writes in strips: where it is.
fn gradients(page: &mut Page, got: &[Part]) {
    let of_cell = |p: &Picture| {
        let same = |g: &&Part| g.color.is_none() && g.width.is_none() && g.b.iter().zip(&p.rect).all(|(a, b)| abs(a - b) <= FILL_TOL);
        got.iter().any(|g| same(&g))
    };
    let (cells, pictures): (Vec<Picture>, Vec<Picture>) = std::mem::take(&mut page.pictures).into_iter().partition(of_cell);
    page.pictures = pictures;
    page.fills.extend(cells.into_iter().map(|p| (None, p.rect)));
}

/// The icons of the conditional formats are pictures of 24 pixels in Excel and paths here. The pictures that have an icon of ours
/// in their place go, and so do the paths of those icons: what is left over on either side is told as always.
fn icons(page: &mut Page, got: &mut pdf::Page, own: &[Box4]) {
    let near = |a: &Box4, b: &Box4| a.iter().zip(b).all(|(a, b)| abs(a - b) <= IMG_TOL);
    let found: Vec<&Box4> = own.iter().filter(|o| page.pictures.iter().any(|p| p.px == (24, 24) && near(&p.rect, o))).collect();
    page.pictures.retain(|p| p.px != (24, 24) || !found.iter().any(|o| near(&p.rect, o)));
    let inside = |b: &Box4, o: &Box4| b[0] >= o[0] - 0.05 && b[1] >= o[1] - 0.05 && b[2] <= o[2] + 0.05 && b[3] <= o[3] + 0.05;
    got.parts.retain(|q| !found.iter().any(|o| inside(&q.b, o)));
}

/// The margins of the first sheet, the one that a printer has to fit: left, right, top, bottom, header, footer (pt).
fn margins(case: &Case) -> [f64; 6] {
    let sheet = case.package().find(|p| p.name == "xl/worksheets/sheet1.xml");
    let xml = sheet.map(|p| String::from_utf8_lossy(&p.data).into_owned()).unwrap_or_default();
    let own = xml.split_once("<pageMargins ").and_then(|x| x.1.split_once('>')).map_or("", |x| x.0);
    // the defaults of a file without them
    [("left", 0.7), ("right", 0.7), ("top", 0.75), ("bottom", 0.75), ("header", 0.3), ("footer", 0.3)].map(|(name, or)| {
        let v = own.split_once(&format!("{name}=\"")).and_then(|x| x.1.split_once('"'));
        v.and_then(|x| num(x.0).ok()).unwrap_or(or) * INCH
    })
}

/// The page as the printer scaled and moved it on a paper of `w` x `h`.
fn fitted(p: &mut pdf::Page, [sx, sy, ox, oy]: [f64; 4], (w, h): (f64, f64), [left, right, top, bottom, head, foot]: [f64; 6]) {
    // the ends of the band of the headers, here and there
    let (from, to) = ((left, p.w - right), (left * sx + ox, w - right));
    for r in &mut p.cells {
        if r.base >= top && r.base <= p.h - bottom {
            (r.x, r.base) = (r.x * sx + ox, r.base * sy + oy);
        } else {
            r.x = if r.x - from.0 < 2.0 {
                to.0 + (r.x - from.0) * sx
            } else if from.1 - r.end.0 < 2.0 {
                to.1 - (from.1 - r.x) * sx
            } else {
                (to.0 + to.1) / 2.0 + (r.x - (from.0 + from.1) / 2.0) * sx
            };
            r.base = if r.base < top { head + (r.base - head) * sy } else { h - foot - (p.h - foot - r.base) * sy };
        }
        r.size *= sy;
    }
    for r in &mut p.drawn {
        (r.x, r.base, r.size) = (r.x * sx + ox, r.base * sy + oy, r.size * sy);
    }
    for q in p.parts.iter_mut().chain(&mut p.drawn_parts) {
        q.b = [q.b[0] * sx + ox, q.b[1] * sy + oy, q.b[2] * sx + ox, q.b[3] * sy + oy];
        let k = sqrt(sx * sy);
        q.width = q.width.map(|w| w * k);
        q.dash.iter_mut().for_each(|d| *d *= k);
    }
}

/// A distance counts whole up to 20 and by its logarithm from there, so that what is far can still get worse and one alone
/// does not hide the others.
fn grade(d: f64) -> f64 {
    const WHOLE: f64 = 20.0;
    if d <= WHOLE { d } else { WHOLE + 5.0 * log2(d / WHOLE) }
}

/// Pairs of the items of two lists, the nearest ones first; `None` for two that are not of a kind.
fn nearest<A, B>(a: &[A], b: &[B], far: impl Fn(&A, &B) -> Option<f64>) -> Vec<(usize, usize)> {
    let mut all: Vec<(f64, usize, usize)> = Vec::new();
    for (i, x) in a.iter().enumerate() {
        all.extend(b.iter().enumerate().filter_map(|(j, y)| Some((far(x, y)?, i, j))));
    }
    all.sort_by(|x, y| x.0.total_cmp(&y.0).then((x.1, x.2).cmp(&(y.1, y.2))));
    let (mut left, mut right) = (vec![true; a.len()], vec![true; b.len()]);
    all.retain(|&(_, i, j)| {
        let free = left[i] && right[j];
        if free {
            (left[i], right[j]) = (false, false);
        }
        free
    });
    all.into_iter().map(|(_, i, j)| (i, j)).collect()
}

/// How far a colour is from another: 0 to 1; a rounding is nothing.
fn colors(a: Color, b: Color) -> f64 {
    match (a, b) {
        (Some(a), Some(b)) => {
            let d = a.iter().zip(b).map(|(x, y)| x.abs_diff(y)).max().unwrap_or(0);
            if d <= 2 { 0.0 } else { f64::from(d) / 255.0 }
        }
        (a, b) => f64::from(u8::from(a != b)),
    }
}

/// A stretch of an edge: where it is across, its ends, how it looks.
struct Strip {
    across: bool,
    at: f64,
    a: f64,
    b: f64,
    width: f64,
    dashed: bool,
    color: Color,
}

impl Strip {
    fn alike(&self, o: &Strip) -> bool {
        self.dashed == o.dashed && abs(self.width - o.width) <= EDGE_WIDTH && colors(self.color, o.color) == 0.0
    }
}

/// The boxes a stroke of an edge paints: each dash of its own, as Excel's PDF has them.
fn pieces(p: &Part, across: bool, width: f64) -> Vec<Box4> {
    let (from, to) = if across { (p.b[0], p.b[2]) } else { (p.b[1], p.b[3]) };
    let mid = if across { (p.b[1] + p.b[3]) / 2.0 } else { (p.b[0] + p.b[2]) / 2.0 };
    let of = |a: f64, b: f64| {
        if across { [a, mid - width / 2.0, b, mid + width / 2.0] } else { [mid - width / 2.0, a, mid + width / 2.0, b] }
    };
    let period: f64 = p.dash.iter().sum();
    if period < 0.03 {
        return vec![of(from, to)];
    }
    let mut out = Vec::new();
    let mut at = from - uo_jsnum::math::rem(p.phase, period);
    for (i, d) in p.dash.iter().cycle().enumerate() {
        if at >= to {
            break;
        }
        // Excel draws whole dots of its printer (0.12 pt): less than half of one is of the rounding
        if i % 2 == 0 && min(at + d, to) - max(at, from) >= 0.06 {
            out.push(of(max(at, from), min(at + d, to)));
        }
        at += d;
    }
    out
}

/// The edges among the painted parts, the pieces of a line put together, by the rules of the extractor (`paints` and `merge`
/// in `excel-pages.py`): the rest of a dash that is shorter than its line is wide is a piece across, on both sides.
fn strips(parts: &[Part]) -> Vec<Strip> {
    let mut out: Vec<(Strip, u32)> = Vec::new();
    for p in parts {
        let (dx, dy) = (p.b[2] - p.b[0], p.b[3] - p.b[1]);
        let width = p.width.unwrap_or(min(dx, dy));
        if min(dx, dy) > EDGE || width < 0.03 {
            continue;
        }
        for q in if p.width.is_some() { pieces(p, dy <= dx, width) } else { vec![p.b] } {
            let (dx, dy) = (q[2] - q[0], q[3] - q[1]);
            let across = dy <= dx + SQUARE;
            let (at, a, b) = if across { ((q[1] + q[3]) / 2.0, q[0], q[2]) } else { ((q[0] + q[2]) / 2.0, q[1], q[3]) };
            out.push((Strip { across, at, a, b, width: min(dx, dy), dashed: false, color: p.color }, 0));
        }
    }
    out.sort_by(|(a, _), (b, _)| {
        (a.across, round(a.at * 50.0)).partial_cmp(&(b.across, round(b.at * 50.0))).unwrap().then(a.a.total_cmp(&b.a))
    });
    out.dedup_by(|(b, _), (a, gaps)| {
        let one =
            a.across == b.across && abs(a.at - b.at) < 0.05 && b.a - a.b <= GAP && a.color == b.color && abs(a.width - b.width) < 0.05;
        if one {
            *gaps += u32::from(b.a - a.b > 0.3);
            a.b = max(a.b, b.b);
        }
        one
    });
    // more gaps than one, and than one for each 12 pt: Excel draws an edge cell by cell
    let dashed = |s: &Strip, gaps: u32| gaps > 1 && f64::from(gaps) * 12.0 > s.b - s.a;
    out.into_iter().map(|(s, gaps)| Strip { dashed: dashed(&s, gaps), ..s }).collect()
}

/// Takes out the strips that lie whole under another one of their colour: the gridlines of the next page reach the frame.
fn uncovered(mut strips: Vec<Strip>) -> Vec<Strip> {
    let half = |s: &Strip| s.width / 2.0;
    // the record has one decimal
    const ROUND: f64 = 0.11;
    let under = |s: &Strip, by: &Strip| {
        let (a, b) = (by.at - half(by) - ROUND, by.at + half(by) + ROUND);
        s.across != by.across
            && !by.dashed
            && s.color == by.color
            && s.a >= a
            && s.b <= b
            && s.at - half(s) >= by.a - ROUND
            && s.at + half(s) <= by.b + ROUND
    };
    let short: Vec<bool> = strips.iter().map(|s| s.b - s.a <= EDGE && strips.iter().any(|by| under(s, by))).collect();
    let mut short = short.into_iter();
    strips.retain(|_| !short.next().unwrap_or(false));
    strips
}

/// How much of `s` no strip of `by` covers, but for its ends; only the ones that are `alike`.
fn bare(s: &Strip, by: &[Strip], alike: impl Fn(&Strip) -> bool) -> f64 {
    let mut over: Vec<(f64, f64)> = by
        .iter()
        .filter(|o| o.across == s.across && abs(o.at - s.at) <= TOL + EDGE_WIDTH && alike(o))
        .map(|o| (max(o.a - EDGE_END, s.a), min(o.b + EDGE_END, s.b)))
        .filter(|(a, b)| a < b)
        .collect();
    over.sort_by(|a, b| a.0.total_cmp(&b.0));
    let (mut end, mut free) = (s.a, 0.0);
    for (a, b) in over {
        free += max(0.0, a - end);
        end = max(end, b);
    }
    free + max(0.0, s.b - end)
}

/// The parts of the drawings without the fills that change nothing: inside the last fill of their colour (the plot area
/// Excel paints white on a white chart).
fn visible(parts: &[Part]) -> Vec<&Part> {
    let hidden = |p: &Part, by: &Part| {
        let inside = p.b[0] >= by.b[0] - 0.05 && p.b[1] >= by.b[1] - 0.05 && p.b[2] <= by.b[2] + 0.05 && p.b[3] <= by.b[3] + 0.05;
        inside && p.width.is_none()
    };
    let mut out: Vec<&Part> = Vec::new();
    for p in parts {
        let last = out.iter().rev().find(|by| by.width.is_none() && by.color.is_some() && by.color == p.color);
        if !last.is_some_and(|by| hidden(p, by)) {
            out.push(p);
        }
    }
    out
}

struct Diff<'a> {
    page: usize,
    out: &'a mut Outcome,
}

impl Diff<'_> {
    fn add(&mut self, key: &str, by: f64, what: impl FnOnce() -> String) {
        self.out.add(format!("p{}:{key}", self.page), by);
        // a distance that rounds to 0 is none
        if by >= 0.005 {
            let page = self.page;
            self.out.note(|| format!("page {page} {}", what()));
        }
    }

    fn runs(&mut self, of: &str, want: &[Run], got: &[Run], size_tol: f64) {
        // Excel writes some of the texts of a chart that its pane cuts away, and not others: one that is not seen here can be
        // there, and need not
        let cut = !of.is_empty();
        let shown = |r: &&Run| (r.seen || cut) && !uo_jsnum::text::trim(&r.text).is_empty();
        let mut pool: Vec<&Run> = got.iter().filter(shown).collect();
        let far = |q: &Run, w: &Run| {
            let (x, y) = q.away(w);
            x + y
        };
        let same = |q: &Run, w: &Run| uo_jsnum::text::trim_end(&q.text) == uo_jsnum::text::trim_end(&w.text);
        // the ones in place first: a run that moved does not take the place of another
        let mut left = Vec::new();
        let mut pairs = Vec::new();
        for w in want.iter().filter(shown) {
            let near = pool.iter().enumerate().filter(|(_, q)| same(q, w)).min_by(|a, b| far(a.1, w).total_cmp(&far(b.1, w)));
            match near.map(|(i, q)| (i, max(q.away(w).0, q.away(w).1))) {
                Some((i, by)) if by <= TOL => pairs.push((w, pool.swap_remove(i))),
                _ => left.push(w),
            }
        }
        let (mut lost, mut moved, mut farthest, mut font, mut look) = (0, 0.0, 0.0, 0.0, 0.0);
        let (mut first, mut first_moved, mut first_look) = (String::new(), String::new(), String::new());
        for w in left {
            let near = pool.iter().enumerate().filter(|(_, q)| same(q, w)).min_by(|a, b| far(a.1, w).total_cmp(&far(b.1, w)));
            let Some((i, q)) = near else {
                lost += 1;
                if crate::dump() {
                    println!("  no \"{}\" at ({}, {})", w.text, w.x, w.base);
                }
                if first.is_empty() {
                    first = format!("has no \"{}\" at ({}, {})", w.text, w.x, w.base);
                }
                continue;
            };
            let by = far(q, w);
            moved += grade(by);
            farthest = max(farthest, by);
            if crate::dump() {
                println!("  \"{}\" at ({:.2}, {:.2}), Excel ({}, {})", w.text, q.x, q.base, w.x, w.base);
            }
            if first_moved.is_empty() {
                first_moved = format!("\"{}\" at ({:.2}, {:.2}), Excel ({}, {})", w.text, q.x, q.base, w.x, w.base);
            }
            pairs.push((w, pool.swap_remove(i)));
        }
        for (w, q) in pairs {
            let by = abs(q.size - w.size);
            let mut other = colors(w.look.color, q.look.color);
            other += f64::from(u8::from(w.look.bold != q.look.bold)) + f64::from(u8::from(w.look.italic != q.look.italic));
            other += f64::from(u8::from(w.look.turn.abs_diff(q.look.turn) > 1));
            font += if by > size_tol { min(by, 10.0) } else { 0.0 };
            look += other;
            if first_look.is_empty() && (by > size_tol || other > 0.0) {
                first_look = format!("\"{}\" is {} {:?}, Excel {} {:?}", w.text, q.size, q.look, w.size, w.look);
            }
        }
        pool.retain(|q| q.seen);
        self.add(&format!("{of}lost"), f64::from(lost), || first);
        self.add(&format!("{of}extra"), pool.len() as f64, || {
            pool.first().map_or(String::new(), |q| format!("has \"{}\" at ({:.2}, {:.2}), not in Excel", q.text, q.x, q.base))
        });
        self.add(&format!("{of}moved"), moved, || first_moved);
        self.add(&format!("{of}far"), farthest, String::new);
        self.add(&format!("{of}font"), font, || first_look.clone());
        self.add(&format!("{of}look"), look, || first_look.clone());
    }

    fn edges(&mut self, want: &[Edges], got: &[Part]) {
        // with a font no one has, an underline is as long as at least, or as at most
        let sides = |at_most: bool| -> Vec<Part> {
            let side = |p: &Part, i: usize| if at_most == (i < 2) { p.moves[i].0 } else { p.moves[i].1 };
            got.iter().map(|p| Part { b: std::array::from_fn(|i| p.b[i] + side(p, i)), ..p.clone() }).collect()
        };
        let (got, most) = (uncovered(strips(&sides(false))), uncovered(strips(&sides(true))));
        let want = want
            .iter()
            .flat_map(|e| {
                let one = |&at: &f64| Strip { across: e.across, at, a: e.a, b: e.b, width: e.width, dashed: e.dashed, color: e.color };
                e.at.iter().map(one)
            })
            .collect();
        let want = uncovered(want);
        let (mut only, mut look) = (0.0, 0.0);
        let (mut first, mut first_look) = (String::new(), String::new());
        let place = |s: &Strip| {
            format!(
                "a {} edge {:.1} wide at {:.1} from {:.1} to {:.1}",
                ["vertical", "horizontal"][usize::from(s.across)],
                s.width,
                s.at,
                s.a,
                s.b
            )
        };
        for (a, b, who) in [(&want, &most, "not here"), (&got, &want, "not in Excel")] {
            for s in a {
                let free = bare(s, b, |_| true);
                only += free;
                if free > 0.0 && first.is_empty() {
                    first = format!("has {}, {who}", place(s));
                }
                // the edges of Excel: what is over them here has to look the same
                if who == "not here" {
                    let other = bare(s, b, |o| s.alike(o)) - free;
                    look += other;
                    if other > 0.0 && first_look.is_empty() {
                        first_look = format!("has {} dashed {} {:?} in Excel, another here", place(s), s.dashed, s.color);
                    }
                } else {
                    // and none of ours is wider than what Excel has there: a line on top may hide the look of it, not its width
                    let wide = bare(s, b, |o| o.width >= s.width - EDGE_WIDTH) - free;
                    look += wide;
                    if wide > 0.0 && first_look.is_empty() {
                        first_look = format!("has {}, thinner in Excel", place(s));
                    }
                }
            }
        }
        self.add("edges", only / INCH, || first);
        self.add("edge-look", look / INCH, || first_look);
    }

    /// The colour of every place, from the pieces the borders of all the boxes cut the page into.
    fn fills(&mut self, want: &[(Color, Box4)], got: &[Part]) {
        let white = Some([255; 3]);
        let fill = |p: &&Part| p.width.is_none() && min(p.b[2] - p.b[0], p.b[3] - p.b[1]) > EDGE;
        let got: Vec<(Color, Box4)> = got.iter().filter(fill).map(|p| (p.color, p.b)).collect();
        let cuts = |i: usize| {
            let mut v: Vec<f64> = want.iter().chain(&got).flat_map(|(_, b)| [b[i], b[i + 2]]).collect();
            v.sort_by(f64::total_cmp);
            // borders this near are one: a cell edge the two sides round otherwise
            v.dedup_by(|b, a| *b - *a < FILL_TOL);
            v
        };
        let (xs, ys) = (cuts(0), cuts(1));
        let color = |of: &[(Color, Box4)], x: f64, y: f64| {
            of.iter().rev().find(|(_, b)| x > b[0] && x < b[2] && y > b[1] && y < b[3]).map_or(white, |f| f.0)
        };
        let (mut area, mut first) = (0.0, String::new());
        for x in xs.windows(2) {
            for y in ys.windows(2) {
                let (cx, cy) = ((x[0] + x[1]) / 2.0, (y[0] + y[1]) / 2.0);
                let (w, g) = (color(want, cx, cy), color(&got, cx, cy));
                let by = colors(w, g);
                if by > 0.0 {
                    area += by * (x[1] - x[0]) * (y[1] - y[0]);
                    if first.is_empty() {
                        first = format!("is {g:?} at ({cx:.1}, {cy:.1}), Excel {w:?}");
                    }
                }
            }
        }
        self.add("fills", area / (INCH * INCH), || first);
    }

    fn parts(&mut self, want: &[Part], got: &[Part]) {
        let (want, mut got) = (visible(want), visible(got));
        // the record has no hairlines (`HAIRLINE` in `excel-pages.py`)
        got.retain(|p| p.width.is_none_or(|w| w >= 0.15));
        let place = |w: &Part, q: &Part| (0..4).fold(0.0, |m, i| max(m, pdf::outside(w.b[i] - q.b[i], q.moves[i])));
        // other widths and dashes; what is left over by a rounding is none
        let pen = |w: &Part, q: &Part| {
            let by = |a: f64, b: f64| if abs(a - b) > PEN_TOL { grade(abs(a - b)) } else { 0.0 };
            let dash = |p: &Part, i: usize| p.dash.get(i).copied().unwrap_or(0.0);
            let dashes: f64 = (0..w.dash.len().max(q.dash.len())).map(|i| by(dash(w, i), dash(q, i))).sum();
            by(w.width.unwrap_or(0.0), q.width.unwrap_or(0.0)) + dashes
        };
        // a fill is no stroke; another colour is as another place, 100 pt away at most, and of two alike the pen tells
        let far = |w: &&Part, q: &&Part| {
            let of_a_kind = w.width.is_some() == q.width.is_some();
            of_a_kind.then(|| place(w, q) + 100.0 * colors(w.color, q.color) + 0.01 * pen(w, q))
        };
        let pairs = nearest(&want, &got, far);
        let name = |w: &Part| format!("{} {:?} at {:?}", if w.width.is_some() { "a stroke" } else { "a fill" }, w.color, w.b);
        let (mut moved, mut look, mut stroke) = (0.0, 0.0, 0.0);
        let (mut first, mut first_look, mut first_stroke) = (String::new(), String::new(), String::new());
        for &(i, j) in &pairs {
            let (w, q) = (want[i], got[j]);
            let (by, other) = (place(w, q), colors(w.color, q.color));
            if by > PART_TOL {
                moved += grade(by);
                if first.is_empty() {
                    first = format!("has {} {by:.1} pt away", name(w));
                }
            }
            look += other;
            if other > 0.0 && first_look.is_empty() {
                first_look = format!("has {} in {:?}", name(w), q.color);
            }
            let wide = pen(w, q);
            if crate::dump() && (by > PART_TOL || wide > 0.0) {
                println!("  {} {:?} {:.1?}, here {:?} {:.1?}", name(w), w.width, w.dash, q.width, q.b);
            }
            stroke += wide;
            if wide > 0.0 && first_stroke.is_empty() {
                let pen = |p: &Part| format!("{:.2} {:.2?}", p.width.unwrap_or(0.0), p.dash);
                first_stroke = format!("has {} with a pen of {}, Excel {}", name(w), pen(q), pen(w));
            }
        }
        let lost = want.len() + got.len() - 2 * pairs.len();
        if crate::dump() {
            for (i, w) in want.iter().enumerate().filter(|(i, _)| pairs.iter().all(|p| p.0 != *i)) {
                println!("  no {i} {}", name(w));
            }
            for (j, q) in got.iter().enumerate().filter(|(j, _)| pairs.iter().all(|p| p.1 != *j)) {
                println!("  only here {j} {}", name(q));
            }
        }
        self.add("drawing-parts-lost", lost as f64, || {
            let lost = (0..want.len()).find(|i| pairs.iter().all(|p| p.0 != *i)).map(|i| format!("has no {}", name(want[i])));
            let extra = || (0..got.len()).find(|j| pairs.iter().all(|p| p.1 != *j)).map(|j| format!("has {}, not in Excel", name(got[j])));
            lost.or_else(extra).unwrap_or_default()
        });
        self.add("drawing-parts", moved, || first);
        self.add("drawing-parts-look", look, || first_look);
        self.add("drawing-stroke", stroke, || first_stroke);
    }

    fn pictures(&mut self, want: &[Picture], got: &[PrintedImage]) {
        let mut ours: Vec<_> = got.iter().collect();
        let mut left = Vec::new();
        for p in want {
            let b = &p.rect;
            let hit = ours.iter().position(|q| {
                let o = &q.rect;
                if p.px.0 == 0 {
                    // a form is bounded by its content, inside the box of the picture
                    let t = FORM_TOL;
                    q.px == (0, 0) && b[0] >= o[0] - t && b[1] >= o[1] - t && b[2] <= o[2] + t && b[3] <= o[3] + t
                } else {
                    q.px == p.px && o.iter().zip(b).all(|(a, b)| abs(a - b) <= IMG_TOL)
                }
            });
            match hit {
                Some(i) => drop(ours.swap_remove(i)),
                None => left.push(p),
            }
        }
        let sides = |p: &Picture, q: &PrintedImage| p.rect.iter().zip(&q.rect).map(|(a, b)| abs(a - b)).sum::<f64>();
        let pixels = |p: &Picture, q: &PrintedImage| f64::from(p.px.0.abs_diff(q.px.0)) + f64::from(p.px.1.abs_diff(q.px.1));
        let by = |p: &Picture, q: &PrintedImage| grade(sides(p, q)) + grade(pixels(p, q));
        let pairs = nearest(&left, &ours, |p, q| Some(by(p, q)));
        self.add("pictures", (left.len() + ours.len()) as f64, || match (left.first(), ours.first()) {
            (Some(p), _) => format!("has no picture {} x {} at {:?}", p.px.0, p.px.1, p.rect),
            (_, Some(q)) => format!("has a picture {} x {} at {:?}, not in Excel", q.px.0, q.px.1, q.rect),
            _ => String::new(),
        });
        self.add("pictures-by", pairs.iter().map(|&(i, j)| by(left[i], ours[j])).sum(), String::new);
        self.add("pictures-lost", left.len().abs_diff(ours.len()) as f64, String::new);
    }
}
