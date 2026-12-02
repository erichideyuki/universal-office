import "./chunks/chunk-V3VHJHMS.js";
import {
  FontResolver,
  refToRowCol,
  rowColToRef,
  variantOf
} from "./chunks/chunk-BPUCEOGK.js";
import {
  onBrowserLangChange,
  pickLabels,
  reportRecovery,
  uiLang
} from "./chunks/chunk-3MZY4VAO.js";

// ../../../shared/ui/src/plugin-registry.ts
var PluginRegistry = class {
  constructor(hooks) {
    this.hooks = hooks;
  }
  hooks;
  plugins = /* @__PURE__ */ new Map();
  connected = /* @__PURE__ */ new Set();
  /** o que o registro instalou em cada instância (inclusive desconectadas) */
  installed = /* @__PURE__ */ new WeakMap();
  /** Registra (ou troca, pelo id) e instala nas instâncias conectadas. */
  register(plugin) {
    this.plugins.set(plugin.id, plugin);
    for (const host of this.connected) this.sync(host);
  }
  /** Tira do registro e das instâncias conectadas que o receberam por ele. */
  unregister(id) {
    if (!this.plugins.delete(id)) return false;
    for (const host of this.connected) this.sync(host);
    return true;
  }
  /** Plugins registrados, na ordem de registro. */
  list() {
    return [...this.plugins.values()];
  }
  /** A instância entrou no documento: recebe os registrados (e perde os que
   *  saíram do registro enquanto estava fora). */
  connect(host) {
    this.connected.add(host);
    this.sync(host);
  }
  disconnect(host) {
    this.connected.delete(host);
  }
  sync(host) {
    let mine = this.installed.get(host);
    if (!mine) this.installed.set(host, mine = /* @__PURE__ */ new Map());
    for (const [id, plugin] of [...mine]) {
      if (this.plugins.get(id) === plugin) continue;
      mine.delete(id);
      this.attempt("uninstall", plugin, () => this.hooks.uninstall(host, plugin));
    }
    for (const plugin of this.plugins.values()) {
      if (mine.has(plugin.id)) continue;
      if (this.attempt("install", plugin, () => this.hooks.install(host, plugin))) mine.set(plugin.id, plugin);
    }
  }
  attempt(what, plugin, fn) {
    try {
      return fn() !== false;
    } catch (e) {
      console.warn(`[${this.hooks.name}] plugin "${plugin.id}": ${what === "install" ? "install" : "uninstall"} failed`, e);
      return false;
    }
  }
};

// ../../../shared/ui/src/color-scheme.ts
var LIGHT = "rgb(0, 0, 1)";
var DARK = "rgb(0, 0, 2)";
var PROBE_CSS = `position:absolute;top:0;left:0;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);pointer-events:none;color:light-dark(${LIGHT},${DARK});background-color:light-dark(${LIGHT},${DARK});transition:background-color 1ms`;
var prefersDark = () => typeof matchMedia === "function" && !!matchMedia("(prefers-color-scheme: dark)")?.matches;
function schemeFromColorScheme(value, osDark = prefersDark()) {
  const t = (value ?? "").trim().toLowerCase().split(/\s+/);
  const light = t.includes("light"), dark = t.includes("dark");
  if (dark && !light) return "dark";
  if (dark && light) return osDark ? "dark" : "light";
  return "light";
}
function schemeFromProbeColor(color) {
  const m = /^rgba?\(\s*0\s*,\s*0\s*,\s*([\d.]+)\s*[,)]/.exec((color ?? "").trim());
  if (!m) return null;
  const b = Number(m[1]);
  if (!(b >= 0.5 && b <= 2.5)) return null;
  return b >= 1.5 ? "dark" : "light";
}
function themeMode(value) {
  return value === "light" || value === "dark" ? value : "auto";
}
function forceColorScheme(root, scheme) {
  let s = root.querySelector("style[data-uo-scheme]");
  if (!scheme) {
    s?.remove();
    return;
  }
  if (!s) {
    s = document.createElement("style");
    s.setAttribute("data-uo-scheme", "");
    root.prepend(s);
  }
  const css = `:host { color-scheme: ${scheme} !important; }`;
  if (s.textContent !== css) s.textContent = css;
}
var ColorSchemeWatcher = class {
  constructor(root, host, onChange) {
    this.root = root;
    this.host = host;
    this.onChange = onChange;
    this.probe = document.createElement("span");
    this.probe.className = "uo-scheme-probe";
    this.probe.setAttribute("aria-hidden", "true");
    this.probe.style.cssText = PROBE_CSS;
  }
  root;
  host;
  onChange;
  probe;
  value = "light";
  read0 = false;
  ac = null;
  ro = null;
  /** Tema efetivo agora (relido se ainda não conectado). */
  get scheme() {
    if (!this.ac) return this.read();
    return this.value;
  }
  get connected() {
    return !!this.ac;
  }
  connect() {
    if (this.ac) return;
    const ac = this.ac = new AbortController();
    const { signal } = ac;
    if (this.probe.parentNode !== this.root) this.root.appendChild(this.probe);
    const refresh = () => {
      this.refresh();
    };
    this.probe.addEventListener("transitionend", refresh, { signal });
    this.probe.addEventListener("transitioncancel", refresh, { signal });
    const mq = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
    if (mq?.addEventListener) {
      mq.addEventListener("change", refresh);
      signal.addEventListener("abort", () => mq.removeEventListener("change", refresh));
    }
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(refresh);
      this.ro.observe(this.host);
    }
    this.refresh();
  }
  disconnect() {
    this.ac?.abort();
    this.ac = null;
    this.ro?.disconnect();
    this.ro = null;
    this.probe.remove();
  }
  /** Relê o tema; avisa se mudou. Devolve o tema efetivo. */
  refresh() {
    const v = this.read();
    const first = !this.read0;
    this.read0 = true;
    if (v !== this.value) {
      this.value = v;
      if (!first) this.onChange(v);
    }
    return v;
  }
  read() {
    if (typeof getComputedStyle !== "function") return "light";
    const fromProbe = this.probe.isConnected ? schemeFromProbeColor(getComputedStyle(this.probe).color) : null;
    return fromProbe ?? schemeFromColorScheme(getComputedStyle(this.host).colorScheme);
  }
};

