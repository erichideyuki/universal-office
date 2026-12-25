// The Sheet EDITOR exports (frontier C5b, src/sheet_edit.rs, js/sheet-editor.mjs) at their JS boundary, on the editor module
// (`sheet` + `sheet-edit`, with `count`): every operation family through the command line, the state the shell reads, the
// viewport after an edit (decoded with the generated codec), the save (reopened by the module and by the viewer exports of the
// same instance), refusals and junk, and M4 (10,000 editors through free() and through the FinalizationRegistry, live bytes
// back) plus a soak of edits with undo/redo (live bytes flat after the history fills).
//
//   cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit,count --target wasm32-unknown-unknown --profile wasm
//   UO_WASM_PATH=<that .wasm> [UO_SHEET_EDIT_SOAK=10000] node --expose-gc --test crates/uo-wasm/tests/sheet_edit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindSheet } from '../js/sheet.mjs';
import { bindSheetEditor, hasSheetEditorExports, SheetEditError } from '../js/sheet-editor.mjs';
import { decodeSlidesList, newTables } from '../js/gen/slides.ts';

const here = dirname(fileURLToPath(import.meta.url));
const wasmPath = process.env.UO_WASM_PATH ?? join(here, '../../../target/c5b-wasm/uo-sheet-editor-count.wasm');
const { instance } = await WebAssembly.instantiate(readFileSync(wasmPath), {});
const w = instance.exports;
const ue = bindSheetEditor(w);
const uo = bindSheet(w);
const SOAK = Number(process.env.UO_SHEET_EDIT_SOAK ?? 10_000);
const SAMPLES = join(here, '../../../../sheet/samples');
const X1 = join(here, '../../uo-xlsx/tests/captures/workbooks/x1');
const sample = (n) => new Uint8Array(readFileSync(join(SAMPLES, n)));
const x1 = (i) => new Uint8Array(readFileSync(join(X1, `x1-${String(i).padStart(4, '0')}.xlsx`)));
const measurer = { advance: (_f, cp) => (cp > 0xffff ? 12 : 6), width: (_f, t) => 6 * t.length, box: () => [9, 3] };
const gc = () => { if (globalThis.gc) { globalThis.gc(); globalThis.gc(); } };

test('the module has the editor exports and the viewer exports', () => {
  assert.ok(hasSheetEditorExports(w));
  assert.equal(typeof w.uo_sheet_open, 'function');
});

test('entry, formulas, the bar, undo/redo (pt-BR)', () => {
  const ed = ue.open(x1(0), { locale: 'pt-BR' });
  ed.cmd('select', 'A1');
  let r = ed.cmd('enter', '1,5');
  assert.deepEqual(r.result, { ok: true, views: [0], grew: false });
  assert.equal(r.state.bar.edit, '1,5');
  assert.equal(r.state.canUndo, true);
  assert.equal(r.state.undoLabel, 'typing');
  ed.cmd('select', 'D1');
  r = ed.cmd('enter', '=SOMA(A1:A5)*2');
  assert.equal(r.state.bar.formula, '=SOMA(A1:A5)*2');
  r = ed.cmd('enter', '=SOMA(');
  assert.equal(r.result.ok, false);
  assert.match(r.result.message, /argumentos/);
  ed.cmd('select', 'E1');
  ed.cmd('enter', '=SEQUÊNCIA(3;2)');
  r = ed.cmd('bar_text', 6, 3);
  assert.equal(r.result.ghost, true);
  r = ed.cmd('undo');
  assert.equal(r.result, true);
  assert.equal(r.state.canRedo, true);
  r = ed.cmd('redo');
  assert.equal(r.result, true);
  assert.equal(ed.state().dirty, true);
  ed.free();
});

test('the undo history caps of the open options (SH5)', () => {
  const undos = (opts, edits) => {
    const ed = ue.open(new Uint8Array(), { locale: 'en-US', ...opts });
    for (let i = 1; i <= edits; i++) { ed.cmd('select', `A${i}`); ed.cmd('enter', String(i)); }
    let n = 0;
    while (ed.cmd('undo').result === true) n++;
    ed.free();
    return n;
  };
  assert.equal(undos({}, 5), 5);
  assert.equal(undos({}, 120), 100);
  assert.equal(undos({ historyMaxSteps: 3 }, 5), 3);
  // a byte cap under one step keeps only the newest; 0 is the default
  assert.equal(undos({ historyMaxBytes: 1 }, 5), 1);
  assert.equal(undos({ historyMaxSteps: 0, historyMaxBytes: 0 }, 5), 5);
});

