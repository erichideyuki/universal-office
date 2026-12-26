//! The fonts Word, PowerPoint and Excel fall back to for a character the run's font lacks, per script and East Asian
//! language: measured in Office 365 (pt-BR UI, Windows 11, 2026-12-11) by `write/tools/fallback-lab` — one sample per
//! script in runs whose font is Calibri, Times New Roman, Arial, Aptos, Cambria or Georgia, with the script's slot
//! (`w:eastAsia`/`w:cs`, `a:ea`/`a:cs`) unset, named and (Word) theme-referenced, with and without the script's
//! language; the face of each character read back from the fonts the app's XPS embeds. The measurements are
//! `core/tests/fixtures/fallback-oracle/{word,ppt,xl}.json`; the record is `core/docs/modules/uo-fonts.md` ("Script
//! fallbacks measured in Office (2026-12)").
//!
//! [`script_fallbacks`] answers the families to try, in order, for a [`Script`] (from [`script_of`]); the host checks
//! each for the glyph through its own substitution (a family it does not have is skipped), so the answer is
//! deterministic for a given font set. What decides among a script's families besides the script is the
//! [`FallbackStyle`]: whether the deciding face is a serif ([`panose_serif`]) and whether the run named a face in the
//! script's slot. The run's LANGUAGE does not change the fallback in Word or Excel (measured: Han in `ja-JP`, `zh-CN`,
//! `zh-TW`, `zh-HK`, `ko-KR`, `en-US` or none all fall to the same face); in PowerPoint it picks the theme's
//! `a:font script` face of the run's slot, which is the slot's resolution (`uo-dml-render` `text::fallback`), not
//! this table.
//!
//! Where a list holds two families the first is what Office draws when that font is loaded and the second what it
//! draws otherwise: Office's cloud fonts (MS Mincho, PMingLiU, Angsana New, Mangal... on a Windows without them)
//! load when a run asks for them by name and then stay loaded in the session. A fresh PowerPoint draws serif Han in
//! Yu Gothic and serif Bopomofo in SimSun (this measurement); the wave-5 measurement, in a session where an explicit
//! `a:ea` had loaded MS Mincho and PMingLiU, drew them in MS Mincho and PMingLiU (record `uo-pdf.md`, "Fallback fonts").
//!
//! The Write layout's own chain ([`word_chain`]) puts the measured Word families before the general tail of the frozen
//! TS (`fallbackOrder`, para.ts:200), which the Slides PDF's TS rule also uses.

/// The Office application whose fallback is asked for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum OfficeApp {
    Word,
    PowerPoint,
    Excel,
}

/// The scripts (and symbol classes) with a measured fallback. Han covers kana, the CJK punctuation and symbols and the
/// full-width forms (Office treats them alike); the Indic scripts are kept apart for their open substitutes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Script {
    Hani,
    Hang,
    Bopo,
    Yiii,
    Arab,
    Hebr,
    Syrc,
    Thaa,
    Deva,
    Beng,
    Guru,
    Gujr,
    Orya,
    Taml,
    Telu,
    Knda,
    Mlym,
    Sinh,
    Thai,
    Laoo,
    Khmr,
    Tibt,
    Mymr,
    Geor,
    Armn,
    Ethi,
    Nkoo,
    Tfng,
    Cher,
    Cans,
    Mong,
    /// misc. technical, enclosed alphanumerics, box drawing, geometric shapes, misc. symbols, dingbats, misc. symbols
    /// and arrows (ISO 15924 Zsym)
    Symbols,
    /// arrows U+2190–U+21FF (Zmth)
    Arrows,
    /// mathematical operators (Zmth)
    Math,
    /// mathematical alphanumeric symbols U+1D400–U+1D7FF (Zmth)
    MathAlnum,
    /// the emoji planes U+1F000–U+1FAFF (Zsye)
    Emoji,
}

