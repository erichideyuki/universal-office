//! Automatic hyphenation (`hyphenate.ts`, frontiers F4 and F5): the marks of `markHyphenation`
//! (F4) and Word's choice at the end of a line (F5) over `uo_fonts::Hyphenator`. Which languages
//! hyphenate is an **input** (`hyphenation_loaded`, K5, LQ16), not what is compiled in. The
//! `documentHyphenationLanguages` walk goes to `uo_docx::word` (F2, explicit `lang`-site list).

use std::sync::Arc;

use indexmap::IndexMap;
use uo_fonts::hyphen::{HyphenSession, HyphenationRegistry, hyphenation_pattern_id, word_hyphenation_pattern_id};

use crate::error::LResult;
use crate::options::{Hyphenation, PatternId};
use crate::para::{Glyph, GlyphFlags, GlyphKind, RunStyle};

/// `HyphenUnit` (hyphenate.ts:137): the word that did not fit.
#[derive(Clone, Copy, Debug)]
pub struct HyphenUnit {
    pub i: u32,
    pub e: u32,
    pub x: f64,
    pub right: f64,
    pub line_start: bool,
    pub content_end: f64,
    pub justify: bool,
    pub spaces_w: f64,
    pub rest_w: f64,
    pub n_spaces: f64,
    pub hyphen_run: f64,
    /// WordCraft study (L9): jc=distribute under Word's rule — the expansion side × f, no per-space slack
    pub distribute: bool,
    /// the line's spaces' xAvgCharWidth at their sizes (twips; read only with `distribute`)
    pub spaces_xavg: f64,
    /// W14: the unit continues a word the line before broke (read only under Word's rules)
    pub cont: Continuation,
    /// W14: the width of the line's frame (the column or the cell's text area; twips; read only under Word's rules)
    pub frame_w: f64,
}

/// W14 (`hyphword1k`, 30 pt lines): how the line before ended when this line opens inside a word. Word measured: after a
/// hyphen (automatic or optional) the rest of the word keeps the word's points and a piece of ONE letter is allowed
/// ("mon-|o-|gram…", "fluor-|o-|scope"); after a break by character no automatic point of the word is used in the rest
/// ("bracki|shnes|s", "speed|omet|er" — Word hyphenates the fragment as a word of its own: "highh|an-|ded-|ness", which
/// this engine does not, a recorded residual).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Continuation {
    /// the unit starts a word (or Word's rules are off)
    #[default]
    None,
    /// the line before ended with a hyphen inside this word
    AfterHyphen,
    /// the line before broke this word by character
    AfterCharBreak,
}

/// `HyphenChoice` (hyphenate.ts:158).
#[derive(Clone, Copy, Debug)]
pub struct HyphenChoice {
    /// last glyph of the line
    pub k: u32,
    /// hyphen width
    pub w: f64,
}

/// The hyphenators of one engine (`hyphenatorFor`, typography/hyphen/index.ts:96): the pattern
/// sets the host registered, of which a call uses the ones its options say the TS process had
/// loaded (`hyphenation_loaded`, K5); one `HyphenSession` per pattern set holds the word cache
/// (the uo-fonts rule: cleared past 50,000 words, the TS one; M5).
#[derive(Debug, Default)]
pub struct HyphenSessions {
    /// the registered pattern sets (the host's or `uo_fonts::embedded_patterns`)
    pub registry: Option<Arc<HyphenationRegistry>>,
    /// the sessions opened so far, per pattern id
    pub sessions: IndexMap<PatternId, HyphenSession>,
}

impl HyphenSessions {
    #[must_use]
    pub fn new(registry: Arc<HyphenationRegistry>) -> HyphenSessions {
        HyphenSessions { registry: Some(registry), sessions: IndexMap::new() }
    }

    /// `hyphenatorFor(lang)`: the session of the language's pattern set when the call may use it
    /// (`loaded`) and the registry holds it.
    pub fn session(&mut self, lang: &str, loaded: &indexmap::IndexSet<PatternId>) -> Option<&mut HyphenSession> {
        self.session_with(lang, loaded, false)
    }

