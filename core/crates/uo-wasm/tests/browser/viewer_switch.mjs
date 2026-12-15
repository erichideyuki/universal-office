// The TS/Rust switch of <universal-document-viewer> in a real Chromium (headless): the FROZEN TS viewer against this repository's
// element (Rust only since W4/Step 2, record "Write Rust-only (as built)": no `engine` attribute) on the committed fixture documents (record core/docs/modules/uo-bindings.md "The TS/Rust switch of the viewer"
// and "Write viewer and .doc without the TS engine (as built)"), and the memory of opening and closing documents with `engine="rust"`.
//
//   [UO_TS_ROOT=<frozen checkout, default clickcompliance-docx>] [UO_CHROMIUM=<chrome-headless-shell.exe>]
//   [UO_WASM_PATH=<.wasm: count,write build>] [UO_DOC_WASM=<.wasm: the write-doc build, uo-doc.wasm>]
//   [UO_SW_STRIDE=1] [UO_SW_SOAK=200] node crates/uo-wasm/tests/browser/viewer_switch.mjs [--mode parity|memory|all|phase0|speed|faults|guard|release]
//
// Wave B (W1 + W2): the TS side is the FROZEN viewer (`UO_TS_ROOT`, support/viewer-frozen.mjs: the frozen
// `<universal-document-viewer>` as `universal-document-viewer-ts` with the frozen packages, and the frozen `renderPdf` /
// `pdfNavigation` for the PDF facet); this repository's TS packages serve only this repository's element (phase 0 runs it without
// the attribute). Every compared document also compares `getLinks()`, `getCustomInlines()` and `goToBookmark` for every bookmark of
// the document (the scroll position too, except on documents with a Word-authority declaration), with a plugin inline renderer
// installed on both elements. Besides the fixtures, the parity phase runs the EXTRA documents, reported apart so the fixture counts
// stay comparable: the 11 committed `.doc` (the frozen TS `convertDocToDocx` against `uo-doc.wasm`, the Rust D4) and a generated
// plugin document (links, a bookmark, a plugin inline: the renderer's draw contexts, `measureText`, the pixels it paints and the
// `udv-inline-click`/`udv-link-click` details are compared too). Every run checks that this repository's page bundle holds no TS
// engine module (support/write-guard.mjs `engineModulesOf`). `--mode guard` (not part of `all`): the bundle reaches the engine
// packages only through COUNTING SHIMS; every public path of the element runs (fixtures, `.doc`, the queries, the plugin inline,
// the PDF) and must use 0 engine exports; the self-check is the bundle check over the frozen docx-core, which must see its modules.
//
// The page is the real thing: the viewer's `src/index.ts` and the Rust engine's JS bundled by the frozen esbuild with the settings
// of tools/build-pkg.mjs (`splitting`, `chunks/[name]-[hash]`, the same alias table, `@universal-office/write-engine`), served by a
// node:http server together with `chunks/uo-write.wasm` (the DEFAULT wasm URL, no `configureEngine`), the open fonts and the
// fixtures. Phase 0 proves that a viewer without `engine="rust"` requests neither the .wasm nor the engine's chunk and that the
// entry's static closure holds none of the engine's code. The parity phase compares, per fixture: page count and sizes, headings,
// comments, link boxes, the text layer (innerHTML), find hits, canvas pixels at two scales (byte for byte, tolerance 0) and the
// uncompressed PDF of the print layout. The memory phase opens and closes documents with `engine="rust"` and checks that every
// close releases the module (gate W3: no viewer holds a document) and that the live bytes and the buffer while a document is open
// are a flat line per document (each open is a fresh instance). `--mode release` (not part of `all`, gate W3) measures the release:
// the page's memory (`measureUserAgentSpecificMemory`, the page is cross-origin isolated in this mode) after closing a generated
// 500-page document with the module released and with it kept (pinned: the behaviour before W3), and the cost of the next open
// (a fresh instance from the cached compiled module and the fonts pushed again) against an open while another viewer keeps the
// module alive. `--mode speed` (not part of `all`) times the open: per-stage
// breakdown of both engines in three scenarios (S0 cold first load; S1 a new element per document; S2 one element for all documents),
// interleaved TS/Rust per document, UO_SW_ROUNDS (3) rounds of the corpus, UO_SW_SCENARIOS (S0,S1,S2). Instrumentation wraps prototypes
// in the page driver only; nothing in shipped code. `--mode faults` (not part of `all`; needs the count build: `uo_test_trap`) forces a
// trap of the wasm instance (the viewer must drop it, reload on the same element and open another element) and a refused font push
// (WriteError 5 from `pushFamily`: the document still loads with the substitute). `--mode serve` (real Safari on BrowserStack, which cannot
// reach localhost: expose UO_SW_PORT (8766) with a temporary tunnel, delete it after) launches no browser: `/` is a page that runs the
// same `compare` on every fixture and a short soak (UO_SW_SOAK, 30) by itself and POSTs each result to `/result` (appended to
// <outDir>/serve-results.jsonl and printed); then `/csp?v=strict|wasm|eval` probes whether the browser compiles wasm under a CSP
// without 'wasm-unsafe-eval'. Only git-tracked (open) fonts are served in this mode.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, copyFileSync, rmSync, appendFileSync } from 'node:fs';
import { join, dirname, resolve, extname, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fixtureDocs, relDoc, NOW } from '../support/paint-common.mjs';
import { FROZEN_ROOT, buildFrozenViewer } from './support/viewer-frozen.mjs';
import { guardAliases, engineModulesOf } from './support/write-guard.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const core = resolve(here, '../../../..');
const repo = resolve(core, '..');
const root = process.env.UO_TS_ROOT ?? FROZEN_ROOT;
if (!existsSync(join(root, 'write/packages/viewer/src/universal-document-viewer.ts'))) throw new Error(`UO_TS_ROOT: no frozen checkout at ${root}`);
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : dflt; };
const MODE = arg('--mode', 'all');
const GUARD = MODE === 'guard';
const docWasmPath = process.env.UO_DOC_WASM ?? join(core, 'target/agent-sw/wasm32-unknown-unknown/wasm/uo_doc.wasm');
const STRIDE = Number(process.env.UO_SW_STRIDE ?? 1);
const SOAK = Number(process.env.UO_SW_SOAK ?? 200);
const wasmPath = process.env.UO_WASM_PATH ?? join(core, 'target/agent-sw/wasm32-unknown-unknown/wasm/uo_wasm.wasm');
const outDir = join(process.env.CARGO_TARGET_DIR ?? join(core, 'target'), 'sw-viewer');
const out = join(outDir, 'out');
const fwd = (p) => p.replace(/\\/g, '/');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'chunks'), { recursive: true });

// ── the bundle: the settings and the alias table of tools/build-pkg.mjs buildProduct ───────────────
const W = (p) => fwd(join(repo, p));
// the TS side's PDF functions: the frozen ones (frozen.js); serve mode (real Safari, no frozen bundle) uses this repository's
const SERVE_MODE = MODE === 'serve';
const driver = `
import { UniversalDocumentViewerElement } from '${W('write/packages/viewer/src/index.ts')}';
${SERVE_MODE ? `export { renderPdf, pdfNavigation } from '${W('write/packages/docx-layout/src/index.ts')}';` : ''}
export { UniversalDocumentViewerElement };
const statsUrl = new URL('./stats.js', import.meta.url).href;
export const engineModule = () => import(statsUrl);
`;
const statsEntry = `export { loadViewerModule, viewerModuleLoaded, WriteError, __trapForTest } from '${W('core/crates/uo-wasm/js/viewer.ts')}';\n`;
writeFileSync(join(outDir, 'entry.mjs'), driver);
writeFileSync(join(outDir, 'stats.mjs'), statsEntry);
const INTERNAL = {
  '@universal-office/font-resolver': 'shared/fonts/src/index.ts',
  '@universal-office/ui': 'shared/ui/src/index.ts',
};
const alias = Object.fromEntries(Object.entries(INTERNAL).map(([n, f]) => [n, join(repo, f)]));
alias['@universal-office/write-engine'] = join(repo, 'core/crates/uo-wasm/js/viewer.ts');
alias['@universal-office/converter'] = join(root, 'converter/packages/converter/dist/index.js'); // the worktree has no node_modules: the converter's dist of the frozen root
const esbuildPath = join(root, 'write/node_modules/esbuild/lib/main.js');
const esbuild = createRequire(join(root, 'write/package.json'))(existsSync(esbuildPath) ? esbuildPath : 'esbuild');
// guard: this repository's engine packages through the counting shims
if (GUARD) Object.assign(alias, await guardAliases(esbuild, { repo, outDir, alias, nodePaths: [join(root, 'write/node_modules')] }));
// the TS side: the frozen viewer (serve mode: this repository's element on engine="ts")
const FROZEN_TS = !SERVE_MODE;
if (FROZEN_TS) await buildFrozenViewer(esbuild, { root, outDir, out });
// WordCraft study (attribution only): UO_SW_TS_WC=lines,page,tables,fields,d1 lays the Rust viewer out with those areas'
// frozen-TS rules (the `tsWc*` layout options, wasm bits 18–21; `d1` = the fields area's D1, the frozen English hyphenation
// data, `tsHyphenation`, bit 16), patched into the BUNDLED copy of write.mjs (nothing shipped changes); those areas' WordCraft
// declarations below are then left out. With all five, the Rust viewer must equal the TS on every document but for the
// declarations that are not WordCraft's — the proof that every WordCraft declaration is a WordCraft rule.
const TS_WC = (process.env.UO_SW_TS_WC ?? '').split(',').filter(Boolean);
const TS_WC_OPTION = { lines: ['tsWcLines'], page: ['tsWcPage'], tables: ['tsWcTables'], fields: ['tsWcFields'], d1: ['tsHyphenation'] };
for (const a of TS_WC) if (!TS_WC_OPTION[a]) throw new Error(`UO_SW_TS_WC: unknown area ${a} (lines, page, tables, fields, d1)`);
const tsWcPlugin = {
  name: 'ts-wc', setup(b) {
    b.onLoad({ filter: /[\\/]uo-wasm[\\/]js[\\/]write\.mjs$/ }, (args) => {
      let src = readFileSync(args.path, 'utf8');
      const force = `o = { ...o, ${TS_WC.flatMap((a) => TS_WC_OPTION[a]).map((k) => `${k}: true`).join(', ')} };`;
      for (const head of ['    layout(env, o = {}) {', "    hyphenationPatterns(env, appLanguages = ['pt-BR', 'en', 'es'], o = {}) {"]) {
        if (!src.includes(head)) throw new Error(`UO_SW_TS_WC: ${head.trim()} not found in write.mjs`);
        src = src.replace(head, () => `${head} ${force}`);
      }
      return { contents: src, loader: 'js' };
    });
  },
};
const built = await esbuild.build({
  entryPoints: { entry: join(outDir, 'entry.mjs'), stats: join(outDir, 'stats.mjs') },
  outdir: out, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', splitting: true, chunkNames: 'chunks/[name]-[hash]',
  minify: true, legalComments: 'none', alias, absWorkingDir: repo, nodePaths: [join(root, 'write/node_modules')], logLevel: 'warning', metafile: true,
  plugins: TS_WC.length ? [tsWcPlugin] : [],
});
if (TS_WC.length) console.log(`UO_SW_TS_WC: the Rust viewer with the frozen TS's rules of ${TS_WC.join(', ')} (WordCraft declarations left out)`);
copyFileSync(wasmPath, join(out, 'chunks', 'uo-write.wasm'));
// W1: the .doc converter next to the engine chunk (rust-engine.ts loads `new URL('uo-doc.wasm', import.meta.url)` on the first .doc)
const HAVE_DOC = existsSync(docWasmPath);
if (HAVE_DOC) copyFileSync(docWasmPath, join(out, 'chunks', 'uo-doc.wasm'));
else console.log(`(no uo-doc.wasm at ${docWasmPath}: set UO_DOC_WASM; the .doc documents are skipped)`);

// the closure the entry loads statically, and what only the dynamic import reaches
const outs = built.metafile.outputs;
const rel = (o) => fwd(o);
const closure = (o0) => { const seen = new Set(); const visit = (o) => { if (seen.has(o) || !outs[o]) return; seen.add(o); for (const i of outs[o].imports) if (i.kind === 'import-statement') visit(i.path); }; visit(o0); return seen; };
const entryOut = Object.keys(outs).find((o) => /(^|\/)entry\.js$/.test(rel(o)));
const staticSet = closure(entryOut);
const staticInputs = [...staticSet].flatMap((o) => Object.keys(outs[o].inputs)).map((f) => fwd(resolve(repo, f)));
const ENGINE_CODE = /core\/crates\/uo-wasm\/js\/(viewer|paint|picture|write|render|hyphen-patterns|doc)\.(ts|mjs)$|core\/crates\/uo-wasm\/js\/gen\//;
const leaked = staticInputs.filter((f) => ENGINE_CODE.test(f));
const engineChunk = Object.keys(outs).find((o) => /chunks\/rust-engine-/.test(rel(o)));
const onlyDynamic = new Set([...closure(engineChunk)].filter((o) => !staticSet.has(o)));
const kb = (n) => (n / 1024).toFixed(0);
console.log(`bundle: entry static closure ${staticSet.size} output(s) ${kb([...staticSet].reduce((n, o) => n + outs[o].bytes, 0))} KB; reachable only by import("./rust-engine"): ${onlyDynamic.size} output(s) ${kb([...onlyDynamic].reduce((n, o) => n + outs[o].bytes, 0))} KB + uo-write.wasm ${kb(readFileSync(wasmPath).length)} KB`);
let failures = 0;
const fail = (m) => { failures++; console.log(`FAIL ${m}`); };
if (leaked.length) fail(`the entry's static closure holds the engine's code: ${leaked.map((f) => relative(f)).join(', ')}`);
// W4/Step 2: no TS engine module in this repository's page bundle
const engineModules = engineModulesOf(built.metafile, repo, repo);
console.log(`bundle: ${engineModules.length} TS engine module(s) in this repository's page bundle${engineModules.length ? `: ${engineModules.slice(0, 8).join(', ')}` : ''}`);
if (engineModules.length) fail(`the page bundle holds TS engine modules: ${engineModules.join(', ')}`);
function relative(f) { return f.replace(fwd(repo) + '/', ''); }

