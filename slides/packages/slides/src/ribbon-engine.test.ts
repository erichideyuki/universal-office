// The ribbon painted by universal-ui in <universal-slides>, without a browser: the whole layout reaches the engine with no item
// lost, and the component gives the engine what it needs (preferences, area) and takes the DOM ribbon when there is none. What is
// drawn and pressed is tested in shared/ui/tools/ribbon-lab/slides.mjs.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandRegistry, ribbonLookCommands, type BarContext, type BarHandle, type BarItem, type RibbonConfig, type RibbonFactory } from '@universal-office/ui';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../../write/test-support/fake-dom.js';
import { installColorSchemeEnv } from '../../../../write/test-support/color-scheme-env.js';
import { describe as plan, type Source } from '../../../../shared/ui/src/toolbar/engine/describe.js';
import type { Group, Item } from '../../../../shared/ui/src/toolbar/engine/contract.js';
import { Numbers } from '../../../../shared/ui/src/toolbar/engine/numbers.js';
import { iconPath } from '../../../../shared/ui/src/toolbar/engine/icon-path.js';
import type { UniversalSlidesElement as Slides } from './universal-slides.js';

let dom: FakeDom;
let Ctor: typeof Slides;
let el: Slides;
let chrome: typeof import('./chrome.js');

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  dom = installFakeDom();
  Ctor = (await import('./universal-slides.js')).UniversalSlidesElement;
  chrome = await import('./chrome.js');
}, 60_000);
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  installColorSchemeEnv();
  el = new Ctor();
  el.setAttribute('lang', 'en');
  dom.document.body.appendChild(el as unknown as FakeNode);
});
afterEach(() => {
  chrome.teardownChrome(el);
  (el as unknown as FakeNode).remove();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await vi.dynamicImportSettled();
    await Promise.resolve();
    vi.advanceTimersByTime(20);
  }
}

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
const setup = (factory: RibbonFactory | null) => {
  el.setAttribute('toolbar', 'ribbon');
  return chrome.setupChrome(el, { topbar: true, bottombar: true, lang: 'en', ribbonEngine: factory });
};

