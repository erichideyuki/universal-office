//! The numbers of the Microsoft text fonts that have an open metric twin (Calibri and Carlito, Cambria and Caladea, Arial,
//! Times New Roman and Courier New and the Liberation fonts), so a host that draws with the twin lays a line out as Office
//! does with the font. The twins have the advances, and other vertical numbers: Caladea is in 1/1000 em (0.4 pt over a page
//! of Cambria), the lines of the post table are their own, and none has the heights in whole pixels that Windows gives Arial, Times
//! New Roman and Courier New at small sizes (Courier New 10 pt: 65 px over the baseline for the 69 of its
//! `usWinAscent`). Word draws the underlines, compresses the lines and aligns the characters by them.
//!
//! The rows are printed by `write/tools/fallback-lab/office-metrics.mjs --faces` on a Windows: the header numbers as
//! [`super::office_metrics`], the heights as `GetTextMetrics` answers them. No font file and no table of one is kept.

use super::office_metrics::{OfficeVertical, row};
use crate::face::FontMetrics;
use crate::vdmx::VdmxEntry;

/// The numbers of one face of a Microsoft font.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OfficeFace {
    pub vertical: OfficeVertical,
    /// 1 bold, 2 italic, 3 both
    pub style: u8,
    /// OS/2 `xAvgCharWidth`
    pub average_width: i16,
    /// OS/2 `yStrikeoutPosition`, `yStrikeoutSize`
    pub strikeout: (i16, i16),
    /// post `underlinePosition`, `underlineThickness`
    pub underline: (i16, i16),
    /// OS/2 `ySuperscriptYOffset`
    pub superscript: i16,
    /// the ascent and the descent that Windows reports at the sizes 1, 1.5 … 30.5 pt of 600 dpi: how far (`'m'`: 0) they are
    /// from `usWinAscent` and `usWinDescent` at that size; empty: they are those
    pub device: [&'static str; 2],
}

impl OfficeFace {
    /// The metrics of the font (without the PANOSE, which the twins share in class).
    #[must_use]
    pub fn metrics(&self) -> FontMetrics {
        FontMetrics {
            y_superscript_y_offset: Some(self.superscript),
            x_avg_char_width: Some(self.average_width),
            strikeout: Some(self.strikeout),
            underline_position: self.underline.0,
            underline_thickness: self.underline.1,
            ..self.vertical.metrics()
        }
    }

    /// The heights of the font in the form of `Face::vdmx`, at the sizes of [`OfficeFace::device`].
    #[must_use]
    pub fn vdmx(&self, ppem: u16) -> Option<VdmxEntry> {
        // the size of half points whose em this is
        let half = (u32::from(ppem) * 12 + 25) / 50;
        let k = usize::try_from(half.checked_sub(2)?).ok()?;
        let upm = u32::from(self.vertical.units_per_em);
        let of = |list: &str, win: u16| {
            let by = i32::from(*list.as_bytes().get(k)?) - i32::from(b'm');
            i16::try_from(i32::try_from((2 * u32::from(win) * u32::from(ppem) + upm) / (2 * upm)).ok()? + by).ok()
        };
        if (half * 50 + 6) / 12 != u32::from(ppem) {
            return None;
        }
        let [up, down] = self.device;
        Some(VdmxEntry { y_max: of(up, self.vertical.win.0)?, y_min: -of(down, self.vertical.win.1)? })
    }
}

/// The numbers of a face of `family` (a lower-case key): one of the Microsoft fonts, or the open twin that stands in for it.
#[must_use]
pub fn office_face(family: &str, bold: bool, italic: bool) -> Option<&'static OfficeFace> {
    let style = u8::from(bold) + 2 * u8::from(italic);
    let family = match family {
        "carlito" => "calibri",
        "caladea" => "cambria",
        "liberation sans" => "arial",
        "liberation serif" => "times new roman",
        "liberation mono" => "courier new",
        f => f,
    };
    OFFICE_FACES.iter().find(|f| f.style == style && f.vertical.family == family)
}

#[expect(clippy::too_many_arguments, reason = "a row of the table")]
const fn face(
    vertical: OfficeVertical,
    style: u8,
    average_width: i16,
    strikeout: (i16, i16),
    underline: (i16, i16),
    superscript: i16,
    up: &'static str,
    down: &'static str,
) -> OfficeFace {
    OfficeFace { vertical, style, average_width, strikeout, underline, superscript, device: [up, down] }
}

