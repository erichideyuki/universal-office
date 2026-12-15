import type { CustomInline, DocumentLink, InlineRenderer } from '../../editor/src/write-types.js';
import { CJK_SLICED, isFontFile, type FontResolver, type FontVariant } from '@universal-office/font-resolver';
import {
  WriteError, convertDoc, isCompoundFile, loadViewerModule,
  type DecodedLayout, type DocSource, type Face, type FontSource, type InlineBox, type LayoutOptions, type LoadWriteOptions, type PaintEnv,
  type PdfProgressOptions, type ViewerEnv, type ViewerModule,
} from '@universal-office/write-engine';
import { ADVANCES_FAMILIES, ASSET_FILES, advancesFile } from './font-assets.js';
import { decodeImage } from './image-decode.js';
import type { TextLine } from './text-layer.js';

/**
 * `engine="rust"` do <universal-document-viewer>: o lado do viewer da troca TS/Rust (registro em
 * core/docs/modules/uo-bindings.md "The TS/Rust switch of the viewer"). Carregado SÓ por `import()` dinâmico quando o
 * atributo pede o motor Rust — um viewer sem `engine="rust"` nunca baixa este módulo nem o .wasm.
 *
 * Um `RustSession` por elemento: o documento aberto e os layouts vivos. O ambiente do motor (fontes, padrões de hifenização) é
 * UM por página e base de fontes (`PageFonts`, como o `FontResolver.shared()` do motor TS): o 2º documento da página já acha as
 * fontes empurradas e diagrama numa passada só. As fontes continuam no resolvedor único de shared/fonts: o motor Rust PEDE (takeMissing), o
 * resolvedor responde (getWithFile) e o resultado é empurrado (pushFamily) — a mesma política do `ViewerFonts` do motor TS.
 */

/** O .wasm do motor: ao lado deste módulo (no pacote publicado, `chunks/uo-write.wasm`). */
const WASM_FILE = 'uo-write.wasm';
/** wave B (W1): o conversor de .doc, carregado só quando um .doc é aberto (`chunks/uo-doc.wasm`, ao lado deste módulo) */
const DOC_WASM_FILE = 'uo-doc.wasm';

/**
 * wave B (W1): .doc (Word 97-2003) → .docx pelo módulo `uo-doc.wasm` (o D4 do Rust), carregado só no 1º .doc da página; `src`
 * o módulo configurado, ou o do pacote. Os bytes que não são um Compound File voltam como estão. Lança `DocError`.
 */
export async function docxOf(bytes: Uint8Array, src?: DocSource): Promise<Uint8Array> {
  return isCompoundFile(bytes) ? convertDoc(bytes, src ?? new URL(DOC_WASM_FILE, import.meta.url)) : bytes;
}
const LANGS = ['pt-BR', 'en', 'es'];
/** Passadas de layout por carga: 1ª sem nada empurrado + as que as fontes pedidas refazem (o TS tem 4). */
const MAX_PASSES = 5;
/** wave 6 (C, D-C5): the refused pattern registration is said once per page */
let patternsWarned = false;
const VARIANTS: readonly FontVariant[] = ['regular', 'bold', 'italic', 'boldItalic'];

/** O que o elemento passa à sessão. */
export interface RustHost {
  /** a base dos arquivos de fonte (atributo `fonts` ou o pacote irmão) */
  fontsBase(): string | null;
  resolver: FontResolver;
  /** a fonte ou a imagem que faltava chegou: repintar */
  repaint(): void;
  /** o .wasm configurado (`configureEngine`); sem ele, o do pacote */
  source(): LoadWriteOptions | undefined;
  /**
   * wave 7 (F2): a raster the browser refuses (`createImageBitmap` rejects) is decoded by the engine (`imageRgba`, uo-image's
   * `decodeRaster`), as the TS EDITOR's `decodeImage` does with the TS `decodeRaster` (a truncated PNG paints and prints).
   * The editor sets it; the viewer does not (the TS viewer has no such fallback: the picture stays a placeholder).
   */
  rasterFallback?: boolean;
  /** wave B (W1): o `uo-doc.wasm` configurado (`configureEngine({ doc })`); sem ele, o do pacote */
  docSource?(): DocSource | undefined;
}

export interface RelayoutOptions { view: 'print' | 'web'; webWidthTw: number }

