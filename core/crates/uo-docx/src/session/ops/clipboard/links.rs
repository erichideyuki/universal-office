//! The links of what is PASTED (0.9.4 `withAllowedLink`, `filterPastedLinks*` of `universal-write.ts`): every pasted run's
//! address goes through the element's `link-schemes` (`session::link_address`); a refused one becomes plain text — without
//! the screen tip, the Hyperlink character style and the blue underline that came with the link. Applied to the paragraphs
//! of a rich copy or an HTML paste, to the tables of a copy, to pasted cells, to the text of a pasted text box and to a
//! Paste Link. A copy is made only when an address changes (the paste of 0.9.3 is unchanged otherwise, ids included).

use std::sync::Arc;

use super::super::super::Session;
use super::super::super::clipboard::{ClipPara, ClipTable};
use super::super::super::link_address::normalize_link_address;
use crate::model::Story;
use crate::model::para::Paragraph;
use crate::model::run::RunProps;
use crate::model::table::Table;
use crate::word::obj;

/// The hyperlink blues (HTML's and Word's Hyperlink style): they leave a refused pasted link.
const HYPERLINK_BLUES: [&str; 2] = ["0000FF", "0563C1"];

impl Session {
    /// `withAllowedLink(props)`: the props of a pasted run with its address checked; `None` = unchanged (no link, or the
    /// address already normalized).
    pub(crate) fn allowed_link_props(&self, props: &RunProps) -> Option<RunProps> {
        let link = props.link.as_deref()?;
        match normalize_link_address(link, self.link_schemes.as_deref()) {
            Ok(address) if address == link => None,
            Ok(address) => {
                let mut p = props.clone();
                obj::set(&mut p, "link", |x| x.link = Some(address.into()));
                Some(p)
            }
            Err(_) => {
                let mut rest = props.clone();
                obj::delete(&mut rest, "link");
                obj::delete(&mut rest, "linkTip");
                // (the TS `builtinStyleId('Hyperlink')` also defines the style when missing: a run carrying it has it)
                let hyperlink_style =
                    rest.char_style.as_deref().is_some_and(|c| !c.is_empty() && *c == *self.builtin_style_id_of("Hyperlink"));
                let link_blue =
                    rest.color.as_deref().is_some_and(|c| !c.is_empty() && HYPERLINK_BLUES.contains(&c.to_uppercase().as_str()));
                if hyperlink_style {
                    obj::delete(&mut rest, "charStyle");
                }
                if link_blue {
                    obj::delete(&mut rest, "color");
                }
                if (hyperlink_style || link_blue) && rest.underline == Some(true) {
                    obj::set(&mut rest, "underline", |x| x.underline = Some(false));
                }
                Some(rest)
            }
        }
    }

    /// `filterPastedLinks(paras)`: the paragraphs of a copy with their links checked (a copy only when one changes).
    pub(crate) fn filter_pasted_links<'a>(&self, paras: &'a [ClipPara]) -> std::borrow::Cow<'a, [ClipPara]> {
        let mut out: Option<Vec<ClipPara>> = None;
        for (i, cp) in paras.iter().enumerate() {
            for (k, run) in cp.runs.iter().enumerate() {
                let Some(next) = self.allowed_link_props(&run.props) else { continue };
                let v = out.get_or_insert_with(|| paras.to_vec());
                if let Some(r) = v.get_mut(i).and_then(|p| p.runs.get_mut(k)) {
                    r.props = Arc::new(next);
                }
            }
        }
        match out {
            Some(v) => std::borrow::Cow::Owned(v),
            None => std::borrow::Cow::Borrowed(paras),
        }
    }

    /// `filterPastedLinksInParagraph(p)`: the same filter on a paragraph that is already a copy (in place); whether one changed.
    pub(crate) fn filter_pasted_links_in_paragraph(&self, p: &mut Paragraph) -> bool {
        let mut changed = false;
        for run in &mut p.runs {
            if let Some(next) = self.allowed_link_props(&run.props) {
                run.props = Arc::new(next);
                changed = true;
            }
        }
        changed
    }

    /// The same filter over a story (its paragraphs and tables, nested ones too); whether one changed.
    fn filter_pasted_links_in_story(&self, s: &mut Story) -> bool {
        let mut changed = false;
        for i in 0..s.paras.len() {
            let needs = s.paras.get(i).is_some_and(|p| p.runs.iter().any(|r| self.allowed_link_props(&r.props).is_some()));
            if needs && let Some(p) = s.paras.make_mut(i) {
                changed |= self.filter_pasted_links_in_paragraph(p);
            }
        }
        for i in 0..s.tables.len() {
            let Some(anchor) = s.tables.get(i) else { continue };
            if let Some(t) = self.filter_pasted_links_in_table(&anchor.table)
                && let Some(a) = s.tables.make_mut(i)
            {
                a.table = Arc::new(t);
                changed = true;
            }
        }
        changed
    }

    /// `filterPastedLinksInTable(t)`: the table with the links of its cells checked, nested tables too; `None` = no change.
    pub(crate) fn filter_pasted_links_in_table(&self, t: &Table) -> Option<Table> {
        let mut out: Option<Table> = None;
        for (ri, row) in t.rows.iter().enumerate() {
            for (ci, cell) in row.cells.iter().enumerate() {
                let mut content = cell.content.clone();
                if self.filter_pasted_links_in_story(&mut content) {
                    let tt = out.get_or_insert_with(|| t.clone());
                    if let Some(c) = tt.rows.get_mut(ri).and_then(|r| r.cells.get_mut(ci)) {
                        c.content = content;
                    }
                }
            }
        }
        out
    }

    /// The tables of a copy with their links checked (a copy only when one changes).
    pub(crate) fn filter_pasted_links_in_tables<'a>(&self, tables: &'a [ClipTable]) -> std::borrow::Cow<'a, [ClipTable]> {
        let mut out: Option<Vec<ClipTable>> = None;
        for (i, ct) in tables.iter().enumerate() {
            if let Some(t) = self.filter_pasted_links_in_table(&ct.table) {
                let v = out.get_or_insert_with(|| tables.to_vec());
                if let Some(slot) = v.get_mut(i) {
                    slot.table = Arc::new(t);
                }
            }
        }
        match out {
            Some(v) => std::borrow::Cow::Owned(v),
            None => std::borrow::Cow::Borrowed(tables),
        }
    }
}
