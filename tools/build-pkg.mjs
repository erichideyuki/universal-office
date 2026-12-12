#!/usr/bin/env node
/**
 * build-pkg — build de PUBLICAÇÃO: cada pacote publicado sai pronto em
 * `<pacote>/publish/` (fora do git). Publicar = `npm publish` DENTRO dessa
 * pasta. O `dist/` continua sendo a saída do tsc que os pacotes do monorepo
 * consomem entre si. Três tipos de pacote:
 *
 * PRODUTOS (os web components: write, document-viewer, compare, sheet,
 * slides-viewer, slides) — o código vem AUTOSSUFICIENTE:
 *   - index.js: ESM minificado com TODO o código dentro — os pacotes internos
 *     (@universal-office/* pelo src) e as dependências npm (Material, fflate…);
 *     produto com mais de uma entrada (`entries`) ganha um arquivo por entrada
 *     na raiz (o write: index.js = <universal-write>, viewer.js = só o
 *     <universal-document-viewer>), com os chunks compartilhados — e o build
 *     confere que a entrada extra não carrega, estaticamente, o código da principal;
 *   - chunks/: o que o código já importa sob demanda (padrões de hifenização,
 *     barra do editor, conversões raras) — baixado só quando usado;
 *   - chunks/uo-write.wasm e chunks/uo-write-editor.wasm: o motor Rust (`engine="rust"`), só o que o
 *     código carrega. Dois módulos, escolhidos pelo CONTEÚDO do bundle (não pelo nome): o do viewer
 *     (`--features write`, sem `uo_session_*`) vai nos pacotes cujo bundle importa o viewer-rust-engine
 *     (document-viewer; o write, quando só o viewer o usa); o do editor (`--features session`) vai no
 *     pacote cujo bundle importa o rust-engine do editor (write). REGRA DE ORDEM: um módulo de motor por
 *     página. O módulo do editor serve também o <universal-document-viewer> do MESMO pacote carregado
 *     DEPOIS dele (a memória do motor é uma só); um motor de viewer carregado ANTES faz o `engine="rust"`
 *     do editor falhar com erro claro. O pacote document-viewer avulso leva a própria cópia do viewer,
 *     logo o próprio módulo (e a própria memória). `shipEngineWasm` recusa build de teste (exports
 *     test/selftest/memtest/bench/fixture, alocador contador), editor sem `uo_session_open` e viewer COM ele;
 *     UO_WRITE_WASM / UO_WRITE_EDITOR_WASM dizem de onde vêm (padrão core/target/pkg-wasm/);
 *     UO_REQUIRE_ENGINE_WASM=1 torna a falta do arquivo fatal (CI); UO_TOOLS_ROOT (só desenvolvimento)
 *     pega esbuild, dts-bundle-generator e node_modules de OUTRO checkout (worktree sem node_modules);
 *   - chunks/uo-doc.wasm: o conversor de .doc (rust-only plan W1, `--features write-doc`), carregado só ao abrir um .doc, ao
 *     lado do chunk do motor do viewer e do editor (pacotes write e document-viewer); `shipDocWasm`, UO_DOC_WASM;
 *   - chunks/uo-compare.wasm: a comparação de .docx (rust-only plan W5, `--features compare`), ao lado do chunk de
 *     `write/packages/compare/src/engine.ts` (pacotes compare e write); `shipCompareWasm`, UO_COMPARE_WASM;
 *   - index.d.ts (e um .d.ts por entrada extra): tipos num arquivo só (os dos
 *     pacotes internos embutidos);
 *   - licenses/<pacote>/: os textos de licença de terceiros que os pacotes
 *     internos EMBUTIDOS no bundle declaram em `licenseFiles` no package.json;
 *   - package.json publicável + README.md + LICENSE (MIT). As únicas
 *     `dependencies` são os pacotes de DADOS deste repositório listados em
 *     `dependencies` abaixo (as fontes), sempre com a versão EXATA (sem ^).
 *
 * FONTES (`@universal-office/font-files`, shared/fonts/packages/font-files):
 * só as fontes ABERTAS (Liberation, Carlito, Caladea) e os textos de licença
 * delas, na raiz do pacote, + README. Saíram dos produtos (eram as mesmas 7 MB
 * em cada um): o host serve a pasta do pacote e aponta para ela o atributo
 * `fonts` / FontResolver.shared().configure({ baseUrl }).
 *
 * DADOS da revisão ortográfica (shared/spell/packages/*): o motor
 * (`@universal-office/spellcheck` = src/hunspell/wasm.ts do spell) e um pacote
 * por dicionário (`@universal-office/dictionary-<id>` = src/dicts/<id>.ts) —
 * index.js (um módulo ES só, sem chunks), index.d.ts, licenses/ com os
 * `licenseFiles` do package.json do pacote, README. São OPCIONAIS: o write não
 * depende deles; o host os registra (registerSpellcheck/registerDictionary) ou
 * aponta a pasta (atributo `spellcheck-url`). O build confere que nenhum
 * produto embute o motor ou um dicionário.
 *
 * BIBLIOTECA (`@universal-office/converter`, converter/packages/converter): o
 * index.js universal (browser e Node) é a casca JS (detecção, registro, fontes)
 * sobre os módulos de exportação do núcleo Rust — chunks/uo-docx-export.wasm,
 * uo-sheet-export.wasm e uo-slides-export.wasm, com os avisos de licença em
 * licenses/uo-converter-wasm/ (shipConverterWasm) — e os padrões de hifenização
 * em chunks/ (carregados sob demanda); nenhum módulo de motor TS (rust-only plan
 * Step 4). A dependência npm (pdfjs-dist, a entrada PDF) fica de fora, em
 * `dependencies`, com a faixa do package.json, mais o @universal-office/font-files
 * com a versão EXATA (as fontes abertas dos PDFs).
 *
 * Os pacotes internos (fonts, ui, spell; os motores TS saíram na 0.10: Rust é o único
 * motor) são `private` e NUNCA são publicados: só existem
 * dentro dos bundles. O bloco `publish` do package.json de cada pacote dá a
 * descrição/palavras-chave/licença do manifesto publicado; página, repositório
 * (com a pasta do pacote), issues e patrocínio são os mesmos para todos
 * (`PROJECT`, abaixo).
 *
 * Uso: node tools/build-pkg.mjs [pacote…]   (sem argumentos: todos)
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { pointToRelease } from './lib/release-links.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { verifyNotices } from '../core/tools/licenses/gen-notices.mjs';
import { PDF_WORKER_FILE, PDF_WORKER_HOLDER, buildPdfWorker } from './lib/pdf-worker.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...s) => path.join(ROOT, ...s);

/** Tipos dos pacotes de dados da revisão (o módulo só exporta constantes). */
const SPELLCHECK_DTS = `/**
 * Hunspell 1.7.2 compiled to WebAssembly, for the spell checker of <universal-write>.
 * Register it with registerSpellcheck(() => import('@universal-office/spellcheck')),
 * or serve this folder and use the editor's \`spellcheck-url\` attribute.
 */
/** Source of the emscripten ES module (default export = module factory). */
export declare const glue: string;
/** The WebAssembly binary, base64. */
export declare const wasmBase64: string;
/** Absolute URL of the engine Worker (worker.js, next to this module): no blob: needed. */
export declare const workerUrl: string;
/** Absolute URL of the emscripten glue as a file (hunspell.js, next to this module): no data:/blob: needed. */
export declare const glueUrl: string;
`;
const dictionaryDts = (id) => `/**
 * The ${id} Hunspell dictionary for the spell checker of <universal-write>.
 * Register it with registerDictionary('${id}', () => import('@universal-office/dictionary-${id.toLowerCase()}')),
 * or serve this folder and use the editor's \`spellcheck-url\` attribute.
 */
/** Contents of the .aff file (UTF-8). */
export declare const aff: string;
/** Contents of the .dic file (UTF-8). */
export declare const dic: string;
`;

/**
 * Pacotes publicados: id → pasta (package.json + README.md; a saída vai para
 * `<pasta>/publish/`). Produtos: `project` = workspace dono (de onde vêm esbuild
 * e node_modules); `entries` = entradas extras (nome do arquivo → src);
 * `dependencies` = pacotes de dados daqui que o manifesto exige (versão exata).
 * Dados: `entry` = o módulo publicado; `types` = o index.d.ts.
 */
/** The Write products may not carry the Sheet engine either (rust-only: the TS editor took the Sort collation from sheet-calc). */
const WRITE_ENGINE_EXTRA = ['sheet/packages/calc/', 'sheet/packages/sheet-core/'];

