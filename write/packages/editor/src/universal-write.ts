import type { DocPosition, DocRange, RunProps, ParaProps, UnderlineStyle,  PageBorders, ChapterSeparator, SectionType, ColumnSpec, ColumnPreset,     StyleFormat,  NoteKind, PictureFormat, PicWrapKind, PicLine, PicShadow, PicReflection, Pic3D, DmlColor, WatermarkSpec, WatermarkInfo, WatermarkGalleryItem, ShapeFormat, ShapeFill } from './write-types.js';


import {
  FORMATTING_POLICY_PRESETS, POLICY_GUARDS,    resolvePolicy,  
   type FormattingPolicy, type ResolvedPolicy, 
} from './formatting-policy.js';
import type { FindQuery, FindFormat } from './write-types.js';


import {   GRADIENT_PRESETS, GRADIENT_VARIANTS, type PageFillInput, type PageBackgroundInfo, type ThemeColorRef, type GradientStyle } from './page-design.js';


import {   TEXTBOX_TEMPLATES,  gradientVariations } from './shape-ops.js';
// wave B (W3): data and pure helpers the Rust path shares (record "Write editor chrome without the TS engine")
import { isLanguageTag, WORD_PATTERNS } from './shell-pure.js';
import { ShellFont } from './shell-font.js';
import type { NoteOptions } from './write-types.js';
import {
         
          
        
   type CrossRefKind,
  type BookmarkInfo, type CrossRefType, type CrossRefItem, type CrossRefOptions, type CaptionSettings, type CaptionLabelInfo,
  type CaptionOptions, type CaptionNumbering, type TableOfFiguresOptions,  type LinkInfo, type HyperlinkOptions,
     
} from './references.js';
import {
           
    
  type TocTemplateId,  type TableOfContentsOptions,
} from './toc.js';
import type { StyleInfo, StyleLook, StyleFilter, CreateStyleOptions, ModifyStyleOptions } from './write-types.js';
import {
  FontResolver, METRIC_SUBSTITUTES,  isFontFile,   
   type FontEmbeddingSettings,  
} from '@universal-office/font-resolver';
import {  onBrowserLangChange, uiLang,  PluginRegistry, ColorSchemeWatcher, forceColorScheme, themeMode, COMPACT_NARROW_WIDTH, normalizeLinkAddress, parseLinkSchemes, type ColorScheme, type LinkAddressResult } from '@universal-office/ui';
import type { FontVariant } from './write-types.js';


import type { CustomInline, DocumentLink, PdfExportOptions } from './write-types.js';

import {
  hfTemplates,      
  type HfGallery, 
} from './hf-templates.js';
import {   type MarkupMode, type MarkupOptions, type WriteRevision } from './revisions.js';

import type { CellRect as TableRect, TextSeparator, BorderKind, BorderSpec, TblLook, TblPr, TblpPr, TrPr, TcPr, WidthSpec, SortOptions } from './write-types.js';


import type { TabStopInfo, IndentInfo, FindOptions } from './write-types.js';

import type { TextEffects, OpenTypeProps } from './write-types.js';
import {
         
       
  type LineNumberMode, type LineNumberingInfo, type LineNumberingOptions,  type ParagraphFlow, 
  type ParagraphLayoutInfo, type HyphenationInfo, type ManualHyphenation,
} from './text-layout.js';

import {     type Misspelling } from './spell.js';
// de onde vêm o motor e os dicionários (pacotes à parte): só o registro, sem o SpellChecker
import { configureSpellcheck, spellcheckAvailable } from '@universal-office/spell-sources';
import { EngineStartError, showEngineError } from '../../viewer/src/engine-error.js';

import type {
  UniversalWriteDocumentSource,
  UniversalWriteFontAsset,
  UniversalWriteInitializeOptions,
  
  UniversalWriteInlineRenderer,
  UniversalWritePlugin,
  UniversalWriteBarKit,
} from './plugins.js';
import type { BarContribution, UiLang } from '@universal-office/ui';

/** Ids separados por vírgula ou espaço (atributo hidden-commands). */
const parseIdList = (v: string | null): string[] => (v ?? '').split(/[\s,]+/).filter(Boolean);

/** The loads a host may ask for before the engine is ready: queued (the last one wins) and run when it is. */
const QUEUED_LOADS: ReadonlySet<string> = new Set(['load', 'loadDocx', 'loadOdt', 'newDocument']);

/**
 * Where the editor's engine comes from (`UniversalWriteElement.configureEngine`): the `.wasm` (bytes, a URL, a `Response` or
 * a promise of one; default `chunks/uo-write-editor.wasm` next to the package). `js`/`engine` are the viewer module's options
 * (a wasm2js build); the editor's session module has none.
 */
export interface UniversalWriteEngineSource {
  wasm?: Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;
  js?: string | URL;
  engine?: 'auto' | 'wasm' | 'js';
}

/**
 * <universal-write> — editor de .docx em canvas sobre o motor Rust (WebAssembly; registro core/docs/modules/uo-bindings.md
 * "Write Rust-only (as built)"). O elemento é a CASCA: DOM, entrada fora das páginas, barras, plugins, política de
 * formatação, avisos, painéis e fontes da tela; cada método da API do documento chama o motor (`ex`). Antes do motor
 * pronto (`whenReady()`, `uw-ready`) uma carga fica na fila; sem WebAssembly, a mensagem e `uw-engine-error`.
 * Visões: print | web | draft | read | outline.
 */


/** Família de fonte PADRÃO/fallback do editor. Liberation Sans é open (OFL,
 *  métrica-compatível com Arial), então pode ser versionada e distribuída no
 *  app/site — ao contrário de Aptos/Calibri (proprietárias da Microsoft). */
const DEFAULT_FONT = 'Liberation Sans';
/** Mesmo nome já entre aspas p/ uso em ctx.font (família com espaço). */
const DEFAULT_FONT_CSS = `"${DEFAULT_FONT}"`;


export type ViewMode = 'print' | 'web' | 'draft' | 'read' | 'outline';

/** Tom da faixa de aviso ({@link UniversalWriteElement.setNotice}). */
export type UniversalWriteNoticeTone = 'info' | 'warning' | 'error';

export interface UniversalWriteNoticeOptions {
  /** `info` (padrão: cor de destaque do tema), `warning` ou `error` */
  tone?: UniversalWriteNoticeTone;
}

/** A que parte do documento uma configuração de página/colunas se aplica
 *  ("Aplicar a" dos diálogos): seção(ões) da seleção, documento inteiro, deste
 *  ponto em diante (quebra de seção no cursor) ou texto selecionado (quebras
 *  antes e depois). */
export type SectionApplyTo = 'section' | 'document' | 'forward' | 'selection';

/** A seção do cursor (getSection). Medidas em twips. */
export interface SectionInfo {
  index: number;
  count: number;
  /** como a seção começa (w:type) */
  type: SectionType;
  orientation: 'portrait' | 'landscape';
  pageWidthTwips: number;
  pageHeightTwips: number;
  margins: { top: number; right: number; bottom: number; left: number };
  columns: {
    count: number;
    spaceTwips: number;
    /** linha entre colunas */
    sep: boolean;
    equalWidth: boolean;
    /** largura e espaço depois de cada coluna */
    widths: { widthTwips: number; spaceTwips: number }[];
    /** predefinição da galeria que as colunas são, se alguma */
    preset: ColumnPreset | null;
    /** quantas colunas cabem (largura mínima 720 tw) */
    max: number;
    /** largura útil entre as margens */
    contentWidthTwips: number;
  };
  /** alinhamento vertical do texto na página (w:vAlign) */
  verticalAlignment: 'top' | 'center' | 'both' | 'bottom';
  /** números de linha (w:lnNumType) */
  lineNumbering: LineNumberingInfo;
}

export type { TabStopInfo, IndentInfo, FindOptions } from './write-types.js';
export type {
  LineNumberMode, LineNumberingInfo, LineNumberingOptions, ParagraphFlow, TightWrap, ParagraphLayoutInfo, HyphenationInfo, ManualHyphenation,
} from './text-layout.js';
export type { FindQuery, FindFormat } from './write-types.js';

/** Opções de uma busca do Localizar e Substituir. */
export interface FindRunOptions {
  /** Pesquisar: Abaixo, Acima ou Tudo (dá a volta) */
  direction?: 'all' | 'down' | 'up';
  /** Localizar em: o documento (corpo e tabelas) ou a seleção atual */
  within?: 'document' | 'selection';
}
export interface FindOutcome { found: boolean; wrapped?: boolean; error?: string }
/** Ir para: o que procurar. */
export type GoToWhat = 'page' | 'section' | 'line' | 'bookmark' | 'comment' | 'footnote' | 'endnote' | 'field' | 'table' | 'graphic' | 'equation' | 'object' | 'heading';

export type { HfGallery } from './hf-templates.js';

/** Opções de cabeçalho/rodapé da seção do cursor (getHeaderFooterOptions). Twips. */
export interface HeaderFooterOptions {
  /** seção (0 = a 1ª) e total */
  section: number;
  sectionCount: number;
  /** página (0 = a 1ª) do cursor ou em edição */
  page: number;
  /** parte em edição (null fora do modo cabeçalho/rodapé): tipo e variante exibida */
  part: { kind: 'header' | 'footer'; type: 'default' | 'first' | 'even' } | null;
  /** Primeira Página Diferente (w:titlePg, da seção) */
  differentFirstPage: boolean;
  /** Páginas Pares e Ímpares Diferentes (w:evenAndOddHeaders, do documento) */
  differentOddEven: boolean;
  /** distância do cabeçalho até o topo e do rodapé até a base da página */
  headerDistance: number;
  footerDistance: number;
  /** a parte em edição usa a da seção anterior (Vincular ao Anterior) */
  linkToPrevious: boolean;
  /** Mostrar Texto do Documento */
  documentTextShown: boolean;
}

/** Formatar Números de Página (w:pgNumType da seção). */
export interface PageNumberFormat {
  /** decimal | upperRoman | lowerRoman | upperLetter | lowerLetter | numberInDash… */
  format: string;
  /** número do capítulo: nível do título (1–9) e separador; null = sem capítulo */
  chapter: { level: number; separator: ChapterSeparator } | null;
  /** número inicial; null = continua da seção anterior */
  start: number | null;
}

/** Geometria da régua no cursor (getRulerInfo). Twips, coordenadas da página. */
export interface RulerInfo {
  /** página (índice) onde está o cursor */
  page: number;
  pageWidthTwips: number;
  pageHeightTwips: number;
  /** margens da seção da página */
  margins: { top: number; right: number; bottom: number; left: number };
  /** colunas da seção (x e largura na página) */
  columns: { x: number; w: number }[];
  /** quadro do parágrafo do cursor: coluna, célula (área do texto), cabeçalho/rodapé ou caixa */
  frame: { x0: number; x1: number };
  /** recuos efetivos, a partir das bordas do quadro (firstLine < 0 = deslocamento) */
  indents: IndentInfo;
  /** tabulações efetivas (posição a partir de frame.x0) */
  tabs: TabStopInfo[];
  defaultTabTwips: number;
  where: 'body' | 'cell' | 'header' | 'footer' | 'textbox';
  /** tabela do cursor: divisas da linha (x na página + fronteira da grade), a
   *  célula atual e as linhas que aparecem na página (régua vertical) */
  table: { cols: { x: number; boundary: number }[]; current: number; rows: { top: number; bottom: number; row: number }[] } | null;
  /** topo da linha do cursor (y na página) */
  lineTop: number;
  /** Modo Protegido, Leitura ou comparação: a régua só mostra */
  readOnly: boolean;
}

/** Título do corpo (aba Títulos do Painel de Navegação). */
export interface HeadingInfo {
  index: number;
  /** nível de tópico 1–9 */
  level: number;
  /** número da lista + texto, como o painel mostra */
  text: string;
  /** parágrafo do corpo */
  para: number;
  /** página (índice; -1 fora do layout de impressão) */
  page: number;
}

/** Ocorrência da busca do Painel de Navegação (aba Resultados). */
export interface SearchResult {
  index: number;
  /** posição no parágrafo (offsets) */
  start: number;
  end: number;
  /** trecho em volta: antes, a ocorrência, depois */
  before: string;
  match: string;
  after: string;
  /** página (índice; -1 fora do layout de impressão) */
  page: number;
  /** título da seção onde está (índice em getHeadings; -1 antes do 1º) */
  heading: number;
  inTable: boolean;
}


/** Formato de arquivo para load()/save(). 'auto' detecta na carga e, ao salvar,
 *  usa o formato originalmente carregado. */
export type FileFormat = 'auto' | 'docx' | 'odt' | 'pdf' | 'html' | 'markdown' | 'xps';


/** Cópia rica interna: parágrafos com as props de origem, tabelas inteiras do meio da seleção e células copiadas. */
/** Opção de colagem: Manter Formatação Original, Mesclar Formatação, Manter Somente Texto,
 *  Imagem; 'default' = o padrão do Word para HTML de outro programa (estilos do destino). */
export type PasteMode = 'keep' | 'merge' | 'text' | 'picture' | 'default';
/** Formatos do Colar Especial (os do diálogo do Word). */
export type PasteSpecialFormat = 'rtf' | 'text' | 'picture' | 'html' | 'unicode' | 'image';
/** Opções de colagem de listas: Continuar Lista, Nova Lista, Mesclar Lista, Não Mesclar Lista. */
export type ListPasteMode = 'continue' | 'new' | 'merge' | 'nomerge';

/** O que há na área de transferência (do sistema e a cópia rica, se ainda é ela). */
export interface PasteData {
  text: string;
  html?: string;
  image?: { data: Uint8Array; ext: string };
}










/** Estilo de tabela na galeria. */
export interface TableStyleInfo {
  /** w:name (inglês) — o que setTableStyle recebe */
  name: string;
  label: { en: string; pt: string; es: string };
  /** Personalizado, Tabelas Simples, de Grade, de Lista */
  group: 'custom' | 'plain' | 'grid' | 'list';
  /** id no documento (se já está nele) */
  id?: string;
}

/** Pedido do Classificar (colunas a partir de 0). */
export interface SortRequest {
  keys: { column: number; type: 'text' | 'number' | 'date'; desc?: boolean }[];
  /** a 1ª linha é cabeçalho (fica no lugar) */
  header?: boolean;
  caseSensitive?: boolean;
  /** parágrafos com campos: o separador (sem ele, o parágrafo inteiro) */
  separator?: 'tab' | 'comma' | { char: string };
}

/** O que o Classificar ordenaria (diálogo): colunas/campos com o rótulo do cabeçalho e o tipo provável. */
export interface SortInfo {
  kind: 'table' | 'paragraphs';
  columns: { text: string; guess: 'text' | 'number' | 'date' }[];
  header: boolean;
  /** tabela com células mescladas (o Word não classifica) */
  mergeError: boolean;
}


/** Estado da tabela do cursor/seleção (barras, diálogos). */
export interface TableState {
  rows: number;
  /** colunas da grade */
  cols: number;
  rect: TableRect;
  /** há seleção de células (não só o cursor) */
  cells: boolean;
  nested: boolean;
  canMerge: boolean;
  style?: string;
  look: TblLook;
  vAlign: string;
  textDirection: string;
  headerRow: boolean;
  rowHeight?: { twips: number; rule: string };
  colWidth: number;
  shading?: string;
  tblPr: TblPr;
  /** trPr da 1ª linha e tcPr da 1ª célula do alvo (Propriedades da Tabela) */
  trPr: TrPr;
  tcPr: TcPr;
  /** bordas da tabela vindas do estilo (Bordas e Sombreamento mostra as efetivas) */
  styleBorders?: TblPr['tblBorders'];
  /** largura disponível para a tabela (coluna de texto menos o recuo), twips */
  availTwips: number;
}

/** Propriedades da Tabela (diálogo): cada grupo é opcional; o que vier é aplicado num passo de desfazer. */
export interface TablePropertiesInput {
  table?: {
    /** largura preferencial (dxa ou pct, 50 = 1%); null = automática */
    width?: WidthSpec | null;
    align?: 'left' | 'center' | 'right';
    /** recuo à esquerda (alinhamento à esquerda), twips */
    indentTwips?: number;
    /** quebra automática de texto: nenhuma ou ao redor (tabela flutuante) */
    wrap?: 'none' | 'around';
    /** posicionamento da tabela flutuante (tblpPr) */
    position?: TblpPr;
    /** permitir sobreposição */
    overlap?: boolean;
    /** Texto Alt */
    title?: string;
    description?: string;
  };
  row?: {
    /** altura; null = automática */
    height?: { twips: number; rule: 'atLeast' | 'exact' } | null;
    /** permitir quebra da linha entre páginas */
    allowBreak?: boolean;
    /** repetir como linha de cabeçalho */
    header?: boolean;
  };
  column?: { width?: WidthSpec | null };
  cell?: {
    width?: WidthSpec | null;
    vAlign?: 'top' | 'center' | 'bottom';
    /** margens próprias da célula (twips); null = as da tabela */
    margins?: { top?: number; left?: number; bottom?: number; right?: number } | null;
    /** quebra automática de texto (false = noWrap) */
    wrap?: boolean;
    /** ajustar texto (tcFitText) */
    fitText?: boolean;
  };
}

/**
 * A revision of the document as the engine lists it (`revisionSpans`): the span (kind, author, date, range and, for a
 * formatting change, the properties before and after), the story it lives in, and where (`loc.t`: body, cell, header/footer,
 * note, text box).
 */
export interface RevisionEntry {
  span: { kind: string; author?: string; date?: string; [k: string]: unknown };
  story: WriteRevision['story'];
  loc: { t: string; [k: string]: unknown };
}


/** Família CSS entre aspas. */
const cssFamily = (family: string): string => `"${family.replace(/["\\]/g, '\\$&')}"`;


/**
 * The shell's font registry (family → variant → the font's bytes): what `canvasFont` and `markerPreview` answer from. The
 * engine lays out and paints with its own fonts (the session gets the same bytes, `fontBytes`).
 */
class Registry {
  constructor(private sets: Record<string, Partial<Record<FontVariant, ShellFont>>>) {}
  /** changes at every registration (the face cache is dropped) */
  version = 0;
  /** Registra uma variante de fonte (ex.: fontes EMBEDADAS do .docx). */
  register(family: string, variant: FontVariant, font: ShellFont): void {
    (this.sets[family] ??= {})[variant] = font;
    this.lower = undefined;
    this.version++;
  }
  /** nome em minúsculas → nome registrado (o Word ignora maiúsculas no nome da fonte:
   *  a galeria de marcas-d'água grava font-family "calibri") */
  private lower: Map<string, string> | undefined;
  get(family: string): Partial<Record<FontVariant, ShellFont>> | undefined {
    const s = this.sets[family];
    if (s) return s;
    this.lower ??= new Map(Object.keys(this.sets).map((k) => [k.toLowerCase(), k]));
    const k = this.lower.get(family.toLowerCase());
    return k === undefined ? undefined : this.sets[k];
  }
}

/** A face of the shell's registry as the canvas draws it: the font (glyph ids) and its CSS face. */
interface ShellFace {
  font: ShellFont;
  css: { family: string; weight: 400 | 700; italic: boolean };
}


/** Estado da forma / caixa de texto / grupo selecionado (Formato da Forma): medidas em
 *  pontos; `format` é o XML tipado (EMU). */
export interface ShapeState {
  kind: 'textbox' | 'shape' | 'group';
  inline: boolean;
  wrap: PicWrapKind;
  widthPt: number;
  heightPt: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  lockAspect: boolean;
  moveWithText: boolean;
  lockAnchor: boolean;
  name: string;
  altText: string;
  decorative: boolean;
  /** forma predefinida (a:prstGeom; '' = forma livre) */
  geometry: string;
  /** estilo da galeria Estilos de Forma aplicado (1..77) ou 0 */
  styleIndex: number;
  /** caixa de texto: margens (pt), alinhamento vertical, direção do texto, quebra do texto
   *  na forma, autoajuste e "Não girar o texto" */
  text?: {
    marginsPt: { l: number; t: number; r: number; b: number };
    anchor: 't' | 'ctr' | 'b';
    direction: string;
    wrap: boolean;
    autofit: 'none' | 'shape' | 'norm';
    upright: boolean;
  };
  /** caixa vinculada: tem a seguinte / é a seguinte de outra */
  link?: { next: boolean; previous: boolean };
  /** editando o texto da caixa (não só a forma selecionada) */
  editingText: boolean;
  format: ShapeFormat | PictureFormat;
}

/** Entrada do diálogo Layout da imagem (pontos; % em 0..100). */
export interface ImageLayoutInput {
  wrap?: PicWrapKind;
  wrapText?: 'bothSides' | 'left' | 'right' | 'largest';
  distPt?: { t?: number; b?: number; l?: number; r?: number };
  /** alinhamento (left|center|right|inside|outside / top|center|bottom|inside|outside),
   *  deslocamento absoluto (pontos) ou relativo (%), sempre com a referência */
  posH?: { relativeFrom: string; align?: string; offsetPt?: number; pct?: number };
  posV?: { relativeFrom: string; align?: string; offsetPt?: number; pct?: number };
  moveWithText?: boolean;
  lockAnchor?: boolean;
  allowOverlap?: boolean;
  layoutInCell?: boolean;
  widthPt?: number;
  heightPt?: number;
  /** tamanho relativo (null = absoluto) */
  relWidth?: { relativeFrom: string; pct: number } | null;
  relHeight?: { relativeFrom: string; pct: number } | null;
  lockAspect?: boolean;
  rotation?: number;
}

/** Estado da imagem selecionada para a faixa, os diálogos e os painéis
 *  (medidas em pontos; `format` é o XML tipado, em EMU). */
export interface ImageState {
  inline: boolean;
  wrap: PicWrapKind;
  widthPt: number;
  heightPt: number;
  /** giro em graus (0..360) */
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  lockAspect: boolean;
  moveWithText: boolean;
  lockAnchor: boolean;
  name: string;
  altText: string;
  decorative: boolean;
  /** tamanho natural da imagem (pontos, 96 ppp) */
  naturalPt: { w: number; h: number } | null;
  format: PictureFormat;
}





export class UniversalWriteElement extends HTMLElement {


  private pageDark = false;
  private fonts: Registry | null = null;
  /** bytes crus de cada fonte (família→variante) para embutir no PDF exportado. */
  private fontBytes: Record<string, Partial<Record<FontVariant, Uint8Array>>> = {};

  /** nomes de família com QUALQUER FontFace carregado (p/ escolher a família CSS). */
  private loadedFamilyNames = new Set<string>();
  /** Resolvedor de fontes ÚNICO dos apps (shared/fonts): host, Local Font
   *  Access, instaladas pelo nome, substitutas abertas, padrão. */
  private readonly fontResolver = FontResolver.shared();
  private unsubscribeFonts: (() => void) | null = null;
  /** Arquivo de cada fonte de métrica que tem bytes (nome p/ o PDF + bytes):
   *  o PDF embute EXATAMENTE o arquivo cujas métricas posicionaram o texto. */
  private fontFiles = new WeakMap<ShellFont, { name: string; bytes: Uint8Array }>();
  /** the faces asked so far, while the registry's version stays */
  private faceCache = new Map<string, ShellFace | null>();
  private faceCacheVersion = -1;

  /** layout de 2º plano pendente (queueRefresh): o timer e quando o 1º pedido chegou */
  private refreshTimer = 0;

  private container: HTMLDivElement;
  private input: HTMLTextAreaElement;
  private topbarEl!: HTMLDivElement;
  private bottombarEl!: HTMLDivElement;
  /** linha entre as barras: painel lateral do início, páginas e painel lateral do fim */
  private mainEl!: HTMLDivElement;
  /** painéis laterais do hospedeiro (light DOM: slot="side-start" / slot="side") */
  private sideStartEl!: HTMLDivElement;
  private sideEl!: HTMLDivElement;
  private sideObserver: ResizeObserver | null = null;
  private sideWidths = { start: 0, end: 0 };
  private chromeSync: (() => void) | null = null;
  private chromeNotice: ((notice: { el: HTMLElement; tone: UniversalWriteNoticeTone } | null) => void) | null = null;
  private noticeState: { el: HTMLElement; tone: UniversalWriteNoticeTone } | null = null;
  private selection: { anchor: DocPosition; focus: DocPosition } = {
    anchor: { para: 0, offset: 0 },
    focus: { para: 0, offset: 0 },
  };
  private view: ViewMode = 'print';
  private readFirstPage = 0;       // 1ª página do bloco visível no modo Leitura
  private readWheelLock = false;   // 1 bloco por gesto de scroll
  private zoom = 1;
  private showMarks = false;
  private canvases: HTMLCanvasElement[] = [];
  private caretVisible = true;
  /** Render "como impresso" (print() e o corpus-lab): sem caret, sem esmaecer
   *  cabeçalho/rodapé e sem sombreamento de campo/comentário — adornos de TELA
   *  que o Word também não imprime. */
  private printRender = false;


  private spellOff = false;


  private caretTimer = 0;
  private readResizeQueued = false;
  /** último toque longo (a seleção do dedo) */
  private longPressAt = { t: -1e9, x: 0, y: 0 };


