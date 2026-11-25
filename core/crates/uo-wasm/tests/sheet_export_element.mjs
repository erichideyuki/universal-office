// The export harness of `<universal-sheet engine="rust">` (record uo-bindings.md "Sheet export in the browser (as built)"): the
// WORKTREE's element and its bar app (`chrome-app.ts`, File > Download) run headless on the fake DOM of the TS editing tests, twice per
// script — `engine="ts"` and `engine="rust"` (the editor module edits, `uo-sheet-export.wasm` exports) — and after loading and after
// the script's edits (never saved: the export reads the live session, as the TS reads its in-memory model) every export kind of the
// bar is compared through the app's own `exportData`: CSV, TSV, HTML, Markdown and SpreadsheetML byte for byte, ODS entry by entry
// (names, order, decompressed bytes: another deflater, EX-8), the PDF in the canonical form of `export_parity` (`pdfCanon`) with the
// Rust side asked for the converter's grid (`configureExport({ pagination: 'converter', rules: 'ts-strict' })`); the PDF with the default pagination
// (Excel's print layout) is a declared change: it must come from the module and differ from the TS. The fonts are the bar's own
// (`pdfFonts`: the Normal font with its file, else Liberation Sans) served by a fetch stub from the repository's open fonts.
// The TS converter's HTML/Markdown/PDF read through `sheet-core` (`@universal-office/sheets-processing` aliased to it, as
// `capture-export.mjs` does: EX-1), and the Rust sessions open with the frozen TS's rules (as `sheet_edit_element.mjs`).
//
//   cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit,count --target wasm32-unknown-unknown --profile wasm   (the editor)
//   cargo build -p uo-wasm --no-default-features --features sheet-export --target wasm32-unknown-unknown --profile wasm            (the exporters)
//   UO_WASM_PATH=<editor .wasm> UO_SHEET_EXPORT_WASM=<export .wasm> [UO_ESBUILD=<esbuild bin>] node core/crates/uo-wasm/tests/sheet_export_element.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';

process.env.TZ = 'UTC';
const here = dirname(fileURLToPath(import.meta.url));
const core = resolve(here, '../../..');
const root = resolve(core, '..');
const out = join(core, 'target', 'sheet-export', 'harness');
const wasmPath = process.env.UO_WASM_PATH ?? join(core, 'target/c5b-wasm/uo-sheet-editor-count.wasm');
const exportPath = process.env.UO_SHEET_EXPORT_WASM ?? join(core, 'target/sheet-export/uo-sheet-export.wasm');

