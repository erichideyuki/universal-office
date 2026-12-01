// ../../../shared/fonts/src/catalog.ts
var DEFAULT_FAMILY = "Liberation Sans";
var BUNDLED = {
  "liberation sans": { family: "Liberation Sans", file: "liberationsans" },
  "liberation serif": { family: "Liberation Serif", file: "liberationserif" },
  "liberation mono": { family: "Liberation Mono", file: "liberationmono" },
  carlito: { family: "Carlito", file: "carlito" },
  caladea: { family: "Caladea", file: "caladea" }
};
function bundledFileName(file, v) {
  return `${file}-${v.toLowerCase()}.ttf`;
}
var METRIC_SUBSTITUTES = {
  calibri: "Carlito",
  cambria: "Caladea",
  arial: "Liberation Sans",
  "arial mt": "Liberation Sans",
  // ausente, o PowerPoint a desenha com as métricas da Arial (oráculo syn-b-e29:
  // "Arial Unicode MS" mede 354,01 pt = Arial; família desconhecida = Calibri)
  "arial unicode ms": "Liberation Sans",
  helvetica: "Liberation Sans",
  arimo: "Liberation Sans",
  "times new roman": "Liberation Serif",
  times: "Liberation Serif",
  tinos: "Liberation Serif",
  "courier new": "Liberation Mono",
  courier: "Liberation Mono",
  cousine: "Liberation Mono"
};
var PROBE_FAMILIES = [
  // Windows
  "Arial",
  "Arial Black",
  "Bahnschrift",
  "Calibri",
  "Calibri Light",
  "Cambria",
  "Cambria Math",
  "Candara",
  "Comic Sans MS",
  "Consolas",
  "Constantia",
  "Corbel",
  "Courier New",
  "Ebrima",
  "Franklin Gothic Medium",
  "Gabriola",
  "Gadugi",
  "Georgia",
  "Impact",
  "Ink Free",
  "Javanese Text",
  "Leelawadee UI",
  "Lucida Console",
  "Lucida Sans Unicode",
  "Malgun Gothic",
  "Microsoft Himalaya",
  "Microsoft JhengHei",
  "Microsoft New Tai Lue",
  "Microsoft PhagsPa",
  "Microsoft Sans Serif",
  "Microsoft Tai Le",
  "Microsoft YaHei",
  "Microsoft Yi Baiti",
  "MingLiU-ExtB",
  "Mongolian Baiti",
  "MS Gothic",
  "MV Boli",
  "Myanmar Text",
  "Nirmala UI",
  "Palatino Linotype",
  "Segoe Print",
  "Segoe Script",
  "Segoe UI",
  "Segoe UI Black",
  "Segoe UI Emoji",
  "Segoe UI Historic",
  "Segoe UI Light",
  "Segoe UI Semibold",
  "Segoe UI Semilight",
  "Segoe UI Symbol",
  "SimSun",
  "Sitka Text",
  "Sylfaen",
  "Symbol",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
  "Webdings",
  "Wingdings",
  "Yu Gothic",
  // instaladas pelo Office (pasta de fontes do Windows)
  "Agency FB",
  "Algerian",
  "Arial Narrow",
  "Arial Rounded MT Bold",
  "Baskerville Old Face",
  "Bauhaus 93",
  "Bell MT",
  "Berlin Sans FB",
  "Bernard MT Condensed",
  "Book Antiqua",
  "Bookman Old Style",
  "Bradley Hand ITC",
  "Britannic Bold",
  "Broadway",
  "Brush Script MT",
  "Californian FB",
  "Calisto MT",
  "Castellar",
  "Centaur",
  "Century",
  "Century Gothic",
  "Century Schoolbook",
  "Chiller",
  "Colonna MT",
  "Cooper Black",
  "Copperplate Gothic Bold",
  "Curlz MT",
  "Edwardian Script ITC",
  "Elephant",
  "Engravers MT",
  "Eras Medium ITC",
  "Felix Titling",
  "Footlight MT Light",
  "Forte",
  "Franklin Gothic Book",
  "Freestyle Script",
  "French Script MT",
  "Garamond",
  "Gigi",
  "Gill Sans MT",
  "Gloucester MT Extra Condensed",
  "Goudy Old Style",
  "Haettenschweiler",
  "Harlow Solid Italic",
  "Harrington",
  "High Tower Text",
  "Imprint MT Shadow",
  "Informal Roman",
  "Jokerman",
  "Juice ITC",
  "Kristen ITC",
  "Kunstler Script",
  "Lucida Bright",
  "Lucida Calligraphy",
  "Lucida Fax",
  "Lucida Handwriting",
  "Lucida Sans",
  "Lucida Sans Typewriter",
  "Magneto",
  "Maiandra GD",
  "Matura MT Script Capitals",
  "Mistral",
  "Modern No. 20",
  "Monotype Corsiva",
  "Niagara Engraved",
  "Old English Text MT",
  "Onyx",
  "Palace Script MT",
  "Papyrus",
  "Parchment",
  "Perpetua",
  "Playbill",
  "Poor Richard",
  "Pristina",
  "Rage Italic",
  "Ravie",
  "Rockwell",
  "Script MT Bold",
  "Showcard Gothic",
  "Snap ITC",
  "Stencil",
  "Tempus Sans ITC",
  "Tw Cen MT",
  "Viner Hand ITC",
  "Vivaldi",
  "Vladimir Script",
  "Wide Latin",
  // macOS
  "American Typewriter",
  "Andale Mono",
  "Apple Chancery",
  "Avenir",
  "Avenir Next",
  "Baskerville",
  "Big Caslon",
  "Chalkboard",
  "Charter",
  "Cochin",
  "Copperplate",
  "Didot",
  "Futura",
  "Geneva",
  "Gill Sans",
  "Helvetica",
  "Helvetica Neue",
  "Hoefler Text",
  "Lucida Grande",
  "Marker Felt",
  "Menlo",
  "Monaco",
  "Optima",
  "Palatino",
  "Rockwell",
  "SF Pro",
  "Skia",
  "Snell Roundhand",
  "Times",
  "Trattatello",
  "Zapfino",
  // Linux / abertas comuns
  "Cantarell",
  "DejaVu Sans",
  "DejaVu Sans Mono",
  "DejaVu Serif",
  "Droid Sans",
  "Fira Sans",
  "Fira Mono",
  "Inter",
  "Lato",
  "Montserrat",
  "Noto Sans",
  "Noto Serif",
  "Noto Sans Mono",
  "Open Sans",
  "Oswald",
  "Poppins",
  "PT Sans",
  "PT Serif",
  "Raleway",
  "Roboto",
  "Roboto Mono",
  "Source Sans Pro",
  "Source Serif Pro",
  "Ubuntu",
  "Ubuntu Mono"
];

