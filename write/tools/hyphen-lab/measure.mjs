// Hyphenation lab: Word's hyphenation points of a word list (W14). Generates the gen.mjs documents, exports them to
// PDF with the real Word (invisible COM, through tools/parallel/word-lock.mjs; export.ps1), reads
// the lines back (extract.py) and writes <outDir>/<lang>.points.tsv: `word<TAB>points` (comma list of the number of
// letters before each hyphen Word may use: 2 … n - 3 from mode 15, n - 2 from mode 14), or `word<TAB>?` when the
// lines could not be matched.
//
//   node write/tools/hyphen-lab/measure.mjs <lang> <words.txt> <outDir> [--per-doc 6000] [--no-word] [--no-gen] [--from 1]
//
// --no-gen: the documents are already in <outDir>/docx + manifest (another generator's, e.g. probes): export and read only.
//
// The PDFs embed no proprietary font (Liberation Mono only), but they stay outside git with the rest of <outDir>
// (use core/target/hyphen-lab/...).
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { acquireWordLock, releaseWordLock } from '../../../tools/parallel/word-lock.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const [lang, wordsFile, outDir] = argv;
const per = argv.includes('--per-doc') ? argv[argv.indexOf('--per-doc') + 1] : '6000';
const noWord = argv.includes('--no-word');
const noGen = argv.includes('--no-gen');
const from = argv.includes('--from') ? argv[argv.indexOf('--from') + 1] : '2';
const docx = join(outDir, 'docx');
const pdf = join(outDir, 'pdf');
const lines = join(outDir, 'lines');

if (!noWord) {
  if (!noGen) execFileSync('node', [join(here, 'gen.mjs'), lang, wordsFile, outDir, '--per-doc', per, '--from', from], { stdio: 'inherit', windowsHide: true });
  // only the documents without a PDF yet
  mkdirSync(pdf, { recursive: true });
  const todo = join(outDir, 'todo');
  mkdirSync(todo, { recursive: true });
  for (const f of readdirSync(todo)) unlinkSync(join(todo, f));
  let n = 0;
  for (const f of readdirSync(docx)) {
    if (!f.startsWith(`${lang}-`) || existsSync(join(pdf, f.replace(/\.docx$/, '.pdf')))) continue;
    writeFileSync(join(todo, f), readFileSync(join(docx, f)));
    n++;
  }
  console.log(`${n} document(s) for Word`);
  if (n > 0) {
    acquireWordLock(`hyphen-lab ${lang}`);
    try {
      execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'export.ps1'),
        '-InDir', todo, '-OutDir', pdf], { stdio: 'inherit', windowsHide: true });
    } finally { releaseWordLock(); }
  }
}
execFileSync('python', ['-I', join(here, 'extract.py'), pdf, lines], { stdio: 'inherit', windowsHide: true });

/** A word without diaereses: Word's Dutch hyphenator drops the diaeresis of the letter after its hyphen ("beëindig" →
 *  "be-|eindig", "paleozoën" → "paleozo-|en", W14b); the lines are matched without them and the drop is counted. */
export const fold = (s) => s.normalize('NFD').replace(/\u0308/g, '').normalize('NFC');

/** Matches the tokens of one document to its items. A token with '-' is a word hyphenated at the end of its first
 *  line (pdfium joins the two lines); a word broken by character comes as two tokens (prefix, rest). `changed`: the
 *  line's letters differ from the word's (a dropped diaeresis). A paragraph whose letters Word changed otherwise (Dutch
 *  "omaatje" → "oma-|tje", W14b) is skipped as one token (hyphenated) or two (broken by character) with point null and
 *  `changed`; eight such paragraphs in a row mean the lines lost sync. */
export function matchItems(items, ls) {
  const out = [];
  let k = 0;
  let misses = 0;
  for (const it of items) {
    const t = ls[k++] ?? '';
    let point = null;
    let changed = false;
    let tok;
    const h = t.indexOf('-');
    if (h >= 0) {
      const joined = t.slice(0, h) + t.slice(h + 1);
      if (joined === it.w || fold(joined) === fold(it.w)) { point = [...t.slice(0, h)].length; changed = joined !== it.w; }
      else { changed = true; }
      if (changed) tok = t;
    } else if (t !== it.w && it.w.startsWith(t)) {
      if (fold(ls[k] ?? '') === fold(it.w.slice(t.length))) point = 0; // broken by character: no point <= i
      changed = ls[k] !== it.w.slice(t.length);
      if (changed) tok = `${t}|${ls[k]}`;
      k++;
    }
    out.push({ ...it, point, changed, tok });
    misses = point === null ? misses + 1 : 0;
    if (misses >= 8 || (point === null && !changed)) return { out, failedAt: out.length - 1 };
  }
  return { out, failedAt: -1 };
}

const byWord = new Map(); // word -> { pts: Set, bad: bool, n }
const changes = new Set(); // `word<TAB>point<TAB>Word's token`: the letters Word changed at the break
for (const f of readdirSync(join(outDir, 'manifest')).filter((x) => x.startsWith(`${lang}-`)).sort()) {
  const m = JSON.parse(readFileSync(join(outDir, 'manifest', f), 'utf8'));
  const lf = join(lines, f.replace(/\.json$/, '.lines.json'));
  if (!existsSync(lf)) {
    // a document Word did not export (W14b: es-15-014 of the first Spanish run): its words are NOT measured — without
    // this they kept only the points of their other mode's document
    console.log(`no lines for ${f}: its words are marked unmatched`);
    for (const it of m.items) {
      if (!byWord.has(it.w)) byWord.set(it.w, { pts: new Set(), bad: false, seen: 0 });
      byWord.get(it.w).bad = true;
    }
    continue;
  }
  const ls = JSON.parse(readFileSync(lf, 'utf8'));
  const { out, failedAt } = matchItems(m.items, ls);
  if (failedAt >= 0) console.log(`${f}: lines lost sync at item ${failedAt} (${JSON.stringify(m.items[failedAt])}, tokens near ${JSON.stringify(ls.slice(Math.max(0, failedAt - 2), failedAt + 3))})`);
  for (const it of m.items) if (!byWord.has(it.w)) byWord.set(it.w, { pts: new Set(), bad: false, seen: 0 });
  for (let q = 0; q < m.items.length; q++) {
    const it = m.items[q];
    const e = byWord.get(it.w);
    const r = out[q];
    if (r?.changed) changes.add(`${it.w}\t${it.i}\t${r.point ?? '?'}\t${r.tok}`);
    if (!r || r.point === null) { e.bad = true; continue; }
    e.seen++;
    // the point revealed must be <= i (else the measurement is wrong)
    if (r.point > it.i) e.bad = true;
    if (r.point > 0) e.pts.add(r.point);
  }
}
// `word<TAB>i<TAB>point (? = letters changed beyond diaereses)<TAB>Word's token(s)`
if (changes.size) writeFileSync(join(outDir, `${lang}.changes.tsv`), `${[...changes].join('\n')}\n`);
console.log(`${changes.size} item(s) with changed letters`);
const rows = [];
for (const [w, e] of byWord) rows.push(`${w}\t${e.bad ? '?' : [...e.pts].sort((a, b) => a - b).join(',')}`);
writeFileSync(join(outDir, `${lang}.points.tsv`), `${rows.join('\n')}\n`);
console.log(`${lang}: ${rows.length} words, ${rows.filter((r) => r.endsWith('\t?')).length} unmatched`);
