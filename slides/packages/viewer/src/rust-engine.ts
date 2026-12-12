import {
  loadSlidesModule, currentSlidesModule, slidesHandles, paintTransition, hitLinkArea,
  type LoadSlidesOptions, type PaintImage, type SlidePaintResult, type SlidesDocument, type SlidesPaintHost,
  type SlidesShowHandle, type SlidesTimelineHandle, type StagePaintOptions, type SlideLinkArea,
} from '@universal-office/slides-engine';

/** The slide-show transition painter (engine-side shell code, core/crates/uo-wasm/js/slides-transition.ts). */
export { paintTransition };
/** The clickable area on top at a canvas point (0.9.4 `hitLinkArea`). */
export { hitLinkArea };
export type { SlideLinkArea };

/**
 * The engine side of <universal-slides-viewer> (record core/docs/modules/uo-bindings.md "Slides Rust-only (as built)"), loaded ONLY
 * through a dynamic `import()`: the element's main entry imports no engine code; it loads this module (and the .wasm) when it
 * connects.
 *
 * One `RustSlides` per element: the deck open in the module (uo-slides.wasm). Layout and the slide's display list are the engine's;
 * text measurement (`measureText`), picture decoding, fonts and the canvas stay in the browser. Animations, presentation and
 * playback: the stage slide's list has slots, the engine evaluates the animation hooks every frame (`paintStage`) and the painter
 * applies the values. The read model of the document (`outline`, `links`, `assets`, `mediaStates`, `fonts`, `typefaces`,
 * `showSettings`) answers every question of the element, and the engine's state machines give the events.
 */

/** O .wasm do motor e o conversor de .ppt (carregado só ao abrir um .ppt): ao lado deste módulo no pacote publicado. */
const WASM_FILE = 'uo-slides.wasm';
const PPT_FILE = 'uo-slides-ppt.wasm';

/** O que o elemento passa à sessão. */
export interface RustSlidesHost {
  /** a pilha CSS de fontes de uma família (a do viewer: embutida no deck, ou a do resolvedor) */
  fontStack(family: string, bold: boolean, italic: boolean): string;
  /** a imagem decodificada de uma parte do pacote, ou null se ainda decodifica */
  image(part: string): PaintImage | null;
  /** o .wasm configurado (`configureEngine`); sem ele, o do pacote */
  source(): LoadSlidesOptions | undefined;
  /** uma imagem que o layout esperava (bitmap comprimido de EMF+, a fase de preparo) terminou de decodificar: repintar */
  prepared?(): void;
  /** the families after a run's own face (`FontResolver.scriptFallbacks('powerpoint', …)`): the script fallback on screen */
  fallbackFamilies?(latin: string, slotFaces: readonly string[]): readonly string[];
}

/** O .wasm de uma fonte configurada (ou o do pacote, ao lado deste módulo). */
function withDefaults(s: LoadSlidesOptions | undefined): LoadSlidesOptions {
  return { ...s, wasm: s?.wasm ?? new URL(WASM_FILE, import.meta.url), ppt: s?.ppt ?? new URL(PPT_FILE, import.meta.url) };
}

/** Instancia o módulo antes de haver um deck (o viewer chama ao conectar): a abertura fica síncrona. */
export async function preloadSlidesEngine(source: LoadSlidesOptions | undefined): Promise<void> {
  await loadSlidesModule(withDefaults(source));
}

/** O módulo já está instanciado (`openSync` abre sem esperar). */
export function slidesEngineReady(): boolean { return currentSlidesModule(withDefaults(undefined)) !== null; }

/** Janela depois de uma troca de fontes em que o motor Rust mede a cada pintura (ver `RustSlides.fontSettleUntil`). */
const FONT_SETTLE_MS = 1000;
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
/**
 * O contexto de medir, ou null quando o navegador não dá um agora (o orçamento de memória de canvas do iOS 15 esgotado:
 * `getContext` devolve null): então mede no contexto que pinta, como o motor TS sempre faz (ver `RustSlides.paintCtx`).
 */
