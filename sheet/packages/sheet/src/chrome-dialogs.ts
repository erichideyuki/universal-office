// Diálogos das barras do Sheet (sobre o diálogo de @universal-office/ui):
// Largura da Coluna, Altura da Linha, Ir Para, Localizar e Substituir, Inserir
// Função, Formatar Células, Mais Formatos de Número, Propriedades, Atalhos e
// Sobre. Cada um só chama a API pública do <universal-sheet>.
import { uiDecimal, uiLocale, dialogTabs, openDialog, promptDialog, type CommandRegistry, type UiLang } from '@universal-office/ui';
import type {
  UniversalSheetElement, SheetRange, SheetValidation, ValidationKind, ValidationRefusal, PasteWhat, PasteOperation, PasteRefusal,
  SheetPageSetup, PageSetupRefusal, SheetDefinedName, NameRefusal, HyperlinkRefusal, ProtectBox, ProtectRefusal,
} from './universal-sheet.js';
import { rowColToRef } from './refs.js';
import type { ChromeLabels } from './chrome-labels.js';
import { categoryOf } from './chrome-widgets.js';
import { FONT_SIZES, MARGIN_PRESETS, PAPER_SIZES } from './chrome-commands.js';
import { borderPane } from './chrome-border-tab.js';

export interface DialogEnv {
  el: UniversalSheetElement;
  layer: HTMLElement;
  lang: UiLang;
  L: ChromeLabels;
  reg: CommandRegistry;
  flash(msg: string): void;
  after(): void;
}

const tx = (env: DialogEnv, l: { en: string; pt: string; es: string }): string => l[env.lang] ?? l.en;
const num = (s: string): number => parseFloat(s.replace(',', '.'));

/** Largura da Coluna (em caracteres, como o Excel). */
export async function columnWidthDialog(env: DialogEnv): Promise<void> {
  const cur = env.el.columnWidth();
  const v = await promptDialog({
    title: { en: 'Column width', pt: 'Largura da coluna', es: 'Ancho de columna' }, label: { en: 'Column width:', pt: 'Largura da coluna:', es: 'Ancho de columna:' },
    value: fmtNum(env, cur), layer: env.layer, lang: env.lang,
  });
  if (v === null) return;
  const w = num(v);
  if (!(w >= 0 && w <= 255)) { env.flash(tx(env, { en: '⚠ Enter a width between 0 and 255', pt: '⚠ Digite uma largura entre 0 e 255', es: '⚠ Escribe un ancho entre 0 y 255' })); return; }
  env.el.setColumnWidth(w);
  env.after();
}

/** Altura da Linha (em pontos). */
export async function rowHeightDialog(env: DialogEnv): Promise<void> {
  const cur = env.el.rowHeightPt();
  const v = await promptDialog({
    title: { en: 'Row height', pt: 'Altura da linha', es: 'Alto de fila' }, label: { en: 'Row height:', pt: 'Altura da linha:', es: 'Alto de fila:' },
    value: fmtNum(env, cur), layer: env.layer, lang: env.lang,
  });
  if (v === null) return;
  const h = num(v);
  if (!(h >= 0 && h <= 409)) { env.flash(tx(env, { en: '⚠ Enter a height between 0 and 409', pt: '⚠ Digite uma altura entre 0 e 409', es: '⚠ Escribe un alto entre 0 y 409' })); return; }
  env.el.setRowHeight(h);
  env.after();
}

function fmtNum(env: DialogEnv, n: number): string {
  const s = String(Math.round(n * 100) / 100);
  return s.replace('.', uiDecimal(env.lang));
}

/** Ir Para (F5 / Ctrl+G): uma referência ("B12", "A1:C5", "Plan2!A1"). */
export async function goToDialog(env: DialogEnv): Promise<void> {
  const v = await promptDialog({
    title: { en: 'Go to', pt: 'Ir para', es: 'Ir a' }, label: { en: 'Reference:', pt: 'Referência:', es: 'Referencia:' },
    value: env.el.getSelection().range, layer: env.layer, lang: env.lang,
  });
  if (v === null || !v.trim()) return;
  try { env.el.selectRange(v.trim()); } catch { env.flash(env.L.invalidRef(v.trim())); return; }
  env.after();
}

function field(label: string, input: HTMLElement): HTMLLabelElement {
  const box = document.createElement('label');
  box.className = 'uo-field';
  const s = document.createElement('span');
  s.textContent = label;
  box.append(s, input);
  return box;
}

function check(label: string, on = false): { el: HTMLLabelElement; input: HTMLInputElement } {
  const el = document.createElement('label');
  el.className = 'us-check';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = on;
  el.append(input, document.createTextNode(` ${label}`));
  return { el, input };
}

function select(options: [string, string][], value: string): HTMLSelectElement {
  const s = document.createElement('select');
  for (const [v, l] of options) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    s.appendChild(o);
  }
  s.value = value;
  return s;
}

let findOpen: { focus(replace: boolean): void } | null = null;

/** Localizar e Substituir (não modal, como a caixa do Excel): Localizar Próxima, Substituir, Substituir Tudo. */
export function findDialog(env: DialogEnv, replace: boolean): void {
  if (findOpen) { findOpen.focus(replace); return; }
  const body = document.createElement('div');
  body.className = 'us-find';
  const what = document.createElement('input');
  what.type = 'text';
  what.dataset['a'] = 'find:what';
  const withEl = document.createElement('input');
  withEl.type = 'text';
  withEl.dataset['a'] = 'find:with';
  const withField = field(tx(env, { en: 'Replace with:', pt: 'Substituir por:', es: 'Reemplazar con:' }), withEl);
  const matchCase = check(tx(env, { en: 'Match case', pt: 'Diferenciar maiúsculas de minúsculas', es: 'Coincidir mayúsculas y minúsculas' }));
  const whole = check(tx(env, { en: 'Match entire cell contents', pt: 'Coincidir conteúdo da célula inteira', es: 'Coincidir con el contenido de toda la celda' }));
  const within = select([['sheet', tx(env, { en: 'Sheet', pt: 'Planilha', es: 'Hoja' })], ['book', tx(env, { en: 'Workbook', pt: 'Pasta de trabalho', es: 'Libro' })]], 'sheet');
  const lookIn = select([['formulas', tx(env, { en: 'Formulas', pt: 'Fórmulas', es: 'Fórmulas' })], ['values', tx(env, { en: 'Values', pt: 'Valores', es: 'Valores' })]], 'formulas');
  const opts = document.createElement('div');
  opts.className = 'us-find-opts';
  opts.append(field(tx(env, { en: 'Within:', pt: 'Em:', es: 'Dentro de:' }), within), field(tx(env, { en: 'Look in:', pt: 'Examinar:', es: 'Buscar en:' }), lookIn));
  const msg = document.createElement('div');
  msg.className = 'us-find-msg';
  msg.setAttribute('role', 'status');
  body.append(field(tx(env, { en: 'Find what:', pt: 'Localizar:', es: 'Buscar:' }), what), withField, matchCase.el, whole.el, opts, msg);
  const options = () => ({
    matchCase: matchCase.input.checked, wholeCell: whole.input.checked, allSheets: within.value === 'book',
    lookIn: lookIn.value as 'formulas' | 'values',
  });
  const setMode = (r: boolean): void => {
    withField.hidden = !r;
    lookIn.disabled = r;
    if (r) lookIn.value = 'formulas';
    h.el.querySelectorAll<HTMLElement>('[data-action="replace"],[data-action="replaceAll"]').forEach((b) => { b.hidden = !r; });
    h.setTitle(r ? { en: 'Replace', pt: 'Substituir', es: 'Reemplazar' } : { en: 'Find', pt: 'Localizar', es: 'Buscar' });
  };
  const h = openDialog({
    title: { en: 'Find', pt: 'Localizar', es: 'Buscar' }, body, layer: env.layer, lang: env.lang, modal: false, width: 470,
    actions: [
      { id: 'replaceAll', label: { en: 'Replace all', pt: 'Substituir tudo', es: 'Reemplazar todos' } },
      { id: 'replace', label: { en: 'Replace', pt: 'Substituir', es: 'Reemplazar' } },
      { id: 'prev', label: { en: 'Find previous', pt: 'Localizar anterior', es: 'Buscar anterior' } },
      { id: 'next', label: { en: 'Find next', pt: 'Localizar próxima', es: 'Buscar siguiente' }, primary: true },
    ],
    onAction: (id) => {
      const q = what.value;
      if (!q) { what.focus(); return false; }
      msg.textContent = '';
      if (id === 'replaceAll') {
        const n = env.el.replaceAll(q, withEl.value, options());
        msg.textContent = n ? env.L.replaced(n) : env.L.notFound(q);
      } else {
        const r = id === 'replace' ? env.el.replace(q, withEl.value, options()) : env.el.find(q, { ...options(), backwards: id === 'prev' });
        if (!r) msg.textContent = env.L.notFound(q);
      }
      env.after();
      return false;
    },
  });
  // não modal: flutua no canto superior direito, sem cobrir a seleção (como a caixa do Excel)
  Object.assign(h.el.style, { position: 'fixed', inset: '120px 24px auto auto', margin: '0' });
  setMode(replace);
  findOpen = { focus: (r) => { setMode(r); what.focus(); what.select(); } };
  void h.result.then(() => { findOpen = null; env.el.focus(); });
}

/** Inserir Função (Shift+F3): procura pelo nome e começa a fórmula na célula ativa. */
export async function insertFunctionDialog(env: DialogEnv): Promise<void> {
  const names = env.el.getFunctionNames();
  const body = document.createElement('div');
  body.className = 'us-fn';
  const search = document.createElement('input');
  search.type = 'text';
  search.placeholder = tx(env, { en: 'Search for a function', pt: 'Procure uma função', es: 'Buscar una función' });
  const list = document.createElement('select');
  list.size = 12;
  list.className = 'us-fn-list';
  const fill = (): void => {
    const q = search.value.trim().toUpperCase();
    const hits = names.filter((n) => !q || n.toUpperCase().includes(q)).slice(0, 400);
    list.replaceChildren(...hits.map((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n; return o; }));
    if (hits.length) list.selectedIndex = 0;
  };
  search.addEventListener('input', fill);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); list.focus(); }
  });
  fill();
  body.append(field(tx(env, { en: 'Search for a function:', pt: 'Procure por uma função:', es: 'Buscar una función:' }), search), list);
  let picked = '';
  const h = openDialog({
    title: { en: 'Insert function', pt: 'Inserir função', es: 'Insertar función' }, body, layer: env.layer, lang: env.lang, width: 380,
    actions: [{ id: 'cancel', label: { en: 'Cancel', pt: 'Cancelar', es: 'Cancelar' } }, { id: 'ok', label: { en: 'OK', pt: 'OK', es: 'Aceptar' }, primary: true }],
    onAction: (id) => { if (id === 'ok') picked = list.value || (names.find((n) => n.toUpperCase() === search.value.trim().toUpperCase()) ?? ''); return true; },
  });
  list.addEventListener('dblclick', () => { picked = list.value; h.close('ok'); });
  if ((await h.result) === 'ok' && picked) env.el.insertFunction(picked);
}

/** Mais Formatos de Número: o código (personalizado) aplicado à seleção. */
export async function customNumberFormatDialog(env: DialogEnv): Promise<void> {
  const v = await promptDialog({
    title: { en: 'Custom number format', pt: 'Formato de número personalizado', es: 'Formato de número personalizado' }, label: { en: 'Type:', pt: 'Tipo:', es: 'Tipo:' },
    value: env.el.getCellFormat().numFmtCode, layer: env.layer, lang: env.lang,
  });
  if (v === null || !v.trim()) return;
  env.el.setNumberFormat({ code: v.trim() });
  env.after();
}

const H_ALIGN: [string, { en: string; pt: string; es: string }][] = [
  ['general', { en: 'General', pt: 'Geral', es: 'General' }], ['left', { en: 'Left (Indent)', pt: 'Esquerda (Recuo)', es: 'Izquierda (sangría)' }], ['center', { en: 'Center', pt: 'Centro', es: 'Centro' }],
  ['right', { en: 'Right (Indent)', pt: 'Direita (Recuo)', es: 'Derecha (sangría)' }], ['fill', { en: 'Fill', pt: 'Preencher', es: 'Rellenar' }], ['justify', { en: 'Justify', pt: 'Justificar', es: 'Justificar' }],
  ['centerContinuous', { en: 'Center Across Selection', pt: 'Centralizar seleção', es: 'Centrar en la selección' }], ['distributed', { en: 'Distributed (Indent)', pt: 'Distribuído (Recuo)', es: 'Distribuido (sangría)' }],
];
const V_ALIGN: [string, { en: string; pt: string; es: string }][] = [
  ['top', { en: 'Top', pt: 'Superior', es: 'Superior' }], ['center', { en: 'Center', pt: 'Centro', es: 'Centro' }], ['bottom', { en: 'Bottom', pt: 'Inferior', es: 'Inferior' }],
  ['justify', { en: 'Justify', pt: 'Justificar', es: 'Justificar' }], ['distributed', { en: 'Distributed', pt: 'Distribuído', es: 'Distribuido' }],
];
const CATEGORIES: [string, { en: string; pt: string; es: string }][] = [
  ['general', { en: 'General', pt: 'Geral', es: 'General' }], ['number', { en: 'Number', pt: 'Número', es: 'Número' }], ['currency', { en: 'Currency', pt: 'Moeda', es: 'Moneda' }],
  ['accounting', { en: 'Accounting', pt: 'Contábil', es: 'Contabilidad' }], ['shortDate', { en: 'Date', pt: 'Data', es: 'Fecha' }], ['time', { en: 'Time', pt: 'Hora', es: 'Hora' }],
  ['percent', { en: 'Percentage', pt: 'Porcentagem', es: 'Porcentaje' }], ['fraction', { en: 'Fraction', pt: 'Fração', es: 'Fracción' }], ['scientific', { en: 'Scientific', pt: 'Científico', es: 'Científica' }],
  ['text', { en: 'Text', pt: 'Texto', es: 'Texto' }], ['custom', { en: 'Custom', pt: 'Personalizado', es: 'Personalizado' }],
];

/**
 * Formatar Células (Ctrl+1): guias Número, Alinhamento, Fonte, Borda e Preenchimento.
 * Só o que mudou é aplicado (the Border tab's edges are one more undo step).
 */
