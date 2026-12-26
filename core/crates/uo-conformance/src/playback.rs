//! Presentations that play: the timeline of the engine against the film PowerPoint 365 made of the same deck
//! (`Presentation.CreateVideo`), and the slide show the presenter leads against what PowerPoint's live one did ([`show`]).
//!
//! `tools/conformance/playback.py` reads the film and keeps, as the `!office` record:
//!
//! ```text
//! clock 33                              ms of the timeline in a frame of the film
//! default 3                             seconds of a slide without a time of its own (CreateVideo's DefaultSlideDuration)
//! frames 1558                           its length
//! hidden 11                             a slide that is not shown
//! slide 2                               the next slide of the film; the lines below are about it
//! enter PushLeft 1 advance 1            its transition (PpEntryEffect), the seconds, and the seconds to the next slide (`-`: none)
//! start 94.1 15                         the frame it begins at, from the curve of a fade or the frame of a cut, and its frames
//! seen 95 110 15                        another transition: the first and the last frame in which it changes the picture
//! way fade 15 | 2:0.04 8:0.55           how far each frame is from the old slide (0) to the new one (1)
//! paint push 30 dir=l                   the transition as a picture: `from` and `to` in 32 x 18 cells, `at N` in 16 x 9
//! fx Fade 3 0.5 0.25 1 -                an effect: MsoAnimEffect, trigger (1 click, 2 with, 3 after the one before), seconds, delay,
//!                                       times, and x exit, r auto-reverse, w rewind, s smooth start, e smooth end
//! moves 119-134 149-164                 the frames in which anything changes after the transition
//! track 0 110 C0392B F4F4F0 entr:fade   the first shape with an effect, from frame 110: its colour, the background, the effects
//! part 0*9;36BEIMQVZcgkoswy*77;         how much of it is seen in each frame (0 to 61, `c*n;` is n times c)
//! box 123 39 159 300 360                from frame 123 on, the box around what is seen (points); `-` is nothing
//! tone 130 C0392B                       from frame 130 on, the colour of its fill (effects of emphasis)
//! ink 110 0*9;36BE                      how much of all the text of the slide is seen in each frame
//! gif 16:1= 19:2= 22:3=                 the same of an animated GIF
//! film 16:1= 80:7+ 90:- 95:?            the frame a film shows (each one has its number): from frame 16 on it stands on 1, from 80
//!                                       on it goes on by one a frame; `-` no film, `?` two frames mixed
//! ```
//!
//! | distance | what it counts |
//! |---|---|
//! | `frames` | frames of difference in the length of the film |
//! | `slides` | slides shown by one side only |
//! | `enter`, `fx` | transitions and effects read with other times, triggers, repetitions or directions |
//! | `starts`, `starts-by` | slides that begin more than half a frame away; the sum of the frames |
//! | `seen` | frames in which a transition of PowerPoint moves and ours has not begun or is over |
//! | `still`, `moves` | effects in whose time nothing moves; frames in which something moves outside every effect |
//! | `parts`, `parts-by` | frames in which another part of a shape is seen, and by how much in all (1: the whole shape) |
//! | `boxes`, `boxes-by` | instants at which what is seen of a shape is elsewhere, and the sum of the points |
//! | `tones` | instants at which its fill has another colour |
//! | `ink`, `ink-by` | frames in which another part of the text is seen, and by how much |
//! | `film`, `film-by` | frames that show another frame of a film; the sum of the frames |
//! | `show` | answers of the live show that differ: another slide, another click, or later than [`LATE`] |
//!
//! The drawing of a transition, and the shape a filter (wipe, blinds, wheel …) leaves of an object, are not in the engine but
//! in the canvas painter (`uo-wasm/js/slides-transition.ts`, `slides-reveal.ts`): `core/tests/playback/painter.test.mjs` compares
//! those with the same records. Here a frame in which such a filter is half way only counts for its time.
//!
//! A frame in which two shapes with effects are one over the other is not compared (the document is then compared only in
//! part), nor is the part of a shape while its colour changes. `ink` is an estimate: a letter weighs its size and its colour,
//! whatever its form, and a paragraph stands in its share of the height of the text.

use std::collections::BTreeMap;
use std::sync::Arc;

use uo_jsnum::math::{cos, max, min, round, sin};
use uo_jsnum::text::{is_js_space, split_js_space};
use uo_pptx::Deck;
use uo_pptx::anim::{AnimBase, PartState, UnitRef};
use uo_pptx::anim_engine::{AnimCaches, ShapeAnimContext, ShapeHooks, shape_anim_hooks};
use uo_pptx::media::{MediaClock, media_fade_alpha, media_shape_opacity, media_state_at};
use uo_pptx::model::SlideModel;
use uo_pptx::playback::{PlacedEffect, PlaybackOptions, PlaybackSlide, build_playback_timeline};
use uo_pptx::timing::TransitionInfo;
use uo_pptx::timing_eval::STEP_PENDING;
use uo_testkit::corpus::Case;

use crate::Outcome;

mod show;

/// Part of a shape: the rounded corners, the label and the edge of the film's compression.
const PART: f64 = 0.10;
/// Points of an edge: two cells of the film as it is read (3 pt each), and the half of one that a moving edge takes.
const EDGE: f64 = 7.5;
/// Levels of a colour (0 to 255).
const TONE: f64 = 14.0;
/// Part of the ink of a slide: the letters are weighed by their size, not by their form.
const INK: f64 = 0.12;
/// Frames of a film: the export skips one or shows one twice now and then.
const FILM: f64 = 2.5;
/// What the live show may take to answer (ms): it was watched every 15 ms, and its first click of a slide comes 160 ms late.
pub const LATE: f64 = 230.0;

type Rgb = [f64; 3];

#[derive(Debug, Default)]
struct Track<'a> {
    nth: usize,
    first: i64,
    fill: Rgb,
    back: Rgb,
    kinds: &'a str,
    part: Vec<f64>,
    boxes: BTreeMap<i64, Option<[f64; 4]>>,
    tones: BTreeMap<i64, Rgb>,
}

