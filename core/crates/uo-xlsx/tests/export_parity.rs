//! Parity of the Sheet exporters (record `core/docs/modules/uo-xlsx.md` "Export (as built)") against the frozen TS,
//! captured by `js/capture-export.mjs`: CSV/TSV/Markdown/HTML/SpreadsheetML byte-exact (the UTF-8 digest), the ODS entry
//! by entry (names, order, decompressed bytes), the PDF after the canonicalization below (the same procedure as the
//! capture's `pdfCanon`). Declared class: a `.xls` through HTML/Markdown/PDF (the converter's reader refuses it; the
//! port reads it as `sheet-core`'s `openSpreadsheet` does for the other formats).
//!
//! Run: `cargo test -p uo-xlsx --features export,xls --test export_parity` (the big set, written by `capture-export.mjs
//! --big` under `core/target/sheet-cap`, with `UO_XLSX_BIG=1`, in release).
#![cfg(all(feature = "export", feature = "xls"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_numfmt::FormatLocale;
use uo_testkit::{Capture, Replay};
use uo_xlsx::book::{Book, ReadLimits};
use uo_xlsx::export::{self, CsvOptions, ExportError, ExportOptions, HtmlOptions, PdfFont, PdfOptions, SheetChoice};
use uo_xlsx::rules::SheetRules;

type Side = BTreeMap<(String, String), String>;

fn captures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/captures")
}

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn big_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/sheet-cap")
}

fn bytes_of(key: &str) -> Option<Vec<u8>> {
    let p = if let Some(f) = key.strip_prefix("samples/") {
        repo().join("sheet/samples").join(f)
    } else if let Some(f) = key.strip_prefix("wb/") {
        captures().join("workbooks").join(f)
    } else if let Some(f) = key.strip_prefix("traps/") {
        captures().join("workbooks/export").join(f)
    } else if key.starts_with("tests/") {
        return None; // the workbook is in the record (`wb`)
    } else {
        big_dir().join(format!("export-wb/x1-big-{}.xlsx", key.strip_prefix("gen/x1-big/")?))
    };
    std::fs::read(p).ok()
}

fn gunzip(path: &Path) -> Option<String> {
    let b = std::fs::read(path).ok()?;
    let raw = uo_opc::flate::inflate_raw(&b[10..b.len() - 8], None, 1 << 31).unwrap();
    Some(String::from_utf8(raw).unwrap())
}

fn sidecar(path: &Path) -> Side {
    let mut out = Side::new();
    let Some(text) = gunzip(path) else { return out };
    for line in text.lines() {
        let mut it = line.splitn(3, '\t');
        if let (Some(k), Some(f), Some(t)) = (it.next(), it.next(), it.next()) {
            out.insert((k.to_owned(), f.to_owned()), t.to_owned());
        }
    }
    out
}

fn hex(b: &[u8]) -> String {
    uo_testkit::stream::hex(b)
}

fn dig(b: &[u8]) -> String {
    format!("{}:{}", b.len(), &hex(&uo_testkit::sha256::sha256(b))[..32])
}

// ───────────────────────────── canonical forms ─────────────────────────────

/// `odsCanon`: `name\tsize\tsha256[0..32]` of every entry, in order.
fn ods_canon(zip: &[u8]) -> String {
    let entries = uo_opc::zip::read(zip, 100).unwrap();
    let mut lines = Vec::new();
    for e in &entries {
        let raw = e.compressed(zip);
        let data = if e.method == 0 { raw.to_vec() } else { uo_opc::flate::inflate_raw(raw, Some(e.size), 1 << 31).unwrap() };
        lines.push(format!("{}\t{}\t{}", e.name, data.len(), &hex(&uo_testkit::sha256::sha256(&data))[..32]));
    }
    lines.join("\n")
}

fn ods_content(zip: &[u8]) -> String {
    let entries = uo_opc::zip::read(zip, 100).unwrap();
    let e = entries.iter().find(|e| e.name == "content.xml").unwrap();
    String::from_utf8(uo_opc::flate::inflate_raw(e.compressed(zip), Some(e.size), 1 << 31).unwrap()).unwrap()
}

fn find(h: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    h.get(from..)?.windows(needle.len()).position(|w| w == needle).map(|i| i + from)
}

