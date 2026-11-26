// MOVED CODE (Slides P5, record core/docs/modules/uo-bindings.md "Slides without the TS model (as built)"): `mediaFadeAlpha` and
// `gifFrameAt` of `slides/packages/slides-core/src/media.ts` (frozen TS ts-ref-092, identical in this repo), copied verbatim so
// the viewer's media player — on both engines — imports no slides-core engine module for them. Pure arithmetic over the
// player's own clock (the media STATE of a frame comes from the Rust read model, `SlidesDocument.mediaStates`, on the Rust path).

/**
 * Opacidade do vídeo com esmaecer (`p14:fade`) — o vídeo surge/some SOBRE a
 * capa: `playedMs` = quanto já tocou, `lenMs` = duração tocada (com corte).
 * Medido: depois do esmaecer de saída fica a capa.
 */
export function mediaFadeAlpha(fade: { inMs: number; outMs: number } | undefined, playedMs: number, lenMs: number | undefined): number {
  if (!fade) return 1;
  let a = 1;
  if (fade.inMs > 0) a = Math.min(a, Math.max(0, playedMs / fade.inMs));
  if (fade.outMs > 0 && lenMs !== undefined && Number.isFinite(lenMs)) a = Math.min(a, Math.max(0, (lenMs - playedMs) / fade.outMs));
  return a;
}

/**
 * Quadro de um GIF animado após `elapsedMs`. `delaysMs` = atraso de cada
 * quadro (≤ 10 ms vale 100 ms, como nos navegadores e no app); `repeat` =
 * repetições ALÉM da 1ª passada (Infinity = sempre). Depois da última, fica
 * no último quadro.
 */
export function gifFrameAt(delaysMs: readonly number[], elapsedMs: number, repeat = Infinity): number {
  const n = delaysMs.length;
  if (n <= 1 || !(elapsedMs > 0)) return 0;
  const d = delaysMs.map((x) => (x > 10 ? x : 100));
  const total = d.reduce((a, b) => a + b, 0);
  const round = Math.floor(elapsedMs / total);
  if (round > repeat) return n - 1;
  let t = elapsedMs - round * total;
  for (let i = 0; i < n; i++) {
    if (t < d[i]!) return i;
    t -= d[i]!;
  }
  return n - 1;
}
