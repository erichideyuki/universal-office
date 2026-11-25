//! The engine as it was before stage 5b (one `String`/`Vec` per piece; HEAD copies of `emit.rs`, `digits.rs`,
//! `date.rs` and the two entry points of `lib.rs`), kept as the reference the buffer paths are compared with
//! (`into_tests`). Tests only; the parser is shared.
#![allow(dead_code, clippy::all)]

pub(crate) mod date;
pub(crate) mod digits;
pub(crate) mod emit;

use crate::parse::{Kind, U, is_general, parse, u};
use crate::{FmtPart, FormatOptions, FormatParts, FormatResult, MAX_FILL_REPS, Value, pick_section, pt_br};
use digits::{DEFAULT_GENERAL_BUDGET, format_general};
use uo_jsnum::math;

pub(crate) fn format_value_parts(value: Value<'_>, code: Option<&[u16]>, opts: &FormatOptions<'_>) -> FormatParts {
    let loc = opts.locale.unwrap_or_else(|| pt_br());
    let code = code.filter(|c| !c.is_empty());
    let plain = |parts| FormatParts { parts, color: None, overflow: false };
    let overflow = |color: Option<String>| FormatParts { parts: Vec::new(), color, overflow: true };
    let s = match value {
        Value::Str(s) => {
            let one = || plain(vec![FmtPart::Text(s.to_vec())]);
            let Some(code) = code else { return one() };
            if is_general(code) {
                return one();
            }
            let p = parse(code);
            let Some(t) = p.text.and_then(|i| p.secs.get(i)) else { return one() };
            return FormatParts { parts: emit::emit_text(t, s), color: t.color.clone(), overflow: false };
        }
        Value::Num(x) => x,
    };
    let x = s;
    if !x.is_finite() {
        return overflow(None);
    }
    let Some(code) = code.filter(|c| !is_general(c)) else {
        if x == 0.0 && !opts.show_zeros {
            return plain(Vec::new());
        }
        return plain(vec![FmtPart::General(x)]);
    };
    let p = parse(code);
    let pick = pick_section(&p, x);
    if !opts.show_zeros && x == 0.0 && !(p.nums.len() >= 3 && pick.sec.is_some() && pick.sec == p.nums.get(2).copied()) {
        return plain(Vec::new());
    }
    let Some(sec) = pick.sec.and_then(|i| p.secs.get(i)) else {
        if pick.overflow {
            return overflow(None);
        }
        return plain(vec![FmtPart::General(pick.general.unwrap_or(x))]);
    };
    let v = if pick.abs { x.abs() } else { x };
    let neg = v < 0.0;
    let mut out: Vec<FmtPart> = Vec::new();
    let mut over = false;
    let mut nonzero = false;
    match sec.kind {
        Kind::Empty => {}
        Kind::Text => out.push(FmtPart::General(v)),
        Kind::Gen => emit::emit_general_section(sec, v, &mut out),
        Kind::Lit => emit::emit_literals(sec, &mut out),
        Kind::Date => match date::emit_date(sec, v.abs(), loc, opts.date1904, neg) {
            Some(r) => out.extend(r),
            None => over = true,
        },
        Kind::Num => nonzero = emit::emit_number(sec, v.abs(), loc, &mut out),
    }
    if over {
        return overflow(sec.color.clone());
    }
    if neg && sec.kind == Kind::Num && nonzero {
        out.insert(0, FmtPart::Text(u("-")));
    }
    if neg && (sec.kind == Kind::Lit || sec.kind == Kind::Empty) {
        out.insert(0, FmtPart::Text(u("-")));
    }
    FormatParts { parts: emit::merge_parts(emit::last_fill_only(out)), color: sec.color.clone(), overflow: false }
}

pub(crate) fn format_value(value: Value<'_>, code: Option<&[u16]>, opts: &FormatOptions<'_>) -> FormatResult {
    let loc = opts.locale.unwrap_or_else(|| pt_br());
    let r = format_value_parts(value, code, opts);
    if r.overflow {
        return FormatResult { text: u("#"), color: r.color };
    }
    let mut out: U = Vec::new();
    let mut fill: Option<(usize, u16)> = None;
    for p in &r.parts {
        match p {
            FmtPart::Text(s) => out.extend_from_slice(s),
            FmtPart::Skip(_) => out.push(u16::from(b' ')),
            FmtPart::General(v) => out.extend(u(&format_general(*v, loc, DEFAULT_GENERAL_BUDGET))),
            FmtPart::Fill(c) => fill = Some((out.len(), *c)),
        }
    }
    if let Some((at, ch)) = fill {
        let reps = match opts.col_width_chars {
            Some(w) if uo_jsnum::conv::truthy(w) => math::max(0.0, w - out.len() as f64),
            _ => 1.0,
        };
        let reps = uo_jsnum::conv::js_index(math::trunc(math::min(reps, MAX_FILL_REPS as f64)), MAX_FILL_REPS + 1).unwrap_or(0);
        let tail = out.split_off(at.min(out.len()));
        out.extend(std::iter::repeat_n(ch, reps));
        out.extend(tail);
    }
    FormatResult { text: out, color: r.color }
}
