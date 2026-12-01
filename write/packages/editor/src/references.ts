// Regras puras da frente LINKS E REFERÊNCIAS (indicadores, referência cruzada,
// legendas, índice de ilustrações/sumário), sem DOM: o <universal-write> as usa e
// os testes as exercitam direto. Fatos do Word medidos em write/tools/refs-lab
// (memória word-refs-oracle-facts).
import type { TabLeader } from './write-types.js';

// ───────────────────────── indicadores ─────────────────────────



export { validBookmarkName } from './shell-rules.js';





















// ───────────────────────── referência cruzada ─────────────────────────

export type CrossRefType = 'numbered' | 'heading' | 'bookmark' | 'footnote' | 'endnote' | 'caption';

/**
 * O que a referência insere (as opções de "Inserir referência para" do Word):
 * text = texto do parágrafo/título/indicador; page = número da página;
 * number / numberNoContext / numberFullContext = número do parágrafo (\r, \n, \w);
 * position = "acima"/"abaixo"; noteNumber / noteNumberFormatted = número da nota
 * (\f = com o estilo da referência); captionEntire / captionLabel / captionText.
 */
export type CrossRefKind = 'text' | 'page' | 'number' | 'numberNoContext' | 'numberFullContext' | 'position'
  | 'noteNumber' | 'noteNumberFormatted' | 'captionEntire' | 'captionLabel' | 'captionText';









// ───────────────────────── legendas ─────────────────────────

/** Formato do número da legenda (o \* do SEQ — oráculo cap-fmt*). */
export type CaptionFormat = 'ARABIC' | 'ALPHABETIC' | 'alphabetic' | 'ROMAN' | 'roman';

/** Separador entre o capítulo e o número (oráculo cap-chap-sep*). */
export type ChapterSeparator = 'hyphen' | 'period' | 'colon' | 'emDash' | 'enDash';



export interface CaptionNumbering {
  format: CaptionFormat;
  /** número do capítulo: o nível do título (Título 1–9) e o separador */
  chapter?: { level: number; separator: ChapterSeparator };
}







// ───────────────────────── índice de ilustrações / sumário ─────────────────────────
















/** Formatos do diálogo Índice de Ilustrações: o que cada um põe no estilo
 *  "table of figures" (oráculo tof-format*). */
const TOF_FORMATS: Record<'template' | 'classic' | 'distinctive' | 'centered' | 'formal' | 'simple', { pPr: string; rPr: string }> = {
  template: { pPr: '<w:spacing w:after="0"/>', rPr: '' },
  classic: { pPr: '<w:spacing w:after="0"/><w:ind w:left="440" w:hanging="440"/>', rPr: '<w:caps/><w:sz w:val="20"/><w:szCs w:val="20"/>' },
  distinctive: { pPr: '<w:spacing w:after="0"/>', rPr: '<w:i/><w:iCs/><w:sz w:val="20"/><w:szCs w:val="20"/>' },
  centered: { pPr: '<w:spacing w:after="0"/><w:ind w:left="440" w:hanging="440"/><w:jc w:val="center"/>', rPr: '<w:b/><w:bCs/><w:i/><w:iCs/><w:sz w:val="20"/><w:szCs w:val="20"/>' },
  formal: { pPr: '<w:spacing w:after="0"/><w:ind w:left="440" w:hanging="440"/>', rPr: '<w:smallCaps/><w:sz w:val="20"/><w:szCs w:val="20"/>' },
  simple: { pPr: '<w:spacing w:after="0"/><w:ind w:left="440" w:hanging="440"/>', rPr: '<w:b/><w:bCs/><w:sz w:val="20"/><w:szCs w:val="20"/>' },
};

// ───────────────────────── tipos da API do editor ─────────────────────────

/** Indicador na lista do diálogo. */
export interface BookmarkInfo {
  name: string;
  /** oculto (_Ref, _Toc…) */
  hidden: boolean;
  /** texto do trecho (vazio no de ponto) */
  text: string;
}

/** Item do diálogo Referência Cruzada ("p:<parágrafo>", nome do indicador, "n:<nota>"). */
export interface CrossRefItem { id: string; text: string }

export interface CrossRefOptions {
  type: CrossRefType;
  /** rótulo da legenda (type 'caption') */
  label?: string;
  /** id do item (getCrossReferenceItems) */
  item: string;
  kind: CrossRefKind;
  /** Inserir como hiperlink (\h) — padrão sim */
  hyperlink?: boolean;
  /** Incluir acima/abaixo: REF \p depois do campo */
  position?: boolean;
  /** Separar números com (\d, só no contexto completo) */
  separator?: string;
}

/** Legendas: rótulos criados, numeração por rótulo e AutoLegenda. */
export interface CaptionSettings {
  labels: string[];
  numbering: Record<string, CaptionNumbering>;
  auto?: { table?: { label: string; position: 'above' | 'below' } };
}

export interface CaptionLabelInfo {
  name: string;
  builtIn: boolean;
  /** posição padrão (Figura abaixo, Tabela e Equação acima) */
  position: 'above' | 'below';
}

export interface CaptionOptions {
  label: string;
  /** texto depois do número (": Vendas", " - Gráfico") */
  title?: string;
  /** com imagem ou tabela selecionada */
  position?: 'above' | 'below';
  /** Excluir rótulo da legenda */
  excludeLabel?: boolean;
  /** numeração (padrão: a do rótulo) */
  numbering?: CaptionNumbering;
}

export type TofFormat = keyof typeof TOF_FORMATS;

export interface TableOfFiguresOptions {
  /** Nome da legenda (rótulo) */
  label: string;
  /** Incluir rótulo e número (senão \a) */
  includeLabel?: boolean;
  /** Mostrar números de página (senão \n) */
  pageNumbers?: boolean;
  /** Alinhar números de página à direita (senão \p " ") */
  rightAlign?: boolean;
  /** Preenchimento de tabulação */
  leader?: TabLeader | 'none';
  /** Usar hiperlinks em vez de números de página (\h \z) */
  hyperlinks?: boolean;
  /** Formatos (o estilo Índice de ilustrações) */
  format?: TofFormat;
}

export interface LinkInfo { address?: string; anchor?: string; tip?: string; text: string }

export interface HyperlinkOptions {
  /** endereço (https:, arquivo, mailto:) */
  address?: string;
  /** destino no documento: nome do indicador, "_top" (início) ou "p:<parágrafo>" (título) */
  anchor?: string;
  /** Dica de Tela (w:tooltip) */
  tip?: string;
  /** Texto para exibição */
  text?: string;
}





/** Preenchimento da tabulação dos índices (o do Word ou nenhum). */
export type TabLeaderChoice = TabLeader | 'none';