    /// [`HyphenSessions::session`] under Word's data when `word` (`!ts_hyphenation_patterns`; English since the WordCraft
    /// study, fields D1, Portuguese and Spanish since W14, French, German, Italian, Dutch and Portugal's Portuguese since
    /// W14b): the tag's Word data ([`word_hyphenation_pattern_id`]: patterns learned from Word's measured break points)
    /// when that data is loaded and registered, else the TS's patterns of the tag — a host without the new data still
    /// hyphenates; a tag Word does not hyphenate (a region Windows only knows as a custom locale: `en-NG`, `pt-AO`…) is not
    /// hyphenated.
    pub fn session_with(&mut self, lang: &str, loaded: &indexmap::IndexSet<PatternId>, word: bool) -> Option<&mut HyphenSession> {
        let mut id = hyphenation_pattern_id(Some(lang))?;
        if word {
            let wid = word_hyphenation_pattern_id(Some(lang))?;
            if loaded.contains(wid) && self.registry.as_ref().is_some_and(|r| r.contains(wid)) {
                id = wid;
            }
        }
        if !loaded.contains(id) {
            return None;
        }
        if !self.sessions.contains_key(id) {
            let h = self.registry.as_ref()?.get(id)?;
            self.sessions.insert(id.into(), HyphenSession::new(h));
        }
        self.sessions.get_mut(id)
    }

    /// Drops the word caches (`clear_caches`).
    pub fn clear(&mut self) {
        self.sessions.clear();
    }
}

/// `hyphenMins(compat)` (hyphenate.ts:44): Word's minimum letters before/after the hyphen.
#[must_use]
pub fn hyphen_mins(compat: f64) -> (u32, u32) {
    (2, if compat >= 15.0 { 3 } else { 2 })
}

/// [`hyphen_mins`] for a session (W14b): under Word's data the minimum before the hyphen is the data's own `left` — 1 for
/// German (`de-word`: Word's German hyphenator has points after one letter, "E-le-na", "e-ter-nit-plat-te": 247 of
/// 150,000 measured words; used in modes 15 and 14, `hw-de-one*`), 2 for the others.
fn session_mins(compat: f64, h: &HyphenSession, word: bool) -> (u32, u32) {
    let (left, right) = hyphen_mins(compat);
    if word && h.hyphenator().id().ends_with("-word") { (left.min(h.hyphenator().left()).max(1), right) } else { (left, right) }
}

/// `LETTER.test(ch)` (`/^[\p{L}\p{M}]$/u`).
fn is_letter(ch: &[u16]) -> bool {
    uo_text::props::is_single_code_point_in(ch, uo_text::props::LETTER | uo_text::props::MARK)
}

/// `MARK.test(ch)` (`/^\p{M}$/u`).
fn is_mark(ch: &[u16]) -> bool {
    uo_text::props::is_single_code_point_in(ch, uo_text::props::MARK)
}

/// `langOf(ctx, g)` (hyphenate.ts:51).
fn lang_of<'s>(styles: &'s [RunStyle], g: &Glyph, default: &'s str) -> &'s str {
    styles.get(g.style.0 as usize).and_then(|s| s.rpr.lang.as_deref()).and_then(|l| l.val.as_deref()).unwrap_or(default)
}

/// `langAllowed(ctx, lang)` (hyphenate.ts:55).
fn lang_allowed(list: Option<&[Box<str>]>, lang: &str) -> bool {
    let Some(list) = list else { return true };
    let l = uo_text::case::to_lowercase_str(lang);
    list.iter().any(|x| {
        let y = uo_text::case::to_lowercase_str(x);
        l == y || l.strip_prefix(y.as_str()).is_some_and(|r| r.starts_with('-'))
    })
}