  /** Ao soltar o dedo depois do toque longo, o navegador pode mandar o "clique" do toque
   *  no mesmo ponto: ele não pode mover o caret nem escolher o item que abriu sob o dedo. */
  private readonly swallowLongPressClick = (e: MouseEvent): void => {
    const lp = this.longPressAt;
    if (!e.isTrusted || performance.now() - lp.t > 800 || Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 24) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private readonly handleWindowResize = (): void => {
    if (this.view !== 'read' || this.readResizeQueued) return;
    this.readResizeQueued = true;
    requestAnimationFrame(() => {
      this.readResizeQueued = false;
      if (!this.isConnected) return;
      this.refreshView(); // o layout do motor não depende do zoom
    });
  };


  onSelectionChange: (() => void) | null = null;

  /** Fontes em memória usadas pela inicialização automática, sem fetch/backend. */
  fontAssets: readonly UniversalWriteFontAsset[] | undefined;
  /** Documento inicial em memória usado pela inicialização automática. */
  documentSource: UniversalWriteDocumentSource | undefined;

  private initialization: Promise<void> | null = null;
  private initialized = false;
  /** plugins de todas as instâncias (register) — o registro de shared/ui */
  private static readonly registry = new PluginRegistry<UniversalWritePlugin, UniversalWriteElement>({
    name: 'universal-write',
    install: (el, plugin) => {
      if (el.plugins.has(plugin.id)) return false;
      el.use(plugin);
      return true;
    },
    uninstall: (el, plugin) => { if (el.plugins.get(plugin.id) === plugin) el.unuse(plugin.id); },
  });

  /**
   * Registra um plugin para TODAS as instâncias, como o `Quill.register`: as
   * conectadas o recebem na hora e as próximas ao conectar. `use()` continua
   * valendo para instalar só numa instância. Registrar outro plugin com o mesmo
   * id troca o anterior. Conflito numa instância vira aviso no console.
   */
  static register(plugin: UniversalWritePlugin): void {
    UniversalWriteElement.registry.register(plugin);
  }

  /** Tira um plugin do registro global e das instâncias que o receberam por ele. */
  static unregister(id: string): boolean {
    return UniversalWriteElement.registry.unregister(id);
  }

  private plugins = new Map<string, UniversalWritePlugin>();
  private pluginCleanups = new Map<string, () => void>();
  private inlineRenderers = new Map<string, {
    owner: string;
    renderer: UniversalWriteInlineRenderer;
  }>();

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      /* claro/escuro: herda o color-scheme do contexto (theme="light|dark" força);
         UMA cor de fundo para mesa, barras, régua e painéis (--uw-background) */
      /* isolation: os z-index internos (barras sticky, painéis, camada flutuante)
         ficam contidos no componente e não passam por cima do header da página */
      :host {
        display:block; overflow:auto; position:relative; outline:none; isolation:isolate;
        --uw-bg: var(--uw-background, var(--u-color-surface-container-low, light-dark(#f5f3f7, #1b1b1f)));
        background: var(--uw-desk, var(--uw-bg));
      }
      /* páginas lado a lado quando o zoom abre espaço (como no app de referência) */
      .pages {
        padding: 24px;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-content: flex-start;
        gap: 24px;
      }
      :host(.view-web) .pages, :host(.view-draft) .pages { padding: 0; display: block; }
      /* borda sutil em vez de sombra (outline não afeta o tamanho do canvas) */
      .page { background:white; outline:1px solid var(--md-outline-variant, rgba(0,0,0,.18)); outline-offset:-1px; display:block; cursor:text; flex: none; }
      /* toque longo é o menu de contexto do editor: sem o balão/lupa do sistema */
      .page { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
      :host(.view-web) .page, :host(.view-draft) .page { margin: 0 auto; }
      :host(.view-web) .page, :host(.view-draft) .page { outline:none; }
      /* Web/Rascunho são CONTÍNUOS: sem "desk" cinza em volta — o fundo é a
         própria cor da página (a folha preenche a largura). */
      :host(.view-web), :host(.view-draft) { background: #ffffff; }
      :host(.view-web.page-dark), :host(.view-draft.page-dark) { background: #1e1e1e; }
      :host(.view-read.page-dark) { background: #1e1e1e; }
      /* Leitura: fundo da COR DA PÁGINA; páginas em RAIAS lado a lado, sem
         espaço entre elas — a borda sutil de cada página vira o divisor da raia.
         As páginas fora do bloco visível ficam display:none. */
      :host(.view-read) { background:#ffffff; }
      :host(.view-read) .pages { flex-wrap: nowrap; align-items: center; justify-content: center; align-content: center; min-height: 100%; gap: 0; padding: 0; }
      /* sem moldura ao redor; o divisor aparece SÓ entre páginas (borda esq.) */
      :host(.view-read) .page { cursor:default; outline: none; }
      :host(.view-read) .page.read-divider { border-left: 1px solid var(--md-outline-variant, rgba(0,0,0,.18)); }
      :host(.view-outline) .page { outline:none; }
      textarea.proxy { position:absolute; opacity:0; width:1px; height:1em; padding:0; border:0; resize:none; }
      /* alças da seleção no toque, como no Google Docs no celular: gotas na cor de destaque
         sob o início e o fim; a área de toque é maior que o desenho */
      .uw-handle { position:absolute; z-index:25; width:22px; height:22px; margin:0; padding:0; border:0;
        background: var(--u-color-primary, #1a73e8); touch-action:none; -webkit-user-select:none; user-select:none; }
      .uw-handle[hidden] { display:none; }
      .uw-handle::before { content:""; position:absolute; inset:-12px; }
      .uw-handle-start { border-radius: 50% 0 50% 50%; }
      .uw-handle-end { border-radius: 0 50% 50% 50%; }
      /* barra de ações da seleção no toque (o navegador não mostra a do sistema sobre
         um canvas): acima da seleção, some enquanto as alças são arrastadas */
      .uw-touchbar { position:absolute; z-index:26; display:flex; align-items:center; gap:0; padding:4px;
        border-radius:10px; background: var(--u-color-inverse-surface, #303034); color: var(--u-color-on-inverse-surface, #f2f0f4);
        box-shadow: 0 4px 16px rgba(0,0,0,.28); font: 500 14px/1 var(--uo-font, system-ui, sans-serif); white-space:nowrap;
        -webkit-user-select:none; user-select:none; touch-action:manipulation; }
      .uw-touchbar[hidden] { display:none; }
      .uw-touchbar button { border:0; background:transparent; color:inherit; font:inherit; padding:10px 12px; border-radius:7px; cursor:pointer; }
      .uw-touchbar button:active { background: rgba(255,255,255,.14); }
      .uw-touchbar button[hidden] { display:none; }
      /* barras opcionais (topbar/bottombar) — sticky para preservar o scroll do host */
      /* sticky nos DOIS eixos (left:0) — senão a barra rola junto quando o
         documento gera scroll horizontal (ex.: zoom alto). A largura é a do
         viewport (o host de scroll), então cobre a faixa visível em qualquer
         posição de scroll. */
      .uw-topbar, .uw-bottombar { position: sticky; left: 0; z-index: 30; flex: none;
        width: 100%; box-sizing: border-box;
        background: var(--uo-bar-bg, var(--uw-bg)); color: var(--u-color-on-surface, light-dark(#1b1b1f, #e3e2e6)); }
      .uw-topbar { top: 0; border-bottom: 1px solid var(--u-color-outline-variant, rgba(0,0,0,.14)); }
      .uw-bottombar { bottom: 0; border-top: 1px solid var(--u-color-outline-variant, rgba(0,0,0,.14)); }
      .uw-topbar:empty, .uw-bottombar:empty { display: none; }
      /* painéis laterais do hospedeiro (slot="side" / slot="side-start"): abaixo das
         barras e ao lado das páginas, que encolhem e recentralizam. A linha cresce até
         a página mais larga (zoom alto): o painel fica preso à borda visível (sticky)
         e rola sozinho na altura entre as barras. Vazio ou oculto não ocupa espaço. */
      .uw-main { display: flex; align-items: flex-start; width: fit-content; min-width: 100%; }
      .uw-main > .pages, .uw-main > .uw-compare { flex: 1 1 0; }
      :host(.view-read) .uw-main { min-height: 100%; }
      :host(.view-read) .uw-main > .pages { align-self: stretch; }
      .uw-side {
        position: sticky; top: var(--uw-top-h, 0px); z-index: 20; flex: none; align-self: flex-start;
        display: flex; flex-direction: column; box-sizing: border-box;
        height: var(--uw-side-h, auto); overflow: auto; overscroll-behavior: contain; cursor: auto;
      }
      .uw-side[data-empty] { height: 0; overflow: hidden; }
      .uw-side[data-side="side"] { right: 0; }
      .uw-side[data-side="side-start"] { left: 0; }
      ::slotted(*) { flex: 1 1 auto; min-height: 0; }
      @media print { .uw-side { display: none !important; } }
    `;
    this.container = document.createElement('div');
    this.container.className = 'pages';
    this.topbarEl = document.createElement('div');
    this.topbarEl.className = 'uw-topbar';
    this.bottombarEl = document.createElement('div');
    this.bottombarEl.className = 'uw-bottombar';
    this.sideStartEl = this.makeSideSlot('side-start');
    this.sideEl = this.makeSideSlot('side');
    this.mainEl = document.createElement('div');
    this.mainEl.className = 'uw-main';
    this.mainEl.append(this.sideStartEl, this.container, this.sideEl);
    this.input = document.createElement('textarea');
    this.input.className = 'proxy';
    this.input.setAttribute('aria-hidden', 'true');
    root.append(style, this.topbarEl, this.mainEl, this.bottombarEl, this.input);
    this.colorScheme = new ColorSchemeWatcher(root, this, (theme) => {
      this.dispatchEvent(new CustomEvent('uw-theme-change', { detail: { theme } }));
    });
    this.bindEvents();
  }

  // ───────────────────────── painéis laterais do hospedeiro ─────────────────────────

  /** Envoltório de um slot de painel lateral (part = nome do slot). */
  private makeSideSlot(name: 'side' | 'side-start'): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'uw-side';
    wrap.setAttribute('data-side', name);
    wrap.setAttribute('part', name);
    wrap.setAttribute('data-empty', '');
    const slot = document.createElement('slot');
    slot.setAttribute('name', name);
    wrap.appendChild(slot);
    return wrap;
  }

  /** Mede barras e painéis: altura do painel (entre as barras) e as larguras que ele
   *  tira das páginas; largura mudou → o Modo de Leitura/Web refazem o ajuste. */
  private measureSides(): void {
    const top = this.topbarEl.offsetHeight, bottom = this.bottombarEl.offsetHeight;
    this.mainEl.style.setProperty('--uw-top-h', `${top}px`);
    this.mainEl.style.setProperty('--uw-side-h', `${Math.max(0, this.clientHeight - top - bottom)}px`);
    const start = this.sideStartEl.offsetWidth, end = this.sideEl.offsetWidth;
    this.sideStartEl.toggleAttribute('data-empty', start === 0);
    this.sideEl.toggleAttribute('data-empty', end === 0);
    if (start === this.sideWidths.start && end === this.sideWidths.end) return;
    this.sideWidths = { start, end };
    this.dispatchEvent(new CustomEvent('uw-side-resize', { detail: { start, end } }));
    if (this.view === 'read') this.handleWindowResize();
  }

  private observeSides(): void {
    if (this.sideObserver || typeof ResizeObserver === 'undefined') return;
    this.sideObserver = new ResizeObserver(() => this.measureSides());
    for (const el of [this, this.topbarEl, this.bottombarEl, this.sideStartEl, this.sideEl]) this.sideObserver.observe(el);
    this.measureSides();
  }

  /** @internal Larguras (px) dos painéis laterais do hospedeiro: início e fim (0 = vazio/oculto). */
  sidePanelWidths(): { start: number; end: number } { return { ...this.sideWidths }; }

  /** Largura visível para as páginas: a do elemento sem os painéis laterais do hospedeiro. */
  private pagesViewportWidth(): number {
    return Math.max(0, (this.clientWidth || 1200) - this.sideWidths.start - this.sideWidths.end);
  }

  /** @internal O evento veio de dentro de um painel lateral do hospedeiro (slot side/side-start)? */
  isSidePanelEvent(e: Event): boolean {
    const path = e.composedPath();
    return path.includes(this.sideEl) || path.includes(this.sideStartEl);
  }

  // ───────────────────────── claro/escuro ─────────────────────────

  private readonly colorScheme: ColorSchemeWatcher;
  /** modo escolhido no menu das barras (Ver › Tema); o atributo `theme` vence */
  private uiColorMode: string | null = null;

  /**
   * Tema efetivo da interface ('light' | 'dark'): o `color-scheme` do contexto
   * (herdado da página — `.u-dark`/`.u-light` do @universal-material, `light dark`
   * segue o SO, sem nada = claro) ou o que `theme="light|dark"` força. Muda em
   * tempo real e avisa com `uw-theme-change` ({ theme }).
   */
  get effectiveTheme(): ColorScheme {
    return this.colorScheme.connected ? this.colorScheme.scheme : this.colorScheme.refresh();
  }

  /** @internal barras: a escolha do menu Ver › Tema (null = herdar o contexto). */
  setUiColorMode(mode: string | null): void {
    this.uiColorMode = mode;
    this.applyColorScheme();
  }

  /** `theme` (ou a escolha do menu) → `color-scheme` no host; `auto`/ausente herda. */
  private applyColorScheme(): void {
    // como o modo das barras: atributo válido manda; senão a escolha do menu.
    // `black` (Escuro total, das barras) também é escuro
    const attr = this.getAttribute('theme');
    const m = attr === 'black' || themeMode(attr) !== 'auto' || attr === 'auto' ? attr : this.uiColorMode;
    forceColorScheme(this.shadowRoot!, m === 'black' ? 'dark' : themeMode(m) === 'auto' ? null : themeMode(m) as ColorScheme);
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }

  // ─────────────────────── chrome (barras) ───────────────────────

  static get observedAttributes(): string[] {
    return ['topbar', 'bottombar', 'toolbar', 'ribbon-engine', 'ribbon-look', 'lang', 'nospellcheck', 'spellcheck-url', 'spellcheck-languages', 'spellcheck-default-lang', 'hidden-commands', 'theme', 'formatting-policy', 'link-schemes'];
  }

  // ─────────── the engine (Rust only; record core/docs/modules/uo-bindings.md "Write Rust-only (as built)") ───────────

  private static engineSource: UniversalWriteEngineSource | undefined;

  /**
   * Where the engine's .wasm comes from (without this, `chunks/uo-write-editor.wasm` next to the package). One module per
   * page: the first load wins.
   */
  static configureEngine(source: UniversalWriteEngineSource): void {
    UniversalWriteElement.engineSource = source;
  }

  /** The element's Rust engine (null until the module is ready). */
  private rust: import('./rust-engine.js').RustEditor | null = null;
  /** The document API's implementation (`rust-engine.ts` `engineImpl`): null until the engine is ready. */
  private impl: import('./rust-engine.js').EngineImpl | null = null;
  private static rustStats: (() => unknown) | null = null;
  /** The load asked for before the engine was ready (the last one wins): it runs when the engine is. */
  private queuedLoad: { name: string; args: unknown[] } | null = null;
  private readyWaiters: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  /** Why the engine could not start (the last attempt); null when it did or has not been tried. */
  private engineFailure: Error | null = null;


  /** Memory and handles of the page's engine (null before the first element started it). */
  static engineStats(): unknown {
    return UniversalWriteElement.rustStats?.() ?? null;
  }

  /** True once the engine is ready and the first document is open (`uw-ready` has been dispatched). */
  get ready(): boolean {
    return this.initialized;
  }

  /**
   * Resolves when the engine is ready and the first document is open (the moment `uw-ready` is dispatched); rejects with the
   * engine's failure (no WebAssembly, the module could not be loaded), which is also the `uw-engine-error` event.
   */
  whenReady(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    if (this.engineFailure && !this.initialization) return Promise.reject(this.engineFailure);
    return new Promise((resolve, reject) => { this.readyWaiters.push({ resolve, reject }); });
  }

  /**
   * The document API runs in the engine: every public method of the document calls its implementation here. Before the
   * engine is ready, a load (`load`, `loadDocx`, `loadOdt`, `newDocument`) is queued and runs when it is (the last one
   * wins); any other call throws.
   */
  private ex(name: string, args: ArrayLike<unknown>): any {
    const impl = this.impl;
    if (!impl) {
      if (QUEUED_LOADS.has(name)) {
        this.queuedLoad = { name, args: Array.from(args) };
        return undefined;
      }
      throw new Error(`<universal-write>: ${name}() was called before the editing engine is ready (await element.whenReady())`);
    }
    const f = impl(name);
    if (!f) throw new Error(`<universal-write>: ${name}() has no engine implementation`);
    return f.apply(this, args as unknown[]);
  }

  /** `ex` for the element's own calls (repaint, caret, hit tests…): nothing to do before the engine is ready. */
  private exq(name: string, args: ArrayLike<unknown>): any {
    return this.impl ? this.ex(name, args) : undefined;
  }

  private async startRust(): Promise<void> {
    if (typeof WebAssembly === 'undefined' && UniversalWriteElement.engineSource?.js === undefined) throw new EngineStartError('no-webassembly', '<universal-write>: this browser has no WebAssembly (the editing engine needs it)');
    let m: typeof import('./rust-engine.js');
    try {
      m = await import('./rust-engine.js');
      UniversalWriteElement.rustStats = m.engineStats;
      const editor = await m.startRustEditor(this, () => UniversalWriteElement.engineSource);
      this.rust = editor;
      this.impl = m.engineImpl(editor);
    } catch (error) {
      throw new EngineStartError('load', `<universal-write>: the editing engine could not be loaded: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    // wave B (W3): the shell's font registry asks the module for glyph ids (shell-font.ts)
    const ck = await import('./rust-chrome-kit.js');
    this.shellGlyphs = (bytes, cps) => ck.chromeBinding(this)?.glyphIds(bytes, cps) ?? null;
  }

  /** The engine did not start: the visible message, the `uw-engine-error` event, the waiters of `whenReady()`. */
  private reportEngineFailure(error: unknown): void {
    const e = error instanceof Error ? error : new Error(String(error));
    this.engineFailure = e;
    const reason = e instanceof EngineStartError ? e.reason : 'load';
    showEngineError(this.container, uiLang(this), reason);
    this.dispatchEvent(new CustomEvent('uw-engine-error', { detail: { reason, error: e } }));
    for (const w of this.readyWaiters.splice(0)) w.reject(e);
  }


  attributeChangedCallback(name: string): void {
    // theme="light|dark" força o color-scheme; auto/ausente herda o do contexto
    if (name === 'theme') this.applyColorScheme();
    // lang: idioma da interface (barras); sem ele, o do navegador — inglês por padrão
    // toolbar="compact|ribbon": estilo da barra superior (compacta é o padrão)
    if (name === 'formatting-policy' && !this.policyFromProperty) this.policyChanged();
    // link-schemes: what the engine's paste lets in (the dialog and the API check here, `checkLinkAddress`)
    if (name === 'link-schemes' && this.linkSchemeList === undefined) this.exq('syncLinkSchemes', []);
    if ((name === 'topbar' || name === 'bottombar' || name === 'toolbar' || name === 'ribbon-engine' || name === 'lang' || name === 'hidden-commands') && this.initialized) void this.updateChrome();
    // ribbon-look: o tema da ribbon desenhada; as barras ficam, só o desenho muda
    if (name === 'ribbon-look') this.chromeLook?.();
    // spellcheck-url: pasta com os pacotes do motor e dos dicionários (registro da página)
    if (name === 'spellcheck-url' || name === 'spellcheck-languages') this.applySpellcheckUrl();
  }

  /** Barra de ferramentas superior (única). */
  get topbar(): boolean { return this.hasAttribute('topbar'); }
  set topbar(v: boolean) {
    if (v) this.setAttribute('topbar', ''); else this.removeAttribute('topbar');
  }

  /** Visibilidade da barra inferior (status). */
  get bottombar(): boolean { return this.hasAttribute('bottombar'); }
  set bottombar(v: boolean) {
    if (v) this.setAttribute('bottombar', ''); else this.removeAttribute('bottombar');
  }

  private chromeLook: (() => void) | null = null;
  private chromeReq = 0;
  private unsubscribeLang: (() => void) | null = null;
  private chromeListenersBound = false;
  /** (Re)constrói as barras conforme os atributos topbar/bottombar. */
  private async updateChrome(): Promise<void> {
    const topbar = this.topbar;
    const bottombar = this.bottombar;
    if (!topbar && !bottombar) {
      this.topbarEl.replaceChildren();
      this.bottombarEl.replaceChildren();
      this.chromeSync = null;
      this.chromeNotice = null;
      this.chromeLook = null;
      return;
    }
    const req = ++this.chromeReq;
    const { setupChrome, prepareRibbonEngine, barKit } = await import('./chrome.js');
    // wave B (W3): the engine math of the galleries/previews comes from the kit of this element's engine (chrome-kit.ts)
    await (await import('./chrome-kit.js')).prepareChromeKit(this);
    // toolbar="ribbon": o desenho dela é do universal-ui; ribbon-engine="dom", ou uma página que não o roda, fica com a de DOM
    const ribbonEngine = await prepareRibbonEngine(this);
    if (req !== this.chromeReq) return; // superado por outra mudança
    const lang = uiLang(this);
    const handle = setupChrome(this, this.topbarEl, this.bottombarEl, { topbar, bottombar, lang, ribbonEngine, contributions: this.toolbarContributions(lang, barKit) });
    this.chromeSync = handle.sync;
    this.chromeNotice = handle.setNotice;
    this.chromeLook = handle.look;
    handle.setNotice(this.noticeState);
    if (!this.chromeListenersBound) {
      const relay = (): void => this.chromeSync?.();
      this.addEventListener('uw-zoom', relay);
      this.addEventListener('uw-change', relay);
      this.chromeListenersBound = true;
    }
  }

  // ───────────────────────── carga ─────────────────────────

  async connectedCallback(): Promise<void> {
    // plugins do register (conflito numa instância vira aviso: não interrompe a conexão)
    UniversalWriteElement.registry.connect(this);
    this.applyColorScheme();
    this.colorScheme.connect();
    window.addEventListener('resize', this.handleWindowResize);
    for (const t of ['mousedown', 'mouseup', 'click'] as const) window.addEventListener(t, this.swallowLongPressClick, true);
    this.observeSides();
    this.fontResolver.suggestBaseUrl(this.getAttribute('fonts'));
    this.unsubscribeFonts ??= this.fontResolver.onChange((families) => this.onFontsResolved(families));
    this.unsubscribeLang ??= onBrowserLangChange(() => { if (this.initialized && !this.hasAttribute('lang')) void this.updateChrome(); });
    if (this.initialized) this.startCaret();
    this.rust?.unpark();
    // reconectado: as barras voltam (no disconnect elas se desmontam inteiras)
    if (this.initialized && !this.chromeSync && (this.topbar || this.bottombar)) void this.updateChrome();
    // a failed start is reported by the element itself (the message, `uw-engine-error`); initialize() rejects for its caller
    if (!this.hasAttribute('manual-init')) await this.initialize().catch((e: unknown) => { if (e !== this.engineFailure) throw e; });
  }

  disconnectedCallback(): void {
    this.rust?.park();
    UniversalWriteElement.registry.disconnect(this);
    this.colorScheme.disconnect();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
    window.removeEventListener('resize', this.handleWindowResize);
    this.cancelQueuedRefresh();
    for (const t of ['mousedown', 'mouseup', 'click'] as const) window.removeEventListener(t, this.swallowLongPressClick, true);
    this.sideObserver?.disconnect();
    this.sideObserver = null;
    window.clearInterval(this.caretTimer);
    this.caretTimer = 0;
    // barras: tira intervalos e ouvintes em document/window (o elemento pode ser coletado)
    if (this.chromeSync) {
      this.chromeLook = null;
      this.chromeSync = null;
      this.chromeNotice = null;
      void import('./chrome.js').then((m) => { if (!this.isConnected) m.teardownChrome(this); });
    }
  }

  /**
   * Inicializa o componente. Com fonts + document em memória, não executa
   * nenhum fetch e funciona em apps estáticos, Electron e WebViews offline.
   */
  async initialize(options: UniversalWriteInitializeOptions = {}): Promise<void> {
    if (this.initialized) return;
    if (!this.initialization) {
      this.initialization = this.initializeInternal(options).catch((error: unknown) => {
        this.initialization = null;
        throw error;
      });
    }
    await this.initialization;
  }

  private async initializeInternal(options: UniversalWriteInitializeOptions): Promise<void> {
    const suppliedFonts = options.fonts ?? this.fontAssets;
    const assets = suppliedFonts ?? await this.fetchDefaultFontAssets();
    await this.installFontAssets(assets);
    try {
      await this.startRust();
    } catch (error) {
      this.reportEngineFailure(error);
      throw error;
    }

    // a load asked for before the engine was ready wins over the element's own document
    const queued = this.queuedLoad;
    this.queuedLoad = null;
    const source = options.document ?? this.documentSource;
    if (queued) this.ex(queued.name, queued.args);
    else if (source) this.loadDocumentSource(source);
    else {
      const src = this.getAttribute('src');
      if (src) {
        const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
        this.loadDocx(bytes);
      } else this.newDocument();
    }

    this.initialized = true;
    if (this.isConnected) this.startCaret();
    if (this.topbar || this.bottombar) void this.updateChrome();
    this.engineFailure = null;
    this.dispatchEvent(new CustomEvent('uw-ready', {
      detail: { offline: suppliedFonts !== undefined, plugins: this.pluginIds() },
    }));
    for (const w of this.readyWaiters.splice(0)) w.resolve();
  }

  private loadDocumentSource(source: UniversalWriteDocumentSource): void {
    // bytes em memória vêm do hospedeiro: editável por padrão, como load()
    const opts = { protected: source.protected ?? false };
    if ((source.format ?? 'docx') === 'odt') {
      this.loadOdt(source.bytes, opts);
    } else {
      this.loadDocx(source.bytes, opts);
    }
  }

  /**
   * A font of the shell's registry: a `ShellFont` (the bytes, and the glyph ids from the session module when asked: the
   * registry only answers `canvasFont`/`markerPreview` — wave B, W3).
   */
  private layoutFont(bytes: Uint8Array): ShellFont {
    return new ShellFont(bytes, () => this.shellGlyphs);
  }
  /** the session module's glyph lookup (set when the engine starts) */
  private shellGlyphs: ((bytes: Uint8Array, cps: readonly number[]) => number[] | null) | null = null;

  private async installFontAssets(assets: readonly UniversalWriteFontAsset[]): Promise<void> {
    const sets: Record<string, Partial<Record<FontVariant, ShellFont>>> = {};
    this.fontBytes = {};
    for (const asset of assets) {
      const bytes = asset.data instanceof Uint8Array
        ? asset.data
        : new Uint8Array(asset.data);
      const weight = asset.weight ?? (asset.variant === 'bold' || asset.variant === 'boldItalic' ? '700' : '400');
      const style = asset.style ?? (asset.variant === 'italic' || asset.variant === 'boldItalic' ? 'italic' : 'normal');
      const faceBytes = bytes.slice().buffer;
      const face = new FontFace(asset.family, faceBytes, { weight, style });
      document.fonts.add(await face.load());
      this.loadedFamilyNames.add(asset.family);
      const font = this.layoutFont(bytes);
      (sets[asset.family] ??= {})[asset.variant] = font;
      this.fontFiles.set(font, { name: asset.family, bytes });
      (this.fontBytes[asset.family] ??= {})[asset.variant] = bytes;
    }
    const def = sets[DEFAULT_FONT];
    if (!def?.regular || !def.bold || !def.italic || !def.boldItalic) {
      throw new Error(`initialize(): provide the four ${DEFAULT_FONT} font variants`);
    }
    this.fonts = new Registry(sets);
  }

  private async fetchDefaultFontAssets(): Promise<UniversalWriteFontAsset[]> {
    const fontsBase = this.getAttribute('fonts') ?? '';
    const files: [string, string, FontVariant][] = [
      // PADRÃO (open, sempre versionada) — Liberation Sans
      [DEFAULT_FONT, 'liberationsans-regular.ttf', 'regular'],
      [DEFAULT_FONT, 'liberationsans-bold.ttf', 'bold'],
      [DEFAULT_FONT, 'liberationsans-italic.ttf', 'italic'],
      [DEFAULT_FONT, 'liberationsans-bolditalic.ttf', 'boldItalic'],
      // Proprietárias — OPCIONAIS: presentes só no dev local; puladas (404) na
      // build/CI e em produção, onde tudo cai no fallback Liberation Sans.
      ['Aptos', 'aptos-regular.ttf', 'regular'],
      ['Aptos', 'aptos-bold.ttf', 'bold'],
      ['Aptos', 'aptos-italic.ttf', 'italic'],
      ['Aptos', 'aptos-bolditalic.ttf', 'boldItalic'],
      ['Calibri', 'calibri.ttf', 'regular'],
      ['Calibri', 'calibrib.ttf', 'bold'],
      ['Calibri', 'calibrii.ttf', 'italic'],
      ['Calibri', 'calibriz.ttf', 'boldItalic'],
    ];
    const assets = await Promise.all(files.map(async ([family, file, variant]) => {
      const resp = await fetch(`${fontsBase}/${file}`).catch(() => null);
      if (!resp?.ok) return null; // fonte ausente (ex.: proprietária no CI): pula
      const data = new Uint8Array(await resp.arrayBuffer());
      // 200 que não é fonte (o fallback HTML de uma SPA para o arquivo que não existe): ausente
      if (!isFontFile(data)) return null;
      return { family, variant, data };
    }));
    return assets.filter((a) => a !== null) as UniversalWriteFontAsset[];
  }

  /** Instala um plugin na instância (sem registro global e sem backend). */
  use(plugin: UniversalWritePlugin): void {
    if (!plugin.id.trim()) throw new Error('plugin.id is required');
    if (this.plugins.has(plugin.id)) throw new Error(`plugin already installed: ${plugin.id}`);
    for (const renderer of plugin.inlineRenderers ?? []) {
      if (!/^[a-zA-Z0-9._-]+$/.test(renderer.type)) {
        throw new Error(`invalid inline type: ${renderer.type}`);
      }
      const current = this.inlineRenderers.get(renderer.type);
      if (current) {
        throw new Error(`inline "${renderer.type}" already registered by ${current.owner}`);
      }
    }
    this.plugins.set(plugin.id, plugin);
    for (const renderer of plugin.inlineRenderers ?? []) {
      this.inlineRenderers.set(renderer.type, { owner: plugin.id, renderer });
    }
    try {
      const cleanup = plugin.setup?.({ editor: this });
      if (cleanup) this.pluginCleanups.set(plugin.id, cleanup);
    } catch (error) {
      this.plugins.delete(plugin.id);
      for (const [type, entry] of this.inlineRenderers) {
        if (entry.owner === plugin.id) this.inlineRenderers.delete(type);
      }
      throw error;
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    this.dispatchEvent(new CustomEvent('uw-plugin-added', { detail: { id: plugin.id } }));
  }

  /** Remove o plugin e seus renderers; o conteúdo permanece com fallback textual. */
  unuse(id: string): boolean {
    const plugin = this.plugins.get(id);
    if (!plugin) return false;
    try {
      this.pluginCleanups.get(id)?.();
    } finally {
      this.pluginCleanups.delete(id);
      this.plugins.delete(id);
      for (const [type, entry] of this.inlineRenderers) {
        if (entry.owner === id) this.inlineRenderers.delete(type);
      }
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    this.dispatchEvent(new CustomEvent('uw-plugin-removed', { detail: { id } }));
    return true;
  }

  pluginIds(): string[] { return [...this.plugins.keys()]; }

  /** Contribuições dos plugins para as barras: encanamento interno da montagem
   *  (vai para o chrome pelas opções de setupChrome — não é API do elemento).
   *  Plugin que falha fica de fora (com aviso) — não derruba a barra inteira. */
  private toolbarContributions(lang: UiLang, ui: UniversalWriteBarKit): BarContribution[] {
    const out: BarContribution[] = [];
    // o kit põe o idioma da interface nos rótulos { en, pt, es } (o host pode passar outro)
    const kit: UniversalWriteBarKit = { ...ui, createBarButton: (o) => ui.createBarButton({ lang, ...o }) };
    for (const plugin of this.plugins.values()) {
      if (!plugin.toolbar) continue;
      try { out.push(plugin.toolbar({ editor: this, lang, theme: this.effectiveTheme, ui: kit })); } catch (e) {
        console.warn(`[universal-write] plugin "${plugin.id}": toolbar failed`, e);
      }
    }
    return out;
  }

  private hiddenCommandList: readonly string[] | null = null;

  /**
   * Faixa de aviso do hospedeiro, ENTRE a linha de título/menus e as ferramentas
   * (compacta: antes da linha de ferramentas; ribbon: antes das guias), como os
   * avisos de armazenamento do Google Docs. O elemento entra na barra (shadow
   * root) e herda o tema — claro/escuro, `accent`/cor única e a fonte da barra;
   * para botões com o visual da barra, use o kit (`plugin.toolbar` → `ctx.ui`, ou
   * `loadBarKit()`). Fica visível também na leitura (`view="read"`) e sobrevive à
   * troca de barra (`toolbar="compact|ribbon"`) e de idioma. Só aparece com
   * `topbar`. `null` tira o aviso.
   */
  setNotice(el: HTMLElement | null, options: UniversalWriteNoticeOptions = {}): void {
    this.noticeState = el ? { el, tone: options.tone ?? 'info' } : null;
    this.chromeNotice?.(this.noticeState);
  }

  /** Elemento do aviso atual ({@link setNotice}), ou null. */
  get notice(): HTMLElement | null { return this.noticeState?.el ?? null; }

  /**
   * As partes do documento aberto cujo texto danificado (UTF-8 inválido) foi lido com U+FFFD (gate SEC2, 2ª rodada); [] num
   * arquivo são. O Word recusaria o arquivo; o editor abre, mostra o aviso de recuperação na faixa de avisos (se o host não
   * tiver um aviso seu ali) e despacha `uw-text-recovered` (`detail: { parts }`).
   */
  recoveredParts: readonly string[] = [];

  /** O documento aberto tinha texto danificado que foi recuperado ({@link recoveredParts}). */
  get recovered(): boolean { return this.recoveredParts.length > 0; }

  /**
   * Ids ocultos nas barras, menus, menu de contexto e atalhos — comandos
   * (`new`, `open`, `print`…), menus (`file`), grupos e guias. Atributo
   * `hidden-commands` (separado por vírgula ou espaço) ou esta propriedade.
   * O equivalente ao `toolbar.removeItems` do CKEditor.
   */
  get hiddenCommands(): readonly string[] {
    return this.hiddenCommandList ?? parseIdList(this.getAttribute('hidden-commands'));
  }

  set hiddenCommands(ids: readonly string[]) {
    this.hiddenCommandList = [...ids];
    if (this.initialized) void this.updateChrome();
  }

  // ───────────────────── arquivos soltos ─────────────────────

  /** `nofiledrop`: o editor não abre nem insere arquivos soltos (o `uw-file-drop` continua). */
  get fileDropDisabled(): boolean { return this.hasAttribute('nofiledrop'); }
  set fileDropDisabled(v: boolean) { if (v) this.setAttribute('nofiledrop', ''); else this.removeAttribute('nofiledrop'); }

  /**
   * Arquivos soltos sobre o elemento. Primeiro o `uw-file-drop` (cancelável,
   * `detail.files`): `preventDefault()` = o hospedeiro cuida (ex.: trocar o
   * documento depois de confirmar). Sem cancelar e sem `nofiledrop`: imagens
   * entram no ponto onde caíram (se a política de formatação permite imagens e o
   * documento é editável); outro arquivo segue para as barras (abrir .docx).
   * Devolve true quando o evento deve seguir para as barras.
   */
  private handleFileDrop(files: File[], e: MouseEvent): boolean {
    if (!files.length) return false;
    const ev = new CustomEvent('uw-file-drop', { detail: { files, clientX: e.clientX, clientY: e.clientY }, cancelable: true });
    if (!this.dispatchEvent(ev) || this.fileDropDisabled) return false;
    const IMG = /^image\/(png|jpeg|gif|bmp|webp)$/;
    if (!files.every((f) => IMG.test(f.type))) return true;
    const rp = this.resolvedFormattingPolicy();
    if ((rp && !rp.allows('images')) || !this.rust || this.locked() || this.view === 'read') return false;
    // the drop point in the edit scope (the engine's hit test), or the selection as it is
    const at = this.rust.frontApi().hitAt(e);
    if (at) this.setSelection(at, at);
    void (async () => {
      for (const f of files) await this.insertImage(new Uint8Array(await f.arrayBuffer()), f.type.slice(6).replace('jpeg', 'jpg'));
      this.onSelectionChange?.(); this.chromeSync?.();
    })();
    return false;
  }

  // ───────────────────── política de formatação ─────────────────────
  private policyValue: FormattingPolicy | null = null;
  private policyFromProperty = false;
  private policyResolved: ResolvedPolicy | null | undefined;

  /**
   * Política de formatação do hospedeiro (formatting-policy.ts): o que o usuário
   * pode formatar. Fora dela, comandos, menus, galerias, diálogos e atalhos somem,
   * a API recusa e o colar converte; o que já está no documento fica (carregar e
   * salvar não filtram). `null` = sem política. Atributo `formatting-policy` com o
   * nome de um preset (`template-document`); a propriedade, uma vez definida, manda.
   */
  get formattingPolicy(): FormattingPolicy | null {
    if (this.policyFromProperty) return this.policyValue;
    return FORMATTING_POLICY_PRESETS[this.getAttribute('formatting-policy') ?? ''] ?? null;
  }

  set formattingPolicy(p: FormattingPolicy | null) {
    this.policyValue = p ?? null;
    this.policyFromProperty = true;
    this.policyChanged();
  }

  /** A política normalizada em vigor (null = sem política). Uso das barras e das guardas da API. */
  resolvedFormattingPolicy(): ResolvedPolicy | null {
    if (this.policyResolved === undefined) this.policyResolved = resolvePolicy(this.formattingPolicy);
    return this.policyResolved;
  }

  private policyChanged(): void {
    this.policyResolved = undefined;
    this.policyVersion++;
    if (this.initialized) void this.updateChrome();
    // the engine applies it too: its paste, list levels and guards (rust-engine.ts `syncFormattingPolicy`)
    this.exq('syncFormattingPolicy', []);
    this.dispatchEvent(new CustomEvent('uw-formatting-policy-change', { detail: { policy: this.formattingPolicy } }));
  }

  private policyVersion = 0;

  /** The `linkSchemes` property's list (undefined = the attribute rules). */
  private linkSchemeList: readonly string[] | null | undefined;

  /**
   * The schemes allowed in the hyperlinks inserted by the Link dialog, by the API or pasted (`http`, `https`, `mailto`…):
   * the `link-schemes` attribute (comma- or space-separated) or this property. Null/absent = no restriction (as always, links
   * to files too); with a list, an address without a scheme becomes `mailto:` (e-mail) or `http://` (web address) and the rest
   * is refused. `javascript:`, `vbscript:`, `data:` and `blob:` never go in.
   */
  get linkSchemes(): readonly string[] | null {
    return this.linkSchemeList !== undefined ? this.linkSchemeList : parseLinkSchemes(this.getAttribute('link-schemes'));
  }

  set linkSchemes(schemes: readonly string[] | null) {
    this.linkSchemeList = schemes ? parseLinkSchemes(schemes.join(' ')) : null;
    this.exq('syncLinkSchemes', []);
  }

  /** The address of a link under `link-schemes` (ready to store) or why it is refused. */
  checkLinkAddress(address: string): LinkAddressResult {
    return normalizeLinkAddress(address, this.linkSchemes);
  }

  /** Chave de comparação (formatting-policy.ts) de um estilo do documento: pelo w:name
   *  interno em inglês ("heading 1" → heading1), senão pelo id. */
  styleKeyOf(id: string): string { return this.ex('styleKeyOf', arguments); }


  /** Insere um inline atômico na seleção atual. */
  insertCustomInline<T>(
    type: string,
    data: T,
    options: { fallbackText?: string } = {},
  ): void { return this.ex('insertCustomInline', arguments); }

  // ───────── Modo de Exibição Protegido (mecânica do app de referência) ─────────
  /** Arquivos abertos entram protegidos: leitura até "Habilitar Edição". */
  private protectedMode = false;

  isProtected(): boolean { return this.ex('isProtected', arguments); }

  enableEditing(): void { return this.ex('enableEditing', arguments); }

  /** Campos que podem referenciar outros componentes (TOC/PAGE/DATE...). */
  hasExternalFields(): boolean { return this.ex('hasExternalFields', arguments); }

  /** Edição bloqueada? (modo protegido ou visão de leitura) */
  private locked(): boolean {
    return this.protectedMode || this.view === 'read';
  }


  /**
   * Carrega um documento. Com format='auto' (padrão) detecta docx vs odt pelos
   * bytes. É a API única de carga (loadDocx/loadOdt são internos). Os bytes vêm
   * do hospedeiro, que já decidiu confiar neles: abre EDITÁVEL por padrão;
   * `{ protected: true }` abre em Modo Protegido (o atributo `src` e o Abrir da
   * barra continuam decidindo pelo Mark-of-the-Web / Documentos Confiáveis).
   */
  load(bytes: Uint8Array, format: FileFormat = 'auto', opts: { protected?: boolean } = {}): void { return this.ex('load', arguments); }


  /** Carrega um .docx (bytes). opts.protected = decisão pelo critério do
   *  app de referência: Mark-of-the-Web (Electron lê o Zone.Identifier real; browser usa
   *  Trusted Documents). Default: protegido (conservador) — load() e documentSource
   *  passam `false` explícito (bytes do hospedeiro). */
  loadDocx(bytes: Uint8Array, opts: { protected?: boolean } = {}): void { return this.ex('loadDocx', arguments); }


  /**
   * Carrega um .odt (OpenDocument Text). Não há pacote OOXML original — ao
   * salvar como .docx o pkg é criado do zero (DocxPackage.empty()).
   */
  loadOdt(bytes: Uint8Array, opts: { protected?: boolean } = {}): void { return this.ex('loadOdt', arguments); }

  /**
   * Salva/exporta o documento no formato pedido. Com format='auto' (padrão)
   * usa o formato originalmente carregado (docx ou odt). API única de saída —
   * retorna Uint8Array (docx/odt/pdf/xps) ou string (html/markdown). Gate W5: `pdf` takes `signal` and `monitor` (as `exportPdf`).
   */
  save(
    format: FileFormat = 'auto',
    opts: { images?: boolean; title?: string } & PdfExportOptions = {},
  ): Promise<Uint8Array | string> { return this.ex('save', arguments); }

  // ───────────────────────── fontes no arquivo ─────────────────────────

  /** Opção "incorporar fontes no arquivo" deste documento. */
  getFontEmbedding(): FontEmbeddingSettings { return this.ex('getFontEmbedding', arguments); }

  /** Muda a opção (vale no próximo salvar .docx; marca o documento como alterado). */
  setFontEmbedding(settings: Partial<FontEmbeddingSettings>): void { return this.ex('setFontEmbedding', arguments); }

  /**
   * Salva o .docx aplicando a opção de fontes (resolvedor único + gravação em
   * shared/fonts): ligada, acrescenta as famílias usadas que ainda não estão
   * no arquivo; desligada, tira as incorporadas — como o Word. O que ficou de
   * fora (fonte comum, licença, sem o arquivo) vai no evento
   * `uw-font-embedding` (detail: EmbeddingPlan resumido).
   */
  saveDocxWithFonts(): Promise<Uint8Array> { return this.ex('saveDocxWithFonts', arguments); }


  /** Documento novo como o Word grava um em branco: estilos (Normal, títulos,
   *  citações… e os latentes), tema do Office, configurações e A4 com margens
   *  3/2,5 cm (docx-core/blank.ts, medido no oráculo). O idioma do texto é o
   *  `spellcheck-default-lang`, quando dado (o Word grava o do idioma de edição). */
  newDocument(): void { return this.ex('newDocument', arguments); }

  setDarkPage(dark: boolean): void {
    this.pageDark = dark;
    this.classList.toggle('page-dark', dark); // fundo do desk (web/draft) segue a página
    this.refreshView();
    // refresh só repinta páginas RECÉM-alocadas. Trocar de tema afeta TODAS
    // as canvases já pintadas (texto, sombreado, bordas), então força repaint.
    this.paint();
  }


  editingHeaderFooter(): 'header' | 'footer' | null { return this.ex('editingHeaderFooter', arguments); }
  /** true quando o foco está DENTRO de uma caixa de texto. */
  editingTextbox(): boolean { return this.ex('editingTextbox', arguments); }

  enterHeaderFooter(kind: 'header' | 'footer', activePage = 0, silent = false): void { return this.ex('enterHeaderFooter', arguments); }

  exitHeaderFooter(silent = false, relayout = true): void { return this.ex('exitHeaderFooter', arguments); }


  /** Sai da edição da caixa (`silent`: sem rediagramar — desfazer/refazer, que
   *  rediagrama depois de restaurar). */
  exitTextbox(silent = false): void { return this.ex('exitTextbox', arguments); }


  // ───────────────────────── API pública ─────────────────────────

  setView(v: ViewMode): void { return this.ex('setView', arguments); }
  getView(): ViewMode { return this.view; }

  /** Nº de raias (páginas lado a lado) — escala com a largura: ~2 em 1440p,
   *  3 em 2560px, 4 em 4K. (largura-alvo por página ≈ 880px) */
  private readPagesPerView(): number {
    return Math.max(1, Math.round((this.pagesViewportWidth() || 1200) / 880));
  }
  /** Exibe só o bloco de N páginas a partir de readFirstPage; oculta as demais. */
  private applyReadSpread(): void {
    const n = this.readPagesPerView();
    const total = this.canvases.length;
    this.readFirstPage = Math.max(0, Math.min(this.readFirstPage, Math.max(0, total - 1)));
    const a = this.readFirstPage, b = a + n;
    this.canvases.forEach((c, i) => {
      const shown = i >= a && i < b;
      c.style.display = shown ? '' : 'none';
      c.classList.toggle('read-divider', shown && i > a); // divisor só ENTRE páginas (não na 1ª)
    });
  }
  /** Navega ±1 bloco (N páginas) no modo Leitura. */
  private nudgeRead(dir: 1 | -1): void {
    const n = this.readPagesPerView();
    const total = this.canvases.length;
    let next = this.readFirstPage + dir * n;
    if (next >= total) return;            // já no fim
    next = Math.max(0, next);
    if (next === this.readFirstPage) return;
    this.readFirstPage = next;
    this.scrollTop = 0;
    this.applyReadSpread();
    this.ensureVisiblePainted();
  }

  /** Zoom 10%–500%. anchorY (px do viewport): ponto que deve ficar parado. */
  setZoom(z: number, anchorY?: number): void {
    const clamped = Math.min(5, Math.max(0.1, z));
    if (clamped === this.zoom) return;
    const old = this.zoom;
    const anchor = anchorY ?? this.clientHeight / 2;
    const docY = this.scrollTop + anchor; // ponto do documento sob a âncora
    this.zoom = clamped;
    // o layout do motor não depende do zoom: só canvases/pintura
    this.refreshView();
    this.scrollTop = (docY * clamped) / old - anchor;
    this.dispatchEvent(new CustomEvent('uw-zoom', { detail: { zoom: clamped } }));
  }
  getZoom(): number { return this.zoom; }
  /** Zoom em que a página ocupa a largura visível (a "Largura da página" do Word);
   *  as barras o aplicam sozinhas no celular. Não muda o zoom: só o calcula. */
  pageWidthZoom(): number { return this.ex('pageWidthZoom', arguments); }
  toggleMarks(): boolean { this.showMarks = !this.showMarks; this.refreshView(); return this.showMarks; }

  /** Seleção atual do texto (parágrafo do corpo, ou do cabeçalho/caixa/célula em edição, e
   *  deslocamento em caracteres): âncora e foco. */
  getSelection(): { anchor: DocPosition; focus: DocPosition } {
    return { anchor: { ...this.selection.anchor }, focus: { ...this.selection.focus } };
  }

  /** Seleciona do `anchor` ao `focus` (sem `focus`: põe o cursor em `anchor`); as posições
   *  são limitadas ao texto existente. */
  setSelection(anchor: DocPosition, focus: DocPosition = anchor): void { return this.ex('setSelection', arguments); }

  getSelectionState(): { run: RunProps; para: ParaProps; view: ViewMode; marks: boolean; table: TableState | null } { return this.ex('getSelectionState', arguments); }

  toggleRunProp(key: 'bold' | 'italic' | 'underline' | 'strike' | 'doubleStrike' | 'allCaps' | 'smallCaps' | 'hidden'): void { return this.ex('toggleRunProp', arguments); }

  // ───────────────────────── Fonte: sublinhado, cores, maiúsculas ─────────────────────────
  // Regras medidas no Word (write/tools/home-lab; memórias word-underline-facts e word-home-font-facts).

  /** O estilo que o botão Sublinhado (Ctrl+U) aplica. */
  underlineButtonStyle(): UnderlineStyle { return this.ex('underlineButtonStyle', arguments); }

  /** Sublinhado da seleção (ou do que vai ser digitado): um dos 17 estilos do w:u ou 'none'.
   *  Escolher um estilo o torna o do botão. */
  setUnderline(style: UnderlineStyle | 'none'): void { return this.ex('setUnderline', arguments); }

  /** Botão Sublinhado (Ctrl+U): tira quando TODA a seleção já tem o estilo do botão; senão
   *  aplica esse estilo (medido: sobre duplo ou misto, o Word põe o simples). */
  toggleUnderline(style?: UnderlineStyle): void { return this.ex('toggleUnderline', arguments); }

  /** Cor do sublinhado: RRGGBB, cor do tema ({ themeColor, tint | shade }, como a paleta) ou
   *  null = Automática (a do texto). Texto sem sublinhado recebe o do botão. */
  setUnderlineColor(color: string | ThemeColorRef | null): void { return this.ex('setUnderlineColor', arguments); }


  /**
   * Formatação de caractere de uma vez (diálogo Fonte), num só passo de desfazer:
   * só os campos presentes mudam. Cores aceitam RRGGBB, cor do tema ou null (Automática).
   */
  // ───────────────────────── Efeitos de Texto e Tipografia (w14) ─────────────────────────
  // O XML segue o que o Word grava (write/tools/home-lab exp-effects*.ps1); o desenho usa os
  // efeitos em raster de @universal-office/drawingml (docx-layout textfx.ts).

  /** Efeitos e tipografia do cursor (o 1º caractere da seleção). */
  textEffects(): { fx?: TextEffects; ot?: OpenTypeProps } { return this.ex('textEffects', arguments); }

  /** Muda partes dos efeitos de texto da seleção (cada trecho mantém as outras): null
   *  tira a parte (Sem Contorno, Sem Sombra…). Um passo de desfazer. */
  setTextEffects(patch: { [K in keyof TextEffects]?: TextEffects[K] | null }): void { return this.ex('setTextEffects', arguments); }

  /** Um modelo da galeria Efeitos de Texto (substitui os efeitos; null = sem efeitos). */
  applyTextEffectPreset(index: number | null): void { return this.ex('applyTextEffectPreset', arguments); }

  /** Tipografia OpenType da seleção (ligaduras, números, conjuntos estilísticos,
   *  alternativas contextuais): null tira a opção. */
  setOpenType(patch: { [K in keyof OpenTypeProps]?: OpenTypeProps[K] | null }): void { return this.ex('setOpenType', arguments); }

  /** Cor da Fonte › Gradiente: da cor do texto (ou do tema) para a variação clara/escura
   *  na direção dada; null tira o degradê. */
  setTextGradient(v: { angleDeg: number; light: boolean } | null): void { return this.ex('setTextGradient', arguments); }


  setFontFormat(f: FontFormat): void { return this.ex('setFontFormat', arguments); }
  toggleVertAlign(kind: 'superscript' | 'subscript'): void { return this.ex('toggleVertAlign', arguments); }
  setFontSize(pt: number): void { return this.ex('setFontSize', arguments); }
  growFont(delta: number): void { return this.ex('growFont', arguments); }
  setFontFamily(name: string): void { return this.ex('setFontFamily', arguments); }

  /** Famílias de fonte JÁ carregadas (bundled + embedadas do doc), em ordem. */
  knownFontFamilies(): string[] { return this.ex('knownFontFamilies', arguments); }

  /** @internal the shell part of `knownFontFamilies` (called by the engine handler) */
  shellKnownFontFamilies(): string[] {
    return [...this.loadedFamilyNames].sort((a, b) => a.localeCompare(b));
  }

  /** True quando a lista de fontes do SO vem do host (sem gesto/permissão). */
  hasHostSystemFonts(): boolean {
    return this.fontResolver.hasHost;
  }

  /** Lista para o seletor: carregadas (bundled + embedadas) + as do resolvedor
   *  que o Write consegue usar COM o arquivo (host; Local Font Access se
   *  permitida; as abertas embarcadas e as que têm substituta). */
  async listAvailableFonts(): Promise<string[]> {
    const all = new Set<string>([...this.loadedFamilyNames, ...await this.fontResolver.listFamilies({ withFile: true })]);
    return [...all].sort((a, b) => a.localeCompare(b));
  }

  /** Pede a Local Font Access (Chromium) — CHAMAR NUM GESTO (ex.: abrir o
   *  seletor de fonte). Concedida, a lista ganha todas as fontes instaladas e
   *  as que estavam só pelo nome/substitutas passam a usar o arquivo real. */
  requestSystemFonts(): Promise<boolean> {
    return this.fontResolver.requestLocalAccess();
  }

  /** Resolve uma família (resolvedor único) — ao chegar, refaz layout e pintura. */
  async ensureFontLoaded(family: string): Promise<void> {
    if (!family || this.loadedFamilyNames.has(family)) return;
    await this.fontResolver.resolveWithFile([family]);
  }

  /** O resolvedor (re)resolveu famílias: atualiza as que este documento usa. */
  private onFontsResolved(families: string[]): void { return this.exq('onFontsResolved', arguments); }


  private cancelQueuedRefresh(): void {
    window.clearTimeout(this.refreshTimer);
  }
  /** Cor da fonte: RRGGBB, cor do tema ({ themeColor, tint | shade }, como a paleta) ou
   *  undefined = Automática. */
  setColor(color: string | ThemeColorRef | undefined): void { return this.ex('setColor', arguments); }
  setHighlight(name: string | undefined): void { return this.ex('setHighlight', arguments); }
  /** Limpar Toda a Formatação (Word: Selection.ClearFormatting): o trecho perde
   *  a formatação direta e o estilo de caractere; os parágrafos tocados voltam ao
   *  Normal sem formatação direta. No cursor: o parágrafo. */
  clearFormatting(): void { return this.ex('clearFormatting', arguments); }

  /**
   * Maiúsculas e Minúsculas (como o Word, medido): 'sentence' = Primeira letra da frase
   * em maiúscula (depois de . ! ?), o resto minúsculo; 'title' = Colocar Cada Palavra em
   * Maiúscula; 'toggle' = aLTERNAR; 'next' = Shift+F3 (sem minúsculas → minúsculas;
   * 1ª letra maiúscula → MAIÚSCULAS; senão frase, se há . ! ?, ou título). Mudar o caso
   * tira o "Todas em maiúsculas" (w:caps) do trecho.
   */
  changeCase(mode: 'upper' | 'lower' | 'sentence' | 'title' | 'toggle' | 'next'): void { return this.ex('changeCase', arguments); }

  setAlignment(a: 'left' | 'center' | 'right' | 'both'): void { return this.ex('setAlignment', arguments); }
  /**
   * Aplica hyperlink à seleção; sem seleção e com url, insere a url já linkada. Falso (sem efeito) quando o endereço é
   * recusado pela lista `link-schemes` (ver `checkLinkAddress`).
   */
  setLink(url: string | undefined): boolean {
    if (!url) return this.ex('setLink', [undefined]);
    const checked = this.checkLinkAddress(url);
    if (!checked.ok) return false;
    // the link is the normalized address; without a selection the address goes in as typed (trimmed)
    return this.ex('setLink', [checked.address, url.trim()]);
  }
  // ───────────────────────── listas (Marcadores, Numeração, Vários Níveis) ─────────────────────────
  // O word/numbering.xml é editado sem perdas por DocNumbering (numbering-store.ts); as regras
  // são as do Word medidas em write/tools/home-lab (exp-lists/listkeys/listcmds.ps1).


  /** Lista e nível do parágrafo do cursor (galerias e diálogos); null fora de lista. */
  listInfo(): ListInfo | null { return this.ex('listInfo', arguments); }

  /** Os modelos de uma biblioteca (galerias Marcadores, Numeração, Lista de Vários Níveis),
   *  no idioma da interface — os 9 níveis de cada um. */
  listLibrary(kind: 'bullet' | 'number' | 'multilevel'): ListLevelSpec[][] { return this.ex('listLibrary', arguments); }

  /** Listas usadas no documento (seções "Formatos do Documento" das galerias), na ordem. */
  documentLists(): DocumentListInfo[] { return this.ex('documentLists', arguments); }


  /**
   * Aplica um item da Biblioteca de Marcadores ('bullet') ou de Numeração ('number') à
   * seleção, como o Word (medido): seleção toda numa lista → o nível dela muda de formato
   * na lista inteira; senão lista nova (hybridMultilevel de 9 níveis) — ou a lista logo
   * acima, se tem o mesmo formato — e os parágrafos no estilo Normal passam a "Parágrafo
   * da Lista". `index` null = Nenhum (tira a lista).
   */
  applyListLibrary(kind: 'bullet' | 'number', index: number | null): void { return this.ex('applyListLibrary', arguments); }


  /** Tira a lista dos parágrafos da seleção (botão de novo, Nenhum): o número sai e o
   *  Parágrafo da Lista volta a Normal; estilo numerado (título vinculado) → numId 0. */
  removeList(): void { return this.ex('removeList', arguments); }


  /** Botões Marcadores/Numeração: liga com o último item da biblioteca usado; se toda a
   *  seleção já é lista desse tipo, tira. */
  toggleList(kind: 'bullet' | 'decimal'): void { return this.ex('toggleList', arguments); }

  /**
   * Lista de Vários Níveis da biblioteca: na lista atual troca os 9 níveis; senão lista
   * nova. Os modelos ligados a títulos (Artigo/Seção, 1 Título 1…) vão para os estilos
   * Título 1–9 (w:numPr no estilo, como o Word) e os parágrafos ficam com o título do nível.
   */
  applyMultilevelLibrary(index: number | null): void { return this.ex('applyMultilevelLibrary', arguments); }

  /** Aplica uma lista com estes níveis (galerias "Listas no Documento Atual" e "Usados
   *  Recentemente"): na lista do cursor troca os níveis; senão lista nova. */
  applyListLevels(levels: ListLevelSpec[]): void { return this.ex('applyListLevels', arguments); }


  /** Alterar Nível da Lista (0–8) dos itens da seleção (nível vinculado a estilo troca o estilo). */
  setListLevel(ilvl: number): void { return this.ex('setListLevel', arguments); }


  /**
   * Tab / Aumentar Recuo num item de lista (+1) e Shift+Tab / Diminuir Recuo (−1): o nível
   * muda; no 1º item da lista o Tab desloca a LISTA TODA até a próxima tabulação padrão
   * (medido: o número vai de 360 a 708). false se o cursor não está num item.
   */
  changeListLevel(delta: 1 | -1): boolean { return this.ex('changeListLevel', arguments); }

  /** Reiniciar em 1 (e Definir Valor › Iniciar nova lista): abstractNum novo (cópia, nsid
   *  novo) e w:num novo para o item e os seguintes da lista (medido: NumberingRestart). */
  restartNumbering(start?: number): void { return this.ex('restartNumbering', arguments); }

  /** Continuar Numeração: o item e os seguintes passam à lista anterior de mesmo formato.
   *  false se não há lista anterior compatível. */
  continueNumbering(): boolean { return this.ex('continueNumbering', arguments); }


  /** Estado do diálogo Definir Valor de Numeração no item do cursor (null em marcador). */
  numberingValueInfo(): { canContinue: boolean; value: number; numFmt: string } | null { return this.ex('numberingValueInfo', arguments); }

  /** Definir Valor de Numeração: 'new' = iniciar nova lista no valor; 'continue' = continuar
   *  a lista anterior (com `value`: w:num novo do mesmo abstract com w:startOverride). */
  setNumberingValue(o: { mode: 'new' | 'continue'; value?: number }): void { return this.ex('setNumberingValue', arguments); }

  /**
   * Definir Novo Marcador / Definir Novo Formato de Número: o nível do item (ou lista nova)
   * com o caractere do marcador, ou o formato e o texto do número, a formatação dele e o
   * alinhamento. Sem w:tplc (formato próprio, como o Word grava).
   */
  defineListLevel(o: ListLevelFormat): void { return this.ex('defineListLevel', arguments); }

  /**
   * Definir Nova Lista de Vários Níveis: os níveis dados (os que faltam ficam como estão) na
   * lista do cursor ('list', padrão) ou numa lista nova a partir do item ('forward'). Nível
   * vinculado a um estilo de título leva a lista para o estilo (como o Word).
   */
  defineMultilevelList(levels: ListLevelSpec[], o: { applyTo?: 'list' | 'forward' } = {}): void { return this.ex('defineMultilevelList', arguments); }

  /** Estilos de lista do documento (galeria Lista de Vários Níveis › Estilos de Lista). */
  listStylesInDocument(): { id: string; name: string; numId: number; levels: ListLevelSpec[] }[] { return this.ex('listStylesInDocument', arguments); }

  /**
   * Definir Novo Estilo de Lista (medido no Word: ls-define/ls-apply-template): w:style
   * w:type="numbering" baseado em Sem Lista, com o w:num do estilo no w:numPr, e o
   * w:abstractNum de vários níveis com w:styleLink (o modelo "1) a) i)" do Word, com os
   * níveis dados por cima). `apply` (padrão) aplica à seleção como a galeria. Devolve o styleId.
   */
  createListStyle(name: string, levels: ListLevelSpec[] = [], o: { apply?: boolean } = {}): string | undefined { return this.ex('createListStyle', arguments); }

  /** Aplica um estilo de lista à seleção (galeria): w:abstractNum só com w:numStyleLink
   *  (mesmo w:tmpl do estilo) + w:num novo; Normal → Parágrafo da Lista (medido). */
  applyListStyle(styleId: string): void { return this.ex('applyListStyle', arguments); }


  /** Modificar um estilo de lista: os níveis dados no w:abstractNum dele (todas as listas
   *  que o usam mudam, como no Word: ls-modify). */
  modifyListStyle(styleId: string, levels: ListLevelSpec[]): void { return this.ex('modifyListStyle', arguments); }


  indent(delta: 1 | -1): void { return this.ex('indent', arguments); }
  setLineSpacing(line: number): void { return this.ex('setLineSpacing', arguments); }
  // ───────────────────────── estilos ─────────────────────────
  // A folha (word/styles.xml) é editada sem perdas por DocStyles/styles.ts; o
  // modelo só leva styleId (parágrafo) e charStyle (run). Regras do Word medidas
  // no oráculo (write/tools/styles-oracle; memória word-styles-oracle-facts).

  /** Estilos da galeria/painel: definidos + latentes built-in, na ordem do Word
   *  (prioridade, nome). `filter`: 'gallery' (galeria), 'recommended' (padrão),
   *  'inUse', 'document' (definidos no arquivo) ou 'all'. */
  listStyles(filter: StyleFilter = 'recommended'): StyleInfo[] { return this.ex('listStyles', arguments); }

  /** Formatação EFETIVA de um estilo (cascata docDefaults → basedOn → estilo):
   *  fonte, tamanho, cor, alinhamento, espaçamentos… — miniaturas e diálogos. */
  styleFormatting(id: string): StyleLook | null { return this.ex('styleFormatting', arguments); }

  /** Formatação DIRETA da seleção (1º caractere + 1º parágrafo) no formato do
   *  diálogo de estilo — o ponto de partida de "Criar estilo". */
  selectionStyleFormat(): StyleFormat { return this.ex('selectionStyleFormat', arguments); }

  /** Fonte CSS com que a TELA desenha uma família (a mesma face do canvas: o
   *  arquivo da fonte ou a substituta métrico-compatível) — miniaturas de
   *  estilo e prévias. Família ainda não carregada é pedida ao resolvedor. */
  canvasFont(family: string, bold = false, italic = false): { family: string; weight: number; italic: boolean } {
    const css = this.faceOf(family, bold, italic)?.css;
    if (!css) void this.ensureFontLoaded(family);
    return css ?? { family: DEFAULT_FONT_CSS, weight: bold ? 700 : 400, italic };
  }

  /** Como a tela mostra um marcador/número (galerias e diálogos de lista): o texto na face
   *  com que o canvas o desenha; caractere de fonte de símbolo (F0xx) sem a fonte → o
   *  equivalente Unicode (a lista continua com o caractere e a fonte originais). */
  markerPreview(text: string, font?: string): { text: string; css: string } { return this.ex('markerPreview', arguments); }

  /** @internal the shell part of `markerPreview` (called by the engine handler) */
  shellMarkerPreview(text: string, font?: string): { text: string; css: string } {
    const cp = text.codePointAt(0) ?? 0;
    const pua = cp >= 0xf000 && cp <= 0xf0ff;
    const face = font ? this.faceOf(font, false, false) : null;
    const has = !!face && (face.font.glyphId(cp) !== 0 || (pua && face.font.glyphId(cp - 0xf000) !== 0));
    if (font && has) return { text, css: `"${this.canvasFont(font).family}"` };
    if (font) void this.ensureFontLoaded(font);
    const uni = pua || (font && /^(symbol|wingdings)$/i.test(font)) ? SYMBOL_UNICODE[`${(font ?? '').toLowerCase()}:${(cp & 0xff).toString(16)}`] : undefined;
    return { text: uni ?? (pua ? '•' : text), css: `"${this.canvasFont('Calibri').family}"` };
  }

  /** Versão da folha de estilos (muda a cada criar/modificar/excluir/desfazer). */
  stylesVersion(): number { return this.ex('stylesVersion', arguments); }

  /** Muda quando a lista de estilos pode ter mudado (folha, uso no documento, idioma). */
  stylesKey(): string { return this.ex('stylesKey', arguments); }

  /** Estilo de parágrafo e de caractere no cursor (ids). */
  currentStyles(): { paragraph: string; character?: string } { return this.ex('currentStyles', arguments); }

  /** Aplica um estilo como o Word (oráculo):
   *  - PARÁGRAFO: troca o estilo dos parágrafos da seleção, LIMPA a formatação
   *    direta de parágrafo e a de caractere UNIFORME no parágrafo; a parcial
   *    (uma palavra em negrito) fica;
   *  - CARACTERE: no trecho selecionado (no cursor, a palavra), tirando toda a
   *    formatação direta dele;
   *  - VINCULADO em parte de UM parágrafo: vale o par de caractere ("… Char").
   *  Estilo latente built-in entra no styles.xml com a definição do Word.
   *  `undefined` = Normal. */
  applyStyle(styleId: string | undefined): void { return this.ex('applyStyle', arguments); }


  /** Cria um estilo (padrão: VINCULADO, na galeria, baseado no estilo do
   *  parágrafo atual, com a formatação do 1º caractere/parágrafo da seleção —
   *  como "Criar um Estilo") e o aplica à seleção. Devolve o styleId (como o Word
   *  gera: o nome sem acentos/espaços) ou null se o nome já existe. */
  createStyle(opts: CreateStyleOptions & { fromSelection?: boolean; apply?: boolean }): string | null { return this.ex('createStyle', arguments); }

  /** Modifica um estilo — nome, baseado em, próximo, galeria, atualizar
   *  automaticamente e a formatação (`format`: valor = definir no estilo, null =
   *  herdar). O documento inteiro refaz o layout; um passo de desfazer. */
  modifyStyle(id: string, opts: ModifyStyleOptions): boolean { return this.ex('modifyStyle', arguments); }

  /**
   * "Definir como Padrão" do diálogo Fonte (medido: SetAsTemplateDefault grava a
   * fonte no rPr do estilo PADRÃO de parágrafo — o Normal —, não no w:docDefaults):
   * fonte, tamanho, estilo, cor e efeitos do diálogo entram no Normal.
   */
  setDefaultFont(f: FontFormat): boolean { return this.ex('setDefaultFont', arguments); }

  /** "Atualizar <estilo> para Corresponder à Seleção": a formatação direta do
   *  parágrafo atual (a de parágrafo e a de caractere uniforme) entra no estilo
   *  e sai do parágrafo. Padrão: o estilo do parágrafo atual. */
  updateStyleFromSelection(id?: string): boolean { return this.ex('updateStyleFromSelection', arguments); }

  /** Renomeia. Personalizado troca nome E styleId (o documento acompanha);
   *  built-in ganha um alias (w:aliases), como o Word. */
  renameStyle(id: string, name: string): boolean { return this.ex('renameStyle', arguments); }

  /** Exclui um estilo PERSONALIZADO: os parágrafos voltam ao Normal e os runs
   *  perdem o estilo de caractere (Word). Built-in não se exclui → false. */
  deleteStyle(id: string): boolean { return this.ex('deleteStyle', arguments); }

  /** Mostra (true) ou tira (false) o estilo da galeria (w:qFormat). */
  setStyleInGallery(id: string, on: boolean): void { return this.ex('setStyleInGallery', arguments); }

  /** Inspetor de Estilo: o estilo e a formatação DIRETA de parágrafo e de texto
   *  no cursor (só as propriedades presentes). */
  inspectStyle(): {
    paragraph: { id: string; name: string; direct: Partial<ParaProps> };
    text: { id: string; name: string; direct: Partial<RunProps> };
  } { return this.ex('inspectStyle', arguments); }

  /** Inspetor: "Redefinir para o estilo Normal de parágrafo" (mantém o direto). */
  clearParagraphStyle(): void { return this.ex('clearParagraphStyle', arguments); }
  /** Inspetor: limpar a formatação DIRETA de parágrafo (mantém o estilo). */
  clearParagraphFormatting(): void { return this.ex('clearParagraphFormatting', arguments); }
  /** Inspetor: limpar o estilo de CARACTERE (mantém o direto). No cursor: a palavra. */
  clearCharacterStyle(): void { return this.ex('clearCharacterStyle', arguments); }
  /** Inspetor: limpar a formatação DIRETA de caractere (mantém o estilo de
   *  caractere). No cursor: a palavra e o espaço depois (Word). */
  clearCharacterFormatting(): void { return this.ex('clearCharacterFormatting', arguments); }


  setShading(hex: string | undefined): void { return this.ex('setShading', arguments); }
  setCharSpacing(twips: number | undefined): void { return this.ex('setCharSpacing', arguments); }
  setSpecialIndent(kind: 'none' | 'firstLine' | 'hanging'): void { return this.ex('setSpecialIndent', arguments); }
  setIndentRight(twips: number | undefined): void { return this.ex('setIndentRight', arguments); }

  /** Pincel de Formatação: copia a formatação do cursor/seleção; `sticky` = duplo clique
   *  (fica ativo para vários trechos até Esc ou cancelFormatPainter). */
  copyFormat(sticky = false): void { return this.ex('copyFormat', arguments); }
  painterActive(): boolean { return this.ex('painterActive', arguments); }
  /** O pincel está travado (duplo clique)? */
  painterSticky(): boolean { return this.ex('painterSticky', arguments); }
  /** Desliga o pincel (Esc). */
  cancelFormatPainter(): void { return this.ex('cancelFormatPainter', arguments); }

  // localizar / substituir
  findNext(needle: string): boolean { return this.ex('findNext', arguments); }
  replaceAll(needle: string, replacement: string): number { return this.ex('replaceAll', arguments); }

  /** Texto plano da seleção (parágrafos separados por \n). */
  selectedText(): string { return this.ex('selectedText', arguments); }


  /** Caminho do documento no hospedeiro (Colar Vínculo grava o campo LINK com ele). */
  documentPath: string | undefined;


  /** Copia a seleção: texto p/ o sistema + cópia RICA interna (preserva origem). */
  copy(): Promise<void> { return this.ex('copy', arguments); }


  /** Recorta a seleção. */
  cut(): Promise<void> { return this.ex('cut', arguments); }
  // ───────────────────────── colar (Área de Transferência) ─────────────────────────
  // Opções de colagem medidas no Word (write/tools/home-lab exp-paste.ps1; memória
  // word-paste-facts): Manter Formatação Original, Mesclar Formatação, Manter Somente
  // Texto, Imagem; as de lista (Continuar Lista, Nova Lista, Mesclar/Não Mesclar).

  /** Padrões do Colar (Opções › Avançado do Word): no mesmo documento, entre documentos e
   *  de outros programas ('default' = o do Word para HTML: estilos do destino onde casam). */
  pasteDefaults: { within: PasteMode; between: PasteMode; other: PasteMode } = { within: 'keep', between: 'keep', other: 'default' };


  /** Colar (Ctrl+V / botão Colar): lê a área de transferência (texto, HTML, imagem) e cola
   *  com a opção pedida — sem ela, a padrão de cada origem. */
  paste(mode?: PasteMode): Promise<void> { return this.ex('paste', arguments); }


  /** Opções de colagem do que está na área de transferência agora (o botão e o menu Colar). */
  pasteOptions(d?: PasteData | null): { modes: PasteMode[]; list: ListPasteMode[]; current?: PasteMode; currentList?: ListPasteMode | null } { return this.ex('pasteOptions', arguments); }

  /** Refaz a última colagem com outra opção (botão Opções de Colagem: K, M, T, U; listas). */
  repaste(mode: PasteMode, list?: ListPasteMode): void { return this.ex('repaste', arguments); }

  /** Cola os dados com a opção pedida (sem ela, a padrão da origem). */
  pasteData(d: PasteData, mode?: PasteMode, list: ListPasteMode | null = null): void { return this.ex('pasteData', arguments); }

  /** Onde fica o botão Opções de Colagem: o canto do fim da colagem (coordenadas da tela). */
  pasteButtonRect(): { x: number; y: number } | null { return this.ex('pasteButtonRect', arguments); }

  /** Retângulo do cursor numa posição (coordenadas da tela); null fora da tela. */
  caretRectAt(pos: DocPosition): { x: number; y: number; h: number } | null { return this.ex('caretRectAt', arguments); }


  /** Há células copiadas (opções de colagem de tabela). */
  hasCellsClip(): boolean { return this.ex('hasCellsClip', arguments); }
  /** Colar sem formatação (Ctrl+Shift+V): Manter Somente Texto. */
  pastePlain(): Promise<void> { return this.ex('pastePlain', arguments); }


  // ───────── colar sob a política de formatação (formatting-policy.ts) ─────────


  /** Cola texto plano (\n divide parágrafos) HERDANDO a formatação do destino (props do caret). */
  pasteText(text: string): void { return this.ex('pasteText', arguments); }


  /**
   * Colar Especial (Ctrl+Alt+V): os formatos do que está na área de transferência, como
   * os do diálogo do Word (Texto Formatado (RTF), Texto não formatado, Imagem, Formato HTML,
   * Texto Unicode não formatado), e se dá para Colar Vínculo (a cópia é deste editor e o
   * documento de origem tem caminho no hospedeiro).
   */
  pasteSpecialFormats(): Promise<{ formats: PasteSpecialFormat[]; link: boolean; source: string }> { return this.ex('pasteSpecialFormats', arguments); }


  /** Cola no formato pedido do Colar Especial (com `link`: o campo LINK do Word, medido:
   *  special-link-rtf/-text — a origem ganha o indicador OLE_LINKn). */
  pasteSpecial(format: PasteSpecialFormat, o: { link?: boolean } = {}): Promise<void> { return this.ex('pasteSpecial', arguments); }


  // ── Área de Transferência do Office (painel: os 24 últimos itens copiados) ──

  /** Itens copiados (do mais novo ao mais antigo), com o texto para o painel. */
  clipboardItems(): { id: number; text: string; kind: 'text' | 'table' | 'drawing' | 'image'; at: number }[] { return this.ex('clipboardItems', arguments); }
  /** Cola um item do painel (como foi copiado). */
  pasteClipboardItem(id: number, mode?: PasteMode): void { return this.ex('pasteClipboardItem', arguments); }
  /** Colar Tudo: os itens, do mais antigo ao mais novo, em sequência. */
  pasteAllClipboardItems(): void { return this.ex('pasteAllClipboardItems', arguments); }
  removeClipboardItem(id: number): void { return this.ex('removeClipboardItem', arguments); }
  clearClipboardItems(): void { return this.ex('clearClipboardItems', arguments); }
  /** Avisa quando os itens mudam; devolve a função que para de avisar. */
  onClipboardChange(f: () => void): () => void { return this.ex('onClipboardChange', arguments); }
  toggleBorder(): void { return this.ex('toggleBorder', arguments); }
  setSpaceAfter(twips: number | undefined): void { return this.ex('setSpaceAfter', arguments); }
  setSpaceBefore(twips: number | undefined): void { return this.ex('setSpaceBefore', arguments); }

  /**
   * Configurar Página da seção do cursor (ou das seções que a seleção toca),
   * como as galerias Margens/Orientação/Tamanho. `applyTo` como no diálogo:
   * 'section' (padrão), 'document', 'forward' (quebra de seção "próxima página"
   * no cursor e a seção de depois muda) ou 'selection' (quebras "próxima página"
   * antes e depois da seleção). Mudar a orientação gira as margens (Word).
   */
  setPageSetup(opts: {
    orientation?: 'portrait' | 'landscape';
    size?: 'A4' | 'Letter';
    margins?: 'normal' | 'narrow' | 'wide';
    /** margens personalizadas em twips (sobrepõe o preset). */
    customMargins?: { top: number; right: number; bottom: number; left: number };
    /** Layout: início da seção (w:type) */
    sectionStart?: SectionType;
    /** Layout: alinhamento vertical (w:vAlign) */
    verticalAlignment?: 'top' | 'center' | 'both' | 'bottom';
    /** Layout › Números de Linha (diálogo) */
    lineNumbering?: LineNumberingOptions;
    applyTo?: SectionApplyTo;
  }): void { return this.ex('setPageSetup', arguments); }

  // ───────────────── bordas de página ─────────────────


  /** Bordas de página da seção do cursor (Bordas e Sombreamento › Borda da Página); null = nenhuma. */
  getPageBorders(): PageBorders | null { return this.ex('getPageBorders', arguments); }

  /**
   * Bordas de página (Caixa, Sombra, 3D, Personalizado): `null` = Nenhuma.
   * O Word grava a Caixa como `offsetFrom="page"` com 24 pt de cada lado e
   * linha simples de ½ pt; Sombra = `shadow` nos quatro lados.
   */
  setPageBorders(pb: PageBorders | null, applyTo: 'section' | 'document' = 'document'): void { return this.ex('setPageBorders', arguments); }

  // ───────────────── seções e colunas ─────────────────


  /**
   * Insere uma quebra de seção no cursor (com seleção: no início dela, sem
   * apagar o texto — Word). Divide o parágrafo; a seção nova (antes) é uma
   * cópia da seção do cursor e leva os cabeçalhos/rodapés; a de depois começa
   * pelo `type` (próxima página, contínua, página par/ímpar, próxima coluna).
   */
  insertSectionBreak(type: SectionType = 'nextPage'): void { return this.ex('insertSectionBreak', arguments); }

  /** Quebra de coluna (Ctrl+Shift+Enter): no meio do parágrafo ele é dividido e a
   *  quebra abre o de depois (Word); a seleção é substituída. */
  insertColumnBreak(): void { return this.ex('insertColumnBreak', arguments); }


  /**
   * Colunas da seção do cursor. Predefinição (galeria): 'one' | 'two' | 'three'
   * | 'left' | 'right' — com texto selecionado, valem só para ele (quebras
   * contínuas antes e depois, Word). Especificação (Mais Colunas): número,
   * espaço, larguras próprias, linha entre colunas, `applyTo` e
   * `startNewColumn` (com 'forward', a seção nova começa na próxima coluna).
   */
  setColumns(spec: ColumnPreset | (ColumnSpec & { applyTo?: SectionApplyTo; startNewColumn?: boolean })): void { return this.ex('setColumns', arguments); }

  /** A seção do cursor: posição, tipo de início, página e colunas. */
  getSection(): SectionInfo | null { return this.ex('getSection', arguments); }


  undo(): void { return this.ex('undo', arguments); }
  redo(): void { return this.ex('redo', arguments); }

  /**
   * Quebra de página no cursor (Ctrl+Enter), como o Word: num parágrafo PRÓPRIO
   * (estilo Normal) — no meio do parágrafo ele é dividido e a quebra vai entre as
   * metades; a seleção é substituída; o cursor vai ao início do parágrafo de
   * depois. Só no corpo (o Word recusa em cabeçalho/rodapé e divide a tabela).
   */
  insertPageBreak(): void { return this.ex('insertPageBreak', arguments); }

  /** Insere um CAMPO no caret (variáveis de cabeçalho/rodapé do app de referência).
   *  O texto é o token que o paint substitui por página; ao salvar vira
   *  fldSimple e o próprio app de referência passa a atualizá-lo. */
  insertField(kind: 'PAGE' | 'NUMPAGES' | 'DATE'): void { return this.ex('insertField', arguments); }


  // ───────────────── links e referências ─────────────────
  // Indicadores (marcas de largura zero nos runs — Run.bookmark), Referência
  // Cruzada (REF/PAGEREF/NOTEREF), legendas (SEQ/STYLEREF), índice de
  // ilustrações e sumário (campo TOC que atravessa parágrafos: Run.fieldBegin /
  // fieldEnd) e a atualização de campos (F9). Regras puras em references.ts;
  // fatos medidos em write/tools/refs-lab (memória word-refs-oracle-facts).


  /** Indicadores do documento (diálogo Indicador): nome, oculto e texto do trecho;
   *  `sort` 'name' (sem caixa, com acento — como o Word) ou 'location'. */
  getBookmarks(opts: { hidden?: boolean; sort?: 'name' | 'location' } = {}): BookmarkInfo[] { return this.ex('getBookmarks', arguments); }

  /** Algum indicador com este nome (sem diferenciar maiúsculas)? */
  hasBookmark(name: string): boolean { return this.ex('hasBookmark', arguments); }


  /**
   * Adiciona o indicador `name` na seleção (ou no cursor: indicador de ponto). Nome
   * repetido move o indicador (o Word não diferencia maiúsculas). false = nome
   * inválido (começa com letra; letras, dígitos e `_`; até 40) ou edição bloqueada.
   */
  insertBookmark(name: string): boolean { return this.ex('insertBookmark', arguments); }

  /** Exclui o indicador (o texto fica). */
  deleteBookmark(name: string): boolean { return this.ex('deleteBookmark', arguments); }

  /** Ir para: seleciona o trecho do indicador (o de ponto: o cursor nele). */
  goToBookmark(name: string): boolean { return this.ex('goToBookmark', arguments); }

  /** "Mostrar indicadores": colchetes cinza em volta dos trechos (I no de ponto) —
   *  só na tela, nunca no PDF/impressão. Sem argumento alterna. */
  showBookmarks(on?: boolean): boolean { return this.ex('showBookmarks', arguments); }
  bookmarksShown(): boolean { return this.ex('bookmarksShown', arguments); }

  /** O nome serve para um indicador (regras do Word: letra, letras/dígitos/_, até 40)? */
  validBookmarkName(name: string): boolean { return this.ex('validBookmarkName', arguments); }

  /** O que a Referência Cruzada pode inserir para o tipo (ordem do diálogo do Word). */
  crossReferenceKinds(type: CrossRefType): CrossRefKind[] { return this.ex('crossReferenceKinds', arguments); }

  /** Próximo número da legenda do rótulo (o diálogo Legenda mostra "Figura N"). */
  nextCaptionNumber(label: string): string { return this.ex('nextCaptionNumber', arguments); }

  /** Id no documento do estilo interno de nome canônico `name` ("table of figures",
   *  "caption", "Hyperlink"…), definido se faltar — para os diálogos (Modificar). */
  ensureBuiltinStyle(name: string): string { return this.ex('ensureBuiltinStyle', arguments); }


  // ── referência cruzada

  /**
   * Itens do diálogo Referência Cruzada para um tipo (como o Word os lista —
   * oráculo xr-items): títulos com recuo por nível, itens numerados com o número,
   * indicadores visíveis por nome, notas "marca  texto", legendas do rótulo.
   */
  getCrossReferenceItems(type: CrossRefType, label?: string): CrossRefItem[] { return this.ex('getCrossReferenceItems', arguments); }


  /**
   * Insere uma referência cruzada no cursor (diálogo Referência Cruzada): cria o
   * _Ref oculto no destino (título, item, legenda, nota) ou usa o indicador e
   * grava o campo como o Word (REF/PAGEREF/NOTEREF com \h, \r \n \w \d, \p, \f —
   * oráculo xr-*). `position` acrescenta " acima/abaixo" (REF \p) depois.
   */
  insertCrossReference(opts: CrossRefOptions): boolean { return this.ex('insertCrossReference', arguments); }


  // ── atualização de campos (F9)


  /**
   * Atualizar campos (F9 = os da seleção, como o Word; "Atualizar campos" = todos):
   * sumários e índices de ilustrações refeitos, fórmulas de tabela recalculadas e
   * o resultado em cache de REF/PAGEREF/NOTEREF/SEQ/STYLEREF. Devolve quantos mudaram.
   * `toc` = como atualizar os sumários: 'pages' (só os números de página, como a
   * pergunta do Word) ou 'all' (o índice inteiro).
   */
  updateFields(scope: 'selection' | 'all' = 'all', toc: 'pages' | 'all' = 'all'): number { return this.ex('updateFields', arguments); }


  // ── sumário e índice de ilustrações (o MESMO motor: campo TOC)


  /**
   * Insere o Índice de Ilustrações no cursor (diálogo Índice de Ilustrações):
   * `TOC \h \z \c "Figura"` com as opções do Word (sem rótulo \a; sem números \n;
   * sem alinhar \p " "; sem hiperlinks), _Toc ocultos nas legendas e o estilo
   * "Índice de ilustrações" no formato escolhido (oráculo tof-*).
   */
  insertTableOfFigures(opts: TableOfFiguresOptions): boolean { return this.ex('insertTableOfFigures', arguments); }


  /** Opções do índice de ilustrações onde está o cursor (ou do 1º) — o diálogo abre com elas. */
  getTableOfFiguresOptions(): TableOfFiguresOptions | null { return this.ex('getTableOfFiguresOptions', arguments); }

  /** Atualizar Tabela (grupo Legendas): o índice de ilustrações do cursor, ou todos. */
  updateTableOfFigures(): boolean { return this.ex('updateTableOfFigures', arguments); }

  /**
   * Atualizar Sumário, com a escolha da pergunta do Word: 'pages' refaz só os
   * números de página das entradas (o texto editado nelas fica e os _Toc são os
   * mesmos — oráculo bb-update-pages); 'all' refaz o índice inteiro com o mesmo
   * motor (entradas com hiperlink para _Toc novos e PAGEREF, estilos Sumário N —
   * bb-update-all). Vale para o sumário do cursor; fora de um, para todos os
   * campos TOC (sumários e índices de ilustrações).
   */
  updateToc(mode: 'pages' | 'all' = 'all'): boolean { return this.ex('updateToc', arguments); }

  // ── sumário (frente Sumário): galeria, Sumário Personalizado, Remover, Adicionar
  //    Texto, campos TC e o controle de conteúdo. Regras em toc.ts; fatos do Word
  //    em write/tools/toc-lab (memória word-toc-oracle-facts).


  /** Há sumário no documento (campo ou controle — o Manual não tem campo)? */
  hasTableOfContents(): boolean { return this.ex('hasTableOfContents', arguments); }

  /** O cursor está num sumário (campo ou controle)? */
  inTableOfContents(): boolean { return this.ex('inTableOfContents', arguments); }

  /** Modelos da galeria Sumário, com o nome no idioma da interface. */
  tocTemplates(): { id: TocTemplateId; name: string }[] { return this.ex('tocTemplates', arguments); }


  /**
   * Miniatura de um modelo da galeria Sumário (o motor desenha): o título e três
   * entradas com os estilos do documento (os que faltam, pela definição interna —
   * sem gravá-los no documento).
   */
  paintTocTemplate(id: TocTemplateId, canvas: HTMLCanvasElement, cssWidth: number): boolean { return this.ex('paintTocTemplate', arguments); }

  /**
   * Insere um modelo da galeria Sumário: o controle de conteúdo do sumário
   * (docPartGallery "Table of Contents", docPartUnique), o título no estilo
   * Cabeçalho do Sumário e o campo `TOC \o "1-3" \h \z \u` (ou as entradas do
   * Manual). Um sumário da galeria por documento: o que já houver é substituído.
   * Um passo de desfazer.
   */
  insertTocTemplate(id: TocTemplateId): boolean { return this.ex('insertTocTemplate', arguments); }

  /** Opções do sumário do cursor (ou do 1º) — o diálogo Sumário Personalizado abre com elas. */
  getTableOfContentsOptions(): TableOfContentsOptions | null { return this.ex('getTableOfContentsOptions', arguments); }

  /**
   * Sumário Personalizado: grava o campo com as opções do diálogo (`\o "1-N"`, `\n`,
   * `\p " "`, `\h`, `\z`, `\t`, `\u`, `\f` — oráculo toc-*), o preenchimento na
   * tabulação das entradas e o formato nos estilos Sumário 1–9. `replace`: true =
   * substitui o sumário do cursor (ou o 1º), como o "Sim" da pergunta do Word;
   * false = insere outro no cursor; omitido = substitui o do cursor, se houver.
   */
  insertTableOfContents(opts: TableOfContentsOptions = {}, replace?: boolean): boolean { return this.ex('insertTableOfContents', arguments); }


  /**
   * Remover Sumário (o comando interno RemoveTableOfContents, medido): o controle
   * de conteúdo inteiro, com o título, ou o campo; os _Toc que só as entradas
   * usavam saem dos títulos. O do cursor ou o 1º do documento. Um passo de desfazer.
   */
  removeTableOfContents(): boolean { return this.ex('removeTableOfContents', arguments); }

  /** Nível do parágrafo do cursor no sumário (Adicionar Texto: 0 = Não Mostrar no Sumário). */
  getTocLevel(): number { return this.ex('getTocLevel', arguments); }


  /**
   * Adicionar Texto (0 = Não Mostrar no Sumário; 1–9 = Nível N) nos parágrafos da
   * seleção — regra de toc.ts (addTextPlan): Título N ou Normal nos parágrafos
   * Normal/de título, só o nível de tópico nos de outro estilo. Um passo de desfazer.
   */
  setTocLevel(level: number): void { return this.ex('setTocLevel', arguments); }

  /**
   * Marcar Entrada de Sumário (Alt+Shift+O): o campo TC no fim da seleção (ou no
   * cursor), como o Word grava — ` TC "texto" \f C \l "N" ` (oráculo tc-mark,
   * tc-mark-sel). O sumário o lê com "Campos de entrada de índice" (\f).
   */
  markTocEntry(opts: { text: string; identifier?: string; level?: number }): boolean { return this.ex('markTocEntry', arguments); }

  /** Texto sugerido para Marcar Entrada de Sumário: a seleção (sem quebras). */
  tocEntrySuggestion(): string { return this.ex('tocEntrySuggestion', arguments); }


  // ── controle de conteúdo do sumário na tela (adorno do editor, como o Word: a
  //    moldura e a aba com o menu da galeria e "Atualizar Sumário…" quando o cursor
  //    está nele — nunca no PDF, na impressão ou no viewer)


  private paintTocControl(ctx: CanvasRenderingContext2D, pg: number): void { return this.exq('paintTocControl', arguments); }

  /** Clique na aba do controle do sumário: o menu (a barra abre a galeria) ou
   *  Atualizar Sumário. */
  private tocTabMouseDown(e: MouseEvent): boolean { return this.exq('tocTabMouseDown', arguments); }

  // ── legendas

  /** Configuração das legendas (rótulos criados, numeração, AutoLegenda) — a barra a
   *  guarda e devolve (como o Word no Normal, por máquina). */
  private captionCfg: CaptionSettings = { labels: [], numbering: {} };
  get captionSettings(): CaptionSettings { return JSON.parse(JSON.stringify(this.captionCfg)) as CaptionSettings; }
  set captionSettings(v: CaptionSettings) {
    this.captionCfg = { labels: [...(v?.labels ?? [])], numbering: { ...(v?.numbering ?? {}) }, ...(v?.auto ? { auto: v.auto } : {}) };
  }

  /** Rótulos do diálogo Legenda: os internos (no idioma da interface), os criados e os
   *  que o documento usa em campos SEQ. */
  getCaptionLabels(): CaptionLabelInfo[] { return this.ex('getCaptionLabels', arguments); }

  /** Novo Rótulo (fica nas configurações das legendas). */
  addCaptionLabel(name: string): boolean { return this.ex('addCaptionLabel', arguments); }

  /** Excluir Rótulo (só os criados). */
  deleteCaptionLabel(name: string): boolean { return this.ex('deleteCaptionLabel', arguments); }

  getCaptionNumbering(label: string): CaptionNumbering { return this.ex('getCaptionNumbering', arguments); }
  setCaptionNumbering(label: string, n: CaptionNumbering): void { return this.ex('setCaptionNumbering', arguments); }

  /** O que a legenda legendaria agora: tabela (cursor nela), imagem selecionada ou nada. */
  captionTarget(): 'table' | 'image' | null { return this.ex('captionTarget', arguments); }


  /**
   * Inserir Legenda (oráculo cap-*): parágrafo no estilo Legenda com o rótulo, o
   * número (SEQ, e o capítulo por STYLEREF \s com o separador) e o texto. Com uma
   * imagem ou tabela, acima ou abaixo dela (keepNext no de cima); sem objeto, no
   * cursor, e o parágrafo ganha o estilo Legenda. As legendas seguintes do rótulo
   * são renumeradas.
   */
  insertCaption(opts: CaptionOptions): boolean { return this.ex('insertCaption', arguments); }


  /** AutoLegenda: o que ganha legenda sozinho ao ser inserido (como no Word, só a
   *  tabela — a imagem não está na lista dele; oráculo cap-auto-table). */
  getAutoCaption(): CaptionSettings['auto'] { return this.ex('getAutoCaption', arguments); }
  setAutoCaption(auto: CaptionSettings['auto']): void { return this.ex('setAutoCaption', arguments); }


  // ── hiperlinks

  /** Link sob o cursor/na seleção: endereço (ou destino interno), Dica de Tela e o texto do link. */
  getLink(): LinkInfo | null { return this.ex('getLink', arguments); }


  /** Destinos de "Neste documento": títulos e indicadores visíveis. */
  getLinkTargets(): { headings: { id: string; level: number; text: string }[]; bookmarks: string[] } { return this.ex('getLinkTargets', arguments); }

  /**
   * Inserir/editar hiperlink (diálogo Link): endereço (web, arquivo, mailto:) ou
   * destino no documento (indicador; título = _Toc oculto nele; "_top" = início),
   * Dica de Tela (w:tooltip) e texto para exibição. Os runs levam o estilo
   * Hyperlink, como o Word grava (oráculo hl-*). Falso (sem efeito) quando o
   * endereço é recusado pela lista `link-schemes` (ver `checkLinkAddress`).
   */
  insertHyperlink(opts: HyperlinkOptions): boolean {
    if (opts?.address?.trim()) {
      const checked = this.checkLinkAddress(opts.address);
      if (!checked.ok) return false;
      return this.ex('insertHyperlink', [{ ...opts, address: checked.address }]);
    }
    return this.ex('insertHyperlink', arguments);
  }

  /** Remover Hiperlink: tira o link e o estilo Hyperlink (o texto fica — oráculo hl-remove). */
  removeLink(): boolean { return this.ex('removeLink', arguments); }

  /** Navega para um destino interno: "#para:N" ou "#bookmark". */
  navigateTo(link: string): boolean { return this.ex('navigateTo', arguments); }

  // ───────────────── comentários (anotações) ─────────────────

  getComments(): { id: number; author?: string; text: string }[] { return this.ex('getComments', arguments); }

  /**
   * Posição CSS-pixel (top-left + altura) da PRIMEIRA linha que carrega este
   * comentário, no espaço de scroll do editor (somando canvas.offsetTop ao
   * y da linha). Permite à camada DOM posicionar cards "inline" alinhados ao
   * trecho anotado (gap do app de referência: comentários na margem como o Google Docs).
   */
  commentAnchorPx(id: number): { topPx: number; heightPx: number; page: number } | null { return this.ex('commentAnchorPx', arguments); }


  /** Comenta a seleção atual. Retorna o id (ou null sem seleção). */
  addComment(text: string, author?: string): number | null { return this.ex('addComment', arguments); }

  removeComment(id: number): void { return this.ex('removeComment', arguments); }

  /** Seleciona e rola até o intervalo do comentário. */
  goToComment(id: number): void { return this.ex('goToComment', arguments); }

  // ───────────────────────── controle de alterações ─────────────────────────
  // Regras de edição/aceitar/rejeitar: docx-core (revisions.ts, medidas no
  // Word); exibição (modos, cores, barras): docx-layout (revisions.ts).

  private authorName = '';

  /** Nome do autor das revisões e dos comentários novos: o atributo `author`, a
   *  propriedade ou — sem nenhum dos dois — "Author"/"Autor" no idioma da interface. */
  get author(): string {
    return this.getAttribute('author') || this.authorName || ({ pt: 'Autor', en: 'Author', es: 'Autor' }[uiLang(this)]);
  }
  set author(v: string) { this.authorName = v ?? ''; }
  /** O autor foi informado (atributo ou propriedade)? Sem ele a interface pergunta. */
  hasAuthor(): boolean { return !!(this.getAttribute('author') || this.authorName); }

  /** Liga/desliga o controle de alterações (sem argumento: alterna). Gravado no
   *  .docx (w:trackRevisions): o documento abre como foi salvo. */
  toggleTrackChanges(on?: boolean): void { return this.ex('toggleTrackChanges', arguments); }
  isTrackingChanges(): boolean { return this.ex('isTrackingChanges', arguments); }

  /** Exibir para Revisão: 'simple' (Marcação Simples), 'all' (Todas as Marcações),
   *  'none' (Sem Marcação) ou 'original'. O PDF e a impressão seguem o modo. */
  setMarkupMode(mode: MarkupMode): void { return this.ex('setMarkupMode', arguments); }
  getMarkupMode(): MarkupMode { return this.ex('getMarkupMode', arguments); }

  /** Mostrar Marcação (tipos, balões, pessoas específicas). */
  setMarkupOptions(opts: Partial<MarkupOptions>): void { return this.ex('setMarkupOptions', arguments); }
  getMarkupOptions(): MarkupOptions { return this.ex('getMarkupOptions', arguments); }

  /** Autores com revisões no documento (e os que revisaram nesta sessão). */
  revisionAuthors(): string[] { return this.ex('revisionAuthors', arguments); }

  /** Cor da marcação de um autor (RRGGBB) — a mesma do texto e da barra. */
  authorColor(author: string): string { return this.ex('authorColor', arguments); }


  /** Revisões de todo o documento, com onde cada uma mora (balões, painel). */
  revisionSpans(): RevisionEntry[] { return this.ex('revisionSpans', arguments); }


  /** Aceita a revisão de índice `index` (a ordem de getRevisions). */
  acceptRevisionAt(index: number): boolean { return this.ex('acceptRevisionAt', arguments); }
  /** Rejeita a revisão de índice `index` (a ordem de getRevisions). */
  rejectRevisionAt(index: number): boolean { return this.ex('rejectRevisionAt', arguments); }


  /** Seleciona a revisão de índice `index` (no corpo) ou rola até ela. */
  selectRevision(index: number): boolean { return this.ex('selectRevision', arguments); }

  /** A revisão no cursor (para o menu de contexto), com o índice de getRevisions. */
  revisionAtCaret(): (WriteRevision & { index: number }) | null { return this.ex('revisionAtCaret', arguments); }

  /** Revisões do documento (Painel de Revisão), na ordem do texto. */
  getRevisions(): WriteRevision[] { return this.ex('getRevisions', arguments); }

  /** Aceita a revisão do cursor (ou as da seleção) e vai para a próxima, como o
   *  botão Aceitar do Word. Sem revisão no cursor: só vai para a próxima. */
  acceptChange(opts: { moveNext?: boolean } = {}): boolean { return this.ex('acceptChange', arguments); }
  /** Rejeita a revisão do cursor (ou as da seleção) e vai para a próxima. */
  rejectChange(opts: { moveNext?: boolean } = {}): boolean { return this.ex('rejectChange', arguments); }


  /** Aceita todas as revisões (as mostradas, com `shown`; e para o controle, com
   *  `stopTracking`) — corpo, tabelas, cabeçalhos, rodapés e notas. */
  acceptAllChanges(opts: { shown?: boolean; stopTracking?: boolean } = {}): number { return this.ex('acceptAllChanges', arguments); }
  /** Rejeita todas as revisões (ver acceptAllChanges). */
  rejectAllChanges(opts: { shown?: boolean; stopTracking?: boolean } = {}): number { return this.ex('rejectAllChanges', arguments); }


  /** Seleciona a próxima revisão depois do cursor (recomeça do início). */
  nextChange(): boolean { return this.ex('nextChange', arguments); }
  /** Seleciona a revisão anterior ao cursor (recomeça do fim). */
  previousChange(): boolean { return this.ex('previousChange', arguments); }


  /** Posição (px, no espaço de rolagem) de cada revisão do documento — balões. */
  revisionAnchors(): { index: number; topPx: number; heightPx: number; page: number }[] { return this.ex('revisionAnchors', arguments); }

  selectAll(): void { return this.ex('selectAll', arguments); }


  /** Insere imagem no caret. Dimensões naturais a 96dpi, limitada à coluna. */
  insertImage(data: Uint8Array, ext: string, obj?: { ole: { progId: string; data: Uint8Array; ext: string }; widthTwips: number; heightTwips: number }): Promise<void> { return this.ex('insertImage', arguments); }


  saveDocx(): Uint8Array { return this.ex('saveDocx', arguments); }


  /** Exporta HTML semântico e fluido (web-first; reflui, não pagina). */
  exportHtml(title?: string, opts: { images?: 'data' | 'omit' } = {}): Promise<string> { return this.ex('exportHtml', arguments); }

  /** Exporta Markdown (GitHub Flavored). */
  exportMarkdown(title?: string, opts: { images?: 'data' | 'omit' } = {}): Promise<string> { return this.ex('exportMarkdown', arguments); }

  /**
   * Exporta ODT (OpenDocument Text) p/ LibreOffice/OpenOffice. Reconstrói um
   * FullDocument leve a partir do estado VIVO do editor (model + tableAnchors)
   * — passa pelo writeOdt do docx-core (src/odf).
   */
  exportOdt(opts: { images?: 'embed' | 'omit' } = {}): Uint8Array { return this.ex('exportOdt', arguments); }

  focusEditor(): void { return this.ex('focusEditor', arguments); }

  /** True when a pointer event originated in the built-in top/bottom bars.
   *  They live inside the host shadow, so their events bubble up to the
   *  document-level pointer handlers — without this guard a click on a
   *  toolbar control would hit-test the canvas behind the (sticky) bar,
   *  collapse the selection, and steal focus (closing native dropdowns).
   *  composedPath() is required because the event target is retargeted to
   *  the host by the time it reaches these listeners. */
  private eventInChrome(e: Event): boolean {
    const path = e.composedPath();
    return path.includes(this.topbarEl) || path.includes(this.bottombarEl) || path.includes(this.sideEl) || path.includes(this.sideStartEl);
  }

  /** Página atualmente visível (centro do viewport), 1-based. */
  currentPage(): number { return this.ex('currentPage', arguments); }

  // ───────── estado e conteúdo (validação pelo hospedeiro) ─────────

  /**
   * Documento sem conteúdo no corpo: nenhum texto visível, tabela, imagem,
   * forma, inline de plugin ou nota (o `isEmpty()` do Trix / Froala / Summernote).
   */
  isEmpty(): boolean { return this.ex('isEmpty', arguments); }

  private dirty = false;

  /**
   * Houve alteração desde a carga ou o último `setDirty(false)`? (o
   * `isDirty()` do TinyMCE / `TextDocument.isDirty` do VS Code). Desfazer não
   * volta a limpo. Muda com o evento `uw-dirty-change`; o Salvar da barra marca
   * como salvo. Não confundir com `editsSinceLoad` (PDF dos bytes originais).
   */
  isDirty(): boolean { return this.ex('isDirty', arguments); }


  /** Marca o documento como alterado ou salvo (o `setDirty` do TinyMCE). */
  setDirty(dirty: boolean): void { return this.ex('setDirty', arguments); }

  /** Links do corpo (externos e indicadores), na ordem do documento. */
  getLinks(): DocumentLink[] { return this.ex('getLinks', arguments); }

  /** Inlines de plugin do corpo (todos ou de um tipo), na ordem do documento. */
  getCustomInlines(type?: string): CustomInline[] { return this.ex('getCustomInlines', arguments); }

  /** Repinta as páginas sem refazer o layout: o estado que os renderers de
   *  inline consultam mudou (ex.: link para item que deixou de existir). */
  repaint(): void { return this.ex('repaint', arguments); }

  /** Estatísticas para a barra de status (como a do app de referência). */
  stats(): { pages: number; words: number; chars: number; paragraph: number; page: number } { return this.ex('stats', arguments); }

  /**
   * Prints: the pages as images (print view) to the host's print dialog (`host.print`) or a print window. Gate W5: `o` =
   * `{ signal, monitor }` (`PdfExportOptions`): the pages are painted one by one, an abort stops between two pages and
   * rejects with `signal.reason` (the print window is closed), `progress` events count the pages.
   */
  async print(o: PdfExportOptions = {}): Promise<void> {
    if (o.signal?.aborted) throw o.signal.reason;
    // host (Electron): diálogo de impressão do sistema com as páginas prontas —
    // o shell bloqueia janelas novas
    const host = (this as { host?: import('./chrome-host.js').UniversalWriteHost | null }).host;
    if (host?.print) {
      await host.print({ pages: await this.printPages(o), title: this.title || 'Write' });
      return;
    }
    // a janela abre ANTES de qualquer await (bloqueador de pop-up exige o gesto)
    const win = window.open('', '_blank');
    if (!win) return;
    let pages: string[];
    try {
      pages = await this.printPages(o);
    } catch (e) {
      win.close();
      throw e;
    }
    const imgs = pages.map((src) => `<img src="${src}" style="width:100%;page-break-after:always"/>`);
    win.document.write(`<!doctype html><title>Write — imprimir</title><body style="margin:0">${imgs.join('')}</body>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 200);
  }

  /**
   * Páginas "como impressas" (dataURLs PNG), uma por folha. Gate W5: `o` as `print(o)` (an abort rejects with
   * `signal.reason` between two pages; `progress` counts the pages painted).
   */
  async printPages(o: PdfExportOptions = {}): Promise<string[]> {
    if (o.signal?.aborted) throw o.signal.reason;
    const wasView = this.view;
    const rust = this.rust;
    if (!rust) throw new Error('<universal-write>: printPages() was called before the editing engine is ready (await element.whenReady())');
    // the monitor is called now (synchronously); the pages are painted after the images decode
    return rust.printPagesSteps(o, async () => {
      if (wasView !== 'print') this.setView('print');
      try {
        await this.ensureImagesDecoded();
      } catch (e) {
        if (wasView !== 'print') this.setView(wasView);
        throw e;
      }
      // toda página é pintada aqui: com a virtualização, as fora da tela não têm buffer
      return {
        pages: this.canvases.length,
        paint: (i: number) => this.pageImageForPrint(i),
        release: () => { if (wasView !== 'print') this.setView(wasView); },
      };
    });
  }

  /** PNG (dataURL) da página `i` "como impressa" (sem adornos de tela) a
   *  96 dpi × devicePixelRatio. Aloca o buffer só durante a captura. */
  private pageImageForPrint(i: number): string {
    const c = this.canvases[i];
    if (!c) return '';
    const had = this.allocatedPages.has(i);
    const bs = this.bufferScaleFor(c);
    c.width = Math.round(parseFloat(c.style.width) * bs);
    c.height = Math.round(parseFloat(c.style.height) * bs);
    this.allocatedPages.add(i);
    const prev = this.printRender;
    this.printRender = true;
    try {
      this.paint(new Set([i]));
      return c.toDataURL('image/png');
    } finally {
      this.printRender = prev;
      if (had) this.paint(new Set([i]));
      else { c.width = 1; c.height = 1; this.allocatedPages.delete(i); }
    }
  }

  // ───────────────────────── edição ─────────────────────────


  // ───────────── seleção não contígua (Ctrl+arrastar, formatação semelhante, localizar tudo) ─────────────


  /** Todos os trechos selecionados (os acrescentados e o principal), na ordem do documento. */
  getSelectionRanges(): DocRange[] { return this.ex('getSelectionRanges', arguments); }

  /** Seleciona vários trechos de uma vez (o último é o principal). Só no modelo em edição. */
  setSelectionRanges(ranges: DocRange[]): void { return this.ex('setSelectionRanges', arguments); }


  /**
   * Selecionar › Selecionar Texto com Formatação Semelhante: todo o texto do corpo com a
   * mesma formatação de caractere (e o mesmo estilo de parágrafo) do início da seleção — uma
   * seleção não contígua. Devolve quantos trechos.
   */
  selectSimilarFormatting(): number { return this.ex('selectSimilarFormatting', arguments); }

  // ───────────── Selecionar Objetos e vários objetos selecionados ─────────────

  private selectObjectsOn = false;

  /** Selecionar › Selecionar Objetos: o arrasto na página seleciona os objetos de desenho
   *  inteiros dentro do laço (também os atrás do texto); Esc sai. */
  setSelectObjectsMode(on: boolean): void { return this.ex('setSelectObjectsMode', arguments); }

  /** @internal the shell part of `setSelectObjectsMode` (called by the engine handler) */
  shellSetSelectObjectsMode(on: boolean): void {
    this.selectObjectsOn = on;
    this.style.cursor = on ? 'default' : '';
    this.dispatchEvent(new CustomEvent('uw-select-objects', { detail: { active: on } }));
    this.onSelectionChange?.(); this.chromeSync?.();
  }
  isSelectObjectsMode(): boolean { return this.selectObjectsOn; }


  /** Quantos objetos de desenho estão selecionados. */
  selectedObjectCount(): number { return this.ex('selectedObjectCount', arguments); }


  /**
   * Alinhar com vários objetos selecionados (Alinhar Objetos Selecionados): as bordas/centros
   * vão à do grupo (esquerda = a menor, direita = a maior, centro = o meio da caixa de todos);
   * Distribuir na Horizontal/Vertical deixa os vãos iguais. Com um só, alinha à margem/página.
   */
  alignObjects(kind: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distributeH' | 'distributeV'): void { return this.ex('alignObjects', arguments); }


  /**
   * The shell's own listeners. The engine (`rust-engine.ts` `listen`) takes the input on the pages: keys, IME, clipboard,
   * mouse down and double click (capture listeners that stop the event); what stays here is the view (zoom wheel, Reading
   * mode), touch long press, file drops, the virtualized repaint and a click outside the pages.
   */
  private bindEvents(): void {
    // Ctrl+scroll = zoom (10%–500%), ancorado no ponto sob o mouse
    this.addEventListener('wheel', (e) => {
      // painel lateral do hospedeiro: a roda é dele (rola o painel, sem zoom nem bloco)
      if (this.isSidePanelEvent(e)) return;
      // Modo Leitura: scroll avança/volta um BLOCO de páginas (1 por gesto)
      if (this.view === 'read' && !e.ctrlKey) {
        e.preventDefault();
        if (Math.abs(e.deltaY) < 4 || this.readWheelLock) return;
        this.readWheelLock = true;
        setTimeout(() => { this.readWheelLock = false; }, 450);
        this.nudgeRead(e.deltaY > 0 ? 1 : -1);
        return;
      }
      if (!e.ctrlKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.round(this.zoom * factor * 100) / 100;
      this.setZoom(next, e.clientY - this.getBoundingClientRect().top);
    }, { passive: false });

    // Toque longo: o 'contextmenu' que o Android dispara no toque longo não abre o menu do sistema (a seleção por toque é
    // da sessão; o arraste depois do toque longo não rola a página)
    let press: { id: number; x: number; y: number; timer: number } | null = null;
    let selecting: number | null = null;
    const endPress = (): void => { if (press) { window.clearTimeout(press.timer); press = null; } };
    const longPress = (x: number, y: number, id: number): void => {
      endPress();
      this.longPressAt = { t: performance.now(), x, y };
      selecting = id;
    };
    this.addEventListener('pointerdown', (e) => {
      endPress();
      if (e.pointerType !== 'touch' || !e.isPrimary || this.view === 'read') return;
      if (!e.composedPath().includes(this.container)) return;
      const { clientX: x, clientY: y } = e;
      const id = e.pointerId;
      press = { id, x, y, timer: window.setTimeout(() => longPress(x, y, id), 500) };
    }, { passive: true });
    this.addEventListener('pointermove', (e) => {
      if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress();
    }, { passive: true });
    for (const t of ['pointerup', 'pointercancel'] as const) {
      this.addEventListener(t, (e) => {
        if (press && e.pointerId === press.id) endPress();
        if (e.pointerId !== selecting) return;
        selecting = null;
        this.exq('refreshSelection', []);
      }, { passive: true });
    }
    this.addEventListener('touchmove', (e) => {
      if (selecting === null || !e.touches[0]) return;
      e.preventDefault();
    }, { passive: false });
    this.addEventListener('contextmenu', (e) => {
      if (!e.isTrusted) return;
      // o do Android chegou antes do nosso tempo: vira o toque longo; depois dele, é repetido
      if (press) { const { x, y, id } = press; e.preventDefault(); e.stopImmediatePropagation(); longPress(x, y, id); return; }
      if (performance.now() - this.longPressAt.t < 1000) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);

    // Modo Leitura: swipe (toque) e teclas navegam por par
    let touchY0 = 0, touchX0 = 0;
    this.addEventListener('touchstart', (e) => {
      if (this.view !== 'read' || this.isSidePanelEvent(e)) return;
      touchY0 = e.touches[0]!.clientY; touchX0 = e.touches[0]!.clientX;
    }, { passive: true });
    this.addEventListener('touchend', (e) => {
      if (this.view !== 'read' || this.isSidePanelEvent(e)) return;
      const dy = e.changedTouches[0]!.clientY - touchY0;
      const dx = e.changedTouches[0]!.clientX - touchX0;
      const horiz = Math.abs(dx) > Math.abs(dy);
      const d = horiz ? dx : dy;
      if (Math.abs(d) < 40) return;
      this.nudgeRead(d < 0 ? 1 : -1); // swipe ↑/← = próximo bloco
    }, { passive: true });
    this.addEventListener('keydown', (e) => {
      if (this.view !== 'read' || this.isSidePanelEvent(e)) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault(); this.nudgeRead(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault(); this.nudgeRead(-1);
      }
    });

    // arquivos soltos: o hospedeiro decide antes de tudo (uw-file-drop, cancelável;
    // nofiledrop = o editor nunca abre nem insere). Fase de captura: roda antes das
    // barras (que abrem o .docx solto) e de qualquer ouvinte do próprio elemento.
    const dropFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files');
    this.addEventListener('dragover', (e) => {
      // arquivo solto no painel lateral do hospedeiro: é dele
      if (!dropFiles(e) || this.isSidePanelEvent(e)) return;
      // sem isto o navegador abriria o arquivo no lugar da página
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = this.fileDropDisabled ? 'none' : 'copy';
    }, true);
    this.addEventListener('drop', (e) => {
      if (!dropFiles(e) || this.isSidePanelEvent(e)) return;
      e.preventDefault();
      if (!this.handleFileDrop(Array.from(e.dataTransfer?.files ?? []), e)) e.stopImmediatePropagation();
    }, true);

    // virtualização: repinta páginas que entram no viewport
    this.addEventListener('scroll', () => {
      if (this.scrollPaintQueued) return;
      this.scrollPaintQueued = true;
      requestAnimationFrame(() => {
        this.scrollPaintQueued = false;
        this.ensureVisiblePainted();
      });
    });

    // a click outside the pages and the bars (the engine takes those on the pages): the Table of Contents tab, and it ends
    // Edit Wrap Points and Crop, as in Word
    this.addEventListener('mousedown', (e) => {
      if (this.eventInChrome(e) || !this.impl) return;
      if (this.tocTabMouseDown(e)) return;
      if (e.button !== 0 || this.protectedMode) return;
      if (this.editingWrapPoints()) this.endEditWrapPoints();
      if (this.croppingImage()) this.endImageCrop();
    });

    // Ctrl sozinho logo depois de colar abre as Opções de Colagem (depois K, M, T, U)
    let ctrlAlone = false;
    this.input.addEventListener('keydown', (e) => { ctrlAlone = e.key === 'Control' && !e.repeat && !e.shiftKey && !e.altKey; }, true);
    this.input.addEventListener('keyup', (e) => {
      if (e.key !== 'Control' || !ctrlAlone || !this.impl) return;
      ctrlAlone = false;
      if (this.pasteOptions().modes.length) this.dispatchEvent(new CustomEvent('uw-paste-options', { detail: this.pasteOptions() }));
    });
    // without a document the engine does not take the input: the proxy does not keep what was typed meanwhile (after the
    // engine's own listener, whatever the dispatch order of the host's DOM)
    this.input.addEventListener('input', () => { queueMicrotask(() => { this.input.value = ''; }); });
  }

  private startCaret(): void {
    window.clearInterval(this.caretTimer);
    this.caretTimer = window.setInterval(() => {
      this.caretVisible = !this.caretVisible;
      this.paint();
    }, 530);
  }

  // ───────────────────────── layout ─────────────────────────


  /** Margem do texto nas visões contínuas (Web/Rascunho), em twips: 600 (0,42") no
   *  desktop; no celular (elemento estreito) 240 (16px em 100%), como o modo celular
   *  do Google Docs, que deixa o texto quase na borda da tela. */
  private contMarginTwips(): number {
    return this.clientWidth > 0 && this.clientWidth < COMPACT_NARROW_WIDTH ? 240 : 600;
  }
  /** Folga (px) entre a folha contínua e as bordas do elemento: 48 no desktop, 0 no celular. */
  private contGutterPx(): number {
    return this.clientWidth > 0 && this.clientWidth < COMPACT_NARROW_WIDTH ? 0 : 48;
  }


  /** Estilos de PARÁGRAFO recomendados do documento (id + nome na língua da
   *  interface), na ordem do Word — a lista de estilos da barra compacta. */
  paragraphStyles(): { id: string; name: string }[] { return this.ex('paragraphStyles', arguments); }


  sectPrAt(sectionIdx: number) { return this.ex('sectPrAt', arguments); }

  // ───────────────── seções derivadas do modelo ─────────────────


  // ───────────── cabeçalho e rodapé: opções da seção, vincular, modelos ─────────────
  // Regras do Word medidas em write/tools/hf-lab (memória word-header-footer-facts).
  // Cada opção é UM passo de desfazer do documento; no modo cabeçalho o passo
  // sai da edição, muda o corpo (sectPr/refs moram no modelo) e volta à mesma
  // página — a variante exibida pode mudar (primeira página, par).


  /** Opções de cabeçalho/rodapé da seção do cursor (ou da página em edição). */
  getHeaderFooterOptions(): HeaderFooterOptions | null { return this.ex('getHeaderFooterOptions', arguments); }

  /** Primeira Página Diferente (w:titlePg) da seção. */
  setDifferentFirstPage(on: boolean): void { return this.ex('setDifferentFirstPage', arguments); }

  /** Páginas Pares e Ímpares Diferentes (w:evenAndOddHeaders — vale para o documento). */
  setDifferentOddEven(on: boolean): void { return this.ex('setDifferentOddEven', arguments); }

  /** Distâncias do cabeçalho até o topo e do rodapé até a base da página (twips), na seção. */
  setHeaderFooterDistance(d: { header?: number; footer?: number }): void { return this.ex('setHeaderFooterDistance', arguments); }

  /**
   * Vincular ao Anterior da parte em foco (cabeçalho ou rodapé, na variante da
   * página). Desligar copia o conteúdo herdado numa parte nova da seção (Word);
   * ligar tira a parte da seção, que volta a usar a da anterior. Na 1ª seção, nada.
   */
  setLinkToPrevious(on: boolean, kind?: 'header' | 'footer'): void { return this.ex('setLinkToPrevious', arguments); }


  /** Mostrar Texto do Documento (no modo cabeçalho/rodapé o corpo some da tela). */
  showDocumentText(on: boolean): void { return this.ex('showDocumentText', arguments); }
  documentTextShown(): boolean { return this.ex('documentTextShown', arguments); }

  /** Ir para Cabeçalho / Ir para Rodapé (no corpo: entra na edição da página do cursor). */
  goToHeaderFooter(kind?: 'header' | 'footer'): void { return this.ex('goToHeaderFooter', arguments); }

  /**
   * Próximo / Anterior: o cabeçalho (ou rodapé) seguinte na ordem do Word —
   * por seção, primeira página → par → padrão — que alguma página mostra; para
   * no fim (oráculo hf-lab f06).
   */
  nextHeaderFooter(): void { return this.ex('nextHeaderFooter', arguments); }
  previousHeaderFooter(): void { return this.ex('previousHeaderFooter', arguments); }


  /** Remover Cabeçalho / Remover Rodapé: esvazia a parte da página do cursor
   *  (fica um parágrafo vazio do estilo; a parte continua — oráculo e12). */
  removeHeaderFooter(kind: 'header' | 'footer'): void { return this.ex('removeHeaderFooter', arguments); }

  /** Remover Números de Página: tira os números das galerias (w:sdt "Page
   *  Numbers") do cabeçalho e do rodapé da página do cursor (oráculo h04/h05). */
  removePageNumbers(): void { return this.ex('removePageNumbers', arguments); }

  /** Formatar Números de Página da seção: formato, número do capítulo e início
   *  (null = continuar da seção anterior). */
  getPageNumberFormat(): PageNumberFormat | null { return this.ex('getPageNumberFormat', arguments); }

  setPageNumberFormat(f: Partial<PageNumberFormat>): void { return this.ex('setPageNumberFormat', arguments); }

  /** Modelos de uma galeria (Cabeçalho, Rodapé, Número de Página › Início/Fim/Margens/Posição Atual). */
  headerFooterTemplates(gallery: HfGallery): { id: string; name: string }[] {
    const lang = uiLang(this);
    return hfTemplates(gallery).map((t) => ({ id: t.id, name: t.name[lang] }));
  }

  /** XML de um modelo para a miniatura da galeria (o mesmo que entra no documento). */
  headerFooterTemplateXml(gallery: HfGallery, id: string): string | null { return this.ex('headerFooterTemplateXml', arguments); }


  /**
   * Insere um modelo da galeria. Cabeçalho, Rodapé, Início/Fim da Página e
   * Margens da Página TROCAM o conteúdo da parte da página do cursor (entra na
   * edição dela, como o Word); Posição Atual insere o número no cursor.
   */
  insertHeaderFooterTemplate(gallery: HfGallery, id: string): void { return this.ex('insertHeaderFooterTemplate', arguments); }


  /** Formatos de Data e Hora do idioma (padrão: o da interface) com o exemplo de agora. */
  dateTimeFormats(lang?: UiLang): { pattern: string; sample: string }[] { return this.ex('dateTimeFormats', arguments); }

  /** Data e Hora: `update` = campo TIME \@ (atualiza sozinho, como o Word grava);
   *  senão o texto de agora. */
  insertDateTime(pattern: string, update = false, lang?: UiLang): void { return this.ex('insertDateTime', arguments); }

  /** Informações do Documento: Autor, Título, Nome do Arquivo, Caminho do Arquivo (campos
   *  AUTHOR, TITLE, FILENAME; o resultado guardado é o valor de agora — o nome do
   *  arquivo vem do hospedeiro, que é quem o conhece). */
  insertDocumentInfo(kind: 'author' | 'title' | 'fileName' | 'filePath', fileName = ''): void { return this.ex('insertDocumentInfo', arguments); }

  /** Inserir Tabulação de Alinhamento (w:ptab): à esquerda/centro/direita da margem ou do recuo. */
  insertAlignmentTab(alignment: 'left' | 'center' | 'right', relativeTo: 'margin' | 'indent' = 'margin', leader: 'none' | 'dot' | 'hyphen' | 'underscore' | 'middleDot' = 'none'): void { return this.ex('insertAlignmentTab', arguments); }


  // ───────────────── Plano de Fundo da Página (guia Design) ─────────────────
  // Regras medidas no Word (write/tools/page-lab; memória word-page-background-facts e
  // word-watermark-facts). Cor da Página: w:background + w:displayBackgroundShape (a tela
  // só mostra com ela; o PDF sempre). Marca-d'água: VML no 1º parágrafo dos TRÊS
  // cabeçalhos da seção do cursor (even/default/first), num passo de desfazer.


  /** Cor da Página atual (null = Sem Cor). */
  pageBackground(): PageBackgroundInfo | null { return this.ex('pageBackground', arguments); }

  /**
   * Cor da Página: RRGGBB, uma cor do tema ({ themeColor, tint | shade }, como a paleta)
   * ou null = Sem Cor. O Word grava `<w:background w:color>` (com themeColor/Tint/Shade)
   * e liga a exibição do fundo (w:displayBackgroundShape).
   */
  setPageColor(color: string | ThemeColorRef | null): void { return this.ex('setPageColor', arguments); }

  /** Efeitos de Preenchimento (gradiente, padrão, imagem, textura) — null tira o fundo. */
  setPageFill(fill: PageFillInput | null): void { return this.ex('setPageFill', arguments); }

  /** Predefinições de gradiente (próprias), variantes por estilo e padrões, para o diálogo. */
  pageFillOptions(): { presets: { id: string; name: string; stops: { pos: number; color: string }[] }[]; variants: Record<GradientStyle, number>; patterns: { id: string; name: string }[] } {
    const lang = uiLang(this);
    return {
      presets: GRADIENT_PRESETS.map((p) => ({ id: p.id, name: p.name[lang], stops: p.stops })),
      variants: { ...GRADIENT_VARIANTS },
      patterns: WORD_PATTERNS.map((p) => ({ id: p.prst, name: p.title[lang].trim() })),
    };
  }


  // ── marca-d'água ──


  /** Marca-d'água da seção do cursor (do cabeçalho padrão; senão do primeiro com uma). */
  watermark(): (WatermarkInfo & { image?: Uint8Array }) | null { return this.ex('watermark', arguments); }

  /** Textos da lista do diálogo Marca-d'Água Personalizada (idioma da interface). */
  watermarkTexts(): readonly string[] { return this.ex('watermarkTexts', arguments); }

  /** Itens da galeria (texto e categoria no idioma da interface). */
  watermarkGallery(): (WatermarkGalleryItem & { label: string; categoryLabel: string })[] { return this.ex('watermarkGallery', arguments); }

  /**
   * Marca-d'água: um item da galeria (id) ou a do diálogo Personalizada. Vai no 1º
   * parágrafo dos três cabeçalhos da seção do cursor (as partes que faltam são
   * criadas; as vinculadas são compartilhadas), trocando a que houver. Um passo.
   */
  setWatermark(spec: WatermarkSpec | string): void { return this.ex('setWatermark', arguments); }

  /** Remover Marca-d'Água: de TODOS os cabeçalhos do documento (Word, oráculo wm-remove-multi). */
  removeWatermark(): void { return this.ex('removeWatermark', arguments); }


  // ── Folha de Rosto ──

  /** Modelos da galeria Folha de Rosto (próprios; nomes no idioma da interface). */
  coverPages(): { id: string; name: string }[] { return this.ex('coverPages', arguments); }

  /** O documento tem uma folha de rosto (w:sdt "Cover Pages")? */
  hasCoverPage(): boolean { return this.ex('hasCoverPage', arguments); }


  /**
   * Insere a folha de rosto `id` no INÍCIO do documento (troca a que houver), num
   * w:sdt "Cover Pages" que termina com a quebra de página, e liga Primeira Página
   * Diferente na 1ª seção (o Word: corpus 3/3) — o cabeçalho não aparece na capa.
   * Um passo de desfazer; o título (espaço reservado) fica selecionado.
   */
  insertCoverPage(id: string): void { return this.ex('insertCoverPage', arguments); }

  /** Remover Folha de Rosto Atual (o sdt "Cover Pages" inteiro). false sem folha de rosto. */
  removeCoverPage(): boolean { return this.ex('removeCoverPage', arguments); }

  /** Miniatura da folha de rosto `id` (página inteira) num canvas de `cssWidth` px. */
  paintCoverTemplate(id: string, canvas: HTMLCanvasElement, cssWidth: number): boolean { return this.ex('paintCoverTemplate', arguments); }

  /** Miniatura de uma marca-d'água da galeria (página inteira) num canvas de `cssWidth` px. */
  paintWatermarkTemplate(id: string, canvas: HTMLCanvasElement, cssWidth: number): boolean { return this.ex('paintWatermarkTemplate', arguments); }


  // ── Página em Branco ──

  /**
   * Página em Branco (Inserir › Páginas): divide o parágrafo no cursor (com seleção, no
   * INÍCIO dela, sem apagar) e põe [quebra, ¶ vazio, quebra] — o cursor fica no ¶ vazio,
   * que leva as props do parágrafo. No fim do documento só [quebra, ¶]; no início, só
   * [¶, quebra] antes do texto, com o cursor onde estava. Um passo (oráculo page-lab bp-*).
   */
  insertBlankPage(): void { return this.ex('insertBlankPage', arguments); }


  // ───────────────────────── modo Cortar (mouse) ─────────────────────────


  /** Entra no modo Cortar da imagem selecionada (botão Cortar). */
  startImageCrop(): void { return this.ex('startImageCrop', arguments); }

  /** Sai do modo Cortar (Esc, Enter, clique fora ou o botão de novo). */
  endImageCrop(): void { return this.ex('endImageCrop', arguments); }

  /** A imagem selecionada está em modo Cortar? */
  croppingImage(): boolean { return this.ex('croppingImage', arguments); }


  // ───────────────────────── Editar Pontos de Quebra ─────────────────────────


  /** Entra em Editar Pontos de Quebra (a imagem flutuante passa a Justo se não
   *  for Justo/Através, como no Word). */
  startEditWrapPoints(): void { return this.ex('startEditWrapPoints', arguments); }

  endEditWrapPoints(): void { return this.ex('endEditWrapPoints', arguments); }

  editingWrapPoints(): boolean { return this.ex('editingWrapPoints', arguments); }


  // ───────────────────────── Formato da Imagem (API) ─────────────────────────


  /** Uma edição da imagem selecionada (um passo de desfazer). `fn` devolve null
   *  quando não há o que mudar. */
  // ───────────────────────── Formato da Forma (API) ─────────────────────────

  /** Forma, caixa de texto ou grupo selecionado (ou a caixa em edição) — null para
   *  imagem ou nada. */
  selectedShape(): ShapeState | null { return this.ex('selectedShape', arguments); }

  /** Preenchimento da Forma: uma cor (DmlColor), um preenchimento completo (degradê,
   *  padrão…) ou null (Sem Preenchimento). */
  setShapeFill(fill: DmlColor | ShapeFill | null): void { return this.ex('setShapeFill', arguments); }

  /** Preenchimento da Forma › Imagem (esticada) ou Textura (`tile`: ladrilhos no tamanho
   *  natural, a partir do canto de cima à esquerda). */
  setShapePictureFill(data: Uint8Array, ext: string, tile = false): Promise<void> { return this.ex('setShapePictureFill', arguments); }

  /** Contorno da Forma: cor (null = Sem Contorno), espessura (pt), tracejado e linha
   *  composta. Sem contorno antes, a cor padrão é a do texto (tx1) e a espessura 0,75 pt. */
  setShapeOutline(o: { color?: DmlColor | null; weightPt?: number; dash?: string; compound?: PicLine['cmpd'] }): void { return this.ex('setShapeOutline', arguments); }

  /** Efeitos de Forma (sombra, reflexo, brilho, bordas suaves, bisel, rotação 3D) — as
   *  mesmas predefinições dos Efeitos de Imagem. */
  setShapeEffect(kind: 'shadow' | 'reflection' | 'glow' | 'softEdge' | 'bevel' | 'rotation', preset: string | null): void { return this.ex('setShapeEffect', arguments); }

  /** Formatar Forma (painel): valores exatos do contorno, sombra, reflexo, brilho, bordas
   *  suaves e 3D (EMU; null tira, ausente fica). */
  setShapeFormat(o: { line?: PicLine | null; shadow?: PicShadow | null; reflection?: PicReflection | null; glow?: { rad: number; color: DmlColor } | null; softEdge?: number | null; threeD?: Pic3D | null }): void { return this.ex('setShapeFormat', arguments); }

  /** Galeria Estilos de Forma: o estilo `n` (1..77) — preenchimento, contorno e efeitos
   *  pelas referências ao tema (1–42) ou explícitos (43–77), como o Word grava. */
  setShapeStyle(n: number): void { return this.ex('setShapeStyle', arguments); }

  /** Alterar Forma: troca a forma predefinida (o texto vai no retângulo de texto dela). */
  changeShape(prst: string): void { return this.ex('changeShape', arguments); }

  /** Caixa de texto: margens internas (pt), alinhamento vertical, direção do texto,
   *  quebra do texto na forma, autoajuste ("Redimensionar a forma para ajustar o texto")
   *  e "Não girar o texto". */
  setTextboxOptions(o: { marginsPt?: { l?: number; t?: number; r?: number; b?: number }; anchor?: 't' | 'ctr' | 'b'; direction?: string; wrap?: boolean; autofit?: 'none' | 'shape' | 'norm'; upright?: boolean }): void { return this.ex('setTextboxOptions', arguments); }

  // Organizar e Tamanho: as mesmas operações da imagem, na forma selecionada
  /** Quebra de Texto Automática da forma. */
  setShapeWrap(kind: PicWrapKind): void { return this.ex('setShapeWrap', arguments); }
  /** Galeria Posição ('inline' ou "<top|center|bottom>-<left|center|right>"). */
  setShapePosition(preset: string): void { return this.ex('setShapePosition', arguments); }
  /** Mover com o Texto × Corrigir Posição na Página. */
  setShapeMoveWithText(on: boolean): void { return this.ex('setShapeMoveWithText', arguments); }
  /** Bloquear âncora. */
  setShapeLockAnchor(on: boolean): void { return this.ex('setShapeLockAnchor', arguments); }
  /** Alinhar em relação à margem (padrão) ou à página. */
  alignShape(kind: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom', relativeTo?: 'margin' | 'page'): void { return this.ex('alignShape', arguments); }
  /** Altura/Largura (pt). */
  setShapeSize(o: { widthPt?: number; heightPt?: number; lockAspect?: boolean }): void { return this.ex('setShapeSize', arguments); }
  /** Giro absoluto (graus, horário). */
  setShapeRotation(deg: number): void { return this.ex('setShapeRotation', arguments); }
  /** Girar 90° à direita (+90) ou à esquerda (−90). */
  rotateShape(deg: number): void { return this.ex('rotateShape', arguments); }
  /** Inverter na horizontal/vertical. */
  flipShape(axis: 'h' | 'v'): void { return this.ex('flipShape', arguments); }
  /** Texto Alt. */
  setShapeAltText(o: { text?: string; title?: string; decorative?: boolean }): void { return this.ex('setShapeAltText', arguments); }
  /** Avançar/Recuar (ordem z) e frente/trás do texto. */
  arrangeShape(op: 'front' | 'back' | 'forward' | 'backward' | 'frontOfText' | 'behindText'): void { return this.ex('arrangeShape', arguments); }
  /** Diálogo Layout (Posição, Quebra Automática de Texto, Tamanho) num passo de desfazer. */
  setShapeLayout(o: ImageLayoutInput): void { return this.ex('setShapeLayout', arguments); }
  /** Editar Texto: a caixa de texto selecionada passa a editar o texto (cursor no fim). */
  editSelectedTextbox(): boolean { return this.ex('editSelectedTextbox', arguments); }

  /** Exclui a forma/caixa/grupo selecionado (a caixa em edição também). */
  deleteSelectedShape(): void { return this.ex('deleteSelectedShape', arguments); }

  // ───────────────────────── Inserir › Caixa de Texto ─────────────────────────

  /** Galeria Caixa de Texto: os modelos (nomes no idioma da interface) e, depois, os do
   *  usuário (Salvar Seleção na Galeria de Caixas de Texto — `user: true`). */
  textboxTemplates(): { id: string; name: string; user?: boolean }[] {
    const lang = uiLang(this);
    return [
      ...TEXTBOX_TEMPLATES.map((t) => ({ id: t.id, name: t.name[lang] })),
      ...this.userTextboxes().map((u) => ({ id: u.id, name: u.name, user: true })),
    ];
  }

  /** Itens da galeria do usuário: o w:drawing da caixa (com o conteúdo) e o nome. */
  private userTextboxes(): { id: string; name: string; xml: string }[] {
    const host = (this as { host?: import('./chrome-host.js').UniversalWriteHost | null }).host;
    let json: string | null = null;
    try { json = host?.loadTextboxGallery ? host.loadTextboxGallery() : localStorage.getItem('uw:textbox-gallery'); } catch { json = null; }
    try {
      const v = JSON.parse(json ?? '[]') as unknown;
      return Array.isArray(v) ? v.filter((x): x is { id: string; name: string; xml: string } => !!x && typeof x.id === 'string' && typeof x.xml === 'string' && x.xml.startsWith('<w:drawing')) : [];
    } catch { return []; }
  }
  private storeUserTextboxes(items: { id: string; name: string; xml: string }[]): void {
    const host = (this as { host?: import('./chrome-host.js').UniversalWriteHost | null }).host;
    const json = JSON.stringify(items);
    try { if (host?.saveTextboxGallery) host.saveTextboxGallery(json); else localStorage.setItem('uw:textbox-gallery', json); } catch { /* sem armazenamento */ }
  }

  /** Salvar Seleção na Galeria de Caixas de Texto: a caixa selecionada (formato, tamanho,
   *  posição e texto) vira um item da galeria do usuário. */
  saveSelectionToTextboxGallery(name?: string): boolean { return this.ex('saveSelectionToTextboxGallery', arguments); }

  /** Tira um item da galeria do usuário. */
  removeTextboxGalleryItem(id: string): void {
    this.storeUserTextboxes(this.userTextboxes().filter((u) => u.id !== id));
  }

  /** Variações do degradê do Preenchimento da Forma (claras e escuras), a partir da cor
   *  do preenchimento atual (ou Ênfase 1). */
  shapeGradientVariations(): { id: string; dark: boolean; fill: ShapeFill }[] {
    const st = this.selectedShape();
    const f = st && 'fill' in st.format ? (st.format as ShapeFormat).fill : null;
    const base: DmlColor = f?.kind === 'solid' ? { ...f.color, mods: (f.color.mods ?? []).filter(([k]) => k !== 'alpha') } : { kind: 'schemeClr', val: 'accent1' };
    return gradientVariations(base);
  }


  /** Definir como Caixa de Texto Padrão: o preenchimento, o contorno, os efeitos e as
   *  margens/direção da caixa selecionada vão para o tema (a:objectDefaults/a:txDef, como
   *  o Word) e valem para as caixas novas desenhadas. */
  setAsDefaultTextbox(): boolean { return this.ex('setAsDefaultTextbox', arguments); }


  /** Inserir › Caixa de Texto: o modelo `id` da galeria (caixa ancorada no parágrafo do
   *  cursor) — fica em edição com o texto de exemplo selecionado, para digitar por cima. */
  insertTextbox(id = 'simple'): boolean { return this.ex('insertTextbox', arguments); }

  drawTextbox(vertical = false): void { return this.ex('drawTextbox', arguments); }
  /** Desenhando uma caixa de texto (o próximo arrasto)? */
  drawingTextbox(): boolean { return this.ex('drawingTextbox', arguments); }
  cancelDrawTextbox(): void { return this.ex('cancelDrawTextbox', arguments); }


  // ───────────────────────── Criar / Quebrar Vínculo ─────────────────────────

  createTextboxLink(): boolean { return this.ex('createTextboxLink', arguments); }
  /** Esperando o clique da caixa seguinte (Criar Vínculo)? */
  linkingTextbox(): boolean { return this.ex('linkingTextbox', arguments); }
  cancelTextboxLink(): void { return this.ex('cancelTextboxLink', arguments); }


  /** Liga a caixa de texto da lista do Painel de Seleção (`key`) depois da selecionada. */
  linkTextboxTo(key: string): boolean { return this.ex('linkTextboxTo', arguments); }


  /** Quebrar Vínculo: as caixas depois da selecionada saem da cadeia (vazias) e o texto
   *  fica nas de antes (medido: link-break). */
  breakTextboxLink(): boolean { return this.ex('breakTextboxLink', arguments); }


  /** Imagem selecionada (Formato da Imagem) ou null. */
  selectedImage(): ImageState | null { return this.ex('selectedImage', arguments); }


  /** Prévia da imagem selecionada (o ORIGINAL, sem os ajustes a14, recortada e
   *  espelhada) em até w×h px — miniaturas das galerias Correções/Cor/Transparência. */
  selectedImagePreview(w: number, h: number): ImageData | null { return this.ex('selectedImagePreview', arguments); }

  /** Exclui a imagem selecionada. */
  deleteSelectedImage(): void { return this.ex('deleteSelectedImage', arguments); }


  /** Quebra de Texto Automática (Alinhado ao Texto, Quadrado, Comprimido, Através,
   *  Superior e Inferior, Atrás do Texto, Na Frente do Texto). Da linha para fora,
   *  a imagem fica onde estava (deslocamento relativo à coluna e ao parágrafo). */
  setImageWrap(kind: PicWrapKind): void { return this.ex('setImageWrap', arguments); }


  /** Galeria Posição: 'inline' ou "<top|center|bottom>-<left|center|right>" — com
   *  quebra Quadrado, alinhada à margem. */
  setImagePosition(preset: string): void { return this.ex('setImagePosition', arguments); }

  /** Mover com o Texto (posição vertical relativa ao parágrafo) × Corrigir Posição
   *  na Página (relativa à página) — a imagem não sai do lugar. */
  setImageMoveWithText(on: boolean): void { return this.ex('setImageMoveWithText', arguments); }

  /** Bloquear âncora. */
  // ───────────────────────── Painel de Seleção ─────────────────────────

  /** Objetos de desenho (DrawingML) do contexto para o Painel de Seleção — imagens
   *  flutuantes, caixas de texto, formas e grupos —, da frente para trás (relativeHeight),
   *  com nome (docPr), visibilidade (docPr hidden) e tipo. */
  selectionPaneItems(): { key: string; name: string; hidden: boolean; selected: boolean; kind: 'image' | 'textbox' | 'shape' | 'group' }[] { return this.ex('selectionPaneItems', arguments); }


  /** Seleciona o objeto da lista (oculto também: sem alças na página); `add` (Ctrl/Shift+clique)
   *  acrescenta/tira da seleção de vários objetos. */
  selectPaneItem(key: string, add = false): void { return this.ex('selectPaneItem', arguments); }

  /** Seleciona vários objetos de desenho de uma vez (chaves do Painel de Seleção). */
  selectPaneItems(keys: string[]): void { return this.ex('selectPaneItems', arguments); }

  /** Renomeia (docPr name; o do pic:cNvPr/VML acompanha). */
  renamePaneItem(key: string, name: string): void { return this.ex('renamePaneItem', arguments); }

  /** Mostrar/ocultar (docPr hidden): oculta não desenha nem afasta o texto. */
  setPaneItemHidden(key: string | null, hidden: boolean): void { return this.ex('setPaneItemHidden', arguments); }

  /** Alinhar (Organizar › Alinhar) em relação à margem (padrão) ou à página: o
   *  botão grava `<wp:align>` relativo a elas (medido: align-ui-left). Só imagens
   *  flutuantes. */
  alignImage(kind: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom', relativeTo?: 'margin' | 'page'): void { return this.ex('alignImage', arguments); }

  /** Alinhar à Página × Alinhar à Margem (vale para os próximos Alinhar). */
  imageAlignTo: 'margin' | 'page' = 'margin';

    setImageLockAnchor(on: boolean): void { return this.ex('setImageLockAnchor', arguments); }

  /** Altura/Largura (pontos). Com a proporção travada, mudar uma muda a outra. */
  setImageSize(o: { widthPt?: number; heightPt?: number; lockAspect?: boolean }): void { return this.ex('setImageSize', arguments); }

  /** Giro absoluto (graus, horário). */
  setImageRotation(deg: number): void { return this.ex('setImageRotation', arguments); }

  /** Girar 90° à direita (+90) ou à esquerda (−90). */
  rotateImage(deg: number): void { return this.ex('rotateImage', arguments); }

  /** Inverter na horizontal/vertical. */
  flipImage(axis: 'h' | 'v'): void { return this.ex('flipImage', arguments); }

  /** Texto Alt: descrição e "Marcar como decorativa". */
  setImageAltText(o: { text?: string; title?: string; decorative?: boolean }): void { return this.ex('setImageAltText', arguments); }

  /** Cor DrawingML (tema do documento + modificadores) → RRGGBB, como o desenho. */
  resolveDmlColor(c: DmlColor): string | undefined { return this.ex('resolveDmlColor', arguments); }

  /** Avançar/Recuar: ordem entre os flutuantes (relativeHeight) e frente/trás do texto. */
  arrangeImage(op: 'front' | 'back' | 'forward' | 'backward' | 'frontOfText' | 'behindText'): void { return this.ex('arrangeImage', arguments); }

  /** Cortar › Preencher / Ajustar: a imagem cobre (ou cabe) no quadro atual. */
  cropImageFillFit(mode: 'fill' | 'fit'): void { return this.ex('cropImageFillFit', arguments); }

  /** Cortar › Taxa de Proporção (w:h): a maior região centrada com a razão. */
  cropImageToAspect(w: number, h: number): void { return this.ex('cropImageToAspect', arguments); }

  /** Cortar › Cortar para Forma (nome do a:prstGeom). */
  cropImageToShape(prst: string): void { return this.ex('cropImageToShape', arguments); }

  /** Borda da Imagem: cor (null = Sem Contorno), espessura (pt) e tracejado. Sem
   *  contorno antes, a cor padrão é a do texto (tx1) e a espessura 0,75 pt. */
  setImageBorder(o: { color?: DmlColor | null; weightPt?: number; dash?: string }): void { return this.ex('setImageBorder', arguments); }

  /** Efeitos de Imagem: aplica a predefinição `preset` (ids de picture-ops) do tipo,
   *  ou tira o efeito (null = "Sem Sombra", "Sem Reflexo"…). */
/** Formatar Imagem (painel): valores exatos do contorno, sombra, reflexo,
   *  brilho, bordas suaves e 3D (EMU/60000 avos de grau, como o XML; null tira,
   *  ausente fica). */
  setImageFormat(o: { line?: PicLine | null; shadow?: PicShadow | null; reflection?: PicReflection | null; glow?: { rad: number; color: DmlColor } | null; softEdge?: number | null; threeD?: Pic3D | null }): void { return this.ex('setImageFormat', arguments); }

    setImageEffect(kind: 'shadow' | 'reflection' | 'glow' | 'softEdge' | 'bevel' | 'rotation', preset: string | null): void { return this.ex('setImageEffect', arguments); }

  // ───────── Ajustar: Correções, Cor, Transparência, Alterar, Redefinir, Compactar ─────────


  /** Correções e Cor (efeitos do Office 2010, a14): a imagem é processada como no
   *  Word e o original vai para a camada a14:imgLayer (PNG/JPEG — o Word aceita e
   *  reprocessa ao gravar). nitidez/brilho/contraste em −1..1, saturação 1 =
   *  original, temperatura em kelvin (6500 = original); omitidos ficam como estão. */
  setImageAdjust(o: { sharpen?: number; bright?: number; contrast?: number; saturation?: number; temperature?: number }): Promise<void> { return this.ex('setImageAdjust', arguments); }

  /** Transparência (0..100 %): a:alphaModFix. */
  setImageTransparency(pct: number): void { return this.ex('setImageTransparency', arguments); }

  /** Recolorir: predefinição (RECOLOR_PRESETS) ou uma cor (Mais Variações: tom
   *  duplo do preto até a cor escurecida, como as variações escuras). */
  setImageRecolor(preset: string | DmlColor): void { return this.ex('setImageRecolor', arguments); }

  /** Definir Cor Transparente (RRGGBB; null tira): a:clrChange. */
  setImageTransparentColor(hex: string | null): void { return this.ex('setImageTransparentColor', arguments); }

  startTransparentColorPick(): void { return this.ex('startTransparentColorPick', arguments); }


  /** Redefinir Imagem: tira contorno, efeitos, 3D, ajustes de cor e a14 (volta ao
   *  original da camada); com `size`, também o tamanho natural e o corte (medido:
   *  o giro e o espelho ficam no Redefinir Imagem). */
  resetImage(size = false): void { return this.ex('resetImage', arguments); }

  /** Alterar Imagem: troca os bytes mantendo a formatação, a posição e a largura
   *  (a altura segue a proporção da imagem nova); o corte e a camada a14 saem. */
  changeImage(data: Uint8Array, ext: string): Promise<void> { return this.ex('changeImage', arguments); }

  /** Alterar Imagem › De um Arquivo… */
  changeImageFromFile(): void { return this.ex('changeImageFromFile', arguments); }

  /** Alterar Imagem › Da Área de Transferência. */
  async changeImageFromClipboard(): Promise<boolean> {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        await this.changeImage(new Uint8Array(await blob.arrayBuffer()), type.slice(6) === 'jpeg' ? 'jpg' : type.slice(6));
        return true;
      }
    } catch { /* sem permissão ou sem imagem */ }
    return false;
  }

  /** Compactar Imagens: reamostra para `ppi` (220 Impressão, 150 Web, 96 E-mail;
   *  330 HD) e, com `deleteCropped`, recorta os pixels fora do corte; só a
   *  selecionada (padrão) ou todas. Fotos (JPEG) ficam JPEG; o resto, PNG. */
  compressImages(o: { ppi: number; deleteCropped: boolean; all?: boolean }): Promise<number> { return this.ex('compressImages', arguments); }

  /** Diálogo Layout (Posição, Quebra Automática de Texto, Tamanho) — tudo num
   *  passo de desfazer. Posições em pontos relativas à referência dada; `pct` em %
   *  da referência (sai com a posição absoluta de reserva, como o Word). */
  setImageLayout(o: ImageLayoutInput): void { return this.ex('setImageLayout', arguments); }

  /** Corte livre (frações 0..1 de cada lado da imagem inteira; negativas = margem). */
  setImageCrop(c: { l: number; t: number; r: number; b: number }): void { return this.ex('setImageCrop', arguments); }


  /** Scroll animado próprio (rAF + easeOutCubic) — 'smooth' nativo é no-op em
   *  alguns Chromium; instantâneo quando o SO pede movimento reduzido. */
  private scrollAnim = 0;
  private animateScrollTo(target: number): void {
    cancelAnimationFrame(this.scrollAnim);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.scrollTop = target;
      return;
    }
    const start = this.scrollTop;
    const dist = target - start;
    if (Math.abs(dist) < 2) { this.scrollTop = target; return; }
    const DURATION = 220;
    const t0 = performance.now();
    let started = false;
    const step = (now: number) => {
      started = true;
      const t = Math.min(1, (now - t0) / DURATION);
      const ease = 1 - Math.pow(1 - t, 3);
      this.scrollTop = start + dist * ease;
      if (t < 1) this.scrollAnim = requestAnimationFrame(step);
    };
    this.scrollAnim = requestAnimationFrame(step);
    // aba oculta/throttled: rAF não roda — completa instantâneo
    window.setTimeout(() => {
      if (!started) {
        cancelAnimationFrame(this.scrollAnim);
        this.scrollTop = target;
      }
    }, 80);
  }

  // ───────────────── motor de layout no canvas (visão de impressão) ─────────────────
  // O canvas pinta a MESMA árvore de layout do PDF (@universal-office/docx-layout,
  // validada contra os PDFs do Word). O motor recebe o estado VIVO (parágrafos
  // do modelo + tabelas ancoradas + seções), sem serializar; o cursor, a
  // seleção e o clique saem dos caracteres de cada linha (LaidOutLine.chars).
  // Visões web/rascunho/estrutura, a edição de cabeçalho/rodapé e de caixa de
  // texto continuam no layout legado (compõem sobre o instantâneo do corpo
  // pintado pelo motor). layout="legacy" desliga o motor; se ele lançar
  // exceção, o editor volta ao legado sozinho (console.warn).


  // ── layout incremental: edição confinada a UM parágrafo do corpo ──
  // O parágrafo é diagramado sozinho (documento sintético com a mesma
  // formatação/geometria). Antes da edição confere-se que esse layout isolado
  // reproduz EXATAMENTE as linhas e os itens do parágrafo na página (senão o
  // contexto importa: numeração, flutuantes, borda agrupada, campos…). Depois
  // da edição, se o nº de linhas e as alturas não mudaram, o resto do
  // documento não muda: só os itens do parágrafo são trocados na página.
  // Senão (ou na dúvida) o layout completo.


  // ───────────────────────── revisão ortográfica ─────────────────────────


  /**
   * Pasta dos pacotes de revisão (atributo `spellcheck-url`): o motor em
   * `<url>/spellcheck/index.js` e cada dicionário em `<url>/dictionary-<id>/index.js`;
   * `spellcheck-languages` restringe os idiomas servidos. O registro é da página
   * (como o FontResolver): vale para todos os editores. Tirar o atributo não desfaz.
   */
  private applySpellcheckUrl(): void {
    const baseUrl = this.getAttribute('spellcheck-url')?.trim();
    if (!baseUrl) return;
    const langs = parseIdList(this.getAttribute('spellcheck-languages'));
    configureSpellcheck({ baseUrl, ...(langs.length ? { languages: langs } : {}) });
  }

  /**
   * Idioma da revisão para o texto sem idioma no documento (atributo
   * `spellcheck-default-lang`, ex.: o idioma da interface do app hospedeiro).
   * Sem ele, `pt-BR`.
   */
  get spellcheckDefaultLang(): string | null { return this.getAttribute('spellcheck-default-lang'); }

  /** O `spellcheck-default-lang` válido (tag BCP 47), ou nada: tag inválida vale como ausente. */
  private spellDefaultLang(): string | undefined {
    const lang = this.getAttribute('spellcheck-default-lang')?.trim();
    return isLanguageTag(lang) ? lang : undefined;
  }
  set spellcheckDefaultLang(v: string | null) {
    if (v) this.setAttribute('spellcheck-default-lang', v); else this.removeAttribute('spellcheck-default-lang');
  }

  /** Pasta dos pacotes de revisão ortográfica (atributo `spellcheck-url`). */
  get spellcheckUrl(): string | null { return this.getAttribute('spellcheck-url'); }
  set spellcheckUrl(v: string | null) {
    if (v) this.setAttribute('spellcheck-url', v); else this.removeAttribute('spellcheck-url');
  }


  /** Sublinhado ondulado vermelho nas palavras erradas (adorno de tela: não vai
   *  para o PDF, a impressão nem o viewer). */
  private paintEngineSpelling(ctx: CanvasRenderingContext2D, pg: number): void { return this.exq('paintEngineSpelling', arguments); }

  // The screen overlays the engine's paint hook calls BY NAME on the element (rust-engine-review.ts `OVERLAY_METHODS`; a host
  // or the harness turns one off by replacing it on the instance): formatting marks, bookmark brackets, search hits.
  private paintEngineMarks(ctx: CanvasRenderingContext2D, pg: number): void { return this.exq('paintEngineMarks', arguments); }
  private paintBookmarkMarks(ctx: CanvasRenderingContext2D, pg: number): void { return this.exq('paintBookmarkMarks', arguments); }
  private paintSearchHits(ctx: CanvasRenderingContext2D, pg: number): void { return this.exq('paintSearchHits', arguments); }

  // The editing steps the engine's key handlers call BY NAME on the element (rust-review-clipboard.ts `call`: the Alt key
  // tips, Ctrl+Alt and PageUp/PageDown) — the element's names of 0.9, kept so a host's patch of one still sees the call.
  private refreshSelection(): void { return this.exq('refreshSelection', arguments); }
  private rebuildCanvases(): void { return this.exq('rebuildCanvases', arguments); }
  private scrollCaretIntoView(): void { return this.exq('scrollCaretIntoView', arguments); }
  private queueRefresh(): void { return this.exq('queueRefresh', arguments); }
  private type(text: string): void { return this.exq('type', arguments); }
  private moveCaret(dir: 'left' | 'right' | 'up' | 'down' | 'home' | 'end', extend: boolean): void { return this.exq('moveCaret', arguments); }
  private moveWord(dir: 1 | -1, extend: boolean): void { return this.exq('moveWord', arguments); }
  private deleteWord(dir: 1 | -1): void { return this.exq('deleteWord', arguments); }
  private hitTest(e: MouseEvent): DocPosition | null { return this.exq('hitTest', arguments); }
  private hitTestRaw(e: MouseEvent): DocPosition | null { return this.exq('hitTestRaw', arguments); }
  private popHistory(from: string[], to: string[]): void { return this.exq('popHistory', arguments); }
  private pressEnter(): void { return this.exq('pressEnter', arguments); }
  private updateTouchHandles(): void { return this.exq('updateTouchHandles', arguments); }
  private layout(): void { return this.exq('layout', arguments); }

  /** A revisão ortográfica está ligada (menu "Verificar ortografia ao digitar"). */
  spellCheckEnabled(): boolean { return !this.spellOff && !this.hasAttribute('nospellcheck'); }

  /** Liga/desliga a revisão nesta sessão (o atributo nospellcheck desliga de vez). */
  toggleSpellCheck(on?: boolean): void { return this.ex('toggleSpellCheck', arguments); }

  /** Palavra errada no cursor (do que já foi revisado; null = nenhuma / ainda não revisado). */
  spellingAtCaret(): (Misspelling & { para: number }) | null { return this.ex('spellingAtCaret', arguments); }

  /** Sugestões do Hunspell para a palavra (até `limit`, como o menu do Word). */
  spellingSuggestions(m: Misspelling, limit = 5): Promise<string[]> { return this.ex('spellingSuggestions', arguments); }

  /** Troca a palavra errada (se ela ainda está lá) — desfazível. */
  replaceSpelling(m: Misspelling & { para: number }, text: string): boolean { return this.ex('replaceSpelling', arguments); }

  /** "Ignorar tudo" (nesta sessão, em todos os documentos). */
  ignoreSpelling(word: string): void { return this.ex('ignoreSpelling', arguments); }

  /** "Adicionar ao dicionário" do usuário (persistido pelo motor). */
  addToDictionary(word: string): Promise<void> { return this.ex('addToDictionary', arguments); }

  /**
   * Estado da revisão ortográfica: `off` sem motor/dicionário registrado (sem `spellcheck-url` nem registro), `unavailable`
   * quando o motor não subiu (até `retrySpelling()`), senão o do motor (`idle` antes de ele ser pedido).
   */
  get spellingState(): 'off' | 'idle' | 'starting' | 'ready' | 'unavailable' {
    if (!spellcheckAvailable()) return 'off';
    return (this.exq('spellEngineState', []) as 'idle' | 'starting' | 'ready' | 'unavailable' | undefined) ?? 'idle';
  }

  /** Nova chance ao motor da revisão que falhou (o F7 chama antes de revisar). */
  retrySpelling(): void { this.exq('retrySpelling', []); }

  /**
   * Próxima palavra errada a partir do cursor (diálogo Ortografia): revisa os
   * parágrafos na hora, seleciona a palavra e a traz para a vista. `skip`: as
   * "ignorar uma vez" do diálogo. null = nada mais (dá a volta no documento).
   */
  nextMisspelling(skip: ReadonlySet<string> = new Set()): Promise<(Misspelling & { para: number }) | null> { return this.ex('nextMisspelling', arguments); }

  /** Inlines de plugin com desenho próprio: na caixa do texto de reserva que o
   *  motor diagramou (o motor não conhece a medida do plugin). */
  private paintEngineInlines(ctx: CanvasRenderingContext2D, pg: number, scale: number): void { return this.exq('paintEngineInlines', arguments); }


  /** Exibir Linhas de Grade das tabelas (só na tela; não vai para o arquivo nem para o PDF). */
  private gridlines = false;
  showTableGridlines(on: boolean): void {
    if (this.gridlines === on) return;
    this.gridlines = on;
    this.paint();
    this.chromeSync?.();
  }
  tableGridlinesShown(): boolean { return this.gridlines; }

  // ───────────── navegação: régua, títulos, busca, miniaturas, grade ─────────────
  // Regras puras em navigation.ts; fatos do Word em write/tools/nav-lab.

  /** Régua: a geometria no cursor — página, margens e colunas da seção, quadro
   *  do parágrafo (coluna, célula, cabeçalho/rodapé ou caixa), recuos e
   *  tabulações efetivos e as divisas da tabela. null sem documento ou nas
   *  visões sem régua (Leitura e Estrutura de Tópicos, como o Word). */
  getRulerInfo(): RulerInfo | null { return this.ex('getRulerInfo', arguments); }


  /** Recuos efetivos do parágrafo do cursor (twips, a partir do quadro; o
   *  estilo e a lista incluídos) — diálogo Parágrafo. */
  getParagraphIndents(): IndentInfo { return this.ex('getParagraphIndents', arguments); }

  /** Recuos dos parágrafos selecionados (twips, a partir do quadro): o que não
   *  vier fica como está. Como a régua do Word: valor absoluto em todos os
   *  parágrafos da seleção, gravando só o que difere do herdado (oráculo
   *  nav-lab ind-*). Um passo de desfazer. */
  setParagraphIndents(ind: Partial<IndentInfo>): void { return this.ex('setParagraphIndents', arguments); }

  /** Tabulações efetivas do parágrafo do cursor (as do estilo e da lista
   *  incluídas, sem as limpas) e a tabulação padrão do documento. */
  getTabStops(): { tabs: TabStopInfo[]; defaultTabTwips: number } { return this.ex('getTabStops', arguments); }

  /** Define as tabulações EFETIVAS dos parágrafos selecionados (a régua e o
   *  diálogo Tabulação montam a lista e chamam aqui). Grava o mínimo, como o
   *  Word: `clear` para herdada que sumiu, nada para igual à herdada (oráculo
   *  nav-lab tab-*). `only`: só mexe nestas posições (tabulação marcada/movida
   *  com vários parágrafos de tabulações diferentes selecionados). */
  setTabStops(tabs: readonly TabStopInfo[], only?: { add?: TabStopInfo[]; remove?: number[] }): void { return this.ex('setTabStops', arguments); }

  getDefaultTabStop(): number { return this.ex('getDefaultTabStop', arguments); }
  /** Muda a tabulação padrão (diálogo Tabulação): relayout e w:defaultTabStop no settings ao salvar. */
  setDefaultTabStop(twips: number): void { return this.ex('setDefaultTabStop', arguments); }


  // ─────────── layout do texto: hifenização, números de linha, quebras do parágrafo, Recuar/Espaçamento ───────────
  // Regras do Word medidas em write/tools/textlayout-lab (memória word-textlayout-oracle-facts).


  /** Opções de Hifenização do documento (a zona sem o elemento é a do Word pt-BR). */
  getHyphenation(): HyphenationInfo { return this.ex('getHyphenation', arguments); }
  /** Hifenização › Nenhuma / Automática (w:autoHyphenation; os hífens opcionais do
   *  texto ficam — oráculo hy-none-shy). Um passo de desfazer. */
  setHyphenation(mode: 'none' | 'auto'): void { return this.ex('setHyphenation', arguments); }
  /** Opções de Hifenização: automática, MAIÚSCULAS, zona (twips) e limite de hifens
   *  consecutivos (0 = sem limite). Um passo de desfazer; grava no settings.xml. */
  setHyphenationOptions(o: Partial<HyphenationInfo>): void { return this.ex('setHyphenationOptions', arguments); }


  /**
   * Hifenização Manual: a próxima palavra a hifenizar (null = acabou) — as que a
   * hifenização automática partiria no fim da linha, na ordem do texto, dentro da
   * seleção (sem seleção, o documento todo). A palavra fica selecionada. Depois:
   * `applyManualHyphenation(ponto)` (Sim: hífen opcional, w:softHyphen) ou
   * `skipManualHyphenation()` (Não); `endManualHyphenation()` encerra.
   */
  nextManualHyphenation(): Promise<ManualHyphenation | null> { return this.ex('nextManualHyphenation', arguments); }
  /** Sim: hífen opcional depois de `letters` letras da palavra proposta (um dos
   *  pontos, até o limite da linha). Um passo de desfazer. */
  applyManualHyphenation(letters: number): void { return this.ex('applyManualHyphenation', arguments); }
  /** Não: a palavra fica sem hífen e a procura segue depois dela. */
  skipManualHyphenation(): void { return this.ex('skipManualHyphenation', arguments); }
  /** Encerra a Hifenização Manual (Cancelar ou fim). */
  endManualHyphenation(): void { return this.ex('endManualHyphenation', arguments); }


  // ── números de linha (Layout › Números de Linha; Configurar Página › Layout)


  /** Números de linha das seções da seleção (a 1ª; `mixed` = as seções diferem). */
  getLineNumbering(): (LineNumberingInfo & { mixed: boolean }) | null { return this.ex('getLineNumbering', arguments); }
  /** Menu Números de Linha: Nenhum, Contínuo, Reiniciar a Cada Página/Seção — nas
   *  seções que a seleção toca; os outros valores ficam. Um passo de desfazer. */
  setLineNumbering(mode: LineNumberMode): void { return this.ex('setLineNumbering', arguments); }
  /** Diálogo Números de Linha: ligar, Iniciar em, Do texto (0 = Automático), Contar
   *  por e Numeração; `applyTo` como em Configurar Página. Um passo de desfazer. */
  setLineNumberingOptions(o: LineNumberingOptions, applyTo: SectionApplyTo = 'section'): void { return this.ex('setLineNumberingOptions', arguments); }

  /** Algum parágrafo da seleção suprime os números de linha? (o item do menu fica marcado) */
  lineNumbersSuppressed(): boolean { return this.ex('lineNumbersSuppressed', arguments); }
  /** Suprimir no Parágrafo Atual: alterna; com algum já suprimido, tira de todos
   *  (oráculo ln-suppress-mso-mixed). Funciona com a numeração desligada. */
  toggleLineNumberSuppression(): void { return this.ex('toggleLineNumberSuppression', arguments); }

  // ── Parágrafo › Quebras de linha e de página

  /** Valores EFETIVOS da aba Quebras de linha e de página (null = parágrafos diferentes). */
  getParagraphFlow(): ParagraphFlow | null { return this.ex('getParagraphFlow', arguments); }
  /** Aplica a aba Quebras de linha e de página aos parágrafos selecionados: grava só o
   *  que difere do herdado (desligar contra o estilo = w:val="0"). Um passo de desfazer. */
  setParagraphFlow(f: Partial<{ [K in keyof ParagraphFlow]: NonNullable<ParagraphFlow[K]> }>): void { return this.ex('setParagraphFlow', arguments); }

  // ── Layout › Parágrafo: caixas Recuar (Esquerda/Direita) e Espaçamento (Antes/Depois)

  /** Valores EFETIVOS das caixas (twips; 'auto' = Automático; null = parágrafos diferentes). */
  getParagraphLayout(): ParagraphLayoutInfo | null { return this.ex('getParagraphLayout', arguments); }
  /** Aplica as caixas aos parágrafos selecionados (o valor vale para todos; igual ao
   *  herdado não é gravado — oráculos nav-lab ind-* e textlayout-lab sp-*). Um passo
   *  de desfazer. */
  setParagraphLayout(v: Partial<{ left: number; right: number; before: number | 'auto'; after: number | 'auto' }>): void { return this.ex('setParagraphLayout', arguments); }

  // ── Configurar Página › Layout: início da seção e alinhamento vertical

  /** Início da seção (w:type) — "Aplicar a" como em Configurar Página. Um passo de desfazer. */
  setSectionStart(type: SectionType, applyTo: SectionApplyTo = 'section'): void { return this.ex('setSectionStart', arguments); }
  /** Alinhamento vertical do texto na página (w:vAlign: superior = sem elemento —
   *  oráculo sec-valign-*). Um passo de desfazer. */
  setVerticalAlignment(v: 'top' | 'center' | 'both' | 'bottom', applyTo: SectionApplyTo = 'section'): void { return this.ex('setVerticalAlignment', arguments); }

  /** Arrasta uma divisa de COLUNA da tabela do cursor (régua): `boundary` é a
   *  fronteira da grade (0 = borda esquerda) e `deltaTwips` o deslocamento —
   *  as duas colunas vizinhas trocam largura, como arrastar a borda. */
  resizeTableColumn(boundary: number, deltaTwips: number): boolean { return this.ex('resizeTableColumn', arguments); }
  /** Arrasta a base da LINHA `row` da tabela do cursor (régua vertical): altura mínima. */
  resizeTableRow(row: number, deltaTwips: number): boolean { return this.ex('resizeTableRow', arguments); }

  /** Títulos do corpo (aba Títulos do Painel de Navegação): nível 1–9, texto
   *  como o Word mostra (número da lista + texto, maiúsculas aplicadas), o
   *  parágrafo e a página. Títulos em tabela, cabeçalho ou caixa não entram. */
  getHeadings(): HeadingInfo[] { return this.ex('getHeadings', arguments); }

  /** Índice (em getHeadings) do título da seção onde está o cursor; -1 antes do 1º. */
  currentHeading(heads?: readonly HeadingInfo[]): number { return this.ex('currentHeading', arguments); }


  /** Vai ao título: cursor no começo dele, rolado para o alto da janela (como o painel do Word). */
  goToHeading(index: number): void { return this.ex('goToHeading', arguments); }


  /** Arrasta a seção do título `index` (o título e o que vem até o próximo de
   *  nível igual ou maior, tabelas incluídas) para antes do título `before`
   *  (getHeadings().length = fim do documento). Um passo de desfazer. */
  moveHeading(index: number, before: number): boolean { return this.ex('moveHeading', arguments); }


  promoteHeading(index: number): boolean { return this.ex('promoteHeading', arguments); }
  demoteHeading(index: number): boolean { return this.ex('demoteHeading', arguments); }

  /** Novo Título Antes/Depois (mesmo nível) ou Novo Subtítulo (nível + 1, no fim
   *  da seção): parágrafo vazio com o estilo Título N e o cursor nele. */
  insertHeading(index: number, where: 'before' | 'after' | 'sub'): boolean { return this.ex('insertHeading', arguments); }

  /** Exclui o título e todo o conteúdo dele (tabelas incluídas). */
  deleteHeading(index: number): boolean { return this.ex('deleteHeading', arguments); }

  /** Seleciona o título e o conteúdo dele. */
  selectHeading(index: number): void { return this.ex('selectHeading', arguments); }


  /** Procura no corpo e nas tabelas (a busca do Painel de Navegação): devolve
   *  as ocorrências com o trecho em volta, a página e o título da seção, e
   *  realça todas na tela (adorno, fora do PDF). Texto vazio limpa. */
  search(text: string, opts: FindOptions & { highlight?: boolean } = {}): SearchResult[] { return this.ex('search', arguments); }


  /** Limpa a busca (e o realce). */
  clearSearch(): void { return this.ex('clearSearch', arguments); }

  /** Seleciona a ocorrência `index` da última busca (entra na célula se preciso) e rola até ela. */
  goToSearchResult(index: number): boolean { return this.ex('goToSearchResult', arguments); }

  // ───────────────────────── Localizar e Substituir / Ir para ─────────────────────────


  /**
   * Localizar (Localizar e Substituir › Localizar Próxima): seleciona a próxima ocorrência a
   * partir da seleção — para baixo, para cima ou em tudo (dá a volta, `wrapped`). Vale no corpo
   * e nas tabelas. Opções e especiais como no Word (find-engine.ts, medidos).
   */
  findNextMatch(q: FindQuery, o: FindRunOptions = {}): FindOutcome { return this.ex('findNextMatch', arguments); }

  /** Quantas ocorrências há (corpo e tabelas; ou só na seleção). */
  countMatches(q: FindQuery, o: FindRunOptions = {}): number { return this.ex('countMatches', arguments); }


  /** Realce de Leitura › Realçar Tudo: realça todas as ocorrências (adorno de tela); devolve
   *  quantas. `clearSearch()` limpa. */
  highlightMatches(q: FindQuery, o: FindRunOptions = {}): number { return this.ex('highlightMatches', arguments); }

  /** Localizar em › Documento Principal (ou Seleção Atual): seleciona TODAS as ocorrências do
   *  corpo (seleção não contígua, como o Word); devolve quantas. As das tabelas só contam. */
  selectAllMatches(q: FindQuery, o: FindRunOptions = {}): number { return this.ex('selectAllMatches', arguments); }


  /**
   * Substituir: se a seleção é uma ocorrência, troca-a (texto, especiais, caixa adaptada,
   * formatação) e vai à próxima; senão só localiza. `replaceFormat`: a formatação do texto novo.
   */
  replaceMatch(q: FindQuery, replacement: string, o: FindRunOptions & { replaceFormat?: FindFormat } = {}): FindOutcome & { replaced: boolean } { return this.ex('replaceMatch', arguments); }

  /**
   * Substituir Tudo (corpo e tabelas, ou só na seleção): um passo de desfazer; o texto novo
   * não é procurado de novo. Devolve quantas trocou (ou o erro do padrão).
   */
  replaceAllMatches(q: FindQuery, replacement: string, o: FindRunOptions & { replaceFormat?: FindFormat } = {}): { count: number; error?: string } { return this.ex('replaceAllMatches', arguments); }

  /**
   * Ir para (Localizar e Substituir › Ir para, Ctrl+G/F5): página, seção, linha, indicador,
   * comentário, nota de rodapé/fim, campo, tabela, gráfico, equação, objeto ou título. `target`:
   * número ("5"), deslocamento ("+2", "-1"), vazio = o próximo; no indicador o nome; no campo o
   * nome do campo (vazio = qualquer); no comentário o revisor (vazio = qualquer).
   */
  goTo(what: GoToWhat, target = ''): boolean { return this.ex('goTo', arguments); }


  /** Desenha a página `page` do layout de impressão num canvas (miniatura da aba
   *  Páginas), com `cssWidth` px de largura. false fora do layout de impressão. */
  paintPageThumbnail(page: number, canvas: HTMLCanvasElement, cssWidth: number): boolean { return this.ex('paintPageThumbnail', arguments); }

  /**
   * Miniatura de um modelo das galerias de Cabeçalho/Rodapé/Número de Página,
   * diagramada pelo motor (o mesmo do documento) numa página com a geometria da
   * seção do cursor: a faixa do cabeçalho (ou do rodapé); Margens da Página e
   * Posição Atual mostram a página inteira / a linha. false = sem motor/modelo.
   */
  paintHeaderFooterTemplate(gallery: HfGallery, id: string, canvas: HTMLCanvasElement, cssWidth: number): boolean { return this.ex('paintHeaderFooterTemplate', arguments); }

  /** Número de páginas do layout de impressão (0 nas outras visões). */
  layoutPageCount(): number { return this.ex('layoutPageCount', arguments); }

  /** Vai para a página `page` (índice 0): o topo dela no alto da área visível. */
  goToPage(page: number): void { return this.ex('goToPage', arguments); }


  /** Mostra a grade do documento (Exibir > Linhas de Grade). Não vai para o arquivo. */
  showGridlines(on: boolean): void { return this.ex('showGridlines', arguments); }
  gridlinesShown(): boolean { return this.ex('gridlinesShown', arguments); }


  private paintDocGrid(ctx: CanvasRenderingContext2D, pg: number, scale: number): void { return this.exq('paintDocGrid', arguments); }


  // ───────────── cabeçalho/rodapé no motor ─────────────


  // ───────────── edição de célula de tabela (motor) ─────────────


  /** Editando uma célula de tabela? */
  editingTableCell(): boolean { return this.ex('editingTableCell', arguments); }

  // ───────────────────────── notas de rodapé e de fim ─────────────────────────


  /** Nota em edição (null fora da área de notas). */
  editingNote(): { kind: NoteKind; id: number } | null { return this.ex('editingNote', arguments); }


  /** Pode inserir nota aqui? (corpo e células; o Word recusa em cabeçalho/rodapé,
   *  caixa de texto e dentro de nota — oráculo notes-lab, fn-header) */
  canInsertNote(): boolean { return this.ex('canInsertNote', arguments); }

  /** Pode inserir campo (referência cruzada, índice de ilustrações) ou hiperlink na
   *  seleção? Não num controle de conteúdo de texto sem formatação (texto, data, caixa
   *  de combinação, lista suspensa): o Word recusa e o arquivo com o campo/hiperlink
   *  ali fica "corrompido" (corpus: lossless-check --refs × word-open-check -Refs). */
  canInsertField(): boolean { return this.ex('canInsertField', arguments); }


  /** Insere uma nota de rodapé no cursor (no FIM da seleção, sem apagá-la) e leva o
   *  cursor ao texto dela. `mark`: marca personalizada (não numerada). Devolve o id. */
  insertFootnote(opts: { mark?: string } = {}): number | null { return this.ex('insertFootnote', arguments); }

  /** Insere uma nota de fim no cursor (ver insertFootnote). */
  insertEndnote(opts: { mark?: string } = {}): number | null { return this.ex('insertEndnote', arguments); }


  /** Quantas notas de cada tipo o documento referencia. */
  noteCount(kind: NoteKind): number { return this.ex('noteCount', arguments); }

  /** Próxima nota (dir 1) ou anterior (-1) do tipo: no texto, o cursor vai para
   *  ANTES da referência; dentro da área de notas, para o início da nota seguinte
   *  (oráculo notes-lab, goto-next/goto-in-note). false = não há. */
  nextNote(kind: NoteKind = 'footnote', dir: 1 | -1 = 1): boolean { return this.ex('nextNote', arguments); }

  /** Mostrar Notas: no texto, vai para a nota (do tipo dado, ou o que houver) da
   *  referência no cursor ou da seguinte; dentro da nota, volta à referência
   *  (cursor depois dela). false = sem notas. */
  showNotes(kind?: NoteKind): boolean { return this.ex('showNotes', arguments); }

  /** Abre a nota para edição, cursor no fim do texto dela. */
  openNote(kind: NoteKind, id: number): boolean { return this.ex('openNote', arguments); }

  /** Vai para a referência da nota no texto (cursor logo depois dela). */
  goToNoteRef(kind: NoteKind, id: number): boolean { return this.ex('goToNoteRef', arguments); }

  /** Opções de nota da seção do cursor (formato, início, numeração, local, colunas). */
  getNoteOptions(kind: NoteKind = 'footnote'): NoteOptions { return this.ex('getNoteOptions', arguments); }

  /**
   * Muda as opções de nota, como o diálogo "Notas de Rodapé e de Fim": em toda a
   * seção do cursor (`section`) ou no documento (`document`, padrão). O Word grava
   * no sectPr das seções alcançadas e, no documento (ou na 1ª seção), no settings;
   * o local da nota de fim só no settings (oráculo notes-lab, opt-* / sec2-*). Com
   * numeração que reinicia (seção/página), o início é 1 (o Word recusa outro).
   */
  setNoteOptions(kind: NoteKind, o: Partial<NoteOptions>, scope: 'section' | 'document' = 'document'): void { return this.ex('setNoteOptions', arguments); }

  /**
   * Converte notas: todas as de rodapé em de fim, as de fim em de rodapé, ou troca
   * as duas (diálogo Converter), ou só uma (`only`). O conteúdo passa a usar os
   * estilos de nota do outro tipo (oráculo notes-lab, cv-*).
   */
  convertNotes(mode: 'toEndnotes' | 'toFootnotes' | 'swap', only?: { kind: NoteKind; id: number }): number { return this.ex('convertNotes', arguments); }


  // ───────────── tabelas: seleção de células, operações e API ─────────────


  /**
   * Insere uma tabela no cursor, como o botão Inserir Tabela: estilo "Tabela com
   * grade", colunas iguais na largura disponível e o cursor na 1ª célula. No
   * meio de um parágrafo, ele é dividido; dentro de uma célula, a tabela fica
   * aninhada. `autofit`/`colWidthTwips` = opções do diálogo Inserir Tabela.
   */
  insertTable(rows: number, cols: number, opts: { autofit?: 'fixed' | 'content' | 'window'; colWidthTwips?: number } = {}): void { return this.ex('insertTable', arguments); }

  insertRowAbove(): void { return this.ex('insertRowAbove', arguments); }
  insertRowBelow(): void { return this.ex('insertRowBelow', arguments); }
  insertColumnLeft(): void { return this.ex('insertColumnLeft', arguments); }
  insertColumnRight(): void { return this.ex('insertColumnRight', arguments); }

  /** Inserir Células: deslocar à direita/para baixo, ou linha/coluna inteira. */
  insertCells(shift: 'right' | 'down' | 'row' | 'column' = 'down'): void { return this.ex('insertCells', arguments); }

  deleteRow(): void { return this.ex('deleteRow', arguments); }

  deleteColumn(): void { return this.ex('deleteColumn', arguments); }

  deleteTable(): void { return this.ex('deleteTable', arguments); }

  /** Excluir Células: deslocar à esquerda/para cima, ou linha/coluna inteira. */
  deleteCells(shift: 'left' | 'up' | 'row' | 'column' = 'left'): void { return this.ex('deleteCells', arguments); }


  mergeCells(): void { return this.ex('mergeCells', arguments); }

  /** Dividir Células em `cols` × `rows` (padrão do diálogo: 2 × 1, mesclar antes). */
  splitCell(cols = 2, rows = 1, mergeFirst = true): void { return this.ex('splitCell', arguments); }

  /** Dividir Tabela antes da linha do cursor (parágrafo vazio entre as partes;
   *  na 1ª linha, o parágrafo entra antes da tabela, como Ctrl+Shift+Enter). */
  splitTable(): void { return this.ex('splitTable', arguments); }

  /** Selecionar célula / linha / coluna / tabela (como o menu Selecionar). */
  selectCell(): void { return this.ex('selectCell', arguments); }
  selectRow(): void { return this.ex('selectRow', arguments); }
  selectColumn(): void { return this.ex('selectColumn', arguments); }
  selectTable(): void { return this.ex('selectTable', arguments); }


  /** Distribuir Linhas: as selecionadas (ou todas) com a média das alturas exibidas. */
  distributeRows(): void { return this.ex('distributeRows', arguments); }

  /** Distribuir Colunas: as selecionadas (com o cursor numa célula, todas). */
  distributeColumns(): void { return this.ex('distributeColumns', arguments); }

  /** Altura das linhas selecionadas (twips; 0 = automática). */
  setRowHeight(twips: number, rule: 'atLeast' | 'exact' = 'atLeast'): void { return this.ex('setRowHeight', arguments); }

  /** Largura das colunas selecionadas (twips) — a tabela alarga/encolhe, como no Word. */
  setColumnWidth(twips: number): void { return this.ex('setColumnWidth', arguments); }

  /** AutoAjuste: ao conteúdo, à janela ou largura fixa da coluna. */
  autoFitTable(mode: 'content' | 'window' | 'fixed'): void { return this.ex('autoFitTable', arguments); }

  /** Alinhamento na célula (os 9 botões): horizontal nos parágrafos + vAlign. */
  setCellAlignment(h: 'left' | 'center' | 'right' | 'both', v: 'top' | 'center' | 'bottom'): void { return this.ex('setCellAlignment', arguments); }

  /** Direção do texto das células: vertical acrescenta não-dividir e altura
   *  mínima de 2 cm na linha e recuo de 0,2 cm nos parágrafos (medido). */
  setTextDirection(dir: 'lrTb' | 'tbRl' | 'btLr'): void { return this.ex('setTextDirection', arguments); }

  /** O botão Direção do Texto: horizontal → para baixo (tbRl) → para cima (btLr) → horizontal. */
  cycleTextDirection(): void { return this.ex('cycleTextDirection', arguments); }

  /** Repetir Linhas de Cabeçalho: liga/desliga nas linhas da 1ª até a seleção. */
  toggleRepeatHeaderRows(): void { return this.ex('toggleRepeatHeaderRows', arguments); }

  /** Margens padrão das células (twips), espaçamento entre células e redimensionar automaticamente. */
  setTableCellMargins(m: { top?: number; left?: number; bottom?: number; right?: number }, spacingTwips?: number, autoResize?: boolean): void { return this.ex('setTableCellMargins', arguments); }

  /** Converter em Texto: a tabela vira parágrafos (separador: tabulação, parágrafo, ; ou outro). */
  // ───────────────── classificar ─────────────────

  /** O que o Classificar ordenaria agora: linhas da tabela (do cursor/seleção) ou parágrafos. */
  sortInfo(separator?: SortOptions['separator']): SortInfo | null { return this.ex('sortInfo', arguments); }

  /**
   * Classificar: as linhas da tabela do cursor (todas, ou as da seleção de
   * células) ou os parágrafos selecionados (sem seleção: todos). Colunas
   * contam a partir de 0 (na tabela, colunas da grade; nos parágrafos com
   * separador, campos). Devolve false se nada mudou ou se a tabela tem células
   * mescladas (o Word recusa) — o evento uw-sort-error avisa.
   */
  sort(req: SortRequest): boolean { return this.ex('sort', arguments); }

  convertTableToText(separator: TextSeparator = 'tab'): void { return this.ex('convertTableToText', arguments); }

  /**
   * Converter Texto em Tabela: os parágrafos da seleção viram linhas (cortadas
   * no separador; com separador de parágrafo, `cols` por linha). Sem separador,
   * detecta como o diálogo (tabulação, ponto e vírgula, parágrafos). A tabela
   * nova fica selecionada. Devolve false sem seleção no corpo.
   */
  convertTextToTable(opts: { separator?: TextSeparator; cols?: number; autofit?: 'fixed' | 'content' | 'window'; colWidthTwips?: number } = {}): boolean { return this.ex('convertTextToTable', arguments); }

  // ───────────── tabelas: Design da Tabela ─────────────


  /**
   * Estilos para a galeria Estilos de Tabela, na ordem do Word: os do
   * documento que não são internos (Personalizado) e os internos — os modernos
   * (Tabelas Simples, de Grade, de Lista) ou, em documento em modo de
   * compatibilidade, os do Word 2010.
   */
  tableStyleList(): Promise<TableStyleInfo[]> { return this.ex('tableStyleList', arguments); }

  /** A mesma lista, já (null enquanto os estilos internos carregam — ao
   *  terminar, uw-styles-change avisa as barras). */
  tableStyleListNow(): TableStyleInfo[] | null { return this.ex('tableStyleListNow', arguments); }

  /** Aplica o estilo de tabela (nome inglês do w:name; null = Limpar). Como o
   *  Word, apaga o sombreamento direto das células; a formatação do texto fica. */
  setTableStyle(name: string | null): Promise<void> { return this.ex('setTableStyle', arguments); }

  /** Opções de Estilo de Tabela (as caixas do Design da Tabela). */
  setTableStyleOptions(o: { headerRow?: boolean; totalRow?: boolean; bandedRows?: boolean; firstColumn?: boolean; lastColumn?: boolean; bandedColumns?: boolean }): void { return this.ex('setTableStyleOptions', arguments); }

  /** Cores do tema do documento (chaves do theme1.xml; sem tema, o do Office 2023) — paletas da interface. */
  documentThemeColors(): Record<string, string> { return this.ex('documentThemeColors', arguments); }


  /**
   * Sombreamento das células: "RRGGBB", uma cor do tema
   * ({ themeColor: 'accent1', tint?: '33', shade?: 'BF' } — grava themeFill como
   * o Word) ou null (Sem Cor). Tabela inteira selecionada: também o tblPr.
   */
  setCellShading(
    color: string | { themeColor: string; tint?: string; shade?: string } | null,
    /** padrão (Bordas e Sombreamento › Sombreamento): w:val (pct10, horzStripe…) e a cor dele */
    pattern?: { val: string; color?: string } | null,
    /** 'table' = a tabela toda (como a seleção da tabela inteira); padrão: a seleção */
    applyTo?: 'cell' | 'table',
  ): void { return this.ex('setCellShading', arguments); }

  /**
   * Bordas lado a lado (Bordas e Sombreamento): cada lado com a sua linha
   * (null = sem borda; ausente = como está), num passo de desfazer. 'table' =
   * a tabela toda (w:tblBorders), 'cell' = as células selecionadas.
   */
  setTableBorderSides(sides: Partial<Record<'top' | 'left' | 'bottom' | 'right' | 'insideH' | 'insideV', BorderSpec | null>>, applyTo: 'cell' | 'table' = 'cell'): void { return this.ex('setTableBorderSides', arguments); }

  /** Bordas do parágrafo (Bordas e Sombreamento, Aplicar a: Parágrafo); null = nenhuma. */
  setParagraphBorders(sides: Partial<Record<ParaBorderSide, BorderSpec | null>> | null): void { return this.ex('setParagraphBorders', arguments); }

  /**
   * Botão Bordas da Página Inicial nos parágrafos da seleção (medido no Word): cada item
   * liga os lados dele (simples, ½ pt, automática; afastamento 1 pt em cima/embaixo/entre e
   * 4 pt dos lados) ou, se TODOS os parágrafos já os têm, tira; 'none' tira tudo; 'inside'
   * e 'insideH' = entre parágrafos (w:between); 'insideV' = barra (w:bar).
   */
  paragraphBorderPreset(kind: 'bottom' | 'top' | 'left' | 'right' | 'none' | 'all' | 'outside' | 'inside' | 'insideH' | 'insideV'): void { return this.ex('paragraphBorderPreset', arguments); }

  /** Quais lados de borda TODOS os parágrafos da seleção têm (estado do botão Bordas). */
  paragraphBorderSides(): ParaBorderSide[] { return this.ex('paragraphBorderSides', arguments); }

  /**
   * Linha Horizontal (botão Bordas): substitui a seleção pela linha que o Word insere —
   * `<w:pict><v:rect style="width:0;height:1.5pt" o:hralign="center" o:hrstd="t" o:hr="t"
   * fillcolor="#a0a0a0" stroked="f"/></w:pict>` — num parágrafo próprio.
   */
  insertHorizontalLine(): void { return this.ex('insertHorizontalLine', arguments); }


  /** Bordas do parágrafo do cursor como specs (diálogo). */
  getParagraphBorders(): Partial<Record<ParaBorderSide, BorderSpec>> { return this.ex('getParagraphBorders', arguments); }


  /** Caneta das bordas (Estilo, Espessura e Cor da Caneta): o padrão do Word é simples, ½ pt, automática. */
  private borderPen: BorderSpec = { val: 'single', sz: 4, space: 0, color: 'auto' };
  getBorderPen(): BorderSpec { return { ...this.borderPen }; }
  setBorderPen(p: Partial<BorderSpec>): void {
    this.borderPen = { ...this.borderPen, ...p };
    this.dispatchEvent(new CustomEvent('uw-borderpen', { detail: this.getBorderPen() }));
  }

  /**
   * Bordas (o menu Bordas): aplica a caneta (ou `spec`) aos lados pedidos da
   * seleção. Tabela inteira → w:tblBorders como diferença do estilo; células
   * → w:tcBorders nas duas células de cada aresta (medido).
   */
  setCellBorders(kind: BorderKind, spec?: BorderSpec | null): void { return this.ex('setCellBorders', arguments); }

  /**
   * Miniatura de um estilo de tabela (galeria): tabela 5 × 5 com as opções de
   * estilo atuais, diagramada e pintada pelo próprio motor no canvas dado.
   */
  renderTableStyleThumb(canvas: HTMLCanvasElement, name: string, look?: TblLook): Promise<void> { return this.ex('renderTableStyleThumb', arguments); }

  /**
   * Prévia de um estilo de tabela AINDA NÃO gravado (diálogo Novo/Modificar
   * Estilo de Tabela): o w:style cru é lido como se estivesse no documento e a
   * tabela de amostra (com texto, como a do Word) é pintada pelo motor.
   */
  renderTableStyleXmlThumb(canvas: HTMLCanvasElement, styleXml: string, look?: TblLook): void { return this.ex('renderTableStyleXmlThumb', arguments); }


  // ───────────── Novo/Modificar Estilo de Tabela ─────────────

  /** O w:style de tabela (pelo nome inglês/w:name ou id) como está — ou como entraria (interno ainda fora do documento). */
  tableStyleXml(nameOrId: string): Promise<{ id: string; xml: string; inDoc: boolean } | null> { return this.ex('tableStyleXml', arguments); }

  /** Estilos de tabela do documento e internos (base do Novo Estilo): [id, nome]. */
  tableStyleBases(): { id: string; name: string }[] { return this.ex('tableStyleBases', arguments); }

  /** id livre para um estilo novo (regra do Word para o w:styleId). */
  newTableStyleId(name: string): string { return this.ex('newTableStyleId', arguments); }

  /**
   * Grava um estilo de tabela (novo ou modificado) no styles.xml — um passo
   * de desfazer junto com a folha — e, com `apply`, o aplica à tabela do cursor.
   * Os estilos de que ele depende (base interna) entram antes.
   */
  saveTableStyle(xml: string, opts: { apply?: boolean; basedOnName?: string } = {}): boolean { return this.ex('saveTableStyle', arguments); }

  // ───────────── tabelas: mouse e teclado ─────────────


  // ───────────────── Planilha do Excel incorporada ─────────────────

  /**
   * Carregador do <universal-sheet> (produto Sheet) para a Planilha do Excel
   * incorporada — a página o fornece (ex.: `() => import('@universal-office/sheet')`);
   * sem ele, vale o componente já registrado na página.
   */
  sheetLoader: (() => Promise<unknown>) | null = null;

  /** Dá para inserir/editar planilhas incorporadas (o componente existe ou é carregável). */
  canEmbedSpreadsheet(): boolean { return !!customElements.get('universal-sheet') || !!this.sheetLoader; }


  /** Inserir › Tabela › Planilha do Excel: uma pasta em branco, editada já no diálogo; OK insere o objeto. */
  insertSpreadsheet(): Promise<boolean> { return this.ex('insertSpreadsheet', arguments); }

  /** Edita a planilha incorporada (duplo clique no objeto; `at` = a posição do objeto, sem ela o do cursor); o objeto passa a ser gravado como novo. */
  editEmbeddedObject(at?: DocPosition | null): Promise<boolean> { return this.ex('editEmbeddedObject', arguments); }


  // ───────────────── Tabelas Rápidas ─────────────────

  /** Tabelas Rápidas (conteúdo próprio, no idioma da interface): calendário do mês, lista tabular, matriz, com subtítulos e tabela dupla. */
  quickTables(): { id: string; label: { en: string; pt: string; es: string } }[] {
    return [
      { id: 'calendar', label: { en: 'Calendar (this month)', pt: 'Calendário (este mês)', es: 'Calendario (este mes)' } },
      { id: 'tabular', label: { en: 'Tabular List', pt: 'Lista Tabular', es: 'Lista tabular' } },
      { id: 'matrix', label: { en: 'Matrix', pt: 'Matriz', es: 'Matriz' } },
      { id: 'subheads', label: { en: 'With Subheads', pt: 'Com Subtítulos', es: 'Con subtítulos' } },
      { id: 'double', label: { en: 'Double Table', pt: 'Tabela Dupla', es: 'Tabla doble' } },
    ];
  }

  /** Insere uma Tabela Rápida no cursor (como Inserir Tabela, já com conteúdo e estilo). */
  insertQuickTable(id: string): Promise<boolean> { return this.ex('insertQuickTable', arguments); }

  // ───────────────── tabelas: área de transferência ─────────────────


  /**
   * Colar células: 'overwrite' substitui a partir da célula do cursor/seleção
   * (cria linhas se faltar), 'rows' insere as linhas acima da linha do cursor,
   * 'nest' aninha a tabela na célula, 'text' cola só o texto. Fora de tabela:
   * a tabela entra no cursor ('merge'/'overwrite' viram tabela nova).
   */
  pasteCells(mode?: 'overwrite' | 'rows' | 'nest' | 'text'): boolean { return this.ex('pasteCells', arguments); }


  // ───────────── tabelas: mouse (bordas, alças, pincel, borracha, lápis) ─────────────

  /** Ferramenta de tabela ativa: Pincel de Bordas, Borracha ou Desenhar Tabela. */
  private tableTool: 'painter' | 'eraser' | 'draw' | null = null;

  /** Ferramenta de tabela (Pincel de Bordas, Borracha, Desenhar Tabela); null desliga (Esc também). */
  setTableTool(tool: 'painter' | 'eraser' | 'draw' | null): void {
    this.tableTool = this.tableTool === tool ? null : tool;
    this.style.cursor = this.tableTool ? 'crosshair' : '';
    this.dispatchEvent(new CustomEvent('uw-tabletool', { detail: { tool: this.tableTool } }));
    this.chromeSync?.();
  }
  getTableTool(): 'painter' | 'eraser' | 'draw' | null { return this.tableTool; }


  /** O que o Converter Texto em Tabela daria com a seleção: separador (detectado
   *  como o diálogo, se não vier), colunas e linhas. null numa tabela/cabeçalho. */
  textToTableGuess(separator?: TextSeparator, cols?: number): { separator: TextSeparator; cols: number; rows: number } | null { return this.ex('textToTableGuess', arguments); }

  /** Estado da tabela do cursor/seleção (null fora de tabela) — barras e diálogos. */
  // ───────────────── fórmula de tabela ─────────────────


  /** Fórmula sugerida para a célula do cursor ("=SUM(ABOVE)", "=SUM(LEFT)" ou "="). */
  suggestFormula(): string { return this.ex('suggestFormula', arguments); }

  /** Resultado que a fórmula daria na célula do cursor (sem inserir). */
  previewFormula(formula: string, numberFormat?: string): string { return this.ex('previewFormula', arguments); }

  /** Insere um campo de fórmula (= …) no cursor, com o resultado já calculado.
   *  `numberFormat` é a imagem numérica \# do Word ("#.##0,00", "0%"…). */
  insertFormula(formula?: string, numberFormat?: string): boolean { return this.ex('insertFormula', arguments); }


  getTableState(): TableState | null { return this.ex('getTableState', arguments); }


  /** Propriedades da Tabela (guias Tabela, Linha, Coluna, Célula e Texto Alt) num passo de desfazer. */
  setTableProperties(p: TablePropertiesInput): void { return this.ex('setTableProperties', arguments); }

  /** Mudou só a apresentação (zoom, tema, marcas, proteção): com o motor o
   *  layout continua válido — refaz canvases e pintura, sem diagramar. */
  private refreshView(): void { return this.exq('refreshView', arguments); }


  // ───────────────────────── pintura ─────────────────────────

  refresh(): void { return this.ex('refresh', arguments); }

  /** Mantém a textarea-proxy JUNTO AO CARET: o browser rola o elemento
   *  focado para a vista ao digitar — se a proxy ficasse no fim do
   *  documento, digitar saltava a rolagem para o final. De quebra, o
   *  popup de IME aparece na posição certa. */
  private positionProxy(): void { return this.exq('positionProxy', arguments); }


  /** Páginas com buffer alocado e pintado (virtualização para zoom alto). */
  private allocatedPages = new Set<number>();
  private scrollPaintQueued = false;

  /** Fator de buffer: dpr, limitado para o canvas não passar de 4096px. */
  private bufferScaleFor(canvas: HTMLCanvasElement): number {
    const dpr = window.devicePixelRatio || 1;
    const cssW = parseFloat(canvas.style.width) || 794;
    const cssH = parseFloat(canvas.style.height) || 1123;
    // limites REAIS do Chromium: ~16384px por dimensão e área máx 16384².
    // O cap antigo de 4096 derrubava a resolução das visões CONTÍNUAS (Web/
    // Leitura usam UMA tela com a altura do doc inteiro) → upscale → embaçado.
    const MAX_DIM = 16384, MAX_AREA = 16384 * 16384;
    return Math.min(dpr, MAX_DIM / cssW, MAX_DIM / cssH, Math.sqrt(MAX_AREA / (cssW * cssH)));
  }


  /** Garante buffer+pintura das páginas visíveis (e vizinhas); libera longe. */
  private ensureVisiblePainted(): void {
    if (this.canvases.length === 0) return;
    // fallback p/ contexto sem altura (preview/headless): trata como 1 tela
    const viewH = this.clientHeight || 900;
    const viewTop = this.scrollTop - viewH;        // 1 tela antes
    const viewBottom = this.scrollTop + viewH * 2; // 1 tela depois
    const need = new Set<number>();
    this.canvases.forEach((c, i) => {
      if (c.style.display === 'none') return; // páginas ocultas (fora do spread em Leitura)
      const top = c.offsetTop;
      const bottom = top + c.offsetHeight;
      if (bottom >= viewTop && top <= viewBottom) need.add(i);
    });
    let dirty = false;
    for (const i of need) {
      if (!this.allocatedPages.has(i)) {
        const c = this.canvases[i]!;
        const bs = this.bufferScaleFor(c);
        c.width = Math.round(parseFloat(c.style.width) * bs);
        c.height = Math.round(parseFloat(c.style.height) * bs);
        this.allocatedPages.add(i);
        dirty = true;
      }
    }
    // libera buffers de páginas muito longe (memória em zoom alto)
    for (const i of [...this.allocatedPages]) {
      if (!need.has(i)) {
        const c = this.canvases[i]!;
        const top = c.offsetTop;
        if (top > viewBottom + viewH * 3 || top + c.offsetHeight < viewTop - viewH * 3) {
          c.width = 1;
          c.height = 1;
          this.allocatedPages.delete(i);
        }
      }
    }
    if (dirty) this.paint(need);
  }

  private paint(filter?: Set<number>): void { return this.exq('paint', arguments); }


  /**
   * The PDF of the document as it is now: saved (with the edits; without edits, the original bytes), laid out and painted by
   * the engine, with the fonts the editor resolved (the font file; without an embedding licence, the metric-compatible
   * substitute) and those embedded in the document. Gate W5: written in a Web Worker (`chunks/uo-pdf-worker.js`; without one,
   * on the main thread page by page); `o.signal` aborts it (the promise rejects with `signal.reason`), `o.monitor` receives
   * `progress` events (`PdfExportOptions`).
   */
  exportPdf(o?: PdfExportOptions): Promise<Uint8Array> { return this.ex('exportPdf', arguments); }

  /**
   * Gate W5: downloads `exportPdf(o)` as `<title>.pdf` (`o` = `{ signal, monitor }`, `PdfExportOptions`); `uw-download-pdf`
   * (cancelable: `detail` = `{ pdf, filename }`) lets the host take the file instead.
   */
  async downloadPdf(o: PdfExportOptions = {}): Promise<void> {
    const pdf = await this.exportPdf(o);
    const filename = `${(this.title || 'document').replace(/[\\/:*?"<>|]+/g, '_')}.pdf`;
    if (!this.dispatchEvent(new CustomEvent('uw-download-pdf', { cancelable: true, detail: { pdf, filename } }))) return;
    const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Families whose resolver answer is already registered in the shell's registry. */
  private appliedFonts = new Set<string>();

  /**
   * Registers in the shell's registry the family the resolver answers (synchronous when it already has the answer, else asked
   * and applied when it arrives): the faces `canvasFont`/`markerPreview` draw with. Reached BY NAME by the engine's list
   * previews (rust-completion-lists.ts `shellFonts`: the families the engine asked for). The fonts the element installed
   * itself are never replaced.
   */
  private applyResolvedFont(family: string): boolean {
    if (!this.fonts || this.loadedFamilyNames.has(family) || this.appliedFonts.has(family)) return false;
    const r = this.fontResolver.getWithFile(family);
    if (!r) {
      void this.fontResolver.resolveWithFile([family]);
      return false;
    }
    this.appliedFonts.add(family);
    if (r.source === 'default') return false; // o Registry já cai no padrão
    let registered = false;
    for (const v of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      const bytes = r.faces[v];
      if (!bytes) continue; // sem a variante: a regular da família (ou o padrão)
      const font = this.layoutFont(bytes);
      if (r.embeddable) this.fontFiles.set(font, { name: r.cssFamily, bytes });
      (this.fontBytes[r.cssFamily] ??= {})[v] = bytes;
      this.fonts.register(family, v, font);
      registered = true;
    }
    return registered;
  }

  /**
   * The face the canvas draws a family with (the TS engine's face rule over the shell's registry: the font's file, or
   * without an embeddable file the metric-compatible substitute), cached while the registry does not change; null before
   * the fonts are installed or for a family not registered yet.
   */
  private faceOf(family: string, bold: boolean, italic: boolean): ShellFace | null {
    const fonts = this.fonts;
    if (!fonts) return null;
    if (fonts.version !== this.faceCacheVersion) {
      this.faceCache = new Map();
      this.faceCacheVersion = fonts.version;
    }
    const key = `${family}|${bold ? 1 : 0}${italic ? 1 : 0}`;
    const hit = this.faceCache.get(key);
    if (hit !== undefined) return hit;
    const want: FontVariant = bold && italic ? 'boldItalic' : bold ? 'bold' : italic ? 'italic' : 'regular';
    let out: ShellFace | null = null;
    const set = fonts.get(family);
    if (set) {
      for (const v of [want, bold ? 'bold' : 'regular', italic ? 'italic' : 'regular', 'regular'] as FontVariant[]) {
        let font = set[v];
        if (!font) continue;
        let file = this.fontFiles.get(font);
        if (!file) {
          // licença não deixa embutir: a substituta métrico-compatível (mede e pinta igual)
          const sub = METRIC_SUBSTITUTES[family.toLowerCase()];
          const ss = sub ? fonts.get(sub) : undefined;
          const f2 = ss?.[v] ?? ss?.regular;
          const file2 = f2 ? this.fontFiles.get(f2) : undefined;
          if (!f2 || !file2) continue;
          font = f2; file = file2;
        }
        const vb = v === 'bold' || v === 'boldItalic', vi = v === 'italic' || v === 'boldItalic';
        const css = file.name === DEFAULT_FONT ? DEFAULT_FONT_CSS : `${cssFamily(file.name)}, ${DEFAULT_FONT_CSS}`;
        out = { font, css: { family: css, weight: vb ? 700 : 400, italic: vi } };
        break;
      }
    }
    this.faceCache.set(key, out);
    return out;
  }


  /**
   * Exporta XPS reaproveitando o layout. Texto vai como <Glyphs UnicodeString>
   * (o leitor shape via CMap da fonte). Bordas/sombreado de tabela e imagens
   * ficam para uma versão futura — o foco aqui é texto + paginação corretos.
   */
  exportXps(): Uint8Array { return this.ex('exportXps', arguments); }


  /** Garante que todas as imagens estejam decodificadas (createImageBitmap é async)
   *  — antes de imprimir/exportar páginas que nunca foram pintadas. */
  private ensureImagesDecoded(): Promise<void> { return this.exq('ensureImagesDecoded', arguments); }


}


/**
 * Política de formatação na API: os métodos de POLICY_GUARDS passam por uma
 * guarda que recusa (sem efeito) o que a `formattingPolicy` do elemento não
 * permite. Vale para as barras, os atalhos (que chamam os mesmos métodos) e o
 * hospedeiro. Sem política, a chamada segue direto.
 */
function installPolicyGuards(proto: UniversalWriteElement): void {
  const target = proto as unknown as Record<string, unknown>;
  for (const [name, guard] of Object.entries(POLICY_GUARDS)) {
    const orig = target[name];
    if (typeof orig !== 'function') continue;
    const fn = orig as (...a: unknown[]) => unknown;
    const isAsync = fn.constructor?.name === 'AsyncFunction';
    target[name] = function guarded(this: UniversalWriteElement, ...args: unknown[]): unknown {
      const rp = this.resolvedFormattingPolicy();
      if (rp && !guard(rp, args, this)) return isAsync ? Promise.resolve(undefined) : undefined;
      return fn.apply(this, args);
    };
  }
}
installPolicyGuards(UniversalWriteElement.prototype);

// guarda: o módulo carregado duas vezes (dois bundles na mesma página) não lança
if (!customElements.get('universal-write')) customElements.define('universal-write', UniversalWriteElement);


/** Formatação de caractere do diálogo Fonte (setFontFormat): só os campos presentes mudam. */
export interface FontFormat {
  fontFamily?: string;
  sizePt?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: UnderlineStyle | 'none';
  /** RRGGBB, cor do tema ou null = Automática */
  underlineColor?: string | ThemeColorRef | null;
  color?: string | ThemeColorRef | null;
  strike?: boolean;
  doubleStrike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  smallCaps?: boolean;
  allCaps?: boolean;
  hidden?: boolean;
  /** Escala (w:w), % */
  scalePct?: number;
  /** Espaçamento (w:spacing), twips; + expandido, − condensado */
  spacingTwips?: number;
  /** Posição (w:position), meios pontos; + elevado, − rebaixado */
  positionHalfPt?: number;
  /** Kerning a partir de (w:kern), meios pontos; 0 = sem */
  kernMinHalfPt?: number;
}


/** Lado de borda de parágrafo (w:pBdr): os quatro, entre parágrafos e a barra vertical. */
export type ParaBorderSide = 'top' | 'left' | 'bottom' | 'right' | 'between' | 'bar';


/** Um nível de lista (w:lvl) — diálogos Definir Nova Lista de Vários Níveis/Formato. */
export interface ListLevelSpec {
  /** 0–8 */
  ilvl: number;
  /** w:numFmt: decimal, upperRoman, lowerLetter, bullet, decimalZero, ordinal… */
  numFmt: string;
  /** texto do nível ("%1.", "%1.%2."); no marcador, o caractere */
  lvlText: string;
  /** fonte do número/marcador (Symbol, Wingdings…) */
  font?: string;
  /** formatação do número (botão Fonte… dos diálogos) */
  bold?: boolean;
  italic?: boolean;
  sizePt?: number;
  /** cor "RRGGBB" */
  color?: string;
  start?: number;
  /** estilo vinculado ao nível (Título 1…) */
  pStyle?: string;
  /** recuo do texto (twips) */
  indLeft: number;
  /** deslocamento do número para a esquerda (twips; negativo = primeira linha) */
  hanging: number;
  jc?: 'left' | 'center' | 'right';
  /** o que segue o número */
  suff?: 'tab' | 'space' | 'nothing';
  /** tabulação depois do número (twips) */
  tabPos?: number;
  /** numeração legal (os níveis acima em algarismos) */
  isLgl?: boolean;
  /** reinicia após o nível (1–9; 0 = nunca) */
  lvlRestart?: number;
}


/** Equivalentes Unicode dos marcadores comuns das fontes de símbolo ("fonte:código" em hex,
 *  só para a prévia quando a fonte falta). */
const SYMBOL_UNICODE: Record<string, string> = {
  'symbol:b7': '•', 'symbol:a8': '♦', 'symbol:a7': '♣', 'symbol:a9': '♥', 'symbol:aa': '♠', 'symbol:de': '⇒',
  'symbol:ae': '→', 'symbol:e0': '◊', 'symbol:2d': '−', 'symbol:b0': '°', 'symbol:d7': '⋅', 'symbol:b4': '×',
  'wingdings:a7': '▪', 'wingdings:76': '❖', 'wingdings:d8': '➢', 'wingdings:fc': '✓', 'wingdings:6e': '■',
  'wingdings:71': '❑', 'wingdings:6c': '●', 'wingdings:77': '⬥', 'wingdings:a8': '◻', 'wingdings:46': '☞',
  'wingdings:4a': '☺', 'wingdings:e8': '➔', 'wingdings:f0': '⇨', 'wingdings:9f': '•', 'wingdings:a1': '○',
  'wingdings:fb': '✗', 'wingdings:fe': '☑', 'wingdings:6f': '□', 'wingdings:75': '◆', 'wingdings:aa': '✦',
};

/** Definir Novo Marcador / Formato de Número (defineListLevel). */
export interface ListLevelFormat {
  /** marcador: o caractere */
  bullet?: string;
  /** marcador de imagem (Definir Novo Marcador › Imagem): os bytes (png, jpeg, gif) e o nome */
  picture?: { data: Uint8Array; ext: string; name?: string };
  /** número: w:numFmt (decimal, upperRoman, lowerLetter…) e o texto ("%1.") */
  numFmt?: string;
  lvlText?: string;
  start?: number;
  align?: 'left' | 'center' | 'right';
  /** formatação do marcador/número */
  font?: string;
  bold?: boolean;
  italic?: boolean;
  sizePt?: number;
  /** "RRGGBB" */
  color?: string;
}

/** A lista do cursor (listInfo). */
export interface ListInfo {
  numId: number;
  /** nível do item */
  ilvl: number;
  /** abstractNum da lista (−1 = sem definição: marcador/número sintético) */
  absId: number;
  kind: 'bullet' | 'number';
  /** o nível do item */
  level?: ListLevelSpec;
  /** níveis encadeados ("1.1.") */
  multilevel: boolean;
  levels: ListLevelSpec[];
}

/** Lista usada no documento (galerias, seção "Formatos do Documento"). */
export interface DocumentListInfo {
  numId: number;
  kind: 'bullet' | 'number';
  level: ListLevelSpec;
  levels: ListLevelSpec[];
}