export const PRODUCTS = {
  write: {
    dir: 'write/packages/editor', project: 'write',
    entries: { viewer: 'write/packages/viewer/src/index.ts' },
    dependencies: ['font-files'],
    // rust-only (W4/Step 2): also no Sheet engine (the old Sort collation came from sheet-calc)
    rustOnly: true, engineModules: WRITE_ENGINE_EXTRA,
  },
  'document-viewer': { dir: 'write/packages/viewer', project: 'write', dependencies: ['font-files'], rustOnly: true, engineModules: WRITE_ENGINE_EXTRA },
  compare: { dir: 'write/packages/compare', project: 'write' },
  // `engineModules`: the TS engine modules this product may not carry (default ENGINE_MODULES)
  sheet: { dir: 'sheet/packages/sheet', project: 'sheet', dependencies: ['font-files'], rustOnly: true, engineModules: ['sheet/packages/sheet-core/', 'sheet/packages/calc/'] },
  'slides-viewer': { dir: 'slides/packages/viewer', project: 'slides', dependencies: ['font-files'], rustOnly: true },
  // `ambient`: module declarations of an internal package the types of this one reach (the viewer's engine surface)
  slides: { dir: 'slides/packages/slides', project: 'slides', dependencies: ['font-files'], rustOnly: true, ambient: ['slides/packages/viewer/src/slides-engine.d.ts'] },
  'font-files': { dir: 'shared/fonts/packages/font-files', kind: 'fonts' },
  spellcheck: {
    dir: 'shared/spell/packages/spellcheck', project: 'write', kind: 'data', entry: 'shared/spell/src/hunspell/package-entry.ts', types: SPELLCHECK_DTS,
    // arquivos ao lado do index.js: o Worker e o glue sobem pela URL (CSP sem blob:/data:)
    entries: { worker: 'shared/spell/src/worker-entry.ts' }, glueFile: 'hunspell.js',
  },
  'dictionary-pt-br': { dir: 'shared/spell/packages/dictionary-pt-br', project: 'write', kind: 'data', entry: 'shared/spell/src/dicts/pt-BR.ts', types: dictionaryDts('pt-BR') },
  'dictionary-en-us': { dir: 'shared/spell/packages/dictionary-en-us', project: 'write', kind: 'data', entry: 'shared/spell/src/dicts/en-US.ts', types: dictionaryDts('en-US') },
  'dictionary-es': { dir: 'shared/spell/packages/dictionary-es', project: 'write', kind: 'data', entry: 'shared/spell/src/dicts/es.ts', types: dictionaryDts('es') },
  // rust-only plan Step 4: the shell over uo-docx-export/uo-sheet-export/uo-slides-export.wasm, the open fonts from font-files
  converter: { dir: 'converter/packages/converter', project: 'converter', kind: 'library', dependencies: ['font-files'], rustOnly: true },
};

/**
 * O lado JS do motor Rust do viewer (`engine="rust"`): o alias que o viewer importa. FORA de INTERNAL de propósito: o laço
 * das licenças lê `<pacote>/package.json` de cada INTERNAL e `core/crates/uo-wasm` não é um pacote; e os tipos do viewer
 * declaram a superfície por `write/packages/viewer/src/write-engine.d.ts` (módulo ambiente), sem `paths`.
 */
export const ENGINE = {
  '@universal-office/write-engine': 'core/crates/uo-wasm/js/viewer.ts',
  // o editor (`engine="rust"`, src/rust-engine.ts) importa a sessão de edição: sem este alias o `build:pkg write` não resolve
  '@universal-office/write-session': 'core/crates/uo-wasm/js/session.mjs',
  // o viewer do Slides (`engine="rust"`, src/rust-engine.ts, frente B7): o lado JS do módulo uo-slides.wasm
  '@universal-office/slides-engine': 'core/crates/uo-wasm/js/slides-engine.ts',
  // o editor do Slides (`engine="rust"`, src/rust-editor.ts, roteamento do B8): a sessão de edição sobre o deck do viewer
  '@universal-office/slides-editor-engine': 'core/crates/uo-wasm/js/slides-editor-engine.ts',
  // the Slides exporters (`engine="rust"`, src/rust-export.ts): the JS side of uo-slides-export.wasm (PDF, HTML, Markdown)
  '@universal-office/slides-export-engine': 'core/crates/uo-wasm/js/slides-export-engine.ts',
  // o Sheet (`engine="rust"`, src/rust-engine.ts, frente C4): o lado JS do módulo uo-sheet.wasm
  '@universal-office/sheet-engine': 'core/crates/uo-wasm/js/sheet-engine.ts',
  // o editor do Sheet (`engine="rust"`, src/rust-engine.ts, frente C5b): a sessão de edição de uo-sheet-editor.wasm
  '@universal-office/sheet-editor-engine': 'core/crates/uo-wasm/js/sheet-editor-engine.ts',
};
/**
 * Os .wasm do motor (build `--profile wasm`, SEM `count` nem `selftest`): `--features write` → `chunks/uo-write.wasm` (viewer) e
 * `--features session` → `chunks/uo-write-editor.wasm` (editor). O caminho padrão NÃO é a saída do cargo (que muitas vezes
 * guarda um build de teste: S11); `checkEngineWasm` confere o conteúdo de qualquer jeito.
 */
const WRITE_WASM = () => process.env.UO_WRITE_WASM ?? 'core/target/pkg-wasm/uo-write.wasm';
const EDITOR_WASM = () => process.env.UO_WRITE_EDITOR_WASM ?? 'core/target/pkg-wasm/uo-write-editor.wasm';
/** Os fontes do lado JS do motor, por tipo de módulo (o que o bundle importa decide qual .wasm vai junto). */
const ENGINE_SOURCES = { viewer: 'write/packages/viewer/src/rust-engine.ts', editor: 'write/packages/editor/src/rust-engine.ts', slides: 'slides/packages/viewer/src/rust-engine.ts', slidesEditor: 'slides/packages/slides/src/rust-editor.ts', slidesExport: 'slides/packages/slides/src/rust-export.ts', sheet: 'sheet/packages/sheet/src/rust-engine.ts', compare: 'write/packages/compare/src/engine.ts' };

/**
 * Ferramentas de build (esbuild, dts-bundle-generator, node_modules). Normalmente `<projeto>/node_modules` deste checkout;
 * UO_TOOLS_ROOT (só desenvolvimento, inerte sem ela) aponta outro checkout que as tenha (worktree sem node_modules).
 */
const TOOLS_ROOT = process.env.UO_TOOLS_ROOT ? path.resolve(process.env.UO_TOOLS_ROOT) : null;
const TOOL_PROJECTS = ['write', 'converter', 'sheet', 'slides', 'shared/fonts', 'shared/ui', 'shared/spell'];
const toolsRequire = (project) => createRequire(path.join(TOOLS_ROOT ?? ROOT, project, 'package.json'));
const toolsNodePaths = (project) => (TOOLS_ROOT
  ? TOOL_PROJECTS.map((d) => path.join(TOOLS_ROOT, d, 'node_modules')).filter((d) => existsSync(d))
  : [p(project, 'node_modules')]);

/**
 * Pacotes internos → src (embutidos em todo bundle que os usa). Os motores TS (docx-core, docx-layout, sheet-core, sheet-calc,
 * slides-core, charts, drawingml) saíram do repositório na 0.10 (core/docs/rust-only-plan.md Step 3; a referência congelada é
 * tools/lib/frozen-ts.mjs).
 */
export const INTERNAL = {
  '@universal-office/fonts': 'shared/fonts/src/index.ts',
  '@universal-office/ui': 'shared/ui/src/index.ts',
  '@universal-office/spell': 'shared/spell/src/index.ts',
  // só o registro de onde vêm motor e dicionários (o write o exporta sem levar o SpellChecker)
  '@universal-office/spell-sources': 'shared/spell/src/sources.ts',
  '@universal-office/compare': 'write/packages/compare/src/index.ts',
  '@universal-office/slides-viewer': 'slides/packages/viewer/src/index.ts',
  // o conversor (publicado à parte, como biblioteca; na 0.10 sobre os módulos de exportação do núcleo Rust, sem leitores TS)
  '@universal-office/converter': 'converter/packages/converter/src/index.ts',
};

/** Os aliases absolutos de um bundle de produto (INTERNAL + o lado JS do motor): os labs que empacotam um componente usam estes. */
export const productAliases = () => Object.fromEntries([...Object.entries(INTERNAL), ...Object.entries(ENGINE)].map(([n, f]) => [n, p(f)]));

