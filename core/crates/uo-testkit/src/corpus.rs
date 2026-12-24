//! Office documents as text (`.uoc`): the documents of the conformance corpus (`core/tests/corpus/`), kept as the XML of
//! their parts instead of zip files, and what Office made of each one next to it.
//!
//! One file holds a group of related documents. A part that repeats is written once, and a variant is written as its
//! difference from an earlier document, so thousands of documents take the space of their distinct XML. The zip is
//! built in memory ([`Case::zip`]); nothing is unpacked to disk to run a test.
//!
//! ```text
//! uo-corpus 1
//! # a comment
//! === left-1                                 a document (its name is unique in the file)
//! @ ext docx                                 a property of the document
//! --- [Content_Types].xml                    a part: the lines below, joined without a separator
//! <?xml version="1.0"?>
//! <Types …>
//! === left-2
//! @ ext docx
//! --- [Content_Types].xml = left-1           the same part of an earlier document, unchanged
//! --- word/document.xml < left-1             the same part of an earlier document, with changes:
//! @@ 12 1                                    at its line 12, 1 line is replaced by the lines below
//! <w:ind w:left="720"/>
//! @+ 40 6                                    a copy of lines 40 to 45 of the base (in a whole part: of the part itself)
//! --- word/theme/theme1.xml = @theme1.xml-1  a part of the shared file (`_shared.uoc`)
//! --- word/media/image1.png : base64         a binary part
//! --- word/fonts/font1.odttf : file f.odttf  a file of `files/` (fonts are never written as text)
//! --- !office                                not a part: what Office answered (`!` names are never in the zip)
//! ```
//!
//! **Lines.** A line is broken after each `>` that a `<` follows and after each real newline; the break itself is not
//! content. In a line, `\n`, `\r`, `\t` and `\s` are newline, carriage return, tab and space, and `\` before any other
//! character is that character. Only what would be misread is escaped (a leading `-`, `=`, `@`, `#`; a trailing space).
//! An empty line is nothing. In a record (`!name`) every line is a line of text: its newline is not written, and an
//! empty one is `\e`.
//!
//! The kit has no dependencies on the crates it verifies: the zip is written here, stored, with real CRCs (Office
//! refuses an archive without them).

use std::collections::HashMap;
use std::fmt::Write as _;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use crate::generate::{RawZipEntry, RawZipOptions, build_zip};

/// The corpus directory of the repository.
pub const DIR: &str = "core/tests/corpus";
/// The file of the parts shared by several groups.
pub const SHARED: &str = "_shared.uoc";
/// The directory of the parts kept as files (embedded open fonts).
pub const FILES: &str = "files";
const MAGIC: &str = "uo-corpus 1";
const B64_COLS: usize = 116;

/// A part of a document, or (`!name`) a record about it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Part {
    pub name: String,
    pub data: Arc<[u8]>,
    /// the file of `files/` the bytes come from
    pub file: Option<String>,
}

/// A document.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Case {
    pub name: String,
    pub props: Vec<(String, String)>,
    /// in the order of the package
    pub parts: Vec<Part>,
}

impl Case {
    #[must_use]
    pub fn prop(&self, key: &str) -> Option<&str> {
        self.props.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
    }

    /// Sets, replaces or (`None`) removes a property.
    pub fn set_prop(&mut self, key: &str, value: Option<&str>) {
        self.props.retain(|(k, _)| k != key);
        if let Some(v) = value {
            self.props.push((key.to_owned(), v.to_owned()));
        }
    }

    #[must_use]
    pub fn part(&self, name: &str) -> Option<&[u8]> {
        self.parts.iter().find(|p| p.name == name).map(|p| &*p.data)
    }

    /// A record (`!name`) as text.
    #[must_use]
    pub fn record(&self, name: &str) -> Option<&str> {
        self.part(&format!("!{name}")).and_then(|b| std::str::from_utf8(b).ok())
    }

    /// Sets, replaces or (`None`) removes a record.
    pub fn set_record(&mut self, name: &str, text: Option<String>) {
        let name = format!("!{name}");
        self.parts.retain(|p| p.name != name);
        if let Some(mut t) = text {
            if !t.ends_with('\n') {
                t.push('\n');
            }
            self.parts.push(Part { name, data: Arc::from(t.into_bytes()), file: None });
        }
    }