#[derive(Debug, Default)]
struct Slide<'a> {
    index: usize,
    enter: Vec<&'a str>,
    start: Option<(f64, f64)>,
    seen: Option<(f64, f64, f64)>,
    fx: Vec<Vec<&'a str>>,
    moves: Option<Vec<(f64, f64)>>,
    tracks: Vec<Track<'a>>,
    ink: Option<(i64, Vec<f64>)>,
    films: Vec<Vec<(i64, &'a str)>>,
    gifs: Vec<Vec<(i64, &'a str)>>,
}

#[derive(Debug, Default)]
struct Record<'a> {
    clock: f64,
    default: f64,
    frames: f64,
    hidden: Vec<usize>,
    slides: Vec<Slide<'a>>,
}

fn level(c: u8) -> Option<f64> {
    let v = match c {
        b'0'..=b'9' => c - b'0',
        b'A'..=b'Z' => c - b'A' + 10,
        b'a'..=b'z' => c - b'a' + 36,
        _ => return None,
    };
    Some(f64::from(v) / 61.0)
}

/// A character a frame; `c*n;` is `c` n times.
fn unsqueeze(s: &str) -> Option<Vec<f64>> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        let v = level(b[i])?;
        if b.get(i + 1) == Some(&b'*') {
            let end = i + s[i..].find(';')?;
            out.extend(std::iter::repeat_n(v, s[i + 2..end].parse::<usize>().ok()?.min(100_000)));
            i = end + 1;
        } else {
            out.push(v);
            i += 1;
        }
    }
    Some(out)
}

fn rgb(s: &str) -> Option<Rgb> {
    let s = s.trim_start_matches('#');
    let n = |a: usize| Some(f64::from(u8::from_str_radix(s.get(a..a + 2)?, 16).ok()?));
    Some([n(0)?, n(2)?, n(4)?])
}

fn parse(text: &str) -> Result<Record<'_>, String> {
    let mut r = Record { default: 3.0, ..Record::default() };
    for line in text.lines().filter(|l| !l.is_empty()) {
        let bad = || format!("!office: {line}");
        let (key, rest) = line.split_once(' ').ok_or_else(bad)?;
        let words: Vec<&str> = rest.split(' ').collect();
        let num = |i: usize| words.get(i).and_then(|w| w.parse::<f64>().ok()).ok_or_else(bad);
        let int = |i: usize| words.get(i).and_then(|w| w.parse::<i64>().ok()).ok_or_else(bad);
        match key {
            "clock" => r.clock = num(0)?,
            "default" => r.default = num(0)?,
            "frames" => r.frames = num(0)?,
            "hidden" => r.hidden.push(rest.parse().map_err(|_| bad())?),
            "slide" => r.slides.push(Slide { index: rest.parse::<usize>().map_err(|_| bad())? - 1, ..Slide::default() }),
            _ => {
                let s = r.slides.last_mut().ok_or_else(bad)?;
                match key {
                    "enter" => s.enter = words,
                    "start" => s.start = Some((num(0)?, num(1)?)),
                    "seen" => s.seen = Some((num(0)?, num(1)?, num(2)?)),
                    "fx" => s.fx.push(words),
                    "moves" => {
                        let pair = |w: &str| w.split_once('-').and_then(|(a, b)| Some((a.parse().ok()?, b.parse().ok()?)));
                        s.moves = Some(words.iter().filter(|w| !w.is_empty()).map(|w| pair(w)).collect::<Option<_>>().ok_or_else(bad)?);
                    }
                    "track" => s.tracks.push(Track {
                        nth: rest.split(' ').next().and_then(|w| w.parse().ok()).ok_or_else(bad)?,
                        first: int(1)?,
                        fill: words.get(2).and_then(|w| rgb(w)).ok_or_else(bad)?,
                        back: words.get(3).and_then(|w| rgb(w)).ok_or_else(bad)?,
                        kinds: rest.splitn(5, ' ').nth(4).unwrap_or_default(),
                        ..Track::default()
                    }),
                    "ink" => s.ink = Some((int(0)?, unsqueeze(words.get(1).ok_or_else(bad)?).ok_or_else(bad)?)),
                    "film" | "gif" => {
                        let at = |w: &&'_ str| w.split_once(':').and_then(|(k, _)| k.parse::<i64>().ok());
                        let ks: Vec<i64> = words.iter().map(at).collect::<Option<_>>().ok_or_else(bad)?;
                        let list = if key == "gif" { &mut s.gifs } else { &mut s.films };
                        list.push(ks.into_iter().zip(rest.split(' ').filter_map(|w| Some(w.split_once(':')?.1))).collect());
                    }
                    "part" | "box" | "tone" => {
                        let t = s.tracks.last_mut().ok_or_else(bad)?;
                        match key {
                            "part" => t.part = unsqueeze(rest).ok_or_else(bad)?,
                            "tone" => drop(t.tones.insert(int(0)?, words.get(1).and_then(|w| rgb(w)).ok_or_else(bad)?)),
                            _ if words.get(1) == Some(&"-") => drop(t.boxes.insert(int(0)?, None)),
                            _ => drop(t.boxes.insert(int(0)?, Some([num(1)?, num(2)?, num(3)?, num(4)?]))),
                        }
                    }
                    // the painter's
                    "way" | "paint" | "from" | "to" | "at" => {}
                    _ => return Err(bad()),
                }
            }
        }
    }
    if r.clock <= 0.0 || r.slides.is_empty() {
        return Err("!office: nothing to compare".into());
    }
    Ok(r)
}

/// The engine that plays.
#[derive(Default)]
pub struct Playback;

/// The counters of a document, in the order they are reported.
#[derive(Default)]
struct Tally {
    of: BTreeMap<&'static str, f64>,
    notes: Vec<String>,
    in_part: bool,
}

impl Tally {
    fn add(&mut self, key: &'static str, by: f64, note: impl FnOnce() -> String) {
        if by > 0.0 {
            *self.of.entry(key).or_default() += by;
            if self.notes.len() < 2000 {
                self.notes.extend(Some(note()).filter(|n| !n.is_empty()));
            }
        }
    }
}

