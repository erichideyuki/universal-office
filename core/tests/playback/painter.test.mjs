// What the engine does not draw itself when a presentation plays, against PowerPoint: the transitions between slides
// (`paintTransition`, slides-transition.ts) and the masks of the effects (`applyReveal`, `applySoftReveal`, slides-reveal.ts).
// The film of PowerPoint is in the `!office` records of core/tests/corpus/playback (core/crates/uo-conformance/src/playback.rs
// describes them); the timing, the opacity and the movement of the effects are compared there, in Rust. No browser, no
// WebAssembly and no Office: the painter draws on soft-canvas.mjs.
//
//   node --test core/tests/playback/painter.test.mjs          (Node 22.18 or later: it imports TypeScript)
//   UO_PAINTER_BLESS=1 node --test …                          records the distances in core/tests/corpus/playback/painter.tsv
//   UO_PAINTER_SHOW=push node --test …                        prints both pictures of what has this in its name
//
// painter.tsv: what is compared, a TAB and the distance: for a transition the mean difference of a colour (0 to 255) over
// seven instants in 16 x 9 cells, for a mask the mean difference of the part seen (%) and of its box (points). A test fails
// when a distance grows, never because the painter got closer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { records } from './corpus.mjs';
import { SoftCanvas } from './soft-canvas.mjs';

// the painter makes its scratch canvases this way
globalThis.OffscreenCanvas = SoftCanvas;
const { paintTransition } = await import('../../crates/uo-wasm/js/slides-transition.ts');
const { applyReveal, applySoftReveal, softRevealFilter } = await import('../../crates/uo-wasm/js/slides-reveal.ts');

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const TSV = at('../corpus/playback/painter.tsv');
const W = 320, H = 180;
const CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const levels = (s) => Float64Array.from(s, (c) => (CODE.indexOf(c) * 255) / 61);
const show = process.env.UO_PAINTER_SHOW;
const got = new Map();
const put = (key, v) => {
  let k = key;
  for (let n = 2; got.has(k); n++) k = `${key} #${n}`;
  got.set(k, Math.round(v * 100) / 100);
};

function picture(cells, cols, rows) {
  const c = new SoftCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (Math.floor((y * rows) / H) * cols + Math.floor((x * cols) / W)) * 3, i = (y * W + x) * 4;
    for (let q = 0; q < 3; q++) c.data[i + q] = cells[o + q];
    c.data[i + 3] = 1;
  }
  return c;
}

/** `kind frames k=v k=v` */
function transition(text) {
  const [type, frames, ...attrs] = text.trim().split(' ');
  return { type, frames: Number(frames), attrs: Object.fromEntries(attrs.map((a) => a.split('='))) };
}

function compose(from, to, tr, j) {
  const c = new SoftCanvas(W, H);
  paintTransition(c.getContext('2d'), from, to, { type: tr.type, attrs: tr.attrs, durMs: tr.frames * 33 }, j / tr.frames, { x: 0, y: 0, w: W, h: H }, W, H);
  return c;
}

const slides = (lines) => {
  const out = [];
  for (const l of lines) {
    if (l.startsWith('slide ')) out.push({ n: l.slice(6), lines: [] });
    else out.at(-1)?.lines.push(l);
  }
  return out;
};
const line = (s, key) => s.lines.find((l) => l.startsWith(`${key} `))?.slice(key.length + 1);
const all = (s, key) => s.lines.filter((l) => l.startsWith(`${key} `)).map((l) => l.slice(key.length + 1));

const groups = ['decks', 'ppt'].map((g) => [g, records(at(`../corpus/playback/${g}.uoc`), 'office')]);