/// `markHyphenation(ctx, ppr, glyphs, skipRuns, para)` (hyphenate.ts:86): marks the automatic
/// hyphenation points (`hyph` = may break with a hyphen AFTER this glyph) in the paragraph's runs
/// of letters. `skip_runs` are the equation runs; `para` the model paragraph (a copy has none, so
/// a manual-hyphenation skip never matches it, LA2).
pub fn mark_hyphenation(
    cx: &mut crate::engine::Cx<'_, '_>,
    fmt: &crate::model::DocFormatting,
    ppr: &crate::model::PPr,
    styles: &[RunStyle],
    glyphs: &mut [Glyph],
    skip_runs: &[u32],
    para: Option<crate::model::ParaId>,
) -> LResult<()> {
    let s = &fmt.settings;
    let opts = cx.opts;
    if (!s.auto_hyphenation && opts.hyphenation != Hyphenation::Force)
        || ppr.suppress_auto_hyphens == Some(true)
        || opts.hyphenation == Hyphenation::Off
    {
        return Ok(());
    }
    let compat = cx.ldoc.compat_mode(); // wave 7c (W, item 2): the minimums
    let default_lang: &str = &opts.lang;
    let ch_of = |g: &Glyph| -> Vec<u16> { g.ch.as_units().to_vec() };
    let mut k = 0;
    while k < glyphs.len() {
        let Some(g) = glyphs.get(k) else { break };
        let ch = ch_of(g);
        if g.kind != GlyphKind::Char || !is_letter(&ch) || is_mark(&ch) || skip_runs.contains(&g.run_idx) {
            k += 1;
            continue;
        }
        let lang = lang_of(styles, g, default_lang).to_owned();
        // the run: letters of the same language; the optional hyphen stays inside
        let mut idx: Vec<usize> = Vec::new();
        let mut e = k;
        while let Some(q) = glyphs.get(e) {
            if q.kind == GlyphKind::Shy {
                e += 1;
                continue;
            }
            if q.kind != GlyphKind::Char
                || !is_letter(&ch_of(q))
                || lang_of(styles, q, default_lang) != lang
                || skip_runs.contains(&q.run_idx)
            {
                break;
            }
            idx.push(e);
            e += 1;
        }
        cx.budget.charge((e - k) as u64 + 1)?;
        let first = k;
        k = e;
        let Some(g) = glyphs.get(first) else { break };
        let Some(rpr) = styles.get(g.style.0 as usize).map(|st| &st.rpr) else { continue };
        if rpr.no_proof == Some(true)
            || rpr.cs == Some(true)
            || rpr.rtl == Some(true)
            || !lang_allowed(opts.hyphenation_languages.as_deref(), &lang)
        {
            continue;
        }
        // refused in Manual Hyphenation (the editor looks for the words with 'force')
        if let Some(pid) = para
            && opts.hyphenation_skips.0.contains(&(pid, g.offset))
        {
            continue;
        }
        if s.do_not_hyphenate_caps
            && idx.iter().all(|&j| {
                let c = glyphs.get(j).map(ch_of).unwrap_or_default();
                let up = uo_text::case::to_uppercase(&c);
                *uo_text::case::to_lowercase(&c) == *up || c == *up
            })
        {
            continue;
        }
        let Some(h) = cx.hyph.session_with(&lang, &opts.hyphenation_loaded, !opts.ts_hyphenation_patterns) else { continue };
        let (left, right) = session_mins(compat, h, !opts.ts_hyphenation_patterns);
        // letter + combining marks -> one NFC code point (the patterns are NFC)
        let mut clusters: Vec<Vec<usize>> = Vec::new();
        for &j in &idx {
            let m = glyphs.get(j).is_some_and(|q| is_mark(q.ch.as_units()));
            match clusters.last_mut() {
                Some(last) if m => last.push(j),
                _ => clusters.push(vec![j]),
            }
        }
        if clusters.len() < (left + right) as usize {
            continue;
        }
        let mut word: Vec<u16> = Vec::new();
        for c in &clusters {
            let t: Vec<u16> = c.iter().filter_map(|&j| glyphs.get(j)).flat_map(|q| q.ch.as_units().to_vec()).collect();
            let n = uo_text::nfc::nfc(&t);
            if String::from_utf16(&n).is_ok_and(|s| s.chars().count() == 1) {
                word.extend_from_slice(&n);
            } else if let Some(q) = c.first().and_then(|&j| glyphs.get(j)) {
                word.extend_from_slice(q.ch.as_units());
            }
        }
        // every unit is a letter or mark (valid code points): the UTF-8 conversion is exact
        let Ok(word) = String::from_utf16(&word) else { continue };
        // W14b: a word after an elision ("l'", "d'", "qu'", "dell'", "un'"…: a letter and an apostrophe just before it)
        // in French and Italian is hyphenated as Word does it — Word's data holds the apostrophe + the word ("'azionando"),
        // measured (`write/tools/hyphen-lab/elision.mjs`): Italian uses the word's point after ONE letter there
        // ("all'a-zio-nan-do"), French keeps the point after two letters for some words only ("d'ex-trapolera",
        // "d'ammo-cète")
        let apostrophe = |q: &Glyph| q.kind == GlyphKind::Char && matches!(q.ch.as_units(), [0x27] | [0x2019]);
        let elided = !opts.ts_hyphenation_patterns
            && matches!(h.hyphenator().id(), "fr-word" | "it-word")
            && first.checked_sub(1).and_then(|i| glyphs.get(i)).is_some_and(apostrophe)
            && first.checked_sub(2).and_then(|i| glyphs.get(i)).is_some_and(|q| q.kind == GlyphKind::Char && is_letter(q.ch.as_units()));
        let points: Vec<u32> = if elided {
            h.hyphenate(&format!("'{word}"), 2, right).into_iter().filter_map(|p| p.checked_sub(1)).collect()
        } else {
            h.hyphenate(&word, left, right)
        };
        for p in points {
            let Some(c) = (p as usize).checked_sub(1).and_then(|i| clusters.get(i)) else { continue };
            if let Some(&j) = c.last()
                && let Some(q) = glyphs.get_mut(j)
            {
                q.flags.set(GlyphFlags::HYPH, true);
                // W14b: a point after the word's first letter (German, mode 15) passes the 2-letter minimum of the unit
                q.flags.set(GlyphFlags::HYPH_ONE, p == 1);
            }
        }
    }
    Ok(())
}