impl Script {
    /// Every script of the tables.
    pub const ALL: [Script; 36] = [
        Script::Hani,
        Script::Hang,
        Script::Bopo,
        Script::Yiii,
        Script::Arab,
        Script::Hebr,
        Script::Syrc,
        Script::Thaa,
        Script::Deva,
        Script::Beng,
        Script::Guru,
        Script::Gujr,
        Script::Orya,
        Script::Taml,
        Script::Telu,
        Script::Knda,
        Script::Mlym,
        Script::Sinh,
        Script::Thai,
        Script::Laoo,
        Script::Khmr,
        Script::Tibt,
        Script::Mymr,
        Script::Geor,
        Script::Armn,
        Script::Ethi,
        Script::Nkoo,
        Script::Tfng,
        Script::Cher,
        Script::Cans,
        Script::Mong,
        Script::Symbols,
        Script::Arrows,
        Script::Math,
        Script::MathAlnum,
        Script::Emoji,
    ];

    /// The lower-case ISO 15924 tag (`zsym`, `zmth`, `zsye` for the symbol classes): the key of the open substitutes
    /// ([`crate::catalog::script_substitute`]).
    #[must_use]
    pub fn tag(self) -> &'static str {
        match self {
            Script::Hani => "hani",
            Script::Hang => "hang",
            Script::Bopo => "bopo",
            Script::Yiii => "yiii",
            Script::Arab => "arab",
            Script::Hebr => "hebr",
            Script::Syrc => "syrc",
            Script::Thaa => "thaa",
            Script::Deva => "deva",
            Script::Beng => "beng",
            Script::Guru => "guru",
            Script::Gujr => "gujr",
            Script::Orya => "orya",
            Script::Taml => "taml",
            Script::Telu => "telu",
            Script::Knda => "knda",
            Script::Mlym => "mlym",
            Script::Sinh => "sinh",
            Script::Thai => "thai",
            Script::Laoo => "laoo",
            Script::Khmr => "khmr",
            Script::Tibt => "tibt",
            Script::Mymr => "mymr",
            Script::Geor => "geor",
            Script::Armn => "armn",
            Script::Ethi => "ethi",
            Script::Nkoo => "nkoo",
            Script::Tfng => "tfng",
            Script::Cher => "cher",
            Script::Cans => "cans",
            Script::Mong => "mong",
            Script::Symbols => "zsym",
            Script::Arrows | Script::Math | Script::MathAlnum => "zmth",
            Script::Emoji => "zsye",
        }
    }
}

/// The [`Script`] of `cp` (`None`: Latin, Greek, Cyrillic, punctuation... — the scripts Office's Latin fonts carry).
#[must_use]
pub fn script_of(cp: u32) -> Option<Script> {
    Some(match cp {
        0x0530..=0x058f | 0xfb13..=0xfb17 => Script::Armn,
        0x0590..=0x05ff | 0xfb1d..=0xfb4f => Script::Hebr,
        0x0600..=0x06ff | 0x0750..=0x077f | 0x0870..=0x08ff | 0xfb50..=0xfdff | 0xfe70..=0xfeff => Script::Arab,
        0x0700..=0x074f | 0x0860..=0x086f => Script::Syrc,
        0x0780..=0x07bf => Script::Thaa,
        0x07c0..=0x07ff => Script::Nkoo,
        0x0900..=0x097f | 0xa8e0..=0xa8ff | 0x1cd0..=0x1cff => Script::Deva,
        0x0980..=0x09ff => Script::Beng,
        0x0a00..=0x0a7f => Script::Guru,
        0x0a80..=0x0aff => Script::Gujr,
        0x0b00..=0x0b7f => Script::Orya,
        0x0b80..=0x0bff => Script::Taml,
        0x0c00..=0x0c7f => Script::Telu,
        0x0c80..=0x0cff => Script::Knda,
        0x0d00..=0x0d7f => Script::Mlym,
        0x0d80..=0x0dff => Script::Sinh,
        0x0e00..=0x0e7f => Script::Thai,
        0x0e80..=0x0eff => Script::Laoo,
        0x0f00..=0x0fff => Script::Tibt,
        0x1000..=0x109f | 0xa9e0..=0xa9ff | 0xaa60..=0xaa7f => Script::Mymr,
        0x10a0..=0x10ff | 0x1c90..=0x1cbf | 0x2d00..=0x2d2f => Script::Geor,
        0x1100..=0x11ff | 0x3130..=0x318f | 0xa960..=0xa97f | 0xac00..=0xd7ff | 0xffa0..=0xffdc => Script::Hang,
        0x1200..=0x139f | 0x2d80..=0x2ddf | 0xab00..=0xab2f => Script::Ethi,
        0x13a0..=0x13ff | 0xab70..=0xabbf => Script::Cher,
        0x1400..=0x167f | 0x18b0..=0x18ff => Script::Cans,
        0x1780..=0x17ff | 0x19e0..=0x19ff => Script::Khmr,
        0x1800..=0x18af => Script::Mong,
        0x2d30..=0x2d7f => Script::Tfng,
        0x3100..=0x312f | 0x31a0..=0x31bf => Script::Bopo,
        0xa000..=0xa4cf => Script::Yiii,
        0x2e80..=0x2fdf
        | 0x2ff0..=0x30ff
        | 0x31c0..=0x31ff
        | 0x3200..=0x4dbf
        | 0x4e00..=0x9fff
        | 0xf900..=0xfaff
        | 0xfe30..=0xfe4f
        | 0xff00..=0xffef
        | 0x20000..=0x3ffff => Script::Hani,
        0x2190..=0x21ff => Script::Arrows,
        0x2200..=0x22ff | 0x27c0..=0x27ef | 0x2980..=0x2aff => Script::Math,
        0x2300..=0x23ff | 0x2460..=0x27bf | 0x2b00..=0x2bff => Script::Symbols,
        0x1d400..=0x1d7ff => Script::MathAlnum,
        0x1f000..=0x1faff => Script::Emoji,
        _ => return None,
    })
}