/** Fontes ABERTAS (OFL/Apache) que vão para o @universal-office/font-files. */
const OPEN_FONT_DIRS = ['shared/fonts/files', 'write/packages/editor/demo/fonts'];
// (+ the open stand-ins of the Office symbol fonts, regular only: Shearwater 1-3, Skein, Countersign — plan A5)
const OPEN_FONT = (f) =>
  /^(liberation(sans|serif|mono)|carlito|caladea)-[a-z]+\.ttf$/.test(f) || /^LICENSE-(liberation|carlito|caladea)\.txt$/.test(f) ||
  /^(shearwater[23]?|skein|countersign)-regular\.ttf$/.test(f) || /^LICENSE-(shearwater[23]?|skein|countersign)\.txt$/.test(f);

/** Dados da revisão: nunca dentro de um produto (são os pacotes spellcheck/dictionary-*). */
const SPELL_DATA = /[\\/]shared[\\/]spell[\\/]src[\\/](dicts|hunspell)[\\/]/;

const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** package.json do pacote + pasta publish/ limpa. */
function prepare(id) {
  const pkgDir = p(PRODUCTS[id].dir);
  const src = readJson(path.join(pkgDir, 'package.json'));
  const dist = path.join(pkgDir, 'publish');
  rmSync(dist, { recursive: true, force: true }); // publish/ só tem arquivos gerados (sem junções)
  mkdirSync(dist, { recursive: true });
  return { pkgDir, src, publish: src.publish ?? {}, dist };
}

/** dependencies do manifesto: os pacotes daqui, com a versão EXATA do repositório. */
function dependenciesOf(id) {
  const deps = PRODUCTS[id].dependencies ?? [];
  if (!deps.length) return undefined;
  return Object.fromEntries(deps.map((dep) => {
    const pkg = readJson(p(PRODUCTS[dep].dir, 'package.json'));
    return [pkg.name, pkg.version];
  }));
}

/** Metadados do projeto, iguais em todos os pacotes publicados. */
const PROJECT = {
  homepage: 'https://universaloffice.org/',
  repository: 'https://github.com/erichideyuki/universal-office',
  sponsor: 'https://github.com/sponsors/erichideyuki',
};

/** Manifesto: os campos do bloco `publish` + o que o tipo do pacote pede. */
function writeManifest(dist, src, publish, fields) {
  const manifest = {
    name: src.name,
    version: src.version,
    description: publish.description ?? src.description,
    homepage: PROJECT.homepage,
    // `directory`: o npmjs.com liga à pasta do pacote no repositório
    repository: { type: 'git', url: `git+${PROJECT.repository}.git`, directory: path.relative(ROOT, path.dirname(dist)).split(path.sep).join('/') },
    bugs: { url: `${PROJECT.repository}/issues` },
    funding: { type: 'github', url: PROJECT.sponsor },
    ...fields,
    ...(publish.keywords ? { keywords: publish.keywords } : {}),
    ...(publish.license ? { license: publish.license } : {}),
  };
  if (!manifest.dependencies) delete manifest.dependencies;
  writeFileSync(path.join(dist, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
}

/**
 * README: os GIFs moram uma vez só em site/assets/gifs (o link relativo vale no
 * repositório); no pacote eles vão para media/ e os links entre READMEs viram texto.
 * O npmjs.com só resolve link relativo com `repository` no manifesto: o GIF aponta
 * para a cópia do próprio pacote publicado no jsDelivr.
 */
function writeReadme(pkgDir, dist, src) {
  const readme = path.join(pkgDir, 'README.md');
  if (!existsSync(readme)) return false;
  let md = readFileSync(readme, 'utf8');
  let media = false;
  md = md.replace(/\]\((?:\.\.\/)+site\/assets\/gifs\/([\w.-]+\.gif)\)/g, (_, gif) => {
    mkdirSync(path.join(dist, 'media'), { recursive: true });
    copyFileSync(p('site/assets/gifs', gif), path.join(dist, 'media', gif));
    media = true;
    return `](https://cdn.jsdelivr.net/npm/${src.name}@${src.version}/media/${gif})`;
  });
  md = md.replace(/\[([^\]]+)\]\((?:\.\.\/)+[^)]*README\.md[^)]*\)/g, '$1');
  // the desktop app's download link: the release of this version (they go out together, tools/lib/release-links.mjs)
  md = pointToRelease(md, src.version);
  writeFileSync(path.join(dist, 'README.md'), md);
  return media;
}

/** Copia os `licenseFiles` (relativos à pasta do pacote) para `to/`. */
function copyLicenseFiles(fromDir, files, to) {
  for (const lf of files) {
    mkdirSync(to, { recursive: true });
    copyFileSync(path.join(fromDir, lf), path.join(to, path.basename(lf)));
  }
  return files.length > 0;
}

/**
 * The modules of the TS engines (rust-only plan, core/docs/rust-only-plan.md Step 2): a product marked `rustOnly` in PRODUCTS may
 * bundle none of them (`assertNoEngineModules`). Paths relative to the repository root, `/`-separated; a directory ends in `/`.
 * The engine parts of shared/fonts are the embedding writer and the font subsetting/conversion (the resolver, the catalog and the
 * embedding dialog's data stay in the products).
 */
export const ENGINE_MODULES = [
  'slides/packages/slides-core/',
  'shared/charts/',
  'shared/drawingml/',
  'shared/fonts/src/subset.ts',
  'shared/fonts/src/eot.ts',
  'shared/fonts/src/ooxml.ts',
  'converter/',
  'write/packages/docx-core/',
  'write/packages/docx-layout/',
];

/**
 * Fails when the bundle of product `id` carries code of an engine module (ENGINE_MODULES, or `modules`): every input of every
 * output with bytes in the output, by the esbuild metafile. Returns the number of inputs checked.
 */
export function assertNoEngineModules(id, metafile, pkgDir, modules = ENGINE_MODULES) {
  const rel = (f) => path.relative(ROOT, path.resolve(pkgDir, f)).replace(/\\/g, '/');
  const seen = new Set();
  const hits = new Set();
  for (const o of Object.values(metafile.outputs)) {
    for (const [f, v] of Object.entries(o.inputs)) {
      if (!v.bytesInOutput) continue;
      const r = rel(f);
      seen.add(r);
      if (modules.some((m) => (m.endsWith('/') ? r.startsWith(m) : r === m))) hits.add(r);
    }
  }
  if (hits.size) {
    const list = [...hits].sort();
    throw new Error(`build-pkg: ${id} carries ${list.length} TS engine module(s) (rust-only): ${list.slice(0, 12).join(', ')}${list.length > 12 ? ', …' : ''}`);
  }
  console.log(`build-pkg: ${id}: 0 TS engine modules in the bundle (${seen.size} inputs checked)`);
  return seen.size;
}

/** Saídas que um arquivo do bundle carrega ESTATICAMENTE (ele incluso), pelo metafile. */
function staticClosure(metafile, out) {
  const seen = new Set();
  const visit = (o) => {
    if (seen.has(o) || !metafile.outputs[o]) return;
    seen.add(o);
    for (const imp of metafile.outputs[o].imports) if (imp.kind === 'import-statement') visit(imp.path);
  };
  visit(out);
  return [...seen];
}

/**
 * Tipos num arquivo só por entrada: tsconfig temporário com os internos pelo src. O dts-bundle-generator monta o programa só
 * com os ARQUIVOS DE ENTRADA, então os módulos ambientes do pacote (`declare module '@universal-office/write-engine'`,
 * `'@universal-office/write-session'`: `src/*.d.ts`) não entram e o build falha (TS2307). Cada entrada vira um arquivo
 * de apoio com `/// <reference path>` para esses .d.ts + `export *` da entrada real (as entradas não têm export default).
 */
