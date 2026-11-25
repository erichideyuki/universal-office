// Parity captures of the Sheet exporters (record core/docs/modules/uo-xlsx.md "Export (as built)"): every export
// function of the frozen `sheet-core/export` (CSV, TSV, ODS, SpreadsheetML 2003, and the converter's HTML, Markdown and
// PDF behind its adapters) over a corpus, with each option the TS exposes.
//
//   node core/crates/uo-xlsx/js/capture-export.mjs                 # CI set -> tests/captures/sheet-export.{capture,side.gz}
//   node --max-old-space-size=12288 core/crates/uo-xlsx/js/capture-export.mjs --big
//                                                                  # x1-big (400 generated) + the giants -> core/target/sheet-cap
//   node core/crates/uo-xlsx/js/capture-export.mjs --raw [--big]   # the converter as shipped (its own sheets-processing)
//   node core/crates/uo-xlsx/js/capture-export.mjs --compare <a.capture> <b.capture>   # facets that differ
//   options: --ts-root <dir> (else UO_TS_ROOT, else the 0.9.2 reference)  --only <substring>  --no-side
//
// THE REFERENCE. The converter's HTML/Markdown/PDF (`converter/packages/converter/src/xlsx`) is sheet-core's export
// model over its own OLDER copy of the reader and the number formatter (`@universal-office/sheets-processing`). The
// Rust port reads through the one reader and formats with the one formatter, so the replay reference runs the
// converter's code with that import resolved to sheet-core (`core.js`) by a module hook - the default here. `--raw`
// captures the converter as shipped; `--compare` counts what the older engine changes (a declared class).
//
// Keys: `samples/<file>`, `wb/<group>/<file>` (tests/captures/workbooks), `traps/<file>` (lib/gen-export.mjs, written to
// tests/captures/workbooks/export), `gen/x1-big/<NNNN>` (--big; written to core/target/sheet-cap/export-wb).
// Facets (value `len:sha256[0..32]` of the UTF-8 output, `err:<class>` when the TS throws):
//   csv  csv.comma  csv.en  csv.s<i>  tsv       xlsxToCsv (default; delimiter ','; the custom en locale; sheet i)
//   ods  ods.s<i>                               xlsxToOds: digest of `name\tsize\tsha` lines of the entries in order
//   xml  xml.s<i>  xml.en                       xlsxToXml2003
//   html html.full html.s<i>                    xlsxToHtml
//   md   md.s<i>   md.en                        xlsxToMarkdown
//   pdf  pdf.one                                xlsxToPdf: 4 Carlito faces; Liberation Sans regular alone + margin 18 +
//                                               sheet 0. Digest of the CANONICAL PDF (below)
//   err.name err.index err.nofont               a missing sheet name, an index out of range, the PDF without fonts
//   sheets                                      number of sheets of the workbook (the s<i> facets go to min(n, 4))
// Sidecar `.side.gz` (CI set): `<key>\t<facet>\t<JSON of the text>` (the ODS: the content.xml; the PDF: the canonical text).
//
// CANONICAL PDF (the same procedure as `tests/export_parity.rs` `canon_pdf`): the objects through the xref; streams
// inflated (`/Filter /FlateDecode` and `/Length` dropped from the dictionary, runs of spaces collapsed); objects renumbered
// in breadth-first order of first reference from the trailer's /Root (references in text order); one line per object
// `#<n> <dict or body with references as #<m>>`, a stream adding ` stream <len>:<sha256[0..16]>` and, unless it is a
// font program (`/Length1`), its text (latin1, `\n` as `\\n`).
process.env.TZ = 'UTC';
const { readFileSync, writeFileSync, mkdirSync, readdirSync, createWriteStream, existsSync } = await import('node:fs');
const { join, dirname } = await import('node:path');
const { createHash } = await import('node:crypto');
const { createGzip, inflateSync } = await import('node:zlib');
const { register } = await import('node:module');
const { pathToFileURL } = await import('node:url');
const { CaptureWriter, readCapture } = await import('../../uo-testkit/js/testkit.mjs');
const C = await import('./lib/common.mjs');
const { unzip } = await import('./lib/unzip.mjs');
const { exportTraps } = await import('./lib/gen-export.mjs');
const { buildWorkbook, GROUPS } = await import('./lib/gen-workbook.mjs');

