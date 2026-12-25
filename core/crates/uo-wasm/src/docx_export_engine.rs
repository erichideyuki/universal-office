//! The safe core of the Write exporters module (`src/docx_export.rs` wraps it in the wasm exports; module documentation there):
//! the in-memory font index, the opened document and its exports. It reaches the shared read and layout path as
//! `super::pipeline` (`uo-ffi`'s `pipeline.rs`), so the fuzz target `docx_export` (`core/fuzz/src/docx_export.rs`) compiles this
//! same file over `uo_ffi::pipeline` (uo-wasm and uo-ffi cannot be linked into one binary: both export the C ABI's symbols).

use std::sync::{Arc, Mutex, PoisonError};

use uo_docx::DocView;
use uo_docx::DocxError;
use uo_docx::DocxLimits;
use uo_docx::export::{ExportDoc, ExportError, HtmlOptions, ImagesMode, MarkdownOptions};
use uo_docx::read::ReadOptions;
use uo_docx_layout::LayoutOptions;
use uo_docx_layout::fonts::FontProvider;
use uo_docx_layout::options::{Clock, TimeZoneRule};
use uo_fonts::FontLimits;
use uo_fonts::hyphen::HyphenationRegistry;
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{FaceCache, FaceSource, FontBudget, FontRegistry, SourceFace};
use uo_jsnum::text::to_lowercase;

use super::pipeline::{self, JobError, LayoutJob, Opened, Trust, code};

/// Status: accepted.
const OK: i32 = 0;
/// Status: not a Word document, a damaged or malformed part.
pub const FORMAT: i32 = 3;
/// Status: a bad argument.
pub const BAD_ARG: i32 = 5;
/// Status: a limit.
pub const LIMIT: i32 = 7;
/// Status: a list level the TS refuses (Markdown).
pub const LIST_LEVEL: i32 = 9;
/// Status: an internal error of the layout or the PDF writer.
pub const INTERNAL: i32 = 12;
/// Status: the PDF found no font.
pub const NO_FONT: i32 = 13;

/// `format`: Markdown (GitHub Flavored).
pub const EXPORT_MARKDOWN: u32 = 0;
/// `format`: HTML.
pub const EXPORT_HTML: u32 = 1;
/// `format`: PDF (needs fonts).
pub const EXPORT_PDF: u32 = 2;

/// Run flag: leave the pictures out (`images: 'omit'`).
pub const RUN_OMIT_IMAGES: u32 = 1;
/// Run flag: HTML as a fragment (`fullDocument: false`).
pub const RUN_FRAGMENT: u32 = 2;
/// Run flag: PDF streams uncompressed.
pub const RUN_UNCOMPRESSED: u32 = 4;
/// Run flag: the title is given.
pub const RUN_TITLE: u32 = 8;
/// Markdown and HTML with the losses of the frozen TS (`HtmlOptions::ts_losses`), for the replay of its capture.
pub const RUN_TS_LOSSES: u32 = 16;

/// Open flag: trusted input.
pub const OPEN_TRUSTED: u32 = 1;

/// Font flag: bold.
pub const FONT_BOLD: u32 = 1;
/// Font flag: italic.
pub const FONT_ITALIC: u32 = 2;
/// Font flag: the style read from the font.
pub const FONT_STYLE_FROM_FILE: u32 = 4;

/// Fonts one handle takes at most (the Sheet and Slides export modules' bound).
pub const MAX_FONTS: usize = 64;
/// Distinct missing families one PDF run remembers.
pub const MAX_MISSING: usize = 256;

/// Untrusted documents: bytes of one inflated part and of all of them (the server path's caps, `uo-ffi` `server.rs`).
const UNTRUSTED_PART_BYTES: u64 = 256 << 20;
const UNTRUSTED_TOTAL_BYTES: u64 = 512 << 20;

/// One given face.
#[derive(Clone)]
struct HostFace {
    family: String,
    lower: String,
    bold: bool,
    italic: bool,
    weight: u16,
    bytes: Arc<[u8]>,
    alias: String,
}

/// The faces given to a handle as a [`FaceSource`]: the pick of `SystemFontIndex` (lower-cased family, the lowest score of
/// bold/italic mismatch and weight distance, the first on a tie) over the given list; the families asked for and not found
/// are noted.
pub struct HostFonts {
    faces: Vec<HostFace>,
    cache: Arc<FaceCache>,
    misses: Mutex<Vec<String>>,
}

impl HostFonts {
    fn note_miss(&self, family: &str) {
        let mut m = self.misses.lock().unwrap_or_else(PoisonError::into_inner);
        if m.len() < MAX_MISSING && !m.iter().any(|x| x == family) {
            m.push(family.to_owned());
        }
    }

