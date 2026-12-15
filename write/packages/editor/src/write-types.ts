// The types of the Write components (`@universal-office/write`, `@universal-office/document-viewer`): the public surface of
// <universal-write> and <universal-document-viewer> and the shapes the engine's handlers, the bars and the plugins exchange
// (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"). Owned by the editor package; the viewer imports it.
// COPIED TYPES, verbatim from the frozen TS reference (docx-core's `document.ts`, `inspect.ts`, `section-ops.ts`,
// `style-sheet.ts`, `watermark.ts`, `table-ops.ts`, `picture.ts`, `shape.ts`, `text-effects.ts`; docx-layout's inline renderer
// contract; the editor's old find/notes/navigation/styles modules), so a host's code written against 0.9 keeps compiling; the
// TS engine packages are not imported.

export type { FontVariant } from '@universal-office/font-resolver';
export type { StyleKind, StyleFilter, StyleInfo, StyleLook } from './style-types.js';
export type { TabStopInfo } from './shell-rules.js';
import type { StyleKind } from './style-types.js';

/**
 * Inline content defined by a plugin. In the model it takes a single U+FFFC character; `fallbackText` is the text Word shows
 * inside a `w:sdt` and also the fallback when the plugin is not installed.
 */
export interface CustomInline {
  type: string;
  data: unknown;
  fallbackText: string;
}

/**
 * The options of the PDF methods (`exportPdf`, `downloadPdf`, `print`; gate W5), platform style:
 * - `signal`: aborts the work; the promise rejects with `signal.reason` (an `AbortError` `DOMException` by default, a
 *   `TimeoutError` from `AbortSignal.timeout(ms)`, `x` from `controller.abort(x)`), at once when it is already aborted.
 * - `monitor(m)`: called synchronously, once, with an `EventTarget` that dispatches `progress` events
 *   (`ProgressEvent`: `lengthComputable` true, `loaded` = pages done, `total` = pages).
 */
export interface PdfExportOptions {
  signal?: AbortSignal | null;
  monitor?: ((monitor: EventTarget) => void) | null;
}

/** A link of the document: `address` (external: http, mailto…) or `anchor` (an internal bookmark). */
export interface DocumentLink {
  address?: string;
  anchor?: string;
  /** visible text of the link (neighbouring runs with the same target joined) */
  text: string;
}

/** The kind of a section break. */
export type SectionType = 'nextPage' | 'continuous' | 'evenPage' | 'oddPage' | 'nextColumn';

export interface ColumnSpec {
  count: number;
  /** space between equal columns (twips; default 708) */
  spaceTwips?: number;
  /** own widths (w:equalWidth="0"): width and space after each column */
  widths?: { widthTwips: number; spaceTwips: number }[];
  /** line between columns */
  sep?: boolean;
}

export type ColumnPreset = 'one' | 'two' | 'three' | 'left' | 'right';

/** A change of a style property: a value, null = inherit (removed from the style). */
type Change<T> = T | null | undefined;

export interface StyleFormat {
  fontAscii?: Change<string>;
  szHalfPt?: Change<number>;
  bold?: Change<boolean>;
  italic?: Change<boolean>;
  underline?: Change<boolean>;
  strike?: Change<boolean>;
  allCaps?: Change<boolean>;
  smallCaps?: Change<boolean>;
  color?: Change<string>;
  charSpacingTwips?: Change<number>;
  alignment?: Change<'left' | 'center' | 'right' | 'both'>;
  spaceBeforeTwips?: Change<number>;
  spaceAfterTwips?: Change<number>;
  lineTwentieths?: Change<number>;
  indentLeftTwips?: Change<number>;
  indentRightTwips?: Change<number>;
  /** >0 first line, <0 hanging */
  indentFirstLineTwips?: Change<number>;
}

export type WatermarkLayout = 'diagonal' | 'horizontal';

export interface WatermarkTextSpec {
  kind: 'text';
  text: string;
  font: string;
  /** pt; absent = Auto (font-size:1pt, the box gives the size) */
  sizePt?: number;
  /** RRGGBB */
  color: string;
  semitransparent: boolean;
  layout: WatermarkLayout;
  /** language of the text (the dialog's w:lang), BCP 47 */
  lang?: string;
}

export interface WatermarkPictureSpec {
  kind: 'picture';
  data: Uint8Array;
  ext: string;
  /** file name (o:title) */
  title: string;
  /** scale in %; absent = Auto (the width of the text area) */
  scale?: number;
  washout: boolean;
}

export type WatermarkSpec = WatermarkTextSpec | WatermarkPictureSpec;

/** A watermark read from a header (what the dialog shows as the current state). */
export type WatermarkInfo =
  | (Omit<WatermarkTextSpec, 'kind'> & { kind: 'text'; widthPt: number; heightPt: number })
  | { kind: 'picture'; rid: string; title: string; washout: boolean; widthPt: number; heightPt: number };

export type BorderKind =
  | 'bottom' | 'top' | 'left' | 'right' | 'none' | 'all' | 'outside' | 'inside' | 'insideH' | 'insideV' | 'tl2br' | 'tr2bl';

export interface BorderSpec {
  /** w:val (single, double, dashed, dotted, thick, nil, none…). */
  val: string;
  /** oitavos de ponto. */
  sz?: number;
  /** pontos. */
  space?: number;
  color?: string;
  themeColor?: string;
  themeTint?: string;
  themeShade?: string;
  shadow?: boolean;
  frame?: boolean;
}