test('every operation family through the command line', () => {
  const ed = ue.open(sample('showcase.xlsx'), { locale: 'en-US' });
  const run = (op, ...a) => ed.cmd(op, ...a);
  run('select', 'B2:C4');
  run('font', 'bold=1', 'size=14', 'color=#C00000');
  run('fill', 'fill=#FFFF00');
  run('border', 'thickOutside', '#0000FF');
  run('format', 'bold=1', 'fill=#C6EFCE', 'h=center', 'border.bottom=thin:#000000');
  run('numfmt', 'kind:percent');
  run('numfmt', 'code:#,##0.000');
  run('decimals', '+1');
  run('align', 'h=left', 'indent=2', 'v=top', 'wrap=1');
  run('select', 'B:B');
  run('fill', 'fill=#DDEBF7');
  run('select', 'B2:C3');
  assert.equal(typeof run('merge_loses_data').result, 'boolean');
  run('merge', 'center');
  run('select', 'A6');
  run('unmerge');
  run('select', 'A1');
  run('enter', '=SUM(A2:A5)');
  run('select', 'A1:A5');
  run('fill_down');
  run('select', 'A1:D2');
  run('fill_right');
  run('select', 'A1:B2');
  const text = run('copy').result;
  assert.equal(typeof text, 'string');
  run('select', 'D6');
  run('paste', '0');
  run('select', 'H2');
  run('paste', '1');
  run('select', 'A9');
  run('paste', '0', '1\tabc\r\n2\t=A9*2\r\n');
  run('select', 'A1:C3');
  run('clear', 'formats');
  run('select', 'B2');
  run('enter', 'texto ção');
  assert.deepEqual(run('find', 'ção', 'a').result, { sheet: 0, ref: 'B2' });
  assert.equal(run('replace_all', 'ção', 'cao', '').result, 1);
  assert.deepEqual(run('freeze', '1', '1').result, { cols: 1, rows: 1 });
  assert.equal(run('gridlines', '0').result, false);
  run('select', 'B:C');
  run('col_width', '20');
  assert.equal(run('column_width', '2').result, 20);
  run('select', '2:3');
  run('row_height', '30');
  assert.equal(run('row_height_pt', '2').result, 30);
  run('autofit_rows');
  run('select', '4:5');
  run('hide', 'rows');
  run('select', '3:6');
  run('unhide', 'rows');
  run('resize_drag', 'col', '2', '100');
  run('select', 'A1:C4');
  assert.equal(run('autosum', 'SUM').result, true);
  run('select', 'A20');
  const t = run('autosum', 'SUM').result;
  assert.equal(typeof t, 'string');
  assert.equal(run('state').state.editing.text, t);
  run('commit');
  run('insert_function', 'SUM');
  run('editor_text', '=SUM(A1:A3)');
  assert.equal(run('commit').result, true);
  assert.ok(run('function_names').result.length > 400);
  run('recalc');
  const before = run('state').state.sheets.length;
  assert.equal(run('add_sheet', 'Resumo').result, 'Resumo');
  const st = run('state').state;
  assert.equal(st.sheets.length, before + 1);
  assert.equal(st.sheet, before);
  for (let i = 0; i < 5; i++) run('undo');
  for (let i = 0; i < 5; i++) run('redo');
  // the save reopens in a new editor and in the viewer of the same instance
  const bytes = ed.save();
  const again = ue.open(bytes, { locale: 'en-US' });
  assert.deepEqual(again.state().sheets, st.sheets);
  again.free();
  const book = uo.open(bytes);
  assert.ok(book.sheets().some((s) => s.name === 'Resumo'));
  book.free();
  run('new_workbook');
  assert.deepEqual(run('state').state.sheets, ['Sheet1']);
  ed.free();
});

test('the viewport shows the edit', () => {
  const ed = ue.open(sample('showcase.xlsx'), { locale: 'en-US' });
  const q = { sheet: 0, width: 800, height: 500, dpr: 1, scrollX: 0, scrollY: 0, zoom: 1, selection: [1, 1, 1, 1, 1, 1] };
  const tables = newTables();
  const before = decodeSlidesList(ed.viewport(q, measurer), tables);
  ed.cmd('select', 'A1');
  ed.cmd('enter', 'Zebra-Uniq-77');
  const tables2 = newTables();
  const after = decodeSlidesList(ed.viewport(q, measurer), tables2);
  // the texts of the frame: glyph runs carry their text; a plain cell text (CellText, C4b) carries its UTF-16 units at the
  // head of its span of the advances stream (the painter's cursor, paint-slides.ts)
  const textOf = (list) => {
    const out = [];
    let cur = 0;
    for (const i of list.items) {
      if (i.op === 'glyphRun') {
        out.push(list.texts.slice(i.text.start, i.text.start + i.text.len));
        cur = i.advances.start + i.advances.len;
      } else if (i.op === 'cellText') {
        let t = '';
        for (let k = 0; k < i.units; k++) t += String.fromCharCode(list.advances[cur + k]);
        out.push(t);
        cur += i.len;
      }
    }
    return out.join('|');
  };
  assert.ok(!textOf(before).includes('Zebra-Uniq-77'));
  assert.ok(textOf(after).includes('Zebra-Uniq-77'), 'the frame after the edit has the new text');
  assert.ok(ed.extent(0, measurer).width > 0);
  ed.free();
});

test('insert and delete rows, columns and cells: formulas follow, refusals change nothing, undo', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'en-US' });
  const at = (ref) => { ed.cmd('select', ref); return ed.cmd('bar_text').result.edit; };
  for (const [ref, v] of [['A1', '1'], ['A2', '2'], ['A3', '3'], ['B1', '=SUM(A1:A3)'], ['C1', '=A3*2']]) { ed.cmd('select', ref); ed.cmd('enter', v); }
  ed.cmd('select', '2:2');
  let r = ed.cmd('insert_lines', 'rows');
  assert.equal(r.result, 'ok');
  assert.equal(r.state.undoLabel, 'insertRows');
  assert.equal(at('B1'), '=SUM(A1:A4)');
  assert.equal(at('C1'), '=A4*2');
  assert.equal(at('A4'), '3');
  ed.cmd('select', 'A:A');
  r = ed.cmd('delete_lines', 'cols');
  assert.equal(r.result, 'ok');
  assert.equal(at('A1'), '=SUM(#REF!)');
  assert.equal(ed.cmd('undo').result, true);
  assert.equal(at('B1'), '=SUM(A1:A4)');
  ed.cmd('select', 'A2');
  assert.equal(ed.cmd('delete_cells', 'up').result, 'ok');
  assert.equal(at('B1'), '=SUM(A1:A3)');
  assert.equal(at('A3'), '3');
  ed.cmd('select', 'A1');
  assert.equal(ed.cmd('insert_cells', 'right').result, 'ok');
  // as Excel, a range that leaves the shifted band (A1:A3 across row 1 only) stays where it is
  assert.equal(at('C1'), '=SUM(A1:A3)');
  assert.equal(at('B1'), '1');
  // a cell shift through merged cells is refused and changes nothing
  ed.cmd('select', 'E5:F5');
  ed.cmd('merge', 'cells');
  ed.cmd('select', 'E1');
  const label = ed.state().undoLabel;
  r = ed.cmd('insert_cells', 'down');
  assert.equal(r.result, 'merge');
  assert.equal(r.state.undoLabel, label);
  ed.free();
});