// ── the server ──────────────────────────────────────────────────────────────────────────────────
const ONLY = process.env.UO_SW_ONLY; // a substring of the fixture path: run those documents only
// wave 7, merge fixer F2 round 2: besides the layout captures, pictures.docx (its 70-byte truncated PNG: neither viewer has the
// editor's decode fallback, so both leave the same placeholder) and Word's TOC documents with chapter page numbering (ED-713)
const F2_DOCS = [join(core, 'crates/uo-docx/tests/parity/d3/fixtures/pictures.docx'),
  ...['chapter', 'chapter-roman', 'roman'].map((v) => join(core, `crates/uo-docx-layout/tests/fidelity/toc-chap-${v}.docx`))];
const fixtures = [...fixtureDocs().filter((p, i) => i % STRIDE === 0), ...F2_DOCS].filter((p) => !ONLY || new RegExp(ONLY).test(p));
const docsByName = new Map(fixtures.map((p, i) => [`d${i}.docx`, p]));
// W1/W2: the EXTRA documents (reported apart): the committed .doc and the generated plugin document
const DOC_DIR = join(core, 'tests/fixtures/docx/doc');
const docFiles = HAVE_DOC ? readdirSync(DOC_DIR).filter((f) => f.endsWith('.doc')).sort().map((f) => join(DOC_DIR, f)).filter((p) => !ONLY || new RegExp(ONLY).test(p)) : [];
const pluginDoc = join(outDir, 'plugin-sample.docx');
writeFileSync(pluginDoc, pluginSampleDocx());
const extraByName = new Map([...docFiles.map((p, i) => [`x${i}.doc`, p]), ['xplugin.docx', pluginDoc]]);
// gate W3 (`--mode release`): the 500-page document of the memory records (gen_docs seed 14, 3,100 paragraphs), generated when absent
if (MODE === 'release') {
  const pages500 = join(outDir, 'pages500.docx');
  if (!existsSync(pages500)) {
    const { buildDocx, loadFflate } = await import(pathToFileURL(join(core, 'tools/bench/memory/gen_docs.mjs')).href);
    writeFileSync(pages500, buildDocx({ fflate: await loadFflate(root), seed: 14, paragraphs: 3100 }));
  }
  extraByName.set('pages500.docx', pages500);
}
for (const [n, p] of extraByName) docsByName.set(n, p);
/** The plugin document (the viewer's plugins test sample): external links, an internal link to a bookmark on page 2, a plugin
 *  inline (`wordnext:inline:acme.mark:{"id":7}`), as a .docx of stored entries. */
function pluginSampleDocx() {
  const Wn = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const r = (t) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
  const tag = `wordnext:inline:acme.mark:${encodeURIComponent(JSON.stringify({ id: 7 }))}`;
  const LINKS = [['rIdWeb', 'https://exemplo.test/politica'], ['rIdMail', 'mailto:etica@exemplo.test']];
  const parts = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + LINKS.map(([id, url]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${url}" TargetMode="External"/>`).join('') + '</Relationships>'],
    ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${Wn}><w:body>`
      + `<w:p>${r('Veja ')}<w:hyperlink r:id="rIdWeb">${r('o site')}</w:hyperlink>${r(' e ')}<w:hyperlink r:id="rIdMail">${r('escreva')}</w:hyperlink></w:p>`
      + `<w:p>${r('Leia o ')}<w:hyperlink w:anchor="cap2">${r('capítulo 2')}</w:hyperlink></w:p>`
      + `<w:p>${r('Marca: ')}<w:sdt><w:sdtPr><w:tag w:val="${tag}"/></w:sdtPr><w:sdtContent><w:r><w:rPr><w:b/><w:color w:val="1F4E79"/><w:sz w:val="28"/></w:rPr><w:t>Integridade</w:t></w:r></w:sdtContent></w:sdt>${r(' no meio do texto.')}</w:p>`
      + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
      + `<w:p><w:bookmarkStart w:id="0" w:name="cap2"/>${r('Capítulo 2')}<w:bookmarkEnd w:id="0"/></w:p>`
      + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
      + '</w:body></w:document>'],
  ];
  return storedZip(parts.map(([n, t]) => [n, new TextEncoder().encode(t)]));
}
/** a zip of stored entries */
function storedZip(entries) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunks = [], central = [];
  let off = 0;
  for (const [name, data] of entries) {
    const nb = new TextEncoder().encode(name), c = crc(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26);
    chunks.push(h, nb, data);
    const e = Buffer.alloc(46); e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(20, 4); e.writeUInt16LE(20, 6); e.writeUInt32LE(c, 16); e.writeUInt32LE(data.length, 20); e.writeUInt32LE(data.length, 24); e.writeUInt16LE(nb.length, 28); e.writeUInt32LE(off, 42);
    central.push(e, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...chunks, cd, end]);
}
const FONT_DIRS = [join(repo, 'site/assets/fonts'), join(repo, 'shared/fonts/files')];
const requests = [];
const SERVE = MODE === 'serve';
const TRACKED = SERVE ? new Set((await import('node:child_process')).execFileSync('git', ['ls-files', '--', ...FONT_DIRS], { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean).map((p) => basename(p))) : null;
const resultsFile = join(outDir, 'serve-results.jsonl');
const CSP = { strict: "default-src 'self'; script-src 'self'", wasm: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'", eval: "default-src 'self'; script-src 'self' 'unsafe-eval'" };
const CSP_NEXT = { strict: '/csp?v=wasm', wasm: '/csp?v=eval', eval: '/done' };
const MIME = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.json': 'application/json', '.docx': 'application/octet-stream', '.doc': 'application/msword' };
const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  requests.push(url);
  // gate W3: `measureUserAgentSpecificMemory` needs a cross-origin isolated page (every resource is same-origin)
  if (MODE === 'release') { res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp'); }
  const send = (file) => res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  if (SERVE) {
    const q = new URL(req.url, 'http://x').searchParams;
    console.log(new Date().toISOString(), req.method, url, (req.headers['user-agent'] ?? '').slice(0, 120));
    if (req.method === 'POST' && url === '/result') {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 4e6) req.destroy(); });
      req.on('end', () => { const line = body.replace(/\n/g, ' '); appendFileSync(resultsFile, line + '\n'); console.log('RESULT', line.slice(0, 600)); res.writeHead(204).end(); });
      return;
    }
    if (url === '/') return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(servePage());
    if (url === '/csp' && CSP[q.get('v')]) return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store', 'content-security-policy': CSP[q.get('v')] }).end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body><div id="s">csp ${q.get('v')}…</div><script src="/csp.js?v=${q.get('v')}&next=${encodeURIComponent(CSP_NEXT[q.get('v')])}"></script></body>`);
    if (url === '/csp.js') return res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }).end(cspProbe);
    if (url === '/done') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta name="viewport" content="width=device-width"><body style="font:28px sans-serif">DONE</body>');
  }
  if (url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">import * as e from "/out/entry.js"; window.__e = e; ' + (FROZEN_TS ? 'window.__f = await import("/out/frozen.js"); ' : '') + 'window.__ready = true;</script></body>');
  if (url.startsWith('/out/')) { const f = join(out, url.slice(5)); return f.startsWith(out) && existsSync(f) ? send(f) : res.writeHead(404).end(); }
  if (url.startsWith('/fonts/')) {
    const name = basename(url);
    if (/^[\w.-]+\.(ttf|json)$/.test(name) && (!TRACKED || TRACKED.has(name))) for (const d of FONT_DIRS) if (existsSync(join(d, name))) return send(join(d, name));
    return res.writeHead(404).end();
  }
  if (url.startsWith('/docs/')) { const f = docsByName.get(basename(url)); return f ? send(f) : res.writeHead(404).end(); }
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(SERVE ? Number(process.env.UO_SW_PORT ?? 8766) : 0, '127.0.0.1', r));

