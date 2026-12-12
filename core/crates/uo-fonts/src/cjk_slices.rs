//! The CJK fonts delivered like Google Fonts: Noto Sans/Serif JP, SC, TC and KR (the open substitutes of Word's East
//! Asian fallback fonts) cut into unicode-range slices so a host downloads only the slices a document uses. The slice
//! files are `<file>-<weight>-<id>.ttf` (TrueType glyf, SIL OFL 1.1), produced by `tools/fonts/cjk` (`npm run
//! fonts:cjk`) and shipped in `@universal-office/font-files-cjk`; this module only says which slice holds a code point.
//! The tables are generated from the committed manifest `tools/fonts/cjk/cjk-slices.json` (`gen-table.mjs`, checked by
//! `tests/cjk_slices.rs`) and checked in as `cjk_slices_tables.rs`. Record: `core/docs/modules/uo-fonts.md`, "CJK slices
//! (2026-12)".
//!
//! The slices follow Google Fonts' published boundaries (ordered by character frequency, 101-124 per region) plus the
//! extra slices `x0`, `x1`… of the code points the fonts have and Google's plan leaves out. A code point maps to the
//! slice whose file has it in its cmap (a code point in two slices, as Google's alphabetic slices overlap the numbered
//! ones, takes the last, as a browser takes the last-declared `@font-face`); a code point the font lacks maps to none.
//! One table per region (the Sans and the Serif share the plan and the slice ids) plus each family's absent ranges.
//!
//! Two forms of the same table (record `uo-fonts.md`, "CJK slices in the browser (2026-12)"):
//! - the compiled-in one ([`families`], [`family`], [`slice_of`]), for the tools and the tests; nothing in an engine module
//!   refers to it, so no `.wasm` carries its ~290 KB;
//! - [`CjkSliceTable`], the same data read at run time from `cjk-slices.bin` (written by `gen-table.mjs` next to the
//!   slices, shipped in `@universal-office/font-files-cjk`): the browser's Write module gets it only when a document has
//!   CJK text its fonts lack (`FontRegistry::set_cjk_slices`), and then lays such text out with the synthetic families
//!   `"<Family>#<slice id>"` ([`slice_family`]) the host fetches one file each.

/// A sliced family: its name, the file stem of its slices, the weights cut and the slice ids in the manifest order.
#[derive(Debug)]
pub struct CjkFamily {
    /// The family name (`"Noto Sans JP"`), as in the font's `name` table.
    pub family: &'static str,
    /// The file stem: a slice is `<file>-<weight>-<id>.ttf`.
    pub file: &'static str,
    /// The region (`jp`, `sc`, `tc`, `kr`): the Sans and the Serif of a region share Google's plan and the slice ids.
    pub region: &'static str,
    /// The weights instanced from the variable source (400 and 700).
    pub weights: &'static [u16],
    /// The region's slice ids (Google's stylesheet order, then `x0`, `x1`…). A family may have no file for a slice
    /// when it lacks every code point of it ([`CjkFamily::slice_ranges`] is then empty).
    pub slices: &'static [&'static str],
    /// The region's runs: `start << 8 | slice index`, sorted by start; a run covers `[start, next start)`, index
    /// `NONE` is a gap.
    runs: &'static [u32],
    /// The inclusive ranges of the region's table this family lacks, sorted.
    absent: &'static [(u32, u32)],
}

const NONE: u32 = 0xff;

include!("cjk_slices_tables.rs");

/// The index of the slice of `code_point` in a region's `runs`, unless `absent` (sorted inclusive ranges) has it.
fn slice_index(runs: &[u32], absent: &[(u32, u32)], code_point: u32) -> Option<usize> {
    let at = absent.partition_point(|&(start, _)| start <= code_point);
    if at.checked_sub(1).and_then(|i| absent.get(i)).is_some_and(|&(_, end)| code_point <= end) {
        return None;
    }
    // the last run that starts at or before the code point
    let at = runs.partition_point(|&e| e >> 8 <= code_point);
    let entry = *runs.get(at.checked_sub(1)?)?;
    let index = entry & 0xff;
    if index == NONE {
        return None;
    }
    usize::try_from(index).ok()
}