export interface CellRect { r1: number; c1: number; r2: number; c2: number }

/** w:chapSep — separador entre o número do capítulo e o da página. */
export type ChapterSeparator = 'hyphen' | 'period' | 'colon' | 'emDash' | 'enDash';

export interface DmlColor {
  kind: 'srgbClr' | 'schemeClr' | 'prstClr' | 'sysClr';
  val: string;
  /** sysClr: última cor */
  lastClr?: string;
  /** modificadores na ordem do arquivo (alpha incluso): [nome sem prefixo, val] */
  mods?: [string, number][];
}

/**
 * Operações de edição sobre o DocumentModel, espelhando o comportamento
 * observado do app de referência (FINDINGS.md):
 *  - formatação parcial divide runs no limite exato;
 *  - Enter divide o parágrafo; Backspace na fronteira funde (o parágrafo
 *    resultante herda as props do SEGUNDO — identidade na marca ¶ final);
 *  - runs adjacentes com props idênticas são normalizados (como o app de
 *    referência faz ao salvar).
 */
export interface DocPosition {
  para: number;
  /** offset em caracteres no texto concatenado do parágrafo. */
  offset: number;
}

export interface DocRange {
  start: DocPosition;
  end: DocPosition;
}

/** Cor DrawingML do w14: RGB ou do tema, com os modificadores na ordem gravada
 *  (alpha, lumMod, lumOff, tint, shade, satMod… em milésimos de %). */
export interface FxColor {
  rgb?: string;
  scheme?: string;
  mods?: [string, number][];
}

export type FxFill =
  | { type: 'none' }
  | { type: 'solid'; color: FxColor }
  | {
    type: 'grad';
    stops: FxGradStop[];
    /** linear: ângulo em 60000 avos de grau; scaled */
    lin?: { ang: number; scaled: boolean };
    /** radial/retangular/forma (w14:path) com o retângulo de preenchimento (em 1000 avos de %) */
    path?: { kind: 'circle' | 'rect' | 'shape'; l: number; t: number; r: number; b: number };
  };

export interface FxGlow {
  /** raio em EMU */
  rad: number;
  color: FxColor;
}

export interface FxOutline {
  /** largura em EMU */
  w?: number;
  cap?: 'rnd' | 'sq' | 'flat';
  cmpd?: 'sng' | 'dbl' | 'thickThin' | 'thinThick' | 'tri';
  algn?: 'ctr' | 'in';
  fill?: FxFill;
  /** w14:prstDash (solid, dash, sysDot…) */
  dash?: string;
  join?: 'round' | 'bevel' | 'miter';
  miterLim?: number;
}

export interface FxReflection {
  blurRad: number;
  /** alfas e posições em 1000 avos de % */
  stA: number; stPos: number; endA: number; endPos: number;
  dist: number; dir: number; fadeDir: number;
  sx: number; sy: number; kx: number; ky: number;
  algn: string;
}

export interface FxShadow {
  /** EMU */
  blurRad: number;
  dist: number;
  /** 60000 avos de grau, horário a partir do leste */
  dir: number;
  /** escalas e inclinações (1000 avos de %, 60000 avos de grau) */
  sx: number; sy: number; kx: number; ky: number;
  algn: string;
  color: FxColor;
}

export interface InlineDrawContext<T = unknown> extends InlineMeasureContext<T> {
  ctx: CanvasRenderingContext2D;
  xTwips: number;
  yTwips: number;
  baselineTwips: number;
  widthTwips: number;
  heightTwips: number;
  scale: number;
  dark: boolean;
  color: string;
}

/**
 * Desenho de inlines de plugin (CustomInline, gravados como w:sdt) — o MESMO
 * contrato no editor (<universal-write>) e no viewer
 * (<universal-document-viewer>): o motor diagrama o texto de reserva e o
 * renderer desenha por cima, na caixa dele.
 */
export interface InlineMeasureContext<T = unknown> {
  data: T;
  fallbackText: string;
  props: RunProps;
  sizePt: number;
  measureText(text: string): number;
}

export interface InlineRenderer<T = unknown> {
  type: string;
  toText?(data: T): string;
  measure?(context: InlineMeasureContext<T>): { widthTwips: number; heightTwips?: number };
  draw?(context: InlineDrawContext<T>): void;
}

export type NoteKind = 'footnote' | 'endnote';

export interface OpenTypeProps {
  /** w14:ligatures: none, standard, contextual, historical, discretional, combinações ou all */
  ligatures?: string;
  numForm?: 'default' | 'lining' | 'oldStyle';
  numSpacing?: 'default' | 'proportional' | 'tabular';
  /** conjuntos estilísticos ligados (1–20) */
  stylisticSets?: number[];
  cntxtAlts?: boolean;
}

/** w:pgBorders — bordas de página da seção (Bordas e Sombreamento › Borda da Página). */
export interface PageBorders {
  /** medir a partir da borda da página ("page", o que o Word grava) ou do texto (ausente = text) */
  offsetFrom?: 'page' | 'text';
  /** em que páginas da seção (ausente = todas) */
  display?: 'allPages' | 'firstPage' | 'notFirstPage';
  /** atrás do texto ("back"); ausente = na frente */
  zOrder?: 'front' | 'back';
  top?: BorderSpec;
  left?: BorderSpec;
  bottom?: BorderSpec;
  right?: BorderSpec;
}

