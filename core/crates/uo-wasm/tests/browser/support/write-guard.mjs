// The engine guard of the Write editor harnesses (`UO_ES_GUARD=1` on any `editor_switch*.mjs`, and `editor_switch.mjs --mode
// guard`; record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as built)"): in this repository's
// page bundle the TS engine packages (`@universal-office/docx-core`, `/docx-layout`, `/compare`, `/charts`, `/drawingml`) are
// reached through COUNTING SHIMS — every runtime export re-exported through a Proxy that counts calls, constructions and property
// reads (static members of classes included) while `globalThis.__uoGuard.on` — so a harness proves that `engine="rust"` uses none
// of them. The method of support/slides-guard.mjs (and the Sheet frontier's `sheet_element_support.mjs`). The TS side of the
// harnesses is the FROZEN element (support/write-frozen.mjs) with its own copies of the packages, so with the guard on, a count
// can only come from this repository's element. The packages' module BODIES are still evaluated when the page loads (the element
// imports them statically for its TS path, which stays behind the `engine` switch until Step 2): the guard counts uses, not loads,
// and starts after the page's entry has run.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The engine packages the Rust path must not use, and their sources (relative to the repository). */
export const GUARDED = {
  '@universal-office/docx-core': 'write/packages/docx-core/src/index.ts',
  '@universal-office/docx-layout': 'write/packages/docx-layout/src/index.ts',
  '@universal-office/compare': 'write/packages/compare/src/index.ts',
  '@universal-office/charts': 'shared/charts/src/index.ts',
  '@universal-office/drawingml': 'shared/drawingml/src/index.ts',
};

const slash = (p) => p.replace(/\\/g, '/');

/**
 * Writes one counting shim per engine package into `outDir/guard-shims` and returns the alias table that points the packages at them
 * (merge it over the bundle's own aliases). `alias`/`nodePaths` are the bundle's, used to list the exports.
 */
export async function guardAliases(esbuild, { repo, outDir, alias, nodePaths }) {
  const dir = join(outDir, 'guard-shims');
  mkdirSync(dir, { recursive: true });
  const over = {};
  for (const [pkg, rel] of Object.entries(GUARDED)) {
    const real = join(repo, rel);
    // a package deleted (rust-only Step 3): nothing can reach it
    if (!existsSync(real)) continue;
    const r = await esbuild.build({
      entryPoints: [real], bundle: true, format: 'esm', platform: 'browser', write: false, metafile: true, outdir: join(dir, 'list'),
      alias: { ...alias, [pkg]: real }, absWorkingDir: repo, nodePaths, logLevel: 'silent',
    });
    const exports = Object.values(r.metafile.outputs).find((o) => o.entryPoint)?.exports ?? [];
    const key = pkg.replace(/\W/g, '_');
    const lines = [
      `import * as __r from '${slash(real)}';`,
      'const __g = (globalThis.__uoGuard ??= { on: false, calls: new Map(), stacks: new Map() });',
      // the first stack of every name (the call site to fix), kept while the counters are on
      "const __n = (k) => { if (!__g.on) return; __g.calls.set(k, (__g.calls.get(k) ?? 0) + 1); if (!__g.stacks.has(k)) __g.stacks.set(k, (new Error().stack ?? '').split('\\n').slice(2, 9).join('\\n')); };",
      'const __w = (k, v) => {',
      "  if (typeof v === 'function') return new Proxy(v, {",
      '    apply(t, th, a) { __n(k); return Reflect.apply(t, th, a); },',
      '    construct(t, a, nt) { __n(k); return Reflect.construct(t, a, nt); },',
      // static members (`DocxPackage.load`); `prototype` is read by `extends`/`instanceof`, not a use
      "    get(t, p, r) { if (typeof p === 'string' && p !== 'prototype' && p !== 'name' && p !== 'length') __n(`${k}.${p}`); return Reflect.get(t, p, r); },",
      '  });',
      "  if (v && typeof v === 'object') return new Proxy(v, { get(t, p, r) { if (typeof p === 'string') __n(`${k}.${p}`); return Reflect.get(t, p, r); } });",
      '  return v;',
      '};',
    ];
    for (const name of exports) lines.push(name === 'default' ? `export default __w('${pkg}:default', __r.default);` : `export const ${name} = __w('${pkg}:${name}', __r.${name});`);
    const file = join(dir, `shim-${key}.mjs`);
    writeFileSync(file, `${lines.join('\n')}\n`);
    over[pkg] = file;
  }
  return over;
}

/**
 * The TS engine modules in a bundle (rust-only W4/Step 2, record uo-bindings.md "Write Rust-only (as built)"): every input of
 * every output with bytes in it, under the engine packages (the list of `tools/build-pkg.mjs` ENGINE_MODULES plus the Sheet
 * engine), relative to the repository. The Write element must bundle none: this is the guard now that it imports no engine
 * package (the counting shims below can only count 0). `root`: the directory the metafile's paths are relative to.
 */
export const ENGINE_MODULE_PATHS = [
  'write/packages/docx-core/', 'write/packages/docx-layout/', 'shared/charts/', 'shared/drawingml/', 'converter/',
  'shared/fonts/src/subset.ts', 'shared/fonts/src/eot.ts', 'shared/fonts/src/ooxml.ts',
  'sheet/packages/calc/', 'sheet/packages/sheet-core/', 'slides/packages/slides-core/',
];
export function engineModulesOf(metafile, root, repo, outputs = Object.keys(metafile.outputs)) {
  const hits = new Set();
  for (const o of outputs) {
    for (const [f, v] of Object.entries(metafile.outputs[o]?.inputs ?? {})) {
      if (!v.bytesInOutput) continue;
      const r = slash(join(root, f)).replace(`${slash(repo)}/`, '');
      if (ENGINE_MODULE_PATHS.some((m) => (m.endsWith('/') ? r.startsWith(m) : r === m))) hits.add(r);
    }
  }
  return [...hits].sort();
}

/** Page side: turns the counters on (cleared) or off, and reads them as `[name, count, first stack]`, most used first. */
export const pageGuard = {
  start: () => { const g = (globalThis.__uoGuard ??= { on: false, calls: new Map(), stacks: new Map() }); g.calls.clear(); g.stacks.clear(); g.on = true; },
  resume: () => { const g = (globalThis.__uoGuard ??= { on: false, calls: new Map(), stacks: new Map() }); g.on = true; },
  pause: () => { const g = globalThis.__uoGuard; if (g) g.on = false; },
  read: () => { const g = globalThis.__uoGuard; return g ? [...g.calls.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n, g.stacks.get(k) ?? '']) : null; },
};
