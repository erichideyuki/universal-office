// The state of the ribbon, told to the engine by differences. The rules are those of the DOM ribbon: a command the API does not
// have yet is out of sight, a group with nothing in sight is too (its launcher alone does not keep it), a contextual tab that
// surfaces is chosen, and when the chosen one goes the first normal tab takes its place. It runs after every key typed, so a
// command that is in two places is asked once.
import type { CommandRegistry } from '../commands.js';
import type { Cell, Description, Item, StateOp } from './contract.js';
import type { Described, SlotSource, Source, TabPlan } from './describe.js';

export interface StateHooks {
  /** is the item in this slot in sight? The answer of its live element; without it, that of what the item declares */
  slotVisible?: (slot: SlotSource) => boolean;
  /** a CSS colour as #rrggbb, or null. The default knows #hex and rgb(); a page can resolve the others */
  color?: (css: string) => string | null;
}

interface Known { shown: boolean; enabled: boolean; on: boolean | undefined; swatch: string | null }

/** `f`, or `other` when it throws: what one predicate does must not stop the rest of the bar. */
function safe<T>(f: () => T, other: T): T {
  try { return f(); } catch { return other; }
}

const hex2 = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/** #rrggbb of `#rgb`, `#rrggbb` and `rgb()`; null for the rest and for what is not seen (alpha 0). Any other alpha is dropped. */
export function hexColor(css: string): string | null {
  const t = css.trim().toLowerCase();
  const h = /^#([0-9a-f]+)$/.exec(t)?.[1];
  if (h) {
    if (/^(?:...0|.{6}00)$/.test(h)) return null;
    if (h.length === 3 || h.length === 4) return `#${[...h.slice(0, 3)].map((c) => c + c).join('')}`;
    return h.length === 6 || h.length === 8 ? `#${h.slice(0, 6)}` : null;
  }
  const m = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*(?:[,/]\s*([\d.]+)%?\s*)?\)$/.exec(t);
  return m && (m[4] === undefined || +m[4] > 0) ? `#${hex2(+m[1]!)}${hex2(+m[2]!)}${hex2(+m[3]!)}` : null;
}

export class RibbonState {
  private readonly known = new Map<number, Known>();
  private readonly tabs = new Map<string, boolean>();
  private readonly groups = new Map<string, boolean>();
  private active = '';

  constructor(private readonly d: Described, private readonly registry: CommandRegistry, private readonly hooks: StateHooks = {}) {}

  /** The chosen tab, as far as it was told. */
  get tab(): string { return this.active; }

  /** The user chose a tab. */
  tabChosen(id: string): void { this.active = id; }

  /** A command ran: a toggle turned over by itself in the engine, and what is true is said again, even when nothing changed. */
  forget(command: number): void {
    const k = this.known.get(command);
    if (k) k.on = undefined;
  }

  /**
   * The description with the state of now in it, so that the first paint is right. A description says nothing of the state of a
   * launcher, so the first `diff` after this one may say it.
   */
  first(): Description {
    this.known.clear();
    this.tabs.clear();
    this.groups.clear();
    this.active = '';
    this.diff();
    const { description } = this.d;
    const item = (it: Item): Item => {
      if (it === 'separator') return it;
      if ('place' in it) return this.known.get(it.place)?.shown === false ? { ...it, hidden: true } : it;
      const k = this.known.get(it.n)!;
      return {
        ...it,
        ...(k.shown ? {} : { hidden: true }),
        ...(k.enabled ? {} : { enabled: false }),
        ...(k.on ? { on: true } : {}),
        ...(k.swatch === null ? {} : { swatch: k.swatch }),
      };
    };
    const cell = (c: Cell): Cell => ('large' in c ? { large: item(c.large) } : { rows: c.rows.map((r) => r.map(item)) });
    const wanted = this.d.tabs.find((t) => t.id === description.tab && !t.menu && this.tabs.get(t.id));
    const tab = wanted ?? this.d.tabs.find((t) => !t.menu && this.tabs.get(t.id));
    this.active = tab?.id ?? '';
    const out: Description = {
      ...description,
      tab: this.active,
      tabs: description.tabs.map((t) => ({
        ...t,
        ...(this.tabs.get(t.id) ? {} : { hidden: true }),
        ...('groups' in t
          ? { groups: t.groups.map((g) => ({ ...g, ...(this.groups.get(g.id) ? {} : { hidden: true }), cells: g.cells.map(cell) })) }
          : {}),
      })),
    };
    for (const t of this.d.tabs) for (const g of t.groups) if (g.launcher !== undefined) this.known.delete(g.launcher);
    return out;
  }

