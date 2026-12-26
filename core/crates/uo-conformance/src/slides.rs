//! PowerPoint: the PDF of each deck against the PDF PowerPoint 365 (pt-BR) exported from it.
//!
//! `tools/conformance/pptx-extract.py` keeps what PowerPoint's PDF draws as the `!office` record (its format is described
//! there): the lines of text with their colours, the filled and stroked boxes, the pictures and the links. Our PDF is read
//! back by the same rules ([`pdf`]) and the two are compared:
//!
//! | distance | what it counts |
//! |---|---|
//! | `pages`, `size`, `back` | pages of difference; the size of a page (pt); backgrounds of another colour |
//! | `lines`, `extra` | lines of PowerPoint not in ours as such; lines only in ours |
//! | `edits` | characters to add and take away to make those lines, each from the nearest one on the other side; the ones with none near, as one text in reading order |
//! | `chars` | characters of those lines the other side has not drawn at all on the page |
//! | `moved`, `dx`, `dy` | lines that start elsewhere, and the largest distance |
//! | `pieces` | elements of a line (measured one by one in the right-to-left oracles) that start or end elsewhere |
//! | `width`, `sizes` | lines of another length or font size |
//! | `style`, `colours` | characters of another weight or slant; of another colour |
//! | `emoji` | emoji of PowerPoint without one of ours in their place; ours outside of PowerPoint's |
//! | `boxes`, `boxes-extra`, `boxes-moved` | painted boxes missing, only in ours, elsewhere |
//! | `boxes-far` | how far the boxes without a partner are from the nearest one left (pt) |
//! | `paint`, `stroke` | boxes of another colour; lines of another thickness or dash |
//! | `shapes` | paths of another form in the same box: more or less ink, in another place, turned over |
//! | `pictures` | pictures of other colours: cropped, flipped, turned, recoloured, of another alpha |
//! | `links`, `links-moved` | links missing or only in ours; links elsewhere |
//! | `faces` | characters the run's font lacks, drawn in another font |
//! | `dates` | characters to change in the text of the automatic dates |
//!
//! A key with `-by` is the sum of what its counter counts (points, or parts of 255 for a colour), so what is already wrong
//! cannot get worse unseen: a term counts whole up to [`compare::CAP`] and then slowly. The tolerances are the constants
//! of [`compare`].
//!
//! PowerPoint draws the letters with a gradient, an outline or an effect as filled paths, and a symbol of a font it does not
//! embed as a picture; the text itself is in its PDF too, transparent, and the record has it with the paint `-` and the
//! paths after it. Where our file has such a line as text, or most of it, the words, the place, the size and the weight are
//! compared as in any other line and the paths are left out of `boxes`. Where it has not (a WordArt in a form, which we draw
//! as paths without the words; a letter alone; a text that is missing), the paths are compared as boxes, colour included.
//!
//! The labels of a chart at 45 degrees are filled paths too, and the words are nowhere in the file. Our line is compared with the paths
//! that lie on it, by place and size (`Tally::outlined`), and the document counts as compared in part.
//!
//! What is one line is the reader's word, not PowerPoint's: a raised letter or a number at a tab is near enough to belong to the text
//! beside it or just not. A line that is several on the other side, the same letters in the same places, is compared as one, the ends
//! of its pieces too (`compare::regroup`); the reader takes the smaller of two sizes for the distance (here and in
//! `tools/conformance/pptx-extract.py`).
//!
//! Not compared: the family of a font (the text is laid out with open fonts; only bold and italic are checked); the order
//! in which things are painted; a word that moves inside its line when both ends stay (except in `rtl` and `bidi`); the
//! detail of a picture smaller than a quarter of its box. A curve is compared by its ink ([`shape`]), not point by point.
//! Compared only in part ([`Outcome::in_part`]): the records that say `only`; the lines with an edge that was not
//! measured (in `bidi` the end of the last element, and where two elements that run apart meet); the pictures without
//! pixels; the text PowerPoint draws as shapes and we as text (not the colour, nor the outline and the effect, nor the
//! weight and the end of a symbol that is a picture); the emoji, which are pictures in PowerPoint's file: that there is one
//! in the place of each picture, not which one nor its size, and not that it moved inside the picture.
//!
//! `UO_CONF_DUMP=<name>` (or `all`, or `1`) prints every difference of a document and the lines and boxes of both sides.
//!
//! `@ file <path>`: the deck is that file of the repository (a `.ppt` too big to be text). The fonts are the open ones
//! ([`fonts`]). The decks come from `tools/conformance/pptx-corpus.py` (sounds, films and the workbooks behind charts are
//! empty parts, big pictures mosaics of the same size with the same mean colours) and `pptx-oracles.py`.