/** Efeito de preenchimento (v:fill do v:background). */
export interface PageFill {
  type: 'gradient' | 'gradientRadial' | 'pattern' | 'frame' | 'tile';
  /** cor 1 (fillcolor do v:background), RRGGBB */
  color?: string;
  /** cor 2 crua do VML ("blue", "#0080ff", "fill darken(128)"…) */
  color2?: string;
  /** graus do VML (0 = horizontal; −90 vertical; −135/−45 diagonais) */
  angle?: number;
  /** foco em % (100, 50, 0, −50) */
  focus?: number;
  /** foco do radial: (x, y) em 0..1 */
  focusPosition?: [number, number];
  /** radial "do canto" (o:fill type="gradientCenter") */
  gradientCenter?: boolean;
  /** paradas (gradiente predefinido: colors="0 #000082;19661f #66008f…"), pos 0..1 */
  colors?: { pos: number; color: string }[];
  /** "linear sigma" (1 cor), "none" (predefinido)… */
  method?: string;
  /** o:title (nome do padrão ou do arquivo da imagem) */
  title?: string;
  /** imagem (padrão: GIF 8×8; imagem/textura: o arquivo) */
  image?: { data: Uint8Array; ext: string };
  /** o:targetscreensize="1024,768" presente */
  targetScreen?: boolean;
}

export interface ParaProps {
  alignment?: 'left' | 'center' | 'right' | 'both';
  styleId?: string;
  numbering?: NumberingProps;
  /** w:ind w:left, twips. */
  indentLeftTwips?: number;
  /** w:ind w:right, twips. */
  indentRightTwips?: number;
  /** w:ind w:firstLine (>0) ou w:hanging (<0), twips. */
  indentFirstLineTwips?: number;
  /** w:spacing w:line com lineRule auto (240=single, 360=1.5, 480=duplo). */
  lineTwentieths?: number;
  /** w:spacing w:after, twips. */
  spaceAfterTwips?: number;
  /** w:spacing w:before, twips. */
  spaceBeforeTwips?: number;
  /** w:spacing w:beforeAutospacing — espaçamento antes "Automático" (false = w:beforeAutospacing="0"). */
  spaceBeforeAuto?: boolean;
  /** w:spacing w:afterAutospacing — espaçamento depois "Automático". */
  spaceAfterAuto?: boolean;
  /** Instrução de campo TOC (parágrafo é o sumário a gerar/atualizar). */
  tocInstr?: string;
  /** Entrada de sumário gerada por nós (substituída ao atualizar). */
  tocEntry?: boolean;
  /** w:tabs (tab stops do parágrafo), na ordem gravada — inclusive os `clear`,
   *  que tiram uma tabulação herdada do estilo/numeração. */
  tabStops?: ParaTabStop[];
  /** w:shd w:fill (hex RRGGBB). */
  shadingHex?: string;
  /** w:pBdr caixa simples nas 4 bordas (legado da toolbar; borders tem prioridade). */
  boxBorder?: boolean;
  /** w:pBdr por lado, com estilo/espessura/cor/afastamento. */
  borders?: ParagraphBorders;
  /** w:pageBreakBefore (false = desligado contra o herdado: w:val="0"). */
  pageBreakBefore?: boolean;
  /** w:keepNext (manter com o próximo — legenda acima/abaixo do objeto; false =
   *  w:val="0" contra o estilo, como o Word grava — oráculo textlayout-lab pf-heading-off). */
  keepNext?: boolean;
  /** w:outlineLvl direto (0–8 = Nível 1–9; 9 = corpo do texto) — Adicionar Texto. */
  outlineLvl?: number;
  /** w:keepLines (manter linhas juntas; false = w:val="0"). */
  keepLines?: boolean;
  /** w:widowControl (controle de linhas órfãs/viúvas). LIGADO quando ausente em toda
   *  a herança: desligar grava w:val="0" (oráculo pf-widow-off). */
  widowControl?: boolean;
  /** w:suppressLineNumbers (suprimir números de linha; false = w:val="0"). */
  suppressLineNumbers?: boolean;
  /** w:suppressAutoHyphens (não hifenizar; false = w:val="0"). */
  suppressAutoHyphens?: boolean;
  /** w:textboxTightWrap (ajuste rígido da caixa de texto; ausente = nenhum). */
  textboxTightWrap?: 'none' | 'allLines' | 'firstAndLastLine' | 'firstLineOnly' | 'lastLineOnly';
  /** w:framePr w:dropCap — letra capitular sobreposta ao parágrafo seguinte. */
  dropCap?: boolean;
  /** Id da fonte XML original do parágrafo (source.ts) — salvamento sem perdas. */
  src?: number;
  /** Controle de conteúdo de BLOCO que contém o parágrafo (só no modelo do editor). */
  blockSdt?: BlockSdt;
  /** Parágrafo NOVO com a formatação copiada de um lido (célula de linha/coluna
   *  inserida, como o Word faz): o w:pPr sai do cru dele com as diferenças —
   *  sem os runs nem os marcadores dele. */
  fmtSrc?: number;
  /** Marca de parágrafo (¶) inserida em revisão (w:pPr/w:rPr/w:ins ou w:moveTo). */
  markIns?: RevisionInfo;
  /** Marca de parágrafo excluída em revisão (w:pPr/w:rPr/w:del ou w:moveFrom): na
   *  visão final o parágrafo se junta ao seguinte. */
  markDel?: RevisionInfo;
  /** Formatação de parágrafo controlada (w:pPrChange). */
  pfmt?: ParaFormatChange;
  /** Quebra de seção: este parágrafo encerra uma seção (w:pPr/w:sectPr).
   *  Preserva geometria/orientação e refs de header/footer da seção. */
  sectionBreak?: {
    sectPr: SectPr;
    headerRefs: { kind: 'header'; type: string; rid: string }[];
    footerRefs: { kind: 'footer'; type: string; rid: string }[];
    /** quebra NOVA (do editor): o w:sectPr cru da seção de onde ela foi copiada —
     *  o que o modelo não representa (grade, bordas de página, numeração de
     *  linhas…) vai junto, como no Word (salvamento sem perdas) */
    raw?: string;
    /** chave da seção no editor (props do sectPr que o modelo não representa) — não vai para o XML */
    id?: number;
  };
}

