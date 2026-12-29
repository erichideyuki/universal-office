// The ribbon a component declares (RibbonConfig) as the description the engine takes. What the engine can paint becomes a tool;
// everything else (galleries, widgets, buttons whose text changes, items with an icon that is not a shape, large ones without any)
// becomes a slot, where the DOM item of today goes. No DOM here, and no state: that is of state.ts.
//
// The configuration comes after extendRibbon, plainSplits and hideInRibbon, so nothing here knows of them.
import type { CommandRegistry } from '../commands.js';
import type { BarGroup, BarItem, MenuSource, RibbonCell, RibbonConfig } from '../types.js';
import type { Cell, Description, DockSide, Group, Item, Slot, SlotSize, Tab, Tool } from './contract.js';
import { iconPath } from './icon-path.js';
import type { Numbers } from './numbers.js';

type CommandItem = Extract<BarItem, { cmd: string }>;
type SplitItem = Extract<BarItem, { split: string }>;
type DropItem = Extract<BarItem, { id: string; menu: MenuSource }>;
type SlotItem = Exclude<BarItem, string>;

/** What is behind a number. `a` is what `data-a` says in the DOM ribbon. */
export type Source =
  | { kind: 'command'; n: number; a: string; id: string }
  /** a menu button: its number is that of its place */
  | { kind: 'drop'; n: number; a: string; key: string; item: DropItem; menu: MenuSource }
  /** the menu of a split, or of a tab */
  | { kind: 'menu'; n: number; a: string; key: string; menu: MenuSource }
  | { kind: 'slot'; n: number; a?: string; key: string; item: SlotItem; size: 'small' | 'large' };

export type SlotSource = Extract<Source, { kind: 'slot' }>;

export interface GroupPlan {
  id: string;
  /** numbers of its items (commands and places); the launcher is not among them, for it keeps no group in sight */
  items: number[];
  launcher?: number;
}

export interface TabPlan {
  id: string;
  menu: boolean;
  contextual?: () => boolean;
  groups: GroupPlan[];
}

export interface Described {
  description: Description;
  sources: ReadonlyMap<number, Source>;
  tabs: readonly TabPlan[];
}

export interface DescribeOptions {
  registry: CommandRegistry;
  numbers: Numbers;
  /** what a screen reader calls the ribbon */
  name?: string;
  form?: 0 | 1;
  locked?: boolean;
  tab?: string;
  places?: string;
  firstPlaces?: string;
  docks?: DockSide[];
  loose?: boolean;
  /** the size of a slot, measured on its element; without it, or when it gives nothing, an estimate */
  measure?: (slot: SlotSource) => SlotSize | undefined;
}

/** The parts of an inline gallery (gallery.ts and css.ts): between tiles, inside the view, the buttons ▲ ▼ ⌄, frame and margin. */
const TILE_GAP = 2, VIEW_PAD = 6, NAV = 23, FRAME = 6;
/** A closed gallery of the compact bar (.uo-gal-trigger). */
const GALLERY_SMALL = 120;

/** A width to begin with, before the element is measured. */
function estimate(item: SlotItem, label: string): SlotSize {
  if ('gallery' in item) {
    const g = item.gallery;
    const most = g.maxCols ?? 7;
    return {
      base: VIEW_PAD - TILE_GAP + NAV + FRAME, step: g.tile.w + TILE_GAP,
      least: Math.min(g.minCols ?? 3, most), most, small: GALLERY_SMALL,
    };
  }
  const width = 'widget' in item ? 120 : 34 + 7 * label.length;
  return { base: width, step: 0, least: 0, most: 0, small: width };
}

