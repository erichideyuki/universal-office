//! A workbook as the lines of `dump.rs`, read from its XML, and the recalculation of a workbook against the values Excel
//! stored in it.
//!
//! ```text
//! sheet 0; name=Dados; dh=15; pane=2/2      a sheet: its state, default sizes, frozen panes, zoom, grid, direction, filter
//! col 0!D; w=9.86   row 0!3; h=21           a column (characters) or row (points) of another size, or hidden
//! book; font=Calibri; sz=11                 the format of a cell without one; a cell only says what differs from it (`-`:
//!                                           it has not that property)
//! c 0!D2; v=n:1; fmt=0.00; sz=11 …          a cell: its value or formula, number format, font, fill, borders, alignment
//! merge 0!A1:B2   note 0!A1; text=…         a merge, a note, `link` a hyperlink, `valid` a data validation, `cond` a
//! name Taxas; ref=Dados!$B$2                conditional format, `name` a defined name
//! draw 0.1; kind=pic; at=A1:C5; off=0/3/…   a drawing: the cells of its corners and how far in them (points), and the text,
//!                                           rotation, geometry, fill, line and place of the text of a shape (`deck.rs`)
//! chart 0.1; type=barChart/col …            what a chart draws, `ser 0.1.0` the ranges of a series
//! ```
//!
//! `~` is what the file only refers to (a colour that is a tint of another one). A cell without a value or formula counts
//! when it shows something (a fill, a border). Not described: rich text, print settings, the shapes of a group one by one,
//! the format of a chart and the look of a conditional format.

use std::fmt::Write as _;

use uo_calc::engine::EngineOptions;
use uo_calc::locale::{Clock, ValueLocale};
use uo_calc::open_recalc::{OpenRecalcMode, OpenRecalcPlan, OpenRecalcReason, apply_open_recalc, has_volatile_function};
use uo_calc::strings::JsString;
use uo_calc::value::Scalar;
use uo_calc::{RandomSource, SheetIx, StrRef};
use uo_jsnum::text::trim;
use uo_opc::Package;
use uo_opc::xml::{Document, Element, ParseOptions};
use uo_testkit::corpus::Case;
use uo_xlsx::book::Book;

use super::deck::{Deck, Place};
use super::dump::{Props, line, props};
use crate::Outcome;

/// The workbook part.
const WORKBOOK: &str = "xl/workbook.xml";

/// A part; the elements are read by their local names.
pub fn part(pkg: &Package, name: &str) -> Result<Option<Document>, String> {
    let Some(text) = pkg.part_text(name).map_err(|e| e.to_string())? else { return Ok(None) };
    uo_opc::xml::parse(text.into_owned(), &ParseOptions::LENIENT).map(Some).map_err(|e| format!("{name}: {e}"))
}

/// The children of `e` with the local name `name`.
pub fn kids<'d>(e: Element<'d>, name: &'static str) -> impl Iterator<Item = Element<'d>> + 'd {
    e.child_elements().filter(move |c| c.local_name() == name)
}

pub fn kid<'d>(e: Element<'d>, name: &'static str) -> Option<Element<'d>> {
    kids(e, name).next()
}

/// The part a relationship of `of` points to.
pub fn target(pkg: &Package, of: &str, id: &str) -> Result<Option<String>, String> {
    let (dir, file) = of.rsplit_once('/').unwrap_or(("", of));
    let Some(rels) = part(pkg, &format!("{dir}/_rels/{file}.rels"))? else { return Ok(None) };
    let rel = rels.root().child_elements().find(|r| r.attr("Id") == Some(id));
    Ok(rel.and_then(|r| r.attr("Target")).and_then(|t| pkg.resolve_target(of, t)).map(str::to_owned))
}

/// The text of a shared or inline string without its phonetic guide.
fn rich(e: Element<'_>) -> String {
    let own = kids(e, "t").chain(kids(e, "r").filter_map(|r| kid(r, "t")));
    // the parser keeps the CR of a line break; XML does not
    own.map(|t| t.text_content().replace("\r\n", "\n")).collect()
}

pub fn shared_strings(pkg: &Package) -> Result<Vec<String>, String> {
    let d = part(pkg, "xl/sharedStrings.xml")?;
    Ok(d.iter().flat_map(|d| kids(d.root(), "si")).map(rich).collect())
}

/// The sheets: name, state and part.
pub fn sheets(pkg: &Package) -> Result<Vec<(String, String, String)>, String> {
    let wb = part(pkg, "xl/workbook.xml")?.ok_or("no xl/workbook.xml")?;
    let mut out = Vec::new();
    for s in kid(wb.root(), "sheets").into_iter().flat_map(|s| kids(s, "sheet")) {
        let id = s.attrs().find(|a| a.name.ends_with(":id")).map(|a| a.value).unwrap_or_default();
        let part = target(pkg, "xl/workbook.xml", id)?.unwrap_or_default();
        out.push((s.attr("name").unwrap_or_default().into(), s.attr("state").unwrap_or("visible").into(), part));
    }
    Ok(out)
}

