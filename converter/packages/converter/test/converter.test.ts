// The converter on the Rust core (rust-only plan Step 4): the shell's API over the three export modules, in Node.js.
// The modules come from UO_CONVERTER_WASM (a folder with uo-docx-export.wasm, uo-sheet-export.wasm, uo-slides-export.wasm; default
// core/target/pkg-wasm, written by `cargo build -p uo-wasm --no-default-features --features <docx|sheet|slides>-export --target
// wasm32-unknown-unknown --profile wasm`); the open fonts from the repository (shared/fonts/files, site/assets/fonts).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  configureConverter,
  convert,
  createOfficeConverter,
  detectFormat,
  docxToHtml,
  docxToMarkdown,
  docxToPdf,
  DocxExportError,
  pdfToMarkdown,
  pptxToHtml,
  pptxToMarkdown,
  pptxToPdf,
  xlsxToHtml,
  xlsxToMarkdown,
  xlsxToPdf,
  type PdfFont,
} from '../src/index.js';

const repo = new URL('../../../../', import.meta.url);
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))));
const wasmDir = process.env.UO_CONVERTER_WASM ?? fileURLToPath(new URL('core/target/pkg-wasm/', repo));
const FONT_DIRS = ['shared/fonts/files', 'site/assets/fonts'];
const FAMILIES: [string, string][] = [['Liberation Sans', 'liberationsans'], ['Liberation Serif', 'liberationserif'], ['Liberation Mono', 'liberationmono'], ['Carlito', 'carlito'], ['Caladea', 'caladea']];
const VARIANTS: [string, boolean, boolean][] = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]];
const fontFile = (file: string): Uint8Array | null => {
  for (const d of FONT_DIRS) {
    const u = new URL(`${d}/${file}`, repo);
    if (existsSync(u)) return new Uint8Array(readFileSync(u));
  }
  return null;
};
const openFonts: PdfFont[] = FAMILIES.flatMap(([family, stem]) => VARIANTS.flatMap(([v, bold, italic]) => {
  const bytes = fontFile(`${stem}-${v}.ttf`);
  return bytes ? [{ bytes, family, bold, italic }] : [];
}));
const isPdf = (b: Uint8Array): boolean => new TextDecoder().decode(b.subarray(0, 5)) === '%PDF-';

function simplePdf(): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length 74 >>\nstream\nBT /F1 24 Tf 72 720 Td (PDF heading) Tj 0 -40 Td /F1 12 Tf (Hello PDF) Tj ET\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let output = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(output.length);
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  output += offsets.slice(1).map((offset) => `${offset.toString().padStart(10, '0')} 00000 n \n`).join('');
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(output);
}

beforeAll(() => {
  expect(openFonts.length).toBe(20);
  configureConverter({ wasm: wasmDir, fonts: openFonts });
});

describe('format detection and OOXML conversion', () => {
  it.each([
    ['synthetic.docx', 'docx'],
    ['showcase.xlsx', 'xlsx'],
    ['reference.pptx', 'pptx'],
  ] as const)('detects %s', (name, format) => {
    expect(detectFormat(fixture(name))).toBe(format);
  });

  it('rejects what is not PDF or OOXML', () => {
    expect(() => detectFormat(new TextEncoder().encode('hello'))).toThrow(/Unsupported input/);
    expect(() => detectFormat(new TextEncoder().encode('PK\u0003\u0004junk'))).toThrow(/Invalid OOXML/);
  });

  it('converts DOCX', async () => {
    const md = await docxToMarkdown(fixture('synthetic.docx'));
    expect(md).toContain('Documento sintético');
    expect(md).toContain('**negrito**');
    const html = await docxToHtml(fixture('synthetic.docx'), { title: 'T', images: 'omit' });
    expect(html).toMatch(/^<!DOCTYPE html>/i);
    expect(html).toContain('<title>T</title>');
    const frag = await docxToHtml(fixture('synthetic.docx'), { fullDocument: false });
    expect(frag).not.toMatch(/<html/);
  });
  it('converts XLSX', async () => {
    expect(await xlsxToMarkdown(fixture('showcase.xlsx'))).toContain('##');
    expect(await xlsxToHtml(fixture('showcase.xlsx'))).toContain('<table');
    expect(await xlsxToMarkdown(fixture('showcase.xlsx'), { sheet: 99 }).catch((e) => e.status)).toBe(6);
  });
  it('converts PPTX', async () => {
    expect(await pptxToMarkdown(fixture('reference.pptx'))).toContain('## Slide 1');
    expect(await pptxToHtml(fixture('reference.pptx'))).toContain('<section');
  });

  it.each(['synthetic.docx', 'showcase.xlsx', 'reference.pptx'])('converts %s to HTML through the registry', async (name) => {
    expect(await convert(fixture(name), { to: 'html' })).toMatch(/^<!doctype html>/i);
  });

  it('reports damaged input with the module status', async () => {
    const junk = new TextEncoder().encode('PK\u0003\u0004 not a zip');
    const e = await docxToHtml(junk).catch((x) => x);
    expect(e).toBeInstanceOf(DocxExportError);
    expect(e.status).toBe(3);
  });
});

