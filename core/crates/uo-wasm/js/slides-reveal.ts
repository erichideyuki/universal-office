/**
 * The masks of the effects that uncover a shape (`<p:animEffect filter="wipe(down)">`): wipe, barn (split), box, circle, diamond,
 * plus, blinds, checkerboard, randombar, dissolve, strips, wedge and wheel; fade is an opacity and slide moves the content.
 *
 * One law, measured on PowerPoint's films (core/tests/corpus/playback; to 0.5-3 % of the shape at every instant): each point of
 * the box has a turn `d` between 0 (the first to appear) and 1 (the last), and the mask at the progress `p` is a ramp of 14 % of
 * the whole way: `(p (1 + 0.14) - d) / 0.14`, cut to 0..1. The box is the unit square: a circle is an ellipse and the angles of a
 * wheel are those of the square. An EXIT takes away what the entrance would have uncovered at the same progress (1 - mask), so
 * what remains is on the other side; blinds and checkerboards run back instead.
 *
 * `applySoftReveal` masks what a layer holds. `applyReveal` is the same without a ramp, as a clip, for the parts that have no layer
 * (paragraphs, words, letters). Erasable TypeScript only (the generated codec's flags).
 */

/** The ramp, a part of the way of the filter. */
export const RAMP = 0.14;

/** Deterministic hash 0..1 (random patterns that stay between frames). */
function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** "name(arg)" as [name, arg]. */
export function parseFilter(filter: string): [string, string] {
  const m = /^([a-zA-Z]+)(?:\(([^)]*)\))?$/.exec(filter.trim());
  return m ? [m[1]!.toLowerCase(), (m[2] ?? '').trim()] : [filter.toLowerCase(), ''];
}

const MASKS = new Set(['wipe', 'barn', 'box', 'circle', 'diamond', 'plus', 'blinds', 'checkerboard', 'randombar', 'dissolve', 'strips', 'wedge', 'wheel']);

/** The filter is a mask with a ramp, painted over a layer (`uo-pptx` `has_mask` plans the layer for the same names). */
export function softRevealFilter(filter: string): boolean {
  return MASKS.has(parseFilter(filter)[0]);
}

/** Bands of the blinds, cells of the checkerboard, steps of the strips (measured). */
const BANDS = 6, CELLS = 6, STEPS = 16;
const away = (u: number): number => Math.abs(2 * u - 1);
const frac = (v: number): number => v - Math.floor(v);

/** The turn of the point (u, v) of the unit square; `px`/`py` are its pixel, for the random ones. */
function turn(name: string, arg: string, u: number, v: number, px: number, py: number): number {
  const inward = arg.startsWith('in');
  switch (name) {
    // the argument is the side the entrance starts from
    case 'wipe': return arg === 'down' ? 1 - v : arg === 'up' ? v : arg === 'left' ? u : 1 - u;
    case 'barn': { const d = away(arg.includes('Vertical') ? u : v); return inward ? 1 - d : d; }
    case 'box': { const d = Math.max(away(u), away(v)); return inward ? 1 - d : d; }
    case 'circle': { const d = Math.hypot(away(u), away(v)) / Math.SQRT2; return inward ? 1 - d : d; }
    case 'diamond': { const d = (away(u) + away(v)) / 2; return inward ? 1 - d : d; }
    case 'plus': { const d = Math.min(away(u), away(v)); return inward ? 1 - d : d; }
    case 'blinds': return frac((arg === 'vertical' ? u : v) * BANDS);
    case 'checkerboard': {
      const [along, across] = arg === 'down' ? [v, u] : [u, v];
      return frac(along * CELLS + 0.5 * (Math.floor(across * CELLS) % 2));
    }
    // thin bars one after another, from 11 % to 89 % of the time
    case 'randombar': return hash01(arg === 'vertical' ? px : py, 7);
    // grains whose instants gather around the middle
    case 'dissolve': return 0.5 + (hash01(px, py) + hash01(py + 977, px) + hash01(px + 331, py + 173) - 1.5) / 3 * 1.08;
    case 'strips': {
      const i = Math.min(STEPS - 1, Math.floor(u * STEPS)), j = Math.min(STEPS - 1, Math.floor(v * STEPS));
      return ((arg.includes('Left') ? i : STEPS - 1 - i) + (arg.startsWith('down') ? STEPS - 1 - j : j)) / (2 * STEPS - 2);
    }
    case 'wedge': case 'wheel': {
      const a = frac(Math.atan2(u - 0.5, 0.5 - v) / (2 * Math.PI) + 1);
      return name === 'wedge' ? 2 * Math.min(a, 1 - a) : frac(a * Math.max(1, parseInt(arg, 10) || 1));
    }
    default: return 0;
  }
}

