/**
 * Wave B (W1 + W2) do motor Rust no <universal-document-viewer> (`engine="rust"`, só com UO_WASM_PATH = o build `--features
 * write` de core/crates/uo-wasm, e UO_DOC_WASM = o build `--features write-doc` para o .doc): `getLinks`, `getCustomInlines`,
 * `goToBookmark`, os cliques em link e em inline de plugin e o renderer de inline respondidos pelo MOTOR (sem modelo TS), iguais ao
 * motor TS do mesmo elemento; e o .doc aberto pelo `uo-doc.wasm` com as mesmas páginas do `convertDocToDocx` do TS. A comparação
 * com o viewer TS CONGELADO, pixel a pixel, roda no Chromium (core/crates/uo-wasm/tests/browser/viewer_switch.mjs). Elemento de
 * verdade sobre o DOM falso (write/test-support); fontes ABERTAS versionadas servidas por um fetch falso.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type CustomInline } from '../../editor/src/write-types.js';
import { blankPackage as blankDocxPackage } from '../../../test-support/docx-fixture.js';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import type { UniversalDocumentViewerElement as Viewer } from '../src/universal-document-viewer.js';
import type { ViewerInlineClickDetail, ViewerLinkClickDetail } from '../src/plugins.js';

const ROOT = join(__dirname, '..', '..', '..', '..');
const FONT_DIRS = [join(ROOT, 'write', 'packages', 'editor', 'demo', 'fonts'), join(ROOT, 'shared', 'fonts', 'files')];
const FONTS_BASE = 'http://fonts.test';
const WASM = process.env['UO_WASM_PATH'];
const DOC_WASM = process.env['UO_DOC_WASM'];
const DOCS = join(ROOT, 'core', 'tests', 'fixtures', 'docx', 'doc');

const fakeFetch = async (input: string | URL): Promise<Response> => {
  const url = String(input);
  if (url.startsWith(`${FONTS_BASE}/`)) {
    const file = url.slice(FONTS_BASE.length + 1);
    for (const dir of FONT_DIRS) {
      const path = join(dir, file);
      if (/^[\w.-]+\.(ttf|json)$/.test(file) && existsSync(path)) return new Response(new Uint8Array(readFileSync(path)));
    }
  }
  return new Response(null, { status: 404 });
};

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const r = (t: string): string => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

/** .docx: um link externo, um interno para um indicador na 2ª página e um inline de plugin (a amostra do plugins.test). */
function sampleDocx(): Uint8Array {
  const pkg = blankDocxPackage();
  pkg.setPartText('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    + '<Relationship Id="rIdWeb" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://exemplo.test/politica" TargetMode="External"/>'
    + '</Relationships>');
  const tag = `wordnext:inline:acme.mark:${encodeURIComponent(JSON.stringify({ id: 7 }))}`;
  pkg.setPartText('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>`
    + `<w:p>${r('Veja ')}<w:hyperlink r:id="rIdWeb">${r('o site')}</w:hyperlink>${r(' ou o ')}<w:hyperlink w:anchor="cap2">${r('capítulo 2')}</w:hyperlink></w:p>`
    + `<w:p>${r('Marca: ')}<w:sdt><w:sdtPr><w:tag w:val="${tag}"/></w:sdtPr><w:sdtContent>${r('Integridade')}</w:sdtContent></w:sdt></w:p>`
    + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    + `<w:p><w:bookmarkStart w:id="0" w:name="cap2"/>${r('Capítulo 2')}<w:bookmarkEnd w:id="0"/></w:p>`
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
    + '</w:body></w:document>');
  return pkg.save();
}

type Box = { page: number; x: number; y: number; w: number; h: number; value: unknown };
type Internals = {
  layout: { engine?: string } | null;
  linkBoxes: Box[][];
  inlineBoxes: Box[][];
  activate(pt: { page: number; x: number; y: number }): boolean;
};

let dom: FakeDom;
let Ctor: typeof Viewer;
const live: Viewer[] = [];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  dom = installFakeDom();
  vi.stubGlobal('fetch', fakeFetch);
  Ctor = (await import('../src/universal-document-viewer.js')).UniversalDocumentViewerElement;
}, 60_000);
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterEach(() => {
  for (const el of live.splice(0)) (el as unknown as FakeNode).remove();
  vi.clearAllTimers();
});

const connected = (engine?: string): Viewer => {
  const el = new Ctor();
  el.setAttribute('fonts', FONTS_BASE);
  if (engine !== undefined) el.setAttribute('engine', engine);
  dom.document.body.appendChild(el as unknown as FakeNode);
  live.push(el);
  return el;
};

/** the plugin of the test: records the draw contexts (rounded) and measures the fallback text */
const drawn: Record<string, unknown[]> = { ts: [], rust: [] };
const plugin = (engine: 'ts' | 'rust') => ({
  id: 'acme.test',
  inlineRenderers: [{
    type: 'acme.mark',
    draw: (c: { xTwips: number; yTwips: number; widthTwips: number; heightTwips: number; sizePt: number; color: string; fallbackText: string; measureText(t: string): number; data: unknown }): void => {
      const k = (v: number): number => Math.round(v * 1000) / 1000;
      drawn[engine]!.push({ x: k(c.xTwips), y: k(c.yTwips), w: k(c.widthTwips), h: k(c.heightTwips), sizePt: c.sizePt, color: c.color, fallback: c.fallbackText, data: c.data, m: k(c.measureText(c.fallbackText)) });
    },
  }],
});

