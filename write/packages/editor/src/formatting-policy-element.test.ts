// Política de formatação no <universal-write> de verdade (DOM falso, fontes
// abertas do demo): a API e os atalhos recusam, galerias e barras escondem, o
// colar converte (interno, HTML do Word, texto), o que já está no documento
// fica, e arquivos soltos passam primeiro pelo hospedeiro (uw-file-drop).
// rust-only W4 (record uo-bindings.md "Write Rust-only (as built)"): the element runs on the engine; the state is read through
// the public API (getSelectionState, listInfo, the saved document). The paste conversion under the policy was the TS engine's
// (sanitizeRunProps/sanitizeParaProps): the engine's paste does not apply the policy yet — those cases are skipped and listed
// as a gap in the record.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { docxOf } from '../../../test-support/docx-fixture.js';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { MiniDOMParser } from '../../../test-support/mini-html.js';
import type { UniversalWriteElement as Editor } from './universal-write.js';
import type { UniversalWriteFontAsset } from './plugins.js';
import { TEMPLATE_DOCUMENT_POLICY, type FormattingPolicy } from './formatting-policy.js';

const FONTS = join(__dirname, '..', 'demo', 'fonts');
const VARIANTS = { regular: 'regular', bold: 'bold', italic: 'italic', boldItalic: 'bolditalic' } as const;
const FONT_ASSETS: UniversalWriteFontAsset[] = Object.entries(VARIANTS).map(([variant, file]) => ({
  family: 'Liberation Sans', variant: variant as UniversalWriteFontAsset['variant'],
  data: new Uint8Array(readFileSync(join(FONTS, `liberationsans-${file}.ttf`))),
}));

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const style = (id: string, name: string, extra = ''): string =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/>${extra}</w:style>`;
/** folha com ids em português (como o Word pt-BR grava) */
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}>`
  + '<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>'
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
  + style('Ttulo1', 'heading 1', '<w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr>')
  + style('Ttulo2', 'heading 2', '<w:pPr><w:outlineLvl w:val="1"/></w:pPr>')
  + style('Ttulo3', 'heading 3', '<w:pPr><w:outlineLvl w:val="2"/></w:pPr>')
  + style('Ttulo5', 'heading 5', '<w:pPr><w:outlineLvl w:val="4"/></w:pPr>')
  + style('Citao', 'Quote', '<w:rPr><w:i/></w:rPr>')
  + style('Ttulo', 'Title', '<w:rPr><w:sz w:val="56"/></w:rPr>')
  + '</w:styles>';
const p = (inner: string, pPr = ''): string => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
const r = (t: string, rPr = ''): string => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;

const docx = (body: string): Uint8Array => docxOf(body, { styles: STYLES });
/** a part of a saved .docx */
const partOf = (bytes: Uint8Array, name: string): string => strFromU8(unzipSync(bytes)[name]!);

/** documento "fora da política": Título 5, fonte e tamanho, espaçamento, borda, citação */
const RICH = docx(
  p(r('Cinco'), '<w:pStyle w:val="Ttulo5"/>')
  + p(r('Arial grande', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:sz w:val="40"/><w:vertAlign w:val="superscript"/>'),
    '<w:pBdr><w:top w:val="single" w:sz="4" w:space="1" w:color="auto"/></w:pBdr><w:spacing w:before="480" w:after="240" w:line="360" w:lineRule="auto"/><w:jc w:val="center"/>')
  + p(r('Citação'), '<w:pStyle w:val="Citao"/>')
  + p(r('Fim')),
);
const PLAIN = docx(p(r('Olá mundo')) + p(r('Segunda linha')));

let dom: FakeDom;
let Ctor: typeof Editor;
let ed: Editor;

type State = { run: Record<string, unknown>; para: Record<string, unknown> };
/** the formatting of paragraph `pi`'s characters [from, to) (the selection moves there) */
const stateAt = (pi: number, from = 0, to = from): State => {
  ed.setSelection({ para: pi, offset: from }, { para: pi, offset: to });
  return ed.getSelectionState() as unknown as State;
};
const runAt = (pi: number, from: number, to: number): Record<string, unknown> => stateAt(pi, from, to).run;
const paraAt = (pi: number): Record<string, unknown> => stateAt(pi).para;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  dom = installFakeDom();
  vi.stubGlobal('DOMParser', MiniDOMParser);
  Ctor = (await import('./universal-write.js')).UniversalWriteElement;
}, 60_000);
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  ed = new Ctor();
  ed.setAttribute('manual-init', '');
  dom.document.body.appendChild(ed as unknown as FakeNode);
  await ed.initialize({ fonts: FONT_ASSETS });
});
afterEach(() => {
  (ed as unknown as FakeNode).remove();
  vi.clearAllTimers();
});

