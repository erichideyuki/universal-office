/**
 * The transitions of PowerPoint whose slides are sheets in space (cube, gallery, doors, switch...) or that take the picture to
 * pieces, drawn with the 2D context: a sheet is a mesh of small cells, each one drawn with the affine transform of its corners.
 *
 * The courses and the camera are read from PowerPoint's films (core/tests/corpus/playback): poses fitted to the picture at
 * twelve instants of each transition. Unit: the height of the slide; the origin is its middle, x to the right, y down, z away
 * from the viewer; the screen is z = 0. Erasable TypeScript only (the generated codec's flags).
 */

export interface Rect3 { x: number; y: number; w: number; h: number }
type Img = CanvasImageSource;
type Ctx = CanvasRenderingContext2D;
type P3 = [number, number, number];

/** How far the camera is from the screen. */
const CAMERA = 2.4;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (p: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(p));

/** A measured course: its values at equal steps of the time, straight between them. */
export function course(p: number, v: readonly number[]): number {
  const t = clamp01(p) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(t));
  return v[i]! + (v[i + 1]! - v[i]!) * (t - i);
}

function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const cosSin = (a: number): [number, number] => [Math.cos(a), Math.sin(a)];

/** Where a point of space is on the canvas, `null` behind the camera. */
function project(r: Rect3, p: P3): [number, number] | null {
  const k = CAMERA / (CAMERA + p[2]);
  return CAMERA + p[2] > 0.08 ? [r.x + r.w / 2 + p[0] * k * r.h, r.y + r.h / 2 + p[1] * k * r.h] : null;
}

/**
 * The part (u0, v0)-(u1, v1) of the picture bent by `at` (from the unit square of the slide to space), in `nu` x `nv` cells.
 * `shade(u, v)`: how dark (0..1) each cell is.
 */
function sheet(ctx: Ctx, img: Img, r: Rect3, at: (u: number, v: number) => P3, nu: number, nv: number,
  part: readonly [number, number, number, number] = [0, 0, 1, 1], shade?: (u: number, v: number) => number): void {
  const [u0, v0, u1, v1] = part;
  const q: ([number, number] | null)[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) q.push(project(r, at(u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv)));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const o = j * (nu + 1) + i, a = q[o], b = q[o + 1], c = q[o + nu + 2], d = q[o + nu + 1];
    if (!a || !b || !c || !d) continue;
    const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
    const xs = [a[0], b[0], c[0], d[0]], ys = [a[1], b[1], c[1], d[1]];
    if (Math.max(...xs) < r.x || Math.min(...xs) > r.x + r.w || Math.max(...ys) < r.y || Math.min(...ys) > r.y + r.h) continue;
    // edge on: nothing to see
    if (Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) < 0.02) continue;
    const sx = r.x + r.w * (u0 + ((u1 - u0) * i) / nu), sy = r.y + r.h * (v0 + ((v1 - v0) * j) / nv);
    const sw = (r.w * (u1 - u0)) / nu, sh = (r.h * (v1 - v0)) / nv;
    ctx.save();
    ctx.beginPath();
    // half a pixel more on the inner sides, over the seams
    const grow = (p: readonly [number, number], x: boolean, y: boolean): void => {
      const lx = p[0] - mx, ly = p[1] - my, l = Math.hypot(lx, ly) || 1, k = x || y ? 0.7 / l : 0;
      ctx.lineTo(p[0] + lx * k, p[1] + ly * k);
    };
    const l = i > 0, t = j > 0, right = i < nu - 1, low = j < nv - 1;
    grow(a, l, t); grow(b, right, t); grow(c, right, low); grow(d, l, low);
    ctx.closePath();
    ctx.clip();
    // the affine transform nearest to the four corners
    const ux = (b[0] - a[0] + c[0] - d[0]) / 2 / sw, uy = (b[1] - a[1] + c[1] - d[1]) / 2 / sw;
    const vx = (d[0] - a[0] + c[0] - b[0]) / 2 / sh, vy = (d[1] - a[1] + c[1] - b[1]) / 2 / sh;
    const gx = (a[0] + b[0] + c[0] + d[0]) / 4, gy = (a[1] + b[1] + c[1] + d[1]) / 4;
    ctx.transform(ux, uy, vx, vy, gx - ux * (sx + sw / 2) - vx * (sy + sh / 2), gy - uy * (sx + sw / 2) - vy * (sy + sh / 2));
    // a little of the neighbours, for the seams
    const px = Math.min(sx - r.x, sw * 0.15), py = Math.min(sy - r.y, sh * 0.15);
    const qx = Math.min(r.x + r.w - sx - sw, sw * 0.15), qy = Math.min(r.y + r.h - sy - sh, sh * 0.15);
    ctx.drawImage(img, sx - px, sy - py, sw + px + qx, sh + py + qy, sx - px, sy - py, sw + px + qx, sh + py + qy);
    const dark = shade ? clamp01(shade(u0 + ((u1 - u0) * (i + 0.5)) / nu, v0 + ((v1 - v0) * (j + 0.5)) / nv)) : 0;
    if (dark > 0.004) {
      ctx.fillStyle = `rgba(0,0,0,${dark.toFixed(3)})`;
      ctx.fillRect(sx - px, sy - py, sw + px + qx, sh + py + qy);
    }
    ctx.restore();
  }
}

