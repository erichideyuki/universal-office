// Parity of the converter on Rust (rust-only plan Step 4; record core/docs/modules/uo-bindings.md "Converter on Rust (as built)")
// for HTML and Markdown, through the shell's public functions (this package's src, bundled here with esbuild) over the corpora of
// the Rust exporters' own parities:
//
//   reference  the captures the Rust exporters were proven against (the frozen TS exporters over the frozen engine readers):
//              docx  core/crates/uo-docx/tests/parity/export.capture (docx-core toHtml/toMarkdown; 5 facets per document)
//              xlsx  core/crates/uo-xlsx/tests/captures/sheet-export.capture (the converter's xlsx/ over sheet-core; html, html.full,
//                    html.s<i>, md, md.s<i>; rules 'ts-strict' as the replay)
//              pptx  core/crates/uo-pptx/tests/captures/export.tsv (the converter's pptx/ over slides-core; 6 variants; 'ts-strict')
//              → must be byte-exact (0 unexplained).
//   shipped    the frozen converter AS SHIPPED in 0.9 (`<UO_TS_ROOT>/converter/packages/converter/dist`, its own older readers
//              docs-/sheets-/slides-processing) over the same files and options → counted, the differences classified (declared
//              output changes of 0.10, CHANGELOG "Converter").
//
//   node converter/packages/converter/test/parity.mjs [--only docx|xlsx|pptx] [--limit N]
//   env: UO_TS_ROOT (default D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx: the frozen checkout, with
//        converter/node_modules for esbuild/fflate/pdfjs-dist and the built converter dist), UO_CONVERTER_WASM (default
//        core/target/pkg-wasm), UO_PARITY_OUT (a folder: the differing outputs of the shipped comparison are written there)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const TS = process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx';
const tmp = join(repo, 'core/target/tmp/converter-parity');
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
const outDir = process.env.UO_PARITY_OUT ?? null;
mkdirSync(tmp, { recursive: true });

// ── the shell, bundled from this package's src (the frozen checkout's esbuild; fflate/pdfjs-dist from its node_modules) ──
const nm = join(TS, 'converter/node_modules');
const esbuild = createRequire(join(nm, 'esbuild/package.json'))('esbuild');
await esbuild.build({
  entryPoints: [join(here, '../src/index.ts')], bundle: true, format: 'esm', platform: 'node', target: 'es2022',
  outfile: join(tmp, 'shell.mjs'), nodePaths: [nm], external: ['pdfjs-dist', 'pdfjs-dist/*'], logLevel: 'warning',
});
const shell = await import(pathToFileURL(join(tmp, 'shell.mjs')).href);
shell.configureConverter({ wasm: process.env.UO_CONVERTER_WASM ?? join(repo, 'core/target/pkg-wasm'), fonts: false });
const frozen = await import(pathToFileURL(join(TS, 'converter/packages/converter/dist/index.js')).href);
const { Stream, fffd, readCapture, corpusPath } = await import(pathToFileURL(join(repo, 'core/crates/uo-testkit/js/testkit.mjs')).href);

const read = (p) => new Uint8Array(readFileSync(p));
const sha32 = (s) => { const b = Buffer.from(s, 'utf8'); return `${b.length}:${createHash('sha256').update(b).digest('hex').slice(0, 32)}`; };
const sha64 = (s) => { const b = Buffer.from(s, 'utf8'); return `${b.length}:${createHash('sha256').update(b).digest('hex')}`; };
const streamDigest = (s) => new Stream().str(fffd(s)).finish().short;
const attempt = async (fn) => { try { return { ok: await fn() }; } catch (e) { return { err: e }; } };
const report = [];
const log = (s) => { console.log(s); report.push(s); };

