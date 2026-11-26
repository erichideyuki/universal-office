//! What the shell of `<universal-sheet>` keeps of a sheet besides its cells and geometry (the TS `SheetView` maps the
//! hit tests and the hover read: merges, comments, hyperlinks, list validations, panes, grid lines) and the workbook's Normal
//! font: read from the model by the viewer and the editor modules alike (record `uo-xlsx.md` "Sheet without the TS mirror").

/// A hyperlink of a sheet (the model's `<hyperlink>` with its resolved target).
#[derive(Clone, Debug, PartialEq)]
pub struct LinkFact {
    /// `ref` (a cell or a range).
    pub r#ref: String,
    /// External target.
    pub target: Option<String>,
    /// `location`.
    pub location: Option<String>,
}

/// What the shell keeps of a sheet besides the geometry (`SheetView` of the TS minus the cells).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct SheetFacts {
    /// A chart sheet.
    pub chartsheet: bool,
    /// `rightToLeft`.
    pub right_to_left: bool,
    /// Grid lines shown.
    pub gridlines: bool,
    /// Frozen columns and rows.
    pub frozen: (u32, u32),
    /// `mergedAreas` as `(top-left, range)`.
    pub merges: Vec<(String, String)>,
    /// Comments: `(ref, author, text)`.
    pub comments: Vec<(String, Option<String>, String)>,
    /// Hyperlinks.
    pub links: Vec<LinkFact>,
    /// List validations (`sqref` items).
    pub list_validations: Vec<String>,
}

impl SheetFacts {
    /// The facts of workbook sheet `si` of a book (frozen panes from its grid when it has one).
    #[must_use]
    pub fn of(book: &crate::book::Book, si: usize, frozen: (u32, u32)) -> SheetFacts {
        let Some(ws) = book.sheets.get(si).and_then(Option::as_ref) else { return SheetFacts::default() };
        SheetFacts {
            chartsheet: ws.chartsheet.is_some(),
            right_to_left: ws.right_to_left,
            gridlines: !ws.show_grid_lines_off,
            frozen,
            merges: ws.merged_areas.clone(),
            comments: ws.comments.iter().map(|c| (c.r#ref.clone(), c.author.clone(), c.text.clone())).collect(),
            links: ws
                .hyperlinks
                .iter()
                .map(|l| LinkFact { r#ref: l.r#ref.clone(), target: l.target.clone(), location: l.location.clone() })
                .collect(),
            list_validations: ws.list_validations.clone(),
        }
    }
}

/// The Normal font of a workbook (style font 0): `(name ?? 'Calibri', size ?? 11)`.
#[must_use]
pub fn normal_font(book: &crate::book::Book) -> (String, f64) {
    let f = book.styles.fonts.first();
    (f.and_then(|f| f.name.clone()).unwrap_or_else(|| "Calibri".to_owned()), f.and_then(|f| f.size).unwrap_or(11.0))
}