/** Ajustes da imagem gravados no a:blip. */
export interface PicBlipFx {
  /** opacidade (a:alphaModFix amt, 0..100000) */
  alphaModFix?: number;
  lum?: { bright?: number; contrast?: number };
  grayscl?: boolean;
  biLevel?: number;
  duotone?: [DmlColor, DmlColor];
  clrChange?: { from: DmlColor; to: DmlColor; useA?: boolean };
  /** Office 2010 (a14:imgProps): a imagem do a:blip JÁ vem processada; o original
   *  fica na camada (r:embed da a14:imgLayer, HD Photo). */
  a14?: {
    layerRid?: string;
    saturation?: number;
    colorTemp?: number;
    sharpen?: number;
    bright?: number;
    contrast?: number;
    /** efeitos artísticos / remoção de fundo (preservados crus) */
    otherRaw?: string[];
  };
}

export interface PicLine {
  /** espessura em EMU (ausente = 9525, a padrão do DrawingML) */
  w?: number;
  cap?: 'rnd' | 'sq' | 'flat';
  cmpd?: 'sng' | 'dbl' | 'thickThin' | 'thinThick' | 'tri';
  algn?: 'ctr' | 'in';
  /** preenchimento: cor, null = a:noFill; undefined = sem preenchimento declarado */
  fill?: DmlColor | null;
  /** gradiente/padrão do contorno: XML cru preservado */
  fillRaw?: string;
  dash?: string;
  join?: 'round' | 'bevel' | 'miter';
  miterLim?: number;
  /** a:headEnd/a:tailEnd e extLst crus (preservados) */
  tailRaw?: string;
}

export interface PicReflection {
  blurRad?: number; stA?: number; stPos?: number; endA?: number; endPos?: number;
  dist?: number; dir?: number; fadeDir?: number;
  sx?: number; sy?: number; kx?: number; ky?: number;
  algn?: string; rotWithShape?: boolean;
}

export interface PicShadow {
  kind: 'outer' | 'inner' | 'prst';
  blurRad?: number;
  dist?: number;
  /** direção em 60000 avos de grau */
  dir?: number;
  sx?: number; sy?: number; kx?: number; ky?: number;
  algn?: string;
  rotWithShape?: boolean;
  /** prstShdw: shdw1…shdw20 */
  prst?: string;
  color: DmlColor;
}

export type PicWrapKind = 'inline' | 'square' | 'tight' | 'through' | 'topAndBottom' | 'behind' | 'front';

/** Formatação completa de uma imagem num w:drawing (EMU, como no XML). */
export interface PictureFormat {
  inline: boolean;
  wrap: PicWrapKind;
  wrapText: 'bothSides' | 'left' | 'right' | 'largest';
  dist: { t: number; b: number; l: number; r: number };
  posH?: PicPos;
  posV?: PicPos;
  cx: number; cy: number;
  sizeRelH?: { relativeFrom: string; pct: number };
  sizeRelV?: { relativeFrom: string; pct: number };
  effectExtent: { l: number; t: number; r: number; b: number };
  locked: boolean; layoutInCell: boolean; allowOverlap: boolean; behindDoc: boolean;
  relativeHeight?: number;
  /** polígono do contorno (21600 avos), Comprimido/Através */
  polygon?: { edited: boolean; pts: [number, number][] };
  docPr: { id?: string; name?: string; descr?: string; title?: string; hidden?: boolean; decorative?: boolean };
  noChangeAspect: boolean;
  rot: number; flipH: boolean; flipV: boolean;
  /** a:srcRect em milésimos de % (pode ser negativo: Ajustar) */
  srcRect: { l: number; t: number; r: number; b: number };
  geom: string;
  adj?: Record<string, number>;
  /** a:custGeom presente (cru) */
  custGeom?: boolean;
  line?: PicLine | null;
  effects: PicEffects;
  threeD?: Pic3D;
  blip: PicBlipFx;
  /** r:embed do a:blip */
  embed?: string;
}

