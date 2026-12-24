//! The slide show the presenter leads (F5): the `!show` record is what PowerPoint answered to each command, or did by itself.
//!
//! ```text
//! 2990 run 1 0                    ms on the clock of the test, what happened, the slide on stage and its clicks given
//! 9580 goto:2 2 0                 commands: goto:N, next, prev, mouse (a click with the mouse)
//! 10476 auto 2 1                  the show went there by itself, and was seen to be there at this instant
//! 6500 look 2 1                   it was still there
//! 30116 next end 0                `end` is the black screen after the last slide
//! 12000 prev 9 0 push 3000 r      and the transition that runs then: kind, ms and direction (`-`: none in the file)
//! ```

use uo_jsnum::math::min;
use uo_pptx::Deck;
use uo_pptx::show::{SlideShow, SlideShowOptions};

use super::{LATE, Tally, direction, models};
use crate::Outcome;

pub fn check(deck: &mut Deck, script: &str) -> Result<Outcome, String> {
    let lines: Vec<Vec<&str>> = script.lines().filter(|l| !l.is_empty()).map(|l| l.split(' ').collect()).collect();
    let time = |l: &[&str]| l[0].parse::<f64>().map_err(|_| format!("!show: {l:?}"));
    let mut t = Tally::default();
    let first = lines.first().filter(|l| l.get(1) == Some(&"run")).ok_or("!show: no run")?;
    let models = models(deck);
    // PowerPoint answers when the transition of the first slide is over
    let fade = models.first().and_then(|m| m.as_ref()?.transition.as_ref().map(|t| t.dur_ms)).unwrap_or(0.0);
    let mut now = time(first)? - fade;
    let mut show = SlideShow::new(models, 0.0, now, SlideShowOptions::default());
    let state = |s: &SlideShow| (s.index().map(|i| i + 1), if s.ended() { 0 } else { s.step() });
    let mut changed = now;
    for (i, l) in lines.iter().enumerate() {
        let (at, what) = (time(l)?, *l.get(1).ok_or("!show: a line without a command")?);
        // a change that was seen may still come a little later here, but not after the next line
        let next = lines.get(i + 1).map_or(Ok(f64::INFINITY), |l| time(l))?;
        let until = if what == "auto" { min(at + 60.0, next - 5.0) } else { at };
        while now < until {
            now = min(now + 5.0, until);
            let before = state(&show);
            show.update(now);
            if state(&show) != before {
                changed = now;
            }
        }
        match what.split_once(':').unwrap_or((what, "")) {
            ("next", _) => drop(show.next(now, false)),
            ("mouse", _) => drop(show.next(now, true)),
            ("prev", _) => drop(show.prev(now)),
            ("goto", n) => drop(show.go_to(n.parse::<i64>().map_err(|_| format!("!show: {l:?}"))? - 1, now)),
            ("run" | "auto" | "look", _) => {}
            _ => return Err(format!("!show: {l:?}")),
        }
        let want = (l.get(2).and_then(|s| s.parse::<usize>().ok()), l.get(3).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0));
        let got = state(&show);
        t.add("show", f64::from(u8::from(got != want)), || format!("{l:?}: ours is on slide and click {got:?}"));
        t.add("show", f64::from(u8::from(what == "auto" && got == want && at - changed > LATE)), || {
            format!("{l:?}: ours was there {} ms before", at - changed)
        });
        if let [_, _, _, _, kind, ms, dir] = l[..] {
            let frame = show.frame(now);
            let run = frame.slide.as_ref().and_then(|s| s.transition.as_ref());
            let same = run.is_some_and(|r| &*r.kind == kind && ms.parse() == Ok(r.dur_ms)) && direction(run).unwrap_or("-") == dir;
            t.add("show", f64::from(u8::from(!same)), || format!("{l:?}: ours runs {run:?}"));
        }
    }
    let mut out = Outcome { note: t.notes.first().cloned().unwrap_or_default(), ..Outcome::default() };
    for (k, v) in t.of {
        out.add(k, v);
    }
    Ok(out)
}
