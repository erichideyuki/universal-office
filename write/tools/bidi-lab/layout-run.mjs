// Front D layout oracle: writes the cases of layout-cases.mjs as a .pptx and a .xlsx, has PowerPoint and Excel export them
// to XPS (Office COM through the global lock, tools/parallel/word-lock.mjs) and extracts, per case, the drawn lines: each
// <Glyphs> element with its text, direction (BidiLevel parity), left and right edges (pt) and glyph ids.
//
//   node write/tools/bidi-lab/layout-run.mjs [ppt|xl|all] [--no-export]
//
// The PowerPoint deck is built on a PowerPoint-saved template (any deck with >= 7 slides: env UO_PPT_TEMPLATE, default
// %TEMP%\uo-frontd\template.pptx). Committed (numbers and text only): core/tests/fixtures/rtl-layout-oracle/{ppt,xl}.json
// and the generated xl.xlsx (font names only).
// The XPS files EMBED fonts (Times New Roman in the Arabic cases) and stay in .out/layout (git-ignored).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { readXps, fontCmap } from './xps.mjs';
import { pptSlides, xlSheets } from './layout-cases.mjs';
import { pptxOf, xlsxOf } from './layout-gen.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const out = join(here, '.out', 'layout');
const fixDir = join(repo, 'core', 'tests', 'fixtures', 'rtl-layout-oracle');
const argv = process.argv.slice(2);
const which = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'all';
const doExport = !argv.includes('--no-export');
mkdirSync(out, { recursive: true });
mkdirSync(fixDir, { recursive: true });

