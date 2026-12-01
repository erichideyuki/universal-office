// Parity capture of the Slides text exporters (record uo-pptx.md "Exporters (Markdown, HTML; as built)"): the frozen
// converter's `pptx/{markdown,html,model}.ts` (`@tools-universal/office-converter` 0.1.0, the version the frozen 0.9.2 TS
// resolves, read from `<main checkout>/vendor/office-converter`), bundled with esbuild with its model import
// (`@tools-universal/slides-processing`) pointed at the frozen slides-core `dist` — the model the Rust port reads with
// (`readSlide` parity) — over the tracked .pptx samples and the committed generated decks, in six option sets. The Rust side
// is `uo_pptx::export`, compared by `tests/export_replay.rs` (deck rules `SlidesRules::ts_strict()`).
//
//   node core/crates/uo-pptx/js/capture-export.mjs            # writes tests/captures/export.tsv
//   options: --out <file>  --ts-root <dir>  --converter <office-converter package dir>  --dump <dir: every output written>
//            --shipped: the converter AS SHIPPED (its own `slides-processing` model copy, its dist) instead; written to
//            core/target/export-shipped.tsv by default (not a gate: the differences are the two model readers')
//
// Lines: `key<TAB>variant<TAB><utf8 bytes>:<sha256 hex>` or `key<TAB>variant<TAB>err:<message>`; a header line starts with `#`.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, capturesDir, crateDir, oneLine, readSample, trackedSamples, tsCommit, tsRoot } from './lib/common.mjs';

const a = args();
const root = tsRoot(a);
const shipped = a.flag('--shipped');
// the vendored office-converter left this repository with the TS converter (rust-only plan Step 4) and the frozen roots do not
// carry the submodule: name a checkout of tools-universal/office-converter (`packages/office-converter`, dist built)
const convArg = a.opt('--converter', process.env.UO_OFFICE_CONVERTER ?? null);
if (!convArg) throw new Error('pass --converter <office-converter checkout>/packages/office-converter (or set UO_OFFICE_CONVERTER)');
const convDir = resolve(convArg);
const coreDir = resolve(crateDir, '..', '..');
const out = a.opt('--out', shipped ? join(coreDir, 'target', 'export-shipped.tsv') : join(capturesDir, 'export.tsv'));
const dump = a.opt('--dump', null);
if (dump) mkdirSync(dump, { recursive: true });

/** The exporters: the converter's TS over slides-core's model (default), or its shipped dist. */
async function exporters() {
  if (shipped) {
    const md = await import(pathToFileURL(join(convDir, 'dist', 'pptx', 'markdown.js')).href);
    const html = await import(pathToFileURL(join(convDir, 'dist', 'pptx', 'html.js')).href);
    return { md: md.pptxToMarkdown, html: html.pptxToHtml };
  }
  const esbuild = createRequire(join(root, 'write/package.json'))(join(root, 'write/node_modules/esbuild/lib/main.js'));
  const outDir = join(coreDir, 'target', 'tmp', 'capture-export');
  mkdirSync(outDir, { recursive: true });
  const entry = join(outDir, 'entry.ts');
  const src = (f) => join(convDir, 'src', 'pptx', f).replace(/\\/g, '/');
  writeFileSync(entry, `export { pptxToMarkdown } from '${src('markdown.ts')}';\nexport { pptxToHtml } from '${src('html.ts')}';\n`);
  const bundle = join(outDir, 'export.mjs');
  await esbuild.build({
    entryPoints: [entry], outfile: bundle, bundle: true, format: 'esm', platform: 'node', target: 'es2022', logLevel: 'warning',
    alias: { '@tools-universal/slides-processing': join(root, 'slides/packages/slides-core/dist/index.js') },
  });
  const m = await import(pathToFileURL(bundle).href);
  return { md: m.pptxToMarkdown, html: m.pptxToHtml };
}

const VARIANTS = [
  ['md-omit', (e, b) => e.md(b, {})],
  ['md-data', (e, b) => e.md(b, { images: 'data' })],
  ['html-data', (e, b) => e.html(b, {})],
  ['html-data-full', (e, b) => e.html(b, { images: 'data', fullDocument: true })],
  ['html-omit', (e, b) => e.html(b, { images: 'omit' })],
  ['html-omit-full', (e, b) => e.html(b, { images: 'omit', fullDocument: true })],
];
const GROUPS = ['b1a', 'b3a', 'b5a', 'b5b', 'b6a', 'c1d'];

const ex = await exporters();
const lines = [`# capture-export ts=${tsCommit(root)} converter=${tsCommit(join(convDir, '..', '..'))} mode=${shipped ? 'shipped' : 'slides-core-model'}`];
let decks = 0, cases = 0, errs = 0;
function deck(key, bytes) {
  decks++;
  for (const [v, run] of VARIANTS) {
    cases++;
    let text;
    try { text = run(ex, bytes); } catch (e) { errs++; lines.push(`${key}\t${v}\terr:${oneLine(e?.message ?? e)}`); continue; }
    const buf = Buffer.from(text, 'utf8');
    lines.push(`${key}\t${v}\t${buf.length}:${createHash('sha256').update(buf).digest('hex')}`);
    if (dump) writeFileSync(join(dump, `${key.replace(/[\\/]/g, '__')}.${v}.${v.startsWith('md') ? 'md' : 'html'}`), buf);
  }
}
for (const rel of trackedSamples()) if (/\.pptx$/i.test(rel)) deck(`samples/${rel}`, readSample(rel));
for (const g of GROUPS) {
  const dir = join(capturesDir, 'decks', g);
  if (!existsSync(dir)) { console.log(`capture-export: no ${dir}`); continue; }
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.pptx')).sort()) deck(`${g}/${f}`, new Uint8Array(readFileSync(join(dir, f))));
}
writeFileSync(out, lines.join('\n') + '\n');
console.log(`capture-export: ${decks} decks, ${cases} cases (${errs} errors) -> ${out}`);
