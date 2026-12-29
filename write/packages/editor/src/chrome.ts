// Barras do <universal-write> (atributos `topbar`, `bottombar` e
// `toolbar="compact|ribbon"`): carregadas sob demanda (import dinâmico), então
// o componente sem barras não puxa nada disto. A barra superior é declarada
// sobre o framework de @universal-office/ui (comandos + layout): COMPACTA, no
// estilo Google Docs (padrão), ou RIBBON, no estilo Word. Junto vêm os
// recursos de aplicativo que antes moravam no demo: abrir/salvar, recentes,
// salvamento automático, Modo Protegido, comparar, localizar, comentários ao
// lado da página, tema, arrastar e soltar, foco/leitura e menu de contexto.
// O que depende do app hospedeiro (Electron) entra pela interface opcional
// `element.host` (chrome-host.ts), com o caminho web como recuo.
import {
  COMPACT_NARROW_WIDTH, CommandRegistry, createCompactBar, createRibbon, ensureBarStyles, isMenuOpen, closeMenus, closePopover, closeDialogs, openMenu,
  pickLabels, prepareRibbon, ribbonLookCommands, ribbonPrefs, showToast, RIBBON_FORM_ID, extendCompact, extendRibbon, hideInCompact, hideInRibbon, type BarContext, type BarContribution, type BarHandle, type MenuEntry, type RibbonFactory, type UiLang,
} from '@universal-office/ui';
import type { UniversalWriteElement, ViewMode } from './universal-write.js';
import { appFor, type WriteApp } from './chrome-app.js';
import { registerWriteCommands, type ChromeCtl } from './chrome-commands.js';
import { refsDialog, hyperlinkDialog, type RefsEnv } from './chrome-refs.js';
import { tocDialog, tocGalleryMenu, type TocEnv } from './chrome-toc.js';
import { fontDialog } from './chrome-font.js';
import { openListDialog, listContextItems } from './chrome-lists.js';
import { ClipboardUI } from './chrome-clipboard.js';
import { openTextEffectsPane } from './chrome-effects.js';
import { FindReplaceDialog } from './chrome-find.js';
import { aboutDialog, authorDialog, columnsDialog, commentDialog, convertNotesDialog, notesDialog, pageDialog, paragraphDialog, shortcutsDialog, showNotesDialog, spellingDialog, tabsDialog, wordCountDialog, type DialogEnv } from './chrome-dialogs.js';
import { NavPane } from './chrome-nav.js';
import { RulerUI } from './chrome-ruler.js';
import { ReviewPane, type PaneDir } from './chrome-review.js';
import { instanceStore, originStore } from './chrome-store.js';
import { bindHostFonts, hostOf } from './chrome-host.js';
import { tableDialog } from './chrome-table-dialogs.js';
import { PictureUI, pictureLayoutDialog, pictureCompressDialog } from './chrome-picture-dialogs.js';
import { pictureContextItems } from './chrome-picture.js';
import { shapeContextItems } from './chrome-shape.js';
import { tableContextItems } from './chrome-table.js';
import { alignTabDialog, dateTimeDialog, hfOptionsDialog, pageNumberFormatDialog } from './chrome-hf.js';
import { pageFillDialog, watermarkDialog } from './chrome-page.js';
import { hyphenationDialog, manualHyphenationDialog } from './chrome-textlayout.js';
import { LABELS } from './chrome-labels.js';
import { compactLayout, ribbonLayout } from './chrome-layout.js';
import { CommentCards, StatusBar } from './chrome-panels.js';
import { applyTheme } from './chrome-theme.js';
import type { WidgetEnv } from './chrome-widgets.js';
import { StylesUI } from './chrome-styles.js';

import { policyHiddenIds, policySplitsToPlain } from './formatting-policy.js';
import type { BarItem, BarGroup, BarNoticeTone, CompactConfig, RibbonCell, RibbonConfig } from '@universal-office/ui';

export type { UniversalWriteHost, UniversalWriteHostFile } from './chrome-host.js';

/** Kit dos widgets do hospedeiro (vai no contexto de `plugin.toolbar`): carregado com
 *  as barras, sob demanda — os ícones (symbols.ts) não pesam no bundle principal. */
export { barKit } from './bar-kit.js';

/** Botões divididos cujo menu a política de formatação tira viram botão simples (o comando fica). */
function plainSplits<T extends CompactConfig | RibbonConfig>(cfg: T, ids: ReadonlySet<string>): T {
  if (!ids.size) return cfg;
  const item = (it: BarItem): BarItem => (typeof it === 'object' && 'split' in it && ids.has(it.split)
    ? { cmd: it.split, ...(it.size ? { size: it.size } : {}), ...(it.label ? { label: it.label } : {}) } : it);
  const cell = (c: RibbonCell): RibbonCell => (typeof c === 'object' && 'rows' in c ? { rows: c.rows.map((r) => r.map(item)) } : item(c as BarItem));
  const group = (g: BarGroup): BarGroup => ({ ...g, ...(g.items ? { items: g.items.map(item) } : {}), ...(g.cells ? { cells: g.cells.map(cell) } : {}) });
  if ('menus' in cfg) return { ...cfg, groups: cfg.groups.map(group) };
  return { ...cfg, tabs: cfg.tabs.map((t) => ({ ...t, groups: t.groups.map(group) })) };
}

/** Montagem das barras (o elemento chama setupChrome a cada mudança de atributo/idioma/plugins). */
export interface ChromeOptions {
  topbar: boolean;
  bottombar: boolean;
  lang: UiLang;
  /** contribuições dos plugins (`plugin.toolbar`), já colhidas pelo elemento */
  contributions?: readonly BarContribution[];
  /** quem desenha a ribbon (prepareRibbonEngine); sem ele, a ribbon de DOM */
  ribbonEngine?: RibbonFactory | null;
}

// u-ripple (@universal-material/web): o hospedeiro que já usa a biblioteca o
// registrou (talvez noutra versão) — registrar de novo lançaria e a barra não
// montaria. Botões e menus só põem o ripple quando ele está definido.
if (!customElements.get('u-ripple')) await import('@universal-material/web/ripple/ripple.js').catch(() => undefined);