interface Pose { x?: number; y?: number; z?: number; turn?: number; tilt?: number; roll?: number; /** how much more the depth counts (another camera) */ deep?: number }
/** A flat sheet: rolled (clockwise), turned about the vertical axis (its right side to the viewer), tilted, and moved. */
function flat(aspect: number, p: Pose): (u: number, v: number) => P3 {
  const [cr, sr] = cosSin(p.roll ?? 0), [ct, st] = cosSin(p.turn ?? 0), [ci, si] = cosSin(p.tilt ?? 0);
  return (u, v) => {
    const x0 = (u - 0.5) * aspect, y0 = v - 0.5;
    const x1 = cr * x0 - sr * y0, y1 = sr * x0 + cr * y0;
    return [ct * x1 + (p.x ?? 0), ci * y1 + (p.y ?? 0), (-st * x1 - si * y1 + (p.z ?? 0)) * (p.deep ?? 1)];
  };
}

/** A side of a prism: `s` along the turn (a unit of the slide on that axis), `t` across. */
function side(r: Rect3, vertical: boolean, angle: number, radius: number, zc: number, len: number, deep = 1): (u: number, v: number) => P3 {
  const aspect = r.w / r.h, [c, s] = cosSin(angle);
  return (u, v) => {
    const a = ((vertical ? v : u) - 0.5) * len, b = vertical ? (u - 0.5) * aspect : v - 0.5;
    const along = c * a + s * radius, z = (-s * a + c * radius + zc) * deep;
    return vertical ? [b, along, z] : [along, b, z];
  };
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
const spares: (Canvas | undefined)[] = [];
function spare(i: number, w: number, h: number): Canvas {
  let c = spares[i];
  if (!c) c = spares[i] = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

/** A slide in two: the colour of its background and the rest of it (a picture the size of the canvas). */
interface Layers { bg: [number, number, number]; content: Img }

/** The layers last taken from each slide, and of what: reading the pixels back costs far more than the frame. */
const taken: ({ key: string; layers: Layers | null } | undefined)[] = [];

/** `layers`, once for the frames with the same `key` (the pictures do not change between them); without a key, always. */
function layersOf(img: Img, r: Rect3, slot: number, cw: number, ch: number, key: string | undefined): Layers | null {
  const k = key === undefined ? undefined : `${key}|${[r.x, r.y, r.w, r.h, cw, ch].join()}`, had = taken[slot];
  if (k !== undefined && had?.key === k) return had.layers;
  const l = layers(img, r, slot, cw, ch);
  taken[slot] = k === undefined ? undefined : { key: k, layers: l };
  return l;
}

/**
 * The transitions of the content leave the background where it is. The two are told apart by the colour: with a background of
 * one colour (its four corners) that colour becomes transparent; else the whole slide moves.
 */
function layers(img: Img, r: Rect3, slot: number, cw: number, ch: number): Layers | null {
  const c = spare(slot, cw, ch), x = c.getContext('2d', { willReadFrequently: true }) as Ctx;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, cw, ch);
  x.drawImage(img, 0, 0);
  const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y)), w = Math.min(cw - x0, Math.round(r.w)), h = Math.min(ch - y0, Math.round(r.h));
  if (w < 4 || h < 4) return null;
  const id = x.getImageData(x0, y0, w, h), d = id.data;
  const at = (px: number, py: number): number => (Math.min(h - 1, py) * w + Math.min(w - 1, px)) * 4;
  const o = at(2, h - 3), bg: [number, number, number] = [d[o]!, d[o + 1]!, d[o + 2]!];
  const like = (i: number): number => Math.max(Math.abs(d[i]! - bg[0]), Math.abs(d[i + 1]! - bg[1]), Math.abs(d[i + 2]! - bg[2]));
  if ([at(2, 2), at(w - 3, 2), at(w - 3, h - 3)].some((i) => like(i) > 6)) return null;
  for (let i = 0; i < d.length; i += 4) {
    const k = like(i);
    if (k < 24) d[i + 3] = k <= 4 ? 0 : Math.round((d[i + 3]! * (k - 4)) / 20);
  }
  x.putImageData(id, x0, y0);
  return { bg, content: c as Img };
}