    /// The parts of the package (without the records).
    pub fn package(&self) -> impl Iterator<Item = &Part> {
        self.parts.iter().filter(|p| !p.name.starts_with('!'))
    }

    /// The document as a zip file: every part stored, in order. A binary document (`.doc`, `.xls`, `.ppt`) is the single
    /// part `!raw` instead, and its bytes are the file.
    #[must_use]
    pub fn zip(&self) -> Vec<u8> {
        if let Some(raw) = self.part("!raw") {
            return raw.to_vec();
        }
        let entries: Vec<RawZipEntry> = self
            .package()
            .map(|p| {
                let mut e = RawZipEntry::stored(p.name.as_bytes(), &*p.data);
                e.crc32 = crc32(&p.data);
                // names outside ASCII are UTF-8 (general purpose bit 11)
                e.flags = if p.name.is_ascii() { 0 } else { 0x800 };
                e
            })
            .collect();
        build_zip(&entries, &RawZipOptions::default())
    }
}

/// CRC-32 (IEEE), as zip stores it.
#[must_use]
pub fn crc32(data: &[u8]) -> u32 {
    static TABLE: std::sync::OnceLock<[u32; 256]> = std::sync::OnceLock::new();
    let t = TABLE.get_or_init(|| {
        std::array::from_fn(|i| {
            let mut c = i as u32;
            for _ in 0..8 {
                c = if c & 1 == 1 { 0xedb8_8320 ^ (c >> 1) } else { c >> 1 };
            }
            c
        })
    });
    !data.iter().fold(!0u32, |c, &b| t[((c ^ u32::from(b)) & 0xff) as usize] ^ (c >> 8))
}

// ───────────────────────── lines ─────────────────────────

/// The unescaped lines of a text part (see the module documentation); their concatenation is the text.
fn split_lines(text: &str) -> Vec<&str> {
    split(text, true)
}

/// [`split_lines`] of the part `name`: a record is broken at its newlines only.
fn split_part<'a>(name: &str, text: &'a str) -> Vec<&'a str> {
    split(text, !name.starts_with('!'))
}

fn split(text: &str, tags: bool) -> Vec<&str> {
    let b = text.as_bytes();
    let mut out = Vec::new();
    let mut start = 0;
    for i in 0..b.len() {
        if b[i] == b'\n' || (tags && b[i] == b'>' && b.get(i + 1) == Some(&b'<')) {
            out.push(&text[start..=i]);
            start = i + 1;
        }
    }
    if start < b.len() {
        out.push(&text[start..]);
    }
    out
}

/// A line of the part `name` as it is written.
fn written(name: &str, line: &str) -> String {
    match line.strip_suffix('\n').filter(|_| name.starts_with('!')) {
        Some("") => "\\e".to_owned(),
        Some(l) => escape(l),
        None => escape(line),
    }
}

fn escape(line: &str) -> String {
    let mut out = String::with_capacity(line.len() + 4);
    let last = line.len().saturating_sub(1);
    for (i, c) in line.char_indices() {
        match c {
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' if i == last => out.push_str("\\t"),
            ' ' if i == last => out.push_str("\\s"),
            '-' | '=' | '@' | '#' if i == 0 => {
                out.push('\\');
                out.push(c);
            }
            c => out.push(c),
        }
    }
    out
}

fn unescape(line: &str) -> String {
    if !line.contains('\\') {
        return line.to_owned();
    }
    let mut out = String::with_capacity(line.len());
    let mut it = line.chars();
    while let Some(c) = it.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match it.next() {
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some('t') => out.push('\t'),
            Some('s') => out.push(' '),
            Some('e') => {}
            Some(o) => out.push(o),
            None => {}
        }
    }
    out
}

fn b64_encode(data: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len() * 4 / 3 + 4);
    for c in data.chunks(3) {
        let n = (u32::from(c[0]) << 16) | (u32::from(*c.get(1).unwrap_or(&0)) << 8) | u32::from(*c.get(2).unwrap_or(&0));
        for k in 0..4 {
            if k <= c.len() {
                out.push(char::from(A[(n >> (18 - 6 * k)) as usize & 63]));
            } else {
                out.push('=');
            }
        }
    }
    out
}