export const CHROME_CSS = /* css */ `
:host { --uo-font: var(--uw-font, "Segoe UI", system-ui, -apple-system, sans-serif); }
/* UMA cor de fundo, como o Google Docs/Drive: mesa, barras, régua, painéis e
   status são --uw-background (--uw-bg, definido no :host do elemento: padrão
   --u-color-surface-container-low); só a página e o que flutua (menus,
   diálogos, cartões) têm outra cor. --uw-desk e --uo-bar-bg seguem valendo
   para cada parte. Claro/escuro: tudo por tokens/light-dark(), pelo color-scheme. */
:host { background: var(--uw-desk, var(--uw-bg)); }
.uw-topbar { background: var(--uo-bar-bg, var(--uw-bg)) !important; border-bottom: 0 !important; }
.uw-bottombar { background: var(--uo-bar-bg, var(--uw-bg)) !important; }
.uw-topbar > .uo-bar, .uw-bottombar > .uo-bar { background: transparent; }
.uo-pane { background: var(--uo-bar-bg, var(--uw-bg)); }
/* a "pílula" das ferramentas (e o corpo da ribbon): tom de destaque leve sobre o
   fundo único (no escuro, um degrau acima para não sumir) — agrupa as ferramentas
   como no Docs, sem virar outra faixa de cor */
.uw-topbar .uo-toolbar, .uw-topbar .uo-ribbon-body {
  background: var(--uo-bar-container, light-dark(var(--u-color-surface-container, #efedf1), var(--u-color-surface-container-high, #292a2d)));
}
:host(.view-read) .uo-toolrow, :host(.view-read) .uo-ribbon-body, :host(.view-read) .uw-protbar { display: none !important; }
/* na ribbon desenhada fica só a linha das guias, como na de DOM */
:host(.view-read) .uo-eng-strip { height: var(--uo-eng-tabs, 0px) !important; overflow: hidden; }
:host(.uw-focus) .uw-topbar, :host(.uw-focus) .uw-bottombar { display: none !important; }
:host(.uw-comparing) .pages { display: none !important; }
:host(.uw-has-comments) .pages { padding-right: 300px; }

/* estilos: miniaturas da galeria, painel de estilos, inspetor, diálogo */
:host(.uw-has-pane) .pages { padding-right: 304px; }
:host(.uw-has-pane.uw-has-comments) .pages { padding-right: 604px; }
.uo-gal-tile { display: flex; flex-direction: column; align-items: stretch; }
.uw-style-sample { display: block; margin: 2px 2px 0; border-radius: 4px; flex: none; }
.uw-style-cap {
  display: block; padding: 2px 5px 0; font-size: 11px; line-height: 15px; color: var(--u-color-on-surface-variant, #44474f);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center;
}
.uw-styles { display: flex; flex-direction: column; gap: 6px; }
.uw-styles-opts { display: flex; gap: 6px; }
.uw-styles-opts select, .uw-style-dlg select, .uw-style-dlg input[type="text"], .uw-style-dlg input[type="number"], .uw-style-sub input[type="number"] {
  height: 30px; border: 1px solid var(--u-color-outline, #74777f); border-radius: 8px; padding: 0 6px;
  background: transparent; color: inherit; font: inherit; font-size: 13px; min-width: 0;
}
.uw-styles-opts select { flex: 1 1 0; }
.uw-styles-list { display: flex; flex-direction: column; gap: 1px; }
.uw-style-row {
  display: flex; align-items: center; gap: 6px; min-height: 30px; padding: 0 2px 0 10px; border-radius: 8px; cursor: pointer;
  border: 1px solid transparent;
}
.uw-style-row:hover { background: var(--u-color-surface-container-highest, #e3e2e6); }
.uw-style-row.uo-on { border-color: var(--u-color-primary, #005bc0); }
.uw-style-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.uw-style-name canvas { display: block; }
.uw-style-kind { flex: none; font-size: 12px; color: var(--u-color-on-surface-variant, #44474f); min-width: 18px; text-align: center; }
.uw-style-more { height: 26px; min-width: 22px; padding: 0; visibility: hidden; }
.uw-style-row:hover .uw-style-more, .uw-style-row.uo-on .uw-style-more { visibility: visible; }
.uw-styles-prev { margin-top: 4px; font-size: 13px; }
.uw-insp { display: flex; flex-direction: column; gap: 4px; }
.uw-insp-h { font-size: 12px; font-weight: 600; color: var(--u-color-on-surface-variant, #44474f); margin-top: 6px; }
.uw-insp-row { display: flex; align-items: center; gap: 4px; }
.uw-insp-val {
  flex: 1 1 auto; min-width: 0; min-height: 30px; padding: 5px 8px; border: 1px solid var(--u-color-outline-variant, #c4c6d0);
  border-radius: 8px; font-size: 12.5px; line-height: 1.35; overflow-wrap: anywhere;
}
.uw-insp-pane { border: 1px solid var(--u-color-outline-variant, #c4c6d0); border-radius: 16px; }
.uw-style-dlg { display: flex; flex-direction: column; gap: 10px; }
.uw-style-dlg .uo-dialog-grid select, .uw-style-dlg .uo-dialog-grid input { width: 100%; }
.uw-style-fmt { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12.5px; }
.uw-style-fmt select[name="font"] { width: 180px; }
.uw-style-prev { display: block; border: 1px solid var(--u-color-outline-variant, #c4c6d0); border-radius: 8px; max-width: 100%; }
.uw-style-desc { font-size: 12px; color: var(--u-color-on-surface-variant, #44474f); line-height: 1.4; }
.uw-style-checks { display: flex; gap: 18px; flex-wrap: wrap; }
.uw-style-msg { color: var(--u-color-error, #ba1a1a); font-size: 12.5px; min-height: 16px; }
.uw-style-quick { display: flex; flex-direction: column; gap: 10px; }
.uw-style-quick canvas { border: 1px solid var(--u-color-outline-variant, #c4c6d0); border-radius: 8px; }
.uw-style-sub { display: flex; flex-direction: column; gap: 12px; }
.uw-style-fx { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }

/* camada flutuante (menus, popovers, diálogos, localizar, avisos) */
.uw-layer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 60; }

/* barra de Modo Protegido (Word: faixa amarela sob a faixa de opções) */
.uw-protbar {
  display: flex; align-items: center; gap: 12px; padding: 6px 16px; font-size: 13px;
  font-family: var(--uo-font);
  background: var(--u-color-warning-container, #ffdea8); color: var(--u-color-on-warning-container, #271900);
}
.uw-protbar[hidden] { display: none; }
.uw-protbar .uo-ic { width: 20px; height: 20px; flex: none; }
.uw-protbar span { flex: 1 1 auto; min-width: 0; }
.uw-protbar .uo-pill { flex: none; height: 30px; background: var(--u-color-warning, #7c5800); color: var(--u-color-on-warning, #fff); border: 0; }
@keyframes uwPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(232,181,0,0); } 30% { box-shadow: 0 0 0 5px rgba(232,181,0,.9); } }
.uw-pulse { animation: uwPulse .5s ease-out 2; }

/* barra de status */
.uw-status-bar {
  display: flex; align-items: center; gap: 4px; padding: 2px 12px; min-height: 30px;
  font-family: var(--uo-font); font-size: 12.5px; color: var(--u-color-on-surface-variant, #44474f);
}
.uw-status { font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.uw-views { display: inline-flex; gap: 1px; margin-right: 6px; }
.uw-status-bar .uo-btn { height: 26px; min-width: 26px; }
.uw-status-bar .uo-ic { width: 18px; height: 18px; }
.uw-zoom-slider { width: 120px; accent-color: var(--u-color-primary, #005bc0); }
.uw-zoom-pct { min-width: 46px !important; font-variant-numeric: tabular-nums; font-size: 12.5px !important; }
@media (max-width: 560px) { .uw-zoom-slider { display: none; } }
/* celular: a barra de baixo leva só as ferramentas (sem status nem zoom, como o
   Google Docs); na visão de impressão, as páginas quase encostam nas bordas */
:host(.uw-narrow) .uw-status-bar { display: none; }
:host(.uw-narrow.view-print) .pages { padding: 8px; gap: 8px; }

/* localizar e substituir (flutuante, não modal) */
.uw-find {
  position: fixed; right: 20px; z-index: 978; width: 340px; max-width: calc(100vw - 24px);
  display: flex; flex-direction: column; gap: 8px; padding: 12px 14px 14px;
  background: var(--u-color-surface-container-high, #e9e7ec); color: var(--u-color-on-surface, #1b1b1f);
  border: 1px solid var(--u-color-outline-variant, #c4c6d0); border-radius: var(--uo-dialog-r, 16px);
  box-shadow: 0 12px 32px light-dark(rgba(0,0,0,.16), rgba(0,0,0,.5)); font-family: var(--uo-font); font-size: 14px;
}
.uw-find[hidden] { display: none; }
.uw-find-head { display: flex; align-items: center; justify-content: space-between; }
.uw-find input {
  height: 36px; border: 1px solid var(--u-color-outline, #74777f); border-radius: 8px; padding: 0 10px;
  background: var(--u-color-surface-container-lowest, #fff); color: inherit; font: inherit;
}
.uw-find input:focus { outline: 2px solid var(--u-color-primary, #005bc0); outline-offset: -1px; }
.uw-find input.uw-miss { outline: 2px solid var(--u-color-error, #ba1a1a); outline-offset: -1px; }
.uw-find-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.uw-find-actions .uo-pill { height: 32px; padding: 0 12px; font-size: 13px; }
.uw-find-msg { flex: 1 1 auto; font-size: 12.5px; color: var(--u-color-on-surface-variant, #44474f); }

/* comentários ao lado da página */
.uw-comments { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 5; }
.uw-card {
  position: absolute; width: 240px; padding: 8px 10px; border-radius: 10px; cursor: pointer;
  /* cartão sobre o fundo único: claro como a página no tema claro, um degrau acima no escuro */
  background: light-dark(var(--u-color-surface-container-lowest, #fff), var(--u-color-surface-container-high, #292a2d));
  color: var(--u-color-on-surface, #1b1b1f);
  border: 1px solid var(--u-color-outline-variant, #c4c6d0); box-shadow: 0 1px 3px rgba(0,0,0,.08);
  font-family: var(--uo-font); font-size: 13px; line-height: 1.4; transition: top 120ms ease-out;
}
.uw-card::before { content: ""; position: absolute; left: -12px; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: rgba(255,187,0,.6); }
.uw-card.anchored::after {
  content: ""; position: absolute; right: 100%; top: 18px; width: 24px; margin-right: 12px;
  border-top: 1px dotted rgba(255,187,0,.7); pointer-events: none;
}
.uw-card.active { border-color: var(--u-color-primary, #005bc0); box-shadow: 0 0 0 2px var(--u-color-primary, #005bc0); }
.uw-card-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin: -2px -4px 2px 0; }
.uw-card .who { font-weight: 600; font-size: 12px; }
.uw-card .uo-btn { height: 24px; min-width: 24px; }
.uw-card .uo-ic { width: 16px; height: 16px; }
.uw-card .txt { white-space: pre-wrap; word-break: break-word; }

/* balões de revisão: o cartão dos comentários, na cor do autor */
.uw-rev-card::before { background: var(--uw-rev); }
.uw-rev-card.anchored::after { border-top-color: var(--uw-rev); }
.uw-card .when { flex: 1 1 auto; margin-left: 6px; font-size: 11px; opacity: .7; white-space: nowrap; }
.uw-rev-card .txt b { font-weight: 600; }

/* Painel de Revisão (painel das barras: vertical à esquerda; horizontal acima da barra de status) */
:host(.uw-review-v) .pages { padding-left: 304px; justify-content: safe center; }
:host(.uw-review-h) .pages { padding-bottom: 224px; }

/* painéis da esquerda: Navegação na borda, Revisão vertical ao lado, régua vertical depois */
:host(.uw-nav-open) .pages { padding-left: 304px; justify-content: safe center; }
:host(.uw-nav-open.uw-review-v) .pages { padding-left: 604px; }
:host(.uw-vruler-on) .pages { padding-left: 48px; justify-content: safe center; }
:host(.uw-vruler-on.uw-nav-open) .pages, :host(.uw-vruler-on.uw-review-v) .pages { padding-left: 326px; }
:host(.uw-vruler-on.uw-nav-open.uw-review-v) .pages { padding-left: 626px; }

/* régua (Exibir > Régua): a horizontal dentro da barra; a vertical na borda do documento */
.uw-hruler { border-top: 1px solid var(--u-color-outline-variant, light-dark(rgba(0,0,0,.12), rgba(255,255,255,.12))); background: var(--uo-bar-bg, var(--uw-bg)); }
:host(.view-read) .uw-hruler, :host(.view-outline) .uw-hruler { display: none !important; }
.uw-vruler { position: fixed; z-index: 35; width: 22px; background: var(--uo-bar-bg, var(--uw-bg)); border-right: 1px solid var(--u-color-outline-variant, light-dark(rgba(0,0,0,.12), rgba(255,255,255,.12))); }
.uw-vruler[hidden] { display: none; }
.uw-ruler-guide { position: fixed; z-index: 36; pointer-events: none; border: 0 dashed var(--u-color-on-surface-variant, #44474f); border-top-width: 1px; }
.uw-ruler-guide.uw-ruler-guide-v { border-top-width: 0; border-left-width: 1px; }
.uw-ruler-guide[hidden] { display: none; }

/* Painel de Navegação */
.uw-nav.uo-pane-body { display: flex; flex-direction: column; padding: 0; overflow: hidden; font-size: 13px; }
.uw-nav-search { display: flex; align-items: center; gap: 2px; margin: 2px 12px 6px; height: 34px; padding: 0 2px 0 8px;
  border: 1px solid var(--u-color-outline, #74777f); border-radius: 8px; background: var(--u-color-surface-container-lowest, #fff); }
.uw-nav-search:focus-within { outline: 2px solid var(--u-color-primary, #005bc0); outline-offset: -1px; }
.uw-nav-search-ic { display: flex; color: var(--u-color-on-surface-variant, #44474f); }
.uw-nav-search-ic .uo-ic { width: 18px; height: 18px; }
.uw-nav-input { flex: 1 1 auto; min-width: 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 13.5px; height: 30px; }
.uw-nav-input::-webkit-search-cancel-button { cursor: pointer; }
.uw-nav-opt { height: 28px; min-width: 28px; padding: 0; }
.uw-nav-status { display: flex; align-items: center; gap: 2px; padding: 0 8px 4px 14px; font-size: 12px; color: var(--u-color-on-surface-variant, #44474f); }
.uw-nav-status[hidden] { display: none; }
.uw-nav-count { flex: 1 1 auto; }
.uw-nav-step { height: 26px; min-width: 26px; padding: 0; }
.uw-nav-tabs { display: flex; gap: 2px; padding: 0 10px; border-bottom: 1px solid var(--u-color-outline-variant, #c4c6d0); flex: none; }
.uw-nav-tab { position: relative; border: 0; background: transparent; color: var(--u-color-on-surface-variant, #44474f); font: inherit; font-size: 13px; padding: 7px 8px 8px; cursor: pointer; border-radius: 6px 6px 0 0; }
.uw-nav-tab:hover { background: var(--u-color-surface-container-highest, #e3e2e6); }
.uw-nav-tab.uo-on { color: var(--u-color-primary, #005bc0); font-weight: 600; }
.uw-nav-tab.uo-on::after { content: ''; position: absolute; left: 6px; right: 6px; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--u-color-primary, #005bc0); }
.uw-nav-body { flex: 1 1 auto; overflow: auto; min-height: 0; padding: 6px 6px 10px; }
.uw-nav-empty { margin: 10px 8px; color: var(--u-color-on-surface-variant, #44474f); line-height: 1.45; }
.uw-nav-tree { display: flex; flex-direction: column; gap: 1px; }
.uw-nav-tree.uw-nav-drop-end { box-shadow: inset 0 -2px 0 var(--u-color-primary, #005bc0); }
.uw-nav-row { display: flex; align-items: center; gap: 2px; min-height: 28px; padding-right: 6px; border-radius: 6px; cursor: pointer; border: 1px solid transparent; }
.uw-nav-row:hover { background: var(--u-color-surface-container-highest, #e3e2e6); }
.uw-nav-row.uo-on { background: color-mix(in srgb, var(--u-color-primary, #005bc0) 14%, transparent); }
.uw-nav-row.uw-nav-hit .uw-nav-label { background: color-mix(in srgb, #ffd600 55%, transparent); border-radius: 3px; }
.uw-nav-row.uw-nav-dragging { opacity: .45; }
.uw-nav-row.uw-nav-drop-before { box-shadow: inset 0 2px 0 var(--u-color-primary, #005bc0); }
.uw-nav-twisty { flex: none; width: 22px; height: 22px; padding: 0; border: 0; background: transparent; color: inherit; display: flex; align-items: center; justify-content: center; cursor: pointer; border-radius: 4px; }
.uw-nav-twisty .uo-ic { width: 18px; height: 18px; }
.uw-nav-twisty.uw-nav-leaf { visibility: hidden; cursor: default; }
.uw-nav-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.uw-nav-pages { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 6px 0; }
.uw-nav-page { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px; border: 2px solid transparent; border-radius: 8px; background: transparent; cursor: pointer; color: inherit; font: inherit; }
.uw-nav-page:hover { background: var(--u-color-surface-container-highest, #e3e2e6); }
.uw-nav-page.uo-on { border-color: var(--u-color-primary, #005bc0); }
.uw-nav-thumb { display: block; width: 150px; min-height: 60px; background: #fff; outline: 1px solid var(--u-color-outline-variant, #c4c6d0); }
.uw-nav-pnum { font-size: 12px; color: var(--u-color-on-surface-variant, #44474f); }
.uw-nav-results { display: flex; flex-direction: column; gap: 2px; }
.uw-nav-result { text-align: left; border: 1px solid transparent; border-radius: 8px; background: transparent; color: inherit; font: inherit; font-size: 13px; line-height: 1.4; padding: 6px 8px; cursor: pointer; }
.uw-nav-result:hover { background: var(--u-color-surface-container-highest, #e3e2e6); }
.uw-nav-result.uo-on { border-color: var(--u-color-primary, #005bc0); }
.uw-nav-result strong { font-weight: 700; background: color-mix(in srgb, #ffd600 45%, transparent); border-radius: 2px; }
.uw-review.uo-pane-body { display: flex; flex-direction: column; padding: 0; overflow: hidden; font-size: 13px; }
.uw-review-sum { flex: none; padding: 0 16px 8px; font-size: 12px; color: var(--u-color-on-surface-variant, #44474f); border-bottom: 1px solid var(--u-color-outline-variant, #c4c6d0); }
.uw-review-list { list-style: none; margin: 0; padding: 4px 0; overflow: auto; flex: 1 1 auto; min-height: 0; }
.uw-rev { padding: 6px 8px 6px 12px; cursor: pointer; border-left: 3px solid var(--uw-rev, rgba(255,187,0,.6)); margin: 2px 6px; border-radius: 4px; }
.uw-rev:hover { background: var(--u-color-surface-container-high, #e9e7ec); }
.uw-rev-head { display: flex; align-items: center; gap: 6px; }
.uw-rev-head .who { font-weight: 600; font-size: 12px; }
.uw-rev-head .what { font-size: 12px; color: var(--uw-rev, inherit); }
.uw-rev-head .gap { flex: 1 1 auto; }
.uw-rev .when { font-size: 11px; opacity: .7; }
.uw-rev-head .uo-btn { height: 22px; min-width: 22px; visibility: hidden; }
.uw-rev:hover .uo-btn { visibility: visible; }
.uw-rev .uo-ic { width: 16px; height: 16px; }
.uw-rev .txt { white-space: pre-wrap; word-break: break-word; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.uw-rev-empty { padding: 12px; color: var(--u-color-on-surface-variant, #44474f); }

/* comparar */
.uw-compare { display: none; }
:host(.uw-comparing) .uw-compare { display: flex; flex-direction: column; }

/* arrastar e soltar */
.uw-drop {
  position: fixed; inset: 12px; z-index: 1200; display: grid; place-items: center; pointer-events: none;
  border: 3px dashed var(--u-color-primary, #005bc0); border-radius: 14px;
  background: color-mix(in srgb, var(--u-color-primary, #005bc0) 12%, transparent);
  color: var(--u-color-primary, #005bc0); font-family: var(--uo-font); font-size: 22px;
}
.uw-drop[hidden] { display: none; }
`;