// ../../../shared/fonts/src/types.ts
var VARIANTS = ["regular", "bold", "italic", "boldItalic"];
function variantOf(bold, italic) {
  return bold && italic ? "boldItalic" : bold ? "bold" : italic ? "italic" : "regular";
}
function isBoldVariant(v) {
  return v === "bold" || v === "boldItalic";
}
function isItalicVariant(v) {
  return v === "italic" || v === "boldItalic";
}
function faceDescriptors(v) {
  return { weight: isBoldVariant(v) ? "700" : "400", style: isItalicVariant(v) ? "italic" : "normal" };
}
function variantOfStyle(style) {
  const s = (style ?? "Regular").toLowerCase().replace(/\s+/g, " ").trim();
  switch (s) {
    case "regular":
    case "normal":
    case "roman":
    case "":
      return "regular";
    case "bold":
      return "bold";
    case "italic":
    case "oblique":
      return "italic";
    case "bold italic":
    case "bold oblique":
      return "boldItalic";
    default:
      return null;
  }
}

// ../../../shared/fonts/src/environment.ts
var PROBE_TEXT = "mmmmmmmmmmlli1WQ@#\u03A9\u03B2";
var GENERICS = ["monospace", "serif", "sans-serif"];
var cssName = (family) => `"${family.replace(/["\\]/g, "\\$&")}"`;
var unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, "$2");
function browserEnvironment() {
  let ctx = null;
  const context = () => {
    if (ctx) return ctx;
    ctx = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(8, 8).getContext("2d") : document.createElement("canvas").getContext("2d");
    return ctx;
  };
  const width = (font) => {
    const c = context();
    if (!c) return 0;
    c.font = font;
    return c.measureText(PROBE_TEXT).width;
  };
  const baseWidths = /* @__PURE__ */ new Map();
  const generic = (g) => {
    let w = baseWidths.get(g);
    if (w === void 0) baseWidths.set(g, w = width(`72px ${g}`));
    return w;
  };
  const qlf = typeof window !== "undefined" ? window.queryLocalFonts : void 0;
  return {
    // Mede o texto com a família + uma genérica; se a largura mudar em
    // alguma das três genéricas, o navegador achou a família.
    isInstalled(family) {
      return GENERICS.some((g) => width(`72px ${cssName(family)}, ${g}`) !== generic(g));
    },
    async loadLocal(family, v) {
      const names = v === "regular" ? [family, `${family} Regular`] : v === "bold" ? [`${family} Bold`] : v === "italic" ? [`${family} Italic`] : [`${family} Bold Italic`];
      for (const n of names) {
        try {
          const face = new FontFace(family, `local(${cssName(n)})`, faceDescriptors(v));
          await face.load();
          document.fonts.add(face);
          return true;
        } catch {
        }
      }
      return false;
    },
    async addFace(family, v, bytes) {
      try {
        const face = new FontFace(family, bytes.slice().buffer, faceDescriptors(v));
        await face.load();
        document.fonts.add(face);
        return true;
      } catch {
        return false;
      }
    },
    pageFamilies(exclude) {
      const out = /* @__PURE__ */ new Map();
      if (typeof document === "undefined" || !document.fonts) return out;
      for (const f of document.fonts) {
        const name = unquote(f.family);
        const key = name.toLowerCase();
        if (!exclude.has(key)) out.set(key, name);
      }
      return out;
    },
    async loadPageFamily(family) {
      const n = cssName(family);
      await Promise.allSettled([
        document.fonts.load(`16px ${n}`),
        document.fonts.load(`bold 16px ${n}`),
        document.fonts.load(`italic 16px ${n}`),
        document.fonts.load(`italic bold 16px ${n}`)
      ]);
    },
    async fetchBytes(url) {
      try {
        const res = await fetch(url);
        return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
      } catch {
        return null;
      }
    },
    localAccess: typeof qlf === "function" ? {
      async granted() {
        try {
          const st = await navigator.permissions.query({ name: "local-fonts" });
          return st.state === "granted";
        } catch {
          return false;
        }
      },
      query: () => qlf.call(window)
    } : null
  };
}

