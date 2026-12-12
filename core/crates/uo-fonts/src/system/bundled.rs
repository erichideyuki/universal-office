//! The open stand-ins of the Office symbol fonts, compiled into the native library (feature `symbol-fonts`, plan A5;
//! record `core/docs/modules/uo-fonts.md`, "Symbol font substitutes"): Shearwater, Shearwater 2, Shearwater 3, Skein and
//! Countersign from open-metric-fonts (SIL OFL 1.1, licence texts beside the files and in `core/licenses`), the same
//! files as `@universal-office/font-files` (`shared/fonts/files`, written by `tools/fonts/symbols/fetch.mjs`). Each has
//! every code 0x20–0xFF of Wingdings, Wingdings 2, Wingdings 3, Webdings and Symbol in its symbol `cmap` (3,0), with the
//! original's advances and vertical metrics, so a server finds the catalog's substitute
//! (`METRIC_SUBSTITUTES`: Wingdings → Shearwater…) without a font folder or an OS package.

/// The folder name the index gives these faces: not a path of the machine (`<` and `>` are not allowed in a Windows
/// file name, and every scanned root is a real folder), so a bundled entry is never read from the disk.
pub(crate) const ROOT: &str = "<uo-fonts symbol-fonts>";

/// (file name, bytes), in the order the index lists them.
pub(crate) const FILES: [(&str, &[u8]); 5] = [
    ("shearwater-regular.ttf", include_bytes!("../../../../../shared/fonts/files/shearwater-regular.ttf")),
    ("shearwater2-regular.ttf", include_bytes!("../../../../../shared/fonts/files/shearwater2-regular.ttf")),
    ("shearwater3-regular.ttf", include_bytes!("../../../../../shared/fonts/files/shearwater3-regular.ttf")),
    ("skein-regular.ttf", include_bytes!("../../../../../shared/fonts/files/skein-regular.ttf")),
    ("countersign-regular.ttf", include_bytes!("../../../../../shared/fonts/files/countersign-regular.ttf")),
];

/// The bytes of a bundled file by its name.
pub(crate) fn bytes(name: &str) -> Option<&'static [u8]> {
    FILES.iter().find(|(n, _)| *n == name).map(|(_, b)| *b)
}