export interface RunProps {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** estilo do w:u quando underline=true (ausente = single). */
  underlineStyle?: Exclude<UnderlineStyle, 'single'>;
  /** cor do sublinhado (w:u w:color), hex RRGGBB. */
  underlineColor?: string;
  /** a cor do sublinhado é uma cor do tema (o hex em underlineColor). */
  underlineTheme?: ThemeColorAttrs;
  /** a cor da fonte é uma cor do tema (o hex em color). */
  colorTheme?: ThemeColorAttrs;
  /** w:vanish (texto oculto). */
  hidden?: boolean;
  /** w:w — escala horizontal (%), ausente = 100. */
  scalePct?: number;
  /** w:position — deslocamento vertical em meios pontos (+ sobe). */
  positionHalfPt?: number;
  /** w:kern — corpo mínimo (meios pontos) para o kerning; 0/ausente = sem. */
  kernHalfPt?: number;
  strike: boolean;
  /** w:dstrike (tachado duplo). */
  doubleStrike?: boolean;
  /** w:vertAlign */
  vertAlign?: 'superscript' | 'subscript';
  /** half-points (w:sz). undefined = herda (22 = Aptos 11 no Normal atual). */
  szHalfPt?: number;
  /** hex RRGGBB (w:color). */
  color?: string;
  /** w:highlight (nomes do app de referência: yellow, green, cyan, ...). */
  highlight?: string;
  /** Efeitos de Texto w14 (preenchimento, contorno, sombra, reflexo, brilho, 3D). */
  textFx?: TextEffects;
  /** Tipografia OpenType w14 (ligaduras, números, conjuntos estilísticos, alternativas). */
  openType?: OpenTypeProps;
  fontAscii?: string;
  allCaps: boolean;
  smallCaps: boolean;
  /** w:spacing do rPr (espaçamento entre caracteres), twips. */
  charSpacingTwips?: number;
  /** URL do w:hyperlink que envolve o run. */
  link?: string;
  /** w:hyperlink w:tooltip (Dica de Tela). */
  linkTip?: string;
  /** w:noProof — o resultado de campo que o Word grava (PAGEREF, SEQ, entradas de índice). */
  noProof?: boolean;
  /** w:webHidden — número de página das entradas de sumário/índice. */
  webHidden?: boolean;
  /** Estilo de caractere (w:rStyle) — vinculado aplicado em parte do parágrafo usa o par "…Char". */
  charStyle?: string;
  /** Run veio de m:oMath (render fallback em itálico). */
  isMath?: boolean;
  /** Comentários cujo intervalo cobre este run. */
  commentIds?: number[];
  /** Texto inserido em revisão (w:ins; w:moveTo com `move`). */
  ins?: RevisionInfo;
  /** Texto EXCLUÍDO em revisão (w:del; w:moveFrom com `move`): fica no modelo e
   *  no texto do parágrafo (offsets); a visão final o esconde. */
  del?: RevisionInfo;
  /** Formatação controlada (w:rPrChange): autoria e as props ANTES da mudança. */
  fmt?: FormatChange;
  /** Id da fonte XML original do run (source.ts) — salvamento sem perdas. */
  src?: number;
}

/** Preenchimento do wps:spPr. `style` = nenhum declarado (vale o fillRef do wps:style). */
export type ShapeFill =
  | { kind: 'none' }
  | { kind: 'style' }
  | { kind: 'solid'; color: DmlColor }
  | { kind: 'gradient'; stops: { pos: number; color: DmlColor }[]; lin?: { ang: number; scaled: boolean }; path?: { path: string; fillToRect?: { l: number; t: number; r: number; b: number } }; rotWithShape?: boolean; flip?: string; tileRect?: boolean }
  | { kind: 'pattern'; prst: string; fg: DmlColor; bg: DmlColor }
  | { kind: 'picture'; embed: string; tile?: { tx: number; ty: number; sx: number; sy: number; flip: string; algn: string }; alpha?: number }
  /** outro (a:grpFill, blipFill exótico…): cru */
  | { kind: 'raw'; xml: string };

export interface ShapeFormat extends Omit<PictureFormat, 'blip' | 'srcRect' | 'embed'> {
  fill: ShapeFill;
  style?: ShapeStyleRefs;
  /** wps:cNvSpPr txBox="1" */
  textbox: boolean;
  /** caixa de texto: o bodyPr */
  body?: TextboxBody;
  /** história da caixa: wps:txbx (id da cadeia, se vinculada) ou wps:linkedTxbx */
  story?: { kind: 'txbx'; id?: number } | { kind: 'linked'; id: number; seq: number };
  /** wps:wsp normalEastAsianFlow (texto horizontal girado — Leste Asiático) */
  normalEastAsianFlow?: boolean;
}

export interface SortOptions {
  keys: SortKey[];
  /** diferenciar maiúsculas de minúsculas */
  caseSensitive?: boolean;
  /** comparação de texto SEM caixa (-1/0/1); padrão: Intl.Collator pt-BR */
  compare?: (a: string, b: string) => number;
  /** separador de campos dos parágrafos (padrão: tabulação) */
  separator?: 'tab' | 'comma' | { char: string };
}

/** Formatação de uma condição: a de texto/parágrafo do StyleFormat + célula. */
export interface TableCondFormat extends StyleFormat {
  /** preenchimento (RRGGBB); null = tira */
  fill?: Change<string>;
  /** bordas por lado (null = sem borda; ausente = como está) */
  borders?: Partial<Record<TableStyleSide, BorderSpec | null>>;
  vAlign?: Change<'top' | 'center' | 'bottom'>;
}

export type TableStyleSide = 'top' | 'left' | 'bottom' | 'right' | 'insideH' | 'insideV';

export interface TblLook {
  firstRow?: boolean;
  lastRow?: boolean;
  firstColumn?: boolean;
  lastColumn?: boolean;
  noHBand?: boolean;
  noVBand?: boolean;
}

