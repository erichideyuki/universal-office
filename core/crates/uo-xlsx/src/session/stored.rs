//! Excel's undo (SH5 follow-up, [`crate::rules::SheetRules::ts_undo_reenters_text`] off): a step keeps each cell's
//! STORED content and undo/redo write it back as it was, without the entry rules. Measured in Excel 365 pt-BR (record
//! `core/docs/modules/uo-xlsx.md` "SH5 follow-ups"; `tests/oracle/excel-m3/results/restore.jsonl`): the undo of Clear
//! All, Clear Contents and Fill Down (a range or one cell) gives back every value bit for bit (17-digit numbers,
//! date-times past the second), texts as texts (`123`, `1/2`, `=1+1`, `VERDADEIRO`, `#N/D`), a number in a Text-format
//! cell as a number, a legacy formula as legacy (implicit intersection) and a CSE array as the array.
//!
//! The content travels in the step's text lanes ([`super::lanes`]) as a code (the TS rules keep the bar text there):
//!
//! | Code | Content |
//! |---|---|
//! | empty | no value and no formula (or no cell) |
//! | `<` | a cell of an array or data table that is not its anchor: left as it is while it still is one, emptied otherwise (its anchor fills it again) |
//! | the number's shortest round-trip text (`12`, `-0`, `0.30000000000000004`, `1.2345678901234568e+21`) | a number |
//! | `'` + the text | a text |
//! | `?0` / `?1` | a boolean |
//! | `#` + the error's `ERROR.TYPE` number | an error |
//! | `=` + the canonical formula | a formula (not an array) |
//! | `~` + flags (`a` array, `d` dynamic) + `[ref]` (a CSE area) + `=` + the canonical formula | an array formula |
//!
//! Numbers and formulas keep the lanes' compression (digits two per byte; the relative references of a filled
//! formula predicted from the cell above or to the left).

use uo_calc::engine::{CellInput, FormulaInput};
use uo_calc::{ErrorCode, JsString, Scalar};

use super::Session;

const LT: u16 = b'<' as u16;
const QUOTE: u16 = b'\'' as u16;
const BOOL: u16 = b'?' as u16;
const ERR: u16 = b'#' as u16;
const EQ: u16 = b'=' as u16;
const ARRAY: u16 = b'~' as u16;

const ERRORS: [ErrorCode; 16] = [
    ErrorCode::Null,
    ErrorCode::Div0,
    ErrorCode::Value,
    ErrorCode::Ref,
    ErrorCode::Name,
    ErrorCode::Num,
    ErrorCode::NA,
    ErrorCode::GettingData,
    ErrorCode::Spill,
    ErrorCode::Connect,
    ErrorCode::Blocked,
    ErrorCode::Unknown,
    ErrorCode::Field,
    ErrorCode::Calc,
    ErrorCode::Busy,
    ErrorCode::Python,
];

/// What a code restores.
#[derive(Debug)]
pub(crate) enum Stored {
    /// A member of an array or data table: left to its anchor.
    Member,
    /// The content to write (`None`: no value and no formula).
    Content(Option<CellInput>),
}

/// The code of a number: its shortest round-trip text (`-0` kept).
pub(crate) fn number_code(v: f64) -> Vec<u16> {
    if v == 0.0 && v.is_sign_negative() {
        return vec![u16::from(b'-'), u16::from(b'0')];
    }
    if let Some(d) = super::cell::int_edit_text(v) {
        return d;
    }
    uo_jsnum::format::to_js_string(v).encode_utf16().collect()
}

/// A number code back to the number (bit for bit: digits exactly, otherwise Rust's correctly rounded parse).
fn number_of(code: &[u16]) -> f64 {
    if let Some(n) = super::cell::plain_int_entry(code) {
        return n;
    }
    uo_jsnum::parse::to_number(&String::from_utf16_lossy(code))
}

/// Decodes a code (the table of the module).
pub(crate) fn decode(code: &[u16]) -> Stored {
    let Some((&first, rest)) = code.split_first() else { return Stored::Content(None) };
    let input = match first {
        LT if rest.is_empty() => return Stored::Member,
        QUOTE => CellInput::Text(JsString::from_utf16(rest)),
        BOOL => CellInput::Value(Scalar::Bool(rest.first() == Some(&u16::from(b'1')))),
        ERR => {
            let n = String::from_utf16_lossy(rest).parse::<usize>().unwrap_or(0);
            CellInput::Value(Scalar::Err(ERRORS.get(n.wrapping_sub(1)).copied().unwrap_or(ErrorCode::Value)))
        }
        EQ => CellInput::Formula(FormulaInput { text: JsString::from_utf16(rest), ..FormulaInput::default() }),
        ARRAY => {
            let eq = rest.iter().position(|&u| u == EQ).unwrap_or(rest.len());
            let (flags, text) = (&rest[..eq], rest.get(eq + 1..).unwrap_or(&[]));
            let r#ref = match (flags.iter().position(|&u| u == u16::from(b'[')), flags.iter().position(|&u| u == u16::from(b']'))) {
                (Some(a), Some(b)) if b > a => Some(JsString::from_utf16(&flags[a + 1..b])),
                _ => None,
            };
            CellInput::Formula(FormulaInput {
                text: JsString::from_utf16(text),
                array: flags.contains(&u16::from(b'a')),
                dynamic: flags.contains(&u16::from(b'd')),
                r#ref,
                ca: false,
            })
        }
        _ => CellInput::Value(Scalar::Num(number_of(code))),
    };
    Stored::Content(Some(input))
}

