//! The automatic numbers of a list (`a:buAutoNum`) as PowerPoint 365 writes them: every scheme of `ST_TextAutonumberScheme`
//! measured with ten start values (`slides/text/number` of the conformance corpus).

const ARABIC_ALPHA: &str = "أبتثجحخدذرزسشصضطظعغفقكلمنهوي";
const ARABIC_ABJAD: &str = "أبجدهوزحطيكلمنسعفصقرشتثخذضغظ";
const HEBREW: &str = "אבגדהוזחטיכלמנסעפצקרשת";
const THAI: &str = "กขคงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ";
const HINDI_VOWELS: &str = "अआइईउऊऋऌऍऎएऐऑऒओऔ";
const HINDI_CONSONANTS: &str = "कखगघङचछजझञटठडढणतथदधनपफबभमयरलळवशषसह";
/// `○` for the zero of the East Asian numbers, as PowerPoint writes it.
const HAN: &str = "○一二三四五六七八九";
/// A letter is not repeated more than this (the start value of a file has no limit).
const MOST: i64 = 1200;

/// The `n`-th letter; after the last one they start again doubled, then tripled.
fn letters(alphabet: &str, n: i64) -> String {
    let len = i64::try_from(alphabet.chars().count()).unwrap_or(1).max(1);
    let at = n.saturating_sub(1).max(0);
    let letter = usize::try_from(at % len).ok().and_then(|i| alphabet.chars().nth(i)).unwrap_or(' ');
    std::iter::repeat_n(letter, usize::try_from((at / len + 1).min(MOST)).unwrap_or(1)).collect()
}

/// The Hebrew letters go on after the last one with it in front: `תא`.
fn hebrew(n: i64) -> String {
    let at = n.saturating_sub(1).max(0);
    let letter = usize::try_from(at % 22).ok().and_then(|i| HEBREW.chars().nth(i)).unwrap_or('א');
    let mut out: String = std::iter::repeat_n('ת', usize::try_from((at / 22).min(MOST)).unwrap_or(0)).collect();
    out.push(letter);
    out
}

/// The decimal digits of `n` in another script, from its zero.
fn digits(n: i64, zero: char) -> String {
    let digit = |c: char| c.to_digit(10).and_then(|d| char::from_u32(u32::from(zero) + d)).unwrap_or(c);
    n.to_string().chars().map(digit).collect()
}

fn han(n: i64) -> String {
    n.to_string().chars().map(|c| c.to_digit(10).and_then(|d| HAN.chars().nth(d as usize)).unwrap_or(c)).collect()
}

/// `十`, `十一`, `二十七`: the numbers below `until` as they are read, the others digit by digit.
fn han_tens(n: i64, until: i64) -> String {
    if !(10..until).contains(&n) {
        return han(n);
    }
    let (tens, ones) = (n / 10, n % 10);
    let mut out = if tens > 1 { han(tens) } else { String::new() };
    out.push('十');
    if ones > 0 {
        out.push_str(&han(ones));
    }
    out
}

fn roman(n: i64) -> String {
    const TABLE: [(i64, &str); 13] = [
        (1000, "m"),
        (900, "cm"),
        (500, "d"),
        (400, "cd"),
        (100, "c"),
        (90, "xc"),
        (50, "l"),
        (40, "xl"),
        (10, "x"),
        (9, "ix"),
        (5, "v"),
        (4, "iv"),
        (1, "i"),
    ];
    let mut out = String::new();
    // the largest start value of the schema is 32767
    let mut x = n.min(32_767);
    for (value, sign) in TABLE {
        while x >= value {
            out.push_str(sign);
            x -= value;
        }
    }
    out
}

/// A number in a circle: Unicode has them up to 20 (white) and 10 (black); then plain digits.
fn circled(n: i64, black: bool) -> String {
    let (first, last) = if black { (0x2776, 10) } else { (0x2460, 20) };
    match u32::try_from(n) {
        Ok(k) if (1..=last).contains(&k) => char::from_u32(first + k - 1).map(String::from).unwrap_or_default(),
        _ => n.to_string(),
    }
}

