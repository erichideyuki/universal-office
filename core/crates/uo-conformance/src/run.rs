//! Runs the corpus: the documents on every core, each against its line of `expected.tsv`.

use std::collections::{BTreeMap, HashSet};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

use uo_testkit::corpus::{Case, Library, parse};

use crate::baseline::{self, Count, Expected, is_group};
use crate::{Outcome, corpus};

/// The areas of the corpus (its directories) and what each one runs.
pub const AREAS: [&str; 6] = ["word", "slides", "playback", "sheet", "calc", "files"];

/// The engines with their fonts, made on first use and shared by the threads.
#[derive(Default)]
pub struct Engines {
    word: OnceLock<crate::word::Word>,
    slides: OnceLock<crate::slides::Slides>,
    sheet: OnceLock<crate::sheet::Sheet>,
    calc: OnceLock<crate::calc::Calc>,
    files: OnceLock<crate::files::Files>,
}

impl Engines {
    /// One document of `area`.
    pub fn check(&self, area: &str, case: &Case) -> Result<Outcome, String> {
        match area {
            "word" => self.word.get_or_init(crate::word::Word::new).check(case),
            "slides" => self.slides.get_or_init(crate::slides::Slides::default).check(case),
            "playback" => crate::playback::Playback.check(case),
            "sheet" => self.sheet.get_or_init(crate::sheet::Sheet::default).check(case),
            "calc" => self.calc.get_or_init(crate::calc::Calc::default).check(case),
            "files" => self.files.get_or_init(crate::files::Files::default).check(case),
            _ => Err(format!("no area {area}")),
        }
    }
}

/// The group files of the areas, with the areas they belong to.
pub fn groups(dir: &Path) -> Result<Vec<(&'static str, PathBuf)>, String> {
    let mut out = Vec::new();
    for area in AREAS {
        let at = dir.join(area);
        let rd = std::fs::read_dir(&at).map_err(|e| format!("{}: {e}", at.display()))?;
        for e in rd {
            let p = e.map_err(|e| e.to_string())?.path();
            if p.extension().is_some_and(|x| x == "uoc") {
                out.push((area, p));
            }
        }
    }
    out.sort();
    Ok(out)
}

/// What to run and what to do with the result.
#[derive(Debug, Default)]
pub struct Options {
    /// only the documents whose `area/group/name` holds one of these
    pub only: Vec<String>,
    /// write the results to `expected.tsv`
    pub bless: bool,
    /// a line per document that is not equal
    pub verbose: bool,
}

#[derive(Debug, Default)]
pub struct Report {
    pub documents: usize,
    pub equal: usize,
    /// what got worse, with the first difference
    pub failures: Vec<String>,
    pub better: Vec<String>,
    /// documents equal and in total, by area
    pub areas: BTreeMap<&'static str, (usize, usize)>,
    /// of the equal ones, those compared only in part ([`Outcome::in_part`]), by area
    pub in_part: BTreeMap<&'static str, usize>,
    /// lines of `expected.tsv` without a document
    pub stale: Vec<String>,
    pub seconds: f64,
}