// ── Chromium ────────────────────────────────────────────────────────────────────────────────────
const { chromium } = createRequire(join(root, 'sheet/package.json'))('playwright');
const installed = (() => {
  const base = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  if (!existsSync(base)) return undefined;
  const dirs = readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort();
  const exe = dirs.length && join(base, dirs[dirs.length - 1], 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
  return exe && existsSync(exe) ? exe : undefined;
})();
const browser = SERVE ? null : await chromium.launch({ headless: true, executablePath: process.env.UO_CHROMIUM ?? installed });
const context = SERVE ? null : await browser.newContext({ timezoneId: 'UTC', deviceScaleFactor: 1, viewport: { width: 1280, height: 900 } });
let page = null;
const pageRequests = [];
/** a fresh page (a new module instance, a clean heap): the parity phase restarts it every BATCH documents, because the page
 *  accumulates canvases and FontFaces of both engines and a long run on one page slows down until it stops answering */
async function openPage() {
  if (page) await page.close();
  page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('crash', () => { console.log('PAGE CRASHED'); process.exit(2); });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.log('CONSOLE', m.text()); });
  page.on('request', (r) => pageRequests.push(r.url()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
}
const BATCH = Number(process.env.UO_SW_BATCH ?? 0);
if (!SERVE) await openPage();
const names = [...docsByName.keys()].filter((n) => !extraByName.has(n));
const extras = [...extraByName.keys()];
const label = (n) => relDoc(docsByName.get(n));

// the page-side driver (a function evaluated in the page; everything it needs is passed by argument)
const driverFn = () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fnv = (u8) => { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
  /** the plugin of the harness: a renderer for `acme.mark` (the plugin document) and for the fixtures' `mention` and `chip` inlines
   *  that records every draw context and paints over the fallback text */
  const draws = (window.__draws ??= { ts: [], rust: [], repo: [] });
  const plugin = (engine) => ({
    id: 'acme.harness',
    inlineRenderers: ['acme.mark', 'mention', 'chip'].map((type) => ({
      type,
      toText: (d) => `#${d?.id ?? '?'}`,
      draw: (c) => {
        const r = (v) => Math.round(v * 1000) / 1000;
        draws[engine].push({ x: r(c.xTwips), y: r(c.yTwips), b: r(c.baselineTwips), w: r(c.widthTwips), h: r(c.heightTwips), sizePt: c.sizePt, color: c.color,
          fallback: c.fallbackText, data: c.data, scale: r(c.scale), dark: c.dark, font: c.ctx.font.split('px')[0],
          props: JSON.stringify(Object.keys(c.props ?? {}).sort().map((k) => [k, c.props[k]])), m1: r(c.measureText('Integridade')), m2: r(c.measureText('Ã ç 中')) });
        c.ctx.fillStyle = '#2060c0';
        c.ctx.fillRect(c.xTwips * c.scale, c.yTwips * c.scale, c.widthTwips * c.scale, c.heightTwips * c.scale);
        c.ctx.fillStyle = '#ffffff';
        c.ctx.fillRect((c.xTwips + 40) * c.scale, (c.yTwips + 40) * c.scale, Math.max(0, c.measureText(c.fallbackText) - 80) * c.scale, 20 * c.scale);
      },
    })),
  });
  /** 'ts': the FROZEN viewer (serve mode has no frozen bundle: this repository's, so the comparison is Rust against Rust there);
   *  'rust' and 'repo': this repository's element (Rust only) */
  const make = (engine) => {
    const frozen = engine === 'ts' && !!window.__f;
    if (frozen && !customElements.get('universal-document-viewer-ts')) throw new Error('the frozen viewer is not defined');
    const el = document.createElement(frozen ? 'universal-document-viewer-ts' : 'universal-document-viewer');
    if (typeof el.use === 'function') el.use(plugin(engine));
    el.setAttribute('fonts', '/fonts');
    el.setAttribute('zoom', '100%');
    el.setAttribute('nocontrols', '');
    el.style.cssText = 'display:block;width:1000px;height:800px';
    document.body.appendChild(el);
    return el;
  };
  const fetchDoc = async (n) => new Uint8Array(await (await fetch(`/docs/${n}`)).arrayBuffer());
  /** the queries of W2: links, plugin inlines, every bookmark (the TS model's names; the scroll position after each jump) */
  const queriesOf = async (ts, rust, bad, res, positions) => {
    const j = (v) => JSON.stringify(v);
    const la = ts.getLinks(), lb = rust.getLinks();
    if (j(la) !== j(lb)) bad('links', `${j(la).slice(0, 160)} vs ${j(lb).slice(0, 160)}`);
    const ia = ts.getCustomInlines(), ib = rust.getCustomInlines();
    if (j(ia) !== j(ib)) bad('inlines', `${j(ia).slice(0, 160)} vs ${j(ib).slice(0, 160)}`);
    for (const t of new Set(ia.map((c) => c.type))) if (j(ts.getCustomInlines(t)) !== j(rust.getCustomInlines(t))) bad('inlines', `type ${t}`);
    const marks = [...(ts.full?.bookmarks?.keys?.() ?? [])];
    for (const name of [...marks, 'nao-existe']) {
      const a = ts.goToBookmark(name), b = rust.goToBookmark(name);
      if (a !== b) { bad('bookmarks', `${name}: ${a} vs ${b}`); continue; }
      if (a && positions) {
        const sa = ts.scroller.scrollTop, sb = rust.scroller.scrollTop;
        if (Math.abs(sa - sb) > 0.5) bad('bookmarks', `${name}: scroll ${sa} vs ${sb}`);
      }
    }
    res.facets.links = la.length; res.facets.inlines = ia.length; res.facets.bookmarks = marks.length;
  };
  /** the plugin inline and the anchor link clicked (`activate` at the box centre): the event details */
  const clicks = (el) => {
    const out = [];
    const on = (t) => (e) => { out.push([t, JSON.stringify(e.detail)]); e.preventDefault?.(); };
    const fi = on('inline'), fl = on('link');
    el.addEventListener('udv-inline-click', fi); el.addEventListener('udv-link-click', fl);
    const inl = el.inlineBoxes.flat()[0];
    if (inl) el.activate({ page: inl.page, x: inl.x + inl.w / 2, y: inl.y + inl.h / 2 });
    const anchor = el.linkBoxes.flat().find((b) => b.value.startsWith('#'));
    if (anchor) el.activate({ page: anchor.page, x: anchor.x + anchor.w / 2, y: anchor.y + anchor.h / 2 });
    el.removeEventListener('udv-inline-click', fi); el.removeEventListener('udv-link-click', fl);
    return out;
  };
  const settle = async (el) => {
    let last = -1, stable = 0;
    for (let n = 0; n < 80 && stable < 4; n++) {
      await sleep(40);
      if (el.layoutVersion === last) stable++; else { stable = 0; last = el.layoutVersion; }
    }
  };
  const textOf = (el, i) => {
    const div = document.createElement('div');
    el.fillText(i, { text: div, top: 0, h: Math.round(el.pageHeightTw(i) * el.pxPerTw(i)) }, true);
    return div;
  };
  const render = async (el, i, s) => {
    const p = el.layout.pages[i];
    const W = Math.max(1, Math.round(p.widthTw * s)), H = Math.min(3200, Math.max(1, Math.round(p.heightTw * s)));
    let last = null, data = null, settled = false;
    for (let round = 0; round < 12; round++) {
      const cv = document.createElement('canvas');
      el.drawPage(i, cv, W, H, W / p.widthTw, 0, false);
      data = cv.getContext('2d').getImageData(0, 0, W, H).data;
      cv.width = cv.height = 0; // release the backing store now: iOS Safari has a small canvas memory budget (getContext returns null past it)
      const h = fnv(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      if (h === last) { settled = true; break; }
      last = h;
      if (round > 0) await sleep(40);
    }
    return { data, W, H, settled };
  };
  // ── speed instrumentation (prototype wrappers; accumulates into window.__T, reset per measured load) ──
  const MARK = Symbol('speed');
  const missingHooks = new Set();
  const T = () => (window.__T ??= {});
  const add = (k, ms) => { const s = (T()[k] ??= { ms: 0, n: 0 }); s.ms += ms; s.n++; };
  const wrap = (proto, name, key, kind, extra) => {
    if (!proto || typeof proto[name] !== 'function') { missingHooks.add(key); return; }
    proto[MARK] ??= new Set();
    if (proto[MARK].has(name)) return;
    proto[MARK].add(name);
    const f = proto[name];
    proto[name] = kind === 'async'
      ? async function (...a) { const t0 = performance.now(); extra?.pre?.(t0); try { return await f.apply(this, a); } finally { const t1 = performance.now(); add(key, t1 - t0); extra?.post?.(t1); } }
      : function (...a) { const t0 = performance.now(); extra?.pre?.(t0); try { return f.apply(this, a); } finally { const t1 = performance.now(); add(key, t1 - t0); extra?.post?.(t1); } };
  };
  const instrument = (el) => {
    const P = Object.getPrototypeOf(el);
    wrap(P, 'setLayout', 'ts.setLayout', 'sync', { pre: (t) => { const r = T(); if (r._p !== undefined) { add('ts.layoutPass', t - r._p); r._p = undefined; } } });
    wrap(P, 'provider', 'ts.provider', 'sync', { pre: (t) => { const r = T(); r._p = t; if (r._la !== undefined) { add('ts.hyphenation', t - r._la); r._la = undefined; } } });
    wrap(P, 'relayout', 'relayout', 'async');
    if (el.fonts) {
      wrap(Object.getPrototypeOf(el.fonts), 'loadAssets', 'ts.loadAssets', 'async', { post: (t) => { T()._la = t; } });
      wrap(Object.getPrototypeOf(el.fonts), 'loadMissing', 'ts.loadMissing', 'async');
    }
    const rs = el.rust;
    if (rs) {
      const RP = Object.getPrototypeOf(rs);
      for (const m of ['open', 'prepare', 'supply', 'fetchLater']) if (typeof RP[m] === 'function') wrap(RP, m, `rust.${m}`, 'async');
      if (typeof RP.pushNow === 'function') wrap(RP, 'pushNow', 'rust.pushNow', 'sync');
      if (rs.doc) {
        wrap(Object.getPrototypeOf(rs.doc), 'layout', 'rust.layout', 'sync');
        wrap(Object.getPrototypeOf(rs.doc.inner), 'layout', 'rust.wasmLayout', 'sync');
      }
      const env = rs.env;
      if (env) for (const m of ['pushAsset', 'pushFamily', 'registerHyphenation', 'takeMissing']) wrap(Object.getPrototypeOf(env), m, `rust.${m}`, 'sync');
    }
  };
  const timedLoad = async (el, bytes) => {
    window.__T = {};
    const t0 = performance.now();
    await el.loadDocx(bytes);
    const loadMs = performance.now() - t0;
    const stages = {};
    for (const [k, v] of Object.entries(window.__T)) if (!k.startsWith('_')) stages[k] = { ms: v.ms, n: v.n };
    return { loadMs, stages };
  };
  const firstPage = (el) => {
    const p = el.layout.pages[0];
    const W = Math.max(1, Math.round(p.widthTw / 15)), H = Math.max(1, Math.round(p.heightTw / 15));
    const cv = document.createElement('canvas');
    const t0 = performance.now();
    el.drawPage(0, cv, W, H, W / p.widthTw, 0, false);
    return performance.now() - t0;
  };
  const one = async (el, engine, n, bytes) => {
    const r = await timedLoad(el, bytes);
    const firstMs = firstPage(el);
    const passes = engine === 'ts' ? (r.stages['ts.provider']?.n ?? 0) : (r.stages['rust.layout']?.n ?? 0);
    return { n, engine, loadMs: r.loadMs, firstMs, stages: r.stages, passes };
  };
  const loadedLayoutEngine = (el) => el.layout?.engine ?? 'ts';
  return {
    async phase0(names) {
      const out = [];
      for (const n of names) {
        const el = make('repo');
        const t0 = performance.now();
        await el.loadDocx(await fetchDoc(n));
        out.push({ n, pages: el.getPageCount(), ms: performance.now() - t0, engine: loadedLayoutEngine(el) });
        el.remove();
      }
      return out;
    },
    async compare(n, scales, positions = true) {
      window.__step = `${n}: fetch`;
      const bytes = await fetchDoc(n);
      const ts = make('ts'), rust = make('rust');
      const res = { n, mismatches: [], facets: {} };
      draws.ts.length = 0; draws.rust.length = 0;
      const bad = (facet, detail) => res.mismatches.push({ facet, detail });
      try {
        let t0 = performance.now();
        window.__step = `${n}: ts.loadDocx`;
        await ts.loadDocx(bytes);
        res.tsMs = performance.now() - t0;
        t0 = performance.now();
        window.__step = `${n}: rust.loadDocx`;
        await rust.loadDocx(bytes);
        window.__step = `${n}: settle`;
        res.rustMs = performance.now() - t0;
        await document.fonts.ready;
        await Promise.all([settle(ts), settle(rust)]);
        // the draw contexts of the settled layouts only (the passes before the fonts arrived paint other boxes)
        draws.ts.length = 0; draws.rust.length = 0;
        // a document with a Word-authority declaration: its inline boxes may sit elsewhere, so no renderer is installed there (the
        // renderer's contract clears the fallback text's box, which would paint the moved box)
        if (!positions) for (const el of [ts, rust]) el.unuse?.('acme.harness');
        if (loadedLayoutEngine(ts) !== 'ts' || loadedLayoutEngine(rust) !== 'rust') bad('engine', `${loadedLayoutEngine(ts)} / ${loadedLayoutEngine(rust)}`);
        const A = ts.layout.pages, B = rust.layout.pages;
        res.pages = A.length;
        // (1) page count and sizes
        if (A.length !== B.length) bad('pages', `${A.length} vs ${B.length}`);
        else for (let i = 0; i < A.length; i++) if (A[i].widthTw !== B[i].widthTw || A[i].heightTw !== B[i].heightTw) bad('sizes', `page ${i}: ${A[i].widthTw}x${A[i].heightTw} vs ${B[i].widthTw}x${B[i].heightTw}`);
        res.facets.sizes = A.length;
        const n0 = Math.min(A.length, B.length);
        // (2) headings, comments, link boxes
        const j = (v) => JSON.stringify(v);
        if (j(ts.getHeadings()) !== j(rust.getHeadings())) bad('headings', `${j(ts.getHeadings()).slice(0, 200)} vs ${j(rust.getHeadings()).slice(0, 200)}`);
        if (j(ts.getComments()) !== j(rust.getComments())) bad('comments', 'differ');
        const boxes = (el) => el.linkBoxes.map((pg) => pg.map(({ page, x, y, w, h, value }) => ({ page, x, y, w, h, value })));
        if (j(boxes(ts)) !== j(boxes(rust))) bad('linkBoxes', `${boxes(ts).flat().length} vs ${boxes(rust).flat().length}`);
        res.facets.headings = ts.getHeadings().length; res.facets.comments = ts.getComments().length; res.facets.linkBoxes = boxes(ts).flat().length;
        // (3) the text layer and (4) find hits
        const texts = [[], []];
        let textLen = 0;
        for (let i = 0; i < n0; i++) {
          const a = textOf(ts, i), b = textOf(rust, i);
          texts[0].push(a.textContent.toLowerCase()); texts[1].push(b.textContent.toLowerCase());
          if (a.innerHTML !== b.innerHTML) bad('textLayer', `page ${i}: ${a.innerHTML.length} vs ${b.innerHTML.length} chars of markup`);
          textLen += a.textContent.length;
        }
        res.facets.textChars = textLen;
        const freq = new Map();
        for (const t of texts[0]) for (const w of t.match(/\p{L}{4,}/gu) ?? []) freq.set(w, (freq.get(w) ?? 0) + 1);
        const queries = [...freq.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 5).map((e) => e[0]);
        const accent = [...freq.keys()].sort().find((w) => /[^\x00-\x7f]/.test(w));
        if (accent) queries.push(accent);
        const count = (t, q) => { let c = 0, at = -1; while ((at = t.indexOf(q, at + 1)) >= 0) c++; return c; };
        let hits = 0;
        for (const q of queries) for (let i = 0; i < n0; i++) {
          const a = count(texts[0][i], q), b = count(texts[1][i], q);
          hits += a;
          if (a !== b) bad('find', `"${q}" page ${i}: ${a} vs ${b}`);
        }
        res.facets.queries = queries.length; res.facets.hits = hits;
        window.__step = `${n}: links, inlines, bookmarks`;
        await queriesOf(ts, rust, bad, res, positions);
        window.__step = `${n}: pixels`;
        // (5) pixels: warm up (images and faces decode asynchronously), then two settled renders per page and scale
        for (const s of scales) for (let i = 0; i < n0; i++) { await render(ts, i, s); await render(rust, i, s); }
        await sleep(120);
        let px = 0, ink = 0, renders = 0, unsettled = 0;
        for (const s of scales) for (let i = 0; i < n0; i++) {
          const a = await render(ts, i, s), b = await render(rust, i, s);
          renders++;
          if (!a.settled || !b.settled) unsettled++;
          px += a.W * a.H;
          let diff = 0, first = -1;
          for (let k = 0; k < a.data.length; k += 4) {
            if (a.data[k] !== 255 || a.data[k + 1] !== 255 || a.data[k + 2] !== 255) ink++;
            if (a.data[k] !== b.data[k] || a.data[k + 1] !== b.data[k + 1] || a.data[k + 2] !== b.data[k + 2] || a.data[k + 3] !== b.data[k + 3]) { diff++; if (first < 0) first = k / 4; }
          }
          if (diff) bad('pixels', `page ${i} scale ${s.toFixed(4)}: ${diff} of ${a.W * a.H} px differ (first at ${first % a.W},${Math.floor(first / a.W)})${a.settled && b.settled ? '' : ' [unsettled]'}`);
        }
        res.facets.pixels = px; res.facets.ink = ink; res.facets.renders = renders; res.facets.unsettled = unsettled;
        // the plugin inline renderer: every draw context (the TS `paintCustomInlines` against the Rust path's), and the clicks
        const dj = (v) => JSON.stringify(v);
        const uniq = (list) => [...new Set(list.map((d) => dj(d)))].map((t) => JSON.parse(t));
        draws.ts.splice(0, draws.ts.length, ...uniq(draws.ts)); draws.rust.splice(0, draws.rust.length, ...uniq(draws.rust));
        if (dj(draws.ts) !== dj(draws.rust)) bad('inlineDraws', `${draws.ts.length} vs ${draws.rust.length}: ${dj(draws.ts[0] ?? null).slice(0, 300)} vs ${dj(draws.rust[0] ?? null).slice(0, 300)}`);
        res.facets.inlineDraws = draws.ts.length;
        const ca = clicks(ts), cb = clicks(rust);
        if (dj(ca) !== dj(cb)) bad('clicks', `${dj(ca).slice(0, 200)} vs ${dj(cb).slice(0, 200)}`);
        res.facets.clicks = ca.length;
        window.__step = `${n}: pdf`;
        // (6) the uncompressed PDF of the print layout
        const lay = ts.printLayout();
        const pdfTs = renderPdfFn(lay, { compress: false, navigation: pdfNavFn(ts.full, lay) });
        const pdfRust = rust.printLayout().pdf({ compress: false });
        res.facets.pdfBytes = pdfTs.length;
        if (pdfTs.length !== pdfRust.length || fnv(pdfTs) !== fnv(pdfRust)) bad('pdf', `${pdfTs.length} B (${fnv(pdfTs)}) vs ${pdfRust.length} B (${fnv(pdfRust)})`);
      } catch (e) {
        bad('exception', String(e?.stack ?? e).slice(0, 400));
      } finally {
        ts.remove(); rust.remove();
      }
      return res;
    },
    /** speed: `scenario` S1 (new element per document) or S2 (one element per engine); alternating order per document */
    async speed(names, scenario) {
      const rows = [];
      const warm = [make('ts'), make('rust')];
      const b0 = await fetchDoc(names[0]);
      for (const e of warm) await e.loadDocx(b0);
      for (const e of warm) instrument(e);
      for (const e of warm) e.remove();
      const long = scenario === 'S2' ? { ts: make('ts'), rust: make('rust') } : null;
      if (long) { for (const e of Object.values(long)) { await e.loadDocx(b0); instrument(e); } }
      for (let k = 0; k < names.length; k++) {
        const n = names[k];
        const bytes = await fetchDoc(n);
        for (const engine of k % 2 === 0 ? ['ts', 'rust'] : ['rust', 'ts']) {
          const el = long ? long[engine] : make(engine);
          rows.push(await one(el, engine, n, bytes));
          if (!long) el.remove();
          await sleep(0);
        }
      }
      if (long) for (const e of Object.values(long)) e.remove();
      return { rows, missing: [...missingHooks] };
    },
    /** S0: the cold first load of one document on a fresh page with one engine */
    async cold(n, engine) {
      const el = make(engine);
      const r = await timedLoad(el, await fetchDoc(n));
      el.remove();
      return r;
    },
    /** faults: a trap of the wasm instance, then a refused font push; every step is reported, the node side asserts */
    async faults(n0, n1, n2, n3) {
      const engine = await engineModuleFn();
      const out = {};
      const watch = (el) => { const ev = []; el.addEventListener('udv-loaded', () => ev.push('loaded')); el.addEventListener('udv-error', () => ev.push('error')); return ev; };
      const trap = () => { try { engine.__trapForTest(); return 'no throw'; } catch (e) { return e?.constructor?.name ?? String(e); } };
      const attempt = async (el, n) => { try { await el.loadDocx(await fetchDoc(n)); await settle(el); return null; } catch (e) { return String(e?.message ?? e); } };
      // (1) a trap while a document is open
      const A = make('rust');
      const evA = watch(A);
      out.a0 = await attempt(A, n0);
      const mod0 = await engine.loadViewerModule();
      out.pagesA0 = A.getPageCount();
      out.before = mod0.stats();
      out.trap = trap();
      out.deadAfterTrap = mod0.dead;
      evA.length = 0;
      out.a1 = await attempt(A, n1);
      out.eventsA1 = evA.slice();
      const T = make('ts');
      await T.loadDocx(await fetchDoc(n1)); await settle(T);
      out.pagesA1 = A.getPageCount(); out.pagesTs1 = T.getPageCount();
      T.remove();
      const mod1 = await engine.loadViewerModule();
      out.freshModule = mod1 !== mod0 && !mod1.dead;
      const B = make('rust');
      const evB = watch(B);
      out.b = await attempt(B, n2);
      out.eventsB = evB.slice();
      out.pagesB = B.getPageCount();
      A.remove(); B.remove();
      await sleep(50);
      out.after = mod1.stats();
      // (2) a refused font push (OverBudget on the page environment): the document still loads, with the substitute
      const C0 = make('rust');
      await attempt(C0, n0);
      const proto = Object.getPrototypeOf(C0.rust.env);
      const orig = proto.pushFamily;
      let thrown = 0;
      proto.pushFamily = function () { thrown++; throw new engine.WriteError(5, 0, 0, 'test', 'pushFamily'); };
      out.trap2 = trap(); // a new instance has an empty page environment: every family is pushed again
      C0.remove();
      const C = make('rust');
      const evC = watch(C);
      out.c = await attempt(C, n3);
      out.eventsC = evC.slice();
      out.pagesC = C.getPageCount();
      const T3 = make('ts');
      await T3.loadDocx(await fetchDoc(n3)); await settle(T3);
      out.pagesTs3 = T3.getPageCount(); T3.remove();
      out.thrown = thrown;
      proto.pushFamily = orig;
      C.remove();
      const D = make('rust');
      const evD = watch(D);
      out.d = await attempt(D, n2);
      out.eventsD = evD.slice();
      out.pagesD = D.getPageCount();
      D.remove();
      return out;
    },
    /** guard: every public path of this repository's element on engine="rust" with the counters on; then the self-check */
    async guard(names) {
      const g = () => (globalThis.__uoGuard ??= { on: false, calls: new Map(), stacks: new Map() });
      const start = () => { g().calls.clear(); g().stacks?.clear?.(); g().on = true; };
      const read = () => { g().on = false; return [...g().calls.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => [k, c, g().stacks?.get?.(k) ?? '']); };
      const errors = [];
      let pages = 0, docs = 0;
      start();
      for (const n of names) {
        const el = make('rust');
        try {
          await el.loadDocx(await fetchDoc(n));
          await settle(el);
          docs++;
          el.getHeadings(); el.getComments(); el.getLinks(); el.getCustomInlines(); el.getCustomInlines('acme.mark');
          for (const l of el.getLinks()) if (l.anchor) el.goToBookmark(l.anchor);
          el.goToBookmark('nao-existe');
          clicks(el);
          for (let i = 0; i < el.getPageCount(); i++) { await render(el, i, 1 / 15); textOf(el, i); pages++; }
          // gate W5: exportPdf/downloadPdf are promises (the PDF in a worker or page by page)
          if ((await el.exportPdf()).length < 100) errors.push(`${n}: empty PDF`);
          el.addEventListener('udv-download', (e) => e.preventDefault()); el.addEventListener('udv-download-pdf', (e) => e.preventDefault());
          el.download(); await el.downloadPdf();
          el.setAttribute('view', 'web'); await settle(el); el.setAttribute('view', 'print'); await settle(el);
        } catch (e) { errors.push(`${n}: ${String(e?.stack ?? e).slice(0, 300)}`); } finally { el.remove(); }
      }
      const used = read();
      return { used, errors, pages, docs };
    },
    async soak(names, count) {
      const engine = await engineModuleFn();
      const series = [];
      for (let k = 0; k < count; k++) {
        window.__soakK = k;
        const el = make('rust');
        await el.loadDocx(await fetchDoc(names[k % names.length]));
        // the page's module, loaded by the viewer (the default source is the viewer's own)
        const mod = await engine.loadViewerModule();
        const pages = el.getPageCount();
        const during = mod.stats();
        el.remove();
        // gate W3: no viewer holds a document any more, so the module is released (a fresh instance for the next open)
        const s = mod.stats();
        series.push({ k, pages, buffer: during.buffer, live: during.live, handles: s.handles, pageEnvs: during.pageEnvs, duringHandles: during.handles, released: mod.dead && !engine.viewerModuleLoaded() });
      }
      return series;
    },
    /** gate W3: opens `big` in a viewer and closes it; `pin` keeps the module as before W3 (as an editor does). The memory object is
     *  kept behind a WeakRef (`w3Probe`: collected = returned). */
    async w3Open(big, pin) {
      const engine = await engineModuleFn();
      const bytes = await fetchDoc(big);
      const el = make('repo');
      const t0 = performance.now();
      await el.loadDocx(bytes);
      await settle(el);
      const ms = performance.now() - t0;
      const mod = await engine.loadViewerModule();
      if (pin) { mod.pin(); window.__w3pinned = mod; }
      const s = mod.stats();
      window.__w3mem = new WeakRef(mod.exports.memory);
      const pages = el.getPageCount();
      el.remove();
      return { pages, ms, buffer: s.buffer, handles: s.handles, pageEnvs: s.pageEnvs, released: mod.dead, loaded: engine.viewerModuleLoaded() };
    },
    w3Probe() {
      const m = window.__w3mem?.deref();
      return { alive: m !== undefined, buffer: m ? m.buffer.byteLength : 0 };
    },
    async w3Uas() {
      if (!self.crossOriginIsolated || typeof performance.measureUserAgentSpecificMemory !== 'function') return null;
      // the harness's fixed clock replaces `performance` (Playwright's clock): the method may answer nothing there
      const r = performance.measureUserAgentSpecificMemory();
      if (!r || typeof r.then !== 'function') return null;
      const m = await r.catch(() => null);
      return m?.bytes ?? null;
    },
    /** gate W3: `reps` opens of `small`, each in a new viewer removed afterwards; `warm`: another viewer keeps a document open (the
     *  module is never released), else each open follows a release (a fresh instance, the fonts pushed again). Milliseconds of
     *  `loadDocx` (to the first layout installed) and of the settled layout; the asset bytes the page fetched are counted apart. */
    async w3Time(small, reps, warm) {
      const engine = await engineModuleFn();
      const bytes = await fetchDoc(small);
      let holder = null;
      if (warm) { holder = make('repo'); await holder.loadDocx(bytes); await settle(holder); }
      const rows = [];
      for (let i = 0; i < reps; i++) {
        const el = make('repo');
        const t0 = performance.now();
        await el.loadDocx(bytes);
        const load = performance.now() - t0;
        await settle(el);
        const settled = performance.now() - t0;
        const mod = await engine.loadViewerModule();
        el.remove();
        rows.push({ load, settled, released: mod.dead });
      }
      holder?.remove();
      return rows;
    },
  };
};
// ── serve: the page runs the driver itself (real Safari) ────────────────────────────────────────
function servePage() {
  const soakDocs = names.slice(0, 4);
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<body style="margin:0"><div id="s" style="font:24px -apple-system,sans-serif;padding:8px">running…</div><pre id="r" style="font-size:11px;white-space:pre-wrap;padding:8px"></pre>
<script>
// the fixed clock of the Chromium runs (page.clock.setFixedTime(NOW)): TIME/DATE fields must not differ between the two loads
(function () { var N = ${NOW}, RD = Date; var FD = function (y, m, d, h, mi, s, ms) { if (!(this instanceof FD)) return new RD(N).toString(); var a = arguments.length === 0 ? [N] : Array.prototype.slice.call(arguments); return new (Function.prototype.bind.apply(RD, [null].concat(a)))(); }; FD.prototype = RD.prototype; FD.now = function () { return N; }; FD.UTC = RD.UTC; FD.parse = RD.parse; window.Date = FD; })();
var post = function (o) { o.ua = navigator.userAgent; return fetch('/result', { method: 'POST', body: JSON.stringify(o) }).catch(function () {}); };
window.onerror = function (m, src, l, c) { post({ kind: 'fatal', error: String(m) + ' ' + src + ':' + l + ':' + c }); };
window.addEventListener('unhandledrejection', function (e) { post({ kind: 'fatal', error: 'unhandled ' + String(e.reason && e.reason.stack || e.reason) }); });
</script>
<script type="module">
import * as e from '/out/entry.js';
const renderPdfFn = e.renderPdf, pdfNavFn = e.pdfNavigation, engineModuleFn = e.engineModule;
const api = (${driverFn.toString()})();
const names = ${JSON.stringify(names)}, scales = [1 / 15, 2 / 15];
const show = (t) => { document.getElementById('s').textContent = t; };
const log = (t) => { document.getElementById('r').textContent += t + String.fromCharCode(10); };
// /?solo=ts|rust&docs=d5.docx,d12.docx: ONE viewer of one engine per document (no comparison), to tell an engine's memory from the
// harness's two viewers side by side; each document opens, settles, scrolls through every page and closes
const qs = new URLSearchParams(location.search);
if (qs.get('solo')) {
  const engine = qs.get('solo');
  for (const n of (qs.get('docs') ?? '').split(',').filter(Boolean)) {
    const key = 'uo-solo-' + engine + '-' + n;
    if (sessionStorage.getItem(key)) { await post({ kind: 'solo', engine, n, crashed: true }); continue; }
    sessionStorage.setItem(key, '1');
    show('solo ' + engine + ' ' + n);
    const el = document.createElement('universal-document-viewer');
    el.setAttribute('engine', engine); el.setAttribute('fonts', '/fonts'); el.setAttribute('zoom', '100%'); el.setAttribute('nocontrols', '');
    el.style.cssText = 'display:block;width:1000px;height:800px';
    document.body.appendChild(el);
    const t0 = performance.now();
    let err = null;
    try {
      await el.loadDocx(new Uint8Array(await (await fetch('/docs/' + n)).arrayBuffer()));
      await new Promise((r) => setTimeout(r, 1500));
      const sc = el.shadowRoot && [...el.shadowRoot.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 10);
      if (sc) for (let y = 0; y <= sc.scrollHeight; y += 600) { sc.scrollTop = y; await new Promise((r) => setTimeout(r, 200)); }
    } catch (e2) { err = String(e2 && e2.stack || e2); }
    await post({ kind: 'solo', engine, n, pages: el.getPageCount?.(), ms: performance.now() - t0, err, layoutEngine: el.layout?.engine ?? 'ts' });
    el.remove();
    await new Promise((r) => setTimeout(r, 1000));
  }
  await post({ kind: 'solo-end', engine });
  show('solo done');
  await new Promise(() => {}); // stop here: the comparison below does not run
}
const sim = new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,23,1,21,0,253,12,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,26,11]);
await post({ kind: 'start', simd: WebAssembly.validate(sim), offscreen: typeof OffscreenCanvas, fontKerning: 'fontKerning' in CanvasRenderingContext2D.prototype, dpr: devicePixelRatio, names: names.length });
// a tab that the OS kills (iOS memory) reloads the page: resume after the document that was running, recorded as a crash with its
// last step (window.__step of the driver, mirrored to sessionStorage and to the server as it changes)
let bad = 0, pages = 0, from = 0;
const at = sessionStorage.getItem('uo-at');
if (at !== null) {
  const crashed = { kind: 'crash', at, step: sessionStorage.getItem('uo-step') };
  await post(crashed);
  if (at === 'soak') from = names.length; else from = Number(at) + 1;
  sessionStorage.setItem('uo-crashes', String(Number(sessionStorage.getItem('uo-crashes') ?? 0) + 1));
}
let lastStep = null;
setInterval(() => { if (window.__step !== lastStep) { lastStep = window.__step; sessionStorage.setItem('uo-step', String(lastStep)); post({ kind: 'step', step: lastStep }); } }, 250);
for (let i = from; i < names.length; i++) {
  sessionStorage.setItem('uo-at', String(i));
  show('compare ' + (i + 1) + '/' + names.length);
  let r;
  try { r = await api.compare(names[i], scales); } catch (err) { r = { n: names[i], mismatches: [{ facet: 'exception', detail: String(err && err.stack || err) }], facets: {} }; }
  if (r.mismatches.length) bad++;
  pages += r.pages || 0;
  log(names[i] + ' ' + (r.pages || 0) + 'p ' + (r.mismatches.length ? 'MISMATCH ' + JSON.stringify(r.mismatches.slice(0, 2)) : 'ok') + ' ts ' + Math.round(r.tsMs) + ' rust ' + Math.round(r.rustMs));
  await post({ kind: 'row', i, row: r });
}
show('soak');
sessionStorage.setItem('uo-at', 'soak');
window.__step = 'soak';
let series = null;
try { series = await api.soak(${JSON.stringify(soakDocs)}, ${Number(process.env.UO_SW_SOAK ?? 30)}); } catch (err) { series = String(err && err.stack || err); }
await post({ kind: 'soak', series });
sessionStorage.removeItem('uo-at');
const crashes = Number(sessionStorage.getItem('uo-crashes') ?? 0);
const ok = bad === 0 && crashes === 0;
await post({ kind: 'end', ok, documents: names.length - from, from, pages, differ: bad, crashes });
show((ok ? 'PASS ' : 'FAIL ') + names.length + ' documents, ' + pages + ' pages, ' + bad + ' differ');
setTimeout(() => { location.href = '/csp?v=strict'; }, 1500);
</script></body>`;
}
const cspProbe = `(function () {
  var p = new URLSearchParams(document.currentScript.src.split('?')[1]);
  var v = p.get('v'), next = p.get('next');
  var bytes = new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,127,3,2,1,0,7,5,1,1,102,0,0,10,6,1,4,0,65,42,11]);
  var done = function (o) { o.kind = 'csp'; o.v = v; o.ua = navigator.userAgent; document.getElementById('s').textContent = 'csp ' + v + ': ' + JSON.stringify(o);
    fetch('/result', { method: 'POST', body: JSON.stringify(o) }).catch(function () {}).then(function () { setTimeout(function () { location.href = next; }, 800); }); };
  var violations = [];
  document.addEventListener('securitypolicyviolation', function (e) { violations.push(e.violatedDirective + ' ' + e.blockedURI); });
  var r = {};
  try { r.validate = WebAssembly.validate(bytes); } catch (e) { r.validate = 'threw ' + e; }
  WebAssembly.compile(bytes).then(function (m) { return WebAssembly.instantiate(m); })
    .then(function (i) { r.compile = 'ok ' + i.exports.f(); }, function (e) { r.compile = 'refused ' + e; })
    .then(function () { return WebAssembly.instantiate(bytes).then(function (x) { r.instantiateBytes = 'ok ' + x.instance.exports.f(); }, function (e) { r.instantiateBytes = 'refused ' + e; }); })
    .then(function () { r.violations = violations; done(r); });
})();
`;
if (SERVE) {
  console.log(`serve: http://127.0.0.1:${server.address().port}/ (${names.length} documents; results in ${resultsFile}); Ctrl+C to stop`);
  await new Promise(() => {});
}
const evalDriver = () => page.evaluateHandle(`(() => { const renderPdfFn = window.__f ? window.__f.tsRenderPdf : window.__e.renderPdf, pdfNavFn = window.__f ? window.__f.tsPdfNavigation : window.__e.pdfNavigation, engineModuleFn = window.__e.engineModule; return (${driverFn.toString()})(); })()`);