fn b64_decode(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0);
    for b in text.bytes().filter(|&b| b != b'=') {
        let v = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

// ───────────────────────── reading ─────────────────────────

/// Where the parts that are not in the file itself come from.
#[derive(Debug, Default, Clone)]
pub struct Library {
    shared: HashMap<String, Part>,
    files: PathBuf,
}

impl Library {
    /// The library of a corpus directory (`_shared.uoc` and `files/`).
    pub fn open(dir: &Path) -> Result<Library, String> {
        let mut lib = Library { shared: HashMap::new(), files: dir.join(FILES) };
        let path = dir.join(SHARED);
        if path.exists() {
            let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            for mut c in parse(&text, &lib).map_err(|e| format!("{}: {e}", path.display()))? {
                if let Some(p) = c.parts.pop() {
                    lib.shared.insert(c.name, p);
                }
            }
        }
        Ok(lib)
    }

    /// The names of the shared parts.
    pub fn names(&self) -> impl Iterator<Item = &str> {
        self.shared.keys().map(String::as_str)
    }
}

/// Reads one group file.
pub fn load(path: &Path, lib: &Library) -> Result<Vec<Case>, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    parse(&text, lib).map_err(|e| format!("{}:{e}", path.display()))
}

enum Body {
    Text,
    Patch(Arc<[u8]>),
    Base64,
    Done,
}

struct Open {
    name: String,
    body: Body,
    lines: Vec<String>,
    /// (first line of the base, lines replaced, new lines)
    hunks: Vec<(usize, usize, Vec<String>)>,
}

/// `@+ first count` over `from`.
fn copied(line: &str, from: &[impl AsRef<str>]) -> Result<Vec<String>, String> {
    let mut it = line.split_ascii_whitespace().map(str::parse::<usize>);
    let (Some(Ok(first)), Some(Ok(count)), None) = (it.next(), it.next(), it.next()) else {
        return Err(format!("\"@+ {line}\" is not \"@+ line count\""));
    };
    let lines = first.checked_sub(1).and_then(|f| from.get(f..f.checked_add(count)?));
    let lines = lines.ok_or_else(|| format!("\"@+ {line}\": there are {} lines", from.len()))?;
    Ok(lines.iter().map(|l| l.as_ref().to_owned()).collect())
}

impl Open {
    fn close(self) -> Result<Option<Part>, String> {
        let text = match self.body {
            Body::Done => return Ok(None),
            Body::Text => self.lines.concat(),
            Body::Base64 => {
                let data = b64_decode(&self.lines.concat()).ok_or_else(|| format!("{}: not base64", self.name))?;
                return Ok(Some(Part { name: self.name, data: data.into(), file: None }));
            }
            Body::Patch(base) => {
                let base = std::str::from_utf8(&base).map_err(|_| format!("{}: a binary part cannot be changed", self.name))?;
                let old = split_part(&self.name, base);
                let mut out = String::with_capacity(base.len());
                let mut at = 0;
                for (first, n, new) in &self.hunks {
                    let from = first.checked_sub(1).filter(|&f| f >= at && f + n <= old.len());
                    let from = from.ok_or_else(|| format!("{}: \"@@ {first} {n}\" is not in the base ({} lines)", self.name, old.len()))?;
                    old[at..from].iter().for_each(|l| out.push_str(l));
                    new.iter().for_each(|l| out.push_str(l));
                    at = from + n;
                }
                old[at..].iter().for_each(|l| out.push_str(l));
                out
            }
        };
        Ok(Some(Part { name: self.name, data: Arc::from(text.into_bytes()), file: None }))
    }
}

