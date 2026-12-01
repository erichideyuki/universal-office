// Where the converter finds its engine modules (the three `uo-*-export.wasm` of the Rust core) and the open fonts of its PDF outputs,
// in Node.js and in browsers. Statically imported by the entry, so in the published bundle this code is in `index.js` and
// `new URL('./chunks/…', import.meta.url)` names the files shipped next to it.

/** Bytes of a module or a font, or where to get them (a URL, or a file path in Node.js). */
export type Source = Uint8Array | ArrayBuffer | string | URL;

/** A TrueType/OpenType face for the PDF outputs. */
export interface PdfFont {
  /** The font file (`.ttf`/`.otf`). */
  bytes: Uint8Array;
  /** The family it draws (`Calibri`). Default: the family name in the font file. */
  family?: string;
  /** Default: read from the font file (OS/2 weight 600 or more). */
  bold?: boolean;
  /** Default: read from the font file. */
  italic?: boolean;
  /** @deprecated 0.9's PDF base name; used as the family when `family` is absent and the file names none. */
  name?: string;
}

/** The engine modules. */
export type EngineModule = 'docx' | 'xlsx' | 'pptx';

const MODULE_FILES: Record<EngineModule, string> = {
  docx: 'uo-docx-export.wasm',
  xlsx: 'uo-sheet-export.wasm',
  pptx: 'uo-slides-export.wasm',
};

export interface ConverterConfig {
  /**
   * The engine modules: a folder (URL or path) holding `uo-docx-export.wasm`, `uo-sheet-export.wasm` and `uo-slides-export.wasm`,
   * or one source per module. Default: the `chunks/` folder of this package (`new URL('./chunks/…', import.meta.url)`).
   */
  wasm?: Source | Partial<Record<EngineModule, Source>>;
  /**
   * The open fonts of the PDF outputs (Liberation Sans/Serif/Mono, Carlito, Caladea): the folder (URL or path) of the
   * `@universal-office/font-files` package, the faces themselves, or `false` for none (then every PDF needs `options.fonts`).
   * Default in Node.js: the installed `@universal-office/font-files`; in browsers: none (serve that package and pass its URL).
   */
  fonts?: Source | PdfFont[] | false;
}

let config: ConverterConfig = {};
const compiled = new Map<string, Promise<WebAssembly.Module>>();
let openFonts: OpenFonts | null = null;

/** Sets where the engine modules and the open fonts are (see {@link ConverterConfig}); later calls replace the given keys. */
export function configureConverter(c: ConverterConfig): void {
  if ('wasm' in c) {
    config = { ...config, wasm: c.wasm };
    compiled.clear();
  }
  if ('fonts' in c) {
    config = { ...config, fonts: c.fonts };
    openFonts = null;
  }
}

const isNode = (): boolean => !!(globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node;

/** `import()` that bundlers leave alone (the Node.js built-ins are never loaded in a browser). */
const nodeImport = (name: string): Promise<any> => import(/* webpackIgnore: true */ /* @vite-ignore */ name);

const isBytes = (s: unknown): s is Uint8Array | ArrayBuffer => s instanceof Uint8Array || s instanceof ArrayBuffer;

/** A path or URL string as a URL (a Windows or POSIX path in Node.js becomes a `file:` URL). */
async function urlOf(s: string | URL, base?: URL): Promise<URL> {
  if (s instanceof URL) return s;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(file|data|blob):/i.test(s)) return new URL(s);
  // Node.js: any other string is a file path (absolute, or relative to the working directory)
  if (isNode()) {
    const { pathToFileURL } = await nodeImport('node:url');
    const { resolve } = await nodeImport('node:path');
    return pathToFileURL(resolve(s)) as URL;
  }
  return new URL(s, base ?? (typeof location !== 'undefined' ? location.href : undefined));
}

/** The bytes at `s` (a `file:` URL is read from disk in Node.js, anything else fetched); null for a missing file (404/ENOENT). */
export async function readSource(s: Source): Promise<Uint8Array | null> {
  if (isBytes(s)) return s instanceof Uint8Array ? s : new Uint8Array(s);
  const url = await urlOf(s);
  if (url.protocol === 'file:' && isNode()) {
    const { readFile } = await nodeImport('node:fs/promises');
    const { fileURLToPath } = await nodeImport('node:url');
    try {
      return new Uint8Array(await readFile(fileURLToPath(url)));
    } catch (e) {
      if ((e as { code?: string }).code === 'ENOENT') return null;
      throw e;
    }
  }
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url.href}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Joins a folder source and a file name. */
async function inFolder(folder: string | URL, file: string): Promise<URL> {
  const u = await urlOf(folder);
  const href = u.href.endsWith('/') ? u.href : `${u.href}/`;
  return new URL(file, href);
}

