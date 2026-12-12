// `npm run fonts:cjk`: the CJK font slices "like Google Fonts" (record core/docs/modules/uo-fonts.md, "CJK slices
// (2026-12)"; docs/development.md). For each family of families.mjs and each weight it
//   1. downloads the pinned variable TTF and its OFL.txt from google/fonts into <cache>/src (checked by sha256; the
//      downloads are data and stay in their own directory),
//   2. runs slice_cjk.py (fontTools, pinned in requirements.txt, in <cache>/venv, always `python -I`) to instance the
//      weight and cut it along the committed plan (plans/<file>.json) plus the extra slices of what the plan leaves out,
//   3. writes the slices and LICENSE-<file>.txt into <out> (git-ignored; `tools/build-pkg.mjs` copies them into
//      @universal-office/font-files-cjk at publish time), the manifest cjk-slices.json (committed, and a copy in <out>)
//      and the Rust table core/crates/uo-fonts/src/cjk_slices_tables.rs (gen-table.mjs).
//
//   node tools/fonts/cjk/fonts-cjk.mjs [--cache <dir>] [--out <dir>] [--jobs 4] [--only notosansjp,notosanskr]
//
// Defaults: cache = <os tmpdir>/uo-cjk (UO_CJK_CACHE), out = tools/fonts/cjk/out. Python: UO_PYTHON or `python` (3.10+)
// creates the venv once. The output is deterministic: the same sources and fontTools give the same bytes, so a run on
// another machine reproduces the sha256 column of the manifest.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, GOOGLE_FONTS_COMMIT, WEIGHTS, rawUrl, siblingOf } from './families.mjs';
import { writeManifest } from './manifest.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const cache = resolve(arg('--cache', process.env.UO_CJK_CACHE || join(tmpdir(), 'uo-cjk')));
const out = resolve(arg('--out', join(here, 'out')));
const jobs = Math.max(1, Number(arg('--jobs', '4')) || 4);
const only = arg('--only', '') ? new Set(arg('--only', '').split(',')) : null;
const srcDir = join(cache, 'src');
const venv = join(cache, 'venv');
const venvPython = process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');
const FONTTOOLS = /^fonttools==(\S+)$/m.exec(readFileSync(join(here, 'requirements.txt'), 'utf8'))[1];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function download(url, file, digest) {
  if (existsSync(file) && sha256(readFileSync(file)) === digest) return;
  console.log(`download ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== digest) throw new Error(`${url}: sha256 ${got}, expected ${digest}`);
  writeFileSync(file, buf);
}

function ensureVenv() {
  const ok = () => {
    try {
      return execFileSync(venvPython, ['-I', '-c', 'import fontTools; print(fontTools.version)']).toString().trim() === FONTTOOLS;
    } catch {
      return false;
    }
  };
  if (existsSync(venvPython) && ok()) return;
  const python = process.env.UO_PYTHON || 'python';
  console.log(`venv ${venv} (fonttools ${FONTTOOLS})`);
  execFileSync(python, ['-I', '-m', 'venv', venv], { stdio: 'inherit' });
  execFileSync(venvPython, ['-I', '-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', join(here, 'requirements.txt')], { stdio: 'inherit' });
  if (!ok()) throw new Error('fontTools did not install in the venv');
}

function slice(f, weight) {
  const args = [
    '-I', join(here, 'slice_cjk.py'),
    '--source', join(srcDir, f.source), '--sha256', f.sha256,
    '--plan', join(here, 'plans', `${f.file}.json`), '--sibling', join(srcDir, siblingOf(f).source),
    '--file', f.file, '--weight', String(weight),
    '--cache', join(cache, 'instances'), '--out', out,
  ];
  return new Promise((ok, fail) => {
    const p = spawn(venvPython, args, { cwd: cache, stdio: ['ignore', 'pipe', 'inherit'] });
    const chunks = [];
    p.stdout.on('data', (c) => chunks.push(c));
    p.on('error', fail);
    p.on('close', (code) => {
      if (code !== 0) return fail(new Error(`slice_cjk.py ${f.file} ${weight}: exit ${code}`));
      ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    });
  });
}

mkdirSync(srcDir, { recursive: true });
mkdirSync(out, { recursive: true });
const families = FAMILIES.filter((f) => !only || only.has(f.file));
for (const f of new Set(families.flatMap((g) => [g, siblingOf(g)]))) {
  await download(rawUrl(f, f.source), join(srcDir, f.source), f.sha256);
  await download(rawUrl(f, 'OFL.txt'), join(srcDir, `${f.file}-OFL.txt`), f.licenseSha256);
}
ensureVenv();

// the slices of the families being regenerated are rewritten from scratch
for (const name of readdirSync(out)) {
  if (families.some((f) => name.startsWith(`${f.file}-`) && name.endsWith('.ttf'))) rmSync(join(out, name));
}

const tasks = families.flatMap((f) => WEIGHTS.map((w) => [f, w]));
const results = new Map();
let next = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, async () => {
  while (next < tasks.length) {
    const [f, w] = tasks[next++];
    const r = await slice(f, w);
    results.set(`${f.file}-${w}`, r);
    console.log(`${f.family} ${w}: ${r.slices.length} slices, ${r.slices.reduce((n, s) => n + s.bytes, 0)} B (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
}));

// the manifest keeps the families not regenerated in this run as they were
const manifestPath = join(here, 'cjk-slices.json');
const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { families: [] };
const entries = FAMILIES.map((f) => {
  if (!families.includes(f)) return previous.families.find((p) => p.file === f.file) ?? null;
  const perWeight = WEIGHTS.map((w) => results.get(`${f.file}-${w}`));
  const coverage = perWeight[0].slices.map((s) => ({ id: s.id, ranges: s.ranges }));
  for (const r of perWeight) {
    const same = JSON.stringify(r.slices.map((s) => ({ id: s.id, ranges: s.ranges })));
    if (same !== JSON.stringify(coverage)) throw new Error(`${f.family}: the weights cover different code points`);
  }
  copyFileSync(join(srcDir, `${f.file}-OFL.txt`), join(out, `LICENSE-${f.file}.txt`));
  return {
    family: f.family,
    file: f.file,
    region: f.file.slice(-2),
    license: { spdx: 'OFL-1.1', file: `LICENSE-${f.file}.txt`, sha256: f.licenseSha256 },
    source: { url: rawUrl(f, f.source), sha256: f.sha256 },
    plan: `plans/${f.file}.json`,
    slices: coverage,
    weights: perWeight.map((r) => ({
      weight: r.weight,
      files: r.slices.map((s) => ({ id: s.id, file: s.file, bytes: s.bytes, sha256: s.sha256, glyphs: s.glyphs })),
    })),
  };
}).filter(Boolean);

const manifest = {
  note: 'CJK slices like Google Fonts: tools/fonts/cjk (npm run fonts:cjk). Generated - do not edit.',
  googleFontsCommit: GOOGLE_FONTS_COMMIT,
  fonttools: FONTTOOLS,
  fileName: '<file>-<weight>-<id>.ttf',
  families: entries,
};
writeManifest(manifestPath, manifest);
copyFileSync(manifestPath, join(out, 'cjk-slices.json'));
execFileSync(process.execPath, [join(here, 'gen-table.mjs')], { stdio: 'inherit' });
console.log(`done in ${Math.round((Date.now() - t0) / 1000)} s → ${out}`);
