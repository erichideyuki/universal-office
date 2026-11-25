// SH3 at the JS boundary (record core/docs/modules/uo-xlsx.md "SH3/SH6 — as built"): `openSheetWorkbook` never returns a book
// that would paint the file's cached values when the open-recalc changes them (automatic calculation: Excel shows the
// recalculated values), keeps them under `calcMode="manual"` (Excel's manual mode), and routes a workbook without formulas to the
// viewer whatever its `calcPr`. Every route (`probe`, `viewer-first`, `prefetch`, `calc-only`) and the probe without
// `DecompressionStream` (Safari before 16.4) give the same frame; a missing calc module rejects instead of falling back to the
// file's values. Also the viewer's exact plan (`needsCalc`) and the probe on the committed workbooks.
//
//   cargo build -p uo-wasm --no-default-features --features sheet --target wasm32-unknown-unknown --profile wasm   (-> UO_SHEET_WASM)
//   cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit --target wasm32-unknown-unknown --profile wasm   (-> UO_SHEET_CALC_WASM)
//   UO_SHEET_WASM=<viewer> UO_SHEET_CALC_WASM=<editor or sheet-calc build> node --test crates/uo-wasm/tests/sheet_route.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { decodeSlidesList, newTables } from '../js/gen/slides.ts';

const here = dirname(fileURLToPath(import.meta.url));
const pkgWasm = join(here, '../../../target/pkg-wasm');
const viewerWasm = new Uint8Array(readFileSync(process.env.UO_SHEET_WASM ?? join(pkgWasm, 'uo-sheet.wasm')));
const calcWasm = new Uint8Array(readFileSync(process.env.UO_SHEET_CALC_WASM ?? join(pkgWasm, 'uo-sheet-editor.wasm')));
const engineUrl = new URL('../js/sheet-engine.ts', import.meta.url).href;
let fresh = 0;
/** A fresh copy of the engine module (its module state: the instantiated modules, the sources). */
const engine = () => import(`${engineUrl}?fresh=${++fresh}`);