// src/grid-layout.ts
function bisectLE(arr, x) {
  let lo = 0, hi = arr.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = lo + hi >> 1;
    if ((arr[mid] ?? 0) <= x) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
function frozenExtent(edges, frozenCount) {
  return frozenCount > 0 ? edges[frozenCount] ?? 0 : 0;
}
function pxToIndex(edges, contentPx, frozenCount, scroll, maxIndex) {
  if (contentPx < 0) return null;
  const fpx = frozenExtent(edges, frozenCount);
  const x = contentPx < fpx ? contentPx : contentPx + scroll;
  const idx = bisectLE(edges, x) + 1;
  if (idx < 1 || idx > maxIndex) return null;
  return idx;
}
function indexScreenPos(edges, index, frozenCount, scroll) {
  const pos = edges[index - 1] ?? 0;
  return index <= frozenCount ? pos : pos - scroll;
}
function boundaryAt(edges, contentPx, frozenCount, scroll, maxIndex, tol = 3) {
  if (contentPx < 0) return null;
  const fpx = frozenExtent(edges, frozenCount);
  if (frozenCount > 0 && contentPx <= fpx + tol) {
    const k = bisectLE(edges, contentPx + tol);
    if (k >= 1 && k <= Math.min(frozenCount, maxIndex) && Math.abs((edges[k] ?? 0) - contentPx) <= tol) return k;
  }
  if (contentPx >= fpx || frozenCount === 0) {
    const x = contentPx + scroll;
    const k = bisectLE(edges, x + tol);
    if (k >= 1 && k <= maxIndex && k > frozenCount && Math.abs((edges[k] ?? 0) - x) <= tol) return k;
  }
  return null;
}
var MergeIndex = class {
  blocks = /* @__PURE__ */ new Map();
  big = [];
  constructor(rects) {
    for (const m of rects) {
      const bc1 = m.c1 - 1 >> 6, bc2 = m.c2 - 1 >> 6, br1 = m.r1 - 1 >> 6, br2 = m.r2 - 1 >> 6;
      if ((bc2 - bc1 + 1) * (br2 - br1 + 1) > 256) {
        this.big.push(m);
        continue;
      }
      for (let br = br1; br <= br2; br++) {
        for (let bc = bc1; bc <= bc2; bc++) {
          const k = br * 1024 + bc;
          const list = this.blocks.get(k);
          if (list) list.push(m);
          else this.blocks.set(k, [m]);
        }
      }
    }
  }
  /** Mescla que contém a célula (col,row), se houver. */
  at(col, row) {
    const list = this.blocks.get((row - 1 >> 6) * 1024 + (col - 1 >> 6));
    if (list) {
      for (const m of list) if (col >= m.c1 && col <= m.c2 && row >= m.r1 && row <= m.r2) return m;
    }
    for (const m of this.big) if (col >= m.c1 && col <= m.c2 && row >= m.r1 && row <= m.r2) return m;
    return void 0;
  }
};

// src/formula-tag.ts
var LANG_DECIMAL = { "pt-BR": ",", "en-US": "." };
function regionalDecimal(tag) {
  try {
    return new Intl.NumberFormat(tag).formatToParts(1.5).find((p) => p.type === "decimal")?.value;
  } catch {
    return void 0;
  }
}
function browserTag() {
  const nav = globalThis.navigator;
  return nav?.language || "pt-BR";
}
function formulaTag(tag) {
  const region = tag && tag.trim() || browserTag();
  const lang = /^pt\b/i.test(region) ? "pt-BR" : "en-US";
  const decimal = regionalDecimal(region) ?? LANG_DECIMAL[lang];
  const list = decimal === "," ? ";" : ",";
  return { lang, region, decimal, list };
}

// src/function-names-data.ts
var FUNCTION_CATALOG = {
  "pt-BR": [
    ["COUNT", "CONT.N\xDAM", 1, 255],
    ["IF", "SE", 2, 3],
    ["ISNA", "\xC9.N\xC3O.DISP", 1, 1],
    ["ISERROR", "\xC9ERROS", 1, 1],
    ["SUM", "SOMA", 1, 255],
    ["AVERAGE", "M\xC9DIA", 1, 255],
    ["MIN", "M\xCDNIMO", 1, 255],
    ["MAX", "M\xC1XIMO", 1, 255],
    ["ROW", "LIN", 0, 1],
    ["COLUMN", "COL", 0, 1],
    ["NA", "N\xC3O.DISP", 0, 0],
    ["NPV", "VPL", 2, 255],
    ["STDEV", "DESVPAD", 1, 255],
    ["DOLLAR", "MOEDA", 1, 2],
    ["FIXED", "DEF.N\xDAM.DEC", 1, 3],
    ["SIN", "SEN", 1, 1],
    ["COS", "COS", 1, 1],
    ["TAN", "TAN", 1, 1],
    ["ATAN", "ATAN", 1, 1],
    ["PI", "PI", 0, 0],
    ["SQRT", "RAIZ", 1, 1],
    ["EXP", "EXP", 1, 1],
    ["LN", "LN", 1, 1],
    ["LOG10", "LOG10", 1, 1],
    ["ABS", "ABS", 1, 1],
    ["INT", "INT", 1, 1],
    ["SIGN", "SINAL", 1, 1],
    ["ROUND", "ARRED", 2, 2],
    ["LOOKUP", "PROC", 2, 3],
    ["INDEX", "\xCDNDICE", 2, 4],
    ["REPT", "REPT", 2, 2],
    ["MID", "EXT.TEXTO", 3, 3],
    ["LEN", "N\xDAM.CARACT", 1, 1],
    ["VALUE", "VALOR", 1, 1],
    ["TRUE", "VERDADEIRO", 0, 0],
    ["FALSE", "FALSO", 0, 0],
    ["AND", "E", 1, 255],
    ["OR", "OU", 1, 255],
    ["NOT", "N\xC3O", 1, 1],
    ["MOD", "MOD", 2, 2],
    ["DCOUNT", "BDCONTAR", 3, 3],
    ["DSUM", "BDSOMA", 3, 3],
    ["DAVERAGE", "BDM\xC9DIA", 3, 3],
    ["DMIN", "BDM\xCDN", 3, 3],
    ["DMAX", "BDM\xC1X", 3, 3],
    ["DSTDEV", "BDEST", 3, 3],
    ["VAR", "VAR", 1, 255],
    ["DVAR", "BDVAREST", 3, 3],
    ["TEXT", "TEXTO", 2, 2],
    ["LINEST", "PROJ.LIN", 1, 4],
    ["TREND", "TEND\xCANCIA", 1, 4],
    ["LOGEST", "PROJ.LOG", 1, 4],
    ["GROWTH", "CRESCIMENTO", 1, 4],
    ["PV", "VP", 3, 5],
    ["FV", "VF", 3, 5],
    ["NPER", "NPER", 3, 5],
    ["PMT", "PGTO", 3, 5],
    ["RATE", "TAXA", 3, 6],
    ["MIRR", "MTIR", 3, 3],
    ["IRR", "TIR", 1, 2],
    ["RAND", "ALEAT\xD3RIO", 0, 0],
    ["MATCH", "CORRESP", 2, 3],
    ["DATE", "DATA", 3, 3],
    ["TIME", "TEMPO", 3, 3],
    ["DAY", "DIA", 1, 1],
    ["MONTH", "M\xCAS", 1, 1],
    ["YEAR", "ANO", 1, 1],
    ["WEEKDAY", "DIA.DA.SEMANA", 1, 2],
    ["HOUR", "HORA", 1, 1],
    ["MINUTE", "MINUTO", 1, 1],
    ["SECOND", "SEGUNDO", 1, 1],
    ["NOW", "AGORA", 0, 0],
    ["AREAS", "\xC1REAS", 1, 1],
    ["ROWS", "LINS", 1, 1],
    ["COLUMNS", "COLS", 1, 1],
    ["OFFSET", "DESLOC", 3, 5],
    ["SEARCH", "LOCALIZAR", 2, 3],
    ["TRANSPOSE", "TRANSPOR", 1, 1],
    ["TYPE", "TIPO", 1, 1],
    ["ATAN2", "ATAN2", 2, 2],
    ["ASIN", "ASEN", 1, 1],
    ["ACOS", "ACOS", 1, 1],
    ["CHOOSE", "ESCOLHER", 2, 255],
    ["HLOOKUP", "PROCH", 3, 4],
    ["VLOOKUP", "PROCV", 3, 4],
    ["ISREF", "\xC9REF", 1, 1],
    ["LOG", "LOG", 1, 2],
    ["CHAR", "CARACT", 1, 1],
    ["LOWER", "MIN\xDASCULA", 1, 1],
    ["UPPER", "MAI\xDASCULA", 1, 1],
    ["PROPER", "PRI.MAI\xDASCULA", 1, 1],
    ["LEFT", "ESQUERDA", 1, 2],
    ["RIGHT", "DIREITA", 1, 2],
    ["EXACT", "EXATO", 2, 2],
    ["TRIM", "ARRUMAR", 1, 1],
    ["REPLACE", "MUDAR", 4, 4],
    ["SUBSTITUTE", "SUBSTITUIR", 3, 4],
    ["CODE", "C\xD3DIGO", 1, 1],
    ["FIND", "PROCURAR", 2, 3],
    ["CELL", "C\xC9L", 1, 2],
    ["ISERR", "\xC9ERRO", 1, 1],
    ["ISTEXT", "\xC9TEXTO", 1, 1],
    ["ISNUMBER", "\xC9N\xDAM", 1, 1],
    ["ISBLANK", "\xC9C\xC9L.VAZIA", 1, 1],
    ["T", "T", 1, 1],
    ["N", "N", 1, 1],
    ["DATEVALUE", "DATA.VALOR", 1, 1],
    ["TIMEVALUE", "VALOR.TEMPO", 1, 1],
    ["SLN", "DPD", 3, 3],
    ["SYD", "SDA", 4, 4],
    ["DDB", "BDD", 4, 5],
    ["INDIRECT", "INDIRETO", 1, 2],
    ["CLEAN", "TIRAR", 1, 1],
    ["MDETERM", "MATRIZ.DETERM", 1, 1],
    ["MINVERSE", "MATRIZ.INVERSO", 1, 1],
    ["MMULT", "MATRIZ.MULT", 2, 2],
    ["IPMT", "IPGTO", 4, 6],
    ["PPMT", "PPGTO", 4, 6],
    ["COUNTA", "CONT.VALORES", 1, 255],
    ["PRODUCT", "MULT", 1, 255],
    ["FACT", "FATORIAL", 1, 1],
    ["DPRODUCT", "BDMULTIPL", 3, 3],
    ["ISNONTEXT", "\xC9.N\xC3O.TEXTO", 1, 1],
    ["STDEVP", "DESVPADP", 1, 255],
    ["VARP", "VARP", 1, 255],
    ["DSTDEVP", "BDDESVPA", 3, 3],
    ["DVARP", "BDVARP", 3, 3],
    ["TRUNC", "TRUNCAR", 1, 2],
    ["ISLOGICAL", "\xC9L\xD3GICO", 1, 1],
    ["DCOUNTA", "BDCONTARA", 3, 3],
    ["USDOLLAR", "MOEDA.US", 1, 2],
    ["FINDB", "PROCURARB", 2, 3],
    ["SEARCHB", "LOCALIZARB", 2, 3],
    ["REPLACEB", "SUBSTITUIRB", 4, 4],
    ["LEFTB", "ESQUERDAB", 1, 2],
    ["RIGHTB", "DIREITAB", 1, 2],
    ["MIDB", "EXT.TEXTOB", 3, 3],
    ["LENB", "N\xDAM.CARACTB", 1, 1],
    ["ROUNDUP", "ARREDONDAR.PARA.CIMA", 2, 2],
    ["ROUNDDOWN", "ARREDONDAR.PARA.BAIXO", 2, 2],
    ["ASC", "ASC", 1, 1],
    ["DBCS", "DBCS", 1, 1],
    ["RANK", "ORDEM", 2, 3],
    ["ADDRESS", "ENDERE\xC7O", 2, 5],
    ["DAYS360", "DIAS360", 2, 3],
    ["TODAY", "HOJE", 0, 0],
    ["VDB", "BDV", 5, 7],
    ["MEDIAN", "MED", 1, 255],
    ["SUMPRODUCT", "SOMARPRODUTO", 1, 255],
    ["SINH", "SENH", 1, 1],
    ["COSH", "COSH", 1, 1],
    ["TANH", "TANH", 1, 1],
    ["ASINH", "ASENH", 1, 1],
    ["ACOSH", "ACOSH", 1, 1],
    ["ATANH", "ATANH", 1, 1],
    ["DGET", "BDEXTRAIR", 3, 3],
    ["INFO", "INFORMA\xC7\xC3O", 1, 1],
    ["DB", "BD", 4, 5],
    ["FREQUENCY", "FREQ\xDC\xCANCIA", 2, 2],
    ["ERROR.TYPE", "TIPO.ERRO", 1, 1],
    ["AVEDEV", "DESV.M\xC9DIO", 1, 255],
    ["BETADIST", "DISTBETA", 3, 5],
    ["GAMMALN", "LNGAMA", 1, 1],
    ["BETAINV", "BETA.ACUM.INV", 3, 5],
    ["BINOMDIST", "DISTRBINOM", 4, 4],
    ["CHIDIST", "DIST.QUI", 2, 2],
    ["CHIINV", "INV.QUI", 2, 2],
    ["COMBIN", "COMBIN", 2, 2],
    ["CONFIDENCE", "INT.CONFIAN\xC7A", 3, 3],
    ["CRITBINOM", "CRIT.BINOM", 3, 3],
    ["EVEN", "PAR", 1, 1],
    ["EXPONDIST", "DISTEXPON", 3, 3],
    ["FDIST", "DISTF", 3, 3],
    ["FINV", "INVF", 3, 3],
    ["FISHER", "FISHER", 1, 1],
    ["FISHERINV", "FISHERINV", 1, 1],
    ["FLOOR", "ARREDMULTB", 2, 2],
    ["GAMMADIST", "DISTGAMA", 4, 4],
    ["GAMMAINV", "INVGAMA", 3, 3],
    ["CEILING", "TETO", 2, 2],
    ["HYPGEOMDIST", "DIST.HIPERGEOM", 4, 4],
    ["LOGNORMDIST", "DIST.LOGNORMAL", 3, 3],
    ["LOGINV", "INVLOG", 3, 3],
    ["NEGBINOMDIST", "DIST.BIN.NEG", 3, 3],
    ["NORMDIST", "DISTNORM", 4, 4],
    ["NORMSDIST", "DISTNORMP", 1, 1],
    ["NORMINV", "INV.NORM", 3, 3],
    ["NORMSINV", "INV.NORMP", 1, 1],
    ["STANDARDIZE", "PADRONIZAR", 3, 3],
    ["ODD", "\xCDMPAR", 1, 1],
    ["PERMUT", "PERMUT", 2, 2],
    ["POISSON", "POISSON", 3, 3],
    ["TDIST", "DISTT", 3, 3],
    ["WEIBULL", "WEIBULL", 4, 4],
    ["SUMXMY2", "SOMAXMY2", 2, 2],
    ["SUMX2MY2", "SOMAX2DY2", 2, 2],
    ["SUMX2PY2", "SOMAX2SY2", 2, 2],
    ["CHITEST", "TESTE.QUI", 2, 2],
    ["CORREL", "CORREL", 2, 2],
    ["COVAR", "COVAR", 2, 2],
    ["FORECAST", "PREVIS\xC3O", 3, 3],
    ["FTEST", "TESTEF", 2, 2],
    ["INTERCEPT", "INTERCEP\xC7\xC3O", 2, 2],
    ["PEARSON", "PEARSON", 2, 2],
    ["RSQ", "RQUAD", 2, 2],
    ["STEYX", "EPADYX", 2, 2],
    ["SLOPE", "INCLINA\xC7\xC3O", 2, 2],
    ["TTEST", "TESTET", 4, 4],
    ["PROB", "PROB", 3, 4],
    ["DEVSQ", "DESVQ", 1, 255],
    ["GEOMEAN", "M\xC9DIA.GEOM\xC9TRICA", 1, 255],
    ["HARMEAN", "M\xC9DIA.HARM\xD4NICA", 1, 255],
    ["SUMSQ", "SOMAQUAD", 1, 255],
    ["KURT", "CURT", 1, 255],
    ["SKEW", "DISTOR\xC7\xC3O", 1, 255],
    ["ZTEST", "TESTEZ", 2, 3],
    ["LARGE", "MAIOR", 2, 2],
    ["SMALL", "MENOR", 2, 2],
    ["QUARTILE", "QUARTIL", 2, 2],
    ["PERCENTILE", "PERCENTIL", 2, 2],
    ["PERCENTRANK", "ORDEM.PORCENTUAL", 2, 3],
    ["MODE", "MODO", 1, 255],
    ["TRIMMEAN", "M\xC9DIA.INTERNA", 2, 2],
    ["TINV", "INVT", 2, 2],
    ["CONCATENATE", "CONCATENAR", 1, 255],
    ["POWER", "POT\xCANCIA", 2, 2],
    ["RADIANS", "RADIANOS", 1, 1],
    ["DEGREES", "GRAUS", 1, 1],
    ["SUBTOTAL", "SUBTOTAL", 2, 255],
    ["SUMIF", "SOMASE", 2, 3],
    ["COUNTIF", "CONT.SE", 2, 2],
    ["COUNTBLANK", "CONTAR.VAZIO", 1, 1],
    ["ISPMT", "\xC9PGTO", 4, 4],
    ["DATEDIF", "DATADIF", 3, 3],
    ["DATESTRING", "DATA.S\xC9RIE", 1, 1],
    ["NUMBERSTRING", "SEQ\xDC\xCANCIA.N\xDAMERO", 2, 2],
    ["ROMAN", "ROMANO", 1, 2],
    ["GETPIVOTDATA", "INFODADOSTABELADIN\xC2MICA", 2, 254],
    ["HYPERLINK", "HIPERLINK", 1, 2],
    ["PHONETIC", "FON\xC9TICA", 1, 1],
    ["AVERAGEA", "M\xC9DIAA", 1, 255],
    ["MAXA", "M\xC1XIMOA", 1, 255],
    ["MINA", "M\xCDNIMOA", 1, 255],
    ["STDEVPA", "DESVPADPA", 1, 255],
    ["VARPA", "VARPA", 1, 255],
    ["STDEVA", "DESVPADA", 1, 255],
    ["VARA", "VARA", 1, 255],
    ["BAHTTEXT", "BAHTTEXT", 1, 1],
    ["THAIDAYOFWEEK", "THAIDAYOFWEEK", 1, 1],
    ["THAIDIGIT", "THAIDIGIT", 1, 1],
    ["THAIMONTHOFYEAR", "THAIMONTHOFYEAR", 1, 1],
    ["THAINUMSOUND", "THAINUMSOUND", 1, 1],
    ["THAINUMSTRING", "THAINUMSTRING", 1, 1],
    ["THAISTRINGLENGTH", "THAISTRINGLENGTH", 1, 1],
    ["ISTHAIDIGIT", "ISTHAIDIGIT", 1, 1],
    ["ROUNDBAHTDOWN", "ROUNDBAHTDOWN", 1, 1],
    ["ROUNDBAHTUP", "ROUNDBAHTUP", 1, 1],
    ["THAIYEAR", "THAIYEAR", 1, 1],
    ["RTD", "RTD", 3, 255],
    ["CUBEVALUE", "VALORCUBO", 1, 255],
    ["CUBEMEMBER", "MEMBROCUBO", 2, 3],
    ["CUBEMEMBERPROPERTY", "PROPRIEDADEMEMBROCUBO", 3, 3],
    ["CUBERANKEDMEMBER", "MEMBROCLASSIFICADOCUBO", 3, 4],
    ["HEX2BIN", "HEXABIN", 1, 2],
    ["HEX2DEC", "HEXADEC", 1, 1],
    ["HEX2OCT", "HEXAOCT", 1, 2],
    ["DEC2BIN", "DECABIN", 1, 2],
    ["DEC2HEX", "DECAHEX", 1, 2],
    ["DEC2OCT", "DECAOCT", 1, 2],
    ["OCT2BIN", "OCTABIN", 1, 2],
    ["OCT2HEX", "OCTAHEX", 1, 2],
    ["OCT2DEC", "OCTADEC", 1, 1],
    ["BIN2DEC", "BINADEC", 1, 1],
    ["BIN2OCT", "BINAOCT", 1, 2],
    ["BIN2HEX", "BINAHEX", 1, 2],
    ["IMSUB", "IMSUBTR", 2, 2],
    ["IMDIV", "IMDIV", 2, 2],
    ["IMPOWER", "IMPOT", 2, 2],
    ["IMABS", "IMABS", 1, 1],
    ["IMSQRT", "IMRAIZ", 1, 1],
    ["IMLN", "IMLN", 1, 1],
    ["IMLOG2", "IMLOG2", 1, 1],
    ["IMLOG10", "IMLOG10", 1, 1],
    ["IMSIN", "IMSENO", 1, 1],
    ["IMCOS", "IMCOS", 1, 1],
    ["IMEXP", "IMEXP", 1, 1],
    ["IMARGUMENT", "IMARG", 1, 1],
    ["IMCONJUGATE", "IMCONJ", 1, 1],
    ["IMAGINARY", "IMAGIN\xC1RIO", 1, 1],
    ["IMREAL", "IMREAL", 1, 1],
    ["COMPLEX", "COMPLEXO", 2, 3],
    ["IMSUM", "IMSOMA", 1, 255],
    ["IMPRODUCT", "IMPROD", 1, 255],
    ["SERIESSUM", "SOMASEQ\xDC\xCANCIA", 4, 4],
    ["FACTDOUBLE", "FATDUPLO", 1, 1],
    ["SQRTPI", "RAIZPI", 1, 1],
    ["QUOTIENT", "QUOCIENTE", 2, 2],
    ["DELTA", "DELTA", 1, 2],
    ["GESTEP", "DEGRAU", 1, 2],
    ["ISEVEN", "\xC9PAR", 1, 1],
    ["ISODD", "\xC9IMPAR", 1, 1],
    ["MROUND", "MARRED", 2, 2],
    ["ERF", "FUNERRO", 1, 2],
    ["ERFC", "FUNERROCOMPL", 1, 1],
    ["BESSELJ", "BESSELJ", 2, 2],
    ["BESSELK", "BESSELK", 2, 2],
    ["BESSELY", "BESSELY", 2, 2],
    ["BESSELI", "BESSELI", 2, 2],
    ["XIRR", "XTIR", 2, 3],
    ["XNPV", "XVPL", 3, 3],
    ["PRICEMAT", "PRE\xC7OVENC", 5, 6],
    ["YIELDMAT", "LUCROVENC", 5, 6],
    ["INTRATE", "TAXAJUROS", 4, 5],
    ["RECEIVED", "RECEBER", 4, 5],
    ["DISC", "DESC", 4, 5],
    ["PRICEDISC", "PRE\xC7ODESC", 4, 5],
    ["YIELDDISC", "LUCRODESC", 4, 5],
    ["TBILLEQ", "OTN", 3, 3],
    ["TBILLPRICE", "OTNVALOR", 3, 3],
    ["TBILLYIELD", "OTNLUCRO", 3, 3],
    ["PRICE", "PRE\xC7O", 6, 7],
    ["YIELD", "LUCRO", 6, 7],
    ["DOLLARDE", "MOEDADEC", 2, 2],
    ["DOLLARFR", "MOEDAFRA", 2, 2],
    ["NOMINAL", "NOMINAL", 2, 2],
    ["EFFECT", "EFETIVA", 2, 2],
    ["CUMPRINC", "PGTOCAPACUM", 6, 6],
    ["CUMIPMT", "PGTOJURACUM", 6, 6],
    ["EDATE", "DATAM", 2, 2],
    ["EOMONTH", "FIMM\xCAS", 2, 2],
    ["YEARFRAC", "FRA\xC7\xC3OANO", 2, 3],
    ["COUPDAYBS", "CUPDIASINLIQ", 3, 4],
    ["COUPDAYS", "CUPDIAS", 3, 4],
    ["COUPDAYSNC", "CUPDIASPR\xD3X", 3, 4],
    ["COUPNCD", "CUPDATAPR\xD3X", 3, 4],
    ["COUPNUM", "CUPN\xDAM", 3, 4],
    ["COUPPCD", "CUPDATAANT", 3, 4],
    ["DURATION", "DURA\xC7\xC3O", 5, 6],
    ["MDURATION", "MDURA\xC7\xC3O", 5, 6],
    ["ODDLPRICE", "PRE\xC7O\xDALTINC", 7, 8],
    ["ODDLYIELD", "LUCRO\xDALTINC", 7, 8],
    ["ODDFPRICE", "PRE\xC7OPRIMINC", 8, 9],
    ["ODDFYIELD", "LUCROPRIMINC", 8, 9],
    ["RANDBETWEEN", "ALEAT\xD3RIOENTRE", 2, 2],
    ["WEEKNUM", "N\xDAMSEMANA", 1, 2],
    ["AMORDEGRC", "AMORDEGRC", 6, 7],
    ["AMORLINC", "AMORLINC", 6, 7],
    ["CONVERT", "CONVERTER", 3, 3],
    ["ACCRINT", "JUROSACUM", 6, 8],
    ["ACCRINTM", "JUROSACUMV", 4, 5],
    ["WORKDAY", "DIATRABALHO", 2, 3],
    ["NETWORKDAYS", "DIATRABALHOTOTAL", 2, 3],
    ["GCD", "MDC", 1, 255],
    ["MULTINOMIAL", "MULTINOMIAL", 1, 255],
    ["LCM", "MMC", 1, 255],
    ["FVSCHEDULE", "VFPLANO", 2, 2],
    ["CUBEKPIMEMBER", "MEMBROKPICUBO", 3, 4],
    ["CUBESET", "CONJUNTOCUBO", 2, 5],
    ["CUBESETCOUNT", "CONTAGEMCONJUNTOCUBO", 1, 1],
    ["IFERROR", "SEERRO", 2, 2],
    ["COUNTIFS", "CONT.SES", 2, 254],
    ["SUMIFS", "SOMASES", 3, 255],
    ["AVERAGEIF", "M\xC9DIASE", 2, 3],
    ["AVERAGEIFS", "M\xC9DIASES", 3, 255],
    ["AGGREGATE", "AGREGAR", 3, 254],
    ["BINOM.DIST", "DISTR.BINOM", 4, 4],
    ["BINOM.INV", "INV.BINOM", 3, 3],
    ["CONFIDENCE.NORM", "INT.CONFIAN\xC7A.NORM", 3, 3],
    ["CONFIDENCE.T", "INT.CONFIAN\xC7A.T", 3, 3],
    ["CHISQ.TEST", "TESTE.QUIQUA", 2, 2],
    ["F.TEST", "TESTE.F", 2, 2],
    ["COVARIANCE.P", "COVARIA\xC7\xC3O.P", 2, 2],
    ["COVARIANCE.S", "COVARIA\xC7\xC3O.S", 2, 2],
    ["EXPON.DIST", "DISTR.EXPON", 3, 3],
    ["GAMMA.DIST", "DIST.GAMA", 4, 4],
    ["GAMMA.INV", "INV.GAMA", 3, 3],
    ["MODE.MULT", "MODO.MULT", 1, 254],
    ["MODE.SNGL", "MODO.\xDANICO", 1, 254],
    ["NORM.DIST", "DIST.NORM.N", 4, 4],
    ["NORM.INV", "INV.NORM.N", 3, 3],
    ["PERCENTILE.EXC", "PERCENTIL.EXC", 2, 2],
    ["PERCENTILE.INC", "PERCENTIL.INC", 2, 2],
    ["PERCENTRANK.EXC", "ORDEM.PORCENTUAL.EXC", 2, 3],
    ["PERCENTRANK.INC", "ORDEM.PORCENTUAL.INC", 2, 3],
    ["POISSON.DIST", "DIST.POISSON", 3, 3],
    ["QUARTILE.EXC", "QUARTIL.EXC", 2, 2],
    ["QUARTILE.INC", "QUARTIL.INC", 2, 2],
    ["RANK.AVG", "ORDEM.M\xC9D", 2, 3],
    ["RANK.EQ", "ORDEM.EQ", 2, 3],
    ["STDEV.S", "DESVPAD.A", 1, 254],
    ["STDEV.P", "DESVPAD.P", 1, 254],
    ["T.DIST", "DIST.T", 3, 3],
    ["T.DIST.2T", "DIST.T.BC", 2, 2],
    ["T.DIST.RT", "DIST.T.CD", 2, 2],
    ["T.INV", "INV.T", 2, 2],
    ["T.INV.2T", "INV.T.BC", 2, 2],
    ["VAR.S", "VAR.A", 1, 254],
    ["VAR.P", "VAR.P", 1, 254],
    ["WEIBULL.DIST", "DIST.WEIBULL", 4, 4],
    ["NETWORKDAYS.INTL", "DIATRABALHOTOTAL.INTL", 2, 4],
    ["WORKDAY.INTL", "DIATRABALHO.INTL", 2, 4],
    ["ECMA.CEILING", "ECMA.TETO", 2, 2],
    ["ISO.CEILING", "ISO.TETO", 1, 2],
    ["BETA.DIST", "DIST.BETA", 4, 6],
    ["BETA.INV", "INV.BETA", 3, 5],
    ["CHISQ.DIST", "DIST.QUIQUA", 3, 3],
    ["CHISQ.DIST.RT", "DIST.QUIQUA.CD", 2, 2],
    ["CHISQ.INV", "INV.QUIQUA", 2, 2],
    ["CHISQ.INV.RT", "INV.QUIQUA.CD", 2, 2],
    ["F.DIST", "DIST.F", 4, 4],
    ["F.DIST.RT", "DIST.F.CD", 3, 3],
    ["F.INV", "INV.F", 3, 3],
    ["F.INV.RT", "INV.F.CD", 3, 3],
    ["HYPGEOM.DIST", "DIST.HIPERGEOM.N", 5, 5],
    ["LOGNORM.DIST", "DIST.LOGNORMAL.N", 4, 4],
    ["LOGNORM.INV", "INV.LOGNORMAL", 3, 3],
    ["NEGBINOM.DIST", "DIST.BIN.NEG.N", 4, 4],
    ["NORM.S.DIST", "DIST.NORMP.N", 2, 2],
    ["NORM.S.INV", "INV.NORMP.N", 1, 1],
    ["T.TEST", "TESTE.T", 4, 4],
    ["Z.TEST", "TESTE.Z", 2, 3],
    ["ERF.PRECISE", "FUNERRO.PRECISO", 1, 1],
    ["ERFC.PRECISE", "FUNERROCOMPL.PRECISO", 1, 1],
    ["GAMMALN.PRECISE", "LNGAMA.PRECISO", 1, 1],
    ["CEILING.PRECISE", "TETO.PRECISO", 1, 2],
    ["FLOOR.PRECISE", "ARREDMULTB.PRECISO", 1, 2],
    ["ACOT", "ACOT", 1, 1],
    ["ACOTH", "ACOTH", 1, 1],
    ["COT", "COT", 1, 1],
    ["COTH", "COTH", 1, 1],
    ["CSC", "COSEC", 1, 1],
    ["CSCH", "COSECH", 1, 1],
    ["SEC", "SEC", 1, 1],
    ["SECH", "SECH", 1, 1],
    ["IMTAN", "IMTAN", 1, 1],
    ["IMCOT", "IMCOT", 1, 1],
    ["IMCSC", "IMCOSEC", 1, 1],
    ["IMCSCH", "IMCOSECH", 1, 1],
    ["IMSEC", "IMSEC", 1, 1],
    ["IMSECH", "IMSECH", 1, 1],
    ["BITAND", "BITAND", 2, 2],
    ["BITOR", "BITOR", 2, 2],
    ["BITXOR", "BITXOR", 2, 2],
    ["BITLSHIFT", "DESLOCESQBIT", 2, 2],
    ["BITRSHIFT", "DESLOCDIRBIT", 2, 2],
    ["PERMUTATIONA", "PERMUTAS", 2, 2],
    ["COMBINA", "COMBINA", 2, 2],
    ["XOR", "XOR", 1, 254],
    ["PDURATION", "DURA\xC7\xC3OP", 3, 3],
    ["BASE", "BASE", 2, 3],
    ["DECIMAL", "DECIMAL", 2, 2],
    ["DAYS", "DIAS", 2, 2],
    ["BINOM.DIST.RANGE", "INTERV.DISTR.BINOM", 3, 4],
    ["GAMMA", "GAMA", 1, 1],
    ["SKEW.P", "DISTOR\xC7\xC3O.P", 1, 254],
    ["GAUSS", "GAUSS", 1, 1],
    ["PHI", "PHI", 1, 1],
    ["RRI", "TAXAJURO", 3, 3],
    ["UNICHAR", "CARACTUNICODE", 1, 1],
    ["UNICODE", "UNICODE", 1, 1],
    ["MUNIT", "MUNIT", 1, 1],
    ["ARABIC", "AR\xC1BICO", 1, 1],
    ["ISOWEEKNUM", "N\xDAMSEMANAISO", 1, 1],
    ["NUMBERVALUE", "VALORNUM\xC9RICO", 1, 3],
    ["SHEET", "PLAN", 0, 1],
    ["SHEETS", "PLANS", 0, 1],
    ["FORMULATEXT", "F\xD3RMULATEXTO", 1, 1],
    ["ISFORMULA", "\xC9F\xD3RMULA", 1, 1],
    ["IFNA", "SEN\xC3ODISP", 2, 2],
    ["CEILING.MATH", "TETO.MAT", 1, 3],
    ["FLOOR.MATH", "ARREDMULTB.MAT", 1, 3],
    ["IMSINH", "IMSENH", 1, 1],
    ["IMCOSH", "IMCOSH", 1, 1],
    ["FILTERXML", "FILTROXML", 2, 2],
    ["WEBSERVICE", "SERVI\xC7OWEB", 1, 1],
    ["ENCODEURL", "CODIFURL", 1, 1],
    ["FORECAST.ETS", "PREVIS\xC3O.ETS", 3, 6],
    ["FORECAST.ETS.CONFINT", "PREVIS\xC3O.ETS.CONFINT", 3, 7],
    ["FORECAST.ETS.SEASONALITY", "PREVIS\xC3O.ETS.SAZONALIDADE", 2, 4],
    ["FORECAST.LINEAR", "PREVIS\xC3O.LINEAR", 3, 3],
    ["FORECAST.ETS.STAT", "PREVIS\xC3O.ETS.STAT", 3, 6],
    ["MAXIFS", "M\xC1XIMOSES", 3, 253],
    ["MINIFS", "M\xCDNIMOSES", 3, 253],
    ["TEXTJOIN", "UNIRTEXTO", 3, 254],
    ["CONCAT", "CONCAT", 1, 254],
    ["IFS", "SES", 2, 254],
    ["SWITCH", "PAR\xC2METRO", 3, 254],
    ["FIELDVALUE", "VALORDOCAMPO", 2, 2],
    ["FILTER", "FILTRO", 2, 3],
    ["SORT", "CLASSIFICAR", 1, 4],
    ["UNIQUE", "\xDANICO", 1, 3],
    ["TEXTBEFORE", "TEXTOANTES", 2, 6],
    ["TEXTAFTER", "TEXTODEPOIS", 2, 6],
    ["TEXTSPLIT", "DIVIDIRTEXTO", 2, 6],
    ["XMATCH", "CORRESPX", 2, 4],
    ["XLOOKUP", "PROCX", 3, 6],
    ["SORTBY", "CLASSIFICARPOR", 2, 253],
    ["RANDARRAY", "MATRIZALEAT\xD3RIA", 0, 5],
    ["SEQUENCE", "SEQU\xCANCIA", 1, 4],
    ["STOCKHISTORY", "HIST\xD3RICODEA\xC7\xD5ES", 2, 254],
    ["WRAPROWS", "QUEBRARLINS", 2, 3],
    ["VSTACK", "EMPILHARV", 1, 254],
    ["HSTACK", "EMPILHARH", 1, 254],
    ["CHOOSEROWS", "ESCOLHERLINS", 2, 254],
    ["CHOOSECOLS", "ESCOLHERCOLS", 2, 254],
    ["LET", "LET", 3, 253],
    ["LAMBDA", "LAMBDA", 1, 254],
    ["MAKEARRAY", "MAKEARRAY", 3, 3],
    ["PERCENTOF", "PORCENTAGEMDE", 2, 2],
    ["VALUETOTEXT", "VALORPARATEXTO", 1, 2],
    ["ARRAYTOTEXT", "MATRIZPARATEXTO", 1, 2],
    ["TOCOL", "PARACOL", 1, 3],
    ["TOROW", "PARALIN", 1, 3],
    ["WRAPCOLS", "QUEBRARCOLS", 2, 3],
    ["MAP", "MAP", 2, 254],
    ["REDUCE", "REDUCE", 3, 3],
    ["SCAN", "SCAN", 3, 3],
    ["BYROW", "BYROW", 1, 2],
    ["BYCOL", "BYCOL", 1, 2],
    ["ISOMITTED", "ISOMITTED", 1, 1],
    ["EXPAND", "EXPANDIR", 2, 4],
    ["TAKE", "PEGAR", 2, 3],
    ["DROP", "DESCARTAR", 2, 3],
    ["IMAGE", "IMAGEM", 1, 5],
    ["GROUPBY", "AGRUPARPOR", 3, 8],
    ["PIVOTBY", "PIVOTAR", 4, 11],
    ["TRANSLATE", "TRADUZIR", 1, 3],
    ["DETECTLANGUAGE", "DETECTARIDIOMA", 1, 1],
    ["REGEXTEST", "REGEX.TESTAR", 2, 3],
    ["REGEXREPLACE", "REGEX.SUBSTITUIR", 3, 5],
    ["REGEXEXTRACT", "REGEX.EXTRAIR", 2, 4],
    ["TRIMRANGE", "APARARINTERVALO", 1, 3],
    ["IMPORTCSV", "IMPORTARCSV", 1, 5],
    ["IMPORTTEXT", "IMPORTARTEXTO", 1, 7]
  ],
  "en-US": [
    ["COUNT", "COUNT", 1, 255],
    ["IF", "IF", 2, 3],
    ["ISNA", "ISNA", 1, 1],
    ["ISERROR", "ISERROR", 1, 1],
    ["SUM", "SUM", 1, 255],
    ["AVERAGE", "AVERAGE", 1, 255],
    ["MIN", "MIN", 1, 255],
    ["MAX", "MAX", 1, 255],
    ["ROW", "ROW", 0, 1],
    ["COLUMN", "COLUMN", 0, 1],
    ["NA", "NA", 0, 0],
    ["NPV", "NPV", 2, 255],
    ["STDEV", "STDEV", 1, 255],
    ["DOLLAR", "DOLLAR", 1, 2],
    ["FIXED", "FIXED", 1, 3],
    ["SIN", "SIN", 1, 1],
    ["COS", "COS", 1, 1],
    ["TAN", "TAN", 1, 1],
    ["ATAN", "ATAN", 1, 1],
    ["PI", "PI", 0, 0],
    ["SQRT", "SQRT", 1, 1],
    ["EXP", "EXP", 1, 1],
    ["LN", "LN", 1, 1],
    ["LOG10", "LOG10", 1, 1],
    ["ABS", "ABS", 1, 1],
    ["INT", "INT", 1, 1],
    ["SIGN", "SIGN", 1, 1],
    ["ROUND", "ROUND", 2, 2],
    ["LOOKUP", "LOOKUP", 2, 3],
    ["INDEX", "INDEX", 2, 4],
    ["REPT", "REPT", 2, 2],
    ["MID", "MID", 3, 3],
    ["LEN", "LEN", 1, 1],
    ["VALUE", "VALUE", 1, 1],
    ["TRUE", "TRUE", 0, 0],
    ["FALSE", "FALSE", 0, 0],
    ["AND", "AND", 1, 255],
    ["OR", "OR", 1, 255],
    ["NOT", "NOT", 1, 1],
    ["MOD", "MOD", 2, 2],
    ["DCOUNT", "DCOUNT", 3, 3],
    ["DSUM", "DSUM", 3, 3],
    ["DAVERAGE", "DAVERAGE", 3, 3],
    ["DMIN", "DMIN", 3, 3],
    ["DMAX", "DMAX", 3, 3],
    ["DSTDEV", "DSTDEV", 3, 3],
    ["VAR", "VAR", 1, 255],
    ["DVAR", "DVAR", 3, 3],
    ["TEXT", "TEXT", 2, 2],
    ["LINEST", "LINEST", 1, 4],
    ["TREND", "TREND", 1, 4],
    ["LOGEST", "LOGEST", 1, 4],
    ["GROWTH", "GROWTH", 1, 4],
    ["PV", "PV", 3, 5],
    ["FV", "FV", 3, 5],
    ["NPER", "NPER", 3, 5],
    ["PMT", "PMT", 3, 5],
    ["RATE", "RATE", 3, 6],
    ["MIRR", "MIRR", 3, 3],
    ["IRR", "IRR", 1, 2],
    ["RAND", "RAND", 0, 0],
    ["MATCH", "MATCH", 2, 3],
    ["DATE", "DATE", 3, 3],
    ["TIME", "TIME", 3, 3],
    ["DAY", "DAY", 1, 1],
    ["MONTH", "MONTH", 1, 1],
    ["YEAR", "YEAR", 1, 1],
    ["WEEKDAY", "WEEKDAY", 1, 2],
    ["HOUR", "HOUR", 1, 1],
    ["MINUTE", "MINUTE", 1, 1],
    ["SECOND", "SECOND", 1, 1],
    ["NOW", "NOW", 0, 0],
    ["AREAS", "AREAS", 1, 1],
    ["ROWS", "ROWS", 1, 1],
    ["COLUMNS", "COLUMNS", 1, 1],
    ["OFFSET", "OFFSET", 3, 5],
    ["SEARCH", "SEARCH", 2, 3],
    ["TRANSPOSE", "TRANSPOSE", 1, 1],
    ["TYPE", "TYPE", 1, 1],
    ["ATAN2", "ATAN2", 2, 2],
    ["ASIN", "ASIN", 1, 1],
    ["ACOS", "ACOS", 1, 1],
    ["CHOOSE", "CHOOSE", 2, 255],
    ["HLOOKUP", "HLOOKUP", 3, 4],
    ["VLOOKUP", "VLOOKUP", 3, 4],
    ["ISREF", "ISREF", 1, 1],
    ["LOG", "LOG", 1, 2],
    ["CHAR", "CHAR", 1, 1],
    ["LOWER", "LOWER", 1, 1],
    ["UPPER", "UPPER", 1, 1],
    ["PROPER", "PROPER", 1, 1],
    ["LEFT", "LEFT", 1, 2],
    ["RIGHT", "RIGHT", 1, 2],
    ["EXACT", "EXACT", 2, 2],
    ["TRIM", "TRIM", 1, 1],
    ["REPLACE", "REPLACE", 4, 4],
    ["SUBSTITUTE", "SUBSTITUTE", 3, 4],
    ["CODE", "CODE", 1, 1],
    ["FIND", "FIND", 2, 3],
    ["CELL", "CELL", 1, 2],
    ["ISERR", "ISERR", 1, 1],
    ["ISTEXT", "ISTEXT", 1, 1],
    ["ISNUMBER", "ISNUMBER", 1, 1],
    ["ISBLANK", "ISBLANK", 1, 1],
    ["T", "T", 1, 1],
    ["N", "N", 1, 1],
    ["DATEVALUE", "DATEVALUE", 1, 1],
    ["TIMEVALUE", "TIMEVALUE", 1, 1],
    ["SLN", "SLN", 3, 3],
    ["SYD", "SYD", 4, 4],
    ["DDB", "DDB", 4, 5],
    ["INDIRECT", "INDIRECT", 1, 2],
    ["CLEAN", "CLEAN", 1, 1],
    ["MDETERM", "MDETERM", 1, 1],
    ["MINVERSE", "MINVERSE", 1, 1],
    ["MMULT", "MMULT", 2, 2],
    ["IPMT", "IPMT", 4, 6],
    ["PPMT", "PPMT", 4, 6],
    ["COUNTA", "COUNTA", 1, 255],
    ["PRODUCT", "PRODUCT", 1, 255],
    ["FACT", "FACT", 1, 1],
    ["DPRODUCT", "DPRODUCT", 3, 3],
    ["ISNONTEXT", "ISNONTEXT", 1, 1],
    ["STDEVP", "STDEVP", 1, 255],
    ["VARP", "VARP", 1, 255],
    ["DSTDEVP", "DSTDEVP", 3, 3],
    ["DVARP", "DVARP", 3, 3],
    ["TRUNC", "TRUNC", 1, 2],
    ["ISLOGICAL", "ISLOGICAL", 1, 1],
    ["DCOUNTA", "DCOUNTA", 3, 3],
    ["USDOLLAR", "USDOLLAR", 1, 2],
    ["FINDB", "FINDB", 2, 3],
    ["SEARCHB", "SEARCHB", 2, 3],
    ["REPLACEB", "REPLACEB", 4, 4],
    ["LEFTB", "LEFTB", 1, 2],
    ["RIGHTB", "RIGHTB", 1, 2],
    ["MIDB", "MIDB", 3, 3],
    ["LENB", "LENB", 1, 1],
    ["ROUNDUP", "ROUNDUP", 2, 2],
    ["ROUNDDOWN", "ROUNDDOWN", 2, 2],
    ["ASC", "ASC", 1, 1],
    ["DBCS", "DBCS", 1, 1],
    ["RANK", "RANK", 2, 3],
    ["ADDRESS", "ADDRESS", 2, 5],
    ["DAYS360", "DAYS360", 2, 3],
    ["TODAY", "TODAY", 0, 0],
    ["VDB", "VDB", 5, 7],
    ["MEDIAN", "MEDIAN", 1, 255],
    ["SUMPRODUCT", "SUMPRODUCT", 1, 255],
    ["SINH", "SINH", 1, 1],
    ["COSH", "COSH", 1, 1],
    ["TANH", "TANH", 1, 1],
    ["ASINH", "ASINH", 1, 1],
    ["ACOSH", "ACOSH", 1, 1],
    ["ATANH", "ATANH", 1, 1],
    ["DGET", "DGET", 3, 3],
    ["INFO", "INFO", 1, 1],
    ["DB", "DB", 4, 5],
    ["FREQUENCY", "FREQUENCY", 2, 2],
    ["ERROR.TYPE", "ERROR.TYPE", 1, 1],
    ["AVEDEV", "AVEDEV", 1, 255],
    ["BETADIST", "BETADIST", 3, 5],
    ["GAMMALN", "GAMMALN", 1, 1],
    ["BETAINV", "BETAINV", 3, 5],
    ["BINOMDIST", "BINOMDIST", 4, 4],
    ["CHIDIST", "CHIDIST", 2, 2],
    ["CHIINV", "CHIINV", 2, 2],
    ["COMBIN", "COMBIN", 2, 2],
    ["CONFIDENCE", "CONFIDENCE", 3, 3],
    ["CRITBINOM", "CRITBINOM", 3, 3],
    ["EVEN", "EVEN", 1, 1],
    ["EXPONDIST", "EXPONDIST", 3, 3],
    ["FDIST", "FDIST", 3, 3],
    ["FINV", "FINV", 3, 3],
    ["FISHER", "FISHER", 1, 1],
    ["FISHERINV", "FISHERINV", 1, 1],
    ["FLOOR", "FLOOR", 2, 2],
    ["GAMMADIST", "GAMMADIST", 4, 4],
    ["GAMMAINV", "GAMMAINV", 3, 3],
    ["CEILING", "CEILING", 2, 2],
    ["HYPGEOMDIST", "HYPGEOMDIST", 4, 4],
    ["LOGNORMDIST", "LOGNORMDIST", 3, 3],
    ["LOGINV", "LOGINV", 3, 3],
    ["NEGBINOMDIST", "NEGBINOMDIST", 3, 3],
    ["NORMDIST", "NORMDIST", 4, 4],
    ["NORMSDIST", "NORMSDIST", 1, 1],
    ["NORMINV", "NORMINV", 3, 3],
    ["NORMSINV", "NORMSINV", 1, 1],
    ["STANDARDIZE", "STANDARDIZE", 3, 3],
    ["ODD", "ODD", 1, 1],
    ["PERMUT", "PERMUT", 2, 2],
    ["POISSON", "POISSON", 3, 3],
    ["TDIST", "TDIST", 3, 3],
    ["WEIBULL", "WEIBULL", 4, 4],
    ["SUMXMY2", "SUMXMY2", 2, 2],
    ["SUMX2MY2", "SUMX2MY2", 2, 2],
    ["SUMX2PY2", "SUMX2PY2", 2, 2],
    ["CHITEST", "CHITEST", 2, 2],
    ["CORREL", "CORREL", 2, 2],
    ["COVAR", "COVAR", 2, 2],
    ["FORECAST", "FORECAST", 3, 3],
    ["FTEST", "FTEST", 2, 2],
    ["INTERCEPT", "INTERCEPT", 2, 2],
    ["PEARSON", "PEARSON", 2, 2],
    ["RSQ", "RSQ", 2, 2],
    ["STEYX", "STEYX", 2, 2],
    ["SLOPE", "SLOPE", 2, 2],
    ["TTEST", "TTEST", 4, 4],
    ["PROB", "PROB", 3, 4],
    ["DEVSQ", "DEVSQ", 1, 255],
    ["GEOMEAN", "GEOMEAN", 1, 255],
    ["HARMEAN", "HARMEAN", 1, 255],
    ["SUMSQ", "SUMSQ", 1, 255],
    ["KURT", "KURT", 1, 255],
    ["SKEW", "SKEW", 1, 255],
    ["ZTEST", "ZTEST", 2, 3],
    ["LARGE", "LARGE", 2, 2],
    ["SMALL", "SMALL", 2, 2],
    ["QUARTILE", "QUARTILE", 2, 2],
    ["PERCENTILE", "PERCENTILE", 2, 2],
    ["PERCENTRANK", "PERCENTRANK", 2, 3],
    ["MODE", "MODE", 1, 255],
    ["TRIMMEAN", "TRIMMEAN", 2, 2],
    ["TINV", "TINV", 2, 2],
    ["CONCATENATE", "CONCATENATE", 1, 255],
    ["POWER", "POWER", 2, 2],
    ["RADIANS", "RADIANS", 1, 1],
    ["DEGREES", "DEGREES", 1, 1],
    ["SUBTOTAL", "SUBTOTAL", 2, 255],
    ["SUMIF", "SUMIF", 2, 3],
    ["COUNTIF", "COUNTIF", 2, 2],
    ["COUNTBLANK", "COUNTBLANK", 1, 1],
    ["ISPMT", "ISPMT", 4, 4],
    ["DATEDIF", "DATEDIF", 3, 3],
    ["DATESTRING", "DATESTRING", 1, 1],
    ["NUMBERSTRING", "NUMBERSTRING", 2, 2],
    ["ROMAN", "ROMAN", 1, 2],
    ["GETPIVOTDATA", "GETPIVOTDATA", 2, 254],
    ["HYPERLINK", "HYPERLINK", 1, 2],
    ["PHONETIC", "PHONETIC", 1, 1],
    ["AVERAGEA", "AVERAGEA", 1, 255],
    ["MAXA", "MAXA", 1, 255],
    ["MINA", "MINA", 1, 255],
    ["STDEVPA", "STDEVPA", 1, 255],
    ["VARPA", "VARPA", 1, 255],
    ["STDEVA", "STDEVA", 1, 255],
    ["VARA", "VARA", 1, 255],
    ["BAHTTEXT", "BAHTTEXT", 1, 1],
    ["THAIDAYOFWEEK", "THAIDAYOFWEEK", 1, 1],
    ["THAIDIGIT", "THAIDIGIT", 1, 1],
    ["THAIMONTHOFYEAR", "THAIMONTHOFYEAR", 1, 1],
    ["THAINUMSOUND", "THAINUMSOUND", 1, 1],
    ["THAINUMSTRING", "THAINUMSTRING", 1, 1],
    ["THAISTRINGLENGTH", "THAISTRINGLENGTH", 1, 1],
    ["ISTHAIDIGIT", "ISTHAIDIGIT", 1, 1],
    ["ROUNDBAHTDOWN", "ROUNDBAHTDOWN", 1, 1],
    ["ROUNDBAHTUP", "ROUNDBAHTUP", 1, 1],
    ["THAIYEAR", "THAIYEAR", 1, 1],
    ["RTD", "RTD", 3, 255],
    ["CUBEVALUE", "CUBEVALUE", 1, 255],
    ["CUBEMEMBER", "CUBEMEMBER", 2, 3],
    ["CUBEMEMBERPROPERTY", "CUBEMEMBERPROPERTY", 3, 3],
    ["CUBERANKEDMEMBER", "CUBERANKEDMEMBER", 3, 4],
    ["HEX2BIN", "HEX2BIN", 1, 2],
    ["HEX2DEC", "HEX2DEC", 1, 1],
    ["HEX2OCT", "HEX2OCT", 1, 2],
    ["DEC2BIN", "DEC2BIN", 1, 2],
    ["DEC2HEX", "DEC2HEX", 1, 2],
    ["DEC2OCT", "DEC2OCT", 1, 2],
    ["OCT2BIN", "OCT2BIN", 1, 2],
    ["OCT2HEX", "OCT2HEX", 1, 2],
    ["OCT2DEC", "OCT2DEC", 1, 1],
    ["BIN2DEC", "BIN2DEC", 1, 1],
    ["BIN2OCT", "BIN2OCT", 1, 2],
    ["BIN2HEX", "BIN2HEX", 1, 2],
    ["IMSUB", "IMSUB", 2, 2],
    ["IMDIV", "IMDIV", 2, 2],
    ["IMPOWER", "IMPOWER", 2, 2],
    ["IMABS", "IMABS", 1, 1],
    ["IMSQRT", "IMSQRT", 1, 1],
    ["IMLN", "IMLN", 1, 1],
    ["IMLOG2", "IMLOG2", 1, 1],
    ["IMLOG10", "IMLOG10", 1, 1],
    ["IMSIN", "IMSIN", 1, 1],
    ["IMCOS", "IMCOS", 1, 1],
    ["IMEXP", "IMEXP", 1, 1],
    ["IMARGUMENT", "IMARGUMENT", 1, 1],
    ["IMCONJUGATE", "IMCONJUGATE", 1, 1],
    ["IMAGINARY", "IMAGINARY", 1, 1],
    ["IMREAL", "IMREAL", 1, 1],
    ["COMPLEX", "COMPLEX", 2, 3],
    ["IMSUM", "IMSUM", 1, 255],
    ["IMPRODUCT", "IMPRODUCT", 1, 255],
    ["SERIESSUM", "SERIESSUM", 4, 4],
    ["FACTDOUBLE", "FACTDOUBLE", 1, 1],
    ["SQRTPI", "SQRTPI", 1, 1],
    ["QUOTIENT", "QUOTIENT", 2, 2],
    ["DELTA", "DELTA", 1, 2],
    ["GESTEP", "GESTEP", 1, 2],
    ["ISEVEN", "ISEVEN", 1, 1],
    ["ISODD", "ISODD", 1, 1],
    ["MROUND", "MROUND", 2, 2],
    ["ERF", "ERF", 1, 2],
    ["ERFC", "ERFC", 1, 1],
    ["BESSELJ", "BESSELJ", 2, 2],
    ["BESSELK", "BESSELK", 2, 2],
    ["BESSELY", "BESSELY", 2, 2],
    ["BESSELI", "BESSELI", 2, 2],
    ["XIRR", "XIRR", 2, 3],
    ["XNPV", "XNPV", 3, 3],
    ["PRICEMAT", "PRICEMAT", 5, 6],
    ["YIELDMAT", "YIELDMAT", 5, 6],
    ["INTRATE", "INTRATE", 4, 5],
    ["RECEIVED", "RECEIVED", 4, 5],
    ["DISC", "DISC", 4, 5],
    ["PRICEDISC", "PRICEDISC", 4, 5],
    ["YIELDDISC", "YIELDDISC", 4, 5],
    ["TBILLEQ", "TBILLEQ", 3, 3],
    ["TBILLPRICE", "TBILLPRICE", 3, 3],
    ["TBILLYIELD", "TBILLYIELD", 3, 3],
    ["PRICE", "PRICE", 6, 7],
    ["YIELD", "YIELD", 6, 7],
    ["DOLLARDE", "DOLLARDE", 2, 2],
    ["DOLLARFR", "DOLLARFR", 2, 2],
    ["NOMINAL", "NOMINAL", 2, 2],
    ["EFFECT", "EFFECT", 2, 2],
    ["CUMPRINC", "CUMPRINC", 6, 6],
    ["CUMIPMT", "CUMIPMT", 6, 6],
    ["EDATE", "EDATE", 2, 2],
    ["EOMONTH", "EOMONTH", 2, 2],
    ["YEARFRAC", "YEARFRAC", 2, 3],
    ["COUPDAYBS", "COUPDAYBS", 3, 4],
    ["COUPDAYS", "COUPDAYS", 3, 4],
    ["COUPDAYSNC", "COUPDAYSNC", 3, 4],
    ["COUPNCD", "COUPNCD", 3, 4],
    ["COUPNUM", "COUPNUM", 3, 4],
    ["COUPPCD", "COUPPCD", 3, 4],
    ["DURATION", "DURATION", 5, 6],
    ["MDURATION", "MDURATION", 5, 6],
    ["ODDLPRICE", "ODDLPRICE", 7, 8],
    ["ODDLYIELD", "ODDLYIELD", 7, 8],
    ["ODDFPRICE", "ODDFPRICE", 8, 9],
    ["ODDFYIELD", "ODDFYIELD", 8, 9],
    ["RANDBETWEEN", "RANDBETWEEN", 2, 2],
    ["WEEKNUM", "WEEKNUM", 1, 2],
    ["AMORDEGRC", "AMORDEGRC", 6, 7],
    ["AMORLINC", "AMORLINC", 6, 7],
    ["CONVERT", "CONVERT", 3, 3],
    ["ACCRINT", "ACCRINT", 6, 8],
    ["ACCRINTM", "ACCRINTM", 4, 5],
    ["WORKDAY", "WORKDAY", 2, 3],
    ["NETWORKDAYS", "NETWORKDAYS", 2, 3],
    ["GCD", "GCD", 1, 255],
    ["MULTINOMIAL", "MULTINOMIAL", 1, 255],
    ["LCM", "LCM", 1, 255],
    ["FVSCHEDULE", "FVSCHEDULE", 2, 2],
    ["CUBEKPIMEMBER", "CUBEKPIMEMBER", 3, 4],
    ["CUBESET", "CUBESET", 2, 5],
    ["CUBESETCOUNT", "CUBESETCOUNT", 1, 1],
    ["IFERROR", "IFERROR", 2, 2],
    ["COUNTIFS", "COUNTIFS", 2, 254],
    ["SUMIFS", "SUMIFS", 3, 255],
    ["AVERAGEIF", "AVERAGEIF", 2, 3],
    ["AVERAGEIFS", "AVERAGEIFS", 3, 255],
    ["AGGREGATE", "AGGREGATE", 3, 254],
    ["BINOM.DIST", "BINOM.DIST", 4, 4],
    ["BINOM.INV", "BINOM.INV", 3, 3],
    ["CONFIDENCE.NORM", "CONFIDENCE.NORM", 3, 3],
    ["CONFIDENCE.T", "CONFIDENCE.T", 3, 3],
    ["CHISQ.TEST", "CHISQ.TEST", 2, 2],
    ["F.TEST", "F.TEST", 2, 2],
    ["COVARIANCE.P", "COVARIANCE.P", 2, 2],
    ["COVARIANCE.S", "COVARIANCE.S", 2, 2],
    ["EXPON.DIST", "EXPON.DIST", 3, 3],
    ["GAMMA.DIST", "GAMMA.DIST", 4, 4],
    ["GAMMA.INV", "GAMMA.INV", 3, 3],
    ["MODE.MULT", "MODE.MULT", 1, 254],
    ["MODE.SNGL", "MODE.SNGL", 1, 254],
    ["NORM.DIST", "NORM.DIST", 4, 4],
    ["NORM.INV", "NORM.INV", 3, 3],
    ["PERCENTILE.EXC", "PERCENTILE.EXC", 2, 2],
    ["PERCENTILE.INC", "PERCENTILE.INC", 2, 2],
    ["PERCENTRANK.EXC", "PERCENTRANK.EXC", 2, 3],
    ["PERCENTRANK.INC", "PERCENTRANK.INC", 2, 3],
    ["POISSON.DIST", "POISSON.DIST", 3, 3],
    ["QUARTILE.EXC", "QUARTILE.EXC", 2, 2],
    ["QUARTILE.INC", "QUARTILE.INC", 2, 2],
    ["RANK.AVG", "RANK.AVG", 2, 3],
    ["RANK.EQ", "RANK.EQ", 2, 3],
    ["STDEV.S", "STDEV.S", 1, 254],
    ["STDEV.P", "STDEV.P", 1, 254],
    ["T.DIST", "T.DIST", 3, 3],
    ["T.DIST.2T", "T.DIST.2T", 2, 2],
    ["T.DIST.RT", "T.DIST.RT", 2, 2],
    ["T.INV", "T.INV", 2, 2],
    ["T.INV.2T", "T.INV.2T", 2, 2],
    ["VAR.S", "VAR.S", 1, 254],
    ["VAR.P", "VAR.P", 1, 254],
    ["WEIBULL.DIST", "WEIBULL.DIST", 4, 4],
    ["NETWORKDAYS.INTL", "NETWORKDAYS.INTL", 2, 4],
    ["WORKDAY.INTL", "WORKDAY.INTL", 2, 4],
    ["ECMA.CEILING", "ECMA.CEILING", 2, 2],
    ["ISO.CEILING", "ISO.CEILING", 1, 2],
    ["BETA.DIST", "BETA.DIST", 4, 6],
    ["BETA.INV", "BETA.INV", 3, 5],
    ["CHISQ.DIST", "CHISQ.DIST", 3, 3],
    ["CHISQ.DIST.RT", "CHISQ.DIST.RT", 2, 2],
    ["CHISQ.INV", "CHISQ.INV", 2, 2],
    ["CHISQ.INV.RT", "CHISQ.INV.RT", 2, 2],
    ["F.DIST", "F.DIST", 4, 4],
    ["F.DIST.RT", "F.DIST.RT", 3, 3],
    ["F.INV", "F.INV", 3, 3],
    ["F.INV.RT", "F.INV.RT", 3, 3],
    ["HYPGEOM.DIST", "HYPGEOM.DIST", 5, 5],
    ["LOGNORM.DIST", "LOGNORM.DIST", 4, 4],
    ["LOGNORM.INV", "LOGNORM.INV", 3, 3],
    ["NEGBINOM.DIST", "NEGBINOM.DIST", 4, 4],
    ["NORM.S.DIST", "NORM.S.DIST", 2, 2],
    ["NORM.S.INV", "NORM.S.INV", 1, 1],
    ["T.TEST", "T.TEST", 4, 4],
    ["Z.TEST", "Z.TEST", 2, 3],
    ["ERF.PRECISE", "ERF.PRECISE", 1, 1],
    ["ERFC.PRECISE", "ERFC.PRECISE", 1, 1],
    ["GAMMALN.PRECISE", "GAMMALN.PRECISE", 1, 1],
    ["CEILING.PRECISE", "CEILING.PRECISE", 1, 2],
    ["FLOOR.PRECISE", "FLOOR.PRECISE", 1, 2],
    ["ACOT", "ACOT", 1, 1],
    ["ACOTH", "ACOTH", 1, 1],
    ["COT", "COT", 1, 1],
    ["COTH", "COTH", 1, 1],
    ["CSC", "CSC", 1, 1],
    ["CSCH", "CSCH", 1, 1],
    ["SEC", "SEC", 1, 1],
    ["SECH", "SECH", 1, 1],
    ["IMTAN", "IMTAN", 1, 1],
    ["IMCOT", "IMCOT", 1, 1],
    ["IMCSC", "IMCSC", 1, 1],
    ["IMCSCH", "IMCSCH", 1, 1],
    ["IMSEC", "IMSEC", 1, 1],
    ["IMSECH", "IMSECH", 1, 1],
    ["BITAND", "BITAND", 2, 2],
    ["BITOR", "BITOR", 2, 2],
    ["BITXOR", "BITXOR", 2, 2],
    ["BITLSHIFT", "BITLSHIFT", 2, 2],
    ["BITRSHIFT", "BITRSHIFT", 2, 2],
    ["PERMUTATIONA", "PERMUTATIONA", 2, 2],
    ["COMBINA", "COMBINA", 2, 2],
    ["XOR", "XOR", 1, 254],
    ["PDURATION", "PDURATION", 3, 3],
    ["BASE", "BASE", 2, 3],
    ["DECIMAL", "DECIMAL", 2, 2],
    ["DAYS", "DAYS", 2, 2],
    ["BINOM.DIST.RANGE", "BINOM.DIST.RANGE", 3, 4],
    ["GAMMA", "GAMMA", 1, 1],
    ["SKEW.P", "SKEW.P", 1, 254],
    ["GAUSS", "GAUSS", 1, 1],
    ["PHI", "PHI", 1, 1],
    ["RRI", "RRI", 3, 3],
    ["UNICHAR", "UNICHAR", 1, 1],
    ["UNICODE", "UNICODE", 1, 1],
    ["MUNIT", "MUNIT", 1, 1],
    ["ARABIC", "ARABIC", 1, 1],
    ["ISOWEEKNUM", "ISOWEEKNUM", 1, 1],
    ["NUMBERVALUE", "NUMBERVALUE", 1, 3],
    ["SHEET", "SHEET", 0, 1],
    ["SHEETS", "SHEETS", 0, 1],
    ["FORMULATEXT", "FORMULATEXT", 1, 1],
    ["ISFORMULA", "ISFORMULA", 1, 1],
    ["IFNA", "IFNA", 2, 2],
    ["CEILING.MATH", "CEILING.MATH", 1, 3],
    ["FLOOR.MATH", "FLOOR.MATH", 1, 3],
    ["IMSINH", "IMSINH", 1, 1],
    ["IMCOSH", "IMCOSH", 1, 1],
    ["FILTERXML", "FILTERXML", 2, 2],
    ["WEBSERVICE", "WEBSERVICE", 1, 1],
    ["ENCODEURL", "ENCODEURL", 1, 1],
    ["FORECAST.ETS", "FORECAST.ETS", 3, 6],
    ["FORECAST.ETS.CONFINT", "FORECAST.ETS.CONFINT", 3, 7],
    ["FORECAST.ETS.SEASONALITY", "FORECAST.ETS.SEASONALITY", 2, 4],
    ["FORECAST.LINEAR", "FORECAST.LINEAR", 3, 3],
    ["FORECAST.ETS.STAT", "FORECAST.ETS.STAT", 3, 6],
    ["MAXIFS", "MAXIFS", 3, 253],
    ["MINIFS", "MINIFS", 3, 253],
    ["TEXTJOIN", "TEXTJOIN", 3, 254],
    ["CONCAT", "CONCAT", 1, 254],
    ["IFS", "IFS", 2, 254],
    ["SWITCH", "SWITCH", 3, 254],
    ["FIELDVALUE", "FIELDVALUE", 2, 2],
    ["FILTER", "FILTER", 2, 3],
    ["SORT", "SORT", 1, 4],
    ["UNIQUE", "UNIQUE", 1, 3],
    ["TEXTBEFORE", "TEXTBEFORE", 2, 6],
    ["TEXTAFTER", "TEXTAFTER", 2, 6],
    ["TEXTSPLIT", "TEXTSPLIT", 2, 6],
    ["XMATCH", "XMATCH", 2, 4],
    ["XLOOKUP", "XLOOKUP", 3, 6],
    ["SORTBY", "SORTBY", 2, 253],
    ["RANDARRAY", "RANDARRAY", 0, 5],
    ["SEQUENCE", "SEQUENCE", 1, 4],
    ["STOCKHISTORY", "STOCKHISTORY", 2, 254],
    ["WRAPROWS", "WRAPROWS", 2, 3],
    ["VSTACK", "VSTACK", 1, 254],
    ["HSTACK", "HSTACK", 1, 254],
    ["CHOOSEROWS", "CHOOSEROWS", 2, 254],
    ["CHOOSECOLS", "CHOOSECOLS", 2, 254],
    ["LET", "LET", 3, 253],
    ["LAMBDA", "LAMBDA", 1, 254],
    ["MAKEARRAY", "MAKEARRAY", 3, 3],
    ["PERCENTOF", "PERCENTOF", 2, 2],
    ["VALUETOTEXT", "VALUETOTEXT", 1, 2],
    ["ARRAYTOTEXT", "ARRAYTOTEXT", 1, 2],
    ["TOCOL", "TOCOL", 1, 3],
    ["TOROW", "TOROW", 1, 3],
    ["WRAPCOLS", "WRAPCOLS", 2, 3],
    ["MAP", "MAP", 2, 254],
    ["REDUCE", "REDUCE", 3, 3],
    ["SCAN", "SCAN", 3, 3],
    ["BYROW", "BYROW", 1, 2],
    ["BYCOL", "BYCOL", 1, 2],
    ["ISOMITTED", "ISOMITTED", 1, 1],
    ["EXPAND", "EXPAND", 2, 4],
    ["TAKE", "TAKE", 2, 3],
    ["DROP", "DROP", 2, 3],
    ["IMAGE", "IMAGE", 1, 5],
    ["GROUPBY", "GROUPBY", 3, 8],
    ["PIVOTBY", "PIVOTBY", 4, 11],
    ["TRANSLATE", "TRANSLATE", 1, 3],
    ["DETECTLANGUAGE", "DETECTLANGUAGE", 1, 1],
    ["REGEXTEST", "REGEXTEST", 2, 3],
    ["REGEXREPLACE", "REGEXREPLACE", 3, 5],
    ["REGEXEXTRACT", "REGEXEXTRACT", 2, 4],
    ["TRIMRANGE", "TRIMRANGE", 1, 3],
    ["IMPORTCSV", "IMPORTCSV", 1, 5],
    ["IMPORTTEXT", "IMPORTTEXT", 1, 7]
  ]
};

// src/function-names.ts
var SORTED = /* @__PURE__ */ new Map();
function langOf(lang) {
  return lang && /^pt\b/i.test(lang) ? "pt-BR" : "en-US";
}
function functionNames(lang) {
  const id = langOf(lang);
  let l = SORTED.get(id);
  if (!l) {
    const coll = new Intl.Collator(id);
    l = FUNCTION_CATALOG[id].map(([canonical, name, minArgs, maxArgs]) => ({ name, canonical, minArgs, maxArgs })).sort((a, b) => coll.compare(a.name, b.name));
    SORTED.set(id, l);
  }
  return l;
}

// src/formula-autocomplete.ts
var ID_CHAR = /[\p{L}\p{N}_.\\]/u;
var ID_START = /[\p{L}_\\]/u;
var fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
function functionTokenAt(text, caret) {
  if (!text.startsWith("=") || caret < 2) return null;
  let q = "";
  for (let i = 1; i < caret; i++) {
    const ch = text[i];
    if (q) {
      if (ch === q) {
        if (text[i + 1] === q && i + 1 < caret) i++;
        else q = "";
      }
      continue;
    }
    if (ch === '"' || ch === "'") q = ch;
  }
  if (q) return null;
  let start = caret;
  while (start > 1 && ID_CHAR.test(text[start - 1])) start--;
  if (start === caret || !ID_START.test(text[start])) return null;
  const before = text[start - 1] ?? "";
  if (before === "!" || before === "[" || /[\d$]/.test(before)) return null;
  if (caret < text.length && ID_CHAR.test(text[caret])) return null;
  return { start, prefix: text.slice(start, caret) };
}
function matchFunctions(prefix, lang) {
  const p = fold(prefix);
  return namesFor(lang).filter((f) => fold(f.name).startsWith(p));
}
var NAMES = /* @__PURE__ */ new Map();
function namesFor(lang) {
  let l = NAMES.get(lang);
  if (!l) {
    l = functionNames(lang);
    NAMES.set(lang, l);
  }
  return l;
}
function callAt(text, caret) {
  if (!text.startsWith("=")) return null;
  const stack = [];
  let q = "";
  for (let i = 1; i < caret && i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === q) {
        if (text[i + 1] === q) i++;
        else q = "";
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      q = ch;
      continue;
    }
    if (ch === "(") {
      let s = i;
      while (s > 1 && ID_CHAR.test(text[s - 1])) s--;
      stack.push(s < i && ID_START.test(text[s]) ? text.slice(s, i) : null);
    } else if (ch === ")") stack.pop();
  }
  for (let k = stack.length - 1; k >= 0; k--) if (stack[k]) return stack[k];
  return null;
}
var FormulaAutocomplete = class {
  /** `host`: onde a lista e a dica são anexadas (posição fixa, pela tela). */
  constructor(host, locale) {
    this.host = host;
    this.locale = locale;
  }
  host;
  locale;
  input = null;
  list = null;
  tip = null;
  items = [];
  active = 0;
  token = null;
  ownKeys = false;
  /** Liga ao input. `ownKeys`: trata ↑/↓/Tab/Esc sozinho (input fora do componente). */
  attach(input, ownKeys = false) {
    this.detach();
    this.input = input;
    this.ownKeys = ownKeys;
    input.addEventListener("input", this.refresh);
    input.addEventListener("click", this.refresh);
    input.addEventListener("keyup", this.onKeyUp);
    if (ownKeys) input.addEventListener("keydown", this.onOwnKey, true);
    input.addEventListener("blur", this.onBlur);
    this.refresh();
  }
  detach() {
    const i = this.input;
    if (i) {
      i.removeEventListener("input", this.refresh);
      i.removeEventListener("click", this.refresh);
      i.removeEventListener("keyup", this.onKeyUp);
      i.removeEventListener("keydown", this.onOwnKey, true);
      i.removeEventListener("blur", this.onBlur);
    }
    this.input = null;
    this.hideList();
    this.hideTip();
  }
  /** A lista está aberta (o clique nela não deve encerrar a edição). */
  holdsFocus() {
    return !!this.list?.isConnected && this.pointerDown;
  }
  pointerDown = false;
  /** Tecla no input: true = consumida pela lista (↑, ↓, Tab, Esc). */
  handleKey(ev) {
    if (!this.list?.isConnected || !this.items.length) return false;
    switch (ev.key) {
      case "ArrowDown":
        this.move(1);
        break;
      case "ArrowUp":
        this.move(-1);
        break;
      case "Tab":
        this.accept(this.items[this.active]);
        break;
      case "Escape":
        this.hideList();
        break;
      default:
        return false;
    }
    ev.preventDefault();
    ev.stopPropagation();
    return true;
  }
  onOwnKey = (ev) => {
    if (this.handleKey(ev)) ev.stopImmediatePropagation();
  };
  onKeyUp = (ev) => {
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight" || ev.key === "Home" || ev.key === "End") this.refresh();
  };
  onBlur = () => {
    if (this.pointerDown) return;
    this.hideList();
    this.hideTip();
  };
  refresh = () => {
    const input = this.input;
    if (!input) return;
    const caret = input.selectionStart ?? input.value.length;
    const lang = this.locale().lang;
    const tok = functionTokenAt(input.value, caret);
    this.token = tok;
    this.items = tok ? matchFunctions(tok.prefix, lang) : [];
    this.active = 0;
    if (this.items.length) this.showList();
    else this.hideList();
    const call = this.items.length ? null : callAt(input.value, caret);
    if (call) this.showTip(call);
    else this.hideTip();
  };
  move(d) {
    this.active = (this.active + d + this.items.length) % this.items.length;
    this.renderList();
  }
  accept(f) {
    const input = this.input, tok = this.token;
    if (!input || !tok) return;
    const caret = input.selectionStart ?? input.value.length;
    const after = input.value.slice(caret);
    const paren = after.startsWith("(") ? "" : "(";
    input.value = input.value.slice(0, tok.start) + f.name + paren + after;
    const pos = tok.start + f.name.length + 1;
    input.setSelectionRange(pos, pos);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    this.refresh();
  }
  place(el) {
    const r = this.input.getBoundingClientRect();
    el.style.left = `${Math.round(r.left)}px`;
    el.style.top = `${Math.round(r.bottom + 2)}px`;
  }
  showList() {
    const list = this.list ??= this.makeList();
    if (!list.isConnected) this.host.appendChild(list);
    this.place(list);
    this.renderList();
  }
  makeList() {
    const list = document.createElement("div");
    list.setAttribute("role", "listbox");
    list.style.cssText = "position:fixed;z-index:20;min-width:180px;max-height:176px;overflow-y:auto;background:#fff;color:#1f1f1f;border:1px solid #c8c8c8;box-shadow:0 2px 6px rgba(0,0,0,.18);font:12px Segoe UI,Arial,sans-serif;padding:2px 0;";
    list.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      this.pointerDown = true;
      const item = ev.target.closest("[data-i]");
      if (item) this.accept(this.items[Number(item.dataset.i)]);
      this.pointerDown = false;
    });
    return list;
  }
  renderList() {
    const list = this.list;
    list.replaceChildren();
    this.items.forEach((f, i) => {
      const d = document.createElement("div");
      d.dataset.i = String(i);
      d.setAttribute("role", "option");
      d.textContent = f.name;
      d.style.cssText = `padding:2px 10px;cursor:default;white-space:nowrap;${i === this.active ? "background:#cfe3f7;" : ""}`;
      list.appendChild(d);
    });
    const a = list.children[this.active];
    if (a) {
      if (a.offsetTop < list.scrollTop) list.scrollTop = a.offsetTop;
      else if (a.offsetTop + a.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = a.offsetTop + a.offsetHeight - list.clientHeight;
    }
  }
  hideList() {
    this.list?.remove();
    this.items = [];
  }
  showTip(name) {
    const known = namesFor(this.locale().lang).find((f) => fold(f.name) === fold(name));
    if (!known) {
      this.hideTip();
      return;
    }
    const tip = this.tip ??= document.createElement("div");
    tip.textContent = known.name;
    tip.style.cssText = "position:fixed;z-index:20;background:#ffffe1;color:#1f1f1f;border:1px solid #a0a0a0;padding:1px 6px;font:600 11px Segoe UI,Arial,sans-serif;white-space:nowrap;pointer-events:none;";
    if (!tip.isConnected) this.host.appendChild(tip);
    this.place(tip);
  }
  hideTip() {
    this.tip?.remove();
  }
};

