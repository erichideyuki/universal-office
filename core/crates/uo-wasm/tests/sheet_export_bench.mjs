// The cost of exporting the LIVE editing session in the browser path (record uo-bindings.md "Sheet export in the browser (as built)"):
// `<universal-sheet engine="rust">` exports what `saveXlsx()` returns, which with the Rust editor is the session's surgical save
// (`uo-sheet-editor.wasm`), then hands those bytes to `uo-sheet-export.wasm` (the modules share no memory). This measures, on one
// workbook, the editor's save after an edit, the export of those bytes per format (a fresh export instance each, as the component
// does), and the same export of the file's own bytes (what a save-less path could at best cost).
//
//   node --expose-gc crates/uo-wasm/tests/sheet_export_bench.mjs [workbook] [runs]
//   UO_SHEET_EDITOR_WASM / UO_SHEET_EXPORT_WASM = the shipped builds (default core/target/sheet-export/{base-uo-sheet-editor,uo-sheet-export}.wasm)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindSheetEditor } from '../js/sheet-editor.mjs';
import { bindSheetExport } from '../js/sheet-export.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const core = join(here, '../../..');
const repo = join(core, '..');
const wb = process.argv[2] ?? join(repo, 'sheet/samples/giant-1m.xlsx');
const runs = Number(process.argv[3] ?? 3);
const editorWasm = new WebAssembly.Module(readFileSync(process.env.UO_SHEET_EDITOR_WASM ?? join(core, 'target/sheet-export/base-uo-sheet-editor.wasm')));
const exportWasm = new WebAssembly.Module(readFileSync(process.env.UO_SHEET_EXPORT_WASM ?? join(core, 'target/sheet-export/uo-sheet-export.wasm')));
const font = (n) => new Uint8Array(readFileSync(join(repo, `shared/fonts/files/carlito-${n}.ttf`)));
const fonts = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]].map(([n, bold, italic]) => ({ bytes: font(n), bold, italic }));
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

const input = new Uint8Array(readFileSync(wb));
const ue = bindSheetEditor(new WebAssembly.Instance(editorWasm, {}).exports);
let t = performance.now();
const ed = ue.open(input, { locale: 'pt-BR' });
console.log(`editor open ${(performance.now() - t).toFixed(0)} ms`);
ed.cmd('select', 'B2');
ed.cmd('enter', '12345');
const saves = [];
let saved;
for (let i = 0; i < runs; i++) { t = performance.now(); saved = ed.save(); saves.push(performance.now() - t); }
console.log(`editor save after one edit: ${median(saves).toFixed(0)} ms (median of ${runs}), ${saved.length} B (file ${input.length} B)`);
ed.free();

const exportOnce = (bytes, fmt, o = {}) => {
  const ux = bindSheetExport(new WebAssembly.Instance(exportWasm, {}).exports);
  const t0 = performance.now();
  const b = ux.open(bytes);
  if (fmt === 'pdf') for (const f of fonts) b.addFont(f.bytes, f);
  b.export(fmt, { now: 45000, ...o });
  b.free();
  return performance.now() - t0;
};
for (const [fmt, o] of [['csv'], ['ods'], ['xml2003'], ['html', { fullDocument: true }], ['markdown'], ['pdf', { pagination: 'converter' }], ['pdf']]) {
  const a = [], b = [];
  for (let i = 0; i < runs; i++) { a.push(exportOnce(saved, fmt, o)); b.push(exportOnce(input, fmt, o)); }
  console.log(`${fmt}${o?.pagination ? ' (converter)' : ''}: export of the saved session ${median(a).toFixed(0)} ms, of the file ${median(b).toFixed(0)} ms`);
}
