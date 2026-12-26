//! The vertical metrics of the Microsoft fonts Office falls back to per script (and of the CJK, Indic and Thai fonts a
//! document names), so a host without them lays a line out as Word does with them. Measured in Word 365 (2026-12-12,
//! `write/tools/fallback-lab/lines.mjs`, fixture `core/tests/fixtures/fallback-oracle/word-lines.json`): a character
//! drawn by a fallback face grows the line exactly as a run in that face does — the line takes the fallback font's own
//! ascent and descent (☐ in Calibri 11 pt: Segoe UI Symbol, 11.76 + 3.00 pt against Calibri's 10.44 + 3.00; ・ under an
//! eastAsia slot: MS Mincho with the East Asian 15 % rule, 11.16 + 3.12; 测 in Calibri: Microsoft JhengHei,
//! 13.92 + 5.04), and an exact line spacing keeps the line. An open substitute drawing in its place (Noto Sans Symbols 2,
//! Noto Serif JP…) therefore lends its glyphs, never its line height: the layout measures the line with these numbers
//! (record `core/docs/modules/uo-fonts.md`, "Office fallback metrics").
//!
//! The numbers are the fonts' own (head, hhea, OS/2 of the regular face; bold faces measured equal where Windows has
//! them: Malgun Gothic, Microsoft JhengHei, Nirmala UI, Meiryo, Khmer UI), read from `C:\Windows\Fonts` and the Office
//! cloud font cache by `write/tools/fallback-lab/office-metrics.mjs`, which prints these rows. Numbers only: no font
//! file is kept.

use crate::face::FontMetrics;

/// The vertical numbers of one Microsoft font, as its file has them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OfficeVertical {
    /// lower-case family key
    pub family: &'static str,
    pub units_per_em: u16,
    /// hhea ascender, descender (negative), lineGap
    pub hhea: (i16, i16, i16),
    /// OS/2 sTypoAscender, sTypoDescender, sTypoLineGap
    pub typo: (i16, i16, i16),
    /// OS/2 usWinAscent, usWinDescent
    pub win: (u16, u16),
    /// OS/2 fsSelection (bit 7: USE_TYPO_METRICS)
    pub fs_selection: u16,
    /// OS/2 ulCodePageRange1 (bits 17–21: the CJK code pages of the East Asian line rule)
    pub code_page_range1: u32,
}

impl OfficeVertical {
    /// The font's metrics with these numbers (the vertical fields; the rest default): what a layout computes the line of
    /// the Microsoft font from.
    #[must_use]
    pub fn metrics(&self) -> FontMetrics {
        FontMetrics {
            units_per_em: self.units_per_em,
            ascender: self.hhea.0,
            descender: self.hhea.1,
            line_gap: self.hhea.2,
            us_win_ascent: self.win.0,
            us_win_descent: self.win.1,
            s_typo_ascender: self.typo.0,
            s_typo_descender: self.typo.1,
            s_typo_line_gap: self.typo.2,
            fs_selection: self.fs_selection,
            code_page_range1: Some(self.code_page_range1),
            ..FontMetrics::default()
        }
    }
}

pub(super) const fn row(
    family: &'static str,
    units_per_em: u16,
    hhea: (i16, i16, i16),
    typo: (i16, i16, i16),
    win: (u16, u16),
    fs_selection: u16,
    code_page_range1: u32,
) -> OfficeVertical {
    OfficeVertical { family, units_per_em, hhea, typo, win, fs_selection, code_page_range1 }
}