// ---------------------------------------------------------------- bundle (the worktree element + its bar app + the engine glue)
function bundle() {
  mkdirSync(out, { recursive: true });
  const candidates = [process.env.UO_ESBUILD, join(root, 'sheet/node_modules/esbuild/bin/esbuild'), 'D:/Projects/OfficeNext/sheet/node_modules/esbuild/bin/esbuild'].filter(Boolean);
  const esbuild = candidates.find((p) => existsSync(p));
  if (!esbuild) throw new Error('no esbuild (set UO_ESBUILD)');
  const sp = join(root, 'sheet/packages');
  const alias = {
    '@universal-office/sheet-core': join(sp, 'sheet-core/src/index.ts'),
    '@universal-office/sheet-calc': join(sp, 'calc/src/index.ts'),
    '@universal-office/fonts': join(root, 'shared/fonts/src/index.ts'),
    '@universal-office/ui': join(root, 'shared/ui/src/index.ts'),
    '@universal-office/charts': join(root, 'shared/charts/src/index.ts'),
    '@universal-office/drawingml': join(root, 'shared/drawingml/src/index.ts'),
    '@universal-office/slides-core': join(root, 'slides/packages/slides-core/src/index.ts'),
    '@universal-office/converter': join(root, 'converter/packages/converter/src/index.ts'),
    '@universal-office/docs-processing': join(root, 'converter/packages/docs-processing/src/index.ts'),
    // EX-1: the converter's xlsx/ over sheet-core's reader and formatter (the reference of the Rust exporters)
    '@universal-office/sheets-processing': join(sp, 'sheet-core/src/core.ts'),
    '@universal-office/slides-processing': join(root, 'converter/packages/slides-processing/src/index.ts'),
    '@universal-office/docx-core': join(root, 'write/packages/docx-core/src/index.ts'),
    '@universal-office/docx-layout': join(root, 'write/packages/docx-layout/src/index.ts'),
    '@universal-office/spell': join(root, 'shared/spell/src/index.ts'),
    '@universal-office/spell-sources': join(root, 'shared/spell/src/sources.ts'),
    '@universal-office/sheet-engine': join(core, 'crates/uo-wasm/js/sheet-engine.ts'),
    '@universal-office/sheet-editor-engine': join(core, 'crates/uo-wasm/js/sheet-editor-engine.ts'),
    vitest: join(core, 'crates/uo-xlsx/js/harness/vitest-shim.mjs'),
  };
  const common = ['--bundle', '--format=esm', '--platform=node', '--log-level=error', '--legal-comments=none', '--loader:.mjs=js',
    '--external:pdfjs-dist', '--external:pdfjs-dist/*',
    ...Object.entries(alias).map(([k, v]) => `--alias:${k}=${v}`)];
  const nodePaths = ['D:/Projects/OfficeNext/sheet/node_modules', 'D:/Projects/OfficeNext/write/node_modules', 'D:/Projects/OfficeNext/shared/ui/node_modules', 'D:/Projects/OfficeNext/shared/fonts/node_modules'].filter((p) => existsSync(p));
  const env = { ...process.env, NODE_PATH: nodePaths.join(process.platform === 'win32' ? ';' : ':') };
  const run = (entry, outfile) => execFileSync(process.execPath, [esbuild, entry, ...common, `--outfile=${outfile}`], { cwd: join(sp, 'sheet'), stdio: ['ignore', 'inherit', 'inherit'], env });
  const entry = join(out, 'entry.ts');
  const src = join(sp, 'sheet/src').replace(/\\/g, '/');
  writeFileSync(entry, `export * from '${src}/universal-sheet.ts';\nexport { appFor } from '${src}/chrome-app.ts';\nexport { FontResolver } from '${root.replace(/\\/g, '/')}/shared/fonts/src/index.ts';\n`);
  run(join(root, 'write/test-support/fake-dom.ts'), join(out, 'dom.mjs'));
  run(entry, join(out, 'sheet.mjs'));
  return { dom: join(out, 'dom.mjs'), sheet: join(out, 'sheet.mjs') };
}