/// Reads the text of a group file. Errors start with the line number.
pub fn parse(text: &str, lib: &Library) -> Result<Vec<Case>, String> {
    let mut cases: Vec<Case> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    let mut open: Option<Open> = None;
    let mut lines = text.lines().enumerate();
    if lines.next().map(|(_, l)| l.trim_ascii_end()) != Some(MAGIC) {
        return Err(format!("1: the first line is not \"{MAGIC}\""));
    }
    fn end(open: &mut Option<Open>, cases: &mut [Case]) -> Result<(), String> {
        if let Some(p) = open.take().map(Open::close).transpose()?.flatten()
            && let Some(c) = cases.last_mut()
        {
            c.parts.push(p);
        }
        Ok(())
    }
    for (n, line) in lines {
        let n = n + 1;
        let at = |e: String| format!("{n}: {e}");
        if line.starts_with('#') {
            continue;
        }
        if let Some(name) = line.strip_prefix("=== ") {
            end(&mut open, &mut cases).map_err(at)?;
            let name = name.trim_ascii().to_owned();
            if index.insert(name.clone(), cases.len()).is_some() {
                return Err(at(format!("two documents named {name}")));
            }
            cases.push(Case { name, ..Case::default() });
        } else if let Some(head) = line.strip_prefix("--- ") {
            end(&mut open, &mut cases).map_err(at)?;
            let Some(case) = cases.last() else { return Err(at("a part before the first document".into())) };
            let (name, op, arg) = part_head(head);
            if case.parts.iter().any(|p| p.name == name) {
                return Err(at(format!("two parts named {name}")));
            }
            let mut o = Open { name: name.to_owned(), body: Body::Text, lines: Vec::new(), hunks: Vec::new() };
            match op {
                "=" | "<" => {
                    let found = match arg.strip_prefix('@') {
                        Some(s) => lib.shared.get(s),
                        None => index.get(arg).and_then(|&i| cases.get(i)).and_then(|c| c.parts.iter().find(|p| p.name == name)),
                    };
                    let base = found.cloned().ok_or_else(|| at(format!("{arg} has no part {name}")))?;
                    if op == "<" {
                        o.body = Body::Patch(base.data);
                    } else {
                        o.body = Body::Done;
                        if let Some(c) = cases.last_mut() {
                            c.parts.push(Part { name: name.to_owned(), ..base });
                        }
                    }
                }
                ":" if arg == "base64" => o.body = Body::Base64,
                ":" => {
                    let Some(f) = arg.strip_prefix("file ") else { return Err(at(format!("unknown kind of part \"{arg}\""))) };
                    let path = lib.files.join(f);
                    let data = std::fs::read(&path).map_err(|e| at(format!("{}: {e}", path.display())))?;
                    o.body = Body::Done;
                    if let Some(c) = cases.last_mut() {
                        c.parts.push(Part { name: name.to_owned(), data: data.into(), file: Some(f.to_owned()) });
                    }
                }
                _ => {}
            }
            open = Some(o);
        } else if line.is_empty() {
            continue;
        } else if let Some(o) = &mut open {
            match &o.body {
                Body::Patch(_) => {
                    if let Some(h) = line.strip_prefix("@@ ") {
                        let mut it = h.split_ascii_whitespace().map(str::parse::<usize>);
                        let (Some(Ok(first)), Some(Ok(count)), None) = (it.next(), it.next(), it.next()) else {
                            return Err(at(format!("\"{line}\" is not \"@@ line count\"")));
                        };
                        o.hunks.push((first, count, Vec::new()));
                    } else if let Some(h) = o.hunks.last_mut() {
                        if let Some(c) = line.strip_prefix("@+ ") {
                            let base = if let Body::Patch(b) = &o.body { std::str::from_utf8(b).unwrap_or_default() } else { "" };
                            h.2.extend(copied(c, &split_part(&o.name, base)).map_err(at)?);
                        } else {
                            h.2.push(unescape(line) + if o.name.starts_with('!') { "\n" } else { "" });
                        }
                    } else {
                        return Err(at("a changed part starts with \"@@ line count\"".into()));
                    }
                }
                Body::Done => return Err(at("content after a part that has its own".into())),
                Body::Text => match line.strip_prefix("@+ ") {
                    Some(c) => {
                        let lines = copied(c, &o.lines).map_err(at)?;
                        o.lines.extend(lines);
                    }
                    None if o.name.starts_with('!') => o.lines.push(unescape(line) + "\n"),
                    None => o.lines.push(unescape(line)),
                },
                Body::Base64 => o.lines.push(line.trim_ascii().to_owned()),
            }
        } else if let Some(p) = line.strip_prefix("@ ") {
            let (k, v) = p.trim_ascii().split_once(' ').unwrap_or((p.trim_ascii(), ""));
            let Some(c) = cases.last_mut() else { return Err(at("a property before the first document".into())) };
            c.props.push((k.to_owned(), v.trim_ascii().to_owned()));
        } else {
            return Err(at(format!("unexpected \"{}\"", line.chars().take(60).collect::<String>())));
        }
    }
    end(&mut open, &mut cases)?;
    Ok(cases)
}

