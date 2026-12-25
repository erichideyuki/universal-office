// The transitions of the show, as PowerPoint's films have them (core/tests/playback/painter.test.mjs measures how far they are).
// Began as the transition.ts of the frozen TS (whose comments, in Portuguese, are still here); the ones of sheets in space are in
// slides-transition-3d.ts.
import { applySoftReveal } from './slides-reveal.ts';
import { course, paint3d } from './slides-transition-3d.ts';
/** The transition being painted (the fields of `SlideTransitionInfo` this module reads). */
export interface TransitionInfo { type: string; attrs: Record<string, string>; durMs: number }

/**
 * TRANSIÇÕES DE SLIDE — composição de ORIGEM (slide anterior no estado final)
 * × DESTINO (slide que entra) num quadro, dado o progresso `p` 0..1. Função
 * pura sobre canvas: quem chama fornece as duas imagens já pintadas no mesmo
 * tamanho do canvas e o retângulo do slide (o resto é preto/letterbox).
 *
 * Cobertura: as transições 2D do PresentationML (cut, fade, push, wipe,
 * cover, pull, split, randomBar, blinds, checker, strips, circle, diamond,
 * plus, zoom, wedge, wheel, dissolve, comb, newsflash) e do p14 (reveal,
 * flash, wheelReverse); as 3D do p14/p15 têm aproximações 2D (escala/
 * deslocamento/rotação) — o resto cai no esmaecer cruzado.
 */

export interface TransitionRect { x: number; y: number; w: number; h: number }

/** Suavização "ease in-out" (seno) — o app acelera/desacelera as transições de movimento. */
function easeInOut(p: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, p)));
}

/** The way of a slide that covers from a corner, at twelve equal steps (measured). */
const BLINDS_UP = 20, BLINDS_LYING = 16;
/** how fast the ring of the ripple grows (heights of the slide in the whole time) */
const RIPPLE_CORNER = 2, RIPPLE_MIDDLE = 0.9;
const COMB_UP = [0, 0, 0, 0.03, 0.12, 0.27, 0.49, 0.76, 1, 1, 1, 1, 1], COMB_LYING = [0, 0.01, 0.05, 0.14, 0.24, 0.35, 0.56, 0.82, 1, 1, 1, 1, 1];
const NEWS = [0, 0.18, 0.42, 0.57, 0.69, 0.79, 0.87, 0.91, 0.96, 0.98, 0.99, 1, 1];
const UNCOVER_CORNER = [0, 0.02, 0.12, 0.49, 0.88, 1, 1, 1, 1, 1, 1, 1, 1];
const COVER_CORNER = [0, 0, 0.06, 0.38, 0.62, 0.8, 0.88, 0.93, 0.96, 0.98, 0.99, 1, 1];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Ease in-out de potência `k` sobre [0, end] (curvas medidas por tipo de transição). */
function easePow(p: number, k: number, end = 1): number {
  const t = clamp01(p / end);
  return t < 0.5 ? 0.5 * Math.pow(2 * t, k) : 1 - 0.5 * Math.pow(2 * (1 - t), k);
}

/** Hash determinístico 0..1 (barras/peças "aleatórias" estáveis entre quadros). */
function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

type Scratch = HTMLCanvasElement | OffscreenCanvas;
const scratches: Scratch[] = [];
/** The scratch whose pixels are read back. */
const READ = 3;
/** Tela de rascunho reutilizável (máscaras suaves). */
function scratch(slot: number, w: number, h: number): { c: Scratch; x: CanvasRenderingContext2D } {
  let c = scratches[slot];
  if (!c) {
    c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
    scratches[slot] = c;
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const x = c.getContext('2d', slot === READ ? { willReadFrequently: true } : undefined) as unknown as CanvasRenderingContext2D;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, w, h);
  return { c, x };
}

/** Cor média de um cantinho (inferior esquerdo) da imagem — o FUNDO do slide. */
function cornerColor(img: CanvasImageSource, r: TransitionRect): [number, number, number] {
  const t = scratch(READ, 1, 1);
  t.x.drawImage(img, r.x + r.w * 0.005, r.y + r.h * 0.955, r.w * 0.03, r.h * 0.04, 0, 0, 1, 1);
  const d = t.x.getImageData(0, 0, 1, 1).data;
  return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
}

