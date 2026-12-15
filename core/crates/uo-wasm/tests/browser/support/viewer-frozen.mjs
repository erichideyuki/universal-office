// The TS side of the viewer harness (`viewer_switch.mjs`), built from the FROZEN reference (`UO_TS_ROOT`, default
// `clickcompliance-docx`; record core/docs/modules/uo-bindings.md "Write viewer and .doc without the TS engine (as built)"): the
// frozen `<universal-document-viewer>` with the frozen packages (docx-core, docx-layout, drawingml, charts, fonts, ui), bundled into
// the same page as this repository's element, plus the frozen `renderPdf`/`pdfNavigation` for the PDF facet. The frozen element is
// defined as `universal-document-viewer-ts` (a load-time rename of its `customElements.define`), so both bundles live side by side.
// Nothing of this repository's TS packages is in that bundle, so the in-repo engine packages serve only this repository's element
// (what the guard counts). The method of support/slides-frozen.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const slash = (p) => p.replace(/\\/g, '/');

/** The default frozen root of the Write harnesses. */
export const FROZEN_ROOT = 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx';

/** The alias table of the frozen root (its packages by source). */
export function frozenAlias(root) {
  const S = (p) => join(root, p);
  return {
    '@universal-office/font-resolver': S('shared/fonts/src/index.ts'),
    '@universal-office/charts': S('shared/charts/src/index.ts'),
    '@universal-office/drawingml': S('shared/drawingml/src/index.ts'),
    '@universal-office/ui': S('shared/ui/src/index.ts'),
    '@universal-office/docx-core': S('write/packages/docx-core/src/index.ts'),
    '@universal-office/docx-layout': S('write/packages/docx-layout/src/index.ts'),
    '@universal-office/converter': S('converter/packages/converter/dist/index.js'),
  };
}

const DEFINE = "if (!customElements.get('universal-document-viewer')) customElements.define('universal-document-viewer', ";
const DEFINE_TS = "if (!customElements.get('universal-document-viewer-ts')) customElements.define('universal-document-viewer-ts', ";

/** esbuild plugin: the frozen viewer under its `-ts` name (only the `customElements.define` line of the frozen source). */
function renameElement(root) {
  const file = slash(join(root, 'write/packages/viewer/src/universal-document-viewer.ts'));
  return {
    name: 'frozen-viewer-name',
    setup(b) {
      b.onLoad({ filter: /universal-document-viewer\.ts$/ }, (args) => {
        if (slash(args.path) !== file) return undefined;
        const src = readFileSync(args.path, 'utf8');
        if (!src.includes(DEFINE)) throw new Error(`frozen rename: the define line is not in ${args.path}`);
        return { contents: src.split(DEFINE).join(DEFINE_TS), loader: 'ts' };
      });
    },
  };
}

/** Builds `<out>/frozen.js`: the frozen viewer class as `TsViewer`, the frozen `renderPdf` and `pdfNavigation`. */
export async function buildFrozenViewer(esbuild, { root, outDir, out }) {
  const entry = join(outDir, 'frozen-entry.mjs');
  writeFileSync(entry, [
    `export { UniversalDocumentViewerElement as TsViewer } from '${slash(join(root, 'write/packages/viewer/src/index.ts'))}';`,
    `export { renderPdf as tsRenderPdf, pdfNavigation as tsPdfNavigation } from '${slash(join(root, 'write/packages/docx-layout/src/index.ts'))}';`,
  ].join('\n') + '\n');
  await esbuild.build({
    entryPoints: { frozen: entry }, outdir: out, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', splitting: true,
    chunkNames: 'chunks/frozen-[name]-[hash]', minify: true, legalComments: 'none', alias: frozenAlias(root), absWorkingDir: root,
    plugins: [renameElement(root)], nodePaths: [join(root, 'write/node_modules')], logLevel: 'error',
  });
}