test('the transitions, picture by picture', () => {
  let n = 0;
  for (const [, docs] of groups) for (const d of docs) for (const s of slides(d.lines)) {
    const paint = line(s, 'paint');
    if (!paint) continue;
    n++;
    const tr = transition(paint), from = picture(levels(line(s, 'from')), 32, 18), to = picture(levels(line(s, 'to')), 32, 18);
    const key = `${d.name}/${s.n} ${line(s, 'enter').split(' ')[0]}`;
    let sum = 0, count = 0;
    for (const a of all(s, 'at')) {
      const [j, cells] = a.split(' ');
      const want = levels(cells), ours = compose(from, to, tr, Number(j)).cells(16, 9);
      const off = want.reduce((t, v, i) => t + Math.abs(v - ours[i]), 0) / want.length;
      sum += off; count++;
      if (show && key.includes(show)) {
        const grey = (c) => { const v = Array.from({ length: 9 }, (_, y) => Array.from({ length: 16 }, (_, x) => ' .:-=+*#%@'[Math.min(9, Math.floor((c[(y * 16 + x) * 3] + c[(y * 16 + x) * 3 + 1] + c[(y * 16 + x) * 3 + 2]) / 76.6))]).join('')); return v; };
        const [p, o] = [grey(want), grey(ours)];
        console.log(`${key} frame ${j} of ${tr.frames}: ${off.toFixed(1)}\n${p.map((l, i) => `${l} | ${o[i]}`).join('\n')}`);
      }
    }
    put(key, sum / count);
  }
  assert.ok(n > 60, `${n} transitions`);
});

test('the course of the transitions of the other decks', () => {
  // how far each instant is on the way from one slide to the other: the slides of the .pptx where they are known, which a .ppt
  // has too, or black and white for a plain fade
  const blank = [picture(new Float64Array(3), 1, 1), picture(new Float64Array(3).fill(255), 1, 1)];
  const known = new Map();
  for (const d of groups[0][1]) for (const s of slides(d.lines)) {
    if (line(s, 'from')) known.set(`${d.name}/${s.n}`, () => ['from', 'to'].map((k) => picture(levels(line(s, k)), 32, 18)));
  }
  const sum = new Map();
  for (const [g, docs] of groups) for (const d of docs) for (const s of slides(d.lines)) {
    const way = line(s, 'way');
    if (!way) continue;
    const [head, points] = way.split(' | '), tr = transition(head);
    let off = 0;
    const twin = known.get(`${d.name}/${s.n}`);
    if (!twin && (tr.type !== 'fade' || tr.attrs.thruBlk)) continue;
    const [from, to] = tr.type === 'fade' && !tr.attrs.thruBlk ? blank : twin();
    const [a, b] = [from.cells(32, 18), to.cells(32, 18)], den = a.reduce((t, v, i) => t + (b[i] - v) ** 2, 0);
    const ps = points.split(' ').map((p) => p.split(':').map(Number));
    for (const [j, v] of ps) {
      const c = compose(from, to, tr, j).cells(32, 18).reduce((t, v, i) => t + (v - a[i]) * (b[i] - a[i]), 0) / den;
      off += (Math.abs(c - v) / ps.length) * 100;
    }
    // the fades of the .pptx decks are all the same one
    const key = g === 'ppt' ? `${d.name}.ppt/${s.n} ${tr.type}` : `way ${tr.type}`;
    const e = sum.get(key) ?? [0, 0];
    sum.set(key, [e[0] + off, e[1] + 1]);
  }
  for (const [k, [t, n]] of sum) put(k, t / n);
  assert.ok(sum.size > 60, `${sum.size}`);
});

function unsqueeze(s) {
  const out = [];
  for (const m of s.matchAll(/(\w)(?:\*(\d+);)?/g)) for (let i = 0; i < Number(m[2] ?? 1); i++) out.push(CODE.indexOf(m[1]) / 61);
  return out;
}