fn int_at(h: &[u8], at: usize) -> usize {
    let mut n = 0usize;
    for &b in h.get(at..).unwrap_or(&[]).iter().take_while(|b| b.is_ascii_digit()) {
        n = n * 10 + usize::from(b - b'0');
    }
    n
}

fn latin1(b: &[u8]) -> String {
    b.iter().map(|&x| char::from(x)).collect()
}

/// JS `\s` over a latin1 string.
fn is_js_space(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}')
}

fn collapse(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut sp = false;
    for c in s.chars() {
        if is_js_space(c) {
            if !sp {
                out.push(' ');
            }
            sp = true;
        } else {
            out.push(c);
            sp = false;
        }
    }
    out
}

/// The `(\d+) 0 R` references of a text, as `(start, end, number)`.
fn refs(s: &str) -> Vec<(usize, usize, usize)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() && (i == 0 || !b[i - 1].is_ascii_digit()) {
            let mut j = i;
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            if b.get(j..j + 4) == Some(b" 0 R") {
                out.push((i, j + 4, s[i..j].parse::<usize>().unwrap()));
                i = j + 4;
                continue;
            }
            i = j;
        } else {
            i += 1;
        }
    }
    out
}

/// Removes the first ` /Length <digits>` (not `/Length1`).
fn drop_length(s: &str) -> String {
    let mut from = 0;
    while let Some(k) = s[from..].find(" /Length ") {
        let at = from + k;
        let digits = s[at + 9..].bytes().take_while(u8::is_ascii_digit).count();
        if digits > 0 {
            return format!("{}{}", &s[..at], &s[at + 9 + digits..]);
        }
        from = at + 1;
    }
    s.to_owned()
}

struct Obj {
    text: String,
    payload: Option<Vec<u8>>,
    font: bool,
}

/// `pdfCanon` of the capture script.
fn canon_pdf(b: &[u8]) -> String {
    let sx = b.windows(10).rposition(|w| w == b"startxref\n").unwrap();
    let xref = int_at(b, sx + 10);
    assert!(b[xref..].starts_with(b"xref\n0 "), "no xref");
    let count = int_at(b, xref + 7);
    let mut p = find(b, b"\n", xref + 7).unwrap() + 1;
    let mut offsets = Vec::with_capacity(count);
    for _ in 0..count {
        offsets.push(int_at(b, p));
        p += 20;
    }
    let root = int_at(b, find(b, b"/Root ", p).unwrap() + 6);
    let mut objs: BTreeMap<usize, Obj> = BTreeMap::new();
    for (n, &off) in offsets.iter().enumerate().skip(1) {
        let head = format!("{n} 0 obj\n");
        assert!(b[off..].starts_with(head.as_bytes()), "object {n}");
        let start = off + head.len();
        let si = find(b, b">>\nstream\n", start);
        let ei = find(b, b"\nendobj\n", start).unwrap();
        match si {
            Some(si) if si < ei => {
                let dict = latin1(&b[start..si + 2]);
                let len_text = match dict.find("/Length1 ") {
                    Some(k) => {
                        let d = dict[k + 9..].bytes().take_while(u8::is_ascii_digit).count();
                        format!("{}{}", &dict[..k], &dict[k + 9 + d..])
                    }
                    None => dict.clone(),
                };
                let len = int_at(len_text.as_bytes(), len_text.find("/Length ").unwrap() + 8);
                let data_start = si + 10;
                let mut payload = b[data_start..data_start + len].to_vec();
                if dict.contains("/Filter /FlateDecode") {
                    payload = uo_opc::flate::inflate_zlib(&payload, None, 1 << 31).unwrap();
                }
                let dict = collapse(&drop_length(&dict.replacen(" /Filter /FlateDecode", "", 1)));
                let font = dict.contains("/Length1");
                objs.insert(n, Obj { text: dict, payload: Some(payload), font });
            }
            _ => {
                objs.insert(n, Obj { text: collapse(&latin1(&b[start..ei])), payload: None, font: false });
            }
        }
    }
    let mut order: BTreeMap<usize, usize> = BTreeMap::new();
    order.insert(root, 1);
    let mut queue = vec![root];
    let mut k = 0;
    while k < queue.len() {
        let o = &objs[&queue[k]];
        for (_, _, r) in refs(&o.text) {
            if !order.contains_key(&r) {
                order.insert(r, order.len() + 1);
                queue.push(r);
            }
        }
        k += 1;
    }
    let mut lines = Vec::new();
    for n in &queue {
        let o = &objs[n];
        let mut text = String::new();
        let mut last = 0;
        for (s, e, r) in refs(&o.text) {
            text.push_str(&o.text[last..s]);
            text.push_str(&format!("#{}", order[&r]));
            last = e;
        }
        text.push_str(&o.text[last..]);
        let mut line = format!("#{} {text}", order[n]);
        if let Some(p) = &o.payload {
            line.push_str(&format!(" stream {}:{}", p.len(), &hex(&uo_testkit::sha256::sha256(p))[..16]));
            if !o.font {
                line.push(' ');
                for &c in p {
                    match c {
                        b'\\' => line.push_str("\\\\"),
                        b'\n' => line.push_str("\\n"),
                        _ => line.push(char::from(c)),
                    }
                }
            }
        }
        lines.push(line);
    }
    lines.push(format!("unreachable {}", count - 1 - queue.len()));
    lines.join("\n")
}

