// Build of the <universal-write-diff> demo page (index.html): demo/bundle.js (esbuild, the package's src in one file) and the
// comparison module next to it — uo-compare.wasm, a git-ignored build output placed by tools/lib/engine-wasm.mjs from the esbuild
// metafile (rust-only plan Step 6a). The module comes from core/target/pkg-wasm/ (or UO_COMPARE_WASM); missing, the page shows
// the comparison's error (fatal with UO_REQUIRE_ENGINE_WASM=1).
// Usage: npm run build:demo -w @universal-office/compare (or node demo/build.mjs); a worktree without node_modules:
// UO_TOOLS_ROOT=<checkout with them>. Serve the repository root and open /write/packages/compare/demo/ (?a=…&b=… two .docx).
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
  entryPoints: [join(pkg, 'src', 'index.ts')], outfile: join(here, 'bundle.js'),
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', metafile: true, logLevel: 'warning', absWorkingDir: pkg,
  alias: {
    '@universal-office/font-resolver': R('shared/fonts/src/index.ts'),
    '@universal-office/ui': R('shared/ui/src/index.ts'),
  },
  nodePaths: ['write', 'shared/ui', 'shared/fonts'].map((d) => join(tools, d, 'node_modules')).filter((d) => existsSync(d)),
});
shipEngineModules(built.metafile, pkg, { label: 'compare demo' });
