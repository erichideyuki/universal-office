// Build of the <universal-slides> test page (also the editor page of the desktop app): the bundle (esbuild, splitting: the bars and
// the engine's JS in chunks/) and the engine modules NEXT TO the engine chunks (`new URL('<name>.wasm', import.meta.url)`):
// chunks/uo-slides-editor.wasm (the editor, `slides,slides-edit`), uo-slides-ppt.wasm (`.ppt`), uo-slides-export.wasm (File > Download).
// The modules come from UO_SLIDES_EDITOR_WASM / UO_SLIDES_PPT_WASM / UO_SLIDES_EXPORT_WASM, else core/target/pkg-wasm/<name> (as
// tools/build-pkg.mjs); a missing one is a warning (the page then shows the engine error). Rust-only (wave C1): no TS engine package
// is aliased, so an import of one fails the build.
// Usage: npm run build:demo (or node demo/build.mjs); [DEMO_OUT=<dir>] another output directory (a check that leaves the committed
// bundle alone); [UO_TOOLS_ROOT=<checkout with node_modules>] esbuild from there (a worktree without node_modules).
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../../..');
const tools = process.env.UO_TOOLS_ROOT ? resolve(process.env.UO_TOOLS_ROOT) : repo;
const { build } = createRequire(join(tools, 'slides/package.json'))('esbuild');
const out = process.env.DEMO_OUT ? resolve(process.env.DEMO_OUT) : here;
const R = (p) => join(repo, p);

rmSync(join(out, 'chunks'), { recursive: true, force: true });
mkdirSync(join(out, 'chunks'), { recursive: true });
await build({
  entryPoints: { bundle: join(here, 'main.ts') },
  bundle: true, format: 'esm', splitting: true, outdir: out, chunkNames: 'chunks/[name]-[hash]', logLevel: 'warning',
  nodePaths: [join(tools, 'slides/node_modules'), join(tools, 'write/node_modules')],
  alias: {
    '@universal-office/slides-viewer': R('slides/packages/viewer/src/index.ts'),
    '@universal-office/fonts': R('shared/fonts/src/index.ts'),
    '@universal-office/ui': R('shared/ui/src/index.ts'),
    '@universal-office/slides-engine': R('core/crates/uo-wasm/js/slides-engine.ts'),
    '@universal-office/slides-editor-engine': R('core/crates/uo-wasm/js/slides-editor-engine.ts'),
    '@universal-office/slides-export-engine': R('core/crates/uo-wasm/js/slides-export-engine.ts'),
  },
});
let shipped = 0;
for (const [name, env] of [['uo-slides-editor.wasm', 'UO_SLIDES_EDITOR_WASM'], ['uo-slides-ppt.wasm', 'UO_SLIDES_PPT_WASM'], ['uo-slides-export.wasm', 'UO_SLIDES_EXPORT_WASM']]) {
  const src = process.env[env] ?? `core/target/pkg-wasm/${name}`;
  const file = isAbsolute(src) ? src : R(src);
  if (!existsSync(file)) { console.warn(`demo: WARNING: ${file} not found (${env}): the page cannot load ${name}`); continue; }
  copyFileSync(file, join(out, 'chunks', name));
  shipped++;
}
console.log(`demo: ${out}/bundle.js + chunks/ (${shipped} engine module(s))`);
