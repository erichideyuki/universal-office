//! The worksheet's `<sheetProtection>` in a frame suffix (`session/protection.rs`): read, written back in the place
//! the schema gives it, and its password hashed and checked. Not a port. The hash is ECMA-376 Part 1 §18.3.1.85 with
//! the agile algorithm (`algorithmName`, `hashValue`, `saltValue`, `spinCount`): `H0 = SHA-512(salt + password as
//! UTF-16LE)`, then `spinCount` times `H = SHA-512(H + i as 32-bit little-endian)`. Files from older writers carry the
//! 16-bit `password` hash of Part 4 §3.3.1.81 instead; both are checked, only the first is written.

use super::SaveError;
use super::page_setup::{get_attr, set_attr};
use super::rx::Rx;

/// The attributes of the checkboxes of Protect Sheet, with the value each takes when the file leaves it out (`true`:
/// the action is protected). `sheet` itself is not among them.
pub(crate) const FLAGS: [(&str, bool); 15] = [
    ("selectLockedCells", false),
    ("selectUnlockedCells", false),
    ("formatCells", true),
    ("formatColumns", true),
    ("formatRows", true),
    ("insertColumns", true),
    ("insertRows", true),
    ("insertHyperlinks", true),
    ("deleteColumns", true),
    ("deleteRows", true),
    ("sort", true),
    ("autoFilter", true),
    ("pivotTables", true),
    ("objects", false),
    ("scenarios", false),
];

/// The spin count written with a new password (what Excel writes).
pub(crate) const SPIN_COUNT: u32 = 100_000;
/// The largest spin count a file's hash is checked with (a larger one would freeze the editor).
const MAX_SPIN: u64 = 10_000_000;

/// The prefix of the worksheet's elements (`x:` of `</x:worksheet>`, empty without one).
fn root_prefix(xml: &str) -> Result<String, SaveError> {
    Ok(Rx::new(r"</((?:[A-Za-z_][\w.-]*:)?)worksheet>")?
        .find(xml, 0)
        .and_then(|m| m.group(1))
        .map(|r| xml[r].to_owned())
        .unwrap_or_default())
}

/// The byte range of the `<sheetProtection>` element.
fn block(xml: &str, p: &str) -> Result<Option<std::ops::Range<usize>>, SaveError> {
    let Some(m) = Rx::new(&format!(r"<{p}sheetProtection(?=[\s/>])[^>]*?(/?)>"))?.find(xml, 0) else { return Ok(None) };
    if m.group(1).is_some_and(|r| !r.is_empty()) {
        return Ok(Some(m.start()..m.end()));
    }
    let close = format!("</{p}sheetProtection>");
    match xml[m.end()..].find(&close) {
        Some(i) => Ok(Some(m.start()..m.end() + i + close.len())),
        None => Err(SaveError::Frame("unclosed <sheetProtection>")),
    }
}

/// The `<sheetProtection>` element of a frame suffix.
pub(crate) fn element(xml: &str) -> Result<Option<String>, SaveError> {
    let p = root_prefix(xml)?;
    Ok(block(xml, &p)?.map(|r| xml[r].to_owned()))
}

/// The element prefix of a frame suffix.
pub(crate) fn prefix(xml: &str) -> Result<String, SaveError> {
    root_prefix(xml)
}

/// An xsd:boolean attribute of the element, `default` when absent or unreadable.
pub(crate) fn flag(el: &str, name: &str, default: bool) -> Result<bool, SaveError> {
    Ok(match get_attr(el, name)?.as_deref() {
        Some("1" | "true") => true,
        Some("0" | "false") => false,
        _ => default,
    })
}

/// Whether the element protects the sheet (`sheet="1"`).
pub(crate) fn is_on(el: &str) -> Result<bool, SaveError> {
    flag(el, "sheet", false)
}

/// Whether the element carries a password (either hash).
pub(crate) fn has_password(el: &str) -> Result<bool, SaveError> {
    Ok(get_attr(el, "hashValue")?.is_some_and(|v| !v.is_empty()) || get_attr(el, "password")?.is_some_and(|v| !v.is_empty()))
}

