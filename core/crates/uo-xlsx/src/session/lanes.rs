//! SH5 — the compact storage of the cells of an undo step (record "SH5 — compact undo (as built)" of
//! `core/docs/modules/uo-xlsx.md`).
//!
//! A step keeps what the TS change set keeps per touched cell (the edit text, `cell.style`, whether the cell existed),
//! before and after the operation; undo and redo re-enter those texts exactly as before. Only the representation
//! changed: instead of one record per cell (≈ 130 B with the two sides), the cells of one sheet of a step are
//!
//! - **positions**: the visiting order as row-major rectangles `(c1, r1, w, h)` (delta-coded varints), so a range
//!   costs a few bytes whatever its size and an arbitrary list (Replace All hits) ≈ 3 B per isolated cell;
//! - per side, three **lanes** of runs: the texts, the styles and the existence. A text is one of: empty, the same as
//!   the other side at the same position (after only), the same as the previous cell, the cell above or to the left
//!   with its relative A1 references moved by one row/column (a Fill, a pasted block of formulas, a column of the same
//!   constant), a repeat of a recent literal, or a literal (number-like texts packed two characters per byte, Latin-1
//!   one byte per character, anything else UTF-16). Styles and existence are run-length coded, with "as the other
//!   side" runs.
//!
//! Every predictor is a pure function of what was decoded before it (the reference mover reads only the text), and
//! the encoder keeps a prediction only when it reproduces the text exactly, so decoding gives back the recorded
//! texts bit for bit — the semantic content the parity facets compare.

use super::history::CellSnap;

// ---------------------------------------------------------------- byte streams

fn put(out: &mut Vec<u8>, mut v: u64) {
    while v >= 0x80 {
        out.push((v & 0x7f) as u8 | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

fn zigzag(v: i64) -> u64 {
    ((v << 1) ^ (v >> 63)) as u64
}

fn unzigzag(v: u64) -> i64 {
    ((v >> 1) as i64) ^ -((v & 1) as i64)
}

/// A reader over one section (never panics: a short stream reads zeros).
#[derive(Clone, Copy)]
struct Rd<'a> {
    b: &'a [u8],
    i: usize,
}

impl<'a> Rd<'a> {
    fn new(b: &'a [u8]) -> Self {
        Rd { b, i: 0 }
    }

    fn var(&mut self) -> u64 {
        let mut v = 0u64;
        let mut s = 0u32;
        while let Some(&x) = self.b.get(self.i) {
            self.i += 1;
            if s < 64 {
                v |= u64::from(x & 0x7f) << s;
            }
            if x & 0x80 == 0 {
                break;
            }
            s += 7;
        }
        v
    }

    fn byte(&mut self) -> u8 {
        let x = self.b.get(self.i).copied().unwrap_or(0);
        self.i += 1;
        x
    }

    fn u64le(&mut self) -> u64 {
        let mut v = 0u64;
        for k in 0..8 {
            v |= u64::from(self.byte()) << (8 * k);
        }
        v
    }
}

// ---------------------------------------------------------------- positions

/// Where a cell sits in its rectangle of the position stream.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Geo {
    /// 1-based column.
    pub col: u32,
    /// 1-based row.
    pub row: u32,
    /// Column index inside the rectangle.
    j: u32,
    /// Row index inside the rectangle.
    k: u32,
    /// The first cell of a rectangle.
    first: bool,
}

/// A rectangle being grown from the visiting order.
#[derive(Clone, Copy)]
struct Seg {
    c1: u32,
    r1: u32,
    w: u32,
    filled: u64,
}

struct PosEnc {
    out: Vec<u8>,
    seg: Option<Seg>,
    last_row: u32,
    col_end: u32,
}

impl PosEnc {
    fn emit(&mut self, c1: u32, r1: u32, w: u32, h: u32) {
        put(&mut self.out, zigzag(i64::from(r1) - i64::from(self.last_row)));
        put(&mut self.out, zigzag(i64::from(c1) - i64::from(self.col_end)));
        put(&mut self.out, (u64::from(w - 1) << 1) | u64::from(h > 1));
        if h > 1 {
            put(&mut self.out, u64::from(h - 1));
        }
        self.last_row = r1.saturating_add(h - 1);
        self.col_end = c1.saturating_add(w);
    }

    fn flush(&mut self) {
        let Some(s) = self.seg.take() else { return };
        let w = u64::from(s.w);
        let full = s.filled / w;
        let rem = s.filled % w;
        if full > 0 {
            self.emit(s.c1, s.r1, s.w, u32::try_from(full).unwrap_or(u32::MAX));
        }
        if rem > 0 {
            let r = u64::from(s.r1) + full;
            self.emit(s.c1, u32::try_from(r).unwrap_or(u32::MAX), u32::try_from(rem).unwrap_or(u32::MAX), 1);
        }
    }

    fn push(&mut self, c: u32, r: u32) {
        if let Some(s) = self.seg.as_mut() {
            let w = u64::from(s.w);
            // the first row still open: the next column widens the rectangle
            if s.filled == w && u64::from(c) == u64::from(s.c1) + w && r == s.r1 && s.w < u32::MAX {
                s.w += 1;
                s.filled += 1;
                return;
            }
            let (ec, er) = (u64::from(s.c1) + s.filled % w, u64::from(s.r1) + s.filled / w);
            if u64::from(c) == ec && u64::from(r) == er {
                s.filled += 1;
                return;
            }
            self.flush();
        }
        self.seg = Some(Seg { c1: c, r1: r, w: 1, filled: 1 });
    }
}

/// The position stream of a visiting order.
fn encode_positions(at: &[(u32, u32)]) -> Vec<u8> {
    let mut e = PosEnc { out: Vec::new(), seg: None, last_row: 0, col_end: 0 };
    for &(c, r) in at {
        e.push(c, r);
    }
    e.flush();
    e.out
}

/// The cells of a position stream, in order.
struct PosIter<'a> {
    rd: Rd<'a>,
    left: u64,
    c1: u32,
    r1: u32,
    w: u32,
    j: u32,
    k: u32,
    first: bool,
    last_row: u32,
    col_end: u32,
}