/** A minimal `.xlsx`: A1 = 4321, B1 `=A1+1` cached 7777 (unless `noCache`), with `calcPr`/`fileVersion` as given. */
function xlsx({ calcPr = '', fileVersion = '', formula = true, noCache = false }) {
  const b1 = formula ? `<c r="B1"><f>A1+1</f>${noCache ? '' : '<v>7777</v>'}</c>` : '<c r="B1"><v>7777</v></c>';
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${fileVersion}<sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets>${calcPr}</workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>4321</v></c>${b1}</row></sheetData></worksheet>`],
  ];
  return zipOf(files);
}

/** A zip of deflated entries (Node's zlib). */
function zipOf(files) {
  const local = [], central = [];
  let off = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text), data = deflateRawSync(raw), n = Buffer.from(name);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc32(raw), 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc32(raw), 16);
    c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, n, data); central.push(c, n);
    off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...local, cd, e]));
}

const CASES = {
  // full by the flags: fullCalcOnLoad / no calcPr (not Excel) / an old calcId
  fullCalcOnLoad: { wb: xlsx({ calcPr: '<calcPr calcId="191029" fullCalcOnLoad="1"/>', fileVersion: '<fileVersion appName="xl"/>' }), probe: 'calc', calc: true },
  notExcel: { wb: xlsx({}), probe: 'calc', calc: true },
  oldCalcId: { wb: xlsx({ calcPr: '<calcPr calcId="124519"/>', fileVersion: '<fileVersion appName="xl"/>' }), probe: 'calc', calc: true },
  // Excel's current file: the cells decide (a formula without a cached value: the partial plan)
  partial: { wb: xlsx({ calcPr: '<calcPr calcId="191029"/>', fileVersion: '<fileVersion appName="xl"/>', noCache: true }), probe: 'viewer', calc: true, shows: null },
  current: { wb: xlsx({ calcPr: '<calcPr calcId="191029"/>', fileVersion: '<fileVersion appName="xl"/>' }), probe: 'viewer', calc: false, shows: '7777' },
  // manual calculation: the file's values, as Excel (also with fullCalcOnLoad)
  manual: { wb: xlsx({ calcPr: '<calcPr calcId="191029" calcMode="manual" fullCalcOnLoad="1"/>' }), probe: 'viewer', calc: false, shows: '7777' },
  // no formula: a full plan changes nothing (giant data exports without calcPr): the viewer
  noFormula: { wb: xlsx({ formula: false }), probe: 'viewer', calc: false, shows: '7777' },
};

const measurer = { advance: (_f, cp) => (cp > 0xffff ? 12 : 6), width: (_f, t) => 6 * t.length, box: () => [9, 3] };
const host = { fontStack: () => 'Arial', measureContext: () => ({ font: '', measureText: (t) => ({ width: 6 * t.length, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }) }) };

/** The texts of the first frame of a book of `openSheetWorkbook` (the canvas replaced by a recording one). */
function frameTexts(book) {
  const calls = [];
  const ctx = new Proxy({ measureText: (t) => ({ width: 6 * t.length }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, {
    get(t, k) { if (k in t) return t[k]; return (...a) => { if (k === 'fillText') calls.push(String(a[0])); return { addColorStop() {} }; }; },
    set(t, k, v) { t[k] = v; return true; },
  });
  book.paint(ctx, { sheet: 0, width: 640, height: 360, dpr: 1, scrollX: 0, scrollY: 0, zoom: 1, selection: [1, 1, 1, 1, 1, 1] }, host);
  return calls.join('');
}

test('every route: the recalculated values or, in manual mode, the file values; never a stale frame', async () => {
  for (const route of ['probe', 'viewer-first', 'prefetch', 'calc-only']) {
    const E = await engine();
    for (const [name, c] of Object.entries(CASES)) {
      const book = await E.openSheetWorkbook(c.wb, { wasm: viewerWasm, calcWasm, route });
      const text = frameTexts(book);
      const recalculated = text.includes('4322') && !text.includes('7777');
      if (c.calc) {
        assert.ok(book.calc, `${route} ${name}: opened in the calc module`);
        assert.ok(recalculated, `${route} ${name}: the frame shows the recalculated B1 (${text})`);
      } else {
        assert.ok(text.includes('7777'), `${route} ${name}: the file's B1 (${text})`);
        assert.ok(!text.includes('4322'), `${route} ${name}: no recalculation`);
      }
      if (route === 'probe') assert.equal(await E.probeRecalc(c.wb), c.probe, `${name}: probe`);
      book.free();
    }
  }
});

test('the probe without DecompressionStream (Safari < 16.4): the viewer plan decides, same frames', async () => {
  const keep = globalThis.DecompressionStream;
  globalThis.DecompressionStream = undefined;
  try {
    const E = await engine();
    for (const [name, c] of Object.entries(CASES)) {
      assert.equal(await E.probeRecalc(c.wb), 'unknown', name);
      const book = await E.openSheetWorkbook(c.wb, { wasm: viewerWasm, calcWasm });
      const text = frameTexts(book);
      assert.equal(text.includes('4322'), c.calc, `${name}: ${text}`);
      assert.equal(text.includes('7777'), !c.calc, `${name}: ${text}`);
      book.free();
    }
  } finally {
    globalThis.DecompressionStream = keep;
  }
});

test('no calc module: a workbook that needs the recalculation is refused, not shown with the file values', async () => {
  const E = await engine();
  await assert.rejects(E.openSheetWorkbook(CASES.fullCalcOnLoad.wb, { wasm: viewerWasm }), (e) => e.status === 14);
  await assert.rejects(E.openSheetWorkbook(CASES.partial.wb, { wasm: viewerWasm, route: 'viewer-first' }), (e) => e.status === 14);
  // the viewer module as the "calc module" is refused too (no calc in it)
  const F = await engine();
  await assert.rejects(F.openSheetWorkbook(CASES.notExcel.wb, { wasm: viewerWasm, calcWasm: viewerWasm }), (e) => e.status === 14);
  // the workbooks that need none still open
  const book = await E.openSheetWorkbook(CASES.current.wb, { wasm: viewerWasm });
  assert.ok(frameTexts(book).includes('7777'));
  book.free();
});