/// The suffix with `el` as its `<sheetProtection>` (`None`: removed), a new one placed before the elements the schema
/// puts after it.
pub(crate) fn put(xml: &str, el: Option<&str>) -> Result<String, SaveError> {
    let p = root_prefix(xml)?;
    if let Some(r) = block(xml, &p)? {
        return Ok(format!("{}{}{}", &xml[..r.start], el.unwrap_or(""), &xml[r.end..]));
    }
    let Some(el) = el else { return Ok(xml.to_owned()) };
    const BEFORE: [&str; 7] =
        ["protectedRanges", "scenarios", "autoFilter", "sortState", "dataConsolidate", "customSheetViews", "mergeCells"];
    let mut at: Option<usize> = None;
    for name in BEFORE.iter().chain(super::frame::AFTER_MERGES.iter()) {
        if let Some(m) = Rx::new(&format!(r"<{p}{name}[\s/>]"))?.find(xml, 0)
            && at.is_none_or(|a| m.start() < a)
        {
            at = Some(m.start());
        }
    }
    let at = at.or_else(|| xml.rfind(&format!("</{p}worksheet>"))).unwrap_or(xml.len());
    Ok(format!("{}{}{}", &xml[..at], el, &xml[at..]))
}

/// A new `<sheetProtection>` with prefix `p`: `protected[i]` for each of [`FLAGS`] (written when it differs from the
/// schema default), and the hash of `password` with `salt` when one is given.
pub(crate) fn build(p: &str, protected: &[bool; 15], password: Option<(&str, &[u8; 16])>) -> Result<String, SaveError> {
    let mut el = format!("<{p}sheetProtection/>");
    if let Some((pw, salt)) = password {
        let hash = agile_hash(pw, salt, SPIN_COUNT);
        el = set_attr(&el, "algorithmName", Some("SHA-512"))?;
        el = set_attr(&el, "hashValue", Some(&base64(&hash)))?;
        el = set_attr(&el, "saltValue", Some(&base64(salt)))?;
        el = set_attr(&el, "spinCount", Some(&SPIN_COUNT.to_string()))?;
    }
    el = set_attr(&el, "sheet", Some("1"))?;
    for ((name, default), on) in FLAGS.iter().zip(protected) {
        if on != default {
            el = set_attr(&el, name, Some(if *on { "1" } else { "0" }))?;
        }
    }
    Ok(el)
}

/// Whether `password` opens the element: no password when it carries none, else the agile hash (SHA-512, SHA-384,
/// SHA-256 or SHA-1 are not all here: only SHA-512 is checked) or the 16-bit legacy hash. `Err` when the element's
/// algorithm is not one this editor computes.
pub(crate) fn opens(el: &str, password: &str) -> Result<Result<bool, ()>, SaveError> {
    if let Some(hv) = get_attr(el, "hashValue")?.filter(|v| !v.is_empty()) {
        let algo = get_attr(el, "algorithmName")?.unwrap_or_default();
        if !algo.eq_ignore_ascii_case("SHA-512") {
            return Ok(Err(()));
        }
        let (Some(salt), Some(want)) = (get_attr(el, "saltValue")?.as_deref().and_then(unbase64), unbase64(&hv)) else {
            return Ok(Err(()));
        };
        let spin = get_attr(el, "spinCount")?.and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
        if spin > MAX_SPIN {
            return Ok(Err(()));
        }
        let got = agile_hash(password, &salt, u32::try_from(spin).unwrap_or(0));
        return Ok(Ok(got.as_slice() == want.as_slice()));
    }
    if let Some(pw) = get_attr(el, "password")?.filter(|v| !v.is_empty()) {
        let Ok(want) = u16::from_str_radix(&pw, 16) else { return Ok(Err(())) };
        return Ok(Ok(legacy_hash(password) == want));
    }
    Ok(Ok(true))
}

/// The agile password hash.
pub(crate) fn agile_hash(password: &str, salt: &[u8], spin: u32) -> [u8; 64] {
    let mut buf: Vec<u8> = salt.to_vec();
    for u in password.encode_utf16() {
        buf.extend_from_slice(&u.to_le_bytes());
    }
    let mut h = sha512(&buf);
    let mut step = [0u8; 68];
    for i in 0..spin {
        step[..64].copy_from_slice(&h);
        step[64..].copy_from_slice(&i.to_le_bytes());
        h = sha512(&step);
    }
    h
}

/// The 16-bit password verifier of the legacy `password` attribute (at most 15 characters count; each character is
/// its low byte, its high byte when the low one is 0).
pub(crate) fn legacy_hash(password: &str) -> u16 {
    let bytes: Vec<u16> = password
        .encode_utf16()
        .take(15)
        .map(|c| {
            let lo = c & 0xFF;
            if lo == 0 { c >> 8 } else { lo }
        })
        .collect();
    let rot = |x: u16| (if x & 0x4000 == 0 { 0 } else { 1 }) | ((x << 1) & 0x7FFF);
    let mut v: u16 = 0;
    for b in bytes.iter().rev() {
        v = rot(v);
        v ^= b;
    }
    v = rot(v);
    v ^= u16::try_from(bytes.len()).unwrap_or(0);
    v ^ 0xCE4B
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Standard base64 with padding.
pub(crate) fn base64(data: &[u8]) -> String {
    let mut s = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], chunk.get(1).copied().unwrap_or(0), chunk.get(2).copied().unwrap_or(0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        for i in 0..4 {
            if i <= chunk.len() {
                s.push(char::from(B64[((n >> (18 - 6 * i)) & 63) as usize]));
            } else {
                s.push('=');
            }
        }
    }
    s
}

