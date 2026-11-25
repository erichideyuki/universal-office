// The TS side of the exporters' benchmark (record core/docs/modules/uo-xlsx.md "Export (as built)", "Benchmarks"): one
// workbook, one format, `runs` runs of xlsxTo* (bytes in, the frozen sheet-core export with the converter over sheet-core,
// as the parity reference); the minimum wall time and the peak RSS of the process over its RSS before the first run.
// One JSON line. The Rust side is `examples/export_bench.rs` (same arguments).
//
//   node --max-old-space-size=12288 core/crates/uo-xlsx/js/bench-export.mjs <file> <csv|tsv|ods|xml|html|md|pdf> [runs]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as C from './lib/common.mjs';

const [file, format, runsArg] = process.argv.slice(2);
const runs = Number(runsArg ?? 3);
const root = C.tsRoot(C.args([]));
const target = pathToFileURL(join(root, 'sheet/packages/sheet-core/dist/core.js')).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, n) { if (s === '@universal-office/sheets-processing') return { url: ${JSON.stringify(target)}, shortCircuit: true }; return n(s, c); }`)}`);
const X = await C.importFrom(root, 'sheet/packages/sheet-core/dist/export/index.js');
const font = (n) => new Uint8Array(readFileSync(join(C.repoDir, 'shared/fonts/files', n)));
const fonts = [
  { bytes: font('carlito-regular.ttf') }, { bytes: font('carlito-bold.ttf'), bold: true },
  { bytes: font('carlito-italic.ttf'), italic: true }, { bytes: font('carlito-bolditalic.ttf'), bold: true, italic: true },
];
const bytes = new Uint8Array(readFileSync(file));
const fn = {
  csv: () => X.xlsxToCsv(bytes), tsv: () => X.xlsxToTsv(bytes), ods: () => X.xlsxToOds(bytes), xml: () => X.xlsxToXml2003(bytes),
  html: () => X.xlsxToHtml(bytes), md: () => X.xlsxToMarkdown(bytes), pdf: () => X.xlsxToPdf(bytes, { fonts }),
}[format];
globalThis.gc?.();
const rss0 = process.memoryUsage().rss;
let best = Infinity, out = 0;
for (let i = 0; i < runs; i++) {
  const t = performance.now();
  const r = fn();
  best = Math.min(best, performance.now() - t);
  out = typeof r === 'string' ? Buffer.byteLength(r) : r.length;
}
const peak = process.resourceUsage().maxRSS * 1024 - rss0;
console.log(JSON.stringify({ impl: 'ts', format, ms: Number(best.toFixed(2)), out, peak }));