test('the exact plan of the viewer (every sheet loaded) and the probe on the committed workbooks', async () => {
  const E = await engine();
  const { bindSheet } = await import('../js/sheet.mjs');
  const uo = bindSheet((await WebAssembly.instantiate(viewerWasm, {})).instance.exports);
  const dirs = ['x1', 'cf1', 'dr1', 'paint1'].map((d) => join(here, '../../uo-xlsx/tests/captures/workbooks', d));
  let n = 0, needs = 0, probedCalc = 0;
  for (const d of dirs) {
    for (const f of readdirSync(d).filter((x) => x.endsWith('.xlsx'))) {
      const bytes = new Uint8Array(readFileSync(join(d, f)));
      let book;
      try { book = uo.open(bytes); } catch { continue; }
      const need = book.needsCalc();
      const probe = await E.probeRecalc(bytes);
      // the probe never sends a workbook that needs none to the calc module through a wrong flag reading: when it says `calc`
      // the plan is full and a formula exists
      if (probe === 'calc') { assert.ok(need, `${f}: probe calc, plan ${book.recalcPlan()}`); probedCalc++; }
      if (need) { assert.notEqual(book.recalcPlan(), 'none', f); needs++; }
      n++;
      book.activate(0, measurer);
      book.free();
    }
  }
  assert.ok(n > 80 && needs > 10 && probedCalc > 5, `${n} workbooks, ${needs} need the calc, ${probedCalc} probed`);
  // the decoder stays usable (a frame of a probed workbook)
  assert.equal(typeof decodeSlidesList, 'function');
  assert.ok(newTables());
});

test('a second sheet that can change is read when it is shown: refused in the viewer (15), never painted stale', async () => {
  const E = await engine();
  // sheet 1 has no formula (final alone); sheet 2 reads sheet 1 and has no cached value: the partial plan, found only when shown
  const two = xlsx2();
  const book = await E.openSheetWorkbook(two, { wasm: viewerWasm, calcWasm, route: 'viewer-first' });
  assert.equal(book.calc, false, 'the first sheet opens in the viewer');
  assert.ok(frameTexts(book).includes('4321'));
  assert.throws(() => book.paint(recordingCtx(), { sheet: 1, width: 640, height: 360, dpr: 1, scrollX: 0, scrollY: 0, zoom: 1, selection: [1, 1, 1, 1, 1, 1] }, host), (e) => e.status === 15);
  book.free();
  const again = await E.openSheetWorkbook(two, { wasm: viewerWasm, calcWasm, route: 'calc-only' });
  const calls = [];
  again.paint(recordingCtx(calls), { sheet: 1, width: 640, height: 360, dpr: 1, scrollX: 0, scrollY: 0, zoom: 1, selection: [1, 1, 1, 1, 1, 1] }, host);
  assert.ok(calls.join('').includes('4322'), calls.join(''));
  again.free();
});

function recordingCtx(calls = []) {
  return new Proxy({ measureText: (t) => ({ width: 6 * t.length }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, {
    get(t, k) { if (k in t) return t[k]; return (...a) => { if (k === 'fillText') calls.push(String(a[0])); return { addColorStop() {} }; }; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

/** Two sheets: S1!A1 = 4321 (no formula), S2!A1 `=S1!A1+1` with no cached value, Excel's current calcPr. */
function xlsx2() {
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><fileVersion appName="xl"/><sheets><sheet name="S1" sheetId="1" r:id="rId1"/><sheet name="S2" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029"/></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>4321</v></c></row></sheetData></worksheet>'],
    ['xl/worksheets/sheet2.xml', '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><f>S1!A1+1</f></c></row></sheetData></worksheet>'],
  ];
  return zipOf(files);
}
