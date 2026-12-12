// Bidi oracle, round 1: generates the cases, has Word / PowerPoint / Excel export them to XPS (Office COM through the
// global lock, tools/parallel/word-lock.mjs) and extracts the observable of every case.
//
//   node write/tools/bidi-lab/run.mjs [word|ppt|xl|all] [--only a,b] [--no-export] [--pdf]
// (--pdf: Word also writes a PDF next to each XPS, to look at; XPS FontRenderingEmSize is the size in pt)
//
// Committed (JSON only): core/tests/fixtures/bidi-oracle/<case>.<app>.json, app = word | ppt | xl | xl-context.
// The XPS files EMBED Microsoft fonts and stay in write/tools/bidi-lab/.out/ (git-ignored), as do the generated
// .docx/.pptx/.xlsx (regenerated from cases.mjs).
import { writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { cases, flatten } from './cases.mjs';
import { caseDocx, SIZE_PT, MARK_PT } from './docx.mjs';
import { readXps } from './xps.mjs';
import { observe } from './extract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const outRoot = join(here, '.out');
const fixDir = join(repo, 'core', 'tests', 'fixtures', 'bidi-oracle');
const argv = process.argv.slice(2);
const which = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'all';
const onlyIdx = argv.indexOf('--only');
const only = onlyIdx >= 0 ? new Set(argv[onlyIdx + 1].split(',')) : null;
const doExport = !argv.includes('--no-export');
const selected = cases.filter((c) => !only || only.has(c.name));
mkdirSync(fixDir, { recursive: true });

function office(args) {
  const r = spawnSync('node', [join(repo, 'tools', 'parallel', 'word-lock.mjs'), '--', 'powershell', '-NoProfile',
    '-ExecutionPolicy', 'Bypass', '-File', join(here, 'office-export.ps1'), ...args], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error(`office-export ${args.join(' ')} failed`);
}

function fixture(c, app, obs, extra = {}) {
  const { text, runs, spans } = flatten(c);
  const json = {
    case: c.name, app, hyp: c.hyp, base: extra.order ?? c.base, text, runs, spans,
    ...obs,
  };
  writeFileSync(join(fixDir, `${c.name}.${app}.json`), `${JSON.stringify(json, null, 1)}\n`);
}

// ---------------------------------------------------------------- Word
if (which === 'word' || which === 'all') {
  const docxDir = join(outRoot, 'word', 'docx'), xpsDir = join(outRoot, 'word', 'xps');
  if (doExport) {
    rmSync(docxDir, { recursive: true, force: true });
    mkdirSync(docxDir, { recursive: true });
    for (const c of selected) writeFileSync(join(docxDir, `${c.name}.docx`), caseDocx(c));
    office(['-App', 'word', '-InDir', docxDir, '-OutDir', xpsDir, ...(argv.includes('--pdf') ? ['-Pdf'] : [])]);
  }
  for (const c of selected) {
    const file = join(xpsDir, `${c.name}.xps`);
    if (!existsSync(file)) { console.log(`missing ${c.name}.xps`); continue; }
    const { pages, zip } = readXps(file);
    const { text } = flatten(c);
    const els = pages.flatMap((p) => p.elements);
    const obs = observe(text, els, zip, (e) => Math.abs(e.em - MARK_PT) < 0.1 && /^[\s¶]*$/.test(e.text));
    fixture(c, 'word', { fontSizePt: SIZE_PT, pages: pages.length, ...obs });
  }
  console.log(`word: ${selected.length} case(s)`);
}

// ---------------------------------------------------------------- PowerPoint and Excel
for (const app of ['ppt', 'xl']) {
  if (which !== app && which !== 'all') continue;
  const list = [];
  for (const c of selected.filter((x) => x.apps?.includes(app))) {
    const { text } = flatten(c);
    list.push({ c, name: c.name, app, text, rtl: c.base === 'rtl', order: c.base, wrap: c.name.startsWith('wrap-') });
    if (app === 'xl' && c.xlContext) list.push({ c, name: c.name, app: 'xl-context', text, rtl: false, order: 'context', wrap: false });
  }
  if (!list.length) continue;
  const dir = join(outRoot, app);
  if (doExport) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'cases.json'), JSON.stringify(list.map(({ name, text, rtl, order, wrap }) => ({ name, text, rtl, order, wrap }))));
    office(['-App', app, '-Cases', join(dir, 'cases.json'), '-OutDir', dir]);
  }
  const { pages, zip } = readXps(join(dir, `${app}.xps`));
  if (pages.length !== list.length) console.log(`${app}: ${pages.length} pages for ${list.length} cases — page = case assumed in order`);
  list.forEach((it, i) => {
    const obs = observe(it.text, pages[i]?.elements ?? [], zip);
    fixture(it.c, it.app, { fontSizePt: app === 'ppt' ? 24 : 14, ...obs }, { order: it.order });
  });
  console.log(`${app}: ${list.length} case(s)`);
}
