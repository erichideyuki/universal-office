//! One shape: instance transform, effects, body (fill, shadow, outline, picture, table), 3D extrusion and the
//! geometry paths (`render.ts` 324-1553 minus the pixel-reading `applyBevel`, which is an `Effect` the shell runs).

use std::f64::consts::PI;
use std::rc::Rc;

use uo_drawingml::{PathSeg, PresetPath, Pt, light_at, light_table};
use uo_jsnum::conv::truthy;
use uo_jsnum::format::to_fixed;
use uo_jsnum::math;
use uo_render::slides::{
    BevelEffect, Cap, CompositeOp, CtmAxis, CtmOperand, Effect, FillRule, ImageSrc, Join, LayerThen, Paint, PathOp, Rect4, SItem,
};

use super::anim::{EmitSlot, EmitSlotKind};
use super::cx::{Abort, CurShape, Cx, E, Img, K, rgba_of, rgba_sliced};
use super::paint::{self, dash_pattern, inset_rect, is_gradient, make_linear_gradient, preset_pattern, shade_rgb};
use crate::model::{CamRot, Fill, FillKind, Inset, LineJoint, Shape, Xfrm};

/// `shadowBlur` per px of the outer shadow's blur radius (`SHADOW_BLUR_K`, render.ts:32).
pub const SHADOW_BLUR_K: f64 = 0.64;

/// `Fit` and the slide size of `PaintResources`.
#[derive(Clone, Copy, Debug)]
pub struct Fit {
    pub ox: f64,
    pub oy: f64,
    pub scale: f64,
    pub slide_w: f64,
    pub slide_h: f64,
}

/// `fill`/`stroke` mode of `shapePath`.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Fill,
    Stroke,
}

fn names_of(sh: &Shape) -> Option<Vec<&str>> {
    sh.x().adj_names.as_ref().map(|n| n.iter().map(|s| &**s).collect())
}

fn x_of(sh: &Shape) -> Xfrm {
    sh.xfrm.unwrap_or_default()
}

/// `drawSegs` as path operations.
pub fn draw_segs<'a>(out: &mut Vec<PathOp>, subs: impl IntoIterator<Item = &'a [PathSeg]>, x: f64, y: f64, sx: f64, sy: f64) {
    for sub in subs {
        for s in sub {
            out.push(match *s {
                PathSeg::M { x: px, y: py } => PathOp::MoveTo(pair(x + px * sx, y + py * sy)),
                PathSeg::L { x: px, y: py } => PathOp::LineTo(pair(x + px * sx, y + py * sy)),
                PathSeg::C { x1, y1, x2, y2, x: px, y: py } => PathOp::BezierTo(uo_render::slides::Cubic {
                    x1: x + x1 * sx,
                    y1: y + y1 * sy,
                    x2: x + x2 * sx,
                    y2: y + y2 * sy,
                    x: x + px * sx,
                    y: y + py * sy,
                }),
                PathSeg::Q { x1, y1, x: px, y: py } => {
                    PathOp::QuadTo(uo_render::slides::Quad { x1: x + x1 * sx, y1: y + y1 * sy, x: x + px * sx, y: y + py * sy })
                }
                PathSeg::E { cx, cy, rx, ry, a0, a1, ccw } => PathOp::Ellipse(uo_render::slides::EllipseOp {
                    x: x + cx * sx,
                    y: y + cy * sy,
                    rx: math::max(0.0, rx * sx),
                    ry: math::max(0.0, ry * sy),
                    rot: 0.0,
                    a0,
                    a1,
                    ccw,
                }),
                PathSeg::Z => PathOp::Close,
            });
        }
    }
}

fn pair(x: f64, y: f64) -> uo_render::slides::Pair {
    uo_render::slides::Pair { x, y }
}

fn ellipse_op(x: f64, y: f64, rx: f64, ry: f64, a0: f64, a1: f64) -> PathOp {
    PathOp::Ellipse(uo_render::slides::EllipseOp { x, y, rx, ry, rot: 0.0, a0, a1, ccw: false })
}

fn rule_of(even_odd: bool) -> Option<FillRule> {
    if even_odd { Some(FillRule::EvenOdd) } else { None }
}

/// The last preset drawn: the fill, its faces, the outline and the effects of a shape all ask for the same one.
#[derive(Default)]
pub struct LastPreset(Option<(PresetKey, Rc<PresetPath>)>);

#[derive(PartialEq)]
struct PresetKey {
    geom: Box<str>,
    size: [u64; 2],
    adj: Option<Box<[f64]>>,
    names: Option<Box<[Box<str>]>>,
    ts: bool,
}

impl LastPreset {
    /// The path of the shape's preset, in a box at the origin (`ts`: as 0.9 drew it).
    fn of(&mut self, sh: &Shape, w: f64, h: f64, ts: bool) -> Rc<PresetPath> {
        let geom = sh.geom.as_deref().unwrap_or("");
        let size = [w.to_bits(), h.to_bits()];
        let x = sh.x();
        if let Some((k, p)) = &self.0
            && (&*k.geom, k.size, &k.adj, &k.names, k.ts) == (geom, size, &x.adj, &x.adj_names, ts)
        {
            return Rc::clone(p);
        }
        let names = names_of(sh);
        let path = if ts { uo_drawingml::preset_path } else { uo_drawingml::office_preset_path };
        let p = Rc::new(path(sh.geom.as_deref(), w, h, x.adj.as_deref(), names.as_deref()));
        if matches!(&*p, PresetPath::Path(_)) {
            let key = PresetKey { geom: geom.into(), size, adj: x.adj.clone(), names: x.adj_names.clone(), ts };
            self.0 = Some((key, Rc::clone(&p)));
        }
        p
    }
}

/// The operations of `shapePath` and the fill rule (the `beginPath` is the caller's).
/// `ts`: the drawings of 0.9 (`SlidesRules::ts_presets`).
#[allow(clippy::too_many_arguments)]
pub fn shape_ops(
    last: &mut LastPreset,
    sh: &Shape,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    mode: Option<Mode>,
    ts: bool,
) -> (Vec<PathOp>, Option<FillRule>) {
    let mut ops = Vec::new();
    if let Some(cg) = sh.cust_geom.as_deref() {
        let sx = w / cg.w;
        let sy = h / cg.h;
        let keep = |i: usize| -> bool {
            match mode {
                Some(Mode::Fill) if cg.no_fill.is_some() => !cg.no_fill.as_ref().and_then(|a| a.get(i)).copied().unwrap_or(false),
                Some(Mode::Stroke) if cg.no_stroke.is_some() => !cg.no_stroke.as_ref().and_then(|a| a.get(i)).copied().unwrap_or(false),
                _ => true,
            }
        };
        draw_segs(&mut ops, cg.subs.iter().enumerate().filter(|(i, _)| keep(*i)).map(|(_, s)| s), x, y, sx, sy);
        let one = cg.subs.iter().enumerate().filter(|(i, _)| keep(*i)).count() == 1;
        return (ops, rule_of(one && !ts));
    }
    let p = last.of(sh, w, h, ts);
    match &*p {
        PresetPath::Path(ps) => {
            let keep = |i: usize| -> bool {
                match mode {
                    Some(Mode::Fill) if ps.sub_lum.is_some() => ps.sub_lum.as_ref().and_then(|l| l.get(i)).is_none_or(|v| v.is_some()),
                    Some(Mode::Stroke) if ps.sub_stroke.is_some() => ps.sub_stroke.as_ref().and_then(|l| l.get(i)).copied() != Some(false),
                    _ => true,
                }
            };
            draw_segs(&mut ops, ps.subs.iter().enumerate().filter(|(i, _)| keep(*i)).map(|(_, s)| s), x, y, 1.0, 1.0);
            // the parts of one `a:path` cut holes in each other, those of different ones do not
            let one = ps.subs.iter().enumerate().filter(|(i, _)| keep(*i)).count() == 1;
            (ops, rule_of(ps.even_odd && (ts || one)))
        }
        PresetPath::Ellipse => {
            ops.push(ellipse_op(x + w / 2.0, y + h / 2.0, math::max(0.0, w / 2.0), math::max(0.0, h / 2.0), 0.0, PI * 2.0));
            (ops, None)
        }
        PresetPath::RoundRect { r } => {
            round_rect(&mut ops, x, y, w, h, *r);
            (ops, None)
        }
        PresetPath::Poly(pts) => {
            if let Some(p0) = pts.first() {
                ops.push(PathOp::MoveTo(pair(x + p0.x, y + p0.y)));
                for p in pts.iter().skip(1) {
                    ops.push(PathOp::LineTo(pair(x + p.x, y + p.y)));
                }
                ops.push(PathOp::Close);
            }
            (ops, None)
        }
        PresetPath::Line { x1, y1, x2, y2 } => {
            ops.push(PathOp::MoveTo(pair(x + x1, y + y1)));
            ops.push(PathOp::LineTo(pair(x + x2, y + y2)));
            (ops, None)
        }
        PresetPath::Pie { start_deg, end_deg } => {
            let cx = x + w / 2.0;
            let cy = y + h / 2.0;
            ops.push(PathOp::MoveTo(pair(cx, cy)));
            ops.push(ellipse_op(cx, cy, math::max(0.0, w / 2.0), math::max(0.0, h / 2.0), start_deg * PI / 180.0, end_deg * PI / 180.0));
            ops.push(PathOp::Close);
            (ops, None)
        }
        PresetPath::Rect => {
            ops.push(PathOp::Rect(Rect4 { x, y, w, h }));
            (ops, None)
        }
    }
}

/// `shapePath`: `beginPath` (unless `append`) and the geometry; returns the fill rule.
pub fn shape_path(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, mode: Option<Mode>, append: bool) -> Option<FillRule> {
    if !append {
        cx.begin_path();
    }
    let (ops, rule) = shape_ops(&mut cx.last_preset, sh, x, y, w, h, mode, cx.env.rules.ts_presets);
    cx.path(ops);
    rule
}

fn round_rect(ops: &mut Vec<PathOp>, x: f64, y: f64, w: f64, h: f64, r: f64) {
    let r = math::max(0.0, r);
    let arc = |x1: f64, y1: f64, x2: f64, y2: f64| PathOp::ArcTo(uo_render::slides::ArcToOp { x1, y1, x2, y2, r });
    ops.push(PathOp::MoveTo(pair(x + r, y)));
    ops.push(arc(x + w, y, x + w, y + h));
    ops.push(arc(x + w, y + h, x, y + h));
    ops.push(arc(x, y + h, x, y));
    ops.push(arc(x, y, x + w, y));
    ops.push(PathOp::Close);
}

/// `isLineGeom`: `line` or `(straight|bent|curved)Connector<digit?>`.
pub fn is_line_geom(geom: Option<&str>) -> bool {
    let Some(g) = geom else { return false };
    if g == "line" {
        return true;
    }
    for pre in ["straight", "bent", "curved"] {
        if let Some(rest) = g.strip_prefix(pre)
            && let Some(d) = rest.strip_prefix("Connector")
        {
            return d.is_empty() || (d.len() == 1 && d.bytes().all(|b| b.is_ascii_digit()));
        }
    }
    false
}

/// `/^(legacy)?[wW]ireframe$/`.
fn is_wireframe(mat: Option<&str>) -> bool {
    let m = mat.unwrap_or("");
    let m = m.strip_prefix("legacy").unwrap_or(m);
    m == "wireframe" || m == "Wireframe"
}

fn has_color(c: &Option<crate::CssColor>) -> bool {
    c.as_ref().is_some_and(|c| !c.as_str().is_empty())
}

/// `shapeFilled` (render.ts:1857).
pub fn shape_filled(sh: &Shape) -> bool {
    sh.fill.as_ref().is_some_and(|f| f.kind != FillKind::None) || sh.paint().fill_image.is_some() || sh.paint().use_bg_fill.unwrap_or(false)
}

/// `coversLinks` (0.9.4 `render.ts`): the shape takes the click on its whole box (and hides the links under it) — a fill, even a
/// transparent one, a picture, a table or a chart. Without a fill it lets the click through, as in the application.
pub fn covers_links(sh: &Shape) -> bool {
    shape_filled(sh) || sh.paint().image.is_some() || sh.x().table.is_some() || sh.x().chart.is_some()
}

// ------------------------------------------------------------------------------------------------ camera and 3D

const CAM_ROT: [(&str, CamRot); 4] = [
    ("isometricRightUp", CamRot { lat: 35.0, lon: 314.75, rev: 0.25 }),
    ("perspectiveRight", CamRot { lat: 359.75, lon: 157.75, rev: 180.25 }),
    ("perspectiveAbove", CamRot { lat: 160.5, lon: 0.75, rev: 179.75 }),
    ("perspectiveContrastingRightFacing", CamRot { lat: 170.75, lon: 135.0, rev: 176.0 }),
];

fn camera_matrix3(r: &CamRot) -> [[f64; 3]; 3] {
    let d = PI / 180.0;
    let la = -r.lat * d;
    let lo = -r.lon * d;
    let re = -r.rev * d;
    let rx = [[1.0, 0.0, 0.0], [0.0, math::cos(la), -math::sin(la)], [0.0, math::sin(la), math::cos(la)]];
    let ry = [[math::cos(lo), 0.0, math::sin(lo)], [0.0, 1.0, 0.0], [-math::sin(lo), 0.0, math::cos(lo)]];
    let rz = [[math::cos(re), -math::sin(re), 0.0], [math::sin(re), math::cos(re), 0.0], [0.0, 0.0, 1.0]];
    let mul = |a: &[[f64; 3]; 3], b: &[[f64; 3]; 3]| -> [[f64; 3]; 3] {
        let mut o = [[0.0; 3]; 3];
        for i in 0..3 {
            for j in 0..3 {
                let mut s = 0.0;
                for k in 0..3 {
                    s += a[i][k] * b[k][j];
                }
                o[i][j] = s;
            }
        }
        o
    };
    mul(&mul(&rz, &rx), &ry)
}

