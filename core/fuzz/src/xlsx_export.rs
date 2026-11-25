//! Fuzz target of the Sheet exporters (`uo-xlsx` feature `export`, record `core/docs/modules/uo-xlsx.md` "Export (as
//! built)", `xlsx_export`). Byte 0 picks the format (`% 7`), byte 1 how the rest is used, as `xlsx_read`: the package
//! itself (0) or one XML part (worksheet, shared strings, styles) inside a minimal valid package. The workbook is read
//! with the TS or the Excel rules (bit 7 of byte 1) and exported with a small grid cap; the PDF with a font built in
//! code. No panic; whatever comes out is bounded by the caps.

use std::sync::Arc;

use uo_opc::Package;
use uo_opc::package::{CaseFold, OpenOptions};
use uo_xlsx::book::Book;
use uo_xlsx::export::{self, CsvOptions, ExportLimits, ExportOptions, HtmlOptions, PdfFont, PdfOptions};
use uo_xlsx::rules::SheetRules;

use crate::xlsx_read::{limits, package};

fn font() -> Arc<[u8]> {
    static FONT: std::sync::OnceLock<Arc<[u8]>> = std::sync::OnceLock::new();
    FONT.get_or_init(|| Arc::from(crate::fonts::font_with(false, &[]))).clone()
}

pub fn xlsx_export(data: &[u8]) {
    let [format, mode, rest @ ..] = data else { return };
    let bytes = if mode % 4 == 0 { rest.to_vec() } else { package(mode % 4, rest) };
    let rules = if mode & 0x80 != 0 { SheetRules::ts_strict() } else { SheetRules::default() };
    let (pl, rl) = limits();
    let Ok(pkg) = Package::open_owned(bytes, &pl, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }) else { return };
    let Ok(mut book) = Book::from_package_with_rules(pkg, rl, rules) else { return };
    let base = ExportOptions { limits: ExportLimits { max_grid_cells: 1 << 18 }, ..ExportOptions::default() };
    let b = &mut book;
    let _ = match format % 7 {
        0 => export::to_csv(b, &CsvOptions { base, delimiter: Some(",".into()) }).map(|s| s.len()),
        1 => export::to_tsv(b, &base).map(|s| s.len()),
        2 => export::to_ods(b, &base).map(|v| v.len()),
        3 => export::to_xml2003(b, &base).map(|s| s.len()),
        4 => export::to_html(b, &HtmlOptions { base, full_document: true }).map(|s| s.len()),
        5 => export::to_markdown(b, &base).map(|s| s.len()),
        _ => {
            let fonts = vec![PdfFont { bytes: font(), bold: false, italic: false, name: None }];
            // bit 7 of the format byte: the converter's grid instead of Excel's print layout
            let pagination = if format & 0x80 != 0 { export::Pagination::Converter } else { export::Pagination::Excel };
            export::to_pdf(b, &PdfOptions { base, fonts, pagination, ..PdfOptions::default() }).map(|v| v.len())
        }
    };
}

/// Seeds: every `xlsx_read` seed under each format byte (the read seeds' first byte becomes the mode byte).
pub fn xlsx_export_seeds(x1: &std::path::Path) -> Vec<Vec<u8>> {
    let mut out = Vec::new();
    for s in crate::xlsx_read::xlsx_read_seeds(x1) {
        for f in 0u8..7 {
            let mut v = vec![f];
            v.extend_from_slice(&s);
            out.push(v);
        }
    }
    out
}