/**
 * Desenha o DESTINO sobre a origem através de uma máscara de alfa SUAVE
 * (`paintMask` pinta o alfa — branco opaco = destino visível).
 */
function softOver(ctx: CanvasRenderingContext2D, from: CanvasImageSource, to: CanvasImageSource, r: TransitionRect,
  cw: number, ch: number, paintMask: (m: CanvasRenderingContext2D) => void): void {
  draw(ctx, from, r);
  const t = scratch(0, cw, ch);
  t.x.drawImage(to, 0, 0);
  t.x.globalCompositeOperation = 'destination-in';
  paintMask(t.x);
  ctx.drawImage(t.c as CanvasImageSource, 0, 0);
}

/**
 * Máscara linear suave: a rampa de alfa (largura `band` × comprimento do eixo)
 * varre de (ax,ay) a (bx,by). Medido no app: wipe/dividir/faixas usam rampa do
 * TAMANHO DO SLIDE (o meio da rampa cruza de 25% a 75% do tempo).
 */
function linearMask(m: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, q: number, band: number, r: TransitionRect): void {
  const s = q * (1 + band) - band; // posição (0..1) da frente totalmente revelada
  const dx = bx - ax, dy = by - ay;
  const x0 = ax + dx * s, y0 = ay + dy * s;
  const g = m.createLinearGradient(x0, y0, x0 + dx * band, y0 + dy * band);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  m.fillStyle = g;
  m.fillRect(r.x, r.y, r.w, r.h);
}

/**
 * Máscara de FORMA com borda suave: soma (composição 'lighter') de `steps`
 * cópias concêntricas com alfa 1/steps espalhadas em ±band/2 em volta de `q`.
 */
function softShape(m: CanvasRenderingContext2D, q: number, band: number,
  shape: (k: number, x: CanvasRenderingContext2D) => void, steps = 12): void {
  const mk = scratch(1, m.canvas.width, m.canvas.height);
  mk.x.globalCompositeOperation = 'lighter';
  mk.x.fillStyle = `rgba(255,255,255,${(1 / steps).toFixed(4)})`;
  for (let i = 0; i < steps; i++) {
    const k = q + band * (0.5 - (i + 0.5) / steps);
    if (k <= 0) continue;
    mk.x.beginPath();
    shape(k, mk.x);
    mk.x.fill();
  }
  m.drawImage(mk.c as CanvasImageSource, 0, 0);
}

/** Lâminas/peças 3D (persianas, quadriculado): cada peça gira no próprio eixo, origem → preto → destino. */
function flipTile(ctx: CanvasRenderingContext2D, from: CanvasImageSource, to: CanvasImageSource,
  x: number, y: number, w: number, h: number, f: number, horizontalAxis: boolean): void {
  const ff = clamp01(f);
  const img = ff < 0.5 ? from : to;
  const k = Math.abs(Math.cos(Math.PI * ff));
  if (k < 0.01) return;
  ctx.save();
  if (horizontalAxis) {
    const cy = y + h / 2;
    ctx.translate(0, cy); ctx.scale(1, k); ctx.translate(0, -cy);
  } else {
    const cx = x + w / 2;
    ctx.translate(cx, 0); ctx.scale(k, 1); ctx.translate(-cx, 0);
  }
  ctx.globalAlpha *= 0.75 + 0.25 * k; // face inclinada escurece (luz frontal)
  ctx.drawImage(img, x, y, w, h, x, y, w, h);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, img: CanvasImageSource, r: TransitionRect, dx = 0, dy = 0): void {
  ctx.drawImage(img, r.x, r.y, r.w, r.h, r.x + dx, r.y + dy, r.w, r.h);
}

/** Vetor unitário (para onde o conteúdo se move) de um dir l|r|u|d|lu|ru|ld|rd. */
function dirVec(dir: string): [number, number] {
  switch (dir) {
    case 'r': return [1, 0];
    case 'u': return [0, -1];
    case 'd': return [0, 1];
    case 'lu': return [-1, -1];
    case 'ru': return [1, -1];
    case 'ld': return [-1, 1];
    case 'rd': return [1, 1];
    default: return [-1, 0];
  }
}

