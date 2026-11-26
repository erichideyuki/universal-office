// The editor harness of `<universal-sheet engine="rust">` (frontier C5b; the B8 style of uo-bindings.md; S1/S2 of
// core/docs/rust-only-plan.md, record uo-xlsx.md "Sheet without the TS mirror (as built)"): the FROZEN TS element (`UO_TS_ROOT`,
// default the `clickcompliance-docx` worktree) and THIS repository's element with `engine="rust"` (`uo-sheet-editor.wasm`) run
// headless on one fake DOM; the scripts of `crates/uo-xlsx/js/capture-edit.mjs` (scenarios below, pt-BR and en-US) are driven through
// the element's PUBLIC API. After every step the two are compared:
//   - the saved package (every part decompressed: name + bytes), the displays (`debugCellDisplays`), the selection, undo/redo/dirty,
//     the sheet names (C5b);
//   - the READ facets (S1): the cell format, the document properties, the status-bar statistics and `formatStat`, the formula bar,
//     column widths / row heights, panes and grid lines, `mergeLosesData`, the used range, the clipboard flag, the Normal font, the
//     function names, the formula locale and zoom, the grid edges (`debugGridEdges`), the camera size (`renderRegionToCanvas`) and the
//     view facts the hit tests and the hover read (merges, comments, hyperlinks, list validations, panes, extents);
//   then a read-only pass over workbooks with comments, links, merges, validations, drawings and chart sheets, and a keyboard pass
//   (Ctrl+arrows, Ctrl+End/Home, Shift, Tab) compared by the selection.
// The Rust element must edit through the module (no fall back), build no TS model and use NO engine package: in its bundle
// `sheet-core`, `sheet-calc`, `slides-core`, `charts` and `drawingml` go through counting shims (`sheet_element_support.mjs`) and
// every count while it runs must be 0 (the guard of S1/S2). The Rust sessions of the comparison open with the frozen TS's rules
// (`configureEditor({ rules: 'ts-strict' })`: the product default is Excel's — record "Excel oracle for the M3/M5 questions"); a last
// run under Excel's rules checks only what Excel defines (no TS).
//
//   cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit,count --target wasm32-unknown-unknown --profile wasm
//   UO_WASM_PATH=<that .wasm> [UO_TS_ROOT=<frozen root>] [UO_ESBUILD=<esbuild bin>] node core/crates/uo-wasm/tests/sheet_edit_element.mjs [--only <substr>]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundleElements, core, diffAt, guard, loadElements, parts, quiet, quietAsync, readWb } from './sheet_element_support.mjs';

process.env.TZ = 'UTC';
const out = join(core, 'target', 'c5b-harness');
const wasmPath = process.env.UO_WASM_PATH ?? join(core, 'target/c5b-wasm/uo-sheet-editor-count.wasm');
const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;

