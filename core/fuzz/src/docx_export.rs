//! Fuzz target of the Write exporters module (`uo-wasm` feature `docx-export`, `src/docx_export.rs`; record
//! `core/docs/modules/uo-bindings.md` "Converter on Rust (as built)"; `docx_export`): the safe entry the wasm exports wrap, as
//! `@universal-office/converter` drives it (`src/docx_export_engine.rs` compiled here over `uo_ffi::pipeline`). Byte 0 picks the format (`% 3`: Markdown, HTML, PDF) and the run flags (bits 2–5:
//! pictures left out, HTML fragment, PDF uncompressed, a title); the rest is a `.docx`, opened untrusted. The PDF gets one font
//! built in code (as `Liberation Sans`, the end of Word's chain) and only inputs up to 32 KiB (the layout and PDF of bigger ones are
//! `ffi_docx_to_pdf`'s, with its watchdog). Invariants beyond "no panic": the text formats are deterministic (the same handle
//! twice), a PDF starts with `%PDF-`, the statuses are the module's documented ones.

// the module's safe core, the same source file the wasm module compiles, over the same `pipeline.rs` (through uo-ffi)
use uo_ffi::pipeline;
#[path = "../../crates/uo-wasm/src/docx_export_engine.rs"]
#[allow(dead_code)]
mod engine;

use engine::{EXPORT_PDF, RUN_TITLE};

fn font() -> Vec<u8> {
    static FONT: std::sync::OnceLock<Vec<u8>> = std::sync::OnceLock::new();
    FONT.get_or_init(|| crate::fonts::font_with(false, &[])).clone()
}

pub fn docx_export(data: &[u8]) {
    let [sel, rest @ ..] = data else { return };
    let Ok(mut h) = engine::open(rest.to_vec(), 0) else { return };
    let format = u32::from(sel % 3);
    let flags = u32::from((sel >> 2) & 0x0f);
    let title = (flags & RUN_TITLE != 0).then_some("T <&> \"x\"");
    let _ = h.hyphenation_patterns();
    if format == EXPORT_PDF {
        if rest.len() > 32 << 10 {
            return;
        }
        assert_eq!(h.add_font(font(), 0, "Liberation Sans"), 0, "the font built in code is refused");
        match h.run(format, flags, title, 0.0, 0) {
            Ok(pdf) => assert!(pdf.starts_with(b"%PDF-"), "a PDF without its header"),
            Err((status, _)) => assert!([3, 5, 7, 12, 13].contains(&status), "undocumented status {status}"),
        }
        return;
    }
    let a = h.run(format, flags, title, 0.0, 0);
    let b = h.run(format, flags, title, 0.0, 0);
    assert_eq!(a, b, "the export is not deterministic");
    if let Err((status, _)) = a {
        assert!([7, 9].contains(&status), "undocumented status {status}");
    }
}

/// Seeds: the converter's fixture and the docx-core fixtures under each format byte.
pub fn docx_export_seeds(repo: &std::path::Path) -> Vec<Vec<u8>> {
    let mut files = vec![repo.join("converter/packages/converter/test/fixtures/synthetic.docx")];
    if let Ok(dir) = std::fs::read_dir(repo.join("core/tests/fixtures/docx")) {
        let mut more: Vec<_> =
            dir.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.extension().is_some_and(|x| x == "docx")).collect();
        more.sort();
        files.extend(more.into_iter().take(4));
    }
    let mut out = Vec::new();
    for f in files {
        if let Ok(b) = std::fs::read(&f) {
            for sel in [0u8, 1, 2, 4, 5, 9, 33, 34] {
                let mut v = vec![sel];
                v.extend_from_slice(&b);
                out.push(v);
            }
        }
    }
    out
}