/// The value of a cell as text and the kind of value.
pub fn value(c: Element<'_>, sst: &[String]) -> (char, String) {
    let v = kid(c, "v").map(|v| v.text_content()).unwrap_or_default();
    match c.attr("t") {
        Some("s") => ('s', trim(&v).parse::<usize>().ok().and_then(|i| sst.get(i)).cloned().unwrap_or_default()),
        Some("inlineStr") => ('s', kid(c, "is").map(rich).unwrap_or_default()),
        Some("str") => ('s', v),
        Some("b") => ('b', v),
        Some("e") => ('e', v),
        _ if v.is_empty() => (' ', v),
        _ => ('n', uo_jsnum::format::to_js_string(uo_jsnum::parse::to_number(&v))),
    }
}

/// The codes of the built-in number formats: Excel stores the number of a code that is one of them. The dates are those
/// of the pt-BR Excel that wrote the files.
const BUILTIN: [(&str, &str); 17] = [
    ("1", "0"),
    ("2", "0.00"),
    ("3", "#,##0"),
    ("4", "#,##0.00"),
    ("9", "0%"),
    ("10", "0.00%"),
    ("11", "0.00E+00"),
    ("12", "# ?/?"),
    ("13", "# ??/??"),
    ("14", "dd/mm/yyyy"),
    ("20", "hh:mm"),
    ("21", "hh:mm:ss"),
    ("22", "dd/mm/yyyy hh:mm"),
    ("45", "mm:ss"),
    ("46", "[h]:mm:ss"),
    ("47", "mm:ss.0"),
    ("49", "@"),
];

/// The colours of a workbook: those of the theme and of the palette.
struct Colors {
    theme: Vec<String>,
    palette: Vec<String>,
}

/// The palette of Excel 97: the colours 8 to 63.
const PALETTE: &str = "000000FFFFFFFF000000FF000000FFFFFF00FF00FF00FFFF\
    800000008000000080808000800080008080C0C0C0808080\
    9999FF993366FFFFCCCCFFFF660066FF80800066CCCCCCFF\
    000080FF00FFFFFF0000FFFF8000808000000080800000FF\
    00CCFFCCFFFFCCFFCCFFFF9999CCFFFF99CCCC99FFFFCC99\
    3366FF33CCCC99CC00FFCC00FF9900FF6600666699969696\
    003366339966003300333300993300993366333399333333";

impl Colors {
    fn read(pkg: &Package, styles: Option<&Document>) -> Result<Colors, String> {
        let rgb = |v: &str| v.get(v.len().saturating_sub(6)..).unwrap_or(v).to_uppercase();
        let mut theme: Vec<String> = Vec::new();
        if let Some(d) = part(pkg, "xl/theme/theme1.xml")? {
            let colors = kid(d.root(), "themeElements").and_then(|e| kid(e, "clrScheme"));
            let colors = colors.into_iter().flat_map(|c| c.child_elements()).filter_map(|c| c.child_elements().next());
            theme = colors.map(|c| rgb(c.attr("lastClr").or(c.attr("val")).unwrap_or_default())).collect();
            // `theme="0"` is the light colour, which the theme has second
            if theme.len() > 3 {
                theme.swap(0, 1);
                theme.swap(2, 3);
            }
        }
        let own = styles.and_then(|d| kid(d.root(), "colors")).and_then(|c| kid(c, "indexedColors"));
        let own: Vec<String> = own.into_iter().flat_map(|c| kids(c, "rgbColor")).map(|c| rgb(c.attr("rgb").unwrap_or_default())).collect();
        let default = (0..PALETTE.len() / 6).filter_map(|i| PALETTE.get(i * 6..i * 6 + 6)).map(str::to_owned);
        Ok(Colors { theme, palette: if own.len() > 8 { own.into_iter().skip(8).collect() } else { default.collect() } })
    }

    /// `RRGGBB` (`None`: the automatic colour).
    fn of(&self, e: Option<Element<'_>>) -> Option<String> {
        let c = e?;
        let get = |k: &str| c.attr(k).and_then(|v| v.parse::<usize>().ok());
        if c.attr("tint").is_some_and(|t| t.parse::<f64>() != Ok(0.0)) {
            return Some("~".into());
        }
        if let Some(v) = c.attr("rgb") {
            return Some(v.get(v.len().saturating_sub(6)..).unwrap_or(v).to_uppercase());
        }
        match (get("theme"), get("indexed")) {
            (Some(t), _) => Some(self.theme.get(t).cloned().unwrap_or_else(|| "~".into())),
            // 0 to 7 are 8 to 15 again, and 64 and 65 the text and the background of a window
            (_, Some(i @ 0..=7)) => self.palette.get(i).cloned(),
            (_, Some(i @ 8..=63)) => self.palette.get(i - 8).cloned(),
            _ => None,
        }
    }
}