impl Playback {
    pub fn check(&self, case: &Case) -> Result<Outcome, String> {
        let mut deck = crate::slides::open(case, None)?;
        if let Some(script) = case.record("show") {
            return show::check(&mut deck, script);
        }
        let office = parse(case.record("office").ok_or("no !office record")?)?;
        let models = deck.timing_models();
        let tick = office.clock;
        let ours = build_playback_timeline(&models, &export(tick, office.default));
        let mut t = Tally::default();
        t.add("frames", round((ours.duration_ms / tick - office.frames).abs()), || {
            format!("{} frames for {}", round(ours.duration_ms / tick), office.frames)
        });
        let hidden = (0..models.len()).filter(|i| models[*i].as_ref().is_some_and(|m| m.hidden)).map(|i| i + 1).collect::<Vec<_>>();
        let only =
            hidden.iter().filter(|h| !office.hidden.contains(h)).count() + office.hidden.iter().filter(|h| !hidden.contains(h)).count();
        t.add("slides", only as f64, || format!("hidden {hidden:?} for {:?}", office.hidden));
        let clock = MediaClock { latency_ms: Some(4.0 * tick), scale: Some(ours.media_clock) };
        let mut caches = AnimCaches::new();
        for (s, p) in pair(&office.slides, &ours.slides) {
            let (Some(s), Some(p)) = (s, p) else {
                t.add("slides", 1.0, || "a slide of one side only".into());
                continue;
            };
            let name = format!("slide {}", s.index + 1);
            enter(s, p, tick, &name, &mut t);
            let model = deck.slide(p.index).map_err(|e| e.to_string())?;
            effects(s, p, &model, tick, &name, &mut t);
            let size = deck.presentation().map(|d| (d.slide_w, d.slide_h)).map_err(|e| e.to_string())?;
            let stage = Stage { p, model: &model, size, tick };
            for track in &s.tracks {
                stage.track(track, &name, &mut caches, &mut t);
            }
            if let Some((first, ink)) = &s.ink {
                stage.ink(*first, ink, &name, &mut caches, &mut t);
            }
            stage.films(&s.films, &clock, &name, &mut t);
            // the probe has one GIF, on all of its slides
            let gif = case.package().find(|p| p.name.ends_with(".gif")).map(|p| delays(&p.data));
            stage.gifs(&s.gifs, gif.as_deref().unwrap_or_default(), &name, &mut t);
        }
        if crate::dump() {
            for n in &t.notes {
                eprintln!("{}: {n}", case.name);
            }
        }
        let mut out = Outcome::default();
        for (k, v) in t.of {
            out.add(k, v);
        }
        out.in_part = t.in_part;
        out.note = t.notes.first().cloned().unwrap_or_default();
        Ok(out)
    }
}

/// The options of the video export.
fn export(tick: f64, seconds: f64) -> PlaybackOptions {
    PlaybackOptions { use_timings: Some(true), default_slide_ms: Some(seconds * 1000.0), tick_ms: Some(tick), transition_fps: Some(30.0) }
}

/// Where our timeline of a deck has its slides and effects, as JSON: what `tools/conformance/playback.py` needs to know which
/// frames of a film to read (it takes no number from here).
pub fn timeline(bytes: &[u8], seconds: f64) -> Result<String, String> {
    use std::fmt::Write as _;
    let mut deck = crate::slides::open_bytes(bytes, None)?;
    let tl = build_playback_timeline(&deck.timing_models(), &export(33.0, seconds));
    let text = |s: &str| format!("{s:?}");
    let slides: Vec<String> = tl
        .slides
        .iter()
        .map(|s| {
            let mut o = String::new();
            let tr = s.transition.as_ref();
            let attrs: Vec<String> = tr.map(|t| t.attrs.iter().map(|(k, v)| format!("{}:{}", text(k), text(v))).collect()).unwrap_or_default();
            let _ = write!(
                o,
                "{{\"index\":{},\"startMs\":{},\"transitionMs\":{},\"animStartMs\":{},\"endMs\":{},\"transition\":{{\"type\":{},\"attrs\":{{{}}}}},\"effects\":[",
                s.index,
                s.start_ms,
                s.transition_ms,
                s.anim_start_ms,
                s.end_ms,
                text(tr.map_or("none", |t| &t.kind)),
                attrs.join(",")
            );
            let effects: Vec<String> = s
                .effects
                .iter()
                .map(|e| {
                    let mut f = format!("{{\"presetClass\":{},\"t0\":{},\"step\":{}", text(&e.fx.preset_class), e.t0, e.step);
                    let _ = write!(f, ",\"durMs\":{}", if e.fx.dur_ms.is_finite() { e.fx.dur_ms.to_string() } else { "null".into() });
                    if let Some(x) = &e.fx.filter {
                        let _ = write!(f, ",\"filter\":{}", text(x));
                    }
                    if e.fx.motion == Some(true) {
                        f.push_str(",\"motion\":true");
                    }
                    if let Some(t) = &e.fx.target {
                        let range = |r: Option<(f64, f64)>, k: &str| r.map_or(String::new(), |(a, b)| format!(",\"{k}\":[{a},{b}]"));
                        let _ = write!(f, ",\"target\":{{\"spid\":{}{}{}}}", text(&t.spid), range(t.p_range, "pRange"), range(t.char_range, "charRange"));
                    }
                    f + "}"
                })
                .collect();
            let steps: Vec<String> = s.model.steps.iter().map(|x| format!("[{},{}]", x.auto, x.dur_ms)).collect();
            o + &effects.join(",") + "],\"dbg\":[" + &steps.join(",") + "],\"adv\":" + &tr.and_then(|t| t.adv_tm_ms).map_or("null".into(), |v| v.to_string()) + "}"
        })
        .collect();
    Ok(format!("{{\"durationMs\":{},\"slides\":[\n{}\n]}}\n", tl.duration_ms, slides.join(",\n")))
}

/// The slides of the two sides, in order, by their index in the deck.
fn pair<'a, 'b>(a: &'a [Slide<'a>], b: &'b [PlaybackSlide]) -> Vec<(Option<&'a Slide<'a>>, Option<&'b PlaybackSlide>)> {
    let mut out: Vec<_> = a.iter().map(|s| (Some(s), b.iter().find(|p| p.index as usize == s.index))).collect();
    out.extend(b.iter().filter(|p| !a.iter().any(|s| s.index == p.index as usize)).map(|p| (None, Some(p))));
    out
}

fn attr<'a>(tr: &'a TransitionInfo, key: &str) -> Option<&'a str> {
    tr.attrs.iter().find(|(k, _)| &**k == key).map(|(_, v)| &**v)
}

