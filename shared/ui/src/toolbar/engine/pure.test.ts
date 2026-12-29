// The parts of the adapter that need neither a page nor the module: description, state, menus and icons.
import { describe as suite, expect, it, vi } from 'vitest';
import { CommandRegistry } from '../commands.js';
import { SYMBOLS } from '../symbols.js';
import type { BarContext, BarGroup, BarItem, BarWidget, Command, MenuItem, RibbonConfig, RibbonTab } from '../types.js';
import { ABI, FIRST_ENTRY, FIRST_PLACE, LAST_ENTRY, type Group, type Item, type MenuLine, type Slot, type Tool } from './contract.js';
import { describe, type DescribeOptions, type SlotSource } from './describe.js';
import { iconPath } from './icon-path.js';
import { contrast, readable } from './look.js';
import { menuLines, type MenuLinesOptions } from './menu-lines.js';
import { Numbers } from './numbers.js';
import { hexColor, RibbonState, type StateHooks } from './state.js';

const cmd = (id: string, more: Partial<Command> = {}): Command => ({ id, label: id, icon: 'format_bold', run: () => {}, ...more });
const registry = (...cmds: Command[]): CommandRegistry => new CommandRegistry('pt').add(...cmds);
const widget = (_: BarContext): BarWidget => ({ el: {} as HTMLElement });

const tab = (id: string, items: BarItem[], more: Partial<RibbonTab> = {}): RibbonTab =>
  ({ id, label: id, groups: [{ id: 'g', label: 'Group', cells: [{ rows: [items] }] }], ...more });

const setup = (cfg: RibbonConfig, reg: CommandRegistry, more: Partial<DescribeOptions> = {}, hooks: StateHooks = {}) => {
  const numbers = new Numbers();
  const d = describe(cfg, { registry: reg, numbers, ...more });
  return { numbers, d, state: new RibbonState(d, reg, hooks), n: (id: string) => numbers.command(id), p: (key: string) => numbers.place(key) };
};
const groupsOf = (t: unknown): Group[] => (t as { groups: Group[] }).groups;
/** The only item of a tab with one group, one cell and one item. */
const only = (item: BarItem, reg: CommandRegistry, direct = false, more: Partial<DescribeOptions> = {}): Item => {
  const s = setup({ tabs: [{ id: 't', label: 't', groups: [{ id: 'g', label: 'Group', cells: [direct ? item : { rows: [[item]] }] }] }] }, reg, more);
  const c = groupsOf(s.d.description.tabs[0])[0]!.cells[0]!;
  return 'large' in c ? c.large : c.rows[0]![0]!;
};

suite('names and tabs', () => {
  it('a split tool has the names it is given for the menu bar, in the language of the bar', () => {
    const reg = registry(cmd('fill'));
    const plain = only({ split: 'fill', menu: [] }, reg) as Tool;
    expect('entryLabel' in plain || 'menuLabel' in plain).toBe(false);
    expect(only({ split: 'fill', menu: [], entryLabel: { en: 'Borders', pt: 'Bordas' }, menuLabel: { en: 'Colors', pt: 'Cores' } }, reg)).toMatchObject({ kind: 'split', label: 'fill', entryLabel: 'Bordas', menuLabel: 'Cores' });
  });

  it('a tab that is only there sometimes says so', () => {
    const s = setup({ tabs: [tab('a', ['x']), tab('b', ['x'], { contextual: () => false })] }, registry(cmd('x')));
    expect(s.d.description.tabs.map((t) => t.contextual)).toEqual([undefined, true]);
  });
});

