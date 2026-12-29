// The DOM controls the engine leaves room for (galleries, font and size boxes, fields, buttons whose text changes, plugin
// widgets). Each one is the item of the DOM ribbon, alive once: it goes from the strip to a toolbar or to a panel with the room the
// engine gives it, and out of sight it waits in a stash, still in the page, because a miniature is painted only there.
import { renderGallery, type RenderedGallery } from '../gallery.js';
import { renderItem, type RenderedItem } from '../items.js';
import type { BarContext } from '../types.js';
import type { SlotSize, StateOp } from './contract.js';
import type { SlotSource } from './describe.js';

/** A closed gallery (.uo-gal-trigger), and the space between its tiles (gallery.ts). */
const GALLERY_SMALL = 120, TILE_GAP = 2;

interface Entry {
  source: SlotSource;
  /** what the engine places: the control, or its small form, in a box that is as large as the room */
  wrap: HTMLElement;
  full: RenderedItem;
  /** the same button for one line, where the full one is large */
  low: RenderedItem | null;
  gallery: RenderedGallery | null;
  small: boolean;
  visible: boolean;
  text: string | null;
  /** what it measures by itself */
  own: SlotSize | null;
  /** what the engine was told, which is never less than those below and above it in the same column */
  size: SlotSize | null;
  peers: readonly Entry[];
}

const sameSize = (a: SlotSize | null, b: SlotSize): boolean =>
  !!a && a.base === b.base && a.step === b.step && a.least === b.least && a.most === b.most && a.small === b.small;

export class Slots {
  /** out of sight but laid out: what is in it can be measured and painted, and cannot have the focus */
  readonly stash = document.createElement('div');
  private readonly entries = new Map<number, Entry>();

  constructor(private readonly ctx: BarContext) {
    this.stash.className = 'uo-eng-stash';
    this.stash.setAttribute('aria-hidden', 'true');
    this.stash.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;';
  }

  /** Makes the control of a place and measures it. The stash has to be in the page. */
  add(source: SlotSource): SlotSize | undefined {
    const { ctx } = this;
    const { item, size } = source;
    const gallery = 'gallery' in item ? renderGallery(item.gallery, ctx, size === 'large') : null;
    const full = gallery ?? renderItem(item, ctx, size);
    const button = 'cmd' in item || 'split' in item || 'menu' in item;
    const e: Entry = {
      source, wrap: document.createElement('div'), full,
      low: button && size === 'large' ? renderItem({ ...item, size: 'small' }, ctx, 'small') : null,
      gallery: size === 'large' ? gallery : null, small: false, visible: true, text: null, own: null, size: null, peers: [],
    };
    e.wrap.className = `uo-eng-slot${size === 'large' ? ' uo-tall' : ''}`;
    e.wrap.appendChild(full.el);
    this.stash.appendChild(e.wrap);
    this.entries.set(source.n, e);
    this.syncOne(e);
    e.own = e.size = this.measure(e);
    return e.size ?? undefined;
  }

  /** Fields one below the other: each takes the width of the widest, so that they end in one line as in the DOM ribbon. */
  align(places: readonly number[]): void {
    const peers = places.map((n) => this.entries.get(n)).filter((e) => e !== undefined && !e.gallery) as Entry[];
    for (const e of peers) {
      e.peers = peers;
      if (e.own) e.size = this.shared(e);
    }
  }

  /** The size the engine has for a place, once everything was made. */
  size(place: number): SlotSize | null { return this.entries.get(place)?.size ?? null; }

  /** What a control calls itself, for a widget: the bar knows only its group. */
  label(place: number): string {
    const el = this.entries.get(place)?.full.el;
    if (!el) return '';
    const named = el.hasAttribute('aria-label') ? el : el.querySelector('[aria-label]');
    return (named?.getAttribute('aria-label') || (el.title ?? '') || (el.textContent ?? '')).trim().replace(/\s*:$/, '').slice(0, 60);
  }

  private shared(e: Entry): SlotSize {
    const own = e.own!;
    const base = Math.max(own.base, ...e.peers.filter((p) => p.visible && p.own).map((p) => p.own!.base));
    return { ...own, base };
  }