fn camera_matrix(r: &CamRot) -> [f64; 4] {
    let m = camera_matrix3(r);
    [m[0][0], m[1][0], m[0][1], m[1][1]]
}

fn oblique_offset(prst: Option<&str>) -> Option<[f64; 2]> {
    let p = prst?;
    let (k, rest) = if let Some(r) = p.strip_prefix("legacyOblique") {
        (0.505, r)
    } else if let Some(r) = p.strip_prefix("oblique") {
        (0.3, r)
    } else {
        (0.18, p.strip_prefix("legacyPerspective")?)
    };
    let (vert, rest) = if let Some(r) = rest.strip_prefix("Top") {
        (Some("Top"), r)
    } else if let Some(r) = rest.strip_prefix("Bottom") {
        (Some("Bottom"), r)
    } else {
        (None, rest)
    };
    let horiz = match rest {
        "" => None,
        "Left" => Some("Left"),
        "Right" => Some("Right"),
        _ => return None,
    };
    let dx = match horiz {
        Some("Left") => -1.0,
        Some("Right") => 1.0,
        _ => 0.0,
    };
    let dy = match vert {
        Some("Top") => -1.0,
        Some("Bottom") => 1.0,
        _ => 0.0,
    };
    if dx == 0.0 && dy == 0.0 {
        return Some([0.0, 0.0]);
    }
    let l = math::hypot(dx, dy);
    Some([(k * dx) / l, (k * dy) / l])
}

type Poly = Vec<[f64; 2]>;

fn segs_to(out: &mut Vec<Poly>, subs: &[&[PathSeg]], ox: f64, oy: f64, sx: f64, sy: f64) {
    for sub in subs {
        let mut cur: Poly = Vec::new();
        let (mut px, mut py) = (0.0f64, 0.0f64);
        let push = |cur: &mut Poly, xx: f64, yy: f64, px: &mut f64, py: &mut f64| {
            cur.push([ox + xx * sx, oy + yy * sy]);
            *px = xx;
            *py = yy;
        };
        for s in *sub {
            match *s {
                PathSeg::M { x, y } => {
                    if cur.len() > 2 {
                        out.push(std::mem::take(&mut cur));
                    }
                    cur = Vec::new();
                    push(&mut cur, x, y, &mut px, &mut py);
                }
                PathSeg::L { x, y } => push(&mut cur, x, y, &mut px, &mut py),
                PathSeg::C { x1, y1, x2, y2, x, y } => {
                    let (x0, y0) = (px, py);
                    for i in 1..=12 {
                        let t = f64::from(i) / 12.0;
                        let m = 1.0 - t;
                        push(
                            &mut cur,
                            m * m * m * x0 + 3.0 * t * m * m * x1 + 3.0 * t * t * m * x2 + t * t * t * x,
                            m * m * m * y0 + 3.0 * t * m * m * y1 + 3.0 * t * t * m * y2 + t * t * t * y,
                            &mut px,
                            &mut py,
                        );
                    }
                }
                PathSeg::Q { x1, y1, x, y } => {
                    let (x0, y0) = (px, py);
                    for i in 1..=8 {
                        let t = f64::from(i) / 8.0;
                        let m = 1.0 - t;
                        push(
                            &mut cur,
                            m * m * x0 + 2.0 * t * m * x1 + t * t * x,
                            m * m * y0 + 2.0 * t * m * y1 + t * t * y,
                            &mut px,
                            &mut py,
                        );
                    }
                }
                PathSeg::E { cx, cy, rx, ry, a0, a1, ccw } => {
                    let mut a1 = a1;
                    if ccw && a1 > a0 {
                        a1 -= 2.0 * PI;
                    }
                    if !ccw && a1 < a0 {
                        a1 += 2.0 * PI;
                    }
                    let n = math::max(8.0, math::ceil(math::abs(a1 - a0) / 0.1));
                    // a hostile arc (1e300 rad) would be billions of points: capped
                    let steps = uo_jsnum::conv::to_uint32(math::min(n, 100_000.0));
                    for i in 0..=steps {
                        let a = a0 + ((a1 - a0) * f64::from(i)) / n;
                        push(&mut cur, cx + rx * math::cos(a), cy + ry * math::sin(a), &mut px, &mut py);
                    }
                }
                PathSeg::Z => {}
            }
        }
        if cur.len() > 2 {
            out.push(cur);
        }
    }
}

/// `outlinePolys`: the geometry's outline flattened to polygons in the box's coordinates.
fn outline_polys(last: &mut LastPreset, sh: &Shape, x: f64, y: f64, w: f64, h: f64, ts: bool) -> Vec<Poly> {
    let mut out: Vec<Poly> = Vec::new();
    if let Some(cg) = sh.cust_geom.as_deref() {
        let subs: Vec<&[PathSeg]> = cg.subs.iter().collect();
        segs_to(&mut out, &subs, x, y, w / cg.w, h / cg.h);
        return out;
    }
    let p = last.of(sh, w, h, ts);
    match &*p {
        PresetPath::Path(ps) => {
            let all: Vec<&[PathSeg]> = ps.subs.iter().collect();
            let subs: Vec<&[PathSeg]> = if ps.even_odd && ts {
                all.into_iter().take(1).collect()
            } else {
                all.into_iter()
                    .enumerate()
                    .filter(|(i, _)| ps.sub_lum.as_ref().is_none_or(|l| l.get(*i).is_none_or(|v| v.is_some())))
                    .map(|(_, s)| s)
                    .collect()
            };
            segs_to(&mut out, &subs, x, y, 1.0, 1.0);
        }
        PresetPath::Poly(pts) => out.push(pts.iter().map(|q: &Pt| [x + q.x, y + q.y]).collect()),
        PresetPath::Ellipse => {
            let mut poly = Vec::new();
            for i in 0..64 {
                let a = (f64::from(i) / 64.0) * 2.0 * PI;
                poly.push([x + w / 2.0 + (w / 2.0) * math::cos(a), y + h / 2.0 + (h / 2.0) * math::sin(a)]);
            }
            out.push(poly);
        }
        PresetPath::RoundRect { r } => {
            let r = math::min(math::min(*r, w / 2.0), h / 2.0);
            let mut poly = Vec::new();
            for (cx, cy, a0) in [(x + w - r, y + r, -90.0), (x + w - r, y + h - r, 0.0), (x + r, y + h - r, 90.0), (x + r, y + r, 180.0)] {
                for i in 0..=6 {
                    let a = ((a0 + f64::from(i) * 15.0) * PI) / 180.0;
                    poly.push([cx + r * math::cos(a), cy + r * math::sin(a)]);
                }
            }
            out.push(poly);
        }
        _ => out.push(vec![[x, y], [x + w, y], [x + w, y + h], [x, y + h]]),
    }
    out
}

struct Quad {
    pts: [[f64; 2]; 4],
    z: f64,
    fill: String,
}

/// `paintExtrusion`: the lateral faces of the 3D extrusion, drawn in the slide's frame (register 0 = `baseM`).
fn paint_extrusion(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, scale: f64, cam_r: Option<&CamRot>) {
    let Some(ex) = sh.extras.as_ref().and_then(|e| e.fx().extrusion.as_ref()) else { return };
    let e = ex.h * scale;
    let color: Option<&str> = ex
        .color
        .as_ref()
        .map(|c| c.as_str())
        .or_else(|| sh.fill.as_ref().and_then(|f| f.color.as_ref()).map(|c| c.as_str()))
        .or_else(|| sh.fill.as_ref().and_then(|f| f.stops.as_ref()).and_then(|s| s.first()).map(|s| s.color.as_str()));
    let Some(color) = color.filter(|c| !c.is_empty()) else { return };
    if !(e > 0.0) {
        return;
    }
    let tab = light_table(ex.rig.as_deref(), ex.mat.as_deref());
    let cxm = x + w / 2.0;
    let cym = y + h / 2.0;
    let xf = x_of(sh);
    let rot = ((xf.rot.unwrap_or(0.0)) / 60000.0) * PI / 180.0;
    let fh = if xf.flip_h.unwrap_or(false) { -1.0 } else { 1.0 };
    let fv = if xf.flip_v.unwrap_or(false) { -1.0 } else { 1.0 };
    let m = cam_r.map_or([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]], camera_matrix3);
    let cam_prst = sh.extras.as_ref().and_then(|e| e.fx().cam_prst.as_deref());
    let obl = if cam_r.is_some() { None } else { oblique_offset(cam_prst) };
    if cam_r.is_none() && obl.is_none_or(|o| o[0] == 0.0 && o[1] == 0.0) {
        return;
    }
    let p = |lx: f64, ly: f64, z: f64| -> [f64; 3] {
        let ux = (lx - cxm) * fh;
        let uy = (ly - cym) * fv;
        let xx = ux * math::cos(rot) - uy * math::sin(rot);
        let yy = ux * math::sin(rot) + uy * math::cos(rot);
        if let Some(o) = obl {
            return [cxm + xx - o[0] * z, cym + yy - o[1] * z, z];
        }
        [
            cxm + m[0][0] * xx + m[0][1] * yy + m[0][2] * z,
            cym + m[1][0] * xx + m[1][1] * yy + m[1][2] * z,
            m[2][0] * xx + m[2][1] * yy + m[2][2] * z,
        ]
    };
    let mut quads: Vec<Quad> = Vec::new();
    let base = uo_jsnum::conv::to_int32(paint::hex_int(color));
    let lin: [f64; 3] = [
        uo_drawingml::srgb_lin_f32(u8::try_from((base >> 16) & 255).unwrap_or(0)),
        uo_drawingml::srgb_lin_f32(u8::try_from((base >> 8) & 255).unwrap_or(0)),
        uo_drawingml::srgb_lin_f32(u8::try_from(base & 255).unwrap_or(0)),
    ];
    for poly in outline_polys(&mut cx.last_preset, sh, x, y, w, h, cx.env.rules.ts_presets) {
        let mut area = 0.0;
        for i in 0..poly.len() {
            let a = poly[i];
            let b = poly[(i + 1) % poly.len()];
            area += a[0] * b[1] - b[0] * a[1];
        }
        let sgn = if area >= 0.0 { 1.0 } else { -1.0 };
        for i in 0..poly.len() {
            let a = poly[i];
            let b = poly[(i + 1) % poly.len()];
            if math::hypot(b[0] - a[0], b[1] - a[1]) < 1e-6 {
                continue;
            }
            let fa = p(a[0], a[1], 0.0);
            let fb = p(b[0], b[1], 0.0);
            let ba = p(a[0], a[1], -e);
            let bb = p(b[0], b[1], -e);
            let nl = [(b[1] - a[1]) * sgn, -(b[0] - a[0]) * sgn];
            let nlen = math::hypot(nl[0], nl[1]);
            let n0 = p(cxm + (nl[0] / nlen) * 100.0, cym + (nl[1] / nlen) * 100.0, 0.0);
            let c0 = p(cxm, cym, 0.0);
            let mut nx = n0[0] - c0[0];
            let mut ny = n0[1] - c0[1];
            let mut nz = if obl.is_some() { 0.0 } else { n0[2] - c0[2] };
            let hl = math::hypot3(nx, ny, nz);
            let l = if truthy(hl) { hl } else { 1.0 };
            nx /= l;
            ny /= l;
            nz /= l;
            if obl.is_none() && nz < -1e-3 {
                continue;
            }
            let lt = light_at(
                &tab,
                ex.dir.as_deref(),
                (math::atan2(ny, nx) * 180.0) / PI,
                (math::acos(math::max(-1.0, math::min(1.0, nz))) * 180.0) / PI,
            );
            let ch = |k: usize| -> String {
                let v = math::max(0.0, math::min(4095.0, math::round((lin[k] * f64::from(lt[k]) + f64::from(lt[3])) * 4095.0)));
                let idx = uo_jsnum::conv::js_index(v, 4096);
                let n = idx.and_then(uo_drawingml::lin_srgb_u8);
                n.map_or_else(|| "undefined".to_string(), |n| n.to_string())
            };
            let fill = format!("rgb({},{},{})", ch(0), ch(1), ch(2));
            quads.push(Quad {
                pts: [[fa[0], fa[1]], [fb[0], fb[1]], [bb[0], bb[1]], [ba[0], ba[1]]],
                z: (fa[2] + fb[2] + ba[2] + bb[2]) / 4.0,
                fill,
            });
        }
    }
    uo_jsnum::sort::js_sort_by(&mut quads, |p, q| p.z - q.z);
    cx.save();
    cx.push(SItem::SetTransformReg(0));
    let quad_path = |q: &Quad| -> Vec<PathOp> {
        let mut ops = Vec::new();
        for (i, pt) in q.pts.iter().enumerate() {
            ops.push(if i > 0 { PathOp::LineTo(pair(pt[0], pt[1])) } else { PathOp::MoveTo(pair(pt[0], pt[1])) });
        }
        ops.push(PathOp::Close);
        ops
    };
    if is_wireframe(ex.mat.as_deref()) {
        match sh.line_color.as_ref() {
            Some(c) if !c.as_str().is_empty() => cx.stroke_css(c.as_str()),
            _ => cx.stroke_css("#000000"),
        }
        cx.line_width(math::max(0.75, 9525.0 * scale));
        for q in &quads {
            cx.begin_path();
            cx.path(quad_path(q));
            cx.stroke();
        }
        cx.restore();
        return;
    }
    for q in &quads {
        cx.begin_path();
        cx.path(quad_path(q));
        cx.fill_css(&q.fill);
        cx.stroke_css(&q.fill);
        cx.line_width(0.6);
        cx.fill(None);
        cx.stroke();
    }
    cx.restore();
}

