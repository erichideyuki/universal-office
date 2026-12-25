//! The conformance suite: every document of `core/tests/corpus/` through the engine, compared with what Office made of it.
//!
//! The documents and Office's answers are text (`uo_testkit::corpus`), so a run needs neither Office nor files on disk
//! and is the same on a developer's machine and on GitHub. See `core/tests/corpus/README.md`.
//!
//! An [`Outcome`] is a list of distances from Office (nothing = equal). The distances already known are in
//! `expected.tsv`; the suite fails when one grows or a new one appears, and never because the engine got closer.

// test harness: a malformed corpus stops the run with a message
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

pub mod baseline;
pub mod calc;
pub mod files;
pub mod office;
pub mod pack;
pub mod playback;
pub mod run;
pub mod sheet;
pub mod slides;
pub mod word;

use std::path::PathBuf;

/// The repository.
#[must_use]
pub fn repo() -> PathBuf {
    uo_testkit::repo_root(env!("CARGO_MANIFEST_DIR"))
}

/// The corpus directory.
#[must_use]
pub fn corpus() -> PathBuf {
    repo().join(uo_testkit::corpus::DIR)
}

/// How far a document is from Office.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Outcome {
    /// what differs and by how much; every number is a distance (0 = equal, larger = worse)
    pub off: Vec<(String, f64)>,
    /// the first difference, for the reader
    pub note: String,
    /// part of Office's answer was not compared (each area documents what): an equal document is then counted apart
    pub in_part: bool,
}

thread_local! {
    static DUMP: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Whether the document this thread compares is printed in full: every difference and, where an area has them, both sides.
/// `UO_CONF_DUMP=<name>`, or `all` (or `1`) for every one of the run.
#[must_use]
pub fn dump() -> bool {
    DUMP.get()
}

/// The thread begins with the document `name` ([`dump`]).
pub(crate) fn begin(name: &str) {
    DUMP.set(std::env::var("UO_CONF_DUMP").is_ok_and(|n| n == name || n == "all" || n == "1"));
}

impl Outcome {
    /// Records a distance, unless it is 0 (rounded to 0.01).
    pub fn add(&mut self, key: impl Into<String>, by: f64) {
        let by = uo_jsnum::math::round(by * 100.0) / 100.0;
        if by != 0.0 {
            self.off.push((key.into(), by));
        }
    }

    /// Keeps the first difference (`UO_CONF_DUMP`: prints each one).
    pub fn note(&mut self, text: impl FnOnce() -> String) {
        if dump() {
            println!("{}", text());
        } else if self.note.is_empty() {
            self.note = text();
        }
    }

    #[must_use]
    pub fn equal(&self) -> bool {
        self.off.is_empty()
    }
}
