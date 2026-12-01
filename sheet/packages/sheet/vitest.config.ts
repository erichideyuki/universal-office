import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// @universal-office/ui pelo src (as barras usam o framework de shared/ui/src/toolbar, que o dist/ pode não ter ainda); o lado JS
// do motor Rust (core/crates/uo-wasm/js) pelos aliases do build:pkg. Os testes do elemento carregam `uo-sheet-editor.wasm`
// (UO_SHEET_EDITOR_WASM, senão core/target/pkg-wasm/): sem ele, são pulados.
export default defineConfig({
  resolve: {
    alias: {
      '@universal-office/ui': fileURLToPath(new URL('../../../shared/ui/src/index.ts', import.meta.url)),
      '@universal-office/sheet-engine': fileURLToPath(new URL('../../../core/crates/uo-wasm/js/sheet-engine.ts', import.meta.url)),
      '@universal-office/sheet-editor-engine': fileURLToPath(new URL('../../../core/crates/uo-wasm/js/sheet-editor-engine.ts', import.meta.url)),
    },
  },
});
