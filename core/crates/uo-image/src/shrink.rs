//! The pictures of a saved file at the resolution they are shown with (0.12.1), as Word and Excel do when they save.
//!
//! One rule for every app, over the BYTES of a saved package: [`pictures_to_shrink`] says which pictures have more pixels than
//! their place needs and how many are enough, the host resamples them with its own codecs (the browser's: no pixel crosses the
//! wasm boundary), and [`with_pictures`] puts them in the package. The editing session is never touched: enlarging the picture
//! after a save, or undoing, still has the original.
//!
//! Measured (Word and Excel 16.0.20625, 220 ppi, record `core/docs/modules/uo-image.md` "Pictures at save"):
//! - each axis goes down to the displayed size at 220 ppi, never up; the crop stays, the cropped part included;
//! - a picture near that size stays as it is ([`SLACK`]);
//! - GIF (animated or not) and indexed PNG are never touched; a photo in PNG or BMP becomes JPEG, transparency stays PNG;
//! - only the pictures of the body: headers, notes and shape fills keep theirs. PowerPoint shrinks none, so `ppt/` is not read.

use std::collections::{HashMap, HashSet};

use uo_opc::content_types::{ContentTypes, add_default, remove_overrides_of_part};
use uo_opc::package::Package;
use uo_opc::rels::{Relationship, parse_rels, rels_part_for, set_rel_target, source_part_of};
use uo_opc::xml::ParseOptions;
use uo_opc::xml::raw::Insert;
use uo_opc::{Limits, Result};

use uo_jsnum::math::{max, min, round};

use crate::cited::Citations;
use crate::{ImageKind, image_kind, image_pixel_size};

/// The resolution of a document that does not say another.
pub const DEFAULT_PPI: f64 = 220.0;
/// A picture is shrunk when it has more than this many times the pixels it needs (Word keeps 1.405 and shrinks 1.423).
const SLACK: f64 = std::f64::consts::SQRT_2;
/// Above this the host's decoder is not asked: 400 MB of pixels.
const MAX_PIXELS: f64 = 100_000_000.0;
/// The bytes of all the pictures of one plan: the host holds them beside the file. The rest stay as they are.
const MAX_BYTES: usize = 200 << 20;
const EMU_PER_INCH: f64 = 914_400.0;
const CONTENT_TYPES: &str = "[Content_Types].xml";
const SETTINGS: &str = "word/settings.xml";

/// The parts whose pictures are shrunk.
const PLACES: [Place; 2] = [Place { part: "word/document.xml", pic: "pic:pic" }, Place { part: "xl/drawings/drawing", pic: "xdr:pic" }];
/// What opens and closes a group.
const GROUPS: [(&str, &str); 3] = [("<wpg:wgp", "</wpg:wgp"), ("<wpc:wpc", "</wpc:wpc"), ("<xdr:grpSp>", "</xdr:grpSp>")];

struct Place {
    /// how the names of its parts begin
    part: &'static str,
    pic: &'static str,
}

/// A picture with more pixels than its place needs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PictureToShrink<'a> {
    pub part: String,
    /// the pixels that are enough (the host takes the smaller of this and the picture's own, by axis)
    pub width: u32,
    pub height: u32,
    pub data: &'a [u8],
}

/// The orientation of a JPEG in its EXIF (1: none).
fn exif_orientation(b: &[u8]) -> u16 {
    let be = |at: usize| b.get(at..at + 2)?.try_into().ok().map(u16::from_be_bytes);
    let mut at = 2;
    while b.get(at) == Some(&0xff) {
        let (Some(marker), Some(len)) = (b.get(at + 1), be(at + 2)) else { return 1 };
        if matches!(marker, 0xda | 0xd9) || len < 2 {
            return 1;
        }
        let segment = b.get(at + 4..at + 2 + usize::from(len)).unwrap_or(&[]);
        if let (0xe1, Some(tiff)) = (marker, segment.strip_prefix(b"Exif\0\0")) {
            return tiff_orientation(tiff).unwrap_or(1);
        }
        at += 2 + usize::from(len);
    }
    1
}

