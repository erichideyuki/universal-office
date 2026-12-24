//! Word: the layout of each document against the lines, pages, boxes and rules of Word's own PDF, and the results Word
//! itself gives ([`records`]).
//!
//! Compared of a document with Word's PDF (`!office`, [`office`]): the pages and their size; of each line of text its place,
//! its end, its characters, its largest font size and, in the records that have them (`look`), the colour and the bold and
//! the italic of each character ([`lines`]); the pictures, shapes, fills and rules ([`boxes`]). The distances:
//!
//! - `pages`, `size`: how many pages more or less, and of another size
//! - `lines`, `extra`, `moved`: Word's lines we do not have, ours Word does not have, and the pages between the two of one
//! - `dy`, `dx`, `end`, `font-size`: the largest distance (pt) of a baseline, a start, an end and a size; with more than one
//!   line beyond the tolerance also how many (`-n`) and their sum (`-sum`, up to 100 pt each)
//! - `rotated`, `rotated-by`: the same of the rotated lines; `leaders`: lines with another number of leader characters
//! - `style`: characters bold or italic on one side only; `colour`: characters of another colour, 1 to 2 each
//! - `boxes`, `lost`: our pictures and shapes that are not Word's, and Word's that are not ours; `fills`, `rules`: of both
//!   sides; 1 to 6 each, by how far the nearest one is. `paint`: those in the same place painted in another way. What is on
//!   a page that only one side has counts too
//!
//! Not compared: the names of the fonts, the order of the PDF, the pixels of the pictures, what a metafile paints (its place
//! and size are), what the emboss, imprint, shadow, glow and reflection of a text look like, the length of the dashes, and
//! the links. A record without `look` says nothing about colour, bold, italic and dashes: its case counts as compared in
//! part.
//!
//! The fonts are the repository's open ones; Calibri, Cambria, Arial, Times New Roman, Courier New and the symbol fonts are
//! laid out with their metric twins, so the lines break as Word broke them; the end of a line is the ink of the Microsoft
//! font (`word/ink.txt`). The properties of a case:
//!
//! - `now`: the clock of the export (Unix ms; DATE and TIME fields)
//! - `revisions all`: the view with every mark of the revisions
//! - `lang`: the language of the document (`!fields`)
//! - `needs-font A, B`: Word drew it with fonts whose widths no open one has. The case counts as compared in part, and is
//!   laid out three times, with those fonts as Liberation Sans (or the twin, for a script the twin does not have), as a
//!   narrower and lower one, and as a wider and higher one. What the three agree on is Word's too; a number they do not agree
//!   on has to be between theirs. So: the number of pages; the page sizes, each run of equal ones once; the text of the whole
//!   document as one sequence, wherever its lines and pages break, with its looks (`sequence`, `style`, `colour`), without
//!   the hyphens; the lines of the headers and the footers, each once (`margins`; not their size nor their look); the size of
//!   each line; the start and the baseline of the lines that no font moves (`starts`, `dy`); the pictures and shapes by their
//!   size, not their place; the fills and the rules (borders, underlines, strikes) by their number and colour, not their
//!   place nor their thickness; of `!order` and `!edges` the lines, the neighbours and the ends that the layouts agree on.
//!   Not `!raise` nor `!glyphs`, the place of the rotated text, or where a line ends. `UO_CONF_INSTALLED=1` compares
//!   everything with this machine's fonts.
//! - `why`: the known cause of a distance
//!
//! `UO_CONF_DUMP=<name>` prints Word's lines and objects and ours of a document, and our fonts.

use std::sync::Arc;

use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document, read_embedded_fonts};
use uo_docx::view::FieldScope;
use uo_docx_layout::fonts::EmbeddedFontProvider;
use uo_docx_layout::options::{Clock, ContinuousKind, ContinuousView, RevisionMode, RevisionView, TimeZoneRule, ViewTransform};
use uo_docx_layout::{Layout, LayoutEngine, LayoutOptions};
use uo_fonts::hyphen::{HYPHENATION_PATTERN_IDS, HyphenationRegistry};
use uo_fonts::registry::{FaceCache, FontProvider};
use uo_testkit::corpus::Case;

use crate::{Outcome, office};

mod boxes;
mod fonts;
mod lines;
mod records;

/// The baseline of a line is Word's within this (pt): Word's PDF rounds to 1/100 in.
const DY: f64 = 0.3;
/// The start of a line is Word's within this (pt).
const DX: f64 = 0.6;
/// The end of a line, the ink of its last character, is Word's within this (pt).
const END: f64 = 1.0;
/// The font size of a line is Word's within this (pt): Word's PDF has it in steps of 0.12.
const SIZE: f64 = 0.25;
/// A colour is Word's within this (of 255 a channel): a tint is rounded.
const TINT: u8 = 2;