/// The transition: its times as PowerPoint names them, where it begins, and that ours covers the frames it is seen in.
fn enter(s: &Slide<'_>, p: &PlaybackSlide, tick: f64, name: &str, t: &mut Tally) {
    let ours = p.transition.as_ref();
    // a slide without a transition has the time of the last one it had
    let plain = ours.is_none_or(|x| matches!(&*x.kind, "none"));
    if let [effect, seconds, _, advance] = s.enter[..] {
        let ms = seconds.parse::<f64>().map_or(0.0, |v| v * 1000.0);
        if !plain {
            let got = ours.map_or(0.0, |x| x.dur_ms);
            t.add("enter", f64::from(u8::from((got - ms).abs() > 1.0)), || format!("{name}: {effect} of {ms} ms, ours {got}"));
        }
        let want = advance.parse::<f64>().ok().map(|v| v * 1000.0);
        let got = ours.and_then(|x| x.adv_tm_ms);
        let same = match (want, got) {
            (Some(a), Some(b)) => (a - b).abs() <= 1.0,
            (a, b) => a.is_none() && b.is_none(),
        };
        t.add("enter", f64::from(u8::from(!same)), || format!("{name}: on to the next after {want:?} ms, ours {got:?}"));
    }
    let start = p.start_ms / tick;
    if let Some((at, length)) = s.start {
        let off = at - start;
        t.add("starts", f64::from(u8::from(off.abs() > 0.5)), || format!("{name}: begins at frame {at}, ours {start:.1}"));
        if off.abs() > 0.5 {
            t.add("starts-by", off.abs(), || format!("{name}: {off:+.1} frames"));
        }
        let got = round(p.transition_ms / tick);
        t.add("starts-by", (got - length).abs(), || format!("{name}: a transition of {length} frames, ours {got}"));
    }
    if let Some((first, last, _)) = s.seen {
        // the first frame is still the old slide; the export draws the end of a transition for two frames more
        let end = start + p.transition_ms / tick;
        let early = max(0.0, start - first);
        let late = max(0.0, last - end - 2.0);
        t.add("seen", round(early + late), || format!("{name}: moves in frames {first} to {last}, ours {start:.0} to {end:.0}"));
    }
}

/// The effects as PowerPoint names them, and when anything moves.
fn effects(s: &Slide<'_>, p: &PlaybackSlide, model: &SlideModel, tick: f64, name: &str, t: &mut Tally) {
    let mut placed: Vec<&PlacedEffect> = p.effects.iter().filter(|e| e.step >= 0 && &*e.fx.preset_class != "mediacall").collect();
    // one that plays again is one effect
    placed.reverse();
    placed.dedup_by_key(|e| e.fx.node);
    placed.reverse();
    let named: Vec<&Vec<&str>> = s.fx.iter().filter(|f| !f[0].starts_with("Media")).collect();
    // the object model does not name the effects of a hand-made timing
    let short = if named.is_empty() { 0 } else { placed.len().abs_diff(named.len()) };
    t.add("fx", short as f64, || format!("{name}: {} effects for {}", placed.len(), named.len()));
    if placed.len() == named.len() {
        for (i, (f, e)) in named.iter().zip(&placed).enumerate() {
            let node = p.model.nodes.node(e.fx.node);
            let x = node.ctn_x();
            let trigger = match e.fx.node_type.as_deref() {
                Some("clickEffect") => "1",
                Some("withEffect") => "2",
                Some("afterEffect") => "3",
                _ => "",
            };
            let flags = f[5];
            let times = f[4].parse::<f64>().ok();
            let repeat = x.repeat.unwrap_or(1.0);
            // PowerPoint's duration is of one time; the letters and words of a text come one after another
            let ms = f[2].parse::<f64>().ok().map(|v| v * 1000.0 * times.unwrap_or(1.0) * if flags.contains('r') { 2.0 } else { 1.0 });
            let long = x.iterate.is_none() && ms.is_some_and(|ms| e.fx.dur_ms.is_finite() && (ms - e.fx.dur_ms).abs() > 1.5);
            t.add("fx", f64::from(u8::from(long)), || format!("{name}: effect {} takes {ms:?} ms, ours {}", i + 1, e.fx.dur_ms));
            let same = trigger == f[1]
                && flags.contains('x') == (&*e.fx.preset_class == "exit")
                && flags.contains('r') == (x.auto_rev == Some(true))
                && flags.contains('w') == (e.fx.fill.as_deref() == Some("remove"))
                && times.is_none_or(|n| (n - repeat).abs() < 0.01 || repeat.is_infinite());
            t.add("fx", f64::from(u8::from(!same)), || {
                format!("{name}: effect {} is {f:?}, ours {trigger} {} x{repeat} {:?}", i + 1, e.fx.preset_class, e.fx.fill)
            });
        }
    }
    let Some(moves) = &s.moves else { return };
    let drawn: Vec<usize> = (0..p.effects.len()).filter(|i| p.effects[*i].t0 < STEP_PENDING).collect();
    // the time of each effect, in frames
    let spans: Vec<(f64, f64, f64)> = p
        .effects
        .iter()
        .filter(|e| e.t0 < STEP_PENDING)
        .map(|e| {
            let end = min(min(e.t0 + e.fx.dur_ms, e.end_at.unwrap_or(f64::INFINITY)), p.end_ms - p.anim_start_ms);
            ((p.anim_start_ms + e.t0) / tick, (p.anim_start_ms + end) / tick, end - e.t0)
        })
        .collect();
    if p.model.media.is_some() {
        return; // a film moves all the time
    }
    // what is dimmed or hidden after its effect
    let after: Vec<f64> = p.effects.iter().filter_map(|e| Some((p.anim_start_ms + e.after_at?) / tick)).collect();
    let outside =
        |k: f64| !spans.iter().any(|(a, b, _)| k >= a - 1.0 && k <= b + 2.0) && !after.iter().any(|a| k >= a - 1.0 && k <= a + 2.0);
    let count = moves.iter().flat_map(|(a, b)| (*a as i64)..=(*b as i64)).filter(|k| outside(*k as f64)).count();
    t.add("moves", count as f64, || format!("{name}: moves in {moves:?}, ours {spans:.0?}"));
    for (i, (a, b, ms)) in spans.iter().enumerate() {
        let any = moves.iter().any(|(x, y)| *x <= b + 2.0 && *y >= a - 1.0);
        let still = !any && *ms > 100.0 && !changes_nothing(p, model, &p.effects[drawn[i]], tick);
        t.add("still", f64::from(u8::from(still)), || format!("{name}: nothing moves in effect {}, {a:.0} to {b:.0}", i + 1));
    }
}

