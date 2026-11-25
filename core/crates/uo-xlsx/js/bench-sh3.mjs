// SH3/SH6 in a real browser (record core/docs/modules/uo-xlsx.md "SH3/SH6 — as built"): the time from "the workbook bytes are
// here" to the FIRST CORRECT FRAME painted by `<universal-sheet engine="rust">`'s engine (`openSheetWorkbook` + the first
// `SheetBook.paint` on a canvas), and the bytes of wasm downloaded, for each way of reaching the calc (`SheetRoute`), over a local
// server that throttles the .wasm responses (one shared link: bandwidth split between parallel downloads, a fixed round trip before
// the first byte). Headless Chromium (`UO_PX_EXE`) or WebKit through Playwright; a fresh browser context per run (no HTTP cache).
//
//   node core/crates/uo-xlsx/js/bench-sh3.mjs [--browser chromium|webkit] [--dir <dir with uo-sheet.wasm, uo-sheet-calc.wasm,
//        uo-sheet-editor.wasm, uo-xls.wasm>] [--profiles local,50,10] [--runs 3] [--options a,a-prefetch,b,c,c-editor]
//        [--json <out.jsonl>] <workbook>...
//   profiles: `local` = no throttle; a number = Mbit/s (round trip 20 ms at 50 and above, 40 ms below)
//
// Options (the record's names): a = viewer first, then the calc module on the viewer's exact plan (`viewer-first`, calc module
// `uo-sheet-calc.wasm`); a-prefetch = the same with the calc module fetched from the start (`prefetch`); b = every workbook in the
// calc module (`calc-only`, `uo-sheet-calc.wasm` as the only module); c = the probe of `xl/workbook.xml` picks the module (`probe`,
// calc module `uo-sheet-calc.wasm`); c-editor = the probe with the editor module `uo-sheet-editor.wasm` as the calc module (the
// component's choice: the module it downloads for editing anyway). `.xls` inputs go through `uo-xls.wasm` first in every option.
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { join, resolve, extname, relative, sep, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as C from './lib/common.mjs';

const a = C.args();
const browserName = a.opt('--browser', 'chromium');
const repo = C.repoDir;
const wasmDir = resolve(a.opt('--dir', join(C.coreDir, 'target', 'sh36')));
const profiles = a.opt('--profiles', 'local,50,10').split(',');
const runs = Number(a.opt('--runs', '3'));
const options = a.opt('--options', 'a,a-prefetch,b,c,c-editor').split(',');
const jsonOut = a.opt('--json');
const valued = new Set(['--browser', '--dir', '--profiles', '--runs', '--options', '--json']);
const books = a.argv.filter((x, i) => !x.startsWith('--') && !valued.has(a.argv[i - 1])).map((f) => resolve(f));
const pwDir = process.env.UO_PLAYWRIGHT ?? 'D:/Projects/OfficeNext/sheet/node_modules/playwright';
const playwright = await import(pathToFileURL(join(pwDir, 'index.mjs')).href);

const OPTIONS = {
  a: { route: 'viewer-first', wasm: 'uo-sheet.wasm', calcWasm: 'uo-sheet-calc.wasm' },
  'a-prefetch': { route: 'prefetch', wasm: 'uo-sheet.wasm', calcWasm: 'uo-sheet-calc.wasm' },
  b: { route: 'calc-only', wasm: 'uo-sheet-calc.wasm', calcWasm: 'uo-sheet-calc.wasm' },
  c: { route: 'probe', wasm: 'uo-sheet.wasm', calcWasm: 'uo-sheet-calc.wasm' },
  'c-editor': { route: 'probe', wasm: 'uo-sheet.wasm', calcWasm: 'uo-sheet-editor.wasm' },
  // the C4b loader as committed (HEAD's sheet-engine.ts, served from git) with HEAD's modules (`base-uo-sheet.wasm`,
  // `base-uo-sheet-calc.wasm`: built from HEAD): the viewer paints at once (the file's values), the calc module replaces the book
  // when the plan is not `none`; `firstFrameMs` = that first (possibly stale) frame, `correctMs` = the frame after the swap
  c4b: { old: true, wasm: 'base-uo-sheet.wasm', calcWasm: 'base-uo-sheet-calc.wasm' },
};

// ── the throttled link: every /wasm/ response shares `bps`; each waits one round trip before its first byte ──
let link = { bps: Infinity, rtt: 0 };
let served = 0;
const gz = new Map();
const active = new Set();
let lastTick = performance.now();
let carry = 0;
setInterval(() => {
  const now = performance.now();
  const dt = now - lastTick;
  lastTick = now;
  if (!active.size || link.bps === Infinity) { carry = 0; return; }
  // the budget of the real elapsed time (Windows timers tick every ~15.6 ms, not every 5)
  carry += (link.bps * dt) / 1000;
  const share = Math.floor(carry / active.size);
  if (share < 1) return;
  carry -= share * active.size;
  for (const s of [...active]) {
    const n = Math.min(share, s.body.length - s.at);
    s.res.write(s.body.subarray(s.at, s.at + n));
    s.at += n;
    served += n;
    if (s.at >= s.body.length) { active.delete(s); s.res.end(); }
  }
}, 5).unref();

const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.ts': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset=utf-8><body></body>'); return; }
    if (url.startsWith('/wasm/')) {
      // served gzip -9 (what a host's CDN sends): the throttled and counted bytes are the compressed ones
      const name = basename(url);
      let body = gz.get(name);
      if (!body) { body = gzipSync(await readFile(join(wasmDir, name)), { level: 9 }); gz.set(name, body); }
      res.writeHead(200, { 'content-type': 'application/wasm', 'content-encoding': 'gzip', 'content-length': body.length, 'cache-control': 'no-store' });
      if (link.bps === Infinity) { served += body.length; res.end(body); return; }
      // (unthrottled, the whole module is sent at once: a cancelled download is counted whole)
      // a download the page cancels (the probe's viewer, SH3) stops here: the bytes sent until then are counted
      setTimeout(() => { if (res.destroyed) return; const s = { res, body, at: 0 }; active.add(s); res.on('close', () => active.delete(s)); }, link.rtt);
      return;
    }
    if (url === '/c4b/sheet-engine.ts') {
      const { execFileSync } = await import('node:child_process');
      const src = execFileSync('git', ['-C', repo, 'show', 'HEAD:core/crates/uo-wasm/js/sheet-engine.ts'], { encoding: 'utf8' }).replace(/from '\.\//g, "from '/core/crates/uo-wasm/js/");
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(stripTypeScriptTypes(src));
      return;
    }
    if (url.startsWith('/book/')) { const body = await readFile(books[Number(url.slice(6))]); res.writeHead(200, { 'content-type': 'application/octet-stream' }); res.end(body); return; }
    const file = resolve(repo, '.' + url);
    if (relative(repo, file).split(sep)[0] === '..') { res.writeHead(403); res.end(); return; }
    let body = await readFile(file);
    if (extname(file) === '.ts') body = Buffer.from(stripTypeScriptTypes(body.toString('utf8')));
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await playwright[browserName].launch({ headless: true, ...(process.env.UO_PX_EXE && browserName === 'chromium' ? { executablePath: process.env.UO_PX_EXE } : {}) });

async function run(bookIx, opt) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto(base + '/');
  await page.addScriptTag({ type: 'module', content: `
    import * as E from '/core/crates/uo-wasm/js/sheet-engine.ts';
    import * as OLD from '/c4b/sheet-engine.ts';
    window.__E = E; window.__OLD = OLD; window.__ready = true;
  ` });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  const bytes0 = served;
  const r = await page.evaluate(async ({ url, o }) => {
    const E = window.__E;
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const host = {
      fontStack: (family) => `"${family.split('|')[0]}", Arial, sans-serif`,
      measureContext: () => (window.__mc ??= document.createElement('canvas').getContext('2d')),
      invalidate: () => {},
    };
    const cv = document.createElement('canvas');
    cv.width = 1000; cv.height = 700;
    document.body.appendChild(cv);
    const t0 = performance.now();
    let err = null, opened = 0, painted = 0, calc = null, trace = null, correct = 0;
    if (o.old) {
      try {
        const mod = await window.__OLD.loadSheetModule({ wasm: '/wasm/' + o.wasm, calcWasm: '/wasm/' + o.calcWasm });
        let swapped = null;
        const swap = new Promise((r) => { swapped = r; });
        const h = { ...host, invalidate: () => swapped() };
        const book = mod.open(bytes);
        opened = performance.now() - t0;
        const si = Math.max(0, book.sheets().findIndex((s) => s.active && s.kind === 'sheet'));
        const q = { sheet: si, width: 1000, height: 700, dpr: 1, scrollX: 0, scrollY: 0, zoom: 1, selection: [1, 1, 1, 1, 1, 1] };
        book.paint(cv.getContext('2d'), q, h);
        painted = performance.now() - t0;
        const plan = book.recalcPlan();
        if (plan !== 'none') { await Promise.race([swap, new Promise((r) => setTimeout(r, 60000))]); book.paint(cv.getContext('2d'), q, h); }
        correct = performance.now() - t0;
        trace = { module: plan !== 'none' ? 'calc' : 'viewer', probe: null, viewerOpened: true, plan };
        book.free();
      } catch (e) { err = String(e?.message ?? e); }
      return { opened, painted, correct, calc: null, trace, err };
    }
    try {
      const book = await E.openSheetWorkbook(bytes, { wasm: '/wasm/' + o.wasm, calcWasm: '/wasm/' + o.calcWasm, xlsWasm: '/wasm/uo-xls.wasm', route: o.route });
      opened = performance.now() - t0;
      const si = Math.max(0, book.sheets().findIndex((s) => s.active && s.kind === 'sheet'));
      book.paint(cv.getContext('2d'), { sheet: si, width: 1000, height: 700, dpr: 1, scrollX: 0, scrollY: 0, zoom: 1, selection: [1, 1, 1, 1, 1, 1] }, host);
      painted = performance.now() - t0;
      calc = book.calc;
      trace = E.lastOpenTrace();
      book.free();
    } catch (e) { err = String(e?.message ?? e); }
    return { opened, painted, calc, trace, err };
  }, { url: `/book/${bookIx}`, o: opt });
  // a speculative download still running is part of the option's bytes
  await page.waitForTimeout(50);
  for (let i = 0; i < 400 && active.size; i++) await page.waitForTimeout(25);
  const bytes = served - bytes0;
  await ctx.close();
  return { ...r, bytes };
}