// ---------------------------------------------------------------- scripts (a subset of capture-edit.mjs, public API only)
const T = {
  'pt-BR': { num: '1,5', pct: '50%', date: '12/03/2024', text: 'texto ção', sum: '=SOMA(A1:A5)*2', seq: '=SEQUÊNCIA(3;2)', bad: '=SOMA(', today: '=HOJE()', find: 'ção' },
  'en-US': { num: '1.5', pct: '50%', date: '3/12/2024', text: 'texto ção', sum: '=SUM(A1:A5)*2', seq: '=SEQUENCE(3,2)', bad: '=SUM(', today: '=TODAY()', find: 'ção' },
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
    (el) => { sel(el, 'E1'); el.setActiveCellText(t.seq); },
    (el) => { sel(el, 'D3'); el.setActiveCellText(t.bad); },
    (el) => { sel(el, 'D5'); el.setActiveCellText(t.today); },
    (el) => el.undo(), (el) => el.undo(), (el) => el.redo(),
  ]),
  S('format', 'x1/0017', () => [
    (el) => { sel(el, 'B2:C4'); el.setFont({ bold: true, size: 14, color: '#C00000' }); },
    (el) => { sel(el, 'D2:E3'); el.setFormat({ fill: '#FFFF00' }); },
    (el) => { sel(el, 'B2:C4'); el.setBorders('thickOutside', '#0000FF'); },
    (el) => { sel(el, 'B2:B4'); el.setNumberFormat('percent'); },
    (el) => el.adjustDecimals(1),
    (el) => { sel(el, 'C2:C3'); el.setAlignment({ horizontal: 'center', wrapText: true }); },
    (el) => { sel(el, 'B:B'); el.setFormat({ fill: '#DDEBF7' }); },
    (el) => { sel(el, '2:3'); el.setFont({ bold: true }); },
    (el) => el.undo(), (el) => el.redo(),
  ]),
  S('merge-fill-clip', 'x1/0020', (t) => [
    (el) => { sel(el, 'B2:C3'); el.merge('center'); },
    (el) => { sel(el, 'D2:F4'); el.merge('across'); },
    (el) => { sel(el, 'D2'); el.unmerge(); },
    (el) => { sel(el, 'A1'); el.setActiveCellText(t.sum); },
    (el) => { sel(el, 'A1:A5'); el.fill('down'); },
    (el) => { sel(el, 'A1:B2'); el.copy(); sel(el, 'D6'); el.paste(); },
    (el) => { sel(el, 'A9'); el.paste(`1\t${t.text}\r\n${t.date}\t${t.sum}\r\n`); },
    (el) => { sel(el, 'A1:C3'); el.clear('all'); },
    (el) => el.undo(), (el) => el.undo(), (el) => el.redo(),
  ]),
  S('find-view-size', 'x1/0005', (t) => [
    (el) => { sel(el, 'B2'); el.setActiveCellText(t.text); },
    (el) => { sel(el, 'A1'); el.find(t.find); },
    (el) => el.replaceAll(t.find, 'cao'),
    (el) => el.freezePanes(1, 1),
    (el) => { el.showGridlines = false; },
    (el) => { sel(el, 'B:C'); el.setColumnWidth(20); },
    (el) => { sel(el, '2:3'); el.setRowHeight(30); },
    (el) => { sel(el, '4:5'); el.setHidden('rows', true); },
    (el) => el.undo(), (el) => el.undo(), (el) => el.redo(),
  ]),
  S('sheets-autosum', 'samples/demo.xlsx', (t) => [
    (el) => { sel(el, 'A1:C4'); el.autoSum('SUM'); },
    (el) => { sel(el, 'A1'); el.setActiveCellText(t.num); },
    (el) => el.addSheet('Resumo'),
    (el) => { sel(el, 'A1'); el.setActiveCellText(t.pct); },
    (el) => el.recalculate(),
    (el) => el.undo(),
  ]),
];

/** Workbooks only read (the read facets after a few selections): comments, links, merges, validations, drawings, chart sheets, RTL. */
// (x1 workbooks with RAND/NOW are left out: the open-recalc draws differ by design — the TS's Math.random, C4b's seeded generator)
const READ_ONLY = ['samples/showcase.xlsx', 'samples/merge-smoke.xlsx', 'samples/gaps-smoke.xlsx', 'samples/smoke.xlsx', 'x1/0001', 'x1/0012', 'x1/0015', 'x1/0016', 'x1/0023',
  'dr1/0000', 'dr1/0001', 'dr1/0003', 'dr1/0005', 'dr1/0007', 'dr1/0009', 'dr1/0011', 'dr1/0013', 'dr1/0015'];
const READ_SELECTIONS = ['A1', 'B2:D5', 'C:C', '2:3', 'A1:XFD1048576', 'E7'];
/**
 * Declared differences (record uo-xlsx.md "Sheet without the TS mirror (as built)"):
 * S1-D1 — a row whose auto-fit depends on a value the open-recalc computes (`x1-0015` Plan3 row 8: a wrapped `CONCATENATE` without a
 * cached value): the Rust session and viewer fit the rows again once the shell measured (after the recalculation, as Excel shows the
 * row); the TS fits before its recalculation and never again, so its row keeps one line. Only the geometry facets of that sheet.
 */
const DECLARED = [{ key: /^read\/x1\/0015\/[^ ]+ sheet2 /, facets: ['edges', 'used'], id: 'S1-D1' }];

