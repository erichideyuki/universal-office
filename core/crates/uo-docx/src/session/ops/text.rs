//! Typing, Enter, Backspace, Delete and the selection (D2a): `type`, `pressEnter`,
//! `pressBackspace`, `pressDelete`, `trackedKey`, `deleteSelection`, `trackedDelete`,
//! `setSelection` of `universal-write.ts` (9701–9930, 2978), over the story of the edit context,
//! every model op guarded (`guard::guarded`, the TS wrappers 899–931).
//!
//! The parts that belong to other families are hooks those families own (record "D2b frontier
//! briefs"): `clearSelectedCells` (tables), `listEnterOnEmpty`/`listBackspaceAtStart` (lists),
//! `applyNextStyle` (styles), the extra ranges of a multi-selection (find/selection). The
//! cancelable `uw-before-input` stays in the shell, before the command (U16).

use super::super::command::{CommandError, Event, Outcome};
use super::super::guard::guarded;
use super::super::state::Selection;
use super::super::text::{CarriedProps, DocPosition, DocRange, normalize_range, para_length, props_at, without_revisions};
use super::super::{ExecCx, MarkupMode, Session};
use super::context::EditContext;
use crate::model::para::Paragraph;
use crate::model::run::Run;
use crate::text::Utf16;
use crate::word::obj;

/// The text commands.
#[derive(Debug, Clone, PartialEq)]
pub enum TextCmd {
    /// `type(text)`: typed (or IME-committed) text at the caret, over the selection
    Type { text: Utf16 },
    /// `pressEnter()`
    Enter,
    /// `pressBackspace()`
    Backspace,
    /// `pressDelete()`
    Delete,
    /// `setSelection(anchor, focus)`: clamped to the story
    SetSelection { anchor: DocPosition, focus: DocPosition },
    /// `insertCustomInline(type, data, { fallbackText })` (universal-write.ts 2108; wave 7, A1, native only): `data_json`
    /// is `JSON.stringify(data)` (the shell's; an unparsable text is `null`), `fallback_text` resolved by the shell
    InsertCustomInline { r#type: String, data_json: String, fallback_text: Utf16 },
}

fn u32_of(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

fn len_of(paras: Option<&crate::pvec::PVec<Paragraph>>, i: u32) -> u32 {
    paras.and_then(|p| p.get(i as usize)).map_or(0, |p| u32_of(para_length(p)))
}

/// Joins a paragraph to the one before as Word does (measured): the text goes on in the format of the first one, unless that
/// one is empty. What belongs to the mark that stays, the second one's, stays with it: a section break and its revision.
fn join_with_previous(paras: &mut crate::pvec::PVec<crate::model::Paragraph>, para: u32) -> crate::session::text::OpResult<DocPosition> {
    let first = (para as usize).checked_sub(1).and_then(|i| paras.get(i)).filter(|p| para_length(p) > 0);
    let kept = first.map(|p| (p.props.clone(), p.ppr.clone(), p.ppr_edited));
    let pos = guarded::merge_with_previous(paras, para)?;
    if let (Some((props, ppr, edited)), Some(p)) = (kept, paras.make_mut(pos.para as usize)) {
        let mark = std::mem::replace(&mut p.props, props);
        // the first one's go with its mark, so an absent one is copied too
        if p.props.section_break != mark.section_break || p.props.mark_ins != mark.mark_ins || p.props.mark_del != mark.mark_del {
            let own = std::sync::Arc::make_mut(&mut p.props);
            own.section_break.clone_from(&mark.section_break);
            own.mark_ins.clone_from(&mark.mark_ins);
            own.mark_del.clone_from(&mark.mark_del);
        }
        p.ppr = ppr;
        p.ppr_edited = edited;
    }
    Ok(pos)
}

/// What a key deletes of `text` when `s..e` is selected: the words with the space that would be left over. `None`: no words.
fn word_range(text: &[u16], s: usize, e: usize) -> Option<(usize, usize)> {
    let at = |i: Option<usize>| i.and_then(|i| text.get(i)).and_then(|c| char::from_u32(u32::from(*c)));
    let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || matches!(c, '_' | '\'' | '\u{2019}'));
    let space = |c: Option<char>| c == Some(' ');
    if !(s..e).any(|i| word(at(Some(i)))) {
        return None;
    }
    let (first, last) = (at(Some(s)), at(e.checked_sub(1)));
    let (before, after) = (at(s.checked_sub(1)), at(Some(e)));
    let two_before = space(before) && space(at(s.checked_sub(2)));
    let two_after = space(after) && space(at(Some(e + 1)));
    if space(first) && space(last) && word(before) && word(after) && word(at(e.checked_sub(2))) {
        return Some((s, e - 1));
    }
    // the space after: where a word may start, and the words do not end with a mark of their own (`(two)`, `two.`)
    let opens = s == 0 || matches!(before, Some(' ' | '\t' | '(' | '\u{201c}' | '\u{2018}' | '\u{2014}'));
    if space(after) && !two_after && opens && (word(last) || matches!(last, Some(' ' | ','))) {
        return Some((s, e + 1));
    }
    // the space before: what follows stands against a word
    let closes = match after {
        Some('.' | ',' | ';' | ':' | '!' | '?' | ')' | ']' | '\u{201d}' | '\u{2014}' | '\t') => true,
        Some('\u{2019}') => !word(at(Some(e + 1))),
        _ => two_after,
    };
    if closes && space(before) && !two_before && !space(first) && !space(last) {
        return Some((s - 1, e));
    }
    Some((s, e))
}

impl Session {
    /// `hasSelection()`.
    #[must_use]
    pub fn has_selection(&self) -> bool {
        self.selection.anchor != self.selection.focus
    }

