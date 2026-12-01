// The PUBLISHED `@universal-office/sheet` (tools/build-pkg.mjs → sheet/packages/sheet/publish, gitignored) in headless Chromium
// (records uo-bindings.md "Sheet export in the browser (as built)", uo-xlsx.md "Sheet Rust-only (as built)"): `<universal-sheet>`
// resolves its wasm chunks by URL relative to its own module (`chunks/uo-sheet-editor.wasm`, `uo-xls.wasm`, `uo-sheet-export.wasm`),
// opens a workbook in the editor module (once), and `exportAs` exports through `chunks/uo-sheet-export.wasm` (fetched once, on the
// first export, as application/wasm):
// the CSV/TSV/HTML/Markdown/ODS/SpreadsheetML of an untouched workbook equal the native digests of tests/parity/sheet-export-cases.tsv
// (the element exports its editor's save; a surgical save of an untouched workbook exports the same), the PDF (Excel's pagination) is a
// PDF; an edit reaches the export (the live session); without WebAssembly the element rejects its load with `no-webassembly` and
// shows the message (role alert). The TS side is the FROZEN reference
// (`UO_TS_ROOT`, default the `clickcompliance-docx` worktree, its published package `sheet/packages/sheet/publish`, served under
// `/frozen/`) on a page of its own: the displays and sheet names of the same workbook equal the Rust element's (S1, read without the
// TS model).
//
//   node tools/build-pkg.mjs sheet   (with UO_SHEET_EDITOR_WASM, UO_XLS_WASM, UO_SHEET_EXPORT_WASM)
//   [UO_TS_ROOT=<frozen root>] [UO_CHROMIUM=<chrome.exe>] [UO_PLAYWRIGHT=<playwright dir>] node core/crates/uo-wasm/tests/sheet_export_browser.mjs
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, extname, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const pwDir = process.env.UO_PLAYWRIGHT ?? 'D:/Projects/OfficeNext/sheet/node_modules/playwright';
const playwright = await import(pathToFileURL(join(pwDir, 'index.mjs')).href);
const exe = process.env.UO_CHROMIUM ?? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright/chromium-1248/chrome-win64/chrome.exe');
const pkg = join(root, 'sheet/packages/sheet/publish');
if (!existsSync(join(pkg, 'chunks/uo-sheet-export.wasm'))) throw new Error('no published package with chunks/uo-sheet-export.wasm (node tools/build-pkg.mjs sheet)');
const tsRoot = resolve(process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx');
if (!existsSync(join(tsRoot, 'sheet/packages/sheet/publish/index.js'))) throw new Error(`no published package in the frozen root ${tsRoot}`);

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html', '.xlsx': 'application/octet-stream', '.ttf': 'font/ttf' };
const requests = [];
const server = createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  requests.push(url);
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><body></body>'); return; }
  const frozen = url.startsWith('/frozen/');
  const base = frozen ? tsRoot : root;
  const file = normalize(join(base, frozen ? url.slice('/frozen'.length) : url));
  if (!file.startsWith(base + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const rows = readFileSync(join(here, 'parity/sheet-export-cases.tsv'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
const expect = (wb, format) => rows.find((r) => r[1] === wb && r[2] === format && r[3] === (format === 'html' ? 'full' : ''))?.[4];

const browser = await playwright.chromium.launch({ headless: true, ...(existsSync(exe) ? { executablePath: exe } : {}) });
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.text()));
await page.goto(base + '/');
const result = await page.evaluate(async ({ wb, chartWb }) => {
  const mod = await import('/sheet/packages/sheet/publish/index.js');
  const El = customElements.get('universal-sheet') ?? mod.UniversalSheetElement;
  const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const dig = async (d) => { const b = typeof d === 'string' ? new TextEncoder().encode(d) : d; return `${b.length}:${(await hex(b)).slice(0, 32)}`; };
  const bytes = new Uint8Array(await (await fetch(wb)).arrayBuffer());
  const make = async () => {
    const el = document.createElement('universal-sheet');
    el.style.cssText = 'display:block;width:800px;height:400px';
    document.body.appendChild(el);
    await el.loadXlsx(bytes);
    return el;
  };
  const rs = await make();
  const out = { session: !!rs.session, digests: {}, displays: JSON.stringify(rs.debugCellDisplays().map((d) => `${d.ref}\t${d.display}`).sort()), names: rs.getSheetNames().join('|'), tsModel: rs.workbook !== undefined };
  const faces = [];
  for (const [v, bold, italic] of [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]]) {
    faces.push({ bytes: new Uint8Array(await (await fetch(`/site/assets/fonts/liberationsans-${v}.ttf`)).arrayBuffer()), bold, italic });
  }
  for (const kind of ['csv', 'tsv', 'ods', 'xml', 'html', 'md']) {
    const d = await rs.exportAs(kind, rs.saveXlsx(), kind === 'html' ? { fullDocument: true } : {});
    out.digests[kind] = await dig(d);
  }
  const pdf = await rs.exportAs('pdf', rs.saveXlsx(), { fonts: async () => faces });
  out.pdf = pdf instanceof Uint8Array ? new TextDecoder('latin1').decode(pdf.subarray(0, 8)) : String(pdf);
  rs.selectRange('A1');
  rs.setActiveCellText('edited-not-saved');
  const csv = await rs.exportAs('csv', rs.saveXlsx());
  out.liveEdit = typeof csv === 'string' && csv.includes('edited-not-saved');
  // no WebAssembly: the load rejects with `no-webassembly`, the message is shown (role alert), nothing else opens the workbook
  const wasmApi = globalThis.WebAssembly;
  const nw = document.createElement('universal-sheet');
  nw.setAttribute('lang', 'en');
  document.body.appendChild(nw);
  globalThis.WebAssembly = undefined;
  let rejected = '';
  try { await nw.loadXlsx(bytes); } catch (e) { rejected = String(e?.message ?? e); } finally { globalThis.WebAssembly = wasmApi; }
  const box = nw.shadowRoot.querySelector('.us-error');
  out.noWasm = { rejected, code: nw.error?.code ?? null, shown: !!box && !box.hidden && box.getAttribute('role') === 'alert' ? box.textContent : '', sheets: nw.getSheetNames().length };
  // a chart sheet painted by the EDITOR module (S1: the editor's viewer has the drawings' protocol): pixels drawn, no TS model
  const cs = document.createElement('universal-sheet');
  cs.style.cssText = 'display:block;width:800px;height:500px';
  document.body.appendChild(cs);
  await cs.loadXlsx(new Uint8Array(await (await fetch(chartWb)).arrayBuffer()));
  out.chart = { editor: !!cs.session, sheets: cs.getSheetNames().length, painted: [] };
  for (let s = 0; s < cs.getSheetNames().length; s++) {
    cs.selectSheet(s);
    await cs.drawingsReady();
    await new Promise((r) => requestAnimationFrame(() => r()));
    const cv = cs.shadowRoot.querySelector('canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let ink = 0;
    for (let k = 0; k < d.length; k += 16) if (d[k] < 240 || d[k + 1] < 240 || d[k + 2] < 240) ink++;
    out.chart.painted.push({ chartsheet: !!cs.views[s]?.chartsheet, ink });
  }
  out.chart.tsModel = cs.workbook !== undefined;
  return out;
}, { wb: '/sheet/samples/demo.xlsx', chartWb: '/core/crates/uo-xlsx/tests/captures/workbooks/dr1/dr1-0001.xlsx' });
// the frozen TS element on a page of its own (both packages define `universal-sheet`)
const frozenPage = await browser.newPage();
await frozenPage.goto(base + '/');
const frozen = await frozenPage.evaluate(async ({ wb }) => {
  await import('/frozen/sheet/packages/sheet/publish/index.js');
  const el = document.createElement('universal-sheet');
  el.style.cssText = 'display:block;width:800px;height:400px';
  document.body.appendChild(el);
  el.loadXlsx(new Uint8Array(await (await fetch(wb)).arrayBuffer()));
  return { displays: JSON.stringify(el.debugCellDisplays().map((d) => `${d.ref}\t${d.display}`).sort()), names: el.getSheetNames().join('|') };
}, { wb: '/sheet/samples/demo.xlsx' });
await browser.close();
server.close();

const fails = [];
if (!result.session) fails.push('the element did not open its session');
const FORMAT = { csv: 'csv', tsv: 'tsv', ods: 'ods', xml: 'xml2003', html: 'html', md: 'markdown' };
let equal = 0;
for (const [kind, d] of Object.entries(result.digests)) {
  const want = expect('sheet/samples/demo.xlsx', FORMAT[kind]);
  if (d === want) equal++; else fails.push(`${kind}: ${d} != native ${want}`);
}
if (result.pdf !== '%PDF-1.7' && !result.pdf.startsWith('%PDF-')) fails.push(`pdf: ${result.pdf}`);
if (!result.liveEdit) fails.push('the export did not carry the unsaved edit');
const nw = result.noWasm;
if (!nw.rejected || nw.code !== 'no-webassembly' || !/WebAssembly/.test(nw.shown) || nw.sheets !== 0) fails.push(`no WebAssembly: ${JSON.stringify(nw)}`);
const wasm = requests.filter((u) => u.endsWith('.wasm'));
const exportFetches = wasm.filter((u) => u === '/sheet/packages/sheet/publish/chunks/uo-sheet-export.wasm').length;
if (exportFetches !== 1) fails.push(`uo-sheet-export.wasm fetched ${exportFetches} times`);
for (const u of wasm) if (!u.startsWith('/sheet/packages/sheet/publish/chunks/')) fails.push(`a wasm outside the package chunks: ${u}`);
const failed = logs.filter((l) => l.startsWith('universal-sheet:') && !l.startsWith('universal-sheet: no-webassembly'));
if (failed.length) fails.push(`a command failed: ${failed.join(' | ')}`);
if (result.tsModel) fails.push('the Rust element built a TS model (S1)');
const chartSheets = result.chart.painted.filter((p) => p.chartsheet);
if (!result.chart.editor || chartSheets.length === 0 || chartSheets.some((p) => p.ink < 500) || result.chart.tsModel) fails.push(`chart sheet through the editor module: ${JSON.stringify(result.chart)}`);
if (result.displays !== frozen.displays) fails.push(`displays differ from the frozen TS element: ${result.displays.slice(0, 120)} | ${frozen.displays.slice(0, 120)}`);
if (result.names !== frozen.names) fails.push(`sheet names differ from the frozen TS element: ${result.names} | ${frozen.names}`);
console.log(`sheet export browser (Chromium, published package): ${equal}/6 formats equal to the native digests, PDF ${result.pdf.trim()}, live edit ${result.liveEdit}, no WebAssembly → ${nw.code} "${nw.shown}", displays and names = the frozen TS element's ${result.displays === frozen.displays && result.names === frozen.names}, chart sheet painted by the editor module ${chartSheets.map((p) => p.ink).join('/')} px; wasm fetched: ${[...new Set(wasm.map((u) => u.replace(/^.*\//, '')))].join(', ')}`);
for (const f of fails) console.log(`  ${f}`);
process.exitCode = fails.length ? 1 : 0;