test('sort, remove duplicates and the AutoFilter: Excel order, formulas move, hidden rows, refusals, undo', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'en-US' });
  const at = (ref) => { ed.cmd('select', ref); return ed.cmd('bar_text').result.edit; };
  for (const [ref, v] of [['A1', 'Name'], ['B1', 'Qty'], ['A2', 'pear'], ['B2', '3'], ['A3', 'Apple'], ['B3', '1'], ['A4', 'apple'], ['B4', '2'], ['C2', '=B2*10'], ['C3', '=B3*10'], ['C4', '=B4*10']]) { ed.cmd('select', ref); ed.cmd('enter', v); }
  ed.cmd('select', 'B3');
  assert.deepEqual(ed.cmd('current_region').result, { c1: 1, r1: 1, c2: 3, r2: 4, header: true });
  let r = ed.cmd('sort', '1', '1:a,2:d', '-');
  assert.equal(r.result, 'ok');
  assert.equal(r.state.undoLabel, 'sort');
  // case ignored, ties keep the second key (descending), the formulas follow their rows
  assert.equal(at('A2'), 'apple');
  assert.equal(at('C2'), '=B2*10');
  assert.equal(at('B2'), '2');
  assert.equal(at('A4'), 'pear');
  assert.equal(ed.cmd('undo').result, true);
  assert.equal(at('A2'), 'pear');
  r = ed.cmd('remove_duplicates', '1', '1', '1,1,3,4');
  assert.deepEqual(r.result, { removed: 1, remaining: 2 });
  assert.equal(at('A3'), 'Apple');
  assert.equal(at('A4'), '');
  ed.cmd('undo');
  ed.cmd('select', 'A1');
  assert.equal(ed.cmd('toggle_filter').result, 'on');
  assert.deepEqual(ed.cmd('filter_range').result, { c1: 1, r1: 1, c2: 3, r2: 4 });
  const items = ed.cmd('filter_items', '1').result;
  assert.deepEqual(items.values.map(([t]) => t), ['Apple', 'pear']);
  assert.equal(items.active, false);
  assert.equal(ed.cmd('set_filter', '1', '0', 'pear').result, 'ok');
  assert.equal(ed.cmd('filter_items', '1').result.active, true);
  assert.equal(ed.cmd('row_height_pt', '3').result, 0);
  assert.equal(items.truncated, false);
  // the long-list form: every value but the unticked ones stays shown
  assert.equal(ed.cmd('set_filter_except', '1', '1', 'apple').result, 'ok');
  assert.equal(ed.cmd('row_height_pt', '3').result, 0);
  assert.notEqual(ed.cmd('row_height_pt', '2').result, 0);
  assert.equal(ed.cmd('clear_filters').result, 'ok');
  assert.notEqual(ed.cmd('row_height_pt', '3').result, 0);
  assert.equal(ed.cmd('toggle_filter').result, 'off');
  assert.equal(ed.cmd('filter_range').result, null);
  // an empty sheet region is refused and changes nothing
  ed.cmd('select', 'K20');
  const label = ed.state().undoLabel;
  r = ed.cmd('sort', '0', '11:a', '-');
  assert.equal(r.result, 'empty');
  assert.equal(r.state.undoLabel, label);
  ed.free();
});

test('sheet tabs: rename rewrites formulas, hide, tab color, move and delete with #REF!', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'en-US' });
  const at = (ref) => { ed.cmd('select', ref); return ed.cmd('bar_text').result.edit; };
  assert.equal(ed.cmd('add_sheet', '').result, 'Sheet2');
  ed.cmd('select', 'A1'); ed.cmd('enter', '7');
  assert.equal(ed.cmd('select_sheet', '0').state.sheet, 0);
  ed.cmd('select', 'A1'); ed.cmd('enter', '=Sheet2!A1*2');
  let r = ed.cmd('rename_sheet', '1', 'Data 2026');
  assert.equal(r.result, 'ok');
  assert.deepEqual(r.state.sheets, ['Sheet1', 'Data 2026']);
  assert.equal(r.state.dirty, true);
  assert.equal(at('A1'), "='Data 2026'!A1*2");
  assert.equal(ed.cmd('rename_sheet', '1', 'sheet1').result, 'taken');
  assert.equal(ed.cmd('rename_sheet', '1', 'a/b').result, 'badName');
  r = ed.cmd('set_tab_color', '1', '#00B050');
  assert.deepEqual(r.state.tabColors, [null, '#00B050']);
  r = ed.cmd('set_sheet_hidden', '1', '1');
  assert.deepEqual(r.state.sheetStates, ['visible', 'hidden']);
  assert.equal(ed.cmd('set_sheet_hidden', '0', '1').result, 'lastVisible');
  ed.cmd('set_sheet_hidden', '1', '0');
  r = ed.cmd('move_sheet', '1', '0');
  assert.deepEqual(r.state.sheets, ['Data 2026', 'Sheet1']);
  assert.equal(r.state.sheet, 0);
  r = ed.cmd('delete_sheet', '0');
  assert.deepEqual(r.state.sheets, ['Sheet1']);
  assert.equal(at('A1'), '=#REF!*2');
  assert.equal(ed.cmd('delete_sheet', '0').result, 'lastVisible');
  ed.free();
});