/// The number format, font, fill, borders and alignment of every cell format.
fn formats(pkg: &Package) -> Result<Vec<Props>, String> {
    let d = part(pkg, "xl/styles.xml")?;
    let colors = Colors::read(pkg, d.as_ref())?;
    let Some(d) = d else { return Ok(Vec::new()) };
    let list = |a, b| kid(d.root(), a).into_iter().flat_map(move |x| kids(x, b)).collect::<Vec<_>>();
    let (fonts, fills, codes) = (list("fonts", "font"), list("fills", "fill"), list("numFmts", "numFmt"));
    let borders = list("borders", "border");
    let black = |c: Option<String>| c.filter(|c| c != "000000");
    let of = |x: Element<'_>| {
        let mut p = Props::new();
        let mut set = |k: &str, v: Option<String>| v.into_iter().for_each(|v| drop(p.insert(k.into(), v)));
        let at = |k: &str| x.attr(k).and_then(|v| v.parse::<usize>().ok()).unwrap_or(0);
        let id = x.attr("numFmtId").unwrap_or("0");
        let code = codes.iter().find(|n| n.attr("numFmtId") == Some(id)).and_then(|n| n.attr("formatCode"));
        let known = || BUILTIN.iter().find(|b| b.0 == id).map_or_else(|| format!("#{id}"), |b| b.1.to_owned());
        set("fmt", code.map(|c| line(&plain_code(c))).or_else(|| (id != "0").then(known)).filter(|c| c != "General"));
        if let Some(f) = fonts.get(at("fontId")) {
            set("font", kid(*f, "name").and_then(|n| n.attr("val")).map(str::to_owned));
            set("sz", kid(*f, "sz").and_then(|n| n.attr("val")).map(str::to_owned));
            for k in ["b", "i", "strike"] {
                set(k, kid(*f, k).filter(|e| !matches!(e.attr("val"), Some("0" | "false"))).map(|_| "1".into()));
            }
            set("u", kid(*f, "u").map(|u| u.attr("val").unwrap_or("single").to_owned()).filter(|u| u != "none"));
            set("raised", kid(*f, "vertAlign").and_then(|v| v.attr("val")).filter(|v| *v != "baseline").map(str::to_owned));
            set("color", black(colors.of(kid(*f, "color"))));
        }
        if let Some(f) = fills.get(at("fillId")).and_then(|f| kid(*f, "patternFill")) {
            let (fg, bg) = (colors.of(kid(f, "fgColor")), colors.of(kid(f, "bgColor")));
            match f.attr("patternType").unwrap_or("none") {
                "none" => {}
                "solid" => set("fill", fg),
                kind => {
                    let color = |c: Option<String>, auto: &str| c.unwrap_or_else(|| auto.into());
                    set("fill", Some(format!("{kind}/{}/{}", color(fg, "000000"), color(bg, "FFFFFF"))));
                }
            }
        }
        if let Some(b) = borders.get(at("borderId")) {
            for (k, side) in [("left", "bl"), ("right", "br"), ("top", "bt"), ("bottom", "bb"), ("diagonal", "bd")] {
                let e = kid(*b, k);
                if let Some(style) = e.and_then(|e| e.attr("style")).filter(|s| *s != "none") {
                    let color = black(colors.of(e.and_then(|e| kid(e, "color"))));
                    set(side, Some(color.map_or_else(|| style.to_owned(), |c| format!("{style}/{c}"))));
                }
            }
        }
        if let Some(a) = kid(x, "alignment") {
            for k in ["horizontal", "vertical", "wrapText", "indent", "textRotation", "shrinkToFit", "readingOrder"] {
                set(k, a.attr(k).filter(|v| !matches!(*v, "0" | "false" | "general" | "bottom")).map(|v| v.replace("true", "1")));
            }
        }
        let open = kid(x, "protection").is_some_and(|p| matches!(p.attr("locked"), Some("0" | "false")));
        set("open", open.then(|| "1".into()));
        p
    };
    Ok(list("cellXfs", "xf").into_iter().map(of).collect())
}

/// A format code without the marks Excel adds: `\\-`, `\\ `, and quotes around a single character.
fn plain_code(c: &str) -> String {
    c.replace("\\-", "-").replace("\\ ", " ")
}

/// `text` (a formula of the first cell of a shared one) as it is `rows` below and `cols` to the right.
fn shifted(text: &str, rows: i64, cols: i64) -> String {
    let c: Vec<char> = text.chars().collect();
    let (mut out, mut i, mut quote) = (String::new(), 0, None);
    let word = |c: char| c.is_alphanumeric() || matches!(c, '_' | '.' | '\\');
    while let Some(&x) = c.get(i) {
        if quote.is_some() || x == '"' || x == '\'' {
            quote = if quote.is_none() { Some(x) } else { quote.filter(|q| *q != x) };
        } else if (x == '$' || x.is_ascii_uppercase()) && !i.checked_sub(1).is_some_and(|b| word(c[b])) {
            // `$A$1`, not followed by what makes it a name or a function
            let mut at = i;
            let mut fixed = || {
                let is = c.get(at) == Some(&'$');
                at += usize::from(is);
                is
            };
            let fix_col = fixed();
            let letters: String = c[at..].iter().take_while(|c| c.is_ascii_uppercase()).collect();
            at += letters.len();
            let fix_row = c.get(at) == Some(&'$');
            at += usize::from(fix_row);
            let digits: String = c[at..].iter().take_while(|c| c.is_ascii_digit()).collect();
            at += digits.len();
            let end = c.get(at).is_none_or(|c| !word(*c) && *c != '(' && *c != '!');
            if (1..=3).contains(&letters.len()) && !digits.is_empty() && end {
                let col = letters.bytes().fold(0, |n, b| n * 26 + i64::from(b - b'A') + 1) + if fix_col { 0 } else { cols };
                let row = digits.parse::<i64>().unwrap_or(0) + if fix_row { 0 } else { rows };
                let sign = |on| if on { "$" } else { "" };
                let _ = write!(out, "{}{}{}{row}", sign(fix_col), column(col - 1), sign(fix_row));
                i = at;
                continue;
            }
            // the whole word, so that its end is not taken for a reference
            let len = c[i..].iter().take_while(|c| word(**c) || **c == '$').count().max(1);
            out.extend(&c[i..i + len]);
            i += len;
            continue;
        }
        out.push(x);
        i += 1;
    }
    out
}

