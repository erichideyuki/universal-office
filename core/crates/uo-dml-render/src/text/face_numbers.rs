//! What PowerPoint reads of a font besides its advances, for the fonts Office documents name: the heights of a line and the
//! place and the thickness of the lines of the text. A browser tells none of the last four, so these are numbers of the
//! engine (no font file is shipped), read from the fonts PowerPoint drew the conformance corpus with; a font that is not here
//! has Calibri's, which is also what PowerPoint draws an unknown one with.

/// The numbers of a face, in 1/1000 em, up from the baseline unless said otherwise.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FaceNumbers {
    /// the win metrics, or the typographic ones with `USE_TYPO_METRICS` (the line gap above): the ascent and the descent
    pub ascent: f64,
    pub descent: f64,
    /// `hhea`: the ascent, the descent and the line gap
    pub line: [f64; 3],
    /// `post`: how far below the baseline the underline starts, and its thickness
    pub underline: f64,
    pub underline_size: f64,
    /// `OS/2`: the top of the strikethrough, and its thickness
    pub strike: f64,
    pub strike_size: f64,
}

impl FaceNumbers {
    /// The line gap that is not in the ascent and the descent already (the external leading of GDI).
    #[must_use]
    pub fn external_leading(&self) -> f64 {
        let [up, down, gap] = self.line;
        uo_jsnum::math::max(0.0, gap - (self.ascent + self.descent - up - down))
    }
}

/// `[ascent, descent, hhea ascent, hhea descent, line gap, underline, underline size, strike, strike size]` of the regular face; with two, of the bold one;
/// with four, of the italic and the bold italic ones too.
type Row = (&'static str, &'static [[i16; 9]]);