describe('formattingPolicy: propriedade e atributo', () => {
  it('atributo com o nome do preset; a propriedade manda depois de definida; null desliga; avisa a troca', () => {
    expect(ed.formattingPolicy).toBeNull();
    ed.setAttribute('formatting-policy', 'template-document');
    expect(ed.formattingPolicy).toBe(TEMPLATE_DOCUMENT_POLICY);
    const seen: unknown[] = [];
    ed.addEventListener('uw-formatting-policy-change', (e) => seen.push((e as CustomEvent<{ policy: unknown }>).detail.policy));
    const custom: FormattingPolicy = { font: false };
    ed.formattingPolicy = custom;
    expect(ed.formattingPolicy).toBe(custom);
    ed.formattingPolicy = null;
    expect(ed.formattingPolicy).toBeNull();
    expect(ed.resolvedFormattingPolicy()).toBeNull();
    expect(seen).toEqual([custom, null]);
  });

  it('a política no formato da sessão: o preset é o `template_document()` de session/policy.rs', async () => {
    const { wirePolicy } = await import('./rust-engine.js');
    expect(wirePolicy(null)).toBeUndefined();
    expect(wirePolicy(TEMPLATE_DOCUMENT_POLICY)).toEqual({
      paragraphStyles: ['Normal', 'Heading1', 'Heading2', 'Heading3', 'Title', 'Subtitle'],
      characterStyles: [],
      lists: { f0: ['bullet', 'decimal'], f1: 9 },
      character: ['bold', 'italic', 'underline', 'strike', 'color', 'highlight', 'link'],
      indentation: 'steps',
      denied: ['font', 'fontSize', 'spacing', 'borders', 'shading', 'tabs', 'styleEditing', 'formatPainter', 'pageSetup',
        'pageBackground', 'headersFooters', 'sectionBreaks', 'imageFormatting', 'shapes'],
    });
    expect(wirePolicy({ indentation: true, lists: { kinds: ['bullet', 'roman'] }, character: ['bold', 'nope'], tables: false }))
      .toEqual({ indentation: 'all', lists: { f0: ['bullet'] }, character: ['bold'], denied: ['tables'] });
  });
});

describe('API e atalhos fora da política não têm efeito', () => {
  beforeEach(() => {
    ed.load(PLAIN);
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 0, offset: 0 }, { para: 0, offset: 3 });
  });

  it('fonte, tamanho, sobrescrito, sublinhado duplo, espaçamento e bordas: recusados; negrito, cor e alinhamento: aplicados', () => {
    ed.setFontFamily('Arial');
    ed.setFontSize(20);
    ed.toggleVertAlign('superscript');
    ed.toggleUnderline('double');
    ed.setLineSpacing(480);
    ed.toggleBorder();
    const r0 = runAt(0, 0, 3);
    expect(r0.fontAscii).not.toBe('Arial');
    expect(r0.szHalfPt ?? 22).toBe(22);
    expect(r0.vertAlign ?? null).toBeNull();
    expect(!!r0.underline).toBe(false);
    expect(paraAt(0).lineTwentieths).toBeUndefined();
    expect(paraAt(0).borders).toBeUndefined();
    ed.setSelection({ para: 0, offset: 0 }, { para: 0, offset: 3 });
    ed.toggleRunProp('bold');
    ed.setColor('FF0000');
    ed.setAlignment('center');
    expect(runAt(0, 0, 3)).toMatchObject({ bold: true, color: 'FF0000' });
    expect(paraAt(0).alignment).toBe('center');
  });

  it('Ctrl+B passa; Ctrl+Shift+D (sublinhado duplo) e Ctrl+Shift+A (maiúsculas) não', () => {
    const input = (ed as unknown as { input: EventTarget }).input;
    const key = (k: string, code: string, shift = false): void => {
      const e = Object.assign(new Event('keydown', { cancelable: true }), { key: k, code, ctrlKey: true, metaKey: false, shiftKey: shift, altKey: false, repeat: false });
      input.dispatchEvent(e);
    };
    key('b', 'KeyB');
    key('D', 'KeyD', true);
    key('A', 'KeyA', true);
    const r1 = runAt(0, 0, 3);
    expect(r1.bold).toBe(true);
    expect(!!r1.underline).toBe(false);
    expect(!!r1.allCaps).toBe(false);
  });

  it('estilos: Título 1 entra; Título 5 e Citação não (nem pelo id em português)', () => {
    ed.load(RICH);
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 3, offset: 0 });
    ed.applyStyle('Ttulo5');
    expect(paraAt(3).styleId ?? 'Normal').toBe('Normal');
    ed.applyStyle('Citao');
    expect(paraAt(3).styleId ?? 'Normal').toBe('Normal');
    ed.applyStyle('Ttulo1');
    expect(paraAt(3).styleId).toBe('Ttulo1');
  });

  it('listas: só o formato padrão; a galeria e vários níveis recusados; o nível para no limite', () => {
    ed.formattingPolicy = { ...TEMPLATE_DOCUMENT_POLICY, lists: { kinds: ['bullet', 'decimal'], levels: 2 } };
    ed.applyListLibrary('number', 2); // romanos: fora
    expect(ed.listInfo()).toBeNull();
    ed.toggleList('decimal');
    expect(ed.listInfo()!.levels[0]!.numFmt).toBe('decimal');
    // Increase Indent stops at the policy's last level (levels: 2 → ilvl 1)
    ed.changeListLevel(1);
    expect(ed.listInfo()!.ilvl).toBe(1);
    ed.changeListLevel(1);
    ed.changeListLevel(1);
    expect(ed.listInfo()!.ilvl).toBe(1);
  });
});