/// Of each family the regular, bold, italic and bold italic face.
pub const OFFICE_FACES: [OfficeFace; 20] = [
    face(
        row("calibri", 2048, (1536, -512, 452), (1536, -512, 452), (1950, 550), 0x0040, 0x200001ff),
        0,
        1067,
        (512, 134),
        (-232, 134),
        976,
        "",
        "",
    ),
    face(
        row("calibri", 2048, (1536, -512, 452), (1536, -512, 452), (1950, 550), 0x0020, 0x200001ff),
        1,
        1098,
        (512, 186),
        (-232, 134),
        976,
        "",
        "",
    ),
    face(
        row("calibri", 2048, (1536, -512, 452), (1536, -512, 452), (1950, 550), 0x0001, 0x200001bf),
        2,
        1067,
        (512, 134),
        (-232, 134),
        976,
        "",
        "",
    ),
    face(
        row("calibri", 2048, (1536, -512, 452), (1536, -512, 452), (1950, 550), 0x0021, 0x200001bf),
        3,
        1099,
        (512, 186),
        (-232, 134),
        976,
        "",
        "",
    ),
    face(
        row("cambria", 2048, (1946, -455, 0), (1593, -455, 353), (1946, 455), 0x0040, 0x2000019f),
        0,
        1260,
        (510, 102),
        (-125, 116),
        503,
        "",
        "",
    ),
    face(
        row("cambria", 2048, (1946, -455, 0), (1593, -455, 353), (1946, 455), 0x0020, 0x2000019f),
        1,
        1228,
        (510, 102),
        (-105, 156),
        503,
        "",
        "",
    ),
    face(
        row("cambria", 2048, (1946, -455, 0), (1593, -455, 353), (1946, 455), 0x0001, 0x2000019f),
        2,
        1111,
        (510, 102),
        (-125, 116),
        503,
        "",
        "",
    ),
    face(
        row("cambria", 2048, (1946, -455, 0), (1593, -455, 353), (1946, 455), 0x0021, 0x2000019f),
        3,
        1198,
        (510, 102),
        (-105, 156),
        503,
        "",
        "",
    ),
    face(
        row("arial", 2048, (1854, -434, 67), (1491, -431, 307), (1854, 434), 0x0040, 0x400001ff),
        0,
        904,
        (530, 102),
        (-217, 150),
        977,
        "nnmmmnnmmmnmmmlmllllmlllllllllllkllllklklkklklkkkklkkkklkkkk",
        "mmmnmmmnmmmnnnnnmmmnnnnnmnnnnnoonnnnnmonmmnnmmonmnnmnmnonnnn",
    ),
    face(
        row("arial", 2048, (1854, -434, 67), (1491, -431, 307), (1854, 434), 0x0020, 0x400001ff),
        1,
        980,
        (530, 102),
        (-217, 215),
        977,
        "nnmmnnnonnonmnnnoooopoooopoppppppppppppqrqqqqrqqrqsrrrrsrrsr",
        "mmmnnnmnnnnoooononnnoononnnnooooooomolnmmmmmmmnnmnmnmmnnnnnn",
    ),
    face(
        row("arial", 2048, (1854, -434, 67), (1491, -425, 307), (1854, 434), 0x0001, 0x400001bf),
        2,
        904,
        (530, 102),
        (-217, 150),
        977,
        "nnnmmnmnmmnmllmmllllmmllllllllllklllkklklkkkkkkkkkkkkkjkkjkj",
        "nmmnnnnnnnmonnnnnmnnnoonmnmmnnnnnnmmnmnnmnmmmnnnmnnmmmnnmnnm",
    ),
    face(
        row("arial", 2048, (1854, -434, 67), (1491, -431, 307), (1854, 434), 0x0021, 0x400001bf),
        3,
        980,
        (530, 102),
        (-217, 215),
        977,
        "nnmmmnnmmmnmmnmnmmnmonnnnonnnnnoopppppppppopppqpqqqqqqqqqqqr",
        "mmmnmnmnnmmnnnnnnnmnnonnnnnnonooonnnnmmmmmmmmmnmmmmmmmnnnnmn",
    ),
    face(
        row("times new roman", 2048, (1825, -443, 87), (1420, -442, 307), (1825, 443), 0x0040, 0x400001ff),
        0,
        821,
        (530, 102),
        (-223, 100),
        928,
        "nmmlnmmmnnmmnmmnmnmnmmnmnmmmnmmmlmmmmnnnmmmmnnonnnonnonnnnno",
        "mmmmnnnnnnnnnnooooooooopppppppppppqoooonnnnnnoooooooooppoooo",
    ),
    face(
        row("times new roman", 2048, (1825, -443, 87), (1387, -442, 307), (1825, 443), 0x0020, 0x400001ff),
        1,
        874,
        (530, 102),
        (-223, 195),
        928,
        "ommmomnnoonooonoopnooopopopoppppoppqpqqrppqqrqrrrqrrrrrrrsrs",
        "mmmmmmmmmmmmmmnnmnmmmmmmmmnmmmmmmmnnmmmmmmmmlmmmmmmmmlmmnmmm",
    ),
    face(
        row("times new roman", 2048, (1825, -443, 87), (1422, -442, 307), (1825, 443), 0x0001, 0x400001bf),
        2,
        823,
        (530, 102),
        (-223, 100),
        928,
        "mmmlnnnnnnmmmmmnmnmnmmnmnmmmnmmmlmmmmnnnmmmmnmnnmmnmmnmmmnmn",
        "mmmmnnnnnnnnnnooooooooopppppppppppqoooonnnmmlmnnnmmmmmnommmm",
    ),
    face(
        row("times new roman", 2048, (1825, -443, 87), (1387, -442, 307), (1825, 443), 0x0021, 0x400001bf),
        3,
        844,
        (530, 102),
        (-223, 195),
        928,
        "nmmmonoonnnnmnnnnonnnnnnnnnnnnnnnnnnooopnnnooopoonpoopoonpop",
        "nnnmnmmmmmmmmmmmmmmnmmmmmnmmmmmmmmmmmmmmmmmmlmmmmmmmmlmmmnmm",
    ),
    face(
        row("courier new", 2048, (1705, -615, 0), (1255, -386, 0), (1705, 615), 0x0040, 0x400001ff),
        0,
        1229,
        (530, 102),
        (-477, 84),
        865,
        "lnnmnmmkkkjlkljkjjikjjjhihiijiihhgfighghfgfgggfefeddgefeedee",
        "mmmmlllllllllkkkkkkkjjjjkjjjiiijiiiiiiiihhhihhhhhgghggggfffg",
    ),
    face(
        row("courier new", 2048, (1705, -615, 0), (1297, -428, 0), (1705, 615), 0x0020, 0x400001ff),
        1,
        1229,
        (530, 102),
        (-477, 205),
        865,
        "nnnmmmmmnmlllnmmmlkomnnlmnomnnlonnmmmnonnmmnnommnonnoooppoop",
        "nmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm",
    ),
    face(
        row("courier new", 2048, (1705, -615, 0), (1255, -386, 0), (1705, 615), 0x0001, 0x400001bf),
        2,
        1229,
        (530, 102),
        (-477, 84),
        865,
        "lonnnnmnnnmmmonnnmmomnmmmkjlkljkkjjlkiijhihiiihihhghighghfgh",
        "mmmmlllmlllllllljjjljjjjjjjjiiijiiiiiiiihhhihhhhghhgfffgffff",
    ),
    face(
        row("courier new", 2048, (1705, -615, 0), (1297, -428, 0), (1705, 615), 0x0021, 0x400001bf),
        3,
        1229,
        (530, 102),
        (-477, 205),
        865,
        "nnnmnmnnonmmmmnonnmnnoomnmpnoonnpononnppooonppoopoppqoooqppo",
        "nmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm",
    ),
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_twins_have_the_numbers_of_their_fonts() {
        let calibri = office_face("carlito", false, true).unwrap();
        assert_eq!((calibri.vertical.family, calibri.vertical.win, calibri.vdmx(83)), ("calibri", (1950, 550), None));
        assert_eq!(office_face("verdana", false, false), None);
        for f in &OFFICE_FACES {
            assert!(f.device.iter().all(|d| d.is_empty() || d.len() == 60), "{f:?}");
        }
    }

    #[test]
    fn the_device_heights_are_of_the_sizes_of_a_line_at_600_dpi() {
        let courier = office_face("courier new", false, false).unwrap();
        let at = |ppem| courier.vdmx(ppem).map(|v| (v.y_max, v.y_min));
        // 10, 11, 14, 20 and 24 pt; 90 px is no size of half points, 667 px (80 pt) is past the table
        assert_eq!([at(83), at(92), at(117), at(167), at(200)], [(65, -23), (74, -25), (93, -32), (133, -46), (160, -55)].map(Some));
        assert_eq!([at(90), at(667), at(0)], [None; 3]);
    }
}