test('AutoFill: the fill handle drag, Ctrl, the double click and a refusal', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'en-US' });
  const at = (ref) => { ed.cmd('select', ref); return ed.cmd('bar_text').result.edit; };
  ed.cmd('select', 'A1'); ed.cmd('enter', '1');
  ed.cmd('select', 'A2'); ed.cmd('enter', '3');
  ed.cmd('select', 'A1:A2');
  let r = ed.cmd('auto_fill', '1,1,1,4', '0');
  assert.equal(r.result, 'ok');
  assert.deepEqual(r.state.range, [1, 1, 1, 4]);
  assert.equal(at('A4'), '7');
  ed.cmd('select', 'B1'); ed.cmd('enter', 'Mon');
  ed.cmd('select', 'B1');
  assert.equal(ed.cmd('auto_fill', '2,1,2,2', '1').result, 'ok');
  assert.equal(at('B2'), 'Mon');
  ed.cmd('select', 'C1'); ed.cmd('enter', '=A1*2');
  ed.cmd('select', 'C1');
  r = ed.cmd('auto_fill_down');
  assert.equal(r.result, 'ok');
  // the column on the left (B, two rows) sets how far
  assert.deepEqual(r.state.range, [3, 1, 3, 2]);
  assert.equal(at('C2'), '=A2*2');
  ed.cmd('select', 'A4');
  assert.equal(ed.cmd('auto_fill_down').result, 'none');
  ed.cmd('select', 'A1');
  assert.equal(ed.cmd('auto_fill', '1,1,2,2', '0').result, 'shape');
  ed.free();
});

test('Border tab: edges in any style, the state, undo and bad pens', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'en-US' });
  ed.cmd('select', 'B2'); ed.cmd('enter', '1');
  ed.cmd('select', 'C3'); ed.cmd('enter', '1');
  ed.cmd('select', 'B2:C3');
  ed.cmd('border_edges', 'top=double:#FF0000', 'insideH=dotted:#00B050', 'diagUp=thin:#000000');
  let st = ed.cmd('border_state').result;
  assert.deepEqual(st.top, { style: 'double', color: '#FF0000' });
  assert.deepEqual(st.insideH, { style: 'dotted', color: '#00B050' });
  assert.deepEqual(st.diagUp, { style: 'thin', color: '#000000' });
  assert.equal(st.bottom, null);
  assert.equal(st.diagDown, null);
  assert.equal(st.multiRow, true);
  assert.equal(st.multiCol, true);
  ed.cmd('select', 'B2');
  ed.cmd('border_edges', 'top=none');
  ed.cmd('select', 'B2:C3');
  assert.equal(ed.cmd('border_state').result.top, 'mixed');
  ed.cmd('undo');
  assert.deepEqual(ed.cmd('border_state').result.top, { style: 'double', color: '#FF0000' });
  assert.throws(() => ed.cmd('border_edges', 'top=wavy:#000000'), SheetEditError);
  assert.throws(() => ed.cmd('border_edges', 'top=thin:red'), SheetEditError);
  assert.throws(() => ed.cmd('border_edges', 'middle=thin:#000000'), SheetEditError);
  ed.free();
});

test('data validation: the dialog state, a list dropdown, the entry check, refusals and undo', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  ed.cmd('select', 'A2:A4');
  assert.equal(ed.cmd('validation_state').result.rule, null);
  assert.equal(ed.cmd('set_validation', 'list', 'between', 'Sim;Não', '', '1101', 'warning', 'Resposta', 'Escolha', 'Ops', 'Só sim ou não').result, 'ok');
  ed.cmd('select', 'A3');
  const st = ed.cmd('validation_state').result;
  assert.deepEqual(st.rule, {
    kind: 'list', operator: 'between', source1: 'Sim;Não', source2: '', ignoreBlank: true, dropdown: true, showInput: false,
    promptTitle: 'Resposta', prompt: 'Escolha', showError: true, errorStyle: 'warning', errorTitle: 'Ops', error: 'Só sim ou não',
  });
  assert.equal(st.mixed, false);
  assert.deepEqual(ed.cmd('info', 0).result.lists, ['A2:A4']);
  assert.deepEqual(ed.cmd('validation_list', 1, 3).result, ['Sim', 'Não']);
  assert.equal(ed.cmd('validation_list', 2, 3).result, null);
  assert.equal(ed.cmd('validation_prompt', 1, 3).result, null);
  assert.equal(ed.cmd('check_entry', 'sim').result, null);
  assert.deepEqual(ed.cmd('check_entry', 'Talvez').result, { style: 'warning', title: 'Ops', message: 'Só sim ou não' });
  ed.cmd('select', 'B2');
  assert.equal(ed.cmd('set_validation', 'whole', 'between', '10', '1', '1001', 'stop', '', '', '', '').result, 'order');
  assert.equal(ed.cmd('set_validation', 'list', 'between', '1,5;2', '', '1101', 'stop', '', '', '', '').result, 'listComma');
  assert.equal(ed.cmd('set_validation', 'whole', 'greaterThan', '0', '', '1011', 'stop', 'Dica', 'Linha\tum', '', '').result, 'ok');
  assert.deepEqual(ed.cmd('validation_prompt', 2, 2).result, { title: 'Dica', text: 'Linha\tum' });
  assert.deepEqual(ed.cmd('check_entry', '-1').result, { style: 'stop', title: '', message: '' });
  assert.equal(ed.state().canUndo, true);
  ed.cmd('undo');
  assert.equal(ed.cmd('validation_state').result.rule, null);
  ed.cmd('select', 'A2:B2');
  assert.equal(ed.cmd('clear_validation').result, 'ok');
  ed.cmd('select', 'A3');
  assert.equal(ed.cmd('validation_state').result.rule.kind, 'list');
  assert.equal(ed.cmd('clear_validation').result, 'ok');
  assert.equal(ed.cmd('clear_validation').result, 'same');
  // the in-cell dropdown off: no arrow beside the cell (showDropDown="1")
  assert.equal(ed.cmd('set_validation', 'list', 'between', 'a;b', '', '1001', 'stop', '', '', '', '').result, 'ok');
  assert.deepEqual(ed.cmd('info', 0).result.lists, ['A4']);
  assert.equal(ed.cmd('validation_state').result.rule.dropdown, false);
  ed.free();
});