describe('galerias e menus: só os estilos permitidos; o documento fica como está', () => {
  it('listStyles/paragraphStyles filtrados (o "all" não); salvar sem mudança devolve o mesmo document.xml', async () => {
    ed.load(RICH);
    const before = partOf(await ed.save('docx') as Uint8Array, 'word/document.xml');
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.load(RICH);
    const ids = ed.paragraphStyles().map((s) => s.id);
    expect(ids).toContain('Ttulo1');
    expect(ids).not.toContain('Ttulo5');
    expect(ids).not.toContain('Citao');
    expect(ed.listStyles('gallery').every((s) => ['normal', 'heading1', 'heading2', 'heading3', 'title', 'subtitle'].includes(s.rawName.toLowerCase().replace(/\s+/g, '')))).toBe(true);
    expect(ed.listStyles('all').some((s) => s.id === 'Ttulo5')).toBe(true);
    // carregar não filtra nada: o Título 5, a fonte, o espaçamento e a borda continuam
    expect(paraAt(0).styleId).toBe('Ttulo5');
    expect(runAt(1, 0, 5).fontAscii).toBe('Arial');
    expect((paraAt(1).borders as { top?: unknown } | undefined)?.top).toBeDefined();
    const after = partOf(await ed.save('docx') as Uint8Array, 'word/document.xml');
    expect(after).toBe(before);
  });
});

/** a fake system clipboard for the proxy's copy/paste events (what the browser hands the engine: rust-engine.ts `clip`/`onPaste`) */
const board = new Map<string, string>();
const clipEvent = (type: 'copy' | 'cut' | 'paste', data?: Record<string, string>): Event => {
  if (data) { board.clear(); for (const [k, v] of Object.entries(data)) board.set(k, v); }
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clipboardData: { setData: (k: string, v: string) => { board.set(k, v); }, getData: (k: string) => board.get(k) ?? '', types: [...board.keys()], files: [] },
  });
};
const proxyOf = (): EventTarget => (ed as unknown as { input: EventTarget }).input;
/** Ctrl+C on the selection (the engine's copy: the system text/HTML and its own rich copy) */
const copySel = (): void => { board.clear(); proxyOf().dispatchEvent(clipEvent('copy')); };
/** Ctrl+V of what the fake clipboard holds (or of `data`) */
const pasteBoard = (data?: Record<string, string>): void => { proxyOf().dispatchEvent(clipEvent('paste', data)); };
/** the saved body, and the XML of the paragraph holding `text` */
const bodyXml = async (): Promise<string> => partOf(await ed.save('docx') as Uint8Array, 'word/document.xml');
const paraXml = (xml: string, text: string): string => {
  const ps = xml.split(/(?=<w:p[ >])/).map((x) => x.slice(0, x.indexOf('</w:p>') + 6));
  const hit = ps.find((x) => x.replace(/<[^>]+>/g, '').includes(text));
  if (!hit) throw new Error(`no paragraph with ${text}`);
  return hit;
};
const styleOfPara = (xml: string, text: string): string | undefined => /<w:pStyle w:val="([^"]+)"/.exec(paraXml(xml, text))?.[1];
/** the format of level 0 of the list of the paragraph holding `text` (numbering.xml) */
const listFmtOf = async (text: string): Promise<string | undefined> => {
  const bytes = await ed.save('docx') as Uint8Array;
  const doc = partOf(bytes, 'word/document.xml'), num = partOf(bytes, 'word/numbering.xml');
  const numId = /<w:numId w:val="(\d+)"/.exec(paraXml(doc, text))?.[1];
  if (!numId) return undefined;
  const abs = new RegExp(`<w:num w:numId="${numId}"[^>]*>\\s*<w:abstractNumId w:val="(\\d+)"`).exec(num)?.[1];
  const absXml = new RegExp(`<w:abstractNum\\b[^>]*w:abstractNumId="${abs}"[\\s\\S]*?</w:abstractNum>`).exec(num)?.[0] ?? '';
  return /<w:lvl w:ilvl="0"[\s\S]*?<w:numFmt w:val="([^"]+)"/.exec(absXml)?.[1];
};

