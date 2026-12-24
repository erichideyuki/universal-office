// Office's answers for a group of the conformance corpus (core/tests/corpus/README.md): the documents are written to a
// temporary folder, Word, PowerPoint or Excel makes a PDF of each one, what it drew goes to the `!office` record (`!print`
// in the sheet area), and the folder is deleted. A few documents at a time, so the disk never holds more than a few MB.
//
//   node tools/conformance/office.mjs <area/group> [--only a,b] [--force] [--vlines] [--fresh] [--chunk 8]
//
//   --only a,b   only these documents
//   --force      also the documents that already have an answer
//   --vlines     rotated text as its own lines (kept on when the group already has them)
//   --fresh      one Office session per document: Word remembers for the session which font it put in place of a
//                missing one, so a document with a font table (w:altName) can change the next ones
//   --chunk n    documents per batch
//
// Only what Office answers with a PDF: word/, slides/ and the printed workbooks of sheet/. The other records (the values
// of calc/, the edits of sheet/, the conversions of files/) have their own scripts in this folder.
//
// Windows with Office and its fonts, and Python with pypdfium2. Office is used through the repository's lock and the
// existing scripts: read-only, without a window, and never closing a document or an application they did not open.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withWordLock } from '../parallel/word-lock.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const core = join(repo, 'core');
const USAGE = 'node tools/conformance/office.mjs <area/group> [--only a,b] [--force] [--vlines] [--fresh] [--chunk 8]';

class Stop extends Error {}

function options(argv) {
  const o = { group: '', only: null, force: false, vlines: false, fresh: false, chunk: 8 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force' || a === '--vlines' || a === '--fresh') o[a.slice(2)] = true;
    else if (a === '--only' && argv[i + 1]) o.only = argv[++i].split(',').filter(Boolean);
    else if (a === '--chunk' && Number(argv[i + 1]) >= 1) o.chunk = Math.floor(Number(argv[++i]));
    else if (!a.startsWith('-') && !o.group) o.group = a;
    else throw new Stop(USAGE);
  }
  if (!/^[a-z]+\/[^/\\.]+$/.test(o.group)) throw new Stop(USAGE);
  if (o.fresh) o.chunk = 1;
  return o;
}

/** The documents of a group file: name, extension, revision view, its records and whether the answer has rotated
 *  lines. The content is read by the suite, not here. */
function documents(text) {
  const docs = [];
  let record = '';
  for (const line of text.split(/\r?\n/)) {
    const d = docs.at(-1);
    if (/^(===|---) /.test(line)) record = /^--- !(\S+)/.exec(line)?.[1] ?? '';
    if (record === 'office' && line.startsWith('v ')) d.vlines = true;
    if (record === 'office' && /^only /.test(line)) d.lab = true;
    if (line.startsWith('=== ')) docs.push({ name: line.slice(4).trim(), ext: 'docx', markup: false, excel: false, records: [] });
    else if (d && line.startsWith('@ ext ')) d.ext = line.slice(6).trim();
    else if (d && line.startsWith('@ file ')) { d.file = line.slice(7).trim(); d.ext = extname(d.file).slice(1).toLowerCase(); }
    else if (d && line.trim() === '@ revisions all') d.markup = true;
    else if (d && line.startsWith('@ saved-by ')) d.excel = true;
    else if (record && line.startsWith('--- ')) d.records.push(record);
  }
  return docs;
}

// ───────────────────────── the applications ─────────────────────────

/** Runs a PowerShell script of the repository and returns its lines. */
function powershell(script, args, { cwd = repo, timeout, temp }) {
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(repo, script), ...args], {
    // the scripts put their own scratch files in %TEMP%: they are deleted with the folder
    cwd, timeout, encoding: 'utf8', windowsHide: true, env: { ...process.env, TEMP: temp, TMP: temp }, maxBuffer: 1 << 26,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.error?.code === 'ETIMEDOUT') throw new Stop(`${basename(script)}: no answer in ${timeout / 1000} s; Office may be waiting on a dialog\n${out}`);
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Stop(`${basename(script)} failed (${r.status})\n${out}`);
  return out.split(/\r?\n/).filter(Boolean);
}