/**
 * How dark a side is at the cosine of its angle to the viewer, read from the white of the films: a side of a cube or of a box
 * (and what is on it) is in full light until it is almost edge on; a sheet that flips darkens as it turns.
 */
const sideShade = (cos: number): number => 0.75 * Math.max(0, 0.53 - cos), flipShade = (cos: number): number => 0.42 * (1 - Math.abs(cos));

/**
 * The transition `type`, `false` when it is not one of these. The canvas is black under it. `keys`: what the pictures of the two
 * slides are, when they stay the same from one frame to the next.
 */
export function paint3d(ctx: Ctx, from: Img, to: Img, type: string, attrs: Record<string, string>, p: number, r: Rect3,
  canvasW: number, canvasH: number, draw: (img: Img, dx?: number, dy?: number) => void, keys: readonly [string?, string?] = []): boolean {
  const dir = attrs['dir'] ?? '', on = (k: string): boolean => attrs[k] === '1' || attrs[k] === 'true';
  const aspect = r.w / r.h;
  const content = (type === 'prism' && on('isContent')) || type === 'window' || type === 'flythrough' || type === 'ferris' || type === 'conveyor' || type === 'pan';
  let [a, b] = [from, to], loose = false;
  if (content) {
    // the backgrounds blend, the contents move
    const mix = type === 'pan' ? pan(p) : ease(p);
    const [la, lb] = [layersOf(from, r, 0, canvasW, canvasH, keys[0]), layersOf(to, r, 1, canvasW, canvasH, keys[1])];
    if (la && lb) {
      ctx.fillStyle = `rgb(${[0, 1, 2].map((i) => Math.round(la.bg[i]! + (lb.bg[i]! - la.bg[i]!) * mix)).join(',')})`;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      [a, b] = [la.content, lb.content];
      loose = true;
    }
  }
  /** a sheet with an opacity */
  const put = (img: Img, at: (u: number, v: number) => P3, alpha = 1, dark = 0, nu = 12, nv = 8, part?: readonly [number, number, number, number]): void => {
    if (alpha <= 0.003) return;
    // the shade of a content without its background is on what is there, not on the whole sheet
    const over = loose && dark > 0.004, shade = dark > 0 && !over ? (): number => dark : undefined;
    if (alpha >= 0.997 && !over) { sheet(ctx, img, r, at, nu, nv, part, shade); return; }
    // see-through: in one piece, or the cells would show where they meet
    const c = spare(2, canvasW, canvasH), x = c.getContext('2d') as Ctx;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, canvasW, canvasH);
    sheet(x, img, r, at, nu, nv, part, shade);
    if (over) {
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = `rgba(0,0,0,${clamp01(dark).toFixed(3)})`;
      x.fillRect(0, 0, canvasW, canvasH);
      x.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.globalAlpha *= clamp01(alpha);
    ctx.drawImage(c as Img, 0, 0);
    ctx.restore();
  };
  const mirror = dir === 'r' || dir === 'd' ? -1 : 1, vertical = dir === 'u' || dir === 'd';
  switch (type) {
    case 'prism': {
      const turned = ease(p) * (Math.PI / 2), len = vertical ? 1 : aspect;
      if (!on('isInverted')) {
        // a cube whose nearest edge stays on the screen
        const radius = -len / 2, zc = (len / 2) * (Math.cos(turned) + Math.sin(turned));
        const faces: [Img, number][] = [[a, turned], [b, turned - Math.PI / 2]];
        faces.sort((x, y) => Math.cos(x[1]) - Math.cos(y[1]));
        for (const [img, angle] of faces) if (Math.cos(angle) > 0.01) put(img, side(r, vertical, mirror * angle, radius, zc, len), 1, sideShade(Math.cos(angle)));
      } else {
        // the inside of a cube
        const radius = len * BOX_R, zc = (vertical ? 0.38 : 0.56) * len * Math.sin(2 * turned) - radius;
        put(a, side(r, vertical, -mirror * turned, radius, zc, len, 1.6), 1, sideShade(Math.cos(turned)));
        put(b, side(r, vertical, mirror * (Math.PI / 2 - turned), radius, zc, len, 1.6), 1, sideShade(Math.sin(turned)));
      }
      return true;
    }
    case 'flip': {
      const e = course(p, FLIP), angle = mirror * e * Math.PI, z = 0.6 * Math.sin(e * Math.PI);
      put(e < 0.5 ? a : b, flat(aspect, { turn: e < 0.5 ? angle : angle - mirror * Math.PI, z }), 1, flipShade(Math.cos(e * Math.PI)));
      return true;
    }
    case 'switch': {
      const pose = (q: number, s: number): Pose => ({ x: s * course(q, SWITCH_X), z: course(q, SWITCH_Z), turn: s * course(q, SWITCH_TURN) });
      const one = (): void => put(a, flat(aspect, pose(p, -mirror))), two = (): void => put(b, flat(aspect, pose(1 - p, mirror)));
      if (p < 0.5) { two(); one(); } else { one(); two(); }
      return true;
    }
    case 'gallery': case 'conveyor': {
      // two sheets on a wall: it turns, goes by and turns back
      const k = Math.min(1, Math.min(p, 1 - p) / 0.31), turn = mirror * 0.36 * k, z = (type === 'gallery' ? 0.47 : 0.225) * k;
      const gone = course(p, WALL), gap = aspect * 1.07;
      const [c, s] = cosSin(turn);
      const at = (x: number): Pose => ({ x: x * c, z: z - s * x, turn });
      put(a, flat(aspect, at(-mirror * gone * gap)));
      put(b, flat(aspect, at(mirror * (1 - gone) * gap)));
      return true;
    }
    case 'pan': {
      const e = pan(p), dx = vertical ? 0 : -mirror * r.w, dy = vertical ? -mirror * r.h : 0;
      draw(a, dx * e, dy * e);
      draw(b, dx * (e - 1), dy * (e - 1));
      return true;
    }
    case 'ferris': {
      // the wheel turns: one comes down to the viewer, the other from above and behind
      const e = ease(p);
      put(a, flat(aspect, { x: 0.2 * e, y: 1.65 * e, z: -2.4 * e, turn: 0.5 * e, roll: mirror * 0.15 * e }));
      const q = 1 - e;
      put(b, flat(aspect, { x: -mirror * 1.6 * q, y: -2.8 * q, z: 6 * q, turn: -mirror * 1.5 * Math.min(0.2, q), roll: -mirror * q }));
      return true;
    }
    case 'warp': case 'flythrough': {
      let e = ease(p);
      if (on('hasBounce')) e = ease(p) + 0.06 * Math.sin(Math.PI * clamp01((p - 0.7) / 0.3));
      const out = dir === 'out' || (type === 'warp' && dir !== 'in');
      // one goes past the camera, the other comes from as far away as the camera is
      put(b, flat(aspect, { z: (out ? -CAMERA : CAMERA) * (1 - e) }), type === 'warp' ? 1 : e);
      put(a, flat(aspect, { z: (out ? CAMERA : -CAMERA) * e }), 1 - e);
      return true;
    }
    case 'doors': case 'window': {
      const e = type === 'doors' ? course(p, DOORS) : ease(p), upright = dir === 'vert', apart = 0.33 * e * e * (upright ? aspect : 1);
      put(b, flat(aspect, { z: CAMERA * (1 - e) }), type === 'doors' ? 1 : e);
      for (const s of [0, 1]) {
        const move = s ? apart : -apart;
        put(a, flat(aspect, { z: -0.75 * CAMERA * e, ...(upright ? { x: move } : { y: move }) }), 1 - e, 0, upright ? 6 : 12, upright ? 8 : 4,
          upright ? [s / 2, 0, (s + 1) / 2, 1] : [0, s / 2, 1, (s + 1) / 2]);
      }
      return true;
    }
    case 'glitter': {
      // the picture turns into the other piece by piece, a front with ragged sides that crosses the slide
      const hexagon = attrs['pattern'] === 'hexagon', back = dir === 'r' || dir === 'd', across = dir !== 'u' && dir !== 'd';
      pieces(ctx, a, b, r, hexagon ? 34 : 40, hexagon ? 6 : 4, (u, v, k) => {
        const lead = across ? (back ? 1 - u : u) : back ? 1 - v : v;
        const t = (p - 0.6 * lead - 0.25 * k) / 0.15;
        return t < 0.5 ? [1 - 2 * clamp01(t), 0] : [0, 2 * clamp01(t) - 1];
      });
      return true;
    }
    case 'vortex': {
      // blown away as dust, and back
      const back = dir === 'r' || dir === 'd';
      pieces(ctx, a, b, r, 90, 4, (u, v, k) => {
        let w = vertical ? v : u;
        if (back) w = 1 - w;
        return [p < 0.03 + 0.2 * (1 - w) + 0.3 * k ? 1 : 0, p > 0.5 + 0.2 * w + 0.3 * k ? 1 : 0];
      });
      return true;
    }
    case 'honeycomb': {
      // the cells come to the viewer and go by; those of the other slide come together from afar
      const first = p < 0.38, q = first ? p / 0.38 : (p - 0.38) / 0.62;
      const scale = first ? 1 + 3 * q * q : 0.75 + 0.25 * q, turn = first ? 0.25 * q : 0.2 * (1 - q);
      ctx.save();
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.rotate(turn);
      ctx.scale(scale, scale);
      ctx.translate(-r.x - r.w / 2, -r.y - r.h / 2);
      pieces(ctx, a, b, r, 11, 6, (u, _v, k) => (first ? [1 - 0.25 * clamp01(3 * q - 1.5 * (u + 0.2 * k)), 0] : [0, q > 0.75 * k ? 0.85 + 0.15 * clamp01((q - 0.8) * 5) : 0]));
      ctx.restore();
      return true;
    }
    case 'shred': {
      // strips (or crumbs) that come loose, go back a little and are the other slide when they join again
      const crumbs = attrs['pattern'] === 'rectangle', first = p < 0.6, q = first ? p / 0.6 : (1 - p) / 0.4, far = Math.min(1, 1.6 * q);
      const scale = 1 - 0.12 * far;
      ctx.save();
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.scale(scale, scale);
      ctx.translate(-r.x - r.w / 2, -r.y - r.h / 2);
      const kept = 1 - (crumbs ? 0.3 : 0.2) * far;
      if (crumbs) pieces(ctx, a, b, r, 80, 4, (_u, _v, k) => { const w = kept + 0.3 * far * (k - 0.5); return first ? [w, 0] : [0, w]; });
      else {
        const n = 26;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const w = (r.w / n) * (1 - (1 - kept) * 2 * hash01(i, 5)), cut = 0.25 + 0.5 * hash01(i, 9), slip = 0.12 * far * (hash01(i, 13) - 0.5) * r.h;
          ctx.rect(r.x + ((i + 0.5) * r.w) / n - w / 2, r.y + slip, w, r.h * cut);
          ctx.rect(r.x + ((i + 0.5 + 0.3 * far) * r.w) / n - w / 2, r.y + r.h * cut - slip, w, r.h * (1 - cut));
        }
        ctx.clip();
        draw(first ? a : b);
      }
      ctx.restore();
      return true;
    }
    case 'prstTrans': return preset(ctx, a, b, attrs['prst'] ?? '', on('invX'), p, r, put, draw);
    default: return false;
  }
}