/// `name`, the operator (`=`, `<`, `:` or empty) and its argument. A part name may have spaces.
fn part_head(head: &str) -> (&str, &str, &str) {
    let head = head.trim_ascii_end();
    for op in [" = ", " < ", " : "] {
        if let Some((name, arg)) = head.rsplit_once(op) {
            return (name, op.trim_ascii(), arg.trim_ascii());
        }
    }
    (head, "", "")
}

// ───────────────────────── writing ─────────────────────────

/// Bases tried for a part: the last documents of the file that have it.
const WINDOW: usize = 24;

struct Written {
    case: String,
    data: Arc<[u8]>,
    lines: Vec<u32>,
}

/// Writes a group so that [`parse`] gives back the same documents: a repeated part is a reference and a similar one the
/// difference from the closest of the previous documents.
#[must_use]
pub fn write(cases: &[Case], lib: &Library) -> String {
    let shared: HashMap<&[u8], &str> = {
        let mut names: Vec<(&String, &Part)> = lib.shared.iter().collect();
        names.sort_by_key(|(n, _)| *n);
        names.into_iter().rev().map(|(n, p)| (&*p.data, n.as_str())).collect()
    };
    let mut ids: HashMap<String, u32> = HashMap::new();
    let common: Vec<Written> = {
        let mut list: Vec<(&String, &Part)> = lib.shared.iter().collect();
        list.sort_by_key(|(n, _)| *n);
        let ids = &mut ids;
        list.into_iter()
            .filter_map(|(n, p)| {
                let lines = numbered(ids, &split_lines(std::str::from_utf8(&p.data).ok()?));
                Some(Written { case: format!("@{n}"), data: Arc::clone(&p.data), lines })
            })
            .collect()
    };
    let mut before: HashMap<&str, Vec<Written>> = HashMap::new();
    let mut out = format!("{MAGIC}\n");
    for c in cases {
        let _ = write!(out, "\n=== {}\n", c.name);
        for (k, v) in &c.props {
            let _ = writeln!(out, "@ {k} {v}");
        }
        for p in &c.parts {
            if let Some(f) = &p.file {
                let _ = writeln!(out, "--- {} : file {f}", p.name);
                continue;
            }
            if let Some(s) = shared.get(&*p.data) {
                let _ = writeln!(out, "--- {} = @{s}", p.name);
                continue;
            }
            let seen = before.entry(p.name.as_str()).or_default();
            if let Some(w) = seen.iter().find(|w| w.data == p.data) {
                let _ = writeln!(out, "--- {} = {}", p.name, w.case);
                continue;
            }
            let Some(text) = std::str::from_utf8(&p.data).ok().filter(|t| !t.contains('\0')) else {
                let _ = writeln!(out, "--- {} : base64", p.name);
                for l in b64_encode(&p.data).as_bytes().chunks(B64_COLS) {
                    out.push_str(&String::from_utf8_lossy(l));
                    out.push('\n');
                }
                seen.push(Written { case: c.name.clone(), data: Arc::clone(&p.data), lines: Vec::new() });
                continue;
            };
            let split = split_part(&p.name, text);
            let new = numbered(&mut ids, &split);
            let mut best: Option<(usize, String, &str)> = None;
            let full: usize = split.iter().map(|l| l.len() + 1).sum();
            let mut like: Vec<&Written> = common.iter().filter(|w| same_kind(&w.case, &p.name)).collect();
            like.extend(seen.iter());
            for w in like.iter().rev().filter(|w| !w.lines.is_empty()).take(WINDOW) {
                let patch = patch(&p.name, &w.lines, &new, &split);
                if patch.len() < full * 7 / 10 && best.as_ref().is_none_or(|b| patch.len() < b.0) {
                    best = Some((patch.len(), patch, &w.case));
                }
            }
            match best {
                Some((_, patch, base)) => {
                    let _ = write!(out, "--- {} < {base}\n{patch}", p.name);
                }
                None => {
                    let _ = writeln!(out, "--- {}", p.name);
                    copy_or_write(&mut out, &p.name, &new, 0..new.len(), &split, None);
                }
            }
            seen.push(Written { case: c.name.clone(), data: Arc::clone(&p.data), lines: new });
        }
    }
    out
}

