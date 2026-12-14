#!/usr/bin/env node
// `npm run fonts:scripts`: the open families of the catalog's SCRIPT_SUBSTITUTES outside CJK (Noto Arabic, Hebrew,
// Indic, Thai, Ethiopic, Math, Symbols 2, Emoji…; Casement Signs; families.mjs), as static TrueType faces for the base package
// @universal-office/font-files (record core/docs/modules/uo-fonts.md; docs/development.md). For each family it
//   1. downloads the pinned TTF and its OFL.txt (and FONTLOG.txt for open-metric-fonts) from google/fonts or
//      open-metric-fonts into <cache>/src (checked by sha256; the downloads are data and stay in their own directory),
//   2. runs instance.py (fontTools, the CJK pin of tools/fonts/cjk/requirements.txt, in <cache>/venv, always
//      `python -I`) for each weight of the family: a variable source instanced at wght 400/700 with the other axes at
//      their default; a static source written unchanged,
//   3. writes `<file>-regular.ttf`, `<file>-bold.ttf` and `LICENSE-<file>.txt` into <out> (git-ignored, like the CJK
//      slices; `npm run fonts:sync` copies them to the demos and the site, `tools/build-pkg.mjs` into font-files) and
//      the manifest script-fonts.json (committed: bytes and sha256 of each file; a copy in <out>).
//
//   node tools/fonts/scripts/fonts-scripts.mjs [--cache <dir>] [--out <dir>] [--jobs 4] [--only notosansarabic,…]
//   node tools/fonts/scripts/fonts-scripts.mjs --check [--out <dir>]   compare <out> with the manifest
//
// Defaults: cache = <os tmpdir>/uo-fonts-scripts (UO_SCRIPTS_CACHE), out = tools/fonts/scripts/out. Python: UO_PYTHON or
// `python` (3.10+) creates the venv once. The output is deterministic: the same sources and fontTools give the same
// bytes, so a run on another machine reproduces the manifest's sha256 column.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAMILIES, GOOGLE_FONTS_COMMIT, originOf, rawUrl, variantOf } from './families.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const REQUIREMENTS = join(here, '..', 'cjk', 'requirements.txt');
export const MANIFEST = join(here, 'script-fonts.json');
export const DEFAULT_OUT = join(here, 'out');
const FONTTOOLS = /^fonttools==(\S+)$/m.exec(readFileSync(REQUIREMENTS, 'utf8'))[1];

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Downloads `url` into `file` unless it is already there with the digest; fails on another digest. */
export async function download(url, file, digest) {
  if (existsSync(file) && sha256(readFileSync(file)) === digest) return;
  console.log(`download ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== digest) throw new Error(`${url}: sha256 ${got}, expected ${digest}`);
  writeFileSync(file, buf);
}

/** The Python of `<cache>/venv` with the pinned fontTools (created once); returns its path. */
export function ensureVenv(cache) {
  const venv = join(cache, 'venv');
  const py = process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');
  const ok = () => {
    try {
      return execFileSync(py, ['-I', '-c', 'import fontTools; print(fontTools.version)']).toString().trim() === FONTTOOLS;
    } catch {
      return false;
    }
  };
  if (existsSync(py) && ok()) return py;
  const python = process.env.UO_PYTHON || 'python';
  console.log(`venv ${venv} (fonttools ${FONTTOOLS})`);
  mkdirSync(cache, { recursive: true });
  execFileSync(python, ['-I', '-m', 'venv', venv], { stdio: 'inherit' });
  execFileSync(py, ['-I', '-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', REQUIREMENTS], { stdio: 'inherit' });
  if (!ok()) throw new Error('fontTools did not install in the venv');
  return py;
}

/** One static face (instance.py): resolves to {bytes, sha256, glyphs}. */
export function instance(py, cwd, source, digest, weight, out) {
  const args = ['-I', join(here, 'instance.py'), '--source', source, '--sha256', digest, '--weight', String(weight), '--out', out];
  return new Promise((ok, fail) => {
    const p = spawn(py, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] });
    const chunks = [];
    p.stdout.on('data', (c) => chunks.push(c));
    p.on('error', fail);
    p.on('close', (code) => {
      if (code !== 0) return fail(new Error(`instance.py ${source} ${weight}: exit ${code}`));
      ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    });
  });
}

/** Runs `tasks` (functions returning promises) `jobs` at a time. */
export async function pool(tasks, jobs) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, async () => {
    while (next < tasks.length) await tasks[next++]();
  }));
}

/** The licence file of a family: where the faces come from, then the directory's OFL.txt (and FONTLOG.txt). */
function licenseText(f, ofl, fontlog) {
  const { repo, commit } = originOf(f);
  const faces = f.weights.map((w) => `${f.file}-${variantOf(w)}.ttf`).join(', ');
  return [
    `${faces} — ${f.family}`,
    f.source.includes('[')
      ? `Static instances (wght ${f.weights.join('/')}, the other axes at their default) of ${f.source}`
      : `${f.source} unchanged,`,
    `from https://github.com/${repo} (${f.dir}), commit ${commit}, sha256 ${f.sha256}.`,
    fontlog ? 'Licensed under the SIL Open Font License 1.1 (below), followed by the FONTLOG of the font.' : 'Licensed under the SIL Open Font License 1.1 (below).',
    '',
    ofl.replace(/\r\n/g, '\n').trimEnd(),
    '',
    ...(fontlog ? ['-'.repeat(100), '', fontlog.replace(/\r\n/g, '\n').trimEnd(), ''] : []),
  ].join('\n');
}

