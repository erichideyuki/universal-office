// SPDX-License-Identifier: MPL-2.0
// One ribbon of a page: what the app sees of it (RibbonView in index.d.ts), and the round of each input: the module is told, what
// it answers goes to the app, and then the drawing and the elements follow.
import { Input } from './input.js';
import { Mirror } from './mirror.js';
import { Surfaces } from './surfaces.js';
import { color, describe, state } from './tape.js';
import { family } from './text.js';

const MENUS = 1, PANELS = 2;
const TELL_EACH = 100; // how often a movement changes the elements, in milliseconds
const CTRL = 2, F1 = 101;
const ENTRIES = 0x40000000; // the first number of an entry of a menu
const DARK = 1, RTL = 2;
const how = (look) => (look.dark ? DARK : 0) | (look.rtl ? RTL : 0);

export class Ribbon {
  constructor(engine, options) {
    Object.assign(this, { engine, options, layer: options.layer });
    this.id = -1;
    this.gone = false;
    this.open = 0; // what is open: MENUS and PANELS
    this.hostOpen = false; // a menu of the app is open for a tool of ours
    this.beside = false; // and it is beside an entry of a menu of ours, which stays
    this.replaced = false; // another one opens in the place of the one that was open
    this.early = false; // it closed by the press that the module does not have yet
    this.before = null; // what had the focus before a slot, when it is not of the ribbon
    this.stray = false; // something that was open closed, and the module may show the focus on a tool that does not have it
    this.queue = []; // events that wait for the app
    this.handing = false;
    this.told = -TELL_EACH;
    this.telling = this.timer = 0;
    this.top = this.tabs = this.most = -1;
    this.size = null;
    this.seen = true;
    this.given = {}; // the tokens of the app
    this.family = '';
    this.slots = []; // where they are, in the last frame
    this.shown = new Map(); // what the app was told of each one
    this.live = new Map(); // the elements of the app, by place
    this.spares = new Map(); // boxes of slots that have no line
    this.anchors = new Map();
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    const icons = new Map();
    this.icon = (name) => {
      if (!name) return 0;
      if (!icons.has(name)) icons.set(name, engine.iconOf(options.iconPath(name)));
      return icons.get(name);
    };

    this.el = document.createElement('div');
    this.el.style.cssText = 'position:relative;display:block;margin:0;padding:0;border:0;';
    if (options.lang) this.el.lang = options.lang;
    options.container.appendChild(this.el);
    try {
      this.begin();
    } catch (why) {
      this.destroy();
      throw why;
    }
  }

