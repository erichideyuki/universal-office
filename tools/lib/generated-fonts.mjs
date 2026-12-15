// The open fonts that are GENERATED, not versioned (docs/publishing.md step 1): the Noto faces of the script substitutes outside
// CJK (`npm run fonts:scripts` → tools/fonts/scripts/out, manifest tools/fonts/scripts/script-fonts.json) and the CJK slices with
// their table (`npm run fonts:cjk` → tools/fonts/cjk/out, manifest tools/fonts/cjk/cjk-slices.json). One place for what ships of
// them where the shells are deployed with their fonts base: `npm run fonts:sync` (the demos and site/assets/fonts), the site
// build (tools/site/build-dist.mjs) and the desktop app (desktop/package.json extraResources, desktop/build/gen-licenses.mjs).
// The layout of a fonts base: `<base>/<file>-regular|bold.ttf` and `<base>/cjk/<file>-<weight>-<id>.ttf` + `cjk/cjk-slices.bin`
// (`@universal-office/font-resolver` catalog: BUNDLED, CJK_SLICED, CJK_SLICE_TABLE).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const SCRIPT_FONTS_OUT = 'tools/fonts/scripts/out';
export const CJK_OUT = 'tools/fonts/cjk/out';
/** What a fonts base takes of tools/fonts/scripts/out: the faces and their licences. */
export const SCRIPT_FILE = /^noto[a-z0-9]+-(regular|bold)\.ttf$|^LICENSE-noto[a-z0-9]+\.txt$/;
/** What a fonts base takes of tools/fonts/cjk/out (into `cjk/`): the slices, their licences and the run-time slice table. */
export const CJK_FILE = /^noto[a-z0-9]+-\d+-[A-Za-z0-9-]+\.ttf$|^LICENSE-noto[a-z0-9]+\.txt$|^cjk-slices\.bin$/;

const manifest = (root, rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

/** The file names the manifests list for each set (faces, licences; the slice table). */
export function expectedFiles(root) {
  const scripts = manifest(root, 'tools/fonts/scripts/script-fonts.json').families
    .flatMap((f) => [...f.files.map((x) => x.file), f.license.file]);
  const cjk = manifest(root, 'tools/fonts/cjk/cjk-slices.json').families
    .flatMap((f) => [...f.weights.flatMap((w) => w.files.map((x) => x.file)), f.license.file]);
  return { scripts, cjk: [...cjk, 'cjk-slices.bin'] };
}

/**
 * Every generated font file a fonts base ships, as `[absolute source, path under the base]` (`cjk/…` for the slices). Throws,
 * naming the command to run, when a set is not generated or lacks a file its manifest lists.
 */
export function generatedFonts(root) {
  const want = expectedFiles(root);
  const out = [];
  const problems = [];
  for (const [dir, files, sub, cmd] of [
    [SCRIPT_FONTS_OUT, want.scripts, '', 'npm run fonts:scripts'],
    [CJK_OUT, want.cjk, 'cjk/', 'npm run fonts:cjk'],
  ]) {
    const abs = join(root, dir);
    if (!existsSync(abs)) { problems.push(`${dir} is missing (${cmd})`); continue; }
    const have = new Set(readdirSync(abs));
    const lacking = files.filter((f) => !have.has(f));
    if (lacking.length) { problems.push(`${dir} lacks ${lacking.length} file(s), e.g. ${lacking.slice(0, 3).join(', ')} (${cmd})`); continue; }
    for (const f of files) out.push([join(abs, f), `${sub}${f}`]);
  }
  if (problems.length) throw new Error(`the generated open fonts: ${problems.join('; ')}`);
  return out;
}

/** The licence notices of the generated fonts: `{ family, spdx, path }` (`path` in the repository, under the out folders). */
export function generatedFontLicenses(root) {
  const of = (rel, dir) => manifest(root, rel).families.map((f) => ({ family: f.family, spdx: f.license.spdx, path: `${dir}/${f.license.file}` }));
  return [...of('tools/fonts/scripts/script-fonts.json', SCRIPT_FONTS_OUT), ...of('tools/fonts/cjk/cjk-slices.json', CJK_OUT)];
}