    /// `range()`.
    #[must_use]
    pub fn range(&self) -> DocRange {
        DocRange { start: self.selection.anchor, end: self.selection.focus }
    }

    /// `hiddenChar(p, offset)`: the character is hidden in this markup view (deleted text in the
    /// final views, inserted text in the original). D2a takes the run rule of `revDisplay` for the
    /// views without an author filter (D2a-T3); with "Show Markup" options that turn insertions and
    /// deletions off or filter by author (D2b-F6), the layout's `RevisionDisplay.run` decides.
    pub fn hidden_char(&self, p: Option<&Paragraph>, offset: usize) -> bool {
        let Some(p) = p else { return false };
        let filtered = self.opts.markup_options.filters_text();
        if self.opts.markup == MarkupMode::All && !filtered {
            return false;
        }
        let display = filtered.then(|| self.revision_display());
        let mut acc = 0usize;
        for r in &p.runs {
            if offset < acc + r.text.len() {
                return offset >= acc
                    && match &display {
                        Some(d) => d.run(&r.props) == Some(crate::word::revisions::RunRevision::Hide),
                        None => self.run_hidden(r),
                    };
            }
            acc += r.text.len();
        }
        false
    }

    /// `revDisplay()`: the layout's display rules for the markup mode and options.
    pub(crate) fn revision_display(&self) -> crate::word::revisions::RevisionDisplay {
        use crate::word::revisions::{RevisionDisplay, RevisionMode};
        let mode = match self.opts.markup {
            MarkupMode::All => RevisionMode::All,
            MarkupMode::Simple => RevisionMode::Simple,
            MarkupMode::None => RevisionMode::Final,
            MarkupMode::Original => RevisionMode::Original,
        };
        let o = &self.opts.markup_options;
        RevisionDisplay::new(mode, Some(o.ins_del), Some(o.formatting), o.authors.as_deref(), None, None, &[])
    }

    fn run_hidden(&self, r: &Run) -> bool {
        match self.opts.markup {
            MarkupMode::All => false,
            MarkupMode::Simple | MarkupMode::None => r.props.del.is_some(),
            MarkupMode::Original => r.props.ins.is_some(),
        }
    }