// ------------------------------------------------------------------------------------------------ effects

fn paint_glow(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, scale: f64, k: f64) {
    let _ = k;
    let Some(g) = sh.extras.as_ref().and_then(|e| e.fx().glow.as_ref()) else { return };
    let r = g.rad * scale;
    if !(r > 0.3) {
        return;
    }
    cx.save();
    cx.shadow_color(&rgba_of(g.color.as_str(), g.alpha));
    cx.shadow_blur(r);
    cx.shadow_offset(CtmOperand { add: 0.0, k: K, axis: CtmAxis::A }, CtmOperand { add: 0.0, k: K, axis: CtmAxis::B });
    cx.translate(-K, 0.0);
    cx.fill_css("#000");
    cx.stroke_css("#000");
    cx.line_width(r);
    cx.push(SItem::LineJoin(uo_render::slides::Join::Round));
    let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
    cx.fill(rule);
    cx.stroke();
    cx.restore();
}

fn apply_soft_edge(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, scale: f64) {
    let Some(se) = sh.extras.as_ref().and_then(|e| e.fx().soft_edge) else { return };
    let r = se * scale;
    if !(r > 0.5) {
        return;
    }
    let Some(mk) = cx.alloc_layer() else { return };
    let begin = cx.list.items.len();
    cx.layer_begin(mk);
    cx.fill_css("#000");
    let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
    cx.fill(rule);
    cx.composite(CompositeOp::DestinationOut);
    cx.line_width(r);
    cx.stroke();
    cx.layer_end(mk, LayerThen::Keep);
    cx.layer_fallback_end(begin);
    cx.save();
    cx.set_transform([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);
    cx.composite(CompositeOp::DestinationIn);
    let f = format!("blur({}px)", to_fixed(r / 4.0, 2).unwrap_or_default());
    let s = cx.sym(&f);
    cx.push(SItem::FilterSet(s));
    cx.draw_layer(mk);
    cx.restore();
    cx.release_layer(mk);
}

fn paint_reflection(cx: &mut Cx<'_>, lc: u32, sh: &Shape, x: f64, y: f64, w: f64, h: f64, scale: f64) {
    let Some(rf) = sh.extras.as_ref().and_then(|e| e.fx().reflection) else { return };
    let Some(rl) = cx.alloc_layer() else { return };
    cx.push(SItem::CaptureCtm(0));
    let begin = cx.list.items.len();
    cx.layer_begin(rl);
    let base = y + h + rf.dist * scale;
    let ry = {
        let a = math::abs(rf.sy);
        if truthy(a) { a } else { 1.0 }
    };
    cx.save();
    cx.translate(0.0, base);
    cx.scale(1.0, -ry);
    cx.translate(0.0, -(y + h));
    cx.push(SItem::TransformByInverseOf(0));
    if rf.blur_rad > 0.0 {
        let f = format!("blur({}px)", to_fixed(rf.blur_rad * scale / 2.0, 2).unwrap_or_default());
        let s = cx.sym(&f);
        cx.push(SItem::FilterSet(s));
    }
    cx.draw_layer(lc);
    cx.restore();
    let hh = h * ry;
    let st = math::max(0.0, math::min(1.0, rf.st_pos));
    let en = math::max(st, math::min(1.0, rf.end_pos));
    let c0 = format!("rgba(0,0,0,{})", uo_jsnum::format::to_js_string(rf.st_a));
    let c1 = format!("rgba(0,0,0,{})", uo_jsnum::format::to_js_string(rf.end_a));
    let sp = cx.add_stops(&[(0.0, c0.clone()), (st, c0), (en, c1.clone()), (1.0, c1)]);
    let g = cx.gradient([0.0, base, 0.0, base + hh, 0.0, 0.0], sp);
    cx.save();
    cx.composite(CompositeOp::DestinationIn);
    cx.fill_style(Paint::Linear(g));
    cx.fill_rect(x - w, base - 1.0, w * 3.0, hh + 2.0);
    cx.restore();
    cx.layer_end(rl, LayerThen::Composite);
    cx.layer_fallback_end(begin);
}

/// Where the notch of a `stealth` arrow is, from its tip.
const STEALTH: f64 = 0.58;

/// The outline of a line with arrowheads, as PowerPoint draws it: one filled path of the line, shortened under the heads, and the
/// heads (`slides/draw/arrow-*`). A head is 2, 3 or 5 widths of the line (`sm`, `med`, `lg`), of 2 pt at least.
struct ArrowLine {
    lw: f64,
    /// the width the heads are measured with
    base: f64,
}

impl ArrowLine {
    /// Width and length of a head.
    fn size(&self, size: [u8; 2]) -> (f64, f64) {
        let k = |s: u8| match s {
            0 => 2.0,
            1 => 3.0,
            _ => 5.0,
        };
        (k(size[0]) * self.base, k(size[1]) * self.base)
    }

    /// How far back and to the side the strokes of an open head go, from where they meet (`slides/draw/arrow-sizes`, `arrow-thin`).
    fn open(base: f64, size: [u8; 2]) -> (f64, f64) {
        let of = |s: u8, k: [f64; 3]| k.get(usize::from(s)).copied().unwrap_or(k[2]) * base;
        (of(size[1], [2.0, 3.0, 4.5]), of(size[0], [1.25, 1.75, 2.5]))
    }

    /// Where the strokes of an open head meet, back from its sharp tip, and their angle to the line.
    fn open_tip(&self, size: [u8; 2]) -> (f64, f64) {
        let (a, b) = Self::open(self.base, size);
        (self.lw / 2.0 * math::hypot(a, b) / b, math::atan2(b, a))
    }

    /// How much of the line the head takes the place of.
    fn cut(&self, ty: &str, size: [u8; 2], len: f64) -> f64 {
        match ty {
            "diamond" | "oval" => 0.0,
            "arrow" => self.open_tip(size).0,
            "stealth" => len * STEALTH,
            // (the line ends in the triangle, so the two are one shape)
            _ => len * 5.0 / 6.0,
        }
    }

    /// The head at `tip`, in the direction `(dx, dy)` (of length 1).
    fn head(&self, out: &mut Vec<PathOp>, ty: &str, size: [u8; 2], tip: [f64; 2], (dx, dy): (f64, f64)) {
        let (w, len) = self.size(size);
        // `a` back along the line, `b` to its side
        let at = |a: f64, b: f64| [tip[0] - a * dx - b * dy, tip[1] - a * dy + b * dx];
        let hw = w / 2.0;
        match ty {
            "oval" => {
                let rot = math::atan2(dy, dx);
                let start = at(-len / 2.0, 0.0);
                out.push(PathOp::MoveTo(pair(start[0], start[1])));
                out.push(PathOp::Ellipse(uo_render::slides::EllipseOp {
                    x: tip[0],
                    y: tip[1],
                    rx: len / 2.0,
                    ry: hw,
                    rot,
                    a0: 0.0,
                    a1: PI * 2.0,
                    ccw: false,
                }));
                out.push(PathOp::Close);
            }
            "diamond" => polygon(out, &[at(-len / 2.0, 0.0), at(0.0, hw), at(len / 2.0, 0.0), at(0.0, -hw)]),
            "stealth" => polygon(out, &[at(0.0, 0.0), at(len, hw), at(len * STEALTH, 0.0), at(len, -hw)]),
            "arrow" => {
                // two strokes with round ends and a sharp tip, in one contour (as `a` back, `b` to the side)
                let r = self.lw / 2.0;
                let (a, b) = Self::open(self.base, size);
                let (tip, turn) = self.open_tip(size);
                let arc = |c: [f64; 2], from: f64, to: f64| {
                    (0..=12).map(move |i| {
                        let t = from + (to - from) * f64::from(i) / 12.0;
                        [c[0] + r * math::cos(t), c[1] + r * math::sin(t)]
                    })
                };
                // the tip, around the end of one side, the corner inside, around the end of the other side
                let one = arc([tip + a, b], turn + PI / 2.0, turn - PI / 2.0);
                let other = arc([tip + a, -b], PI / 2.0 - turn, -PI / 2.0 - turn);
                let all = std::iter::once([0.0, 0.0]).chain(one).chain(std::iter::once([2.0 * tip, 0.0])).chain(other);
                let contour: Vec<[f64; 2]> = all.map(|q| at(q[0], q[1])).collect();
                polygon(out, &contour);
            }
            _ => polygon(out, &[at(0.0, 0.0), at(len, hw), at(len, -hw)]),
        }
    }
}

/// A closed polygon, clockwise on the screen whatever the order given (the pieces of one path must turn the same way).
fn polygon(out: &mut Vec<PathOp>, pts: &[[f64; 2]]) {
    let next = |i: usize| pts[(i + 1) % pts.len()];
    let area: f64 = pts.iter().enumerate().map(|(i, a)| a[0] * next(i)[1] - next(i)[0] * a[1]).sum();
    let n = pts.len();
    for i in 0..n {
        let p = pts[if area >= 0.0 { i } else { n - 1 - i }];
        out.push(if i == 0 { PathOp::MoveTo(pair(p[0], p[1])) } else { PathOp::LineTo(pair(p[0], p[1])) });
    }
    out.push(PathOp::Close);
}

/// The outline of an open polyline of width `lw`, with flat ends.
fn outline(out: &mut Vec<PathOp>, pts: &[[f64; 2]], lw: f64, join: LineJoint) {
    let mut left = beside(pts, false, lw / 2.0, join);
    left.extend(beside(pts, false, -lw / 2.0, join).into_iter().rev());
    polygon(out, &left);
}

/// A line of more curves than this many points allow has fewer in each: its area is as many times larger, whatever a file has.
const MAX_LINE_POINTS: usize = 100_000;

/// The only open line of a path, as points; `None` when it has another part or is closed.
fn open_line(ops: &[PathOp]) -> Option<Vec<[f64; 2]>> {
    let mut pts: Vec<[f64; 2]> = Vec::new();
    let mut add = |p: [f64; 2]| {
        if pts.last().is_none_or(|q| math::hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) {
            pts.push(p);
        }
    };
    let mut at = [0.0, 0.0];
    let steps = u32::try_from((MAX_LINE_POINTS / ops.len().max(1)).clamp(1, 24)).unwrap_or(1);
    for (i, op) in ops.iter().enumerate() {
        match op {
            PathOp::MoveTo(p) if i == 0 => at = [p.x, p.y],
            PathOp::LineTo(p) => at = [p.x, p.y],
            PathOp::BezierTo(c) => {
                let p0 = at;
                for k in 1..=steps {
                    let t = f64::from(k) / f64::from(steps);
                    let m = 1.0 - t;
                    let (a, b, c2, d) = (m * m * m, 3.0 * t * m * m, 3.0 * t * t * m, t * t * t);
                    add([a * p0[0] + b * c.x1 + c2 * c.x2 + d * c.x, a * p0[1] + b * c.y1 + c2 * c.y2 + d * c.y]);
                }
                at = [c.x, c.y];
            }
            PathOp::QuadTo(q) => {
                let p0 = at;
                for k in 1..=steps {
                    let t = f64::from(k) / f64::from(steps);
                    let m = 1.0 - t;
                    add([m * m * p0[0] + 2.0 * t * m * q.x1 + t * t * q.x, m * m * p0[1] + 2.0 * t * m * q.y1 + t * t * q.y]);
                }
                at = [q.x, q.y];
            }
            PathOp::Ellipse(e) if e.rot == 0.0 => {
                for k in 0..=2 * steps {
                    let a = e.a0 + (e.a1 - e.a0) * f64::from(k) / f64::from(2 * steps);
                    at = [e.x + e.rx * math::cos(a), e.y + e.ry * math::sin(a)];
                    add(at);
                }
            }
            _ => return None,
        }
        add(at);
    }
    let finite = pts.iter().all(|p| p[0].is_finite() && p[1].is_finite());
    (finite && pts.len() > 1).then_some(pts)
}

/// A line of a path as points, and whether it is closed (the last point is then not the first one).
struct Line {
    pts: Vec<[f64; 2]>,
    closed: bool,
}

/// The lines of a path.
fn lines_of(ops: &[PathOp]) -> Vec<Line> {
    let mut out = Vec::new();
    let mut start = 0;
    for end in 1..=ops.len() {
        // a line ends where the next one starts
        if end < ops.len()
            && !matches!(ops[end], PathOp::MoveTo(_) | PathOp::Rect(_))
            && !matches!(ops[end - 1], PathOp::Close | PathOp::Rect(_))
        {
            continue;
        }
        let part = &ops[start..end];
        start = end;
        let pts = match part {
            [PathOp::Rect(r)] => Some(vec![[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]),
            [line @ .., PathOp::Close] => open_line(line),
            line => open_line(line),
        };
        let Some(mut pts) = pts else { continue };
        let closed = matches!(part.last(), Some(PathOp::Close | PathOp::Rect(_)))
            || matches!(part, [PathOp::Ellipse(e)] if math::abs(e.a1 - e.a0) > PI * 2.0 - 1e-3);
        let meets = pts.first().zip(pts.last()).is_some_and(|(a, b)| math::hypot(a[0] - b[0], a[1] - b[1]) < 1e-3);
        if closed && pts.len() > 2 && meets {
            pts.pop();
            if matches!(part, [PathOp::Ellipse(_)]) {
                // (the ellipse of the format starts on the left)
                let half = pts.len() / 2;
                pts.rotate_left(half);
            }
        } else if closed {
            // PowerPoint begins with the side that closes the line: that is where the dashes start (`slides/draw/lines`)
            pts.rotate_right(1);
        }
        out.push(Line { pts, closed });
    }
    out
}

/// The length given to a dash of none.
const DOT: f64 = 1e-4;

/// The dashes of lines (`pattern`: dash, gap…); `None` when there would be too many to draw one by one.
fn dashed(lines: &[Line], pattern: &[f64]) -> Option<Vec<Line>> {
    const MAX: usize = 20_000;
    let mut out: Vec<Line> = Vec::new();
    for line in lines {
        let (mut i, mut left) = (0, pattern.first().copied()?);
        let mut dash: Vec<[f64; 2]> = Vec::new();
        let ends = line.pts.iter().skip(1).chain(line.pts.first().filter(|_| line.closed));
        for (from, to) in line.pts.iter().zip(ends) {
            let (dx, dy) = (to[0] - from[0], to[1] - from[1]);
            let l = math::hypot(dx, dy);
            let mut at = 0.0;
            let point = |at: f64| [from[0] + dx * at / l, from[1] + dy * at / l];
            if i % 2 == 0 && dash.is_empty() {
                dash.push(*from);
            }
            while l - at > left {
                at += left;
                if i % 2 == 0 {
                    // (a dot between round caps has no length, but a direction)
                    let dot = dash.first().is_some_and(|p| dash.len() == 1 && math::hypot(point(at)[0] - p[0], point(at)[1] - p[1]) < DOT);
                    dash.push(point(if dot { at + DOT } else { at }));
                    out.push(Line { pts: core::mem::take(&mut dash), closed: false });
                } else {
                    dash = vec![point(at)];
                }
                i += 1;
                if i > MAX || out.len() > MAX {
                    return None;
                }
                left = *pattern.get(i % pattern.len())?;
            }
            left -= l - at;
            if i % 2 == 0 {
                dash.push(*to);
            }
        }
        if dash.len() > 1 {
            out.push(Line { pts: dash, closed: false });
        }
    }
    out.retain_mut(|l| {
        l.pts.dedup_by(|a, b| math::hypot(a[0] - b[0], a[1] - b[1]) < 1e-6);
        l.pts.len() > 1
    });
    Some(out)
}

/// The area lines cover: `stripes` are the parts of the width that have ink, from the outside of a shape drawn clockwise.
fn line_area(lines: &[Line], stripes: &[(f64, f64)], lw: f64, (cap, join): (Option<&str>, LineJoint)) -> Vec<PathOp> {
    let mut out = Vec::new();
    let mut dots = Vec::new();
    let mut ring = |pts: &mut dyn Iterator<Item = [f64; 2]>| {
        for (i, p) in pts.enumerate() {
            let p = pair(p[0], p[1]);
            out.push(if i == 0 { PathOp::MoveTo(p) } else { PathOp::LineTo(p) });
        }
        out.push(PathOp::Close);
    };
    let round = |out: &mut Vec<PathOp>, at: [f64; 2]| {
        out.push(PathOp::MoveTo(pair(at[0] + lw / 2.0, at[1])));
        out.push(ellipse_op(at[0], at[1], lw / 2.0, lw / 2.0, 0.0, PI * 2.0));
        out.push(PathOp::Close);
    };
    let dot = |line: &Line| matches!(&line.pts[..], [p, q] if cap == Some("rnd") && math::hypot(q[0] - p[0], q[1] - p[1]) <= 2.0 * DOT);
    // a dash with round ends is one contour
    let whole = cap == Some("rnd") && matches!(stripes, [(from, to)] if *from == 0.0 && *to == 1.0);
    let turn = |end: [f64; 2], next: [f64; 2]| {
        let from = math::atan2(end[1] - next[1], end[0] - next[0]) - PI / 2.0;
        (1..16).map(move |i| {
            let t = from + PI * f64::from(i) / 16.0;
            [end[0] + lw / 2.0 * math::cos(t), end[1] + lw / 2.0 * math::sin(t)]
        })
    };
    // a square end is half of the width more of the line
    let longer = |line: &Line| {
        let mut pts = line.pts.clone();
        let n = pts.len();
        if n > 1 {
            let past = |end: [f64; 2], next: [f64; 2]| {
                let k = lw / 2.0 / math::max(1e-9, math::hypot(end[0] - next[0], end[1] - next[1]));
                [end[0] + (end[0] - next[0]) * k, end[1] + (end[1] - next[1]) * k]
            };
            (pts[0], pts[n - 1]) = (past(line.pts[0], line.pts[1]), past(line.pts[n - 1], line.pts[n - 2]));
        }
        Line { pts, closed: false }
    };
    let square = cap == Some("sq");
    for line in lines {
        if dot(line) {
            round(&mut dots, line.pts[0]);
            continue;
        }
        let long = (square && !line.closed).then(|| longer(line));
        let line = long.as_ref().unwrap_or(line);
        for (from, to) in stripes {
            let side = |at: f64| beside(&line.pts, line.closed, (at - 0.5) * lw, join);
            let (a, b) = (side(*from), side(*to));
            let n = line.pts.len();
            if line.closed {
                ring(&mut a.into_iter());
                ring(&mut b.into_iter().rev());
            } else if whole && n > 1 {
                let (end, start) = (turn(line.pts[n - 1], line.pts[n - 2]), turn(line.pts[0], line.pts[1]));
                ring(&mut a.into_iter().chain(end).chain(b.into_iter().rev()).chain(start));
            } else {
                ring(&mut a.into_iter().chain(b.into_iter().rev()));
            }
        }
    }
    if cap == Some("rnd") && !whole {
        for line in lines.iter().filter(|l| !l.closed && !dot(l)) {
            for end in [line.pts.first(), line.pts.last()].into_iter().flatten() {
                round(&mut out, *end);
            }
        }
    }
    out.extend(dots);
    out
}

/// The closed lines moved `by` to the outside, whatever way they turn; the open ones as they are.
fn around(lines: &[Line], by: f64) -> Vec<PathOp> {
    let mut out = Vec::new();
    for line in lines {
        let next = line.pts.iter().skip(1).chain(line.pts.first());
        let area: f64 = line.pts.iter().zip(next).map(|(a, b)| a[0] * b[1] - b[0] * a[1]).sum();
        let d = if !line.closed {
            0.0
        } else if area > 0.0 {
            -by
        } else {
            by
        };
        for (i, p) in beside(&line.pts, line.closed, d, LineJoint::Miter).into_iter().enumerate() {
            let p = pair(p[0], p[1]);
            out.push(if i == 0 { PathOp::MoveTo(p) } else { PathOp::LineTo(p) });
        }
        if line.closed {
            out.push(PathOp::Close);
        }
    }
    out
}

/// The points of a line at the distance `d` to the right of it (inside a shape drawn clockwise), with the joints `join` on the
/// outside of a turn; a pointed one that turns back is cut.
fn beside(pts: &[[f64; 2]], closed: bool, d: f64, join: LineJoint) -> Vec<[f64; 2]> {
    let n = pts.len();
    if n < 2 {
        return Vec::new();
    }
    let normal = |i: usize, j: usize| {
        let (dx, dy) = (pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
        let l = math::max(1e-9, math::hypot(dx, dy));
        [-dy / l, dx / l]
    };
    let mut out = Vec::with_capacity(n);
    for (i, p) in pts.iter().enumerate() {
        let before = if i > 0 || closed { normal((i + n - 1) % n, i) } else { normal(0, 1) };
        let after = if i + 1 < n || closed { normal(i, (i + 1) % n) } else { before };
        let turn = before[0] * after[1] - before[1] * after[0];
        let same = before[0] * after[0] + before[1] * after[1];
        if join != LineJoint::Miter && turn * d < 0.0 && same < 0.999 {
            let (from, by) = (math::atan2(before[1], before[0]), math::atan2(turn, same));
            // about a step for each 11 degrees, as the round ends have
            let steps = if join == LineJoint::Bevel { 1 } else { uo_jsnum::conv::to_int32(math::ceil(math::abs(by) * 16.0 / PI)).max(1) };
            for k in 0..=steps {
                let t = from + by * f64::from(k) / f64::from(steps);
                out.push([p[0] + math::cos(t) * d, p[1] + math::sin(t) * d]);
            }
            continue;
        }
        // (the miter limit of the format: 8 times the line)
        let k = d / math::max(2.0 / 64.0, 1.0 + same);
        out.push([p[0] + (before[0] + after[0]) * k, p[1] + (before[1] + after[1]) * k]);
    }
    out
}

/// Takes `by` from the start of a line (its last point always stays); the direction from what is left to the old start.
fn shorten(pts: &mut Vec<[f64; 2]>, by: f64) -> (f64, f64) {
    let tip = pts[0];
    // the direction is the one of a line even when nothing is taken
    let mut left = math::max(by, 0.0);
    // the points taken
    let mut n = 0;
    while pts.len() - n > 1 {
        let (a, b) = (pts[n], pts[n + 1]);
        let l = math::hypot(b[0] - a[0], b[1] - a[1]);
        if l > left {
            let k = left / l;
            pts[n] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
            break;
        }
        if pts.len() - n == 2 {
            break;
        }
        left -= l;
        n += 1;
    }
    pts.drain(..n);
    let from = if by > 0.0 { pts[0] } else { pts.get(1).copied().unwrap_or(tip) };
    let l = math::hypot(tip[0] - from[0], tip[1] - from[1]);
    if l > 0.0 { ((tip[0] - from[0]) / l, (tip[1] - from[1]) / l) } else { (1.0, 0.0) }
}

/// A dash with a square cap is as long as without one: only where the line itself begins and ends does it go half of the width
/// further (`slides/draw/arrow-caps`). `free`: whether there is no head at the start and at the end.
fn square_ends(dashes: &mut [Line], whole: &[Line], lw: f64, free: [bool; 2]) {
    let [Line { pts, closed: false }] = whole else { return };
    let near = |a: Option<&[f64; 2]>, b: Option<&[f64; 2]>| a.zip(b).is_some_and(|(a, b)| math::hypot(a[0] - b[0], a[1] - b[1]) < 1e-3);
    let past = |end: [f64; 2], next: [f64; 2]| {
        let k = lw / 2.0 / math::max(1e-9, math::hypot(end[0] - next[0], end[1] - next[1]));
        [end[0] + (end[0] - next[0]) * k, end[1] + (end[1] - next[1]) * k]
    };
    if let Some(l) = dashes.first_mut().filter(|l| free[0] && l.pts.len() > 1 && near(l.pts.first(), pts.first())) {
        l.pts[0] = past(l.pts[0], l.pts[1]);
    }
    if let Some(l) = dashes.last_mut().filter(|l| free[1] && l.pts.len() > 1 && near(l.pts.last(), pts.last())) {
        let n = l.pts.len();
        l.pts[n - 1] = past(l.pts[n - 1], l.pts[n - 2]);
    }
}

/// The line `pts` with its arrowheads (type and size at the start and at the end) as one path.
fn arrow_line(
    mut pts: Vec<[f64; 2]>,
    lw: f64,
    min_base: f64,
    ends: [Option<(&str, [u8; 2])>; 2],
    (dash, stripes, cap): (Option<&[f64]>, Option<&[(f64, f64)]>, Option<&str>),
    join: LineJoint,
) -> Vec<PathOp> {
    let line = ArrowLine { lw, base: math::max(lw, min_base) };
    let mut heads = Vec::new();
    for end in ends {
        // the start, then the end turned to the front
        if let Some((ty, size)) = end {
            let tip = pts[0];
            let (_, len) = line.size(size);
            let dir = shorten(&mut pts, line.cut(ty, size, len));
            line.head(&mut heads, ty, size, tip, dir);
        }
        pts.reverse();
    }
    let mut out = Vec::new();
    if dash.is_none() && stripes.is_none() {
        outline(&mut out, &pts, lw, join);
    } else {
        let whole = vec![Line { pts, closed: false }];
        let mut lines = dash.and_then(|d| dashed(&whole, d));
        if let (Some(l), Some("sq")) = (&mut lines, cap) {
            square_ends(l, &whole, lw, ends.map(|e| e.is_none()));
        }
        let lines = lines.unwrap_or(whole);
        out.extend(line_area(&lines, stripes.unwrap_or(&[(0.0, 1.0)]), lw, (cap.filter(|c| dash.is_some() && *c != "sq"), join)));
    }
    out.extend(heads);
    out
}

/// Fills the area of a line of the shape in `rect`: with the colour `lc`, or its gradient (over the box and half the line more)
/// or pattern.
fn fill_line(cx: &mut Cx<'_>, area: Vec<PathOp>, fill: Option<&Fill>, lc: &str, rect: [f64; 4], lw: f64, fit: &Fit) {
    let [x, y, w, h] = rect;
    let half = lw / 2.0;
    let paint = match fill {
        Some(f) if is_gradient(f) => Some(make_linear_gradient(cx, f, x - half, y - half, w + 2.0 * half, h + 2.0 * half)),
        Some(f) => f.pattern.as_deref().and_then(|p| preset_pattern(cx, p, fit.ox, fit.oy, fit.scale)),
        None => None,
    };
    match paint {
        Some(p) => cx.push(SItem::FillStyle(p)),
        None => cx.fill_css(lc),
    }
    cx.begin_path();
    cx.path(area);
    cx.fill(None);
}

fn paint_arrowhead(cx: &mut Cx<'_>, ty: &str, px: f64, py: f64, ang: f64, lw: f64) {
    let l = lw * 3.5 + 2.0;
    let w = lw * 1.6 + 1.0;
    cx.save();
    cx.translate(px, py);
    cx.rotate(ang);
    cx.begin_path();
    let mv = |x: f64, y: f64| PathOp::MoveTo(pair(x, y));
    let ln = |x: f64, y: f64| PathOp::LineTo(pair(x, y));
    match ty {
        "stealth" => {
            cx.path(vec![mv(0.0, 0.0), ln(-l, w), ln(-l * 0.6, 0.0), ln(-l, -w), PathOp::Close]);
            cx.fill(None);
        }
        "arrow" => {
            cx.path(vec![mv(-l, w), ln(0.0, 0.0), ln(-l, -w)]);
            cx.stroke();
        }
        "diamond" => {
            cx.path(vec![mv(l * 0.5, 0.0), ln(0.0, w), ln(-l * 0.5, 0.0), ln(0.0, -w), PathOp::Close]);
            cx.fill(None);
        }
        "oval" => {
            cx.path(vec![ellipse_op(0.0, 0.0, lw * 1.9 + 1.0, lw * 1.9 + 1.0, 0.0, PI * 2.0)]);
            cx.fill(None);
        }
        _ => {
            cx.path(vec![mv(0.0, 0.0), ln(-l, w), ln(-l, -w), PathOp::Close]);
            cx.fill(None);
        }
    }
    cx.restore();
}

struct Ends {
    hx: f64,
    hy: f64,
    h_ang: f64,
    tx: f64,
    ty: f64,
    t_ang: f64,
}

fn line_endpoints(geom: Option<&str>, x: f64, y: f64, w: f64, h: f64) -> Option<Ends> {
    match geom? {
        "line" | "straightConnector1" => {
            let a = math::atan2(h, w);
            Some(Ends { hx: x, hy: y, h_ang: a + PI, tx: x + w, ty: y + h, t_ang: a })
        }
        "bentConnector2" => Some(Ends { hx: x, hy: y, h_ang: PI, tx: x + w, ty: y + h, t_ang: PI / 2.0 }),
        "bentConnector3" => Some(Ends { hx: x, hy: y, h_ang: PI, tx: x + w, ty: y + h, t_ang: 0.0 }),
        "bentConnector4" => Some(Ends { hx: x, hy: y, h_ang: PI, tx: x + w, ty: y + h, t_ang: PI / 2.0 }),
        "curvedConnector2" | "curvedConnector3" | "curvedConnector4" | "curvedConnector5" => {
            Some(Ends { hx: x, hy: y, h_ang: PI, tx: x + w, ty: y + h, t_ang: 0.0 })
        }
        _ => None,
    }
}

// ------------------------------------------------------------------------------------------------ the body

fn is_solid_with_color(f: &Fill) -> bool {
    f.kind == FillKind::Solid && has_color(&f.color)
}

fn fill_paint_solid_or_gradient(cx: &mut Cx<'_>, f: &Fill, x: f64, y: f64, w: f64, h: f64, dflt: &str) {
    if is_gradient(f) {
        let p = make_linear_gradient(cx, f, x, y, w, h);
        cx.fill_style(p);
    } else {
        match f.color.as_ref() {
            Some(c) => cx.fill_css(c.as_str()),
            None => cx.fill_css(dflt),
        }
    }
}

/// B4b: the picture of `sh` draws through a `MediaFrame` item (`mediaFrame` wired: a media shape or a GIF, not inherited).
fn media_frame_of(cx: &Cx<'_>, sh: &Shape) -> bool {
    cx.anim_media
        && !sh.inherited.unwrap_or(false)
        && (sh.extras.as_ref().is_some_and(|e| e.media.is_some()) || sh.paint().image.as_ref().is_some_and(|i| &*i.mime == "image/gif"))
}

/// `drawPic(poster)` as a draw item (the poster of a `MediaFrame`).
fn poster_draw(sh: &Shape, im: &Img, x: f64, y: f64, w: f64, h: f64) -> uo_render::slides::DrawImageItem {
    let s = sh.paint().src_rect.map(|sr| {
        let sx = sr.l * im.w;
        let sy = sr.t * im.h;
        let sw = im.w - (sr.l + sr.r) * im.w;
        let sh2 = im.h - (sr.t + sr.b) * im.h;
        Rect4 { x: sx, y: sy, w: sw, h: sh2 }
    });
    uo_render::slides::DrawImageItem { src: im.src.clone(), s, d: Rect4 { x, y, w, h } }
}

/// The picture of a `<p:pic>` with srcRect (`drawPic`).
fn draw_pic(cx: &mut Cx<'_>, sh: &Shape, im: &Img, x: f64, y: f64, w: f64, h: f64) {
    if let Some(sr) = sh.paint().src_rect {
        let sx = sr.l * im.w;
        let sy = sr.t * im.h;
        let sw = im.w - (sr.l + sr.r) * im.w;
        let sh2 = im.h - (sr.t + sr.b) * im.h;
        cx.draw_image(im.src.clone(), Some([sx, sy, sw, sh2]), [x, y, w, h]);
    } else {
        cx.draw_image(im.src.clone(), None, [x, y, w, h]);
    }
}

fn paint_picture(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit) {
    let Some(iref) = sh.paint().image.as_deref() else { return };
    // `picDisplaySize` of the viewer: the size (px at 96 dpi) of the WHOLE picture on the page, so a metafile is rasterized at it
    cx.picture_display = sh.xfrm.as_ref().filter(|x| x.cx > 0.0 && x.cy > 0.0).map(|x| {
        let (fw, fh) = match sh.paint().src_rect {
            Some(c) => (math::max(0.05, 1.0 - c.l - c.r), math::max(0.05, 1.0 - c.t - c.b)),
            None => (1.0, 1.0),
        };
        (x.cx / 9525.0 / fw, x.cy / 9525.0 / fh)
    });
    let poster = cx.image(iref);
    cx.picture_display = None;
    let img = poster;
    if let Some(f) = sh.fill.as_deref()
        && f.kind != FillKind::None
        && (has_color(&f.color) || f.stops.is_some())
    {
        cx.save();
        if let Some(fa) = sh.paint().fill_alpha
            && fa < 1.0
        {
            cx.global_alpha_mul(fa);
        }
        let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
        fill_paint_solid_or_gradient(cx, f, x, y, w, h, "#ffffff");
        cx.fill(rule);
        cx.restore();
    }
    if let Some(img) = img {
        let shadow = sh.extras.as_ref().and_then(|e| e.fx().shadow.as_ref());
        if let Some(sc) = shadow {
            cx.save();
            cx.shadow_color(&rgba_of(sc.color.as_str(), sc.alpha));
            cx.shadow_blur(sc.blur_rad * fit.scale * SHADOW_BLUR_K);
            cx.shadow_offset_plain(
                sc.dist * math::cos(sc.dir_deg * PI / 180.0) * fit.scale,
                sc.dist * math::sin(sc.dir_deg * PI / 180.0) * fit.scale,
            );
        }
        let clip_geom = sh.cust_geom.is_some() || sh.geom.as_deref().is_some_and(|g| g != "rect");
        if clip_geom {
            cx.save();
            let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
            cx.clip(rule);
        }
        if media_frame_of(cx, sh) {
            // B4b: the host's video/GIF frame replaces the poster (opaque) or fades over it (`ov.frame`, render.ts 819/864)
            let poster = poster_draw(sh, &img, x, y, w, h);
            cx.push(SItem::MediaFrame(uo_render::slides::MediaFrameItem {
                shape: cx.shape_index,
                d: Rect4 { x, y, w, h },
                crop: sh.paint().src_rect.map(|sr| uo_render::slides::Edges { l: sr.l, t: sr.t, r: sr.r, b: sr.b }),
                poster: Some(poster),
            }));
        } else {
            // a shape that reaches out of its box (the point of a callout) has the picture over all of it
            let whole = match sh.paint().viewport {
                Some(size) => {
                    let side = f64::from(size.get()) * fit.scale;
                    [x + (w - side) / 2.0, y + (h - side) / 2.0, side, side]
                }
                None if clip_geom && !cx.env.rules.ts_presets => reach(&mut cx.last_preset, sh, x, y, w, h),
                None => [x, y, w, h],
            };
            draw_pic(cx, sh, &img, whole[0], whole[1], whole[2], whole[3]);
        }
        if clip_geom {
            cx.restore();
        }
        if shadow.is_some() {
            cx.restore();
        }
    }
    if let Some(lc) = sh.line_color.as_ref() {
        // PowerPoint draws the outline of a picture around it: its middle is half its width outside (`slides/draw/pictures`)
        let out = if cx.env.rules.ts_presets { 0.0 } else { cx.line_px(sh.line_width.unwrap_or(9525.0), fit.scale) / 2.0 };
        cx.stroke_css(lc.as_str());
        cx.line_width(cx.line_px(sh.line_width.unwrap_or(9525.0), fit.scale));
        let round = cx.env.rules.ts_presets || matches!(sh.geom.as_deref(), None | Some("rect" | "ellipse"));
        if round && sh.cust_geom.is_none() {
            shape_path(cx, sh, x - out, y - out, w + 2.0 * out, h + 2.0 * out, Some(Mode::Stroke), false);
        } else {
            let (ops, _) = shape_ops(&mut cx.last_preset, sh, x, y, w, h, Some(Mode::Stroke), cx.env.rules.ts_presets);
            cx.begin_path();
            cx.path(around(&lines_of(&ops), out));
        }
        cx.stroke();
    }
}

/// The box of a shape with what its path has outside.
fn reach(last: &mut LastPreset, sh: &Shape, x: f64, y: f64, w: f64, h: f64) -> [f64; 4] {
    let (ops, _) = shape_ops(last, sh, x, y, w, h, Some(Mode::Fill), false);
    let (mut a, mut b) = ([x, y], [x + w, y + h]);
    for p in lines_of(&ops).iter().flat_map(|l| &l.pts) {
        for i in 0..2 {
            // (what a rounding leaves is nothing)
            if p[i] < a[i] - 0.01 {
                a[i] = p[i];
            }
            if p[i] > b[i] + 0.01 {
                b[i] = p[i];
            }
        }
    }
    [a[0], a[1], b[0] - a[0], b[1] - a[1]]
}

fn shadow_anchor(algn: Option<&str>, x: f64, y: f64, w: f64, h: f64) -> (f64, f64) {
    let a = algn.unwrap_or("b");
    let ax = x + if matches!(a, "tl" | "l" | "bl") {
        0.0
    } else if matches!(a, "tr" | "r" | "br") {
        w
    } else {
        w / 2.0
    };
    let ay = y + if a.starts_with('t') {
        0.0
    } else if a.starts_with('b') {
        h
    } else {
        h / 2.0
    };
    (ax, ay)
}

fn off_screen(cx: &mut Cx<'_>, sx: f64, sy: f64) {
    cx.shadow_offset(CtmOperand { add: sx, k: K, axis: CtmAxis::A }, CtmOperand { add: sy, k: K, axis: CtmAxis::B });
    cx.translate(-K, 0.0);
}

fn paint_outer_shadow(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit) {
    let Some(sd) = sh.extras.as_ref().and_then(|e| e.fx().shadow.as_ref()) else { return };
    let sx = sd.dist * math::cos(sd.dir_deg * PI / 180.0) * fit.scale;
    let sy = sd.dist * math::sin(sd.dir_deg * PI / 180.0) * fit.scale;
    cx.save();
    // PowerPoint draws one shadow of the shape with its line, and nothing of it under an opaque shape that has a line
    // (`slides/draw/shadow-line`)
    let lw = if cx.env.rules.ts_presets || sh.line_none == Some(true) || sh.line_color.is_none() {
        0.0
    } else {
        cx.line_px(sh.line_width.unwrap_or(9525.0), fit.scale)
    };
    let filled = sh.fill.is_some() || sh.paint().fill_image.is_some();
    // (it shows through a gradient that is transparent somewhere: `shadow-hold`)
    let solid = |a: Option<f64>| a.is_none_or(|a| a >= 1.0);
    let clear = sh.fill.as_deref().is_some_and(|f| f.stops.iter().flatten().any(|s| !solid(s.alpha)));
    if lw > 0.0 && filled && !clear && solid(sh.paint().fill_alpha) {
        cx.begin_path();
        cx.path(vec![PathOp::Rect(Rect4 { x: fit.ox - K, y: fit.oy - K, w: 2.0 * K, h: 2.0 * K })]);
        shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), true);
        cx.clip(Some(FillRule::EvenOdd));
    }
    cx.shadow_color(&rgba_sliced(sd.color.as_str(), sd.alpha));
    cx.shadow_blur(sd.blur_rad * fit.scale * SHADOW_BLUR_K);
    let ov_fill = cx.cur.fill_ov.clone();
    match (ov_fill.as_ref(), sh.fill.as_deref()) {
        (Some(c), _) => cx.fill_css(c.as_str()),
        (None, Some(f)) if f.kind == FillKind::Solid && has_color(&f.color) => {
            cx.fill_css(f.color.as_ref().map_or("#ffffff", |c| c.as_str()))
        }
        (None, Some(f)) if is_gradient(f) => {
            let p = make_linear_gradient(cx, f, x, y, w, h);
            cx.fill_style(p);
        }
        _ => cx.fill_css("#ffffff"),
    }
    if ov_fill.is_none()
        && let Some(fa) = sh.paint().fill_alpha
        && fa < 1.0
    {
        cx.global_alpha_mul(fa);
    }
    if sh.paint().fill_image.is_some() && sh.paint().use_bg_fill.unwrap_or(false) && sd.sx.is_none() && sd.sy.is_none() {
        off_screen(cx, sx, sy);
        cx.fill_css("#000");
    } else if sd.sx.is_some() || sd.sy.is_some() {
        let (ax, ay) = shadow_anchor(sd.algn.as_deref(), x, y, w, h);
        off_screen(cx, sx, sy);
        cx.translate(ax, ay);
        cx.scale(sd.sx.unwrap_or(1.0), sd.sy.unwrap_or(1.0));
        cx.translate(-ax, -ay);
    } else {
        off_screen(cx, sx, sy);
    }
    let lined = if lw > 0.0 {
        let (ops, _) = shape_ops(&mut cx.last_preset, sh, x, y, w, h, Some(Mode::Fill), false);
        Some(around(&lines_of(&ops), lw / 2.0)).filter(|a| !a.is_empty())
    } else {
        None
    };
    if let Some(area) = lined {
        cx.begin_path();
        cx.path(area);
        cx.fill(None);
    } else {
        let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
        cx.fill(rule);
    }
    cx.restore();
}

/// The shadow of a shape without a fill is the one of its line (`slides/draw/shadow-lab`).
fn paint_line_shadow(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit) {
    let Some(sd) = sh.extras.as_ref().and_then(|e| e.fx().shadow.as_ref()) else { return };
    if sh.line_none == Some(true) || sh.line_color.is_none() {
        return;
    }
    let (sin, cos) = (math::sin(sd.dir_deg * PI / 180.0), math::cos(sd.dir_deg * PI / 180.0));
    cx.save();
    cx.shadow_color(&rgba_sliced(sd.color.as_str(), sd.alpha));
    cx.shadow_blur(sd.blur_rad * fit.scale * SHADOW_BLUR_K);
    off_screen(cx, sd.dist * cos * fit.scale, sd.dist * sin * fit.scale);
    if sd.sx.is_some() || sd.sy.is_some() {
        let (ax, ay) = shadow_anchor(sd.algn.as_deref(), x, y, w, h);
        cx.translate(ax, ay);
        cx.scale(sd.sx.unwrap_or(1.0), sd.sy.unwrap_or(1.0));
        cx.translate(-ax, -ay);
    }
    let lw = cx.line_px(sh.line_width.unwrap_or(9525.0), fit.scale);
    cx.stroke_css("#000");
    cx.line_width(lw);
    if let Some(d) = sh.x().line_dash.as_deref().filter(|d| !d.is_empty()) {
        cx.line_dash(&dash_pattern(d, lw, false));
    }
    shape_path(cx, sh, x, y, w, h, Some(Mode::Stroke), false);
    cx.stroke();
    cx.restore();
}

fn overlay_op(blend: &str) -> CompositeOp {
    match blend {
        "mult" => CompositeOp::Multiply,
        "screen" => CompositeOp::Screen,
        "darken" => CompositeOp::Darken,
        _ => CompositeOp::Lighten,
    }
}

fn overlay_op_over(blend: &str) -> CompositeOp {
    match blend {
        "mult" => CompositeOp::Multiply,
        "screen" => CompositeOp::Screen,
        "darken" => CompositeOp::Darken,
        "lighten" => CompositeOp::Lighten,
        _ => CompositeOp::SourceOver,
    }
}

/// The faces of a preset or custom geometry shaded with the solid fill (`can`, `cube`, `<a:path fill="darken">`).
fn solid_fill(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, rule: Option<FillRule>, color: &str) {
    let cg = sh.cust_geom.as_deref();
    let desc = if cg.is_some() { None } else { Some(cx.last_preset.of(sh, w, h, cx.env.rules.ts_presets)) };
    if let Some(cg) = cg.filter(|c| c.lum.is_some()) {
        let lum = cg.lum.as_deref().unwrap_or(&[]);
        for (i, sub) in cg.subs.iter().enumerate() {
            if cg.no_fill.as_ref().and_then(|a| a.get(i)).copied().unwrap_or(false) {
                continue;
            }
            let l = lum.get(i).copied().unwrap_or(0.0);
            cx.begin_path();
            let mut ops = Vec::new();
            draw_segs(&mut ops, [sub], x, y, w / cg.w, h / cg.h);
            cx.path(ops);
            if l == 0.0 {
                cx.fill_css(color);
            } else {
                cx.fill_css(&shade_rgb(color, l));
            }
            cx.fill(rule_of(!cx.env.rules.ts_presets));
        }
    } else if let Some(PresetPath::Path(ps)) = desc.as_deref().filter(|d| matches!(d, PresetPath::Path(p) if p.sub_lum.is_some())) {
        let sl = ps.sub_lum.as_deref().unwrap_or(&[]);
        for (i, sub) in ps.subs.iter().enumerate() {
            let Some(Some(l)) = sl.get(i).copied() else { continue };
            cx.begin_path();
            let mut ops = Vec::new();
            draw_segs(&mut ops, [sub], x, y, 1.0, 1.0);
            cx.path(ops);
            if l == 0.0 {
                cx.fill_css(color);
            } else {
                cx.fill_css(&shade_rgb(color, l));
            }
            cx.fill(rule_of(ps.even_odd));
        }
    } else {
        cx.fill_css(color);
        cx.fill(rule);
    }
}

/// The faces over a non-solid fill: black or white with the alpha `|v|`.
fn shaded_faces_over(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64) {
    let cg = sh.cust_geom.as_deref();
    let d = if cg.is_some() { None } else { Some(cx.last_preset.of(sh, w, h, cx.env.rules.ts_presets)) };
    // lums per sub (None = absent entry), subs
    let (lums, subs): (Option<Vec<Option<f64>>>, Option<Vec<&[PathSeg]>>) = match (cg, d.as_deref()) {
        (Some(cg), _) => (cg.lum.as_ref().map(|l| l.iter().map(|v| Some(*v)).collect()), Some(cg.subs.iter().collect())),
        (None, Some(PresetPath::Path(ps))) => (ps.sub_lum.clone(), Some(ps.subs.iter().collect())),
        _ => (None, None),
    };
    let (Some(lums), Some(subs)) = (lums, subs) else { return };
    cx.composite(CompositeOp::SourceOver);
    for (i, sub) in subs.iter().enumerate() {
        let v = lums.get(i).copied().flatten();
        let Some(v) = v.filter(|v| truthy(*v)) else { continue };
        if cg.is_some_and(|c| c.no_fill.as_ref().and_then(|a| a.get(i)).copied().unwrap_or(false)) {
            continue;
        }
        cx.save();
        cx.global_alpha_mul(math::min(1.0, math::abs(v)));
        cx.fill_css(if v < 0.0 { "#000000" } else { "#ffffff" });
        cx.begin_path();
        let mut ops = Vec::new();
        match cg {
            Some(cg) => draw_segs(&mut ops, [*sub], x, y, w / cg.w, h / cg.h),
            None => draw_segs(&mut ops, [*sub], x, y, 1.0, 1.0),
        }
        cx.path(ops);
        cx.fill(rule_of(!cx.env.rules.ts_presets));
        cx.restore();
    }
}

fn paint_fill_block(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit) {
    cx.save();
    if let Some(fa) = sh.paint().fill_alpha
        && fa < 1.0
    {
        cx.global_alpha_mul(fa);
    }
    let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
    let ov_fill = cx.cur.fill_ov.clone();
    let ovl = sh.extras.as_ref().and_then(|e| e.fx().fill_overlay.as_ref()).filter(|o| &*o.blend != "over" && ov_fill.is_none());
    if let Some(o) = ovl {
        if is_gradient(&o.fill) {
            let p = make_linear_gradient(cx, &o.fill, x, y, w, h);
            cx.fill_style(p);
        } else {
            cx.fill_css(o.fill.color.as_ref().map_or("#000000", |c| c.as_str()));
        }
        cx.fill(rule);
        cx.composite(overlay_op(&o.blend));
    }
    let mut faces_shaded = false;
    let (mut fx, mut fy, mut fw, mut fh) = (x, y, w, h);
    let xf = x_of(sh);
    let (flip_h, flip_v) = (xf.flip_h.unwrap_or(false), xf.flip_v.unwrap_or(false));
    let unflip = !cx.env.rules.ts_gradients && (flip_h || flip_v);
    if sh.paint().fill_no_rot.unwrap_or(false) && (truthy(xf.rot.unwrap_or(0.0)) || unflip) {
        let cxm = x + w / 2.0;
        let cym = y + h / 2.0;
        // PowerPoint's fill does not turn over with the shape either
        if unflip {
            cx.translate(cxm, cym);
            cx.scale(if flip_h { -1.0 } else { 1.0 }, if flip_v { -1.0 } else { 1.0 });
            cx.translate(-cxm, -cym);
        }
        let flips = if unflip { 0 } else { u8::from(flip_h) + u8::from(flip_v) };
        let th = xf.rot.unwrap_or(0.0) / 60000.0 * PI / 180.0;
        cx.translate(cxm, cym);
        cx.rotate((if flips == 1 { 1.0 } else { -1.0 }) * th);
        cx.translate(-cxm, -cym);
        let co = math::abs(math::cos(th));
        let si = math::abs(math::sin(th));
        fw = w * co + h * si;
        fh = w * si + h * co;
        fx = cxm - fw / 2.0;
        fy = cym - fh / 2.0;
    }
    let fill = sh.fill.as_deref();
    if ov_fill.is_none() && sh.paint().use_bg_fill.unwrap_or(false) && (sh.paint().fill_image.is_some() || fill.is_some()) {
        cx.clip(rule);
        if sh.paint().use_bg_fill.unwrap_or(false) && xform_present(sh) {
            cx.push(SItem::TransformUnshape(0));
        }
        let sw = fit.slide_w * fit.scale;
        let shh = fit.slide_h * fit.scale;
        if let Some(fi) = sh.paint().fill_image.as_deref() {
            let img = cx.image(fi);
            if let (Some(_), Some(a)) = (img.as_ref(), fi.fx.as_deref().and_then(|f| f.alpha)) {
                cx.global_alpha_mul(a);
            }
            let pat = match &img {
                Some(im) if sh.paint().fill_tile.unwrap_or(false) => paint::image_tile(cx, im, fi, fit.ox, fit.oy, fit.scale, sw, shh),
                _ => None,
            };
            if let Some(p) = pat {
                cx.fill_style(p);
                cx.fill_rect(fit.ox, fit.oy, sw, shh);
            } else if let Some(im) = img {
                let r = inset_rect(fi.fill_rect.as_ref(), fit.ox, fit.oy, sw, shh);
                cx.draw_image(im.src, None, r);
            }
        } else if let Some(f) = fill {
            if is_gradient(f) {
                let p = make_linear_gradient(cx, f, fit.ox, fit.oy, sw, shh);
                cx.fill_style(p);
                cx.fill_rect(fit.ox, fit.oy, sw, shh);
            } else if let Some(p) = f.pattern.as_deref().and_then(|p| preset_pattern(cx, p, fit.ox, fit.oy, fit.scale)) {
                cx.fill_style(p);
                cx.fill_rect(fit.ox, fit.oy, sw, shh);
            } else if let Some(c) = f.color.as_ref().filter(|c| !c.as_str().is_empty()) {
                cx.fill_css(c.as_str());
                cx.fill_rect(fit.ox, fit.oy, sw, shh);
            }
        }
    } else if let Some(c) = ov_fill.as_ref() {
        // the animated fill colour (the app turns the fill solid)
        cx.fill_css(c.as_str());
        cx.fill(rule);
    } else if let Some(fi) = sh.paint().fill_image.as_deref() {
        let img = cx.image(fi);
        if let (Some(_), Some(a)) = (img.as_ref(), fi.fx.as_deref().and_then(|f| f.alpha)) {
            cx.global_alpha_mul(a);
        }
        let shadow = sh.extras.as_ref().and_then(|e| e.fx().shadow.as_ref());
        if let (Some(_), Some(sd)) = (img.as_ref(), shadow)
            && sd.sx.is_none()
            && sd.sy.is_none()
        {
            cx.shadow_color(&rgba_of(sd.color.as_str(), sd.alpha));
            cx.shadow_blur(sd.blur_rad * fit.scale * SHADOW_BLUR_K);
            let a = sd.dir_deg * PI / 180.0;
            cx.shadow_offset_plain(sd.dist * math::cos(a) * fit.scale, sd.dist * math::sin(a) * fit.scale);
        }
        if let Some(im) = img {
            if sh.paint().fill_tile.unwrap_or(false) {
                if let Some(p) = paint::image_tile(cx, &im, fi, fx, fy, fit.scale, fw, fh) {
                    cx.fill_style(p);
                    cx.fill(rule);
                }
            } else {
                // stretched: a no-repeat pattern transformed to the box (the pattern transform exists on the canvases we target)
                let r = inset_rect(fi.fill_rect.as_ref(), fx, fy, fw, fh);
                let iw = if truthy(im.w) { im.w } else { 1.0 };
                let ih = if truthy(im.h) { im.h } else { 1.0 };
                let p = cx.pattern(
                    uo_render::slides::PatternSrc::Image(im.src.clone()),
                    uo_render::slides::Repeat::NoRepeat,
                    Some([r[2] / iw, 0.0, 0.0, r[3] / ih, r[0], r[1]]),
                );
                cx.fill_style(p);
                cx.fill(rule);
            }
        }
    } else if let Some(p) = fill.and_then(|f| f.pattern.as_deref()).and_then(|p| preset_pattern(cx, p, fit.ox, fit.oy, fit.scale)) {
        cx.fill_style(p);
        cx.fill(rule);
    } else if let Some(f) = fill.filter(|f| {
        let ellipse = sh.cust_geom.is_none() && sh.geom.as_deref() == Some("ellipse");
        is_gradient(f) && f.path.as_deref() == Some("shape") && ellipse && !cx.env.rules.ts_gradients
    }) {
        cx.clip(rule);
        cx.translate(fx, fy);
        cx.scale(fw, fh);
        let p = paint::ellipse_gradient(cx, f);
        cx.fill_style(p);
        cx.fill_rect(0.0, 0.0, 1.0, 1.0);
    } else if let Some(f) = fill.filter(|f| is_gradient(f)) {
        let p = make_linear_gradient(cx, f, fx, fy, fw, fh);
        cx.fill_style(p);
        cx.fill(rule);
    } else if let Some(f) = fill.filter(|f| is_solid_with_color(f)) {
        let color = f.color.as_ref().map_or("", |c| c.as_str());
        solid_fill(cx, sh, x, y, w, h, rule, color);
        faces_shaded = true;
    }
    if !faces_shaded {
        shaded_faces_over(cx, sh, x, y, w, h);
    }
    cx.restore();
}

fn xform_present(sh: &Shape) -> bool {
    let xf = x_of(sh);
    truthy(xf.rot.unwrap_or(0.0)) || xf.flip_h.unwrap_or(false) || xf.flip_v.unwrap_or(false) || cam_of(sh).is_some()
}

fn cam_of(sh: &Shape) -> Option<CamRot> {
    let ex = sh.extras.as_ref()?;
    ex.fx().cam_rot.or_else(|| ex.fx().cam_prst.as_deref().and_then(|p| CAM_ROT.iter().find(|(k, _)| *k == p).map(|(_, v)| *v)))
}

/// `paintBody`'s shape part (the body of a plain shape): returns whether the body hosts text.
fn paint_plain_body(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit) {
    let xf = x_of(sh);
    let _ = xf;
    let extras = sh.extras.as_deref();
    let fill = sh.fill.as_deref();
    let has_visible_fill = (fill.is_some_and(|f| f.kind != FillKind::None)
        && !(sh.paint().fill_image.is_some() && !sh.paint().use_bg_fill.unwrap_or(false)))
        || (sh.paint().fill_image.is_some() && sh.paint().use_bg_fill.unwrap_or(false));
    if extras.is_some_and(|e| e.fx().shadow.is_some()) && has_visible_fill {
        paint_outer_shadow(cx, sh, x, y, w, h, fit);
    } else if sh.paint().fill_image.is_none() && !cx.env.rules.ts_presets {
        paint_line_shadow(cx, sh, x, y, w, h, fit);
    }
    let line_geom = is_line_geom(sh.geom.as_deref());
    let wire = is_wireframe(extras.and_then(|e| e.fx().extrusion.as_ref()).and_then(|e| e.mat.as_deref()));
    let ov_fill = cx.cur.fill_ov.is_some();
    let fill_present = ov_fill || sh.paint().fill_image.is_some() || fill.is_some_and(|f| f.kind != FillKind::None);
    let inverted_line = sh.geom.as_deref() == Some("lineInv") && !cx.env.rules.ts_presets;
    if !line_geom && !inverted_line && !wire && fill_present {
        paint_fill_block(cx, sh, x, y, w, h, fit);
    }
    if let Some(o) = extras.and_then(|e| e.fx().fill_overlay.as_ref())
        && (&*o.blend == "over" || ov_fill)
        && !line_geom
        && (fill.is_none_or(|f| f.kind != FillKind::None) || sh.paint().fill_image.is_some())
    {
        cx.save();
        let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
        cx.composite(overlay_op_over(&o.blend));
        if is_gradient(&o.fill) {
            let p = make_linear_gradient(cx, &o.fill, x, y, w, h);
            cx.fill_style(p);
        } else {
            cx.fill_css(o.fill.color.as_ref().map_or("#000000", |c| c.as_str()));
        }
        cx.fill(rule);
        cx.restore();
    }
    if let Some(b) = extras.and_then(|e| e.fx().bevel.as_ref())
        && !line_geom
        && (fill.is_some_and(|f| f.kind != FillKind::None) || sh.paint().fill_image.is_some() || ov_fill)
    {
        let (ops, rule) = shape_ops(&mut cx.last_preset, sh, x, y, w, h, Some(Mode::Fill), cx.env.rules.ts_presets);
        let path = cx.path_span(&ops);
        let prst = cx.opt_sym(b.prst.as_deref());
        let rig = cx.opt_sym(b.rig.as_deref());
        let mat = cx.opt_sym(b.mat.as_deref());
        let dir = cx.opt_sym(b.dir.as_deref());
        let i = u32::try_from(cx.list.effects.len()).unwrap_or(u32::MAX);
        cx.list.effects.push(Effect::Bevel(BevelEffect {
            path,
            rule: rule.unwrap_or(FillRule::NonZero),
            bx: Rect4 { x, y, w, h },
            w: b.w,
            h: b.h,
            scale: fit.scale,
            prst,
            rig,
            mat,
            dir,
        }));
        cx.push(SItem::Effect(i));
    }
    if let Some(s) = extras.and_then(|e| e.fx().inner_shadow.as_ref())
        && !line_geom
    {
        cx.save();
        let rule = shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), false);
        cx.clip(rule);
        let a = if fill.is_some_and(|f| f.kind != FillKind::None) && sh.paint().fill_image.is_none() {
            sh.paint().fill_alpha.unwrap_or(1.0)
        } else {
            1.0
        };
        if a < 1.0 {
            cx.fill_css(&rgba_of(s.color.as_str(), s.alpha * a * (1.0 - a)));
            cx.fill(rule);
        }
        let dx = s.dist * math::cos(s.dir_deg * PI / 180.0) * fit.scale;
        let dy = s.dist * math::sin(s.dir_deg * PI / 180.0) * fit.scale;
        cx.shadow_color(&rgba_of(s.color.as_str(), s.alpha * a * a));
        cx.shadow_blur(s.blur_rad * fit.scale);
        cx.shadow_offset(CtmOperand { add: -dx, k: K, axis: CtmAxis::A }, CtmOperand { add: -dy, k: K, axis: CtmAxis::B });
        cx.translate(-K, 0.0);
        cx.begin_path();
        let b = math::max(w, h);
        cx.path(vec![PathOp::Rect(Rect4 { x: x - b, y: y - b, w: w + 2.0 * b, h: h + 2.0 * b })]);
        shape_path(cx, sh, x, y, w, h, Some(Mode::Fill), true);
        cx.fill_css("#000");
        cx.fill(Some(FillRule::EvenOdd));
        cx.restore();
    }
    // outline (`lineColor = ov.line ?? sh.lineColor`)
    let line_ov = cx.cur.line_ov.clone();
    if let Some(lc) = line_ov.as_ref().or(sh.line_color.as_ref()) {
        let lc = lc.as_str();
        let line_alpha = sh.x().line_alpha().filter(|a| *a < 1.0);
        // `prevAlpha = ctx.globalAlpha` ... `ctx.globalAlpha = prevAlpha`: the list tracks the canvas's alpha
        let prev_alpha = cx.alpha();
        if let Some(a) = line_alpha {
            cx.global_alpha_mul(a);
        }
        let more = sh.x().line_more.as_deref();
        cx.stroke_css(lc);
        let cap = more.and_then(|m| m.cap.as_deref());
        if let Some(cap) = cap {
            cx.push(SItem::LineCap(if cap == "rnd" { Cap::Round } else { Cap::Square }));
        }
        let join = more.map_or(LineJoint::Miter, |m| m.join);
        if join != LineJoint::Miter {
            cx.push(SItem::LineJoin(if join == LineJoint::Round { Join::Round } else { Join::Bevel }));
        }
        let lw = cx.line_px(sh.line_width.unwrap_or(9525.0), fit.scale);
        cx.line_width(lw);
        let mut dash = match (more.and_then(|m| m.dash.as_deref()), sh.x().line_dash.as_deref()) {
            (Some(own), _) => own.iter().map(|v| v * lw).collect(),
            (None, Some(d)) if !d.is_empty() => dash_pattern(d, lw, cx.env.rules.ts_presets),
            _ => Vec::new(),
        };
        // (a square cap adds nothing to a dash: PowerPoint writes it with flat ends)
        if cap == Some("rnd") || (cap.is_some() && cx.env.rules.ts_presets) {
            // the caps are part of the dashes
            for (i, v) in dash.iter_mut().enumerate() {
                *v = math::max(0.0, *v + if i % 2 == 0 { -lw } else { lw });
            }
        }
        let dash = (!dash.is_empty()).then_some(dash);
        if let Some(d) = &dash {
            cx.line_dash(d);
            if cap == Some("sq") && !cx.env.rules.ts_presets {
                cx.push(SItem::LineCap(Cap::Butt));
            }
        }
        let head = extras.and_then(|e| e.head_arrow.as_deref()).filter(|a| !a.is_empty());
        let tail = extras.and_then(|e| e.tail_arrow.as_deref()).filter(|a| !a.is_empty());
        let arrows = head.is_some() || tail.is_some();
        let ts = cx.env.rules.ts_presets;
        let line = if arrows && !ts { open_line(&shape_ops(&mut cx.last_preset, sh, x, y, w, h, Some(Mode::Stroke), ts).0) } else { None };
        let line_fill = more.and_then(|m| m.fill.as_deref()).filter(|_| line_ov.is_none());
        let stripes = more.and_then(|m| m.cmpd.as_deref()).and_then(super::table::stripes);
        if let Some(pts) = line {
            let sizes = more.and_then(|m| m.arrow_sizes).unwrap_or(([1; 2], [1; 2]));
            let ends = [head.map(|t| (t, sizes.0)), tail.map(|t| (t, sizes.1))];
            // the heads of a thin line are the ones of a 2 pt line
            let path = arrow_line(pts, lw, 25_400.0 * fit.scale, ends, (dash.as_deref(), stripes, cap), join);
            fill_line(cx, path, line_fill, lc, [x, y, w, h], lw, fit);
            if join != LineJoint::Miter {
                cx.push(SItem::LineJoin(Join::Miter));
            }
            if dash.is_some() {
                cx.line_dash(&[]);
            }
            if line_alpha.is_some() {
                cx.global_alpha(prev_alpha);
            }
            return;
        }
        // a compound line, a gradient or a pattern: the area of the line, filled (as PowerPoint writes it)
        let area = (line_fill.is_some() || stripes.is_some()).then(|| {
            let (ops, _) = shape_ops(&mut cx.last_preset, sh, x, y, w, h, Some(Mode::Stroke), ts);
            let lines = lines_of(&ops);
            let square = cap == Some("sq") && dash.is_some();
            let lines = match &dash {
                Some(d) => dashed(&lines, d).map(|mut l| {
                    if square {
                        square_ends(&mut l, &lines, lw, [true; 2]);
                    }
                    l
                }),
                None => Some(lines),
            };
            let cap = cap.filter(|_| !square);
            lines.map(|l| line_area(&l, stripes.unwrap_or(&[(0.0, 1.0)]), lw, (cap, join))).filter(|a| !a.is_empty())
        });
        if let Some(area) = area.flatten() {
            fill_line(cx, area, line_fill, lc, [x, y, w, h], lw, fit);
        } else {
            shape_path(cx, sh, x, y, w, h, Some(Mode::Stroke), false);
            cx.stroke();
        }
        if cap.is_some() {
            cx.push(SItem::LineCap(Cap::Butt));
        }
        if join != LineJoint::Miter {
            cx.push(SItem::LineJoin(Join::Miter));
        }
        if dash.is_some() {
            cx.line_dash(&[]);
        }
        if line_geom
            && arrows
            && let Some(ends) = line_endpoints(sh.geom.as_deref(), x, y, w, h)
        {
            cx.fill_css(lc);
            if let Some(ha) = head {
                paint_arrowhead(cx, ha, ends.hx, ends.hy, ends.h_ang, lw);
            }
            if let Some(ta) = tail {
                paint_arrowhead(cx, ta, ends.tx, ends.ty, ends.t_ang, lw);
            }
        }
        if line_alpha.is_some() {
            cx.global_alpha(prev_alpha);
        }
    }
}