impl<'a> PosIter<'a> {
    fn new(b: &'a [u8]) -> Self {
        PosIter { rd: Rd::new(b), left: 0, c1: 0, r1: 0, w: 1, j: 0, k: 0, first: false, last_row: 0, col_end: 0 }
    }

    fn next(&mut self) -> Option<Geo> {
        if self.left == 0 {
            if self.rd.i >= self.rd.b.len() {
                return None;
            }
            let r1 = i64::from(self.last_row) + unzigzag(self.rd.var());
            let c1 = i64::from(self.col_end) + unzigzag(self.rd.var());
            let wh = self.rd.var();
            let w = (wh >> 1) + 1;
            let h = if wh & 1 == 1 { self.rd.var() + 1 } else { 1 };
            self.c1 = u32::try_from(c1).unwrap_or(0);
            self.r1 = u32::try_from(r1).unwrap_or(0);
            self.w = u32::try_from(w).unwrap_or(1);
            let h32 = u32::try_from(h).unwrap_or(1);
            self.last_row = self.r1.saturating_add(h32 - 1);
            self.col_end = self.c1.saturating_add(self.w);
            self.left = w.saturating_mul(h);
            self.j = 0;
            self.k = 0;
            self.first = true;
        } else {
            self.first = false;
            self.j += 1;
            if self.j == self.w {
                self.j = 0;
                self.k += 1;
            }
        }
        self.left -= 1;
        Some(Geo { col: self.c1.saturating_add(self.j), row: self.r1.saturating_add(self.k), j: self.j, k: self.k, first: self.first })
    }
}

// ---------------------------------------------------------------- the reference mover (a predictor)

fn is_alpha(u: u16) -> bool {
    (u16::from(b'A')..=u16::from(b'Z')).contains(&u) || (u16::from(b'a')..=u16::from(b'z')).contains(&u)
}

fn is_digit(u: u16) -> bool {
    (u16::from(b'0')..=u16::from(b'9')).contains(&u)
}

fn is_word(u: u16) -> bool {
    is_alpha(u) || is_digit(u) || u == u16::from(b'_') || u == u16::from(b'.') || u == u16::from(b'$') || u >= 0x80
}

/// The A1 reference at `i` (`$`? 1-3 letters `$`? 1-7 digits, not followed by a word character or `(`):
/// `(col, col_abs, row, row_abs, end)`.
fn ref_at(t: &[u16], i: usize) -> Option<(u32, bool, u32, bool, usize)> {
    let mut p = i;
    let col_abs = t.get(p) == Some(&u16::from(b'$'));
    if col_abs {
        p += 1;
    }
    let mut col = 0u32;
    let mut n = 0;
    while let Some(&u) = t.get(p) {
        if !is_alpha(u) || n == 3 {
            break;
        }
        col = col * 26 + u32::from((u | 0x20) - u16::from(b'a') + 1);
        p += 1;
        n += 1;
    }
    if n == 0 {
        return None;
    }
    let row_abs = t.get(p) == Some(&u16::from(b'$'));
    if row_abs {
        p += 1;
    }
    let mut row = 0u32;
    let mut d = 0;
    while let Some(&u) = t.get(p) {
        if !is_digit(u) || d == 7 {
            break;
        }
        row = row * 10 + u32::from(u - u16::from(b'0'));
        p += 1;
        d += 1;
    }
    if d == 0 || t.get(p).is_some_and(|&u| is_word(u) || u == u16::from(b'(')) {
        return None;
    }
    Some((col, col_abs, row, row_abs, p))
}

