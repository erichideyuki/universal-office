//! The element's read model (record `core/docs/modules/uo-bindings.md` "Slides without the TS model (as built)"): what
//! `<universal-slides engine="rust">` used to read from the TS model it re-read from its mirror of the package — the
//! shapes of a slide for selection, handles, hit tests, the bars' state (`getShapeInfo`, `getTextFormat`, `getLink`), the
//! empty-placeholder prompts and the inline text overlay, and the slide's own fields (`isSlideHidden`,
//! `getSlideBackgroundColor`, `getSlideTransition`, `getSlideAnimations`) — answered from the session's slide model
//! (`uo_pptx` `readSlide`, parity with the TS model proven by the B1 captures). Only what those readers use crosses the
//! boundary; the element keeps the TS field names (`slides/packages/slides/src/ed-model.ts`), so the same element code
//! serves both engines.

use uo_dml_render::model::{FillKind, Paragraph, Run, Shape, TextBody};
use uo_pptx::edit::Editor;
use uo_pptx::model::SlideModel;
use uo_pptx::timing::TimingModel;

use super::codec as w;

fn u16s(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn opt(s: Option<&str>) -> Option<Vec<u16>> {
    s.map(u16s)
}

fn run(r: &Run) -> w::EdRun {
    let x = r.x();
    w::EdRun {
        text: u16s(&r.text),
        bold: r.bold == Some(true),
        italic: r.italic == Some(true),
        underline: r.underline == Some(true),
        strike: x.strike == Some(true),
        sz: r.sz,
        font: opt(r.font.as_deref()),
        color: r.color.as_ref().map(|c| u16s(c.as_str())),
        hyperlink: opt(x.hyperlink.as_deref()),
    }
}

fn para(p: &Paragraph) -> w::EdPara {
    w::EdPara {
        align: opt(p.align.as_deref()),
        end_sz: p.end_sz,
        bullet: p.bullet == Some(true),
        bullet_auto_num: opt(p.bu().bullet_auto_num.as_deref()),
        runs: p.runs.iter().map(run).collect(),
        rtl: p.x().rtl == Some(true),
    }
}

fn body(b: &TextBody) -> w::EdBody {
    w::EdBody { anchor: opt(b.anchor.as_deref()), font_scale: b.x().font_scale, paragraphs: b.paragraphs.iter().map(para).collect() }
}

fn shape(ed: &Editor, s: &Shape) -> w::EdShape {
    let x = s.x();
    // `chartXml`: the TS keeps the chart part's text (absent or empty = no chart for the editor's `kind`)
    let chart = x.chart.as_ref().is_some_and(|c| ed.deck().parts().text(&c.part).is_some_and(|t| !t.is_empty()));
    w::EdShape {
        id: u16s(&s.id),
        name: u16s(&s.name),
        inherited: s.inherited == Some(true),
        text_box: s.is_text_box == Some(true),
        media: x.media.is_some(),
        image: s.paint().image.is_some(),
        table: x.table.is_some(),
        chart,
        ph_type: opt(s.ph_type.as_deref()),
        ph_idx: opt(s.ph_idx.as_deref()),
        geom: opt(s.geom.as_deref()),
        dgm_id: opt(x.dgm_id.as_deref()),
        dgm_text_of: opt(x.dgm_text_of.as_deref()),
        group_ids: x.group_ids.as_deref().unwrap_or_default().iter().map(|g| u16s(g)).collect(),
        xfrm: s.xfrm.map(|f| w::EdXfrm { x: f.x, y: f.y, cx: f.cx, cy: f.cy, rot: f.rot }),
        body: s.tx_body.as_deref().map(body),
        hidden: s.hidden,
    }
}

fn timing_parts(t: Option<&TimingModel>) -> (bool, Option<w::EdTransition>, Vec<w::EdStep>) {
    let Some(t) = t else { return (false, None, Vec::new()) };
    let transition = t.transition.as_ref().map(|tr| w::EdTransition {
        kind: u16s(&tr.kind),
        dir: tr.attrs.iter().find(|(k, _)| &**k == "dir").map(|(_, v)| u16s(v)),
        dur_ms: tr.dur_ms,
        adv_tm_ms: tr.adv_tm_ms,
        adv_click: tr.adv_click,
    });
    let steps = t
        .steps
        .iter()
        .map(|st| w::EdStep {
            auto: st.auto,
            effects: st
                .effects
                .iter()
                .map(|e| w::EdEffect {
                    node_type: opt(e.node_type.as_deref()),
                    preset_class: u16s(&e.preset_class),
                    preset_id: e.preset_id,
                    dur_ms: e.dur_ms,
                    start_ms: e.start_ms,
                    spid: e.target.as_ref().map(|t| u16s(&t.spid)),
                })
                .collect(),
        })
        .collect();
    (t.hidden, transition, steps)
}

/// The slide model as the element reads it.
pub fn slide(ed: &Editor, m: &SlideModel) -> w::EdSlide {
    let (hidden, transition, steps) = timing_parts(m.timing.as_deref());
    let bg_color =
        m.bg.as_ref()
            .filter(|f| f.kind == FillKind::Solid)
            .and_then(|f| f.color.as_ref())
            .map(|c| c.as_str())
            .filter(|c| !c.is_empty())
            .map(u16s);
    w::EdSlide { exists: true, hidden, bg_color, transition, steps, shapes: m.shapes.iter().map(|s| shape(ed, s)).collect() }
}

/// Slide `i`: absent (`exists` false) past the end; a slide whose part does not read has no shapes (the TS `{ shapes: [] }`).
pub fn slide_at(ed: &mut Editor, i: i32) -> w::EdSlide {
    let empty = |exists| w::EdSlide { exists, hidden: false, bg_color: None, transition: None, steps: Vec::new(), shapes: Vec::new() };
    let n = ed.slide_count();
    if usize::try_from(i).map_or(true, |k| k >= n) {
        return empty(false);
    }
    match ed.slide_model(i64::from(i)) {
        Some(m) => slide(ed, &m),
        None => empty(true),
    }
}