    /// `canonPos(pos)`: the first of the visually equal positions.
    pub fn canon_pos(&self, pos: DocPosition) -> DocPosition {
        let p = self.paras().and_then(|ps| ps.get(pos.para as usize));
        let mut k = pos.offset as usize;
        while k > 0 && self.hidden_char(p, k - 1) {
            k -= 1;
        }
        DocPosition { para: pos.para, offset: u32_of(k) }
    }

    /// `runBefore(pos)`: the run that ends at `pos`.
    fn run_before(&self, pos: DocPosition) -> Option<&Run> {
        let p = self.paras()?.get(pos.para as usize)?;
        if pos.offset == 0 {
            return None;
        }
        let o = pos.offset as usize;
        let mut acc = 0usize;
        for r in &p.runs {
            let end = acc + r.text.len();
            if o > acc && o <= end {
                return Some(r);
            }
            acc = end;
        }
        None
    }

    /// `propsAfterNoteRef()`: text typed right after a note reference (or a note's own mark) does
    /// not take the reference style nor the superscript.
    fn props_after_note_ref(&self) -> Option<CarriedProps> {
        let r = self.run_before(self.selection.focus)?;
        let is_ref = r.ext().is_some_and(|e| e.note_ref.is_some());
        let is_mark = r.ext().and_then(|e| e.field.as_deref()).is_some_and(super::super::settle::is_note_mark_field);
        if !is_ref && !is_mark {
            return None;
        }
        let mut props = (*r.props).clone();
        obj::delete(&mut props, "charStyle");
        obj::delete(&mut props, "vertAlign");
        Some(CarriedProps { props, link: r.rpr_link.clone() })
    }

    /// `deleteSelection()`: the range goes, with the table anchors between its paragraphs.
    pub(crate) fn delete_selection(&mut self) -> Result<DocPosition, CommandError> {
        if self.opts.tracking {
            // `trackedDelete(this.range(), 'end')`: the caret after the deleted text
            return self.tracked_delete(self.range(), false);
        }
        let range = self.range();
        let DocRange { start, end } = normalize_range(range);
        let delta = end.para.saturating_sub(start.para);
        if delta > 0 && matches!(self.ctx, EditContext::Body) {
            let story = self.story_mut().ok_or(CommandError::Position)?;
            // `tableAnchors.filter((a) => a.beforePara <= start.para || a.beforePara > end.para)`
            let mut i = 0;
            while i < story.tables.len() {
                let gone = story.tables.get(i).is_some_and(|a| a.before_para > start.para && a.before_para <= end.para);
                if gone {
                    story.tables.remove(i);
                } else {
                    i += 1;
                }
            }
        }
        let paras = self.paras_mut().ok_or(CommandError::Position)?;
        let pos = guarded::delete_range(paras, range)?;
        if delta > 0 {
            self.shift_anchors(start.para, -i64::from(delta));
            self.touch_structure();
        }
        self.touch_para(pos.para as usize);
        Ok(pos)
    }

    /// `trackedDelete(range, caret)`: `start` = Backspace (the caret before), else after.
    pub(crate) fn tracked_delete(&mut self, range: DocRange, start: bool) -> Result<DocPosition, CommandError> {
        let rev = self.new_rev();
        let paras = self.paras_mut().ok_or(CommandError::Position)?;
        let r = guarded::track_delete(paras, range, &rev)?;
        for removed in &r.merged {
            self.shift_anchors(removed.saturating_sub(1), -1);
            self.touch_structure();
        }
        let at = if start { r.start } else { r.end };
        self.touch_para(at.para as usize);
        Ok(self.canon_pos(at))
    }

