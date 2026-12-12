// Resolvedor de fontes ÚNICO dos web components (Write, Sheet, Slides): dada a
// família pedida pelo documento, decide o que desenha — e com quais bytes,
// quando o app precisa medir/embutir (Write). As fontes EMBUTIDAS no arquivo
// continuam com cada componente (o ciclo de vida delas é o do documento);
// aqui fica todo o resto.
//
// Ordem (ver FontSource): host → local-access → bundled → page → installed →
// substitute → default. Medido em Chrome/Edge/Firefox (Windows): fontes
// instaladas são visíveis PELO NOME em todos (menos as do cache do Office e,
// no Firefox privado/ETP estrito, as que não são do sistema base); só o
// Chromium enumera e dá os bytes (queryLocalFonts, com permissão).
import {
  BUNDLED, CJK_SLICE_TABLE, DEFAULT_FAMILY, METRIC_SUBSTITUTES, PROBE_FAMILIES, bundledFileName, isScriptSubstituteFamily,
  parseSliceFamily, sliceFileName,
} from './catalog.js';
import { browserEnvironment, type FontEnvironment } from './environment.js';
import { ScriptFaces, scriptFallbackFamilies, withFallbacks, type OfficeFallbackApp } from './script-faces.js';
import { isEmbeddable, panoseSerif, standaloneFace } from './sfnt.js';
import {
  VARIANTS, variantOf, variantOfStyle,
  type FontSource, type FontVariant, type HostFontFace, type HostFontProvider, type LocalFontData, type ResolvedFont,
} from './types.js';

type Faces = Partial<Record<FontVariant, Uint8Array>>;

export interface FontResolverOptions {
  /** Base (URL) das fontes abertas embarcadas (`<base>/carlito-regular.ttf`…). */
  baseUrl?: string | null;
  /** Fontes do SO fornecidas pelo host (Electron). */
  host?: HostFontProvider | null;
}

/** A fonte só existe PELO NOME no navegador (sem os bytes do arquivo). */
const needsFile = (r: ResolvedFont): boolean => r.source === 'installed' || r.source === 'page';

const css = (family: string): string => `"${family.replace(/["\\]/g, '\\$&')}"`;

export class FontResolver {
  private static sharedInstance: FontResolver | null = null;

  /** O resolvedor da página (as fontes de `document.fonts` são globais). */
  static shared(): FontResolver {
    return (FontResolver.sharedInstance ??= new FontResolver(browserEnvironment()));
  }

  private baseUrl: string | null = null;
  private host: HostFontProvider | null = null;
  private resolved = new Map<string, ResolvedFont>();
  private pending = new Map<string, Promise<ResolvedFont>>();
  private listeners = new Set<(families: string[]) => void>();
  /** Famílias (minúsculas) cujos FontFaces fomos NÓS que registramos. */
  private own = new Set<string>();
  private bundledLoads = new Map<string, Promise<Faces>>();
  /** Variante de embarcada sendo baixada (arquivo|variante). */
  private faceLoads = new Map<string, Promise<Uint8Array | undefined>>();
  private localFonts: LocalFontData[] | null = null;
  /** Substituta/padrão COM arquivo das famílias só-pelo-nome (getWithFile). */
  private fileFallbacks = new Map<string, ResolvedFont>();
  private pendingFile = new Map<string, Promise<ResolvedFont>>();
  private hostList: Promise<string[]> | null = null;
  /** The CJK slice table, fetched once (`cjkSliceTable`), and the folder that served it. */
  private cjkTable: Promise<Uint8Array | undefined> | null = null;
  private cjkDir: string | null = null;
  /** Slice files being fetched or fetched (file name → bytes; one download per file for the page). */
  private sliceLoads = new Map<string, Promise<Uint8Array | undefined>>();
  /** The script substitutes declared for the Slides and Sheet screens (`scriptFallbacks`). */
  private readonly scriptFaces: ScriptFaces;
  private serifOf = new WeakMap<Uint8Array, boolean>();
  private fallbackMemo = new Map<string, string[]>();
  private stackMemo = new Map<string, string>();