/// An effect whose change the film cannot show: one that draws nothing, bold for text that is bold, or the fade of a shape so pale, or a change of the colour of a text so slow, that no frame changes a
/// point by the 9 levels (of the sum of red, green and blue) that `moves` counts.
fn changes_nothing(p: &PlaybackSlide, model: &SlideModel, e: &PlacedEffect, tick: f64) -> bool {
    // PowerPoint plays it for its time without drawing it
    let Some(target) = &e.fx.target else { return true };
    let Some(shape) = model.shapes.iter().find(|s| s.id == target.spid) else { return false };
    if target.sub.as_deref() == Some("bg") && shape.fill.as_ref().is_none_or(|f| f.color.is_none()) {
        return true;
    }
    let runs = || shape.tx_body.iter().flat_map(|b| &b.paragraphs).flat_map(|p| &p.runs);
    let arena = &p.model.nodes;
    let parts = arena.kids(arena.node(e.fx.node));
    let bold = |n: &uo_pptx::timing::TimeNode| {
        n.bhvr().set_to.as_deref() == Some("bold") && n.bhvr().attr_names.iter().flatten().all(|a| &**a == "style.fontWeight")
    };
    if !parts.is_empty() && parts.iter().all(|n| bold(arena.node(*n))) {
        return runs().all(|r| r.bold == Some(true));
    }
    let distance = |a: Rgb, b: Rgb| (0..3).map(|i| (a[i] - b[i]).abs()).sum::<f64>();
    let slow = |far: f64| far * tick / e.fx.dur_ms <= 9.0;
    let colour = |c: Option<&uo_dml_render::CssColor>| rgb(c?.as_str());
    if let [part] = parts
        && let n = arena.node(*part)
        && &*n.tag == "animClr"
        && n.bhvr().attr_names.iter().flatten().all(|a| &**a == "style.color")
    {
        // no point of a letter is farther from its next colour than the two colours are
        let from = runs().next().and_then(|r| colour(r.color.as_ref()));
        return matches!((from, colour(n.bhvr().to_color.as_ref())), (Some(a), Some(b)) if slow(distance(a, b)));
    }
    let solid = |f: Option<&uo_dml_render::model::Fill>| f.and_then(|f| colour(f.color.as_ref()));
    let (Some(fill), None) = (solid(shape.fill.as_deref()), runs().next()) else { return false };
    let back = solid(model.bg.as_ref()).unwrap_or([255.0; 3]);
    e.fx.filter.as_deref() == Some("fade") && slow(distance(fill, back))
}

/// A slide on stage.
struct Stage<'a> {
    p: &'a PlaybackSlide,
    model: &'a Arc<SlideModel>,
    size: (f64, f64),
    tick: f64,
}

/// What is seen of a shape: how much of it, the box around it (points), and that a filter is half way.
struct Seen {
    part: f64,
    edges: Option<[f64; 4]>,
    filtered: bool,
    /// So pale that the film may show it or not.
    faint: bool,
}

impl<'a> Stage<'a> {
    fn ms(&self, k: i64) -> f64 {
        k as f64 * self.tick - self.p.anim_start_ms
    }

