// The Slides viewer's and editor's own tsc configs without a node_modules in the worktree (the Slides twin of
// editor_switch_tsc.mjs; record uo-bindings.md "Slides without the TS model (as built)"): each package's tsconfig.json
// extended with path mappings for the npm dependencies of the frozen TS root (UO_TS_ROOT) and the internal packages by
// source, written to $CARGO_TARGET_DIR/es/ (outside git), then `tsc -p` of the frozen toolchain.
//   UO_TS_ROOT=<frozen root> CARGO_TARGET_DIR=<target> node core/crates/uo-wasm/tests/browser/slides_switch_tsc.mjs
// Exit 0 and no output from tsc for both packages is the pass.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const W = resolve(here, '../../../../..').replace(/\\/g, '/');
const R = (process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/ts-ref-092').replace(/\\/g, '/');
const out = join(process.env.CARGO_TARGET_DIR ?? join(W, 'core/target'), 'es').replace(/\\/g, '/');
mkdirSync(out, { recursive: true });
const NM = `${R}/write/node_modules`;
const PDFJS = (process.env.UO_PDFJS ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx/converter/node_modules/pdfjs-dist').replace(/\\/g, '/');

function config(pkg) {
  const dir = `${W}/slides/packages/${pkg}`;
  return {
    extends: `${dir}/tsconfig.json`,
    compilerOptions: {
      noEmit: true,
      rootDir: W,
      baseUrl: dir,
      typeRoots: [`${NM}/@types`],
      paths: {
        '@universal-office/slides-core': ['../slides-core/src/index.ts'],
        '@universal-office/slides-viewer': ['../viewer/src/index.ts'],
        '@universal-office/fonts': ['../../../shared/fonts/src/index.ts'],
        '@universal-office/ui': ['../../../shared/ui/src/index.ts'],
        '@universal-office/drawingml': ['../../../shared/drawingml/src/index.ts'],
        '@universal-office/charts': ['../../../shared/charts/src/index.ts'],
        '@universal-office/converter': ['../../../converter/packages/converter/src/index.ts'],
        '@universal-office/docs-processing': ['../../../converter/packages/docs-processing/src/index.ts'],
        '@universal-office/sheets-processing': ['../../../converter/packages/sheets-processing/src/index.ts'],
        '@universal-office/slides-processing': ['../../../converter/packages/slides-processing/src/index.ts'],
        // the converter's PDF reader (types only): the newer frozen root has it
        'pdfjs-dist/*': [`${PDFJS}/*`],
        fflate: [`${NM}/fflate`],
        '@universal-material/web': [`${NM}/@universal-material/web`],
        '@universal-material/web/*': [`${NM}/@universal-material/web/*`],
      },
    },
    include: pkg === 'slides'
      ? [`${dir}/src`, `${W}/slides/packages/viewer/src/slides-engine.d.ts`]
      : [`${dir}/src`],
    exclude: [`${dir}/src/**/*.test.ts`],
  };
}

let failed = false;
for (const pkg of ['viewer', 'slides']) {
  const file = `${out}/tsconfig.slides-${pkg}.json`;
  writeFileSync(file, JSON.stringify(config(pkg), null, 2));
  const r = spawnSync(process.execPath, [`${NM}/typescript/bin/tsc`, '-p', file], { encoding: 'utf8' });
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  console.log(`${pkg}: tsc exit ${r.status}${text ? `\n${text}` : ''}`);
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