interface ChromeHandle {
  sync: () => void;
  /** o hospedeiro trocou o atributo `ribbon-look`: as mesmas barras, com outro desenho */
  look: () => void;
  /** faixa de aviso do hospedeiro (UniversalWriteElement.setNotice) */
  setNotice: (notice: { el: HTMLElement; tone: BarNoticeTone } | null) => void;
}

type Mode = 'compact' | 'ribbon';

function barMode(ed: UniversalWriteElement): Mode {
  const a = ed.getAttribute('toolbar');
  if (a === 'ribbon' || a === 'compact') return a;
  // escolha no menu Ver gravada só POR INSTÂNCIA (storage-key/id); o atributo sempre manda
  return instanceStore(ed).get('toolbar') === 'ribbon' ? 'ribbon' : 'compact';
}

/** O motor da ribbon desenhada, só para quem vai mostrá-la: null é a de DOM (pedida, ou a que esta página consegue). */
export async function prepareRibbonEngine(ed: UniversalWriteElement): Promise<RibbonFactory | null> {
  return ed.hasAttribute('topbar') && barMode(ed) === 'ribbon' ? prepareRibbon(ed) : null;
}

/** Atalhos que o próprio editor já trata (não roubar). */
const EDITOR_KEYS = new Set(['Ctrl+C', 'Ctrl+X', 'Ctrl+V', 'Ctrl+Shift+V', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+B', 'Ctrl+I', 'Ctrl+U', 'Ctrl+E', 'Ctrl+L', 'Ctrl+R', 'Ctrl+J', 'Ctrl+Enter', 'Ctrl+Alt+F', 'Ctrl+Alt+D',
  'Ctrl+Shift+D', 'Ctrl+Shift+W', 'Ctrl+Shift+H', 'Ctrl+Shift+K', 'Ctrl+Shift+A', 'Shift+F3', 'Ctrl+Alt+V']);