export function describe(cfg: RibbonConfig, o: DescribeOptions): Described {
  const { registry: reg, numbers } = o;
  const sources = new Map<number, Source>();
  const taken = new Set<string>();

  /** `wanted`, or `other` when something already has it: a key is of one place only. */
  const own = (wanted: string, other: string): string => {
    let key = taken.has(wanted) ? other : wanted;
    for (let i = 2; taken.has(key); i++) key = `${other}~${i}`;
    taken.add(key);
    return key;
  };

  const command = (id: string): number => {
    const n = numbers.command(id);
    if (!sources.has(n)) sources.set(n, { kind: 'command', n, a: id, id });
    return n;
  };

  const commandTool = (item: CommandItem, size: 0 | 1 | 2, icon: string): Tool => {
    const c = reg.get(item.cmd);
    const label = reg.label(item.cmd);
    const tip = c?.tip === undefined ? '' : reg.text(c.tip);
    return {
      n: command(item.cmd), size, icon, label,
      // with only a text, what is on or off is a check box, as in Office
      kind: c?.isChecked ? (icon ? 'toggle' : 'check') : 'button',
      ...(tip && tip !== label ? { tip } : {}),
      ...(c?.shortcut ? { shortcut: c.shortcut } : {}),
    };
  };

  /** The title of the launcher in the DOM ribbon. The name of its group alone says less than the engine does by itself. */
  const launcherText = (id: string, group: string): Pick<Group, 'launcherTip' | 'launcherShortcut'> => {
    const c = reg.get(id);
    const text = reg.text(c?.tip ?? c?.label);
    return {
      ...(text && text !== group ? { launcherTip: text } : {}),
      ...(c?.shortcut ? { launcherShortcut: c.shortcut } : {}),
    };
  };

  const convert = (raw: BarItem, direct: boolean, group: BarGroup, at: string, pos: string): { item: Tool | Slot; n: number } => {
    const item: SlotItem = typeof raw === 'string' ? { cmd: raw } : raw;
    const wanted = 'size' in item && item.size ? item.size : direct ? 'large' : 'small';
    /** the size of a tool: a row of the engine is one line, so what is large there only has its text */
    const size = (label: boolean | undefined): 0 | 1 | 2 =>
      direct && wanted === 'large' ? 2 : (label ?? wanted === 'large') ? 1 : 0;

    const slot = (label: string, a: string | undefined, id: string | undefined): { item: Slot; n: number } => {
      const key = own(id === undefined ? pos : `${at}/${id}`, pos);
      const n = numbers.place(key);
      const source: SlotSource = { kind: 'slot', n, key, item, size: wanted, ...(a === undefined ? {} : { a }) };
      sources.set(n, source);
      const s = o.measure?.(source) ?? estimate(item, label);
      return { item: { place: n, label, tall: direct && wanted === 'large', ...s }, n };
    };

    if ('gallery' in item) return slot(reg.text(item.gallery.label), `gallery:${item.gallery.id}`, item.gallery.id);
    if ('widget' in item) return slot(reg.text(group.label), undefined, item.id);

    if ('cmd' in item) {
      const named = item.icon ?? reg.get(item.cmd)?.icon ?? '';
      // a name that is not in the set shows nothing in the DOM either: the text is all there is
      const icon = named.startsWith('<') || iconPath(named) !== null ? named : '';
      if (icon ? iconPath(icon) === null : direct && wanted === 'large') return slot(reg.label(item.cmd), item.cmd, item.cmd);
      const tool = commandTool(item, size(icon ? item.label : true), icon);
      return { item: tool, n: tool.n };
    }

    if ('split' in item) {
      const icon = reg.get(item.split)?.icon;
      if (!icon || iconPath(icon) === null) return slot(reg.label(item.split), item.split, item.split);
      const a = `${item.split}:menu`;
      const key = own(`${at}/${a}`, pos);
      const menu = numbers.place(key);
      sources.set(menu, { kind: 'menu', n: menu, a, key, menu: item.menu });
      const tool: Tool = {
        ...commandTool({ cmd: item.split }, size(item.label), icon), kind: 'split', menu,
        ...(item.entryLabel === undefined ? {} : { entryLabel: reg.text(item.entryLabel) }),
        ...(item.menuLabel === undefined ? {} : { menuLabel: reg.text(item.menuLabel) }),
      };
      return { item: tool, n: tool.n };
    }

    const label = reg.text(item.label);
    if (item.text || !item.icon || iconPath(item.icon) === null) return slot(label, item.id, item.id);
    const key = own(`${at}/${item.id}`, pos);
    const n = numbers.place(key);
    sources.set(n, { kind: 'drop', n, a: item.id, key, item, menu: item.menu });
    return { item: { n, kind: 'drop', menu: n, size: size(item.showLabel), icon: item.icon, label }, n };
  };

  const groupOf = (g: BarGroup, tab: string): { group: Group; plan: GroupPlan } | null => {
    const id = own(`${tab}/${g.id}`, `${tab}/${g.id}`);
    const items: number[] = [];
    const cells: Cell[] = [];
    const declared: readonly RibbonCell[] = g.cells ?? (g.items ? [{ rows: [g.items] }] : []);
    declared.forEach((cell, c) => {
      const one = (it: BarItem, direct: boolean, r: number, i: number): Item => {
        const x = convert(it, direct, g, id, `${id}/${c}/${r}/${i}`);
        items.push(x.n);
        return x.item;
      };
      if (typeof cell === 'object' && 'rows' in cell) {
        const rows = cell.rows.map((row, r) => row.map((it, i) => one(it, false, r, i))).filter((row) => row.length > 0);
        if (rows.length) cells.push({ rows });
      } else {
        const small = typeof cell === 'object' && 'size' in cell && cell.size === 'small';
        const x = one(cell, true, 0, 0);
        cells.push(small ? { rows: [[x]] } : { large: x });
      }
    });
    // a group with nothing in it was never seen, not even for its launcher
    if (!cells.length) return null;
    const launcher = g.launcher === undefined ? undefined : command(g.launcher);
    const label = reg.text(g.label);
    return {
      group: {
        id, label, icon: g.icon && iconPath(g.icon) !== null ? g.icon : 'more_horiz',
        ...(launcher === undefined ? {} : { launcher, ...launcherText(g.launcher!, label) }), keep: Math.max(0, Math.min(255, g.prio ?? 5)), cells,
      },
      plan: { id, items, ...(launcher === undefined ? {} : { launcher }) },
    };
  };

  const tabs: Tab[] = [];
  const plans: TabPlan[] = [];
  for (const t of cfg.tabs) {
    const id = own(t.id, t.id);
    const label = reg.text(t.label);
    const contextual = t.contextual ? { contextual: t.contextual } : {};
    if (t.menu) {
      const n = numbers.place(id);
      sources.set(n, { kind: 'menu', n, a: t.id, key: id, menu: t.menu });
      tabs.push({ id, label, menu: n });
      plans.push({ id, menu: true, groups: [], ...contextual });
      continue;
    }
    const groups = t.groups.map((g) => groupOf(g, id)).filter((g) => g !== null);
    if (!groups.length) continue;
    tabs.push({ id, label, ...(t.contextual ? { contextual: true } : {}), groups: groups.map((g) => g.group) });
    plans.push({ id, menu: false, groups: groups.map((g) => g.plan), ...contextual });
  }

  return {
    description: {
      name: o.name ?? '', form: o.form ?? 0, locked: o.locked ?? false, tab: o.tab ?? '',
      places: o.places ?? '', firstPlaces: o.firstPlaces ?? '', docks: o.docks ?? ['top'], loose: o.loose ?? true, tabs,
    },
    sources,
    tabs: plans,
  };
}