function scratchContext(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  // a DOM canvas, as the TS engine measures on the canvases it paints (the page's font set, applied as on those); OffscreenCanvas only
  // where there is no document. 1 x 1: measuring needs no pixels (the canvas memory budget of iOS counts them)
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
  c.width = 1; c.height = 1;
  const ctx = c.getContext('2d');
  if (!ctx) return null; // not cached: a later paint asks again
  measureCtx = ctx as CanvasRenderingContext2D;
  return measureCtx;
}

export class RustSlides {
  private doc: SlidesDocument | null = null;
  private readonly hostApi: RustSlidesHost;
  private disposed = false;
  private readonly paintHost: SlidesPaintHost;

  /** o contexto da pintura em curso: mede-se nele quando não há contexto de medir (`scratchContext` null) */
  private paintCtx: CanvasRenderingContext2D | null = null;

  constructor(host: RustSlidesHost) {
    this.hostApi = host;
    const self = this;
    this.paintHost = {
      fontStack: (f, b, i) => host.fontStack(f, b, i),
      image: (part) => host.image(part),
      get measureCtx() {
        const m = scratchContext() ?? self.paintCtx;
        if (!m) throw new Error('uo-slides: no 2d context to measure text');
        return m;
      },
      prepared: () => host.prepared?.(),
      ...(host.fallbackFamilies ? { fallbackFamilies: (l: string, sl: readonly string[]) => host.fallbackFamilies!(l, sl) } : {}),
      // the engine saw a font of the layout measure differently on the painted context (Safari applied a face late): a fresh
      // measuring context, as `fontsChanged` below
      fontsChanged: () => { measureCtx = null; },
    };
  }

  private source(): LoadSlidesOptions { return withDefaults(this.hostApi.source()); }

  /**
   * Abre um `.pptx` agora, com o módulo já instanciado: o documento, ou null quando o módulo ainda não carregou ou o arquivo é um
   * `.ppt` (o conversor é assíncrono). Lança `SlidesError` para um arquivo inválido; o deck anterior fica.
   */
  openSync(bytes: Uint8Array): SlidesDocument | null {
    const mod = currentSlidesModule(this.source());
    if (!mod || (bytes.length > 3 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0)) return null;
    const doc = mod.openSync(bytes);
    this.doc?.free();
    this.doc = doc;
    this.prepareSpecials();
    return doc;
  }

  /** Abre o deck (`.pptx`; um `.ppt` passa antes pelo conversor, módulo à parte). Lança `SlidesError`; o deck anterior fica. */
  async open(bytes: Uint8Array): Promise<SlidesDocument> {
    const mod = await loadSlidesModule(this.source());
    const doc = await mod.open(bytes);
    if (this.disposed) { doc.free(); throw new Error('uo-slides: the viewer was disconnected'); }
    this.doc?.free();
    this.doc = doc;
    this.prepareSpecials();
    return doc;
  }

  /** Toma um documento já aberto (o editor abre o deck no módulo e o compartilha); o anterior é liberado. */
  adopt(doc: SlidesDocument): void {
    if (this.doc === doc) return;
    this.doc?.free();
    this.doc = doc;
    this.prepareSpecials();
  }

  /**
   * As the TS viewer's `warmImage` at open (`prepareSpecialImage` of every EMF+ picture with a compressed PNG/JPEG): their
   * decode starts now, for every slide, so a paint finds them ready instead of waiting (`PENDING`) for them.
   */
  private prepareSpecials(): void {
    const doc = this.doc;
    if (!doc || doc.freed) return;
    const seen = new Set<string>();
    try {
      for (let i = 0; i < doc.count; i++) {
        for (const im of doc.assets(i).images) if (im.special && !seen.has(im.part)) { seen.add(im.part); doc.prepareSpecial(im.part, this.paintHost); }
      }
    } catch { /* a slide that cannot be read: its paint reports it */ }
  }

  get document(): SlidesDocument | null { return this.doc; }
  get count(): number { return this.doc?.count ?? 0; }

  /** Uma fonte carregou (ou a pilha de uma família mudou): as medidas são pedidas de novo. */
  fontsChanged(): void {
    // a fresh measuring context: one that measured a font string before the face arrived must not answer from its cached face
    measureCtx = null;
    this.doc?.fontsChanged();
    this.fontSettleUntil = now() + FONT_SETTLE_MS;
  }

