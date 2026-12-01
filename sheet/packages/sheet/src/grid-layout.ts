/**
 * Funções PURAS de layout do grid (sem DOM/canvas), extraídas do webcomponent
 * para permitir teste unitário: hit-test px→célula com panes congelados, a
 * zona de agarre do redimensionamento e o índice espacial das mesclas. As
 * bordas (`edges`) são as do motor (`recalcGrid`).
 *
 * Convenção de geometria (a mesma do <universal-sheet>):
 *   - `edges[i]` = borda esquerda/superior ACUMULADA da coluna/linha i+1
 *     (edges[0]=0; edges[n]=total). Comprimento = maxIndex+2.
 *   - Coordenadas "de conteúdo": px já sem o cabeçalho (0 = primeira célula).
 *   - Com panes: as primeiras `frozenCount` colunas/linhas ficam fixas na tela
 *     (não recebem scroll); o restante desloca por `scroll`, recortado a
 *     partir de `edges[frozenCount]`.
 */

/** Busca binária: maior índice i tal que arr[i] <= x. */
export function bisectLE(arr: ArrayLike<number>, x: number): number {
  let lo = 0, hi = arr.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((arr[mid] ?? 0) <= x) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/** Extensão (px) da região congelada = borda direita/inferior do último congelado. */
export function frozenExtent(edges: ArrayLike<number>, frozenCount: number): number {
  return frozenCount > 0 ? (edges[frozenCount] ?? 0) : 0;
}

/**
 * Hit-test 1D com panes: converte uma coordenada de conteúdo (px na tela, sem
 * cabeçalho) no índice 1-based da coluna/linha, considerando que a região
 * congelada não sofre scroll. Null quando fora de [1..maxIndex].
 */
export function pxToIndex(
  edges: ArrayLike<number>, contentPx: number,
  frozenCount: number, scroll: number, maxIndex: number,
): number | null {
  if (contentPx < 0) return null;
  const fpx = frozenExtent(edges, frozenCount);
  // dentro da faixa congelada → coordenada absoluta direta (sem scroll)
  const x = contentPx < fpx ? contentPx : contentPx + scroll;
  const idx = bisectLE(edges, x) + 1;
  if (idx < 1 || idx > maxIndex) return null;
  return idx;
}

/**
 * Posição na tela (coords de conteúdo) da borda esquerda/superior do índice
 * 1-based, considerando panes: congelados são fixos; o resto desloca.
 */
export function indexScreenPos(
  edges: ArrayLike<number>, index: number,
  frozenCount: number, scroll: number,
): number {
  const pos = edges[index - 1] ?? 0;
  return index <= frozenCount ? pos : pos - scroll;
}

/**
 * Índice 1-based cuja borda FINAL (direita/inferior) está a ≤ `tol` px da
 * coordenada de conteúdo — zona de agarre do redimensionamento no cabeçalho.
 * Com bordas coincidentes (colunas ocultas, largura 0) devolve o índice mais
 * alto, como o app de referência. Null fora da zona.
 */
export function boundaryAt(
  edges: ArrayLike<number>, contentPx: number,
  frozenCount: number, scroll: number, maxIndex: number, tol = 3,
): number | null {
  if (contentPx < 0) return null;
  const fpx = frozenExtent(edges, frozenCount);
  // preferência: borda na faixa congelada (coords absolutas, sem scroll) —
  // na linha do freeze, o Excel agarra a coluna/linha CONGELADA
  if (frozenCount > 0 && contentPx <= fpx + tol) {
    const k = bisectLE(edges, contentPx + tol);
    if (k >= 1 && k <= Math.min(frozenCount, maxIndex) && Math.abs((edges[k] ?? 0) - contentPx) <= tol) return k;
  }
  if (contentPx >= fpx || frozenCount === 0) {
    const x = contentPx + scroll;
    const k = bisectLE(edges, x + tol); // último índice com borda ≤ x+tol
    if (k >= 1 && k <= maxIndex && k > frozenCount && Math.abs((edges[k] ?? 0) - x) <= tol) return k;
  }
  return null;
}

export interface MergeRect { c1: number; r1: number; c2: number; r2: number }

/**
 * Índice espacial das mesclas: blocos de 64×64 células → mesclas que os tocam
 * (mescla enorme vai para uma lista "grande", sempre consultada). A busca era
 * linear por célula pintada — 50 mil mesclas travavam a pintura.
 */
export class MergeIndex {
  private blocks = new Map<number, MergeRect[]>();
  private big: MergeRect[] = [];
  constructor(rects: MergeRect[]) {
    for (const m of rects) {
      const bc1 = (m.c1 - 1) >> 6, bc2 = (m.c2 - 1) >> 6, br1 = (m.r1 - 1) >> 6, br2 = (m.r2 - 1) >> 6;
      if ((bc2 - bc1 + 1) * (br2 - br1 + 1) > 256) { this.big.push(m); continue; }
      for (let br = br1; br <= br2; br++) {
        for (let bc = bc1; bc <= bc2; bc++) {
          const k = br * 1024 + bc;
          const list = this.blocks.get(k);
          if (list) list.push(m); else this.blocks.set(k, [m]);
        }
      }
    }
  }
  /** Mescla que contém a célula (col,row), se houver. */
  at(col: number, row: number): MergeRect | undefined {
    const list = this.blocks.get(((row - 1) >> 6) * 1024 + ((col - 1) >> 6));
    if (list) for (const m of list) if (col >= m.c1 && col <= m.c2 && row >= m.r1 && row <= m.r2) return m;
    for (const m of this.big) if (col >= m.c1 && col <= m.c2 && row >= m.r1 && row <= m.r2) return m;
    return undefined;
  }
}
