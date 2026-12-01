// Hyperlink addresses on the real <universal-write> (fake DOM, the Rust engine; 0.9.4 brought into 0.10, record
// core/docs/rust-only-plan.md "0.9.4 brought into 0.10"): the host's `link-schemes` holds for the API, the paste (the engine's
// port of the rule, uo-docx `session::link_address`) and the dialog; without it the behaviour is the usual one (links to
// files), only `www.` becoming `http://`; and the link relationship the editor created leaves the .rels when the link leaves
// the document, even when the same package is saved again.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { MiniDOMParser } from '../../../test-support/mini-html.js';
import { docxOf } from '../../../test-support/docx-fixture.js';
import { hasEditorEngine } from '../../../test-support/write-engine.js';
import { hyperlinkAddressError } from './chrome-refs.js';
import type { UniversalWriteElement as Editor } from './universal-write.js';
import type { UniversalWriteFontAsset } from './plugins.js';

const FONTS = join(__dirname, '..', 'demo', 'fonts');
const VARIANTS = { regular: 'regular', bold: 'bold', italic: 'italic', boldItalic: 'bolditalic' } as const;
const FONT_ASSETS: UniversalWriteFontAsset[] = Object.entries(VARIANTS).map(([variant, file]) => ({
  family: 'Liberation Sans', variant: variant as UniversalWriteFontAsset['variant'],
  data: new Uint8Array(readFileSync(join(FONTS, `liberationsans-${file}.ttf`))),
}));

const r = (t: string): string => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
const PLAIN = docxOf(`<w:p>${r('Olá mundo')}</w:p><w:p>${r('Segunda linha')}</w:p>`);

let dom: FakeDom;
let Ctor: typeof Editor;

beforeAll(async () => {
  dom = installFakeDom();
  vi.stubGlobal('DOMParser', MiniDOMParser);
  Ctor = (await import('./universal-write.js')).UniversalWriteElement;
}, 60_000);
afterAll(() => { vi.unstubAllGlobals(); });

async function mount(schemes?: string): Promise<Editor> {
  const ed = new Ctor();
  ed.setAttribute('manual-init', '');
  if (schemes !== undefined) ed.setAttribute('link-schemes', schemes);
  dom.document.body.appendChild(ed as unknown as FakeNode);
  await ed.initialize({ fonts: FONT_ASSETS });
  ed.load(PLAIN);
  return ed;
}
const select = (ed: Editor, para: number, from: number, to: number): void => ed.setSelection({ para, offset: from }, { para, offset: to });
const rels = (bytes: Uint8Array): string => strFromU8(unzipSync(bytes)['word/_rels/document.xml.rels'] ?? new Uint8Array());

describe('the Link dialog error (shell)', () => {
  const ed = (schemes: readonly string[] | null) => ({
    checkLinkAddress: (a: string) => (schemes === null ? { ok: true as const, address: a } : schemes.some((s) => a.startsWith(`${s}:`)) ? { ok: true as const, address: a } : a.includes(' ') ? { ok: false as const, reason: 'invalid' as const } : { ok: false as const, reason: 'scheme' as const }),
  });
  it('a scheme the host refuses, an invalid web address, an invalid e-mail; nothing typed = no error', () => {
    expect(hyperlinkAddressError(ed(['https']), 'ftp://x', 'en')).toBe('This kind of address is not allowed here.');
    expect(hyperlinkAddressError(ed(['https']), 'a b', 'pt')).toBe('Digite um endereço válido, como https://www.exemplo.com.br.');
    expect(hyperlinkAddressError(ed(['https']), 'a b', 'es', 'mail')).toBe('Escribe un correo electrónico válido, como nombre@ejemplo.com.');
    expect(hyperlinkAddressError(ed(['https']), '', 'en')).toBeNull();
    expect(hyperlinkAddressError(ed(null), 'anything', 'en')).toBeNull();
  });
});

