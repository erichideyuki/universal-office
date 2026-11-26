// Data and small pure helpers of the editor SHELL that came from the TS engine (record core/docs/modules/uo-bindings.md "Write
// editor chrome without the TS engine (as built)"). MOVED CODE/DATA, verbatim (the sources named per item, at the frozen
// reference), used by BOTH engines: none is engine math — word lists of dialogs, arithmetic over the section's page box, a
// language-tag test, a constant polygon. The editor's Rust path imports this module, never the engine packages;
// shell-pure.test.ts checks every item against the engine's original over generated inputs (until Step 3 deletes it).
// Imports nothing.

/** The texts of the Custom Watermark dialog's list, per interface language (docx-core watermark.ts `WATERMARK_TEXTS`). */
export const WATERMARK_TEXTS: Readonly<Record<'en' | 'pt' | 'es', readonly string[]>> = {
  en: ['ASAP', 'CONFIDENTIAL', 'COPY', 'DO NOT COPY', 'DRAFT', 'ORIGINAL', 'PERSONAL', 'SAMPLE', 'TOP SECRET', 'URGENT'],
  pt: ['ASAP', 'CONFIDENCIAL', 'CÓPIA', 'EXEMPLO', 'NÃO COPIAR', 'ORIGINAL', 'PESSOAL', 'RASCUNHO', 'ULTRASSECRETO', 'URGENTE'],
  es: ['ALTO SECRETO', 'ASAP', 'BORRADOR', 'CONFIDENCIAL', 'COPIA', 'MUESTRA', 'NO COPIAR', 'ORIGINAL', 'PERSONAL', 'URGENTE'],
};

/** The functions of the table Formula dialog's list (docx-core table-formula.ts `FORMULA_FUNCTIONS`). */
export const FORMULA_FUNCTIONS: readonly string[] = ['ABS', 'AND', 'AVERAGE', 'COUNT', 'DEFINED', 'FALSE', 'IF', 'INT', 'MAX', 'MIN', 'MOD', 'NOT', 'OR', 'PRODUCT', 'ROUND', 'SIGN', 'SUM', 'TRUE'];