/// `A` for 0.
fn column(c: i64) -> String {
    uo_xlsx::column_name(u32::try_from(c + 1).unwrap_or(1))
}

fn area(r: Option<&str>) -> Option<uo_calc::Area> {
    uo_calc::a1::a1_to_area(JsString::from_str_js(r?).as_js(), SheetIx(0))
}

/// The attributes of `e` in `keys` that are not the default ones.
fn attrs(e: Element<'_>, keys: &[&str]) -> Props {
    let some = |k: &&str| Some(((*k).to_owned(), line(e.attr(k).filter(|v| !matches!(*v, "" | "0" | "false" | "between"))?)));
    keys.iter().filter_map(some).collect()
}

/// The children of `e` called `name` as one text.
fn texts(e: Element<'_>, name: &'static str) -> Option<String> {
    let t: Vec<String> = kids(e, name).map(|f| f.text_content()).collect();
    (!t.is_empty()).then(|| line(&t.join(" | ")))
}

/// The part of a relationship of this kind.
fn related(pkg: &Package, of: &str, kind: &str) -> Result<Option<String>, String> {
    let (dir, file) = of.rsplit_once('/').unwrap_or(("", of));
    let Some(rels) = part(pkg, &format!("{dir}/_rels/{file}.rels"))? else { return Ok(None) };
    let is = |t: &str| t.rsplit('/').next() == Some(kind);
    let id = rels.root().child_elements().find(|r| r.attr("Type").is_some_and(is)).and_then(|r| r.attr("Id"));
    id.map_or(Ok(None), |id| target(pkg, of, id))
}

/// The description of a workbook.
pub fn dump(pkg: &Package) -> Result<String, String> {
    let (sst, xfs) = (shared_strings(pkg)?, formats(pkg)?);
    let mut out = String::new();
    let base = xfs.first().cloned().unwrap_or_default();
    let _ = writeln!(out, "book{}", props(&base));
    let theme = Deck { theme: part(pkg, "xl/theme/theme1.xml")?, ..Deck::default() };
    let wb = part(pkg, WORKBOOK)?.ok_or("no xl/workbook.xml")?;
    for n in kid(wb.root(), "definedNames").into_iter().flat_map(|n| kids(n, "definedName")) {
        let id = n.attr("localSheetId").map_or_else(String::new, |s| format!("{s}!"));
        let mut p = attrs(n, &["hidden"]);
        p.insert("ref".into(), line(&n.text_content()));
        let _ = writeln!(out, "name {id}{}{}", n.attr("name").unwrap_or_default(), props(&p));
    }
    for (i, (name, state, path)) in sheets(pkg)?.into_iter().enumerate() {
        let d = part(pkg, &path)?;
        let mut p = d.as_ref().map(|d| view(d.root())).unwrap_or_default();
        p.insert("name".into(), line(&name));
        if state != "visible" {
            p.insert("state".into(), state);
        }
        let _ = writeln!(out, "sheet {i}{}", props(&p));
        let Some(d) = d else { continue };
        let default = p.get("dh").cloned();
        tracks(&mut out, i, d.root(), default.as_deref());
        around(pkg, &mut out, i, d.root(), &path)?;
        cells(&mut out, i, d.root(), &sst, &xfs);
        drawings(pkg, &mut out, i, &path, &theme)?;
    }
    Ok(out)
}

/// How a sheet is seen: the properties of its line.
fn view(root: Element<'_>) -> Props {
    let mut p = Props::new();
    if let Some(v) = kid(root, "sheetViews").and_then(|v| kid(v, "sheetView")) {
        p.extend(attrs(v, &["rightToLeft"]));
        p.extend(v.attr("zoomScale").filter(|z| *z != "100").map(|z| ("zoom".to_owned(), z.to_owned())));
        for k in ["showGridLines", "showZeros", "showRowColHeaders"] {
            p.extend(v.attr(k).filter(|v| matches!(*v, "0" | "false")).map(|_| (k.to_owned(), "0".to_owned())));
        }
        if let Some(e) = kid(v, "pane") {
            let split = |k| e.attr(k).unwrap_or("0");
            let kind = if e.attr("state").is_some_and(|s| s.starts_with("frozen")) { "pane" } else { "split" };
            p.insert(kind.into(), format!("{}/{}", split("xSplit"), split("ySplit")));
        }
    }
    if let Some(f) = kid(root, "sheetFormatPr") {
        p.extend(f.attr("defaultRowHeight").map(|h| ("dh".to_owned(), size(h))));
        p.extend(f.attr("defaultColWidth").map(|w| ("dw".to_owned(), size(w))));
    }
    if let Some(f) = kid(root, "autoFilter") {
        p.extend(f.attr("ref").map(|r| ("filter".to_owned(), r.to_owned())));
        for c in kids(f, "filterColumn") {
            let mut on = Vec::new();
            let mut stack: Vec<Element<'_>> = c.child_elements().collect();
            while let Some(e) = stack.pop() {
                on.extend([e.attr("operator"), e.attr("val")].into_iter().flatten().map(line));
                stack.extend(e.child_elements());
            }
            p.insert(format!("filter{}", c.attr("colId").unwrap_or_default()), on.join(" | "));
        }
    }
    p
}

