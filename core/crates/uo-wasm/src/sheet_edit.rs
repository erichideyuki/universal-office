//! The Sheet EDITOR exports (`uo-sheet-editor.wasm` = features `sheet` + `sheet-edit`; frontier C5b, record
//! `core/docs/modules/uo-xlsx.md` "C5b — as built"): the editing session of `<universal-sheet engine="rust">`
//! ([`uo_xlsx::session::Session`]) with its own viewer, so the frame the shell paints after an edit shows it.
//!
//! One handle `UoSheetEditor` owns the session and a [`Viewer`] over the session's book. Commands are one UTF-8 line,
//! `op` then its arguments separated by tabs; the answer is JSON: `{"ok":true,"result":…,"state":{…}}` or
//! `{"ok":false,"error":"…","state":{…}}`. The state is what the shell shows: the selection, the sheets, undo/redo, the
//! dirty flag, panes, grid lines, the clipboard flag, the formula bar of the active cell and the editor in progress.
//!
//! The viewport, its needs/font/provide protocol and the bitmaps have the layouts of `uo_sheet_*` (src/sheet.rs). After a
//! command that changed the model the viewer is rebuilt (its measurement table is kept) and the active sheet activated
//! again at the next frame: correct, not incremental (record, open item).

use std::cell::RefCell;

use uo_calc::{Clock, RandomSource};
use uo_dml_render::text::MeasureReq;
use uo_xlsx::grid::cf::CfClock;
use uo_xlsx::grid::{MeasureTable, NumberFormatKind, ViewportRequest};
use uo_xlsx::read::model::{Border, BorderEdge};
use uo_xlsx::rules::SheetRules;
use uo_xlsx::save::{AlignChange, FontChange, ProtectionChange, StyleChange};
use uo_xlsx::session::{
    Act, AutoSum, BORDER_STYLES, BorderKind, BorderSpec, ClearKind, EdgeState, EditResult, FillRefusal, FindOptions, HistoryLimits,
    LinesRefusal, LinkRefusal, LinkSpec, MergeKind, NameRefusal, NumFmtArg, PROTECT_BOXES, PageSetup, PageSetupRefusal, PasteOp,
    PasteRefusal, PasteSpecial, PasteWhat, ProtectRefusal, Rect, Session, SessionOpts, SheetState, SortKey, SortRefusal, TabRefusal,
    ValidationRefusal, ValidationRule, ValidationState,
};
use uo_xlsx::view::{ViewError, ViewParams, Viewer};

use crate::buf::{NULL_HANDLE, OK, Out, UoBuf, buf, take_bytes};
use crate::sheet::{
    ShellEnv, dml_answer_in, dml_needs_out, edges_out, facts_json, font_names_out, font_out, media_out, needs_out, provide_in,
    region_params, rules_of,
};

/// A frame that needs the shell's measurements.
pub const NEED: i32 = 12;
const OPEN: i32 = 3;
const BAD_ARG: i32 = 5;
const NO_SHEET: i32 = 6;
const ENCODE: i32 = 10;
const SAVE: i32 = 13;

/// The session, its viewer and the state of the frames.
pub struct UoSheetEditor {
    session: Session,
    viewer: Viewer,
    clock: CfClock,
    /// Model generation (bumped by every command that may change the model) and the one the viewer shows.
    model_gen: u64,
    viewer_gen: u64,
    accent: String,
    /// The generation of the viewer's list stream: bumped at every rebuild, so the shell's decoder starts its tables over.
    stream_gen: u32,
    /// The drawings' requests of the last [`NEED`] frame (`uo_sheet_edit_dml_needs`).
    pending: Vec<MeasureReq>,
    /// The shell's metric family of each font name (`uo_sheet_edit_set_metrics`, as the viewer module).
    metrics: ShellEnv,
    /// The drawings' rules (`uo_sheet_edit_set_rules`; bit 0 = the frozen TS's), applied to every rebuilt viewer.
    rules: u32,
}

thread_local! {
    static LAST: RefCell<(i32, String)> = const { RefCell::new((0, String::new())) };
}

fn set_last(code: i32, msg: String) {
    LAST.with(|l| *l.borrow_mut() = (code, msg));
}

/// Opens a workbook for editing. `locale` is the `formula-locale` (`pt-BR`, `en-US`…); the clock is the host's (the date of
/// the conditional formats and `now_serial` for `NOW()`/`TODAY()`); `seed` seeds `RAND()`. `rules`: 0 = Excel's rules (the product),
/// 1 = the frozen TS's (`SheetRules::ts_strict`, for the TS × Rust harnesses only). `history_max_steps` / `history_max_bytes`: the
/// undo history's caps (SH5; 0 = the defaults: 100 steps, 64 MiB on wasm32; a caller passing fewer arguments gets 0). Null on
/// failure (`uo_sheet_edit_error`).
///
/// # Safety
/// `ptr`/`len` and `lptr`/`llen` must each come from one call to `uo_alloc_bytes(len)`, filled and not consumed yet.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn uo_sheet_edit_open(
    ptr: *mut u8,
    len: usize,
    lptr: *mut u8,
    llen: usize,
    year: f64,
    month: f64,
    day: f64,
    seconds: f64,
    now_serial: f64,
    seed: u32,
    rules: u32,
    history_max_steps: u32,
    history_max_bytes: u32,
) -> *mut UoSheetEditor {
    // SAFETY: the caller guarantees both buffers came from uo_alloc_bytes and are filled.
    let (bytes, locale) = unsafe { (take_bytes(ptr, len), take_bytes(lptr, llen)) };
    let locale = String::from_utf8(locale).unwrap_or_default();
    let mut history = HistoryLimits::default();
    if history_max_steps != 0 {
        history.max_steps = usize::try_from(history_max_steps).unwrap_or(usize::MAX);
    }
    if history_max_bytes != 0 {
        history.max_bytes = usize::try_from(history_max_bytes).unwrap_or(usize::MAX);
    }
    let opts = SessionOpts {
        locale: if locale.is_empty() { "pt-BR".to_owned() } else { locale },
        clock: Clock { now_serial },
        year,
        history,
        rules: if rules == 1 { SheetRules::ts_strict() } else { SheetRules::excel() },
        ..SessionOpts::default()
    };
    let random = RandomSource::seeded(u64::from(seed.max(1)));
    let session = if bytes.is_empty() { Session::new_blank(opts, random) } else { Session::open_with(bytes, opts, random, None) };
    match session {
        Ok(session) => {
            let clock = CfClock { year, month, day, seconds };
            let viewer = Viewer::new(&session.book, 1, clock);
            Box::into_raw(Box::new(UoSheetEditor {
                session,
                viewer,
                clock,
                model_gen: 0,
                viewer_gen: 0,
                accent: "#006d35".to_owned(),
                stream_gen: 1,
                pending: Vec::new(),
                metrics: ShellEnv::default(),
                rules: 0,
            }))
        }
        Err(e) => {
            set_last(OPEN, e.to_string());
            std::ptr::null_mut()
        }
    }
}

/// The status and message of the last failed open (and clears them).
#[unsafe(no_mangle)]
pub extern "C" fn uo_sheet_edit_error() -> *mut UoBuf {
    let (c, m) = LAST.with(|l| std::mem::take(&mut *l.borrow_mut()));
    buf(c, m.into_bytes())
}

/// # Safety
/// `h` must be null or a live handle, released once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_free(h: *mut UoSheetEditor) {
    if !h.is_null() {
        // SAFETY: the caller guarantees `h` came from uo_sheet_edit_open and is released once.
        drop(unsafe { Box::from_raw(h) });
    }
}

/// # Safety
/// `h` must be null or a live handle.
unsafe fn ed<'a>(h: *mut UoSheetEditor) -> Option<&'a mut UoSheetEditor> {
    // SAFETY: the caller guarantees `h` is null or a live handle with no other reference in use.
    unsafe { h.as_mut() }
}

// ---------------------------------------------------------------- JSON

fn js(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 2);
    o.push('"');
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

fn js16(u: &[u16]) -> String {
    let mut o = String::with_capacity(u.len() + 2);
    o.push('"');
    for r in char::decode_utf16(u.iter().copied()) {
        match r {
            Ok(c) => match c {
                '"' => o.push_str("\\\""),
                '\\' => o.push_str("\\\\"),
                '\n' => o.push_str("\\n"),
                '\r' => o.push_str("\\r"),
                '\t' => o.push_str("\\t"),
                c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
                c => o.push(c),
            },
            Err(e) => o.push_str(&format!("\\u{:04x}", e.unpaired_surrogate())),
        }
    }
    o.push('"');
    o
}

fn num(x: f64) -> String {
    if x.is_finite() { format!("{x}") } else { "null".to_owned() }
}

fn state(s: &mut Session) -> String {
    let sel = s.selection();
    let names: Vec<String> = s.sheet_names().iter().map(|n| js(n)).collect();
    let states: Vec<&str> = s.sheet_states().into_iter().map(sheet_state).collect();
    let colors: Vec<String> = s.tab_colors().iter().map(|c| c.as_deref().map_or_else(|| "null".to_owned(), js)).collect();
    let (fc, fr) = s.frozen_panes();
    let bar = if sel.sheet < s.views.len() { s.bar_text(sel.sheet, sel.col, sel.row) } else { Default::default() };
    let editing = s
        .editing
        .as_ref()
        .map_or_else(|| "null".to_owned(), |e| format!("{{\"col\":{},\"row\":{},\"text\":{}}}", e.col, e.row, js16(&e.text)));
    let label = |l: Option<&str>| l.map_or_else(|| "null".to_owned(), js);
    format!(
        "{{\"sheet\":{},\"col\":{},\"row\":{},\"range\":[{},{},{},{}],\"sheets\":[{}],\"sheetStates\":[{}],\"tabColors\":[{}],\"canUndo\":{},\"canRedo\":{},\"undoLabel\":{},\"redoLabel\":{},\"dirty\":{},\"frozen\":[{fc},{fr}],\"gridlines\":{},\"clip\":{},\"bar\":{{\"formula\":{},\"edit\":{},\"ghost\":{}}},\"editing\":{editing},\"fit\":{}}}",
        sel.sheet,
        sel.col,
        sel.row,
        sel.range.c1,
        sel.range.r1,
        sel.range.c2,
        sel.range.r2,
        names.join(","),
        states.iter().map(|x| js(x)).collect::<Vec<_>>().join(","),
        colors.join(","),
        s.can_undo(),
        s.can_redo(),
        label(s.undo_label()),
        label(s.redo_label()),
        s.is_dirty(),
        s.show_gridlines(),
        s.has_clipboard(),
        js16(&bar.formula),
        js16(&bar.edit),
        bar.ghost,
        s.fit_pending()
    )
}