// ───────────────────────────── the replay ─────────────────────────────

fn en_locale() -> FormatLocale {
    let s = |a: &[&str]| a.iter().map(|x| (*x).to_owned()).collect::<Vec<_>>();
    FormatLocale {
        decimal: ".".into(),
        group: ",".into(),
        months_short: s(&["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]).try_into().unwrap(),
        months_long: s(&[
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
        ])
        .try_into()
        .unwrap(),
        days_short: s(&["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).try_into().unwrap(),
        days_long: s(&["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]).try_into().unwrap(),
        ampm: ["AM".into(), "PM".into()],
        builtins: vec![(14, "m/d/yyyy".into()), (22, "m/d/yyyy h:mm".into())],
        sys_date: None,
        sys_time: None,
    }
}

fn font(rel: &str, bold: bool, italic: bool, name: Option<&str>) -> PdfFont {
    let bytes: Arc<[u8]> = std::fs::read(repo().join(rel)).unwrap().into();
    PdfFont { bytes, bold, italic, name: name.map(str::to_owned) }
}

struct Fonts {
    four: Vec<PdfFont>,
    one: Vec<PdfFont>,
}

fn fonts() -> Fonts {
    Fonts {
        four: vec![
            font("shared/fonts/files/carlito-regular.ttf", false, false, None),
            font("shared/fonts/files/carlito-bold.ttf", true, false, None),
            font("shared/fonts/files/carlito-italic.ttf", false, true, None),
            font("shared/fonts/files/carlito-bolditalic.ttf", true, true, Some("Carlito Bold Italic")),
        ],
        one: vec![font("sheet/packages/sheet/demo/fonts/liberationsans-regular.ttf", false, false, Some("Liberation Sans"))],
    }
}

/// The converter's grid: the pagination the TS replays (the Excel print layout has its own oracle, `excel_print.rs`); the
/// characters the fonts lack on CID 0, as the TS wrote them (`frozen_notdef`).
fn conv() -> PdfOptions {
    PdfOptions { pagination: export::Pagination::Converter, frozen_notdef: true, ..PdfOptions::default() }
}

fn err_class(e: &ExportError) -> String {
    match e {
        ExportError::Read(_) | ExportError::Xls(_) => "err:read",
        ExportError::NoSheets => "err:nosheets",
        ExportError::SheetIndex { .. } => "err:index",
        ExportError::SheetName(_) => "err:name",
        ExportError::NoPart(_) => "err:nopart",
        ExportError::BadReference(_) => "err:ref",
        ExportError::NoFonts => "err:nofont",
        ExportError::Font(_) => "err:font",
        ExportError::Limit(_) => "err:limit",
        ExportError::Pdf(_) => "err:pdf",
        ExportError::Zip(_) => "err:zip",
    }
    .to_owned()
}

enum Out {
    Text(String),
    Ods(Vec<u8>),
    Pdf(Vec<u8>),
}

/// Runs the export a facet names: `(digest, diagnostic text)`.
fn run(book: &mut Book, facet: &str, f: &Fonts) -> Option<Result<Out, ExportError>> {
    let mut parts = facet.split('.');
    let fam = parts.next()?;
    let var = parts.next();
    let mut base = ExportOptions::default();
    match var {
        Some("en") => base.locale = Some(en_locale()),
        Some(v) if v.starts_with('s') && v[1..].parse::<u32>().is_ok() => {
            base.sheet = SheetChoice::Index(f64::from(v[1..].parse::<u32>().unwrap()));
        }
        _ => {}
    }
    Some(match (fam, var) {
        ("sheets", _) => return None,
        ("csv", Some("comma")) => export::to_csv(book, &CsvOptions { base, delimiter: Some(",".into()) }).map(Out::Text),
        ("csv", _) => export::to_csv(book, &CsvOptions { base, delimiter: None }).map(Out::Text),
        ("tsv", _) => export::to_tsv(book, &base).map(Out::Text),
        ("ods", _) => export::to_ods(book, &base).map(Out::Ods),
        ("xml", _) => export::to_xml2003(book, &base).map(Out::Text),
        ("html", Some("full")) => export::to_html(book, &HtmlOptions { base, full_document: true }).map(Out::Text),
        ("html", _) => export::to_html(book, &HtmlOptions { base, full_document: false }).map(Out::Text),
        ("md", _) => export::to_markdown(book, &base).map(Out::Text),
        ("pdf", Some("one")) => {
            base.sheet = SheetChoice::Index(0.0);
            export::to_pdf(book, &PdfOptions { base, fonts: f.one.clone(), margin_pt: Some(18.0), ..conv() }).map(Out::Pdf)
        }
        ("pdf", _) => export::to_pdf(book, &PdfOptions { base, fonts: f.four.clone(), margin_pt: None, ..conv() }).map(Out::Pdf),
        ("err", Some("name")) => {
            base.sheet = SheetChoice::Name("no such sheet".into());
            export::to_csv(book, &CsvOptions { base, delimiter: None }).map(Out::Text)
        }
        ("err", Some("index")) => {
            base.sheet = SheetChoice::Index(99.0);
            export::to_ods(book, &base).map(Out::Ods)
        }
        ("err", Some("nofont")) => export::to_pdf(book, &PdfOptions { base, fonts: Vec::new(), margin_pt: None, ..conv() }).map(Out::Pdf),
        _ => panic!("unknown facet {facet}"),
    })
}

/// Shows where a text differs from the sidecar's (JSON texts on both sides).
fn explain(side: &Side, key: &str, facet: &str, ours: &str) {
    let ours = uo_jsnum::json::string(ours);
    if let Some(want) = side.get(&(key.to_owned(), facet.to_owned())) {
        let at = ours.bytes().zip(want.bytes()).position(|(a, b)| a != b).unwrap_or(ours.len().min(want.len()));
        let from = at.saturating_sub(80);
        let cut = |s: &str| s.get(from..(at + 160).min(s.len())).unwrap_or("").to_owned();
        eprintln!("{key} {facet} differs at byte {at}:\n  ts:   ...{}\n  rust: ...{}", cut(want), cut(&ours));
    }
}

// ───────────────────────────── the TS test suite's calls (capture source 4) ─────────────────────────────

/// A JSON value of the recorded options.
#[derive(Debug, Clone, PartialEq)]
enum Json {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Json>),
    Obj(Vec<(String, Json)>),
}

impl Json {
    fn get(&self, k: &str) -> Option<&Json> {
        match self {
            Json::Obj(v) => v.iter().find(|(n, _)| n == k).map(|(_, x)| x),
            _ => None,
        }
    }
}

/// White space between JSON tokens.
fn is_ws(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\n' | b'\r')
}

/// The JSON the capture writes (`JSON.stringify` of the options): enough for objects, arrays, strings, numbers, literals.
fn parse_json(s: &[u8], i: &mut usize) -> Json {
    while is_ws(s[*i]) {
        *i += 1;
    }
    match s[*i] {
        b'{' | b'[' => {
            let obj = s[*i] == b'{';
            *i += 1;
            let (mut fields, mut items) = (Vec::new(), Vec::new());
            loop {
                while is_ws(s[*i]) || s[*i] == b',' {
                    *i += 1;
                }
                if s[*i] == b'}' || s[*i] == b']' {
                    *i += 1;
                    return if obj { Json::Obj(fields) } else { Json::Arr(items) };
                }
                if obj {
                    let Json::Str(k) = parse_json(s, i) else { panic!("json key") };
                    while s[*i] != b':' {
                        *i += 1;
                    }
                    *i += 1;
                    fields.push((k, parse_json(s, i)));
                } else {
                    items.push(parse_json(s, i));
                }
            }
        }
        b'"' => {
            *i += 1;
            let mut units: Vec<u16> = Vec::new();
            loop {
                match s[*i] {
                    b'"' => {
                        *i += 1;
                        return Json::Str(String::from_utf16_lossy(&units));
                    }
                    0x5C => {
                        let c = s[*i + 1];
                        *i += 2;
                        match c {
                            b'u' => {
                                units.push(u16::from_str_radix(std::str::from_utf8(&s[*i..*i + 4]).unwrap(), 16).unwrap());
                                *i += 4;
                            }
                            b'n' => units.push(10),
                            b'r' => units.push(13),
                            b't' => units.push(9),
                            b'b' => units.push(8),
                            b'f' => units.push(12),
                            other => units.push(u16::from(other)),
                        }
                    }
                    b => {
                        let len = match b {
                            0..0x80 => 1,
                            0xC0..0xE0 => 2,
                            0xE0..0xF0 => 3,
                            _ => 4,
                        };
                        units.extend(std::str::from_utf8(&s[*i..*i + len]).unwrap().encode_utf16());
                        *i += len;
                    }
                }
            }
        }
        b't' => {
            *i += 4;
            Json::Bool(true)
        }
        b'f' => {
            *i += 5;
            Json::Bool(false)
        }
        b'n' => {
            *i += 4;
            Json::Null
        }
        _ => {
            let start = *i;
            while *i < s.len() && matches!(s[*i], b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9') {
                *i += 1;
            }
            Json::Num(uo_jsnum::parse::parse_float(std::str::from_utf8(&s[start..*i]).unwrap()))
        }
    }
}

/// A recorded call of the TS test suite (`fn`, `opts`) on the opened workbook; the fonts by face on Liberation Sans.
fn run_call(book: &mut Book, func: &str, opts: &str) -> Result<Out, ExportError> {
    let o = parse_json(opts.as_bytes(), &mut 0);
    let mut base = ExportOptions::default();
    match o.get("sheet") {
        Some(Json::Num(n)) => base.sheet = SheetChoice::Index(*n),
        Some(Json::Str(s)) => base.sheet = SheetChoice::Name(s.clone()),
        _ => {}
    }
    let delimiter = match o.get("delimiter") {
        Some(Json::Str(s)) => Some(s.clone()),
        _ => None,
    };
    match func {
        "xlsxToCsv" => export::to_csv(book, &CsvOptions { base, delimiter }).map(Out::Text),
        "xlsxToTsv" => export::to_tsv(book, &base).map(Out::Text),
        "xlsxToOds" => export::to_ods(book, &base).map(Out::Ods),
        "xlsxToXml2003" => export::to_xml2003(book, &base).map(Out::Text),
        "xlsxToHtml" => {
            let full_document = o.get("fullDocument") == Some(&Json::Bool(true));
            export::to_html(book, &HtmlOptions { base, full_document }).map(Out::Text)
        }
        "xlsxToMarkdown" => export::to_markdown(book, &base).map(Out::Text),
        "xlsxToPdf" => {
            let mut fonts = Vec::new();
            if let Some(Json::Arr(list)) = o.get("fonts") {
                for f in list {
                    let (b, it) = (f.get("bold") == Some(&Json::Bool(true)), f.get("italic") == Some(&Json::Bool(true)));
                    let face = match (b, it) {
                        (false, false) => "regular",
                        (true, false) => "bold",
                        (false, true) => "italic",
                        (true, true) => "bolditalic",
                    };
                    let name = match f.get("name") {
                        Some(Json::Str(n)) => Some(n.as_str()),
                        _ => None,
                    };
                    fonts.push(font(&format!("sheet/packages/sheet/demo/fonts/liberationsans-{face}.ttf"), b, it, name));
                }
            }
            let margin_pt = match o.get("marginPt") {
                Some(Json::Num(m)) => Some(*m),
                _ => None,
            };
            export::to_pdf(book, &PdfOptions { base, fonts, margin_pt, ..conv() }).map(Out::Pdf)
        }
        _ => panic!("unknown call {func}"),
    }
}

const XLS_CLASS: &str = "a .xls through HTML/Markdown/PDF: the converter's reader refuses it, the port reads it as openSpreadsheet";

fn replay(cap_path: &Path, big: bool) -> (usize, uo_testkit::Report) {
    let cap = Capture::read(cap_path).unwrap();
    let side = sidecar(&cap_path.with_extension("side.gz"));
    let f = fonts();
    let mut rep = Replay::new(&cap);
    let mut workbooks = 0;
    for rec in cap.records() {
        let key = rec.key.as_str();
        if key.starts_with("tests/") {
            let wb = rec.get("wb").unwrap();
            let bytes = if wb.starts_with("samples/") { bytes_of(wb) } else { bytes_of(&format!("wb/{wb}")) };
            let mut book = export::open(&bytes.unwrap(), ReadLimits::default(), SheetRules::ts_strict()).unwrap();
            for f in ["wb", "fn", "opts"] {
                rep.skip(key, f);
            }
            let (value, text) = match run_call(&mut book, rec.get("fn").unwrap(), rec.get("opts").unwrap()) {
                Err(e) => (err_class(&e), None),
                Ok(Out::Text(t)) => (dig(t.as_bytes()), Some(t)),
                Ok(Out::Ods(z)) => (dig(ods_canon(&z).as_bytes()), Some(ods_content(&z))),
                Ok(Out::Pdf(p)) => {
                    let c = canon_pdf(&p);
                    (dig(c.as_bytes()), Some(c))
                }
            };
            if !rep.check(key, "call", &value)
                && let Some(t) = text
            {
                explain(&side, key, "call", &t);
            }
            workbooks += 1;
            continue;
        }
        let Some(bytes) = bytes_of(key) else {
            if big {
                continue;
            }
            panic!("no bytes for {key}");
        };
        workbooks += 1;
        let opened = export::open(&bytes, ReadLimits::default(), SheetRules::ts_strict());
        let mut book = opened.ok();
        for (facet, _) in &rec.facets {
            if facet == "sheets" {
                let n = book.as_ref().map_or("-1".to_owned(), |b| b.workbook.sheets.len().to_string());
                rep.check(key, facet, &n);
                continue;
            }
            let got = match book.as_mut() {
                None => Err("err:read".to_owned()),
                Some(b) => match run(b, facet, &f) {
                    None => continue,
                    Some(Ok(out)) => Ok(out),
                    Some(Err(e)) => Err(err_class(&e)),
                },
            };
            let (value, text) = match got {
                Err(c) => (c, None),
                Ok(Out::Text(t)) => (dig(t.as_bytes()), Some(t)),
                Ok(Out::Ods(z)) => (dig(ods_canon(&z).as_bytes()), Some(ods_content(&z))),
                Ok(Out::Pdf(p)) => {
                    let c = canon_pdf(&p);
                    (dig(c.as_bytes()), Some(c))
                }
            };
            let fam = facet.split('.').next().unwrap_or("");
            let xls = key.ends_with(".xls") && matches!(fam, "html" | "md" | "pdf") && rec.get(facet) == Some("err:read");
            let ok = if xls {
                rep.accept(key, facet, &value, XLS_CLASS)
            } else if key.starts_with("wb/xls/") && !key.contains("/biff5-merge.") && !key.contains("/biff5-smoke.") {
                rep.accept(key, facet, &value, "a .xls read as Excel does (tests/xls_parity.rs, DIVERGENCES)")
            } else if matches!(key, "wb/x1/x1-0007.xlsx" | "traps/ex-text.xlsx") {
                // they have cells of 5E-324, `0E-324` in the TS; the other workbooks compare the rest
                rep.accept(key, facet, &value, "a subnormal number shows as 0 (uo-numfmt)")
            } else {
                rep.check(key, facet, &value)
            };
            if !ok
                && !xls
                && let Some(t) = text
            {
                explain(&side, key, facet, &t);
            }
        }
    }
    (workbooks, rep.finish())
}

#[test]
fn ci_set() {
    let (n, report) = replay(&captures().join("sheet-export.capture"), false);
    eprintln!("sheet-export: {n} workbooks; {}", report.summary());
    assert!(n >= 120);
    report.assert_clean();
}

#[test]
fn big_set() {
    if std::env::var_os("UO_XLSX_BIG").is_none() {
        return;
    }
    let path = big_dir().join("sheet-export-big.capture");
    if !path.exists() {
        eprintln!("no {}: run capture-export.mjs --big", path.display());
        return;
    }
    let (n, report) = replay(&path, true);
    eprintln!("sheet-export-big: {n} workbooks; {}", report.summary());
    report.assert_clean();
}
