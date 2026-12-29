// SPDX-License-Identifier: MPL-2.0
// The mirror: the lines of the accessibility tree as elements over the drawing, for screen readers and for the keyboard. There is
// one element for each line, in CSS pixels, inside the surface that shows it. They paint nothing. No line of a ribbon is a field:
// those of the app are in slots, whose elements go inside the element of their line.
import { ALLOWED, INTERACTIVE, KEEPS_FOCUS, OWNS, TEXT, hasLevels, roleOf, shortcut } from './aria.js';

const BOX = 'position:absolute;margin:0;padding:0;border:0;outline:none;white-space:nowrap;';
const HEARD = 10000; // how long a message stays in its region, in milliseconds
let mirrors = 0;

const active = (el) => el.getRootNode().activeElement;

export class Mirror {
  /** `surfaces` has the surface of each line, and `root` gets the two regions for messages. */
  constructor(surfaces, root, lang) {
    this.surfaces = surfaces;
    this.lang = lang;
    this.uid = 'uui-' + ++mirrors + '-';
    this.nodes = new Map(); // by component and item
    this.stops = [];
    this.focused = null;
    this.pointing = null;
    this.text = '';
    this.inside = false; // the focus of the page is here
    this.away = false; // the window lost the focus, and not this ribbon
    this.busy = false; // the elements change by us, not by the user
    this.regions = {};
    for (const how of ['polite', 'assertive']) {
      const el = this.regions[how] = root.appendChild(document.createElement('div'));
      el.setAttribute('aria-live', how);
      el.style.cssText = BOX + 'left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
    }
  }

  /** The line an element is of. */
  of(el) {
    while (el && !el.uuiLine) el = el.parentNode;
    return (el && el.uuiLine) || null;
  }

  /** The line of a slot in a surface: an item, because a panel that is only for the slot has its number too. */
  slot(n, surface) {
    for (const node of this.nodes.values()) if (node.n.n === n && node.n.item !== undefined && node.surface.key === surface) return node;
    return null;
  }

  /** The elements in the slots of the component a line is of, in their order. */
  slotsOf(node) {
    return Array.from(this.nodes.values()).filter((other) => other.held && other.n.node === node.n.node).map((other) => other.held);
  }

  /** Makes the elements what the module says, from its JSON. */
  update(json) {
    if (json === this.text) return;
    const first = !this.text, lines = JSON.parse(json);
    this.text = json;
    this.busy = true;
    const kept = new Map(), path = [];
    this.stops = [];
    this.focused = null;
    const order = [];
    lines.forEach((n, line) => {
      // what is not in a surface is not seen, and neither is what it has
      const surface = this.surfaces.get(n.surface);
      path.length = n.depth;
      if (!surface) return;
      let parent = path[n.depth - 1] || null, beside = null;
      const role = n.role === 'grid' && hasLevels(lines, line) ? 'treegrid' : roleOf(n, parent, lines[line + 1]);
      if (parent && OWNS[parent.role] && !OWNS[parent.role].test(role)) (beside = parent, parent = parent.parent);
      const key = n.node + (n.item === undefined ? '' : '-' + n.item), old = this.nodes.get(key);
      // another command in the same place is another element: with the same one nobody hears that it changed
      const node = old && old.role === role && old.surface === surface && old.n.n === n.n ? old : this.make(role, key);
      // the parent is the one it has in the tree; the box is the element it goes in
      Object.assign(node, { n, line, parent, beside, surface, box: parent && parent.surface === surface ? parent : null, last: null });
      kept.set(key, node);
      path[n.depth] = node;
      if (n.stop) this.stops.push(node);
      if (n.focused && n.item === undefined) this.focused = node;
      order.push(node);
    });
    // What is put next to its component keeps the order it is read in: its items before it, its children after it.
    for (const node of order.slice()) if (node.beside && node.n.item !== undefined) {
      order.splice(order.indexOf(node), 1);
      order.splice(order.indexOf(node.beside), 0, node);
    }
    for (const [key, node] of this.nodes) if (kept.get(key) !== node) node.el.remove();
    this.nodes = kept;
    const last = new Map(); // what was put last in each surface; first there is its canvas
    for (const node of order) {
      this.place(node, last);
      this.write(node, first);
    }
    this.busy = false;
  }

  make(role, key) {
    const el = document.createElement('div'), node = { el, role, key, kind: 'div', had: {}, held: null, words: null, said: undefined };
    el.uuiLine = node;
    el.id = this.uid + key;
    el.style.cssText = BOX;
    if (role) el.setAttribute('role', role);
    if (TEXT.test(role)) {
      el.style.overflow = 'hidden';
      el.style.opacity = '0';
      node.words = el.appendChild(document.createTextNode(''));
    }
    return node;
  }

  // Only what is out of order moves: an element that is moved loses the focus.
  place(node, last) {
    const { box, surface, el } = node, into = box ? box.el : surface.el;
    const before = box ? box.last || box.words : last.get(surface) || surface.canvas;
    const at = before ? before.nextSibling : into.firstChild;
    if (at !== el) into.insertBefore(el, at);
    if (box) box.last = el;
    else last.set(surface, el);
  }

  set(node, name, value) {
    if (value === undefined || value === null || value === false || value === '' || (ALLOWED[name] && !ALLOWED[name].test(node.role))) value = null;
    else value = String(value);
    if ((node.had[name] === undefined ? null : node.had[name]) === value) return;
    node.had[name] = value;
    if (value === null) node.el.removeAttribute(name);
    else node.el.setAttribute(name, value);
  }

