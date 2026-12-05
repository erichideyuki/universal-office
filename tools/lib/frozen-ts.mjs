// The FROZEN TS engines (core/docs/rust-only-plan.md Step 3): since 0.10 the TS engines (docx-core, docx-layout, sheet-core,
// sheet-calc, slides-core, charts, drawingml and the engine parts of fonts) are no longer in this repository; Rust is the only
// engine. Labs and tools that still need the old TS engine as a REFERENCE (the "ours" side of an old lab, a parity generator)
// load it from a checkout of the last TS release OUTSIDE the repository, through this one helper:
//
//   UO_TS_ROOT=<checkout>   overrides; otherwise the default per app (the parity references of the port):
//     write  → clickcompliance-docx (commit 6c69a5a9, dist built)
//     sheet, slides → ts-ref-092 (tag v0.9.2, commit 5332dbfa, dist built)
//
// Nothing else in the repository may import the deleted trees (tools/check-no-ts-engine.mjs, run by CI, enforces it).
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FROZEN_DEFAULTS = {
  write: 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx',
  sheet: 'D:/Projects/OfficeNext/.claude/worktrees/ts-ref-092',
  slides: 'D:/Projects/OfficeNext/.claude/worktrees/ts-ref-092',
};

/** The frozen checkout for `app` ('write' | 'sheet' | 'slides'); throws with the fix when it is not there. */
export function frozenRoot(app = 'write') {
  const root = resolve(process.env.UO_TS_ROOT ?? FROZEN_DEFAULTS[app] ?? FROZEN_DEFAULTS.write);
  if (!existsSync(join(root, 'write', 'packages'))) {
    throw new Error(`frozen TS checkout not found at ${root}: set UO_TS_ROOT to a checkout of the last TS release (see tools/lib/frozen-ts.mjs)`);
  }
  return root;
}

/** Absolute path of `rel` (repository-relative, e.g. 'write/packages/docx-core/dist/index.js') in the frozen checkout. */
export const frozenPath = (rel, app = 'write') => join(frozenRoot(app), rel);

/** file: URL of `rel` in the frozen checkout. */
export const frozenUrl = (rel, app = 'write') => pathToFileURL(frozenPath(rel, app)).href;

/** Dynamic import of `rel` (a built `dist/` module) from the frozen checkout. */
export const frozenImport = (rel, app = 'write') => import(frozenUrl(rel, app));

/**
 * esbuild/vite aliases of the deleted engine packages to their sources in the frozen checkout, plus `@frozen-ts` → the checkout
 * root (TS lab scripts import `@frozen-ts/<repository-relative path>`).
 */
export function frozenAliases(app = 'write') {
  const root = frozenRoot(app);
  const S = (p) => join(root, p);
  return {
    '@frozen-ts': root,
    '@universal-office/docx-core': S('write/packages/docx-core/src/index.ts'),
    '@universal-office/docx-layout': S('write/packages/docx-layout/src/index.ts'),
    '@universal-office/sheet-core': S('sheet/packages/sheet-core/src/index.ts'),
    '@universal-office/sheet-calc': S('sheet/packages/calc/src/index.ts'),
    '@universal-office/collation': S('sheet/packages/calc/src/collation.ts'),
    '@universal-office/slides-core': S('slides/packages/slides-core/src/index.ts'),
    '@universal-office/charts': S('shared/charts/src/index.ts'),
    '@universal-office/drawingml': S('shared/drawingml/src/index.ts'),
  };
}

/**
 * Where a lab generator that used to write a source of a deleted TS engine (a table measured in Office: word-styles.ts,
 * excel-metrics-data.ts, preset-defs.ts…) writes it now: `core/target/regenerated/<the old repository-relative path>`, outside
 * git. The Rust tables are generated from those TS sources (core/crates/<crate>/tools/gen-*.mjs, which read UO_TS_ROOT): a new
 * measurement reaches the engine by pointing that generator at the regenerated file (or by porting the change by hand).
 */
export function regeneratedPath(rel) {
  const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const out = join(repo, 'core', 'target', 'regenerated', rel);
  mkdirSync(dirname(out), { recursive: true });
  return out;
}