export async function formatCellsDialog(env: DialogEnv, tab: 'number' | 'alignment' | 'font' | 'border' | 'fill' | 'protection' = 'number', borderColor = '#000000'): Promise<void> {
  const f = env.el.getCellFormat();
  const opt = (list: [string, { en: string; pt: string; es: string }][]): [string, string][] => list.map(([v, l]) => [v, tx(env, l)]);
  // Número
  const curCat = categoryOf(f.numFmtCode);
  const catValue = curCat === 'date' ? 'shortDate' : curCat;
  const cat = select(opt(CATEGORIES), CATEGORIES.some(([v]) => v === catValue) ? catValue : 'custom');
  const code = document.createElement('input');
  code.type = 'text';
  code.value = f.numFmtCode;
  const codeField = field(tx(env, { en: 'Type:', pt: 'Tipo:', es: 'Tipo:' }), code);
  const syncCode = (): void => { codeField.hidden = cat.value !== 'custom'; };
  cat.addEventListener('change', syncCode);
  syncCode();
  const numberPane = document.createElement('div');
  numberPane.className = 'us-fmt-pane';
  numberPane.append(field(tx(env, { en: 'Category:', pt: 'Categoria:', es: 'Categoría:' }), cat), codeField);
  // Alinhamento
  const hal = select(opt(H_ALIGN), f.horizontal ?? 'general');
  const val = select(opt(V_ALIGN), f.vertical ?? 'bottom');
  const indent = document.createElement('input');
  indent.type = 'number';
  indent.min = '0';
  indent.max = '250';
  indent.value = String(f.indent);
  const wrap = check(tx(env, { en: 'Wrap text', pt: 'Quebrar texto automaticamente', es: 'Ajustar texto' }), f.wrap);
  const merge = check(tx(env, { en: 'Merge cells', pt: 'Mesclar células', es: 'Combinar celdas' }), f.merged);
  // Orientation: degrees as Excel shows them (positive counterclockwise), or vertical text
  const degOf = (r: number): number => (r === 255 ? 0 : r <= 90 ? r : -(r - 90));
  const degrees = document.createElement('input');
  degrees.type = 'number';
  degrees.min = '-90';
  degrees.max = '90';
  degrees.value = String(degOf(f.rotation));
  const vertical = check(tx(env, { en: 'Vertical text', pt: 'Texto vertical', es: 'Texto vertical' }), f.rotation === 255);
  const syncDeg = (): void => { degrees.disabled = vertical.input.checked; };
  vertical.input.addEventListener('change', syncDeg);
  syncDeg();
  const alignPane = document.createElement('div');
  alignPane.className = 'us-fmt-pane';
  alignPane.append(field(tx(env, { en: 'Horizontal:', pt: 'Horizontal:', es: 'Horizontal:' }), hal), field(tx(env, { en: 'Vertical:', pt: 'Vertical:', es: 'Vertical:' }), val),
    field(tx(env, { en: 'Indent:', pt: 'Recuo:', es: 'Sangría:' }), indent), wrap.el, merge.el,
    field(tx(env, { en: 'Orientation (degrees):', pt: 'Orientação (graus):', es: 'Orientación (grados):' }), degrees), vertical.el);
  // Fonte
  const fontName = document.createElement('input');
  fontName.type = 'text';
  fontName.value = f.fontName;
  const size = document.createElement('input');
  size.type = 'text';
  size.value = String(f.fontSize);
  size.setAttribute('list', 'us-fmt-sizes');
  const sizes = document.createElement('datalist');
  sizes.id = 'us-fmt-sizes';
  for (const s of FONT_SIZES) { const o = document.createElement('option'); o.value = String(s); sizes.appendChild(o); }
  const bold = check(tx(env, { en: 'Bold', pt: 'Negrito', es: 'Negrita' }), f.bold);
  const italic = check(tx(env, { en: 'Italic', pt: 'Itálico', es: 'Cursiva' }), f.italic);
  const underline = check(tx(env, { en: 'Underline', pt: 'Sublinhado', es: 'Subrayado' }), f.underline);
  const strike = check(tx(env, { en: 'Strikethrough', pt: 'Tachado', es: 'Tachado' }), f.strike);
  const color = document.createElement('input');
  color.type = 'color';
  color.value = (f.color ?? '#000000').toLowerCase();
  const autoColor = check(tx(env, { en: 'Automatic color', pt: 'Cor automática', es: 'Color automático' }), !f.color);
  color.addEventListener('input', () => { autoColor.input.checked = false; });
  const fontPane = document.createElement('div');
  fontPane.className = 'us-fmt-pane';
  const styles = document.createElement('div');
  styles.className = 'us-fmt-checks';
  styles.append(bold.el, italic.el, underline.el, strike.el);
  const colorRow = document.createElement('div');
  colorRow.className = 'us-fmt-checks';
  colorRow.append(field(tx(env, { en: 'Color:', pt: 'Cor:', es: 'Color:' }), color), autoColor.el);
  fontPane.append(field(tx(env, { en: 'Font:', pt: 'Fonte:', es: 'Fuente:' }), fontName), field(tx(env, { en: 'Size:', pt: 'Tamanho:', es: 'Tamaño:' }), size), sizes, styles, colorRow);
  // Preenchimento
  const fill = document.createElement('input');
  fill.type = 'color';
  fill.value = (f.fill ?? '#ffffff').toLowerCase();
  const noFill = check(tx(env, { en: 'No color', pt: 'Sem cor', es: 'Sin color' }), !f.fill);
  fill.addEventListener('input', () => { noFill.input.checked = false; });
  const fillPane = document.createElement('div');
  fillPane.className = 'us-fmt-pane';
  fillPane.append(field(tx(env, { en: 'Background color:', pt: 'Cor do plano de fundo:', es: 'Color de fondo:' }), fill), noFill.el);
  // Proteção: only while the sheet is unprotected (Excel's note says when it takes effect)
  const sheetOn = typeof env.el.getSheetProtection === 'function' && env.el.getSheetProtection().on;
  const locked = check(tx(env, { en: 'Locked', pt: 'Bloqueadas', es: 'Bloqueada' }), f.locked);
  const hidden = check(tx(env, { en: 'Hidden', pt: 'Ocultas', es: 'Oculta' }), f.hidden);
  locked.input.disabled = hidden.input.disabled = sheetOn;
  const protNote = document.createElement('p');
  protNote.className = 'us-dialog-note';
  protNote.textContent = tx(env, {
    en: 'Locking cells or hiding formulas has no effect until you protect the worksheet (Review › Protect Sheet).',
    pt: 'Bloquear células ou ocultar fórmulas não terá efeito até que você proteja a planilha (Revisão › Proteger Planilha).',
    es: 'Bloquear celdas u ocultar fórmulas no tiene efecto hasta que protejas la hoja (Revisar › Proteger hoja).',
  });
  const protPane = document.createElement('div');
  protPane.className = 'us-fmt-pane';
  protPane.append(locked.el, hidden.el, protNote);

  // Borda (only when the element draws edges)
  const border = typeof env.el.setBorderEdges === 'function' ? borderPane(env.el, (l) => tx(env, l), borderColor) : null;
  const tabs = dialogTabs([
    { id: 'number', label: tx(env, { en: 'Number', pt: 'Número', es: 'Número' }), body: numberPane },
    { id: 'alignment', label: tx(env, { en: 'Alignment', pt: 'Alinhamento', es: 'Alineación' }), body: alignPane },
    { id: 'font', label: tx(env, { en: 'Font', pt: 'Fonte', es: 'Fuente' }), body: fontPane },
    ...(border ? [{ id: 'border', label: tx(env, { en: 'Border', pt: 'Borda', es: 'Borde' }), body: border.el }] : []),
    { id: 'fill', label: tx(env, { en: 'Fill', pt: 'Preenchimento', es: 'Relleno' }), body: fillPane },
    { id: 'protection', label: tx(env, { en: 'Protection', pt: 'Proteção', es: 'Proteger' }), body: protPane },
  ], tab === 'border' && !border ? 'number' : tab);
  const h = openDialog({
    title: { en: 'Format cells', pt: 'Formatar células', es: 'Formato de celdas' }, body: tabs.el, layer: env.layer, lang: env.lang, width: 460,
    actions: [{ id: 'cancel', label: { en: 'Cancel', pt: 'Cancelar', es: 'Cancelar' } }, { id: 'ok', label: { en: 'OK', pt: 'OK', es: 'Aceptar' }, primary: true }],
  });
  if ((await h.result) !== 'ok') return;
  const change: Parameters<UniversalSheetElement['setFormat']>[0] = {};
  const catNow = cat.value;
  if (catNow === 'custom') { if (code.value.trim() && code.value.trim() !== f.numFmtCode) change.numFmt = { code: code.value.trim() }; }
  else if (catNow !== catValue) change.numFmt = catNow as never;
  const align: NonNullable<typeof change.align> = {};
  if (hal.value !== (f.horizontal ?? 'general')) align.horizontal = hal.value;
  if (val.value !== (f.vertical ?? 'bottom')) align.vertical = val.value;
  if (wrap.input.checked !== f.wrap) align.wrapText = wrap.input.checked;
  const ind = Math.max(0, Math.min(250, Math.floor(num(indent.value) || 0)));
  if (ind !== f.indent) align.indent = ind;
  const deg = Math.max(-90, Math.min(90, Math.round(num(degrees.value) || 0)));
  const rot = vertical.input.checked ? 255 : deg >= 0 ? deg : 90 - deg;
  if (rot !== f.rotation) align.rotation = rot;
  if (Object.keys(align).length) change.align = align;
  const font: NonNullable<typeof change.font> = {};
  if (fontName.value.trim() && fontName.value.trim() !== f.fontName) font.name = fontName.value.trim();
  const sz = num(size.value);
  if (sz >= 1 && sz <= 409 && sz !== f.fontSize) font.size = Math.round(sz * 2) / 2;
  if (bold.input.checked !== f.bold) font.bold = bold.input.checked;
  if (italic.input.checked !== f.italic) font.italic = italic.input.checked;
  if (underline.input.checked !== f.underline) font.underline = underline.input.checked;
  if (strike.input.checked !== f.strike) font.strike = strike.input.checked;
  const newColor = autoColor.input.checked ? null : color.value.toUpperCase();
  if ((newColor ?? '') !== (f.color ?? '').toUpperCase()) font.color = newColor;
  if (Object.keys(font).length) change.font = font;
  const newFill = noFill.input.checked ? null : fill.value.toUpperCase();
  if ((newFill ?? '') !== (f.fill ?? '').toUpperCase()) change.fill = newFill;
  if (!sheetOn && (locked.input.checked !== f.locked || hidden.input.checked !== f.hidden)) {
    change.protection = {};
    if (locked.input.checked !== f.locked) change.protection.locked = locked.input.checked;
    if (hidden.input.checked !== f.hidden) change.protection.hidden = hidden.input.checked;
  }
  if (Object.keys(change).length) env.el.setFormat(change);
  const edges = border?.changes() ?? {};
  if (Object.keys(edges).length) env.el.setBorderEdges(edges);
  if (merge.input.checked !== f.merged) { if (merge.input.checked) env.el.merge('cells'); else env.el.unmerge(); }
  env.after();
}

/** Mesclar com dados fora da superior esquerda: o aviso do Excel. */
export async function confirmMerge(env: DialogEnv): Promise<boolean> {
  const r = await openDialog({
    title: { en: 'Merge cells', pt: 'Mesclar células', es: 'Combinar celdas' }, icon: 'warning', body: env.L.mergeLoses, layer: env.layer, lang: env.lang,
    actions: [{ id: 'cancel', label: { en: 'Cancel', pt: 'Cancelar', es: 'Cancelar' } }, { id: 'ok', label: { en: 'OK', pt: 'OK', es: 'Aceptar' }, primary: true }],
  }).result;
  return r === 'ok';
}

/** Propriedades da pasta (docProps): título, autor, datas, abas. */
export function propertiesDialog(env: DialogEnv, docName: string): void {
  const p = env.el.getProperties();
  const rows: [string, string | undefined][] = [
    [tx(env, { en: 'File name', pt: 'Nome do arquivo', es: 'Nombre de archivo' }), `${docName}.xlsx`],
    [tx(env, { en: 'Title', pt: 'Título', es: 'Título' }), p.title],
    [tx(env, { en: 'Subject', pt: 'Assunto', es: 'Asunto' }), p.subject],
    [tx(env, { en: 'Author', pt: 'Autor', es: 'Autor' }), p.creator],
    [tx(env, { en: 'Last modified by', pt: 'Modificado por', es: 'Modificado por' }), p.lastModifiedBy],
    [tx(env, { en: 'Created', pt: 'Criado', es: 'Creado' }), fmtDate(env, p.created)],
    [tx(env, { en: 'Modified', pt: 'Modificado', es: 'Modificado' }), fmtDate(env, p.modified)],
    [tx(env, { en: 'Application', pt: 'Aplicativo', es: 'Aplicación' }), p.application],
    [tx(env, { en: 'Sheets', pt: 'Planilhas', es: 'Hojas' }), String(p.sheets.length) + (p.sheets.length ? ` (${p.sheets.join(', ')})` : '')],
  ];
  const table = document.createElement('table');
  table.className = 'us-props';
  for (const [k, v] of rows) {
    if (!v) continue;
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = k;
    const td = document.createElement('td');
    td.textContent = v;
    tr.append(th, td);
    table.appendChild(tr);
  }
  openDialog({ title: { en: 'Properties', pt: 'Propriedades', es: 'Propiedades' }, body: table, layer: env.layer, lang: env.lang, width: 440 });
}

function fmtDate(env: DialogEnv, iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString(uiLocale(env.lang));
}