    /// `insertTyped(pos, text, props)`.
    pub(crate) fn insert_typed(
        &mut self,
        pos: DocPosition,
        text: &[u16],
        props: Option<&CarriedProps>,
    ) -> Result<DocPosition, CommandError> {
        let out = if self.opts.tracking {
            let rev = self.new_rev();
            let paras = self.paras_mut().ok_or(CommandError::Position)?;
            guarded::track_insert_text(paras, pos, text, &rev, props)?
        } else {
            let paras = self.paras_mut().ok_or(CommandError::Position)?;
            guarded::insert_text(paras, pos, text, props)?
        };
        self.touch_para(pos.para as usize);
        Ok(out)
    }

    /// `splitAt(pos)` (Enter).
    pub(crate) fn split_typed(&mut self, pos: DocPosition) -> Result<DocPosition, CommandError> {
        let rev = self.opts.tracking.then(|| self.new_rev());
        let ctx = self.ctx.clone();
        let doc = &mut self.doc;
        let mut ids = std::mem::take(&mut doc.ids);
        let out = match super::context::story_of_mut(doc, &ctx) {
            Some(story) => match &rev {
                Some(rev) => guarded::track_split_paragraph(&mut story.paras, &mut ids, pos, rev),
                None => guarded::split_paragraph(&mut story.paras, &mut ids, pos),
            },
            None => Err(super::super::text::OpError::Position),
        };
        self.doc.ids = ids;
        let out = out?;
        self.touch_para(pos.para as usize);
        self.touch_structure();
        Ok(out)
    }

    fn caret_at(&mut self, pos: DocPosition) {
        self.selection = Selection::caret(pos);
    }

    /// `type(text)`.
    fn type_text(&mut self, text: &[u16]) -> Result<Outcome, CommandError> {
        let clean = crate::text::text_units(text);
        // (an empty text still replaces the selection, as before)
        if self.paras().is_none() || self.locked() || (clean.is_empty() && !text.is_empty()) {
            return Ok(Outcome::Done(self.change_set()));
        }
        let text = &*clean;
        self.begin_step(false, &[]);
        if self.table_sel.is_some() {
            // selected cells: Word clears their content and types in the first
            self.clear_selected_cells()?;
            self.table_sel = None;
        }
        let mut replaced: Option<CarriedProps> = None;
        if self.has_selection() {
            let st = normalize_range(self.range()).start;
            if let Some(paras) = self.paras() {
                replaced = Some(props_at(paras, DocPosition { para: st.para, offset: st.offset.saturating_add(1) }));
            }
            let pos = self.delete_selection()?;
            self.caret_at(pos);
        }
        let props = self.pending_props.clone().or_else(|| self.props_after_note_ref()).or(replaced);
        let pos = self.insert_typed(self.selection.focus, text, props.as_ref())?;
        self.pending_props = None;
        self.caret_at(pos);
        let mut cs = self.finish();
        cs.events.push(Event::Input { text: Utf16::from_units(text.to_vec()) });
        Ok(Outcome::Done(cs))
    }

    /// `pressEnter()`.
    fn press_enter(&mut self) -> Result<Outcome, CommandError> {
        if self.paras().is_none() || self.locked() {
            return Ok(Outcome::Done(self.change_set()));
        }
        if self.list_enter_on_empty()? {
            return Ok(Outcome::Done(self.finish()));
        }
        self.begin_step(false, &[]);
        if self.has_selection() {
            let pos = self.delete_selection()?;
            self.caret_at(pos);
        }
        let at = self.selection.focus.para;
        let at_end = self.selection.focus.offset >= len_of(self.paras(), at);
        let pos = self.split_typed(self.selection.focus)?;
        self.shift_anchors(at, 1);
        if at_end {
            self.apply_next_style(at as usize)?;
        }
        self.caret_at(pos);
        Ok(Outcome::Done(self.finish()))
    }