impl Session {
    /// The code of a cell's stored content (the module's table). Builds the engine where `barText` builds it (C5b-1).
    pub(crate) fn content_code(&mut self, vi: usize, col: u32, row: u32) -> Vec<u16> {
        if vi >= self.views.len() || col == 0 || row == 0 {
            return Vec::new();
        }
        let ix = self.ix(vi);
        let (r0, c0) = (row - 1, col - 1);
        if (self.has_formula_cell(vi, col, row) || self.has_arrays(vi) || self.book.engine.is_some())
            && self.ensure_engine().is_ok()
            && let Some(e) = self.book.engine.as_ref()
        {
            if let Some(rec) = e.formula_info(ix, r0, c0) {
                if rec.data_table {
                    return vec![LT];
                }
                let canon = e.formula_text(&self.book.store, ix, r0, c0).unwrap_or_default();
                let mut code = Vec::with_capacity(canon.as_js().units().count() + 2);
                if rec.array {
                    code.push(ARRAY);
                    code.push(u16::from(b'a'));
                    if rec.dynamic {
                        code.push(u16::from(b'd'));
                    } else if let Some(a) = rec.area {
                        let r = super::Rect { c1: a.c1 + 1, r1: a.r1 + 1, c2: a.c2 + 1, r2: a.r2 + 1 };
                        code.push(u16::from(b'['));
                        code.extend(super::ops::range_ref(&r).encode_utf16());
                        code.push(u16::from(b']'));
                    }
                }
                code.push(EQ);
                code.extend(canon.as_js().units());
                return code;
            }
            if e.owner_info(ix, r0, c0).is_some() {
                return vec![LT];
            }
        }
        if !self.cell_exists(vi, col, row) {
            return Vec::new();
        }
        let v = self.cell_value(ix, r0, c0);
        self.scalar_code(v)
    }

    /// The code of a constant (the module's table): what a cell holding just that value stores.
    pub(crate) fn scalar_code(&self, v: Scalar) -> Vec<u16> {
        match v {
            Scalar::Empty => Vec::new(),
            Scalar::Num(v) => number_code(v),
            v @ Scalar::Str(_) => {
                let mut code = vec![QUOTE];
                code.extend(self.scalar_units(&v));
                code
            }
            Scalar::Bool(b) => vec![BOOL, u16::from(if b { b'1' } else { b'0' })],
            Scalar::Err(e) => {
                let mut code = vec![ERR];
                code.extend((e as u8).to_string().encode_utf16());
                code
            }
        }
    }