/** Atalhos de teclado: os dos comandos e os da grade. */
export function shortcutsDialog(env: DialogEnv): void {
  const grid: [string, { en: string; pt: string; es: string }][] = [
    ['Shift+↑↓←→', { en: 'Extend the selection', pt: 'Estender a seleção', es: 'Extender la selección' }],
    ['Ctrl+↑↓←→', { en: 'Move to the edge of the data', pt: 'Ir até a borda dos dados', es: 'Ir al borde de los datos' }],
    ['Ctrl+Home · Ctrl+End', { en: 'First / last used cell', pt: 'Primeira / última célula usada', es: 'Primera / última celda usada' }],
    ['Ctrl+Space · Shift+Space', { en: 'Select the column / row', pt: 'Selecionar a coluna / linha', es: 'Seleccionar la columna / fila' }],
    ['F2 · Enter', { en: 'Edit the active cell', pt: 'Editar a célula ativa', es: 'Editar la celda activa' }],
    ['Tab · Shift+Tab', { en: 'Move right / left', pt: 'Mover para a direita / esquerda', es: 'Mover a la derecha / izquierda' }],
  ];
  const table = document.createElement('table');
  table.className = 'us-props us-keys';
  const row = (k: string, label: string): void => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = label;
    const td = document.createElement('td');
    td.textContent = k;
    tr.append(th, td);
    table.appendChild(tr);
  };
  const seen = new Set<string>();
  for (const id of env.reg.ids()) {
    const c = env.reg.get(id)!;
    if (!c.shortcut || !env.reg.supported(id) || seen.has(c.shortcut)) continue;
    seen.add(c.shortcut);
    row(c.shortcut, env.reg.label(id));
  }
  for (const [k, l] of grid) row(k, tx(env, l));
  const box = document.createElement('div');
  box.className = 'us-keys-box';
  box.appendChild(table);
  openDialog({ title: { en: 'Keyboard shortcuts', pt: 'Atalhos de teclado', es: 'Métodos abreviados de teclado' }, body: box, layer: env.layer, lang: env.lang, width: 520 });
}

export function aboutDialog(env: DialogEnv): void {
  const box = document.createElement('div');
  box.className = 'us-about';
  const b = document.createElement('b');
  b.textContent = 'Universal Sheet';
  const p = document.createElement('p');
  p.textContent = tx(env, {
    en: 'An .xlsx editor with a canvas grid faithful to Microsoft Excel. Part of Universal Office — MPL-2.0 License.',
    pt: 'Editor de .xlsx com a grade em canvas fiel ao Microsoft Excel. Parte do Universal Office — Licença MPL-2.0.',
    es: 'Editor de .xlsx con una cuadrícula en canvas fiel a Microsoft Excel. Parte de Universal Office — Licencia MPL-2.0.',
  });
  box.append(b, p);
  openDialog({ title: { en: 'About', pt: 'Sobre', es: 'Acerca de' }, body: box, layer: env.layer, lang: env.lang, width: 400 });
}

/** Inserir / Excluir (Página Inicial › Células e menu de contexto): deslocar células, linha inteira ou coluna inteira. */
export async function linesDialog(env: DialogEnv, insert: boolean): Promise<'down' | 'right' | 'up' | 'left' | 'rows' | 'cols' | null> {
  const body = document.createElement('div');
  body.className = 'us-radios';
  const opts: [string, { en: string; pt: string; es: string }][] = insert
    ? [['right', { en: 'Shift cells right', pt: 'Deslocar células para a direita', es: 'Desplazar las celdas hacia la derecha' }],
      ['down', { en: 'Shift cells down', pt: 'Deslocar células para baixo', es: 'Desplazar las celdas hacia abajo' }]]
    : [['left', { en: 'Shift cells left', pt: 'Deslocar células para a esquerda', es: 'Desplazar las celdas hacia la izquierda' }],
      ['up', { en: 'Shift cells up', pt: 'Deslocar células para cima', es: 'Desplazar las celdas hacia arriba' }]];
  opts.push(['rows', { en: 'Entire row', pt: 'Linha inteira', es: 'Toda la fila' }], ['cols', { en: 'Entire column', pt: 'Coluna inteira', es: 'Toda la columna' }]);
  // as Excel: a selection wider than tall shifts vertically
  const s = env.el.getSelection();
  const first = (s.c2 - s.c1) > (s.r2 - s.r1) ? (insert ? 'down' : 'up') : (insert ? 'right' : 'left');
  const name = `us-lines-${Math.random().toString(36).slice(2)}`;
  const inputs: HTMLInputElement[] = [];
  for (const [v, l] of opts) {
    const row = document.createElement('label');
    row.className = 'us-check';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = v;
    input.checked = v === first;
    inputs.push(input);
    row.append(input, document.createTextNode(` ${tx(env, l)}`));
    body.appendChild(row);
  }
  const r = await openDialog({
    title: insert ? { en: 'Insert', pt: 'Inserir', es: 'Insertar' } : { en: 'Delete', pt: 'Excluir', es: 'Eliminar' },
    body, layer: env.layer, lang: env.lang, width: 300,
    actions: [{ id: 'cancel', label: { en: 'Cancel', pt: 'Cancelar', es: 'Cancelar' } }, { id: 'ok', label: { en: 'OK', pt: 'OK', es: 'Aceptar' }, primary: true }],
  }).result;
  if (r !== 'ok') return null;
  return (inputs.find((i) => i.checked)?.value ?? first) as 'down' | 'right' | 'up' | 'left' | 'rows' | 'cols';
}

type Tx = { en: string; pt: string; es: string };
const OK_CANCEL: { id: string; label: Tx; primary?: boolean }[] = [
  { id: 'cancel', label: { en: 'Cancel', pt: 'Cancelar', es: 'Cancelar' } },
  { id: 'ok', label: { en: 'OK', pt: 'OK', es: 'Aceptar' }, primary: true },
];

/** The column names of a block as Excel's Sort and Remove Duplicates list them: the header text, else "Column X". */
function columnNames(env: DialogEnv, r: { c1: number; r1: number; c2: number }, header: boolean): [number, string][] {
  const word = tx(env, { en: 'Column', pt: 'Coluna', es: 'Columna' });
  const out: [number, string][] = [];
  for (let c = r.c1; c <= r.c2; c++) {
    const letter = rowColToRef(c, 1).replace(/\d+$/, '');
    const text = header ? env.el.cellText(c, r.r1).trim() : '';
    out.push([c, text || `${word} ${letter}`]);
  }
  return out;
}

/**
 * Sort (Data › Sort): up to three levels (column and order) and "My data has headers", over the current region. Null = cancelled.
 */
export async function sortDialog(env: DialogEnv): Promise<{ keys: { col: number; descending: boolean }[]; header: boolean; range: SheetRange } | null> {
  const region = env.el.currentRegion();
  if (!region) return null;
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  const head = check(tx(env, { en: 'My data has headers', pt: 'Meus dados contêm cabeçalhos', es: 'Mis datos tienen encabezados' }), region.header);
  body.appendChild(head.el);
  const none = tx(env, { en: '(none)', pt: '(nenhuma)', es: '(ninguna)' });
  const orders: [string, string][] = [
    ['a', tx(env, { en: 'A to Z, smallest to largest', pt: 'De A a Z, do menor para o maior', es: 'De A a Z, de menor a mayor' })],
    ['d', tx(env, { en: 'Z to A, largest to smallest', pt: 'De Z a A, do maior para o menor', es: 'De Z a A, de mayor a menor' })],
  ];
  const levels: { col: HTMLSelectElement; order: HTMLSelectElement }[] = [];
  const active = Math.min(Math.max(env.el.getSelection().col, region.c1), region.c2);
  const fill = (): void => {
    const names = columnNames(env, region, head.input.checked);
    levels.forEach((lv, i) => {
      const keep = lv.col.value;
      lv.col.replaceChildren();
      const opts: [string, string][] = (i ? [['', none] as [string, string]] : []).concat(names.map(([c, n]) => [String(c), n]));
      for (const [v, l] of opts) {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = l;
        lv.col.appendChild(o);
      }
      lv.col.value = keep || (i ? '' : String(active));
    });
  };
  const titles: Tx[] = [
    { en: 'Sort by', pt: 'Classificar por', es: 'Ordenar por' },
    { en: 'Then by', pt: 'E depois por', es: 'Luego por' },
    { en: 'Then by', pt: 'E depois por', es: 'Luego por' },
  ];
  for (const t of titles) {
    const row = document.createElement('div');
    row.className = 'us-find-opts';
    const col = document.createElement('select');
    const order = select(orders, 'a');
    row.append(field(tx(env, t), col), field(tx(env, { en: 'Order', pt: 'Ordem', es: 'Criterio de ordenación' }), order));
    levels.push({ col, order });
    body.appendChild(row);
  }
  fill();
  head.input.addEventListener('change', fill);
  const r = await openDialog({ title: { en: 'Sort', pt: 'Classificar', es: 'Ordenar' }, body, layer: env.layer, lang: env.lang, width: 460, actions: OK_CANCEL }).result;
  if (r !== 'ok') return null;
  const keys = levels.filter((lv) => lv.col.value).map((lv) => ({ col: Number(lv.col.value), descending: lv.order.value === 'd' }));
  return keys.length ? { keys, header: head.input.checked, range: region } : null;
}

/** Remove Duplicates (Data › Data Tools): the columns compared and "My data has headers". Null = cancelled. */
export async function removeDuplicatesDialog(env: DialogEnv): Promise<{ cols: number[]; header: boolean; range: SheetRange } | null> {
  const region = env.el.currentRegion();
  if (!region) return null;
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  const head = check(tx(env, { en: 'My data has headers', pt: 'Meus dados contêm cabeçalhos', es: 'Mis datos tienen encabezados' }), region.header);
  const list = document.createElement('div');
  list.className = 'us-fn-list us-filter-list';
  const boxes: [number, HTMLInputElement][] = [];
  const fill = (): void => {
    const on = new Map(boxes.map(([c, i]) => [c, i.checked]));
    boxes.length = 0;
    list.replaceChildren();
    for (const [c, name] of columnNames(env, region, head.input.checked)) {
      const b = check(name, on.get(c) ?? true);
      boxes.push([c, b.input]);
      list.appendChild(b.el);
    }
  };
  const all = document.createElement('div');
  all.className = 'us-find-opts';
  for (const [label, v] of [[{ en: 'Select All', pt: 'Selecionar Tudo', es: 'Seleccionar todo' }, true], [{ en: 'Unselect All', pt: 'Desmarcar Tudo', es: 'Anular selección' }, false]] as [Tx, boolean][]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uo-pill';
    b.textContent = tx(env, label);
    b.addEventListener('click', () => { for (const [, i] of boxes) i.checked = v; });
    all.appendChild(b);
  }
  body.append(all, head.el, list);
  fill();
  head.input.addEventListener('change', fill);
  const r = await openDialog({ title: { en: 'Remove Duplicates', pt: 'Remover Duplicatas', es: 'Quitar duplicados' }, body, layer: env.layer, lang: env.lang, width: 400, actions: OK_CANCEL }).result;
  if (r !== 'ok') return null;
  const cols = boxes.filter(([, i]) => i.checked).map(([c]) => c);
  return cols.length ? { cols, header: head.input.checked, range: region } : null;
}

/**
 * The menu of a filter arrow: Sort A to Z / Z to A, Clear Filter, a search box and the value list with (Select All) and
 * (Blanks). Applies what was chosen; refusals are flashed.
 */
export async function filterMenu(env: DialogEnv, col: number): Promise<void> {
  const items = env.el.filterItems(col);
  const range = env.el.filterRange;
  if (!items || !range) return;
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  const acts = document.createElement('div');
  acts.className = 'us-find-opts';
  let action: 'asc' | 'desc' | 'clear' | null = null;
  let handle: { close(id: string): void } | null = null;
  const btn = (label: Tx, a: 'asc' | 'desc' | 'clear', enabled = true): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uo-pill';
    b.textContent = tx(env, label);
    b.disabled = !enabled;
    b.addEventListener('click', () => { action = a; handle?.close('ok'); });
    acts.appendChild(b);
  };
  btn({ en: 'Sort A to Z', pt: 'Classificar de A a Z', es: 'Ordenar de A a Z' }, 'asc');
  btn({ en: 'Sort Z to A', pt: 'Classificar de Z a A', es: 'Ordenar de Z a A' }, 'desc');
  btn({ en: 'Clear Filter', pt: 'Limpar Filtro', es: 'Borrar filtro' }, 'clear', items.active);
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = tx(env, { en: 'Search', pt: 'Pesquisar', es: 'Buscar' });
  const list = document.createElement('div');
  list.className = 'us-fn-list us-filter-list';
  const allBox = check(tx(env, { en: '(Select All)', pt: '(Selecionar Tudo)', es: '(Seleccionar todo)' }));
  list.appendChild(allBox.el);
  const rows: { text: string; input: HTMLInputElement; el: HTMLElement; blank: boolean }[] = [];
  for (const v of items.values) {
    const b = check(v.text, v.shown);
    rows.push({ text: v.text.toLowerCase(), input: b.input, el: b.el, blank: false });
    list.appendChild(b.el);
  }
  if (items.blanks !== null) {
    const b = check(tx(env, { en: '(Blanks)', pt: '(Vazias)', es: '(Vacías)' }), items.blanks);
    rows.push({ text: '', input: b.input, el: b.el, blank: true });
    list.appendChild(b.el);
  }
  let dirty = false;
  list.addEventListener('change', () => { dirty = true; });
  const note = document.createElement('div');
  note.className = 'us-find-msg';
  note.textContent = items.truncated ? tx(env, { en: 'Not all items showing', pt: 'Nem todos os itens estão sendo mostrados', es: 'No se muestran todos los elementos' }) : '';
  const visible = (): typeof rows => rows.filter((r) => !r.el.hidden);
  const syncAll = (): void => {
    const v = visible();
    const on = v.filter((r) => r.input.checked).length;
    allBox.input.checked = v.length > 0 && on === v.length;
    allBox.input.indeterminate = on > 0 && on < v.length;
  };
  allBox.input.addEventListener('change', () => { for (const r of visible()) r.input.checked = allBox.input.checked; syncAll(); });
  for (const r of rows) r.input.addEventListener('change', syncAll);
  search.addEventListener('input', () => {
    dirty = true;
    const q = search.value.trim().toLowerCase();
    // as Excel: a search shows only the matches, ticked, and OK keeps only them
    for (const r of rows) {
      r.el.hidden = !!q && (r.blank || !r.text.includes(q));
      if (q) r.input.checked = !r.el.hidden;
    }
    syncAll();
  });
  syncAll();
  body.append(acts, search, list);
  if (items.truncated) body.appendChild(note);
  const name = columnNames(env, { c1: col, r1: range.r1, c2: col }, true)[0]?.[1] ?? '';
  const h = openDialog({ title: { en: `Filter: ${name}`, pt: `Filtro: ${name}`, es: `Filtro: ${name}` }, body, layer: env.layer, lang: env.lang, width: 360, actions: OK_CANCEL });
  handle = h;
  const r = await h.result;
  if (r !== 'ok') return;
  let why: string | null;
  if (action === 'asc' || action === 'desc') why = env.el.sortFilterColumn(col, action === 'desc');
  else if (action === 'clear') why = env.el.setFilter(col, null);
  else if (!dirty) return;
  else if (items.truncated && !search.value.trim()) {
    // a partial list: what was unticked goes, the values never listed stay shown
    const excluded = rows.filter((x) => !x.blank && !x.input.checked).map((x) => items.values[rows.indexOf(x)]!.text);
    const blanks = rows.find((x) => x.blank)?.input.checked ?? true;
    why = excluded.length || !blanks ? env.el.setFilterExcept(col, excluded, blanks) : env.el.setFilter(col, null);
  } else {
    const chosen = visible().filter((x) => x.input.checked);
    const values = chosen.filter((x) => !x.blank).map((x) => items.values[rows.indexOf(x)]!.text);
    const blanks = chosen.some((x) => x.blank);
    // every item ticked and no search: the column's criteria go (as Excel's Select All)
    const everything = !search.value.trim() && rows.every((x) => x.input.checked);
    why = everything ? env.el.setFilter(col, null) : env.el.setFilter(col, values, blanks);
  }
  if (why && why !== 'error') env.flash(env.L.sortRefused(why));
  env.after();
}