    /// `pressBackspace()`.
    fn press_backspace(&mut self) -> Result<Outcome, CommandError> {
        if self.paras().is_none() || self.locked() {
            return Ok(Outcome::Done(self.change_set()));
        }
        // right after a note reference the first Backspace only SELECTS it
        if !self.has_selection()
            && let Some(len) =
                self.run_before(self.selection.focus).filter(|r| r.ext().is_some_and(|e| e.note_ref.is_some())).map(|r| r.text.len())
        {
            let DocPosition { para, offset } = self.selection.focus;
            self.selection =
                Selection { anchor: DocPosition { para, offset: offset.saturating_sub(u32_of(len)) }, focus: DocPosition { para, offset } };
            return Ok(Outcome::Done(self.change_set()));
        }
        if self.list_backspace_at_start()? {
            return Ok(Outcome::Done(self.finish()));
        }
        if self.opts.tracking && !self.has_selection() {
            return self.tracked_key(false);
        }
        let word = !self.opts.ts_editing;
        self.begin_step(false, &[]);
        if self.has_selection() {
            if word {
                self.fit_selected_words();
            }
            let pos = self.delete_selected_ranges()?; // `deleteSelectedRanges` (D2b-F9)
            self.caret_at(pos);
        } else {
            let DocPosition { para, offset } = self.selection.focus;
            let in_body = matches!(self.ctx, EditContext::Body);
            let prev_break =
                para > 0 && self.paras().and_then(|p| p.get(para as usize - 1)).is_some_and(|p| p.props.section_break.is_some());
            if offset > 0 {
                let paras = self.paras_mut().ok_or(CommandError::Position)?;
                let pos = guarded::delete_range(paras, DocRange::new(DocPosition::new(para, offset - 1), DocPosition::new(para, offset)))?;
                self.touch_para(para as usize);
                self.caret_at(pos);
            } else if prev_break && in_body {
                // right after a section break Word does NOT delete it: the character before it
                // goes (the end of the break's paragraph or, empty, the previous mark)
                let len = len_of(self.paras(), para - 1);
                let pos = if len > 0 {
                    let paras = self.paras_mut().ok_or(CommandError::Position)?;
                    let pos =
                        guarded::delete_range(paras, DocRange::new(DocPosition::new(para - 1, len - 1), DocPosition::new(para - 1, len)))?;
                    self.touch_para(para as usize - 1);
                    pos
                } else if para > 1 {
                    let paras = self.paras_mut().ok_or(CommandError::Position)?;
                    let pos = if word { join_with_previous(paras, para - 1)? } else { guarded::merge_with_previous(paras, para - 1)? };
                    self.shift_anchors(para - 2, -1);
                    self.touch_structure();
                    pos
                } else {
                    DocPosition::new(para - 1, 0)
                };
                self.caret_at(pos);
            } else if para > 0 {
                let paras = self.paras_mut().ok_or(CommandError::Position)?;
                let pos = if word { join_with_previous(paras, para)? } else { guarded::merge_with_previous(paras, para)? };
                self.shift_anchors(para - 1, -1);
                self.touch_structure();
                self.caret_at(pos);
            } else {
                self.discard_step();
                return Ok(Outcome::Done(self.change_set()));
            }
        }
        Ok(Outcome::Done(self.finish()))
    }

    /// Word's "smart cut and paste" (on by default), for a key that deletes whole words of a paragraph (measured, 95 cases): the
    /// words go with one of the spaces beside them, and one stays. `One [two] three` deletes `two `, `One [two], three` the space
    /// before, `One[ two ]three` leaves the last one.
    fn fit_selected_words(&mut self) {
        let r = normalize_range(DocRange::new(self.selection.anchor, self.selection.focus));
        if r.start.para != r.end.para || self.table_sel.is_some() || !self.extra_ranges().is_empty() {
            return;
        }
        let Some(p) = self.paras().and_then(|ps| ps.get(r.start.para as usize)) else { return };
        let text: Vec<u16> = p.runs.iter().flat_map(|r| r.text.units().iter().copied()).collect();
        let (s, e) = (r.start.offset as usize, r.end.offset as usize);
        let Some((from, to)) = word_range(&text, s, e).filter(|to| *to != (s, e)) else { return };
        let pos = |offset: usize| DocPosition::new(r.start.para, u32_of(offset));
        self.selection = Selection { anchor: pos(from), focus: pos(to) };
    }