  write(node, first) {
    const { n, role } = node, set = (name, value) => this.set(node, name, value);
    // The value of a button or of a line of a list is a part of what it says.
    const spoken = (n.name || '') + (n.value && !n.range ? (n.name ? ', ' : '') + n.value : '');
    if (node.words) {
      if (node.words.data !== spoken) node.words.data = spoken;
    } else set('aria-label', spoken);

    const said = node.said, says = [spoken, n.description].filter(Boolean).join('. ');
    node.said = says;
    // The region tells it; the element would tell it again.
    if (role === 'status') set('aria-live', 'off');
    if (n.live && role !== 'alert' && !first && says && says !== said) this.announce(says, n.live);

    set(role === 'button' ? 'aria-pressed' : 'aria-checked', n.checked);
    // false is told too
    set('aria-selected', n.selected === undefined ? null : String(n.selected));
    set('aria-expanded', n.expanded === undefined ? null : String(n.expanded));
    set('aria-current', role === 'link' && (n.current || n.selected) ? 'page' : n.current);
    set('aria-disabled', n.disabled);
    set('aria-description', n.description);
    set('aria-orientation', n.vertical === undefined ? null : n.vertical ? 'vertical' : 'horizontal');
    set('aria-haspopup', n.popup || (role === 'combobox' ? 'listbox' : null));
    set('aria-keyshortcuts', n.shortcut && shortcut(n.shortcut));
    set('aria-level', role === 'heading' ? n.level || 2 : n.level);
    if (n.position) {
      set('aria-posinset', n.position[0]);
      set('aria-setsize', n.position[1]);
    }
    if (n.range) ['now', 'min', 'max'].forEach((name, i) => set('aria-value' + name, String(n.range[i])));
    const popup = n.opens === undefined ? null : this.nodes.get(String(n.opens));
    set('aria-controls', popup && popup.el.id);
    set('data-tab', n.tab);
    set('data-g', n.group);
    set('data-n', n.n);

    // what waits out of sight beside the surface would make the page wider
    // and what is larger than its surface, as the ribbon, which is as large as the area of the document, would take the pointer from the page
    const [left, top, right, bottom] = n.rect, on = node.surface.rect;
    const seen = [Math.max(left, on[0]), Math.max(top, on[1]), Math.min(right, on[2]), Math.min(bottom, on[3])];
    if (left >= on[2]) this.shape(node, [on[2] - (right - left), top, on[2], bottom]);
    else this.shape(node, seen[0] < seen[2] && seen[1] < seen[3] ? seen : n.rect);
  }

  /** Puts an element where a rectangle of the window is. */
  shape(node, rect) {
    // from the surface, which may have moved since the lines around this one were written
    const { surface, box } = node, inner = [rect[0] - surface.rect[0], rect[1] - surface.rect[1]], from = box ? box.inner : [0, 0];
    node.inner = inner;
    const { dpr } = this.surfaces, { style } = node.el;
    const at = [inner[0] - from[0], inner[1] - from[1], rect[2] - rect[0], rect[3] - rect[1]].map((v) => v / dpr + 'px'), said = at.join();
    if (said === node.shaped) return;
    node.shaped = said;
    [style.left, style.top, style.width, style.height] = at;
  }

  announce(text, how) {
    const line = this.regions[how].appendChild(document.createElement('div'));
    if (this.lang) line.lang = this.lang;
    line.textContent = text;
    setTimeout(() => line.remove(), HEARD);
  }

  // The line that has the focus of the page, by the one of the module; and in `active` the one it points at.
  target() {
    const node = this.focused;
    if (!node) return null;
    const item = node.n.active === undefined ? null : this.nodes.get(node.key + '-' + node.n.active) || null;
    if (item && (item.beside || (item.parent && item.parent.beside) || !KEEPS_FOCUS.test(node.role))) return { node: item, active: null };
    return { node, active: item };
  }

  /** The focus of the page goes to the line that has it in the module, when it is in the ribbon. */
  focus() {
    const target = this.target(), pointing = target && target.active ? target.node : null;
    if (this.pointing && this.pointing !== pointing) this.set(this.pointing, 'aria-activedescendant', null);
    this.pointing = pointing;
    if (pointing) this.set(pointing, 'aria-activedescendant', target.active.el.id);
    if (target && this.inside && !this.away) {
      const { el, parent } = target.node;
      // Firefox tells of a new menu after a focus given in it at once, and NVDA then keeps the next Escape for itself.
      if (parent && parent.role === 'menu' && !parent.told) {
        parent.told = true;
        setTimeout(() => { if (parent.el.isConnected) this.focus(); }, 50);
        // The menu that was here before took the focus with it: what opened this one has it meanwhile.
        const opener = Array.from(this.nodes.values()).filter((node) => node.n.expanded && node.n.popup).pop();
        if (opener && !this.of(active(opener.el))) this.give(opener.el);
      } else if (active(el) !== el) this.give(el);
    }
    this.entrances();
  }

  give(el) {
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
    this.busy = true;
    el.focus({ preventScroll: true });
    this.busy = false;
  }

  // While the focus is out, Tab may come to every stop: from a slot it goes to the next one. While it is in, only the line with the
  // focus is one, and the module says where it goes, until it lets it out.
  entrances() {
    const ends = new Set();
    if (!this.inside) for (const node of this.stops) {
      ends.add((node.n.active !== undefined && !KEEPS_FOCUS.test(node.role) && this.nodes.get(node.key + '-' + node.n.active)) || node);
    }
    for (const node of this.nodes.values()) {
      const has = active(node.el) === node.el;
      const can = (node.n.stop && (node.n.active === undefined || KEEPS_FOCUS.test(node.role))) || INTERACTIVE.test(node.role) || node === this.focused || has;
      this.set(node, 'tabindex', (this.inside ? has : ends.has(node)) ? '0' : can && !node.n.disabled ? '-1' : null);
    }
  }
}