/// `paintBody`: the chart slot, the table, the picture or the plain body. Returns whether the shape hosts text.
fn paint_body(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit) -> E<bool> {
    let extras = sh.extras.as_deref();
    if extras.is_some_and(|e| e.chart.is_some()) {
        match cx.cur.anim.and_then(|a| a.chart.as_deref()) {
            // `ov.chartParts` (`hooks.chartParts` of an animated shape): the chart by parts
            Some(parts) => super::chart::paint_chart_parts(cx, sh, parts, x, y, w, h, fit)?,
            None => super::chart::paint_chart_slot(cx, sh, x, y, w, h, fit, None)?,
        }
        return Ok(false);
    }
    if let Some(t) = extras.and_then(|e| e.table.as_deref()) {
        let nat_w: f64 = t.col_widths_emu.iter().fold(0.0, |a, b| a + b);
        let nat_h: f64 = t.rows.iter().fold(0.0, |a, r| a + r.height_emu);
        let tw = if nat_w > 0.0 { nat_w * fit.scale } else { w };
        let th = if nat_h > 0.0 { nat_h * fit.scale } else { h };
        super::table::paint_table(cx, t, x, y, tw, th, fit)?;
        return Ok(false);
    }
    if sh.paint().image.is_some() {
        paint_picture(cx, sh, x, y, w, h, fit);
        return Ok(false);
    }
    paint_plain_body(cx, sh, x, y, w, h, fit);
    Ok(true)
}