fn push_col(out: &mut Vec<u16>, mut col: u32) {
    let at = out.len();
    while col > 0 {
        let r = (col - 1) % 26;
        out.insert(at, u16::from(b'A') + u16::try_from(r).unwrap_or(0));
        col = (col - 1) / 26;
    }
}

fn push_num(out: &mut Vec<u16>, v: u32) {
    let at = out.len();
    let mut v = v;
    loop {
        out.insert(at, u16::from(b'0') + u16::try_from(v % 10).unwrap_or(0));
        v /= 10;
        if v == 0 {
            break;
        }
    }
}

/// `t` with the relative A1 references of a formula moved by `dr` rows and `dc` columns (a constant stays as it is);
/// `false` when a moved reference leaves the sheet. Only a predictor: a lexical scan (string literals and quoted
/// sheet names skipped), deterministic, whose result the encoder keeps only when it equals the next text.
fn shift_refs(t: &[u16], dr: u32, dc: u32, out: &mut Vec<u16>) -> bool {
    out.clear();
    if t.first() != Some(&u16::from(b'=')) {
        out.extend_from_slice(t);
        return true;
    }
    let mut i = 0;
    while i < t.len() {
        let u = t[i];
        if u == u16::from(b'"') || u == u16::from(b'\'') {
            // a literal or a quoted name: copied up to its closing quote (a doubled quote stays inside)
            out.push(u);
            i += 1;
            while i < t.len() {
                out.push(t[i]);
                if t[i] == u {
                    if t.get(i + 1) == Some(&u) {
                        out.push(u);
                        i += 2;
                        continue;
                    }
                    i += 1;
                    break;
                }
                i += 1;
            }
            continue;
        }
        let boundary = i == 0 || !is_word(t[i - 1]);
        if boundary
            && (u == u16::from(b'$') || is_alpha(u))
            && let Some((col, ca, row, ra, end)) = ref_at(t, i)
        {
            let col = if ca { col } else { col.saturating_add(dc) };
            let row = if ra { row } else { row.saturating_add(dr) };
            if col > 16_384 || row > 1_048_576 {
                return false;
            }
            if ca {
                out.push(u16::from(b'$'));
            }
            push_col(out, col);
            if ra {
                out.push(u16::from(b'$'));
            }
            push_num(out, row);
            i = end;
            continue;
        }
        // the rest of a word is copied whole (no reference starts inside a name)
        out.push(u);
        i += 1;
        if is_alpha(u) || is_digit(u) {
            while i < t.len() && is_word(t[i]) {
                out.push(t[i]);
                i += 1;
            }
        }
    }
    true
}

// ---------------------------------------------------------------- literals

/// Number-like texts: two characters per byte.
const NIBBLES: [u8; 16] = *b"0123456789,.-/: ";

fn nibble(u: u16) -> Option<u8> {
    let b = u8::try_from(u).ok()?;
    NIBBLES.iter().position(|&x| x == b).and_then(|p| u8::try_from(p).ok())
}

const FORM_NIBBLE: u64 = 0;
const FORM_LATIN1: u64 = 1;
const FORM_UTF16: u64 = 2;

fn put_literal(out: &mut Vec<u8>, t: &[u16]) {
    let len = t.len() as u64;
    if t.iter().all(|&u| nibble(u).is_some()) {
        put(out, (len << 2) | FORM_NIBBLE);
        for pair in t.chunks(2) {
            let hi = nibble(pair[0]).unwrap_or(0);
            let lo = pair.get(1).and_then(|&u| nibble(u)).unwrap_or(0);
            out.push((hi << 4) | lo);
        }
    } else if t.iter().all(|&u| u < 0x100) {
        put(out, (len << 2) | FORM_LATIN1);
        out.extend(t.iter().map(|&u| u8::try_from(u).unwrap_or(0)));
    } else {
        put(out, (len << 2) | FORM_UTF16);
        for &u in t {
            out.extend_from_slice(&u.to_le_bytes());
        }
    }
}

fn read_literal(rd: &mut Rd<'_>, out: &mut Vec<u16>) {
    out.clear();
    let h = rd.var();
    let len = usize::try_from(h >> 2).unwrap_or(0).min(rd.b.len().saturating_mul(2));
    match h & 3 {
        FORM_NIBBLE => {
            for k in 0..len {
                let b = if k.is_multiple_of(2) { rd.b.get(rd.i).copied().unwrap_or(0) >> 4 } else { rd.byte() & 0x0f };
                out.push(u16::from(NIBBLES[usize::from(b)]));
            }
            if len % 2 == 1 {
                rd.i += 1;
            }
        }
        FORM_LATIN1 => {
            for _ in 0..len {
                out.push(u16::from(rd.byte()));
            }
        }
        _ => {
            for _ in 0..len {
                let lo = rd.byte();
                let hi = rd.byte();
                out.push(u16::from_le_bytes([lo, hi]));
            }
        }
    }
}

