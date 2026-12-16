// Controles livres das barras do Sheet: título da pasta, botão Salvar, fonte,
// tamanho, formato de número, zoom e os menus de cor, bordas, mesclar, tema.
import { FontResolver } from '@universal-office/font-resolver';
import {
  OFFICE_COLORS, colorGrid, ripple, symbol, toggleMenu,
  type BarContext, type BarItem, type MenuEntry, type MenuItem,
} from '@universal-office/ui';
import type { UniversalSheetElement } from './universal-sheet.js';
import type { SheetApp } from './chrome-app.js';
import { FONT_SIZES, ZOOMS, type ChromeCtl } from './chrome-commands.js';
import { ACCENTS } from './chrome-theme.js';

export interface WidgetEnv {
  el: UniversalSheetElement;
  app: SheetApp;
  ctl: ChromeCtl;
  root: ShadowRoot;
  /** destaque/modo mudaram */
  applyTheme(): void;
}

/** Ícone (SVG) num span próprio + o texto num span: o botão sem depender de parser de HTML para os filhos. */
function iconSpan(name: string): HTMLSpanElement {
  const i = document.createElement('span');
  i.style.display = 'contents';
  i.innerHTML = symbol(name);
  return i;
}

/** Caixa de combinação (texto + ▾) montada por elementos. */
function comboParts(b: HTMLButtonElement): HTMLSpanElement {
  const text = document.createElement('span');
  text.className = 'uo-drop-text';
  const chev = document.createElement('span');
  chev.className = 'uo-chev';
  chev.innerHTML = symbol('arrow_drop_down');
  b.append(text, chev);
  return text;
}

function btn(cls: string, id: string, title: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.dataset['a'] = id;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('mousedown', (e) => e.preventDefault());
  ripple(b);
  return b;
}

const t = (ctx: BarContext, l: { en: string; pt: string; es: string }): string => ctx.registry.text(l);
const loaded = (env: WidgetEnv): boolean => env.el.getSheetNames().length > 0;

/** Título editável da pasta (nome sugerido ao salvar). */
export const titleWidget = (env: WidgetEnv): BarItem => ({
  id: 'title',
  widget: (ctx) => {
    const input = document.createElement('input');
    input.className = 'uo-title';
    input.dataset['a'] = 'title';
    input.spellcheck = false;
    input.title = env.app.ui!.L.docTitle;
    input.setAttribute('aria-label', input.title);
    input.addEventListener('change', () => { env.app.setTitle(input.value.trim()); ctx.after(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); ctx.after(); } });
    return {
      el: input,
      sync: () => {
        const v = env.app.title || env.app.ui!.L.untitled;
        if (env.root.activeElement !== input && input.value !== v) input.value = v;
      },
    };
  },
});

/** Botão "Salvar .xlsx" (destaque à direita). */
export const saveWidget = (env: WidgetEnv): BarItem => ({
  id: 'save',
  widget: (ctx) => {
    const b = btn('uo-pill uo-pill-primary', 'save', ctx.registry.tooltip('save'));
    const span = document.createElement('span');
    b.prepend(iconSpan('save'), span);
    b.addEventListener('click', () => { void ctx.registry.run('save'); });
    return {
      el: b,
      sync: () => {
        span.textContent = `${ctx.registry.label('save')} .xlsx`;
        b.disabled = !loaded(env);
      },
    };
  },
});

/** Famílias para o seletor: as conhecidas + a fonte Normal da pasta + a da célula. */
async function families(): Promise<string[]> {
  try { return await FontResolver.shared().listFamilies(); } catch { return []; }
}

/** Seletor de fonte da célula. */
export const fontWidget = (env: WidgetEnv, width = 130): BarItem => ({
  id: 'font:family',
  widget: (ctx) => {
    const b = btn('uo-btn uo-drop uo-combo', 'font', t(ctx, { en: 'Font', pt: 'Fonte', es: 'Fuente' }));
    b.style.width = `${width}px`;
    const text = comboParts(b);
    let list: string[] = [];
    void families().then((f) => { list = f; });
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = env.el.getCellFormat().fontName;
      const base = env.el.defaultFontName;
      const names = [...new Set([base, cur, ...list])];
      toggleMenu(b, () => names.map((f): MenuItem => ({
        id: `font:${f}`, label: f, checked: f === cur,
        onClick: () => { env.el.setFont({ name: f }); ctx.after(); },
      })), ctx);
    });
    return {
      el: b,
      sync: () => {
        text.textContent = loaded(env) ? env.el.getCellFormat().fontName : '';
        b.disabled = !loaded(env);
      },
    };
  },
});