pub struct Word {
    fonts: Arc<fonts::TwinFonts>,
    hyphens: Arc<HyphenationRegistry>,
}

impl Word {
    #[must_use]
    pub fn new() -> Word {
        Word { fonts: Arc::new(fonts::TwinFonts::at(&crate::repo())), hyphens: hyphens() }
    }

    /// The document of `case` against its records.
    pub fn check(&self, case: &Case) -> Result<Outcome, String> {
        let mut out = Outcome::default();
        // Word's answers that are of no document
        let (words, tints) = (case.record("numwords"), case.record("tint"));
        words.map_or(Ok(()), |r| records::numwords(r, &mut out))?;
        tints.map_or(Ok(()), |r| records::tint(r, &mut out))?;
        if case.package().next().is_none() && case.record("raw").is_none() {
            return if words.or(tints).is_some() { Ok(out) } else { Err("neither a document nor an answer".into()) };
        }
        let pkg = uo_opc::Package::open_owned(case.zip(), &Default::default(), &Default::default()).map_err(|e| e.to_string())?;
        // read as the editor does: only so the references see the bookmarks no field names
        let doc = read_document(&pkg, &ReadOptions { sources: true, ..ReadOptions::default() }).map_err(|e| e.to_string())?;
        let now_ms = case.prop("now").map_or(Ok(1_768_478_400_000.0), str::parse).map_err(|_| "@ now is not a number")?;
        let options = LayoutOptions {
            clock: Clock { now_ms, tz: TimeZoneRule::Fixed { offset_min: 0 } },
            revisions: (case.prop("revisions") == Some("all")).then(|| RevisionView { mode: RevisionMode::All, ..RevisionView::default() }),
            collect_fields: case.record("fields").map(|_| FieldScope::All),
            hyphenation_loaded: HYPHENATION_PATTERN_IDS.iter().map(|s| Box::<str>::from(*s)).collect(),
            ..LayoutOptions::default()
        };
        let installed = installed();
        let no_font = !installed && case.prop("needs-font").is_some();
        let missing = case.prop("needs-font").filter(|_| no_font).map(|f| (f, characters(case)));
        let host = match (case.record("covers"), &missing) {
            (Some(r), _) if !installed => fonts::covering(&self.fonts, r)?,
            (_, Some((missing, chars))) => fonts::scaled(&self.fonts, missing, chars, [1.0, 1.0])?,
            _ => self.host(),
        };
        let own = read_embedded_fonts(&pkg).unwrap_or_default();
        let embedded = |host| EmbeddedFontProvider::wrap(host, &own, &FaceCache::shared(), None);
        let fonts = embedded(host);
        let mut engine = LayoutEngine::with_hyphenation(Arc::clone(&self.hyphens));
        let layout = engine.layout(DocView::new(&doc), &*fonts, &options).map_err(|e| format!("{e:?}"))?.clone();
        // the missing fonts as two others, narrower and wider than any: what does not change with them is not of the font
        let mut others = Vec::new();
        if let Some((missing, chars)) = &missing {
            for size in [[0.75, 0.8], [1.45, 1.45]] {
                let fonts = embedded(fonts::scaled(&self.fonts, missing, chars, size)?);
                others.push(engine.layout(DocView::new(&doc), &*fonts, &options).map_err(|e| format!("{e:?}"))?.clone());
            }
        }
        let layouts: Vec<&Layout> = std::iter::once(&layout).chain(&others).collect();
        out.in_part = no_font || case.record("office").is_some_and(|r| !office::has_looks(r));
        let mut answers = 0;
        // an answer counts only when it is compared: what a missing font changes is not
        let mut answer = |name: &str| {
            let compared = !(no_font && matches!(name, "raise" | "glyphs"));
            case.record(name).filter(|_| compared).inspect(|_| answers += 1)
        };
        if let Some(r) = answer("office") {
            pdf(case, r, &layouts, &mut out)?;
        }
        if let Some(r) = answer("fields") {
            records::fields(r, &layout, case.prop("lang").unwrap_or("pt-BR"), &mut out);
        }
        if let Some(r) = answer("faces") {
            records::faces(r, &layout, &mut out)?;
        }
        if let Some(r) = answer("heights") {
            records::heights(r, &layout, &mut out)?;
        }
        if let Some(r) = answer("order") {
            if no_font { records::order_free(r, &layouts, &mut out) } else { records::order(r, &layout, &mut out) }
        }
        if let Some(r) = answer("raise") {
            records::raise(r, &layout, &mut out);
        }
        if let Some(r) = answer("edges") {
            records::edges(r, &layouts, &mut out)?;
        }
        if let Some(r) = answer("list") {
            records::list(r, &lines::ours(&layout, false), &mut out);
        }
        if let Some(r) = answer("glyphs") {
            records::glyphs(r, &lines::ours(&layout, false), &mut out)?;
        }
        // the text of Word's Web view in the window of the measurement: 1007 px, 38 px from its left; 32 px in the others
        const MARGIN: f64 = 600.0;
        for (name, kind, width_tw, left) in [
            ("web", ContinuousKind::Web, 15105.0 + 2.0 * MARGIN, 38.0),
            ("draft", ContinuousKind::Draft, 0.0, 32.0),
            ("outline", ContinuousKind::Outline, 0.0, 32.0),
        ] {
            let Some(r) = answer(name) else { continue };
            let view = ViewTransform::Continuous(ContinuousView { kind, width_tw, margin_tw: MARGIN, ts_strict: false });
            let options = LayoutOptions { view, ..options.clone() };
            let layout = engine.layout(DocView::new(&doc), &*fonts, &options).map_err(|e| format!("{e:?}"))?;
            records::view(r, layout, left, MARGIN, &mut out)?;
        }
        if answers == 0 { Err("nothing to compare: no answer of Word that this run can check".into()) } else { Ok(out) }
    }

