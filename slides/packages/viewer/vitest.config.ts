import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Internal packages by source (as build:demo and build-pkg). The engine is the Rust module: its JS side from
// core/crates/uo-wasm/js (the aliases of tools/build-pkg.mjs) and the .wasm from UO_SLIDES_WASM or
// core/target/pkg-wasm/uo-slides.wasm (the suites that open a presentation skip without it).
const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@universal-office/ui': src('../../../shared/ui/src/index.ts'),
      '@universal-office/font-resolver': src('../../../shared/fonts/src/index.ts'),
      '@universal-office/slides-engine': src('../../../core/crates/uo-wasm/js/slides-engine.ts'),
    },
  },
});
