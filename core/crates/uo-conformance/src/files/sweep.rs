//! Every document of another area through the file operations. What must hold without asking Office:
//!
//! - `open`: the document opens, and nothing panics on the way;
//! - `save`: saved without an edit, every part has the same bytes;
//! - `html`, `md`: the export has the text of the document (taken from its XML);
//! - `odt`, `ods`: so has the OpenDocument file, and (`odt-docx`) the `.docx` the editor saves after opening the `.odt`;
//! - `pdf`: the PDF has the pages of the layout.
//!
//! A distance is `check:group/document`: how many parts, pieces of text or pages are wrong. The text of a text box, of a
//! note and of a table inside another one is counted by itself, since an export that has no place for it loses it in
//! hundreds of documents for one cause: `html:box`, `odt:note`, … is how much of it is lost, in percent (the mean over the
//! documents that have some). One more document with the same loss changes neither the line of another document nor a
//! loss that is whole, and an export that starts to lose the text of one of them makes it grow.
//!
//! The PDF is the slow one: `@ pdf N` prints about one document in N, chosen by its name, so that adding a document does
//! not change which of the others are printed (the areas themselves lay every document out).

use std::collections::{BTreeMap, HashMap};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use uo_docx::DocView;
use uo_docx::export::{ExportDoc, HtmlOptions, ImagesMode, MarkdownOptions};
use uo_docx::session::{FixedEnv, OpenOptions, Session};
use uo_docx_layout::fonts::FontProvider;
use uo_docx_layout::{LayoutEngine, LayoutOptions};
use uo_fonts::hyphen::{HYPHENATION_PATTERN_IDS, HyphenationRegistry};
use uo_opc::Package;
use uo_testkit::corpus::{Case, Library, load};
use uo_xlsx::book::Book;

use super::open;
use super::text::{self, Place};
use crate::Outcome;

#[path = "../../../uo-docx-layout/tests/common/open_fonts.rs"]
mod open_fonts;

#[derive(Default)]
pub struct Sweep {
    fonts: OnceLock<Arc<open_fonts::OpenFonts>>,
}

