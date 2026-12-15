// Build of the <universal-document-viewer> demo page (index.html): demo/bundle.js (esbuild; one file, the engine's JS side
// inside) and the engine modules next to it — uo-write.wasm and uo-doc.wasm (the .doc samples), git-ignored build outputs placed
// by tools/lib/engine-wasm.mjs from the esbuild metafile (rust-only plan Step 6a). The modules come from core/target/pkg-wasm/ (or
// UO_WRITE_WASM, UO_DOC_WASM); a missing one is a warning (the page shows the engine error), fatal with UO_REQUIRE_ENGINE_WASM=1.
// Usage: npm run build:demo -w @universal-office/document-viewer (or node demo/build.mjs); a worktree without node_modules:
// UO_TOOLS_ROOT=<checkout with them>. Serve the repository root and open /write/packages/viewer/demo/ (the samples are
// core/tests/fixtures/docx/doc).
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, shipEngineModules, toolsRoot } from '../../../../tools/lib/engine-wasm.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..');
const tools = toolsRoot();
const { build } = createRequire(join(tools, 'write/package.json'))('esbuild');
const R = (p) => join(ROOT, p);

const built = await build({
  entryPoints: [join(here, 'main.ts')], outfile: join(here, 'bundle.js'),
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', metafile: true, logLevel: 'warning', absWorkingDir: pkg,
  alias: {
    '@universal-office/font-resolver': R('shared/fonts/src/index.ts'),
    '@universal-office/ui': R('shared/ui/src/index.ts'),
    '@universal-office/write-engine': R('core/crates/uo-wasm/js/viewer.ts'),
  },
  nodePaths: ['write', 'shared/ui', 'shared/fonts'].map((d) => join(tools, d, 'node_modules')).filter((d) => existsSync(d)),
});
shipEngineModules(built.metafile, pkg, { label: 'document-viewer demo' });
