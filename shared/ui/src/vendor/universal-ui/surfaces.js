// SPDX-License-Identifier: MPL-2.0
// The surfaces of a ribbon: an element with a canvas for the strip and for each thing over the page (loose toolbars, menus,
// panels, tips). They are kept by the key the module gives, and their pixels are pixels of the display.

const BARS = 970, LINE = 975, POPUPS = 980, LAST = 989;
const PLAIN = 'position:absolute;margin:0;padding:0;border:0;left:0;top:0;outline:none;touch-action:none;user-select:none;-webkit-user-select:none;';
// Nothing of these is for the pointer.
const ONLY_SEEN = /^(line|tip)$/;

export class Surfaces {
  /**
   * `strip` is where the strip goes, and `layer` where the others do; `made` is told of each new element, and `lost` when a
   * canvas lost its image.
   */
  constructor(strip, layer, made, lost) {
    Object.assign(this, { strip, layer, made, lost });
    this.all = new Map();
    this.origin = [0, 0]; // the corner of the strip in the window of the browser, in pixels of the display
    this.home = [0, 0]; // the corner of the element of the strip there, in CSS pixels
    this.dpr = 1;
    this.shape = 'default';
  }

  get(key) {
    return this.all.get(key);
  }

  has(key) {
    return this.all.has(key);
  }

  /** The surface an element is in. */
  of(el) {
    if (el) for (const s of this.all.values()) if (s.el.contains(el)) return s;
    return null;
  }

  /** The strip went to another place, or its pixels have another size. True when it did. */
  move(box, dpr) {
    const [x, y] = this.home;
    if (x === box.left && y === box.top && dpr === this.dpr) return false;
    this.home = [box.left, box.top];
    this.dpr = dpr;
    this.origin = [Math.round(box.left * dpr), Math.round(box.top * dpr)];
    for (const s of this.all.values()) this.put(s);
    return true;
  }

  /** Makes the surfaces those of a frame. Answers which ones are to be painted: [index, all of it]. */
  sync(list) {
    const kept = new Map(), paint = [];
    let popups = 0;
    list.forEach((told, i) => {
      const s = this.all.get(told.key) || this.make(told);
      kept.set(told.key, s);
      const w = Math.max(1, told.rect[2] - told.rect[0]), h = Math.max(1, told.rect[3] - told.rect[1]);
      const whole = s.canvas.width !== w || s.canvas.height !== h || !s.painted;
      if (whole) {
        s.canvas.width = w;
        s.canvas.height = h;
        s.painted = true;
      }
      if (whole || told.dirty) paint.push([i, whole]);
      s.told = told;
      s.rect = told.rect;
      s.z = told.kind === 'strip' ? 0 : told.kind === 'bar' ? BARS : told.kind === 'line' ? LINE : Math.min(LAST, POPUPS + popups++);
      this.put(s);
    });
    for (const [key, s] of this.all) if (!kept.has(key)) s.el.remove();
    this.all = kept;
    this.order();
    return paint;
  }

  make({ key, kind }) {
    const el = document.createElement('div'), canvas = el.appendChild(document.createElement('canvas'));
    el.style.cssText = PLAIN + (kind === 'strip' ? '' : 'position:fixed;');
    el.style.cursor = this.shape;
    canvas.style.cssText = PLAIN + 'display:block;width:100%;height:100%;';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('contextrestored', this.lost);
    (kind === 'strip' ? this.strip : this.layer).appendChild(el);
    const s = { key, kind, el, canvas, rect: [0, 0, 0, 0], z: 0, painted: false, told: null };
    this.made(s);
    return s;
  }

  // The elements of the layer in the order of the list. The one that was raised stays where it is and the others go before it: an
  // element that is moved loses the pointer and the focus. For the same reason the one with the focus never moves, and the others
  // go around it.
  order() {
    const ours = new Set(), focus = this.layer.getRootNode().activeElement;
    for (const s of this.all.values()) if (s.kind !== 'strip') ours.add(s.el);
    let at = this.layer.firstChild;
    const skip = () => { while (at && !ours.has(at)) at = at.nextSibling; };
    for (const el of ours) {
      skip();
      // those between the two are for after it, and their turn comes
      if (at === el || (focus && el.contains(focus))) at = el.nextSibling;
      else this.layer.insertBefore(el, at);
    }
  }

  put({ el, kind, rect, told, z }) {
    if (!told) return;
    const { style } = el, { dpr } = this, strip = kind === 'strip';
    const [x, y] = told.offset || [0, 0];
    style.left = (this.origin[0] + rect[0]) / dpr - (strip ? this.home[0] : 0) + 'px';
    style.top = (this.origin[1] + rect[1]) / dpr - (strip ? this.home[1] : 0) + 'px';
    style.width = Math.max(1, rect[2] - rect[0]) / dpr + 'px';
    style.height = Math.max(1, rect[3] - rect[1]) / dpr + 'px';
    style.zIndex = strip ? 'auto' : String(z);
    style.opacity = told.opacity === undefined || told.opacity >= 255 ? '' : String(told.opacity / 255);
    style.transform = x || y ? `translate(${x / dpr}px,${y / dpr}px)` : '';
    style.pointerEvents = told.leaving || ONLY_SEEN.test(kind) ? 'none' : 'auto';
  }

  cursor(shape) {
    if (shape === this.shape) return;
    this.shape = shape;
    for (const s of this.all.values()) s.el.style.cursor = shape;
  }

  /** Takes away what is over the page, or all of it. */
  clear(all) {
    for (const [key, s] of this.all) if (all || s.kind !== 'strip') {
      s.el.remove();
      this.all.delete(key);
    }
  }
}