/// Runs the corpus.
pub fn run(options: &Options) -> Result<Report, String> {
    if options.bless && std::env::var_os("UO_CONF_INSTALLED").is_some() {
        return Err("UO_CONF_INSTALLED compares with this machine's fonts: its distances are not recorded".into());
    }
    let start = Instant::now();
    let dir = corpus();
    let path = dir.join("expected.tsv");
    let mut expected: Expected = baseline::read(&path)?;
    let lib = Library::open(&dir)?;
    let mut cases: Vec<(&'static str, String, Case)> = Vec::new();
    for (area, file) in groups(&dir)? {
        let group = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let hit = |id: &str| options.only.is_empty() || options.only.iter().any(|o| id.contains(o.as_str()));
        // a group without a document the filters name is not parsed
        let text = std::fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        if !text.lines().filter_map(|l| l.strip_prefix("=== ")).any(|name| hit(&format!("{area}/{group}/{name}"))) {
            continue;
        }
        for c in parse(&text, &lib).map_err(|e| format!("{}:{e}", file.display()))? {
            let id = format!("{area}/{group}/{}", c.name);
            if hit(&id) {
                cases.push((area, id, c));
            }
        }
    }
    let results = check_all(&cases);
    let mut counts: BTreeMap<String, Count> = BTreeMap::new();
    let mut report = Report { documents: cases.len(), ..Report::default() };
    for ((area, id, _), (got, ms)) in cases.iter().zip(results) {
        let (worse, better) = baseline::compare(expected.get(id), &got);
        let tally = report.areas.entry(*area).or_default();
        tally.1 += 1;
        let count = counts.entry(id.rsplit_once('/').unwrap_or_default().0.to_owned()).or_default();
        count.documents += 1;
        count.in_part += usize::from(got.in_part);
        if got.equal() {
            tally.0 += 1;
            report.equal += 1;
            if got.in_part {
                *report.in_part.entry(*area).or_default() += 1;
            }
        }
        if options.verbose && !got.equal() {
            let off: Vec<String> = got.off.iter().map(|(k, v)| format!("{k}={v}")).collect();
            eprintln!("{id}\t{}\t{}\t{ms} ms", off.join(" "), got.note);
        }
        if !worse.is_empty() {
            report.failures.push(format!("{id}: {} — {}", worse.join(", "), got.note));
        } else if better {
            report.better.push(id.clone());
        }
        if options.bless {
            expected.insert(id.clone(), got.off.iter().map(|(k, v)| (k.clone(), *v)).collect());
        }
    }
    if options.only.is_empty() {
        let have: HashSet<&str> = cases.iter().map(|c| c.1.as_str()).collect();
        for (id, known) in expected.iter().filter(|(k, _)| is_group(k)) {
            let lost = counts.get(id).copied().unwrap_or_default().lost(known);
            if !lost.is_empty() {
                report.failures.push(format!("{id}: {}", lost.join(", ")));
            }
        }
        report.stale = expected.keys().filter(|k| !is_group(k) && !have.contains(k.as_str())).cloned().collect();
        if options.bless {
            report.stale.drain(..).for_each(|k| drop(expected.remove(&k)));
            expected.retain(|k, _| !is_group(k));
            expected.extend(counts.iter().map(|(k, c)| (k.clone(), c.line())));
        }
    }
    if options.bless {
        std::fs::write(&path, baseline::write(&expected)).map_err(|e| format!("{}: {e}", path.display()))?;
        report.failures.clear();
        report.better.clear();
    }
    report.seconds = start.elapsed().as_secs_f64();
    Ok(report)
}

/// The outcome of every document and its time in milliseconds, in the order given.
fn check_all(cases: &[(&'static str, String, Case)]) -> Vec<(Outcome, u128)> {
    let engines = Engines::default();
    let next = AtomicUsize::new(0);
    let results: Vec<OnceLock<(Outcome, u128)>> = cases.iter().map(|_| OnceLock::new()).collect();
    let work = || {
        while let Some((i, (area, _, case))) = Some(next.fetch_add(1, Ordering::Relaxed)).and_then(|i| Some((i, cases.get(i)?))) {
            crate::begin(&case.name);
            let t = Instant::now();
            let failed = |key: &str, note| Outcome { off: vec![(key.to_owned(), 1.0)], note, in_part: false };
            let out = match catch_unwind(AssertUnwindSafe(|| engines.check(area, case))) {
                Ok(Ok(out)) => out,
                Ok(Err(e)) => failed("error", e),
                Err(p) => {
                    let text = p.downcast_ref::<String>().cloned().or_else(|| p.downcast_ref::<&str>().map(|s| (*s).to_owned()));
                    failed("panic", text.unwrap_or_default())
                }
            };
            let _ = results[i].set((out, t.elapsed().as_millis()));
        }
    };
    let threads = std::thread::available_parallelism().map_or(4, usize::from).min(16);
    std::thread::scope(|s| {
        for _ in 0..threads {
            // the default 2 MiB is short for a debug build of the layout
            std::thread::Builder::new().stack_size(16 << 20).spawn_scoped(s, work).expect("a thread");
        }
    });
    results.into_iter().map(|r| r.into_inner().expect("every document was run")).collect()
}

impl Report {
    #[must_use]
    pub fn passed(&self) -> bool {
        self.failures.is_empty() && self.stale.is_empty() && self.documents > 0
    }
}

impl std::fmt::Display for Report {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        const SHOWN: usize = 60;
        for x in self.failures.iter().take(SHOWN) {
            writeln!(f, "WORSE  {x}")?;
        }
        if self.failures.len() > SHOWN {
            writeln!(f, "… and {} more", self.failures.len() - SHOWN)?;
        }
        for x in &self.stale {
            writeln!(f, "STALE  {x}: in expected.tsv without a document")?;
        }
        if !self.better.is_empty() {
            writeln!(f, "closer to Office (record it with --bless): {}", self.better.len())?;
        }
        for (area, (equal, n)) in &self.areas {
            write!(f, "{area}: {equal} of {n} equal to Office")?;
            match self.in_part.get(area) {
                Some(k) => writeln!(f, " ({k} of them compared only in part)")?,
                None => writeln!(f)?,
            }
        }
        writeln!(f, "{} documents in {:.1} s: {} worse than expected", self.documents, self.seconds, self.failures.len())
    }
}