use uo_dml_render::datefield::FieldClock;
use uo_pptx::pdf::PdfOptions;
use uo_pptx::{Deck, Limits};
use uo_testkit::corpus::Case;

use crate::Outcome;

mod compare;
mod drawing;
mod fonts;
pub(crate) mod pdf;
mod shape;
// the decks take minutes in a debug build, like the suite
#[cfg(all(test, not(debug_assertions)))]
mod tests;

use compare::{Tally, edits};

pub struct Slides {
    fonts: fonts::Open,
}

impl Default for Slides {
    fn default() -> Self {
        Slides { fonts: fonts::Open::new() }
    }
}

impl Slides {
    /// The deck of `case` against its `!office` record.
    pub fn check(&self, case: &Case) -> Result<Outcome, String> {
        let office = drawing::parse(case.record("office").ok_or("no !office record")?)?;
        let clock = office.clock.as_deref().map(field_clock).transpose()?;
        let mut deck = open(case, clock)?;
        if office.only.as_deref() == Some("faces") {
            return self.faces(&mut deck, &office);
        }
        if office.only.as_deref() == Some("dates") {
            return dates(&mut deck, &office);
        }
        let only_links = office.only.as_deref() == Some("links");
        let fonts = self.fonts.with(&office.widths);
        let options = PdfOptions { ts_hidden_slides: !office.no_hidden, compress: false, ..PdfOptions::new(&fonts) };
        let made = uo_pptx::pdf(&mut deck, &options).map_err(|e| e.to_string())?;
        let ours = pdf::read(&made.bytes)?;
        let mut t = Tally::default();
        t.log = crate::dump().then(String::new);
        if office.pages.is_empty() {
            return Err("nothing to compare: no page in the record".into());
        }
        if only_links {
            t.in_part = true;
        } else {
            t.pages(office.pages.len(), ours.len());
        }
        for (i, (p, o)) in office.pages.iter().zip(&ours).enumerate() {
            t.page = i + 1;
            if !only_links {
                t.whole(p, o);
            }
            t.links(p, o);
            if let Some(log) = &mut t.log {
                log.push_str(&lines("p", i + 1, p));
                log.push_str(&lines("o", i + 1, o));
            }
        }
        if let Some(log) = &t.log {
            println!("=== {}\n{log}", case.name);
        }
        t.in_part |= fonts.lacking();
        Ok(t.outcome())
    }

    /// The font the engine takes for each character its run's font lacks.
    fn faces(&self, deck: &mut Deck, office: &drawing::Record) -> Result<Outcome, String> {
        let probe = self.fonts.probe(&office.without);
        uo_pptx::pdf(deck, &PdfOptions { compress: false, ..PdfOptions::new(&probe) }).map_err(|e| e.to_string())?;
        let asked = probe.asked();
        // a run whose language decides nothing is asked for without it
        let taken =
            |(lang, ch): &(String, char)| asked.get(&(lang.clone(), *ch)).or_else(|| asked.get(&(String::new(), *ch))).map(|f| english(f));
        if office.faces.is_empty() {
            return Err("nothing to compare: no font in the record".into());
        }
        // the characters every font of the deck has are not compared, nor anything else of the page
        let mut out = Outcome { in_part: true, ..Outcome::default() };
        let other: Vec<_> = office.faces.iter().filter(|(at, family)| taken(at) != Some(family.as_str())).collect();
        out.add("faces", other.len() as f64);
        if let Some((at, family)) = other.first() {
            out.note(|| format!("'{}' ({}) in {} for {family}", at.1, at.0, taken(at).unwrap_or("no other font")));
        }
        Ok(out)
    }
}