// ---------------------------------------------------------------- comparison forms
function zipEntries(bytes) {
  const b = Buffer.from(bytes);
  let eocd = b.length - 22;
  while (eocd >= 0 && b.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const n = b.readUInt16LE(eocd + 10);
  let at = b.readUInt32LE(eocd + 16);
  const list = [];
  for (let i = 0; i < n; i++) {
    const method = b.readUInt16LE(at + 10), csize = b.readUInt32LE(at + 20), nlen = b.readUInt16LE(at + 28), xlen = b.readUInt16LE(at + 30), clen = b.readUInt16LE(at + 32), off = b.readUInt32LE(at + 42);
    const name = b.toString('utf8', at + 46, at + 46 + nlen);
    const lnlen = b.readUInt16LE(off + 26), lxlen = b.readUInt16LE(off + 28);
    const data = b.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
    const raw = method === 8 ? inflateRawSync(data) : Buffer.from(data);
    list.push(`${name}\t${method === 0 ? 'stored' : 'deflated'}\t${raw.length}\t${createHash('sha256').update(raw).digest('hex')}`);
    at += 46 + nlen + xlen + clen;
  }
  return list.join('\n');
}

// the canonical PDF of crates/uo-xlsx/js/capture-export.mjs (`pdfCanon`) and tests/export_parity.rs (`canon_pdf`)
function pdfCanon(u8) {
  const sha = (x) => createHash('sha256').update(x).digest('hex');
  const b = Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength);
  const s = b.toString('latin1');
  const sx = s.lastIndexOf('startxref\n');
  const xref = parseInt(s.slice(sx + 10), 10);
  if (!s.startsWith('xref\n', xref)) throw new Error('pdf: no xref');
  const hdr = /^xref\n0 (\d+)\n/.exec(s.slice(xref, xref + 40));
  const count = Number(hdr[1]);
  let p = xref + hdr[0].length;
  const offsets = [];
  for (let i = 0; i < count; i++, p += 20) offsets.push(parseInt(s.slice(p, p + 10), 10));
  const rootObj = Number(/\/Root (\d+) 0 R/.exec(s.slice(p))[1]);
  const objs = new Map();
  for (let n = 1; n < count; n++) {
    const off = offsets[n];
    const head = `${n} 0 obj\n`;
    if (!s.startsWith(head, off)) throw new Error(`pdf: object ${n}`);
    const start = off + head.length;
    const si = s.indexOf('>>\nstream\n', start);
    const ei = s.indexOf('\nendobj\n', start);
    if (si >= 0 && si < ei) {
      let dict = s.slice(start, si + 2);
      const len = Number(/\/Length (\d+)/.exec(dict.replace(/\/Length1 \d+/, ''))[1]);
      const dataStart = si + '>>\nstream\n'.length;
      let payload = b.subarray(dataStart, dataStart + len);
      if (/\/Filter \/FlateDecode/.test(dict)) payload = inflateSync(payload);
      dict = dict.replace(' /Filter /FlateDecode', '').replace(/ \/Length \d+/, '').replace(/\s+/g, ' ');
      objs.set(n, { text: dict, payload, font: /\/Length1/.test(dict) });
    } else {
      objs.set(n, { text: s.slice(start, ei).replace(/\s+/g, ' ') });
    }
  }
  const order = new Map([[rootObj, 1]]);
  const queue = [rootObj];
  for (let k = 0; k < queue.length; k++) {
    const o = objs.get(queue[k]);
    for (const m of o.text.matchAll(/(\d+) 0 R/g)) {
      const r = Number(m[1]);
      if (!order.has(r)) { order.set(r, order.size + 1); queue.push(r); }
    }
  }
  const lines = [];
  for (const n of queue) {
    const o = objs.get(n);
    let line = `#${order.get(n)} ${o.text.replace(/(\d+) 0 R/g, (_, r) => `#${order.get(Number(r))}`)}`;
    if (o.payload) {
      line += ` stream ${o.payload.length}:${sha(o.payload).slice(0, 16)}`;
      if (!o.font) line += ` ${o.payload.toString('latin1').replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}`;
    }
    lines.push(line);
  }
  lines.push(`unreachable ${count - 1 - queue.length}`);
  return lines.join('\n');
}

const form = (kind, data) => {
  if (kind === 'ods') return zipEntries(data);
  if (kind === 'pdf') return pdfCanon(data);
  return typeof data === 'string' ? data : `<bytes ${data.length}>`;
};

// ---------------------------------------------------------------- scripts (public API only; never saved)
const T = {
  'pt-BR': { num: '1,5', pct: '50%', date: '12/03/2024', text: 'texto ção', sum: '=SOMA(A1:A5)*2', money: 'R$ 1.234,50' },
  'en-US': { num: '1.5', pct: '50%', date: '3/12/2024', text: 'texto ção', sum: '=SUM(A1:A5)*2', money: '$1,234.50' },
};
const S = (id, wb, steps) => ({ id, wb, steps });
const sel = (el, r) => el.selectRange(r);
const scripts = [
  S('entry', 'x1/0000', (t) => [
    (el) => { sel(el, 'A1'); el.setActiveCellText(t.num); },
    (el) => { sel(el, 'B2'); el.setActiveCellText(t.text); },
    (el) => { sel(el, 'C3'); el.setActiveCellText(t.pct); },
    (el) => { sel(el, 'D4'); el.setActiveCellText(t.date); },
    (el) => { sel(el, 'D1'); el.setActiveCellText(t.sum); },
    (el) => { sel(el, 'E2'); el.setActiveCellText(t.money); },
    (el) => { sel(el, 'F1'); el.setActiveCellText('a;b"c'); },
  ]),
  S('format', 'x1/0017', () => [
    (el) => { sel(el, 'B2:C4'); el.setFont({ bold: true, size: 14, color: '#C00000' }); },
    (el) => { sel(el, 'D2:E3'); el.setFormat({ fill: '#FFFF00' }); },
    (el) => { sel(el, 'B2:C4'); el.setBorders('thickOutside', '#0000FF'); },
    (el) => { sel(el, 'B2:B4'); el.setNumberFormat('percent'); },
    (el) => { sel(el, 'C2:C3'); el.setAlignment({ horizontal: 'center', wrapText: true }); },
    (el) => { sel(el, 'E5:F6'); el.merge('center'); },
    (el) => { sel(el, 'B:C'); el.setColumnWidth(20); },
  ]),
  S('sheets', 'samples/demo.xlsx', (t) => [
    (el) => { sel(el, 'A1:C4'); el.autoSum('SUM'); },
    (el) => { sel(el, 'A1'); el.setActiveCellText(t.num); },
    (el) => el.addSheet('Resumo'),
    (el) => { sel(el, 'A1'); el.setActiveCellText(t.pct); },
  ]),
];
const KINDS = ['csv', 'tsv', 'ods', 'xml', 'html', 'md', 'pdf'];