impl CjkFamily {
    /// The id of the slice whose file has `code_point`, or `None` when the family has no glyph for it.
    pub fn slice_of(&self, code_point: u32) -> Option<&'static str> {
        self.slices.get(slice_index(self.runs, self.absent, code_point)?).copied()
    }

    /// `<file>-<weight>-<id>.ttf`.
    pub fn slice_file_name(&self, weight: u16, id: &str) -> String {
        format!("{}-{weight}-{id}.ttf", self.file)
    }

    /// The weight cut nearest to `weight` (ties go to the lighter one): 400 for 100-549, 700 above.
    pub fn nearest_weight(&self, weight: u16) -> u16 {
        let mut best = self.weights.first().copied().unwrap_or(400);
        for &w in self.weights {
            if w.abs_diff(weight) < best.abs_diff(weight) {
                best = w;
            }
        }
        best
    }

    /// The code points (inclusive ranges, in code point order) this family's file of slice `id` is the one for:
    /// what a host declares as the slice's `unicode-range`. Empty for an unknown id or a slice the family has no file of.
    pub fn slice_ranges(&self, id: &str) -> Vec<(u32, u32)> {
        let Some(index) = self.slices.iter().position(|s| *s == id) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        for pair in self.runs.windows(2) {
            if let [this, next] = pair
                && usize::try_from(this & 0xff).ok() == Some(index)
            {
                self.push_present(this >> 8, (next >> 8).saturating_sub(1), &mut out);
            }
        }
        out
    }

    /// `[start, end]` minus the absent ranges, appended to `out`.
    fn push_present(&self, start: u32, end: u32, out: &mut Vec<(u32, u32)>) {
        let mut from = start;
        let first = self.absent.partition_point(|&(_, e)| e < start);
        for &(a, e) in self.absent.get(first..).unwrap_or_default() {
            if a > end {
                break;
            }
            if a > from {
                out.push((from, a - 1));
            }
            from = e.saturating_add(1);
        }
        if from <= end {
            out.push((from, end));
        }
    }
}

/// Every sliced family, in the manifest order.
pub fn families() -> &'static [CjkFamily] {
    FAMILIES
}

/// The sliced family named `family` (ASCII case-insensitive: `"noto sans jp"` finds Noto Sans JP).
pub fn family(family: &str) -> Option<&'static CjkFamily> {
    FAMILIES.iter().find(|f| f.family.eq_ignore_ascii_case(family))
}

/// The slice of `family` whose file has `code_point`; `None` for a family that is not sliced or a code point it lacks.
pub fn slice_of(family_name: &str, code_point: u32) -> Option<&'static str> {
    family(family_name)?.slice_of(code_point)
}

/// The synthetic family a host answers with the file of one slice: `"<Family>#<id>"` (`"Noto Sans JP#12"`). Its
/// regular face is the slice's 400 file and its bold face the 700 one; there is no italic (the engine slants).
#[must_use]
pub fn slice_family(family: &str, id: &str) -> String {
    format!("{family}#{id}")
}

/// The family and slice id of a synthetic slice family ([`slice_family`]); `None` for any other name.
#[must_use]
pub fn split_slice_family(name: &str) -> Option<(&str, &str)> {
    let (family, id) = name.rsplit_once('#')?;
    (!family.is_empty() && !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')).then_some((family, id))
}

// ───────────────────────── the run-time table (`cjk-slices.bin`) ─────────────────────────

/// The first bytes of `cjk-slices.bin`: `UOCJ` and the format version 1.
pub const TABLE_MAGIC: [u8; 5] = *b"UOCJ\x01";

/// The largest `cjk-slices.bin` read (the four regions' runs take about 120 KB).
pub const MAX_TABLE_BYTES: usize = 4 << 20;

/// Why a `cjk-slices.bin` was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CjkTableError {
    /// not a table of this format (magic or version), or larger than [`MAX_TABLE_BYTES`]
    NotATable,
    /// cut short, or a value out of its range (an index, an unsorted run, a name that is not ASCII)
    Malformed,
}

/// One region of a [`CjkSliceTable`]: its slice ids and runs (as in the compiled-in table).
#[derive(Debug, Clone, PartialEq, Eq)]
struct Region {
    slices: Vec<Box<str>>,
    runs: Vec<u32>,
}

/// One family of a [`CjkSliceTable`].
#[derive(Debug, Clone, PartialEq, Eq)]
struct TableFamily {
    family: Box<str>,
    file: Box<str>,
    region: usize,
    weights: Vec<u16>,
    absent: Vec<(u32, u32)>,
}

/// The slice table read at run time from `cjk-slices.bin` (see the module note): the same answers as the compiled-in
/// table, for the families it holds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CjkSliceTable {
    regions: Vec<Region>,
    families: Vec<TableFamily>,
}

