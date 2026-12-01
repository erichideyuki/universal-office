// Bug 13707 (clickCompliance's Presentation activity, 0.9.4 brought into the Rust viewer; record core/docs/rust-only-plan.md
// "0.9.4 brought into 0.10"): PowerPoint's hidden items showed up and, on a slide with several links, any click opened the
// first one. The real element on the Write's fake DOM with the engine module (uo-slides.wasm); the .pptx is built here.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeDom, mouseEvent, type FakeDom, type FakeNode } from '../../../../write/test-support/fake-dom.js';
import { buildPptx, sp, xfrm, hlinkRel } from './pptx-builder.js';
import type { UniversalSlidesViewerElement as Viewer } from '../src/universal-slides-viewer.js';

/** The engine: `uo-slides.wasm` (the `slides` build) from UO_SLIDES_WASM or the package build's place; without it the suites skip. */
const WASM = process.env['UO_SLIDES_WASM'] ?? join(__dirname, '../../../../core/target/pkg-wasm/uo-slides.wasm');
const HAVE_ENGINE = existsSync(WASM);

let dom: FakeDom;
let Ctor: typeof Viewer;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  dom = installFakeDom();
  Ctor = (await import('../src/universal-slides-viewer.js')).UniversalSlidesViewerElement;
  if (HAVE_ENGINE) Ctor.configureEngine({ wasm: new Uint8Array(readFileSync(WASM)) });
}, 60_000);
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
beforeEach(() => { dom.opened.length = 0; });

interface Area { target: { url: string } | { slide: number } | { show: string } | null; x: number; y: number; w: number; h: number }
interface Inner { canvas: HTMLCanvasElement; linkAreas: Area[] }
const inner = (el: Viewer): Inner => el as unknown as Inner;
const urlOf = (a: Area): string | null => (a.target && 'url' in a.target ? a.target.url : null);

/** The viewer with its canvas at 960 × 540 (the fake DOM has no layout), the deck open in the engine. */
async function mount(bytes: Uint8Array, onLoaded?: (count: number) => void): Promise<Viewer> {
  const el = new Ctor();
  el.setAttribute('lang', 'en');
  if (onLoaded) el.addEventListener('us-loaded', (e) => onLoaded((e as CustomEvent<{ count: number }>).detail.count));
  dom.document.body.appendChild(el as unknown as FakeNode);
  Object.assign(inner(el).canvas, { clientWidth: 960, clientHeight: 540 });
  el.loadPptx(bytes);
  await el.rustReady();
  vi.advanceTimersByTime(20);
  return el;
}

const title = (id: number, t: string, attrs = ''): string =>
  sp(id, `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`, '<p:ph type="title"/>', xfrm(457200, 274638, 8229600, 1143000), attrs);
const label = (el: Viewer): string => inner(el).canvas.getAttribute('aria-label') ?? '';

describe.skipIf(!HAVE_ENGINE)('hidden slides (show="0")', () => {
  const three = (hidden: boolean[]): Uint8Array => buildPptx({
    slides: ['Um', 'Dois', 'Três'].map((t, i) => ({ tree: title(2, t), show: !hidden[i] })),
  }).bytes();

  it('stay out of the count, the navigation and us-loaded', async () => {
    const counts: number[] = [];
    const el = await mount(three([false, true, false]), (n) => counts.push(n));
    expect(counts).toEqual([2]);
    expect(el.getSlideCount()).toBe(2);
    expect(label(el)).toBe('Slide 1 of 2: Um');
    el.next();
    expect(el.getSlideIndex()).toBe(1);
    expect(label(el)).toBe('Slide 2 of 2: Três');
    el.next();
    expect(el.getSlideIndex()).toBe(1);
    (el as unknown as FakeNode).remove();
  }, 60_000);

  it('every slide hidden: all are shown', async () => {
    const el = await mount(three([true, true, true]));
    expect(el.getSlideCount()).toBe(3);
    (el as unknown as FakeNode).remove();
  }, 60_000);

  it('the slide-show range (sldRg) counts by the position in the file', async () => {
    // 4 slides, the 2nd hidden; "Set Up Slide Show": from the 3rd to the 4th
    const bytes = buildPptx({
      slides: ['Um', 'Dois', 'Três', 'Quatro'].map((t, i) => ({ tree: title(2, t), show: i !== 1 })),
      media: { 'ppt/presProps.xml': new TextEncoder().encode('<?xml version="1.0"?><p:presentationPr xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:showPr><p:sldRg st="3" end="4"/></p:showPr></p:presentationPr>') },
    }).bytes();
    const el = await mount(bytes);
    expect(el.getSlideCount()).toBe(3);
    el.present('start', { fullscreen: false });
    expect(el.getSlideIndex()).toBe(1); // "Três"
    el.stopPresentation();
    (el as unknown as FakeNode).remove();
  }, 60_000);
});

