// The engine's readiness and its failure (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"): a load asked
// for before the engine is ready is queued and runs when it is; any other call before it throws; without WebAssembly the
// element shows the message (in the interface language), fires `uw-engine-error` and `whenReady()` rejects. Element on the fake
// DOM (write/test-support), the open fonts of the demo.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { docxOf } from '../../../test-support/docx-fixture.js';
import { hasEditorEngine } from '../../../test-support/write-engine.js';
import type { UniversalWriteElement as Editor } from './universal-write.js';
import type { UniversalWriteFontAsset } from './plugins.js';

const FONTS = join(__dirname, '..', 'demo', 'fonts');
const VARIANTS = { regular: 'regular', bold: 'bold', italic: 'italic', boldItalic: 'bolditalic' } as const;
const FONT_ASSETS: UniversalWriteFontAsset[] = Object.entries(VARIANTS).map(([variant, file]) => ({
  family: 'Liberation Sans', variant: variant as UniversalWriteFontAsset['variant'],
  data: new Uint8Array(readFileSync(join(FONTS, `liberationsans-${file}.ttf`))),
}));

let dom: FakeDom;
let Ctor: typeof Editor;

beforeAll(async () => {
  dom = installFakeDom();
  Ctor = (await import('./universal-write.js')).UniversalWriteElement;
}, 60_000);
afterAll(() => { vi.unstubAllGlobals(); });

const mount = (lang?: string): Editor => {
  const ed = new Ctor();
  ed.setAttribute('manual-init', '');
  if (lang) ed.setAttribute('lang', lang);
  dom.document.body.appendChild(ed as unknown as FakeNode);
  return ed;
};

describe.skipIf(!hasEditorEngine)('readiness', () => {
  it('a load before the engine is ready is queued (the last wins); other calls throw; whenReady resolves with uw-ready', async () => {
    const ed = mount();
    expect(ed.ready).toBe(false);
    expect(() => ed.getSelectionState()).toThrow(/before the editing engine is ready/);
    ed.loadDocx(docxOf('<w:p><w:r><w:t>primeiro</w:t></w:r></w:p>'));
    ed.loadDocx(docxOf('<w:p><w:r><w:t>segundo documento</w:t></w:r></w:p>'));
    const ready = ed.whenReady();
    let readyEvents = 0;
    ed.addEventListener('uw-ready', () => { readyEvents++; });
    await ed.initialize({ fonts: FONT_ASSETS });
    await ready;
    expect(ed.ready).toBe(true);
    expect(readyEvents).toBe(1);
    ed.selectAll();
    expect(ed.selectedText()).toBe('segundo documento');
    await expect(ed.whenReady()).resolves.toBeUndefined();
    (ed as unknown as FakeNode).remove();
  }, 60_000);
});

describe('without WebAssembly', () => {
  it('the message in the interface language, uw-engine-error, initialize() and whenReady() reject', async () => {
    vi.stubGlobal('WebAssembly', undefined);
    try {
      const ed = mount('pt');
      const errors: { reason: string; error: Error }[] = [];
      ed.addEventListener('uw-engine-error', (e) => errors.push((e as CustomEvent<{ reason: string; error: Error }>).detail));
      const ready = ed.whenReady();
      await expect(ed.initialize({ fonts: FONT_ASSETS })).rejects.toMatchObject({ name: 'EngineStartError', reason: 'no-webassembly' });
      await expect(ready).rejects.toMatchObject({ reason: 'no-webassembly' });
      expect(errors.map((x) => x.reason)).toEqual(['no-webassembly']);
      const box = (ed.shadowRoot as unknown as { querySelector(s: string): { textContent: string | null; getAttribute(n: string): string | null } | null })
        .querySelector('[data-uo-engine-error]');
      expect(box?.getAttribute('role')).toBe('alert');
      expect(box?.textContent).toContain('WebAssembly');
      expect(box?.textContent).toContain('Não é possível mostrar este documento');
      expect(ed.ready).toBe(false);
      (ed as unknown as FakeNode).remove();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);
});