    /// The shapes with an effect that plays by itself, in the order of the effects.
    fn targets(&self) -> Vec<&'a str> {
        let mut out: Vec<&str> = Vec::new();
        for e in self.p.effects.iter().filter(|e| e.step != -2) {
            if let Some(t) = &e.fx.target
                && !out.contains(&&*t.spid)
            {
                out.push(&t.spid);
            }
        }
        out
    }

    fn hooks(&self, ids: &[&str], ms: f64) -> Option<ShapeHooks<'a>> {
        let bg = self.p.model.anim_bg.as_deref().unwrap_or(&[]);
        let anim_bg = |spid: &str| bg.iter().any(|b| &**b == spid);
        shape_anim_hooks(&self.p.effects, &self.p.model.nodes, ids, ms, &ShapeAnimContext { anim_bg: Some(&anim_bg), ..Default::default() })
    }

    fn base(&self, spid: &str) -> Option<AnimBase> {
        let x = self.model.shapes.iter().find(|s| &*s.id == spid)?.xfrm.as_ref()?;
        let (w, h) = (self.size.0, self.size.1);
        Some(AnimBase {
            x: (x.x + x.cx / 2.0) / w,
            y: (x.y + x.cy / 2.0) / h,
            w: x.cx / w,
            h: x.cy / h,
            rot: x.rot.map(|r| r / 60000.0),
            ..AnimBase::default()
        })
    }

    /// The state of the body of a shape: its own, and the one of its background when the letters come one by one.
    fn state(&self, spid: &str, base: &AnimBase, k: i64, caches: &mut AnimCaches) -> Option<PartState> {
        let hooks = self.hooks(&[spid], self.ms(k))?;
        let all = hooks.all(base, caches);
        if all.visible { hooks.bg(base, caches).or(Some(all)) } else { Some(all) }
    }

    fn track(&self, track: &Track<'_>, name: &str, caches: &mut AnimCaches, t: &mut Tally) {
        let targets = self.targets();
        let Some((spid, mut base)) = targets.get(track.nth).and_then(|s| Some((*s, self.base(s)?))) else {
            t.add("parts", track.part.len() as f64, || format!("{name}: no shape for track {}", track.nth));
            return;
        };
        let round = self.model.shapes.iter().any(|s| &*s.id == spid && s.geom.as_deref() == Some("roundRect"));
        let corner = if round { 1.0 / 6.0 } else { 0.0 };
        let hex = |c: Rgb| uo_dml_render::CssColor::new(&format!("#{:02X}{:02X}{:02X}", c[0] as u8, c[1] as u8, c[2] as u8));
        base.fill = Some(hex(track.fill));
        let what = format!("{name}, shape {} ({})", track.nth + 1, track.kinds);
        // a frame in which another shape is over this one, or under it, is not compared
        let others: Vec<(&str, AnimBase)> = targets.iter().filter(|o| **o != spid).filter_map(|o| Some((*o, self.base(o)?))).collect();
        let rest = seen(
            &PartState {
                visible: true,
                opacity: 1.0,
                sx: 1.0,
                sy: 1.0,
                x: base.x,
                y: base.y,
                w: base.w,
                h: base.h,
                ..PartState::default()
            },
            &base,
            0.0,
        )
        .edges;
        let mut clear: BTreeMap<i64, bool> = BTreeMap::new();
        let mut hidden = false;
        let mut state = |k: i64, caches: &mut AnimCaches| {
            let st = self.state(spid, &base, k, caches)?;
            // a shape that is not seen: in its place
            let mine = seen(&st, &base, 0.0).edges.or(rest);
            let free = *clear.entry(k).or_insert_with(|| {
                !others.iter().any(|(o, b)| {
                    let other = self.state(o, b, k, caches).and_then(|s| seen(&s, b, 0.0).edges);
                    matches!((mine, other), (Some(m), Some(o)) if m[0] < o[2] && o[0] < m[2] && m[1] < o[3] && o[1] < m[3])
                })
            });
            hidden |= !free;
            free.then_some(st)
        };
        for (i, want) in track.part.iter().enumerate() {
            let k = track.first + i as i64;
            let Some(st) = state(k, caches) else { continue };
            if st.fill_color.is_some() {
                continue; // the part is measured by the colour
            }
            let got = seen(&st, &base, corner);
            let unseen = *want == 0.0 && got.faint;
            if !got.filtered && !unseen && (got.part - want).abs() > PART {
                t.add("parts", 1.0, || format!("{what}: {want:.2} seen in frame {k}, ours {:.2}", got.part));
                t.add("parts-by", (got.part - want).abs(), String::new);
            }
        }
        for (k, want) in &track.boxes {
            let Some(st) = state(*k, caches) else { continue };
            let got = seen(&st, &base, corner);
            if got.filtered || st.fill_color.is_some() {
                continue;
            }
            let off = match (want, got.edges) {
                (Some(w), Some(g)) => w.iter().zip(g).map(|(a, b)| (a - min(960.0, max(0.0, b))).abs()).fold(0.0, max),
                // too little to be seen, or on the point of it
                (None, Some(_)) if got.part < 0.15 => 0.0,
                (Some(_), None) | (None, Some(_)) if got.faint => 0.0,
                // a sliver at the edge of the slide is an edge that is off by its width
                (Some(b), None) => sliver(b).unwrap_or(30.0),
                (None, Some(b)) => sliver(&b).unwrap_or(30.0),
                (None, None) => 0.0,
            };
            if off > EDGE {
                t.add("boxes", 1.0, || format!("{what}: {want:?} in frame {k}, ours {:.0?}", got.edges));
                t.add("boxes-by", off, String::new);
            }
        }
        for (k, want) in &track.tones {
            let Some(st) = state(*k, caches) else { continue };
            let fill = st.fill_color.as_ref().and_then(|c| rgb(c.as_str())).unwrap_or(track.fill);
            let a = if st.visible { st.opacity * shown(&st) } else { 0.0 };
            let off = (0..3).map(|i| (track.back[i] + (fill[i] - track.back[i]) * a - want[i]).abs()).fold(0.0, max);
            t.add("tones", f64::from(u8::from(off > TONE)), || format!("{what}: {want:?} in frame {k}, ours {fill:.0?} at {a:.2}"));
        }
        t.in_part |= hidden;
    }

    /// The text of the slide: each letter weighs as much as its size, and what is hidden, half seen or out of the slide less.
    fn ink(&self, first: i64, want: &[f64], name: &str, caches: &mut AnimCaches, t: &mut Tally) {
        for (i, want) in want.iter().enumerate() {
            let k = first + i as i64;
            let (mut all, mut seen_) = (0.0, 0.0);
            for s in self.model.shapes.iter().filter(|s| s.xfrm.as_ref().is_some_and(|x| (x.y + x.cy / 2.0) / self.size.1 > 0.15)) {
                let (Some(body), Some(base)) = (&s.tx_body, self.base(&s.id)) else { continue };
                let hooks = self.hooks(&[&s.id], self.ms(k));
                let whole = hooks.as_ref().map(|h| h.all(&base, caches));
                let letters: Vec<Vec<usize>> = body.paragraphs.iter().map(|p| words(p, hooks.as_ref())).collect();
                let count = letters.iter().map(Vec::len).sum::<usize>() as u32;
                let (mut nth, n) = (0u32, body.paragraphs.len() as f64);
                for (pi, units) in letters.iter().enumerate() {
                    let size = body.paragraphs[pi].runs.iter().find_map(|r| r.sz).unwrap_or(18.0);
                    // a pale text is less ink
                    let dark =
                        body.paragraphs[pi].runs.iter().find_map(|r| Some(contrast(rgb(r.color.as_ref()?.as_str())?))).unwrap_or(1.0);
                    // the box of the paragraph: its share of the height of the text
                    let of = AnimBase { y: base.y - base.h / 2.0 + base.h * (pi as f64 + 0.5) / n, h: base.h / n, ..base.clone() };
                    let para = hooks.as_ref().and_then(|h| h.para(pi as u32, &of, caches));
                    for (ui, len) in units.iter().enumerate() {
                        let unit = UnitRef { para: pi as u32, k: nth, count, k_para: ui as u32, count_para: units.len() as u32 };
                        nth += 1;
                        let part = hooks.as_ref().and_then(|h| h.unit_state(unit, &of, None, caches));
                        let ink = *len as f64 * size * size * dark;
                        all += ink;
                        seen_ += ink * [&whole, &para, &part].into_iter().flatten().map(ink_of).product::<f64>();
                    }
                }
            }
            if all <= 0.0 {
                return;
            }
            let got = seen_ / all;
            if (got - want).abs() > INK {
                t.add("ink", 1.0, || format!("{name}: {want:.2} of the text in frame {k}, ours {got:.2}"));
                t.add("ink-by", (got - want).abs(), String::new);
            }
        }
    }

    /// A GIF goes on by itself from the start of the animations, on the clock of the film.
    fn gifs(&self, gifs: &[Vec<(i64, &str)>], delays: &[f64], name: &str, t: &mut Tally) {
        let end = round(self.p.end_ms / self.tick) as i64;
        for runs in gifs {
            for (i, (from, what)) in runs.iter().enumerate() {
                for k in *from..runs.get(i + 1).map_or(end - 1, |r| r.0) {
                    let Ok(n) = what.trim_end_matches(['+', '=']).parse::<f64>() else { continue };
                    let shown = n + if what.ends_with('+') { (k - from) as f64 } else { 0.0 };
                    // one frame of the film before and after: the change is seen with the next picture
                    let near = [-1.0, 0.0, 1.0]
                        .map(|o| uo_pptx::media::gif_frame_at(delays, self.ms(k) + o * self.tick, f64::INFINITY) as f64 + 1.0);
                    t.add("film", f64::from(u8::from(!near.contains(&shown))), || {
                        format!("{name}: the GIF shows {shown} in frame {k}, ours {}", near[1])
                    });
                }
            }
        }
    }

    /// The films that show the number of each frame: the one shown is the one the clock of the media asks for.
    fn films(&self, films: &[Vec<(i64, &str)>], clock: &MediaClock, name: &str, t: &mut Tally) {
        let film = |m: &&uo_pptx::timing::SlideMediaInfo| m.kind != uo_dml_render::model::MediaKind::Audio;
        let media: Vec<_> = self.p.model.media.as_deref().unwrap_or(&[]).iter().filter(film).collect();
        let end = round(self.p.end_ms / self.tick) as i64;
        let arena = &self.p.model.nodes;
        for (runs, mi) in films.iter().zip(&media) {
            let shape = self.model.shapes.iter().find(|s| s.id == mi.spid).and_then(|s| s.x().media.as_ref());
            let trim = shape.and_then(|m| m.trim).map_or(0.0, |t| t.0);
            for (i, (from, what)) in runs.iter().enumerate() {
                let to = runs.get(i + 1).map_or(end - 1, |r| r.0);
                let number = what.trim_end_matches(['+', '=']).parse::<f64>().ok();
                for k in *from..to {
                    let ms = self.ms(k);
                    let st = media_state_at(arena, &self.p.effects, &mi.spid, ms, clock, mi.loop_ == Some(true));
                    let gone = media_shape_opacity(arena, &self.p.effects, &self.p.model, &mi.spid, ms, clock) <= 0.0;
                    let still = !st.started || (st.ended == Some(true) && mi.rewind == Some(true));
                    let alpha = media_fade_alpha(shape.and_then(|m| m.fade), st.time_sec * 1000.0, st.dur_ms);
                    let ours = ((st.time_sec + trim / 1000.0) * 30.0 + 0.5).floor() + 1.0;
                    let off = match number {
                        _ if gone || *what == "-" => f64::from(u8::from(gone != (*what == "-"))) * 5.0,
                        None => 0.0,
                        // the poster: some frame that stands
                        Some(_) if still || alpha < 0.03 => f64::from(u8::from(!what.ends_with('='))) * 5.0,
                        // half of the poster is in the picture
                        Some(_) if alpha < 0.97 => 0.0,
                        // the file has 120 frames
                        Some(n) => (n + if what.ends_with('+') { (k - from) as f64 } else { 0.0 } - min(ours, 120.0)).abs(),
                    };
                    if off > FILM {
                        t.add("film", 1.0, || {
                            format!("{name}: {what} from {from} in frame {k}, ours {ours} (on stage: {}, playing: {})", !gone, !still)
                        });
                        t.add("film-by", off, String::new);
                    }
                }
            }
        }
    }
}