/// W14 ([`Continuation::AfterCharBreak`]): the automatic points of the fragment of a word that opens a line after a break
/// by character, hyphenated as a word of its own (Word: "highh|an-|ded-|ness" where the word's points are 8 and 10),
/// with the gates of [`mark_hyphenation`] (settings, `suppressAutoHyphens`, noProof/cs/rtl, the app's languages,
/// `doNotHyphenateCaps`) and its minimums; glyph indices to break after.
pub(crate) fn fragment_points(cx: &mut crate::engine::Cx<'_, '_>, p: &crate::para::PreparedPara, i: u32) -> LResult<Option<Vec<u32>>> {
    let fmt = cx.ldoc.view.formatting();
    let s = &fmt.settings;
    let opts = cx.opts;
    if (!s.auto_hyphenation && opts.hyphenation != Hyphenation::Force)
        || p.ppr.suppress_auto_hyphens == Some(true)
        || opts.hyphenation == Hyphenation::Off
    {
        return Ok(None);
    }
    let glyphs = &p.glyphs;
    let styles = &p.styles;
    let Some(g0) = glyphs.get(i as usize) else { return Ok(None) };
    let default_lang: &str = &opts.lang;
    let lang = lang_of(styles, g0, default_lang).to_owned();
    let Some(rpr) = styles.get(g0.style.0 as usize).map(|st| &st.rpr) else { return Ok(None) };
    if rpr.no_proof == Some(true)
        || rpr.cs == Some(true)
        || rpr.rtl == Some(true)
        || !lang_allowed(opts.hyphenation_languages.as_deref(), &lang)
    {
        return Ok(None);
    }
    // the fragment: letters (and optional hyphens) of the same language
    let mut idx: Vec<usize> = Vec::new();
    let mut e = i as usize;
    while let Some(q) = glyphs.get(e) {
        if q.kind == GlyphKind::Shy {
            e += 1;
            continue;
        }
        if q.kind != GlyphKind::Char || !is_letter(q.ch.as_units()) || lang_of(styles, q, default_lang) != lang {
            break;
        }
        idx.push(e);
        e += 1;
    }
    cx.budget.charge(idx.len() as u64 + 1)?;
    if s.do_not_hyphenate_caps
        && idx.iter().all(|&j| {
            let c = glyphs.get(j).map(|q| q.ch.as_units().to_vec()).unwrap_or_default();
            let up = uo_text::case::to_uppercase(&c);
            *uo_text::case::to_lowercase(&c) == *up || c == *up
        })
    {
        return Ok(None);
    }
    let compat = cx.ldoc.compat_mode();
    let Some(h) = cx.hyph.session_with(&lang, &opts.hyphenation_loaded, !opts.ts_hyphenation_patterns) else { return Ok(None) };
    let (left, right) = session_mins(compat, h, !opts.ts_hyphenation_patterns);
    let mut clusters: Vec<Vec<usize>> = Vec::new();
    for &j in &idx {
        let m = glyphs.get(j).is_some_and(|q| is_mark(q.ch.as_units()));
        match clusters.last_mut() {
            Some(last) if m => last.push(j),
            _ => clusters.push(vec![j]),
        }
    }
    if clusters.len() < (left + right) as usize {
        return Ok(None);
    }
    let mut word: Vec<u16> = Vec::new();
    for c in &clusters {
        let t: Vec<u16> = c.iter().filter_map(|&j| glyphs.get(j)).flat_map(|q| q.ch.as_units().to_vec()).collect();
        let n = uo_text::nfc::nfc(&t);
        if String::from_utf16(&n).is_ok_and(|s| s.chars().count() == 1) {
            word.extend_from_slice(&n);
        } else if let Some(q) = c.first().and_then(|&j| glyphs.get(j)) {
            word.extend_from_slice(q.ch.as_units());
        }
    }
    let Ok(word) = String::from_utf16(&word) else { return Ok(None) };
    let mut out = Vec::new();
    for pt in h.hyphenate(&word, left, right) {
        if let Some(&j) = (pt as usize).checked_sub(1).and_then(|k| clusters.get(k)).and_then(|c| c.last()) {
            out.push(u32::try_from(j).map_err(|_| crate::error::LayoutError::Internal("hyphenate: glyph index"))?);
        }
    }
    Ok(Some(out))
}