test('paste special, paste link and the format painter', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  const bar = (c, r) => { const b = ed.cmd('bar_text', c, r).result; return b.formula || b.edit; };
  ed.cmd('select', 'A1'); ed.cmd('enter', '2');
  ed.cmd('select', 'A2'); ed.cmd('enter', '=A1*3');
  assert.deepEqual(ed.cmd('clip_state').result, { has: false, cut: false, painter: false });
  assert.equal(ed.cmd('paste_special', 'all', 'none', '00').result, 'noClip');
  ed.cmd('select', 'A1:A2');
  ed.cmd('copy');
  assert.deepEqual(ed.cmd('clip_state').result, { has: true, cut: false, painter: false });
  ed.cmd('select', 'C1');
  assert.equal(ed.cmd('paste_special', 'all', 'none', '01').result, 'ok');
  assert.equal(bar(3, 1), '2');
  assert.equal(bar(4, 1), '=C1*3');
  ed.cmd('select', 'C3');
  assert.equal(ed.cmd('paste_special', 'values', 'add', '00').result, 'ok');
  assert.deepEqual([bar(3, 3), bar(3, 4)], ['2', '6']);
  assert.equal(ed.cmd('paste_link').result, 'ok');
  assert.equal(bar(3, 4), '=A2');
  ed.cmd('select', 'E1:E3');
  assert.equal(ed.cmd('paste_special', 'values', 'none', '00').result, 'size');
  assert.throws(() => ed.cmd('paste_special', 'everything', 'none', '00'), SheetEditError);
  ed.cmd('select', 'A1');
  ed.cmd('numfmt', 'code:0.00');
  assert.equal(ed.cmd('painter_pick').result, 'ok');
  assert.equal(ed.cmd('clip_state').result.painter, true);
  ed.cmd('select', 'C3:C4');
  assert.equal(ed.cmd('painter_apply').result, 'ok');
  ed.cmd('painter_clear');
  assert.equal(ed.cmd('painter_apply').result, 'noClip');
  ed.cmd('undo');
  ed.cmd('select', 'A1');
  ed.cmd('cut');
  assert.equal(ed.cmd('paste_special', 'all', 'none', '00').result, 'cut');
  ed.free();
});

test('page setup: the dialog state, a change, refusals and undo', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  const start = ed.cmd('page_setup').result;
  assert.equal(start.scale, 100);
  assert.equal(start.fit, null);
  assert.deepEqual(start.header, ['', '', '']);
  const r = ed.cmd('set_page_setup', '9', 'landscape', '100', '1,0', '', '000001011', '0.5,0.5,1,1,0.4,0.4', '', 'Orçamento', '', '', 'Página &P', '', 'A1:C10', '1:1', '');
  assert.equal(r.result, 'ok');
  const p = ed.cmd('page_setup').result;
  assert.equal(p.paper, 9);
  assert.equal(p.landscape, true);
  assert.deepEqual(p.fit, [1, 0]);
  assert.deepEqual(p.margins, [0.5, 0.5, 1, 1, 0.4, 0.4]);
  assert.equal(p.gridlines, true);
  assert.equal(p.headings, false);
  assert.equal(p.scaleWithDoc, true);
  assert.deepEqual(p.header, ['', 'Orçamento', '']);
  assert.equal(p.printArea, '$A$1:$C$10');
  assert.equal(p.titleRows, '$1:$1');
  assert.equal(ed.cmd('set_page_setup', '9', 'landscape', '5', '', '', '000000011', '', '', '', '', '', '', '', '', '', '').result, 'scale');
  assert.equal(ed.cmd('set_page_setup', '9', 'landscape', '100', '', '', '000000011', '', '', '', '', '', '', '', 'Plan2!A1', '', '').result, 'area');
  // a first page number that is no number, and a scale past 2^32 that would wrap back into 10..400
  assert.equal(ed.cmd('set_page_setup', '9', 'landscape', '100', '', '-3', '000000011', '', '', '', '', '', '', '', '', '', '').result, 'firstPage');
  assert.equal(ed.cmd('set_page_setup', '9', 'landscape', '4294967396', '', '', '000000011', '', '', '', '', '', '', '', '', '', '').result, 'scale');
  ed.cmd('undo');
  assert.deepEqual(ed.cmd('page_setup').result, start);
  ed.free();
});

test('defined names: the list, a new name in the formula language, a rename that formulas follow, refusals, delete and undo', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  const at = (ref) => { ed.cmd('select', ref); return ed.cmd('bar_text').result.edit; };
  assert.deepEqual(ed.cmd('defined_names').result, []);
  assert.equal(ed.cmd('set_name', '', '', 'Taxa', '', '=0,1').result, 'ok');
  assert.equal(ed.cmd('set_name', '', '', 'Faixa', '0', '=A1:A2').result, 'ok');
  assert.deepEqual(ed.cmd('defined_names').result, [
    { name: 'Taxa', scope: null, refersTo: '=0,1' },
    { name: 'Faixa', scope: 0, refersTo: '=Planilha1!A1:A2' },
  ]);
  ed.cmd('select', 'B1'); ed.cmd('enter', '=Taxa*100');
  assert.equal(ed.cmd('display', 2, 1).result, '10');
  // a rename rewrites the formulas that use the name
  assert.equal(ed.cmd('set_name', 'Taxa', '', 'Juros', '', '=0,2').result, 'ok');
  assert.equal(at('B1'), '=Juros*100');
  assert.equal(ed.cmd('display', 2, 1).result, '20');
  assert.equal(ed.cmd('set_name', 'Juros', '', 'Juros', '', '=0,2').result, 'same');
  assert.equal(ed.cmd('set_name', '', '', 'A1', '', '=1').result, 'name');
  assert.equal(ed.cmd('set_name', '', '', 'juros', '', '=1').result, 'taken');
  assert.equal(ed.cmd('set_name', '', '', 'Nova', '', '=SOMA(').result, 'formula');
  assert.equal(ed.cmd('set_name', 'Nada', '', 'Nada', '', '=1').result, 'missing');
  assert.equal(ed.cmd('set_name', '', 'x', 'Nova', '', '=1').result, 'noBook');
  // delete leaves #NOME? and undo brings the name back
  assert.equal(ed.cmd('delete_names', ':Juros', '0:Faixa').result, 'ok');
  assert.deepEqual(ed.cmd('defined_names').result, []);
  assert.equal(ed.cmd('display', 2, 1).result, '#NOME?');
  ed.cmd('undo');
  assert.equal(ed.cmd('defined_names').result.length, 2);
  assert.equal(ed.cmd('display', 2, 1).result, '20');
  ed.free();
});