describe('colar sob a política (o motor: session/policy.rs, o port do 0.9)', () => {
  /** copia um trecho do RICH (sem política) */
  const copyRich = (from: { para: number; offset: number }, to: { para: number; offset: number }): void => {
    ed.load(RICH);
    ed.setSelection(from, to);
    copySel();
  };

  it('interno: Título 5 → Título 3, Citação → Normal; fonte, tamanho, sobrescrito, espaçamento e borda saem; negrito e alinhamento ficam', async () => {
    copyRich({ para: 0, offset: 0 }, { para: 3, offset: 0 });
    ed.load(PLAIN);
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard();
    const xml = await bodyXml();
    expect(styleOfPara(xml, 'Cinco')).toBe('Ttulo3');
    expect(styleOfPara(xml, 'Citação')).toBeUndefined();
    const big = paraXml(xml, 'Arial grande');
    expect(big).not.toContain('<w:pBdr>');
    expect(big).not.toMatch(/w:before=|w:line=/);
    expect(big).toContain('<w:jc w:val="center"/>');
    expect(big).toContain('<w:b/>');
    expect(big).not.toMatch(/w:rFonts|<w:sz |w:vertAlign/);
  });

  it('sem política, o mesmo colar mantém tudo (Manter Formatação Original)', async () => {
    copyRich({ para: 0, offset: 0 }, { para: 3, offset: 0 });
    ed.load(PLAIN);
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard();
    const xml = await bodyXml();
    expect(styleOfPara(xml, 'Cinco')).toBe('Ttulo5');
    expect(paraXml(xml, 'Arial grande')).toContain('w:ascii="Arial"');
  });

  it('lista de outro formato (romanos) vira numerada padrão', async () => {
    ed.load(PLAIN);
    ed.setSelection({ para: 0, offset: 0 }, { para: 1, offset: 3 });
    ed.applyListLibrary('number', 2);
    expect(await listFmtOf('Olá mundo')).toBe('upperRoman');
    ed.setSelection({ para: 0, offset: 0 }, { para: 1, offset: 0 });
    copySel();
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 2, offset: 0 });
    pasteBoard();
    const xml = await bodyXml();
    const olas = xml.split(/(?=<w:p[ >])/).filter((x) => x.replace(/<[^>]+>/g, '').includes('Olá mundo'));
    expect(olas).toHaveLength(2);
    const bytes = await ed.save('docx') as Uint8Array;
    const num = partOf(bytes, 'word/numbering.xml');
    const ids = olas.map((x) => /<w:numId w:val="(\d+)"/.exec(x)?.[1]);
    expect(ids[1]).toBeDefined();
    expect(ids[1]).not.toBe(ids[0]);
    const abs = new RegExp(`<w:num w:numId="${ids[1]}"[^>]*>\\s*<w:abstractNumId w:val="(\\d+)"`).exec(num)?.[1];
    const absXml = new RegExp(`<w:abstractNum\\b[^>]*w:abstractNumId="${abs}"[\\s\\S]*?</w:abstractNum>`).exec(num)?.[0] ?? '';
    expect(/<w:lvl w:ilvl="0"[\s\S]*?<w:numFmt w:val="([^"]+)"/.exec(absXml)?.[1]).toBe('decimal');
  });

  it('HTML do Word: Título → Title, h5 → Título 3, lista com marcador e numerada sem o marcador como texto, fonte fora', async () => {
    ed.load(PLAIN);
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 1, offset: 0 });
    const html = '<style>@list l0:level1 {mso-level-number-format:bullet;} @list l1:level1 {mso-level-number-format:roman-lower;}</style><!--StartFragment-->'
      + '<p class=MsoTitle>Política</p><h5>Cinco</h5>'
      + "<p style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span> </span></span><![endif]><span style='font-family:\"Comic Sans MS\";font-size:20pt'>Item A</span></p>"
      + "<p style='mso-list:l1 level1 lfo2'><![if !supportLists]><span style='mso-list:Ignore'>i.<span> </span></span><![endif]>Item B</p>"
      + '<p style="margin-top:30pt;line-height:200%;border:1px solid">Corpo <sup>2</sup></p><!--EndFragment-->';
    pasteBoard({ 'text/plain': 'Política Cinco Item A Item B Corpo 2', 'text/html': html });
    const xml = await bodyXml();
    expect(styleOfPara(xml, 'Política')).toBe('Ttulo');
    expect(styleOfPara(xml, 'Cinco')).toBe('Ttulo3');
    expect(paraXml(xml, 'Item A').replace(/<[^>]+>/g, '')).toBe('Item A');
    expect(await listFmtOf('Item A')).toBe('bullet');
    expect(await listFmtOf('Item B')).toBe('decimal');
    expect(paraXml(xml, 'Item A')).not.toMatch(/w:rFonts|<w:sz /);
    const corpo = paraXml(xml, 'Corpo');
    expect(styleOfPara(xml, 'Corpo')).toBeUndefined(); // Normal (Web) não é permitido: Normal
    expect(corpo).not.toMatch(/w:before=|w:vertAlign/);
  });

  it('tabela copiada: com tabelas permitidas entra tabela (células pela política); sem, as células viram parágrafos', async () => {
    const TABLE = docx(p(r('Antes'))
      + '<w:tbl><w:tblPr><w:tblW w:w="4000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>'
      + `<w:tr><w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr>${p(r('Célula A', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="40"/>'), '<w:pStyle w:val="Ttulo5"/>')}</w:tc>`
      + `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr>${p(r('Célula B'))}</w:tc></w:tr></w:tbl>`
      + p(r('Depois')));
    const copyTable = (): void => {
      ed.load(TABLE);
      ed.setSelection({ para: 0, offset: 0 }, { para: 1, offset: 0 });
      copySel();
    };
    copyTable();
    ed.load(PLAIN);
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard();
    let xml = await bodyXml();
    expect(xml.match(/<w:tbl>/g)).toHaveLength(1);
    expect(styleOfPara(xml, 'Célula A')).toBe('Ttulo3');
    expect(paraXml(xml, 'Célula A')).not.toMatch(/w:rFonts|<w:sz /);

    copyTable();
    ed.load(PLAIN);
    ed.formattingPolicy = { ...TEMPLATE_DOCUMENT_POLICY, tables: false };
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard();
    xml = await bodyXml();
    expect(xml).not.toContain('<w:tbl>');
    expect(styleOfPara(xml, 'Célula A')).toBe('Ttulo3');
    expect(paraXml(xml, 'Célula B').replace(/<[^>]+>/g, '')).toBe('Célula B');
  });

  it('HTML com tabela no meio do texto sem tabelas permitidas: as células numa linha, por tabulação', async () => {
    ed.load(PLAIN);
    ed.formattingPolicy = { ...TEMPLATE_DOCUMENT_POLICY, tables: false };
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard({ 'text/plain': '1\t2', 'text/html': '<table><tr><td><span style="font-family:Arial">1</span></td><td>2</td></tr></table>' });
    const xml = await bodyXml();
    expect(xml).not.toContain('<w:tbl>');
    const row = xml.split(/(?=<w:p[ >])/).find((x) => /<w:t[^>]*>1<\/w:t>[\s\S]*<w:tab\/>[\s\S]*<w:t[^>]*>2<\/w:t>/.test(x));
    expect(row).toBeDefined();
    expect(row).not.toContain('w:rFonts');
  });

  it('imagem colada não entra quando a política não permite imagens', async () => {
    ed.load(PLAIN);
    ed.formattingPolicy = { images: false };
    const before = await bodyXml();
    ed.pasteData({ text: '', image: { data: new Uint8Array([0x89, 0x50]), ext: 'png' } });
    expect(await bodyXml()).toBe(before);
  });
});