/** Each one writes <pdf>/<file name>.pdf for the files of the batch and returns what it said of the ones that failed. */
const APPS = {
  word(files, pdf, run) {
    return powershell('write/tools/layout-oracle/word-export.ps1', ['-InDir', dirname(files[0]), '-OutDir', pdf], run).filter((l) => l.startsWith('ERRO'));
  },
  // .doc, .odt …: the script of the corpus lab takes a list; a new Word instance that it follows by its process id
  wordAny(files, pdf, run) {
    const list = join(run.temp, 'list.txt');
    writeFileSync(list, `\ufeff${files.map((f, i) => `${i}|${f}|${join(pdf, `${stem(f)}.pdf`)}`).join('\r\n')}`);
    return powershell('write/tools/corpus-lab/word-pdf.ps1', ['-List', list, '-PerSession', String(files.length)], run)
      .filter((l) => /^(ERR|ABORT)/.test(l));
  },
  powerpoint(files, pdf, run) {
    const list = join(run.temp, 'list.tsv');
    writeFileSync(list, files.map((f) => `${stem(f)}\t${f}`).join('\r\n'));
    return powershell('slides/tools/ppt-lab/export-pdf.ps1', ['-List', list, '-OutDir', pdf], run).filter((l) => l.includes('FAILED'));
  },
  excel(files, pdf, run) {
    // the script reads <Dir>/cases.json and <Dir>/in/<id>.xlsx, from paths relative to the working directory
    writeFileSync(join(run.temp, 'cases.json'), JSON.stringify(files.map(stem)));
    const lines = powershell('core/crates/uo-xlsx/tools/excel-print.ps1', ['-Dir', '.', '-Out', '.'], { ...run, cwd: run.temp });
    return lines.filter((l) => /"error":|"fail: /.test(l));
  },
};
const stem = (f) => basename(f, extname(f));

function appOf(ext) {
  if (ext === 'docx') return 'word';
  if (['doc', 'docm', 'dotx', 'odt'].includes(ext)) return 'wordAny';
  if (['pptx', 'ppt', 'odp'].includes(ext)) return 'powerpoint';
  if (ext === 'xlsx') return 'excel';
  return null;
}

// ───────────────────────── what they drew ─────────────────────────

const python = (args) => {
  const r = spawnSync('python', ['-I', ...args], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (r.status !== 0) throw new Stop(`${basename(args[0])}: ${r.error?.message ?? r.stderr}`);
};
const pdfs = (dir) => readdirSync(dir).filter((f) => f.endsWith('.pdf')).map((f) => join(dir, f));

/** Per area: the record, the file `conformance office` takes it from, and who writes that file for each PDF. */
const AREAS = {
  word: {
    record: 'office',
    file: '.office',
    read: (pdf, out, o) => python([join(repo, 'tools/conformance/word-extract.py'), pdf, out, ...(o.vlines ? ['--vlines'] : [])]),
  },
  slides: { record: 'office', file: '.office', read: (pdf, out) => python([join(repo, 'tools/conformance/pptx-extract.py'), 'records', out, ...pdfs(pdf)]) },
  sheet: { record: 'print', file: '.print', read: (pdf, out) => python([join(repo, 'tools/conformance/excel-pages.py'), out, ...pdfs(pdf)]) },
};

/** Whether the pages of a workbook change with the day or the folder: `@ now` and `@ path` would have to change too.
 *  (`unpack` stores the parts without compression, so their text is in the file.) */
const DATED = /<(?:odd|even|first)(?:Header|Footer)>[^<]*&amp;[DTZ]|<f[^>]*>[^<]*\b(?:NOW|TODAY|RAND|RANDBETWEEN|RANDARRAY)\(/;

// ───────────────────────── the suite ─────────────────────────

/** Builds the suite and returns its program ($UO_CONFORMANCE: one already built). */
function suite() {
  if (process.env.UO_CONFORMANCE) return resolve(process.env.UO_CONFORMANCE);
  const r = spawnSync('cargo', ['build', '-q', '-p', 'uo-conformance', '--profile', 'conformance'], { cwd: core, stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Stop('the suite does not build');
  const target = process.env.CARGO_TARGET_DIR ? resolve(core, process.env.CARGO_TARGET_DIR) : join(core, 'target');
  return join(target, 'conformance', process.platform === 'win32' ? 'conformance.exe' : 'conformance');
}

function call(exe, args) {
  return new Promise((done, fail) => {
    const p = spawn(exe, args, { cwd: core, windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? done(out.trim()) : fail(new Stop(`conformance ${args[0]} ${args[1]}: ${out.trim()}`))));
  });
}

const remove = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
const mb = (dir) => readdirSync(dir, { recursive: true }).reduce((n, f) => n + statSync(join(dir, f)).size, 0) / 1e6;

/** One batch: the documents out, their PDFs, their lines, the records. Returns the names that were not answered. */
async function batch(exe, o, docs, tmp, report) {
  const dir = mkdtempSync(join(tmp, 'b-'));
  const [input, pdf, json] = ['in', 'pdf', 'json'].map((n) => join(dir, n));
  [input, pdf, json].forEach((d) => mkdirSync(d));
  const area = AREAS[o.area];
  try {
    // `unpack` takes a text that the name holds: a folder for each document, and only its own file is taken
    let files = await Promise.all(docs.map(async (d, i) => {
      // word-export.ps1 shows the changes of the documents called mk-*
      d.as = d.markup && !d.name.startsWith('mk-') ? `mk-${d.name}` : d.name;
      const file = join(input, `${d.as}.${d.ext}`);
      if (d.file) { // a tracked file of the repository
        copyFileSync(join(repo, d.file), file);
      } else {
        const own = join(dir, `u${i}`);
        await call(exe, ['unpack', `${o.group}/${d.name}`, own]);
        renameSync(join(own, `${d.name}.${d.ext}`), file);
        remove(own);
      }
      d.dated = d.ext === 'xlsx' && DATED.test(readFileSync(file, 'latin1'));
      return file;
    }));
    const dated = docs.filter((d) => d.dated);
    dated.forEach((d) => console.error(`${d.name}: prints the date or the folder; see 'answer' in tools/conformance/xlsx-corpus.py`));
    files = files.filter((_, i) => !docs[i].dated);
    if (!files.length) return dated.map((d) => d.name);
    const run = { temp: dir, timeout: 60_000 + 60_000 * docs.length };
    const said = withWordLock(() => APPS[appOf(docs[0].ext)](files, pdf, run), `conformance ${o.group}`);
    if (pdfs(pdf).length) area.read(pdf, json, o);
    const failed = docs.filter((d) => !existsSync(join(json, `${d.as}${area.file}`)));
    for (const d of docs) if (d.as !== d.name && !failed.includes(d)) renameSync(join(json, `${d.as}${area.file}`), join(json, `${d.name}${area.file}`));
    report.peak = Math.max(report.peak, mb(dir));
    if (failed.length < docs.length) await call(exe, ['office', o.group, json]);
    said.forEach((l) => console.error(l));
    return failed.map((d) => d.name);
  } finally {
    remove(dir);
  }
}

async function main() {
  const o = options(process.argv.slice(2));
  if (process.platform !== 'win32') throw new Stop('Office answers only on Windows; the suite itself runs everywhere (cargo conformance)');
  o.area = o.group.split('/')[0];
  const { record } = AREAS[o.area] ?? {};
  if (!record) throw new Stop(`the answers of ${o.area}/ are not pages: they have their own scripts (core/tests/corpus/README.md)`);
  const file = join(core, 'tests/corpus', `${o.group}.uoc`);
  if (!existsSync(file)) throw new Stop(`no group ${relative(repo, file)}`);
  const text = readFileSync(file, 'utf8');
  const all = documents(text);
  o.vlines ||= all.some((d) => d.vlines);
  const unknown = o.only?.filter((n) => !all.some((d) => d.name === n)) ?? [];
  if (unknown.length) throw new Stop(`${o.group} has no ${unknown.join(', ')}`);
  // a workbook with other records is compared by them, and one that Excel saved by its values
  const mine = all.filter((d) => d.records.includes(record) || !(o.area === 'sheet' && (d.records.length || d.excel)));
  const todo = mine.filter((d) => (!o.only || o.only.includes(d.name)) && (o.force || !d.records.includes(record)));
  const lab = todo.filter((d) => d.lab);
  if (lab.length) throw new Stop(`${o.group}: the answers of ${lab.map((d) => d.name).join(', ')} are measurements of a lab (tools/conformance/pptx-oracles.py), not pages`);
  const cannot = todo.filter((d) => !appOf(d.ext) || (d.markup && d.ext !== 'docx'));
  cannot.forEach((d) => console.error(`${d.name}: no script asks Office about ${d.markup ? 'the changes of ' : ''}a .${d.ext}`));
  // a batch is for one application
  const batches = [];
  for (const app of Object.keys(APPS)) {
    const docs = todo.filter((d) => !cannot.includes(d) && appOf(d.ext) === app);
    for (let i = 0; i < docs.length; i += o.chunk) batches.push(docs.slice(i, i + o.chunk));
  }
  const failed = cannot.map((d) => d.name);
  const report = { peak: 0 };
  if (batches.length) {
    const exe = suite();
    const root = join(core, 'target/tmp');
    mkdirSync(root, { recursive: true });
    // the folder of a run that was killed
    for (const f of readdirSync(root)) {
      const pid = /^office-(\d+)-/.exec(f)?.[1];
      if (pid && !alive(Number(pid))) remove(join(root, f));
    }
    const tmp = mkdtempSync(join(root, `office-${process.pid}-`));
    // Ctrl+C stops the child; with a listener this process goes on to the finally
    let stopped = false;
    process.on('SIGINT', () => { stopped = true; });
    try {
      let n = 0;
      for (const docs of batches) {
        failed.push(...(await batch(exe, o, docs, tmp, report)));
        n += docs.length;
        console.log(`${n}/${todo.length - cannot.length}`);
        if (stopped) throw new Stop('stopped; the batches already done are stored');
      }
    } finally {
      remove(tmp);
    }
  }
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  const same = sha(readFileSync(file, 'utf8')) === sha(text);
  console.log(`${o.group}: Office answered ${todo.length - failed.length} of ${todo.length} documents (${all.length} in the group); `
    + `the file ${same ? 'did not change' : 'changed'}; at most ${report.peak.toFixed(1)} MB on disk, now deleted`);
  if (failed.length) throw new Stop(`no answer: ${failed.join(', ')}`);
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

main().catch((e) => {
  console.error(e instanceof Stop ? e.message : e);
  process.exitCode = 1;
});