  constructor(private readonly env: FontEnvironment) {
    this.scriptFaces = new ScriptFaces(env, {
      baseUrl: () => this.baseUrl,
      cjkSliceTable: async () => {
        const bytes = await this.cjkSliceTable();
        return bytes && this.cjkDir ? { bytes, dir: this.cjkDir } : undefined;
      },
      changed: (families) => this.emit(families),
      // ours: never listed or resolved as the page's @font-face
      declared: (family) => this.own.add(family.toLowerCase()),
    });
  }

  /** Configura base das embarcadas e/ou host. Trocar o host refaz as resoluções. */
  configure(opts: FontResolverOptions): void {
    if (opts.baseUrl !== undefined) this.baseUrl = opts.baseUrl ? opts.baseUrl.replace(/\/$/, '') : null;
    if (opts.host !== undefined && opts.host !== this.host) {
      this.host = opts.host;
      this.hostList = null;
      this.invalidate(() => true);
    }
  }

  /** Base sugerida por um componente (atributo `fonts`): só vale se ninguém configurou. */
  suggestBaseUrl(url: string | null | undefined): void {
    if (url && this.baseUrl === null) this.baseUrl = url.replace(/\/$/, '');
  }

  get hasHost(): boolean {
    return !!this.host;
  }

  /** Resolução já pronta (síncrono); undefined se ainda não resolvida. */
  get(family: string): ResolvedFont | undefined {
    return this.resolved.get(family.toLowerCase());
  }