describe.skipIf(!hasEditorEngine)('link-schemes on <universal-write>', () => {
  it('checkLinkAddress follows the attribute, the property wins over it', async () => {
    const ed = await mount('http https');
    expect(ed.linkSchemes).toEqual(['http', 'https']);
    expect(ed.checkLinkAddress('exemplo.com.br')).toEqual({ ok: true, address: 'http://exemplo.com.br' });
    expect(ed.checkLinkAddress('mailto:a@b.com')).toEqual({ ok: false, reason: 'scheme' });
    ed.linkSchemes = ['HTTPS:', 'mailto'];
    expect(ed.linkSchemes).toEqual(['https', 'mailto']);
    expect(ed.checkLinkAddress('www.example.com')).toEqual({ ok: true, address: 'https://www.example.com' });
    expect(ed.checkLinkAddress('fulano@example.com')).toEqual({ ok: true, address: 'mailto:fulano@example.com' });
    ed.linkSchemes = null;
    expect(ed.linkSchemes).toBeNull();
    expect(ed.checkLinkAddress('C:\\docs\\a.docx')).toEqual({ ok: true, address: 'C:\\docs\\a.docx' });
    (ed as unknown as FakeNode).remove();
  }, 60_000);

  it('setLink and insertHyperlink: refused = false and nothing changes; accepted = the normalized address', async () => {
    const ed = await mount('http https mailto');
    select(ed, 0, 0, 3);
    expect(ed.setLink('javascript:alert(1)')).toBe(false);
    expect(ed.setLink('ftp://files.example.com')).toBe(false);
    expect(ed.getLink()).toBeNull();
    expect(ed.setLink('exemplo.com.br')).toBe(true);
    select(ed, 0, 1, 1);
    expect(ed.getLink()?.address).toBe('http://exemplo.com.br');
    // no selection: the address goes in as typed, linked to the normalized one
    select(ed, 1, 0, 0);
    expect(ed.setLink('  www.example.com ')).toBe(true);
    select(ed, 1, 2, 2);
    expect(ed.getLink()).toMatchObject({ address: 'http://www.example.com', text: 'www.example.com' });
    select(ed, 1, 20, 24);
    expect(ed.insertHyperlink({ address: 'ftp://x.example.com', text: 'x' })).toBe(false);
    expect(ed.insertHyperlink({ address: 'fulano@example.com', text: 'mail' })).toBe(true);
    (ed as unknown as FakeNode).remove();
  }, 60_000);

  it('without the attribute: files and any scheme as before, only www. becomes http://', async () => {
    const ed = await mount();
    select(ed, 0, 0, 3);
    expect(ed.setLink('outro.docx')).toBe(true);
    select(ed, 0, 1, 1);
    expect(ed.getLink()?.address).toBe('outro.docx');
    select(ed, 0, 4, 9);
    expect(ed.setLink('www.example.com')).toBe(true);
    select(ed, 0, 5, 5);
    expect(ed.getLink()?.address).toBe('http://www.example.com');
    expect(ed.setLink('javascript:alert(1)')).toBe(false);
    (ed as unknown as FakeNode).remove();
  }, 60_000);

  it('a pasted link the list refuses becomes plain text; an allowed one is normalized', async () => {
    const ed = await mount('http https mailto');
    select(ed, 1, 0, 0);
    ed.pasteData({ text: 'ftp mail', html: '<p><a href="ftp://x.example.com/a">ftp</a> <a href="fulano@example.com">mail</a></p>' });
    const text = (ed as unknown as { selectedText(): string });
    ed.selectAll();
    expect(text.selectedText()).toContain('ftp mail');
    // the caret in "ftp": no link; in "mail": mailto:
    select(ed, 1, 1, 1);
    expect(ed.getLink()).toBeNull();
    select(ed, 1, 5, 5);
    expect(ed.getLink()?.address).toBe('mailto:fulano@example.com');
    (ed as unknown as FakeNode).remove();
  }, 60_000);

  it('the link relationship the editor created leaves the .rels with the link', async () => {
    const ed = await mount();
    select(ed, 0, 0, 3);
    expect(ed.setLink('https://example.com/gone')).toBe(true);
    expect(rels(ed.saveDocx())).toContain('https://example.com/gone');
    select(ed, 0, 1, 1);
    expect(ed.removeLink()).toBe(true);
    expect(rels(ed.saveDocx())).not.toContain('https://example.com/gone');
    (ed as unknown as FakeNode).remove();
  }, 60_000);
});
