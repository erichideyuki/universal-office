// Build of the <universal-write> demo (also the Write page of the desktop app) and of the site's live bundle (rust-only plan
// Step 6a). Rust is the only engine: the engine modules go next to the output that holds the engine's JS side
// (tools/lib/engine-wasm.mjs, by the esbuild metafile, as tools/build-pkg.mjs does for the published package).
//
//   node demo/build.mjs            demo/bundle.js + demo/sheet-bundle.js (the embedded spreadsheet, <universal-sheet>, loaded on
//                                  demand) with the shared code and the lazy parts in demo/chunks/, and the engine modules beside
//                                  their chunks: uo-write-editor.wasm, uo-write.wasm, uo-doc.wasm, uo-compare.wasm, and the Sheet's
//                                  uo-sheet-editor.wasm, uo-xls.wasm, uo-sheet-export.wasm (git-ignored: build outputs).
//                                  [DEMO_OUT=<dir>] another folder, with the page and the fonts beside the bundles, so that it can
//                                  be served by itself (a check, or a copy to look at; the committed bundle stays as it is).
//   node demo/build.mjs --site     site/assets/universal-office.js (demo/site-live.ts, one minified file: the editor and
//                                  <universal-write-diff>) + its modules in site/assets/ (git-ignored; tools/site/build-dist.mjs
//                                  copies them into the published site and checks them against site/assets/engine-modules.json).
//   node demo/build.mjs --offline  demo/offline-bundle.js (offline.html: no fetch at all — the fonts and the editor's module are
//                                  inside the bundle; needs the local fonts of tools/word-lab/fonts, never versioned).
//
// The modules come from core/target/pkg-wasm/ (or UO_WRITE_EDITOR_WASM, UO_WRITE_WASM, UO_DOC_WASM, UO_COMPARE_WASM,
// UO_SHEET_EDITOR_WASM, UO_XLS_WASM, UO_SHEET_EXPORT_WASM); a missing one is a warning (the page shows the engine error), fatal
// with UO_REQUIRE_ENGINE_WASM=1. A worktree without node_modules: UO_TOOLS_ROOT=<checkout with them>.
// Serve the repository root (the desktop app serves the same files) and open /write/packages/editor/demo/.
import { createRequire } from 'node:module';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, moduleSource, recordSiteModules, shipEngineModules, toolsRoot } from '../../../../tools/lib/engine-wasm.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..');
const tools = toolsRoot();
const { build } = createRequire(join(tools, 'write/package.json'))('esbuild');
const R = (p) => join(ROOT, p);
const mode = process.argv.includes('--site') ? 'site' : process.argv.includes('--offline') ? 'offline' : 'demo';

const alias = {
  '@universal-office/font-resolver': R('shared/fonts/src/index.ts'),
  '@universal-office/ui': R('shared/ui/src/index.ts'),
  '@universal-office/spell': R('shared/spell/src/index.ts'),
  '@universal-office/spell-sources': R('shared/spell/src/sources.ts'),
  '@universal-office/compare': R('write/packages/compare/src/index.ts'),
  '@universal-office/write-engine': R('core/crates/uo-wasm/js/viewer.ts'),
  '@universal-office/write-session': R('core/crates/uo-wasm/js/session.mjs'),
  // the embedded spreadsheet (sheet-bundle.js): the Sheet product by its src
  '@universal-office/sheet-engine': R('core/crates/uo-wasm/js/sheet-engine.ts'),
  '@universal-office/sheet-editor-engine': R('core/crates/uo-wasm/js/sheet-editor-engine.ts'),
};
// the spell checker is optional (the package does not depend on it): the demo carries the repository's engine and dictionaries
// (registerBuiltinSources), the site and the offline page leave `@universal-office/spell` external, as before
const { '@universal-office/spell': _spell, ...aliasNoSpell } = alias;
const common = {
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', metafile: true, logLevel: 'warning', alias: aliasNoSpell,
  absWorkingDir: pkg,
  nodePaths: ['write', 'sheet', 'shared/ui', 'shared/fonts', 'shared/spell'].map((d) => join(tools, d, 'node_modules')).filter((d) => existsSync(d)),
};

if (mode === 'demo') {
  const out = process.env.DEMO_OUT ? resolve(process.env.DEMO_OUT) : here;
  rmSync(join(out, 'chunks'), { recursive: true, force: true });
  const built = await build({
    ...common, alias,
    entryPoints: { bundle: join(here, 'main.ts'), 'sheet-bundle': R('sheet/packages/sheet/src/index.ts') },
    outdir: out, splitting: true, entryNames: '[name]', chunkNames: 'chunks/[name]-[hash]',
  });
  shipEngineModules(built.metafile, pkg, { label: out === here ? 'editor demo' : `editor demo (${out})` });
  if (out !== here) for (const part of ['index.html', 'fonts']) cpSync(join(here, part), join(out, part), { recursive: true });
} else if (mode === 'site') {
  const outfile = R('site/assets/universal-office.js');
  const built = await build({
    ...common,
    entryPoints: [join(here, 'site-live.ts')], outfile, minify: true, legalComments: 'eof',
    external: ['@universal-office/spell'],
  });
  recordSiteModules('universal-office.js', shipEngineModules(built.metafile, pkg, { label: 'site universal-office.js', required: true }));
} else {
  const editorWasm = moduleSource('uo-write-editor.wasm');
  if (!existsSync(editorWasm)) throw new Error(`offline demo: ${editorWasm} missing (the bundle carries the editor's module)`);
  await build({
    ...common,
    entryPoints: [join(here, 'offline.ts')], outfile: join(here, 'offline-bundle.js'),
    loader: { '.ttf': 'binary', '.wasm': 'binary' },
    alias: { ...aliasNoSpell, 'uo-write-editor.wasm': editorWasm },
    external: ['@universal-office/spell'],
  });
  console.log('offline demo: demo/offline-bundle.js (fonts and uo-write-editor.wasm inside)');
}