// src/universal-sheet.ts
var UI_TEXT = {
  en: {
    empty: "No .xlsx loaded",
    noWasm: "This browser cannot run WebAssembly, which the spreadsheet needs.",
    openFailed: "The workbook could not be opened.",
    engineFailed: "The spreadsheet engine stopped. Open the workbook again."
  },
  pt: {
    empty: "Nenhum .xlsx carregado",
    noWasm: "Este navegador n\xE3o executa WebAssembly, de que a planilha precisa.",
    openFailed: "N\xE3o foi poss\xEDvel abrir a pasta de trabalho.",
    engineFailed: "O motor da planilha parou. Abra a pasta de trabalho de novo."
  },
  es: {
    empty: "No se ha cargado ning\xFAn .xlsx",
    noWasm: "Este navegador no puede ejecutar WebAssembly, que la hoja de c\xE1lculo necesita.",
    openFailed: "No se pudo abrir el libro.",
    engineFailed: "El motor de la hoja de c\xE1lculo se detuvo. Vuelve a abrir el libro."
  }
};
var FRAME_CSS = `
.us-frame { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
.us-grid { position: relative; flex: 1 1 auto; width: 100%; min-height: 0; overflow: hidden; }
.us-topbar, .us-bottombar { flex: none; position: relative; z-index: 3; }
.us-topbar:empty, .us-bottombar:empty { display: none; }
.us-error { position: absolute; left: 0; top: 0; right: 0; padding: 16px 20px; z-index: 8; font: 14px 'Segoe UI', Arial, sans-serif;
  color: #8a1c1c; background: #fdecea; border-bottom: 1px solid #e0a3a3; }
.us-error[hidden] { display: none; }
`;
var HEADER_W = 46;
var HEADER_H = 22;
var DEFAULT_COL_W = 64;
var DEFAULT_ROW_H = 20;
var MAX_ROW_DEFAULT = 200;
var MAX_COL_DEFAULT = 52;
var DEFAULT_ACCENT = "#006d35";
var SAFE_LINK = /^(https?:|mailto:)/i;
var SHEET_FALLBACKS = ["Arial"];
var SHAPE_FALLBACKS = ["Calibri", "Aptos"];
var UniversalSheetElement = class _UniversalSheetElement extends HTMLElement {
  shadow = this.attachShadow({ mode: "open" });
  canvas = document.createElement("canvas");
  status = document.createElement("div");
  /** The visible message of `error` (role alert). */
  errorBox = document.createElement("div");
  /**
   * The inline cell editor: an `<input>` floating over the active cell while an edit is in progress. CREATED in `beginEdit()` and
   * REMOVED in `commitEdit()`/`cancelEdit()`.
   */
  editor = null;
  editing = null;
  /** The wrapper of the canvas, the status corner and the inline editor. */
  wrap = document.createElement("div");
  /** The shadow root's column: top bar, grid and bottom bar (empty bars disappear). */
  frame = document.createElement("div");
  topbarEl = document.createElement("div");
  bottombarEl = document.createElement("div");
  views = [];
  sheetIndex = 0;
  zoom = 1;
  scrollX = 0;
  scrollY = 0;
  /** The ACTIVE cell (where typing goes; the merge origin). */
  sel = { col: 1, row: 1 };
  /** The opposite corner of the selection (Shift+arrows, Shift+click, drag): the range goes from `sel` to `corner`. */
  corner = { col: 1, row: 1 };
  /** The selected range (1-based, inclusive), grown to hold whole merges. */
  range = { c1: 1, r1: 1, c2: 1, r2: 1 };
  /** Accumulated x per column edge (0..maxCol+1) at the zoom: the engine's edges. */
  xs = new Float64Array(0);
  ys = new Float64Array(0);
  /** Comment tooltip shown on hover. */
  commentTip = null;
  commentTipKey = "";
  /** Capture mode: no selection or overlays (pixel comparison with the reference app). */
  capture = false;
  /** The `formula-locale` as the shell needs it (language, region, separators). */
  fTag = formulaTag(this.getAttribute("formula-locale"));
  fileNameValue = void 0;
  /** Function autocomplete of the cell editor. */
  autocomplete = new FormulaAutocomplete(this.wrap, () => this.fTag);
  /**
   * `lang`: the INTERFACE language (the component's texts); without it, the browser's — English by default (@universal-office/ui).
   * Independent of `formula-locale` (the language of formulas and the region of numbers).
   */
  static get observedAttributes() {
    return ["formula-locale", "lang", "topbar", "bottombar", "toolbar", "hidden-commands", "theme"];
  }
  attributeChangedCallback(name, _old, value) {
    if (name === "formula-locale") {
      this.formulaLocale = value;
    } else if (name === "lang") {
      this.showError();
      this.paint();
      if (this.isConnected) void this.updateChrome();
    } else if (name === "theme") this.applyColorScheme();
    else if (this.isConnected) void this.updateChrome();
  }
  // ─────────────────────── bars (chrome) and plugins ───────────────────────
  /** Top bar (menus and tools, like Excel): attribute `topbar`. */
  get topbar() {
    return this.hasAttribute("topbar");
  }
  set topbar(v) {
    if (v) this.setAttribute("topbar", "");
    else this.removeAttribute("topbar");
  }
  /** Bottom bar (sheet tabs and status bar): attribute `bottombar`. */
  get bottombar() {
    return this.hasAttribute("bottombar");
  }
  set bottombar(v) {
    if (v) this.setAttribute("bottombar", "");
    else this.removeAttribute("bottombar");
  }
  /** Optional integration with the host app (Electron: native dialogs, window theme…) — see UniversalSheetHost. */
  host = null;
  chromeSync = null;
  chromeNotice = null;
  chromeReq = 0;
  noticeState = null;
  hiddenCommandList = null;
  /**
   * (Re)builds the bars from `topbar`/`bottombar`/`toolbar`/`lang`/plugins. The bars' module is imported on demand: without the
   * attributes the element loads none of it.
   */
  async updateChrome() {
    const topbar = this.topbar, bottombar = this.bottombar;
    const req = ++this.chromeReq;
    if (!topbar && !bottombar) {
      if (this.chromeSync) {
        this.chromeSync = null;
        this.chromeNotice = null;
        const { teardownChrome } = await import("./chunks/chrome-TJR2YGSD.js");
        if (req === this.chromeReq) teardownChrome(this);
      }
      return;
    }
    const { setupChrome, barKit } = await import("./chunks/chrome-TJR2YGSD.js");
    if (req !== this.chromeReq || !this.isConnected) return;
    const lang = uiLang(this);
    const handle = setupChrome(this, this.topbarEl, this.bottombarEl, { topbar, bottombar, lang, contributions: this.toolbarContributions(lang, barKit) });
    this.chromeSync = handle.sync;
    this.chromeNotice = handle.setNotice;
    handle.setNotice(this.noticeState);
  }
  /** The bars sync (button states) — once per frame. */
  syncChrome() {
    this.chromeSync?.();
  }
  /**
   * Ids hidden in the bars, menus, context menu and shortcuts — commands (`new`, `open`, `print`…), menus (`file`), groups and tabs.
   * Attribute `hidden-commands` (comma or space) or this property — as in the Write.
   */
  get hiddenCommands() {
    return this.hiddenCommandList ?? (this.getAttribute("hidden-commands") ?? "").split(/[\s,]+/).filter(Boolean);
  }
  set hiddenCommands(ids) {
    this.hiddenCommandList = [...ids];
    if (this.isConnected) void this.updateChrome();
  }
  /**
   * The host's notice band BETWEEN the title/menus row and the tools (as the Write). Only with `topbar`; survives a change of bar
   * and of language. `null` removes it.
   */
  setNotice(el, options = {}) {
    this.noticeState = el ? { el, tone: options.tone ?? "info" } : null;
    this.chromeNotice?.(this.noticeState);
  }
  /** The element of the current notice ({@link setNotice}), or null. */
  get notice() {
    return this.noticeState?.el ?? null;
  }
  /**
   * The parts of the open workbook whose damaged text (invalid UTF-8) was read with U+FFFD (gate SEC2 round 2); [] for a sound
   * file. Word and System.Xml refuse such a file; the sheet opens it, shows the recovery notice in the notice band (unless the
   * host has its own notice there) and dispatches `us-text-recovered` (`detail: { parts }`, before `us-ready`).
   */
  recoveredParts = [];
  /** The open workbook had damaged text that was recovered ({@link recoveredParts}). */
  get recovered() {
    return this.recoveredParts.length > 0;
  }
  // ── light/dark: the context's color-scheme (theme="light|dark" forces) ──
  colorScheme = new ColorSchemeWatcher(this.shadow, this, (scheme) => {
    this.dispatchEvent(new CustomEvent("us-theme-change", { detail: { theme: scheme } }));
  });
  /** The effective theme of the interface ('light' | 'dark'): the context's `color-scheme` or the `theme` attribute. */
  get effectiveTheme() {
    return this.colorScheme.scheme;
  }
  applyColorScheme() {
    const m = themeMode(this.getAttribute("theme"));
    forceColorScheme(this.shadow, m === "auto" ? null : m);
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }
  // ── plugins (the same model as <universal-write>) ──
  plugins = /* @__PURE__ */ new Map();
  pluginCleanups = /* @__PURE__ */ new Map();
  /** GLOBAL registry (`Quill.register`): every instance, now and later. */
  static registry = new PluginRegistry({
    name: "universal-sheet",
    install: (el, p) => {
      if (el.plugins.has(p.id)) return false;
      el.use(p);
      return true;
    },
    uninstall: (el, p) => {
      if (el.plugins.get(p.id) === p) el.unuse(p.id);
    }
  });
  static register(plugin) {
    _UniversalSheetElement.registry.register(plugin);
  }
  static unregister(id) {
    return _UniversalSheetElement.registry.unregister(id);
  }
  /** Installs a plugin on this instance (`setup` and, with bars, its `toolbar` contribution). */
  use(plugin) {
    if (!plugin?.id) throw new Error("plugin without an id");
    if (this.plugins.has(plugin.id)) throw new Error(`plugin "${plugin.id}" is already installed`);
    this.plugins.set(plugin.id, plugin);
    try {
      const cleanup = plugin.setup?.({ sheet: this });
      if (cleanup) this.pluginCleanups.set(plugin.id, cleanup);
    } catch (e) {
      this.plugins.delete(plugin.id);
      throw e;
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    return this;
  }
  /** Removes the plugin (calls the cleanup of its `setup`). */
  unuse(id) {
    const plugin = this.plugins.get(id);
    if (!plugin) return false;
    try {
      this.pluginCleanups.get(id)?.();
    } finally {
      this.pluginCleanups.delete(id);
      this.plugins.delete(id);
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    return true;
  }
  pluginIds() {
    return [...this.plugins.keys()];
  }
  /** The plugins' contributions to the bars; one that fails stays out (with a warning). */
  toolbarContributions(lang, ui) {
    const out = [];
    const kit = { ...ui, createBarButton: (o) => ui.createBarButton({ lang, ...o }) };
    for (const plugin of this.plugins.values()) {
      if (!plugin.toolbar) continue;
      try {
        out.push(plugin.toolbar({ sheet: this, lang, theme: this.effectiveTheme, ui: kit }));
      } catch (e) {
        console.warn(`[universal-sheet] plugin "${plugin.id}": toolbar failed`, e);
      }
    }
    return out;
  }
  /** The interface texts in the current language. */
  get uiText() {
    return pickLabels(this, UI_TEXT);
  }
  unsubscribeLang = null;
  /** Language/region of the formulas ("pt-BR", "en-US", …; null = the browser's). */
  get formulaLocale() {
    return this.fTag.region;
  }
  set formulaLocale(tag) {
    this.fTag = formulaTag(tag);
    const e = this.live();
    if (e) {
      try {
        e.cmd("set_locale", this.fTag.region || this.fTag.lang);
      } catch (x) {
        this.commandFailed("set_locale", x);
      }
    }
    if (this.views.length) {
      this.emitSelection();
      this.paint();
    }
  }
  /** The file's path/name (the bars set it from the title): the name of the exports' `&F`, the bars' title. */
  get fileName() {
    return this.fileNameValue;
  }
  set fileName(name) {
    this.fileNameValue = name;
  }
  constructor() {
    super();
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.cursor = "cell";
    this.canvas.tabIndex = 0;
    this.canvas.style.outline = "none";
    this.status.style.cssText = "position:absolute;left:0;top:0;background:#fff;border-bottom:1px solid #d3d3d3;border-right:1px solid #d3d3d3;height:" + HEADER_H + "px;width:" + HEADER_W + "px;display:flex;align-items:center;justify-content:center;font:600 11px/1 Segoe UI,Arial;color:#1f1f1f;z-index:2;pointer-events:none;";
    this.errorBox.className = "us-error";
    this.errorBox.setAttribute("role", "alert");
    this.errorBox.setAttribute("part", "error");
    this.errorBox.hidden = true;
    this.wrap.className = "us-grid";
    this.wrap.appendChild(this.status);
    this.wrap.appendChild(this.canvas);
    this.wrap.appendChild(this.errorBox);
    const style = document.createElement("style");
    style.textContent = FRAME_CSS;
    this.frame.className = "us-frame";
    this.topbarEl.className = "us-topbar";
    this.topbarEl.setAttribute("part", "topbar");
    this.bottombarEl.className = "us-bottombar";
    this.bottombarEl.setAttribute("part", "bottombar");
    this.frame.append(this.topbarEl, this.wrap, this.bottombarEl);
    this.shadow.append(style, this.frame);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.canvas.addEventListener("mousedown", this.onMouseDown);
    this.canvas.addEventListener("keydown", this.onKeyDown);
    this.canvas.addEventListener("dblclick", this.onDblClick);
    this.canvas.addEventListener("click", this.onClick);
    this.canvas.addEventListener("mousemove", this.onMouseMove);
    this.canvas.addEventListener("copy", this.onCopyEvent);
    this.canvas.addEventListener("cut", this.onCopyEvent);
    this.canvas.addEventListener("paste", this.onPasteEvent);
  }
  connectedCallback() {
    _UniversalSheetElement.registry.connect(this);
    this.applyColorScheme();
    this.colorScheme.connect();
    this.unsubscribeFonts ??= this.fontResolver.onChange(() => this.onFontsChanged());
    this.unsubscribeLang ??= onBrowserLangChange(() => {
      this.showError();
      this.paint();
      if (!this.hasAttribute("lang")) void this.updateChrome();
    });
    if (this.topbar || this.bottombar) void this.updateChrome();
    new ResizeObserver(() => {
      this.resize();
      this.paint();
    }).observe(this.canvas);
    this.resize();
    this.paint();
    const fontSet = document.fonts;
    fontSet?.ready.then(() => this.onFontsChanged()).catch(() => {
    });
    fontSet?.addEventListener?.("loadingdone", () => this.onFontsChanged());
  }
  disconnectedCallback() {
    _UniversalSheetElement.registry.disconnect(this);
    this.colorScheme.disconnect();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
    if (this.chromeSync) {
      this.chromeSync = null;
      this.chromeNotice = null;
      void import("./chunks/chrome-TJR2YGSD.js").then((m) => {
        if (!this.isConnected) m.teardownChrome(this);
      });
    }
    setTimeout(() => {
      if (!this.isConnected) this.closeSession();
    }, 0);
  }
  /**
   * Fonts that arrive later (an @font-face loads on first use; the resolver found a family) change the measured widths: when the
   * workbook's fonts measure differently now, the engine's measurement tables start over (cells, autofit, row fit, the drawings),
   * the rows are fitted again and the grid repaints.
   */
  onFontsChanged() {
    const e = this.live();
    if (e) {
      const sig = this.fontSignature(e);
      if (sig !== this.fontSig) {
        const first = this.fontSig === "";
        this.fontSig = sig;
        if (!first) {
          try {
            e.resetMetrics();
            const r = e.cmd("reset_measures");
            this.rustState = e.settleFit(this.host_(), r.state);
            this.recalcGrid();
            this.repositionEditor();
          } catch (x) {
            this.commandFailed("reset_measures", x);
          }
        }
      }
    }
    this.paint();
  }
  /** What the browser measures for the workbook's fonts now (a probe text per family and weight) and the metric family of each. */
  fontSignature(e) {
    const ctx = this.measureContext();
    const out = [];
    for (const name of ["Aptos Narrow", "Arial", ...e.fontNames()]) {
      const host = this.host_();
      out.push(host.metricFamily?.(name) ?? name);
      for (const bold of [false, true]) {
        ctx.font = `${bold ? "700" : "400"} 64px ${this.fontResolver.cssStack(name, SHEET_FALLBACKS, variantOf(bold, false))}`;
        out.push(String(ctx.measureText("0123456789 abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ").width));
      }
    }
    return out.join("|");
  }
  fontSig = "";
  get view() {
    return this.views[this.sheetIndex] ?? null;
  }
  // ───────────────────────── the engine ─────────────────────────
  // The workbook opens in `uo-sheet-editor.wasm` (the module with the viewer's display list, the calc and the editing session — one
  // download, one open, one instance); a `.xls` is converted first by `uo-xls.wasm`. The views of the element are light (the facts
  // the hit tests, the hover and the keyboard read); the edges `xs`/`ys` are the engine's `recalcGrid`; every cell read is a command
  // of the session. Record core/docs/modules/uo-xlsx.md "Sheet Rust-only (as built)".
  /** The editing session of the open workbook (null before `ready`, after a failure). */
  session = null;
  engineMod = null;
  static engineSource;
  measureCtx = null;
  /** Bumped by every load: a late answer of an earlier one is dropped. */
  openGen = 0;
  /** The promise of the current load (`ready`). */
  readyPromise = Promise.resolve();
  /** The sheet the engine's frames were activated for (-1: none yet). */
  paintedSheet = -1;
  /** What went wrong (`error`). */
  errorInfo = null;
  /** The names of the workbook's sheets (`getSheetNames`). */
  sheetNames = [];
  /** The Normal font of the workbook (name, size). */
  normalFont = ["Calibri", 11];
  /** The last state of the session. */
  rustState = null;
  /** The live preview of a header-edge drag (px at zoom 1). */
  dragPreview = null;
  /**
   * Where the engine's modules come from: `wasm` = `uo-sheet-editor.wasm`, `xlsWasm` = `uo-xls.wasm` (only for `.xls`), `exportWasm` =
   * `uo-sheet-export.wasm` (the first export); each a URL, bytes or a Response. Without it, the files next to the package's chunk.
   * `rules: 'ts-strict'` opens with the frozen TS's rules (only for the parity harnesses; the default is Excel's).
   */
  static configureEngine(source) {
    _UniversalSheetElement.engineSource = { ..._UniversalSheetElement.engineSource, ...source };
  }
  /** @deprecated 0.10: `configureEngine({ wasm, rules })` (the editor module is the only module of the element). */
  static configureEditor(source) {
    _UniversalSheetElement.configureEngine({ ...source.wasm !== void 0 ? { wasm: source.wasm } : {}, ...source.rules ? { rules: source.rules } : {} });
  }
  /**
   * Resolves when the workbook of the last `loadXlsx`/`newWorkbook` is open in the engine (the session answers the reads and takes
   * the edits); rejects with the error of that load (no WebAssembly, an unreadable file). Before it the element has no sheets:
   * reads answer an empty workbook and the editing methods throw.
   */
  get ready() {
    return this.readyPromise;
  }
  /** What went wrong, or null: `no-webassembly`, `open` (the last load), `engine` (the engine stopped). Also the `us-error` event. */
  get error() {
    return this.errorInfo;
  }
  /** The session when it can take commands. */
  live() {
    const e = this.session;
    return e && !e.freed ? e : null;
  }
  /** The session for an editing method (throws before `ready`). */
  need(op) {
    const e = this.live();
    if (!e) throw new Error(`universal-sheet: ${op}: no workbook is open (await loadXlsx() or the ready promise)`);
    return e;
  }
  host_() {
    return {
      fontStack: (family, bold, italic) => {
        const [name, alt] = family.split("|");
        return this.fontResolver.cssStack(name, alt ? [alt, ...SHEET_FALLBACKS] : SHEET_FALLBACKS, variantOf(bold, italic));
      },
      // the drawings' text: the shape fallbacks
      shapeFontStack: (family, bold, italic) => this.shapeFontStack(family, bold, italic),
      // a family the browser does not have is measured as Arial
      metricFamily: (name) => {
        const r = this.fontResolver.get(name);
        return r && r.source === "default" ? "arial" : name;
      },
      measureContext: () => this.measureContext(),
      invalidate: () => this.paint()
    };
  }
  measureContext() {
    return this.measureCtx ??= document.createElement("canvas").getContext("2d");
  }
  /** CSS stack of a shape's text (the single resolver; a missing family → Calibri, as in Office). */
  shapeFontStack = (family, bold = false, italic = false) => this.fontResolver.cssStack(family, SHAPE_FALLBACKS, variantOf(bold, italic));
  /** Frees the session (a new load, the element left the document). */
  closeSession() {
    this.session?.free();
    this.session = null;
    this.paintedSheet = -1;
  }
  /** Something failed: `error`, the visible message, `us-error`. `engine` also drops the session and the views. */
  fail(code, why) {
    const message = why instanceof Error ? why.message : String(why);
    console.warn(`universal-sheet: ${code}`, why);
    if (code !== "command") {
      this.errorInfo = { code, message };
      if (code === "engine") {
        this.closeSession();
        this.views = [];
        this.xs = new Float64Array(0);
        this.ys = new Float64Array(0);
      }
      this.showError();
      this.paint();
      this.syncChrome();
    }
    this.dispatchEvent(new CustomEvent("us-error", { detail: { code, message } }));
    return why instanceof Error ? why : new Error(message);
  }
  /** A command of the session failed: a trap stops the engine; a refusal is reported and nothing changes. */
  commandFailed(op, why) {
    if (typeof WebAssembly !== "undefined" && why instanceof WebAssembly.RuntimeError) {
      this.fail("engine", why);
      return;
    }
    console.warn(`universal-sheet: ${op}`, why);
    this.dispatchEvent(new CustomEvent("us-error", { detail: { code: "command", op, message: why instanceof Error ? why.message : String(why) } }));
  }
  /** The visible message of `error` in the interface language. */
  showError() {
    const err = this.errorInfo;
    this.errorBox.hidden = !err;
    if (!err) return;
    const t = this.uiText;
    this.errorBox.textContent = err.code === "no-webassembly" ? t.noWasm : err.code === "open" ? t.openFailed : t.engineFailed;
  }
  /**
   * Opens `.xlsx` bytes — or `.xls` (BIFF5/8, converted in memory by `uo-xls.wasm`) — in the engine. Returns (and keeps as `ready`)
   * the promise of the open: it resolves once the session answers, rejects when the workbook cannot be opened (also `error` and
   * `us-error`). `us-load` fires at once; a later load supersedes this one.
   */
  loadXlsx(bytes) {
    const gen = ++this.openGen;
    this.closeSession();
    if (this.editing) this.cancelEdit();
    this.hideCommentTip();
    this.views = [];
    this.sheetNames = [];
    this.rustState = null;
    this.errorInfo = null;
    this.showError();
    this.fontSig = "";
    this.sheetIndex = 0;
    this.scrollX = 0;
    this.scrollY = 0;
    this.sel = { col: 1, row: 1 };
    this.corner = { col: 1, row: 1 };
    this.range = { c1: 1, r1: 1, c2: 1, r2: 1 };
    this.xs = new Float64Array(0);
    this.ys = new Float64Array(0);
    const p = this.openSession(bytes, gen);
    p.catch(() => {
    });
    this.readyPromise = p;
    this.paint();
    this.syncChrome();
    this.dispatchEvent(new CustomEvent("us-load", { detail: { reload: this.reloading } }));
    return p;
  }
  async openSession(bytes, gen) {
    if (typeof WebAssembly === "undefined") throw this.fail("no-webassembly", new Error("WebAssembly is not available"));
    let session = null;
    try {
      const m = await (this.engineMod ??= import("./chunks/rust-engine-IX36R7H4.js"));
      const src = _UniversalSheetElement.engineSource;
      const xlsx = m.isLegacyWorkbook(bytes) ? await m.xlsToXlsx(bytes, src) : bytes;
      if (gen !== this.openGen) return;
      await m.preloadSheetEditor(src);
      if (gen !== this.openGen) return;
      session = m.openSheetEditor(xlsx, this.fTag.region || this.fTag.lang, src);
    } catch (x) {
      if (gen !== this.openGen) return;
      throw this.fail("open", x);
    }
    if (!session) return;
    if (gen !== this.openGen) {
      session.free();
      return;
    }
    this.session = session;
    this.paintedSheet = -1;
    try {
      this.rustState = session.settleFit(this.host_());
      this.buildViews();
    } catch (x) {
      throw this.fail("open", x);
    }
    void this.fontResolver.resolve(["Aptos Narrow", "Arial", ...session.fontNames()]).catch(() => {
    });
    this.fontSig = this.fontSignature(session);
    this.emitSelection();
    this.paint();
    this.recoveredParts = session.replacedTextParts();
    reportRecovery(this, this.recoveredParts, "us-text-recovered");
    this.dispatchEvent(new CustomEvent("us-ready"));
  }
  /** `loadXlsx` from inside (newWorkbook when no session): the `reload` flag of `us-load`. */
  reloading = false;
  /** A view of the element: the facts of the engine (the geometry comes from `recalcGrid`). */
  factsView(f) {
    const merges = new Map(f?.merges ?? []);
    const commentAt = /* @__PURE__ */ new Map();
    for (const [ref, author, text] of f?.comments ?? []) {
      try {
        const { col, row } = refToRowCol(ref);
        commentAt.set(`${col},${row}`, { ref, text, ...author !== null ? { author } : {} });
      } catch {
      }
    }
    const hyperlinkAt = /* @__PURE__ */ new Map();
    for (const [ref, target, location2] of f?.links ?? []) {
      const hl = { ref, ...target !== null ? { target } : {}, ...location2 !== null ? { location: location2 } : {} };
      try {
        const [a, b] = ref.split(":");
        const s0 = refToRowCol(a);
        const e0 = b ? refToRowCol(b) : s0;
        for (let rr = s0.row; rr <= e0.row; rr++) for (let cc = s0.col; cc <= e0.col; cc++) hyperlinkAt.set(`${cc},${rr}`, hl);
      } catch {
      }
    }
    const listValRanges = [];
    for (const sq of f?.lists ?? []) {
      const [a, b] = sq.split(":");
      if (!a) continue;
      try {
        const tl = refToRowCol(a);
        const br = b ? refToRowCol(b) : tl;
        listValRanges.push({ c1: tl.col, r1: tl.row, c2: br.col, r2: br.row });
      } catch {
      }
    }
    return {
      merges,
      commentAt,
      hyperlinkAt,
      listValRanges,
      showGridLines: f?.gridlines !== false,
      frozenCols: f?.frozen[0] ?? 0,
      frozenRows: f?.frozen[1] ?? 0,
      maxRow: MAX_ROW_DEFAULT,
      maxCol: MAX_COL_DEFAULT,
      chartsheet: !!f?.chartsheet,
      rtl: !!f?.rtl
    };
  }
  /** The views of the workbook from the session (names; the active view's facts), the selection kept when the sheet stays. */
  buildViews() {
    const e = this.live();
    if (!e) return;
    const st = e.state();
    this.rustState = st;
    const first = this.views.length === 0;
    this.views = st.sheets.map(() => this.factsView(null));
    this.sheetIndex = Math.max(0, Math.min(st.sheet, this.views.length - 1));
    this.hydrate(this.sheetIndex);
    if (first) {
      this.scrollX = 0;
      this.scrollY = 0;
      this.activate(1, 1);
    }
    this.recalcGrid();
    this.syncChrome();
  }
  /** The facts of view `i` from the session (again after a structural change). */
  hydrate(i) {
    const e = this.live();
    if (!e || i < 0 || i >= this.views.length) return;
    let f = null;
    try {
      f = e.info(i);
    } catch (x) {
      this.commandFailed("info", x);
    }
    if (!f) return;
    this.sheetNames = f.names;
    this.normalFont = f.normal;
    this.views[i] = this.factsView(f);
  }
  /** After a change of the session: the facts of the active view (structure) and the edges when the extents moved. */
  refresh(structural) {
    const e = this.live();
    if (!e) return;
    if (this.rustState?.fit) {
      try {
        this.rustState = e.settleFit(this.host_(), this.rustState);
      } catch {
      }
    }
    if (structural) {
      if (this.rustState && this.rustState.sheets.length !== this.views.length) {
        this.buildViews();
        return;
      }
      this.hydrate(this.sheetIndex);
      this.recalcGrid();
      return;
    }
    const before = [this.xs[this.xs.length - 1] ?? 0, this.ys[this.ys.length - 1] ?? 0];
    const ext = e.extent(this.sheetIndex, this.host_());
    if (!ext || this.zoom !== 1 || ext.width !== before[0] || ext.height !== before[1]) this.recalcGrid();
  }
  /** `recalcGrid`: the engine's edges of the active view (`which` 1 = columns, 2 = rows, 0 = both). */
  recalcGrid(which = 0, minCols = 0, minRows = 0) {
    const v = this.view;
    const e = this.live();
    if (!v || !e) {
      this.xs = new Float64Array(0);
      this.ys = new Float64Array(0);
      return;
    }
    let g = null;
    try {
      g = e.edges(this.sheetIndex, this.zoom, minCols, minRows, which, this.host_());
    } catch (x) {
      this.commandFailed("edges", x);
    }
    if (!g) return;
    if (g.xs) {
      this.xs = g.xs;
      v.maxCol = Math.max(0, g.xs.length - 2);
    }
    if (g.ys) {
      this.ys = g.ys;
      v.maxRow = Math.max(0, g.ys.length - 2);
    }
  }
  /** A command of the session that only reads (`undefined`: no session, or it failed). */
  read(op, ...args) {
    const e = this.live();
    if (!e) return void 0;
    try {
      this.pushSelection(e);
      return (op === "displays" ? e.query(this.host_(), op, ...args) : e.cmd(op, ...args)).result;
    } catch (x) {
      this.commandFailed(op, x);
      return void 0;
    }
  }
  /** The whole-text widths of the autofit of `cols`, measured with the canvas (the session asks, the shell answers). */
  provideAutofit(cols) {
    const e = this.live();
    if (!e) return;
    this.pushSelection(e);
    const ctx = this.canvas.getContext("2d") ?? this.measureContext();
    e.provideAutofit(cols.join(","), (f, text) => {
      const size = (f.sizePt || 11) * 96 / 72;
      ctx.font = `${f.italic ? "italic " : ""}${f.bold ? "700 " : "400 "}${size}px ${this.fontResolver.cssStack(f.name || "Aptos Narrow", SHEET_FALLBACKS, variantOf(f.bold, f.italic))}`;
      return Math.round(ctx.measureText(text).width);
    });
  }
  // ───────────────────────── exports ─────────────────────────
  // File › Download and Print: the bytes of `saveXlsx()` (the edited session) go to `uo-sheet-export.wasm`, loaded on the first
  // export. The PDF follows Excel's print layout (record uo-bindings.md "Sheet export in the browser").
  static exportPagination = "excel";
  static exportRules = "excel";
  /**
   * The exporters' options: `pagination` of the PDF — `excel` (default) or `converter` (the old converter's grid); `rules` of a
   * malformed sheet — `excel` (Excel's repair, default) or `ts-strict` (the frozen TS). The non-defaults serve the parity harnesses.
   */
  static configureExport(o) {
    if (o.pagination) _UniversalSheetElement.exportPagination = o.pagination;
    if (o.rules) _UniversalSheetElement.exportRules = o.rules;
  }
  /**
   * `xlsx` exported by `uo-sheet-export.wasm` (`kind`: pdf, ods, csv, tsv, html, md, xml; the text formats come back as text). PDF:
   * `fonts(fallback)` gives the TrueType faces; when the module refuses one, the fallback faces are tried. Rejects on any error.
   * Gate W5 (the options of every PDF entry point): `signal` rejects with `signal.reason` (at once when already aborted or when it
   * fires; the engine writes the file in one call, which cannot be interrupted: its result is dropped); `monitor(m)` is called
   * synchronously, once, and `m` dispatches one `progress` event at the end (`ProgressEvent`: `loaded` = `total` = pages of
   * the PDF; 1 for the other formats).
   */
  exportAs(kind, xlsx, o = {}) {
    const signal = o.signal ?? null;
    if (signal?.aborted) return Promise.reject(signal.reason);
    let target = null;
    try {
      if (o.monitor) {
        target = new EventTarget();
        o.monitor(target);
      }
    } catch (e) {
      return Promise.reject(e);
    }
    return new Promise((resolve, reject) => {
      let ended = false;
      const onAbort = () => {
        if (!ended) {
          ended = true;
          reject(signal.reason);
        }
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.exportNow(kind, xlsx, o).then((out) => {
        if (ended) return;
        ended = true;
        signal?.removeEventListener("abort", onAbort);
        if (target) {
          let n = 1;
          if (out instanceof Uint8Array && kind === "pdf") n = new TextDecoder("latin1").decode(out).match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
          const init = { lengthComputable: true, loaded: n, total: n };
          target.dispatchEvent(typeof ProgressEvent === "function" ? new ProgressEvent("progress", init) : Object.assign(new Event("progress"), init));
        }
        resolve(out);
      }, (e) => {
        if (ended) return;
        ended = true;
        signal?.removeEventListener("abort", onAbort);
        reject(e);
      });
    });
  }
  async exportNow(kind, xlsx, o) {
    const m = await (this.engineMod ??= import("./chunks/rust-engine-IX36R7H4.js"));
    const src = _UniversalSheetElement.engineSource;
    const base = {
      pagination: _UniversalSheetElement.exportPagination,
      rules: _UniversalSheetElement.exportRules,
      ...o.fullDocument ? { fullDocument: true } : {},
      ...o.fileName ?? this.fileName ? { fileName: o.fileName ?? this.fileName } : {},
      ...o.filePath ? { filePath: o.filePath } : {}
    };
    let bytes;
    if (kind === "pdf") {
      try {
        bytes = await m.exportXlsx(xlsx, kind, { ...base, fonts: await o.fonts?.(false) ?? [] }, src);
      } catch (e) {
        if (e?.status !== 5 || !o.fonts) throw e;
        bytes = await m.exportXlsx(xlsx, kind, { ...base, fonts: await o.fonts(true) }, src);
      }
    } else {
      bytes = await m.exportXlsx(xlsx, kind, base, src);
    }
    return kind === "pdf" || kind === "ods" ? bytes : new TextDecoder().decode(bytes);
  }
  pushSelection(e) {
    const r = this.range;
    e.cmd("selection", this.sheetIndex, this.sel.col, this.sel.row, r.c1, r.r1, Math.min(r.c2, MAX_COLS), Math.min(r.r2, MAX_ROWS));
  }
  /** The selection, the sheet and the "changed" of the session in the element. */
  applyState(st) {
    this.rustState = st;
    if (st.sheet !== this.sheetIndex && st.sheet < this.views.length) {
      this.sheetIndex = st.sheet;
      this.scrollX = 0;
      this.scrollY = 0;
      this.hydrate(st.sheet);
      this.recalcGrid();
    }
    this.sel = { col: st.col, row: st.row };
    this.range = { c1: st.range[0], r1: st.range[1], c2: st.range[2], r2: st.range[3] };
    this.corner = { col: st.range[2], row: st.range[3] };
  }
  /** Structures that change the geometry (undo labels): their undo/redo re-reads the facts of the view. */
  static STRUCT_LABELS = /* @__PURE__ */ new Set(["merge", "unmerge", "freeze", "gridlines", "columnWidth", "rowHeight", "hide", "unhide"]);
  /**
   * One operation of the session: the element's selection goes first, the state comes back. `structural`: the facts of the view are
   * read again; `kind`: the `us-change`. Throws before `ready`; a failed command is reported (`us-error`) and answers `undefined`.
   */
  route(op, args, o = {}) {
    const e = this.need(op);
    try {
      if (this.editing) this.commitEdit();
      if (o.select !== false) this.pushSelection(e);
      const r = e.cmd(op, ...args);
      this.applyState(r.state);
      if (o.structural || o.kind) this.refresh(!!o.structural);
      if (o.kind) this.changed(o.kind);
      this.emitSelection();
      this.paint();
      return r;
    } catch (x) {
      this.commandFailed(op, x);
      return void 0;
    }
  }
  /** `numFmt` of the API as the argument of the `format` command (`kind:`, `code:`, `id:`). */
  static numFmtArg(f) {
    if (typeof f === "string") return `kind:${f}`;
    if ("id" in f) return f.code ? `id:${f.id}:${f.code}` : `id:${f.id}`;
    return `code:${f.code}`;
  }
  /** `SheetFormatChange` as the `key=value` arguments of the `format` command. */
  static formatArgs(change) {
    const a = [];
    const f = change.font;
    if (f) {
      for (const k of ["bold", "italic", "underline", "strike"]) if (f[k] !== void 0) a.push(`${k}=${f[k] ? 1 : 0}`);
      if (f.size !== void 0) a.push(`size=${f.size}`);
      if (f.name !== void 0) a.push(`name=${f.name}`);
      if (f.color !== void 0) a.push(`color=${f.color ?? "null"}`);
    }
    if (change.fill !== void 0) a.push(`fill=${change.fill ?? "null"}`);
    if (change.border === null) a.push("border=null");
    else if (change.border) {
      for (const k of ["left", "right", "top", "bottom", "diagonal"]) {
        const e = change.border[k];
        if (e) a.push(`border.${k}=${e.style}:${e.color ?? "#000000"}`);
      }
    }
    const al = change.align;
    if (al) {
      if (al.horizontal !== void 0) a.push(`h=${al.horizontal ?? "null"}`);
      if (al.vertical !== void 0) a.push(`v=${al.vertical ?? "null"}`);
      if (al.wrapText !== void 0) a.push(`wrap=${al.wrapText ? 1 : 0}`);
      if (al.indent !== void 0) a.push(`indent=${al.indent}`);
    }
    if (change.numFmt !== void 0) a.push(`numfmt=${_UniversalSheetElement.numFmtArg(change.numFmt)}`);
    return a;
  }
  /** Find/Replace flags of the command. */
  static findFlags(o) {
    return `${o.allSheets ? "a" : ""}${o.backwards ? "b" : ""}${o.lookIn === "values" ? "v" : ""}${o.wholeCell ? "w" : ""}${o.matchCase ? "c" : ""}`;
  }
  /** The result of an entry of the session as an `EditResult`. */
  static editResult(r) {
    const x = r;
    return x.ok ? { ok: true, views: new Set(x.views ?? []), grew: !!x.grew } : { ok: false, message: x.message ?? "" };
  }
  /**
   * The workbook as .xlsx bytes (the surgical save: parts that were not edited are kept as they were). Commits an edit in progress.
   * Throws before `ready`.
   */
  saveXlsx() {
    const e = this.need("saveXlsx");
    if (this.editing) this.commitEdit();
    return e.save();
  }
  /** Rectangle (CSS px, zoom 1) of the data area of the used range — for captures. */
  getUsedRangeRect() {
    if (!this.view) return null;
    const u = this.read("used");
    return u ? { x: HEADER_W, y: HEADER_H, w: this.xs[u[0]] ?? 0, h: this.ys[u[1]] ?? 0 } : null;
  }
  /**
   * DEBUG: the text shown per cell of the active sheet FOR THE WIDTH of its column (or merge) at 100% — Excel's Range.Text ("####",
   * General shortened, `*x` expanded; a hidden column counts as width 0). `maxCol`/`maxRow`: only the region A1..(maxCol,maxRow).
   */
  debugCellDisplays(maxCol = Infinity, maxRow = Infinity) {
    const lim = (n) => Number.isFinite(n) ? String(Math.max(0, Math.floor(n))) : "";
    const d = this.read("displays", lim(maxCol), lim(maxRow));
    return (d ?? []).map(([ref, display]) => ({ ref, display }));
  }
  /** DEBUG: the edges (px at 100%) of columns 0..nCols and rows 0..nRows of sheet `index` (the extents grow to them and stay). */
  debugGridEdges(index, nCols, nRows) {
    const e = this.live();
    if (!this.views[index] || !e) return { xs: [], ys: [] };
    let g = null;
    try {
      g = e.edges(index, 1, nCols, nRows, 0, this.host_());
    } catch (x) {
      this.commandFailed("edges", x);
    }
    if (index === this.sheetIndex) this.recalcGrid();
    return { xs: g?.xs ? Array.from(g.xs.subarray(0, nCols + 1)) : [], ys: g?.ys ? Array.from(g.ys.subarray(0, nRows + 1)) : [] };
  }
  /** The names of the sheets (tabs); empty before `ready`. */
  getSheetNames() {
    return this.views.length ? [...this.sheetNames] : [];
  }
  /** Selects the sheet by its index. */
  selectSheet(i) {
    if (i < 0 || i >= this.views.length || i === this.sheetIndex) return;
    if (this.editing) this.commitEdit();
    this.hideCommentTip();
    this.sheetIndex = i;
    this.hydrate(i);
    this.scrollX = 0;
    this.scrollY = 0;
    this.activate(1, 1);
    this.recalcGrid();
    this.emitSelection();
    this.paint();
  }
  /** Sets the zoom (0.4–3) and repaints. */
  setZoom(z) {
    this.zoom = Math.min(3, Math.max(0.4, z));
    this.recalcGrid();
    this.paint();
    this.dispatchEvent(new CustomEvent("us-zoom", { detail: { zoom: this.zoom } }));
    this.syncChrome();
  }
  /** Moves the selection to an A1 reference (formula bar). Inside a merge: the merge origin. */
  goToRef(ref) {
    const rc = refToRowCol(ref);
    this.activate(rc.col, rc.row);
    this.ensureVisible();
    this.emitSelection();
    this.paint();
  }
  /** Callback form of `us-selection`: (ref, display, formula). */
  onSelectionChange = null;
  /**
   * The selection changed: `us-selection` with { ref, display (the text shown), formula (in the formula language, "=…", or ''),
   * edit (what the formula bar shows: the formula or the edit text of the constant), ghost (a spilled cell: the anchor's formula,
   * in grey) }.
   */
  emitSelection() {
    const ref = rowColToRef(this.sel.col, this.sel.row);
    const bar = this.barText(this.sel.col, this.sel.row);
    const display = String(this.read("display", this.sel.col, this.sel.row) ?? "");
    this.onSelectionChange?.(ref, display, bar.formula);
    this.dispatchEvent(new CustomEvent("us-selection", {
      detail: { ref, range: this.rangeRef(), display, formula: bar.formula, edit: bar.edit, ghost: bar.ghost }
    }));
    this.syncChrome();
  }
  /** The formula bar of a cell (the formula in the formula language or the edit text). */
  barText(col, row) {
    const e = this.live();
    if (!this.view || this.view.chartsheet || !e) return { formula: "", edit: "", ghost: false };
    try {
      this.pushSelection(e);
      return e.cmd("bar_text", col, row).result;
    } catch (x) {
      this.commandFailed("bar_text", x);
      return { formula: "", edit: "", ghost: false };
    }
  }
  /** The formula bar text of the active cell (for an outside formula bar). */
  get activeCellEditText() {
    return this.barText(this.sel.col, this.sel.row).edit;
  }
  /** The formula bar of the active cell: the formula, the edit text and whether it is spilled (the anchor's formula, in grey). */
  activeCellBarText() {
    const b = this.barText(this.sel.col, this.sel.row);
    return { formula: b.formula, edit: b.edit, ghost: b.ghost };
  }
  /** Function autocomplete on an outside formula bar; returns the detach. */
  attachFormulaBar(input) {
    const ac = new FormulaAutocomplete(document.body, () => this.fTag);
    ac.attach(input, true);
    return () => ac.detach();
  }
  /**
   * The current accent from the CSS var `--u-color-primary` (of the page or of the bars' palette, chrome-theme.ts). From
   * `light-dark(a,b)` the light tone (the grid is always light). Fallback: Office green.
   */
  accent() {
    try {
      const cs = getComputedStyle(this);
      const raw = cs.getPropertyValue("--u-color-primary").trim();
      if (!raw) return DEFAULT_ACCENT;
      const ld = raw.match(/^light-dark\(\s*([^,]+),\s*([^)]+)\)$/i);
      if (ld) return ld[1].trim();
      return raw;
    } catch {
      return DEFAULT_ACCENT;
    }
  }
  // ---- merges: the span of the selection ----
  /** The span of the active cell: its merge, or the cell alone. */
  selectionSpan() {
    const { col, row } = this.sel;
    const m = this.mergeAt(col, row);
    if (m) return { firstCol: m.firstCol, lastCol: m.lastCol, firstRow: m.firstRow, lastRow: m.lastRow };
    return { firstCol: col, lastCol: col, firstRow: row, lastRow: row };
  }
  /** The origin of the merge that covers (col,row), else (col,row). */
  snapToMergeOrigin(col, row) {
    const m = this.mergeAt(col, row);
    if (!m) return { col, row };
    return { col: m.firstCol, row: m.firstRow };
  }
  /** The merge that covers (col,row), if any. */
  mergeAt(col, row) {
    const v = this.view;
    if (!v || v.merges.size === 0) return null;
    if (!v.mergeIndex) {
      const rects = [];
      for (const [, range] of v.merges) {
        const [a, b] = range.split(":");
        if (!a || !b) continue;
        try {
          const s = refToRowCol(a), e = refToRowCol(b);
          rects.push({ c1: s.col, r1: s.row, c2: e.col, r2: e.row });
        } catch {
        }
      }
      v.mergeIndex = new MergeIndex(rects);
    }
    const m = v.mergeIndex.at(col, row);
    if (!m) return null;
    return { firstCol: m.c1, lastCol: m.c2, firstRow: m.r1, lastRow: m.r2, isOrigin: col === m.c1 && row === m.r1 };
  }
  // ---- layout helpers (the engine's edges) ----
  colWidth(col) {
    return col >= 1 && col < this.xs.length ? (this.xs[col] ?? 0) - (this.xs[col - 1] ?? 0) : DEFAULT_COL_W * this.zoom;
  }
  rowHeight(row) {
    return row >= 1 && row < this.ys.length ? (this.ys[row] ?? 0) - (this.ys[row - 1] ?? 0) : DEFAULT_ROW_H * this.zoom;
  }
  /** Width (px, zoomed) of the frozen columns. */
  frozenW() {
    const v = this.view;
    return v && v.frozenCols > 0 ? this.xs[v.frozenCols] ?? 0 : 0;
  }
  /** Height (px) of the frozen rows. */
  frozenH() {
    const v = this.view;
    return v && v.frozenRows > 0 ? this.ys[v.frozenRows] ?? 0 : 0;
  }
  /** Screen X (content coordinates) of the column's left edge. */
  colX(col) {
    return indexScreenPos(this.xs, col, this.view?.frozenCols ?? 0, this.scrollX);
  }
  /** Screen Y (content coordinates) of the row's top edge. */
  rowY(row) {
    return indexScreenPos(this.ys, row, this.view?.frozenRows ?? 0, this.scrollY);
  }
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 800;
    const h = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }
  maxScrollX() {
    const total = this.xs[this.xs.length - 1] ?? 0;
    return Math.max(0, total - (this.canvas.clientWidth - HEADER_W));
  }
  maxScrollY() {
    const total = this.ys[this.ys.length - 1] ?? 0;
    return Math.max(0, total - (this.canvas.clientHeight - HEADER_H));
  }
  /**
   * Hit test px → cell in CONTENT coordinates (px after the headers, the caller adds no scroll) — the frozen quadrants map
   * directly, the rest adds the scroll (grid-layout.pxToIndex).
   */
  cellAt(contentX, contentY) {
    const v = this.view;
    if (!v) return null;
    const col = pxToIndex(this.xs, contentX, v.frozenCols, this.scrollX, v.maxCol);
    const row = pxToIndex(this.ys, contentY, v.frozenRows, this.scrollY, v.maxRow);
    if (col === null || row === null) return null;
    return { col, row };
  }
  // ---- events ----
  onWheel = (e) => {
    e.preventDefault();
    if (e.shiftKey || e.ctrlKey) {
      this.scrollX = Math.min(this.maxScrollX(), Math.max(0, this.scrollX + e.deltaY));
    } else if (e.deltaX) {
      this.scrollX = Math.min(this.maxScrollX(), Math.max(0, this.scrollX + e.deltaX));
      this.scrollY = Math.min(this.maxScrollY(), Math.max(0, this.scrollY + e.deltaY));
    } else {
      this.scrollY = Math.min(this.maxScrollY(), Math.max(0, this.scrollY + e.deltaY));
    }
    this.repositionEditor();
    this.paint();
  };
  // ---- resizing a column/row by its header ----
  resizing = null;
  /** A header edge under (px,py)? A ±3 px zone on the end edge. */
  resizeHitAt(px, py) {
    const v = this.view;
    if (!v) return null;
    const tol = 3;
    if (py < HEADER_H && px >= HEADER_W) {
      const col = boundaryAt(this.xs, px - HEADER_W, v.frozenCols, this.scrollX, v.maxCol, tol);
      if (col !== null) return { kind: "col", index: col };
    } else if (px < HEADER_W && py >= HEADER_H) {
      const row = boundaryAt(this.ys, py - HEADER_H, v.frozenRows, this.scrollY, v.maxRow, tol);
      if (row !== null) return { kind: "row", index: row };
    }
    return null;
  }
  /**
   * The live preview of a drag (px at zoom 1): the session shows it (the frames, the edges and the size reads) until the drag ends
   * with `resize_drag`.
   */
  applyResizePreview(kind, index, sizePx) {
    const px = Math.max(0, Math.round(sizePx));
    const e = this.live();
    if (!e) return;
    this.dragPreview = { kind, index, px };
    try {
      e.cmd("preview_size", kind, index, px);
    } catch (x) {
      this.commandFailed("preview_size", x);
    }
    this.recalcGrid(kind === "col" ? 1 : 2);
    this.repositionEditor();
    this.paint();
  }
  onResizeDragMove = (e) => {
    const rs = this.resizing;
    if (!rs) return;
    const cur = rs.kind === "col" ? e.clientX : e.clientY;
    const delta = (cur - rs.startClient) / this.zoom;
    this.applyResizePreview(rs.kind, rs.index, rs.origPx + delta);
  };
  onResizeDragEnd = () => {
    const rs = this.resizing;
    if (!rs) return;
    this.resizing = null;
    window.removeEventListener("mousemove", this.onResizeDragMove);
    window.removeEventListener("mouseup", this.onResizeDragEnd);
    const pv = this.dragPreview;
    this.dragPreview = null;
    if (!this.live()) return;
    const px = pv && pv.kind === rs.kind && pv.index === rs.index ? pv.px : Math.round((rs.kind === "col" ? this.colWidth(rs.index) : this.rowHeight(rs.index)) / this.zoom);
    this.route("resize_drag", [rs.kind, rs.index, px], { structural: true, kind: "resize" });
  };
  onMouseDown = (e) => {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    this.canvas.focus();
    const rh = this.resizeHitAt(px, py);
    if (rh) {
      e.preventDefault();
      const origPx = (rh.kind === "col" ? this.colWidth(rh.index) : this.rowHeight(rh.index)) / this.zoom;
      this.resizing = {
        kind: rh.kind,
        index: rh.index,
        startClient: rh.kind === "col" ? e.clientX : e.clientY,
        origPx
      };
      window.addEventListener("mousemove", this.onResizeDragMove);
      window.addEventListener("mouseup", this.onResizeDragEnd);
      return;
    }
    const v = this.view;
    if (!v) return;
    if (e.button > 0) {
      if (e.button === 2 && px >= HEADER_W && py >= HEADER_H) {
        const h = this.cellAt(px - HEADER_W, py - HEADER_H);
        const r = this.range;
        if (h && (h.col < r.c1 || h.col > r.c2 || h.row < r.r1 || h.row > r.r2)) {
          if (this.editing) this.commitEdit();
          this.activate(h.col, h.row);
          this.emitSelection();
          this.paint();
        }
      }
      return;
    }
    if (this.editing) this.commitEdit();
    if (px < HEADER_W && py < HEADER_H) {
      this.selectAll();
      return;
    }
    if (py < HEADER_H || px < HEADER_W) {
      const isCol = py < HEADER_H;
      const hit2 = this.cellAt(Math.max(0, px - HEADER_W), Math.max(0, py - HEADER_H));
      if (!hit2) return;
      const at = (h) => {
        if (isCol) this.selectLines("cols", e.shiftKey ? this.sel.col : h.col, h.col);
        else this.selectLines("rows", e.shiftKey ? this.sel.row : h.row, h.row);
      };
      const first = { ...hit2 };
      at(first);
      this.emitSelection();
      this.paint();
      this.dragSelect((h) => {
        if (isCol) this.selectLines("cols", e.shiftKey ? this.sel.col : first.col, h.col);
        else this.selectLines("rows", e.shiftKey ? this.sel.row : first.row, h.row);
      });
      return;
    }
    const hit = this.cellAt(px - HEADER_W, py - HEADER_H);
    if (!hit) return;
    if (e.shiftKey) this.extendTo(hit.col, hit.row);
    else this.activate(hit.col, hit.row);
    this.emitSelection();
    this.paint();
    this.dragSelect((h) => this.extendTo(h.col, h.row));
  };
  /** Dragging with the button down extends the selection (scrolls at the edges). */
  dragSelect(onCell) {
    const move = (ev) => {
      const r = this.canvas.getBoundingClientRect();
      const x = ev.clientX - r.left, y = ev.clientY - r.top;
      const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
      if (x > W - 8) this.scrollX = Math.min(this.maxScrollX(), this.scrollX + 20);
      else if (x < HEADER_W && this.scrollX > 0) this.scrollX = Math.max(0, this.scrollX - 20);
      if (y > H - 8) this.scrollY = Math.min(this.maxScrollY(), this.scrollY + 20);
      else if (y < HEADER_H && this.scrollY > 0) this.scrollY = Math.max(0, this.scrollY - 20);
      const h = this.cellAt(Math.min(Math.max(0, x - HEADER_W), W - HEADER_W - 1), Math.min(Math.max(0, y - HEADER_H), H - HEADER_H - 1));
      if (!h) return;
      onCell(h);
      this.emitSelection();
      this.paint();
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }
  /** A simple click follows a hyperlink (as the reference app). */
  onClick = (e) => {
    if (e.detail > 1) return;
    const v = this.view;
    if (!v || v.hyperlinkAt.size === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < HEADER_W || py < HEADER_H) return;
    const hit = this.cellAt(px - HEADER_W, py - HEADER_H);
    if (!hit) return;
    const o = this.snapToMergeOrigin(hit.col, hit.row);
    const hl = v.hyperlinkAt.get(`${o.col},${o.row}`);
    if (hl) this.followHyperlink(hl);
  };
  /** Cursor: resize on the header edges, pointer over a hyperlink, cell elsewhere. */
  onMouseMove = (e) => {
    if (this.resizing) return;
    const v = this.view;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    let cursor = "cell";
    let overComment = null;
    const rh = v ? this.resizeHitAt(px, py) : null;
    if (rh) {
      cursor = rh.kind === "col" ? "col-resize" : "row-resize";
    } else if (v && px >= HEADER_W && py >= HEADER_H) {
      const hit = this.cellAt(px - HEADER_W, py - HEADER_H);
      if (hit) {
        const o = this.snapToMergeOrigin(hit.col, hit.row);
        if (v.hyperlinkAt.size > 0 && v.hyperlinkAt.has(`${o.col},${o.row}`)) cursor = "pointer";
        if (v.commentAt.size > 0 && v.commentAt.has(`${o.col},${o.row}`)) overComment = `${o.col},${o.row}`;
      }
    }
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
    if (overComment) this.showCommentTip(overComment, px, py);
    else this.hideCommentTip();
  };
  /** The SINGLE font resolver of the apps (shared/fonts): host, Local Font Access, installed by name, open substitutes, default. */
  fontResolver = FontResolver.shared();
  unsubscribeFonts = null;
  /** The floating note of a comment: the author in bold + the text, by the cursor. */
  showCommentTip(key, px, py) {
    const c = this.view?.commentAt.get(key);
    if (!c) {
      this.hideCommentTip();
      return;
    }
    if (!this.commentTip) {
      this.commentTip = document.createElement("div");
      this.commentTip.style.cssText = "position:absolute;z-index:30;max-width:280px;padding:6px 8px;background:#FFFFE1;border:1px solid #A0A0A0;box-shadow:2px 2px 5px rgba(0,0,0,.3);font:12px 'Segoe UI', Tahoma, sans-serif;color:#1f1f1f;pointer-events:none;white-space:pre-wrap;";
      this.wrap.appendChild(this.commentTip);
    }
    if (this.commentTipKey !== key) {
      this.commentTip.replaceChildren();
      if (c.author) {
        const b = document.createElement("b");
        b.textContent = c.author + ":";
        this.commentTip.appendChild(b);
        this.commentTip.appendChild(document.createElement("br"));
      }
      this.commentTip.appendChild(document.createTextNode(c.text));
      this.commentTipKey = key;
    }
    this.commentTip.style.left = `${px + 14}px`;
    this.commentTip.style.top = `${py + 16}px`;
    this.commentTip.style.display = "block";
  }
  hideCommentTip() {
    if (this.commentTip) {
      this.commentTip.style.display = "none";
      this.commentTipKey = "";
    }
  }
  /**
   * Follows a hyperlink with Write's rule: the cancelable `us-link-click` first (`detail: { ref, address, location }`; the host may
   * handle any scheme); not cancelled → an `http:`, `https:` or `mailto:` address opens in a new window (`noopener,noreferrer`),
   * other schemes go to the host's `openLink` (none: they do not open); an internal location ("Sheet!A1") selects that sheet and cell.
   */
  followHyperlink(hl) {
    const detail = { ref: hl.ref, address: hl.target ?? null, location: hl.location ?? null };
    if (!this.dispatchEvent(new CustomEvent("us-link-click", { detail, cancelable: true }))) return;
    if (hl.target) {
      const target = hl.target.trim();
      if (SAFE_LINK.test(target)) window.open(target, "_blank", "noopener,noreferrer");
      else if (target) {
        const host = this.host;
        try {
          if (host?.openLink) void Promise.resolve(host.openLink(target)).catch(() => void 0);
        } catch {
        }
      }
      return;
    }
    if (!hl.location) return;
    const m = /^(?:'([^']+)'|([^!]+))!(.+)$/.exec(hl.location);
    const sheetName = m ? m[1] ?? m[2] ?? "" : "";
    const refPart = m ? m[3] ?? "A1" : hl.location;
    const ref = (refPart.split(":")[0] ?? "A1").replace(/\$/g, "");
    if (sheetName) {
      const idx = this.sheetNames.findIndex((s) => s === sheetName);
      if (idx >= 0) this.selectSheet(idx);
    }
    try {
      this.goToRef(ref);
    } catch {
    }
  }
  onDblClick = (e) => {
    const rect = this.canvas.getBoundingClientRect();
    const rh = this.resizeHitAt(e.clientX - rect.left, e.clientY - rect.top);
    if (rh) {
      if (rh.kind === "col" && this.live()) {
        this.provideAutofit([rh.index]);
        this.route("autofit_cols", [String(rh.index)], { structural: true, kind: "resize" });
      }
      return;
    }
    this.beginEdit(this.sel.col, this.sel.row, void 0, true);
  };
  onKeyDown = (e) => {
    const v = this.view;
    if (!v) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (ctrl && !e.altKey) {
      const key = k.length === 1 ? k.toLowerCase() : k;
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        this.undo();
        return;
      }
      if (key === "y" || key === "z" && e.shiftKey) {
        e.preventDefault();
        this.redo();
        return;
      }
      if (key === "a" && !e.shiftKey) {
        e.preventDefault();
        this.selectAll();
        return;
      }
      if (key === " " || e.code === "Space") {
        e.preventDefault();
        this.selectLines("cols", this.range.c1, this.range.c2);
        this.emitSelection();
        this.paint();
        return;
      }
      if (key === "PageDown" || key === "PageUp") {
        e.preventDefault();
        const n = this.views.length;
        if (n > 1) this.selectSheet((this.sheetIndex + (key === "PageDown" ? 1 : n - 1)) % n);
        return;
      }
      if (key === "Home" || key === "End") {
        e.preventDefault();
        const end = key === "End" ? this.lastUsedCell() : { col: 1, row: 1 };
        if (e.shiftKey) this.extendTo(end.col, end.row);
        else this.activate(end.col, end.row);
        this.ensureVisible(e.shiftKey ? this.corner : this.sel);
        this.emitSelection();
        this.paint();
        return;
      }
    }
    if (e.shiftKey && !ctrl && (k === " " || e.code === "Space") && !e.altKey) {
      e.preventDefault();
      this.selectLines("rows", this.range.r1, this.range.r2);
      this.emitSelection();
      this.paint();
      return;
    }
    if (k === "F2" || k === "Enter") {
      e.preventDefault();
      this.beginEdit(this.sel.col, this.sel.row, void 0, true);
      return;
    }
    if (k === "Delete" || k === "Backspace") {
      e.preventDefault();
      if (this.isRange()) {
        this.clear("contents");
        return;
      }
      this.route("delete", [], { kind: "edit" });
      return;
    }
    if (k.length === 1 && !ctrl && !e.altKey) {
      e.preventDefault();
      this.beginEdit(this.sel.col, this.sel.row, k, false);
      return;
    }
    if (k === "Tab" && !ctrl && !e.altKey) {
      e.preventDefault();
      const span2 = this.selectionSpan();
      const col2 = e.shiftKey ? Math.max(1, span2.firstCol - 1) : Math.min(v.maxCol, span2.lastCol + 1);
      this.activate(col2, span2.firstRow);
      this.ensureVisible();
      this.emitSelection();
      this.paint();
      return;
    }
    if (e.shiftKey && /^(Arrow|Page|Home$|End$)/.test(k)) {
      let { col: col2, row: row2 } = this.corner;
      switch (k) {
        case "ArrowLeft":
          col2 = ctrl ? this.dataEdge(col2, row2, -1, 0).col : Math.max(1, col2 - 1);
          break;
        case "ArrowRight":
          col2 = ctrl ? this.dataEdge(col2, row2, 1, 0).col : Math.min(v.maxCol, col2 + 1);
          break;
        case "ArrowUp":
          row2 = ctrl ? this.dataEdge(col2, row2, 0, -1).row : Math.max(1, row2 - 1);
          break;
        case "ArrowDown":
          row2 = ctrl ? this.dataEdge(col2, row2, 0, 1).row : Math.min(v.maxRow, row2 + 1);
          break;
        case "Home":
          col2 = 1;
          break;
        case "End":
          col2 = v.maxCol;
          break;
        case "PageDown":
          row2 = Math.min(v.maxRow, row2 + 10);
          break;
        case "PageUp":
          row2 = Math.max(1, row2 - 10);
          break;
        default:
          return;
      }
      e.preventDefault();
      this.extendTo(col2, row2);
      this.ensureVisible(this.corner);
      this.emitSelection();
      this.paint();
      return;
    }
    const span = this.selectionSpan();
    let col = this.sel.col, row = this.sel.row;
    switch (k) {
      case "ArrowLeft":
        if (ctrl) ({ col, row } = this.dataEdge(span.firstCol, span.firstRow, -1, 0));
        else {
          col = Math.max(1, span.firstCol - 1);
          row = span.firstRow;
        }
        break;
      case "ArrowRight":
        if (ctrl) ({ col, row } = this.dataEdge(span.lastCol, span.firstRow, 1, 0));
        else {
          col = Math.min(v.maxCol, span.lastCol + 1);
          row = span.firstRow;
        }
        break;
      case "ArrowUp":
        if (ctrl) ({ col, row } = this.dataEdge(span.firstCol, span.firstRow, 0, -1));
        else {
          row = Math.max(1, span.firstRow - 1);
          col = span.firstCol;
        }
        break;
      case "ArrowDown":
        if (ctrl) ({ col, row } = this.dataEdge(span.firstCol, span.lastRow, 0, 1));
        else {
          row = Math.min(v.maxRow, span.lastRow + 1);
          col = span.firstCol;
        }
        break;
      case "Home":
        col = 1;
        break;
      case "End":
        col = v.maxCol;
        break;
      case "PageDown":
        row = Math.min(v.maxRow, row + 10);
        break;
      case "PageUp":
        row = Math.max(1, row - 10);
        break;
      default:
        return;
    }
    e.preventDefault();
    this.activate(col, row);
    this.ensureVisible();
    this.emitSelection();
    this.paint();
  };
  // ───────────────────────── RANGE SELECTION ─────────────────────────
  /** Makes (col,row) the active cell — the merge origin — and the selection only it. */
  activate(col, row) {
    this.sel = this.snapToMergeOrigin(col, row);
    this.corner = { ...this.sel };
    this.range = this.expandMerges({ c1: this.sel.col, r1: this.sel.row, c2: this.sel.col, r2: this.sel.row });
  }
  /** Extends the selection from the active cell to (col,row) — Shift+click, Shift+arrows, drag. */
  extendTo(col, row) {
    this.corner = { col, row };
    const s = this.sel;
    this.range = this.expandMerges({ c1: Math.min(s.col, col), r1: Math.min(s.row, row), c2: Math.max(s.col, col), r2: Math.max(s.row, row) });
  }
  /** Grows the rectangle until it holds whole the merges it touches (as Excel). */
  expandMerges(r) {
    const v = this.view;
    if (!v || v.merges.size === 0 || r.r2 >= MAX_ROWS || r.c2 >= MAX_COLS) return r;
    const out = { ...r };
    for (let grew = true, guard = 0; grew && guard < 50; guard++) {
      grew = false;
      for (const range of v.merges.values()) {
        const m = parseRange(range);
        if (!m || m.c2 < out.c1 || m.c1 > out.c2 || m.r2 < out.r1 || m.r1 > out.r2) continue;
        if (m.c1 < out.c1) {
          out.c1 = m.c1;
          grew = true;
        }
        if (m.r1 < out.r1) {
          out.r1 = m.r1;
          grew = true;
        }
        if (m.c2 > out.c2) {
          out.c2 = m.c2;
          grew = true;
        }
        if (m.r2 > out.r2) {
          out.r2 = m.r2;
          grew = true;
        }
      }
    }
    return out;
  }
  /** Whole columns (or rows) from `a` to `b` — a header click, Ctrl/Shift+Space. */
  selectLines(kind, a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (kind === "cols") {
      if (this.sel.col < lo || this.sel.col > hi) this.sel = { col: a, row: this.sel.row };
      this.corner = { col: b, row: MAX_ROWS };
      this.range = { c1: lo, r1: 1, c2: hi, r2: MAX_ROWS };
    } else {
      if (this.sel.row < lo || this.sel.row > hi) this.sel = { col: this.sel.col, row: a };
      this.corner = { col: MAX_COLS, row: b };
      this.range = { c1: 1, r1: lo, c2: MAX_COLS, r2: hi };
    }
  }
  /** Select All (Ctrl+A, the headers' corner). The active cell stays. */
  selectAll() {
    if (!this.view) return;
    if (this.editing) this.commitEdit();
    this.range = { c1: 1, r1: 1, c2: MAX_COLS, r2: MAX_ROWS };
    this.corner = { col: MAX_COLS, row: MAX_ROWS };
    this.emitSelection();
    this.paint();
  }
  /** The selection holds more than one cell (a lone merge is one)? */
  isRange() {
    const r = this.range, m = this.selectionSpan();
    return !(r.c1 === m.firstCol && r.c2 === m.lastCol && r.r1 === m.firstRow && r.r2 === m.lastRow);
  }
  /** The selected range in A1 ("B2", "A1:C5", "C:C", "3:4"). */
  rangeRef(r = this.range) {
    const wholeCols = r.r1 === 1 && r.r2 >= MAX_ROWS, wholeRows = r.c1 === 1 && r.c2 >= MAX_COLS;
    if (wholeCols && wholeRows) return `A1:${colLetters(MAX_COLS)}${MAX_ROWS}`;
    if (wholeCols) return `${colLetters(r.c1)}:${colLetters(r.c2)}`;
    if (wholeRows) return `${r.r1}:${r.r2}`;
    const a = rowColToRef(r.c1, r.r1), b = rowColToRef(r.c2, r.r2);
    return a === b ? a : `${a}:${b}`;
  }
  /**
   * The selection: the sheet, the active cell and the range (1-based, inclusive; whole columns go to row 1048576, whole rows to
   * column XFD).
   */
  getSelection() {
    const r = this.range;
    return { sheet: this.sheetIndex, ref: rowColToRef(this.sel.col, this.sel.row), range: this.rangeRef(), col: this.sel.col, row: this.sel.row, ...r };
  }
  /** Selects a range in A1 ("B2:D8", "C:C", "3:5", "Plan2!A1"); the active cell is the first. */
  selectRange(ref) {
    const m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(ref.trim());
    if (m) {
      const name = (m[1] ?? m[2] ?? "").replace(/''/g, "'");
      const idx = this.sheetNames.findIndex((s) => s.toLowerCase() === name.toLowerCase());
      if (idx < 0) throw new Error(`no such sheet: ${name}`);
      this.selectSheet(idx);
      ref = m[3];
    }
    const rg = parseRange(ref.replace(/\$/g, "").toUpperCase());
    if (!rg) throw new Error(`invalid reference: ${ref}`);
    if (this.editing) this.commitEdit();
    this.activate(rg.c1 === 0 ? 1 : rg.c1, rg.r1 === 0 ? 1 : rg.r1);
    if (rg.r1 === 0) this.selectLines("cols", rg.c1, rg.c2);
    else if (rg.c1 === 0) this.selectLines("rows", rg.r1, rg.r2);
    else if (rg.c2 !== rg.c1 || rg.r2 !== rg.r1) this.extendTo(rg.c2, rg.r2);
    this.ensureVisible();
    this.emitSelection();
    this.paint();
  }
  /** Ctrl+arrow: to the edge of the data region in the direction (or the end of the grid). */
  dataEdge(col, row, dc, dr) {
    const v = this.view;
    const e = this.read("data_edge", col, row, dc, dr, v.maxCol, v.maxRow);
    return e ? { col: e[0], row: e[1] } : { col, row };
  }
  /** The last used cell of the sheet (Ctrl+End). */
  lastUsedCell() {
    const e = this.read("last_cell");
    return e ? { col: e[0], row: e[1] } : { col: 1, row: 1 };
  }
  /**
   * The status-bar statistics of the selection (as Excel): `count` = non-empty cells, `numericCount` = with a number, and the
   * sum/average/minimum/maximum of the numbers (undefined without numbers).
   */
  selectionStats() {
    const r = this.range;
    const cells = (Math.min(r.c2, MAX_COLS) - r.c1 + 1) * (Math.min(r.r2, MAX_ROWS) - r.r1 + 1);
    return this.read("stats") ?? { cells, count: 0, numericCount: 0 };
  }
  /** The text of a number for the status bar, in the active cell's format (as Excel). */
  formatStat(n) {
    return String(this.read("format_stat", n) ?? "");
  }
  // ───────────────────────── UNDO / REDO ─────────────────────────
  /** The label of the next Undo/Redo (the tooltip), or null. */
  get undoLabel() {
    return this.stateOrNull()?.undoLabel ?? null;
  }
  get redoLabel() {
    return this.stateOrNull()?.redoLabel ?? null;
  }
  canUndo() {
    return this.stateOrNull()?.canUndo ?? false;
  }
  canRedo() {
    return this.stateOrNull()?.canRedo ?? false;
  }
  /** The state of the session (null before `ready`). */
  stateOrNull() {
    const e = this.live();
    if (!e) return null;
    try {
      return e.state();
    } catch (x) {
      this.commandFailed("state", x);
      return null;
    }
  }
  /** Undoes the last change (Ctrl+Z): content, formatting, sizes, merges, panes… (false before `ready`). */
  undo() {
    if (this.editing) {
      this.cancelEdit();
      return true;
    }
    if (!this.live()) return false;
    const label = this.stateOrNull()?.undoLabel ?? "";
    const r = this.route("undo", [], { select: false, kind: "undo", structural: _UniversalSheetElement.STRUCT_LABELS.has(label) });
    return r ? r.result : false;
  }
  /** Redoes what was undone (Ctrl+Y) (false before `ready`). */
  redo() {
    if (!this.live()) return false;
    const label = this.stateOrNull()?.redoLabel ?? "";
    const r = this.route("redo", [], { select: false, kind: "redo", structural: _UniversalSheetElement.STRUCT_LABELS.has(label) });
    return r ? r.result : false;
  }
  // ───────────────────────── "CHANGED" STATE ─────────────────────────
  changePending = null;
  /** Changed since the load (or since `setDirty(false)`, which the host calls after saving)? */
  isDirty() {
    return this.stateOrNull()?.dirty ?? false;
  }
  /** Marks the workbook changed or saved (nothing before `ready`: a new workbook is not changed). */
  setDirty(v) {
    const e = this.live();
    if (e) {
      try {
        this.rustState = e.cmd("set_dirty", v ? 1 : 0).state;
      } catch (x) {
        this.commandFailed("set_dirty", x);
      }
    }
    this.syncChrome();
  }
  /** The model changed: tell the bars and the host (`us-change`, once per task). */
  changed(kind) {
    if (this.changePending !== null) return;
    this.changePending = kind;
    queueMicrotask(() => {
      const k = this.changePending ?? kind;
      this.changePending = null;
      this.dispatchEvent(new CustomEvent("us-change", { detail: { kind: k } }));
      this.syncChrome();
    });
  }
  // ───────────────────────── FILE ─────────────────────────
  /**
   * A blank workbook (File › New): one sheet, Normal font Aptos Narrow 11. With an open workbook the session replaces it (one undo
   * history); before one, a new session opens (the promise of `ready`).
   */
  newWorkbook() {
    if (this.live()) {
      this.fileName = void 0;
      if (this.editing) this.cancelEdit();
      this.route("new_workbook", [], { select: false, structural: true, kind: "new" });
      this.recoveredParts = [];
      reportRecovery(this, [], "us-text-recovered");
      this.dispatchEvent(new CustomEvent("us-load", { detail: { reload: this.reloading } }));
      return Promise.resolve();
    }
    this.fileName = void 0;
    return this.loadXlsx(new Uint8Array(0));
  }
  /** The index of the active sheet. */
  get activeSheet() {
    return this.sheetIndex;
  }
  /** The workbook's Normal font (style 0) — the one of the column widths and of the exported PDF. */
  get defaultFontName() {
    return this.normalFont[0];
  }
  /** Repaints the grid (e.g. the page's accent changed). */
  repaint() {
    this.paint();
  }
  /** Focus on the grid (typing goes to the active cell). */
  focus(options) {
    this.canvas.focus(options);
  }
  /** The zoom (0.4–3). */
  getZoom() {
    return this.zoom;
  }
  /** Inserts a new (empty) sheet at the end and selects it — Insert › Sheet. Returns the name given. Throws before `ready`. */
  addSheet(name) {
    const r = this.route("add_sheet", [name ?? ""], { structural: true, kind: "sheet" });
    if (!r) throw new Error("universal-sheet: addSheet failed");
    return r.result;
  }
  /** Recalculates the whole workbook (Formulas › Calculate Now, F9). */
  recalculate() {
    this.route("recalc", [], { kind: "recalc" });
  }
  /** The function names in the formula language (Insert Function). */
  getFunctionNames() {
    return functionNames(this.fTag.lang).map((f) => f.name);
  }
  /** Starts editing the active cell with `=FUNCTION(` (Insert Function). */
  insertFunction(name) {
    if (!this.view) return;
    this.beginEdit(this.sel.col, this.sel.row, `=${name}(`, false);
  }
  /**
   * AutoSum (Σ, Alt+=) with SUM/AVERAGE/COUNT/MAX/MIN: one cell → the formula over the numbers just above (or to the left), being
   * edited, as Excel; a range → the result of each column in the cell below it.
   */
  autoSum(fn = "SUM") {
    const r = this.route("autosum", [fn], { kind: "edit" });
    if (r && typeof r.result === "string") {
      try {
        this.live()?.cmd("cancel");
      } catch (x) {
        this.commandFailed("cancel", x);
      }
      this.beginEdit(this.sel.col, this.sel.row, r.result, false);
    }
  }
  // ───────────────────────── CLEAR / FILL / COPY ─────────────────────────
  /** Clear (Home › Editing): the contents, the formats or everything of the selection. */
  clear(what = "contents") {
    this.route("clear", [what], { kind: what === "contents" ? "clearContents" : what === "formats" ? "clearFormats" : "clearAll" });
  }
  /** Fill Down (Ctrl+D) / Right (Ctrl+R): copies the first row/column (or the neighbour, for one) adjusting the formulas. */
  fill(dir) {
    this.route(dir === "down" ? "fill_down" : "fill_right", [], { kind: "fill" });
  }
  /**
   * Copy (Ctrl+C): the text of the selection (the shown values, tab-separated, as Excel puts it on the clipboard) and the internal
   * copy, which pasted here brings formulas (adjusted) and formats.
   */
  copy(cut = false) {
    const r = this.route(cut ? "cut" : "copy", []);
    return r?.result ?? "";
  }
  /** Cut (Ctrl+X): as copy; pasting MOVES the content (formulas unchanged). */
  cut() {
    return this.copy(true);
  }
  /**
   * Paste (Ctrl+V) at the active cell. Without `text` (or with the text of the last copy from here): the internal copy, with
   * adjusted formulas and the formats; `valuesOnly` pastes only the values. Outside text: lines and tabs become cells, as typed.
   */
  paste(text, opts = {}) {
    this.route("paste", text === void 0 ? [opts.valuesOnly ? 1 : 0] : [opts.valuesOnly ? 1 : 0, text], { kind: "paste" });
  }
  /** Is there an internal copy to paste? */
  get hasClipboard() {
    return !!this.stateOrNull()?.clip;
  }
  onCopyEvent = (e) => {
    if (this.editing || !this.view) return;
    e.preventDefault();
    e.clipboardData?.setData("text/plain", this.copy(e.type === "cut"));
    if (e.type === "cut") this.paint();
  };
  onPasteEvent = (e) => {
    if (this.editing || !this.view) return;
    e.preventDefault();
    this.paste(e.clipboardData?.getData("text/plain") ?? "");
  };
  // ───────────────────────── FORMAT ─────────────────────────
  /**
   * The format of the active cell (the bars' checked buttons): font, fill, alignment, wrap, number format and whether it is
   * merged. Before `ready`: the defaults.
   */
  getCellFormat() {
    const f = this.read("cell_format");
    if (!f) return { bold: false, italic: false, underline: false, strike: false, fontName: this.normalFont[0], fontSize: this.normalFont[1], wrap: false, indent: 0, numFmtCode: "General", merged: false };
    const out = { ...f };
    for (const k of ["color", "fill", "horizontal", "vertical"]) if (out[k] === null) delete out[k];
    return out;
  }
  /**
   * Formats the selection at once (one Undo step): font, fill (`#RRGGBB`; null = none), borders, alignment and number format (an
   * item of the list, `{ code }` or `{ id, code }`).
   */
  setFormat(change) {
    this.route("format", _UniversalSheetElement.formatArgs(change), { kind: "format" });
  }
  /** The workbook's properties (docProps/core.xml and app.xml) and the sheet names. */
  getProperties() {
    const part = (name) => String(this.read("part", name) ?? "");
    const core = part("docProps/core.xml");
    const app = part("docProps/app.xml");
    const tag = (xml, name) => {
      const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(xml);
      const v = m?.[1]?.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
      return v || void 0;
    };
    const out = { sheets: this.getSheetNames() };
    const set = (k, v) => {
      if (v) out[k] = v;
    };
    set("title", tag(core, "title"));
    set("subject", tag(core, "subject"));
    set("creator", tag(core, "creator"));
    set("lastModifiedBy", tag(core, "lastModifiedBy"));
    set("created", tag(core, "created"));
    set("modified", tag(core, "modified"));
    set("application", tag(app, "Application"));
    return out;
  }
  /** The font of the selection (bold, italic, size, colour…). */
  setFont(font) {
    this.setFormat({ font });
  }
  /** The alignment of the selection (horizontal, vertical, wrap text, indent). */
  setAlignment(align) {
    this.setFormat({ align });
  }
  /** The number format of the selection: an item of Excel's list or a code (More Formats). */
  setNumberFormat(fmt) {
    this.setFormat({ numFmt: fmt });
  }
  /** Increase (+1) / Decrease (−1) Decimal, from the format of each cell. */
  adjustDecimals(delta) {
    this.route("decimals", [delta > 0 ? "+1" : "-1"], { kind: "format" });
  }
  /**
   * Borders of the selection, as Excel's Borders button: `all`, `outside`, `thickOutside`, `top`/`bottom`/`left`/`right` (only that
   * edge of the range), `none`. `color` #RRGGBB.
   */
  setBorders(kind, color = "#000000") {
    this.route("border", [kind, color], { kind: "borders" });
  }
  // ───────────────────────── MERGE ─────────────────────────
  /** Do the other cells of the selection hold content (a merge keeps only the upper-left one)? */
  mergeLosesData() {
    return this.read("merge_loses_data") === true;
  }
  /**
   * Merge (Home › Alignment): `center` = Merge & Center, `across` = Merge Across (one merge per row), `cells` = Merge Cells. As
   * Excel, only the upper-left content stays.
   */
  merge(kind = "center") {
    this.route("merge", [kind], { structural: true, kind: "merge" });
  }
  /** Unmerge the merges the selection touches. */
  unmerge() {
    this.route("unmerge", [], { structural: true, kind: "merge" });
  }
  // ───────────────────────── VIEW: PANES AND GRID ─────────────────────────
  /** The frozen panes of the active sheet (0 = none). */
  get frozenPanes() {
    const v = this.view;
    return { cols: v?.frozenCols ?? 0, rows: v?.frozenRows ?? 0 };
  }
  /**
   * Freeze Panes: `cols` columns at the left and `rows` rows at the top (0, 0 unfreezes). Without arguments: at the active cell
   * (what is above and to the left of it), as Excel.
   */
  freezePanes(cols, rows) {
    if (this.route("freeze", [cols ?? "", rows ?? ""], { structural: true, kind: "view" })) {
      this.scrollX = 0;
      this.scrollY = 0;
      this.paint();
    }
  }
  /** Gridlines shown on the active sheet (View › Gridlines); saved in the file. */
  get showGridlines() {
    return this.view?.showGridLines !== false;
  }
  set showGridlines(on) {
    if (this.showGridlines !== on) this.route("gridlines", [on ? 1 : 0], { structural: true, kind: "view" });
  }
  // ───────────────────────── WIDTH, HEIGHT, HIDE ─────────────────────────
  /** The columns (or rows) of the selection, clipped to the grid. */
  selectedLines(kind) {
    const v = this.view;
    if (!v) return [];
    const r = this.range;
    const out = [];
    if (kind === "cols") for (let c = r.c1; c <= Math.min(r.c2, Math.max(v.maxCol, r.c1)); c++) out.push(c);
    else for (let k = r.r1; k <= Math.min(r.r2, Math.max(v.maxRow, r.r1)); k++) out.push(k);
    return out;
  }
  /**
   * The column width as Excel shows it (Column Width, `ColumnWidth`): characters of the Normal font's maximum digit, without the 5 px
   * padding — 8.43 on the default 64 px column with MDW 7. During a header drag: the width being dragged.
   */
  columnWidth(col = this.sel.col) {
    if (!this.view) return 0;
    return Number(this.read("column_width", col) ?? 0);
  }
  /** The row height (points). During a header drag: the height being dragged. */
  rowHeightPt(row = this.sel.row) {
    if (!this.view) return 0;
    return Number(this.read("row_height_pt", row) ?? 0);
  }
  /** Column Width (Format): in characters as Excel shows it (see columnWidth), on the selection's columns (0 hides). */
  setColumnWidth(width, cols = this.selectedLines("cols")) {
    this.route("col_width", [width, cols.join(",")], { structural: true, kind: "resize" });
  }
  /** Row Height (Format): in points, on the selection's rows (0 hides). */
  setRowHeight(pt, rows = this.selectedLines("rows")) {
    this.route("row_height", [pt, rows.join(",")], { structural: true, kind: "resize" });
  }
  /** AutoFit Column Width on the selection's columns. */
  autofitColumns(cols = this.selectedLines("cols")) {
    this.need("autofitColumns");
    this.provideAutofit(cols);
    this.route("autofit_cols", [cols.join(",")], { structural: true, kind: "resize" });
  }
  /** AutoFit Row Height: the rows go back to the automatic height. */
  autofitRows(rows = this.selectedLines("rows")) {
    this.route("autofit_rows", [rows.join(",")], { structural: true, kind: "resize" });
  }
  /** Hide/Unhide the selection's columns or rows (Unhide: the hidden ones INSIDE it and next to it). */
  setHidden(kind, hidden) {
    this.route(hidden ? "hide" : "unhide", [kind], { structural: true, kind: "resize" });
  }
  // ───────────────────────── FIND AND REPLACE ─────────────────────────
  /**
   * Find (Ctrl+F): the next cell (or the previous, `backwards`) whose text contains `query`, from the active one, by rows; with
   * `allSheets` through the other sheets. Selects the cell found and returns it (null = nothing).
   */
  find(query, opts = {}) {
    const r = this.route("find", [query, _UniversalSheetElement.findFlags(opts)]);
    return r?.result ?? null;
  }
  /** Replace: replaces in the active cell (when it matches) and goes to the next match. */
  replace(query, replacement, opts = {}) {
    const r = this.route("replace", [query, replacement, _UniversalSheetElement.findFlags(opts)], { kind: "edit" });
    return r?.result ?? null;
  }
  /** Replace All: on the active sheet (or all, `allSheets`); returns how many cells changed. */
  replaceAll(query, replacement, opts = {}) {
    const r = this.route("replace_all", [query, replacement, _UniversalSheetElement.findFlags(opts)], { kind: "edit" });
    return r?.result ?? 0;
  }
  // ───────────────────────── CELL EDITING ─────────────────────────
  /**
   * Starts editing a cell: an `<input>` over the cell. `initialText` given → the input starts WITH it (typing into the cell);
   * absent + `keepCurrent` → the current text; absent → empty. Enter/Tab commit, Escape cancels, blur commits.
   */
  beginEdit(col, row, initialText, keepCurrent = false) {
    if (!this.view || !this.live()) return;
    if (this.editing) this.commitEdit();
    const origin = this.snapToMergeOrigin(col, row);
    this.activate(origin.col, origin.row);
    this.ensureVisible();
    this.paint();
    this.editing = origin;
    let text;
    if (initialText !== void 0) text = initialText;
    else if (keepCurrent) text = this.barText(origin.col, origin.row).edit;
    else text = "";
    const merge = this.mergeAt(origin.col, origin.row);
    const firstCol = merge ? merge.firstCol : origin.col;
    const lastCol = merge ? merge.lastCol : origin.col;
    const firstRow = merge ? merge.firstRow : origin.row;
    const lastRow = merge ? merge.lastRow : origin.row;
    const left = HEADER_W + this.colX(firstCol);
    const top = HEADER_H + this.rowY(firstRow);
    const w = (this.xs[lastCol] ?? 0) - (this.xs[firstCol - 1] ?? 0);
    const h = (this.ys[lastRow] ?? 0) - (this.ys[firstRow - 1] ?? 0);
    const input = document.createElement("input");
    input.type = "text";
    input.value = text;
    input.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${Math.max(w, 60)}px;height:${Math.max(h, 18)}px;padding:0 3px;margin:0;border:2px solid #1f6f4f;outline:none;background:#ffffff;color:#1f1f1f;font:${11 * this.zoom}px 'Aptos Narrow', Segoe UI, Arial, sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.15);z-index:5;`;
    this.wrap.appendChild(input);
    this.editor = input;
    input.focus();
    if (keepCurrent && initialText === void 0) {
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (initialText !== void 0 && initialText.length > 0) {
      input.setSelectionRange(input.value.length, input.value.length);
    } else input.select();
    this.autocomplete.attach(input);
    let suppressBlur = false;
    input.addEventListener("keydown", (ev) => {
      if (this.autocomplete.handleKey(ev)) return;
      if ((ev.key === "Enter" || ev.key === "Tab") && !this.commitEdit()) {
        ev.preventDefault();
        return;
      }
      if (ev.key === "Enter") {
        ev.preventDefault();
        suppressBlur = true;
        if (this.view && this.sel.row < this.view.maxRow) {
          this.activate(this.sel.col, this.sel.row + 1);
          this.ensureVisible();
          this.emitSelection();
          this.paint();
        }
        this.canvas.focus();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        suppressBlur = true;
        this.cancelEdit();
        this.canvas.focus();
      } else if (ev.key === "Tab") {
        ev.preventDefault();
        suppressBlur = true;
        const dir = ev.shiftKey ? -1 : 1;
        const next = Math.max(1, Math.min(this.view.maxCol, this.sel.col + dir));
        this.activate(next, this.sel.row);
        this.ensureVisible();
        this.emitSelection();
        this.paint();
        this.canvas.focus();
      }
    });
    input.addEventListener("blur", () => {
      if (suppressBlur || !this.editing || this.autocomplete.holdsFocus()) return;
      this.commitEdit();
    });
  }
  /**
   * Commits the editor's content (an entry of the session). A refused entry (invalid formula, part of an array): warns, keeps
   * editing and returns false.
   */
  commitEdit() {
    if (!this.editor || !this.editing) return true;
    const text = this.editor.value;
    const { col, row } = this.editing;
    const res = this.commitCell(col, row, text);
    if (!res.ok) {
      this.showEntryError(res.message);
      this.editor?.focus();
      return false;
    }
    const ed = this.editor;
    this.editor = null;
    this.editing = null;
    this.autocomplete.detach();
    ed?.remove();
    this.emitSelection();
    this.paint();
    return true;
  }
  /** The editor's commit: the cell being edited takes the text as typed (one `typing` entry). */
  commitCell(col, row, text) {
    const e = this.live();
    if (!e) return { ok: true, views: /* @__PURE__ */ new Set(), grew: false };
    try {
      e.cmd("selection", this.sheetIndex, col, row, col, row, col, row);
      const r = e.cmd("enter", text);
      const res = _UniversalSheetElement.editResult(r.result);
      if (res.ok) {
        this.hideEntryError();
        this.applyState(r.state);
        this.refresh(false);
        this.edited(col, row, text);
        this.changed("edit");
      }
      return res;
    } catch (x) {
      this.commandFailed("enter", x);
      return { ok: false, message: "" };
    }
  }
  /** `us-edit` of a written cell. */
  edited(col, row, text) {
    this.dispatchEvent(new CustomEvent("us-edit", { detail: { ref: rowColToRef(col, row), text } }));
  }
  /** Discards the edit in progress without changing the model. */
  cancelEdit() {
    if (!this.editor) return;
    const ed = this.editor;
    this.editor = null;
    this.editing = null;
    this.autocomplete.detach();
    this.hideEntryError();
    ed.remove();
    this.paint();
  }
  /**
   * Writes `text` — as typed, in the formula language — to cell `(col,row)` of the active sheet: "" clears; "=…" a formula; the rest
   * becomes a constant typed as Excel does (number, date, %, currency, boolean, error, text) with the format the entry applies. The
   * engine recalculates the dependents (every sheet). An invalid formula is refused (`ok: false` with the message), as Excel.
   */
  setCellValue(col, row, text) {
    const r = this.route("set_cell", [col, row, text], { kind: "edit" });
    if (!r) return { ok: false, message: "" };
    const res = _UniversalSheetElement.editResult(r.result);
    if (res.ok) {
      this.hideEntryError();
      this.edited(col, row, text);
    }
    return res;
  }
  /** For an outside formula bar: commits its text to the active cell (one undo step). */
  setActiveCellText(text) {
    const { col, row } = this.sel;
    const r = this.route("enter", [text], { kind: "edit" });
    if (!r) return { ok: false, message: "" };
    const res = _UniversalSheetElement.editResult(r.result);
    if (!res.ok) this.dispatchEvent(new CustomEvent("us-entry-error", { detail: { message: res.message } }));
    else this.edited(col, row, text);
    return res;
  }
  /** A refused entry (Excel opens a box; here a label under the editor + the event). */
  entryError = null;
  showEntryError(message) {
    this.dispatchEvent(new CustomEvent("us-entry-error", { detail: { message } }));
    if (!message || !this.editor) return;
    const tip = this.entryError ??= document.createElement("div");
    tip.textContent = message;
    tip.setAttribute("role", "alert");
    tip.style.cssText = `position:absolute;left:${this.editor.offsetLeft}px;top:${this.editor.offsetTop + this.editor.offsetHeight + 2}px;z-index:7;background:#fdecea;color:#8a1c1c;border:1px solid #e0a3a3;border-radius:3px;padding:3px 8px;font:12px Segoe UI,Arial,sans-serif;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.15);`;
    if (!tip.isConnected) this.wrap.appendChild(tip);
    this.editor.addEventListener("input", () => this.hideEntryError(), { once: true });
  }
  hideEntryError() {
    this.entryError?.remove();
  }
  /** Repositions the editor (scroll/zoom). Without an edit in progress: nothing. */
  repositionEditor() {
    if (!this.editor || !this.editing) return;
    const merge = this.mergeAt(this.editing.col, this.editing.row);
    const firstCol = merge ? merge.firstCol : this.editing.col;
    const lastCol = merge ? merge.lastCol : this.editing.col;
    const firstRow = merge ? merge.firstRow : this.editing.row;
    const lastRow = merge ? merge.lastRow : this.editing.row;
    const left = HEADER_W + this.colX(firstCol);
    const top = HEADER_H + this.rowY(firstRow);
    const w = (this.xs[lastCol] ?? 0) - (this.xs[firstCol - 1] ?? 0);
    const h = (this.ys[lastRow] ?? 0) - (this.ys[firstRow - 1] ?? 0);
    this.editor.style.left = `${left}px`;
    this.editor.style.top = `${top}px`;
    this.editor.style.width = `${Math.max(w, 60)}px`;
    this.editor.style.height = `${Math.max(h, 18)}px`;
  }
  ensureVisible(target = this.sel) {
    const v = this.view;
    if (!v) return;
    const col = Math.min(target.col, v.maxCol), row = Math.min(target.row, v.maxRow);
    const vw = this.canvas.clientWidth - HEADER_W;
    const vh = this.canvas.clientHeight - HEADER_H;
    const fw = this.frozenW();
    const fh = this.frozenH();
    if (col > v.frozenCols) {
      const left = this.xs[col - 1] ?? 0;
      const right = this.xs[col] ?? 0;
      if (left - this.scrollX < fw) this.scrollX = left - fw;
      else if (right - this.scrollX > vw) this.scrollX = right - vw;
    }
    if (row > v.frozenRows) {
      const top = this.ys[row - 1] ?? 0;
      const bottom = this.ys[row] ?? 0;
      if (top - this.scrollY < fh) this.scrollY = top - fh;
      else if (bottom - this.scrollY > vh) this.scrollY = bottom - vh;
    }
    this.scrollX = Math.max(0, this.scrollX);
    this.scrollY = Math.max(0, this.scrollY);
  }
  // ---- painting ----
  paint() {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    const v = this.view;
    if (!v) {
      if (this.openGen > 0 || this.errorInfo) return;
      ctx.fillStyle = "#888";
      ctx.font = "14px Segoe UI, Arial";
      ctx.fillText(this.uiText.empty, 20, 30);
      return;
    }
    if (this.paintFrame(ctx, W, H) && !v.chartsheet && this.xs.length) this.paintScrollbars(ctx, W, H);
  }
  /** One frame of the engine's display list on the canvas; false when it could not be made (it stays blank until the next one). */
  paintFrame(ctx, W, H) {
    const b = this.live();
    if (!b) return false;
    try {
      const host = this.host_();
      if (this.paintedSheet !== this.sheetIndex) {
        b.activate(this.sheetIndex, host);
        this.paintedSheet = this.sheetIndex;
      }
      b.setAccent(this.accent());
      this.status.textContent = rowColToRef(this.sel.col, this.sel.row);
      b.paint(ctx, {
        sheet: this.sheetIndex,
        width: W,
        height: H,
        dpr: window.devicePixelRatio || 1,
        scrollX: this.scrollX,
        scrollY: this.scrollY,
        zoom: this.zoom,
        selection: [this.sel.col, this.sel.row, this.range.c1, this.range.r1, this.range.c2, this.range.r2],
        capture: this.capture,
        ...this.editing ? { editing: [this.editing.col, this.editing.row] } : {}
      }, host);
      return true;
    } catch (e) {
      this.paintedSheet = -1;
      this.commandFailed("paint", e);
      return false;
    }
  }
  /**
   * Paints columns 1..nCols × rows 1..nRows of sheet `index` at 100%, without headers, selection or frozen panes, on a canvas of
   * the EXACT size of the region — what Excel draws in a linked picture (camera) of the same range. The extents of the sheet grow to
   * the region and stay. Returns the size in px.
   */
  renderRegionToCanvas(index, canvas, nCols, nRows) {
    const e = this.live();
    if (!this.views[index] || !e) return { w: 0, h: 0 };
    try {
      e.setAccent(this.accent());
      const out = e.region(canvas, index, nCols, nRows, this.host_());
      this.paintedSheet = -1;
      if (index === this.sheetIndex) this.recalcGrid();
      return out;
    } catch (x) {
      this.commandFailed("region", x);
      return { w: 0, h: 0 };
    }
  }
  /**
   * Resolves when the workbook is open, the fonts of its styles are resolved, a frame asked its pictures and they are decoded
   * (captures, exports, harnesses). Resolves (without waiting) when the load failed.
   */
  async drawingsReady() {
    try {
      await this.readyPromise;
    } catch {
      return;
    }
    const e = this.live();
    if (!e) return;
    await this.fontResolver.resolve(["Aptos Narrow", "Arial", ...e.fontNames()]).catch(() => {
    });
    this.paint();
    await e.settled();
  }
  paintScrollbars(ctx, W, H) {
    const mx = this.maxScrollX();
    const my = this.maxScrollY();
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    if (my > 0) {
      const track = H - HEADER_H;
      const thumb = Math.max(24, track * (this.canvas.clientHeight - HEADER_H) / (this.ys[this.ys.length - 1] ?? 1));
      const top = HEADER_H + (track - thumb) * (this.scrollY / my);
      ctx.fillRect(W - 10, top, 8, thumb);
    }
    if (mx > 0) {
      const track = W - HEADER_W;
      const thumb = Math.max(24, track * (this.canvas.clientWidth - HEADER_W) / (this.xs[this.xs.length - 1] ?? 1));
      const left = HEADER_W + (track - thumb) * (this.scrollX / mx);
      ctx.fillRect(left, H - 10, thumb, 8);
    }
  }
};
function colLetters(col) {
  let s = "";
  let c = col;
  while (c > 0) {
    const r = (c - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s;
}
var MAX_ROWS = 1048576;
var MAX_COLS = 16384;
function parseRange(ref) {
  const cols = /^([A-Z]{1,3}):([A-Z]{1,3})$/.exec(ref);
  if (cols) {
    const a = refToRowCol(`${cols[1]}1`).col, b = refToRowCol(`${cols[2]}1`).col;
    return { c1: Math.min(a, b), r1: 0, c2: Math.max(a, b), r2: 0 };
  }
  const rows = /^(\d+):(\d+)$/.exec(ref);
  if (rows) {
    const a = Number(rows[1]), b = Number(rows[2]);
    return a >= 1 && b >= 1 ? { c1: 0, r1: Math.min(a, b), c2: 0, r2: Math.max(a, b) } : null;
  }
  const m = /^([A-Z]{1,3}[0-9]+)(?::([A-Z]{1,3}[0-9]+))?$/.exec(ref);
  if (!m) return null;
  try {
    const s = refToRowCol(m[1]), e = m[2] ? refToRowCol(m[2]) : s;
    if (s.row < 1 || e.row < 1) return null;
    return { c1: Math.min(s.col, e.col), r1: Math.min(s.row, e.row), c2: Math.max(s.col, e.col), r2: Math.max(s.row, e.row) };
  } catch {
    return null;
  }
}
customElements.define("universal-sheet", UniversalSheetElement);

// src/index.ts
async function openWorkbook(el, bytes, name, opts = {}) {
  const { appFor } = await import("./chunks/chrome-app-DN74DXHC.js");
  return appFor(el).openBytes(bytes, name, null, opts);
}

// demo/main.ts
var bridge = window.universalSheet;
FontResolver.shared().configure({
  baseUrl: "./fonts",
  host: bridge?.listFonts && bridge.resolveFonts ? { list: bridge.listFonts, resolve: bridge.resolveFonts } : null
});
var us = document.getElementById("us");
if (new URLSearchParams(location.search).has("bare")) {
  us.removeAttribute("topbar");
  us.removeAttribute("bottombar");
}
var setTitle = (t) => {
  document.title = `${t} \u2014 Universal Sheet`;
};
if (bridge) {
  const enc = new TextEncoder();
  const host = {
    openFile: bridge.openXlsx ? () => bridge.openXlsx() : void 0,
    // salvar/exportar nativos: grava direto no caminho já conhecido e pergunta só no Salvar como
    saveFile: bridge.saveFile ? (data, o) => bridge.saveFile({ suggestedName: o.name, bytes: data, ...o.path ? { path: o.path } : {} }) : void 0,
    exportFile: bridge.exportFile ? async (kind, name, data) => {
      const r = await bridge.exportFile({
        suggestedName: name,
        kind,
        bytes: async () => {
          const d = await data();
          return typeof d === "string" ? enc.encode(d) : d;
        }
      });
      return r?.name ?? null;
    } : void 0,
    setTitleTheme: bridge.setTitleTheme ? (d, c) => bridge.setTitleTheme(d, c) : void 0,
    setDirty: bridge.setDirty ? (d, n) => bridge.setDirty(d, n) : void 0,
    onSaveBeforeClose: bridge.onSaveBeforeClose ? (cb) => bridge.onSaveBeforeClose(cb) : void 0,
    closeWindow: bridge.closeWindow ? () => bridge.closeWindow() : void 0,
    // hyperlinks the component does not open itself: Word's hyperlink security notice in the main process
    openLink: bridge.openLink ? (u) => bridge.openLink(u) : void 0,
    setTitle,
    // janela sem moldura (titleBarOverlay): a linha de título reserva os controles e arrasta a janela
    windowControlsOverlay: true
  };
  us.host = host;
} else {
  us.host = { setTitle };
}
(async () => {
  let fromOs = false;
  if (bridge?.onOpenFile) {
    bridge.onOpenFile(async (doc) => {
      fromOs = true;
      return openWorkbook(us, new Uint8Array(doc.bytes), doc.name, doc.path ? { path: doc.path } : {});
    });
    await new Promise((r) => setTimeout(r, 150));
    if (fromOs) return;
  }
  try {
    const res = await fetch("/samples/showcase.xlsx");
    if (res.ok) {
      await openWorkbook(us, new Uint8Array(await res.arrayBuffer()), "showcase.xlsx");
      return;
    }
  } catch {
  }
  us.newWorkbook();
  us.focus();
})();
