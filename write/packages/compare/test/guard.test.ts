// Guard (rust-only plan W5): the <universal-write-diff> element and the compareDocx/diffDocx/loadView API use NO module of
// the TS engines. The package is bundled with esbuild (the published build: splitting, the engine chunk included) with
// `@universal-office/docx-core`, `/docx-layout`, `/charts` and `/drawingml` aliased to COUNTING SHIMS (every export a Proxy
// that counts reads, calls and constructions into `globalThis.__uoGuard`): the bundle's inputs hold no file of those packages
// and no shim, and the routines of the element and the API run with the counters at 0. Self-check: an entry that imports
// docx-core through the same aliases is counted. esbuild comes from this checkout's write/node_modules (or UO_TOOLS_ROOT's).
import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installFakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { docx, HAS_WASM, p, tbl, wasmBytes } from './docx.js';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const TOOLS = process.env['UO_TOOLS_ROOT'] ?? REPO;
const HAS_ESBUILD = existsSync(join(TOOLS, 'write', 'node_modules', 'esbuild'));

/** The engine packages and their source folders. */
const ENGINES: Record<string, string> = {
  '@universal-office/docx-core': 'write/packages/docx-core',
  '@universal-office/docx-layout': 'write/packages/docx-layout',
  '@universal-office/charts': 'shared/charts',
  '@universal-office/drawingml': 'shared/drawingml',
};

/** A shim module: a Proxy namespace whose every member counts its uses. */
const shim = (name: string): string => `
const count = (what) => { const g = (globalThis.__uoGuard ??= {}); g[what] = (g[what] ?? 0) + 1; };
const member = (key) => new Proxy(function () {}, {
  get(_t, k) { count(${JSON.stringify(name)} + '.' + String(key) + '.' + String(k)); return member(String(key) + '.' + String(k)); },
  apply() { count(${JSON.stringify(name)} + '.' + String(key) + '()'); return undefined; },
  construct() { count('new ' + ${JSON.stringify(name)} + '.' + String(key)); return {}; },
});
export const DocxPackage = member('DocxPackage');
export const readFullDocument = member('readFullDocument');
export const finalBlocks = member('finalBlocks');
export const blankDocxPackage = member('blankDocxPackage');
export const layoutDocument = member('layoutDocument');
export const renderChart = member('renderChart');
export const applyColorMods = member('applyColorMods');
`;

describe.skipIf(!HAS_ESBUILD || !HAS_WASM)('guard: no TS engine module', () => {
  it('the bundle holds none, the element and the API use none, and the shims see a TS import', async () => {
    const esbuild = createRequire(join(TOOLS, 'write', 'package.json'))('esbuild') as typeof import('esbuild');
    const dir = mkdtempSync(join(tmpdir(), 'uo-compare-guard-'));
    const shims: Record<string, string> = {};
    for (const name of Object.keys(ENGINES)) {
      const f = join(dir, `shim-${name.split('/')[1]}.mjs`);
      writeFileSync(f, shim(name));
      shims[name] = f;
    }
    const alias = { ...shims, '@universal-office/ui': join(REPO, 'shared/ui/src/index.ts'), '@universal-office/font-resolver': join(REPO, 'shared/fonts/src/index.ts') };
    const built = await esbuild.build({
      entryPoints: { index: join(REPO, 'write/packages/compare/src/index.ts') },
      outdir: join(dir, 'pkg'), bundle: true, format: 'esm', platform: 'neutral', splitting: true, metafile: true,
      chunkNames: 'chunks/[name]-[hash]', alias, logLevel: 'error', mainFields: ['module', 'main'],
    });
    const inputs = Object.keys(built.metafile.inputs).map((f) => resolve(REPO, f));
    const engineFiles = inputs.filter((f) => Object.values(ENGINES).some((d) => f.startsWith(join(REPO, d) + sep)));
    const shimFiles = inputs.filter((f) => Object.values(shims).includes(f));
    expect(engineFiles).toEqual([]);
    expect(shimFiles).toEqual([]);

    // the routines, with the counters on
    const dom = installFakeDom();
    (globalThis as { __uoGuard?: Record<string, number> }).__uoGuard = {};
    const pkg = await import(pathToFileURL(join(dir, 'pkg', 'index.js')).href);
    pkg.configureCompare(wasmBytes());
    const a = docx(p('one two') + tbl([['a', 'b'], ['c', 'd']]) + p('same', '<w:b/>'));
    const b = docx(p('one three') + tbl([['a', 'b'], ['x', 'y'], ['c', 'd']]) + p('same'));
    const view = await pkg.compareDocx(a, b);
    await pkg.diffDocx(a, b, { algorithm: 'myers', intraWord: false });
    await expect(pkg.compareDocx(a, new Uint8Array(3))).rejects.toBeInstanceOf(pkg.CompareError);
    const el = new (dom.customElements.get('universal-write-diff')!)() as unknown as HTMLElement & Record<string, (...x: unknown[]) => unknown>;
    el.setAttribute('lang', 'en');
    dom.document.body.appendChild(el as unknown as FakeNode);
    await el['loadPair']!(a, b, { leftLabel: 'A', rightLabel: 'B' });
    el.setAttribute('view', 'diffs');
    el['loadView']!(view);
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect((el as unknown as { shadowRoot: ShadowRoot }).shadowRoot.textContent).toContain('2 changed');
    (el as unknown as FakeNode).remove();
    expect((globalThis as { __uoGuard?: Record<string, number> }).__uoGuard).toEqual({});

    // self-check: the same aliases do count a TS import
    const self = join(dir, 'self.mjs');
    writeFileSync(self, `import { DocxPackage, readFullDocument } from '@universal-office/docx-core';\nexport const use = () => readFullDocument(DocxPackage.load(new Uint8Array(0)));\n`);
    await esbuild.build({ entryPoints: [self], outfile: join(dir, 'self-out.mjs'), bundle: true, format: 'esm', platform: 'neutral', alias, logLevel: 'error' });
    (await import(pathToFileURL(join(dir, 'self-out.mjs')).href)).use();
    const seen = (globalThis as { __uoGuard?: Record<string, number> }).__uoGuard ?? {};
    expect(Object.keys(seen).length).toBeGreaterThan(0);
    console.log(`guard: ${inputs.length} bundle inputs, 0 engine files; element + API uses 0; self-check counted ${JSON.stringify(seen)}`);
  }, 120_000);
});
