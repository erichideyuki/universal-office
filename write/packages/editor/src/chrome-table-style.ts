// Novo Estilo de Tabela / Modificar Estilo de Tabela (Design da Tabela ›
// Estilos de Tabela): nome, base, "Aplicar formatação a" (tabela inteira,
// cabeçalho, total, colunas, faixas e cantos), fonte, bordas, preenchimento e
// alinhamento por condição, com a prévia pintada pelo motor. O w:style sai
// pelo motor do elemento (o kit: patchTableStyleXml) e entra na folha pelo DocStyles.
import { openDialog, pickLabels, type UiLang } from '@universal-office/ui';
import type { BorderSpec, TableCondFormat, TableStyleSide } from '@universal-office/docx-core';
import { kitOf, type ChromeKit } from './chrome-kit.js';
import { newTableStyleXml, TABLE_STYLE_CONDS, type TableStyleCond } from './shell-pure.js';
import type { DialogEnv } from './chrome-dialogs.js';
import { BORDER_STYLES, BORDER_WIDTHS } from './chrome-borders.js';

const tr = (lang: UiLang, en: string, pt: string, es: string): string => pickLabels(lang, { en, pt, es });

type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { style?: string };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const { style, ...rest } = props;
  const e = Object.assign(document.createElement(tag), rest);
  if (style) e.style.cssText = style;
  e.append(...kids);
  return e;
};
const sel = (name: string, opts: readonly (readonly [string, string])[], value: string, style = ''): HTMLSelectElement => {
  const s = el('select', { name, style });
  for (const [v, t] of opts) s.append(el('option', { value: v, selected: v === value }, t));
  return s;
};

/** What `condState` reads of a `StyleSheet` (docx-core's, or its JSON from the Rust kit: the same shape). */
interface PartLike {
  rPr?: { b?: unknown; i?: unknown; u?: { val?: string }; color?: { val?: string }; sz?: number; rFonts?: { ascii?: string } };
  pPr?: { jc?: string };
  tcPr?: { shd?: { fill?: string }; vAlign?: string };
}
interface SheetLike { styles: Record<string, PartLike & { tblStylePr?: Record<string, PartLike> }> }

const COND_LABELS: Record<TableStyleCond, [string, string, string]> = {
  wholeTable: ['Whole table', 'Tabela inteira', 'Toda la tabla'], firstRow: ['Header row', 'Linha de cabeçalho', 'Fila de encabezado'], lastRow: ['Total row', 'Linha de total', 'Fila de totales'],
  firstCol: ['First column', 'Primeira coluna', 'Primera columna'], lastCol: ['Last column', 'Última coluna', 'Última columna'],
  band1Horz: ['Odd banded rows', 'Linhas em tiras ímpares', 'Filas impares con bandas'], band2Horz: ['Even banded rows', 'Linhas em tiras pares', 'Filas pares con bandas'],
  band1Vert: ['Odd banded columns', 'Colunas em tiras ímpares', 'Columnas impares con bandas'], band2Vert: ['Even banded columns', 'Colunas em tiras pares', 'Columnas pares con bandas'],
  nwCell: ['Top left cell', 'Célula superior esquerda', 'Celda superior izquierda'], neCell: ['Top right cell', 'Célula superior direita', 'Celda superior derecha'],
  swCell: ['Bottom left cell', 'Célula inferior esquerda', 'Celda inferior izquierda'], seCell: ['Bottom right cell', 'Célula inferior direita', 'Celda inferior derecha'],
};

