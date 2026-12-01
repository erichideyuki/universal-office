// The Slides editor's own vitest suite of THIS worktree without a node_modules in it (the Slides twin of editor_switch_vitest.mjs;
// records uo-bindings.md "Slides without the TS model (as built)", "Slides Rust-only (as built)"): vitest and the npm dependencies
// come from the frozen TS root (UO_TS_ROOT), the internal packages from the worktree's sources. A plain-object config (no
// `vitest/config` import). Since the Rust-only step the element runs on the engine module: its JS side from core/crates/uo-wasm/js
// and the .wasm from UO_SLIDES_EDITOR_WASM (the `slides,slides-edit` build; the suites that open a presentation skip without it).
// No engine package (slides-core, charts, drawingml, the converter) is aliased: an import of one fails.
//   cd slides/packages/slides && UO_SLIDES_EDITOR_WASM=<uo-slides-editor.wasm> node $UO_TS_ROOT/write/node_modules/vitest/vitest.mjs run --config <this file>
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const W = resolve(here, '../../../../..').replace(/\\/g, '/');
const R = (process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/ts-ref-092').replace(/\\/g, '/');
const NM = `${R}/write/node_modules`;
const JS = `${W}/core/crates/uo-wasm/js`;

export default {
  root: `${W}/slides/packages/slides`,
  server: { fs: { strict: false } },
  resolve: {
    alias: [
      { find: /^@universal-office\/slides-viewer$/, replacement: `${W}/slides/packages/viewer/src/index.ts` },
      { find: /^@universal-office\/ui$/, replacement: `${W}/shared/ui/src/index.ts` },
      { find: /^@universal-office\/fonts$/, replacement: `${W}/shared/fonts/src/index.ts` },
      { find: /^@universal-office\/slides-engine$/, replacement: `${JS}/slides-engine.ts` },
      { find: /^@universal-office\/slides-editor-engine$/, replacement: `${JS}/slides-editor-engine.ts` },
      { find: /^@universal-office\/slides-export-engine$/, replacement: `${JS}/slides-export-engine.ts` },
      { find: /^vitest$/, replacement: join(NM, 'vitest/dist/index.js').replace(/\\/g, '/') },
      { find: /^(fflate|@universal-material\/web)(\/.*)?$/, replacement: `${NM}/$1$2` },
    ],
  },
  test: { include: ['src/**/*.test.ts'], pool: 'forks', poolOptions: { forks: { maxForks: 3, minForks: 1 } } },
};
