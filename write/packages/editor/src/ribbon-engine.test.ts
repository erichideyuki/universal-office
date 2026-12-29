// The ribbon painted by universal-ui in <universal-write>, without a browser: the whole layout reaches the engine with no item
// lost, and the component gives the engine what it needs (preferences, area) and takes the DOM ribbon when there is none. What is
// drawn and pressed is tested in shared/ui/tools/ribbon-lab/write.mjs.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BarContext, BarHandle, BarItem, CommandRegistry, RibbonConfig, RibbonFactory } from '@universal-office/ui';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { installColorSchemeEnv } from '../../../test-support/color-scheme-env.js';
import { describe as plan, type Source } from '../../../../shared/ui/src/toolbar/engine/describe.js';
import type { Group, Item } from '../../../../shared/ui/src/toolbar/engine/contract.js';
import { Numbers } from '../../../../shared/ui/src/toolbar/engine/numbers.js';
import type { UniversalWriteElement as Editor } from './universal-write.js';
import type { UniversalWriteFontAsset } from './plugins.js';

const FONTS = join(__dirname, '..', 'demo', 'fonts');
const VARIANTS = { regular: 'regular', bold: 'bold', italic: 'italic', boldItalic: 'bolditalic' } as const;
const FONT_ASSETS: UniversalWriteFontAsset[] = Object.entries(VARIANTS).map(([variant, file]) => ({
  family: 'Liberation Sans', variant: variant as UniversalWriteFontAsset['variant'],
  data: new Uint8Array(readFileSync(join(FONTS, `liberationsans-${file}.ttf`))),
}));

/** made with innerHTML, which the false DOM does not read: out of the DOM bars, as a host would do */
const NOT_HERE = ['style:combo', 'font:family', 'font:size', 'tools', 'save'];

let dom: FakeDom;
let Ctor: typeof Editor;
let ed: Editor;
let chrome: typeof import('./chrome.js');

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  dom = installFakeDom();
  // the real u-ripple is of Lit, which the false DOM does not render
  dom.customElements.define('u-ripple', class extends (globalThis as unknown as { HTMLElement: typeof HTMLElement }).HTMLElement {});
  Ctor = (await import('./universal-write.js')).UniversalWriteElement;
  chrome = await import('./chrome.js');
}, 60_000);
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  installColorSchemeEnv();
  ed = new Ctor();
  ed.setAttribute('manual-init', '');
  ed.setAttribute('lang', 'en');
  dom.document.body.appendChild(ed as unknown as FakeNode);
  await ed.initialize({ fonts: FONT_ASSETS });
  await (await import('./chrome-kit.js')).prepareChromeKit(ed);
});
afterEach(() => {
  chrome.teardownChrome(ed);
  (ed as unknown as FakeNode).remove();
  vi.clearAllTimers();
});

/** A ribbon that paints nothing, and what it was made with. */
function stub() {
  const made: { cfg: RibbonConfig; ctx: BarContext; bar: BarHandle; relayouts: number }[] = [];
  const factory: RibbonFactory = (container, cfg, ctx) => {
    const root = document.createElement('div');
    root.className = 'uo-bar uo-ribbon uo-eng';
    container.appendChild(root);
    const one = { cfg, ctx, relayouts: 0, bar: { el: root, sync: () => {}, relayout: () => { one.relayouts++; }, destroy: () => root.remove(), setNotice: () => {} } };
    made.push(one);
    return one.bar;
  };
  return { made, factory };
}
const root = (): ShadowRoot => (ed as unknown as { shadowRoot: ShadowRoot }).shadowRoot;
const setup = (factory: RibbonFactory | null): ReturnType<typeof chrome.setupChrome> => {
  // without `topbar` the element does not build bars of its own besides these
  ed.setAttribute('toolbar', 'ribbon');
  return chrome.setupChrome(ed, root().querySelector<HTMLElement>('.uw-topbar')!, root().querySelector<HTMLElement>('.uw-bottombar')!,
    { topbar: true, bottombar: false, lang: 'en', ribbonEngine: factory });
};