/** Files of <out> against the manifest: the list of differences (empty = every file there with its sha256). */
export function checkOut(out, manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))) {
  const bad = [];
  for (const fam of manifest.families) {
    for (const f of [...fam.files, { file: fam.license.file, sha256: fam.license.sha256 }]) {
      const p = join(out, f.file);
      if (!existsSync(p)) bad.push(`${f.file}: missing`);
      else if (sha256(readFileSync(p)) !== f.sha256) bad.push(`${f.file}: sha256 differs from ${MANIFEST}`);
    }
  }
  return bad;
}

async function main() {
  const arg = (name, dflt) => {
    const i = process.argv.indexOf(name);
    return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
  };
  const out = resolve(arg('--out', DEFAULT_OUT));
  if (process.argv.includes('--check')) {
    const bad = checkOut(out);
    for (const b of bad) console.error(b);
    if (bad.length) process.exit(1);
    console.log(`script fonts: every file of ${out} matches ${MANIFEST}`);
    return;
  }
  const cache = resolve(arg('--cache', process.env.UO_SCRIPTS_CACHE || join(tmpdir(), 'uo-fonts-scripts')));
  const jobs = Math.max(1, Number(arg('--jobs', '4')) || 4);
  const only = arg('--only', '') ? new Set(arg('--only', '').split(',')) : null;
  const srcDir = join(cache, 'src');
  mkdirSync(srcDir, { recursive: true });
  mkdirSync(out, { recursive: true });
  const families = FAMILIES.filter((f) => !only || only.has(f.file));
  for (const f of families) {
    await download(rawUrl(f, f.source), join(srcDir, f.source), f.sha256);
    await download(rawUrl(f, 'OFL.txt'), join(srcDir, `${f.file}-OFL.txt`), f.licenseSha256);
    if (f.fontlogSha256) await download(rawUrl(f, 'FONTLOG.txt'), join(srcDir, `${f.file}-FONTLOG.txt`), f.fontlogSha256);
  }
  const py = ensureVenv(cache);

  const t0 = Date.now();
  const results = new Map();
  await pool(families.flatMap((f) => f.weights.map((w) => async () => {
    const file = `${f.file}-${variantOf(w)}.ttf`;
    const r = await instance(py, cache, join(srcDir, f.source), f.sha256, w, join(out, file));
    results.set(file, { variant: variantOf(w), weight: w, file, ...r });
    console.log(`${file}: ${r.bytes} B, ${r.glyphs} glyphs (${Math.round((Date.now() - t0) / 1000)} s)`);
  })), jobs);

  // the manifest keeps the families not regenerated in this run as they were
  const previous = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { families: [] };
  const entries = FAMILIES.map((f) => {
    if (!families.includes(f)) return previous.families.find((p) => p.file === f.file) ?? null;
    const fontlog = f.fontlogSha256 ? readFileSync(join(srcDir, `${f.file}-FONTLOG.txt`), 'utf8') : null;
    const lic = Buffer.from(licenseText(f, readFileSync(join(srcDir, `${f.file}-OFL.txt`), 'utf8'), fontlog), 'utf8');
    writeFileSync(join(out, `LICENSE-${f.file}.txt`), lic);
    const files = f.weights.map((w) => results.get(`${f.file}-${variantOf(w)}.ttf`));
    return {
      family: f.family,
      file: f.file,
      source: { url: rawUrl(f, f.source), sha256: f.sha256 },
      license: { spdx: 'OFL-1.1', file: `LICENSE-${f.file}.txt`, sha256: sha256(lic), ofl: f.licenseSha256 },
      files: files.map(({ variant, weight, file, bytes, sha256: s, glyphs }) => ({ variant, weight, file, bytes, sha256: s, glyphs })),
      bytes: files.reduce((n, x) => n + x.bytes, 0),
    };
  }).filter(Boolean);
  const manifest = {
    note: 'Open Noto faces of the script substitutes: tools/fonts/scripts (npm run fonts:scripts). Generated - do not edit.',
    googleFontsCommit: GOOGLE_FONTS_COMMIT,
    fonttools: FONTTOOLS,
    fileName: '<file>-<regular|bold>.ttf',
    totalBytes: entries.reduce((n, e) => n + e.bytes, 0),
    files: entries.reduce((n, e) => n + e.files.length, 0),
    families: entries,
  };
  const text = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(MANIFEST, text);
  writeFileSync(join(out, 'script-fonts.json'), text);
  console.log(`done in ${Math.round((Date.now() - t0) / 1000)} s: ${manifest.files} faces, ${manifest.totalBytes} B → ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
