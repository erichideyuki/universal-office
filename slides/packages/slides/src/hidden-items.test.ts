// Hidden items in the <universal-slides> editor (0.9.4 brought into the Rust editor; record core/docs/rust-only-plan.md "0.9.4
// brought into 0.10"): the hidden slides stay in the list (faded thumbnail, "Show slide"), and a hidden shape is neither painted
// nor selected by a click (PowerPoint reaches it only through the Selection Pane).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../../write/test-support/fake-dom.js';
import { buildPptx, sp, xfrm } from '../../viewer/test/pptx-builder.js';
import type { UniversalSlidesElement as Slides } from './universal-slides.js';
import type { EdShape, EdSlide } from './ed-model.js';
import { hitShape, isEmptyPlaceholder } from './edit-surface.js';

const EDITOR_WASM = process.env['UO_SLIDES_EDITOR_WASM'] ?? join(__dirname, '../../../../core/target/pkg-wasm/uo-slides-editor.wasm');
const HAVE_ENGINE = existsSync(EDITOR_WASM);

let dom: FakeDom;
let Ctor: typeof Slides;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  dom = installFakeDom();
  Ctor = (await import('./universal-slides.js')).UniversalSlidesElement;
  if (HAVE_ENGINE) Ctor.configureEngine({ wasm: new Uint8Array(readFileSync(EDITOR_WASM)) });
}, 60_000);
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const title = (t: string, attrs = ''): string =>
  sp(2, `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`, '<p:ph type="title"/>', xfrm(457200, 274638, 8229600, 1143000), attrs);

describe('the editor and hidden items', () => {
  it.skipIf(!HAVE_ENGINE)('the editor keeps the hidden slides', async () => {
    const el = new Ctor();
    dom.document.body.appendChild(el as unknown as FakeNode);
    el.openPresentation(buildPptx({ slides: [{ tree: title('Um') }, { tree: title('Dois'), show: false }, { tree: title('Três') }] }).bytes());
    await el.rustReady();
    expect(el.getSlideCount()).toBe(3);
    expect([0, 1, 2].map((i) => el.isSlideHidden(i))).toEqual([false, true, false]);
    el.setSlideHidden(false, 1);
    expect(el.isSlideHidden(1)).toBe(false);
    expect(el.getSlideCount()).toBe(3);
    (el as unknown as FakeNode).remove();
  }, 60_000);

  it('a click does not select a hidden shape (it selects the visible one under it); a hidden placeholder shows no prompt', () => {
    const box = { x: 0, y: 0, cx: 1000000, cy: 1000000 };
    const shape = (id: string, hidden: boolean): EdShape => ({ id, name: `s${id}`, xfrm: box, ...(hidden ? { hidden: true } : {}) });
    const slide: EdSlide = { shapes: [shape('3', false), shape('4', true)] };
    const fit = { ox: 0, oy: 0, scale: 1e-4 };
    expect(hitShape(slide, 50, 50, fit)).toBe(0);
    expect(isEmptyPlaceholder({ ...shape('5', true), phType: 'title' })).toBe(false);
    expect(isEmptyPlaceholder({ ...shape('5', false), phType: 'title' })).toBe(true);
  });
});