fn hit(h: Option<(usize, String)>) -> String {
    h.map_or_else(|| "null".to_owned(), |(s, r)| format!("{{\"sheet\":{s},\"ref\":{}}}", js(&r)))
}

fn edit_json(r: &EditResult) -> String {
    r.to_json()
}

// ---------------------------------------------------------------- commands

fn u16s(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn n(a: Option<&&str>) -> Option<f64> {
    a.and_then(|x| num_arg(x))
}

/// A number argument as JS `Number(text)` reads it (empty and NaN = absent).
fn num_arg(x: &str) -> Option<f64> {
    if x.is_empty() {
        return None;
    }
    let v = uo_jsnum::parse::to_number(x);
    (!v.is_nan()).then_some(v)
}

fn u(a: Option<&&str>) -> Option<u32> {
    a.and_then(|x| x.trim_matches(' ').parse::<u32>().ok())
}

fn flag(v: &str) -> bool {
    matches!(v, "1" | "true")
}

fn num_fmt_kind(k: &str) -> Option<NumberFormatKind> {
    Some(match k {
        "general" => NumberFormatKind::General,
        "number" => NumberFormatKind::Number,
        "comma" => NumberFormatKind::Comma,
        "currency" => NumberFormatKind::Currency,
        "accounting" => NumberFormatKind::Accounting,
        "shortDate" => NumberFormatKind::ShortDate,
        "longDate" => NumberFormatKind::LongDate,
        "time" => NumberFormatKind::Time,
        "percent" => NumberFormatKind::Percent,
        "percent0" => NumberFormatKind::Percent0,
        "fraction" => NumberFormatKind::Fraction,
        "scientific" => NumberFormatKind::Scientific,
        "text" => NumberFormatKind::Text,
        _ => return None,
    })
}

/// `kind:<name>` | `code:<code>` | `id:<n>[:<code>]`.
fn num_fmt_arg(v: &str) -> Option<NumFmtArg> {
    let (k, rest) = v.split_once(':')?;
    match k {
        "kind" => num_fmt_kind(rest).map(NumFmtArg::Kind),
        "code" => Some(NumFmtArg::Code(rest.to_owned())),
        "id" => {
            let (id, code) = match rest.split_once(':') {
                Some((i, c)) => (i, Some(c.to_owned())),
                None => (rest, None),
            };
            num_arg(id).map(|i| NumFmtArg::Id(i, code))
        }
        _ => None,
    }
}

fn opt_text(v: &str) -> Option<String> {
    (v != "null").then(|| v.to_owned())
}

/// `style:color` of a border edge.
fn edge(v: &str) -> Option<BorderEdge> {
    let (style, color) = v.split_once(':').unwrap_or((v, "#000000"));
    (!style.is_empty()).then(|| BorderEdge { style: style.to_owned(), color: color.to_owned() })
}

/// `style:color` of a Border-tab edge: a style of [`BORDER_STYLES`] and a `#RRGGBB` colour.
fn pen(v: &str) -> Result<BorderEdge, String> {
    let (style, color) = v.split_once(':').ok_or_else(|| format!("bad border edge {v}"))?;
    let hex = color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit());
    if !BORDER_STYLES.contains(&style) || !hex {
        return Err(format!("bad border edge {v}"));
    }
    Ok(BorderEdge { style: style.to_owned(), color: color.to_owned() })
}

/// The `key=style:color` / `key=none` arguments of `border_edges` (keys `top bottom left right insideH insideV diagUp
/// diagDown`).
fn border_spec(args: &[&str]) -> Result<BorderSpec, String> {
    let mut spec = BorderSpec::default();
    for a in args {
        let (k, v) = a.split_once('=').ok_or_else(|| format!("bad border argument {a}"))?;
        let how = if v == "none" { Some(None) } else { Some(Some(pen(v)?)) };
        let slot = match k {
            "top" => &mut spec.top,
            "bottom" => &mut spec.bottom,
            "left" => &mut spec.left,
            "right" => &mut spec.right,
            "insideH" => &mut spec.inside_h,
            "insideV" => &mut spec.inside_v,
            "diagUp" => &mut spec.diag_up,
            "diagDown" => &mut spec.diag_down,
            _ => return Err(format!("bad border key {k}")),
        };
        *slot = how;
    }
    Ok(spec)
}

/// An [`EdgeState`] as JSON: `null` (no line), `"mixed"`, or `{"style","color"}`.
fn edge_state_json(e: &EdgeState) -> String {
    match e {
        EdgeState::None => "null".to_owned(),
        EdgeState::Mixed => "\"mixed\"".to_owned(),
        EdgeState::Edge(b) => format!("{{\"style\":{},\"color\":{}}}", js(&b.style), js(&b.color)),
    }
}

/// The key=value arguments of `format` (`font`, `fill`, `align` are the same command): `bold italic underline strike size
/// name color` (font, `color=null` automatic), `fill` (`#RRGGBB` | `null`), `h`/`v` (alignment or `null`), `wrap`, `indent`, `rotate`,
/// `numfmt` (see [`num_fmt_arg`]), `border=null` or `border.left|right|top|bottom|diagonal=style:color`.
fn style_change(s: &mut Session, args: &[&str]) -> Result<StyleChange, String> {
    let mut c = StyleChange::default();
    let mut font = FontChange::default();
    let mut has_font = false;
    let mut align = AlignChange::default();
    let mut has_align = false;
    let mut border: Option<Border> = None;
    for a in args {
        let (k, v) = a.split_once('=').ok_or_else(|| format!("bad argument {a}"))?;
        match k {
            "bold" => (font.bold, has_font) = (Some(flag(v)), true),
            "italic" => (font.italic, has_font) = (Some(flag(v)), true),
            "underline" => (font.underline, has_font) = (Some(flag(v)), true),
            "strike" => (font.strike, has_font) = (Some(flag(v)), true),
            "size" => (font.size, has_font) = (num_arg(v), true),
            "name" => (font.name, has_font) = (Some(v.to_owned()), true),
            "color" => (font.color, has_font) = (Some(opt_text(v)), true),
            "fill" => c.fill = Some(opt_text(v)),
            "h" => (align.horizontal, has_align) = (Some(opt_text(v)), true),
            "v" => (align.vertical, has_align) = (Some(opt_text(v)), true),
            "wrap" => (align.wrap_text, has_align) = (Some(flag(v)), true),
            "indent" => (align.indent, has_align) = (num_arg(v), true),
            "rotate" => (align.rotation, has_align) = (num_arg(v), true),
            "locked" => c.protection.get_or_insert_with(ProtectionChange::default).locked = Some(flag(v)),
            "hidden" => c.protection.get_or_insert_with(ProtectionChange::default).hidden = Some(flag(v)),
            "numfmt" => {
                let f = num_fmt_arg(v).ok_or_else(|| format!("bad number format {v}"))?;
                c.num_fmt = Some(s.resolve_num_fmt(&f));
            }
            "border" if v == "null" => c.border = Some(None),
            k if k.starts_with("border.") => {
                let b = border.get_or_insert_with(Border::default);
                let e = edge(v);
                match &k[7..] {
                    "left" => b.left = e,
                    "right" => b.right = e,
                    "top" => b.top = e,
                    "bottom" => b.bottom = e,
                    "diagonal" => b.diagonal = e,
                    other => return Err(format!("bad border edge {other}")),
                }
            }
            _ => return Err(format!("unknown format key {k}")),
        }
    }
    if has_font {
        c.font = Some(font);
    }
    if has_align {
        c.align = Some(align);
    }
    if let Some(b) = border {
        c.border = Some(Some(b));
    }
    Ok(c)
}

fn find_opts(f: Option<&&str>) -> FindOptions {
    let f = f.copied().unwrap_or("");
    FindOptions {
        all_sheets: f.contains('a'),
        backwards: f.contains('b'),
        look_in_values: f.contains('v'),
        whole_cell: f.contains('w'),
        match_case: f.contains('c'),
    }
}

fn lines_arg(a: Option<&&str>) -> Option<Vec<u32>> {
    let a = a?;
    if a.is_empty() || *a == "-" {
        return None;
    }
    Some(a.split(',').filter_map(|x| x.trim_matches(' ').parse().ok()).collect())
}

/// An argument as the shell wrote it: `\\` is a backslash, `\t` a tab (the separator of the line).
fn unescape(a: &str) -> String {
    if !a.contains('\\') {
        return a.to_owned();
    }
    let mut o = String::with_capacity(a.len());
    let mut it = a.chars();
    while let Some(c) = it.next() {
        if c != '\\' {
            o.push(c);
            continue;
        }
        match it.next() {
            Some('t') => o.push('\t'),
            Some(x) => o.push(x),
            None => o.push('\\'),
        }
    }
    o
}

