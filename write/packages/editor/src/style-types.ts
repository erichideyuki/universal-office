// The types of the styles gallery and pane (StyleInfo, StyleLook, StyleFilter, StyleKind): moved out of styles.ts (wave B,
// W3; record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as built)") so the editor's Rust path
// types its answers without the TS engine's style module. styles.ts re-exports them. Imports nothing.
export type StyleKind = 'paragraph' | 'character' | 'linked';
/** Filtros do painel (como as opções do painel de estilos). */
export type StyleFilter = 'gallery' | 'recommended' | 'inUse' | 'document' | 'all';

/** Um estilo como a interface o mostra. */
export interface StyleInfo {
  /** styleId (latente: o id que ele terá ao ser usado) */
  id: string;
  /** nome na língua da interface (built-in traduzido; personalizado como gravado) */
  name: string;
  /** w:name gravado */
  rawName: string;
  kind: StyleKind;
  builtIn: boolean;
  /** já definido no styles.xml (false = latente) */
  defined: boolean;
  /** na galeria de estilos (w:qFormat) */
  quick: boolean;
  /** oculto (w:semiHidden / w:hidden) */
  hidden: boolean;
  priority: number;
  inUse: boolean;
  isDefault: boolean;
  basedOn?: string;
  next?: string;
  /** par de caractere de um vinculado */
  link?: string;
  autoUpdate: boolean;
}

/** Formatação efetiva de um estilo (cascata docDefaults → basedOn → estilo). */
export interface StyleLook {
  fontFamily: string;
  sizePt: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  allCaps: boolean;
  smallCaps: boolean;
  /** RRGGBB; undefined = automática */
  color?: string;
  charSpacingTwips: number;
  alignment: 'left' | 'center' | 'right' | 'both';
  spaceBeforeTwips: number;
  spaceAfterTwips: number;
  /** entrelinhas "múltiplos" (240 = simples); undefined = exata/pelo menos */
  lineTwentieths?: number;
  indentLeftTwips: number;
  indentRightTwips: number;
  /** >0 primeira linha, <0 deslocamento */
  indentFirstLineTwips: number;
  shadingHex?: string;
  borderTop?: string;
  borderBottom?: string;
}