// ── the choice at the end of a line (hyphenate.ts 133–250), ported with `lines.rs` by F5 because
//    `LineBreaker.next` calls it (record "Stage 3 — F5", F5-3); `markHyphenation` stays F4's ──

/// `HYPHEN_GAP15` (hyphenate.ts:38): mode 15, unjustified: a word that would leave a gap of at
/// least this much is hyphenated.
pub const HYPHEN_GAP15: f64 = 421.0;
/// W14: Word's gap of mode 15, unjustified (`HYPHEN_GAP15` under Word's rules), as a fraction of the width of the
/// line's frame before the paragraph's indents — the column, or the cell's text area. Measured
/// (`write/tools/hyphen-lab/rules.mjs` floor/fine/zone/tail, `colw.mjs`): the word that does not fit is hyphenated from
/// a gap (line end − the end of the last word, its space included) of about column width / 25.6 — 376 tw in a 9,638 tw
/// column (375.5–379 over Liberation Sans/Serif, Carlito and Liberation Mono at 8, 11 and 14 pt), 421 in 10,772 (the
/// frozen TS's constant, measured there: `hyphzone`), 469 in 12,000, 586 in 15,000; columns of 4,465 and 4,000 tw and a
/// 6,000 tw cell hyphenate below 300. The paragraph's indents, the font, its size, the zone, the words before and the
/// text after do not change it. 1/25.62 is the best single ratio over the engine's gaps (5,624 of 5,716 measured
/// paragraphs; the others sit within ±1.5 tw of it).
pub const HYPHEN_GAP15_FRAME_RATIO: f64 = 1.0 / 25.62;
/// `HYPHEN_EXPAND15` (hyphenate.ts:41): mode 15, justified: the expansion ratio above which the
/// word is hyphenated.
pub const HYPHEN_EXPAND15: f64 = 0.4868;
/// `HYPHEN_ZONE_DEFAULT` (hyphenate.ts:194): the zone of modes ≤ 14 without `w:hyphenationZone`.
pub const HYPHEN_ZONE_DEFAULT: f64 = 425.0;