// ../../../shared/fonts/src/sfnt.ts
var tag = (v, p) => String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
function tableOf(v, base, want) {
  const num = v.getUint16(base + 4);
  for (let i = 0; i < num; i++) {
    const p = base + 12 + i * 16;
    if (tag(v, p) === want) return { off: v.getUint32(p + 8), len: v.getUint32(p + 12) };
  }
  return null;
}
function isEmbeddable(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const os2 = tableOf(v, 0, "OS/2");
    if (!os2 || os2.len < 10) return true;
    const fsType = v.getUint16(os2.off + 8);
    return !(fsType & 2 && !(fsType & 12)) && !(fsType & 512);
  } catch {
    return true;
  }
}
function postscriptName(v, base) {
  const name = tableOf(v, base, "name");
  if (!name) return null;
  const count = v.getUint16(name.off + 2);
  const strOff = name.off + v.getUint16(name.off + 4);
  for (let i = 0; i < count; i++) {
    const r = name.off + 6 + i * 12;
    if (v.getUint16(r + 6) !== 6) continue;
    const platform = v.getUint16(r), len = v.getUint16(r + 8), o = strOff + v.getUint16(r + 10);
    let s = "";
    if (platform === 3 || platform === 0) for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(v.getUint16(o + k));
    else for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint8(o + k));
    if (s) return s;
  }
  return null;
}
function standaloneFace(bytes, wantPostscript) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tag(v, 0) !== "ttcf") return bytes;
  const numFonts = v.getUint32(8);
  let base = v.getUint32(12);
  if (wantPostscript) {
    for (let i = 0; i < numFonts; i++) {
      const b = v.getUint32(12 + i * 4);
      if (postscriptName(v, b) === wantPostscript) {
        base = b;
        break;
      }
    }
  }
  const num = v.getUint16(base + 4);
  const recs = [];
  for (let i = 0; i < num; i++) {
    const o = base + 12 + i * 16;
    const off = v.getUint32(o + 8), len = v.getUint32(o + 12);
    if (off + len > bytes.length) throw new RangeError("tabela fora do arquivo");
    recs.push({ o, off, len });
  }
  const headerLen = 12 + num * 16;
  const out = new Uint8Array(recs.reduce((n, r) => n + (r.len + 3 & ~3), headerLen));
  const ov = new DataView(out.buffer);
  out.set(bytes.subarray(base, base + 12), 0);
  let pos = headerLen;
  recs.forEach((r, i) => {
    const d = 12 + i * 16;
    out.set(bytes.subarray(r.o, r.o + 8), d);
    ov.setUint32(d + 8, pos);
    ov.setUint32(d + 12, r.len);
    out.set(bytes.subarray(r.off, r.off + r.len), pos);
    pos += r.len + 3 & ~3;
  });
  return out;
}