// ---------------------------------------------------------------- run
const FIXED = Date.UTC(2025, 0, 15, 12, 0, 0);
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...x) { if (x.length === 0) super(FIXED); else super(...x); } static now() { return FIXED; } };
const b = bundleElements(out);
const { dom, ts: tsMod, rs: rsMod } = await loadElements(b);
const wasm = new Uint8Array(readFileSync(wasmPath));
// the editor module is also the calc module of the viewer path (SH3)
rsMod.UniversalSheetElement.configureEngine({ wasm, calcWasm: wasm });
rsMod.UniversalSheetElement.configureEditor({ wasm, rules: 'ts-strict' });

const settle = async (el) => {
  for (let i = 0; i < 400 && !(el.rustEditor && el.views?.length); i++) await new Promise((r) => setTimeout(r, 5));
  if (!el.rustEditor) throw new Error('the Rust editor did not open');
};

async function make(engine, bytes, lang) {
  const mod = engine === 'rust' ? rsMod : tsMod;
  const el = new mod.UniversalSheetElement();
  el.setAttribute('formula-locale', lang);
  if (engine === 'rust') el.setAttribute('engine', 'rust');
  dom.document.body.appendChild(el);
  if (engine === 'rust') { quiet(() => el.loadXlsx(bytes)); await settle(el); } else guard.pause(() => quiet(() => el.loadXlsx(bytes)));
  return el;
}

const sortKeys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])) : o);
const viewFacts = (el) => {
  const v = el.views[el.sheetIndex];
  if (!v) return 'none';
  return JSON.stringify({
    merges: [...v.merges.entries()].sort(),
    comments: [...v.commentAt.entries()].map(([k, c]) => [k, c.author ?? null, c.text]).sort(),
    links: [...v.hyperlinkAt.entries()].map(([k, h]) => [k, h.target ?? null, h.location ?? null]).sort(),
    lists: v.listValRanges,
    frozen: [v.frozenCols, v.frozenRows],
    grid: v.showGridLines,
    extent: [v.maxCol, v.maxRow],
    chart: !!v.worksheet.chartsheet,
  });
};
/** The read facets (S1): what the public API and the view facts return; the order is the report's. */
const READS = {
  format: (el) => JSON.stringify(sortKeys(el.getCellFormat())),
  props: (el) => JSON.stringify(sortKeys(el.getProperties())),
  stats: (el) => JSON.stringify(sortKeys(el.selectionStats())),
  fmtstat: (el) => [1234.5, -0.25, 45000, 0].map((n) => el.formatStat(n)).join('|'),
  bar: (el) => `${JSON.stringify(el.activeCellBarText())}|${el.activeCellEditText}`,
  sizes: (el) => [el.columnWidth(), el.rowHeightPt(), el.columnWidth(1), el.columnWidth(3), el.rowHeightPt(1), el.rowHeightPt(4)].join('|'),
  panes: (el) => JSON.stringify([el.frozenPanes, el.showGridlines]),
  mergeLoss: (el) => String(el.mergeLosesData()),
  used: (el) => JSON.stringify(el.getUsedRangeRect()),
  clip: (el) => String(el.hasClipboard),
  font: (el) => el.defaultFontName,
  fns: (el) => { const n = el.getFunctionNames(); return `${n.length}:${n.slice(0, 4).join(',')}:${n.slice(-3).join(',')}`; },
  locale: (el) => `${el.formulaLocale}|${el.getZoom()}|${el.activeSheet}`,
  labels: (el) => `${el.undoLabel}|${el.redoLabel}`,
  edges: (el) => JSON.stringify(el.debugGridEdges(el.activeSheet, 20, 25)),
  camera: (el) => JSON.stringify(el.renderRegionToCanvas(el.activeSheet, dom.document.createElement('canvas'), 4, 5)),
  facts: viewFacts,
};
const BASE = {
  sel: (el) => JSON.stringify(el.getSelection()),
  undo: (el) => `${el.canUndo()}/${el.canRedo()}/${el.isDirty()}`,
  sheets: (el) => el.getSheetNames().join('|'),
  // per cell (the order is the model's: compared as a set)
  displays: (el) => JSON.stringify(el.debugCellDisplays().map((d) => `${d.ref}	${d.display}`).sort()),
};