/**
 * O documento que o `RustSession` diagrama: o `ViewerDocument` do viewer, ou a sessão de edição do `<universal-write
 * engine="rust">` (registro "Milestone 2: the editor switch"), que reaproveita o laço de fontes, o ambiente da página e a
 * pintura daqui por `adoptDocument`.
 */
export interface EngineDocument {
  layout(env: ViewerEnv, opts?: LayoutOptions): DecodedLayout;
  hyphenationPatterns(env: ViewerEnv, langs?: string[]): string[];
  free(): void;
  /** wave B (W2): the document queries (`getLinks`, `getCustomInlines`, `goToBookmark` of the viewer) */
  links(): DocumentLink[];
  customInlines(type?: string): CustomInline[];
  bookmarkBlock(name: string): number | null;
  /** gate SEC2 round 2: the parts whose damaged text was read with U+FFFD (absent: none) */
  replacedTextParts?(): string[];
}

/** wave B (W2): a plugin inline's box of the Rust path: the TS `RunBox<CustomInline>` plus what the renderer reads of the page. */
export interface RustInlineBox { page: number; x: number; y: number; w: number; h: number; baseline: number; value: CustomInline; inline: InlineBox }

/** O que o motor pediu e não havia: a família e as variantes. */
type MissingFont = { family: string; variants: FontVariant[] };

/** Um arquivo opcional da base de fontes (os mesmos do motor TS), em bytes. */
interface AssetFile { family: string; variant: FontVariant; bytes: Uint8Array; advances: string | undefined }

/** Arquivos já baixados por base (200 aberturas não rebaixam as fontes). */
const assetFiles = new Map<string, Promise<AssetFile[]>>();

function fetchAssets(base: string): Promise<AssetFile[]> {
  let p = assetFiles.get(base);
  if (!p) {
    p = Promise.all(ASSET_FILES.map(async ([family, file, variant]): Promise<AssetFile | null> => {
      const resp = await fetch(`${base}/${file}`).catch(() => null);
      if (!resp?.ok) return null;
      try {
        const bytes = new Uint8Array(await resp.arrayBuffer());
        if (!isFontFile(bytes)) return null; // 200 com o HTML de fallback de uma SPA: ausente
        let advances: string | undefined;
        if (ADVANCES_FAMILIES.has(family)) try {
          const r = await fetch(`${base}/${advancesFile(family, variant)}`);
          if (r.ok) advances = await r.text();
        } catch { /* tabela opcional */ }
        return { family, variant, bytes, advances };
      } catch { return null; }
    })).then((all) => all.filter((x): x is AssetFile => x !== null));
    assetFiles.set(base, p);
  }
  return p;
}

/**
 * O ambiente do motor da página, por base de fontes: as fontes empurradas (e o que foi empurrado, para não repetir) e os
 * padrões de hifenização registrados valem para todos os elementos. Nunca é liberado por um viewer (`stats().pageEnvs`).
 */
interface PageFonts {
  env: ViewerEnv;
  /** família (minúsculas) → chave da resposta do resolvedor já empurrada, e o nome como o motor a pediu */
  pushed: Map<string, string>;
  pushedNames: Map<string, string>;
  /** hyphenation id -> the registration in flight or done (concurrent sessions await the same one) */
  patterns: Map<string, Promise<void>>;
  /** the Liberation assets push, in flight or done */
  assets: Promise<void> | null;
  /** the CJK slice table was given to the environment (`setCjkSlices`): the engine asks for the slices themselves */
  cjk: boolean;
}
const pageFonts = new Map<string, PageFonts>();

function pageFontsFor(mod: ViewerModule, base: string | null): PageFonts {
  const key = String(base);
  let p = pageFonts.get(key);
  if (!p || p.env.freed) {
    p = { env: mod.newEnv({ page: true }), pushed: new Map(), pushedNames: new Map(), patterns: new Map(), assets: null, cjk: false };
    pageFonts.set(key, p);
  }
  return p;
}

const sourceOf = (s: string): FontSource => (s === 'local-access' ? 'localAccess' : s as FontSource);

/** Uma FontFace por ARQUIVO (conteúdo), para a página inteira: vários elementos e documentos compartilham. */
interface FaceEntry { name: string; ready: boolean; loaded: Promise<void> }
const faceEntries = new Map<string, FaceEntry>();
let faceSeq = 0;

