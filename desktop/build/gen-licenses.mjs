// Avisos de licença de tudo o que o app desktop embarca, em build/licenses/
// (vai para resources/licenses; o painel "Sobre" e o THIRD-PARTY-NOTICES.txt
// apontam para lá). Rodado antes do electron-builder (predist).
//
// O Electron/Chromium já vem com os seus (LICENSE.electron.txt e
// LICENSES.chromium.html, na pasta do app). Aqui: o próprio app (MPL-2.0), o motor
// de revisão (Hunspell em WebAssembly, emscripten), os dicionários, os padrões
// de hifenização, as fontes abertas embarcadas e as bibliotecas JS dentro das
// páginas dos editores. Fonte que não tem arquivo de licença no repositório
// (Poppins, Amatic SC, Material Symbols) recebe o aviso com o texto da licença
// (OFL 1.1 tirado do aviso da Carlito; Apache 2.0 de um pacote instalado).
// 0.10: also the third-party notices of the Rust engine modules the pages load (core/licenses), the hyphenation notice from
// core/crates/uo-fonts/data/hyphen; UO_TOOLS_ROOT=<checkout with node_modules> in a worktree without them.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { verifyNotices } from '../../core/tools/licenses/gen-notices.mjs';
import { generatedFontLicenses, generatedFonts } from '../../tools/lib/generated-fonts.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const repo = join(dir, '..', '..');
const out = join(dir, 'licenses');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const r = (...p) => join(repo, ...p);
const index = [];
const missing = [];
/** Copia `files` (caminhos no repo) para licenses/<sub>/ e registra no índice. */
function notice(component, license, sub, files) {
  const copied = [];
  for (const f of files) {
    const src = r(...f.split('/'));
    if (!existsSync(src)) { missing.push(f); continue; }
    const name = f.split('/').at(-1);
    mkdirSync(join(out, sub), { recursive: true });
    copyFileSync(src, join(out, sub, name));
    copied.push(`${sub}/${name}`);
  }
  index.push({ component, license, files: copied });
}
function written(component, license, sub, name, text) {
  mkdirSync(join(out, sub), { recursive: true });
  writeFileSync(join(out, sub, name), text);
  index.push({ component, license, files: [`${sub}/${name}`] });
}

// texto da OFL 1.1 (do aviso da Carlito, sem o cabeçalho dela) e da Apache 2.0
const carlito = readFileSync(r('shared', 'fonts', 'files', 'LICENSE-carlito.txt'), 'utf8');
const OFL = carlito.slice(carlito.indexOf('SIL OPEN FONT LICENSE Version 1.1'));
// as tools/build-pkg.mjs: UO_TOOLS_ROOT points at a checkout with node_modules (a worktree without them)
const tools = process.env.UO_TOOLS_ROOT ?? repo;
const require = createRequire(join(tools, 'write', 'package.json'));
let APACHE = '';
for (const pkg of ['typescript/LICENSE.txt']) {
  try { APACHE = readFileSync(require.resolve(pkg), 'utf8'); break; } catch { /* próximo */ }
}
if (!APACHE) missing.push('Apache-2.0 text (typescript/LICENSE.txt)');

// MPL-2.0 §3.2: whoever gets the app is told where the source of this version is
const SOURCE = `https://github.com/erichideyuki/universal-office/tree/v${JSON.parse(readFileSync(join(dir, '..', 'package.json'), 'utf8')).version}`;
notice('Universal Office', `Mozilla Public License 2.0 (source code: ${SOURCE})`, 'universal-office', ['LICENSE']);
// the ribbon the editor pages load (versioned in shared/ui/src/vendor): its vendor.json has the commit of the source
notice('universal-ui (ribbon of the editors, compiled to WebAssembly)', 'Mozilla Public License 2.0 (source code: https://github.com/erichideyuki/universal-ui, at the commit of vendor.json), and the notices of licences.txt', 'universal-ui',
  ['LICENSE', 'licences.txt', 'vendor.json'].map((f) => `shared/ui/src/vendor/universal-ui/${f}`));
notice('Hunspell (spell-checking engine, compiled to WebAssembly)', 'MPL 1.1 / GPL 2.0 / LGPL 2.1 (tri-license)', 'hunspell',
  ['shared/spell/src/hunspell/COPYING', 'shared/spell/src/hunspell/COPYING.LESSER', 'shared/spell/src/hunspell/COPYING.MPL']);