/// `LETTER.test(g.ch) && !MARK.test(g.ch)` (hyphenate.ts:48–49, `/^[\p{L}\p{M}]$/u`, `/^\p{M}$/u`).
pub(crate) fn letter_not_mark(g: &crate::para::Glyph) -> bool {
    let ch = g.ch.units.get(..usize::from(g.ch.len)).unwrap_or(&[]);
    uo_text::props::is_single_code_point_in(ch, uo_text::props::LETTER | uo_text::props::MARK)
        && !uo_text::props::is_single_code_point_in(ch, uo_text::props::MARK)
}

/// `hyphenCandidates(gs, i, e)` (hyphenate.ts:182): automatic points (with ≥ 2 letters since the
/// start of the unit) and optional hyphens (no minimum).
#[must_use]
pub fn hyphen_candidates(gs: &[crate::para::Glyph], i: u32, e: u32) -> Vec<u32> {
    hyphen_candidates_min(gs, i, e, 2)
}

/// [`hyphen_candidates`] with `min` letters since the start of the unit before an automatic point (W14: 1 on a line
/// that continues a word hyphenated on the line before).
#[must_use]
pub fn hyphen_candidates_min(gs: &[crate::para::Glyph], i: u32, e: u32, min: u32) -> Vec<u32> {
    use crate::para::{GlyphFlags, GlyphKind};
    let mut out = Vec::new();
    let mut letters = 0u32;
    let mut k = i;
    while k.saturating_add(1) < e {
        let Some(g) = gs.get(k as usize) else { break };
        if g.kind == GlyphKind::Shy {
            if k > i {
                out.push(k);
            }
            k += 1;
            continue;
        }
        if g.kind == GlyphKind::Char && letter_not_mark(g) {
            letters += 1;
        }
        // `gs[k + 1]?.kind !== 'shy'`
        if g.flags.has(GlyphFlags::HYPH)
            && gs.get(k as usize + 1).is_none_or(|n| n.kind != GlyphKind::Shy)
            && (letters >= min || g.flags.has(GlyphFlags::HYPH_ONE))
        {
            out.push(k);
        }
        k += 1;
    }
    out
}

/// `chooseHyphenation(ctx, gs, u)` (hyphenate.ts:206): where to hyphenate the unit that did not
/// fit, or `None` (it goes down whole / breaks by character).
pub fn choose_hyphenation<E: crate::lines::LineEnv + ?Sized>(
    env: &mut E,
    gs: &[crate::para::Glyph],
    u: &HyphenUnit,
) -> crate::error::LResult<Option<HyphenChoice>> {
    choose_hyphenation_with(env, gs, u, None)
}

