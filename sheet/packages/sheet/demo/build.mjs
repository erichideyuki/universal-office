// Build of the <universal-sheet> demo (also the Sheet page of the desktop app) and of the site's live bundle (rust-only plan
// Step 6a). Rust is the only engine: the engine modules (uo-sheet-editor.wasm, uo-xls.wasm, uo-sheet-export.wasm) go next to the
// output that holds the engine's JS side (tools/lib/engine-wasm.mjs, by the esbuild metafile, as tools/build-pkg.mjs does).
//
//   node demo/build.mjs          demo/bundle.js with the lazy parts (bars, engine) in demo/chunks/ and the modules beside the
//                                engine chunk (git-ignored build outputs). [DEMO_OUT=<dir>] another output directory (a build
//                                that leaves the one of the demo alone).
//   node demo/build.mjs --site   site/assets/universal-sheet.js (src/index.ts, one minified file) + its modules in site/assets/
//                                (git-ignored; tools/site/build-dist.mjs copies them into the published site and checks them
//                                against site/assets/engine-modules.json).
//
// The modules come from core/target/pkg-wasm/ (or UO_SHEET_EDITOR_WASM, UO_XLS_WASM, UO_SHEET_EXPORT_WASM); a missing one is a
// warning (the page shows the element's error), fatal with UO_REQUIRE_ENGINE_WASM=1 (and always for --site). A worktree without
// node_modules: UO_TOOLS_ROOT=<checkout with them>. Usage: npm run build:demo (in sheet/packages/sheet); serve the repository root
// (or sheet/) and open packages/sheet/demo/.
import { createRequire } from 'node:module';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, recordSiteModules, shipEngineModules, toolsRoot } from '../../../../tools/lib/engine-wasm.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..');
const tools = toolsRoot();
const { build } = createRequire(join(tools, 'sheet/package.json'))('esbuild');
const R = (p) => join(ROOT, p);

const common = {
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', metafile: true, logLevel: 'warning', absWorkingDir: pkg,
  alias: {
    '@universal-office/font-resolver': R('shared/fonts/src/index.ts'),
    '@universal-office/ui': R('shared/ui/src/index.ts'),
    '@universal-office/sheet-engine': R('core/crates/uo-wasm/js/sheet-engine.ts'),
    '@universal-office/sheet-editor-engine': R('core/crates/uo-wasm/js/sheet-editor-engine.ts'),
  },
  nodePaths: ['sheet', 'write', 'shared/ui', 'shared/fonts'].map((d) => join(tools, d, 'node_modules')).filter((d) => existsSync(d)),
};

if (process.argv.includes('--site')) {
  const built = await build({ ...common, entryPoints: [join(pkg, 'src', 'index.ts')], outfile: R('site/assets/universal-sheet.js'), minify: true, legalComments: 'eof' });
  recordSiteModules('universal-sheet.js', shipEngineModules(built.metafile, pkg, { label: 'site universal-sheet.js', required: true }));
} else {
  const out = process.env.DEMO_OUT ? resolve(process.env.DEMO_OUT) : here;
  rmSync(join(out, 'chunks'), { recursive: true, force: true });
  const built = await build({
    ...common,
    entryPoints: { bundle: join(here, 'main.ts') }, outdir: out, splitting: true, chunkNames: 'chunks/[name]-[hash]',
  });
  shipEngineModules(built.metafile, pkg, { label: process.env.DEMO_OUT ? `sheet demo (${out})` : 'sheet demo' });
}