/// What decides among a script's fallback families besides the script.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct FallbackStyle {
    /// The deciding face is a serif ([`panose_serif`]). Word: the face drawing the run's slot (eastAsia or cs, else
    /// ascii), for the East Asian scripts as [`word_east_asian_style`] says; PowerPoint and Excel: the latin face, and for
    /// Arabic/Hebrew under a named `a:cs` the `a:cs` face.
    pub serif: bool,
    /// The run names a face in the script's slot which lacks the character (Word: an eastAsia slot by name or by theme
    /// reference; PowerPoint: an `a:ea`/`a:cs` face, explicit or through the theme).
    pub slot_named: bool,
}

const MS_GOTHIC: &[&str] = &["MS Gothic"];
// Word's Han (2026-12-26, `word/fallback/fl-*`): the first of these that has the character. The Japanese face, Yu Gothic (說
// and 门), then the Korean and the Chinese faces of a sans serif, or SimSun of a serif; the supplementary ideographs in
// MingLiU-ExtB or PMingLiU-ExtB. The two last of the serif list were not measured: no character needed them.
const MINCHO_SANS: &[&str] = &["MS Mincho", "Yu Gothic", "Malgun Gothic", "Microsoft JhengHei", "MingLiU-ExtB"];
const MINCHO_SERIF: &[&str] = &["MS Mincho", "Yu Gothic", "SimSun", "PMingLiU-ExtB", "Microsoft JhengHei", "Malgun Gothic"];
const GOTHIC_SANS: &[&str] = &["MS Gothic", "Yu Gothic", "Malgun Gothic", "Microsoft JhengHei", "MingLiU-ExtB"];
const BATANG: &[&str] = &["Batang"];
const MALGUN: &[&str] = &["Malgun Gothic"];
const PMINGLIU: &[&str] = &["PMingLiU"];
const JHENGHEI: &[&str] = &["Microsoft JhengHei"];
const YI: &[&str] = &["Microsoft Yi Baiti"];
const TIMES: &[&str] = &["Times New Roman"];
const ARIAL: &[&str] = &["Arial"];
const TIMES_ARIAL: &[&str] = &["Times New Roman", "Arial"];
const HISTORIC: &[&str] = &["Segoe UI Historic"];
const MV_BOLI: &[&str] = &["MV Boli"];
const NIRMALA: &[&str] = &["Nirmala UI"];
const LEELAWADEE: &[&str] = &["Leelawadee UI"];
const ANGSANA: &[&str] = &["Angsana New"];
const TAHOMA: &[&str] = &["Tahoma"];
const HIMALAYA: &[&str] = &["Microsoft Himalaya"];
const MYANMAR: &[&str] = &["Myanmar Text"];
const SYLFAEN: &[&str] = &["Sylfaen"];
const EBRIMA: &[&str] = &["Ebrima"];
const GADUGI: &[&str] = &["Gadugi"];
const MONGOLIAN: &[&str] = &["Mongolian Baiti"];
const SYMBOL: &[&str] = &["Segoe UI Symbol"];
const CAMBRIA_MATH: &[&str] = &["Cambria Math"];
const EMOJI: &[&str] = &["Segoe UI Emoji"];
const TIMES_MATH: &[&str] = &["Times New Roman", "Cambria Math"];