    fn host(&self) -> Arc<dyn FontProvider> {
        if installed() { fonts::installed() } else { self.fonts.provider() }
    }
}

/// The characters of the XML of a document.
fn characters(case: &Case) -> std::collections::BTreeSet<char> {
    let xml = case.package().filter(|p| p.name.ends_with(".xml"));
    xml.flat_map(|p| String::from_utf8_lossy(&p.data).chars().collect::<Vec<_>>()).filter(|c| !c.is_control()).collect()
}

/// Every embedded hyphenation pattern set.
fn hyphens() -> Arc<HyphenationRegistry> {
    let mut all = HyphenationRegistry::new();
    for p in HYPHENATION_PATTERN_IDS.iter().filter_map(|id| uo_fonts::embedded_patterns(id)) {
        all.register(&p);
    }
    Arc::new(all)
}

/// A developer's check with the fonts of this machine; its distances are not those of `expected.tsv`.
fn installed() -> bool {
    std::env::var_os("UO_CONF_INSTALLED").is_some()
}

/// How far `n` is from the numbers of `of`: 0 between the smallest and the largest.
fn outside(n: usize, of: &[usize]) -> usize {
    let (low, high) = (of.iter().min().copied().unwrap_or(0), of.iter().max().copied().unwrap_or(0));
    low.saturating_sub(n) + n.saturating_sub(high)
}

/// The layout against Word's PDF; `layouts`: more than one when the fonts are missing.
fn pdf(case: &Case, record: &str, layouts: &[&Layout], out: &mut Outcome) -> Result<(), String> {
    let pages = office::parse(record)?;
    let split = pages.iter().any(|p| !p.rotated.is_empty());
    let ours: Vec<Vec<lines::Page>> = layouts.iter().map(|l| lines::ours(l, split)).collect();
    if std::env::var("UO_CONF_DUMP").is_ok_and(|n| n == case.name) {
        lines::dump(&lines::words(pages.clone()), &ours[0]);
        boxes::dump(&pages, layouts[0]);
        fonts::dump(layouts[0]);
    }
    out.add("pages", outside(pages.len(), &ours.iter().map(Vec::len).collect::<Vec<_>>()) as f64);
    let free = layouts.len() > 1;
    let b = if free { boxes::compare_free(&pages, layouts) } else { boxes::compare(&pages, layouts[0]) };
    let word = lines::words(pages);
    let mut d = lines::Diff::default();
    let note = if free {
        let f = lines::compare_free(&word, &ours, &mut d);
        out.add("sequence", f.sequence as f64);
        out.add("margins", f.margins as f64);
        for (key, by) in [("font-size", d.size), ("starts", f.starts), ("dy", f.dy)] {
            by.record(key, out);
        }
        d.note.take()
    } else {
        d = lines::compare(&word, &ours[0]);
        let (off, far, rotated) = lines::compare_rotated(&word, &ours[0], &mut d);
        for (key, n) in [("lines", d.missing), ("extra", d.extra), ("moved", d.moved), ("leaders", d.leaders)] {
            out.add(key, n as f64);
        }
        for (key, by) in [("dy", d.dy), ("dx", d.dx), ("end", d.end), ("font-size", d.size), ("rotated-by", far)] {
            by.record(key, out);
        }
        out.add("rotated", off as f64);
        d.note.take().or(rotated)
    };
    out.add("style", d.style as f64);
    out.add("colour", d.colour);
    out.add("size", b.sizes as f64);
    out.in_part |= b.unseen;
    for (key, by) in [("boxes", b.boxes), ("lost", b.lost), ("fills", b.fills), ("rules", b.rules), ("paint", b.paint)] {
        out.add(key, by);
    }
    if !out.equal() {
        out.note(|| note.or(b.note).unwrap_or_default());
    }
    Ok(())
}

impl Default for Word {
    fn default() -> Self {
        Word::new()
    }
}
