//! Office files into the corpus and back.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_testkit::corpus::{Case, Part};

use crate::office;

/// The zip formats and the binary ones.
const ZIP: [&str; 9] = ["docx", "docm", "dotx", "pptx", "xlsx", "xlsm", "odt", "ods", "odp"];
const RAW: [&str; 3] = ["doc", "xls", "ppt"];

/// Whether [`read`] takes the file.
#[must_use]
pub fn is_document(path: &Path) -> bool {
    ext(path).is_some_and(|e| ZIP.contains(&e.as_str()) || RAW.contains(&e.as_str()))
}

fn ext(path: &Path) -> Option<String> {
    path.extension().map(|e| e.to_string_lossy().to_lowercase())
}

/// A font the document embeds: a font file is never written as text (CLAUDE.md, "Proprietary fonts").
fn is_font(name: &str) -> bool {
    let n = name.to_lowercase();
    [".odttf", ".fntdata", ".ttf", ".otf", ".ttc", ".woff", ".woff2"].iter().any(|x| n.ends_with(x))
}

/// The document of a file, named after it, with the `<name>.word.json` next to it as its `!office` record.
pub fn read(path: &Path) -> Result<Case, String> {
    let at = |e: String| format!("{}: {e}", path.display());
    let bytes = std::fs::read(path).map_err(|e| at(e.to_string()))?;
    let ext = ext(path).unwrap_or_default();
    let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let mut case = Case { name, props: Vec::new(), parts: Vec::new() };
    if ext != "docx" {
        case.set_prop("ext", Some(&ext));
    }
    if RAW.contains(&ext.as_str()) {
        case.parts.push(Part { name: DEFLATED.into(), data: Arc::from(uo_opc::flate::deflate_raw(&bytes, 9)), file: None });
        case.set_record("office", crate::files::answer(path, &ext).map_err(at)?);
    } else {
        let pkg = uo_opc::Package::open_owned(bytes, &Default::default(), &Default::default()).map_err(|e| at(e.to_string()))?;
        for part in pkg.part_names() {
            if is_font(part) {
                return Err(at(format!("embeds the font {part}: keep it as a file of the corpus")));
            }
            let data = pkg.require(part).map_err(|e| at(e.to_string()))?;
            let data = if part == "xl/workbook.xml" { without_folder(data) } else { data.to_vec() };
            case.parts.push(Part { name: part.to_owned(), data: Arc::from(data), file: None });
        }
    }
    let json = path.with_extension("word.json");
    if json.exists() {
        let text = std::fs::read_to_string(&json).map_err(|e| at(e.to_string()))?;
        case.set_record("office", Some(office::from_json(&text).map_err(at)?));
    }
    // a record already in its text form (`tools/conformance/pptx-extract.py`)
    if let Ok(text) = std::fs::read_to_string(path.with_extension("office")) {
        case.set_record("office", Some(text));
    }
    if case.name.starts_with("mk-") {
        case.set_prop("revisions", Some("all"));
    }
    match local_path(&case).map_err(at)? {
        Some(p) => Err(at(format!("{p}: a folder of this machine, and the repository is public"))),
        None => Ok(case),
    }
}

/// The workbook without the folder Excel saved it in (`x15ac:absPath`).
fn without_folder(xml: &[u8]) -> Vec<u8> {
    let Ok(text) = std::str::from_utf8(xml) else { return xml.to_vec() };
    let neutral = || {
        let start = text.find("<x15ac:absPath url=\"")? + "<x15ac:absPath url=\"".len();
        let end = start + text.get(start..)?.find('"')?;
        Some(format!("{}C:\\docs\\{}", text.get(..start)?, text.get(end..)?))
    };
    neutral().map_or_else(|| xml.to_vec(), String::into_bytes)
}

/// A folder of the machine that made the document (`C:\Users\…`, `D:\Projects\…`), in any part, record or property.
pub fn local_path(case: &Case) -> Result<Option<String>, String> {
    let props = case.props.iter().map(|(k, v)| (k.clone(), v.clone().into_bytes()));
    let raw = case.part(DEFLATED).map(|_| bytes(case).map(|b| (DEFLATED.to_owned(), b))).transpose()?;
    let parts = case.parts.iter().map(|p| (p.name.clone(), p.data.to_vec()));
    Ok(props.chain(raw).chain(parts).find_map(|(name, data)| {
        // UTF-16 text reads the same without its zeros
        let narrow: Vec<u8> = data.iter().copied().filter(|b| *b != 0).collect();
        let low = narrow.to_ascii_lowercase();
        ["\\users\\", "\\projects\\", "/users/", "/home/"].iter().find_map(|dir| {
            let at = low
                .windows(dir.len())
                .enumerate()
                .position(|(i, w)| w == dir.as_bytes() && (dir.starts_with('/') || i.checked_sub(1).is_some_and(|b| low[b] == b':')))?;
            Some(format!("{name}: {}", String::from_utf8_lossy(&narrow[at.saturating_sub(2)..(at + 40).min(narrow.len())])))
        })
    }))
}

/// The bytes of a binary document, deflated: a compound file is mostly empty sectors.
const DEFLATED: &str = "!raw.deflate";

/// The Office file a document stands for.
pub fn bytes(case: &Case) -> Result<Vec<u8>, String> {
    match case.part(DEFLATED) {
        Some(raw) => uo_opc::flate::inflate_raw(raw, None, 1 << 28).map_err(|e| format!("{DEFLATED}: {e}")),
        None => Ok(case.zip()),
    }
}

/// Writes a document as the Office file it stands for.
pub fn unpack(case: &Case, dir: &Path) -> Result<PathBuf, String> {
    let path = dir.join(format!("{}.{}", case.name, case.prop("ext").unwrap_or("docx")));
    let file = bytes(case)?;
    std::fs::create_dir_all(dir).and_then(|()| std::fs::write(&path, file)).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(path)
}