/// Runs one command; `Ok((result JSON, changed the model))`.
fn run(e: &mut UoSheetEditor, line: &str) -> Result<(String, bool), String> {
    let mut it = line.split('\t');
    let op = it.next().unwrap_or("");
    let owned: Vec<String> = it.map(unescape).collect();
    let args: Vec<&str> = owned.iter().map(String::as_str).collect();
    let s = &mut e.session;
    let a0 = args.first().copied().unwrap_or("");
    let n0: usize = a0.parse().unwrap_or(usize::MAX);
    let dash = "null".to_owned();
    // a protected sheet refuses the edit before it runs (the shell shows Excel's message)
    if let Some(act) = protected_act(s, op, &args)
        && let Some(why) = s.protection_refusal(act)
    {
        return Err(why.code().to_owned());
    }
    // Replace All writes only its matches, on every sheet with `a`: each locked match on a protected sheet refuses it
    if op == "replace_all" && s.replace_all_locked(&u16s(a0), find_opts(args.get(2))) {
        return Err(ProtectRefusal::Protected.code().to_owned());
    }
    Ok(match op {
        "state" => (dash, false),
        // sheet_protection: `{"on":b,"password":b,"allow":{box:b…}}` of the active sheet
        "sheet_protection" => {
            let p = s.sheet_protection();
            let allow: Vec<String> = PROTECT_BOXES.iter().zip(p.allow).map(|(k, v)| format!("{}:{v}", js(k))).collect();
            (format!("{{\"on\":{},\"password\":{},\"allow\":{{{}}}}}", p.on, p.has_password, allow.join(",")), false)
        }
        // protect_sheet password allow [salt]: allow = 15 `0`/`1` in the order of PROTECT_BOXES, salt = 32 hex digits;
        // `"ok"`, `"same"` or the refusal
        "protect_sheet" => {
            let bits = args.get(1).copied().unwrap_or("");
            let mut allow = uo_xlsx::session::DEFAULT_ALLOW;
            for (i, a) in allow.iter_mut().enumerate() {
                if let Some(b) = bits.as_bytes().get(i) {
                    *a = *b == b'1';
                }
            }
            // the salt: 32 hex digits from the host's entropy (crypto.getRandomValues)
            let salt = args.get(2).filter(|h| h.len() == 32).and_then(|h| {
                let mut out = [0u8; 16];
                for (i, b) in out.iter_mut().enumerate() {
                    *b = u8::from_str_radix(h.get(2 * i..2 * i + 2)?, 16).ok()?;
                }
                Some(out)
            });
            protect_result(s.protect_sheet(a0, &allow, salt))
        }
        "unprotect_sheet" => protect_result(s.unprotect_sheet(a0)),
        // can_edit col row: whether the sheet's protection lets this cell's content change (`true` on an unprotected sheet)
        "can_edit" => {
            let (c, r) = (u(args.first()).ok_or("bad col")?, u(args.get(1)).ok_or("bad row")?);
            let ok = s.protection_refusal(Act::Content(Rect { c1: c, r1: r, c2: c, r2: r })).is_none();
            (ok.to_string(), false)
        }
        "select" => {
            s.select_range(a0).map_err(|x| x.to_string())?;
            (dash, false)
        }
        "selection" => {
            // selection sheet col row c1 r1 c2 r2: the shell's selection as it is (the active cell anywhere in the range); the
            // formula bar of the active cell is read as `emitSelection` does (it builds the engine where the TS does)
            let v: Vec<u32> = (0..7).filter_map(|i| u(args.get(i))).collect();
            let [sheet, col, row, c1, r1, c2, r2] = v[..] else { return Err("bad selection".to_owned()) };
            let max = |x: u32, m: u32| x >= 1 && x <= m;
            if sheet as usize >= s.views.len()
                || !(max(col, 16_384)
                    && max(c1, 16_384)
                    && max(c2, 16_384)
                    && max(row, 1_048_576)
                    && max(r1, 1_048_576)
                    && max(r2, 1_048_576))
                || c1 > c2
                || r1 > r2
            {
                return Err("bad selection".to_owned());
            }
            if sheet as usize != s.selection().sheet {
                s.select_sheet(sheet as usize);
            }
            s.sel.col = col;
            s.sel.row = row;
            s.sel.range = uo_xlsx::session::Rect { c1, r1, c2, r2 };
            s.sel.corner = (c2, r2);
            let _ = s.bar_text(sheet as usize, col, row);
            (dash, false)
        }
        "select_sheet" => {
            s.select_sheet(u(args.first()).ok_or("bad sheet")? as usize);
            (dash, false)
        }
        "select_all" => {
            s.select_all();
            (dash, false)
        }
        "enter" => (edit_json(&s.set_active_cell_text(&u16s(a0))), true),
        "set_cell" => {
            let (c, r) = (u(args.first()).ok_or("bad col")?, u(args.get(1)).ok_or("bad row")?);
            (edit_json(&s.set_cell_value(c, r, &u16s(args.get(2).copied().unwrap_or("")))), true)
        }
        "begin_edit" => {
            // begin_edit col row mode [text]: mode `text` (the initial text), `keep` (F2: the bar text), `empty`
            let (c, r) = (u(args.first()).ok_or("bad col")?, u(args.get(1)).ok_or("bad row")?);
            match args.get(2).copied().unwrap_or("empty") {
                "text" => s.begin_edit(c, r, Some(&u16s(args.get(3).copied().unwrap_or(""))), false),
                "keep" => s.begin_edit(c, r, None, true),
                _ => s.begin_edit(c, r, None, false),
            }
            (dash, false)
        }
        "editor_text" => {
            s.set_editor_text(&u16s(a0));
            (dash, false)
        }
        "commit" => (s.commit_edit().to_string(), true),
        "cancel" => {
            s.cancel_edit();
            (dash, false)
        }
        "delete" => (edit_json(&s.delete_key()), true),
        "format" | "font" | "fill" | "align" => {
            let c = style_change(s, &args)?;
            s.set_format(&c);
            (dash, true)
        }
        "numfmt" => {
            let f = num_fmt_arg(a0).ok_or("bad number format")?;
            s.set_number_format(&f);
            (dash, true)
        }
        "decimals" => {
            s.adjust_decimals(if a0.starts_with('-') { -1 } else { 1 });
            (dash, true)
        }
        "border" => {
            let kind = match a0 {
                "all" => BorderKind::All,
                "outside" => BorderKind::Outside,
                "thickOutside" => BorderKind::ThickOutside,
                "top" => BorderKind::Top,
                "bottom" => BorderKind::Bottom,
                "left" => BorderKind::Left,
                "right" => BorderKind::Right,
                "none" => BorderKind::None,
                _ => return Err(format!("bad border kind {a0}")),
            };
            s.set_borders(kind, args.get(1).copied().unwrap_or("#000000"));
            (dash, true)
        }
        "border_edges" => {
            let spec = border_spec(&args)?;
            s.set_border_edges(&spec);
            (dash, !spec.is_empty())
        }
        "border_state" => {
            let st = s.border_state();
            (
                format!(
                    "{{\"top\":{},\"bottom\":{},\"left\":{},\"right\":{},\"insideH\":{},\"insideV\":{},\"diagUp\":{},\"diagDown\":{},\"multiRow\":{},\"multiCol\":{}}}",
                    edge_state_json(&st.top),
                    edge_state_json(&st.bottom),
                    edge_state_json(&st.left),
                    edge_state_json(&st.right),
                    edge_state_json(&st.inside_h),
                    edge_state_json(&st.inside_v),
                    edge_state_json(&st.diag_up),
                    edge_state_json(&st.diag_down),
                    st.multi_row,
                    st.multi_col
                ),
                false,
            )
        }
        // page_setup: what Page Setup opens on for the active sheet (`null`: a chart sheet), see `page_setup_json`
        "page_setup" => (s.page_setup().map_or(dash, |p| page_setup_json(&p)), false),
        // set_page_setup paper orientation scale fit firstPage flags margins hL hC hR fL fC fR area titleRows titleCols:
        // paper "" = kept; orientation "landscape"|"portrait"; fit "" (Adjust to) or "w,h"; firstPage "" = automatic;
        // flags = nine 0/1 (over then down, black and white, draft, center horizontally, center vertically,
        // gridlines, headings, scale with document, align with margins); margins "" (kept) or six inches
        // "l,r,t,b,h,f"; `"ok"`, `"same"` or the refusal
        "set_page_setup" => {
            let at = |i: usize| args.get(i).copied().unwrap_or("").to_owned();
            let f = at(5);
            let bit = |i: usize| f.as_bytes().get(i) == Some(&b'1');
            let nums = |t: &str| -> Option<Vec<f64>> {
                if t.is_empty() {
                    return None;
                }
                Some(t.split(',').map(|x| uo_jsnum::parse::to_number(x.trim_matches(' '))).collect())
            };
            let fit = nums(&at(3)).map(|v| {
                let n = |x: Option<&f64>| {
                    x.filter(|x| x.is_finite() && **x >= 0.0 && **x <= f64::from(u32::MAX))
                        .map_or(u32::MAX, |x| uo_jsnum::conv::to_uint32(*x))
                };
                (n(v.first()), n(v.get(1)))
            });
            let margins = match nums(&at(6)) {
                Some(v) if v.len() == 6 => Some([v[0], v[1], v[2], v[3], v[4], v[5]]),
                Some(_) => Some([f64::NAN; 6]),
                None => None,
            };
            let scale = uo_jsnum::parse::to_number(&at(2));
            let p = PageSetup {
                paper: at(0).parse().ok(),
                landscape: at(1) == "landscape",
                scale: if scale.is_finite() && scale >= 0.0 && scale <= f64::from(u32::MAX) { uo_jsnum::conv::to_uint32(scale) } else { 0 },
                fit,
                // text that is no page number is refused (`firstPage`), as `u32::MAX` is past Excel's limit
                first_page: (!at(4).is_empty()).then(|| at(4).parse().unwrap_or(u32::MAX)),
                over_then_down: bit(0),
                black_and_white: bit(1),
                draft: bit(2),
                center_h: bit(3),
                center_v: bit(4),
                gridlines: bit(5),
                headings: bit(6),
                scale_with_doc: bit(7),
                align_with_margins: bit(8),
                margins,
                header: [at(7), at(8), at(9)],
                footer: [at(10), at(11), at(12)],
                print_area: at(13),
                title_rows: at(14),
                title_cols: at(15),
            };
            page_setup_result(s.set_page_setup(&p))
        }
        // defined_names: the Name Manager's list `[{"name":s,"scope":view|null,"refersTo":s}]` (the user's names: no
        // hidden or built-in ones)
        "defined_names" => {
            let parts: Vec<String> = s
                .defined_names()
                .iter()
                .map(|e| {
                    let scope = e.scope.map_or("null".to_owned(), |v| v.to_string());
                    format!("{{\"name\":{},\"scope\":{scope},\"refersTo\":{}}}", js(&e.name), js(&e.refers_to))
                })
                .collect();
            (format!("[{}]", parts.join(",")), false)
        }
        // set_name oldName oldScope name scope refersTo: New Name (oldName empty) or Edit Name; a scope is a view index,
        // empty for the workbook; `"ok"`, `"same"` or the refusal (`noBook`, `name`, `taken`, `formula`, `missing`, `error`)
        "set_name" => {
            let at = |i: usize| args.get(i).copied().unwrap_or("");
            let scope = |t: &str| if t.is_empty() { Ok(None) } else { t.parse::<usize>().map(Some) };
            let (Ok(old_scope), Ok(new_scope)) = (scope(at(1)), scope(at(3))) else {
                return Ok((js(NameRefusal::NoBook.code()), false));
            };
            let old = (!at(0).is_empty()).then(|| (at(0), old_scope));
            name_result(s.set_defined_name(old, at(2), new_scope, at(4)))
        }
        // delete_names scope:name...: the names go in one undo step (a scope is a view index, empty for the workbook)
        "delete_names" => {
            let mut which = Vec::new();
            for a in args {
                let Some((sc, name)) = a.split_once(':') else { return Ok((js(NameRefusal::Missing.code()), false)) };
                let scope = if sc.is_empty() {
                    None
                } else {
                    match sc.parse::<usize>() {
                        Ok(v) => Some(v),
                        Err(_) => return Ok((js(NameRefusal::NoBook.code()), false)),
                    }
                };
                which.push((name.to_owned(), scope));
            }
            name_result(s.delete_defined_names(&which))
        }
        // hyperlink_state: what Insert Link opens on `{"has":b,"target":s|null,"location":s|null,"tooltip":s|null,
        // "text":s|null}` (`text` null: the text to display cannot be changed here)
        "hyperlink_state" => {
            let st = s.hyperlink_state();
            let o = |v: &Option<String>| v.as_deref().map_or("null".to_owned(), js);
            (
                format!(
                    "{{\"has\":{},\"target\":{},\"location\":{},\"tooltip\":{},\"text\":{}}}",
                    st.has,
                    o(&st.target),
                    o(&st.location),
                    o(&st.tooltip),
                    o(&st.text)
                ),
                false,
            )
        }
        // set_hyperlink target location tooltip text: an address or a place on the selection (one of the two; empty
        // values are absent); `"ok"`, `"same"` or the refusal (`noSheet`, `address`, `location`, `partial`, `large`,
        // `error`)
        "set_hyperlink" => {
            let at = |i: usize| Some(args.get(i).copied().unwrap_or("").to_owned()).filter(|t| !t.is_empty());
            let spec = LinkSpec { target: at(0), location: at(1), tooltip: at(2), text: at(3) };
            link_result(s.set_hyperlink(&spec))
        }
        // clear_hyperlinks: the selection's hyperlinks go (the cells keep their look and text)
        "clear_hyperlinks" => link_result(s.clear_hyperlinks()),
        // validation_state: what Data Validation opens on `{"rule":{…}|null,"mixed":b,"partial":b,"locked":b}`
        "validation_state" => (validation_state_json(&s.validation_state()), false),
        // set_validation kind operator source1 source2 flags errorStyle promptTitle prompt errorTitle error: flags = four
        // 0/1 (ignore blank, in-cell dropdown, show the input message, show the error alert); `"ok"`, `"same"` or the refusal
        "set_validation" => {
            let at = |i: usize| args.get(i).copied().unwrap_or("").to_owned();
            let f = at(4);
            let bit = |i: usize| f.as_bytes().get(i) == Some(&b'1');
            let rule = ValidationRule {
                kind: at(0),
                operator: at(1),
                source1: at(2),
                source2: at(3),
                ignore_blank: bit(0),
                dropdown: bit(1),
                show_input: bit(2),
                show_error: bit(3),
                error_style: at(5),
                prompt_title: at(6),
                prompt: at(7),
                error_title: at(8),
                error: at(9),
            };
            validation_result(s.set_validation(&rule))
        }
        "clear_validation" => validation_result(s.clear_validation()),
        // validation_list col row: the items of the cell's dropdown, or null
        "validation_list" => {
            let (c, r) = (u(args.first()).ok_or("bad col")?, u(args.get(1)).ok_or("bad row")?);
            let items = s.validation_list(c, r);
            (
                items.map_or(dash, |v| format!("[{}]", v.iter().map(|t| js(&String::from_utf16_lossy(t))).collect::<Vec<_>>().join(","))),
                false,
            )
        }
        // validation_prompt col row: the input message `{"title":…,"text":…}`, or null
        "validation_prompt" => {
            let (c, r) = (u(args.first()).ok_or("bad col")?, u(args.get(1)).ok_or("bad row")?);
            (s.validation_prompt(c, r).map_or(dash, |(t, x)| format!("{{\"title\":{},\"text\":{}}}", js(&t), js(&x))), false)
        }
        // check_entry text: the alert of a typed value that breaks the active cell's validation `{"style","title","message"}`,
        // or null
        "check_entry" => (
            s.check_entry(&u16s(a0))
                .map_or(dash, |a| format!("{{\"style\":{},\"title\":{},\"message\":{}}}", js(&a.style), js(&a.title), js(&a.message))),
            false,
        ),
        "merge" => {
            let kind = match a0 {
                "across" => MergeKind::Across,
                "cells" => MergeKind::Cells,
                _ => MergeKind::Center,
            };
            s.merge(kind);
            (dash, true)
        }
        "unmerge" => {
            s.unmerge();
            (dash, true)
        }
        "merge_loses_data" => (s.merge_loses_data().to_string(), false),
        // insert_lines rows|cols, delete_lines rows|cols, insert_cells down|right, delete_cells up|left:
        // `"ok"` or the refusal (`noSheet`, `offSheet`, `array`, `merge`, `table`, `object`, `filter`; nothing changed)
        "insert_lines" | "delete_lines" | "insert_cells" | "delete_cells" => {
            let r = match op {
                "insert_lines" => s.insert_lines(a0 == "cols"),
                "delete_lines" => s.delete_lines(a0 == "cols"),
                "insert_cells" => s.insert_cells(a0 == "right"),
                _ => s.delete_cells(a0 == "left"),
            };
            match r {
                Ok(()) => (js("ok"), true),
                Err(why) => (js(lines_refusal(why)), false),
            }
        }
        // sort header(0|1) keys(col:a|d,…) range(c1,r1,c2,r2|-): `"ok"` or the refusal (`noSheet`, `empty`, `merge`,
        // `array`, `table`, `object`; nothing changed)
        "rename_sheet" => tab_result(s.rename_sheet(n0, args.get(1).copied().unwrap_or("")))?,
        "delete_sheet" => tab_result(s.delete_sheet(n0))?,
        "move_sheet" => tab_result(s.move_sheet(n0, args.get(1).and_then(|x| x.parse().ok()).unwrap_or(usize::MAX)))?,
        "set_sheet_hidden" => tab_result(s.set_sheet_hidden(n0, args.get(1).copied() == Some("1")))?,
        "set_tab_color" => tab_result(s.set_tab_color(n0, args.get(1).copied().filter(|c| !c.is_empty() && *c != "null")))?,
        "sort" => {
            let keys: Vec<SortKey> = args
                .get(1)
                .copied()
                .unwrap_or("")
                .split(',')
                .filter_map(|k| {
                    let (c, d) = k.split_once(':').unwrap_or((k, "a"));
                    Some(SortKey { col: c.trim_matches(' ').parse().ok()?, descending: d == "d" })
                })
                .collect();
            sort_result(s.sort(rect_arg(args.get(2)), &keys, a0 == "1").map(|()| js("ok")))
        }
        // remove_duplicates header(0|1) cols(1,2,…|-) range: `{"removed":n,"remaining":n}` or the refusal
        "remove_duplicates" => {
            let cols = lines_arg(args.get(1)).unwrap_or_default();
            sort_result(
                s.remove_duplicates(rect_arg(args.get(2)), &cols, a0 == "1").map(|(a, b)| format!("{{\"removed\":{a},\"remaining\":{b}}}")),
            )
        }
        // current_region: the block around the active cell (a range: itself) and Excel's guess of a header row
        "current_region" => {
            let r = s.current_region();
            let h = s.guess_header(r);
            (format!("{{\"c1\":{},\"r1\":{},\"c2\":{},\"r2\":{},\"header\":{h}}}", r.c1, r.r1, r.c2, r.r2), false)
        }
        "toggle_filter" => sort_result(s.toggle_auto_filter().map(|on| js(if on { "on" } else { "off" }))),
        "filter_range" => {
            (s.auto_filter_range().map_or(dash, |r| format!("{{\"c1\":{},\"r1\":{},\"c2\":{},\"r2\":{}}}", r.c1, r.r1, r.c2, r.r2)), false)
        }
        // filter_items col: `{"values":[[text,shown]…],"blanks":null|bool,"active":bool,"other":bool,"truncated":bool}` or null
        "filter_items" => match s.filter_items(u(args.first()).ok_or("bad col")?) {
            Some(f) => {
                let vals: Vec<String> = f.values.iter().map(|(t, on)| format!("[{},{on}]", js(t))).collect();
                let blanks = f.blanks.map_or("null".to_owned(), |b| b.to_string());
                (
                    format!(
                        "{{\"values\":[{}],\"blanks\":{blanks},\"active\":{},\"other\":{},\"truncated\":{}}}",
                        vals.join(","),
                        f.active,
                        f.other,
                        f.truncated
                    ),
                    false,
                )
            }
            None => (dash, false),
        },
        // set_filter col blanks(0|1|-) values…: `-` clears the column's criteria
        "set_filter" => {
            let col = u(args.first()).ok_or("bad col")?;
            let b = args.get(1).copied().unwrap_or("-");
            let vals: Vec<String> = args.iter().skip(2).map(|x| (*x).to_owned()).collect();
            let r = if b == "-" { s.set_column_filter(col, None, false) } else { s.set_column_filter(col, Some(&vals), b == "1") };
            sort_result(r.map(|()| js("ok")))
        }
        // set_filter_except col blanks(0|1) excluded…: every value of the column but `excluded` (a menu that lists only part)
        "set_filter_except" => {
            let col = u(args.first()).ok_or("bad col")?;
            let b = args.get(1).copied().unwrap_or("0");
            let vals: Vec<String> = args.iter().skip(2).map(|x| (*x).to_owned()).collect();
            sort_result(s.set_column_filter_except(col, &vals, b == "1").map(|()| js("ok")))
        }
        "clear_filters" => sort_result(s.clear_filters().map(|()| js("ok"))),
        "reapply_filter" => sort_result(s.reapply_filter().map(|()| js("ok"))),
        "sort_filter" => sort_result(s.sort_filter_column(u(args.first()).ok_or("bad col")?, args.get(1) == Some(&"d")).map(|()| js("ok"))),
        "fill_down" => {
            s.fill(true);
            (dash, true)
        }
        "fill_right" => {
            s.fill(false);
            (dash, true)
        }
        // auto_fill c1,r1,c2,r2 ctrl(0|1): the fill handle dragged to the target (it extends the selection one way)
        "auto_fill" => {
            let target = rect_arg(args.first()).ok_or("bad target")?;
            fill_result(s.auto_fill(target, args.get(1) == Some(&"1")))
        }
        // auto_fill_down: the double click on the fill handle (down beside the data); `none` when nothing to fill
        "auto_fill_down" => match s.auto_fill_down_target() {
            Some(t) => fill_result(s.auto_fill(t, false)),
            None => (js("none"), false),
        },
        "copy" => (js16(&s.copy(false)), false),
        "cut" => (js16(&s.copy(true)), false),
        "paste" => {
            // paste [values] [text]: values `1` = Paste Values; text absent = the internal clip
            let values = flag(a0);
            let text = args.get(1).map(|t| u16s(t));
            s.paste(text.as_deref(), values);
            (dash, true)
        }
        // paste_special what op flags: flags = two 0/1 (skip blanks, transpose); `"ok"`, `"same"` or the refusal
        "paste_special" => {
            let what = PasteWhat::from_name(a0).ok_or("bad what")?;
            let op = PasteOp::from_name(args.get(1).copied().unwrap_or("none")).ok_or("bad op")?;
            let f = args.get(2).copied().unwrap_or("");
            let bit = |i: usize| f.as_bytes().get(i) == Some(&b'1');
            paste_result(s.paste_special(&PasteSpecial { what, op, skip_blanks: bit(0), transpose: bit(1) }))
        }
        "paste_link" => paste_result(s.paste_link()),
        // clip_state: `{"has":b,"cut":b,"painter":b}` (Paste Special is offered after a Copy only)
        "clip_state" => {
            (format!("{{\"has\":{},\"cut\":{},\"painter\":{}}}", s.has_clipboard(), s.clipboard_cut(), s.format_painter_active()), false)
        }
        "painter_pick" => (js(if s.format_painter_pick() { "ok" } else { "same" }), false),
        "painter_apply" => paste_result(s.format_painter_apply()),
        "painter_clear" => {
            s.format_painter_clear();
            (dash, false)
        }
        "clear" => {
            let k = match a0 {
                "formats" => ClearKind::Formats,
                "all" => ClearKind::All,
                _ => ClearKind::Contents,
            };
            s.clear(k);
            (dash, true)
        }
        "find" => (hit(s.find(&u16s(a0), find_opts(args.get(1)))), false),
        "replace" => (hit(s.replace(&u16s(a0), &u16s(args.get(1).copied().unwrap_or("")), find_opts(args.get(2)))), true),
        "replace_all" => (s.replace_all(&u16s(a0), &u16s(args.get(1).copied().unwrap_or("")), find_opts(args.get(2))).to_string(), true),
        "freeze" => {
            s.freeze_panes(n(args.first()), n(args.get(1)));
            let (c, r) = s.frozen_panes();
            (format!("{{\"cols\":{c},\"rows\":{r}}}"), true)
        }
        "gridlines" => {
            s.set_show_gridlines(flag(a0));
            (s.show_gridlines().to_string(), true)
        }
        "col_width" => {
            s.set_column_width(n(args.first()).ok_or("bad width")?, lines_arg(args.get(1)));
            (dash, true)
        }
        "row_height" => {
            s.set_row_height(n(args.first()).ok_or("bad height")?, lines_arg(args.get(1)));
            (dash, true)
        }
        "autofit_cols" => {
            s.autofit_columns(lines_arg(args.first()));
            (dash, true)
        }
        "autofit_rows" => {
            s.autofit_rows(lines_arg(args.first()));
            (dash, true)
        }
        "hide" | "unhide" => {
            s.set_hidden(a0 == "cols", op == "hide");
            (dash, true)
        }
        "resize_drag" => {
            let (i, px) = (u(args.get(1)).ok_or("bad index")?, n(args.get(2)).ok_or("bad px")?);
            s.resize_drag(a0 == "col", i, px);
            (dash, true)
        }
        "column_width" => (num(s.column_width(u(args.first()).ok_or("bad col")?)), false),
        "row_height_pt" => (num(s.row_height_pt(u(args.first()).ok_or("bad row")?)), false),
        "line_px" => (num(s.line_px(a0 == "col", u(args.get(1)).ok_or("bad index")?)), false),
        "autosum" => match s.auto_sum(if a0.is_empty() { "SUM" } else { a0 }) {
            AutoSum::Editing(t) => (js16(&t), false),
            AutoSum::Written => ("true".to_owned(), true),
            AutoSum::None => (dash, false),
        },
        "insert_function" => {
            s.insert_function(a0);
            (dash, false)
        }
        "function_names" => (format!("[{}]", s.function_names().iter().map(|x| js(x)).collect::<Vec<_>>().join(",")), false),
        "function_catalog" => {
            // function_catalog lang: `[[canonical, name, minArgs, maxArgs]…]` in catalogue order (the data of the shell's autocomplete)
            let items: Vec<String> = uo_calc::catalogue::function_names_for(if a0.is_empty() { "en-US" } else { a0 })
                .iter()
                .map(|f| format!("[{},{},{},{}]", js(f.canonical), js(f.name), f.min_args, f.max_args))
                .collect();
            (format!("[{}]", items.join(",")), false)
        }
        "add_sheet" => {
            let name = s.add_sheet(args.first().copied().filter(|x| !x.is_empty())).map_err(|x| x.to_string())?;
            (js(&name), true)
        }
        "new_workbook" => {
            s.new_workbook().map_err(|x| x.to_string())?;
            (dash, true)
        }
        "recalc" => {
            s.recalculate();
            (dash, true)
        }
        "undo" => (s.undo().to_string(), true),
        "redo" => (s.redo().to_string(), true),
        "set_locale" => {
            // set_locale tag: the `formula-locale` changed (entry, display of the language, formula texts; the file is untouched)
            s.set_host_format(if a0.is_empty() { "pt-BR" } else { a0 }, None);
            (dash, true)
        }
        "set_dirty" => {
            s.set_dirty(flag(a0));
            (dash, false)
        }
        // ---- the reads of the element without its TS model (record "Sheet without the TS mirror (as built)")
        "info" => {
            let vi = u(args.first()).map_or(s.selection().sheet, |v| v as usize);
            if vi >= s.views.len() {
                return Err("no such sheet".to_owned());
            }
            (facts_json(&s.book, &s.sheet_facts(vi)), false)
        }
        "names" => (format!("[{}]", s.workbook_sheet_names().iter().map(|x| js(x)).collect::<Vec<_>>().join(",")), false),
        "cell_format" => {
            let f = s.cell_format();
            let opt = |v: &Option<String>| v.as_deref().map_or_else(|| "null".to_owned(), js);
            (
                format!(
                    "{{\"bold\":{},\"italic\":{},\"underline\":{},\"strike\":{},\"fontName\":{},\"fontSize\":{},\"color\":{},\"fill\":{},\"horizontal\":{},\"vertical\":{},\"wrap\":{},\"indent\":{},\"rotation\":{},\"numFmtCode\":{},\"merged\":{},\"locked\":{},\"hidden\":{}}}",
                    f.bold,
                    f.italic,
                    f.underline,
                    f.strike,
                    js(&f.font_name),
                    num(f.font_size),
                    opt(&f.color),
                    opt(&f.fill),
                    opt(&f.horizontal),
                    opt(&f.vertical),
                    f.wrap,
                    num(f.indent),
                    num(f.rotation),
                    js(&f.num_fmt_code),
                    f.merged,
                    !f.unlocked,
                    f.hidden
                ),
                false,
            )
        }
        "display" => {
            let sel = s.selection();
            let (c, r) = (u(args.first()).unwrap_or(sel.col), u(args.get(1)).unwrap_or(sel.row));
            (js16(&s.display_text_at(c, r)), false)
        }
        "stats" => {
            let st = s.selection_stats();
            let extra = if st.numeric > 0 {
                format!(
                    ",\"sum\":{},\"average\":{},\"min\":{},\"max\":{}",
                    num(st.sum),
                    num(st.sum / st.numeric as f64),
                    num(st.min),
                    num(st.max)
                )
            } else {
                String::new()
            };
            (format!("{{\"cells\":{},\"count\":{},\"numericCount\":{}{extra}}}", num(st.cells), st.count, st.numeric), false)
        }
        "format_stat" => (js16(&s.format_stat(n(args.first()).unwrap_or(f64::NAN))), false),
        "last_cell" => {
            let (c, r) = s.last_cell();
            (format!("[{c},{r}]"), false)
        }
        "used" => (s.used_extent().map_or_else(|| "null".to_owned(), |(c, r)| format!("[{c},{r}]")), false),
        "data_edge" => {
            // data_edge col row dc dr maxCol maxRow
            let v: Vec<f64> = (0..6).filter_map(|i| n(args.get(i))).collect();
            let [c, r, dc, dr, mc, mr] = v[..] else { return Err("bad data_edge".to_owned()) };
            let to_u = |x: f64| uo_jsnum::conv::to_uint32(x);
            let to_i = |x: f64| uo_jsnum::conv::to_int32(x).clamp(-1, 1);
            let (ec, er) = s.data_edge(to_u(c), to_u(r), to_i(dc), to_i(dr), to_u(mc), to_u(mr));
            (format!("[{ec},{er}]"), false)
        }
        "part" => (s.part_text(a0).map_or_else(|| "null".to_owned(), |t| js(&t)), false),
        "displays" => {
            // displays [maxCol] [maxRow]: `[[ref, text]…]`, or `{"$need":1}` (answer the table through uo_sheet_edit_fit_* and ask again)
            let mc = u(args.first()).unwrap_or(u32::MAX);
            let mr = u(args.get(1)).unwrap_or(u32::MAX);
            match s.debug_cell_displays(mc, mr, e.clock, &e.metrics, None) {
                Some(lines) => {
                    (format!("[{}]", lines.iter().map(|(r, t)| format!("[{},{}]", js(r), js16(t))).collect::<Vec<_>>().join(",")), false)
                }
                None => ("{\"$need\":1}".to_owned(), false),
            }
        }
        "refit" => {
            s.refit();
            (dash, true)
        }
        "text_widths" => {
            // text_widths key TAB text TAB px … (triples)
            let mut it = args.iter();
            let mut got = Vec::new();
            while let (Some(k), Some(t), Some(px)) = (it.next(), it.next(), it.next()) {
                got.push(((*k).to_owned(), u16s(t), uo_jsnum::conv::to_int32(num_arg(px).unwrap_or(0.0))));
            }
            s.provide_text_widths(got);
            (dash, false)
        }
        "autofit_needs" => {
            let cols = lines_arg(args.first());
            let needs = s.autofit_needs(cols.as_deref());
            let items: Vec<String> = needs
                .iter()
                .map(|(d, t)| {
                    format!(
                        "[{},{},{},{},{},{}]",
                        js(&uo_xlsx::session::text_width_key(d)),
                        js(&d.name),
                        num(d.size_pt),
                        d.bold,
                        d.italic,
                        js16(t)
                    )
                })
                .collect();
            (format!("[{}]", items.join(",")), false)
        }
        "preview_size" => {
            // preview_size col|row index px: the live preview of a header-edge drag (no model change): the session answers the
            // width/height reads with it and the viewer draws it, also across a rebuild, until `resize_drag` commits the drag
            let (i, px) = (u(args.get(1)).ok_or("bad index")?, n(args.get(2)).ok_or("bad px")?);
            s.preview_size(a0 == "col", i, px);
            let vi = s.selection().sheet;
            if sync_viewer(e, vi).is_ok() {
                e.viewer.preview_size(a0 == "col", i, px);
            }
            (dash, false)
        }
        "reset_measures" => {
            // fonts arrived after the measurements (`onFontsChanged`): the session's tables and the viewer's start over (the
            // rebuilt viewer fits its rows again); the session's fits wait for the shell (`state.fit`)
            s.reset_measures();
            e.viewer.measure = MeasureTable::new();
            (dash, true)
        }
        "bar_text" => {
            let sel = s.selection();
            let (c, r) = (u(args.first()).unwrap_or(sel.col), u(args.get(1)).unwrap_or(sel.row));
            let b = s.bar_text(sel.sheet, c, r);
            (format!("{{\"formula\":{},\"edit\":{},\"ghost\":{}}}", js16(&b.formula), js16(&b.edit), b.ghost), false)
        }
        _ => return Err(format!("unknown command {op}")),
    })
}