const totals = { scripts: 0, steps: 0, compared: 0, equal: 0, fallbacks: 0, reads: 0, readsEqual: 0, nav: 0, navEqual: 0, mismatches: [], declared: new Map() };
const readTotals = new Map();
/** Compares `facets` on both elements; the Rust side runs with the guard on. */
function compare(key, facets, ts, rs, count) {
  for (const [name, f] of Object.entries(facets)) {
    const [a] = guard.pause(() => quiet(() => { try { return f(ts); } catch (e) { return `throws ${e?.message ?? e}`; } }));
    // the frozen TS painter needs a browser canvas for some regions (Path2D): nothing to compare then
    if (name === 'camera' && String(a).startsWith('throws')) continue;
    const [z] = quiet(() => { try { return f(rs); } catch (e) { return `throws ${e?.message ?? e}`; } });
    const declared = a !== z && DECLARED.find((d) => d.key.test(`${key} `) && d.facets.includes(name));
    count(name, a === z);
    if (declared) totals.declared.set(declared.id, (totals.declared.get(declared.id) ?? 0) + 1);
    else if (a !== z) totals.mismatches.push(`${key} ${name}: ${diffAt(String(a), String(z))}`);
  }
}
const countBase = (_n, ok) => { totals.compared++; if (ok) totals.equal++; };
const countRead = (n, ok) => {
  totals.reads++;
  if (ok) totals.readsEqual++;
  const r = readTotals.get(n) ?? [0, 0];
  r[0]++; if (ok) r[1]++;
  readTotals.set(n, r);
};

guard.start();
for (const sc of scripts) {
  for (const lang of ['pt-BR', 'en-US']) {
    const key = `${sc.id}/${sc.wb}/${lang}`;
    if (only && !key.includes(only)) continue;
    totals.scripts++;
    const bytes = readWb(sc.wb);
    const ts = await make('ts', bytes, lang);
    const rs = await make('rust', bytes, lang);
    compare(`${key} open`, READS, ts, rs, countRead);
    const steps = sc.steps(T[lang]);
    for (let k = 0; k < steps.length; k++) {
      totals.steps++;
      guard.pause(() => quiet(() => steps[k](ts)));
      const [, warns] = quiet(() => steps[k](rs));
      if (!rs.rustEditor || warns.some((w) => w.includes('volta ao TS'))) { totals.fallbacks++; totals.mismatches.push(`${key} e${k}: fell back to TS (${warns.join(' | ').slice(0, 200)})`); break; }
      compare(`${key} e${k}`, BASE, ts, rs, countBase);
      compare(`${key} e${k}`, READS, ts, rs, countRead);
      const pa = parts(guard.pause(() => quiet(() => ts.saveXlsx()))[0]), pz = parts(quiet(() => rs.saveXlsx())[0]);
      totals.compared++;
      const names = [...new Set([...pa.keys(), ...pz.keys()])];
      const diff = names.filter((n) => !pa.has(n) || !pz.has(n) || !pa.get(n).equals(pz.get(n)));
      if (diff.length === 0 && [...pa.keys()].join() === [...pz.keys()].join()) totals.equal++;
      else {
        const n0 = diff[0];
        totals.mismatches.push(`${key} e${k} save: parts differ ${diff.join(' ')}; ${n0} ${diffAt((pa.get(n0) ?? Buffer.alloc(0)).toString('utf8'), (pz.get(n0) ?? Buffer.alloc(0)).toString('utf8'), 80)}`);
      }
    }
    ts.remove(); rs.remove();
  }
}