function office(app, input, output) {
  const r = spawnSync('node', [join(repo, 'tools', 'parallel', 'word-lock.mjs'), '--', 'powershell', '-NoProfile',
    '-ExecutionPolicy', 'Bypass', '-File', join(here, 'layout-open.ps1'), '-App', app, '-In', input, '-Out', output],
  { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error(`layout-open ${app} failed`);
}

// ---- the embedded fonts' advances (hmtx), to close the Glyphs elements whose Indices leave advances out
const hmtxCache = new Map();
function fontAdv(zip, uri) {
  if (hmtxCache.has(uri)) return hmtxCache.get(uri);
  const key = uri.replace(/^\//, '');
  let res = null;
  const raw = zip[key];
  if (raw) {
    const b = Buffer.from(raw);
    if (/\.odttf$/i.test(key)) {
      const guid = key.split('/').pop().replace(/\.odttf$/i, '').replace(/[{}-]/g, '');
      const k = [];
      for (let i = 0; i < 16; i++) k.push(parseInt(guid.substr(i * 2, 2), 16));
      k.reverse();
      for (let i = 0; i < 32; i++) b[i] ^= k[i % 16];
    }
    const tables = {};
    const n = b.readUInt16BE(4);
    for (let i = 0; i < n; i++) { const r = 12 + i * 16; tables[b.toString('latin1', r, r + 4)] = b.readUInt32BE(r + 8); }
    const upem = b.readUInt16BE(tables.head + 18);
    const nh = b.readUInt16BE(tables.hhea + 34);
    const adv = (g) => b.readUInt16BE(tables.hmtx + Math.min(g, nh - 1) * 4);
    res = { upem, adv };
  }
  hmtxCache.set(uri, res);
  return res;
}

/** One XPS element with its edges (pt) and glyph ids. */
function element(e, zip) {
  const cmap = fontCmap(zip, e.font);
  const fm = fontAdv(zip, e.font);
  const cps = [...e.text];
  let w = 0;
  const gids = [];
  // Indices: one entry per glyph (cluster maps group characters); entries past the list map 1:1 to the rest of the text
  let ci = 0;
  for (const g of e.glyphs) {
    const gid = g.gid ?? cmap?.get(cps[ci]?.codePointAt(0)) ?? null;
    gids.push(gid);
    w += g.adv !== null ? (g.adv / 100) * e.em : fm && gid !== null ? (fm.adv(gid) / fm.upem) * e.em : 0;
    ci += g.clusterChars ?? 1;
  }
  for (; ci < cps.length; ci++) {
    const gid = cmap?.get(cps[ci].codePointAt(0)) ?? null;
    gids.push(gid);
    w += fm && gid !== null ? (fm.adv(gid) / fm.upem) * e.em : 0;
  }
  const rtl = e.bidi % 2 === 1;
  const r2 = (v) => Math.round(v * 100) / 100;
  return { text: e.text, rtl, l: r2(rtl ? e.x - w : e.x), r: r2(rtl ? e.x : e.x + w), y: r2(e.y), em: e.em, gids };
}

/** Elements grouped in lines by baseline, each line's elements in visual order (left to right). */
function lines(els) {
  const out = [];
  for (const e of [...els].sort((a, b) => a.y - b.y || a.l - b.l)) {
    const ln = out.find((l) => Math.abs(l.y - e.y) < 1);
    if (ln) ln.els.push(e); else out.push({ y: e.y, els: [e] });
  }
  for (const ln of out) ln.els.sort((a, b) => a.l - b.l);
  return out.map((ln) => ({ y: ln.y, l: Math.min(...ln.els.map((e) => e.l)), r: Math.max(...ln.els.map((e) => e.r)), els: ln.els }));
}

// ---------------------------------------------------------------- PowerPoint
if (which === 'ppt' || which === 'all') {
  const pptx = join(out, 'ppt.pptx'), xps = join(out, 'ppt.xps');
  if (doExport) {
    const template = process.env.UO_PPT_TEMPLATE ?? join(tmpdir(), 'uo-frontd', 'template.pptx');
    writeFileSync(pptx, pptxOf(readFileSync(template), pptSlides));
    office('ppt', pptx, xps);
  }
  const { pages, zip } = readXps(xps);
  const cases = [];
  pptSlides.forEach((s, si) => {
    const els = (pages[si]?.elements ?? []).map((e) => element(e, zip));
    for (const b of s.boxes) {
      const mine = els.filter((e) => e.y >= b.y && e.y < b.y + b.h + 40); // wide: the replay keeps the lines on its own baselines
      cases.push({ slide: s.name, id: b.id, box: { x: b.x, y: b.y, w: b.w, h: b.h, body: b.body }, paras: b.paras, lines: lines(mine) });
    }
  });
  writeFileSync(join(fixDir, 'ppt.json'), `${JSON.stringify({ app: 'PowerPoint', units: 'pt', cases }, null, 1)}\n`);
  console.log(`ppt: ${cases.length} cases`);
}

// ---------------------------------------------------------------- Excel
if (which === 'xl' || which === 'all') {
  const xlsx = join(out, 'xl.xlsx'), xps = join(out, 'xl.xps');
  if (doExport) {
    writeFileSync(xlsx, xlsxOf(xlSheets));
    // the workbook itself is a fixture too (font names only, no font data): the Sheet print replays it
    writeFileSync(join(fixDir, 'xl.xlsx'), readFileSync(xlsx));
    office('xl', xlsx, xps);
  }
  const { pages, zip } = readXps(xps);
  if (pages.length !== xlSheets.length) console.log(`xl: ${pages.length} pages for ${xlSheets.length} sheets`);
  const sheets = xlSheets.map((s, si) => {
    const els = (pages[si]?.elements ?? []).map((e) => element(e, zip));
    // rows: the page's lines matched to the rows by text, in order
    const ls = lines(els);
    return { name: s.name, rtl: s.rtl, rows: s.rows, lines: ls };
  });
  writeFileSync(join(fixDir, 'xl.json'), `${JSON.stringify({ app: 'Excel', units: 'pt', sheets }, null, 1)}\n`);
  console.log(`xl: ${sheets.length} sheets`);
}
void existsSync; void unzipSync;