/** Desenha `img` escalada (kx,ky) em torno do centro do retângulo, com rotação opcional. */
function drawScaled(ctx: CanvasRenderingContext2D, img: CanvasImageSource, r: TransitionRect, kx: number, ky: number, rot = 0, alpha = 1, cx = r.x + r.w / 2, cy = r.y + r.h / 2): void {
  if (kx <= 0.001 || ky <= 0.001 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.scale(kx, ky);
  ctx.translate(-cx, -cy);
  draw(ctx, img, r);
  ctx.restore();
}

/**
 * Compõe a transição no contexto (coordenadas de canvas, sem transform).
 * `p` = progresso linear 0..1 do tempo da transição.
 * `keys`: names of the two pictures that change when the pictures do; with them, what is read from their pixels is read once.
 */
export function paintTransition(ctx: CanvasRenderingContext2D, from: CanvasImageSource, to: CanvasImageSource,
  tr: TransitionInfo, p: number, r: TransitionRect, canvasW: number, canvasH: number, keys?: readonly [string?, string?]): void {
  const a = tr.attrs;
  const dir = a['dir'] ?? '';
  const thruBlk = a['thruBlk'] === '1' || a['thruBlk'] === 'true';
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  if (paint3d(ctx, from, to, tr.type, a, p, r, canvasW, canvasH, (img, dx, dy) => draw(ctx, img, r, dx, dy), keys)) { ctx.restore(); return; }
  switch (tr.type) {
    case 'cut': {
      // "cortar pelo preto": metade no anterior, metade em preto
      if (thruBlk) { if (p <= 0.5) draw(ctx, from, r); }
      else draw(ctx, p > 0 ? to : from, r); // p = 0 só no quadro preto inicial do export
      break;
    }
    case 'fade': {
      if (thruBlk) {
        // cada metade (sai o antigo, entra o novo) com a mesma curva cosseno
        ctx.globalAlpha = p < 0.5 ? 1 - easeInOut(2 * p) : easeInOut(2 * p - 1);
        draw(ctx, p < 0.5 ? from : to, r);
      } else {
        // medido (fade-curve.py, resíduo ~0): a mistura segue (1 − cos πp)/2
        draw(ctx, from, r);
        ctx.globalAlpha = easeInOut(p);
        draw(ctx, to, r);
      }
      break;
    }
    case 'push': {
      const e = easeInOut(p);
      const [vx, vy] = dirVec(dir || 'l');
      draw(ctx, from, r, vx * r.w * e, vy * r.h * e);
      draw(ctx, to, r, vx * r.w * (e - 1), vy * r.h * (e - 1));
      break;
    }
    case 'cover': {
      // measured: straight = ease in-out of power 3; from a corner = nothing for a fifth of the time, then fast
      const [vx, vy] = dirVec(dir || 'l');
      const e = vx !== 0 && vy !== 0 ? course(p, COVER_CORNER) : easePow(p, 3);
      draw(ctx, from, r);
      draw(ctx, to, r, -vx * r.w * (1 - e), -vy * r.h * (1 - e));
      break;
    }
    case 'pull': {
      // medido: reto = a curva de cobrir; DIAGONAL sai no primeiro terço
      const [vx, vy] = dirVec(dir || 'l');
      const e = vx !== 0 && vy !== 0 ? course(p, UNCOVER_CORNER) : easePow(p, 3);
      draw(ctx, to, r);
      draw(ctx, from, r, vx * r.w * e, vy * r.h * e);
      break;
    }
    case 'wipe': {
      // dir = para onde a frente anda (r: da esquerda p/ a direita); rampa do tamanho do slide
      const [vx, vy] = dirVec(dir || 'l');
      const ax = vx > 0 ? r.x : vx < 0 ? r.x + r.w : r.x, ay = vy > 0 ? r.y : vy < 0 ? r.y + r.h : r.y;
      const bx = vx > 0 ? r.x + r.w : vx < 0 ? r.x : r.x, by = vy > 0 ? r.y + r.h : vy < 0 ? r.y : r.y;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => linearMask(m, ax, ay, bx, by, p, 1, r));
      break;
    }
    case 'split': {
      // dividir: duas rampas espelhadas (centro → bordas em "out")
      const vert = a['orient'] === 'vert';
      const inward = a['dir'] === 'in';
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        const half = (x0: number, y0: number, x1: number, y1: number, clip: [number, number, number, number]): void => {
          m.save(); m.beginPath(); m.rect(...clip); m.clip();
          linearMask(m, x0, y0, x1, y1, p, 1, r);
          m.restore();
        };
        if (vert) {
          if (inward) { half(r.x, cy, cx, cy, [r.x, r.y, r.w / 2, r.h]); half(r.x + r.w, cy, cx, cy, [cx, r.y, r.w / 2, r.h]); }
          else { half(cx, cy, r.x, cy, [r.x, r.y, r.w / 2, r.h]); half(cx, cy, r.x + r.w, cy, [cx, r.y, r.w / 2, r.h]); }
        } else if (inward) { half(cx, r.y, cx, cy, [r.x, r.y, r.w, r.h / 2]); half(cx, r.y + r.h, cx, cy, [r.x, cy, r.w, r.h / 2]); }
        else { half(cx, cy, cx, r.y, [r.x, r.y, r.w, r.h / 2]); half(cx, cy, cx, r.y + r.h, [r.x, cy, r.w, r.h / 2]); }
      });
      break;
    }
    case 'randomBar': {
      // barras finas (2 px a 720p) que ESMAECEM cada uma a partir de um instante aleatório
      const vert = dir === 'vert';
      const n = Math.max(60, Math.round((vert ? r.w : r.h) / 2));
      draw(ctx, from, r);
      for (let i = 0; i < n; i++) {
        // início triangular em [0.18, 0.58] + rampa de 0.3 (meio: 33%→73%, curva em S como no app)
        const u = (hash01(i, 11) + hash01(i, 29)) / 2;
        const al = clamp01((p - 0.18 - 0.4 * u) / 0.3);
        if (al <= 0) continue;
        ctx.globalAlpha = al;
        if (vert) { const bx = r.x + (i * r.w) / n, bw = r.w / n + 0.5; ctx.drawImage(to, bx, r.y, bw, r.h, bx, r.y, bw, r.h); }
        else { const by = r.y + (i * r.h) / n, bh = r.h / n + 0.5; ctx.drawImage(to, r.x, by, r.w, bh, r.x, by, r.w, bh); }
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'blinds': {
      // measured: slats that turn on their own axis, from the middle of the slide outwards
      const vert = dir === 'vert', n = vert ? BLINDS_UP : BLINDS_LYING, mid = (n - 1) / 2;
      for (let i = 0; i < n; i++) {
        const f = (p - 0.1 - (0.385 * Math.abs(i - mid)) / mid) / 0.3;
        if (vert) flipTile(ctx, from, to, r.x + (i * r.w) / n, r.y, r.w / n + 0.5, r.h, f, false);
        else flipTile(ctx, from, to, r.x, r.y + (i * r.h) / n, r.w, r.h / n + 0.5, f, true);
      }
      break;
    }
    case 'checker': {
      // measured: seven by five tiles turn on their own axis, one column (row) after another
      const vert = dir === 'vert', cols = 7, rows = 5;
      for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) {
        const lead = vert ? j / (rows - 1) : c / (cols - 1), f = (p - 0.4 * lead - 0.15 * hash01(c, j)) / 0.42;
        flipTile(ctx, from, to, r.x + (c * r.w) / cols, r.y + (j * r.h) / rows, r.w / cols + 0.5, r.h / rows + 0.5, f, vert);
      }
      break;
    }
    case 'strips': {
      // faixas: rampa DIAGONAL do tamanho do slide (dir = para onde a frente anda)
      const [vx, vy] = dirVec(dir || 'lu');
      const ax = vx > 0 ? r.x : r.x + r.w, ay = vy > 0 ? r.y : r.y + r.h;
      const bx = vx > 0 ? r.x + r.w : r.x, by = vy > 0 ? r.y + r.h : r.y;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => linearMask(m, ax, ay, bx, by, p, 1, r));
      break;
    }
    case 'circle': case 'diamond': case 'plus': {
      // formas a partir do centro com borda bem suave (meio da borda: 20%→85% do tempo)
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const R = Math.hypot(r.w, r.h) / 2;
      const band = 0.5;
      const q = p * (1 + band) - band / 2;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => softShape(m, q, band, (k, x) => {
        if (tr.type === 'circle') x.arc(cx, cy, R * k, 0, Math.PI * 2);
        else if (tr.type === 'diamond') { x.moveTo(cx, cy - r.h * k); x.lineTo(cx + r.w * k, cy); x.lineTo(cx, cy + r.h * k); x.lineTo(cx - r.w * k, cy); x.closePath(); }
        else { const aw = (r.w / 2) * k * 1.2, ah = (r.h / 2) * k * 1.2; x.rect(cx - aw, r.y, aw * 2, r.h); x.rect(r.x, cy - ah, r.w, ah * 2); }
      }, 16));
      break;
    }
    case 'zoom': {
      // caixa (medido): "p/ fora" — caixa suave do destino cresce na 2ª METADE (2p−1);
      // "p/ dentro" — a caixa da origem encolhe e some na 1ª metade (1−2p)
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const soft = 0.06;
      if (dir === 'in') {
        const k = clamp01(1 - 2 * p);
        draw(ctx, to, r);
        if (k > 0) softOver(ctx, to, from, r, canvasW, canvasH, (m) => softShape(m, k, soft, (kk, x) => {
          x.rect(cx - (r.w * kk) / 2, cy - (r.h * kk) / 2, r.w * kk, r.h * kk);
        }, 8));
      } else {
        const k = clamp01(2 * p - 1);
        if (k <= 0) draw(ctx, from, r);
        else softOver(ctx, from, to, r, canvasW, canvasH, (m) => softShape(m, k, soft, (kk, x) => {
          x.rect(cx - (r.w * kk) / 2, cy - (r.h * kk) / 2, r.w * kk, r.h * kk);
        }, 8));
      }
      break;
    }
    case 'wedge': case 'wheel': case 'wheelReverse': {
      // the masks of the effects of the same names; the reverse is the wheel in a mirror
      const n = Math.max(1, parseInt(a['spokes'] ?? (tr.type === 'wheel' ? '4' : '1'), 10) || 1);
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        if (tr.type === 'wheelReverse') { m.translate(2 * r.x + r.w, 0); m.scale(-1, 1); }
        applySoftReveal(m, tr.type === 'wedge' ? 'wedge' : `wheel(${n})`, p, false, r.x, r.y, r.w, r.h);
      });
      break;
    }
    case 'dissolve': {
      // one cell after another, in no order
      const nx = 60, ny = 45;
      draw(ctx, from, r);
      ctx.beginPath();
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (hash01(i, j) < p) ctx.rect(r.x + (i * r.w) / nx, r.y + (j * r.h) / ny, r.w / nx + 0.5, r.h / ny + 0.5);
      ctx.clip();
      draw(ctx, to, r);
      break;
    }
    case 'comb': {
      // measured: ten strips; upright ones all together, every other one up and down; lying ones one after another from the
      // bottom, in groups of one (to the right) and two (to the left). The old slide moves with them
      const n = 10, vert = dir === 'vert';
      for (let i = 0; i < n; i++) {
        const k = n - 1 - i, late = Math.floor(k / 3) * 2 + (k % 3 ? 1 : 0), s = vert ? (i % 2 ? 1 : -1) : k % 3 ? -1 : 1;
        const e = s * (vert ? course(p, COMB_UP) : course(p - 0.047 * late, COMB_LYING));
        ctx.save();
        ctx.beginPath();
        if (vert) ctx.rect(r.x + (i * r.w) / n, r.y, r.w / n + 0.5, r.h);
        else ctx.rect(r.x, r.y + (i * r.h) / n, r.w, r.h / n + 0.5);
        ctx.clip();
        if (vert) { draw(ctx, from, r, 0, r.h * e); draw(ctx, to, r, 0, r.h * (e - s)); }
        else { draw(ctx, from, r, r.w * e, 0); draw(ctx, to, r, r.w * (e - s), 0); }
        ctx.restore();
      }
      break;
    }
    case 'ripple': {
      // measured: a ring of soft sides that grows from the middle, or from the corner it goes away from
      const corner = dir.length === 2, reach = r.h * (corner ? RIPPLE_CORNER * (p - 0.1) : RIPPLE_MIDDLE * (p - 0.06)), band = 0.4 * r.h;
      const cx = corner ? (dir[0] === 'l' ? r.x + r.w : r.x) : r.x + r.w / 2, cy = corner ? (dir[1] === 'u' ? r.y + r.h : r.y) : r.y + r.h / 2;
      softOver(ctx, from, to, r, canvasW, canvasH, (m) => {
        const outer = Math.max(0.01, reach + band / 2), g = m.createRadialGradient(cx, cy, 0, cx, cy, outer), inner = clamp01((reach - band / 2) / outer);
        g.addColorStop(0, `rgba(255,255,255,${clamp01(inner > 0 ? 1 : outer / band)})`);
        if (inner > 0) g.addColorStop(inner, 'rgba(255,255,255,1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        m.fillStyle = g;
        m.fillRect(r.x, r.y, r.w, r.h);
      });
      break;
    }
    case 'newsflash': {
      // measured: the other slide grows evenly as it turns 7 radians, and soon stops being see-through
      draw(ctx, from, r);
      drawScaled(ctx, to, r, p, p, 7 * (1 - p), course(p, NEWS));
      break;
    }
    case 'flash': {
      // an exposure: the picture gains light (n steps, each a fifth more of itself and 7 % of white) in the first fifth of the
      // time, holds and loses it until 90 %
      const first = p < 0.3, n = first ? clamp01((p - 0.0125) / 0.19) * 15 : Math.max(0, 0.9 - p) * 20;
      const img = first ? from : to;
      draw(ctx, img, r);
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0.19 * n; k > 0; k -= 1) { ctx.globalAlpha = Math.min(1, k); draw(ctx, img, r); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(255,255,255,${clamp01(0.069 * n).toFixed(3)})`;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      break;
    }
    case 'reveal': {
      // revelar (medido): suave = esmaecer cruzado com mergulho escuro no meio;
      // pelo preto: abaixo
      const [vx] = dirVec(dir === 'r' ? 'r' : 'l');
      if (thruBlk) {
        // each slide goes into the dark and comes out of it from one side, a little before the other
        const q = p < 0.5 ? p : 1 - p;
        draw(ctx, p < 0.5 ? from : to, r);
        const g = ctx.createLinearGradient(vx > 0 ? r.x : r.x + r.w, 0, vx > 0 ? r.x + r.w : r.x, 0);
        for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(0,0,0,${(1 - clamp01((0.5 - 0.1 * (i / 8) - q) / 0.36)).toFixed(3)})`);
        ctx.fillStyle = g;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      } else {
        // suave (medido): o FUNDO funde linearmente e o CONTEÚDO passa pela cor de
        // fundo misturada — o anterior some, o novo surge; no meio, só fundo
        draw(ctx, from, r);
        ctx.globalAlpha = p;
        draw(ctx, to, r);
        const w = 1 - Math.abs(2 * p - 1);
        if (w > 0) {
          const c0 = cornerColor(from, r), c1 = cornerColor(to, r);
          const mix = (i: number): number => Math.round(c0[i]! + (c1[i]! - c0[i]!) * p);
          ctx.globalAlpha = w;
          ctx.fillStyle = `rgb(${mix(0)},${mix(1)},${mix(2)})`;
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }
      }
      break;
    }
    default: {
      // vórtice, ondulação, favo, brilho, picotar, morph sem objetos… → esmaecer cruzado
      draw(ctx, from, r);
      ctx.globalAlpha = p;
      draw(ctx, to, r);
    }
  }
  ctx.restore();
}