/// A size with 2 decimals.
fn size(v: &str) -> String {
    v.parse::<f64>().map_or_else(|_| v.to_owned(), |v| (uo_jsnum::math::round(v * 100.0) / 100.0).to_string())
}

/// The columns and rows with a size of their own.
fn tracks(out: &mut String, i: usize, root: Element<'_>, default: Option<&str>) {
    for c in kid(root, "cols").into_iter().flat_map(|m| kids(m, "col")) {
        let get = |k: &str| c.attr(k).and_then(|v| v.parse::<i64>().ok()).unwrap_or(1);
        let mut p = attrs(c, &["hidden", "outlineLevel"]);
        if !p.contains_key("hidden") {
            p.extend(c.attr("width").map(|w| ("w".to_owned(), size(w))));
        }
        let (first, last) = (get("min"), get("max"));
        // a wide run (the rest of the sheet) is one line
        if last - first > 20 {
            let _ = writeln!(out, "col {i}!{}:{}{}", column(first - 1), column(last - 1), props(&p));
        } else {
            for c in first..=last {
                let _ = writeln!(out, "col {i}!{}{}", column(c - 1), props(&p));
            }
        }
    }
    for r in kid(root, "sheetData").into_iter().flat_map(|m| kids(m, "row")) {
        let mut p = attrs(r, &["hidden", "outlineLevel"]);
        if !p.contains_key("hidden") {
            p.extend(r.attr("ht").map(size).filter(|h| Some(h.as_str()) != default).map(|h| ("h".to_owned(), h)));
        }
        if !p.is_empty() {
            let _ = writeln!(out, "row {i}!{}{}", r.attr("r").unwrap_or_default(), props(&p));
        }
    }
}

/// The target of a link in one spelling: Excel writes a file as `file:///C:\\a%20b`.
fn address(t: &str) -> String {
    t.strip_prefix("file:///").unwrap_or(t).replace('\\', "/").replace("%20", " ")
}

/// What a sheet has around its cells: merges, notes, links, validations and conditional formats.
fn around(pkg: &Package, out: &mut String, i: usize, root: Element<'_>, path: &str) -> Result<(), String> {
    for m in kid(root, "mergeCells").into_iter().flat_map(|m| kids(m, "mergeCell")) {
        let _ = writeln!(out, "merge {i}!{}", m.attr("ref").unwrap_or_default());
    }
    if let Some(d) = related(pkg, path, "comments")?.map_or(Ok(None), |n| part(pkg, &n))? {
        for c in kid(d.root(), "commentList").into_iter().flat_map(|l| kids(l, "comment")) {
            let text = kid(c, "text").map(rich).unwrap_or_default();
            let _ = writeln!(out, "note {i}!{}; text={}", c.attr("ref").unwrap_or_default(), line(&text));
        }
    }
    for l in kid(root, "hyperlinks").into_iter().flat_map(|l| kids(l, "hyperlink")) {
        let mut p = attrs(l, &["location", "tooltip"]);
        let id = l.attrs().find(|a| a.name.ends_with(":id")).map(|a| a.value);
        if let Some(id) = id {
            let (dir, file) = path.rsplit_once('/').unwrap_or(("", path));
            let rels = part(pkg, &format!("{dir}/_rels/{file}.rels"))?;
            let rel = rels.as_ref().and_then(|r| r.root().child_elements().find(|r| r.attr("Id") == Some(id)));
            p.extend(rel.and_then(|r| r.attr("Target")).map(|t| ("to".to_owned(), line(&address(t)))));
        }
        let _ = writeln!(out, "link {i}!{}{}", l.attr("ref").unwrap_or_default(), props(&p));
    }
    for v in kid(root, "dataValidations").into_iter().flat_map(|l| kids(l, "dataValidation")) {
        let keys = ["type", "operator", "errorStyle", "allowBlank", "showDropDown", "errorTitle", "error", "promptTitle", "prompt"];
        let mut p = attrs(v, &keys);
        for k in ["formula1", "formula2"] {
            p.extend(texts(v, k).map(|t| (k.to_owned(), t)));
        }
        let _ = writeln!(out, "valid {i}!{}{}", v.attr("sqref").unwrap_or_default(), props(&p));
    }
    for (range, r) in kids(root, "conditionalFormatting").flat_map(|c| kids(c, "cfRule").map(move |r| (c.attr("sqref"), r))) {
        let keys = ["operator", "rank", "percent", "bottom", "stdDev", "equalAverage", "aboveAverage", "text", "timePeriod", "stopIfTrue"];
        let mut p = attrs(r, &keys);
        p.extend(texts(r, "formula").map(|t| ("formula".to_owned(), t)));
        if r.attr("aboveAverage") == Some("0") {
            p.insert("aboveAverage".into(), "0".into());
        }
        let look = r.child_elements().find(|c| matches!(c.local_name(), "colorScale" | "dataBar" | "iconSet"));
        if let Some(e) = look {
            let stop = |c: Element<'_>| format!("{} {}", c.attr("type").unwrap_or_default(), c.attr("val").unwrap_or_default());
            p.insert("stops".into(), kids(e, "cfvo").map(stop).collect::<Vec<_>>().join(" | "));
            p.insert("colors".into(), kids(e, "color").filter_map(|c| c.attr("rgb")).collect::<Vec<_>>().join(" | "));
        }
        let id = [range.unwrap_or_default(), r.attr("type").unwrap_or_default(), r.attr("priority").unwrap_or_default()].join("#");
        let _ = writeln!(out, "cond {i}!{id}{}", props(&p));
    }
    Ok(())
}