/// The delay of each frame of a GIF (ms).
fn delays(gif: &[u8]) -> Vec<f64> {
    let control = |w: &&[u8]| w.starts_with(&[0x21, 0xf9, 4]);
    gif.windows(6).filter(control).map(|w| f64::from(u16::from_le_bytes([w[4], w[5]])) * 10.0).collect()
}

/// The letters (or words) of a paragraph, by their length without spaces.
fn words(p: &uo_dml_render::model::Paragraph, hooks: Option<&ShapeHooks<'_>>) -> Vec<usize> {
    let text: String = p.runs.iter().map(|r| &*r.text).collect();
    match hooks.and_then(ShapeHooks::unit_info) {
        Some(u) if u.letters => text.chars().filter(|c| !is_js_space(*c)).map(|_| 1).collect(),
        _ => split_js_space(&text).filter(|w| !w.is_empty()).map(|w| w.chars().count()).collect(),
    }
}

/// How far a colour is from the background of the decks of text (F4F4F0): 1 is the ink of their text (1E1E1E).
fn contrast(c: Rgb) -> f64 {
    min(1.0, max(0.0, (728.0 - c.iter().sum::<f64>()) / 638.0))
}

/// How much of the ink of a part is on the slide.
fn ink_of(st: &PartState) -> f64 {
    if !st.visible {
        return 0.0;
    }
    let (y, h) = (st.y + st.my, st.h * st.sy.abs());
    let on = if h > 0.0 { min(1.0, max(0.0, (1.0 - (y - h / 2.0)) / h)) } else { 0.0 };
    // a colour that is paler than the text (the effects that dim it)
    let pale = st.text_color.as_ref().and_then(|c| rgb(c.as_str())).map_or(1.0, contrast);
    st.opacity * shown(st) * on * st.sx.abs() * pale
}

/// The filters of a state as an opacity: a fade is one; of the others, all or nothing at their ends.
fn shown(st: &PartState) -> f64 {
    st.filters.iter().map(|f| if &*f.transition == "out" { 1.0 - f.p } else { f.p }).product()
}

/// How wide a box at an edge of the slide is, off that edge.
fn sliver([x0, y0, x1, y1]: &[f64; 4]) -> Option<f64> {
    let to = [(*x0 <= 0.0, x1 - x0), (*x1 >= 960.0, x1 - x0), (*y0 <= 0.0, y1 - y0), (*y1 >= 540.0, y1 - y0)];
    to.into_iter().filter(|(at, _)| *at).map(|(_, w)| w).reduce(min)
}

/// The part of a convex outline that is on the slide of 960 x 540 points, less a margin.
fn on_slide(mut outline: Vec<(f64, f64)>, margin: f64) -> Vec<(f64, f64)> {
    // how far a point is inside of each side
    let sides: [fn((f64, f64)) -> f64; 4] = [|p| p.0, |p| 960.0 - p.0, |p| p.1, |p| 540.0 - p.1];
    for side in sides {
        let mut cut = Vec::with_capacity(outline.len() + 2);
        for (i, b) in outline.iter().enumerate() {
            let a = outline[(i + outline.len() - 1) % outline.len()];
            let (da, db) = (side(a) - margin, side(*b) - margin);
            if (da < 0.0) != (db < 0.0) {
                let t = da / (da - db);
                cut.push((a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t));
            }
            if db >= 0.0 {
                cut.push(*b);
            }
        }
        outline = cut;
    }
    outline
}

fn area(outline: &[(f64, f64)]) -> f64 {
    let next = |i: usize| outline[(i + 1) % outline.len()];
    outline.iter().enumerate().map(|(i, a)| a.0 * next(i).1 - next(i).0 * a.1).sum::<f64>().abs() / 2.0
}

