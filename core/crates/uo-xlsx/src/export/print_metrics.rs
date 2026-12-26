//! Excel's print geometry in printer dots (record `core/docs/modules/uo-xlsx.md` "Print pagination — Excel measured (as
//! built)"). Excel lays a printed sheet out in the printer's device units (600 dpi for "Microsoft Print to PDF"; its PDF
//! writes them as 0.12 pt) with the fonts created at the printer resolution, the zoom applied to the resolution:
//!
//! - `emp(size) = round(size · 600 · zoom / 72)`: the em of a font in dots (an 11 pt font prints at 92 dots = 11.04 pt).
//! - Column width (dots) = the screen width in pixels × `MDWp / MDWs`: `MDWs` the screen maximum digit width of the
//!   Normal font (the grid table), `MDWp = round(emp × max digit advance / unitsPerEm)` (15 families measured).
//! - Default row height (dots) = `round(winAscent·emp/upem) + round(winDescent·emp/upem) + round(extLeading·emp/upem) + 8`
//!   (Calibri, Cambria, Verdana, Tahoma, Liberation Sans exact; hinted families with a VDMX table carry measured
//!   corrections); a row of `ht` points = `floor(ht · 4/3 · rowP / rowS)` with `rowS` the screen default row (px).
//! - A cell text starts `ceil(MDWp(cell font)/4) + 8` dots inside its column; the 8-dot constant also pads the page
//!   fit (rows + 8 ≤ printable height) and a plain header/footer section.

use uo_jsnum::math;

/// Printer resolution of the measured printer ("Microsoft Print to PDF").
pub(crate) const DPI: f64 = 600.0;
/// Points per printer dot.
pub(crate) const PT: f64 = 72.0 / DPI;
/// The device constant Excel adds (row height, cell padding, plain header/footer offset, page fit).
pub(crate) const DEV: f64 = 8.0;

/// The vertical and digit metrics of a family (font units).
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct FamilyMetrics {
    pub upem: f64,
    /// The largest advance of the digits 0-9.
    pub digit: f64,
    pub win_ascent: f64,
    pub win_descent: f64,
    /// GDI's external leading: `max(0, lineGap − ((winAscent + winDescent) − (ascender − descender)))`.
    pub ext_leading: f64,
    /// Measured correction of the default row height (dots) for the hinted families.
    pub row_delta: f64,
    /// What the font has over the line it is drawn on ([`TOPS`]).
    pub top: f64,
    /// Measured correction of the descent (dots): Segoe UI's taller row is all below the baseline.
    pub desc_delta: f64,
}

/// The families Excel prints with, from their font tables (numbers only; no font file is stored). Measured on Excel 365:
/// the row heights of the hinted families (VDMX) differ from the formula by `row_delta` (see [`ROW_FIXES`] for the exact
/// em sizes measured).
const KNOWN: &[(&str, [f64; 7])] = &[
    ("calibri", [2048.0, 1038.0, 1950.0, 550.0, 0.0, 0.0, 0.0]),
    ("carlito", [2048.0, 1038.0, 1950.0, 550.0, 0.0, 0.0, 0.0]),
    ("cambria", [2048.0, 1134.0, 1946.0, 455.0, 0.0, 0.0, 0.0]),
    ("caladea", [2048.0, 1134.0, 1946.0, 455.0, 0.0, 0.0, 0.0]),
    ("arial", [2048.0, 1139.0, 1854.0, 434.0, 67.0, 0.0, 0.0]),
    ("liberation sans", [2048.0, 1139.0, 1854.0, 434.0, 67.0, 0.0, 0.0]),
    ("times new roman", [2048.0, 1024.0, 1825.0, 443.0, 87.0, 2.0, 0.0]),
    ("liberation serif", [2048.0, 1024.0, 1825.0, 443.0, 87.0, 0.0, 0.0]),
    ("verdana", [2048.0, 1302.0, 2059.0, 430.0, 0.0, 0.0, 0.0]),
    ("tahoma", [2048.0, 1118.0, 2049.0, 423.0, 0.0, 0.0, 0.0]),
    ("segoe ui", [2048.0, 1104.0, 2210.0, 514.0, 0.0, 6.0, 5.0]),
    ("courier new", [2048.0, 1229.0, 1705.0, 615.0, 0.0, -6.0, 0.0]),
    ("liberation mono", [2048.0, 1229.0, 1705.0, 615.0, 0.0, 0.0, 0.0]),
    ("aptos", [2048.0, 1094.0, 2068.0, 563.0, 0.0, 1.0, 0.0]),
    ("aptos narrow", [2048.0, 1038.0, 2068.0, 563.0, 0.0, 1.0, 0.0]),
];

/// How far a text at the top of a cell stands under it, less the 8 dots: the ascent of the font, but for the hinted families,
/// where it is that of the hinted glyphs (measured from 8 to 28 pt, regular and bold, a dot more or less at each size;
/// `sheet/cells/base-tops`).
const TOPS: &[(&str, f64, f64)] = &[
    ("arial", 1905.0, 1965.0),
    ("liberation sans", 1925.0, 1925.0),
    ("times new roman", 1925.0, 1960.0),
    ("segoe ui", 2195.0, 2195.0),
    ("courier new", 1638.0, 1715.0),
];