fn cells(out: &mut String, i: usize, root: Element<'_>, sst: &[String], xfs: &[Props]) {
    let cells: Vec<Element<'_>> = kid(root, "sheetData").into_iter().flat_map(|m| kids(m, "row")).flat_map(|r| kids(r, "c")).collect();
    let formulas = || cells.iter().filter_map(|c| kid(*c, "f"));
    let arrays: Vec<_> = formulas().filter(|f| f.attr("t") == Some("array")).filter_map(|f| area(f.attr("ref"))).collect();
    // the first cell of each shared formula
    let shared = |id: Option<&str>| {
        let first = |c: &&Element<'_>| {
            kid(**c, "f").is_some_and(|f| f.attr("t") == Some("shared") && f.attr("si") == id && !f.text_content().is_empty())
        };
        let c = cells.iter().find(first)?;
        Some((area(c.attr("r"))?, kid(*c, "f")?.text_content()))
    };
    for c in &cells {
        let mut p = Props::new();
        let at = area(c.attr("r"));
        let array = at.and_then(|c| arrays.iter().find(|a| (a.r1..=a.r2).contains(&c.r1) && (a.c1..=a.c2).contains(&c.c1)));
        let (kind, v) = value(*c, sst);
        let f = kid(*c, "f");
        if let Some(a) = array {
            // every cell of an array says where it is from
            let first = |r: u32, c: u32| format!("{}{}", column(c.into()), r + 1);
            let text = f.map(|f| f.text_content()).filter(|t| !t.is_empty());
            p.insert("f".into(), text.map_or_else(|| "of the array".into(), |t| line(&t)));
            p.insert("array".into(), format!("{}:{}", first(a.r1, a.c1), first(a.r2, a.c2)));
        } else if let Some(f) = f {
            // the value of a formula is what `recalculated` looks at
            let mut text = f.text_content();
            if text.is_empty()
                && let (Some(at), Some((from, base))) = (at, shared(f.attr("si")))
            {
                let by = |a: u32, b: u32| i64::from(a) - i64::from(b);
                text = shifted(&base, by(at.r1, from.r1), by(at.c1, from.c1));
            }
            p.insert("f".into(), if text.is_empty() { "~".into() } else { line(&text) });
        } else if kind != ' ' {
            p.insert("v".into(), line(&format!("{kind}:{v}")));
        }
        let style = c.attr("s").and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
        let mut format = xfs.get(style).cloned().unwrap_or_default();
        // an empty cell counts when it shows something: Excel adds the others of a merge or of a formatted row
        if p.is_empty() && !format.keys().any(|k| matches!(k.as_str(), "fill" | "bl" | "br" | "bt" | "bb" | "bd")) {
            continue;
        }
        for (k, v) in xfs.first().into_iter().flatten() {
            if format.get(k) == Some(v) {
                format.remove(k);
            } else {
                format.entry(k.clone()).or_insert_with(|| "-".into());
            }
        }
        p.extend(format);
        let _ = writeln!(out, "c {i}!{}{}", c.attr("r").unwrap_or_default(), props(&p));
    }
}

/// The drawings of a sheet, and what its charts draw.
fn drawings(pkg: &Package, out: &mut String, i: usize, path: &str, theme: &Deck) -> Result<(), String> {
    let Some(name) = related(pkg, path, "drawing")? else { return Ok(()) };
    let Some(d) = part(pkg, &name)? else { return Ok(()) };
    for (n, a) in d.root().child_elements().filter(|a| a.local_name().ends_with("Anchor")).enumerate() {
        let mut p = Props::new();
        let corner = |k| {
            let e = kid(a, k)?;
            let num = |k| kid(e, k).and_then(|v| uo_jsnum::text::trim(&v.text_content()).parse::<i64>().ok()).unwrap_or(0);
            let points = |k| size(&(num(k) as f64 / 12700.0).to_string());
            Some((format!("{}{}", column(num("col")), num("row") + 1), format!("{}/{}", points("colOff"), points("rowOff"))))
        };
        let corners: Vec<(String, String)> = ["from", "to"].into_iter().filter_map(corner).collect();
        if !corners.is_empty() {
            let join = |f: fn(&(String, String)) -> &str, by: &str| corners.iter().map(f).collect::<Vec<_>>().join(by);
            p.insert("at".into(), join(|c| &c.0, ":"));
            p.insert("off".into(), join(|c| &c.1, "/"));
        }
        let mut chart = None;
        super::deck::visit(a, &mut |e| match e.local_name() {
            "chart" if e.name() == "c:chart" => {
                chart = chart.take().or_else(|| e.attrs().find(|a| a.name.ends_with(":id")).map(|a| a.value.to_owned()));
            }
            "t" if e.name() == "a:t" => {
                let t = p.entry("text".into()).or_default();
                t.push_str(&line(&e.text_content()));
            }
            _ => {}
        });
        let kinds = ["sp", "pic", "graphicFrame", "grpSp", "cxnSp"];
        let shape = a.child_elements().find(|c| kinds.contains(&c.local_name()));
        let kind = shape.map_or("?", |s| s.local_name());
        if let Some(s) = shape.filter(|_| matches!(kind, "sp" | "pic" | "cxnSp")) {
            let mut look = theme.shape(s, Place::SLIDE);
            // where it is, the anchor says
            ["x", "y", "w", "h"].iter().for_each(|k| drop(look.remove(*k)));
            p.extend(look);
        }
        p.insert("kind".into(), if chart.is_some() { "chart" } else { kind }.into());
        let _ = writeln!(out, "draw {i}.{n}{}", props(&p));
        let part = chart.map_or(Ok(None), |id| target(pkg, &name, &id))?;
        if let Some(d) = part.map_or(Ok(None), |c| self::part(pkg, &c))? {
            draw_chart(out, &format!("{i}.{n}"), d.root());
        }
    }
    Ok(())
}

