

/** Uma palavra errada: posição no texto do parágrafo (run.text concatenado). */
export interface Misspelling {
  start: number;
  end: number;
  word: string;
  /** dicionário que a revisou (BCP 47) */
  lang: string;
}

/** O pedaço do motor que o Write usa (o SpellChecker compartilhado). */
export interface SpellEngine {
  /** the engine's state (the SpellChecker has it; F7 says "unavailable" instead of "complete") */
  readonly engineState?: 'idle' | 'starting' | 'ready' | 'unavailable';
  /** another chance for the engine that failed (a user action, as F7) */
  retry?(): void;
  checkText(text: string, lang: string): Promise<{ word: string; start: number; end: number }[]>;
  suggest(word: string, lang: string): Promise<string[]>;
  add(word: string): Promise<void>;
  ignore(word: string): void;
  resolve(lang: string): { id: string; exact: boolean } | undefined;
  onChange(cb: () => void): () => void;
  dispose(): void;
}

/** Idioma padrão quando nem run, estilos ou padrões do documento dizem (o alvo de fidelidade). */
export const DEFAULT_SPELL_LANG = 'pt-BR';

/** Trecho revisável de um parágrafo: mesmo idioma, sem campos/objetos/noProof
 *  (esses caracteres viram espaço — as posições continuam as do parágrafo). */
export interface SpellSpan { lang: string; text: string }













/** Erro que contém (ou toca) a posição. */
export function misspellingAt(list: readonly Misspelling[] | undefined, offset: number): Misspelling | undefined {
  return list?.find((m) => offset >= m.start && offset <= m.end);
}

/** Onda do sublinhado de erro (twips): de x1 a x2 sobre a linha de base. */
export function wavePath(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, amp = 18, period = 60): void {
  ctx.beginPath();
  ctx.moveTo(x1, y);
  let up = true;
  for (let x = x1; x < x2; x += period / 2) {
    const nx = Math.min(x2, x + period / 2);
    ctx.quadraticCurveTo((x + nx) / 2, y + (up ? -amp : amp), nx, y);
    up = !up;
  }
}