export interface TblPr {
  tblStyle?: string;
  tblpPr?: TblpPr;
  tblOverlap?: string;
  bidiVisual?: boolean;
  tblStyleRowBandSize?: number;
  tblStyleColBandSize?: number;
  tblW?: WidthSpec;
  jc?: string;
  tblCellSpacing?: WidthSpec;
  tblInd?: WidthSpec;
  tblBorders?: TblBorders;
  shd?: ShadingSpec;
  tblLayout?: 'fixed' | 'autofit';
  tblCellMar?: CellMargins;
  tblLook?: TblLook;
  /** Texto Alt: título e descrição. */
  tblCaption?: string;
  tblDescription?: string;
}

export interface TblpPr {
  leftFromText?: number;
  rightFromText?: number;
  topFromText?: number;
  bottomFromText?: number;
  vertAnchor?: 'text' | 'margin' | 'page';
  horzAnchor?: 'text' | 'margin' | 'page';
  tblpXSpec?: string;
  tblpX?: number;
  tblpYSpec?: string;
  tblpY?: number;
}

export interface TcPr {
  cnfStyle?: string;
  tcW?: WidthSpec;
  gridSpan?: number;
  hMerge?: 'restart' | 'continue';
  vMerge?: 'restart' | 'continue';
  tcBorders?: TcBorders;
  shd?: ShadingSpec;
  noWrap?: boolean;
  tcMar?: CellMargins;
  textDirection?: string;
  tcFitText?: boolean;
  vAlign?: 'top' | 'center' | 'bottom' | 'both';
  hideMark?: boolean;
}

export interface TextEffects {
  fill?: FxFill;
  outline?: FxOutline;
  shadow?: FxShadow;
  reflection?: FxReflection;
  glow?: FxGlow;
  /** 3D (w14:scene3d / w14:props3d): XML cru, preservado e desenhado plano */
  scene3d?: string;
  props3d?: string;
}

export type TextSeparator = 'paragraph' | 'tab' | 'semicolon' | 'comma' | { char: string };

export interface TrPr {
  cnfStyle?: string;
  gridBefore?: number;
  gridAfter?: number;
  wBefore?: WidthSpec;
  wAfter?: WidthSpec;
  cantSplit?: boolean;
  trHeight?: { val: number; hRule: 'auto' | 'exact' | 'atLeast' };
  tblHeader?: boolean;
  tblCellSpacing?: WidthSpec;
  jc?: string;
  hidden?: boolean;
}

/** Estilos de sublinhado do w:u (os 17 do Word, menos none). */
export type UnderlineStyle = 'single' | 'words' | 'double' | 'thick' | 'dotted' | 'dottedHeavy' | 'dash' | 'dashedHeavy'
  | 'dashLong' | 'dashLongHeavy' | 'dotDash' | 'dashDotHeavy' | 'dotDotDash' | 'dashDotDotHeavy' | 'wave' | 'wavyHeavy' | 'wavyDouble';

export interface WatermarkGalleryItem {
  id: string;
  category: 'confidential' | 'disclaimers' | 'urgent';
  text: { pt: string; en: string; es: string };
  layout: WatermarkLayout;
  /** caixa em pt (a dos blocos do Word pt-BR; inglês e espanhol pela mesma proporção) */
  box: { pt: [number, number]; en: [number, number]; es: [number, number] };
}

export interface WidthSpec {
  w: number;
  /** dxa (twips) | pct (50ºs de % — ou "50%") | auto | nil */
  type: 'dxa' | 'pct' | 'auto' | 'nil';
}

/** Formatação procurada (ou aplicada na substituição). */
export interface FindFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  doubleStrike?: boolean;
  allCaps?: boolean;
  smallCaps?: boolean;
  hidden?: boolean;
  vertAlign?: 'superscript' | 'subscript' | null;
  /** família (fonte latina) */
  font?: string;
  sizePt?: number;
  /** RRGGBB */
  color?: string;
  /** com realce (qualquer cor) / sem realce */
  highlight?: boolean;
  /** estilo de caractere (id) */
  charStyle?: string;
  /** estilo de parágrafo (id) */
  paraStyle?: string;
}

export interface FindQuery {
  text: string;
  matchCase?: boolean;
  wholeWord?: boolean;
  wildcards?: boolean;
  soundsLike?: boolean;
  allForms?: boolean;
  prefix?: boolean;
  suffix?: boolean;
  ignorePunct?: boolean;
  ignoreSpace?: boolean;
  format?: FindFormat;
}

export interface FindOptions {
  /** Diferenciar maiúsculas e minúsculas */
  matchCase?: boolean;
  /** Localizar apenas palavras inteiras */
  wholeWord?: boolean;
}

/** Recuos efetivos de um parágrafo (twips; firstLine < 0 = deslocamento). */
export interface IndentInfo {
  left: number;
  right: number;
  firstLine: number;
}

/** Opções de nota que o diálogo mostra/aplica (as de rodapé têm local
 *  pageBottom|beneathText e colunas; as de fim, sectEnd|docEnd). */
export interface NoteOptions {
  /** rodapé: 'pageBottom' | 'beneathText'; fim: 'docEnd' | 'sectEnd' */
  position: string;
  /** decimal | lowerLetter | upperLetter | lowerRoman | upperRoman | chicago */
  numberFormat: string;
  startAt: number;
  /** continuous | eachSect | eachPage (eachPage só no rodapé) */
  restart: 'continuous' | 'eachSect' | 'eachPage';
  /** só rodapé: colunas da área de notas (0 = as da seção) */
  columns?: number;
}