/** O texto de uma página para a camada de texto: o parágrafo de cada `ref` (null: sem texto). */
export interface TextParagraph { runs: { text: string }[]; level: number | undefined }
interface PageText { para: (ref: string) => TextParagraph | null }

export class RustSession {
  private mod: ViewerModule | null = null;
  private page: PageFonts | null = null;
  private doc: EngineDocument | null = null;
  /** gate W5: the .docx bytes of the open document (what the PDF worker opens); null for an adopted session */
  private docx: Uint8Array | null = null;
  private readonly layouts = new Set<DecodedLayout>();
  private disposed = false;
  private readonly envs = new WeakMap<DecodedLayout, PaintEnv>();
  private readonly texts = new WeakMap<DecodedLayout, Map<number, PageText>>();
  private readonly images = new WeakMap<DecodedLayout, Map<number, CanvasImageSource | 'loading' | null>>();
  /** wave 6 (L): the decoded images a layout took over from the one it replaced (`inherit`), with the entry they were decoded for */
  private readonly inherited = new WeakMap<DecodedLayout, Map<number, { image: CanvasImageSource; entry: DecodedLayout['tables']['images'][number] | undefined }>>();
  private readonly notified = new Set<string>();
  /**
   * wave 7c (V, fix round 1): how many times a paint met an image still decoding (`imageOf` answered null for `loading`).
   * The editor's page caches compare it around a base paint: a base painted without one of its pictures is not reused —
   * the layout it was painted for may be replaced before the decode ends (its `done` repaints nothing then), and the
   * successor's band check would keep the picture-less canvas (measured: an inline picture inserted in a blank document
   * and dragged at once painted blank on every live frame; the TS decodes before it paints).
   */
  pendingImages = 0;

  constructor(private readonly host: RustHost) {}

  get hasDocument(): boolean { return this.doc !== null; }

  /** o ambiente do motor da página (o mesmo de todos os elementos), null antes do 1º layout */
  get env(): ViewerEnv | null { return this.page?.env ?? null; }

  /** wave 7 (A2): the families the engine asked for and the resolver answered (pushed to the page's environment), as asked */
  pushedFamilies(): string[] { return [...(this.page?.pushedNames.values() ?? [])]; }

  /** O ambiente da página para a base de fontes de agora (a base é o atributo `fonts`, que pode mudar). */
  private ensurePage(): PageFonts | null {
    if (!this.mod || this.mod.dead) return null; // um trap parou a instância: a próxima abertura carrega outra
    return this.page = pageFontsFor(this.mod, this.host.fontsBase());
  }

  stats(): ReturnType<ViewerModule['stats']> | null { return this.mod?.stats() ?? null; }

  /** De onde vem o módulo: o configurado; só `js` = o build wasm2js; nada = o .wasm do pacote, ao lado deste código. */
  private moduleSource(): LoadWriteOptions {
    const src = this.host.source();
    if (!src || (src.wasm === undefined && src.js === undefined)) return { ...src, wasm: new URL(WASM_FILE, import.meta.url) };
    return src.wasm === undefined && src.engine === undefined ? { ...src, engine: 'js' } : src;
  }

  /**
   * Abre o documento (.docx ou .doc: wave B, W1, pelo `uo-doc.wasm`). LANÇA em arquivo inválido ANTES de mudar qualquer estado.
   * `false`: a sessão acabou no meio.
   */
  async open(bytes: Uint8Array): Promise<boolean> {
    const docx = await docxOf(bytes, this.host.docSource?.());
    if (this.disposed) return false;
    // uma instância parada por um trap (`WebAssembly.RuntimeError`) é largada: o próximo uso instancia um módulo novo
    if (!this.mod || this.mod.dead) this.mod = await loadViewerModule(this.moduleSource());
    const mod = this.mod;
    const doc = mod.open(docx);
    if (this.disposed) { doc.free(); return false; }
    this.releaseLayouts();
    this.doc?.free();
    this.doc = doc;
    this.docx = docx;
    return true;
  }