#[rustfmt::skip]
const FACES: &[Row] = &[
    ("aptos", &[[939, 282, 939, 282, 0, 49, 24, 357, 50]]),
    ("aptos display", &[[939, 282, 939, 282, 0, 49, 24, 357, 50]]),
    ("aptos narrow", &[[939, 282, 939, 282, 0, 49, 24, 357, 50]]),
    ("arial", &[[905, 212, 905, 212, 33, 106, 73, 259, 50], [905, 212, 905, 212, 33, 106, 105, 259, 50]]),
    ("arial black", &[[1101, 310, 1101, 310, 0, 125, 60, 259, 50]]),
    ("arial narrow", &[[922, 210, 936, 212, 0, 106, 73, 259, 50], [933, 210, 936, 212, 0, 106, 73, 259, 50], [915, 210, 936, 212, 0, 106, 73, 259, 50], [936, 212, 936, 212, 0, 106, 105, 259, 50]]),
    ("bahnschrift", &[[994, 206, 794, 206, 200, 49, 24, 304, 50]]),
    ("book antiqua", &[[960, 282, 923, 282, 0, 131, 58, 259, 50], [923, 265, 923, 282, 0, 131, 58, 259, 50], [922, 280, 923, 282, 0, 131, 58, 259, 50], [922, 281, 923, 282, 0, 131, 58, 259, 50]]),
    ("bookman old style", &[[894, 231, 942, 232, 0, 125, 60, 259, 50], [941, 231, 942, 232, 0, 125, 60, 259, 50], [875, 232, 942, 232, 0, 125, 60, 259, 50], [942, 231, 942, 232, 0, 125, 60, 259, 50]]),
    ("caladea", &[[950, 222, 950, 222, 0, 61, 57, 280, 57], [950, 222, 950, 222, 0, 51, 76, 290, 76]]),
    ("calibri", &[[952, 269, 750, 250, 221, 113, 65, 250, 65], [952, 269, 750, 250, 221, 113, 65, 250, 91]]),
    ("calibri light", &[[952, 269, 750, 250, 221, 127, 51, 250, 65]]),
    ("cambria", &[[950, 222, 950, 222, 0, 61, 57, 249, 50], [950, 222, 950, 222, 0, 51, 76, 249, 50]]),
    ("candara", &[[952, 269, 725, 275, 221, 65, 10, 259, 50]]),
    ("carlito", &[[952, 269, 750, 250, 221, 50, 95, 250, 65]]),
    ("century", &[[986, 216, 986, 216, 0, 100, 50, 259, 50]]),
    ("century gothic", &[[971, 220, 1006, 220, 0, 96, 58, 259, 50], [992, 220, 1006, 220, 0, 92, 90, 259, 50], [971, 220, 1006, 220, 0, 96, 58, 259, 50], [1006, 220, 1006, 220, 0, 92, 90, 259, 50]]),
    ("comic sans ms", &[[1102, 292, 1102, 292, 0, 133, 85, 308, 85]]),
    ("consolas", &[[920, 251, 743, 257, 171, 130, 70, 250, 50], [920, 251, 743, 257, 171, 106, 95, 250, 95]]),
    ("constantia", &[[952, 269, 751, 249, 221, 75, 50, 220, 49]]),
    ("corbel", &[[952, 269, 744, 256, 208, 93, 59, 250, 50]]),
    ("courier new", &[[833, 300, 833, 300, 0, 233, 41, 259, 50], [833, 300, 833, 300, 0, 233, 100, 259, 50]]),
    ("franklin gothic medium", &[[917, 217, 917, 217, 0, 75, 50, 259, 50]]),
    ("gabriola", &[[1384, 316, 684, 316, 700, 68, 34, 183, 34]]),
    ("garamond", &[[862, 263, 862, 263, 0, 75, 50, 259, 50]]),
    ("georgia", &[[917, 219, 917, 219, 0, 88, 49, 290, 49], [917, 219, 917, 219, 0, 88, 60, 302, 60], [917, 219, 917, 219, 0, 89, 47, 288, 47], [917, 219, 917, 219, 0, 88, 59, 302, 59]]),
    ("gill sans mt", &[[929, 230, 929, 230, 0, 75, 50, 259, 50]]),
    ("impact", &[[1009, 211, 1009, 211, 0, 100, 50, 337, 50]]),
    ("liberation mono", &[[833, 300, 833, 300, 0, 192, 41, 259, 50], [833, 300, 833, 300, 0, 133, 100, 259, 50]]),
    ("liberation sans", &[[905, 212, 905, 212, 33, 33, 73, 259, 50], [905, 212, 905, 212, 33, 1, 105, 259, 50]]),
    ("liberation sans narrow", &[[859, 210, 936, 212, 0, 106, 73, 259, 50], [859, 210, 936, 212, 0, 106, 105, 259, 50]]),
    ("liberation serif", &[[891, 216, 891, 216, 42, 60, 49, 205, 49], [891, 216, 891, 216, 42, 14, 95, 259, 50], [891, 216, 891, 216, 42, 60, 49, 259, 50], [891, 216, 891, 216, 42, 14, 95, 259, 50]]),
    ("lucida sans unicode", &[[1097, 440, 1097, 440, 0, 100, 50, 283, 50]]),
    ("microsoft sans serif", &[[922, 210, 922, 210, 0, 107, 50, 259, 50]]),
    ("palatino linotype", &[[1050, 299, 732, 284, 333, 102, 59, 259, 59], [1050, 299, 732, 284, 333, 102, 59, 259, 60], [1050, 299, 732, 284, 333, 102, 59, 259, 59], [1050, 299, 732, 284, 333, 125, 50, 259, 59]]),
    ("poppins", &[[1150, 350, 1050, 350, 100, 75, 50, 328, 50], [1150, 350, 1050, 350, 100, 75, 50, 334, 50]]),
    ("rockwell", &[[946, 229, 946, 229, 0, 78, 50, 259, 50], [946, 229, 946, 229, 0, 78, 68, 259, 68], [946, 229, 946, 229, 0, 78, 50, 259, 50], [946, 229, 946, 229, 0, 75, 50, 259, 50]]),
    ("segoe ui", &[[1079, 251, 1079, 251, 0, 87, 58, 259, 50]]),
    ("segoe ui light", &[[1079, 251, 1079, 251, 0, 87, 58, 259, 50]]),
    ("segoe ui semibold", &[[1079, 251, 1079, 251, 0, 87, 58, 259, 50], [1079, 251, 1079, 251, 0, 87, 58, 259, 50], [1079, 251, 1079, 251, 4, 87, 58, 259, 50], [1079, 251, 1079, 251, 0, 87, 58, 259, 50]]),
    ("symbol", &[[1005, 220, 1005, 220, 0, 109, 49, 259, 50]]),
    ("tahoma", &[[1000, 207, 1000, 207, 0, 83, 63, 336, 63], [1000, 207, 1000, 207, 0, 70, 98, 336, 98]]),
    ("times new roman", &[[891, 216, 891, 216, 42, 109, 49, 259, 50], [891, 216, 891, 216, 42, 109, 95, 259, 50]]),
    ("trebuchet ms", &[[939, 222, 939, 222, 0, 127, 62, 259, 62], [939, 222, 939, 222, 0, 127, 98, 259, 98], [939, 222, 939, 222, 0, 127, 62, 259, 62], [939, 222, 939, 222, 0, 127, 98, 212, 98]]),
    ("tw cen mt", &[[856, 233, 856, 233, 0, 74, 59, 259, 59]]),
    ("verdana", &[[1005, 210, 1005, 210, 0, 88, 59, 332, 59], [1005, 210, 1005, 210, 0, 68, 103, 377, 103]]),
    ("webdings", &[[800, 200, 800, 200, 0, 133, 49, 259, 49]]),
    ("wingdings", &[[899, 211, 899, 211, 0, 98, 49, 391, 49]]),
    ("wingdings 2", &[[843, 211, 843, 211, 0, 98, 49, 391, 49]]),
    ("wingdings 3", &[[928, 211, 928, 211, 0, 98, 49, 391, 49]]),
];