/// One command (a UTF-8 line `op\targ…`); the answer is JSON (status 0) — `ok:false` carries the error.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` from `uo_alloc_bytes`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_cmd(h: *mut UoSheetEditor, ptr: *mut u8, len: usize) -> *mut UoBuf {
    // SAFETY: as documented.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let Ok(line) = String::from_utf8(bytes) else { return buf(BAD_ARG, Vec::new()) };
    let out = match run(e, &line) {
        Ok((result, changed)) => {
            if changed {
                e.model_gen += 1;
            }
            format!("{{\"ok\":true,\"result\":{result},\"state\":{}}}", state(&mut e.session))
        }
        Err(msg) => format!("{{\"ok\":false,\"error\":{},\"state\":{}}}", js(&msg), state(&mut e.session)),
    };
    buf(OK, out.into_bytes())
}

/// The parts whose damaged text (invalid UTF-8) was replaced by U+FFFD while the workbook was read: UTF-8 lines, empty for a
/// sound file (gate SEC2 round 2: the component shows a recovery notice).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_replaced_text(h: *mut UoSheetEditor) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, e.session.replaced_text_parts().join("\n").into_bytes())
}

/// The `.xlsx` of the session (the surgical save; status 13 + the message on failure).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_save(h: *mut UoSheetEditor) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    match e.session.save() {
        Ok(b) => buf(OK, b),
        Err(x) => buf(SAVE, x.to_string().into_bytes()),
    }
}