/** Counts of one comparison: equal, and the differing keys by class. */
class Tally {
  constructor(name) { this.name = name; this.equal = 0; this.classes = new Map(); }
  same() { this.equal++; }
  differ(cls, key) { const l = this.classes.get(cls) ?? []; l.push(key); this.classes.set(cls, l); }
  print() {
    const n = this.equal + [...this.classes.values()].reduce((a, l) => a + l.length, 0);
    log(`${this.name}: ${this.equal}/${n} equal`);
    for (const [c, l] of [...this.classes].sort((a, b) => b[1].length - a[1].length)) log(`  ${c}: ${l.length} (e.g. ${l.slice(0, 3).join(', ')})`);
  }
}
const dump = (fmt, key, facet, ours, theirs) => {
  if (!outDir) return;
  const d = join(outDir, fmt);
  mkdirSync(d, { recursive: true });
  const base = `${key}.${facet}`.replace(/[\\/:#]/g, '_');
  writeFileSync(join(d, `${base}.rust`), ours);
  writeFileSync(join(d, `${base}.ts09`), theirs);
};

// ── DOCX ──
const DOCX_FACETS = [
  ['html', (b) => shell.docxToHtml(b), (b) => frozen.docxToHtml(b)],
  ['html-frag', (b) => shell.docxToHtml(b, { fullDocument: false, images: 'omit' }), (b) => frozen.docxToHtml(b, { fullDocument: false, images: 'omit' })],
  ['html-title', (b) => shell.docxToHtml(b, { title: 'T <&> "x"' }), (b) => frozen.docxToHtml(b, { title: 'T <&> "x"' })],
  ['md', (b) => shell.docxToMarkdown(b), (b) => frozen.docxToMarkdown(b)],
  ['md-omit', (b) => shell.docxToMarkdown(b, { images: 'omit', title: 'Doc' }), (b) => frozen.docxToMarkdown(b, { images: 'omit', title: 'Doc' })],
];
if (!only || only === 'docx') {
  const cap = readCapture(join(repo, 'core/crates/uo-docx/tests/parity/export.capture'));
  const ref = new Tally('docx reference (export.capture, docx-core exporters over docx-core)');
  const shipped = new Tally('docx vs the 0.9 converter as shipped (docs-processing reader, wn- classes)');
  let n = 0;
  for (const [key, want] of cap.records) {
    if (key.startsWith('quirk/')) continue; // the synthetic parts (no package): the wasm test replays them
    if (n++ >= limit) break;
    const file = corpusPath(repo, key.replace(/#export$/, ''));
    const bytes = read(file);
    for (const [facet, ours, theirs] of DOCX_FACETS) {
      const r = await attempt(() => ours(bytes));
      const errFacet = facet.startsWith('md') ? 'error-md' : 'error';
      if (want.has(facet)) {
        if (r.ok !== undefined && streamDigest(r.ok) === want.get(facet)) ref.same(); else ref.differ(r.err ? `error ${r.err.status}` : 'content', `${key} ${facet}`);
      } else if (want.has(errFacet) || want.has('error')) {
        if (r.err) ref.same(); else ref.differ('TS error, Rust output', `${key} ${facet}`);
      }
      const t = await attempt(() => theirs(bytes));
      if (r.err || t.err) { if (r.err && t.err) shipped.same(); else shipped.differ(r.err ? 'Rust refuses, 0.9 converts' : '0.9 refuses, Rust converts', `${key} ${facet}`); continue; }
      if (r.ok === t.ok) { shipped.same(); continue; }
      const norm = t.ok.replace(/\bwn-/g, 'uw-');
      if (norm === r.ok) { shipped.differ('class prefix only (wn- → uw-)', `${key} ${facet}`); continue; }
      shipped.differ('reader (docs-processing vs the Write reader) and final view', `${key} ${facet}`);
      dump('docx', key, facet, r.ok, t.ok);
    }
  }
  ref.print();
  shipped.print();
}

// ── XLSX ──
const sheetFile = (key) => {
  if (key.startsWith('samples/')) return join(repo, 'sheet/samples', key.slice(8));
  if (key.startsWith('wb/')) return join(repo, 'core/crates/uo-xlsx/tests/captures/workbooks', key.slice(3));
  if (key.startsWith('traps/')) return join(repo, 'core/crates/uo-xlsx/tests/captures/workbooks/export', key.slice(6));
  return null;
};
if (!only || only === 'xlsx') {
  const cap = readCapture(join(repo, 'core/crates/uo-xlsx/tests/captures/sheet-export.capture'));
  const ref = new Tally('xlsx reference (sheet-export.capture, the converter xlsx/ over sheet-core; rules ts-strict)');
  const shipped = new Tally('xlsx vs the 0.9 converter as shipped (sheets-processing; Rust default Excel rules)');
  let n = 0;
  for (const [key, want] of cap.records) {
    const file = sheetFile(key);
    if (!file) continue;
    if (n++ >= limit) break;
    const bytes = read(file);
    const sheets = Number(want.get('sheets') ?? 0);
    const facets = [['html', { fn: 'html' }], ['html.full', { fn: 'html', fullDocument: true }], ['md', { fn: 'md' }]];
    for (let i = 0; i < Math.min(sheets, 4); i++) facets.push([`html.s${i}`, { fn: 'html', sheet: i }], [`md.s${i}`, { fn: 'md', sheet: i }]);
    for (const [facet, o] of facets) {
      const { fn, ...opts } = o;
      const run = (extra) => (fn === 'html' ? shell.xlsxToHtml(bytes, { ...opts, ...extra }) : shell.xlsxToMarkdown(bytes, { ...opts, ...extra }));
      if (want.has(facet)) {
        const r = await attempt(() => run({ rules: 'ts-strict' }));
        const v = want.get(facet);
        if (v.startsWith('err:')) { if (r.err) ref.same(); else ref.differ(key.startsWith('wb/xls/') ? 'EX-2 .xls (not read by the module)' : 'TS error, Rust output', `${key} ${facet}`); }
        else if (r.ok !== undefined && sha32(r.ok) === v) ref.same();
        else ref.differ(key.startsWith('wb/xls/') ? 'EX-2 .xls (not read by the module)' : r.err ? `error ${r.err.status}` : 'content', `${key} ${facet}`);
      }
      const r = await attempt(() => run({}));
      const t = await attempt(() => (fn === 'html' ? frozen.xlsxToHtml(bytes, opts) : frozen.xlsxToMarkdown(bytes, opts)));
      if (r.err || t.err) { if (r.err && t.err) shipped.same(); else shipped.differ(r.err ? 'Rust refuses, 0.9 converts' : '0.9 refuses, Rust converts', `${key} ${facet}`); continue; }
      if (r.ok === t.ok) { shipped.same(); continue; }
      const strict = await attempt(() => run({ rules: 'ts-strict' }));
      if (strict.ok === t.ok) { shipped.differ('reading rules only (Excel repairs a malformed sheet; rules: ts-strict = 0.9)', `${key} ${facet}`); continue; }
      shipped.differ('EX-1: one reader and formatter (sheets-processing → the Sheet engine: tints, early serials, pattern fills)', `${key} ${facet}`);
      dump('xlsx', key, facet, r.ok, t.ok);
    }
  }
  ref.print();
  shipped.print();
}

// ── PPTX ──
if (!only || only === 'pptx') {
  const captures = join(repo, 'core/crates/uo-pptx/tests/captures');
  const deckPath = (key) => (key.startsWith('samples/') ? join(repo, 'slides/samples', key.slice(8)) : join(captures, 'decks', key));
  const VARIANTS = {
    'md-omit': ['md', {}], 'md-data': ['md', { images: 'data' }], 'html-data': ['html', {}], 'html-data-full': ['html', { images: 'data', fullDocument: true }],
    'html-omit': ['html', { images: 'omit' }], 'html-omit-full': ['html', { images: 'omit', fullDocument: true }],
  };
  const rows = readFileSync(join(captures, 'export.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const ref = new Tally('pptx reference (export.tsv, the converter pptx/ over slides-core; rules ts-strict)');
  const shipped = new Tally('pptx vs the 0.9 converter as shipped (slides-processing; Rust default PowerPoint rules)');
  const decks = new Set();
  for (const [key, variant, want] of rows) {
    if (!decks.has(key)) { if (decks.size >= limit) break; decks.add(key); }
    const bytes = read(deckPath(key));
    const [fn, opts] = VARIANTS[variant];
    const run = (extra) => (fn === 'html' ? shell.pptxToHtml(bytes, { ...opts, ...extra }) : shell.pptxToMarkdown(bytes, { ...opts, ...extra }));
    const r0 = await attempt(() => run({ rules: 'ts-strict' }));
    if (r0.ok !== undefined && sha64(r0.ok) === want) ref.same(); else ref.differ(r0.err ? `error ${r0.err.status}` : 'content', `${key} ${variant}`);
    const r = await attempt(() => run({}));
    const t = await attempt(() => (fn === 'html' ? frozen.pptxToHtml(bytes, opts) : frozen.pptxToMarkdown(bytes, opts)));
    if (r.err || t.err) { if (r.err && t.err) shipped.same(); else shipped.differ(r.err ? 'Rust refuses, 0.9 converts' : '0.9 refuses, Rust converts', `${key} ${variant}`); continue; }
    if (r.ok === t.ok) { shipped.same(); continue; }
    if (r0.ok === t.ok) { shipped.differ('reading rules only (PowerPoint\'s theme colours; rules: ts-strict = 0.9)', `${key} ${variant}`); continue; }
    shipped.differ('one reader (slides-processing → the Slides engine: ‹#› fields, backgrounds, clrMap/inheritance, colour transforms)', `${key} ${variant}`);
    dump('pptx', key, variant, r.ok, t.ok);
  }
  ref.print();
  shipped.print();
}

writeFileSync(join(tmp, 'report.txt'), `${report.join('\n')}\n`);
