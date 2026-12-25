//! `cargo conformance`: the corpus from the command line (`core/tests/corpus/README.md`).
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use uo_conformance::run::{Options, groups, run};
use uo_conformance::{corpus, pack};
use uo_testkit::corpus::{Case, Library, SHARED, load, parse, share, write};

/// A part goes to `_shared.uoc` when this many groups have it.
const SHARE: usize = 3;

const USAGE: &str = "\
cargo conformance [check] [text …] [--verbose] [--bless]
    the documents whose area/group/name holds one of the texts (none: all) against Office
cargo conformance pack <area/group> <file or folder> …
    adds Office files to a group (a document of the same name is replaced)
cargo conformance unpack <text> <folder>
    writes the documents as Office files
cargo conformance office <area/group> <folder>
    takes Office's answers of the documents of a group (<name>.word.json, or the record itself: <name>.office, <name>.print)
cargo conformance timeline <deck> <file.json> [seconds of a slide without its own]
    our timeline of a presentation, for tools/conformance/playback.py
cargo conformance fmt
    rewrites every group in its shortest form";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match command(&args) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::from(2)
        }
    }
}

fn command(args: &[String]) -> Result<bool, String> {
    let rest = args.get(1..).unwrap_or_default();
    match (args.first().map(String::as_str), rest) {
        (Some("pack"), [group, files @ ..]) if !files.is_empty() => pack_files(group, files),
        (Some("unpack"), [text, dir]) => unpack(text, Path::new(dir)),
        (Some("office"), [group, dir]) => office(group, Path::new(dir)),
        (Some("timeline"), [deck, out, rest @ ..]) if rest.len() < 2 => {
            let seconds = rest.first().map_or(Ok(3.0), |s| s.parse::<f64>()).map_err(|e| e.to_string())?;
            let bytes = std::fs::read(deck).map_err(|e| format!("{deck}: {e}"))?;
            std::fs::write(out, uo_conformance::playback::timeline(&bytes, seconds)?).map_err(|e| format!("{out}: {e}"))?;
            Ok(true)
        }
        (Some("fmt"), []) => fmt(),
        (Some("pack" | "unpack" | "office" | "timeline" | "fmt" | "help" | "--help" | "-h"), _) => Err(USAGE.into()),
        (Some("check"), rest) => check(rest),
        _ => check(args),
    }
}

fn check(args: &[String]) -> Result<bool, String> {
    let mut o = Options::default();
    for a in args {
        match a.as_str() {
            "--bless" => o.bless = true,
            "--verbose" | "-v" => o.verbose = true,
            a if a.starts_with('-') => return Err(USAGE.into()),
            a => o.only.push(a.to_owned()),
        }
    }
    let r = run(&o)?;
    print!("{r}");
    Ok(r.passed())
}

fn group_file(group: &str) -> Result<PathBuf, String> {
    let (area, name) = group.split_once('/').ok_or("a group is area/name")?;
    if !uo_conformance::run::AREAS.contains(&area) || name.is_empty() || name.contains(['/', '\\', '.']) {
        return Err(format!("{group}: the areas are {}", uo_conformance::run::AREAS.join(", ")));
    }
    Ok(corpus().join(area).join(format!("{name}.uoc")))
}