/// The accent colour (CSS, UTF-8) of the selection and the headers.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` a UTF-8 text of `uo_alloc_bytes`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_set_accent(h: *mut UoSheetEditor, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: as documented.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    match String::from_utf8(bytes) {
        Ok(t) => {
            e.accent = t;
            OK
        }
        Err(_) => BAD_ARG,
    }
}

/// The viewer shows the current model: rebuilt after a change (the cell measurement table and the grown extents are kept; a new
/// stream generation, so the shell's decoder starts its tables over; the drawings' rules re-applied; a drag preview re-applied),
/// the sheet activated with the shell's metric families.
fn sync_viewer(e: &mut UoSheetEditor, vi: usize) -> Result<usize, i32> {
    let rebuilt = e.viewer_gen != e.model_gen;
    if rebuilt {
        let measure = std::mem::replace(&mut e.viewer.measure, MeasureTable::new());
        let extents = std::mem::take(&mut e.viewer.extents);
        e.stream_gen = e.stream_gen.wrapping_add(1).max(1);
        e.viewer = Viewer::new(&e.session.book, e.stream_gen, e.clock);
        e.viewer.measure = measure;
        // the extents grown by `debugGridEdges`/`renderRegionToCanvas` stay for the life of the view (the TS view keeps them)
        e.viewer.extents = extents;
        if e.rules != 0 {
            e.viewer.set_rules(rules_of(e.rules));
        }
        e.pending.clear();
        e.viewer_gen = e.model_gen;
    }
    let si = e.session.views.get(vi).map(|v| v.sheet).ok_or(NO_SHEET)?;
    match e.viewer.activate(&mut e.session.book, si, &e.metrics) {
        Ok(()) => {
            // a header-edge drag in progress survives a rebuild of the viewer
            if let Some(p) = e.session.preview().filter(|p| rebuilt && p.view == vi) {
                e.viewer.preview_size(p.cols, p.index, p.px);
            }
            Ok(si)
        }
        Err(ViewError::NeedMeasures) => Err(NEED),
        Err(_) => Err(NO_SHEET),
    }
}