/// The fonts whose pair kerning is only in `GPOS`: PowerPoint reads the `kern` table and draws them without any.
#[must_use]
pub fn no_kern_table(family: &str) -> bool {
    let name = super::measure::split_face(family).0;
    [
        "bahnschrift",
        "caladea",
        "carlito",
        "comic sans ms",
        "courier new",
        "ebrima",
        "gabriola",
        "georgia",
        "microsoft sans serif",
        "mv boli",
        "nirmala ui",
        "yu gothic",
        "yu mincho",
    ]
    .iter()
    .any(|n| n.eq_ignore_ascii_case(name))
}

/// The name a font of the theme's script list has in the tables.
pub(super) fn english(name: &str) -> &str {
    match name {
        "游ゴシック" | "游ゴシック Light" => "yu gothic",
        "游明朝" => "yu mincho",
        "ＭＳ ゴシック" => "ms gothic",
        "ＭＳ Ｐゴシック" => "ms pgothic",
        "ＭＳ 明朝" => "ms mincho",
        "ＭＳ Ｐ明朝" => "ms pmincho",
        "맑은 고딕" => "malgun gothic",
        "等线" | "等线 Light" => "dengxian",
        "宋体" => "simsun",
        "新細明體" => "pmingliu",
        n => n,
    }
}

/// The numbers of `family` (a name with a fallback context is matched by its family); the heights of the fonts of the other
/// scripts are the ones Word was measured with ([`uo_fonts::catalog::office_metrics`]).
#[must_use]
pub fn face_numbers(family: &str, bold: bool, italic: bool) -> FaceNumbers {
    let of = |name: &str| FACES.iter().find(|f| f.0.eq_ignore_ascii_case(name)).map(|f| f.1);
    let name =
        english(super::measure::split_face(family).0.trim_matches(|c: char| c == '"' || c == '\'' || uo_jsnum::text::is_js_space(c)));
    let faces = of(name).or_else(|| of("calibri")).unwrap_or(&[]);
    let at = usize::from(bold) + 2 * usize::from(italic);
    let [ascent, descent, up, down, gap, underline, underline_size, strike, strike_size] =
        faces.get(at).or_else(|| faces.get(usize::from(bold))).or_else(|| faces.first()).copied().unwrap_or_default().map(f64::from);
    let mut out = FaceNumbers { ascent, descent, line: [up, down, gap], underline, underline_size, strike, strike_size };
    if of(name).is_none()
        && let Some(v) = uo_fonts::catalog::office_metrics::office_vertical(&name.to_lowercase())
    {
        let em = |units: f64| units * 1000.0 / f64::from(v.units_per_em);
        let (up, down) = if v.fs_selection & 0x80 != 0 {
            (f64::from(v.typo.0) + f64::from(v.typo.2.max(0)), -f64::from(v.typo.1))
        } else {
            (f64::from(v.win.0), f64::from(v.win.1))
        };
        (out.ascent, out.descent) = (em(up), em(down));
        out.line = [em(f64::from(v.hhea.0)), em(-f64::from(v.hhea.1)), em(f64::from(v.hhea.2))];
    }
    out
}
