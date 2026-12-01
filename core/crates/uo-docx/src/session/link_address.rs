//! The address of a hyperlink typed or pasted (0.9.4 `shared/ui/src/link-address.ts`, the `link-schemes` attribute of
//! `<universal-write>`): cleaned as a browser cleans a URL, the missing scheme completed and checked against the host's list
//! of schemes. Without a list the behaviour is the usual one (links to files, relative ones, any scheme), only `www.`
//! becoming `http://`. Script schemes never pass. The shell answers `checkLinkAddress` with the TS function itself; the
//! session uses this port for what is PASTED (the runs of a clip, of an HTML paste, of cells and text boxes), so both
//! sides apply the same rule (test vectors from the TS: `tests/link_address.rs`).
//!
//! One part is not a regular expression in the TS: `new URL(address).hostname` (an `http`/`https` address needs a host
//! the WHATWG URL parser accepts). It is ported here for what it checks on such an address — the user info, the port
//! (digits, at most 65535), the forbidden host code points after percent-decoding, IPv6 literals, the IPv4 rules of a
//! host that ends in a number and `xn--` labels that are not Punycode. The full IDNA mapping (UTS 46) is not: a host with
//! non-ASCII letters is accepted unless it holds a forbidden or a control code point (declared in the module record).

use std::net::Ipv6Addr;

/// Why an address is refused (`LinkAddressRejection`).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum LinkRejection {
    /// nothing left after the cleaning
    Empty,
    /// a scheme the list does not allow (or a script scheme)
    Scheme,
    /// not a valid address of its kind
    Invalid,
}

/// The longest address, after the cleaning (`MAX_LINK_ADDRESS_LENGTH`, UTF-16 units).
pub const MAX_LINK_ADDRESS_LENGTH: usize = 2048;

/// A longer input is not even cleaned (`MAX_INPUT_LENGTH`).
const MAX_INPUT_LENGTH: usize = MAX_LINK_ADDRESS_LENGTH * 4;

const BLOCKED_SCHEMES: [&str; 4] = ["javascript", "vbscript", "data", "blob"];

/// The top-level domains of a web address without a scheme (`relatorio.pdf` is not an address).
const TLD: [&str; 59] = [
    "com", "org", "net", "gov", "edu", "mil", "int", "info", "biz", "io", "dev", "app", "ai", "co", "me", "tv", "eu", "br", "pt", "us",
    "uk", "de", "fr", "es", "it", "nl", "be", "ch", "at", "ie", "pl", "se", "no", "dk", "fi", "ru", "mx", "ar", "cl", "pe", "uy", "py",
    "bo", "ec", "ve", "gt", "cr", "pa", "do", "hn", "sv", "ni", "cu", "pr", "ca", "jp", "cn", "in", "kr",
];
/// The rest of the TLD list (`au|nz|za`).
const TLD_TAIL: [&str; 3] = ["au", "nz", "za"];

/// The UTF-16 length of `s` (the TS `length`).
fn len16(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// JS `\s` (`uo_jsnum::text::is_js_space`: white space and line terminators).
fn is_space(c: char) -> bool {
    uo_jsnum::text::is_js_space(c)
}

/// `trimEdges` + `.replace(/[\t\n\r]/g, '')`: C0 controls and spaces off both ends, tabs and line breaks out.
fn clean(input: &str) -> String {
    let t = input.trim_matches(|c: char| u32::from(c) <= 0x20);
    t.chars().filter(|c| !matches!(c, '\t' | '\n' | '\r')).collect()
}

/// `wellFormed`: not too long, no control character (a `&str` holds no lone surrogate).
fn well_formed(a: &str) -> bool {
    len16(a) <= MAX_LINK_ADDRESS_LENGTH && !a.chars().any(|c| u32::from(c) <= 0x1F || c == '\u{7F}')
}

/// `SCHEME_RE` + `schemeOf`: the scheme in lower case (2 or more characters: `C:\pasta` is a Windows path), or none —
/// `exemplo.com:8080` is a host with a port, not the scheme `exemplo.com`.
fn scheme_of(a: &str) -> Option<String> {
    let mut it = a.char_indices();
    let (_, first) = it.next()?;
    if !first.is_ascii_alphabetic() {
        return None;
    }
    let end = a.find(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '+' | '.' | '-'))).unwrap_or(a.len());
    if end < 2 || a.as_bytes().get(end) != Some(&b':') {
        return None;
    }
    let scheme = &a[..end];
    // `(.?)`: the character after the colon (any but a line terminator)
    let next = a[end + 1..].chars().next().filter(|c| !matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}'));
    if scheme.contains('.') && next.is_some_and(|c| c.is_ascii_digit()) {
        return None;
    }
    Some(scheme.to_ascii_lowercase())
}