const PIECES_A_FILL = 64;

/**
 * Both slides in pieces (diamonds for 4 corners, hexagons for 6) of the same grid, `across` of them in a row: `size` says how
 * much of each one is there (0..1), of the slide that goes and of the one that comes. `k`: a number of each piece, 0..1.
 */
function pieces(ctx: Ctx, from: Img, to: Img, r: Rect3, across: number, corners: 4 | 6, size: (u: number, v: number, k: number) => readonly [number, number]): void {
  const w = r.w / across, h = corners === 6 ? w * 0.866 : w * 1.1, rowH = corners === 6 ? h : h / 2, stepX = corners === 6 ? w * 0.75 : w;
  const rows = Math.ceil(r.h / rowH) + 1, cols = Math.ceil(r.w / stepX) + 1;
  const paths: [number, number, number][][] = [[], []];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = r.x + i * stepX + (corners === 4 && j % 2 ? w / 2 : 0), y = r.y + j * rowH + (corners === 6 && i % 2 ? h / 2 : 0);
    const s = size(clamp01((x - r.x) / r.w), clamp01((y - r.y) / r.h), hash01(i, j));
    for (const n of [0, 1] as const) if (s[n] > 0.02) paths[n]!.push([x, y, s[n]]);
  }
  for (const n of [0, 1] as const) {
    if (!paths[n]!.length) continue;
    // the picture is the paint: a clip of thousands of pieces takes 100 to 200 ms, and so does one path with all of them
    const paint = ctx.createPattern(n ? to : from, 'no-repeat');
    if (!paint) continue;
    ctx.save();
    ctx.fillStyle = paint;
    // on the black there is under them, so that the parts of a pixel two pieces share add up and no seam shows
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    let some = 0;
    for (const [x, y, s] of paths[n]!) {
      if (++some % PIECES_A_FILL === 0) { ctx.fill(); ctx.beginPath(); }
      const a = (w / 2) * s, b = (h / 2) * s;
      ctx.moveTo(x - a, y);
      if (corners === 6) { ctx.lineTo(x - a / 2, y - b); ctx.lineTo(x + a / 2, y - b); ctx.lineTo(x + a, y); ctx.lineTo(x + a / 2, y + b); ctx.lineTo(x - a / 2, y + b); }
      else { ctx.lineTo(x, y - b); ctx.lineTo(x + a, y); ctx.lineTo(x, y + b); }
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }
}