/** Word's Fill Effects › Pattern list: the preset and its name in the dialog (docx-core page-background.ts `WORD_PATTERNS`). */
export const WORD_PATTERNS: readonly { prst: string; title: { pt: string; en: string; es: string } }[] = [
  { prst: 'pct5', title: { pt: ' 5%', en: '5%', es: '5%' } },
  { prst: 'pct10', title: { pt: ' 10%', en: '10%', es: '10%' } },
  { prst: 'pct20', title: { pt: ' 20%', en: '20%', es: '20%' } },
  { prst: 'pct25', title: { pt: ' 25%', en: '25%', es: '25%' } },
  { prst: 'pct30', title: { pt: ' 30%', en: '30%', es: '30%' } },
  { prst: 'pct40', title: { pt: ' 40%', en: '40%', es: '40%' } },
  { prst: 'pct50', title: { pt: ' 50%', en: '50%', es: '50%' } },
  { prst: 'pct60', title: { pt: ' 60%', en: '60%', es: '60%' } },
  { prst: 'pct70', title: { pt: ' 70%', en: '70%', es: '70%' } },
  { prst: 'pct75', title: { pt: ' 75%', en: '75%', es: '75%' } },
  { prst: 'pct80', title: { pt: ' 80%', en: '80%', es: '80%' } },
  { prst: 'pct90', title: { pt: ' 90%', en: '90%', es: '90%' } },
  { prst: 'dkHorz', title: { pt: ' Escuras', en: 'Dark horizontal', es: 'Horizontal oscura' } },
  { prst: 'dkVert', title: { pt: ' escura', en: 'Dark vertical', es: 'Vertical oscura' } },
  { prst: 'dkDnDiag', title: { pt: ' Escuras para baixo', en: 'Dark downward diagonal', es: 'Diagonal hacia abajo oscura' } },
  { prst: 'dkUpDiag', title: { pt: ' Escuras para cima', en: 'Dark upward diagonal', es: 'Diagonal hacia arriba oscura' } },
  { prst: 'smCheck', title: { pt: 'Quadriculado pequeno', en: 'Small checker board', es: 'Damero pequeño' } },
  { prst: 'trellis', title: { pt: 'Treliça', en: 'Trellis', es: 'Enrejado' } },
  { prst: 'ltHorz', title: { pt: ' Claras', en: 'Light horizontal', es: 'Horizontal clara' } },
  { prst: 'ltVert', title: { pt: ' clara', en: 'Light vertical', es: 'Vertical clara' } },
  { prst: 'ltDnDiag', title: { pt: ' Claras para baixo', en: 'Light downward diagonal', es: 'Diagonal hacia abajo clara' } },
  { prst: 'ltUpDiag', title: { pt: ' Claras para cima', en: 'Light upward diagonal', es: 'Diagonal hacia arriba clara' } },
  { prst: 'smGrid', title: { pt: 'Grade fechada', en: 'Small grid', es: 'Cuadrícula pequeña' } },
  { prst: 'dotDmnd', title: { pt: 'Losango pontilhado', en: 'Dotted diamond', es: 'Diamante punteado' } },
  { prst: 'wdDnDiag', title: { pt: ' Largas para baixo', en: 'Wide downward diagonal', es: 'Diagonal ancha hacia abajo' } },
  { prst: 'wdUpDiag', title: { pt: ' Largas para cima', en: 'Wide upward diagonal', es: 'Diagonal ancha hacia arriba' } },
  { prst: 'dashUpDiag', title: { pt: ' Barras', en: 'Dashed upward diagonal', es: 'Diagonal discontinua hacia arriba' } },
  { prst: 'dashDnDiag', title: { pt: ' Barras invertidas', en: 'Dashed downward diagonal', es: 'Diagonal discontinua hacia abajo' } },
  { prst: 'narVert', title: { pt: ' estreita', en: 'Narrow vertical', es: 'Vertical estrecha' } },
  { prst: 'narHorz', title: { pt: ' Estreitas', en: 'Narrow horizontal', es: 'Horizontal estrecha' } },
  { prst: 'dashVert', title: { pt: ' alternando linhas verticais', en: 'Dashed vertical', es: 'Vertical discontinua' } },
  { prst: 'dashHorz', title: { pt: ' alternando linhas horizontais', en: 'Dashed horizontal', es: 'Horizontal discontinua' } },
  { prst: 'lgConfetti', title: { pt: 'Confetes grandes', en: 'Large confetti', es: 'Confeti grande' } },
  { prst: 'lgGrid', title: { pt: 'Grade aberta', en: 'Large grid', es: 'Cuadrícula grande' } },
  { prst: 'horzBrick', title: { pt: 'Tijolo na horizontal', en: 'Horizontal brick', es: 'Ladrillo horizontal' } },
  { prst: 'lgCheck', title: { pt: 'Quadriculado grande', en: 'Large checker board', es: 'Damero grande' } },
  { prst: 'smConfetti', title: { pt: 'Confetes pequenos', en: 'Small confetti', es: 'Confeti pequeño' } },
  { prst: 'zigZag', title: { pt: 'Ziguezague', en: 'Zig zag', es: 'Zigzag' } },
  { prst: 'solidDmnd', title: { pt: 'Losango sólido', en: 'Solid diamond', es: 'Diamante sólido' } },
  { prst: 'diagBrick', title: { pt: 'Tijolo na diagonal', en: 'Diagonal brick', es: 'Ladrillo diagonal' } },
  { prst: 'openDmnd', title: { pt: 'Contorno de losango', en: 'Outlined diamond', es: 'Diamante con contorno' } },
  { prst: 'plaid', title: { pt: 'Xadrez', en: 'Plaid', es: 'Tartán' } },
  { prst: 'sphere', title: { pt: 'Esfera', en: 'Sphere', es: 'Esfera' } },
  { prst: 'weave', title: { pt: 'Trança', en: 'Weave', es: 'Trama' } },
  { prst: 'dotGrid', title: { pt: 'Grade pontilhada', en: 'Dotted grid', es: 'Cuadrícula de puntos' } },
  { prst: 'divot', title: { pt: 'Malha', en: 'Divot', es: 'Malla' } },
  { prst: 'shingle', title: { pt: 'Telhas', en: 'Shingle', es: 'Tejas' } },
  { prst: 'wave', title: { pt: 'Ondulado', en: 'Wave', es: 'Onda' } },
];

/** The default wrap polygon of a picture (docx-core picture-xml.ts `DEFAULT_WRAP_POLYGON`). */
export const DEFAULT_WRAP_POLYGON: [number, number][] = [[0, 0], [0, 21300], [21375, 21300], [21375, 0], [0, 0]];