/// `WEB_RE`: `^https?:\/\/[^\s/?#\\]+(?:[/?#]\S*)?$` (case-insensitive); the authority on success.
fn web_authority(a: &str) -> Option<&str> {
    let b = a.as_bytes();
    let rest = if b.len() >= 8 && b[..8].eq_ignore_ascii_case(b"https://") {
        &a[8..]
    } else if b.len() >= 7 && b[..7].eq_ignore_ascii_case(b"http://") {
        &a[7..]
    } else {
        return None;
    };
    let end = rest.find(|c: char| is_space(c) || matches!(c, '/' | '?' | '#' | '\\')).unwrap_or(rest.len());
    if end == 0 {
        return None;
    }
    let tail = &rest[end..];
    if !tail.is_empty() && (!matches!(tail.as_bytes()[0], b'/' | b'?' | b'#') || tail.chars().any(is_space)) {
        return None;
    }
    Some(&rest[..end])
}

/// `validWeb`: `WEB_RE` and a host the URL parser accepts (`new URL(address).hostname.length > 0`).
fn valid_web(a: &str) -> bool {
    web_authority(a).is_some_and(url_host_ok)
}

/// The WHATWG URL parser over the authority of a special URL: user info, host, port.
fn url_host_ok(authority: &str) -> bool {
    // the user info ends at the LAST `@`
    let hostport = match authority.rfind('@') {
        Some(i) => &authority[i + 1..],
        None => authority,
    };
    // the port starts at a `:` outside brackets
    let mut inside = false;
    let mut colon = None;
    for (i, c) in hostport.char_indices() {
        match c {
            '[' => inside = true,
            ']' => inside = false,
            ':' if !inside => {
                colon = Some(i);
                break;
            }
            _ => {}
        }
    }
    let (host, port) = match colon {
        Some(i) => (&hostport[..i], Some(&hostport[i + 1..])),
        None => (hostport, None),
    };
    if host.is_empty() {
        return false;
    }
    if let Some(p) = port
        && !p.is_empty()
        && !(p.bytes().all(|b| b.is_ascii_digit()) && p.trim_start_matches('0').len() <= 5 && p.parse::<u32>().is_ok_and(|n| n <= 65535))
    {
        return false;
    }
    host_ok(host)
}

/// The host parser of a special URL (not opaque): an IPv6 literal, or a domain (percent-decoded, to ASCII, no forbidden
/// code point, IPv4 rules when it ends in a number).
fn host_ok(host: &str) -> bool {
    if let Some(inner) = host.strip_prefix('[') {
        return inner.strip_suffix(']').is_some_and(|v6| v6.parse::<Ipv6Addr>().is_ok());
    }
    let Some(domain) = percent_decode(host) else { return false };
    let Some(ascii) = domain_to_ascii(&domain) else { return false };
    if ascii.is_empty() || ascii.chars().any(forbidden_domain) {
        return false;
    }
    if ends_in_number(&ascii) {
        return ipv4_ok(&ascii);
    }
    true
}

/// UTF-8 percent-decoding (an invalid `%` stays; the bytes must be UTF-8, else the domain fails as U+FFFD would).
fn percent_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%'
            && let (Some(h), Some(l)) = (b.get(i + 1).and_then(|c| hex(*c)), b.get(i + 2).and_then(|c| hex(*c)))
        {
            out.push(h * 16 + l);
            i += 3;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8(out).ok()
}

fn hex(c: u8) -> Option<u8> {
    char::from(c).to_digit(16).and_then(|d| u8::try_from(d).ok())
}