/** Atalhos de APLICATIVO (valem até com o foco fora do documento). */
const APP_SHORTCUTS = new Set(['open', 'save', 'saveAs', 'print', 'find', 'replace', RIBBON_FORM_ID]);

/** Último <universal-write> com foco (atalhos de app com o foco no corpo da página). */
let lastFocused: WeakRef<UniversalWriteElement> | null = null;

function isField(t: EventTarget | undefined): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  // a textarea "proxy" é a entrada do próprio editor — não conta como campo
  return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.classList.contains('proxy');
}

function comboOf(e: KeyboardEvent): string {
  const code = e.code ?? '';
  let k = code.startsWith('Key') ? code.slice(3)
    : code.startsWith('Digit') ? code.slice(5)
      : ({ Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Slash: '/', Space: 'Space', Enter: 'Enter', IntlRo: '/' } as Record<string, string>)[code] ?? e.key;
  if (/^F\d+$/.test(e.key)) k = e.key;
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${k}`;
}

class WriteChrome {
  private readonly ac = new AbortController();
  private readonly root: ShadowRoot;
  private readonly app: WriteApp;
  private readonly reg: CommandRegistry;
  private readonly ctx: BarContext;
  private readonly layer: HTMLElement;
  private readonly L: typeof LABELS.en;
  private readonly lang: UiLang;
  private bar: BarHandle | null = null;
  private status: StatusBar | null = null;
  private cards: CommentCards | null = null;
  private review: ReviewPane | null = null;
  private nav: NavPane | null = null;
  private ruler: RulerUI | null = null;
  private styles: StylesUI | null = null;
  private pictures: PictureUI | null = null;
  private clipboardUI: ClipboardUI | null = null;
  /** painel Formatar Efeitos de Texto aberto (recarrega com a seleção) */
  private fxPane: { sync: () => void } | null = null;
  private protbar: HTMLElement | null = null;
  private stateCache: ReturnType<UniversalWriteElement['getSelectionState']> | null = null;
  private families: string[] = [];
  private fontAsked = false;
  /** celular (largura < COMPACT_NARROW_WIDTH): barra de uma linha e ferramentas embaixo */
  private narrow = false;
  /** visão e zoom de cada lado do breakpoint, como no Google Docs: o celular começa no
   *  layout web (o texto refluindo na largura da tela) e o desktop na visão de impressão;
   *  cruzar o breakpoint guarda os de um lado e devolve os do outro (zoom 0 = automático) */
  private readonly modes: Record<'wide' | 'narrow', { view: ViewMode | null; zoom: number }> = {
    wide: { view: null, zoom: 0 },
    narrow: { view: 'web', zoom: 0 },
  };
  /** celular: zoom automático da visão `fitView` (impressão: a página na largura; web e
   *  rascunho: 100%) até a pessoa mudar o zoom; trocar de visão volta ao automático */
  private autoFit = true;
  private fitView = '';
  private fitting = false;

  constructor(
    private readonly ed: UniversalWriteElement,
    private readonly topEl: HTMLElement,
    private readonly bottomEl: HTMLElement,
    opts: ChromeOptions,
  ) {
    this.root = topEl.getRootNode() as ShadowRoot;
    this.lang = opts.lang;
    this.L = pickLabels(opts.lang, LABELS);
    ensureBarStyles(this.root);
    if (!this.root.querySelector('style[data-uw-chrome]')) {
      const s = document.createElement('style');
      s.dataset['uwChrome'] = '';
      s.textContent = CHROME_CSS;
      this.root.appendChild(s);
    }
    this.layer = this.root.querySelector<HTMLElement>('.uw-layer') ?? this.makeLayer();
    this.layer.replaceChildren();

    const app = this.app = appFor(ed);
    app.ui = {
      L: this.L, layer: this.layer,
      flash: (m) => this.flash(m),
      sync: () => this.sync(),
      protectedChanged: () => this.sync(),
      pulseEnable: () => {
        const b = this.protbar?.querySelector<HTMLElement>('.uo-pill');
        if (!b) return;
        b.classList.remove('uw-pulse');
        void b.offsetWidth;
        b.classList.add('uw-pulse');
      },
    };
    if (!app.title) app.title = this.L.untitled;
    app.attach();
    app.bindHost();
    bindHostFonts(hostOf(ed));
    this.applyTheme();

    this.reg = new CommandRegistry(opts.lang);
    this.reg.afterRun = () => this.after();
    const prefs = ribbonPrefs(ed, app.prefs);
    this.ctx = { registry: this.reg, lang: opts.lang, layer: this.layer, after: () => this.after(), dock: bottomEl,
      ribbonEngine: opts.ribbonEngine ?? null, prefs, area: () => this.barArea(), beside: () => [bottomEl],
      grew: (by) => this.barGrew(by) };
    this.reg.add(...ribbonLookCommands(prefs, () => this.bar));
    this.styles = new StylesUI({ ed, app, lang: opts.lang, layer: this.layer, frame: () => this.docFrame(), after: () => this.after() });
    this.pictures = new PictureUI({ ed, lang: opts.lang, layer: this.layer, frame: () => this.docFrame(), after: () => this.after() });
    this.clipboardUI = new ClipboardUI({ ed, app, lang: opts.lang, layer: this.layer, frame: () => this.docFrame(), after: () => this.after(),
      dialog: () => ({ ed: this.ed, app: this.app, layer: this.layer, lang: this.lang, state: () => this.state() }), signal: this.ac.signal });
    registerWriteCommands(this.reg, ed, app, this.ctl());
    // extensões do hospedeiro: comandos dos plugins e ids ocultos (hidden-commands)
    const contributions = opts.contributions ?? [];
    for (const c of contributions) if (c.commands?.length) this.reg.add(...c.commands);
    // política de formatação: o que ela não permite some como os hidden-commands
    const policy = ed.resolvedFormattingPolicy();
    const hidden = new Set([...ed.hiddenCommands, ...policyHiddenIds(policy)]);
    this.reg.hide(hidden);
    const plain = policySplitsToPlain(policy);

    const env: WidgetEnv = { ed, app, ctl: this.ctl(), root: this.root, styles: this.styles };
    topEl.replaceChildren();
    bottomEl.replaceChildren();
    if (opts.topbar) {
      this.bar = this.mode() === 'ribbon'
        ? createRibbon(topEl, hideInRibbon(plainSplits(extendRibbon(ribbonLayout(env, this.ctx), contributions), plain), hidden), this.ctx)
        : createCompactBar(topEl, hideInCompact(plainSplits(extendCompact(compactLayout(env, this.ctx), contributions), plain), hidden), this.ctx);
      this.protbar = this.makeProtectedBar();
      topEl.appendChild(this.protbar);
      this.cards = new CommentCards(ed, app, this.root, () => this.after());
      // painéis da esquerda: Navegação (na borda), Revisão vertical ao lado dela, régua vertical depois
      this.nav = new NavPane({ ed, app, lang: opts.lang, layer: this.layer, frame: () => this.docFrame(), replace: () => this.openFind(true), after: () => this.after() });
      this.review = new ReviewPane(ed, app, { layer: this.layer, frame: () => this.leftFrame('review'), lang: opts.lang }, () => this.after());
      const pane = app.prefs.get('reviewPane');
      if (pane === 'vertical' || pane === 'horizontal') this.review.open(pane);
      if (app.prefs.get('navPane') === '1') this.nav.open();
      const d = (): DialogEnv => ({ ed: this.ed, app: this.app, layer: this.layer, lang: this.lang, state: () => this.state() });
      this.ruler = new RulerUI({
        ed, lang: opts.lang, top: topEl, layer: this.layer, frame: () => this.leftFrame('ruler'),
        pageDialog: () => { void pageDialog(d()).then(() => this.after()); },
        paragraphDialog: () => { void paragraphDialog(d()).then(() => this.after()); },
        tabsDialog: () => { void tabsDialog(d()).then(() => this.after()); },
      });
      // a régua mexe em margens e recuos: fora quando a política os tira (view:ruler oculto)
      if (app.prefs.get('ruler') === '1' && !hidden.has('view:ruler')) this.ruler.show(true);
      if (app.prefs.get('gridlines') === '1') ed.showGridlines(true);
      this.bindDocumentFeatures();
    }
    if (opts.bottombar) this.status = new StatusBar(ed, app, bottomEl, this.ctx);
    this.bindEvents();
    this.bindNarrow();
    // tirar topbar e bottombar não reimporta este módulo: desmonta sozinho;
    // `theme`/`accent` mudados pelo hospedeiro reaplicam o tema
    const mo = new MutationObserver((recs) => {
      if (!ed.hasAttribute('topbar') && !ed.hasAttribute('bottombar')) { teardownChrome(ed); return; }
      if (recs.some((r) => r.attributeName === 'theme' || r.attributeName === 'accent')) { this.applyTheme(); this.sync(); }
    });
    mo.observe(ed, { attributes: true, attributeFilter: ['topbar', 'bottombar', 'theme', 'accent'] });
    // claro/escuro efetivo mudou (color-scheme do contexto, SO ou `theme`): o CSS
    // já trocou sozinho; aqui só o que é JS — controles da janela (Electron),
    // régua (canvas) e widgets das barras (sync)
    ed.addEventListener('uw-theme-change', () => {
      hostOf(ed)?.setTitleTheme?.(ed.effectiveTheme === 'dark');
      this.sync();
    }, { signal: this.ac.signal });
    this.ac.signal.addEventListener('abort', () => mo.disconnect());
    // rótulos de legenda criados, numeração e AutoLegenda (por máquina, como o Word no Normal)
    try { const cs = originStore.get('uw-captions'); if (cs) ed.captionSettings = JSON.parse(cs); } catch { /* lixo: ignora */ }
    if (!ed.hasAuthor()) {
      void Promise.resolve(hostOf(ed)?.userName?.()).then((n) => {
        if (ed.hasAuthor()) return;
        const name = n || originStore.get('uw-author');
        if (name) ed.author = name;
      }, () => { /* host sem nome: pergunta no 1º uso */ });
    }
    void ed.listAvailableFonts().then((f) => { this.families = f; });
    this.sync();
    this.cards?.schedule();
  }

  private makeLayer(): HTMLElement {
    const l = document.createElement('div');
    l.className = 'uw-layer';
    // o editor escuta mousedown/teclas no host: o que acontece na camada é da barra
    for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'keypress', 'wheel', 'input', 'paste', 'copy', 'cut'] as const) {
      l.addEventListener(t, (e) => e.stopPropagation(), { passive: t === 'wheel' });
    }
    this.root.appendChild(l);
    return l;
  }

  private mode(): Mode { return barMode(this.ed); }

  /** Ambiente dos diálogos de Links e referências (estilo e legendas pela barra). */
  private refsEnv(): RefsEnv {
    return {
      ed: this.ed, app: this.app, layer: this.layer, lang: this.lang, flash: (m) => this.flash(m),
      modifyStyle: (id) => { void this.styles?.styleDialog('modify', id); },
      // rótulos/numeração/AutoLegenda: por máquina, como o Word no Normal
      saveCaptionSettings: () => originStore.set('uw-captions', JSON.stringify(this.ed.captionSettings)),
    };
  }

  /** Ambiente dos diálogos do Sumário (Modificar estilo pela barra). */
  private tocEnv(): TocEnv {
    return { ed: this.ed, layer: this.layer, lang: this.lang, flash: (m) => this.flash(m), modifyStyle: (id) => { void this.styles?.styleDialog('modify', id); } };
  }

  private ctl(): ChromeCtl {
    const d = (): DialogEnv => ({ ed: this.ed, app: this.app, layer: this.layer, lang: this.lang, state: () => this.state() });
    return {
      state: () => this.state(),
      // Localizar abre a busca do Painel de Navegação (Ctrl+F, como no Word); Substituir, a caixa flutuante
      find: (replace) => { if (!replace && this.nav) this.nav.open(true); else this.openFind(replace); },
      navPane: () => { this.nav?.toggle(); this.review?.place(); this.ruler?.schedule(); },
      navPaneOpen: () => !!this.nav?.isOpen,
      ruler: () => {
        const r = this.ruler;
        if (!r) return;
        r.show(!r.on);
        this.app.prefs.set('ruler', r.on ? '1' : '');
      },
      rulerOn: () => !!this.ruler?.on,
      gridlines: () => {
        const on = !this.ed.gridlinesShown();
        this.ed.showGridlines(on);
        this.app.prefs.set('gridlines', on ? '1' : '');
      },
      tabsDialog: () => { void tabsDialog(d()).then(() => this.after()); },
      comment: () => { void commentDialog(d()).then(() => this.after()); },
      link: () => { void hyperlinkDialog(this.refsEnv()).then(() => this.after()); },
      refsDialog: (kind) => { void refsDialog(this.refsEnv(), kind).then(() => this.after()); },
      tocDialog: (kind, scope) => { void tocDialog(this.tocEnv(), kind, scope).then(() => this.after()); },
      image: () => this.pickImage(),
      fontDialog: () => { void fontDialog(d(), this.families, () => this.ctl().textEffectsPane()).then(() => this.after()); },
      listDialog: (kind) => { void openListDialog(d(), this.families, kind).then(() => this.after()); },
      clipboard: (kind) => { void this.clipboardUI?.run(kind).then(() => this.after()); },
      findDialog: (tab) => {
        this.findDlg ??= new FindReplaceDialog({ ed: this.ed, app: this.app, layer: this.layer, lang: this.lang, after: () => this.after() });
        this.findDlg.open(tab);
      },
      textEffectsPane: () => { this.fxPane = openTextEffectsPane({ ed: this.ed, lang: this.lang, layer: this.layer, frame: () => this.docFrame(), after: () => this.after() }); this.after(); },
      paragraphDialog: () => { void paragraphDialog(d()).then(() => this.after()); },
      pageDialog: (tab) => { void pageDialog(d(), tab).then(() => this.after()); },
      textLayoutDialog: (kind) => {
        const dlg = kind === 'hyphenation' ? hyphenationDialog : manualHyphenationDialog;
        void dlg(d()).then(() => this.after());
      },
      columnsDialog: () => { void columnsDialog(d()).then(() => this.after()); },
      notesDialog: () => { void notesDialog(d()).then(() => this.after()); },
      convertNotesDialog: () => { void convertNotesDialog(d()).then(() => this.after()); },
      showNotes: () => { void showNotesDialog(d()).then(() => this.after()); },
      wordCount: () => wordCountDialog(d()),
      spelling: () => { void spellingDialog(d()).then(() => this.after()); },
      shortcuts: () => shortcutsDialog(d()),
      about: () => aboutDialog(d()),
      compare: () => { void this.compare(); },
      focusMode: () => this.toggleFocus(),
      inFocusMode: () => this.ed.classList.contains('uw-focus'),
      toolbarMode: () => this.mode(),
      setToolbarMode: (m) => {
        this.app.prefs.set('toolbar', m);
        this.ed.setAttribute('toolbar', m);
      },
      trackChanges: () => {
        void (async () => {
          if (!this.ed.isTrackingChanges() && !(await authorDialog(d()))) return;
          this.ed.toggleTrackChanges();
          this.flash(this.ed.isTrackingChanges() ? this.L.trackOn : this.L.trackOff);
          this.after();
        })();
      },
      reviewPane: (dir?: PaneDir) => {
        const r = this.review;
        if (!r) return;
        if (!dir && r.dir) r.close();
        else { r.close(); r.open(dir ?? 'vertical'); }
        this.app.prefs.set('reviewPane', r.dir ?? '');
        this.cards?.schedule();
      },
      reviewPaneOpen: () => this.review?.dir ?? false,
      toggleComments: () => {
        this.app.commentsVisible = !this.app.commentsVisible;
        this.app.prefs.set('comments', this.app.commentsVisible ? '1' : '0');
        this.cards?.render();
        this.review?.schedule();
      },
      requestFonts: () => this.requestFonts(),
      flash: (m) => this.flash(m),
      applyTheme: () => this.applyTheme(),
      stylesPane: () => this.styles?.togglePane(),
      stylesPaneOpen: () => !!this.styles?.paneOpen,
      styleInspector: () => this.styles?.toggleInspector(),
      inspectorOpen: () => !!this.styles?.inspectorOpen,
      newStyle: () => { void this.styles?.styleDialog('new'); },
      modifyStyle: () => { const c = this.ed.currentStyles(); void this.styles?.styleDialog('modify', c.character ?? c.paragraph); },
      tableDialog: (kind, arg) => { void tableDialog(d(), kind, arg).then(() => this.after()); },
      hfDialog: (kind) => {
        const dlg = { pageNumbers: pageNumberFormatDialog, dateTime: dateTimeDialog, alignTab: alignTabDialog, options: hfOptionsDialog }[kind];
        void dlg(d()).then(() => this.after());
      },
      pageBgDialog: (kind) => { void (kind === 'fill' ? pageFillDialog : watermarkDialog)(d()).then(() => this.after()); },
      pictureDialogOpen: (kind) => (kind === 'selection' ? !!this.pictures?.selectionOpen : kind === 'alt' ? !!this.pictures?.altOpen : kind.startsWith('format:') ? !!this.pictures?.formatOpen : false),
      pictureDialog: (kind) => {
        if (kind === 'alt') this.pictures?.toggleAlt();
        else if (kind === 'selection') this.pictures?.toggleSelection();
        else if (kind.startsWith('format:')) this.pictures?.toggleFormat(kind.slice(7) as 'line' | 'effects' | 'layout' | 'picture');
        else if (kind === 'compress') void pictureCompressDialog(d()).then(() => this.after());
        else void pictureLayoutDialog(d(), kind.slice(7) as 'position' | 'wrap' | 'size').then(() => this.after());
      },
    };
  }

  state(): ReturnType<UniversalWriteElement['getSelectionState']> {
    return (this.stateCache ??= this.ed.getSelectionState());
  }

  /** Paleta (destaque) e Escuro total; o claro/escuro é do elemento (color-scheme). */
  private applyTheme(): void {
    this.ed.setUiColorMode(this.app.chosenMode);
    applyTheme(this.ed, this.root, this.app.accent, this.app.mode, this.app.explicitAccent);
    hostOf(this.ed)?.setTitleTheme?.(this.ed.effectiveTheme === 'dark');
  }

  /** Depois de qualquer ação: foco de volta ao documento (se não abriu painel) e sincroniza. */
  private after(): void {
    if (this.ac.signal.aborted) return;
    const a = this.root.activeElement;
    const inLayer = !!a && this.layer.contains(a);
    const inBar = !!a && this.topEl.contains(a) && (a.tagName === 'INPUT');
    if (!isMenuOpen()) closePopover(); // grupo recolhido: fecha depois da ação, como no Word
    if (!inLayer && !inBar && !isMenuOpen()) this.ed.focusEditor();
    this.sync();
  }

  /** Um sync por quadro, venha de onde vier (seleção, eventos, ações). */
  sync(): void {
    if (this.raf || this.ac.signal.aborted) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.syncNow(); });
  }

  private raf = 0;

  private bindNarrow(): void {
    const { ed } = this;
    const ro = new ResizeObserver(() => this.onWidth());
    ro.observe(ed);
    this.ac.signal.addEventListener('abort', () => { ro.disconnect(); ed.classList.remove('uw-narrow'); });
    // zoom escolhido pela pessoa (não o da troca de visão) desliga o automático
    ed.addEventListener('uw-zoom', () => {
      if (!this.fitting && this.narrow && ed.getView() === this.fitView) this.autoFit = false;
    }, { signal: this.ac.signal });
    this.onWidth();
  }

  private onWidth(): void {
    const { ed } = this;
    const w = ed.clientWidth;
    const narrow = w > 0 && w < COMPACT_NARROW_WIDTH;
    if (narrow !== this.narrow) {
      const from = this.modes[this.narrow ? 'narrow' : 'wide'];
      from.view = ed.getView();
      from.zoom = this.narrow && this.autoFit ? 0 : ed.getZoom();
      this.narrow = narrow;
      ed.classList.toggle('uw-narrow', narrow);
      const to = this.modes[narrow ? 'narrow' : 'wide'];
      this.fitting = true;
      try {
        if (to.view && to.view !== ed.getView() && !this.app.comparing) ed.setView(to.view);
        if (to.zoom) ed.setZoom(to.zoom);
      } finally { this.fitting = false; }
      this.fitView = ed.getView();
      this.autoFit = narrow && !to.zoom;
    }
    this.fitWidth();
  }

  private fitWidth(): void {
    if (!this.narrow) return;
    const v = this.ed.getView();
    if (v !== this.fitView) { this.fitView = v; this.autoFit = true; }
    if (!this.autoFit) return;
    const z = v === 'print' ? this.ed.pageWidthZoom() : v === 'web' || v === 'draft' ? 1 : 0;
    if (!z || Math.abs(z - this.ed.getZoom()) < 0.01) return;
    this.fitting = true;
    try { this.ed.setZoom(z); } finally { this.fitting = false; }
  }

  private syncNow(): void {
    this.stateCache = null;
    this.fitWidth();
    this.app.bindHost();
    this.topEl.classList.toggle('uo-wco', !!hostOf(this.ed)?.windowControlsOverlay);
    if (this.protbar) this.protbar.hidden = !this.ed.isProtected();
    this.bar?.sync();
    this.status?.sync();
    this.styles?.sync();
    this.pictures?.sync();
    this.clipboardUI?.sync();
    this.fxPane?.sync();
    this.review?.place();
    this.nav?.schedule();
    this.ruler?.schedule();
    this.scrolledTo = this.ed.scrollTop;
  }

  /** Área do documento entre as barras (os painéis acoplam nela — Estilos à direita, sem
   *  cobrir a rolagem; Revisão à esquerda ou embaixo). */
  /** Área do documento sem os painéis da esquerda que vêm antes: a Revisão
   *  vertical fica à direita da Navegação; a régua vertical, depois das duas. */
  private leftFrame(kind: 'review' | 'ruler'): DOMRect {
    const r = this.docFrame();
    let x = r.left;
    if (this.nav?.isOpen) x += 300;
    if (kind === 'ruler' && this.review?.dir === 'vertical') x += 300;
    return new DOMRect(x, r.top, Math.max(0, r.right - x), r.height);
  }

  /** Uma linha de barras veio, ou foi, com o cursor numa tabela: o texto fica onde está na tela. Só o que a linha nova cobriria do
   *  lugar do cursor desce, o bastante para ele continuar à vista. */
  private barGrew(by: number): void {
    const { ed } = this;
    // o navegador pode já ter feito isso (a âncora de rolagem do Chrome, que não vale com o documento no topo)
    const before = this.scrolledTo;
    // o campo que segue o cursor ainda está onde o texto estava
    const caret = (this.root.querySelector('.proxy')?.getBoundingClientRect().top ?? 0) + ed.scrollTop - before, bar = this.topEl.getBoundingClientRect().bottom;
    const under = by > 0 && caret >= bar - by ? Math.min(by, Math.max(0, bar + 8 - caret)) : 0;
    ed.scrollTop = before + by - under;
    this.scrolledTo = ed.scrollTop;
  }
  /** a rolagem de antes de a barra mudar de altura */
  private scrolledTo = 0;

  /** Onde a ribbon desenhada pode abrir menus e deixar barras soltas: do topo dela até a barra de status. */
  private barArea(): DOMRect {
    const r = this.ed.getBoundingClientRect();
    const top = this.topEl.getBoundingClientRect().top, bot = this.bottomEl.getBoundingClientRect();
    return new DOMRect(r.left + this.ed.clientLeft, top, this.ed.clientWidth, Math.max(0, (bot.height ? bot.top : r.bottom) - top));
  }

  private docFrame(): DOMRect {
    const r = this.ed.getBoundingClientRect();
    const top = this.topEl.getBoundingClientRect(), bot = this.bottomEl.getBoundingClientRect();
    const t = top.height ? top.bottom : r.top;
    const b = bot.height ? bot.top : r.bottom;
    // sem os painéis laterais do hospedeiro (slot side/side-start): os do editor acoplam ao lado deles
    const side = typeof this.ed.sidePanelWidths === 'function' ? this.ed.sidePanelWidths() : { start: 0, end: 0 };
    const left = r.left + this.ed.clientLeft + side.start;
    const right = r.left + this.ed.clientLeft + this.ed.clientWidth - side.end;
    return new DOMRect(left, t, Math.max(0, right - left), b - t);
  }

  flash(msg: string): void {
    if (this.status) this.status.flash(msg);
    else if (msg) showToast(this.layer, msg);
  }

  relook(): void { this.bar?.relayout(); }

  /** Faixa de aviso na barra atual (sem `topbar` não há onde mostrar). */
  setNotice(notice: { el: HTMLElement; tone: BarNoticeTone } | null): void {
    this.bar?.setNotice(notice?.el ?? null, notice?.tone);
  }

  destroy(): void {
    this.ac.abort();
    cancelAnimationFrame(this.raf);
    closeMenus();
    closePopover();
    // diálogos abertos resolvem como cancelados ANTES de a camada sumir
    closeDialogs(this.layer);
    this.styles?.close();
    this.bar?.destroy();
    this.cards?.destroy();
    this.review?.destroy();
    this.nav?.destroy();
    this.ruler?.destroy();
    this.layer.replaceChildren();
    this.root.querySelector('.uw-compare')?.remove();
    this.topEl.classList.remove('uo-wco');
    this.topEl.replaceChildren();
    this.bottomEl.replaceChildren();
    this.ed.classList.remove('uw-comparing', 'uw-focus');
    if (this.app.ui?.layer === this.layer) this.app.detach();
  }

  // ───── Modo Protegido ─────
  private makeProtectedBar(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'uw-protbar';
    el.setAttribute('part', 'protected-bar');
    el.setAttribute('role', 'alert');
    el.innerHTML = `<svg class="uo-ic" viewBox="0 -960 960 960" aria-hidden="true"><path d="M480-81q-7 0-13-1t-12-3q-135-45-215-166.5T160-516v-189q0-25 14.5-45t37.5-29l240-90q14-5 28-5t28 5l240 90q23 9 37.5 29t14.5 45v189q0 143-80 264.5T505-85q-6 2-12 3t-13 1Z"/></svg>
`;
    // texto e botão por createElement (sem depender do parser do innerHTML)
    const span = document.createElement('span');
    const title = document.createElement('b');
    title.textContent = this.L.protectedTitle;
    span.append(title, ' — ', this.L.protectedText);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uo-pill';
    b.dataset['a'] = 'enableEditing';
    b.textContent = this.L.enableEditing;
    el.append(span, b);
    b.addEventListener('click', () => { this.app.enableEditing(); this.after(); });
    el.hidden = true;
    return el;
  }

  // ───── localizar ─────
  private openFind(replace: boolean): void {
    this.ctl().findDialog(replace ? 'replace' : 'find');
  }
  private findDlg: FindReplaceDialog | null = null;

  // ───── imagem ─────
  private pickImage(): void {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/bmp' });
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      if (!f) return;
      const ext = ({ 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp' } as Record<string, string>)[f.type] ?? 'png';
      await this.ed.insertImage(new Uint8Array(await f.arrayBuffer()), ext);
      this.after();
    });
    input.click();
  }

  // ───── fontes instaladas (Local Font Access, Chromium) ─────
  private requestFonts(): void {
    if (this.fontAsked || this.ed.hasHostSystemFonts()) return;
    this.fontAsked = true;
    void this.ed.requestSystemFonts().then(async (ok) => {
      this.families = await this.ed.listAvailableFonts();
      if (!ok) return;
      this.flash(this.L.fontAccessOk(this.families.length));
    });
  }

  // ───── foco ─────
  private toggleFocus(): void {
    const ed = this.ed;
    if (ed.classList.contains('uw-focus')) {
      ed.classList.remove('uw-focus');
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    } else {
      ed.classList.add('uw-focus');
      void ed.requestFullscreen?.().catch(() => { /* bloqueado (iframe) — fica só sem as barras */ });
    }
    this.after();
  }

  // ───── comparar ─────
  private closeCompare: (() => void) | null = null;

  private async compare(): Promise<void> {
    const other = await this.app.pickForCompare();
    if (!other) return;
    let current: Uint8Array;
    try { current = this.ed.saveDocx(); } catch { this.flash(`⚠ ${this.L.stillLoading}`); return; }
    await import('@universal-office/compare');
    let box = this.root.querySelector<HTMLElement>('.uw-compare');
    if (!box) {
      box = document.createElement('div');
      box.className = 'uw-compare';
      box.setAttribute('part', 'compare');
      for (const t of ['mousedown', 'dblclick', 'contextmenu', 'keydown', 'wheel'] as const) {
        box.addEventListener(t, (e) => e.stopPropagation(), { passive: t === 'wheel' });
      }
      // Esc fecha a comparação também com o foco dentro do diff
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !e.defaultPrevented && !isMenuOpen()) { e.preventDefault(); this.closeCompare?.(); }
      });
      const wd = document.createElement('universal-write-diff');
      wd.setAttribute('lang', this.lang);
      wd.style.cssText = 'flex:1;min-height:0;display:flex';
      box.appendChild(wd);
      // logo depois das páginas: ocupa o lugar delas entre as barras
      this.root.querySelector('.pages')?.after(box);
    }
    const wd = box.firstElementChild as HTMLElement & {
      loadPair(a: Uint8Array, b: Uint8Array, o: { leftLabel: string; rightLabel: string }): Promise<void>;
    };
    const fit = (): void => {
      const h = this.ed.clientHeight - this.topEl.offsetHeight - this.bottomEl.offsetHeight;
      box!.style.height = `${Math.max(200, h)}px`;
    };
    const close = (): void => {
      this.closeCompare = null;
      this.app.comparing = false;
      this.ed.classList.remove('uw-comparing');
      ro.disconnect();
      this.after();
    };
    this.closeCompare = close;
    const ro = new ResizeObserver(fit);
    this.ac.signal.addEventListener('abort', () => ro.disconnect());
    try {
      // wave B (W5): the compare package diffs on the Rust engine (`uo-compare.wasm`) for both editor engines; an unreadable
      // file rejects (`CompareError`)
      await wd.loadPair(current, other.bytes, { leftLabel: this.L.compareCurrent(this.app.docName), rightLabel: other.name });
    } catch {
      this.flash(`⚠ ${this.L.notValidDocx(other.name)}`);
      return;
    }
    wd.addEventListener('close-request', close, { once: true, signal: this.ac.signal });
    wd.addEventListener('ready', (e) => {
      this.flash(this.L.compareStats((e as CustomEvent<{ stats: { inserted: number; deleted: number; changed: number; formatOnly: number } }>).detail.stats));
    }, { once: true, signal: this.ac.signal });
    this.app.comparing = true;
    this.ed.classList.add('uw-comparing');
    this.ed.scrollTop = 0;
    ro.observe(this.ed);
    fit();
    this.sync();
  }

  // ───── eventos ─────
  private bindEvents(): void {
    const { ed } = this;
    const signal = this.ac.signal;
    const resync = (): void => this.sync();
    // uw-zoom e uw-change o próprio elemento já repassa (chromeSync)
    for (const t of ['uw-hfmode', 'uw-cellmode', 'uw-tbmode', 'uw-protected', 'uw-ready', 'uw-styles-change']) {
      ed.addEventListener(t, resync, { signal });
    }
    // página atual enquanto rola
    let tick = false;
    ed.addEventListener('scroll', () => { this.scrolledTo = ed.scrollTop; this.ruler?.schedule(); }, { signal, passive: true });
    ed.addEventListener('scroll', () => {
      if (tick || !this.status) return;
      tick = true;
      setTimeout(() => { tick = false; this.status?.sync(); }, 150);
    }, { signal, passive: true });
    if (this.cards) {
      const cards = this.cards;
      // uw-protected sai a cada carga de documento
      for (const t of ['uw-comments-changed', 'uw-change', 'uw-zoom', 'uw-ready', 'uw-protected', 'uw-markup', 'uw-revisions-changed']) ed.addEventListener(t, () => cards.schedule(), { signal });
      const review = this.review;
      if (review) for (const t of ['uw-comments-changed', 'uw-change', 'uw-ready', 'uw-protected', 'uw-markup', 'uw-revisions-changed', 'uw-track-changes']) ed.addEventListener(t, () => review.schedule(), { signal });
      const nav = this.nav;
      if (nav) for (const t of ['uw-change', 'uw-ready', 'uw-protected', 'uw-styles-change', 'uw-markup']) ed.addEventListener(t, () => nav.schedule(true), { signal });
      const cro = new ResizeObserver(() => cards.schedule());
      cro.observe(ed);
      signal.addEventListener('abort', () => cro.disconnect());
      ed.addEventListener('uw-comment-click', ((e: CustomEvent<{ ids: number[] }>) => {
        this.app.activeCommentIds = e.detail.ids;
        cards.render();
        this.sync();
      }) as EventListener, { signal });
    }
    // painéis laterais: a área entre as barras muda (guia da ribbon, barra recolhida, janela)
    const pro = new ResizeObserver(() => { this.review?.place(); this.styles?.sync(); this.nav?.place(); this.ruler?.schedule(); });
    for (const t of [this.topEl, this.bottomEl, ed]) pro.observe(t);
    // painel lateral do hospedeiro aberto/fechado: as páginas recentralizam (régua e painéis acompanham)
    const pages = this.root.querySelector('.pages');
    if (pages) pro.observe(pages);
    signal.addEventListener('abort', () => pro.disconnect());
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && ed.classList.contains('uw-focus')) { ed.classList.remove('uw-focus'); this.sync(); }
    }, { signal });
  }

  /** Recursos de documento só com a barra superior: atalhos, contexto, arrastar e soltar. */
  private bindDocumentFeatures(): void {
    const { ed } = this;
    const signal = this.ac.signal;
    const byShortcut = new Map<string, string>();
    for (const id of this.reg.ids()) {
      const sc = this.reg.get(id)!.shortcut;
      if (sc && !EDITOR_KEYS.has(sc)) byShortcut.set(sc, id);
    }
    const run = (e: KeyboardEvent, id: string): void => {
      e.preventDefault();
      e.stopPropagation();
      void this.reg.run(id);
    };
    ed.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      // painel lateral do hospedeiro: as teclas são dele — só os atalhos de app (abrir,
      // salvar, imprimir, localizar) valem lá, como num campo da própria barra
      const inSide = !!ed.isSidePanelEvent?.(e);
      if (e.key === 'Escape' && this.app.comparing && !inSide) { e.preventDefault(); this.closeCompare?.(); return; }
      const id = byShortcut.get(comboOf(e));
      if (!id || !this.reg.supported(id)) return;
      if (inSide && !APP_SHORTCUTS.has(id)) return;
      // num campo da própria barra (título, tamanho da fonte) só os atalhos de app
      if (isField(e.composedPath()[0]) && !APP_SHORTCUTS.has(id)) return;
      run(e, id);
    }, { signal });
    ed.addEventListener('focusin', () => { lastFocused = new WeakRef(ed); }, { signal });
    // atalhos de APP com o foco fora do elemento (corpo da página): só se este é
    // o último <universal-write> focado (ou o único com topbar), e nunca em
    // campos de outros elementos
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      const path = e.composedPath();
      if (path.some((n) => n instanceof HTMLElement && n.localName === 'universal-write')) return;
      if (isField(path[0])) return;
      const id = byShortcut.get(comboOf(e));
      if (!id || !APP_SHORTCUTS.has(id) || !this.reg.supported(id)) return;
      const last = lastFocused?.deref();
      const mine = last?.isConnected ? last === ed : document.querySelectorAll('universal-write[topbar]').length === 1;
      if (mine) run(e, id);
    }, { signal });

    // sumário: a pergunta de Atualizar (aba do controle, F9) e o menu da aba (a galeria)
    ed.addEventListener('uw-toc-update', ((e: CustomEvent<{ scope: 'caret' | 'selection' }>) => {
      e.preventDefault();
      void tocDialog(this.tocEnv(), 'update', e.detail.scope).then(() => this.after());
    }) as EventListener, { signal });
    ed.addEventListener('uw-toc-menu', ((e: CustomEvent<{ x: number; y: number }>) => {
      const env: WidgetEnv = { ed, app: this.app, ctl: this.ctl(), root: this.root, ...(this.styles ? { styles: this.styles } : {}) };
      openMenu(tocGalleryMenu(env, this.ctx), { x: e.detail.x, y: e.detail.y }, { lang: this.lang, registry: this.reg, layer: this.layer, onClose: () => this.after() });
    }) as EventListener, { signal });

    // menu de contexto
    ed.addEventListener('contextmenu', (e) => {
      if (e.composedPath().some((n) => n === this.topEl || n === this.bottomEl || n === this.layer)) return;
      if (ed.isSidePanelEvent?.(e)) return;
      if (this.app.comparing) return;
      e.preventDefault();
      const at = { x: e.clientX, y: e.clientY };
      // imagem selecionada (clique direito nela): o menu da imagem, como o Word
      if (typeof ed.selectedImage === 'function' && ed.selectedImage()) {
        openMenu(pictureContextItems(), at, { lang: this.lang, registry: this.reg, layer: this.layer, onClose: () => this.after() });
        return;
      }
      // forma/caixa selecionada (não o texto dela): o menu da forma
      const shp = typeof ed.selectedShape === 'function' ? ed.selectedShape() : null;
      if (shp && !shp.editingText) {
        openMenu(shapeContextItems(), at, { lang: this.lang, registry: this.reg, layer: this.layer, onClose: () => this.after() });
        return;
      }
      const items: MenuEntry[] = ['cut', 'copy', 'paste', 'pastePlain', '-', ...(ed.getTableState() ? tableContextItems() : []), 'bold', 'italic', 'underline', '-',
        'link', 'comment', '-', 'list:bullet', 'list:decimal', ...listContextItems(ed), '-', 'find', 'selectAll'];
      // dentro de uma nota: ir para a referência, converter e as opções (como o Word)
      const noteItems: MenuEntry[] = ed.editingNote() ? ['note:goRef', 'note:toEndnote', 'note:toFootnote', 'dlg:notes', '-'] : [];
      const open = (pre: MenuEntry[]): void => {
        openMenu([...pre, ...noteItems, ...items], at, { lang: this.lang, registry: this.reg, layer: this.layer, onClose: () => this.after() });
      };
      // revisão sob o clique: Aceitar/Rejeitar no topo, como o Word
      const rv = typeof ed.revisionAtCaret === 'function' ? ed.revisionAtCaret() : null;
      const revItems: MenuEntry[] = rv ? (() => {
        const k = rv.move ? this.L.kMove : rv.kind === 'insert' ? this.L.kInsertion : rv.kind === 'delete' ? this.L.kDeletion : this.L.kFormat;
        return [
          { icon: 'check_circle', label: this.L.acceptAt(k), onClick: () => { ed.acceptRevisionAt(rv.index); this.after(); } },
          { icon: 'cancel', label: this.L.rejectAt(k), onClick: () => { ed.rejectRevisionAt(rv.index); this.after(); } },
          '-',
        ];
      })() : [];
      // palavra errada sob o clique: sugestões no topo, como o Word
      const m = ed.spellingAtCaret();
      if (!m) { open(revItems); return; }
      void ed.spellingSuggestions(m).then((sug) => {
        const pre: MenuEntry[] = sug.length
          ? sug.map((s): MenuEntry => ({ label: s, onClick: () => { ed.replaceSpelling(m, s); this.after(); } }))
          : [{ label: { en: '(no suggestions)', pt: '(sem sugestões)', es: '(sin sugerencias)' }, disabled: true }];
        open([...pre, '-',
          { icon: 'visibility_off', label: { en: 'Ignore All', pt: 'Ignorar tudo', es: 'Omitir todo' }, onClick: () => ed.ignoreSpelling(m.word) },
          { icon: 'library_add', label: { en: 'Add to Dictionary', pt: 'Adicionar ao dicionário', es: 'Agregar al diccionario' }, onClick: () => { void ed.addToDictionary(m.word); } },
          '-', ...revItems]);
      }, () => open(revItems));
    }, { signal });

    // arrastar e soltar um .docx/.odt para abrir
    const overlay = document.createElement('div');
    overlay.className = 'uw-drop';
    overlay.hidden = true;
    overlay.textContent = this.L.dropHere;
    this.layer.appendChild(overlay);
    let depth = 0;
    const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types?.includes('Files');
    // o aviso "solte o .docx" só quando o editor abriria o arquivo: não com nofiledrop
    // (o hospedeiro cuida, uw-file-drop) nem quando tudo que vem são imagens (entram no texto)
    const opensDoc = (e: DragEvent): boolean => {
      if (ed.fileDropDisabled) return false;
      const items = Array.from(e.dataTransfer?.items ?? []);
      return !items.length || !items.every((it) => it.kind === 'file' && it.type.startsWith('image/'));
    };
    ed.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; overlay.hidden = !opensDoc(e); }, { signal });
    ed.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; if (--depth <= 0) { depth = 0; overlay.hidden = true; } }, { signal });
    ed.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); }, { signal });
    ed.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      overlay.hidden = true;
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      void (async () => {
        const bytes = new Uint8Array(await f.arrayBuffer());
        // .docx/.odt/.doc pela extensão ou pelo conteúdo (ZIP "PK" / OLE)
        const ok = /\.(docx|odt|doc)$/i.test(f.name) || (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);
        if (!ok) { this.flash(`⚠ ${this.L.notDoc(f.name)}`); return; }
        await this.app.openFile(f);
        this.sync();
      })();
    }, { signal });
  }
}

const chromes = new WeakMap<UniversalWriteElement, WriteChrome>();

export function setupChrome(
  editor: UniversalWriteElement,
  topbarEl: HTMLElement,
  bottombarEl: HTMLElement,
  opts: ChromeOptions,
): ChromeHandle {
  chromes.get(editor)?.destroy();
  const c = new WriteChrome(editor, topbarEl, bottombarEl, opts);
  chromes.set(editor, c);
  return { sync: () => c.sync(), setNotice: (n) => c.setNotice(n), look: () => c.relook() };
}

/** Desmonta as barras (usado quando topbar e bottombar saem). */
export function teardownChrome(editor: UniversalWriteElement): void {
  chromes.get(editor)?.destroy();
  chromes.delete(editor);
}