// ../../../shared/fonts/src/resolver.ts
var needsFile = (r) => r.source === "installed" || r.source === "page";
var css = (family) => `"${family.replace(/["\\]/g, "\\$&")}"`;
var FontResolver = class _FontResolver {
  constructor(env) {
    this.env = env;
  }
  env;
  static sharedInstance = null;
  /** O resolvedor da página (as fontes de `document.fonts` são globais). */
  static shared() {
    return _FontResolver.sharedInstance ??= new _FontResolver(browserEnvironment());
  }
  baseUrl = null;
  host = null;
  resolved = /* @__PURE__ */ new Map();
  pending = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  /** Famílias (minúsculas) cujos FontFaces fomos NÓS que registramos. */
  own = /* @__PURE__ */ new Set();
  bundledLoads = /* @__PURE__ */ new Map();
  /** Variante de embarcada sendo baixada (arquivo|variante). */
  faceLoads = /* @__PURE__ */ new Map();
  localFonts = null;
  /** Substituta/padrão COM arquivo das famílias só-pelo-nome (getWithFile). */
  fileFallbacks = /* @__PURE__ */ new Map();
  pendingFile = /* @__PURE__ */ new Map();
  hostList = null;
  /** Configura base das embarcadas e/ou host. Trocar o host refaz as resoluções. */
  configure(opts) {
    if (opts.baseUrl !== void 0) this.baseUrl = opts.baseUrl ? opts.baseUrl.replace(/\/$/, "") : null;
    if (opts.host !== void 0 && opts.host !== this.host) {
      this.host = opts.host;
      this.hostList = null;
      this.invalidate(() => true);
    }
  }
  /** Base sugerida por um componente (atributo `fonts`): só vale se ninguém configurou. */
  suggestBaseUrl(url) {
    if (url && this.baseUrl === null) this.baseUrl = url.replace(/\/$/, "");
  }
  get hasHost() {
    return !!this.host;
  }
  /** Resolução já pronta (síncrono); undefined se ainda não resolvida. */
  get(family) {
    return this.resolved.get(family.toLowerCase());
  }
  /** Avisa quando famílias (re)resolvem — repintar/medir de novo. */
  onChange(cb) {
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
  cssStack(family, fallbacks = [], variant = "regular") {
    const tail = `${css(DEFAULT_FAMILY)}, sans-serif`;
    if (!family) return tail;
    const r = this.get(family);
    if (!r) {
      void this.resolve([family, ...fallbacks]);
      return [family, ...fallbacks].map(css).join(", ") + `, ${tail}`;
    }
    const use = (x) => {
      this.wantVariant(x, variant);
      return x.cssFamily === DEFAULT_FAMILY ? tail : `${css(x.cssFamily)}, ${tail}`;
    };
    if (r.source !== "default") return use(r);
    for (const fb of fallbacks) {
      const f = this.get(fb);
      if (!f) {
        void this.resolve([fb]);
        return `${css(fb)}, ${tail}`;
      }
      if (f.source !== "default") return use(f);
    }
    return use(r);
  }
  /** Quem desenha usa uma variante que a embarcada ainda não baixou (só a
   *  regular vem de início): baixa essa face, uma vez — o onChange repinta. */
  wantVariant(r, v) {
    if (v === "regular" || r.faces[v]) return;
    if (r.source !== "bundled" && r.source !== "substitute" && r.source !== "default") return;
    void this.loadFace(r, v);
  }
  /** Resolve as famílias (idempotente; pedidos em andamento são reaproveitados). */
  async resolve(families) {
    const wanted = /* @__PURE__ */ new Map();
    for (const f of families) if (f && !wanted.has(f.toLowerCase())) wanted.set(f.toLowerCase(), f);
    const missing = [...wanted].filter(([k]) => !this.resolved.has(k) && !this.pending.has(k)).map(([, f]) => f);
    if (missing.length) {
      const batch = this.resolveBatch(missing).then((rs) => {
        for (const r of rs) this.resolved.set(r.family.toLowerCase(), r);
        return rs;
      });
      missing.forEach((f, i) => {
        const key = f.toLowerCase();
        const p = batch.then((rs) => rs[i]);
        this.pending.set(key, p);
        void p.finally(() => this.pending.delete(key)).catch(() => {
        });
      });
      void batch.then((rs) => this.emit(rs.map((r) => r.family)), () => {
      });
    }
    return Promise.all([...wanted].map(([k]) => this.resolved.get(k) ?? this.pending.get(k)));
  }
  /** Bytes de uma família ABERTA embarcada (ex.: o padrão) — das variantes pedidas. */
  async bundledFaces(family = DEFAULT_FAMILY, variants = ["regular"]) {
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
  async loadFace(r, v) {
    if (r.faces[v]) return r.faces[v];
    if (r.source !== "bundled" && r.source !== "substitute" && r.source !== "default") return void 0;
    const b = BUNDLED[r.cssFamily.toLowerCase()];
    if (!b) return void 0;
    return this.loadBundledFace(b, await this.loadBundled(b.family), v);
  }
  /**
   * Resolução que EXIGE o arquivo da fonte (síncrono) — para quem mede e embute
   * o texto com as métricas do arquivo (o Write). Família que o navegador só
   * expõe PELO NOME (`installed`/`page`, sem bytes) vira a substituta
   * métrico-compatível ou o padrão — como um editor que não acha a fonte, e
   * igual na tela e no PDF. undefined: ainda não resolvida (ver resolveWithFile).
   */
  getWithFile(family) {
    const r = this.get(family);
    if (!r || !needsFile(r)) return r;
    return this.fileFallbacks.get(family.toLowerCase());
  }
  /** resolve() exigindo o arquivo (ver getWithFile); avisa por onChange. */
  async resolveWithFile(families) {
    const rs = await this.resolve(families);
    return Promise.all(rs.map((r) => needsFile(r) ? this.fileFallback(r) : r));
  }
  /**
   * Famílias para um seletor de fonte. Com host: as dele. Senão, as que a
   * Local Font Access já entregou (se permitida) ou as SONDADAS pelo nome
   * (lista PROBE_FAMILIES) + as embarcadas e as que têm substituta.
   * `withFile`: só as que dá para usar COM o arquivo (sem as sondadas pelo
   * nome nem as `@font-face` da página) — o seletor do Write.
   */
  async listFamilies(opts = {}) {
    const names = /* @__PURE__ */ new Map();
    const add = (n) => {
      if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
    };
    for (const b of Object.values(BUNDLED)) add(b.family);
    for (const k of Object.keys(METRIC_SUBSTITUTES)) {
      const r = PROBE_FAMILIES.find((p) => p.toLowerCase() === k);
      if (r) add(r);
    }
    for (const r of this.resolved.values()) if (r.source !== "default" && !(opts.withFile && needsFile(r))) add(r.family);
    if (!opts.withFile) for (const n of this.env.pageFamilies(this.own).values()) add(n);
    if (this.host) {
      try {
        for (const n of await (this.hostList ??= this.host.list())) add(n);
      } catch {
      }
    } else if (await this.localAccessFonts()) {
      for (const f of this.localFonts) add(f.family);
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
  async requestLocalAccess() {
    if (this.host || !this.env.localAccess) return false;
    if (this.localFonts) return true;
    try {
      this.localFonts = await this.env.localAccess.query();
    } catch {
      return false;
    }
    this.invalidate((r) => r.source === "installed" || r.source === "substitute" || r.source === "default");
    return true;
  }
  // ───────────────────────── internos ─────────────────────────
  emit(families) {
    if (!families.length) return;
    for (const cb of this.listeners) {
      try {
        cb(families);
      } catch {
      }
    }
  }
  /** Substituta (ou padrão) COM arquivo para uma família só-pelo-nome; uma vez. */
  fileFallback(r) {
    const key = r.family.toLowerCase();
    const done = this.fileFallbacks.get(key);
    if (done) return Promise.resolve(done);
    let p = this.pendingFile.get(key);
    if (!p) {
      p = (async () => {
        const sub = METRIC_SUBSTITUTES[key];
        const subFaces = sub ? await this.loadBundled(sub) : {};
        const out = Object.keys(subFaces).length ? { family: r.family, cssFamily: sub, source: "substitute", faces: subFaces, embeddable: true } : { family: r.family, cssFamily: DEFAULT_FAMILY, source: "default", faces: await this.loadBundled(DEFAULT_FAMILY), embeddable: true };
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
  invalidate(which) {
    this.fileFallbacks.clear();
    const again = [];
    for (const [k, r] of this.resolved) if (which(r)) {
      this.resolved.delete(k);
      again.push(r.family);
    }
    if (again.length) void this.resolve(again);
  }
  async localAccessFonts() {
    if (this.localFonts) return true;
    const la = this.env.localAccess;
    if (!la || !await la.granted()) return false;
    try {
      this.localFonts = await la.query();
      return true;
    } catch {
      return false;
    }
  }
  async resolveBatch(families) {
    let hostFaces = [];
    if (this.host) {
      try {
        hostFaces = await this.host.resolve(families);
      } catch {
        hostFaces = [];
      }
    }
    const byFamily = /* @__PURE__ */ new Map();
    for (const f of hostFaces) {
      const k = f.family.toLowerCase();
      byFamily.set(k, [...byFamily.get(k) ?? [], f]);
    }
    const hasLocal = !this.host && await this.localAccessFonts();
    const out = [];
    for (const family of families) {
      out.push(await this.resolveOne(family, byFamily.get(family.toLowerCase()) ?? [], hasLocal));
    }
    return out;
  }
  async resolveOne(family, hostFaces, hasLocal) {
    const key = family.toLowerCase();
    const result = (source, cssFamily, faces = {}, embeddable = true) => ({ family, cssFamily, source, faces, embeddable });
    if (hostFaces.length) {
      const faces = {};
      let embeddable = true;
      for (const f of hostFaces) {
        const v = variantOf(f.bold ?? Number(f.weight) >= 600, f.style === "italic");
        if (faces[v]) continue;
        const bytes = new Uint8Array(f.bytes);
        if (await this.env.addFace(family, v, bytes)) {
          faces[v] = bytes;
          if (f.embeddable === false) embeddable = false;
        }
      }
      if (Object.keys(faces).length) {
        this.own.add(key);
        return result("host", family, faces, embeddable);
      }
    }
    if (hasLocal && this.localFonts) {
      const faces = {};
      let embeddable = true;
      const byFull = /* @__PURE__ */ new Map([
        [key, "regular"],
        [`${key} regular`, "regular"],
        [`${key} bold`, "bold"],
        [`${key} italic`, "italic"],
        [`${key} bold italic`, "boldItalic"]
      ]);
      for (const fd of this.localFonts) {
        const v = fd.family.toLowerCase() === key ? variantOfStyle(fd.style) : byFull.get((fd.fullName ?? "").toLowerCase());
        if (!v) continue;
        if (faces[v]) continue;
        try {
          const bytes = standaloneFace(new Uint8Array(await (await fd.blob()).arrayBuffer()), fd.postscriptName);
          if (await this.env.addFace(family, v, bytes)) {
            faces[v] = bytes;
            if (!isEmbeddable(bytes)) embeddable = false;
          }
        } catch {
        }
      }
      if (Object.keys(faces).length) {
        this.own.add(key);
        return result("local-access", family, faces, embeddable);
      }
    }
    if (BUNDLED[key]) {
      const faces = await this.loadBundled(family);
      if (Object.keys(faces).length) return result("bundled", BUNDLED[key].family, faces);
    }
    const page = this.env.pageFamilies(this.own).get(key);
    if (page) {
      await this.env.loadPageFamily(page);
      return result("page", page);
    }
    if (this.env.isInstalled(family)) return result("installed", family);
    if (await this.env.loadLocal(family, "regular")) {
      this.own.add(key);
      await Promise.all(VARIANTS.slice(1).map((v) => this.env.loadLocal(family, v)));
      return result("installed", family);
    }
    const sub = METRIC_SUBSTITUTES[key];
    if (sub) {
      const faces = await this.loadBundled(sub);
      if (Object.keys(faces).length) return result("substitute", sub, faces);
    }
    return result("default", DEFAULT_FAMILY, await this.loadBundled(DEFAULT_FAMILY));
  }
  /**
   * Família embarcada da `baseUrl`, uma vez: baixa SÓ a regular. As outras
   * variantes vêm quando alguém as usa — quem desenha avisa pelo cssStack
   * (variante), quem mede/embute pede loadFace — e chegam UMA vez, para todos.
   * O objeto `Faces` é compartilhado: variantes que chegarem depois aparecem
   * em toda resolução que usa o arquivo.
   */
  loadBundled(family) {
    const b = BUNDLED[family.toLowerCase()];
    if (!b || !this.baseUrl) return Promise.resolve({});
    let p = this.bundledLoads.get(b.file);
    if (!p) {
      const base = this.baseUrl;
      p = (async () => {
        const faces = {};
        const bytes = await this.env.fetchBytes(`${base}/${bundledFileName(b.file, "regular")}`);
        if (!bytes || !await this.env.addFace(b.family, "regular", bytes)) {
          this.bundledLoads.delete(b.file);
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
  loadBundledFace(b, faces, v) {
    if (faces[v]) return Promise.resolve(faces[v]);
    if (!this.baseUrl || !faces.regular) return Promise.resolve(void 0);
    const key = `${b.file}|${v}`;
    let p = this.faceLoads.get(key);
    if (!p) {
      const url = `${this.baseUrl}/${bundledFileName(b.file, v)}`;
      p = (async () => {
        const bytes = await this.env.fetchBytes(url);
        if (!bytes) return void 0;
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
};

// src/refs.ts
var COL_RE = /([A-Z]+)(\d+)/;
function refToRowCol(ref) {
  const m = COL_RE.exec(ref);
  if (!m) throw new Error(`Refer\xEAncia de c\xE9lula inv\xE1lida: ${ref}`);
  const col = m[1].split("").reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
  return { col, row: parseInt(m[2], 10) };
}
function rowColToRef(col, row) {
  let c = col;
  let letters = "";
  while (c > 0) {
    const rem = (c - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    c = Math.floor((c - 1) / 26);
  }
  return `${letters}${row}`;
}
var CFB_SIGNATURE = [208, 207, 17, 224, 161, 177, 26, 225];
function isCompoundBytes(bytes) {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== CFB_SIGNATURE[i]) return false;
  return true;
}

export {
  variantOf,
  FontResolver,
  refToRowCol,
  rowColToRef,
  isCompoundBytes
};
