//! The type of a picture by its first bytes: a file name says what its owner typed, not what the file holds.

/// A picture format a document can meet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ImageKind {
    Png,
    Jpeg,
    Gif,
    Bmp,
    Tiff,
    /// Office stores none (Word converts it to PNG on insert, measured) and no decoder here reads it
    Webp,
    Emf,
    /// with the placeable header
    Wmf,
}

impl ImageKind {
    /// The extension of its media part, as Office names it.
    #[must_use]
    pub fn ext(self) -> &'static str {
        match self {
            ImageKind::Png => "png",
            ImageKind::Jpeg => "jpeg",
            ImageKind::Gif => "gif",
            ImageKind::Bmp => "bmp",
            ImageKind::Tiff => "tiff",
            ImageKind::Webp => "webp",
            ImageKind::Emf => "emf",
            ImageKind::Wmf => "wmf",
        }
    }

    /// The type its part is declared with.
    #[must_use]
    pub fn mime(self) -> &'static str {
        match self {
            ImageKind::Png => "image/png",
            ImageKind::Jpeg => "image/jpeg",
            ImageKind::Gif => "image/gif",
            ImageKind::Bmp => "image/bmp",
            ImageKind::Tiff => "image/tiff",
            ImageKind::Webp => "image/webp",
            ImageKind::Emf => "image/x-emf",
            ImageKind::Wmf => "image/x-wmf",
        }
    }
}

/// The extension a new picture is saved with: by its bytes, whatever the shell says (a browser takes the type of a file from
/// its name, so a JPEG saved as `.png` came in as one). `ext` stays when it names the type of the bytes (`jpg` and `jpeg`)
/// or when no signature matches (SVG).
#[must_use]
pub fn picture_ext<'a>(data: &[u8], ext: &'a str) -> &'a str {
    match image_kind(data).map(ImageKind::ext) {
        Some(k) if !k.eq_ignore_ascii_case(ext) && !(k == "jpeg" && ext.eq_ignore_ascii_case("jpg")) => k,
        _ => ext,
    }
}

/// The kind of `b`, `None` when no signature matches (SVG, a WMF without its header, anything else).
#[must_use]
pub fn image_kind(b: &[u8]) -> Option<ImageKind> {
    let has = |at: usize, sig: &[u8]| b.get(at..).is_some_and(|t| t.starts_with(sig));
    Some(match b {
        _ if has(0, b"\x89PNG") => ImageKind::Png,
        _ if has(0, b"\xff\xd8\xff") => ImageKind::Jpeg,
        _ if has(0, b"GIF8") => ImageKind::Gif,
        _ if has(0, b"RIFF") && has(8, b"WEBP") => ImageKind::Webp,
        _ if has(0, b"II*\0") || has(0, b"MM\0*") => ImageKind::Tiff,
        _ if has(0, b"\x01\0\0\0") && has(40, b" EMF") => ImageKind::Emf,
        _ if has(0, b"\xd7\xcd\xc6\x9a") => ImageKind::Wmf,
        // two letters are a weak mark: the reserved words of the file header are zero too
        _ if has(0, b"BM") && has(6, b"\0\0\0\0") => ImageKind::Bmp,
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kinds_by_signature() {
        let emf = [&[1u8, 0, 0, 0][..], &[0; 36], b" EMF"].concat();
        let cases: [(&[u8], Option<ImageKind>); 14] = [
            (b"\x89PNG\r\n\x1a\n", Some(ImageKind::Png)),
            (b"\xff\xd8\xff\xe0", Some(ImageKind::Jpeg)),
            (b"GIF89a", Some(ImageKind::Gif)),
            (b"RIFF\x10\0\0\0WEBPVP8 ", Some(ImageKind::Webp)),
            (b"RIFF\x10\0\0\0WAVEfmt ", None),
            (b"II*\0", Some(ImageKind::Tiff)),
            (b"MM\0*", Some(ImageKind::Tiff)),
            (&emf, Some(ImageKind::Emf)),
            (b"\xd7\xcd\xc6\x9a", Some(ImageKind::Wmf)),
            (b"BM\x36\0\0\0\0\0\0\0", Some(ImageKind::Bmp)),
            (b"BMW is a car maker", None),
            (b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>", None),
            (b"\x89", None),
            (b"", None),
        ];
        for (b, want) in cases {
            assert_eq!(image_kind(b), want, "{b:?}");
        }
    }

    #[test]
    fn the_extension_is_the_one_of_the_bytes() {
        let jpeg = b"\xff\xd8\xff\xe0";
        for (data, given, want) in [
            (&jpeg[..], "png", "jpeg"),
            (jpeg, "jpg", "jpg"),
            (jpeg, "JPEG", "JPEG"),
            (jpeg, "jfif", "jpeg"),
            (b"RIFF\x10\0\0\0WEBPVP8 ", "png", "webp"),
            (b"<svg/>", "svg", "svg"),
        ] {
            assert_eq!(picture_ext(data, given), want);
        }
    }
}