describe.skipIf(!HAVE_ENGINE)('hidden shapes', () => {
  it('the accessible layer leaves a hidden shape out (as the title too)', async () => {
    const tree = sp(2, '<a:p><a:r><a:t>Texto Oculto</a:t></a:r></a:p>', '<p:ph type="ctrTitle"/>', xfrm(0, 0, 4000000, 1000000), ' hidden="1"')
      + sp(3, '<a:p><a:r><a:t>Texto não oculto</a:t></a:r></a:p>', '<p:ph type="subTitle" idx="1"/>', xfrm(0, 1500000, 4000000, 1000000));
    const el = await mount(buildPptx({ slides: [tree] }).bytes());
    const root = (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot;
    const content = [...root.querySelectorAll<HTMLElement>('*')].find((e) => e.getAttribute?.('part') === 'slide-text')!;
    expect(content.textContent).toContain('Texto não oculto');
    expect(content.textContent).not.toContain('Oculto');
    expect(label(el)).not.toContain('Oculto');
    (el as unknown as FakeNode).remove();
  }, 60_000);
});

describe.skipIf(!HAVE_ENGINE)('several links on one slide', () => {
  const URLS = ['https://a.example/', 'https://b.example/', 'https://c.example/'];
  const BOX = xfrm(914400, 914400, 7315200, 3200400);
  const linkPara = (rid: string, t: string): string => `<a:p><a:r><a:rPr lang="pt-BR"><a:hlinkClick r:id="${rid}"/></a:rPr><a:t>${t}</a:t></a:r></a:p>`;
  const body = linkPara('rIdA', URLS[0]!) + '<a:p><a:r><a:t>sem link</a:t></a:r></a:p>' + linkPara('rIdB', URLS[1]!) + linkPara('rIdC', URLS[2]!);
  const rels = hlinkRel('rIdA', URLS[0]!) + hlinkRel('rIdB', URLS[1]!) + hlinkRel('rIdC', URLS[2]!);
  const center = (a: Area): { clientX: number; clientY: number } => ({ clientX: a.x + a.w / 2, clientY: a.y + a.h / 2 });

  it('each text link opens its own address; text without a link does not', async () => {
    const el = await mount(buildPptx({ slides: [{ tree: sp(2, body, '', BOX), rels }] }).bytes());
    const { canvas, linkAreas } = inner(el);
    const areas = linkAreas.filter((a) => urlOf(a));
    expect(areas.map(urlOf)).toEqual(URLS);
    for (const a of areas) canvas.dispatchEvent(mouseEvent('click', center(a)));
    expect(dom.opened.map((o) => o[0])).toEqual(URLS);
    expect(dom.opened.every((o) => o[1] === '_blank' && /noopener/.test(o[2] ?? '') && /noreferrer/.test(o[2] ?? ''))).toBe(true);
    // inside the shape's box, away from any link (the bottom right corner)
    dom.opened.length = 0;
    canvas.dispatchEvent(mouseEvent('click', { clientX: 96 + 768 - 10, clientY: 96 + 336 - 10 }));
    expect(dom.opened).toEqual([]);
    (el as unknown as FakeNode).remove();
  }, 60_000);

  it('the hand pointer only over a link', async () => {
    const el = await mount(buildPptx({ slides: [{ tree: sp(2, body, '', BOX), rels }] }).bytes());
    const { canvas, linkAreas } = inner(el);
    canvas.dispatchEvent(mouseEvent('mousemove', center(linkAreas.find((a) => urlOf(a))!)));
    expect(canvas.style.cursor).toBe('pointer');
    canvas.dispatchEvent(mouseEvent('mousemove', { clientX: 96 + 768 - 10, clientY: 96 + 336 - 10 }));
    expect(canvas.style.cursor).toBe('default');
    (el as unknown as FakeNode).remove();
  }, 60_000);

  it('a link behind a filled shape does not open', async () => {
    const cover = `<p:sp><p:nvSpPr><p:cNvPr id="9" name="capa"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${BOX}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></p:spPr></p:sp>`;
    const el = await mount(buildPptx({ slides: [{ tree: sp(2, body, '', BOX) + cover, rels }] }).bytes());
    const { canvas, linkAreas } = inner(el);
    const first = linkAreas.find((a) => urlOf(a))!;
    canvas.dispatchEvent(mouseEvent('click', center(first)));
    expect(dom.opened).toEqual([]);
    canvas.dispatchEvent(mouseEvent('mousemove', center(first)));
    expect(canvas.style.cursor).toBe('default');
    (el as unknown as FakeNode).remove();
  }, 60_000);

  it('a link on a hidden shape does not open', async () => {
    const el = await mount(buildPptx({ slides: [{ tree: sp(2, body, '', BOX, ' hidden="1"'), rels }] }).bytes());
    expect(inner(el).linkAreas).toEqual([]);
    inner(el).canvas.dispatchEvent(mouseEvent('click', { clientX: 120, clientY: 110 }));
    expect(dom.opened).toEqual([]);
    (el as unknown as FakeNode).remove();
  }, 60_000);
});
