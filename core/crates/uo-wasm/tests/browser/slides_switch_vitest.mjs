// The Slides editor's own vitest suite of THIS worktree without a node_modules in it (the Slides twin of editor_switch_vitest.mjs;
// record uo-bindings.md "Slides without the TS model (as built)"): vitest and the npm dependencies come from the frozen TS root
// (UO_TS_ROOT), the internal packages from the worktree's sources. A plain-object config (no `vitest/config` import).
//   cd slides/packages/slides && node $UO_TS_ROOT/write/node_modules/vitest/vitest.mjs run --config <this file>
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const W = resolve(here, '../../../../..').replace(/\\/g, '/');
const R = (process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/ts-ref-092').replace(/\\/g, '/');
const NM = `${R}/write/node_modules`;
const PDFJS = (process.env.UO_PDFJS ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx/converter/node_modules/pdfjs-dist').replace(/\\/g, '/');

export default {
  root: `${W}/slides/packages/slides`,
  server: { fs: { strict: false } },
  resolve: {
    alias: [
      { find: /^@universal-office\/slides-viewer$/, replacement: `${W}/slides/packages/viewer/src/index.ts` },
      { find: /^@universal-office\/slides-core$/, replacement: `${W}/slides/packages/slides-core/src/index.ts` },
      { find: /^@universal-office\/ui$/, replacement: `${W}/shared/ui/src/index.ts` },
      { find: /^@universal-office\/fonts$/, replacement: `${W}/shared/fonts/src/index.ts` },
      { find: /^@universal-office\/charts$/, replacement: `${W}/shared/charts/src/index.ts` },
      { find: /^@universal-office\/drawingml$/, replacement: `${W}/shared/drawingml/src/index.ts` },
      { find: /^@universal-office\/converter$/, replacement: `${W}/converter/packages/converter/src/index.ts` },
      { find: /^@universal-office\/(docs|sheets|slides)-processing$/, replacement: `${W}/converter/packages/$1-processing/src/index.ts` },
      { find: /^pdfjs-dist(\/.*)?$/, replacement: `${PDFJS}$1` },
      { find: /^vitest$/, replacement: join(NM, 'vitest/dist/index.js').replace(/\\/g, '/') },
      { find: /^(fflate|@universal-material\/web)(\/.*)?$/, replacement: `${NM}/$1$2` },
    ],
  },
  test: { include: ['src/**/*.test.ts'], pool: 'forks', poolOptions: { forks: { maxForks: 3, minForks: 1 } } },
};
