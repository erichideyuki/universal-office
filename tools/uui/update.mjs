#!/usr/bin/env node
// Brings a build of universal-ui (its bindings/web/build.mjs) into shared/ui/src/vendor/universal-ui, where the ribbon engine of the
// bars is loaded from. The build says what it is in its vendor.json: repository, commit, whether it had changes that no commit has
// (`dirty`), version of the contract (`abi`) and the sha256 of each file. Nothing is written until all of it was read and agrees,
// so a build that is being made at that moment is refused and not taken by halves.
//
//   node tools/uui/update.mjs <folder of the build>     takes it
//   node tools/uui/update.mjs --check                   checks what is here (also done by every bundle that ships the module)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const VENDOR = 'shared/ui/src/vendor/universal-ui';
export const MODULE = 'uui-web.wasm';
/** The texts that go with every copy of the module. */
export const NOTICES = ['LICENSE', 'licences.txt', 'vendor.json'];
/** What a build has to have besides the other files its vendor.json names. */
const NEEDED = [MODULE, 'index.js', 'index.d.ts', 'LICENSE', 'licences.txt'];

/** The version of the contract the adapter was written for. */
export function adapterAbi(root = ROOT) {
  const m = /export const ABI = (\d+);/.exec(readFileSync(path.join(root, 'shared/ui/src/toolbar/engine/contract.ts'), 'utf8'));
  if (!m) throw new Error('contract.ts does not say its ABI');
  return +m[1];
}

/** Checks the module by itself: it compiles, asks the page only for functions, and answers `abi`. Returns the names of its exports, sorted. */
export function checkUiModule(bytes, abi = adapterAbi()) {
  let module;
  try { module = new WebAssembly.Module(bytes); } catch (e) { throw new Error(`${MODULE} does not compile as WebAssembly (${e.message})`); }
  const imports = {};
  for (const i of WebAssembly.Module.imports(module)) {
    if (i.kind !== 'function') throw new Error(`${MODULE} imports ${i.module}.${i.name} (${i.kind}), which is not a function`);
    (imports[i.module] ??= {})[i.name] = () => { throw new Error(`import ${i.module}.${i.name} called by the check`); };
  }
  const { uui_abi: answer } = new WebAssembly.Instance(module, imports).exports;
  if (typeof answer !== 'function') throw new Error(`${MODULE} is not the ribbon of universal-ui (no uui_abi)`);
  if (answer() !== abi) throw new Error(`${MODULE} has version ${answer()} of the contract, and the adapter version ${abi}`);
  return WebAssembly.Module.exports(module).map((e) => e.name).sort();
}

/** Reads the build in `dir` and checks it whole (throws). Returns its vendor.json, its files (name → bytes) and the exports of the module. */
export function readBuild(dir, abi = adapterAbi()) {
  const at = path.join(dir, 'vendor.json');
  if (!existsSync(at)) throw new Error(`${dir} is not a build of universal-ui (no vendor.json)`);
  const manifest = readFileSync(at);
  let vendor;
  try { vendor = JSON.parse(manifest.toString('utf8')); } catch (e) { throw new Error(`vendor.json: ${e.message}`); }
  if (!vendor.repository || !/^[0-9a-f]{40,64}$/.test(vendor.commit ?? '') || typeof vendor.dirty !== 'boolean' || !vendor.files) throw new Error('vendor.json does not say where the build is from');
  if (vendor.abi !== abi) throw new Error(`the build has version ${vendor.abi} of the contract, and the adapter version ${abi}`);
  const files = new Map();
  for (const name of NEEDED) if (!vendor.files[name]) throw new Error(`the build has no ${name}`);
  for (const [name, sum] of Object.entries(vendor.files)) {
    if (!/^[\w-]+(\.[\w-]+)*$/.test(name)) throw new Error(`vendor.json names ${name}, which is not a file of the folder`);
    const file = path.join(dir, name);
    if (!existsSync(file)) throw new Error(`the build has no ${name}`);
    const bytes = readFileSync(file);
    if (createHash('sha256').update(bytes).digest('hex') !== sum) throw new Error(`${name} is not the file of vendor.json (sha256 differs)`);
    files.set(name, bytes);
  }
  if (!files.get('LICENSE').toString('utf8').startsWith('Mozilla Public License Version 2.0')) throw new Error('LICENSE is not the text of the MPL-2.0');
  if (!files.get('licences.txt').toString('utf8').trim()) throw new Error('licences.txt is empty');
  const exports = checkUiModule(files.get(MODULE), abi);
  files.set('vendor.json', manifest);
  return { vendor, files, exports };
}

/** Takes the build in `from` to `to`; what is not of it goes. */
export function update(from, to = path.join(ROOT, VENDOR), abi = adapterAbi()) {
  const build = readBuild(from, abi);
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(to)) if (!build.files.has(name)) rmSync(path.join(to, name), { recursive: true });
  for (const [name, bytes] of build.files) writeFileSync(path.join(to, name), bytes);
  return build;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [arg] = process.argv.slice(2);
  if (!arg) { console.error('usage: update.mjs <folder of the build> | --check'); process.exit(2); }
  try {
    const { vendor, files } = arg === '--check' ? readBuild(path.join(ROOT, VENDOR)) : update(path.resolve(arg));
    const kb = Math.round(files.get(MODULE).length / 1024);
    console.log(`universal-ui ${vendor.commit.slice(0, 12)}${vendor.dirty ? ' (with changes that no commit has: not for a release)' : ''}, contract ${vendor.abi}, ${files.size} files, ${MODULE} ${kb} KB`);
  } catch (e) {
    console.error(`uui: ${e.message}`);
    process.exit(1);
  }
}
