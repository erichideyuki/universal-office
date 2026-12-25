//! Frames and shapes → DrawingML: pictures, text boxes, and the simple shapes with their text.

use uo_jsnum::math::{abs, max, min};
use uo_jsnum::parse::parse_int;
use uo_opc::xml::Element;

use super::super::reader::decode_base64;
use super::props::{RunFormat, border, hex, length, padding};
use super::{Conv, Inline, Place, esc, int, within};

/// Twips → EMU.
const EMU: f64 = 635.0;
/// The largest size of a drawing (22 inches), in twips.
const MAX_SIZE: f64 = 31_680.0;
const MAX_IMAGE_REPLACEMENTS: usize = 8;

/// The content type of a picture Word knows.
pub fn image_type(ext: &str) -> Option<&'static str> {
    Some(match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "tif" | "tiff" => "image/tiff",
        "emf" => "image/x-emf",
        "wmf" => "image/x-wmf",
        _ => return None,
    })
}

/// The kind of a picture without a name, by its first bytes.
fn kind_of(data: &[u8]) -> &'static str {
    match data {
        [0xff, 0xd8, ..] => "jpeg",
        [b'G', b'I', b'F', ..] => "gif",
        [b'B', b'M', ..] => "bmp",
        _ => "png",
    }
}

impl<'d> Conv<'_, 'd> {
    /// A `draw:` element in the text.
    pub fn drawing(&mut self, e: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        if self.depth >= self.limits.max_nesting {
            let text = e.text_content();
            return self.text(st, f, &text);
        }
        self.depth += 1;
        match e.name() {
            "draw:g" => e.child_elements().filter(|c| c.name().starts_with("draw:")).for_each(|c| self.drawing(c, st, f)),
            "draw:frame" => {
                if let Some(id) = self.picture(e, st) {
                    let g = picture_xml(&id, self.size(e));
                    self.place(e, &g, st, f);
                } else if let Some(b) = e.first_child("draw:text-box") {
                    self.text_box(e, b, "rect", st, f);
                } else if let Some(o) = e.child_elements().find(|c| c.name() == "table:table") {
                    // a table in a frame
                    self.text_box(e, o, "rect", st, f);
                }
            }
            "draw:custom-shape" | "draw:rect" | "draw:ellipse" | "draw:circle" | "draw:caption" => {
                let kind = e.first_child("draw:enhanced-geometry").and_then(|g| g.attr("draw:type")).unwrap_or("");
                let preset = match (e.name(), kind) {
                    ("draw:ellipse" | "draw:circle", _) | (_, "ellipse") => "ellipse",
                    (_, "round-rectangle") => "roundRect",
                    (_, "isosceles-triangle") => "triangle",
                    (_, "right-triangle") => "rtTriangle",
                    (_, "diamond") => "diamond",
                    (_, "parallelogram") => "parallelogram",
                    (_, "trapezoid") => "trapezoid",
                    (_, "hexagon") => "hexagon",
                    (_, "octagon") => "octagon",
                    (_, "right-arrow") => "rightArrow",
                    (_, "left-arrow") => "leftArrow",
                    (_, "up-arrow") => "upArrow",
                    (_, "down-arrow") => "downArrow",
                    (_, "star5") => "star5",
                    (_, "heart") => "heart",
                    (_, "smiley") => "smileyFace",
                    _ => "rect",
                };
                self.text_box(e, e, preset, st, f);
            }
            "draw:line" | "draw:connector" => self.line(e, st, f),
            // a drawing of points: the text in it
            _ => {
                let blocks: Vec<Element<'d>> = e.child_elements().filter(|c| matches!(c.name(), "text:p" | "text:list")).collect();
                if !blocks.is_empty() {
                    self.text_box(e, e, "rect", st, f);
                }
            }
        }
        self.depth -= 1;
    }

    /// The width and the height in twips.
    fn size(&self, e: Element<'d>) -> (f64, f64) {
        let inner = e.first_child("draw:text-box");
        let of = |k: &str, least: &str| {
            let v = length(e.attr(k)).or_else(|| length(inner.and_then(|b| b.attr(least))));
            within(v.or_else(|| length(self.graphic(e, k))).unwrap_or(0.0), 0.0, MAX_SIZE)
        };
        (of("svg:width", "fo:min-width"), of("svg:height", "fo:min-height"))
    }

    /// A property of the graphic style of a drawing.
    fn graphic(&self, e: Element<'d>, attr: &str) -> Option<&'d str> {
        self.ix.property("graphic", e.attr("draw:style-name"), "style:graphic-properties", attr)
    }

    /// The relationship of the picture of a frame. A frame may have the same one in several kinds: the first that Word knows.
    fn picture(&mut self, frame: Element<'d>, st: &mut Inline<'_>) -> Option<String> {
        for image in frame.children_named("draw:image").take(MAX_IMAGE_REPLACEMENTS) {
            if let Some(href) = image.attr("xlink:href").filter(|h| !h.is_empty()) {
                let path = href.strip_prefix("./").unwrap_or(href);
                if let Some(target) = self.media(path) {
                    return Some(st.part.rel("image", &target, false));
                }
                if href.starts_with("http:") || href.starts_with("https:") {
                    return None;
                }
            } else if let Some(b) = image.first_child("office:binary-data") {
                let text: String = b.text_content().chars().filter(|c| !uo_jsnum::text::is_js_space(*c)).collect();
                let Ok(data) = decode_base64(&text) else { continue };
                let target = self.add_media(kind_of(&data), data);
                return Some(st.part.rel("image", &target, false));
            }
        }
        None
    }

    fn media(&mut self, path: &str) -> Option<String> {
        if let Some(t) = self.media.get(path) {
            return t.clone();
        }
        let data = self.pkg.part(path).ok().flatten().filter(|d| !d.is_empty()).map(<[u8]>::to_vec);
        let target = data.and_then(|data| {
            let ext = path.rsplit('/').next().unwrap_or(path).rsplit_once('.').map(|e| e.1.to_ascii_lowercase());
            let ext = ext.unwrap_or_else(|| kind_of(&data).to_owned());
            image_type(&ext)?;
            Some(self.add_media(&ext, data))
        });
        self.media.insert(path.to_owned(), target.clone());
        target
    }

    fn add_media(&mut self, ext: &str, data: Vec<u8>) -> String {
        let target = format!("media/image{}.{ext}", self.media_parts.len() + 1);
        self.media_parts.push((format!("word/{target}"), data));
        target
    }

    /// A shape with the text of `content`.
    fn text_box(&mut self, e: Element<'d>, content: Element<'d>, preset: &str, st: &mut Inline<'_>, f: &RunFormat) {
        let (w, h) = self.size(e);
        let mut text = String::new();
        let is_table = content.name() == "table:table";
        if is_table || content.child_elements().any(|c| super::is_block(c.name())) {
            let before = std::mem::take(&mut self.prefix);
            text = self.apart(st.part, |c, part| {
                if is_table {
                    c.table(content, part, Place::Inside);
                } else {
                    c.blocks(content, part, Place::Inside, None);
                }
                if part.last_ppr.is_none() {
                    part.x.push_str("<w:p/>");
                }
            });
            self.prefix = before;
            text = format!("<wps:txbx><w:txbxContent>{text}</w:txbxContent></wps:txbx>");
        }
        let frame = e.name() == "draw:frame";
        let fill = match (self.graphic(e, "draw:fill"), self.graphic(e, "draw:fill-color").and_then(hex)) {
            (Some("none"), _) => None,
            (Some("solid"), c) => c,
            (_, c) if !frame => c,
            _ => self.graphic(e, "fo:background-color").and_then(hex),
        };
        let solid = |c: &str| format!("<a:solidFill><a:srgbClr val=\"{c}\"/></a:solidFill>");
        let fill = fill.map_or_else(|| "<a:noFill/>".to_owned(), |c| solid(&c));
        let line = if frame { self.frame_line(e) } else { self.stroke(e) };
        let style = self.ix.chain("graphic", e.attr("draw:style-name"));
        let style = style.into_iter().find_map(|s| s.first_child("style:graphic-properties").filter(|g| padding(*g, "left").is_some()));
        let pad = |side: &str| int(style.and_then(|s| padding(s, side)).unwrap_or(0.0) * EMU);
        let anchor = match self.graphic(e, "draw:textarea-vertical-align") {
            Some("middle") => "ctr",
            Some("bottom") => "b",
            _ => "t",
        };
        // a frame with only the least height grows with its text
        let grows = frame && e.attr("svg:height").is_none() || self.graphic(e, "draw:auto-grow-height") == Some("true");
        let shape = format!(
            "<a:graphicData uri=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\"><wps:wsp><wps:cNvSpPr{}/>\
<wps:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"{}\" cy=\"{}\"/></a:xfrm><a:prstGeom prst=\"{preset}\"><a:avLst/></a:prstGeom>{fill}{line}</wps:spPr>\
{text}<wps:bodyPr wrap=\"square\" lIns=\"{}\" tIns=\"{}\" rIns=\"{}\" bIns=\"{}\" anchor=\"{anchor}\">{}</wps:bodyPr></wps:wsp></a:graphicData>",
            if frame { " txBox=\"1\"" } else { "" },
            int(w * EMU),
            int(h * EMU),
            pad("left"),
            pad("top"),
            pad("right"),
            pad("bottom"),
            if grows { "<a:spAutoFit/>" } else { "<a:noAutofit/>" },
        );
        self.place(e, &shape, st, f);
    }

    fn line(&mut self, e: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        let at = |k: &str| length(e.attr(k)).unwrap_or(0.0);
        let (x1, y1, x2, y2) = (at("svg:x1"), at("svg:y1"), at("svg:x2"), at("svg:y2"));
        let (w, h) = (min(abs(x2 - x1), MAX_SIZE), min(abs(y2 - y1), MAX_SIZE));
        let flip = if (x2 < x1) != (y2 < y1) { " flipV=\"1\"" } else { "" };
        let shape = format!(
            "<a:graphicData uri=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\"><wps:wsp><wps:cNvCnPr/>\
<wps:spPr><a:xfrm{flip}><a:off x=\"0\" y=\"0\"/><a:ext cx=\"{}\" cy=\"{}\"/></a:xfrm><a:prstGeom prst=\"line\"><a:avLst/></a:prstGeom>{}</wps:spPr>\
<wps:bodyPr/></wps:wsp></a:graphicData>",
            int(w * EMU),
            int(h * EMU),
            self.stroke(e)
        );
        self.place_at(e, (w, h), (min(x1, x2), min(y1, y2)), &shape, st, f);
    }

    /// The outline of a shape.
    fn stroke(&self, e: Element<'d>) -> String {
        if matches!(self.graphic(e, "draw:stroke"), Some("none")) {
            return "<a:ln><a:noFill/></a:ln>".to_owned();
        }
        let color = self.graphic(e, "svg:stroke-color").and_then(hex).unwrap_or_else(|| "000000".into());
        let width = length(self.graphic(e, "svg:stroke-width")).unwrap_or(0.0);
        let dash = if self.graphic(e, "draw:stroke") == Some("dash") { "<a:prstDash val=\"dash\"/>" } else { "" };
        format!("<a:ln w=\"{}\"><a:solidFill><a:srgbClr val=\"{color}\"/></a:solidFill>{dash}</a:ln>", int(max(width * EMU, 3175.0)))
    }

    /// The border of a frame: only the four sides at once.
    fn frame_line(&self, e: Element<'d>) -> String {
        match border(self.graphic(e, "fo:border")) {
            Some(b) => {
                let (w, c) = (int(b.size / 8.0 * 12700.0), b.color);
                format!("<a:ln w=\"{w}\"><a:solidFill><a:srgbClr val=\"{c}\"/></a:solidFill></a:ln>")
            }
            None => "<a:ln><a:noFill/></a:ln>".to_owned(),
        }
    }

    fn place(&mut self, e: Element<'d>, shape: &str, st: &mut Inline<'_>, f: &RunFormat) {
        let at = |k: &str| length(e.attr(k).or_else(|| self.graphic(e, k))).unwrap_or(0.0);
        let (size, at) = (self.size(e), (at("svg:x"), at("svg:y")));
        self.place_at(e, size, at, shape, st, f);
    }

    /// The run with the drawing, in the line or where the frame is.
    fn place_at(&mut self, e: Element<'d>, size: (f64, f64), at: (f64, f64), shape: &str, st: &mut Inline<'_>, f: &RunFormat) {
        self.flush(st);
        self.drawings += 1;
        let n = self.drawings;
        let alt = ["svg:title", "svg:desc"].iter().find_map(|k| e.first_child(k)).map(|t| t.text_content()).filter(|t| !t.is_empty());
        let alt = alt.map(|t| format!(" descr=\"{}\"", esc(&t))).unwrap_or_default();
        let name = esc(e.attr("draw:name").unwrap_or("Frame"));
        let common = format!("<wp:docPr id=\"{n}\" name=\"{name}\"{alt}/><wp:cNvGraphicFramePr/><a:graphic>{shape}</a:graphic>",);
        let extent = format!(
            "<wp:extent cx=\"{}\" cy=\"{}\"/><wp:effectExtent l=\"0\" t=\"0\" r=\"0\" b=\"0\"/>",
            int(size.0 * EMU),
            int(size.1 * EMU)
        );
        let anchor = e.attr("text:anchor-type").unwrap_or("paragraph");
        let drawing = if anchor == "as-char" {
            format!("<wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\">{extent}{common}</wp:inline>")
        } else {
            self.anchor_xml(e, anchor, at, &extent, &common)
        };
        let shape = if shape.contains("<wps:wsp>") {
            format!("<mc:AlternateContent><mc:Choice Requires=\"wps\"><w:drawing>{drawing}</w:drawing></mc:Choice></mc:AlternateContent>")
        } else {
            format!("<w:drawing>{drawing}</w:drawing>")
        };
        let rpr = f.xml();
        let rpr = if rpr.is_empty() { rpr } else { format!("<w:rPr>{rpr}</w:rPr>") };
        st.part.x.push_str(&format!("<w:r>{rpr}{shape}</w:r>"));
        st.after_space = false;
    }

    fn anchor_xml(&self, e: Element<'d>, anchor: &str, at: (f64, f64), extent: &str, common: &str) -> String {
        let g = |k: &str| self.graphic(e, k);
        let page = if anchor == "page" { "page" } else { "paragraph" };
        let from = |v: &str, words: [&str; 3]| match v {
            "page" => words[0].to_owned(),
            "page-content" => words[1].to_owned(),
            "char" | "line" | "baseline" => words[2].to_owned(),
            _ if words[2] == "line" => "paragraph".to_owned(),
            _ => "column".to_owned(),
        };
        let h_from = from(g("style:horizontal-rel").unwrap_or(page), ["page", "margin", "character"]);
        let v_from = from(g("style:vertical-rel").unwrap_or(page), ["page", "margin", "line"]);
        let offset = |v: f64| format!("<wp:posOffset>{}</wp:posOffset>", int(within(v, -MAX_SIZE, MAX_SIZE) * EMU));
        let align = |v: &str| format!("<wp:align>{v}</wp:align>");
        let h = match g("style:horizontal-pos") {
            Some("left") => align("left"),
            Some("center") => align("center"),
            Some("right") => align("right"),
            Some("inside") => align("inside"),
            Some("outside") => align("outside"),
            _ => offset(at.0),
        };
        let v = match g("style:vertical-pos") {
            Some("top") => align("top"),
            Some("middle") => align("center"),
            Some("bottom") => align("bottom"),
            _ => offset(at.1),
        };
        // none = above and below; run-through = without pushing the text away; the others = on the sides
        let wrap = match g("style:wrap") {
            Some("none") => "<wp:wrapTopAndBottom/>".to_owned(),
            None | Some("run-through") => "<wp:wrapNone/>".to_owned(),
            Some(w) => {
                let side = match w {
                    "left" => "left",
                    "right" => "right",
                    "biggest" | "dynamic" => "largest",
                    _ => "bothSides",
                };
                format!("<wp:wrapSquare wrapText=\"{side}\"/>")
            }
        };
        let behind = g("style:wrap") == Some("run-through") && g("style:run-through") == Some("background");
        let away = |side: &str| {
            let v = length(g(&format!("fo:margin-{side}")).or_else(|| g("fo:margin"))).unwrap_or(0.0);
            int(within(v, 0.0, MAX_SIZE) * EMU)
        };
        let z = parse_int(e.attr("draw:z-index").unwrap_or("0"), 10);
        let z = if z >= 0.0 { min(z, 1e8) } else { 0.0 };
        format!(
            "<wp:anchor distT=\"{}\" distB=\"{}\" distL=\"{}\" distR=\"{}\" simplePos=\"0\" relativeHeight=\"{}\" behindDoc=\"{}\" locked=\"0\" \
layoutInCell=\"1\" allowOverlap=\"1\"><wp:simplePos x=\"0\" y=\"0\"/><wp:positionH relativeFrom=\"{h_from}\">{h}</wp:positionH>\
<wp:positionV relativeFrom=\"{v_from}\">{v}</wp:positionV>{extent}{wrap}{common}</wp:anchor>",
            away("top"),
            away("bottom"),
            away("left"),
            away("right"),
            int(z),
            u8::from(behind)
        )
    }
}

/// A picture that fills its frame.
fn picture_xml(id: &str, (w, h): (f64, f64)) -> String {
    format!(
        "<a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"><pic:pic><pic:nvPicPr><pic:cNvPr id=\"0\" name=\"\"/><pic:cNvPicPr/></pic:nvPicPr>\
<pic:blipFill><a:blip r:embed=\"{id}\"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"{}\" cy=\"{}\"/></a:xfrm>\
<a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData>",
        int(w * EMU),
        int(h * EMU)
    )
}