/** the inline and the anchor link clicked at their centre: the event details */
const clicks = (v: Viewer): string[] => {
  const out: string[] = [];
  const x = v as unknown as Internals;
  v.addEventListener('udv-inline-click', (e) => out.push(JSON.stringify((e as CustomEvent<ViewerInlineClickDetail>).detail)));
  v.addEventListener('udv-link-click', (e) => { out.push(JSON.stringify((e as CustomEvent<ViewerLinkClickDetail>).detail)); e.preventDefault(); });
  const inl = x.inlineBoxes.flat()[0];
  if (inl) x.activate({ page: inl.page, x: inl.x + inl.w / 2, y: inl.y + inl.h / 2 });
  const anchor = x.linkBoxes.flat().find((b) => String(b.value).startsWith('#'));
  if (anchor) x.activate({ page: anchor.page, x: anchor.x + anchor.w / 2, y: anchor.y + anchor.h / 2 });
  return out;
};

describe.skipIf(!WASM)('engine="rust": consultas, cliques e inlines de plugin pelo motor (W2)', () => {
  it('getLinks, getCustomInlines, goToBookmark, os cliques e o renderer iguais ao motor TS', async () => {
    Ctor.configureEngine({ wasm: new Uint8Array(readFileSync(WASM!)), ...(DOC_WASM ? { doc: new Uint8Array(readFileSync(DOC_WASM)) } : {}) });
    const ts = connected(), rust = connected('rust');
    ts.use(plugin('ts')); rust.use(plugin('rust'));
    await ts.loadDocx(sampleDocx());
    await rust.loadDocx(sampleDocx());
    expect((rust as unknown as Internals).layout?.engine).toBe('rust');
    expect(rust.getLinks()).toEqual(ts.getLinks());
    expect(rust.getLinks()).toEqual([{ address: 'https://exemplo.test/politica', text: 'o site' }, { anchor: 'cap2', text: 'capítulo 2' }]);
    expect(rust.getCustomInlines()).toEqual(ts.getCustomInlines());
    expect(rust.getCustomInlines('acme.mark')).toEqual<CustomInline[]>([{ type: 'acme.mark', data: { id: 7 }, fallbackText: 'Integridade' }]);
    expect(rust.getCustomInlines('outro')).toEqual([]);
    expect(rust.goToBookmark('cap2')).toBe(true);
    expect(rust.goToBookmark('nao-existe')).toBe(false);
    const ct = clicks(ts), cr = clicks(rust);
    expect(cr).toEqual(ct);
    expect(cr.length).toBe(2);
    // the renderer is called with the same contexts by both engines (the fake canvas: paint each page once)
    drawn['ts'] = []; drawn['rust'] = [];
    for (const v of [ts, rust]) {
      const x = v as unknown as { layout: { pages: { widthTw: number; heightTw: number }[] }; drawPage(i: number, cv: unknown, w: number, h: number, sc: number, top: number, hl: boolean): void };
      const cv = dom.document.createElement('canvas');
      x.layout.pages.forEach((p, i) => x.drawPage(i, cv, Math.round(p.widthTw / 15), Math.round(p.heightTw / 15), 1 / 15, 0, false));
    }
    expect(drawn['rust']).toEqual(drawn['ts']);
    expect(drawn['rust']!.length).toBe(1);
  }, 120_000);

  it.skipIf(!DOC_WASM)('.doc pelo uo-doc.wasm (W1): as mesmas páginas e links do convertDocToDocx do TS; .doc inválido lança', async () => {
    Ctor.configureEngine({ wasm: new Uint8Array(readFileSync(WASM!)), doc: new Uint8Array(readFileSync(DOC_WASM!)) });
    for (const f of ['caracteres', 'tabelas', 'notas-campos']) {
      const bytes = new Uint8Array(readFileSync(join(DOCS, `${f}.doc`)));
      const ts = connected(), rust = connected('rust');
      await ts.loadDocx(bytes);
      await rust.loadDocx(bytes);
      expect((rust as unknown as Internals).layout?.engine, f).toBe('rust');
      expect(rust.getPageCount(), f).toBe(ts.getPageCount());
      expect(rust.getLinks(), f).toEqual(ts.getLinks());
      expect(rust.getHeadings(), f).toEqual(ts.getHeadings());
    }
    const rust = connected('rust');
    const bad = new Uint8Array(4096).fill(7);
    bad.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(rust.loadDocx(bad)).rejects.toThrow();
    const engine = await import('@universal-office/write-engine');
    // gate W3: the module the viewers share, taken while they are open; removing the last one releases it (releaseIfIdle needs
    // 0 handles), so a later `loadViewerModule()` would be a fresh instance and prove nothing
    const mod = await engine.loadViewerModule();
    expect(mod.dead).toBe(false);
    for (const el of live.splice(0)) (el as unknown as FakeNode).remove();
    expect(mod.stats().handles).toBe(0);
    expect(mod.dead).toBe(true);
  }, 120_000);
});
