//! The values Excel stored in the workbooks it saved, against a full recalculation: every formula and every cell its
//! array fills gives the stored value again, to the last bit. The distances are `SHEET!CELL`: the digits or characters that
//! are wrong ([`apart`]). `SHEET!CELL:circular` is a value of a circular reference with iteration, which moves on at every
//! calculation: it is compared with what Excel has after one more (`!recalculated`). A document with a random number, or a time without `@ now`, is compared in part: Excel would not give those
//! twice.

use uo_calc::engine::EngineOptions;
use uo_calc::locale::ValueLocale;
use uo_calc::store::NeedSst;
use uo_calc::{Area, RandomSource, SheetIx};
use uo_testkit::corpus::Case;
use uo_xlsx::book::{Book, ReadLimits};
use uo_xlsx::engine::build_engine;
use uo_xlsx::export;
use uo_xlsx::rules::SheetRules;

use super::clock;
use super::steps::{Value, apart, shown_value};
use crate::Outcome;

/// `docProps/app.xml` names Excel, or the document says so (`@ saved-by Excel`; `@ saved-by a script` for a file that
/// only claims it).
pub fn saved_by_excel(case: &Case) -> bool {
    match case.prop("saved-by") {
        Some(by) => by == "Excel",
        None => {
            let app = case.part("docProps/app.xml").and_then(|b| std::str::from_utf8(b).ok());
            app.is_some_and(|a| a.contains("<Application>Microsoft Excel</Application>"))
        }
    }
}

/// The value the file has for a cell.
pub fn stored(book: &mut Book, ix: SheetIx, row: u32, col: u32) -> Result<Value, String> {
    let v = match book.store.cell_value(ix, row, col) {
        Ok(v) => v,
        Err(NeedSst(i)) => {
            book.resolve_sst(i).map_err(|e| e.to_string())?;
            book.store.cell_value(ix, row, col).map_err(|_| "a shared string is missing")?
        }
    };
    Ok(shown_value(book, v))
}

/// Whether the value of a volatile formula cannot come again: a random number, or the time of a calculation the document
/// does not date (`@ now`).
fn moving(formula: &Option<uo_calc::strings::JsString>, now: bool) -> bool {
    let f = formula.as_ref().map_or(String::new(), |f| f.as_js().to_string_lossy());
    f.contains("RAND") || (!now && (f.contains("NOW(") || f.contains("TODAY(")))
}

/// The value Excel gives a cell when it opens the workbook and calculates all of it once: the `!recalculated` record, a line
/// `SHEET!CELL value` for each cell of a circular reference with iteration.
pub fn after_full_calculation<'a>(case: &'a Case, at: &str) -> Option<&'a str> {
    case.record("recalculated")?.lines().find_map(|l| l.strip_prefix(at)?.strip_prefix(' '))
}

/// False when the workbook has no formula.
pub fn check(case: &Case, out: &mut Outcome) -> Result<bool, String> {
    let mut book = export::open(&crate::pack::bytes(case)?, ReadLimits::default(), SheetRules::default()).map_err(|e| e.to_string())?;
    book.load_all().map_err(|e| e.to_string())?;
    let options = EngineOptions::new(ValueLocale::pt_br());
    build_engine(&mut book, &options).map_err(|e| e.to_string())?;
    let now = case.prop("now").is_some();
    let mut cells = Vec::new();
    {
        let engine = book.engine.as_ref().ok_or("no engine")?;
        for i in 0..book.store.sheets.len() {
            let sheet = SheetIx(u32::try_from(i).map_err(|e| e.to_string())?);
            let all = Area { sheet, r1: 0, c1: 0, r2: uo_calc::MAX_ROW, c2: uo_calc::MAX_COL };
            book.store.each(all, |r, c, _| {
                if let Some(f) = engine.formula_info(sheet, r, c).or_else(|| engine.owner_info(sheet, r, c)) {
                    cells.push((sheet, r, c, f.volatile && moving(&engine.formula_text(&book.store, f.sheet, f.row, f.col), now)));
                }
            });
        }
    }
    if cells.is_empty() {
        return Ok(false);
    }
    let excel = cells.iter().map(|&(s, r, c, _)| stored(&mut book, s, r, c)).collect::<Result<Vec<_>, _>>()?;
    let mut engine = book.engine.take().ok_or("no engine")?;
    engine.recalc(&mut book.store, clock(case)?, &mut RandomSource::seeded(7)).map_err(|e| format!("{e:?}"))?;
    let turning = if book.workbook.calc_pr.as_ref().is_some_and(|c| c.iterate) { engine.circular() } else { Vec::new() };
    for (&(sheet, r, c, moving), excel) in cells.iter().zip(excel) {
        if moving {
            out.in_part = true;
            continue;
        }
        let at = format!("{}!{}{}", book.workbook.sheets[sheet.0 as usize].name, uo_calc::a1::col_to_letters(c), r + 1);
        // a key holds no space and no `=`
        let key = at.replace(|c| uo_jsnum::text::is_js_space(c) || c == '=', "_");
        if turning.contains(&(sheet, r, c)) {
            let ours = engine.value(&book.store, sheet, r, c).map(|v| shown_value(&book, v).to_string()).unwrap_or_default();
            match after_full_calculation(case, &at) {
                Some(excel) if excel == ours => {}
                excel => {
                    out.in_part |= excel.is_none();
                    out.add(format!("{key}:circular"), 1.0);
                    out.note(|| format!("{at} is of a circular reference that moves on: {ours}, Excel {}", excel.unwrap_or("not asked")));
                }
            }
            continue;
        }
        let v = engine.value(&book.store, sheet, r, c).ok_or("a formula without a value")?;
        let ours = shown_value(&book, v);
        if ours != excel {
            let f = engine.formula_text(&book.store, sheet, r, c).map(|t| t.as_js().to_string_lossy());
            out.add(key, apart(&ours, &excel));
            out.note(|| format!("{at} ={} is {ours}, Excel {excel}", f.unwrap_or_default()));
        }
    }
    if cells.iter().all(|c| c.3) {
        return Err("nothing to compare: every formula is a random number or a time".into());
    }
    Ok(true)
}