/** What is seen of a box (points) under the filter at the progress `p` (an exit when `out`): the part, and the box around it. */
function revealed(filter, p, out, b) {
  const k = 3, c = new SoftCanvas(Math.ceil((b.w + 24) / k), Math.ceil((b.h + 24) / k)), x = c.getContext('2d');
  const [X, Y, w, h] = [4, 4, b.w / k, b.h / k];
  const soft = p > 0 && p < 1 && softRevealFilter(filter);
  x.save();
  if (!soft) x.globalAlpha *= applyReveal(x, filter, p, out, X, Y, w, h);
  x.fillStyle = '#fff';
  x.beginPath();
  // the boxes of the decks have round corners of a sixth of their smaller side
  const r = Math.min(w, h) / 6;
  x.moveTo(X + r, Y);
  for (const [cx, cy, a] of [[X + w - r, Y + r, -0.5], [X + w - r, Y + h - r, 0], [X + r, Y + h - r, 0.5], [X + r, Y + r, 1]]) x.arc(cx, cy, r, a * Math.PI, (a + 0.5) * Math.PI);
  x.fill();
  x.restore();
  if (soft) applySoftReveal(x, filter, p, out, X, Y, w, h);
  let sum = 0, e = [1e9, 1e9, -1e9, -1e9];
  for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) {
    const a = c.data[(j * c.w + i) * 4 + 3];
    sum += a;
    if (a > 0.12) e = [Math.min(e[0], i), Math.min(e[1], j), Math.max(e[2], i + 1), Math.max(e[3], j + 1)];
  }
  return { sum, box: e[2] > 0 ? [b.x + (e[0] - X) * k, b.y + (e[1] - Y) * k, b.x + (e[2] - X) * k, b.y + (e[3] - Y) * k] : null };
}

test('the masks of the effects', () => {
  let n = 0;
  for (const d of groups[0][1]) for (const s of slides(d.lines)) {
    let t = null;
    const tracks = [];
    for (const l of s.lines) {
      if (l.startsWith('track ')) tracks.push(t = { head: l.slice(6).split(' '), boxes: [] });
      else if (t && l.startsWith('part ')) t.part = unsqueeze(l.slice(5));
      else if (t && l.startsWith('box ')) { const w = l.split(' '); t.boxes.push([Number(w[1]), w[2] === '-' ? null : w.slice(2).map(Number)]); }
    }
    for (const { head, part, boxes } of tracks) {
      // a shape with one effect, whose only change is a mask: the box around the whole of it is the shape
      const m = head.length === 5 && /^(entr|exit):(\w+(?:\([^)]*\))?)\/(\d+)!$/.exec(head[4]);
      const first = Number(head[1]), max = part ? Math.max(...part) : 0;
      if (!m || m[2] === 'fade' || max < 0.9) continue;
      const out = m[1] === 'exit', frames = Number(m[3]) / 33;
      if (frames < 4) continue;
      // a box stays until the next one
      const until = (i) => (boxes[i + 1]?.[0] ?? first + part.length) - first;
      const whole = boxes.filter(([k, b], i) => b && Math.max(...part.slice(k - first, until(i))) > 0.97).map((x) => x[1]);
      if (!whole.length) continue;
      const box = { x: Math.min(...whole.map((b) => b[0])), y: Math.min(...whole.map((b) => b[1])) };
      box.w = Math.max(...whole.map((b) => b[2])) - box.x; box.h = Math.max(...whole.map((b) => b[3])) - box.y;
      const full = revealed(m[2], 1, false, box).sum;
      const curve = Array.from({ length: 41 }, (_, i) => revealed(m[2], i / 40, out, box).sum / full);
      const ours = (q) => { const v = Math.max(0, Math.min(1, q)) * 40, i = Math.min(39, Math.floor(v)); return curve[i] + (curve[i + 1] - curve[i]) * (v - i); };
      const seen = out ? part.map((v) => v) : part;
      const start = seen.findIndex((v, i) => (out ? v < 0.98 : v > 0.02) && i > 0);
      if (start < 0) continue;
      // the frame it begins at, to a quarter of one: the timing is not compared here. A mask that begins at the corners (which
      // are round) is seen late: up to a seventh of its time before the first change
      let best = [Infinity, 0];
      for (let s0 = Math.floor(start - Math.max(6, frames / 7)); s0 <= start; s0 += 0.25) {
        let sum = 0, c = 0;
        for (let i = Math.max(0, Math.floor(s0)); i < Math.min(seen.length, s0 + frames + 2); i++, c++) {
          const p = (i - s0) / frames;
          sum += Math.abs(ours(p) - seen[i]);
        }
        if (sum / c < best[0]) best = [sum / c, s0];
      }
      let edge = 0, count = 0;
      for (const [k, b] of boxes) {
        const p = (k - first - best[1]) / frames;
        if (p < 0.08 || p > 0.92 || !b) continue;
        const o = revealed(m[2], p, out, box).box;
        count++;
        if (o) edge += Math.max(...o.map((v, i) => Math.abs(v - b[i])));
        if (show && `${d.name} ${m[2]}`.includes(show)) console.log(`${d.name}/${s.n} ${m[0]} q ${p.toFixed(2)}: ${b} ours ${o?.map(Math.round)}, part ${seen[k - first]?.toFixed(2)} ours ${ours(p).toFixed(2)}`);
      }
      n++;
      put(`${d.name}/${s.n}.${Number(head[0]) + 1} ${m[1]} ${m[2]} part`, best[0] * 100);
      if (count) put(`${d.name}/${s.n}.${Number(head[0]) + 1} ${m[1]} ${m[2]} box`, edge / count);
    }
  }
  assert.ok(n > 15, `${n} masks`);
});

