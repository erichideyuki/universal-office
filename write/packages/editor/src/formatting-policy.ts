

/** Formatação de caractere que a política controla. */
export type CharacterFormat =
  | 'bold' | 'italic' | 'underline'
  /** estilos e cor de sublinhado além do simples (duplo, ondulado…) */
  | 'underlineStyles'
  | 'strike' | 'doubleStrike'
  | 'superscript' | 'subscript'
  /** cor da fonte */
  | 'color'
  /** cor do realce */
  | 'highlight'
  | 'link'
  /** todas em maiúsculas / versalete (a formatação; "Maiúsculas e minúsculas" troca o texto e fica) */
  | 'caps'
  | 'hidden'
  /** espaçamento, escala, posição e kerning de caracteres */
  | 'charSpacing'
  /** efeitos de texto (contorno, sombra, brilho, gradiente…), OpenType e capitular */
  | 'textEffects';

/** Tipos de lista: marcador e numerada (os padrões da biblioteca do Word). */
export type ListKind = 'bullet' | 'decimal';

/**
 * Política de formatação definida pelo hospedeiro (propriedade `formattingPolicy`).
 * Campo ausente = permitido; `null` na propriedade = sem política (tudo).
 *
 * Estilos são citados pelo id ou pelo nome do estilo no .docx, sem diferenciar
 * maiúsculas nem espaços: `Normal`, `Title`, `Subtitle`, `Heading1` (= "heading 1")…
 * Vale o nome interno em inglês, então documentos em português (ids como
 * `Ttulo1`) casam pelo nome.
 */
export interface FormattingPolicy {
  /** estilos de parágrafo que o usuário pode aplicar (galeria, menus, atalhos, colar) */
  paragraphStyles?: readonly string[];
  /** estilos de caractere que o usuário pode aplicar (padrão: os de `paragraphStyles` restringidos = nenhum) */
  characterStyles?: readonly string[];
  /** listas: os tipos e quantos níveis (1–9; padrão 9). Galerias de listas do documento/modelo, vários níveis e definir novo formato somem. */
  lists?: { kinds: readonly ListKind[]; levels?: number };
  /** formatação de caractere permitida (ausente: toda) */
  character?: readonly CharacterFormat[];
  /** família da fonte */
  font?: boolean;
  /** tamanho da fonte (inclui aumentar/diminuir) */
  fontSize?: boolean;
  /** alinhamento do parágrafo (esquerda, centro, direita, justificado) */
  alignment?: boolean;
  /** recuos: `true` todos (recuo especial, réguas, valores exatos); `'steps'` só aumentar/diminuir recuo (o `indent` do Quill); `false` nenhum */
  indentation?: boolean | 'steps';
  /** espaçamento entre linhas e antes/depois, e as opções de paginação do parágrafo */
  spacing?: boolean;
  /** bordas de parágrafo e linha horizontal */
  borders?: boolean;
  /** sombreamento de parágrafo */
  shading?: boolean;
  /** tabulações */
  tabs?: boolean;
  /** criar, modificar, renomear e excluir estilos (Painel de Estilos, Inspetor) */
  styleEditing?: boolean;
  /** Pincel de Formatação */
  formatPainter?: boolean;
  /** margens, orientação, tamanho do papel, régua, números de linha e hifenização */
  pageSetup?: boolean;
  /** cor da página, marca-d'água e bordas de página */
  pageBackground?: boolean;
  /** cabeçalhos, rodapés e números de página */
  headersFooters?: boolean;
  /** colunas */
  columns?: boolean;
  /** quebra de página (e página em branco) e de coluna */
  pageBreaks?: boolean;
  /** quebras de seção */
  sectionBreaks?: boolean;
  /** inserir tabelas (as existentes continuam editáveis) */
  tables?: boolean;
  /** inserir imagens (também colar e soltar) */
  images?: boolean;
  /** estilos, bordas, efeitos, cortes, ajustes, quebra de texto e posição de imagens */
  imageFormatting?: boolean;
  /** formas, caixas de texto e folhas de rosto */
  shapes?: boolean;
}