/// Each line as a number, the same for the same line.
fn numbered(ids: &mut HashMap<String, u32>, lines: &[&str]) -> Vec<u32> {
    lines
        .iter()
        .map(|l| {
            let next = ids.len() as u32;
            *ids.entry((*l).to_owned()).or_insert(next)
        })
        .collect()
}

/// The name a shared part of `part` starts with.
fn shared_stem(part: &str) -> String {
    part.rsplit('/').next().unwrap_or(part).replace(' ', "_")
}

/// Whether the shared part `@stem-n` is a part of the kind of `part`.
fn same_kind(shared: &str, part: &str) -> bool {
    shared.trim_start_matches('@').rsplit_once('-').is_some_and(|(s, _)| s == shared_stem(part))
}

/// The library with the parts that at least `min` of the groups have, on top of the shared parts still in use. Returns
/// the text of `_shared.uoc`.
pub fn share(groups: &[Vec<Case>], lib: &mut Library, min: usize) -> String {
    // (groups that have the part, its name, its bytes)
    type Use<'a> = (usize, &'a str, &'a Arc<[u8]>);
    let mut uses: HashMap<&[u8], Use<'_>> = HashMap::new();
    for g in groups {
        let parts: HashMap<&[u8], &Part> =
            g.iter().flat_map(Case::package).filter(|p| p.file.is_none() && p.data.len() > 200).map(|p| (&*p.data, p)).collect();
        for (d, p) in parts {
            let u = uses.entry(d).or_insert((0, &p.name, &p.data));
            u.0 += 1;
            // the same bytes under two names: the smaller name, whatever the order
            u.1 = u.1.min(&p.name);
        }
    }
    lib.shared.retain(|_, p| uses.get(&*p.data).is_some_and(|u| u.0 >= min));
    let have: std::collections::HashSet<Arc<[u8]>> = lib.shared.values().map(|p| Arc::clone(&p.data)).collect();
    let mut new: Vec<_> = uses.into_values().filter(|u| u.0 >= min && !have.contains(u.2)).collect();
    new.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(b.1)).then(a.2.cmp(b.2)));
    for (_, name, data) in new {
        let stem = shared_stem(name);
        let free = (1..).map(|n| format!("{stem}-{n}")).find(|n| !lib.shared.contains_key(n)).unwrap_or(stem);
        lib.shared.insert(free, Part { name: "part".into(), data: Arc::clone(data), file: None });
    }
    let mut list: Vec<Case> = lib.shared.iter().map(|(n, p)| Case { name: n.clone(), props: Vec::new(), parts: vec![p.clone()] }).collect();
    list.sort_by(|a, b| a.name.cmp(&b.name));
    write(&list, &Library::default())
}

/// Writes the lines `range` of a part; a run already in `base` (in the part itself, before it) becomes `@+ line count`.
fn copy_or_write(out: &mut String, name: &str, lines: &[u32], range: std::ops::Range<usize>, text: &[&str], base: Option<&[u32]>) {
    // the runs of two lines, by where they start
    let mut starts: HashMap<[u32; 2], Vec<usize>> = HashMap::new();
    if let Some(b) = base {
        b.windows(2).enumerate().for_each(|(i, w)| starts.entry([w[0], w[1]]).or_default().push(i));
    }
    let source = base.unwrap_or(lines);
    let mut i = range.start;
    let mut known = range.start;
    while i < range.end {
        if base.is_none() {
            while known + 2 <= i {
                starts.entry([lines[known], lines[known + 1]]).or_default().push(known);
                known += 1;
            }
        }
        let end = if base.is_some() { source.len() } else { i };
        let run = |at: &usize| (0..).take_while(|k| i + k < range.end && at + k < end && source[at + k] == lines[i + k]).count();
        let found = (i + 1 < range.end).then(|| starts.get(&[lines[i], lines[i + 1]])).flatten();
        // the last ones first: the longest run, the closest of the equal ones
        let best = found.and_then(|v| v.iter().rev().take(64).map(|a| (run(a), *a)).reduce(|a, b| if b.0 > a.0 { b } else { a }));
        if let Some((n, at)) = best
            && text[i..i + n].iter().map(|l| l.len() + 1).sum::<usize>() > 24
        {
            let _ = writeln!(out, "@+ {} {n}", at + 1);
            i += n;
            continue;
        }
        out.push_str(&written(name, text[i]));
        out.push('\n');
        i += 1;
    }
}