  /**
   * Gate W5: the PDF of the print layout (`ViewerModule.pdf`: in a Web Worker, or on this thread page by page), cancellable,
   * with progress. `docx`: the bytes to write (default: the open document's); `laidOut`: the layout of the calling-thread path
   * when one exists. Rejects without a document.
   */
  pdf(o: PdfProgressOptions | undefined, src: { docx?: Uint8Array | (() => Uint8Array | Promise<Uint8Array>) | null; laidOut?: () => DecodedLayout | null; now?: Date | number; revisionView?: LayoutOptions['revisionView']; worker?: boolean } = {}): Promise<Uint8Array> {
    const docx = src.docx ?? this.docx;
    const page = this.ensurePage();
    if (!this.mod || !page || !docx) {
      if (o?.signal?.aborted) return Promise.reject(o.signal.reason);
      return Promise.reject(new Error('document not loaded'));
    }
    const layout: LayoutOptions = { hyphenationLanguages: LANGS, view: 'print', ...(src.now !== undefined ? { now: src.now } : {}), ...(src.revisionView ? { revisionView: src.revisionView } : {}) };
    return this.mod.pdf({ docx, env: page.env, layout, ...(src.laidOut ? { laidOut: src.laidOut } : {}), ...(src.worker === false ? { worker: false } : {}) }, o);
  }

  /**
   * Adota um documento aberto fora daqui (a sessão do editor) no módulo `mod`: o mesmo fim de `open()` (layouts e documento
   * anteriores liberados).
   */
  adoptDocument(mod: ViewerModule, doc: EngineDocument): void {
    this.releaseLayouts();
    this.doc?.free();
    this.mod = mod;
    this.doc = doc;
    this.docx = null;
  }

  /** wave B (W2): `getLinks()` from the engine (`documentLinks(full.blocks)` of the TS); [] without a document */
  links(): DocumentLink[] {
    return this.doc?.links() ?? [];
  }

  /** wave B (W2): `getCustomInlines(type?)` from the engine (`documentCustomInlines(full.blocks, type)` of the TS) */
  customInlines(type?: string): CustomInline[] {
    return this.doc?.customInlines(type) ?? [];
  }

  /** wave B (W2): the body block a bookmark starts in (`full.bookmarks.get(name)` of the TS), or null */
  bookmarkBlock(name: string): number | null {
    return this.doc?.bookmarkBlock(name) ?? null;
  }

  /** gate SEC2 round 2: the parts of the open document whose damaged text (invalid UTF-8) was read with U+FFFD */
  replacedTextParts(): string[] {
    try { return this.doc?.replacedTextParts?.() ?? []; } catch { return []; }
  }

  /** Libera um layout (idempotente). */
  release(dl: DecodedLayout): void {
    this.layouts.delete(dl);
    dl.free();
  }

  releaseLayouts(): void {
    for (const dl of this.layouts) dl.free();
    this.layouts.clear();
  }

  /**
   * Libera layouts e documento (idempotente). Gate W3: when that was the last thing open in the page's module (no other viewer
   * holds a document, no editor pinned it), the module is released — the page environment with it — and its WebAssembly memory
   * is returned; the next open instantiates it again (`loadViewerModule`) and pushes the fonts again.
   */
  dispose(): void {
    this.disposed = true;
    this.releaseLayouts();
    this.doc?.free();
    this.doc = null;
    this.docx = null;
    this.page = null;
    // the page environments belong to the released instance: dropped with it (the fetched asset bytes stay, `assetFiles`)
    if (this.mod?.releaseIfIdle()) pageFonts.clear();
    this.mod = null;
  }

  private async prepare(page: PageFonts, doc: EngineDocument): Promise<void> {
    const { env } = page;
    const base = this.host.fontsBase();
    this.host.resolver.suggestBaseUrl(base);
    if (!page.assets && base !== null) {
      const assets = fetchAssets(base).then((files) => {
        for (const f of files) {
          try { env.pushAsset(f.family, f.variant, f.bytes, f.advances); } catch { /* arquivo que o motor recusa: pula */ }
        }
      });
      page.assets = assets;
      assets.catch(() => { if (page.assets === assets) page.assets = null; }); // a failed fetch is tried again by the next session
    }
    if (page.assets) await page.assets;
    // gate Safari run (2026-12-01): the document may have been replaced or freed while the assets were awaited (the
    // editor's blank document replaced by `load()`): asking a freed session for its patterns threw 'session freed', which
    // was reported as a false 'patterns not registered'. Checked after every await; a gone document is skipped silently.
    const gone = (): boolean => this.disposed || this.doc !== doc || env.freed;
    if (gone()) return;
    try {
      const mod = this.mod!;
      for (const id of doc.hyphenationPatterns(env, LANGS)) {
        let reg = page.patterns.get(id);
        if (!reg) {
          const made = mod.patternText(id).then((text) => { if (text && !env.freed) env.registerHyphenation(text); });
          reg = made;
          page.patterns.set(id, made);
          made.catch(() => { if (page.patterns.get(id) === made) page.patterns.delete(id); });
        }
        await reg;
        if (gone()) return;
      }
    } catch (e) {
      if (gone()) return; // the document went away during the registration: nothing to report
      // sem padrões: sem hifenização. Wave 6 (C, D-C5): said once — a refused registration hid the editor's missing
      // hyphenation for two waves ('patterns in use', fixed by the copy-on-write registration of uo-wasm write.rs)
      if (!patternsWarned) { patternsWarned = true; console.warn('uo-wasm: hyphenation patterns not registered', e); }
    }
  }