test('hyperlinks: the state, an address with its text and tip, a place in the workbook, refusals, clear and undo', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  ed.cmd('select', 'B1');
  assert.deepEqual(ed.cmd('hyperlink_state').result, { has: false, target: null, location: null, tooltip: null, text: '' });
  assert.equal(ed.cmd('set_hyperlink', 'https://x.example/', '', 'Dica', '').result, 'ok');
  assert.deepEqual(ed.cmd('hyperlink_state').result,
    { has: true, target: 'https://x.example/', location: null, tooltip: 'Dica', text: 'https://x.example/' });
  assert.equal(ed.cmd('display', 2, 1).result, 'https://x.example/');
  // a place in the workbook, with the text given
  ed.cmd('select', 'C2');
  assert.equal(ed.cmd('set_hyperlink', '', 'Planilha1!A1', '', 'Ir').result, 'ok');
  assert.equal(ed.cmd('display', 3, 2).result, 'Ir');
  assert.equal(ed.cmd('hyperlink_state').result.location, 'Planilha1!A1');
  assert.equal(ed.cmd('set_hyperlink', '', '', '', '').result, 'address');
  assert.equal(ed.cmd('set_hyperlink', '', 'Nada!A1', '', '').result, 'location');
  // clear keeps the text, undo brings the link back
  assert.equal(ed.cmd('clear_hyperlinks').result, 'ok');
  assert.equal(ed.cmd('hyperlink_state').result.has, false);
  assert.equal(ed.cmd('display', 3, 2).result, 'Ir');
  assert.equal(ed.cmd('clear_hyperlinks').result, 'same');
  ed.cmd('undo');
  assert.equal(ed.cmd('hyperlink_state').result.location, 'Planilha1!A1');
  ed.free();
});

test('protect sheet: the state, a password, locked and unlocked cells, the refused edit, Hidden, unprotect', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  ed.cmd('set_cell', 1, 1, '5');
  ed.cmd('set_cell', 2, 1, '=A1*2');
  const off = ed.cmd('sheet_protection').result;
  assert.equal(off.on, false);
  assert.equal(off.allow.selectLockedCells, true);
  // C1 unlocked, B1 hidden
  ed.cmd('select', 'C1');
  ed.cmd('format', 'locked=0');
  assert.equal(ed.cmd('cell_format').result.locked, false);
  ed.cmd('select', 'B1');
  ed.cmd('format', 'hidden=1');
  assert.equal(ed.cmd('cell_format').result.hidden, true);
  // protect with a password, Format Cells allowed
  const bits = '111' + '0'.repeat(12);
  assert.equal(ed.cmd('protect_sheet', 'segredo', bits).result, 'ok');
  const on = ed.cmd('sheet_protection').result;
  assert.deepEqual([on.on, on.password, on.allow.formatCells, on.allow.formatColumns], [true, true, true, false]);
  const refused = (f) => assert.throws(f, (e) => e instanceof SheetEditError && e.detail === 'protected');
  assert.deepEqual([ed.cmd('can_edit', 1, 1).result, ed.cmd('can_edit', 3, 1).result], [false, true]);
  refused(() => ed.cmd('set_cell', 1, 1, '9'));
  refused(() => ed.cmd('begin_edit', 1, 1, 'empty'));
  refused(() => ed.cmd('col_width', 20));
  refused(() => ed.cmd('merge', 'center'));
  ed.cmd('select', 'B1');
  refused(() => ed.cmd('format', 'locked=0'));
  assert.equal(ed.cmd('bar_text', 2, 1).result.edit, '');
  ed.cmd('format', 'bold=1');
  ed.cmd('set_cell', 3, 1, '7');
  assert.equal(ed.cmd('display', 3, 1).result, '7');
  // Replace All counts only its matches: C1 (unlocked) changes, A1 (locked) refuses
  assert.equal(ed.cmd('replace_all', '7', '8', '').result, 1);
  refused(() => ed.cmd('replace_all', '5', '6', ''));
  // AutoSum on the unlocked C1 alone opens its formula; a transposed paste into locked cells is refused
  ed.cmd('select', 'C1');
  ed.cmd('autosum');
  ed.cmd('cancel');
  ed.cmd('select', 'D1:F1');
  ed.cmd('copy');
  ed.cmd('select', 'C1');
  refused(() => ed.cmd('paste_special', 'all', 'none', '01'));
  // the wrong password keeps it
  assert.equal(ed.cmd('unprotect_sheet', 'Segredo').result, 'password');
  assert.equal(ed.cmd('unprotect_sheet', 'segredo').result, 'ok');
  assert.equal(ed.cmd('can_edit', 1, 1).result, true);
  ed.cmd('set_cell', 1, 1, '9');
  assert.equal(ed.cmd('display', 1, 1).result, '9');
  ed.free();
});