fn text_hash(t: &[u16]) -> usize {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &u in t {
        h = (h ^ u64::from(u)).wrapping_mul(0x0100_0000_01b3);
    }
    (h ^ (h >> 29)) as usize
}

/// Slots of the recent-literal table (direct-mapped: a bounded memory while encoding).
const DICT_SLOTS: usize = 4096;

// ---------------------------------------------------------------- the text context (shared by encoder and decoder)

/// The texts a predictor may read: the previous cell and the row above in the rectangle (the buffers are reused).
#[derive(Default)]
struct Rows {
    prev: Vec<u16>,
    has_prev: bool,
    above: Vec<Vec<u16>>,
    above_n: usize,
    cur: Vec<Vec<u16>>,
    cur_n: usize,
}

impl Rows {
    fn start(&mut self, g: Geo) {
        if g.first {
            self.above_n = 0;
            self.cur_n = 0;
        } else if g.j == 0 {
            std::mem::swap(&mut self.above, &mut self.cur);
            self.above_n = self.cur_n;
            self.cur_n = 0;
        }
    }

    fn above_of(&self, g: Geo) -> Option<&[u16]> {
        let j = g.j as usize;
        (g.k > 0 && j < self.above_n).then(|| self.above[j].as_slice())
    }

    fn left_of(&self, g: Geo) -> Option<&[u16]> {
        (g.j > 0 && self.has_prev).then_some(self.prev.as_slice())
    }

    /// Records the text of the cell (`start` called before).
    fn end(&mut self, t: &[u16]) {
        self.prev.clear();
        self.prev.extend_from_slice(t);
        self.has_prev = true;
        match self.cur.get_mut(self.cur_n) {
            Some(v) => {
                v.clear();
                v.extend_from_slice(t);
            }
            None => self.cur.push(t.to_vec()),
        }
        self.cur_n += 1;
    }
}

const K_EMPTY: u8 = 0;
const K_OTHER: u8 = 1;
const K_PREV: u8 = 2;
const K_UP: u8 = 3;
const K_LEFT: u8 = 4;
const K_LIT: u8 = 5;
const K_DICT: u8 = 6;

// ---------------------------------------------------------------- lane encoder

/// One side of the cells while it is being recorded.
pub(crate) struct LaneEnc {
    text: Vec<u8>,
    style: Vec<u8>,
    exists: Vec<u8>,
    // text run
    kind: u8,
    n: u64,
    scratch: Vec<u8>,
    rows: Rows,
    tmp: Vec<u16>,
    lits: u64,
    dict: Vec<(u64, Vec<u16>)>,
    // style run: (kind, payload)
    s_kind: u8,
    s_val: u64,
    s_n: u64,
    // existence run
    e_kind: u8,
    e_n: u64,
}

const S_NONE: u8 = 0;
const S_OTHER: u8 = 1;
const S_INT: u8 = 2;
const S_RAW: u8 = 3;

const E_NO: u8 = 0;
const E_YES: u8 = 1;
const E_OTHER: u8 = 2;

fn style_int(v: f64) -> Option<u64> {
    if !(0.0..4_294_967_296.0).contains(&v) || v.fract() != 0.0 {
        return None;
    }
    let i = uo_jsnum::conv::to_uint32(v);
    (f64::from(i).to_bits() == v.to_bits()).then_some(u64::from(i))
}

fn same_bits(a: Option<f64>, b: Option<f64>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(x), Some(y)) => x.to_bits() == y.to_bits(),
        _ => false,
    }
}

impl LaneEnc {
    fn new() -> Self {
        LaneEnc {
            text: Vec::new(),
            style: Vec::new(),
            exists: Vec::new(),
            kind: 0,
            n: 0,
            scratch: Vec::new(),
            rows: Rows::default(),
            tmp: Vec::new(),
            lits: 0,
            dict: Vec::new(),
            s_kind: 0,
            s_val: 0,
            s_n: 0,
            e_kind: 0,
            e_n: 0,
        }
    }

    fn holds(&mut self, kind: u8, g: Geo, t: &[u16], other: Option<&CellSnap>) -> bool {
        match kind {
            K_EMPTY => t.is_empty(),
            K_OTHER => other.is_some_and(|o| o.edit == t),
            K_PREV => self.rows.has_prev && self.rows.prev == t,
            K_UP => match self.rows.above_of(g) {
                Some(a) if a.first() == Some(&u16::from(b'=')) => shift_refs(a, 1, 0, &mut self.tmp) && self.tmp == t,
                Some(a) => a == t,
                None => false,
            },
            K_LEFT => match self.rows.left_of(g) {
                Some(l) if l.first() == Some(&u16::from(b'=')) => shift_refs(l, 0, 1, &mut self.tmp) && self.tmp == t,
                Some(_) => false, // a constant equal to its left neighbour is K_PREV
                None => false,
            },
            _ => false,
        }
    }

