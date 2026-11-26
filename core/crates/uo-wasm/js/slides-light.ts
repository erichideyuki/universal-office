// The bevel light and the pattern rows of the Slides painter (`SlidesEnv.light`, `SlidesEnv.patternRows`) on the Rust path,
// without the `@universal-office/drawingml` engine module (record core/docs/modules/uo-bindings.md "Slides without the TS model
// (as built)", P5). The DATA comes from the module: the measured light tables (`uo_slides_light_table`, uo-drawingml
// `light_table`, the same bytes the TS decodes from its base64) and the pattern rows (`uo_slides_pattern_rows`). The three
// interpolations below are MOVED CODE: `lightAt`, `lightFace` and `bevelPhi` of `shared/drawingml/src/light3d.ts` (frozen TS,
// ts-ref-092), copied verbatim with their profile table (24 numbers × 4), because the bevel calls them per pixel of the ring
// and a wasm call per pixel with the rig/material strings would cost more than it saves; they are lookups in the measured
// tables, no layout or model. The Rust port of the same three is `uo_drawingml::light3d` (bit-equal by its own parity test).
//
// Erasable TypeScript only.

import type { LightTables } from './slides-effects.ts';
import type { PatternRowsOf } from './slides-warp.ts';

/** What the module binding gives (`bindSlides` of slides.mjs). */
interface LightSource {
  lightTable(rig: string | undefined, mat: string | undefined): Uint8Array | undefined;
  patternRows(prst: string): number[] | undefined;
}

const PH = [0, 10, 20, 30, 40, 50, 60, 70, 75, 80, 85];
const DIR: Record<string, number> = { t: 0, tl: 45, l: 90, bl: 135, b: 180, br: -135, r: -90, tr: -45 };

/** MOVED CODE (light3d.ts `lightAt`): [D_r, D_g, D_b, S] for the normal at azimuth `thetaDeg`, polar angle `phiDeg`. */
function lightAt(t: Uint8Array, dir: string | undefined, thetaDeg: number, phiDeg: number, out: Float32Array): void {
  const th = ((thetaDeg + (DIR[dir ?? 't'] ?? 0)) % 360 + 360) % 360;
  const ti = th / 15, t0 = Math.floor(ti) % 24, t1 = (t0 + 1) % 24, ft = ti - Math.floor(ti);
  const ph = Math.max(0, Math.min(85, phiDeg));
  let p0 = 0;
  while (p0 < PH.length - 2 && PH[p0 + 1]! <= ph) p0++;
  const fp = Math.max(0, Math.min(1, (ph - PH[p0]!) / (PH[p0 + 1]! - PH[p0]!)));
  for (let c = 0; c < 4; c++) {
    const v = (ti2: number, pi2: number): number => t[(ti2 * PH.length + pi2) * 4 + c]!;
    const a = v(t0, p0) * (1 - fp) + v(t0, p0 + 1) * fp, b = v(t1, p0) * (1 - fp) + v(t1, p0 + 1) * fp;
    const q = a * (1 - ft) + b * ft;
    out[c] = c < 3 ? q * 0.02 : q / 255;
  }
}

/** MOVED CODE (light3d.ts `lightFace`): [D_r, D_g, D_b, S] of the flat face. */
function lightFace(t: Uint8Array, out: Float32Array): void {
  const o = 24 * PH.length * 4;
  for (let c = 0; c < 4; c++) out[c] = c < 3 ? t[o + c]! * 0.02 : t[o + c]! / 255;
}

/** MOVED CODE (light3d.ts `PROFILES`): the measured polar angle of the bevel normal at d = 0.5 … 12 of 12 pt. */
const PROFILES: Record<string, number[]> = {
  relaxedInset: [81, 73, 67.5, 61.5, 54.5, 50, 48, 42.5, 38, 34, 30.5, -40.5, -50, -50, -50, -48.5, -44.5, -40, -36, -28, -20, -14, -7, -1.5],
  softRound: [80, 80, 68, -39, -53, -60.5, -60.5, -57, -52, -50, -49, -45.5, -39.5, -36, -32.5, -30.5, -26.5, -17.5, -18, -15, -10.5, -6.5, -3.5, -0.5],
  convex: [4, 4, 4, 10.5, 16, 20, 23.5, 28.5, 32, 34.5, 37.5, 40, 43.5, 46.5, 49, 50, 50.5, 53.5, 58.5, 62.5, 69, 67, 39.5, 1],
  coolSlant: [73.5, 69.5, 68, 67, 66.5, 66, 63, 51.5, 45, 33.5, 26.5, 11, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

/** MOVED CODE (light3d.ts `bevelPhi`): the polar angle (degrees, negative = inwards) of the bevel normal at the fraction `t`. */
function bevelPhi(prst: string | undefined, t: number, hw: number): number {
  const u = Math.max(1e-3, Math.min(1, t));
  const tab = prst ? PROFILES[prst] : undefined;
  let tan: number;
  if (tab) {
    const p = Math.max(0, Math.min(tab.length - 1, u * 24 - 0.5)), i = Math.floor(p), f = p - i;
    const deg = tab[i]! * (1 - f) + tab[Math.min(tab.length - 1, i + 1)]! * f;
    tan = Math.tan((deg * Math.PI) / 180);
  } else if (prst === 'angle') tan = 1;
  else { const s = 1 - u; tan = s / Math.sqrt(Math.max(1e-6, 1 - s * s)); }
  return (Math.atan(tan * hw) * 180) / Math.PI;
}

const lights = new WeakMap<LightSource, LightTables>();
const patterns = new WeakMap<LightSource, PatternRowsOf>();

/** The painter's light tables over a module binding (the tables cached per rig and material). */
export function wasmLight(src: LightSource): LightTables {
  let l = lights.get(src);
  if (!l) {
    const cache = new Map<string, Uint8Array | undefined>();
    l = {
      lightTable(rig, mat) {
        const key = `${rig ?? ''}|${mat ?? ''}`;
        if (!cache.has(key)) cache.set(key, src.lightTable(rig, mat));
        return cache.get(key);
      },
      lightAt,
      lightFace,
      bevelPhi,
    };
    lights.set(src, l);
  }
  return l;
}

/** The painter's pattern rows over a module binding (cached per preset). */
export function patternRowsOf(src: LightSource): PatternRowsOf {
  let p = patterns.get(src);
  if (!p) {
    const cache = new Map<string, number[] | undefined>();
    p = (prst) => {
      if (!cache.has(prst)) cache.set(prst, src.patternRows(prst));
      return cache.get(prst);
    };
    patterns.set(src, p);
  }
  return p;
}
