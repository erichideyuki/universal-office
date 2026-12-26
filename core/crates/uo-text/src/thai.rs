//! Where a line of Thai may break: Thai is written without spaces between its words, and PowerPoint breaks a line between two of them
//! (Word does not: it breaks between any two letters, `uo-docx-layout` `bidi`).
//!
//! The words are `data/thai-words.txt`, some 2,700 of them written for this repository; PowerPoint's own dictionary is Microsoft's and
//! was not looked at. A text is cut into the words that leave the fewest letters over, and of these cuts the one with the fewest
//! words, so that a compound stays whole. Letters in no word stay together. The twelve sentences of
//! `slides/text/thai-words`, each in five widths, break as in PowerPoint but for two lines (`uo-text.md`, "Thai words").
//!
//! No state; the work is linear in the text (a letter starts at most some 250 words).

use crate::thai_tables::{FIRST, WORDS};

const BLOCK: std::ops::RangeInclusive<char> = '\u{e01}'..='\u{e5b}';

/// A sign that is written with the letter before it: the vowels after, over and under it, the tone marks, `ๆ` and `ฯ`.
fn follows(c: u8) -> bool {
    matches!(c, 0x2F..=0x3A | 0x45..=0x4E)
}

/// A vowel written before the letter it is read after.
fn leads(c: u8) -> bool {
    matches!(c, 0x40..=0x44)
}

/// The lengths of the words `text` starts with.
fn words_at(text: &[u8], mut found: impl FnMut(usize)) {
    let Some(&letter) = text.first() else { return };
    let at = |c: usize| FIRST.get(c).map_or(0, |v| usize::from(*v));
    let Some(list) = WORDS.get(at(usize::from(letter))..at(usize::from(letter) + 1)) else { return };
    // the letters of the word being read, and how many of them the text has
    let (mut len, mut same) = (0usize, 0usize);
    let mut bytes = list.iter();
    while let Some(&shared) = bytes.next() {
        len = usize::from(shared).min(len);
        same = same.min(len);
        for &b in bytes.by_ref() {
            if same == len && text.get(len) == Some(&(b & 0x7F)) {
                same += 1;
            }
            len += 1;
            if b & 0x80 != 0 {
                break;
            }
        }
        if same == len {
            found(len);
        }
    }
}

/// The places (bytes, in order) inside the Thai of `text` where a line may break: between two words, never at the ends of the Thai.
#[must_use]
pub fn breaks(text: &str) -> Vec<usize> {
    let mut out = Vec::new();
    let mut run: Vec<u8> = Vec::new();
    let mut from = 0;
    for (i, c) in text.char_indices().chain([(text.len(), ' ')]) {
        if BLOCK.contains(&c) {
            if run.is_empty() {
                from = i;
            }
            run.push((u32::from(c) - 0xE00) as u8);
        } else if !run.is_empty() {
            // each letter is three bytes
            out.extend(word_breaks(&run).into_iter().map(|k| from + 3 * k));
            run.clear();
        }
    }
    out
}

