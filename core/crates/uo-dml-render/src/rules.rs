//! PowerPoint-over-TS switches of the Slides read model and emission (Slides wave 5), in the manner of Write's
//! `LayoutOptions::ts_*`.
//!
//! Each `ts_*` field, when `true`, keeps the frozen TS behaviour (`ts-ref-092`) where PowerPoint was measured to
//! differ; the default (`false`) follows PowerPoint, which decides where the two disagree. [`SlidesRules::ts_strict`]
//! turns every switch on (charts included): the parity replays against the TS captures use it, no product path does.
//! A rule is added here only with its measurement (records `docs/modules/uo-dml-render.md`, `uo-pptx.md`).

use uo_charts::rules::ChartRules;

/// The PowerPoint-over-TS switches read by the emission ([`crate::emit::Env::rules`]) and the model readers.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
#[allow(clippy::struct_excessive_bools)]
pub struct SlidesRules {
    /// Colours read as the TS does: `a:sysClr` from `lastClr` (PowerPoint uses the system colour), seven of the preset
    /// names, and neither `a:scrgbClr`, `a:hslClr` nor the channel modifiers (`a:red`, `a:greenMod`, `a:blueOff`…; group
    /// `slides/colors` of the conformance corpus).
    pub ts_sys_clr: bool,
    /// First-line baseline as the TS places it (PowerPoint measured per font).
    pub ts_first_baseline: bool,
    /// Fallback fonts for scripts the face lacks (CJK, Thai, Arabic…) as the TS picks them.
    pub ts_fallback_fonts: bool,
    /// Date/time fields formatted as the TS does (PowerPoint uses the field's language / system locale).
    pub ts_date_locale: bool,
    /// WordArt warp geometry as the TS computes it.
    pub ts_warp: bool,
    /// Run links as the TS reads them: http(s) runs of shapes only (PowerPoint also links table-cell runs and run-level slide
    /// and show jumps; the emission marks them, `RunLink`).
    pub ts_links: bool,
    /// A latin family the host does not have (neither the family nor its metric-compatible substitute) drawn as the TS did:
    /// in the host's default face (Liberation Sans). PowerPoint draws it in **Calibri** (measured on the oracle: missing
    /// "Bellota Text" and "Archivo" come out with Calibri's metrics, even under an Aptos theme), so the default asks the
    /// host for Calibri — installed, else its metric-compatible substitute Carlito (gate P10, 2026-12-01). Read by the PDF
    /// and its measurer (`uo_pptx::pdf`); the browser viewer resolves the same rule in its font stack
    /// (`MISSING_FONT_FALLBACKS`).
    pub ts_unknown_latin: bool,
    /// The editor's undo history as the TS kept it: 100 steps. PowerPoint keeps 20 by default (its "Maximum number of
    /// undos" option, registry value `Number of Undos`, 3-150; gate P1, 2026-12-01), which the editor session follows
    /// (`uo_pptx::edit::Editor::set_undo_levels`). Read by the editor session only.
    pub ts_undo_levels: bool,
    /// A new picture declared with the type the shell says, as the TS did, instead of the one of its bytes
    /// (`uo_image::image_kind`). Read by the editor session only.
    pub ts_picture_type: bool,
    /// Hidden shapes (`cNvPr hidden`, PowerPoint's Selection Pane) read as the 0.9.2 TS did: not marked, so they are painted,
    /// take clicks and stay in the accessible text. PowerPoint (and 0.9.4) leaves them out (`Shape::hidden`).
    pub ts_hidden_shapes: bool,
    /// Text direction as the 0.9.2 TS drew it: every paragraph left to right in logical order (`a:pPr rtl` and
    /// `a:bodyPr rtlCol` not read by the layout; one canvas run per display run, the browser's own bidi with an LTR base), and
    /// the Sheet cells' general alignment, reading order and base direction ignored. PowerPoint (front D, measured:
    /// `uo-dml-render.md` "Right-to-left paragraphs") mirrors the indents, tab stops and bullets of an RTL paragraph, orders
    /// each line by the `uo_text::bidi` POWERPOINT preset and runs the columns right to left; Excel (`uo-xlsx.md` "Right-to-
    /// left text") aligns general text by its first strong character and orders it by the EXCEL preset with the cell's
    /// reading order. Read by the Slides layout and emission and by the Sheet viewer's cell text.
    pub ts_no_bidi: bool,
    /// Text and bullets in a symbol font (Symbol, Wingdings, Wingdings 2/3, Webdings) drawn as the TS did: always as their
    /// Unicode equivalents in Segoe UI Symbol. PowerPoint draws the font's own glyph; so by default the layout keeps the codes
    /// in that font whenever the host draws them — the font or its open stand-in with the same codes and advances
    /// (`MeasureReq::SymbolFace`) — and converts only where it has neither (`uo_fonts::symbol::stand_in`, the rule Write uses
    /// too). Read by the Slides layout (shapes, tables, the Sheet drawings).
    pub ts_symbol_unicode: bool,
    /// Gradients and backgrounds as 0.9 read them: of the stops at one place the last one counts too, a gradient whose
    /// stops have different alphas is mixed like any other, a flip mirrors it, a `path="shape"` in an ellipse is a square, and
    /// a `p:bgRef` past the theme's list is nothing (group `slides/draw` of the conformance corpus).
    pub ts_gradients: bool,
    /// The preset shapes as 0.9 drew them: some by hand (moon, heart, sun, cube, the action buttons, the connectors…). Office
    /// draws the official definition of each one (groups `slides/draw/presets-*` and `arrow-*` of the conformance corpus).
    pub ts_presets: bool,
    /// The drawing goes to a page (a PDF, the Sheet print), not to the screen: a line keeps its width there, while on the
    /// screen it has at least 1 px. Set for the emission by those hosts ([`SlidesRules::for_paper`]).
    pub on_paper: bool,
    /// The text of a body laid out and read as the TS did, where the conformance corpus measured PowerPoint otherwise
    /// (`uo-dml-render.md` "The text body as PowerPoint lays it out": anchors, columns, vertical text, `upright`, numbering,
    /// alignment, line spacing under an autofit, underlines, highlights, the placeholders a slide matches).
    pub ts_text: bool,
    /// Animations as the 0.9.2 TS timed them: accel/decel as two parabolas, no bounce, no after-effects (`p:subTnLst`), a repeat
    /// until the next click not counted in the waits between clicks, a colour by HSL turned the short way. PowerPoint was
    /// measured on its films (`core/tests/corpus/playback`; `uo-pptx.md` "Playback measured on the films"). Copied into the
    /// slide's `TimeArena::ts` when the slide is read.
    pub ts_timing: bool,
    /// The chart engine's switches (`ts_pixel_lines` counts for the shapes too).
    pub charts: ChartRules,
}

impl SlidesRules {
    /// Every switch on: the frozen TS behaviour, for parity replays only.
    #[must_use]
    pub fn ts_strict() -> SlidesRules {
        SlidesRules {
            ts_sys_clr: true,
            ts_first_baseline: true,
            ts_fallback_fonts: true,
            ts_date_locale: true,
            ts_warp: true,
            ts_links: true,
            ts_unknown_latin: true,
            ts_undo_levels: true,
            ts_picture_type: true,
            ts_hidden_shapes: true,
            ts_no_bidi: true,
            ts_symbol_unicode: true,
            ts_gradients: true,
            ts_presets: true,
            on_paper: false,
            ts_text: true,
            ts_timing: true,
            charts: ChartRules::ts_strict(),
        }
    }

    /// These rules for a page instead of the screen (the frozen TS makes no difference).
    #[must_use]
    pub fn for_paper(self) -> SlidesRules {
        let on_paper = !self.charts.ts_pixel_lines;
        SlidesRules { on_paper, charts: ChartRules { on_paper, ..self.charts }, ..self }
    }
}