/** Delete sheet: Excel warns that the sheet goes for good (the delete can't be undone). */
export async function confirmDeleteSheet(env: DialogEnv, name: string): Promise<boolean> {
  const r = await openDialog({
    title: { en: 'Delete sheet', pt: 'Excluir planilha', es: 'Eliminar hoja' }, icon: 'warning', layer: env.layer, lang: env.lang,
    body: tx(env, {
      en: `"${name}" will be permanently deleted. This can't be undone. Formulas that refer to it will show #REF!.`,
      pt: `"${name}" será excluída permanentemente. Isso não pode ser desfeito. Fórmulas que se referem a ela mostrarão #REF!.`,
      es: `"${name}" se eliminará de forma permanente. No se puede deshacer. Las fórmulas que hagan referencia a ella mostrarán #¡REF!.`,
    }),
    actions: [{ id: 'cancel', label: { en: 'Cancel', pt: 'Cancelar', es: 'Cancelar' } }, { id: 'ok', label: { en: 'Delete', pt: 'Excluir', es: 'Eliminar' }, primary: true }],
  }).result;
  return r === 'ok';
}

/** A list box of sheets (tab indexes as values). */
function sheetList(items: [number, string][], selected: number): HTMLSelectElement {
  const s = select(items.map(([i, n]) => [String(i), n]), String(selected));
  s.size = Math.min(10, Math.max(4, items.length));
  s.className = 'us-sheet-list';
  return s;
}

/** Move or Copy (move only): "Before sheet" lists the visible sheets and "(move to end)"; answers the target tab index. */
export async function moveSheetDialog(env: DialogEnv): Promise<number | null> {
  const names = env.el.getSheetNames();
  const states = env.el.getSheetStates();
  const cur = env.el.activeSheet;
  const items: [number, string][] = names.map((n, i): [number, string] => [i, n]).filter(([i]) => states[i] === 'visible');
  items.push([names.length, tx(env, { en: '(move to end)', pt: '(mover para o final)', es: '(mover al final)' })]);
  const next = items.find(([i]) => i > cur)?.[0] ?? names.length;
  const list = sheetList(items, next);
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  body.append(field(tx(env, { en: 'Before sheet:', pt: 'Antes da planilha:', es: 'Antes de la hoja:' }), list));
  const dlg = openDialog({ title: { en: 'Move sheet', pt: 'Mover planilha', es: 'Mover hoja' }, body, layer: env.layer, lang: env.lang, width: 360, actions: OK_CANCEL });
  list.addEventListener('dblclick', () => dlg.close('ok'));
  const r = await dlg.result;
  if (r !== 'ok' || list.value === '') return null;
  const before = Number(list.value);
  // the tab index the sheet ends up at once it leaves its old place
  const to = before > cur ? before - 1 : before;
  return to === cur ? null : to;
}

/** Unhide: the hidden sheets (not the very hidden ones, as Excel); answers the tab index to show. */
export async function unhideSheetDialog(env: DialogEnv): Promise<number | null> {
  const names = env.el.getSheetNames();
  const states = env.el.getSheetStates();
  const items: [number, string][] = names.map((n, i): [number, string] => [i, n]).filter(([i]) => states[i] === 'hidden');
  if (!items.length) return null;
  const list = sheetList(items, items[0]![0]);
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  body.append(field(tx(env, { en: 'Unhide sheet:', pt: 'Reexibir planilha:', es: 'Mostrar hoja:' }), list));
  const dlg = openDialog({ title: { en: 'Unhide', pt: 'Reexibir', es: 'Mostrar' }, body, layer: env.layer, lang: env.lang, width: 360, actions: OK_CANCEL });
  list.addEventListener('dblclick', () => dlg.close('ok'));
  const r = await dlg.result;
  if (r !== 'ok' || list.value === '') return null;
  return Number(list.value);
}

/** Rename sheet when the tabs are hidden: a prompt with the current name. */
export async function renameSheetDialog(env: DialogEnv): Promise<string | null> {
  const cur = env.el.getSheetNames()[env.el.activeSheet] ?? '';
  return promptDialog({
    title: { en: 'Rename sheet', pt: 'Renomear planilha', es: 'Cambiar nombre de hoja' }, label: { en: 'Sheet name:', pt: 'Nome da planilha:', es: 'Nombre de la hoja:' },
    value: cur, layer: env.layer, lang: env.lang,
  });
}

const DV_KINDS: [ValidationKind, Tx][] = [
  ['any', { en: 'Any value', pt: 'Qualquer valor', es: 'Cualquier valor' }],
  ['whole', { en: 'Whole number', pt: 'Número inteiro', es: 'Número entero' }],
  ['decimal', { en: 'Decimal', pt: 'Decimal', es: 'Decimal' }],
  ['list', { en: 'List', pt: 'Lista', es: 'Lista' }],
  ['date', { en: 'Date', pt: 'Data', es: 'Fecha' }],
  ['time', { en: 'Time', pt: 'Hora', es: 'Hora' }],
  ['textLength', { en: 'Text length', pt: 'Comprimento do texto', es: 'Longitud del texto' }],
  ['custom', { en: 'Custom', pt: 'Personalizado', es: 'Personalizada' }],
];
const DV_OPERATORS: [SheetValidation['operator'], Tx][] = [
  ['between', { en: 'between', pt: 'está entre', es: 'entre' }],
  ['notBetween', { en: 'not between', pt: 'não está entre', es: 'no está entre' }],
  ['equal', { en: 'equal to', pt: 'é igual a', es: 'igual a' }],
  ['notEqual', { en: 'not equal to', pt: 'é diferente de', es: 'no igual a' }],
  ['greaterThan', { en: 'greater than', pt: 'é maior do que', es: 'mayor que' }],
  ['lessThan', { en: 'less than', pt: 'é menor do que', es: 'menor que' }],
  ['greaterThanOrEqual', { en: 'greater than or equal to', pt: 'é maior ou igual a', es: 'mayor o igual que' }],
  ['lessThanOrEqual', { en: 'less than or equal to', pt: 'é menor ou igual a', es: 'menor o igual que' }],
];
const DV_STYLES: [SheetValidation['errorStyle'], Tx][] = [
  ['stop', { en: 'Stop', pt: 'Parar', es: 'Grave' }],
  ['warning', { en: 'Warning', pt: 'Aviso', es: 'Advertencia' }],
  ['information', { en: 'Information', pt: 'Informações', es: 'Información' }],
];
const DV_REFUSED: Record<Exclude<ValidationRefusal, 'error'>, Tx> = {
  noSheet: { en: '⚠ Data validation works on worksheets only', pt: '⚠ A validação de dados só funciona em planilhas', es: '⚠ La validación de datos solo funciona en hojas de cálculo' },
  locked: {
    en: '⚠ The selection touches a validation this editor does not change',
    pt: '⚠ A seleção toca uma validação que este editor não altera',
    es: '⚠ La selección toca una validación que este editor no cambia',
  },
  bad: { en: '⚠ The validation could not be read', pt: '⚠ Não foi possível ler a validação', es: '⚠ No se pudo leer la validación' },
  source1: { en: '⚠ Check the first value or formula', pt: '⚠ Verifique o primeiro valor ou fórmula', es: '⚠ Revisa el primer valor o fórmula' },
  source2: { en: '⚠ Check the second value or formula', pt: '⚠ Verifique o segundo valor ou fórmula', es: '⚠ Revisa el segundo valor o fórmula' },
  order: { en: '⚠ The Maximum must be greater than or equal to the Minimum', pt: '⚠ O Máximo deve ser maior ou igual ao Mínimo', es: '⚠ El Máximo debe ser mayor o igual que el Mínimo' },
  listTooLong: { en: '⚠ A typed list can have up to 255 characters', pt: '⚠ Uma lista digitada pode ter até 255 caracteres', es: '⚠ Una lista escrita puede tener hasta 255 caracteres' },
  listComma: {
    en: '⚠ Separate the list items with the list separator of this workbook',
    pt: '⚠ Separe os itens da lista com o separador de lista desta pasta de trabalho',
    es: '⚠ Separa los elementos de la lista con el separador de lista de este libro',
  },
  tooLong: {
    en: '⚠ A title can have up to 32 characters, an input message up to 255 and an error message up to 225',
    pt: '⚠ Um título pode ter até 32 caracteres, uma mensagem de entrada até 255 e uma mensagem de erro até 225',
    es: '⚠ Un título puede tener hasta 32 caracteres, un mensaje de entrada hasta 255 y un mensaje de error hasta 225',
  },
};

/** The message of a validation the element refused (null = no message, as a failed command already reported itself). */
export function validationRefused(env: DialogEnv, why: string): string | null {
  return why in DV_REFUSED ? tx(env, DV_REFUSED[why as Exclude<ValidationRefusal, 'error'>]) : null;
}

const DV_EMPTY: SheetValidation = {
  kind: 'any', operator: 'between', source1: '', source2: '', ignoreBlank: true, dropdown: true, showInput: true, promptTitle: '', prompt: '',
  showError: true, errorStyle: 'stop', errorTitle: '', error: '',
};

/**
 * Data Validation (Data › Data Tools), as Excel's: Settings, Input Message and Error Alert; Clear All empties the boxes, OK sets the
 * rule on the selection (a refusal keeps the dialog open). A selection with several validations or one only in part asks first.
 */
