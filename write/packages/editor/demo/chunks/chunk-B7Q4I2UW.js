import {
  isCompoundBytes
} from "./chunk-AP2ZTVJT.js";
import {
  FontResolver
} from "./chunk-YYO3O35S.js";
import {
  showToast
} from "./chunk-AJWW33KP.js";

// ../../../sheet/packages/sheet/src/chrome-host.ts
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

// ../../../sheet/packages/sheet/src/chrome-app.ts
var XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
var MIME = {
  pdf: "application/pdf",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv;charset=utf-8",
  tsv: "text/tab-separated-values;charset=utf-8",
  html: "text/html;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  xml: "application/xml"
};
var picker = () => typeof window !== "undefined" ? window : {};
function download(data, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4e3);
}
function looksLikeWorkbook(name, bytes) {
  return /\.(xlsx|xlsm|xls)$/i.test(name) || bytes[0] === 80 && bytes[1] === 75 || isCompoundBytes(bytes);
}
var VARIANTS = [["regular", false, false], ["bold", true, false], ["italic", false, true], ["boldItalic", true, true]];
async function pdfFonts(family, fallback = false) {
  const r = FontResolver.shared();
  const out = [];
  if (!fallback) {
    const [rf] = await r.resolveWithFile([family]);
    if (rf) for (const [v, bold, italic] of VARIANTS) {
      const bytes = await r.loadFace(rf, v).catch(() => void 0);
      if (bytes) out.push({ bytes, ...bold ? { bold } : {}, ...italic ? { italic } : {} });
    }
  }
  if (!out.length) {
    const faces = await r.bundledFaces("Liberation Sans", VARIANTS.map((v) => v[0]));
    for (const [v, bold, italic] of VARIANTS) {
      const bytes = faces[v];
      if (bytes) out.push({ bytes, ...bold ? { bold } : {}, ...italic ? { italic } : {} });
    }
  }
  return out;
}
function instanceStore(el) {
  const session = /* @__PURE__ */ new Map();
  const key = () => el.getAttribute("storage-key") || el.id || null;
  return {
    get: (name) => {
      const k = key();
      if (!k) return session.get(name) ?? null;
      try {
        return localStorage.getItem(`us:${k}:${name}`);
      } catch {
        return session.get(name) ?? null;
      }
    },
    set: (name, v) => {
      session.set(name, v);
      const k = key();
      if (k) try {
        localStorage.setItem(`us:${k}:${name}`, v);
      } catch {
      }
    }
  };
}
var SheetApp = class {
  constructor(el) {
    this.el = el;
    this.prefs = instanceStore(el);
    this.chosenAccent = this.prefs.get("accent");
  }
  el;
  ui = null;
  title = "";
  prefs;
  /** destaque escolhido no menu (null = não escolhido; vale o atributo `accent`) */
  chosenAccent;
  /** últimas cores escolhidas: os botões divididos de cor aplicam a última, como o Excel */
  lastFontColor = "#C00000";
  lastFill = "#FFFF00";
  fileHandle = null;
  /** onde o host guarda a pasta aberta/salva por ele (Electron: caminho) */
  hostPath = null;
  boundHost = void 0;
  detachFn = null;
  /** o hospedeiro tratou um us-save-request: ele é dono do salvar (sem aviso ao sair) */
  hostOwnsSave = false;
  /** abrindo pela barra (o us-load é desta abertura) */
  opening = false;
  get accent() {
    return this.el.getAttribute("accent") || this.chosenAccent || "green";
  }
  /** destaque pedido (atributo `accent` ou menu): usa a paleta do componente mesmo com a da página */
  get explicitAccent() {
    return this.el.hasAttribute("accent") || !!this.chosenAccent;
  }
  /** Liga os ouvintes de aplicativo (barra montada); detach() tira todos. */
  attach() {
    if (this.detachFn) return;
    const ac = new AbortController();
    this.el.addEventListener("us-change", () => this.syncDirty(), { signal: ac.signal });
    this.el.addEventListener("us-load", ((e) => {
      if (this.opening || e.detail.reload) return;
      this.fileHandle = null;
      this.hostPath = null;
      this.setTitle(this.el.fileName ?? this.ui?.L.untitled ?? "");
    }), { signal: ac.signal });
    window.addEventListener("beforeunload", (e) => {
      if (this.wantsUnloadPrompt()) e.preventDefault();
    }, { signal: ac.signal });
    this.detachFn = () => ac.abort();
  }
  detach() {
    this.detachFn?.();
    this.detachFn = null;
    this.ui = null;
  }
  wantsUnloadPrompt() {
    return this.el.isDirty() && !!this.ui && !this.el.hasAttribute("nounloadprompt") && !hostOf(this.el)?.setDirty && !this.hostOwnsSave;
  }
  /**
   * Pergunta ao hospedeiro se ELE trata a ação (evento cancelável
   * `us-save-request` / `us-open-request`). Tratou → a barra não faz nada.
   */
  requestFromHost(kind, detail = {}) {
    const ev = new CustomEvent(`us-${kind}-request`, { detail, cancelable: true, bubbles: true, composed: true });
    this.el.dispatchEvent(ev);
    if (ev.defaultPrevented && kind === "save") this.hostOwnsSave = true;
    return ev.defaultPrevented;
  }
  /** Liga o host (pode ser atribuído depois de a barra montar). */
  bindHost() {
    const host = hostOf(this.el);
    if (host === this.boundHost) return;
    this.boundHost = host;
    const ref = new WeakRef(this);
    host?.onSaveBeforeClose?.(() => {
      const app = ref.deref();
      void app?.save(false).then((ok) => {
        if (ok && !app.el.isDirty()) hostOf(app.el)?.closeWindow?.();
      });
    });
    this.syncDirty();
  }
  get docName() {
    return this.title || this.ui?.L.untitled || "Book1";
  }
  setTitle(name) {
    this.title = name.replace(/\.(xlsx|xlsm|xls)$/i, "");
    this.el.fileName = `${this.title}.xlsx`;
    hostOf(this.el)?.setTitle?.(this.title);
    this.syncDirty();
    this.ui?.sync();
  }
  syncDirty() {
    hostOf(this.el)?.setDirty?.(this.el.isDirty(), this.docName);
  }
  // ───── abrir ─────
  newWorkbook() {
    this.fileHandle = null;
    this.hostPath = null;
    this.opening = true;
    try {
      this.el.fileName = void 0;
      this.el.newWorkbook().catch(() => {
      });
    } finally {
      this.opening = false;
    }
    this.setTitle(this.ui?.L.untitled ?? "");
    this.el.focus();
  }
  /** Carrega bytes (.xlsx/.xlsm/.xls) no motor; resolve false quando não abrem como planilha (o aviso na barra). */
  async openBytes(bytes, name, handle = null, opts = {}) {
    this.opening = true;
    let opened;
    try {
      this.el.fileName = name.replace(/\.xls$/i, ".xlsx");
      opened = this.el.loadXlsx(bytes);
    } finally {
      this.opening = false;
    }
    this.fileHandle = handle;
    this.hostPath = /\.xls$/i.test(name) ? null : opts.path ?? null;
    this.setTitle(name);
    this.el.focus();
    try {
      await opened;
    } catch {
      this.ui?.flash(this.ui.L.invalidFile(name));
      return false;
    }
    return true;
  }
  async openFile(file, handle = null) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeWorkbook(file.name, bytes)) {
      this.ui?.flash(this.ui.L.notWorkbook(file.name));
      return false;
    }
    return this.openBytes(bytes, file.name, /\.xls$/i.test(file.name) ? null : handle);
  }
  async open() {
    if (this.requestFromHost("open")) return;
    const host = hostOf(this.el);
    if (host?.openFile) {
      let r = null;
      try {
        r = await host.openFile();
      } catch {
        this.ui?.flash(`\u26A0 ${this.ui.L.readFailed}`);
        return;
      }
      if (r) await this.openBytes(r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes), r.name, null, r.path ? { path: r.path } : {});
      return;
    }
    const p = picker();
    if (p.showOpenFilePicker) {
      try {
        const [h] = await p.showOpenFilePicker({
          types: [{ description: "Spreadsheets", accept: { [XLSX_MIME]: [".xlsx"], "application/vnd.ms-excel.sheet.macroEnabled.12": [".xlsm"], "application/vnd.ms-excel": [".xls"] } }]
        });
        await this.openFile(await h.getFile(), h);
      } catch {
      }
      return;
    }
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".xlsx,.xlsm,.xls" });
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      if (f) void this.openFile(f);
    });
    input.click();
  }
  // ───── salvar ─────
  /** Salva o .xlsx; true = gravado (cancelado/falhou: false, segue pendente). */
  async save(saveAs) {
    if (this.requestFromHost("save", { saveAs, format: "xlsx" })) return true;
    const L = this.ui?.L;
    let bytes;
    try {
      bytes = this.el.saveXlsx();
    } catch (e) {
      this.ui?.flash(L?.failed(String(e)) ?? "");
      return false;
    }
    const host = hostOf(this.el);
    if (host?.saveFile) {
      try {
        const saved = await host.saveFile(bytes, {
          name: `${this.docName}.xlsx`,
          format: "xlsx",
          saveAs,
          ...!saveAs && this.hostPath ? { path: this.hostPath } : {}
        });
        if (!saved) return false;
        const name = typeof saved === "string" ? saved : saved.name;
        if (typeof saved !== "string" && saved.path) this.hostPath = saved.path;
        this.setTitle(name.replace(/^.*[\\/]/, ""));
        this.el.setDirty(false);
        this.syncDirty();
        if (L) this.ui?.flash(L.saved);
        return true;
      } catch {
        return false;
      }
    }
    const p = picker();
    if (p.showSaveFilePicker) {
      try {
        if (!this.fileHandle || saveAs) {
          this.fileHandle = await p.showSaveFilePicker({
            suggestedName: `${this.docName}.xlsx`,
            types: [{ description: "Excel Workbook", accept: { [XLSX_MIME]: [".xlsx"] } }]
          });
          this.setTitle(this.fileHandle.name);
        }
        const w = await this.fileHandle.createWritable();
        await w.write(new Blob([bytes]));
        await w.close();
        this.el.setDirty(false);
        this.syncDirty();
        if (L) this.ui?.flash(L.saved);
        return true;
      } catch {
        return false;
      }
    }
    download(bytes, `${this.docName}.xlsx`, XLSX_MIME);
    this.el.setDirty(false);
    this.syncDirty();
    if (L) this.ui?.flash(L.downloaded("xlsx"));
    return true;
  }
  // ───── exportar e imprimir ─────
  /**
   * Bytes/texto de um formato de exportação (da pasta como está agora): o módulo de exportação do motor (`exportAs`), com as
   * fontes do PDF (a Normal da pasta com o arquivo; a Liberation Sans de recuo) e o nome/pasta do arquivo para `&F`/`&Z`.
   */
  async exportData(kind) {
    const xlsx = this.el.saveXlsx();
    const family = this.el.defaultFontName;
    const folder = this.hostPath?.replace(/[^\\/]*$/, "");
    return this.el.exportAs(kind, xlsx, {
      fonts: (fallback) => pdfFonts(family, fallback),
      ...kind === "html" ? { fullDocument: true } : {},
      fileName: `${this.docName}.xlsx`,
      ...folder ? { filePath: folder } : {}
    });
  }
  /** PDF da pasta (todas as abas visíveis) com a fonte Normal; sem TrueType dela, a Liberation Sans. */
  async pdf() {
    return await this.exportData("pdf");
  }
  async export(kind) {
    const L = this.ui?.L;
    const ext = kind;
    const name = `${this.docName}.${ext}`;
    const host = hostOf(this.el);
    if (L) this.ui?.flash(L.generating(kind.toUpperCase()));
    try {
      if (host?.exportFile) {
        if (!await host.exportFile(kind, name, () => this.exportData(kind))) return;
        if (L) this.ui?.flash(L.exported(kind.toUpperCase()));
        return;
      }
      const data = await this.exportData(kind);
      download(data, name, MIME[kind]);
      if (L) this.ui?.flash(L.downloaded(ext));
    } catch (e) {
      if (L) this.ui?.flash(L.failed(e instanceof Error ? e.message : String(e)));
    }
  }
  /** Imprimir: o PDF da pasta pelo host (diálogo do sistema) ou numa janela do navegador. */
  async print() {
    const L = this.ui?.L;
    if (L) this.ui?.flash(L.generating("PDF"));
    try {
      const pdf = await this.pdf();
      const host = hostOf(this.el);
      if (host?.print) {
        await host.print({ pdf, title: this.docName });
        return;
      }
      const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 6e4);
      if (L) this.ui?.flash("");
    } catch (e) {
      if (L) this.ui?.flash(L.failed(e instanceof Error ? e.message : String(e)));
    }
  }
  toast(msg) {
    if (this.ui) showToast(this.ui.layer, msg);
  }
};
var apps = /* @__PURE__ */ new WeakMap();
function appFor(el) {
  let a = apps.get(el);
  if (!a) {
    a = new SheetApp(el);
    apps.set(el, a);
  }
  return a;
}

export {
  hostOf,
  bindHostFonts,
  download,
  looksLikeWorkbook,
  SheetApp,
  appFor
};