// ---------------------------------------------------------------- read-only pass and keyboard pass
const key = (k, o = {}) => ({ key: k, code: k === ' ' ? 'Space' : k, ctrlKey: !!o.ctrl, metaKey: false, shiftKey: !!o.shift, altKey: false, preventDefault() {}, stopPropagation() {} });
const NAV = [
  key('End', { ctrl: true }), key('Home', { ctrl: true }), key('ArrowRight', { ctrl: true }), key('ArrowDown', { ctrl: true }),
  key('ArrowDown', { ctrl: true }), key('ArrowLeft', { ctrl: true }), key('ArrowUp', { ctrl: true }), key('ArrowDown', { ctrl: true, shift: true }),
  key('ArrowRight', { shift: true }), key('ArrowRight'), key('Tab'), key('PageDown'), key('End'), key('ArrowLeft', { ctrl: true }), key('Home'),
];
for (const wb of READ_ONLY) {
  for (const lang of ['pt-BR', 'en-US']) {
    const k0 = `read/${wb}/${lang}`;
    if (only && !k0.includes(only)) continue;
    let bytes;
    try { bytes = readWb(wb); } catch { continue; }
    const ts = await make('ts', bytes, lang);
    const rs = await make('rust', bytes, lang);
    const sheets = guard.pause(() => ts.getSheetNames().length);
    for (let s = 0; s < Math.min(sheets, 3); s++) {
      guard.pause(() => quiet(() => ts.selectSheet(s)));
      quiet(() => rs.selectSheet(s));
      compare(`${k0} sheet${s}`, BASE, ts, rs, countBase);
      for (const r of READ_SELECTIONS) {
        guard.pause(() => quiet(() => ts.selectRange(r)));
        quiet(() => rs.selectRange(r));
        compare(`${k0} sheet${s} ${r}`, READS, ts, rs, countRead);
      }
      guard.pause(() => quiet(() => ts.selectRange('B2')));
      quiet(() => rs.selectRange('B2'));
      for (let i = 0; i < NAV.length; i++) {
        guard.pause(() => quiet(() => ts.onKeyDown(NAV[i])));
        quiet(() => rs.onKeyDown(NAV[i]));
        const [a] = guard.pause(() => quiet(() => JSON.stringify(ts.getSelection())));
        const [z] = quiet(() => JSON.stringify(rs.getSelection()));
        totals.nav++;
        if (a === z) totals.navEqual++; else totals.mismatches.push(`${k0} sheet${s} nav ${i} ${NAV[i].key}${NAV[i].ctrlKey ? '+ctrl' : ''}${NAV[i].shiftKey ? '+shift' : ''}: ts ${a} | rust ${z}`);
      }
    }
    ts.remove(); rs.remove();
  }
}
guard.stop();
const used = guard.report();

let guardLive = null;
// the fall back: a command of the module fails -> the TS engine edits from the Rust session's last state (the TS runs: not guarded)
if (!only) {
  const el = await make('rust', readWb('x1/0017'), 'en-US');
  quiet(() => { sel(el, 'A1'); el.setActiveCellText('rust-before'); });
  el.rustEditor.cmd = () => { throw new Error('injected failure'); };
  // the guard is live: the TS engine that takes over IS seen by the counting shims
  guard.start();
  const [res, warns] = quiet(() => { sel(el, 'B1'); return el.setActiveCellText('ts-after'); });
  guard.stop();
  guardLive = guard.report().length > 0;
  const saved = parts(quiet(() => el.saveXlsx())[0]);
  const sheet1 = [...saved].filter(([n]) => n.startsWith('xl/worksheets/')).map(([, d]) => d.toString('utf8')).join('');
  const ok = res.ok && el.rustEditor === null && warns.some((w) => w.includes('volta ao TS')) && sheet1.includes('rust-before') && sheet1.includes('ts-after');
  totals.compared++;
  if (ok) totals.equal++; else totals.mismatches.push(`fall back: ok=${res.ok} editor=${el.rustEditor} rust edit kept=${sheet1.includes('rust-before')} ts edit=${sheet1.includes('ts-after')}`);
  if (!guardLive) totals.mismatches.push('guard self-check: the TS fall back used no engine export through the shims (the guard is not live)');
  el.remove();
}
console.log(`sheet editor element (TS side: ${process.env.UO_TS_ROOT ?? 'clickcompliance-docx'}): ${totals.scripts} scripts, ${totals.steps} steps, ${totals.compared} facets compared, ${totals.equal} equal, ${totals.fallbacks} fall-backs`);
console.log(`  read facets (S1): ${totals.reads} compared, ${totals.readsEqual} equal over ${READ_ONLY.length} read-only workbooks + the scripts; ${[...readTotals].map(([n, [c, e]]) => `${n} ${e}/${c}`).join(', ')}`);
console.log(`  keyboard: ${totals.nav} moves, ${totals.navEqual} equal; declared: ${[...totals.declared].map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`);
console.log(`  guard: ${guardLive === null ? '' : guardLive ? '(live: the fall back is seen) ' : '(NOT live) '}${used.length === 0 ? 'no engine package (sheet-core, sheet-calc, slides-core, charts, drawingml) used by engine="rust"' : `ENGINE USED: ${used.slice(0, 20).map(([k, n]) => `${k}×${n}`).join(', ')}`}`);
for (const m of totals.mismatches.slice(0, 60)) console.log(`  ${m}`);