/// Default row heights (dots) Excel printed that the formula + `row_delta` misses (family, em in dots, height).
const ROW_FIXES: &[(&str, f64, f64)] = &[("arial", 83.0, 103.0), ("arial", 92.0, 114.0), ("times new roman", 100.0, 126.0)];

/// The measured metrics of a known family (lower-case name).
pub(crate) fn known(family: &str, bold: bool) -> Option<FamilyMetrics> {
    let top = TOPS.iter().find(|t| t.0 == family).map(|t| if bold { t.2 } else { t.1 });
    KNOWN.iter().find(|(k, _)| *k == family).map(|(_, m)| FamilyMetrics {
        upem: m[0],
        digit: m[1],
        win_ascent: m[2],
        top: top.unwrap_or(m[2]),
        win_descent: m[3],
        ext_leading: m[4],
        row_delta: m[5],
        desc_delta: m[6],
    })
}

/// A font at the printer: its family metrics and em in dots.
#[derive(Clone, Copy, Debug)]
pub(crate) struct PFont<'a> {
    pub family: &'a str,
    pub m: FamilyMetrics,
    pub emp: f64,
}

impl PFont<'_> {
    pub fn ascent(&self) -> f64 {
        math::round(self.m.win_ascent * self.emp / self.m.upem)
    }

    /// From the 8 dots under the top of a cell to the line of its first text.
    pub fn top(&self) -> f64 {
        math::round(self.m.top * self.emp / self.m.upem)
    }

    pub fn descent(&self) -> f64 {
        math::round(self.m.win_descent * self.emp / self.m.upem) + self.m.desc_delta
    }

    /// What a row has under the line of this font.
    pub fn under_row(&self) -> f64 {
        math::round(self.m.win_descent * self.emp / self.m.upem) + self.m.row_delta
    }

    /// The printed height of a row whose largest font is this one (the default row of the Normal font).
    pub fn row(&self) -> f64 {
        if let Some((_, _, h)) = ROW_FIXES.iter().find(|(f, e, _)| *f == self.family && *e == self.emp) {
            return *h;
        }
        self.ascent() + self.descent() - self.m.desc_delta
            + math::round(self.m.ext_leading * self.emp / self.m.upem)
            + DEV
            + self.m.row_delta
    }

    /// The printer maximum digit width (dots).
    pub fn mdw(&self) -> f64 {
        math::max(1.0, math::round(self.emp * self.m.digit / self.m.upem))
    }

    /// The left/right inset of a cell text (dots).
    pub fn pad(&self) -> f64 {
        math::ceil(self.mdw() / 4.0) + DEV
    }
}

/// The em (dots) of a font of `size` points at `zoom` percent.
pub(crate) fn emp(size: f64, zoom: f64) -> f64 {
    math::max(1.0, math::round(size * DPI * zoom / 100.0 / 72.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pf(family: &str, size: f64) -> PFont<'_> {
        PFont { family, m: known(family, false).unwrap(), emp: emp(size, 100.0) }
    }

    #[test]
    fn measured_rows_and_digits() {
        // Excel 365, Microsoft Print to PDF (record: the nf-* and cal-* cases)
        for (fam, size, row, mdw) in [
            ("calibri", 8.0, 90.0, 34.0),
            ("calibri", 9.0, 99.0, 38.0),
            ("calibri", 10.0, 109.0, 42.0),
            ("calibri", 11.0, 121.0, 47.0),
            ("calibri", 12.0, 130.0, 51.0),
            ("calibri", 14.0, 150.0, 59.0),
            ("calibri", 16.0, 171.0, 67.0),
            ("calibri", 20.0, 212.0, 85.0),
            ("arial", 8.0, 85.0, 37.0),
            ("arial", 10.0, 103.0, 46.0),
            ("arial", 11.0, 114.0, 51.0),
            ("arial", 12.0, 123.0, 56.0),
            ("liberation sans", 10.0, 104.0, 46.0),
            ("liberation sans", 11.0, 113.0, 51.0),
            ("aptos narrow", 10.0, 116.0, 42.0),
            ("aptos narrow", 11.0, 127.0, 47.0),
            ("aptos narrow", 12.0, 137.0, 51.0),
            ("aptos", 11.0, 127.0, 49.0),
            ("times new roman", 11.0, 116.0, 46.0),
            ("times new roman", 12.0, 126.0, 50.0),
            ("cambria", 11.0, 115.0, 51.0),
            ("verdana", 10.0, 108.0, 53.0),
            ("tahoma", 10.0, 108.0, 45.0),
            ("segoe ui", 9.0, 114.0, 40.0),
            ("courier new", 10.0, 96.0, 50.0),
        ] {
            let f = pf(fam, size);
            assert_eq!((f.row(), f.mdw()), (row, mdw), "{fam} {size}");
        }
        assert_eq!(pf("calibri", 11.0).pad(), 20.0);
        assert_eq!(pf("calibri", 20.0).pad(), 30.0);
        assert_eq!(emp(11.0, 50.0), 46.0);
    }
}