/// The text of the number `n` in `scheme`; an unknown scheme is `arabicPeriod`.
#[must_use]
pub fn auto_number(scheme: &str, n: i64) -> String {
    let latin = |upper: bool, s: String| if upper { s.to_ascii_uppercase() } else { s };
    // the end of the name is the punctuation
    let (name, before, after) = [("ParenBoth", "(", ")"), ("ParenR", "", ")"), ("Period", "", "."), ("Plain", "", ""), ("Minus", "", "-")]
        .into_iter()
        .find_map(|(end, b, a)| scheme.strip_suffix(end).map(|s| (s, b, a)))
        .unwrap_or(("arabic", "", "."));
    let number = match name {
        "alphaLc" | "alphaUc" => latin(name.ends_with("Uc"), letters("abcdefghijklmnopqrstuvwxyz", n)),
        "romanLc" | "romanUc" => latin(name.ends_with("Uc"), roman(n)),
        "circleNumDb" | "circleNumWdWhite" => circled(n, false),
        "circleNumWdBlack" => circled(n, true),
        // `．` is as wide as the digits
        "arabicDb" => return format!("{}{}", digits(n, '０'), if after == "." { "．" } else { "" }),
        "ea1JpnChsDb" => return format!("{}．", han(n)),
        "ea1Chs" => han_tens(n, 100),
        "ea1Cht" => han_tens(n, 20),
        "ea1JpnKor" => han(n),
        "arabic1" => letters(ARABIC_ALPHA, n),
        "arabic2" => letters(ARABIC_ABJAD, n),
        "hebrew2" => hebrew(n),
        "thaiAlpha" => letters(THAI, n),
        "thaiNum" => digits(n, '๐'),
        "hindiAlpha" => letters(HINDI_VOWELS, n),
        "hindiAlpha1" => letters(HINDI_CONSONANTS, n),
        "hindiNum" => digits(n, '०'),
        _ => n.to_string(),
    };
    format!("{before}{number}{after}")
}

#[cfg(test)]
mod tests {
    use super::auto_number;

    #[test]
    fn the_schemes_as_powerpoint_writes_them() {
        for (scheme, n, want) in [
            ("alphaLcParenBoth", 27, "(aa)"),
            ("alphaUcPeriod", 53, "AAA."),
            ("romanUcParenR", 28, "XXVIII)"),
            ("arabicParenBoth", 100, "(100)"),
            ("arabicPlain", 3, "3"),
            ("circleNumDbPlain", 20, "⑳"),
            ("circleNumDbPlain", 27, "27"),
            ("arabicDbPeriod", 10, "１０．"),
            ("arabicDbPlain", 28, "２８"),
            ("ea1ChsPeriod", 27, "二十七."),
            ("ea1ChsPlain", 100, "一○○"),
            ("ea1ChtPeriod", 11, "十一."),
            ("ea1ChtPeriod", 20, "二○."),
            ("ea1JpnChsDbPeriod", 10, "一○．"),
            ("ea1JpnKorPlain", 11, "一一"),
            ("arabic1Minus", 53, "نن-"),
            ("arabic2Minus", 27, "غ-"),
            ("hebrew2Minus", 27, "תה-"),
            ("hebrew2Minus", 53, "תתט-"),
            ("thaiAlphaPeriod", 27, "พ."),
            ("thaiAlphaParenR", 100, "ตตต)"),
            ("thaiNumParenBoth", 53, "(๕๓)"),
            ("hindiAlphaPeriod", 20, "ईई."),
            ("hindiNumParenR", 28, "२८)"),
            ("hindiAlpha1Period", 100, "षषष."),
            ("somethingElse", 7, "7."),
        ] {
            assert_eq!(auto_number(scheme, n), want, "{scheme} {n}");
        }
        // no limit in the file
        assert!(auto_number("alphaLcPeriod", i64::MAX).len() < 2000);
        assert_eq!(auto_number("romanLcPeriod", -5), ".");
    }
}