/**
 * Política "documento com modelo": o editor se comporta como um editor de texto
 * rico leve (como o Quill) para documentos cuja aparência vem de um modelo — o
 * modelo .docx aplica estilos, fonte, espaçamentos, bordas e página; o texto só leva:
 * - estilos Normal, Título 1–3, Título (Title) e Subtítulo (Subtitle) — os
 *   cabeçalhos h1–h3, h5 e h6 de um seletor de cabeçalhos do Quill;
 * - listas com marcador e numerada, 9 níveis (o recuo 0–8 do Quill);
 * - negrito, itálico, sublinhado, tachado, cor da fonte, cor de realce e links;
 * - alinhamento e aumentar/diminuir recuo;
 * - imagens (o modelo ajusta o tamanho), tabelas, colunas e quebras de página
 *   (que o Quill não tem; no .docx elas sobrevivem à aplicação do modelo).
 */
export const TEMPLATE_DOCUMENT_POLICY: Readonly<FormattingPolicy> = Object.freeze({
  paragraphStyles: Object.freeze(['Normal', 'Heading1', 'Heading2', 'Heading3', 'Title', 'Subtitle']),
  characterStyles: Object.freeze([]),
  lists: Object.freeze({ kinds: Object.freeze(['bullet', 'decimal'] as ListKind[]), levels: 9 }),
  character: Object.freeze(['bold', 'italic', 'underline', 'strike', 'color', 'highlight', 'link'] as CharacterFormat[]),
  font: false,
  fontSize: false,
  alignment: true,
  indentation: 'steps',
  spacing: false,
  borders: false,
  shading: false,
  tabs: false,
  styleEditing: false,
  formatPainter: false,
  pageSetup: false,
  pageBackground: false,
  headersFooters: false,
  columns: true,
  pageBreaks: true,
  sectionBreaks: false,
  tables: true,
  images: true,
  imageFormatting: false,
  shapes: false,
}) as Readonly<FormattingPolicy>;

/** Presets por nome (atributo `formatting-policy`). */
export const FORMATTING_POLICY_PRESETS: Readonly<Record<string, Readonly<FormattingPolicy>>> = Object.freeze({
  'template-document': TEMPLATE_DOCUMENT_POLICY,
});

type Flag = Exclude<keyof FormattingPolicy, 'paragraphStyles' | 'characterStyles' | 'lists' | 'character' | 'indentation'>;

/** Política normalizada (o que o editor consulta). */
export interface ResolvedPolicy {
  readonly source: FormattingPolicy;
  /** chaves normalizadas dos estilos permitidos; null = todos */
  readonly styles: ReadonlySet<string> | null;
  readonly charStyles: ReadonlySet<string> | null;
  readonly lists: { readonly bullet: boolean; readonly decimal: boolean; readonly levels: number } | null;
  readonly chars: ReadonlySet<CharacterFormat> | null;
  readonly indentation: boolean | 'steps';
  allows(flag: Flag): boolean;
  char(f: CharacterFormat): boolean;
}

export { styleKey } from './shell-rules.js';
import { styleKey } from './shell-rules.js';

export function resolvePolicy(p: FormattingPolicy | null | undefined): ResolvedPolicy | null {
  if (!p) return null;
  const styles = p.paragraphStyles ? new Set(p.paragraphStyles.map(styleKey)) : null;
  // estilos de parágrafo restritos e nada dito dos de caractere: nenhum de caractere
  const charStyles = p.characterStyles ? new Set(p.characterStyles.map(styleKey)) : styles ? new Set<string>() : null;
  const lists = p.lists ? {
    bullet: p.lists.kinds.includes('bullet'),
    decimal: p.lists.kinds.includes('decimal'),
    levels: Math.max(1, Math.min(9, Math.floor(p.lists.levels ?? 9))),
  } : null;
  const chars = p.character ? new Set(p.character) : null;
  return {
    source: p, styles, charStyles, lists, chars,
    indentation: p.indentation ?? true,
    allows: (flag) => p[flag] !== false,
    char: (f) => !chars || chars.has(f),
  };
}

/** O estilo (pela chave) é permitido? Normal sempre conta como o padrão do documento. */
function styleAllowed(rp: ResolvedPolicy | null, key: string): boolean {
  return !rp?.styles || rp.styles.has(key);
}





// ─────────────────────── ids das barras ───────────────────────

const CHAR_IDS: Record<CharacterFormat, readonly string[]> = {
  bold: ['bold'],
  italic: ['italic'],
  underline: ['underline', 'underlineMenu'],
  underlineStyles: ['underlineMenu', 'underline:more', 'underline:color'],
  strike: ['strike'],
  doubleStrike: ['doubleStrike'],
  superscript: ['sup'],
  subscript: ['sub'],
  color: ['color', 'color:gradient'],
  highlight: ['highlight', 'highlightMenu'],
  link: ['link'],
  caps: ['allCaps', 'smallCaps'],
  hidden: ['hidden'],
  charSpacing: ['charSpacing'],
  textEffects: ['fx:menu', 'fx:pane'],
};