    /// One cell of an undo/redo under Excel's rule: the stored content written back when it differs (the entry's
    /// path without the entry rules: no parse, no derived format — the step restores the style after). A cell of a
    /// multi-cell array or data table is not written, as an entry there is refused.
    pub(crate) fn restore_stored(&mut self, vi: usize, col: u32, row: u32, code: &[u16]) {
        if vi >= self.views.len() || col == 0 || row == 0 {
            return;
        }
        let target = decode(code);
        let ix = self.ix(vi);
        let (r0, c0) = (row - 1, col - 1);
        // what the cell holds now: a plain value is compared directly (the bulk path), anything else by its code
        let had_engine = self.book.engine.is_some();
        let rec = self.book.engine.as_ref().and_then(|e| e.formula_info(ix, r0, c0).or_else(|| e.owner_info(ix, r0, c0)));
        let same = match (&target, rec, had_engine) {
            (Stored::Content(None), None, true) => matches!(self.book.store.cell_value(ix, r0, c0), Ok(Scalar::Empty)),
            (Stored::Content(Some(CellInput::Value(Scalar::Num(n)))), None, true) => {
                matches!(self.book.store.cell_value(ix, r0, c0), Ok(Scalar::Num(x)) if x.to_bits() == n.to_bits())
            }
            _ => self.content_code(vi, col, row) == code,
        };
        if same {
            return;
        }
        // an array member that is not one now (an entry took its place): emptied, its anchor fills it again
        let input = match target {
            Stored::Member => None,
            Stored::Content(input) => input,
        };
        if self.ensure_engine().is_err() {
            return;
        }
        let Some(e) = self.book.engine.as_ref() else { return };
        // a multi-cell array or data table refuses the write, as an entry
        let rec = if had_engine { rec } else { e.formula_info(ix, r0, c0).or_else(|| e.owner_info(ix, r0, c0)) };
        // (the redo of a clear that held the whole array clears it: `clear_scope`)
        if rec.is_some_and(|r| {
            !r.dynamic
                && (r.data_table || (r.array && r.area.is_some_and(|a| a.r1 != a.r2 || a.c1 != a.c2)))
                && !(input.is_none() && self.in_clear_scope(r.area))
        }) {
            return;
        }
        let existed = self.cell_exists(vi, col, row);
        if existed {
            self.book.store.strip_meta(ix, r0, c0);
        }
        let formula = matches!(input, Some(CellInput::Formula(_)));
        let clear = input.is_none();
        if !clear && !existed {
            self.ensure_cell(vi, col, row);
        }
        let changes = {
            let crate::book::Book { engine, store, .. } = &mut self.book;
            let Some(e) = engine.as_mut() else { return };
            let set = match self.batch.as_mut() {
                Some(b) => e.set_cell_deferred(store, ix, r0, c0, input, &mut b.marks),
                None => e.set_cell(store, ix, r0, c0, input),
            };
            if set.is_err() {
                return;
            }
            // SH8 (Excel): a cleared cell over a line style stays, empty, with style 0
            if !self.opts.rules.ts_clear_drops_cell
                && clear
                && existed
                && store.get(ix, r0, c0).is_none()
                && store.default_style(ix, r0, c0) != 0
            {
                let _ = store.set_file_cell(ix, r0, c0, &uo_calc::FileCell::default());
            }
            if let Some(b) = self.batch.as_mut() {
                b.note(ix, r0, c0, formula);
                None
            } else {
                let Ok(c) = e.calculate(store, self.opts.clock, &mut self.random) else { return };
                if formula {
                    let _ = e.write_back(store, ix, r0, c0);
                }
                Some(c)
            }
        };
        if let Some(c) = changes {
            let _ = self.absorb_changes(&c);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Vec<u16> {
        s.encode_utf16().collect()
    }

    #[test]
    fn numbers_round_trip_bit_for_bit() {
        let mut vals = vec![0.0, -0.0, 1.0, -1.0, 0.1 + 0.2, 1.0 / 3.0, 12_345_678_901_234_567.0, 1.234_567_890_123_456_7e21, 5e-324];
        vals.extend([f64::MAX, f64::MIN_POSITIVE, -2.675, 45_672.123_456_789, 1e15, 1e16, 999_999_999_999_999.0, f64::INFINITY]);
        let mut x = 0x2545_F491_4F6C_DD1Du64;
        for _ in 0..20_000 {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            let v = f64::from_bits(x);
            if !v.is_nan() {
                vals.push(v);
            }
        }
        for v in vals {
            let code = number_code(v);
            assert!(!matches!(code.first(), Some(&(LT | QUOTE | BOOL | ERR | EQ | ARRAY))), "{v}");
            match decode(&code) {
                Stored::Content(Some(CellInput::Value(Scalar::Num(n)))) => assert_eq!(n.to_bits(), v.to_bits(), "{v}"),
                other => panic!("{v}: {other:?}"),
            }
        }
    }

    #[test]
    fn codes_decode() {
        assert!(matches!(decode(&[]), Stored::Content(None)));
        assert!(matches!(decode(&u("<")), Stored::Member));
        assert!(matches!(decode(&u("'<")), Stored::Content(Some(CellInput::Text(_)))));
        assert!(matches!(decode(&u("?1")), Stored::Content(Some(CellInput::Value(Scalar::Bool(true))))));
        assert!(matches!(decode(&u("?0")), Stored::Content(Some(CellInput::Value(Scalar::Bool(false))))));
        for (i, e) in ERRORS.iter().enumerate() {
            assert_eq!(*e as usize, i + 1);
            match decode(&u(&format!("#{}", *e as u8))) {
                Stored::Content(Some(CellInput::Value(Scalar::Err(x)))) => assert_eq!(x, *e),
                other => panic!("{e:?}: {other:?}"),
            }
        }
        match decode(&u("~a[C5:C6]=A7:A8*2")) {
            Stored::Content(Some(CellInput::Formula(f))) => {
                assert!(f.array && !f.dynamic);
                assert_eq!(f.r#ref.map(|r| r.as_js().to_string_lossy()), Some("C5:C6".to_owned()));
                assert_eq!(f.text.as_js().to_string_lossy(), "A7:A8*2");
            }
            other => panic!("{other:?}"),
        }
        match decode(&u("~ad=SEQUENCE(3)")) {
            Stored::Content(Some(CellInput::Formula(f))) => assert!(f.array && f.dynamic && f.r#ref.is_none()),
            other => panic!("{other:?}"),
        }
        match decode(&u("=A1=B1")) {
            Stored::Content(Some(CellInput::Formula(f))) => {
                assert!(!f.array);
                assert_eq!(f.text.as_js().to_string_lossy(), "A1=B1");
            }
            other => panic!("{other:?}"),
        }
    }
}