/// Tag 0x112 of the first directory.
fn tiff_orientation(t: &[u8]) -> Option<u16> {
    let little = t.starts_with(b"II");
    let u16_at = |at: usize| {
        let v: [u8; 2] = t.get(at..at.checked_add(2)?)?.try_into().ok()?;
        Some(if little { u16::from_le_bytes(v) } else { u16::from_be_bytes(v) })
    };
    let v: [u8; 4] = t.get(4..8)?.try_into().ok()?;
    let dir = usize::try_from(if little { u32::from_le_bytes(v) } else { u32::from_be_bytes(v) }).ok()?;
    let n = usize::from(u16_at(dir)?);
    (0..n).map(|i| dir.saturating_add(2 + 12 * i)).find(|e| u16_at(*e) == Some(0x112)).and_then(|e| u16_at(e.checked_add(8)?))
}

/// Whether the host may resample `data`: an animation, and an image of few colours, would lose what they are.
#[must_use]
pub fn can_shrink(data: &[u8]) -> bool {
    match image_kind(data) {
        Some(ImageKind::Jpeg | ImageKind::Bmp) => true,
        // the colour type of IHDR: 3 is indexed
        Some(ImageKind::Png) => data.get(25).is_some_and(|c| *c != 3),
        _ => false,
    }
}

/// The attributes of the first `<name …>` tag of `xml` from `from` (by byte search: the writer's and Office's own prefixes).
fn tag<'x>(xml: &'x str, name: &str, from: usize) -> Option<(usize, &'x str)> {
    let open = format!("<{name}");
    let mut at = from;
    loop {
        let i = xml.get(at..)?.find(&open)? + at;
        let rest = xml.get(i + open.len()..)?;
        if rest.starts_with([' ', '/', '>', '\r', '\n', '\t']) {
            return Some((i, rest.get(..rest.find('>')?)?));
        }
        at = i + open.len();
    }
}

fn attr<'x>(tag: &'x str, name: &str) -> Option<&'x str> {
    for q in ['"', '\''] {
        if let Some(i) = tag.find(&format!(" {name}={q}")) {
            let v = tag.get(i + name.len() + 3..)?;
            return v.get(..v.find(q)?);
        }
    }
    None
}

fn number(tag: &str, name: &str) -> f64 {
    attr(tag, name).and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite()).unwrap_or(0.0)
}

/// Where a picture is shown.
#[derive(Debug, Clone, Copy, Default)]
struct Shown {
    /// EMU, the cropped part included: the largest of its places
    w: f64,
    h: f64,
    times: usize,
    turned: bool,
}

/// The displayed size of a whole picture (its cropped part included) in EMU, by relationship id, and how many pictures show it.
fn shown(xml: &str, place: &Place) -> HashMap<String, Shown> {
    let mut out: HashMap<String, Shown> = HashMap::new();
    let close = format!("</{}>", place.pic);
    let mut from = 0;
    let mut depth = 0usize;
    while let Some((start, _)) = tag(xml, place.pic, from) {
        let Some(len) = xml.get(start..).and_then(|x| x.find(&close)) else { break };
        let end = start + len;
        // a group scales its children, so their size says nothing here (a text box of a group may have a drawing of its own)
        let before = xml.get(from..start).unwrap_or("");
        for (open, close) in GROUPS {
            depth += before.matches(open).count();
            depth = depth.saturating_sub(before.matches(close).count());
        }
        let grouped = depth > 0;
        from = end + close.len();
        let Some(body) = xml.get(start..end) else { break };
        let Some(id) = tag(body, "a:blip", 0).and_then(|(_, t)| attr(t, "r:embed")) else { continue };
        let mut ext = (0.0, 0.0);
        let mut at = 0;
        while let Some((i, t)) = tag(body, "a:ext", at) {
            if attr(t, "cx").is_some() {
                ext = (number(t, "cx"), number(t, "cy"));
                break;
            }
            at = i + 1;
        }
        if grouped || !(ext.0 > 0.0 && ext.1 > 0.0) {
            continue;
        }
        let crop = tag(body, "a:srcRect", 0).map_or("", |(_, t)| t);
        let seen = |a: &str, b: &str| 1.0 - (max(0.0, number(crop, a)) + max(0.0, number(crop, b))) / 100_000.0;
        let (sx, sy) = (seen("l", "r"), seen("t", "b"));
        if !(sx > 0.0 && sy > 0.0) {
            continue;
        }
        let turned = tag(body, "a:xfrm", 0).is_some_and(|(_, t)| number(t, "rot") != 0.0);
        let e = out.entry(id.to_owned()).or_default();
        *e = Shown { w: max(e.w, ext.0 / sx), h: max(e.h, ext.1 / sy), times: e.times + 1, turned: e.turned || turned };
    }
    out
}

