import {
  FORMATTING_POLICY_PRESETS,
  GRADIENT_PRESETS,
  GRADIENT_VARIANTS,
  POLICY_GUARDS,
  TEXTBOX_TEMPLATES,
  gradientVariations,
  resolvePolicy
} from "./chunks/chunk-GJDMHLH5.js";
import {
  hfTemplates
} from "./chunks/chunk-P7M2B3K4.js";
import {
  WORD_PATTERNS,
  isLanguageTag
} from "./chunks/chunk-3YUDTD4S.js";
import {
  configureSpellcheck,
  registerDictionary,
  registerSpellcheck,
  spellcheckAvailable
} from "./chunks/chunk-3C5HC2QA.js";
import {
  ColorSchemeWatcher,
  PluginRegistry,
  forceColorScheme,
  themeMode
} from "./chunks/chunk-ZDDXQ6FN.js";
import {
  FontResolver,
  METRIC_SUBSTITUTES,
  isFontFile
} from "./chunks/chunk-YYO3O35S.js";
import {
  COMPACT_NARROW_WIDTH
} from "./chunks/chunk-AJWW33KP.js";
import {
  onBrowserLangChange,
  pickLabels,
  uiLang
} from "./chunks/chunk-UQLZENDR.js";
import "./chunks/chunk-WSFCRVEQ.js";

// src/shell-font.ts
var ShellFont = class {
  constructor(bytes, lookup) {
    this.bytes = bytes;
    this.lookup = lookup;
  }
  bytes;
  lookup;
  glyphs = /* @__PURE__ */ new Map();
  /** `SfntFont.glyphId(cp)` (0 = .notdef; 0 too before the engine started or for bytes the parser refuses). */
  glyphId(cp) {
    const hit = this.glyphs.get(cp);
    if (hit !== void 0) return hit;
    const f = this.lookup();
    if (!f) return 0;
    const g = f(this.bytes, [cp])?.[0] ?? 0;
    if (this.glyphs.size >= 4096) this.glyphs.clear();
    this.glyphs.set(cp, g);
    return g;
  }
};