// ---------------------------------------------------------------- run
const FIXED = Date.UTC(2025, 0, 15, 12, 0, 0);
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...x) { if (x.length === 0) super(FIXED); else super(...x); } static now() { return FIXED; } };
// the open fonts of the repository behind `fonts:/<file>` (FontResolver's bundled faces)
const fontDirs = [join(root, 'shared/fonts/files'), join(root, 'site/assets/fonts')];
const fetched = [];
globalThis.fetch = async (url) => {
  const u = String(url);
  const m = /^fonts:\/(.+)$/.exec(u);
  const file = m && fontDirs.map((d) => join(d, m[1])).find((f) => existsSync(f));
  if (!file) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } };
  fetched.push(m[1]);
  const data = readFileSync(file);
  return { ok: true, status: 200, url: u, headers: { get: () => 'font/ttf' }, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
};
const b = bundle();
const domMod = await import(pathToFileURL(b.dom).href);
const dom = domMod.installFakeDom();
dom.customElements.define('u-ripple', class extends globalThis.HTMLElement {});
const mod = await import(pathToFileURL(b.sheet).href);
mod.FontResolver.shared().configure({ baseUrl: 'fonts:' });
const wasm = new Uint8Array(readFileSync(wasmPath));
const exportWasm = new Uint8Array(readFileSync(exportPath));
mod.UniversalSheetElement.configureEngine({ wasm, calcWasm: wasm, exportWasm });
mod.UniversalSheetElement.configureEditor({ wasm, rules: 'ts-strict' });
const quiet = async (f) => { const w = console.warn, e = console.error; const msgs = []; console.warn = console.error = (...a) => msgs.push(a.map(String).join(' ')); try { return [await f(), msgs]; } finally { console.warn = w; console.error = e; } };
const readWb = (wb) => new Uint8Array(readFileSync(wb.startsWith('x1/') ? join(core, `crates/uo-xlsx/tests/captures/workbooks/x1/x1-${wb.slice(3)}.xlsx`) : join(root, 'sheet/samples', wb.slice(8))));

async function make(engine, bytes, lang) {
  const el = new mod.UniversalSheetElement();
  el.setAttribute('formula-locale', lang);
  el.setAttribute('engine', engine);
  dom.document.body.appendChild(el);
  await quiet(() => el.loadXlsx(bytes));
  if (engine === 'rust') {
    for (let i = 0; i < 200 && !el.rustEditor; i++) await new Promise((r) => setTimeout(r, 5));
    if (!el.rustEditor) throw new Error('the Rust editor did not open');
  }
  return el;
}