suite('numbers', () => {
  it('a command has one number, a place its own, and each tells what it is', () => {
    const n = new Numbers();
    expect([n.command('a'), n.command('b'), n.command('a')]).toEqual([1, 2, 1]);
    expect([n.place('x'), n.place('y'), n.place('x')]).toEqual([FIRST_PLACE, FIRST_PLACE + 1, FIRST_PLACE]);
    expect([n.commandId(2), n.commandId(3), n.placeKey(FIRST_PLACE + 1), n.placeKey(1)]).toEqual(['b', undefined, 'y', undefined]);
    expect(ABI).toBe(1);
  });

  it('a menu told again forgets its entries, and those of another one stand', () => {
    const n = new Numbers(), a = vi.fn(), b = vi.fn();
    const first = n.openMenu(1)(a);
    const other = n.openMenu(2)(b);
    expect([first, other]).toEqual([FIRST_ENTRY, FIRST_ENTRY + 1]);
    const again = n.openMenu(1)(a);
    expect(n.picked(first)).toBeUndefined();
    expect(n.picked(other)).toBe(b);
    expect(n.picked(again)).toBe(a);
    expect(again).toBeLessThanOrEqual(LAST_ENTRY);
    n.forgetMenus();
    expect(n.picked(again)).toBeUndefined();
  });
});