notice('Emscripten runtime (in the Hunspell WebAssembly build)', 'MIT / University of Illinois/NCSA', 'hunspell',
  ['shared/spell/src/hunspell/LICENSE-emscripten.txt']);
notice('Brazilian Portuguese dictionary (VERO)', 'LGPL 3.0 / MPL 1.1 (dual license)', 'dictionaries/pt-BR',
  ['shared/spell/src/dicts/README_pt_BR.txt', 'shared/spell/src/dicts/LICENSE-MPL-1.1.txt']);
notice('US English dictionary (SCOWL / Hunspell en_US)', 'SCOWL, BSD-style and WordNet licenses — see README', 'dictionaries/en-US',
  ['shared/spell/src/dicts/README_en_US.txt']);
notice('Spanish dictionary (RLA-ES)', 'GPL 3.0 / LGPL 3.0 / MPL 1.1 (tri-license)', 'dictionaries/es',
  ['shared/spell/src/dicts/LICENSE_es.md', 'shared/spell/src/dicts/README_es.txt', 'shared/spell/src/dicts/LICENSE-GPL-3.0.txt',
    'shared/spell/src/dicts/LICENSE-LGPL-3.0.txt', 'shared/spell/src/dicts/LICENSE-MPL-1.1.txt']);
notice('Hyphenation patterns (hyph-utf8)', 'per pattern file — see notice', 'hyphenation',
  ['core/crates/uo-fonts/data/hyphen/THIRD-PARTY-NOTICES.md']);
// The Rust engine (0.10: the only engine), compiled to WebAssembly in the modules the editor pages load: the third-party
// components of each module, with their licence texts, from core/licenses (generated by core/tools/licenses/gen-notices.mjs;
// verifyNotices fails when they are stale against core/Cargo.lock). The Universal Office code in them is the app's MPL-2.0.
const RUST_ARTIFACTS = {
  'uo-write.wasm': 'wasm', 'uo-write-editor.wasm': 'wasm-editor', 'uo-doc.wasm': 'wasm-doc', 'uo-compare.wasm': 'wasm-compare',
  'uo-sheet-editor.wasm': 'wasm-sheet-editor', 'uo-xls.wasm': 'wasm-xls', 'uo-sheet-export.wasm': 'wasm-sheet-export',
  'uo-slides.wasm': 'wasm-slides', 'uo-slides-editor.wasm': 'wasm-slides', 'uo-slides-ppt.wasm': 'wasm-slides-ppt',
  'uo-slides-export.wasm': 'wasm-slides-export',
};
{
  const notices = r('core', 'licenses');
  const files = new Set();
  try {
    for (const artifact of new Set(Object.values(RUST_ARTIFACTS))) {
      for (const f of verifyNotices(notices, r('core', 'Cargo.lock'), artifact)) files.add(f);
    }
  } catch (e) { missing.push(`Rust engine notices (${e.message})`); }
  for (const f of [...files].sort()) {
    mkdirSync(dirname(join(out, 'rust-engine', f)), { recursive: true });
    copyFileSync(join(notices, f), join(out, 'rust-engine', f));
  }
  index.push({
    component: `Universal Office engine (Rust, compiled to WebAssembly: ${Object.keys(RUST_ARTIFACTS).join(', ')}) — its third-party components`,
    license: 'per component — see the notice (MIT, Apache-2.0, BSD, Zlib, Unicode-3.0…)',
    files: files.size ? ['rust-engine/THIRD-PARTY-NOTICES.md', `rust-engine/texts/ (${files.size - 2} files)`] : [],
  });
}
notice('Liberation fonts (Sans, Serif, Mono)', 'SIL Open Font License 1.1', 'fonts', ['shared/fonts/files/LICENSE-liberation.txt']);
notice('Carlito font', 'SIL Open Font License 1.1', 'fonts', ['shared/fonts/files/LICENSE-carlito.txt']);
notice('Caladea font', 'Apache License 2.0', 'fonts', ['shared/fonts/files/LICENSE-caladea.txt']);
for (const [name, file, stands] of [['Shearwater', 'shearwater', 'Wingdings'], ['Shearwater 2', 'shearwater2', 'Wingdings 2'],
  ['Shearwater 3', 'shearwater3', 'Wingdings 3'], ['Skein', 'skein', 'Webdings'], ['Countersign', 'countersign', 'Symbol']]) {
  notice(`${name} font (the open stand-in for ${stands})`, 'SIL Open Font License 1.1', 'fonts', [`shared/fonts/files/LICENSE-${file}.txt`]);
}
// the generated open fonts of the other scripts (resources/fonts and fonts/cjk, desktop/package.json extraResources): the Noto
// faces of the script substitutes (npm run fonts:scripts) and the CJK slices (npm run fonts:cjk); one notice per family. Not
// generated: the build stops here (the app would draw Arabic, Thai, Japanese… with the machine's fonts or not at all)
try {
  generatedFonts(repo);
  for (const { family, spdx, path } of generatedFontLicenses(repo)) {
    notice(`${family} font (the open substitute of Office's fallback font of its script)`, spdx === 'OFL-1.1' ? 'SIL Open Font License 1.1' : spdx,
      path.includes('/cjk/') ? 'fonts/cjk' : 'fonts', [path]);
  }
} catch (e) { missing.push(e.message); }
written('Poppins font', 'SIL Open Font License 1.1', 'fonts', 'LICENSE-poppins.txt',
  `Poppins (poppins-*.woff2) — interface font of the editors\n\nCopyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins)\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n\n${OFL}`);