  begin() {
    const { engine, options } = this, { look } = options, theme = engine.themeOf(look.theme);
    this.surfaces = new Surfaces(this.el, this.layer, (s) => this.made(s), () => { this.engine.call('uui_repaint', this.id); this.wake(); });
    this.mirror = new Mirror(this.surfaces, this.el, options.lang);
    this.measure();
    engine.give(describe(options.description, options.words, this.icon));
    const id = engine.call('uui_new', ...this.size, this.fixed(), theme, how(look), color(look.accent));
    if (engine.dead) throw new Error('uui: the module stopped');
    if (id < 0) throw new Error('uui: ' + (engine.read(engine.call('uui_error')) || 'the description was refused'));
    this.id = id;
    engine.views.set(id, this);
    this.giveFamily();
    this.giveTokens(look.tokens);
    this.input = new Input(this);
    this.input.on(window, 'resize', () => this.relayout());
    this.watchScale();
    if (typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => this.relayout());
      this.observer.observe(this.el);
    }
    this.room();
    this.draw(true);
    if (engine.dead) throw new Error('uui: the module stopped');
  }

  // ----- what the app calls -----

  update(ops) {
    if (!ops.length || this.over()) return;
    const tape = state(ops);
    this.tick();
    this.engine.give(tape);
    if (this.engine.call('uui_state', this.id) < 0) throw new Error('uui: ' + this.engine.read(this.engine.call('uui_error')));
    this.settle(false);
  }

  setLook(look) {
    if (this.over()) return;
    // one that is not good is refused before anything of it is kept
    this.engine.themeOf(look.theme);
    this.options.look = look;
    this.giveFamily();
    this.restyle();
    this.giveTokens(look.tokens);
    this.draw(true);
  }

  tokens() {
    const all = {};
    if (!this.over()) for (const line of this.engine.read(this.ask('uui_tokens')).split('\n')) {
      const at = line.indexOf(':');
      if (at > 0) all[line.slice(0, at)] = line.slice(at + 1).trim();
    }
    return all;
  }

  font() {
    const { faces, size, line, weight } = (!this.over() && this.engine.json('uui_font', this.id)) || { faces: [], size: 0, line: 0, weight: 400 };
    return { family: family(faces.join()), faces, size, line, weight };
  }

  relayout() {
    if (this.over()) return;
    const { dpr } = this.surfaces, before = String(this.size), seen = this.seen;
    this.measure();
    if (this.surfaces.dpr !== dpr) this.restyle();
    if (String(this.size) !== before) this.engine.call('uui_size', this.id, ...this.size);
    else if (this.surfaces.dpr === dpr && this.seen === seen) return;
    this.room();
    this.settle(true);
  }

  layers() {
    return { menu: Boolean(this.open & MENUS), panel: Boolean(this.open & PANELS) };
  }

  dismiss(what) {
    const bits = what === 'menus' ? MENUS : what === 'panels' ? PANELS : MENUS | PANELS;
    if (this.open & bits) this.close(bits);
  }

  hostClosed() {
    // the menu that opens closes the one before it, which is no news
    if (this.replaced) this.replaced = false;
    // for the module it is still open when the press comes, or a press on its tool would open it again
    else if (this.hostOpen && !this.beside && this.input && this.input.waiting && !this.over()) this.early = true;
    else if (this.hostOpen) {
      const over = this.over(), { beside } = this;
      this.hostOpen = this.beside = false;
      if (over) return;
      this.send('uui_host_closed');
      // the focus went with it: it is of the entry it was beside
      const root = this.el.getRootNode();
      if (beside && this.open && !root.activeElement && (!document.activeElement || document.activeElement === document.body)) this.mirror.inside = true;
      this.settle(beside);
    }
  }

  key(e) {
    if (this.over() || e.key !== 'F1' || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return false;
    const used = Boolean(this.send('uui_key', F1, CTRL));
    if (used) e.preventDefault();
    this.settle(true);
    return used;
  }

  destroy() {
    if (this.gone) return;
    this.over(); // from inside a call it is refused whole, and may be asked again
    this.gone = true;
    this.quiet();
    if (this.id >= 0) {
      this.engine.views.delete(this.id);
      this.engine.call('uui_free', this.id);
    }
    if (this.surfaces) this.surfaces.clear(true);
    this.el.remove();
  }

  // ----- the module -----

  // Nothing is to be done any more. What the app asks for from inside a call of the module is refused here, before anything changes.
  over() {
    if (this.gone || this.engine.dead) return true;
    if (this.engine.busy) throw new Error('uui: the ribbon was called from inside a call of the module');
    return false;
  }

  /** The module stopped. What is over the page goes; the strip stays until the app takes it away. */
  died() {
    this.quiet();
    this.open = 0;
    if (this.surfaces) this.surfaces.clear(false);
  }

  quiet() {
    clearTimeout(this.timer);
    clearTimeout(this.telling);
    this.telling = 0;
    if (this.input) this.input.close();
    if (this.observer) this.observer.disconnect();
    if (this.unwatch) this.unwatch();
  }

  fixed() {
    return Math.round(this.surfaces.dpr * 65536);
  }

  get scale() {
    return this.surfaces.dpr;
  }

  restyle() {
    const { look } = this.options;
    this.engine.call('uui_look', this.id, this.fixed(), this.engine.themeOf(look.theme), how(look), color(look.accent));
  }

  giveFamily() {
    const { family: wanted = '' } = this.options.look;
    if (wanted === this.family) return;
    this.family = wanted;
    this.engine.give(wanted);
    this.engine.call('uui_family', this.id);
  }

  giveTokens(tokens = {}) {
    // all of them each time: one that a theme does not have is of another
    const { given } = this;
    this.given = Object.assign({}, tokens);
    for (const name in given) if (!(name in tokens)) this.giveToken(name, '');
    for (const name in tokens) this.giveToken(name, tokens[name]);
  }

  giveToken(name, value) {
    this.engine.give(name + ': ' + value);
    this.engine.call('uui_token', this.id);
  }

  tick() {
    return this.engine.call('uui_tick', this.id, performance.now() | 0, this.still.matches ? 0 : 1);
  }

  /** An input: an animation it starts begins at the clock, and what it opens has to know its room. */
  send(name, ...values) {
    this.room();
    this.tick();
    return this.engine.call(name, this.id, ...values);
  }

  /** Something the module answers, that changes nothing. */
  ask(name) {
    return this.engine.call(name, this.id);
  }

  /** After an input: what came of it goes to the app, and then it is shown, now or in the next picture of the browser. */
  settle(now) {
    this.take();
    if (this.over()) return;
    if (now) this.draw(true);
    else this.wake();
  }

  take() {
    if (this.over()) return;
    this.queue.push(...(this.engine.json('uui_events', this.id) || []));
    const was = this.open;
    this.open = this.ask('uui_layers');
    if (was && !this.open) this.stray = true;
    // the app may change the ribbon while it answers: what comes of that waits for its turn
    if (this.handing) return;
    this.handing = true;
    while (this.queue.length && !this.gone) {
      const e = this.queue.shift();
      this.engine.tell(() => this.hand(e));
    }
    this.handing = false;
    this.settleFocus();
  }

  // What closes gives the focus in the module back to its tool. When the focus of the page never left the document no tool has it. The
  // tool of a menu of the app keeps it until that closes, and a press until it ends.
  settleFocus() {
    if (!this.stray || this.open || this.hostOpen || this.input.pressed || this.over()) return;
    this.stray = false;
    // from a slot of what closed it goes back to that tool too, when it came from the ribbon
    const slot = this.slotWithFocus();
    if (!this.mirror.inside && !(slot && slot.surface.told.light && !this.outside())) this.ask('uui_blur');
  }

  // The slot that has the focus of the page, with its surface.
  slotWithFocus() {
    for (const root of [this.el.getRootNode(), this.layer.getRootNode()]) {
      const el = root.activeElement, surface = el && this.surfaces.of(el);
      if (surface && !this.lineOf(el)) return { el, surface };
    }
    return null;
  }

  // Where the focus was before it came to a slot, when that is not in the ribbon and is still there.
  outside() {
    const { before } = this;
    return before && before.isConnected ? before : null;
  }

  // What had the slot with the focus went, or is on its way out: the focus goes back to where it came from, or to the tool that has it now.
  save({ el, surface }) {
    if (this.surfaces.get(surface.key) === surface && !surface.told.leaving) return;
    const to = this.outside();
    if (to) to.focus({ preventScroll: true });
    else this.mirror.inside = true;
  }

  hand(e) {
    const { options } = this;
    switch (e.e) {
      case 'run': options.onRun(e.n); break;
      case 'pick': options.onPick(e.n); break;
      case 'tab': options.onTab(e.id); break;
      case 'form': options.onForm(e.v); break;
      case 'lock': options.onLock(Boolean(e.v)); break;
      case 'places': options.onPlaces(e.v); break;
      case 'shut':
        // the module knows already
        this.hostOpen = this.beside = false;
        if (options.onShut) options.onShut(e.place);
        break;
      case 'open':
        this.replaced = this.hostOpen && !this.early;
        this.hostOpen = true;
        this.beside = Boolean(e.beside);
        this.early = false;
        try {
          options.onOpen(e.place, this.anchor(e.place, e.rect), Boolean(e.keyboard), this.beside);
        } catch (why) {
          // nothing opened that the app could say that closed
          this.replaced = false;
          this.hostClosed();
          throw why;
        } finally {
          this.replaced = false;
        }
        break;
    }
  }

  /** The module had the press: the menu that closed by it is told now, unless another is in its place. */
  pressed() {
    if (!this.early) return;
    this.early = false;
    this.hostClosed();
  }

  // An element where a menu of the app opens. It is in the strip, because the surface of the tool may be gone.
  anchor(place, rect) {
    // the entries of menus have other numbers each time, and one of them at a time has something beside it
    if (place >= ENTRIES) place = ENTRIES;
    let el = this.anchors.get(place);
    if (!el) {
      el = this.el.appendChild(document.createElement('div'));
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'position:absolute;pointer-events:none;';
      this.anchors.set(place, el);
    }
    const { origin, home, dpr } = this.surfaces, [left, top, right, bottom] = rect, { style } = el;
    style.left = (origin[0] + left) / dpr - home[0] + 'px';
    style.top = (origin[1] + top) / dpr - home[1] + 'px';
    style.width = (right - left) / dpr + 'px';
    style.height = (bottom - top) / dpr + 'px';
    return el;
  }

  // ----- places -----

  measure() {
    const dpr = window.devicePixelRatio || 1, box = this.el.getBoundingClientRect(), area = this.options.area();
    this.surfaces.move(box, dpr);
    this.seen = area.width > 0;
    // out of the page it has no size: the last one stays
    if (!this.seen && this.size) return;
    const [x, y] = this.surfaces.origin, width = this.seen ? Math.round((box.left + area.width) * dpr) - x : Math.round(window.innerWidth * dpr);
    const height = this.seen ? Math.round(area.bottom * dpr) - y : Math.round(window.innerHeight * dpr);
    this.size = [Math.max(1, width), Math.max(1, height)];
  }

  /** The page may have scrolled: what is over it goes along with the strip. */
  moved() {
    this.surfaces.move(this.el.getBoundingClientRect(), this.surfaces.dpr);
  }

  // Where what opens may go: what is seen of the page.
  room() {
    this.moved();
    const { origin: [x, y], dpr } = this.surfaces, v = window.visualViewport;
    const [left, top, width, height] = v ? [v.offsetLeft, v.offsetTop, v.width, v.height] : [0, 0, window.innerWidth, window.innerHeight];
    this.engine.call('uui_room', this.id, Math.ceil(left * dpr) - x, Math.ceil(top * dpr) - y, Math.floor((left + width) * dpr) - x, Math.floor((top + height) * dpr) - y);
  }

  at(e) {
    this.moved();
    const { origin: [x, y], dpr } = this.surfaces;
    return [Math.floor(e.clientX * dpr) - x, Math.floor(e.clientY * dpr) - y];
  }

  // A window that goes to another monitor has another scale, and nothing else may change.
  watchScale() {
    const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const changed = () => { this.unwatch(); this.watchScale(); this.relayout(); };
    if (!query.addEventListener) return;
    query.addEventListener('change', changed);
    this.unwatch = () => query.removeEventListener('change', changed);
  }

  // ----- what is shown -----

  wake() {
    if (this.over()) return;
    this.engine.call('uui_moves', this.id, 1, this.seen ? 1 : 0);
    this.engine.beat();
  }

  fonts() {
    this.engine.call('uui_fonts', this.id);
    this.draw(true);
  }

  /** A picture of the browser: what moves goes on, and what waited for its time may open or close. */
  picture() {
    this.draw(false);
    this.take();
  }

  /** Shows what changed. `now` when the elements have to be right at once: a screen reader reads as soon as the key is up. */
  draw(now) {
    clearTimeout(this.timer);
    if (this.over()) return;
    const news = [];
    const due = this.tick(), changed = due && this.show(news);
    if (now || changed) this.describe();
    else if (due) this.tell();
    const wait = this.ask('uui_wake'), more = this.tick();
    this.engine.call('uui_moves', this.id, more ? 1 : 0, this.seen ? 1 : 0);
    if (more) this.engine.beat();
    else if (wait >= 0 && !this.over()) this.timer = setTimeout(() => this.wake(), wait + 1);
    // last, because the app may call us back
    for (const f of news) if (!this.gone) this.engine.tell(f);
  }

  // Paints a frame. True when a surface or a slot came or went; `news` gets what the app is to be told.
  show(news) {
    const frame = this.engine.json('uui_frame', this.id);
    if (!frame) return false;
    const before = Array.from(this.surfaces.all.keys()).join(), { dpr } = this.surfaces, slot = this.slotWithFocus();
    this.mirror.busy = true; // what goes takes the focus with it, and nobody left
    const paint = this.surfaces.sync(frame.surfaces);
    if (slot) this.save(slot);
    this.mirror.busy = false;
    for (const [i, whole] of paint) {
      this.engine.paint(this.surfaces.get(frame.surfaces[i].key).canvas, this.id, i, whole);
      // the surfaces went with it
      if (this.engine.dead) return false;
    }

    if (frame.top !== this.top || frame.tabs !== this.tabs || frame.most !== this.most || dpr !== this.topAt) {
      [this.top, this.tabs, this.most, this.topAt] = [frame.top, frame.tabs, frame.most, dpr];
      this.el.style.height = frame.top / dpr + 'px';
      news.push(() => this.options.onHeight(frame.top / dpr, frame.tabs / dpr, frame.most / dpr));
    }
    this.slots = frame.slots;
    const changed = this.tellSlots(news);
    if (!changed) this.fill();
    return changed || before !== Array.from(this.surfaces.all.keys()).join();
  }

  // What the app is to be told of its slots. True when one came, went or is in another surface.
  tellSlots(news) {
    const now = new Map(this.slots.map((s) => [s.n, s]));
    let changed = false;
    for (const n of this.shown.keys()) if (!now.has(n)) {
      changed = true;
      news.push(() => {
        this.options.slotShown(n, null);
        // where the app did not take it to a place of its own
        const el = this.live.get(n);
        if (el && !this.shown.has(n) && (this.surfaces.of(el) || !el.isConnected)) el.remove();
      });
    }
    for (const [n, s] of now) {
      const was = this.shown.get(n), how = { small: Boolean(s.small), count: s.count };
      if (!was || was.surface !== s.surface) changed = true;
      if (!was || was.small !== how.small || was.count !== how.count) news.push(() => this.options.slotShown(n, how));
      now.set(n, { ...how, surface: s.surface });
    }
    this.shown = now;
    return changed;
  }

  // Puts each slot in the element of its line. The places are those of the frame, which the lines may be behind of.
  fill() {
    for (const { n, surface, rect } of this.slots) {
      const spare = this.spares.get(n), s = this.surfaces.get(surface);
      if (!s) continue;
      let node = this.mirror.slot(n, surface);
      if (!node) {
        node = spare && spare.surface === s ? spare : { el: s.el.appendChild(document.createElement('div')), surface: s, box: null };
        node.el.style.position = 'absolute';
        this.spares.set(n, node);
      }
      if (!this.live.has(n)) {
        // asked for once: where there is an error the place stays empty
        let el = null;
        this.engine.tell(() => { el = this.options.slot(n); });
        this.live.set(n, el || document.createElement('div'));
      }
      const el = this.live.get(n);
      node.held = el;
      [node.el.style.display, node.el.style.gridTemplate] = ['grid', '100% / 100%']; // the slot fills it
      this.mirror.shape(node, rect);
      if (el.parentNode !== node.el) node.el.appendChild(el);
      if (spare && spare !== node) {
        spare.el.remove();
        if (this.spares.get(n) === spare) this.spares.delete(n);
      }
    }
    for (const [n, spare] of this.spares) if (!this.shown.has(n)) {
      spare.el.remove();
      this.spares.delete(n);
    }
  }

  // Describes, but not again so soon: a drag changes the lines at every frame.
  tell() {
    if (this.telling) return;
    const wait = this.told + TELL_EACH - performance.now();
    if (wait > 0) this.telling = setTimeout(() => this.describe(), wait);
    else this.describe();
  }

  describe() {
    clearTimeout(this.telling);
    this.telling = 0;
    if (this.over()) return;
    this.told = performance.now();
    const text = this.engine.read(this.ask('uui_access'));
    if (!text) return;
    this.mirror.update(text);
    this.fill();
    this.mirror.focus();
  }

  // ----- what the input asks -----

  made(surface) {
    if (surface.kind === 'strip') return;
    if (this.options.lang) surface.el.lang = this.options.lang;
    this.input.listen(surface.el);
  }

  cursor(shape) {
    this.surfaces.cursor(shape);
  }

  isSlot(el) {
    for (const slot of this.live.values()) if (slot === el) return true;
    return false;
  }

  isSurface(el) {
    if (el === this.el) return true;
    for (const s of this.surfaces.all.values()) if (s.el === el) return true;
    return false;
  }

  // Something of the app that is over the page and has the keys.
  hostPopup(selector) {
    return this.layer.getRootNode().querySelector(selector) !== null;
  }

  /** Closes what is open; with a surface, only what is above it. */
  close(bits, surface) {
    this.send('uui_dismiss', bits, surface ? Math.max(0, Array.from(this.surfaces.all.values()).indexOf(surface)) : 0);
    this.settle(true);
  }

  // The line that has the element, but not when it is in a slot.
  lineOf(el) {
    for (let at = el; at; at = at.parentNode) {
      if (this.isSlot(at)) return null;
      if (at.uuiLine) return this.mirror.nodes.get(at.uuiLine.key) === at.uuiLine ? at.uuiLine : null;
    }
    return null;
  }

  /** The focus of the page came to a line. */
  entered(el) {
    const { mirror } = this, node = mirror.busy ? null : this.lineOf(el);
    if (!node) return;
    const back = mirror.away; // from another window: the ribbon still has its focus
    mirror.inside = true;
    mirror.away = false;
    const target = mirror.target();
    if (back) this.send('uui_active', 1);
    if (!target || target.node !== node) this.send('uui_do', node.line, 0, 0);
    this.settle(true);
  }

  /** The focus of the page came to a slot. */
  enteredSlot(e) {
    const from = e.relatedTarget;
    if (this.mirror.busy || (from && this.surfaces.of(from) && !this.lineOf(from))) return; // from one slot to another
    this.before = from && !this.surfaces.of(from) ? from : null;
  }

  /** The focus of the page left a slot. In a panel that is to leave the panel, unless it goes to another part of the ribbon or to a menu of the app. */
  leftSlot(e) {
    const { relatedTarget: to } = e, from = this.surfaces.of(e.target);
    if (this.mirror.busy || !to || !this.open || !from || !from.told.light || this.surfaces.of(to) || this.input.isHost(to)) return;
    this.close(MENUS | PANELS);
  }

  /** The focus of the page left a line. */
  left(e) {
    const { mirror } = this, to = e.relatedTarget;
    if (mirror.busy || !mirror.inside || this.lineOf(to)) return;
    mirror.away = e.target.getRootNode().activeElement === e.target;
    if (mirror.away) this.send('uui_active', 0);
    else {
      mirror.inside = false;
      // to leave closes what is open; a slot in it, and a menu of the app over it, are still a part of it
      if (!this.open || !(this.hostOpen || (to && this.surfaces.of(to)))) this.send('uui_blur');
    }
    this.settle(true);
  }
}
