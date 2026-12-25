//! `styles.xml` and `settings.xml` of the converted document.

use std::collections::HashMap;

use super::index::{Index, display_name};
use super::props::{ParaFormat, R, length, run_format};
use super::{Conv, HEAD, NS, esc, int};

/// The id of every named style of paragraphs and of text: its name without what an id does not have.
pub fn ids<'d>(ix: &Index<'d>) -> HashMap<(&'d str, &'d str), String> {
    let mut out = HashMap::new();
    // the ids said, and the last number each one was given
    let mut used: HashMap<String, u32> = HashMap::new();
    for (&(family, name), e) in &ix.named {
        if !matches!(family, "paragraph" | "text") {
            continue;
        }
        let mut id: String = display_name(*e, name).chars().filter(|c| c.is_alphanumeric()).take(super::MAX_NAME).collect();
        if id.is_empty() {
            id = "Style".into();
        }
        let mut unique = id.clone();
        // the ids of Word do not tell capitals apart
        let key = uo_text::case::to_lowercase_str(&id);
        while used.contains_key(&uo_text::case::to_lowercase_str(&unique)) {
            let n = used.get(&key).copied().unwrap_or(1).saturating_add(1);
            used.insert(key.clone(), n);
            unique = format!("{id}{n}");
        }
        used.insert(uo_text::case::to_lowercase_str(&unique), 1);
        out.insert((family, name), unique);
    }
    out
}

impl Conv<'_, '_> {
    pub fn styles_xml(&mut self) -> String {
        self.ix.in_styles = true;
        let mut x = format!("{HEAD}<w:styles {NS}><w:docDefaults>");
        let default = self.ix.default_style("paragraph");
        let mut look = run_format(default.and_then(|d| d.first_child("style:text-properties")), &self.ix, || 24.0);
        if look.get(R::Sz).is_none() {
            // Word has 10 points without one
            look.set(R::Sz, "24");
        }
        let para = ParaFormat::read(default.and_then(|d| d.first_child("style:paragraph-properties")), false, 0.0);
        x.push_str(&format!("<w:rPrDefault><w:rPr>{}</w:rPr></w:rPrDefault>", look.xml()));
        x.push_str(&format!("<w:pPrDefault><w:pPr>{}</w:pPr></w:pPrDefault></w:docDefaults>", para.xml("")));
        if !self.ix.named.contains_key(&("paragraph", "Standard")) {
            x.push_str("<w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style>");
        }
        let named: Vec<_> = self.ix.named.iter().map(|(k, e)| (*k, *e)).collect();
        for ((family, name), e) in named {
            let Some(id) = self.style_ids.get(&(family, name)).cloned() else { continue };
            let is_para = family == "paragraph";
            let kind = if is_para { "paragraph" } else { "character" };
            let default = if is_para && name == "Standard" { " w:default=\"1\"" } else { "" };
            x.push_str(&format!("<w:style w:type=\"{kind}\"{default} w:styleId=\"{}\">", esc(&id)));
            x.push_str(&format!("<w:name w:val=\"{}\"/>", esc(&display_name(e, name))));
            for (attr, tag) in [("style:parent-style-name", "basedOn"), ("style:next-style-name", "next")] {
                let of = e.attr(attr).filter(|n| *n != name).and_then(|n| self.style_ids.get(&(family, n)));
                of.into_iter().for_each(|of| x.push_str(&format!("<w:{tag} w:val=\"{}\"/>", esc(of))));
            }
            x.push_str("<w:qFormat/>");
            if is_para {
                let of = |attr| self.ix.property(family, Some(name), "style:paragraph-properties", attr);
                let rtl = matches!(of("style:writing-mode"), Some("rl-tb" | "rl"));
                let margin = length(of("fo:margin-left")).unwrap_or(0.0);
                let mut p = ParaFormat::read(e.first_child("style:paragraph-properties"), rtl, margin);
                let level = e.attr("style:default-outline-level").and_then(|l| l.parse::<u32>().ok());
                p.outline = level.and_then(|l| l.checked_sub(1)).filter(|l| *l < 9);
                let p = p.xml("");
                if !p.is_empty() {
                    x.push_str(&format!("<w:pPr>{p}</w:pPr>"));
                }
            }
            let own = self.direct(family, e).xml();
            if !own.is_empty() {
                x.push_str(&format!("<w:rPr>{own}</w:rPr>"));
            }
            x.push_str("</w:style>");
        }
        self.ix.in_styles = false;
        x + "</w:styles>"
    }

    pub fn settings_xml(&self) -> String {
        let default = self.ix.default_style("paragraph").and_then(|d| d.first_child("style:paragraph-properties"));
        let tab = length(default.and_then(|d| d.attr("style:tab-stop-distance"))).filter(|t| *t > 0.0);
        let mut x = format!("{HEAD}<w:settings {NS}>");
        x.push_str(&format!("<w:defaultTabStop w:val=\"{}\"/>", int(tab.unwrap_or(709.0))));
        if self.pages.even_odd {
            x.push_str("<w:evenAndOddHeaders/>");
        }
        x.push_str("<w:compat><w:compatSetting w:name=\"compatibilityMode\" w:uri=\"http://schemas.microsoft.com/office/word\" w:val=\"15\"/></w:compat>");
        x + "</w:settings>"
    }
}