export async function validationDialog(env: DialogEnv): Promise<void> {
  const st = env.el.getValidationState();
  if (st.locked) { env.flash(tx(env, DV_REFUSED.locked)); return; }
  let start: SheetValidation = st.rule ? { ...st.rule } : { ...DV_EMPTY };
  // several validations, or one on cells beside an active cell without any: Excel offers to erase them
  if (st.mixed || (st.partial && !st.rule)) {
    const r = await openDialog({
      title: { en: 'Data validation', pt: 'Validação de dados', es: 'Validación de datos' }, icon: 'warning', layer: env.layer, lang: env.lang,
      body: tx(env, {
        en: 'The selection contains more than one type of validation. Erase current settings and continue?',
        pt: 'A seleção contém mais de um tipo de validação. Apagar as configurações atuais e continuar?',
        es: 'La selección contiene más de un tipo de validación. ¿Borrar la configuración actual y continuar?',
      }),
      actions: [{ id: 'cancel', label: { en: 'No', pt: 'Não', es: 'No' } }, { id: 'ok', label: { en: 'Yes', pt: 'Sim', es: 'Sí' }, primary: true }],
    }).result;
    if (r !== 'ok') return;
    start = { ...DV_EMPTY };
  } else if (st.partial && st.rule) {
    const r = await openDialog({
      title: { en: 'Data validation', pt: 'Validação de dados', es: 'Validación de datos' }, icon: 'warning', layer: env.layer, lang: env.lang,
      body: tx(env, {
        en: 'The selection contains some cells without Data Validation settings. Do you want to extend Data Validation to these cells?',
        pt: 'A seleção contém algumas células sem configurações de Validação de Dados. Deseja estender a Validação de Dados a essas células?',
        es: 'La selección contiene algunas celdas sin configuración de Validación de datos. ¿Desea extender la Validación de datos a estas celdas?',
      }),
      actions: [{ id: 'cancel', label: { en: 'No', pt: 'Não', es: 'No' } }, { id: 'ok', label: { en: 'Yes', pt: 'Sim', es: 'Sí' }, primary: true }],
    }).result;
    if (r !== 'ok') return;
  }
  const opt = <T extends string>(list: [T, Tx][]): [string, string][] => list.map(([v, l]) => [v, tx(env, l)]);
  const text = (): HTMLInputElement => { const i = document.createElement('input'); i.type = 'text'; return i; };
  // Settings
  const kind = select(opt(DV_KINDS), start.kind);
  const op = select(opt(DV_OPERATORS), start.operator);
  const ignoreBlank = check(tx(env, { en: 'Ignore blank', pt: 'Ignorar em branco', es: 'Omitir blancos' }), start.ignoreBlank);
  const dropdown = check(tx(env, { en: 'In-cell dropdown', pt: 'Menu suspenso na célula', es: 'Celda con lista desplegable' }), start.dropdown);
  const s1 = text();
  const s2 = text();
  const f1 = field('', s1);
  const f2 = field('', s2);
  const opField = field(tx(env, { en: 'Data:', pt: 'Dados:', es: 'Datos:' }), op);
  const settings = document.createElement('div');
  settings.className = 'us-fmt-pane';
  const checks = document.createElement('div');
  checks.className = 'us-fmt-checks';
  checks.append(ignoreBlank.el, dropdown.el);
  settings.append(field(tx(env, { en: 'Allow:', pt: 'Permitir:', es: 'Permitir:' }), kind), checks, opField, f1, f2);
  const caption = (f: HTMLLabelElement, l: Tx): void => { f.querySelector('span')!.textContent = tx(env, l); };
  const sync = (): void => {
    const k = kind.value as ValidationKind;
    const o = op.value as SheetValidation['operator'];
    const ranged = k === 'whole' || k === 'decimal' || k === 'date' || k === 'time' || k === 'textLength';
    opField.hidden = !ranged;
    dropdown.el.hidden = k !== 'list';
    ignoreBlank.el.hidden = k === 'any';
    f1.hidden = k === 'any';
    f2.hidden = !ranged || (o !== 'between' && o !== 'notBetween');
    const date = k === 'date';
    const time = k === 'time';
    const MIN: Tx = date ? { en: 'Start date:', pt: 'Data de início:', es: 'Fecha de inicio:' } : time ? { en: 'Start time:', pt: 'Hora de início:', es: 'Hora de inicio:' } : { en: 'Minimum:', pt: 'Mínimo:', es: 'Mínimo:' };
    const MAX: Tx = date ? { en: 'End date:', pt: 'Data de término:', es: 'Fecha de finalización:' } : time ? { en: 'End time:', pt: 'Hora de término:', es: 'Hora de finalización:' } : { en: 'Maximum:', pt: 'Máximo:', es: 'Máximo:' };
    const ONE: Tx = date ? { en: 'Date:', pt: 'Data:', es: 'Fecha:' } : time ? { en: 'Time:', pt: 'Hora:', es: 'Hora:' } : k === 'textLength' ? { en: 'Length:', pt: 'Comprimento:', es: 'Longitud:' } : { en: 'Value:', pt: 'Valor:', es: 'Valor:' };
    if (k === 'list') caption(f1, { en: 'Source:', pt: 'Fonte:', es: 'Origen:' });
    else if (k === 'custom') caption(f1, { en: 'Formula:', pt: 'Fórmula:', es: 'Fórmula:' });
    else if (o === 'between' || o === 'notBetween') { caption(f1, MIN); caption(f2, MAX); }
    else if (o === 'equal' || o === 'notEqual') caption(f1, ONE);
    else if (o === 'greaterThan' || o === 'greaterThanOrEqual') caption(f1, MIN);
    else caption(f1, MAX);
  };
  kind.addEventListener('change', () => { s1.value = ''; s2.value = ''; sync(); });
  op.addEventListener('change', sync);
  // Input Message
  const showInput = check(tx(env, { en: 'Show input message when cell is selected', pt: 'Mostrar mensagem de entrada ao selecionar a célula', es: 'Mostrar mensaje de entrada al seleccionar la celda' }), start.showInput);
  const pTitle = text();
  pTitle.maxLength = 32;
  const pText = document.createElement('textarea');
  pText.rows = 5;
  pText.maxLength = 255;
  const inputPane = document.createElement('div');
  inputPane.className = 'us-fmt-pane';
  inputPane.append(showInput.el, field(tx(env, { en: 'Title:', pt: 'Título:', es: 'Título:' }), pTitle), field(tx(env, { en: 'Input message:', pt: 'Mensagem de entrada:', es: 'Mensaje de entrada:' }), pText));
  // Error Alert
  const showError = check(tx(env, { en: 'Show error alert after invalid data is entered', pt: 'Mostrar alerta de erro após a inserção de dados inválidos', es: 'Mostrar mensaje de error si se introducen datos no válidos' }), start.showError);
  const style = select(opt(DV_STYLES), start.errorStyle);
  const eTitle = text();
  eTitle.maxLength = 32;
  const eText = document.createElement('textarea');
  eText.rows = 5;
  eText.maxLength = 225;
  const errorPane = document.createElement('div');
  errorPane.className = 'us-fmt-pane';
  errorPane.append(showError.el, field(tx(env, { en: 'Style:', pt: 'Estilo:', es: 'Estilo:' }), style), field(tx(env, { en: 'Title:', pt: 'Título:', es: 'Título:' }), eTitle),
    field(tx(env, { en: 'Error message:', pt: 'Mensagem de erro:', es: 'Mensaje de error:' }), eText));
  const fill = (r: SheetValidation): void => {
    kind.value = r.kind; op.value = r.operator; s1.value = r.source1; s2.value = r.source2;
    ignoreBlank.input.checked = r.ignoreBlank; dropdown.input.checked = r.dropdown;
    showInput.input.checked = r.showInput; pTitle.value = r.promptTitle; pText.value = r.prompt;
    showError.input.checked = r.showError; style.value = r.errorStyle; eTitle.value = r.errorTitle; eText.value = r.error;
    sync();
  };
  fill(start);
  const tabs = dialogTabs([
    { id: 'settings', label: tx(env, { en: 'Settings', pt: 'Configurações', es: 'Configuración' }), body: settings },
    { id: 'input', label: tx(env, { en: 'Input Message', pt: 'Mensagem de Entrada', es: 'Mensaje de entrada' }), body: inputPane },
    { id: 'error', label: tx(env, { en: 'Error Alert', pt: 'Alerta de Erro', es: 'Mensaje de error' }), body: errorPane },
  ], 'settings');
  const h = openDialog({
    title: { en: 'Data validation', pt: 'Validação de dados', es: 'Validación de datos' }, body: tabs.el, layer: env.layer, lang: env.lang, width: 460,
    actions: [{ id: 'clear', label: { en: 'Clear All', pt: 'Limpar Tudo', es: 'Borrar todos' } }, ...OK_CANCEL],
    onAction: (id) => {
      if (id === 'clear') { fill({ ...DV_EMPTY }); tabs.select('settings'); return false; }
      if (id !== 'ok') return true;
      const k = kind.value as ValidationKind;
      const rule: SheetValidation = {
        kind: k, operator: op.value as SheetValidation['operator'], source1: f1.hidden ? '' : s1.value, source2: f2.hidden ? '' : s2.value,
        ignoreBlank: ignoreBlank.input.checked, dropdown: dropdown.input.checked, showInput: showInput.input.checked, promptTitle: pTitle.value,
        prompt: pText.value, showError: showError.input.checked, errorStyle: style.value as SheetValidation['errorStyle'], errorTitle: eTitle.value, error: eText.value,
      };
      const why = env.el.setValidation(rule);
      if (why === 'ok' || why === 'same') return true;
      const msg = validationRefused(env, why);
      if (msg) env.flash(msg);
      if (why === 'source1' || why === 'source2' || why === 'order' || why === 'listTooLong' || why === 'listComma') { tabs.select('settings'); (why === 'source2' ? s2 : s1).focus(); }
      return why === 'error' || why === 'noSheet';
    },
  });
  await h.result;
  env.after();
}

const PS_WHAT: [PasteWhat, Tx][] = [
  ['all', { en: 'All', pt: 'Tudo', es: 'Todo' }],
  ['allExceptBorders', { en: 'All except borders', pt: 'Tudo, exceto bordas', es: 'Todo excepto bordes' }],
  ['formulas', { en: 'Formulas', pt: 'Fórmulas', es: 'Fórmulas' }],
  ['columnWidths', { en: 'Column widths', pt: 'Larguras da coluna', es: 'Ancho de las columnas' }],
  ['values', { en: 'Values', pt: 'Valores', es: 'Valores' }],
  ['formulasAndNumberFormats', { en: 'Formulas and number formats', pt: 'Fórmulas e formatos de número', es: 'Fórmulas y formatos de números' }],
  ['formats', { en: 'Formats', pt: 'Formatos', es: 'Formatos' }],
  ['valuesAndNumberFormats', { en: 'Values and number formats', pt: 'Valores e formatos de número', es: 'Valores y formatos de números' }],
  ['validation', { en: 'Validation', pt: 'Validação', es: 'Validación' }],
];

const PS_OPS: [PasteOperation, Tx][] = [
  ['none', { en: 'None', pt: 'Nenhuma', es: 'Ninguna' }],
  ['add', { en: 'Add', pt: 'Adição', es: 'Sumar' }],
  ['subtract', { en: 'Subtract', pt: 'Subtração', es: 'Restar' }],
  ['multiply', { en: 'Multiply', pt: 'Multiplicação', es: 'Multiplicar' }],
  ['divide', { en: 'Divide', pt: 'Divisão', es: 'Dividir' }],
];

const PS_REFUSED: Record<Exclude<PasteRefusal, 'error'>, Tx> = {
  noClip: { en: 'Copy cells first, then use Paste Special.', pt: 'Copie as células primeiro e depois use Colar Especial.', es: 'Copia primero las celdas y luego usa Pegado especial.' },
  cut: {
    en: 'Paste Special is not available after Cut. Use Copy instead.',
    pt: 'Colar Especial não está disponível depois de Recortar. Use Copiar.',
    es: 'Pegado especial no está disponible después de Cortar. Usa Copiar.',
  },
  size: {
    en: "The copy area and paste area aren't the same size. Select one cell or a range of the same size.",
    pt: 'A área de cópia e a área de colagem não têm o mesmo tamanho. Selecione uma célula ou um intervalo do mesmo tamanho.',
    es: 'El área de copia y el área de pegado no tienen el mismo tamaño. Selecciona una celda o un rango del mismo tamaño.',
  },
  edge: { en: "The paste goes past the edge of the sheet.", pt: 'A colagem passa do limite da planilha.', es: 'El pegado sobrepasa el límite de la hoja.' },
  locked: {
    en: 'The copied or pasted cells have a data validation this editor cannot change.',
    pt: 'As células copiadas ou coladas têm uma validação de dados que este editor não altera.',
    es: 'Las celdas copiadas o pegadas tienen una validación de datos que este editor no modifica.',
  },
};

/** The message of a Paste Special or Format Painter refusal (null for `error`, already reported). */
export function pasteRefused(env: DialogEnv, why: string): string | null {
  return why in PS_REFUSED ? tx(env, PS_REFUSED[why as Exclude<PasteRefusal, 'error'>]) : null;
}

/**
 * Paste Special (Home › Paste), as Excel's: Paste (what), Operation, Skip blanks, Transpose and Paste Link. Works on the last Copy
 * made here; a refusal keeps the dialog open.
 */
export async function pasteSpecialDialog(env: DialogEnv): Promise<void> {
  const clip = env.el.getClipState();
  if (!clip.has || clip.cut) { env.flash(tx(env, PS_REFUSED[clip.cut ? 'cut' : 'noClip'])); return; }
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  const group = <T extends string>(title: Tx, items: [T, Tx][], first: T): { box: HTMLElement; value(): T; inputs: Map<T, HTMLInputElement> } => {
    const head = document.createElement('div');
    head.className = 'us-bd-head';
    head.textContent = tx(env, title);
    const grid = document.createElement('div');
    grid.className = 'us-ps-grid';
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', tx(env, title));
    const name = `us-ps-${Math.random().toString(36).slice(2)}`;
    const inputs = new Map<T, HTMLInputElement>();
    for (const [v, l] of items) {
      const row = document.createElement('label');
      row.className = 'us-check';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = name;
      input.value = v;
      input.checked = v === first;
      inputs.set(v, input);
      row.append(input, document.createTextNode(` ${tx(env, l)}`));
      grid.appendChild(row);
    }
    const box = document.createElement('div');
    box.append(head, grid);
    return { box, inputs, value: () => ([...inputs].find(([, i]) => i.checked)?.[0] ?? first) };
  };
  const what = group({ en: 'Paste', pt: 'Colar', es: 'Pegar' }, PS_WHAT, 'all');
  const op = group({ en: 'Operation', pt: 'Operação', es: 'Operación' }, PS_OPS, 'none');
  const checks = document.createElement('div');
  checks.className = 'us-fmt-checks';
  const skip = check(tx(env, { en: 'Skip blanks', pt: 'Ignorar em branco', es: 'Saltar blancos' }));
  const transpose = check(tx(env, { en: 'Transpose', pt: 'Transpor', es: 'Transponer' }));
  checks.append(skip.el, transpose.el);
  // as Excel: formats, validation and column widths take no operation; column widths no skip blanks
  const sync = (): void => {
    const w = what.value();
    const noOp = w === 'formats' || w === 'validation' || w === 'columnWidths';
    for (const i of op.inputs.values()) i.disabled = noOp;
    if (noOp) op.inputs.get('none')!.checked = true;
    skip.input.disabled = w === 'columnWidths';
    transpose.input.disabled = w === 'columnWidths';
  };
  for (const i of what.inputs.values()) i.addEventListener('change', sync);
  body.append(what.box, op.box, checks);
  sync();
  const report = (why: string): boolean => {
    if (why === 'ok' || why === 'same') return true;
    const msg = pasteRefused(env, why);
    if (msg) env.flash(msg);
    return why === 'error' || why === 'noClip' || why === 'cut';
  };
  const h = openDialog({
    title: { en: 'Paste Special', pt: 'Colar Especial', es: 'Pegado especial' }, body, layer: env.layer, lang: env.lang, width: 460,
    actions: [{ id: 'link', label: { en: 'Paste Link', pt: 'Colar Vínculo', es: 'Pegar vínculos' } }, ...OK_CANCEL],
    onAction: (id) => {
      if (id === 'link') return report(env.el.pasteLink());
      if (id !== 'ok') return true;
      const w = what.value();
      return report(env.el.pasteSpecial({
        what: w, operation: op.value(), skipBlanks: !skip.input.disabled && skip.input.checked, transpose: !transpose.input.disabled && transpose.input.checked,
      }));
    },
  });
  await h.result;
  env.after();
}

/** The paper a sheet without `<pageSetup>` shows: A4, the paper print and the PDF use for it. */
const DEFAULT_PAPER = 9;

/** The margins a sheet without `<pageMargins>` shows (inches): the ones print and the PDF use for it. */
const DEFAULT_MARGINS: [number, number, number, number, number, number] = [1.3 / 2.54, 1.3 / 2.54, 2 / 2.54, 2 / 2.54, 0.8 / 2.54, 0.8 / 2.54];

const PG_REFUSED: Record<Exclude<PageSetupRefusal, 'error'>, Tx> = {
  noSheet: { en: '⚠ Page setup works on worksheets only', pt: '⚠ A configuração de página só funciona em planilhas', es: '⚠ La configuración de página solo funciona en hojas de cálculo' },
  scale: { en: '⚠ Enter a scale between 10 and 400', pt: '⚠ Digite uma escala entre 10 e 400', es: '⚠ Escribe una escala entre 10 y 400' },
  fit: { en: '⚠ Enter a number of pages between 1 and 32767', pt: '⚠ Digite um número de páginas entre 1 e 32767', es: '⚠ Escribe un número de páginas entre 1 y 32767' },
  firstPage: { en: '⚠ Enter a first page number between 0 and 32767, or Auto', pt: '⚠ Digite um número de primeira página entre 0 e 32767, ou Automático', es: '⚠ Escribe un primer número de página entre 0 y 32767, o Automático' },
  margins: { en: '⚠ Margins must be zero or more', pt: '⚠ As margens devem ser zero ou mais', es: '⚠ Los márgenes deben ser cero o más' },
  tooLong: {
    en: '⚠ A header or footer can have up to 255 characters',
    pt: '⚠ Um cabeçalho ou rodapé pode ter até 255 caracteres',
    es: '⚠ Un encabezado o pie de página puede tener hasta 255 caracteres',
  },
  area: { en: '⚠ Type a print area of this sheet, like A1:D20', pt: '⚠ Digite uma área de impressão desta planilha, como A1:D20', es: '⚠ Escribe un área de impresión de esta hoja, como A1:D20' },
  titleRows: { en: '⚠ Type the rows to repeat, like $1:$2', pt: '⚠ Digite as linhas a repetir, como $1:$2', es: '⚠ Escribe las filas que se repiten, como $1:$2' },
  titleCols: { en: '⚠ Type the columns to repeat, like $A:$B', pt: '⚠ Digite as colunas a repetir, como $A:$B', es: '⚠ Escribe las columnas que se repiten, como $A:$B' },
};