/// The resolution a document asks for; `None` when it asks to keep its pictures ("Do not compress images in file", "High
/// fidelity").
fn document_ppi(pkg: &Package, ppi: f64) -> Result<Option<f64>> {
    let Some(xml) = pkg.part_text(SETTINGS)? else { return Ok(Some(ppi)) };
    if let Some((_, t)) = tag(&xml, "w:doNotAutoCompressPictures", 0)
        && !matches!(attr(t, "w:val"), Some("0" | "false" | "off"))
    {
        return Ok(None);
    }
    let Some((_, t)) = tag(&xml, "w14:defaultImageDpi", 0) else { return Ok(Some(ppi)) };
    Ok(match number(t, "w14:val") {
        v if v >= 32_767.0 => None,
        v if v >= 72.0 => Some(v),
        _ => Some(ppi),
    })
}

fn relationships(pkg: &Package, part: &str) -> Result<Vec<Relationship>> {
    match pkg.part_text(&rels_part_for(part))? {
        Some(text) => parse_rels(&text, &ParseOptions::LENIENT, &Limits::DEFAULT),
        None => Ok(Vec::new()),
    }
}

/// The pictures of a saved package with more pixels than `ppi` needs where they are shown (see the module). A picture that is
/// also used in another way (a header, a fill, a group) is not one of them.
pub fn pictures_to_shrink(pkg: &Package, ppi: f64) -> Result<Vec<PictureToShrink<'_>>> {
    let mut out = Vec::new();
    if !pkg.part_names().any(|p| p.contains("/media/")) {
        return Ok(out);
    }
    let Some(ppi) = document_ppi(pkg, ppi)?.filter(|p| p.is_finite() && *p > 0.0) else { return Ok(out) };
    let mut sizes: HashMap<&str, Shown> = HashMap::new();
    let mut keep: HashSet<&str> = HashSet::new();
    let sources: Vec<String> = pkg.part_names().filter_map(source_part_of).collect();
    for source in &sources {
        let rels = relationships(pkg, source)?;
        let place = PLACES.iter().find(|p| source.starts_with(p.part));
        let xml = if place.is_some() { pkg.part_text(source)? } else { None };
        let pics = match (place, xml.as_deref()) {
            (Some(p), Some(x)) => shown(x, p),
            _ => HashMap::new(),
        };
        let cited = xml.as_deref().map(Citations::read).unwrap_or_default();
        // an id used twice: which picture it is depends on the reader
        let mut ids = HashSet::new();
        let ambiguous = !rels.iter().all(|r| ids.insert(r.id.as_str()));
        for r in rels.iter().filter(|r| !r.external) {
            let Some(target) = pkg.resolve_target(source, &r.target).filter(|t| t.contains("/media/")) else { continue };
            match pics.get(&r.id) {
                Some(p) if !ambiguous && r.type_.ends_with("/image") && cited.count(&r.id) == p.times => {
                    let e = sizes.entry(target).or_default();
                    *e = Shown { w: max(e.w, p.w), h: max(e.h, p.h), times: e.times + p.times, turned: e.turned || p.turned };
                }
                _ => {
                    keep.insert(target);
                }
            }
        }
    }
    let px = |emu: f64| min(1e9, max(1.0, round(emu / EMU_PER_INCH * ppi)));
    let mut bytes = 0usize;
    for part in pkg.part_names() {
        let Some(place) = sizes.get(part).filter(|_| !keep.contains(part)) else { continue };
        let Some(data) = pkg.part(part)?.filter(|d| can_shrink(d)) else { continue };
        let Some(own) = image_pixel_size(data) else { continue };
        let (ow, oh) = (f64::from(own.width), f64::from(own.height));
        let (w, h) = (px(place.w), px(place.h));
        // Word writes the orientation of a photo as a rotation and may leave it in the EXIF too: the host's decoder turns the
        // pixels by the EXIF, and the photo would be turned twice
        if place.turned && exif_orientation(data) > 1 {
            continue;
        }
        // a photo turned by its EXIF orientation is shown with the axes changed
        let need = max(min(w, ow) * min(h, oh), min(w, oh) * min(h, ow));
        if ow * oh > MAX_PIXELS || ow * oh <= need * SLACK {
            continue;
        }
        bytes = bytes.saturating_add(data.len());
        if bytes > MAX_BYTES {
            break;
        }
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let (width, height) = (w as u32, h as u32);
        out.push(PictureToShrink { part: part.to_owned(), width, height, data });
    }
    Ok(out)
}