async function compile(src: Source): Promise<WebAssembly.Module> {
  if (!isBytes(src)) {
    const url = await urlOf(src);
    if (!(url.protocol === 'file:' && isNode())) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url.href}: HTTP ${res.status}`);
      const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
      if (typeof WebAssembly.compileStreaming === 'function' && type === 'application/wasm') return WebAssembly.compileStreaming(res);
      return WebAssembly.compile(await res.arrayBuffer());
    }
  }
  const bytes = await readSource(src);
  if (!bytes) throw new Error(`the engine module was not found (${String(src)}): configureConverter({ wasm })`);
  return WebAssembly.compile(bytes as BufferSource);
}

/** The source of an engine module: the configured one, else `chunks/<file>` next to this module. */
async function moduleSource(m: EngineModule): Promise<Source> {
  const w = config.wasm;
  if (typeof w === 'string' || w instanceof URL) return inFolder(w, MODULE_FILES[m]);
  const one = (w as Partial<Record<EngineModule, Source>> | undefined)?.[m];
  if (one !== undefined) return one;
  return new URL(`./chunks/${MODULE_FILES[m]}`, import.meta.url);
}

/** The compiled engine module `m` (compiled once; a failure is forgotten so a later call retries). */
export async function engineModule(m: EngineModule): Promise<WebAssembly.Module> {
  if (typeof WebAssembly !== 'object') throw new Error('@universal-office/converter needs WebAssembly');
  let p = compiled.get(m);
  if (!p) {
    const q = moduleSource(m).then(compile);
    p = q;
    compiled.set(m, q);
    q.catch(() => { if (compiled.get(m) === q) compiled.delete(m); });
  }
  return p;
}

/**
 * Runs `work` on a FRESH instance of engine module `m` (the instance and its memory are dropped afterwards: a large conversion
 * does not keep its heap); a trap (`WebAssembly.RuntimeError`) retries twice on a fresh instance with a larger heap reserve
 * (`scale`), as the products' export modules do.
 */
export async function withInstance<T>(m: EngineModule, work: (exports: WebAssembly.Exports, scale: number) => T | Promise<T>): Promise<T> {
  const module = await engineModule(m);
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const exports = (await WebAssembly.instantiate(module, {})).exports;
    try {
      return await work(exports, scale);
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale *= 4;
    }
  }
}

// ───────────────────────────── fonts ─────────────────────────────

/** The open families of `@universal-office/font-files` and their file stems. */
export const OPEN_FAMILIES: [family: string, stem: string][] = [
  ['Liberation Sans', 'liberationsans'],
  ['Liberation Serif', 'liberationserif'],
  ['Liberation Mono', 'liberationmono'],
  ['Carlito', 'carlito'],
  ['Caladea', 'caladea'],
];
const VARIANTS: [suffix: string, bold: boolean, italic: boolean][] = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['bolditalic', true, true]];

/** The open fonts, loaded per family on demand and kept. */
class OpenFonts {
  readonly #families = new Map<string, Promise<PdfFont[]>>();
  constructor(readonly folder: string | URL | null, readonly given: PdfFont[] | null) {}

  /** Whether `family` (any case) is one this set can give. */
  has(family: string): boolean {
    const f = family.toLowerCase();
    if (this.given) return this.given.some((x) => (x.family ?? '').toLowerCase() === f);
    return this.folder !== null && OPEN_FAMILIES.some(([n]) => n.toLowerCase() === f);
  }

  /** The faces of `family` ([] when this set has none of them). */
  family(family: string): Promise<PdfFont[]> {
    const key = family.toLowerCase();
    let p = this.#families.get(key);
    if (!p) {
      p = this.#load(key);
      this.#families.set(key, p);
      p.catch(() => this.#families.delete(key));
    }
    return p;
  }

  async #load(key: string): Promise<PdfFont[]> {
    if (this.given) return this.given.filter((x) => (x.family ?? '').toLowerCase() === key);
    const hit = OPEN_FAMILIES.find(([n]) => n.toLowerCase() === key);
    if (!hit || this.folder === null) return [];
    const [family, stem] = hit;
    const out: PdfFont[] = [];
    for (const [suffix, bold, italic] of VARIANTS) {
      const bytes = await readSource(await inFolder(this.folder, `${stem}-${suffix}.ttf`));
      if (bytes) out.push({ bytes, family, bold, italic });
    }
    return out;
  }

  /** Every face of the set, Liberation Sans first (the fallback of the Sheet and Slides PDFs). */
  async all(): Promise<PdfFont[]> {
    const names = this.given ? [...new Set(this.given.map((x) => x.family ?? ''))] : OPEN_FAMILIES.map(([n]) => n);
    return (await Promise.all(names.map((n) => this.family(n)))).flat();
  }
}

/** The folder of the installed `@universal-office/font-files` (Node.js), or null. */
async function installedFontFiles(): Promise<URL | null> {
  if (isNode()) {
    try {
      const { createRequire } = await nodeImport('node:module');
      const { pathToFileURL } = await nodeImport('node:url');
      const { dirname } = await nodeImport('node:path');
      const require = createRequire(import.meta.url);
      return pathToFileURL(`${dirname(require.resolve('@universal-office/font-files/package.json'))}/`) as URL;
    } catch { return null; }
  }
  const resolve = (import.meta as { resolve?: (s: string) => string }).resolve;
  if (typeof resolve === 'function') {
    try { return new URL('./', resolve('@universal-office/font-files/package.json')); } catch { return null; }
  }
  return null;
}

/** The configured (or default) open fonts. */
export async function openFontSet(): Promise<OpenFonts> {
  if (openFonts) return openFonts;
  const f = config.fonts;
  let set: OpenFonts;
  if (f === false) set = new OpenFonts(null, []);
  else if (Array.isArray(f)) set = new OpenFonts(null, await Promise.all(f.map(withFamily)));
  else if (f !== undefined && !isBytes(f)) set = new OpenFonts(f, null);
  else set = new OpenFonts(await installedFontFiles(), null);
  openFonts = set;
  return set;
}

// ───────────────────── the family and style of a font file ─────────────────────

/** The family (name ID 1, Windows platform, en-US first), the weight and italic flag (OS/2) of an sfnt, or null. */
export function fontInfo(bytes: Uint8Array): { family: string | null; bold: boolean; italic: boolean } | null {
  try {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let base = 0;
    if (d.getUint32(0) === 0x74746366) base = d.getUint32(12); // 'ttcf': the first face
    const tables = d.getUint16(base + 4);
    let name = -1;
    let os2 = -1;
    for (let i = 0; i < tables; i++) {
      const rec = base + 12 + i * 16;
      const tag = d.getUint32(rec);
      if (tag === 0x6e616d65) name = d.getUint32(rec + 8);
      else if (tag === 0x4f532f32) os2 = d.getUint32(rec + 8);
    }
    let family: string | null = null;
    if (name >= 0) {
      const count = d.getUint16(name + 2);
      const strings = name + d.getUint16(name + 4);
      let best: [number, number] | null = null;
      for (let i = 0; i < count; i++) {
        const r = name + 6 + i * 12;
        if (d.getUint16(r) !== 3 || d.getUint16(r + 6) !== 1) continue;
        const len = d.getUint16(r + 8);
        const off = strings + d.getUint16(r + 10);
        if (!best || d.getUint16(r + 4) === 0x409) best = [off, len];
        if (d.getUint16(r + 4) === 0x409) break;
      }
      if (best) {
        let s = '';
        for (let i = 0; i + 1 < best[1]; i += 2) s += String.fromCharCode(d.getUint16(best[0] + i));
        family = s.trim() || null;
      }
    }
    const weight = os2 >= 0 ? d.getUint16(os2 + 4) : 400;
    const italic = os2 >= 0 ? (d.getUint16(os2 + 62) & 1) === 1 : false;
    return { family, bold: weight >= 600, italic };
  } catch {
    return null;
  }
}

/** A face with its family and style filled in from the file where not given. */
export async function withFamily(f: PdfFont): Promise<PdfFont> {
  if (f.family && f.bold !== undefined && f.italic !== undefined) return f;
  const info = fontInfo(f.bytes);
  return {
    ...f,
    family: f.family ?? info?.family ?? f.name ?? 'Liberation Sans',
    bold: f.bold ?? (f.italic === undefined ? info?.bold ?? false : false),
    italic: f.italic ?? (f.bold === undefined ? info?.italic ?? false : false),
  };
}

/**
 * The faces of a PDF: the call's own `fonts` first (in their order: the first is the fallback of the Sheet and Slides PDFs), then
 * every open face (`all`) when `open` is true.
 */
export async function pdfFaces(given: PdfFont[] | undefined, open: boolean): Promise<PdfFont[]> {
  const own = await Promise.all((given ?? []).map(withFamily));
  if (!open) return own;
  return [...own, ...(await (await openFontSet()).all())];
}

/** The message of a PDF asked for without any font. */
export const NO_FONTS = 'no fonts for the PDF: pass options.fonts, or configureConverter({ fonts }) with the folder of @universal-office/font-files';
