//! Fuzz target of the Slides text exporters (`uo-pptx` feature `export`, record `core/docs/modules/uo-pptx.md` "Exporters
//! (Markdown, HTML; as built)", `pptx_export`). Byte 0 picks the format and the options: bit 0 HTML (else Markdown), bit 1
//! pictures as data URIs, bit 2 a whole HTML document, bit 3 the TS rules; the rest is a `.pptx` read with small limits.
//! Invariants beyond "no panic": the same deck exported twice gives the same text, a Markdown export ends with `\n`, an HTML
//! fragment has one `<section` per exported slide at most as many as the presentation lists.

use uo_pptx::export::{HtmlOptions, Images, MarkdownOptions, html, markdown};
use uo_pptx::{Deck, Limits};

fn limits() -> Limits {
    Limits {
        max_slides: 64,
        max_shapes_per_slide: 2_000,
        max_group_depth: 24,
        max_table_cells: 10_000,
        max_xml_cache_bytes: 8 << 20,
        max_cached_slides: 4,
        ..Limits::default()
    }
}

const OPC: uo_opc::Limits = uo_opc::Limits {
    max_xml_part_bytes: 4 << 20,
    max_binary_part_bytes: 8 << 20,
    max_total_bytes: 32 << 20,
    max_entries: 512,
    max_xml_depth: 256,
    max_xml_elements: 400_000,
};

fn run(data: &[u8], sel: u8) -> Option<(String, usize)> {
    let mut deck = Deck::open_with(data, limits(), &OPC).ok()?;
    if sel & 8 != 0 {
        deck.set_rules(uo_dml_render::SlidesRules::ts_strict());
    }
    let listed = deck.presentation().ok()?.slides.len();
    let images = if sel & 2 != 0 { Images::Data } else { Images::Omit };
    let out = if sel & 1 != 0 {
        html(&mut deck, &HtmlOptions { images, full_document: sel & 4 != 0 })
    } else {
        markdown(&mut deck, &MarkdownOptions { images })
    };
    out.ok().map(|t| (t, listed))
}

pub fn pptx_export(data: &[u8]) {
    let [sel, rest @ ..] = data else { return };
    let first = run(rest, *sel);
    let again = run(rest, *sel);
    assert_eq!(first.as_ref().map(|(t, _)| t), again.as_ref().map(|(t, _)| t), "the export is not deterministic");
    if let Some((text, listed)) = first {
        if sel & 1 == 0 {
            assert!(text.ends_with('\n'), "a Markdown export ends with a line feed");
        } else if sel & 4 == 0 {
            assert!(text.matches("<section class=\"slide\"").count() <= listed, "more sections than slides");
        }
    }
}

/// Seeds: the smallest generated decks under each selector.
pub fn pptx_export_seeds(repo: &std::path::Path) -> Vec<Vec<u8>> {
    let dir = repo.join("core/crates/uo-pptx/tests/captures/decks");
    let mut out = Vec::new();
    for (g, n) in [("b1a", "0003"), ("c1d", "0000"), ("b6a", "0000")] {
        if let Ok(b) = std::fs::read(dir.join(g).join(format!("{n}.pptx"))) {
            for sel in [0u8, 1, 2, 3, 7, 8, 9, 15] {
                let mut v = vec![sel];
                v.extend_from_slice(&b);
                out.push(v);
            }
        }
    }
    out
}
