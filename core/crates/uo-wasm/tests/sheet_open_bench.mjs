// The open of `<universal-sheet>` on the fake DOM (records uo-xlsx.md "Sheet without the TS mirror (as built)", "Sheet Rust-only (as
// built)"): the time `loadXlsx` blocks, the first frame (the earlier element: the viewer opened; the Rust-only one: the session) and the
// editor session ready (views built from it), and the wasm linear memory the open keeps, for this repository's element and, with
// `--head <dir>`, an earlier element bundle (a `git archive` of `sheet/packages/sheet` and `core/crates/uo-wasm/js` unpacked in <dir>),
// alternated in one process. Node 24, medians. The Rust-only element needs no `--viewer`.
//
//   node core/crates/uo-wasm/tests/sheet_open_bench.mjs --viewer <uo-sheet.wasm> --editor <uo-sheet-editor.wasm> [--head <dir> --head-viewer <wasm>
//     --head-editor <wasm>] [--wb samples/giant-1m.xlsx] [--runs 5]
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { core, readWb, root, tsRoot } from './sheet_element_support.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const runs = Number(opt('--runs', 5));
const wbName = opt('--wb', 'samples/giant-1m.xlsx');
const out = join(core, 'target', 'sheet-perf', 'open-bench');
mkdirSync(out, { recursive: true });

function esbuild() {
  return [process.env.UO_ESBUILD, join(root, 'sheet/node_modules/esbuild/bin/esbuild'), 'D:/Projects/OfficeNext/sheet/node_modules/esbuild/bin/esbuild'].filter(Boolean).find((p) => existsSync(p));
}
/**
 * Bundles the element of `src` (`sheet/packages/sheet/src`) with the engine glue of `glue` (`core/crates/uo-wasm/js`). The TS engine
 * packages (only an earlier `--head` element imports them) come from the frozen root: they left this repository (rust-only plan Step 3).
 */
function bundle(name, src, glue) {
  const alias = {
    '@universal-office/sheet-core': join(tsRoot, 'sheet/packages/sheet-core/src/index.ts'),
    '@universal-office/sheet-calc': join(tsRoot, 'sheet/packages/calc/src/index.ts'),
    '@universal-office/font-resolver': join(root, 'shared/fonts/src/index.ts'),
    '@universal-office/ui': join(root, 'shared/ui/src/index.ts'),
    '@universal-office/charts': join(tsRoot, 'shared/charts/src/index.ts'),
    '@universal-office/drawingml': join(tsRoot, 'shared/drawingml/src/index.ts'),
    '@universal-office/slides-core': join(tsRoot, 'slides/packages/slides-core/src/index.ts'),
    '@universal-office/converter': join(root, 'converter/packages/converter/src/index.ts'),
    '@universal-office/sheets-processing': join(tsRoot, 'sheet/packages/sheet-core/src/core.ts'),
    '@universal-office/docs-processing': join(tsRoot, 'converter/packages/docs-processing/src/index.ts'),
    '@universal-office/slides-processing': join(tsRoot, 'converter/packages/slides-processing/src/index.ts'),
    '@universal-office/docx-core': join(tsRoot, 'write/packages/docx-core/src/index.ts'),
    '@universal-office/docx-layout': join(tsRoot, 'write/packages/docx-layout/src/index.ts'),
    '@universal-office/spell': join(root, 'shared/spell/src/index.ts'),
    '@universal-office/sheet-engine': join(glue, 'sheet-engine.ts'),
    '@universal-office/sheet-editor-engine': join(glue, 'sheet-editor-engine.ts'),
    vitest: join(core, 'crates/uo-xlsx/js/harness/vitest-shim.mjs'),
  };
  const nodePaths = ['D:/Projects/OfficeNext/sheet/node_modules', 'D:/Projects/OfficeNext/write/node_modules', 'D:/Projects/OfficeNext/shared/ui/node_modules'].filter((p) => existsSync(p));
  const file = join(out, `${name}.mjs`);
  execFileSync(process.execPath, [esbuild(), join(src, 'universal-sheet.ts'), '--bundle', '--format=esm', '--platform=node', '--log-level=error', '--loader:.mjs=js', '--external:pdfjs-dist', '--external:pdfjs-dist/*',
    ...Object.entries(alias).map(([k, v]) => `--alias:${k}=${v}`), `--outfile=${file}`], { cwd: join(root, 'sheet/packages/sheet'), stdio: 'inherit', env: { ...process.env, NODE_PATH: nodePaths.join(';') } });
  return file;
}