// ------------------------------------------------------------------------------------------------ the shape

/// The body and text of one shape on the current target (`paintShape`'s inner part): `target.save()`, extrusion,
/// body, `target.restore()`, text.
fn shape_core(cx: &mut Cx<'_>, sh: &Shape, x: f64, y: f64, w: f64, h: f64, fit: &Fit, suppress_text: bool, cam_r: Option<&CamRot>) -> E {
    // `target.save(); bodyOn = !bgSt || applyPart(...)`: the background slot (`hooks.bg`) where the TS saves
    let bg_slot = match (cx.cur.anim.is_some_and(|a| a.bg), cx.cur.slot.clone()) {
        (true, Some(s)) => Some(cx.add_slot(EmitSlot { kind: EmitSlotKind::Background, bx: [x, y, w, h], base_rot_rad: 0.0, ..s })),
        _ => None,
    };
    // `fillOv = bgSt?.fillColor ?? anim?.all.fillColor` (and the line), in a re-emission
    if cx.anim_states.is_some() && cx.cur.slot.is_some() {
        let bg = bg_slot.map(|i| cx.slot_style(i));
        let all = cx.cur.all.as_ref();
        let fill_ov = bg.as_ref().and_then(|b| b.fill_color.clone()).or_else(|| all.and_then(|a| a.fill_color.clone()));
        let line_ov = bg.as_ref().and_then(|b| b.line_color.clone()).or_else(|| all.and_then(|a| a.line_color.clone()));
        cx.cur.fill_ov = fill_ov;
        cx.cur.line_ov = line_ov;
    }
    match bg_slot {
        Some(i) => cx.slot_begin(i),
        None => cx.save(),
    }
    if sh.extras.as_ref().is_some_and(|e| e.fx().extrusion.is_some()) && sh.paint().image.is_none() {
        paint_extrusion(cx, sh, x, y, w, h, fit.scale, cam_r);
    }
    let hosts = paint_body(cx, sh, x, y, w, h, fit)?;
    if bg_slot.is_some() {
        cx.slot_end();
    } else {
        cx.restore();
    }
    if hosts && sh.tx_body.is_some() && !suppress_text {
        super::text::paint_text_shape(cx, sh, x, y, w, h, fit)?;
    }
    Ok(())
}

