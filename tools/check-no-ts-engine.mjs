#!/usr/bin/env node
// Rust is the only engine (core/docs/rust-only-plan.md Step 3): the TS engines (docx-core, docx-layout, sheet-core, sheet-calc,
// slides-core, charts, drawingml and the engine parts of shared/fonts) left the repository. This check fails when
//   1. any of their trees (or the deleted fonts modules) is back in git, or
//   2. a tracked file IMPORTS them from this repository: an import/require/alias of the packages, or a path into their trees,
//      in a file that does not take them from the FROZEN checkout (tools/lib/frozen-ts.mjs, UO_TS_ROOT, a capture script's
//      `tsRoot`).
// Mentions are fine (comments, docs, capture keys, the guard lists that prove a bundle holds none of them): the scan looks only
// at code lines of code files, and the guard lists below are named one by one with their reason. Run by CI (ci.yml).
//   node tools/check-no-ts-engine.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });

export const DELETED_TREES = [
  'write/packages/docx-core/', 'write/packages/docx-layout/', 'sheet/packages/sheet-core/', 'sheet/packages/calc/',
  'slides/packages/slides-core/', 'shared/charts/', 'shared/drawingml/',
  'shared/fonts/src/ooxml.ts', 'shared/fonts/src/subset.ts', 'shared/fonts/src/eot.ts',
  // Step 4: the converter's TS readers (the converter is a JS shell over the Rust exporters)
  'converter/packages/docs-processing/', 'converter/packages/sheets-processing/', 'converter/packages/slides-processing/',
];

/** Files that NAME the deleted packages on purpose (guards and the frozen helper), with the reason. */
const ALLOWED = {
  'tools/check-no-ts-engine.mjs': 'this check',
  'tools/lib/frozen-ts.mjs': 'the frozen-checkout helper (aliases into UO_TS_ROOT)',
  'tools/build-pkg.mjs': 'ENGINE_MODULES / engineModules: the bundle guard (assertNoEngineModules) lists the trees no product may carry',
  'write/packages/compare/test/guard.test.ts': 'the compare guard aliases the packages to counting shims',
  'core/crates/uo-wasm/tests/browser/support/write-guard.mjs': 'the Write harness guard (counting shims; skips deleted packages)',
  'core/crates/uo-wasm/tests/browser/support/slides-guard.mjs': 'the Slides harness guard (counting shims; skips deleted packages)',
};

/**
 * Known references owned by another frontier of the rust-only plan: printed (not failed) until that frontier lands, each with
 * its fix. Keep this empty once they are done.
 */
const PENDING = {
  'desktop/build/gen-licenses.mjs': 'desktop (Step 6): the hyphenation notices moved to core/crates/uo-fonts/data/hyphen/THIRD-PARTY-NOTICES.md',
};

