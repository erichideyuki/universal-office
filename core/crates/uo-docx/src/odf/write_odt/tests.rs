use super::*;

#[test]
fn white_space_that_would_collapse_is_an_element() {
    let line = |parts: &[&str]| {
        let mut l = Line::new();
        parts.iter().for_each(|p| l.text(p));
        l.finish()
    };
    assert_eq!(line(&[" a  b", " ", " c "]), "<text:s/>a <text:s/>b <text:s/>c<text:s/>");
    assert_eq!(line(&["a\t<", "\n"]), "a<text:tab/>&lt;<text:line-break/>");
    assert_eq!(line(&["   "]), "<text:s text:c=\"3\"/>");
}
