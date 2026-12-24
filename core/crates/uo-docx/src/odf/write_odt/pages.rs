//! The body with its sections, and a master page with its page layout for each: size, margins, columns, headers and footers.

use uo_jsnum::math::{abs, max};

use super::props::{num, pt};
use super::styles::STANDARD;
use super::{Lists, Writer, final_blocks};
use crate::error::DocxError;
use crate::ids::HfPartId;
use crate::model::section::{SectPr, Section};

/// The master page of section `k`, and the one of its first page when that one has a header of its own.
fn master_names(k: usize) -> (String, String) {
    if k == 0 { (STANDARD.to_owned(), "First_20_Page".to_owned()) } else { (format!("MP{k}"), format!("MPF{k}")) }
}

fn columns(s: &SectPr) -> u32 {
    s.cols.as_ref().map_or(1, |c| uo_jsnum::conv::to_uint32(c.count.to_number())).clamp(1, 45)
}

fn columns_xml(s: &SectPr) -> String {
    let n = columns(s);
    let Some(c) = s.cols.as_ref().filter(|_| n > 1) else { return String::new() };
    let line = if c.sep { "<style:column-sep style:width=\"0.5pt\" style:color=\"#000000\"/>" } else { "" };
    format!("<style:columns fo:column-count=\"{n}\" fo:column-gap=\"{}\">{line}</style:columns>", pt(c.space_twips.to_number()))
}

/// A section that goes on in the page of the one before.
fn continuous(k: usize, s: &Section) -> bool {
    k > 0 && s.sect_pr.r#type.as_deref().or(s.sect.as_deref().map(|p| &*p.r#type)) == Some("continuous")
}

impl Writer<'_> {
    pub fn body_xml(&mut self) -> Result<String, DocxError> {
        let doc = self.doc;
        let sections = &doc.sections;
        let mut x = String::new();
        let mut lists = Lists::default();
        let mut open = false;
        let (mut now, mut k) = (usize::MAX, 0);
        let blocks = final_blocks(&doc.body);
        let last = blocks.len().saturating_sub(1);
        for (i, (at, b)) in blocks.iter().enumerate() {
            // the section of the block: the last one that starts before it
            while sections.get(k + 1).is_some_and(|s| s.block_start.to_number() <= *at as f64) {
                k += 1;
            }
            if k != now {
                self.end_lists(&mut lists, 0, &mut x);
                if std::mem::take(&mut open) {
                    x.push_str("</text:section>");
                }
                if let Some(s) = sections.get(k) {
                    if !continuous(k, s) {
                        self.master = self.first_master(k, s);
                    }
                    if self.apart(k) {
                        let style = self.auto.name(
                            "Sect",
                            format!(
                                " style:family=\"section\"><style:section-properties>{}</style:section-properties></style:style>",
                                columns_xml(&s.sect_pr)
                            ),
                        );
                        x.push_str(&format!("<text:section text:style-name=\"{style}\" text:name=\"Section{}\">", k + 1));
                        open = true;
                    }
                }
                now = k;
            }
            self.block(b, &mut lists, &mut x)?;
            if i == last {
                self.end_lists(&mut lists, 0, &mut x);
            }
        }
        if open {
            x.push_str("</text:section>");
        }
        if x.is_empty() {
            x.push_str("<text:p text:style-name=\"Standard\"/>");
        }
        Ok(x)
    }

    /// Whether the columns of section `k` are of a part of the page: it goes on from the one before, or the next one from it.
    fn apart(&self, k: usize) -> bool {
        let s = &self.doc.sections;
        let shares = |k: usize| s.get(k).is_some_and(|x| continuous(k, x));
        s.get(k).is_some_and(|x| columns(&x.sect_pr) > 1) && (shares(k) || shares(k + 1))
    }

    /// What the first paragraph of a section says: its master page and, after `|`, the number of the page.
    fn first_master(&self, k: usize, s: &Section) -> Option<String> {
        let (name, first) = master_names(k);
        let title = s.sect_pr.title_pg == Some(true);
        let start = num(s.sect_pr.pg_num_start).filter(|n| *n >= 0.0).map(uo_jsnum::format::to_js_string);
        // the first section has the first master page anyway
        (k > 0 || title || start.is_some()).then(|| format!("{}|{}", if title { first } else { name }, start.unwrap_or_default()))
    }

    /// The part of a slot: a section without one has the one of the section before.
    fn slot(&self, k: usize, header: bool, kind: &str) -> Option<HfPartId> {
        self.doc.sections.iter().take(k + 1).rev().find_map(|s| (if header { &s.headers } else { &s.footers }).get(kind).copied())
    }

    /// The page layouts and the master pages.
    pub fn pages_xml(&mut self) -> Result<(String, String), DocxError> {
        let doc = self.doc;
        let (mut layouts, mut masters) = (String::new(), String::new());
        let default = [Section::default()];
        let sections: &[Section] = if doc.sections.is_empty() { &default } else { &doc.sections };
        let even = self.fmt.settings.even_and_odd_headers;
        for (k, s) in sections.iter().enumerate().filter(|(k, s)| !continuous(*k, s)) {
            let sp = &*s.sect_pr;
            let title = sp.title_pg == Some(true);
            let has = |w: &Self, header| ["default", "even", "first"].iter().any(|t| w.slot(k, header, t).is_some());
            let (header, footer) = (has(self, true), has(self, false));
            let layout = format!("pm{}", k + 1);
            layouts.push_str(&layout_xml(&layout, s, header, footer, self.apart(k)));
            let (name, first) = master_names(k);
            let story = |w: &mut Self, header: bool, kind: &str, tag: &str| -> Result<String, DocxError> {
                let Some(part) = w.slot(k, header, kind).and_then(|p| doc.hf.get(p.index())) else { return Ok(String::new()) };
                let x = w.story_xml(&part.story)?;
                let x = if x.is_empty() { "<text:p/>".to_owned() } else { x };
                Ok(format!("<{tag}>{x}</{tag}>"))
            };
            let mut x = String::new();
            for (header, tag) in [(true, "style:header"), (false, "style:footer")] {
                x.push_str(&story(self, header, "default", tag)?);
                if even && !x.is_empty() {
                    x.push_str(&story(self, header, "even", &format!("{tag}-left"))?);
                }
            }
            masters
                .push_str(&format!("<style:master-page style:name=\"{name}\" style:page-layout-name=\"{layout}\">{x}</style:master-page>"));
            if title {
                let x = format!("{}{}", story(self, true, "first", "style:header")?, story(self, false, "first", "style:footer")?);
                masters.push_str(&format!(
                    "<style:master-page style:name=\"{first}\" style:page-layout-name=\"{layout}\" style:next-style-name=\"{name}\">{x}</style:master-page>"
                ));
            }
        }
        Ok((layouts, masters))
    }
}

