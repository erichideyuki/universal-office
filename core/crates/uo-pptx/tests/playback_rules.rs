//! What PowerPoint's films say of the effects that play (`uo-pptx.md`, "Playback measured on the films"): the easing, the bounce, the
//! after-effects, the repetition until the next click, the hue that goes round and the movement in two parts.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use uo_dml_render::CssColor;
use uo_jsnum::math;
use uo_opc::xml::{CharRefPolicy, ContentPi, ParseOptions, parse};
use uo_pptx::Limits;
use uo_pptx::anim::{AnimBase, PartState};
use uo_pptx::anim_engine::{AnimCaches, ShapeAnimContext, ease, ease_bounce, shape_anim_hooks};
use uo_pptx::playback::{PlaybackOptions, PlaybackTimeline, build_playback_timeline};
use uo_pptx::show::{SlideShow, SlideShowAction, SlideShowOptions};
use uo_pptx::timing::TimingModel;
use uo_pptx::timing_parse::{TimingInputs, parse_slide_timing};

/// A slide whose main sequence has these effects, each one its own click: (attributes of its `p:cTn`, its behaviours, the rest).
fn model(ts: bool, transition: &str, effects: &[(&str, &str, &str)]) -> TimingModel {
    let steps: String = effects
        .iter()
        .map(|(attrs, kids, rest)| {
            format!(
                r#"<p:par><p:cTn fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn presetID="1" nodeType="clickEffect" {attrs}><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{kids}</p:childTnLst>{rest}</p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>"#
            )
        })
        .collect();
    let text = format!(
        r#"<p:sld xmlns:p="p" xmlns:a="a" xmlns:p14="p14">{transition}<p:timing><p:tnLst><p:par><p:cTn nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn nodeType="mainSeq"><p:childTnLst>{steps}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>"#
    );
    let opts = ParseOptions { content_pi: ContentPi::Skip, bad_char_ref: CharRefPolicy::Replace, ..ParseOptions::LENIENT };
    let doc = parse(&text, &opts).unwrap();
    let units = |_: Option<&uo_pptx::timing::AnimTarget>, _: &str| 1.0;
    let color = |_: uo_opc::xml::Element<'_>| Some(CssColor::new("#112233"));
    let background = |_: &str| true;
    parse_slide_timing(
        doc.root(),
        &TimingInputs { units: &units, color: Some(&color), has_background: Some(&background), ts },
        &Limits::default(),
    )
}

fn behaviour(tag: &str, attrs: &str, time: &str, name: &str, rest: &str) -> String {
    format!(
        r#"<p:{tag} {attrs}><p:cBhvr><p:cTn {time}><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="4"/></p:tgtEl><p:attrNameLst><p:attrName>{name}</p:attrName></p:attrNameLst></p:cBhvr>{rest}</p:{tag}>"#
    )
}

fn timeline(m: TimingModel) -> PlaybackTimeline {
    build_playback_timeline(&[Some(Arc::new(m))], &PlaybackOptions { default_slide_ms: Some(6000.0), ..PlaybackOptions::default() })
}

/// The shape at `ms` of its slide.
fn at(tl: &PlaybackTimeline, ms: f64) -> PartState {
    let ps = &tl.slides[0];
    let base = AnimBase { x: 0.5, y: 0.5, w: 0.2, h: 0.1, rot: None, fill: Some(CssColor::new("#ff0000")), line: None, text: None };
    let hooks = shape_anim_hooks(&ps.effects, &ps.model.nodes, &["4"], ms, &ShapeAnimContext::default());
    hooks.unwrap().all(&base, &mut AnimCaches::new())
}

const SHOW: &str = r#"<p:set><p:cBhvr><p:cTn dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="4"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>"#;

#[test]
fn a_smooth_start_and_end_are_half_cosines() {
    for i in 0..=20 {
        let t = f64::from(i) / 20.0;
        let want = t - math::sin(2.0 * std::f64::consts::PI * t) / (2.0 * std::f64::consts::PI);
        assert!((ease(t, 0.5, 0.5) - want).abs() < 1e-12);
        assert!((ease(t, 0.0, 0.0) - t).abs() < 1e-12);
    }
    // the speed in the middle has no jump
    let (a, d) = (0.2, 0.3);
    for t in [a, 1.0 - d] {
        assert!((ease(t + 1e-6, a, d) - 2.0 * ease(t, a, d) + ease(t - 1e-6, a, d)).abs() < 1e-9);
    }
}