/** A slide of one colour with a white square in its middle. */
const card = (bg) => {
  const c = new SoftCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff'; x.fillRect(W / 2 - 40, H / 2 - 40, 80, 80);
  return c;
};
const stage = (type, attrs, p, keys, from = card('#204060'), to = card('#802040')) => {
  const c = new SoftCanvas(W, H);
  paintTransition(c.getContext('2d'), from, to, { type, attrs, durMs: 1000 }, p, { x: 0, y: 0, w: W, h: H }, W, H, keys);
  return c;
};

test('the background of a content that turns has no shade', () => {
  // the side that is almost edge on is dark, what is on it only: not the sheet it is on
  for (const isInverted of ['0', '1']) for (const p of [0.3, 0.5, 0.7]) {
    const c = stage('prism', { isContent: '1', isInverted }, p), shades = new Set();
    for (let x = 0; x < W; x++) shades.add([0, 1, 2].map((q) => Math.round(c.data[(4 * W + x) * 4 + q])).join());
    assert.equal(shades.size, 1, `${isInverted} ${p}: ${[...shades].slice(0, 5).join(' ')}`);
  }
});

test('the pixels of a slide are read once while its name is the same', () => {
  const read = SoftCanvas.prototype.getContext.call(new SoftCanvas(1, 1)).constructor.prototype, real = read.getImageData;
  let reads = 0;
  read.getImageData = function (...a) { reads++; return real.apply(this, a); };
  try {
    const [from, to] = [card('#204060'), card('#802040')];
    const first = stage('pan', { dir: 'l' }, 0.3, ['1<', '1>'], from, to);
    for (const p of [0.4, 0.5]) stage('pan', { dir: 'l' }, p, ['1<', '1>'], from, to);
    assert.equal(reads, 2);
    // the next one has other slides under other names; without a name it is read every time
    const other = stage('pan', { dir: 'l' }, 0.3, ['2<', '2>'], to, from);
    assert.equal(reads, 4);
    assert.notDeepEqual(first.cells(4, 4), other.cells(4, 4));
    assert.deepEqual(stage('pan', { dir: 'l' }, 0.3, undefined, from, to).cells(4, 4), first.cells(4, 4));
    stage('pan', { dir: 'l' }, 0.3, ['2<', undefined], to, from);
    assert.equal(reads, 8);
  } finally { read.getImageData = real; }
});