const a = C.args();
const sha = (b) => createHash('sha256').update(b).digest('hex');
const dig = (b) => { const buf = typeof b === 'string' ? Buffer.from(b, 'utf8') : Buffer.from(b); return `${buf.length}:${sha(buf).slice(0, 32)}`; };

if (a.flag('--compare')) {
  const i = a.argv.indexOf('--compare');
  const [x, y] = [readCapture(a.argv[i + 1]), readCapture(a.argv[i + 2])];
  const diffs = new Map();
  let same = 0;
  for (const [key, fx] of x.records) {
    const fy = y.records.get(key);
    if (!fy) continue;
    for (const [f, v] of fx) {
      if (!fy.has(f)) continue;
      if (fy.get(f) === v) { same++; continue; }
      const fam = f.split('.')[0];
      if (!diffs.has(fam)) diffs.set(fam, []);
      diffs.get(fam).push(`${key} ${f}`);
    }
  }
  console.log(`equal ${same}`);
  for (const [fam, list] of diffs) console.log(`${fam}: ${list.length} differ (e.g. ${list.slice(0, 4).join(', ')})`);
  process.exit(0);
}

const root = C.tsRoot(a);
const RAW = a.flag('--raw');
const BIG = a.flag('--big');
const only = a.opt('--only');
const SIDE = !BIG && !a.flag('--no-side');

// ---------------------------------------------------------------- the reference engine (see the header)
if (!RAW) {
  const target = pathToFileURL(join(root, 'sheet/packages/sheet-core/dist/core.js')).href;
  const hook = `export async function resolve(s, c, n) { if (s === '@universal-office/sheets-processing') return { url: ${JSON.stringify(target)}, shortCircuit: true }; return n(s, c); }`;
  register(`data:text/javascript,${encodeURIComponent(hook)}`);
}
const X = await C.importFrom(root, 'sheet/packages/sheet-core/dist/export/index.js');

// the custom en locale of the `.en` facets (the same struct is built by the Rust replay)
const EN = {
  decimal: '.', group: ',',
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  monthsLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  daysLong: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ampm: ['AM', 'PM'],
  builtins: { 14: 'm/d/yyyy', 22: 'm/d/yyyy h:mm' },
};

const font = (rel) => new Uint8Array(readFileSync(join(C.repoDir, rel)));
const FONTS4 = [
  { bytes: font('shared/fonts/files/carlito-regular.ttf') },
  { bytes: font('shared/fonts/files/carlito-bold.ttf'), bold: true },
  { bytes: font('shared/fonts/files/carlito-italic.ttf'), italic: true },
  { bytes: font('shared/fonts/files/carlito-bolditalic.ttf'), bold: true, italic: true, name: 'Carlito Bold Italic' },
];
const FONT1 = [{ bytes: font('sheet/packages/sheet/demo/fonts/liberationsans-regular.ttf'), name: 'Liberation Sans' }];

// ---------------------------------------------------------------- canonical forms
function errClass(e) {
  const m = String(e?.message ?? e);
  if (/fora do intervalo/.test(m)) return 'err:index';
  if (/não encontrada/.test(m)) return 'err:name';
  if (/sem planilhas/.test(m)) return 'err:nosheets';
  if (/sem parte resolvida/.test(m)) return 'err:nopart';
  if (/Referência de célula inválida/.test(m)) return 'err:ref';
  if (/opts\.fonts é obrigatório/.test(m)) return 'err:nofont';
  if (/Fonte TTF/.test(m)) return 'err:font';
  if (e instanceof RangeError) return 'err:range';
  return `err:read`;
}

function odsCanon(bytes) {
  const lines = unzip(bytes).map((e) => `${e.name}\t${e.data.length}\t${sha(e.data).slice(0, 32)}`);
  return lines.join('\n');
}

