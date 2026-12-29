//! The attribute values of an XML part, counted in one pass: which relationships it cites, whatever the attribute is called
//! (`r:embed`, `r:link`, `r:id`, `r:pict`, `o:relid`). One search of the part per relationship would be quadratic, and the
//! part comes from a file anybody wrote.

use std::collections::HashMap;

/// The values of the attributes of a part, and how many attributes have each.
#[derive(Debug, Default)]
pub struct Citations<'x> {
    values: HashMap<&'x str, usize>,
    /// a short value is written with character references: it may be any id
    escaped: bool,
}

impl<'x> Citations<'x> {
    #[must_use]
    pub fn read(xml: &'x str) -> Citations<'x> {
        let mut out = Citations::default();
        let mut rest = xml;
        while let Some(i) = rest.find('<') {
            rest = rest.get(i + 1..).unwrap_or("");
            // text the parser does not read as markup: a quote there opens nothing
            if let Some(end) = [("!--", "-->"), ("![CDATA[", "]]>")].iter().find(|(open, _)| rest.starts_with(open)).map(|(_, end)| *end) {
                rest = rest.find(end).and_then(|k| rest.get(k + end.len()..)).unwrap_or("");
                continue;
            }
            while let Some(k) = rest.find(['>', '"', '\'']) {
                let quote = rest.get(k..=k).unwrap_or(">");
                rest = rest.get(k + 1..).unwrap_or("");
                if quote == ">" {
                    break;
                }
                let Some(end) = rest.find(quote) else { return out };
                let value = rest.get(..end).unwrap_or("");
                out.escaped |= value.len() < 64 && value.contains("&#") && !value.contains(' ');
                *out.values.entry(value).or_insert(0) += 1;
                rest = rest.get(end + 1..).unwrap_or("");
            }
        }
        out
    }

    #[must_use]
    pub fn count(&self, id: &str) -> usize {
        self.values.get(id).copied().unwrap_or(0)
    }

    /// Whether the part may cite `id`.
    #[must_use]
    pub fn may_cite(&self, id: &str) -> bool {
        self.escaped || self.count(id) > 0
    }
}

#[cfg(test)]
mod tests {
    use super::Citations;

    #[test]
    fn counts_the_values_of_the_attributes_only() {
        let c = Citations::read(
            "<a x=\"rId1\" y='rId2'>say =\"rId3 <!-- z=\"rId4 --><b r:id = \"rId1\" t='a \"rId5\" b'/><![CDATA[<c d=\"rId6\">]]></a>",
        );
        assert_eq!([1, 2, 3, 4, 5, 6].map(|n| c.count(&format!("rId{n}"))), [2, 1, 0, 0, 0, 0]);
        assert!(!c.may_cite("rId3"));
    }

    #[test]
    fn an_escaped_value_may_be_any_id_and_a_long_text_is_not_one() {
        assert!(Citations::read("<a x=\"rId&#49;\"/>").may_cite("rId1"));
        assert!(!Citations::read("<a descr=\"two&#10;lines of text\"/>").may_cite("rId1"));
        assert!(!Citations::read("<a x=\"rId1").may_cite("rId1"));
    }
}