type Put = (img: Img, at: (u: number, v: number) => P3, alpha?: number, dark?: number, nu?: number, nv?: number, part?: readonly [number, number, number, number]) => void;

/** The transitions of Office 2013: what the slide that goes does over the one that comes (or the other way round, the drape). */
function preset(ctx: Ctx, a: Img, b: Img, kind: string, inv: boolean, p: number, r: Rect3, put: Put,
  draw: (img: Img, dx?: number, dy?: number) => void): boolean {
  const aspect = r.w / r.h;
  // the picture of the one that goes, inside a figure of the unit square
  const figure = (img: Img, pts: readonly (readonly [number, number])[], x = 0, y = 0, k = 1): void => {
    ctx.save();
    ctx.translate(r.x + r.w * x, r.y + r.h * y);
    ctx.scale(k, k);
    ctx.beginPath();
    for (const [u, v] of pts) ctx.lineTo(u * r.w, v * r.h);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    ctx.restore();
  };
  if (kind === 'drape') {
    // the other one falls over it
    draw(a);
    draw(b, 0, r.h * (course(p, DRAPE) - 1));
    return true;
  }
  draw(b);
  switch (kind) {
    case 'fallOver': {
      const t = course(p, FALL);
      if (t < 1.55) put(a, flat(aspect, { tilt: t, y: 0.5 - 0.5 * Math.cos(t), z: 0.5 * Math.sin(t), deep: 1.6 }));
      return true;
    }
    case 'curtains': {
      const w = course(p, CURTAIN), folds = (u: number): number => (w < 0.49 ? 0.08 + 0.08 * Math.sin(u * 90) : 0);
      for (const s of [0, 1]) {
        ctx.save();
        ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
        sheet(ctx, a, r, (u, v) => [(s ? 0.5 - (1 - u) * 2 * w : u * 2 * w - 0.5) * aspect, v - 0.5, 0], 16, 1, [s / 2, 0, (s + 1) / 2, 1], folds);
        ctx.restore();
      }
      return true;
    }
    case 'wind': {
      const e = course(p, WIND), s = inv ? -1 : 1, wave = Math.min(1, 4 * p) * (1 - e * 0.3);
      if (e < 1) put(a, (u, v) => {
        const free = s < 0 ? u : 1 - u;
        return [(u - 0.5 + s * e * 1.15) * aspect, v - 0.5 - 0.35 * e + 0.05 * wave * Math.sin(5 * u + 9 * p), -0.25 * wave * free * (1 + Math.sin(6 * u + 4 * v + 12 * p))];
      }, 1, 0, 16, 9);
      return true;
    }
    case 'prestige': {
      const e = course(p, PRESTIGE);
      if (e < 1) put(a, flat(aspect, { y: -1.3 * e, roll: e < 0.4 ? -0.6 * e : -0.24 + 1.2 * (e - 0.4), z: -0.3 * Math.min(1, 4 * e) }));
      return true;
    }
    case 'fracture': {
      // pieces around the middle that fall
      const n = 34, fall = course(p, FRACTURE);
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1) / n) * 2 * Math.PI, k = hash01(i, 3), y = fall * (0.85 + 0.3 * k) * 1.1, open = 0.05 * Math.min(1, 5 * p);
        if (y > 1.4) continue;
        const reach = 1.3, at = (g: number): readonly [number, number] => [0.52 + reach * Math.cos(g), 0.6 + reach * Math.sin(g)];
        const mid = (a0 + a1) / 2, d = ((a1 - a0) / 2) * (1 - 8 * open * k);
        figure(a, [[0.52, 0.6], at(mid - d), at(mid + d)], 0, y, 1);
      }
      return true;
    }
    case 'crush': {
      const k = course(p, CRUSH), ball = clamp01((1 - k) / 0.6), y = course(p, DROP);
      const pts = Array.from({ length: 28 }, (_, i): readonly [number, number] => {
        const g = (i / 28) * 2 * Math.PI, c = Math.cos(g), s = Math.sin(g), box = 0.5 / Math.max(Math.abs(c), Math.abs(s));
        const l = box + (0.5 * (0.85 + 0.2 * hash01(i, 21)) - box) * ball;
        return [0.5 + l * c * (1 - 0.15 * ball), 0.5 + l * s];
      });
      if (y < 0.95) figure(a, pts, 0.5 - 0.5 * k, 0.5 - 0.5 * k + y, k);
      return true;
    }
    case 'peelOff': case 'pageCurlSingle': case 'pageCurlDouble': {
      ctx.save();
      if (inv) { ctx.translate(2 * r.x + r.w, 0); ctx.scale(-1, 1); }
      // in the mirror the picture is turned round again
      const pic = (dx: number, w = 1): void => {
        ctx.save();
        ctx.translate(r.x + dx, 0);
        ctx.scale(w, 1);
        ctx.translate(-r.x, 0);
        if (inv) { ctx.translate(2 * r.x + r.w, 0); ctx.scale(-1, 1); }
        draw(a);
        ctx.restore();
      };
      if (kind === 'pageCurlSingle') { pic(-r.w * course(p, PAGE)); ctx.restore(); return true; }
      if (kind === 'pageCurlDouble') {
        const right = course(p, LEAF_RIGHT), left = Math.min(right, course(p, LEAF_LEFT));
        ctx.save();
        ctx.beginPath(); ctx.rect(r.x, r.y, r.w * left, r.h); ctx.clip();
        pic(0);
        ctx.restore();
        ctx.beginPath(); ctx.rect(r.x + r.w * left, r.y, r.w * (right - left), r.h); ctx.clip();
        const w = (right - left) / 0.5;
        if (w > 0.01) pic(r.w * (right - w), w);
        ctx.restore();
        return true;
      }
      // the fold goes from one corner to the other: what is behind it lies over the rest
      const sum = r.w + r.h, fold = sum * course(p, PEEL), O = r.x + r.y;
      const half = (over: boolean): void => {
        const far = 2 * sum, x = r.x + fold, y = r.y;
        ctx.beginPath();
        // the points with (x - r.x) + (y - r.y) = fold
        ctx.moveTo(x + far, y - far); ctx.lineTo(x - far, y + far);
        if (over) ctx.lineTo(x - far + far, y + far + far); else ctx.lineTo(x - far - far, y + far - far);
        ctx.lineTo(over ? x + far + far : x + far - far, over ? y - far + far : y - far - far);
        ctx.closePath();
        ctx.clip();
      };
      ctx.save(); half(false); pic(0); ctx.restore();
      ctx.save();
      half(false);
      // the mirror in the fold: (x, y) -> (O + fold - y, O + fold - x); the back is what was beyond the fold
      ctx.transform(0, -1, -1, 0, O + fold, O + fold);
      ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      half(true);
      pic(0);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      ctx.restore();
      return true;
    }
    case 'airplane': case 'origami': {
      // folded into a figure that stays and leaves
      const table = kind === 'airplane' ? PLANE : BIRD, t = clamp01(p) * (table.length - 1), i = Math.min(table.length - 2, Math.floor(t)), f = t - i;
      const pts = table[i]!.map(([u, v], n): readonly [number, number] => {
        const q = table[i + 1]![n]!, x = u + (q[0] - u) * f;
        return [inv ? x : 1 - x, v + (q[1] - v) * f];
      });
      if (p < 0.97) figure(a, pts);
      return true;
    }
    default: {
      ctx.save();
      ctx.globalAlpha = 1 - ease(p);
      draw(a);
      ctx.restore();
      return true;
    }
  }
}