test('a straight line, and what a shape has around its box, are uncovered too', () => {
  for (const filter of ['wipe(left)', 'wipe(up)', 'barn(inVertical)', 'box(in)', 'circle(out)', 'wheel(1)', 'blinds(vertical)', 'checkerboard(across)', 'strips(downLeft)']) {
    const sums = [0.02, 0.5, 0.98].map((p) => {
      const c = new SoftCanvas(W, H), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(60, 88, 200, 4);
      // the box of a horizontal line
      applySoftReveal(x, filter, p, false, 60, 90, 200, 0);
      return c.data.reduce((t, v, i) => (i % 4 === 3 ? t + v : t), 0) / 800;
    });
    assert.ok(sums[0] < 0.3 && sums[2] > 0.8 && sums[1] >= sums[0] && sums[1] <= sums[2], `${filter}: ${sums}`);
    assert.ok(sums[1] > 0.1, `${filter}: ${sums}`);
  }
  // half of an outline, outside of the box: at 98 % of a wipe from the left it is there but at the end
  const c = new SoftCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(57, 37, 206, 106);
  applySoftReveal(x, 'wipe(left)', 0.98, false, 60, 40, 200, 100);
  assert.ok(c.data[(38 * W + 100) * 4 + 3] > 0.9 && c.data[(90 * W + 58) * 4 + 3] > 0.9);
});

test('no transition breaks on a slide of an odd size, a time out of range or unknown attributes', () => {
  const kinds = ['prism', 'flip', 'switch', 'gallery', 'conveyor', 'pan', 'ferris', 'warp', 'flythrough', 'doors', 'window', 'glitter', 'vortex',
    'honeycomb', 'shred', 'ripple', 'wheel', 'wheelReverse', 'wedge', 'comb', 'blinds', 'checker', 'flash', 'reveal', 'newsflash', 'dissolve', 'zoom', 'morph'];
  const presets = ['fallOver', 'drape', 'curtains', 'wind', 'prestige', 'fracture', 'crush', 'peelOff', 'pageCurlSingle', 'pageCurlDouble', 'airplane', 'origami', 'x'];
  for (const [w, h] of [[3, 60], [60, 2], [40, 40.5]]) for (const p of [0, 0.5, 1, 1.5, -1]) {
    const [from, to] = [new SoftCanvas(64, 64), new SoftCanvas(64, 64)];
    const paint = (type, attrs) => {
      const c = new SoftCanvas(64, 64);
      paintTransition(c.getContext('2d'), from, to, { type, attrs, durMs: 0 }, p, { x: (64 - w) / 2, y: (64 - h) / 2, w, h }, 64, 64);
      assert.ok(c.data.every(Number.isFinite), `${type} ${w}x${h} ${p}`);
    };
    for (const k of kinds) for (const dir of ['', 'u', 'in', '?']) paint(k, { dir, isContent: '1', spokes: '0' });
    for (const prst of presets) paint('prstTrans', { prst, invX: '1' });
  }
});

test('no distance grew', () => {
  if (process.env.UO_PAINTER_BLESS) {
    const text = [...got].map(([k, v]) => `${k}\t${v}\n`).sort().join('');
    writeFileSync(TSV, `# How far the painter is from PowerPoint (core/tests/playback/painter.test.mjs). Written with UO_PAINTER_BLESS=1.\n${text}`);
  }
  const known = new Map(readFileSync(TSV, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t')));
  const worse = [];
  for (const [k, v] of known) {
    if (!got.has(k)) worse.push(`${k}: not compared any more`);
    else if (got.get(k) > Number(v) + 0.3) worse.push(`${k}: ${v} -> ${got.get(k)}`);
  }
  for (const k of got.keys()) if (!known.has(k)) worse.push(`${k}: new, ${got.get(k)}`);
  assert.deepEqual(worse, []);
  const near = [...got].filter(([k]) => !/part$|box$/.test(k));
  console.log(`${got.size} distances; ${near.filter(([, v]) => v < 6).length} of ${near.length} transitions within 6 levels of PowerPoint`);
});