/// The ASCII form of a domain (`domain to ASCII`, UTS 46 without the mapping table): ASCII lower-cased, an `xn--` label
/// must be Punycode; a non-ASCII label is accepted unless it holds a control or a format character.
fn domain_to_ascii(d: &str) -> Option<String> {
    if !d.is_ascii() {
        if d.chars().any(|c| c.is_control() || matches!(c, '\u{FFFD}' | '\u{200B}'..='\u{200F}' | '\u{FEFF}')) {
            return None;
        }
        // stands for the Punycode form: what UTS 46 maps to ASCII (the fullwidth forms, the ideographic full stops) is mapped,
        // any other character stands as a letter; only the ASCII characters are checked below
        return Some(
            d.chars()
                .map(|c| match u32::from(c) {
                    0xFF01..=0xFF5E => char::from_u32(u32::from(c) - 0xFEE0).map_or('a', |a| a.to_ascii_lowercase()),
                    0x3002 | 0xFF61 => '.',
                    _ if c.is_ascii() => c.to_ascii_lowercase(),
                    _ => 'a',
                })
                .collect(),
        );
    }
    let lower = d.to_ascii_lowercase();
    for label in lower.split('.') {
        if let Some(p) = label.strip_prefix("xn--")
            && !punycode_ok(p)
        {
            return None;
        }
    }
    Some(lower)
}

/// Whether the rest of an `xn--` label decodes as Punycode (RFC 3492) to a label with non-ASCII characters (UTS 46: a
/// label ending in `-`, one that does not decode, one that decodes to ASCII only or to a character the mapping would change or
/// refuse — a control, white space, an upper-case letter — is an error).
fn punycode_ok(s: &str) -> bool {
    const BASE: u32 = 36;
    if s.is_empty() || s.ends_with('-') {
        return false;
    }
    let (basic, ext) = match s.rfind('-') {
        Some(i) => (&s[..i], &s[i + 1..]),
        None => ("", s),
    };
    if !basic.is_ascii() {
        return false;
    }
    // a–z = 0–25, 0–9 = 26–35
    let digit = |c: u8| match c {
        b'a'..=b'z' => Some(u32::from(c - b'a')),
        b'A'..=b'Z' => Some(u32::from(c - b'A')),
        b'0'..=b'9' => Some(u32::from(c - b'0') + 26),
        _ => None,
    };
    let mut n: u32 = 128;
    let mut i: u32 = 0;
    let mut bias: u32 = 72;
    let mut out = u32::try_from(basic.len()).unwrap_or(u32::MAX);
    let digits: Vec<u32> = match ext.bytes().map(digit).collect::<Option<Vec<_>>>() {
        Some(d) => d,
        None => return false,
    };
    let mut k = 0usize;
    if digits.is_empty() {
        return false;
    }
    while k < digits.len() {
        let old = i;
        let mut w: u32 = 1;
        let mut t_k = BASE;
        loop {
            let Some(&d) = digits.get(k) else { return false };
            k += 1;
            let Some(add) = d.checked_mul(w) else { return false };
            let Some(ni) = i.checked_add(add) else { return false };
            i = ni;
            let t = if t_k <= bias {
                1
            } else if t_k >= bias + 26 {
                26
            } else {
                t_k - bias
            };
            if d < t {
                break;
            }
            let Some(nw) = w.checked_mul(BASE - t) else { return false };
            w = nw;
            t_k += BASE;
        }
        out += 1;
        // adapt
        let mut delta = if old == 0 { (i - old) / 700 } else { (i - old) / 2 };
        delta += delta / out;
        let mut kk = 0;
        while delta > ((BASE - 1) * 26) / 2 {
            delta /= BASE - 1;
            kk += BASE;
        }
        bias = kk + (BASE * delta) / (delta + 38);
        let Some(nn) = n.checked_add(i / out) else { return false };
        n = nn;
        i %= out;
        // the decoded character must be one UTS 46 keeps as it is (no control, white space or upper case)
        match char::from_u32(n) {
            Some(c) if n >= 0x80 && !c.is_control() && !uo_jsnum::text::is_js_space(c) && !c.is_uppercase() => {}
            _ => return false,
        }
        i += 1;
    }
    true
}

/// A forbidden domain code point (WHATWG URL): the forbidden host code points, C0 controls, `%` and U+007F.
fn forbidden_domain(c: char) -> bool {
    u32::from(c) <= 0x1F || matches!(c, ' ' | '#' | '/' | ':' | '<' | '>' | '?' | '@' | '[' | '\\' | ']' | '^' | '|' | '%' | '\u{7F}')
}

