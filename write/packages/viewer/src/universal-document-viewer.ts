import {
  DocxPackage, readFullDocument, readEmbeddedFonts, isWordBinary, convertDocToDocx, documentCustomInlines, documentLinks,
  type CustomInline, type DocumentLink, type FullDocument, type InlineImage, type Paragraph,
} from '@universal-office/docx-core';
import { FontResolver } from '@universal-office/fonts';
import { SfntFont, loadHyphenation } from '@universal-office/docx-layout';
import {
  layoutDocument, renderPdf, withEmbeddedFonts, documentHyphenationLanguages, paintItems, paintPageBackground, paragraphAtPath,
  paintCustomInlines, runBoxes, pdfNavigation,
  type LayoutOptions, type LayoutResult, type EnginePaintEnv, type InlineRenderer, type RunBox,
} from '@universal-office/docx-layout';
import { LiveRegion, PluginRegistry, ColorSchemeWatcher, forceColorScheme, themeMode, type ColorScheme, type ProgressStep } from '@universal-office/ui';
import { onBrowserLangChange, uiLang, type UiLang } from '@universal-office/ui';
import { ViewerFonts } from './fonts.js';
import { decodeImage, PX_PER_TWIP } from './image-decode.js';
import type { RustInlineBox, RustSession } from './rust-engine.js';
import type { DecodedLayout } from '@universal-office/write-engine';
import { collectAnnotations, levelResolver, type Annotations } from './annotations.js';
import { fillTextLayer, TEXT_LAYER_CSS } from './text-layer.js';
import { webDocument, webPageHeight, readPagesPerView, VIEW_MODES, type ViewMode } from './views.js';
import type { UniversalDocumentViewerPlugin, ViewerInlineClickDetail, ViewerLinkClickDetail } from './plugins.js';
import {
  DocumentControls, CONTROL_ITEMS, CONTROLS_CSS, PROGRESS_COLOR, labelsFor,
  type ControlsHost, type ControlItem, type ZoomSpec, type Labels,
} from './controls.js';

/** Esquemas que o viewer abre sozinho (o resto só pelo hospedeiro, no udv-link-click). */
const SAFE_LINK = /^(https?:|mailto:)/i;

/** De onde vem o motor Rust (`UniversalDocumentViewerElement.configureEngine`): o .wasm (bytes, URL ou Response) ou o build wasm2js. */
export interface EngineSource {
  wasm?: Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;
  js?: string | URL;
  engine?: 'auto' | 'wasm' | 'js';
  /** o conversor de .doc (`uo-doc.wasm`), carregado só quando um .doc é aberto; sem ele, `chunks/uo-doc.wasm` do pacote */
  doc?: Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;
}