  /**
   * Até quando as medidas são pedidas de novo a CADA pintura (como o TS, que mede ao pintar). Uma face posta no `document.fonts`
   * pode chegar ao texto do canvas só depois (o Safari a aplica numa atualização de renderização posterior, sem evento): medidas
   * guardadas nesse intervalo seriam as da substituta, e o texto sairia disposto com as larguras dela e desenhado com a certa.
   */
  private fontSettleUntil = 0;
  private settleFonts(): void {
    if (this.fontSettleUntil && now() < this.fontSettleUntil) this.doc?.fontsChanged();
  }

  /** A imagem de `part` terminou de decodificar: o layout que a viu 0 x 0 aprende o tamanho. */
  imageReady(part: string, img: PaintImage): void { this.doc?.imageReady(part, img); }

  notes(i: number): string { return this.doc?.notes(i) ?? ''; }

  /**
   * Pinta o slide `i` (índice do viewer); `status` 0 = pintou, 11 = o módulo parou (um trap), 13 = uma imagem ainda decodifica.
   * `linkAreas`: recebe as áreas clicáveis do que foi pintado (links de texto e as caixas que os cobrem).
   */
  paint(ctx: CanvasRenderingContext2D, i: number, scale: number, ox: number, oy: number, suppress?: number, linkAreas?: SlideLinkArea[]): SlidePaintResult {
    if (!this.doc || this.doc.freed) return { status: 11, charts: 0, rounds: 0 };
    // gráficos: a lista do Rust os pinta (uo-charts, C-6): nada fica de fora por causa deles;
    // `suppress` = a forma cujo texto a edição inline cobre (fica fora da lista)
    this.settleFonts();
    this.paintCtx = ctx;
    try {
      return this.doc.paint(ctx, i, scale, ox, oy, this.paintHost, {
        ...(suppress !== undefined ? { suppressText: suppress } : {}), ...(linkAreas ? { linkAreas } : {}),
      });
    } finally { this.paintCtx = null; }
  }

  /** A apresentação do motor (a máquina de estados do F5); null sem deck aberto. */
  newShow(o: { from: number; now: number; useTimings: boolean; loop: boolean; animations: boolean; range: [number, number] | null }): SlidesShowHandle | null {
    if (!this.doc || this.doc.freed) return null;
    const b = (v: boolean): number => (v ? 1 : 0);
    return this.doc.newShow({ from: o.from, now: o.now, useTimings: b(o.useTimings), loop: b(o.loop), animations: b(o.animations), range: o.range });
  }

  /** A linha do tempo da reprodução (`play()`); null sem deck aberto. */
  newTimeline(o: { useTimings?: boolean; defaultSlideMs?: number; tickMs?: number; transitionFps?: number }): SlidesTimelineHandle | null {
    if (!this.doc || this.doc.freed) return null;
    return this.doc.newTimeline({
      useTimings: o.useTimings === undefined ? -1 : o.useTimings ? 1 : 0,
      defaultSlideMs: o.defaultSlideMs ?? NaN, tickMs: o.tickMs ?? NaN, transitionFps: o.transitionFps ?? NaN,
    });
  }

  /** Pinta um quadro do palco (`which` 0 = slide em cena, 1 = origem da transição); `status` 0 = pintou, 11 = o módulo parou. */
  paintStage(ctx: CanvasRenderingContext2D, src: SlidesShowHandle | SlidesTimelineHandle, at: number, which: 0 | 1, scale: number, ox: number, oy: number, o: StagePaintOptions): SlidePaintResult {
    if (!this.doc || this.doc.freed) return { status: 11, charts: 0, rounds: 0 };
    if (which === 0) this.settleFonts();
    this.paintCtx = ctx;
    try {
      return this.doc.paintStage(ctx, src, at, which, scale, ox, oy, this.paintHost, o);
    } finally { this.paintCtx = null; }
  }

  /** Handles vivos do módulo (testes de memória: 0 depois de fechar tudo). */
  static handles(): number { return slidesHandles(); }

  dispose(): void {
    this.disposed = true;
    this.doc?.free();
    this.doc = null;
  }
}
