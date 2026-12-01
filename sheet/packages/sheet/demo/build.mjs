// Build of the <universal-sheet> demo: the bundle (esbuild; the shared packages and the engine's JS side by their src) with the
// engine in chunks/, and the engine's WebAssembly modules next to it (chunks/uo-sheet-editor.wasm, uo-xls.wasm,
// uo-sheet-export.wasm). The modules come from core/target/pkg-wasm/ (or UO_SHEET_EDITOR_WASM, UO_XLS_WASM, UO_SHEET_EXPORT_WASM):
//   cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit --target wasm32-unknown-unknown --profile wasm
// (and `sheet-xls`, `sheet-export`), copied there. Without them the bundle builds and the page shows the element's error.
// Usage: npm run build:demo (in sheet/packages/sheet); serve sheet/ and open packages/sheet/demo/.
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..', '..');
const require = createRequire(join(here, '..', 'package.json'));
const { build } = require('esbuild');

const alias = {
  '@universal-office/fonts': join(root, 'shared/fonts/src/index.ts'),
  '@universal-office/ui': join(root, 'shared/ui/src/index.ts'),
  '@universal-office/sheet-engine': join(root, 'core/crates/uo-wasm/js/sheet-engine.ts'),
  '@universal-office/sheet-editor-engine': join(root, 'core/crates/uo-wasm/js/sheet-editor-engine.ts'),
};
rmSync(join(here, 'chunks'), { recursive: true, force: true });
await build({
  entryPoints: { bundle: join(here, 'main.ts') },
  bundle: true,
  format: 'esm',
  splitting: true,
  outdir: here,
  chunkNames: 'chunks/[name]-[hash]',
  alias,
  // a checkout without node_modules (a worktree): NODE_PATH points at one that has them
  nodePaths: (process.env.NODE_PATH ?? '').split(delimiter).filter(Boolean),
  logLevel: 'warning',
});
mkdirSync(join(here, 'chunks'), { recursive: true });
const modules = [['uo-sheet-editor.wasm', 'UO_SHEET_EDITOR_WASM'], ['uo-xls.wasm', 'UO_XLS_WASM'], ['uo-sheet-export.wasm', 'UO_SHEET_EXPORT_WASM']];
const missing = [];
for (const [name, env] of modules) {
  const from = process.env[env] ?? join(root, 'core/target/pkg-wasm', name);
  if (existsSync(from)) copyFileSync(from, join(here, 'chunks', name));
  else missing.push(name);
}
console.log(`demo/bundle.js + chunks/${missing.length ? ` (missing: ${missing.join(', ')} — see the header of demo/build.mjs)` : ' with the engine modules'}`);