/** A assinatura de um Compound File (`D0 CF 11 E0 A1 B1 1A E1`): o .doc do motor Rust (o TS pergunta ao `isWordBinary`). */
const isCompoundFile = (b: Uint8Array): boolean =>
  b.length >= 8 && [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((v, i) => b[i] === v);

/** Caixa de um link/inline na página (twips): a do motor TS traz a execução (`run`); a do motor Rust, o texto dela (links) ou o que o renderer lê (inlines: `RustInlineBox`). */
interface Box<T> { page: number; x: number; y: number; w: number; h: number; value: T; run?: { text: string } }

/** Mesmas opções de layout do editor (ENGINE_LAYOUT_OPTS em universal-write.ts). */
const LAYOUT_OPTS: LayoutOptions = { hyphenationLanguages: ['pt-BR', 'en', 'es'] };
/** Sem o atributo `fonts`: o pacote de fontes (`@universal-office/font-files`) ao
 *  lado deste no mesmo escopo — `node_modules/@universal-office/font-files/`, ou a
 *  pasta irmã quando o host copia cada pacote para `<base>/<pacote>/`. Sem fontes o
 *  motor não tem arquivo para medir, a página fica em branco e o PDF/impressão
 *  falham. Origem blob:/data: não resolve URL relativa: sem base. */
const PACKAGE_FONTS = ((): string | null => {
  try { return new URL('../font-files', import.meta.url).href; } catch { return null; }
})();
const hyphenationLangs = (full: FullDocument): string[] =>
  documentHyphenationLanguages(full).filter((l) => {
    const x = l.toLowerCase();
    return LAYOUT_OPTS.hyphenationLanguages!.some((y) => { const z = y.toLowerCase(); return x === z || x.startsWith(`${z}-`); });
  });

/** Altura máxima (px CSS) de cada faixa de pintura: o canvas tem limite de tamanho
 *  e a folha do Layout da Web pode ter dezenas de milhares de px. */
const TILE_PX = 2048;
/** Larguras dos painéis: navegação (índice/páginas) à esquerda, comentários à direita. */
const NAV_W = 232;
const COMMENTS_W = 300;
/** Largura mínima que sobra para as páginas com os painéis ao lado; abaixo disso eles flutuam sobre elas. */
const MIN_PAGES_W = 360;
/** Espaço entre as páginas lado a lado no Modo de Leitura (px). */
const READ_GAP = 24;
const PANEL_BG = 'var(--udv-panel-bg, var(--udv-bg))';
const HIGHLIGHT = 'rgba(255, 187, 0, 0.28)';
const HIGHLIGHT_ACTIVE = 'rgba(255, 170, 0, 0.55)';

const CSS = `
/* Claro/escuro pelo color-scheme do CONTEXTO (herdado; theme="light|dark" força):
   cores pelos tokens --u-color-* do @universal-material, com light-dark() de recuo.
   UMA cor de fundo (--udv-background, padrão --u-color-surface-container-low)
   para a mesa, os painéis e a barra; só a página é branca (o papel do documento). */
:host {
  display: block; position: relative; contain: content;
  --udv-bg: var(--udv-background, var(--uo-background, var(--u-color-surface-container-low, light-dark(#f5f3f7, #1b1b1f))));
  --udv-ink: var(--u-color-on-surface, light-dark(#1b1b1f, #e3e2e6));
  --udv-ink-2: var(--u-color-on-surface-variant, light-dark(#44474f, #c4c6d0));
  --udv-line: var(--u-color-outline-variant, light-dark(#c4c6d0, #44474f));
  --udv-hover: light-dark(rgba(0,0,0,.06), rgba(255,255,255,.08));
  --udv-active: light-dark(rgba(0,0,0,.1), rgba(255,255,255,.16));
  --udv-card: light-dark(var(--u-color-surface-container-lowest, #fff), var(--u-color-surface-container-high, #292a2d));
}
.udv-wrap { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--udv-bg); color: var(--udv-ink); }
/* painéis laterais do hospedeiro (slot="side" / slot="side-start"): ao lado da área das
   páginas (com a barra de controles dela), na altura toda, rolando sozinhos; a área das
   páginas encolhe e recentraliza. Vazio ou oculto não ocupa espaço. */
.udv-shell { display: flex; width: 100%; height: 100%; }
.udv-shell > .udv-wrap { flex: 1 1 0; min-width: 0; width: auto; }
.udv-side {
  flex: none; display: flex; flex-direction: column; height: 100%; box-sizing: border-box;
  overflow: auto; overscroll-behavior: contain; background: var(--udv-bg); color: var(--udv-ink);
}
::slotted(*) { flex: 1 1 auto; min-height: 0; }
@media print { .udv-side { display: none !important; } }
.udv-wrap.udv-web { background: var(--udv-web-background, #fff); }
.udv-wrap.udv-over-link .udv-page, .udv-wrap.udv-over-link .udv-page * { cursor: pointer; }
.udv-scroll {
  position: absolute; inset: 0; overflow: auto; outline: none; scrollbar-width: thin;
  padding: var(--udv-page-gap, 16px) 0 calc(var(--uoc-s) * 3.9);
  box-sizing: border-box;
}
.udv-page {
  position: relative; margin: 0 auto var(--udv-page-gap, 16px); background: #fff;
  box-shadow: 0 1px 3px light-dark(rgba(0,0,0,.2), rgba(0,0,0,.45));
}
.udv-tile { position: absolute; left: 0; right: 0; overflow: hidden; }
.udv-tile canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }
.udv-web .udv-scroll { padding: 0 0 calc(var(--uoc-s) * 3.9); }
.udv-web .udv-page { margin: 0 auto; box-shadow: none; }
.udv-read .udv-scroll { display: flex; align-items: center; justify-content: center; gap: ${READ_GAP}px; overflow: hidden; padding: 12px; }
.udv-read .udv-page { margin: 0; flex: none; }
.udv-page[data-off] { display: none; }
.udv-nav, .udv-comments {
  position: absolute; top: 0; bottom: 0; box-sizing: border-box; background: ${PANEL_BG};
  color: var(--udv-ink); font: 13px/1.4 system-ui, "Segoe UI", sans-serif;
}
.udv-nav { left: 0; width: ${NAV_W}px; display: flex; flex-direction: column; border-right: 1px solid var(--udv-line); }
.udv-nav[hidden], .udv-comments[hidden], .udv-nav [hidden] { display: none; }
.udv-tabs { display: flex; gap: 2px; padding: 8px 8px 0; border-bottom: 1px solid var(--udv-line); flex: none; }
.udv-tab { all: unset; cursor: pointer; padding: 6px 10px; color: var(--udv-ink-2); border-bottom: 2px solid transparent; }
.udv-tab:hover { color: var(--udv-ink); }
.udv-tab[aria-selected="true"] { color: var(--udv-ink); border-bottom-color: ${PROGRESS_COLOR}; }
.udv-tab:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: -2px; }
.udv-thumbs, .udv-outline { position: relative; flex: 1; overflow: auto; padding: 12px 0 calc(var(--uoc-s) * 3.9); scrollbar-width: thin; }
.udv-outline button {
  all: unset; box-sizing: border-box; display: block; width: calc(100% - 12px); margin: 0 6px; cursor: pointer;
  padding: 5px 10px; border-radius: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--udv-ink-2);
}
.udv-outline button[data-level="1"] { font-weight: 600; color: var(--udv-ink); }
.udv-outline button:hover { background: var(--udv-hover); }
.udv-outline button[aria-current="true"] { background: var(--udv-active); color: var(--udv-ink); }
.udv-outline button:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: -2px; }
.udv-empty { color: var(--udv-ink-2); padding: 8px 14px; }
.udv-comments { right: 0; width: ${COMMENTS_W}px; overflow: auto; padding: 12px 12px calc(var(--uoc-s) * 3.9); scrollbar-width: thin; border-left: 1px solid var(--udv-line); }
.udv-comments h2 { font: 600 13px/1.4 system-ui, "Segoe UI", sans-serif; margin: 0 2px 10px; color: var(--udv-ink); }
.udv-comment {
  all: unset; display: block; box-sizing: border-box; width: 100%; cursor: pointer; margin: 0 0 8px;
  padding: 10px 12px; border-radius: 8px; background: var(--udv-card); outline: 1px solid var(--udv-line); outline-offset: -1px;
  border-left: 3px solid var(--udv-comment-highlight, #f5b400);
}
.udv-comment:hover { background: color-mix(in srgb, var(--udv-card) 94%, var(--udv-ink)); }
.udv-comment[aria-current="true"] { background: color-mix(in srgb, var(--udv-card) 88%, var(--udv-ink)); }
.udv-comment:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: 1px; }
.udv-comment strong { display: block; font-weight: 600; margin-bottom: 3px; color: var(--udv-ink); }
.udv-comment span { display: block; white-space: pre-wrap; overflow-wrap: anywhere; }
.udv-comment small { display: block; margin-top: 6px; color: var(--udv-ink-2); }
.udv-thumb {
  all: unset; display: block; position: relative; margin: 0 auto 4px; cursor: pointer; background: #fff;
  outline: 2px solid transparent; outline-offset: 2px; box-shadow: 0 0 0 1px var(--udv-line);
}
.udv-thumb canvas { display: block; width: 100%; height: 100%; }
.udv-thumb[aria-current="true"] { outline-color: ${PROGRESS_COLOR}; }
.udv-thumb:focus-visible { outline-color: var(--uoc-c); }
.udv-thumb + span { display: block; text-align: center; color: var(--udv-ink-2); font: 11px/1.4 system-ui, sans-serif; margin: 0 0 10px; }
.udv-scroll:focus-visible { outline: 2px solid var(--udv-focus-color, var(--uo-focus-color, var(--u-color-primary, light-dark(#005bc0, #adc7ff)))); outline-offset: -3px; }
.udv-msg { position: absolute; inset: 0; display: grid; place-items: center; color: var(--udv-ink-2); font: 14px system-ui, sans-serif; pointer-events: none; }
` + TEXT_LAYER_CSS + CONTROLS_CSS;

/** Faixa de uma página: canvas + camada de texto, de [top, top+h) px CSS. */
interface Tile { div: HTMLDivElement; canvas: HTMLCanvasElement; text: HTMLDivElement; top: number; h: number }

/**
 * <universal-document-viewer> — visualização pura de .docx (e .doc), com a
 * MESMA paginação e pintura do editor e do PDF: o motor @universal-office/docx-layout
 * diagrama, `paintItems` pinta cada página em faixas de canvas (só as visíveis).
 *
 * Modos de exibição (atributo `view`, como no Word): `print` (Layout de
 * Impressão, padrão), `read` (Modo de Leitura: páginas lado a lado, ← →) e
 * `web` (Layout da Web: o texto refeito na largura do viewer, sem folhas).
 *
 * Texto selecionável por padrão (camada de texto invisível sobre o canvas:
 * selecionar, copiar, Ctrl+F); `noselect` desliga.
 *
 * Controles no mesmo modelo do <universal-slides-viewer>: visíveis por
 * padrão, `nocontrols` desliga todos, `no<item>` tira um a um (nav, counter,
 * outline, thumbnails, comments, zoom, view, download, downloadpdf, print, fullscreen,
 * progress).
 *
 * Painéis: navegação à esquerda (abas Índice — os títulos do documento, pelo
 * nível de estrutura — e Páginas) e Comentários à direita (o trecho comentado
 * fica destacado na página enquanto o painel está aberto; clicar nele ou no
 * cartão seleciona o comentário).
 *
 * API: atributos `src`, `fonts` (base dos arquivos de fonte), `view`, `zoom`
 * (`page-width` | `page-fit` | percentual), `noselect`, `nocontrols`, `no<item>`;
 * `loadDocx(bytes)`, `getPageCount()`, `getPageIndex()`, `goToPage(i)`,
 * `getView()`, `setView(v)`, `setZoom(z)`, `getZoom()`, `print()`, `download()`, `downloadPdf()`,
 * `toggleFullscreen()`, `exportPdf()`, `getHeadings()` (índice: nível, texto,
 * página), `goToHeading(i)`, `getHeadingIndex()`, `getComments()`,
 * `selectComment(id)`.
 * Eventos: `udv-loaded`, `udv-page`, `udv-view`, `udv-heading` (título atual),
 * `udv-zoom`, `udv-comment`, `udv-error`, `udv-download`, `udv-download-pdf` e `udv-print`
 * (canceláveis: o host trata).
 */
export class UniversalDocumentViewerElement extends HTMLElement {
  private readonly root = this.attachShadow({ mode: 'open' });
  private readonly wrap = document.createElement('div');
  /** área do viewer + painéis laterais do hospedeiro (light DOM: slot="side-start" / slot="side") */
  private readonly shell = document.createElement('div');
  private readonly scroller = document.createElement('div');
  private readonly nav = document.createElement('div');
  private readonly tabOutline = document.createElement('button');
  private readonly tabPages = document.createElement('button');
  private readonly outlineEl = document.createElement('div');
  private readonly thumbs = document.createElement('div');
  private readonly commentsEl = document.createElement('div');
  private readonly msg = document.createElement('div');
  private readonly controls: DocumentControls;
  /** anúncios para leitores de tela (página, modo, zoom, título) */
  private readonly live = new LiveRegion();
  private levelOf: (p: Paragraph) => number | undefined = () => undefined;
  private readonly fonts = new ViewerFonts(FontResolver.shared(), () => this.repaintAll());

  private fileBytes: Uint8Array | null = null;
  private full: FullDocument | null = null;
  private pkg: DocxPackage | null = null;
  private embedded: ReturnType<typeof readEmbeddedFonts> = [];
  /** layout em exibição (o do modo atual) e o de impressão (PDF/impressão em qualquer modo) */
  private layout: LayoutResult | DecodedLayout | null = null;
  private printLayoutCache: LayoutResult | DecodedLayout | null = null;
  /** engine="rust": a sessão do motor (carregada sob demanda) e o módulo que a define */
  private rust: RustSession | null = null;
  private rustMod: Promise<typeof import('./rust-engine.js')> | null = null;
  private layoutVersion = 0;
  private pageEls: HTMLDivElement[] = [];
  private tiles: Tile[][] = [];
  private thumbEls: HTMLButtonElement[] = [];
  /** chave do que cada faixa ("página:faixa") tem pintado / com texto */
  private painted = new Map<string, string>();
  private texted = new Map<string, string>();
  private thumbPainted = new Map<number, string>();
  private paraCache = new Map<string, Paragraph | null>();
  private view: ViewMode = 'print';
  private zoomSpec: ZoomSpec = 'page-width';
  private zoomFactor = 1;
  private index = 0;
  /** Modo de Leitura: 1ª página do bloco em cena */
  private readFirst = 0;
  /** Layout da Web: largura (twips) com que o layout atual foi feito */
  private webWidthTw = 0;
  private navTab: 'outline' | 'pages' | null = null;
  private commentsOpen = false;
  private activeComment: number | null = null;
  private notes: Annotations = { comments: [], headings: [] };
  private outlineEls: HTMLButtonElement[] = [];
  private currentHeading = -1;
  /** Último título anunciado em `udv-heading`. */
  private headingIndex = -1;
  private loadSeq = 0;
  private srcUrl: string | null = null;
  private rafId = 0;
  private bitmaps = new WeakMap<object, ImageBitmap | HTMLCanvasElement | 'loading' | null>();
  private resizeObs: ResizeObserver | null = null;
  private unsubscribeFonts: (() => void) | null = null;
  private unsubscribeLang: (() => void) | null = null;
  private relayoutTimer = 0;
  private wheelLock = 0;
  /** plugins (inlines desenhados e ouvintes) — os de register valem para todas as instâncias */
  private static readonly registry = new PluginRegistry<UniversalDocumentViewerPlugin, UniversalDocumentViewerElement>({
    name: 'universal-document-viewer',
    install: (el, plugin) => {
      if (el.plugins.has(plugin.id)) return false;
      el.use(plugin);
      return true;
    },
    uninstall: (el, plugin) => { if (el.plugins.get(plugin.id) === plugin) el.unuse(plugin.id); },
  });
  private readonly plugins = new Map<string, UniversalDocumentViewerPlugin>();
  private readonly pluginCleanups = new Map<string, () => void>();
  private readonly inlineRenderers = new Map<string, { owner: string; renderer: InlineRenderer }>();
  /** inlines de plugin e links do corpo nas páginas do layout atual (por página) */
  private inlineBoxes: Box<CustomInline>[][] = [];
  private linkBoxes: Box<string>[][] = [];

  private static engineSource: EngineSource | undefined;

  /**
   * De onde vem o motor Rust (`engine="rust"`): o .wasm (bytes, URL ou Response) ou o build wasm2js (`js`). Sem isto, o
   * .wasm do pacote (`chunks/uo-write.wasm`, ao lado do código do motor). Há UM módulo por página: vale o primeiro
   * carregamento; chamadas depois dele não têm efeito. O viewer sem `engine="rust"` nunca baixa o .wasm.
   */
  static configureEngine(source: EngineSource): void {
    UniversalDocumentViewerElement.engineSource = source;
  }

  /**
   * Registra um plugin para TODAS as instâncias (como o `Quill.register`): as
   * conectadas o recebem na hora e as próximas ao conectar. Registrar outro
   * plugin com o mesmo id troca o anterior. Conflito numa instância vira aviso.
   */
  static register(plugin: UniversalDocumentViewerPlugin): void {
    UniversalDocumentViewerElement.registry.register(plugin);
  }

  /** Tira um plugin do registro global e das instâncias que o receberam por ele. */
  static unregister(id: string): boolean {
    return UniversalDocumentViewerElement.registry.unregister(id);
  }

  /** Instala um plugin nesta instância (renderers de inline + setup). */
  use(plugin: UniversalDocumentViewerPlugin): void {
    if (!/^[a-zA-Z0-9._-]+$/.test(plugin.id)) throw new Error(`invalid plugin id: ${plugin.id}`);
    if (this.plugins.has(plugin.id)) throw new Error(`plugin already installed: ${plugin.id}`);
    for (const renderer of plugin.inlineRenderers ?? []) {
      const current = this.inlineRenderers.get(renderer.type);
      if (current) throw new Error(`inline "${renderer.type}" already registered by ${current.owner}`);
    }
    this.plugins.set(plugin.id, plugin);
    for (const renderer of plugin.inlineRenderers ?? []) this.inlineRenderers.set(renderer.type, { owner: plugin.id, renderer });
    try {
      const cleanup = plugin.setup?.({ viewer: this });
      if (cleanup) this.pluginCleanups.set(plugin.id, cleanup);
    } catch (error) {
      this.plugins.delete(plugin.id);
      for (const [type, entry] of this.inlineRenderers) if (entry.owner === plugin.id) this.inlineRenderers.delete(type);
      throw error;
    }
    this.repaintAll();
    this.dispatchEvent(new CustomEvent('udv-plugin-added', { detail: { id: plugin.id } }));
  }

  /** Remove o plugin: os inlines voltam ao texto de reserva. */
  unuse(id: string): boolean {
    if (!this.plugins.has(id)) return false;
    try {
      this.pluginCleanups.get(id)?.();
    } finally {
      this.pluginCleanups.delete(id);
      this.plugins.delete(id);
      for (const [type, entry] of this.inlineRenderers) if (entry.owner === id) this.inlineRenderers.delete(type);
    }
    this.repaintAll();
    this.dispatchEvent(new CustomEvent('udv-plugin-removed', { detail: { id } }));
    return true;
  }

  pluginIds(): string[] { return [...this.plugins.keys()]; }

  static get observedAttributes(): string[] {
    return ['src', 'zoom', 'view', 'noselect', 'nocontrols', ...CONTROL_ITEMS.map((it) => `no${it}`), 'lang', 'theme', 'engine'];
  }

  constructor() {
    super();
    const style = document.createElement('style');
    style.textContent = CSS;
    this.wrap.className = 'udv-wrap';
    this.wrap.setAttribute('part', 'viewer');
    this.scroller.className = 'udv-scroll';
    this.scroller.setAttribute('part', 'pages');
    this.scroller.tabIndex = 0;
    this.nav.className = 'udv-nav';
    this.nav.setAttribute('part', 'nav-panel');
    this.nav.hidden = true;
    const tabs = document.createElement('div');
    tabs.className = 'udv-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [t, tab] of [[this.tabOutline, 'outline'], [this.tabPages, 'pages']] as const) {
      t.type = 'button';
      t.className = 'udv-tab';
      t.setAttribute('role', 'tab');
      t.setAttribute('part', 'nav-tab');
      t.addEventListener('click', () => { this.setNav(tab); this.controls.sync(); });
      tabs.appendChild(t);
    }
    // abas (padrão ARIA): ← → trocam de aba; cada aba aponta o seu painel
    tabs.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      const all = [this.tabOutline, this.tabPages].filter((t) => !t.hidden);
      const at = all.indexOf(this.root.activeElement as HTMLButtonElement);
      const next = e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1]
        : all[(at + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
      if (!next) return;
      e.preventDefault();
      next.focus();
      next.click();
    });
    this.tabOutline.id = 'udv-tab-outline';
    this.tabPages.id = 'udv-tab-pages';
    this.tabOutline.setAttribute('aria-controls', 'udv-panel-outline');
    this.tabPages.setAttribute('aria-controls', 'udv-panel-pages');
    this.outlineEl.className = 'udv-outline';
    this.outlineEl.id = 'udv-panel-outline';
    this.outlineEl.setAttribute('part', 'outline');
    this.outlineEl.setAttribute('role', 'tabpanel');
    this.outlineEl.setAttribute('aria-labelledby', 'udv-tab-outline');
    this.thumbs.className = 'udv-thumbs';
    this.thumbs.id = 'udv-panel-pages';
    this.thumbs.setAttribute('part', 'thumbnails');
    this.thumbs.setAttribute('role', 'tabpanel');
    this.thumbs.setAttribute('aria-labelledby', 'udv-tab-pages');
    this.nav.append(tabs, this.outlineEl, this.thumbs);
    this.commentsEl.className = 'udv-comments';
    this.commentsEl.setAttribute('part', 'comments');
    this.commentsEl.setAttribute('role', 'complementary');
    this.commentsEl.hidden = true;
    this.msg.className = 'udv-msg';
    this.wrap.setAttribute('role', 'region');
    this.wrap.append(this.scroller, this.nav, this.commentsEl, this.msg, this.live.el);
    this.shell.className = 'udv-shell';
    this.shell.append(this.sideSlot('side-start'), this.wrap, this.sideSlot('side'));
    this.root.append(style, this.shell);
    this.controls = new DocumentControls(this.controlsHost(), this.root, this.wrap);
    this.colorScheme = new ColorSchemeWatcher(this.root, this, (theme) => {
      this.dispatchEvent(new CustomEvent('udv-theme-change', { detail: { theme } }));
    });

    this.scroller.addEventListener('scroll', () => { this.schedule(); this.controls.wake(); }, { passive: true });
    this.thumbs.addEventListener('scroll', () => this.schedule(), { passive: true });
    this.thumbs.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.udv-thumb');
      if (b) this.stepTo(Number(b.dataset['i']));
    });
    this.outlineEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-h]');
      if (b) this.goToHeading(Number(b.dataset['h']));
    });
    this.commentsEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.udv-comment');
      if (b) this.selectComment(Number(b.dataset['id']), true);
    });
    this.scroller.addEventListener('click', this.onPageClick);
    this.scroller.addEventListener('pointermove', this.onPagePointerMove);
    this.wrap.addEventListener('pointermove', () => this.controls.wake());
    this.wrap.addEventListener('pointerdown', () => this.controls.wake());
    this.wrap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.controls.leave(); });
    this.scroller.addEventListener('keydown', this.onKeyDown);
    this.wrap.addEventListener('wheel', this.onWheel, { passive: false });
  }

  /** Envoltório de um slot de painel lateral (part = nome do slot). A área das páginas
   *  é um item flexível: o ResizeObserver dela refaz o zoom quando o painel abre/fecha. */
  private sideSlot(name: 'side' | 'side-start'): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'udv-side';
    wrap.setAttribute('data-side', name);
    wrap.setAttribute('part', name);
    const slot = document.createElement('slot');
    slot.setAttribute('name', name);
    wrap.appendChild(slot);
    return wrap;
  }

  // ───── claro/escuro ─────
  private readonly colorScheme: ColorSchemeWatcher;

  /**
   * Tema efetivo da interface ('light' | 'dark'): o `color-scheme` do contexto
   * (herdado — `.u-dark`/`.u-light` do @universal-material, `light dark` segue o
   * SO, sem nada = claro) ou o que `theme="light|dark"` força. Muda em tempo real
   * e avisa com `udv-theme-change` ({ theme }). A página continua branca.
   */
  get effectiveTheme(): ColorScheme {
    return this.colorScheme.connected ? this.colorScheme.scheme : this.colorScheme.refresh();
  }

  /** `theme="light|dark"` → `color-scheme` no host; `auto`/ausente herda o do contexto. */
  private applyColorScheme(): void {
    const m = themeMode(this.getAttribute('theme'));
    forceColorScheme(this.root, m === 'auto' ? null : m);
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }

  connectedCallback(): void {
    // plugins do register (conflito numa instância vira aviso: não interrompe a conexão)
    UniversalDocumentViewerElement.registry.connect(this);
    this.applyColorScheme();
    this.colorScheme.connect();
    this.resizeObs ??= new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(this.wrap);
    this.unsubscribeFonts ??= this.fonts.resolver.onChange(() => this.queueRelayout());
    this.unsubscribeLang ??= onBrowserLangChange(() => this.configureControls());
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    this.readZoomAttr();
    this.readViewAttr();
    this.wrap.classList.toggle('udv-noselect', this.hasAttribute('noselect'));
    this.configureControls();
    const src = this.getAttribute('src');
    if (src && src !== this.srcUrl) void this.loadSrc(src);
    else if (!this.layout) this.msg.textContent = '';
    // engine="rust": a desconexão liberou os handles do módulo; reabre do arquivo guardado
    if (this.engine() === 'rust' && this.fileBytes && !this.rust) this.reload();
  }

  disconnectedCallback(): void {
    UniversalDocumentViewerElement.registry.disconnect(this);
    this.colorScheme.disconnect();
    this.resizeObs?.disconnect();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    clearTimeout(this.relayoutTimer);
    this.controls.dispose();
    this.rust?.dispose();
    this.rust = null;
  }

  attributeChangedCallback(name: string, oldV: string | null, newV: string | null): void {
    if (name === 'theme') { this.applyColorScheme(); return; }
    if (!this.isConnected) return;
    if (name === 'src') { if (newV && newV !== oldV && newV !== this.srcUrl) void this.loadSrc(newV); }
    else if (name === 'zoom') { this.readZoomAttr(); this.applyZoom(); }
    else if (name === 'view') this.readViewAttr();
    else if (name === 'engine') this.switchEngine(oldV, newV);
    else if (name === 'noselect') {
      this.wrap.classList.toggle('udv-noselect', newV !== null);
      this.texted.clear();
      this.schedule();
    } else this.configureControls();
  }

  private configureControls(): void {
    const lang = uiLang(this);
    this.controls.configure(!this.hasAttribute('nocontrols'), CONTROL_ITEMS.filter((it) => this.hasAttribute(`no${it}`)), lang);
    const off = (it: string): boolean => this.hasAttribute('nocontrols') || this.hasAttribute(`no${it}`);
    if (this.navTab && off(this.navTab === 'pages' ? 'thumbnails' : 'outline')) {
      const other = this.navTab === 'pages' ? 'outline' : 'pages';
      this.setNav(!off(other === 'pages' ? 'thumbnails' : 'outline') && (other === 'pages' || this.notes.headings.length) ? other : null);
    }
    if (off('comments')) this.setComments(false);
    this.labelPanels(lang);
    this.nameRegion();
  }

  /** Nome da região do viewer (o arquivo) e de cada página, para o leitor de tela. */
  private nameRegion(): void {
    const L = this.labels();
    const file = this.fileName();
    this.wrap.setAttribute('aria-label', file ? `${L.document}: ${file}` : L.document);
    this.scroller.setAttribute('role', 'region');
    this.scroller.setAttribute('aria-label', L.pagesArea);
    const n = this.pageEls.length;
    this.pageEls.forEach((el, i) => {
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', this.view === 'web' ? L.document : L.pageOf(i + 1, n));
    });
  }

  private fileName(): string | null {
    const src = this.getAttribute('src');
    try { return src ? decodeURIComponent(src.split(/[?#]/)[0]!.split('/').pop() ?? '') || null : null; } catch { return null; }
  }

  private announce(text: string): void { this.live.announce(text); }

  /** "Página 3 de 12" / "Páginas 1–2 de 12" / "40%" — a posição para o leitor de tela. */
  private positionText(): string {
    const L = this.labels(), total = this.getPageCount();
    if (!total) return '';
    if (this.view === 'web') return `${Math.round(this.scrollFraction() * 100)}%`;
    if (this.view === 'read') return this.positionTextAt(this.readFirst);
    return L.pageOf(this.index + 1, total);
  }

  private positionTextAt(page: number): string {
    const L = this.labels(), total = this.getPageCount(), per = this.readN();
    const first = Math.floor(page / per) * per, last = Math.min(total, first + per);
    return last > first + 1 ? L.pagesOf(first + 1, last, total) : L.pageOf(first + 1, total);
  }

  private readZoomAttr(): void {
    const z = (this.getAttribute('zoom') ?? '').trim().toLowerCase();
    if (z === 'page-fit' || z === 'page-width') this.zoomSpec = z;
    else if (/^\d+(\.\d+)?%?$/.test(z)) this.zoomSpec = Math.max(0.1, Math.min(8, parseFloat(z) / 100));
  }

  private readViewAttr(): void {
    const v = (this.getAttribute('view') ?? '').trim().toLowerCase();
    this.setView((VIEW_MODES as readonly string[]).includes(v) ? v as ViewMode : 'print');
  }

  // ───────────────────────── carga e layout ─────────────────────────

  private async loadSrc(url: string): Promise<void> {
    const seq = ++this.loadSeq;
    this.srcUrl = url;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (seq !== this.loadSeq) return;
      await this.loadDocx(bytes);
    } catch (error) {
      if (seq !== this.loadSeq) return;
      this.dispatchEvent(new CustomEvent('udv-error', { detail: { src: url, error } }));
    }
  }

  /** Carrega um .docx (ou .doc). Arquivo inválido LANÇA e o documento atual fica. */
  async loadDocx(bytes: Uint8Array): Promise<void> {
    if (this.engine() === 'rust') return this.loadDocxRust(bytes);
    this.rust?.dispose();
    this.rust = null;
    const docx = isWordBinary(bytes) ? convertDocToDocx(bytes) : bytes;
    const pkg = DocxPackage.load(docx);
    const full = readFullDocument(pkg);
    const seq = ++this.loadSeq;
    this.srcUrl = this.getAttribute('src');
    this.fileBytes = bytes;
    this.pkg = pkg;
    this.full = full;
    this.embedded = [];
    try { this.embedded = readEmbeddedFonts(pkg); } catch { /* fontes embutidas ilegíveis */ }
    this.printLayoutCache = null;
    this.layout = null;
    this.index = 0;
    this.readFirst = 0;
    this.scroller.scrollTop = 0;
    await this.relayout(seq);
    if (seq !== this.loadSeq) return;
    this.dispatchEvent(new CustomEvent('udv-loaded', { detail: { pages: this.getPageCount() } }));
  }

  /** `rust` só quando o atributo `engine` diz `rust`; qualquer outro valor é o motor TS. */
  private engine(): 'ts' | 'rust' {
    return (this.getAttribute('engine') ?? '').trim().toLowerCase() === 'rust' ? 'rust' : 'ts';
  }

  private isRust(l: unknown): l is DecodedLayout {
    return !!l && typeof l === 'object' && (l as { engine?: unknown }).engine === 'rust';
  }

  private hasDocument(): boolean { return !!this.full || !!this.rust?.hasDocument; }

  /** Libera o layout se for do motor Rust (o do motor TS é só memória do JS). */
  private releaseLayout(l: LayoutResult | DecodedLayout | null): void {
    if (l && this.isRust(l)) this.rust?.release(l);
  }

  private reload(): void {
    if (!this.fileBytes) return;
    this.loadDocx(this.fileBytes).catch((error) => {
      this.dispatchEvent(new CustomEvent('udv-error', { detail: { src: this.srcUrl, error } }));
    });
  }

  private switchEngine(oldV: string | null, newV: string | null): void {
    const was = (oldV ?? '').trim().toLowerCase() === 'rust', now = (newV ?? '').trim().toLowerCase() === 'rust';
    if (was === now) return;
    if (!now) { this.rust?.dispose(); this.rust = null; }
    this.reload();
  }

  private rustHost(): import('./rust-engine.js').RustHost {
    return {
      fontsBase: () => this.getAttribute('fonts') ?? PACKAGE_FONTS,
      resolver: this.fonts.resolver,
      repaint: () => this.repaintAll(),
      source: () => UniversalDocumentViewerElement.engineSource,
      docSource: () => UniversalDocumentViewerElement.engineSource?.doc,
    };
  }

  /** engine="rust": os mesmos passos de `loadDocx`; o arquivo inválido LANÇA (e o documento atual fica) antes de mudar o estado. */
  private async loadDocxRust(bytes: Uint8Array): Promise<void> {
    const mod = await (this.rustMod ??= import('./rust-engine.js'));
    const rs = (this.rust ??= new mod.RustSession(this.rustHost()));
    if (!(await rs.open(bytes)) || this.rust !== rs) return;
    const seq = ++this.loadSeq;
    this.srcUrl = this.getAttribute('src');
    this.fileBytes = bytes;
    this.pkg = null;
    this.full = null;
    this.embedded = [];
    this.printLayoutCache = null;
    this.layout = null;
    this.index = 0;
    this.readFirst = 0;
    this.scroller.scrollTop = 0;
    await this.relayout(seq);
    if (seq !== this.loadSeq) return;
    this.dispatchEvent(new CustomEvent('udv-loaded', { detail: { pages: this.getPageCount() } }));
  }

  /** engine="rust": diagrama pelo motor e repete enquanto ele pede fontes que chegam. */
  private async relayoutRust(rs: RustSession, seq: number): Promise<void> {
    if (!rs.hasDocument) return;
    const web = this.view === 'web';
    if (web) this.webWidthTw = this.webTargetTw();
    await rs.relayout(() => seq !== this.loadSeq || this.rust !== rs, { view: web ? 'web' : 'print', webWidthTw: this.webWidthTw }, (dl, pass) => {
      if (!web) {
        this.printLayoutCache = dl;
      } else if (pass > 0) {
        // chegaram fontes: o layout de impressão guardado também muda
        const stale = this.printLayoutCache;
        this.printLayoutCache = null;
        if (stale !== this.layout) this.releaseLayout(stale);
      }
      this.setLayout(dl);
    });
  }

  /** O documento que o motor diagrama no modo atual. */
  private docForView(): FullDocument {
    if (this.view !== 'web') return this.full!;
    this.webWidthTw = this.webTargetTw();
    return webDocument(this.full!, this.webWidthTw);
  }

  /** Layout da Web: a largura do texto acompanha a do viewer (no zoom atual). */
  private webTargetTw(): number {
    const z = typeof this.zoomSpec === 'number' ? this.zoomSpec : 1;
    return this.availWidth() / (PX_PER_TWIP * z);
  }

  /** Diagrama o documento atual; repete enquanto o motor pede fontes que chegam. */
  private async relayout(seq = this.loadSeq): Promise<void> {
    if (this.rust) return this.relayoutRust(this.rust, seq);
    const full = this.full;
    if (!full) return;
    await this.fonts.loadAssets(this.getAttribute('fonts') ?? PACKAGE_FONTS);
    try { await loadHyphenation(hyphenationLangs(full)); } catch { /* sem padrões: sem hifenização */ }
    for (let pass = 0; pass < 4; pass++) {
      if (seq !== this.loadSeq || this.full !== full) return;
      const res = layoutDocument(this.docForView(), this.provider(), LAYOUT_OPTS);
      if (this.view !== 'web') this.printLayoutCache = res;
      this.setLayout(res);
      if (!(await this.fonts.loadMissing())) break;
      this.printLayoutCache = null; // chegaram fontes: o de impressão também muda
    }
  }

  private provider(): ReturnType<typeof withEmbeddedFonts> {
    return withEmbeddedFonts(this.fonts.provider(), this.embedded, (b) => new SfntFont(b));
  }

  private queueRelayout(delay = 50): void {
    clearTimeout(this.relayoutTimer);
    this.relayoutTimer = window.setTimeout(() => { void this.relayout(); }, delay);
  }

  /** Layout de impressão (PDF/impressão em qualquer modo de exibição). */
  private printLayout(): LayoutResult | DecodedLayout | null {
    if (this.rust) {
      if (!this.rust.hasDocument) return null;
      if (this.view !== 'web' && this.layout) return this.layout;
      return (this.printLayoutCache ??= this.rust.layoutSync());
    }
    if (!this.full) return null;
    if (this.view !== 'web' && this.layout) return this.layout;
    return (this.printLayoutCache ??= layoutDocument(this.full, this.provider(), LAYOUT_OPTS));
  }

  private setLayout(res: LayoutResult | DecodedLayout): void {
    const keepFrac = this.layout && this.view !== 'read' ? this.scrollFraction() : 0;
    const old = this.layout;
    this.layout = res;
    if (old && old !== res && old !== this.printLayoutCache) this.releaseLayout(old);
    this.layoutVersion++;
    this.painted.clear();
    this.texted.clear();
    this.thumbPainted.clear();
    this.paraCache.clear();
    this.msg.textContent = '';
    const n = res.pages.length;
    while (this.pageEls.length > n) { this.pageEls.pop()!.remove(); this.tiles.pop(); }
    while (this.pageEls.length < n) {
      const d = document.createElement('div');
      d.className = 'udv-page';
      d.setAttribute('part', 'page');
      this.scroller.appendChild(d);
      this.pageEls.push(d);
      this.tiles.push([]);
    }
    this.headingIndex = -2; // anuncia de novo o título atual no documento novo
    if (this.isRust(res)) {
      // motor Rust: comentários, títulos, caixas de link e de inlines de plugin (wave B, W2: com o valor do inline) vêm do layout
      this.notes = res.annotations();
      this.inlineBoxes = this.rust ? this.rust.inlineBoxes(res) : res.pages.map(() => []);
      this.linkBoxes = res.pages.map(() => []);
      // the run of each box carries its text (wave B, W2: `udv-link-click` gives the run text, as the TS; SW-6 closed)
      const texts = res.linkTexts();
      res.runBoxes('links').forEach((b, k) => { this.linkBoxes[b.page]?.push({ ...b, run: { text: texts[k] ?? '' } }); });
      this.levelOf = () => undefined;
    } else {
      this.notes = this.full ? collectAnnotations(this.full, res) : { comments: [], headings: [] };
      this.inlineBoxes = res.pages.map(() => []);
      this.linkBoxes = res.pages.map(() => []);
      if (this.full) {
        for (const b of runBoxes(this.full, res, (r) => r.custom)) this.inlineBoxes[b.page]!.push(b);
        for (const b of runBoxes(this.full, res, (r) => (r.custom ? undefined : r.props.link))) this.linkBoxes[b.page]!.push(b);
      }
      this.levelOf = this.full ? levelResolver(this.full) : () => undefined;
    }
    this.nameRegion();
    if (this.activeComment !== null && !this.notes.comments.some((c) => c.id === this.activeComment)) this.activeComment = null;
    this.buildThumbs();
    this.buildOutline();
    this.buildComments();
    if (this.navTab === 'outline' && !this.notes.headings.length) this.setNav(null);
    if (this.navTab === 'pages' && this.view === 'web') this.setNav(null);
    if (this.commentsOpen && !this.notes.comments.length) this.setComments(false);
    this.applyZoom(false);
    if (keepFrac) this.scrollToFraction(keepFrac);
  }

  // ───────────────────────── modos de exibição ─────────────────────────

  getView(): ViewMode { return this.view; }

  /** Layout de Impressão, Modo de Leitura ou Layout da Web (mantém a página atual). */
  setView(v: ViewMode): void {
    if (v === this.view) return;
    const prev = this.view;
    const page = this.index;
    this.view = v;
    this.wrap.classList.toggle('udv-read', v === 'read');
    this.wrap.classList.toggle('udv-web', v === 'web');
    if (v === 'web' && this.navTab === 'pages') this.setNav(null);
    this.dispatchEvent(new CustomEvent('udv-view', { detail: { view: v } }));
    this.announce(this.labels()[v]);
    if (!this.hasDocument()) return;
    if (v === 'web' || prev === 'web') {
      // outro layout: o de impressão volta do cache; o da Web é refeito na largura atual
      if (v !== 'web' && this.printLayoutCache) {
        this.setLayout(this.printLayoutCache);
        this.goToPage(page, false, false);
      } else {
        const web = this.layout;
        this.layout = null;
        if (web !== this.printLayoutCache) this.releaseLayout(web);
        void this.relayout();
      }
    } else {
      this.readFirst = page;
      this.applyZoom(false);
      if (v === 'print') this.goToPage(page, false, false);
    }
    this.controls.sync();
  }

  // ───────────────────────── zoom e geometria ─────────────────────────

  /** Altura EXIBIDA da página (twips): no Layout da Web, até o fim do texto. */
  private pageHeightTw(i: number): number {
    const p = this.layout!.pages[i]!;
    return this.view === 'web' ? webPageHeight(p) : p.heightTw;
  }

  private maxPageWidthTw(): number {
    return Math.max(1, ...(this.layout?.pages.map((p) => p.widthTw) ?? [12240]));
  }

  /** Largura (px) disponível para as páginas, sem os painéis ao lado e as margens. */
  private availWidth(): number {
    const { left, right } = this.reserved();
    const pad = this.view === 'web' ? 0 : this.view === 'read' ? 24 : 32;
    return Math.max(200, this.scroller.clientWidth - left - right - pad);
  }

  /** Páginas por bloco no Modo de Leitura. */
  private readN(): number { return readPagesPerView(this.availWidth()); }

  private computeZoom(): number {
    if (this.view === 'web') return typeof this.zoomSpec === 'number' ? this.zoomSpec : 1;
    const avail = this.availWidth();
    if (this.view === 'read') {
      // o bloco inteiro cabe na tela (como o modo Leitura do editor)
      const n = this.readN();
      const pw = this.maxPageWidthTw() * PX_PER_TWIP;
      const ph = Math.max(1, ...(this.layout?.pages.map((p) => p.heightTw) ?? [15840])) * PX_PER_TWIP;
      return Math.max(0.1, Math.min((avail - READ_GAP * (n - 1)) / (n * pw), (this.scroller.clientHeight - 24) / ph));
    }
    if (typeof this.zoomSpec === 'number') return this.zoomSpec;
    const wFit = avail / (this.maxPageWidthTw() * PX_PER_TWIP);
    if (this.zoomSpec === 'page-width') return Math.max(0.1, wFit);
    const p = this.layout?.pages[this.index] ?? this.layout?.pages[0];
    const hFit = p ? (this.scroller.clientHeight - 32) / (p.heightTw * PX_PER_TWIP) : wFit;
    return Math.max(0.1, Math.min(wFit, hFit));
  }

  /** Painéis ao lado das páginas (reservam largura) ou, sem espaço, flutuando sobre elas. */
  private reserved(): { left: number; right: number } {
    const left = this.navTab ? NAV_W : 0, right = this.commentsOpen ? COMMENTS_W : 0;
    return this.wrap.clientWidth - left - right >= MIN_PAGES_W ? { left, right } : { left: 0, right: 0 };
  }

  /** Viewer estreito: só cabe um painel por vez (abrir um fecha o outro). */
  private narrow(): boolean { return this.wrap.clientWidth < NAV_W + COMMENTS_W + MIN_PAGES_W; }

  /** Recalcula o fator e o tamanho das páginas (e o bloco do Modo de Leitura), mantendo a posição. */
  private applyZoom(keep = true): void {
    if (!this.layout) return;
    const anchor = keep && this.view !== 'read' ? this.anchor() : null;
    const { left, right } = this.reserved();
    this.scroller.style.paddingLeft = left ? `${left}px` : '';
    this.scroller.style.paddingRight = right ? `${right}px` : '';
    // Layout da Web: largura mudou (painéis, janela, zoom) → refaz o texto nela
    if (this.view === 'web' && Math.abs(this.webTargetTw() - this.webWidthTw) > 60) this.queueRelayout(120);
    const z = this.computeZoom();
    const changed = Math.abs(z - this.zoomFactor) > 1e-4;
    this.zoomFactor = z;
    const n = this.readN(), total = this.layout.pages.length;
    if (this.view === 'read') this.readFirst = Math.max(0, Math.min(this.readFirst, total - 1));
    this.layout.pages.forEach((p, i) => {
      const el = this.pageEls[i]!;
      const w = Math.round(p.widthTw * PX_PER_TWIP * z), h = Math.round(this.pageHeightTw(i) * PX_PER_TWIP * z);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.background = p.background ? `#${p.background}` : '';
      const off = this.view === 'read' && (i < this.readFirst || i >= this.readFirst + n);
      if (off) el.setAttribute('data-off', ''); else el.removeAttribute('data-off');
      this.layoutTiles(i, h);
    });
    if (anchor) this.restoreAnchor(anchor);
    if (changed) this.dispatchEvent(new CustomEvent('udv-zoom', { detail: { zoom: this.zoomSpec, factor: z } }));
    this.schedule();
  }

  /** Faixas da página `i` para a altura `h` (px CSS). */
  private layoutTiles(i: number, h: number): void {
    const el = this.pageEls[i]!, list = this.tiles[i]!;
    const count = Math.max(1, Math.ceil(h / TILE_PX));
    while (list.length > count) list.pop()!.div.remove();
    while (list.length < count) {
      const div = document.createElement('div');
      div.className = 'udv-tile';
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true'); // o desenho; o conteúdo vem da camada de texto
      const text = document.createElement('div');
      text.className = 'udv-text';
      div.append(canvas, text);
      el.appendChild(div);
      list.push({ div, canvas, text, top: 0, h: 0 });
    }
    list.forEach((t, k) => {
      t.top = k * TILE_PX;
      t.h = Math.min(TILE_PX, h - t.top);
      t.div.style.top = `${t.top}px`;
      t.div.style.height = `${t.h}px`;
    });
  }

  /** Página + posição relativa nela (para o zoom não "pular"). */
  private anchor(): { i: number; f: number } | null {
    const el = this.pageEls[this.index];
    if (!el) return null;
    return { i: this.index, f: (this.scroller.scrollTop - el.offsetTop) / Math.max(1, el.offsetHeight) };
  }

  private restoreAnchor(a: { i: number; f: number }): void {
    const el = this.pageEls[a.i];
    if (el) this.scroller.scrollTop = el.offsetTop + a.f * el.offsetHeight;
  }

  /** Redimensionou: painéis, bloco de leitura e a largura do Layout da Web se reajustam. */
  private onResize(): void { this.applyZoom(); }

  // ───────────────────────── pintura (só o visível) ─────────────────────────

  private schedule(): void {
    if (this.rafId) return;
    this.rafId = requestAnimationFrame(() => { this.rafId = 0; this.update(); });
  }

  private repaintAll(): void {
    this.painted.clear();
    this.thumbPainted.clear();
    this.schedule();
  }

  private paintEnv(): EnginePaintEnv {
    return {
      fontOf: (face) => this.fonts.cssOf(face),
      image: (img) => this.bitmapFor(img),
      color: (hex) => `#${hex}`,
    };
  }

  private para = (ref: string): Paragraph | null => {
    let p = this.paraCache.get(ref);
    if (p === undefined) {
      p = this.full && /^b\d/.test(ref) ? paragraphAtPath(this.full.blocks, ref.split('/')) : null;
      this.paraCache.set(ref, p);
    }
    return p;
  };

  private update(): void {
    const res = this.layout;
    if (!res) return;
    const s = this.scroller;
    const top = s.scrollTop, bottom = top + s.clientHeight;
    // página atual: no Modo de Leitura, a 1ª do bloco; senão a última cujo topo passou do 1º terço
    let cur = 0;
    if (this.view === 'read') cur = this.readFirst;
    else {
      for (let i = 0; i < this.pageEls.length; i++) {
        if (this.pageEls[i]!.offsetTop <= top + s.clientHeight / 3) cur = i; else break;
      }
    }
    if (cur !== this.index) {
      this.index = cur;
      this.dispatchEvent(new CustomEvent('udv-page', { detail: { index: cur } }));
    }
    const dpr = window.devicePixelRatio || 1;
    const key = `${this.layoutVersion}|${this.zoomFactor.toFixed(4)}|${dpr}|${this.commentsOpen ? this.activeComment ?? 'c' : ''}`;
    const textKey = `${this.layoutVersion}|${this.zoomFactor.toFixed(4)}`;
    const selectable = !this.hasAttribute('noselect');
    const margin = s.clientHeight;
    for (let i = 0; i < this.pageEls.length; i++) {
      const el = this.pageEls[i]!;
      const shown = !el.hasAttribute('data-off');
      for (let k = 0; k < this.tiles[i]!.length; k++) {
        const t = this.tiles[i]![k]!;
        const id = `${i}:${k}`;
        const y0 = el.offsetTop + t.top;
        const visible = shown && (this.view === 'read' || (y0 + t.h >= top - margin && y0 <= bottom + margin));
        const simple = `${textKey}|s`, detailed = `${textKey}|${selectable ? 'd' : 's'}`;
        if (!visible) {
          if (this.painted.has(id)) { t.canvas.width = t.canvas.height = 0; this.painted.delete(id); }
          // fora de cena: o texto continua (simples) para o leitor de tela ler o documento todo
          if (shown && this.texted.get(id) !== simple) { this.fillText(i, t, false); this.texted.set(id, simple); }
          continue;
        }
        if (this.painted.get(id) !== key) { this.paintTile(i, t, dpr); this.painted.set(id, key); }
        if (this.texted.get(id) !== detailed) { this.fillText(i, t, selectable); this.texted.set(id, detailed); }
      }
    }
    if (this.navTab === 'pages') this.updateThumbs();
    this.syncThumbCurrent();
    this.syncHeadingCurrent();
    this.controls.sync();
  }

  /** px CSS por twip da página `i` no zoom atual. */
  private pxPerTw(i: number): number {
    const p = this.layout!.pages[i]!;
    return Math.round(p.widthTw * PX_PER_TWIP * this.zoomFactor) / p.widthTw;
  }

  /** Pinta uma faixa da página (fundo + itens do motor + trechos comentados). */
  private paintTile(i: number, t: Tile, dpr: number): void {
    const p = this.layout!.pages[i]!;
    const k = this.pxPerTw(i);
    const w = Math.max(1, Math.round(p.widthTw * k * dpr)), h = Math.max(1, Math.round(t.h * dpr));
    this.drawPage(i, t.canvas, w, h, (w / p.widthTw), t.top / k, true);
  }

  /**
   * Desenha a página `i` num canvas `w×h` (px do dispositivo), escala `sc`
   * (px/twip) e começando em `topTw` (a faixa).
   */
  private drawPage(i: number, cv: HTMLCanvasElement, w: number, h: number, sc: number, topTw: number, highlights: boolean): void {
    const lay = this.layout!;
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(sc, 0, 0, sc, 0, -topTw * sc);
    // Cor da Página: na tela só com w:displayBackgroundShape; efeitos em ladrilhos de px de tela
    if (this.isRust(lay)) {
      const rs = this.rust;
      if (rs) {
        const env = rs.paintEnv(lay);
        try { lay.paintBackground(ctx, i, env, { devicePxTw: (window.devicePixelRatio || 1) / sc, screen: true, paper: '#ffffff' }); } catch { /* fundo que não pinta: a página fica branca */ }
        try { lay.paintItems(ctx, i, env); } catch { /* item que o pintor não conhece: o resto fica */ }
        // inlines de plugin (wave B, W2): o renderer desenha por cima do texto de reserva, como no motor TS
        const inlines = this.inlineBoxes[i];
        if (inlines?.length && this.inlineRenderers.size) {
          const renderers = new Map([...this.inlineRenderers].map(([type, e]) => [type, e.renderer]));
          rs.paintInlines(ctx, lay, inlines as RustInlineBox[], renderers);
        }
      }
    } else {
      const p = lay.pages[i]!;
      try { paintPageBackground(ctx, p, this.paintEnv(), { devicePxTw: (window.devicePixelRatio || 1) / sc, screen: true, paper: '#ffffff' }); } catch { /* fundo que não pinta: a página fica branca */ }
      try { paintItems(ctx, p.items, this.paintEnv()); } catch { /* item que o pintor não conhece: o resto fica */ }
      // inlines de plugin: o renderer desenha por cima do texto de reserva (como no editor)
      const inlines = this.inlineBoxes[i];
      if (inlines?.length && this.inlineRenderers.size) {
        const renderers = new Map([...this.inlineRenderers].map(([type, e]) => [type, e.renderer]));
        paintCustomInlines(ctx, p, inlines as RunBox<CustomInline>[], renderers, this.paintEnv());
      }
    }
    // trechos comentados (só com o painel de comentários aberto — a página impressa não os tem)
    if (highlights && this.commentsOpen) {
      for (const c of this.notes.comments) {
        ctx.fillStyle = c.id === this.activeComment ? HIGHLIGHT_ACTIVE : HIGHLIGHT;
        for (const r of c.rects) if (r.page === i) ctx.fillRect(r.x, r.y, r.w, r.h);
      }
    }
  }

  /** Camada de texto selecionável da faixa: as linhas que começam nela. */
  private fillText(i: number, t: Tile, detailed: boolean): void {
    const lay = this.layout!;
    const k = this.pxPerTw(i);
    const top = t.top / k, bottom = (t.top + t.h) / k;
    if (this.isRust(lay)) {
      const rs = this.rust;
      if (!rs) return;
      const tx = rs.textOf(lay, i);
      fillTextLayer(t.text, tx.lines.filter((l) => l.y >= top && l.y < bottom), tx.para, (para) => para.level, k, top, detailed);
      return;
    }
    fillTextLayer(t.text, lay.pages[i]!.lines.filter((l) => l.y >= top && l.y < bottom), this.para, this.levelOf, k, top, detailed);
  }

  /** Imagem decodificada (o vetor SVG, como o Word, quando houver). */
  private bitmapFor(img: InlineImage): CanvasImageSource | null {
    const c = this.bitmaps.get(img);
    if (c === 'loading' || c === null) return null;
    if (c) return c;
    this.bitmaps.set(img, 'loading');
    const done = (b: ImageBitmap | HTMLCanvasElement | null): void => { this.bitmaps.set(img, b); if (b) this.repaintAll(); };
    decodeImage({
      data: img.data, ext: img.ext, svg: (img as { svg?: Uint8Array }).svg,
      widthTwips: (img as { widthTwips?: number }).widthTwips, heightTwips: (img as { heightTwips?: number }).heightTwips,
    }, done);
    return null;
  }

  // ───────────────────────── miniaturas ─────────────────────────

  private buildThumbs(): void {
    const n = this.view === 'web' ? 0 : this.layout?.pages.length ?? 0;
    this.thumbs.textContent = '';
    this.thumbEls = [];
    for (let i = 0; i < n; i++) {
      const p = this.layout!.pages[i]!;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'udv-thumb';
      b.setAttribute('part', 'thumbnail');
      b.dataset['i'] = String(i);
      const w = 84, h = Math.round(w * p.heightTw / p.widthTw);
      b.style.width = `${w}px`; b.style.height = `${h}px`;
      b.appendChild(document.createElement('canvas'));
      const num = document.createElement('span');
      num.textContent = String(i + 1);
      this.thumbs.append(b, num);
      this.thumbEls.push(b);
    }
    this.labelPanels();
  }

  private labels(lang?: UiLang): Labels { return labelsFor(lang ?? uiLang(this)); }

  /** Rótulos dos painéis no idioma atual (abas, miniaturas, vazios). */
  private labelPanels(lang?: UiLang): void {
    const L = this.labels(lang);
    this.tabOutline.textContent = L.outline;
    this.tabPages.textContent = L.pages;
    this.thumbEls.forEach((b, i) => b.setAttribute('aria-label', `${L.page} ${i + 1}`));
    this.buildOutline();
    this.buildComments();
  }

  private updateThumbs(): void {
    const s = this.thumbs, top = s.scrollTop, bottom = top + s.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const key = `${this.layoutVersion}|${dpr}`;
    for (let i = 0; i < this.thumbEls.length; i++) {
      const el = this.thumbEls[i]!;
      if (el.offsetTop + el.offsetHeight < top - 200 || el.offsetTop > bottom + 200) continue;
      if (this.thumbPainted.get(i) === key) continue;
      const p = this.layout!.pages[i]!;
      const w = Math.max(1, Math.round(el.offsetWidth * dpr)), h = Math.max(1, Math.round(el.offsetHeight * dpr));
      this.drawPage(i, el.firstElementChild as HTMLCanvasElement, w, h, w / p.widthTw, 0, false);
      this.thumbPainted.set(i, key);
    }
  }

  private syncThumbCurrent(): void {
    const n = this.view === 'read' ? this.readN() : 1;
    this.thumbEls.forEach((t, i) => {
      const cur = i >= this.index && i < this.index + n;
      if ((t.getAttribute('aria-current') === 'true') === cur) return;
      t.setAttribute('aria-current', String(cur));
      if (cur && i === this.index && this.navTab === 'pages') {
        const s = this.thumbs;
        if (t.offsetTop < s.scrollTop) s.scrollTop = t.offsetTop - 12;
        else if (t.offsetTop + t.offsetHeight > s.scrollTop + s.clientHeight) s.scrollTop = t.offsetTop + t.offsetHeight - s.clientHeight + 40;
      }
    });
  }

  /** Abre o painel de navegação numa aba (índice ou páginas) ou fecha (null). */
  private setNav(tab: 'outline' | 'pages' | null): void {
    if (tab === this.navTab) return;
    const widthChanged = !tab !== !this.navTab;
    if (tab && !this.navTab && this.commentsOpen && this.narrow()) this.setComments(false);
    this.navTab = tab;
    this.nav.hidden = !tab;
    this.wrap.classList.toggle('udv-nav-open', !!tab);
    this.tabOutline.hidden = this.hasAttribute('nooutline') || !this.notes.headings.length;
    this.tabPages.hidden = this.hasAttribute('nothumbnails') || this.view === 'web';
    this.tabOutline.setAttribute('aria-selected', String(tab === 'outline'));
    this.tabPages.setAttribute('aria-selected', String(tab === 'pages'));
    // só a aba selecionada entra no Tab; as setas andam entre elas
    this.tabOutline.tabIndex = tab === 'outline' ? 0 : -1;
    this.tabPages.tabIndex = tab === 'pages' ? 0 : -1;
    this.outlineEl.hidden = tab !== 'outline';
    this.thumbs.hidden = tab !== 'pages';
    for (const t of this.thumbEls) t.removeAttribute('aria-current');
    this.currentHeading = -1;
    if (widthChanged) this.applyZoom(); else this.schedule();
  }

  private setComments(open: boolean): void {
    if (open === this.commentsOpen) return;
    if (open && this.navTab && this.narrow()) this.setNav(null);
    this.commentsOpen = open;
    this.commentsEl.hidden = !open;
    this.wrap.classList.toggle('udv-comments-open', open);
    this.applyZoom();
    this.repaintAll();
  }

  // ───────────────────────── índice (títulos) ─────────────────────────

  private buildOutline(): void {
    const L = this.labels();
    this.outlineEl.textContent = '';
    this.outlineEls = [];
    this.currentHeading = -1;
    if (!this.notes.headings.length) {
      const p = document.createElement('div');
      p.className = 'udv-empty';
      p.textContent = L.noHeadings;
      this.outlineEl.appendChild(p);
      return;
    }
    const minLevel = Math.min(...this.notes.headings.map((h) => h.level));
    this.notes.headings.forEach((h, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('part', 'outline-item');
      b.dataset['h'] = String(i);
      b.dataset['level'] = String(h.level - minLevel + 1);
      b.style.paddingLeft = `${10 + (h.level - minLevel) * 14}px`;
      b.textContent = h.text;
      b.title = h.text;
      this.outlineEl.appendChild(b);
      this.outlineEls.push(b);
    });
  }

  /** Posição (px no rolador) de um ponto da página. */
  private pageY(page: number, yTw: number): number {
    const el = this.pageEls[page];
    if (!el || !this.layout?.pages[page]) return 0;
    return el.offsetTop + yTw * (el.offsetHeight / this.pageHeightTw(page));
  }

  /** Leva um ponto da página à vista (no Modo de Leitura, o bloco que contém a página). */
  private reveal(page: number, yTw: number, offsetPx: number): void {
    if (this.view === 'read') { this.goToPage(page, true, false); return; }
    this.scroller.scrollTo({ top: Math.max(0, this.pageY(page, yTw) - offsetPx), behavior: 'smooth' });
  }

  /** Vai ao título `i` do índice (posição em `getHeadings()`). */
  goToHeading(i: number): void {
    const h = this.notes.headings[i];
    if (!h) return;
    this.reveal(h.page, h.y, 24);
    this.announce(this.view === 'web' ? h.text : `${h.text} — ${this.labels().pageOf(h.page + 1, this.getPageCount())}`);
  }

  /** Índice do título atual (o último que passou do 1º terço da janela); −1 = antes do 1º / sem títulos. */
  getHeadingIndex(): number {
    let cur = -1;
    if (this.view === 'read') {
      const last = this.readFirst + this.readN() - 1;
      this.notes.headings.forEach((h, i) => { if (h.page <= last && (h.page <= this.readFirst || cur < 0)) cur = i; });
      return cur;
    }
    const mark = this.scroller.scrollTop + this.scroller.clientHeight / 3;
    this.notes.headings.forEach((h, i) => { if (this.pageY(h.page, h.y) <= mark) cur = i; });
    return cur;
  }

  /** Título atual: evento `udv-heading` (com ou sem painel) e destaque no índice. */
  private syncHeadingCurrent(): void {
    const cur = this.getHeadingIndex();
    if (cur !== this.headingIndex) {
      this.headingIndex = cur;
      const h = this.notes.headings[cur];
      this.dispatchEvent(new CustomEvent('udv-heading', { detail: { index: cur, ...(h ? { level: h.level, text: h.text, page: h.page } : {}) } }));
    }
    if (this.navTab !== 'outline' || !this.outlineEls.length) return;
    const shown = Math.max(0, cur);
    if (shown === this.currentHeading) return;
    this.outlineEls[this.currentHeading]?.removeAttribute('aria-current');
    this.currentHeading = shown;
    const b = this.outlineEls[shown]!;
    b.setAttribute('aria-current', 'true');
    const s = this.outlineEl;
    if (b.offsetTop < s.scrollTop) s.scrollTop = b.offsetTop - 12;
    else if (b.offsetTop + b.offsetHeight > s.scrollTop + s.clientHeight) s.scrollTop = b.offsetTop + b.offsetHeight - s.clientHeight + 40;
  }

  // ───────────────────────── comentários ─────────────────────────

  private buildComments(): void {
    const L = this.labels();
    this.commentsEl.textContent = '';
    const h = document.createElement('h2');
    h.textContent = L.comments;
    this.commentsEl.appendChild(h);
    if (!this.notes.comments.length) {
      const p = document.createElement('div');
      p.className = 'udv-empty';
      p.textContent = L.noComments;
      this.commentsEl.appendChild(p);
      return;
    }
    for (const c of this.notes.comments) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'udv-comment';
      b.setAttribute('part', 'comment');
      b.dataset['id'] = String(c.id);
      if (c.author) { const a = document.createElement('strong'); a.textContent = c.author; b.appendChild(a); }
      const t = document.createElement('span');
      t.textContent = c.text;
      b.appendChild(t);
      if (c.rects[0] && this.view !== 'web') { const sm = document.createElement('small'); sm.textContent = `${L.page} ${c.rects[0].page + 1}`; b.appendChild(sm); }
      if (c.id === this.activeComment) b.setAttribute('aria-current', 'true');
      this.commentsEl.appendChild(b);
    }
  }

  /** Destaca o comentário (no painel e na página); `scroll` = leva a página até o trecho. */
  selectComment(id: number, scroll = false): void {
    const c = this.notes.comments.find((x) => x.id === id);
    if (!c) return;
    if (!this.commentsOpen) this.setComments(true);
    this.activeComment = id;
    for (const el of this.commentsEl.querySelectorAll<HTMLElement>('.udv-comment')) {
      const cur = Number(el.dataset['id']) === id;
      if (cur) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
      if (cur && !scroll) {
        const s = this.commentsEl;
        if (el.offsetTop < s.scrollTop || el.offsetTop + el.offsetHeight > s.scrollTop + s.clientHeight) s.scrollTop = el.offsetTop - 40;
      }
    }
    const r = c.rects[0];
    if (scroll && r) this.reveal(r.page, r.y, this.scroller.clientHeight / 3);
    this.dispatchEvent(new CustomEvent('udv-comment', { detail: { id, author: c.author, text: c.text } }));
    this.repaintAll();
  }

  /** Clique no trecho comentado (painel aberto): seleciona o comentário. */
  /** Ponto do evento na página (twips), ou null fora das páginas. */
  private pagePoint(e: MouseEvent): { page: number; x: number; y: number } | null {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.udv-page');
    const page = el ? this.pageEls.indexOf(el as HTMLDivElement) : -1;
    const p = this.layout?.pages[page];
    if (!el || !p) return null;
    const rect = el.getBoundingClientRect();
    return { page, x: (e.clientX - rect.left) / rect.width * p.widthTw, y: (e.clientY - rect.top) / rect.height * this.pageHeightTw(page) };
  }

  private static hit<T>(boxes: readonly Box<T>[] | undefined, x: number, y: number): Box<T> | undefined {
    return boxes?.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  }

  /** Mãozinha sobre links e inlines de plugin. */
  private onPagePointerMove = (e: PointerEvent): void => {
    const pt = this.pagePoint(e);
    const over = !!pt && !!(UniversalDocumentViewerElement.hit(this.linkBoxes[pt.page], pt.x, pt.y)
      || (this.inlineRenderers.size && UniversalDocumentViewerElement.hit(this.inlineBoxes[pt.page], pt.x, pt.y)));
    this.wrap.classList.toggle('udv-over-link', over);
  };

  /**
   * Clique num link → `udv-link-click` (cancelável; sem preventDefault,
   * http/https/mailto abrem numa aba nova e âncoras vão ao título/indicador);
   * clique num inline de plugin → `udv-inline-click`.
   */
  private activate(pt: { page: number; x: number; y: number }): boolean {
    const inline = UniversalDocumentViewerElement.hit(this.inlineBoxes[pt.page], pt.x, pt.y);
    if (inline) {
      const detail: ViewerInlineClickDetail = { ...inline.value, page: pt.page };
      this.dispatchEvent(new CustomEvent('udv-inline-click', { detail }));
      return true;
    }
    const link = UniversalDocumentViewerElement.hit(this.linkBoxes[pt.page], pt.x, pt.y);
    if (!link) return false;
    const target = link.value;
    const cur = this.layout;
    const text = link.run ? link.run.text : this.rust && this.isRust(cur) ? this.rust.boxText(cur, link) : '';
    const detail: ViewerLinkClickDetail = target.startsWith('#')
      ? { anchor: target.slice(1), text, page: pt.page }
      : { address: target, text, page: pt.page };
    const go = this.dispatchEvent(new CustomEvent('udv-link-click', { detail, cancelable: true }));
    if (!go) return true;
    if (detail.address && SAFE_LINK.test(detail.address)) window.open(detail.address, '_blank', 'noopener,noreferrer');
    else if (detail.anchor) this.goToBookmark(detail.anchor);
    return true;
  }

  /** Vai ao indicador (âncora de link interno). */
  goToBookmark(name: string): boolean {
    const cur = this.layout;
    if (cur && this.isRust(cur)) {
      // motor Rust (wave B, W2): o bloco do indicador e a linha do layout vêm do motor
      const b = this.rust?.bookmarkBlock(name) ?? null;
      const at = b === null ? null : cur.blockLine(b);
      if (!at) return false;
      this.reveal(at.page, at.y, 24);
      return true;
    }
    const block = this.full?.bookmarks.get(name);
    const layout = this.layout;
    if (block === undefined || !layout || this.isRust(layout)) return false;
    for (let pi = 0; pi < layout.pages.length; pi++) {
      const line = layout.pages[pi]!.lines.find((l) => l.ref === `b${block}` || l.ref.startsWith(`b${block}/`));
      if (line) { this.reveal(pi, line.y, 24); return true; }
    }
    return false;
  }

  private onPageClick = (e: MouseEvent): void => {
    const sel = (this.root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ?? document.getSelection();
    if (sel && !sel.isCollapsed) return; // terminou uma seleção de texto: não é clique
    const pt = this.pagePoint(e);
    if (!pt) return;
    if (this.activate(pt)) return;
    if (!this.commentsOpen) return;
    const { page, x, y } = pt;
    for (const c of this.notes.comments) {
      if (c.rects.some((r) => r.page === page && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) { this.selectComment(c.id); return; }
    }
  };

  // ───────────────────────── API ─────────────────────────

  /** Links do corpo (externos e indicadores), na ordem do documento. */
  getLinks(): DocumentLink[] {
    if (this.full) return documentLinks(this.full.blocks);
    return this.rust?.links() ?? []; // motor Rust (wave B, W2)
  }

  /** Inlines de plugin do corpo (todos ou de um tipo), na ordem do documento. */
  getCustomInlines(type?: string): CustomInline[] {
    if (this.full) return documentCustomInlines(this.full.blocks, type);
    return this.rust?.customInlines(type) ?? []; // motor Rust (wave B, W2)
  }

  /** Repinta as páginas (o estado que os renderers de inline consultam mudou). */
  repaint(): void { this.repaintAll(); }

  getPageCount(): number { return this.layout?.pages.length ?? 0; }
  getPageIndex(): number { return this.index; }

  /** Títulos do documento (nível 1–9, texto, página no modo atual); a posição é o `i` de goToHeading. */
  getHeadings(): { level: number; text: string; page: number }[] {
    return this.notes.headings.map((h) => ({ level: h.level, text: h.text, page: h.page }));
  }

  /** Comentários na ordem de leitura (autor, texto, página do trecho; null = sem âncora visível). */
  getComments(): { id: number; author?: string; text: string; page: number | null }[] {
    return this.notes.comments.map((c) => ({ id: c.id, ...(c.author ? { author: c.author } : {}), text: c.text, page: c.rects[0]?.page ?? null }));
  }

  /** Vai à página `i` (no Modo de Leitura, ao bloco que a contém) e anuncia o destino. */
  goToPage(i: number, smooth = true, announce = true): void {
    const n = this.getPageCount();
    if (!n) return;
    const page = Math.max(0, Math.min(n - 1, i));
    if (announce && this.view !== 'web') this.announce(this.view === 'read' ? this.positionTextAt(page) : this.labels().pageOf(page + 1, n));
    if (this.view === 'read') {
      const per = this.readN();
      const first = Math.floor(page / per) * per;
      if (first !== this.readFirst) { this.readFirst = first; this.applyZoom(false); }
      return;
    }
    const el = this.pageEls[page];
    if (el) this.scroller.scrollTo({ top: el.offsetTop - 16, behavior: smooth ? 'smooth' : 'auto' });
  }

  /** `page-width`, `page-fit` ou fator (1 = 100%). No Modo de Leitura o ajuste é sempre à tela. */
  setZoom(z: ZoomSpec): void {
    this.zoomSpec = typeof z === 'number' ? Math.max(0.1, Math.min(8, z)) : z;
    this.applyZoom();
    this.controls.sync();
  }

  getZoom(): { spec: ZoomSpec; factor: number } { return { spec: this.zoomSpec, factor: this.zoomFactor }; }

  /** PDF do layout de IMPRESSÃO (o pintor de referência do motor), em qualquer modo de exibição. */
  exportPdf(): Uint8Array {
    const lay = this.printLayout();
    if (lay && this.isRust(lay)) return lay.pdf();
    if (!lay || !this.full) throw new Error('document not loaded');
    return renderPdf(lay, { navigation: pdfNavigation(this.full, lay) });
  }

  /** Imprime pelo PDF do motor (não pelo que está na tela): `udv-print` cancelável. */
  print(): void {
    if (!this.hasDocument()) return;
    const pdf = this.exportPdf();
    if (!this.dispatchEvent(new CustomEvent('udv-print', { cancelable: true, detail: { pdf } }))) return;
    const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0;visibility:hidden';
    frame.onload = () => {
      try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
      catch { window.open(url, '_blank', 'noopener,noreferrer'); }
      setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60_000);
    };
    frame.src = url;
    document.body.appendChild(frame);
  }

  /** Baixa o arquivo ORIGINAL: `udv-download` cancelável (bytes + nome). */
  /** Nome do arquivo de origem (do `src`), ou `documento.<ext>`. */
  private sourceName(doc: boolean): string {
    const src = this.getAttribute('src');
    let name = '';
    try { name = src ? decodeURIComponent(src.split(/[?#]/)[0]!.split('/').pop() ?? '') : ''; } catch { /* nome ilegível */ }
    return /\.(docx|docm|dotx|doc|dot)$/i.test(name) ? name : `documento.${doc ? 'doc' : 'docx'}`;
  }

  private save(data: Uint8Array, type: string, name: string): void {
    const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** O arquivo é um .doc? O motor TS pergunta ao `isWordBinary`; o Rust (que já o abriu pelo `uo-doc.wasm`), à assinatura. */
  private isLegacy(bytes: Uint8Array): boolean {
    return this.rust ? isCompoundFile(bytes) : isWordBinary(bytes);
  }

  /** Baixa o arquivo ORIGINAL (.docx/.doc): `udv-download` cancelável. */
  download(): void {
    const bytes = this.fileBytes;
    if (!bytes) return;
    const doc = this.isLegacy(bytes);
    const name = this.sourceName(doc);
    if (!this.dispatchEvent(new CustomEvent('udv-download', { cancelable: true, detail: { bytes, filename: name } }))) return;
    this.save(bytes, doc ? 'application/msword' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name);
  }

  /** Baixa o PDF do layout de impressão (o mesmo de `print()`): `udv-download-pdf` cancelável. */
  downloadPdf(): void {
    if (!this.hasDocument() || !this.fileBytes) return;
    const pdf = this.exportPdf();
    const name = this.sourceName(this.isLegacy(this.fileBytes)).replace(/\.[^.]+$/, '.pdf');
    if (!this.dispatchEvent(new CustomEvent('udv-download-pdf', { cancelable: true, detail: { pdf, filename: name } }))) return;
    this.save(pdf, 'application/pdf', name);
  }

  toggleFullscreen(): void {
    if (this.root.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {});
    else if (document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {});
  }

  private onFullscreenChange = (): void => { this.controls.wake(); this.controls.sync(); };

  private scrollFraction(): number {
    const s = this.scroller, max = s.scrollHeight - s.clientHeight;
    return max > 0 ? Math.max(0, Math.min(1, s.scrollTop / max)) : 0;
  }

  private scrollToFraction(f: number): void {
    const s = this.scroller;
    s.scrollTop = f * (s.scrollHeight - s.clientHeight);
  }

  /** Modo de Leitura: bloco anterior/seguinte. */
  private nudgeRead(dir: 1 | -1): void {
    const n = this.readN(), total = this.getPageCount();
    const next = this.readFirst + dir * n;
    if (next >= total || next + n <= 0) return;
    this.readFirst = Math.max(0, next);
    this.applyZoom(false);
    this.announce(this.positionTextAt(this.readFirst));
  }

  /** Navegação pela barra/teclado: anda e anuncia a página de destino. */
  private stepTo(page: number): void {
    const total = this.getPageCount();
    if (!total) return;
    this.goToPage(Math.max(0, Math.min(total - 1, page)));
  }

  /** Teclado no slider de progresso. */
  private progressStep(st: ProgressStep): void {
    if (this.view === 'web') {
      const d = st === 'next' ? 0.05 : st === 'prev' ? -0.05 : st === 'pagenext' ? 0.2 : st === 'pageprev' ? -0.2 : 0;
      this.scrollToFraction(st === 'home' ? 0 : st === 'end' ? 1 : Math.max(0, Math.min(1, this.scrollFraction() + d)));
      this.announce(`${Math.round(this.scrollFraction() * 100)}%`);
      return;
    }
    if (this.view === 'read' && (st === 'next' || st === 'prev')) { this.nudgeRead(st === 'next' ? 1 : -1); return; }
    const i = this.index, total = this.getPageCount();
    this.stepTo(st === 'home' ? 0 : st === 'end' ? total - 1 : st === 'next' ? i + 1 : st === 'prev' ? i - 1 : st === 'pagenext' ? i + 5 : i - 5);
  }

  private controlsHost(): ControlsHost {
    return {
      available: (it: ControlItem) => {
        if (it === 'nav' || it === 'counter' || it === 'thumbnails') return this.view !== 'web';
        if (it === 'zoom') return this.view !== 'read';
        if (it === 'outline') return this.notes.headings.length > 0;
        if (it === 'comments') return this.notes.comments.length > 0;
        return true;
      },
      count: () => this.getPageCount(),
      counter: () => {
        const total = this.getPageCount();
        if (!total || this.view === 'web') return '';
        if (this.view !== 'read') return `${this.index + 1} / ${total}`;
        const last = Math.min(total, this.readFirst + this.readN());
        return last > this.readFirst + 1 ? `${this.readFirst + 1}–${last} / ${total}` : `${this.readFirst + 1} / ${total}`;
      },
      prev: () => (this.view === 'read' ? this.nudgeRead(-1) : this.stepTo(this.index - 1)),
      next: () => (this.view === 'read' ? this.nudgeRead(1) : this.stepTo(this.index + 1)),
      step: (st) => this.progressStep(st),
      positionText: () => this.positionText(),
      announce: (text) => this.announce(text),
      progress: () => {
        if (this.view !== 'read') return this.scrollFraction();
        const total = this.getPageCount();
        return total ? Math.min(1, (this.readFirst + this.readN()) / total) : 0;
      },
      seek: (f) => (this.view === 'read' ? this.goToPage(Math.floor(f * this.getPageCount())) : this.scrollToFraction(f)),
      zoom: () => this.getZoom(),
      setZoom: (z) => this.setZoom(z),
      view: () => this.view,
      setView: (v) => this.setView(v),
      navTab: () => this.navTab,
      toggleNav: (tab) => this.setNav(this.navTab === tab ? null : tab),
      commentsOpen: () => this.commentsOpen,
      toggleComments: () => this.setComments(!this.commentsOpen),
      download: () => this.download(),
      downloadPdf: () => this.downloadPdf(),
      print: () => this.print(),
      isFullscreen: () => this.root.fullscreenElement === this.wrap,
      toggleFullscreen: () => this.toggleFullscreen(),
    };
  }

  /** Ctrl +/−/0: zoom do viewer (não o do navegador); no Modo de Leitura, ← → e companhia. */
  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.view === 'read' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key;
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' || k === 'ArrowDown') this.nudgeRead(1);
      else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') this.nudgeRead(-1);
      else if (k === 'Home') this.goToPage(0);
      else if (k === 'End') this.goToPage(this.getPageCount() - 1);
      else return;
      e.preventDefault();
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || this.hasAttribute('nozoom') || this.view === 'read') return;
    if (e.key === '+' || e.key === '=') { this.setZoom(this.zoomFactor * 1.25); e.preventDefault(); }
    else if (e.key === '-') { this.setZoom(this.zoomFactor / 1.25); e.preventDefault(); }
    else if (e.key === '0') { this.setZoom(this.view === 'web' ? 1 : 'page-width'); e.preventDefault(); }
  };

  /** Ctrl + roda: zoom do viewer; no Modo de Leitura a roda vira o bloco. */
  private onWheel = (e: WheelEvent): void => {
    if (!this.layout) return;
    if (this.view === 'read' && !e.ctrlKey && !e.metaKey) {
      if ((e.target as HTMLElement).closest('.udv-nav, .udv-comments, .uoc-bar')) return; // painéis rolam
      e.preventDefault();
      const now = performance.now();
      if (now < this.wheelLock || Math.abs(e.deltaY) < 4) return;
      this.wheelLock = now + 350;
      this.nudgeRead(e.deltaY > 0 ? 1 : -1);
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || this.hasAttribute('nozoom') || this.view === 'read') return;
    e.preventDefault();
    this.setZoom(this.zoomFactor * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  };
}

// guarda: o módulo carregado duas vezes (dois bundles na mesma página) não lança
if (!customElements.get('universal-document-viewer')) customElements.define('universal-document-viewer', UniversalDocumentViewerElement);
