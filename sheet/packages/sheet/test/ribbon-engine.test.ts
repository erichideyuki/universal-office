// The ribbon of the Sheet as the engine of universal-ui is told of it: the real layout and the real commands go through the pure
// parts of the adapter (describe, state, menus) with nothing lost. What is painted is tested in Chrome
// (shared/ui/tools/ribbon-lab/sheet.mjs), and the element without an engine, which has the DOM ribbon, in chrome.test.ts.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CommandRegistry, ribbonLookCommands, RIBBON_FORM_ID, RIBBON_LOOK_IDS, type BarContext, type BarItem, type MenuItem, type RibbonConfig } from '@universal-office/ui';
import { describe as describeRibbon, type Described } from '../../../../shared/ui/src/toolbar/engine/describe.js';
import { RibbonState } from '../../../../shared/ui/src/toolbar/engine/state.js';
import { menuLines } from '../../../../shared/ui/src/toolbar/engine/menu-lines.js';
import { Numbers } from '../../../../shared/ui/src/toolbar/engine/numbers.js';
import { installFakeDom } from '../../../../write/test-support/fake-dom.js';
import type { WidgetEnv } from '../src/chrome-widgets.js';

let cfg: RibbonConfig;
let reg: CommandRegistry;
let described: Described;
let painted = true;

/** An element with every method, and the state the predicates read. */
function stub(): unknown {
  const facts: Record<string, unknown> = {
    activeSheet: 0, showGridlines: true, bottombar: true, hasClipboard: false, filterRange: null, formatPainterMode: 'off', frozenPanes: { rows: 0, cols: 0 },
    getSheetNames: () => ['A', 'B'], getSheetStates: () => ['visible', 'visible'], getTabColors: () => [], getZoom: () => 1, canUndo: () => false, canRedo: () => true,
    getCellFormat: () => ({ bold: true, fontSize: 11, fontName: 'Arial', numFmtCode: 'General', indent: 0, merged: false, rotation: 0 }),
    getPageSetup: () => ({ landscape: false, margins: [0.7, 0.7, 0.75, 0.75, 0.3, 0.3], paper: 9 }), getSheetProtection: () => ({ on: false }),
    hasAttribute: () => true, getAttribute: () => null,
  };
  return new Proxy(facts, { get: (o, k) => (k in o ? o[k as string] : () => undefined) });
}

beforeAll(async () => {
  installFakeDom();
  const { registerSheetCommands } = await import('../src/chrome-commands.js');
  const { ribbonLayout } = await import('../src/chrome-layout.js');
  reg = new CommandRegistry('en');
  const el = stub();
  const app = { lastFontColor: '#C00000', lastFill: '#FFFF00', borderColor: '#000000', accent: 'green', prefs: { get: () => null, set: () => undefined }, ui: { L: {} } };
  const ctl = new Proxy({}, { get: (_, k) => (k === 'toolbarMode' ? () => 'ribbon' : () => true) });
  registerSheetCommands(reg, el as never, app as never, ctl as never);
  const bar = { el: { classList: { contains: () => painted } } };
  reg.add(...ribbonLookCommands({ get: () => null, set: () => undefined }, () => bar as never));
  const ctx = { registry: reg, lang: 'en', layer: null, after: () => undefined } as unknown as BarContext;
  cfg = ribbonLayout({ el, app, ctl, root: null, applyTheme: () => undefined } as unknown as WidgetEnv, ctx);
  described = describeRibbon(cfg, { registry: reg, numbers: new Numbers(), name: 'Ribbon' });
});
afterAll(() => { vi.unstubAllGlobals(); });

/** The `data-a` of each item of the layout, and of its menu. */
function declared(it: BarItem): string[] {
  if (typeof it === 'string') return [it];
  if ('cmd' in it) return [it.cmd];
  if ('split' in it) return [it.split, `${it.split}:menu`];
  if ('widget' in it) return [`widget ${it.id}`];
  if ('gallery' in it) return [`gallery:${it.gallery.id}`];
  return [it.id];
}

const tab = (id: string): { groups: { id: string; cells: unknown[]; launcher?: number }[] } => described.description.tabs.find((t) => t.id === id) as never;

