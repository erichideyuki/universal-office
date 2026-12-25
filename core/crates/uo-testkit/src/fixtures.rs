//! The committed fixture trees of `core/tests/fixtures/` and the corpus keys of the captures.
//!
//! Step 0 of the rust-only plan (`core/docs/rust-only-plan.md`) moved the trees the Rust tests read out of the TS
//! packages, which are going away, into `core/tests/fixtures/<tree>` (history kept by `git mv`). The captures were
//! written by the frozen TS over the old locations and key each input by its repository path there (the frozen
//! checkouts still have them there), so those paths stay the keys: [`path`] turns a key into the file of this
//! checkout, [`key`] a file of this checkout back into its key. Keys outside the moved trees are plain repository
//! paths.

use std::path::{Path, PathBuf};

/// The Word layout oracle: `<group>/<case>.docx` + `.word.json` (was `write/packages/docx-layout/test/oracle`).
pub const WORD_LAYOUT_ORACLE: &str = "core/tests/fixtures/word-layout-oracle";
/// The Write fixtures: `doc/*.doc` (+ the `.word.docx` Word wrote), `revisions/word.json` (was
/// `write/packages/docx-core/test/fixtures`).
pub const DOCX: &str = "core/tests/fixtures/docx";
/// The calc oracle bank: `<area>.cases.json` / `.excel.json` / `.known.json`, `implicit.f2.json`, `locale-*.json`
/// (was `sheet/packages/calc/test/oracle`).
pub const CALC_ORACLE: &str = "core/tests/fixtures/calc-oracle";
/// The Slides fixtures: `Chivo-regular.fntdata` (was `slides/packages/slides-core/test/fixtures`).
pub const SLIDES: &str = "core/tests/fixtures/slides";
/// The inputs of the 0.9 .NET tests that Rust captures key (`input/*.docx|pptx|xlsx`, two pictures of
/// `expected/doc/imagens`): kept when the C#-only port left the repository (rust-only plan Step 5; was `dotnet/tests/fixtures`).
pub const DOTNET: &str = "core/tests/fixtures/dotnet";
/// The converter's processing fixtures (`synthetic.docx`, `showcase.xlsx`, `reference.pptx`) that Rust captures key: kept when the
/// converter's TS readers left the repository (rust-only plan Step 4; were `converter/packages/<docs|sheets|slides>-processing/test/fixtures`).
pub const CONVERTER_DOCS: &str = "core/tests/fixtures/converter-docs";
pub const CONVERTER_SHEETS: &str = "core/tests/fixtures/converter-sheets";
pub const CONVERTER_SLIDES: &str = "core/tests/fixtures/converter-slides";

/// The pictures of the old Excel lab's results that `uo-image`'s capture keys (was `sheet/tools/excel-lab/results`).
pub const EXCEL_LAB: &str = "core/tests/fixtures/excel-lab-images";
/// The embedded workbooks of the old PowerPoint lab's results that `uo-opc`'s capture keys (was `slides/tools/ppt-lab/results`).
pub const PPT_LAB: &str = "core/tests/fixtures/ppt-lab-embeddings";

/// Every moved tree: (the key prefix = its old repository path, its directory under the repository root).
pub const MOVED: [(&str, &str); 10] = [
    ("write/packages/docx-layout/test/oracle", WORD_LAYOUT_ORACLE),
    ("write/packages/docx-core/test/fixtures", DOCX),
    ("sheet/packages/calc/test/oracle", CALC_ORACLE),
    ("slides/packages/slides-core/test/fixtures", SLIDES),
    ("dotnet/tests/fixtures", DOTNET),
    ("converter/packages/docs-processing/test/fixtures", CONVERTER_DOCS),
    ("converter/packages/sheets-processing/test/fixtures", CONVERTER_SHEETS),
    ("converter/packages/slides-processing/test/fixtures", CONVERTER_SLIDES),
    ("sheet/tools/excel-lab/results", EXCEL_LAB),
    ("slides/tools/ppt-lab/results", PPT_LAB),
];

/// `prefix` and the rest of `p` past it when `p` is `prefix` or `prefix/…`.
fn under<'a>(p: &'a str, prefix: &str) -> Option<&'a str> {
    let rest = p.strip_prefix(prefix)?;
    (rest.is_empty() || rest.starts_with('/')).then_some(rest)
}

/// The repository-relative path (`/` separators) of a capture key.
pub fn rel_path(key: &str) -> String {
    for (old, new) in MOVED {
        if let Some(rest) = under(key, old) {
            return format!("{new}{rest}");
        }
    }
    key.to_owned()
}

/// The file of this checkout that a capture key names (`root` = [`crate::repo_root`]).
pub fn path(root: &Path, key: &str) -> PathBuf {
    root.join(rel_path(key))
}

/// The capture key of a repository-relative path (`/` separators): the inverse of [`rel_path`].
pub fn key_of_rel(rel: &str) -> String {
    for (old, new) in MOVED {
        if let Some(rest) = under(rel, new) {
            return format!("{old}{rest}");
        }
    }
    rel.to_owned()
}

/// The capture key of a file under `root` (`root` = [`crate::repo_root`], the file as joined from it). A file outside `root`
/// keeps its own path as the key (it matches no capture, so the caller's lookup reports it).
pub fn key(root: &Path, file: &Path) -> String {
    let rel = file.strip_prefix(root).unwrap_or(file);
    key_of_rel(&rel.to_string_lossy().replace('\\', "/"))
}

/// A moved tree's directory in this checkout (`tree` = one of the constants above).
pub fn dir(manifest_dir: &str, tree: &str) -> PathBuf {
    crate::repo_root(manifest_dir).join(tree)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_round_trip_and_stop_at_segment_boundaries() {
        let k = "write/packages/docx-layout/test/oracle/emwidth/ew-emb.docx";
        assert_eq!(rel_path(k), "core/tests/fixtures/word-layout-oracle/emwidth/ew-emb.docx");
        assert_eq!(key_of_rel(&rel_path(k)), k);
        assert_eq!(rel_path("write/packages/docx-layout/test/oracle2/x"), "write/packages/docx-layout/test/oracle2/x");
        assert_eq!(rel_path("site/assets/samples/demo.docx"), "site/assets/samples/demo.docx");
        let root = Path::new("r");
        assert_eq!(key(root, &root.join(DOCX).join("doc/x.doc")), "write/packages/docx-core/test/fixtures/doc/x.doc");
        for (_, new) in MOVED {
            assert!(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..").join(new).is_dir(), "{new} is missing");
        }
    }
}
