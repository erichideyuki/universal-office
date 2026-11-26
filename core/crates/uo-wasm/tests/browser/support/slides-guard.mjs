// The engine guard of the Slides element harnesses (`slides_switch.mjs --mode guard`, `slides_edit_switch.mjs --mode guard`; record
// core/docs/modules/uo-bindings.md "Slides without the TS model (as built)"): in the page bundle the TS engine packages
// (`@universal-office/slides-core`, `@universal-office/charts`, `@universal-office/drawingml`) are reached through COUNTING SHIMS —
// every runtime export re-exported through a Proxy that counts calls, constructions and property reads (static members of classes
// included) while `globalThis.__uoGuard.on` — so a harness can prove that `engine="rust"` uses none of them (the method of the Sheet
// frontier's `sheet_element_support.mjs`, adapted to the browser bundles). The export lists come from esbuild's metafile of each real
// entry. The packages' module bodies are still EVALUATED when the page loads (the elements import them statically for their TS path,
// which stays behind the `engine` switch until Step 2): the guard counts uses, not loads.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The engine packages the Rust path must not use, and their sources (relative to the repository). */
export const GUARDED = {
  '@universal-office/slides-core': 'slides/packages/slides-core/src/index.ts',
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
    const r = await esbuild.build({
      entryPoints: [real], bundle: true, format: 'esm', platform: 'browser', write: false, metafile: true, outdir: join(dir, 'list'),
      alias: { ...alias, [pkg]: real }, absWorkingDir: repo, external: ['pdfjs-dist', 'pdfjs-dist/*'], nodePaths, logLevel: 'silent',
    });
    const exports = Object.values(r.metafile.outputs).find((o) => o.entryPoint)?.exports ?? [];
    const key = pkg.replace(/\W/g, '_');
    const lines = [
      `import * as __r from '${slash(real)}';`,
      'const __g = (globalThis.__uoGuard ??= { on: false, calls: new Map() });',
      'const __n = (k) => { if (__g.on) __g.calls.set(k, (__g.calls.get(k) ?? 0) + 1); };',
      'const __w = (k, v) => {',
      "  if (typeof v === 'function') return new Proxy(v, {",
      '    apply(t, th, a) { __n(k); return Reflect.apply(t, th, a); },',
      '    construct(t, a, nt) { __n(k); return Reflect.construct(t, a, nt); },',
      // static members (`PptxPackage.load`, `SlideShow.firstVisible`); `prototype` is read by `extends`/`instanceof`, not a use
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

/** Page side: turns the counters on (cleared) or off, and reads them as `[name, count]`, most used first. */
export const pageGuard = {
  start: () => { const g = (globalThis.__uoGuard ??= { on: false, calls: new Map() }); g.calls.clear(); g.on = true; },
  stop: () => { const g = globalThis.__uoGuard; if (g) g.on = false; return g ? [...g.calls.entries()].sort((a, b) => b[1] - a[1]) : null; },
};