/** Tamanho da fonte: − [11] + (compacta) ou [11 ▾] (ribbon). */
export const sizeWidget = (env: WidgetEnv, variant: 'steppers' | 'dropdown'): BarItem => ({
  id: 'font:size',
  widget: (ctx) => {
    const wrap = document.createElement('span');
    wrap.style.cssText = 'display:inline-flex;align-items:center;gap:1px';
    const input = document.createElement('input');
    input.className = 'uo-num';
    input.dataset['a'] = 'size';
    input.inputMode = 'decimal';
    input.maxLength = 5;
    input.title = t(ctx, { en: 'Font size', pt: 'Tamanho da fonte', es: 'Tamaño de fuente' });
    input.setAttribute('aria-label', input.title);
    const apply = (): void => {
      const v = parseFloat(input.value.replace(',', '.'));
      if (!isNaN(v) && v >= 1 && v <= 409) env.el.setFont({ size: Math.round(v * 2) / 2 });
      ctx.after();
    };
    input.addEventListener('change', apply);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); env.el.focus(); } });
    input.addEventListener('focus', () => input.select());
    if (variant === 'steppers') {
      const minus = btn('uo-btn', 'shrink', ctx.registry.tooltip('shrink'));
      minus.innerHTML = symbol('remove');
      minus.addEventListener('click', () => { void ctx.registry.run('shrink'); });
      const plus = btn('uo-btn', 'grow', ctx.registry.tooltip('grow'));
      plus.innerHTML = symbol('add');
      plus.addEventListener('click', () => { void ctx.registry.run('grow'); });
      wrap.append(minus, input, plus);
    } else {
      input.style.width = '44px';
      const drop = btn('uo-btn uo-split-arrow', 'size:menu', input.title);
      drop.innerHTML = symbol('arrow_drop_down');
      drop.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMenu(drop, () => FONT_SIZES.map((s): MenuItem => ({
          label: String(s), checked: input.value === String(s),
          onClick: () => { env.el.setFont({ size: s }); ctx.after(); },
        })), ctx);
      });
      wrap.append(input, drop);
    }
    return {
      el: wrap,
      sync: () => {
        const ok = loaded(env);
        if (ok && env.root.activeElement !== input) input.value = String(env.el.getCellFormat().fontSize).replace('.', t(ctx, { en: '.', pt: ',', es: ',' }));
        for (const x of wrap.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button')) x.disabled = !ok;
      },
    };
  },
});

/** Categoria do formato da célula ativa (o texto da caixa Formato de Número do Excel). */
const CATEGORY: Record<string, { en: string; pt: string; es: string }> = {
  general: { en: 'General', pt: 'Geral', es: 'General' }, number: { en: 'Number', pt: 'Número', es: 'Número' }, currency: { en: 'Currency', pt: 'Moeda', es: 'Moneda' },
  accounting: { en: 'Accounting', pt: 'Contábil', es: 'Contabilidad' }, date: { en: 'Date', pt: 'Data', es: 'Fecha' }, time: { en: 'Time', pt: 'Hora', es: 'Hora' },
  percent: { en: 'Percentage', pt: 'Porcentagem', es: 'Porcentaje' }, fraction: { en: 'Fraction', pt: 'Fração', es: 'Fracción' }, scientific: { en: 'Scientific', pt: 'Científico', es: 'Científica' },
  text: { en: 'Text', pt: 'Texto', es: 'Texto' }, custom: { en: 'Custom', pt: 'Personalizado', es: 'Personalizado' },
};

