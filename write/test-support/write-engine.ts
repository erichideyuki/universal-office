// The Write components' engine for the package tests (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"):
// <universal-write> and <universal-document-viewer> run on WebAssembly only, so a test that mounts one configures the module
// first. The editor takes the session build (`--features session`, the package's `chunks/uo-write-editor.wasm`), the viewer the
// `--features write` build; a `count` build works too. Without the file the tests that need it are skipped (`hasEditorEngine`),
// the shell-only ones still run.
//   UO_WRITE_EDITOR_WASM=<session build>  UO_WRITE_WASM=<write build>  (default: core/target/pkg-wasm/uo-write{-editor}.wasm)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');

/** The editor's module (the session build). */
export const EDITOR_WASM = process.env.UO_WRITE_EDITOR_WASM ?? join(ROOT, 'core/target/pkg-wasm/uo-write-editor.wasm');
/** The viewer's module (the write build). */
export const VIEWER_WASM = process.env.UO_WRITE_WASM ?? process.env.UO_WASM_PATH ?? join(ROOT, 'core/target/pkg-wasm/uo-write.wasm');

export const hasEditorEngine = existsSync(EDITOR_WASM);
export const hasViewerEngine = existsSync(VIEWER_WASM);

/** Points the editor element at the module's bytes (one module per page: the first configuration wins). */
export function useEditorEngine(ctor: { configureEngine(source: { wasm: Uint8Array }): void }): void {
  ctor.configureEngine({ wasm: new Uint8Array(readFileSync(EDITOR_WASM)) });
}

/** Points the viewer element at the module's bytes. */
export function useViewerEngine(ctor: { configureEngine(source: { wasm: Uint8Array }): void }): void {
  ctor.configureEngine({ wasm: new Uint8Array(readFileSync(VIEWER_WASM)) });
}
