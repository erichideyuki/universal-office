//! The whole corpus against Office (`core/tests/corpus/README.md`). `cargo conformance` runs the same with filters.

#[test]
fn no_document_is_further_from_office_than_expected() {
    if cfg!(debug_assertions) {
        println!("SKIPPED: a debug build takes minutes; cargo test -p uo-conformance --profile conformance");
        return;
    }
    let report = uo_conformance::run::run(&Default::default()).unwrap();
    assert!(report.passed(), "\n{report}");
    println!("{report}");
}

/// The repository is public: no document says where on whose machine it was made.
#[test]
fn no_document_has_a_folder_of_the_machine_that_made_it() {
    let dir = uo_conformance::corpus();
    let lib = uo_testkit::corpus::Library::open(&dir).unwrap();
    let mut found = Vec::new();
    for (area, file) in uo_conformance::run::groups(&dir).unwrap() {
        for case in uo_testkit::corpus::load(&file, &lib).unwrap() {
            if let Some(p) = uo_conformance::pack::local_path(&case).unwrap() {
                found.push(format!("{area}/{}/{}: {p}", file.file_stem().unwrap().display(), case.name));
            }
        }
    }
    assert!(found.is_empty(), "{}", found.join("\n"));
}
