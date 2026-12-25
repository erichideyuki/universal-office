// A small software canvas: what slides-transition.ts and slides-reveal.ts ask of a 2D context, so that their pictures can be
// compared without a browser. Colours are kept as floats, premultiplied; edges are covered by 4 lines of 4 points a pixel.
const SUB = 4;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function colour(s) {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (h) {
    const x = h[1].length === 3 ? [...h[1]].map((c) => c + c).join('') : h[1];
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)).concat(1);
  }
  const m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (!m) throw new Error(`colour ${s}`);
  const v = m[1].split(',').map(Number);
  return [v[0], v[1], v[2], v[3] ?? 1];
}

class Gradient {
  constructor(at) { this.at = at; this.stops = []; }
  addColorStop(o, c) { this.stops.push([o, colour(c)]); }
  /** the colour at a point (linear in the parameter, as premultiplied) */
  pick(x, y) {
    const t = this.at(x, y), s = this.stops;
    if (t <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i][0]) {
        const [a, ca] = s[i - 1], [b, cb] = s[i];
        const u = b > a ? (t - a) / (b - a) : 1;
        return ca.map((v, k) => v + (cb[k] - v) * u);
      }
    }
    return s[s.length - 1][1];
  }
}

const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const inverse = (m) => {
  const d = m[0] * m[3] - m[1] * m[2];
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};

/** the part of a pixel that is in a coverage */
const part = (c, x, y) => (x < c.box[0] || y < c.box[1] || x >= c.box[2] || y >= c.box[3] ? 0 : c.a[(y - c.box[1]) * (c.box[2] - c.box[0]) + x - c.box[0]]);

export class SoftCanvas {
  constructor(w, h) { this.w = w; this.h = h; this.data = new Float32Array(w * h * 4); this.ctx = new SoftContext(this); }
  get width() { return this.w; }
  set width(v) { this.w = v; this.data = new Float32Array(this.w * this.h * 4); }
  get height() { return this.h; }
  set height(v) { this.h = v; this.data = new Float32Array(this.w * this.h * 4); }
  getContext() { return this.ctx; }
  /** the mean colour (0 to 255) of each of `cols` x `rows` cells */
  cells(cols, rows) {
    const out = new Float64Array(cols * rows * 3), cw = this.w / cols, ch = this.h / rows;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const o = (Math.floor(y / ch) * cols + Math.floor(x / cw)) * 3, i = (y * this.w + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] += this.data[i + k] / (cw * ch);
    }
    return out;
  }
}