/// Base64 decoded (spaces and line breaks skipped); `None` when it is not base64.
pub(crate) fn unbase64(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let (mut acc, mut bits) = (0u32, 0u32);
    let mut ended = false;
    for c in text.bytes() {
        if matches!(c, b' ' | b'\t' | b'\r' | b'\n') {
            continue;
        }
        if c == b'=' {
            ended = true;
            continue;
        }
        if ended {
            return None;
        }
        let v = B64.iter().position(|&x| x == c)?;
        acc = (acc << 6) | u32::try_from(v).ok()?;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(u8::try_from((acc >> bits) & 0xFF).ok()?);
        }
    }
    Some(out)
}

const K: [u64; 80] = [
    0x428a2f98d728ae22,
    0x7137449123ef65cd,
    0xb5c0fbcfec4d3b2f,
    0xe9b5dba58189dbbc,
    0x3956c25bf348b538,
    0x59f111f1b605d019,
    0x923f82a4af194f9b,
    0xab1c5ed5da6d8118,
    0xd807aa98a3030242,
    0x12835b0145706fbe,
    0x243185be4ee4b28c,
    0x550c7dc3d5ffb4e2,
    0x72be5d74f27b896f,
    0x80deb1fe3b1696b1,
    0x9bdc06a725c71235,
    0xc19bf174cf692694,
    0xe49b69c19ef14ad2,
    0xefbe4786384f25e3,
    0x0fc19dc68b8cd5b5,
    0x240ca1cc77ac9c65,
    0x2de92c6f592b0275,
    0x4a7484aa6ea6e483,
    0x5cb0a9dcbd41fbd4,
    0x76f988da831153b5,
    0x983e5152ee66dfab,
    0xa831c66d2db43210,
    0xb00327c898fb213f,
    0xbf597fc7beef0ee4,
    0xc6e00bf33da88fc2,
    0xd5a79147930aa725,
    0x06ca6351e003826f,
    0x142929670a0e6e70,
    0x27b70a8546d22ffc,
    0x2e1b21385c26c926,
    0x4d2c6dfc5ac42aed,
    0x53380d139d95b3df,
    0x650a73548baf63de,
    0x766a0abb3c77b2a8,
    0x81c2c92e47edaee6,
    0x92722c851482353b,
    0xa2bfe8a14cf10364,
    0xa81a664bbc423001,
    0xc24b8b70d0f89791,
    0xc76c51a30654be30,
    0xd192e819d6ef5218,
    0xd69906245565a910,
    0xf40e35855771202a,
    0x106aa07032bbd1b8,
    0x19a4c116b8d2d0c8,
    0x1e376c085141ab53,
    0x2748774cdf8eeb99,
    0x34b0bcb5e19b48a8,
    0x391c0cb3c5c95a63,
    0x4ed8aa4ae3418acb,
    0x5b9cca4f7763e373,
    0x682e6ff3d6b2b8a3,
    0x748f82ee5defb2fc,
    0x78a5636f43172f60,
    0x84c87814a1f0ab72,
    0x8cc702081a6439ec,
    0x90befffa23631e28,
    0xa4506cebde82bde9,
    0xbef9a3f7b2c67915,
    0xc67178f2e372532b,
    0xca273eceea26619c,
    0xd186b8c721c0c207,
    0xeada7dd6cde0eb1e,
    0xf57d4f7fee6ed178,
    0x06f067aa72176fba,
    0x0a637dc5a2c898a6,
    0x113f9804bef90dae,
    0x1b710b35131c471b,
    0x28db77f523047d84,
    0x32caab7b40c72493,
    0x3c9ebe0a15c9bebc,
    0x431d67c49c100d4c,
    0x4cc5d4becb3e42b6,
    0x597f299cfc657e2a,
    0x5fcb6fab3ad6faec,
    0x6c44198c4a475817,
];