#[test]
fn a_bounce_goes_past_the_end_and_comes_back_to_it() {
    let b = 0.38;
    assert!(ease_bounce(1.0 - b, 0.5, b) > 0.999_999);
    let after: Vec<f64> = (0..=100).map(|i| ease_bounce(1.0 - b + b * f64::from(i) / 100.0, 0.5, b)).collect();
    assert!(after.iter().any(|w| *w > 1.02) && after.iter().any(|w| *w < 0.998));
    assert!((after[100] - 1.0).abs() < 1e-9);
}

#[test]
fn an_after_effect_dims_the_shape_or_hides_it_on_the_next_click() {
    let dim =
        behaviour("animClr", "", r#"dur="1" fill="hold" masterRel="nextClick""#, "ppt_c", r#"<p:to><a:srgbClr val="112233"/></p:to>"#);
    let hide = behaviour(
        "set",
        "",
        r#"dur="1" fill="hold" masterRel="nextClick""#,
        "style.visibility",
        r#"<p:to><p:strVal val="hidden"/></p:to>"#,
    );
    let entr = r#"presetClass="entr" fill="hold""#;
    let sub = |x: &str| format!("<p:subTnLst>{x}</p:subTnLst>");
    let other = SHOW.replace("spid=\"4\"", "spid=\"5\"");
    for ts in [false, true] {
        let tl = timeline(model(ts, "", &[(entr, SHOW, &sub(&dim)), (entr, &other, "")]));
        let next = tl.slides[0].effects[1].t0;
        assert_eq!(at(&tl, next - 5.0).fill_color, None);
        assert_eq!(at(&tl, next + 5.0).fill_color.as_ref().map(CssColor::as_str), if ts { None } else { Some("#112233") });
        let tl = timeline(model(ts, "", &[(entr, SHOW, &sub(&hide)), (entr, &other, "")]));
        let next = tl.slides[0].effects[1].t0;
        assert!(at(&tl, next - 5.0).visible);
        assert_eq!(at(&tl, next + 5.0).visible, ts);
        // the last effect: one more click takes it away
        let m = model(ts, "", &[(entr, SHOW, &sub(&hide))]);
        assert_eq!(m.steps.len(), if ts { 1 } else { 2 });
    }
}

#[test]
fn a_hue_that_goes_clockwise_by_a_negative_angle_goes_the_long_way() {
    let turn = r#"<p:animClr clrSpc="hsl" dir="cw"><p:cBhvr><p:cTn dur="1000" fill="hold"/><p:tgtEl><p:spTgt spid="4"/></p:tgtEl><p:attrNameLst><p:attrName>fillcolor</p:attrName></p:attrNameLst></p:cBhvr><p:by><p:hsl h="-7200000" s="0" l="0"/></p:by></p:animClr>"#;
    let half = |ts: bool| {
        let tl = timeline(model(ts, "", &[(r#"presetClass="emph" fill="hold""#, turn, "")]));
        let t0 = tl.slides[0].effects[0].t0;
        at(&tl, t0 + 500.0).fill_color.unwrap().as_str().to_ascii_lowercase()
    };
    // red, half of 240 degrees on: green; the frozen TS went 60 degrees back: magenta
    assert_eq!((half(false).as_str(), half(true).as_str()), ("#00ff00", "#ff00ff"));
}

#[test]
fn the_second_movement_of_an_exit_begins_where_the_first_left_the_shape() {
    let step = |delay: u32, to: &str| {
        format!(
            r#"<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn dur="500"><p:stCondLst><p:cond delay="{delay}"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="4"/></p:tgtEl><p:attrNameLst><p:attrName>ppt_x</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="ppt_x"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="{to}"/></p:val></p:tav></p:tavLst></p:anim>"#
        )
    };
    let kids = step(0, "ppt_x-0.1") + &step(500, "ppt_x+0.4");
    let x = |ts: bool, ms: f64| {
        let tl = timeline(model(ts, "", &[(r#"presetClass="exit" fill="hold""#, &kids, "")]));
        at(&tl, tl.slides[0].effects[0].t0 + ms).x
    };
    assert!((x(false, 250.0) - 0.45).abs() < 1e-9);
    assert!((x(false, 750.0) - (0.4 + 0.2)).abs() < 1e-9, "{}", x(false, 750.0));
    assert!((x(true, 750.0) - (0.5 + 0.2)).abs() < 1e-9);
}

#[test]
fn a_first_slide_with_a_plain_cut_has_one_frame_less() {
    let export =
        PlaybackOptions { tick_ms: Some(33.0), transition_fps: Some(30.0), default_slide_ms: Some(990.0), use_timings: Some(true) };
    let start = |ts: bool| {
        let m = model(ts, "<p:transition><p:cut/></p:transition>", &[(r#"presetClass="entr" fill="hold""#, SHOW, "")]);
        build_playback_timeline(&[Some(Arc::new(m))], &export).slides[0].anim_start_ms
    };
    assert!((start(true) - start(false) - 33.0).abs() < 1e-9);
}

/// An effect that hides its shape afterwards: at its end, or on the next click.
fn then_hidden(when: &str) -> String {
    let hide = behaviour(
        "set",
        "",
        &format!(r#"dur="1" fill="hold" masterRel="{when}""#),
        "style.visibility",
        r#"<p:to><p:strVal val="hidden"/></p:to>"#,
    );
    format!("<p:subTnLst>{hide}</p:subTnLst>")
}

#[test]
fn an_effect_repeated_until_the_next_click_hides_its_shape_when_the_click_ends_it() {
    let until = r#"presetClass="emph" fill="hold" repeatCount="indefinite""#;
    let rest = format!(
        r#"<p:endCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:endCondLst>{}"#,
        then_hidden("sameClick")
    );
    let turn = behaviour("animRot", r#"by="21600000""#, r#"dur="1000" fill="hold""#, "r", "");
    let other = SHOW.replace("spid=\"4\"", "spid=\"5\"");
    let tl = timeline(model(false, "", &[(until, &turn, &rest), (r#"presetClass="entr" fill="hold""#, &other, "")]));
    let next = tl.slides[0].effects[1].t0;
    assert!(at(&tl, next - 5.0).visible);
    assert!(!at(&tl, next + 5.0).visible);
}

#[test]
fn the_live_show_hides_on_the_click_and_going_back_shows_again() {
    let m = Arc::new(model(false, "", &[(r#"presetClass="entr" fill="hold""#, SHOW, &then_hidden("nextClick"))]));
    let mut show = SlideShow::new(vec![Some(m.clone()), Some(m)], 0.0, 0.0, SlideShowOptions::default());
    let seen = |show: &SlideShow, now: f64| {
        let f = show.frame(now);
        let ps = f.slide.unwrap();
        let base = AnimBase { x: 0.5, y: 0.5, w: 0.2, h: 0.1, rot: None, fill: None, line: None, text: None };
        let hooks = shape_anim_hooks(&ps.effects, &ps.model.nodes, &["4"], f.anim_ms, &ShapeAnimContext::default());
        hooks.unwrap().all(&base, &mut AnimCaches::new()).visible
    };
    assert!(!seen(&show, 50.0));
    assert_eq!(show.next(100.0, true), SlideShowAction::Step);
    assert!(seen(&show, 200.0) && show.wake_at(200.0).is_infinite());
    assert_eq!(show.next(300.0, true), SlideShowAction::Step);
    assert!(!seen(&show, 300.0));
    assert_eq!(show.prev(400.0), SlideShowAction::Step);
    assert!(seen(&show, 500.0));
    show.next(600.0, true);
    assert_eq!(show.next(700.0, true), SlideShowAction::Slide);
    // back to it: as it ended
    assert_eq!(show.prev(800.0), SlideShowAction::Slide);
    assert!(!seen(&show, 900.0));
}

#[test]
fn a_transition_longer_than_its_type_does_not_stop_the_clock_of_the_show() {
    let long = format!(r#"<p:transition p14:dur="{0}" advTm="{0}"><p:fade/></p:transition>"#, "9".repeat(400));
    let m = Arc::new(model(false, &long, &[(r#"presetClass="entr" fill="hold""#, SHOW, "")]));
    let mut show = SlideShow::new(vec![Some(m)], 0.0, 0.0, SlideShowOptions::default());
    assert_eq!(show.next(100.0, true), SlideShowAction::Transition);
    let f = show.frame(150.0);
    assert!((f.anim_ms - 50.0).abs() < 1e-3 && f.transition_progress >= 1.0, "{} {}", f.anim_ms, f.transition_progress);
}