fn layout_xml(name: &str, s: &Section, header: bool, footer: bool, apart: bool) -> String {
    let sp = &*s.sect_pr;
    let of = |v: f64, or: f64| if v > 0.0 { v } else { or };
    let (w, h) = (of(sp.page_width_twips.to_number(), 11906.0), of(sp.page_height_twips.to_number(), 16838.0));
    let landscape = s.sect.as_deref().and_then(|p| p.orient.as_deref()).map_or(w > h, |o| o == "landscape");
    let (top, bottom) = (abs(sp.margin_top_twips.to_number()), abs(sp.margin_bottom_twips.to_number()));
    // an .odt has the margin before the header, and the height of the header before the text
    let split = |has: bool, margin: f64, distance: f64| if has { (distance, max(margin - distance, 0.0)) } else { (margin, 0.0) };
    let (top, header_height) = split(header, top, num(sp.header_distance_twips).unwrap_or(708.0));
    let (bottom, footer_height) = split(footer, bottom, num(sp.footer_distance_twips).unwrap_or(708.0));
    let mut x = format!(
        "<style:page-layout style:name=\"{name}\"><style:page-layout-properties fo:page-width=\"{}\" fo:page-height=\"{}\" style:print-orientation=\"{}\" fo:margin-top=\"{}\" fo:margin-bottom=\"{}\" fo:margin-left=\"{}\" fo:margin-right=\"{}\"",
        pt(w),
        pt(h),
        if landscape { "landscape" } else { "portrait" },
        pt(top),
        pt(bottom),
        pt(sp.margin_left_twips.to_number()),
        pt(sp.margin_right_twips.to_number())
    );
    let format = match sp.pg_num_fmt.as_deref() {
        Some("lowerLetter") => "a",
        Some("upperLetter") => "A",
        Some("lowerRoman") => "i",
        Some("upperRoman") => "I",
        _ => "1",
    };
    x.push_str(&format!(" style:num-format=\"{format}\""));
    if s.sect.as_deref().is_some_and(|p| p.bidi == Some(true)) {
        x.push_str(" style:writing-mode=\"rl-tb\"");
    }
    x.push_str(&format!(">{}</style:page-layout-properties>", if apart { String::new() } else { columns_xml(sp) }));
    for (kind, has, height, gap) in [("header", header, header_height, "bottom"), ("footer", footer, footer_height, "top")] {
        if has {
            x.push_str(&format!(
                "<style:{kind}-style><style:header-footer-properties fo:min-height=\"{}\" fo:margin-{gap}=\"0pt\"/></style:{kind}-style>",
                pt(height)
            ));
        }
    }
    x + "</style:page-layout>"
}
