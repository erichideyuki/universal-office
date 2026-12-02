import {
  currentSlidesModule,
  hitLinkArea,
  loadSlidesModule,
  paintTransition,
  slidesHandles
} from "./chunk-GFUPCMQY.js";
import "./chunk-WATTS2EI.js";

// ../viewer/src/rust-engine.ts
var WASM_FILE = "uo-slides.wasm";
var PPT_FILE = "uo-slides-ppt.wasm";
function withDefaults(s) {
  return { ...s, wasm: s?.wasm ?? new URL(WASM_FILE, import.meta.url), ppt: s?.ppt ?? new URL(PPT_FILE, import.meta.url) };
}
async function preloadSlidesEngine(source) {
  await loadSlidesModule(withDefaults(source));
}
function slidesEngineReady() {
  return currentSlidesModule(withDefaults(void 0)) !== null;
}
var FONT_SETTLE_MS = 1e3;
var now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
var measureCtx = null;
function scratchContext() {
  if (measureCtx) return measureCtx;
  const c = typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(1, 1);
  c.width = 1;
  c.height = 1;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  measureCtx = ctx;
  return measureCtx;
}
var RustSlides = class {
  doc = null;
  hostApi;
  disposed = false;
  paintHost;
  /** o contexto da pintura em curso: mede-se nele quando não há contexto de medir (`scratchContext` null) */
  paintCtx = null;
  constructor(host) {
    this.hostApi = host;
    const self = this;
    this.paintHost = {
      fontStack: (f, b, i) => host.fontStack(f, b, i),
      image: (part) => host.image(part),
      get measureCtx() {
        const m = scratchContext() ?? self.paintCtx;
        if (!m) throw new Error("uo-slides: no 2d context to measure text");
        return m;
      },
      prepared: () => host.prepared?.(),
      // the engine saw a font of the layout measure differently on the painted context (Safari applied a face late): a fresh
      // measuring context, as `fontsChanged` below
      fontsChanged: () => {
        measureCtx = null;
      }
    };
  }
  source() {
    return withDefaults(this.hostApi.source());
  }
  /**
   * Abre um `.pptx` agora, com o módulo já instanciado: o documento, ou null quando o módulo ainda não carregou ou o arquivo é um
   * `.ppt` (o conversor é assíncrono). Lança `SlidesError` para um arquivo inválido; o deck anterior fica.
   */
  openSync(bytes) {
    const mod = currentSlidesModule(this.source());
    if (!mod || bytes.length > 3 && bytes[0] === 208 && bytes[1] === 207 && bytes[2] === 17 && bytes[3] === 224) return null;
    const doc = mod.openSync(bytes);
    this.doc?.free();
    this.doc = doc;
    this.prepareSpecials();
    return doc;
  }
  /** Abre o deck (`.pptx`; um `.ppt` passa antes pelo conversor, módulo à parte). Lança `SlidesError`; o deck anterior fica. */
  async open(bytes) {
    const mod = await loadSlidesModule(this.source());
    const doc = await mod.open(bytes);
    if (this.disposed) {
      doc.free();
      throw new Error("uo-slides: the viewer was disconnected");
    }
    this.doc?.free();
    this.doc = doc;
    this.prepareSpecials();
    return doc;
  }
  /** Toma um documento já aberto (o editor abre o deck no módulo e o compartilha); o anterior é liberado. */
  adopt(doc) {
    if (this.doc === doc) return;
    this.doc?.free();
    this.doc = doc;
    this.prepareSpecials();
  }
  /**
   * As the TS viewer's `warmImage` at open (`prepareSpecialImage` of every EMF+ picture with a compressed PNG/JPEG): their
   * decode starts now, for every slide, so a paint finds them ready instead of waiting (`PENDING`) for them.
   */
  prepareSpecials() {
    const doc = this.doc;
    if (!doc || doc.freed) return;
    const seen = /* @__PURE__ */ new Set();
    try {
      for (let i = 0; i < doc.count; i++) {
        for (const im of doc.assets(i).images) if (im.special && !seen.has(im.part)) {
          seen.add(im.part);
          doc.prepareSpecial(im.part, this.paintHost);
        }
      }
    } catch {
    }
  }
  get document() {
    return this.doc;
  }
  get count() {
    return this.doc?.count ?? 0;
  }
  /** Uma fonte carregou (ou a pilha de uma família mudou): as medidas são pedidas de novo. */
  fontsChanged() {
    measureCtx = null;
    this.doc?.fontsChanged();
    this.fontSettleUntil = now() + FONT_SETTLE_MS;
  }
  /**
   * Até quando as medidas são pedidas de novo a CADA pintura (como o TS, que mede ao pintar). Uma face posta no `document.fonts`
   * pode chegar ao texto do canvas só depois (o Safari a aplica numa atualização de renderização posterior, sem evento): medidas
   * guardadas nesse intervalo seriam as da substituta, e o texto sairia disposto com as larguras dela e desenhado com a certa.
   */
  fontSettleUntil = 0;
  settleFonts() {
    if (this.fontSettleUntil && now() < this.fontSettleUntil) this.doc?.fontsChanged();
  }
  /** A imagem de `part` terminou de decodificar: o layout que a viu 0 x 0 aprende o tamanho. */
  imageReady(part, img) {
    this.doc?.imageReady(part, img);
  }
  notes(i) {
    return this.doc?.notes(i) ?? "";
  }
  /**
   * Pinta o slide `i` (índice do viewer); `status` 0 = pintou, 11 = o módulo parou (um trap), 13 = uma imagem ainda decodifica.
   * `linkAreas`: recebe as áreas clicáveis do que foi pintado (links de texto e as caixas que os cobrem).
   */
  paint(ctx, i, scale, ox, oy, suppress, linkAreas) {
    if (!this.doc || this.doc.freed) return { status: 11, charts: 0, rounds: 0 };
    this.settleFonts();
    this.paintCtx = ctx;
    try {
      return this.doc.paint(ctx, i, scale, ox, oy, this.paintHost, {
        ...suppress !== void 0 ? { suppressText: suppress } : {},
        ...linkAreas ? { linkAreas } : {}
      });
    } finally {
      this.paintCtx = null;
    }
  }
  /** A apresentação do motor (a máquina de estados do F5); null sem deck aberto. */
  newShow(o) {
    if (!this.doc || this.doc.freed) return null;
    const b = (v) => v ? 1 : 0;
    return this.doc.newShow({ from: o.from, now: o.now, useTimings: b(o.useTimings), loop: b(o.loop), animations: b(o.animations), range: o.range });
  }
  /** A linha do tempo da reprodução (`play()`); null sem deck aberto. */
  newTimeline(o) {
    if (!this.doc || this.doc.freed) return null;
    return this.doc.newTimeline({
      useTimings: o.useTimings === void 0 ? -1 : o.useTimings ? 1 : 0,
      defaultSlideMs: o.defaultSlideMs ?? NaN,
      tickMs: o.tickMs ?? NaN,
      transitionFps: o.transitionFps ?? NaN
    });
  }
  /** Pinta um quadro do palco (`which` 0 = slide em cena, 1 = origem da transição); `status` 0 = pintou, 11 = o módulo parou. */
  paintStage(ctx, src, at, which, scale, ox, oy, o) {
    if (!this.doc || this.doc.freed) return { status: 11, charts: 0, rounds: 0 };
    if (which === 0) this.settleFonts();
    this.paintCtx = ctx;
    try {
      return this.doc.paintStage(ctx, src, at, which, scale, ox, oy, this.paintHost, o);
    } finally {
      this.paintCtx = null;
    }
  }
  /** Handles vivos do módulo (testes de memória: 0 depois de fechar tudo). */
  static handles() {
    return slidesHandles();
  }
  dispose() {
    this.disposed = true;
    this.doc?.free();
    this.doc = null;
  }
};
export {
  RustSlides,
  hitLinkArea,
  paintTransition,
  preloadSlidesEngine,
  slidesEngineReady
};
