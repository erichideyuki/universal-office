//! Pictures, text boxes, shapes and groups → `draw:frame` and `draw:custom-shape`.

use super::props::{num, pt};
use super::{Line, Picture, Writer, esc};
use crate::error::DocxError;
use crate::js::JsNumber;
use crate::model::Run;
use crate::model::drawing::{DrawingAnchor, Ltrb, ShapeStyle};
use crate::model::run::{DrawingShape, DrawingTextbox, InlineImage};
use crate::word::resolve::resolve_drawing_color;

/// Where a drawing is: its anchor, or in the line.
struct Place<'p> {
    anchor: Option<&'p DrawingAnchor>,
    /// a drawing of a group: where it is in it, in twips
    inside: Option<(f64, f64)>,
}

impl<'a> Writer<'a> {
    /// The object of a run. `false`: the run has none.
    pub fn object(&mut self, r: &Run, line: &mut Line) -> Result<bool, DocxError> {
        let place = |floating: Option<bool>, anchor: Option<&'_ DrawingAnchor>| floating == Some(true) && anchor.is_some();
        let Some(ext) = r.ext() else { return Ok(false) };
        if let Some(i) = ext.image.as_deref() {
            self.comments_of(r, line);
            let anchor = i.anchor.as_deref().filter(|a| place(i.floating, Some(*a)));
            self.image(i, &Place { anchor, inside: None }, line);
        } else if let Some(t) = ext.textbox.as_deref() {
            self.comments_of(r, line);
            let anchor = t.anchor.as_deref().filter(|a| place(t.floating, Some(*a)));
            self.text_box(t, &Place { anchor, inside: None }, line)?;
        } else if let Some(s) = ext.shape.as_deref() {
            let anchor = s.anchor.as_deref().filter(|a| place(s.floating, Some(*a)));
            self.shape(s, &Place { anchor, inside: None }, line);
        } else if let Some(g) = ext.group.as_deref() {
            // each drawing of the group by itself, where it is
            let anchor = g.anchor.as_deref().filter(|a| place(g.floating, Some(*a)));
            for item in &g.items {
                let Some(e) = item.run.ext() else { continue };
                let place = Place { anchor, inside: Some((item.x.to_number(), item.y.to_number())) };
                if let Some(i) = e.image.as_deref() {
                    self.image(i, &place, line);
                } else if let Some(t) = e.textbox.as_deref() {
                    self.text_box(t, &place, line)?;
                } else if let Some(s) = e.shape.as_deref() {
                    self.shape(s, &place, line);
                }
            }
        } else {
            return Ok(false);
        }
        Ok(true)
    }