const FLAG_IDS: Record<Flag, readonly string[]> = {
  font: ['font:family', 'dlg:font', 'fontAccess'],
  fontSize: ['font:size', 'grow', 'shrink', 'dlg:font'],
  alignment: ['align:left', 'align:center', 'align:right', 'align:both'],
  spacing: ['spacing', 'pspacing', 'spacing:before', 'spacing:after', 'spacing:caption',
    'spaceBefore:add', 'spaceBefore:remove', 'spaceAfter:add', 'spaceAfter:remove', 'dlg:paragraph'],
  borders: ['home:borders', 'homeBorders', 'dlg:borders', 'home:hrule'],
  shading: ['shading', 'shadingMenu'],
  tabs: ['dlg:tabs'],
  styleEditing: ['styles:pane', 'styles:paneFoot', 'style:inspector', 'styleInspector', 'style:new', 'style:create',
    'style:modify', 'style:modifyCurrent', 'style:update', 'style:updateCurrent', 'style:rename', 'style:delete',
    'style:togallery', 'style:ungallery', 'list:defineStyle'],
  formatPainter: ['painter'],
  pageSetup: ['page', 'margins', 'orientation', 'pageSize', 'dlg:page', 'view:ruler', 'lineNumbers', 'hyphenation',
    'dlg:lineNumbers', 'dlg:hyphenation'],
  pageBackground: ['background', 'watermark:menu', 'pageColor:menu', 'dlg:pageBorders', 'dlg:pageFill', 'dlg:watermark'],
  headersFooters: ['hf', 'hf:headerMenu', 'hf:footerMenu', 'hf:pgnumMenu', 'hf:editHeader', 'hf:editFooter', 'hf-tools', 'dlg:hfOptions', 'dlg:alignTab'],
  columns: ['columns', 'dlg:columns', 'columnbreak'],
  pageBreaks: ['pagebreak', 'blankPage', 'columnbreak'],
  sectionBreaks: ['sectionbreak', 'sectionbreak:continuous', 'sectionbreak:evenPage', 'sectionbreak:oddPage'],
  tables: ['table', 'tableMenu', 'table:menu', 'table:insertDlg', 'table:fromText', 'table:draw', 'table:excel', 'table:quickMenu'],
  images: ['image'],
  imageFormatting: ['picture', 'pic:menu', 'image-tools', 'pic:ctx:wrap', 'pic:ctx:front', 'pic:ctx:back'],
  shapes: ['textbox:sub', 'textbox:menu', 'textbox:draw', 'textbox:drawVertical', 'shape', 'shp:menu', 'shape-tools', 'cover:menu'],
};

/**
 * Ids das barras, menus, menu de contexto e atalhos que a política oculta (os
 * mesmos de `hidden-commands`), inclusive os atalhos de estilo (Alt+1…3,
 * Ctrl+Shift+N) dos estilos fora dela.
 */
export function policyHiddenIds(rp: ResolvedPolicy | null): string[] {
  if (!rp) return [];
  const out = new Set<string>();
  const add = (ids: readonly string[]): void => { for (const id of ids) out.add(id); };
  for (const f of Object.keys(CHAR_IDS) as CharacterFormat[]) if (!rp.char(f)) add(CHAR_IDS[f]);
  for (const f of Object.keys(FLAG_IDS) as Flag[]) if (!rp.allows(f)) add(FLAG_IDS[f]);
  if (rp.indentation !== true) add(['specialIndent', 'indent:left', 'indent:right', 'indent:caption', 'list:indents', 'dlg:paragraph', 'view:ruler']);
  if (rp.indentation === false) add(['indent', 'outdent']);
  if (rp.styles) {
    // atalhos/menus de estilo que apontam para estilos fora da política; o Sumário,
    // as legendas e o índice de ilustrações aplicam estilos próprios (TOC N, Legenda)
    for (const [id, key] of [['style:normal', 'normal'], ['style:h1', 'heading1'], ['style:h2', 'heading2'], ['style:h3', 'heading3']] as const) {
      if (!rp.styles.has(key)) out.add(id);
    }
    add(['toc', 'toc:sub', 'toc:menu', 'toc:addText', 'toc:mark', 'caption', 'tof', 'tof:update', 'dlg:format:para']);
  }
  if (rp.lists) {
    // só os dois botões (marcador e numerada) com o formato padrão: as galerias
    // (biblioteca, recentes, listas do documento/modelo), vários níveis e definir formato saem
    add(['list:multi', 'list:multiMenu', 'list:bulletMenu', 'list:numberMenu', 'list:defineBullet', 'list:defineNumber',
      'list:defineMultilevel', 'list:defineStyle', 'list:setValue', 'list:indents']);
    if (!rp.lists.bullet) out.add('list:bullet');
    if (!rp.lists.decimal) out.add('list:decimal');
    if (rp.lists.levels <= 1) out.add('list:levelMenu');
  }
  if (!rp.allows('styleEditing') || rp.styles) out.add('styleTools');
  if (!rp.char('underline') && !rp.char('underlineStyles')) out.add('underlineMenu');
  return [...out];
}