/** Categoria aproximada de um código de formato (para o texto do seletor). */
export function categoryOf(code: string): keyof typeof CATEGORY {
  const c = code.split(';')[0]!.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, (m) => (/^\[\$[^-\]]/.test(m) ? '$' : ''));
  if (/^general$/i.test(code.trim())) return 'general';
  if (c.trim() === '@') return 'text';
  if (/_\(|_-|\*/.test(code) && /[$€£¥]|R\\?\$/.test(code)) return 'accounting';
  if (/[$€£¥]|R\$/.test(code)) return 'currency';
  if (/%/.test(c)) return 'percent';
  if (/E[+-]/i.test(c)) return 'scientific';
  if (/[?#0]\s*\/\s*[?#0]/.test(c)) return 'fraction';
  if (/[dy]/i.test(c) || (/m/i.test(c) && !/[hs]/i.test(c))) return 'date';
  if (/[hs]/i.test(c)) return 'time';
  if (/[0#]/.test(c)) return 'number';
  return 'custom';
}

export const numberFormatMenu = (): MenuEntry[] => [
  'numfmt:general', 'numfmt:number', 'numfmt:currency', 'numfmt:accounting', 'numfmt:shortDate', 'numfmt:longDate',
  'numfmt:time', 'numfmt:percent', 'numfmt:fraction', 'numfmt:scientific', 'numfmt:text', '-', 'numfmt:custom',
];

/** Caixa Formato de Número: o nome da categoria da célula e a lista do Excel. */
export const numberFormatWidget = (env: WidgetEnv, width = 120): BarItem => ({
  id: 'numfmt:combo',
  widget: (ctx) => {
    const b = btn('uo-btn uo-drop uo-combo', 'numfmt', t(ctx, { en: 'Number format', pt: 'Formato de número', es: 'Formato de número' }));
    b.style.width = `${width}px`;
    const text = comboParts(b);
    b.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(b, numberFormatMenu, ctx); });
    return {
      el: b,
      sync: () => {
        const ok = loaded(env);
        text.textContent = ok ? t(ctx, CATEGORY[categoryOf(env.el.getCellFormat().numFmtCode)]!) : '';
        b.disabled = !ok;
      },
    };
  },
});

/** Zoom: botão com a porcentagem e as predefinições. */
export const zoomItem = (env: WidgetEnv): BarItem => ({
  menu: () => zoomMenu(env),
  id: 'zoom', label: { en: 'Zoom', pt: 'Zoom', es: 'Zoom' },
  text: () => `${Math.round(env.el.getZoom() * 100)}%`,
  isEnabled: () => loaded(env),
});

export const zoomMenu = (env: WidgetEnv): MenuEntry[] => [
  ...ZOOMS.map((z): MenuItem => ({
    id: `zoom:${z}`, label: `${z}%`, checked: Math.round(env.el.getZoom() * 100) === z,
    onClick: () => { env.el.setZoom(z / 100); env.el.focus(); },
  })),
  '-', 'zoomin', 'zoomout',
];

// ── cores ──
const moreColors = (ctx: BarContext, label: string, onPick: (hex: string) => void): MenuItem => ({
  icon: 'palette', label,
  onClick: () => {
    const input = document.createElement('input');
    input.type = 'color';
    input.style.cssText = 'position:fixed;left:-100px;top:0;opacity:0';
    ctx.layer.appendChild(input);
    input.addEventListener('change', () => { onPick(input.value.toUpperCase()); input.remove(); ctx.after(); });
    input.addEventListener('blur', () => setTimeout(() => input.remove(), 1000));
    input.click();
  },
});

export const fontColorMenu = (env: WidgetEnv, ctx: BarContext): MenuEntry[] => {
  const pick = (hex: string): void => { env.app.lastFontColor = hex; env.el.setFont({ color: hex }); ctx.after(); };
  return [
    { id: 'color:auto', label: { en: 'Automatic', pt: 'Automático', es: 'Automático' }, swatch: '#000000', onClick: () => { env.el.setFont({ color: null }); ctx.after(); } },
    { content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), selected: env.el.getCellFormat().color, onPick: pick, close }) },
    moreColors(ctx, t(ctx, { en: 'More colors…', pt: 'Mais cores…', es: 'Más colores…' }), pick),
  ];
};

export const fillColorMenu = (env: WidgetEnv, ctx: BarContext): MenuEntry[] => {
  const pick = (hex: string): void => { env.app.lastFill = hex; env.el.setFormat({ fill: hex }); ctx.after(); };
  return [
    { id: 'fill:none', label: { en: 'No fill', pt: 'Sem preenchimento', es: 'Sin relleno' }, swatch: '', onClick: () => { env.el.setFormat({ fill: null }); ctx.after(); } },
    { content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), selected: env.el.getCellFormat().fill, onPick: pick, close }) },
    moreColors(ctx, t(ctx, { en: 'More colors…', pt: 'Mais cores…', es: 'Más colores…' }), pick),
  ];
};