describe('PDF output', () => {
  it.each(['synthetic.docx', 'showcase.xlsx', 'reference.pptx'])('%s → PDF through the registry', async (name) => {
    const pdf = await convert(fixture(name), { to: 'pdf' });
    expect(isPdf(pdf)).toBe(true);
    expect(pdf.length).toBeGreaterThan(1000);
  }, 30_000);

  it('the docx PDF is the layout PDF (several pages, the fonts of the document families embedded)', async () => {
    const text = new TextDecoder('latin1').decode(await docxToPdf(fixture('synthetic.docx'), { compress: false }));
    expect((text.match(/\/Type\s*\/Page\b/g) ?? []).length).toBeGreaterThan(0);
    const names = [...text.matchAll(/\/FontName\s*\/([^\s/>]+)/g)].map((m) => m[1]);
    // the document has no styles part: Word then takes its own defaults, Aptos, whose open stand-in here is Liberation Sans
    expect(names).toContain('LiberationSans');
    // the Symbol list bullet (U+F0B7): with neither Symbol nor its stand-in Countersign among this test's fonts it is drawn
    // as its Unicode equivalent • in the face resolved for Symbol (Caladea here). Before the symbol fonts without the font
    // (cb1d559c) the code itself went to Carlito, which lacks it: an empty box.
    expect(names).toContain('Caladea');
    expect(text).not.toMatch(/\/FontName\s*\/Carlito/);
  }, 30_000);

  it('the xlsx PDF: Excel pagination by default, the 0.9 grid on request', async () => {
    const excel = await xlsxToPdf(fixture('showcase.xlsx'));
    const grid = await xlsxToPdf(fixture('showcase.xlsx'), { pagination: 'converter', marginPt: 18 });
    expect(isPdf(excel) && isPdf(grid)).toBe(true);
    expect(Buffer.from(excel).equals(Buffer.from(grid))).toBe(false);
  }, 30_000);

  it('a call\'s own fonts alone (openFonts: false)', async () => {
    const carlito = openFonts.filter((f) => f.family === 'Carlito');
    for (const run of [
      () => docxToPdf(fixture('synthetic.docx'), { fonts: carlito, openFonts: false }),
      () => xlsxToPdf(fixture('showcase.xlsx'), { fonts: carlito.map(({ bytes }) => ({ bytes })), openFonts: false }),
      () => pptxToPdf(fixture('reference.pptx'), { fonts: carlito.slice(0, 1), openFonts: false }),
    ]) expect(isPdf(await run())).toBe(true);
  }, 30_000);

  it('the open fonts from a folder, loaded per family on demand', async () => {
    configureConverter({ fonts: fileURLToPath(new URL('shared/fonts/files/', repo)) });
    try {
      expect(isPdf(await docxToPdf(fixture('synthetic.docx')))).toBe(true);
    } finally {
      configureConverter({ fonts: openFonts });
    }
  }, 30_000);

  it('without any font the PDF is refused with a clear message', async () => {
    configureConverter({ fonts: false });
    try {
      for (const run of [() => docxToPdf(fixture('synthetic.docx')), () => xlsxToPdf(fixture('showcase.xlsx')), () => pptxToPdf(fixture('reference.pptx'))]) {
        await expect(run()).rejects.toThrow(/no fonts for the PDF|no font/);
      }
    } finally {
      configureConverter({ fonts: openFonts });
    }
  });
});