/// One frame of view `sheet` (the session's sheet index): the message bytes (status 0) or [`NEED`] (answer through
/// `uo_sheet_edit_needs`/`uo_sheet_edit_font`/`uo_sheet_edit_provide` — and the drawings' `uo_sheet_edit_dml_needs` /
/// `uo_sheet_edit_dml_answer` — and call again). The selection is six scalars `col, row, c1, r1, c2, r2` (1-based; `uo_sheet_viewport`
/// takes a pointer to them, which the module never releases: no allocation here); `flags` bit 0 = capture; `edit_col`/`edit_row`
/// the cell under the editor (0 = none).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn uo_sheet_edit_viewport(
    h: *mut UoSheetEditor,
    sheet: u32,
    width: f64,
    height: f64,
    dpr: f64,
    scroll_x: f64,
    scroll_y: f64,
    zoom: f64,
    col: u32,
    row: u32,
    c1: u32,
    r1: u32,
    c2: u32,
    r2: u32,
    flags: u32,
    edit_col: u32,
    edit_row: u32,
) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let selection = [col, row, c1, r1, c2, r2];
    let si = match sync_viewer(e, sheet as usize) {
        Ok(si) => si,
        Err(code) => return buf(code, Vec::new()),
    };
    // the spill range of the selection's formula, from the engine
    let spill = e.session.book.engine.as_ref().and_then(|eng| {
        let ix = uo_calc::SheetIx(si as u32);
        let (r0, c0) = (selection[1].checked_sub(1)?, selection[0].checked_sub(1)?);
        let anchor = if eng.has_formula(ix, r0, c0) { (ix, r0, c0) } else { eng.owner(ix, r0, c0)? };
        let a = eng.spill_of(anchor.0, anchor.1, anchor.2)?;
        Some([a.c1 + 1, a.r1 + 1, a.c2 + 1, a.r2 + 1])
    });
    let p = ViewParams {
        req: ViewportRequest { sheet: si as u32, width, height, dpr, scroll_x, scroll_y, zoom, selection },
        accent: e.accent.clone(),
        capture: flags & 1 != 0,
        editing: (edit_col > 0 && edit_row > 0).then_some((edit_col, edit_row)),
        spill,
        mirrored: false,
    };
    let mut out = Vec::new();
    match e.viewer.emit(&e.session.book, &p, &e.metrics, &mut out) {
        Ok(()) => buf(OK, out),
        Err(ViewError::NeedMeasures) => {
            e.pending = e.viewer.dml_needs();
            buf(NEED, Vec::new())
        }
        Err(ViewError::NoSheet) => buf(NO_SHEET, Vec::new()),
        Err(ViewError::Encode(_)) => buf(ENCODE, Vec::new()),
    }
}