describe('the ribbon of the Sheet in the engine', () => {
  it('has the 9 tabs and the 22 groups of the layout, in their order', () => {
    expect(described.description.tabs.map((t) => t.id)).toEqual(cfg.tabs.map((t) => t.id));
    expect(described.description.tabs).toHaveLength(9);
    const groups = cfg.tabs.flatMap((t) => t.groups.map((g) => `${t.id}/${g.id}`));
    expect(described.tabs.flatMap((t) => t.groups.map((g) => g.id))).toEqual(groups);
    expect(groups).toHaveLength(22);
    expect(described.description.tabs[0]).toMatchObject({ id: 'file', menu: expect.any(Number) });
  });

  it('loses no item: each one is a tool or a slot, in the group where it was declared', () => {
    let items = 0;
    for (const t of cfg.tabs) for (const g of t.groups) {
      const plan = described.tabs.find((x) => x.id === t.id)!.groups.find((x) => x.id === `${t.id}/${g.id}`)!;
      const wanted = (g.cells ?? []).flatMap((c) => (typeof c === 'object' && 'rows' in c ? c.rows.flat() : [c])).map((it) => declared(it)[0]!);
      const got = plan.items.map((n) => {
        const s = described.sources.get(n)!;
        return s.kind === 'slot' && 'widget' in s.item ? `widget ${s.item.id}` : s.a;
      });
      expect(got, plan.id).toEqual(wanted);
      items += got.length;
    }
    expect(items).toBeGreaterThan(70);
  });

  it('keeps in the DOM only the fields: font, size and format of the number', () => {
    const slots = [...described.sources.values()].filter((s) => s.kind === 'slot').map((s) => s.key);
    expect(slots).toEqual(['home/font/font:family', 'home/font/font:size', 'home/number/numfmt:combo']);
  });

  it('every command of the layout exists, and has a name', () => {
    for (const s of described.sources.values()) if (s.kind === 'command') expect(reg.label(s.id), s.id).not.toBe('');
  });

  it('the groups with a dialog have its launcher', () => {
    const launchers = cfg.tabs.flatMap((t) => t.groups.filter((g) => g.launcher).map((g) => `${t.id}/${g.id}`));
    expect(launchers).toEqual(['home/font', 'home/alignment', 'home/number', 'pageLayout/pageSetup', 'pageLayout/sheetOptions']);
    for (const id of launchers) expect(tab(id.split('/')[0]!).groups.find((g) => g.id === id)?.launcher, id).toBeTypeOf('number');
  });

  it('the first state: what is on, what is disabled, and nothing more to say after it', () => {
    const state = new RibbonState(described, reg);
    const first = state.first();
    expect(first.tab).toBe('home');
    const tools = first.tabs.flatMap((t) => ('groups' in t ? t.groups : [])).flatMap((g) => g.cells).flatMap((c) => ('rows' in c ? c.rows.flat() : [c.large]));
    const tool = (id: string): Record<string, unknown> => tools.find((x) => x !== 'separator' && 'n' in x && described.sources.get(x.n)?.a === id) as never;
    expect(tool('bold')).toMatchObject({ kind: 'toggle', on: true });
    expect(tool('filter:clear')).toMatchObject({ enabled: false });
    expect(tool('fillColor')).toMatchObject({ kind: 'split', swatch: '#ffff00' });
    state.diff();
    expect(state.diff()).toEqual([]);
  });

  it('the plain menus are drawn, and those with a grid of colours are of the DOM', () => {
    const numbers = new Numbers();
    const drawn: string[] = [], dom: string[] = [];
    for (const s of described.sources.values()) if (s.kind === 'drop' || s.kind === 'menu') {
      (menuLines(s.menu, { registry: reg, numbers, place: numbers.place(s.key), width: 1200 }) ? drawn : dom).push(s.a);
    }
    expect(dom.sort()).toEqual(['accent', 'fillColor:menu', 'fontColor:menu']);
    // these are drawn, and only their submenu with colours is of the DOM
    expect(drawn).toEqual(expect.arrayContaining(['borders:bottom:menu', 'format:menu']));
    expect(drawn).toEqual(expect.arrayContaining(['file', 'paste:menu', 'merge:center:menu', 'theme', 'toolbarMode']));
  });

  it('the menu of the toolbar has the form and the looks while the engine paints, and only then', () => {
    const menu = [...described.sources.values()].find((s) => s.kind === 'drop' && s.a === 'toolbarMode') as { menu: () => string[] };
    const ids = (items: MenuItem[]): unknown[] => items.map((x) => (x.sep ? '-' : x.submenu ? [x.id, ...ids(x.submenu as MenuItem[])] : x.id));
    expect(ids(reg.resolve(menu.menu()))).toEqual(['toolbar:compact', 'toolbar:ribbon', '-', RIBBON_FORM_ID, ['ribbonLook', ...RIBBON_LOOK_IDS]]);
    painted = false;
    expect(ids(reg.resolve(menu.menu()))).toEqual(['toolbar:compact', 'toolbar:ribbon']);
    painted = true;
  });
});