/// SHA-512 (FIPS 180-4).
pub(crate) fn sha512(data: &[u8]) -> [u8; 64] {
    let mut h: [u64; 8] = [
        0x6a09e667f3bcc908,
        0xbb67ae8584caa73b,
        0x3c6ef372fe94f82b,
        0xa54ff53a5f1d36f1,
        0x510e527fade682d1,
        0x9b05688c2b3e6c1f,
        0x1f83d9abfb41bd6b,
        0x5be0cd19137e2179,
    ];
    let mut msg = data.to_vec();
    let bit_len = (data.len() as u128) * 8;
    msg.push(0x80);
    while msg.len() % 128 != 112 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    let mut w = [0u64; 80];
    for block in msg.chunks_exact(128) {
        for (i, word) in block.chunks_exact(8).enumerate() {
            let mut b = [0u8; 8];
            b.copy_from_slice(word);
            w[i] = u64::from_be_bytes(b);
        }
        for i in 16..80 {
            let s0 = w[i - 15].rotate_right(1) ^ w[i - 15].rotate_right(8) ^ (w[i - 15] >> 7);
            let s1 = w[i - 2].rotate_right(19) ^ w[i - 2].rotate_right(61) ^ (w[i - 2] >> 6);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..80 {
            let s1 = e.rotate_right(14) ^ e.rotate_right(18) ^ e.rotate_right(41);
            let ch = (e & f) ^ (!e & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(28) ^ a.rotate_right(34) ^ a.rotate_right(39);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        for (x, y) in h.iter_mut().zip([a, b, c, d, e, f, g, hh]) {
            *x = x.wrapping_add(y);
        }
    }
    let mut out = [0u8; 64];
    for (i, x) in h.iter().enumerate() {
        out[i * 8..i * 8 + 8].copy_from_slice(&x.to_be_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    #[test]
    fn sha512_matches_the_fips_vectors() {
        assert_eq!(
            hex(&sha512(b"abc")),
            "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"
        );
        assert_eq!(
            hex(&sha512(b"")),
            "cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e"
        );
        let long = b"abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu";
        assert_eq!(
            hex(&sha512(long)),
            "8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909"
        );
    }

    #[test]
    fn the_hashes_match_independent_values() {
        // computed with Python's hashlib over the same ECMA-376 steps
        assert_eq!(
            base64(&agile_hash("pw", &[7u8; 16], 100_000)),
            "clBXRvolQDoEVTg7yVjPiyT2EK8fBqdX3ws09HE7c9jq3biQlSfOOIa/Qkxra9OTEEg5I6C+odhyANb5Rcpghw=="
        );
        let salt: Vec<u8> = (0u8..16).collect();
        assert_eq!(
            base64(&agile_hash("Senha ção", &salt, 1000)),
            "I2sLshHSoTD8U6uRmq1Kj0lmYAcpHExwSXTXkmFVjEZmoXYWFUVOfWEFpdHJvZwZRwcwjjvxCGnPyAuL3dPObA=="
        );
        // the legacy verifier: the values Excel writes for these passwords
        assert_eq!(legacy_hash("test"), 0xCBEB);
        assert_eq!(legacy_hash("password"), 0x83AF);
        assert_eq!(opens("<sheetProtection password=\"CBEB\" sheet=\"1\"/>", "test").unwrap(), Ok(true));
        assert_eq!(opens("<sheetProtection password=\"CBEB\" sheet=\"1\"/>", "tests").unwrap(), Ok(false));
        assert_eq!(opens("<sheetProtection sheet=\"1\"/>", "").unwrap(), Ok(true));
        assert_eq!(
            opens("<sheetProtection algorithmName=\"MD5\" hashValue=\"AA==\" saltValue=\"AA==\" spinCount=\"1\"/>", "").unwrap(),
            Err(())
        );
    }

    #[test]
    fn base64_round_trips() {
        for (raw, text) in [(&b""[..], ""), (b"f", "Zg=="), (b"fo", "Zm8="), (b"foo", "Zm9v"), (b"foob", "Zm9vYg==")] {
            assert_eq!(base64(raw), text);
            assert_eq!(unbase64(text).as_deref(), Some(raw));
        }
        assert_eq!(unbase64("Zm9v!"), None);
    }

    #[test]
    fn the_element_is_built_read_and_placed() {
        let salt = [7u8; 16];
        let el =
            build("", &[false, false, true, true, true, true, true, true, true, true, true, true, true, true, true], Some(("pw", &salt)))
                .unwrap();
        assert!(el.starts_with("<sheetProtection algorithmName=\"SHA-512\""));
        assert!(el.contains(" sheet=\"1\" objects=\"1\" scenarios=\"1\"/>"));
        assert_eq!(opens(&el, "pw").unwrap(), Ok(true));
        assert_eq!(opens(&el, "PW").unwrap(), Ok(false));
        let suffix = "<mergeCells count=\"1\"><mergeCell ref=\"A1:B1\"/></mergeCells><pageMargins/></worksheet>";
        let put_in = put(suffix, Some(&el)).unwrap();
        assert!(put_in.starts_with("<sheetProtection "));
        assert_eq!(element(&put_in).unwrap().as_deref(), Some(el.as_str()));
        assert_eq!(put(&put_in, None).unwrap(), suffix);
    }
}
