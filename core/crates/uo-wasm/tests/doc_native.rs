//! The `.doc` converter export (src/doc.rs, feature `write-doc`; wave B, W1) called as a native function — the same function
//! `uo-doc.wasm` exports — over the D4 corpus (`uo-docx/tests/parity/doc.capture`: the 11 committed `.doc` and the 4,008
//! mutations of them the capture records as edits and cuts):
//!
//! - every status agrees with the class the FROZEN TS gave the input (`convert` facet: `ok` → 0, `encrypted`/`obfuscated` → 4,
//!   anything else → 3), and every converted package's parts are the TS's (`parts` facet, the digest `parity_doc` replays);
//! - the output bytes are pinned in `tests/doc_convert.digests` (per fixture, and one aggregate over the mutations), which
//!   `tests/doc_api.test.mjs` checks against the wasm module: **the module's `.docx` bytes equal the native D4 bytes**.
//!
//!   cargo test -p uo-wasm --features write-doc --test doc_native -- --nocapture
//!   (UO_DOC_BLESS=1 writes the digest file; it is written once, by the frontier that added the module)
#![cfg(all(feature = "write-doc", not(target_arch = "wasm32")))]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used, clippy::indexing_slicing)]

use std::fmt::Write as _;
use std::path::PathBuf;

use uo_testkit::sha256::sha256;
use uo_wasm::buf::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr, uo_buf_status};
use uo_wasm::doc::uo_doc_convert;
use uo_wasm::uo_alloc_bytes;

fn here() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn hex(b: &[u8]) -> String {
    b.iter().fold(String::new(), |mut s, x| {
        let _ = write!(s, "{x:02x}");
        s
    })
}

/// One conversion through the export: (status, bytes).
fn convert(b: &[u8]) -> (i32, Vec<u8>) {
    let (p, n) = if b.is_empty() {
        (std::ptr::null_mut(), 0)
    } else {
        let p = uo_alloc_bytes(b.len());
        // SAFETY: `p` has room for `b.len()` bytes.
        unsafe { std::ptr::copy_nonoverlapping(b.as_ptr(), p, b.len()) };
        (p, b.len())
    };
    // SAFETY: (p, n) is a buffer of uo_alloc_bytes(n) filled above, consumed by the call.
    let r: *mut UoBuf = unsafe { uo_doc_convert(p, n) };
    // SAFETY: `r` is a live result of this module, released here.
    unsafe {
        let status = uo_buf_status(r);
        let len = uo_buf_len(r);
        let data = if len == 0 { Vec::new() } else { std::slice::from_raw_parts(uo_buf_ptr(r), len).to_vec() };
        uo_buf_free(r);
        (status, data)
    }
}

/// A record of the capture: key and facets.
struct Rec {
    key: String,
    facets: Vec<(String, String)>,
}

impl Rec {
    fn get(&self, k: &str) -> Option<&str> {
        self.facets.iter().find(|(a, _)| a == k).map(|(_, v)| v.as_str())
    }
}

/// The `doc/` and `mut/` records of the D4 capture, in capture order.
fn records() -> Vec<Rec> {
    let text = std::fs::read_to_string(here().join("../uo-docx/tests/parity/doc.capture")).unwrap();
    text.lines()
        .filter(|l| l.starts_with("doc/") || l.starts_with("mut/"))
        .map(|l| {
            let mut it = l.split('\t');
            let key = it.next().unwrap().to_owned();
            let facets = it.filter_map(|f| f.split_once('=')).map(|(a, b)| (a.to_owned(), b.to_owned())).collect();
            Rec { key, facets }
        })
        .collect()
}

/// The input of a record: the fixture bytes with the record's edits and cut (`doc_support::input_bytes` of uo-docx).
fn input(rec: &Rec) -> Vec<u8> {
    let name = rec.key.split('/').nth(1).unwrap();
    let mut b = std::fs::read(here().join(format!("../../tests/fixtures/docx/doc/{name}.doc"))).unwrap();
    if let Some(edits) = rec.get("edits").filter(|e| *e != "-") {
        for e in edits.split(',') {
            let (p, v) = e.split_once(':').unwrap();
            let (p, v): (usize, u8) = (p.parse().unwrap(), v.parse().unwrap());
            if p < b.len() {
                b[p] = v;
            }
        }
    }
    if let Some(cut) = rec.get("cut").filter(|c| *c != "-") {
        b.truncate(cut.parse().unwrap());
    }
    b
}

