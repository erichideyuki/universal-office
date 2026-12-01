

import type { TabLeaderChoice } from './references.js';

type Labels = { en: string; pt: string; es: string };

// ───────────────────────── galeria ─────────────────────────

export type TocTemplateId = 'auto1' | 'auto2' | 'manual';















// ───────────────────────── formatos ─────────────────────────

/** Formatos do diálogo (TablesOfContents.Format 0–6). */
export type TocFormat = 'template' | 'classic' | 'distinctive' | 'fancy' | 'modern' | 'formal' | 'simple';
export const TOC_FORMATS: readonly { id: TocFormat; label: Labels }[] = [
  { id: 'template', label: { en: 'From template', pt: 'Do modelo', es: 'De plantilla' } },
  { id: 'classic', label: { en: 'Classic', pt: 'Clássico', es: 'Clásico' } },
  { id: 'distinctive', label: { en: 'Distinctive', pt: 'Elegante', es: 'Distintivo' } },
  { id: 'fancy', label: { en: 'Fancy', pt: 'Sofisticado', es: 'Elegante' } },
  { id: 'modern', label: { en: 'Modern', pt: 'Moderno', es: 'Moderno' } },
  { id: 'formal', label: { en: 'Formal', pt: 'Formal', es: 'Formal' } },
  { id: 'simple', label: { en: 'Simple', pt: 'Simples', es: 'Sencillo' } },
];

const sp = (before: number | null, after: number): string => `<w:spacing${before !== null ? ` w:before="${before}"` : ''} w:after="${after}"/>`;
const ind = (left: number): string => (left > 0 ? `<w:ind w:left="${left}"/>` : '');
const sz = (hp: number): string => `<w:sz w:val="${hp}"/><w:szCs w:val="${hp}"/>`;
const B = '<w:b/><w:bCs/>', I = '<w:i/><w:iCs/>';

/**
 * w:pPr/w:rPr (conteúdo) do estilo "toc N" em cada formato, como o Word grava
 * (oráculo toc-format0–6). "Do modelo" = a definição interna (after 100, recuo
 * 220 por nível).
 */
export function tocFormatStyle(f: TocFormat, level: number): { pPr: string; rPr: string } {
  const n = Math.min(9, Math.max(1, level));
  switch (f) {
    case 'classic':
      if (n === 1) return { pPr: sp(360, 0), rPr: `<w:rFonts w:asciiTheme="majorHAnsi" w:hAnsiTheme="majorHAnsi"/>${B}<w:caps/>${sz(24)}` };
      if (n === 2) return { pPr: sp(240, 0), rPr: B + sz(20) };
      return { pPr: sp(null, 0) + ind(220 * (n - 2)), rPr: sz(20) };
    case 'distinctive':
      if (n === 1) return { pPr: sp(120, 0), rPr: B + I + sz(24) };
      if (n === 2) return { pPr: sp(120, 0) + ind(220), rPr: B };
      return { pPr: sp(null, 0) + ind(220 * (n - 1)), rPr: sz(20) };
    case 'fancy':
      if (n === 1) return { pPr: sp(360, 360), rPr: `${B}<w:caps/><w:u w:val="single"/>` };
      if (n === 2) return { pPr: sp(null, 0), rPr: `${B}<w:smallCaps/>` };
      if (n === 3) return { pPr: sp(null, 0), rPr: '<w:smallCaps/>' };
      return { pPr: sp(null, 0), rPr: '' };
    case 'modern': {
      const bdr = '<w:pBdr><w:between w:val="double" w:sz="6" w:space="0" w:color="auto"/></w:pBdr>';
      const jc = '<w:jc w:val="center"/>';
      if (n === 1) return { pPr: bdr + sp(120, 120) + jc, rPr: B + I + sz(24) };
      if (n === 2) return { pPr: bdr + sp(120, 120) + jc, rPr: I + sz(20) };
      return { pPr: bdr + sp(120, 120) + ind(220 * (n - 2)) + jc, rPr: sz(20) };
    }
    case 'formal':
      if (n === 1) return { pPr: sp(120, 120), rPr: `${B}<w:caps/>${sz(20)}` };
      if (n === 2) return { pPr: sp(null, 0) + ind(220), rPr: `<w:smallCaps/>${sz(20)}` };
      if (n === 3) return { pPr: sp(null, 0) + ind(440), rPr: I + sz(20) };
      return { pPr: sp(null, 0) + ind(220 * (n - 1)), rPr: sz(18) };
    case 'simple':
      if (n === 1) return { pPr: sp(240, 120), rPr: B + sz(20) };
      if (n === 2) return { pPr: sp(120, 0) + ind(220), rPr: I + sz(20) };
      return { pPr: sp(null, 0) + ind(220 * (n - 1)), rPr: sz(20) };
    default:
      return { pPr: sp(null, 100) + ind(220 * (n - 1)), rPr: '' };
  }
}

// ───────────────────────── campos TC ─────────────────────────









// ───────────────────────── diálogo ─────────────────────────

/** Opções do diálogo Sumário Personalizado (e da galeria, que usa o padrão). */
export interface TableOfContentsOptions {
  /** Mostrar números de página (senão \n) */
  pageNumbers?: boolean;
  /** Alinhar números de página à direita (senão \p " ") */
  rightAlign?: boolean;
  /** Preenchimento de tabulação */
  leader?: TabLeaderChoice;
  /** Usar hiperlinks em vez de números de página (\h) */
  hyperlinks?: boolean;
  /** Formatos: o que vai para os estilos Sumário 1–9 */
  format?: TocFormat;
  /** Mostrar níveis (1–9) */
  levels?: number;
  /** Opções › Estilos: títulos internos (\o) e os estilos da lista (\t) */
  useStyles?: boolean;
  /** estilos fora dos títulos, com o nível (nome de exibição) */
  styles?: { style: string; level: number }[];
  /** Opções › Níveis de tópicos (\u) */
  outlineLevels?: boolean;
  /** Opções › Campos de entrada de índice (\f) */
  fields?: boolean;
  /** identificador dos campos TC (\f x) */
  fieldId?: string;
}





// ───────────────────────── Adicionar Texto ─────────────────────────