const CODE = /\.(m?[jt]s|cjs|tsx?|json|ya?ml|py|ps1|rs|cs|csproj|props|toml|sh)$/;
/** An import, require or alias of a deleted package, or a path into a deleted tree (relative or repository-relative). */
const PKG = /@universal-office\/(docx-core|docx-layout|sheet-core|sheet-calc|slides-core|charts|drawingml|collation|docs-processing|sheets-processing|slides-processing)\b/;
const TREE = /(write\/packages\/docx-(core|layout)|sheet\/packages\/(sheet-core|calc)|slides\/packages\/slides-core|shared\/(charts|drawingml))\/(src|dist|test|package\.json|tsconfig)|shared\/fonts\/src\/(ooxml|subset|eot)\.ts|['"](\.\.\/)+(packages\/)?(docx-core|docx-layout|sheet-core|slides-core)\/(src|dist|test)|['"](\.\.\/)+(shared\/)?(charts|drawingml)\/(src|dist)|'packages', '(docx-core|docx-layout|sheet-core|slides-core)'|'shared', '(charts|drawingml)'|'(sheet)', 'packages', 'calc'/;
/** A path into a deleted tree relative to the file itself (`../packages/docx-core/…`, join(here, '..', 'packages', 'docx-core')). */
const REL = /['"](\.\.\/)+(packages\/)?(docx-core|docx-layout|sheet-core|slides-core)\/(src|dist|test)|['"](\.\.\/)+(shared\/)?(charts|drawingml)\/(src|dist)|'\.\.', 'packages', '(docx-core|docx-layout|sheet-core|slides-core)'|'\.\.', 'shared', '(charts|drawingml)'/;
/** A file that takes the TS engines from the frozen checkout (the helper, UO_TS_ROOT or a capture script's tsRoot). */
const FROZEN = /frozen-ts\.mjs|UO_TS_ROOT|\btsRoot\b|FROZEN_(WRITE_)?ROOT|frozenAlias/;
const COMMENT = /^\s*(\/\/|\*|\/\*|#|<!--|\/\/\/|\/\/!)/;
/** Data and generated files: captures, lockfiles, committed bundles (rebuilt by Step 6), the moved fixtures. */
const SKIP = [
  /\.(md|txt|tsv|csv|cap|capture|inputs|list|lock|log|svg|html)$/, /package-lock\.json$/, /(^|\/)demo\/(bundle|.*-bundle)\.js$/, /\/demo\/chunks\//,
  /^site\/assets\/.*\.js$/, /harness\.bundle\.js$/, /^core\/tests\/fixtures\//, /^core\/crates\/[^/]+\/tests\/(parity|captures|oracle[^/]*)\//,
  /^core\/docs\//, /^docs\//, // prose
  /^dotnet\//, /^converter\//, // the .NET and converter frontiers (the old C# and the converter's TS are deleted/rewritten there)
];

/** A Rust/C#/TOML line that reads a deleted tree: the path string right inside an include, a join, a read or a `path =`. */
const READ_PATH = /(include_(str|bytes)!\(|join\(|read(_to_string)?\(|path\s*=)\s*"[^"]*(docx-core|docx-layout|sheet-core|packages\/calc|slides-core|shared\/(charts|drawingml))/;

const problems = [];
const pending = [];
// a git checkout lists its tracked files; an exported tree (git archive, no .git of its own) is walked instead, so the
// check never passes by scanning nothing
const SKIP_DIRS = new Set(['node_modules', '.git', 'target', 'dist', 'publish']);
function walk(dir, rel, out) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(resolve(dir, e.name), r, out);
    } else out.push(r);
  }
  return out;
}
let tracked = git('ls-files', '-z').split('\0').filter(Boolean);
if (tracked.length === 0) tracked = walk(ROOT, '', []);
for (const f of tracked) if (DELETED_TREES.some((t) => (t.endsWith('/') ? f.startsWith(t) : f === t))) problems.push(`${f}: a deleted TS engine file is tracked again`);

let scanned = 0;
for (const f of tracked) {
  if (!CODE.test(f) || SKIP.some((r) => r.test(f)) || ALLOWED[f]) continue;
  let text;
  try { text = readFileSync(resolve(ROOT, f), 'utf8'); } catch { continue; }
  scanned++;
  if (!PKG.test(text) && !TREE.test(text)) continue;
  const frozen = FROZEN.test(text);
  text.split(/\r?\n/).forEach((line, i) => {
    if (COMMENT.test(line) || !(PKG.test(line) || TREE.test(line))) return;
    // an import through the frozen alias (`@frozen-ts/<path>`, aliased by tools/lib/frozen-ts.mjs)
    if (/@frozen-ts\//.test(line)) return;
    // Rust/C#/TOML: only a path the code reads; a string of an assertion, a capture key or a description is data
    if (/\.(rs|cs|toml)$/.test(f) && !READ_PATH.test(line)) return;
    // a frozen-checkout file may name repository-relative paths (it resolves them in UO_TS_ROOT), never a path relative to
    // itself, which can only resolve in this repository
    if (frozen && !REL.test(line)) return;
    if (PENDING[f]) { pending.push(`${f}:${i + 1}: ${PENDING[f]}`); return; }
    problems.push(`${f}:${i + 1}: ${line.trim().slice(0, 160)}`);
  });
}

for (const p of pending) console.warn(`check-no-ts-engine: PENDING ${p}`);
if (problems.length) {
  console.error(`check-no-ts-engine: ${problems.length} reference(s) to the deleted TS engines (load them from the frozen checkout: tools/lib/frozen-ts.mjs):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`check-no-ts-engine: ok (${tracked.length} tracked files, ${scanned} code files scanned, ${Object.keys(ALLOWED).length} named guards)`);