/// The hunks that turn the lines `old` into `new` (a longest common subsequence between the common ends).
fn patch(name: &str, old: &[u32], new: &[u32], text: &[&str]) -> String {
    let pre = old.iter().zip(new).take_while(|(a, b)| a == b).count();
    let post = old[pre..].iter().rev().zip(new[pre..].iter().rev()).take_while(|(a, b)| a == b).count();
    let (o, n) = (&old[pre..old.len() - post], &new[pre..new.len() - post]);
    let mut out = String::new();
    let mut hunk = |first: usize, count: usize, lines: std::ops::Range<usize>| {
        let _ = writeln!(out, "@@ {} {count}", first + 1);
        copy_or_write(&mut out, name, new, lines, text, Some(old));
    };
    if o.is_empty() && n.is_empty() {
        return out;
    }
    // past this the middle is one replacement (the table would take too much memory)
    if o.len().saturating_mul(n.len()) > 4_000_000 {
        hunk(pre, o.len(), pre..pre + n.len());
        return out;
    }
    let w = n.len() + 1;
    let mut t = vec![0u16; (o.len() + 1) * w];
    for i in (0..o.len()).rev() {
        for j in (0..n.len()).rev() {
            t[i * w + j] = if o[i] == n[j] { t[(i + 1) * w + j + 1] + 1 } else { t[(i + 1) * w + j].max(t[i * w + j + 1]) };
        }
    }
    let (mut i, mut j, mut fi, mut fj) = (0, 0, 0, 0);
    loop {
        let same = i < o.len() && j < n.len() && o[i] == n[j];
        if same || (i == o.len() && j == n.len()) {
            if fi < i || fj < j {
                hunk(pre + fi, i - fi, pre + fj..pre + j);
            }
            if !same {
                return out;
            }
            i += 1;
            j += 1;
            (fi, fj) = (i, j);
        } else if j == n.len() || (i < o.len() && t[(i + 1) * w + j] >= t[i * w + j + 1]) {
            i += 1;
        } else {
            j += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn part(name: &str, data: &[u8]) -> Part {
        Part { name: name.into(), data: data.into(), file: None }
    }

    fn case(name: &str, parts: Vec<Part>) -> Case {
        Case { name: name.into(), props: vec![("ext".into(), "docx".into())], parts }
    }

    fn round(cases: &[Case]) -> String {
        let lib = Library::default();
        let text = write(cases, &lib);
        assert!(parse(&text, &lib).unwrap() == cases, "{text}");
        // line endings of a checkout do not change the content
        assert!(parse(&text.replace('\n', "\r\n"), &lib).unwrap() == cases);
        text
    }

    #[test]
    fn text_with_every_special_character_round_trips() {
        for t in [
            "",
            "\n",
            "\n\n",
            "<a>\n</a>\n",
            "<a>\r\n<b/>\r\n</a>",
            "-->x",
            "--- a = b",
            "=== x\n--- y\n@@ 1 1\n# z",
            "a\\nb\\",
            " x ",
            "\t",
            "<a> </a><b/>",
            "\u{feff}<?xml version=\"1.0\"?>é漢\u{1F600}",
            "\u{85}\u{2028}",
        ] {
            round(&[case("a", vec![part("p.xml", t.as_bytes())]), case("b", vec![part("p.xml", format!("{t}<z/>").as_bytes())])]);
        }
    }

    #[test]
    fn variants_are_small_and_binary_parts_survive() {
        let body: String = (0..200).map(|i| format!("<w:p n=\"{i}\"><w:t>line {i}</w:t></w:p>")).collect();
        let bin: Vec<u8> = (0..=255).cycle().take(1000).collect();
        let mut cases = vec![case("base", vec![part("d.xml", body.as_bytes()), part("i.bin", &bin)])];
        for k in [0usize, 7, 199] {
            let v = body.replace(&format!("line {k}<"), "changed<");
            cases.push(case(&format!("v{k}"), vec![part("d.xml", v.as_bytes()), part("i.bin", &bin)]));
        }
        let text = round(&cases);
        assert!(text.contains("--- d.xml < base\n"));
        assert!(text.contains("--- i.bin = base\n"));
        let tail = text.split("=== v0").nth(1).unwrap();
        assert!(tail.len() < 500, "{} bytes for three variants", tail.len());
        for n in 0..5 {
            let d: Vec<u8> = (0..n).map(|x: u8| x.wrapping_mul(91).wrapping_add(200)).collect();
            assert_eq!(b64_decode(&b64_encode(&d)).unwrap(), d);
        }
    }

    #[test]
    fn seeded_edits_round_trip() {
        let mut rng = 1u32;
        let mut next = |n: usize| {
            rng ^= rng << 13;
            rng ^= rng >> 17;
            rng ^= rng << 5;
            rng as usize % n
        };
        let mut lines: Vec<String> = (0..60).map(|i| format!("<x{}/>", i % 9)).collect();
        let mut cases = Vec::new();
        for k in 0..60 {
            for _ in 0..next(6) {
                let at = next(lines.len());
                match next(3) {
                    0 => drop(lines.remove(at)),
                    1 => lines.insert(at, format!("<y{}/>", next(5))),
                    _ => lines[at] = format!("<z a=\"{}\"/>text\n", next(50)),
                }
            }
            cases.push(case(&format!("c{k}"), vec![part("d", lines.concat().as_bytes())]));
        }
        round(&cases);
    }

    #[test]
    fn repeated_blocks_and_records() {
        let p = "<w:p><w:pPr><w:jc w:val=\"both\"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>x</w:t></w:r></w:p>";
        let mut a = case("a", vec![part("d", p.repeat(40).as_bytes())]);
        a.set_record("office", Some("page 1 2\nl 1 2 3\n- x\n\nend\n".into()));
        let mut b = a.clone();
        b.name = "b".into();
        b.parts[0] = part("d", format!("{}<c/>{}", p.repeat(20), p.repeat(60)).as_bytes());
        b.set_record("office", Some("page 1 2\nl 1 2 4\n- x\n\nend\n".into()));
        let text = round(&[a.clone(), b]);
        assert!(text.len() < 700, "{text}");
        assert!(text.contains("@+ ") && !text.contains("\\n"));
        // a part that three groups have is written once
        let mut lib = Library::default();
        let long = p.repeat(8);
        let g: Vec<Vec<Case>> = (0..3).map(|i| vec![case("x", vec![part("word/styles.xml", long.as_bytes()), part("n", &[i])])]).collect();
        let shared = share(&g, &mut lib, 3);
        assert_eq!(lib.names().collect::<Vec<_>>(), ["styles.xml-1"]);
        let mut read = Library::default();
        for mut c in parse(&shared, &Library::default()).unwrap() {
            read.shared.insert(c.name, c.parts.pop().unwrap());
        }
        for g in &g {
            let text = write(g, &lib);
            assert!(text.contains("= @styles.xml-1"));
            assert!(&parse(&text, &read).unwrap() == g);
        }
        // records need their last newline: without one the text is not a list of lines
        assert_eq!(share(&g[..2], &mut lib, 3).lines().count(), 1);
    }

    #[test]
    fn mistakes_name_their_line() {
        let lib = Library::default();
        for (text, want) in [
            ("x", "1: the first line"),
            ("uo-corpus 1\n<a/>", "2: unexpected"),
            ("uo-corpus 1\n=== a\n=== a", "3: two documents"),
            ("uo-corpus 1\n=== a\n--- p = b", "3: b has no part p"),
            ("uo-corpus 1\n=== a\n--- p\n<x/>\n=== b\n--- p < a\n@@ 9 1\n<y/>\n=== c", "9: p: \"@@ 9 1\""),
        ] {
            let e = parse(text, &lib).unwrap_err();
            assert!(e.starts_with(want), "{e}");
        }
    }

    #[test]
    fn the_zip_has_true_checksums() {
        assert_eq!(crc32(b"123456789"), 0xcbf4_3926);
        let mut c = case("a", vec![part("[Content_Types].xml", b"<Types/>"), part("á.xml", b"<a/>")]);
        c.set_record("office", Some("page 1 2".into()));
        let z = c.zip();
        assert_eq!(z[14..18], crc32(b"<Types/>").to_le_bytes());
        let has = |s: &[u8]| z.windows(s.len()).any(|w| w == s);
        assert!(!has(b"!office") && has("á.xml".as_bytes()));
        assert_eq!(c.record("office"), Some("page 1 2\n"));
    }
}