/// The "ends in a number" checker of the URL parser.
fn ends_in_number(d: &str) -> bool {
    let mut parts: Vec<&str> = d.split('.').collect();
    if parts.last().is_some_and(|p| p.is_empty()) {
        if parts.len() == 1 {
            return false;
        }
        parts.pop();
    }
    let Some(last) = parts.last() else { return false };
    if !last.is_empty() && last.bytes().all(|b| b.is_ascii_digit()) {
        return true;
    }
    ipv4_number(last).is_some()
}

/// The IPv4 number parser (decimal, `0x` hexadecimal, `0` octal); none on failure.
fn ipv4_number(s: &str) -> Option<u64> {
    if s.is_empty() {
        return None;
    }
    let (digits, radix) = if s.len() >= 2 && (s.starts_with("0x") || s.starts_with("0X")) {
        (&s[2..], 16)
    } else if s.len() >= 2 && s.starts_with('0') {
        (&s[1..], 8)
    } else {
        (s, 10)
    };
    if digits.is_empty() {
        return Some(0);
    }
    if !digits.chars().all(|c| c.is_digit(radix)) {
        return None;
    }
    // a value too big for u64 is still a number (and too big for an address)
    Some(u64::from_str_radix(digits.trim_start_matches('0'), radix).unwrap_or(if digits.trim_start_matches('0').is_empty() {
        0
    } else {
        u64::MAX
    }))
}

/// The IPv4 parser: at most four numbers, each but the last at most 255, the last below 256^(5 − count).
fn ipv4_ok(d: &str) -> bool {
    let mut parts: Vec<&str> = d.split('.').collect();
    if parts.last().is_some_and(|p| p.is_empty()) && parts.len() > 1 {
        parts.pop();
    }
    if parts.len() > 4 {
        return false;
    }
    let mut nums = Vec::with_capacity(parts.len());
    for p in &parts {
        match ipv4_number(p) {
            Some(n) => nums.push(n),
            None => return false,
        }
    }
    let Some((&last, head)) = nums.split_last() else { return false };
    if head.iter().any(|&n| n > 255) {
        return false;
    }
    let limit = 256u64.pow(u32::try_from(5 - nums.len()).unwrap_or(4));
    last < limit
}

/// `MAILTO_RE`: `^mailto:[^\s?@]+@[^\s?@]+(?:\?\S*)?$` (case-insensitive).
fn mailto_ok(a: &str) -> bool {
    let Some(rest) = a.get(..7).filter(|p| p.eq_ignore_ascii_case("mailto:")).map(|_| &a[7..]) else { return false };
    let bad = |c: char| is_space(c) || c == '?' || c == '@';
    let Some(at) = rest.find('@') else { return false };
    let (user, after) = (&rest[..at], &rest[at + 1..]);
    if user.is_empty() || user.chars().any(bad) {
        return false;
    }
    let end = after.find(bad).unwrap_or(after.len());
    if end == 0 {
        return false;
    }
    let tail = &after[end..];
    tail.is_empty() || (tail.starts_with('?') && !tail.chars().any(is_space))
}

/// `\p{L}` or `\p{N}` (by code point).
fn letter_or_number(c: char) -> bool {
    let cp = u32::from(c);
    uo_text::props::is_letter(cp) || uo_text::props::is_number(cp)
}