/** "Apply formatting to" of the table style dialog, in Word's order (docx-core table-style-edit.ts `TABLE_STYLE_CONDS`). */
export const TABLE_STYLE_CONDS = ['wholeTable', 'firstRow', 'lastRow', 'firstCol', 'lastCol', 'band1Horz', 'band2Horz', 'band1Vert', 'band2Vert', 'nwCell', 'neCell', 'swCell', 'seCell'] as const;
export type TableStyleCond = typeof TABLE_STYLE_CONDS[number];

const escAttr = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A new table style (custom, based on another) (docx-core table-style-edit.ts `newTableStyleXml`). */
export function newTableStyleXml(o: { id: string; name: string; basedOn?: string }): string {
  return `<w:style w:type="table" w:customStyle="1" w:styleId="${escAttr(o.id)}"><w:name w:val="${escAttr(o.name)}"/>`
    + (o.basedOn ? `<w:basedOn w:val="${escAttr(o.basedOn)}"/>` : '')
    + '<w:uiPriority w:val="99"/></w:style>';
}

const LANG_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** A BCP 47 tag the blank document can take (docx-core blank.ts `isLanguageTag`). */
export function isLanguageTag(value: string | null | undefined): value is string {
  return !!value && LANG_TAG.test(value);
}

// ── the columns of a section (docx-core section-ops.ts): arithmetic over the page box ──

/** The section's page box and columns (the members of docx-core `SectPr` these helpers read). */
export interface ColumnsSect {
  pageWidthTwips: number;
  marginLeftTwips: number;
  marginRightTwips: number;
  cols?: { count: number; spaceTwips: number; sep?: boolean; widths?: { widthTwips: number; spaceTwips: number }[] };
}

/** Word pt-BR's default space between columns (1.25 cm). */
export const COLUMN_SPACE_DEFAULT = 708;
/** The least column width (1.27 cm). */
export const COLUMN_MIN_WIDTH = 720;

/** The section's text width (between the margins). */
export const contentWidth = (sp: ColumnsSect): number => sp.pageWidthTwips - sp.marginLeftTwips - sp.marginRightTwips;

/** The most columns that fit (720 tw least width, no space). */
export const maxColumns = (sp: ColumnsSect): number => Math.max(1, Math.floor(contentWidth(sp) / COLUMN_MIN_WIDTH));

export type ColumnPreset = 'one' | 'two' | 'three' | 'left' | 'right';

/** The widths of a Left/Right preset (the only part of `presetColumns` `columnsPresetOf` reads). */
function presetWidths(sp: ColumnsSect, preset: 'left' | 'right'): { widthTwips: number; spaceTwips: number }[] {
  const space = sp.cols?.spaceTwips ?? COLUMN_SPACE_DEFAULT;
  // Left/Right: a 3-column grid — the narrow one is one, the wide two plus the gap
  const W = contentWidth(sp);
  const narrow = Math.round((W - 2 * space) / 3);
  const wide = W - narrow - space;
  const ws = preset === 'left' ? [narrow, wide] : [wide, narrow];
  return ws.map((w) => ({ widthTwips: w, spaceTwips: space }));
}

/** Which preset the section's columns are (the Columns gallery's mark). */
export function columnsPresetOf(sp: ColumnsSect): ColumnPreset | null {
  const c = sp.cols;
  if (!c || c.count < 2) return 'one';
  if (!c.widths) return c.count === 2 ? 'two' : c.count === 3 ? 'three' : null;
  if (c.count !== 2) return null;
  for (const p of ['left', 'right'] as const) {
    const ref = presetWidths(sp, p);
    if (ref.every((w, i) => Math.abs(w.widthTwips - c.widths![i]!.widthTwips) <= 20)) return p;
  }
  return null;
}

/** The width of each column (equal or own) — the More Columns dialog. */
export function columnWidths(sp: ColumnsSect): { widthTwips: number; spaceTwips: number }[] {
  const c = sp.cols;
  const W = contentWidth(sp);
  if (!c || c.count < 2) return [{ widthTwips: W, spaceTwips: 0 }];
  if (c.widths) return c.widths.map((w) => ({ ...w }));
  const w = Math.round((W - c.spaceTwips * (c.count - 1)) / c.count);
  return Array.from({ length: c.count }, (_, i) => ({ widthTwips: w, spaceTwips: i < c.count - 1 ? c.spaceTwips : 0 }));
}
