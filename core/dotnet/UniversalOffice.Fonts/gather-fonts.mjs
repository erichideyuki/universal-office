#!/usr/bin/env node
// The content of the NuGet UniversalOffice.Fonts (`npm run fonts:nuget`): the open fonts the .NET converters find with no
// configuration (the `universal-office-fonts` folder the package's buildTransitive targets copy next to the app). Into
// <out> (default core/target/fonts-pack, outside git) it puts
//   - the Noto faces of the scripts outside CJK, as `npm run fonts:scripts` made them (tools/fonts/scripts/out, checked
//     against script-fonts.json): the same files as @universal-office/font-files;
//   - the WHOLE CJK families (Noto Sans/Serif JP, SC, TC, KR — not sliced: a server reads the files, it does not
//     download them), static TrueType at 400 and 700 instanced from the pinned variable sources of the CJK slices
//     (tools/fonts/cjk/families.mjs, sha256-checked) by tools/fonts/scripts/instance.py, as `<file>-regular.ttf` /
//     `<file>-bold.ttf`;
//   - `LICENSE-<file>.txt` of every family (SIL OFL 1.1) and `fonts.json` (bytes and sha256 of each file).
//
//   node core/dotnet/UniversalOffice.Fonts/gather-fonts.mjs [--out <dir>] [--cache <dir>] [--jobs 2]
//
// The CJK sources are downloaded into the cache of `npm run fonts:cjk` (<os tmpdir>/uo-cjk, UO_CJK_CACHE), and the
// instances kept there (`whole/`), so a second run only copies. Deterministic, like the slices.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES as CJK, GOOGLE_FONTS_COMMIT, rawUrl } from '../../../tools/fonts/cjk/families.mjs';
import { DEFAULT_OUT as SCRIPTS_OUT, MANIFEST as SCRIPTS_MANIFEST, checkOut, download, ensureVenv, instance, pool, sha256 } from '../../../tools/fonts/scripts/fonts-scripts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const out = resolve(arg('--out', join(here, '..', '..', 'target', 'fonts-pack')));
const cache = resolve(arg('--cache', process.env.UO_CJK_CACHE || join(tmpdir(), 'uo-cjk')));
const jobs = Math.max(1, Number(arg('--jobs', '2')) || 2);
const WEIGHTS = [[400, 'regular'], [700, 'bold']];

const bad = checkOut(SCRIPTS_OUT);
if (bad.length) {
  console.error(`gather-fonts: the script fonts of ${SCRIPTS_OUT} do not match ${SCRIPTS_MANIFEST} (${bad.slice(0, 3).join('; ')}): run \`npm run fonts:scripts\` first`);
  process.exit(1);
}

const srcDir = join(cache, 'src');
const whole = join(cache, 'whole');
mkdirSync(srcDir, { recursive: true });
mkdirSync(whole, { recursive: true });
for (const f of CJK) {
  await download(rawUrl(f, f.source), join(srcDir, f.source), f.sha256);
  await download(rawUrl(f, 'OFL.txt'), join(srcDir, `${f.file}-OFL.txt`), f.licenseSha256);
}
const py = ensureVenv(cache);

// the instances, cached by source digest and weight
const t0 = Date.now();
await pool(CJK.flatMap((f) => WEIGHTS.map(([w, v]) => async () => {
  const at = join(whole, `${f.file}-${v}-${f.sha256.slice(0, 16)}.ttf`);
  if (existsSync(at)) return;
  const r = await instance(py, cache, join(srcDir, f.source), f.sha256, w, at);
  console.log(`${f.family} ${w}: ${r.bytes} B, ${r.glyphs} glyphs (${Math.round((Date.now() - t0) / 1000)} s)`);
})), jobs);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = [];
const put = (from, name) => {
  copyFileSync(from, join(out, name));
  const bytes = readFileSync(join(out, name));
  files.push({ file: name, bytes: bytes.length, sha256: sha256(bytes) });
};
const scripts = JSON.parse(readFileSync(SCRIPTS_MANIFEST, 'utf8'));
for (const fam of scripts.families) for (const name of [...fam.files.map((x) => x.file), fam.license.file]) put(join(SCRIPTS_OUT, name), name);
for (const f of CJK) {
  for (const [, v] of WEIGHTS) put(join(whole, `${f.file}-${v}-${f.sha256.slice(0, 16)}.ttf`), `${f.file}-${v}.ttf`);
  const ofl = readFileSync(join(srcDir, `${f.file}-OFL.txt`), 'utf8').replace(/\r\n/g, '\n').trimEnd();
  const lic = join(out, `LICENSE-${f.file}.txt`);
  writeFileSync(lic, [
    `${f.file}-regular.ttf, ${f.file}-bold.ttf — ${f.family}`,
    `Static instances (wght 400/700) of ${f.source}`,
    `from https://github.com/google/fonts (${f.dir}), commit ${GOOGLE_FONTS_COMMIT}, sha256 ${f.sha256}.`,
    'Licensed under the SIL Open Font License 1.1 (below).',
    '',
    ofl,
    '',
  ].join('\n'));
  files.push({ file: `LICENSE-${f.file}.txt`, bytes: statSync(lic).size, sha256: sha256(readFileSync(lic)) });
}
const total = files.reduce((n, f) => n + f.bytes, 0);
writeFileSync(join(out, 'fonts.json'), JSON.stringify({
  note: 'The fonts of the NuGet UniversalOffice.Fonts: core/dotnet/UniversalOffice.Fonts/gather-fonts.mjs. Generated.',
  googleFontsCommit: GOOGLE_FONTS_COMMIT,
  totalBytes: total,
  files,
}, null, 2) + '\n');
const ttf = readdirSync(out).filter((n) => n.endsWith('.ttf'));
console.log(`gather-fonts: ${ttf.length} faces (${scripts.files} script faces, ${CJK.length * WEIGHTS.length} CJK), ${(total / 1048576).toFixed(1)} MB → ${out}`);
