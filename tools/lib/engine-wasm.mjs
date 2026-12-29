// The Rust engine modules next to a DEMO or SITE bundle (rust-only plan Step 6a). The products load each module with
// `new URL('<name>.wasm', import.meta.url)` from the file that holds the engine's JS side, so the module has to sit next to
// THAT output file (the entry bundle, or a chunk in chunks/). As in tools/build-pkg.mjs (the published packages), the esbuild
// metafile decides — the content of each output, not its name: every output that holds one of ENGINE_WASM's sources gets that
// source's modules copied beside it.
//
// The modules come from core/target/pkg-wasm/<name> (as the CI "Engine modules" step of publish-packages.yml and
// tools/build-pkg.mjs: `cargo build -p uo-wasm --features <MODULES[name].features> --target wasm32-unknown-unknown --profile wasm`) or from the
// module's environment variable (UO_WRITE_WASM, UO_SHEET_EDITOR_WASM…). Each one is checked before the copy (it compiles, has
// the export of its build and not the export of the module it could be confused with, no test exports, no counting
// allocator). A missing module is a warning (the page then shows the element's engine error) unless `required` (or
// UO_REQUIRE_ENGINE_WASM=1): then it fails.
//
// Usage (in a demo's build.mjs):
//   const built = await esbuild.build({ ..., metafile: true, absWorkingDir });
//   shipEngineModules(built.metafile, absWorkingDir, { label: 'editor demo' });
import { copyFileSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDF_WORKER_FILE, PDF_WORKER_HOLDER, buildPdfWorkerSync } from './pdf-worker.mjs';
import { MODULE as UI_MODULE, VENDOR as UI_VENDOR, readBuild as readUiBuild } from '../uui/update.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The engine JS sources (repository paths) → the modules each loads next to itself (tools/build-pkg.mjs ENGINE_SOURCES). */
export const ENGINE_WASM = {
  'write/packages/viewer/src/rust-engine.ts': ['uo-write.wasm', 'uo-doc.wasm'],
  'write/packages/editor/src/rust-engine.ts': ['uo-write-editor.wasm', 'uo-doc.wasm'],
  'write/packages/compare/src/engine.ts': ['uo-compare.wasm'],
  'sheet/packages/sheet/src/rust-engine.ts': ['uo-sheet-editor.wasm', 'uo-xls.wasm', 'uo-sheet-export.wasm'],
  'slides/packages/viewer/src/rust-engine.ts': ['uo-slides.wasm', 'uo-slides-ppt.wasm'],
  'slides/packages/slides/src/rust-editor.ts': ['uo-slides-editor.wasm', 'uo-slides-ppt.wasm'],
  'slides/packages/slides/src/rust-export.ts': ['uo-slides-export.wasm'],
  // the ribbon of universal-ui, versioned (tools/uui/update.mjs) and not a build of core
  [`${UI_VENDOR}/index.js`]: [UI_MODULE],
};

/**
 * Each module: its environment variable, the cargo features of its build, an export it must have and one it must not
 * (the module it could be confused with) — the checks of tools/build-pkg.mjs `ship*Wasm`.
 */
export const MODULES = {
  'uo-write.wasm': { env: 'UO_WRITE_WASM', features: 'write', needs: 'uo_write_open', never: 'uo_session_open' },
  'uo-write-editor.wasm': { env: 'UO_WRITE_EDITOR_WASM', features: 'session', needs: 'uo_session_open', never: 'uo_doc_convert' },
  'uo-doc.wasm': { env: 'UO_DOC_WASM', features: 'write-doc', needs: 'uo_doc_convert', never: 'uo_write_open' },
  'uo-compare.wasm': { env: 'UO_COMPARE_WASM', features: 'compare', needs: 'uo_compare_view', never: 'uo_session_open' },
  'uo-sheet-editor.wasm': { env: 'UO_SHEET_EDITOR_WASM', features: 'sheet,sheet-edit', needs: 'uo_sheet_edit_open', never: 'uo_xls_convert' },
  'uo-xls.wasm': { env: 'UO_XLS_WASM', features: 'sheet-xls', needs: 'uo_xls_convert', never: 'uo_sheet_open' },
  'uo-sheet-export.wasm': { env: 'UO_SHEET_EXPORT_WASM', features: 'sheet-export', needs: 'uo_sheet_export_open', never: 'uo_sheet_open' },
  'uo-slides.wasm': { env: 'UO_SLIDES_WASM', features: 'slides', needs: 'uo_slides_open', never: 'uo_slides_editor_new' },
  'uo-slides-editor.wasm': { env: 'UO_SLIDES_EDITOR_WASM', features: 'slides,slides-edit', needs: 'uo_slides_editor_new', never: 'uo_slides_ppt_convert' },
  'uo-slides-ppt.wasm': { env: 'UO_SLIDES_PPT_WASM', features: 'slides-ppt', needs: 'uo_slides_ppt_convert', never: 'uo_slides_open' },
  'uo-slides-export.wasm': { env: 'UO_SLIDES_EXPORT_WASM', features: 'slides-export', needs: 'uo_slides_export_open', never: 'uo_slides_open' },
};