/// The plots of a chart with what tells them apart, its title, legend and axes, and the ranges of each series.
fn draw_chart(out: &mut String, id: &str, root: Element<'_>) {
    let Some(c) = kid(root, "chart") else { return };
    let text = |e: Element<'_>| {
        let mut t = String::new();
        super::deck::visit(e, &mut |e| {
            if e.name() == "a:t" {
                t.push_str(&e.text_content());
            }
        });
        // a title taken from a cell
        if t.is_empty() { from(e).unwrap_or_default() } else { line(&t) }
    };
    let val = |e: Element<'_>, k| kid(e, k).and_then(|v| v.attr("val")).map(str::to_owned);
    let mut p = Props::new();
    p.extend(kid(c, "title").map(|t| ("title".to_owned(), text(t))));
    let mut first = None;
    p.extend(kid(c, "legend").map(|l| ("legend".to_owned(), val(l, "legendPos").unwrap_or_else(|| "r".into()))));
    let (mut plots, mut axes, mut n) = (Vec::new(), Vec::new(), 0);
    for e in kid(c, "plotArea").into_iter().flat_map(|a| a.child_elements()) {
        if e.local_name().ends_with("Chart") {
            let more = ["barDir", "grouping", "scatterStyle", "radarStyle", "ofPieType"].map(|k| val(e, k));
            plots.push(std::iter::once(e.local_name().to_owned()).chain(more.into_iter().flatten()).collect::<Vec<_>>().join("/"));
            for s in kids(e, "ser") {
                first = first.or_else(|| kid(s, "tx"));
                let refs = ["tx", "cat", "xVal", "val", "yVal", "bubbleSize"];
                let refs: Props = refs.iter().filter_map(|k| Some(((*k).to_owned(), from(kid(s, k)?)?))).collect();
                let _ = writeln!(out, "ser {id}.{n}{}", props(&refs));
                n += 1;
            }
        } else if e.local_name().ends_with("Ax") && val(e, "delete").is_none_or(|d| matches!(d.as_str(), "0" | "false")) {
            axes.push(format!("{} {}", e.local_name(), kid(e, "title").map(text).unwrap_or_default()));
        }
    }
    // the automatic title is the name of the series
    if let (Some(t), Some(name)) = (p.get_mut("title").filter(|t| t.is_empty()), first) {
        super::deck::visit(name, &mut |v| {
            if v.local_name() == "v" {
                t.push_str(&line(&v.text_content()));
            }
        });
    }
    p.insert("type".into(), plots.join(" | "));
    p.insert("axes".into(), axes.join(" | "));
    let _ = writeln!(out, "chart {id}{}", props(&p));
}

/// The range a part of a chart is from.
fn from(e: Element<'_>) -> Option<String> {
    let mut found = None;
    super::deck::visit(e, &mut |f| {
        if f.local_name() == "f" && found.is_none() {
            found = Some(line(&f.text_content()));
        }
    });
    found
}

/// The value a cell shows after `book` was read or calculated.
fn shown(book: &mut Book, sheet: SheetIx, r: u32, c: u32) -> Result<String, String> {
    let engine = book.engine.as_ref().and_then(|e| e.value(&book.store, sheet, r, c));
    let v = match engine.map_or_else(|| book.store.cell_value(sheet, r, c), Ok) {
        Ok(v) => v,
        Err(uo_calc::store::NeedSst(i)) => {
            book.resolve_sst(i).map_err(|e| e.to_string())?;
            book.store.cell_value(sheet, r, c).map_err(|_| "a shared string is missing")?
        }
    };
    Ok(match v {
        Scalar::Empty => String::new(),
        Scalar::Num(x) => format!("n:{}", uo_jsnum::format::to_js_string(x)),
        Scalar::Bool(b) => format!("b:{b}"),
        Scalar::Err(e) => format!("e:{e:?}"),
        Scalar::Str(StrRef::Pooled(id)) => format!("s:{}", book.store.strings.get(id).to_string_lossy()),
        Scalar::Str(_) => "s:?".into(),
    })
}

/// The cells with a formula, as `SHEET!CELL`, of a description of this module; the ones an array fills too.
fn formulas(dump: &str) -> impl Iterator<Item = &str> {
    dump.lines().filter_map(|l| {
        let (id, props) = l.strip_prefix("c ")?.split_once("; ")?;
        props.split("; ").any(|p| p.starts_with("f=")).then_some(id)
    })
}

