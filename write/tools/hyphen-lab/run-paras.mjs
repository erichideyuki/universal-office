// Hyphenation lab: Word's lines of the paras.mjs documents. Exports every .docx of <dir> without a .word.json to PDF
// with the real Word (invisible COM, tools/parallel/word-lock.mjs, layout-oracle/word-export.ps1; the PDFs go to
// <pdfDir>, outside git) and reads the lines into <dir>/<name>.word.json (corpus-lab/oracle_extract.py, the layout
// oracle's format).
//
//   node write/tools/hyphen-lab/run-paras.mjs <dir> <pdfDir>
import { readdirSync, existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { acquireWordLock, releaseWordLock } from '../../../tools/parallel/word-lock.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [dir, pdfDir] = process.argv.slice(2);
const todo = join(pdfDir, 'todo');
mkdirSync(todo, { recursive: true });
for (const f of readdirSync(todo)) unlinkSync(join(todo, f));
let n = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.docx'))) {
  if (existsSync(join(dir, f.replace(/\.docx$/, '.word.json')))) continue;
  writeFileSync(join(todo, f), readFileSync(join(dir, f)));
  n++;
}
console.log(`${n} document(s) for Word`);
if (n > 0) {
  acquireWordLock('hyphen-lab paras');
  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, '..', 'layout-oracle', 'word-export.ps1'),
      '-InDir', todo, '-OutDir', pdfDir], { stdio: 'inherit', windowsHide: true });
  } finally { releaseWordLock(); }
}
execFileSync('python', ['-I', join(here, '..', 'corpus-lab', 'oracle_extract.py'), pdfDir, dir], { stdio: 'inherit', windowsHide: true });