describe('inline de plugin (w:sdt) no colar', () => {
  const plugin = { id: 'acme', inlineRenderers: [{ type: 'acme.tag', toText: (d: unknown) => `@${(d as { label: string }).label}` }] };

  it('copiado deste editor continua inline (com ou sem política)', () => {
    ed.use(plugin);
    ed.load(PLAIN);
    ed.setSelection({ para: 0, offset: 0 });
    ed.insertCustomInline('acme.tag', { label: 'Nome' });
    ed.setSelection({ para: 0, offset: 0 }, { para: 0, offset: 1 });
    copySel();
    ed.formattingPolicy = TEMPLATE_DOCUMENT_POLICY;
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard();
    const customs = ed.getCustomInlines('acme.tag');
    expect(customs).toHaveLength(2);
    expect(customs[1]!.data).toEqual({ label: 'Nome' });
  });

  it('de outro documento sem o tipo registrado: fica o texto alternativo (como o Word)', async () => {
    ed.use(plugin);
    ed.load(PLAIN);
    ed.setSelection({ para: 0, offset: 0 });
    ed.insertCustomInline('acme.tag', { label: 'Nome' });
    ed.setSelection({ para: 0, offset: 0 }, { para: 0, offset: 1 });
    copySel();
    ed.unuse('acme');
    ed.load(PLAIN);
    ed.setSelection({ para: 1, offset: 0 });
    pasteBoard();
    expect(ed.getCustomInlines('acme.tag')).toHaveLength(0);
    expect(paraXml(await bodyXml(), '@Nome')).toBeDefined();
  });
});