/// The breaks between the words of `text` (letters from U+0E00), as places in it.
fn word_breaks(text: &[u8]) -> Vec<usize> {
    let n = text.len();
    let may = |k: usize| {
        k == n || (text.get(k).is_some_and(|c| !follows(*c)) && !k.checked_sub(1).and_then(|p| text.get(p)).is_some_and(|c| leads(*c)))
    };
    // the best cut of each beginning: letters in no word, pieces, where its last piece starts, and whether that is a word
    let mut best: Vec<Option<(u32, u32, usize, bool)>> = vec![None; n + 1];
    if let Some(b) = best.first_mut() {
        *b = Some((0, 0, 0, true));
    }
    for i in 0..n {
        let Some((left, pieces, _, _)) = best.get(i).copied().flatten() else { continue };
        let mut offer = |end: usize, over: u32, word: bool| {
            let new = (left + over, pieces + 1, i, word);
            if let Some(b) = best.get_mut(end)
                && b.is_none_or(|b| (new.0, new.1) < (b.0, b.1))
            {
                *b = Some(new);
            }
        };
        words_at(text.get(i..).unwrap_or(&[]), |len| {
            // the signs that go with its last letter
            let mut end = i + len;
            while text.get(end).is_some_and(|c| matches!(c, 0x2F | 0x46)) {
                end += 1;
            }
            if may(end) {
                offer(end, 0, true);
            }
        });
        let mut end = i + 1;
        while !may(end) {
            end += 1;
        }
        offer(end, u32::try_from(end - i).unwrap_or(u32::MAX), false);
    }
    let mut out = Vec::new();
    let mut at = n;
    let mut after = true;
    while at > 0 {
        let Some((_, _, from, word)) = best.get(at).copied().flatten() else { break };
        if at < n && (word || after) {
            out.push(at);
        }
        (at, after) = (from, word);
    }
    out.reverse();
    out
}

#[cfg(test)]
mod tests {
    fn cut(text: &str) -> String {
        let mut out = String::new();
        let mut from = 0;
        for at in super::breaks(text) {
            out.push_str(&text[from..at]);
            out.push('|');
            from = at;
        }
        out + &text[from..]
    }

    /// `src/thai_tables.rs` has the words of `data/thai-words.txt` and no others.
    #[test]
    fn the_table_has_the_words_of_the_list() {
        let list = include_str!("../data/thai-words.txt");
        let words: std::collections::BTreeSet<Vec<u8>> = list
            .lines()
            .filter(|l| !l.starts_with('#'))
            .flat_map(|l| l.split(' '))
            .filter(|w| !w.is_empty())
            .map(|w| w.chars().map(|c| (u32::from(c) - 0xE00) as u8).collect())
            .collect();
        for w in &words {
            let mut whole = false;
            super::words_at(w, |len| whole |= len == w.len());
            assert!(whole, "{w:?}");
        }
        // (each word ends with the high bit; the lengths of what they share have it clear)
        assert_eq!(super::WORDS.iter().filter(|b| **b & 0x80 != 0).count(), words.len());
    }

    #[test]
    fn a_line_breaks_between_words() {
        for (text, want) in [
            ("ภาษาไทยไม่มีช่องว่างระหว่างคำ", "ภาษาไทย|ไม่|มี|ช่องว่าง|ระหว่าง|คำ"),
            ("สวัสดีครับ", "สวัสดี|ครับ"),
            ("นักเรียนกำลังอ่านหนังสือในห้องสมุดของโรงเรียน", "นักเรียน|กำลัง|อ่าน|หนังสือ|ใน|ห้องสมุด|ของ|โรงเรียน"),
            // a mark of repetition and an abbreviation stay with their word, other scripts are left alone
            ("มากๆมาก กรุงเทพฯมี", "มากๆ|มาก กรุงเทพฯ|มี"),
            ("abc ไทย def", "abc ไทย def"),
            // letters that are in no word stay together, between the words around them
            ("ไปฬฬฬฬมา", "ไป|ฬฬฬฬ|มา"),
        ] {
            assert_eq!(cut(text), want);
        }
    }

    #[test]
    fn any_text_is_cut_between_letters_and_their_signs() {
        // every letter of the block after every other one, alone and in long runs
        let all: Vec<char> = super::BLOCK.collect();
        let mut text = String::new();
        for a in &all {
            for b in &all {
                text.extend([*a, *b]);
            }
        }
        for at in super::breaks(&text).into_iter().chain(super::breaks(&"เแโใไ".repeat(3000))).chain(super::breaks(&"่".repeat(3000)))
        {
            let next = text[at..].chars().next().unwrap();
            assert!(!super::follows((u32::from(next) - 0xE00) as u8), "{at}");
        }
        assert!(super::breaks("").is_empty());
        assert_eq!(super::breaks(&"ภาษาไทยมี".repeat(20_000)).len(), 39_999);
    }
}