  /** What changed since the last time; nothing changed, nothing in the list. */
  diff(): StateOp[] {
    const ops: StateOp[] = [];
    const shows: StateOp[] = [];
    const seen = new Map<number, boolean>();
    const look = (n: number): boolean => {
      let v = seen.get(n);
      if (v === undefined) {
        v = this.item(n, ops, shows);
        seen.set(n, v);
      }
      return v;
    };
    let surfaced: TabPlan | null = null;
    for (const t of this.d.tabs) {
      let any = t.menu;
      for (const g of t.groups) {
        let v = false;
        for (const n of g.items) if (look(n)) v = true;
        if (g.launcher !== undefined) look(g.launcher);
        if (this.shown(this.groups, g.id) !== v) shows.push({ op: 'groupShown', id: g.id, v });
        this.groups.set(g.id, v);
        any ||= v;
      }
      const { contextual } = t;
      const v = any && (!contextual || safe(() => !!contextual(), false));
      if (this.shown(this.tabs, t.id) !== v) {
        shows.push({ op: 'tabShown', id: t.id, v });
        if (v && contextual && !t.menu) surfaced = t;
      }
      this.tabs.set(t.id, v);
    }
    ops.push(...shows);
    const gone = !surfaced && this.tabs.get(this.active) !== true;
    const next = surfaced ?? (gone ? this.normal() : undefined);
    if (next && next.id !== this.active) {
      this.active = next.id;
      ops.push({ op: 'tab', id: next.id });
    }
    return ops;
  }

  /** What takes the place of a tab that went: the first normal one, or whatever is left. */
  private normal(): TabPlan | undefined {
    const there = this.d.tabs.filter((t) => !t.menu && this.tabs.get(t.id));
    return there.find((t) => !t.contextual) ?? there[0];
  }

  /** What was told of a tab or a group: everything is in sight until something else is said. */
  private shown(of: Map<string, boolean>, id: string): boolean { return of.get(id) ?? true; }

  /** The differences of one item; true when it is in sight. */
  private item(n: number, ops: StateOp[], shows: StateOp[]): boolean {
    const source = this.d.sources.get(n);
    if (!source) return false;
    let k = this.known.get(n);
    if (!k) this.known.set(n, k = { shown: true, enabled: true, on: false, swatch: null });
    const v = this.visible(source);
    if (v !== k.shown) {
      k.shown = v;
      shows.push({ op: 'toolShown', n, v });
    }
    // out of sight, the rest is not asked; a slot has its own element to say it
    if (!v || source.kind === 'slot' || source.kind === 'menu') return v;

    let enabled: boolean, on: boolean | undefined, css: string | undefined;
    if (source.kind === 'command') {
      const c = this.registry.get(source.id);
      enabled = this.registry.enabled(source.id);
      if (c?.isChecked) on = this.registry.checked(source.id);
      if (c?.color) css = safe(() => c.color!(), undefined);
    } else {
      const { item } = source;
      enabled = safe(() => item.isEnabled?.() ?? true, false);
      if (item.isChecked) on = safe(() => !!item.isChecked!(), false);
    }
    if (enabled !== k.enabled) {
      k.enabled = enabled;
      ops.push({ op: 'enabled', n, v: enabled });
    }
    if (on !== undefined && on !== k.on) {
      k.on = on;
      ops.push({ op: 'on', n, v: on });
    }
    const swatch = css ? safe(() => (this.hooks.color ?? hexColor)(css), null) : null;
    if (swatch !== k.swatch) {
      k.swatch = swatch;
      ops.push({ op: 'swatch', n, v: swatch });
    }
    return true;
  }

  private visible(s: Source): boolean {
    switch (s.kind) {
      case 'command': return this.registry.supported(s.id);
      case 'drop': return safe(() => s.item.supports?.() ?? true, false);
      case 'menu': return true;
      case 'slot': {
        const { slotVisible } = this.hooks;
        if (slotVisible) return safe(() => slotVisible(s), false);
        const { item } = s;
        if ('cmd' in item) return this.registry.supported(item.cmd);
        if ('split' in item) return this.registry.supported(item.split);
        if ('widget' in item) return true;
        return safe(() => ('gallery' in item ? item.gallery.supports?.() : item.supports?.()) ?? true, false);
      }
    }
  }
}
