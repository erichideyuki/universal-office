// Smoke test of the PUBLISHED converter (`converter/packages/converter/publish`, written by `node tools/build-pkg.mjs converter`) as
// an installed package, with no configuration in Node.js and with the font folder configured in a browser:
//
//   1. a scratch project (core/target/tmp/converter-pkg) with plain copies of the published converter and
//      @universal-office/font-files in its node_modules (no links);
//   2. Node.js: `import { convert } from '@universal-office/converter'`, the three fixtures to HTML, Markdown and PDF (the modules
//      found next to index.js, the fonts in the installed font-files);
//   3. Chromium headless (Playwright from UO_PLAYWRIGHT, default the main checkout's slides/node_modules): the same through an HTTP
//      server (`application/wasm`), `configureConverter({ fonts: '/node_modules/@universal-office/font-files/' })`; each module
//      fetched once, a PDF's fonts fetched per family.
//
//   node converter/packages/converter/test/package-smoke.mjs
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../../..');
const publish = join(here, '../publish');
const fontFiles = join(repo, 'shared/fonts/packages/font-files/publish');
if (!existsSync(join(publish, 'index.js'))) throw new Error('no publish/ folder: node tools/build-pkg.mjs converter');
if (!existsSync(fontFiles)) throw new Error('no font-files publish/ folder: node tools/build-pkg.mjs font-files');

const root = join(repo, 'core/target/tmp/converter-pkg');
const scope = join(root, 'node_modules/@universal-office');
rmSync(root, { recursive: true, force: true }); // plain copies only (no junctions in this scratch folder)
mkdirSync(scope, { recursive: true });
cpSync(publish, join(scope, 'converter'), { recursive: true });
cpSync(fontFiles, join(scope, 'font-files'), { recursive: true });
mkdirSync(join(root, 'fixtures'), { recursive: true });
for (const f of readdirSync(join(here, 'fixtures'))) cpSync(join(here, 'fixtures', f), join(root, 'fixtures', f));

const FIXTURES = ['synthetic.docx', 'showcase.xlsx', 'reference.pptx'];
const check = (name, to, out) => {
  if (to === 'pdf') assert.equal(new TextDecoder().decode(out.subarray(0, 5)), '%PDF-', `${name} → pdf`);
  else if (to === 'html') assert.match(out, /^<!doctype html>/i, `${name} → html`);
  else assert.ok(out.length > 20, `${name} → markdown`);
};

// ── Node.js ──
writeFileSync(join(root, 'entry.mjs'), "export * from '@universal-office/converter';\n"); // a bare import, as an installed package
const conv = await import(pathToFileURL(join(root, 'entry.mjs')).href);
const nodeSizes = {};
for (const name of FIXTURES) {
  const bytes = new Uint8Array(readFileSync(join(root, 'fixtures', name)));
  for (const to of ['html', 'markdown', 'pdf']) {
    const t = performance.now();
    const out = await conv.convert(bytes, { to });
    check(name, to, out);
    nodeSizes[`${name} ${to}`] = `${out.length} (${(performance.now() - t).toFixed(0)} ms)`;
  }
}
console.log('node: 9/9', nodeSizes);

// ── Chromium ──
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.html': 'text/html', '.json': 'application/json' };
const fetched = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(root, path);
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  fetched.push(path);
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const pw = createRequire(process.env.UO_PLAYWRIGHT ?? 'D:/Projects/OfficeNext/slides/node_modules/playwright/package.json')('playwright');
// the installed Chromium of the other browser tests (uo-wasm tests/sheet_export_browser.mjs): UO_CHROMIUM, else chromium-1248
const exe = process.env.UO_CHROMIUM ?? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright/chromium-1248/chrome-win64/chrome.exe');
const browser = await pw.chromium.launch({ headless: true, ...(existsSync(exe) ? { executablePath: exe } : {}) });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/entry.mjs`);
  const result = await page.evaluate(async ({ base, fixtures }) => {
    const c = await import(`${base}/node_modules/@universal-office/converter/index.js`);
    c.configureConverter({ fonts: `${base}/node_modules/@universal-office/font-files/` });
    const out = {};
    for (const name of fixtures) {
      const bytes = new Uint8Array(await (await fetch(`${base}/fixtures/${name}`)).arrayBuffer());
      for (const to of ['html', 'markdown', 'pdf']) {
        const r = await c.convert(bytes, { to });
        out[`${name} ${to}`] = to === 'pdf' ? `${new TextDecoder().decode(r.subarray(0, 5))} ${r.length}` : `${r.slice(0, 15)} ${r.length}`;
      }
    }
    return out;
  }, { base, fixtures: FIXTURES });
  console.log('chromium:', result);
  for (const [k, v] of Object.entries(result)) {
    if (k.endsWith('pdf')) assert.match(v, /^%PDF- \d+/, k);
    else if (k.endsWith('html')) assert.match(v, /^<!doctype html>/i, k);
  }
  assert.deepEqual(errors, []);
  const wasm = fetched.filter((p) => p.endsWith('.wasm'));
  assert.deepEqual(wasm.sort(), ['uo-docx-export.wasm', 'uo-sheet-export.wasm', 'uo-slides-export.wasm'].map((f) => `/node_modules/@universal-office/converter/chunks/${f}`), 'each module fetched once');
  console.log(`chromium: 9/9; wasm fetched ${wasm.length}×, font files fetched ${fetched.filter((p) => p.endsWith('.ttf')).length}`);
} finally {
  await browser.close();
  server.close();
}