/** Opções de "Criar estilo". */
export interface CreateStyleOptions {
  name: string;
  /** padrão: 'linked' (como o Word cria pela interface) */
  type?: StyleKind;
  basedOn?: string;
  next?: string;
  /** na galeria (padrão true, como a caixa "Adicionar à galeria de Estilos") */
  quick?: boolean;
  /** "Atualizar automaticamente" (w:autoRedefine) */
  autoUpdate?: boolean;
  /** formatação própria do estilo (além do basedOn) */
  format?: StyleFormat;
}

/** Opções de "Modificar estilo". undefined = não mexe. */
export interface ModifyStyleOptions {
  name?: string;
  basedOn?: string;
  /** null = próximo é ele mesmo */
  next?: string | null;
  quick?: boolean;
  autoUpdate?: boolean;
  format?: StyleFormat;
}

export interface FxGradStop {
  /** 0–100000 */
  pos: number;
  color: FxColor;
}

export interface NumberingProps {
  /** legado: bullet ou decimal (numId 1001/1002 gerados por nós) quando não há numId */
  kind: 'bullet' | 'decimal';
  ilvl: number;
  /** w:numId da lista no numbering.xml (0 = sem lista, por cima do estilo) */
  numId?: number;
}

/** Tabulação do parágrafo (w:tab): tipo, posição e preenchimento. */
export interface ParaTabStop {
  posTwips: number;
  /** clear = tira a tabulação herdada nesta posição */
  align: TabAlign;
  leader?: TabLeader;
}

export interface ParagraphBorders {
  top?: BorderEdge;
  left?: BorderEdge;
  bottom?: BorderEdge;
  right?: BorderEdge;
  /** entre parágrafos com as mesmas bordas (Bordas Internas) */
  between?: BorderEdge;
  /** barra vertical à esquerda (Borda Interna Vertical) — sem w:space */
  bar?: BorderEdge;
}

/**
 * w:sdt de bloco com w:docPartObj (sumário, folha de rosto, bibliografia…) em
 * volta de parágrafos do corpo. `key` junta os parágrafos do mesmo controle (o
 * Enter dentro dele leva a marca junto); `pr` (o w:sdtPr cru) só existe no
 * controle NOVO do editor — o lido do arquivo sai pelo envoltório da fonte.
 */
export interface BlockSdt {
  key: string;
  /** w:docPartGallery ("Table of Contents", "Cover Pages"…) */
  gallery?: string;
  pr?: string;
}

/**
 * Autoria de uma revisão (w:ins, w:del, w:moveFrom/To, w:rPrChange, w:pPrChange
 * e as marcas de parágrafo). `date` fica como está no arquivo — o Word grava a
 * hora LOCAL com sufixo Z — e `dateUtc` é o w16du:dateUtc (o instante real).
 */
export interface RevisionInfo {
  author: string;
  date?: string;
  dateUtc?: string;
  /** movimentação (w:moveFrom / w:moveTo) */
  move?: boolean;
}

/** w:pPrChange no modelo de edição (ver FormatChange). */
export interface ParaFormatChange extends RevisionInfo {
  old: ParaProps;
}

export interface SectPr {
  pageWidthTwips: number;
  pageHeightTwips: number;
  marginLeftTwips: number;
  marginRightTwips: number;
  marginTopTwips: number;
  marginBottomTwips: number;
  /** w:type — início da seção; ausente = próxima página. */
  type?: SectionType;
  /** w:cols — colunas de texto (>1 = layout em colunas). */
  cols?: {
    count: number;
    /** w:space entre colunas (twips). */
    spaceTwips: number;
    /** w:sep — linha separadora entre colunas. */
    sep: boolean;
    /** w:equalWidth="0" + w:col: largura de cada coluna e o espaço DEPOIS dela
     *  (ausente = colunas de mesma largura). */
    widths?: { widthTwips: number; spaceTwips: number }[];
  };
  /** w:titlePg — a 1ª página usa header/footer "first". Sem isto, a 1ª
   *  página usa o header/footer default (regra do Word). */
  titlePg?: boolean;
  /** w:pgMar/@w:header — distância do topo da página ao cabeçalho (twips). */
  headerDistanceTwips?: number;
  /** w:pgMar/@w:footer — distância da base da página ao rodapé (twips). */
  footerDistanceTwips?: number;
  /** w:pgNumType/@w:start — número inicial de página da seção (campo PAGE).
   *  Ausente = 1 (padrão do Word). start=0 → 1ª página é "0". */
  pgNumStart?: number;
  /** w:pgNumType/@w:fmt — formato do número de página (ausente = decimal). */
  pgNumFmt?: string;
  /** w:pgNumType/@w:chapStyle — nível do título (1–9) do número de capítulo
   *  (Formatar Números de Página › Incluir número do capítulo). */
  pgNumChapStyle?: number;
  /** w:pgNumType/@w:chapSep — separador capítulo–página (ausente = hífen). */
  pgNumChapSep?: ChapterSeparator;
  /** w:pgBorders (null = o editor tirou; ausente = como no arquivo) */
  pgBorders?: PageBorders | null;
  /** w:footnotePr / w:endnotePr da seção (sobre os do settings). */
  footnotePr?: NoteProps;
  endnotePr?: NoteProps;
  /** w15:footnoteColumns — colunas da área de notas de rodapé (ausente = as da seção). */
  footnoteColumns?: number;
  /** w:lnNumType — números de linha (ausente = sem numeração). */
  lnNumType?: LineNumbering;
  /** w:vAlign — alinhamento vertical do texto na página (ausente = superior). */
  vAlign?: 'center' | 'both' | 'bottom';
}