const DRAPE = [0, 0, 0, 0, 0.02, 0.3, 0.8, 1, 1, 1, 1, 1, 1];
const FALL = [0, 0.005, 0.015, 0.03, 0.08, 0.2, 0.36, 0.66, 1.15, 1.57, 1.57, 1.57, 1.57];
/** the width of each half of the curtain */
const CURTAIN = [0.5, 0.48, 0.4, 0.33, 0.28, 0.25, 0.27, 0.32, 0.36, 0.26, 0.11, 0.02, 0];
const WIND = [0, 0, 0.01, 0.03, 0.08, 0.16, 0.28, 0.45, 0.65, 0.85, 1, 1, 1];
const PRESTIGE = [0, 0, 0, 0, 0, 0.01, 0.04, 0.12, 0.35, 0.75, 1, 1, 1];
const FRACTURE = [0, 0, 0.005, 0.02, 0.05, 0.1, 0.17, 0.27, 0.42, 0.62, 0.85, 1.1, 1.3];
/** the size of the ball of paper, and how far it has fallen */
const CRUSH = [1, 0.97, 0.94, 0.86, 0.68, 0.52, 0.42, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38];
const DROP = [0, 0, 0, 0, 0.02, 0.05, 0.05, 0.05, 0.06, 0.15, 0.32, 0.6, 1];
const PAGE = [0, 0, 0, 0.005, 0.02, 0.05, 0.17, 0.37, 0.55, 0.85, 1, 1, 1];
const LEAF_RIGHT = [1, 1, 0.98, 0.92, 0.84, 0.79, 0.6, 0.4, 0.2, 0.07, 0.03, 0, 0];
const LEAF_LEFT = [0.5, 0.5, 0.5, 0.5, 0.48, 0.42, 0.33, 0.22, 0.06, 0, 0, 0, 0];
const PEEL = [1, 1, 0.99, 0.93, 0.84, 0.76, 0.7, 0.61, 0.42, 0.24, 0.09, 0, 0];
type Figure = readonly (readonly [number, number])[];
/** the paper plane and the bird, at eight equal steps of the time (to the left; the others are in the mirror) */
const PLANE: readonly Figure[] = [
  [[0, 0], [1, 0], [1, 1], [0, 1]], [[0.4, 0], [0.55, 0], [1, 0.95], [0.12, 1]], [[0.45, 0.18], [0.65, 0.2], [0.97, 0.8], [0.4, 1]],
  [[0.45, 0.35], [0.65, 0.42], [1, 0.75], [0.45, 1]], [[0.45, 0.42], [0.65, 0.5], [1, 0.75], [0.5, 1]], [[0.5, 0.48], [0.7, 0.55], [1, 0.75], [0.7, 1]],
  [[0.5, 0.48], [0.7, 0.55], [1, 0.75], [0.7, 1]], [[0.6, 0.6], [0.75, 0.65], [1, 0.8], [0.75, 1]], [[1, 1], [1, 1], [1, 1], [1, 1]],
];
const BIRD: readonly Figure[] = [
  [[0, 0], [1, 0], [1, 1], [0, 1]], [[0.1, 0.25], [0.6, 0.15], [0.85, 0.65], [0.35, 0.85]], [[0.17, 0.33], [0.55, 0.15], [0.8, 0.65], [0.38, 0.8]],
  [[0.17, 0.35], [0.55, 0.3], [0.83, 0.65], [0.35, 0.95]], [[0.13, 0.32], [0.46, 0.3], [0.7, 0.75], [0.25, 0.95]], [[0, 0.25], [0.36, 0.22], [0.4, 0.6], [0, 0.7]],
  [[-0.1, 0.1], [0.22, 0.05], [0.25, 0.3], [-0.1, 0.45]], [[-0.2, 0.05], [0.05, 0], [0.05, 0.15], [-0.2, 0.2]], [[-0.5, 0], [-0.4, 0], [-0.4, 0.1], [-0.5, 0.1]],
];

