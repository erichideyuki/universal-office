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

impl CjkFamily {
    /// The id of the slice whose file has `code_point`, or `None` when the family has no glyph for it.
    pub fn slice_of(&self, code_point: u32) -> Option<&'static str> {
        if self.lacks(code_point) {
            return None;
        }
        // the last run that starts at or before the code point
        let at = self.runs.partition_point(|&e| e >> 8 <= code_point);
        let entry = *self.runs.get(at.checked_sub(1)?)?;
        let index = entry & 0xff;
        if index == NONE {
            return None;
        }
        self.slices.get(usize::try_from(index).ok()?).copied()
    }

    fn lacks(&self, code_point: u32) -> bool {
        let at = self.absent.partition_point(|&(start, _)| start <= code_point);
        at.checked_sub(1).and_then(|i| self.absent.get(i)).is_some_and(|&(_, end)| code_point <= end)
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
