// Without WebAssembly the viewer shows the engine's message (in the interface language), fires `udv-engine-error` and
// `loadDocx` rejects with an `EngineStartError` (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)").
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { docxOf } from '../../../test-support/docx-fixture.js';
import type { UniversalDocumentViewerElement as Viewer } from '../src/universal-document-viewer.js';

let dom: FakeDom;
let Ctor: typeof Viewer;

beforeAll(async () => {
  dom = installFakeDom();
  Ctor = (await import('../src/universal-document-viewer.js')).UniversalDocumentViewerElement;
}, 60_000);
afterAll(() => { vi.unstubAllGlobals(); });

describe('without WebAssembly', () => {
  it('the message, udv-engine-error and a rejected loadDocx', async () => {
    vi.stubGlobal('WebAssembly', undefined);
    try {
      const el = new Ctor();
      el.setAttribute('lang', 'es');
      dom.document.body.appendChild(el as unknown as FakeNode);
      const errors: string[] = [];
      el.addEventListener('udv-engine-error', (e) => errors.push((e as CustomEvent<{ reason: string }>).detail.reason));
      await expect(el.loadDocx(docxOf('<w:p><w:r><w:t>x</w:t></w:r></w:p>'))).rejects.toMatchObject({ name: 'EngineStartError', reason: 'no-webassembly' });
      expect(errors).toEqual(['no-webassembly']);
      const box = (el.shadowRoot as unknown as { querySelector(s: string): { textContent: string | null } | null }).querySelector('[data-uo-engine-error]');
      expect(box?.textContent).toContain('No se puede mostrar este documento');
      expect(el.getPageCount()).toBe(0);
      (el as unknown as FakeNode).remove();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);
});