const t00 = Date.now();
let api = await evalDriver();
const sumBy = (rows, f) => rows.reduce((n, r) => n + (f(r) ?? 0), 0);

// ── phase 0 ─────────────────────────────────────────────────────────────────────────────────────
if (MODE === 'phase0' || MODE === 'parity' || MODE === 'all') {
  const rows = await api.evaluate((a, ns) => a.phase0(ns), names.slice(0, 3));
  const wasmReq = [...requests, ...pageRequests].filter((u) => /\.wasm($|\?)/.test(u) || /rust-engine/.test(u) || /\/stats\.js/.test(u));
  console.log(`phase 0: ${rows.length} documents (${rows.map((r) => `${r.pages}p ${r.ms.toFixed(0)} ms`).join(', ')}); requests ${requests.length}, for the wasm / the engine chunk: ${wasmReq.length}`);
  // W4/Step 2: the element (no attribute) lays out on the engine and loads its chunk and module itself
  if (!wasmReq.some((u) => /\.wasm($|\?)/.test(u))) fail('phase 0: the element did not load its engine module');
  if (rows.some((r) => r.engine !== 'rust')) fail('phase 0: a layout is not the engine\'s');
}

// ── parity ──────────────────────────────────────────────────────────────────────────────────────
/**
 * Wave 7 (B, gate-O3; the maintainer's ruling: Word is the authority): the documents whose theme colours have no theme part
 * (w:color C00000 + w:themeColor accent2 and others, no word/theme/theme1.xml). Word paints the Office 2023 colour scheme
 * (accent2 E97132; measured in Word's PDF of these bytes and of 26 generated colour/tint cases, record "Wave 7 — B"), the
 * Rust layout too (uo-docx-layout theme_word.rs), the frozen TS viewer the w:color fallback (C00000): its pixels and its PDF
 * differ in those runs only (text, layout, find and pages equal).
 */