/** Measured courses, at twelve equal steps. */
const FLIP = [0, 0.01, 0.04, 0.08, 0.14, 0.34, 0.64, 0.84, 0.92, 0.96, 0.98, 1, 1];
const SWITCH_X = [0, 0.07, 0.24, 0.43, 0.64, 0.8, 0.87, 0.855, 0.7, 0.52, 0.3, 0.1, 0];
const SWITCH_Z = [0, 0.013, 0.035, 0.08, 0.135, 0.2, 0.25, 0.27, 0.42, 0.6, 0.8, 0.95, 1];
const SWITCH_TURN = [0, 0.04, 0.11, 0.18, 0.22, 0.27, 0.29, 0.29, 0.3, 0.25, 0.15, 0.05, 0];
/** the part of the way the wall of the gallery has gone by */
const WALL = [0, 0, -0.012, -0.03, -0.045, 0.085, 0.46, 0.8, 0.96, 0.98, 0.99, 1, 1];
const PAN = [0, 0.06, 0.18, 0.35, 0.51, 0.63, 0.75, 0.83, 0.89, 0.94, 0.97, 0.99, 1];
const DOORS = [0, 0.015, 0.067, 0.15, 0.22, 0.35, 0.5, 0.68, 0.89, 0.97, 1, 1, 1];
const pan = (p: number): number => course(p, PAN);
/** the box: how far its sides are from its middle (parts of its side) */
const BOX_R = 0.56;
