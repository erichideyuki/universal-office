/**
 * Comentários e títulos do documento posicionados nas páginas diagramadas:
 * cada linha do motor (LaidOutLine) aponta o parágrafo (ref) e os caracteres
 * (offsets no texto do parágrafo) — daí saem os retângulos do trecho comentado
 * e a posição de cada título. Coordenadas em twips da página.
 */

export interface Rect { page: number; x: number; y: number; w: number; h: number }

export interface CommentEntry {
  id: number;
  author?: string;
  text: string;
  /** trecho comentado nas páginas (vazio: comentário sem âncora visível) */
  rects: Rect[];
}

export interface HeadingEntry {
  /** nível 1–9 (w:outlineLvl 0–8) */
  level: number;
  text: string;
  page: number;
  y: number;
}

export interface Annotations {
  comments: CommentEntry[];
  headings: HeadingEntry[];
}