/** O que a condição tem hoje no rascunho (para os botões de alternar e os campos). */
function condState(kit: ChromeKit, xml: string, cond: TableStyleCond) {
  const sheet = kit.readStyleSheet('<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + xml + '</w:styles>') as SheetLike;
  const st = Object.values(sheet.styles)[0];
  const part = cond === 'wholeTable' ? st : st?.tblStylePr?.[cond];
  const rPr = part?.rPr, pPr = part?.pPr, tcPr = part?.tcPr;
  return {
    bold: !!rPr?.b, italic: !!rPr?.i, underline: !!rPr?.u && rPr.u.val !== 'none',
    color: rPr?.color?.val && rPr.color.val !== 'auto' ? rPr.color.val : undefined,
    sz: rPr?.sz, font: rPr?.rFonts?.ascii,
    fill: tcPr?.shd?.fill && tcPr.shd.fill !== 'auto' ? tcPr.shd.fill : undefined,
    jc: pPr?.jc, vAlign: tcPr?.vAlign,
  };
}

/** Novo (mode 'new') ou Modificar ('modify', estilo pelo nome/id) Estilo de Tabela. */
export async function tableStyleDialog(env: DialogEnv, mode: 'new' | 'modify', nameOrId?: string): Promise<void> {
  const lang = env.lang, ed = env.ed;
  const kit = kitOf(ed);
  let draft: string;
  let basedOnName: string | undefined;
  const bases = ed.tableStyleBases();
  const normalId = bases.find((b) => b.name === 'Normal Table')?.id ?? 'TableNormal';
  if (mode === 'modify') {
    const cur = await ed.tableStyleXml(nameOrId ?? ed.getTableState()?.style ?? 'Table Grid');
    if (!cur) return;
    draft = cur.xml;
  } else {
    const name = tr(lang, 'Style1', 'Estilo1', 'Estilo1');
    draft = newTableStyleXml({ id: ed.newTableStyleId(name), name, basedOn: normalId });
  }
  const headName = /<w:name w:val="([^"]*)"/.exec(draft)?.[1] ?? '';
  const headBase = /<w:basedOn w:val="([^"]*)"/.exec(draft)?.[1] ?? '';

  const name = el('input', { type: 'text', name: 'ts-name', value: headName, style: 'width:100%' });
  const base = sel('ts-base', [['', tr(lang, '(no style)', '(sem estilo)', '(sin estilo)')], ...bases.map((b): [string, string] => [b.id, b.name])], headBase, 'width:100%');
  const cond = sel('ts-cond', TABLE_STYLE_CONDS.map((c): [string, string] => [c, tr(lang, ...COND_LABELS[c])]), 'wholeTable', 'width:100%');
  // fonte
  const font = el('input', { type: 'text', name: 'ts-font', placeholder: tr(lang, '(theme font)', '(fonte do tema)', '(fuente del tema)'), style: 'width:150px' });
  const size = sel('ts-size', [['', '—'], ...[8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24].map((n): [string, string] => [String(n * 2), String(n).replace('.', tr(lang, '.', ',', ','))])], '', 'width:70px');
  const tog = (label: string, title: string): HTMLButtonElement => el('button', { type: 'button', className: 'uo-pill', textContent: label, title, style: 'min-width:36px;padding:4px 10px' });
  const bBtn = tog('B', tr(lang, 'Bold', 'Negrito', 'Negrita')), iBtn = tog('I', tr(lang, 'Italic', 'Itálico', 'Cursiva')), uBtn = tog('U', tr(lang, 'Underline', 'Sublinhado', 'Subrayado'));
  bBtn.style.fontWeight = '700'; iBtn.style.fontStyle = 'italic'; uBtn.style.textDecoration = 'underline';
  const color = el('input', { type: 'color', name: 'ts-color', value: '#000000', style: 'width:40px;height:28px;padding:0;border:0;background:none' });
  // bordas
  const bStyle = sel('ts-bstyle', BORDER_STYLES.map(([v, en, pt, es]): [string, string] => [v, tr(lang, en, pt, es)]), 'single');
  const bWidth = sel('ts-bwidth', BORDER_WIDTHS.map(([sz, t]): [string, string] => [String(sz), `${t} pt`]), '4');
  const bColor = el('input', { type: 'color', name: 'ts-bcolor', value: '#000000', style: 'width:40px;height:28px;padding:0;border:0;background:none' });
  const sideBtns = (([['top', 'Top', 'Superior', 'Superior'], ['bottom', 'Bottom', 'Inferior', 'Inferior'], ['left', 'Left', 'Esquerda', 'Izquierda'], ['right', 'Right', 'Direita', 'Derecha'],
    ['insideH', 'Inside H', 'Interna H', 'Interior H'], ['insideV', 'Inside V', 'Interna V', 'Interior V'], ['none', 'None', 'Nenhuma', 'Ninguno'], ['all', 'All', 'Todas', 'Todos']]) as [string, string, string, string][])
    .map(([s, en, pt, es]) => { const b = el('button', { type: 'button', className: 'uo-pill', textContent: tr(lang, en, pt, es), style: 'padding:3px 9px' }); b.dataset['side'] = s; return b; });
  // preenchimento e alinhamento
  const fillOn = el('input', { type: 'checkbox', name: 'ts-fill-on' });
  const fill = el('input', { type: 'color', name: 'ts-fill', value: '#ffffff', style: 'width:40px;height:28px;padding:0;border:0;background:none' });
  const align = sel('ts-align', [['', '—'], ['left|top', tr(lang, 'Top left', 'Em cima, à esquerda', 'Arriba a la izquierda')], ['center|top', tr(lang, 'Top center', 'Em cima, centralizado', 'Arriba en el centro')], ['right|top', tr(lang, 'Top right', 'Em cima, à direita', 'Arriba a la derecha')],
    ['left|center', tr(lang, 'Center left', 'No centro, à esquerda', 'En el centro a la izquierda')], ['center|center', tr(lang, 'Center', 'No centro', 'En el centro')], ['right|center', tr(lang, 'Center right', 'No centro, à direita', 'En el centro a la derecha')],
    ['left|bottom', tr(lang, 'Bottom left', 'Embaixo, à esquerda', 'Abajo a la izquierda')], ['center|bottom', tr(lang, 'Bottom center', 'Embaixo, centralizado', 'Abajo en el centro')], ['right|bottom', tr(lang, 'Bottom right', 'Embaixo, à direita', 'Abajo a la derecha')]], '');
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', { width: Math.round(420 * dpr), height: Math.round(150 * dpr), style: 'width:420px;height:150px;border-radius:6px;border:1px solid color-mix(in srgb, currentColor 25%, transparent);background:#fff' });

  const c = (): TableStyleCond => cond.value as TableStyleCond;
  const sync = (): void => {
    const st = condState(kit, draft, c());
    bBtn.classList.toggle('uo-on', st.bold); iBtn.classList.toggle('uo-on', st.italic); uBtn.classList.toggle('uo-on', st.underline);
    font.value = st.font ?? '';
    size.value = st.sz ? String(st.sz) : '';
    color.value = `#${(st.color ?? '000000').toLowerCase()}`;
    fillOn.checked = !!st.fill;
    fill.value = `#${(st.fill ?? 'ffffff').toLowerCase()}`;
    align.value = st.jc || st.vAlign ? `${st.jc ?? 'left'}|${st.vAlign ?? 'top'}` : '';
    ed.renderTableStyleXmlThumb(cv, draft);
  };
  const apply = (f: TableCondFormat): void => { draft = kit.patchTableStyleXml(draft, c(), f as unknown as Record<string, unknown>); sync(); };
  const hex = (i: HTMLInputElement): string => i.value.replace('#', '').toUpperCase();
  bBtn.addEventListener('click', () => apply({ bold: !condState(kit, draft, c()).bold }));
  iBtn.addEventListener('click', () => apply({ italic: !condState(kit, draft, c()).italic }));
  uBtn.addEventListener('click', () => apply({ underline: !condState(kit, draft, c()).underline }));
  font.addEventListener('change', () => apply({ fontAscii: font.value.trim() || null }));
  size.addEventListener('change', () => apply({ szHalfPt: size.value ? +size.value : null }));
  color.addEventListener('change', () => apply({ color: hex(color) }));
  fillOn.addEventListener('change', () => apply({ fill: fillOn.checked ? hex(fill) : null }));
  fill.addEventListener('change', () => { fillOn.checked = true; apply({ fill: hex(fill) }); });
  align.addEventListener('change', () => {
    if (!align.value) { apply({ alignment: null, vAlign: null }); return; }
    const [h, v] = align.value.split('|') as ['left' | 'center' | 'right', 'top' | 'center' | 'bottom'];
    apply({ alignment: h === 'left' ? null : h, vAlign: v === 'top' ? null : v });
  });
  for (const b of sideBtns) b.addEventListener('click', () => {
    const s = b.dataset['side']!;
    const pen: BorderSpec = { val: bStyle.value, sz: +bWidth.value, color: hex(bColor) };
    const sides: TableStyleSide[] = s === 'all' || s === 'none' ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'] : [s as TableStyleSide];
    apply({ borders: Object.fromEntries(sides.map((x) => [x, s === 'none' ? null : pen])) });
  });
  cond.addEventListener('change', sync);
  base.addEventListener('change', () => { draft = kit.retitleTableStyleXml(draft, { basedOn: base.value || null }); sync(); });

  const row = (...kids: (Node | string)[]): HTMLElement => el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' }, ...kids);
  const lbl = (t: string, ctl: HTMLElement): HTMLElement => el('label', { style: 'display:flex;flex-direction:column;gap:4px;flex:1;min-width:180px' }, t, ctl);
  const body = el('div', { style: 'display:flex;flex-direction:column;gap:12px' },
    el('strong', {}, tr(lang, 'Properties', 'Propriedades', 'Propiedades')),
    row(lbl(tr(lang, 'Name:', 'Nome:', 'Nombre:'), name), lbl(tr(lang, 'Style type:', 'Tipo de estilo:', 'Tipo de estilo:'), sel('ts-type', [['table', tr(lang, 'Table', 'Tabela', 'Tabla')]], 'table', 'width:100%')), lbl(tr(lang, 'Style based on:', 'Estilo baseado em:', 'Estilo basado en:'), base)),
    el('strong', {}, tr(lang, 'Formatting', 'Formatação', 'Formato')),
    lbl(tr(lang, 'Apply formatting to:', 'Aplicar formatação a:', 'Aplicar formato a:'), cond),
    row(font, size, bBtn, iBtn, uBtn, el('span', {}, tr(lang, 'Color', 'Cor', 'Color')), color),
    row(bStyle, bWidth, bColor, ...sideBtns),
    row(el('label', { className: 'uo-check' }, fillOn, tr(lang, 'Fill', 'Preenchimento', 'Relleno')), fill, el('span', {}, tr(lang, 'Alignment', 'Alinhamento', 'Alineación')), align),
    cv,
    el('label', { className: 'uo-check' }, el('input', { type: 'radio', name: 'ts-where', checked: true }), tr(lang, 'Only in this document', 'Somente neste documento', 'Solo en este documento')));
  sync();
  const h = openDialog({
    title: mode === 'new' ? tr(lang, 'Create New Style from Formatting', 'Criar Novo Estilo a partir da Formatação', 'Crear nuevo estilo a partir del formato') : tr(lang, 'Modify Style', 'Modificar Estilo', 'Modificar estilo'),
    body, layer: env.layer, lang, width: 640,
    actions: [{ id: 'cancel', label: env.app.ui!.L.cancel }, { id: 'ok', label: 'OK', primary: true }],
  });
  if ((await h.result) !== 'ok') return;
  const nm = name.value.trim() || headName;
  draft = kit.retitleTableStyleXml(draft, { name: nm });
  if (mode === 'new') {
    const id = ed.newTableStyleId(nm);
    draft = draft.replace(/w:styleId="[^"]*"/, () => `w:styleId="${id.replace(/"/g, '')}"`);
  }
  const baseName = bases.find((b) => b.id === base.value)?.name;
  ed.saveTableStyle(draft, { apply: false, basedOnName: baseName });
}