describe('arquivos soltos: uw-file-drop antes de tudo; nofiledrop', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const file = (name: string, type: string): File => ({ name, type, arrayBuffer: async () => PNG.buffer.slice(0) }) as unknown as File;
  const drop = (files: File[]): Event => {
    const e = Object.assign(new Event('drop', { cancelable: true }), { dataTransfer: { types: ['Files'], files }, clientX: 0, clientY: 0 });
    ed.dispatchEvent(e);
    return e;
  };
  let later: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    ed.load(PLAIN);
    // o ouvinte das barras (abrir o .docx) vem depois do elemento
    later = vi.fn();
    ed.addEventListener('drop', later);
  });

  it('o hospedeiro recebe os arquivos e, cancelando, o editor não faz nada', () => {
    const spy = vi.spyOn(ed, 'insertImage');
    const seen: File[][] = [];
    ed.addEventListener('uw-file-drop', (e) => { seen.push((e as CustomEvent<{ files: File[] }>).detail.files); e.preventDefault(); });
    const doc = file('novo.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const ev = drop([doc]);
    expect(seen).toEqual([[doc]]);
    expect(ev.defaultPrevented).toBe(true);
    expect(later).not.toHaveBeenCalled();
    drop([file('a.png', 'image/png')]);
    expect(spy).not.toHaveBeenCalled();
  });

  it('nofiledrop: o evento chega ao hospedeiro, mas o editor não abre nem insere', () => {
    ed.setAttribute('nofiledrop', '');
    expect(ed.fileDropDisabled).toBe(true);
    const spy = vi.spyOn(ed, 'insertImage');
    const host = vi.fn();
    ed.addEventListener('uw-file-drop', host);
    drop([file('a.png', 'image/png')]);
    drop([file('b.docx', '')]);
    expect(host).toHaveBeenCalledTimes(2);
    expect(spy).not.toHaveBeenCalled();
    expect(later).not.toHaveBeenCalled();
  });

  it('sem cancelar: imagem entra no texto (se a política permite imagens); outro arquivo segue para as barras', async () => {
    const spy = vi.spyOn(ed, 'insertImage').mockResolvedValue(undefined);
    drop([file('a.png', 'image/png')]);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0]![1]).toBe('png');
    expect(later).not.toHaveBeenCalled();
    drop([file('b.docx', '')]);
    expect(later).toHaveBeenCalledTimes(1);
    ed.formattingPolicy = { images: false };
    drop([file('c.png', 'image/png')]);
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