    /// The attributes of a frame, and its graphic style. `look` has more properties of the style.
    fn frame(&mut self, place: &Place<'_>, (w, h): (f64, f64), look: &str, name: &str) -> String {
        self.frames += 1;
        let n = self.frames;
        let size = format!(" svg:width=\"{}\" svg:height=\"{}\"", pt(w), pt(h));
        let (mut style, mut at) = (String::new(), " text:anchor-type=\"as-char\"".to_owned());
        if let Some(a) = place.anchor {
            let (dx, dy) = place.inside.unwrap_or_default();
            let h_rel = match &*a.pos_h.relative_from {
                "page" => "page",
                "margin" => "page-content",
                "character" => "char",
                "leftMargin" | "insideMargin" => "page-start-margin",
                "rightMargin" | "outsideMargin" => "page-end-margin",
                _ => "paragraph",
            };
            let v_rel = match &*a.pos_v.relative_from {
                "page" | "topMargin" => "page",
                "margin" => "page-content",
                "line" => "line",
                _ => "paragraph",
            };
            let align = |v: Option<&str>, names: [(&str, &'static str); 5]| {
                v.filter(|_| place.inside.is_none()).and_then(|v| names.iter().find(|n| n.0 == v)).map(|n| n.1)
            };
            let across = [("left", "left"), ("center", "center"), ("right", "right"), ("inside", "inside"), ("outside", "outside")];
            let down = [("top", "top"), ("center", "middle"), ("bottom", "bottom"), ("inside", "top"), ("outside", "bottom")];
            let h = align(a.pos_h.align.as_deref(), across);
            let v = align(a.pos_v.align.as_deref(), down);
            style.push_str(&format!(
                " style:horizontal-pos=\"{}\" style:horizontal-rel=\"{h_rel}\" style:vertical-pos=\"{}\" style:vertical-rel=\"{v_rel}\"",
                h.unwrap_or("from-left"),
                v.unwrap_or("from-top")
            ));
            style.push_str(match (&*a.wrap, a.wrap_text.as_deref()) {
                ("topAndBottom", _) => " style:wrap=\"none\"",
                ("none", _) if a.behind_doc == Some(true) => " style:wrap=\"run-through\" style:run-through=\"background\"",
                ("none", _) => " style:wrap=\"run-through\" style:run-through=\"foreground\"",
                (_, Some("left")) => " style:wrap=\"left\"",
                (_, Some("right")) => " style:wrap=\"right\"",
                (_, Some("largest")) => " style:wrap=\"biggest\"",
                _ => " style:wrap=\"parallel\" style:number-wrapped-paragraphs=\"no-limit\"",
            });
            if matches!(&*a.wrap, "tight" | "through") {
                style.push_str(" style:wrap-contour=\"true\" style:wrap-contour-mode=\"outside\"");
            }
            for (side, d) in [("left", a.dist_l), ("right", a.dist_r), ("top", a.dist_t), ("bottom", a.dist_b)] {
                num(d).into_iter().for_each(|d| style.push_str(&format!(" fo:margin-{side}=\"{}\"", pt(d))));
            }
            let offset = |v: Option<JsNumber>| num(v).unwrap_or(0.0);
            at = format!(
                " text:anchor-type=\"paragraph\" svg:x=\"{}\" svg:y=\"{}\" draw:z-index=\"{}\"",
                pt(offset(a.pos_h.offset) + dx),
                pt(offset(a.pos_v.offset) + dy),
                uo_jsnum::conv::to_uint32(offset(a.relative_height))
            );
        }
        style.push_str(look);
        let style = if style.is_empty() {
            String::new()
        } else {
            let name = self.auto.name("fr", format!(" style:family=\"graphic\"><style:graphic-properties{style}/></style:style>"));
            format!(" draw:style-name=\"{name}\"")
        };
        format!(" draw:name=\"{name}{n}\"{style}{at}{size}")
    }

    fn image(&mut self, i: &InlineImage, place: &Place<'_>, line: &mut Line) {
        if self.omit_images {
            return;
        }
        let media = &self.doc.media;
        let Some(data) = media.get(i.data.0) else { return };
        let ext = uo_text::case::to_lowercase_str(&i.ext);
        let path = match self.pictures.iter().find(|p| std::ptr::eq(p.data, data)) {
            Some(p) => p.path.clone(),
            None => {
                let path = format!("Pictures/img{}.{}", self.pictures.len() + 1, esc(&ext));
                self.pictures.push(Picture { path: path.clone(), data, ext });
                path
            }
        };
        let frame = self.frame(place, (i.width_twips.to_number(), i.height_twips.to_number()), "", "Image");
        line.x.push_str(&format!(
            "<draw:frame{frame}><draw:image xlink:href=\"{path}\" xlink:type=\"simple\" xlink:show=\"embed\" xlink:actuate=\"onLoad\"/></draw:frame>"
        ));
    }

    /// The fill and the outline of a shape as properties of a frame.
    fn look(&self, s: Option<&ShapeStyle>, insets: Option<&Ltrb>) -> String {
        let theme = &self.fmt.theme;
        let mut x = String::new();
        let fill = s.and_then(|s| resolve_drawing_color(s.fill.as_ref(), theme)).filter(|c| c.len() == 6);
        match fill {
            Some(c) => x.push_str(&format!(" fo:background-color=\"#{c}\" draw:fill=\"solid\" draw:fill-color=\"#{c}\"")),
            None => x.push_str(" fo:background-color=\"transparent\" draw:fill=\"none\""),
        }
        match s.and_then(|s| s.line.as_deref()) {
            Some(l) => {
                let c = resolve_drawing_color(Some(&l.color), theme).filter(|c| c.len() == 6).unwrap_or_else(|| "000000".into());
                let w = pt(l.width_pt.to_number() * 20.0);
                let dash = l.dash.as_deref().is_some_and(|d| d != "solid");
                x.push_str(&format!(
                    " fo:border=\"{w} {} #{c}\" draw:stroke=\"{}\" svg:stroke-width=\"{w}\" svg:stroke-color=\"#{c}\"",
                    if dash { "dashed" } else { "solid" },
                    if dash { "dash" } else { "solid" }
                ));
            }
            None => x.push_str(" fo:border=\"none\" draw:stroke=\"none\""),
        }
        if let Some(i) = insets {
            for (side, v) in [("left", i.l), ("top", i.t), ("right", i.r), ("bottom", i.b)] {
                x.push_str(&format!(" fo:padding-{side}=\"{}\"", pt(v.to_number())));
            }
        }
        x
    }

    fn text_box(&mut self, t: &DrawingTextbox, place: &Place<'_>, line: &mut Line) -> Result<(), DocxError> {
        let cell = self.cell_format.take();
        let text = self.story_xml(&t.content)?;
        self.cell_format = cell;
        let mut look = self.look(t.shape.as_deref(), t.insets.as_ref());
        match t.v_anchor.as_deref() {
            Some("ctr") => look.push_str(" draw:textarea-vertical-align=\"middle\""),
            Some("b") => look.push_str(" draw:textarea-vertical-align=\"bottom\""),
            _ => {}
        }
        let frame = self.frame(place, (t.width_twips.to_number(), t.height_twips.to_number()), &look, "Frame");
        line.x.push_str(&format!("<draw:frame{frame}><draw:text-box>{text}</draw:text-box></draw:frame>"));
        Ok(())
    }

    fn shape(&mut self, s: &DrawingShape, place: &Place<'_>, line: &mut Line) {
        if s.hidden == Some(true) || s.hr == Some(true) {
            return;
        }
        let kind = match &*s.style.geom {
            "ellipse" => "ellipse",
            "rect" => "rectangle",
            "roundRect" => "round-rectangle",
            // another geometry would be drawn as a box
            _ => return,
        };
        let (w, h) = (s.width_twips.to_number(), s.height_twips.to_number());
        let look = self.look(Some(&s.style), None);
        let frame = self.frame(place, (w, h), &look, "Shape");
        let path = if kind == "ellipse" { "U 10800 10800 10800 10800 0 360 Z N" } else { "M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N" };
        line.x.push_str(&format!(
            "<draw:custom-shape{frame}><draw:enhanced-geometry svg:viewBox=\"0 0 21600 21600\" draw:type=\"{kind}\" draw:enhanced-path=\"{path}\"/></draw:custom-shape>"
        ));
    }
}