/// The status the frozen TS's class maps to.
fn status_of_class(c: &str) -> i32 {
    match c {
        "ok" => 0,
        "encrypted" | "obfuscated" => 4,
        _ => 3,
    }
}

/// The parts of a package as the capture digests them (`parts` facet: the part names in zip order and each part's bytes).
fn parts_digest(zip: &[u8]) -> String {
    use uo_testkit::Stream;
    let pkg = uo_opc::Package::open(zip, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    let mut s = Stream::new();
    let names: Vec<String> = pkg.part_names().map(str::to_owned).collect();
    s.tag(b'Z').u32(u32::try_from(names.len()).unwrap());
    for n in &names {
        s.str(n).digest_of(pkg.part(n).unwrap().unwrap_or(&[]));
    }
    let n = s.items();
    format!("{n}:{}", s.finish().short())
}

#[test]
fn the_export_converts_the_d4_corpus_as_the_frozen_ts_and_pins_the_bytes() {
    let recs = records();
    assert!(recs.len() > 4000, "{} records", recs.len());
    let mut lines = String::from(
        "# uo-doc.wasm (feature write-doc): the .docx bytes of uo_doc_convert over the D4 corpus of uo-docx/tests/parity/doc.capture\n\
         # (tests/doc_native.rs writes and checks it natively; tests/doc_api.test.mjs checks the wasm module against it)\n\
         # key \\t status \\t len:sha256 of the .docx (- for a refusal)\n",
    );
    let mut agg = Vec::new();
    let (mut muts, mut by_status) = (0u32, [0u32; 4]);
    let mut parts_checked = 0u32;
    let mut limits_for_corrupt = 0u32;
    for rec in &recs {
        let (status, out) = convert(&input(rec));
        let class = rec.get("convert").unwrap();
        let want = status_of_class(class);
        // the TS catch-all `corrupt` (a RangeError, an out-of-memory, a stack overflow of the TS reader) is where the Rust port
        // stops at one of its `DocLimits` (D4 declaration 8): both refuse the file
        let limit_for_corrupt = class == "corrupt" && status == 7;
        assert!(status == want || limit_for_corrupt, "{}: status {status} vs the TS class {class}", rec.key);
        limits_for_corrupt += u32::from(limit_for_corrupt);
        if status == 0
            && let Some(p) = rec.get("parts")
        {
            assert_eq!(parts_digest(&out), p, "{}: parts", rec.key);
            parts_checked += 1;
        }
        // a refusal is pinned by its status: its message names the target's limits (wasm32's are a quarter of the native ones)
        let pin = if status == 0 { format!("{}:{}", out.len(), hex(&sha256(&out))) } else { "-".to_owned() };
        let line = format!("{}\t{status}\t{pin}\n", rec.key);
        if rec.key.starts_with("doc/") {
            lines.push_str(&line);
        } else {
            muts += 1;
            agg.extend_from_slice(line.as_bytes());
            by_status[match status {
                0 => 0,
                4 => 1,
                7 => 3,
                _ => 2,
            }] += 1;
        }
    }
    let _ = writeln!(
        lines,
        "mut\t{muts}\tok={} protected={} refused={} limit={}\t{}",
        by_status[0],
        by_status[1],
        by_status[2],
        by_status[3],
        hex(&sha256(&agg))
    );
    println!(
        "{} records ({muts} mutations), {parts_checked} packages with the TS parts, {limits_for_corrupt} TS `corrupt` refused by a limit",
        recs.len()
    );
    let file = here().join("tests/doc_convert.digests");
    if std::env::var_os("UO_DOC_BLESS").is_some() {
        std::fs::write(&file, &lines).unwrap();
    }
    let pinned = std::fs::read_to_string(&file).expect("tests/doc_convert.digests (UO_DOC_BLESS=1 writes it)").replace("\r\n", "\n");
    assert_eq!(lines, pinned, "the native bytes differ from the pinned digests");
}