/** Botões divididos cujo menu a política tira: viram botão simples (o comando fica). */
export function policySplitsToPlain(rp: ResolvedPolicy | null): Set<string> {
  const out = new Set<string>();
  if (!rp) return out;
  if (rp.lists) { out.add('list:bullet'); out.add('list:decimal'); }
  if (!rp.char('underlineStyles')) out.add('underline');
  return out;
}

// ─────────────────────── colar ───────────────────────















// ─────────────────────── API (métodos do elemento) ───────────────────────

/** O que a guarda precisa do elemento (a chave do estilo de um id). */
interface PolicyGuardHost {
  styleKeyOf(id: string): string;
}

type Guard = (rp: ResolvedPolicy, args: readonly unknown[], host: PolicyGuardHost) => boolean;

const flag = (f: Flag): Guard => (rp) => rp.allows(f);
const ch = (f: CharacterFormat): Guard => (rp) => rp.char(f);
const indentAll: Guard = (rp) => rp.indentation === true;
const listsFree: Guard = (rp) => !rp.lists;
const stylesFree: Guard = (rp) => !rp.styles;
const RUN_PROP: Record<string, CharacterFormat> = {
  bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strike', doubleStrike: 'doubleStrike',
  allCaps: 'caps', smallCaps: 'caps', hidden: 'hidden',
};

/**
 * Métodos públicos do elemento que a política recusa (sem efeito) — inclusive
 * pelos atalhos do teclado, que chamam os mesmos métodos. O valor decide pelos
 * argumentos da chamada.
 */