const median = (v) => v.slice().sort((x, y) => x - y)[v.length >> 1];
console.log(`${browserName}: ${books.length} workbooks, options ${options.join(' ')}, profiles ${profiles.join(' ')}, runs ${runs}`);
for (const prof of profiles) {
  link = prof === 'local' ? { bps: Infinity, rtt: 0 } : { bps: (Number(prof) * 1e6) / 8, rtt: Number(prof) >= 50 ? 20 : 40 };
  for (let bi = 0; bi < books.length; bi++) {
    for (const name of options) {
      const opt = OPTIONS[name];
      const rs = [];
      const n = prof === 'local' ? runs : Math.max(1, Math.min(runs, 2));
      for (let k = 0; k < n; k++) rs.push(await run(bi, opt));
      const ok = rs.filter((x) => !x.err);
      const line = { browser: browserName, profile: prof, book: basename(books[bi]), option: name, runs: rs.length,
        firstFrameMs: ok.length ? Math.round(median(ok.map((x) => x.painted))) : null, correctMs: ok.length ? Math.round(median(ok.map((x) => x.correct || x.painted))) : null, openMs: ok.length ? Math.round(median(ok.map((x) => x.opened))) : null,
        wasmBytes: median(rs.map((x) => x.bytes)), calc: ok[0]?.calc ?? null, module: ok[0]?.trace?.module ?? null, probe: ok[0]?.trace?.probe ?? null,
        viewerOpened: ok[0]?.trace?.viewerOpened ?? null, xlsMs: ok.length ? Math.round(median(ok.map((x) => x.trace?.xlsMs ?? 0))) : null, err: rs.find((x) => x.err)?.err ?? null };
      console.log(`${prof.padEnd(5)} ${line.book.padEnd(24)} ${name.padEnd(10)} first frame ${String(line.firstFrameMs).padStart(6)} ms${line.correctMs !== line.firstFrameMs ? ` (correct ${line.correctMs} ms)` : ''}  wasm ${(line.wasmBytes / 1048576).toFixed(2)} MiB  module ${line.module} probe ${line.probe} viewer ${line.viewerOpened}${line.err ? `  ERROR ${line.err}` : ''}`);
      if (jsonOut) appendFileSync(jsonOut, JSON.stringify(line) + '\n');
    }
  }
}
await browser.close();
server.close();
process.exit(0);