/// The extent of view `sheet` at zoom 1: `width f64, height f64` (activates it first; status [`NEED`] as the viewport).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_extent(h: *mut UoSheetEditor, sheet: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    if let Err(code) = sync_viewer(e, sheet as usize) {
        return buf(code, Vec::new());
    }
    let Some((w, hh)) = e.viewer.extent() else { return buf(NO_SHEET, Vec::new()) };
    let mut o = Out::default();
    o.f64(w).f64(hh);
    buf(OK, o.0)
}

/// The column and row edges of view `sheet` at `zoom` (the shell's `recalcGrid`: the layout of `uo_sheet_edges`), the extents grown to
/// `min_cols` × `min_rows`; status [`NEED`] while the activation measures.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_edges(
    h: *mut UoSheetEditor,
    sheet: u32,
    zoom: f64,
    min_cols: u32,
    min_rows: u32,
    which: u32,
) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    if let Err(code) = sync_viewer(e, sheet as usize) {
        return buf(code, Vec::new());
    }
    edges_out(&mut e.viewer, zoom, min_cols, min_rows, which).map_or_else(|| buf(NO_SHEET, Vec::new()), |b| buf(OK, b))
}

/// `renderRegionToCanvas(sheet, canvas, n_cols, n_rows)`: `w f64, h f64` then one message of the list stream (status 0), or [`NEED`]
/// as a viewport.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_region(h: *mut UoSheetEditor, sheet: u32, n_cols: u32, n_rows: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let si = match sync_viewer(e, sheet as usize) {
        Ok(si) => si,
        Err(code) => return buf(code, Vec::new()),
    };
    let p = region_params(si as u32, &e.accent);
    let mut out = vec![0u8; 16];
    match e.viewer.emit_region(&e.session.book, &p, n_cols, n_rows, &e.metrics, &mut out) {
        Ok((w, hh)) => {
            out[..8].copy_from_slice(&w.to_le_bytes());
            out[8..16].copy_from_slice(&hh.to_le_bytes());
            buf(OK, out)
        }
        Err(ViewError::NeedMeasures) => {
            e.pending = e.viewer.dml_needs();
            buf(NEED, Vec::new())
        }
        Err(ViewError::NoSheet) => buf(NO_SHEET, Vec::new()),
        Err(ViewError::Encode(_)) => buf(ENCODE, Vec::new()),
    }
}

/// What the shell must measure for the viewer (after a [`NEED`]); the layout of `uo_sheet_needs`.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_needs(h: *mut UoSheetEditor) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, needs_out(&mut e.viewer.measure))
}

/// A font of the viewer's measurement table; the layout of `uo_sheet_font`.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_font(h: *mut UoSheetEditor, id: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    font_out(&e.viewer.measure, id).map_or_else(|| buf(BAD_ARG, Vec::new()), |b| buf(OK, b))
}

/// The shell's answers for the viewer (the layout of `uo_sheet_provide`). 0 ok, 5 malformed.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` from `uo_alloc_bytes`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_provide(h: *mut UoSheetEditor, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: as documented.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    if provide_in(&mut e.viewer.measure, &bytes) { OK } else { BAD_ARG }
}

/// What the SESSION's measurement table needs (the row fit of wrapped text and `debugCellDisplays`, after a state with `fit: true`
/// or a `{"$need":1}` answer); the layout of `uo_sheet_needs`. The shell answers with `uo_sheet_edit_fit_provide` and sends
/// `refit` (or asks again).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_fit_needs(h: *mut UoSheetEditor) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, needs_out(&mut e.session.measure))
}

/// A font of the session's measurement table; the layout of `uo_sheet_font`.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_fit_font(h: *mut UoSheetEditor, id: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    font_out(&e.session.measure, id).map_or_else(|| buf(BAD_ARG, Vec::new()), |b| buf(OK, b))
}

/// The shell's answers into the session's measurement table (the layout of `uo_sheet_provide`). 0 ok, 5 malformed.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` from `uo_alloc_bytes`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_fit_provide(h: *mut UoSheetEditor, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: as documented.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    if provide_in(&mut e.session.measure, &bytes) { OK } else { BAD_ARG }
}

/// The drawings' measurement requests of the last [`NEED`] frame (the layout of `uo_sheet_dml_needs`).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_dml_needs(h: *mut UoSheetEditor) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, dml_needs_out(&e.viewer, &e.pending))
}

/// The shell's answers to [`uo_sheet_edit_dml_needs`] (the layout of `uo_sheet_dml_answer`). 0 ok, 5 malformed.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` a consumed `uo_alloc_bytes` buffer of `f64`s.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_dml_answer(h: *mut UoSheetEditor, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: as documented.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    let pending = std::mem::take(&mut e.pending);
    if dml_answer_in(&mut e.viewer, &pending, &bytes) { OK } else { BAD_ARG }
}

/// A picture of the list (the layout of `uo_sheet_media`).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_media(h: *mut UoSheetEditor, index: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    media_out(&e.viewer, index).map_or_else(|| buf(NO_SHEET, Vec::new()), |b| buf(OK, b))
}

/// Whether bitmap `handle` of the stream is a metafile/PICT/TIFF recipe (1) or RGBA (0).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_is_recipe(h: *mut UoSheetEditor, handle: u32) -> i32 {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    i32::from(e.viewer.resources().is_recipe(handle))
}

/// A picture finished decoding (0 x 0: it failed): its natural size for the drawings' table.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_set_image_size(h: *mut UoSheetEditor, media: u32, w: f64, hh: f64) -> i32 {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    e.viewer.dml_table().set_image_size(uo_dml_render::MediaId(media), w, hh);
    OK
}

/// The font names of the workbook's styles (UTF-8 lines; `uo_sheet_font_names`).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_font_names(h: *mut UoSheetEditor) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, font_names_out(&e.session.book))
}

/// The shell's metric family of font names (`name` TAB `metric` lines; `uo_sheet_set_metrics`): the viewer is rebuilt with them.
/// 0 ok, 5 not UTF-8.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` from `uo_alloc_bytes`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_set_metrics(h: *mut UoSheetEditor, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: as documented.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    match ShellEnv::parse(bytes) {
        Some(m) => {
            e.metrics = m;
            e.model_gen += 1;
            OK
        }
        None => BAD_ARG,
    }
}

/// The drawings' rules (`uo_sheet_set_rules`: bit 0 = the frozen TS's), kept for every rebuilt viewer. 0 ok, 11 null handle.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_set_rules(h: *mut UoSheetEditor, flags: u32) -> i32 {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return NULL_HANDLE };
    e.rules = flags;
    e.viewer.set_rules(rules_of(flags));
    e.pending.clear();
    OK
}

/// The RGBA bytes of a bitmap handle of the stream.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_edit_bitmap(h: *mut UoSheetEditor, handle: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(e) = (unsafe { ed(h) }) else { return buf(NULL_HANDLE, Vec::new()) };
    match e.viewer.bitmap(handle) {
        Some(b) => buf(OK, b.to_vec()),
        None => buf(BAD_ARG, Vec::new()),
    }
}

/// Live bytes of the module's allocator (memory gates; the `count` feature; `global_stats().1`, the LIVE counter).
#[cfg(feature = "count")]
#[unsafe(no_mangle)]
pub extern "C" fn uo_sheet_edit_live_bytes() -> u64 {
    uo_alloc::global_stats().1
}

fn sort_refusal(why: SortRefusal) -> &'static str {
    match why {
        SortRefusal::NoSheet => "noSheet",
        SortRefusal::Empty => "empty",
        SortRefusal::Merge => "merge",
        SortRefusal::Array => "array",
        SortRefusal::Table => "table",
        SortRefusal::Object => "object",
        SortRefusal::Hidden => "hidden",
    }
}

fn sheet_state(st: SheetState) -> &'static str {
    match st {
        SheetState::Visible => "visible",
        SheetState::Hidden => "hidden",
        SheetState::VeryHidden => "veryHidden",
    }
}

/// A sheet tab command: `"ok"` and changed, or the refusal (unchanged); a package that cannot be rebuilt throws.
fn tab_result(r: Result<(), TabRefusal>) -> Result<(String, bool), String> {
    match r {
        Ok(()) => Ok((js("ok"), true)),
        Err(TabRefusal::Failed(e)) => Err(e),
        Err(why) => Ok((
            js(match why {
                TabRefusal::NoSheet => "noSheet",
                TabRefusal::BadName => "badName",
                TabRefusal::Taken => "taken",
                TabRefusal::LastVisible => "lastVisible",
                TabRefusal::Pivot => "pivot",
                TabRefusal::Protected => "protected",
                TabRefusal::Failed(_) => "error",
            }),
            false,
        )),
    }
}