test('blank workbook, refusals, junk and null handles', () => {
  const ed = ue.open(new Uint8Array(), { locale: 'pt-BR' });
  assert.deepEqual(ed.state().sheets, ['Planilha1']);
  assert.throws(() => ed.cmd('nope'), SheetEditError);
  assert.throws(() => ed.cmd('select', '!!!'), SheetEditError);
  assert.throws(() => ed.cmd('format', 'size'), SheetEditError);
  assert.throws(() => ed.cmd('numfmt', 'kind:nothing'), SheetEditError);
  assert.throws(() => ed.cmd('set_cell', 'x'), SheetEditError);
  ed.cmd('select', 'XFD1048576');
  assert.equal(ed.cmd('enter', '1').result.ok, true);
  ed.free();
  assert.throws(() => ed.cmd('state'), (e) => e.status === 11);
  assert.throws(() => ue.open(new Uint8Array([1, 2, 3, 4])), (e) => e.status === 3);
});

test(`M4: ${SOAK} editors created and dropped (free and finalizer), live bytes back`, async () => {
  const bytes = x1(5);
  // warm-up (lazily built static tables of the calc and the grid)
  for (let i = 0; i < 3; i++) { const e = ue.open(bytes); e.cmd('select', 'A1'); e.cmd('enter', '=1+1'); e.save(); e.free(); }
  gc();
  const base = ue.liveBytes();
  for (let i = 0; i < SOAK; i++) ue.open(bytes).free();
  assert.equal(ue.liveBytes(), base, 'explicit free');
  // the finalizer path: handles dropped without free()
  const n = Math.min(SOAK, 2000);
  for (let i = 0; i < n; i++) ue.open(bytes);
  for (let k = 0; k < 50 && ue.liveBytes() !== base; k++) { gc(); await new Promise((r) => setTimeout(r, 20)); }
  assert.equal(ue.liveBytes(), base, 'finalizer');
});

test('M2: 600 edits with undo/redo keep live bytes flat once the history is full', () => {
  const ed = ue.open(x1(0), { locale: 'en-US' });
  const samples = [];
  for (let i = 0; i < 600; i++) {
    ed.cmd('select', `B${(i % 20) + 2}`);
    ed.cmd('enter', String(i % 7));
    if (i % 10 === 9) { ed.cmd('undo'); ed.cmd('redo'); }
    if (i >= 300 && i % 50 === 0) samples.push(ue.liveBytes());
  }
  const spread = Math.max(...samples) - Math.min(...samples);
  assert.ok(spread <= 64 * 1024, `live bytes spread ${spread} after warm-up`);
  ed.free();
});

// ---------------------------------------------------------------- S1/S2: the reads of the element without its TS model
test('S1: the reads of the session (facts, format, display, stats, edges, Ctrl+arrows, parts, displays, camera)', () => {
  const ed = ue.open(sample('showcase.xlsx'), { locale: 'pt-BR' });
  const st = ed.settleFit(measurer);
  assert.equal(st.fit, false);
  const info = ed.cmd('info', 0).result;
  assert.ok(Array.isArray(info.names) && info.names.length >= 1);
  assert.equal(typeof info.gridlines, 'boolean');
  assert.equal(info.normal.length, 2);
  for (const k of ['merges', 'comments', 'links', 'lists']) assert.ok(Array.isArray(info[k]), k);
  assert.ok(Array.isArray(ed.cmd('names').result));
  ed.cmd('select', 'B2');
  const f = ed.cmd('cell_format').result;
  for (const k of ['bold', 'italic', 'underline', 'strike', 'fontName', 'fontSize', 'wrap', 'indent', 'rotation', 'numFmtCode', 'merged']) assert.ok(k in f, k);
  ed.cmd('align', 'rotate=90');
  assert.equal(ed.cmd('cell_format').result.rotation, 90);
  ed.cmd('align', 'rotate=0');
  assert.equal(ed.cmd('cell_format').result.rotation, 0);
  ed.cmd('select', 'A1');
  ed.cmd('enter', '1234,5');
  assert.equal(ed.cmd('display', 1, 1).result, '1234,5');
  ed.cmd('select', 'A1:B3');
  const s = ed.cmd('stats').result;
  assert.equal(s.cells, 6);
  assert.ok(s.count >= 1 && s.numericCount >= 1 && s.sum >= 1234.5);
  assert.equal(typeof ed.cmd('format_stat', 0.5).result, 'string');
  assert.deepEqual(ed.cmd('data_edge', 1, 1, 0, 1, 50, 100).result.length, 2);
  assert.equal(ed.cmd('last_cell').result.length, 2);
  assert.ok(ed.cmd('used').result === null || ed.cmd('used').result.length === 2);
  assert.ok(typeof ed.cmd('part', 'xl/workbook.xml').result === 'string');
  assert.equal(ed.cmd('part', 'no/such.xml').result, null);
  // the displays need the session's measurements: answered through the fit protocol
  const d = ed.query(measurer, 'displays').result;
  assert.ok(Array.isArray(d) && d.some(([ref, t]) => ref === 'A1' && t === '1234,5'));
  // the edges of the painting viewer (zoom 1 and 2: doubled), grown to 30 × 40
  const g1 = ed.edges(0, 1, 30, 40, 0, measurer, () => []);
  const g2 = ed.edges(0, 2, 0, 0, 0, measurer, () => []);
  assert.ok(g1.xs.length >= 32 && g1.ys.length >= 42);
  assert.equal(g2.xs[5], g1.xs[5] * 2);
  assert.equal(ed.edges(0, 1, 0, 0, 1, measurer, () => []).ys, null);
  // the live preview of a header drag moves the viewer's edges, nothing of the model
  ed.cmd('preview_size', 'col', 2, 200);
  const g3 = ed.edges(0, 1, 0, 0, 1, measurer, () => []);
  assert.equal(g3.xs[2] - g3.xs[1], 200);
  assert.equal(ed.state().canUndo, true);
  // the camera render
  const r = ed.region(0, 3, 4, measurer, () => []);
  assert.ok(r.w > 0 && r.h > 0 && r.bytes.length > 0);
  ed.free();
});