describe('the layout as the engine gets it', () => {
  /** What an item is called: the command, or the id of a menu, a gallery or a widget. */
  const idOf = (it: Exclude<BarItem, '-'>): string => typeof it === 'string' ? it : 'cmd' in it ? it.cmd : 'split' in it ? it.split
    : 'gallery' in it ? it.gallery.id : it.id ?? '?';
  const itemsOf = (cfg: RibbonConfig): string[] => cfg.tabs.flatMap((t) => t.groups.flatMap((g) => (g.cells ?? []).flatMap((c) =>
    (typeof c === 'object' && 'rows' in c ? c.rows.flat() : [c as BarItem]).filter((it): it is Exclude<BarItem, '-'> => it !== '-').map((it) => `${t.id}/${g.id}:${idOf(it)}`))));

  it('9 tabs, 26 groups, and no item is lost', () => {
    const { made, factory } = stub();
    setup(factory);
    const { cfg, ctx } = made[0]!;
    const numbers = new Numbers();
    const d = plan(cfg, { registry: ctx.registry, numbers });
    expect(d.description.tabs.map((t) => t.id)).toEqual(['file', 'home', 'insert', 'design', 'transitions', 'animations', 'slideshow', 'view', 'shape-format']);
    const groups = d.description.tabs.flatMap((t) => ('groups' in t ? t.groups : [])) as Group[];
    expect(groups.length).toBe(26);

    const name = (s: Source): string => s.kind === 'command' ? s.id : s.kind === 'drop' ? s.item.id : s.kind === 'slot' ? idOf(s.item as Exclude<BarItem, '-'>) : '';
    const got = groups.flatMap((g) => g.cells.flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large])).filter((it): it is Exclude<Item, 'separator'> => it !== 'separator')
      .map((it) => `${g.id}:${name(d.sources.get('n' in it ? it.n : it.place)!)}`));
    expect(got).toEqual(itemsOf(cfg));
    expect(got.length).toBe(73);

    // the fields and the gallery are DOM; everything else is drawn
    const slots = groups.flatMap((g) => g.cells.flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large])).filter((it) => it !== 'separator' && 'place' in it).map((it) => name(d.sources.get((it as { place: number }).place)!)));
    expect(slots).toEqual(['font:family', 'font:size', 'transition:gallery', 'transition:afterField']);
    const gallery = groups.find((g) => g.id === 'transitions/gallery')!.cells[0] as { large: { least: number; most: number; tall: boolean } };
    expect(gallery.large).toMatchObject({ least: 3, most: 8, tall: true });
    // the pill that starts the show and the title stay in the DOM row above
    expect([cfg.title, ...(cfg.trailing ?? [])].map((it) => idOf(it as Exclude<BarItem, '-'>))).toEqual(['title', 'slideshow']);
  });

  it('no two commands of a group have the same icon: over the toolbars it is all that is seen (a menu has its arrow too); and what is on or off without one is a check box', () => {
    const { made, factory } = stub();
    setup(factory);
    const { cfg, ctx } = made[0]!;
    const d = plan(cfg, { registry: ctx.registry, numbers: new Numbers() });
    const tools = (g: Group) => g.cells.flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large])).filter((it) => it !== 'separator' && 'n' in it) as { label: string; icon: string; kind: string }[];
    const groups = d.description.tabs.flatMap((t) => ('groups' in t ? t.groups : [])) as Group[];
    for (const g of groups) {
      const icons = tools(g).filter((t) => t.kind === 'button' || t.kind === 'toggle').map((t) => iconPath(t.icon)).filter((d) => d !== null);
      expect(new Set(icons).size, g.id).toBe(icons.length);
    }
    expect(groups.flatMap(tools).find((t) => t.label === 'On mouse click')).toMatchObject({ kind: 'check', icon: '' });
  });

  it('Shape Format is contextual', () => {
    const { made, factory } = stub();
    setup(factory);
    const d = plan(made[0]!.cfg, { registry: made[0]!.ctx.registry, numbers: new Numbers() });
    expect(d.tabs.filter((t) => t.contextual).map((t) => [t.id, t.contextual!()])).toEqual([['shape-format', false]]);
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
    el.setAttribute('ribbon-look', 'winui');
    expect(again.get('ribbonLook')).toBe('winui');
    el.setAttribute('ribbon-look', 'no such look');
    expect(again.get('ribbonLook')).toBe('w9x');
    again.set('ribbonLook', 'macos'); // chosen in the menu: the attribute goes along
    expect(el.getAttribute('ribbon-look')).toBe('macos');
  });

  it('the commands of the look are there with the engine only', () => {
    const { made, factory } = stub();
    const reg = (): CommandRegistry => made[made.length - 1]!.ctx.registry;
    setup(factory);
    expect([reg().supported('ribbon:look:winui'), reg().supported('ribbon:form')]).toEqual([true, true]);
    const before = made[0]!.relayouts;
    reg().run('ribbon:look:winui');
    expect(made[0]!.relayouts).toBe(before + 1);
    expect(reg().checked('ribbon:look:winui')).toBe(true);
    expect(ribbonLookCommands({ get: () => null, set: () => {} }, () => null).some((c) => c.supports!())).toBe(false);
  });

  it('a factory that fails, or none, leaves the DOM ribbon', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot;
    setup(() => { throw new Error('no'); });
    expect(root.querySelector('.uo-ribbon')).not.toBeNull();
    expect(root.querySelector('.uo-eng')).toBeNull();
    expect(root.querySelector('.uo-tab')).not.toBeNull();
    warn.mockRestore();
    setup(null);
    expect(root.querySelector('.uo-tab')).not.toBeNull();
  });

  it('`ribbon-look` lays the bar out again; `ribbon-engine` builds the bars again', async () => {
    el.setAttribute('toolbar', 'ribbon');
    el.setAttribute('ribbon-engine', 'dom');
    el.setAttribute('topbar', '');
    await settle();
    const root = (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot;
    const first = root.querySelector('.uo-ribbon');
    expect(first).not.toBeNull();
    el.setAttribute('ribbon-look', 'winui');
    await settle();
    expect(root.querySelector('.uo-ribbon')).toBe(first);
    el.removeAttribute('ribbon-engine');
    await settle();
    expect(root.querySelector('.uo-ribbon')).not.toBe(first);
  });
});