// ../../../shared/ui/src/link-address.ts
var MAX_LINK_ADDRESS_LENGTH = 2048;
var MAX_INPUT_LENGTH = MAX_LINK_ADDRESS_LENGTH * 4;
var BLOCKED_SCHEMES = /* @__PURE__ */ new Set(["javascript", "vbscript", "data", "blob"]);
var TLD = [
  "com|org|net|gov|edu|mil|int|info|biz|io|dev|app|ai|co|me|tv|eu",
  "br|pt|us|uk|de|fr|es|it|nl|be|ch|at|ie|pl|se|no|dk|fi|ru",
  "mx|ar|cl|pe|uy|py|bo|ec|ve|gt|cr|pa|do|hn|sv|ni|cu|pr|ca",
  "jp|cn|in|kr|au|nz|za"
].join("|");
var SCHEME_RE = /^([a-z][a-z0-9+.-]+):(.?)/i;
var WEB_RE = /^https?:\/\/[^\s/?#\\]+(?:[/?#]\S*)?$/i;
var MAILTO_RE = /^mailto:[^\s?@]+@[^\s?@]+(?:\?\S*)?$/i;
var EMAIL_RE = /^[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u;
var WWW_RE = /^www\.\S+$/i;
var DOMAIN_RE = new RegExp(String.raw`^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:${TLD})(?::\d{1,5})?(?:[/?#]\S*)?$`, "iu");
var NEWLINE_TAB_RE = /[\t\n\r]/g;
var CONTROL_RE = /[\u0000-\u001F\u007F]/;
var LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
var accepted = (address) => ({ ok: true, address });
var rejected = (reason) => ({ ok: false, reason });
function trimEdges(input) {
  let start = 0;
  let end = input.length;
  while (start < end && input.charCodeAt(start) <= 32) start++;
  while (end > start && input.charCodeAt(end - 1) <= 32) end--;
  return input.slice(start, end);
}
function clean(input) {
  return trimEdges(input).replace(NEWLINE_TAB_RE, "");
}
function validWeb(address) {
  if (!WEB_RE.test(address)) return false;
  try {
    return new URL(address).hostname.length > 0;
  } catch {
    return false;
  }
}
function wellFormed(address) {
  return address.length <= MAX_LINK_ADDRESS_LENGTH && !CONTROL_RE.test(address) && !LONE_SURROGATE_RE.test(address);
}
function schemeOf(address) {
  const m = SCHEME_RE.exec(address);
  if (!m) return void 0;
  const [, scheme = "", next = ""] = m;
  return scheme.includes(".") && /\d/.test(next) ? void 0 : scheme.toLowerCase();
}
function withScheme(address, scheme, schemes) {
  if (BLOCKED_SCHEMES.has(scheme)) return rejected("scheme");
  if (!schemes) return accepted(address);
  if (!schemes.includes(scheme)) return rejected("scheme");
  if (scheme === "http" || scheme === "https") return validWeb(address) ? accepted(address) : rejected("invalid");
  if (scheme === "mailto") return MAILTO_RE.test(address) ? accepted(address) : rejected("invalid");
  return accepted(address);
}
function withoutScheme(address, schemes) {
  if (!schemes) return accepted(WWW_RE.test(address) ? `http://${address}` : address);
  if (EMAIL_RE.test(address)) return schemes.includes("mailto") ? accepted(`mailto:${address}`) : rejected("scheme");
  if (!WWW_RE.test(address) && !DOMAIN_RE.test(address)) return rejected("invalid");
  const web = schemes.includes("http") ? "http" : schemes.includes("https") ? "https" : null;
  if (!web) return rejected("scheme");
  const full = `${web}://${address}`;
  return validWeb(full) ? accepted(full) : rejected("invalid");
}
function normalizeLinkAddress(input, schemes) {
  if (input.length > MAX_INPUT_LENGTH) return rejected("invalid");
  const address = clean(input);
  if (!address) return rejected("empty");
  if (!wellFormed(address)) return rejected("invalid");
  if (address.startsWith("#")) return address.length > 1 && !/\s/.test(address) ? accepted(address) : rejected("invalid");
  const scheme = schemeOf(address);
  return scheme ? withScheme(address, scheme, schemes) : withoutScheme(address, schemes);
}
function parseLinkSchemes(attr) {
  if (attr === null) return null;
  return attr.split(/[\s,]+/).map((s) => s.replace(/:$/, "").toLowerCase()).filter(Boolean);
}

// ../viewer/src/engine-error.ts
var EngineStartError = class extends Error {
  constructor(reason, message, options) {
    super(message, options?.cause === void 0 ? void 0 : { cause: options.cause });
    this.reason = reason;
    this.name = "EngineStartError";
  }
  reason;
};
var TEXTS = {
  en: {
    "no-webassembly": {
      title: "This document cannot be shown",
      body: "The document engine needs WebAssembly, which this browser does not support or does not allow on this page."
    },
    load: {
      title: "This document cannot be shown",
      body: "The document engine could not be loaded. Check the connection and reload the page."
    }
  },
  pt: {
    "no-webassembly": {
      title: "N\xE3o \xE9 poss\xEDvel mostrar este documento",
      body: "O motor de documentos precisa de WebAssembly, que este navegador n\xE3o suporta ou n\xE3o permite nesta p\xE1gina."
    },
    load: {
      title: "N\xE3o \xE9 poss\xEDvel mostrar este documento",
      body: "N\xE3o foi poss\xEDvel carregar o motor de documentos. Verifique a conex\xE3o e recarregue a p\xE1gina."
    }
  },
  es: {
    "no-webassembly": {
      title: "No se puede mostrar este documento",
      body: "El motor de documentos necesita WebAssembly, que este navegador no admite o no permite en esta p\xE1gina."
    },
    load: {
      title: "No se puede mostrar este documento",
      body: "No se pudo cargar el motor de documentos. Comprueba la conexi\xF3n y vuelve a cargar la p\xE1gina."
    }
  }
};
function engineErrorText(lang, reason) {
  return pickLabels(lang, TEXTS)[reason];
}
function showEngineError(host, lang, reason) {
  host.querySelector(":scope > [data-uo-engine-error]")?.remove();
  const t = engineErrorText(lang, reason);
  const box = document.createElement("div");
  box.setAttribute("data-uo-engine-error", reason);
  box.setAttribute("role", "alert");
  box.setAttribute("part", "engine-error");
  box.style.cssText = "box-sizing:border-box;max-width:36em;margin:48px auto;padding:16px 20px;border-radius:8px;background:var(--u-color-error-container, light-dark(#ffdad6, #93000a));color:var(--u-color-on-error-container, light-dark(#410002, #ffdad6));font:14px/1.5 var(--uo-font, system-ui, sans-serif);text-align:start;";
  const title = document.createElement("strong");
  title.style.cssText = "display:block;font-size:15px;margin-bottom:4px;";
  title.textContent = t.title;
  const body = document.createElement("div");
  body.textContent = t.body;
  box.append(title, body);
  host.append(box);
  return box;
}

// src/universal-write.ts
var parseIdList = (v) => (v ?? "").split(/[\s,]+/).filter(Boolean);
var QUEUED_LOADS = /* @__PURE__ */ new Set(["load", "loadDocx", "loadOdt", "newDocument"]);
var DEFAULT_FONT = "Liberation Sans";
var DEFAULT_FONT_CSS = `"${DEFAULT_FONT}"`;
var cssFamily = (family) => `"${family.replace(/["\\]/g, "\\$&")}"`;
var Registry = class {
  constructor(sets) {
    this.sets = sets;
  }
  sets;
  /** changes at every registration (the face cache is dropped) */
  version = 0;
  /** Registra uma variante de fonte (ex.: fontes EMBEDADAS do .docx). */
  register(family, variant, font) {
    (this.sets[family] ??= {})[variant] = font;
    this.lower = void 0;
    this.version++;
  }
  /** nome em minúsculas → nome registrado (o Word ignora maiúsculas no nome da fonte:
   *  a galeria de marcas-d'água grava font-family "calibri") */
  lower;
  get(family) {
    const s = this.sets[family];
    if (s) return s;
    this.lower ??= new Map(Object.keys(this.sets).map((k2) => [k2.toLowerCase(), k2]));
    const k = this.lower.get(family.toLowerCase());
    return k === void 0 ? void 0 : this.sets[k];
  }
};
var UniversalWriteElement = class _UniversalWriteElement extends HTMLElement {
  pageDark = false;
  fonts = null;
  /** bytes crus de cada fonte (família→variante) para embutir no PDF exportado. */
  fontBytes = {};
  /** nomes de família com QUALQUER FontFace carregado (p/ escolher a família CSS). */
  loadedFamilyNames = /* @__PURE__ */ new Set();
  /** Resolvedor de fontes ÚNICO dos apps (shared/fonts): host, Local Font
   *  Access, instaladas pelo nome, substitutas abertas, padrão. */
  fontResolver = FontResolver.shared();
  unsubscribeFonts = null;
  /** Arquivo de cada fonte de métrica que tem bytes (nome p/ o PDF + bytes):
   *  o PDF embute EXATAMENTE o arquivo cujas métricas posicionaram o texto. */
  fontFiles = /* @__PURE__ */ new WeakMap();
  /** the faces asked so far, while the registry's version stays */
  faceCache = /* @__PURE__ */ new Map();
  faceCacheVersion = -1;
  /** layout de 2º plano pendente (queueRefresh): o timer e quando o 1º pedido chegou */
  refreshTimer = 0;
  container;
  input;
  topbarEl;
  bottombarEl;
  /** linha entre as barras: painel lateral do início, páginas e painel lateral do fim */
  mainEl;
  /** painéis laterais do hospedeiro (light DOM: slot="side-start" / slot="side") */
  sideStartEl;
  sideEl;
  sideObserver = null;
  sideWidths = { start: 0, end: 0 };
  chromeSync = null;
  chromeNotice = null;
  noticeState = null;
  selection = {
    anchor: { para: 0, offset: 0 },
    focus: { para: 0, offset: 0 }
  };
  view = "print";
  readFirstPage = 0;
  // 1ª página do bloco visível no modo Leitura
  readWheelLock = false;
  // 1 bloco por gesto de scroll
  zoom = 1;
  showMarks = false;
  canvases = [];
  caretVisible = true;
  /** Render "como impresso" (print() e o corpus-lab): sem caret, sem esmaecer
   *  cabeçalho/rodapé e sem sombreamento de campo/comentário — adornos de TELA
   *  que o Word também não imprime. */
  printRender = false;
  spellOff = false;
  caretTimer = 0;
  readResizeQueued = false;
  /** último toque longo (a seleção do dedo) */
  longPressAt = { t: -1e9, x: 0, y: 0 };
  /** Ao soltar o dedo depois do toque longo, o navegador pode mandar o "clique" do toque
   *  no mesmo ponto: ele não pode mover o caret nem escolher o item que abriu sob o dedo. */
  swallowLongPressClick = (e) => {
    const lp = this.longPressAt;
    if (!e.isTrusted || performance.now() - lp.t > 800 || Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 24) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  handleWindowResize = () => {
    if (this.view !== "read" || this.readResizeQueued) return;
    this.readResizeQueued = true;
    requestAnimationFrame(() => {
      this.readResizeQueued = false;
      if (!this.isConnected) return;
      this.refreshView();
    });
  };
  onSelectionChange = null;
  /** Fontes em memória usadas pela inicialização automática, sem fetch/backend. */
  fontAssets;
  /** Documento inicial em memória usado pela inicialização automática. */
  documentSource;
  initialization = null;
  initialized = false;
  /** plugins de todas as instâncias (register) — o registro de shared/ui */
  static registry = new PluginRegistry({
    name: "universal-write",
    install: (el, plugin) => {
      if (el.plugins.has(plugin.id)) return false;
      el.use(plugin);
      return true;
    },
    uninstall: (el, plugin) => {
      if (el.plugins.get(plugin.id) === plugin) el.unuse(plugin.id);
    }
  });
  /**
   * Registra um plugin para TODAS as instâncias, como o `Quill.register`: as
   * conectadas o recebem na hora e as próximas ao conectar. `use()` continua
   * valendo para instalar só numa instância. Registrar outro plugin com o mesmo
   * id troca o anterior. Conflito numa instância vira aviso no console.
   */
  static register(plugin) {
    _UniversalWriteElement.registry.register(plugin);
  }
  /** Tira um plugin do registro global e das instâncias que o receberam por ele. */
  static unregister(id) {
    return _UniversalWriteElement.registry.unregister(id);
  }
  plugins = /* @__PURE__ */ new Map();
  pluginCleanups = /* @__PURE__ */ new Map();
  inlineRenderers = /* @__PURE__ */ new Map();
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      /* claro/escuro: herda o color-scheme do contexto (theme="light|dark" for\xE7a);
         UMA cor de fundo para mesa, barras, r\xE9gua e pain\xE9is (--uw-background) */
      /* isolation: os z-index internos (barras sticky, pain\xE9is, camada flutuante)
         ficam contidos no componente e n\xE3o passam por cima do header da p\xE1gina */
      :host {
        display:block; overflow:auto; position:relative; outline:none; isolation:isolate;
        --uw-bg: var(--uw-background, var(--u-color-surface-container-low, light-dark(#f5f3f7, #1b1b1f)));
        background: var(--uw-desk, var(--uw-bg));
      }
      /* p\xE1ginas lado a lado quando o zoom abre espa\xE7o (como no app de refer\xEAncia) */
      .pages {
        padding: 24px;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-content: flex-start;
        gap: 24px;
      }
      :host(.view-web) .pages, :host(.view-draft) .pages { padding: 0; display: block; }
      /* borda sutil em vez de sombra (outline n\xE3o afeta o tamanho do canvas) */
      .page { background:white; outline:1px solid var(--md-outline-variant, rgba(0,0,0,.18)); outline-offset:-1px; display:block; cursor:text; flex: none; }
      /* toque longo \xE9 o menu de contexto do editor: sem o bal\xE3o/lupa do sistema */
      .page { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
      :host(.view-web) .page, :host(.view-draft) .page { margin: 0 auto; }
      :host(.view-web) .page, :host(.view-draft) .page { outline:none; }
      /* Web/Rascunho s\xE3o CONT\xCDNUOS: sem "desk" cinza em volta \u2014 o fundo \xE9 a
         pr\xF3pria cor da p\xE1gina (a folha preenche a largura). */
      :host(.view-web), :host(.view-draft) { background: #ffffff; }
      :host(.view-web.page-dark), :host(.view-draft.page-dark) { background: #1e1e1e; }
      :host(.view-read.page-dark) { background: #1e1e1e; }
      /* Leitura: fundo da COR DA P\xC1GINA; p\xE1ginas em RAIAS lado a lado, sem
         espa\xE7o entre elas \u2014 a borda sutil de cada p\xE1gina vira o divisor da raia.
         As p\xE1ginas fora do bloco vis\xEDvel ficam display:none. */
      :host(.view-read) { background:#ffffff; }
      :host(.view-read) .pages { flex-wrap: nowrap; align-items: center; justify-content: center; align-content: center; min-height: 100%; gap: 0; padding: 0; }
      /* sem moldura ao redor; o divisor aparece S\xD3 entre p\xE1ginas (borda esq.) */
      :host(.view-read) .page { cursor:default; outline: none; }
      :host(.view-read) .page.read-divider { border-left: 1px solid var(--md-outline-variant, rgba(0,0,0,.18)); }
      :host(.view-outline) .page { outline:none; }
      textarea.proxy { position:absolute; opacity:0; width:1px; height:1em; padding:0; border:0; resize:none; }
      /* al\xE7as da sele\xE7\xE3o no toque, como no Google Docs no celular: gotas na cor de destaque
         sob o in\xEDcio e o fim; a \xE1rea de toque \xE9 maior que o desenho */
      .uw-handle { position:absolute; z-index:25; width:22px; height:22px; margin:0; padding:0; border:0;
        background: var(--u-color-primary, #1a73e8); touch-action:none; -webkit-user-select:none; user-select:none; }
      .uw-handle[hidden] { display:none; }
      .uw-handle::before { content:""; position:absolute; inset:-12px; }
      .uw-handle-start { border-radius: 50% 0 50% 50%; }
      .uw-handle-end { border-radius: 0 50% 50% 50%; }
      /* barra de a\xE7\xF5es da sele\xE7\xE3o no toque (o navegador n\xE3o mostra a do sistema sobre
         um canvas): acima da sele\xE7\xE3o, some enquanto as al\xE7as s\xE3o arrastadas */
      .uw-touchbar { position:absolute; z-index:26; display:flex; align-items:center; gap:0; padding:4px;
        border-radius:10px; background: var(--u-color-inverse-surface, #303034); color: var(--u-color-on-inverse-surface, #f2f0f4);
        box-shadow: 0 4px 16px rgba(0,0,0,.28); font: 500 14px/1 var(--uo-font, system-ui, sans-serif); white-space:nowrap;
        -webkit-user-select:none; user-select:none; touch-action:manipulation; }
      .uw-touchbar[hidden] { display:none; }
      .uw-touchbar button { border:0; background:transparent; color:inherit; font:inherit; padding:10px 12px; border-radius:7px; cursor:pointer; }
      .uw-touchbar button:active { background: rgba(255,255,255,.14); }
      .uw-touchbar button[hidden] { display:none; }
      /* barras opcionais (topbar/bottombar) \u2014 sticky para preservar o scroll do host */
      /* sticky nos DOIS eixos (left:0) \u2014 sen\xE3o a barra rola junto quando o
         documento gera scroll horizontal (ex.: zoom alto). A largura \xE9 a do
         viewport (o host de scroll), ent\xE3o cobre a faixa vis\xEDvel em qualquer
         posi\xE7\xE3o de scroll. */
      .uw-topbar, .uw-bottombar { position: sticky; left: 0; z-index: 30; flex: none;
        width: 100%; box-sizing: border-box;
        background: var(--uo-bar-bg, var(--uw-bg)); color: var(--u-color-on-surface, light-dark(#1b1b1f, #e3e2e6)); }
      .uw-topbar { top: 0; border-bottom: 1px solid var(--u-color-outline-variant, rgba(0,0,0,.14)); }
      .uw-bottombar { bottom: 0; border-top: 1px solid var(--u-color-outline-variant, rgba(0,0,0,.14)); }
      .uw-topbar:empty, .uw-bottombar:empty { display: none; }
      /* pain\xE9is laterais do hospedeiro (slot="side" / slot="side-start"): abaixo das
         barras e ao lado das p\xE1ginas, que encolhem e recentralizam. A linha cresce at\xE9
         a p\xE1gina mais larga (zoom alto): o painel fica preso \xE0 borda vis\xEDvel (sticky)
         e rola sozinho na altura entre as barras. Vazio ou oculto n\xE3o ocupa espa\xE7o. */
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
    this.container = document.createElement("div");
    this.container.className = "pages";
    this.topbarEl = document.createElement("div");
    this.topbarEl.className = "uw-topbar";
    this.bottombarEl = document.createElement("div");
    this.bottombarEl.className = "uw-bottombar";
    this.sideStartEl = this.makeSideSlot("side-start");
    this.sideEl = this.makeSideSlot("side");
    this.mainEl = document.createElement("div");
    this.mainEl.className = "uw-main";
    this.mainEl.append(this.sideStartEl, this.container, this.sideEl);
    this.input = document.createElement("textarea");
    this.input.className = "proxy";
    this.input.setAttribute("aria-hidden", "true");
    root.append(style, this.topbarEl, this.mainEl, this.bottombarEl, this.input);
    this.colorScheme = new ColorSchemeWatcher(root, this, (theme) => {
      this.dispatchEvent(new CustomEvent("uw-theme-change", { detail: { theme } }));
    });
    this.bindEvents();
  }
  // ───────────────────────── painéis laterais do hospedeiro ─────────────────────────
  /** Envoltório de um slot de painel lateral (part = nome do slot). */
  makeSideSlot(name) {
    const wrap = document.createElement("div");
    wrap.className = "uw-side";
    wrap.setAttribute("data-side", name);
    wrap.setAttribute("part", name);
    wrap.setAttribute("data-empty", "");
    const slot = document.createElement("slot");
    slot.setAttribute("name", name);
    wrap.appendChild(slot);
    return wrap;
  }
  /** Mede barras e painéis: altura do painel (entre as barras) e as larguras que ele
   *  tira das páginas; largura mudou → o Modo de Leitura/Web refazem o ajuste. */
  measureSides() {
    const top = this.topbarEl.offsetHeight, bottom = this.bottombarEl.offsetHeight;
    this.mainEl.style.setProperty("--uw-top-h", `${top}px`);
    this.mainEl.style.setProperty("--uw-side-h", `${Math.max(0, this.clientHeight - top - bottom)}px`);
    const start = this.sideStartEl.offsetWidth, end = this.sideEl.offsetWidth;
    this.sideStartEl.toggleAttribute("data-empty", start === 0);
    this.sideEl.toggleAttribute("data-empty", end === 0);
    if (start === this.sideWidths.start && end === this.sideWidths.end) return;
    this.sideWidths = { start, end };
    this.dispatchEvent(new CustomEvent("uw-side-resize", { detail: { start, end } }));
    if (this.view === "read") this.handleWindowResize();
  }
  observeSides() {
    if (this.sideObserver || typeof ResizeObserver === "undefined") return;
    this.sideObserver = new ResizeObserver(() => this.measureSides());
    for (const el of [this, this.topbarEl, this.bottombarEl, this.sideStartEl, this.sideEl]) this.sideObserver.observe(el);
    this.measureSides();
  }
  /** @internal Larguras (px) dos painéis laterais do hospedeiro: início e fim (0 = vazio/oculto). */
  sidePanelWidths() {
    return { ...this.sideWidths };
  }
  /** Largura visível para as páginas: a do elemento sem os painéis laterais do hospedeiro. */
  pagesViewportWidth() {
    return Math.max(0, (this.clientWidth || 1200) - this.sideWidths.start - this.sideWidths.end);
  }
  /** @internal O evento veio de dentro de um painel lateral do hospedeiro (slot side/side-start)? */
  isSidePanelEvent(e) {
    const path = e.composedPath();
    return path.includes(this.sideEl) || path.includes(this.sideStartEl);
  }
  // ───────────────────────── claro/escuro ─────────────────────────
  colorScheme;
  /** modo escolhido no menu das barras (Ver › Tema); o atributo `theme` vence */
  uiColorMode = null;
  /**
   * Tema efetivo da interface ('light' | 'dark'): o `color-scheme` do contexto
   * (herdado da página — `.u-dark`/`.u-light` do @universal-material, `light dark`
   * segue o SO, sem nada = claro) ou o que `theme="light|dark"` força. Muda em
   * tempo real e avisa com `uw-theme-change` ({ theme }).
   */
  get effectiveTheme() {
    return this.colorScheme.connected ? this.colorScheme.scheme : this.colorScheme.refresh();
  }
  /** @internal barras: a escolha do menu Ver › Tema (null = herdar o contexto). */
  setUiColorMode(mode) {
    this.uiColorMode = mode;
    this.applyColorScheme();
  }
  /** `theme` (ou a escolha do menu) → `color-scheme` no host; `auto`/ausente herda. */
  applyColorScheme() {
    const attr = this.getAttribute("theme");
    const m = attr === "black" || themeMode(attr) !== "auto" || attr === "auto" ? attr : this.uiColorMode;
    forceColorScheme(this.shadowRoot, m === "black" ? "dark" : themeMode(m) === "auto" ? null : themeMode(m));
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }
  // ─────────────────────── chrome (barras) ───────────────────────
  static get observedAttributes() {
    return ["topbar", "bottombar", "toolbar", "lang", "nospellcheck", "spellcheck-url", "spellcheck-languages", "spellcheck-default-lang", "hidden-commands", "theme", "formatting-policy", "link-schemes"];
  }
  // ─────────── the engine (Rust only; record core/docs/modules/uo-bindings.md "Write Rust-only (as built)") ───────────
  static engineSource;
  /**
   * Where the engine's .wasm comes from (without this, `chunks/uo-write-editor.wasm` next to the package). One module per
   * page: the first load wins.
   */
  static configureEngine(source) {
    _UniversalWriteElement.engineSource = source;
  }
  /** The element's Rust engine (null until the module is ready). */
  rust = null;
  /** The document API's implementation (`rust-engine.ts` `engineImpl`): null until the engine is ready. */
  impl = null;
  static rustStats = null;
  /** The load asked for before the engine was ready (the last one wins): it runs when the engine is. */
  queuedLoad = null;
  readyWaiters = [];
  /** Why the engine could not start (the last attempt); null when it did or has not been tried. */
  engineFailure = null;
  /** Memory and handles of the page's engine (null before the first element started it). */
  static engineStats() {
    return _UniversalWriteElement.rustStats?.() ?? null;
  }
  /** True once the engine is ready and the first document is open (`uw-ready` has been dispatched). */
  get ready() {
    return this.initialized;
  }
  /**
   * Resolves when the engine is ready and the first document is open (the moment `uw-ready` is dispatched); rejects with the
   * engine's failure (no WebAssembly, the module could not be loaded), which is also the `uw-engine-error` event.
   */
  whenReady() {
    if (this.initialized) return Promise.resolve();
    if (this.engineFailure && !this.initialization) return Promise.reject(this.engineFailure);
    return new Promise((resolve, reject) => {
      this.readyWaiters.push({ resolve, reject });
    });
  }
  /**
   * The document API runs in the engine: every public method of the document calls its implementation here. Before the
   * engine is ready, a load (`load`, `loadDocx`, `loadOdt`, `newDocument`) is queued and runs when it is (the last one
   * wins); any other call throws.
   */
  ex(name, args) {
    const impl = this.impl;
    if (!impl) {
      if (QUEUED_LOADS.has(name)) {
        this.queuedLoad = { name, args: Array.from(args) };
        return void 0;
      }
      throw new Error(`<universal-write>: ${name}() was called before the editing engine is ready (await element.whenReady())`);
    }
    const f = impl(name);
    if (!f) throw new Error(`<universal-write>: ${name}() has no engine implementation`);
    return f.apply(this, args);
  }
  /** `ex` for the element's own calls (repaint, caret, hit tests…): nothing to do before the engine is ready. */
  exq(name, args) {
    return this.impl ? this.ex(name, args) : void 0;
  }
  async startRust() {
    if (typeof WebAssembly === "undefined" && _UniversalWriteElement.engineSource?.js === void 0) throw new EngineStartError("no-webassembly", "<universal-write>: this browser has no WebAssembly (the editing engine needs it)");
    let m;
    try {
      m = await import("./chunks/rust-engine-XRZXCLUH.js");
      _UniversalWriteElement.rustStats = m.engineStats;
      const editor = await m.startRustEditor(this, () => _UniversalWriteElement.engineSource);
      this.rust = editor;
      this.impl = m.engineImpl(editor);
    } catch (error) {
      throw new EngineStartError("load", `<universal-write>: the editing engine could not be loaded: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    const ck = await import("./chunks/rust-chrome-kit-EBINH3TH.js");
    this.shellGlyphs = (bytes, cps) => ck.chromeBinding(this)?.glyphIds(bytes, cps) ?? null;
  }
  /** The engine did not start: the visible message, the `uw-engine-error` event, the waiters of `whenReady()`. */
  reportEngineFailure(error) {
    const e = error instanceof Error ? error : new Error(String(error));
    this.engineFailure = e;
    const reason = e instanceof EngineStartError ? e.reason : "load";
    showEngineError(this.container, uiLang(this), reason);
    this.dispatchEvent(new CustomEvent("uw-engine-error", { detail: { reason, error: e } }));
    for (const w of this.readyWaiters.splice(0)) w.reject(e);
  }
  attributeChangedCallback(name) {
    if (name === "theme") this.applyColorScheme();
    if (name === "formatting-policy" && !this.policyFromProperty) this.policyChanged();
    if (name === "link-schemes" && this.linkSchemeList === void 0) this.exq("syncLinkSchemes", []);
    if ((name === "topbar" || name === "bottombar" || name === "toolbar" || name === "lang" || name === "hidden-commands") && this.initialized) void this.updateChrome();
    if (name === "spellcheck-url" || name === "spellcheck-languages") this.applySpellcheckUrl();
  }
  /** Barra de ferramentas superior (única). */
  get topbar() {
    return this.hasAttribute("topbar");
  }
  set topbar(v) {
    if (v) this.setAttribute("topbar", "");
    else this.removeAttribute("topbar");
  }
  /** Visibilidade da barra inferior (status). */
  get bottombar() {
    return this.hasAttribute("bottombar");
  }
  set bottombar(v) {
    if (v) this.setAttribute("bottombar", "");
    else this.removeAttribute("bottombar");
  }
  chromeReq = 0;
  unsubscribeLang = null;
  chromeListenersBound = false;
  /** (Re)constrói as barras conforme os atributos topbar/bottombar. */
  async updateChrome() {
    const topbar = this.topbar;
    const bottombar = this.bottombar;
    if (!topbar && !bottombar) {
      this.topbarEl.replaceChildren();
      this.bottombarEl.replaceChildren();
      this.chromeSync = null;
      this.chromeNotice = null;
      return;
    }
    const req = ++this.chromeReq;
    const { setupChrome, barKit } = await import("./chunks/chrome-TULJ2I67.js");
    await (await import("./chunks/chrome-kit-OX2GBNBH.js")).prepareChromeKit(this);
    if (req !== this.chromeReq) return;
    const lang = uiLang(this);
    const handle = setupChrome(this, this.topbarEl, this.bottombarEl, { topbar, bottombar, lang, contributions: this.toolbarContributions(lang, barKit) });
    this.chromeSync = handle.sync;
    this.chromeNotice = handle.setNotice;
    handle.setNotice(this.noticeState);
    if (!this.chromeListenersBound) {
      const relay = () => this.chromeSync?.();
      this.addEventListener("uw-zoom", relay);
      this.addEventListener("uw-change", relay);
      this.chromeListenersBound = true;
    }
  }
  // ───────────────────────── carga ─────────────────────────
  async connectedCallback() {
    _UniversalWriteElement.registry.connect(this);
    this.applyColorScheme();
    this.colorScheme.connect();
    window.addEventListener("resize", this.handleWindowResize);
    for (const t of ["mousedown", "mouseup", "click"]) window.addEventListener(t, this.swallowLongPressClick, true);
    this.observeSides();
    this.fontResolver.suggestBaseUrl(this.getAttribute("fonts"));
    this.unsubscribeFonts ??= this.fontResolver.onChange((families) => this.onFontsResolved(families));
    this.unsubscribeLang ??= onBrowserLangChange(() => {
      if (this.initialized && !this.hasAttribute("lang")) void this.updateChrome();
    });
    if (this.initialized) this.startCaret();
    this.rust?.unpark();
    if (this.initialized && !this.chromeSync && (this.topbar || this.bottombar)) void this.updateChrome();
    if (!this.hasAttribute("manual-init")) await this.initialize().catch((e) => {
      if (e !== this.engineFailure) throw e;
    });
  }
  disconnectedCallback() {
    this.rust?.park();
    _UniversalWriteElement.registry.disconnect(this);
    this.colorScheme.disconnect();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
    window.removeEventListener("resize", this.handleWindowResize);
    this.cancelQueuedRefresh();
    for (const t of ["mousedown", "mouseup", "click"]) window.removeEventListener(t, this.swallowLongPressClick, true);
    this.sideObserver?.disconnect();
    this.sideObserver = null;
    window.clearInterval(this.caretTimer);
    this.caretTimer = 0;
    if (this.chromeSync) {
      this.chromeSync = null;
      this.chromeNotice = null;
      void import("./chunks/chrome-TULJ2I67.js").then((m) => {
        if (!this.isConnected) m.teardownChrome(this);
      });
    }
  }
  /**
   * Inicializa o componente. Com fonts + document em memória, não executa
   * nenhum fetch e funciona em apps estáticos, Electron e WebViews offline.
   */
  async initialize(options = {}) {
    if (this.initialized) return;
    if (!this.initialization) {
      this.initialization = this.initializeInternal(options).catch((error) => {
        this.initialization = null;
        throw error;
      });
    }
    await this.initialization;
  }
  async initializeInternal(options) {
    const suppliedFonts = options.fonts ?? this.fontAssets;
    const assets = suppliedFonts ?? await this.fetchDefaultFontAssets();
    await this.installFontAssets(assets);
    try {
      await this.startRust();
    } catch (error) {
      this.reportEngineFailure(error);
      throw error;
    }
    const queued = this.queuedLoad;
    this.queuedLoad = null;
    const source = options.document ?? this.documentSource;
    if (queued) this.ex(queued.name, queued.args);
    else if (source) this.loadDocumentSource(source);
    else {
      const src = this.getAttribute("src");
      if (src) {
        const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
        this.loadDocx(bytes);
      } else this.newDocument();
    }
    this.initialized = true;
    if (this.isConnected) this.startCaret();
    if (this.topbar || this.bottombar) void this.updateChrome();
    this.engineFailure = null;
    this.dispatchEvent(new CustomEvent("uw-ready", {
      detail: { offline: suppliedFonts !== void 0, plugins: this.pluginIds() }
    }));
    for (const w of this.readyWaiters.splice(0)) w.resolve();
  }
  loadDocumentSource(source) {
    const opts = { protected: source.protected ?? false };
    if ((source.format ?? "docx") === "odt") {
      this.loadOdt(source.bytes, opts);
    } else {
      this.loadDocx(source.bytes, opts);
    }
  }
  /**
   * A font of the shell's registry: a `ShellFont` (the bytes, and the glyph ids from the session module when asked: the
   * registry only answers `canvasFont`/`markerPreview` — wave B, W3).
   */
  layoutFont(bytes) {
    return new ShellFont(bytes, () => this.shellGlyphs);
  }
  /** the session module's glyph lookup (set when the engine starts) */
  shellGlyphs = null;
  async installFontAssets(assets) {
    const sets = {};
    this.fontBytes = {};
    for (const asset of assets) {
      const bytes = asset.data instanceof Uint8Array ? asset.data : new Uint8Array(asset.data);
      const weight = asset.weight ?? (asset.variant === "bold" || asset.variant === "boldItalic" ? "700" : "400");
      const style = asset.style ?? (asset.variant === "italic" || asset.variant === "boldItalic" ? "italic" : "normal");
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
  async fetchDefaultFontAssets() {
    const fontsBase = this.getAttribute("fonts") ?? "";
    const files = [
      // PADRÃO (open, sempre versionada) — Liberation Sans
      [DEFAULT_FONT, "liberationsans-regular.ttf", "regular"],
      [DEFAULT_FONT, "liberationsans-bold.ttf", "bold"],
      [DEFAULT_FONT, "liberationsans-italic.ttf", "italic"],
      [DEFAULT_FONT, "liberationsans-bolditalic.ttf", "boldItalic"],
      // Proprietárias — OPCIONAIS: presentes só no dev local; puladas (404) na
      // build/CI e em produção, onde tudo cai no fallback Liberation Sans.
      ["Aptos", "aptos-regular.ttf", "regular"],
      ["Aptos", "aptos-bold.ttf", "bold"],
      ["Aptos", "aptos-italic.ttf", "italic"],
      ["Aptos", "aptos-bolditalic.ttf", "boldItalic"],
      ["Calibri", "calibri.ttf", "regular"],
      ["Calibri", "calibrib.ttf", "bold"],
      ["Calibri", "calibrii.ttf", "italic"],
      ["Calibri", "calibriz.ttf", "boldItalic"]
    ];
    const assets = await Promise.all(files.map(async ([family, file, variant]) => {
      const resp = await fetch(`${fontsBase}/${file}`).catch(() => null);
      if (!resp?.ok) return null;
      const data = new Uint8Array(await resp.arrayBuffer());
      if (!isFontFile(data)) return null;
      return { family, variant, data };
    }));
    return assets.filter((a) => a !== null);
  }
  /** Instala um plugin na instância (sem registro global e sem backend). */
  use(plugin) {
    if (!plugin.id.trim()) throw new Error("plugin.id is required");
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
    this.dispatchEvent(new CustomEvent("uw-plugin-added", { detail: { id: plugin.id } }));
  }
  /** Remove o plugin e seus renderers; o conteúdo permanece com fallback textual. */
  unuse(id) {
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
    this.dispatchEvent(new CustomEvent("uw-plugin-removed", { detail: { id } }));
    return true;
  }
  pluginIds() {
    return [...this.plugins.keys()];
  }
  /** Contribuições dos plugins para as barras: encanamento interno da montagem
   *  (vai para o chrome pelas opções de setupChrome — não é API do elemento).
   *  Plugin que falha fica de fora (com aviso) — não derruba a barra inteira. */
  toolbarContributions(lang, ui) {
    const out = [];
    const kit = { ...ui, createBarButton: (o) => ui.createBarButton({ lang, ...o }) };
    for (const plugin of this.plugins.values()) {
      if (!plugin.toolbar) continue;
      try {
        out.push(plugin.toolbar({ editor: this, lang, theme: this.effectiveTheme, ui: kit }));
      } catch (e) {
        console.warn(`[universal-write] plugin "${plugin.id}": toolbar failed`, e);
      }
    }
    return out;
  }
  hiddenCommandList = null;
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
  setNotice(el, options = {}) {
    this.noticeState = el ? { el, tone: options.tone ?? "info" } : null;
    this.chromeNotice?.(this.noticeState);
  }
  /** Elemento do aviso atual ({@link setNotice}), ou null. */
  get notice() {
    return this.noticeState?.el ?? null;
  }
  /**
   * As partes do documento aberto cujo texto danificado (UTF-8 inválido) foi lido com U+FFFD (gate SEC2, 2ª rodada); [] num
   * arquivo são. O Word recusaria o arquivo; o editor abre, mostra o aviso de recuperação na faixa de avisos (se o host não
   * tiver um aviso seu ali) e despacha `uw-text-recovered` (`detail: { parts }`).
   */
  recoveredParts = [];
  /** O documento aberto tinha texto danificado que foi recuperado ({@link recoveredParts}). */
  get recovered() {
    return this.recoveredParts.length > 0;
  }
  /**
   * Ids ocultos nas barras, menus, menu de contexto e atalhos — comandos
   * (`new`, `open`, `print`…), menus (`file`), grupos e guias. Atributo
   * `hidden-commands` (separado por vírgula ou espaço) ou esta propriedade.
   * O equivalente ao `toolbar.removeItems` do CKEditor.
   */
  get hiddenCommands() {
    return this.hiddenCommandList ?? parseIdList(this.getAttribute("hidden-commands"));
  }
  set hiddenCommands(ids) {
    this.hiddenCommandList = [...ids];
    if (this.initialized) void this.updateChrome();
  }
  // ───────────────────── arquivos soltos ─────────────────────
  /** `nofiledrop`: o editor não abre nem insere arquivos soltos (o `uw-file-drop` continua). */
  get fileDropDisabled() {
    return this.hasAttribute("nofiledrop");
  }
  set fileDropDisabled(v) {
    if (v) this.setAttribute("nofiledrop", "");
    else this.removeAttribute("nofiledrop");
  }
  /**
   * Arquivos soltos sobre o elemento. Primeiro o `uw-file-drop` (cancelável,
   * `detail.files`): `preventDefault()` = o hospedeiro cuida (ex.: trocar o
   * documento depois de confirmar). Sem cancelar e sem `nofiledrop`: imagens
   * entram no ponto onde caíram (se a política de formatação permite imagens e o
   * documento é editável); outro arquivo segue para as barras (abrir .docx).
   * Devolve true quando o evento deve seguir para as barras.
   */
  handleFileDrop(files, e) {
    if (!files.length) return false;
    const ev = new CustomEvent("uw-file-drop", { detail: { files, clientX: e.clientX, clientY: e.clientY }, cancelable: true });
    if (!this.dispatchEvent(ev) || this.fileDropDisabled) return false;
    const IMG = /^image\/(png|jpeg|gif|bmp|webp)$/;
    if (!files.every((f) => IMG.test(f.type))) return true;
    const rp = this.resolvedFormattingPolicy();
    if (rp && !rp.allows("images") || !this.rust || this.locked() || this.view === "read") return false;
    const at = this.rust.frontApi().hitAt(e);
    if (at) this.setSelection(at, at);
    void (async () => {
      for (const f of files) await this.insertImage(new Uint8Array(await f.arrayBuffer()), f.type.slice(6).replace("jpeg", "jpg"));
      this.onSelectionChange?.();
      this.chromeSync?.();
    })();
    return false;
  }
  // ───────────────────── política de formatação ─────────────────────
  policyValue = null;
  policyFromProperty = false;
  policyResolved;
  /**
   * Política de formatação do hospedeiro (formatting-policy.ts): o que o usuário
   * pode formatar. Fora dela, comandos, menus, galerias, diálogos e atalhos somem,
   * a API recusa e o colar converte; o que já está no documento fica (carregar e
   * salvar não filtram). `null` = sem política. Atributo `formatting-policy` com o
   * nome de um preset (`template-document`); a propriedade, uma vez definida, manda.
   */
  get formattingPolicy() {
    if (this.policyFromProperty) return this.policyValue;
    return FORMATTING_POLICY_PRESETS[this.getAttribute("formatting-policy") ?? ""] ?? null;
  }
  set formattingPolicy(p) {
    this.policyValue = p ?? null;
    this.policyFromProperty = true;
    this.policyChanged();
  }
  /** A política normalizada em vigor (null = sem política). Uso das barras e das guardas da API. */
  resolvedFormattingPolicy() {
    if (this.policyResolved === void 0) this.policyResolved = resolvePolicy(this.formattingPolicy);
    return this.policyResolved;
  }
  policyChanged() {
    this.policyResolved = void 0;
    this.policyVersion++;
    if (this.initialized) void this.updateChrome();
    this.exq("syncFormattingPolicy", []);
    this.dispatchEvent(new CustomEvent("uw-formatting-policy-change", { detail: { policy: this.formattingPolicy } }));
  }
  policyVersion = 0;
  /** The `linkSchemes` property's list (undefined = the attribute rules). */
  linkSchemeList;
  /**
   * The schemes allowed in the hyperlinks inserted by the Link dialog, by the API or pasted (`http`, `https`, `mailto`…):
   * the `link-schemes` attribute (comma- or space-separated) or this property. Null/absent = no restriction (as always, links
   * to files too); with a list, an address without a scheme becomes `mailto:` (e-mail) or `http://` (web address) and the rest
   * is refused. `javascript:`, `vbscript:`, `data:` and `blob:` never go in.
   */
  get linkSchemes() {
    return this.linkSchemeList !== void 0 ? this.linkSchemeList : parseLinkSchemes(this.getAttribute("link-schemes"));
  }
  set linkSchemes(schemes) {
    this.linkSchemeList = schemes ? parseLinkSchemes(schemes.join(" ")) : null;
    this.exq("syncLinkSchemes", []);
  }
  /** The address of a link under `link-schemes` (ready to store) or why it is refused. */
  checkLinkAddress(address) {
    return normalizeLinkAddress(address, this.linkSchemes);
  }
  /** Chave de comparação (formatting-policy.ts) de um estilo do documento: pelo w:name
   *  interno em inglês ("heading 1" → heading1), senão pelo id. */
  styleKeyOf(id) {
    return this.ex("styleKeyOf", arguments);
  }
  /** Insere um inline atômico na seleção atual. */
  insertCustomInline(type, data, options = {}) {
    return this.ex("insertCustomInline", arguments);
  }
  // ───────── Modo de Exibição Protegido (mecânica do app de referência) ─────────
  /** Arquivos abertos entram protegidos: leitura até "Habilitar Edição". */
  protectedMode = false;
  isProtected() {
    return this.ex("isProtected", arguments);
  }
  enableEditing() {
    return this.ex("enableEditing", arguments);
  }
  /** Campos que podem referenciar outros componentes (TOC/PAGE/DATE...). */
  hasExternalFields() {
    return this.ex("hasExternalFields", arguments);
  }
  /** Edição bloqueada? (modo protegido ou visão de leitura) */
  locked() {
    return this.protectedMode || this.view === "read";
  }
  /**
   * Carrega um documento. Com format='auto' (padrão) detecta docx vs odt pelos
   * bytes. É a API única de carga (loadDocx/loadOdt são internos). Os bytes vêm
   * do hospedeiro, que já decidiu confiar neles: abre EDITÁVEL por padrão;
   * `{ protected: true }` abre em Modo Protegido (o atributo `src` e o Abrir da
   * barra continuam decidindo pelo Mark-of-the-Web / Documentos Confiáveis).
   */
  load(bytes, format = "auto", opts = {}) {
    return this.ex("load", arguments);
  }
  /** Carrega um .docx (bytes). opts.protected = decisão pelo critério do
   *  app de referência: Mark-of-the-Web (Electron lê o Zone.Identifier real; browser usa
   *  Trusted Documents). Default: protegido (conservador) — load() e documentSource
   *  passam `false` explícito (bytes do hospedeiro). */
  loadDocx(bytes, opts = {}) {
    return this.ex("loadDocx", arguments);
  }
  /**
   * Carrega um .odt (OpenDocument Text). Não há pacote OOXML original — ao
   * salvar como .docx o pkg é criado do zero (DocxPackage.empty()).
   */
  loadOdt(bytes, opts = {}) {
    return this.ex("loadOdt", arguments);
  }
  /**
   * Salva/exporta o documento no formato pedido. Com format='auto' (padrão)
   * usa o formato originalmente carregado (docx ou odt). API única de saída —
   * retorna Uint8Array (docx/odt/pdf/xps) ou string (html/markdown). Gate W5: `pdf` takes `signal` and `monitor` (as `exportPdf`).
   */
  save(format = "auto", opts = {}) {
    return this.ex("save", arguments);
  }
  // ───────────────────────── fontes no arquivo ─────────────────────────
  /** Opção "incorporar fontes no arquivo" deste documento. */
  getFontEmbedding() {
    return this.ex("getFontEmbedding", arguments);
  }
  /** Muda a opção (vale no próximo salvar .docx; marca o documento como alterado). */
  setFontEmbedding(settings) {
    return this.ex("setFontEmbedding", arguments);
  }
  /**
   * Salva o .docx aplicando a opção de fontes (resolvedor único + gravação em
   * shared/fonts): ligada, acrescenta as famílias usadas que ainda não estão
   * no arquivo; desligada, tira as incorporadas — como o Word. O que ficou de
   * fora (fonte comum, licença, sem o arquivo) vai no evento
   * `uw-font-embedding` (detail: EmbeddingPlan resumido).
   */
  saveDocxWithFonts() {
    return this.ex("saveDocxWithFonts", arguments);
  }
  /** Documento novo como o Word grava um em branco: estilos (Normal, títulos,
   *  citações… e os latentes), tema do Office, configurações e A4 com margens
   *  3/2,5 cm (docx-core/blank.ts, medido no oráculo). O idioma do texto é o
   *  `spellcheck-default-lang`, quando dado (o Word grava o do idioma de edição). */
  newDocument() {
    return this.ex("newDocument", arguments);
  }
  setDarkPage(dark) {
    this.pageDark = dark;
    this.classList.toggle("page-dark", dark);
    this.refreshView();
    this.paint();
  }
  editingHeaderFooter() {
    return this.ex("editingHeaderFooter", arguments);
  }
  /** true quando o foco está DENTRO de uma caixa de texto. */
  editingTextbox() {
    return this.ex("editingTextbox", arguments);
  }
  enterHeaderFooter(kind, activePage = 0, silent = false) {
    return this.ex("enterHeaderFooter", arguments);
  }
  exitHeaderFooter(silent = false, relayout = true) {
    return this.ex("exitHeaderFooter", arguments);
  }
  /** Sai da edição da caixa (`silent`: sem rediagramar — desfazer/refazer, que
   *  rediagrama depois de restaurar). */
  exitTextbox(silent = false) {
    return this.ex("exitTextbox", arguments);
  }
  // ───────────────────────── API pública ─────────────────────────
  setView(v) {
    return this.ex("setView", arguments);
  }
  getView() {
    return this.view;
  }
  /** Nº de raias (páginas lado a lado) — escala com a largura: ~2 em 1440p,
   *  3 em 2560px, 4 em 4K. (largura-alvo por página ≈ 880px) */
  readPagesPerView() {
    return Math.max(1, Math.round((this.pagesViewportWidth() || 1200) / 880));
  }
  /** Exibe só o bloco de N páginas a partir de readFirstPage; oculta as demais. */
  applyReadSpread() {
    const n = this.readPagesPerView();
    const total = this.canvases.length;
    this.readFirstPage = Math.max(0, Math.min(this.readFirstPage, Math.max(0, total - 1)));
    const a = this.readFirstPage, b = a + n;
    this.canvases.forEach((c, i) => {
      const shown = i >= a && i < b;
      c.style.display = shown ? "" : "none";
      c.classList.toggle("read-divider", shown && i > a);
    });
  }
  /** Navega ±1 bloco (N páginas) no modo Leitura. */
  nudgeRead(dir) {
    const n = this.readPagesPerView();
    const total = this.canvases.length;
    let next = this.readFirstPage + dir * n;
    if (next >= total) return;
    next = Math.max(0, next);
    if (next === this.readFirstPage) return;
    this.readFirstPage = next;
    this.scrollTop = 0;
    this.applyReadSpread();
    this.ensureVisiblePainted();
  }
  /** Zoom 10%–500%. anchorY (px do viewport): ponto que deve ficar parado. */
  setZoom(z, anchorY) {
    const clamped = Math.min(5, Math.max(0.1, z));
    if (clamped === this.zoom) return;
    const old = this.zoom;
    const anchor = anchorY ?? this.clientHeight / 2;
    const docY = this.scrollTop + anchor;
    this.zoom = clamped;
    this.refreshView();
    this.scrollTop = docY * clamped / old - anchor;
    this.dispatchEvent(new CustomEvent("uw-zoom", { detail: { zoom: clamped } }));
  }
  getZoom() {
    return this.zoom;
  }
  /** Zoom em que a página ocupa a largura visível (a "Largura da página" do Word);
   *  as barras o aplicam sozinhas no celular. Não muda o zoom: só o calcula. */
  pageWidthZoom() {
    return this.ex("pageWidthZoom", arguments);
  }
  toggleMarks() {
    this.showMarks = !this.showMarks;
    this.refreshView();
    return this.showMarks;
  }
  /** Seleção atual do texto (parágrafo do corpo, ou do cabeçalho/caixa/célula em edição, e
   *  deslocamento em caracteres): âncora e foco. */
  getSelection() {
    return { anchor: { ...this.selection.anchor }, focus: { ...this.selection.focus } };
  }
  /** Seleciona do `anchor` ao `focus` (sem `focus`: põe o cursor em `anchor`); as posições
   *  são limitadas ao texto existente. */
  setSelection(anchor, focus = anchor) {
    return this.ex("setSelection", arguments);
  }
  getSelectionState() {
    return this.ex("getSelectionState", arguments);
  }
  toggleRunProp(key) {
    return this.ex("toggleRunProp", arguments);
  }
  // ───────────────────────── Fonte: sublinhado, cores, maiúsculas ─────────────────────────
  // Regras medidas no Word (write/tools/home-lab; memórias word-underline-facts e word-home-font-facts).
  /** O estilo que o botão Sublinhado (Ctrl+U) aplica. */
  underlineButtonStyle() {
    return this.ex("underlineButtonStyle", arguments);
  }
  /** Sublinhado da seleção (ou do que vai ser digitado): um dos 17 estilos do w:u ou 'none'.
   *  Escolher um estilo o torna o do botão. */
  setUnderline(style) {
    return this.ex("setUnderline", arguments);
  }
  /** Botão Sublinhado (Ctrl+U): tira quando TODA a seleção já tem o estilo do botão; senão
   *  aplica esse estilo (medido: sobre duplo ou misto, o Word põe o simples). */
  toggleUnderline(style) {
    return this.ex("toggleUnderline", arguments);
  }
  /** Cor do sublinhado: RRGGBB, cor do tema ({ themeColor, tint | shade }, como a paleta) ou
   *  null = Automática (a do texto). Texto sem sublinhado recebe o do botão. */
  setUnderlineColor(color) {
    return this.ex("setUnderlineColor", arguments);
  }
  /**
   * Formatação de caractere de uma vez (diálogo Fonte), num só passo de desfazer:
   * só os campos presentes mudam. Cores aceitam RRGGBB, cor do tema ou null (Automática).
   */
  // ───────────────────────── Efeitos de Texto e Tipografia (w14) ─────────────────────────
  // O XML segue o que o Word grava (write/tools/home-lab exp-effects*.ps1); o desenho usa os
  // efeitos em raster de @universal-office/drawingml (docx-layout textfx.ts).
  /** Efeitos e tipografia do cursor (o 1º caractere da seleção). */
  textEffects() {
    return this.ex("textEffects", arguments);
  }
  /** Muda partes dos efeitos de texto da seleção (cada trecho mantém as outras): null
   *  tira a parte (Sem Contorno, Sem Sombra…). Um passo de desfazer. */
  setTextEffects(patch) {
    return this.ex("setTextEffects", arguments);
  }
  /** Um modelo da galeria Efeitos de Texto (substitui os efeitos; null = sem efeitos). */
  applyTextEffectPreset(index) {
    return this.ex("applyTextEffectPreset", arguments);
  }
  /** Tipografia OpenType da seleção (ligaduras, números, conjuntos estilísticos,
   *  alternativas contextuais): null tira a opção. */
  setOpenType(patch) {
    return this.ex("setOpenType", arguments);
  }
  /** Cor da Fonte › Gradiente: da cor do texto (ou do tema) para a variação clara/escura
   *  na direção dada; null tira o degradê. */
  setTextGradient(v) {
    return this.ex("setTextGradient", arguments);
  }
  setFontFormat(f) {
    return this.ex("setFontFormat", arguments);
  }
  toggleVertAlign(kind) {
    return this.ex("toggleVertAlign", arguments);
  }
  setFontSize(pt) {
    return this.ex("setFontSize", arguments);
  }
  growFont(delta) {
    return this.ex("growFont", arguments);
  }
  setFontFamily(name) {
    return this.ex("setFontFamily", arguments);
  }
  /** Famílias de fonte JÁ carregadas (bundled + embedadas do doc), em ordem. */
  knownFontFamilies() {
    return this.ex("knownFontFamilies", arguments);
  }
  /** @internal the shell part of `knownFontFamilies` (called by the engine handler) */
  shellKnownFontFamilies() {
    return [...this.loadedFamilyNames].sort((a, b) => a.localeCompare(b));
  }
  /** True quando a lista de fontes do SO vem do host (sem gesto/permissão). */
  hasHostSystemFonts() {
    return this.fontResolver.hasHost;
  }
  /** Lista para o seletor: carregadas (bundled + embedadas) + as do resolvedor
   *  que o Write consegue usar COM o arquivo (host; Local Font Access se
   *  permitida; as abertas embarcadas e as que têm substituta). */
  async listAvailableFonts() {
    const all = /* @__PURE__ */ new Set([...this.loadedFamilyNames, ...await this.fontResolver.listFamilies({ withFile: true })]);
    return [...all].sort((a, b) => a.localeCompare(b));
  }
  /** Pede a Local Font Access (Chromium) — CHAMAR NUM GESTO (ex.: abrir o
   *  seletor de fonte). Concedida, a lista ganha todas as fontes instaladas e
   *  as que estavam só pelo nome/substitutas passam a usar o arquivo real. */
  requestSystemFonts() {
    return this.fontResolver.requestLocalAccess();
  }
  /** Resolve uma família (resolvedor único) — ao chegar, refaz layout e pintura. */
  async ensureFontLoaded(family) {
    if (!family || this.loadedFamilyNames.has(family)) return;
    await this.fontResolver.resolveWithFile([family]);
  }
  /** O resolvedor (re)resolveu famílias: atualiza as que este documento usa. */
  onFontsResolved(families) {
    return this.exq("onFontsResolved", arguments);
  }
  cancelQueuedRefresh() {
    window.clearTimeout(this.refreshTimer);
  }
  /** Cor da fonte: RRGGBB, cor do tema ({ themeColor, tint | shade }, como a paleta) ou
   *  undefined = Automática. */
  setColor(color) {
    return this.ex("setColor", arguments);
  }
  setHighlight(name) {
    return this.ex("setHighlight", arguments);
  }
  /** Limpar Toda a Formatação (Word: Selection.ClearFormatting): o trecho perde
   *  a formatação direta e o estilo de caractere; os parágrafos tocados voltam ao
   *  Normal sem formatação direta. No cursor: o parágrafo. */
  clearFormatting() {
    return this.ex("clearFormatting", arguments);
  }
  /**
   * Maiúsculas e Minúsculas (como o Word, medido): 'sentence' = Primeira letra da frase
   * em maiúscula (depois de . ! ?), o resto minúsculo; 'title' = Colocar Cada Palavra em
   * Maiúscula; 'toggle' = aLTERNAR; 'next' = Shift+F3 (sem minúsculas → minúsculas;
   * 1ª letra maiúscula → MAIÚSCULAS; senão frase, se há . ! ?, ou título). Mudar o caso
   * tira o "Todas em maiúsculas" (w:caps) do trecho.
   */
  changeCase(mode) {
    return this.ex("changeCase", arguments);
  }
  setAlignment(a) {
    return this.ex("setAlignment", arguments);
  }
  /**
   * Aplica hyperlink à seleção; sem seleção e com url, insere a url já linkada. Falso (sem efeito) quando o endereço é
   * recusado pela lista `link-schemes` (ver `checkLinkAddress`).
   */
  setLink(url) {
    if (!url) return this.ex("setLink", [void 0]);
    const checked = this.checkLinkAddress(url);
    if (!checked.ok) return false;
    return this.ex("setLink", [checked.address, url.trim()]);
  }
  // ───────────────────────── listas (Marcadores, Numeração, Vários Níveis) ─────────────────────────
  // O word/numbering.xml é editado sem perdas por DocNumbering (numbering-store.ts); as regras
  // são as do Word medidas em write/tools/home-lab (exp-lists/listkeys/listcmds.ps1).
  /** Lista e nível do parágrafo do cursor (galerias e diálogos); null fora de lista. */
  listInfo() {
    return this.ex("listInfo", arguments);
  }
  /** Os modelos de uma biblioteca (galerias Marcadores, Numeração, Lista de Vários Níveis),
   *  no idioma da interface — os 9 níveis de cada um. */
  listLibrary(kind) {
    return this.ex("listLibrary", arguments);
  }
  /** Listas usadas no documento (seções "Formatos do Documento" das galerias), na ordem. */
  documentLists() {
    return this.ex("documentLists", arguments);
  }
  /**
   * Aplica um item da Biblioteca de Marcadores ('bullet') ou de Numeração ('number') à
   * seleção, como o Word (medido): seleção toda numa lista → o nível dela muda de formato
   * na lista inteira; senão lista nova (hybridMultilevel de 9 níveis) — ou a lista logo
   * acima, se tem o mesmo formato — e os parágrafos no estilo Normal passam a "Parágrafo
   * da Lista". `index` null = Nenhum (tira a lista).
   */
  applyListLibrary(kind, index) {
    return this.ex("applyListLibrary", arguments);
  }
  /** Tira a lista dos parágrafos da seleção (botão de novo, Nenhum): o número sai e o
   *  Parágrafo da Lista volta a Normal; estilo numerado (título vinculado) → numId 0. */
  removeList() {
    return this.ex("removeList", arguments);
  }
  /** Botões Marcadores/Numeração: liga com o último item da biblioteca usado; se toda a
   *  seleção já é lista desse tipo, tira. */
  toggleList(kind) {
    return this.ex("toggleList", arguments);
  }
  /**
   * Lista de Vários Níveis da biblioteca: na lista atual troca os 9 níveis; senão lista
   * nova. Os modelos ligados a títulos (Artigo/Seção, 1 Título 1…) vão para os estilos
   * Título 1–9 (w:numPr no estilo, como o Word) e os parágrafos ficam com o título do nível.
   */
  applyMultilevelLibrary(index) {
    return this.ex("applyMultilevelLibrary", arguments);
  }
  /** Aplica uma lista com estes níveis (galerias "Listas no Documento Atual" e "Usados
   *  Recentemente"): na lista do cursor troca os níveis; senão lista nova. */
  applyListLevels(levels) {
    return this.ex("applyListLevels", arguments);
  }
  /** Alterar Nível da Lista (0–8) dos itens da seleção (nível vinculado a estilo troca o estilo). */
  setListLevel(ilvl) {
    return this.ex("setListLevel", arguments);
  }
  /**
   * Tab / Aumentar Recuo num item de lista (+1) e Shift+Tab / Diminuir Recuo (−1): o nível
   * muda; no 1º item da lista o Tab desloca a LISTA TODA até a próxima tabulação padrão
   * (medido: o número vai de 360 a 708). false se o cursor não está num item.
   */
  changeListLevel(delta) {
    return this.ex("changeListLevel", arguments);
  }
  /** Reiniciar em 1 (e Definir Valor › Iniciar nova lista): abstractNum novo (cópia, nsid
   *  novo) e w:num novo para o item e os seguintes da lista (medido: NumberingRestart). */
  restartNumbering(start) {
    return this.ex("restartNumbering", arguments);
  }
  /** Continuar Numeração: o item e os seguintes passam à lista anterior de mesmo formato.
   *  false se não há lista anterior compatível. */
  continueNumbering() {
    return this.ex("continueNumbering", arguments);
  }
  /** Estado do diálogo Definir Valor de Numeração no item do cursor (null em marcador). */
  numberingValueInfo() {
    return this.ex("numberingValueInfo", arguments);
  }
  /** Definir Valor de Numeração: 'new' = iniciar nova lista no valor; 'continue' = continuar
   *  a lista anterior (com `value`: w:num novo do mesmo abstract com w:startOverride). */
  setNumberingValue(o) {
    return this.ex("setNumberingValue", arguments);
  }
  /**
   * Definir Novo Marcador / Definir Novo Formato de Número: o nível do item (ou lista nova)
   * com o caractere do marcador, ou o formato e o texto do número, a formatação dele e o
   * alinhamento. Sem w:tplc (formato próprio, como o Word grava).
   */
  defineListLevel(o) {
    return this.ex("defineListLevel", arguments);
  }
  /**
   * Definir Nova Lista de Vários Níveis: os níveis dados (os que faltam ficam como estão) na
   * lista do cursor ('list', padrão) ou numa lista nova a partir do item ('forward'). Nível
   * vinculado a um estilo de título leva a lista para o estilo (como o Word).
   */
  defineMultilevelList(levels, o = {}) {
    return this.ex("defineMultilevelList", arguments);
  }
  /** Estilos de lista do documento (galeria Lista de Vários Níveis › Estilos de Lista). */
  listStylesInDocument() {
    return this.ex("listStylesInDocument", arguments);
  }
  /**
   * Definir Novo Estilo de Lista (medido no Word: ls-define/ls-apply-template): w:style
   * w:type="numbering" baseado em Sem Lista, com o w:num do estilo no w:numPr, e o
   * w:abstractNum de vários níveis com w:styleLink (o modelo "1) a) i)" do Word, com os
   * níveis dados por cima). `apply` (padrão) aplica à seleção como a galeria. Devolve o styleId.
   */
  createListStyle(name, levels = [], o = {}) {
    return this.ex("createListStyle", arguments);
  }
  /** Aplica um estilo de lista à seleção (galeria): w:abstractNum só com w:numStyleLink
   *  (mesmo w:tmpl do estilo) + w:num novo; Normal → Parágrafo da Lista (medido). */
  applyListStyle(styleId) {
    return this.ex("applyListStyle", arguments);
  }
  /** Modificar um estilo de lista: os níveis dados no w:abstractNum dele (todas as listas
   *  que o usam mudam, como no Word: ls-modify). */
  modifyListStyle(styleId, levels) {
    return this.ex("modifyListStyle", arguments);
  }
  indent(delta) {
    return this.ex("indent", arguments);
  }
  setLineSpacing(line) {
    return this.ex("setLineSpacing", arguments);
  }
  // ───────────────────────── estilos ─────────────────────────
  // A folha (word/styles.xml) é editada sem perdas por DocStyles/styles.ts; o
  // modelo só leva styleId (parágrafo) e charStyle (run). Regras do Word medidas
  // no oráculo (write/tools/styles-oracle; memória word-styles-oracle-facts).
  /** Estilos da galeria/painel: definidos + latentes built-in, na ordem do Word
   *  (prioridade, nome). `filter`: 'gallery' (galeria), 'recommended' (padrão),
   *  'inUse', 'document' (definidos no arquivo) ou 'all'. */
  listStyles(filter = "recommended") {
    return this.ex("listStyles", arguments);
  }
  /** Formatação EFETIVA de um estilo (cascata docDefaults → basedOn → estilo):
   *  fonte, tamanho, cor, alinhamento, espaçamentos… — miniaturas e diálogos. */
  styleFormatting(id) {
    return this.ex("styleFormatting", arguments);
  }
  /** Formatação DIRETA da seleção (1º caractere + 1º parágrafo) no formato do
   *  diálogo de estilo — o ponto de partida de "Criar estilo". */
  selectionStyleFormat() {
    return this.ex("selectionStyleFormat", arguments);
  }
  /** Fonte CSS com que a TELA desenha uma família (a mesma face do canvas: o
   *  arquivo da fonte ou a substituta métrico-compatível) — miniaturas de
   *  estilo e prévias. Família ainda não carregada é pedida ao resolvedor. */
  canvasFont(family, bold = false, italic = false) {
    const css = this.faceOf(family, bold, italic)?.css;
    if (!css) void this.ensureFontLoaded(family);
    return css ?? { family: DEFAULT_FONT_CSS, weight: bold ? 700 : 400, italic };
  }
  /** Como a tela mostra um marcador/número (galerias e diálogos de lista): o texto na face
   *  com que o canvas o desenha; caractere de fonte de símbolo (F0xx) sem a fonte → o
   *  equivalente Unicode (a lista continua com o caractere e a fonte originais). */
  markerPreview(text, font) {
    return this.ex("markerPreview", arguments);
  }
  /** @internal the shell part of `markerPreview` (called by the engine handler) */
  shellMarkerPreview(text, font) {
    const cp = text.codePointAt(0) ?? 0;
    const pua = cp >= 61440 && cp <= 61695;
    const face = font ? this.faceOf(font, false, false) : null;
    const has = !!face && (face.font.glyphId(cp) !== 0 || pua && face.font.glyphId(cp - 61440) !== 0);
    if (font && has) return { text, css: `"${this.canvasFont(font).family}"` };
    if (font) void this.ensureFontLoaded(font);
    const uni = pua || font && /^(symbol|wingdings)$/i.test(font) ? SYMBOL_UNICODE[`${(font ?? "").toLowerCase()}:${(cp & 255).toString(16)}`] : void 0;
    return { text: uni ?? (pua ? "\u2022" : text), css: `"${this.canvasFont("Calibri").family}"` };
  }
  /** Versão da folha de estilos (muda a cada criar/modificar/excluir/desfazer). */
  stylesVersion() {
    return this.ex("stylesVersion", arguments);
  }
  /** Muda quando a lista de estilos pode ter mudado (folha, uso no documento, idioma). */
  stylesKey() {
    return this.ex("stylesKey", arguments);
  }
  /** Estilo de parágrafo e de caractere no cursor (ids). */
  currentStyles() {
    return this.ex("currentStyles", arguments);
  }
  /** Aplica um estilo como o Word (oráculo):
   *  - PARÁGRAFO: troca o estilo dos parágrafos da seleção, LIMPA a formatação
   *    direta de parágrafo e a de caractere UNIFORME no parágrafo; a parcial
   *    (uma palavra em negrito) fica;
   *  - CARACTERE: no trecho selecionado (no cursor, a palavra), tirando toda a
   *    formatação direta dele;
   *  - VINCULADO em parte de UM parágrafo: vale o par de caractere ("… Char").
   *  Estilo latente built-in entra no styles.xml com a definição do Word.
   *  `undefined` = Normal. */
  applyStyle(styleId) {
    return this.ex("applyStyle", arguments);
  }
  /** Cria um estilo (padrão: VINCULADO, na galeria, baseado no estilo do
   *  parágrafo atual, com a formatação do 1º caractere/parágrafo da seleção —
   *  como "Criar um Estilo") e o aplica à seleção. Devolve o styleId (como o Word
   *  gera: o nome sem acentos/espaços) ou null se o nome já existe. */
  createStyle(opts) {
    return this.ex("createStyle", arguments);
  }
  /** Modifica um estilo — nome, baseado em, próximo, galeria, atualizar
   *  automaticamente e a formatação (`format`: valor = definir no estilo, null =
   *  herdar). O documento inteiro refaz o layout; um passo de desfazer. */
  modifyStyle(id, opts) {
    return this.ex("modifyStyle", arguments);
  }
  /**
   * "Definir como Padrão" do diálogo Fonte (medido: SetAsTemplateDefault grava a
   * fonte no rPr do estilo PADRÃO de parágrafo — o Normal —, não no w:docDefaults):
   * fonte, tamanho, estilo, cor e efeitos do diálogo entram no Normal.
   */
  setDefaultFont(f) {
    return this.ex("setDefaultFont", arguments);
  }
  /** "Atualizar <estilo> para Corresponder à Seleção": a formatação direta do
   *  parágrafo atual (a de parágrafo e a de caractere uniforme) entra no estilo
   *  e sai do parágrafo. Padrão: o estilo do parágrafo atual. */
  updateStyleFromSelection(id) {
    return this.ex("updateStyleFromSelection", arguments);
  }
  /** Renomeia. Personalizado troca nome E styleId (o documento acompanha);
   *  built-in ganha um alias (w:aliases), como o Word. */
  renameStyle(id, name) {
    return this.ex("renameStyle", arguments);
  }
  /** Exclui um estilo PERSONALIZADO: os parágrafos voltam ao Normal e os runs
   *  perdem o estilo de caractere (Word). Built-in não se exclui → false. */
  deleteStyle(id) {
    return this.ex("deleteStyle", arguments);
  }
  /** Mostra (true) ou tira (false) o estilo da galeria (w:qFormat). */
  setStyleInGallery(id, on) {
    return this.ex("setStyleInGallery", arguments);
  }
  /** Inspetor de Estilo: o estilo e a formatação DIRETA de parágrafo e de texto
   *  no cursor (só as propriedades presentes). */
  inspectStyle() {
    return this.ex("inspectStyle", arguments);
  }
  /** Inspetor: "Redefinir para o estilo Normal de parágrafo" (mantém o direto). */
  clearParagraphStyle() {
    return this.ex("clearParagraphStyle", arguments);
  }
  /** Inspetor: limpar a formatação DIRETA de parágrafo (mantém o estilo). */
  clearParagraphFormatting() {
    return this.ex("clearParagraphFormatting", arguments);
  }
  /** Inspetor: limpar o estilo de CARACTERE (mantém o direto). No cursor: a palavra. */
  clearCharacterStyle() {
    return this.ex("clearCharacterStyle", arguments);
  }
  /** Inspetor: limpar a formatação DIRETA de caractere (mantém o estilo de
   *  caractere). No cursor: a palavra e o espaço depois (Word). */
  clearCharacterFormatting() {
    return this.ex("clearCharacterFormatting", arguments);
  }
  setShading(hex) {
    return this.ex("setShading", arguments);
  }
  setCharSpacing(twips) {
    return this.ex("setCharSpacing", arguments);
  }
  setSpecialIndent(kind) {
    return this.ex("setSpecialIndent", arguments);
  }
  setIndentRight(twips) {
    return this.ex("setIndentRight", arguments);
  }
  /** Pincel de Formatação: copia a formatação do cursor/seleção; `sticky` = duplo clique
   *  (fica ativo para vários trechos até Esc ou cancelFormatPainter). */
  copyFormat(sticky = false) {
    return this.ex("copyFormat", arguments);
  }
  painterActive() {
    return this.ex("painterActive", arguments);
  }
  /** O pincel está travado (duplo clique)? */
  painterSticky() {
    return this.ex("painterSticky", arguments);
  }
  /** Desliga o pincel (Esc). */
  cancelFormatPainter() {
    return this.ex("cancelFormatPainter", arguments);
  }
  // localizar / substituir
  findNext(needle) {
    return this.ex("findNext", arguments);
  }
  replaceAll(needle, replacement) {
    return this.ex("replaceAll", arguments);
  }
  /** Texto plano da seleção (parágrafos separados por \n). */
  selectedText() {
    return this.ex("selectedText", arguments);
  }
  /** Caminho do documento no hospedeiro (Colar Vínculo grava o campo LINK com ele). */
  documentPath;
  /** Copia a seleção: texto p/ o sistema + cópia RICA interna (preserva origem). */
  copy() {
    return this.ex("copy", arguments);
  }
  /** Recorta a seleção. */
  cut() {
    return this.ex("cut", arguments);
  }
  // ───────────────────────── colar (Área de Transferência) ─────────────────────────
  // Opções de colagem medidas no Word (write/tools/home-lab exp-paste.ps1; memória
  // word-paste-facts): Manter Formatação Original, Mesclar Formatação, Manter Somente
  // Texto, Imagem; as de lista (Continuar Lista, Nova Lista, Mesclar/Não Mesclar).
  /** Padrões do Colar (Opções › Avançado do Word): no mesmo documento, entre documentos e
   *  de outros programas ('default' = o do Word para HTML: estilos do destino onde casam). */
  pasteDefaults = { within: "keep", between: "keep", other: "default" };
  /** Colar (Ctrl+V / botão Colar): lê a área de transferência (texto, HTML, imagem) e cola
   *  com a opção pedida — sem ela, a padrão de cada origem. */
  paste(mode) {
    return this.ex("paste", arguments);
  }
  /** Opções de colagem do que está na área de transferência agora (o botão e o menu Colar). */
  pasteOptions(d) {
    return this.ex("pasteOptions", arguments);
  }
  /** Refaz a última colagem com outra opção (botão Opções de Colagem: K, M, T, U; listas). */
  repaste(mode, list) {
    return this.ex("repaste", arguments);
  }
  /** Cola os dados com a opção pedida (sem ela, a padrão da origem). */
  pasteData(d, mode, list = null) {
    return this.ex("pasteData", arguments);
  }
  /** Onde fica o botão Opções de Colagem: o canto do fim da colagem (coordenadas da tela). */
  pasteButtonRect() {
    return this.ex("pasteButtonRect", arguments);
  }
  /** Retângulo do cursor numa posição (coordenadas da tela); null fora da tela. */
  caretRectAt(pos) {
    return this.ex("caretRectAt", arguments);
  }
  /** Há células copiadas (opções de colagem de tabela). */
  hasCellsClip() {
    return this.ex("hasCellsClip", arguments);
  }
  /** Colar sem formatação (Ctrl+Shift+V): Manter Somente Texto. */
  pastePlain() {
    return this.ex("pastePlain", arguments);
  }
  // ───────── colar sob a política de formatação (formatting-policy.ts) ─────────
  /** Cola texto plano (\n divide parágrafos) HERDANDO a formatação do destino (props do caret). */
  pasteText(text) {
    return this.ex("pasteText", arguments);
  }
  /**
   * Colar Especial (Ctrl+Alt+V): os formatos do que está na área de transferência, como
   * os do diálogo do Word (Texto Formatado (RTF), Texto não formatado, Imagem, Formato HTML,
   * Texto Unicode não formatado), e se dá para Colar Vínculo (a cópia é deste editor e o
   * documento de origem tem caminho no hospedeiro).
   */
  pasteSpecialFormats() {
    return this.ex("pasteSpecialFormats", arguments);
  }
  /** Cola no formato pedido do Colar Especial (com `link`: o campo LINK do Word, medido:
   *  special-link-rtf/-text — a origem ganha o indicador OLE_LINKn). */
  pasteSpecial(format, o = {}) {
    return this.ex("pasteSpecial", arguments);
  }
  // ── Área de Transferência do Office (painel: os 24 últimos itens copiados) ──
  /** Itens copiados (do mais novo ao mais antigo), com o texto para o painel. */
  clipboardItems() {
    return this.ex("clipboardItems", arguments);
  }
  /** Cola um item do painel (como foi copiado). */
  pasteClipboardItem(id, mode) {
    return this.ex("pasteClipboardItem", arguments);
  }
  /** Colar Tudo: os itens, do mais antigo ao mais novo, em sequência. */
  pasteAllClipboardItems() {
    return this.ex("pasteAllClipboardItems", arguments);
  }
  removeClipboardItem(id) {
    return this.ex("removeClipboardItem", arguments);
  }
  clearClipboardItems() {
    return this.ex("clearClipboardItems", arguments);
  }
  /** Avisa quando os itens mudam; devolve a função que para de avisar. */
  onClipboardChange(f) {
    return this.ex("onClipboardChange", arguments);
  }
  toggleBorder() {
    return this.ex("toggleBorder", arguments);
  }
  setSpaceAfter(twips) {
    return this.ex("setSpaceAfter", arguments);
  }
  setSpaceBefore(twips) {
    return this.ex("setSpaceBefore", arguments);
  }
  /**
   * Configurar Página da seção do cursor (ou das seções que a seleção toca),
   * como as galerias Margens/Orientação/Tamanho. `applyTo` como no diálogo:
   * 'section' (padrão), 'document', 'forward' (quebra de seção "próxima página"
   * no cursor e a seção de depois muda) ou 'selection' (quebras "próxima página"
   * antes e depois da seleção). Mudar a orientação gira as margens (Word).
   */
  setPageSetup(opts) {
    return this.ex("setPageSetup", arguments);
  }
  // ───────────────── bordas de página ─────────────────
  /** Bordas de página da seção do cursor (Bordas e Sombreamento › Borda da Página); null = nenhuma. */
  getPageBorders() {
    return this.ex("getPageBorders", arguments);
  }
  /**
   * Bordas de página (Caixa, Sombra, 3D, Personalizado): `null` = Nenhuma.
   * O Word grava a Caixa como `offsetFrom="page"` com 24 pt de cada lado e
   * linha simples de ½ pt; Sombra = `shadow` nos quatro lados.
   */
  setPageBorders(pb, applyTo = "document") {
    return this.ex("setPageBorders", arguments);
  }
  // ───────────────── seções e colunas ─────────────────
  /**
   * Insere uma quebra de seção no cursor (com seleção: no início dela, sem
   * apagar o texto — Word). Divide o parágrafo; a seção nova (antes) é uma
   * cópia da seção do cursor e leva os cabeçalhos/rodapés; a de depois começa
   * pelo `type` (próxima página, contínua, página par/ímpar, próxima coluna).
   */
  insertSectionBreak(type = "nextPage") {
    return this.ex("insertSectionBreak", arguments);
  }
  /** Quebra de coluna (Ctrl+Shift+Enter): no meio do parágrafo ele é dividido e a
   *  quebra abre o de depois (Word); a seleção é substituída. */
  insertColumnBreak() {
    return this.ex("insertColumnBreak", arguments);
  }
  /**
   * Colunas da seção do cursor. Predefinição (galeria): 'one' | 'two' | 'three'
   * | 'left' | 'right' — com texto selecionado, valem só para ele (quebras
   * contínuas antes e depois, Word). Especificação (Mais Colunas): número,
   * espaço, larguras próprias, linha entre colunas, `applyTo` e
   * `startNewColumn` (com 'forward', a seção nova começa na próxima coluna).
   */
  setColumns(spec) {
    return this.ex("setColumns", arguments);
  }
  /** A seção do cursor: posição, tipo de início, página e colunas. */
  getSection() {
    return this.ex("getSection", arguments);
  }
  undo() {
    return this.ex("undo", arguments);
  }
  redo() {
    return this.ex("redo", arguments);
  }
  /**
   * Quebra de página no cursor (Ctrl+Enter), como o Word: num parágrafo PRÓPRIO
   * (estilo Normal) — no meio do parágrafo ele é dividido e a quebra vai entre as
   * metades; a seleção é substituída; o cursor vai ao início do parágrafo de
   * depois. Só no corpo (o Word recusa em cabeçalho/rodapé e divide a tabela).
   */
  insertPageBreak() {
    return this.ex("insertPageBreak", arguments);
  }
  /** Insere um CAMPO no caret (variáveis de cabeçalho/rodapé do app de referência).
   *  O texto é o token que o paint substitui por página; ao salvar vira
   *  fldSimple e o próprio app de referência passa a atualizá-lo. */
  insertField(kind) {
    return this.ex("insertField", arguments);
  }
  // ───────────────── links e referências ─────────────────
  // Indicadores (marcas de largura zero nos runs — Run.bookmark), Referência
  // Cruzada (REF/PAGEREF/NOTEREF), legendas (SEQ/STYLEREF), índice de
  // ilustrações e sumário (campo TOC que atravessa parágrafos: Run.fieldBegin /
  // fieldEnd) e a atualização de campos (F9). Regras puras em references.ts;
  // fatos medidos em write/tools/refs-lab (memória word-refs-oracle-facts).
  /** Indicadores do documento (diálogo Indicador): nome, oculto e texto do trecho;
   *  `sort` 'name' (sem caixa, com acento — como o Word) ou 'location'. */
  getBookmarks(opts = {}) {
    return this.ex("getBookmarks", arguments);
  }
  /** Algum indicador com este nome (sem diferenciar maiúsculas)? */
  hasBookmark(name) {
    return this.ex("hasBookmark", arguments);
  }
  /**
   * Adiciona o indicador `name` na seleção (ou no cursor: indicador de ponto). Nome
   * repetido move o indicador (o Word não diferencia maiúsculas). false = nome
   * inválido (começa com letra; letras, dígitos e `_`; até 40) ou edição bloqueada.
   */
  insertBookmark(name) {
    return this.ex("insertBookmark", arguments);
  }
  /** Exclui o indicador (o texto fica). */
  deleteBookmark(name) {
    return this.ex("deleteBookmark", arguments);
  }
  /** Ir para: seleciona o trecho do indicador (o de ponto: o cursor nele). */
  goToBookmark(name) {
    return this.ex("goToBookmark", arguments);
  }
  /** "Mostrar indicadores": colchetes cinza em volta dos trechos (I no de ponto) —
   *  só na tela, nunca no PDF/impressão. Sem argumento alterna. */
  showBookmarks(on) {
    return this.ex("showBookmarks", arguments);
  }
  bookmarksShown() {
    return this.ex("bookmarksShown", arguments);
  }
  /** O nome serve para um indicador (regras do Word: letra, letras/dígitos/_, até 40)? */
  validBookmarkName(name) {
    return this.ex("validBookmarkName", arguments);
  }
  /** O que a Referência Cruzada pode inserir para o tipo (ordem do diálogo do Word). */
  crossReferenceKinds(type) {
    return this.ex("crossReferenceKinds", arguments);
  }
  /** Próximo número da legenda do rótulo (o diálogo Legenda mostra "Figura N"). */
  nextCaptionNumber(label) {
    return this.ex("nextCaptionNumber", arguments);
  }
  /** Id no documento do estilo interno de nome canônico `name` ("table of figures",
   *  "caption", "Hyperlink"…), definido se faltar — para os diálogos (Modificar). */
  ensureBuiltinStyle(name) {
    return this.ex("ensureBuiltinStyle", arguments);
  }
  // ── referência cruzada
  /**
   * Itens do diálogo Referência Cruzada para um tipo (como o Word os lista —
   * oráculo xr-items): títulos com recuo por nível, itens numerados com o número,
   * indicadores visíveis por nome, notas "marca  texto", legendas do rótulo.
   */
  getCrossReferenceItems(type, label) {
    return this.ex("getCrossReferenceItems", arguments);
  }
  /**
   * Insere uma referência cruzada no cursor (diálogo Referência Cruzada): cria o
   * _Ref oculto no destino (título, item, legenda, nota) ou usa o indicador e
   * grava o campo como o Word (REF/PAGEREF/NOTEREF com \h, \r \n \w \d, \p, \f —
   * oráculo xr-*). `position` acrescenta " acima/abaixo" (REF \p) depois.
   */
  insertCrossReference(opts) {
    return this.ex("insertCrossReference", arguments);
  }
  // ── atualização de campos (F9)
  /**
   * Atualizar campos (F9 = os da seleção, como o Word; "Atualizar campos" = todos):
   * sumários e índices de ilustrações refeitos, fórmulas de tabela recalculadas e
   * o resultado em cache de REF/PAGEREF/NOTEREF/SEQ/STYLEREF. Devolve quantos mudaram.
   * `toc` = como atualizar os sumários: 'pages' (só os números de página, como a
   * pergunta do Word) ou 'all' (o índice inteiro).
   */
  updateFields(scope = "all", toc = "all") {
    return this.ex("updateFields", arguments);
  }
  // ── sumário e índice de ilustrações (o MESMO motor: campo TOC)
  /**
   * Insere o Índice de Ilustrações no cursor (diálogo Índice de Ilustrações):
   * `TOC \h \z \c "Figura"` com as opções do Word (sem rótulo \a; sem números \n;
   * sem alinhar \p " "; sem hiperlinks), _Toc ocultos nas legendas e o estilo
   * "Índice de ilustrações" no formato escolhido (oráculo tof-*).
   */
  insertTableOfFigures(opts) {
    return this.ex("insertTableOfFigures", arguments);
  }
  /** Opções do índice de ilustrações onde está o cursor (ou do 1º) — o diálogo abre com elas. */
  getTableOfFiguresOptions() {
    return this.ex("getTableOfFiguresOptions", arguments);
  }
  /** Atualizar Tabela (grupo Legendas): o índice de ilustrações do cursor, ou todos. */
  updateTableOfFigures() {
    return this.ex("updateTableOfFigures", arguments);
  }
  /**
   * Atualizar Sumário, com a escolha da pergunta do Word: 'pages' refaz só os
   * números de página das entradas (o texto editado nelas fica e os _Toc são os
   * mesmos — oráculo bb-update-pages); 'all' refaz o índice inteiro com o mesmo
   * motor (entradas com hiperlink para _Toc novos e PAGEREF, estilos Sumário N —
   * bb-update-all). Vale para o sumário do cursor; fora de um, para todos os
   * campos TOC (sumários e índices de ilustrações).
   */
  updateToc(mode = "all") {
    return this.ex("updateToc", arguments);
  }
  // ── sumário (frente Sumário): galeria, Sumário Personalizado, Remover, Adicionar
  //    Texto, campos TC e o controle de conteúdo. Regras em toc.ts; fatos do Word
  //    em write/tools/toc-lab (memória word-toc-oracle-facts).
  /** Há sumário no documento (campo ou controle — o Manual não tem campo)? */
  hasTableOfContents() {
    return this.ex("hasTableOfContents", arguments);
  }
  /** O cursor está num sumário (campo ou controle)? */
  inTableOfContents() {
    return this.ex("inTableOfContents", arguments);
  }
  /** Modelos da galeria Sumário, com o nome no idioma da interface. */
  tocTemplates() {
    return this.ex("tocTemplates", arguments);
  }
  /**
   * Miniatura de um modelo da galeria Sumário (o motor desenha): o título e três
   * entradas com os estilos do documento (os que faltam, pela definição interna —
   * sem gravá-los no documento).
   */
  paintTocTemplate(id, canvas, cssWidth) {
    return this.ex("paintTocTemplate", arguments);
  }
  /**
   * Insere um modelo da galeria Sumário: o controle de conteúdo do sumário
   * (docPartGallery "Table of Contents", docPartUnique), o título no estilo
   * Cabeçalho do Sumário e o campo `TOC \o "1-3" \h \z \u` (ou as entradas do
   * Manual). Um sumário da galeria por documento: o que já houver é substituído.
   * Um passo de desfazer.
   */
  insertTocTemplate(id) {
    return this.ex("insertTocTemplate", arguments);
  }
  /** Opções do sumário do cursor (ou do 1º) — o diálogo Sumário Personalizado abre com elas. */
  getTableOfContentsOptions() {
    return this.ex("getTableOfContentsOptions", arguments);
  }
  /**
   * Sumário Personalizado: grava o campo com as opções do diálogo (`\o "1-N"`, `\n`,
   * `\p " "`, `\h`, `\z`, `\t`, `\u`, `\f` — oráculo toc-*), o preenchimento na
   * tabulação das entradas e o formato nos estilos Sumário 1–9. `replace`: true =
   * substitui o sumário do cursor (ou o 1º), como o "Sim" da pergunta do Word;
   * false = insere outro no cursor; omitido = substitui o do cursor, se houver.
   */
  insertTableOfContents(opts = {}, replace) {
    return this.ex("insertTableOfContents", arguments);
  }
  /**
   * Remover Sumário (o comando interno RemoveTableOfContents, medido): o controle
   * de conteúdo inteiro, com o título, ou o campo; os _Toc que só as entradas
   * usavam saem dos títulos. O do cursor ou o 1º do documento. Um passo de desfazer.
   */
  removeTableOfContents() {
    return this.ex("removeTableOfContents", arguments);
  }
  /** Nível do parágrafo do cursor no sumário (Adicionar Texto: 0 = Não Mostrar no Sumário). */
  getTocLevel() {
    return this.ex("getTocLevel", arguments);
  }
  /**
   * Adicionar Texto (0 = Não Mostrar no Sumário; 1–9 = Nível N) nos parágrafos da
   * seleção — regra de toc.ts (addTextPlan): Título N ou Normal nos parágrafos
   * Normal/de título, só o nível de tópico nos de outro estilo. Um passo de desfazer.
   */
  setTocLevel(level) {
    return this.ex("setTocLevel", arguments);
  }
  /**
   * Marcar Entrada de Sumário (Alt+Shift+O): o campo TC no fim da seleção (ou no
   * cursor), como o Word grava — ` TC "texto" \f C \l "N" ` (oráculo tc-mark,
   * tc-mark-sel). O sumário o lê com "Campos de entrada de índice" (\f).
   */
  markTocEntry(opts) {
    return this.ex("markTocEntry", arguments);
  }
  /** Texto sugerido para Marcar Entrada de Sumário: a seleção (sem quebras). */
  tocEntrySuggestion() {
    return this.ex("tocEntrySuggestion", arguments);
  }
  // ── controle de conteúdo do sumário na tela (adorno do editor, como o Word: a
  //    moldura e a aba com o menu da galeria e "Atualizar Sumário…" quando o cursor
  //    está nele — nunca no PDF, na impressão ou no viewer)
  paintTocControl(ctx, pg) {
    return this.exq("paintTocControl", arguments);
  }
  /** Clique na aba do controle do sumário: o menu (a barra abre a galeria) ou
   *  Atualizar Sumário. */
  tocTabMouseDown(e) {
    return this.exq("tocTabMouseDown", arguments);
  }
  // ── legendas
  /** Configuração das legendas (rótulos criados, numeração, AutoLegenda) — a barra a
   *  guarda e devolve (como o Word no Normal, por máquina). */
  captionCfg = { labels: [], numbering: {} };
  get captionSettings() {
    return JSON.parse(JSON.stringify(this.captionCfg));
  }
  set captionSettings(v) {
    this.captionCfg = { labels: [...v?.labels ?? []], numbering: { ...v?.numbering ?? {} }, ...v?.auto ? { auto: v.auto } : {} };
  }
  /** Rótulos do diálogo Legenda: os internos (no idioma da interface), os criados e os
   *  que o documento usa em campos SEQ. */
  getCaptionLabels() {
    return this.ex("getCaptionLabels", arguments);
  }
  /** Novo Rótulo (fica nas configurações das legendas). */
  addCaptionLabel(name) {
    return this.ex("addCaptionLabel", arguments);
  }
  /** Excluir Rótulo (só os criados). */
  deleteCaptionLabel(name) {
    return this.ex("deleteCaptionLabel", arguments);
  }
  getCaptionNumbering(label) {
    return this.ex("getCaptionNumbering", arguments);
  }
  setCaptionNumbering(label, n) {
    return this.ex("setCaptionNumbering", arguments);
  }
  /** O que a legenda legendaria agora: tabela (cursor nela), imagem selecionada ou nada. */
  captionTarget() {
    return this.ex("captionTarget", arguments);
  }
  /**
   * Inserir Legenda (oráculo cap-*): parágrafo no estilo Legenda com o rótulo, o
   * número (SEQ, e o capítulo por STYLEREF \s com o separador) e o texto. Com uma
   * imagem ou tabela, acima ou abaixo dela (keepNext no de cima); sem objeto, no
   * cursor, e o parágrafo ganha o estilo Legenda. As legendas seguintes do rótulo
   * são renumeradas.
   */
  insertCaption(opts) {
    return this.ex("insertCaption", arguments);
  }
  /** AutoLegenda: o que ganha legenda sozinho ao ser inserido (como no Word, só a
   *  tabela — a imagem não está na lista dele; oráculo cap-auto-table). */
  getAutoCaption() {
    return this.ex("getAutoCaption", arguments);
  }
  setAutoCaption(auto) {
    return this.ex("setAutoCaption", arguments);
  }
  // ── hiperlinks
  /** Link sob o cursor/na seleção: endereço (ou destino interno), Dica de Tela e o texto do link. */
  getLink() {
    return this.ex("getLink", arguments);
  }
  /** Destinos de "Neste documento": títulos e indicadores visíveis. */
  getLinkTargets() {
    return this.ex("getLinkTargets", arguments);
  }
  /**
   * Inserir/editar hiperlink (diálogo Link): endereço (web, arquivo, mailto:) ou
   * destino no documento (indicador; título = _Toc oculto nele; "_top" = início),
   * Dica de Tela (w:tooltip) e texto para exibição. Os runs levam o estilo
   * Hyperlink, como o Word grava (oráculo hl-*). Falso (sem efeito) quando o
   * endereço é recusado pela lista `link-schemes` (ver `checkLinkAddress`).
   */
  insertHyperlink(opts) {
    if (opts?.address?.trim()) {
      const checked = this.checkLinkAddress(opts.address);
      if (!checked.ok) return false;
      return this.ex("insertHyperlink", [{ ...opts, address: checked.address }]);
    }
    return this.ex("insertHyperlink", arguments);
  }
  /** Remover Hiperlink: tira o link e o estilo Hyperlink (o texto fica — oráculo hl-remove). */
  removeLink() {
    return this.ex("removeLink", arguments);
  }
  /** Navega para um destino interno: "#para:N" ou "#bookmark". */
  navigateTo(link) {
    return this.ex("navigateTo", arguments);
  }
  // ───────────────── comentários (anotações) ─────────────────
  getComments() {
    return this.ex("getComments", arguments);
  }
  /**
   * Posição CSS-pixel (top-left + altura) da PRIMEIRA linha que carrega este
   * comentário, no espaço de scroll do editor (somando canvas.offsetTop ao
   * y da linha). Permite à camada DOM posicionar cards "inline" alinhados ao
   * trecho anotado (gap do app de referência: comentários na margem como o Google Docs).
   */
  commentAnchorPx(id) {
    return this.ex("commentAnchorPx", arguments);
  }
  /** Comenta a seleção atual. Retorna o id (ou null sem seleção). */
  addComment(text, author) {
    return this.ex("addComment", arguments);
  }
  removeComment(id) {
    return this.ex("removeComment", arguments);
  }
  /** Seleciona e rola até o intervalo do comentário. */
  goToComment(id) {
    return this.ex("goToComment", arguments);
  }
  // ───────────────────────── controle de alterações ─────────────────────────
  // Regras de edição/aceitar/rejeitar: docx-core (revisions.ts, medidas no
  // Word); exibição (modos, cores, barras): docx-layout (revisions.ts).
  authorName = "";
  /** Nome do autor das revisões e dos comentários novos: o atributo `author`, a
   *  propriedade ou — sem nenhum dos dois — "Author"/"Autor" no idioma da interface. */
  get author() {
    return this.getAttribute("author") || this.authorName || { pt: "Autor", en: "Author", es: "Autor" }[uiLang(this)];
  }
  set author(v) {
    this.authorName = v ?? "";
  }
  /** O autor foi informado (atributo ou propriedade)? Sem ele a interface pergunta. */
  hasAuthor() {
    return !!(this.getAttribute("author") || this.authorName);
  }
  /** Liga/desliga o controle de alterações (sem argumento: alterna). Gravado no
   *  .docx (w:trackRevisions): o documento abre como foi salvo. */
  toggleTrackChanges(on) {
    return this.ex("toggleTrackChanges", arguments);
  }
  isTrackingChanges() {
    return this.ex("isTrackingChanges", arguments);
  }
  /** Exibir para Revisão: 'simple' (Marcação Simples), 'all' (Todas as Marcações),
   *  'none' (Sem Marcação) ou 'original'. O PDF e a impressão seguem o modo. */
  setMarkupMode(mode) {
    return this.ex("setMarkupMode", arguments);
  }
  getMarkupMode() {
    return this.ex("getMarkupMode", arguments);
  }
  /** Mostrar Marcação (tipos, balões, pessoas específicas). */
  setMarkupOptions(opts) {
    return this.ex("setMarkupOptions", arguments);
  }
  getMarkupOptions() {
    return this.ex("getMarkupOptions", arguments);
  }
  /** Autores com revisões no documento (e os que revisaram nesta sessão). */
  revisionAuthors() {
    return this.ex("revisionAuthors", arguments);
  }
  /** Cor da marcação de um autor (RRGGBB) — a mesma do texto e da barra. */
  authorColor(author) {
    return this.ex("authorColor", arguments);
  }
  /** Revisões de todo o documento, com onde cada uma mora (balões, painel). */
  revisionSpans() {
    return this.ex("revisionSpans", arguments);
  }
  /** Aceita a revisão de índice `index` (a ordem de getRevisions). */
  acceptRevisionAt(index) {
    return this.ex("acceptRevisionAt", arguments);
  }
  /** Rejeita a revisão de índice `index` (a ordem de getRevisions). */
  rejectRevisionAt(index) {
    return this.ex("rejectRevisionAt", arguments);
  }
  /** Seleciona a revisão de índice `index` (no corpo) ou rola até ela. */
  selectRevision(index) {
    return this.ex("selectRevision", arguments);
  }
  /** A revisão no cursor (para o menu de contexto), com o índice de getRevisions. */
  revisionAtCaret() {
    return this.ex("revisionAtCaret", arguments);
  }
  /** Revisões do documento (Painel de Revisão), na ordem do texto. */
  getRevisions() {
    return this.ex("getRevisions", arguments);
  }
  /** Aceita a revisão do cursor (ou as da seleção) e vai para a próxima, como o
   *  botão Aceitar do Word. Sem revisão no cursor: só vai para a próxima. */
  acceptChange(opts = {}) {
    return this.ex("acceptChange", arguments);
  }
  /** Rejeita a revisão do cursor (ou as da seleção) e vai para a próxima. */
  rejectChange(opts = {}) {
    return this.ex("rejectChange", arguments);
  }
  /** Aceita todas as revisões (as mostradas, com `shown`; e para o controle, com
   *  `stopTracking`) — corpo, tabelas, cabeçalhos, rodapés e notas. */
  acceptAllChanges(opts = {}) {
    return this.ex("acceptAllChanges", arguments);
  }
  /** Rejeita todas as revisões (ver acceptAllChanges). */
  rejectAllChanges(opts = {}) {
    return this.ex("rejectAllChanges", arguments);
  }
  /** Seleciona a próxima revisão depois do cursor (recomeça do início). */
  nextChange() {
    return this.ex("nextChange", arguments);
  }
  /** Seleciona a revisão anterior ao cursor (recomeça do fim). */
  previousChange() {
    return this.ex("previousChange", arguments);
  }
  /** Posição (px, no espaço de rolagem) de cada revisão do documento — balões. */
  revisionAnchors() {
    return this.ex("revisionAnchors", arguments);
  }
  selectAll() {
    return this.ex("selectAll", arguments);
  }
  /** Insere imagem no caret. Dimensões naturais a 96dpi, limitada à coluna. */
  insertImage(data, ext, obj) {
    return this.ex("insertImage", arguments);
  }
  saveDocx() {
    return this.ex("saveDocx", arguments);
  }
  /** Exporta HTML semântico e fluido (web-first; reflui, não pagina). */
  exportHtml(title, opts = {}) {
    return this.ex("exportHtml", arguments);
  }
  /** Exporta Markdown (GitHub Flavored). */
  exportMarkdown(title, opts = {}) {
    return this.ex("exportMarkdown", arguments);
  }
  /**
   * Exporta ODT (OpenDocument Text) p/ LibreOffice/OpenOffice. Reconstrói um
   * FullDocument leve a partir do estado VIVO do editor (model + tableAnchors)
   * — passa pelo writeOdt do docx-core (src/odf).
   */
  exportOdt(opts = {}) {
    return this.ex("exportOdt", arguments);
  }
  focusEditor() {
    return this.ex("focusEditor", arguments);
  }
  /** True when a pointer event originated in the built-in top/bottom bars.
   *  They live inside the host shadow, so their events bubble up to the
   *  document-level pointer handlers — without this guard a click on a
   *  toolbar control would hit-test the canvas behind the (sticky) bar,
   *  collapse the selection, and steal focus (closing native dropdowns).
   *  composedPath() is required because the event target is retargeted to
   *  the host by the time it reaches these listeners. */
  eventInChrome(e) {
    const path = e.composedPath();
    return path.includes(this.topbarEl) || path.includes(this.bottombarEl) || path.includes(this.sideEl) || path.includes(this.sideStartEl);
  }
  /** Página atualmente visível (centro do viewport), 1-based. */
  currentPage() {
    return this.ex("currentPage", arguments);
  }
  // ───────── estado e conteúdo (validação pelo hospedeiro) ─────────
  /**
   * Documento sem conteúdo no corpo: nenhum texto visível, tabela, imagem,
   * forma, inline de plugin ou nota (o `isEmpty()` do Trix / Froala / Summernote).
   */
  isEmpty() {
    return this.ex("isEmpty", arguments);
  }
  dirty = false;
  /**
   * Houve alteração desde a carga ou o último `setDirty(false)`? (o
   * `isDirty()` do TinyMCE / `TextDocument.isDirty` do VS Code). Desfazer não
   * volta a limpo. Muda com o evento `uw-dirty-change`; o Salvar da barra marca
   * como salvo. Não confundir com `editsSinceLoad` (PDF dos bytes originais).
   */
  isDirty() {
    return this.ex("isDirty", arguments);
  }
  /** Marca o documento como alterado ou salvo (o `setDirty` do TinyMCE). */
  setDirty(dirty) {
    return this.ex("setDirty", arguments);
  }
  /** Links do corpo (externos e indicadores), na ordem do documento. */
  getLinks() {
    return this.ex("getLinks", arguments);
  }
  /** Inlines de plugin do corpo (todos ou de um tipo), na ordem do documento. */
  getCustomInlines(type) {
    return this.ex("getCustomInlines", arguments);
  }
  /** Repinta as páginas sem refazer o layout: o estado que os renderers de
   *  inline consultam mudou (ex.: link para item que deixou de existir). */
  repaint() {
    return this.ex("repaint", arguments);
  }
  /** Estatísticas para a barra de status (como a do app de referência). */
  stats() {
    return this.ex("stats", arguments);
  }
  /**
   * Prints: the pages as images (print view) to the host's print dialog (`host.print`) or a print window. Gate W5: `o` =
   * `{ signal, monitor }` (`PdfExportOptions`): the pages are painted one by one, an abort stops between two pages and
   * rejects with `signal.reason` (the print window is closed), `progress` events count the pages.
   */
  async print(o = {}) {
    if (o.signal?.aborted) throw o.signal.reason;
    const host = this.host;
    if (host?.print) {
      await host.print({ pages: await this.printPages(o), title: this.title || "Write" });
      return;
    }
    const win = window.open("", "_blank");
    if (!win) return;
    let pages;
    try {
      pages = await this.printPages(o);
    } catch (e) {
      win.close();
      throw e;
    }
    const imgs = pages.map((src) => `<img src="${src}" style="width:100%;page-break-after:always"/>`);
    win.document.write(`<!doctype html><title>Write \u2014 imprimir</title><body style="margin:0">${imgs.join("")}</body>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 200);
  }
  /**
   * Páginas "como impressas" (dataURLs PNG), uma por folha. Gate W5: `o` as `print(o)` (an abort rejects with
   * `signal.reason` between two pages; `progress` counts the pages painted).
   */
  async printPages(o = {}) {
    if (o.signal?.aborted) throw o.signal.reason;
    const wasView = this.view;
    const rust = this.rust;
    if (!rust) throw new Error("<universal-write>: printPages() was called before the editing engine is ready (await element.whenReady())");
    return rust.printPagesSteps(o, async () => {
      if (wasView !== "print") this.setView("print");
      try {
        await this.ensureImagesDecoded();
      } catch (e) {
        if (wasView !== "print") this.setView(wasView);
        throw e;
      }
      return {
        pages: this.canvases.length,
        paint: (i) => this.pageImageForPrint(i),
        release: () => {
          if (wasView !== "print") this.setView(wasView);
        }
      };
    });
  }
  /** PNG (dataURL) da página `i` "como impressa" (sem adornos de tela) a
   *  96 dpi × devicePixelRatio. Aloca o buffer só durante a captura. */
  pageImageForPrint(i) {
    const c = this.canvases[i];
    if (!c) return "";
    const had = this.allocatedPages.has(i);
    const bs = this.bufferScaleFor(c);
    c.width = Math.round(parseFloat(c.style.width) * bs);
    c.height = Math.round(parseFloat(c.style.height) * bs);
    this.allocatedPages.add(i);
    const prev = this.printRender;
    this.printRender = true;
    try {
      this.paint(/* @__PURE__ */ new Set([i]));
      return c.toDataURL("image/png");
    } finally {
      this.printRender = prev;
      if (had) this.paint(/* @__PURE__ */ new Set([i]));
      else {
        c.width = 1;
        c.height = 1;
        this.allocatedPages.delete(i);
      }
    }
  }
  // ───────────────────────── edição ─────────────────────────
  // ───────────── seleção não contígua (Ctrl+arrastar, formatação semelhante, localizar tudo) ─────────────
  /** Todos os trechos selecionados (os acrescentados e o principal), na ordem do documento. */
  getSelectionRanges() {
    return this.ex("getSelectionRanges", arguments);
  }
  /** Seleciona vários trechos de uma vez (o último é o principal). Só no modelo em edição. */
  setSelectionRanges(ranges) {
    return this.ex("setSelectionRanges", arguments);
  }
  /**
   * Selecionar › Selecionar Texto com Formatação Semelhante: todo o texto do corpo com a
   * mesma formatação de caractere (e o mesmo estilo de parágrafo) do início da seleção — uma
   * seleção não contígua. Devolve quantos trechos.
   */
  selectSimilarFormatting() {
    return this.ex("selectSimilarFormatting", arguments);
  }
  // ───────────── Selecionar Objetos e vários objetos selecionados ─────────────
  selectObjectsOn = false;
  /** Selecionar › Selecionar Objetos: o arrasto na página seleciona os objetos de desenho
   *  inteiros dentro do laço (também os atrás do texto); Esc sai. */
  setSelectObjectsMode(on) {
    return this.ex("setSelectObjectsMode", arguments);
  }
  /** @internal the shell part of `setSelectObjectsMode` (called by the engine handler) */
  shellSetSelectObjectsMode(on) {
    this.selectObjectsOn = on;
    this.style.cursor = on ? "default" : "";
    this.dispatchEvent(new CustomEvent("uw-select-objects", { detail: { active: on } }));
    this.onSelectionChange?.();
    this.chromeSync?.();
  }
  isSelectObjectsMode() {
    return this.selectObjectsOn;
  }
  /** Quantos objetos de desenho estão selecionados. */
  selectedObjectCount() {
    return this.ex("selectedObjectCount", arguments);
  }
  /**
   * Alinhar com vários objetos selecionados (Alinhar Objetos Selecionados): as bordas/centros
   * vão à do grupo (esquerda = a menor, direita = a maior, centro = o meio da caixa de todos);
   * Distribuir na Horizontal/Vertical deixa os vãos iguais. Com um só, alinha à margem/página.
   */
  alignObjects(kind) {
    return this.ex("alignObjects", arguments);
  }
  /**
   * The shell's own listeners. The engine (`rust-engine.ts` `listen`) takes the input on the pages: keys, IME, clipboard,
   * mouse down and double click (capture listeners that stop the event); what stays here is the view (zoom wheel, Reading
   * mode), touch long press, file drops, the virtualized repaint and a click outside the pages.
   */
  bindEvents() {
    this.addEventListener("wheel", (e) => {
      if (this.isSidePanelEvent(e)) return;
      if (this.view === "read" && !e.ctrlKey) {
        e.preventDefault();
        if (Math.abs(e.deltaY) < 4 || this.readWheelLock) return;
        this.readWheelLock = true;
        setTimeout(() => {
          this.readWheelLock = false;
        }, 450);
        this.nudgeRead(e.deltaY > 0 ? 1 : -1);
        return;
      }
      if (!e.ctrlKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.round(this.zoom * factor * 100) / 100;
      this.setZoom(next, e.clientY - this.getBoundingClientRect().top);
    }, { passive: false });
    let press = null;
    let selecting = null;
    const endPress = () => {
      if (press) {
        window.clearTimeout(press.timer);
        press = null;
      }
    };
    const longPress = (x, y, id) => {
      endPress();
      this.longPressAt = { t: performance.now(), x, y };
      selecting = id;
    };
    this.addEventListener("pointerdown", (e) => {
      endPress();
      if (e.pointerType !== "touch" || !e.isPrimary || this.view === "read") return;
      if (!e.composedPath().includes(this.container)) return;
      const { clientX: x, clientY: y } = e;
      const id = e.pointerId;
      press = { id, x, y, timer: window.setTimeout(() => longPress(x, y, id), 500) };
    }, { passive: true });
    this.addEventListener("pointermove", (e) => {
      if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress();
    }, { passive: true });
    for (const t of ["pointerup", "pointercancel"]) {
      this.addEventListener(t, (e) => {
        if (press && e.pointerId === press.id) endPress();
        if (e.pointerId !== selecting) return;
        selecting = null;
        this.exq("refreshSelection", []);
      }, { passive: true });
    }
    this.addEventListener("touchmove", (e) => {
      if (selecting === null || !e.touches[0]) return;
      e.preventDefault();
    }, { passive: false });
    this.addEventListener("contextmenu", (e) => {
      if (!e.isTrusted) return;
      if (press) {
        const { x, y, id } = press;
        e.preventDefault();
        e.stopImmediatePropagation();
        longPress(x, y, id);
        return;
      }
      if (performance.now() - this.longPressAt.t < 1e3) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
    let touchY0 = 0, touchX0 = 0;
    this.addEventListener("touchstart", (e) => {
      if (this.view !== "read" || this.isSidePanelEvent(e)) return;
      touchY0 = e.touches[0].clientY;
      touchX0 = e.touches[0].clientX;
    }, { passive: true });
    this.addEventListener("touchend", (e) => {
      if (this.view !== "read" || this.isSidePanelEvent(e)) return;
      const dy = e.changedTouches[0].clientY - touchY0;
      const dx = e.changedTouches[0].clientX - touchX0;
      const horiz = Math.abs(dx) > Math.abs(dy);
      const d = horiz ? dx : dy;
      if (Math.abs(d) < 40) return;
      this.nudgeRead(d < 0 ? 1 : -1);
    }, { passive: true });
    this.addEventListener("keydown", (e) => {
      if (this.view !== "read" || this.isSidePanelEvent(e)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        this.nudgeRead(1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        this.nudgeRead(-1);
      }
    });
    const dropFiles = (e) => !!e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files");
    this.addEventListener("dragover", (e) => {
      if (!dropFiles(e) || this.isSidePanelEvent(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = this.fileDropDisabled ? "none" : "copy";
    }, true);
    this.addEventListener("drop", (e) => {
      if (!dropFiles(e) || this.isSidePanelEvent(e)) return;
      e.preventDefault();
      if (!this.handleFileDrop(Array.from(e.dataTransfer?.files ?? []), e)) e.stopImmediatePropagation();
    }, true);
    this.addEventListener("scroll", () => {
      if (this.scrollPaintQueued) return;
      this.scrollPaintQueued = true;
      requestAnimationFrame(() => {
        this.scrollPaintQueued = false;
        this.ensureVisiblePainted();
      });
    });
    this.addEventListener("mousedown", (e) => {
      if (this.eventInChrome(e) || !this.impl) return;
      if (this.tocTabMouseDown(e)) return;
      if (e.button !== 0 || this.protectedMode) return;
      if (this.editingWrapPoints()) this.endEditWrapPoints();
      if (this.croppingImage()) this.endImageCrop();
    });
    let ctrlAlone = false;
    this.input.addEventListener("keydown", (e) => {
      ctrlAlone = e.key === "Control" && !e.repeat && !e.shiftKey && !e.altKey;
    }, true);
    this.input.addEventListener("keyup", (e) => {
      if (e.key !== "Control" || !ctrlAlone || !this.impl) return;
      ctrlAlone = false;
      if (this.pasteOptions().modes.length) this.dispatchEvent(new CustomEvent("uw-paste-options", { detail: this.pasteOptions() }));
    });
    this.input.addEventListener("input", () => {
      queueMicrotask(() => {
        this.input.value = "";
      });
    });
  }
  startCaret() {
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
  contMarginTwips() {
    return this.clientWidth > 0 && this.clientWidth < COMPACT_NARROW_WIDTH ? 240 : 600;
  }
  /** Folga (px) entre a folha contínua e as bordas do elemento: 48 no desktop, 0 no celular. */
  contGutterPx() {
    return this.clientWidth > 0 && this.clientWidth < COMPACT_NARROW_WIDTH ? 0 : 48;
  }
  /** Estilos de PARÁGRAFO recomendados do documento (id + nome na língua da
   *  interface), na ordem do Word — a lista de estilos da barra compacta. */
  paragraphStyles() {
    return this.ex("paragraphStyles", arguments);
  }
  sectPrAt(sectionIdx) {
    return this.ex("sectPrAt", arguments);
  }
  // ───────────────── seções derivadas do modelo ─────────────────
  // ───────────── cabeçalho e rodapé: opções da seção, vincular, modelos ─────────────
  // Regras do Word medidas em write/tools/hf-lab (memória word-header-footer-facts).
  // Cada opção é UM passo de desfazer do documento; no modo cabeçalho o passo
  // sai da edição, muda o corpo (sectPr/refs moram no modelo) e volta à mesma
  // página — a variante exibida pode mudar (primeira página, par).
  /** Opções de cabeçalho/rodapé da seção do cursor (ou da página em edição). */
  getHeaderFooterOptions() {
    return this.ex("getHeaderFooterOptions", arguments);
  }
  /** Primeira Página Diferente (w:titlePg) da seção. */
  setDifferentFirstPage(on) {
    return this.ex("setDifferentFirstPage", arguments);
  }
  /** Páginas Pares e Ímpares Diferentes (w:evenAndOddHeaders — vale para o documento). */
  setDifferentOddEven(on) {
    return this.ex("setDifferentOddEven", arguments);
  }
  /** Distâncias do cabeçalho até o topo e do rodapé até a base da página (twips), na seção. */
  setHeaderFooterDistance(d) {
    return this.ex("setHeaderFooterDistance", arguments);
  }
  /**
   * Vincular ao Anterior da parte em foco (cabeçalho ou rodapé, na variante da
   * página). Desligar copia o conteúdo herdado numa parte nova da seção (Word);
   * ligar tira a parte da seção, que volta a usar a da anterior. Na 1ª seção, nada.
   */
  setLinkToPrevious(on, kind) {
    return this.ex("setLinkToPrevious", arguments);
  }
  /** Mostrar Texto do Documento (no modo cabeçalho/rodapé o corpo some da tela). */
  showDocumentText(on) {
    return this.ex("showDocumentText", arguments);
  }
  documentTextShown() {
    return this.ex("documentTextShown", arguments);
  }
  /** Ir para Cabeçalho / Ir para Rodapé (no corpo: entra na edição da página do cursor). */
  goToHeaderFooter(kind) {
    return this.ex("goToHeaderFooter", arguments);
  }
  /**
   * Próximo / Anterior: o cabeçalho (ou rodapé) seguinte na ordem do Word —
   * por seção, primeira página → par → padrão — que alguma página mostra; para
   * no fim (oráculo hf-lab f06).
   */
  nextHeaderFooter() {
    return this.ex("nextHeaderFooter", arguments);
  }
  previousHeaderFooter() {
    return this.ex("previousHeaderFooter", arguments);
  }
  /** Remover Cabeçalho / Remover Rodapé: esvazia a parte da página do cursor
   *  (fica um parágrafo vazio do estilo; a parte continua — oráculo e12). */
  removeHeaderFooter(kind) {
    return this.ex("removeHeaderFooter", arguments);
  }
  /** Remover Números de Página: tira os números das galerias (w:sdt "Page
   *  Numbers") do cabeçalho e do rodapé da página do cursor (oráculo h04/h05). */
  removePageNumbers() {
    return this.ex("removePageNumbers", arguments);
  }
  /** Formatar Números de Página da seção: formato, número do capítulo e início
   *  (null = continuar da seção anterior). */
  getPageNumberFormat() {
    return this.ex("getPageNumberFormat", arguments);
  }
  setPageNumberFormat(f) {
    return this.ex("setPageNumberFormat", arguments);
  }
  /** Modelos de uma galeria (Cabeçalho, Rodapé, Número de Página › Início/Fim/Margens/Posição Atual). */
  headerFooterTemplates(gallery) {
    const lang = uiLang(this);
    return hfTemplates(gallery).map((t) => ({ id: t.id, name: t.name[lang] }));
  }
  /** XML de um modelo para a miniatura da galeria (o mesmo que entra no documento). */
  headerFooterTemplateXml(gallery, id) {
    return this.ex("headerFooterTemplateXml", arguments);
  }
  /**
   * Insere um modelo da galeria. Cabeçalho, Rodapé, Início/Fim da Página e
   * Margens da Página TROCAM o conteúdo da parte da página do cursor (entra na
   * edição dela, como o Word); Posição Atual insere o número no cursor.
   */
  insertHeaderFooterTemplate(gallery, id) {
    return this.ex("insertHeaderFooterTemplate", arguments);
  }
  /** Formatos de Data e Hora do idioma (padrão: o da interface) com o exemplo de agora. */
  dateTimeFormats(lang) {
    return this.ex("dateTimeFormats", arguments);
  }
  /** Data e Hora: `update` = campo TIME \@ (atualiza sozinho, como o Word grava);
   *  senão o texto de agora. */
  insertDateTime(pattern, update = false, lang) {
    return this.ex("insertDateTime", arguments);
  }
  /** Informações do Documento: Autor, Título, Nome do Arquivo, Caminho do Arquivo (campos
   *  AUTHOR, TITLE, FILENAME; o resultado guardado é o valor de agora — o nome do
   *  arquivo vem do hospedeiro, que é quem o conhece). */
  insertDocumentInfo(kind, fileName = "") {
    return this.ex("insertDocumentInfo", arguments);
  }
  /** Inserir Tabulação de Alinhamento (w:ptab): à esquerda/centro/direita da margem ou do recuo. */
  insertAlignmentTab(alignment, relativeTo = "margin", leader = "none") {
    return this.ex("insertAlignmentTab", arguments);
  }
  // ───────────────── Plano de Fundo da Página (guia Design) ─────────────────
  // Regras medidas no Word (write/tools/page-lab; memória word-page-background-facts e
  // word-watermark-facts). Cor da Página: w:background + w:displayBackgroundShape (a tela
  // só mostra com ela; o PDF sempre). Marca-d'água: VML no 1º parágrafo dos TRÊS
  // cabeçalhos da seção do cursor (even/default/first), num passo de desfazer.
  /** Cor da Página atual (null = Sem Cor). */
  pageBackground() {
    return this.ex("pageBackground", arguments);
  }
  /**
   * Cor da Página: RRGGBB, uma cor do tema ({ themeColor, tint | shade }, como a paleta)
   * ou null = Sem Cor. O Word grava `<w:background w:color>` (com themeColor/Tint/Shade)
   * e liga a exibição do fundo (w:displayBackgroundShape).
   */
  setPageColor(color) {
    return this.ex("setPageColor", arguments);
  }
  /** Efeitos de Preenchimento (gradiente, padrão, imagem, textura) — null tira o fundo. */
  setPageFill(fill) {
    return this.ex("setPageFill", arguments);
  }
  /** Predefinições de gradiente (próprias), variantes por estilo e padrões, para o diálogo. */
  pageFillOptions() {
    const lang = uiLang(this);
    return {
      presets: GRADIENT_PRESETS.map((p) => ({ id: p.id, name: p.name[lang], stops: p.stops })),
      variants: { ...GRADIENT_VARIANTS },
      patterns: WORD_PATTERNS.map((p) => ({ id: p.prst, name: p.title[lang].trim() }))
    };
  }
  // ── marca-d'água ──
  /** Marca-d'água da seção do cursor (do cabeçalho padrão; senão do primeiro com uma). */
  watermark() {
    return this.ex("watermark", arguments);
  }
  /** Textos da lista do diálogo Marca-d'Água Personalizada (idioma da interface). */
  watermarkTexts() {
    return this.ex("watermarkTexts", arguments);
  }
  /** Itens da galeria (texto e categoria no idioma da interface). */
  watermarkGallery() {
    return this.ex("watermarkGallery", arguments);
  }
  /**
   * Marca-d'água: um item da galeria (id) ou a do diálogo Personalizada. Vai no 1º
   * parágrafo dos três cabeçalhos da seção do cursor (as partes que faltam são
   * criadas; as vinculadas são compartilhadas), trocando a que houver. Um passo.
   */
  setWatermark(spec) {
    return this.ex("setWatermark", arguments);
  }
  /** Remover Marca-d'Água: de TODOS os cabeçalhos do documento (Word, oráculo wm-remove-multi). */
  removeWatermark() {
    return this.ex("removeWatermark", arguments);
  }
  // ── Folha de Rosto ──
  /** Modelos da galeria Folha de Rosto (próprios; nomes no idioma da interface). */
  coverPages() {
    return this.ex("coverPages", arguments);
  }
  /** O documento tem uma folha de rosto (w:sdt "Cover Pages")? */
  hasCoverPage() {
    return this.ex("hasCoverPage", arguments);
  }
  /**
   * Insere a folha de rosto `id` no INÍCIO do documento (troca a que houver), num
   * w:sdt "Cover Pages" que termina com a quebra de página, e liga Primeira Página
   * Diferente na 1ª seção (o Word: corpus 3/3) — o cabeçalho não aparece na capa.
   * Um passo de desfazer; o título (espaço reservado) fica selecionado.
   */
  insertCoverPage(id) {
    return this.ex("insertCoverPage", arguments);
  }
  /** Remover Folha de Rosto Atual (o sdt "Cover Pages" inteiro). false sem folha de rosto. */
  removeCoverPage() {
    return this.ex("removeCoverPage", arguments);
  }
  /** Miniatura da folha de rosto `id` (página inteira) num canvas de `cssWidth` px. */
  paintCoverTemplate(id, canvas, cssWidth) {
    return this.ex("paintCoverTemplate", arguments);
  }
  /** Miniatura de uma marca-d'água da galeria (página inteira) num canvas de `cssWidth` px. */
  paintWatermarkTemplate(id, canvas, cssWidth) {
    return this.ex("paintWatermarkTemplate", arguments);
  }
  // ── Página em Branco ──
  /**
   * Página em Branco (Inserir › Páginas): divide o parágrafo no cursor (com seleção, no
   * INÍCIO dela, sem apagar) e põe [quebra, ¶ vazio, quebra] — o cursor fica no ¶ vazio,
   * que leva as props do parágrafo. No fim do documento só [quebra, ¶]; no início, só
   * [¶, quebra] antes do texto, com o cursor onde estava. Um passo (oráculo page-lab bp-*).
   */
  insertBlankPage() {
    return this.ex("insertBlankPage", arguments);
  }
  // ───────────────────────── modo Cortar (mouse) ─────────────────────────
  /** Entra no modo Cortar da imagem selecionada (botão Cortar). */
  startImageCrop() {
    return this.ex("startImageCrop", arguments);
  }
  /** Sai do modo Cortar (Esc, Enter, clique fora ou o botão de novo). */
  endImageCrop() {
    return this.ex("endImageCrop", arguments);
  }
  /** A imagem selecionada está em modo Cortar? */
  croppingImage() {
    return this.ex("croppingImage", arguments);
  }
  // ───────────────────────── Editar Pontos de Quebra ─────────────────────────
  /** Entra em Editar Pontos de Quebra (a imagem flutuante passa a Justo se não
   *  for Justo/Através, como no Word). */
  startEditWrapPoints() {
    return this.ex("startEditWrapPoints", arguments);
  }
  endEditWrapPoints() {
    return this.ex("endEditWrapPoints", arguments);
  }
  editingWrapPoints() {
    return this.ex("editingWrapPoints", arguments);
  }
  // ───────────────────────── Formato da Imagem (API) ─────────────────────────
  /** Uma edição da imagem selecionada (um passo de desfazer). `fn` devolve null
   *  quando não há o que mudar. */
  // ───────────────────────── Formato da Forma (API) ─────────────────────────
  /** Forma, caixa de texto ou grupo selecionado (ou a caixa em edição) — null para
   *  imagem ou nada. */
  selectedShape() {
    return this.ex("selectedShape", arguments);
  }
  /** Preenchimento da Forma: uma cor (DmlColor), um preenchimento completo (degradê,
   *  padrão…) ou null (Sem Preenchimento). */
  setShapeFill(fill) {
    return this.ex("setShapeFill", arguments);
  }
  /** Preenchimento da Forma › Imagem (esticada) ou Textura (`tile`: ladrilhos no tamanho
   *  natural, a partir do canto de cima à esquerda). */
  setShapePictureFill(data, ext, tile = false) {
    return this.ex("setShapePictureFill", arguments);
  }
  /** Contorno da Forma: cor (null = Sem Contorno), espessura (pt), tracejado e linha
   *  composta. Sem contorno antes, a cor padrão é a do texto (tx1) e a espessura 0,75 pt. */
  setShapeOutline(o) {
    return this.ex("setShapeOutline", arguments);
  }
  /** Efeitos de Forma (sombra, reflexo, brilho, bordas suaves, bisel, rotação 3D) — as
   *  mesmas predefinições dos Efeitos de Imagem. */
  setShapeEffect(kind, preset) {
    return this.ex("setShapeEffect", arguments);
  }
  /** Formatar Forma (painel): valores exatos do contorno, sombra, reflexo, brilho, bordas
   *  suaves e 3D (EMU; null tira, ausente fica). */
  setShapeFormat(o) {
    return this.ex("setShapeFormat", arguments);
  }
  /** Galeria Estilos de Forma: o estilo `n` (1..77) — preenchimento, contorno e efeitos
   *  pelas referências ao tema (1–42) ou explícitos (43–77), como o Word grava. */
  setShapeStyle(n) {
    return this.ex("setShapeStyle", arguments);
  }
  /** Alterar Forma: troca a forma predefinida (o texto vai no retângulo de texto dela). */
  changeShape(prst) {
    return this.ex("changeShape", arguments);
  }
  /** Caixa de texto: margens internas (pt), alinhamento vertical, direção do texto,
   *  quebra do texto na forma, autoajuste ("Redimensionar a forma para ajustar o texto")
   *  e "Não girar o texto". */
  setTextboxOptions(o) {
    return this.ex("setTextboxOptions", arguments);
  }
  // Organizar e Tamanho: as mesmas operações da imagem, na forma selecionada
  /** Quebra de Texto Automática da forma. */
  setShapeWrap(kind) {
    return this.ex("setShapeWrap", arguments);
  }
  /** Galeria Posição ('inline' ou "<top|center|bottom>-<left|center|right>"). */
  setShapePosition(preset) {
    return this.ex("setShapePosition", arguments);
  }
  /** Mover com o Texto × Corrigir Posição na Página. */
  setShapeMoveWithText(on) {
    return this.ex("setShapeMoveWithText", arguments);
  }
  /** Bloquear âncora. */
  setShapeLockAnchor(on) {
    return this.ex("setShapeLockAnchor", arguments);
  }
  /** Alinhar em relação à margem (padrão) ou à página. */
  alignShape(kind, relativeTo) {
    return this.ex("alignShape", arguments);
  }
  /** Altura/Largura (pt). */
  setShapeSize(o) {
    return this.ex("setShapeSize", arguments);
  }
  /** Giro absoluto (graus, horário). */
  setShapeRotation(deg) {
    return this.ex("setShapeRotation", arguments);
  }
  /** Girar 90° à direita (+90) ou à esquerda (−90). */
  rotateShape(deg) {
    return this.ex("rotateShape", arguments);
  }
  /** Inverter na horizontal/vertical. */
  flipShape(axis) {
    return this.ex("flipShape", arguments);
  }
  /** Texto Alt. */
  setShapeAltText(o) {
    return this.ex("setShapeAltText", arguments);
  }
  /** Avançar/Recuar (ordem z) e frente/trás do texto. */
  arrangeShape(op) {
    return this.ex("arrangeShape", arguments);
  }
  /** Diálogo Layout (Posição, Quebra Automática de Texto, Tamanho) num passo de desfazer. */
  setShapeLayout(o) {
    return this.ex("setShapeLayout", arguments);
  }
  /** Editar Texto: a caixa de texto selecionada passa a editar o texto (cursor no fim). */
  editSelectedTextbox() {
    return this.ex("editSelectedTextbox", arguments);
  }
  /** Exclui a forma/caixa/grupo selecionado (a caixa em edição também). */
  deleteSelectedShape() {
    return this.ex("deleteSelectedShape", arguments);
  }
  // ───────────────────────── Inserir › Caixa de Texto ─────────────────────────
  /** Galeria Caixa de Texto: os modelos (nomes no idioma da interface) e, depois, os do
   *  usuário (Salvar Seleção na Galeria de Caixas de Texto — `user: true`). */
  textboxTemplates() {
    const lang = uiLang(this);
    return [
      ...TEXTBOX_TEMPLATES.map((t) => ({ id: t.id, name: t.name[lang] })),
      ...this.userTextboxes().map((u) => ({ id: u.id, name: u.name, user: true }))
    ];
  }
  /** Itens da galeria do usuário: o w:drawing da caixa (com o conteúdo) e o nome. */
  userTextboxes() {
    const host = this.host;
    let json = null;
    try {
      json = host?.loadTextboxGallery ? host.loadTextboxGallery() : localStorage.getItem("uw:textbox-gallery");
    } catch {
      json = null;
    }
    try {
      const v = JSON.parse(json ?? "[]");
      return Array.isArray(v) ? v.filter((x) => !!x && typeof x.id === "string" && typeof x.xml === "string" && x.xml.startsWith("<w:drawing")) : [];
    } catch {
      return [];
    }
  }
  storeUserTextboxes(items) {
    const host = this.host;
    const json = JSON.stringify(items);
    try {
      if (host?.saveTextboxGallery) host.saveTextboxGallery(json);
      else localStorage.setItem("uw:textbox-gallery", json);
    } catch {
    }
  }
  /** Salvar Seleção na Galeria de Caixas de Texto: a caixa selecionada (formato, tamanho,
   *  posição e texto) vira um item da galeria do usuário. */
  saveSelectionToTextboxGallery(name) {
    return this.ex("saveSelectionToTextboxGallery", arguments);
  }
  /** Tira um item da galeria do usuário. */
  removeTextboxGalleryItem(id) {
    this.storeUserTextboxes(this.userTextboxes().filter((u) => u.id !== id));
  }
  /** Variações do degradê do Preenchimento da Forma (claras e escuras), a partir da cor
   *  do preenchimento atual (ou Ênfase 1). */
  shapeGradientVariations() {
    const st = this.selectedShape();
    const f = st && "fill" in st.format ? st.format.fill : null;
    const base = f?.kind === "solid" ? { ...f.color, mods: (f.color.mods ?? []).filter(([k]) => k !== "alpha") } : { kind: "schemeClr", val: "accent1" };
    return gradientVariations(base);
  }
  /** Definir como Caixa de Texto Padrão: o preenchimento, o contorno, os efeitos e as
   *  margens/direção da caixa selecionada vão para o tema (a:objectDefaults/a:txDef, como
   *  o Word) e valem para as caixas novas desenhadas. */
  setAsDefaultTextbox() {
    return this.ex("setAsDefaultTextbox", arguments);
  }
  /** Inserir › Caixa de Texto: o modelo `id` da galeria (caixa ancorada no parágrafo do
   *  cursor) — fica em edição com o texto de exemplo selecionado, para digitar por cima. */
  insertTextbox(id = "simple") {
    return this.ex("insertTextbox", arguments);
  }
  drawTextbox(vertical = false) {
    return this.ex("drawTextbox", arguments);
  }
  /** Desenhando uma caixa de texto (o próximo arrasto)? */
  drawingTextbox() {
    return this.ex("drawingTextbox", arguments);
  }
  cancelDrawTextbox() {
    return this.ex("cancelDrawTextbox", arguments);
  }
  // ───────────────────────── Criar / Quebrar Vínculo ─────────────────────────
  createTextboxLink() {
    return this.ex("createTextboxLink", arguments);
  }
  /** Esperando o clique da caixa seguinte (Criar Vínculo)? */
  linkingTextbox() {
    return this.ex("linkingTextbox", arguments);
  }
  cancelTextboxLink() {
    return this.ex("cancelTextboxLink", arguments);
  }
  /** Liga a caixa de texto da lista do Painel de Seleção (`key`) depois da selecionada. */
  linkTextboxTo(key) {
    return this.ex("linkTextboxTo", arguments);
  }
  /** Quebrar Vínculo: as caixas depois da selecionada saem da cadeia (vazias) e o texto
   *  fica nas de antes (medido: link-break). */
  breakTextboxLink() {
    return this.ex("breakTextboxLink", arguments);
  }
  /** Imagem selecionada (Formato da Imagem) ou null. */
  selectedImage() {
    return this.ex("selectedImage", arguments);
  }
  /** Prévia da imagem selecionada (o ORIGINAL, sem os ajustes a14, recortada e
   *  espelhada) em até w×h px — miniaturas das galerias Correções/Cor/Transparência. */
  selectedImagePreview(w, h) {
    return this.ex("selectedImagePreview", arguments);
  }
  /** Exclui a imagem selecionada. */
  deleteSelectedImage() {
    return this.ex("deleteSelectedImage", arguments);
  }
  /** Quebra de Texto Automática (Alinhado ao Texto, Quadrado, Comprimido, Através,
   *  Superior e Inferior, Atrás do Texto, Na Frente do Texto). Da linha para fora,
   *  a imagem fica onde estava (deslocamento relativo à coluna e ao parágrafo). */
  setImageWrap(kind) {
    return this.ex("setImageWrap", arguments);
  }
  /** Galeria Posição: 'inline' ou "<top|center|bottom>-<left|center|right>" — com
   *  quebra Quadrado, alinhada à margem. */
  setImagePosition(preset) {
    return this.ex("setImagePosition", arguments);
  }
  /** Mover com o Texto (posição vertical relativa ao parágrafo) × Corrigir Posição
   *  na Página (relativa à página) — a imagem não sai do lugar. */
  setImageMoveWithText(on) {
    return this.ex("setImageMoveWithText", arguments);
  }
  /** Bloquear âncora. */
  // ───────────────────────── Painel de Seleção ─────────────────────────
  /** Objetos de desenho (DrawingML) do contexto para o Painel de Seleção — imagens
   *  flutuantes, caixas de texto, formas e grupos —, da frente para trás (relativeHeight),
   *  com nome (docPr), visibilidade (docPr hidden) e tipo. */
  selectionPaneItems() {
    return this.ex("selectionPaneItems", arguments);
  }
  /** Seleciona o objeto da lista (oculto também: sem alças na página); `add` (Ctrl/Shift+clique)
   *  acrescenta/tira da seleção de vários objetos. */
  selectPaneItem(key, add = false) {
    return this.ex("selectPaneItem", arguments);
  }
  /** Seleciona vários objetos de desenho de uma vez (chaves do Painel de Seleção). */
  selectPaneItems(keys) {
    return this.ex("selectPaneItems", arguments);
  }
  /** Renomeia (docPr name; o do pic:cNvPr/VML acompanha). */
  renamePaneItem(key, name) {
    return this.ex("renamePaneItem", arguments);
  }
  /** Mostrar/ocultar (docPr hidden): oculta não desenha nem afasta o texto. */
  setPaneItemHidden(key, hidden) {
    return this.ex("setPaneItemHidden", arguments);
  }
  /** Alinhar (Organizar › Alinhar) em relação à margem (padrão) ou à página: o
   *  botão grava `<wp:align>` relativo a elas (medido: align-ui-left). Só imagens
   *  flutuantes. */
  alignImage(kind, relativeTo) {
    return this.ex("alignImage", arguments);
  }
  /** Alinhar à Página × Alinhar à Margem (vale para os próximos Alinhar). */
  imageAlignTo = "margin";
  setImageLockAnchor(on) {
    return this.ex("setImageLockAnchor", arguments);
  }
  /** Altura/Largura (pontos). Com a proporção travada, mudar uma muda a outra. */
  setImageSize(o) {
    return this.ex("setImageSize", arguments);
  }
  /** Giro absoluto (graus, horário). */
  setImageRotation(deg) {
    return this.ex("setImageRotation", arguments);
  }
  /** Girar 90° à direita (+90) ou à esquerda (−90). */
  rotateImage(deg) {
    return this.ex("rotateImage", arguments);
  }
  /** Inverter na horizontal/vertical. */
  flipImage(axis) {
    return this.ex("flipImage", arguments);
  }
  /** Texto Alt: descrição e "Marcar como decorativa". */
  setImageAltText(o) {
    return this.ex("setImageAltText", arguments);
  }
  /** Cor DrawingML (tema do documento + modificadores) → RRGGBB, como o desenho. */
  resolveDmlColor(c) {
    return this.ex("resolveDmlColor", arguments);
  }
  /** Avançar/Recuar: ordem entre os flutuantes (relativeHeight) e frente/trás do texto. */
  arrangeImage(op) {
    return this.ex("arrangeImage", arguments);
  }
  /** Cortar › Preencher / Ajustar: a imagem cobre (ou cabe) no quadro atual. */
  cropImageFillFit(mode) {
    return this.ex("cropImageFillFit", arguments);
  }
  /** Cortar › Taxa de Proporção (w:h): a maior região centrada com a razão. */
  cropImageToAspect(w, h) {
    return this.ex("cropImageToAspect", arguments);
  }
  /** Cortar › Cortar para Forma (nome do a:prstGeom). */
  cropImageToShape(prst) {
    return this.ex("cropImageToShape", arguments);
  }
  /** Borda da Imagem: cor (null = Sem Contorno), espessura (pt) e tracejado. Sem
   *  contorno antes, a cor padrão é a do texto (tx1) e a espessura 0,75 pt. */
  setImageBorder(o) {
    return this.ex("setImageBorder", arguments);
  }
  /** Efeitos de Imagem: aplica a predefinição `preset` (ids de picture-ops) do tipo,
   *  ou tira o efeito (null = "Sem Sombra", "Sem Reflexo"…). */
  /** Formatar Imagem (painel): valores exatos do contorno, sombra, reflexo,
     *  brilho, bordas suaves e 3D (EMU/60000 avos de grau, como o XML; null tira,
     *  ausente fica). */
  setImageFormat(o) {
    return this.ex("setImageFormat", arguments);
  }
  setImageEffect(kind, preset) {
    return this.ex("setImageEffect", arguments);
  }
  // ───────── Ajustar: Correções, Cor, Transparência, Alterar, Redefinir, Compactar ─────────
  /** Correções e Cor (efeitos do Office 2010, a14): a imagem é processada como no
   *  Word e o original vai para a camada a14:imgLayer (PNG/JPEG — o Word aceita e
   *  reprocessa ao gravar). nitidez/brilho/contraste em −1..1, saturação 1 =
   *  original, temperatura em kelvin (6500 = original); omitidos ficam como estão. */
  setImageAdjust(o) {
    return this.ex("setImageAdjust", arguments);
  }
  /** Transparência (0..100 %): a:alphaModFix. */
  setImageTransparency(pct) {
    return this.ex("setImageTransparency", arguments);
  }
  /** Recolorir: predefinição (RECOLOR_PRESETS) ou uma cor (Mais Variações: tom
   *  duplo do preto até a cor escurecida, como as variações escuras). */
  setImageRecolor(preset) {
    return this.ex("setImageRecolor", arguments);
  }
  /** Definir Cor Transparente (RRGGBB; null tira): a:clrChange. */
  setImageTransparentColor(hex) {
    return this.ex("setImageTransparentColor", arguments);
  }
  startTransparentColorPick() {
    return this.ex("startTransparentColorPick", arguments);
  }
  /** Redefinir Imagem: tira contorno, efeitos, 3D, ajustes de cor e a14 (volta ao
   *  original da camada); com `size`, também o tamanho natural e o corte (medido:
   *  o giro e o espelho ficam no Redefinir Imagem). */
  resetImage(size = false) {
    return this.ex("resetImage", arguments);
  }
  /** Alterar Imagem: troca os bytes mantendo a formatação, a posição e a largura
   *  (a altura segue a proporção da imagem nova); o corte e a camada a14 saem. */
  changeImage(data, ext) {
    return this.ex("changeImage", arguments);
  }
  /** Alterar Imagem › De um Arquivo… */
  changeImageFromFile() {
    return this.ex("changeImageFromFile", arguments);
  }
  /** Alterar Imagem › Da Área de Transferência. */
  async changeImageFromClipboard() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        await this.changeImage(new Uint8Array(await blob.arrayBuffer()), type.slice(6) === "jpeg" ? "jpg" : type.slice(6));
        return true;
      }
    } catch {
    }
    return false;
  }
  /** Compactar Imagens: reamostra para `ppi` (220 Impressão, 150 Web, 96 E-mail;
   *  330 HD) e, com `deleteCropped`, recorta os pixels fora do corte; só a
   *  selecionada (padrão) ou todas. Fotos (JPEG) ficam JPEG; o resto, PNG. */
  compressImages(o) {
    return this.ex("compressImages", arguments);
  }
  /** Diálogo Layout (Posição, Quebra Automática de Texto, Tamanho) — tudo num
   *  passo de desfazer. Posições em pontos relativas à referência dada; `pct` em %
   *  da referência (sai com a posição absoluta de reserva, como o Word). */
  setImageLayout(o) {
    return this.ex("setImageLayout", arguments);
  }
  /** Corte livre (frações 0..1 de cada lado da imagem inteira; negativas = margem). */
  setImageCrop(c) {
    return this.ex("setImageCrop", arguments);
  }
  /** Scroll animado próprio (rAF + easeOutCubic) — 'smooth' nativo é no-op em
   *  alguns Chromium; instantâneo quando o SO pede movimento reduzido. */
  scrollAnim = 0;
  animateScrollTo(target) {
    cancelAnimationFrame(this.scrollAnim);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.scrollTop = target;
      return;
    }
    const start = this.scrollTop;
    const dist = target - start;
    if (Math.abs(dist) < 2) {
      this.scrollTop = target;
      return;
    }
    const DURATION = 220;
    const t0 = performance.now();
    let started = false;
    const step = (now) => {
      started = true;
      const t = Math.min(1, (now - t0) / DURATION);
      const ease = 1 - Math.pow(1 - t, 3);
      this.scrollTop = start + dist * ease;
      if (t < 1) this.scrollAnim = requestAnimationFrame(step);
    };
    this.scrollAnim = requestAnimationFrame(step);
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
  applySpellcheckUrl() {
    const baseUrl = this.getAttribute("spellcheck-url")?.trim();
    if (!baseUrl) return;
    const langs = parseIdList(this.getAttribute("spellcheck-languages"));
    configureSpellcheck({ baseUrl, ...langs.length ? { languages: langs } : {} });
  }
  /**
   * Idioma da revisão para o texto sem idioma no documento (atributo
   * `spellcheck-default-lang`, ex.: o idioma da interface do app hospedeiro).
   * Sem ele, `pt-BR`.
   */
  get spellcheckDefaultLang() {
    return this.getAttribute("spellcheck-default-lang");
  }
  /** O `spellcheck-default-lang` válido (tag BCP 47), ou nada: tag inválida vale como ausente. */
  spellDefaultLang() {
    const lang = this.getAttribute("spellcheck-default-lang")?.trim();
    return isLanguageTag(lang) ? lang : void 0;
  }
  set spellcheckDefaultLang(v) {
    if (v) this.setAttribute("spellcheck-default-lang", v);
    else this.removeAttribute("spellcheck-default-lang");
  }
  /** Pasta dos pacotes de revisão ortográfica (atributo `spellcheck-url`). */
  get spellcheckUrl() {
    return this.getAttribute("spellcheck-url");
  }
  set spellcheckUrl(v) {
    if (v) this.setAttribute("spellcheck-url", v);
    else this.removeAttribute("spellcheck-url");
  }
  /** Sublinhado ondulado vermelho nas palavras erradas (adorno de tela: não vai
   *  para o PDF, a impressão nem o viewer). */
  paintEngineSpelling(ctx, pg) {
    return this.exq("paintEngineSpelling", arguments);
  }
  // The screen overlays the engine's paint hook calls BY NAME on the element (rust-engine-review.ts `OVERLAY_METHODS`; a host
  // or the harness turns one off by replacing it on the instance): formatting marks, bookmark brackets, search hits.
  paintEngineMarks(ctx, pg) {
    return this.exq("paintEngineMarks", arguments);
  }
  paintBookmarkMarks(ctx, pg) {
    return this.exq("paintBookmarkMarks", arguments);
  }
  paintSearchHits(ctx, pg) {
    return this.exq("paintSearchHits", arguments);
  }
  // The editing steps the engine's key handlers call BY NAME on the element (rust-review-clipboard.ts `call`: the Alt key
  // tips, Ctrl+Alt and PageUp/PageDown) — the element's names of 0.9, kept so a host's patch of one still sees the call.
  refreshSelection() {
    return this.exq("refreshSelection", arguments);
  }
  rebuildCanvases() {
    return this.exq("rebuildCanvases", arguments);
  }
  scrollCaretIntoView() {
    return this.exq("scrollCaretIntoView", arguments);
  }
  queueRefresh() {
    return this.exq("queueRefresh", arguments);
  }
  type(text) {
    return this.exq("type", arguments);
  }
  moveCaret(dir, extend) {
    return this.exq("moveCaret", arguments);
  }
  moveWord(dir, extend) {
    return this.exq("moveWord", arguments);
  }
  deleteWord(dir) {
    return this.exq("deleteWord", arguments);
  }
  hitTest(e) {
    return this.exq("hitTest", arguments);
  }
  hitTestRaw(e) {
    return this.exq("hitTestRaw", arguments);
  }
  popHistory(from, to) {
    return this.exq("popHistory", arguments);
  }
  pressEnter() {
    return this.exq("pressEnter", arguments);
  }
  updateTouchHandles() {
    return this.exq("updateTouchHandles", arguments);
  }
  layout() {
    return this.exq("layout", arguments);
  }
  /** A revisão ortográfica está ligada (menu "Verificar ortografia ao digitar"). */
  spellCheckEnabled() {
    return !this.spellOff && !this.hasAttribute("nospellcheck");
  }
  /** Liga/desliga a revisão nesta sessão (o atributo nospellcheck desliga de vez). */
  toggleSpellCheck(on) {
    return this.ex("toggleSpellCheck", arguments);
  }
  /** Palavra errada no cursor (do que já foi revisado; null = nenhuma / ainda não revisado). */
  spellingAtCaret() {
    return this.ex("spellingAtCaret", arguments);
  }
  /** Sugestões do Hunspell para a palavra (até `limit`, como o menu do Word). */
  spellingSuggestions(m, limit = 5) {
    return this.ex("spellingSuggestions", arguments);
  }
  /** Troca a palavra errada (se ela ainda está lá) — desfazível. */
  replaceSpelling(m, text) {
    return this.ex("replaceSpelling", arguments);
  }
  /** "Ignorar tudo" (nesta sessão, em todos os documentos). */
  ignoreSpelling(word) {
    return this.ex("ignoreSpelling", arguments);
  }
  /** "Adicionar ao dicionário" do usuário (persistido pelo motor). */
  addToDictionary(word) {
    return this.ex("addToDictionary", arguments);
  }
  /**
   * Estado da revisão ortográfica: `off` sem motor/dicionário registrado (sem `spellcheck-url` nem registro), `unavailable`
   * quando o motor não subiu (até `retrySpelling()`), senão o do motor (`idle` antes de ele ser pedido).
   */
  get spellingState() {
    if (!spellcheckAvailable()) return "off";
    return this.exq("spellEngineState", []) ?? "idle";
  }
  /** Nova chance ao motor da revisão que falhou (o F7 chama antes de revisar). */
  retrySpelling() {
    this.exq("retrySpelling", []);
  }
  /**
   * Próxima palavra errada a partir do cursor (diálogo Ortografia): revisa os
   * parágrafos na hora, seleciona a palavra e a traz para a vista. `skip`: as
   * "ignorar uma vez" do diálogo. null = nada mais (dá a volta no documento).
   */
  nextMisspelling(skip = /* @__PURE__ */ new Set()) {
    return this.ex("nextMisspelling", arguments);
  }
  /** Inlines de plugin com desenho próprio: na caixa do texto de reserva que o
   *  motor diagramou (o motor não conhece a medida do plugin). */
  paintEngineInlines(ctx, pg, scale) {
    return this.exq("paintEngineInlines", arguments);
  }
  /** Exibir Linhas de Grade das tabelas (só na tela; não vai para o arquivo nem para o PDF). */
  gridlines = false;
  showTableGridlines(on) {
    if (this.gridlines === on) return;
    this.gridlines = on;
    this.paint();
    this.chromeSync?.();
  }
  tableGridlinesShown() {
    return this.gridlines;
  }
  // ───────────── navegação: régua, títulos, busca, miniaturas, grade ─────────────
  // Regras puras em navigation.ts; fatos do Word em write/tools/nav-lab.
  /** Régua: a geometria no cursor — página, margens e colunas da seção, quadro
   *  do parágrafo (coluna, célula, cabeçalho/rodapé ou caixa), recuos e
   *  tabulações efetivos e as divisas da tabela. null sem documento ou nas
   *  visões sem régua (Leitura e Estrutura de Tópicos, como o Word). */
  getRulerInfo() {
    return this.ex("getRulerInfo", arguments);
  }
  /** Recuos efetivos do parágrafo do cursor (twips, a partir do quadro; o
   *  estilo e a lista incluídos) — diálogo Parágrafo. */
  getParagraphIndents() {
    return this.ex("getParagraphIndents", arguments);
  }
  /** Recuos dos parágrafos selecionados (twips, a partir do quadro): o que não
   *  vier fica como está. Como a régua do Word: valor absoluto em todos os
   *  parágrafos da seleção, gravando só o que difere do herdado (oráculo
   *  nav-lab ind-*). Um passo de desfazer. */
  setParagraphIndents(ind) {
    return this.ex("setParagraphIndents", arguments);
  }
  /** Tabulações efetivas do parágrafo do cursor (as do estilo e da lista
   *  incluídas, sem as limpas) e a tabulação padrão do documento. */
  getTabStops() {
    return this.ex("getTabStops", arguments);
  }
  /** Define as tabulações EFETIVAS dos parágrafos selecionados (a régua e o
   *  diálogo Tabulação montam a lista e chamam aqui). Grava o mínimo, como o
   *  Word: `clear` para herdada que sumiu, nada para igual à herdada (oráculo
   *  nav-lab tab-*). `only`: só mexe nestas posições (tabulação marcada/movida
   *  com vários parágrafos de tabulações diferentes selecionados). */
  setTabStops(tabs, only) {
    return this.ex("setTabStops", arguments);
  }
  getDefaultTabStop() {
    return this.ex("getDefaultTabStop", arguments);
  }
  /** Muda a tabulação padrão (diálogo Tabulação): relayout e w:defaultTabStop no settings ao salvar. */
  setDefaultTabStop(twips) {
    return this.ex("setDefaultTabStop", arguments);
  }
  // ─────────── layout do texto: hifenização, números de linha, quebras do parágrafo, Recuar/Espaçamento ───────────
  // Regras do Word medidas em write/tools/textlayout-lab (memória word-textlayout-oracle-facts).
  /** Opções de Hifenização do documento (a zona sem o elemento é a do Word pt-BR). */
  getHyphenation() {
    return this.ex("getHyphenation", arguments);
  }
  /** Hifenização › Nenhuma / Automática (w:autoHyphenation; os hífens opcionais do
   *  texto ficam — oráculo hy-none-shy). Um passo de desfazer. */
  setHyphenation(mode) {
    return this.ex("setHyphenation", arguments);
  }
  /** Opções de Hifenização: automática, MAIÚSCULAS, zona (twips) e limite de hifens
   *  consecutivos (0 = sem limite). Um passo de desfazer; grava no settings.xml. */
  setHyphenationOptions(o) {
    return this.ex("setHyphenationOptions", arguments);
  }
  /**
   * Hifenização Manual: a próxima palavra a hifenizar (null = acabou) — as que a
   * hifenização automática partiria no fim da linha, na ordem do texto, dentro da
   * seleção (sem seleção, o documento todo). A palavra fica selecionada. Depois:
   * `applyManualHyphenation(ponto)` (Sim: hífen opcional, w:softHyphen) ou
   * `skipManualHyphenation()` (Não); `endManualHyphenation()` encerra.
   */
  nextManualHyphenation() {
    return this.ex("nextManualHyphenation", arguments);
  }
  /** Sim: hífen opcional depois de `letters` letras da palavra proposta (um dos
   *  pontos, até o limite da linha). Um passo de desfazer. */
  applyManualHyphenation(letters) {
    return this.ex("applyManualHyphenation", arguments);
  }
  /** Não: a palavra fica sem hífen e a procura segue depois dela. */
  skipManualHyphenation() {
    return this.ex("skipManualHyphenation", arguments);
  }
  /** Encerra a Hifenização Manual (Cancelar ou fim). */
  endManualHyphenation() {
    return this.ex("endManualHyphenation", arguments);
  }
  // ── números de linha (Layout › Números de Linha; Configurar Página › Layout)
  /** Números de linha das seções da seleção (a 1ª; `mixed` = as seções diferem). */
  getLineNumbering() {
    return this.ex("getLineNumbering", arguments);
  }
  /** Menu Números de Linha: Nenhum, Contínuo, Reiniciar a Cada Página/Seção — nas
   *  seções que a seleção toca; os outros valores ficam. Um passo de desfazer. */
  setLineNumbering(mode) {
    return this.ex("setLineNumbering", arguments);
  }
  /** Diálogo Números de Linha: ligar, Iniciar em, Do texto (0 = Automático), Contar
   *  por e Numeração; `applyTo` como em Configurar Página. Um passo de desfazer. */
  setLineNumberingOptions(o, applyTo = "section") {
    return this.ex("setLineNumberingOptions", arguments);
  }
  /** Algum parágrafo da seleção suprime os números de linha? (o item do menu fica marcado) */
  lineNumbersSuppressed() {
    return this.ex("lineNumbersSuppressed", arguments);
  }
  /** Suprimir no Parágrafo Atual: alterna; com algum já suprimido, tira de todos
   *  (oráculo ln-suppress-mso-mixed). Funciona com a numeração desligada. */
  toggleLineNumberSuppression() {
    return this.ex("toggleLineNumberSuppression", arguments);
  }
  // ── Parágrafo › Quebras de linha e de página
  /** Valores EFETIVOS da aba Quebras de linha e de página (null = parágrafos diferentes). */
  getParagraphFlow() {
    return this.ex("getParagraphFlow", arguments);
  }
  /** Aplica a aba Quebras de linha e de página aos parágrafos selecionados: grava só o
   *  que difere do herdado (desligar contra o estilo = w:val="0"). Um passo de desfazer. */
  setParagraphFlow(f) {
    return this.ex("setParagraphFlow", arguments);
  }
  // ── Layout › Parágrafo: caixas Recuar (Esquerda/Direita) e Espaçamento (Antes/Depois)
  /** Valores EFETIVOS das caixas (twips; 'auto' = Automático; null = parágrafos diferentes). */
  getParagraphLayout() {
    return this.ex("getParagraphLayout", arguments);
  }
  /** Aplica as caixas aos parágrafos selecionados (o valor vale para todos; igual ao
   *  herdado não é gravado — oráculos nav-lab ind-* e textlayout-lab sp-*). Um passo
   *  de desfazer. */
  setParagraphLayout(v) {
    return this.ex("setParagraphLayout", arguments);
  }
  // ── Configurar Página › Layout: início da seção e alinhamento vertical
  /** Início da seção (w:type) — "Aplicar a" como em Configurar Página. Um passo de desfazer. */
  setSectionStart(type, applyTo = "section") {
    return this.ex("setSectionStart", arguments);
  }
  /** Alinhamento vertical do texto na página (w:vAlign: superior = sem elemento —
   *  oráculo sec-valign-*). Um passo de desfazer. */
  setVerticalAlignment(v, applyTo = "section") {
    return this.ex("setVerticalAlignment", arguments);
  }
  /** Arrasta uma divisa de COLUNA da tabela do cursor (régua): `boundary` é a
   *  fronteira da grade (0 = borda esquerda) e `deltaTwips` o deslocamento —
   *  as duas colunas vizinhas trocam largura, como arrastar a borda. */
  resizeTableColumn(boundary, deltaTwips) {
    return this.ex("resizeTableColumn", arguments);
  }
  /** Arrasta a base da LINHA `row` da tabela do cursor (régua vertical): altura mínima. */
  resizeTableRow(row, deltaTwips) {
    return this.ex("resizeTableRow", arguments);
  }
  /** Títulos do corpo (aba Títulos do Painel de Navegação): nível 1–9, texto
   *  como o Word mostra (número da lista + texto, maiúsculas aplicadas), o
   *  parágrafo e a página. Títulos em tabela, cabeçalho ou caixa não entram. */
  getHeadings() {
    return this.ex("getHeadings", arguments);
  }
  /** Índice (em getHeadings) do título da seção onde está o cursor; -1 antes do 1º. */
  currentHeading(heads) {
    return this.ex("currentHeading", arguments);
  }
  /** Vai ao título: cursor no começo dele, rolado para o alto da janela (como o painel do Word). */
  goToHeading(index) {
    return this.ex("goToHeading", arguments);
  }
  /** Arrasta a seção do título `index` (o título e o que vem até o próximo de
   *  nível igual ou maior, tabelas incluídas) para antes do título `before`
   *  (getHeadings().length = fim do documento). Um passo de desfazer. */
  moveHeading(index, before) {
    return this.ex("moveHeading", arguments);
  }
  promoteHeading(index) {
    return this.ex("promoteHeading", arguments);
  }
  demoteHeading(index) {
    return this.ex("demoteHeading", arguments);
  }
  /** Novo Título Antes/Depois (mesmo nível) ou Novo Subtítulo (nível + 1, no fim
   *  da seção): parágrafo vazio com o estilo Título N e o cursor nele. */
  insertHeading(index, where) {
    return this.ex("insertHeading", arguments);
  }
  /** Exclui o título e todo o conteúdo dele (tabelas incluídas). */
  deleteHeading(index) {
    return this.ex("deleteHeading", arguments);
  }
  /** Seleciona o título e o conteúdo dele. */
  selectHeading(index) {
    return this.ex("selectHeading", arguments);
  }
  /** Procura no corpo e nas tabelas (a busca do Painel de Navegação): devolve
   *  as ocorrências com o trecho em volta, a página e o título da seção, e
   *  realça todas na tela (adorno, fora do PDF). Texto vazio limpa. */
  search(text, opts = {}) {
    return this.ex("search", arguments);
  }
  /** Limpa a busca (e o realce). */
  clearSearch() {
    return this.ex("clearSearch", arguments);
  }
  /** Seleciona a ocorrência `index` da última busca (entra na célula se preciso) e rola até ela. */
  goToSearchResult(index) {
    return this.ex("goToSearchResult", arguments);
  }
  // ───────────────────────── Localizar e Substituir / Ir para ─────────────────────────
  /**
   * Localizar (Localizar e Substituir › Localizar Próxima): seleciona a próxima ocorrência a
   * partir da seleção — para baixo, para cima ou em tudo (dá a volta, `wrapped`). Vale no corpo
   * e nas tabelas. Opções e especiais como no Word (find-engine.ts, medidos).
   */
  findNextMatch(q, o = {}) {
    return this.ex("findNextMatch", arguments);
  }
  /** Quantas ocorrências há (corpo e tabelas; ou só na seleção). */
  countMatches(q, o = {}) {
    return this.ex("countMatches", arguments);
  }
  /** Realce de Leitura › Realçar Tudo: realça todas as ocorrências (adorno de tela); devolve
   *  quantas. `clearSearch()` limpa. */
  highlightMatches(q, o = {}) {
    return this.ex("highlightMatches", arguments);
  }
  /** Localizar em › Documento Principal (ou Seleção Atual): seleciona TODAS as ocorrências do
   *  corpo (seleção não contígua, como o Word); devolve quantas. As das tabelas só contam. */
  selectAllMatches(q, o = {}) {
    return this.ex("selectAllMatches", arguments);
  }
  /**
   * Substituir: se a seleção é uma ocorrência, troca-a (texto, especiais, caixa adaptada,
   * formatação) e vai à próxima; senão só localiza. `replaceFormat`: a formatação do texto novo.
   */
  replaceMatch(q, replacement, o = {}) {
    return this.ex("replaceMatch", arguments);
  }
  /**
   * Substituir Tudo (corpo e tabelas, ou só na seleção): um passo de desfazer; o texto novo
   * não é procurado de novo. Devolve quantas trocou (ou o erro do padrão).
   */
  replaceAllMatches(q, replacement, o = {}) {
    return this.ex("replaceAllMatches", arguments);
  }
  /**
   * Ir para (Localizar e Substituir › Ir para, Ctrl+G/F5): página, seção, linha, indicador,
   * comentário, nota de rodapé/fim, campo, tabela, gráfico, equação, objeto ou título. `target`:
   * número ("5"), deslocamento ("+2", "-1"), vazio = o próximo; no indicador o nome; no campo o
   * nome do campo (vazio = qualquer); no comentário o revisor (vazio = qualquer).
   */
  goTo(what, target = "") {
    return this.ex("goTo", arguments);
  }
  /** Desenha a página `page` do layout de impressão num canvas (miniatura da aba
   *  Páginas), com `cssWidth` px de largura. false fora do layout de impressão. */
  paintPageThumbnail(page, canvas, cssWidth) {
    return this.ex("paintPageThumbnail", arguments);
  }
  /**
   * Miniatura de um modelo das galerias de Cabeçalho/Rodapé/Número de Página,
   * diagramada pelo motor (o mesmo do documento) numa página com a geometria da
   * seção do cursor: a faixa do cabeçalho (ou do rodapé); Margens da Página e
   * Posição Atual mostram a página inteira / a linha. false = sem motor/modelo.
   */
  paintHeaderFooterTemplate(gallery, id, canvas, cssWidth) {
    return this.ex("paintHeaderFooterTemplate", arguments);
  }
  /** Número de páginas do layout de impressão (0 nas outras visões). */
  layoutPageCount() {
    return this.ex("layoutPageCount", arguments);
  }
  /** Vai para a página `page` (índice 0): o topo dela no alto da área visível. */
  goToPage(page) {
    return this.ex("goToPage", arguments);
  }
  /** Mostra a grade do documento (Exibir > Linhas de Grade). Não vai para o arquivo. */
  showGridlines(on) {
    return this.ex("showGridlines", arguments);
  }
  gridlinesShown() {
    return this.ex("gridlinesShown", arguments);
  }
  paintDocGrid(ctx, pg, scale) {
    return this.exq("paintDocGrid", arguments);
  }
  // ───────────── cabeçalho/rodapé no motor ─────────────
  // ───────────── edição de célula de tabela (motor) ─────────────
  /** Editando uma célula de tabela? */
  editingTableCell() {
    return this.ex("editingTableCell", arguments);
  }
  // ───────────────────────── notas de rodapé e de fim ─────────────────────────
  /** Nota em edição (null fora da área de notas). */
  editingNote() {
    return this.ex("editingNote", arguments);
  }
  /** Pode inserir nota aqui? (corpo e células; o Word recusa em cabeçalho/rodapé,
   *  caixa de texto e dentro de nota — oráculo notes-lab, fn-header) */
  canInsertNote() {
    return this.ex("canInsertNote", arguments);
  }
  /** Pode inserir campo (referência cruzada, índice de ilustrações) ou hiperlink na
   *  seleção? Não num controle de conteúdo de texto sem formatação (texto, data, caixa
   *  de combinação, lista suspensa): o Word recusa e o arquivo com o campo/hiperlink
   *  ali fica "corrompido" (corpus: lossless-check --refs × word-open-check -Refs). */
  canInsertField() {
    return this.ex("canInsertField", arguments);
  }
  /** Insere uma nota de rodapé no cursor (no FIM da seleção, sem apagá-la) e leva o
   *  cursor ao texto dela. `mark`: marca personalizada (não numerada). Devolve o id. */
  insertFootnote(opts = {}) {
    return this.ex("insertFootnote", arguments);
  }
  /** Insere uma nota de fim no cursor (ver insertFootnote). */
  insertEndnote(opts = {}) {
    return this.ex("insertEndnote", arguments);
  }
  /** Quantas notas de cada tipo o documento referencia. */
  noteCount(kind) {
    return this.ex("noteCount", arguments);
  }
  /** Próxima nota (dir 1) ou anterior (-1) do tipo: no texto, o cursor vai para
   *  ANTES da referência; dentro da área de notas, para o início da nota seguinte
   *  (oráculo notes-lab, goto-next/goto-in-note). false = não há. */
  nextNote(kind = "footnote", dir = 1) {
    return this.ex("nextNote", arguments);
  }
  /** Mostrar Notas: no texto, vai para a nota (do tipo dado, ou o que houver) da
   *  referência no cursor ou da seguinte; dentro da nota, volta à referência
   *  (cursor depois dela). false = sem notas. */
  showNotes(kind) {
    return this.ex("showNotes", arguments);
  }
  /** Abre a nota para edição, cursor no fim do texto dela. */
  openNote(kind, id) {
    return this.ex("openNote", arguments);
  }
  /** Vai para a referência da nota no texto (cursor logo depois dela). */
  goToNoteRef(kind, id) {
    return this.ex("goToNoteRef", arguments);
  }
  /** Opções de nota da seção do cursor (formato, início, numeração, local, colunas). */
  getNoteOptions(kind = "footnote") {
    return this.ex("getNoteOptions", arguments);
  }
  /**
   * Muda as opções de nota, como o diálogo "Notas de Rodapé e de Fim": em toda a
   * seção do cursor (`section`) ou no documento (`document`, padrão). O Word grava
   * no sectPr das seções alcançadas e, no documento (ou na 1ª seção), no settings;
   * o local da nota de fim só no settings (oráculo notes-lab, opt-* / sec2-*). Com
   * numeração que reinicia (seção/página), o início é 1 (o Word recusa outro).
   */
  setNoteOptions(kind, o, scope = "document") {
    return this.ex("setNoteOptions", arguments);
  }
  /**
   * Converte notas: todas as de rodapé em de fim, as de fim em de rodapé, ou troca
   * as duas (diálogo Converter), ou só uma (`only`). O conteúdo passa a usar os
   * estilos de nota do outro tipo (oráculo notes-lab, cv-*).
   */
  convertNotes(mode, only) {
    return this.ex("convertNotes", arguments);
  }
  // ───────────── tabelas: seleção de células, operações e API ─────────────
  /**
   * Insere uma tabela no cursor, como o botão Inserir Tabela: estilo "Tabela com
   * grade", colunas iguais na largura disponível e o cursor na 1ª célula. No
   * meio de um parágrafo, ele é dividido; dentro de uma célula, a tabela fica
   * aninhada. `autofit`/`colWidthTwips` = opções do diálogo Inserir Tabela.
   */
  insertTable(rows, cols, opts = {}) {
    return this.ex("insertTable", arguments);
  }
  insertRowAbove() {
    return this.ex("insertRowAbove", arguments);
  }
  insertRowBelow() {
    return this.ex("insertRowBelow", arguments);
  }
  insertColumnLeft() {
    return this.ex("insertColumnLeft", arguments);
  }
  insertColumnRight() {
    return this.ex("insertColumnRight", arguments);
  }
  /** Inserir Células: deslocar à direita/para baixo, ou linha/coluna inteira. */
  insertCells(shift = "down") {
    return this.ex("insertCells", arguments);
  }
  deleteRow() {
    return this.ex("deleteRow", arguments);
  }
  deleteColumn() {
    return this.ex("deleteColumn", arguments);
  }
  deleteTable() {
    return this.ex("deleteTable", arguments);
  }
  /** Excluir Células: deslocar à esquerda/para cima, ou linha/coluna inteira. */
  deleteCells(shift = "left") {
    return this.ex("deleteCells", arguments);
  }
  mergeCells() {
    return this.ex("mergeCells", arguments);
  }
  /** Dividir Células em `cols` × `rows` (padrão do diálogo: 2 × 1, mesclar antes). */
  splitCell(cols = 2, rows = 1, mergeFirst = true) {
    return this.ex("splitCell", arguments);
  }
  /** Dividir Tabela antes da linha do cursor (parágrafo vazio entre as partes;
   *  na 1ª linha, o parágrafo entra antes da tabela, como Ctrl+Shift+Enter). */
  splitTable() {
    return this.ex("splitTable", arguments);
  }
  /** Selecionar célula / linha / coluna / tabela (como o menu Selecionar). */
  selectCell() {
    return this.ex("selectCell", arguments);
  }
  selectRow() {
    return this.ex("selectRow", arguments);
  }
  selectColumn() {
    return this.ex("selectColumn", arguments);
  }
  selectTable() {
    return this.ex("selectTable", arguments);
  }
  /** Distribuir Linhas: as selecionadas (ou todas) com a média das alturas exibidas. */
  distributeRows() {
    return this.ex("distributeRows", arguments);
  }
  /** Distribuir Colunas: as selecionadas (com o cursor numa célula, todas). */
  distributeColumns() {
    return this.ex("distributeColumns", arguments);
  }
  /** Altura das linhas selecionadas (twips; 0 = automática). */
  setRowHeight(twips, rule = "atLeast") {
    return this.ex("setRowHeight", arguments);
  }
  /** Largura das colunas selecionadas (twips) — a tabela alarga/encolhe, como no Word. */
  setColumnWidth(twips) {
    return this.ex("setColumnWidth", arguments);
  }
  /** AutoAjuste: ao conteúdo, à janela ou largura fixa da coluna. */
  autoFitTable(mode) {
    return this.ex("autoFitTable", arguments);
  }
  /** Alinhamento na célula (os 9 botões): horizontal nos parágrafos + vAlign. */
  setCellAlignment(h, v) {
    return this.ex("setCellAlignment", arguments);
  }
  /** Direção do texto das células: vertical acrescenta não-dividir e altura
   *  mínima de 2 cm na linha e recuo de 0,2 cm nos parágrafos (medido). */
  setTextDirection(dir) {
    return this.ex("setTextDirection", arguments);
  }
  /** O botão Direção do Texto: horizontal → para baixo (tbRl) → para cima (btLr) → horizontal. */
  cycleTextDirection() {
    return this.ex("cycleTextDirection", arguments);
  }
  /** Repetir Linhas de Cabeçalho: liga/desliga nas linhas da 1ª até a seleção. */
  toggleRepeatHeaderRows() {
    return this.ex("toggleRepeatHeaderRows", arguments);
  }
  /** Margens padrão das células (twips), espaçamento entre células e redimensionar automaticamente. */
  setTableCellMargins(m, spacingTwips, autoResize) {
    return this.ex("setTableCellMargins", arguments);
  }
  /** Converter em Texto: a tabela vira parágrafos (separador: tabulação, parágrafo, ; ou outro). */
  // ───────────────── classificar ─────────────────
  /** O que o Classificar ordenaria agora: linhas da tabela (do cursor/seleção) ou parágrafos. */
  sortInfo(separator) {
    return this.ex("sortInfo", arguments);
  }
  /**
   * Classificar: as linhas da tabela do cursor (todas, ou as da seleção de
   * células) ou os parágrafos selecionados (sem seleção: todos). Colunas
   * contam a partir de 0 (na tabela, colunas da grade; nos parágrafos com
   * separador, campos). Devolve false se nada mudou ou se a tabela tem células
   * mescladas (o Word recusa) — o evento uw-sort-error avisa.
   */
  sort(req) {
    return this.ex("sort", arguments);
  }
  convertTableToText(separator = "tab") {
    return this.ex("convertTableToText", arguments);
  }
  /**
   * Converter Texto em Tabela: os parágrafos da seleção viram linhas (cortadas
   * no separador; com separador de parágrafo, `cols` por linha). Sem separador,
   * detecta como o diálogo (tabulação, ponto e vírgula, parágrafos). A tabela
   * nova fica selecionada. Devolve false sem seleção no corpo.
   */
  convertTextToTable(opts = {}) {
    return this.ex("convertTextToTable", arguments);
  }
  // ───────────── tabelas: Design da Tabela ─────────────
  /**
   * Estilos para a galeria Estilos de Tabela, na ordem do Word: os do
   * documento que não são internos (Personalizado) e os internos — os modernos
   * (Tabelas Simples, de Grade, de Lista) ou, em documento em modo de
   * compatibilidade, os do Word 2010.
   */
  tableStyleList() {
    return this.ex("tableStyleList", arguments);
  }
  /** A mesma lista, já (null enquanto os estilos internos carregam — ao
   *  terminar, uw-styles-change avisa as barras). */
  tableStyleListNow() {
    return this.ex("tableStyleListNow", arguments);
  }
  /** Aplica o estilo de tabela (nome inglês do w:name; null = Limpar). Como o
   *  Word, apaga o sombreamento direto das células; a formatação do texto fica. */
  setTableStyle(name) {
    return this.ex("setTableStyle", arguments);
  }
  /** Opções de Estilo de Tabela (as caixas do Design da Tabela). */
  setTableStyleOptions(o) {
    return this.ex("setTableStyleOptions", arguments);
  }
  /** Cores do tema do documento (chaves do theme1.xml; sem tema, o do Office 2023) — paletas da interface. */
  documentThemeColors() {
    return this.ex("documentThemeColors", arguments);
  }
  /**
   * Sombreamento das células: "RRGGBB", uma cor do tema
   * ({ themeColor: 'accent1', tint?: '33', shade?: 'BF' } — grava themeFill como
   * o Word) ou null (Sem Cor). Tabela inteira selecionada: também o tblPr.
   */
  setCellShading(color, pattern, applyTo) {
    return this.ex("setCellShading", arguments);
  }
  /**
   * Bordas lado a lado (Bordas e Sombreamento): cada lado com a sua linha
   * (null = sem borda; ausente = como está), num passo de desfazer. 'table' =
   * a tabela toda (w:tblBorders), 'cell' = as células selecionadas.
   */
  setTableBorderSides(sides, applyTo = "cell") {
    return this.ex("setTableBorderSides", arguments);
  }
  /** Bordas do parágrafo (Bordas e Sombreamento, Aplicar a: Parágrafo); null = nenhuma. */
  setParagraphBorders(sides) {
    return this.ex("setParagraphBorders", arguments);
  }
  /**
   * Botão Bordas da Página Inicial nos parágrafos da seleção (medido no Word): cada item
   * liga os lados dele (simples, ½ pt, automática; afastamento 1 pt em cima/embaixo/entre e
   * 4 pt dos lados) ou, se TODOS os parágrafos já os têm, tira; 'none' tira tudo; 'inside'
   * e 'insideH' = entre parágrafos (w:between); 'insideV' = barra (w:bar).
   */
  paragraphBorderPreset(kind) {
    return this.ex("paragraphBorderPreset", arguments);
  }
  /** Quais lados de borda TODOS os parágrafos da seleção têm (estado do botão Bordas). */
  paragraphBorderSides() {
    return this.ex("paragraphBorderSides", arguments);
  }
  /**
   * Linha Horizontal (botão Bordas): substitui a seleção pela linha que o Word insere —
   * `<w:pict><v:rect style="width:0;height:1.5pt" o:hralign="center" o:hrstd="t" o:hr="t"
   * fillcolor="#a0a0a0" stroked="f"/></w:pict>` — num parágrafo próprio.
   */
  insertHorizontalLine() {
    return this.ex("insertHorizontalLine", arguments);
  }
  /** Bordas do parágrafo do cursor como specs (diálogo). */
  getParagraphBorders() {
    return this.ex("getParagraphBorders", arguments);
  }
  /** Caneta das bordas (Estilo, Espessura e Cor da Caneta): o padrão do Word é simples, ½ pt, automática. */
  borderPen = { val: "single", sz: 4, space: 0, color: "auto" };
  getBorderPen() {
    return { ...this.borderPen };
  }
  setBorderPen(p) {
    this.borderPen = { ...this.borderPen, ...p };
    this.dispatchEvent(new CustomEvent("uw-borderpen", { detail: this.getBorderPen() }));
  }
  /**
   * Bordas (o menu Bordas): aplica a caneta (ou `spec`) aos lados pedidos da
   * seleção. Tabela inteira → w:tblBorders como diferença do estilo; células
   * → w:tcBorders nas duas células de cada aresta (medido).
   */
  setCellBorders(kind, spec) {
    return this.ex("setCellBorders", arguments);
  }
  /**
   * Miniatura de um estilo de tabela (galeria): tabela 5 × 5 com as opções de
   * estilo atuais, diagramada e pintada pelo próprio motor no canvas dado.
   */
  renderTableStyleThumb(canvas, name, look) {
    return this.ex("renderTableStyleThumb", arguments);
  }
  /**
   * Prévia de um estilo de tabela AINDA NÃO gravado (diálogo Novo/Modificar
   * Estilo de Tabela): o w:style cru é lido como se estivesse no documento e a
   * tabela de amostra (com texto, como a do Word) é pintada pelo motor.
   */
  renderTableStyleXmlThumb(canvas, styleXml, look) {
    return this.ex("renderTableStyleXmlThumb", arguments);
  }
  // ───────────── Novo/Modificar Estilo de Tabela ─────────────
  /** O w:style de tabela (pelo nome inglês/w:name ou id) como está — ou como entraria (interno ainda fora do documento). */
  tableStyleXml(nameOrId) {
    return this.ex("tableStyleXml", arguments);
  }
  /** Estilos de tabela do documento e internos (base do Novo Estilo): [id, nome]. */
  tableStyleBases() {
    return this.ex("tableStyleBases", arguments);
  }
  /** id livre para um estilo novo (regra do Word para o w:styleId). */
  newTableStyleId(name) {
    return this.ex("newTableStyleId", arguments);
  }
  /**
   * Grava um estilo de tabela (novo ou modificado) no styles.xml — um passo
   * de desfazer junto com a folha — e, com `apply`, o aplica à tabela do cursor.
   * Os estilos de que ele depende (base interna) entram antes.
   */
  saveTableStyle(xml, opts = {}) {
    return this.ex("saveTableStyle", arguments);
  }
  // ───────────── tabelas: mouse e teclado ─────────────
  // ───────────────── Planilha do Excel incorporada ─────────────────
  /**
   * Carregador do <universal-sheet> (produto Sheet) para a Planilha do Excel
   * incorporada — a página o fornece (ex.: `() => import('@universal-office/sheet')`);
   * sem ele, vale o componente já registrado na página.
   */
  sheetLoader = null;
  /** Dá para inserir/editar planilhas incorporadas (o componente existe ou é carregável). */
  canEmbedSpreadsheet() {
    return !!customElements.get("universal-sheet") || !!this.sheetLoader;
  }
  /** Inserir › Tabela › Planilha do Excel: uma pasta em branco, editada já no diálogo; OK insere o objeto. */
  insertSpreadsheet() {
    return this.ex("insertSpreadsheet", arguments);
  }
  /** Edita a planilha incorporada (duplo clique no objeto; `at` = a posição do objeto, sem ela o do cursor); o objeto passa a ser gravado como novo. */
  editEmbeddedObject(at) {
    return this.ex("editEmbeddedObject", arguments);
  }
  // ───────────────── Tabelas Rápidas ─────────────────
  /** Tabelas Rápidas (conteúdo próprio, no idioma da interface): calendário do mês, lista tabular, matriz, com subtítulos e tabela dupla. */
  quickTables() {
    return [
      { id: "calendar", label: { en: "Calendar (this month)", pt: "Calend\xE1rio (este m\xEAs)", es: "Calendario (este mes)" } },
      { id: "tabular", label: { en: "Tabular List", pt: "Lista Tabular", es: "Lista tabular" } },
      { id: "matrix", label: { en: "Matrix", pt: "Matriz", es: "Matriz" } },
      { id: "subheads", label: { en: "With Subheads", pt: "Com Subt\xEDtulos", es: "Con subt\xEDtulos" } },
      { id: "double", label: { en: "Double Table", pt: "Tabela Dupla", es: "Tabla doble" } }
    ];
  }
  /** Insere uma Tabela Rápida no cursor (como Inserir Tabela, já com conteúdo e estilo). */
  insertQuickTable(id) {
    return this.ex("insertQuickTable", arguments);
  }
  // ───────────────── tabelas: área de transferência ─────────────────
  /**
   * Colar células: 'overwrite' substitui a partir da célula do cursor/seleção
   * (cria linhas se faltar), 'rows' insere as linhas acima da linha do cursor,
   * 'nest' aninha a tabela na célula, 'text' cola só o texto. Fora de tabela:
   * a tabela entra no cursor ('merge'/'overwrite' viram tabela nova).
   */
  pasteCells(mode) {
    return this.ex("pasteCells", arguments);
  }
  // ───────────── tabelas: mouse (bordas, alças, pincel, borracha, lápis) ─────────────
  /** Ferramenta de tabela ativa: Pincel de Bordas, Borracha ou Desenhar Tabela. */
  tableTool = null;
  /** Ferramenta de tabela (Pincel de Bordas, Borracha, Desenhar Tabela); null desliga (Esc também). */
  setTableTool(tool) {
    this.tableTool = this.tableTool === tool ? null : tool;
    this.style.cursor = this.tableTool ? "crosshair" : "";
    this.dispatchEvent(new CustomEvent("uw-tabletool", { detail: { tool: this.tableTool } }));
    this.chromeSync?.();
  }
  getTableTool() {
    return this.tableTool;
  }
  /** O que o Converter Texto em Tabela daria com a seleção: separador (detectado
   *  como o diálogo, se não vier), colunas e linhas. null numa tabela/cabeçalho. */
  textToTableGuess(separator, cols) {
    return this.ex("textToTableGuess", arguments);
  }
  /** Estado da tabela do cursor/seleção (null fora de tabela) — barras e diálogos. */
  // ───────────────── fórmula de tabela ─────────────────
  /** Fórmula sugerida para a célula do cursor ("=SUM(ABOVE)", "=SUM(LEFT)" ou "="). */
  suggestFormula() {
    return this.ex("suggestFormula", arguments);
  }
  /** Resultado que a fórmula daria na célula do cursor (sem inserir). */
  previewFormula(formula, numberFormat) {
    return this.ex("previewFormula", arguments);
  }
  /** Insere um campo de fórmula (= …) no cursor, com o resultado já calculado.
   *  `numberFormat` é a imagem numérica \# do Word ("#.##0,00", "0%"…). */
  insertFormula(formula, numberFormat) {
    return this.ex("insertFormula", arguments);
  }
  getTableState() {
    return this.ex("getTableState", arguments);
  }
  /** Propriedades da Tabela (guias Tabela, Linha, Coluna, Célula e Texto Alt) num passo de desfazer. */
  setTableProperties(p) {
    return this.ex("setTableProperties", arguments);
  }
  /** Mudou só a apresentação (zoom, tema, marcas, proteção): com o motor o
   *  layout continua válido — refaz canvases e pintura, sem diagramar. */
  refreshView() {
    return this.exq("refreshView", arguments);
  }
  // ───────────────────────── pintura ─────────────────────────
  refresh() {
    return this.ex("refresh", arguments);
  }
  /** Mantém a textarea-proxy JUNTO AO CARET: o browser rola o elemento
   *  focado para a vista ao digitar — se a proxy ficasse no fim do
   *  documento, digitar saltava a rolagem para o final. De quebra, o
   *  popup de IME aparece na posição certa. */
  positionProxy() {
    return this.exq("positionProxy", arguments);
  }
  /** Páginas com buffer alocado e pintado (virtualização para zoom alto). */
  allocatedPages = /* @__PURE__ */ new Set();
  scrollPaintQueued = false;
  /** Fator de buffer: dpr, limitado para o canvas não passar de 4096px. */
  bufferScaleFor(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const cssW = parseFloat(canvas.style.width) || 794;
    const cssH = parseFloat(canvas.style.height) || 1123;
    const MAX_DIM = 16384, MAX_AREA = 16384 * 16384;
    return Math.min(dpr, MAX_DIM / cssW, MAX_DIM / cssH, Math.sqrt(MAX_AREA / (cssW * cssH)));
  }
  /** Garante buffer+pintura das páginas visíveis (e vizinhas); libera longe. */
  ensureVisiblePainted() {
    if (this.canvases.length === 0) return;
    const viewH = this.clientHeight || 900;
    const viewTop = this.scrollTop - viewH;
    const viewBottom = this.scrollTop + viewH * 2;
    const need = /* @__PURE__ */ new Set();
    this.canvases.forEach((c, i) => {
      if (c.style.display === "none") return;
      const top = c.offsetTop;
      const bottom = top + c.offsetHeight;
      if (bottom >= viewTop && top <= viewBottom) need.add(i);
    });
    let dirty = false;
    for (const i of need) {
      if (!this.allocatedPages.has(i)) {
        const c = this.canvases[i];
        const bs = this.bufferScaleFor(c);
        c.width = Math.round(parseFloat(c.style.width) * bs);
        c.height = Math.round(parseFloat(c.style.height) * bs);
        this.allocatedPages.add(i);
        dirty = true;
      }
    }
    for (const i of [...this.allocatedPages]) {
      if (!need.has(i)) {
        const c = this.canvases[i];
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
  paint(filter) {
    return this.exq("paint", arguments);
  }
  /**
   * The PDF of the document as it is now: saved (with the edits; without edits, the original bytes), laid out and painted by
   * the engine, with the fonts the editor resolved (the font file; without an embedding licence, the metric-compatible
   * substitute) and those embedded in the document. Gate W5: written in a Web Worker (`chunks/uo-pdf-worker.js`; without one,
   * on the main thread page by page); `o.signal` aborts it (the promise rejects with `signal.reason`), `o.monitor` receives
   * `progress` events (`PdfExportOptions`).
   */
  exportPdf(o) {
    return this.ex("exportPdf", arguments);
  }
  /**
   * Gate W5: downloads `exportPdf(o)` as `<title>.pdf` (`o` = `{ signal, monitor }`, `PdfExportOptions`); `uw-download-pdf`
   * (cancelable: `detail` = `{ pdf, filename }`) lets the host take the file instead.
   */
  async downloadPdf(o = {}) {
    const pdf = await this.exportPdf(o);
    const filename = `${(this.title || "document").replace(/[\\/:*?"<>|]+/g, "_")}.pdf`;
    if (!this.dispatchEvent(new CustomEvent("uw-download-pdf", { cancelable: true, detail: { pdf, filename } }))) return;
    const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  /** Families whose resolver answer is already registered in the shell's registry. */
  appliedFonts = /* @__PURE__ */ new Set();
  /**
   * Registers in the shell's registry the family the resolver answers (synchronous when it already has the answer, else asked
   * and applied when it arrives): the faces `canvasFont`/`markerPreview` draw with. Reached BY NAME by the engine's list
   * previews (rust-completion-lists.ts `shellFonts`: the families the engine asked for). The fonts the element installed
   * itself are never replaced.
   */
  applyResolvedFont(family) {
    if (!this.fonts || this.loadedFamilyNames.has(family) || this.appliedFonts.has(family)) return false;
    const r = this.fontResolver.getWithFile(family);
    if (!r) {
      void this.fontResolver.resolveWithFile([family]);
      return false;
    }
    this.appliedFonts.add(family);
    if (r.source === "default") return false;
    let registered = false;
    for (const v of ["regular", "bold", "italic", "boldItalic"]) {
      const bytes = r.faces[v];
      if (!bytes) continue;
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
  faceOf(family, bold, italic) {
    const fonts = this.fonts;
    if (!fonts) return null;
    if (fonts.version !== this.faceCacheVersion) {
      this.faceCache = /* @__PURE__ */ new Map();
      this.faceCacheVersion = fonts.version;
    }
    const key = `${family}|${bold ? 1 : 0}${italic ? 1 : 0}`;
    const hit = this.faceCache.get(key);
    if (hit !== void 0) return hit;
    const want = bold && italic ? "boldItalic" : bold ? "bold" : italic ? "italic" : "regular";
    let out = null;
    const set = fonts.get(family);
    if (set) {
      for (const v of [want, bold ? "bold" : "regular", italic ? "italic" : "regular", "regular"]) {
        let font = set[v];
        if (!font) continue;
        let file = this.fontFiles.get(font);
        if (!file) {
          const sub = METRIC_SUBSTITUTES[family.toLowerCase()];
          const ss = sub ? fonts.get(sub) : void 0;
          const f2 = ss?.[v] ?? ss?.regular;
          const file2 = f2 ? this.fontFiles.get(f2) : void 0;
          if (!f2 || !file2) continue;
          font = f2;
          file = file2;
        }
        const vb = v === "bold" || v === "boldItalic", vi = v === "italic" || v === "boldItalic";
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
  exportXps() {
    return this.ex("exportXps", arguments);
  }
  /** Garante que todas as imagens estejam decodificadas (createImageBitmap é async)
   *  — antes de imprimir/exportar páginas que nunca foram pintadas. */
  ensureImagesDecoded() {
    return this.exq("ensureImagesDecoded", arguments);
  }
};
function installPolicyGuards(proto) {
  const target = proto;
  for (const [name, guard] of Object.entries(POLICY_GUARDS)) {
    const orig = target[name];
    if (typeof orig !== "function") continue;
    const fn = orig;
    const isAsync = fn.constructor?.name === "AsyncFunction";
    target[name] = function guarded(...args) {
      const rp = this.resolvedFormattingPolicy();
      if (rp && !guard(rp, args, this)) return isAsync ? Promise.resolve(void 0) : void 0;
      return fn.apply(this, args);
    };
  }
}
installPolicyGuards(UniversalWriteElement.prototype);
if (!customElements.get("universal-write")) customElements.define("universal-write", UniversalWriteElement);
var SYMBOL_UNICODE = {
  "symbol:b7": "\u2022",
  "symbol:a8": "\u2666",
  "symbol:a7": "\u2663",
  "symbol:a9": "\u2665",
  "symbol:aa": "\u2660",
  "symbol:de": "\u21D2",
  "symbol:ae": "\u2192",
  "symbol:e0": "\u25CA",
  "symbol:2d": "\u2212",
  "symbol:b0": "\xB0",
  "symbol:d7": "\u22C5",
  "symbol:b4": "\xD7",
  "wingdings:a7": "\u25AA",
  "wingdings:76": "\u2756",
  "wingdings:d8": "\u27A2",
  "wingdings:fc": "\u2713",
  "wingdings:6e": "\u25A0",
  "wingdings:71": "\u2751",
  "wingdings:6c": "\u25CF",
  "wingdings:77": "\u2B25",
  "wingdings:a8": "\u25FB",
  "wingdings:46": "\u261E",
  "wingdings:4a": "\u263A",
  "wingdings:e8": "\u2794",
  "wingdings:f0": "\u21E8",
  "wingdings:9f": "\u2022",
  "wingdings:a1": "\u25CB",
  "wingdings:fb": "\u2717",
  "wingdings:fe": "\u2611",
  "wingdings:6f": "\u25A1",
  "wingdings:75": "\u25C6",
  "wingdings:aa": "\u2726"
};

// src/mention-plugin.ts
var LABELS = {
  en: { menu: "Mention suggestions", choose: "Choose a person", empty: "No mentions found" },
  pt: { menu: "Sugest\xF5es de men\xE7\xE3o", choose: "Escolha uma pessoa", empty: "Nenhuma men\xE7\xE3o encontrada" },
  es: { menu: "Sugerencias de menci\xF3n", choose: "Elige una persona", empty: "No se encontraron menciones" }
};
function createMentionPlugin(options = {}) {
  const prefix = options.prefix ?? "@";
  return {
    id: "universalwrite.mention",
    inlineRenderers: [{
      type: "mention",
      toText: (data) => `${prefix}${data.label}`,
      measure: ({ fallbackText, measureText }) => ({
        widthTwips: measureText(fallbackText) + 180
      }),
      draw: (context) => drawMention(context, options)
    }],
    setup: options.source ? ({ editor }) => setupMentionAutocomplete(editor, options, prefix) : void 0
  };
}
function setupMentionAutocomplete(editor, options, prefix) {
  const source = options.source;
  const maxSuggestions = Math.max(1, options.maxSuggestions ?? 8);
  const popup = document.createElement("div");
  popup.hidden = true;
  popup.className = "wordnext-mention-menu";
  popup.setAttribute("role", "listbox");
  const labels = () => pickLabels(editor instanceof Element ? editor : null, LABELS);
  popup.setAttribute("aria-label", labels().menu);
  Object.assign(popup.style, {
    position: "fixed",
    zIndex: "2147483647",
    width: "280px",
    maxHeight: "260px",
    overflowY: "auto",
    padding: "6px",
    border: "1px solid rgba(127,127,127,.35)",
    borderRadius: "10px",
    background: "#fff",
    color: "#202124",
    boxShadow: "0 12px 32px rgba(0,0,0,.28)",
    font: "14px/1.35 system-ui, sans-serif"
  });
  document.body.append(popup);
  let active = false;
  let query = "";
  let items = [];
  let selected = 0;
  let request = 0;
  const position = () => {
    const rect = editor.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 304, rect.left + 48));
    const top = Math.max(12, Math.min(window.innerHeight - 284, rect.top + 88));
    popup.style.left = `${Math.round(left)}px`;
    popup.style.top = `${Math.round(top)}px`;
  };
  const choose = (item) => {
    close();
    editor.insertCustomInline("mention", item);
    editor.focusEditor();
  };
  const render = () => {
    popup.replaceChildren();
    popup.hidden = !active;
    if (!active) return;
    const L = labels();
    popup.setAttribute("aria-label", L.menu);
    const heading = document.createElement("div");
    heading.textContent = query ? `${prefix}${query}` : L.choose;
    Object.assign(heading.style, {
      padding: "6px 10px 8px",
      color: "#5f6368",
      fontSize: "12px",
      fontWeight: "600"
    });
    popup.append(heading);
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.textContent = options.emptyLabel ?? L.empty;
      Object.assign(empty.style, { padding: "10px", color: "#6b7280" });
      popup.append(empty);
      return;
    }
    items.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.id = `wordnext-mention-option-${index}`;
      button.dataset.index = String(index);
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(index === selected));
      button.textContent = `${prefix}${item.label}`;
      Object.assign(button.style, {
        display: "block",
        width: "100%",
        padding: "9px 10px",
        border: "0",
        borderRadius: "7px",
        background: index === selected ? "#e8f0fe" : "transparent",
        color: index === selected ? "#174ea6" : "#202124",
        textAlign: "left",
        cursor: "pointer",
        font: "inherit"
      });
      button.addEventListener("mouseenter", () => {
        selected = index;
        render();
      });
      button.addEventListener("click", () => choose(item));
      popup.append(button);
    });
    popup.setAttribute("aria-activedescendant", `wordnext-mention-option-${selected}`);
  };
  const refresh = async () => {
    const current = ++request;
    let result;
    try {
      result = await source(query);
    } catch {
      result = [];
    }
    if (!active || current !== request) return;
    items = result.slice(0, maxSuggestions);
    selected = Math.min(selected, Math.max(0, items.length - 1));
    render();
  };
  function open() {
    active = true;
    query = "";
    items = [];
    selected = 0;
    position();
    render();
    void refresh();
  }
  function close() {
    active = false;
    query = "";
    items = [];
    request++;
    popup.hidden = true;
    popup.replaceChildren();
    popup.removeAttribute("aria-activedescendant");
  }
  const onBeforeInput = (raw) => {
    const event = raw;
    const text = event.detail?.text ?? "";
    if (!active) {
      if (text === prefix) {
        event.preventDefault();
        open();
      }
      return;
    }
    event.preventDefault();
    if (!text || /[\r\n\t ]/.test(text)) {
      close();
      return;
    }
    query += text;
    selected = 0;
    void refresh();
  };
  const onKeyDown = (event) => {
    if (!active) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (items.length) {
        selected = (selected + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        render();
      }
      return;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      event.stopImmediatePropagation();
      const item = items[selected];
      if (item) choose(item);
      else close();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
      return;
    }
    if (event.key === "Backspace") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!query) close();
      else {
        query = query.slice(0, -1);
        selected = 0;
        void refresh();
      }
    }
  };
  const onPointerDown = (event) => {
    if (active && event.target !== editor && !popup.contains(event.target)) close();
  };
  const onLayout = () => {
    if (active) position();
  };
  editor.addEventListener("uw-before-input", onBeforeInput);
  editor.addEventListener("keydown", onKeyDown, true);
  popup.addEventListener("mousedown", (event) => event.preventDefault());
  window.addEventListener("mousedown", onPointerDown);
  window.addEventListener("resize", onLayout);
  editor.addEventListener("scroll", onLayout);
  return () => {
    editor.removeEventListener("uw-before-input", onBeforeInput);
    editor.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("mousedown", onPointerDown);
    window.removeEventListener("resize", onLayout);
    editor.removeEventListener("scroll", onLayout);
    popup.remove();
  };
}
function drawMention(context, options) {
  const { ctx, xTwips, yTwips, baselineTwips, widthTwips, heightTwips, scale } = context;
  const x = xTwips * scale;
  const y = (yTwips + 16) * scale;
  const width = widthTwips * scale;
  const height = Math.max(1, heightTwips - 32) * scale;
  const radius = Math.min(80 * scale, height / 2);
  ctx.save();
  ctx.fillStyle = options.background ?? (context.dark ? "#394b63" : "#dce8ff");
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.fill();
  ctx.fillStyle = options.color ?? (context.dark ? "#d8e6ff" : "#174ea6");
  ctx.fillText(context.fallbackText, x + 90 * scale, baselineTwips * scale);
  ctx.restore();
}

// src/index.ts
async function openDocument(el, bytes, name, opts = {}) {
  const { appFor } = await import("./chunks/chrome-app-OKS5CR5W.js");
  return appFor(el).openBytes(bytes, name, null, opts);
}

// ../../../shared/spell/src/builtin.ts
function registerBuiltinSources() {
  registerSpellcheck(() => import("./chunks/wasm-HQG3SV6L.js"));
  registerDictionary("pt-BR", () => import("./chunks/pt-BR-MDO4FTZM.js"));
  registerDictionary("en-US", () => import("./chunks/en-US-HMQJ5NHZ.js"));
  registerDictionary("es", () => import("./chunks/es-Y7OO2X46.js"));
}

// demo/main.ts
var bridge = window.wordnext;
FontResolver.shared().configure({
  baseUrl: "./fonts",
  host: bridge?.listFonts && bridge.resolveFonts ? { list: bridge.listFonts, resolve: bridge.resolveFonts } : null
});
registerBuiltinSources();
var wn = document.getElementById("wn");
wn.use(createMentionPlugin());
wn.sheetLoader = () => import(new URL("./sheet-bundle.js", import.meta.url).href);
if (bridge) {
  const host = {
    openFile: () => bridge.openDocx(),
    // salvar/exportar/imprimir nativos: o shell grava direto no caminho já
    // conhecido, pergunta só no Salvar como, e imprime pelo diálogo do sistema
    saveFile: bridge.saveFile ? (data, o) => bridge.saveFile({ suggestedName: o.name, bytes: data, ...o.path ? { path: o.path } : {} }) : void 0,
    exportFile: bridge.exportFile ? async (kind, name, data) => {
      const enc = new TextEncoder();
      const r = await bridge.exportFile({
        suggestedName: name.replace(/\.[^.]+$/, ""),
        formats: [kind],
        bytes: async () => {
          const d = await data();
          return typeof d === "string" ? enc.encode(d) : d;
        }
      });
      return r?.name ?? null;
    } : void 0,
    print: bridge.print ? async (o) => {
      await bridge.print(o);
    } : void 0,
    openFileForCompare: bridge.openDocxForCompare ? (t) => bridge.openDocxForCompare(t) : void 0,
    setTitleTheme: bridge.setTitleTheme ? (d) => bridge.setTitleTheme(d) : void 0,
    setDirty: bridge.setDirty ? (d, n) => bridge.setDirty(d, n) : void 0,
    onSaveBeforeClose: bridge.onSaveBeforeClose ? (cb) => bridge.onSaveBeforeClose(cb) : void 0,
    closeWindow: bridge.closeWindow ? () => bridge.closeWindow() : void 0,
    // hyperlinks the component does not open itself: Word's hyperlink security notice in the main process
    openLink: bridge.openLink ? (u) => bridge.openLink(u) : void 0,
    setTitle: (t) => {
      document.title = `${t} \u2014 Write`;
    },
    userName: bridge.userName ? () => bridge.userName() : void 0,
    userDictionary: bridge.loadUserWords && bridge.saveUserWords ? { load: () => bridge.loadUserWords(), save: (words) => bridge.saveUserWords(words) } : void 0,
    // janela sem moldura (titleBarOverlay): a linha de título reserva os controles
    windowControlsOverlay: true
  };
  wn.host = host;
} else {
  wn.host = { setTitle: (t) => {
    document.title = `${t} \u2014 Write`;
  } };
}
wn.addEventListener("uw-ready", async () => {
  let fromOs = false;
  if (bridge?.onOpenFile) {
    bridge.onOpenFile(async (doc) => {
      fromOs = true;
      return openDocument(wn, new Uint8Array(doc.bytes), doc.name, { motw: doc.motw, path: doc.path });
    });
    await new Promise((r) => setTimeout(r, 150));
    if (fromOs) return;
  }
  try {
    const resp = await fetch("/samples/Catalogo-Recursos-Word.docx");
    if (resp.ok) {
      await openDocument(wn, new Uint8Array(await resp.arrayBuffer()), "Catalogo-Recursos-Word.docx", {
        motw: true,
        trustKey: "url:/samples/Catalogo-Recursos-Word.docx"
      });
      return;
    }
  } catch {
  }
  wn.focusEditor();
}, { once: true });