// PowerPoint and Excel: serif Han and Bopomofo (see the module note on cloud fonts)
const MINCHO_YU: &[&str] = &["MS Mincho", "Yu Gothic"];
const MINGLIU_SIMSUN: &[&str] = &["PMingLiU", "SimSun"];
const YU_GOTHIC: &[&str] = &["Yu Gothic"];
const SIMSUN: &[&str] = &["SimSun"];

/// The families `app` tries, in order, for a character of `script` the run's face lacks. Empty when the app's
/// answer is not this table's: Word's symbols, arrows and operators (the layout's class rule and the general tail
/// already give the measured Segoe UI Symbol / Times New Roman / Arial / Cambria Math).
#[must_use]
pub fn script_fallbacks(app: OfficeApp, script: Script, style: FallbackStyle) -> &'static [&'static str] {
    let s = style.serif;
    match (app, script) {
        // Word ([`word_east_asian_style`])
        (OfficeApp::Word, Script::Hani) => pick(s, MINCHO_SERIF, pick(style.slot_named, MINCHO_SANS, GOTHIC_SANS)),
        (OfficeApp::Word, Script::Hang) => pick(s, BATANG, MALGUN),
        (OfficeApp::Word, Script::Bopo) => pick(s, PMINGLIU, JHENGHEI),
        (OfficeApp::PowerPoint | OfficeApp::Excel, Script::Hani) => {
            pick(s, if app == OfficeApp::PowerPoint { MINCHO_YU } else { YU_GOTHIC }, MS_GOTHIC)
        }
        (OfficeApp::PowerPoint | OfficeApp::Excel, Script::Hang) => MALGUN,
        (OfficeApp::PowerPoint | OfficeApp::Excel, Script::Bopo) => {
            pick(s, if app == OfficeApp::PowerPoint { MINGLIU_SIMSUN } else { SIMSUN }, JHENGHEI)
        }
        (_, Script::Yiii) => YI,
        // Arabic and Hebrew: Word and Excel by the face's class; PowerPoint Arial, by the class of a named a:cs face
        // (the wave-5 Mangal slot: Times New Roman, then Arial)
        (OfficeApp::Word | OfficeApp::Excel, Script::Arab | Script::Hebr) => pick(s, TIMES, ARIAL),
        (OfficeApp::PowerPoint, Script::Arab | Script::Hebr) => {
            if style.slot_named && s {
                TIMES_ARIAL
            } else {
                ARIAL
            }
        }
        (_, Script::Syrc) => HISTORIC,
        (_, Script::Thaa) => MV_BOLI,
        (
            _,
            Script::Deva
            | Script::Beng
            | Script::Guru
            | Script::Gujr
            | Script::Orya
            | Script::Taml
            | Script::Telu
            | Script::Knda
            | Script::Mlym
            | Script::Sinh,
        ) => NIRMALA,
        (OfficeApp::Word, Script::Thai) => LEELAWADEE,
        (OfficeApp::PowerPoint, Script::Thai) => pick(style.slot_named, LEELAWADEE, ANGSANA),
        (OfficeApp::Excel, Script::Thai) => TAHOMA,
        (_, Script::Laoo | Script::Khmr) => LEELAWADEE,
        (_, Script::Tibt) => HIMALAYA,
        (_, Script::Mymr) => MYANMAR,
        (_, Script::Geor | Script::Armn) => SYLFAEN,
        // N'Ko and Tifinagh: the wave-5 PowerPoint measurement, taken for the three apps (declared)
        (_, Script::Ethi | Script::Nkoo | Script::Tfng) => EBRIMA,
        (_, Script::Cher | Script::Cans) => GADUGI,
        (_, Script::Mong) => MONGOLIAN,
        (OfficeApp::Word, Script::Symbols | Script::Arrows | Script::Math) => &[],
        (_, Script::Symbols) => SYMBOL,
        // arrows a serif face lacks: Times New Roman first (measured: Georgia's ← → in Times New Roman, as Word's class
        // rule); a sans face lacking them was not seen (Calibri, Arial, Aptos have ← →), Cambria Math as the wave-5 rows
        (_, Script::Arrows) => pick(s, TIMES_MATH, CAMBRIA_MATH),
        (_, Script::Math | Script::MathAlnum) => CAMBRIA_MATH,
        (_, Script::Emoji) => EMOJI,
    }
}