    fn close_text(&mut self) {
        if self.n > 0 {
            put(&mut self.text, (self.n << 3) | u64::from(self.kind));
            self.text.append(&mut self.scratch);
            self.n = 0;
        }
    }

    fn text_op(&mut self, kind: u8) {
        if self.n > 0 && self.kind != kind {
            self.close_text();
        }
        self.kind = kind;
        self.n += 1;
    }

    fn push_text(&mut self, g: Geo, t: &[u16], other: Option<&CellSnap>) {
        self.rows.start(g);
        let open = self.n > 0 && self.kind < K_LIT && self.holds(self.kind, g, t, other);
        if open {
            self.n += 1;
        } else if let Some(k) = [K_EMPTY, K_OTHER, K_PREV, K_UP, K_LEFT].into_iter().find(|&k| self.holds(k, g, t, other)) {
            self.text_op(k);
        } else {
            let h = text_hash(t);
            let slot = h % DICT_SLOTS;
            match self.dict.get(slot) {
                Some((ord, s)) if s.as_slice() == t => {
                    let ord = *ord;
                    self.text_op(K_DICT);
                    put(&mut self.scratch, ord);
                }
                _ => {
                    self.text_op(K_LIT);
                    put_literal(&mut self.scratch, t);
                    if self.dict.is_empty() {
                        self.dict.resize(DICT_SLOTS, (u64::MAX, Vec::new()));
                    }
                    if let Some(s) = self.dict.get_mut(slot) {
                        s.0 = self.lits;
                        s.1.clear();
                        s.1.extend_from_slice(t);
                    }
                    self.lits += 1;
                }
            }
        }
        self.rows.end(t);
    }

    fn push_style(&mut self, v: Option<f64>, other: Option<&CellSnap>) {
        let as_other = other.is_some_and(|o| same_bits(o.style, v));
        let (lk, lv) = match v {
            None => (S_NONE, 0),
            Some(x) => match style_int(x) {
                Some(i) => (S_INT, i),
                None => (S_RAW, x.to_bits()),
            },
        };
        // the open run goes on when it holds; a new one prefers "as the other side"
        if self.s_n > 0 && ((self.s_kind == S_OTHER && as_other) || (self.s_kind == lk && self.s_val == lv)) {
            self.s_n += 1;
            return;
        }
        self.close_style();
        (self.s_kind, self.s_val) = if as_other { (S_OTHER, 0) } else { (lk, lv) };
        self.s_n = 1;
    }

    fn close_style(&mut self) {
        if self.s_n > 0 {
            put(&mut self.style, (self.s_n << 2) | u64::from(self.s_kind));
            match self.s_kind {
                S_INT => put(&mut self.style, self.s_val),
                S_RAW => self.style.extend_from_slice(&self.s_val.to_le_bytes()),
                _ => {}
            }
            self.s_n = 0;
        }
    }

    fn push_exists(&mut self, v: bool, other: Option<&CellSnap>) {
        let as_other = other.is_some_and(|o| o.exists == v);
        let lk = if v { E_YES } else { E_NO };
        if self.e_n > 0 && ((self.e_kind == E_OTHER && as_other) || self.e_kind == lk) {
            self.e_n += 1;
            return;
        }
        self.close_exists();
        self.e_kind = if as_other { E_OTHER } else { lk };
        self.e_n = 1;
    }

    fn close_exists(&mut self) {
        if self.e_n > 0 {
            put(&mut self.exists, (self.e_n << 2) | u64::from(self.e_kind));
            self.e_n = 0;
        }
    }

    /// One cell (`other`: the same cell on the before side, when this is the after side).
    pub(crate) fn push(&mut self, g: Geo, c: &CellSnap, other: Option<&CellSnap>) {
        self.push_text(g, &c.edit, other);
        self.push_style(c.style, other);
        self.push_exists(c.exists, other);
    }

    fn finish(mut self) -> [Vec<u8>; 3] {
        self.close_text();
        self.close_style();
        self.close_exists();
        [self.text, self.style, self.exists]
    }
}

// ---------------------------------------------------------------- lane decoder

struct LaneDec<'a> {
    text: Rd<'a>,
    style: Rd<'a>,
    exists: Rd<'a>,
    kind: u8,
    n: u64,
    s_kind: u8,
    s_val: u64,
    s_n: u64,
    e_kind: u8,
    e_n: u64,
    rows: Rows,
    lit_at: Vec<u32>,
    tmp: Vec<u16>,
    cell: CellSnap,
}

impl<'a> LaneDec<'a> {
    fn new(text: &'a [u8], style: &'a [u8], exists: &'a [u8]) -> Self {
        LaneDec {
            text: Rd::new(text),
            style: Rd::new(style),
            exists: Rd::new(exists),
            kind: 0,
            n: 0,
            s_kind: 0,
            s_val: 0,
            s_n: 0,
            e_kind: 0,
            e_n: 0,
            rows: Rows::default(),
            lit_at: Vec::new(),
            tmp: Vec::new(),
            cell: CellSnap { col: 0, row: 0, edit: Vec::new(), style: None, exists: false },
        }
    }