/** Posição do wp:anchor. `pct` (milésimos de %) sai em mc:AlternateContent com a
 *  posição absoluta na página (`fallback`, EMU) no mc:Fallback, como o Word. */
export interface PicPos { relativeFrom: string; align?: string; offset?: number; pct?: number; fallback?: number }

export interface PicEffects {
  shadow?: PicShadow;
  reflection?: PicReflection;
  glow?: { rad: number; color: DmlColor };
  softEdge?: number;
  /** a:blur / a:fillOverlay (preservados crus) */
  otherRaw?: string[];
}

export interface Pic3D {
  camera?: { prst: string; fov?: number; zoom?: number; rot?: { lat: number; lon: number; rev: number } };
  lightRig?: { rig: string; dir: string; rot?: { lat: number; lon: number; rev: number } };
  bevelT?: { w?: number; h?: number; prst?: string };
  bevelB?: { w?: number; h?: number; prst?: string };
  extrusionH?: number;
  contourW?: number;
  z?: number;
  prstMaterial?: string;
  extrusionClr?: DmlColor;
  contourClr?: DmlColor;
}

/** Cor do tema (w:themeColor + w:themeTint/w:themeShade em hex 00–FF); o hex resolvido vai ao lado. */
export interface ThemeColorAttrs {
  themeColor: string;
  tint?: string;
  shade?: string;
}

/** w:rPrChange no modelo de edição: `old` são as props de formatação de antes
 *  (sem as de origem/revisão/comentário/link) — rejeitar volta a elas. */
export interface FormatChange extends RevisionInfo {
  old: RunProps;
}

/** wps:style — referências ao tema (Estilos de Forma). */
export interface ShapeStyleRefs {
  ln: { idx: number; color: DmlColor | null };
  fill: { idx: number; color: DmlColor | null };
  effect: { idx: number; color: DmlColor | null };
  font: { idx: 'minor' | 'major' | 'none'; color: DmlColor | null };
}

/** wps:bodyPr da caixa de texto (margens em EMU). */
export interface TextboxBody {
  lIns: number; tIns: number; rIns: number; bIns: number;
  anchor: 't' | 'ctr' | 'b';
  anchorCtr: boolean;
  /** horz | vert | vert270 | eaVert | mongolianVert | wordArtVert | wordArtVertRtl */
  vert: string;
  wrap: 'square' | 'none';
  /** a:noAutofit | a:spAutoFit (Redimensionar a forma para ajustar o texto) | a:normAutofit */
  autofit: 'none' | 'shape' | 'norm';
  /** Não girar o texto (com a forma) */
  upright: boolean;
  rot: number;
}

export interface SortKey {
  /** coluna da grade (tabela) ou campo (parágrafos com separador; 0 = parágrafo inteiro) */
  col: number;
  type: SortType;
  desc?: boolean;
}

export interface TblBorders {
  top?: BorderSpec;
  left?: BorderSpec;
  bottom?: BorderSpec;
  right?: BorderSpec;
  insideH?: BorderSpec;
  insideV?: BorderSpec;
}

export interface ShadingSpec {
  /** padrão (clear, solid, pct10…, horzStripe…, nil). */
  val?: string;
  color?: string;
  fill?: string;
  themeFill?: string;
  themeFillTint?: string;
  themeFillShade?: string;
  themeColor?: string;
}

export interface CellMargins {
  top?: WidthSpec;
  left?: WidthSpec;
  bottom?: WidthSpec;
  right?: WidthSpec;
}

export interface TcBorders extends TblBorders {
  tl2br?: BorderSpec;
  tr2bl?: BorderSpec;
}

export type TabAlign = 'left' | 'center' | 'right' | 'decimal' | 'bar' | 'clear' | 'num';

export type TabLeader = 'dot' | 'hyphen' | 'underscore' | 'heavy' | 'middleDot';

export interface BorderEdge {
  /** w:val (single, double, dashed, dotted...). */
  style: string;
  /** w:sz em oitavos de ponto (8 = 1pt). */
  sizeEighthPt: number;
  /** hex RRGGBB; undefined = auto (preto). */
  color?: string;
  /** w:space em pontos (afastamento do texto). */
  spacePt: number;
}

/** w:footnotePr / w:endnotePr (do sectPr ou do settings): numeração e local. */
export interface NoteProps {
  /** rodapé: pageBottom | beneathText; fim: sectEnd | docEnd */
  pos?: string;
  /** w:numFmt (decimal, lowerRoman, chicago…) */
  numFmt?: string;
  numStart?: number;
  numRestart?: 'continuous' | 'eachSect' | 'eachPage';
}

/**
 * Numeração de linhas da seção (w:lnNumType), nos valores do XML: `start` é o
 * número ANTES do primeiro (o diálogo mostra start + 1), `distance` em twips
 * (ausente = Automático), `restart` ausente = reiniciar a cada página.
 */
export interface LineNumbering {
  /** o Word sempre grava (ausente no arquivo = como veio) */
  countBy?: number;
  start?: number;
  distance?: number;
  restart?: 'newSection' | 'continuous';
}

export type SortType = 'text' | 'number' | 'date';