impl CjkSliceTable {
    /// Reads a `cjk-slices.bin` (format: [`encode_builtin`]). Never panics; every count is bounded by the bytes left.
    pub fn parse(bytes: &[u8]) -> Result<CjkSliceTable, CjkTableError> {
        if bytes.len() > MAX_TABLE_BYTES || !bytes.starts_with(&TABLE_MAGIC) {
            return Err(CjkTableError::NotATable);
        }
        let mut r = Reader { b: bytes.get(TABLE_MAGIC.len()..).unwrap_or_default() };
        let n = r.count()?;
        let mut regions = Vec::with_capacity(n);
        for _ in 0..n {
            let _id = r.name()?;
            let ns = r.count()?;
            if ns >= NONE as usize {
                return Err(CjkTableError::Malformed);
            }
            let mut slices = Vec::with_capacity(ns);
            for _ in 0..ns {
                slices.push(r.name()?);
            }
            let nr = r.count()?;
            let mut runs = Vec::with_capacity(nr);
            let mut start = 0u32;
            for k in 0..nr {
                let delta = r.var()?;
                if k > 0 && delta == 0 {
                    return Err(CjkTableError::Malformed);
                }
                start = start.checked_add(delta).filter(|&s| s <= 0x11_0000).ok_or(CjkTableError::Malformed)?;
                let index = u32::from(r.byte()?);
                if index != NONE && index as usize >= ns {
                    return Err(CjkTableError::Malformed);
                }
                runs.push(start << 8 | index);
            }
            regions.push(Region { slices, runs });
        }
        let nf = r.count()?;
        let mut families = Vec::with_capacity(nf);
        for _ in 0..nf {
            let family = r.name()?;
            let file = r.name()?;
            let region = r.count()?;
            if region >= regions.len() {
                return Err(CjkTableError::Malformed);
            }
            let nw = r.count()?;
            let mut weights = Vec::with_capacity(nw);
            for _ in 0..nw {
                weights.push(u16::try_from(r.var()?).map_err(|_| CjkTableError::Malformed)?);
            }
            let na = r.count()?;
            let mut absent = Vec::with_capacity(na);
            let mut end = 0u32;
            for k in 0..na {
                let gap = r.var()?;
                let a = end.checked_add(gap).filter(|_| k == 0 || gap > 0).ok_or(CjkTableError::Malformed)?;
                end = a.checked_add(r.var()?).filter(|&e| e <= 0x11_0000).ok_or(CjkTableError::Malformed)?;
                absent.push((a, end));
            }
            families.push(TableFamily { family, file, region, weights, absent });
        }
        if !r.b.is_empty() {
            return Err(CjkTableError::Malformed);
        }
        Ok(CjkSliceTable { regions, families })
    }

    fn family_entry(&self, family: &str) -> Option<(&TableFamily, &Region)> {
        let f = self.families.iter().find(|f| f.family.eq_ignore_ascii_case(family))?;
        Some((f, self.regions.get(f.region)?))
    }

    /// The families the table holds, in its order.
    pub fn family_names(&self) -> impl Iterator<Item = &str> {
        self.families.iter().map(|f| &*f.family)
    }

    /// The family is sliced (ASCII case-insensitive).
    #[must_use]
    pub fn has_family(&self, family: &str) -> bool {
        self.family_entry(family).is_some()
    }

    /// As [`slice_of`]: the slice of `family` whose file has `code_point`.
    #[must_use]
    pub fn slice_of(&self, family: &str, code_point: u32) -> Option<&str> {
        let (f, region) = self.family_entry(family)?;
        region.slices.get(slice_index(&region.runs, &f.absent, code_point)?).map(|s| &**s)
    }

    /// As [`CjkFamily::slice_file_name`]: `<file>-<weight>-<id>.ttf`, the weight the table's nearest one.
    #[must_use]
    pub fn slice_file_name(&self, family: &str, weight: u16, id: &str) -> Option<String> {
        let (f, _) = self.family_entry(family)?;
        let w = f.weights.iter().copied().min_by_key(|w| (w.abs_diff(weight), *w))?;
        Some(format!("{}-{w}-{id}.ttf", f.file))
    }
}

struct Reader<'a> {
    b: &'a [u8],
}

