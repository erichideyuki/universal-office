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

/// Every moved tree: (the key prefix = its old repository path, its directory under the repository root).
pub const MOVED: [(&str, &str); 4] = [
    ("write/packages/docx-layout/test/oracle", WORD_LAYOUT_ORACLE),
    ("write/packages/docx-core/test/fixtures", DOCX),
    ("sheet/packages/calc/test/oracle", CALC_ORACLE),
    ("slides/packages/slides-core/test/fixtures", SLIDES),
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
