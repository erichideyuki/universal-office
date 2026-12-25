//! Where a comment ends: an `.odt` says it after the last run the comment is on.

use std::collections::{HashMap, HashSet};

use super::{Block, MAX_DEPTH, final_blocks};
use crate::js::NumKey;
use crate::model::story::Story;
use crate::model::{Document, Run};

/// How many runs each comment is on, in the paragraphs the writer writes.
pub fn runs(doc: &Document) -> HashMap<NumKey, usize> {
    let mut c = Count { doc, notes: HashSet::new(), out: HashMap::new() };
    if !doc.comments.is_empty() {
        c.story(&doc.body, 0);
        doc.hf.iter().for_each(|p| c.story(&p.story, 0));
    }
    c.out
}

struct Count<'a> {
    doc: &'a Document,
    /// the notes counted: a note in itself ends here
    notes: HashSet<(bool, NumKey)>,
    out: HashMap<NumKey, usize>,
}

impl Count<'_> {
    fn story(&mut self, story: &Story, depth: u32) {
        if depth >= MAX_DEPTH {
            return;
        }
        for (_, b) in final_blocks(story) {
            match b {
                Block::P(p) => p.runs.iter().for_each(|r| self.run(r, depth)),
                Block::T(t) => t.rows.iter().flat_map(|r| &r.cells).for_each(|c| self.story(&c.content, depth + 1)),
            }
        }
    }

    fn run(&mut self, r: &Run, depth: u32) {
        for id in r.props.comment_ids.iter().flatten() {
            *self.out.entry(NumKey::new(id.to_number())).or_default() += 1;
        }
        let Some(ext) = r.ext() else { return };
        if let Some(n) = &ext.note_ref {
            let (end, id) = (&*n.kind == "endnote", NumKey::new(n.id.to_number()));
            let map = if end { &self.doc.notes.endnotes } else { &self.doc.notes.footnotes };
            if let Some(story) = map.get(&id).filter(|_| self.notes.insert((end, id))) {
                self.story(story, depth + 1);
            }
        }
        if let Some(t) = ext.textbox.as_deref() {
            self.story(&t.content, depth + 1);
        }
        for t in ext.group.iter().flat_map(|g| &g.items).filter_map(|i| i.run.ext()?.textbox.as_deref()) {
            self.story(&t.content, depth + 1);
        }
    }
}