/// `EMAIL_RE`: `^[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$` (`u`).
fn email_ok(a: &str) -> bool {
    let Some(at) = a.find('@') else { return false };
    let (user, domain) = (&a[..at], &a[at + 1..]);
    if user.is_empty() || !user.chars().all(|c| letter_or_number(c) || matches!(c, '.' | '_' | '%' | '+' | '-')) {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    labels.len() >= 2 && labels.iter().all(|l| !l.is_empty() && l.chars().all(|c| letter_or_number(c) || c == '-'))
}

/// `WWW_RE`: `^www\.\S+$` (case-insensitive).
fn www_ok(a: &str) -> bool {
    a.get(..4).is_some_and(|p| p.eq_ignore_ascii_case("www.")) && a.len() > 4 && !a[4..].chars().any(is_space)
}

/// Simple case folding of what can match an ASCII TLD letter under `/iu` (the Kelvin sign and the long s fold to ASCII).
fn fold(c: char) -> char {
    match c {
        '\u{212A}' => 'k',
        '\u{17F}' => 's',
        _ => c.to_ascii_lowercase(),
    }
}

fn is_tld(label: &str) -> bool {
    let l: String = label.chars().map(fold).collect();
    TLD.iter().chain(TLD_TAIL.iter()).any(|t| *t == l)
}

/// `DOMAIN_RE`: `^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:TLD)(?::\d{1,5})?(?:[/?#]\S*)?$` (`iu`).
fn domain_ok(a: &str) -> bool {
    let end = a.find(|c: char| !(letter_or_number(c) || c == '-' || c == '.')).unwrap_or(a.len());
    let (host, rest) = (&a[..end], &a[end..]);
    let labels: Vec<&str> = host.split('.').collect();
    if labels.len() < 2 || labels.iter().any(|l| l.is_empty()) || !labels.last().is_some_and(|l| is_tld(l)) {
        return false;
    }
    let rest = match rest.strip_prefix(':') {
        Some(r) => {
            let n = r.bytes().take_while(u8::is_ascii_digit).count();
            if n == 0 || n > 5 {
                return false;
            }
            &r[n..]
        }
        None => rest,
    };
    rest.is_empty() || (matches!(rest.as_bytes()[0], b'/' | b'?' | b'#') && !rest.chars().any(is_space))
}

fn with_scheme(a: String, scheme: &str, schemes: Option<&[String]>) -> Result<String, LinkRejection> {
    if BLOCKED_SCHEMES.contains(&scheme) {
        return Err(LinkRejection::Scheme);
    }
    let Some(list) = schemes else { return Ok(a) };
    if !list.iter().any(|s| s == scheme) {
        return Err(LinkRejection::Scheme);
    }
    match scheme {
        "http" | "https" => {
            if valid_web(&a) {
                Ok(a)
            } else {
                Err(LinkRejection::Invalid)
            }
        }
        "mailto" => {
            if mailto_ok(&a) {
                Ok(a)
            } else {
                Err(LinkRejection::Invalid)
            }
        }
        _ => Ok(a),
    }
}

fn without_scheme(a: String, schemes: Option<&[String]>) -> Result<String, LinkRejection> {
    let Some(list) = schemes else { return Ok(if www_ok(&a) { format!("http://{a}") } else { a }) };
    let has = |s: &str| list.iter().any(|x| x == s);
    if email_ok(&a) {
        return if has("mailto") { Ok(format!("mailto:{a}")) } else { Err(LinkRejection::Scheme) };
    }
    if !www_ok(&a) && !domain_ok(&a) {
        return Err(LinkRejection::Invalid);
    }
    let web = if has("http") {
        "http"
    } else if has("https") {
        "https"
    } else {
        return Err(LinkRejection::Scheme);
    };
    let full = format!("{web}://{a}");
    if valid_web(&full) { Ok(full) } else { Err(LinkRejection::Invalid) }
}

/// `normalizeLinkAddress(input, schemes)`: the address ready to store in the link, or why it is refused. `schemes` none =
/// no scheme restriction (the component's default); a list = only those (lower case, as [`parse_link_schemes`] gives
/// them), an e-mail without a scheme becoming `mailto:` and a web address `http://` (`https://` when only it is
/// allowed). `#anchor` always passes.
///
/// # Errors
/// The [`LinkRejection`] of a refused address.
pub fn normalize_link_address(input: &str, schemes: Option<&[String]>) -> Result<String, LinkRejection> {
    if len16(input) > MAX_INPUT_LENGTH {
        return Err(LinkRejection::Invalid);
    }
    let a = clean(input);
    if a.is_empty() {
        return Err(LinkRejection::Empty);
    }
    if !well_formed(&a) {
        return Err(LinkRejection::Invalid);
    }
    if a.starts_with('#') {
        return if a.len() > 1 && !a.chars().any(is_space) { Ok(a) } else { Err(LinkRejection::Invalid) };
    }
    match scheme_of(&a) {
        Some(s) => with_scheme(a, &s, schemes),
        None => without_scheme(a, schemes),
    }
}

/// `parseLinkSchemes(attr)`: the list of the `link-schemes` attribute (white space or commas, a trailing `:` dropped, lower
/// case); none = no restriction.
#[must_use]
pub fn parse_link_schemes(attr: Option<&str>) -> Option<Vec<String>> {
    let a = attr?;
    Some(
        a.split(|c: char| is_space(c) || c == ',')
            .map(|s| s.strip_suffix(':').unwrap_or(s).to_lowercase())
            .filter(|s| !s.is_empty())
            .collect(),
    )
}