/** The part of the picture (0..1) the filter shows of the point (u, v) at the progress `p` of the effect. */
export function revealAlpha(filter: string, p: number, out: boolean, u: number, v: number, px = 0, py = 0): number {
  const [name, arg] = parseFilter(filter);
  return alphaAt(name, turn(name, arg, u, v, px, py), p, out);
}

/** The part seen of a point whose turn is `d`. */
function alphaAt(name: string, d: number, p: number, out: boolean): number {
  let a: number;
  if (name === 'randombar') a = (p - 0.11 - 0.74 * d) / 0.04;
  else if (name === 'dissolve') a = (p - d) / 0.02;
  else {
    if (out && (name === 'blinds' || name === 'checkerboard')) d = 1 - d;
    a = (p * (1 + RAMP) - d) / RAMP;
  }
  a = Math.max(0, Math.min(1, a));
  return out ? 1 - a : a;
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
let spare: Canvas | undefined;
/** A canvas for the mask: one, kept. */
function maskCanvas(w: number, h: number): Canvas | undefined {
  if (!spare) {
    const doc = (globalThis as { document?: Document }).document;
    spare = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : doc?.createElement('canvas');
  }
  if (spare && spare.width !== w) spare.width = w;
  if (spare && spare.height !== h) spare.height = h;
  return spare;
}

/** The turns of the points of the last masks (they are the same in every frame of an effect). */
const turns: { key: string; d: Float32Array }[] = [];
/** The turns of `mw` x `mh` points over the box and `eu`, `ev` more of it on each side, where they are those of its edge; `at`: the
 *  first point of the box (the random ones begin there). */
function turnsOf(name: string, arg: string, mw: number, mh: number, eu: number, ev: number, at: number): Float32Array {
  const key = `${name}(${arg})${mw}x${mh}+${eu.toFixed(4)}+${ev.toFixed(4)}@${at}`, i = turns.findIndex((t) => t.key === key);
  if (i >= 0) return turns[i]!.d;
  const d = new Float32Array(mw * mh), edge = (v: number): number => Math.max(1e-4, Math.min(1 - 1e-4, v));
  for (let j = 0, o = 0; j < mh; j++) for (let k = 0; k < mw; k++) {
    d[o++] = turn(name, arg, edge(((k + 0.5) / mw) * (1 + 2 * eu) - eu), edge(((j + 0.5) / mh) * (1 + 2 * ev) - ev), k - at, j - at);
  }
  turns.push({ key, d });
  if (turns.length > 4) turns.shift();
  return d;
}

/** The filters whose mask is one linear ramp over the box, painted `mx`, `my` further on each side. */
function applyLinear(ctx: CanvasRenderingContext2D, arg: string, p: number, out: boolean, x: number, y: number, w: number, h: number, mx: number, my: number): void {
  const vertical = arg === 'down' || arg === 'up';
  const len = vertical ? h : w, b = Math.max(1e-3, RAMP * len), travel = p * (len + b);
  // the ramp: from the point that has it all (behind the front) to the front
  const [f, s] = arg === 'down' ? [y + h - travel, 1] : arg === 'up' ? [y + travel, -1] : arg === 'left' ? [x + travel, -1] : [x + w - travel, 1];
  const g = vertical ? ctx.createLinearGradient(0, f, 0, f + s * b) : ctx.createLinearGradient(f, 0, f + s * b, 0);
  g.addColorStop(0, `rgba(0,0,0,${out ? 1 : 0})`);
  g.addColorStop(1, `rgba(0,0,0,${out ? 0 : 1})`);
  ctx.fillStyle = g;
  ctx.fillRect(x - mx, y - my, w + 2 * mx, h + 2 * my);
}

/** The least side of a mask: a straight line has a box without a height, and is seen all the same. */
const LEAST = 8;

/**
 * Masks what the context holds (a layer) with the filter at the progress `p` (0..1) of the effect, an exit when `out`. What a shape
 * has outside of its box (half of its outline, a shadow, text that does not fit) goes with the edge of the box it is next to, as far
 * as a quarter of the box; further away nothing is left.
 */
export function applySoftReveal(ctx: CanvasRenderingContext2D, filter: string, p: number, out: boolean,
  x: number, y: number, w: number, h: number): void {
  p = Math.max(0, Math.min(1, p));
  const [name, arg] = parseFilter(filter);
  if (w < LEAST) { x -= (LEAST - w) / 2; w = LEAST; }
  if (h < LEAST) { y -= (LEAST - h) / 2; h = LEAST; }
  // the bars and the grains are one pixel of a slide 1280 wide
  const grain = Math.max(1, Math.round((ctx.canvas?.width ?? 1280) / 1280)), around = Math.ceil((Math.max(w, h) / 4 + LEAST) / grain), more = around * grain;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = 1;
  if (name === 'wipe') applyLinear(ctx, arg, p, out, x, y, w, h, more, more);
  else {
    // smooth forms need few points
    const fine = name === 'randombar' || name === 'dissolve' || name === 'strips' || name === 'blinds' || name === 'checkerboard';
    const most = fine ? 1024 : 256, W = w + 2 * more, H = h + 2 * more;
    // bands and bars change along one side only
    const lying = name === 'blinds' || name === 'randombar' ? arg !== 'vertical' : undefined;
    const mw = lying === true ? 1 : Math.max(1, Math.min(most, Math.ceil(W / grain))), mh = lying === false ? 1 : Math.max(1, Math.min(most, Math.ceil(H / grain)));
    const c = maskCanvas(mw, mh), m = c?.getContext('2d') as CanvasRenderingContext2D | null | undefined;
    if (!c || !m) {
      // no canvas for the mask: all of it by its opacity
      ctx.globalAlpha = out ? 1 - p : p;
      ctx.fillStyle = '#000';
      ctx.fillRect(x - more, y - more, W, H);
    } else {
      const id = m.createImageData(mw, mh), d = id.data, t = turnsOf(name, arg, mw, mh, more / w, more / h, around);
      for (let i = 0; i < t.length; i++) d[i * 4 + 3] = Math.round(255 * alphaAt(name, t[i]!, p, out));
      m.putImageData(id, 0, 0);
      ctx.drawImage(c as CanvasImageSource, x - more, y - more, W, H);
    }
  }
  ctx.restore();
}

/** The sector of the unit square from `a0` to `a1` (parts of a turn, clockwise from 12), on the box. */
function sector(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a0: number, a1: number): void {
  if (a1 <= a0) return;
  const n = Math.max(1, Math.ceil((a1 - a0) * 48));
  ctx.moveTo(x + w / 2, y + h / 2);
  for (let i = 0; i <= n; i++) {
    const a = (a0 + ((a1 - a0) * i) / n) * 2 * Math.PI;
    ctx.lineTo(x + w * (0.5 + Math.sin(a)), y + h * (0.5 - Math.cos(a)));
  }
  ctx.closePath();
}

const OPPOSITE: Record<string, string> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** What an exit leaves, as an entrance from the other side. */
function inverse(name: string, arg: string): string {
  if (name === 'wipe') return OPPOSITE[arg] ?? 'left';
  if (name === 'strips') return (arg.startsWith('down') ? 'up' : 'down') + (arg.includes('Left') ? 'Right' : 'Left');
  return arg.startsWith('in') ? `out${arg.slice(2)}` : `in${arg.replace(/^out/, '')}`;
}

/**
 * Clips the context to what the filter shows at the progress `p` (an exit when `out`), without a ramp, and returns a factor for the
 * opacity (`fade`, and a filter that is not known).
 */
export function applyReveal(ctx: CanvasRenderingContext2D, filter: string, p: number, out: boolean,
  x: number, y: number, w: number, h: number): number {
  const q = Math.max(0, Math.min(1, out ? 1 - p : p));
  if (q >= 1) return 1;
  const [name, given] = parseFilter(filter);
  if (name === 'fade') return q;
  if (q <= 0) { ctx.beginPath(); ctx.rect(x, y, 0, 0); ctx.clip(); return 1; }
  const arg = out && (name === 'wipe' || name === 'strips' || ['barn', 'box', 'circle', 'diamond', 'plus'].includes(name)) ? inverse(name, given) : given;
  const cx = x + w / 2, cy = y + h / 2, inward = arg.startsWith('in');
  ctx.beginPath();
  // inward: the box with a hole, drawn the other way round
  const around = (): void => { if (inward) ctx.rect(x, y, w, h); };
  const s = inward ? 1 - q : q;
  switch (name) {
    case 'wipe': {
      if (arg === 'down') ctx.rect(x, y + h * (1 - q), w, h * q);
      else if (arg === 'up') ctx.rect(x, y, w, h * q);
      else if (arg === 'left') ctx.rect(x, y, w * q, h);
      else ctx.rect(x + w * (1 - q), y, w * q, h);
      break;
    }
    case 'barn': {
      if (arg.includes('Vertical')) {
        if (inward) { ctx.rect(x, y, (w * q) / 2, h); ctx.rect(x + w - (w * q) / 2, y, (w * q) / 2, h); } else ctx.rect(cx - (w * q) / 2, y, w * q, h);
      } else if (inward) { ctx.rect(x, y, w, (h * q) / 2); ctx.rect(x, y + h - (h * q) / 2, w, (h * q) / 2); } else ctx.rect(x, cy - (h * q) / 2, w, h * q);
      break;
    }
    case 'box': {
      around();
      if (inward) ctx.rect(cx + (w * s) / 2, cy - (h * s) / 2, -w * s, h * s);
      else ctx.rect(cx - (w * s) / 2, cy - (h * s) / 2, w * s, h * s);
      break;
    }
    case 'circle': {
      around();
      const rx = (w / Math.SQRT2) * s, ry = (h / Math.SQRT2) * s;
      ctx.moveTo(cx + rx, cy);
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2, inward);
      break;
    }
    case 'diamond': {
      around();
      const dx = w * s, dy = h * s;
      ctx.moveTo(cx, cy - dy);
      if (inward) { ctx.lineTo(cx - dx, cy); ctx.lineTo(cx, cy + dy); ctx.lineTo(cx + dx, cy); } else { ctx.lineTo(cx + dx, cy); ctx.lineTo(cx, cy + dy); ctx.lineTo(cx - dx, cy); }
      ctx.closePath();
      break;
    }
    case 'plus': {
      const aw = (w / 2) * s, ah = (h / 2) * s;
      if (inward) for (const [px, py] of [[x, y], [cx + aw, y], [x, cy + ah], [cx + aw, cy + ah]] as const) ctx.rect(px, py, w / 2 - aw, h / 2 - ah);
      else { ctx.rect(cx - aw, y, aw * 2, h); ctx.rect(x, cy - ah, w, ah * 2); }
      break;
    }
    case 'blinds': {
      const vertical = arg === 'vertical', b = (vertical ? w : h) / BANDS;
      for (let i = 0; i < BANDS; i++) if (vertical) ctx.rect(x + i * b, y, b * q, h); else ctx.rect(x, y + i * b, w, b * q);
      break;
    }
    case 'checkerboard': {
      // rows of cells, every other one half a cell further
      const down = arg === 'down', cw = w / CELLS, ch = h / CELLS;
      for (let r = 0; r < CELLS; r++) for (let c = r % 2 ? -1 : 0; c < CELLS; c++) {
        const a = Math.max(0, c + (r % 2) / 2), e = Math.min(CELLS, c + (r % 2) / 2 + q);
        if (e > a) { if (down) ctx.rect(x + r * cw, y + a * ch, cw, (e - a) * ch); else ctx.rect(x + a * cw, y + r * ch, (e - a) * cw, ch); }
      }
      break;
    }
    case 'randombar': case 'dissolve': case 'strips': {
      const [nx, ny] = name === 'strips' ? [STEPS, STEPS] : name === 'dissolve' ? [Math.max(24, Math.min(200, Math.round(w / 2))), Math.max(8, Math.min(120, Math.round(h / 2)))]
        : arg === 'vertical' ? [Math.max(24, Math.min(400, Math.round(w))), 1] : [1, Math.max(24, Math.min(400, Math.round(h)))];
      const cw = w / nx, ch = h / ny;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const d = turn(name, arg, (i + 0.5) / nx, (j + 0.5) / ny, i, j);
        if (d <= q) ctx.rect(x + i * cw, y + j * ch, cw + (nx > 1 ? 0.5 : 0), ch + (ny > 1 ? 0.5 : 0));
      }
      break;
    }
    case 'wedge': {
      if (out) sector(ctx, x, y, w, h, 0.5 - q / 2, 0.5 + q / 2);
      else { sector(ctx, x, y, w, h, -q / 2, 0); sector(ctx, x, y, w, h, 0, q / 2); }
      break;
    }
    case 'wheel': {
      const n = Math.max(1, Math.min(64, parseInt(arg, 10) || 1));
      for (let i = 0; i < n; i++) sector(ctx, x, y, w, h, (i + (out ? 1 - q : 0)) / n, (i + (out ? 1 : q)) / n);
      break;
    }
    case 'slide': {
      // peek: the content slides into its own box
      ctx.rect(x, y, w, h);
      ctx.clip();
      const off = 1 - q;
      if (arg === 'fromBottom') ctx.translate(0, h * off);
      else if (arg === 'fromTop') ctx.translate(0, -h * off);
      else if (arg === 'fromLeft') ctx.translate(-w * off, 0);
      else ctx.translate(w * off, 0);
      return 1;
    }
    default:
      return q;
  }
  ctx.clip();
  return 1;
}
