import {
  ThemeBuilder
} from "./chunk-OSG5LP6V.js";
import {
  kitOf
} from "./chunk-3LECZOQV.js";
import {
  openDialog,
  showToast
} from "./chunk-TK4VF7TA.js";
import {
  COMMON_FONTS,
  FontResolver
} from "./chunk-3E4D3TT7.js";
import {
  pickLabels,
  uiLang
} from "./chunk-UQLZENDR.js";

// ../../../shared/ui/src/font-embedding-dialog.ts
var LABELS = {
  en: {
    and: "and",
    title: "Fonts in the file",
    embed: "Embed fonts in the file",
    subset: "Embed only the characters used",
    subsetNote: "(smaller file; editing with other characters on another computer uses another font)",
    skipCommon: "Do not embed common system fonts",
    neverEmbedded: (common) => `${common} are never embedded.`,
    note: "Only fonts whose file is available and whose license allows embedding are included; the ones left out are reported when saving.",
    cancel: "Cancel",
    ok: "OK",
    reasons: { common: "common system font", license: "the license does not allow it", unavailable: "font file unavailable" },
    embedded: "Fonts embedded",
    notEmbedded: "not embedded"
  },
  pt: {
    and: "e",
    title: "Fontes no arquivo",
    embed: "Incorporar fontes no arquivo",
    subset: "Incorporar s\xF3 os caracteres usados",
    subsetNote: "(arquivo menor; editar com outros caracteres em outra m\xE1quina usa outra fonte)",
    skipCommon: "N\xE3o incorporar fontes comuns do sistema",
    neverEmbedded: (common) => `${common} nunca s\xE3o incorporadas.`,
    note: "S\xF3 entram fontes cujo arquivo est\xE1 dispon\xEDvel e cuja licen\xE7a permite incorporar; as que ficarem de fora s\xE3o avisadas ao salvar.",
    cancel: "Cancelar",
    ok: "OK",
    reasons: { common: "fonte comum do sistema", license: "a licen\xE7a n\xE3o permite", unavailable: "arquivo da fonte indispon\xEDvel" },
    embedded: "Fontes incorporadas",
    notEmbedded: "n\xE3o incorporadas"
  },
  es: {
    and: "y",
    title: "Fuentes en el archivo",
    embed: "Incrustar fuentes en el archivo",
    subset: "Incrustar solo los caracteres usados",
    subsetNote: "(archivo m\xE1s peque\xF1o; editar con otros caracteres en otro equipo usa otra fuente)",
    skipCommon: "No incrustar fuentes comunes del sistema",
    neverEmbedded: (common) => `${common} nunca se incrustan.`,
    note: "Solo se incluyen las fuentes cuyo archivo est\xE1 disponible y cuya licencia permite incrustarlas; las que quedan fuera se notifican al guardar.",
    cancel: "Cancelar",
    ok: "Aceptar",
    reasons: { common: "fuente com\xFAn del sistema", license: "la licencia no lo permite", unavailable: "archivo de fuente no disponible" },
    embedded: "Fuentes incrustadas",
    notEmbedded: "no incrustadas"
  }
};
var join = (xs, L) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${L.and} ${xs[xs.length - 1]}`;
function openFontEmbeddingDialog(opts) {
  const { app, settings } = opts;
  const L = pickLabels(opts.lang, LABELS);
  const dlg = document.createElement("dialog");
  dlg.className = "uo-font-embedding";
  dlg.style.cssText = "max-width:460px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:12px;padding:20px 22px;font:inherit;color:inherit;background:Canvas;";
  const common = join(COMMON_FONTS[app], L);
  dlg.innerHTML = `
    <form method="dialog" style="display:flex;flex-direction:column;gap:12px;margin:0">
      <strong style="font-size:1.1em">${L.title}</strong>
      <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="embed"> <span>${L.embed}</span></label>
      <div data-sub style="display:flex;flex-direction:column;gap:10px;margin-left:26px">
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="subset">
          <span>${L.subset} <small style="opacity:.7">${L.subsetNote}</small></span></label>
        ${app === "write" ? `<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="skipCommon">
               <span>${L.skipCommon} <small style="opacity:.7">(${common})</small></span></label>` : `<small style="opacity:.7">${L.neverEmbedded(common)}</small>`}
      </div>
      <small style="opacity:.7">${L.note}</small>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
        <button value="cancel" type="submit">${L.cancel}</button>
        <button value="ok" type="submit">${L.ok}</button>
      </div>
    </form>`;
  const box = (n) => dlg.querySelector(`input[name="${n}"]`);
  const embed = box("embed"), subset = box("subset"), skipCommon = box("skipCommon");
  embed.checked = settings.embed;
  subset.checked = settings.subset;
  if (skipCommon) skipCommon.checked = settings.skipCommonFonts;
  const sync = () => {
    for (const el of dlg.querySelectorAll("[data-sub] input")) el.disabled = !embed.checked;
    dlg.querySelector("[data-sub]").style.opacity = embed.checked ? "1" : ".5";
  };
  embed.addEventListener("change", sync);
  sync();
  (opts.parent ?? document.body).append(dlg);
  return new Promise((resolve) => {
    dlg.addEventListener("close", () => {
      const ok = dlg.returnValue === "ok";
      dlg.remove();
      resolve(ok ? {
        embed: embed.checked,
        subset: subset.checked,
        skipCommonFonts: skipCommon ? skipCommon.checked : settings.skipCommonFonts
      } : null);
    }, { once: true });
    dlg.showModal();
  });
}
function describeFontEmbedding(detail, lang) {
  const L = pickLabels(lang, LABELS);
  const parts = [];
  if (detail.embedded.length) parts.push(`${L.embedded}: ${join(detail.embedded, L)}`);
  const by = /* @__PURE__ */ new Map();
  for (const s of detail.skipped) {
    if (s.reason === "already-embedded") continue;
    const r = L.reasons[s.reason];
    by.set(r, [...by.get(r) ?? [], s.family]);
  }
  if (by.size) parts.push(`${L.notEmbedded}: ${[...by].map(([r, fs]) => `${join(fs, L)} (${r})`).join("; ")}`);
  return parts.join(" \xB7 ");
}

// src/chrome-host.ts
function hostOf(el) {
  return el.host ?? null;
}
var fontHosts = /* @__PURE__ */ new WeakMap();
function bindHostFonts(host) {
  if (!host?.listFonts || !host.resolveFonts) return;
  const r = FontResolver.shared();
  if (r.hasHost) return;
  let p = fontHosts.get(host);
  if (!p) {
    p = { list: host.listFonts.bind(host), resolve: host.resolveFonts.bind(host) };
    fontHosts.set(host, p);
  }
  r.configure({ host: p });
}

// src/chrome-recents.ts
var DB = "universal-write";
var STORE = "recents";
var MAX = 8;
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(STORE, { keyPath: "name" });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function tx(mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      d.close();
      resolve(req.result);
    };
    t.onerror = () => {
      d.close();
      reject(t.error);
    };
  }));
}
var recentsSupported = () => typeof indexedDB !== "undefined" && typeof window !== "undefined" && "showOpenFilePicker" in window;
async function listRecents() {
  if (!recentsSupported()) return [];
  try {
    const all = await tx("readonly", (s) => s.getAll());
    return all.sort((a, b) => b.time - a.time).slice(0, MAX);
  } catch {
    return [];
  }
}
async function rememberRecent(handle) {
  if (!recentsSupported()) return [];
  try {
    await tx("readwrite", (s) => s.put({ name: handle.name, handle, time: Date.now() }));
    const all = await listRecents();
    const keep = new Set(all.map((r) => r.name));
    const every = await tx("readonly", (s) => s.getAll());
    for (const r of every) if (!keep.has(r.name)) await tx("readwrite", (s) => s.delete(r.name));
    return all;
  } catch {
    return [];
  }
}
async function forgetRecent(name) {
  try {
    await tx("readwrite", (s) => s.delete(name));
  } catch {
  }
}
async function ensureReadable(h) {
  const p = h;
  if (!p.queryPermission) return true;
  if (await p.queryPermission({ mode: "read" }) === "granted") return true;
  return await p.requestPermission?.({ mode: "read" }) === "granted";
}

// src/chrome-theme.ts
var ACCENTS = [
  { id: "blue", seed: "#1A73E8", label: { en: "Blue", pt: "Azul", es: "Azul" } },
  { id: "teal", seed: "#1F7A75", label: { en: "Teal", pt: "Verde-azulado", es: "Verde azulado" } },
  { id: "green", seed: "#3F8E3F", label: { en: "Green", pt: "Verde", es: "Verde" } },
  { id: "amber", seed: "#A6791F", label: { en: "Amber", pt: "\xC2mbar", es: "\xC1mbar" } },
  { id: "red", seed: "#C0392B", label: { en: "Red", pt: "Vermelho", es: "Rojo" } },
  { id: "purple", seed: "#6750A4", label: { en: "Purple", pt: "Roxo", es: "Morado" } },
  { id: "neutral", seed: "#5F6368", label: { en: "Neutral", pt: "Neutro", es: "Neutro" } }
];
var cache = /* @__PURE__ */ new Map();
function themeCss(seed) {
  let css = cache.get(seed);
  if (!css) {
    css = ThemeBuilder.create(seed).build().replace(/:root\b/g, ":host");
    cache.set(seed, css);
  }
  return css;
}
var isColorMode = (v) => v === "auto" || v === "light" || v === "dark" || v === "black";
function pageDefinesTokens(host) {
  const parent = host.parentElement ?? host.getRootNode().host ?? null;
  if (!parent || typeof getComputedStyle !== "function") return false;
  return getComputedStyle(parent).getPropertyValue("--u-color-surface").trim() !== "";
}
function applyTheme(host, root, accent, mode, explicitAccent = false) {
  let s = root.querySelector("style[data-uw-theme]");
  const palette = mode !== null || explicitAccent || !pageDefinesTokens(host);
  if (!palette) {
    if (!s) return;
    s.remove();
    if (s.dataset["black"]) host.setDarkPage(false);
    return;
  }
  const seed = (ACCENTS.find((a) => a.id === accent) ?? ACCENTS[0]).seed;
  if (!s) {
    s = document.createElement("style");
    s.dataset["uwTheme"] = "";
    root.prepend(s);
  }
  const css = themeCss(seed);
  if (s.textContent !== css) s.textContent = css;
  const black = mode === "black";
  if (black !== !!s.dataset["black"]) host.setDarkPage(black);
  if (black) s.dataset["black"] = "1";
  else delete s.dataset["black"];
}

// src/chrome-store.ts
var ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
    }
  }
};
var originStore = ls;
function instanceStore(el) {
  const key = () => el.getAttribute("storage-key") || el.id || null;
  return {
    get: (name) => {
      const k = key();
      return k ? ls.get(`uw:${k}:${name}`) : null;
    },
    set: (name, v) => {
      const k = key();
      if (k) ls.set(`uw:${k}:${name}`, v);
    }
  };
}

// src/chrome-app.ts
var MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text"
};
var picker = () => typeof window !== "undefined" ? window : {};
function download(data, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4e3);
}
var WriteApp = class _WriteApp {
  constructor(ed) {
    this.ed = ed;
    this.prefs = instanceStore(ed);
    const m = this.prefs.get("mode");
    this.chosenMode = isColorMode(m) ? m : null;
    this.chosenAccent = this.prefs.get("accent");
    this.commentsVisible = this.prefs.get("comments") !== "0";
    if (this.prefs.get("tableGridlines") === "1") ed.showTableGridlines?.(true);
  }
  ed;
  ui = null;
  title = "";
  format = "docx";
  dirty = false;
  comparing = false;
  recents = [];
  /** modo de cor ESCOLHIDO no menu (null = não escolhido; vale o atributo `theme`) */
  chosenMode;
  chosenAccent;
  commentsVisible;
  prefs;
  activeCommentIds = [];
  lastColor = "C00000";
  lastHighlight = "yellow";
  lastShading = "FFFF00";
  /** último sombreamento de célula (cor do tema ou hex) e a cor do chip */
  lastTableShading = { themeColor: "accent1", tint: "33" };
  lastTableShadingCss = "#C1E4F5";
  lastTableBorder = "all";
  /** último item do botão Bordas da Página Inicial (Borda Inferior de início, como o Word) */
  lastHomeBorder = "bottom";
  fileHandle = null;
  /** onde o host guarda o documento aberto/salvo por ele (Electron: caminho) */
  hostPath = null;
  changeSeq = 0;
  lastAutosave = Date.now();
  trustKey = null;
  trusted = new Set(JSON.parse(originStore.get("uw-trusted") ?? "[]"));
  wasProtected = false;
  enabledByUser = false;
  fontNote = "";
  boundHost = void 0;
  detachFn = null;
  /** o hospedeiro tratou um uw-save-request: ele é dono do salvar (sem autosave nem aviso ao sair) */
  hostOwnsSave = false;
  /** Modo escolhido: o atributo `theme` manda; senão a escolha no menu; senão nenhum
   *  (null: "Seguir a página" — color-scheme e, se a página os define, os tokens dela). */
  get mode() {
    const a = this.ed.getAttribute("theme");
    return isColorMode(a) ? a : this.chosenMode;
  }
  get accent() {
    return this.ed.getAttribute("accent") || this.chosenAccent || "blue";
  }
  /** destaque pedido (atributo `accent` ou menu): usa a paleta do componente mesmo com a da página */
  get explicitAccent() {
    return this.ed.hasAttribute("accent") || !!this.chosenAccent;
  }
  /**
   * Liga os ouvintes de aplicativo (barra montada e elemento no documento).
   * detach() tira TODOS — intervalo, beforeunload e eventos — para o elemento
   * (e este objeto, no WeakMap) poder ser coletado ao sair da página.
   */
  attach() {
    if (this.detachFn) return;
    const ed = this.ed;
    const ac = new AbortController();
    const signal = ac.signal;
    let autosaveTimer = 0;
    ed.addEventListener("uw-change", () => {
      this.changeSeq++;
      this.setDirty(true);
      window.clearTimeout(autosaveTimer);
      autosaveTimer = window.setTimeout(() => this.checkAutosave(), 800);
    }, { signal });
    const interval = window.setInterval(() => this.checkAutosave(), 15e3);
    window.addEventListener("beforeunload", (e) => {
      if (this.wantsUnloadPrompt()) e.preventDefault();
    }, { signal });
    ed.addEventListener("uw-font-embedding", ((e) => {
      this.fontNote = describeFontEmbedding(e.detail, ed);
    }), { signal });
    ed.addEventListener("uw-protected", ((e) => {
      this.ui?.protectedChanged(e.detail.active);
      if (this.enabledByUser && e.detail.hasFields) void this.askUpdateFields();
      if (!e.detail.active) {
        this.rememberTrust(this.trustKey);
        if (this.wasProtected && this.fileHandle) {
          void this.save(false).then((ok) => {
            if (ok) this.ui?.flash(this.ui.L.editingEnabledSaved);
          });
        }
      }
      this.wasProtected = e.detail.active;
    }), { signal });
    ed.addEventListener("uw-blocked", () => {
      this.ui?.pulseEnable();
      this.ui?.flash(this.ui.L.blocked);
    }, { signal });
    void listRecents().then((r) => {
      if (!signal.aborted) {
        this.recents = r;
        this.ui?.sync();
      }
    });
    this.detachFn = () => {
      ac.abort();
      window.clearInterval(interval);
      window.clearTimeout(autosaveTimer);
    };
  }
  detach() {
    this.detachFn?.();
    this.detachFn = null;
    this.ui = null;
  }
  get attached() {
    return this.detachFn !== null;
  }
  /** Aviso do navegador ao sair com alterações: só quando ninguém mais cuida disso. */
  wantsUnloadPrompt() {
    return this.dirty && !!this.ui && !this.ed.hasAttribute("nounloadprompt") && !hostOf(this.ed)?.setDirty && !this.hostOwnsSave;
  }
  /**
   * Pergunta ao hospedeiro se ELE trata a ação (evento cancelável
   * `uw-save-request` / `uw-open-request`). Tratou → a barra não faz nada.
   */
  requestFromHost(kind, detail = {}) {
    const ev = new CustomEvent(`uw-${kind}-request`, { detail, cancelable: true, bubbles: true, composed: true });
    this.ed.dispatchEvent(ev);
    if (ev.defaultPrevented && kind === "save") this.hostOwnsSave = true;
    return ev.defaultPrevented;
  }
  /** Liga o host (pode ser atribuído depois de a barra montar). */
  bindHost() {
    const host = hostOf(this.ed);
    if (host === this.boundHost) return;
    this.boundHost = host;
    const ref = new WeakRef(this);
    host?.onSaveBeforeClose?.(() => {
      const app = ref.deref();
      void app?.save(false).then((ok) => {
        if (ok && !app.dirty) hostOf(app.ed)?.closeWindow?.();
      });
    });
    this.syncDirty();
  }
  get docName() {
    return this.title || this.ui?.L.untitled || "Document";
  }
  setTitle(name) {
    this.title = name.replace(/\.(docx|odt|doc)$/i, "");
    hostOf(this.ed)?.setTitle?.(this.title);
    this.syncDirty();
    this.ui?.sync();
  }
  syncDirty() {
    hostOf(this.ed)?.setDirty?.(this.dirty, this.docName);
  }
  setDirty(v) {
    if (!v) this.ed.setDirty?.(false);
    if (v === this.dirty) return;
    this.dirty = v;
    this.syncDirty();
  }
  // ───── Documentos Confiáveis ─────
  rememberTrust(key) {
    if (!key) return;
    this.trusted.add(key);
    originStore.set("uw-trusted", JSON.stringify([...this.trusted]));
  }
  static keyOf(f) {
    return `${f.name}|${f.size}|${f.lastModified}`;
  }
  // ───── abrir ─────
  newDocument() {
    this.fileHandle = null;
    this.hostPath = null;
    this.ed.newDocument();
    this.format = "docx";
    this.setDirty(false);
    this.setTitle(this.ui?.L.untitled ?? "");
    this.ed.focusEditor();
  }
  /**
   * Carrega bytes. Critério do Word para o Modo Protegido: o Mark-of-the-Web
   * manda (host); no navegador, só os Documentos Confiáveis abrem editáveis.
   */
  openBytes(bytes, name, handle, sec = {}) {
    const key = sec.trustKey ?? null;
    const isTrusted = key !== null && this.trusted.has(key);
    const prot = sec.motw !== void 0 ? sec.motw && !isTrusted : !isTrusted;
    const odt = /\.odt$/i.test(name) || (() => {
      try {
        return kitOf(this.ed).isOdt(bytes);
      } catch {
        return false;
      }
    })();
    try {
      if (odt) this.ed.loadOdt(bytes, { protected: prot });
      else this.ed.load(bytes, "auto", { protected: prot });
    } catch {
      this.ui?.flash(`\u26A0 ${this.ui.L.invalidDoc(name)}`);
      return false;
    }
    this.format = odt ? "odt" : "docx";
    this.trustKey = key;
    this.fileHandle = handle;
    this.hostPath = sec.path ?? null;
    this.changeSeq++;
    this.setDirty(false);
    this.setTitle(name);
    if (handle) void rememberRecent(handle).then((r) => {
      this.recents = r;
      this.ui?.sync();
    });
    this.ed.focusEditor();
    return true;
  }
  async openFile(file, handle = null) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return this.openBytes(bytes, file.name, handle, { trustKey: _WriteApp.keyOf(file) });
  }
  async open() {
    if (this.requestFromHost("open")) return;
    const host = hostOf(this.ed);
    if (host?.openFile) {
      let r = null;
      try {
        r = await host.openFile();
      } catch {
        this.ui?.flash(`\u26A0 ${this.ui.L.readFailed}`);
        return;
      }
      if (r) {
        const bytes = r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes);
        this.openBytes(bytes, r.name, null, { motw: r.motw, trustKey: `${r.name}|${bytes.byteLength}`, ...r.path ? { path: r.path } : {} });
      }
      return;
    }
    const p = picker();
    if (p.showOpenFilePicker) {
      try {
        const [h] = await p.showOpenFilePicker({
          types: [{ description: "Documents", accept: { [MIME.docx]: [".docx"], [MIME.odt]: [".odt"], "application/msword": [".doc"] } }]
        });
        await this.openFile(await h.getFile(), h);
      } catch {
      }
      return;
    }
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".docx,.odt,.doc" });
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      if (f) void this.openFile(f);
    });
    input.click();
  }
  async openRecent(r) {
    try {
      if (!await ensureReadable(r.handle)) return;
      await this.openFile(await r.handle.getFile(), r.handle);
    } catch {
      await forgetRecent(r.name);
      this.recents = await listRecents();
      this.ui?.flash(`\u26A0 ${this.ui.L.readFailed}`);
      this.ui?.sync();
    }
  }
  get canRecents() {
    return recentsSupported();
  }
  // ───── salvar ─────
  async bytesFor(fmt) {
    return fmt === "odt" ? this.ed.exportOdt() : this.ed.saveDocxWithFonts();
  }
  takeFontNote() {
    const n = this.fontNote ? ` \xB7 ${this.fontNote}` : "";
    this.fontNote = "";
    return n;
  }
  /** Salva; true = gravado (cancelado/falhou: false, segue pendente). */
  async save(saveAs) {
    if (this.requestFromHost("save", { saveAs, format: this.format })) return true;
    const L = this.ui?.L;
    let fmt = this.format;
    const host = hostOf(this.ed);
    const seq = this.changeSeq;
    if (host?.saveFile) {
      try {
        const saved = await host.saveFile(await this.bytesFor(fmt), {
          name: `${this.docName}.${fmt}`,
          format: fmt,
          saveAs,
          ...!saveAs && this.hostPath ? { path: this.hostPath } : {}
        });
        if (!saved) return false;
        const name = typeof saved === "string" ? saved : saved.name;
        if (typeof saved !== "string" && saved.path) this.hostPath = saved.path;
        if (/\.odt$/i.test(name) !== (fmt === "odt")) fmt = /\.odt$/i.test(name) ? "odt" : "docx";
        this.format = fmt;
        this.setTitle(name);
        this.setDirty(this.changeSeq !== seq);
        this.lastAutosave = Date.now();
        if (L) this.ui?.flash(L.saved(fmt) + this.takeFontNote());
        return true;
      } catch {
        return false;
      }
    }
    const p = picker();
    if (p.showSaveFilePicker) {
      try {
        if (!this.fileHandle || saveAs) {
          const types = [
            { description: "DOCX document", accept: { [MIME.docx]: [".docx"] } },
            { description: "OpenDocument Text", accept: { [MIME.odt]: [".odt"] } }
          ];
          if (fmt === "odt") types.reverse();
          this.fileHandle = await p.showSaveFilePicker({ suggestedName: `${this.docName}.${fmt}`, types });
          fmt = /\.odt$/i.test(this.fileHandle.name) ? "odt" : "docx";
          this.format = fmt;
          this.setTitle(this.fileHandle.name);
        }
        const bytes = await this.bytesFor(fmt);
        const w = await this.fileHandle.createWritable();
        await w.write(new Blob([bytes]));
        await w.close();
        void rememberRecent(this.fileHandle).then((r) => {
          this.recents = r;
          this.ui?.sync();
        });
        try {
          this.trustKey = _WriteApp.keyOf(await this.fileHandle.getFile());
          this.rememberTrust(this.trustKey);
        } catch {
        }
        this.setDirty(this.changeSeq !== seq);
        this.lastAutosave = Date.now();
        if (L) this.ui?.flash(L.saved(fmt) + this.takeFontNote());
        return true;
      } catch {
        return false;
      }
    }
    download(await this.bytesFor(fmt), `${this.docName}.${fmt}`, MIME[fmt]);
    this.setDirty(false);
    const note = this.takeFontNote();
    if (note) this.ui?.flash(note.slice(3));
    return true;
  }
  get autosaveMinutes() {
    return parseFloat(this.prefs.get("autosave") ?? this.autosaveSession ?? "10");
  }
  set autosaveMinutes(n) {
    this.autosaveSession = String(n);
    this.prefs.set("autosave", String(n));
    const L = this.ui?.L;
    if (L) this.ui?.flash(n <= 0 ? L.autosaveOff : L.autosaveEvery(String(n)));
  }
  /** Salvamento automático (AutoRecuperação do Word: 10 min por padrão). */
  autosaveSession = null;
  get autosaveEnabled() {
    return !this.ed.hasAttribute("noautosave") && !this.hostOwnsSave;
  }
  checkAutosave() {
    if (!this.autosaveEnabled) return;
    const min = this.autosaveMinutes;
    if (min <= 0 || !this.dirty || !this.ui) return;
    if (Date.now() - this.lastAutosave < min * 6e4) return;
    if (!this.fileHandle && !hostOf(this.ed)?.saveFile) {
      this.ui.flash(this.ui.L.autosavePending);
      this.lastAutosave = Date.now();
      return;
    }
    if (!this.fileHandle) return;
    void this.save(false).then((ok) => {
      this.lastAutosave = Date.now();
      if (ok) this.ui?.flash(this.ui.L.autosaved);
    });
  }
  // ───── exportar ─────
  async export(kind, slim = false) {
    const n = this.docName, suf = slim ? "-slim" : "";
    const host = hostOf(this.ed);
    if (host?.exportFile) {
      const data = async () => {
        switch (kind) {
          case "pdf":
            return this.ed.exportPdf();
          case "html":
            return this.ed.exportHtml(n, slim ? { images: "omit" } : {});
          case "md":
            return this.ed.exportMarkdown(n, slim ? { images: "omit" } : {});
          case "odt":
            return this.ed.exportOdt();
          case "xps":
            return this.ed.exportXps();
        }
      };
      try {
        if (!await host.exportFile(kind, `${n}${suf}.${kind}`, data)) return;
      } catch {
        this.ui?.flash(`\u26A0 ${this.ui.L.readFailed}`);
        return;
      }
      this.ui?.flash(this.ui.L.exported(kind.toUpperCase()));
      return;
    }
    switch (kind) {
      case "pdf":
        download(await this.ed.exportPdf(), `${n}.pdf`, "application/pdf");
        break;
      case "html":
        download(await this.ed.exportHtml(n, slim ? { images: "omit" } : {}), `${n}${suf}.html`, "text/html;charset=utf-8");
        break;
      case "md":
        download(await this.ed.exportMarkdown(n, slim ? { images: "omit" } : {}), `${n}${suf}.md`, "text/markdown;charset=utf-8");
        break;
      case "odt":
        download(this.ed.exportOdt(), `${n}.odt`, MIME.odt);
        break;
      case "xps":
        download(this.ed.exportXps(), `${n}.xps`, "application/vnd.ms-xpsdocument");
        break;
    }
    this.ui?.flash(this.ui.L.exported(kind.toUpperCase()));
  }
  async fontEmbedding() {
    const s = await openFontEmbeddingDialog({ app: "write", settings: this.ed.getFontEmbedding(), lang: this.ed, parent: this.ui?.layer });
    if (s) this.ed.setFontEmbedding(s);
  }
  // ───── Modo Protegido ─────
  enableEditing() {
    this.enabledByUser = true;
    try {
      this.ed.enableEditing();
    } finally {
      this.enabledByUser = false;
    }
    if (this.ui) this.ui.flash(this.ui.L.editingEnabled);
  }
  /** No Word o aviso de campos sai ao HABILITAR EDIÇÃO num documento com campos. */
  async askUpdateFields() {
    const ui = this.ui;
    if (!ui) return;
    const L = ui.L;
    const r = await openDialog({
      title: L.fieldsTitle,
      icon: "gpp_maybe",
      body: L.fieldsText,
      layer: ui.layer,
      lang: this.lang,
      actions: [{ id: "no", label: L.notNow }, { id: "update", label: L.updateFields, primary: true }]
    }).result;
    if (r === "update") ui.flash(this.ed.updateToc() ? L.fieldsUpdated : L.noFields);
    this.ed.focusEditor();
  }
  get lang() {
    return uiLang(this.ed);
  }
  // ───── comparar ─────
  async pickForCompare() {
    const L = this.ui?.L;
    const host = hostOf(this.ed);
    if (host?.openFileForCompare || host?.openFile) {
      try {
        const r = host.openFileForCompare ? await host.openFileForCompare(L?.compareWith ?? "Compare with\u2026") : await host.openFile();
        return r ? { name: r.name, bytes: r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes) } : null;
      } catch {
        if (L) this.ui?.flash(`\u26A0 ${L.readFailed}`);
        return null;
      }
    }
    const p = picker();
    if (p.showOpenFilePicker) {
      try {
        const [h] = await p.showOpenFilePicker({ types: [{ description: "DOCX document", accept: { [MIME.docx]: [".docx"] } }] });
        const f = await h.getFile();
        return { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
      } catch {
        return null;
      }
    }
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), { type: "file", accept: ".docx" });
      input.addEventListener("change", async () => {
        const f = input.files?.[0];
        resolve(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
      });
      input.addEventListener("cancel", () => resolve(null));
      input.click();
    });
  }
  toast(msg) {
    if (this.ui) showToast(this.ui.layer, msg);
  }
};
var apps = /* @__PURE__ */ new WeakMap();
function appFor(ed) {
  let a = apps.get(ed);
  if (!a) {
    a = new WriteApp(ed);
    apps.set(ed, a);
  }
  return a;
}

export {
  hostOf,
  bindHostFonts,
  ACCENTS,
  applyTheme,
  originStore,
  download,
  WriteApp,
  appFor
};
