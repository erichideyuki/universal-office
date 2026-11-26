//! `pptx/markdown.ts` of the converter: `## Slide N — <title>` per slide, bullets (`-` per level, `N.` for automatic
//! numbering), GFM tables, pictures as data URIs or `[imagem]`, charts as `[gráfico]`, the speaker notes as a block quote.

use uo_dml_render::model::{Shape, Table, TextBody};
use uo_jsnum::text::trim;

use super::model::{Loaded, data_uri, paragraph_text, slide_title};
use super::{ExportError, Images, MarkdownOptions};
use crate::Deck;
use crate::export::html::{Counters, chart_xml, level_of};

/// `mdCell`: pipes escaped, line breaks as `<br>`, trimmed.
fn md_cell(text: &str) -> String {
    let escaped = text.replace('|', "\\|").replace("\r\n", "<br>").replace(['\r', '\n'], "<br>");
    trim(&escaped).to_owned()
}

/// `bodyToMarkdown`.
fn body_lines(tb: &TextBody) -> Result<Vec<String>, ExportError> {
    let mut lines = Vec::new();
    let mut counters = Counters::default();
    for p in &tb.paragraphs {
        let text = trim(&paragraph_text(p).replace('\n', " ")).to_owned();
        if text.is_empty() {
            continue;
        }
        let level = level_of(p);
        if p.bullet == Some(true) {
            counters.reset_below(level);
            let mut marker = "-".to_owned();
            if p.bu().bullet_auto_num.is_some() {
                marker = format!("{}.", counters.bump(level));
            }
            let indent = repeat_count(level)?;
            lines.push(format!("{}{marker} {text}", "  ".repeat(indent)));
        } else {
            lines.push(text);
        }
    }
    Ok(lines)
}

/// The count of `'  '.repeat(level)`: NaN repeats 0 times, a negative count throws (`RangeError`).
fn repeat_count(level: f64) -> Result<usize, ExportError> {
    if level.is_nan() {
        return Ok(0);
    }
    if level < 0.0 {
        return Err(ExportError::InvalidCount(level));
    }
    // a non-negative level is an integer of parseInt clamped to at most 8 by `Math.min`
    Ok((0..=8u8).find(|k| f64::from(*k) == level).map_or(0, usize::from))
}

/// `tableToMarkdown`: the first row is the header; merged and empty cells are empty fields.
fn table_lines(t: &Table) -> Vec<String> {
    if t.rows.is_empty() {
        return Vec::new();
    }
    let cols = if t.col_widths_emu.is_empty() { t.rows.iter().map(|r| r.cells.len()).max().unwrap_or(0) } else { t.col_widths_emu.len() };
    let row_line = |ri: usize| -> String {
        let mut fields: Vec<String> = Vec::with_capacity(cols);
        if let Some(row) = t.rows.get(ri) {
            for ci in 0..cols {
                let cell = row.cells.get(ci);
                match cell {
                    Some(c) if c.h_merge != Some(true) && c.v_merge != Some(true) => match c.tx_body.as_deref() {
                        Some(tb) => fields.push(md_cell(&tb.paragraphs.iter().map(paragraph_text).collect::<Vec<_>>().join(" "))),
                        None => fields.push(String::new()),
                    },
                    _ => fields.push(String::new()),
                }
            }
        }
        format!("| {} |", fields.join(" | "))
    };
    let mut out = vec![row_line(0), format!("| {} |", vec!["---"; cols].join(" | "))];
    for ri in 1..t.rows.len() {
        out.push(row_line(ri));
    }
    out
}

fn shape_block(deck: &Deck, sh: &Shape, options: &MarkdownOptions) -> Result<Option<String>, ExportError> {
    if let Some(t) = sh.x().table.as_deref() {
        let lines = table_lines(t);
        return Ok((!lines.is_empty()).then(|| lines.join("\n")));
    }
    if let Some(img) = sh.paint().image.as_deref() {
        return Ok(Some(if options.images == Images::Data { format!("![]({})", data_uri(deck, img)) } else { "[imagem]".to_owned() }));
    }
    if chart_xml(deck, sh) {
        return Ok(Some("[gráfico]".to_owned()));
    }
    if let Some(tb) = sh.tx_body.as_deref() {
        let lines = body_lines(tb)?;
        return Ok((!lines.is_empty()).then(|| lines.join("\n")));
    }
    Ok(None)
}

/// `pptxToMarkdown`.
pub(super) fn write(deck: &Deck, loaded: &Loaded, options: &MarkdownOptions) -> Result<String, ExportError> {
    let mut slides = Vec::with_capacity(loaded.slides.len());
    for (n, ds) in loaded.slides.iter().enumerate() {
        let title = slide_title(&ds.slide);
        let mut blocks = vec![match &title {
            Some((text, _)) => format!("## Slide {} — {text}", n + 1),
            None => format!("## Slide {}", n + 1),
        }];
        for (i, sh) in ds.slide.shapes.iter().enumerate() {
            if title.as_ref().is_some_and(|(_, ti)| *ti == i) {
                continue;
            }
            if let Some(b) = shape_block(deck, sh, options)? {
                blocks.push(b);
            }
        }
        if !ds.notes.is_empty() {
            let quoted: Vec<String> =
                ds.notes.iter().map(|l| l.split('\n').map(|s| format!("> {s}")).collect::<Vec<_>>().join("\n")).collect();
            blocks.push(quoted.join("\n>\n"));
        }
        slides.push(blocks.join("\n\n"));
    }
    Ok(slides.join("\n\n") + "\n")
}