    /// `pressDelete()`.
    fn press_delete(&mut self) -> Result<Outcome, CommandError> {
        if self.paras().is_none() || self.locked() {
            return Ok(Outcome::Done(self.change_set()));
        }
        if self.opts.tracking && !self.has_selection() {
            return self.tracked_key(true);
        }
        let word = !self.opts.ts_editing;
        self.begin_step(false, &[]);
        if self.has_selection() {
            if word {
                self.fit_selected_words();
            }
            let pos = self.delete_selected_ranges()?; // `deleteSelectedRanges` (D2b-F9)
            self.caret_at(pos);
        } else {
            let DocPosition { para, offset } = self.selection.focus;
            let len = len_of(self.paras(), para);
            let n = self.paras().map_or(0, crate::pvec::PVec::len);
            if offset < len {
                let paras = self.paras_mut().ok_or(CommandError::Position)?;
                guarded::delete_range(paras, DocRange::new(DocPosition::new(para, offset), DocPosition::new(para, offset + 1)))?;
                self.touch_para(para as usize);
            } else if (para as usize) + 1 < n {
                let paras = self.paras_mut().ok_or(CommandError::Position)?;
                if word {
                    join_with_previous(paras, para + 1)?;
                } else {
                    guarded::merge_with_previous(paras, para + 1)?;
                }
                // (the TS does not shift the anchors here: `pressDelete` 9860)
                self.touch_structure();
            } else {
                self.discard_step();
                return Ok(Outcome::Done(self.change_set()));
            }
        }
        Ok(Outcome::Done(self.finish()))
    }

    /// `trackedKey(dir)`: Backspace (`forward` false) / Delete without a selection, tracking on.
    fn tracked_key(&mut self, forward: bool) -> Result<Outcome, CommandError> {
        let para = self.selection.focus.para;
        let mut k = self.selection.focus.offset as usize;
        let Some(p) = self.paras().and_then(|ps| ps.get(para as usize)) else { return Err(CommandError::Position) };
        let len = para_length(p);
        let deleted = |i: usize| -> bool {
            let mut acc = 0usize;
            for r in &p.runs {
                if i < acc + r.text.len() {
                    return i >= acc && r.props.del.is_some();
                }
                acc += r.text.len();
            }
            false
        };
        let n = self.paras().map_or(0, crate::pvec::PVec::len);
        // `!this.cellEdit && !this.hfEdit && !this.tbEdit` (a note does not count here)
        let break_rule = !matches!(self.ctx, EditContext::Cell { .. } | EditContext::HeaderFooter { .. } | EditContext::Textbox { .. });
        let mut go: Option<DocPosition> = None;
        let mut range: Option<DocRange> = None;
        if forward {
            if k < len && deleted(k) && !self.hidden_char(Some(p), k) {
                go = Some(DocPosition::new(para, u32_of(k + 1)));
            } else {
                while k < len && self.hidden_char(Some(p), k) {
                    k += 1;
                }
            }
        } else if k > 0 && deleted(k - 1) && !self.hidden_char(Some(p), k - 1) {
            go = Some(DocPosition::new(para, u32_of(k - 1)));
        } else {
            while k > 0 && self.hidden_char(Some(p), k - 1) {
                k -= 1;
            }
        }
        if go.is_none() {
            let ku = u32_of(k);
            if !forward && k > 0 {
                range = Some(DocRange::new(DocPosition::new(para, ku - 1), DocPosition::new(para, ku)));
            } else if forward && k < len {
                range = Some(DocRange::new(DocPosition::new(para, ku), DocPosition::new(para, ku + 1)));
            } else if !forward && para > 0 {
                let paras = self.paras();
                let prev = paras.and_then(|ps| ps.get(para as usize - 1));
                let pl = len_of(paras, para - 1);
                if prev.is_some_and(|x| x.props.section_break.is_some()) && break_rule {
                    if pl > 0 {
                        range = Some(DocRange::new(DocPosition::new(para - 1, pl - 1), DocPosition::new(para - 1, pl)));
                    } else if para > 1 && !paras.and_then(|ps| ps.get(para as usize - 2)).is_some_and(|x| x.props.mark_del.is_some()) {
                        range = Some(DocRange::new(DocPosition::new(para - 2, len_of(paras, para - 2)), DocPosition::new(para - 1, 0)));
                    } else {
                        return Ok(Outcome::Done(self.change_set()));
                    }
                } else if prev.is_some_and(|x| x.props.mark_del.is_some()) {
                    go = Some(DocPosition::new(para - 1, pl));
                } else {
                    range = Some(DocRange::new(DocPosition::new(para - 1, pl), DocPosition::new(para, 0)));
                }
            } else if forward && (para as usize) + 1 < n {
                if p.props.mark_del.is_some() {
                    go = Some(DocPosition::new(para + 1, 0));
                } else {
                    range = Some(DocRange::new(DocPosition::new(para, u32_of(len)), DocPosition::new(para + 1, 0)));
                }
            } else {
                return Ok(Outcome::Done(self.change_set()));
            }
        }
        if let Some(pos) = go {
            let c = self.canon_pos(pos);
            self.caret_at(c);
            return Ok(Outcome::Done(self.change_set()));
        }
        let Some(range) = range else { return Ok(Outcome::Done(self.change_set())) };
        self.begin_step(false, &[]);
        let pos = self.tracked_delete(range, !forward)?;
        self.caret_at(pos);
        Ok(Outcome::Done(self.finish()))
    }

