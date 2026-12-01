#!/usr/bin/env node
// The three engine modules of @universal-office/converter (rust-only plan Step 4: the converter is a JS shell over the Rust
// exporters), built as publish-packages.yml "Engine modules" does and copied to core/target/pkg-wasm/, where the converter's
// tests and tools/build-pkg.mjs look for them (or UO_CONVERTER_WASM).
//   node tools/build-converter-wasm.mjs        (npm run build:converter-wasm)
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'core');
const target = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(core, 'target');
const out = join(core, 'target', 'pkg-wasm');
mkdirSync(out, { recursive: true });
for (const kind of ['docx', 'sheet', 'slides']) {
  execFileSync('cargo', ['build', '-p', 'uo-wasm', '--no-default-features', '--features', `${kind}-export`, '--target', 'wasm32-unknown-unknown', '--profile', 'wasm'],
    { cwd: core, stdio: 'inherit' });
  copyFileSync(join(target, 'wasm32-unknown-unknown', 'wasm', 'uo_wasm.wasm'), join(out, `uo-${kind}-export.wasm`));
  console.log(`build-converter-wasm: core/target/pkg-wasm/uo-${kind}-export.wasm`);
}