function writeTypes(pkgDir, dist, entryPoints, entries = {}, extraAmbient = []) {
  const tsconfig = path.join(pkgDir, '.tsconfig.pkg.json');
  const rel = (f) => path.relative(pkgDir, p(f)).replace(/\\/g, '/');
  const fwd = (f) => f.replace(/\\/g, '/');
  const srcDirs = [path.join(pkgDir, 'src'), ...Object.values(entries).map((f) => path.dirname(p(f)))];
  const ambient = srcDirs.flatMap((d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.d.ts')).sort().map((f) => path.join(d, f)) : []))
    .concat(extraAmbient.map((f) => p(f)));
  const compilerOptions = { noEmit: false, rootDir: path.relative(pkgDir, ROOT).replace(/\\/g, '/') || '.', baseUrl: '.', paths: Object.fromEntries(Object.entries(INTERNAL).map(([n, f]) => [n, [rel(f)]])) };
  if (TOOLS_ROOT) { // checkout sem node_modules: tipos e dependências vêm de UO_TOOLS_ROOT
    compilerOptions.typeRoots = [fwd(path.join(TOOLS_ROOT, 'write', 'node_modules', '@types'))];
    compilerOptions.paths['*'] = toolsNodePaths('write').map((d) => fwd(path.join(d, '*')));
  }
  writeFileSync(tsconfig, JSON.stringify({
    extends: './tsconfig.json',
    // rootDir na raiz: os fontes dos pacotes internos entram no programa
    compilerOptions,
    include: ['src', ...Object.values(entries).map((f) => rel(path.dirname(f)))],
  }, null, 2));
  const wrappers = [];
  try {
    const dts = toolsRequire('write').resolve('dts-bundle-generator/dist/bin/dts-bundle-generator.js');
    for (const [name, entry] of Object.entries(entryPoints)) {
      const wrapper = path.join(pkgDir, `.pkg-entry-${name}.ts`);
      wrappers.push(wrapper);
      const refs = ambient.map((a) => `/// <reference path="${fwd(a)}" />`).join('\n');
      writeFileSync(wrapper, `${refs}\nexport * from '${fwd(entry).replace(/\.ts$/, '.js')}';\n`);
      execFileSync(process.execPath, [dts, '--project', tsconfig, '--no-check', '--silent', '-o', path.join(dist, `${name}.d.ts`), wrapper], { cwd: pkgDir, stdio: 'inherit' });
    }
  } finally {
    rmSync(tsconfig, { force: true });
    for (const w of wrappers) rmSync(w, { force: true });
  }
}

/** Onde ficam os avisos de licença do núcleo Rust (gerados por core/tools/licenses/gen-notices.mjs, versionados). */
const NOTICES = process.env.UO_RUST_NOTICES ?? 'core/licenses';

/** Exports de um build de teste (test_/selftest_/memtest_/bench_/fixture_ no meio do nome, ou _fixture no fim). */
const TEST_EXPORT = /(^|_)(test|selftest|memtest|bench|fixture)_|_fixture$/;

/**
 * Confere o CONTEÚDO de um .wasm do motor (S11: o caminho padrão do cargo já guardou um build de teste), sem cargo: compila
 * com `WebAssembly.Module`, recusa exports de teste, instancia com imports que lançam e recusa o alocador contador
 * (`uo_memory_live_bytes() !== -1`). `kind`: 'viewer' (SEM `uo_session_open`) ou 'editor' (COM ele: build `session`).
 */
export function checkEngineWasm(file, kind) {
  let module;
  try { module = new WebAssembly.Module(readFileSync(file)); } catch (e) { throw new Error(`${file} não compila como WebAssembly (${e.message})`); }
  const exports = WebAssembly.Module.exports(module).map((e) => e.name);
  const tests = exports.filter((n) => TEST_EXPORT.test(n));
  if (tests.length) throw new Error(`${file} é um build de teste (exports: ${tests.slice(0, 6).join(', ')}${tests.length > 6 ? `, … +${tests.length - 6}` : ''}); use cargo build -p uo-wasm --features ${kind === 'editor' ? 'session' : 'write'} --target wasm32-unknown-unknown --profile wasm, sem count nem selftest`);
  const imports = {};
  for (const i of WebAssembly.Module.imports(module)) {
    if (i.kind !== 'function') throw new Error(`${file} importa ${i.module}.${i.name} (${i.kind}), que não é função`);
    (imports[i.module] ??= {})[i.name] = () => { throw new Error(`import ${i.module}.${i.name} chamado na verificação`); };
  }
  const live = new WebAssembly.Instance(module, imports).exports.uo_memory_live_bytes;
  if (typeof live !== 'function' || live() !== -1) throw new Error(`${file} tem o alocador contador (build com a feature count)`);
  const session = exports.includes('uo_session_open');
  if (kind === 'editor' && !session) throw new Error(`${file} não tem uo_session_open: o editor precisa do build --features session`);
  if (kind === 'viewer' && session) throw new Error(`${file} é o build session (tem uo_session_open): o uo-write.wasm do viewer é o build --features write`);
}

/**
 * Copia o .wasm do motor Rust para `dist/chunks/uo-write.wasm` (kind 'viewer') ou `uo-write-editor.wasm` (kind 'editor') e, junto,
 * os avisos de licença das caixas Rust de terceiros compiladas nele (`dist/licenses/uo-write-wasm/`, a união dos dois).
 * Antes de copiar confere o conteúdo (checkEngineWasm). Sem o .wasm só avisa (SW-9) e devolve false (com UO_REQUIRE_ENGINE_WASM=1
 * lança); com o .wasm e sem avisos atuais (faltam ou o Cargo.lock mudou) o build FALHA. Devolve true quando copiou os avisos.
 */
export function shipEngineWasm(id, dist, kind = 'viewer') {
  const editor = kind === 'editor';
  const name = editor ? 'uo-write-editor.wasm' : 'uo-write.wasm';
  const env = editor ? 'UO_WRITE_EDITOR_WASM' : 'UO_WRITE_WASM';
  const source = editor ? EDITOR_WASM() : WRITE_WASM();
  const wasm = path.isAbsolute(source) ? source : p(source);
  if (!existsSync(wasm)) {
    const msg = `${path.relative(ROOT, wasm)} não existe (cargo build -p uo-wasm --features ${editor ? 'session' : 'write'} --target wasm32-unknown-unknown --profile wasm e copiar para lá, ou ${env})`;
    if (process.env.UO_REQUIRE_ENGINE_WASM === '1') throw new Error(`build-pkg: ${msg}; ${id} não pode sair sem ${name}`);
    console.warn(`build-pkg: AVISO: ${msg}; engine="rust" não funciona em ${id}`);
    return false;
  }
  try { checkEngineWasm(wasm, kind); } catch (e) { throw new Error(`build-pkg: ${id}/chunks/${name}: ${e.message}`); }
  mkdirSync(path.join(dist, 'chunks'), { recursive: true });
  copyFileSync(wasm, path.join(dist, 'chunks', name));
  console.log(`build-pkg: ${id}/chunks/${name} (${(statSync(wasm).size / 1024).toFixed(0)} KB)`);
  const notices = path.isAbsolute(NOTICES) ? NOTICES : p(NOTICES);
  try {
    const files = verifyNotices(notices, p('core/Cargo.lock'), editor ? 'wasm-editor' : 'wasm');
    for (const f of files) {
      const to = path.join(dist, 'licenses', 'uo-write-wasm', f);
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(path.join(notices, f), to);
    }
  } catch (e) {
    throw new Error(`build-pkg: ${id} leva chunks/${name} sem os avisos de licença das caixas Rust (${e.message})`);
  }
  // W1: the .doc converter goes with every Write engine chunk (the viewer's and the editor's rust-engine load it)
  shipDocWasm(id, dist);
  return true;
}

/**
 * The `.doc` converter (rust-only plan W1): `--no-default-features --features write-doc` → `chunks/uo-doc.wasm`, next to the Write
 * engine chunks (`write/packages/viewer/src/rust-engine.ts` `docxOf` loads it with `new URL('uo-doc.wasm', import.meta.url)` on
 * the first .doc; the editor's rust-engine uses the same function). By default in `core/target/pkg-wasm/` (UO_DOC_WASM); with the
 * third-party notices of its Rust crates (`licenses/uo-doc-wasm/`). Without the .wasm only a warning (the engine's rule: a .doc then
 * fails to open under engine="rust"); with it and stale notices the build FAILS. Idempotent (the viewer and the editor chunks both
 * ask for it in the write package).
 */
export function shipDocWasm(id, dist) {
  const m = { name: 'uo-doc.wasm', env: 'UO_DOC_WASM', feature: 'write-doc', artifact: 'wasm-doc', needs: 'uo_doc_convert', never: 'uo_write_open' };
  const source = process.env[m.env] ?? `core/target/pkg-wasm/${m.name}`;
  const wasm = path.isAbsolute(source) ? source : p(source);
  if (!existsSync(wasm)) {
    const msg = `${path.relative(ROOT, wasm)} não existe (cargo build -p uo-wasm --no-default-features --features ${m.feature} --target wasm32-unknown-unknown --profile wasm e copiar para lá, ou ${m.env})`;
    if (process.env.UO_REQUIRE_ENGINE_WASM === '1') throw new Error(`build-pkg: ${msg}; ${id} não pode sair sem ${m.name}`);
    console.warn(`build-pkg: AVISO: ${msg}; um .doc não abre com engine="rust" em ${id}`);
    return false;
  }
  let module;
  try { module = new WebAssembly.Module(readFileSync(wasm)); } catch (e) { throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não compila como WebAssembly (${e.message})`); }
  const exports = WebAssembly.Module.exports(module).map((e) => e.name);
  const tests = exports.filter((n) => TEST_EXPORT.test(n));
  if (tests.length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} é um build de teste (exports: ${tests.slice(0, 6).join(', ')}); use --features ${m.feature} sem count`);
  if (!exports.includes(m.needs) || exports.includes(m.never)) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não é o build --features ${m.feature} (espera ${m.needs}, sem ${m.never})`);
  if (WebAssembly.Module.imports(module).length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: o conversor de .doc não importa nada`);
  const live = new WebAssembly.Instance(module, {}).exports.uo_memory_live_bytes;
  if (typeof live !== 'function' || live() !== -1) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} tem o alocador contador (build com a feature count)`);
  mkdirSync(path.join(dist, 'chunks'), { recursive: true });
  copyFileSync(wasm, path.join(dist, 'chunks', m.name));
  console.log(`build-pkg: ${id}/chunks/${m.name} (${(statSync(wasm).size / 1024).toFixed(0)} KB)`);
  const notices = path.isAbsolute(NOTICES) ? NOTICES : p(NOTICES);
  try {
    for (const f of verifyNotices(notices, p('core/Cargo.lock'), m.artifact)) {
      const to = path.join(dist, 'licenses', 'uo-doc-wasm', f);
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(path.join(notices, f), to);
    }
  } catch (e) {
    throw new Error(`build-pkg: ${id} leva chunks/${m.name} sem os avisos de licença das caixas Rust (${e.message})`);
  }
  return true;
}

/**
 * Os .wasm do Slides (build `--profile wasm`, SEM `count`): `--features slides` → `chunks/uo-slides.wasm` (o viewer, `engine="rust"`) e
 * `--features slides-ppt` → `chunks/uo-slides-ppt.wasm` (o conversor de .ppt, carregado só ao abrir um .ppt). Por padrão em
 * `core/target/pkg-wasm/` (UO_SLIDES_WASM, UO_SLIDES_PPT_WASM); com os avisos de licença das caixas Rust de terceiros de cada um
 * (`licenses/uo-slides-wasm/`). Sem o .wasm só avisa (como o Write); com ele e sem avisos atuais o build FALHA.
 */
export function shipSlidesWasm(id, dist, kind = 'viewer') {
  // o editor (`<universal-slides engine="rust">`): `--features slides,slides-edit` → `chunks/uo-slides-editor.wasm` (o do viewer + a
  // edição; as caixas Rust de terceiros são as mesmas do viewer, então os avisos são os de `wasm-slides`)
  const main = kind === 'editor'
    ? { name: 'uo-slides-editor.wasm', env: 'UO_SLIDES_EDITOR_WASM', feature: 'slides,slides-edit', artifact: 'wasm-slides', needs: 'uo_slides_editor_new', never: 'uo_slides_ppt_convert' }
    : { name: 'uo-slides.wasm', env: 'UO_SLIDES_WASM', feature: 'slides', artifact: 'wasm-slides', needs: 'uo_slides_open', never: 'uo_slides_ppt_convert' };
  const MODULES = kind === 'export'
    // the exporters (`--no-default-features --features slides-export` → `chunks/uo-slides-export.wasm`, loaded on the first export)
    ? [{ name: 'uo-slides-export.wasm', env: 'UO_SLIDES_EXPORT_WASM', feature: 'slides-export', artifact: 'wasm-slides-export', needs: 'uo_slides_export_open', never: 'uo_slides_open' }]
    : [
      main,
      { name: 'uo-slides-ppt.wasm', env: 'UO_SLIDES_PPT_WASM', feature: 'slides-ppt', artifact: 'wasm-slides-ppt', needs: 'uo_slides_ppt_convert', never: 'uo_slides_open' },
    ];
  let shipped = false;
  for (const m of MODULES) {
    const source = process.env[m.env] ?? `core/target/pkg-wasm/${m.name}`;
    const wasm = path.isAbsolute(source) ? source : p(source);
    if (!existsSync(wasm)) {
      const msg = `${path.relative(ROOT, wasm)} não existe (cargo build -p uo-wasm --features ${m.feature} --target wasm32-unknown-unknown --profile wasm e copiar para lá, ou ${m.env})`;
      if (process.env.UO_REQUIRE_ENGINE_WASM === '1') throw new Error(`build-pkg: ${msg}; ${id} não pode sair sem ${m.name}`);
      console.warn(`build-pkg: AVISO: ${msg}; engine="rust" não funciona em ${id}`);
      continue;
    }
    let module;
    try { module = new WebAssembly.Module(readFileSync(wasm)); } catch (e) { throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não compila como WebAssembly (${e.message})`); }
    const exports = WebAssembly.Module.exports(module).map((e) => e.name);
    const tests = exports.filter((n) => TEST_EXPORT.test(n));
    if (tests.length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} é um build de teste (exports: ${tests.slice(0, 6).join(', ')}); use --features ${m.feature} sem count`);
    if (!exports.includes(m.needs) || exports.includes(m.never)) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não é o build --features ${m.feature} (espera ${m.needs}, sem ${m.never})`);
    const imports = {};
    for (const i of WebAssembly.Module.imports(module)) {
      if (i.kind !== 'function') throw new Error(`build-pkg: ${id}/chunks/${m.name}: importa ${i.module}.${i.name} (${i.kind}), que não é função`);
      (imports[i.module] ??= {})[i.name] = () => { throw new Error(`import ${i.module}.${i.name} chamado na verificação`); };
    }
    const live = new WebAssembly.Instance(module, imports).exports.uo_memory_live_bytes;
    if (typeof live !== 'function' || live() !== -1) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} tem o alocador contador (build com a feature count)`);
    mkdirSync(path.join(dist, 'chunks'), { recursive: true });
    copyFileSync(wasm, path.join(dist, 'chunks', m.name));
    console.log(`build-pkg: ${id}/chunks/${m.name} (${(statSync(wasm).size / 1024).toFixed(0)} KB)`);
    const notices = path.isAbsolute(NOTICES) ? NOTICES : p(NOTICES);
    try {
      for (const f of verifyNotices(notices, p('core/Cargo.lock'), m.artifact)) {
        const to = path.join(dist, 'licenses', 'uo-slides-wasm', f);
        mkdirSync(path.dirname(to), { recursive: true });
        copyFileSync(path.join(notices, f), to);
      }
    } catch (e) {
      throw new Error(`build-pkg: ${id} leva chunks/${m.name} sem os avisos de licença das caixas Rust (${e.message})`);
    }
    shipped = true;
  }
  return shipped;
}

/**
 * Os .wasm do Sheet (build `--profile wasm`, SEM `count`), ao lado do chunk do `rust-engine.ts` do Sheet: `--features sheet,sheet-edit`
 * → `chunks/uo-sheet-editor.wasm` (o único módulo do elemento: a pasta, o cálculo, a sessão e a lista da viewport), `--features sheet-xls`
 * → `chunks/uo-xls.wasm` (o conversor de .xls, só ao abrir um .xls: SH6) e `--features sheet-export` → `chunks/uo-sheet-export.wasm` (as
 * exportações). Por padrão em `core/target/pkg-wasm/` (UO_SHEET_EDITOR_WASM, UO_XLS_WASM, UO_SHEET_EXPORT_WASM); com os avisos de
 * licença das caixas Rust de terceiros (`licenses/uo-sheet-wasm/`, a união deles). Sem o .wasm só avisa; com ele e sem avisos
 * atuais o build FALHA (como o Slides).
 */
export function shipSheetWasm(id, dist) {
  const MODULES = [
    { name: 'uo-sheet-editor.wasm', env: 'UO_SHEET_EDITOR_WASM', feature: 'sheet,sheet-edit', artifact: 'wasm-sheet-editor', needs: 'uo_sheet_edit_open', never: 'uo_xls_convert' },
    { name: 'uo-xls.wasm', env: 'UO_XLS_WASM', feature: 'sheet-xls', artifact: 'wasm-xls', needs: 'uo_xls_convert', never: 'uo_sheet_open' },
    { name: 'uo-sheet-export.wasm', env: 'UO_SHEET_EXPORT_WASM', feature: 'sheet-export', artifact: 'wasm-sheet-export', needs: 'uo_sheet_export_open', never: 'uo_sheet_open' },
  ];
  let shipped = false;
  for (const m of MODULES) {
    const source = process.env[m.env] ?? `core/target/pkg-wasm/${m.name}`;
    const wasm = path.isAbsolute(source) ? source : p(source);
    if (!existsSync(wasm)) {
      const msg = `${path.relative(ROOT, wasm)} não existe (cargo build -p uo-wasm --no-default-features --features ${m.feature} --target wasm32-unknown-unknown --profile wasm e copiar para lá, ou ${m.env})`;
      if (process.env.UO_REQUIRE_ENGINE_WASM === '1') throw new Error(`build-pkg: ${msg}; ${id} não pode sair sem ${m.name}`);
      console.warn(`build-pkg: AVISO: ${msg}; engine="rust" não funciona em ${id}`);
      continue;
    }
    let module;
    try { module = new WebAssembly.Module(readFileSync(wasm)); } catch (e) { throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não compila como WebAssembly (${e.message})`); }
    const exports = WebAssembly.Module.exports(module).map((e) => e.name);
    const tests = exports.filter((n) => TEST_EXPORT.test(n));
    if (tests.length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} é um build de teste (exports: ${tests.slice(0, 6).join(', ')}); use --features ${m.feature} sem count`);
    if (!exports.includes(m.needs) || exports.includes(m.never)) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não é o build --features ${m.feature} (espera ${m.needs}, sem ${m.never})`);
    const imports = {};
    for (const i of WebAssembly.Module.imports(module)) {
      if (i.kind !== 'function') throw new Error(`build-pkg: ${id}/chunks/${m.name}: importa ${i.module}.${i.name} (${i.kind}), que não é função`);
      (imports[i.module] ??= {})[i.name] = () => { throw new Error(`import ${i.module}.${i.name} chamado na verificação`); };
    }
    const live = new WebAssembly.Instance(module, imports).exports.uo_memory_live_bytes;
    if (typeof live !== 'function' || live() !== -1) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} tem o alocador contador (build com a feature count)`);
    mkdirSync(path.join(dist, 'chunks'), { recursive: true });
    copyFileSync(wasm, path.join(dist, 'chunks', m.name));
    console.log(`build-pkg: ${id}/chunks/${m.name} (${(statSync(wasm).size / 1024).toFixed(0)} KB)`);
    const notices = path.isAbsolute(NOTICES) ? NOTICES : p(NOTICES);
    try {
      for (const f of verifyNotices(notices, p('core/Cargo.lock'), m.artifact)) {
        const to = path.join(dist, 'licenses', 'uo-sheet-wasm', f);
        mkdirSync(path.dirname(to), { recursive: true });
        copyFileSync(path.join(notices, f), to);
      }
    } catch (e) {
      throw new Error(`build-pkg: ${id} leva chunks/${m.name} sem os avisos de licença das caixas Rust (${e.message})`);
    }
    shipped = true;
  }
  return shipped;
}

/**
 * The comparison module (rust-only plan W5): `--features compare` → `chunks/uo-compare.wasm`, next to the chunk of
 * `write/packages/compare/src/engine.ts` (the compare package, and the write package whose editor loads it for File >
 * Compare). By default in `core/target/pkg-wasm/` (UO_COMPARE_WASM); with the third-party notices of its Rust crates
 * (`licenses/uo-compare-wasm/`). Without the .wasm only a warning (the Sheet's rule); with it and stale notices the build FAILS.
 */
export function shipCompareWasm(id, dist) {
  const m = { name: 'uo-compare.wasm', env: 'UO_COMPARE_WASM', feature: 'compare', artifact: 'wasm-compare', needs: 'uo_compare_view', never: 'uo_session_open' };
  const source = process.env[m.env] ?? `core/target/pkg-wasm/${m.name}`;
  const wasm = path.isAbsolute(source) ? source : p(source);
  if (!existsSync(wasm)) {
    const msg = `${path.relative(ROOT, wasm)} não existe (cargo build -p uo-wasm --features ${m.feature} --target wasm32-unknown-unknown --profile wasm e copiar para lá, ou ${m.env})`;
    if (process.env.UO_REQUIRE_ENGINE_WASM === '1') throw new Error(`build-pkg: ${msg}; ${id} não pode sair sem ${m.name}`);
    console.warn(`build-pkg: AVISO: ${msg}; a comparação não funciona em ${id}`);
    return false;
  }
  let module;
  try { module = new WebAssembly.Module(readFileSync(wasm)); } catch (e) { throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não compila como WebAssembly (${e.message})`); }
  const exports = WebAssembly.Module.exports(module).map((e) => e.name);
  const tests = exports.filter((n) => TEST_EXPORT.test(n));
  if (tests.length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} é um build de teste (exports: ${tests.slice(0, 6).join(', ')}); use --features ${m.feature} sem count`);
  if (!exports.includes(m.needs) || exports.includes(m.never)) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não é o build --features ${m.feature} (espera ${m.needs}, sem ${m.never})`);
  if (WebAssembly.Module.imports(module).length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: o módulo da comparação não importa nada`);
  const live = new WebAssembly.Instance(module, {}).exports.uo_memory_live_bytes;
  if (typeof live !== 'function' || live() !== -1) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} tem o alocador contador (build com a feature count)`);
  mkdirSync(path.join(dist, 'chunks'), { recursive: true });
  copyFileSync(wasm, path.join(dist, 'chunks', m.name));
  console.log(`build-pkg: ${id}/chunks/${m.name} (${(statSync(wasm).size / 1024).toFixed(0)} KB)`);
  const notices = path.isAbsolute(NOTICES) ? NOTICES : p(NOTICES);
  try {
    for (const f of verifyNotices(notices, p('core/Cargo.lock'), m.artifact)) {
      const to = path.join(dist, 'licenses', 'uo-compare-wasm', f);
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(path.join(notices, f), to);
    }
  } catch (e) {
    throw new Error(`build-pkg: ${id} leva chunks/${m.name} sem os avisos de licença das caixas Rust (${e.message})`);
  }
  return true;
}

