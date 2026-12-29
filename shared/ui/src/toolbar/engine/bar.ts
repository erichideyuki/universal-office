// The ribbon that universal-ui paints, behind createRibbon (BarContext.ribbonEngine). The title row and the notice are the DOM of
// today; below them the engine paints the tabs, the groups or the toolbars, and what opens from them. What a command does, whether
// it applies and what is in a menu stay in the registry of the app: this only carries them from one side to the other.
import { closeMenuBeside, openMenu, registerFloating } from '../menu.js';
import { createRibbonHead } from '../ribbon-head.js';
import type { BarContext, BarHandle, RibbonConfig } from '../types.js';
import { type Engine, FIRST_ENTRY, type Look, type RibbonView, type Slot, type StateOp } from './contract.js';
import { describe, type SlotSource, type Source } from './describe.js';
import { iconPath } from './icon-path.js';
import { LookReader } from './look.js';
import { DEFAULT_LOOK, PREF } from './looks.js';
import { menuLines } from './menu-lines.js';
import { Numbers } from './numbers.js';
import { Slots } from './slots.js';
import { RibbonState } from './state.js';
import { RIBBON_NAME, wordsIn } from './words.js';

/** The id of a group in the text of an arrangement: what separates its parts is written as in an address. */
const inPlaces = (id: string): string => id.replace(/[,/;=@%]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** How long the strip keeps its height after a press outside of it (ms): a second click is of the same double click until then. */
const HOLD = 500;

/**
 * The first tab in the first row, which goes on in others where it does not fit, and below it the toolbars of each tab that is only there while it applies: they
 * go on in what is left of the last row, and have rows of their own once a toolbar was moved.
 */
function firstPlaces(tabs: readonly { menu: boolean; contextual?: unknown; groups: readonly { id: string }[] }[]): string {
  const row = (of: readonly { groups: readonly { id: string }[] }[]): string => of.flatMap((t) => t.groups.map((g) => inPlaces(g.id))).join(',');
  const normal = tabs.find((t) => !t.menu && !t.contextual);
  const rows = [normal ? row([normal]) : '', ...tabs.filter((t) => t.contextual).map((t) => row([t]))].filter(Boolean);
  return rows.length ? `top=${rows.join('/')}` : '';
}

export function createEngineBar(engine: Engine, container: HTMLElement, cfg: RibbonConfig, ctx: BarContext, lost: (why?: unknown) => void): BarHandle {
  const { registry: reg, prefs } = ctx;
  const div = (cls: string, part?: string): HTMLElement => {
    const el = document.createElement('div');
    el.className = cls;
    if (part) el.setAttribute('part', part);
    return el;
  };
  const undo: (() => void)[] = [];
  const root = div('uo-bar uo-ribbon uo-eng', 'toolbar');
  const strip = div('uo-eng-strip', 'ribbon');
  const layer = div('uo-eng-layer');
  const head = createRibbonHead(cfg, ctx);
  const slots = new Slots(ctx);
  let view: RibbonView | null = null;
  let gone = false;

  const destroy = (): void => {
    if (gone) return;
    gone = true;
    for (const f of undo.reverse()) f();
    view?.destroy();
    layer.remove();
    root.remove();
  };

  /** Runs something of the engine; what it refuses is the end of this bar. */
  const guarded = (f: () => void): void => {
    if (gone || engine.dead) return;
    try { f(); } catch (why) { lost(why); }
  };

  try {
    const reader = new LookReader(() => guarded(refreshLook));
    undo.push(() => { reader.release(); reader.probe.remove(); });
    root.append(head.titlebar, head.notice, strip, slots.stash);
    // the probe is beside the bar: in it, it would read the scheme and the colours that the look gave to the bar
    container.append(root, reader.probe);
    ctx.layer.appendChild(layer);
    // the rows above decide where the strip is, so they come first
    head.sync();

    const numbers = new Numbers();
    const form = (): 0 | 1 => (prefs?.get(PREF.form) === 'toolbars' ? 1 : 0);
    const locked = (): boolean => prefs?.get(PREF.locked) === '1';
    const described = describe(cfg, {
      registry: reg, numbers, name: reg.text(RIBBON_NAME), form: form(), locked: locked(),
      places: prefs?.get(PREF.places) ?? '', docks: ['top'], loose: true, measure: (slot) => slots.add(slot),
    });
    described.description.firstPlaces = firstPlaces(described.tabs);
    for (const tab of described.description.tabs) for (const g of 'groups' in tab ? tab.groups : []) for (const cell of g.cells) {
      const items = 'rows' in cell ? cell.rows.flat() : [cell.large];
      const places = items.filter((it): it is Slot => it !== 'separator' && 'place' in it);
      if ('rows' in cell && cell.rows.length > 1 && cell.rows.every((row) => row.length === 1) && places.length === items.length) slots.align(places.map((p) => p.place));
      for (const p of places) {
        Object.assign(p, slots.size(p.place));
        if (described.sources.get(p.place)?.kind === 'slot' && 'widget' in (described.sources.get(p.place) as SlotSource).item) p.label = slots.label(p.place) || p.label;
      }
    }
    const state = new RibbonState(described, reg, { slotVisible: (s) => slots.visible(s.n), color: reader.color });

    const themes = new Map(engine.themes.map((t) => [t.id, t]));
    const readLook = (): Look => {
      const wanted = themes.get(prefs?.get(PREF.look) ?? '') ?? themes.get(DEFAULT_LOOK)!;
      return reader.read(wanted.id, wanted.dark, root);
    };
    let look = readLook();
    let lookKey = JSON.stringify(look);
    /** the form on the screen; the preference is ahead of it when somebody else changed it */
    let shown = form();
    const contextual = described.tabs.filter((t) => t.contextual && !t.menu).map((t) => t.id);
    let title: string | null = null;
    const giveLook = (): void => {
      const tokens = view!.tokens();
      reader.give(look, tokens, view!.font(), root, [ctx.layer, ...(ctx.beside?.() ?? [])]);
      // the titles of the tabs that are only there with what is chosen have a colour of their own, as in the DOM ribbon
      const now = reader.contextual(look, tokens);
      if (now === title) return;
      title = now;
      update(contextual.map((id): StateOp => ({ op: 'tabColor', id, v: now })));
    };
    function refreshLook(): void {
      look = readLook();
      const key = JSON.stringify(look);
      if (key !== lookKey) {
        lookKey = key;
        view!.setLook(look);
      }
      giveLook();
      update(slots.remeasure());
    }

    /** What the app has now, in one call or none. */
    let restate = 0;
    const update = (ops: StateOp[]): void => { if (ops.length) view!.update(ops); };
    const sync = (): void => {
      cancelAnimationFrame(restate);
      restate = 0;
      head.sync();
      guarded(() => { const sizes = slots.sync(); update([...state.diff(), ...sizes]); });
    };

    const source = (n: number): Source | undefined => described.sources.get(n);
    const menuOf = (n: number): Extract<Source, { kind: 'drop' | 'menu' }>['menu'] | undefined => {
      const s = source(n);
      return s && (s.kind === 'drop' || s.kind === 'menu') ? s.menu : undefined;
    };
    const tree = (): Document | ShadowRoot => ctx.layer.getRootNode() as Document | ShadowRoot;
    /**
     * Runs what was chosen. By the keyboard the focus was in a menu or a panel, and when that closed it goes back to the document: the app
     * gives it back by itself only when nothing of the layer has it, so it is let go first. A panel stays open for a toggle, and may be closed
     * by the app after it.
     */
    const act = (f: () => void): void => {
      const from = tree().activeElement;
      const ours = !!from && layer.contains(from);
      const closed = (): boolean => { const open = view!.layers(); return !open.menu && !open.panel; };
      if (ours && closed()) (from as HTMLElement).blur();
      f();
      if (!ours || gone || !closed()) return;
      const now = tree().activeElement;
      if (!now || root.contains(now) || layer.contains(now)) ctx.after();
    };

    /** What the strip takes in the page, for what, and what it may come to take. */
    let high = -1, by = '', might = 0;
    const laid = (): void => {
      const { height, width } = strip.getBoundingClientRect(), was = high, how = [shown, look.theme, width].join();
      high = height;
      // with another form, look or width it is another bar; else it is what is chosen in the document that brought a row or took it away
      if (how === by && height !== was) ctx.grew?.(height - was);
      by = how;
      ctx.mayGrow?.(Math.max(0, might - height));
    };

    view = engine.createRibbon({
      container: strip, layer,
      area: () => {
        const own = ctx.area?.();
        if (own) return own;
        const { left, top, width } = strip.getBoundingClientRect();
        return new DOMRect(left, top, width, Math.max(0, window.innerHeight - top));
      },
      look, lang: ctx.lang, words: wordsIn(ctx.lang), description: state.first(), iconPath,
      ask: (place) => {
        const menu = menuOf(place);
        return menu ? menuLines(menu, { registry: reg, numbers, place, width: window.innerWidth, color: reader.color }) : null;
      },
      slot: (place) => slots.element(place),
      slotShown: (place, how) => slots.shown(place, how),
      onRun: (n) => {
        const id = numbers.commandId(n);
        if (id === undefined) return;
        state.forget(n); // a toggle turned over by itself: what is true is said again
        // the app syncs after a command; one that was refused, or that says nothing, is synced here
        restate ||= requestAnimationFrame(() => { restate = 0; if (!gone) sync(); });
        act(() => { void reg.run(id); });
      },
      onPick: (entry) => act(() => numbers.picked(entry)?.()),
      onOpen: (place, anchor, keyboard, beside) => {
        const menu = place >= FIRST_ENTRY ? numbers.menuOf(place) : menuOf(place);
        const opened = menu && openMenu(menu, { anchor, side: beside ? 'right' : 'below' }, {
          lang: ctx.lang, registry: reg, layer: ctx.layer, focus: keyboard, beside, onClose: () => view?.hostClosed(),
        });
        if (!opened) view?.hostClosed();
      },
      onShut: closeMenuBeside,
      onTab: (id) => state.tabChosen(id),
      onForm: (v) => { shown = v; prefs?.set(PREF.form, v ? 'toolbars' : 'ribbon'); },
      onLock: (on) => prefs?.set(PREF.locked, on ? '1' : ''),
      onPlaces: (text) => prefs?.set(PREF.places, text),
      // the strip has its height already, and who is around it observes its size; an app that shows only the tabs cuts it there
      onHeight: (_height, tabs, most) => {
        strip.style.setProperty('--uo-eng-tabs', `${tabs}px`);
        might = most;
        laid();
      },
    });
    const made = view;

    undo.push(registerFloating({
      menuOpen: () => made.layers().menu,
      closeMenus: () => made.dismiss('menus'),
      closePanels: () => made.dismiss('panels'),
    }));
    undo.push(engine.onDead((why) => { if (!gone) lost(why); }));
    undo.push(() => cancelAnimationFrame(restate));
    undo.push(() => ctx.mayGrow?.(0));
    giveLook();
    // launchers have no place in the description for their state, and the sizes of the fields are now those of the look
    update([...state.diff(), ...slots.remeasure()]);

    // Ctrl+F1 is of the whole component, wherever its focus is
    const at = strip.getRootNode();
    const scope: EventTarget = at instanceof ShadowRoot ? at.host : document;

    // A press on the document may bring the toolbars of what it chooses, or take them away. The document would move below the pointer, in the
    // middle of a drag or of a double click: until that ends the strip keeps its height, and a new row is over the document.
    let held = 0, pointer = -1;
    const release = (): void => {
      window.clearTimeout(held);
      held = 0;
      strip.classList.remove('uo-eng-held');
      strip.style.removeProperty('height');
      if (!gone) laid();
    };
    const onPress = (e: Event): void => {
      if (!shown || e.composedPath().some((n) => n === root || n === layer)) return;
      window.clearTimeout(held);
      held = 0;
      pointer = (e as PointerEvent).pointerId;
      if (strip.classList.contains('uo-eng-held')) return;
      strip.style.height = `${strip.getBoundingClientRect().height}px`;
      strip.classList.add('uo-eng-held');
    };
    const onRelease = (e: Event): void => {
      if ((e as PointerEvent).pointerId !== pointer || !strip.classList.contains('uo-eng-held')) return;
      pointer = -1;
      window.clearTimeout(held);
      held = window.setTimeout(release, HOLD);
    };
    scope.addEventListener('pointerdown', onPress, true);
    // it may end outside of the component
    for (const name of ['pointerup', 'pointercancel']) window.addEventListener(name, onRelease, true);
    undo.push(() => {
      release();
      scope.removeEventListener('pointerdown', onPress, true);
      for (const name of ['pointerup', 'pointercancel']) window.removeEventListener(name, onRelease, true);
    });
    const onKey = (e: Event): void => { if (!e.defaultPrevented) made.key(e as KeyboardEvent); };
    scope.addEventListener('keydown', onKey);
    undo.push(() => scope.removeEventListener('keydown', onKey));

    void document.fonts?.ready.then(() => { if (!gone) guarded(() => update(slots.remeasure())); });
    // an editor loads the fonts of its document all the time: only those of the bar are measured and drawn again
    const onFonts = (e: Event): void => {
      const { faces } = made.font();
      if (!(e as FontFaceSetLoadEvent).fontfaces?.some((f) => faces.includes(f.family.replace(/^(["'])(.*)\1$/, '$2')))) return;
      guarded(() => { engine.fontsChanged(); update(slots.remeasure()); });
    };
    document.fonts?.addEventListener?.('loadingdone', onFonts);
    undo.push(() => document.fonts?.removeEventListener?.('loadingdone', onFonts));

    return {
      el: root,
      sync,
      relayout: () => guarded(() => {
        refreshLook();
        // who changed a preference (looks.ts) asks for this
        const ops: StateOp[] = [];
        if (prefs && form() !== shown) ops.push({ op: 'form', v: shown = form() });
        update(ops);
        made.relayout();
      }),
      setNotice: head.setNotice,
      destroy,
    };
  } catch (why) {
    destroy();
    throw why;
  }
}