fn pick(c: bool, yes: &'static [&'static str], no: &'static [&'static str]) -> &'static [&'static str] {
    if c { yes } else { no }
}

/// The [`FallbackStyle`] of Word's East Asian characters by the PANOSE of the deciding font: the one of the eastAsia slot, or
/// the one of the text when the slot names none (or Times New Roman, Word's own default). A serif (serif styles 1–10) takes
/// MS Mincho, SimSun, Batang and PMingLiU; a serif of one width (MS Mincho, NSimSun, MingLiU, Courier New) takes MS Mincho
/// and then the faces of a sans serif; any other MS Gothic, Malgun Gothic and Microsoft JhengHei.
#[must_use]
pub fn word_east_asian_style(panose: Option<&[u8]>) -> FallbackStyle {
    let serif = panose.is_some_and(|p| p.first() == Some(&2) && p.get(1).is_some_and(|s| (1..=10).contains(s)));
    let one_width = panose.and_then(|p| p.get(3)) == Some(&9);
    FallbackStyle { serif: serif && !one_width, slot_named: serif && one_width }
}

/// The PANOSE (its first four numbers) of the Microsoft East Asian fonts that are serifs, for a machine without them; the
/// other East Asian fonts are sans serifs to [`word_east_asian_style`].
#[must_use]
pub fn east_asian_panose(family: &str) -> [u8; 4] {
    const PROPORTIONAL: [&str; 9] =
        ["ms pmincho", "yu mincho", "simsun", "simsun-extb", "dengxian", "batang", "gungsuh", "pmingliu", "pmingliu-extb"];
    const ONE_WIDTH: [&str; 6] = ["ms mincho", "nsimsun", "mingliu", "mingliu-extb", "batangche", "gungsuhche"];
    let is = |list: &[&str]| list.iter().any(|f| f.eq_ignore_ascii_case(family));
    if is(&PROPORTIONAL) {
        [2, 2, 6, 0]
    } else if is(&ONE_WIDTH) {
        [2, 2, 6, 9]
    } else {
        [2, 11, 6, 0]
    }
}

/// PANOSE serif test: family kind 2 (Latin text) with a serif style 2–10 (11–15 are the sans styles; Aptos writes
/// 17). Times New Roman, Cambria, Georgia, Mangal are serif; Calibri, Arial, Aptos, Tahoma are not.
#[must_use]
pub fn panose_serif(panose: Option<&[u8]>) -> bool {
    panose.is_some_and(|p| p.first() == Some(&2) && p.get(1).is_some_and(|s| (2..=10).contains(s)))
}

// ───────────────────────── the Write chain (frozen TS + Word's measured families) ─────────────────────────

/// `FALLBACK_FAMILIES` of the Write layout (para.ts:186): the general tail after the script's own families.
pub const WRITE_TAIL: [&str; 7] =
    ["Segoe UI Symbol", "Segoe UI Emoji", "Arial Unicode MS", "MS Gothic", "Cambria Math", "Segoe UI", "Arial"];