/// The measured fonts (lower-case keys). Not on the measuring machine, so absent: Lao UI.
pub const OFFICE_VERTICAL: &[OfficeVertical] = &[
    row("ms mincho", 256, (220, -36, 0), (220, -36, 0), (220, 36), 0x0040, 0x4002009f),
    row("ms pmincho", 256, (220, -36, 0), (220, -36, 0), (220, 36), 0x0040, 0x4002009f),
    row("ms gothic", 256, (220, -36, 0), (220, -36, 0), (220, 36), 0x0040, 0x4002009f),
    row("ms pgothic", 256, (220, -36, 0), (220, -36, 0), (220, 36), 0x0040, 0x4002009f),
    row("ms ui gothic", 256, (220, -36, 0), (220, -36, 0), (220, 36), 0x0040, 0x4002009f),
    row("yu gothic", 2048, (1802, -455, 1024), (1802, -246, 1024), (2017, 619), 0x0000, 0x2002009f),
    row("yu mincho", 2048, (2038, -598, 0), (1802, -246, 1024), (2038, 598), 0x0040, 0x2002009f),
    row("meiryo", 2048, (2171, -901, 0), (1798, -250, 1024), (2171, 901), 0x0040, 0x6002009f),
    row("simsun", 256, (220, -36, 36), (220, -36, 36), (220, 36), 0x0040, 0x00040001),
    row("nsimsun", 256, (220, -36, 36), (220, -36, 36), (220, 36), 0x0040, 0x00040001),
    row("simhei", 256, (220, -36, 0), (220, -36, 36), (220, 36), 0x0040, 0x00040001),
    row("dengxian", 2048, (1659, -475, 0), (1659, -475, 0), (1659, 475), 0x0040, 0x0004000f),
    row("microsoft yahei", 2048, (2167, -536, 0), (1663, -519, 9), (2167, 536), 0x0040, 0x0004001f),
    row("microsoft yahei ui", 2048, (2080, -521, 0), (1663, -519, 9), (2080, 521), 0x0040, 0x0004001f),
    row("pmingliu", 1024, (820, -204, 0), (820, -204, 204), (820, 204), 0x0040, 0x00100001),
    row("mingliu", 1024, (820, -204, 0), (820, -204, 204), (820, 204), 0x0040, 0x00100001),
    row("microsoft jhenghei", 2048, (2203, -521, 0), (1823, -225, 0), (2203, 521), 0x0040, 0x00100009),
    row("microsoft jhenghei ui", 2048, (2080, -521, 0), (1823, -225, 0), (2080, 521), 0x0040, 0x00100009),
    row("mingliu-extb", 1024, (820, -204, 204), (820, -204, 204), (820, 204), 0x0040, 0x00100001),
    row("pmingliu-extb", 1024, (820, -204, 204), (820, -204, 204), (820, 204), 0x0040, 0x00100001),
    row("mingliu_hkscs-extb", 1024, (820, -204, 204), (820, -204, 204), (820, 204), 0x0040, 0x00100001),
    row("batang", 1024, (879, -145, 0), (879, -145, 152), (879, 145), 0x0040, 0x4008009f),
    row("batangche", 1024, (879, -145, 0), (879, -145, 152), (879, 145), 0x0040, 0x4008009f),
    row("gulim", 1024, (879, -145, 0), (879, -145, 152), (879, 145), 0x0040, 0x4008009f),
    row("dotum", 1024, (879, -145, 0), (879, -145, 152), (879, 145), 0x0040, 0x4008009f),
    row("malgun gothic", 2048, (2229, -495, 0), (1638, -410, 0), (2229, 495), 0x0040, 0x00080001),
    row("segoe ui symbol", 2048, (2210, -514, 0), (1491, -431, 269), (2210, 514), 0x0040, 0x00000001),
    row("segoe ui emoji", 2048, (1491, -431, 269), (1491, -431, 269), (2210, 514), 0x0040, 0x00000001),
    row("segoe ui historic", 2048, (2210, -514, 0), (1491, -431, 269), (2210, 514), 0x0040, 0x00000001),
    row("cambria math", 2048, (1595, -455, 353), (1593, -455, 353), (6383, 5045), 0x00c0, 0x2000019f),
    row("nirmala ui", 2048, (2210, -514, 0), (1491, -431, 269), (2210, 514), 0x0140, 0x00000001),
    row("leelawadee ui", 2048, (2210, -514, 0), (1491, -431, 269), (2210, 514), 0x0040, 0x00010101),
    row("leelawadee", 2048, (1960, -489, 0), (1960, -489, 171), (1960, 489), 0x0040, 0x20010001),
    row("tahoma", 2048, (2049, -423, 0), (1566, -423, 59), (2049, 423), 0x0040, 0x200101ff),
    row("arial", 2048, (1854, -434, 67), (1491, -431, 307), (1854, 434), 0x0040, 0x400001ff),
    row("times new roman", 2048, (1825, -443, 87), (1420, -442, 307), (1825, 443), 0x0040, 0x400001ff),
    row("sylfaen", 2048, (1510, -576, 611), (1510, -576, 611), (2062, 635), 0x0040, 0x2000009f),
    row("nyala", 2048, (1660, -480, 0), (1536, -348, 256), (1660, 480), 0x0040, 0x00000093),
    row("ebrima", 2048, (2210, -514, 57), (1491, -431, 269), (2210, 514), 0x0040, 0x00000093),
    row("gadugi", 2048, (2210, -514, 0), (1491, -431, 269), (2210, 514), 0x0040, 0x00000001),
    row("microsoft himalaya", 2048, (1212, -836, 0), (1212, -836, 174), (1212, 836), 0x0044, 0x00000001),
    row("myanmar text", 2048, (2122, -1689, 0), (1374, -674, 1763), (2122, 1689), 0x0040, 0x00000001),
    row("mv boli", 2048, (2333, -967, 0), (1464, -463, 264), (2333, 967), 0x0040, 0x00000001),
    row("mongolian baiti", 2048, (1729, -449, 184), (1729, -449, 184), (1729, 449), 0x0040, 0x00000001),
    row("microsoft yi baiti", 2048, (1760, -290, 53), (1760, -290, 104), (1760, 290), 0x0040, 0x00000001),
    row("mangal", 2048, (2542, -898, 0), (2542, -898, 0), (2542, 898), 0x0040, 0x00000001),
    row("vrinda", 2048, (2017, -778, 0), (2017, -778, 84), (2017, 778), 0x0040, 0x00000001),
    row("raavi", 2048, (2048, -1352, 0), (2011, -1352, 256), (2048, 1352), 0x0040, 0x00000001),
    row("shruti", 2048, (2091, -1352, 0), (2091, -1352, 320), (2091, 1352), 0x0040, 0x00000001),
    row("kalinga", 2048, (2040, -1000, 0), (2040, -1000, 1283), (2040, 1000), 0x0040, 0x00000001),
    row("latha", 2048, (2048, -762, 0), (2048, -1352, 0), (2048, 762), 0x0040, 0x00000001),
    row("gautami", 2048, (1892, -1664, 0), (1892, -1664, 348), (1892, 1664), 0x0040, 0x00000001),
    row("tunga", 2048, (2048, -1352, 0), (1650, -1356, 224), (2048, 1352), 0x0040, 0x00000001),
    row("kartika", 2048, (2013, -908, 0), (2013, -908, 0), (2013, 908), 0x0040, 0x00000001),
    row("iskoola pota", 2048, (1825, -500, 0), (1420, -500, 405), (1825, 500), 0x0040, 0x20000001),
    row("angsana new", 4096, (3854, -1679, 0), (3780, -980, 0), (3854, 1679), 0x0040, 0x00010001),
    row("cordia new", 4096, (3678, -2000, 0), (3658, -1040, 0), (3678, 2000), 0x0040, 0x00010001),
    row("browallia new", 2048, (1770, -789, 0), (1721, -592, 0), (1770, 789), 0x0040, 0x00010001),
    row("dokchampa", 2048, (2850, -1117, 0), (1999, -555, 200), (2850, 1117), 0x0080, 0x00010001),
    row("daunpenh", 2048, (1397, -1350, 0), (1397, -1350, 63), (1397, 1350), 0x0040, 0x00000001),
    row("khmer ui", 2048, (1888, -430, 0), (1491, -431, 269), (1888, 430), 0x0040, 0x00000001),
];