describe('the layout as the engine gets it', () => {
  /** What an item is called: the command, or the id of a menu, a gallery or a widget. */
  const idOf = (it: Exclude<BarItem, '-'>): string => typeof it === 'string' ? it : 'cmd' in it ? it.cmd : 'split' in it ? it.split
    : 'gallery' in it ? it.gallery.id : it.id ?? '?';
  const itemsOf = (cfg: RibbonConfig): string[] => cfg.tabs.flatMap((t) => t.groups.flatMap((g) => (g.cells ?? []).flatMap((c) =>
    (typeof c === 'object' && 'rows' in c ? c.rows.flat() : [c as BarItem]).filter((it): it is Exclude<BarItem, '-'> => it !== '-').map((it) => `${t.id}/${g.id}:${idOf(it)}`))));
  const name = (s: Source): string => s.kind === 'command' ? s.id : s.kind === 'drop' ? s.item.id : s.kind === 'slot' ? idOf(s.item as Exclude<BarItem, '-'>) : '';

  it('14 tabs, 55 groups, and no item is lost', () => {
    const { made, factory } = stub();
    setup(factory);
    const { cfg, ctx } = made[0]!;
    const d = plan(cfg, { registry: ctx.registry, numbers: new Numbers() });
    expect(d.description.tabs.map((t) => t.id)).toEqual(['file', 'home', 'insert', 'design', 'layout', 'references', 'mailings', 'review', 'view',
      'hf-tools', 'table-design', 'table-layout', 'image-tools', 'shape-tools']);
    expect(d.tabs.filter((t) => t.contextual).map((t) => t.id)).toEqual(['hf-tools', 'table-design', 'table-layout', 'image-tools', 'shape-tools']);
    const groups = d.description.tabs.flatMap((t) => ('groups' in t ? t.groups : [])) as Group[];
    expect(groups.length).toBe(55);

    const items = (g: Group): Exclude<Item, 'separator'>[] => g.cells.flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large])).filter((it) => it !== 'separator') as Exclude<Item, 'separator'>[];
    const got = groups.flatMap((g) => items(g).map((it) => `${g.id}:${name(d.sources.get('n' in it ? it.n : it.place)!)}`));
    expect(got).toEqual(itemsOf(cfg));
    expect(got.length).toBeGreaterThan(200);

    // the galleries give and take columns, in the height of the group
    const galleries = groups.flatMap(items).filter((it) => 'place' in it && it.most > it.least);
    expect(galleries.length).toBeGreaterThanOrEqual(3);
    expect(galleries.every((it) => 'tall' in it && it.tall)).toBe(true);
  });

  it('the options of a table are check boxes, and the reviewing pane is one tool with its arrow', () => {
    const { made, factory } = stub();
    setup(factory);
    const { cfg, ctx } = made[0]!;
    const d = plan(cfg, { registry: ctx.registry, numbers: new Numbers() });
    const tools = d.description.tabs.flatMap((t) => ('groups' in t ? t.groups : [])).flatMap((g) => g.cells.flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large])))
      .filter((it) => it !== 'separator' && 'n' in it) as { label: string; icon: string; kind: string }[];
    const kinds = (label: string): string[] => tools.filter((t) => t.label === label).map((t) => t.kind);
    for (const label of ['Header Row', 'Total Row', 'Banded Rows', 'First Column', 'Last Column', 'Banded Columns']) expect([label, kinds(label)]).toEqual([label, ['check']]);
    expect(kinds('Reviewing Pane')).toEqual(['split']);
  });

  it('the policy of the host reaches it: no tool that is not allowed, and a list without its gallery is a plain button', () => {
    ed.setAttribute('formatting-policy', 'template-document');
    const { made, factory } = stub();
    setup(factory);
    const items = itemsOf(made[0]!.cfg);
    expect(items).toContain('home/font:bold');
    expect(items.filter((i) => /^home.*:(sup|sub|font:size|shading)$/.test(i))).toEqual([]);
    const d = plan(made[0]!.cfg, { registry: made[0]!.ctx.registry, numbers: new Numbers() });
    const tools = d.description.tabs.flatMap((t) => ('groups' in t ? t.groups : [])).flatMap((g) => g.cells.flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large])));
    const bullets = tools.find((it) => it !== 'separator' && 'n' in it && name(d.sources.get(it.n)!) === 'list:bullet') as { kind: string };
    expect(bullets.kind).not.toBe('split');
  });
});

describe('what the component gives the engine', () => {
  it('the preferences: kept while the element lives, and `ribbon-look` wins', () => {
    const { made, factory } = stub();
    setup(factory);
    const { prefs } = made[0]!.ctx;
    expect(prefs!.get('ribbonForm')).toBeNull();
    prefs!.set('ribbonForm', 'toolbars');
    prefs!.set('ribbonLook', 'w9x');
    setup(factory); // another language or plugin builds the bars again
    const again = made[1]!.ctx.prefs!;
    expect([again.get('ribbonForm'), again.get('ribbonLook')]).toEqual(['toolbars', 'w9x']);
    ed.setAttribute('ribbon-look', 'winui');
    expect(again.get('ribbonLook')).toBe('winui');
    ed.setAttribute('ribbon-look', 'no such look');
    expect(again.get('ribbonLook')).toBe('w9x');
    again.set('ribbonLook', 'macos'); // chosen in the menu: the attribute goes along
    expect(ed.getAttribute('ribbon-look')).toBe('macos');
  });

  it('the commands of the look are there with the engine only', () => {
    const { made, factory } = stub();
    const reg = (): CommandRegistry => made[made.length - 1]!.ctx.registry;
    const handle = setup(factory);
    expect([reg().supported('ribbon:look:winui'), reg().supported('ribbon:form')]).toEqual([true, true]);
    reg().run('ribbon:look:winui');
    expect(made[0]!.relayouts).toBe(1);
    expect(reg().checked('ribbon:look:winui')).toBe(true);
    handle.look();
    expect(made[0]!.relayouts).toBe(2);
  });

  it('the engine is asked for only when the ribbon is what shows', async () => {
    ed.hiddenCommands = NOT_HERE;
    ed.setAttribute('topbar', '');
    ed.setAttribute('toolbar', 'compact');
    expect(await chrome.prepareRibbonEngine(ed)).toBeNull();
    // here there is no canvas to paint in, so the ribbon has none either, and says nothing
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ed.setAttribute('toolbar', 'ribbon');
    expect(await chrome.prepareRibbonEngine(ed)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('a factory that fails leaves the DOM ribbon', () => {
    ed.hiddenCommands = NOT_HERE;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setup(() => { throw new Error('no'); });
    warn.mockRestore();
    expect(root().querySelector('.uo-ribbon')).not.toBeNull();
    expect(root().querySelector('.uo-eng')).toBeNull();
    expect(root().querySelector('.uo-tab')).not.toBeNull();
  });
});