/// `classFallback(font)` of the Write layout (para.ts:190): Courier New for a monospaced PANOSE, Arial for a sans
/// serif one (serif style 11–15), else Times New Roman.
#[must_use]
pub fn class_fallback(panose: Option<&[u8]>) -> &'static str {
    if let Some(pn) = panose {
        if pn.first() == Some(&2) && pn.get(3) == Some(&9) {
            return "Courier New";
        }
        if pn.first() == Some(&2) && pn.get(1).is_some_and(|&x| (11..=15).contains(&x)) {
            return "Arial";
        }
    }
    "Times New Roman"
}

/// The rules of [`word_chain`] in force.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct WordChain {
    /// Word's measured families of the character's script first ([`script_fallbacks`] for [`OfficeApp::Word`]);
    /// `None` = the frozen TS's chain (the layout's `ts_script_fallbacks`).
    pub scripts: Option<FallbackStyle>,
    /// WordCraft study A2 aside: a CJK character to MS Mincho, Hangul to Malgun Gothic (`!ts_east_asian_default_lang`).
    pub east_asian: bool,
    /// WordCraft study C4: Thai to Leelawadee UI (`!ts_thai_fallback`).
    pub thai: bool,
    /// The CJK test of the A2 rule also takes the supplementary ideographic planes U+20000–U+2FFFF: the Slides PDF's
    /// copy of the chain (`uo-pptx` `pdf::fallback_families`) does, the Write layout's `cjk()` (para.ts) does not.
    pub supplementary_cjk: bool,
}

fn ts_cjk(cp: u32, supplementary: bool) -> bool {
    (0x2e80..=0x9fff).contains(&cp)
        || (0xac00..=0xd7af).contains(&cp)
        || (0xf900..=0xfaff).contains(&cp)
        || (0xff00..=0xffef).contains(&cp)
        || (0x3000..=0x303f).contains(&cp)
        || (supplementary && (0x20000..=0x2ffff).contains(&cp))
}