/// What is wrong with a document: the check, by how much, and the first case of it.
type Wrong = Vec<(&'static str, f64, String)>;

/// How much of the text of a place each check loses, and the documents that have such text.
type Lost = BTreeMap<(&'static str, Place), (f64, f64)>;

/// What was found in a document.
#[derive(Default)]
struct Found {
    wrong: Wrong,
    /// the share (0 to 1) of the text of a place that a check loses
    lost: Vec<(&'static str, Place, f64)>,
}

/// Whether a document is one of the one in `every` that are printed (FNV-1a of `group/name`).
fn chosen(id: &str, every: u64) -> bool {
    let hash = id.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    // the last characters are only in the low bits: mixed again
    let mixed = (hash ^ (hash >> 32)).wrapping_mul(0xff51_afd7_ed55_8ccd);
    (mixed >> 33).is_multiple_of(every.max(1))
}

impl Sweep {
    pub fn check(&self, area: &str, case: &Case) -> Result<Outcome, String> {
        let every = case.prop("pdf").map_or(Ok(1), str::parse::<u64>).map_err(|_| "@ pdf is not a number")?;
        let check: fn(&Sweep, &Case, bool) -> Result<Found, String> = match area {
            "word" => Sweep::word,
            "slides" => Sweep::slides,
            "sheet" => Sweep::sheet,
            _ => return Err(format!("no sweep over {area}")),
        };
        let dir = crate::corpus();
        let lib = Library::open(&dir)?;
        let files: Vec<_> = crate::run::groups(&dir)?.into_iter().filter(|g| g.0 == area).map(|g| g.1).collect();
        let groups = parallel(&files, |f| {
            let group = f.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            // a case of records only has no document
            let document = |c: &Case| c.package().next().is_some() || c.prop("ext").is_some();
            Ok::<_, String>(load(f, &lib)?.into_iter().filter(document).map(|c| (format!("{group}/{}", c.name), c)).collect::<Vec<_>>())
        });
        let mut cases = Vec::new();
        for g in groups {
            cases.extend(g?);
        }
        if cases.is_empty() {
            return Err(format!("nothing to compare: the area {area} has no document"));
        }
        let results = parallel(&cases, |(id, c)| {
            catch_unwind(AssertUnwindSafe(|| check(self, c, chosen(id, every)))).unwrap_or_else(|_| Err("it panics".into()))
        });
        let mut out = Outcome::default();
        let mut lost = Lost::new();
        for ((id, _), r) in cases.iter().zip(results) {
            let failed = |e| Found { wrong: vec![("open", 1.0, e)], ..Found::default() };
            let found = r.unwrap_or_else(failed);
            for (check, place, share) in found.lost {
                let sum = lost.entry((check, place)).or_default();
                *sum = (sum.0 + share, sum.1 + 1.0);
            }
            for (key, by, note) in found.wrong {
                // the keys of expected.tsv have neither spaces nor `=`
                out.add(format!("{key}:{}", id.replace([' ', '='], "_")), by);
                out.note(|| format!("{key} of {id}: {note}"));
            }
        }
        for ((check, place), (sum, documents)) in lost {
            out.add(format!("{check}:{}", format!("{place:?}").to_lowercase()), 100.0 * sum / documents);
        }
        Ok(out)
    }

    fn fonts(&self) -> &Arc<open_fonts::OpenFonts> {
        self.fonts.get_or_init(|| Arc::new(open_fonts::OpenFonts::at(&crate::repo())))
    }

    fn word(&self, case: &Case, print: bool) -> Result<Found, String> {
        let mut wrong = Wrong::new();
        let pkg = open(case.zip())?;
        let doc = uo_docx::read::read_document(&pkg, &Default::default()).map_err(|e| e.to_string())?;
        let mut session =
            Session::open(case.zip(), OpenOptions::default(), Box::new(FixedEnv::default())).map_err(|e| format!("session: {e:?}"))?;
        saved(case, session.save_docx().map_err(|e| e.to_string()), &mut wrong);

        let options = HtmlOptions { images: Some(ImagesMode::Omit), ..HtmlOptions::default() };
        let html = Ok(text::of_html(&uo_docx::export::to_html(&ExportDoc::from_document(&doc), &options)));
        let options = MarkdownOptions { images: Some(ImagesMode::Omit), ..MarkdownOptions::default() };
        let md = uo_docx::export::to_markdown(&ExportDoc::from_document(&doc), &options);
        let md = md.map(|m| text::of_markdown(&m)).map_err(|e| format!("{e:?}"));
        let odt = uo_docx::odf::write_odt(&doc, &Default::default()).map_err(|e| e.to_string());
        let written = odt.clone().and_then(|b| xml_text(b, "content.xml"));
        let read = odt.and_then(|b| text::all_of_word(&super::steps::odt_as_docx(&b)?));
        // what the `.odt` had already lost is not lost again
        let mut lost: Vec<(&'static str, Place, f64)> = Vec::new();
        for (place, pieces) in text::word(&pkg)? {
            let mut already = 0;
            for (key, text) in [("html", &html), ("md", &md), ("odt", &written), ("odt-docx", &read)] {
                let mut now = Wrong::new();
                lacks(key, &pieces, text.clone(), &mut now);
                let mut n = now.first().map_or(0, |x| x.1 as usize);
                match key {
                    "odt" => already = n,
                    "odt-docx" if n <= already => (n, now) = (0, Wrong::new()),
                    _ => {}
                }
                match place {
                    Place::Body => wrong.append(&mut now),
                    _ => lost.push((key, place, n.min(pieces.len()) as f64 / pieces.len() as f64)),
                }
            }
        }

        if print {
            let mut engine = LayoutEngine::with_hyphenation(hyphens());
            let view = DocView::new(&doc);
            let options = LayoutOptions {
                hyphenation_loaded: HYPHENATION_PATTERN_IDS.iter().map(|s| Box::from(*s)).collect(),
                ..LayoutOptions::default()
            };
            let layout = engine.layout(view, &**self.fonts(), &options).map_err(|e| format!("layout: {e:?}"))?;
            let pages: Vec<_> = layout.pages.iter().map(|p| p.page.clone()).collect();
            let nav = layout.navigation(view);
            let pdf = uo_pdf::render_pdf(&pages, &layout.resources, Some(&nav), &Default::default()).map_err(|e| e.to_string());
            printed(pages.len(), pdf, &mut wrong);
        }
        Ok(Found { wrong, lost })
    }

    fn slides(&self, case: &Case, print: bool) -> Result<Found, String> {
        let mut wrong = Wrong::new();
        let pkg = as_ooxml(case)?;
        let mut deck = open_deck(case)?;
        if case.package().next().is_some() {
            saved(case, deck.save().map_err(|e| e.to_string()), &mut wrong);
        }
        let want = text::slides(&pkg)?;
        let options = uo_pptx::export::HtmlOptions { images: uo_pptx::export::Images::Omit, full_document: false };
        let html = uo_pptx::export::html(&mut deck, &options).map_err(|e| e.to_string());
        lacks("html", &want, html.map(|h| text::of_html(&h)), &mut wrong);
        let md = uo_pptx::export::markdown(&mut deck, &Default::default()).map_err(|e| e.to_string());
        lacks("md", &want, md.map(|m| text::of_markdown(&m)), &mut wrong);
        if print {
            let mut shown = 0;
            for s in super::deck::slides(&pkg)? {
                let hidden = super::book::part(&pkg, &s)?.is_some_and(|d| matches!(d.root().attr("show"), Some("0" | "false")));
                shown += usize::from(!hidden);
            }
            let fonts = Faces { fonts: Arc::clone(self.fonts()), parsed: Mutex::default() };
            match uo_pptx::pdf(&mut deck, &uo_pptx::pdf::PdfOptions::new(&fonts)) {
                Err(uo_pptx::pdf::PdfFail::NoVisibleSlides) if shown == 0 => {}
                pdf => {
                    let failed = pdf.as_ref().map_or(0, |p| p.report.failed_slides.len());
                    if failed > 0 {
                        wrong.push(("pdf-blank", failed as f64, "slides that could not be drawn".into()));
                    }
                    printed(shown, pdf.map(|p| p.bytes).map_err(|e| format!("{e:?}")), &mut wrong);
                }
            }
        }
        Ok(Found { wrong, ..Found::default() })
    }

    fn sheet(&self, case: &Case, print: bool) -> Result<Found, String> {
        let mut wrong = Wrong::new();
        let bytes = file(case)?;
        let binary = uo_xlsx::xls::is_xls_bytes(&bytes);
        let pkg = as_ooxml(case)?;
        let read = || uo_xlsx::export::open(&bytes, Default::default(), Default::default()).map_err(|e| e.to_string());
        let mut book: Book = read()?;
        if !binary {
            let file = uo_xlsx::save::save(&mut book, &Default::default()).map(|s| s.bytes).map_err(|e| e.to_string());
            saved(case, file, &mut wrong);
            book = read()?;
        }
        let want = text::sheets(&pkg)?;
        let html = uo_xlsx::export::to_html(&mut book, &Default::default()).map_err(|e| e.to_string());
        lacks("html", &want, html.map(|h| text::of_html(&h)), &mut wrong);
        let md = uo_xlsx::export::to_markdown(&mut book, &Default::default()).map_err(|e| e.to_string());
        lacks("md", &want, md.map(|m| text::of_markdown(&m)), &mut wrong);
        let ods = uo_xlsx::export::to_ods(&mut book, &Default::default()).map_err(|e| e.to_string());
        let ods =
            ods.and_then(open).and_then(|p| Ok(p.part_text("content.xml").map_err(|e| e.to_string())?.unwrap_or_default().into_owned()));
        lacks("ods", &want, ods.map(|x| text::of_html(&x)), &mut wrong);
        if print {
            let options = uo_xlsx::export::PdfOptions { fonts: self.printer_fonts(), ..Default::default() };
            let pages = uo_xlsx::export::printed_pages(&mut book, &options).map_err(|e| e.to_string());
            let pdf = uo_xlsx::export::to_pdf(&mut book, &options).map_err(|e| e.to_string());
            match pages {
                Ok(p) => printed(p.len(), pdf, &mut wrong),
                Err(e) => wrong.push(("pdf", 1.0, e)),
            }
        }
        Ok(Found { wrong, ..Found::default() })
    }

    /// The open fonts for the families of a workbook.
    fn printer_fonts(&self) -> Vec<uo_xlsx::export::PdfFont> {
        let mut out = Vec::new();
        for family in ["calibri", "arial", "times new roman", "cambria", "courier new"] {
            for (bold, italic) in [(false, false), (true, false), (false, true), (true, true)] {
                if let Some(f) = self.fonts().face(family, bold, italic) {
                    out.push(uo_xlsx::export::PdfFont { bytes: Arc::clone(f.bytes()), bold, italic, name: None });
                }
            }
        }
        out
    }
}

/// The letters and digits of a part of a zip.
fn xml_text(bytes: Vec<u8>, name: &str) -> Result<String, String> {
    let pkg = open(bytes)?;
    Ok(text::of_html(&pkg.part_text(name).map_err(|e| e.to_string())?.ok_or_else(|| format!("no {name}"))?))
}

fn open_deck(case: &Case) -> Result<uo_pptx::Deck, String> {
    let bytes = file(case)?;
    let deck = if uo_pptx::ppt::is_cfb(&bytes) {
        uo_pptx::ppt::convert(&bytes).and_then(|p| uo_pptx::Deck::from_parts(p, Default::default()))
    } else {
        uo_pptx::Deck::open(&bytes, Default::default())
    };
    deck.map_err(|e| e.to_string())
}

/// The file of a case: its parts, or the sample of the repository it names (`@ file`).
fn file(case: &Case) -> Result<Vec<u8>, String> {
    match case.prop("file") {
        Some(f) if case.package().next().is_none() => std::fs::read(crate::repo().join(f)).map_err(|e| format!("{f}: {e}")),
        _ => crate::pack::bytes(case),
    }
}

/// The package of a document, converted when it is a binary one.
fn as_ooxml(case: &Case) -> Result<Package, String> {
    let bytes = file(case)?;
    match case.prop("ext") {
        Some("ppt") => super::from_ppt(&bytes),
        Some("xls") => super::from_xls(&bytes),
        _ => open(bytes),
    }
}

/// The parts of `file` that are not the ones of the document, byte for byte.
fn saved(case: &Case, file: Result<Vec<u8>, String>, wrong: &mut Wrong) {
    let pkg = match file.and_then(open) {
        Ok(p) => p,
        Err(e) => return wrong.push(("save", 1.0, e)),
    };
    let was: HashMap<&str, &[u8]> = case.package().map(|p| (p.name.as_str(), &*p.data)).collect();
    let mut off: Vec<String> = Vec::new();
    for n in pkg.part_names() {
        match (was.get(n), pkg.part(n)) {
            (None, _) => off.push(format!("{n} is new")),
            (Some(a), Ok(Some(b))) if *a == b => {}
            (Some(a), Ok(Some(b))) if grown(a, b) => {}
            _ => off.push(format!("{n} changed")),
        }
    }
    off.extend(was.keys().filter(|n| !pkg.contains(n)).map(|n| format!("{n} is gone")));
    off.sort();
    if !off.is_empty() {
        wrong.push(("save", off.len() as f64, off.join(", ")));
    }
}

/// Whether `new` is `old` with more namespaces declared in its root: the editor declares the ones its drawings use when it
/// writes the body.
fn grown(old: &[u8], new: &[u8]) -> bool {
    let (Ok(old), Ok(new)) = (std::str::from_utf8(old), std::str::from_utf8(new)) else { return false };
    let same = old.bytes().zip(new.bytes()).take_while(|(a, b)| a == b).count();
    let Some(more) = new.len().checked_sub(old.len()).and_then(|n| new.get(same..same + n)) else { return false };
    let mut rest = more;
    while let Some((_, r)) = rest.strip_prefix(" xmlns:").and_then(|r| r.split_once("=\"")) {
        rest = r.split_once('"').map_or("", |r| r.1);
    }
    rest.is_empty() && old.get(same..) == new.get(same + more.len()..)
}

/// The pieces of text an export lacks.
fn lacks(key: &'static str, want: &[String], text: Result<String, String>, wrong: &mut Wrong) {
    match text {
        Ok(t) => {
            let m = text::missing(want, &t);
            if let Some(first) = m.first() {
                wrong.push((key, m.len() as f64, format!("no \"{}\"", first.chars().take(80).collect::<String>())));
            }
        }
        Err(e) => wrong.push((key, want.len().max(1) as f64, e)),
    }
}

/// The pages of the PDF against the ones expected.
fn printed(pages: usize, pdf: Result<Vec<u8>, String>, wrong: &mut Wrong) {
    match pdf {
        Ok(b) => {
            let n = page_count(&b);
            if n != pages {
                wrong.push(("pdf", n.abs_diff(pages) as f64, format!("{pages} pages laid out, {n} in the PDF")));
            }
        }
        Err(e) => wrong.push(("pdf", pages.max(1) as f64, e)),
    }
}

/// `/Type /Page` objects (not `/Pages`).
fn page_count(pdf: &[u8]) -> usize {
    let key = b"/Type /Page";
    pdf.windows(key.len() + 1).filter(|w| w.starts_with(key) && !w[key.len()].is_ascii_alphabetic()).count()
}

fn hyphens() -> Arc<HyphenationRegistry> {
    static REGISTRY: OnceLock<Arc<HyphenationRegistry>> = OnceLock::new();
    let read = || {
        let mut all = HyphenationRegistry::new();
        for p in HYPHENATION_PATTERN_IDS.iter().filter_map(|id| uo_fonts::embedded_patterns(id)) {
            all.register(&p);
        }
        Arc::new(all)
    };
    Arc::clone(REGISTRY.get_or_init(read))
}

/// The faces by family, bold and italic.
type Parsed = HashMap<(String, bool, bool), Option<Arc<uo_fonts::Face>>>;

/// The open fonts as the Slides PDF asks for them.
struct Faces {
    fonts: Arc<open_fonts::OpenFonts>,
    parsed: Mutex<Parsed>,
}

impl uo_pptx::pdf::FontSource for Faces {
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<uo_fonts::Face>> {
        let mut parsed = self.parsed.lock().ok()?;
        let parse = || {
            let a = self.fonts.face(family, bold, italic)?;
            uo_fonts::Face::parse(Arc::clone(a.bytes()), &uo_fonts::FontLimits::NATIVE).ok().map(Arc::new)
        };
        parsed.entry((family.to_lowercase(), bold, italic)).or_insert_with(parse).clone()
    }
}

/// `f` over `items` on every core, in order.
fn parallel<T: Sync, R: Send>(items: &[T], f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = AtomicUsize::new(0);
    let done: Vec<Mutex<Option<R>>> = items.iter().map(|_| Mutex::new(None)).collect();
    let work = || {
        while let Some((i, x)) = Some(next.fetch_add(1, Ordering::Relaxed)).and_then(|i| Some((i, items.get(i)?))) {
            let r = f(x);
            *done[i].lock().expect("no panic holds it") = Some(r);
        }
    };
    let threads = std::thread::available_parallelism().map_or(4, usize::from).min(16);
    std::thread::scope(|s| {
        for _ in 0..threads {
            std::thread::Builder::new().stack_size(16 << 20).spawn_scoped(s, work).expect("a thread");
        }
    });
    done.into_iter().map(|m| m.into_inner().ok().flatten().expect("every item was run")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_document_is_printed_or_not_by_its_name() {
        let n = (0..4000).filter(|i| chosen(&format!("group/document-{i}"), 4)).count();
        assert!((900..1100).contains(&n), "{n}");
        assert!((0..50).all(|i| chosen(&format!("x/{i}"), 1)));
    }
}