const domFile = join(out, 'dom.mjs');
execFileSync(process.execPath, [esbuild(), join(tsRoot, 'write/test-support/fake-dom.ts'), '--bundle', '--format=esm', '--platform=node', '--log-level=error', `--alias:vitest=${join(core, 'crates/uo-xlsx/js/harness/vitest-shim.mjs')}`, `--outfile=${domFile}`], { stdio: 'inherit' });
const dom = (await import(pathToFileURL(domFile).href)).installFakeDom();
dom.customElements.define('u-ripple', class extends globalThis.HTMLElement {});
const define = dom.customElements.define;
dom.customElements.define = (n, c) => (dom.customElements.get(n) ? undefined : define.call(dom.customElements, n, c));

// the wasm instances of each side (their linear memory is what the open keeps)
const instancesOf = new Map();
const realInstantiate = WebAssembly.instantiate;
WebAssembly.instantiate = async (...a) => {
  const r = await realInstantiate.apply(WebAssembly, a);
  const inst = r instanceof WebAssembly.Instance ? r : r.instance;
  const side = globalThis.__benchSide;
  if (side) { const l = instancesOf.get(side) ?? []; l.push(inst); instancesOf.set(side, l); }
  return r;
};
const wasmBytes = (side) => (instancesOf.get(side) ?? []).reduce((n, i) => n + (i.exports.memory?.buffer.byteLength ?? 0), 0);

const sides = [{ name: 'now', src: join(root, 'sheet/packages/sheet/src'), glue: join(core, 'crates/uo-wasm/js'), viewer: opt('--viewer'), editor: opt('--editor') }];
if (opt('--head')) sides.push({ name: 'head', src: join(resolve(opt('--head')), 'sheet/packages/sheet/src'), glue: join(resolve(opt('--head')), 'core/crates/uo-wasm/js'), viewer: opt('--head-viewer'), editor: opt('--head-editor') });
for (const s of sides) {
  s.mod = await import(pathToFileURL(bundle(`sheet-${s.name}`, s.src, s.glue)).href);
  const viewer = s.viewer ? new Uint8Array(readFileSync(s.viewer)) : undefined, editor = new Uint8Array(readFileSync(s.editor));
  // the Rust-only element takes the editor module as `wasm`; the earlier element (viewer first) its viewer as `wasm`
  s.mod.UniversalSheetElement.configureEngine(viewer ? { wasm: viewer, calcWasm: editor } : { wasm: editor });
  s.mod.UniversalSheetElement.configureEditor({ wasm: editor });
  s.samples = { load: [], frame: [], editor: [], mem: [] };
}
const bytes = readWb(wbName);
const tick = () => new Promise((r) => setTimeout(r, 0));
for (let k = 0; k < runs + 1; k++) {
  for (const s of sides) {
    globalThis.__benchSide = s.name;
    const el = new s.mod.UniversalSheetElement();
    el.setAttribute('engine', 'rust');
    el.setAttribute('formula-locale', 'pt-BR');
    dom.document.body.appendChild(el);
    const t0 = performance.now();
    void Promise.resolve(el.loadXlsx(bytes)).catch(() => {});
    const tLoad = performance.now() - t0;
    let tFrame = 0, tEditor = 0;
    // the earlier element: the viewer's frame first (`rustBook`), then the editor (`rustEditor`); the Rust-only one: the session
    for (let i = 0; i < 60000; i++) {
      await tick();
      const views = (el.views?.length ?? 0) > 0;
      if (!tFrame && (el.rustBook || el.session) && views) tFrame = performance.now() - t0;
      if ((el.rustEditor || el.session) && views) { tEditor = performance.now() - t0; break; }
    }
    if (!tFrame) tFrame = tEditor;
    s.samples.mem.push(wasmBytes(s.name));
    el.remove();
    await tick();
    if (k > 0) { s.samples.load.push(tLoad); s.samples.frame.push(tFrame); s.samples.editor.push(tEditor); }
  }
}
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const mib = (n) => (n / 1048576).toFixed(1);
const lines = [`open of ${wbName} (fake DOM, Node ${process.version}, ${runs} runs, medians ms): loadXlsx blocks / first frame / editor ready; wasm linear memory after the open (MiB, max)`];
for (const s of sides) lines.push(`  ${s.name}: ${med(s.samples.load).toFixed(1)} / ${med(s.samples.frame).toFixed(1)} / ${med(s.samples.editor).toFixed(1)}; ${mib(Math.max(...s.samples.mem))} MiB in ${(instancesOf.get(s.name) ?? []).length} instance(s)`);
console.log(lines.join('\n'));
writeFileSync(join(out, 'result.txt'), lines.join('\n') + '\n');