    fn literal_at(&mut self, at: usize) {
        let mut rd = Rd { b: self.text.b, i: at };
        read_literal(&mut rd, &mut self.cell.edit);
    }

    fn next(&mut self, g: Geo, other: Option<&CellSnap>) {
        self.rows.start(g);
        if self.n == 0 {
            let h = self.text.var();
            self.kind = u8::try_from(h & 7).unwrap_or(K_EMPTY);
            self.n = (h >> 3).max(1);
        }
        self.n -= 1;
        match self.kind {
            K_OTHER => {
                self.cell.edit.clear();
                if let Some(o) = other {
                    self.cell.edit.extend_from_slice(&o.edit);
                }
            }
            K_PREV => {
                self.cell.edit.clear();
                self.cell.edit.extend_from_slice(&self.rows.prev);
            }
            K_UP => {
                let src = self.rows.above_of(g).unwrap_or(&[]);
                let _ = shift_refs(src, 1, 0, &mut self.tmp);
                std::mem::swap(&mut self.cell.edit, &mut self.tmp);
            }
            K_LEFT => {
                let src = self.rows.left_of(g).unwrap_or(&[]);
                let _ = shift_refs(src, 0, 1, &mut self.tmp);
                std::mem::swap(&mut self.cell.edit, &mut self.tmp);
            }
            K_LIT => {
                self.lit_at.push(u32::try_from(self.text.i).unwrap_or(u32::MAX));
                let mut rd = self.text;
                read_literal(&mut rd, &mut self.cell.edit);
                self.text = rd;
            }
            K_DICT => {
                let ord = self.text.var();
                let at = usize::try_from(ord).ok().and_then(|o| self.lit_at.get(o)).copied().unwrap_or(u32::MAX);
                self.literal_at(at as usize);
            }
            _ => self.cell.edit.clear(),
        }
        self.rows.end(&self.cell.edit);
        // style
        if self.s_n == 0 {
            let h = self.style.var();
            self.s_kind = u8::try_from(h & 3).unwrap_or(S_NONE);
            self.s_n = (h >> 2).max(1);
            self.s_val = match self.s_kind {
                S_INT => self.style.var(),
                S_RAW => self.style.u64le(),
                _ => 0,
            };
        }
        self.s_n -= 1;
        self.cell.style = match self.s_kind {
            S_OTHER => other.and_then(|o| o.style),
            S_INT => Some(f64::from(u32::try_from(self.s_val).unwrap_or(u32::MAX))),
            S_RAW => Some(f64::from_bits(self.s_val)),
            _ => None,
        };
        // existence
        if self.e_n == 0 {
            let h = self.exists.var();
            self.e_kind = u8::try_from(h & 3).unwrap_or(E_NO);
            self.e_n = (h >> 2).max(1);
        }
        self.e_n -= 1;
        self.cell.exists = match self.e_kind {
            E_OTHER => other.is_some_and(|o| o.exists),
            E_YES => true,
            _ => false,
        };
        self.cell.col = g.col;
        self.cell.row = g.row;
    }
}

// ---------------------------------------------------------------- the cells of one sheet of a step

/// The cells of one sheet of an undo step: positions + the before and after lanes in one buffer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Cells {
    n: u64,
    buf: Box<[u8]>,
    /// Starts of: positions, before text/style/exists, after text/style/exists.
    off: [u32; 7],
}

impl Cells {
    /// Number of cells.
    pub(crate) fn len(&self) -> usize {
        usize::try_from(self.n).unwrap_or(usize::MAX)
    }

    /// Heap bytes.
    pub(crate) fn heap_bytes(&self) -> usize {
        self.buf.len()
    }

    fn section(&self, k: usize) -> &[u8] {
        let a = self.off[k] as usize;
        let b = self.off.get(k + 1).map_or(self.buf.len(), |&x| x as usize);
        self.buf.get(a..b).unwrap_or(&[])
    }

    /// The cells of one side, in the recorded order.
    pub(crate) fn cursor(&self, after: bool) -> Cursor<'_> {
        Cursor {
            pos: PosIter::new(self.section(0)),
            before: LaneDec::new(self.section(1), self.section(2), self.section(3)),
            after: after.then(|| LaneDec::new(self.section(4), self.section(5), self.section(6))),
            left: self.n,
        }
    }

    /// The cells of one side as records.
    pub(crate) fn snaps(&self, after: bool) -> Vec<CellSnap> {
        let mut c = self.cursor(after);
        let mut out = Vec::with_capacity(self.len());
        while let Some(x) = c.next() {
            out.push(x.clone());
        }
        out
    }
}