/// The vertical numbers of the Microsoft font `family` (a lower-case key), when measured.
#[must_use]
pub fn office_vertical(family: &str) -> Option<&'static OfficeVertical> {
    OFFICE_VERTICAL.iter().find(|v| v.family == family)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_lower_case_and_unique() {
        for (i, v) in OFFICE_VERTICAL.iter().enumerate() {
            assert_eq!(v.family, v.family.to_lowercase());
            assert!(OFFICE_VERTICAL.iter().skip(i + 1).all(|w| w.family != v.family), "{}", v.family);
            assert!(v.units_per_em > 0);
        }
    }

    #[test]
    fn every_open_substitute_family_of_word_has_its_numbers() {
        // the families Word draws a script with (and the CJK ones it continues to) that have an open substitute
        for fam in [
            "ms mincho",
            "ms gothic",
            "yu gothic",
            "malgun gothic",
            "batang",
            "pmingliu",
            "microsoft jhenghei",
            "mingliu-extb",
            "segoe ui symbol",
            "segoe ui emoji",
            "cambria math",
            "nirmala ui",
            "leelawadee ui",
            "arial",
            "times new roman",
            "sylfaen",
            "simsun",
            "microsoft yahei",
        ] {
            assert!(office_vertical(fam).is_some(), "{fam}");
        }
        assert_eq!(office_vertical("MS Mincho"), None);
        let m = office_vertical("segoe ui symbol").map(OfficeVertical::metrics);
        assert_eq!(m.map(|m| (m.units_per_em, m.us_win_ascent, m.us_win_descent)), Some((2048, 2210, 514)));
        let cjk = office_vertical("ms mincho").and_then(|v| v.metrics().code_page_range1).map(|c| (c >> 17) & 0x1f != 0);
        assert_eq!(cjk, Some(true));
    }
}
