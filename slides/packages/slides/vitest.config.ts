import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Internal packages by source (as build:demo and build-pkg): the editor uses the viewer's hooks and the bar framework of
// shared/ui, which the dist/ may not have yet. The engine is the Rust module: its JS side from core/crates/uo-wasm/js (the aliases
// of tools/build-pkg.mjs) and the .wasm from UO_SLIDES_EDITOR_WASM or core/target/pkg-wasm/uo-slides-editor.wasm (the suites
// that open a presentation skip without it).
const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@universal-office/slides-viewer': src('../viewer/src/index.ts'),
      '@universal-office/ui': src('../../../shared/ui/src/index.ts'),
      '@universal-office/font-resolver': src('../../../shared/fonts/src/index.ts'),
      '@universal-office/slides-engine': src('../../../core/crates/uo-wasm/js/slides-engine.ts'),
      '@universal-office/slides-editor-engine': src('../../../core/crates/uo-wasm/js/slides-editor-engine.ts'),
      '@universal-office/slides-export-engine': src('../../../core/crates/uo-wasm/js/slides-export-engine.ts'),
    },
  },
});