/// Reads one side of [`Cells`] cell by cell (the after side decodes the before side alongside: its "as the other side"
/// runs read it).
pub(crate) struct Cursor<'a> {
    pos: PosIter<'a>,
    before: LaneDec<'a>,
    after: Option<LaneDec<'a>>,
    left: u64,
}

impl Cursor<'_> {
    /// The next cell of the side.
    pub(crate) fn next(&mut self) -> Option<&CellSnap> {
        if self.left == 0 {
            return None;
        }
        self.left -= 1;
        let g = self.pos.next()?;
        self.before.next(g, None);
        match self.after.as_mut() {
            Some(a) => {
                a.next(g, Some(&self.before.cell));
                Some(&a.cell)
            }
            None => Some(&self.before.cell),
        }
    }
}

/// The cells of a step while the operation runs: the positions and the before side.
pub(crate) struct Pending {
    pos: Vec<u8>,
    n: u64,
    before: [Vec<u8>; 3],
}

impl Pending {
    /// Records the before side: `snap(col, row)` gives each cell in the visiting order `at`.
    pub(crate) fn record(at: &[(u32, u32)], mut snap: impl FnMut(u32, u32) -> CellSnap) -> Pending {
        let pos = encode_positions(at);
        let mut enc = LaneEnc::new();
        let mut it = PosIter::new(&pos);
        while let Some(g) = it.next() {
            let c = snap(g.col, g.row);
            enc.push(g, &c, None);
        }
        Pending { before: enc.finish(), pos, n: at.len() as u64 }
    }

