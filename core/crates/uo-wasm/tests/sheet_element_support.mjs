// The shared part of the `<universal-sheet>` element harnesses (`sheet_edit_element.mjs`, `sheet_export_element.mjs`; record
// core/docs/modules/uo-xlsx.md "Sheet without the TS mirror (as built)"): two bundles on ONE fake DOM — the TS side is the FROZEN
// reference element (`UO_TS_ROOT`, default the frozen worktree `clickcompliance-docx`, whose sheet packages equal `ts-ref-092`'s
// apart from the export fixes of `d0f45bc5`), the Rust side is this repository's element with its engine glue — and the guard of S1/S2:
// in the Rust bundle the engine packages (`sheet-core`, `sheet-calc`, `slides-core`, `charts`, `drawingml`) are reached through
// counting shims, so a harness can prove that no function, class or table of them is used while `engine="rust"` runs.
//
// esbuild comes from the main checkout when the worktree has no node_modules (UO_ESBUILD, else D:/Projects/OfficeNext/sheet/node_modules).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
export const core = resolve(here, '../../..');
export const root = resolve(core, '..');
/** The frozen TS reference (never edited): its element, packages and fake DOM. */
export const tsRoot = resolve(process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx');

/** The engine packages the Rust path must not use (S1/S2) and their sources in this repository. */
export const ENGINE_PACKAGES = {
  '@universal-office/sheet-core': 'sheet/packages/sheet-core/src/index.ts',
  '@universal-office/sheet-calc': 'sheet/packages/calc/src/index.ts',
  '@universal-office/slides-core': 'slides/packages/slides-core/src/index.ts',
  '@universal-office/charts': 'shared/charts/src/index.ts',
  '@universal-office/drawingml': 'shared/drawingml/src/index.ts',
};

function esbuildBin() {
  const candidates = [process.env.UO_ESBUILD, join(root, 'sheet/node_modules/esbuild/bin/esbuild'), 'D:/Projects/OfficeNext/sheet/node_modules/esbuild/bin/esbuild'].filter(Boolean);
  const bin = candidates.find((p) => existsSync(p));
  if (!bin) throw new Error('no esbuild (set UO_ESBUILD)');
  return bin;
}

/** The aliases of a source root (`base`: this repository or the frozen root). */
function aliasesOf(base, extra = {}) {
  const sp = join(base, 'sheet/packages');
  return {
    '@universal-office/sheet-core': join(sp, 'sheet-core/src/index.ts'),
    '@universal-office/sheet-calc': join(sp, 'calc/src/index.ts'),
    '@universal-office/fonts': join(base, 'shared/fonts/src/index.ts'),
    '@universal-office/ui': join(base, 'shared/ui/src/index.ts'),
    '@universal-office/charts': join(base, 'shared/charts/src/index.ts'),
    '@universal-office/drawingml': join(base, 'shared/drawingml/src/index.ts'),
    '@universal-office/slides-core': join(base, 'slides/packages/slides-core/src/index.ts'),
    '@universal-office/converter': join(base, 'converter/packages/converter/src/index.ts'),
    '@universal-office/docs-processing': join(base, 'converter/packages/docs-processing/src/index.ts'),
    '@universal-office/sheets-processing': join(base, 'converter/packages/sheets-processing/src/index.ts'),
    '@universal-office/slides-processing': join(base, 'converter/packages/slides-processing/src/index.ts'),
    '@universal-office/docx-core': join(base, 'write/packages/docx-core/src/index.ts'),
    '@universal-office/docx-layout': join(base, 'write/packages/docx-layout/src/index.ts'),
    '@universal-office/spell': join(base, 'shared/spell/src/index.ts'),
    '@universal-office/spell-sources': join(base, 'shared/spell/src/sources.ts'),
    vitest: join(core, 'crates/uo-xlsx/js/harness/vitest-shim.mjs'),
    ...extra,
  };
}

function run(entry, outfile, alias, cwd, extraArgs = []) {
  const common = ['--bundle', '--format=esm', '--platform=node', '--log-level=error', '--legal-comments=none', '--loader:.mjs=js',
    '--external:pdfjs-dist', '--external:pdfjs-dist/*', ...extraArgs, ...Object.entries(alias).map(([k, v]) => `--alias:${k}=${v}`)];
  const nodePaths = ['D:/Projects/OfficeNext/sheet/node_modules', 'D:/Projects/OfficeNext/write/node_modules', 'D:/Projects/OfficeNext/shared/ui/node_modules', 'D:/Projects/OfficeNext/shared/fonts/node_modules'].filter((p) => existsSync(p));
  const env = { ...process.env, NODE_PATH: nodePaths.join(process.platform === 'win32' ? ';' : ':') };
  execFileSync(process.execPath, [esbuildBin(), entry, ...common, `--outfile=${outfile}`], { cwd, stdio: ['ignore', 'inherit', 'inherit'], env });
}

const slash = (p) => p.replace(/\\/g, '/');

/**
 * The counting shim of an engine package: every export re-exported through `__uoGuard` (functions and classes count their calls and
 * constructions, objects count their property reads). The export list comes from esbuild's metafile of the real entry.
 */
function shimOf(pkg, real, out, alias) {
  const meta = join(out, `meta-${pkg.replace(/\W/g, '_')}.json`);
  run(real, join(out, `list-${pkg.replace(/\W/g, '_')}.mjs`), alias, dirname(real), [`--metafile=${meta}`]);
  const m = JSON.parse(readFileSync(meta, 'utf8'));
  const exports = Object.values(m.outputs).find((o) => o.entryPoint)?.exports ?? [];
  const lines = [
    `import * as __r from '${slash(real)}';`,
    'const __g = (globalThis.__uoGuard ??= { on: false, calls: new Map() });',
    'const __n = (k) => { if (__g.on) __g.calls.set(k, (__g.calls.get(k) ?? 0) + 1); };',
    'const __w = (k, v) => {',
    "  if (typeof v === 'function') return new Proxy(v, { apply(t, th, a) { __n(k); return Reflect.apply(t, th, a); }, construct(t, a, nt) { __n(k); return Reflect.construct(t, a, nt); } });",
    "  if (v && typeof v === 'object') return new Proxy(v, { get(t, p, r) { if (typeof p === 'string') __n(`${k}.${p}`); return Reflect.get(t, p, r); } });",
    '  return v;',
    '};',
  ];
  for (const name of exports) lines.push(name === 'default' ? `export default __w('${pkg}:default', __r.default);` : `export const ${name} = __w('${pkg}:${name}', __r.${name});`);
  const file = join(out, `shim-${pkg.replace(/\W/g, '_')}.mjs`);
  writeFileSync(file, lines.join('\n') + '\n');
  return file;
}

/**
 * Bundles the fake DOM (frozen root), the frozen TS element and this repository's element (each with `entryExports`, extra
 * `export … from` lines relative to its `src` directory). `guard`: the Rust bundle's engine packages go through the counting shims.
 */
export function bundleElements(out, { entryExports = [], guard = true, alias = () => ({}) } = {}) {
  mkdirSync(out, { recursive: true });
  const engine = {
    '@universal-office/sheet-engine': join(core, 'crates/uo-wasm/js/sheet-engine.ts'),
    '@universal-office/sheet-editor-engine': join(core, 'crates/uo-wasm/js/sheet-editor-engine.ts'),
  };
  // the TS side: the frozen element
  const tsAlias = aliasesOf(tsRoot, alias(tsRoot));
  const tsEntry = join(out, 'entry-ts.ts');
  const tsSrc = slash(join(tsRoot, 'sheet/packages/sheet/src'));
  writeFileSync(tsEntry, [`export * from '${tsSrc}/universal-sheet.ts';`, ...entryExports.map((l) => l.replace('@src', tsSrc)), `export { FontResolver } from '${slash(tsRoot)}/shared/fonts/src/index.ts';`].join('\n') + '\n');
  run(join(tsRoot, 'write/test-support/fake-dom.ts'), join(out, 'dom.mjs'), tsAlias, join(tsRoot, 'sheet/packages/sheet'));
  run(tsEntry, join(out, 'sheet-ts.mjs'), tsAlias, join(tsRoot, 'sheet/packages/sheet'));
  // the Rust side: this repository's element, the engine packages behind the counting shims
  const rsAlias = aliasesOf(root, { ...engine, ...alias(root) });
  if (guard) {
    const realAlias = aliasesOf(root, { ...engine, ...alias(root) });
    for (const [pkg, rel] of Object.entries(ENGINE_PACKAGES)) rsAlias[pkg] = shimOf(pkg, join(root, rel), out, realAlias);
  }
  const rsEntry = join(out, 'entry-rs.ts');
  const rsSrc = slash(join(root, 'sheet/packages/sheet/src'));
  writeFileSync(rsEntry, [`export * from '${rsSrc}/universal-sheet.ts';`, ...entryExports.map((l) => l.replace('@src', rsSrc)), `export { FontResolver } from '${slash(root)}/shared/fonts/src/index.ts';`].join('\n') + '\n');
  run(rsEntry, join(out, 'sheet-rs.mjs'), rsAlias, join(root, 'sheet/packages/sheet'));
  return { dom: join(out, 'dom.mjs'), ts: join(out, 'sheet-ts.mjs'), rs: join(out, 'sheet-rs.mjs') };
}

/** The guard's counters (`on` while the Rust side runs). */
export const guard = {
  get state() { return (globalThis.__uoGuard ??= { on: false, calls: new Map() }); },
  start() { this.state.calls.clear(); this.state.on = true; },
  stop() { this.state.on = false; },
  pause(f) { const was = this.state.on; this.state.on = false; try { return f(); } finally { this.state.on = was; } },
  async pauseAsync(f) { const was = this.state.on; this.state.on = false; try { return await f(); } finally { this.state.on = was; } },
  /** `[name, count]` of every engine export used. */
  report() { return [...this.state.calls.entries()].sort((a, b) => b[1] - a[1]); },
};

/** Loads the fake DOM and both elements (the frozen TS one defined first; the second `customElements.define` is skipped). */
export async function loadElements(b) {
  const domMod = await import(pathToFileURL(b.dom).href);
  const dom = domMod.installFakeDom();
  dom.customElements.define('u-ripple', class extends globalThis.HTMLElement {});
  const ts = await import(pathToFileURL(b.ts).href);
  const define = dom.customElements.define;
  dom.customElements.define = (n, c) => (dom.customElements.get(n) ? undefined : define.call(dom.customElements, n, c));
  const rs = await import(pathToFileURL(b.rs).href);
  return { dom, ts, rs };
}

/** The zip parts of a package (stored + deflate): name → bytes. */
export function parts(bytes) {
  const b = Buffer.from(bytes);
  let eocd = b.length - 22;
  while (eocd >= 0 && b.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const n = b.readUInt16LE(eocd + 10);
  let at = b.readUInt32LE(eocd + 16);
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const method = b.readUInt16LE(at + 10), csize = b.readUInt32LE(at + 20), nlen = b.readUInt16LE(at + 28), xlen = b.readUInt16LE(at + 30), clen = b.readUInt16LE(at + 32), off = b.readUInt32LE(at + 42);
    const name = b.toString('utf8', at + 46, at + 46 + nlen);
    const lnlen = b.readUInt16LE(off + 26), lxlen = b.readUInt16LE(off + 28);
    const data = b.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
    map.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    at += 46 + nlen + xlen + clen;
  }
  return map;
}

/** Runs `f` with console.warn/error captured: `[result, messages]`. */
export function quiet(f) {
  const w = console.warn, e = console.error;
  const msgs = [];
  console.warn = console.error = (...a) => msgs.push(a.map(String).join(' '));
  try { return [f(), msgs]; } finally { console.warn = w; console.error = e; }
}

/** `quiet` for an async `f`. */
export async function quietAsync(f) {
  const w = console.warn, e = console.error;
  const msgs = [];
  console.warn = console.error = (...a) => msgs.push(a.map(String).join(' '));
  try { return [await f(), msgs]; } finally { console.warn = w; console.error = e; }
}

/** The bytes of a harness workbook: `x1/NNNN` (uo-xlsx captures), `dr1/NNNN` (the drawing workbooks), `samples/<file>`. */
export function readWb(wb) {
  if (wb.startsWith('x1/')) return new Uint8Array(readFileSync(join(core, `crates/uo-xlsx/tests/captures/workbooks/x1/x1-${wb.slice(3)}.xlsx`)));
  if (wb.startsWith('dr1/')) return new Uint8Array(readFileSync(join(core, `crates/uo-xlsx/tests/captures/workbooks/dr1/dr1-${wb.slice(4)}.xlsx`)));
  return new Uint8Array(readFileSync(join(root, 'sheet/samples', wb.slice(8))));
}

/** The first differing position of two texts, as a short context line. */
export function diffAt(a, z, w = 70) {
  let at = 0;
  while (at < a.length && a[at] === z[at]) at++;
  return `at ${at}: ts …${a.slice(Math.max(0, at - w), at + w)} | rust …${z.slice(Math.max(0, at - w), at + w)}`;
}