function pdfCanon(u8) {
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
  const root = Number(/\/Root (\d+) 0 R/.exec(s.slice(p))[1]);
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
  const order = new Map([[root, 1]]);
  const queue = [root];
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

// ---------------------------------------------------------------- the corpus
function corpus() {
  const out = [];
  const add = (key, bytes) => { if (!only || key.includes(only)) out.push([key, bytes]); };
  if (BIG) {
    for (const s of ['giant-200k.xlsx', 'giant-1m.xlsx']) add(`samples/${s}`, C.readSample(s));
    const dir = join(C.bigDir, 'export-wb');
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < GROUPS['x1-big'].count; i++) {
      const { bytes } = buildWorkbook('x1-big', i);
      const key = `gen/x1-big/${String(i).padStart(4, '0')}`;
      if (only && !key.includes(only)) continue;
      writeFileSync(join(dir, `x1-big-${String(i).padStart(4, '0')}.xlsx`), bytes);
      add(key, new Uint8Array(bytes));
    }
    return out;
  }
  for (const s of C.trackedSamples()) if (!/giant/.test(s)) add(`samples/${s}`, C.readSample(s));
  const wb = join(C.capturesDir, 'workbooks');
  for (const g of ['x1', 'cf1', 'dr1', 'paint1', 'xls']) {
    for (const f of readdirSync(join(wb, g)).sort()) add(`wb/${g}/${f}`, new Uint8Array(readFileSync(join(wb, g, f))));
  }
  const tdir = join(wb, 'export');
  mkdirSync(tdir, { recursive: true });
  for (const [name, bytes] of exportTraps()) {
    writeFileSync(join(tdir, name), bytes);
    add(`traps/${name}`, new Uint8Array(bytes));
  }
  return out;
}