async function buildProduct(id) {
  const { project, entries = {} } = PRODUCTS[id];
  const { pkgDir, src, publish, dist } = prepare(id);
  const esbuild = toolsRequire(project)('esbuild');

  // 1. JS: tudo dentro, partes sob demanda (e as compartilhadas entre entradas) em chunks/
  const alias = Object.fromEntries([...Object.entries(INTERNAL).filter(([n]) => n !== src.name), ...Object.entries(ENGINE)].map(([n, f]) => [n, p(f)]));
  const entryPoints = { index: path.join(pkgDir, 'src', 'index.ts'), ...Object.fromEntries(Object.entries(entries).map(([n, f]) => [n, p(f)])) };
  const built = await esbuild.build({
    metafile: true,
    entryPoints,
    outdir: dist, bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
    minify: true, splitting: true, chunkNames: 'chunks/[name]-[hash]', legalComments: 'linked',
    alias, absWorkingDir: pkgDir, nodePaths: toolsNodePaths(project), logLevel: 'warning',
  });
  const inputs = Object.keys(built.metafile.inputs).map((f) => path.resolve(pkgDir, f));
  if (PRODUCTS[id].rustOnly) assertNoEngineModules(id, built.metafile, pkgDir, [...ENGINE_MODULES, ...(PRODUCTS[id].engineModules ?? [])]);
  const spellData = inputs.filter((f) => SPELL_DATA.test(f));
  if (spellData.length) throw new Error(`build-pkg: ${id} embute dados da revisão (devem ficar nos pacotes spellcheck/dictionary-*): ${spellData.map((f) => path.relative(ROOT, f)).join(', ')}`);

  // 1b. Entrada extra: o que ela carrega ao importar não pode trazer o código da
  //     principal (o viewer.js do write não leva o editor)
  for (const name of Object.keys(entries)) {
    const out = path.relative(pkgDir, path.join(dist, `${name}.js`)).replace(/\\/g, '/');
    const closure = staticClosure(built.metafile, out);
    const own = closure.flatMap((o) => Object.keys(built.metafile.outputs[o].inputs))
      .map((f) => path.resolve(pkgDir, f)).filter((f) => f.startsWith(path.join(pkgDir, 'src') + path.sep));
    if (own.length) throw new Error(`build-pkg: ${id}/${name}.js carrega código da entrada principal: ${own.map((f) => path.relative(ROOT, f)).join(', ')}`);
    const kb = (o) => (built.metafile.outputs[o].bytes / 1024).toFixed(0);
    console.log(`build-pkg: ${id}/${name}.js importa estaticamente ${closure.length - 1} chunk(s): ${closure.map((o) => `${path.posix.relative(path.relative(pkgDir, dist).replace(/\\/g, '/'), o)} (${kb(o)} KB)`).join(', ')}`);
  }

  // 1c. O(s) .wasm do motor Rust (engine="rust") ao lado do chunk que carrega o lado JS, com os avisos de licença. Quem decide é o
  //     CONTEÚDO do bundle (metafile), não o nome do chunk: o rust-engine do viewer e o do editor ficam em chunks diferentes.
  let withLicenses = false;
  const outDir = path.relative(pkgDir, dist).replace(/\\/g, '/');
  for (const kind of ['viewer', 'editor', 'slides', 'slidesEditor', 'slidesExport', 'sheet', 'compare']) {
    const holders = Object.entries(built.metafile.outputs).filter(([, o]) => Object.keys(o.inputs).some((f) => path.resolve(pkgDir, f) === p(ENGINE_SOURCES[kind])));
    if (!holders.length) continue;
    for (const [o] of holders) {
      if (path.posix.dirname(o) !== `${outDir}/chunks`) throw new Error(`build-pkg: ${id}: o motor ${kind} (${o}) não está em chunks/: new URL(arquivo, import.meta.url) não acharia o .wasm ao lado`);
    }
    const shipped = kind === 'slides' ? shipSlidesWasm(id, dist) : kind === 'slidesEditor' ? shipSlidesWasm(id, dist, 'editor') : kind === 'slidesExport' ? shipSlidesWasm(id, dist, 'export') : kind === 'sheet' ? shipSheetWasm(id, dist) : kind === 'compare' ? shipCompareWasm(id, dist) : shipEngineWasm(id, dist, kind);
    if (shipped) withLicenses = true;
  }
  // 1d. Gate W5: the PDF worker (core/crates/uo-wasm/js/pdf-worker.mjs, one self-contained file) next to the chunk that holds
  //     js/viewer.ts, which starts it with `new URL('uo-pdf-worker.js', import.meta.url)` (CSP `worker-src 'self'`, no blob:)
  const workerHolders = Object.entries(built.metafile.outputs).filter(([, o]) => Object.keys(o.inputs).some((f) => path.resolve(pkgDir, f) === p(PDF_WORKER_HOLDER)));
  for (const [o] of workerHolders) {
    if (path.posix.dirname(o) !== `${outDir}/chunks`) throw new Error(`build-pkg: ${id}: ${o} starts the PDF worker but is not in chunks/`);
  }
  if (workerHolders.length) await buildPdfWorker(esbuild, path.join(dist, 'chunks', PDF_WORKER_FILE), { label: id });
  // fase 0: o import estático da entrada principal não traz o lado JS do motor (nem o wasm: só com engine="rust")
  const phase0 = staticClosure(built.metafile, `${outDir}/index.js`).flatMap((o) => Object.keys(built.metafile.outputs[o].inputs))
    .map((f) => path.resolve(pkgDir, f)).filter((f) => Object.values(ENGINE_SOURCES).some((e) => f === p(e)) || f.startsWith(p('core/crates/uo-wasm/js') + path.sep));
  if (phase0.length) throw new Error(`build-pkg: ${id}/index.js carrega o motor Rust estaticamente (fase 0): ${phase0.map((f) => path.relative(ROOT, f)).join(', ')}`);

  // 2. Tipos num arquivo só por entrada
  writeTypes(pkgDir, dist, entryPoints, entries, PRODUCTS[id].ambient);

  // 3. Licenças de terceiros dos pacotes internos que entraram no bundle: cada
  //    um declara os textos em `licenseFiles` (package.json) → licenses/<nome>/
  for (const [name, entry] of Object.entries(INTERNAL)) {
    const dir = path.dirname(path.dirname(p(entry))); // <pacote>/src/index.ts → <pacote>
    if (!inputs.some((f) => f.startsWith(dir + path.sep))) continue;
    const files = readJson(path.join(dir, 'package.json')).licenseFiles ?? [];
    if (copyLicenseFiles(dir, files, path.join(dist, 'licenses', name.replace(/^@universal-office\//, '')))) withLicenses = true;
  }

  // 4. Manifesto publicável: as fontes (font-files) como dependência de versão fixa
  const names = Object.keys(entryPoints);
  const sub = (n) => (n === 'index' ? '.' : `./${n}`);
  const media = writeReadme(pkgDir, dist, src);
  writeManifest(dist, src, publish, {
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    exports: Object.fromEntries(names.map((n) => [sub(n), { types: `./${n}.d.ts`, import: `./${n}.js` }])),
    // o componente se auto-registra (customElements.define) ao importar
    sideEffects: true,
    files: [...names.flatMap((n) => [`${n}.js`, `${n}.d.ts`]), 'chunks', '*.LEGAL.txt', ...(withLicenses ? ['licenses'] : []), ...(media ? ['media'] : []), 'README.md', 'LICENSE'],
    dependencies: dependenciesOf(id),
  });
  // a licença do projeto (MIT) vai junto: o texto precisa acompanhar as cópias
  copyFileSync(p('LICENSE'), path.join(dist, 'LICENSE'));
  console.log(`build-pkg: ${src.name}@${src.version} → ${path.relative(ROOT, dist)}`);
}

/** @universal-office/font-files: as fontes abertas e as licenças delas, na raiz. */
function buildFonts(id) {
  const { pkgDir, src, publish, dist } = prepare(id);
  for (const dir of OPEN_FONT_DIRS) {
    for (const f of readdirSync(p(dir))) {
      if (OPEN_FONT(f) && !existsSync(path.join(dist, f))) copyFileSync(p(dir, f), path.join(dist, f));
    }
  }
  writeReadme(pkgDir, dist, src);
  writeManifest(dist, src, publish, { files: ['*.ttf', 'LICENSE-*.txt', 'README.md'] });
  console.log(`build-pkg: ${src.name}@${src.version} → ${path.relative(ROOT, dist)}`);
}

/**
 * Motor ou dicionário da revisão: módulos ES sem chunks (o index.js e, no motor,
 * o worker.js e o glue do emscripten como arquivo) + licenças.
 */
async function buildData(id) {
  const { project, entry, types, entries = {}, glueFile } = PRODUCTS[id];
  const { pkgDir, src, publish, dist } = prepare(id);
  const esbuild = toolsRequire(project)('esbuild');
  await esbuild.build({
    entryPoints: { index: p(entry), ...Object.fromEntries(Object.entries(entries).map(([n, f]) => [n, p(f)])) },
    outdir: dist, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', splitting: false,
    // UTF-8 cru (script de módulo é sempre lido como UTF-8): o "á" do dicionário
    // ocupa 2 bytes em vez dos 4 do escape á
    minify: true, charset: 'utf8', legalComments: 'linked', logLevel: 'warning',
  });
  const extraFiles = Object.keys(entries).map((n) => `${n}.js`);
  if (glueFile) {
    // o glue já está no index.js como texto; sai também como módulo (servido do mesmo domínio)
    // (cópia .mjs temporária: a pasta publish/ ainda não tem o package.json com "type": "module")
    const tmp = path.join(dist, '.glue-probe.mjs');
    copyFileSync(path.join(dist, 'index.js'), tmp);
    let glue;
    try { ({ glue } = await import(pathToFileURL(tmp).href)); } finally { rmSync(tmp, { force: true }); }
    if (typeof glue !== 'string' || !/export\s*(default|\{)/.test(glue)) throw new Error(`build-pkg: ${id} sem o glue do emscripten como módulo ES`);
    writeFileSync(path.join(dist, glueFile), glue);
    extraFiles.push(glueFile);
  }
  for (const f of extraFiles) {
    const file = path.join(dist, f);
    if (!existsSync(file)) throw new Error(`build-pkg: ${id} sem ${f}`);
    // sem import estático: o Worker sobe sozinho pela URL (o import() do glue é de URL montada)
    if (f !== glueFile && /\bfrom\s*["']|\bimport\s*["']/.test(readFileSync(file, 'utf8'))) throw new Error(`build-pkg: ${id}/${f} precisa ser autocontido (sem import estático)`);
  }
  writeFileSync(path.join(dist, 'index.d.ts'), types);
  const withLicenses = copyLicenseFiles(pkgDir, src.licenseFiles ?? [], path.join(dist, 'licenses'));
  writeReadme(pkgDir, dist, src);
  writeManifest(dist, src, publish, {
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    exports: { '.': { types: './index.d.ts', import: './index.js' } },
    sideEffects: false,
    files: ['index.js', ...extraFiles, 'index.d.ts', '*.LEGAL.txt', ...(withLicenses ? ['licenses'] : []), 'README.md'],
  });
  console.log(`build-pkg: ${src.name}@${src.version} → ${path.relative(ROOT, dist)}`);
}

/**
 * The converter's engine modules (rust-only plan Step 4), next to `index.js` in `chunks/` (the shell resolves them with
 * `new URL('./chunks/<file>', import.meta.url)` from `index.js`): `--no-default-features --features docx-export` →
 * `uo-docx-export.wasm`, `sheet-export` → `uo-sheet-export.wasm`, `slides-export` → `uo-slides-export.wasm`. By default in
 * `core/target/pkg-wasm/` (UO_DOCX_EXPORT_WASM, UO_SHEET_EXPORT_WASM, UO_SLIDES_EXPORT_WASM); each checked (no test exports, no
 * counting allocator, imports nothing, the module's own open export and none of a viewer or editor), with the third-party notices of
 * its Rust crates (`licenses/uo-converter-wasm/`, the union of the three artifacts). The converter has no other engine: a missing
 * module FAILS the build (the products only warn).
 */
export function shipConverterWasm(id, dist) {
  const MODULES = [
    { name: 'uo-docx-export.wasm', env: 'UO_DOCX_EXPORT_WASM', feature: 'docx-export', artifact: 'wasm-docx-export', needs: 'uo_docx_export_open', never: ['uo_write_open', 'uo_session_open'] },
    { name: 'uo-sheet-export.wasm', env: 'UO_SHEET_EXPORT_WASM', feature: 'sheet-export', artifact: 'wasm-sheet-export', needs: 'uo_sheet_export_open', never: ['uo_sheet_open'] },
    { name: 'uo-slides-export.wasm', env: 'UO_SLIDES_EXPORT_WASM', feature: 'slides-export', artifact: 'wasm-slides-export', needs: 'uo_slides_export_open', never: ['uo_slides_open'] },
  ];
  const notices = path.isAbsolute(NOTICES) ? NOTICES : p(NOTICES);
  for (const m of MODULES) {
    const source = process.env[m.env] ?? `core/target/pkg-wasm/${m.name}`;
    const wasm = path.isAbsolute(source) ? source : p(source);
    if (!existsSync(wasm)) {
      throw new Error(`build-pkg: ${path.relative(ROOT, wasm)} não existe (cargo build -p uo-wasm --no-default-features --features ${m.feature} --target wasm32-unknown-unknown --profile wasm e copiar para lá, ou ${m.env}); ${id} não sai sem ${m.name}`);
    }
    let module;
    try { module = new WebAssembly.Module(readFileSync(wasm)); } catch (e) { throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não compila como WebAssembly (${e.message})`); }
    const exports = WebAssembly.Module.exports(module).map((e) => e.name);
    const tests = exports.filter((n) => TEST_EXPORT.test(n));
    if (tests.length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} é um build de teste (exports: ${tests.slice(0, 6).join(', ')}); use --features ${m.feature} sem count`);
    if (!exports.includes(m.needs) || m.never.some((n) => exports.includes(n))) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} não é o build --no-default-features --features ${m.feature} (espera ${m.needs}, sem ${m.never.join(', ')})`);
    if (WebAssembly.Module.imports(module).length) throw new Error(`build-pkg: ${id}/chunks/${m.name}: um módulo de exportação não importa nada`);
    const live = new WebAssembly.Instance(module, {}).exports.uo_memory_live_bytes;
    if (typeof live !== 'function' || live() !== -1) throw new Error(`build-pkg: ${id}/chunks/${m.name}: ${wasm} tem o alocador contador (build com a feature count)`);
    mkdirSync(path.join(dist, 'chunks'), { recursive: true });
    copyFileSync(wasm, path.join(dist, 'chunks', m.name));
    console.log(`build-pkg: ${id}/chunks/${m.name} (${(statSync(wasm).size / 1024).toFixed(0)} KB)`);
    try {
      for (const f of verifyNotices(notices, p('core/Cargo.lock'), m.artifact)) {
        const to = path.join(dist, 'licenses', 'uo-converter-wasm', f);
        mkdirSync(path.dirname(to), { recursive: true });
        copyFileSync(path.join(notices, f), to);
      }
    } catch (e) {
      throw new Error(`build-pkg: ${id} leva chunks/${m.name} sem os avisos de licença das caixas Rust (${e.message})`);
    }
  }
}

/** The converter's own runtime (module and font loading): must be in `index.js`, where `./chunks/<file>` resolves. */
const CONVERTER_RUNTIME = 'converter/packages/converter/src/runtime.ts';

/**
 * Biblioteca (@universal-office/converter): a casca universal (browser e Node) em `index.js`, as partes sob demanda (padrões de
 * hifenização) em `chunks/` junto dos módulos do motor (shipConverterWasm); as dependências npm ficam de fora e vão para
 * `dependencies` do manifesto, com a faixa de versão do package.json, mais os pacotes de dados daqui (font-files, versão exata).
 * Nenhum módulo de motor TS no bundle (assertNoEngineModules, sem a própria pasta do conversor).
 */
async function buildLibrary(id) {
  const { project } = PRODUCTS[id];
  const { pkgDir, src, publish, dist } = prepare(id);
  const esbuild = toolsRequire(project)('esbuild');
  const npmDeps = Object.fromEntries(Object.entries(src.dependencies ?? {}).filter(([n]) => !INTERNAL[n]));
  const alias = Object.fromEntries(Object.entries(INTERNAL).filter(([n]) => n !== src.name).map(([n, f]) => [n, p(f)]));
  const entryPoints = { index: path.join(pkgDir, 'src', 'index.ts') };
  const built = await esbuild.build({
    metafile: true,
    entryPoints,
    outdir: dist, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022',
    splitting: true, chunkNames: 'chunks/[name]-[hash]',
    external: Object.keys(npmDeps).flatMap((n) => [n, `${n}/*`]),
    minify: true, legalComments: 'linked', alias, absWorkingDir: pkgDir, nodePaths: toolsNodePaths(project), logLevel: 'warning',
  });
  if (PRODUCTS[id].rustOnly) {
    const modules = ENGINE_MODULES.filter((m) => m !== 'converter/').concat(['converter/packages/docs-processing/', 'converter/packages/sheets-processing/', 'converter/packages/slides-processing/', 'shared/fonts/']);
    assertNoEngineModules(id, built.metafile, pkgDir, modules);
  }
  const outDir = path.relative(pkgDir, dist).replace(/\\/g, '/');
  const holders = Object.entries(built.metafile.outputs).filter(([, o]) => Object.keys(o.inputs).some((f) => path.resolve(pkgDir, f) === p(CONVERTER_RUNTIME))).map(([o]) => o);
  if (holders.length !== 1 || holders[0] !== `${outDir}/index.js`) throw new Error(`build-pkg: ${id}: ${CONVERTER_RUNTIME} must be in index.js (new URL('./chunks/…', import.meta.url)), found in ${holders.join(', ') || 'no output'}`);
  shipConverterWasm(id, dist);
  writeTypes(pkgDir, dist, entryPoints);
  writeReadme(pkgDir, dist, src);
  const deps = { ...npmDeps, ...(dependenciesOf(id) ?? {}) };
  writeManifest(dist, src, publish, {
    type: 'module',
    main: './index.js',
    module: './index.js',
    types: './index.d.ts',
    exports: { '.': { types: './index.d.ts', import: './index.js' } },
    sideEffects: false,
    files: ['index.js', 'index.d.ts', 'chunks', '*.LEGAL.txt', 'licenses', 'README.md', 'LICENSE'],
    ...(src.engines ? { engines: src.engines } : {}),
    dependencies: Object.keys(deps).length ? deps : undefined,
  });
  copyFileSync(p('LICENSE'), path.join(dist, 'LICENSE'));
  console.log(`build-pkg: ${src.name}@${src.version} → ${path.relative(ROOT, dist)}`);
}

async function build(id) {
  const kind = PRODUCTS[id].kind;
  if (kind === 'fonts') return buildFonts(id);
  if (kind === 'data') return buildData(id);
  if (kind === 'library') return buildLibrary(id);
  return buildProduct(id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2);
  for (const id of ids.length ? ids : Object.keys(PRODUCTS)) {
    if (!PRODUCTS[id]) { console.error(`build-pkg: pacote desconhecido "${id}" (${Object.keys(PRODUCTS).join(', ')})`); process.exit(1); }
    await build(id);
  }
}