/// The lines of a page for `UO_CONF_DUMP`, PowerPoint's (`p`) or ours (`o`): angle, start, length, size, style, colour, text.
fn lines(side: &str, page: usize, of: &drawing::Page) -> String {
    let mut out = String::new();
    for l in &of.lines {
        let (style, paint) = (l.styles.first().copied().unwrap_or(0), l.paints.first().map_or("", String::as_str));
        out.push_str(&format!("{side}{page} {:.0} {:.2} {:.2} {:.2} {:.2} {style} {paint} {}\n", l.angle, l.x, l.y, l.len, l.size, l.text));
    }
    for b in &of.objects {
        let (kind, b, paint) = (["f", "s", "i"][b.kind as usize], b.b, format!("{} {:.2}", b.paint, b.width));
        out.push_str(&format!("{side}{page} {kind} {:.2} {:.2} {:.2} {:.2} {paint}\n", b[0], b[1], b[2], b[3]));
    }
    out
}

/// The text of the fields of the deck, in order: the type and the words (spaces too: they are not all the same one).
fn dates(deck: &mut Deck, office: &drawing::Record) -> Result<Outcome, String> {
    let count = deck.presentation().map_err(|e| e.to_string())?.slides.len();
    let mut ours: Vec<drawing::Date> = Vec::new();
    for i in 0..count {
        let slide = deck.slide(i as u32).map_err(|e| e.to_string())?;
        let runs = slide.shapes.iter().filter_map(|s| s.tx_body.as_deref()).flat_map(|t| &t.paragraphs).flat_map(|p| &p.runs);
        ours.extend(runs.filter_map(|r| Some((r.extras.as_ref()?.field.as_deref()?.to_owned(), r.text.to_string()))));
    }
    if office.dates.is_empty() || office.dates.len() != ours.len() {
        return Err(format!("{} fields for {}", ours.len(), office.dates.len()));
    }
    // the place and the font of the text are not in the record
    let mut out = Outcome { in_part: true, ..Outcome::default() };
    let mut sum = 0;
    for ((kind, want), (field, got)) in office.dates.iter().zip(&ours) {
        if kind != field {
            return Err(format!("the field {field} for {kind}"));
        }
        sum += edits(want, got).0;
        if want != got {
            out.note(|| format!("{kind}: \"{got}\" for \"{want}\""));
        }
    }
    out.add("dates", sum as f64);
    Ok(out)
}

/// The name PowerPoint's file gives a font of the theme's script list.
fn english(family: &str) -> &str {
    match family {
        "游ゴシック" => "Yu Gothic",
        "맑은 고딕" => "Malgun Gothic",
        "等线" => "DengXian",
        "新細明體" => "PMingLiU",
        f => f,
    }
}

/// The deck: the parts of the case, or the file of the repository it names.
pub fn open(case: &Case, clock: Option<FieldClock>) -> Result<Deck, String> {
    let bytes = match case.prop("file") {
        Some(f) => std::fs::read(crate::repo().join(f)).map_err(|e| format!("{f}: {e}"))?,
        None => crate::pack::bytes(case)?,
    };
    open_bytes(&bytes, clock)
}

pub fn open_bytes(bytes: &[u8], clock: Option<FieldClock>) -> Result<Deck, String> {
    let mut deck = if uo_pptx::ppt::is_cfb(bytes) {
        // PowerPoint's own conversion, with the automatic date of the day of the export
        let options = uo_pptx::ppt::ConvertOptions { today: clock.as_ref().map(|c| (c.year, c.month, c.day)), ..Default::default() };
        let parts = uo_pptx::ppt::convert_with(bytes, &options).map_err(|e| format!("ppt: {e}"))?;
        Deck::from_parts(parts, Limits::default())
    } else {
        Deck::open(bytes, Limits::default())
    }
    .map_err(|e| e.to_string())?;
    deck.set_field_clock(clock);
    Ok(deck)
}

fn field_clock(s: &str) -> Result<FieldClock, String> {
    let n = |a: usize, b: usize| s.get(a..b).and_then(|t| t.parse::<u32>().ok()).ok_or_else(|| format!("clock {s}"));
    Ok(FieldClock {
        year: n(0, 4)? as i32,
        month: n(4, 6)?,
        day: n(6, 8)?,
        hour: n(8, 10)?,
        minute: n(10, 12)?,
        second: n(12, 14)?,
        default_lang: "pt-BR".into(),
    })
}