// ---------------------------------------------------------------- run
const outPath = a.opt('--out', BIG ? join(C.bigDir, `sheet-export-big${RAW ? '-raw' : ''}.capture`) : join(C.capturesDir, `sheet-export${RAW ? '-raw' : ''}.capture`));
mkdirSync(dirname(outPath), { recursive: true });
const cap = new CaptureWriter([
  'Sheet exporters: sheet-core/export + the converter xlsx (capture-export.mjs)',
  `reference: ${RAW ? 'the converter as shipped (its own sheets-processing)' : 'the converter over sheet-core (module hook)'}`,
]);
cap.meta('ts_commit', C.tsCommit(root));
cap.meta('ts_clean', C.tsClean(root));
const side = [];
const run = (key, facet, fn, kind) => {
  // the sidecar (diagnostics) keeps every facet of the traps and the test calls, the default facets of the rest
  const keep = SIDE && (!facet.includes('.') || /^(traps|tests)\//.test(key));
  let v;
  try {
    const r = fn();
    if (kind === 'ods') {
      v = dig(odsCanon(r));
      if (keep) side.push([key, facet, unzip(r).find((e) => e.name === 'content.xml')?.data.toString('utf8') ?? '']);
    } else if (kind === 'pdf') {
      const c = pdfCanon(r);
      v = dig(c);
      if (keep) side.push([key, facet, c]);
    } else {
      v = dig(r);
      if (keep) side.push([key, facet, r]);
    }
  } catch (e) {
    v = errClass(e);
    if (process.env.UO_EXPORT_DEBUG) console.error(key, facet, e);
  }
  cap.set(key, facet, v);
};

const t0 = Date.now();
let n = 0;
for (const [key, bytes] of corpus()) {
  n++;
  let sheets = 0;
  try { sheets = X.loadModel(bytes).workbook.sheets.length; } catch { sheets = -1; }
  cap.set(key, 'sheets', String(sheets));
  const per = Math.min(Math.max(sheets, 0), 4);
  const giant = /giant/.test(key);
  if (!RAW) {
    run(key, 'csv', () => X.xlsxToCsv(bytes));
    run(key, 'tsv', () => X.xlsxToTsv(bytes));
    run(key, 'ods', () => X.xlsxToOds(bytes), 'ods');
    run(key, 'xml', () => X.xlsxToXml2003(bytes));
    if (!giant) {
      run(key, 'csv.comma', () => X.xlsxToCsv(bytes, { delimiter: ',' }));
      run(key, 'csv.en', () => X.xlsxToCsv(bytes, { locale: EN }));
      run(key, 'xml.en', () => X.xlsxToXml2003(bytes, { locale: EN }));
      for (let i = 0; i < per; i++) {
        run(key, `csv.s${i}`, () => X.xlsxToCsv(bytes, { sheet: i }));
        run(key, `ods.s${i}`, () => X.xlsxToOds(bytes, { sheet: i }), 'ods');
        run(key, `xml.s${i}`, () => X.xlsxToXml2003(bytes, { sheet: i }));
      }
      run(key, 'err.name', () => X.xlsxToCsv(bytes, { sheet: 'no such sheet' }));
      run(key, 'err.index', () => X.xlsxToOds(bytes, { sheet: 99 }), 'ods');
    }
  }
  run(key, 'html', () => X.xlsxToHtml(bytes));
  run(key, 'md', () => X.xlsxToMarkdown(bytes));
  run(key, 'pdf', () => X.xlsxToPdf(bytes, { fonts: FONTS4 }), 'pdf');
  if (!giant) {
    run(key, 'html.full', () => X.xlsxToHtml(bytes, { fullDocument: true }));
    run(key, 'md.en', () => X.xlsxToMarkdown(bytes, { locale: EN }));
    run(key, 'pdf.one', () => X.xlsxToPdf(bytes, { fonts: FONT1, marginPt: 18, sheet: 0 }), 'pdf');
    for (let i = 0; i < per; i++) {
      run(key, `html.s${i}`, () => X.xlsxToHtml(bytes, { sheet: i }));
      run(key, `md.s${i}`, () => X.xlsxToMarkdown(bytes, { sheet: i }));
    }
    run(key, 'err.nofont', () => X.xlsxToPdf(bytes, {}), 'pdf');
  }
  if (n % 50 === 0) console.error(`${n} workbooks, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// capture source 4: the calls of the TS test suite (record-export-tests.mjs), keys `tests/<NN>`, facet `call`; the PDF
// fonts by face on the repository's Liberation Sans (names kept)
const callsPath = join(C.capturesDir, 'workbooks/export-tests/calls.json');
if (!BIG && !RAW && existsSync(callsPath)) {
  const LIB = { '00': 'regular', '10': 'bold', '01': 'italic', '11': 'bolditalic' };
  const libFont = (f) => ({ ...f, bytes: font(`sheet/packages/sheet/demo/fonts/liberationsans-${LIB[`${+!!f.bold}${+!!f.italic}`]}.ttf`) });
  const calls = JSON.parse(readFileSync(callsPath, 'utf8'));
  calls.forEach((c, i) => {
    const key = `tests/${String(i).padStart(2, '0')}`;
    if (only && !key.includes(only)) return;
    const bytes = c.wb.startsWith('samples/')
      ? C.readSample(c.wb.slice('samples/'.length))
      : new Uint8Array(readFileSync(join(C.capturesDir, 'workbooks', c.wb)));
    const opts = c.opts ? { ...c.opts } : undefined;
    if (opts?.fonts) opts.fonts = opts.fonts.map(libFont);
    cap.set(key, 'wb', c.wb);
    cap.set(key, 'fn', c.fn);
    cap.set(key, 'opts', JSON.stringify(c.opts));
    run(key, 'call', () => X[c.fn](bytes, opts), c.fn === 'xlsxToOds' ? 'ods' : c.fn === 'xlsxToPdf' ? 'pdf' : undefined);
  });
}
cap.write(outPath);
if (SIDE) {
  const gz = createGzip({ level: 9 });
  const done = new Promise((res, rej) => gz.pipe(createWriteStream(outPath.replace(/\.capture$/, '.side.gz'))).on('finish', res).on('error', rej));
  for (const [k, f, t] of side) gz.write(`${k}\t${f}\t${JSON.stringify(t)}\n`);
  gz.end();
  await done;
}
console.error(`${n} workbooks -> ${outPath} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