/** The message of a Page Setup refusal (null for `error`, already reported). */
export function pageSetupRefused(env: DialogEnv, why: string): string | null {
  return why in PG_REFUSED ? tx(env, PG_REFUSED[why as Exclude<PageSetupRefusal, 'error'>]) : null;
}

/** The tabs of Page Setup. */
export type PageSetupTab = 'page' | 'margins' | 'headerFooter' | 'sheet';

/**
 * Page Setup (Page Layout › Page Setup), as Excel's: Page (orientation, scaling, paper, first page number), Margins (in cm, or inches
 * in English, and Center on page), Header/Footer (the left, center and right sections of each, with Excel's codes) and Sheet (print
 * area, print titles, print options, page order). A refusal keeps the dialog open on its tab.
 */
export async function pageSetupDialog(env: DialogEnv, tab: PageSetupTab = 'page'): Promise<void> {
  const start = env.el.getPageSetup();
  if (!start) { env.flash(tx(env, PG_REFUSED.noSheet)); return; }
  const text = (v: string): HTMLInputElement => { const i = document.createElement('input'); i.type = 'text'; i.value = v; return i; };
  const pane = (): HTMLDivElement => { const d = document.createElement('div'); d.className = 'us-fmt-pane'; return d; };
  const head = (l: Tx): HTMLDivElement => { const d = document.createElement('div'); d.className = 'us-bd-head'; d.textContent = tx(env, l); return d; };
  const row = (...kids: HTMLElement[]): HTMLDivElement => { const d = document.createElement('div'); d.className = 'us-fmt-checks'; d.append(...kids); return d; };
  const radio = (name: string, l: Tx, on: boolean): { el: HTMLLabelElement; input: HTMLInputElement } => {
    const el = document.createElement('label');
    el.className = 'us-check';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.checked = on;
    el.append(input, document.createTextNode(` ${tx(env, l)}`));
    return { el, input };
  };
  const group = `us-pg-${Math.random().toString(36).slice(2)}`;
  const dec = (n: number): string => String(Math.round(n * 100) / 100).replace('.', uiDecimal(env.lang));

  // Page
  const portrait = radio(`${group}-o`, { en: 'Portrait', pt: 'Retrato', es: 'Vertical' }, !start.landscape);
  const landscape = radio(`${group}-o`, { en: 'Landscape', pt: 'Paisagem', es: 'Horizontal' }, start.landscape);
  const adjust = radio(`${group}-s`, { en: 'Adjust to (% normal size):', pt: 'Ajustar para (% do tamanho normal):', es: 'Ajustar al (% del tamaño normal):' }, !start.fit);
  const scale = text(String(start.scale));
  const fitTo = radio(`${group}-s`, { en: 'Fit to (pages wide by tall, blank = automatic):', pt: 'Ajustar para (páginas de largura por altura, vazio = automático):', es: 'Ajustar a (páginas de ancho por alto, vacío = automático):' }, !!start.fit);
  const auto = (n: number | undefined): string => (n === undefined ? '1' : n === 0 ? '' : String(n));
  const wide = text(auto(start.fit?.[0]));
  const tall = text(auto(start.fit?.[1]));
  for (const i of [scale, wide, tall]) i.size = 5;
  const paper = select(PAPER_SIZES.map(([v, l]) => [String(v), tx(env, l)]), String(start.paper ?? DEFAULT_PAPER));
  if (start.paper !== null && !PAPER_SIZES.some(([v]) => v === start.paper)) {
    const o = document.createElement('option');
    o.value = String(start.paper);
    o.textContent = tx(env, { en: `Paper ${start.paper}`, pt: `Papel ${start.paper}`, es: `Papel ${start.paper}` });
    paper.appendChild(o);
    paper.value = String(start.paper);
  }
  const AUTO = tx(env, { en: 'Auto', pt: 'Automático', es: 'Automático' });
  const first = text(start.firstPage === null ? AUTO : String(start.firstPage));
  const pagePane = pane();
  pagePane.append(head({ en: 'Orientation', pt: 'Orientação', es: 'Orientación' }), row(portrait.el, landscape.el),
    head({ en: 'Scaling', pt: 'Dimensionar', es: 'Escala' }), row(adjust.el, scale), row(fitTo.el, wide, tall),
    field(tx(env, { en: 'Paper size:', pt: 'Tamanho do papel:', es: 'Tamaño del papel:' }), paper),
    field(tx(env, { en: 'First page number:', pt: 'Número da primeira página:', es: 'Primer número de página:' }), first));

  // Margins (cm, or inches in English)
  const inches = uiDecimal(env.lang) === '.';
  const unit = inches ? 1 : 2.54;
  const shownMargins = start.margins ?? DEFAULT_MARGINS;
  const MARGINS: Tx[] = [
    { en: 'Left:', pt: 'Esquerda:', es: 'Izquierdo:' }, { en: 'Right:', pt: 'Direita:', es: 'Derecho:' }, { en: 'Top:', pt: 'Superior:', es: 'Superior:' },
    { en: 'Bottom:', pt: 'Inferior:', es: 'Inferior:' }, { en: 'Header:', pt: 'Cabeçalho:', es: 'Encabezado:' }, { en: 'Footer:', pt: 'Rodapé:', es: 'Pie de página:' },
  ];
  const marginText = shownMargins.map((m) => dec(m * unit));
  const marginInputs = marginText.map((v) => { const i = text(v); i.size = 6; return i; });
  const centerH = check(tx(env, { en: 'Horizontally', pt: 'Horizontalmente', es: 'Horizontalmente' }), start.centerH);
  const centerV = check(tx(env, { en: 'Vertically', pt: 'Verticalmente', es: 'Verticalmente' }), start.centerV);
  const marginsPane = pane();
  const grid = document.createElement('div');
  grid.className = 'us-ps-grid';
  grid.append(...marginInputs.map((i, k) => field(tx(env, MARGINS[k]!), i)));
  marginsPane.append(head(inches ? { en: 'Margins (inches)', pt: 'Margens (polegadas)', es: 'Márgenes (pulgadas)' } : { en: 'Margins (cm)', pt: 'Margens (cm)', es: 'Márgenes (cm)' }), grid,
    head({ en: 'Center on page', pt: 'Centralizar na página', es: 'Centrar en la página' }), row(centerH.el, centerV.el));

  // Header/Footer
  const SECTIONS: Tx[] = [{ en: 'Left section:', pt: 'Seção esquerda:', es: 'Sección izquierda:' }, { en: 'Center section:', pt: 'Seção central:', es: 'Sección central:' }, { en: 'Right section:', pt: 'Seção direita:', es: 'Sección derecha:' }];
  const header = start.header.map((v) => text(v));
  const footer = start.footer.map((v) => text(v));
  const scaleDoc = check(tx(env, { en: 'Scale with document', pt: 'Dimensionar com o documento', es: 'Ajustar a escala del documento' }), start.scaleWithDoc);
  const alignMargins = check(tx(env, { en: 'Align with page margins', pt: 'Alinhar com as margens da página', es: 'Alinear con márgenes de página' }), start.alignWithMargins);
  const codes = document.createElement('div');
  codes.className = 'us-bd-note';
  codes.style.maxWidth = 'none';
  codes.textContent = tx(env, {
    en: 'Codes: &P page, &N pages, &D date, &T time, &F file, &A sheet, && an ampersand.',
    pt: 'Códigos: &P página, &N páginas, &D data, &T hora, &F arquivo, &A planilha, && um "e" comercial.',
    es: 'Códigos: &P página, &N páginas, &D fecha, &T hora, &F archivo, &A hoja, && una "y" comercial.',
  });
  const hfPane = pane();
  const hfGrid = (inputs: HTMLInputElement[]): HTMLDivElement => { const g = document.createElement('div'); g.className = 'us-fmt-checks'; g.append(...inputs.map((i, k) => field(tx(env, SECTIONS[k]!), i))); return g; };
  hfPane.append(head({ en: 'Header', pt: 'Cabeçalho', es: 'Encabezado' }), hfGrid(header), head({ en: 'Footer', pt: 'Rodapé', es: 'Pie de página' }), hfGrid(footer), codes, row(scaleDoc.el, alignMargins.el));

  // Sheet
  const area = text(start.printArea);
  const rows = text(start.titleRows);
  const cols = text(start.titleCols);
  const gridlines = check(tx(env, { en: 'Gridlines', pt: 'Linhas de grade', es: 'Líneas de división' }), start.gridlines);
  const bw = check(tx(env, { en: 'Black and white', pt: 'Preto e branco', es: 'Blanco y negro' }), start.blackAndWhite);
  const draft = check(tx(env, { en: 'Draft quality', pt: 'Qualidade de rascunho', es: 'Calidad de borrador' }), start.draft);
  const headings = check(tx(env, { en: 'Row and column headings', pt: 'Títulos de linha e coluna', es: 'Encabezados de filas y columnas' }), start.headings);
  const down = radio(`${group}-p`, { en: 'Down, then over', pt: 'Abaixo e depois acima', es: 'Hacia abajo, luego hacia la derecha' }, !start.overThenDown);
  const over = radio(`${group}-p`, { en: 'Over, then down', pt: 'Acima e depois abaixo', es: 'Hacia la derecha, luego hacia abajo' }, start.overThenDown);
  const sheetPane = pane();
  const printGrid = document.createElement('div');
  printGrid.className = 'us-ps-grid';
  printGrid.append(gridlines.el, headings.el, bw.el, draft.el);
  sheetPane.append(field(tx(env, { en: 'Print area:', pt: 'Área de impressão:', es: 'Área de impresión:' }), area),
    head({ en: 'Print titles', pt: 'Imprimir títulos', es: 'Imprimir títulos' }),
    field(tx(env, { en: 'Rows to repeat at top:', pt: 'Linhas a repetir na parte superior:', es: 'Repetir filas en extremo superior:' }), rows),
    field(tx(env, { en: 'Columns to repeat at left:', pt: 'Colunas a repetir à esquerda:', es: 'Repetir columnas a la izquierda:' }), cols),
    head({ en: 'Print', pt: 'Imprimir', es: 'Imprimir' }), printGrid, head({ en: 'Page order', pt: 'Ordem da página', es: 'Orden de las páginas' }), row(down.el, over.el));

  const tabs = dialogTabs([
    { id: 'page', label: tx(env, { en: 'Page', pt: 'Página', es: 'Página' }), body: pagePane },
    { id: 'margins', label: tx(env, { en: 'Margins', pt: 'Margens', es: 'Márgenes' }), body: marginsPane },
    { id: 'headerFooter', label: tx(env, { en: 'Header/Footer', pt: 'Cabeçalho/Rodapé', es: 'Encabezado y pie de página' }), body: hfPane },
    { id: 'sheet', label: tx(env, { en: 'Sheet', pt: 'Planilha', es: 'Hoja' }), body: sheetPane },
  ], tab);
  const whole = (s: string): number => (/^\s*\d+\s*$/.test(s) ? parseInt(s, 10) : NaN);
  const flash = (why: PageSetupRefusal, t: PageSetupTab, focus?: HTMLInputElement): false => {
    env.flash(tx(env, PG_REFUSED[why as Exclude<PageSetupRefusal, 'error'>]));
    tabs.select(t);
    focus?.focus();
    return false;
  };
  const h = openDialog({
    title: { en: 'Page Setup', pt: 'Configurar Página', es: 'Configurar página' }, body: tabs.el, layer: env.layer, lang: env.lang, width: 520,
    actions: OK_CANCEL,
    onAction: (id) => {
      if (id !== 'ok') return true;
      const sc = whole(scale.value);
      if (adjust.input.checked && !(sc >= 10 && sc <= 400)) return flash('scale', 'page', scale);
      const count = (i: HTMLInputElement): number => (i.value.trim() === '' ? 0 : whole(i.value));
      const fw = count(wide);
      const fh = count(tall);
      if (fitTo.input.checked && !(fw >= 0 && fw <= 32767 && fh >= 0 && fh <= 32767)) return flash('fit', 'page', wide);
      const fp = first.value.trim() === '' || first.value.trim() === AUTO ? null : whole(first.value);
      if (fp !== null && !(fp >= 0 && fp <= 32767)) return flash('firstPage', 'page', first);
      // a margin is sent only when typed: the shown text of a default stays the sheet's (or the locale's) value
      const typed = marginInputs.some((i, k) => i.value !== marginText[k]);
      let margins: SheetPageSetup['margins'] = start.margins;
      if (typed) {
        const m = marginInputs.map((i, k) => (i.value === marginText[k] ? shownMargins[k]! : num(i.value) / unit));
        if (m.some((v) => !(v >= 0))) return flash('margins', 'margins', marginInputs.find((i, k) => !(m[k]! >= 0)));
        margins = m as [number, number, number, number, number, number];
      }
      const next: SheetPageSetup = {
        // a sheet that names no paper keeps naming none unless another one is picked
        paper: start.paper === null && paper.value === String(DEFAULT_PAPER) ? null : Number(paper.value), landscape: landscape.input.checked, scale: adjust.input.checked ? sc : start.scale,
        fit: fitTo.input.checked ? [fw, fh] : null, firstPage: fp, overThenDown: over.input.checked, blackAndWhite: bw.input.checked,
        draft: draft.input.checked, margins, centerH: centerH.input.checked, centerV: centerV.input.checked, gridlines: gridlines.input.checked,
        headings: headings.input.checked, header: header.map((i) => i.value) as [string, string, string], footer: footer.map((i) => i.value) as [string, string, string],
        scaleWithDoc: scaleDoc.input.checked, alignWithMargins: alignMargins.input.checked, printArea: area.value, titleRows: rows.value, titleCols: cols.value,
      };
      const why = env.el.setPageSetup(next);
      if (why === 'ok' || why === 'same') return true;
      if (why === 'error' || why === 'noSheet') { const m = pageSetupRefused(env, why); if (m) env.flash(m); return true; }
      const where: Record<string, [PageSetupTab, HTMLInputElement | undefined]> = {
        scale: ['page', scale], fit: ['page', wide], firstPage: ['page', first], margins: ['margins', marginInputs[0]], tooLong: ['headerFooter', header[0]],
        area: ['sheet', area], titleRows: ['sheet', rows], titleCols: ['sheet', cols],
      };
      const [t, f] = where[why] ?? ['page', undefined];
      return flash(why, t, f);
    },
  });
  await h.result;
  env.after();
}