  element(place: number): HTMLElement { return this.entries.get(place)!.wrap; }

  visible(place: number): boolean { return this.entries.get(place)?.visible ?? false; }

  /** The engine shows a place, changed its room, or took it out of sight (null). */
  shown(place: number, how: { small: boolean; count: number } | null): void {
    const e = this.entries.get(place);
    if (!e) return;
    if (!how) { this.stash.appendChild(e.wrap); return; }
    this.setSmall(e, how.small);
    if (!how.small) e.gallery?.setCols(how.count);
  }

  /** The state of the controls; what comes back is for those whose room changed. */
  sync(): StateOp[] {
    const ops: StateOp[] = [];
    for (const e of this.entries.values()) {
      const was = e.visible;
      const changed = this.syncOne(e);
      if (e.visible && (changed || !was || !e.size)) this.again(e, ops);
    }
    return ops;
  }

  /** Measures all of them again: the letters changed. */
  remeasure(): StateOp[] {
    const ops: StateOp[] = [];
    for (const e of this.entries.values()) if (e.visible) this.again(e, ops);
    return ops;
  }

  private again(e: Entry, ops: StateOp[]): void {
    const own = this.measure(e);
    if (!own) return;
    e.own = own;
    for (const p of e.peers.length ? e.peers : [e]) {
      if (!p.own) continue;
      const size = this.shared(p);
      if (sameSize(p.size, size)) continue;
      p.size = size;
      ops.push({ op: 'slot', place: p.source.n, ...size });
    }
  }

  /** True when its text is another, so its width may be too. */
  private syncOne(e: Entry): boolean {
    e.full.sync();
    e.low?.sync();
    e.visible = e.full.visible();
    if (!('menu' in e.source.item) || !('text' in e.source.item)) return false;
    const { textContent } = e.full.el;
    const changed = textContent !== e.text;
    e.text = textContent;
    return changed;
  }

  private setSmall(e: Entry, on: boolean): void {
    if (e.small === on) return;
    e.small = on;
    e.wrap.classList.toggle('uo-tall', e.source.size === 'large' && !on);
    e.gallery?.setSmall(on);
    if (e.low) e.wrap.replaceChildren(on ? e.low.el : e.full.el);
  }

  /** Its widths, in both forms, wherever it is now; null while nothing is laid out. */
  private measure(e: Entry): SlotSize | null {
    const full = e.gallery ? 0 : this.width(e, e.full.el);
    if (e.gallery) {
      const g = (e.source.item as { gallery: { tile: { w: number }; minCols?: number; maxCols?: number } }).gallery;
      const most = g.maxCols ?? 7, least = Math.min(g.minCols ?? 3, most), step = g.tile.w + TILE_GAP;
      // what is not a tile: the frame, the space inside and the buttons
      const wide = e.small ? 0 : this.width(e, e.full.el);
      const cols = Math.max(1, e.wrap.querySelector<HTMLElement>('.uo-gal-grid') ? this.columns(e) : most);
      const base = wide ? Math.max(0, Math.ceil(wide) - cols * step) : e.size?.base;
      return base === undefined || Number.isNaN(base) ? null : { base, step, least, most, small: GALLERY_SMALL };
    }
    if (!full) return null;
    const small = e.low ? this.width(e, e.low.el) || full : full;
    return { base: Math.ceil(full), step: 0, least: 0, most: 0, small: Math.ceil(small) };
  }

  private columns(e: Entry): number {
    const grid = e.wrap.querySelector<HTMLElement>('.uo-gal-grid')!;
    return getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  }

  /** The width an element of the entry takes when nothing stretches it. */
  private width(e: Entry, el: HTMLElement): number {
    const { wrap } = e;
    const now = wrap.firstElementChild;
    if (now !== el) wrap.replaceChildren(el);
    const { hidden } = el, { cssText } = wrap.style;
    el.hidden = false;
    wrap.style.cssText = 'position:absolute;width:max-content;height:auto;';
    const { width } = wrap.getBoundingClientRect();
    wrap.style.cssText = cssText;
    el.hidden = hidden;
    if (now && now !== el) wrap.replaceChildren(now);
    return width;
  }
}