const totals = { scripts: 0, compared: 0, equal: 0, excelPdf: 0, fallbacks: 0, mismatches: [] };
/** Every kind of the bar on both elements; `point` names the moment (loaded / edited). */
async function compareExports(key, point, ts, rs) {
  for (const kind of KINDS) {
    mod.UniversalSheetElement.configureExport({ pagination: 'converter', rules: 'ts-strict' });
    const [a, wa] = await quiet(() => mod.appFor(ts).exportData(kind));
    const [z, wz] = await quiet(() => mod.appFor(rs).exportData(kind));
    totals.compared++;
    if (wz.some((m) => m.includes('volta ao TS'))) { totals.fallbacks++; totals.mismatches.push(`${key} ${point} ${kind}: the Rust element fell back (${wz.join(' | ').slice(0, 200)})`); continue; }
    if (wa.some((m) => m.includes('motor Rust'))) totals.mismatches.push(`${key} ${point} ${kind}: the TS element went to Rust`);
    const fa = form(kind, a), fz = form(kind, z);
    if (fa === fz) totals.equal++;
    else {
      let at = 0;
      while (at < fa.length && fa[at] === fz[at]) at++;
      totals.mismatches.push(`${key} ${point} ${kind}: at ${at}: ts …${fa.slice(Math.max(0, at - 60), at + 80)} | rust …${fz.slice(Math.max(0, at - 60), at + 80)}`);
    }
  }
  // the default PDF: Excel's print layout, from the module, a valid PDF, different from the TS converter's grid (declared)
  mod.UniversalSheetElement.configureExport({ pagination: 'excel' });
  const [pdf, w] = await quiet(() => mod.appFor(rs).exportData('pdf'));
  const [tsPdf] = await quiet(() => mod.appFor(ts).exportData('pdf'));
  totals.compared++;
  const head = Buffer.from(pdf.subarray(0, 5)).toString('latin1');
  if (!w.some((m) => m.includes('volta ao TS')) && head === '%PDF-' && pdfCanon(pdf) !== pdfCanon(tsPdf)) { totals.equal++; totals.excelPdf++; } else totals.mismatches.push(`${key} ${point} pdf (Excel pagination): fell back or equal to the TS converter's (${w.join(' | ').slice(0, 160)})`);
}

for (const sc of scripts) {
  for (const lang of ['pt-BR', 'en-US']) {
    const key = `${sc.id}/${sc.wb}/${lang}`;
    totals.scripts++;
    const bytes = readWb(sc.wb);
    const ts = await make('ts', bytes, lang);
    const rs = await make('rust', bytes, lang);
    await compareExports(key, 'loaded', ts, rs);
    for (const step of sc.steps(T[lang])) { await quiet(() => step(ts)); await quiet(() => step(rs)); }
    if (!rs.rustEditor) totals.mismatches.push(`${key}: the Rust editor fell back while editing`);
    await compareExports(key, 'edited', ts, rs);
    ts.remove(); rs.remove();
  }
}
// the fall back: the module cannot be instantiated -> the TS exporters answer (and the bytes equal the TS element's)
{
  const ts = await make('ts', readWb('samples/demo.xlsx'), 'pt-BR');
  const rs = await make('rust', readWb('samples/demo.xlsx'), 'pt-BR');
  mod.UniversalSheetElement.configureExport({ pagination: 'converter', rules: 'ts-strict' });
  const real = WebAssembly.instantiate;
  WebAssembly.instantiate = async (m, i) => { if (m instanceof WebAssembly.Module && WebAssembly.Module.exports(m).some((e) => e.name === 'uo_sheet_export_open')) throw new Error('injected failure'); return real(m, i); };
  const [z, wz] = await quiet(() => mod.appFor(rs).exportData('csv'));
  WebAssembly.instantiate = real;
  const [a] = await quiet(() => mod.appFor(ts).exportData('csv'));
  totals.compared++;
  if (wz.some((m) => m.includes('volta ao TS')) && a === z) totals.equal++; else totals.mismatches.push(`fall back: warned=${wz.some((m) => m.includes('volta ao TS'))} equal=${a === z}`);
  ts.remove(); rs.remove();
}
console.log(`sheet export element: ${totals.scripts} scripts × 2 points × ${KINDS.length} kinds (+ the Excel-paginated PDF), ${totals.compared} compared, ${totals.equal} equal, ${totals.excelPdf} Excel-paginated PDFs from the module, ${totals.fallbacks} fall-backs; fonts fetched: ${[...new Set(fetched)].join(', ') || 'none'}`);
for (const m of totals.mismatches.slice(0, 40)) console.log(`  ${m}`);
process.exitCode = totals.mismatches.length ? 1 : 0;