/** Exports of a test build (tools/build-pkg.mjs TEST_EXPORT). */
const TEST_EXPORT = /(^|_)(test|selftest|memtest|bench|fixture)_|_fixture$/;

/** Where module `name` comes from: its environment variable, else core/target/pkg-wasm/<name>. */
export function moduleSource(name) {
  if (name === UI_MODULE) return path.join(ROOT, UI_VENDOR, name);
  const m = MODULES[name];
  if (!m) throw new Error(`engine-wasm: unknown module ${name}`);
  const from = process.env[m.env] ?? path.join('core', 'target', 'pkg-wasm', name);
  return path.isAbsolute(from) ? from : path.join(ROOT, from);
}

/**
 * Checks module `name` at `file` (throws): it compiles, has `needs` and not `never`, no test exports, and (instantiated with
 * imports that throw) reports the plain allocator (`uo_memory_live_bytes() === -1`, not the `count` feature). Returns its
 * sorted export names. The ribbon of universal-ui has checks of its own: the sums of its vendor.json, its licences, its ABI.
 */
export function checkModule(name, file) {
  if (name === UI_MODULE) return readUiBuild(path.dirname(file)).exports;
  const m = MODULES[name];
  let module;
  try { module = new WebAssembly.Module(readFileSync(file)); } catch (e) { throw new Error(`${file} does not compile as WebAssembly (${e.message})`); }
  const exports = WebAssembly.Module.exports(module).map((e) => e.name).sort();
  const tests = exports.filter((n) => TEST_EXPORT.test(n));
  if (tests.length) throw new Error(`${file} is a test build (exports ${tests.slice(0, 6).join(', ')}): build it with --features ${m.features}, without count/selftest`);
  if (!exports.includes(m.needs) || exports.includes(m.never)) throw new Error(`${file} is not the --features ${m.features} build (expects ${m.needs}, without ${m.never})`);
  const imports = {};
  for (const i of WebAssembly.Module.imports(module)) {
    if (i.kind !== 'function') throw new Error(`${file} imports ${i.module}.${i.name} (${i.kind}), which is not a function`);
    (imports[i.module] ??= {})[i.name] = () => { throw new Error(`import ${i.module}.${i.name} called by the check`); };
  }
  const live = new WebAssembly.Instance(module, imports).exports.uo_memory_live_bytes;
  if (typeof live !== 'function' || live() !== -1) throw new Error(`${file} has the counting allocator (a build with the count feature)`);
  return exports;
}

/** A short fingerprint of a module's ABI as the JS side sees it: the sha256 of its sorted export names. */
export const exportsDigest = (exports) => createHash('sha256').update(exports.join('\n')).digest('hex').slice(0, 16);

/** What only prepareRibbon (shared/ui) reaches, with a dynamic import. */
const UI_ENTRY = 'shared/ui/src/toolbar/engine/index.ts';

/**
 * Takes out of a build the chunk of the painted ribbon when nothing in it loads it: esbuild makes a chunk of every dynamic import it
 * reads, also of one whose code was dropped (a viewer imports the interface package and has no ribbon). The file goes, and so does
 * its output in the metafile, so the module is not shipped for it. Returns the outputs that went.
 */
export function dropUnusedRibbon(metafile, absWorkingDir) {
  const used = new Set(Object.values(metafile.outputs).flatMap((o) => o.imports.map((i) => i.path)));
  const gone = Object.entries(metafile.outputs).filter(([output, o]) => o.entryPoint && !used.has(output)
    && path.relative(ROOT, path.resolve(absWorkingDir, o.entryPoint)).replace(/\\/g, '/') === UI_ENTRY).map(([output]) => output);
  for (const output of gone) {
    for (const f of [output, `${output}.map`]) {
      rmSync(path.resolve(absWorkingDir, f), { force: true });
      delete metafile.outputs[f];
    }
  }
  return gone;
}

/**
 * The engine modules a bundle needs, by its esbuild metafile: `[{ output, dir, modules }]` with `output` relative to
 * `absWorkingDir` as esbuild writes it and `dir` the absolute folder of that output.
 */
export function engineHolders(metafile, absWorkingDir) {
  const holders = [];
  for (const [output, o] of Object.entries(metafile.outputs)) {
    if (!output.endsWith('.js')) continue;
    const modules = new Set();
    for (const [input, v] of Object.entries(o.inputs)) {
      if (!v.bytesInOutput) continue;
      const rel = path.relative(ROOT, path.resolve(absWorkingDir, input)).replace(/\\/g, '/');
      for (const m of ENGINE_WASM[rel] ?? []) modules.add(m);
    }
    if (modules.size) holders.push({ output, dir: path.dirname(path.resolve(absWorkingDir, output)), modules: [...modules].sort() });
  }
  return holders;
}