suite('look', () => {
  it('a colour that is on two backgrounds is read on both', () => {
    for (const [color, backs] of [['#dfbbdf', ['#2b2b2d', '#636366']], ['#735676', ['#c0c0c0']], ['#7d5260', ['#ffffff', '#f5f5f5']]] as [string, string[]][]) {
      for (const back of backs) expect(contrast(readable(color, ...backs), back), `${color} on ${back}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('a colour is changed only as much as it takes to be read', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21);
    expect(contrast('#ffb59c', '#ffffff')).toBeLessThan(2);
    expect(readable('#7d5260', '#ffffff')).toBe('#7d5260');
    for (const back of ['#ffffff', '#c0c0c0', '#2b2b2d', '#000000', '#808080']) for (const color of ['#7d5260', '#efb8c8', '#ffff00']) {
      expect(contrast(readable(color, back), back), `${color} on ${back}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

suite('icon-path', () => {
  it('a symbol is its data; an unknown name is none, not even one every object has', () => {
    expect(iconPath('format_bold')).toBe(SYMBOLS['format_bold']);
    expect([iconPath(undefined), iconPath(''), iconPath('nothing_like_it'), iconPath('constructor')]).toEqual([null, null, null, null]);
  });

  it('raw paths are put together, and a first point written m stays absolute', () => {
    expect(iconPath('<path d="M160-80v-800Z"/><path d="M1 2h3z"/>')).toBe('M160-80v-800ZM1 2h3z');
    expect(iconPath('<path d="M1 1h1z"/> <path fill="currentColor" d=\'m5 6h3z\'></path>')).toBe('M1 1h1zM0 0m5 6h3z');
  });

  it('strokes, colours and other shapes are not an icon of the engine', () => {
    for (const raw of [
      '<path d="M0 0h1" fill="none" stroke="red"/>', '<path d="M0 0h1z" fill="#ff0000"/>', '<rect width="1" height="1"/>',
      '<path d="M0 0h1z"/><circle r="2"/>', '<g><path d="M0 0h1z"/></g>', '<path/>', '<path d=""/>', '<path d="L1 1"/>',
      '<path d="M0 0h1z" transform="scale(2)"/>', '<path d="M0 0 url(x)"/>', '<',
    ]) expect(iconPath(raw), raw).toBeNull();
  });

  it('every symbol of the bars can be painted', () => {
    for (const [name, d] of Object.entries(SYMBOLS)) expect(iconPath(`<path d="${d}"/>`), name).not.toBeNull();
  });
});

suite('describe: each kind of item', () => {
  it('a command is a button, and a toggle when it can be checked', () => {
    const reg = registry(cmd('cut', { label: { en: 'Cut', pt: 'Recortar' }, tip: 'Cuts it', shortcut: 'Ctrl+X' }), cmd('bold', { isChecked: () => true }));
    expect(only('cut', reg)).toEqual({ n: 1, kind: 'button', size: 0, icon: 'format_bold', label: 'Recortar', tip: 'Cuts it', shortcut: 'Ctrl+X' });
    expect(only({ cmd: 'bold', label: true, icon: 'format_italic' }, reg)).toEqual({ n: 1, kind: 'toggle', size: 1, icon: 'format_italic', label: 'bold' });
  });

  it('a direct cell is large, unless it asks to be small; in a row, large is only the text', () => {
    const reg = registry(cmd('a'));
    const cells = (item: BarItem) => groupsOf(setup({ tabs: [{ id: 't', label: 't', groups: [{ id: 'g', label: 'g', cells: [item] }] }] }, reg).d.description.tabs[0])[0]!.cells;
    expect(cells('a')).toMatchObject([{ large: { size: 2 } }]);
    expect(cells({ cmd: 'a', size: 'small' })).toMatchObject([{ rows: [[{ size: 0 }]] }]);
    expect(only({ cmd: 'a', size: 'large' }, reg)).toMatchObject({ size: 1 });
    expect(only({ cmd: 'a', size: 'large', label: false }, reg)).toMatchObject({ size: 0 });
  });

  it('a split has the number of its command and a place for its menu', () => {
    const reg = registry(cmd('paste', { isChecked: () => false }));
    expect(only({ split: 'paste', menu: [] }, reg, true)).toMatchObject({ n: 1, kind: 'split', menu: FIRST_PLACE, size: 2 });
    const s = setup({ tabs: [tab('home', [{ split: 'paste', menu: ['paste'], label: true }])] }, reg);
    expect(s.d.sources.get(s.p('home/g/paste:menu'))).toMatchObject({ kind: 'menu', a: 'paste:menu', menu: ['paste'] });
    expect(s.d.sources.get(1)).toMatchObject({ kind: 'command', id: 'paste', a: 'paste' });
  });

  it('a menu with an icon is a drop, whose number is its place', () => {
    const reg = registry();
    const item: BarItem = { id: 'zoom', label: { en: 'Zoom', pt: 'Zoom' }, icon: 'zoom_in', menu: ['x'], showLabel: true };
    expect(only(item, reg)).toEqual({ n: FIRST_PLACE, kind: 'drop', menu: FIRST_PLACE, size: 1, icon: 'zoom_in', label: 'Zoom' });
    const s = setup({ tabs: [tab('view', [item])] }, reg);
    expect(s.d.sources.get(s.p('view/g/zoom'))).toMatchObject({ kind: 'drop', a: 'zoom', menu: ['x'] });
  });

  it('what the engine cannot paint is a slot', () => {
    const reg = registry(cmd('drawn', { icon: '<circle r="3"/>' }));
    const menu = { id: 'm', label: 'Mode', menu: [] };
    const slots: BarItem[] = [
      'drawn', { split: 'drawn', menu: [] }, { ...menu, icon: 'zoom_in', text: () => '100%' }, menu,
      { ...menu, icon: 'not_a_symbol' }, { widget, id: 'font' }, { widget },
    ];
    for (const item of slots) {
      expect(only(item, reg)).toMatchObject({ place: FIRST_PLACE, tall: false });
      expect(only(item, reg, true)).toMatchObject({ place: FIRST_PLACE, tall: true });
    }
    expect(only({ widget }, reg)).toMatchObject({ label: 'Group' });
    expect(only('drawn', reg)).toMatchObject({ label: 'drawn' });
  });

  it('without an icon it is its text, and a check box when it is on or off; a large one is a slot', () => {
    const reg = registry(cmd('plain', { icon: undefined }), cmd('option', { icon: undefined, isChecked: () => true }), cmd('odd', { icon: 'not_a_symbol' }));
    expect(only('plain', reg)).toMatchObject({ kind: 'button', size: 1, icon: '', label: 'plain' });
    expect(only({ cmd: 'option', label: false }, reg)).toMatchObject({ kind: 'check', size: 1, icon: '' });
    // the DOM ribbon shows nothing for a name it does not have
    expect(only('odd', reg)).toMatchObject({ kind: 'button', size: 1, icon: '' });
    expect(only('plain', reg, true)).toMatchObject({ place: FIRST_PLACE, label: 'plain', tall: true });
  });

  it('a group says how much it is kept: its priority in the DOM ribbon', () => {
    const groups = [{ id: 'a', label: 'A', prio: 8, cells: ['x'] }, { id: 'b', label: 'B', cells: ['x'] }];
    const s = setup({ tabs: [{ id: 't', label: 't', groups }] }, registry(cmd('x')));
    expect(groupsOf(s.d.description.tabs[0]).map((g) => g.keep)).toEqual([8, 5]);
  });

  it('a gallery is an elastic slot, from the fewest to the most columns', () => {
    const gallery = { id: 'styles', label: 'Styles', items: () => [], render: () => {}, onPick: () => {}, tile: { w: 80, h: 60 } };
    expect(only({ gallery }, registry(), true)).toEqual({ place: FIRST_PLACE, label: 'Styles', tall: true, base: 33, step: 82, least: 3, most: 7, small: 120 });
    expect(only({ gallery: { ...gallery, minCols: 5, maxCols: 4 } }, registry(), true)).toMatchObject({ least: 4, most: 4 });
  });

  it('a measured slot has its own size, and one that was not measured the estimate', () => {
    const size = { base: 140, step: 0, least: 0, most: 0, small: 90 };
    const asked: SlotSource[] = [];
    const measure = (s: SlotSource) => { asked.push(s); return s.key.endsWith('font') ? size : undefined; };
    expect(only({ widget, id: 'font' }, registry(), false, { measure })).toMatchObject(size);
    expect((only({ widget }, registry(), true, { measure }) as Slot).base).toBeGreaterThan(0);
    expect(asked.map((s) => [s.key, s.size])).toEqual([['t/g/font', 'small'], ['t/g/0/0/0', 'large']]);
  });

  it('a slot tells its item, its key by place when it has no id, and what data-a said', () => {
    const cells = [{ widget }, { rows: [['b'], [{ widget }, { widget, id: 'size' }, { widget, id: 'size' }]] }];
    const s = setup({ tabs: [{ id: 't', label: 't', groups: [{ id: 'g', label: 'g', cells }] }] }, registry(cmd('b', { icon: '<circle r="3"/>' })));
    const slots = [...s.d.sources.values()].filter((x) => x.kind === 'slot');
    expect(slots.map((x) => x.key)).toEqual(['t/g/0/0/0', 't/g/b', 't/g/1/1/0', 't/g/size', 't/g/1/1/2']);
    expect(slots[1]).toMatchObject({ a: 'b', item: { cmd: 'b' }, size: 'small' });
    expect(s.d.tabs[0]!.groups[0]!.items).toEqual(slots.map((x) => x.n));
  });
});

suite('describe: tabs and groups', () => {
  it('ids, launchers, icons, a tab of a menu, and the choices of the app', () => {
    const reg = registry(cmd('a'), cmd('dlg'));
    const s = setup({
      tabs: [
        { id: 'file', label: 'File', groups: [], menu: ['a'] },
        { id: 'home', label: 'Home', groups: [
          { id: 'one', label: 'One', icon: 'link', launcher: 'dlg', items: ['a'] },
          { id: 'two', label: 'Two', cells: ['a'] },
          { id: 'empty', label: 'Empty', launcher: 'dlg', cells: [{ rows: [[]] }] },
        ] },
        { id: 'bare', label: 'Bare', groups: [] },
      ],
    }, reg, { name: 'Ribbon', form: 1, locked: true, places: 'top=home/one', loose: false });
    expect(s.d.description).toMatchObject({ name: 'Ribbon', form: 1, locked: true, tab: '', places: 'top=home/one', firstPlaces: '', docks: ['top'], loose: false });
    const [file, home, ...rest] = s.d.description.tabs;
    expect(rest).toEqual([]);
    expect(file).toEqual({ id: 'file', label: 'File', menu: s.p('file') });
    expect(s.d.sources.get(s.p('file'))).toMatchObject({ kind: 'menu', menu: ['a'] });
    expect(groupsOf(home).map((g) => [g.id, g.icon, g.launcher])).toEqual([['home/one', 'link', s.n('dlg')], ['home/two', 'more_horiz', undefined]]);
  });

  it('a launcher shows what it shows in the DOM ribbon, unless that is only the name of its group', () => {
    const reg = registry(cmd('a'), cmd('font', { label: 'Font settings', shortcut: 'Ctrl+D' }), cmd('par', { label: 'Par', tip: 'Paragraph settings' }), cmd('clip', { label: 'Clipboard', shortcut: 'Ctrl+K' }));
    const group = (id: string, label: string, launcher?: string): BarGroup => ({ id, label, items: ['a'], ...(launcher ? { launcher } : {}) });
    const s = setup({ tabs: [{ id: 't', label: 't', groups: [group('f', 'Font', 'font'), group('p', 'Paragraph', 'par'), group('c', 'Clipboard', 'clip'), group('n', 'None')] }] }, reg);
    expect(groupsOf(s.d.description.tabs[0]).map((g) => [g.launcherTip, g.launcherShortcut])).toEqual([
      ['Font settings', 'Ctrl+D'], ['Paragraph settings', undefined], [undefined, 'Ctrl+K'], [undefined, undefined],
    ]);
  });

  it('the same command in two places has one number; the same menu has two', () => {
    const drop: BarItem = { id: 'layout', label: 'Layout', icon: 'link', menu: [] };
    const s = setup({ tabs: [tab('home', ['a', drop]), tab('design', ['a', drop])] }, registry(cmd('a')));
    const [a, b] = s.d.description.tabs.map((t) => (groupsOf(t)[0]!.cells[0] as { rows: Tool[][] }).rows[0]!);
    expect(a![0]!.n).toBe(b![0]!.n);
    expect(a![1]!.n).not.toBe(b![1]!.n);
  });

  it('a group and a tab that repeat an id keep one of their own', () => {
    const g = { id: 'g', label: 'g', items: ['a'] };
    const s = setup({ tabs: [{ id: 't', label: 't', groups: [g, g] }, { id: 't', label: 't', groups: [g] }] }, registry(cmd('a')));
    expect(s.d.description.tabs.map((t) => [t.id, groupsOf(t).map((x) => x.id)])).toEqual([['t', ['t/g', 't/g~2']], ['t~2', ['t~2/g']]]);
  });
});

suite('state', () => {
  it('the first description has the state of now, and then nothing is different', () => {
    const reg = registry(
      cmd('on', { isChecked: () => true }), cmd('off', { isEnabled: () => false }), cmd('gone', { supports: () => false }),
      cmd('color', { color: () => '#F00' }),
    );
    const s = setup({ tabs: [tab('home', ['on', 'off', 'gone', 'color', { widget }]), tab('dead', ['gone'])] }, reg, {}, { slotVisible: () => false });
    const d = s.state.first();
    const [on, off, gone, color, slot] = (groupsOf(d.tabs[0])[0]!.cells[0] as { rows: Tool[][] }).rows[0]!;
    expect([on!.on, off!.enabled, gone!.hidden, color!.swatch, slot!.hidden]).toEqual([true, false, true, '#ff0000', true]);
    expect(d.tab).toBe('home');
    expect(d.tabs[0]!.hidden).toBeUndefined();
    expect([d.tabs[1]!.hidden, groupsOf(d.tabs[1])[0]!.hidden]).toEqual([true, true]);
    expect(s.state.diff()).toEqual([]);
    // what was declared is not written over
    expect(JSON.stringify(s.d.description)).not.toContain('hidden');
  });

  it('only what changed is told, once, and a command of two places is asked once', () => {
    let ok = true;
    const enabled = vi.fn(() => ok);
    const s = setup({ tabs: [tab('one', ['a']), tab('two', ['a', 'b'])] }, registry(cmd('a', { isEnabled: enabled }), cmd('b')));
    s.state.first();
    enabled.mockClear();
    ok = false;
    expect(s.state.diff()).toEqual([{ op: 'enabled', n: s.n('a'), v: false }]);
    expect(enabled).toHaveBeenCalledTimes(1);
    expect(s.state.diff()).toEqual([]);
  });

  it('a toggle the document refuses is said again after a run', () => {
    let on = false;
    const s = setup({ tabs: [tab('t', ['bold'])] }, registry(cmd('bold', { isChecked: () => on })));
    s.state.first();
    expect(s.state.diff()).toEqual([]);
    s.state.forget(s.n('bold'));
    expect(s.state.diff()).toEqual([{ op: 'on', n: s.n('bold'), v: false }]);
    expect(s.state.diff()).toEqual([]);
    on = true;
    expect(s.state.diff()).toEqual([{ op: 'on', n: s.n('bold'), v: true }]);
    s.state.forget(12345);
  });

  it('a menu button and a colour follow too', () => {
    let on = false, ok = true, css: string | undefined = 'rgb(1, 2, 255)', there = true;
    const drop: BarItem = { id: 'd', label: 'd', icon: 'link', menu: [], isChecked: () => on, isEnabled: () => ok, supports: () => there };
    const s = setup({ tabs: [tab('t', ['c', drop])] }, registry(cmd('c', { color: () => css })));
    s.state.first();
    on = true; ok = false; css = undefined;
    const p = s.p('t/g/d');
    expect(s.state.diff()).toEqual([
      { op: 'swatch', n: s.n('c'), v: null }, { op: 'enabled', n: p, v: false }, { op: 'on', n: p, v: true },
    ]);
    there = false;
    expect(s.state.diff()).toEqual([{ op: 'toolShown', n: p, v: false }]);
  });

  it('a predicate that throws stops nothing else', () => {
    let broken = false;
    const boom = (): never => { throw new Error('boom'); };
    const maybe = <T>(v: T) => (): T => (broken ? boom() : v);
    const gallery = { id: 'g', label: 'g', items: () => [], render: () => {}, onPick: () => {}, tile: { w: 1, h: 1 }, supports: maybe(true) };
    let last = true;
    const s = setup({ tabs: [
      tab('t', ['s', 'c', { id: 'd', label: 'd', icon: 'link', menu: [], isEnabled: maybe(true), isChecked: maybe(true) }, { gallery }, 'last']),
      tab('ctx', ['last'], { contextual: maybe(true) }),
    ] }, registry(
      cmd('s', { supports: maybe(true) }), cmd('c', { isEnabled: maybe(true), isChecked: maybe(true), color: maybe('#000000') }),
      cmd('last', { isEnabled: () => last }),
    ));
    s.state.first();
    broken = true;
    last = false;
    const ops = s.state.diff();
    expect(ops).toContainEqual({ op: 'enabled', n: s.n('last'), v: false });
    expect(ops).toContainEqual({ op: 'toolShown', n: s.n('s'), v: false });
    expect(ops).toContainEqual({ op: 'on', n: s.n('c'), v: false });
    expect(ops).toContainEqual({ op: 'swatch', n: s.n('c'), v: null });
    expect(ops).toContainEqual({ op: 'enabled', n: s.p('t/g/d'), v: false });
    expect(ops).toContainEqual({ op: 'toolShown', n: s.p('t/g/g'), v: false });
    expect(ops).toContainEqual({ op: 'tabShown', id: 'ctx', v: false });
    const bad = setup({ tabs: [tab('t', [{ widget }, 'last'])] }, registry(cmd('last')), {}, { slotVisible: boom, color: boom });
    expect(() => bad.state.first()).not.toThrow();
  });

  it('a launcher alone keeps no group, and its own state is said after the first description', () => {
    let there = true;
    const reg = registry(cmd('a', { supports: () => there }), cmd('dlg', { isEnabled: () => false }), cmd('b'));
    const s = setup({ tabs: [{ id: 't', label: 't', groups: [
      { id: 'g', label: 'g', launcher: 'dlg', items: ['a'] }, { id: 'h', label: 'h', items: ['b'] },
    ] }] }, reg);
    s.state.first();
    expect(s.state.diff()).toEqual([{ op: 'enabled', n: s.n('dlg'), v: false }]);
    expect(s.state.diff()).toEqual([]);
    there = false;
    expect(s.state.diff()).toEqual([{ op: 'toolShown', n: s.n('a'), v: false }, { op: 'groupShown', id: 't/g', v: false }]);
  });
});

suite('state: contextual tabs', () => {
  const contextual = (first: Record<string, boolean> = {}) => {
    const is: Record<string, boolean> = { table: false, picture: false, home: true, ...first };
    const s = setup({ tabs: [
      { id: 'file', label: 'File', groups: [], menu: [] }, tab('home', ['h']), tab('insert', ['i']),
      tab('table', ['i'], { contextual: () => is['table']! }), tab('picture', ['i'], { contextual: () => is['picture']! }),
    ] }, registry(cmd('h', { supports: () => is['home']! }), cmd('i')));
    return { ...s, is };
  };

  it('one that surfaces is chosen, after what is shown; the last one when there are two', () => {
    const { state, is } = contextual();
    const d = state.first();
    expect([d.tab, d.tabs.map((t) => !t.hidden)]).toEqual(['home', [true, true, true, false, false]]);
    is['table'] = is['picture'] = true;
    expect(state.diff()).toEqual([
      { op: 'tabShown', id: 'table', v: true }, { op: 'tabShown', id: 'picture', v: true }, { op: 'tab', id: 'picture' },
    ]);
    expect(state.tab).toBe('picture');
  });

  it('when the chosen one goes, the first normal tab is; when another one goes, nothing is chosen', () => {
    const { state, is } = contextual({ table: true });
    // already there when the ribbon is made: it does not take the place of the first tab
    expect(state.first().tab).toBe('home');
    state.tabChosen('insert');
    is['table'] = false;
    expect(state.diff()).toEqual([{ op: 'tabShown', id: 'table', v: false }]);
    is['table'] = true;
    expect(state.diff().at(-1)).toEqual({ op: 'tab', id: 'table' });
    is['table'] = false;
    expect(state.diff().at(-1)).toEqual({ op: 'tab', id: 'home' });
  });

  it('one that surfaces while the chosen one goes wins; a normal tab that goes gives its place to the next', () => {
    const { state, is } = contextual();
    state.first();
    is['table'] = true;
    state.diff();
    is['table'] = false; is['picture'] = true;
    expect(state.diff().at(-1)).toEqual({ op: 'tab', id: 'picture' });
    state.tabChosen('home');
    is['home'] = false;
    expect(state.diff().at(-1)).toEqual({ op: 'tab', id: 'insert' });
  });

  it('a first tab the app asks for is used only while it is in sight', () => {
    const reg = registry(cmd('a'), cmd('no', { supports: () => false }));
    const tabs = [tab('one', ['a']), tab('two', ['a']), tab('three', ['no'])];
    expect(setup({ tabs }, reg, { tab: 'two' }).state.first().tab).toBe('two');
    expect(setup({ tabs }, reg, { tab: 'three' }).state.first().tab).toBe('one');
    expect(setup({ tabs: [tab('three', ['no'])] }, reg).state.first().tab).toBe('');
  });
});

suite('colours', () => {
  it('hex and rgb() are read, what is not seen is none', () => {
    expect(['#abc', '#AABBCC', '#aabbcc80', ' rgb(255, 0, 16) ', 'rgb(1 2 3 / 50%)', 'rgba(1,2,3,.5)'].map(hexColor))
      .toEqual(['#aabbcc', '#aabbcc', '#aabbcc', '#ff0010', '#010203', '#010203']);
    expect(['', 'red', 'var(--x)', '#12345', '#abc0', '#aabbcc00', 'rgba(0, 0, 0, 0)', 'transparent'].map(hexColor)).toEqual(Array(8).fill(null));
  });
});

suite('menu-lines', () => {
  const PLACE = FIRST_PLACE;
  const lines = (source: Parameters<typeof menuLines>[0], reg = registry(), more: Partial<MenuLinesOptions> = {}): { out: MenuLine[] | null; numbers: Numbers } => {
    const numbers = new Numbers();
    return { out: menuLines(source, { registry: reg, numbers, place: PLACE, width: 1200, ...more }), numbers };
  };

  it('commands, separators, items and submenus become lines, and a pick does what the item does', () => {
    const run = vi.fn(), pick = vi.fn();
    const reg = registry(
      cmd('bold', { shortcut: 'Ctrl+B', isChecked: () => true, run }), cmd('off', { isEnabled: () => false, icon: undefined }), cmd('no', { supports: () => false }),
    );
    const { out, numbers } = lines(() => [
      '-', 'bold', 'no', '-', '-', 'off',
      { id: 'red', label: { en: 'Red', pt: 'Vermelho' }, swatch: '#f00', icon: 'link', onClick: pick },
      { id: 'none', label: 'None', swatch: '' },
      { id: 'more', label: 'More', icon: 'link', submenu: () => ['bold', { label: 'Deep', submenu: ['off'] }] },
      { id: 'empty', label: 'Empty', submenu: ['no'] },
    ], reg);
    const e = FIRST_ENTRY;
    expect(out).toEqual([
      { n: e, label: 'bold', icon: 'format_bold', shortcut: 'Ctrl+B', enabled: true, checked: true },
      { sep: true },
      { n: e + 1, label: 'off', enabled: false },
      { n: e + 2, label: 'Vermelho', enabled: true, swatch: '#ff0000' },
      { n: e + 3, label: 'None', enabled: true },
      { n: e + 4, label: 'More', icon: 'link', enabled: true, submenu: [
        { n: e + 5, label: 'bold', icon: 'format_bold', shortcut: 'Ctrl+B', enabled: true, checked: true },
        { n: e + 6, label: 'Deep', enabled: true, submenu: [{ n: e + 7, label: 'off', enabled: false }] },
      ] },
    ]);
    numbers.picked(e)!();
    numbers.picked(e + 2)!();
    expect([run.mock.calls.length, pick.mock.calls.length]).toEqual([1, 1]);
  });

  it('free content is a menu of the app: all of it, or only the submenu that has it, which opens beside its entry', () => {
    const content: MenuItem = { content: () => ({}) as HTMLElement };
    const reg = registry(cmd('a'));
    expect(lines(['a', content], reg).out).toBeNull();
    expect(lines(['a', { ...content, hidden: true }], reg).out).toHaveLength(1);
    const { out, numbers } = lines(['a', { label: '1', submenu: ['a', { label: '2', submenu: () => ['a', content] }] }], reg);
    const inner = (out![1] as { submenu: MenuLine[] }).submenu[1] as { n: number; beside?: boolean; submenu?: MenuLine[] };
    expect(inner).toMatchObject({ label: '2', beside: true });
    expect(inner.submenu).toBeUndefined();
    expect(numbers.menuOf(inner.n)).toMatchObject([{ id: 'a' }, { content: content.content }]);
    expect(numbers.menuOf((out![0] as { n: number }).n)).toBeUndefined();
  });

  it('so is an icon that is not a shape, a narrow window, a menu with nothing and one that throws', () => {
    const reg = registry(cmd('a'));
    expect(lines([{ label: 'x', icon: '<rect width="9"/>' }]).out).toBeNull();
    expect(lines([{ label: 'x', icon: 'not_a_symbol' }]).out).toEqual([{ n: FIRST_ENTRY, label: 'x', enabled: true }]);
    expect(lines(['a'], reg, { width: 599 }).out).toBeNull();
    expect(lines(['a'], reg, { width: 600 }).out).toHaveLength(1);
    expect(lines(['-', 'unknown']).out).toBeNull();
    expect(lines(() => { throw new Error('boom'); }).out).toBeNull();
  });

  it('the same menu opened again has other numbers, and the old ones do nothing', () => {
    const numbers = new Numbers();
    const o: MenuLinesOptions = { registry: registry(cmd('a')), numbers, place: PLACE, width: 1200 };
    const first = (menuLines(['a'], o)![0] as { n: number }).n;
    const second = (menuLines(['a'], o)![0] as { n: number }).n;
    expect(second).not.toBe(first);
    expect(numbers.picked(first)).toBeUndefined();
    expect(numbers.picked(second)).toBeTypeOf('function');
  });

  it('the page may resolve the colours the default does not know', () => {
    expect(lines([{ label: 'x', swatch: 'var(--x)' }], registry(), { color: () => '#123456' }).out).toMatchObject([{ swatch: '#123456' }]);
    expect(lines([{ label: 'x', swatch: 'var(--x)' }]).out).toEqual([{ n: FIRST_ENTRY, label: 'x', enabled: true }]);
  });
});