    /// `setSelection(anchor, focus)`: clamped (`Math.floor` is the identity on integers).
    fn set_selection(&mut self, anchor: DocPosition, focus: DocPosition) -> Outcome {
        let paras = self.paras();
        self.selection = super::context::clamp_selection(paras, Selection { anchor, focus });
        self.pending_props = None;
        self.float_sel = None;
        // a new selection object: the extra ranges of a multi-selection go (D2b-F9)
        self.f9.drop_extras();
        Outcome::Done(self.change_set())
    }

    pub(crate) fn exec_text(&mut self, cmd: TextCmd, _cx: &mut ExecCx<'_>) -> Result<Outcome, CommandError> {
        match cmd {
            TextCmd::Type { text } => self.type_text(text.units()),
            TextCmd::Enter => self.press_enter(),
            TextCmd::Backspace => self.press_backspace(),
            TextCmd::Delete => self.press_delete(),
            TextCmd::SetSelection { anchor, focus } => Ok(self.set_selection(anchor, focus)),
            TextCmd::InsertCustomInline { r#type, data_json, fallback_text } => {
                self.insert_custom_inline(&r#type, &data_json, fallback_text)
            }
        }
    }

    /// `insertCustomInline(type, data, options)` (universal-write.ts 2108): the selection deleted, one object run (U+FFFC)
    /// with `{ ...(pendingProps ?? currentProps()) }` and `custom: { type, data, fallbackText }` at the caret, the caret
    /// after it, the pending props dropped; one undo step. The shell adds `data`/`fallbackText` to the event's detail.
    fn insert_custom_inline(&mut self, ty: &str, data_json: &str, fallback_text: Utf16) -> Result<Outcome, CommandError> {
        if self.paras().is_none() || self.locked() {
            return Ok(Outcome::Done(self.change_set()));
        }
        let data = crate::read::json_parse::parse(data_json).unwrap_or_default();
        self.begin_step(false, &[]);
        let r = self.insert_custom_inline_step(ty, data, fallback_text);
        if let Err(e) = r {
            self.discard_step();
            return Err(e);
        }
        self.emit(Event::CustomInlineInserted { r#type: ty.into() });
        Ok(Outcome::Done(self.finish()))
    }

    fn insert_custom_inline_step(&mut self, ty: &str, data: crate::js::JsonValue, fallback_text: Utf16) -> Result<(), CommandError> {
        if self.has_selection() {
            let deleted = self.delete_selection()?;
            self.caret_at(deleted);
        }
        let p = self.pending_props.clone().unwrap_or_else(|| self.current_props());
        let mut run = Run { text: Utf16::from("￼"), props: std::sync::Arc::new(p.props), rpr_link: p.link, ..Run::default() };
        run.ext = Some(Box::new(crate::model::run::RunExt {
            custom: Some(Box::new(crate::model::run::CustomInline {
                r#type: ty.into(),
                data,
                fallback_text,
                ..crate::model::run::CustomInline::default()
            })),
            ..crate::model::run::RunExt::default()
        }));
        let pos = self.insert_whole_run(self.selection.focus, run)?;
        self.pending_props = None;
        self.caret_at(pos);
        Ok(())
    }
}

/// The props at the caret without the revision marks (`propsAt` for the toolbar).
#[must_use]
pub fn caret_props(s: &Session) -> Option<CarriedProps> {
    let paras = s.paras()?;
    let p = props_at(paras, s.selection().focus);
    Some(CarriedProps { props: without_revisions(&p.props), link: p.link })
}

#[cfg(test)]
mod tests {
    use super::word_range;

    /// The answers of Word 365: the selection between `[` and `]`, and what Backspace and Delete left.
    #[test]
    fn whole_words_go_with_a_space_as_in_word() {
        for (case, left) in [
            ("One [two], three", "One, three"),
            ("One [two]; three", "One; three"),
            ("One [two]: three", "One: three"),
            ("One [two]! Three", "One! Three"),
            ("One [two]? Three", "One? Three"),
            ("One [two]... three", "One... three"),
            ("One [two]) three", "One) three"),
            ("One [two]\u{201d} x", "One\u{201d} x"),
            ("One [two]\u{2026} x", "One \u{2026} x"),
            ("One [two]\" three", "One \" three"),
            ("One [two]'s three", "One 's three"),
            ("One [two]% x", "One % x"),
            ("One [two]-three", "One -three"),
            ("One ([two]) three", "One () three"),
            ("One ([two] three)", "One (three)"),
            ("x \u{201c}[two] y", "x \u{201c}y"),
            ("x \"[two] y", "x \" y"),
            ("One [two] (three)", "One (three)"),
            ("[One], two", ", two"),
            ("One [two] three", "One three"),
            ("[One] two", "two"),
            ("[One]  two", "  two"),
            ("One [two]", "One "),
            ("One[ two ]three", "One three"),
            ("One[ two] three", "One three"),
            ("One [two ]three", "One three"),
            ("x [ two] y", "x y"),
            ("x [two ] y", "x y"),
            ("x[ two ], y", "x, y"),
            ("x[ two, ]y", "xy"),
            ("One [two]  three", "One  three"),
            ("One  [two] three", "One  three"),
            ("One  [two]  three", "One    three"),
            ("One  [two], x", "One  , x"),
            ("One [two three]; four", "One; four"),
            ("One [two,] three", "One three"),
            ("One [two,]; x", "One; x"),
            ("x [(two)] y", "x  y"),
            ("x [(two)], y", "x, y"),
            ("x [two.] Y", "x  Y"),
            ("a [,] b", "a  b"),
            ("x t[wo] y", "x t y"),
            ("x [tw]o y", "x o y"),
            ("x\t[two] y", "x\ty"),
            ("x [two]\ty", "x\ty"),
        ] {
            let (a, rest) = case.split_once('[').unwrap();
            let (b, c) = rest.split_once(']').unwrap();
            let len = |s: &str| s.encode_utf16().count();
            let text: Vec<u16> = [a, b, c].iter().flat_map(|s| s.encode_utf16()).collect();
            let (s, e) = (len(a), len(a) + len(b));
            let (s, e) = word_range(&text, s, e).unwrap_or((s, e));
            assert_eq!(String::from_utf16_lossy(&[&text[..s], &text[e..]].concat()), left, "{case}");
        }
    }
}