/**
 * Copies, next to every output of the bundle that holds an engine source, the modules that source loads (checked first).
 * `required` (default UO_REQUIRE_ENGINE_WASM=1) makes a missing module fatal; otherwise it is a warning. Returns
 * `[{ name, to, bytes, exports }]` for the copied modules and logs one line.
 */
export function shipEngineModules(metafile, absWorkingDir, { label = 'bundle', required = process.env.UO_REQUIRE_ENGINE_WASM === '1' } = {}) {
  dropUnusedRibbon(metafile, absWorkingDir);
  const shipped = [];
  const missing = new Set();
  for (const { dir, modules } of engineHolders(metafile, absWorkingDir)) {
    for (const name of modules) {
      if (shipped.some((s) => s.to === path.join(dir, name))) continue; // two engine chunks in one folder
      const from = moduleSource(name);
      if (!existsSync(from)) { missing.add(`${name} (${path.relative(ROOT, from)}; or ${MODULES[name].env})`); continue; }
      let exports;
      try { exports = checkModule(name, from); } catch (e) { throw new Error(`${label}: ${name}: ${e.message}`); }
      const to = path.join(dir, name);
      copyFileSync(from, to);
      shipped.push({ name, to, bytes: statSync(to).size, exports });
    }
  }
  const where = [...new Set(shipped.map((s) => path.relative(ROOT, path.dirname(s.to)).replace(/\\/g, '/')))].join(', ');
  if (missing.size) {
    const msg = `${label}: engine module(s) missing: ${[...missing].join(', ')} — cargo build -p uo-wasm --features <features> --target wasm32-unknown-unknown --profile wasm, copied to core/target/pkg-wasm (tools/lib/engine-wasm.mjs MODULES)`;
    if (required) throw new Error(msg);
    console.warn(`WARNING: ${msg}; the page shows the engine error`);
  }
  // gate W5: the PDF worker next to every output that holds js/viewer.ts (it starts `new URL('uo-pdf-worker.js', import.meta.url)`)
  const workerDirs = new Set();
  for (const [output, o] of Object.entries(metafile.outputs)) {
    if (!output.endsWith('.js')) continue;
    if (Object.entries(o.inputs).some(([input, v]) => v.bytesInOutput && path.relative(ROOT, path.resolve(absWorkingDir, input)).replace(/\\/g, '/') === PDF_WORKER_HOLDER)) {
      workerDirs.add(path.dirname(path.resolve(absWorkingDir, output)));
    }
  }
  if (workerDirs.size) {
    const esbuild = createRequire(path.join(toolsRoot(), 'write', 'package.json'))('esbuild');
    for (const dir of workerDirs) buildPdfWorkerSync(esbuild, path.join(dir, PDF_WORKER_FILE), { label });
  }
  const mb = (shipped.reduce((s, x) => s + x.bytes, 0) / 1048576).toFixed(1);
  console.log(`${label}: ${shipped.length} engine module(s), ${mb} MB${where ? ` → ${where}` : ''}${shipped.length ? ` (${shipped.map((s) => s.name).join(', ')})` : ''}`);
  return shipped;
}

/**
 * The site's live bundles (site/assets/*.js, versioned) and the engine modules each needs next to it (git-ignored, copied into
 * the published site by tools/site/build-dist.mjs from core/target/pkg-wasm). `site/assets/engine-modules.json` records, per
 * bundle, every module with the digest of its export names at bundle time: build-dist refuses a module whose exports differ
 * (the bundle's JS side would call an ABI the module no longer has — rebuild the bundle with its `build:site-live`).
 */
export const SITE_MANIFEST = path.join(ROOT, 'site', 'assets', 'engine-modules.json');

/** Records the modules `shipped` by the build of site bundle `bundle` (e.g. 'universal-office.js') in SITE_MANIFEST. */
export function recordSiteModules(bundle, shipped) {
  const manifest = existsSync(SITE_MANIFEST) ? JSON.parse(readFileSync(SITE_MANIFEST, 'utf8')) : {};
  const modules = Object.fromEntries(shipped.map((s) => [s.name, exportsDigest(s.exports)]).sort(([a], [b]) => a.localeCompare(b)));
  manifest[bundle] = modules;
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(SITE_MANIFEST, JSON.stringify(sorted, null, 2) + '\n');
}

/** The esbuild of a checkout without node_modules (a worktree): UO_TOOLS_ROOT points at one that has them (as build-pkg). */
export const toolsRoot = () => (process.env.UO_TOOLS_ROOT ? path.resolve(process.env.UO_TOOLS_ROOT) : ROOT);
