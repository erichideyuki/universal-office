#!/usr/bin/env node
/**
 * build-dist — o site publicável (https://universaloffice.org/) em dist/site:
 *
 *   - os arquivos VERSIONADOS de site/ (git ls-files), e não a pasta como está:
 *     as fontes proprietárias que o `npm run fonts:sync` copia para
 *     site/assets/fonts (Aptos, Calibri; no .gitignore) nunca podem ser publicadas;
 *   - as substitutas ABERTAS de shared/fonts/files (Carlito, Caladea, Liberation
 *     Serif/Mono e as licenças), que o fonts:sync também copia para lá fora do git;
 *   - the GENERATED open fonts of the other scripts (tools/lib/generated-fonts.mjs): the Noto faces outside CJK
 *     (`npm run fonts:scripts`) in assets/fonts and the CJK slices with cjk-slices.bin (`npm run fonts:cjk`) in
 *     assets/fonts/cjk, so the live examples draw Japanese, Arabic… from the site's own fonts (the browser fetches only
 *     the faces and slices the text on screen needs). Missing or incomplete: the build FAILS (run both commands);
 *   - the Rust engine modules (.wasm) next to the live bundles (site/assets/*.js, versioned):
 *     build outputs outside git, read from core/target/pkg-wasm (or each one's variable,
 *     UO_WRITE_EDITOR_WASM…; tools/lib/engine-wasm.mjs). The list comes from
 *     site/assets/engine-modules.json (written by the build:site-live scripts) with the digest
 *     of each module's export names when the bundle was built: a missing module or one with
 *     different exports FAILS (the bundle's JS would call an ABI the module lacks) — rebuild
 *     the bundles (site/assets/README.md).
 *
 * O site é publicado na RAIZ do domínio (o live.html importa
 * /assets/universal-office.js). O deploy é o .github/workflows/pages.yml.
 *
 * Uso: node tools/site/build-dist.mjs
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_MANIFEST, checkModule, exportsDigest, moduleSource } from '../lib/engine-wasm.mjs';
import { MODULE as UI_MODULE, NOTICES as UI_NOTICES } from '../uui/update.mjs';
import { generatedFonts } from '../lib/generated-fonts.mjs';
import { checkReleaseVersion, pointToRelease, setDownloadsVersion } from '../lib/release-links.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'dist', 'site');
const OPEN_FONTS = path.join(ROOT, 'shared', 'fonts', 'files');
const PROPRIETARY = /^(aptos|calibri|cambria|segoe|arial|times|cour)/i;

// --release <version>: the desktop download links of the pages point at that release (the Release workflow passes the
// version going out; tools/lib/release-links.mjs). Without it they stay as written in site/.
const releaseArg = process.argv.indexOf('--release');
const RELEASE = releaseArg > 0 ? checkReleaseVersion(process.argv[releaseArg + 1] ?? '') : null;

rmSync(OUT, { recursive: true, force: true });

const copies = execFileSync('git', ['ls-files', '-z', 'site'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0').filter(Boolean)
  .map((f) => [path.join(ROOT, f), path.join(OUT, path.relative('site', f))]);
for (const f of readdirSync(OPEN_FONTS).filter((n) => /\.ttf$|^LICENSE-/.test(n))) {
  copies.push([path.join(OPEN_FONTS, f), path.join(OUT, 'assets', 'fonts', f)]);
}
// the script substitutes and the CJK slices (generated; the Release workflow's npm job makes them, artifact generated-fonts)
const scriptFonts = generatedFonts(ROOT);
for (const [from, rel] of scriptFonts) copies.push([from, path.join(OUT, 'assets', 'fonts', ...rel.split('/'))]);

// the engine modules next to the live bundles (rust-only plan Step 6a)
if (!existsSync(SITE_MANIFEST)) throw new Error(`build-dist: ${path.relative(ROOT, SITE_MANIFEST)} is missing (written by the build:site-live scripts)`);
const wanted = new Map();
for (const [bundle, modules] of Object.entries(JSON.parse(readFileSync(SITE_MANIFEST, 'utf8')))) {
  for (const [name, digest] of Object.entries(modules)) {
    const seen = wanted.get(name);
    if (seen && seen.digest !== digest) throw new Error(`build-dist: ${name}: ${seen.bundle} and ${bundle} were built with different modules (rebuild the bundles)`);
    wanted.set(name, { digest, bundle });
  }
}
const engineErrors = [];
for (const [name, { digest, bundle }] of wanted) {
  const from = moduleSource(name);
  if (!existsSync(from)) { engineErrors.push(`${name} (for ${bundle}) is missing: ${path.relative(ROOT, from)}`); continue; }
  const have = exportsDigest(checkModule(name, from));
  if (have !== digest) { engineErrors.push(`${name}: its exports changed since ${bundle} was built (${have} ≠ ${digest}): rebuild the bundle (site/assets/README.md)`); continue; }
  copies.push([from, path.join(OUT, 'assets', name)]);
  // the ribbon of universal-ui goes with its licence and the notices of what is in it
  if (name === UI_MODULE) for (const f of UI_NOTICES) copies.push([path.join(path.dirname(from), f), path.join(OUT, 'assets', 'universal-ui-licenses', f)]);
}
if (engineErrors.length) throw new Error(`build-dist: engine modules:\n  ${engineErrors.join('\n  ')}`);

// the PDF worker (gate W5) is loaded next to the bundle (`new URL('uo-pdf-worker.js', import.meta.url)`): a bundle that names
// it needs the versioned file, or the PDF silently falls back to the main thread on the published site
const WORKER = 'site/assets/uo-pdf-worker.js';
const tracked = new Set(copies.map(([from]) => path.relative(ROOT, from).replaceAll('\\', '/')));
const needWorker = [...tracked].filter((f) => /^site\/assets\/[^/]+\.js$/.test(f) && f !== WORKER && readFileSync(path.join(ROOT, f), 'utf8').includes('uo-pdf-worker.js'));
if (needWorker.length && !tracked.has(WORKER)) throw new Error(`build-dist: ${needWorker.join(', ')} load(s) ${WORKER}, which is not versioned (git add it; written by the build:site-live scripts)`);

let bytes = 0;
let relinked = 0;
const DOWNLOADS = path.join(OUT, 'assets', 'downloads.js');
for (const [from, to] of copies) {
  mkdirSync(path.dirname(to), { recursive: true });
  if (RELEASE && (to.endsWith('.html') || to === DOWNLOADS)) {
    const text = readFileSync(from, 'utf8');
    let out = pointToRelease(text, RELEASE);
    if (to === DOWNLOADS) out = setDownloadsVersion(out, RELEASE);
    if (out !== text) relinked++;
    writeFileSync(to, out);
  } else copyFileSync(from, to);
  bytes += statSync(to).size;
}
if (RELEASE && !existsSync(DOWNLOADS)) throw new Error('build-dist: site/assets/downloads.js is missing (the download badges)');

const fonts = readdirSync(path.join(OUT, 'assets', 'fonts'));
const leaked = fonts.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f) && PROPRIETARY.test(f));
if (leaked.length) throw new Error(`build-dist: fonte proprietária no site: ${leaked.join(', ')}`);

console.log(`build-dist: ${copies.length} arquivo(s) (${wanted.size} engine module(s), ${scriptFonts.length} generated font file(s)), ${(bytes / 1048576).toFixed(1)} MB → ${path.relative(ROOT, OUT)}`
  + (RELEASE ? `; desktop downloads → v${RELEASE} (${relinked} file(s))` : ''));