/// What is seen of a box of one colour in a state: its outline, moved as the painter moves it and cut at the edges of the slide. `corner` is the
/// part of its smaller side that its corners round.
fn seen(st: &PartState, base: &AnimBase, corner: f64) -> Seen {
    let hidden = Seen { part: 0.0, edges: None, filtered: false, faint: false };
    let filtered = st.filters.iter().any(|f| {
        let name = f.filter.split('(').next().unwrap_or_default();
        name != "fade" && f.p > 0.0 && f.p < 1.0
    });
    let kx = if base.w > 0.0 { st.w / base.w } else { 1.0 } * st.sx;
    let ky = if base.h > 0.0 { st.h / base.h } else { 1.0 } * st.sy;
    let a = st.opacity * shown(st);
    let faint = a > 0.0 && a < 0.16;
    let hidden = Seen { faint, ..hidden };
    if !st.visible || a <= 0.0 || !kx.is_finite() || !ky.is_finite() || kx.abs() < 1e-4 || ky.abs() < 1e-4 {
        return Seen { filtered, ..hidden };
    }
    // points of a slide of 960 x 540
    let (w, h) = (base.w * 960.0 * kx, base.h * 540.0 * ky);
    let (cx, cy) = ((st.x + st.mx) * 960.0, (st.y + st.my) * 540.0);
    let turn = st.rot * std::f64::consts::PI / 180.0;
    let (sin, cos) = (sin(turn), cos(turn));
    // the outline, a corner in steps of 15 degrees, and the part of it that is on the slide
    let (rx, ry) = (corner * min(base.w * 960.0, base.h * 540.0) * kx.abs(), corner * min(base.w * 960.0, base.h * 540.0) * ky.abs());
    let steps = if corner > 0.0 { 6 } else { 0 };
    let mut outline = Vec::with_capacity(28);
    for (i, (h_side, v_side)) in [(1.0, 1.0), (-1.0, 1.0), (-1.0, -1.0), (1.0, -1.0)].into_iter().enumerate() {
        for k in 0..=steps {
            let angle = (i as f64 + if steps > 0 { f64::from(k) / f64::from(steps) } else { 0.0 }) * std::f64::consts::FRAC_PI_2;
            let (c, s) = if steps > 0 { (uo_jsnum::math::cos(angle), uo_jsnum::math::sin(angle)) } else { (h_side, v_side) };
            let (u, v) = (h_side * (w.abs() / 2.0 - rx) + rx * c, v_side * (h.abs() / 2.0 - ry) + ry * s);
            let u = u + st.shear * v;
            outline.push((cx + u * cos - v * sin, cy + u * sin + v * cos));
        }
    }
    let all = area(&outline);
    // a cell of the film (3 pt) shows what covers half of it, so not the point of a wedge at the edge of the slide
    let bounds = on_slide(outline.clone(), 1.5);
    let on = on_slide(outline, 0.0);
    if bounds.is_empty() || all <= 0.0 {
        return Seen { filtered, ..hidden };
    }
    let mut e = [f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY];
    for (x, y) in &bounds {
        e = [min(e[0], *x), min(e[1], *y), max(e[2], *x), max(e[3], *y)];
    }
    let share = area(&on) / all;
    // a shape grown past its own size is seen whole
    let part = min(1.0, share * kx.abs() * ky.abs() * a);
    // under an eighth of the colour the film does not show it, nor a sliver of a pixel
    let edges = (a > 0.13 && e[2] - e[0] > 4.0 && e[3] - e[1] > 4.0).then_some(e);
    Seen { part, edges, filtered, faint }
}

/// The timing models of a deck, for the live show.
fn models(deck: &mut Deck) -> Vec<Option<Arc<uo_pptx::timing::TimingModel>>> {
    deck.timing_models()
}

/// The attribute reader the show uses.
fn direction(tr: Option<&TransitionInfo>) -> Option<&str> {
    tr.and_then(|t| attr(t, "dir"))
}

#[cfg(all(test, not(debug_assertions)))]
mod tests {
    use super::Playback;
    use uo_testkit::corpus::{Case, Library, load};

    fn case(group: &str, name: &str) -> Case {
        let dir = crate::corpus();
        let cases = load(&dir.join(format!("playback/{group}.uoc")), &Library::open(&dir).unwrap()).unwrap();
        cases.into_iter().find(|c| c.name == name).unwrap()
    }

    /// The distance `key` of a document whose record is changed line by line.
    fn off(mut c: Case, key: &str, change: impl Fn(&str) -> String) -> f64 {
        let record = if c.record("show").is_some() { "show" } else { "office" };
        let text = c.record(record).unwrap().lines().map(|l| change(l) + "\n").collect();
        c.set_record(record, Some(text));
        Playback.check(&c).unwrap().off.iter().find(|(k, _)| k == key).map_or(0.0, |(_, v)| *v)
    }

    #[test]
    fn a_change_in_what_powerpoint_did_is_a_distance() {
        let same = |l: &str| l.to_owned();
        let tempo = || case("decks", "pb-tempo");
        assert_eq!(off(tempo(), "starts", same), 0.0);
        // the third slide 3 frames later, an effect half as long, another trigger, a shape that stays hidden
        assert_eq!(off(tempo(), "starts", |l| l.replace("start 211.1 ", "start 214.1 ")), 1.0);
        assert_eq!(off(tempo(), "fx", |l| l.replace("fx Wipe 3 1 0 1 -", "fx Wipe 3 0.5 0 1 -")), 1.0);
        assert_eq!(off(tempo(), "fx", |l| l.replace("fx Zoom 2 1 0.5 1 -", "fx Zoom 3 1 0.5 1 -")), 1.0);
        let parts = off(tempo(), "parts", same);
        assert!(off(tempo(), "parts", |l| if l.starts_with("part ") { "part 0*60;".into() } else { l.into() }) > parts + 100.0);
        assert!(off(tempo(), "frames", |l| l.replace("frames 1558", "frames 1560")) > 1.0);
        let films = |l: &str| l.replace(" 39:2+ ", " 45:2+ ");
        assert!(off(case("probes", "media-probe"), "film", films) > off(case("probes", "media-probe"), "film", same) + 50.0);
        assert_eq!(off(case("probes", "f5-rules"), "show", |l| l.replace("6500 auto 2 2", "6000 auto 2 2")), 1.0);
    }
}