// ---------------------------------------------------------------- Excel's rules (the product default): Excel's answers only
// What Excel 365 did (tests/oracle/excel-m3/results: wild.jsonl, cycles.jsonl, multi.jsonl) on an empty book with iteration
// on (1 sweep): Find/Replace wildcards and case table, a circular cell recalculated by every calculation, one calculation per
// multi-cell operation.
const excel = { checks: 0, ok: 0, fails: [] };
if (!only || 'excel-rules'.includes(only)) {
  rsMod.UniversalSheetElement.configureEditor({ wasm, rules: 'excel' });
  const el = await make('rust', new Uint8Array(readFileSync(join(core, 'crates/uo-xlsx/tests/oracle/excel-m3/in/cy-iter1.xlsx'))), 'pt-BR');
  const check = (name, got, want) => {
    excel.checks++;
    if (JSON.stringify(got) === JSON.stringify(want)) excel.ok++;
    else excel.fails.push(`${name}: got ${JSON.stringify(got)}, Excel ${JSON.stringify(want)}`);
  };
  const shown = (ref) => quiet(() => el.debugCellDisplays())[0].find((d) => d.ref === ref)?.display ?? null;
  const texts = ['abcabc', 'a*c', 'banana', 'İstanbul', 'x\u{10400}y'];
  for (let i = 0; i < texts.length; i++) quiet(() => { sel(el, `A${i + 1}`); el.setActiveCellText(texts[i]); });
  check('replace a*c (lazy star)', [quiet(() => el.replaceAll('a*c', '{}'))[0], shown('A1'), shown('A2'), shown('A3')], [2, '{}{}', '{}', 'banana']);
  quiet(() => el.undo());
  check('replace ~* (escaped star)', [quiet(() => el.replaceAll('~*', '#'))[0], shown('A2')], [1, 'a#c']);
  quiet(() => el.undo());
  check('replace a* (a trailing star runs to the end)', [quiet(() => el.replaceAll('a*', '{}'))[0], shown('A3')], [4, 'b{}']);
  quiet(() => el.undo());
  check('whole x??y (? = one UTF-16 unit)', [quiet(() => el.replaceAll('x?y', 'no', { wholeCell: true }))[0], quiet(() => el.replaceAll('x??y', 'ok', { wholeCell: true }))[0], shown('A5')], [0, 1, 'ok']);
  quiet(() => el.undo());
  check('a lone ~ finds nothing', quiet(() => el.replaceAll('~', '{}'))[0], 0);
  quiet(() => sel(el, 'A1'));
  check('case table: i + combining dot is not İ', quiet(() => el.find('i̇'))[0], null);
  check('case table: ISTANBUL is not İstanbul', quiet(() => el.find('ISTANBUL'))[0], null);
  check('case table: İSTANBUL', quiet(() => el.find('İSTANBUL'))[0]?.ref ?? null, 'A4');
  // B1 =B1+1 with one sweep: +1 per calculation, also when nothing it reads changed
  quiet(() => { sel(el, 'B1'); el.setActiveCellText('=B1+1'); });
  check('cycle entered', shown('B1'), '1');
  quiet(() => { sel(el, 'C1'); el.setActiveCellText('5'); });
  check('cycle after an edit elsewhere', shown('B1'), '2');
  quiet(() => el.recalculate());
  check('cycle after recalculate', shown('B1'), '3');
  quiet(() => { sel(el, 'D1'); el.paste('7\r\n'.repeat(10)); });
  check('cycle after a 10-cell paste (one calculation)', shown('B1'), '4');
  if (!el.rustEditor) excel.fails.push('the Excel-rules element fell back to TS');
  el.remove();
  console.log(`sheet editor element, Excel rules: ${excel.checks} checks, ${excel.ok} as Excel`);
  for (const m of excel.fails) console.log(`  ${m}`);
}
void quietAsync;
process.exitCode = totals.mismatches.length || excel.fails.length || used.length ? 1 : 0;