/// Puts the host's pictures (part name, bytes) in the package: the part takes the extension of its new bytes, and what refers
/// to it follows. What is not a smaller PNG or JPEG is left out.
pub fn with_pictures(pkg: &mut Package, pictures: &[(String, Vec<u8>)]) -> Result<()> {
    for (part, data) in pictures {
        let Some(own) = pkg.part(part)?.and_then(image_pixel_size) else { continue };
        let Some(new) = image_pixel_size(data) else { continue };
        let Some(kind) = image_kind(data).filter(|k| matches!(k, ImageKind::Png | ImageKind::Jpeg)) else { continue };
        let pixels = |s: crate::PixelSize| u64::from(s.width) * u64::from(s.height);
        if pixels(new) == 0 || pixels(new) >= pixels(own) {
            continue;
        }
        let Some((stem, _)) = part.rsplit_once('.') else { continue };
        let same = pkg.part(part)?.and_then(image_kind) == Some(kind);
        if same {
            pkg.set_part(part.clone(), data.clone());
            continue;
        }
        let mut name = format!("{stem}.{}", kind.ext());
        let mut n = 1u32;
        while pkg.find(&name)?.is_some() {
            name = format!("{stem}_{n}.{}", kind.ext());
            n += 1;
        }
        retarget(pkg, part, &name)?;
        if let Some(ct) = pkg.part_text(CONTENT_TYPES)? {
            let mut ct = remove_overrides_of_part(&ct, &ParseOptions::LENIENT, &Limits::DEFAULT, part)?.unwrap_or_else(|| ct.into_owned());
            let types = ContentTypes::parse(&ct, &ParseOptions::LENIENT, &Limits::DEFAULT)?;
            if types.default_of(kind.ext()).is_none() {
                ct = add_default(&ct, kind.ext(), kind.mime(), Insert::AfterRootOpen, &Limits::DEFAULT)?;
            }
            pkg.set_part_text(CONTENT_TYPES, ct);
        }
        pkg.remove_part(part);
        pkg.set_part(name, data.clone());
    }
    Ok(())
}