/** Excel's Borders gallery: the edges, the presets, Line Color (the pen of the buttons) and More Borders (the Border tab). */
export const bordersMenu = (env?: WidgetEnv, ctx?: BarContext): MenuEntry[] => {
  const out: MenuEntry[] = [
    'borders:bottom', 'borders:top', 'borders:left', 'borders:right', '-', 'borders:none', 'borders:all', 'borders:outside', 'borders:thickOutside',
    'borders:bottomDouble', 'borders:thickBottom', 'borders:topBottom', 'borders:topThickBottom', 'borders:topDoubleBottom',
  ];
  if (env && ctx) {
    const pick = (hex: string): void => { env.app.borderColor = hex.toUpperCase(); ctx.after(); };
    out.push('-', {
      id: 'borders:lineColor', icon: 'border_color', label: { en: 'Line color', pt: 'Cor da linha', es: 'Color de línea' },
      submenu: () => [
        { id: 'borders:lineColor:auto', label: { en: 'Automatic', pt: 'Automático', es: 'Automático' }, swatch: '#000000', checked: env.app.borderColor === '#000000', onClick: () => pick('#000000') },
        { content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), selected: env.app.borderColor, onPick: pick, close }) },
        moreColors(ctx, t(ctx, { en: 'More colors…', pt: 'Mais cores…', es: 'Más colores…' }), pick),
      ],
    });
  }
  out.push('-', 'borders:more');
  return out;
};
export const pageOrientationMenu = (): MenuEntry[] => ['page:orientation:portrait', 'page:orientation:landscape'];
export const marginsMenu = (): MenuEntry[] => ['page:margins:normal', 'page:margins:wide', 'page:margins:narrow', '-', 'page:margins:custom'];
export const paperSizeMenu = (): MenuEntry[] => ['page:size:1', 'page:size:5', 'page:size:9', 'page:size:8', 'page:size:11', 'page:size:13', 'page:size:7', 'page:size:3', '-', 'page:size:more'];
export const printAreaMenu = (): MenuEntry[] => ['page:printArea:set', 'page:printArea:clear'];
export const orientationMenu = (): MenuEntry[] => ['rotate:ccw', 'rotate:cw', 'rotate:vertical', 'rotate:up', 'rotate:down', '-', 'rotate:format'];
export const mergeMenu = (): MenuEntry[] => ['merge:center', 'merge:across', 'merge:cells', 'merge:off'];
export const autosumMenu = (): MenuEntry[] => ['autosum:sum', 'autosum:average', 'autosum:count', 'autosum:max', 'autosum:min', '-', 'function'];
export const insertMenu = (): MenuEntry[] => ['cells:insertShift', '-', 'rows:insert', 'cols:insert', '-', 'sheet:insert'];
export const deleteMenu = (): MenuEntry[] => ['cells:deleteShift', '-', 'rows:delete', 'cols:delete', '-', 'sheet:delete'];
export const clearMenu = (): MenuEntry[] => ['clear:all', 'clear:formats', 'clear:contents', 'clear:hyperlinks'];
export const fillMenu = (): MenuEntry[] => ['fill:down', 'fill:right'];
export const freezeMenu = (): MenuEntry[] => ['freeze:panes', 'freeze:topRow', 'freeze:firstCol', '-', 'freeze:off'];
export const findMenu = (): MenuEntry[] => ['find', 'replace', 'goto'];
export const sortFilterMenu = (): MenuEntry[] => ['sort:asc', 'sort:desc', 'sort:custom', '-', 'filter:toggle', 'filter:clear', 'filter:reapply'];
export const pasteMenu = (): MenuEntry[] => ['paste', 'paste:values', '-', 'paste:special'];
export const alignMenu = (): MenuEntry[] => ['align:left', 'align:center', 'align:right', '-', 'valign:top', 'valign:center', 'valign:bottom', '-', 'indent', 'outdent', '-', 'wrap', '-', ...orientationMenu()];
/** Tab Color: No Color, the Office palette and More Colors (the active sheet's tab). */
export const tabColorMenu = (env: WidgetEnv, ctx: BarContext): MenuEntry[] => {
  const pick = (hex: string): void => { env.ctl.setTabColor(hex); ctx.after(); };
  const cur = env.el.getTabColors()[env.el.activeSheet] ?? undefined;
  return [
    { id: 'tabColor:none', label: { en: 'No Color', pt: 'Sem Cor', es: 'Sin color' }, swatch: '', onClick: () => { env.ctl.setTabColor(null); ctx.after(); } },
    { content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), selected: cur, onPick: pick, close }) },
    moreColors(ctx, t(ctx, { en: 'More colors…', pt: 'Mais cores…', es: 'Más colores…' }), pick),
  ];
};