/// Calculates every formula of a `.xls`, but for the volatile ones, and compares the values with the ones Excel stored
/// (`values`: 1 for each that is another one, and as much again as the numbers are apart). A formula Excel has (`office`, its
/// description of the file) and the calculation has not, because we read it as a value or not at all, is one of
/// `values-lost`: its value is then compared with nothing.
pub fn recalculated(case: &Case, bytes: &[u8], office: &str, out: &mut Outcome) -> Result<(), String> {
    let mut book = Book::open_xls(bytes, Default::default()).map_err(|e| e.to_string())?;
    uo_xlsx::engine::build_engine(&mut book, &EngineOptions::new(ValueLocale::pt_br())).map_err(|e| e.to_string())?;
    let pkg = super::from_xls(bytes)?;
    let sst = shared_strings(&pkg)?;
    let mut cells = Vec::new();
    let mut ours = std::collections::HashSet::new();
    let mut names = Vec::new();
    for (i, (name, _, path)) in sheets(&pkg)?.into_iter().enumerate() {
        names.push(name);
        let Some(d) = part(&pkg, &path)? else { continue };
        let area = |a: &str| uo_calc::a1::a1_to_area(JsString::from_str_js(a).as_js(), SheetIx(i as u32));
        let mut arrays: Vec<(uo_calc::Area, String)> = Vec::new();
        for c in kid(d.root(), "sheetData").into_iter().flat_map(|m| kids(m, "row")).flat_map(|r| kids(r, "c")) {
            let name = c.attr("r").unwrap_or_default();
            let Some(a) = area(name) else { continue };
            let f = kid(c, "f");
            if let Some(f) = f.filter(|f| f.attr("t") == Some("array")) {
                arrays.extend(f.attr("ref").and_then(area).map(|a| (a, f.text_content())));
            }
            // the first cell of an array comes before the others
            let of_array = || arrays.iter().find(|(r, _)| (r.r1..=r.r2).contains(&a.r1) && (r.c1..=r.c2).contains(&a.c1));
            let Some(text) = f.map(|f| f.text_content()).or_else(|| of_array().map(|r| r.1.clone())) else { continue };
            ours.insert(format!("{i}!{name}"));
            // the clock and the dice of the day the file was saved
            if !has_volatile_function(JsString::from_str_js(&text).as_js()) {
                cells.push((a.sheet, a.r1, a.c1, name.to_owned(), text, value(c, &sst).1));
            }
        }
    }
    let lost: Vec<&str> = formulas(office).filter(|id| !ours.contains(*id)).collect();
    let mut was = Vec::new();
    for c in &cells {
        was.push(shown(&mut book, c.0, c.1, c.2)?);
    }
    let plan = OpenRecalcPlan { mode: OpenRecalcMode::Full, reason: OpenRecalcReason::FullCalcOnLoad, cells: Vec::new() };
    let Book { store, engine, .. } = &mut book;
    let engine = engine.as_mut().ok_or("no engine")?;
    let clock = Clock { now_serial: 46_000.0 };
    apply_open_recalc(engine, store, &plan, clock, &mut RandomSource::seeded(1)).map_err(|e| format!("{e:?}"))?;
    let mut off = 0.0;
    for (c, mut was) in cells.iter().zip(was) {
        // a circular reference with iteration goes on from the stored value
        let sheet = names.get(c.0.0 as usize).map_or("", String::as_str);
        if let Some(v) = crate::sheet::values::after_full_calculation(case, &format!("{sheet}!{}", c.3)) {
            was = format!("n:{v}");
        }
        let now = shown(&mut book, c.0, c.1, c.2)?;
        if !near(&was, &now) {
            off += super::dump::apart(was.strip_prefix("n:").unwrap_or(&was), now.strip_prefix("n:").unwrap_or(&now));
            out.note(|| format!("values: sheet {} {} ={}: Excel {was}, ours {now} (stored {})", c.0.0, c.3, c.4, c.5));
        }
    }
    out.add("values", off);
    out.add("values-lost", lost.len() as f64);
    if let Some(id) = lost.first() {
        out.note(|| format!("values-lost: {id} has a formula in Excel, not here"));
    }
    Ok(())
}

/// Numbers are equal to 14 digits: Excel stores the last bits of its own arithmetic.
fn near(a: &str, b: &str) -> bool {
    let n = |s: &str| s.strip_prefix("n:").and_then(|s| s.parse::<f64>().ok());
    match (n(a), n(b)) {
        (Some(a), Some(b)) => uo_jsnum::math::abs(a - b) <= uo_jsnum::math::abs(a) * 1e-14,
        _ => a == b,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shared_formula_moves_only_its_relative_references() {
        for (base, want) in [
            ("A2*$B$2+B$1+$A1", "B4*$B$2+C$1+$A3"),
            ("SUM(A2:A40)&\"A1\"", "SUM(B4:B42)&\"A1\""),
            ("LOG10(A1)+Taxa1+'A1'!A1+Tab_A1", "LOG10(B3)+Taxa1+'A1'!B3+Tab_A1"),
        ] {
            assert_eq!(shifted(base, 2, 1), want);
        }
        assert_eq!((column(0), column(26)), ("A".to_owned(), "AA".to_owned()));
    }
}