describe('cancellable PDF (gate W5: signal and monitor)', () => {
  const pagesOf = (b: Uint8Array): number => (new TextDecoder('latin1').decode(b).match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length;
  const progress = (events: { loaded: number; total: number }[]) => (m: EventTarget): void => {
    m.addEventListener('progress', (e) => { const p = e as ProgressEvent; expect(p.lengthComputable).toBe(true); events.push({ loaded: p.loaded, total: p.total }); });
  };

  it('an aborted signal rejects at once with its reason, before any work (and never calls the monitor)', async () => {
    const ac = new AbortController();
    const reason = new Error('stop');
    ac.abort(reason);
    let called = false;
    for (const run of [
      () => docxToPdf(fixture('synthetic.docx'), { signal: ac.signal, monitor: () => { called = true; } }),
      () => xlsxToPdf(fixture('showcase.xlsx'), { signal: ac.signal, monitor: () => { called = true; } }),
      () => pptxToPdf(fixture('reference.pptx'), { signal: ac.signal, monitor: () => { called = true; } }),
    ]) await expect(run()).rejects.toBe(reason);
    expect(called).toBe(false);
  });

  it('docx: the monitor is called synchronously; progress 0..pages, monotonic, total constant; the bytes are the plain PDF', async () => {
    const plain = await docxToPdf(fixture('synthetic.docx'), { now: 0, tzOffsetMin: 0 });
    const events: { loaded: number; total: number }[] = [];
    let sync = false;
    const p = docxToPdf(fixture('synthetic.docx'), { now: 0, tzOffsetMin: 0, monitor: (m) => { sync = true; progress(events)(m); } });
    expect(sync).toBe(true);
    const pdf = await p;
    expect(Buffer.from(pdf).equals(Buffer.from(plain))).toBe(true);
    const n = pagesOf(pdf);
    expect(n).toBeGreaterThan(0);
    expect(events.map((e) => e.loaded)).toEqual(Array.from({ length: n + 1 }, (_, i) => i));
    expect(events.every((e) => e.total === n)).toBe(true);
  }, 30_000);

  it('docx: an abort between two pages rejects with the reason; the next PDF works', async () => {
    const ac = new AbortController();
    const reason = { why: 'user' };
    const events: number[] = [];
    const run = docxToPdf(fixture('synthetic.docx'), {
      signal: ac.signal,
      monitor: (m) => m.addEventListener('progress', (e) => { events.push((e as ProgressEvent).loaded); if ((e as ProgressEvent).loaded === 1) ac.abort(reason); }),
    });
    await expect(run).rejects.toBe(reason);
    const n = events.length;
    expect(events[n - 1]).toBe(1);
    expect(isPdf(await docxToPdf(fixture('synthetic.docx')))).toBe(true);
  }, 30_000);

  it('docx: AbortSignal.timeout rejects with a TimeoutError', async () => {
    await expect(docxToPdf(fixture('synthetic.docx'), { signal: AbortSignal.timeout(1) })).rejects.toMatchObject({ name: 'TimeoutError' });
  }, 30_000);

  it('xlsx and pptx: one progress event at the end (loaded = total = pages)', async () => {
    for (const run of [
      (monitor: (m: EventTarget) => void) => xlsxToPdf(fixture('showcase.xlsx'), { monitor }),
      (monitor: (m: EventTarget) => void) => pptxToPdf(fixture('reference.pptx'), { monitor }),
    ]) {
      const events: { loaded: number; total: number }[] = [];
      const pdf = await run(progress(events));
      expect(events).toEqual([{ loaded: pagesOf(pdf), total: pagesOf(pdf) }]);
      expect(events[0]!.total).toBeGreaterThan(0);
    }
  }, 30_000);
});

describe('PDF input (pdfjs-dist)', () => {
  it('extracts headings and body text', async () => {
    const pdf = simplePdf();
    expect(detectFormat(pdf)).toBe('pdf');
    const markdown = await pdfToMarkdown(pdf);
    expect(markdown).toContain('PDF heading');
    expect(markdown).toContain('Hello PDF');
    expect(await convert(pdf, { to: 'markdown' })).toBe(markdown);
    expect(await convert(pdf, { to: 'html' })).toContain('<!doctype html>');
    expect(await convert(pdf, { to: 'pdf' })).toEqual(pdf);
  }, 15_000);
});

describe('extensible source/target registry', () => {
  it('registers a future target without changing the built-ins', async () => {
    const converter = createOfficeConverter().register('docx', 'text', () => 'plain text');
    expect(converter.canConvert('docx', 'text')).toBe(true);
    expect(await converter.convert(fixture('synthetic.docx'), { to: 'text' })).toBe('plain text');
  });
});