    fn take_misses(&self) -> Vec<String> {
        std::mem::take(&mut *self.misses.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

impl FaceSource for HostFonts {
    fn pick(&self, family: &str, bold: bool, italic: bool) -> Option<SourceFace> {
        let lower = to_lowercase(family);
        let target: u16 = if bold { 700 } else { 400 };
        let score = |f: &HostFace| -> f64 {
            let flags = u32::from(f.bold != bold) * 4 + u32::from(f.italic != italic) * 2;
            f64::from(flags) + f64::from(f.weight.abs_diff(target)) / 1000.0
        };
        let mut best: Option<(&HostFace, f64)> = None;
        for f in self.faces.iter().filter(|f| f.lower == lower) {
            let s = score(f);
            if best.is_none_or(|(_, b)| s < b) {
                best = Some((f, s));
            }
        }
        let Some((best, _)) = best else {
            self.note_miss(family);
            return None;
        };
        let face = self.cache.get_or_load(&best.alias, || Some(best.bytes.to_vec()))?;
        Some(SourceFace {
            key: format!("{}|{}{}|{}", best.family, if best.bold { "b" } else { "" }, if best.italic { "i" } else { "" }, best.alias),
            family: best.family.clone(),
            face,
            synth_bold: bold && !best.bold,
            synth_italic: italic && !best.italic,
        })
    }
}

/// An opened document, its PDF fonts and hyphenation patterns.
pub struct UoDocxExport {
    opened: Opened,
    trusted: bool,
    faces: Vec<HostFace>,
    cache: Arc<FaceCache>,
    hyphenation: Arc<HyphenationRegistry>,
    missing: Vec<String>,
    serial: u32,
    /// the PDF being written page by page (gate W5: `pdf_begin`, `pdf_step`, `pdf_finish`)
    steps: Option<Box<PdfSteps>>,
}

/// A PDF of the handle written page by page: the laid-out pages, their resources and navigation, and the render.
struct PdfSteps {
    layout: uo_docx_layout::Layout,
    pages: Vec<uo_render::Page>,
    navigation: uo_render::Navigation,
    render: uo_pdf::PdfRender<Vec<u8>>,
}

fn new_cache() -> Arc<FaceCache> {
    Arc::new(FaceCache::new(FontBudget::WASM_DESKTOP, FontLimits::DEFAULT))
}

/// The read limits of a trust level (`uo-ffi` `server.rs` `read_limits`).
fn read_limits(trusted: bool) -> DocxLimits {
    let d = DocxLimits::DEFAULT;
    if trusted {
        return d;
    }
    DocxLimits {
        package: uo_opc::Limits {
            max_xml_part_bytes: d.package.max_xml_part_bytes.min(UNTRUSTED_PART_BYTES),
            max_binary_part_bytes: d.package.max_binary_part_bytes.min(UNTRUSTED_PART_BYTES),
            max_total_bytes: d.package.max_total_bytes.min(UNTRUSTED_TOTAL_BYTES),
            ..d.package.clone()
        },
        ..d
    }
}

/// The module status of a pipeline error.
fn job_status(e: &JobError) -> i32 {
    match e.code() {
        code::LIMIT_EXCEEDED | code::OVERFLOW => LIMIT,
        code::NO_FONT => NO_FONT,
        code::ARGUMENT | code::ARGUMENT_OUT_OF_RANGE => BAD_ARG,
        code::INVALID_DATA | code::XML | code::FORMAT | code::JSON => FORMAT,
        _ => INTERNAL,
    }
}

fn export_status(e: &ExportError) -> i32 {
    match e {
        ExportError::InvalidListLevel => LIST_LEVEL,
        ExportError::ListLevelLimit | ExportError::OutputLimit => LIMIT,
    }
}

/// The safe body of [`uo_docx_export_open`] (also the fuzz target's entry).
///
/// # Errors
/// The status and message of the table in the module documentation.
pub fn open(bytes: Vec<u8>, flags: u32) -> Result<UoDocxExport, (i32, String)> {
    let trusted = flags & OPEN_TRUSTED != 0;
    let read = ReadOptions { sources: false, limits: read_limits(trusted), ..Default::default() };
    match pipeline::open(bytes, &read) {
        Ok(opened) => Ok(UoDocxExport {
            opened,
            trusted,
            faces: Vec::new(),
            cache: new_cache(),
            hyphenation: Arc::new(HyphenationRegistry::new()),
            missing: Vec::new(),
            serial: 0,
            steps: None,
        }),
        Err(e) => {
            let status = match &e {
                JobError::Read(DocxError::Package(uo_opc::Error::Limit { .. }) | DocxError::Limit { .. }) => LIMIT,
                JobError::Read(_) => FORMAT,
                other => job_status(other),
            };
            Err((status, e.message()))
        }
    }
}

impl UoDocxExport {
    /// Adds a face (see the module documentation). Status [`OK`] or 5.
    pub fn add_font(&mut self, data: Vec<u8>, flags: u32, family: &str) -> i32 {
        if self.faces.len() >= MAX_FONTS || data.is_empty() {
            return BAD_ARG;
        }
        let bytes: Arc<[u8]> = Arc::from(data);
        if uo_fonts::Face::parse(Arc::clone(&bytes), &FontLimits::DEFAULT).is_err() {
            return BAD_ARG;
        }
        let info = uo_fonts::info::face_info(&bytes).ok();
        let family = if family.is_empty() {
            match info.as_ref().map(|i| String::from_utf16_lossy(&i.names.family)) {
                Some(f) if !uo_jsnum::text::trim(&f).is_empty() => f,
                _ => return BAD_ARG,
            }
        } else {
            family.to_owned()
        };
        let weight = info.as_ref().map_or(400, |i| i.weight);
        let (bold, italic) = if flags & FONT_STYLE_FROM_FILE != 0 {
            (weight >= 600, info.as_ref().is_some_and(|i| i.italic))
        } else {
            (flags & FONT_BOLD != 0, flags & FONT_ITALIC != 0)
        };
        self.serial = self.serial.wrapping_add(1);
        let alias = format!("host#{}", self.serial);
        let lower = to_lowercase(&family);
        // the weight scores ties between faces of one family: the given style decides it when not read from the file
        let weight = if flags & FONT_STYLE_FROM_FILE != 0 {
            weight
        } else if bold {
            700
        } else {
            400
        };
        self.faces.push(HostFace { family, lower, bold, italic, weight, bytes, alias });
        OK
    }

    /// Drops the faces (and the parsed faces of the cache).
    pub fn clear_fonts(&mut self) {
        self.faces = Vec::new();
        self.cache = new_cache();
    }

    /// The pattern ids the document's languages need and the handle does not have (Word's English data).
    pub fn hyphenation_patterns(&self) -> Vec<&'static str> {
        let langs = uo_docx::word::document_hyphenation_languages(DocView::new(&self.opened.doc), "pt-BR", false);
        uo_fonts::hyphen::pattern_ids_to_load_with(langs.iter().map(|l| Some(&**l)), &self.hyphenation, true)
    }

    /// Registers one pattern set (the text format of `uo_fonts::hyphen::parse_patterns`). Status [`OK`] or 5.
    pub fn add_hyphenation(&mut self, text: &[u8]) -> i32 {
        let Some(p) = std::str::from_utf8(text).ok().and_then(uo_fonts::hyphen::parse_patterns) else { return BAD_ARG };
        Arc::make_mut(&mut self.hyphenation).register(&p);
        OK
    }

    /// The families the last PDF run asked for and the given faces did not have, in the order asked.
    #[must_use]
    pub fn missing(&self) -> &[String] {
        &self.missing
    }

    /// One export (see the module documentation).
    ///
    /// # Errors
    /// The status and message of the table in the module documentation.
    pub fn run(&mut self, format: u32, flags: u32, title: Option<&str>, now_ms: f64, tz_offset_min: i32) -> Result<Vec<u8>, (i32, String)> {
        let images = Some(if flags & RUN_OMIT_IMAGES != 0 { ImagesMode::Omit } else { ImagesMode::Data });
        match format {
            EXPORT_MARKDOWN => {
                let ed = ExportDoc::from_document(&self.opened.doc);
                uo_docx::export::to_markdown(&ed, &MarkdownOptions { title, images, ts_losses: flags & RUN_TS_LOSSES != 0 })
                    .map(String::into_bytes)
                    .map_err(|e| (export_status(&e), e.to_string()))
            }
            EXPORT_HTML => {
                let ed = ExportDoc::from_document(&self.opened.doc);
                let o =
                    HtmlOptions { full_document: Some(flags & RUN_FRAGMENT == 0), title, images, ts_losses: flags & RUN_TS_LOSSES != 0 };
                Ok(uo_docx::export::to_html(&ed, &o).into_bytes())
            }
            EXPORT_PDF => self.pdf(flags, now_ms, tz_offset_min),
            _ => Err((BAD_ARG, format!("unknown format {format}"))),
        }
    }

    fn pdf(&mut self, flags: u32, now_ms: f64, tz_offset_min: i32) -> Result<Vec<u8>, (i32, String)> {
        self.pdf_begin(flags, now_ms, tz_offset_min)?;
        while self.steps.as_ref().is_some_and(|s| !s.render.is_done()) {
            self.pdf_step()?;
        }
        self.pdf_finish()
    }

    /// Gate W5: lays the document out for the PDF (the layout of `run` with format PDF) and starts the file; the pages come
    /// with [`UoDocxExport::pdf_step`] and the rest with [`UoDocxExport::pdf_finish`]. A PDF in progress is dropped. Answer: the
    /// page count. The missing families are known from here on ([`UoDocxExport::missing`]).
    ///
    /// # Errors
    /// The status and message of the table in the module documentation.
    pub fn pdf_begin(&mut self, flags: u32, now_ms: f64, tz_offset_min: i32) -> Result<usize, (i32, String)> {
        self.steps = None;
        let (layout, pages, navigation) = self.pdf_layout(now_ms, tz_offset_min)?;
        let trust = if self.trusted { Trust::Trusted } else { Trust::Untrusted };
        let o = pipeline::pdf_options(flags & RUN_UNCOMPRESSED == 0, trust, None);
        let render = uo_pdf::PdfRender::new(&pages, Some(&navigation), &o, Vec::new());
        let n = render.page_count();
        self.steps = Some(Box::new(PdfSteps { layout, pages, navigation, render }));
        Ok(n)
    }

    /// Paints the next page of the PDF begun by [`UoDocxExport::pdf_begin`]: the pages done. On an error the PDF is dropped.
    ///
    /// # Errors
    /// The status and message of the table in the module documentation (5 without a PDF in progress).
    pub fn pdf_step(&mut self) -> Result<usize, (i32, String)> {
        let Some(s) = self.steps.as_mut() else { return Err((BAD_ARG, "no PDF in progress".to_owned())) };
        let PdfSteps { layout, pages, navigation, render } = &mut **s;
        match render.render_next(pages, &layout.resources, Some(navigation)) {
            Ok(()) => Ok(render.pages_done()),
            Err(e) => {
                self.steps = None;
                let e = JobError::from(e);
                Err((job_status(&e), e.message()))
            }
        }
    }

    /// Writes the rest of the PDF begun by [`UoDocxExport::pdf_begin`] (every page painted) and hands the file over.
    ///
    /// # Errors
    /// The status and message of the table in the module documentation (5 without a PDF in progress or with pages left).
    pub fn pdf_finish(&mut self) -> Result<Vec<u8>, (i32, String)> {
        let Some(s) = self.steps.take() else { return Err((BAD_ARG, "no PDF in progress".to_owned())) };
        let PdfSteps { navigation, render, .. } = *s;
        render.finish(Some(&navigation)).map_err(|e| {
            let e = JobError::from(e);
            (job_status(&e), e.message())
        })
    }

    /// Drops the PDF in progress (an abort between two pages).
    pub fn pdf_cancel(&mut self) {
        self.steps = None;
    }

    #[allow(clippy::type_complexity, reason = "the three parts of one laid-out PDF, moved into `PdfSteps`")]
    fn pdf_layout(
        &mut self,
        now_ms: f64,
        tz_offset_min: i32,
    ) -> Result<(uo_docx_layout::Layout, Vec<uo_render::Page>, uo_render::Navigation), (i32, String)> {
        if !now_ms.is_finite() {
            return Err((BAD_ARG, "the clock is not finite".to_owned()));
        }
        let fail = |e: JobError| (job_status(&e), e.message());
        let cache = Arc::clone(&self.cache);
        let source = Arc::new(HostFonts { faces: self.faces.clone(), cache: Arc::clone(&cache), misses: Mutex::new(Vec::new()) });
        let registry = Arc::new(
            FontRegistry::new(FontBudget::WASM_DESKTOP, Arc::clone(&cache)).with_source(Arc::clone(&source) as Arc<dyn FaceSource>),
        );
        let provider: Arc<dyn FontProvider> = match provider(&registry, PolicyName::ServerSubstitute) {
            Ok(p) => Arc::from(p),
            Err(_) => return Err((INTERNAL, "font policy".to_owned())),
        };
        let options = LayoutOptions {
            clock: Clock { now_ms, tz: TimeZoneRule::Fixed { offset_min: tz_offset_min } },
            hyphenation_loaded: self.hyphenation.ids().into_iter().map(Box::<str>::from).collect(),
            ..LayoutOptions::default()
        };
        let laid = pipeline::lay_out(
            &self.opened,
            &LayoutJob {
                provider,
                cache: &cache,
                ledger: Some(registry.ledger()),
                hyphenation: &self.hyphenation,
                options: &options,
                cancel: None,
                run_boxes: false,
            },
        );
        self.missing = source.take_misses();
        let laid = laid.map_err(fail)?;
        let mut layout = laid.layout;
        let pages = pipeline::take_pages(&mut layout);
        Ok((layout, pages, laid.navigation))
    }
}