/// Every relationship to `from` goes to `to`.
fn retarget(pkg: &mut Package, from: &str, to: &str) -> Result<()> {
    let rels: Vec<String> = pkg.part_names().filter(|p| p.ends_with(".rels")).map(str::to_owned).collect();
    for path in rels {
        let Some(source) = source_part_of(&path) else { continue };
        let Some(text) = pkg.part_text(&path)? else { continue };
        let mut next: Option<String> = None;
        for r in parse_rels(&text, &ParseOptions::LENIENT, &Limits::DEFAULT)?.iter().filter(|r| !r.external) {
            if pkg.resolve_target(&source, &r.target) == Some(from) {
                let base = next.as_deref().unwrap_or(&text);
                next = Some(set_rel_target(base, &ParseOptions::LENIENT, &Limits::DEFAULT, &r.id, &format!("/{to}"))?);
            }
        }
        if let Some(t) = next {
            pkg.set_part_text(path, t);
        }
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use uo_opc::package::OpenOptions;
    use uo_opc::zip::ZipWriter;

    fn png(w: u32, h: u32, colour: u8) -> Vec<u8> {
        let mut b = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        b.extend(w.to_be_bytes());
        b.extend(h.to_be_bytes());
        b.extend([8, colour, 0, 0, 0, 0, 0, 0, 0]);
        b
    }

    fn jpeg(w: u16, h: u16) -> Vec<u8> {
        let mut b = b"\xff\xd8\xff\xc0\0\x11\x08".to_vec();
        b.extend(h.to_be_bytes());
        b.extend(w.to_be_bytes());
        b.extend(b"\x03\x01\x11\0\x02\x11\0\x03\x11\0\xff\xd9");
        b
    }

    /// 15 cm wide: 1,299 px at 220 ppi.
    const CX: u32 = 5_400_040;

    fn pic(id: &str, cx: u32, cy: u32, crop: &str) -> String {
        format!(
            "<w:drawing><wp:inline><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect=\"1\"/></wp:cNvGraphicFramePr><a:graphic><pic:pic><pic:blipFill><a:blip r:embed=\"{id}\"><a:extLst><a:ext uri=\"{{x}}\"/></a:extLst></a:blip>{crop}</pic:blipFill><pic:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"{cx}\" cy=\"{cy}\"/></a:xfrm></pic:spPr></pic:pic></a:graphic></wp:inline></w:drawing>"
        )
    }

    fn package(body: &str, settings: &str, header: bool, media: &[(&str, Vec<u8>)]) -> Package {
        let rel = |i: usize, n: &str| {
            format!(
                "<Relationship Id=\"rId{i}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image\" Target=\"media/{n}\"/>"
            )
        };
        let rels: String = media.iter().enumerate().map(|(i, (n, _))| rel(i + 1, n)).collect();
        let root =
            |r: &str| format!("<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">{r}</Relationships>");
        let mut w = ZipWriter::new(uo_opc::package::SaveOptions::default());
        w.add(CONTENT_TYPES, b"<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"png\" ContentType=\"image/png\"/></Types>").unwrap();
        w.add("word/document.xml", format!("<w:document>{body}</w:document>").as_bytes()).unwrap();
        w.add("word/_rels/document.xml.rels", root(&rels).as_bytes()).unwrap();
        w.add(SETTINGS, format!("<w:settings>{settings}</w:settings>").as_bytes()).unwrap();
        if header {
            w.add("word/header1.xml", b"<w:hdr><a:blip r:embed=\"rId1\"/></w:hdr>").unwrap();
            w.add("word/_rels/header1.xml.rels", root(&rel(1, media[0].0)).as_bytes()).unwrap();
        }
        for (n, d) in media {
            w.add(&format!("word/media/{n}"), d).unwrap();
        }
        Package::open(&w.finish(), &Limits::DEFAULT, &OpenOptions::default()).unwrap()
    }

    fn plan(p: &Package) -> Vec<(String, u32, u32)> {
        pictures_to_shrink(p, DEFAULT_PPI).unwrap().into_iter().map(|x| (x.part, x.width, x.height)).collect()
    }

    fn one(data: Vec<u8>, cx: u32, cy: u32, crop: &str) -> Vec<(u32, u32)> {
        let p = package(&pic("rId1", cx, cy, crop), "", false, &[("a.png", data)]);
        plan(&p).into_iter().map(|(_, w, h)| (w, h)).collect()
    }

    #[test]
    fn the_picture_of_the_report_goes_to_the_width_it_is_shown_with() {
        assert_eq!(one(png(10_001, 400, 2), CX, 215_980, ""), [(1299, 52)]);
    }

    #[test]
    fn a_picture_near_220_ppi_stays() {
        // Word 16.0.20625: 1,540 px stay and 1,550 are shrunk
        assert!(one(jpeg(1540, 1026), CX, 3_600_450, "").is_empty());
        assert_eq!(one(jpeg(1550, 1033), CX, 3_600_450, ""), [(1299, 866)]);
        assert!(one(jpeg(1000, 666), CX, 3_600_450, "").is_empty());
    }

    #[test]
    fn the_crop_counts_the_whole_picture() {
        assert_eq!(one(jpeg(6000, 4000), CX / 2, 3_600_450, "<a:srcRect l=\"50000\"/>"), [(1299, 866)]);
    }

    #[test]
    fn a_turned_photo_is_measured_with_its_axes_changed() {
        // stored 3000 x 2000 with orientation 6, shown upright: enough at 2000 x 3000
        assert!(one(jpeg(3000, 2000), 8_312_727, 12_469_091, "").is_empty());
    }

    #[test]
    fn animations_and_indexed_pictures_stay() {
        assert!(one(png(3000, 2000, 3), CX, 3_600_450, "").is_empty());
        assert!(one(b"GIF89a\xb8\x0b\xd0\x07\0\0\0".to_vec(), CX, 3_600_450, "").is_empty());
    }

    #[test]
    fn the_largest_place_decides() {
        let body = pic("rId1", 914_400, 609_600, "") + &pic("rId1", CX, 3_600_450, "");
        let p = package(&body, "", false, &[("a.jpeg", jpeg(3000, 2000))]);
        assert_eq!(plan(&p), [("word/media/a.jpeg".to_owned(), 1299, 866)]);
    }

    #[test]
    fn a_picture_used_elsewhere_stays() {
        let big = || vec![("a.jpeg", jpeg(3000, 2000))];
        let p = pic("rId1", CX, 3_600_450, "");
        assert!(plan(&package(&p, "", true, &big())).is_empty(), "header");
        assert!(plan(&package(&(p.clone() + "<v:fill r:id=\"rId1\"/>"), "", false, &big())).is_empty(), "fill");
        let two = "<pic:pic></pic:pic>";
        let grouped = p.replace("<a:graphic>", &format!("<a:graphic><wpg:wgp>{two}"));
        assert!(plan(&package(&grouped, "", false, &big())).is_empty(), "group");
    }

    #[test]
    fn every_picture_of_a_group_stays() {
        let one = pic("rId1", CX, 3_600_450, "");
        let (a, b) = (one.find("<pic:pic>").unwrap(), one.find("</pic:pic>").unwrap() + 10);
        let group = format!("<w:drawing><wpg:wgp>{0}{0}</wpg:wgp></w:drawing>", &one[a..b]);
        let big = || vec![("a.jpeg", jpeg(3000, 2000))];
        assert!(plan(&package(&group, "", false, &big())).is_empty());
        let after = group + &pic("rId2", CX, 3_600_450, "");
        assert_eq!(plan(&package(&after, "", false, &[("a.jpeg", jpeg(3000, 2000)), ("b.jpeg", jpeg(3000, 2000))])).len(), 1);
    }

    #[test]
    fn a_picture_after_the_text_box_of_its_group_stays() {
        let one = pic("rId1", CX / 3, 1_200_150, "");
        let (a, b) = (one.find("<pic:pic>").unwrap(), one.find("</pic:pic>").unwrap() + 10);
        let inner = pic("rId2", CX, 3_600_450, "");
        let body =
            format!("<w:drawing><wpg:wgp><wps:wsp><w:txbxContent>{inner}</w:txbxContent></wps:wsp>{}</wpg:wgp></w:drawing>", &one[a..b]);
        let big = [("a.jpeg", jpeg(3000, 2000)), ("b.jpeg", jpeg(3000, 2000))];
        assert!(plan(&package(&body, "", false, &big)).is_empty());
    }

    #[test]
    fn a_turned_photo_with_its_orientation_in_the_exif_stays() {
        let exif = |o: u8| {
            let mut b = b"\xff\xd8\xff\xe1\0\x22Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0".to_vec();
            b.extend([o, 0, 0, 0, 0, 0, 0, 0]);
            b.extend(&jpeg(3000, 2000)[2..]);
            b
        };
        assert_eq!((exif_orientation(&exif(6)), exif_orientation(&exif(1)), exif_orientation(&jpeg(2, 2))), (6, 1, 1));
        let at = |o: u8, xfrm: &str| {
            let body = pic("rId1", CX, 3_600_450, "").replace("<a:xfrm>", xfrm);
            plan(&package(&body, "", false, &[("a.jpeg", exif(o))])).len()
        };
        assert_eq!([at(6, "<a:xfrm rot=\"5400000\">"), at(1, "<a:xfrm rot=\"5400000\">"), at(6, "<a:xfrm>")], [0, 1, 1]);
    }

    #[test]
    fn the_document_may_keep_its_pictures() {
        let p = pic("rId1", CX, 3_600_450, "");
        let at = |s: &str| plan(&package(&p, s, false, &[("a.jpeg", jpeg(3000, 2000))]));
        assert!(at("<w:doNotAutoCompressPictures/>").is_empty());
        assert_eq!(at("<w:doNotAutoCompressPictures w:val=\"0\"/>").len(), 1);
        assert!(at("<w14:defaultImageDpi w14:val=\"32767\"/>").is_empty());
        assert_eq!(at("<w14:defaultImageDpi w14:val=\"96\"/>")[0].1, 567);
    }

    #[test]
    fn a_new_kind_renames_the_part_and_what_refers_to_it() {
        let mut p = package(&pic("rId1", CX, 3_600_450, ""), "", false, &[("a.png", png(3000, 2000, 2))]);
        with_pictures(&mut p, &[("word/media/a.png".to_owned(), jpeg(1299, 866))]).unwrap();
        let p = Package::open(&p.save(&Default::default()).unwrap(), &Limits::DEFAULT, &OpenOptions::default()).unwrap();
        assert!(!p.contains("word/media/a.png"));
        assert_eq!(p.part("word/media/a.jpeg").unwrap().unwrap(), jpeg(1299, 866));
        assert!(p.part_text("word/_rels/document.xml.rels").unwrap().unwrap().contains("Target=\"/word/media/a.jpeg\""));
        assert!(p.part_text(CONTENT_TYPES).unwrap().unwrap().contains("Extension=\"jpeg\" ContentType=\"image/jpeg\""));
    }

    #[test]
    fn what_is_not_a_smaller_picture_is_left_out() {
        let mut p = package(&pic("rId1", CX, 3_600_450, ""), "", false, &[("a.png", png(3000, 2000, 2))]);
        for bad in [jpeg(3000, 2000), b"GIF89a\x01\0\x01\0\0\0\0".to_vec(), b"no".to_vec()] {
            with_pictures(&mut p, &[("word/media/a.png".to_owned(), bad)]).unwrap();
        }
        assert_eq!(p.part("word/media/a.png").unwrap().unwrap(), png(3000, 2000, 2));
    }
}
