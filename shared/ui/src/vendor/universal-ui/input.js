// SPDX-License-Identifier: MPL-2.0
// Pointer and keyboard for a ribbon. What the pointer does goes to the module by its place; nothing here gives the focus to
// anything, so the document of the app keeps it.

const KEYS = ['Enter', ' ', 'Escape', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete'];
const CURSORS = ['default', 'pointer', 'text', 'ew-resize', 'ns-resize', 'nwse-resize', 'nesw-resize', 'move'];
const MOVE = 0, DOWN = 1, UP = 2, LEAVE = 3, SECOND = 4;
const MENUS = 1, PANELS = 2;
const TAB = 3, SPACE = 32;
// The menus, galleries and dialogs of the app that open from a ribbon.
const HOST = ['uo-menu', 'uo-gal-pop', 'uo-dialog'];
const OPEN = '.uo-menu,.uo-gal-pop,.uo-dialog[open]';
const CAN_FOCUS = 'input,button,select,textarea,a[href],[tabindex]';

export const mods = (e) => (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0);
const chord = (e) => e.ctrlKey || e.metaKey || e.altKey;

/** The number of a key for the module, or -1: its place in the table, 100 and the number of a function key, or 1000 and a letter. */
export function keyCode(e) {
  const known = KEYS.indexOf(e.key), fn = /^F(\d+)$/.exec(e.key);
  if (known >= 0) return known;
  if (fn) return 100 + Number(fn[1]);
  // AltGr comes as Ctrl+Alt and types characters.
  return chord(e) && !(e.ctrlKey && e.altKey) && e.key.length === 1 ? 1000 + e.key.toLowerCase().codePointAt(0) : -1;
}

const isHost = (node) => Boolean(node.classList) && HOST.some((name) => node.classList.contains(name));
const FOLLOWING = 4, PRECEDING = 2;

export class Input {
  constructor(view) {
    this.view = view;
    this.pressed = false; // a button is down on the drawing
    this.by = 0; // the pointer that pressed; another finger is not of the ribbon until it ends
    this.real = false; // the click that comes is of the pointer, and not of a screen reader
    this.hover = false; // the module has the pointer
    this.clicks = 0;
    this.last = { at: [0, 0], when: -1e9 };
    this.waiting = null; // the press of the pointer whose mousedown did not come yet
    this.off = [];
    this.listen(view.el);
    this.strip();
    this.page();
  }

  on(target, name, f, options) {
    target.addEventListener(name, f, options);
    this.off.push(() => target.removeEventListener(name, f, options));
  }

  close() {
    this.off.forEach((f) => f());
    this.off = [];
  }

  // The slot an event is in, if it is in one.
  slot(e) {
    return e.composedPath().find((el) => this.view.isSlot(el)) || null;
  }

  pointer(kind, e, count = 0) {
    const [x, y] = this.view.at(e);
    this.hover = kind !== LEAVE;
    this.view.send('uui_pointer', kind, x, y, count, mods(e));
    this.view.cursor(CURSORS[this.view.ask('uui_cursor')] || 'default');
  }

  /** An element is in a menu, a gallery or a dialog of the app. */
  isHost(el) {
    for (let at = el; at; at = at.parentNode) if (isHost(at)) return true;
    return false;
  }

  leave(e) {
    if (!this.hover || this.pressed) return;
    this.pointer(LEAVE, e);
    this.view.settle(false);
  }

  /** What comes to a surface. That of the strip is inside the root, which has the pointer while a button is down. */
  listen(el) {
    const { view } = this;
    // Its place in the page is of the slot: nothing there is for the module.
    const own = (f) => (e) => { if (!view.gone && !this.slot(e)) f(e); };
    el.addEventListener('pointerdown', own((e) => {
      if (e.button !== 0 && e.button !== 2) return;
      if (this.pressed) {
        if (e.pointerId !== this.by) {
          e.preventDefault();
          return;
        }
        this.end(e, [LEAVE, UP]); // nobody told that it ended
        if (view.over()) return;
      }
      this.by = e.pointerId;
      this.pressed = this.real = true;
      // The surface may go away in the middle of a drag, and the root does not.
      view.el.setPointerCapture(e.pointerId);
      this.waiting = e;
      if (e.pointerType === 'mouse' && !e.defaultPrevented) return;
      // That of a finger comes once it is up, and that of a pen may not come: the page gets one now, and not another later.
      e.preventDefault();
      const { clientX, clientY, screenX, screenY, button, ctrlKey, shiftKey, altKey, metaKey } = e;
      e.target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true, view: window, detail: 1, buttons: button ? 2 : 1, clientX, clientY, screenX, screenY, button, ctrlKey, shiftKey, altKey, metaKey }));
      this.press();
    }));
    // The menus of a page close with a mousedown somewhere else. They hear it on its way here, before anything opens by it. It is also what
    // gives the focus and starts a selection.
    el.addEventListener('mousedown', own((e) => { e.preventDefault(); this.press(); }));
    el.addEventListener('contextmenu', own((e) => e.preventDefault()));
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.by) this.press();
      if (view.gone || (this.pressed && e.pointerId !== this.by)) return;
      // the button went up where nobody saw it, as over a message of the browser
      if (this.pressed && !e.buttons) this.end(e, [LEAVE, UP]);
      if (view.over()) return;
      if (!this.pressed && this.slot(e)) return this.leave(e);
      this.pointer(MOVE, e);
      view.settle(false);
    });
    el.addEventListener('pointerleave', (e) => {
      // From one surface to another the pointer did not leave.
      if (!view.gone && !view.surfaces.of(e.relatedTarget)) this.leave(e);
    });
    el.addEventListener('wheel', own((e) => {
      if (e.ctrlKey) return;
      const [x, y] = view.at(e), dy = Math.round(e.deltaY * (e.deltaMode === 1 ? 20 : 1) * view.scale);
      if (view.send('uui_wheel', x, y, dy)) e.preventDefault();
      view.settle(false);
    }), { passive: false });
    // The click of a screen reader has no press before it.
    el.addEventListener('click', own((e) => {
      const real = this.real && e.detail > 0, node = view.mirror.of(e.target);
      this.real = false;
      if (real || !node || !node.role) return;
      view.send('uui_do', node.line, 1, 0);
      view.settle(true);
    }));
    // While something is open the keys are taken before they come here.
    el.addEventListener('keydown', own((e) => this.key(e)));
    el.addEventListener('focusin', (e) => { if (!view.gone) this.slot(e) ? view.enteredSlot(e) : view.entered(e.target); });
    el.addEventListener('focusout', (e) => { if (!view.gone) this.slot(e) ? view.leftSlot(e) : view.left(e); });
  }

  // The press that the page has heard goes to the module. Where the page kept its mousedown to itself, it goes with what comes next.
  press() {
    const { view, waiting: e } = this;
    if (!e) return;
    if (view.over()) {
      this.waiting = null;
      return;
    }
    const at = view.at(e), { last } = this, near = Math.abs(at[0] - last.at[0]) < 4 * view.scale && Math.abs(at[1] - last.at[1]) < 4 * view.scale;
    this.clicks = near && e.timeStamp - last.when < 500 ? this.clicks + 1 : 1;
    this.last = { at, when: e.timeStamp };
    this.pointer(MOVE, e);
    this.pointer(e.button ? SECOND : DOWN, e, this.clicks);
    this.waiting = null;
    view.settle(true);
    view.pressed();
  }

  // The rest of a press, wherever it goes.
  strip() {
    const { el } = this.view;
    el.addEventListener('pointerup', (e) => this.end(e, [UP]));
    // The last one comes after every other too, and then there is no press any more.
    for (const name of ['pointercancel', 'lostpointercapture']) el.addEventListener(name, (e) => this.end(e, [LEAVE, UP]));
  }

  end(e, kinds) {
    if (!this.pressed || this.view.gone || e.pointerId !== this.by) return;
    this.press();
    if (this.view.gone) return;
    this.pressed = false;
    kinds.forEach((kind) => this.pointer(kind, e));
    this.view.settle(true);
  }

  // What happens in the page around it.
  page() {
    const { view } = this;
    this.on(document, 'keydown', (e) => {
      if (view.gone || e.isComposing || e.keyCode === 229) return;
      if (this.pressed && e.key === 'Escape') return this.take(e); // a drag goes back
      // A tip goes without the pointer. It is over the page and has no key, so this one goes on.
      if (e.key === 'Escape' && view.surfaces.has('tip')) {
        this.hover = false;
        view.send('uui_pointer', LEAVE, -1, -1, 0, 0);
        view.settle(true);
      }
      // The menus of the app have their own keys, and what is in a slot too.
      if (!view.open || view.hostOpen || e.composedPath().some(isHost) || view.hostPopup(OPEN)) return;
      if (!this.slot(e) || e.key === 'Escape') this.take(e);
    }, true);
    this.on(document, 'pointerdown', (e) => {
      if (view.gone || !view.open) return;
      const path = e.composedPath(), slot = this.slot(e);
      if (path.some(isHost)) return;
      // A slot takes the press, so the module does not see it: what is open over it closes all the same, and what it is in stays.
      if (slot) view.close(MENUS | PANELS, view.surfaces.of(slot));
      else if (!path.some((el) => view.isSurface(el))) view.close(MENUS | PANELS);
    }, true);
    // A press in a frame of the page is told to nobody here, but the frame takes the focus of the window.
    this.on(window, 'blur', () => {
      if (view.gone || !view.open) return;
      let el = document.activeElement;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
      if (el && el.tagName === 'IFRAME') view.close(MENUS | PANELS);
    });
    // A scroll does not leave its shadow root, so each root around the ribbon is asked.
    const roots = new Set([document]);
    for (let at of [view.el, view.layer]) while ((at = at.getRootNode()) && at.host) {
      roots.add(at);
      at = at.host;
    }
    for (const root of roots) this.on(root, 'scroll', (e) => {
      if (view.gone) return;
      const path = e.composedPath();
      if (path.some((el) => view.isSurface(el) || isHost(el))) return;
      view.moved();
      if (view.open) view.close(MENUS | PANELS);
    }, true);
  }

  // A key while something is open: it does not go on to the document of the app, whether it was used or not.
  take(e) {
    if (/^(Shift|Control|Alt|AltGraph|Meta|CapsLock)$/.test(e.key)) return;
    e.stopPropagation();
    this.key(e);
    // A chord edits the document too, or is a command of the app, which does not hear of it now. What a function key does is of the
    // browser.
    if (!/^F\d+$/.test(e.key)) e.preventDefault();
  }

  key(e) {
    const { view } = this;
    if (e.isComposing || e.keyCode === 229) return;
    const code = keyCode(e), { open } = view;
    let used = 0;
    if (code >= 0) {
      if (code === TAB && this.toSlot(e)) return;
      used = view.send('uui_key', code, mods(e));
      if (used === 2) view.send('uui_char', SPACE);
    } else if (!chord(e) && Array.from(e.key).length === 1) used = view.send('uui_char', e.key.codePointAt(0));
    else return;
    if (used) {
      e.preventDefault();
      e.stopPropagation();
    }
    // A Tab that was not used leaves: the browser goes on from this element.
    view.settle(true);
    // It came to another component, or round to the same one: the slots before the tool it stands on come first.
    const { mirror } = view, now = used && code === TAB && open === view.open && mirror.inside && !view.over() ? mirror.target() : null;
    if (now) {
      const passed = this.fields(now.node, e.shiftKey ? FOLLOWING : PRECEDING), first = e.shiftKey ? passed.pop() : passed[0];
      if (first) first.focus();
    }
  }

  // What takes the focus in the slots of the component of a line, before it or after it.
  fields(node, side) {
    const { view } = this, inside = [];
    for (const slot of view.mirror.slotsOf(node)) {
      for (const el of [slot, ...slot.querySelectorAll(CAN_FOCUS)]) {
        if (el.matches(CAN_FOCUS) && !el.disabled && el.tabIndex >= 0 && el.getClientRects().length) inside.push(el);
      }
    }
    return inside.filter((el) => node.el.compareDocumentPosition(el) & side);
  }

  // The module does not know what is inside a slot: Tab goes there before it goes to the next component.
  toSlot(e) {
    const node = this.view.mirror.of(e.composedPath()[0]);
    if (!node) return false;
    const there = this.fields(node, e.shiftKey ? PRECEDING : FOLLOWING), next = e.shiftKey ? there.pop() : there[0];
    if (!next) return false;
    e.preventDefault();
    e.stopPropagation();
    next.focus();
    return true;
  }
}