  /** Empurra a resposta do resolvedor para `family` se ela mudou; true se empurrou. */
  private push(page: PageFonts, family: string): boolean {
    const r = this.host.resolver.getWithFile(family);
    if (!r) return false;
    const faces = VARIANTS.flatMap((variant) => { const bytes = r.faces[variant]; return bytes ? [{ variant, bytes }] : []; });
    const key = [r.source, r.embeddable ? 1 : 0, ...faces.map((f) => `${f.variant}:${f.bytes.length}`)].join('|');
    const k = family.toLowerCase();
    if (page.pushed.get(k) === key) return false;
    try {
      page.env.pushFamily(family, { source: sourceOf(r.source), embeddable: r.embeddable, faces });
    } catch (e) {
      // OverBudget (WriteError 5) no ledger de 128 MiB da página, ou uma face ilegível: o documento NÃO falha, o motor fica com a
      // substituta (como o motor TS com uma face ausente). A mesma resposta não é tentada de novo. Um trap (RuntimeError) sobe.
      if (!(e instanceof WriteError)) throw e;
      page.pushed.set(k, key);
      console.warn(`uo-wasm: the engine refused the font "${family}" (${e.message}); using the substitute`);
      return false;
    }
    page.pushed.set(k, key);
    page.pushedNames.set(k, family);
    return true;
  }

  /** Empurra já o que o resolvedor responde de imediato; `later` é o que precisa de busca (arquivo, `loadFace`). */
  private pushNow(page: PageFonts, missing: MissingFont[]): { any: boolean; later: MissingFont[] } {
    let any = false;
    const later: MissingFont[] = [];
    for (const m of missing) {
      // a sliced CJK substitute (Noto Sans JP…) the fonts lack: the slice table comes first (fetchLater), then the engine
      // asks for the slices its text needs ("Noto Sans JP#12"), one small file each
      if (!page.cjk && CJK_SLICED[m.family.toLowerCase()]) later.push({ family: m.family, variants: [] });
      if (!this.push(page, m.family)) { later.push(m); continue; }
      any = true;
      // wave 7 (B, gate-O5): what was pushed may still lack a requested face (the resolver had only the regular one). The
      // engine notes each (family, variant) once per environment (uo-fonts `take_missing`), so a bold not fetched now is
      // never asked again and the layout measures it with the regular advances (synthetic bold): fetch it too.
      const r = this.host.resolver.getWithFile(m.family);
      if (r && m.variants.some((v) => !r.faces[v])) later.push(m);
    }
    return { any, later };
  }

  /**
   * wave 7 (B, gate-O5): missing fonts taken from the environment outside `relayout` (the editor's synchronous relayout)
   * go to the next pass here instead of being lost (the engine reports each face once per environment).
   */
  carryMissing(list: MissingFont[]): void {
    for (const m of list) {
      const hit = this.carried.find((c) => c.family === m.family);
      if (!hit) this.carried.push({ family: m.family, variants: [...m.variants] });
      else for (const v of m.variants) if (!hit.variants.includes(v)) hit.variants.push(v);
    }
  }
  private carried: MissingFont[] = [];