const NM_REFUSED: Record<Exclude<NameRefusal, 'error'>, Tx> = {
  noBook: { en: '⚠ Pick a scope that still exists', pt: '⚠ Escolha um escopo que ainda exista', es: '⚠ Elige un ámbito que todavía exista' },
  name: {
    en: '⚠ The name must start with a letter, _ or \\, have no spaces and not look like a cell reference',
    pt: '⚠ O nome deve começar com uma letra, _ ou \\, não ter espaços nem parecer uma referência de célula',
    es: '⚠ El nombre debe empezar con una letra, _ o \\, no tener espacios ni parecerse a una referencia de celda',
  },
  taken: { en: '⚠ That name already exists. Enter a unique name.', pt: '⚠ Esse nome já existe. Digite um nome exclusivo.', es: '⚠ Ese nombre ya existe. Escribe un nombre único.' },
  formula: { en: '⚠ There is a problem with Refers to: check the formula', pt: '⚠ Há um problema em Refere-se a: confira a fórmula', es: '⚠ Hay un problema en Hace referencia a: revisa la fórmula' },
  missing: { en: '⚠ That name no longer exists', pt: '⚠ Esse nome não existe mais', es: '⚠ Ese nombre ya no existe' },
};

/** The message of a name refusal (null for `error`, already reported). */
export function nameRefused(env: DialogEnv, why: string): string | null {
  return why in NM_REFUSED ? tx(env, NM_REFUSED[why as Exclude<NameRefusal, 'error'>]) : null;
}

const WORKBOOK: Tx = { en: 'Workbook', pt: 'Pasta de trabalho', es: 'Libro' };

/** The selection as Excel's New Name fills Refers to: absolute, with the sheet (`=Plan1!$A$1:$B$4`, `=Plan1!$A:$A`). */
function selectionRefersTo(env: DialogEnv): string {
  const s = env.el.getSelection();
  const sheet = env.el.getSheetNames()[s.sheet] ?? '';
  const q = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(sheet) && !/^[A-Za-z]{1,3}\d+$/.test(sheet) ? sheet : `'${sheet.replace(/'/g, "''")}'`;
  const col = (c: number): string => `$${rowColToRef(c, 1).replace(/\d+$/, '')}`;
  let ref: string;
  if (s.r1 === 1 && s.r2 >= 1048576) ref = `${col(s.c1)}:${col(s.c2)}`;
  else if (s.c1 === 1 && s.c2 >= 16384) ref = `$${s.r1}:$${s.r2}`;
  else {
    const a = `${col(s.c1)}$${s.r1}`;
    ref = s.c1 === s.c2 && s.r1 === s.r2 ? a : `${a}:${col(s.c2)}$${s.r2}`;
  }
  return `=${q}!${ref}`;
}

/**
 * New Name (Formulas › Define Name) and Edit Name: Name, Scope (the workbook or a sheet; fixed when editing, as in Excel) and Refers to,
 * which a new name fills with the selection. A refusal keeps the dialog open. Answers the name and scope it left, or null when
 * cancelled.
 */
export async function defineNameDialog(env: DialogEnv, old?: SheetDefinedName): Promise<{ name: string; scope: number | null } | null> {
  const sheets = env.el.getSheetNames();
  const name = document.createElement('input');
  name.type = 'text';
  name.value = old?.name ?? '';
  const scopes: [string, string][] = [['', tx(env, WORKBOOK)], ...sheets.map((n, i): [string, string] => [String(i), n])];
  const scope = select(scopes, old?.scope == null ? '' : String(old.scope));
  scope.disabled = !!old;
  const refers = document.createElement('input');
  refers.type = 'text';
  refers.value = old?.refersTo ?? selectionRefersTo(env);
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  body.append(
    field(tx(env, { en: 'Name:', pt: 'Nome:', es: 'Nombre:' }), name),
    field(tx(env, { en: 'Scope:', pt: 'Escopo:', es: 'Ámbito:' }), scope),
    field(tx(env, { en: 'Refers to:', pt: 'Refere-se a:', es: 'Hace referencia a:' }), refers),
  );
  let done: { name: string; scope: number | null } | null = null;
  const h = openDialog({
    title: old ? { en: 'Edit Name', pt: 'Editar Nome', es: 'Editar nombre' } : { en: 'New Name', pt: 'Novo Nome', es: 'Nombre nuevo' },
    body, layer: env.layer, lang: env.lang, width: 420, actions: OK_CANCEL,
    onAction: (id) => {
      if (id !== 'ok') return true;
      const sc = scope.value === '' ? null : Number(scope.value);
      const why = env.el.setDefinedName(name.value.trim(), sc, refers.value, old ? { name: old.name, scope: old.scope } : undefined);
      if (why === 'ok' || why === 'same') { done = { name: name.value.trim(), scope: old ? old.scope : sc }; return true; }
      const m = nameRefused(env, why);
      if (m) env.flash(m);
      if (why === 'error' || why === 'missing') return true;
      (why === 'formula' ? refers : why === 'noBook' ? scope : name).focus();
      return false;
    },
  });
  queueMicrotask(() => name.focus());
  await h.result;
  return done;
}

/**
 * Name Manager (Formulas › Name Manager): the names with what they refer to and their scope; New, Edit and Delete (several at once,
 * after a confirmation, as in Excel).
 */
export async function nameManagerDialog(env: DialogEnv): Promise<void> {
  const sheets = env.el.getSheetNames();
  const list = document.createElement('select');
  list.multiple = true;
  list.size = 10;
  list.className = 'us-sheet-list';
  list.style.width = '100%';
  let names: SheetDefinedName[] = [];
  const fill = (keep?: { name: string; scope: number | null } | null): void => {
    names = env.el.getDefinedNames();
    list.textContent = '';
    names.forEach((n, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      const where = n.scope === null ? tx(env, WORKBOOK) : (sheets[n.scope] ?? '');
      o.textContent = `${n.name}    ${n.refersTo}    (${where})`;
      list.appendChild(o);
    });
    const at = keep ? names.findIndex((n) => n.scope === keep.scope && n.name.toLowerCase() === keep.name.toLowerCase()) : -1;
    if (at >= 0) list.options[at]!.selected = true;
    empty.hidden = names.length > 0;
  };
  const empty = document.createElement('div');
  empty.textContent = tx(env, { en: 'This workbook has no names yet.', pt: 'Esta pasta de trabalho ainda não tem nomes.', es: 'Este libro todavía no tiene nombres.' });
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  body.append(list, empty);
  fill();
  const picked = (): SheetDefinedName[] => [...list.selectedOptions].map((o) => names[Number(o.value)]!).filter(Boolean);
  let busy = false;
  const run = async (id: string): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      if (id === 'new') {
        fill(await defineNameDialog(env));
      } else if (id === 'edit') {
        const n = picked()[0];
        if (!n) return;
        fill((await defineNameDialog(env, n)) ?? n);
      } else if (id === 'delete') {
        const sel = picked();
        if (!sel.length) return;
        const r = await openDialog({
          title: { en: 'Name Manager', pt: 'Gerenciador de Nomes', es: 'Administrador de nombres' }, icon: 'warning', layer: env.layer, lang: env.lang,
          body: sel.length === 1
            ? tx(env, { en: `Are you sure you want to delete the name ${sel[0]!.name}?`, pt: `Tem certeza de que deseja excluir o nome ${sel[0]!.name}?`, es: `¿Seguro que quieres eliminar el nombre ${sel[0]!.name}?` })
            : tx(env, { en: `Are you sure you want to delete the ${sel.length} names?`, pt: `Tem certeza de que deseja excluir os ${sel.length} nomes?`, es: `¿Seguro que quieres eliminar los ${sel.length} nombres?` }),
          actions: OK_CANCEL,
        }).result;
        if (r !== 'ok') return;
        const why = env.el.deleteDefinedNames(sel.map((n) => ({ name: n.name, scope: n.scope })));
        if (why !== 'ok' && why !== 'same') { const m = nameRefused(env, why); if (m) env.flash(m); }
        fill();
      }
    } finally {
      busy = false;
    }
  };
  const h = openDialog({
    title: { en: 'Name Manager', pt: 'Gerenciador de Nomes', es: 'Administrador de nombres' }, body, layer: env.layer, lang: env.lang, width: 560,
    actions: [
      { id: 'new', label: { en: 'New…', pt: 'Novo…', es: 'Nuevo…' } },
      { id: 'edit', label: { en: 'Edit…', pt: 'Editar…', es: 'Editar…' } },
      { id: 'delete', label: { en: 'Delete', pt: 'Excluir', es: 'Eliminar' } },
      { id: 'close', label: { en: 'Close', pt: 'Fechar', es: 'Cerrar' }, primary: true },
    ],
    onAction: (id) => {
      if (id === 'close') return true;
      void run(id);
      return false;
    },
  });
  list.addEventListener('dblclick', () => void run('edit'));
  await h.result;
  env.after();
}

const LINK_REFUSED: Record<Exclude<HyperlinkRefusal, 'error'>, Tx> = {
  noSheet: { en: '⚠ Open a worksheet first', pt: '⚠ Abra uma planilha primeiro', es: '⚠ Abre una hoja primero' },
  address: { en: '⚠ Type an address of up to 2,079 characters', pt: '⚠ Digite um endereço de até 2.079 caracteres', es: '⚠ Escribe una dirección de hasta 2079 caracteres' },
  location: { en: "⚠ Reference isn't valid", pt: '⚠ A referência não é válida', es: '⚠ La referencia no es válida' },
  partial: {
    en: '⚠ The selection cuts across a link: select all of its cells or none',
    pt: '⚠ A seleção corta um link: selecione todas as células dele ou nenhuma',
    es: '⚠ La selección corta un vínculo: selecciona todas sus celdas o ninguna',
  },
  large: { en: '⚠ The selection is too large for a link', pt: '⚠ A seleção é grande demais para um link', es: '⚠ La selección es demasiado grande para un vínculo' },
};

/** The message of a link refusal (null for `error`, already reported). */
export function linkRefused(env: DialogEnv, why: string): string | null {
  return why in LINK_REFUSED ? tx(env, LINK_REFUSED[why as Exclude<HyperlinkRefusal, 'error'>]) : null;
}

