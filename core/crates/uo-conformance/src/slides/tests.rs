//! The comparison must notice: each kind of change to a deck, or to an answer, that a verifier once got past it.

use std::sync::{Arc, OnceLock};

use uo_testkit::corpus::{Case, Library, Part, load};

use super::compare::edits;
use super::{Slides, drawing};
use crate::{Outcome, baseline};

/// The groups the tests use.
fn group(name: &'static str) -> &'static [Case] {
    static LIB: OnceLock<Library> = OnceLock::new();
    static GROUPS: OnceLock<std::sync::Mutex<std::collections::HashMap<&str, &[Case]>>> = OnceLock::new();
    let mut groups = GROUPS.get_or_init(Default::default).lock().unwrap();
    groups.entry(name).or_insert_with(|| {
        let lib = LIB.get_or_init(|| Library::open(&crate::corpus()).unwrap());
        load(&crate::corpus().join(format!("slides/{name}.uoc")), lib).unwrap().leak()
    })
}

fn case(at: &'static str) -> &'static Case {
    let (g, name) = at.split_once('/').unwrap();
    group(g).iter().find(|c| c.name == name).unwrap()
}

fn check(case: &Case) -> Outcome {
    static SLIDES: OnceLock<Slides> = OnceLock::new();
    SLIDES.get_or_init(Slides::default).check(case).unwrap()
}

/// `case` with the slides changed; `None` when nothing in them did.
fn changed(case: &Case, edit: impl Fn(&str) -> String) -> Option<Case> {
    let mut c = case.clone();
    for p in c.parts.iter_mut().filter(|p| p.name.starts_with("ppt/slides/slide")) {
        p.data = Arc::from(edit(std::str::from_utf8(&p.data).unwrap()).into_bytes());
    }
    (c != *case).then_some(c)
}

/// The distances of `new` that are worse than the ones of `case`.
fn worse(case: &Case, new: &Case) -> Vec<String> {
    let known = check(case).off.into_iter().collect();
    baseline::compare(Some(&known), &check(new)).0
}

/// The change is noticed, by a distance with this name.
#[track_caller]
fn noticed(at: &'static str, key: &str, edit: impl Fn(&str) -> String) {
    let c = case(at);
    let new = changed(c, edit).unwrap_or_else(|| panic!("{at}: the change does nothing"));
    let w = worse(c, &new);
    assert!(w.iter().any(|w| w.starts_with(key)), "{at}: no {key} in {w:?}");
}

/// Adds to the numbers of an attribute.
fn add(xml: &str, attr: &str, by: i64) -> String {
    let mut parts = xml.split(attr);
    let mut out = parts.next().unwrap_or_default().to_owned();
    for p in parts {
        let end = p.find('"').unwrap();
        out += attr;
        out += &p[..end].parse::<i64>().map_or_else(|_| p[..end].to_owned(), |v| (v + by).to_string());
        out += &p[end..];
    }
    out
}

#[test]
fn bold_and_italic() {
    noticed("samples/pb-enfase", "style", |x| x.replace(" b=\"1\"", " b=\"0\""));
    noticed("samples/pb-enfase", "style", |x| x.replace("<a:rPr ", "<a:rPr i=\"1\" "));
    // also a font that has only a stand-in: the record of this deck has no slanted Aptos
    noticed("b1a/0010", "style", |x| x.replace("<a:rPr ", "<a:rPr i=\"1\" "));
    // and in every deck that is equal
    let mut n = 0;
    for c in group("samples").iter().filter(|c| check(c).equal()) {
        for edit in [|x: &str| x.replace(" b=\"1\"", " b=\"0\""), |x: &str| x.replace("<a:rPr ", "<a:rPr i=\"1\" ")] {
            if let Some(new) = changed(c, edit) {
                assert!(worse(c, &new).iter().any(|w| w.starts_with("style")), "{}", c.name);
                n += 1;
            }
        }
    }
    assert!(n >= 10, "{n} decks changed");
}

#[test]
fn letters_no_open_font_has() {
    // Arabic, Devanagari, Thai, Han, kana and Hangul: another letter, two of them in another order; in the decks that show it
    let swaps = [("ذ", "غ"), ("प", "क"), ("ภ", "ม"), ("字", "文"), ("カ", "ア"), ("띄", "가"), ("ไท", "ทไ")];
    let shown = |c: &Case, text: &str| c.record("office").unwrap().lines().any(|l| l.starts_with("t ") && l.contains(text));
    std::thread::scope(|s| {
        for (from, to) in swaps {
            s.spawn(move || {
                let decks: Vec<_> = group("b3a").iter().filter(|c| shown(c, from)).take(8).collect();
                let seen =
                    decks.iter().filter(|c| changed(c, |x| x.replace(from, to)).is_some_and(|new| !worse(c, &new).is_empty())).count();
                // in one or two of them our lines end before the letter
                assert!(decks.len() >= 6 && seen + 2 >= decks.len(), "{from}: noticed in {seen} of {} decks", decks.len());
            });
        }
    });
    // where the text is
    for at in ["rtl/arabic", "bidi/ara-rtl", "bidi/digits-arabic-indic-sep", "bidi/num-ara-rtl-comma-dot", "bidi/ctl-fsi-r"] {
        assert!(check(case(at)).equal(), "{at}: {:?}", check(case(at)));
        noticed(at, if at.starts_with("rtl") { "moved" } else { "pieces" }, |x| add(x, "<a:off x=\"", 12700));
    }
    // the advances are PowerPoint's: a line of each script as long as PowerPoint's
    let scripts = ['\u{e01}'..='\u{e5b}', '\u{900}'..='\u{97f}', '\u{620}'..='\u{6ff}', '\u{4e00}'..='\u{9fff}', '\u{ac00}'..='\u{d7a3}'];
    let mut n = [0; 5];
    for c in group("b3a").iter().chain(group("text")) {
        let office = drawing::parse(c.record("office").unwrap()).unwrap();
        let ours = readings(c, &office);
        for (p, o) in office.pages.iter().zip(&ours) {
            for (n, script) in n.iter_mut().zip(&scripts) {
                for a in p.lines.iter().filter(|a| a.text.chars().count() > 4 && a.text.chars().all(|c| script.contains(&c))) {
                    *n += o.lines.iter().filter(|b| b.text == a.text && (b.len - a.len).abs() < 0.02 * a.len + 0.5).count();
                }
            }
        }
    }
    assert!(n.iter().all(|n| *n > 0), "{n:?}");
}

fn readings(c: &Case, office: &drawing::Record) -> Vec<drawing::Page> {
    let slides = Slides::default();
    let mut deck = super::open(c, office.clock.as_deref().map(|c| super::field_clock(c).unwrap())).unwrap();
    let fonts = slides.fonts.with(&office.widths);
    let options = super::PdfOptions { ts_hidden_slides: true, compress: false, ..super::PdfOptions::new(&fonts) };
    super::pdf::read(&uo_pptx::pdf(&mut deck, &options).unwrap().bytes).unwrap()
}

#[test]
fn a_mark_is_read_after_its_letter() {
    // the same word drawn letter by letter, and with the marks first or shifted a little
    let read = |list: &[(&str, f64, f64)]| {
        let glyph = |(text, at, end): &(&str, f64, f64)| drawing::Glyph {
            at: (*at, 50.0),
            end: (*end, 50.0),
            size: 10.0,
            angle: 0.0,
            paint: "000000".into(),
            style: 0,
            text: (*text).into(),
            rest: false,
        };
        let lines = drawing::group(list.iter().map(glyph).collect(), 100.0, 100.0);
        lines.into_iter().map(|l| l.text).collect::<Vec<_>>()
    };
    assert_eq!(read(&[("ว", 10.0, 15.0), ("\u{e48}", 15.2, 15.2), ("า", 15.0, 19.0)]), ["ว\u{e48}า"]);
    assert_eq!(read(&[("\u{948}", 10.0, 10.0), ("ह", 10.0, 15.0), ("क", 15.0, 20.0)]), ["ह\u{948}क"]);
    assert_eq!(read(&[("ب", 10.0, 15.0), ("\u{64e}", 15.0, 15.0), ("م", 15.0, 20.0)]), ["بم\u{64e}"]);
}

#[test]
fn a_space_has_no_kerning() {
    for c in ["samples", "ppt", "b1a", "b3a"].into_iter().flat_map(group) {
        for w in drawing::parse(c.record("office").unwrap()).unwrap().widths {
            assert!(w.kern.iter().all(|(p, _)| p.iter().all(|c| *c != '\u{2423}')), "{}: {}", c.name, w.font);
        }
    }
    for at in ["samples/pb-config", "samples/pb-texto", "samples/pb-transicoes-variantes", "ppt/pb-transicoes-variantes-3d"] {
        assert!(check(case(at)).equal(), "{at}");
    }
}

#[test]
fn where_a_right_to_left_line_is() {
    let mut n = 0;
    for c in group("bidi").iter().filter(|c| check(c).equal()) {
        let flip = |x: &str| {
            if x.contains(" algn=\"r\"") { x.replace(" algn=\"r\"", " algn=\"l\"") } else { x.replace(" algn=\"l\"", " algn=\"r\"") }
        };
        for new in [changed(c, flip), changed(c, |x| add(x, "<a:off x=\"", 12700))] {
            // (`ctl-lri` has the answer of a whole page, its lines have no pieces)
            let term = if c.name == "ctl-lri" { "moved" } else { "pieces" };
            assert!(worse(c, &new.unwrap()).iter().any(|w| w.starts_with(term)), "{}", c.name);
            n += 1;
        }
    }
    assert!(n >= 40, "{n} decks changed");
    // a word farther from the next one
    let mut n = 0;
    for c in group("bidi").iter().filter(|c| check(c).equal()) {
        let wide = |x: &str| {
            let (head, text) = x.split_once("<a:t>").unwrap();
            format!("{head}<a:t>{}", text.replacen(' ', "      ", 1))
        };
        if let Some(new) = changed(c, wide) {
            n += usize::from(!worse(c, &new).is_empty());
        }
    }
    assert!(n >= 20, "{n} gaps noticed");
    // a line whose text is another one already
    noticed("bidi/ctl-lre", "pieces", |x| add(x, "<a:off x=\"", 127_000));
    // a word that moves inside its line, which is where it was
    let c = case("rtl/align");
    let mut new = c.clone();
    let record = c.record("office").unwrap();
    let word = record.lines().find(|l| l.starts_with("e 0 ")).unwrap();
    let mut f: Vec<String> = word.split(' ').map(str::to_owned).collect();
    f[3] = format!("{:.2}", f[3].parse::<f64>().unwrap() + 1.0);
    new.set_record("office", Some(record.replacen(word, &f.join(" "), 1)));
    assert!(worse(c, &new).iter().any(|w| w.starts_with("pieces")));
}

#[test]
fn the_text_of_an_equals_sign() {
    let text = "page 10 10\nn 1 A\nt 1 2 3 9 000000 1 ab\nt 2 = = = = = \\=\nt 3 = = = = = =\nt 4 = = = = = \\\\=";
    let texts: Vec<String> = drawing::parse(text).unwrap().pages.remove(0).lines.into_iter().map(|l| l.text).collect();
    assert_eq!(texts, ["ab", "=", "=", "\\="]);
    let page = &drawing::parse(case("b3a/0095").record("office").unwrap()).unwrap().pages[1];
    assert_eq!(page.lines.iter().filter(|l| l.text == "=").count(), 2);
}

#[test]
fn what_is_already_wrong_gets_worse() {
    // decks far from PowerPoint's: everything moved a little more, darker or larger
    for at in ["b1a/0050", "b1a/0055", "b3a/0100", "c1d/0015"] {
        let c = case(at);
        for by in [38100, -38100] {
            let new = changed(c, |x| add(x, "<a:off x=\"", by)).unwrap();
            assert!(!worse(c, &new).is_empty(), "{at}: {by}");
        }
    }
    noticed("b1a/0050", "sizes-by", |x| add(x, " sz=\"", 100));
    noticed("samples/showcase_animado", "colours-by", |x| x.replace("<a:srgbClr val=\"FFFFFF\"/>", "<a:srgbClr val=\"FF0000\"/>"));
}

#[test]
fn a_line_without_a_partner_is_compared_with_the_nearest() {
    let record = |line: &str| format!("page 100 100\nn 1 Arial\nn 2 Arial-Bold\n{line}\n");
    let page = |line: &str| drawing::parse(&record(line)).unwrap().pages.remove(0);
    let off = |ours: &str| {
        let mut t = super::Tally::default();
        t.whole(&page("t 50 10 60 12 000000 1 abcdefghij"), &page(ours));
        t.outcome().off.into_iter().collect::<std::collections::BTreeMap<_, _>>()
    };
    let base = off("t 50 10 60 12 000000 1 abcdefghi");
    assert_eq!((base["lines"], base["edits"], base.get("moved-by"), base.get("style")), (1.0, 1.0, None, None));
    assert_eq!(off("t 55 10 60 12 000000 1 abcdefghi")["moved-by"], 5.0);
    assert_eq!(off("t 50 10 60 12 000000 2 abcdefghi")["style"], 9.0);
    assert_eq!(off("t 50 10 60 14 000000 1 abcdefghi")["sizes-by"], 2.0);
    assert_eq!(off("t 50 10 60 12 ff0000 1 abcdefghi")["colours"], 9.0);
    assert_eq!(off("t 50 10 60 12 000000 1 abcdxyghi")["edits"], 5.0);
    assert_eq!(off("t 50 10 60 12 000000 1 zzzzzzzzz")["edits"], 19.0);
    // the lines without even a near one, as one text
    assert_eq!(off("t 50 10 60 12 000000 1 zabz\nt 70 10 60 12 000000 1 zzcdefzzzzzzzzzzzzzzzzzz")["edits"], 26.0);
    let far = case("b1a/0115");
    for to in ["la#oris", "laborqs"] {
        noticed("b1a/0115", "", |x| x.replace("laboris", to));
    }
    assert!(!check(far).equal());
    assert_eq!(edits("abcd", "xbd"), (3, vec![(1, 1), (3, 2)]));
}

#[test]
fn the_form_of_a_path() {
    let decks = ["samples/pb-entrada", "samples/pb-saida", "samples/stress-shapes", "ppt/pb-entrada"];
    let geometry = |from: &str, to: &str| (format!("prst=\"{from}\""), format!("prst=\"{to}\""));
    for (from, to) in [geometry("ellipse", "diamond"), geometry("roundRect", "octagon"), geometry("rightArrow", "leftArrow")] {
        let mut n = 0;
        for at in decks.iter().filter(|d| d.starts_with("samples")) {
            let c = case(at);
            let Some(new) = changed(c, |x| x.replace(&from, &to)) else { continue };
            assert!(worse(c, &new).iter().any(|w| w.starts_with("shapes")), "{at}: {from}");
            n += 1;
        }
        assert!(n > 0, "{from}: in no deck");
    }
}

#[test]
fn what_is_seen_of_a_picture() {
    for at in ["samples/stress-media", "samples/pb-midia"] {
        noticed(at, "pictures", |x| x.replace("<a:stretch>", "<a:srcRect r=\"30000\"/><a:stretch>"));
        noticed(at, "pictures", |x| {
            let mut parts = x.split("<p:pic>");
            let head = parts.next().unwrap_or_default().to_owned();
            head + &parts
                .map(|p| format!("<p:pic>{}", p.replacen("<a:xfrm", "<a:xfrm flipH=\"1\"", 1).replace(" flipH=\"1\" flipH=\"1\"", "")))
                .collect::<String>()
        });
        noticed(at, "pictures", |x| {
            let mut out = String::new();
            for (i, p) in x.split("<a:blip ").enumerate() {
                let end = p.find('>').map_or(0, |e| e + 1);
                let (tag, rest) = p.split_at(if i == 0 { 0 } else { end });
                let half = "<a:alphaModFix amt=\"50000\"/>";
                out += &match (i, tag.strip_suffix("/>")) {
                    (0, _) => rest.to_owned(),
                    (_, Some(open)) => format!("<a:blip {open}>{half}</a:blip>{rest}"),
                    (_, None) => format!("<a:blip {tag}{half}{rest}"),
                };
            }
            out
        });
    }
}

#[test]
fn a_binary_deck_in_the_corpus() {
    let c = case("ppt/pb-tempo-2");
    let bytes = std::fs::read(crate::repo().join(c.prop("file").unwrap())).unwrap();
    let mut packed = c.clone();
    packed.set_prop("file", None);
    packed.parts.push(Part { name: "!raw.deflate".into(), data: Arc::from(uo_opc::flate::deflate_raw(&bytes, 1)), file: None });
    assert_eq!(check(&packed), check(c));
}

#[test]
fn what_is_compared_in_part_says_so() {
    for g in ["links", "fallback", "dates"] {
        assert!(group(g).iter().all(|c| check(c).in_part), "{g}");
    }
    for g in ["rtl", "samples"] {
        // the arrows of one deck are emoji in PowerPoint's file, the turned labels of a chart are outlines, and so are the letters
        // of a text that begins past the edge of the page
        assert!(group(g).iter().all(|c| check(c).in_part == matches!(&*c.name, "pb-trajetorias" | "stress-shapes" | "stress-text")), "{g}");
    }
    // the lab has only where each element starts: the end of the last one is not known
    assert!(check(case("bidi/heb-in-ltr")).in_part);
    // the edges of the elements of a line: each character in one, and one edge at least at each end and joint
    let in_part = |elements: &str| {
        let record = format!("page 100 100\nn 1 Arial\nt 50 ? ? 12 000000 1 abcd\n{elements}");
        let page = drawing::parse(&record).unwrap().pages.remove(0);
        let mut ours = drawing::parse("page 100 100\nn 1 Arial\nt 50 10 60 12 000000 1 abce").unwrap().pages.remove(0);
        ours.lines[0].at = vec![(10.0, 40.0); 4];
        let mut t = super::Tally::default();
        t.whole(&page, &ours);
        t.outcome().in_part
    };
    assert!(!in_part("e 0 2 10 ?\ne 2 2 20 40") && !in_part("e 0 2 10 20\ne 2 2 ? 40") && !in_part("e 0 4 10 40"));
    assert!(in_part("") && in_part("e 0 2 10 40") && in_part("e 0 4 10 ?") && in_part("e 0 4 ? 40"));
    assert!(in_part("e 0 2 10 ?\ne 2 2 ? 40"));
    // a character without an advance
    let mut c = case("rtl/arabic").clone();
    let text: String = c.record("office").unwrap().lines().filter(|l| !l.starts_with("w ")).map(|l| format!("{l}\n")).collect();
    c.set_record("office", Some(text));
    assert!(check(&c).in_part);
    // nothing at all
    c.set_record("office", Some("only links".into()));
    assert!(Slides::default().check(&c).is_err());
}

#[test]
fn the_words_of_a_date() {
    assert_eq!(group("dates").len(), 17);
    noticed("dates/ja-JP", "dates", |x| x.replace("ja-JP", "ko-KR"));
    noticed("dates/es-MX", "dates", |x| x.replace("es-MX", "es-ES"));
    // one space less
    let c = case("dates/es-MX");
    let mut new = c.clone();
    let record = c.record("office").unwrap();
    assert!(record.contains("a. m."));
    new.set_record("office", Some(record.replace("a. m.", "a.m.")));
    assert!(!worse(c, &new).is_empty());
}

/// The distances of our page against PowerPoint's, both as the lines of a record, and whether they are only a part.
fn between(office: &str, ours: &str) -> (std::collections::BTreeMap<String, f64>, bool) {
    let page = |lines: &str| drawing::parse(&format!("page 400 300\nn 1 Arial\nn 2 Arial-Bold\n{lines}")).unwrap().pages.remove(0);
    let mut t = super::Tally::default();
    t.whole(&page(office), &page(ours));
    let o = t.outcome();
    (o.off.into_iter().collect(), o.in_part)
}

#[test]
fn text_drawn_as_shapes() {
    // a line in outlines, with the transparent text over them, and a box
    let office = "f 10 100 60 140 ff0000\nt 50 10 80 12 - 1 loremipsum\nF 10 41 40 50 336699 40,50,50,0\nF 42 41 80 50 336699 45,50,50,0";
    let real = "f 10 100 60 140 ff0000";
    let off = |ours: &str| between(office, ours);
    // our text, in any colour: the same, but in part
    assert_eq!(off(&format!("{real}\nt 50 10 80 12 336699 1 loremipsum")), (Default::default(), true));
    let keys = |ours: &str| off(ours).0.into_keys().collect::<Vec<_>>();
    assert_eq!(keys(&format!("{real}\nt 50 10 80 12 336699 1 loremipsxm")), ["chars", "edits", "extra", "lines"]);
    assert_eq!(keys(&format!("{real}\nt 50 10 65 12 336699 1 loremip")), ["chars", "edits", "extra", "lines"]);
    // half of it is gone: what is left is one more line, and the shapes are missing
    assert_eq!(keys(&format!("{real}\nt 50 10 45 12 336699 1 lorem")), ["boxes", "chars", "edits", "extra"]);
    assert_eq!(off(&format!("{real}\nt 50 13 83 12 336699 1 loremipsum")).0["moved-by"], 3.0);
    assert_eq!(off(&format!("{real}\nt 48 10 80 12 336699 1 loremipsum")).0["moved-by"], 2.0);
    assert_eq!(keys(&format!("{real}\nt 50 10 80 14 336699 1 loremipsum")), ["sizes", "sizes-by"]);
    assert_eq!(keys(&format!("{real}\nt 50 10 80 12 336699 2 loremipsum")), ["style"]);
    // no text at all: its shapes are missing
    assert_eq!(off(real).0["boxes"], 2.0);
    // the box beside it is still compared
    let text = "t 50 10 80 12 336699 1 loremipsum";
    assert_eq!(off(text).0["boxes"], 1.0);
    assert_eq!(off(&format!("f 12 100 62 140 ff0000\n{text}")).0["boxes-moved-by"], 4.0);
    assert_eq!(keys(&format!("{real}\nf 10 41 40 50 336699\n{text}")), ["boxes-extra"]);
    // a WordArt we draw as shapes too, without the words: everything of them is compared
    let shapes = "f 10 41 40 50 336699 40,50,50,0\nf 42 41 80 50 336699 45,50,50,0";
    assert_eq!(off(&format!("{real}\n{shapes}")), (Default::default(), false));
    assert_eq!(keys(&format!("{real}\n{}", shapes.replace("336699", "996633"))), ["paint", "paint-by"]);
    assert_eq!(keys(&format!("{real}\n{}", shapes.replace("f 42 41 80", "f 44 41 82"))), ["boxes-moved", "boxes-moved-by"]);
    assert_eq!(off(&format!("{real}\nf 10 41 40 50 336699 40,50,50,0")).0["boxes"], 1.0);
    // a symbol that is a picture: its weight and the end of the line are not known
    let (off, part) = between("t 50 10 ? 12 - 1 \u{2022}", "t 50 10 17 12 000000 2 \u{2022}");
    assert!(off.is_empty() && part, "{off:?}");
}

#[test]
fn text_drawn_as_shapes_in_the_decks() {
    let words = ["laboris", "ipsum", "dolor", "consectetur", "adipiscing", "aliqua", "minim", "affluent"];
    let (mut n, mut seen) = (0, 0);
    std::thread::scope(|s| {
        let work = |c: &'static Case| {
            let office = drawing::parse(c.record("office").unwrap()).unwrap();
            let lines: Vec<_> = office.pages.iter().flat_map(|p| &p.lines).filter(|l| l.paints.iter().all(|p| p == "-")).collect();
            let (mut n, mut seen) = (0, 0);
            for word in words.iter().filter(|w| lines.iter().any(|l| l.text.contains(**w))).take(3) {
                // another letter, and the word gone
                for to in [format!("z{}", &word[1..]), String::new()] {
                    let Some(new) = changed(c, |x| x.replace(word, &to)) else { continue };
                    n += 1;
                    seen += usize::from(check(c).off != check(&new).off);
                }
            }
            (n, seen)
        };
        let all: Vec<_> = group("b1a").iter().chain(group("b3a")).map(|c| s.spawn(move || work(c))).collect();
        for (a, b) in all.into_iter().map(|t| t.join().unwrap()) {
            (n, seen) = (n + a, seen + b);
        }
    });
    // one word is off the page in our file
    assert!(n >= 40 && seen + 2 >= n, "noticed {seen} of {n}");
}

#[test]
fn an_emoji_is_in_its_place() {
    let office = "m 100 40 120 60";
    let off = |ours: &str| between(office, ours).0;
    assert!(off("m 110 50 110 50").is_empty() && between(office, "m 110 50 110 50").1);
    assert_eq!((off("")["emoji"], off("m 130 50 130 50")["emoji"]), (1.0, 2.0));
    assert!(between("", "m 110 50 110 50").0["emoji"] == 1.0 && !off("").contains_key("boxes"));
    noticed("b1a/0019", "emoji", |x| x.replace(['\u{1f468}', '\u{1f469}', '\u{1f467}'], "x"));
    // the arrows are emoji without a selector: a picture in the room of the letter
    for at in ["samples/pb-trajetorias", "ppt/pb-trajetorias"] {
        assert!(check(case(at)).equal(), "{at}: {:?}", check(case(at)));
    }
    noticed("samples/pb-trajetorias", "emoji", |x| x.replace('\u{2197}', "x"));
}
