// SPDX-License-Identifier: MPL-2.0
// Letters for the module: what crates/uui-text-web imports as "text". Each one is drawn on a canvas the first time it is used, and
// read back as coverage. The family "uui-app-icons" has the icons of the app in the place of letters.

export const ICONS = 'uui-app-icons';
// Among the names of the fonts: the letters are light on something dark. The browser makes those heavier than dark ones.
export const LIGHT = 'uui-light';

// What CSS has no quotes around.
const GENERIC = ['serif', 'sans-serif', 'monospace', 'system-ui', 'cursive', 'fantasy', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', '-apple-system', 'BlinkMacSystemFont'];

const names = (faces) => faces.split(',').map((f) => f.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
// The faces of a theme as CSS has them.
export const family = (faces) => names(faces).filter((f) => f !== 'sans-serif' && f !== LIGHT).map((f) => (GENERIC.includes(f) ? f : '"' + f + '"')).concat('sans-serif').join(',');
const slant = (italic) => (italic ? 'italic ' : '');

/** A font of the module as CSS has it; the size is in 1/64 of a pixel. */
export const cssFont = (size64, weight, faces, italic) => slant(italic) + weight + ' ' + size64 / 64 + 'px ' + family(faces);

/**
 * The functions of the module "text", and what they keep.
 * `memory` gives the memory of the module, asked for at each use. `iconPath` gives the path of the icon with a number, in the box
 * 0 -960 960 960, or nothing.
 */
export function createText(memory, iconPath = () => null) {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const utf8 = new TextDecoder();
  const read = (at, len) => utf8.decode(new Uint8Array(memory().buffer, at, len));
  const fonts = [];
  let known = new Map(); // the number of each font, by what CSS calls it

  function measure(size64, weight, faces, italic, css) {
    const size = size64 / 64;
    // The capitals of the icons are as high as the size, so that an icon is in the middle where a label would be.
    if (names(faces).includes(ICONS)) return { size, ascent: Math.round(size), descent: 0, cap: size64, cell: Math.ceil(size) + 4 };
    pen.font = css;
    const m = pen.measureText('Hg');
    // fontBoundingBox is newer than the canvas: the usual share of the size serves where it is missing.
    const ascent = Math.round(m.fontBoundingBoxAscent || size * 0.93);
    const descent = Math.round(m.fontBoundingBoxDescent || size * 0.24);
    // The height of a capital, from a large one: at the size of a label it would be a whole number of pixels.
    pen.font = slant(italic) + weight + ' 512px ' + family(faces);
    const cap = pen.measureText('H').actualBoundingBoxAscent || 512 * 0.7;
    // Room on every side for what leaves the advance box.
    return { css, light: names(faces).includes(LIGHT), ascent, descent, cap: Math.round((cap / 512) * size64), cell: Math.ceil(size * 2.5) + 8 };
  }

  // Clears a square of the canvas for a letter.
  function clear(cell) {
    // A new size clears the canvas and its font.
    if (pen.canvas.width < cell) pen.canvas.width = pen.canvas.height = cell;
    pen.clearRect(0, 0, cell, cell);
  }

  // Gives what was drawn around the point (x, y) of the base line.
  function give(cell, x, y, advance, bits, capacity, at) {
    const data = pen.getImageData(0, 0, cell, cell).data;
    let l = cell, t = cell, r = -1, b = -1;
    for (let i = 3, n = 0; i < data.length; i += 4, n++) {
      if (!data[i]) continue;
      const px = n % cell, py = (n / cell) | 0;
      if (px < l) l = px;
      if (px > r) r = px;
      if (py < t) t = py;
      b = py;
    }
    const w = Math.max(0, r - l + 1), h = Math.max(0, b - t + 1);
    const to = new Uint8Array(memory().buffer, bits, capacity);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) to[py * w + px] = data[((t + py) * cell + l + px) * 4 + 3];
    new Int32Array(memory().buffer, at, 5).set([w ? l - x : 0, h ? t - y : 0, w, h, advance]);
  }

  function letter({ css, light, cell }, c, bits, capacity, at) {
    clear(cell);
    pen.font = css;
    pen.fillStyle = light ? '#fff' : '#000';
    // The place given is the left edge, whatever the page and the letter say; the change of size forgot this too.
    pen.textAlign = 'left';
    pen.direction = 'ltr';
    const advance = Math.round(pen.measureText(c).width * 64);
    const x = Math.round(cell * 0.3), y = Math.round(cell * 0.65);
    pen.fillText(c, x, y);
    give(cell, x, y, advance, bits, capacity, at);
  }

  function icon({ size, cap, ascent, cell }, code, bits, capacity, at) {
    clear(cell);
    const path = iconPath(code), x = 2, y = ascent + 2;
    if (path) {
      pen.setTransform(size / 960, 0, 0, size / 960, x, y);
      pen.fill(new Path2D(path));
      pen.setTransform(1, 0, 0, 1, 0, 0);
    }
    give(cell, x, y, cap, bits, capacity, at);
  }

  const functions = {
    // Sizes and advances are in 1/64 of a pixel.
    font_open(ptr, len, size64, weight, italic) {
      const faces = read(ptr, len), css = cssFont(size64, weight, faces, italic);
      const key = names(faces).includes(LIGHT) ? css + ' light' : css;
      let id = known.get(key);
      if (id === undefined) {
        id = fonts.push(measure(size64, weight, faces, italic, css)) - 1;
        known.set(key, id);
      }
      return id;
    },
    font_metrics(font, at) {
      const f = fonts[font];
      new Int32Array(memory().buffer, at, 4).set([f.ascent, f.descent, f.cap, f.cell]);
    },
    glyph(font, code, bits, capacity, at) {
      const f = fonts[font];
      if (f.css) letter(f, String.fromCodePoint(code), bits, capacity, at);
      else icon(f, code, bits, capacity, at);
    },
    // A Hebrew or Arabic letter with its marks.
    cluster(font, ptr, len, bits, capacity, at) {
      const f = fonts[font], c = read(ptr, len);
      if (f.css) letter(f, c, bits, capacity, at);
      else icon(f, c.codePointAt(0), bits, capacity, at);
    },
  };

  return {
    functions,
    pen,
    /** The same names are measured again: a font of the page arrived. The numbers given before stay good until each font is opened again. */
    forget() {
      known = new Map();
    },
  };
}