/// A sort or filter result: the JSON and changed, or the refusal (as a string, unchanged).
fn sort_result(r: Result<String, SortRefusal>) -> (String, bool) {
    match r {
        Ok(j) => (j, true),
        Err(why) => (js(sort_refusal(why)), false),
    }
}

fn paste_result(r: Result<bool, PasteRefusal>) -> (String, bool) {
    match r {
        Ok(changed) => (js(if changed { "ok" } else { "same" }), changed),
        Err(why) => (js(why.name()), false),
    }
}

fn protect_result(r: Result<bool, ProtectRefusal>) -> (String, bool) {
    match r {
        Ok(changed) => (js(if changed { "ok" } else { "same" }), changed),
        Err(why) => (js(why.code()), false),
    }
}

/// What an op does to a protected sheet ([`Session::protection_refusal`]); `None`: it changes nothing a protection
/// guards (reads, selection, view, page setup, sheets, names, undo).
fn protected_act(s: &Session, op: &str, args: &[&str]) -> Option<Act> {
    let sel = s.selection();
    let cell = |c: u32, r: u32| Rect { c1: c, r1: r, c2: c, r2: r };
    let at = |i: usize| -> Option<Rect> { Some(cell(u(args.get(i))?, u(args.get(i + 1))?)) };
    let a0 = args.first().copied().unwrap_or("");
    Some(match op {
        "enter" | "insert_function" => Act::Content(cell(sel.col, sel.row)),
        "set_cell" | "begin_edit" => Act::Content(at(0)?),
        "delete" | "fill_down" | "fill_right" | "cut" => Act::Content(sel.range),
        "paste" => Act::Content(s.paste_rect(args.get(1).map(|t| t.encode_utf16().collect::<Vec<u16>>()).as_deref(), false)),
        "paste_special" if a0 == "columnWidths" => Act::FormatColumns,
        "paste_special" => Act::Content(s.paste_rect(None, args.get(2).is_some_and(|f| f.as_bytes().get(1) == Some(&b'1')))),
        "paste_link" => Act::Content(s.paste_rect(None, false)),
        "auto_fill" => Act::Content(rect_arg(args.first())?),
        "auto_fill_down" => Act::Content(s.auto_fill_down_target()?),
        "replace" => Act::Content(cell(sel.col, sel.row)),
        "autosum" => {
            // one cell: its editor; a range: the totals in the row under it
            let r = sel.range;
            if r.c1 == r.c2 && r.r1 == r.r2 {
                Act::Content(cell(sel.col, sel.row))
            } else {
                let below = (r.r2 + 1).min(1_048_576);
                Act::Content(Rect { r1: below, r2: below, ..r })
            }
        }
        "clear" if a0 == "formats" => Act::FormatCells,
        "clear" if a0 == "all" => {
            if s.protection_refusal(Act::FormatCells).is_some() {
                Act::FormatCells
            } else {
                Act::Content(sel.range)
            }
        }
        "clear" => Act::Content(sel.range),
        "format" | "font" | "fill" | "align" if args.iter().any(|a| a.starts_with("locked=") || a.starts_with("hidden=")) => Act::Never,
        "format" | "font" | "fill" | "align" | "numfmt" | "decimals" | "border" | "border_edges" => Act::FormatCells,
        "painter_apply" => Act::Paint,
        "merge" | "unmerge" | "set_validation" | "clear_validation" | "remove_duplicates" | "toggle_filter" | "insert_cells"
        | "delete_cells" => Act::Never,
        "insert_lines" if a0 == "cols" => Act::InsertColumns,
        "insert_lines" => Act::InsertRows,
        "delete_lines" if a0 == "cols" => Act::DeleteColumns(sel.range),
        "delete_lines" => Act::DeleteRows(sel.range),
        "col_width" | "autofit_cols" => Act::FormatColumns,
        "row_height" | "autofit_rows" => Act::FormatRows,
        "hide" | "unhide" | "resize_drag" if a0 == "cols" || a0 == "col" => Act::FormatColumns,
        "hide" | "unhide" | "resize_drag" => Act::FormatRows,
        "set_hyperlink" | "clear_hyperlinks" => Act::Hyperlinks(sel.range),
        "sort" => Act::Sort(rect_arg(args.get(2)).unwrap_or_else(|| s.current_region())),
        "sort_filter" => Act::Sort(s.auto_filter_range()?),
        "set_filter" | "set_filter_except" | "clear_filters" | "reapply_filter" => Act::AutoFilter,
        _ => return None,
    })
}

fn link_result(r: Result<bool, LinkRefusal>) -> (String, bool) {
    match r {
        Ok(changed) => (js(if changed { "ok" } else { "same" }), changed),
        Err(why) => (js(why.code()), false),
    }
}

fn name_result(r: Result<bool, NameRefusal>) -> (String, bool) {
    match r {
        Ok(changed) => (js(if changed { "ok" } else { "same" }), changed),
        Err(why) => (js(why.code()), false),
    }
}

fn page_setup_result(r: Result<bool, PageSetupRefusal>) -> (String, bool) {
    match r {
        Ok(changed) => (js(if changed { "ok" } else { "same" }), changed),
        Err(why) => (js(why.code()), false),
    }
}

/// `{"paper":n|null,"landscape":b,"scale":n,"fit":[w,h]|null,"firstPage":n|null,"overThenDown":b,"blackAndWhite":b,
/// "draft":b,"margins":[6 inches]|null,"centerH":b,"centerV":b,"gridlines":b,"headings":b,"header":[l,c,r],
/// "footer":[l,c,r],"scaleWithDoc":b,"alignWithMargins":b,"printArea":s,"titleRows":s,"titleCols":s}`
fn page_setup_json(p: &PageSetup) -> String {
    let opt = |v: Option<u32>| v.map_or("null".to_owned(), |n| n.to_string());
    let three = |a: &[String; 3]| format!("[{},{},{}]", js(&a[0]), js(&a[1]), js(&a[2]));
    let margins = p.margins.map_or("null".to_owned(), |m| {
        let parts: Vec<String> = m.iter().map(|v| num(*v)).collect();
        format!("[{}]", parts.join(","))
    });
    format!(
        "{{\"paper\":{},\"landscape\":{},\"scale\":{},\"fit\":{},\"firstPage\":{},\"overThenDown\":{},\"blackAndWhite\":{},\"draft\":{},\"margins\":{margins},\"centerH\":{},\"centerV\":{},\"gridlines\":{},\"headings\":{},\"header\":{},\"footer\":{},\"scaleWithDoc\":{},\"alignWithMargins\":{},\"printArea\":{},\"titleRows\":{},\"titleCols\":{}}}",
        opt(p.paper),
        p.landscape,
        p.scale,
        p.fit.map_or("null".to_owned(), |(w, h)| format!("[{w},{h}]")),
        opt(p.first_page),
        p.over_then_down,
        p.black_and_white,
        p.draft,
        p.center_h,
        p.center_v,
        p.gridlines,
        p.headings,
        three(&p.header),
        three(&p.footer),
        p.scale_with_doc,
        p.align_with_margins,
        js(&p.print_area),
        js(&p.title_rows),
        js(&p.title_cols)
    )
}

fn validation_result(r: Result<bool, ValidationRefusal>) -> (String, bool) {
    match r {
        Ok(changed) => (js(if changed { "ok" } else { "same" }), changed),
        Err(why) => (js(why.code()), false),
    }
}

fn validation_state_json(st: &ValidationState) -> String {
    let rule = st.rule.as_ref().map_or("null".to_owned(), |r| {
        format!(
            "{{\"kind\":{},\"operator\":{},\"source1\":{},\"source2\":{},\"ignoreBlank\":{},\"dropdown\":{},\"showInput\":{},\"promptTitle\":{},\"prompt\":{},\"showError\":{},\"errorStyle\":{},\"errorTitle\":{},\"error\":{}}}",
            js(&r.kind),
            js(&r.operator),
            js(&r.source1),
            js(&r.source2),
            r.ignore_blank,
            r.dropdown,
            r.show_input,
            js(&r.prompt_title),
            js(&r.prompt),
            r.show_error,
            js(&r.error_style),
            js(&r.error_title),
            js(&r.error)
        )
    });
    format!("{{\"rule\":{rule},\"mixed\":{},\"partial\":{},\"locked\":{}}}", st.mixed, st.partial, st.locked)
}

fn fill_result(r: Result<(), FillRefusal>) -> (String, bool) {
    match r {
        Ok(()) => (js("ok"), true),
        Err(why) => (
            js(match why {
                FillRefusal::NoSheet => "noSheet",
                FillRefusal::Shape => "shape",
                FillRefusal::Merge => "merge",
                FillRefusal::Array => "array",
            }),
            false,
        ),
    }
}

/// `c1,r1,c2,r2` (1-based) or `-`/absent.
fn rect_arg(a: Option<&&str>) -> Option<Rect> {
    let v: Vec<u32> = a?.split(',').filter_map(|x| x.trim_matches(' ').parse().ok()).collect();
    let [c1, r1, c2, r2] = v[..] else { return None };
    (c1 >= 1 && r1 >= 1 && c1 <= c2 && r1 <= r2 && c2 <= 16_384 && r2 <= 1_048_576).then_some(Rect { c1, r1, c2, r2 })
}

fn lines_refusal(why: LinesRefusal) -> &'static str {
    match why {
        LinesRefusal::NoSheet => "noSheet",
        LinesRefusal::OffSheet => "offSheet",
        LinesRefusal::Array => "array",
        LinesRefusal::Merge => "merge",
        LinesRefusal::Table => "table",
        LinesRefusal::Object => "object",
        LinesRefusal::Filter => "filter",
    }
}