export const POLICY_GUARDS: Readonly<Record<string, Guard>> = {
  // caractere
  toggleRunProp: (rp, [prop]) => { const f = RUN_PROP[String(prop)]; return !f || rp.char(f); },
  toggleUnderline: (rp, [style]) => rp.char('underline') && (style === undefined || style === 'single' || rp.char('underlineStyles')),
  setUnderline: (rp, [style]) => style === 'none' || (rp.char('underline') && (style === 'single' || style === undefined || rp.char('underlineStyles'))),
  setUnderlineColor: ch('underlineStyles'),
  toggleVertAlign: (rp, [kind]) => rp.char(kind === 'subscript' ? 'subscript' : 'superscript'),
  setFontFamily: flag('font'),
  setDefaultFont: flag('font'),
  setFontSize: flag('fontSize'),
  growFont: flag('fontSize'),
  setFontFormat: (rp) => rp.allows('font') && rp.allows('fontSize') && !rp.chars,
  setColor: ch('color'),
  setHighlight: ch('highlight'),
  setLink: ch('link'),
  insertHyperlink: ch('link'),
  setCharSpacing: ch('charSpacing'),
  setOpenType: ch('textEffects'),
  setTextEffects: ch('textEffects'),
  setTextGradient: ch('textEffects'),
  applyTextEffectPreset: ch('textEffects'),
  copyFormat: flag('formatPainter'),
  // parágrafo
  setAlignment: flag('alignment'),
  indent: (rp) => rp.indentation !== false,
  setSpecialIndent: indentAll,
  setIndentRight: indentAll,
  setParagraphIndents: indentAll,
  setParagraphLayout: (rp, [o]) => {
    const v = (o ?? {}) as Record<string, unknown>;
    return (!('left' in v || 'right' in v) || rp.indentation === true) && (!('before' in v || 'after' in v) || rp.allows('spacing'));
  },
  setLineSpacing: flag('spacing'),
  setSpaceBefore: flag('spacing'),
  setSpaceAfter: flag('spacing'),
  setParagraphFlow: flag('spacing'),
  setShading: flag('shading'),
  toggleBorder: flag('borders'),
  setParagraphBorders: flag('borders'),
  insertHorizontalLine: flag('borders'),
  setTabStops: flag('tabs'),
  setDefaultTabStop: flag('tabs'),
  // estilos
  applyStyle: (rp, [id], host) => !rp.styles || styleAllowed(rp, id === undefined || id === null ? 'normal' : host.styleKeyOf(String(id))),
  createStyle: flag('styleEditing'),
  modifyStyle: flag('styleEditing'),
  renameStyle: flag('styleEditing'),
  deleteStyle: flag('styleEditing'),
  updateStyleFromSelection: flag('styleEditing'),
  setStyleInGallery: flag('styleEditing'),
  createListStyle: (rp) => rp.allows('styleEditing') && !rp.lists,
  modifyListStyle: (rp) => rp.allows('styleEditing') && !rp.lists,
  // listas
  toggleList: (rp, [kind]) => !rp.lists || (kind === 'bullet' ? rp.lists.bullet : rp.lists.decimal),
  applyListLibrary: (rp, [kind, index]) => !rp.lists || index === null || (index === 0 && (kind === 'bullet' ? rp.lists.bullet : rp.lists.decimal)),
  applyMultilevelLibrary: (rp, [index]) => !rp.lists || index === null,
  applyListLevels: listsFree,
  applyListStyle: listsFree,
  defineListLevel: listsFree,
  defineMultilevelList: listsFree,
  setNumberingValue: listsFree,
  setListLevel: (rp, [lvl]) => !rp.lists || Number(lvl) < rp.lists.levels,
  // página, seções e quebras
  insertPageBreak: flag('pageBreaks'),
  insertBlankPage: flag('pageBreaks'),
  insertColumnBreak: (rp) => rp.allows('pageBreaks') && rp.allows('columns'),
  insertSectionBreak: (rp, [kind]) => rp.allows('sectionBreaks') || (kind === 'nextColumn' && rp.allows('columns')),
  setColumns: flag('columns'),
  setPageSetup: flag('pageSetup'),
  setSectionStart: flag('pageSetup'),
  setVerticalAlignment: flag('pageSetup'),
  setLineNumbering: flag('pageSetup'),
  setLineNumberingOptions: flag('pageSetup'),
  toggleLineNumberSuppression: flag('pageSetup'),
  setHyphenation: flag('pageSetup'),
  setHyphenationOptions: flag('pageSetup'),
  applyManualHyphenation: flag('pageSetup'),
  setPageColor: flag('pageBackground'),
  setPageFill: flag('pageBackground'),
  setWatermark: flag('pageBackground'),
  setPageBorders: flag('pageBackground'),
  enterHeaderFooter: flag('headersFooters'),
  insertHeaderFooterTemplate: flag('headersFooters'),
  setDifferentFirstPage: flag('headersFooters'),
  setDifferentOddEven: flag('headersFooters'),
  setHeaderFooterDistance: flag('headersFooters'),
  setPageNumberFormat: flag('headersFooters'),
  // objetos
  insertTable: flag('tables'),
  convertTextToTable: flag('tables'),
  insertImage: flag('images'),
  setImageFormat: flag('imageFormatting'),
  setImageBorder: flag('imageFormatting'),
  setImageCrop: flag('imageFormatting'),
  setImageRecolor: flag('imageFormatting'),
  setImageTransparency: flag('imageFormatting'),
  setImageTransparentColor: flag('imageFormatting'),
  setImageLayout: flag('imageFormatting'),
  setImageWrap: flag('imageFormatting'),
  setImagePosition: flag('imageFormatting'),
  setImageRotation: flag('imageFormatting'),
  insertTextbox: flag('shapes'),
  drawTextbox: flag('shapes'),
  insertCoverPage: flag('shapes'),
  setShapeFill: flag('shapes'),
  setShapeOutline: flag('shapes'),
  setShapeEffect: flag('shapes'),
  setShapeStyle: flag('shapes'),
  setShapeFormat: flag('shapes'),
  // conteúdo que aplica estilos próprios (TOC N, Legenda)
  insertTableOfContents: stylesFree,
  insertTocTemplate: stylesFree,
  insertTableOfFigures: stylesFree,
  insertCaption: stylesFree,
};
