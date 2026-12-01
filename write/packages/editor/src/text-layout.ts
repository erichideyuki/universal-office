

// ───────────────────────── números de linha ─────────────────────────

export type { LineNumberMode } from './shell-rules.js';


export type { LineNumberingInfo } from './shell-rules.js';

/** Diálogo Números de Linha (Configurar Página › Layout). */
export interface LineNumberingOptions {
  /** "Adicionar numeração de linha" */
  on: boolean;
  startAt: number;
  countBy: number;
  /** twips; 0 = Automático */
  distanceTwips: number;
  restart: 'page' | 'section' | 'continuous';
}

/** Limites das caixas do diálogo (os que o Word aceita — oráculo limits). */
export const LINE_NUMBER_LIMITS = { startAt: [1, 32767], countBy: [1, 100], distanceTwips: [0, 31680] } as const;



export { lineNumberingOn } from './shell-rules.js';

export { lineNumberingInfo } from './shell-rules.js';







// ─────────────────── quebras de linha e de página (parágrafo) ───────────────────

/** Ajuste rígido da caixa de texto (w:textboxTightWrap). */
export type TightWrap = 'none' | 'allLines' | 'firstAndLastLine' | 'firstLineOnly' | 'lastLineOnly';

/** Aba Quebras de linha e de página do diálogo Parágrafo: valores EFETIVOS (estilo
 *  incluído); null = os parágrafos selecionados diferem. */
export interface ParagraphFlow {
  /** Controle de linhas órfãs/viúvas */
  widowControl: boolean | null;
  /** Manter com o próximo */
  keepNext: boolean | null;
  /** Manter linhas juntas */
  keepLines: boolean | null;
  /** Quebrar página antes */
  pageBreakBefore: boolean | null;
  /** Suprimir números de linha */
  suppressLineNumbers: boolean | null;
  /** Não hifenizar */
  suppressAutoHyphens: boolean | null;
  textboxTightWrap: TightWrap | null;
}








// ───────────────────── Recuar / Espaçamento (caixas numéricas) ─────────────────────

/** Caixas Recuar e Espaçamento do grupo Parágrafo (twips; 'auto' = Automático; null =
 *  os parágrafos selecionados diferem). */
export interface ParagraphLayoutInfo {
  left: number | null;
  right: number | null;
  before: number | 'auto' | null;
  after: number | 'auto' | null;
}

/** Limites das caixas (os do Word: 1584 pt = 31680 tw; recuo também negativo). */
export const PARAGRAPH_LAYOUT_LIMITS = { indent: [-31680, 31680], spacing: [0, 31680] } as const;





// ───────────────────────── hifenização ─────────────────────────

/** Opções de Hifenização (as do documento). */
export interface HyphenationInfo {
  /** Hifenizar documento automaticamente (w:autoHyphenation) */
  auto: boolean;
  /** Hifenizar palavras em MAIÚSCULAS (falso = w:doNotHyphenateCaps) */
  caps: boolean;
  /** Zona de hifenização (twips; sem o elemento, a do Word pt-BR: 425) */
  zoneTwips: number;
  /** Limitar hifens consecutivos a (0 = sem limite) */
  limit: number;
}

/** Limites do diálogo (os que o Word aceita — oráculo limits). */
export const HYPHENATION_LIMITS = { limit: [0, 32767], zoneTwips: [1, 31680] } as const;

/** Palavra que a Hifenização Manual propõe. */
export interface ManualHyphenation {
  /** a palavra, sem os hífens opcionais que já tem */
  word: string;
  /** idioma (w:lang) — o título do diálogo */
  lang: string;
  /** onde pode haver hífen: nº de letras antes dele, em ordem */
  points: number[];
  /** o ponto proposto (o da hifenização automática) */
  suggested: number;
  /** o último ponto antes da margem: os de depois não cabem na linha */
  limit: number;
}