const WORD_AUTHORITY = Object.fromEntries(['f2-3-0', 'f2-3-1', 'f2-3-2', 'f2-3-3'].map((d) => [d, { facets: ['pixels', 'pdf'], id: 'Word authority over TS (gate-O3)' }]));
// ED-713 (F2 round 2): Word's PAGEREF with chapter page numbering (`1-i`), the TS without the chapter (`i`): the TOC page's text
// layer, pixels and PDF. Wave 7c (S): `pages` scopes a facet to the pages listed — a textLayer or pixels mismatch is declared
// only when its detail names one of them (`page N …`), so a difference on any other page of these documents fails. The pdf
// facet cannot be scoped: it is one hash of the whole file (the comparison above), so it stays declared for the document.
for (const d of ['toc-chap-chapter', 'toc-chap-chapter-roman']) WORD_AUTHORITY[d] = { facets: ['textLayer', 'pixels', 'pdf'], pages: { textLayer: [0], pixels: [0] }, id: 'Word authority over TS (ED-713)' };
// Wave 7c (W): Word's rules over the frozen TS's, each document attributed natively to ONE rule (uo-docx-layout
// `word_w7c.rs` `attribute_documents_to_the_word_rules`: that switch alone changes its pages) and measured in Word 16 pt-BR
// (`adhoc_documents_against_word`, installed fonts: Word-equal lines/same-page lines go UP under Word's rules on every
// one; record uo-bindings.md "Wave 7c — W"). Item 4: REF/PAGEREF/NOTEREF to an unterminated bookmark = Word's bold error
// text; item 6: a keepLines paragraph taller than what is left of the page goes to the next page; item 3: a chain of
// linked text boxes keeps its first lines in the first box.
const W7C = {
  'Word manda sobre o TS (item 4, REF error)': ['f7c__7__2', 'f7c__7__5', 'f7c__7__10', 'f7c__7__13', 'f7c__7__14', 'f7c__7__15', 'f8__7__2', 'f8__7__10'],
  'Word manda sobre o TS (item 6, keepLines)': ['f7a__7__12', 'f7c__7__11'],
  'Word manda sobre o TS (item 3, linked boxes)': ['f7d__7__0', 'f7d__7__3', 'f7d__7__6', 'f7d__7__7', 'f7d__7__8', 'f7d__7__10'],
};
const W7C_FACETS = {
  f7c__7__2: ['textLayer', 'pixels', 'pdf'], f7c__7__5: ['textLayer', 'find', 'pixels', 'pdf'], f7c__7__10: ['textLayer', 'find', 'pixels', 'pdf'],
  f7c__7__13: ['textLayer', 'find', 'pixels', 'pdf'], f7c__7__14: ['textLayer', 'pixels', 'pdf'], f7c__7__15: ['textLayer', 'pixels', 'pdf'],
  f8__7__2: ['textLayer', 'pixels', 'pdf'], f8__7__10: ['linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'],
  f7a__7__12: ['headings', 'textLayer', 'find', 'pixels', 'pdf'], f7c__7__11: ['pages', 'headings', 'linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'],
  f7d__7__0: ['pixels', 'pdf'], f7d__7__3: ['pixels', 'pdf'], f7d__7__6: ['pixels', 'pdf'], f7d__7__7: ['pixels', 'pdf'],
  f7d__7__8: ['pixels', 'pdf'], f7d__7__10: ['pixels', 'pdf'],
};
// Wave 7c (W, fix round 1; reviewer W/5): the textLayer and pixels facets are scoped to the pages the attributed rule changes
// (0-based; uo-docx-layout word_w7c.rs `attribute_documents_to_the_word_rules` prints them: the pages whose painted content
// differs between ts_strict() and ts_strict() with that one switch off) — a difference on any other page fails. find,
// headings, linkBoxes, pages and pdf stay per document (no page in their detail; the pdf is one hash).
const W7C_PAGES = {
  f7a__7__12: [1, 2, 3, 8, 9], f7c__7__11: [0, 1, 2, 3], f7c__7__10: [1, 2], f7c__7__13: [1, 2, 4, 5, 8, 11, 12, 13, 14, 15],
  f7c__7__14: [3, 4, 5], f7c__7__15: [0, 3], f7c__7__2: [9], f7c__7__5: [2, 6, 7], f7d__7__0: [0], f7d__7__10: [0], f7d__7__3: [0],
  f7d__7__6: [0], f7d__7__7: [0], f7d__7__8: [0, 1], f8__7__10: [1, 2], f8__7__2: [10],
};
for (const [id, docs] of Object.entries(W7C)) for (const d of docs) WORD_AUTHORITY[d] = { facets: W7C_FACETS[d], pages: { textLayer: W7C_PAGES[d], pixels: W7C_PAGES[d] }, id };
// WordCraft study (record uo-docx-layout.md, the four "WordCraft study — <area>" sections and "WordCraft study — harness
// declarations"): Word's rules over the frozen TS, per area and switch. Facets and pages (0-based) are this harness's own:
// each area alone at Word's rules (UO_SW_TS_WC = the other areas at the TS's, every mismatch dumped with UO_SW_MISMATCHES)
// less what is left with all of them at the TS's (the non-WordCraft declarations above); an area's pages are split by switch
// with uo-docx-layout `attribute_documents_to_the_<area>_rules` (the pages each switch alone changes over ts_strict()).
// `textLayer`/`pixels` are scoped to the pages listed (one list for both, or { textLayer, pixels } where they differ); find,
// headings, linkBoxes, pages and pdf stay per document. With
// UO_SW_TS_WC=lines,page,tables,fields,d1 every document is equal to the TS but for the declarations above (the proof).
// The lines area moves no fixture of this harness (its run equals the all-TS run); it moves listas.doc (the extras, wave B). `d1` is the fields area's D1 (the
// English hyphenation data, wasm bit 16 — not bit 21).
const WC = {
  lines: {
    // wave B (W1): the rest of listas.doc once the fields area is at the TS's rules (the comment of the fields entry)
    'Word manda sobre o TS (WordCraft lines, the .doc fixtures; attributed by area)': {
      'listas.doc': [['textLayer', 'pixels', 'pdf'], [0]],
    },
  },
  page: {
    'Word manda sobre o TS (WordCraft page A15, no space before after an opening page break)': {
      f7a__7__13: [['textLayer', 'pixels', 'pdf'], [1]],
      f7a__7__15: [['textLayer', 'pixels', 'pdf'], [3]],
      f7a__7__6: [['textLayer', 'pixels', 'pdf'], [11]],
    },
    'Word manda sobre o TS (WordCraft page A16, section parity)': {
      f7a__7__2: [['pixels', 'pdf'], [10]],
      f7a__7__5: [['pixels', 'pdf'], [8]],
      f7c__7__13: [['pixels'], [3]],
      f7c__7__6: [['pages', 'headings', 'linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], { textLayer: [4, 5], pixels: [0, 1, 2, 4, 5] }],
      f8__7__6: [['pages', 'headings', 'linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], { textLayer: [4, 5], pixels: [0, 1, 2, 4, 5] }],
    },
    'Word manda sobre o TS (WordCraft page B10, a float on its anchor line)': {
      f7b__7__10: [['pixels', 'pdf'], [0]],
      f7b__7__3: [['textLayer', 'pixels', 'pdf'], [1]],
      f7b__7__5: [['pixels', 'pdf'], [0]],
      f7b__7__6: [['textLayer', 'pixels', 'pdf'], [5]],
      f8__7__3: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [1]],
      f8__7__5: [['pixels', 'pdf'], [0]],
    },
  },
  tables: {
    'Word manda sobre o TS (WordCraft tables B5, row keep)': {
      f7b__7__11: [['textLayer', 'find', 'pixels', 'pdf'], [2]],
      f7b__7__5: [['pages', 'linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]],
      f7b__7__6: [['textLayer', 'pixels', 'pdf'], [6, 7, 8]],
      f8__7__1: [['linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], [14, 15]],
      f8__7__5: [['pages', 'linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], [11, 12, 13, 14]],
    },
    'Word manda sobre o TS (WordCraft tables B15 A, cell clamp)': {
      f7b__7__2: [['pixels', 'pdf'], [3]],
    },
    'Word manda sobre o TS (WordCraft tables B12, floating-table edges)': {
      f7b__7__3: [['textLayer', 'pixels', 'pdf'], [3]],
      f8__7__3: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [3]],
    },
    'Word manda sobre o TS (WordCraft tables B15 B, gap word)': {
      f7b__7__4: [['textLayer', 'pixels', 'pdf'], { textLayer: [1], pixels: [1, 2] }],
      f7b__7__7: [['textLayer', 'find', 'pixels', 'pdf'], [8, 9, 10, 11, 12, 13, 14, 15]],
      f7b__7__9: [['textLayer', 'find', 'pixels', 'pdf'], [21, 22]],
      f8__7__7: [['pages', 'linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]],
      f8__7__9: [['linkBoxes', 'textLayer', 'find', 'pixels', 'pdf'], [22, 23]],
    },
  },
  fields: {
    // wave B (W1): the .doc fixtures through uo-doc.wasm (parts exact against the frozen convertDocToDocx, D4) lay out with Word's
    // rules where the frozen TS differs; attributed by area: equal to the TS with UO_SW_TS_WC=fields (caracteres) and
    // UO_SW_TS_WC=fields,lines (listas), not with any other single area
    'Word manda sobre o TS (WordCraft fields, the .doc fixtures; attributed by area)': {
      'caracteres.doc': [['textLayer', 'pixels', 'pdf'], [0]],
      'listas.doc': [['textLayer', 'pixels', 'pdf'], [0]],
    },
    'Word manda sobre o TS (WordCraft fields B25, header/footer formulas)': {
      'f2-3-1': [['textLayer'], [0]],
    },
    'Word manda sobre o TS (WordCraft fields C1b, multiple spacing over mixed faces)': {
      gen__1__4: [['textLayer', 'pixels', 'pdf'], [0, 1]],
      gen__1__7: [['textLayer', 'pixels', 'pdf'], [0, 2, 3]],
      f7a__7__0: [['textLayer', 'pixels', 'pdf'], [0, 1, 2, 3, 5]],
      f7a__7__1: [['textLayer', 'pixels', 'pdf'], [0, 2, 3, 7, 10]],
      f7a__7__10: [['textLayer', 'pixels', 'pdf'], [1, 2, 3, 4, 5]],
      f7a__7__11: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 4, 5], pixels: [0, 1, 2, 3, 4, 5] }],
      f7a__7__12: [['textLayer', 'pixels'], { textLayer: [0, 4, 5, 6, 7, 10, 11, 12], pixels: [0, 5, 6, 7, 10, 11, 12] }],
      f7a__7__13: [['textLayer', 'pixels', 'pdf'], [1, 3]],
      f7a__7__15: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 3, 4, 6, 7, 8, 9, 10, 11], pixels: [0, 1, 3, 4, 6, 9, 10, 11] }],
      f7a__7__2: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14], pixels: [0, 1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14] }],
      f7a__7__3: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 3], pixels: [0, 1, 2] }],
      f7a__7__4: [['textLayer', 'pixels', 'pdf'], [0, 1, 2]],
      f7a__7__5: [['textLayer', 'pixels', 'pdf'], [8, 9, 10]],
      f7a__7__6: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 3, 4, 5, 14, 15, 16], pixels: [0, 3, 14, 15, 16] }],
      f7a__7__7: [['textLayer', 'pixels', 'pdf'], [0]],
      f7a__7__8: [['textLayer', 'pixels', 'pdf'], [4, 6, 7]],
      f7a__7__9: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 3, 4, 5, 6, 8, 9, 10], pixels: [0, 1, 2, 3, 4, 5, 8, 9, 10] }],
      f7b__7__0: [['textLayer', 'pixels', 'pdf'], [0, 1, 2, 3, 4, 5]],
      f7b__7__1: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 3, 6, 8, 9, 10, 11, 12, 14], pixels: [8, 9, 10, 11, 12, 14] }],
      f7b__7__10: [['textLayer', 'pixels', 'pdf'], [0]],
      f7b__7__11: [['textLayer', 'pixels', 'pdf'], [1, 2, 3, 5]],
      f7b__7__2: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 4, 5, 6, 8], pixels: [0, 1, 2, 4, 5, 6] }],
      f7b__7__3: [['textLayer', 'pixels', 'pdf'], [2]],
      f7b__7__4: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 4, 6], pixels: [2, 6] }],
      f7b__7__5: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 4, 5], pixels: [0, 4, 5] }],
      f7b__7__6: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 12], pixels: [0, 1, 3, 4, 6, 7, 8, 9, 10, 11] }],
      f7b__7__7: [['textLayer', 'pixels', 'pdf'], { textLayer: [2, 3, 4, 6, 7, 10, 11, 13, 15, 20, 23], pixels: [2, 4, 6, 10, 11, 20, 23] }],
      f7b__7__8: [['textLayer', 'pixels', 'pdf'], { textLayer: [1, 3], pixels: [3] }],
      f7b__7__9: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 5, 7, 9, 10, 11, 12, 13, 14, 15, 17, 20], pixels: [0, 1, 2, 5, 9, 10, 11, 12, 13, 14, 15, 17, 20] }],
      f7c__7__0: [['textLayer', 'pixels', 'pdf'], [1]],
      f7c__7__1: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 3, 5], pixels: [0, 1, 2, 5] }],
      f7c__7__12: [['textLayer', 'pixels', 'pdf'], [3, 5]],
      f7c__7__13: [['textLayer', 'pixels'], [0, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15]],
      f7c__7__14: [['textLayer', 'pixels'], { textLayer: [0, 1, 3], pixels: [0, 1] }],
      f7c__7__2: [['textLayer', 'pixels'], [1, 2, 5, 6]],
      f7c__7__3: [['textLayer', 'pixels', 'pdf'], { textLayer: [2, 5, 10], pixels: [2, 5] }],
      f7c__7__6: [['textLayer', 'pixels', 'pdf'], [0, 2]],
      f7c__7__7: [['textLayer', 'pixels', 'pdf'], [0]],
      f7c__7__8: [['textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 3, 4, 5, 6, 7, 8], pixels: [0, 3, 4, 5, 6, 7, 8] }],
      f7d__7__0: [['textLayer'], [0]],
      f7d__7__11: [['textLayer', 'pixels', 'pdf'], [0]],
      f7d__7__2: [['textLayer', 'pixels', 'pdf'], [0]],
      f7d__7__3: [['textLayer'], [0]],
      f7d__7__4: [['textLayer', 'pixels', 'pdf'], [0]],
      f7d__7__5: [['pdf'], []],
      f7d__7__7: [['textLayer'], [0]],
      f7d__7__8: [['textLayer'], [0]],
      f8__7__0: [['textLayer', 'pixels', 'pdf'], [1]],
      f8__7__1: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], { textLayer: [0, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 15], pixels: [0, 7, 8, 9, 10, 12, 13, 15] }],
      f8__7__11: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [1, 2, 3, 5]],
      f8__7__2: [['linkBoxes', 'textLayer', 'pixels'], [1, 2, 5, 6]],
      f8__7__4: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [1]],
      f8__7__5: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [0, 1, 3, 4, 5]],
      f8__7__6: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [0, 2]],
      f8__7__7: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], { textLayer: [2, 3, 5, 6, 9, 10, 11, 12, 14, 20, 24, 32], pixels: [2, 3, 5, 10, 11, 12, 14, 20, 24] }],
      f8__7__8: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [0, 1, 3, 4, 5, 6, 7, 8]],
      f8__7__9: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], { textLayer: [0, 1, 2, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 20, 21], pixels: [0, 1, 2, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 20, 21] }],
    },
    'Word manda sobre o TS (WordCraft fields B22, \\* format switches)': {
      f7a__7__0: [['textLayer', 'pixels', 'pdf'], [6]],
      f7a__7__1: [['textLayer', 'pixels', 'pdf'], [1]],
      f7a__7__12: [['textLayer', 'pixels'], [0]],
      f7a__7__15: [['textLayer', 'pixels', 'pdf'], [9]],
      f7a__7__2: [['textLayer', 'pixels', 'pdf'], [1]],
      f7a__7__6: [['textLayer', 'pixels', 'pdf'], [14]],
      f7a__7__9: [['textLayer', 'pixels', 'pdf'], [4]],
      f7c__7__0: [['textLayer', 'pixels', 'pdf'], [1]],
      f7c__7__10: [['pixels'], [3, 4]],
      f7c__7__12: [['textLayer', 'pixels', 'pdf'], { textLayer: [3], pixels: [0, 1, 2, 3] }],
      f7c__7__13: [['textLayer', 'pixels'], { textLayer: [4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15], pixels: [3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15] }],
      f7c__7__14: [['textLayer', 'pixels'], [0]],
      f7c__7__15: [['pixels'], [2, 4]],
      f7c__7__2: [['textLayer', 'pixels'], { textLayer: [1, 2, 5, 6], pixels: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11] }],
      f7c__7__3: [['textLayer', 'pixels', 'pdf'], { textLayer: [2, 5, 14], pixels: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15] }],
      f7c__7__4: [['pixels', 'pdf'], [0, 1, 2]],
      f7c__7__5: [['pixels'], [0, 1, 4, 5]],
      f7c__7__6: [['textLayer', 'pixels', 'pdf'], { textLayer: [0], pixels: [0, 4, 5] }],
      f7c__7__7: [['textLayer', 'pixels', 'pdf'], [0]],
      f7c__7__8: [['textLayer', 'pixels', 'pdf'], [6, 7, 8]],
      f7c__7__9: [['pixels', 'pdf'], [0]],
      f8__7__0: [['textLayer', 'pixels', 'pdf'], [1]],
      f8__7__10: [['pixels'], [3, 4]],
      f8__7__2: [['linkBoxes', 'textLayer', 'pixels'], { textLayer: [1, 2, 5, 6], pixels: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12] }],
      f8__7__4: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], { textLayer: [1], pixels: [0, 1, 2] }],
      f8__7__6: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], { textLayer: [0], pixels: [0, 4, 5] }],
      f8__7__8: [['linkBoxes', 'textLayer', 'pixels', 'pdf'], [6, 7, 8]],
    },
    'Word manda sobre o TS (WordCraft fields B23, SECTIONPAGES on shared pages)': {
      f7a__7__10: [['textLayer', 'pixels', 'pdf'], [2]],
    },
    'Word manda sobre o TS (WordCraft fields B24, REF \\r relative)': {
      f7c__7__3: [['textLayer', 'pixels', 'pdf'], [14]],
    },
  },
  d1: {
    'Word manda sobre o TS (WordCraft fields D1, English hyphenation data)': {
      'f2-3-1': [['textLayer'], [0]],
      'f2-3-3': [['textLayer'], [0]],
    },
    // W14 (record uo-docx-layout.md "Hyphenation equal to Word (as built)"): Word's hyphenation — the Word-measured patterns
    // (`en-us-word`, `pt-word`, `es-word`; W14b: `fr-word`, `de-word`, `it-word`, `nl-word`, `pt-pt-word`) and Word's line-end
    // rules — behind the same switch (`ts_hyphenation_patterns`, bit 16).
    // Attributed by this harness: the run with UO_SW_TS_WC=d1 has none of these (and no other failure); the pages the native
    // attribution names on f2-3-1 (0), f7a__7__2/3/4/13 are covered by the declarations above already (their pdf too).
    'Word manda sobre o TS (W14, Word\'s hyphenation: Word-measured patterns and line-end rules)': {
      'f2-3-2': [['textLayer'], [0]],
      'f2-3-3': [['textLayer', 'find'], [1]],
      f7a__7__1: [['textLayer', 'pixels'], [6, 11]],
    },
  },
};
// a document another declaration already covers keeps it: the facets and the scoped pages are joined (a facet the earlier
// declaration holds unscoped stays unscoped)
const joinPages = (prev, f, pages) => {
  if (prev.facets.includes(f) && !prev.pages?.[f]) return undefined;
  return [...new Set([...(prev.pages?.[f] ?? []), ...pages])].sort((x, y) => x - y);
};
for (const [area, rules] of Object.entries(WC)) {
  if (TS_WC.includes(area)) continue; // the attribution run: this area at the TS's rules
  for (const [id, docs] of Object.entries(rules)) for (const [d, [facets, pages]] of Object.entries(docs)) {
    const prev = WORD_AUTHORITY[d];
    const scoped = (f) => (facets.includes(f) ? (Array.isArray(pages) ? pages : pages[f]) : []);
    WORD_AUTHORITY[d] = prev
      ? { facets: [...new Set([...prev.facets, ...facets])], pages: { textLayer: joinPages(prev, 'textLayer', scoped('textLayer')), pixels: joinPages(prev, 'pixels', scoped('pixels')) }, id: `${prev.id.replace(/\)$/, '')}; ${id.replace(/^.*?\(/, '').replace(/^Word manda sobre o TS \(/, '')}` }
      : { facets, pages: { textLayer: scoped('textLayer'), pixels: scoped('pixels') }, id };
  }
}
/** whether a mismatch is the declaration's: its facet, and (with `pages`) a page the declaration lists */
const declares = (decl, m) => {
  if (!decl.facets.includes(m.facet)) return false;
  const pages = decl.pages?.[m.facet];
  if (!pages) return true;
  const p = /^page (\d+)\b/.exec(m.detail ?? '');
  return !!p && pages.includes(Number(p[1]));
};
const declaredUsed = [];