/** The sheet commands of Format › Organize Sheets and of a tab's own menu (as Excel's). */
export const sheetMenu = (env: WidgetEnv, ctx: BarContext): MenuEntry[] => [
  'sheet:rename', 'sheet:move',
  { id: 'tabColor', label: { en: 'Tab Color', pt: 'Cor da Guia', es: 'Color de pestaña' }, icon: 'palette', submenu: () => tabColorMenu(env, ctx) },
  '-', 'sheet:hide', 'sheet:unhide',
];

/** Formatar (grupo Células do Excel): tamanho, visibilidade, organizar planilhas e Formatar Células. */
export const formatCellsMenu = (env: WidgetEnv, ctx: BarContext): MenuEntry[] => [
  'row:height', 'row:autofit', '-', 'col:width', 'col:autofit', '-',
  { id: 'hideUnhide', label: { en: 'Hide & unhide', pt: 'Ocultar e reexibir', es: 'Ocultar y mostrar' }, icon: 'visibility_off', submenu: ['row:hide', 'col:hide', 'sheet:hide', '-', 'row:unhide', 'col:unhide', 'sheet:unhide'] },
  '-',
  { id: 'organizeSheets', label: { en: 'Organize sheets', pt: 'Organizar planilhas', es: 'Organizar hojas' }, icon: 'tab', submenu: () => ['sheet:rename', 'sheet:move', { id: 'tabColor', label: { en: 'Tab Color', pt: 'Cor da Guia', es: 'Color de pestaña' }, icon: 'palette', submenu: () => tabColorMenu(env, ctx) }] },
  '-', 'review:protectSheet', 'review:unprotectSheet', 'format:lockCell', 'dlg:formatCells',
];

// ── tema ── sem `theme`, o componente segue a página (color-scheme do contexto);
// Claro/Escuro forçam (atributo `theme` no elemento)
export const themeMenu = (env: WidgetEnv): MenuEntry[] => {
  const cur = env.el.getAttribute('theme');
  const set = (m: string | null): void => {
    if (m === null) env.el.removeAttribute('theme'); else env.el.setAttribute('theme', m);
    env.app.prefs.set('theme', m ?? '');
    env.applyTheme();
  };
  return [
    { id: 'theme:page', label: { en: 'Follow the page', pt: 'Seguir a página', es: 'Seguir la página' }, icon: 'web_asset', checked: !cur, onClick: () => set(null) },
    '-',
    ...([['auto', 'Automatic (system)', 'Automático (sistema)', 'Automático (sistema)', 'brightness_auto'], ['light', 'Light', 'Claro', 'Claro', 'light_mode'], ['dark', 'Dark', 'Escuro', 'Oscuro', 'dark_mode']] as const)
      .map(([m, en, pt, es, icon]): MenuItem => ({ id: `theme:${m}`, label: { en, pt, es }, icon, checked: cur === m, onClick: () => set(m) })),
  ];
};

export const accentMenu = (env: WidgetEnv, ctx: BarContext): MenuEntry[] => [{
  content: (close) => colorGrid({
    colors: ACCENTS.map((a) => ({ value: a.id, css: a.id === 'neutral' ? 'linear-gradient(135deg,#111 0 50%,#fff 50% 100%)' : a.seed, title: ctx.registry.text(a.label) })),
    columns: 7, selected: env.app.accent, close,
    onPick: (id) => {
      env.app.chosenAccent = id;
      env.app.prefs.set('accent', id);
      if (env.el.hasAttribute('accent')) env.el.setAttribute('accent', id);
      env.applyTheme();
      ctx.after();
    },
  }),
}];