  /** Avisa quando famílias (re)resolvem — repintar/medir de novo. */
  onChange(cb: (families: string[]) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /**
   * Pilha CSS para desenhar a família (síncrono). Ainda não resolvida: dispara
   * a resolução em segundo plano e devolve o nome pedido + os substitutos + o
   * padrão (o navegador já usa a instalada, se houver); ao resolver,
   * `onChange` avisa.
   *
   * `fallbacks`: o SUBSTITUTO DO APP para família que não existe em lugar
   * nenhum (resolvida como `default`) — cada app imita o seu programa de
   * referência (o PowerPoint desenha família ausente com métricas da Calibri;
   * o Excel cai na Aptos Narrow). O primeiro que resolver para uma fonte de
   * verdade vence; nenhum: o padrão (Liberation Sans).
   */
  cssStack(family?: string | null, fallbacks: readonly string[] = [], variant: FontVariant = 'regular'): string {
    const tail = `${css(DEFAULT_FAMILY)}, sans-serif`;
    if (!family) return tail;
    const r = this.get(family);
    if (!r) {
      void this.resolve([family, ...fallbacks]);
      return [family, ...fallbacks].map(css).join(', ') + `, ${tail}`;
    }
    const use = (x: ResolvedFont): string => {
      this.wantVariant(x, variant);
      return x.cssFamily === DEFAULT_FAMILY ? tail : `${css(x.cssFamily)}, ${tail}`;
    };
    if (r.source !== 'default') return use(r);
    for (const fb of fallbacks) {
      const f = this.get(fb);
      if (!f) {
        void this.resolve([fb]);
        return `${css(fb)}, ${tail}`;
      }
      if (f.source !== 'default') return use(f);
    }
    return use(r);
  }

  /**
   * The families a Slides or Sheet stack tries after the run's own face (`scriptFallbackFamilies`): `slotFaces` (PowerPoint's
   * `a:ea`, the theme's script faces, `a:cs`) with their open substitutes, then PowerPoint's or Excel's measured fallback of every
   * script with its open substitute, serif or sans by the latin face `latin` (its PANOSE when the resolver has its bytes, else
   * its metric substitute). Declares the open substitutes as `FontFace`s the browser loads only for text that needs them
   * (`ScriptFaces`); their arrival is told through `onChange`. Record core/docs/modules/uo-fonts.md "Script fallbacks on the
   * Slides and Sheet screens".
   */
  scriptFallbacks(app: OfficeFallbackApp, latin?: string | null, slotFaces: readonly string[] = []): string[] {
    this.scriptFaces.declare();
    const serif = this.isSerifFamily(latin);
    const key = `${app}\u0000${serif ? 1 : 0}\u0000${slotFaces.join('\u001f')}`;
    let out = this.fallbackMemo.get(key);
    if (!out) {
      if (this.fallbackMemo.size >= 256) this.fallbackMemo.clear();
      this.fallbackMemo.set(key, (out = scriptFallbackFamilies(app, serif, slotFaces)));
    }
    return out;
  }

  /** `cssStack` with the app's script fallbacks before the generic family (`scriptFallbacks`). */
  officeStack(app: OfficeFallbackApp, family?: string | null, fallbacks: readonly string[] = [], variant: FontVariant = 'regular'): string {
    const stack = this.cssStack(family, fallbacks, variant);
    const tail = this.scriptFallbacks(app, family);
    const key = `${app}\u0000${this.isSerifFamily(family) ? 1 : 0}\u0000${stack}`;
    let out = this.stackMemo.get(key);
    if (out === undefined) {
      if (this.stackMemo.size >= 512) this.stackMemo.clear();
      this.stackMemo.set(key, (out = withFallbacks(stack, tail)));
    }
    return out;
  }

  /** Bumped when a script substitute loads or a CJK family's slices are declared (a measurement signature can include it). */
  get scriptGeneration(): number {
    return this.scriptFaces.generation;
  }

  /**
   * The latin face of `family` is a serif (PANOSE, `uo_fonts::catalog::script_fallbacks::panose_serif`): from the bytes the
   * resolver has (host, Local Font Access, bundled, substitute, default), else by its metric substitute (Times New Roman,
   * Cambria → serif). A family the browser has only by name and without a substitute counts as sans.
   */
  isSerifFamily(family?: string | null): boolean {
    if (!family) return false;
    const key = family.toLowerCase();
    const r = this.get(family);
    const bytes = r?.faces.regular ?? this.fileFallbacks.get(key)?.faces.regular;
    if (bytes && (r?.source !== 'default' || !METRIC_SUBSTITUTES[key])) {
      let serif = this.serifOf.get(bytes);
      if (serif === undefined) this.serifOf.set(bytes, (serif = panoseSerif(bytes)));
      return serif;
    }
    const sub = METRIC_SUBSTITUTES[key];
    return sub === 'Liberation Serif' || sub === 'Caladea';
  }

  /** Quem desenha usa uma variante que a embarcada ainda não baixou (só a
   *  regular vem de início): baixa essa face, uma vez — o onChange repinta. */
  private wantVariant(r: ResolvedFont, v: FontVariant): void {
    if (v === 'regular' || r.faces[v]) return;
    if (r.source !== 'bundled' && r.source !== 'substitute' && r.source !== 'default') return;
    void this.loadFace(r, v);
  }

  /** Resolve as famílias (idempotente; pedidos em andamento são reaproveitados). */
  async resolve(families: Iterable<string>): Promise<ResolvedFont[]> {
    const wanted = new Map<string, string>();
    for (const f of families) if (f && !wanted.has(f.toLowerCase())) wanted.set(f.toLowerCase(), f);
    const missing = [...wanted].filter(([k]) => !this.resolved.has(k) && !this.pending.has(k)).map(([, f]) => f);
    if (missing.length) {
      // grava ANTES de avisar: quem ouve onChange já encontra o resultado em get()
      const batch = this.resolveBatch(missing).then((rs) => {
        for (const r of rs) this.resolved.set(r.family.toLowerCase(), r);
        return rs;
      });
      missing.forEach((f, i) => {
        const key = f.toLowerCase();
        const p = batch.then((rs) => rs[i]!);
        this.pending.set(key, p);
        void p.finally(() => this.pending.delete(key)).catch(() => {});
      });
      void batch.then((rs) => this.emit(rs.map((r) => r.family)), () => {});
    }
    return Promise.all([...wanted].map(([k]) => this.resolved.get(k) ?? this.pending.get(k)!));
  }

  /** Bytes de uma família ABERTA embarcada (ex.: o padrão) — das variantes pedidas. */
  async bundledFaces(family: string = DEFAULT_FAMILY, variants: readonly FontVariant[] = ['regular']): Promise<Faces> {
    const faces = await this.loadBundled(family);
    const b = BUNDLED[family.toLowerCase()];
    if (b) await Promise.all(variants.map((v) => this.loadBundledFace(b, faces, v)));
    return faces;
  }

  /**
   * Bytes de UMA variante da família resolvida, baixando se preciso — as
   * embarcadas (bundled/substituta/padrão) chegam só com a regular; as outras
   * vêm quando alguém mede/embute aquela variante. undefined: não há o arquivo.
   */
  async loadFace(r: ResolvedFont, v: FontVariant): Promise<Uint8Array | undefined> {
    if (r.faces[v]) return r.faces[v];
    const slice = r.source === 'bundled' ? parseSliceFamily(r.family) : undefined;
    if (slice) {
      // a CJK slice has a 400 and a 700 cut and no italic: bold italic fetches the bold (the engine slants it)
      if (v === 'italic' || (v === 'boldItalic' && r.faces.bold)) return undefined;
      const bytes = await this.loadSlice(slice.file, slice.id, 'bold');
      if (!bytes) return undefined;
      if (!r.faces.bold) {
        r.faces.bold = bytes;
        this.emit([r.family]);
      }
      return v === 'bold' ? bytes : undefined;
    }
    if (r.source !== 'bundled' && r.source !== 'substitute' && r.source !== 'default') return undefined;
    const b = BUNDLED[r.cssFamily.toLowerCase()];
    if (!b) return undefined;
    return this.loadBundledFace(b, await this.loadBundled(b.family), v);
  }

  /**
   * Resolução que EXIGE o arquivo da fonte (síncrono) — para quem mede e embute
   * o texto com as métricas do arquivo (o Write). Família que o navegador só
   * expõe PELO NOME (`installed`/`page`, sem bytes) vira a substituta
   * métrico-compatível ou o padrão — como um editor que não acha a fonte, e
   * igual na tela e no PDF. undefined: ainda não resolvida (ver resolveWithFile).
   */
  getWithFile(family: string): ResolvedFont | undefined {
    const r = this.get(family);
    if (!r || !needsFile(r)) return r;
    return this.fileFallbacks.get(family.toLowerCase());
  }

  /** resolve() exigindo o arquivo (ver getWithFile); avisa por onChange. */
  async resolveWithFile(families: Iterable<string>): Promise<ResolvedFont[]> {
    const rs = await this.resolve(families);
    return Promise.all(rs.map((r) => (needsFile(r) ? this.fileFallback(r) : r)));
  }

  /**
   * Famílias para um seletor de fonte. Com host: as dele. Senão, as que a
   * Local Font Access já entregou (se permitida) ou as SONDADAS pelo nome
   * (lista PROBE_FAMILIES) + as embarcadas e as que têm substituta.
   * `withFile`: só as que dá para usar COM o arquivo (sem as sondadas pelo
   * nome nem as `@font-face` da página) — o seletor do Write.
   */
  async listFamilies(opts: { withFile?: boolean } = {}): Promise<string[]> {
    const names = new Map<string, string>();
    const add = (n: string) => { if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n); };
    // the open script substitutes (Noto Arabic, Devanagari…, the CJK slices) draw a script where Office's font is
    // absent: they are not fonts to pick (one the host or the machine offers is still listed below)
    for (const b of Object.values(BUNDLED)) if (!isScriptSubstituteFamily(b.family)) add(b.family);
    for (const k of Object.keys(METRIC_SUBSTITUTES)) {
      const r = PROBE_FAMILIES.find((p) => p.toLowerCase() === k);
      if (r) add(r);
    }
    for (const r of this.resolved.values()) {
      if (r.source === 'default' || (opts.withFile && needsFile(r))) continue;
      if (r.source === 'bundled' && isScriptSubstituteFamily(r.family)) continue;
      add(r.family);
    }
    if (!opts.withFile) for (const n of this.env.pageFamilies(this.own).values()) add(n);
    if (this.host) {
      try { for (const n of await (this.hostList ??= this.host.list())) add(n); } catch { /* host sem lista */ }
    } else if (await this.localAccessFonts()) {
      for (const f of this.localFonts!) add(f.family);
    } else if (!opts.withFile) {
      for (const p of PROBE_FAMILIES) if (this.env.isInstalled(p)) add(p);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }

  /**
   * Pede a Local Font Access (Chromium): CHAMAR NUM GESTO DO USUÁRIO (abrir o
   * seletor de fonte, exportar). Concedida, refaz as famílias que ficaram sem
   * bytes (instaladas/substitutas/padrão) para usar a fonte real.
   */
  async requestLocalAccess(): Promise<boolean> {
    if (this.host || !this.env.localAccess) return false;
    if (this.localFonts) return true;
    try {
      this.localFonts = await this.env.localAccess.query();
    } catch {
      return false;
    }
    this.invalidate((r) => r.source === 'installed' || r.source === 'substitute' || r.source === 'default');
    return true;
  }

  /**
   * The CJK slice table (`cjk-slices.bin` of `@universal-office/font-files-cjk`) for the engine's `setCjkSlices`, fetched
   * ONCE for the page and only when asked — the Write engine asks when a document's CJK text names a sliced substitute
   * (Noto Sans JP…) the fonts lack, never on a page without CJK. From `<base>/cjk/`, else (the npm layout, the package
   * next to font-files) `<base>/../font-files-cjk/`. undefined: no table (the CJK text keeps the missing glyph).
   */
  cjkSliceTable(): Promise<Uint8Array | undefined> {
    if (!this.cjkTable) {
      const p = (async () => {
        for (const dir of this.cjkDirs()) {
          const bytes = await this.env.fetchBytes(`${dir}/${CJK_SLICE_TABLE}`);
          if (bytes) {
            this.cjkDir = dir;
            return bytes;
          }
        }
        return undefined;
      })();
      this.cjkTable = p;
      // no base yet or nothing served: asked again later
      void p.then((b) => { if (!b && this.cjkTable === p) this.cjkTable = null; });
    }
    return this.cjkTable;
  }

  // ───────────────────────── internos ─────────────────────────

  /** Where the CJK slices may be served: the folder that served the table first, else `<base>/cjk`, `<base>/../font-files-cjk`. */
  private cjkDirs(): string[] {
    if (!this.baseUrl) return [];
    const parent = this.baseUrl.includes('/') ? this.baseUrl.slice(0, this.baseUrl.lastIndexOf('/')) : '.';
    const dirs = [`${this.baseUrl}/cjk`, `${parent}/font-files-cjk`];
    return this.cjkDir ? [this.cjkDir, ...dirs.filter((d) => d !== this.cjkDir)] : dirs;
  }

  /** The bytes of one slice file (400 or 700 by `v`), fetched once for the page. */
  private loadSlice(file: string, id: string, v: FontVariant): Promise<Uint8Array | undefined> {
    const name = sliceFileName(file, id, v);
    let p = this.sliceLoads.get(name);
    if (!p) {
      p = (async () => {
        for (const dir of this.cjkDirs()) {
          const bytes = await this.env.fetchBytes(`${dir}/${name}`);
          if (bytes) {
            this.cjkDir ??= dir;
            return bytes;
          }
        }
        return undefined;
      })();
      const q = p;
      this.sliceLoads.set(name, q);
      void q.then((b) => { if (!b && this.sliceLoads.get(name) === q) this.sliceLoads.delete(name); });
    }
    return p;
  }

  /**
   * A slice family `"<Family>#<id>"` (the engine's request for one CJK slice): its 400 file as the regular face (the 700
   * comes with `loadFace` bold), as a bundled family the engine measures, embeds and paints from the bytes. No FontFace
   * is registered (the painters register the engine's bytes). Without the file: the default, as any family.
   */
  private async resolveSlice(family: string, slice: { file: string; id: string }): Promise<ResolvedFont> {
    const bytes = await this.loadSlice(slice.file, slice.id, 'regular');
    if (bytes) return { family, cssFamily: family, source: 'bundled', faces: { regular: bytes }, embeddable: true };
    return { family, cssFamily: DEFAULT_FAMILY, source: 'default', faces: await this.loadBundled(DEFAULT_FAMILY), embeddable: true };
  }

  private emit(families: string[]): void {
    if (!families.length) return;
    for (const cb of this.listeners) {
      try { cb(families); } catch { /* ouvinte com erro não derruba os outros */ }
    }
  }

  /** Substituta (ou padrão) COM arquivo para uma família só-pelo-nome; uma vez. */
  private fileFallback(r: ResolvedFont): Promise<ResolvedFont> {
    const key = r.family.toLowerCase();
    const done = this.fileFallbacks.get(key);
    if (done) return Promise.resolve(done);
    let p = this.pendingFile.get(key);
    if (!p) {
      p = (async () => {
        const sub = METRIC_SUBSTITUTES[key];
        const subFaces = sub ? await this.loadBundled(sub) : {};
        const out: ResolvedFont = Object.keys(subFaces).length
          ? { family: r.family, cssFamily: sub!, source: 'substitute', faces: subFaces, embeddable: true }
          : { family: r.family, cssFamily: DEFAULT_FAMILY, source: 'default', faces: await this.loadBundled(DEFAULT_FAMILY), embeddable: true };
        this.fileFallbacks.set(key, out);
        this.pendingFile.delete(key);
        this.emit([r.family]);
        return out;
      })();
      this.pendingFile.set(key, p);
    }
    return p;
  }

  /** Esquece resoluções (para refazer com uma fonte melhor) e avisa. */
  private invalidate(which: (r: ResolvedFont) => boolean): void {
    this.fileFallbacks.clear();
    const again: string[] = [];
    for (const [k, r] of this.resolved) if (which(r)) { this.resolved.delete(k); again.push(r.family); }
    if (again.length) void this.resolve(again);
  }

  private async localAccessFonts(): Promise<boolean> {
    if (this.localFonts) return true;
    const la = this.env.localAccess;
    if (!la || !(await la.granted())) return false;
    try {
      this.localFonts = await la.query();
      return true;
    } catch {
      return false;
    }
  }

  private async resolveBatch(families: string[]): Promise<ResolvedFont[]> {
    // host: UMA ida só para o lote (IPC no Electron); the CJK slices are ours, never the host's
    let hostFaces: HostFontFace[] = [];
    const asked = families.filter((f) => !parseSliceFamily(f));
    if (this.host && asked.length) {
      try { hostFaces = await this.host.resolve(asked); } catch { hostFaces = []; }
    }
    const byFamily = new Map<string, HostFontFace[]>();
    for (const f of hostFaces) {
      const k = f.family.toLowerCase();
      byFamily.set(k, [...(byFamily.get(k) ?? []), f]);
    }
    const hasLocal = !this.host && (await this.localAccessFonts());
    const out: ResolvedFont[] = [];
    for (const family of families) {
      out.push(await this.resolveOne(family, byFamily.get(family.toLowerCase()) ?? [], hasLocal));
    }
    return out;
  }

  private async resolveOne(family: string, hostFaces: HostFontFace[], hasLocal: boolean): Promise<ResolvedFont> {
    const slice = parseSliceFamily(family);
    if (slice) return this.resolveSlice(family, slice);
    const key = family.toLowerCase();
    const result = (source: FontSource, cssFamily: string, faces: Faces = {}, embeddable = true): ResolvedFont =>
      ({ family, cssFamily, source, faces, embeddable });

    // 1. host
    if (hostFaces.length) {
      const faces: Faces = {};
      let embeddable = true;
      for (const f of hostFaces) {
        const v = variantOf(f.bold ?? Number(f.weight) >= 600, f.style === 'italic');
        if (faces[v]) continue;
        const bytes = new Uint8Array(f.bytes);
        if (await this.env.addFace(family, v, bytes)) {
          faces[v] = bytes;
          if (f.embeddable === false) embeddable = false;
        }
      }
      if (Object.keys(faces).length) {
        this.own.add(key);
        return result('host', family, faces, embeddable);
      }
    }

    // 2. Local Font Access (já permitida)
    if (hasLocal && this.localFonts) {
      const faces: Faces = {};
      let embeddable = true;
      // pela família; ou pelo NOME COMPLETO da face — famílias "legadas" do
      // Windows ("Segoe UI Light") a API entrega como família "Segoe UI" +
      // estilo "Light": a face "Segoe UI Light" é a regular da legada
      const byFull = new Map<string, FontVariant>([
        [key, 'regular'], [`${key} regular`, 'regular'], [`${key} bold`, 'bold'],
        [`${key} italic`, 'italic'], [`${key} bold italic`, 'boldItalic'],
      ]);
      for (const fd of this.localFonts) {
        const v = fd.family.toLowerCase() === key ? variantOfStyle(fd.style) : byFull.get((fd.fullName ?? '').toLowerCase());
        if (!v) continue;
        if (faces[v]) continue;
        try {
          const bytes = standaloneFace(new Uint8Array(await (await fd.blob()).arrayBuffer()), fd.postscriptName);
          if (await this.env.addFace(family, v, bytes)) {
            faces[v] = bytes;
            if (!isEmbeddable(bytes)) embeddable = false;
          }
        } catch { /* face ilegível: segue */ }
      }
      if (Object.keys(faces).length) {
        this.own.add(key);
        return result('local-access', family, faces, embeddable);
      }
    }

    // 3. embarcada com o mesmo nome
    if (BUNDLED[key]) {
      const faces = await this.loadBundled(family);
      if (Object.keys(faces).length) return result('bundled', BUNDLED[key]!.family, faces);
    }

    // 4. @font-face da página
    const page = this.env.pageFamilies(this.own).get(key);
    if (page) {
      await this.env.loadPageFamily(page);
      return result('page', page);
    }

    // 5. instalada, pelo nome — ou por local() (o Firefox não casa pelo nome
    //    famílias "legadas" como "Segoe UI Light", mas casa por local())
    if (this.env.isInstalled(family)) return result('installed', family);
    if (await this.env.loadLocal(family, 'regular')) {
      this.own.add(key);
      await Promise.all(VARIANTS.slice(1).map((v) => this.env.loadLocal(family, v)));
      return result('installed', family);
    }

    // 6. substituta métrico-compatível
    const sub = METRIC_SUBSTITUTES[key];
    if (sub) {
      const faces = await this.loadBundled(sub);
      if (Object.keys(faces).length) return result('substitute', sub, faces);
    }

    // 7. padrão
    return result('default', DEFAULT_FAMILY, await this.loadBundled(DEFAULT_FAMILY));
  }

  /**
   * Família embarcada da `baseUrl`, uma vez: baixa SÓ a regular. As outras
   * variantes vêm quando alguém as usa — quem desenha avisa pelo cssStack
   * (variante), quem mede/embute pede loadFace — e chegam UMA vez, para todos.
   * O objeto `Faces` é compartilhado: variantes que chegarem depois aparecem
   * em toda resolução que usa o arquivo.
   */
  private loadBundled(family: string): Promise<Faces> {
    const b = BUNDLED[family.toLowerCase()];
    if (!b || !this.baseUrl) return Promise.resolve({});
    let p = this.bundledLoads.get(b.file);
    if (!p) {
      const base = this.baseUrl;
      p = (async () => {
        const faces: Faces = {};
        const bytes = await this.env.fetchBytes(`${base}/${bundledFileName(b.file, 'regular')}`);
        if (!bytes || !(await this.env.addFace(b.family, 'regular', bytes))) {
          this.bundledLoads.delete(b.file); // base errada/ausente: tenta de novo depois
          return faces;
        }
        faces.regular = bytes;
        this.own.add(b.family.toLowerCase());
        return faces;
      })();
      this.bundledLoads.set(b.file, p);
    }
    return p;
  }

  /** Baixa (uma vez) os bytes de uma variante de família embarcada e avisa. */
  private loadBundledFace(b: { family: string; file: string }, faces: Faces, v: FontVariant): Promise<Uint8Array | undefined> {
    if (faces[v]) return Promise.resolve(faces[v]);
    if (!this.baseUrl || !faces.regular) return Promise.resolve(undefined);
    const key = `${b.file}|${v}`;
    let p = this.faceLoads.get(key);
    if (!p) {
      const url = `${this.baseUrl}/${bundledFileName(b.file, v)}`;
      p = (async () => {
        const bytes = await this.env.fetchBytes(url);
        if (!bytes) return undefined;
        faces[v] = bytes;
        await this.env.addFace(b.family, v, bytes);
        const fams = [...this.resolved.values(), ...this.fileFallbacks.values()].filter((r) => r.faces === faces).map((r) => r.family);
        this.emit([...new Set(fams)]);
        return bytes;
      })();
      this.faceLoads.set(key, p);
    }
    return p;
  }
}