test('S2: the autofit measures through the shell (whole texts) and the row fit settles', () => {
  const ed = ue.open(x1(17), { locale: 'en-US' });
  ed.settleFit(measurer);
  ed.cmd('select', 'C2');
  ed.cmd('enter', 'a rather long text to autofit');
  const before = ed.cmd('column_width', 3).result;
  const needs = ed.cmd('autofit_needs', '3').result;
  assert.ok(needs.length >= 1 && needs.every((n) => n.length === 6));
  const given = ed.provideAutofit('3', (_f, t) => 7 * t.length);
  assert.equal(given, needs.length);
  assert.deepEqual(ed.cmd('autofit_needs', '3').result, []);
  ed.cmd('autofit_cols', '3');
  assert.ok(ed.cmd('column_width', 3).result > before);
  ed.free();
});

// ---------------------------------------------------------------- step 2 (record uo-xlsx.md "Sheet Rust-only (as built)")
test('step 2: the extents grown by debugGridEdges / renderRegionToCanvas survive a rebuild of the viewer and a sheet switch', () => {
  const ed = ue.open(sample('demo.xlsx'), { locale: 'pt-BR' });
  ed.settleFit(measurer);
  const base = ed.edges(0, 1, 0, 0, 0, measurer, () => []);
  const g = ed.edges(0, 1, base.xs.length + 40, base.ys.length + 300, 0, measurer, () => []);
  assert.equal(g.xs.length, base.xs.length + 42);
  assert.equal(g.ys.length, base.ys.length + 302);
  const r = ed.region(0, base.xs.length + 60, 4, measurer, () => []);
  assert.ok(r.w > 0);
  // a change of the model rebuilds the editor's viewer: the extents stay (as the TS view keeps maxCol/maxRow)
  ed.cmd('select', 'A1');
  ed.cmd('enter', '5');
  const after = ed.edges(0, 1, 0, 0, 0, measurer, () => []);
  assert.equal(after.xs.length, base.xs.length + 62);
  assert.equal(after.ys.length, base.ys.length + 302);
  // another sheet activated and back
  ed.cmd('add_sheet', 'Other');
  ed.edges(1, 1, 0, 0, 0, measurer, () => []);
  assert.equal(ed.edges(0, 1, 0, 0, 0, measurer, () => []).ys.length, base.ys.length + 302);
  ed.free();
});

test('step 2: the drag preview answers the size reads, survives a rebuild and ends with resize_drag', () => {
  const ed = ue.open(sample('demo.xlsx'), { locale: 'pt-BR' });
  ed.settleFit(measurer);
  ed.cmd('select', 'B2');
  const w0 = ed.cmd('column_width', 2).result;
  ed.cmd('preview_size', 'col', 2, 150);
  const previewed = ed.cmd('column_width', 2).result;
  assert.ok(previewed > w0, `${previewed} > ${w0}`);
  assert.equal(ed.state().canUndo, false, 'a preview is not an edit');
  // an edit during the drag rebuilds the viewer: the preview is drawn again
  ed.cmd('enter', '7');
  const g = ed.edges(0, 1, 0, 0, 1, measurer, () => []);
  assert.equal(g.xs[2] - g.xs[1], 150);
  assert.equal(ed.cmd('column_width', 2).result, previewed);
  ed.cmd('resize_drag', 'col', 2, 150);
  assert.equal(ed.cmd('column_width', 2).result, previewed);
  ed.cmd('undo');
  assert.equal(ed.cmd('column_width', 2).result, w0, 'undo of the drag: the preview is gone too');
  ed.free();
});

test('step 2: late fonts — reset_measures starts the tables over and the fit settles again', () => {
  const ed = ue.open(x1(17), { locale: 'en-US' });
  ed.settleFit(measurer);
  ed.cmd('select', 'C2');
  ed.cmd('enter', 'a rather long text that wraps over several lines in a narrow column');
  // a family without Excel's measured widths: the browser measures it (a web font that arrives later changes the widths)
  ed.cmd('font', 'name=Some Web Font');
  ed.settleFit(measurer, ed.cmd('align', 'wrap=1').state);
  const before = [1, 2, 3, 4].map((r) => ed.cmd('row_height_pt', r).result);
  const st = ed.cmd('reset_measures').state;
  assert.equal(st.fit, true, 'the session waits for the shell after the reset');
  const settled = ed.settleFit(measurer, st);
  assert.equal(settled.fit, false);
  assert.deepEqual([1, 2, 3, 4].map((r) => ed.cmd('row_height_pt', r).result), before);
  // a wider canvas (the font that arrived) fits the wrapped row again with the new widths
  const wide = { advance: (_f, cp) => (cp > 0xffff ? 24 : 12), width: (_f, t) => 12 * t.length, box: () => [9, 3] };
  ed.settleFit(wide, ed.cmd('reset_measures').state);
  assert.ok(ed.cmd('row_height_pt', 2).result > before[1], 'wider glyphs → more lines → a taller row');
  ed.free();
});

test('S2: the function catalogue of the shell equals the module (sheet/packages/sheet/src/function-names-data.ts)', async () => {
  const { functionNamesData } = await import('../js/sheet-gen-function-names.mjs');
  const committed = readFileSync(join(here, '../../../../sheet/packages/sheet/src/function-names-data.ts'), 'utf8');
  assert.equal(committed, functionNamesData(w), 'regenerate with node core/crates/uo-wasm/js/sheet-gen-function-names.mjs <editor wasm>');
});

test('S2: formatNumeric from the module (the sheet formatter, pt-BR)', () => {
  assert.equal(uo.formatNumeric(1234.5, '#,##0.00'), '1.234,50');
  assert.equal(uo.formatNumeric(0.25, '0%'), '25%');
  assert.equal(uo.formatNumeric(45000, 'dd/mm/yyyy'), '15/03/2023');
  assert.equal(uo.formatNumeric(1.5, 'General'), '1,5');
});
