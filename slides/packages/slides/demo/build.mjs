// Build of the <universal-slides> test page (also the editor page of the desktop app) and of the site's live bundle (rust-only plan
// Step 6a). Rust is the only engine: the engine modules go next to the output that holds each engine's JS side
// (tools/lib/engine-wasm.mjs, by the esbuild metafile, as tools/build-pkg.mjs does): uo-slides-editor.wasm and uo-slides-ppt.wasm
// (the editor and `.ppt`), uo-slides-export.wasm (File > Download), and uo-slides.wasm when the viewer's engine is in the bundle.
//
//   node demo/build.mjs          demo/bundle.js with the bars and the engines' JS in demo/chunks/ and the modules beside their
//                                chunks (git-ignored build outputs). [DEMO_OUT=<dir>] another output directory (a check that
//                                leaves the committed bundle alone).
//   node demo/build.mjs --site   site/assets/universal-slides.js (src/index.ts, one minified file) + its modules in site/assets/
//                                (git-ignored; tools/site/build-dist.mjs copies them into the published site and checks them
//                                against site/assets/engine-modules.json).
//
// The modules come from UO_SLIDES_EDITOR_WASM / UO_SLIDES_PPT_WASM / UO_SLIDES_EXPORT_WASM / UO_SLIDES_WASM, else
// core/target/pkg-wasm/<name>; a missing one is a warning (the page then shows the engine error), fatal with
// UO_REQUIRE_ENGINE_WASM=1 (and always for --site). No TS engine package is aliased, so an import of one fails the build.
// [UO_TOOLS_ROOT=<checkout with node_modules>] esbuild from there (a worktree without node_modules).
import { createRequire } from 'node:module';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, recordSiteModules, shipEngineModules, toolsRoot } from '../../../../tools/lib/engine-wasm.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..');
const tools = toolsRoot();
const { build } = createRequire(join(tools, 'slides/package.json'))('esbuild');
const R = (p) => join(ROOT, p);

const common = {
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', metafile: true, logLevel: 'warning', absWorkingDir: pkg,
  nodePaths: ['slides', 'write', 'shared/ui', 'shared/fonts'].map((d) => join(tools, d, 'node_modules')).filter((d) => existsSync(d)),
  alias: {
    '@universal-office/slides-viewer': R('slides/packages/viewer/src/index.ts'),
    '@universal-office/font-resolver': R('shared/fonts/src/index.ts'),
    '@universal-office/ui': R('shared/ui/src/index.ts'),
    '@universal-office/slides-engine': R('core/crates/uo-wasm/js/slides-engine.ts'),
    '@universal-office/slides-editor-engine': R('core/crates/uo-wasm/js/slides-editor-engine.ts'),
    '@universal-office/slides-export-engine': R('core/crates/uo-wasm/js/slides-export-engine.ts'),
  },
};

if (process.argv.includes('--site')) {
  const built = await build({ ...common, entryPoints: [join(pkg, 'src', 'index.ts')], outfile: R('site/assets/universal-slides.js'), minify: true, legalComments: 'eof' });
  recordSiteModules('universal-slides.js', shipEngineModules(built.metafile, pkg, { label: 'site universal-slides.js', required: true }));
} else {
  const out = process.env.DEMO_OUT ? resolve(process.env.DEMO_OUT) : here;
  rmSync(join(out, 'chunks'), { recursive: true, force: true });
  const built = await build({
    ...common,
    entryPoints: { bundle: join(here, 'main.ts') }, outdir: out, splitting: true, chunkNames: 'chunks/[name]-[hash]',
  });
  shipEngineModules(built.metafile, pkg, { label: `slides demo (${out})` });
}