    /// Records the after side; `same` is true when every cell kept its edit text and style (`==`, the TS test).
    pub(crate) fn finish(self, mut snap: impl FnMut(u32, u32) -> CellSnap) -> (Cells, bool) {
        let mut enc = LaneEnc::new();
        let mut same = true;
        {
            let mut it = PosIter::new(&self.pos);
            let [bt, bs, be] = &self.before;
            let mut dec = LaneDec::new(bt, bs, be);
            while let Some(g) = it.next() {
                dec.next(g, None);
                let c = snap(g.col, g.row);
                same = same && dec.cell.edit == c.edit && dec.cell.style == c.style;
                enc.push(g, &c, Some(&dec.cell));
            }
        }
        let after = enc.finish();
        let parts = [&self.pos, &self.before[0], &self.before[1], &self.before[2], &after[0], &after[1], &after[2]];
        let total: usize = parts.iter().map(|p| p.len()).sum();
        let mut buf = Vec::with_capacity(total);
        let mut off = [0u32; 7];
        for (k, p) in parts.iter().enumerate() {
            off[k] = u32::try_from(buf.len()).unwrap_or(u32::MAX);
            buf.extend_from_slice(p);
        }
        (Cells { n: self.n, buf: buf.into_boxed_slice(), off }, same)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Vec<u16> {
        s.encode_utf16().collect()
    }

    fn cell(col: u32, row: u32, edit: &str, style: Option<f64>, exists: bool) -> CellSnap {
        CellSnap { col, row, edit: u(edit), style, exists }
    }

    fn round_trip(at: &[(u32, u32)], before: &[CellSnap], after: &[CellSnap]) -> Cells {
        let mut i = 0;
        let p = Pending::record(at, |c, r| {
            let x = before[i].clone();
            assert_eq!((x.col, x.row), (c, r));
            i += 1;
            x
        });
        let mut k = 0;
        let (cells, same) = p.finish(|c, r| {
            let x = after[k].clone();
            assert_eq!((x.col, x.row), (c, r));
            k += 1;
            x
        });
        // compared bit for bit (a NaN style is not `==` itself)
        type Key = Vec<(u32, u32, Vec<u16>, Option<u64>, bool)>;
        let key =
            |v: &[CellSnap]| -> Key { v.iter().map(|c| (c.col, c.row, c.edit.clone(), c.style.map(f64::to_bits), c.exists)).collect() };
        assert_eq!(key(&cells.snaps(false)), key(before));
        assert_eq!(key(&cells.snaps(true)), key(after));
        let want = before.iter().zip(after).all(|(b, a)| b.edit == a.edit && b.style == a.style);
        assert_eq!(same, want);
        cells
    }

    #[test]
    fn positions_round_trip() {
        let lists: Vec<Vec<(u32, u32)>> = vec![
            vec![],
            vec![(1, 1)],
            (1..=5).flat_map(|r| (2..=4).map(move |c| (c, r))).collect(),
            vec![(3, 3), (1, 1), (2, 1), (2, 1), (5, 9), (6, 9), (1, 10), (16_384, 1_048_576)],
            (1..=3).flat_map(|r| (1..=4).map(move |c| (c, r))).chain([(1, 4), (2, 4)]).collect(),
        ];
        for at in lists {
            let b = encode_positions(&at);
            let mut it = PosIter::new(&b);
            let mut got = Vec::new();
            while let Some(g) = it.next() {
                got.push((g.col, g.row));
            }
            assert_eq!(got, at);
        }
    }

    #[test]
    fn reference_mover() {
        let mv = |s: &str, dr, dc| {
            let mut o = Vec::new();
            shift_refs(&u(s), dr, dc, &mut o).then(|| String::from_utf16_lossy(&o))
        };
        assert_eq!(mv("=A1*2+$B$3+C$4+$D5", 1, 0).as_deref(), Some("=A2*2+$B$3+C$4+$D6"));
        assert_eq!(mv("=SOMA(A1:B2)", 0, 1).as_deref(), Some("=SOMA(B1:C2)"));
        assert_eq!(mv("=LOG10(A1)&\"A1\"&'A1 x'!A1", 1, 0).as_deref(), Some("=LOG10(A2)&\"A1\"&'A1 x'!A2"));
        assert_eq!(mv("=Z9+AZ99+XFD1", 0, 0).as_deref(), Some("=Z9+AZ99+XFD1"));
        assert_eq!(mv("=XFD1", 0, 1), None);
        assert_eq!(mv("12", 1, 1).as_deref(), Some("12"));
        assert_eq!(mv("=Tabela1[Col]+ABCD1+A1B", 1, 0).as_deref(), Some("=Tabela1[Col]+ABCD1+A1B"));
    }

    #[test]
    fn lanes_round_trip_and_compress() {
        // a 100 x 50 block: numbers before, a filled formula after (UP), styles and existence in runs
        let mut at = Vec::new();
        let mut before = Vec::new();
        let mut after = Vec::new();
        for r in 2..=51u32 {
            for c in 1..=100u32 {
                at.push((c, r));
                before.push(cell(c, r, &format!("{}", r * 1000 + c), None, true));
                after.push(cell(c, r, &format!("=A{r}*2+$B$1"), Some(3.0), true));
            }
        }
        let cells = round_trip(&at, &before, &after);
        assert!(cells.heap_bytes() < at.len() * 4, "{} B for {} cells", cells.heap_bytes(), at.len());
        // clear: everything empty after, the existence as before
        let cleared: Vec<CellSnap> = before.iter().map(|b| cell(b.col, b.row, "", None, false)).collect();
        round_trip(&at, &before, &cleared);
        // a format: the same texts, other styles
        let styled: Vec<CellSnap> =
            before.iter().map(|b| cell(b.col, b.row, &String::from_utf16_lossy(&b.edit), Some(7.0), true)).collect();
        let c = round_trip(&at, &before, &styled);
        assert!(c.heap_bytes() < at.len() * 4);
        // nothing changed
        round_trip(&at, &before, &before);
    }

    #[test]
    fn lanes_hostile_values() {
        let texts = [
            "",
            "0",
            "-0",
            "1,5",
            "15/01/2025",
            "12:30",
            "1E+20",
            "Olá",
            "\u{FFFF}",
            "😀 x",
            "'=x",
            "=\"a\"\"b\"&A1",
            "=",
            "==A1",
            "=A1048576",
            "=XFD1",
            "a\tb\r\n",
        ];
        let styles = [None, Some(0.0), Some(-0.0), Some(1.5), Some(f64::NAN), Some(4_294_967_296.0), Some(7.0), Some(-1.0)];
        let mut at = Vec::new();
        let mut before = Vec::new();
        let mut after = Vec::new();
        let mut k = 0usize;
        for r in 1..=12u32 {
            for c in [1u32, 2, 3, 7, 9] {
                at.push((c, r));
                let t = texts[k % texts.len()];
                let t2 = texts[(k * 7 + 3) % texts.len()];
                before.push(cell(c, r, t, styles[k % styles.len()], !k.is_multiple_of(3)));
                after.push(cell(c, r, if k.is_multiple_of(4) { t } else { t2 }, styles[(k / 2) % styles.len()], !k.is_multiple_of(5)));
                k += 1;
            }
        }
        // a duplicated position and an out-of-order one
        at.push((1, 1));
        before.push(cell(1, 1, "x", None, true));
        after.push(cell(1, 1, "x", None, true));
        let cells = round_trip(&at, &before, &after);
        // the style bits survive (NaN, -0)
        let got = cells.snaps(false);
        for (g, w) in got.iter().zip(&before) {
            assert_eq!(g.style.map(f64::to_bits), w.style.map(f64::to_bits));
        }
        // the repeat of a recent literal
        let rep: Vec<CellSnap> = (1..=200u32).map(|r| cell(1, r, if r.is_multiple_of(2) { "Sim" } else { "Não" }, None, true)).collect();
        let at2: Vec<(u32, u32)> = rep.iter().map(|c| (c.col, c.row)).collect();
        let c2 = round_trip(&at2, &rep, &rep);
        assert!(c2.heap_bytes() < 600, "{}", c2.heap_bytes());
    }
}