  /** Busca o que `pushNow` deixou para depois e empurra; true se algo novo foi empurrado (refazer o layout). */
  private async fetchLater(page: PageFonts, later: MissingFont[]): Promise<boolean> {
    let any = false;
    const resolver = this.host.resolver;
    if (!page.cjk && later.some((m) => CJK_SLICED[m.family.toLowerCase()])) {
      const table = await resolver.cjkSliceTable().catch(() => undefined);
      if (table && !page.cjk && !page.env.freed) {
        try {
          page.env.setCjkSlices(table);
          page.cjk = true;
          any = true;
        } catch { /* not a table this engine reads: the CJK text keeps the fallback */ }
      }
    }
    try {
      const want = new Map(later.map((m) => [m.family, new Set(m.variants)]));
      const rs = await resolver.resolveWithFile(want.keys());
      await Promise.all(rs.flatMap((r) => [...(want.get(r.family) ?? [])].filter((v) => !r.faces[v]).map((v) => resolver.loadFace(r, v))));
    } catch { return false; }
    for (const m of later) if (this.push(page, m.family)) any = true;
    return any;
  }

  /**
   * Diagrama e repete enquanto o motor pede fontes que chegam. Cada passada entrega o layout a `onLayout(dl, pass)`, que
   * assume a posse (libera o anterior por `release`). Para quando `stale()` ou o documento muda; o layout em andamento é
   * cancelado pelo `cancelCheck` do motor (G4).
   */
  async relayout(stale: () => boolean, o: RelayoutOptions, onLayout: (dl: DecodedLayout, pass: number) => void): Promise<void> {
    const { doc } = this;
    const page = this.ensurePage();
    if (!page || !doc) return;
    const { env } = page;
    await this.prepare(page, doc);
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      if (stale() || this.doc !== doc || this.disposed) return;
      for (const name of [...page.pushedNames.values()]) this.push(page, name); // o resolvedor mudou (onChange)
      let dl: DecodedLayout;
      try {
        dl = doc.layout(env, {
          hyphenationLanguages: LANGS, view: o.view, ...(o.view === 'web' ? { webWidthTw: o.webWidthTw } : {}),
          cancelCheck: () => stale() || this.doc !== doc || this.disposed,
        });
      } catch (e) {
        if (e instanceof WriteError && e.code === 10) return;
        throw e;
      }
      const missing = env.takeMissing();
      if (this.carried.length) { this.carryMissing(missing); missing.splice(0, missing.length, ...this.carried); this.carried = []; } // wave 7 (B)
      const { any, later } = this.pushNow(page, missing);
      // as fontes pedidas já estavam no resolvedor: o layout de agora seria trocado já pelo da próxima passada, que começa
      // sem mostrar (nem decodificar) este; a última passada sempre é entregue
      if (any && !later.length && pass < MAX_PASSES - 1) { dl.free(); continue; }
      this.layouts.add(dl);
      onLayout(dl, pass);
      if (!missing.length) return;
      const more = later.length ? await this.fetchLater(page, later) : false;
      if (!(any || more)) return;
    }
  }

  /** Uma passada só, sem o laço de fontes: o layout de impressão sob demanda (como o `printLayout` do motor TS). */
  layoutSync(): DecodedLayout | null {
    const { doc } = this;
    const page = this.ensurePage();
    if (!page || !doc) return null;
    const dl = doc.layout(page.env, { hyphenationLanguages: LANGS, view: 'print' });
    this.layouts.add(dl);
    return dl;
  }

  // ───────────────────────── pintura ─────────────────────────

  paintEnv(dl: DecodedLayout): PaintEnv {
    let e = this.envs.get(dl);
    if (!e) {
      e = { fontOf: (face) => this.fontOf(dl, face), image: (id) => this.imageOf(dl, id), color: (hex) => `#${hex}` };
      this.envs.set(dl, e);
    }
    return e;
  }

  private fontOf(dl: DecodedLayout, face: Face): { family: string; weight: 400 | 700; italic: boolean } {
    const i = face.hasBytes ? dl.faceIndex(face) : -1;
    const key = i >= 0 ? dl.faceKey(i) : null;
    if (key === null) {
      return { family: `"${face.family.replace(/["\\]/g, '')}", "Liberation Sans", sans-serif`, weight: face.bold && !face.synthBold ? 700 : 400, italic: !!face.italic && !face.synthItalic };
    }
    let entry = faceEntries.get(key);
    if (entry) dl.dropFaceBytes(i);
    else {
      const name = `udv-rface-${++faceSeq}`;
      entry = { name, ready: false, loaded: Promise.resolve() };
      faceEntries.set(key, entry);
      const bytes = dl.faceBytes(i);
      try {
        if (!bytes) throw new Error('no bytes');
        // `faceBytes` is a fresh copy out of the engine's memory: its buffer is exactly the file unless a view says otherwise
        const exact = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
        const ff = new FontFace(name, exact ? bytes.buffer as ArrayBuffer : bytes.slice().buffer);
        document.fonts.add(ff);
        const e = entry;
        entry.loaded = ff.load().then(() => { e.ready = true; }, () => {});
      } catch { /* face inválida para o navegador */ }
    }
    if (!entry.ready && !this.notified.has(key)) {
      this.notified.add(key);
      void entry.loaded.then(() => { if (!this.disposed) this.host.repaint(); });
    }
    return { family: `"${entry.name}", "Liberation Sans", sans-serif`, weight: 400, italic: false };
  }

  /**
   * Wave 6 (L, the editor's relayouts): `dl` replaces `prev`; the images `prev` decoded whose bytes the engine says `dl` shares
   * (the same bytes at the same index) are kept for `dl` — no decode again on every keystroke. `imageOf` uses one only when
   * `dl`'s entry asks for the same decode (format, SVG, size).
   */
  inherit(dl: DecodedLayout, prev: DecodedLayout): void {
    dl.inheritPaint(prev); // wave 7 (A2): the picture layers too (the TS keeps them on the image across relayouts)
    const pm = this.images.get(prev);
    const kept = new Map<number, { image: CanvasImageSource; entry: DecodedLayout['tables']['images'][number] | undefined }>();
    if (pm) for (const [id, c] of pm) if (c && c !== 'loading' && dl.sharedImage(id)) kept.set(id, { image: c, entry: prev.tables.images[id] });
    // what `prev` itself inherited and never painted
    const pi = this.inherited.get(prev);
    if (pi) for (const [id, v] of pi) if (!kept.has(id) && dl.sharedImage(id)) kept.set(id, v);
    if (kept.size) this.inherited.set(dl, kept);
  }

  /**
   * The decode state of image `id` of `dl` (wave 7, A1: the editor's print waits for the `loading` ones and not for the
   * `failed`, as the TS resolves an undecodable picture to its placeholder at once): `idle` before the first `imageOf`.
   */
  imageState(dl: DecodedLayout, id: number): 'ready' | 'loading' | 'failed' | 'idle' {
    const c = this.images.get(dl)?.get(id);
    return c === undefined ? 'idle' : c === 'loading' ? 'loading' : c === null ? 'failed' : 'ready';
  }

  private imageOf(dl: DecodedLayout, id: number): CanvasImageSource | null {
    let m = this.images.get(dl);
    if (!m) this.images.set(dl, (m = new Map()));
    const c = m.get(id);
    if (c === 'loading') { this.pendingImages++; return null; }
    if (c === null) return null;
    if (c) return c;
    const h = this.inherited.get(dl)?.get(id);
    const e = dl.tables.images[id];
    if (h && h.entry && e && h.entry.ext === e.ext && h.entry.hasSvg === e.hasSvg && h.entry.widthTwips === e.widthTwips && h.entry.heightTwips === e.heightTwips) {
      m.set(id, h.image);
      return h.image;
    }
    m.set(id, 'loading');
    // wave 7c (V, fix round 1): a decode that ends after its layout was replaced repaints too (the current layout's pages
    // painted while it decoded are `incomplete` in the editor's caches, and nothing else would paint them again)
    const done = (b: ImageBitmap | HTMLCanvasElement | null): void => { m.set(id, b); if (b && !this.disposed) this.host.repaint(); };
    const entry = dl.tables.images[id];
    if (!entry) { done(null); return null; }
    const svg = entry.hasSvg ? dl.imageSvg(id) : null;
    const data = svg ? new Uint8Array(0) : dl.imageBytes(id);
    if (!svg && !data) { done(null); return null; }
    // wave 7 (F2): the editor's fallback (`RustHost.rasterFallback`, the TS editor's `decodeImage` catch): a raster the
    // browser refuses goes through the engine's decoder; the SVG path has none (as the TS)
    const fallback = !svg && this.host.rasterFallback
      ? (b: ImageBitmap | HTMLCanvasElement | null): void => {
        if (b) { done(b); return; }
        try {
          const r = dl.freed || this.disposed ? null : dl.imageRgba(id);
          if (!r) { done(null); return; }
          void createImageBitmap(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height)).then(done, () => done(null));
        } catch { done(null); }
      }
      : done;
    decodeImage({ data: data ?? new Uint8Array(0), ext: entry.ext, svg: svg ?? undefined, widthTwips: entry.widthTwips, heightTwips: entry.heightTwips }, fallback);
    if (m.get(id) === 'loading') this.pendingImages++; // wave 7c (V): still decoding after the call (an SVG/raster decode is async)
    return null;
  }

  // ───────────────────────── inlines de plugin (wave B, W2) ─────────────────────────

  /**
   * The plugin inlines' boxes of `dl`, per page (the TS `runBoxes(full, layout, (r) => r.custom)` grouped by page): the value
   * (`{ type, data, fallbackText }`) and what a renderer reads of the page, from the engine (SW-7 closed).
   */
  inlineBoxes(dl: DecodedLayout): RustInlineBox[][] {
    const out: RustInlineBox[][] = dl.pages.map(() => []);
    for (const b of dl.inlineBoxes()) {
      const value: CustomInline = { type: b.value.type, data: b.value.data, fallbackText: b.value.fallbackText };
      out[b.page]?.push({ page: b.page, x: b.x, y: b.y, w: b.w, h: b.h, baseline: b.baseline, value, inline: b });
    }
    return out;
  }

  /**
   * Paints the plugin inlines of a page over what the engine drew: the TS `paintCustomInlines` (docx-layout inline-renderer.ts)
   * step for step on the engine's data — the fallback text's box cleared, the renderer's `draw` called with the glyph run's face
   * (the engine's `FontFace`), size and colour, and `measureText` answered by the engine (`advanceWidth` of the same font file).
   * `ctx` comes in twips (as `paintItems`); the renderer gets device px and the px/twip scale.
   */
  paintInlines(
    ctx: CanvasRenderingContext2D, dl: DecodedLayout, boxes: readonly RustInlineBox[], renderers: ReadonlyMap<string, InlineRenderer>,
    opts: { dark?: boolean; paper?: string } = {},
  ): void {
    const env = this.paintEnv(dl);
    const m = ctx.getTransform();
    const scale = m.a;
    for (const box of boxes) {
      const renderer = renderers.get(box.value.type);
      if (!renderer?.draw) continue;
      const b = box.inline;
      const sizePt = b.sizePt;
      const measureText = (text: string): number => dl.measureText(b.faceIndex, sizePt, text);
      const css = b.face ? env.fontOf(b.face) : { family: 'sans-serif', weight: 400, italic: false };
      const ink = env.color(b.color);
      const fallbackText = renderer.toText?.(box.value.data) ?? box.value.fallbackText;
      ctx.save();
      ctx.fillStyle = opts.paper ?? (opts.dark ? '#1e1e1e' : '#ffffff');
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.setTransform(1, 0, 0, 1, m.e, m.f);
      ctx.font = `${css.italic ? 'italic ' : ''}${css.weight} ${sizePt * 20 * scale}px ${css.family}`;
      ctx.fillStyle = ink;
      try {
        renderer.draw({
          data: box.value.data, fallbackText, props: b.props as unknown as Parameters<NonNullable<InlineRenderer['draw']>>[0]['props'],
          sizePt, measureText, ctx,
          xTwips: box.x, yTwips: box.y, baselineTwips: box.baseline, widthTwips: box.w, heightTwips: box.h,
          scale, dark: !!opts.dark, color: ink,
        });
      } catch { /* renderer com erro: fica a caixa apagada com o texto de reserva por baixo */ }
      ctx.restore();
    }
  }

  // ───────────────────────── texto ─────────────────────────

  /** As linhas da página `i` e o resolvedor de parágrafo por `ref` para `fillTextLayer`. */
  textOf(dl: DecodedLayout, i: number): { lines: readonly TextLine[]; para: (ref: string) => TextParagraph | null } {
    const page = dl.pages[i]!;
    let m = this.texts.get(dl);
    if (!m) this.texts.set(dl, (m = new Map()));
    let t = m.get(i);
    if (!t) {
      const objs: (TextParagraph | undefined)[] = [];
      const byRef = new Map<string, TextParagraph>();
      for (const l of page.lines) {
        if (l.para === undefined || byRef.has(l.ref)) continue;
        const src = page.paras[l.para];
        if (!src) continue;
        const o = objs[l.para] ??= { runs: [{ text: src.text }], level: src.level };
        byRef.set(l.ref, o);
      }
      t = { para: (ref) => byRef.get(ref) ?? null };
      m.set(i, t);
    }
    return { lines: page.lines, para: t.para };
  }

}