/** A sheet name as a reference writes it: quoted when it is not a plain name (`'Q1 2026'!A1`). */
function sheetPart(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

/** A place in the workbook split as the dialog shows it: the sheet (or the defined name) and the cell. */
function splitPlace(loc: string, sheets: string[]): { sheet: string | null; name: string | null; cell: string } {
  const bang = loc.lastIndexOf('!');
  if (bang >= 0) {
    let sh = loc.slice(0, bang);
    if (sh.startsWith("'") && sh.endsWith("'") && sh.length >= 2) sh = sh.slice(1, -1).replace(/''/g, "'");
    const at = sheets.find((n) => n.toLowerCase() === sh.toLowerCase()) ?? null;
    return { sheet: at, name: null, cell: loc.slice(bang + 1) };
  }
  return /^\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/.test(loc) ? { sheet: null, name: null, cell: loc } : { sheet: null, name: loc, cell: '' };
}

/** `mailto:` split into the address, the subject and the rest of the query (cc, body…), which the dialog does not show
 * and keeps. */
function splitMail(target: string): { to: string; subject: string; rest: string[] } {
  const body = target.slice('mailto:'.length);
  const q = body.indexOf('?');
  const dec = (v: string): string => { try { return decodeURIComponent(v); } catch { return v; } };
  const to = dec(q < 0 ? body : body.slice(0, q));
  const params = q < 0 ? [] : body.slice(q + 1).split('&').filter(Boolean);
  const sub = params.find((p) => /^subject=/i.test(p));
  return { to, subject: sub ? dec(sub.slice('subject='.length).replace(/\+/g, ' ')) : '', rest: params.filter((p) => p !== sub) };
}

/** An address as Insert Link takes it: a web address typed without a scheme (`www.example.com`) gets `http://`, as in
 * Excel; a scheme, a path or a place inside a file is kept. */
function webAddress(v: string): string {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(v) || /^[\\/.#~]/.test(v)) return v;
  return /^[^\s/\\]+\.[^\s/\\]+/.test(v) ? `http://${v}` : v;
}

/**
 * Insert Link (Ctrl+K) and Edit Hyperlink: Link to an existing file or web page (the address), a place in this document (a sheet and
 * a cell, or a defined name) or an e-mail address (with a subject, as `mailto:`); Text to display (only for one cell that is no
 * formula); ScreenTip. Edit Hyperlink adds Remove Link. A refused address or place keeps the dialog open; a refusal over
 * the selection (it cuts a link, or is too large) closes it, since the selection has to change first.
 */
export async function hyperlinkDialog(env: DialogEnv): Promise<void> {
  const st = env.el.getHyperlinkState();
  const sheets = env.el.getSheetNames();
  const input = (value: string): HTMLInputElement => {
    const i = document.createElement('input');
    i.type = 'text';
    i.value = value;
    return i;
  };
  const isMail = !!st.target && /^mailto:/i.test(st.target);
  const mail = isMail ? splitMail(st.target!) : { to: '', subject: '', rest: [] as string[] };
  const place = st.location ? splitPlace(st.location, sheets) : { sheet: null, name: null, cell: '' };

  // Existing File or Web Page
  const address = input(st.target && !isMail ? st.target : '');
  const webPane = document.createElement('div');
  webPane.className = 'us-fmt-pane';
  webPane.append(field(tx(env, { en: 'Address:', pt: 'Endereço:', es: 'Dirección:' }), address));

  // Place in This Document: the cell reference, then the sheets and the defined names
  const cell = input(place.cell || 'A1');
  const where = document.createElement('select');
  where.size = 8;
  where.className = 'us-sheet-list';
  where.style.width = '100%';
  const group = (label: Tx, items: [string, string][]): void => {
    if (!items.length) return;
    const g = document.createElement('optgroup');
    g.label = tx(env, label);
    for (const [v, l] of items) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = l;
      g.appendChild(o);
    }
    where.appendChild(g);
  };
  group({ en: 'Cell Reference', pt: 'Referência de Célula', es: 'Referencia de celda' }, sheets.map((n, i): [string, string] => [`s:${i}`, n]));
  const names = env.el.getDefinedNames().filter((n) => n.scope === null || n.scope === env.el.activeSheet);
  group({ en: 'Defined Names', pt: 'Nomes Definidos', es: 'Nombres definidos' }, names.map((n): [string, string] => [`n:${n.name}`, n.name]));
  if (place.name) where.value = `n:${names.find((n) => n.name.toLowerCase() === place.name!.toLowerCase())?.name ?? place.name}`;
  else {
    const i = place.sheet === null ? env.el.activeSheet : sheets.indexOf(place.sheet);
    where.value = `s:${i < 0 ? env.el.activeSheet : i}`;
  }
  const syncCell = (): void => { cell.disabled = where.value.startsWith('n:'); };
  where.addEventListener('change', syncCell);
  syncCell();
  const placePane = document.createElement('div');
  placePane.className = 'us-fmt-pane';
  placePane.append(
    field(tx(env, { en: 'Type the cell reference:', pt: 'Digite a referência da célula:', es: 'Escribe la referencia de celda:' }), cell),
    field(tx(env, { en: 'Or select a place in this document:', pt: 'Ou selecione um local neste documento:', es: 'O selecciona un lugar de este documento:' }), where),
  );

  // E-mail Address
  const to = input(mail.to);
  const subject = input(mail.subject);
  const mailPane = document.createElement('div');
  mailPane.className = 'us-fmt-pane';
  mailPane.append(
    field(tx(env, { en: 'E-mail address:', pt: 'Endereço de email:', es: 'Dirección de correo electrónico:' }), to),
    field(tx(env, { en: 'Subject:', pt: 'Assunto:', es: 'Asunto:' }), subject),
  );

  // what the link already holds goes back unchanged unless its fields are edited (a place this list cannot show, a
  // file address typed elsewhere)
  const start = st.location ? 'place' : isMail ? 'mail' : 'web';
  const touched = new Set<string>();
  for (const [tab, els] of [['web', [address]], ['place', [cell, where]], ['mail', [to, subject]]] as const) {
    for (const e of els) { e.addEventListener('input', () => touched.add(tab)); e.addEventListener('change', () => touched.add(tab)); }
  }
  const tabs = dialogTabs([
    { id: 'web', label: tx(env, { en: 'Existing File or Web Page', pt: 'Arquivo ou Página da Web Existente', es: 'Archivo o página web existente' }), body: webPane },
    { id: 'place', label: tx(env, { en: 'Place in This Document', pt: 'Colocar neste Documento', es: 'Lugar de este documento' }), body: placePane },
    { id: 'mail', label: tx(env, { en: 'E-mail Address', pt: 'Endereço de Email', es: 'Dirección de correo electrónico' }), body: mailPane },
  ], start);

  // Text to display follows what is typed until it is edited (as in Excel), when the cell has no text yet
  const text = input(st.text ?? tx(env, { en: '<<Selection in Document>>', pt: '<<Seleção no Documento>>', es: '<<Selección en el documento>>' }));
  text.disabled = st.text === null;
  let follow = st.text === '';
  text.addEventListener('input', () => { follow = false; });
  const echo = (v: () => string) => (): void => { if (follow) text.value = v(); };
  address.addEventListener('input', echo(() => address.value));
  to.addEventListener('input', echo(() => (to.value ? `mailto:${to.value}` : '')));
  const tip = input(st.tooltip ?? '');
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  body.append(
    field(tx(env, { en: 'Text to display:', pt: 'Texto para exibição:', es: 'Texto:' }), text),
    tabs.el,
    field(tx(env, { en: 'ScreenTip:', pt: 'Dica de tela:', es: 'Info. en pantalla:' }), tip),
  );

  const target = (): { target?: string; location?: string; focus: HTMLInputElement | HTMLSelectElement } => {
    const t = tabs.current();
    if (st.has && t === start && !touched.has(t)) {
      return st.location ? { location: st.location, focus: cell } : { target: st.target ?? '', focus: t === 'mail' ? to : address };
    }
    if (t === 'place') {
      if (where.value.startsWith('n:')) return { location: where.value.slice(2), focus: where };
      const i = where.value.startsWith('s:') ? Number(where.value.slice(2)) : env.el.activeSheet;
      const sh = sheets[Number.isFinite(i) ? i : env.el.activeSheet] ?? '';
      const c = cell.value.trim();
      return { location: c ? `${sheetPart(sh)}!${c}` : '', focus: cell };
    }
    if (t === 'mail') {
      const a = to.value.trim().replace(/^mailto:/i, '');
      const sub = subject.value.trim();
      const query = [...(sub ? [`subject=${encodeURIComponent(sub)}`] : []), ...mail.rest].join('&');
      return { target: a ? `mailto:${a}${query ? `?${query}` : ''}` : '', focus: to };
    }
    return { target: webAddress(address.value.trim()), focus: address };
  };
  const actions = st.has
    ? [{ id: 'remove', label: { en: 'Remove Link', pt: 'Remover Link', es: 'Quitar vínculo' } }, ...OK_CANCEL]
    : OK_CANCEL;
  const h = openDialog({
    title: st.has ? { en: 'Edit Hyperlink', pt: 'Editar Hiperlink', es: 'Modificar hipervínculo' } : { en: 'Insert Hyperlink', pt: 'Inserir Hiperlink', es: 'Insertar hipervínculo' },
    body, layer: env.layer, lang: env.lang, width: 540, actions,
    onAction: (id) => {
      if (id === 'remove') {
        const why = env.el.clearHyperlinks();
        if (why !== 'ok' && why !== 'same') { const m = linkRefused(env, why); if (m) env.flash(m); }
        return true;
      }
      if (id !== 'ok') return true;
      const t = target();
      // the text goes along whenever it can be changed: the engine writes it only when the cell shows something else
      const changed = !text.disabled && text.value !== '';
      const why = env.el.setHyperlink({
        ...(t.target !== undefined ? { target: t.target } : {}),
        ...(t.location !== undefined ? { location: t.location } : {}),
        tooltip: tip.value,
        ...(changed ? { text: text.value } : {}),
      });
      if (why === 'ok' || why === 'same') return true;
      const m = linkRefused(env, why);
      if (m) env.flash(m);
      if (why !== 'address' && why !== 'location') return true;
      t.focus.focus();
      return false;
    },
  });
  queueMicrotask(() => (tabs.current() === 'place' ? cell : tabs.current() === 'mail' ? to : address).focus());
  await h.result;
  env.after();
}

/** Protect Sheet's boxes as Excel lists them ("Allow all users of this worksheet to:"). */
const PROTECT_LABELS: [ProtectBox, Tx][] = [
  ['selectLockedCells', { en: 'Select locked cells', pt: 'Selecionar células bloqueadas', es: 'Seleccionar celdas bloqueadas' }],
  ['selectUnlockedCells', { en: 'Select unlocked cells', pt: 'Selecionar células desbloqueadas', es: 'Seleccionar celdas desbloqueadas' }],
  ['formatCells', { en: 'Format cells', pt: 'Formatar células', es: 'Aplicar formato a celdas' }],
  ['formatColumns', { en: 'Format columns', pt: 'Formatar colunas', es: 'Aplicar formato a columnas' }],
  ['formatRows', { en: 'Format rows', pt: 'Formatar linhas', es: 'Aplicar formato a filas' }],
  ['insertColumns', { en: 'Insert columns', pt: 'Inserir colunas', es: 'Insertar columnas' }],
  ['insertRows', { en: 'Insert rows', pt: 'Inserir linhas', es: 'Insertar filas' }],
  ['insertHyperlinks', { en: 'Insert hyperlinks', pt: 'Inserir hiperlinks', es: 'Insertar hipervínculos' }],
  ['deleteColumns', { en: 'Delete columns', pt: 'Excluir colunas', es: 'Eliminar columnas' }],
  ['deleteRows', { en: 'Delete rows', pt: 'Excluir linhas', es: 'Eliminar filas' }],
  ['sort', { en: 'Sort', pt: 'Classificar', es: 'Ordenar' }],
  ['autoFilter', { en: 'Use AutoFilter', pt: 'Usar AutoFiltro', es: 'Usar Autofiltro' }],
  ['pivotTables', { en: 'Use PivotTable & PivotChart', pt: 'Usar Tabela Dinâmica e Gráfico Dinâmico', es: 'Usar tabla dinámica y gráfico dinámico' }],
  ['objects', { en: 'Edit objects', pt: 'Editar objetos', es: 'Modificar objetos' }],
  ['scenarios', { en: 'Edit scenarios', pt: 'Editar cenários', es: 'Modificar escenarios' }],
];

const PROTECT_REFUSED: Record<Exclude<ProtectRefusal, 'error'>, Tx> = {
  nosheet: { en: '⚠ Only a worksheet can be protected here', pt: '⚠ Só uma planilha pode ser protegida aqui', es: '⚠ Aquí solo se puede proteger una hoja de cálculo' },
  password: { en: '⚠ The password you supplied is not correct. Verify that the CAPS LOCK key is off and be sure to use the correct capitalization', pt: '⚠ A senha fornecida não está correta. Verifique se a tecla CAPS LOCK está desligada e use as letras maiúsculas e minúsculas corretas', es: '⚠ La contraseña que ha especificado no es correcta. Compruebe que la tecla BLOQ MAYÚS está desactivada y que usa las mayúsculas y minúsculas correctas' },
  unsupported: { en: '⚠ This file protects the sheet in a way this editor cannot check', pt: '⚠ Este arquivo protege a planilha de um jeito que este editor não consegue conferir', es: '⚠ Este archivo protege la hoja de una forma que este editor no puede comprobar' },
  protected: { en: '⚠ The sheet is protected', pt: '⚠ A planilha está protegida', es: '⚠ La hoja está protegida' },
  failed: { en: '⚠ Nothing was changed', pt: '⚠ Nada foi alterado', es: '⚠ No se cambió nada' },
};

/** The message of a refused protection (null: nothing to say). */
export function protectRefused(env: DialogEnv, why: string): string | null {
  return why in PROTECT_REFUSED ? tx(env, PROTECT_REFUSED[why as Exclude<ProtectRefusal, 'error'>]) : null;
}

/** A masked password box. */
function passwordInput(): HTMLInputElement {
  const i = document.createElement('input');
  i.type = 'password';
  i.autocomplete = 'off';
  return i;
}

/** Excel's Confirm Password: the password typed again (null: cancelled). */
async function confirmPassword(env: DialogEnv, note: Tx): Promise<string | null> {
  const pw = passwordInput();
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  const p = document.createElement('p');
  p.className = 'us-dialog-note';
  p.textContent = tx(env, note);
  body.append(field(tx(env, { en: 'Reenter password to proceed.', pt: 'Digite novamente a senha para continuar.', es: 'Vuelve a escribir la contraseña para continuar.' }), pw), p);
  const h = openDialog({ title: { en: 'Confirm Password', pt: 'Confirmar Senha', es: 'Confirmar contraseña' }, body, layer: env.layer, lang: env.lang, width: 400, actions: OK_CANCEL });
  queueMicrotask(() => pw.focus());
  return (await h.result) === 'ok' ? pw.value : null;
}

/**
 * Protect Sheet (Review › Protect): the password to unprotect it (optional; typed twice) and what every user may still do. Locked
 * cells (Format Cells › Protection) then refuse changes. The undo history is cleared, as in Excel.
 */
export async function protectSheetDialog(env: DialogEnv): Promise<void> {
  const st = env.el.getSheetProtection();
  if (st.on) return;
  const pw = passwordInput();
  const boxes = PROTECT_LABELS.map(([k, l]) => [k, check(tx(env, l), st.allow[k])] as const);
  const list = document.createElement('div');
  list.className = 'us-fn-list us-filter-list';
  for (const [, b] of boxes) list.append(b.el);
  const body = document.createElement('div');
  body.className = 'us-fmt-pane';
  const lead = document.createElement('p');
  lead.className = 'us-dialog-note';
  lead.textContent = tx(env, { en: 'Allow all users of this worksheet to:', pt: 'Permitir que todos os usuários desta planilha possam:', es: 'Permitir a los usuarios de esta hoja de cálculo:' });
  body.append(field(tx(env, { en: 'Password to unprotect sheet:', pt: 'Senha para desproteger a planilha:', es: 'Contraseña para desproteger la hoja:' }), pw), lead, list);
  const h = openDialog({ title: { en: 'Protect Sheet', pt: 'Proteger Planilha', es: 'Proteger hoja' }, body, layer: env.layer, lang: env.lang, width: 420, actions: OK_CANCEL });
  queueMicrotask(() => pw.focus());
  if ((await h.result) !== 'ok') return;
  const password = pw.value;
  if (password) {
    const again = await confirmPassword(env, {
      en: 'Caution: If you lose or forget the password, it cannot be recovered.',
      pt: 'Cuidado: se você perder ou esquecer a senha, não será possível recuperá-la.',
      es: 'Precaución: si pierdes u olvidas la contraseña, no se puede recuperar.',
    });
    if (again === null) return;
    if (again !== password) { env.flash(tx(env, { en: '⚠ Confirmation password is not identical', pt: '⚠ A senha de confirmação não é idêntica', es: '⚠ La contraseña de confirmación no es idéntica' })); return; }
  }
  const allow: Partial<Record<ProtectBox, boolean>> = {};
  for (const [k, b] of boxes) allow[k] = b.input.checked;
  const why = env.el.protectSheet(password, allow);
  if (why !== 'ok' && why !== 'same') { const m = protectRefused(env, why); if (m) env.flash(m); }
  env.after();
}

/** Unprotect Sheet: asks for the password when the sheet has one. */
export async function unprotectSheetDialog(env: DialogEnv): Promise<void> {
  const st = env.el.getSheetProtection();
  if (!st.on) return;
  let password = '';
  if (st.password) {
    const pw = passwordInput();
    const body = document.createElement('div');
    body.className = 'us-fmt-pane';
    body.append(field(tx(env, { en: 'Password:', pt: 'Senha:', es: 'Contraseña:' }), pw));
    const h = openDialog({ title: { en: 'Unprotect Sheet', pt: 'Desproteger Planilha', es: 'Desproteger hoja' }, body, layer: env.layer, lang: env.lang, width: 360, actions: OK_CANCEL });
    queueMicrotask(() => pw.focus());
    if ((await h.result) !== 'ok') return;
    password = pw.value;
  }
  const why = env.el.unprotectSheet(password);
  if (why !== 'ok' && why !== 'same') { const m = protectRefused(env, why); if (m) env.flash(m); }
  env.after();
}