if (MODE === 'parity' || MODE === 'all') {
  const scales = [1 / 15, 2 / 15];
  const rows = [];
  /** UO_SW_MISMATCHES=<file>: every document's mismatches (declared ones too) written there as JSON, to write declarations from */
  const allMismatches = [];
  let inBatch = 0;
  for (const n of names) {
    if (BATCH > 0 && inBatch++ >= BATCH) { await openPage(); api = await evalDriver(); inBatch = 1; }
    let timer = null;
    const r = await Promise.race([
      api.evaluate((a, [n, s, p]) => a.compare(n, s, p), [n, scales, !WORD_AUTHORITY[label(n).replace(/^.*\//, '').replace(/\.docx$/, '')]]),
      new Promise((_, rej) => { timer = setTimeout(async () => {
        // the page is not answering: pause it through CDP and print where it is
        const cdp = await context.newCDPSession(page);
        cdp.on('Debugger.paused', (e) => { console.log(`PAUSED in ${label(n)}:`); for (const f of e.callFrames.slice(0, 8)) console.log(`   ${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.location.lineNumber}:${f.location.columnNumber}`); process.exit(3); });
        await cdp.send('Debugger.enable');
        await cdp.send('Debugger.pause');
        setTimeout(() => rej(new Error(`timeout on ${label(n)}`)), 20000);
      }, 150000); }),
    ]);
    clearTimeout(timer);
    rows.push(r);
    if (process.env.UO_SW_MISMATCHES) allMismatches.push({ doc: label(n), mismatches: r.mismatches }); // every mismatch, before the declarations
    if (process.env.UO_SW_VERBOSE) console.log(`  ${label(n)}: ${r.pages}p TS ${r.tsMs?.toFixed(0)} ms Rust ${r.rustMs?.toFixed(0)} ms${r.mismatches.length ? ' MISMATCH' : ''}`);
    // wave 7 (B): the declared facets of a document (WORD_AUTHORITY) are left out; a declaration no mismatch meets is stale
    const decl = WORD_AUTHORITY[label(n).replace(/^.*\//, '').replace(/\.docx$/, '')];
    if (decl) {
      const met = new Set(r.mismatches.filter((m) => declares(decl, m)).map((m) => m.facet));
      for (const f of decl.facets) if (!met.has(f)) fail(`${label(n)}: declared ${f} (${decl.id}) is equal now (stale)`);
      r.mismatches = r.mismatches.filter((m) => !declares(decl, m));
      if (met.size) declaredUsed.push(`${label(n)} ${[...met].join('+')} (${decl.id.replace(/^.*\((.*)\)$/, '$1')})`);
    }
    if (r.mismatches.length) fail(`${label(n)}: ${r.mismatches.slice(0, 3).map((m) => `${m.facet}: ${m.detail}`).join(' | ')}`);
  }
  if (process.env.UO_SW_MISMATCHES) writeFileSync(process.env.UO_SW_MISMATCHES, JSON.stringify(allMismatches, null, 1));
  if (declaredUsed.length) console.log(`  declared (Word authority over TS): ${declaredUsed.join(', ')}`);
  const by = (facet) => rows.filter((r) => r.mismatches.some((m) => m.facet === facet)).length;
  const F = (k) => sumBy(rows, (r) => r.facets[k]);
  console.log(`parity: ${rows.length} documents, ${sumBy(rows, (r) => r.pages)} pages in ${((Date.now() - t00) / 1000).toFixed(0)} s`);
  console.log(`  page count + sizes   ${by('pages') + by('sizes')} documents differ (${F('sizes')} pages compared)`);
  console.log(`  headings / comments / link boxes  ${by('headings') + by('comments') + by('linkBoxes')} differ (${F('headings')} headings, ${F('comments')} comments, ${F('linkBoxes')} link boxes)`);
  console.log(`  text layer           ${by('textLayer')} differ (${F('textChars')} characters)`);
  console.log(`  find hits            ${by('find')} differ (${F('queries')} queries, ${F('hits')} hits)`);
  console.log(`  pixels               ${by('pixels')} documents differ (${F('renders')} renders, ${F('pixels')} px, ${F('ink')} ink px, ${F('unsettled')} unsettled renders), tolerance 0`);
  console.log(`  PDF (print layout)   ${by('pdf')} differ (${F('pdfBytes')} B)`);
  console.log(`  exceptions           ${by('exception')}`);
  console.log(`  links / inlines / bookmarks  ${by('links') + by('inlines') + by('bookmarks')} differ (${F('links')} links, ${F('inlines')} plugin inlines, ${F('bookmarks')} bookmarks); plugin draws ${by('inlineDraws')} differ (${F('inlineDraws')} draw contexts); clicks ${by('clicks')} differ (${F('clicks')} events)`);
  const tsMs = sumBy(rows, (r) => r.tsMs), rustMs = sumBy(rows, (r) => r.rustMs);
  const med = (k) => { const v = rows.map((r) => r[k]).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
  if (rows.length) console.log(`  loadDocx (open + layout, incl. fonts): TS ${tsMs.toFixed(0)} ms total, median ${med('tsMs').toFixed(0)} ms; Rust ${rustMs.toFixed(0)} ms total, median ${med('rustMs').toFixed(0)} ms`);

  // W1/W2: the extra documents (the .doc fixtures and the plugin document), apart from the fixture counts
  await openPage(); api = await evalDriver();
  const xr = [];
  for (const n of extras) {
    const key = label(n).replace(/^.*\//, '').replace(/\.docx$/, '');
    const r = await api.evaluate((a, [n, s, p]) => a.compare(n, s, p), [n, scales, !WORD_AUTHORITY[key]]);
    xr.push(r);
    if (process.env.UO_SW_VERBOSE) console.log(`  ${label(n)}: ${r.pages}p ${r.mismatches.map((m) => `${m.facet}: ${m.detail}`).join(' | ')}`);
    const decl = WORD_AUTHORITY[key];
    if (decl) {
      const met = new Set(r.mismatches.filter((m) => declares(decl, m)).map((m) => m.facet));
      for (const f of decl.facets) if (!met.has(f)) fail(`${label(n)}: declared ${f} (${decl.id}) is equal now (stale)`);
      r.mismatches = r.mismatches.filter((m) => !declares(decl, m));
      if (met.size) console.log(`  declared (Word authority over TS): ${label(n)} ${[...met].join('+')} (${decl.id.replace(/^.*\((.*)\)$/, '$1')})`);
    }
    if (r.mismatches.length) fail(`${label(n)}: ${r.mismatches.slice(0, 3).map((m) => `${m.facet}: ${m.detail}`).join(' | ')}`);
  }
  const xby = (facet) => xr.filter((r) => r.mismatches.some((m) => m.facet === facet)).length;
  const XF = (k) => sumBy(xr, (r) => r.facets[k]);
  console.log(`extra: ${xr.length} documents (${xr.filter((r) => /\.doc$/.test(r.n)).length} .doc: the frozen convertDocToDocx vs uo-doc.wasm; the plugin document), ${sumBy(xr, (r) => r.pages)} pages`);
  console.log(`  pages/sizes ${xby('pages') + xby('sizes')}, headings/comments/link boxes ${xby('headings') + xby('comments') + xby('linkBoxes')}, text layer ${xby('textLayer')} (${XF('textChars')} chars), find ${xby('find')}, pixels ${xby('pixels')} (${XF('renders')} renders, ${XF('pixels')} px), PDF ${xby('pdf')}, exceptions ${xby('exception')} — documents that differ`);
  console.log(`  links / inlines / bookmarks ${xby('links') + xby('inlines') + xby('bookmarks')} differ (${XF('links')} links, ${XF('inlines')} plugin inlines, ${XF('bookmarks')} bookmarks); plugin draws ${xby('inlineDraws')} differ (${XF('inlineDraws')} draw contexts); clicks ${xby('clicks')} differ (${XF('clicks')} events)`);
  if (!XF('inlineDraws') || !XF('clicks')) fail('extra: the plugin document drew no inline or fired no click (the comparison did not run)');
}

// ── speed ───────────────────────────────────────────────────────────────────────────────────────
if (MODE === 'speed') {
  const ROUNDS = Number(process.env.UO_SW_ROUNDS ?? 3);
  const SCEN = (process.env.UO_SW_SCENARIOS ?? 'S0,S1,S2').split(',');
  const med = (v) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : NaN; };
  const p90 = (v) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * 0.9))] : NaN; };
  const f0 = (x) => (Number.isFinite(x) ? x.toFixed(0) : 'n/a');
  const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
  const report = (title, rows, missing) => {
    console.log(`${title}`);
    if (missing.length) console.log(`  (hooks not found, stage not reported: ${[...new Set(missing)].join(', ')})`);
    const by = (e) => rows.filter((r) => r.engine === e);
    const per = { ts: {}, rust: {} };
    for (const e of ['ts', 'rust']) {
      const R = by(e), L = R.map((r) => r.loadMs);
      for (const r of R) (per[e][r.n] ??= []).push(r.loadMs);
      console.log(`  ${e.padEnd(4)} loadDocx total ${f0(sumBy(R, (r) => r.loadMs))} ms, median ${f1(med(L))}, p90 ${f1(p90(L))}; first page (drawPage 1/15) median ${f1(med(R.map((r) => r.firstMs)))} ms; layout passes ${sumBy(R, (r) => r.passes)} for ${R.length} documents`);
      const st = new Map();
      for (const r of R) for (const [k, v] of Object.entries(r.stages)) { const s = st.get(k) ?? { ms: 0, n: 0 }; s.ms += v.ms; s.n += v.n; st.set(k, s); }
      const lines = [...st.entries()].sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => `${k} ${f0(v.ms)} ms/${v.n}`);
      console.log(`       stages (sum ms / calls): ${lines.join('; ')}`);
      console.log(`       slowest: ${R.slice().sort((a, b) => b.loadMs - a.loadMs).slice(0, 5).map((r) => `${label(r.n)} ${f0(r.loadMs)}`).join(', ')}`);
    }
    const ratios = Object.keys(per.ts).filter((n) => per.rust[n]).map((n) => med(per.rust[n]) / med(per.ts[n]));
    console.log(`  median per-document Rust/TS ratio ${med(ratios).toFixed(2)}`);
    return { tsMed: med(by('ts').map((r) => r.loadMs)), rustMed: med(by('rust').map((r) => r.loadMs)), ratio: med(ratios) };
  };
  if (SCEN.includes('S0')) {
    for (const engine of ['rust', 'ts']) {
      const ms = [];
      for (let k = 0; k < 3; k++) {
        await openPage(); api = await evalDriver();
        const r = await api.evaluate((a, [n, e]) => a.cold(n, e), [names[0], engine]);
        ms.push(r.loadMs);
      }
      console.log(`S0 cold (fresh page, first document ${label(names[0])}) ${engine}: loadDocx ${ms.map(f0).join(', ')} ms (median ${f0(med(ms))})`);
    }
  }
  for (const sc of ['S1', 'S2']) {
    if (!SCEN.includes(sc)) continue;
    const all = []; let miss = [];
    const reps = [];
    for (let round = 1; round <= ROUNDS; round++) {
      await openPage(); api = await evalDriver();
      const r = await api.evaluate((a, [ns, s]) => a.speed(ns, s), [names, sc]);
      miss = r.missing;
      const rep = report(`${sc} round ${round}${round === 1 ? ' (first pass through the corpus)' : ''}: ${sc === 'S1' ? 'a new element per document' : 'one element per engine'}, ${names.length} documents`, r.rows, r.missing);
      if (round > 1 || ROUNDS === 1) { all.push(...r.rows); reps.push(rep); }
    }
    if (reps.length > 1) report(`${sc} rounds 2..${ROUNDS} together`, all, miss);
    if (reps.length) console.log(`${sc} summary${ROUNDS > 1 ? ` over rounds 2..${ROUNDS}` : ''}: Rust median ${reps.map((m) => f1(m.rustMed)).join(' / ')} ms vs TS median ${reps.map((m) => f1(m.tsMed)).join(' / ')} ms; ratio ${reps.map((m) => m.ratio.toFixed(2)).join(' / ')}`);
  }
}

// ── faults ──────────────────────────────────────────────────────────────────────────────────────
if (MODE === 'faults') {
  if (names.length < 4) throw new Error('faults needs at least 4 fixtures (lower UO_SW_STRIDE)');
  const r = await api.evaluate((a, ns) => a.faults(...ns), names.slice(0, 4));
  console.log(`faults (trap): ${JSON.stringify({ trap: r.trap, deadAfterTrap: r.deadAfterTrap, before: r.before, eventsA1: r.eventsA1, pagesA1: r.pagesA1, pagesTs1: r.pagesTs1, freshModule: r.freshModule, eventsB: r.eventsB, pagesB: r.pagesB, after: r.after })}`);
  if (r.a0) fail(`faults: the first load failed: ${r.a0}`);
  if (r.trap !== 'RuntimeError') fail(`faults: the forced trap threw ${r.trap} (build with --features count,write)`);
  if (!r.deadAfterTrap) fail('faults: the module is not dead after the trap');
  if (r.a1) fail(`faults: the element did not reload after the trap: ${r.a1}`);
  if (r.eventsA1.join() !== 'loaded') fail(`faults: events of the reload: ${r.eventsA1.join()}`);
  if (r.pagesA1 !== r.pagesTs1) fail(`faults: reloaded document has ${r.pagesA1} pages, TS ${r.pagesTs1}`);
  if (!r.freshModule) fail('faults: the next module is not a fresh instance');
  if (r.b || r.eventsB.join() !== 'loaded') fail(`faults: a new element after the trap: ${r.b ?? r.eventsB.join()}`);
  if (r.after.handles !== 0) fail(`faults: handles of the fresh module after removal: ${r.after.handles}`);
  console.log(`faults (full page environment): ${JSON.stringify({ trap2: r.trap2, thrown: r.thrown, c: r.c, eventsC: r.eventsC, pagesC: r.pagesC, pagesTs3: r.pagesTs3, eventsD: r.eventsD, pagesD: r.pagesD })}`);
  if (r.trap2 !== 'RuntimeError') fail(`faults: second trap threw ${r.trap2}`);
  if (!r.thrown) fail('faults: no pushFamily was refused: the test did not exercise the path');
  if (r.c || r.eventsC.join() !== 'loaded') fail(`faults: a refused font failed the document: ${r.c ?? r.eventsC.join()}`);
  if (r.d || r.eventsD.join() !== 'loaded') fail(`faults: another document after the refusals: ${r.d ?? r.eventsD.join()}`);
}

// ── guard ("Write viewer and .doc without the TS engine") ──────────────────────────────────────────────
if (MODE === 'guard') {
  const pick = [...names.filter((_, i) => i % 6 === 0), ...extras];
  const t0 = Date.now();
  const r = await api.evaluate((a, ns) => a.guard(ns), pick);
  for (const [k, n, stack] of r.used.slice(0, 8)) console.log(`  used ${k} x${n}\n    ${stack.replace(/\n/g, '\n    ')}`);
  for (const e of r.errors.slice(0, 5)) console.log(`  error ${e}`);
  // the self-check of the bundle check: it sees the modules of the frozen docx-core
  const selfMeta = await esbuild.build({ entryPoints: [join(root, 'write/packages/docx-core/src/index.ts')], bundle: true, format: 'esm', platform: 'browser', write: false, metafile: true, outdir: join(outDir, 'self'), absWorkingDir: root, nodePaths: [join(root, 'write/node_modules')], logLevel: 'silent' });
  const self = engineModulesOf(selfMeta.metafile, root, root).length;
  console.log(`guard: ${r.docs} documents (${pick.filter((n) => /\.doc$/.test(n)).length} .doc, the plugin document), ${r.pages} pages painted; engine exports used: ${r.used.length} (${r.used.reduce((n, [, c]) => n + c, 0)} uses); TS engine modules in the bundle: ${engineModules.length}; errors ${r.errors.length}; self-check: the bundle check sees ${self} modules of the frozen docx-core; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (r.used.length) fail(`guard: the element used ${r.used.length} engine exports`);
  if (self < 5) fail('guard: the bundle check saw nothing of the frozen docx-core (the check does not work)');
  if (r.errors.length) fail(`guard: ${r.errors.length} errors`);
}

// ── memory ──────────────────────────────────────────────────────────────────────────────────────
if (MODE === 'memory' || MODE === 'all') {
  const cycle = names.slice(0, 10);
  const t0 = Date.now();
  const poll = setInterval(async () => {
    const k = await Promise.race([page.evaluate(() => window.__soakK).catch(() => 'err'), new Promise((r) => setTimeout(() => r('no answer'), 5000))]);
    console.log(`  ... soak at ${k} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }, 15000);
  const series = await api.evaluate((a, [ns, k]) => a.soak(ns, k), [cycle, SOAK]);
  clearInterval(poll);
  const warm = cycle.length; // the first cycle warms the browser's caches (the compiled module, the fetched fonts)
  console.log(`memory: ${series.length} open/close cycles of ${cycle.length} documents with engine="rust" in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const s of series) if (s.k % 20 === 0 || s.k === series.length - 1) console.log(`  #${String(s.k).padStart(3)}  pages ${String(s.pages).padStart(2)}  live while open ${s.live}  buffer while open ${s.buffer}  handles after close ${s.handles} (while open ${s.duringHandles}), page envs while open ${s.pageEnvs}, released ${s.released}`);
  if (series.some((s) => s.handles !== 0)) fail(`handles left alive after close: ${series.filter((s) => s.handles !== 0).length} samples`);
  // gate W3: every close releases the module (no viewer holds a document), and the next open makes one page environment
  if (series.some((s) => !s.released)) fail(`the module was not released after close: ${series.filter((s) => !s.released).length} samples`);
  if (series.some((s) => s.pageEnvs !== 1)) fail(`page envs while open: ${[...new Set(series.map((s) => s.pageEnvs))].join(', ')} (expected 1)`);
  if (series.some((s) => s.live === null)) fail('the module has no uo_memory_live_bytes export: build with --features count,write');
  // a fresh instance per open: the live bytes and the buffer of the same document are a flat line after warm-up
  const after = series.slice(warm);
  let drift = 0;
  for (let d = 0; d < cycle.length; d++) {
    const same = after.filter((s) => s.k % cycle.length === d);
    if (new Set(same.map((s) => s.live)).size > 1 || new Set(same.map((s) => s.buffer)).size > 1) drift++;
  }
  const liveSet = new Set(after.map((s) => s.live)), bufSet = new Set(after.map((s) => s.buffer));
  console.log(`  after warm-up (${after.length} samples): live bytes while open, distinct per document ${drift ? 'NOT flat' : 'flat'} (${liveSet.size} values over ${cycle.length} documents), buffer while open ${[...bufSet].slice(0, 4).join(', ')}`);
  if (drift) fail(`live bytes or buffer while open drift across cycles for ${drift} documents`);
}

// ── release (gate W3) ─────────────────────────────────────────────────────────────────────────────
if (MODE === 'release') {
  const REPS = Number(process.env.UO_SW_REPS ?? 7);
  const cdp = await context.newCDPSession(page);
  const bcdp = await browser.newBrowserCDPSession();
  const gc = async () => { for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); await new Promise((r) => setTimeout(r, 500)); };
  /** the private memory of the renderer processes (the OS's view: a released WebAssembly memory is unmapped), in bytes */
  const rendererBytes = async () => {
    const { processInfo } = await bcdp.send('SystemInfo.getProcessInfo');
    let sum = 0;
    for (const { id } of processInfo.filter((p) => p.type === 'renderer')) {
      if (process.platform === 'win32') {
        const out = (await import('node:child_process')).execFileSync('tasklist', ['/FI', `PID eq ${id}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
        const kb = /"([\d.,\s]+) K"/.exec(out);
        if (kb) sum += Number(kb[1].replace(/[^\d]/g, '')) * 1024;
      } else {
        const st = readFileSync(`/proc/${id}/status`, 'utf8');
        const kb = /VmRSS:\s+(\d+)/.exec(st);
        if (kb) sum += Number(kb[1]) * 1024;
      }
    }
    return sum;
  };
  /** after a GC: the page's memory (`measureUserAgentSpecificMemory`, null where the browser has none), the V8 heap with its
   *  ArrayBuffer backing stores (CDP `Runtime.getHeapUsage`) and the renderer processes' working set */
  const uas = async () => {
    await gc();
    const h = await cdp.send('Runtime.getHeapUsage');
    return { page: await api.evaluate((a) => a.w3Uas()), heap: h.usedSize + (h.backingStorageSize ?? 0), renderer: await rendererBytes() };
  };
  const mib = (n) => (n === null || n === undefined ? 'n/a' : typeof n === 'object' ? `page ${mib(n.page)}, V8 heap + backing stores ${mib(n.heap)}, renderer working set ${mib(n.renderer)}` : `${(n / 1048576).toFixed(1)} MiB`);
  const med = (xs) => { const v = [...xs].sort((a, b) => a - b); return v.length ? v[(v.length - 1) >> 1] : NaN; };
  const small = names[0];
  // the cost of the next open: a released module each time against a module kept by another viewer (warm-up run first)
  await api.evaluate((a, [n]) => a.w3Time(n, 2, false), [small]);
  const cold = await api.evaluate((a, [n, r]) => a.w3Time(n, r, false), [small, REPS]);
  const warmRows = await api.evaluate((a, [n, r]) => a.w3Time(n, r, true), [small, REPS]);
  if (cold.some((r) => !r.released)) fail('release: a close did not release the module');
  if (warmRows.some((r) => r.released)) fail('release: a module another viewer still used was released');
  console.log(`release: next open of ${label(small)} (${REPS} runs, median): after a release loadDocx ${med(cold.map((r) => r.load)).toFixed(1)} ms, settled ${med(cold.map((r) => r.settled)).toFixed(1)} ms; module kept by another viewer loadDocx ${med(warmRows.map((r) => r.load)).toFixed(1)} ms, settled ${med(warmRows.map((r) => r.settled)).toFixed(1)} ms`);
  const fontRequests = [...pageRequests].filter((u) => /\/fonts\//.test(u)).length;
  console.log(`release: font requests of the page so far ${fontRequests} (fetched once per page: a fresh instance is given the cached bytes)`);
  // the memory after closing the 500-page document: released, then kept (pinned, the behaviour before W3)
  const base = await uas();
  const open = await api.evaluate((a) => a.w3Open('pages500.docx', false));
  const afterRelease = await uas();
  const probe = await api.evaluate((a) => a.w3Probe());
  console.log(`release: pages500.docx ${open.pages} pages, laid out in ${(open.ms / 1000).toFixed(1)} s, wasm buffer while open ${mib(open.buffer)}; after close: released ${open.released}, the memory object ${probe.alive ? `still reachable (${mib(probe.buffer)})` : 'collected'}; page memory before ${mib(base)}, after close ${mib(afterRelease)}`);
  if (!open.released) fail('release: closing the last document did not release the module');
  if (probe.alive) fail('release: the released module\'s memory is still reachable after GC');
  const pinned = await api.evaluate((a) => a.w3Open('pages500.docx', true));
  const afterPinned = await uas();
  const probe2 = await api.evaluate((a) => a.w3Probe());
  console.log(`release: the same with the module kept (pinned, as before W3): released ${pinned.released}, memory object ${probe2.alive ? `reachable (${mib(probe2.buffer)})` : 'collected'}; page memory after close ${mib(afterPinned)}`);
  if (pinned.released) fail('release: a pinned module was released');
}

await browser.close();
server.close();
console.log(failures ? `viewer_switch: ${failures} FAILURE(S)` : 'viewer_switch: ok');
process.exit(failures ? 1 : 0);