export class SoftContext {
  constructor(canvas) {
    this.canvas = canvas;
    this.m = [1, 0, 0, 1, 0, 0];
    this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.fillStyle = '#000';
    this.mask = null; this.stack = []; this.path = [];
  }
  save() { this.stack.push([this.m, this.globalAlpha, this.globalCompositeOperation, this.fillStyle, this.mask]); }
  restore() {
    const s = this.stack.pop();
    if (s) [this.m, this.globalAlpha, this.globalCompositeOperation, this.fillStyle, this.mask] = s;
  }
  setTransform(...m) { this.m = m; }
  transform(...m) { this.m = mul(this.m, m); }
  translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
  scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(a) { this.transform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); }
  #at(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  beginPath() { this.path = []; }
  moveTo(x, y) { this.path.push([this.#at(x, y)]); }
  lineTo(x, y) { if (this.path.length) this.path.at(-1).push(this.#at(x, y)); else this.moveTo(x, y); }
  closePath() { const p = this.path.at(-1); if (p) this.path.push([p[0]]); }
  rect(x, y, w, h) {
    this.path.push([this.#at(x, y), this.#at(x + w, y), this.#at(x + w, y + h), this.#at(x, y + h)]);
    this.path.push([this.#at(x, y)]);
  }
  arc(cx, cy, r, a0, a1, ccw = false) { this.ellipse(cx, cy, r, r, 0, a0, a1, ccw); }
  /** without a rotation */
  ellipse(cx, cy, rx, ry, _turn, a0, a1, ccw = false) {
    let d = a1 - a0;
    const full = Math.PI * 2;
    if (Math.abs(d) >= full) d = Math.sign(d) * full;
    else if (ccw && d > 0) d -= full;
    else if (!ccw && d < 0) d += full;
    if (ccw && d === full) d = -full;
    const n = Math.max(8, Math.ceil(Math.abs(d) * 24));
    for (let i = 0; i <= n; i++) this.lineTo(cx + rx * Math.cos(a0 + (d * i) / n), cy + ry * Math.sin(a0 + (d * i) / n));
  }
  /** the part of each pixel inside the path (nonzero rule) */
  #coverage(path) {
    const { w, h } = this.canvas;
    let lo = Infinity, hi = -Infinity, left = Infinity, right = -Infinity;
    for (const p of path) for (const [x, y] of p) { lo = Math.min(lo, y); hi = Math.max(hi, y); left = Math.min(left, x); right = Math.max(right, x); }
    // the pixels the path can touch: the rest is not looked at
    const box = [Math.max(0, Math.floor(left)), Math.max(0, Math.floor(lo)), Math.min(w, Math.ceil(right) + 1), Math.min(h, Math.ceil(hi) + 1)];
    if (!(box[2] > box[0] && box[3] > box[1])) return { a: null, box: [0, 0, 0, 0] };
    const bw = box[2] - box[0], out = new Float32Array(bw * (box[3] - box[1])), y00 = box[1] * SUB, rows = Array.from({ length: (box[3] - box[1]) * SUB }, () => []);
    for (const p of path) {
      for (let i = 0; i < p.length; i++) {
        let [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], dir = 1;
        if (y0 === y1) continue;
        if (y0 > y1) { [x0, y0, x1, y1] = [x1, y1, x0, y0]; dir = -1; }
        const first = Math.max(y00, Math.ceil(y0 * SUB - 0.5)), last = Math.min(box[3] * SUB - 1, Math.ceil(y1 * SUB - 0.5) - 1);
        for (let r = first; r <= last; r++) rows[r - y00].push([x0 + (((r + 0.5) / SUB - y0) / (y1 - y0)) * (x1 - x0), dir]);
      }
    }
    rows.forEach((row, r) => {
      if (!row.length) return;
      row.sort((a, b) => a[0] - b[0]);
      const base = Math.floor(r / SUB) * bw - box[0];
      let wind = 0;
      for (let i = 0; i + 1 < row.length; i++) {
        wind += row[i][1];
        const a = Math.max(0, row[i][0]), b = Math.min(w, row[i + 1][0]);
        if (!wind || b <= a) continue;
        const ia = Math.floor(a), ib = Math.min(w - 1, Math.floor(b));
        if (ia === ib) { out[base + ia] += (b - a) / SUB; continue; }
        out[base + ia] += (ia + 1 - a) / SUB;
        for (let x = ia + 1; x < ib; x++) out[base + x] += 1 / SUB;
        out[base + ib] += (b - ib) / SUB;
      }
    });
    return { a: out, box };
  }
  clip() {
    const c = this.#coverage(this.path), old = this.mask;
    if (old && c.a) for (let y = c.box[1], i = 0; y < c.box[3]; y++) for (let x = c.box[0]; x < c.box[2]; x++, i++) c.a[i] *= part(old, x, y);
    this.mask = c;
  }
  /** `paint(x, y)` gives the colour and the alpha at the middle of a pixel */
  #compose(cover, paint) {
    const { w, h, data } = this.canvas, op = this.globalCompositeOperation, mask = this.mask;
    let b = op === 'destination-in' ? [0, 0, w, h] : cover.box;
    if (mask) b = [Math.max(b[0], mask.box[0]), Math.max(b[1], mask.box[1]), Math.min(b[2], mask.box[2]), Math.min(b[3], mask.box[3])];
    for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) {
      const inside = mask ? part(mask, x, y) : 1, c = clamp01(part(cover, x, y)) * inside, o = (y * w + x) * 4;
      if (op === 'destination-in') {
        // everything in the clip, painted or not
        const k = c > 0 ? c * paint(x + 0.5, y + 0.5)[3] * this.globalAlpha : 0;
        for (let q = 0; q < 4; q++) data[o + q] *= k + 1 - inside;
        continue;
      }
      if (c <= 0) continue;
      const p = paint(x + 0.5, y + 0.5), a = p[3] * this.globalAlpha * c;
      if (op === 'lighter') {
        for (let q = 0; q < 3; q++) data[o + q] = Math.min(255, data[o + q] + p[q] * a);
        data[o + 3] = Math.min(1, data[o + 3] + a);
      } else if (op === 'source-over') {
        for (let q = 0; q < 3; q++) data[o + q] = data[o + q] * (1 - a) + p[q] * a;
        data[o + 3] = data[o + 3] * (1 - a) + a;
      } else if (op === 'source-atop') {
        for (let q = 0; q < 3; q++) data[o + q] = data[o + q] * (1 - a) + p[q] * a * data[o + 3];
      } else throw new Error(op);
    }
  }
  /** a picture that is painted once, from the origin */
  createPattern(img) { return { img }; }
  #paint() {
    if (this.fillStyle.img) {
      const inv = inverse(this.m), { w, h, data } = this.fillStyle.img;
      return (x, y) => {
        const u = Math.floor(inv[0] * x + inv[2] * y + inv[4]), v = Math.floor(inv[1] * x + inv[3] * y + inv[5]), o = (v * w + u) * 4;
        if (u < 0 || v < 0 || u >= w || v >= h || !data[o + 3]) return [0, 0, 0, 0];
        return [data[o] / data[o + 3], data[o + 1] / data[o + 3], data[o + 2] / data[o + 3], data[o + 3]];
      };
    }
    if (this.fillStyle instanceof Gradient) {
      const inv = inverse(this.m), g = this.fillStyle;
      return (x, y) => g.pick(inv[0] * x + inv[2] * y + inv[4], inv[1] * x + inv[3] * y + inv[5]);
    }
    const c = colour(this.fillStyle);
    return () => c;
  }
  fill() { this.#compose(this.#coverage(this.path), this.#paint()); }
  #box(x, y, w, h) { const keep = this.path; this.path = []; this.rect(x, y, w, h); const p = this.path; this.path = keep; return p; }
  fillRect(x, y, w, h) { this.#compose(this.#coverage(this.#box(x, y, w, h)), this.#paint()); }
  clearRect(x, y, w, h) {
    const c = this.#coverage(this.#box(x, y, w, h)), d = this.canvas.data;
    for (let j = c.box[1]; j < c.box[3]; j++) for (let i = c.box[0]; i < c.box[2]; i++) for (let q = 0; q < 4; q++) d[(j * this.canvas.w + i) * 4 + q] *= 1 - clamp01(part(c, i, j));
  }
  drawImage(img, ...a) {
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length === 8 ? a : [0, 0, img.w, img.h, a[0], a[1], a[2] ?? img.w, a[3] ?? img.h];
    if (!(sw > 0 && sh > 0) || !dw || !dh) return;
    const inv = inverse(mul(this.m, [dw / sw, 0, 0, dh / sh, dx - (sx * dw) / sw, dy - (sy * dh) / sh])), src = img.data;
    // a picture made much smaller is averaged
    const n = Math.min(12, Math.max(1, Math.round(Math.hypot(inv[0], inv[1]) / 2)));
    const read = (u, v, out) => {
      const x = Math.min(img.w - 1, Math.max(0, Math.floor(u))), y = Math.min(img.h - 1, Math.max(0, Math.floor(v))), o = (y * img.w + x) * 4;
      for (let q = 0; q < 4; q++) out[q] += src[o + q] / (n * n);
    };
    this.#compose(this.#coverage(this.#box(dx, dy, dw, dh)), (x, y) => {
      const p = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const px = x + (i + 0.5) / n - 0.5, py = y + (j + 0.5) / n - 0.5;
        read(inv[0] * px + inv[2] * py + inv[4], inv[1] * px + inv[3] * py + inv[5], p);
      }
      if (p[3] > 0) for (let q = 0; q < 3; q++) p[q] /= p[3];
      return p;
    });
  }
  getImageData(x, y, w, h) {
    const out = new Uint8ClampedArray(w * h * 4), { data, w: W } = this.canvas;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = ((y + j) * W + x + i) * 4, a = data[o + 3];
      for (let q = 0; q < 3; q++) out[(j * w + i) * 4 + q] = a > 0 ? data[o + q] / a : 0;
      out[(j * w + i) * 4 + 3] = a * 255;
    }
    return { width: w, height: h, data: out };
  }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  putImageData(d, x, y) {
    for (let j = 0; j < d.height; j++) for (let i = 0; i < d.width; i++) {
      const o = ((y + j) * this.canvas.w + x + i) * 4, s = (j * d.width + i) * 4, a = d.data[s + 3] / 255;
      for (let q = 0; q < 3; q++) this.canvas.data[o + q] = d.data[s + q] * a;
      this.canvas.data[o + 3] = a;
    }
  }
  createLinearGradient(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, d = dx * dx + dy * dy || 1e-9;
    return new Gradient((x, y) => ((x - x0) * dx + (y - y0) * dy) / d);
  }
  /** of two circles round one point, the first with no radius */
  createRadialGradient(x0, y0, _r0, _x1, _y1, r) { return new Gradient((x, y) => Math.hypot(x - x0, y - y0) / r); }
  createConicGradient(a, cx, cy) {
    const full = Math.PI * 2;
    return new Gradient((x, y) => { const t = (Math.atan2(y - cy, x - cx) - a) / full; return t - Math.floor(t); });
  }
}