fn save(file: &Path, cases: &[Case], lib: &Library) -> Result<(), String> {
    let text = write(cases, lib);
    // the text is only written when it reads back as the same documents
    if uo_testkit::corpus::parse(&text, lib)? != cases {
        return Err(format!("{}: the group does not read back", file.display()));
    }
    let old = std::fs::read_to_string(file).unwrap_or_default();
    if old != text {
        std::fs::create_dir_all(file.parent().unwrap_or(file)).and_then(|()| std::fs::write(file, text)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn pack_files(group: &str, files: &[String]) -> Result<bool, String> {
    let file = group_file(group)?;
    let lib = Library::open(&corpus())?;
    let mut cases = if file.exists() { load(&file, &lib)? } else { Vec::new() };
    let mut paths = Vec::new();
    for f in files.iter().map(PathBuf::from) {
        if f.is_dir() {
            let rd = std::fs::read_dir(&f).map_err(|e| format!("{}: {e}", f.display()))?;
            // the Office file made from a binary one (`files::answer`) is its answer, not a document
            let binary = |p: &Path| ["doc", "xls", "ppt"].iter().any(|x| p.with_extension(x).exists());
            let twin = |p: &Path| {
                let of_word =
                    p.file_name().and_then(|n| n.to_str()?.strip_suffix(".word.docx").map(|n| p.with_file_name(format!("{n}.doc"))));
                of_word.is_some_and(|d| d.exists()) || (p.extension().is_some_and(|x| x == "xlsx" || x == "pptx") && binary(p))
            };
            paths.extend(rd.flatten().map(|e| e.path()).filter(|p| pack::is_document(p) && !twin(p)));
        } else {
            paths.push(f);
        }
    }
    paths.sort();
    let (mut packed, mut refused) = (0, 0);
    for p in &paths {
        match pack::read(p) {
            Ok(mut c) => {
                packed += 1;
                if let Some(old) = cases.iter_mut().find(|o| o.name == c.name) {
                    // Office's answer stays while the document is the same
                    if c.record("office").is_none() && pack::bytes(old)? == pack::bytes(&c)? {
                        c.set_record("office", old.record("office").map(str::to_owned));
                    }
                    // what was written by hand about the document (`@ why`, `@ now` ...) stays
                    for (k, v) in &old.props {
                        if c.prop(k).is_none() && k != "ext" && k != "file" {
                            c.set_prop(k, Some(v));
                        }
                    }
                    *old = c;
                } else {
                    cases.push(c);
                }
            }
            Err(e) => {
                refused += 1;
                eprintln!("not packed: {e}");
            }
        }
    }
    if !cases.is_empty() {
        save(&file, &cases, &lib)?;
    }
    println!("{group}: {packed} packed, {refused} refused, {} documents", cases.len());
    Ok(refused == 0)
}

fn unpack(text: &str, dir: &Path) -> Result<bool, String> {
    let lib = Library::open(&corpus())?;
    let mut n = 0;
    for (area, file) in groups(&corpus())? {
        let group = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        for c in load(&file, &lib)?.iter().filter(|c| format!("{area}/{group}/{}", c.name).contains(text)) {
            pack::unpack(c, dir)?;
            n += 1;
        }
    }
    println!("{n} documents in {}", dir.display());
    Ok(n > 0)
}

fn office(group: &str, dir: &Path) -> Result<bool, String> {
    let file = group_file(group)?;
    let lib = Library::open(&corpus())?;
    let mut cases = load(&file, &lib)?;
    let mut n = 0;
    for c in &mut cases {
        if let Ok(json) = std::fs::read_to_string(dir.join(format!("{}.word.json", c.name))) {
            c.set_record("office", Some(uo_conformance::office::from_json(&json)?));
            n += 1;
        }
        // the record as text, from an extractor with its own lines
        for record in ["office", "print"] {
            if let Ok(text) = std::fs::read_to_string(dir.join(format!("{}.{record}", c.name))) {
                c.set_record(record, Some(text));
                n += 1;
            }
        }
    }
    save(&file, &cases, &lib)?;
    println!("{group}: Office's answer for {n} documents");
    Ok(n > 0)
}

fn fmt() -> Result<bool, String> {
    let dir = corpus();
    let mut lib = Library::open(&dir)?;
    let files = groups(&dir)?;
    let all = files.iter().map(|(_, f)| load(f, &lib)).collect::<Result<Vec<_>, _>>()?;
    let shared = share(&all, &mut lib, SHARE);
    // nothing is replaced before every group is known to read back with the new shared parts
    let texts: Vec<String> = all.iter().map(|g| write(g, &lib)).collect();
    std::fs::write(dir.join(SHARED), &shared).map_err(|e| e.to_string())?;
    let read = Library::open(&dir)?;
    for (((_, file), cases), text) in files.iter().zip(&all).zip(&texts) {
        if &parse(text, &read)? != cases {
            return Err(format!("{}: the group does not read back", file.display()));
        }
    }
    for ((_, file), text) in files.iter().zip(&texts) {
        std::fs::write(file, text).map_err(|e| format!("{}: {e}", file.display()))?;
    }
    println!("{} groups, {} shared parts", files.len(), read.names().count());
    Ok(true)
}