/// `paintShape` (render.ts:532): one shape without animation.
pub fn paint_shape(cx: &mut Cx<'_>, sh: &Shape, fit: &Fit, suppress_text: bool) -> E {
    let Some(xf) = sh.xfrm else {
        // a text box without xfrm (rare): drawn at the slide's top-left corner
        if let Some(tb) = sh.tx_body.as_deref()
            && !suppress_text
        {
            super::text::paint_text(cx, sh, tb, fit.ox + 40.0, fit.oy + 40.0, 400.0, 200.0, fit.scale, false)?;
        }
        return Ok(());
    };
    let x = fit.ox + xf.x * fit.scale;
    let y = fit.oy + xf.y * fit.scale;
    let w = xf.cx * fit.scale;
    let h = xf.cy * fit.scale;
    let cam_r = cam_of(sh);
    let cam = cam_r.as_ref().map(camera_matrix);
    let has_xform = truthy(xf.rot.unwrap_or(0.0)) || xf.flip_h.unwrap_or(false) || xf.flip_v.unwrap_or(false) || cam.is_some();
    let has_alpha = sh.paint().alpha.is_some_and(|a| a < 1.0);
    // baseM: the transform before the shape's own (the use-bg-fill window and the extrusion draw in that frame)
    let needs_base =
        (sh.paint().use_bg_fill.unwrap_or(false) && has_xform) || sh.extras.as_ref().is_some_and(|e| e.fx().extrusion.is_some());
    if needs_base {
        cx.push(SItem::CaptureCtm(0));
    }
    if has_xform || has_alpha {
        cx.save();
        if has_alpha {
            cx.global_alpha_mul(sh.paint().alpha.unwrap_or(1.0));
        }
        if has_xform {
            let cxm = x + w / 2.0;
            let cym = y + h / 2.0;
            cx.translate(cxm, cym);
            if let Some(c) = cam {
                cx.transform([c[0], c[1], c[2], c[3], 0.0, 0.0]);
            }
            if truthy(xf.rot.unwrap_or(0.0)) {
                cx.rotate(xf.rot.unwrap_or(0.0) / 60000.0 * PI / 180.0);
            }
            if xf.flip_h.unwrap_or(false) {
                cx.scale(-1.0, 1.0);
            }
            if xf.flip_v.unwrap_or(false) {
                cx.scale(1.0, -1.0);
            }
            cx.translate(-cxm, -cym);
        }
    }
    // a box that takes the click covers the links drawn before (under) it (0.9.4 `coversLinks`)
    if covers_links(sh) {
        cx.covers.push(super::LinkCover {
            at: u32::try_from(cx.list.items.len()).unwrap_or(u32::MAX),
            shape: cx.shape_index,
            rect: [x, y, w, h],
        });
    }
    let body_alpha = if sh.paint().image.is_some() || sh.paint().fill_image.is_some() || sh.line_color.is_some() {
        1.0
    } else if sh.fill.as_ref().is_some_and(|f| f.kind != FillKind::None) {
        sh.paint().fill_alpha.unwrap_or(1.0)
    } else {
        0.0
    };
    if sh.extras.as_ref().is_some_and(|e| e.fx().glow.is_some()) && body_alpha > 0.0 {
        paint_glow(cx, sh, x, y, w, h, fit.scale, body_alpha);
    }
    let extras = sh.extras.as_deref();
    let fx_layer = if extras.is_some_and(|e| e.fx().reflection.is_some() || e.fx().soft_edge.is_some()) { cx.alloc_layer() } else { None };
    let result = match fx_layer {
        None => shape_core(cx, sh, x, y, w, h, fit, suppress_text, cam_r.as_ref()),
        Some(lc) => {
            let reflection = extras.is_some_and(|e| e.fx().reflection.is_some());
            let begin = cx.list.items.len();
            cx.layer_begin(lc);
            let r = shape_core(cx, sh, x, y, w, h, fit, suppress_text, cam_r.as_ref());
            if r.is_ok() {
                if extras.is_some_and(|e| e.fx().soft_edge.is_some()) {
                    apply_soft_edge(cx, sh, x, y, w, h, fit.scale);
                }
                cx.layer_end(lc, if reflection { LayerThen::Keep } else { LayerThen::Composite });
                // no layer available: the body drawn straight on the context (the TS `target = ctx`)
                let r2 = shape_core(cx, sh, x, y, w, h, fit, suppress_text, cam_r.as_ref());
                cx.layer_fallback_end(begin);
                if r2.is_ok() && reflection {
                    paint_reflection(cx, lc, sh, x, y, w, h, fit.scale);
                    cx.save();
                    cx.set_transform([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);
                    cx.draw_layer(lc);
                    cx.restore();
                    cx.release_layer(lc);
                }
                r2
            } else {
                r
            }
        }
    };
    if result.is_err()
        && let Some(lc) = fx_layer
    {
        cx.free_layer(lc);
    }
    result?;
    if has_xform || has_alpha {
        cx.restore();
    }
    Ok(())
}

/// `firstRunColor` (render.ts:203): the first run colour of the body.
fn first_run_color(sh: &Shape) -> Option<crate::color::CssColor> {
    sh.tx_body.as_ref()?.paragraphs.iter().flat_map(|p| p.runs.iter()).find_map(|r| r.color.clone())
}

/// `boxBase(x, y, w, h, m)` (render.ts:106) over the list's view box.
pub(super) fn box_base(cx: &Cx<'_>, x: f64, y: f64, w: f64, h: f64) -> [f64; 4] {
    let m = &cx.list.view;
    [(x + w / 2.0 - m.ox) / m.sw, (y + h / 2.0 - m.oy) / m.sh, w / m.sw, h / m.sh]
}

/// The shape slot of shape `i` (`shapeOpacity` + `hooks.all`): the base `paintShapeList` computes for `hooks.all`.
fn shape_slot(cx: &Cx<'_>, sh: &Shape, i: u32, fit: &Fit) -> EmitSlot {
    let Some(xf) = sh.xfrm else {
        return EmitSlot {
            kind: EmitSlotKind::Shape,
            shape: i,
            base: [0.0; 4],
            bx: [0.0; 4],
            base_rot_rad: 0.0,
            rot_deg: None,
            fill: None,
            line: None,
            text: None,
            word: None,
        };
    };
    let x = fit.ox + xf.x * fit.scale;
    let y = fit.oy + xf.y * fit.scale;
    let w = xf.cx * fit.scale;
    let h = xf.cy * fit.scale;
    let rot_deg = xf.rot.unwrap_or(0.0) / 60000.0;
    EmitSlot {
        kind: EmitSlotKind::Shape,
        shape: i,
        base: box_base(cx, x, y, w, h),
        bx: [x, y, w, h],
        base_rot_rad: (rot_deg * PI) / 180.0,
        rot_deg: Some(rot_deg),
        fill: sh.fill.as_ref().and_then(|f| f.color.clone()),
        line: sh.line_color.clone(),
        text: first_run_color(sh),
        word: None,
    }
}

/// `paintShapeList`: every shape between its shape slot's `SlotBegin`/`SlotEnd` (a `save`/`restore` when static); a shape
/// whose effects may reveal with a soft edge is drawn twice, in the painter's soft layer and in its else block (the TS
/// `acquireLayer` + `compositeLayer`, or `applyReveal` without a layer). A shape the TS would have thrown on (`Abort`) is
/// closed (layers released, saves restored) and skipped. `only`: a re-emission of one shape.
pub fn paint_shape_list(cx: &mut Cx<'_>, shapes: &[Shape], fit: &Fit, suppress_text: Option<u32>, clip_overflow: bool, only: Option<u32>) {
    cx.clip_overflow = clip_overflow;
    for (i, shp) in shapes.iter().enumerate() {
        let si = u32::try_from(i).unwrap_or(u32::MAX);
        if only.is_some_and(|o| o != si) {
            continue;
        }
        if shp.hidden {
            continue; // hidden (cNvPr hidden): the application does not draw it — animated or not (0.9.4)
        }
        cx.shape_index = si;
        let depth0 = cx.depth;
        let layers0 = cx.open_layers.len();
        let shapes_plan = cx.anim_shapes;
        let anim = shapes_plan.get(i).and_then(|a| a.as_ref()).filter(|_| shp.xfrm.is_some() && !shp.inherited.unwrap_or(false));
        if cx.stage {
            let slot = shape_slot(cx, shp, si, fit);
            let s_idx = cx.add_slot(slot.clone());
            cx.cur = CurShape { anim, slot: anim.map(|_| slot), ..CurShape::default() };
            if anim.is_some() && cx.anim_states.is_some() {
                cx.cur.all = Some(cx.slot_style(s_idx));
            }
            cx.slot_begin(s_idx);
        } else {
            cx.save();
        }
        let sup = suppress_text.is_some_and(|s| usize::try_from(s).is_ok_and(|s| s == i));
        let soft = if anim.is_some_and(|a| a.soft) { cx.alloc_soft_layer(super::cx::SOFT_LAYER_SHAPE) } else { None };
        let r = match soft {
            None => paint_shape(cx, shp, fit, sup),
            Some(lc) => {
                let begin = cx.list.items.len();
                cx.layer_begin(lc);
                let r = paint_shape(cx, shp, fit, sup);
                if r.is_ok() {
                    cx.layer_end(lc, LayerThen::Composite);
                    // no layer (or no soft reveal this frame): the shape straight on the context
                    let r2 = paint_shape(cx, shp, fit, sup);
                    cx.layer_fallback_end(begin);
                    r2
                } else {
                    r
                }
            }
        };
        if r.is_err() {
            cx.abort_to(depth0, layers0);
        } else if cx.stage {
            cx.slot_end();
        } else {
            cx.restore();
        }
        cx.cur = CurShape::default();
    }
}

/// An unused import guard for `Inset`/`ImageSrc` in builds without charts.
#[allow(dead_code)]
fn _types(_: Inset, _: ImageSrc, _: Abort) {}
