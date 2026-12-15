// The TS side of the Write editor harnesses (`editor_switch*.mjs`), built from the FROZEN reference (`UO_TS_ROOT`, default
// `clickcompliance-docx`; record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as built)"): the
// frozen `<universal-write>` with the frozen packages (docx-core, docx-layout, drawingml, charts, compare, fonts, ui, spell, the
// converter's dist), bundled into the same page as this repository's element. The frozen element is defined as
// `universal-write-ts` (and its viewer/diff as `universal-document-viewer-ts`/`universal-write-diff-ts`): a load-time rename of
// the `customElements` lines and of the element-name checks of the frozen chrome, so both bundles live side by side. Nothing of
// this repository's TS packages is in that bundle, so the in-repo engine packages serve only this repository's element (what the
// guard counts). The method of support/slides-frozen.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const slash = (p) => p.replace(/\\/g, '/');

/** The default frozen root of the Write harnesses. */
export const FROZEN_WRITE_ROOT = 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx';

/** The alias table of the frozen root (its packages by source). */
export function frozenAlias(root) {
  const S = (p) => join(root, p);
  return {
    '@universal-office/font-resolver': S('shared/fonts/src/index.ts'),
    '@universal-office/charts': S('shared/charts/src/index.ts'),
    '@universal-office/drawingml': S('shared/drawingml/src/index.ts'),
    '@universal-office/ui': S('shared/ui/src/index.ts'),
    '@universal-office/spell': S('shared/spell/src/index.ts'),
    '@universal-office/spell-sources': S('shared/spell/src/sources.ts'),
    '@universal-office/docx-core': S('write/packages/docx-core/src/index.ts'),
    '@universal-office/docx-layout': S('write/packages/docx-layout/src/index.ts'),
    '@universal-office/compare': S('write/packages/compare/src/index.ts'),
    '@universal-office/collation': S('sheet/packages/calc/src/collation.ts'),
    '@universal-office/converter': S('converter/packages/converter/dist/index.js'),
  };
}

/** The renames of the frozen sources (file suffix → [from, to] pairs); every pair must match once at least. */
const RENAMES = {
  'write/packages/editor/src/universal-write.ts': [
    ["if (!customElements.get('universal-write')) customElements.define('universal-write', ", "if (!customElements.get('universal-write-ts')) customElements.define('universal-write-ts', "],
  ],
  'write/packages/editor/src/chrome.ts': [
    ["n.localName === 'universal-write')", "n.localName === 'universal-write-ts')"],
    ["document.querySelectorAll('universal-write[topbar]')", "document.querySelectorAll('universal-write-ts[topbar]')"],
    ["document.createElement('universal-write-diff')", "document.createElement('universal-write-diff-ts')"],
  ],
  'write/packages/viewer/src/universal-document-viewer.ts': [
    ["if (!customElements.get('universal-document-viewer')) customElements.define('universal-document-viewer', ", "if (!customElements.get('universal-document-viewer-ts')) customElements.define('universal-document-viewer-ts', "],
  ],
  'write/packages/compare/src/universal-write-diff.ts': [
    ["customElements.define('universal-write-diff', ", "customElements.define('universal-write-diff-ts', "],
    ["customElements.get('universal-write-diff')", "customElements.get('universal-write-diff-ts')"],
  ],
};

/** esbuild plugin: the frozen elements under `-ts` names. */
function renameElements(root) {
  const files = new Map(Object.entries(RENAMES).map(([f, pairs]) => [slash(join(root, f)), pairs]));
  return {
    name: 'frozen-write-element-names',
    setup(b) {
      b.onLoad({ filter: /(universal-write|chrome|universal-document-viewer|universal-write-diff)\.ts$/ }, (args) => {
        const pairs = files.get(slash(args.path));
        if (!pairs) return undefined;
        let src = readFileSync(args.path, 'utf8');
        for (const [from, to] of pairs) {
          // an optional pair (a `get` the frozen diff element may not have) is skipped; the define lines are required
          if (!src.includes(from)) {
            if (/customElements\.define/.test(from)) throw new Error(`frozen rename: '${from}' not found in ${args.path}`);
            continue;
          }
          src = src.split(from).join(to);
        }
        return { contents: src, loader: 'ts' };
      });
    },
  };
}

/**
 * Builds `<out>/frozen.js`: the frozen editor class as `TsWrite`. `extra`: module code appended to the frozen entry (the
 * harness's patch of the frozen `CommandRegistry`, resolved against the frozen packages).
 */
export async function buildFrozenWrite(esbuild, { root, outDir, out, extra = '' }) {
  const entry = join(outDir, 'frozen-entry.mjs');
  writeFileSync(entry, [
    `export { UniversalWriteElement as TsWrite } from '${slash(join(root, 'write/packages/editor/src/index.ts'))}';`,
    extra,
  ].join('\n') + '\n');
  await esbuild.build({
    entryPoints: { frozen: entry }, outdir: out, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', splitting: true,
    chunkNames: 'chunks/frozen-[name]-[hash]', minify: true, legalComments: 'none', alias: frozenAlias(root), absWorkingDir: root,
    plugins: [renameElements(root)], nodePaths: [join(root, 'write/node_modules')], logLevel: 'error',
  });
}