written('Amatic SC font', 'SIL Open Font License 1.1', 'fonts', 'LICENSE-amatic-sc.txt',
  `Amatic SC (os/amatic-sc-*.ttf) — font used by the Universal Slides sample decks\n\nCopyright 2015 The Amatic SC Project Authors (https://github.com/googlefonts/AmaticSC)\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n\n${OFL}`);
if (APACHE) {
  written('Material Symbols (icon font)', 'Apache License 2.0', 'fonts', 'LICENSE-material-symbols.txt',
    `Material Symbols (material-symbols-rounded.woff2) — icons of the editors' bars\n\nCopyright 2022 Google LLC (https://github.com/google/material-design-icons)\n\nLicensed under the Apache License, Version 2.0:\n\n${APACHE}`);
}
// The npm libraries inside the editor pages (the demo bundles: esbuild's inputs from node_modules). 0.10: pdfjs-dist went with
// the converter (the editors export through the Rust modules); fflate stays (the Write editor's embedded-sheet package).
for (const [pkg, file, license] of [
  ['fflate', 'LICENSE', 'MIT'],
  ['lit-html', 'LICENSE', 'BSD-3-Clause'], ['lit-element', 'LICENSE', 'BSD-3-Clause'], ['@lit/reactive-element', 'LICENSE', 'BSD-3-Clause'],
  ['@material/material-color-utilities', 'LICENSE', 'Apache-2.0'], ['tslib', 'LICENSE.txt', '0BSD'],
]) {
  try {
    // the package folder: by resolution (packages whose `exports` hide package.json — lit — by the write workspace's node_modules)
    let base = join(tools, 'write', 'node_modules', ...pkg.split('/'));
    try { base = dirname(require.resolve(`${pkg}/package.json`)); } catch { /* exports without ./package.json */ }
    const src = join(base, file);
    if (!existsSync(src)) throw new Error(src);
    mkdirSync(join(out, 'libraries'), { recursive: true });
    const name = `${pkg.replace('/', '__')}-${file}`;
    copyFileSync(src, join(out, 'libraries', name));
    index.push({ component: `${pkg} (JavaScript library in the editor pages)`, license, files: [`libraries/${name}`] });
  } catch { missing.push(`${pkg}/${file}`); }
}
index.push({ component: '@universal-material/web (JavaScript library in the editor pages)', license: 'MIT (declared in its package.json; the package ships no license file)', files: [] });
index.push({ component: 'Electron, Chromium and their dependencies', license: 'MIT (Electron) and the licenses listed by Chromium', files: ['../LICENSE.electron.txt', '../LICENSES.chromium.html'] });

const text = [
  'Universal Office (Beta) — third-party notices',
  '',
  'Universal Office itself is under the Mozilla Public License 2.0',
  '(universal-office/LICENSE). Its source code, under the same license, is at',
  SOURCE,
  '',
  'The app bundles the components below. Each one\'s license text is in this',
  'folder (resources/licenses), in the file(s) listed.',
  '',
  ...index.flatMap((e) => [`* ${e.component}`, `  License: ${e.license}`, ...e.files.map((f) => `  ${f}`), '']),
].join('\n');
writeFileSync(join(out, 'THIRD-PARTY-NOTICES.txt'), text);
console.log(`wrote build/licenses (${index.length} components)`);
if (missing.length) {
  console.warn(`missing license files: ${missing.join(', ')}`);
  if (process.env.CI) process.exit(1);
}
