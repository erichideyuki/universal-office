// The TS side of the Slides element harnesses, built from the FROZEN reference (`UO_TS_ROOT`, default `ts-ref-092`; record
// core/docs/modules/uo-bindings.md "Slides without the TS model (as built)"): the frozen `<universal-slides>` and
// `<universal-slides-viewer>` with the frozen packages (slides-core, charts, drawingml, fonts, ui, the vendored converter), bundled
// into the same page as this repository's elements. The frozen elements are defined as `universal-slides-ts` and
// `universal-slides-viewer-ts` (a load-time rename of their `customElements.define`), so both bundles live side by side; the page
// creates them with `new` from the exported classes. Nothing of this repository's TS packages is in that bundle; since the Rust-only
// step (wave C1) this is the ONLY TS side of the harnesses (serve mode included): this repository has no TS Slides element any more.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const slash = (p) => p.replace(/\\/g, '/');

/** The alias table of the frozen root (its packages by source). */
export function frozenAlias(root) {
  const S = (p) => join(root, p);
  return {
    '@universal-office/font-resolver': S('shared/fonts/src/index.ts'),
    '@universal-office/ui': S('shared/ui/src/index.ts'),
    '@universal-office/charts': S('shared/charts/src/index.ts'),
    '@universal-office/drawingml': S('shared/drawingml/src/index.ts'),
    '@universal-office/slides-core': S('slides/packages/slides-core/src/index.ts'),
    '@universal-office/slides-viewer': S('slides/packages/viewer/src/index.ts'),
  };
}

/** esbuild plugin: the frozen elements under `-ts` names (only the two `customElements.define` lines of the frozen sources). */
function renameElements(root) {
  const files = new Set([slash(join(root, 'slides/packages/slides/src/universal-slides.ts')), slash(join(root, 'slides/packages/viewer/src/universal-slides-viewer.ts'))]);
  return {
    name: 'frozen-element-names',
    setup(b) {
      b.onLoad({ filter: /universal-slides(-viewer)?\.ts$/ }, (args) => {
        if (!files.has(slash(args.path))) return undefined;
        const src = readFileSync(args.path, 'utf8')
          .replace("customElements.define('universal-slides', ", "customElements.define('universal-slides-ts', ")
          .replace("customElements.define('universal-slides-viewer', ", "customElements.define('universal-slides-viewer-ts', ");
        return { contents: src, loader: 'ts' };
      });
    },
  };
}

/**
 * Builds `<out>/frozen.js`: the frozen editor class as `TsSlides`, the frozen viewer class as `TsViewer`, the frozen
 * `PptxPackage` as `TsPptxPackage` (a zip reader for the harness's own facets). `supported`: esbuild's (serve `?v8math=1` lowers `**`).
 */
export async function buildFrozen(esbuild, { root, outDir, out, supported }) {
  const entry = join(outDir, 'frozen-entry.mjs');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(entry, [
    `export { UniversalSlidesElement as TsSlides } from '${slash(join(root, 'slides/packages/slides/src/index.ts'))}';`,
    `export { UniversalSlidesViewerElement as TsViewer } from '${slash(join(root, 'slides/packages/viewer/src/index.ts'))}';`,
    `export { PptxPackage as TsPptxPackage } from '${slash(join(root, 'slides/packages/slides-core/src/index.ts'))}';`,
  ].join('\n') + '\n');
  await esbuild.build({
    entryPoints: { frozen: entry }, outdir: out, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', splitting: true,
    chunkNames: 'chunks/frozen-[name]-[hash]', minify: true, legalComments: 'none', alias: frozenAlias(root), absWorkingDir: root,
    external: ['pdfjs-dist', 'pdfjs-dist/*'], plugins: [renameElements(root)], ...(supported ? { supported } : {}),
    nodePaths: [join(root, 'slides/node_modules'), join(root, 'write/node_modules'), join(root, 'sheet/node_modules')], logLevel: 'warning',
  });
}
