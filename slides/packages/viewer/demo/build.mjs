// Build of the viewer's test page: the bundle (esbuild; the engine's JS inlined) + the engine modules next to it (uo-slides.wasm,
// uo-slides-ppt.wasm: from UO_SLIDES_WASM / UO_SLIDES_PPT_WASM, else core/target/pkg-wasm/<name>, as tools/build-pkg.mjs; a missing
// one is a warning: the page then shows the engine error) + the list of the repository's samples (samples.json). Rust-only (wave
// C1): no TS engine package is aliased, so an import of one fails the build.
// Usage: npm run build:demo -w @universal-office/slides-viewer (or node demo/build.mjs); [DEMO_OUT=<dir>] another output directory;
// [UO_TOOLS_ROOT=<checkout with node_modules>] esbuild from there. Serve the `slides/` root (e.g. python -m http.server 8097) and open
// http://localhost:8097/packages/viewer/demo/
import { createRequire } from 'node:module';
import { readdirSync, writeFileSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const slidesRoot = join(here, '..', '..', '..');
const repo = resolve(slidesRoot, '..');
const tools = process.env.UO_TOOLS_ROOT ? resolve(process.env.UO_TOOLS_ROOT) : repo;
const { build } = createRequire(join(tools, 'slides/package.json'))('esbuild');
const outDir = process.env.DEMO_OUT ? resolve(process.env.DEMO_OUT) : here;
mkdirSync(outDir, { recursive: true });

const alias = {
  '@universal-office/fonts': join(repo, 'shared', 'fonts', 'src', 'index.ts'),
  '@universal-office/ui': join(repo, 'shared', 'ui', 'src', 'index.ts'),
  '@universal-office/slides-engine': join(repo, 'core', 'crates', 'uo-wasm', 'js', 'slides-engine.ts'),
};
// index.html (página de teste) e controls.html (demo dos controles embutidos)
for (const [entry, out] of [['main.ts', 'bundle.js'], ['controls.ts', 'controls-bundle.js']]) {
  await build({
    entryPoints: [join(here, entry)],
    bundle: true,
    format: 'esm',
    outfile: join(outDir, out),
    alias,
    nodePaths: [join(tools, 'slides/node_modules'), join(tools, 'write/node_modules')],
    logLevel: 'warning',
  });
}

// amostras: servidas pelo mesmo servidor estático (raiz = slides/)
const list = [];
for (const dir of ['samples', 'samples/legacy', 'samples/playback']) {
  const abs = join(slidesRoot, dir);
  if (!existsSync(abs)) continue;
  for (const f of readdirSync(abs).sort()) {
    if (/\.pptx?$/i.test(f)) list.push({ name: dir === 'samples' ? f : `${dir.slice('samples/'.length)}/${f}`, url: `../../../${dir}/${f}` });
  }
}
writeFileSync(join(outDir, 'samples.json'), JSON.stringify(list, null, 1) + '\n');
let shipped = 0;
for (const [name, env] of [['uo-slides.wasm', 'UO_SLIDES_WASM'], ['uo-slides-ppt.wasm', 'UO_SLIDES_PPT_WASM']]) {
  const src = process.env[env] ?? `core/target/pkg-wasm/${name}`;
  const file = isAbsolute(src) ? src : join(repo, src);
  if (!existsSync(file)) { console.warn(`demo: WARNING: ${file} not found (${env}): the page cannot load ${name}`); continue; }
  copyFileSync(file, join(outDir, name));
  shipped++;
}
console.log(`demo/bundle.js + controls-bundle.js + samples.json (${list.length} samples) + ${shipped} engine module(s)`);