/// [`choose_hyphenation`] with the fragment's own points (W14, [`Continuation::AfterCharBreak`], from
/// [`crate::lines::LineEnv::fragment_points`]) in place of the word's automatic points.
pub fn choose_hyphenation_with<E: crate::lines::LineEnv + ?Sized>(
    env: &mut E,
    gs: &[crate::para::Glyph],
    u: &HyphenUnit,
    fragment: Option<&[u32]>,
) -> crate::error::LResult<Option<HyphenChoice>> {
    use crate::para::{GlyphFlags, GlyphKind};
    use uo_jsnum::math as jm;
    let s = env.settings();
    let word_cont = if s.word.hyphenation { u.cont } else { Continuation::None };
    let mut cands = hyphen_candidates_min(gs, u.i, u.e, if word_cont == Continuation::AfterHyphen { 1 } else { 2 });
    if word_cont == Continuation::AfterCharBreak {
        cands.retain(|&k| gs.get(k as usize).is_some_and(|g| g.kind == GlyphKind::Shy));
        // the fragment's own points (before an optional hyphen of the same place)
        for &k in fragment.unwrap_or(&[]) {
            if k >= u.i && k.saturating_add(1) < u.e && gs.get(k as usize + 1).is_none_or(|n| n.kind != GlyphKind::Shy) {
                cands.push(k);
            }
        }
        cands.sort_unstable();
        cands.dedup();
    }
    let limit = s.consecutive_hyphen_limit;
    if limit > 0.0 && u.hyphen_run >= limit {
        cands.retain(|&k| gs.get(k as usize).is_some_and(|g| g.kind == GlyphKind::Shy));
    }
    if cands.is_empty() {
        return Ok(None);
    }
    let modern = s.compatibility_mode >= 15.0;
    let justify = u.justify && modern;
    let kind = |k: u32| gs.get(k as usize).map(|g| g.kind);
    // `hyphenW(k)`: advanceTwips(ctx, gs[k].face, 0x2d, gs[k].sizePt)
    let hyphen_w = |env: &mut E, k: u32| -> crate::error::LResult<f64> {
        let g = gs.get(k as usize).ok_or(crate::error::LayoutError::Internal("hyphenate::choose_hyphenation gs[k]"))?;
        env.advance_twips(g.face, 0x2d, g.size_pt)
    };
    // the end of each piece (up to glyph k, without the hyphen)
    let mut ends: Vec<f64> = Vec::with_capacity(cands.len());
    let mut x = u.x;
    let mut ci = 0usize;
    let mut k = u.i;
    while k < u.e && ci < cands.len() {
        let Some(g) = gs.get(k as usize) else { break };
        if g.kind != GlyphKind::Shy {
            x += g.adv;
        }
        if cands.get(ci) == Some(&k) {
            ends.push(x);
            ci += 1;
        }
        k += 1;
    }
    // `ends[n]!` (always pushed: every candidate lies in [i, e))
    let end_of = |n: usize| ends.get(n).copied().unwrap_or(f64::NAN);
    if !modern {
        // modes ≤ 14: the largest optional hyphen that fits first
        for n in (0..cands.len()).rev() {
            let k = cands.get(n).copied().unwrap_or(0);
            if kind(k) == Some(GlyphKind::Shy) && end_of(n) + hyphen_w(env, k)? - u.right <= 1e-3 {
                return Ok(Some(HyphenChoice { k, w: hyphen_w(env, k)? }));
            }
        }
        let zone = s.hyphenation_zone.unwrap_or(HYPHEN_ZONE_DEFAULT);
        if !u.line_start && u.right - u.x < zone - 1e-3 {
            return Ok(None);
        }
        // W14 (hyphpara `*-left14*`, `*-lim2`: 30 paragraphs in pt-BR, en-US, es): in modes ≤ 14 Word never hyphenates
        // the part of a compound after its hyphen ("Third-north|eastern"): the line ends at the hyphen (mode 15 does)
        if s.word.hyphenation
            && !u.line_start
            && u.i.checked_sub(1).and_then(|p| gs.get(p as usize)).is_some_and(|g| g.kind == GlyphKind::Char && g.ch.as_units() == [0x2d])
        {
            return Ok(None);
        }
        // automatic points: the piece with the hyphen AND the letter after the point must fit
        for n in (0..cands.len()).rev() {
            let k = cands.get(n).copied().unwrap_or(0);
            if kind(k) == Some(GlyphKind::Shy) {
                continue;
            }
            let mut nx = k + 1;
            while nx < u.e && gs.get(nx as usize).is_some_and(|q| q.kind == GlyphKind::Shy || (q.kind == GlyphKind::Obj && q.adv == 0.0)) {
                nx += 1;
            }
            let next_adv = if nx < u.e { gs.get(nx as usize).map_or(f64::NAN, |q| q.adv) } else { 0.0 };
            // (after ONE letter — German — both: `hw-de-one14`, a line two characters wide breaks "el|ena")
            let one = s.word.hyphenation && u.line_start && gs.get(k as usize).is_some_and(|g| g.flags.has(GlyphFlags::HYPH_ONE));
            let hw = hyphen_w(env, k)?;
            let end = end_of(n) + if one { hw + next_adv } else { jm::max(hw, next_adv) };
            if end - u.right <= 1e-3 {
                return Ok(Some(HyphenChoice { k, w: hyphen_w(env, k)? }));
            }
        }
        return Ok(None);
    }
    if !u.line_start {
        if justify {
            let slack = u.right - u.content_end;
            if u.rest_w > 0.0 && slack / u.rest_w <= HYPHEN_EXPAND15 {
                return Ok(None);
            }
        } else if u.right - u.content_end < if s.word.hyphenation { u.frame_w * HYPHEN_GAP15_FRAME_RATIO } else { HYPHEN_GAP15 } {
            return Ok(None);
        }
    }
    let mut fits: Vec<f64> = Vec::with_capacity(cands.len());
    for (n, &k) in cands.iter().enumerate() {
        fits.push(end_of(n) + hyphen_w(env, k)? - u.right);
    }
    let shrink = crate::lines::JUSTIFY_SHRINK;
    // Word (WordCraft study L3, jsweep + `wcl/l-jboth-*`, the corpus, `lines.rs`): slacks 0.035 tw on the cap and 0.0125 tw
    // per space
    // (jc=distribute, L9: the same test as the word fit in `lines.rs` — no per-space slack, the expansion side × f)
    let dist = u.distribute;
    let (cap_tol, sp_tol) =
        if dist || env.settings().word.justify_tolerance { (0.035, if dist { 0.0 } else { 0.0125 }) } else { (0.0175, 0.0075) };
    let f = if dist && u.spaces_w > 0.0 { u.spaces_w / (u.spaces_w + 0.1271 * u.spaces_xavg) } else { 1.0 };
    for n in (0..cands.len()).rev() {
        let k = cands.get(n).copied().unwrap_or(0);
        let ov = fits.get(n).copied().unwrap_or(f64::NAN);
        if ov <= 1e-3 {
            return Ok(Some(HyphenChoice { k, w: hyphen_w(env, k)? }));
        }
        if !justify || u.n_spaces == 0.0 {
            continue;
        }
        // justified (mode 15): compress up to 25% of the spaces, losing at most half of the slack
        // the previous point would leave (oracle hyphfit); the last point compares with the word
        // going down (the jsweep rule)
        if ov > shrink.ratio * u.spaces_w + cap_tol {
            continue;
        }
        if n > 0 {
            let slack_prev = -fits.get(n - 1).copied().unwrap_or(f64::NAN);
            if ov <= shrink.expand_ratio * slack_prev * f + 0.02 {
                return Ok(Some(HyphenChoice { k, w: hyphen_w(env, k)? }));
            }
        } else {
            let mut slack = u.right - u.content_end;
            // Word: against the word going down whole, the hyphen counts for one space of that slack (`wc-hyphpara/*-both15`,
            // `*-caps`, `*-lim*`: 41 lines at the limit)
            if s.word.text && !dist {
                slack -= u.spaces_w / u.n_spaces;
            }
            if u.line_start
                || u.rest_w <= 0.0
                || ov / u.spaces_w <= (shrink.expand_ratio * slack * f) / u.rest_w + sp_tol * u.n_spaces / u.spaces_w
            {
                return Ok(Some(HyphenChoice { k, w: hyphen_w(env, k)? }));
            }
        }
    }
    Ok(None)
}