impl Reader<'_> {
    fn byte(&mut self) -> Result<u8, CjkTableError> {
        let (&first, rest) = self.b.split_first().ok_or(CjkTableError::Malformed)?;
        self.b = rest;
        Ok(first)
    }

    /// An unsigned LEB128 of at most 32 bits.
    fn var(&mut self) -> Result<u32, CjkTableError> {
        let mut v = 0u32;
        for shift in [0u32, 7, 14, 21, 28] {
            let b = self.byte()?;
            let part = u32::from(b & 0x7f);
            if shift == 28 && part > 0x0f {
                return Err(CjkTableError::Malformed);
            }
            v |= part << shift;
            if b & 0x80 == 0 {
                return Ok(v);
            }
        }
        Err(CjkTableError::Malformed)
    }

    /// A count: at most the bytes left (every item takes one byte or more), so nothing is allocated from a size the
    /// file declares beyond its own length.
    fn count(&mut self) -> Result<usize, CjkTableError> {
        let n = usize::try_from(self.var()?).map_err(|_| CjkTableError::Malformed)?;
        if n > self.b.len() {
            return Err(CjkTableError::Malformed);
        }
        Ok(n)
    }

    /// A name: its length, then printable ASCII.
    fn name(&mut self) -> Result<Box<str>, CjkTableError> {
        let n = self.count()?;
        let (s, rest) = self.b.split_at_checked(n).ok_or(CjkTableError::Malformed)?;
        if !s.iter().all(|b| (0x20..0x7f).contains(b)) {
            return Err(CjkTableError::Malformed);
        }
        self.b = rest;
        std::str::from_utf8(s).map(Box::from).map_err(|_| CjkTableError::Malformed)
    }
}

fn put_var(out: &mut Vec<u8>, mut v: u32) {
    loop {
        let low = (v & 0x7f) as u8;
        v >>= 7;
        if v == 0 {
            out.push(low);
            return;
        }
        out.push(low | 0x80);
    }
}

fn put_name(out: &mut Vec<u8>, s: &str) {
    put_var(out, u32::try_from(s.len()).unwrap_or(0));
    out.extend_from_slice(s.as_bytes());
}

fn put_count(out: &mut Vec<u8>, n: usize) {
    put_var(out, u32::try_from(n).unwrap_or(0));
}

/// The compiled-in table as `cjk-slices.bin` (what `gen-table.mjs` writes; `tests/cjk_slices.rs` checks they agree).
/// Little-endian LEB128 varints throughout: [`TABLE_MAGIC`]; the regions (`count`, each: its id, the slice ids, the
/// runs as `count` then per run the start's delta from the previous start and the slice index byte, `0xFF` a gap);
/// the families (`count`, each: name, file stem, region index, the weights, and the absent ranges as `count` then
/// per range its start's distance from the previous range's end and `end − start`).
#[must_use]
pub fn encode_builtin() -> Vec<u8> {
    let mut out = TABLE_MAGIC.to_vec();
    let mut regions: Vec<&CjkFamily> = Vec::new();
    for f in FAMILIES {
        if !regions.iter().any(|r| r.region == f.region) {
            regions.push(f);
        }
    }
    put_count(&mut out, regions.len());
    for r in &regions {
        put_name(&mut out, r.region);
        put_count(&mut out, r.slices.len());
        for s in r.slices {
            put_name(&mut out, s);
        }
        put_count(&mut out, r.runs.len());
        let mut prev = 0u32;
        for &e in r.runs {
            put_var(&mut out, (e >> 8) - prev);
            prev = e >> 8;
            out.push((e & 0xff) as u8);
        }
    }
    put_count(&mut out, FAMILIES.len());
    for f in FAMILIES {
        put_name(&mut out, f.family);
        put_name(&mut out, f.file);
        put_count(&mut out, regions.iter().position(|r| r.region == f.region).unwrap_or(0));
        put_count(&mut out, f.weights.len());
        for &w in f.weights {
            put_var(&mut out, u32::from(w));
        }
        put_count(&mut out, f.absent.len());
        let mut end = 0u32;
        for &(a, e) in f.absent {
            put_var(&mut out, a - end);
            put_var(&mut out, e - a);
            end = e;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_family_has_sorted_runs_ending_in_a_gap() {
        assert_eq!(families().len(), 8);
        for f in families() {
            assert!(f.runs.windows(2).all(|w| matches!(w, [a, b] if a >> 8 < b >> 8)), "{}", f.family);
            assert_eq!(f.runs.last().map(|e| e & 0xff), Some(NONE), "{}", f.family);
            assert!(f.slices.len() < 255);
            assert!(f.runs.iter().all(|e| e & 0xff == NONE || usize::try_from(e & 0xff).is_ok_and(|i| i < f.slices.len())));
            assert!(f.absent.windows(2).all(|w| matches!(w, [a, b] if a.0 <= a.1 && a.1 < b.0)), "{}", f.family);
            for &(a, e) in f.absent {
                assert_eq!(f.slice_of(a), None);
                assert_eq!(f.slice_of(e), None);
            }
        }
    }
}