/// The families the Write layout tries, in order, for a character its face (of PANOSE `panose`) lacks
/// (`fallbackOrder`, para.ts:200): Word's measured families of the script (when `rules.scripts`), Thai to Leelawadee
/// UI, CJK to MS Mincho or Malgun Gothic, arrows and geometric shapes to the face's class and Cambria Math, operators
/// to Cambria Math, then [`WRITE_TAIL`]. The host takes the first family it has whose face has the glyph.
#[must_use]
pub fn word_chain(cp: u32, panose: Option<&[u8]>, rules: WordChain) -> Vec<&'static str> {
    let mut out = Vec::with_capacity(16);
    if let Some(style) = rules.scripts
        && let Some(script) = script_of(cp)
    {
        out.extend_from_slice(script_fallbacks(OfficeApp::Word, script, style));
    }
    if rules.thai && (0x0e00..=0x0e7f).contains(&cp) {
        out.push("Leelawadee UI");
    }
    if rules.east_asian && ts_cjk(cp, rules.supplementary_cjk) {
        let hangul = (0xac00..=0xd7af).contains(&cp) || (0x1100..=0x11ff).contains(&cp) || (0x3130..=0x318f).contains(&cp);
        out.push(if hangul { "Malgun Gothic" } else { "MS Mincho" });
    }
    if (0x2190..=0x21ff).contains(&cp) || (0x25a0..=0x25ff).contains(&cp) {
        out.push(class_fallback(panose));
        out.push("Cambria Math");
    } else if (0x2200..=0x22ff).contains(&cp) || (0x2980..=0x29ff).contains(&cp) {
        out.push("Cambria Math");
    }
    out.extend(WRITE_TAIL);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SANS: FallbackStyle = FallbackStyle { serif: false, slot_named: false };
    const SERIF: FallbackStyle = FallbackStyle { serif: true, slot_named: false };
    const NAMED: FallbackStyle = FallbackStyle { serif: false, slot_named: true };

    fn first(app: OfficeApp, c: char, st: FallbackStyle) -> Option<&'static str> {
        script_fallbacks(app, script_of(u32::from(c))?, st).first().copied()
    }

    #[test]
    fn scripts_of_the_samples() {
        for (c, s) in [
            ('漢', Script::Hani),
            ('か', Script::Hani),
            ('，', Script::Hani),
            ('Ａ', Script::Hani),
            ('한', Script::Hang),
            ('ㄅ', Script::Bopo),
            ('ꆈ', Script::Yiii),
            ('ع', Script::Arab),
            ('ע', Script::Hebr),
            ('ܣ', Script::Syrc),
            ('ދ', Script::Thaa),
            ('ह', Script::Deva),
            ('ব', Script::Beng),
            ('ਪ', Script::Guru),
            ('ગ', Script::Gujr),
            ('ଓ', Script::Orya),
            ('த', Script::Taml),
            ('త', Script::Telu),
            ('ಕ', Script::Knda),
            ('മ', Script::Mlym),
            ('ස', Script::Sinh),
            ('ภ', Script::Thai),
            ('ພ', Script::Laoo),
            ('ភ', Script::Khmr),
            ('བ', Script::Tibt),
            ('မ', Script::Mymr),
            ('ქ', Script::Geor),
            ('Հ', Script::Armn),
            ('አ', Script::Ethi),
            ('Ꮳ', Script::Cher),
            ('ᐃ', Script::Cans),
            ('ᠮ', Script::Mong),
            ('★', Script::Symbols),
            ('⇒', Script::Arrows),
            ('∑', Script::Math),
            ('𝐀', Script::MathAlnum),
            ('😀', Script::Emoji),
        ] {
            assert_eq!(script_of(u32::from(c)), Some(s), "{c}");
        }
        for c in ['A', 'é', 'Ж', 'Ω', ' '] {
            assert_eq!(script_of(u32::from(c)), None, "{c}");
        }
    }

    #[test]
    fn word_east_asian_follows_the_slot() {
        use OfficeApp::Word;
        assert_eq!(first(Word, '漢', SANS), Some("MS Gothic"));
        assert_eq!(first(Word, '漢', SERIF), Some("MS Mincho"));
        assert_eq!(first(Word, '漢', NAMED), Some("MS Mincho"));
        // what the Japanese face lacks
        assert_eq!(script_fallbacks(Word, Script::Hani, NAMED)[1..], ["Yu Gothic", "Malgun Gothic", "Microsoft JhengHei", "MingLiU-ExtB"]);
        assert_eq!(script_fallbacks(Word, Script::Hani, SANS)[1..], script_fallbacks(Word, Script::Hani, NAMED)[1..]);
        assert_eq!(script_fallbacks(Word, Script::Hani, SERIF)[1..4], ["Yu Gothic", "SimSun", "PMingLiU-ExtB"]);
        assert_eq!(first(Word, '한', SANS), Some("Malgun Gothic"));
        assert_eq!(first(Word, '한', SERIF), Some("Batang"));
        assert_eq!(first(Word, 'ㄅ', SERIF), Some("PMingLiU"));
        assert_eq!(first(Word, 'ㄅ', NAMED), Some("Microsoft JhengHei"));
        assert_eq!(first(Word, 'ع', SANS), Some("Arial"));
        assert_eq!(first(Word, 'ע', SERIF), Some("Times New Roman"));
        assert_eq!(first(Word, 'ภ', SANS), Some("Leelawadee UI"));
        assert_eq!(first(Word, 'ह', SERIF), Some("Nirmala UI"));
        assert_eq!(first(Word, 'ქ', SANS), Some("Sylfaen"));
        assert_eq!(first(Word, '𝐀', SANS), Some("Cambria Math"));
        assert_eq!(first(Word, '😀', SANS), Some("Segoe UI Emoji"));
        assert_eq!(first(Word, '★', SANS), None);
        assert_eq!(first(Word, '⇒', SANS), None);
    }

    #[test]
    fn word_east_asian_classes() {
        let of = |f: &str| word_east_asian_style(Some(&east_asian_panose(f)));
        assert_eq!([of("SimSun"), of("Batang"), of("MS PMincho")], [SERIF; 3]);
        assert_eq!([of("MS Mincho"), of("NSimSun"), of("MingLiU")], [NAMED; 3]);
        assert_eq!([of("MS Gothic"), of("Microsoft YaHei"), of("Malgun Gothic")], [SANS; 3]);
        assert_eq!(word_east_asian_style(Some(&[2, 1, 6, 0, 3, 1, 1, 1, 1, 1])), SERIF); // SimSun's own
        assert_eq!(word_east_asian_style(Some(&[2, 0x11, 0, 4])), SANS); // Aptos
        assert_eq!(word_east_asian_style(None), SANS);
    }

    #[test]
    fn powerpoint_and_excel() {
        use OfficeApp::{Excel, PowerPoint};
        assert_eq!(script_fallbacks(PowerPoint, Script::Hani, SERIF), ["MS Mincho", "Yu Gothic"]);
        assert_eq!(first(PowerPoint, '漢', SANS), Some("MS Gothic"));
        assert_eq!(first(Excel, '漢', SERIF), Some("Yu Gothic"));
        assert_eq!(script_fallbacks(PowerPoint, Script::Bopo, SERIF), ["PMingLiU", "SimSun"]);
        assert_eq!(first(Excel, 'ㄅ', SERIF), Some("SimSun"));
        assert_eq!(first(PowerPoint, 'ภ', SANS), Some("Angsana New"));
        assert_eq!(first(PowerPoint, 'ภ', NAMED), Some("Leelawadee UI"));
        assert_eq!(first(Excel, 'ภ', SANS), Some("Tahoma"));
        assert_eq!(first(PowerPoint, 'ع', SERIF), Some("Arial"));
        let named_serif = FallbackStyle { serif: true, slot_named: true };
        assert_eq!(script_fallbacks(PowerPoint, Script::Arab, named_serif), ["Times New Roman", "Arial"]);
        assert_eq!(first(Excel, 'ע', SERIF), Some("Times New Roman"));
        assert_eq!(first(PowerPoint, '★', SANS), Some("Segoe UI Symbol"));
        assert_eq!(first(Excel, '∑', SANS), Some("Cambria Math"));
        assert_eq!(script_fallbacks(PowerPoint, Script::Arrows, SERIF), ["Times New Roman", "Cambria Math"]);
    }

    #[test]
    fn the_ts_chain_is_unchanged_without_the_scripts() {
        let ts = |cp: char, sup| {
            word_chain(u32::from(cp), None, WordChain { scripts: None, east_asian: true, thai: true, supplementary_cjk: sup })
        };
        assert_eq!(ts('ภ', false).first(), Some(&"Leelawadee UI"));
        assert_eq!(ts('漢', false).first(), Some(&"MS Mincho"));
        assert_eq!(ts('한', false).first(), Some(&"Malgun Gothic"));
        assert_eq!(ts('𠀀', false).first(), Some(&"Segoe UI Symbol"));
        assert_eq!(ts('𠀀', true).first(), Some(&"MS Mincho"));
        assert_eq!(ts('→', false)[..2], ["Times New Roman", "Cambria Math"]);
        assert_eq!(ts('∑', false).first(), Some(&"Cambria Math"));
        assert_eq!(ts('ع', false), WRITE_TAIL);
        let word = word_chain(0x0627, Some(&[2, 15, 5, 2, 2, 2, 4, 3, 2, 4]), WordChain { scripts: Some(SANS), ..WordChain::default() });
        assert_eq!(word.first(), Some(&"Arial"));
    }

    #[test]
    fn panose_classes() {
        assert!(panose_serif(Some(&[2, 2, 6, 3, 5, 4, 5, 2, 3, 4])));
        assert!(!panose_serif(Some(&[2, 15, 5, 2, 2, 2, 4, 3, 2, 4])));
        assert!(!panose_serif(Some(&[2, 0x11, 0, 4, 2, 2, 2, 2, 2, 4])));
        assert!(!panose_serif(None));
        assert_eq!(class_fallback(Some(&[2, 7, 3, 9, 2, 2, 5, 2, 4, 4])), "Courier New");
        assert_eq!(class_fallback(Some(&[2, 11, 6, 4, 2, 2, 2, 2, 2, 4])), "Arial");
        assert_eq!(class_fallback(None), "Times New Roman");
    }
}
