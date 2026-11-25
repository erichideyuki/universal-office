// Capture source 4 of the exporters (record core/docs/modules/uo-xlsx.md "Export (as built)"): runs the frozen
// `sheet-core/test/export/*.test.ts` with vitest, the export module swapped (a vite alias, nothing edited in the frozen
// tree) for a recorder that writes every call's input - the workbook bytes and the options - before calling the real
// function. The workbooks go to tests/captures/workbooks/export-tests/<sha256[0..16]>.xlsx and the calls to `calls.json`
// there; `capture-export.mjs` replays them (keys `tests/<n>`). Fonts are recorded by face only: the replay uses the
// Liberation Sans faces of the repository (the test machine may have synced proprietary Aptos files; their bytes are
// never stored). A call whose input is a model object instead of bytes is not recorded.
//
//   node core/crates/uo-xlsx/js/record-export-tests.mjs [--ts-root <dir>]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import * as C from './lib/common.mjs';

const root = C.tsRoot(C.args());
const sc = join(root, 'sheet/packages/sheet-core').replace(/\\/g, '/');
const work = join(C.coreDir, 'target/tmp/export-tests').replace(/\\/g, '/');
mkdirSync(work, { recursive: true });
const log = `${work}/calls.jsonl`;
if (existsSync(log)) rmSync(log);

writeFileSync(`${work}/recorder.mjs`, `
import { appendFileSync } from 'node:fs';
import * as real from ${JSON.stringify(`${sc}/src/export/index.ts`)};
export * from ${JSON.stringify(`${sc}/src/export/index.ts`)};
const rec = (fn) => (input, opts) => {
  if (input instanceof Uint8Array) {
    const o = opts === undefined ? undefined : { ...opts };
    if (o?.fonts) o.fonts = o.fonts.map((f) => ({ bold: !!f.bold, italic: !!f.italic, name: f.name }));
    if (o?.locale) o.locale = 'custom';
    appendFileSync(${JSON.stringify(log)}, JSON.stringify({ fn, bytes: Buffer.from(input).toString('base64'), opts: o }) + '\\n');
  }
  return real[fn](input, opts);
};
export const xlsxToCsv = rec('xlsxToCsv');
export const xlsxToTsv = rec('xlsxToTsv');
export const xlsxToOds = rec('xlsxToOds');
export const xlsxToXml2003 = rec('xlsxToXml2003');
export const xlsxToHtml = rec('xlsxToHtml');
export const xlsxToMarkdown = rec('xlsxToMarkdown');
export const xlsxToPdf = rec('xlsxToPdf');
`);
writeFileSync(`${work}/vitest.config.mjs`, `
export default {
  root: ${JSON.stringify(sc)},
  test: { include: ['test/export/*.test.ts'], reporters: ['dot'] },
  resolve: { alias: [{ find: /^\\.\\.\\/\\.\\.\\/src\\/export\\/index\\.js$/, replacement: ${JSON.stringify(`${work}/recorder.mjs`)} }] },
};
`);
const vitest = join(root, 'sheet/node_modules/vitest/vitest.mjs');
try {
  execFileSync(process.execPath, [vitest, 'run', '--config', `${work}/vitest.config.mjs`], { cwd: sc, stdio: 'inherit' });
} catch {
  console.error('(some TS tests failed; the calls they made are recorded all the same)');
}
const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const dir = join(C.capturesDir, 'workbooks/export-tests');
mkdirSync(dir, { recursive: true });
const out = [];
for (const c of calls) {
  const bytes = Buffer.from(c.bytes, 'base64');
  const id = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  // the samples are already in the corpus by name
  const sample = C.trackedSamples().find((s) => createHash('sha256').update(C.readSample(s)).digest('hex').slice(0, 16) === id);
  const wb = sample ? `samples/${sample}` : `export-tests/${id}.xlsx`;
  if (!sample) writeFileSync(join(dir, `${id}.xlsx`), bytes);
  out.push({ fn: c.fn, wb, opts: c.opts ?? null });
}
writeFileSync(join(dir, 'calls.json'), JSON.stringify(out, null, 1) + '\n');
console.error(`${out.length} calls recorded -> ${join(dir, 'calls.json')}`);
