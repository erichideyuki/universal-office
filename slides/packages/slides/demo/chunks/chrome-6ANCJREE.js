import {
  CommandRegistry,
  OFFICE_COLORS,
  adoptBarStyles,
  barCss,
  barStyleSheet,
  closeDialogs,
  closeMenus,
  closePanes,
  closePopover,
  colorGrid,
  createBarButton,
  createBarIcon,
  createBarRow,
  createCompactBar,
  createRibbon,
  ensureBarStyles,
  extendCompact,
  extendRibbon,
  hasBarIcon,
  hideInCompact,
  hideInRibbon,
  isMenuOpen,
  openDialog,
  openMenu,
  openPane,
  pickLabels,
  promptDialog,
  renderItem,
  ripple,
  showToast,
  symbol,
  toggleMenu,
  uiDecimal,
  uiLocale
} from "./chunk-ES5UAS3F.js";
import {
  COMMON_FONTS,
  FontResolver
} from "./chunk-AKENYVP7.js";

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
var join = (xs, L2) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${L2.and} ${xs[xs.length - 1]}`;
function openFontEmbeddingDialog(opts) {
  const { app, settings } = opts;
  const L2 = pickLabels(opts.lang, LABELS);
  const dlg = document.createElement("dialog");
  dlg.className = "uo-font-embedding";
  dlg.style.cssText = "max-width:460px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:12px;padding:20px 22px;font:inherit;color:inherit;background:Canvas;";
  const common = join(COMMON_FONTS[app], L2);
  dlg.innerHTML = `
    <form method="dialog" style="display:flex;flex-direction:column;gap:12px;margin:0">
      <strong style="font-size:1.1em">${L2.title}</strong>
      <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="embed"> <span>${L2.embed}</span></label>
      <div data-sub style="display:flex;flex-direction:column;gap:10px;margin-left:26px">
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="subset">
          <span>${L2.subset} <small style="opacity:.7">${L2.subsetNote}</small></span></label>
        ${app === "write" ? `<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="skipCommon">
               <span>${L2.skipCommon} <small style="opacity:.7">(${common})</small></span></label>` : `<small style="opacity:.7">${L2.neverEmbedded(common)}</small>`}
      </div>
      <small style="opacity:.7">${L2.note}</small>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
        <button value="cancel" type="submit">${L2.cancel}</button>
        <button value="ok" type="submit">${L2.ok}</button>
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
  const L2 = pickLabels(lang, LABELS);
  const parts = [];
  if (detail.embedded.length) parts.push(`${L2.embedded}: ${join(detail.embedded, L2)}`);
  const by = /* @__PURE__ */ new Map();
  for (const s of detail.skipped) {
    if (s.reason === "already-embedded") continue;
    const r = L2.reasons[s.reason];
    by.set(r, [...by.get(r) ?? [], s.family]);
  }
  if (by.size) parts.push(`${L2.notEmbedded}: ${[...by].map(([r, fs]) => `${join(fs, L2)} (${r})`).join("; ")}`);
  return parts.join(" \xB7 ");
}

// src/chrome-labels.ts
var LABELS2 = {
  en: {
    untitled: "Untitled presentation",
    docTitle: "Rename",
    slideOf: (n, total) => `Slide ${n} of ${total}`,
    noSlides: "No slides",
    hidden: "Hidden",
    saved: (name) => `\u201C${name}\u201D saved`,
    downloaded: (name) => `\u201C${name}\u201D downloaded`,
    exported: (name) => `\u201C${name}\u201D exported`,
    notPresentation: (name) => `\u201C${name}\u201D is not a presentation (.pptx, .ppt)`,
    openFailed: (name, msg) => `\u201C${name}\u201D could not be opened: ${msg}`,
    saveFailed: (msg) => `Not saved: ${msg}`,
    exportFailed: (msg) => `Export failed: ${msg}`,
    dropHere: "Drop the presentation to open it",
    notesPlaceholder: "Click to add speaker notes",
    nothingToPresent: "There are no slides to present",
    replaced: (n) => n === 1 ? "1 replacement" : `${n} replacements`,
    notFound: "No matches",
    found: (i, n) => `${i} of ${n}`,
    printTitle: "Presentation",
    linkPrompt: "Address (URL)",
    linkTitle: "Link",
    noTextShape: "Select a shape with text",
    stillLoading: "The presentation is still loading",
    pdfFonts: "The PDF needs the open fonts (fonts attribute or FontResolver base URL).",
    unsaved: (name) => `\u201C${name}\u201D has unsaved changes`,
    seconds: "s"
  },
  pt: {
    untitled: "Apresenta\xE7\xE3o sem t\xEDtulo",
    docTitle: "Renomear",
    slideOf: (n, total) => `Slide ${n} de ${total}`,
    noSlides: "Nenhum slide",
    hidden: "Oculto",
    saved: (name) => `\u201C${name}\u201D salvo`,
    downloaded: (name) => `\u201C${name}\u201D baixado`,
    exported: (name) => `\u201C${name}\u201D exportado`,
    notPresentation: (name) => `\u201C${name}\u201D n\xE3o \xE9 uma apresenta\xE7\xE3o (.pptx, .ppt)`,
    openFailed: (name, msg) => `\u201C${name}\u201D n\xE3o abriu: ${msg}`,
    saveFailed: (msg) => `N\xE3o salvou: ${msg}`,
    exportFailed: (msg) => `N\xE3o exportou: ${msg}`,
    dropHere: "Solte a apresenta\xE7\xE3o para abrir",
    notesPlaceholder: "Clique para adicionar anota\xE7\xF5es",
    nothingToPresent: "N\xE3o h\xE1 slides para apresentar",
    replaced: (n) => n === 1 ? "1 substitui\xE7\xE3o" : `${n} substitui\xE7\xF5es`,
    notFound: "Nada encontrado",
    found: (i, n) => `${i} de ${n}`,
    printTitle: "Apresenta\xE7\xE3o",
    linkPrompt: "Endere\xE7o (URL)",
    linkTitle: "Link",
    noTextShape: "Selecione uma forma com texto",
    stillLoading: "A apresenta\xE7\xE3o ainda est\xE1 carregando",
    pdfFonts: "O PDF precisa das fontes abertas (atributo fonts ou a base do FontResolver).",
    unsaved: (name) => `\u201C${name}\u201D tem altera\xE7\xF5es n\xE3o salvas`,
    seconds: "s"
  },
  es: {
    untitled: "Presentaci\xF3n sin t\xEDtulo",
    docTitle: "Cambiar nombre",
    slideOf: (n, total) => `Diapositiva ${n} de ${total}`,
    noSlides: "No hay diapositivas",
    hidden: "Oculto",
    saved: (name) => `\u201C${name}\u201D guardado`,
    downloaded: (name) => `\u201C${name}\u201D descargado`,
    exported: (name) => `\u201C${name}\u201D exportado`,
    notPresentation: (name) => `\u201C${name}\u201D no es una presentaci\xF3n (.pptx, .ppt)`,
    openFailed: (name, msg) => `No se pudo abrir \u201C${name}\u201D: ${msg}`,
    saveFailed: (msg) => `No se pudo guardar: ${msg}`,
    exportFailed: (msg) => `No se pudo exportar: ${msg}`,
    dropHere: "Suelta la presentaci\xF3n para abrirla",
    notesPlaceholder: "Haz clic para agregar notas",
    nothingToPresent: "No hay diapositivas para presentar",
    replaced: (n) => n === 1 ? "1 reemplazo" : `${n} reemplazos`,
    notFound: "No hay coincidencias",
    found: (i, n) => `${i} de ${n}`,
    printTitle: "Presentaci\xF3n",
    linkPrompt: "Direcci\xF3n (URL)",
    linkTitle: "V\xEDnculo",
    noTextShape: "Selecciona una forma con texto",
    stillLoading: "La presentaci\xF3n todav\xEDa se est\xE1 cargando",
    pdfFonts: "El PDF necesita las fuentes abiertas (atributo fonts o la URL base del FontResolver).",
    unsaved: (name) => `\u201C${name}\u201D tiene cambios sin guardar`,
    seconds: "s"
  }
};

// src/chrome-app.ts
var PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
var EXPORT_MIME = { pdf: "application/pdf", html: "text/html", md: "text/markdown", png: "image/png" };
var picker = () => typeof window !== "undefined" ? window : {};
function download(data, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4e3);
}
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
function instanceStore(el) {
  const key = () => el.getAttribute("storage-key") || el.id || null;
  return {
    get: (name) => {
      const k = key();
      return k ? ls.get(`us:${k}:${name}`) : null;
    },
    set: (name, v) => {
      const k = key();
      if (k) ls.set(`us:${k}:${name}`, v);
    }
  };
}
function looksLikePresentation(bytes, name) {
  return /\.(pptx|pptm|ppsx|ppsm|potx|ppt|pps)$/i.test(name) || bytes[0] === 80 && bytes[1] === 75 || bytes[0] === 208 && bytes[1] === 207;
}
var SlidesApp = class {
  constructor(el) {
    this.el = el;
    this.prefs = instanceStore(el);
  }
  el;
  ui = null;
  prefs;
  fileHandle = null;
  fontNote = "";
  detachFn = null;
  boundHost = void 0;
  get L() {
    return pickLabels(this.el, LABELS2);
  }
  /** Nome exibido (o do documento ou "Apresentação sem título"). */
  get title() {
    return this.el.documentName || this.L.untitled;
  }
  /** Nome de arquivo sugerido (sem caracteres proibidos). */
  fileName(ext) {
    return `${this.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "presentation"}.${ext}`;
  }
  flash(msg) {
    if (this.ui) this.ui.flash(msg);
  }
  /** Ouvintes de aplicativo (dirty → host, aviso ao sair). detach() tira todos. */
  attach() {
    if (this.detachFn) return;
    const ac = new AbortController();
    const signal = ac.signal;
    this.el.addEventListener("us-dirty", () => this.pushDirty(), { signal });
    this.el.addEventListener("us-title-change", () => {
      this.el.appHost?.setTitle?.(this.title);
      this.pushDirty();
      this.ui?.sync();
    }, { signal });
    this.el.addEventListener("us-font-embedding", ((e) => {
      this.fontNote = describeFontEmbedding(e.detail, this.el);
    }), { signal });
    window.addEventListener("beforeunload", (e) => {
      this.flushPending();
      if (this.el.isDirty() && !this.el.appHost?.setDirty) e.preventDefault();
    }, { signal });
    this.detachFn = () => ac.abort();
  }
  detach() {
    this.detachFn?.();
    this.detachFn = null;
    this.boundHost = void 0;
  }
  /** Liga o host atual (uma vez por host): título, salvar ao fechar. */
  bindHost() {
    const host = this.el.appHost;
    if (host === this.boundHost) return;
    this.boundHost = host;
    host?.setTitle?.(this.title);
    host?.onSaveBeforeClose?.(() => {
      void this.save(false).then((ok) => {
        if (ok) host.closeWindow?.();
      });
    });
    this.pushDirty();
  }
  pushDirty() {
    this.el.appHost?.setDirty?.(this.el.isDirty(), this.title);
  }
  /**
   * Há texto digitado num painel e ainda não gravado: o host já trata a janela
   * como alterada (fechar pergunta antes); sem pendência volta ao estado real.
   */
  setPending(pending) {
    this.el.appHost?.setDirty?.(pending || this.el.isDirty(), this.title);
  }
  /** Antes de salvar, exportar ou imprimir: o texto digitado nos painéis entra no documento. */
  flushPending() {
    this.ui?.flush?.();
  }
  // ───── abrir ─────
  /** Abrir… (host, File System Access ou <input type=file>). */
  async open() {
    const host = this.el.appHost;
    if (host?.openFile) {
      const f = await host.openFile();
      if (f) this.openBytes(toBytes(f), f.name, null, f.path);
      return;
    }
    const p = picker();
    if (p.showOpenFilePicker) {
      try {
        const [h] = await p.showOpenFilePicker({
          types: [{ description: "PowerPoint", accept: { [PPTX_MIME]: [".pptx", ".pptm", ".ppsx", ".potx"], "application/vnd.ms-powerpoint": [".ppt", ".pps"] } }]
        });
        if (!h) return;
        const file = await h.getFile();
        this.openBytes(new Uint8Array(await file.arrayBuffer()), file.name, h);
      } catch {
      }
      return;
    }
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".pptx,.pptm,.ppsx,.potx,.ppt,.pps" });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (file) await this.openFile(file);
    });
    input.click();
  }
  async openFile(file) {
    return this.openBytes(new Uint8Array(await file.arrayBuffer()), file.name, null);
  }
  /** Abre bytes (arquivo solto, recente, host). false = não abriu (aviso na barra). */
  openBytes(bytes, name, handle, path) {
    if (!looksLikePresentation(bytes, name)) {
      this.flash(`\u26A0 ${this.L.notPresentation(name)}`);
      return false;
    }
    try {
      this.el.openPresentation(bytes, { name, path: path ?? null });
    } catch (e) {
      this.flash(`\u26A0 ${this.L.openFailed(name, e instanceof Error ? e.message : String(e))}`);
      return false;
    }
    this.fileHandle = /\.pptx$/i.test(name) ? handle : null;
    if (path && !/\.pptx$/i.test(name)) this.el.documentPath = null;
    this.el.appHost?.setTitle?.(this.title);
    this.ui?.sync();
    return true;
  }
  /** Nova apresentação em branco. */
  newPresentation() {
    this.el.newPresentation();
    this.fileHandle = null;
    this.el.appHost?.setTitle?.(this.title);
    this.ui?.sync();
  }
  // ───── salvar ─────
  /** Salvar (no mesmo lugar, se houver) ou Salvar como. true = gravou. */
  async save(saveAs) {
    this.flushPending();
    let bytes;
    this.fontNote = "";
    try {
      bytes = await this.el.savePptx();
    } catch (e) {
      this.flash(`\u26A0 ${this.L.saveFailed(e instanceof Error ? e.message : String(e))}`);
      return false;
    }
    const name = this.fileName("pptx");
    const note = this.fontNote ? ` \xB7 ${this.fontNote}` : "";
    const host = this.el.appHost;
    try {
      if (host?.saveFile) {
        const r = await host.saveFile(bytes, { name, saveAs, ...!saveAs && this.el.documentPath ? { path: this.el.documentPath } : {} });
        if (!r) return false;
        const saved = typeof r === "string" ? { name: r } : r;
        this.el.documentPath = saved.path ?? this.el.documentPath;
        this.el.documentName = saved.name.replace(/\.(pptx|ppt)$/i, "");
        this.el.markClean();
        this.flash(this.L.saved(saved.name) + note);
        return true;
      }
      const p = picker();
      if (this.fileHandle && !saveAs) {
        await writeHandle(this.fileHandle, bytes);
      } else if (p.showSaveFilePicker) {
        let h;
        try {
          h = await p.showSaveFilePicker({ suggestedName: name, types: [{ description: "PowerPoint", accept: { [PPTX_MIME]: [".pptx"] } }] });
        } catch {
          return false;
        }
        await writeHandle(h, bytes);
        this.fileHandle = h;
        this.el.documentName = h.name.replace(/\.pptx$/i, "");
      } else {
        download(bytes, name, PPTX_MIME);
        this.el.markClean();
        this.flash(this.L.downloaded(name) + note);
        return true;
      }
    } catch (e) {
      this.flash(`\u26A0 ${this.L.saveFailed(e instanceof Error ? e.message : String(e))}`);
      return false;
    }
    this.el.markClean();
    this.flash(this.L.saved(this.fileName("pptx")) + note);
    return true;
  }
  // ───── exportar ─────
  /** Bytes (ou texto) de um formato de exportação. */
  async exportData(kind) {
    if (kind === "png") return this.slidePng(this.el.getSlideIndex());
    const pptx = await this.el.savePptx();
    const rx = await import("./rust-export-FUCFAGMF.js");
    if (kind !== "pdf") return rx.exportWithRust(pptx, kind);
    const fonts = await rx.pdfFonts();
    if (!fonts.length) throw new Error(this.L.pdfFonts);
    return rx.exportWithRust(pptx, kind, fonts);
  }
  /** PNG do slide `i` (o mesmo motor da tela, 1920 px de largura). */
  async slidePng(i) {
    await this.el.fontsReady();
    const c = document.createElement("canvas");
    this.el.renderSlideToCanvas(i, c, 1920);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    if (!blob) throw new Error("canvas");
    return new Uint8Array(await blob.arrayBuffer());
  }
  /** Baixar como / Exportar (pelo host, se houver). */
  async export(kind) {
    this.flushPending();
    const ext = kind;
    const name = kind === "png" ? `${this.fileName("png").replace(/\.png$/, "")} ${this.el.getSlideIndex() + 1}.png` : this.fileName(ext);
    const host = this.el.appHost;
    try {
      if (host?.exportFile) {
        const saved = await host.exportFile(kind, name, () => this.exportData(kind));
        if (saved) this.flash(this.L.exported(saved));
        return;
      }
      const data = await this.exportData(kind);
      download(data, name, EXPORT_MIME[kind]);
      this.flash(this.L.downloaded(name));
    } catch (e) {
      this.flash(`\u26A0 ${this.L.exportFailed(e instanceof Error ? e.message : String(e))}`);
    }
  }
  // ───── imprimir ─────
  /** Imprimir: um slide por folha (paisagem), pintados pelo motor da tela. */
  async print() {
    this.flushPending();
    const n = this.el.getSlideCount();
    if (!n) {
      this.flash(this.L.nothingToPresent);
      return;
    }
    await this.el.fontsReady();
    const pages = [];
    const c = document.createElement("canvas");
    for (let i = 0; i < n; i++) {
      this.el.renderSlideToCanvas(i, c, 1600);
      pages.push(c.toDataURL("image/png"));
    }
    const title = this.title;
    const host = this.el.appHost;
    if (host?.print) {
      await host.print({ pages, title, landscape: true });
      return;
    }
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:landscape;margin:8mm}html,body{margin:0}img{display:block;width:100%;height:auto;break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}</style><body>${pages.map((p) => `<img src="${p}">`).join("")}</body>`);
    doc.close();
    const w = frame.contentWindow;
    await Promise.all([...doc.images].map((img) => img.complete ? Promise.resolve() : new Promise((r) => {
      img.onload = img.onerror = r;
    })));
    const cleanup = () => {
      setTimeout(() => frame.remove(), 500);
    };
    w.addEventListener("afterprint", cleanup, { once: true });
    w.focus();
    w.print();
    setTimeout(cleanup, 6e4);
  }
  /** Aviso flutuante quando não há barra de status. */
  toast(msg) {
    if (this.ui) showToast(this.ui.layer, msg);
  }
};
var apps = /* @__PURE__ */ new WeakMap();
function appFor(el) {
  let a = apps.get(el);
  if (!a) apps.set(el, a = new SlidesApp(el));
  return a;
}
function toBytes(f) {
  return f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes);
}
async function writeHandle(h, bytes) {
  const w = await h.createWritable();
  await w.write(bytes);
  await w.close();
}
var escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

// src/edit-types.ts
var TRANSITION_TYPES = ["none", "fade", "push", "wipe", "split", "cover", "pull", "randomBar", "circle", "diamond", "plus", "wedge", "wheel", "zoom", "dissolve", "newsflash", "blinds", "checker", "strips", "comb", "cut"];
var INSERTABLE_SHAPES = [
  "rect",
  "roundRect",
  "ellipse",
  "triangle",
  "rtTriangle",
  "diamond",
  "pentagon",
  "hexagon",
  "parallelogram",
  "trapezoid",
  "rightArrow",
  "leftArrow",
  "upArrow",
  "downArrow",
  "leftRightArrow",
  "chevron",
  "homePlate",
  "star5",
  "star6",
  "heart",
  "cloud",
  "lightningBolt",
  "wedgeRectCallout",
  "wedgeEllipseCallout",
  "plus",
  "donut",
  "smileyFace",
  "line"
];

// src/chrome-icons.ts
var ICONS = {
  "add_photo_alternate": '<path d="M200-120Q167-120 143.5-143.5Q120-167 120-200V-760Q120-793 143.5-816.5Q167-840 200-840H480Q497-840 508.5-828.5Q520-817 520-800Q520-783 508.5-771.5Q497-760 480-760H200Q200-760 200-760Q200-760 200-760V-200Q200-200 200-200Q200-200 200-200H760Q760-200 760-200Q760-200 760-200V-480Q760-497 771.5-508.5Q783-520 800-520Q817-520 828.5-508.5Q840-497 840-480V-200Q840-167 816.5-143.5Q793-120 760-120ZM240-280H720L570-480L450-320L360-440ZM680-680H640Q623-680 611.5-691.5Q600-703 600-720Q600-737 611.5-748.5Q623-760 640-760H680V-800Q680-817 691.5-828.5Q703-840 720-840Q737-840 748.5-828.5Q760-817 760-800V-760H800Q817-760 828.5-748.5Q840-737 840-720Q840-703 828.5-691.5Q817-680 800-680H760V-640Q760-623 748.5-611.5Q737-600 720-600Q703-600 691.5-611.5Q680-623 680-640Z"/>',
  "add_to_photos": '<path d="M600-440V-520H680Q697-520 708.5-531.5Q720-543 720-560Q720-577 708.5-588.5Q697-600 680-600H600V-680Q600-697 588.5-708.5Q577-720 560-720Q543-720 531.5-708.5Q520-697 520-680V-600H440Q423-600 411.5-588.5Q400-577 400-560Q400-543 411.5-531.5Q423-520 440-520H520V-440Q520-423 531.5-411.5Q543-400 560-400Q577-400 588.5-411.5Q600-423 600-440ZM320-240Q287-240 263.5-263.5Q240-287 240-320V-800Q240-833 263.5-856.5Q287-880 320-880H800Q833-880 856.5-856.5Q880-833 880-800V-320Q880-287 856.5-263.5Q833-240 800-240ZM320-320H800Q800-320 800-320Q800-320 800-320V-800Q800-800 800-800Q800-800 800-800H320Q320-800 320-800Q320-800 320-800V-320Q320-320 320-320Q320-320 320-320ZM160-80Q127-80 103.5-103.5Q80-127 80-160V-680Q80-697 91.5-708.5Q103-720 120-720Q137-720 148.5-708.5Q160-697 160-680V-160Q160-160 160-160Q160-160 160-160H680Q697-160 708.5-148.5Q720-137 720-120Q720-103 708.5-91.5Q697-80 680-80ZM320-800Q320-800 320-800Q320-800 320-800V-320Q320-320 320-320Q320-320 320-320Q320-320 320-320Q320-320 320-320V-800Q320-800 320-800Q320-800 320-800Z"/>',
  "ads_click": '<path d="M480-640Q414-640 367-593Q320-546 320-480Q320-435 342.5-397Q365-359 405-338Q421-330 427.5-314.5Q434-299 427-283Q420-269 406-262Q392-255 378-262Q315-292 277.5-351Q240-410 240-480Q240-580 310-650Q380-720 480-720Q551-720 610.5-682.5Q670-645 699-580Q705-566 698.5-552Q692-538 678-532Q662-525 646-532Q630-539 622-555Q601-595 563-617.5Q525-640 480-640ZM480-800Q346-800 253-707Q160-614 160-480Q160-354 243-264Q326-174 451-162Q468-160 480.5-147Q493-134 492-117Q491-100 479.5-89Q468-78 451-79Q373-84 305.5-118Q238-152 187.5-206.5Q137-261 108.5-331.5Q80-402 80-480Q80-563 111.5-636Q143-709 197-763Q251-817 324-848.5Q397-880 480-880Q637-880 753.5-773Q870-666 881-509Q883-493 871.5-481.5Q860-470 843-469Q826-468 812.5-480Q799-492 797-509Q782-629 692.5-714.5Q603-800 480-800ZM782-100 650-231 620-140Q615-126 601-126.5Q587-127 582-141L491-444Q487-455 496-464Q505-473 516-469L819-378Q833-373 833.5-359Q834-345 820-340L729-310L861-178Q878-161 878-139Q878-117 861-100Q844-83 821.5-83Q799-83 782-100Z"/>',
  "animation": '<path d="M360-80Q302-80 251-102Q200-124 162-162Q124-200 102-251Q80-302 80-360Q80-441 122-508Q164-575 232-610Q252-649 281.5-678.5Q311-708 350-728Q383-796 451-838Q519-880 600-880Q658-880 709-858Q760-836 798-798Q836-760 858-709Q880-658 880-600Q880-515 838-450Q796-385 728-350Q708-311 678.5-281.5Q649-252 610-232Q575-164 508-122Q441-80 360-80ZM360-160Q393-160 423.5-170Q454-180 480-200Q422-200 371-222Q320-244 282-282Q244-320 222-371Q200-422 200-480Q180-454 170-423.5Q160-393 160-360Q160-318 176-282Q192-246 219-219Q246-192 282-176Q318-160 360-160ZM480-280Q513-280 544.5-290Q576-300 602-320Q543-320 492-342.5Q441-365 403-403Q365-441 342.5-492Q320-543 320-602Q300-576 290-544.5Q280-513 280-480Q280-438 295.5-402Q311-366 339-339Q366-311 402-295.5Q438-280 480-280ZM600-400Q618-400 634.5-403Q651-406 668-412Q690-472 674.5-527.5Q659-583 621-621Q583-659 527.5-674.5Q472-690 412-668Q406-651 403-634.5Q400-618 400-600Q400-558 415.5-522Q431-486 459-459Q486-431 522-415.5Q558-400 600-400ZM760-478Q780-504 790-535.5Q800-567 800-600Q800-642 784.5-678Q769-714 741-741Q714-769 678-784.5Q642-800 600-800Q565-800 534.5-790Q504-780 478-760Q537-760 588-737.5Q639-715 677-677Q715-639 737.5-588Q760-537 760-478Z"/>',
  "arrow_downward": '<path d="M440-313V-760Q440-777 451.5-788.5Q463-800 480-800Q497-800 508.5-788.5Q520-777 520-760V-313L716-509Q728-521 744-520.5Q760-520 772-508Q783-496 783.5-480Q784-464 772-452L508-188Q502-182 495-179.5Q488-177 480-177Q472-177 465-179.5Q458-182 452-188L188-452Q177-463 177-479.5Q177-496 188-508Q200-520 216.5-520Q233-520 245-508Z"/>',
  "arrow_upward": '<path d="M440-647 244-451Q232-439 216-439.5Q200-440 188-452Q177-464 176.5-480Q176-496 188-508L452-772Q458-778 465-780.5Q472-783 480-783Q488-783 495-780.5Q502-778 508-772L772-508Q783-497 783-480.5Q783-464 772-452Q760-440 743.5-440Q727-440 715-452L520-647V-200Q520-183 508.5-171.5Q497-160 480-160Q463-160 451.5-171.5Q440-183 440-200Z"/>',
  "auto_awesome_motion": '<path d="M480-80Q447-80 423.5-103.5Q400-127 400-160V-480Q400-513 423.5-536.5Q447-560 480-560H800Q833-560 856.5-536.5Q880-513 880-480V-160Q880-127 856.5-103.5Q833-80 800-80ZM480-160H800Q800-160 800-160Q800-160 800-160V-480Q800-480 800-480Q800-480 800-480H480Q480-480 480-480Q480-480 480-480V-160Q480-160 480-160Q480-160 480-160ZM240-280V-640Q240-673 263.5-696.5Q287-720 320-720H680Q697-720 708.5-708.5Q720-697 720-680Q720-663 708.5-651.5Q697-640 680-640H320Q320-640 320-640Q320-640 320-640V-280Q320-263 308.5-251.5Q297-240 280-240Q263-240 251.5-251.5Q240-263 240-280ZM80-440V-800Q80-833 103.5-856.5Q127-880 160-880H520Q537-880 548.5-868.5Q560-857 560-840Q560-823 548.5-811.5Q537-800 520-800H160Q160-800 160-800Q160-800 160-800V-440Q160-423 148.5-411.5Q137-400 120-400Q103-400 91.5-411.5Q80-423 80-440ZM480-160Q480-160 480-160Q480-160 480-160V-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480V-160Q480-160 480-160Q480-160 480-160Z"/>',
  "block": '<path d="M80-480Q80-563 111.5-636Q143-709 197-763Q251-817 324-848.5Q397-880 480-880Q563-880 636-848.5Q709-817 763-763Q817-709 848.5-636Q880-563 880-480Q880-397 848.5-324Q817-251 763-197Q709-143 636-111.5Q563-80 480-80Q397-80 324-111.5Q251-143 197-197Q143-251 111.5-324Q80-397 80-480ZM480-160Q534-160 584-177.5Q634-195 676-228L228-676Q195-634 177.5-584Q160-534 160-480Q160-346 253-253Q346-160 480-160ZM732-284Q765-326 782.5-376Q800-426 800-480Q800-614 707-707Q614-800 480-800Q426-800 376-782.5Q326-765 284-732Z"/>',
  "chrome_reader_mode": '<path d="M160-160Q127-160 103.5-183.5Q80-207 80-240V-720Q80-753 103.5-776.5Q127-800 160-800H800Q833-800 856.5-776.5Q880-753 880-720V-240Q880-207 856.5-183.5Q833-160 800-160ZM160-240H440V-720H160Q160-720 160-720Q160-720 160-720V-240Q160-240 160-240Q160-240 160-240ZM520-240H800Q800-240 800-240Q800-240 800-240V-720Q800-720 800-720Q800-720 800-720H520ZM730-360Q743-360 751.5-368.5Q760-377 760-390Q760-403 751.5-411.5Q743-420 730-420H590Q577-420 568.5-411.5Q560-403 560-390Q560-377 568.5-368.5Q577-360 590-360ZM730-460Q743-460 751.5-468.5Q760-477 760-490Q760-503 751.5-511.5Q743-520 730-520H590Q577-520 568.5-511.5Q560-503 560-490Q560-477 568.5-468.5Q577-460 590-460ZM730-560Q743-560 751.5-568.5Q760-577 760-590Q760-603 751.5-611.5Q743-620 730-620H590Q577-620 568.5-611.5Q560-603 560-590Q560-577 568.5-568.5Q577-560 590-560ZM160-240Q160-240 160-240Q160-240 160-240V-720Q160-720 160-720Q160-720 160-720V-240Z"/>',
  "dashboard": '<path d="M520-640V-800Q520-817 531.5-828.5Q543-840 560-840H800Q817-840 828.5-828.5Q840-817 840-800V-640Q840-623 828.5-611.5Q817-600 800-600H560Q543-600 531.5-611.5Q520-623 520-640ZM120-480V-800Q120-817 131.5-828.5Q143-840 160-840H400Q417-840 428.5-828.5Q440-817 440-800V-480Q440-463 428.5-451.5Q417-440 400-440H160Q143-440 131.5-451.5Q120-463 120-480ZM520-160V-480Q520-497 531.5-508.5Q543-520 560-520H800Q817-520 828.5-508.5Q840-497 840-480V-160Q840-143 828.5-131.5Q817-120 800-120H560Q543-120 531.5-131.5Q520-143 520-160ZM120-160V-320Q120-337 131.5-348.5Q143-360 160-360H400Q417-360 428.5-348.5Q440-337 440-320V-160Q440-143 428.5-131.5Q417-120 400-120H160Q143-120 131.5-131.5Q120-143 120-160ZM200-520H360V-760H200ZM600-200H760V-440H600ZM600-680H760V-760H600ZM200-200H360V-280H200ZM360-520ZM600-680ZM600-440ZM360-280Z"/>',
  "keyboard_double_arrow_down": '<path d="M480-313 636-468Q647-479 663.5-479.5Q680-480 692-468Q703-457 703-440Q703-423 692-412L508-228Q502-222 495-219.5Q488-217 480-217Q472-217 465-219.5Q458-222 452-228L268-412Q257-423 256.5-439.5Q256-456 268-468Q279-479 296-479Q313-479 324-468ZM480-553 636-708Q647-719 663.5-719.5Q680-720 692-708Q703-697 703-680Q703-663 692-652L508-468Q502-462 495-459.5Q488-457 480-457Q472-457 465-459.5Q458-462 452-468L268-652Q257-663 256.5-679.5Q256-696 268-708Q279-719 296-719Q313-719 324-708Z"/>',
  "keyboard_double_arrow_up": '<path d="M480-407 324-252Q313-241 296.5-240.5Q280-240 268-252Q257-263 257-280Q257-297 268-308L452-492Q458-498 465-500.5Q472-503 480-503Q488-503 495-500.5Q502-498 508-492L692-308Q703-297 703.5-280.5Q704-264 692-252Q681-241 664-241Q647-241 636-252ZM480-647 324-492Q313-481 296.5-480.5Q280-480 268-492Q257-503 257-520Q257-537 268-548L452-732Q458-738 465-740.5Q472-743 480-743Q488-743 495-740.5Q502-738 508-732L692-548Q703-537 703.5-520.5Q704-504 692-492Q681-481 664-481Q647-481 636-492Z"/>',
  "library_add": '<path d="M600-440V-520H680Q697-520 708.5-531.5Q720-543 720-560Q720-577 708.5-588.5Q697-600 680-600H600V-680Q600-697 588.5-708.5Q577-720 560-720Q543-720 531.5-708.5Q520-697 520-680V-600H440Q423-600 411.5-588.5Q400-577 400-560Q400-543 411.5-531.5Q423-520 440-520H520V-440Q520-423 531.5-411.5Q543-400 560-400Q577-400 588.5-411.5Q600-423 600-440ZM320-240Q287-240 263.5-263.5Q240-287 240-320V-800Q240-833 263.5-856.5Q287-880 320-880H800Q833-880 856.5-856.5Q880-833 880-800V-320Q880-287 856.5-263.5Q833-240 800-240ZM320-320H800Q800-320 800-320Q800-320 800-320V-800Q800-800 800-800Q800-800 800-800H320Q320-800 320-800Q320-800 320-800V-320Q320-320 320-320Q320-320 320-320ZM160-80Q127-80 103.5-103.5Q80-127 80-160V-680Q80-697 91.5-708.5Q103-720 120-720Q137-720 148.5-708.5Q160-697 160-680V-160Q160-160 160-160Q160-160 160-160H680Q697-160 708.5-148.5Q720-137 720-120Q720-103 708.5-91.5Q697-80 680-80ZM320-800Q320-800 320-800Q320-800 320-800V-320Q320-320 320-320Q320-320 320-320Q320-320 320-320Q320-320 320-320V-800Q320-800 320-800Q320-800 320-800Z"/>',
  "play_arrow": '<path d="M320-273V-687Q320-704 332-715.5Q344-727 360-727Q365-727 370.5-725.5Q376-724 381-721L707-514Q716-508 720.5-499Q725-490 725-480Q725-470 720.5-461Q716-452 707-446L381-239Q376-236 370.5-234.5Q365-233 360-233Q344-233 332-244.5Q320-256 320-273ZM400-480ZM400-346 610-480 400-614Z"/>',
  "present_to_all": '<path d="M440-487V-360Q440-343 451.5-331.5Q463-320 480-320Q497-320 508.5-331.5Q520-343 520-360V-486L556-451Q568-440 584-439.5Q600-439 612-451Q624-463 624-479.5Q624-496 612-508L508-612Q496-624 480-624Q464-624 452-612L348-508Q336-496 336.5-480Q337-464 349-452Q361-441 377-440.5Q393-440 405-452ZM160-160Q127-160 103.5-183.5Q80-207 80-240V-720Q80-753 103.5-776.5Q127-800 160-800H800Q833-800 856.5-776.5Q880-753 880-720V-240Q880-207 856.5-183.5Q833-160 800-160ZM160-240H800Q800-240 800-240Q800-240 800-240V-720Q800-720 800-720Q800-720 800-720H160Q160-720 160-720Q160-720 160-720V-240Q160-240 160-240Q160-240 160-240ZM160-240Q160-240 160-240Q160-240 160-240V-720Q160-720 160-720Q160-720 160-720Q160-720 160-720Q160-720 160-720V-240Q160-240 160-240Q160-240 160-240Z"/>',
  "preview": '<path d="M200-120Q167-120 143.5-143.5Q120-167 120-200V-760Q120-793 143.5-816.5Q167-840 200-840H760Q793-840 816.5-816.5Q840-793 840-760V-200Q840-167 816.5-143.5Q793-120 760-120ZM200-200H760Q760-200 760-200Q760-200 760-200V-680H200V-200Q200-200 200-200Q200-200 200-200ZM240-440Q269-511 333.5-555.5Q398-600 480-600Q562-600 626.5-555.5Q691-511 720-440Q691-369 626.5-324.5Q562-280 480-280Q398-280 333.5-324.5Q269-369 240-440ZM654-440Q628-487 582-513.5Q536-540 480-540Q424-540 378-513.5Q332-487 306-440Q332-393 378-366.5Q424-340 480-340Q536-340 582-366.5Q628-393 654-440ZM480-380Q505-380 522.5-397.5Q540-415 540-440Q540-465 522.5-482.5Q505-500 480-500Q455-500 437.5-482.5Q420-465 420-440Q420-415 437.5-397.5Q455-380 480-380Z"/>',
  "slideshow": '<path d="M634-463Q643-469 643-480Q643-491 634-497L411-640Q401-647 390.5-641Q380-635 380-623V-337Q380-325 390.5-319Q401-313 411-320ZM200-120Q167-120 143.5-143.5Q120-167 120-200V-760Q120-793 143.5-816.5Q167-840 200-840H760Q793-840 816.5-816.5Q840-793 840-760V-200Q840-167 816.5-143.5Q793-120 760-120ZM200-200H760Q760-200 760-200Q760-200 760-200V-760Q760-760 760-760Q760-760 760-760H200Q200-760 200-760Q200-760 200-760V-200Q200-200 200-200Q200-200 200-200ZM200-760Q200-760 200-760Q200-760 200-760V-200Q200-200 200-200Q200-200 200-200Q200-200 200-200Q200-200 200-200V-760Q200-760 200-760Q200-760 200-760Z"/>',
  "speaker_notes": '<path d="M280-400Q297-400 308.5-411.5Q320-423 320-440Q320-457 308.5-468.5Q297-480 280-480Q263-480 251.5-468.5Q240-457 240-440Q240-423 251.5-411.5Q263-400 280-400ZM280-520Q297-520 308.5-531.5Q320-543 320-560Q320-577 308.5-588.5Q297-600 280-600Q263-600 251.5-588.5Q240-577 240-560Q240-543 251.5-531.5Q263-520 280-520ZM280-640Q297-640 308.5-651.5Q320-663 320-680Q320-697 308.5-708.5Q297-720 280-720Q263-720 251.5-708.5Q240-697 240-680Q240-663 251.5-651.5Q263-640 280-640ZM440-400H560Q577-400 588.5-411.5Q600-423 600-440Q600-457 588.5-468.5Q577-480 560-480H440Q423-480 411.5-468.5Q400-457 400-440Q400-423 411.5-411.5Q423-400 440-400ZM440-520H680Q697-520 708.5-531.5Q720-543 720-560Q720-577 708.5-588.5Q697-600 680-600H440Q423-600 411.5-588.5Q400-577 400-560Q400-543 411.5-531.5Q423-520 440-520ZM440-640H680Q697-640 708.5-651.5Q720-663 720-680Q720-697 708.5-708.5Q697-720 680-720H440Q423-720 411.5-708.5Q400-697 400-680Q400-663 411.5-651.5Q423-640 440-640ZM240-240 148-148Q129-129 104.5-139.5Q80-150 80-177V-800Q80-833 103.5-856.5Q127-880 160-880H800Q833-880 856.5-856.5Q880-833 880-800V-320Q880-287 856.5-263.5Q833-240 800-240ZM206-320H800Q800-320 800-320Q800-320 800-320V-800Q800-800 800-800Q800-800 800-800H160Q160-800 160-800Q160-800 160-800V-275ZM160-320V-800Q160-800 160-800Q160-800 160-800Q160-800 160-800Q160-800 160-800V-320Q160-320 160-320Q160-320 160-320Z"/>',
  "timer": '<path d="M400-840Q383-840 371.5-851.5Q360-863 360-880Q360-897 371.5-908.5Q383-920 400-920H560Q577-920 588.5-908.5Q600-897 600-880Q600-863 588.5-851.5Q577-840 560-840ZM520-440V-600Q520-617 508.5-628.5Q497-640 480-640Q463-640 451.5-628.5Q440-617 440-600V-440Q440-423 451.5-411.5Q463-400 480-400Q497-400 508.5-411.5Q520-423 520-440ZM480-800Q542-800 599-780Q656-760 706-722L734-750Q745-761 762-761Q779-761 790-750Q801-739 801-722Q801-705 790-694L762-666Q800-616 820-559Q840-502 840-440Q840-366 811.5-300.5Q783-235 734-186Q685-137 619.5-108.5Q554-80 480-80Q406-80 340.5-108.5Q275-137 226-186Q177-235 148.5-300.5Q120-366 120-440Q120-514 148.5-579.5Q177-645 226-694Q275-743 340.5-771.5Q406-800 480-800ZM480-160Q596-160 678-242Q760-324 760-440Q760-556 678-638Q596-720 480-720Q364-720 282-638Q200-556 200-440Q200-324 282-242Q364-160 480-160Z"/>',
  "transition_fade": '<path d="M200-120Q167-120 143.5-143.5Q120-167 120-200V-760Q120-793 143.5-816.5Q167-840 200-840H320Q353-840 376.5-816.5Q400-793 400-760V-200Q400-167 376.5-143.5Q353-120 320-120ZM480-120Q463-120 451.5-131.5Q440-143 440-160Q440-177 451.5-188.5Q463-200 480-200Q497-200 508.5-188.5Q520-177 520-160Q520-143 508.5-131.5Q497-120 480-120ZM440-320Q440-337 451.5-348.5Q463-360 480-360Q497-360 508.5-348.5Q520-337 520-320Q520-303 508.5-291.5Q497-280 480-280Q463-280 451.5-291.5Q440-303 440-320ZM480-440Q463-440 451.5-451.5Q440-463 440-480Q440-497 451.5-508.5Q463-520 480-520Q497-520 508.5-508.5Q520-497 520-480Q520-463 508.5-451.5Q497-440 480-440ZM480-600Q463-600 451.5-611.5Q440-623 440-640Q440-657 451.5-668.5Q463-680 480-680Q497-680 508.5-668.5Q520-657 520-640Q520-623 508.5-611.5Q497-600 480-600ZM480-760Q463-760 451.5-771.5Q440-783 440-800Q440-817 451.5-828.5Q463-840 480-840Q497-840 508.5-828.5Q520-817 520-800Q520-783 508.5-771.5Q497-760 480-760ZM520-240Q520-257 531.5-268.5Q543-280 560-280Q577-280 588.5-268.5Q600-257 600-240Q600-223 588.5-211.5Q577-200 560-200Q543-200 531.5-211.5Q520-223 520-240ZM560-360Q543-360 531.5-371.5Q520-383 520-400Q520-417 531.5-428.5Q543-440 560-440Q577-440 588.5-428.5Q600-417 600-400Q600-383 588.5-371.5Q577-360 560-360ZM560-520Q543-520 531.5-531.5Q520-543 520-560Q520-577 531.5-588.5Q543-600 560-600Q577-600 588.5-588.5Q600-577 600-560Q600-543 588.5-531.5Q577-520 560-520ZM520-720Q520-737 531.5-748.5Q543-760 560-760Q577-760 588.5-748.5Q600-737 600-720Q600-703 588.5-691.5Q577-680 560-680Q543-680 531.5-691.5Q520-703 520-720ZM640-120Q623-120 611.5-131.5Q600-143 600-160Q600-177 611.5-188.5Q623-200 640-200Q657-200 668.5-188.5Q680-177 680-160Q680-143 668.5-131.5Q657-120 640-120ZM600-320Q600-337 611.5-348.5Q623-360 640-360Q657-360 668.5-348.5Q680-337 680-320Q680-303 668.5-291.5Q657-280 640-280Q623-280 611.5-291.5Q600-303 600-320ZM640-440Q623-440 611.5-451.5Q600-463 600-480Q600-497 611.5-508.5Q623-520 640-520Q657-520 668.5-508.5Q680-497 680-480Q680-463 668.5-451.5Q657-440 640-440ZM640-600Q623-600 611.5-611.5Q600-623 600-640Q600-657 611.5-668.5Q623-680 640-680Q657-680 668.5-668.5Q680-657 680-640Q680-623 668.5-611.5Q657-600 640-600ZM640-760Q623-760 611.5-771.5Q600-783 600-800Q600-817 611.5-828.5Q623-840 640-840Q657-840 668.5-828.5Q680-817 680-800Q680-783 668.5-771.5Q657-760 640-760ZM720-200Q703-200 691.5-211.5Q680-223 680-240Q680-257 691.5-268.5Q703-280 720-280Q737-280 748.5-268.5Q760-257 760-240Q760-223 748.5-211.5Q737-200 720-200ZM720-360Q703-360 691.5-371.5Q680-383 680-400Q680-417 691.5-428.5Q703-440 720-440Q737-440 748.5-428.5Q760-417 760-400Q760-383 748.5-371.5Q737-360 720-360ZM720-520Q703-520 691.5-531.5Q680-543 680-560Q680-577 691.5-588.5Q703-600 720-600Q737-600 748.5-588.5Q760-577 760-560Q760-543 748.5-531.5Q737-520 720-520ZM680-720Q680-737 691.5-748.5Q703-760 720-760Q737-760 748.5-748.5Q760-737 760-720Q760-703 748.5-691.5Q737-680 720-680Q703-680 691.5-691.5Q680-703 680-720ZM800-120Q783-120 771.5-131.5Q760-143 760-160Q760-177 771.5-188.5Q783-200 800-200Q817-200 828.5-188.5Q840-177 840-160Q840-143 828.5-131.5Q817-120 800-120ZM800-280Q783-280 771.5-291.5Q760-303 760-320Q760-337 771.5-348.5Q783-360 800-360Q817-360 828.5-348.5Q840-337 840-320Q840-303 828.5-291.5Q817-280 800-280ZM800-440Q783-440 771.5-451.5Q760-463 760-480Q760-497 771.5-508.5Q783-520 800-520Q817-520 828.5-508.5Q840-497 840-480Q840-463 828.5-451.5Q817-440 800-440ZM760-640Q760-657 771.5-668.5Q783-680 800-680Q817-680 828.5-668.5Q840-657 840-640Q840-623 828.5-611.5Q817-600 800-600Q783-600 771.5-611.5Q760-623 760-640ZM800-760Q783-760 771.5-771.5Q760-783 760-800Q760-817 771.5-828.5Q783-840 800-840Q817-840 828.5-828.5Q840-817 840-800Q840-783 828.5-771.5Q817-760 800-760Z"/>',
  "view_carousel": '<path d="M80-360V-600Q80-633 103.5-656.5Q127-680 160-680Q193-680 216.5-656.5Q240-633 240-600V-360Q240-327 216.5-303.5Q193-280 160-280Q127-280 103.5-303.5Q80-327 80-360ZM360-200Q327-200 303.5-223.5Q280-247 280-280V-680Q280-713 303.5-736.5Q327-760 360-760H600Q633-760 656.5-736.5Q680-713 680-680V-280Q680-247 656.5-223.5Q633-200 600-200ZM720-360V-600Q720-633 743.5-656.5Q767-680 800-680Q833-680 856.5-656.5Q880-633 880-600V-360Q880-327 856.5-303.5Q833-280 800-280Q767-280 743.5-303.5Q720-327 720-360ZM360-280H600Q600-280 600-280Q600-280 600-280V-680Q600-680 600-680Q600-680 600-680H360Q360-680 360-680Q360-680 360-680V-280Q360-280 360-280Q360-280 360-280Z"/>',
  "wallpaper": '<path d="M200-120Q167-120 143.5-143.5Q120-167 120-200V-400Q120-417 131.5-428.5Q143-440 160-440Q177-440 188.5-428.5Q200-417 200-400V-200Q200-200 200-200Q200-200 200-200H400Q417-200 428.5-188.5Q440-177 440-160Q440-143 428.5-131.5Q417-120 400-120ZM760-120H560Q543-120 531.5-131.5Q520-143 520-160Q520-177 531.5-188.5Q543-200 560-200H760Q760-200 760-200Q760-200 760-200V-400Q760-417 771.5-428.5Q783-440 800-440Q817-440 828.5-428.5Q840-417 840-400V-200Q840-167 816.5-143.5Q793-120 760-120ZM450-320 554-459Q560-467 570-467Q580-467 586-459L696-312Q704-302 698-291Q692-280 680-280H280Q268-280 262-291Q256-302 264-312L344-419Q350-427 360-427Q370-427 376-419ZM120-760Q120-793 143.5-816.5Q167-840 200-840H400Q417-840 428.5-828.5Q440-817 440-800Q440-783 428.5-771.5Q417-760 400-760H200Q200-760 200-760Q200-760 200-760V-560Q200-543 188.5-531.5Q177-520 160-520Q143-520 131.5-531.5Q120-543 120-560ZM840-760V-560Q840-543 828.5-531.5Q817-520 800-520Q783-520 771.5-531.5Q760-543 760-560V-760Q760-760 760-760Q760-760 760-760H560Q543-760 531.5-771.5Q520-783 520-800Q520-817 531.5-828.5Q543-840 560-840H760Q793-840 816.5-816.5Q840-793 840-760ZM620-560Q594-560 577-577Q560-594 560-620Q560-646 577-663Q594-680 620-680Q646-680 663-663Q680-646 680-620Q680-594 663-577Q646-560 620-560Z"/>',
  "zoom_out_map": '<path d="M256-200H320Q337-200 348.5-188.5Q360-177 360-160Q360-143 348.5-131.5Q337-120 320-120H160Q143-120 131.5-131.5Q120-143 120-160V-320Q120-337 131.5-348.5Q143-360 160-360Q177-360 188.5-348.5Q200-337 200-320V-256L296-352Q307-363 324-363Q341-363 352-352Q363-341 363-324Q363-307 352-296ZM704-200 608-296Q597-307 597-324Q597-341 608-352Q619-363 636-363Q653-363 664-352L760-256V-320Q760-337 771.5-348.5Q783-360 800-360Q817-360 828.5-348.5Q840-337 840-320V-160Q840-143 828.5-131.5Q817-120 800-120H640Q623-120 611.5-131.5Q600-143 600-160Q600-177 611.5-188.5Q623-200 640-200ZM200-704V-640Q200-623 188.5-611.5Q177-600 160-600Q143-600 131.5-611.5Q120-623 120-640V-800Q120-817 131.5-828.5Q143-840 160-840H320Q337-840 348.5-828.5Q360-817 360-800Q360-783 348.5-771.5Q337-760 320-760H256L352-664Q363-653 363-636Q363-619 352-608Q341-597 324-597Q307-597 296-608ZM760-704 664-608Q653-597 636-597Q619-597 608-608Q597-619 597-636Q597-653 608-664L704-760H640Q623-760 611.5-771.5Q600-783 600-800Q600-817 611.5-828.5Q623-840 640-840H800Q817-840 828.5-828.5Q840-817 840-800V-640Q840-623 828.5-611.5Q817-600 800-600Q783-600 771.5-611.5Q760-623 760-640Z"/>'
};

// src/chrome-commands.ts
var ic = (name) => ICONS[name] ?? name;
var L = (en, pt, es) => ({ en, pt, es });
var TRANSITION_LABELS = {
  none: L("None", "Nenhuma", "Ninguno"),
  fade: L("Fade", "Esmaecer", "Desvanecer"),
  push: L("Push", "Empurrar", "Empujar"),
  wipe: L("Wipe", "Revelar", "Barrido"),
  split: L("Split", "Dividir", "Divisi\xF3n"),
  cover: L("Cover", "Cobrir", "Cubrir"),
  pull: L("Uncover", "Descobrir", "Descubrir"),
  randomBar: L("Random Bars", "Barras Aleat\xF3rias", "Barras aleatorias"),
  circle: L("Circle", "C\xEDrculo", "C\xEDrculo"),
  diamond: L("Diamond", "Losango", "Rombo"),
  plus: L("Plus", "Mais", "M\xE1s"),
  wedge: L("Wedge", "Cunha", "Cu\xF1a"),
  wheel: L("Wheel", "Roda", "Rueda"),
  zoom: L("Zoom", "Zoom", "Zoom"),
  dissolve: L("Dissolve", "Dissolver", "Disolver"),
  newsflash: L("Newsflash", "Not\xEDcias", "Noticias"),
  blinds: L("Blinds", "Persianas", "Persianas"),
  checker: L("Checkerboard", "Quadriculado", "Cuadros bicolores"),
  strips: L("Strips", "Faixas", "Franjas"),
  comb: L("Comb", "Pente", "Peine"),
  cut: L("Cut", "Cortar", "Cortar")
};
var SHAPE_LABELS = {
  rect: L("Rectangle", "Ret\xE2ngulo", "Rect\xE1ngulo"),
  roundRect: L("Rounded Rectangle", "Ret\xE2ngulo de Cantos Arredondados", "Rect\xE1ngulo: esquinas redondeadas"),
  ellipse: L("Oval", "Elipse", "Elipse"),
  triangle: L("Isosceles Triangle", "Tri\xE2ngulo Is\xF3sceles", "Tri\xE1ngulo is\xF3sceles"),
  rtTriangle: L("Right Triangle", "Tri\xE2ngulo Ret\xE2ngulo", "Tri\xE1ngulo rect\xE1ngulo"),
  diamond: L("Diamond", "Losango", "Rombo"),
  pentagon: L("Regular Pentagon", "Pent\xE1gono Regular", "Pent\xE1gono regular"),
  hexagon: L("Hexagon", "Hex\xE1gono", "Hex\xE1gono"),
  parallelogram: L("Parallelogram", "Paralelogramo", "Paralelogramo"),
  trapezoid: L("Trapezoid", "Trapezoide", "Trapecio"),
  rightArrow: L("Right Arrow", "Seta para a Direita", "Flecha: a la derecha"),
  leftArrow: L("Left Arrow", "Seta para a Esquerda", "Flecha: a la izquierda"),
  upArrow: L("Up Arrow", "Seta para Cima", "Flecha: arriba"),
  downArrow: L("Down Arrow", "Seta para Baixo", "Flecha: abajo"),
  leftRightArrow: L("Left-Right Arrow", "Seta Dupla", "Flecha: izquierda y derecha"),
  chevron: L("Chevron", "Divisa", "Flecha: cheur\xF3n"),
  homePlate: L("Pentagon Arrow", "Seta: Pent\xE1gono", "Flecha: pent\xE1gono"),
  star5: L("5-Point Star", "Estrela de 5 Pontas", "Estrella: 5 puntas"),
  star6: L("6-Point Star", "Estrela de 6 Pontas", "Estrella: 6 puntas"),
  heart: L("Heart", "Cora\xE7\xE3o", "Coraz\xF3n"),
  cloud: L("Cloud", "Nuvem", "Nube"),
  lightningBolt: L("Lightning Bolt", "Raio", "Rayo"),
  wedgeRectCallout: L("Speech Bubble: Rectangle", "Bal\xE3o de Fala: Ret\xE2ngulo", "Bocadillo: rect\xE1ngulo"),
  wedgeEllipseCallout: L("Speech Bubble: Oval", "Bal\xE3o de Fala: Oval", "Bocadillo: ovalado"),
  plus: L("Cross", "Cruz", "Cruz"),
  donut: L("Circle: Hollow", "C\xEDrculo: Vazado", "C\xEDrculo: vac\xEDo"),
  smileyFace: L("Smiley Face", "Rosto Feliz", "Cara sonriente"),
  line: L("Line", "Linha", "L\xEDnea")
};
var ZOOMS = [25, 33, 50, 66, 75, 100, 125, 150, 200, 300];
function registerSlidesCommands(reg, el, ctl) {
  const has = (m) => () => typeof el[m] === "function";
  const deck = () => el.getSlideCount() > 0;
  const shape = () => el.getShapeInfo() !== null;
  const text = () => el.getTextFormat() !== null;
  const movable = () => !!el.getShapeInfo()?.movable;
  const notPlaying = () => !el.isPresenting() && !el.isPlaying();
  const fmt = (k) => () => !!el.getTextFormat()?.[k];
  const tr = () => el.getSlideTransition();
  const setTr = (patch) => {
    const cur = tr() ?? { type: "none" };
    el.setSlideTransition({ ...cur, ...patch });
  };
  const cmds = [
    // ── Arquivo ──
    { id: "new", label: L("New presentation", "Nova apresenta\xE7\xE3o", "Nueva presentaci\xF3n"), icon: "note_add", supports: has("newPresentation"), run: () => ctl.app.newPresentation() },
    { id: "open", label: L("Open\u2026", "Abrir\u2026", "Abrir\u2026"), icon: "folder_open", shortcut: "Ctrl+O", run: () => ctl.app.open() },
    { id: "save", label: L("Save", "Salvar", "Guardar"), icon: "save", shortcut: "Ctrl+S", isEnabled: deck, run: () => ctl.app.save(false) },
    { id: "saveAs", label: L("Save as\u2026", "Salvar como\u2026", "Guardar como\u2026"), icon: "save_as", shortcut: "Ctrl+Shift+S", isEnabled: deck, run: () => ctl.app.save(true) },
    { id: "export:pdf", label: L("PDF document (.pdf)", "Documento PDF (.pdf)", "Documento PDF (.pdf)"), icon: "picture_as_pdf", isEnabled: deck, run: () => ctl.app.export("pdf") },
    { id: "export:html", label: L("Web page (.html)", "P\xE1gina da Web (.html)", "P\xE1gina web (.html)"), icon: "html", isEnabled: deck, run: () => ctl.app.export("html") },
    { id: "export:md", label: L("Markdown (.md)", "Markdown (.md)", "Markdown (.md)"), icon: "markdown", isEnabled: deck, run: () => ctl.app.export("md") },
    { id: "export:png", label: L("Current slide as image (.png)", "Slide atual como imagem (.png)", "Diapositiva actual como imagen (.png)"), icon: "image", isEnabled: deck, run: () => ctl.app.export("png") },
    { id: "fontsInFile", label: L("Fonts in file\u2026", "Fontes no arquivo\u2026", "Fuentes en el archivo\u2026"), icon: "font_download", supports: has("setFontEmbedding"), isEnabled: deck, run: () => ctl.fontEmbeddingDialog() },
    { id: "print", label: L("Print", "Imprimir", "Imprimir"), icon: "print", shortcut: "Ctrl+P", isEnabled: deck, run: () => ctl.app.print() },
    { id: "properties", label: L("Properties\u2026", "Propriedades\u2026", "Propiedades\u2026"), icon: "info", supports: has("getProperties"), isEnabled: deck, run: () => ctl.propertiesDialog() },
    // ── Editar ──
    { id: "undo", label: L("Undo", "Desfazer", "Deshacer"), icon: "undo", shortcut: "Ctrl+Z", supports: has("undo"), isEnabled: () => el.canUndo(), run: () => el.undo() },
    { id: "redo", label: L("Redo", "Refazer", "Rehacer"), icon: "redo", shortcut: "Ctrl+Y", supports: has("redo"), isEnabled: () => el.canRedo(), run: () => el.redo() },
    { id: "cut", label: L("Cut", "Recortar", "Cortar"), icon: "content_cut", shortcut: "Ctrl+X", isEnabled: shape, run: () => ctl.clipboard("cut") },
    { id: "copy", label: L("Copy", "Copiar", "Copiar"), icon: "content_copy", shortcut: "Ctrl+C", isEnabled: shape, run: () => ctl.clipboard("copy") },
    { id: "paste", label: L("Paste", "Colar", "Pegar"), icon: "content_paste", shortcut: "Ctrl+V", isEnabled: deck, run: () => ctl.clipboard("paste") },
    { id: "delete", label: L("Delete", "Excluir", "Eliminar"), icon: "delete", shortcut: "Del", supports: has("deleteShape"), isEnabled: shape, run: () => el.deleteShape() },
    { id: "find", label: L("Find\u2026", "Localizar\u2026", "Buscar\u2026"), icon: "search", shortcut: "Ctrl+F", supports: has("findText"), isEnabled: deck, run: () => ctl.findDialog(false) },
    { id: "replace", label: L("Replace\u2026", "Substituir\u2026", "Reemplazar\u2026"), icon: "find_replace", shortcut: "Ctrl+H", supports: has("replaceText"), isEnabled: deck, run: () => ctl.findDialog(true) },
    // ── Exibir ──
    { id: "view:normal", label: L("Normal", "Normal", "Normal"), icon: "view_sidebar", isChecked: () => ctl.view() === "normal", run: () => ctl.setView("normal") },
    { id: "view:sorter", label: L("Slide Sorter", "Classifica\xE7\xE3o de Slides", "Clasificador de diapositivas"), icon: "grid_view", isEnabled: deck, isChecked: () => ctl.view() === "sorter", run: () => ctl.setView(ctl.view() === "sorter" ? "normal" : "sorter") },
    { id: "view:reading", label: L("Reading View", "Modo de Exibi\xE7\xE3o de Leitura", "Vista de lectura"), icon: ic("chrome_reader_mode"), isEnabled: deck, isChecked: () => ctl.view() === "reading", run: () => ctl.setView(ctl.view() === "reading" ? "normal" : "reading") },
    { id: "view:thumbnails", label: L("Thumbnails", "Miniaturas", "Miniaturas"), icon: ic("view_carousel"), isChecked: () => ctl.thumbsOpen(), run: () => ctl.toggleThumbs() },
    { id: "view:notes", label: L("Notes", "Anota\xE7\xF5es", "Notas"), icon: ic("speaker_notes"), isChecked: () => ctl.notesOpen(), run: () => ctl.toggleNotes() },
    { id: "statusbar", label: L("Status bar", "Barra de status", "Barra de estado"), icon: "web_asset", isChecked: () => el.hasAttribute("bottombar"), run: () => el.toggleAttribute("bottombar") },
    { id: "zoomin", label: L("Zoom in", "Ampliar", "Acercar"), icon: "zoom_in", shortcut: "Ctrl+=", supports: has("setZoom"), isEnabled: () => deck() && notPlaying(), run: () => el.setZoom(nextZoom(el.getZoom(), 1)) },
    { id: "zoomout", label: L("Zoom out", "Reduzir", "Alejar"), icon: "zoom_out", shortcut: "Ctrl+-", supports: has("setZoom"), isEnabled: () => deck() && notPlaying(), run: () => el.setZoom(nextZoom(el.getZoom(), -1)) },
    { id: "zoomfit", label: L("Fit to window", "Ajustar \xE0 janela", "Ajustar a la ventana"), icon: "fit_screen", supports: has("setZoom"), isChecked: () => el.isZoomFit(), run: () => el.setZoom("fit") },
    { id: "zoom100", label: L("100%", "100%", "100%"), icon: ic("zoom_out_map"), supports: has("setZoom"), run: () => el.setZoom(1) },
    { id: "toolbar:compact", label: L("Compact", "Compacta", "Compacta"), isChecked: () => ctl.toolbarMode() === "compact", run: () => ctl.setToolbarMode("compact") },
    { id: "toolbar:ribbon", label: L("Ribbon", "Faixa de op\xE7\xF5es", "Cinta de opciones"), isChecked: () => ctl.toolbarMode() === "ribbon", run: () => ctl.setToolbarMode("ribbon") },
    // ── Slides ──
    { id: "slide:new", label: L("New slide", "Novo slide", "Nueva diapositiva"), icon: ic("add_to_photos"), shortcut: "Ctrl+M", supports: has("addSlide"), isEnabled: notPlaying, run: () => el.addSlide() },
    { id: "slide:duplicate", label: L("Duplicate slide", "Duplicar slide", "Duplicar diapositiva"), icon: ic("library_add"), supports: has("duplicateSlide"), isEnabled: () => deck() && notPlaying(), run: () => el.duplicateSlide() },
    { id: "slide:delete", label: L("Delete slide", "Excluir slide", "Eliminar diapositiva"), icon: "delete", supports: has("deleteSlide"), isEnabled: () => deck() && notPlaying(), run: () => el.deleteSlide() },
    { id: "slide:hide", label: L("Hide slide", "Ocultar slide", "Ocultar diapositiva"), icon: "visibility_off", supports: has("setSlideHidden"), isEnabled: deck, isChecked: () => el.isSlideHidden(), run: () => el.setSlideHidden(!el.isSlideHidden()) },
    { id: "slide:up", label: L("Move slide up", "Mover slide para cima", "Subir diapositiva"), icon: ic("arrow_upward"), supports: has("moveSlide"), isEnabled: () => el.getSlideIndex() > 0, run: () => el.moveSlide(el.getSlideIndex(), el.getSlideIndex() - 1) },
    { id: "slide:down", label: L("Move slide down", "Mover slide para baixo", "Bajar diapositiva"), icon: ic("arrow_downward"), supports: has("moveSlide"), isEnabled: () => el.getSlideIndex() < el.getSlideCount() - 1, run: () => el.moveSlide(el.getSlideIndex(), el.getSlideIndex() + 1) },
    { id: "slide:resetBackground", label: L("Reset background", "Redefinir plano de fundo", "Restablecer fondo"), icon: "format_color_reset", supports: has("setSlideBackground"), isEnabled: deck, run: () => el.setSlideBackground(null) },
    // ── Inserir ──
    { id: "textbox", label: L("Text box", "Caixa de texto", "Cuadro de texto"), icon: "text_fields", supports: has("insertTextBox"), isEnabled: notPlaying, run: () => {
      el.insertTextBox();
    } },
    { id: "image", label: L("Image\u2026", "Imagem\u2026", "Imagen\u2026"), icon: ic("add_photo_alternate"), supports: has("insertImage"), isEnabled: notPlaying, run: () => ctl.pickImage() },
    { id: "link", label: L("Link\u2026", "Link\u2026", "V\xEDnculo\u2026"), icon: "link", shortcut: "Ctrl+K", supports: has("setLink"), isEnabled: text, run: () => ctl.linkDialog() },
    // ── Formatar (texto da forma) ──
    { id: "bold", label: L("Bold", "Negrito", "Negrita"), icon: "format_bold", shortcut: "Ctrl+B", supports: has("toggleTextFormat"), isEnabled: text, isChecked: fmt("bold"), run: () => el.toggleTextFormat("bold") },
    { id: "italic", label: L("Italic", "It\xE1lico", "Cursiva"), icon: "format_italic", shortcut: "Ctrl+I", supports: has("toggleTextFormat"), isEnabled: text, isChecked: fmt("italic"), run: () => el.toggleTextFormat("italic") },
    { id: "underline", label: L("Underline", "Sublinhado", "Subrayado"), icon: "format_underlined", shortcut: "Ctrl+U", supports: has("toggleTextFormat"), isEnabled: text, isChecked: fmt("underline"), run: () => el.toggleTextFormat("underline") },
    { id: "strike", label: L("Strikethrough", "Tachado", "Tachado"), icon: "format_strikethrough", supports: has("toggleTextFormat"), isEnabled: text, isChecked: fmt("strike"), run: () => el.toggleTextFormat("strike") },
    { id: "grow", label: L("Increase font size", "Aumentar tamanho da fonte", "Aumentar tama\xF1o de fuente"), icon: "text_increase", shortcut: "Ctrl+]", supports: has("growFont"), isEnabled: text, run: () => el.growFont(1) },
    { id: "shrink", label: L("Decrease font size", "Diminuir tamanho da fonte", "Disminuir tama\xF1o de fuente"), icon: "text_decrease", shortcut: "Ctrl+[", supports: has("growFont"), isEnabled: text, run: () => el.growFont(-1) },
    { id: "align:left", label: L("Align left", "Alinhar \xE0 esquerda", "Alinear a la izquierda"), icon: "format_align_left", shortcut: "Ctrl+L", supports: has("alignText"), isEnabled: text, isChecked: () => el.getTextFormat()?.align === "l", run: () => el.alignText("l") },
    { id: "align:center", label: L("Center", "Centralizar", "Centrar"), icon: "format_align_center", shortcut: "Ctrl+E", supports: has("alignText"), isEnabled: text, isChecked: () => el.getTextFormat()?.align === "ctr", run: () => el.alignText("ctr") },
    { id: "align:right", label: L("Align right", "Alinhar \xE0 direita", "Alinear a la derecha"), icon: "format_align_right", shortcut: "Ctrl+R", supports: has("alignText"), isEnabled: text, isChecked: () => el.getTextFormat()?.align === "r", run: () => el.alignText("r") },
    { id: "align:justify", label: L("Justify", "Justificar", "Justificar"), icon: "format_align_justify", shortcut: "Ctrl+J", supports: has("alignText"), isEnabled: text, isChecked: () => el.getTextFormat()?.align === "just", run: () => el.alignText("just") },
    { id: "list:bullet", label: L("Bullets", "Marcadores", "Vi\xF1etas"), icon: "format_list_bulleted", supports: has("setBullets"), isEnabled: text, isChecked: () => el.getTextFormat()?.bullet === "bullet", run: () => el.setBullets(el.getTextFormat()?.bullet === "bullet" ? "none" : "bullet") },
    { id: "list:number", label: L("Numbering", "Numera\xE7\xE3o", "Numeraci\xF3n"), icon: "format_list_numbered", supports: has("setBullets"), isEnabled: text, isChecked: () => el.getTextFormat()?.bullet === "number", run: () => el.setBullets(el.getTextFormat()?.bullet === "number" ? "none" : "number") },
    { id: "clear", label: L("Clear formatting", "Limpar formata\xE7\xE3o", "Borrar formato"), icon: "format_clear", shortcut: "Ctrl+Space", supports: has("clearFormatting"), isEnabled: text, run: () => el.clearFormatting() },
    { id: "shape:noFill", label: L("No fill", "Sem preenchimento", "Sin relleno"), icon: "format_color_reset", supports: has("setShapeFill"), isEnabled: shape, run: () => el.setShapeFill(null) },
    { id: "shape:noOutline", label: L("No outline", "Sem contorno", "Sin contorno"), icon: "border_clear", supports: has("setShapeOutline"), isEnabled: shape, run: () => el.setShapeOutline(null) },
    { id: "arrange:front", label: L("Bring to front", "Trazer para a frente", "Traer al frente"), icon: "flip_to_front", supports: has("arrangeShape"), isEnabled: movable, run: () => el.arrangeShape("front") },
    { id: "arrange:forward", label: L("Bring forward", "Avan\xE7ar", "Traer adelante"), icon: ic("keyboard_double_arrow_up"), supports: has("arrangeShape"), isEnabled: movable, run: () => el.arrangeShape("forward") },
    { id: "arrange:backward", label: L("Send backward", "Recuar", "Enviar atr\xE1s"), icon: ic("keyboard_double_arrow_down"), supports: has("arrangeShape"), isEnabled: movable, run: () => el.arrangeShape("backward") },
    { id: "arrange:back", label: L("Send to back", "Enviar para tr\xE1s", "Enviar al fondo"), icon: "flip_to_back", supports: has("arrangeShape"), isEnabled: movable, run: () => el.arrangeShape("back") },
    { id: "shape:size", label: L("Size and position\u2026", "Tamanho e posi\xE7\xE3o\u2026", "Tama\xF1o y posici\xF3n\u2026"), icon: "aspect_ratio", supports: has("setShapeFrame"), isEnabled: movable, run: () => ctl.sizeDialog() },
    // ── Apresentação de Slides ──
    { id: "show:start", label: L("From beginning", "Do come\xE7o", "Desde el principio"), icon: ic("slideshow"), shortcut: "F5", isEnabled: deck, run: () => ctl.present("start") },
    { id: "show:current", label: L("From current slide", "Do slide atual", "Desde la diapositiva actual"), icon: ic("present_to_all"), shortcut: "Shift+F5", isEnabled: deck, run: () => ctl.present(el.getSlideIndex()) },
    { id: "show:auto", label: L("Play automatically (use timings)", "Reproduzir automaticamente (usar intervalos)", "Reproducir autom\xE1ticamente (usar intervalos)"), icon: ic("play_arrow"), isEnabled: deck, isChecked: () => el.isPlaying(), run: () => el.isPlaying() ? el.stopPlayback() : void el.play({ from: el.getSlideIndex() }) },
    { id: "show:setup", label: L("Set up slide show\u2026", "Configurar apresenta\xE7\xE3o\u2026", "Configurar presentaci\xF3n con diapositivas\u2026"), icon: "settings", supports: has("setShowSettings"), isEnabled: deck, run: () => ctl.showSetupDialog() },
    // ── Transições ──
    { id: "transition:preview", label: L("Preview transition", "Visualizar transi\xE7\xE3o", "Vista previa de la transici\xF3n"), icon: ic("preview"), supports: has("previewSlide"), isEnabled: () => deck() && notPlaying(), run: () => el.previewSlide("transition") },
    { id: "transition:applyAll", label: L("Apply to all slides", "Aplicar a todos os slides", "Aplicar a todas las diapositivas"), icon: "done_all", supports: has("setSlideTransition"), isEnabled: deck, run: () => el.setSlideTransition(tr(), "all") },
    { id: "transition:onClick", label: L("On mouse click", "Ao clicar com o mouse", "Al hacer clic con el mouse"), icon: "check", supports: has("setSlideTransition"), isEnabled: deck, isChecked: () => tr()?.advanceOnClick !== false, run: () => setTr({ advanceOnClick: tr()?.advanceOnClick === false }) },
    { id: "transition:after", label: L("After\u2026", "Ap\xF3s\u2026", "Despu\xE9s de\u2026"), icon: ic("timer"), supports: has("setSlideTransition"), isEnabled: deck, isChecked: () => tr()?.advanceAfterMs !== void 0, run: () => ctl.advanceDialog() },
    ...TRANSITION_TYPES.map((t2) => ({
      id: `transition:${t2}`,
      label: TRANSITION_LABELS[t2],
      icon: t2 === "none" ? ic("block") : ic("transition_fade"),
      supports: has("setSlideTransition"),
      isEnabled: deck,
      isChecked: () => (tr()?.type ?? "none") === t2,
      run: () => t2 === "none" ? tr()?.advanceAfterMs !== void 0 || tr()?.advanceOnClick === false ? setTr({ type: "none" }) : el.setSlideTransition(null) : setTr({ type: t2, dir: defaultDir(t2) })
    })),
    // ── Animações (só visualizar: o editor não cria nem edita animações) ──
    { id: "animation:preview", label: L("Preview animations", "Visualizar anima\xE7\xF5es", "Vista previa de las animaciones"), icon: ic("animation"), supports: has("previewSlide"), isEnabled: () => deck() && notPlaying() && hasAnimations(el), run: () => el.previewSlide("animations") },
    { id: "animation:pane", label: L("Animation pane", "Painel de anima\xE7\xE3o", "Panel de animaci\xF3n"), icon: ic("auto_awesome_motion"), isEnabled: deck, isChecked: () => ctl.animationPaneOpen(), run: () => ctl.animationPane() },
    // ── Ajuda ──
    { id: "shortcuts", label: L("Keyboard shortcuts", "Atalhos do teclado", "M\xE9todos abreviados de teclado"), icon: "keyboard", run: () => ctl.shortcutsDialog() },
    { id: "about", label: L("About Universal Slides", "Sobre o Universal Slides", "Acerca de Universal Slides"), icon: "info", supports: () => el.hasAttribute("about"), run: () => ctl.aboutDialog() }
  ];
  reg.add(...cmds);
}
function nextZoom(z, dir) {
  const pct = Math.round(z * 100);
  const steps = ZOOMS;
  const n = dir > 0 ? steps.find((s) => s > pct + 0.5) ?? Math.min(400, pct + 50) : [...steps].reverse().find((s) => s < pct - 0.5) ?? Math.max(10, pct - 10);
  return n / 100;
}
function defaultDir(t2) {
  return t2 === "push" || t2 === "cover" ? "u" : t2 === "wipe" || t2 === "pull" ? "l" : t2 === "split" ? "out" : void 0;
}
function hasAnimations(el) {
  return !!el.getSlideAnimations().length;
}

// src/chrome-shape-icons.ts
var ICON_SIZE = 18;
var SHAPE_ICONS = {
  rect: [[["M", 0, 0], ["L", 18, 0], ["L", 18, 18], ["L", 0, 18], ["Z"]]],
  roundRect: [[["M", 0, 3.00006], ["E", 3.00006, 3.0000599999999995, 3.00006, 3.00006, 3.141592653589793, 4.71238898038469, 0], ["L", 14.99994, 0], ["E", 14.999940000000002, 3.00006, 3.00006, 3.00006, -1.570796326794897, -24492935982947064e-32, 0], ["L", 18, 14.99994], ["E", 14.99994, 14.99994, 3.00006, 3.00006, 0, 1.5707963267948966, 0], ["L", 3.00006, 18], ["E", 3.00006, 14.99994, 3.00006, 3.00006, 1.5707963267948966, 3.141592653589793, 0], ["Z"]]],
  ellipse: [[["M", 0, 9], ["E", 9, 8.999999999999998, 9, 9, 3.141592653589793, 4.71238898038469, 0], ["E", 9.000000000000002, 8.999999999999998, 9, 9, -1.570796326794897, -24492935982947064e-32, 0], ["E", 9, 8.999999999999996, 9, 9, 0, 1.5707963267948966, 0], ["E", 9, 8.999999999999996, 9, 9, 1.5707963267948966, 3.141592653589793, 0], ["Z"]]],
  triangle: [[["M", 0, 18], ["L", 9, 0], ["L", 18, 18], ["Z"]]],
  rtTriangle: [[["M", 0, 18], ["L", 0, 0], ["L", 18, 18], ["Z"]]],
  diamond: [[["M", 0, 9], ["L", 9, 0], ["L", 18, 9], ["L", 9, 18], ["Z"]]],
  pentagon: [[["M", 19038386682268538e-21, 6.875370733760004], ["L", 9, 0], ["L", 17.999980961613318, 6.875370733760004], ["L", 14.562294132378991, 17.999954266239996], ["L", 3.437705867621008, 17.999954266239996], ["Z"]]],
  hexagon: [[["M", 0, 9], ["L", 4.5, 4196250978694138e-21], ["L", 13.5, 4196250978694138e-21], ["L", 18, 9], ["L", 13.5, 17.999995803749023], ["L", 4.5, 17.999995803749023], ["Z"]]],
  parallelogram: [[["M", 0, 18], ["L", 4.5, 0], ["L", 18, 0], ["L", 13.5, 18], ["Z"]]],
  trapezoid: [[["M", 0, 18], ["L", 4.5, 0], ["L", 13.5, 0], ["L", 18, 18], ["Z"]]],
  rightArrow: [[["M", 0, 4.5], ["L", 9, 4.5], ["L", 9, 0], ["L", 18, 9], ["L", 9, 18], ["L", 9, 13.5], ["L", 0, 13.5], ["Z"]]],
  leftArrow: [[["M", 0, 9], ["L", 9, 0], ["L", 9, 4.5], ["L", 18, 4.5], ["L", 18, 13.5], ["L", 9, 13.5], ["L", 9, 18], ["Z"]]],
  upArrow: [[["M", 0, 9], ["L", 9, 0], ["L", 18, 9], ["L", 13.5, 9], ["L", 13.5, 18], ["L", 4.5, 18], ["L", 4.5, 9], ["Z"]]],
  downArrow: [[["M", 0, 9], ["L", 4.5, 9], ["L", 4.5, 0], ["L", 13.5, 0], ["L", 13.5, 9], ["L", 18, 9], ["L", 9, 18], ["Z"]]],
  leftRightArrow: [[["M", 0, 9], ["L", 9, 0], ["L", 9, 4.5], ["L", 9, 4.5], ["L", 9, 0], ["L", 18, 9], ["L", 9, 18], ["L", 9, 13.5], ["L", 9, 13.5], ["L", 9, 18], ["Z"]]],
  chevron: [[["M", 0, 0], ["L", 9, 0], ["L", 18, 9], ["L", 9, 18], ["L", 0, 18], ["L", 9, 9], ["Z"]]],
  homePlate: [[["M", 0, 0], ["L", 9, 0], ["L", 18, 9], ["L", 9, 18], ["L", 0, 18], ["Z"]]],
  star5: [[["M", 19038386682268538e-21, 6.875370733760004], ["L", 6.87542613319652, 6.875419123266972], ["L", 9, 0], ["L", 11.12457386680348, 6.875419123266972], ["L", 17.999980961613318, 6.875370733760004], ["L", 12.437632728097823, 11.124565049333029], ["L", 14.562294132378991, 17.999954266239996], ["L", 9, 13.7506816548], ["L", 3.437705867621008, 17.999954266239996], ["L", 5.562367271902177, 11.124565049333029], ["Z"]]],
  star6: [[["M", 4196250976917781e-21, 4.5], ["L", 5.999950836, 4.499924155839149], ["L", 9, 0], ["L", 12.000049164, 4.499924155839149], ["L", 17.999995803749023, 4.5], ["L", 15.000098328, 9], ["L", 17.999995803749023, 13.5], ["L", 12.000049164, 13.50007584416085], ["L", 9, 18], ["L", 5.999950836, 13.50007584416085], ["L", 4196250976917781e-21, 13.5], ["L", 2.999901672, 9], ["Z"]]],
  heart: [[["M", 9, 4.5], ["C", 12.75, -6, 27.375, 4.5, 9, 18], ["C", -9.375, 4.5, 5.25, -6, 9, 4.5], ["Z"]]],
  cloud: [[["M", 1.625, 5.987500000000001], ["E", 4.413074669615506, 5.471390874644698, 2.81375, 3.829166666666667, 3.0063975194504216, 5.242369165827668, 0], ["E", 7.797881834234346, 3.5879445758775654, 2.2220833333333334, 3.027916666666667, -2.653310607832972, -0.7932986767576599, 0], ["E", 10.984167113982897, 2.535753264139594, 1.81875, 2.4770833333333333, -2.6788781159387183, -0.6515012705586571, 0], ["E", 13.974173284865193, 2.8104887976595454, 2.02375, 2.747916666666667, -2.438479242076808, -0.17822383001658865, 0], ["E", 15.382073595575378, 5.2472947020823675, 2.2220833333333334, 3.030416666666667, -1.3049524368261078, 0.4050782851652931, 0], ["E", 15.185550896598746, 8.781619942725172, 2.822916666666667, 3.841666666666667, -0.6549604228208942, 1.4287663147644998, 0], ["E", 13.174804039050777, 12.558309180511584, 2.410416666666667, 3.277916666666667, 0.008021786344041288, 2.1288814108980336, 0], ["E", 9.205719147591358, 14.226214992098715, 2.8133333333333335, 3.8395833333333336, 0.2940025473523046, 2.552323478789661, 0], ["E", 5.209630864170056, 12.595044522847516, 3.216666666666667, 4.392916666666667, 1.0295534466528942, 2.621230617688259, 0], ["E", 2.2069572291642157, 12.330154908331073, 1.8166666666666669, 2.4658333333333333, 1.4539614732502386, 3.8939474488983636, 0], ["E", 1.7955257803994553, 8.507584057015155, 1.8104166666666668, 2.4770833333333333, 2.100577199916999, 4.609641895069977, 0], ["Z"]], [["M", 1.9554166666666668, 10.907083333333334], ["E", 1.8148364477660208, 8.437479251185206, 1.8104166666666668, 2.4770833333333333, 1.49306732613219, 2.100577199916998, 0], ["M", 2.8866666666666667, 14.541250000000002], ["E", 2.213112166379074, 12.2511636653532, 1.8166666666666669, 2.4658333333333333, 1.1909648688358336, 1.4539618656312243, 0], ["M", 6.865833333333334, 16.2875], ["E", 9.204689728278874, 14.153637732316101, 2.8133333333333335, 3.8395833333333336, 2.552323478789661, 2.7658871596899184, 0], ["M", 12.01125, 14.479583333333334], ["E", 9.207529089868817, 14.162456014071292, 2.8133333333333335, 3.8395833333333336, 0.0826883977709453, 0.29400277593115903, 0], ["M", 14.220416666666667, 9.564166666666667], ["E", 13.16483516856587, 12.511051623641086, 2.410416666666667, 3.277916666666667, -1.1175071468294495, 0.008021786344041257, 0], ["M", 17.415833333333335, 6.397500000000001], ["E", 15.373579763213671, 5.203240940460374, 2.2220833333333334, 3.030416666666667, 0.4050782851652931, 0.8663717948402825, 0], ["M", 15.968333333333334, 2.2608333333333337], ["E", 13.976639274959783, 2.7479889965637314, 2.02375, 2.747916666666667, -0.17822383001658848, 0.014327215401744954, 0], ["M", 12.115833333333335, 1.6466666666666667], ["E", 13.968648753579796, 2.7519795177148323, 2.02375, 2.747916666666667, -2.727634096409582, -2.4384795318747363, 0], ["M", 9.225416666666668, 1.9666666666666668], ["E", 11.0025906415258, 2.4932830241075816, 1.81875, 2.4770833333333333, -2.927362407740751, -2.6788781159387183, 0], ["M", 5.833333333333334, 2.1633333333333336], ["E", 4.410936999061065, 5.467203763317363, 2.81375, 3.829166666666667, -1.0408161413519177, -0.79819028626723, 0], ["M", 1.7195833333333335, 6.57875], ["E", 4.413138049795373, 5.471534828486482, 2.81375, 3.829166666666667, 2.8482506913085532, 3.006397519450421, 0]]],
  lightningBolt: [[["M", 7.0600000000000005, 0], ["L", 10.716666666666667, 5.066666666666667], ["L", 9.208333333333334, 5.6641666666666675], ["L", 13.814166666666667, 10.005833333333333], ["L", 12.305833333333334, 10.730833333333335], ["L", 18, 18], ["L", 8.343333333333334, 12.429166666666667], ["L", 10.185, 11.655833333333334], ["L", 4.1850000000000005, 8.0875], ["L", 6.335, 6.985], ["L", 0, 3.2416666666666667], ["Z"]]],
  wedgeRectCallout: [[["M", 0, 0], ["L", 3, 0], ["L", 3, 0], ["L", 7.5, 0], ["L", 18, 0], ["L", 18, 10.5], ["L", 18, 10.5], ["L", 18, 15], ["L", 18, 18], ["L", 7.5, 18], ["L", 5.2500599999999995, 20.25], ["L", 3, 18], ["L", 0, 18], ["L", 0, 15], ["L", 0, 10.5], ["L", 0, 10.5], ["Z"]]],
  wedgeEllipseCallout: [[["M", 5.2500599999999995, 20.25], ["L", 4.577121918773854, 16.838249133486975], ["E", 9, 9, 9, 9, 2.084528298903235, 7.983741170644069, 0], ["Z"]]],
  plus: [[["M", 0, 4.5], ["L", 4.5, 4.5], ["L", 4.5, 0], ["L", 13.5, 0], ["L", 13.5, 4.5], ["L", 18, 4.5], ["L", 18, 13.5], ["L", 13.5, 13.5], ["L", 13.5, 18], ["L", 4.5, 18], ["L", 4.5, 13.5], ["L", 0, 13.5], ["Z"]]],
  donut: [[["M", 0, 9], ["E", 9, 8.999999999999998, 9, 9, 3.141592653589793, 4.71238898038469, 0], ["E", 9.000000000000002, 8.999999999999998, 9, 9, -1.570796326794897, -24492935982947064e-32, 0], ["E", 9, 8.999999999999996, 9, 9, 0, 1.5707963267948966, 0], ["E", 9, 8.999999999999996, 9, 9, 1.5707963267948966, 3.141592653589793, 0], ["Z"], ["M", 4.5, 9], ["E", 9, 9, 4.5, 4.5, 3.141592653589793, 1.5707963267948966, 1], ["E", 9, 9, 4.5, 4.5, 1.5707963267948966, 0, 1], ["E", 9, 9, 4.5, 4.5, 0, -1.5707963267948966, 1], ["E", 9.000000000000002, 9, 4.5, 4.5, -1.570796326794897, -3.141592653589793, 1], ["Z"]]],
  smileyFace: [[["M", 0, 9], ["E", 9, 8.999999999999998, 9, 9, 3.141592653589793, 9.42477796076938, 0], ["Z"]], [["M", 5.179166666666666, 6.308333333333334], ["E", 6.116666666666666, 6.308333333333334, 0.9375, 0.9375, 3.141592653589793, 9.42477796076938, 0], ["M", 10.945833333333333, 6.308333333333334], ["E", 11.883333333333333, 6.308333333333334, 0.9375, 0.9375, 3.141592653589793, 9.42477796076938, 0]], [["M", 4.121941103276649, 12.924959999999999], ["Q", 9, 16.27512, 13.866666666666667, 12.924959999999999]], [["M", 0, 9], ["E", 9, 8.999999999999998, 9, 9, 3.141592653589793, 9.42477796076938, 0], ["Z"]]]
};

// src/chrome-widgets.ts
function btn(cls, id, title) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.dataset["a"] = id;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.addEventListener("mousedown", (e) => e.preventDefault());
  ripple(b);
  return b;
}
var t = (ctx, l) => ctx.registry.text(l);
var titleWidget = (env) => ({
  id: "title",
  widget: (ctx) => {
    const input = document.createElement("input");
    input.className = "uo-title";
    input.dataset["a"] = "title";
    input.spellcheck = false;
    input.title = env.app.L.docTitle;
    input.setAttribute("aria-label", input.title);
    input.addEventListener("change", () => {
      env.el.documentName = input.value.trim();
      ctx.after();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
        ctx.after();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        input.value = env.app.title;
        input.blur();
        ctx.after();
      }
    });
    input.addEventListener("focus", () => input.select());
    return {
      el: input,
      sync: () => {
        const v = env.app.title;
        if (env.root.activeElement !== input && input.value !== v) input.value = v;
      }
    };
  }
});
var leadingWidget = () => ({
  id: "logo",
  widget: (ctx) => {
    const box = document.createElement("span");
    box.className = "us-logo";
    box.title = "Universal Slides";
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", "Universal Slides");
    box.innerHTML = symbol(ic("slideshow"));
    void ctx;
    return { el: box };
  }
});
var fontWidget = (env, width = 130) => ({
  id: "font:family",
  widget: (ctx) => {
    const b = btn("uo-btn uo-drop uo-combo", "font", t(ctx, L("Font", "Fonte", "Fuente")));
    b.style.width = `${width}px`;
    b.innerHTML = `<span class="uo-drop-text"></span><span class="uo-chev">${symbol("arrow_drop_down")}</span>`;
    const text = b.querySelector(".uo-drop-text");
    let families = [];
    const refresh = () => {
      void FontResolver.shared().listFamilies().then((f) => {
        families = f;
      }, () => {
      });
    };
    refresh();
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      void FontResolver.shared().requestLocalAccess().then((ok) => {
        if (ok) refresh();
      });
      const cur = env.el.getTextFormat()?.font ?? "";
      const list = cur && !families.includes(cur) ? [cur, ...families] : families;
      toggleMenu(b, () => list.map((f) => ({
        id: `font:${f}`,
        label: f,
        checked: f === cur,
        onClick: () => {
          env.el.formatText({ font: f });
          ctx.after();
        }
      })), ctx);
    });
    return {
      el: b,
      sync: () => {
        const f = env.el.getTextFormat();
        if (text) text.textContent = f?.font ?? "";
        b.disabled = !f;
      }
    };
  }
});
var SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96];
var sizeWidget = (env, variant) => ({
  id: "font:size",
  widget: (ctx) => {
    const wrap = document.createElement("span");
    wrap.className = "uo-g-inline";
    wrap.style.cssText = "display:inline-flex;align-items:center;gap:1px";
    const input = document.createElement("input");
    input.className = "uo-num";
    input.dataset["a"] = "size";
    input.inputMode = "decimal";
    input.maxLength = 5;
    input.title = t(ctx, L("Font size", "Tamanho da fonte", "Tama\xF1o de fuente"));
    input.setAttribute("aria-label", input.title);
    const dec = ctx.registry.text({ en: ".", pt: ",", es: "," });
    const fmt = (n) => String(Math.round(n * 10) / 10).replace(".", dec);
    const apply = () => {
      const v = parseFloat(input.value.replace(",", "."));
      if (!isNaN(v) && v > 0) env.el.formatText({ size: v });
      ctx.after();
    };
    input.addEventListener("change", apply);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply();
      }
    });
    input.addEventListener("focus", () => input.select());
    if (variant === "steppers") {
      const minus = btn("uo-btn", "shrink", ctx.registry.tooltip("shrink"));
      minus.innerHTML = symbol("remove");
      minus.addEventListener("click", () => {
        void ctx.registry.run("shrink");
      });
      const plus = btn("uo-btn", "grow", ctx.registry.tooltip("grow"));
      plus.innerHTML = symbol("add");
      plus.addEventListener("click", () => {
        void ctx.registry.run("grow");
      });
      wrap.append(minus, input, plus);
    } else {
      input.style.width = "44px";
      const drop = btn("uo-btn uo-split-arrow", "size:menu", input.title);
      drop.innerHTML = symbol("arrow_drop_down");
      drop.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleMenu(drop, () => SIZES.map((s) => ({
          label: fmt(s),
          checked: input.value === fmt(s),
          onClick: () => {
            env.el.formatText({ size: s });
            ctx.after();
          }
        })), ctx);
      });
      wrap.append(input, drop);
    }
    return {
      el: wrap,
      sync: () => {
        const f = env.el.getTextFormat();
        if (env.root.activeElement !== input) input.value = f?.size ? fmt(f.size) : "";
        for (const x of wrap.querySelectorAll("input,button")) x.disabled = !f;
      }
    };
  }
});
var slideshowWidget = (env) => ({
  id: "slideshow",
  widget: (ctx) => {
    const wrap = document.createElement("span");
    wrap.className = "us-show";
    const main = btn("uo-pill uo-pill-primary us-show-main", "show:current", ctx.registry.tooltip("show:current"));
    main.innerHTML = `${symbol(ic("slideshow"))}<span class="uo-lbl">${t(ctx, L("Slideshow", "Apresentar", "Presentar"))}</span>`;
    main.addEventListener("click", () => {
      void ctx.registry.run("show:current");
    });
    const arrow = btn("uo-pill uo-pill-primary us-show-arrow", "slideshow:menu", t(ctx, L("Slideshow options", "Op\xE7\xF5es de apresenta\xE7\xE3o", "Opciones de presentaci\xF3n")));
    arrow.innerHTML = symbol("arrow_drop_down");
    arrow.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(wrap, ["show:start", "show:current", "-", "show:auto", "-", "show:setup", "slide:hide"], ctx);
    });
    wrap.append(main, arrow);
    return {
      el: wrap,
      sync: () => {
        const ok = env.el.getSlideCount() > 0;
        main.disabled = !ok;
        arrow.disabled = !ok;
      }
    };
  }
});
var zoomItem = (env) => ({
  menu: () => zoomMenu(env),
  id: "zoom",
  label: L("Zoom", "Zoom", "Zoom"),
  icon: "zoom_in",
  text: () => `${Math.round(env.el.getZoom() * 100)}%`
});
var zoomMenu = (env) => [
  "zoomfit",
  "-",
  ...ZOOMS.map((z) => ({
    id: `zoom:${z}`,
    label: `${z}%`,
    checked: !env.el.isZoomFit() && Math.round(env.el.getZoom() * 100) === z,
    onClick: () => env.el.setZoom(z / 100)
  })),
  "-",
  "zoomin",
  "zoomout"
];
function colorMenu(ctx, current, pick, extra) {
  return [
    ...extra,
    ...extra.length ? ["-"] : [],
    {
      content: (close) => colorGrid({
        colors: OFFICE_COLORS.map((c) => ({ value: c, css: `#${c}` })),
        selected: current()?.replace("#", ""),
        close,
        onPick: (c) => {
          pick(`#${c}`);
          ctx.after();
        }
      })
    }
  ];
}
var fontColorMenu = (env, ctx) => colorMenu(ctx, () => env.el.getTextFormat()?.color, (c) => env.el.formatText({ color: c }), []);
var fillMenu = (env, ctx) => colorMenu(ctx, () => void 0, (c) => env.el.setShapeFill(c), ["shape:noFill"]);
var outlineMenu = (env, ctx) => colorMenu(ctx, () => void 0, (c) => env.el.setShapeOutline(c), ["shape:noOutline"]);
var backgroundMenu = (env, ctx) => [
  ...colorMenu(ctx, () => void 0, (c) => env.el.setSlideBackground(c), ["slide:resetBackground"]),
  "-",
  {
    id: "background:all",
    label: L("Apply current background to all", "Aplicar este plano de fundo a todos", "Aplicar este fondo a todas"),
    icon: "done_all",
    onClick: () => {
      const bg = env.el.getSlideBackgroundColor();
      env.el.setSlideBackground(bg, "all");
      ctx.after();
    }
  }
];
var layoutMenu = (env, ctx, kind) => {
  const cur = env.el.getSlideLayout();
  const layouts = env.el.getLayouts();
  const masters = new Set(layouts.map((l) => l.master));
  return layouts.map((l) => ({
    id: `layout:${kind}:${l.path}`,
    label: masters.size > 1 ? `${l.name} (${l.master.split("/").pop().replace(/\.xml$/, "")})` : l.name,
    icon: ic("dashboard"),
    checked: kind === "change" && l.path === cur,
    onClick: () => {
      if (kind === "new") env.el.addSlide(l.path);
      else env.el.setSlideLayout(l.path);
      ctx.after();
    }
  }));
};
function drawPreset(c, prst, size) {
  const dpr = typeof window !== "undefined" && window.devicePixelRatio || 1;
  c.width = size * dpr;
  c.height = size * dpr;
  c.style.width = c.style.height = `${size}px`;
  const g = c.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.strokeStyle = "currentColor";
  g.lineWidth = 1.4;
  const pad = 3, w = size - pad * 2, h = size - pad * 2;
  if (prst === "line") {
    g.beginPath();
    g.moveTo(pad, size - pad);
    g.lineTo(size - pad, pad);
    g.stroke();
    return;
  }
  const k = w / ICON_SIZE, q = h / ICON_SIZE;
  const n = (s, i) => s[i];
  g.beginPath();
  for (const sub of SHAPE_ICONS[prst] ?? []) {
    for (const s of sub) {
      const c2 = s[0];
      if (c2 === "M") g.moveTo(pad + n(s, 1) * k, pad + n(s, 2) * q);
      else if (c2 === "L") g.lineTo(pad + n(s, 1) * k, pad + n(s, 2) * q);
      else if (c2 === "C") g.bezierCurveTo(pad + n(s, 1) * k, pad + n(s, 2) * q, pad + n(s, 3) * k, pad + n(s, 4) * q, pad + n(s, 5) * k, pad + n(s, 6) * q);
      else if (c2 === "Q") g.quadraticCurveTo(pad + n(s, 1) * k, pad + n(s, 2) * q, pad + n(s, 3) * k, pad + n(s, 4) * q);
      else if (c2 === "E") g.ellipse(pad + n(s, 1) * k, pad + n(s, 2) * q, n(s, 3) * k, n(s, 4) * q, 0, n(s, 5), n(s, 6), !!n(s, 7));
      else if (c2 === "Z") g.closePath();
    }
  }
  g.stroke();
}
var shapesMenu = (env, ctx) => [{
  content: (close) => {
    const grid = document.createElement("div");
    grid.className = "us-shapes";
    for (const prst of INSERTABLE_SHAPES) {
      const label = t(ctx, SHAPE_LABELS[prst] ?? L(prst, prst, prst));
      const b = btn("uo-btn us-shape-tile", `shape:${prst}`, label);
      const c = document.createElement("canvas");
      drawPreset(c, prst, 24);
      b.appendChild(c);
      b.addEventListener("click", () => {
        close();
        env.el.insertShape(prst);
        ctx.after();
      });
      grid.appendChild(b);
    }
    return grid;
  }
}];
var transitionGallery = (env, ctx) => ({
  id: "transition:gallery",
  label: L("Transition to This Slide", "Transi\xE7\xE3o para Este Slide", "Transici\xF3n a esta diapositiva"),
  icon: ic("transition_fade"),
  items: () => TRANSITION_TYPES.map((tp) => ({ id: tp, label: TRANSITION_LABELS[tp] })),
  render: (tile, item) => {
    tile.classList.add("us-tr-tile");
    tile.innerHTML = `${symbol(item.id === "none" ? ic("block") : ic("transition_fade"), "uo-ic us-tr-ic")}<span class="us-tr-lbl"></span>`;
    const lbl = tile.querySelector(".us-tr-lbl");
    if (lbl) lbl.textContent = ctx.registry.text(item.label);
  },
  selected: () => env.el.getSlideTransition()?.type ?? "none",
  onPick: (id) => {
    const cur = env.el.getSlideTransition();
    if (id === "none" && !cur?.advanceAfterMs && cur?.advanceOnClick !== false) env.el.setSlideTransition(null);
    else env.el.setSlideTransition({ ...cur ?? {}, type: id, dir: defaultDir(id) });
  },
  isEnabled: () => env.el.getSlideCount() > 0,
  tile: { w: 74, h: 58 },
  maxCols: 8,
  minCols: 3,
  expandCols: 6
});
var directionMenu = (env, ctx) => {
  const cur = env.el.getSlideTransition();
  const type = cur?.type ?? "none";
  const set = (dir) => {
    env.el.setSlideTransition({ ...cur ?? { type }, dir });
    ctx.after();
  };
  const dirs = type === "split" ? [["out", L("Vertical Out", "Vertical para Fora", "Vertical hacia fuera")], ["in", L("Vertical In", "Vertical para Dentro", "Vertical hacia dentro")]] : [["u", L("From Bottom", "De Baixo", "Desde abajo")], ["l", L("From Right", "Da Direita", "Desde la derecha")], ["d", L("From Top", "De Cima", "Desde arriba")], ["r", L("From Left", "Da Esquerda", "Desde la izquierda")]];
  if (!["push", "wipe", "cover", "pull", "split"].includes(type)) return [{ label: L("No effect options for this transition", "Esta transi\xE7\xE3o n\xE3o tem op\xE7\xF5es de efeito", "Esta transici\xF3n no tiene opciones de efectos"), disabled: true }];
  return dirs.map(([d, label]) => ({ id: `transition:dir:${d}`, label, checked: (cur?.dir ?? defaultDir(type)) === d, onClick: () => set(d) }));
};
var speedMenu = (env, ctx) => {
  const cur = env.el.getSlideTransition();
  return [["fast", L("Fast", "R\xE1pida", "R\xE1pida")], ["med", L("Medium", "M\xE9dia", "Media")], ["slow", L("Slow", "Lenta", "Lenta")]].map(([s, label]) => ({
    id: `transition:speed:${s}`,
    label,
    checked: (cur?.speed ?? "fast") === s,
    disabled: !cur || cur.type === "none",
    onClick: () => {
      if (cur) env.el.setSlideTransition({ ...cur, speed: s });
      ctx.after();
    }
  }));
};
var transitionMenu = (env, ctx) => [
  ...TRANSITION_TYPES.map((tp) => `transition:${tp}`),
  "-",
  { id: "transition:dirMenu", label: L("Effect options", "Op\xE7\xF5es de efeito", "Opciones de efectos"), icon: "tune", submenu: () => directionMenu(env, ctx) },
  { id: "transition:speedMenu", label: L("Speed", "Velocidade", "Velocidad"), icon: ic("timer"), submenu: () => speedMenu(env, ctx) },
  "transition:onClick",
  "transition:after",
  "-",
  "transition:applyAll",
  "transition:preview"
];
var advanceWidget = (env) => ({
  id: "transition:afterField",
  widget: (ctx) => {
    const wrap = document.createElement("label");
    wrap.className = "uo-spin us-after";
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.dataset["a"] = "transition:afterCheck";
    const span = document.createElement("span");
    span.textContent = t(ctx, L("After:", "Ap\xF3s:", "Despu\xE9s de:"));
    const box = document.createElement("span");
    box.className = "uo-spin-box";
    const input = document.createElement("input");
    input.className = "uo-spin-in";
    input.inputMode = "decimal";
    input.style.width = "56px";
    input.dataset["a"] = "transition:afterSeconds";
    input.title = t(ctx, L("Advance the slide after this many seconds", "Avan\xE7ar o slide ap\xF3s estes segundos", "Avanzar la diapositiva despu\xE9s de estos segundos"));
    box.appendChild(input);
    const dec = ctx.registry.text({ en: ".", pt: ",", es: "," });
    const apply = (on, secs) => {
      const cur = env.el.getSlideTransition() ?? { type: "none" };
      const next = { ...cur };
      if (on) next.advanceAfterMs = Math.max(0, Math.round(secs * 1e3));
      else delete next.advanceAfterMs;
      env.el.setSlideTransition(next);
      ctx.after();
    };
    chk.addEventListener("change", () => apply(chk.checked, parseFloat(input.value.replace(",", ".")) || 0));
    input.addEventListener("change", () => {
      const v = parseFloat(input.value.replace(",", "."));
      if (!isNaN(v)) apply(true, v);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.dispatchEvent(new Event("change"));
      }
    });
    wrap.append(chk, span, box);
    return {
      el: wrap,
      sync: () => {
        const cur = env.el.getSlideTransition();
        const ms = cur?.advanceAfterMs;
        chk.checked = ms !== void 0;
        if (env.root.activeElement !== input) input.value = ms !== void 0 ? String(Math.round(ms / 10) / 100).replace(".", dec) : "";
        const ok = env.el.getSlideCount() > 0;
        chk.disabled = !ok;
        input.disabled = !ok;
      }
    };
  }
});
var themeMenu = (env, ctx) => [
  {
    id: "theme:page",
    label: L("Follow the page", "Seguir a p\xE1gina", "Seguir la p\xE1gina"),
    icon: "web_asset",
    checked: env.ctl.themeMode() === null,
    onClick: () => {
      env.ctl.setThemeMode(null);
      ctx.after();
    }
  },
  "-",
  ...[["auto", "Automatic", "Autom\xE1tico", "Autom\xE1tico", "brightness_auto"], ["light", "Light", "Claro", "Claro", "light_mode"], ["dark", "Dark", "Escuro", "Oscuro", "dark_mode"]].map(([m, en, pt, es, icon]) => ({
    id: `theme:${m}`,
    label: { en, pt, es },
    icon,
    checked: env.ctl.themeMode() === m,
    onClick: () => {
      env.ctl.setThemeMode(m);
      ctx.after();
    }
  }))
];

// src/chrome-layout.ts
function menus(env, ctx) {
  const sub = (label, icon, items, id) => ({ id, label, icon, submenu: items });
  return {
    download: sub(L("Download", "Baixar", "Descargar"), "download", () => ["export:pdf", "export:html", "export:md", "export:png"], "download"),
    zoom: sub(L("Zoom", "Zoom", "Zoom"), "zoom_in", () => zoomMenu(env), "zoomMenu"),
    theme: sub(L("Theme", "Tema", "Tema"), "contrast", () => themeMenu(env, ctx), "theme"),
    toolbar: sub(L("Toolbar", "Barra de ferramentas", "Barra de herramientas"), "toolbar", () => ["toolbar:compact", "toolbar:ribbon", "-", "statusbar"], "toolbar"),
    newLayout: sub(L("New slide with layout", "Novo slide com layout", "Nueva diapositiva con dise\xF1o"), ic("add_to_photos"), () => layoutMenu(env, ctx, "new"), "slide:newLayout"),
    layout: sub(L("Layout", "Layout", "Dise\xF1o"), ic("dashboard"), () => layoutMenu(env, ctx, "change"), "layout"),
    background: sub(L("Background", "Plano de fundo", "Fondo"), ic("wallpaper"), () => backgroundMenu(env, ctx), "background"),
    transition: sub(L("Transition", "Transi\xE7\xE3o", "Transici\xF3n"), ic("transition_fade"), () => transitionMenu(env, ctx), "transition"),
    shapes: sub(L("Shapes", "Formas", "Formas"), "shapes", () => shapesMenu(env, ctx), "shapes"),
    text: sub(L("Text", "Texto", "Texto"), "format_bold", () => ["bold", "italic", "underline", "strike", "-", "grow", "shrink"], "text"),
    color: sub(L("Font color", "Cor da fonte", "Color de fuente"), "format_color_text", () => fontColorMenu(env, ctx), "color"),
    align: sub(L("Align", "Alinhar", "Alinear"), "format_align_left", () => ["align:left", "align:center", "align:right", "align:justify"], "align"),
    fill: sub(L("Shape fill", "Preenchimento da forma", "Relleno de forma"), "format_color_fill", () => fillMenu(env, ctx), "fill"),
    outline: sub(L("Shape outline", "Contorno da forma", "Contorno de forma"), "border_color", () => outlineMenu(env, ctx), "outline"),
    arrange: sub(L("Arrange", "Organizar", "Organizar"), "flip_to_front", () => ["arrange:front", "arrange:forward", "arrange:backward", "arrange:back"], "arrange")
  };
}
var fileMenu = (m) => [
  "new",
  "open",
  "-",
  "save",
  "saveAs",
  m.download,
  "fontsInFile",
  "-",
  "print",
  "-",
  "properties"
];
var shapeSelected = (env) => () => env.el.getShapeInfo() !== null;
function compactLayout(env, ctx) {
  const m = menus(env, ctx);
  return {
    leading: leadingWidget(),
    title: titleWidget(env),
    trailing: [slideshowWidget(env)],
    menus: [
      { id: "file", label: L("File", "Arquivo", "Archivo"), items: () => fileMenu(m) },
      { id: "edit", label: L("Edit", "Editar", "Editar"), items: ["undo", "redo", "-", "cut", "copy", "paste", "delete", "-", "find", "replace"] },
      { id: "view", label: L("View", "Exibir", "Vista"), items: () => ["view:normal", "view:sorter", "view:reading", "-", "view:thumbnails", "view:notes", "statusbar", "-", m.zoom, "-", m.theme, m.toolbar] },
      { id: "insert", label: L("Insert", "Inserir", "Insertar"), items: () => ["slide:new", m.newLayout, "slide:duplicate", "-", "textbox", "image", m.shapes, "-", "link"] },
      { id: "format", label: L("Format", "Formatar", "Formato"), items: () => [m.text, m.color, m.align, "list:bullet", "list:number", "clear", "-", m.fill, m.outline, m.arrange, "shape:size"] },
      { id: "slide", label: L("Slide", "Slide", "Diapositiva"), items: () => ["slide:new", "slide:duplicate", "slide:delete", "slide:hide", "-", "slide:up", "slide:down", "-", m.layout, m.background, m.transition] },
      { id: "slideshow", label: L("Slide Show", "Apresenta\xE7\xE3o", "Presentaci\xF3n"), items: ["show:start", "show:current", "show:auto", "-", "show:setup", "slide:hide", "-", "animation:preview", "animation:pane"] },
      { id: "help", label: L("Help", "Ajuda", "Ayuda"), items: ["shortcuts", "about"] }
    ],
    groups: [
      { id: "tools", label: L("Tools", "Ferramentas", "Herramientas"), icon: "undo", prio: 4, items: ["undo", "redo", "print", zoomItem(env)] },
      { id: "slides", label: L("Slides", "Slides", "Diapositivas"), icon: ic("add_to_photos"), prio: 6, items: [
        { split: "slide:new", menu: () => layoutMenu(env, ctx, "new") },
        { menu: () => layoutMenu(env, ctx, "change"), id: "layout:menu", label: L("Layout", "Layout", "Dise\xF1o"), icon: ic("dashboard"), isEnabled: () => env.el.getSlideCount() > 0 }
      ] },
      { id: "insert", label: L("Insert", "Inserir", "Insertar"), icon: "text_fields", prio: 5, items: [
        "textbox",
        "image",
        { menu: () => shapesMenu(env, ctx), id: "shapes:menu", label: L("Shapes", "Formas", "Formas"), icon: "shapes" },
        "link"
      ] },
      { id: "font", label: L("Font", "Fonte", "Fuente"), icon: "font_download", prio: 8, items: [fontWidget(env)] },
      { id: "size", label: L("Font size", "Tamanho da fonte", "Tama\xF1o de fuente"), icon: "format_size", prio: 7, items: [sizeWidget(env, "steppers")] },
      { id: "format", label: L("Formatting", "Formata\xE7\xE3o", "Formato"), icon: "format_bold", prio: 9, items: [
        "bold",
        "italic",
        "underline",
        { menu: () => fontColorMenu(env, ctx), id: "color:menu", label: L("Font color", "Cor da fonte", "Color de fuente"), icon: "format_color_text", isEnabled: () => env.el.getTextFormat() !== null }
      ] },
      { id: "para", label: L("Paragraph", "Par\xE1grafo", "P\xE1rrafo"), icon: "format_align_left", prio: 6, items: [
        "align:left",
        "align:center",
        "align:right",
        "align:justify",
        "list:bullet",
        "list:number",
        "clear"
      ] },
      { id: "shape", label: L("Shape", "Forma", "Forma"), icon: "format_shapes", prio: 3, items: [
        { menu: () => fillMenu(env, ctx), id: "fill:menu", label: L("Shape fill", "Preenchimento da forma", "Relleno de forma"), icon: "format_color_fill", isEnabled: shapeSelected(env) },
        { menu: () => outlineMenu(env, ctx), id: "outline:menu", label: L("Shape outline", "Contorno da forma", "Contorno de forma"), icon: "border_color", isEnabled: shapeSelected(env) },
        { menu: () => ["arrange:front", "arrange:forward", "arrange:backward", "arrange:back"], id: "arrange:menu", label: L("Arrange", "Organizar", "Organizar"), icon: "flip_to_front", isEnabled: shapeSelected(env) }
      ] },
      { id: "motion", label: L("Transitions and animations", "Transi\xE7\xF5es e anima\xE7\xF5es", "Transiciones y animaciones"), icon: ic("transition_fade"), prio: 2, items: [
        { menu: () => transitionMenu(env, ctx), id: "transition:menu", label: L("Transition", "Transi\xE7\xE3o", "Transici\xF3n"), icon: ic("transition_fade"), isEnabled: () => env.el.getSlideCount() > 0 },
        "animation:preview"
      ] },
      { id: "extras", label: L("More tools", "Mais ferramentas", "M\xE1s herramientas"), icon: "more_horiz", prio: 0, items: [
        "strike",
        "grow",
        "shrink",
        "slide:hide",
        "find",
        "view:notes"
      ] }
    ]
  };
}
var large = (cmd) => ({ cmd, size: "large" });
function ribbonLayout(env, ctx) {
  const m = menus(env, ctx);
  const deck = () => env.el.getSlideCount() > 0;
  return {
    qat: ["save", "undo", "redo", "show:start"],
    title: titleWidget(env),
    trailing: [slideshowWidget(env)],
    tabs: [
      { id: "file", label: L("File", "Arquivo", "Archivo"), groups: [], menu: () => fileMenu(m) },
      {
        id: "home",
        label: L("Home", "P\xE1gina Inicial", "Inicio"),
        groups: [
          { id: "clipboard", label: L("Clipboard", "\xC1rea de Transfer\xEAncia", "Portapapeles"), icon: "content_paste", prio: 3, cells: [
            large("paste"),
            { rows: [[{ cmd: "cut", label: true }], [{ cmd: "copy", label: true }], [{ cmd: "delete", label: true }]] }
          ] },
          { id: "slides", label: L("Slides", "Slides", "Diapositivas"), icon: ic("add_to_photos"), prio: 7, cells: [
            { split: "slide:new", size: "large", menu: () => layoutMenu(env, ctx, "new") },
            { rows: [
              [{ menu: () => layoutMenu(env, ctx, "change"), id: "layout:menu", label: L("Layout", "Layout", "Dise\xF1o"), icon: ic("dashboard"), showLabel: true, isEnabled: deck }],
              [{ cmd: "slide:duplicate", label: true }],
              [{ cmd: "slide:hide", label: true }]
            ] }
          ] },
          { id: "font", label: L("Font", "Fonte", "Fuente"), icon: "text_format", prio: 8, cells: [
            { rows: [
              [fontWidget(env, 140), sizeWidget(env, "dropdown"), "grow", "shrink", "clear"],
              [
                "bold",
                "italic",
                "underline",
                "strike",
                { menu: () => fontColorMenu(env, ctx), id: "color:menu", label: L("Font color", "Cor da fonte", "Color de fuente"), icon: "format_color_text", isEnabled: () => env.el.getTextFormat() !== null }
              ]
            ] }
          ] },
          { id: "paragraph", label: L("Paragraph", "Par\xE1grafo", "P\xE1rrafo"), icon: "format_align_left", prio: 7, cells: [
            { rows: [["list:bullet", "list:number"], ["align:left", "align:center", "align:right", "align:justify"]] }
          ] },
          { id: "drawing", label: L("Drawing", "Desenho", "Dibujo"), icon: "shapes", prio: 5, cells: [
            { menu: () => shapesMenu(env, ctx), id: "shapes:menu", label: L("Shapes", "Formas", "Formas"), icon: "shapes", size: "large" },
            { menu: () => ["arrange:front", "arrange:forward", "arrange:backward", "arrange:back"], id: "arrange:menu", label: L("Arrange", "Organizar", "Organizar"), icon: "flip_to_front", size: "large", isEnabled: shapeSelected(env) },
            { rows: [
              [{ menu: () => fillMenu(env, ctx), id: "fill:menu", label: L("Shape Fill", "Preenchimento da Forma", "Relleno de forma"), icon: "format_color_fill", showLabel: true, isEnabled: shapeSelected(env) }],
              [{ menu: () => outlineMenu(env, ctx), id: "outline:menu", label: L("Shape Outline", "Contorno da Forma", "Contorno de forma"), icon: "border_color", showLabel: true, isEnabled: shapeSelected(env) }]
            ] }
          ] },
          { id: "editing", label: L("Editing", "Edi\xE7\xE3o", "Edici\xF3n"), icon: "search", prio: 4, cells: [
            { rows: [[{ cmd: "find", label: true }], [{ cmd: "replace", label: true }]] }
          ] }
        ]
      },
      {
        id: "insert",
        label: L("Insert", "Inserir", "Insertar"),
        groups: [
          { id: "slides", label: L("Slides", "Slides", "Diapositivas"), icon: ic("add_to_photos"), prio: 6, cells: [
            { split: "slide:new", size: "large", menu: () => layoutMenu(env, ctx, "new") },
            large("slide:duplicate")
          ] },
          { id: "images", label: L("Images", "Imagens", "Im\xE1genes"), icon: "image", prio: 6, cells: [large("image")] },
          { id: "illustrations", label: L("Illustrations", "Ilustra\xE7\xF5es", "Ilustraciones"), icon: "shapes", prio: 5, cells: [
            { menu: () => shapesMenu(env, ctx), id: "shapes:menu", label: L("Shapes", "Formas", "Formas"), icon: "shapes", size: "large" }
          ] },
          { id: "links", label: L("Links", "Links", "V\xEDnculos"), icon: "link", prio: 4, cells: [large("link")] },
          { id: "text", label: L("Text", "Texto", "Texto"), icon: "text_fields", prio: 5, cells: [large("textbox")] }
        ]
      },
      {
        id: "design",
        label: L("Design", "Design", "Dise\xF1o"),
        groups: [
          { id: "customize", label: L("Customize", "Personalizar", "Personalizar"), icon: ic("wallpaper"), prio: 4, cells: [
            { menu: () => backgroundMenu(env, ctx), id: "background:menu", label: L("Format Background", "Formatar Plano de Fundo", "Formato del fondo"), icon: ic("wallpaper"), size: "large", isEnabled: deck },
            { menu: () => layoutMenu(env, ctx, "change"), id: "layout:menu", label: L("Layout", "Layout", "Dise\xF1o"), icon: ic("dashboard"), size: "large", isEnabled: deck }
          ] }
        ]
      },
      {
        id: "transitions",
        label: L("Transitions", "Transi\xE7\xF5es", "Transiciones"),
        groups: [
          { id: "preview", label: L("Preview", "Visualizar", "Vista previa"), icon: ic("preview"), prio: 5, cells: [large("transition:preview")] },
          { id: "gallery", label: L("Transition to This Slide", "Transi\xE7\xE3o para Este Slide", "Transici\xF3n a esta diapositiva"), icon: ic("transition_fade"), prio: 6, cells: [
            { gallery: transitionGallery(env, ctx) },
            { menu: () => directionMenu(env, ctx), id: "transition:dirMenu", label: L("Effect Options", "Op\xE7\xF5es de Efeito", "Opciones de efectos"), icon: "tune", size: "large", isEnabled: deck }
          ] },
          { id: "timing", label: L("Timing", "Intervalo", "Intervalos"), icon: ic("timer"), prio: 4, cells: [
            { rows: [
              [{ menu: () => speedMenu(env, ctx), id: "transition:speedMenu", label: L("Speed", "Velocidade", "Velocidad"), icon: ic("timer"), showLabel: true, isEnabled: deck }],
              [{ cmd: "transition:applyAll", label: true }]
            ] },
            { rows: [[{ cmd: "transition:onClick", label: true }], [advanceWidget(env)]] }
          ] }
        ]
      },
      {
        // o editor visualiza as animações do arquivo; criar/editar animações não existe (ainda)
        id: "animations",
        label: L("Animations", "Anima\xE7\xF5es", "Animaciones"),
        groups: [
          { id: "preview", label: L("Preview", "Visualizar", "Vista previa"), icon: ic("preview"), prio: 5, cells: [large("animation:preview")] },
          { id: "advanced", label: L("Advanced Animation", "Anima\xE7\xE3o Avan\xE7ada", "Animaci\xF3n avanzada"), icon: ic("auto_awesome_motion"), prio: 4, cells: [large("animation:pane")] }
        ]
      },
      {
        id: "slideshow",
        label: L("Slide Show", "Apresenta\xE7\xE3o de Slides", "Presentaci\xF3n con diapositivas"),
        groups: [
          { id: "start", label: L("Start Slide Show", "Iniciar Apresenta\xE7\xE3o de Slides", "Iniciar presentaci\xF3n con diapositivas"), icon: ic("slideshow"), prio: 6, cells: [
            large("show:start"),
            large("show:current"),
            large("show:auto")
          ] },
          { id: "setup", label: L("Set Up", "Configurar", "Configurar"), icon: "settings", prio: 5, cells: [large("show:setup"), large("slide:hide")] }
        ]
      },
      {
        id: "view",
        label: L("View", "Exibir", "Vista"),
        groups: [
          { id: "views", label: L("Presentation Views", "Modos de Exibi\xE7\xE3o de Apresenta\xE7\xE3o", "Vistas de presentaci\xF3n"), icon: "view_sidebar", prio: 6, cells: [
            large("view:normal"),
            large("view:sorter"),
            large("view:reading")
          ] },
          { id: "show", label: L("Show", "Mostrar", "Mostrar"), icon: "visibility", prio: 4, cells: [
            { rows: [[{ cmd: "view:thumbnails", label: true }], [{ cmd: "view:notes", label: true }], [{ cmd: "statusbar", label: true }]] }
          ] },
          { id: "zoom", label: L("Zoom", "Zoom", "Zoom"), icon: "zoom_in", prio: 5, cells: [
            { menu: () => zoomMenu(env), id: "zoom:menu", label: L("Zoom", "Zoom", "Zoom"), icon: "zoom_in", size: "large" },
            large("zoomfit"),
            { rows: [["zoomin"], ["zoomout"], ["zoom100"]] }
          ] },
          { id: "appearance", label: L("Appearance", "Apar\xEAncia", "Apariencia"), icon: "contrast", prio: 2, cells: [
            { menu: () => themeMenu(env, ctx), id: "theme:menu", label: L("Theme", "Tema", "Tema"), icon: "contrast", size: "large" },
            { menu: () => ["toolbar:compact", "toolbar:ribbon"], id: "toolbarMode", label: L("Toolbar", "Barra", "Barra"), icon: "toolbar", size: "large" }
          ] }
        ]
      },
      {
        id: "shape-format",
        label: L("Shape Format", "Formato da Forma", "Formato de forma"),
        contextual: shapeSelected(env),
        groups: [
          { id: "styles", label: L("Shape Styles", "Estilos de Forma", "Estilos de forma"), icon: "format_color_fill", prio: 5, cells: [
            { menu: () => fillMenu(env, ctx), id: "fill:menu", label: L("Shape Fill", "Preenchimento da Forma", "Relleno de forma"), icon: "format_color_fill", size: "large" },
            { menu: () => outlineMenu(env, ctx), id: "outline:menu", label: L("Shape Outline", "Contorno da Forma", "Contorno de forma"), icon: "border_color", size: "large" }
          ] },
          { id: "arrange", label: L("Arrange", "Organizar", "Organizar"), icon: "flip_to_front", prio: 4, cells: [
            { rows: [[{ cmd: "arrange:front", label: true }], [{ cmd: "arrange:back", label: true }]] },
            { rows: [[{ cmd: "arrange:forward", label: true }], [{ cmd: "arrange:backward", label: true }]] }
          ] },
          { id: "size", label: L("Size", "Tamanho", "Tama\xF1o"), icon: "aspect_ratio", prio: 4, cells: [large("shape:size"), large("delete")] }
        ]
      }
    ]
  };
}

// src/chrome-panels.ts
function slideContextMenu(env, ctx) {
  return [
    "slide:new",
    "slide:duplicate",
    "slide:delete",
    "slide:hide",
    "-",
    { id: "layout:ctx", label: L("Layout", "Layout", "Dise\xF1o"), icon: ic("dashboard"), submenu: () => layoutMenu(env, ctx, "change") },
    { id: "background:ctx", label: L("Background", "Plano de fundo", "Fondo"), icon: ic("wallpaper"), submenu: () => backgroundMenu(env, ctx) },
    { id: "transition:ctx", label: L("Transition", "Transi\xE7\xE3o", "Transici\xF3n"), icon: ic("transition_fade"), submenu: () => transitionMenu(env, ctx) },
    "-",
    "slide:up",
    "slide:down"
  ];
}
var SlideList = class {
  constructor(env, ctx, mode, labels) {
    this.env = env;
    this.ctx = ctx;
    this.mode = mode;
    this.labels = labels;
    const el = this.el = document.createElement("div");
    el.className = mode === "pane" ? "us-thumbs" : "us-sorter";
    el.setAttribute("part", mode === "pane" ? "thumbnails" : "sorter");
    el.setAttribute("role", "listbox");
    el.setAttribute("aria-label", ctx.registry.text(mode === "pane" ? L("Slides", "Slides", "Diapositivas") : L("Slide Sorter", "Classifica\xE7\xE3o de Slides", "Clasificador de diapositivas")));
    el.tabIndex = 0;
    if (typeof IntersectionObserver !== "undefined") {
      this.io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          const i = Number(e.target.dataset["i"]);
          if (e.isIntersecting) this.visible.add(i);
          else this.visible.delete(i);
        }
        this.schedule();
      }, { root: el, rootMargin: "200px 0px" });
    }
    el.addEventListener("keydown", this.onKey);
    el.addEventListener("contextmenu", (e) => {
      const item = e.target.closest(".us-slide");
      if (!item) return;
      e.preventDefault();
      const i = Number(item.dataset["i"]);
      if (i !== this.env.el.getSlideIndex()) this.env.el.selectSlide(i);
      openMenu(slideContextMenu(this.env, this.ctx), { x: e.clientX, y: e.clientY }, { lang: this.ctx.lang, registry: this.ctx.registry, layer: this.ctx.layer, onClose: () => this.ctx.after() });
    });
  }
  env;
  ctx;
  mode;
  labels;
  el;
  items = [];
  visible = /* @__PURE__ */ new Set();
  dirty = /* @__PURE__ */ new Set();
  io = null;
  dragFrom = -1;
  raf = 0;
  /** Remonta os itens quando o número de slides muda; senão só o estado. */
  render() {
    const el = this.env.el;
    const n = el.getSlideCount();
    if (n !== this.items.length) {
      this.io?.disconnect();
      this.visible.clear();
      this.el.replaceChildren();
      this.items = [];
      for (let i = 0; i < n; i++) this.items.push(this.makeItem(i));
      this.el.append(...this.items);
      if (!this.io) for (let i = 0; i < n; i++) this.visible.add(i);
      for (const it of this.items) this.io?.observe(it);
      if (!n) {
        const empty = document.createElement("div");
        empty.className = "us-thumbs-empty";
        empty.textContent = this.labels.noSlides;
        this.el.appendChild(empty);
      }
    }
    this.invalidate();
    this.syncState();
  }
  makeItem(i) {
    const it = document.createElement("div");
    it.className = "us-slide";
    it.dataset["i"] = String(i);
    it.setAttribute("role", "option");
    it.draggable = true;
    const num = document.createElement("span");
    num.className = "us-num";
    num.textContent = String(i + 1);
    const frame = document.createElement("div");
    frame.className = "us-frame";
    const c = document.createElement("canvas");
    frame.appendChild(c);
    const mark = document.createElement("span");
    mark.className = "us-hidden-mark";
    mark.innerHTML = symbol("visibility_off");
    frame.appendChild(mark);
    it.append(num, frame);
    it.addEventListener("click", () => {
      this.env.el.selectSlide(i);
      this.el.focus();
      this.ctx.after();
    });
    it.addEventListener("dblclick", () => {
      if (this.mode === "grid") this.env.ctl.setView("normal");
    });
    it.addEventListener("dragstart", (e) => {
      this.dragFrom = i;
      e.dataTransfer?.setData("text/plain", `slide:${i}`);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      it.classList.add("us-dragging");
    });
    it.addEventListener("dragend", () => {
      this.dragFrom = -1;
      it.classList.remove("us-dragging");
      this.clearDrop();
    });
    it.addEventListener("dragover", (e) => {
      if (this.dragFrom < 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.clearDrop();
      const r = it.getBoundingClientRect();
      const after = this.mode === "pane" ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
      it.classList.add(after ? "us-drop-after" : "us-drop-before");
    });
    it.addEventListener("drop", (e) => {
      if (this.dragFrom < 0) return;
      e.preventDefault();
      e.stopPropagation();
      const after = it.classList.contains("us-drop-after");
      this.clearDrop();
      let to = i + (after ? 1 : 0);
      if (to > this.dragFrom) to--;
      const from = this.dragFrom;
      this.dragFrom = -1;
      if (to !== from) {
        this.env.el.moveSlide(from, to);
        this.ctx.after();
      }
    });
    return it;
  }
  clearDrop() {
    for (const x of this.el.querySelectorAll(".us-drop-before, .us-drop-after")) x.classList.remove("us-drop-before", "us-drop-after");
  }
  /** Estado (atual, oculto, proporção) sem repintar. */
  syncState() {
    const el = this.env.el;
    const cur = el.getSlideIndex();
    const aspect = el.getSlideAspect();
    this.items.forEach((it, i) => {
      const on = i === cur;
      it.classList.toggle("uo-on", on);
      it.setAttribute("aria-selected", String(on));
      it.classList.toggle("us-is-hidden", el.isSlideHidden(i));
      const frame = it.querySelector(".us-frame");
      if (frame) frame.style.aspectRatio = String(aspect);
    });
  }
  /** O slide atual entra no campo de visão da lista. */
  reveal() {
    const it = this.items[this.env.el.getSlideIndex()];
    if (!it || !this.el.isConnected) return;
    const r = it.getBoundingClientRect(), box = this.el.getBoundingClientRect();
    if (r.top < box.top) this.el.scrollTop -= box.top - r.top + 8;
    else if (r.bottom > box.bottom) this.el.scrollTop += r.bottom - box.bottom + 8;
  }
  /** Marca miniaturas para repintar (todas, ou só `i`). */
  invalidate(i) {
    if (i === void 0) for (let k = 0; k < this.items.length; k++) this.dirty.add(k);
    else this.dirty.add(i);
    this.schedule();
  }
  schedule() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.paint();
    });
  }
  paint() {
    if (!this.el.isConnected || this.el.hidden) return;
    for (const i of [...this.dirty]) {
      if (!this.visible.has(i)) continue;
      const c = this.items[i]?.querySelector("canvas");
      if (c && c.clientWidth > 0) {
        this.env.el.renderThumbnail(i, c);
        this.dirty.delete(i);
      }
    }
  }
  onKey = (e) => {
    const el = this.env.el;
    const n = el.getSlideCount();
    const cur = el.getSlideIndex();
    const cols = this.mode === "grid" ? Math.max(1, Math.round(this.el.clientWidth / 240)) : 1;
    const go = (i) => {
      e.preventDefault();
      e.stopPropagation();
      el.selectSlide(Math.max(0, Math.min(n - 1, i)));
      this.reveal();
      this.ctx.after();
    };
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case "ArrowUp":
        go(cur - cols);
        break;
      case "ArrowDown":
        go(cur + cols);
        break;
      case "ArrowLeft":
        if (this.mode === "grid") go(cur - 1);
        break;
      case "ArrowRight":
        if (this.mode === "grid") go(cur + 1);
        break;
      case "Home":
        go(0);
        break;
      case "End":
        go(n - 1);
        break;
      case "PageUp":
        go(cur - 5 * cols);
        break;
      case "PageDown":
        go(cur + 5 * cols);
        break;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        e.stopPropagation();
        void this.ctx.registry.run("slide:delete");
        break;
      case "Enter":
        e.preventDefault();
        e.stopPropagation();
        if (this.mode === "grid") this.env.ctl.setView("normal");
        else void this.ctx.registry.run("slide:new");
        break;
      default:
    }
  };
  destroy() {
    this.io?.disconnect();
    cancelAnimationFrame(this.raf);
    this.el.remove();
  }
};
var NotesPane = class {
  constructor(env, labels) {
    this.env = env;
    this.labels = labels;
    const el = this.el = document.createElement("div");
    el.className = "us-notes";
    el.setAttribute("part", "notes");
    const grip = document.createElement("div");
    grip.className = "us-notes-grip";
    grip.setAttribute("role", "separator");
    grip.setAttribute("aria-orientation", "horizontal");
    this.area = document.createElement("textarea");
    this.area.className = "us-notes-text";
    this.area.dataset["a"] = "notes";
    this.area.spellcheck = true;
    this.area.setAttribute("aria-label", labels.notesPlaceholder);
    this.area.addEventListener("input", () => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.commit(), 800);
      this.onPendingChange?.(this.index >= 0 && this.area.value !== this.env.el.getSlideNotes(this.index));
    });
    this.area.addEventListener("blur", () => this.commit());
    el.append(grip, this.area);
    grip.addEventListener("pointerdown", (e) => {
      const host = this.env.el;
      const start = e.clientY, h0 = el.getBoundingClientRect().height;
      const move = (ev) => {
        const h = Math.max(48, Math.min(host.clientHeight * 0.6, h0 - (ev.clientY - start)));
        host.style.setProperty("--us-notes-height", `${Math.round(h)}px`);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      e.preventDefault();
    });
  }
  env;
  labels;
  el;
  area;
  index = -1;
  timer = 0;
  /** Texto digitado e ainda não gravado no documento (o app avisa o host para não fechar sem perguntar). */
  onPendingChange = null;
  /** Grava o que mudou no slide em que o texto foi escrito. */
  commit() {
    window.clearTimeout(this.timer);
    if (this.index < 0 || this.area.readOnly) return;
    if (this.area.value !== this.env.el.getSlideNotes(this.index)) this.env.el.setSlideNotes(this.area.value, this.index);
    this.onPendingChange?.(false);
  }
  sync() {
    const el = this.env.el;
    const i = el.getSlideIndex();
    if (i !== this.index) {
      this.commit();
      this.index = i;
      this.area.value = el.getSlideCount() ? el.getSlideNotes(i) : "";
    } else if (this.env.root.activeElement !== this.area) {
      const v = el.getSlideCount() ? el.getSlideNotes(i) : "";
      if (this.area.value !== v) this.area.value = v;
    }
    const editable = el.getSlideCount() > 0 && el.canEditNotes(i);
    this.area.readOnly = !editable;
    this.area.placeholder = editable ? this.labels.notesPlaceholder : "";
  }
  destroy() {
    this.commit();
    this.el.remove();
  }
};
var EFFECT_NAMES = {
  entr: {
    1: L("Appear", "Aparecer", "Aparecer"),
    2: L("Fly In", "Surgir", "Desplazar hacia dentro"),
    3: L("Blinds", "Persianas", "Persianas"),
    4: L("Box", "Caixa", "Cuadro"),
    5: L("Checkerboard", "Quadriculado", "Cuadros bicolores"),
    6: L("Circle", "C\xEDrculo", "C\xEDrculo"),
    8: L("Diamond", "Losango", "Rombo"),
    9: L("Dissolve In", "Dissolver", "Disolver hacia dentro"),
    10: L("Fade", "Esmaecer", "Desvanecer"),
    13: L("Plus", "Sinal de Adi\xE7\xE3o", "Signo m\xE1s"),
    14: L("Random Bars", "Barras Aleat\xF3rias", "Barras aleatorias"),
    16: L("Split", "Dividir", "Divisi\xF3n"),
    18: L("Strips", "Faixas", "Franjas"),
    20: L("Wedge", "Cunha", "Cu\xF1a"),
    21: L("Wheel", "Roda", "Rueda"),
    22: L("Wipe", "Revelar", "Barrido"),
    23: L("Zoom", "Zoom", "Zoom"),
    26: L("Bounce", "Saltar", "Rebote"),
    30: L("Float In", "Flutuar para Dentro", "Flotar hacia dentro"),
    31: L("Grow & Turn", "Aumentar e Girar", "Aumentar y girar"),
    37: L("Rise Up", "Subir", "Elevar"),
    42: L("Ascend", "Ascender", "Ascender"),
    47: L("Descend", "Descender", "Descender"),
    53: L("Fade Zoom", "Zoom Esmaecido", "Zoom con desvanecimiento"),
    55: L("Expand", "Expandir", "Expandir")
  },
  exit: {
    1: L("Disappear", "Desaparecer", "Desaparecer"),
    2: L("Fly Out", "Sair Voando", "Desplazar hacia fuera"),
    9: L("Dissolve Out", "Dissolver", "Disolver hacia fuera"),
    10: L("Fade", "Esmaecer", "Desvanecer"),
    16: L("Split", "Dividir", "Divisi\xF3n"),
    21: L("Wheel", "Roda", "Rueda"),
    22: L("Wipe", "Revelar", "Barrido"),
    23: L("Zoom", "Zoom", "Zoom"),
    26: L("Bounce", "Saltar", "Rebote"),
    30: L("Float Out", "Flutuar para Fora", "Flotar hacia fuera")
  },
  emph: {
    1: L("Fill Color", "Cor de Preenchimento", "Color de relleno"),
    3: L("Font Color", "Cor da Fonte", "Color de fuente"),
    6: L("Grow/Shrink", "Aumentar/Diminuir", "Aumentar/disminuir"),
    7: L("Line Color", "Cor da Linha", "Color de l\xEDnea"),
    8: L("Spin", "Girar", "Girar"),
    9: L("Transparency", "Transpar\xEAncia", "Transparencia"),
    26: L("Pulse", "Pulsar", "Impulso"),
    27: L("Color Pulse", "Pulso Colorido", "Pulso de color"),
    32: L("Teeter", "Balan\xE7ar", "Balancear"),
    35: L("Blink", "Piscar", "Parpadear"),
    36: L("Wave", "Onda", "Onda")
  }
};
var CLASS_NAMES = {
  entr: L("Entrance", "Entrada", "Entrada"),
  exit: L("Exit", "Sa\xEDda", "Salir"),
  emph: L("Emphasis", "\xCAnfase", "\xC9nfasis"),
  path: L("Motion path", "Trajet\xF3ria", "Trayectoria de la animaci\xF3n"),
  verb: L("Action", "A\xE7\xE3o", "Acci\xF3n"),
  mediacall: L("Media", "M\xEDdia", "Multimedia")
};
var AnimationPane = class {
  constructor(env, ctx, frame) {
    this.env = env;
    this.ctx = ctx;
    this.frame = frame;
  }
  env;
  ctx;
  frame;
  pane = null;
  list = null;
  get isOpen() {
    return !!this.pane?.open;
  }
  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }
  open() {
    const body = document.createElement("div");
    body.className = "us-anim";
    const play = document.createElement("button");
    play.type = "button";
    play.className = "uo-pill us-anim-play";
    play.dataset["a"] = "animation:play";
    play.innerHTML = `${symbol(ic("play_arrow"))}<span>${this.ctx.registry.text(L("Play", "Reproduzir", "Reproducir"))}</span>`;
    play.addEventListener("click", () => {
      void this.ctx.registry.run("animation:preview");
    });
    const note = document.createElement("p");
    note.className = "us-anim-note";
    note.textContent = this.ctx.registry.text(L(
      "Animations from the file, as they play in the slide show (editing animations is not available).",
      "As anima\xE7\xF5es do arquivo, como tocam na apresenta\xE7\xE3o (a edi\xE7\xE3o de anima\xE7\xF5es n\xE3o est\xE1 dispon\xEDvel).",
      "Animaciones del archivo, tal como se reproducen en la presentaci\xF3n (la edici\xF3n de animaciones no est\xE1 disponible)."
    ));
    this.list = document.createElement("ol");
    this.list.className = "us-anim-list";
    body.append(play, this.list, note);
    this.pane = openPane({
      id: "us-animation",
      title: L("Animation Pane", "Painel de Anima\xE7\xE3o", "Panel de animaci\xF3n"),
      lang: this.ctx.lang,
      layer: this.ctx.layer,
      frame: this.frame,
      dock: "right",
      width: 280,
      body,
      onClose: () => {
        this.pane = null;
        this.ctx.after();
      }
    });
    this.sync();
  }
  close() {
    this.pane?.close();
    this.pane = null;
  }
  place() {
    this.pane?.place();
  }
  sync() {
    if (!this.pane || !this.list) return;
    const anims = this.env.el.getSlideAnimations();
    this.list.replaceChildren();
    if (!anims.length) {
      const li = document.createElement("li");
      li.className = "us-anim-empty";
      li.textContent = this.ctx.registry.text(L("This slide has no animations", "Este slide n\xE3o tem anima\xE7\xF5es", "Esta diapositiva no tiene animaciones"));
      this.list.appendChild(li);
      return;
    }
    for (const a of anims) {
      const li = document.createElement("li");
      li.className = `us-anim-item us-anim-${a.presetClass}`;
      const step = document.createElement("span");
      step.className = "us-anim-step";
      step.textContent = a.trigger === "click" ? String(a.step + 1) : "";
      step.title = this.ctx.registry.text(a.trigger === "click" ? L("On click", "Ao clicar", "Al hacer clic") : a.trigger === "with" ? L("With previous", "Com o anterior", "Con la anterior") : L("After previous", "Ap\xF3s o anterior", "Despu\xE9s de la anterior"));
      const icon = document.createElement("span");
      icon.className = "us-anim-kind";
      icon.innerHTML = symbol(a.trigger === "click" ? ic("ads_click") : a.trigger === "with" ? "link" : ic("timer"));
      const name = document.createElement("span");
      name.className = "us-anim-name";
      const effect = EFFECT_NAMES[a.presetClass]?.[a.presetId] ?? CLASS_NAMES[a.presetClass] ?? L(a.presetClass, a.presetClass, a.presetClass);
      name.textContent = `${this.ctx.registry.text(effect)} \u2014 ${a.shapeName ?? (a.shapeId ? `#${a.shapeId}` : "")}`;
      li.title = `${this.ctx.registry.text(CLASS_NAMES[a.presetClass] ?? L(a.presetClass, a.presetClass, a.presetClass))} \xB7 ${a.durMs < 0 ? "\u221E" : `${(a.durMs / 1e3).toFixed(2)} s`}`;
      li.append(step, icon, name);
      this.list.appendChild(li);
    }
  }
  destroy() {
    this.close();
  }
};
var StatusBar = class {
  constructor(env, container, ctx, labels) {
    this.env = env;
    this.ctx = ctx;
    this.labels = labels;
    const bar = document.createElement("div");
    bar.className = "us-status-bar";
    bar.setAttribute("part", "statusbar");
    this.status = document.createElement("button");
    this.status.type = "button";
    this.status.className = "uo-btn us-status";
    this.status.dataset["a"] = "status";
    this.status.setAttribute("role", "status");
    this.status.addEventListener("mousedown", (e) => e.preventDefault());
    this.status.addEventListener("click", (e) => {
      e.stopPropagation();
      const el = this.env.el;
      toggleMenu(this.status, () => Array.from({ length: el.getSlideCount() }, (_, i) => ({
        id: `goto:${i}`,
        label: `${i + 1}`,
        checked: i === el.getSlideIndex(),
        onClick: () => {
          el.selectSlide(i);
          ctx.after();
        }
      })), ctx);
    });
    const sp = document.createElement("span");
    sp.className = "uo-spacer";
    bar.append(this.status, sp);
    const add = (id, into) => {
      const r = renderItem(id, ctx);
      into.appendChild(r.el);
      this.items.push(r);
    };
    add("view:notes", bar);
    const views = document.createElement("span");
    views.className = "us-views";
    for (const id of ["view:normal", "view:sorter", "view:reading", "show:current"]) add(id, views);
    bar.appendChild(views);
    add("zoomout", bar);
    this.slider = document.createElement("input");
    this.slider.type = "range";
    this.slider.min = "10";
    this.slider.max = "400";
    this.slider.step = "1";
    this.slider.className = "us-zoom-slider";
    this.slider.dataset["a"] = "zoom:slider";
    this.slider.title = ctx.registry.text(L("Zoom (Ctrl+wheel on the slide)", "Zoom (Ctrl+roda sobre o slide)", "Zoom (Ctrl+rueda sobre la diapositiva)"));
    this.slider.addEventListener("input", () => this.env.el.setZoom(Number(this.slider.value) / 100));
    this.slider.addEventListener("change", () => ctx.after());
    bar.appendChild(this.slider);
    add("zoomin", bar);
    const pct = document.createElement("button");
    pct.type = "button";
    pct.className = "uo-btn us-zoom-pct";
    pct.dataset["a"] = "zoom";
    pct.title = ctx.registry.text(L("Zoom", "Zoom", "Zoom"));
    pct.addEventListener("mousedown", (e) => e.preventDefault());
    pct.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(pct, () => ["zoomfit", "-", ...ZOOMS.map((z) => ({
        label: `${z}%`,
        checked: !this.env.el.isZoomFit() && Math.round(this.env.el.getZoom() * 100) === z,
        onClick: () => {
          this.env.el.setZoom(z / 100);
          ctx.after();
        }
      }))], ctx);
    });
    this.items.push({ el: pct, visible: () => true, sync: () => {
      pct.textContent = `${Math.round(this.env.el.getZoom() * 100)}%`;
    } });
    bar.appendChild(pct);
    add("zoomfit", bar);
    container.appendChild(bar);
  }
  env;
  ctx;
  labels;
  status;
  slider;
  items = [];
  flashTimer = 0;
  flashing = false;
  flash(msg) {
    window.clearTimeout(this.flashTimer);
    if (!msg) {
      this.flashing = false;
      this.sync();
      return;
    }
    this.flashing = true;
    this.status.textContent = msg;
    this.flashTimer = window.setTimeout(() => {
      this.flashing = false;
      this.sync();
    }, 3200);
  }
  sync() {
    const el = this.env.el;
    if (!this.flashing) {
      const n = el.getSlideCount();
      const i = el.getSlideIndex();
      this.status.textContent = n ? this.labels.slideOf(i + 1, n) + (el.isSlideHidden(i) ? ` \xB7 ${this.labels.hidden}` : "") : this.labels.noSlides;
    }
    this.status.disabled = !el.getSlideCount();
    for (const r of this.items) r.sync();
    if (this.env.root.activeElement !== this.slider) this.slider.value = String(Math.round(el.getZoom() * 100));
  }
};

// src/chrome-dialogs.ts
var tx = (lang, l) => l[lang];
function field(label, input) {
  const box = document.createElement("label");
  box.className = "uo-field";
  const s = document.createElement("span");
  s.textContent = label;
  box.append(s, input);
  return box;
}
function textInput(value, name) {
  const i = document.createElement("input");
  i.type = "text";
  i.name = name;
  i.value = value;
  i.spellcheck = false;
  return i;
}
function check(label, checked, name) {
  const el = document.createElement("label");
  el.className = "uo-check";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.name = name;
  input.checked = checked;
  const s = document.createElement("span");
  s.textContent = label;
  el.append(input, s);
  return { el, input };
}
var FindDialog = class {
  constructor(env) {
    this.env = env;
  }
  env;
  handle = null;
  query;
  repl;
  replRow;
  matchCase;
  msg;
  hits = [];
  pos = -1;
  /** Substituir só aparece no modo Substituir (Ctrl+H); Localizar (Ctrl+F) mostra só Localizar Próxima. */
  syncReplace() {
    for (const b of this.handle?.el.querySelectorAll(".uo-dialog-actions .uo-pill") ?? []) {
      const id = b.dataset["action"];
      if (id === "replace" || id === "replaceAll") b.hidden = this.replRow.hidden;
    }
  }
  open(replace) {
    if (this.handle) {
      this.replRow.hidden = !replace;
      this.syncReplace();
      this.query.focus();
      this.query.select();
      return;
    }
    const { lang } = this.env;
    const T = (l) => tx(lang, l);
    const body = document.createElement("div");
    body.className = "us-find";
    this.query = textInput("", "find");
    this.repl = textInput("", "replace");
    this.replRow = field(T(L("Replace with", "Substituir por", "Reemplazar con")), this.repl);
    this.replRow.hidden = !replace;
    const mc = check(T(L("Match case", "Diferenciar mai\xFAsculas de min\xFAsculas", "Coincidir may\xFAsculas y min\xFAsculas")), false, "matchCase");
    this.matchCase = mc.input;
    this.msg = document.createElement("div");
    this.msg.className = "us-find-msg";
    this.msg.setAttribute("role", "status");
    body.append(field(T(L("Find what", "Localizar", "Buscar")), this.query), this.replRow, mc.el, this.msg);
    const reset = () => {
      this.hits = [];
      this.pos = -1;
      this.msg.textContent = "";
    };
    this.query.addEventListener("input", reset);
    this.matchCase.addEventListener("change", reset);
    this.handle = openDialog({
      title: L("Find and Replace", "Localizar e Substituir", "Buscar y reemplazar"),
      body,
      layer: this.env.layer,
      lang,
      modal: false,
      width: 380,
      icon: "find_replace",
      actions: [
        { id: "replaceAll", label: L("Replace All", "Substituir Tudo", "Reemplazar todos") },
        { id: "replace", label: L("Replace", "Substituir", "Reemplazar") },
        { id: "next", label: L("Find Next", "Localizar Pr\xF3xima", "Buscar siguiente"), primary: true }
      ],
      onAction: (id) => {
        if (id === "next") this.next();
        else if (id === "replace") this.replaceOne();
        else if (id === "replaceAll") this.replaceAll();
        return false;
      }
    });
    this.syncReplace();
    void this.handle.result.then(() => {
      this.handle = null;
    });
  }
  search() {
    this.hits = this.env.el.findText(this.query.value, { matchCase: this.matchCase.checked });
  }
  next() {
    const L0 = pickLabels(this.env.lang, LABELS2);
    if (!this.hits.length) this.search();
    if (!this.hits.length) {
      this.msg.textContent = L0.notFound;
      return;
    }
    this.pos = (this.pos + 1) % this.hits.length;
    const h = this.hits[this.pos];
    this.env.el.selectSlide(h.slide);
    this.env.el.selectShape(h.shape);
    this.msg.textContent = L0.found(this.pos + 1, this.hits.length);
    this.env.after();
  }
  replaceOne() {
    const L0 = pickLabels(this.env.lang, LABELS2);
    if (this.pos < 0 || !this.hits[this.pos]) {
      this.next();
      return;
    }
    const n = this.env.el.replaceText(this.query.value, this.repl.value, { matchCase: this.matchCase.checked, hit: this.hits[this.pos] });
    this.msg.textContent = L0.replaced(n);
    this.hits = [];
    this.pos = -1;
    this.env.after();
  }
  replaceAll() {
    const L0 = pickLabels(this.env.lang, LABELS2);
    const n = this.env.el.replaceText(this.query.value, this.repl.value, { matchCase: this.matchCase.checked });
    this.msg.textContent = n ? L0.replaced(n) : L0.notFound;
    this.hits = [];
    this.pos = -1;
    this.env.after();
  }
  close() {
    this.handle?.close(null);
    this.handle = null;
  }
};
async function propertiesDialog(env) {
  const { el, lang } = env;
  const T = (l) => tx(lang, l);
  const p = el.getProperties();
  const body = document.createElement("div");
  body.className = "uo-dialog-grid us-props";
  const inputs = {
    title: textInput(p.title ?? "", "title"),
    subject: textInput(p.subject ?? "", "subject"),
    author: textInput(p.author ?? "", "author"),
    keywords: textInput(p.keywords ?? "", "keywords"),
    description: textInput(p.description ?? "", "description")
  };
  const rows = [
    [T(L("Title", "T\xEDtulo", "T\xEDtulo")), inputs.title],
    [T(L("Subject", "Assunto", "Asunto")), inputs.subject],
    [T(L("Author", "Autor", "Autor")), inputs.author],
    [T(L("Keywords", "Palavras-chave", "Palabras clave")), inputs.keywords],
    [T(L("Comments", "Coment\xE1rios", "Comentarios")), inputs.description]
  ];
  const size = el.getSlideSize();
  const cm = (emu) => (emu / 36e4).toLocaleString(uiLocale(lang), { maximumFractionDigits: 2 });
  const fmtDate = (s) => {
    if (!s) return "\u2014";
    const d = new Date(s);
    return isNaN(d.getTime()) ? s : d.toLocaleString(uiLocale(lang));
  };
  const info = [
    [T(L("Slides", "Slides", "Diapositivas")), String(el.getSlideCount())],
    [T(L("Slide size", "Tamanho do slide", "Tama\xF1o de diapositiva")), `${cm(size.width)} \xD7 ${cm(size.height)} cm`],
    [T(L("Created", "Criado", "Creado")), fmtDate(p.created)],
    [T(L("Modified", "Modificado", "Modificado")), fmtDate(p.modified)],
    [T(L("Last modified by", "Modificado por", "Modificado por")), p.lastModifiedBy ?? "\u2014"]
  ];
  for (const [label, input] of rows) {
    const l = document.createElement("label");
    l.textContent = label;
    body.append(l, input);
  }
  for (const [label, value] of info) {
    const l = document.createElement("span");
    l.textContent = label;
    l.className = "us-props-k";
    const v = document.createElement("span");
    v.textContent = value;
    v.className = "us-props-v";
    body.append(l, v);
  }
  const h = openDialog({
    title: L("Properties", "Propriedades", "Propiedades"),
    body,
    layer: env.layer,
    lang,
    width: 460,
    icon: "info",
    actions: [{ id: "cancel", label: L("Cancel", "Cancelar", "Cancelar") }, { id: "ok", label: L("OK", "OK", "Aceptar"), primary: true }]
  });
  if (await h.result !== "ok") return;
  el.setProperties({
    title: inputs.title.value.trim(),
    subject: inputs.subject.value.trim(),
    author: inputs.author.value.trim(),
    keywords: inputs.keywords.value.trim(),
    description: inputs.description.value.trim()
  });
  if (!el.documentName && inputs.title.value.trim()) el.documentName = inputs.title.value.trim();
  env.after();
}
async function showSetupDialog(env) {
  const { el, lang } = env;
  const T = (l) => tx(lang, l);
  const s = el.getShowSettings();
  const body = document.createElement("div");
  body.className = "us-setup";
  const kiosk = check(T(L("Browsed at a kiosk (full screen, loops, advances only by timings)", "Apresentada em um quiosque (tela inteira, repete, avan\xE7a s\xF3 pelos intervalos)", "Examinada en exposici\xF3n (pantalla completa, se repite, avanza solo por intervalos)")), s.kiosk, "kiosk");
  const loop = check(T(L("Loop continuously until Esc", "Repetir at\xE9 ESC ser pressionada", "Repetir el ciclo hasta presionar Esc")), s.loop, "loop");
  const anim = check(T(L("Show with animation", "Apresentar com anima\xE7\xE3o", "Mostrar con animaci\xF3n")), s.showAnimation, "showAnimation");
  const timings = check(T(L("Use timings, if present", "Usar intervalos, se houver", "Usar intervalos, si existen")), s.useTimings, "useTimings");
  const syncKiosk = () => {
    loop.input.disabled = kiosk.input.checked;
    if (kiosk.input.checked) loop.input.checked = true;
  };
  kiosk.input.addEventListener("change", syncKiosk);
  syncKiosk();
  body.append(kiosk.el, loop.el, anim.el, timings.el);
  const h = openDialog({
    title: L("Set Up Slide Show", "Configurar Apresenta\xE7\xE3o", "Configurar presentaci\xF3n"),
    body,
    layer: env.layer,
    lang,
    width: 440,
    icon: "settings",
    actions: [{ id: "cancel", label: L("Cancel", "Cancelar", "Cancelar") }, { id: "ok", label: L("OK", "OK", "Aceptar"), primary: true }]
  });
  if (await h.result !== "ok") return;
  el.setShowSettings({ kiosk: kiosk.input.checked, loop: loop.input.checked, showAnimation: anim.input.checked, useTimings: timings.input.checked });
  env.after();
}
async function sizeDialog(env) {
  const { el, lang } = env;
  const info = el.getShapeInfo();
  if (!info?.frame) return;
  const T = (l) => tx(lang, l);
  const unit = lang !== "en" ? 36e4 : 914400;
  const suffix = lang !== "en" ? "cm" : "in";
  const fmt = (emu) => String(Math.round(emu / unit * 100) / 100).replace(".", uiDecimal(lang));
  const parse = (s) => {
    const v = parseFloat(s.replace(",", "."));
    return Number.isFinite(v) ? Math.round(v * unit) : null;
  };
  const f = info.frame;
  const body = document.createElement("div");
  body.className = "uo-dialog-grid";
  const make = (label, emu, name) => {
    const l = document.createElement("label");
    l.textContent = `${label} (${suffix})`;
    const i = textInput(fmt(emu), name);
    i.inputMode = "decimal";
    body.append(l, i);
    return i;
  };
  const w = make(T(L("Width", "Largura", "Ancho")), f.cx, "width");
  const hh = make(T(L("Height", "Altura", "Alto")), f.cy, "height");
  const x = make(T(L("Horizontal position", "Posi\xE7\xE3o horizontal", "Posici\xF3n horizontal")), f.x, "x");
  const y = make(T(L("Vertical position", "Posi\xE7\xE3o vertical", "Posici\xF3n vertical")), f.y, "y");
  const lock = check(T(L("Lock aspect ratio", "Bloquear taxa de propor\xE7\xE3o", "Bloquear relaci\xF3n de aspecto")), info.kind === "picture", "lock");
  body.append(document.createElement("span"), lock.el);
  const ratio = f.cy > 0 ? f.cx / f.cy : 1;
  w.addEventListener("change", () => {
    const v = parse(w.value);
    if (lock.input.checked && v !== null) hh.value = fmt(v / ratio);
  });
  hh.addEventListener("change", () => {
    const v = parse(hh.value);
    if (lock.input.checked && v !== null) w.value = fmt(v * ratio);
  });
  const h = openDialog({
    title: L("Size and Position", "Tamanho e Posi\xE7\xE3o", "Tama\xF1o y posici\xF3n"),
    body,
    layer: env.layer,
    lang,
    width: 380,
    icon: "aspect_ratio",
    actions: [{ id: "cancel", label: L("Cancel", "Cancelar", "Cancelar") }, { id: "ok", label: L("OK", "OK", "Aceptar"), primary: true }]
  });
  if (await h.result !== "ok") return;
  const nf = { x: parse(x.value) ?? f.x, y: parse(y.value) ?? f.y, cx: Math.max(12700, parse(w.value) ?? f.cx), cy: Math.max(0, parse(hh.value) ?? f.cy) };
  el.setShapeFrame(nf, info.index);
  env.after();
}
async function linkDialog(env) {
  const { el, lang } = env;
  const L0 = pickLabels(lang, LABELS2);
  if (!el.getTextFormat()) return;
  const url = await promptDialog({ title: L0.linkTitle, label: L0.linkPrompt, value: el.getLink() ?? "https://", layer: env.layer, lang });
  if (url === null) return;
  const v = url.trim();
  el.setLink(v && v !== "https://" ? v : null);
  env.after();
}
async function advanceDialog(env) {
  const { el, lang } = env;
  const cur = el.getSlideTransition();
  const ms = cur?.advanceAfterMs;
  const v = await promptDialog({
    title: L("Advance slide", "Avan\xE7ar slide", "Avanzar diapositiva"),
    label: L("After (seconds); empty = only on click", "Ap\xF3s (segundos); vazio = s\xF3 ao clicar", "Despu\xE9s de (segundos); vac\xEDo = solo al hacer clic"),
    value: ms !== void 0 ? String(ms / 1e3).replace(".", uiDecimal(lang)) : "",
    layer: env.layer,
    lang
  });
  if (v === null) return;
  const secs = parseFloat(v.replace(",", "."));
  const next = { ...cur ?? { type: "none" } };
  if (Number.isFinite(secs) && secs >= 0) next.advanceAfterMs = Math.round(secs * 1e3);
  else delete next.advanceAfterMs;
  el.setSlideTransition(next);
  env.after();
}
var SHORTCUTS = [
  ["F5", L("Start the slide show from the beginning", "Apresentar do come\xE7o", "Iniciar la presentaci\xF3n desde el principio")],
  ["Shift+F5", L("Start the slide show from the current slide", "Apresentar do slide atual", "Iniciar la presentaci\xF3n desde la diapositiva actual")],
  ["Esc", L("End the slide show / deselect", "Encerrar a apresenta\xE7\xE3o / tirar a sele\xE7\xE3o", "Finalizar la presentaci\xF3n / anular la selecci\xF3n")],
  ["Ctrl+M", L("New slide", "Novo slide", "Nueva diapositiva")],
  ["Ctrl+D", L("Duplicate the selected shape or the slide", "Duplicar a forma selecionada ou o slide", "Duplicar la forma seleccionada o la diapositiva")],
  ["Ctrl+Z / Ctrl+Y", L("Undo / redo", "Desfazer / refazer", "Deshacer / rehacer")],
  ["Ctrl+X / C / V", L("Cut / copy / paste the shape", "Recortar / copiar / colar a forma", "Cortar / copiar / pegar la forma")],
  ["Del", L("Delete the selected shape (or slide, in the thumbnails)", "Excluir a forma selecionada (ou o slide, nas miniaturas)", "Eliminar la forma seleccionada (o la diapositiva, en las miniaturas)")],
  ["F2 / Enter", L("Edit the text of the selected shape", "Editar o texto da forma selecionada", "Editar el texto de la forma seleccionada")],
  ["Tab", L("Select the next shape", "Selecionar a pr\xF3xima forma", "Seleccionar la forma siguiente")],
  ["\u2190\u2191\u2192\u2193", L("Nudge the shape (Ctrl: finer) / change slide", "Mover a forma (Ctrl: fino) / trocar de slide", "Desplazar la forma (Ctrl: m\xE1s fino) / cambiar de diapositiva")],
  ["Ctrl+B / I / U", L("Bold / italic / underline", "Negrito / it\xE1lico / sublinhado", "Negrita / cursiva / subrayado")],
  ["Ctrl+] / Ctrl+[", L("Increase / decrease font size", "Aumentar / diminuir a fonte", "Aumentar / disminuir el tama\xF1o de fuente")],
  ["Ctrl+L / E / R / J", L("Align left / center / right / justify", "Alinhar \xE0 esquerda / centro / direita / justificar", "Alinear a la izquierda / centro / derecha / justificar")],
  ["Ctrl+K", L("Link", "Link", "V\xEDnculo")],
  ["Ctrl+F / Ctrl+H", L("Find / replace", "Localizar / substituir", "Buscar / reemplazar")],
  ["Ctrl+O / S / Shift+S / P", L("Open / save / save as / print", "Abrir / salvar / salvar como / imprimir", "Abrir / guardar / guardar como / imprimir")],
  ["Ctrl+= / Ctrl+- / Ctrl+wheel", L("Zoom in / out", "Ampliar / reduzir", "Acercar / alejar")]
];
function shortcutsDialog(env) {
  const body = document.createElement("div");
  body.className = "us-keys";
  for (const [k, l] of SHORTCUTS) {
    const kbd = document.createElement("kbd");
    kbd.textContent = k;
    const d = document.createElement("span");
    d.textContent = l[env.lang];
    body.append(kbd, d);
  }
  openDialog({ title: L("Keyboard shortcuts", "Atalhos do teclado", "M\xE9todos abreviados de teclado"), body, layer: env.layer, lang: env.lang, width: 520, icon: "keyboard" });
}
function aboutDialog(env) {
  const body = document.createElement("div");
  body.className = "us-about";
  const p1 = document.createElement("p");
  p1.textContent = tx(env.lang, L(
    "Universal Slides \u2014 the <universal-slides> web component: a .pptx editor faithful to PowerPoint, part of Universal Office (MIT).",
    "Universal Slides \u2014 o web component <universal-slides>: um editor de .pptx fiel ao PowerPoint, parte do Universal Office (MIT).",
    "Universal Slides \u2014 el componente web <universal-slides>: un editor de .pptx fiel a PowerPoint, parte de Universal Office (MIT)."
  ));
  const p2 = document.createElement("p");
  p2.textContent = tx(env.lang, L(
    "Text is edited per shape; formatting applies to the whole text of the shape. Animations play as recorded in the file.",
    "O texto \xE9 editado por forma; a formata\xE7\xE3o vale para o texto inteiro da forma. As anima\xE7\xF5es tocam como est\xE3o gravadas no arquivo.",
    "El texto se edita por forma; el formato se aplica a todo el texto de la forma. Las animaciones se reproducen tal como est\xE1n grabadas en el archivo."
  ));
  body.append(p1, p2);
  openDialog({ title: L("About Universal Slides", "Sobre o Universal Slides", "Acerca de Universal Slides"), body, layer: env.layer, lang: env.lang, width: 440, icon: "info" });
}

// src/bar-kit.ts
var barKit = { createBarButton, createBarIcon, hasBarIcon, createBarRow, barCss, barStyleSheet, adoptBarStyles };

// src/chrome.ts
var PALETTE = (
  /* css */
  `:host {
  --u-color-primary: light-dark(#a8401e, #ffb59c);
  --u-color-on-primary: light-dark(#ffffff, #5c1900);
  --u-color-surface: light-dark(#fcfbfb, #141313);
  --u-color-surface-container-lowest: light-dark(#ffffff, #0e0e0e);
  --u-color-surface-container-low: light-dark(#f6f5f5, #1c1b1b);
  --u-color-surface-container: light-dark(#efeded, #201f1f);
  --u-color-surface-container-high: light-dark(#e9e7e7, #2b2a2a);
  --u-color-surface-container-highest: light-dark(#e3e1e1, #363434);
  --u-color-on-surface: light-dark(#1c1b1b, #e6e1e1);
  --u-color-on-surface-variant: light-dark(#4b4646, #cdc5c4);
  --u-color-outline: light-dark(#7c7575, #968f8e);
  --u-color-outline-variant: light-dark(#cdc5c4, #4b4646);
  --u-color-secondary-container: light-dark(#ffdbd0, #5d4037);
  --u-color-on-secondary-container: light-dark(#3a0b00, #ffdbd0);
  --u-color-tertiary: light-dark(#715b2e, #e0c38c);
  --u-color-error: light-dark(#ba1a1a, #ffb4ab);
  --u-color-error-container: light-dark(#ffdad6, #93000a);
  --u-color-on-error-container: light-dark(#410002, #ffdad6);
  --u-color-inverse-surface: light-dark(#313030, #e6e1e1);
  --u-color-on-inverse-surface: light-dark(#f4f0ef, #313030);
  --u-color-warning-container: light-dark(#ffdea8, #5c4200);
  --u-color-on-warning-container: light-dark(#271900, #ffdea8);
}`
);
var CHROME_CSS = (
  /* css */
  `
/* isolation: os z-index internos ficam contidos no componente (n\xE3o cobrem a p\xE1gina) */
:host { display: block; min-height: 320px; isolation: isolate; --uo-font: var(--us-font, "Segoe UI", system-ui, -apple-system, sans-serif);
  --us-bg: var(--us-background, var(--u-color-surface-container-low, light-dark(#f6f5f5, #1c1b1b))); }
/* UMA cor de fundo (como o Google Slides/Docs): barras, miniaturas, mesa e status
   s\xE3o --us-background; o slide e o que flutua (menus, di\xE1logos) t\xEAm outra cor */
.us-shell {
  display: flex; flex-direction: column; width: 100%; height: 100%; min-height: inherit; box-sizing: border-box;
  background: var(--us-bg); color: var(--u-color-on-surface, light-dark(#1c1b1b, #e6e1e1)); font-family: var(--uo-font);
}
.us-top, .us-bottom { flex: none; background: var(--uo-bar-bg, var(--us-bg)); }
.us-top > .uo-bar, .us-bottom > .uo-bar { background: transparent; }
.us-top .uo-toolbar, .us-top .uo-ribbon-body {
  background: var(--uo-bar-container, light-dark(var(--u-color-surface-container, #efeded), var(--u-color-surface-container-high, #2b2a2a)));
}
.us-top:empty, .us-bottom:empty { display: none; }
.us-body { flex: 1 1 auto; min-height: 0; display: flex; }
.us-center { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.us-stage { flex: 1 1 auto; min-height: 0; position: relative; }
.us-wrap { background: var(--us-desk, var(--us-bg)); }
.us-wrap canvas:focus-visible { outline: 2px solid var(--u-color-primary, #a8401e); outline-offset: -2px; }
.us-badge { display: none !important; }

/* miniaturas (modo Normal) e classifica\xE7\xE3o de slides */
.us-thumbs {
  flex: none; width: var(--us-thumbnails-width, 200px); overflow-y: auto; overflow-x: hidden; box-sizing: border-box;
  padding: 6px 10px 12px 2px; outline: none; scrollbar-width: thin;
}
.us-sorter {
  flex: 1 1 auto; min-height: 0; overflow: auto; outline: none; box-sizing: border-box; padding: 18px 22px;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--us-sorter-size, 210px), 1fr)); gap: 18px 16px; align-content: start;
}
.us-sorter[hidden], .us-thumbs[hidden] { display: none; }
.us-slide { display: flex; gap: 4px; align-items: flex-start; padding: 4px 2px; margin-bottom: 4px; border-radius: 10px; cursor: pointer; user-select: none; }
.us-sorter .us-slide { flex-direction: column-reverse; gap: 4px; margin: 0; padding: 4px; }
.us-num { flex: none; width: 22px; text-align: right; padding-top: 1px; font-size: 12px; color: var(--u-color-on-surface-variant, #4b4646); font-variant-numeric: tabular-nums; }
.us-sorter .us-num { width: auto; text-align: left; padding: 0 2px; }
.us-frame {
  position: relative; flex: 1 1 auto; min-width: 0; border-radius: 6px; overflow: hidden; background: #fff;
  outline: 1px solid var(--u-color-outline-variant, #cdc5c4); outline-offset: 0; aspect-ratio: 16 / 9;
}
.us-sorter .us-frame { width: 100%; }
.us-slide:hover .us-frame { outline-color: var(--u-color-outline, #7c7575); }
.us-slide.uo-on .us-frame { outline: 3px solid var(--u-color-primary, #a8401e); }
.us-slide.uo-on .us-num { color: var(--u-color-primary, #a8401e); font-weight: 600; }
.us-thumbs:focus-visible .us-slide.uo-on .us-frame, .us-sorter:focus-visible .us-slide.uo-on .us-frame { outline-offset: 2px; }
.us-frame canvas { display: block; width: 100%; height: 100%; }
.us-hidden-mark { display: none; position: absolute; inset: 0; place-items: center; background: color-mix(in srgb, var(--us-bg) 55%, transparent); color: var(--u-color-on-surface-variant, #4b4646); }
.us-hidden-mark .uo-ic { width: 28px; height: 28px; }
.us-is-hidden .us-hidden-mark { display: grid; }
.us-is-hidden .us-num { text-decoration: line-through; }
.us-dragging { opacity: .45; }
.us-thumbs .us-drop-before { box-shadow: inset 0 3px 0 var(--u-color-primary, #a8401e); }
.us-thumbs .us-drop-after { box-shadow: inset 0 -3px 0 var(--u-color-primary, #a8401e); }
.us-sorter .us-drop-before { box-shadow: inset 3px 0 0 var(--u-color-primary, #a8401e); }
.us-sorter .us-drop-after { box-shadow: inset -3px 0 0 var(--u-color-primary, #a8401e); }
.us-thumbs-empty { padding: 12px; font-size: 13px; color: var(--u-color-on-surface-variant, #4b4646); }

/* anota\xE7\xF5es do orador */
.us-notes { flex: none; height: var(--us-notes-height, 112px); display: flex; flex-direction: column; border-top: 1px solid var(--u-color-outline-variant, #cdc5c4); }
.us-notes[hidden] { display: none; }
.us-notes-grip { flex: none; height: 6px; margin-top: -3px; cursor: ns-resize; }
.us-notes-text {
  flex: 1 1 auto; resize: none; border: 0; outline: none; background: transparent; color: inherit; box-sizing: border-box;
  font: 14px/1.5 var(--uo-font); padding: 4px 18px 10px;
}
.us-notes-text::placeholder { color: var(--u-color-on-surface-variant, #4b4646); opacity: .8; }

/* modos de exibi\xE7\xE3o */
.us-shell.us-view-sorter .us-stage, .us-shell.us-view-sorter .us-notes, .us-shell.us-view-sorter .us-thumbs { display: none; }
.us-shell.us-reading .us-top, .us-shell.us-reading .us-thumbs, .us-shell.us-reading .us-notes { display: none; }
/* painel lateral (Painel de Anima\xE7\xE3o): o palco encolhe em vez de ficar por baixo */
.us-shell.us-has-pane .us-center { padding-right: 280px; }

/* barra de status */
.us-status-bar { display: flex; align-items: center; gap: 2px; padding: 2px 10px; min-height: 30px; font-size: 12.5px; color: var(--u-color-on-surface-variant, #4b4646); }
.us-status { font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 12.5px !important; color: inherit !important; padding: 0 8px !important; }
.us-views { display: inline-flex; gap: 1px; margin: 0 6px; }
.us-status-bar .uo-btn { height: 26px; min-width: 26px; }
.us-status-bar .uo-ic { width: 18px; height: 18px; }
.us-zoom-slider { width: 110px; accent-color: var(--u-color-primary, #a8401e); }
.us-zoom-pct { min-width: 46px !important; font-variant-numeric: tabular-nums; font-size: 12.5px !important; }
@media (max-width: 640px) { .us-zoom-slider, .us-views { display: none; } }

/* logo, Apresenta\xE7\xE3o de Slides, formas, transi\xE7\xF5es */
.us-logo { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; background: var(--u-color-primary, #a8401e); color: var(--u-color-on-primary, #fff); }
.us-logo .uo-ic { width: 24px; height: 24px; }
.us-show { display: inline-flex; align-items: stretch; flex: none; }
.us-show-main { border-radius: 19px 0 0 19px; padding: 0 14px 0 12px; }
.us-show-arrow { border-radius: 0 19px 19px 0; padding: 0 6px; margin-left: 1px; }
.us-shapes { display: grid; grid-template-columns: repeat(7, 34px); gap: 2px; padding: 2px; }
.us-shape-tile { width: 34px; height: 34px; padding: 0; color: var(--u-color-on-surface, #1c1b1b); }
.us-shape-tile canvas { display: block; }
.uo-gal-tile.us-tr-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; }
.us-tr-ic { width: 26px !important; height: 26px !important; color: var(--u-color-primary, #a8401e); }
.us-tr-lbl { display: block; max-width: 100%; padding: 0 3px; font-size: 11px; line-height: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.us-after { gap: 6px; }
.us-after .uo-spin-box { margin-left: 0; }
.us-after input[type=checkbox] { margin: 0; accent-color: var(--u-color-primary, #a8401e); }

/* camada flutuante (menus, popovers, di\xE1logos, pain\xE9is, avisos) */
.us-layer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 60; }

/* arrastar e soltar */
.us-drop {
  position: fixed; inset: 12px; z-index: 1200; display: grid; place-items: center; pointer-events: none;
  border: 3px dashed var(--u-color-primary, #a8401e); border-radius: 14px;
  background: color-mix(in srgb, var(--u-color-primary, #a8401e) 12%, transparent);
  color: var(--u-color-primary, #a8401e); font-family: var(--uo-font); font-size: 22px;
}
.us-drop[hidden] { display: none; }

/* di\xE1logos e pain\xE9is */
.us-find { display: flex; flex-direction: column; gap: 10px; }
.us-find-msg { min-height: 18px; font-size: 12.5px; color: var(--u-color-on-surface-variant, #4b4646); }
.us-setup { display: flex; flex-direction: column; gap: 10px; }
.us-props .us-props-k { font-size: 12.5px; color: var(--u-color-on-surface-variant, #4b4646); }
.us-props .us-props-v { font-size: 13px; }
.us-keys { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; align-items: center; font-size: 13px; }
.us-keys kbd { font: 12px/1.6 ui-monospace, Consolas, monospace; padding: 1px 6px; border-radius: 6px; border: 1px solid var(--u-color-outline-variant, #cdc5c4); white-space: nowrap; justify-self: start; }
.us-about p { margin: 0; }
.us-anim { display: flex; flex-direction: column; gap: 10px; }
.us-anim-play { align-self: flex-start; height: 32px; padding: 0 14px 0 10px; }
.us-anim-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.us-anim-item { display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 6px; border-radius: 6px; font-size: 13px; }
.us-anim-item:hover { background: var(--u-color-surface-container-highest, #e3e1e1); }
.us-anim-step { width: 16px; text-align: right; font-size: 12px; color: var(--u-color-on-surface-variant, #4b4646); }
.us-anim-kind .uo-ic { width: 16px; height: 16px; }
.us-anim-entr .us-anim-kind { color: #2e7d32; }
.us-anim-exit .us-anim-kind { color: #c62828; }
.us-anim-emph .us-anim-kind { color: #f9a825; }
.us-anim-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.us-anim-empty { padding: 6px; color: var(--u-color-on-surface-variant, #4b4646); font-size: 13px; }
.us-anim-note { margin: 4px 2px 0; font-size: 12px; color: var(--u-color-on-surface-variant, #4b4646); line-height: 1.4; }
`
);
var NATIVE_KEYS = /* @__PURE__ */ new Set(["Ctrl+C", "Ctrl+X", "Ctrl+V", "Del"]);
var APP_SHORTCUTS = /* @__PURE__ */ new Set(["open", "save", "saveAs", "print", "find", "replace", "show:start", "show:current"]);
var lastFocused = null;
var shapeClipboard = null;
function isField(t2) {
  if (!(t2 instanceof HTMLElement)) return false;
  return t2.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t2.tagName);
}
function comboOf(e) {
  const code = e.code ?? "";
  let k = code.startsWith("Key") ? code.slice(3) : code.startsWith("Digit") ? code.slice(5) : { Equal: "=", Minus: "-", BracketLeft: "[", BracketRight: "]", Slash: "/", Space: "Space", Enter: "Enter", Delete: "Del", NumpadAdd: "=", NumpadSubtract: "-" }[code] ?? e.key;
  if (/^F\d+$/.test(e.key)) k = e.key;
  return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey ? "Shift+" : ""}${k}`;
}
function pageDefinesTokens(host) {
  const parent = host.parentElement ?? host.getRootNode().host ?? null;
  if (!parent || typeof getComputedStyle !== "function") return false;
  return getComputedStyle(parent).getPropertyValue("--u-color-surface").trim() !== "";
}
var SlidesChrome = class {
  constructor(el, opts) {
    this.el = el;
    const parts = el.chromeParts();
    this.root = parts.root;
    this.lang = opts.lang;
    this.L = pickLabels(opts.lang, LABELS2);
    ensureBarStyles(this.root);
    this.chromeStyle = document.createElement("style");
    this.chromeStyle.dataset["usChrome"] = "";
    this.chromeStyle.textContent = CHROME_CSS;
    this.root.appendChild(this.chromeStyle);
    if (!pageDefinesTokens(el)) {
      this.paletteStyle = document.createElement("style");
      this.paletteStyle.dataset["usPalette"] = "";
      this.paletteStyle.textContent = PALETTE;
      this.root.prepend(this.paletteStyle);
    }
    this.shell = document.createElement("div");
    this.shell.className = "us-shell";
    this.topEl = document.createElement("div");
    this.topEl.className = "us-top";
    this.topEl.setAttribute("part", "topbar");
    this.bottomEl = document.createElement("div");
    this.bottomEl.className = "us-bottom";
    this.bottomEl.setAttribute("part", "bottombar");
    const body = document.createElement("div");
    body.className = "us-body";
    this.center = document.createElement("div");
    this.center.className = "us-center";
    const stage = document.createElement("div");
    stage.className = "us-stage";
    parts.wrap.classList.add("us-wrap");
    stage.appendChild(parts.wrap);
    this.center.appendChild(stage);
    body.appendChild(this.center);
    this.shell.append(this.topEl, body, this.bottomEl);
    this.root.appendChild(this.shell);
    this.layer = this.makeLayer();
    const app = this.app = appFor(el);
    app.ui = { layer: this.layer, flash: (m) => this.flash(m), sync: () => this.sync(), flush: () => this.notes?.commit() };
    app.attach();
    app.bindHost();
    const host = el.appHost;
    if (host?.listFonts && host.resolveFonts && !FontResolver.shared().hasHost) {
      FontResolver.shared().configure({ host: { list: host.listFonts.bind(host), resolve: host.resolveFonts.bind(host) } });
    }
    const mode = app.prefs.get("mode");
    if (mode === "auto" || mode === "light" || mode === "dark") el.setUiColorMode(mode);
    this.reg = new CommandRegistry(opts.lang);
    this.reg.afterRun = () => this.after();
    this.ctx = { registry: this.reg, lang: opts.lang, layer: this.layer, after: () => this.after() };
    const ctl = this.ctl();
    registerSlidesCommands(this.reg, el, ctl);
    const contributions = opts.contributions ?? [];
    for (const c of contributions) if (c.commands?.length) this.reg.add(...c.commands);
    const hidden = new Set(el.hiddenCommands);
    this.reg.hide(hidden);
    const env = { el, app, ctl, root: this.root };
    if (opts.topbar) {
      this.bar = this.mode() === "ribbon" ? createRibbon(this.topEl, hideInRibbon(extendRibbon(ribbonLayout(env, this.ctx), contributions), hidden), this.ctx) : createCompactBar(this.topEl, hideInCompact(extendCompact(compactLayout(env, this.ctx), contributions), hidden), this.ctx);
      this.thumbs = new SlideList(env, this.ctx, "pane", this.L);
      body.insertBefore(this.thumbs.el, this.center);
      this.sorter = new SlideList(env, this.ctx, "grid", this.L);
      this.sorter.el.hidden = true;
      this.center.appendChild(this.sorter.el);
      this.notes = new NotesPane(env, this.L);
      this.notes.onPendingChange = (pending) => app.setPending(pending);
      this.center.appendChild(this.notes.el);
      this.anim = new AnimationPane(env, this.ctx, () => this.center.getBoundingClientRect());
      if (app.prefs.get("thumbs") === "0" || hidden.has("view:thumbnails")) this.thumbs.el.hidden = true;
      if (app.prefs.get("notes") === "0" || hidden.has("view:notes")) this.notes.el.hidden = true;
      this.thumbs.render();
      this.sorter.render();
      this.bindDocumentFeatures();
    }
    if (opts.bottombar) this.status = new StatusBar(env, this.bottomEl, this.ctx, this.L);
    el.setChromeMounted(true);
    this.bindEvents();
    this.sync();
  }
  el;
  ac = new AbortController();
  root;
  app;
  reg;
  ctx;
  layer;
  L;
  lang;
  shell;
  topEl;
  bottomEl;
  center;
  bar = null;
  status = null;
  thumbs = null;
  sorter = null;
  notes = null;
  anim = null;
  find = null;
  viewMode = "normal";
  raf = 0;
  chromeStyle;
  paletteStyle = null;
  makeLayer() {
    const l = document.createElement("div");
    l.className = "us-layer";
    for (const t2 of ["mousedown", "pointerdown", "click", "dblclick", "contextmenu", "keydown", "keyup", "wheel", "copy", "cut", "paste"]) {
      l.addEventListener(t2, (e) => e.stopPropagation(), { passive: t2 === "wheel" });
    }
    this.root.appendChild(l);
    return l;
  }
  mode() {
    const a = this.el.getAttribute("toolbar");
    if (a === "ribbon" || a === "compact") return a;
    return this.app.prefs.get("toolbar") === "ribbon" ? "ribbon" : "compact";
  }
  dialogEnv() {
    return { el: this.el, layer: this.layer, lang: this.lang, after: () => this.after() };
  }
  ctl() {
    const el = this.el;
    return {
      app: this.app,
      flash: (m) => this.flash(m),
      view: () => this.viewMode,
      setView: (v) => this.setView(v),
      thumbsOpen: () => !!this.thumbs && !this.thumbs.el.hidden,
      toggleThumbs: () => {
        if (!this.thumbs) return;
        this.thumbs.el.hidden = !this.thumbs.el.hidden;
        this.app.prefs.set("thumbs", this.thumbs.el.hidden ? "0" : "1");
        if (!this.thumbs.el.hidden) this.thumbs.invalidate();
      },
      notesOpen: () => !!this.notes && !this.notes.el.hidden,
      toggleNotes: () => {
        if (!this.notes) return;
        this.notes.el.hidden = !this.notes.el.hidden;
        this.app.prefs.set("notes", this.notes.el.hidden ? "0" : "1");
      },
      toolbarMode: () => this.mode(),
      setToolbarMode: (m) => {
        this.app.prefs.set("toolbar", m);
        el.setAttribute("toolbar", m);
      },
      themeMode: () => {
        const a = el.getAttribute("theme");
        return a === "auto" || a === "light" || a === "dark" ? a : this.app.prefs.get("mode") || null;
      },
      setThemeMode: (m) => {
        this.app.prefs.set("mode", m ?? "");
        if (m === null) el.removeAttribute("theme");
        else if (el.hasAttribute("theme")) el.setAttribute("theme", m);
        el.setUiColorMode(m);
      },
      findDialog: (replace) => {
        (this.find ??= new FindDialog(this.dialogEnv())).open(replace);
      },
      propertiesDialog: () => {
        void propertiesDialog(this.dialogEnv());
      },
      showSetupDialog: () => {
        void showSetupDialog(this.dialogEnv());
      },
      sizeDialog: () => {
        void sizeDialog(this.dialogEnv());
      },
      linkDialog: () => {
        void linkDialog(this.dialogEnv());
      },
      shortcutsDialog: () => shortcutsDialog(this.dialogEnv()),
      aboutDialog: () => aboutDialog(this.dialogEnv()),
      advanceDialog: () => {
        void advanceDialog(this.dialogEnv());
      },
      fontEmbeddingDialog: () => {
        void openFontEmbeddingDialog({ app: "slides", settings: el.getFontEmbedding(), lang: el }).then((s) => {
          if (s) {
            el.setFontEmbedding(s);
            this.after();
          }
        });
      },
      pickImage: () => this.pickImage(),
      clipboard: (kind) => {
        void this.clipboard(kind);
      },
      present: (from) => this.present(from),
      animationPane: () => {
        this.anim?.toggle();
        this.after();
      },
      animationPaneOpen: () => !!this.anim?.isOpen
    };
  }
  // ───── modos de exibição ─────
  setView(v) {
    if (v === this.viewMode) return;
    const prev = this.viewMode;
    this.viewMode = v;
    this.shell.classList.toggle("us-view-sorter", v === "sorter");
    this.shell.classList.toggle("us-reading", v === "reading");
    if (this.sorter) this.sorter.el.hidden = v !== "sorter";
    if (v === "sorter") {
      this.el.selectShape(null);
      this.sorter?.invalidate();
      requestAnimationFrame(() => {
        this.sorter?.reveal();
        this.sorter?.el.focus();
      });
    }
    if (prev === "reading" && this.el.isPresenting()) this.el.stopPresentation();
    if (v === "reading") {
      if (!this.el.getSlideCount()) {
        this.viewMode = prev;
        this.shell.classList.remove("us-reading");
        return;
      }
      requestAnimationFrame(() => {
        if (this.viewMode === "reading") this.el.present(this.el.getSlideIndex(), { fullscreen: false });
      });
    }
    if (v === "normal") requestAnimationFrame(() => this.thumbs?.reveal());
    this.sync();
  }
  present(from) {
    if (!this.el.getSlideCount()) {
      this.flash(this.L.nothingToPresent);
      return;
    }
    if (this.viewMode !== "normal") this.setView("normal");
    this.el.selectShape(null);
    this.el.present(from);
  }
  // ───── imagem e área de transferência ─────
  pickImage() {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp,image/bmp,image/svg+xml" });
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      if (!f) return;
      await this.el.insertImage(new Uint8Array(await f.arrayBuffer()), f.type || "image/png");
      this.after();
    });
    input.click();
  }
  async clipboard(kind) {
    const el = this.el;
    if (kind === "paste") {
      if (shapeClipboard) {
        el.pasteShape(shapeClipboard);
        this.after();
        return;
      }
      try {
        const text = await navigator.clipboard?.readText?.();
        if (text) {
          el.insertTextBox(text);
          this.after();
        }
      } catch {
      }
      return;
    }
    const clip = el.copyShape();
    if (!clip) return;
    shapeClipboard = clip;
    try {
      await navigator.clipboard?.writeText?.(clip.text);
    } catch {
    }
    if (kind === "cut") el.deleteShape();
    this.after();
  }
  // ───── sincronia ─────
  /** Depois de qualquer ação: o foco volta ao slide (se não abriu painel) e sincroniza. */
  after() {
    if (this.ac.signal.aborted) return;
    const a = this.root.activeElement;
    const keep = !!a && (this.layer.contains(a) || this.topEl.contains(a) && a.tagName === "INPUT" || a.classList.contains("us-notes-text") || (this.thumbs?.el.contains(a) ?? false) || (this.sorter?.el.contains(a) ?? false));
    if (!isMenuOpen()) closePopover();
    if (!keep && !isMenuOpen() && this.viewMode === "normal" && this.el.getEditingShape() === null) this.el.chromeParts().canvas.focus();
    this.sync();
  }
  sync() {
    if (this.raf || this.ac.signal.aborted) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.syncNow();
    });
  }
  syncNow() {
    this.app.bindHost();
    this.topEl.classList.toggle("uo-wco", !!this.el.appHost?.windowControlsOverlay);
    this.bar?.sync();
    this.status?.sync();
    this.thumbs?.syncState();
    this.sorter?.syncState();
    this.notes?.sync();
    this.shell.classList.toggle("us-has-pane", !!this.anim?.isOpen && this.viewMode !== "reading");
    this.anim?.sync();
    this.anim?.place();
  }
  flash(msg) {
    if (this.status) this.status.flash(msg);
    else if (msg) showToast(this.layer, msg);
  }
  /** Faixa de aviso na barra atual (sem `topbar` não há onde mostrar). */
  setNotice(el, tone) {
    this.bar?.setNotice(el, tone);
  }
  destroy() {
    this.ac.abort();
    cancelAnimationFrame(this.raf);
    closeMenus();
    closePopover();
    closeDialogs(this.layer);
    closePanes(this.layer);
    this.find?.close();
    this.notes?.destroy();
    this.anim?.destroy();
    this.thumbs?.destroy();
    this.sorter?.destroy();
    this.bar?.destroy();
    if (this.el.isPresenting() && this.viewMode === "reading") this.el.stopPresentation();
    const { wrap } = this.el.chromeParts();
    wrap.classList.remove("us-wrap");
    this.root.appendChild(wrap);
    this.shell.remove();
    this.layer.remove();
    this.chromeStyle.remove();
    this.paletteStyle?.remove();
    this.el.setUiColorMode(null);
    this.el.setChromeMounted(false);
    if (this.app.ui?.layer === this.layer) {
      this.app.ui = null;
      this.app.detach();
    }
  }
  // ───── eventos ─────
  bindEvents() {
    const { el } = this;
    const signal = this.ac.signal;
    const resync = () => this.sync();
    el.addEventListener("us-loaded", () => {
      this.thumbs?.render();
      this.sorter?.render();
      if (this.viewMode !== "normal") this.setView("normal");
      this.sync();
    }, { signal });
    el.addEventListener("us-change", ((e) => {
      const deckWide = ["newSlide", "duplicateSlide", "deleteSlide", "moveSlide", "undo", "redo", "replace", "transition", "background", "properties", "showSettings"].includes(e.detail.kind);
      if (deckWide) {
        this.thumbs?.render();
        this.sorter?.render();
      } else {
        this.thumbs?.invalidate(el.getSlideIndex());
        this.sorter?.invalidate(el.getSlideIndex());
      }
      this.sync();
    }), { signal });
    el.addEventListener("us-slide", () => {
      this.sync();
      requestAnimationFrame(() => {
        this.thumbs?.reveal();
        this.sorter?.reveal();
      });
    }, { signal });
    el.addEventListener("us-image", () => {
      this.thumbs?.invalidate();
      this.sorter?.invalidate();
    }, { signal });
    for (const t2 of ["us-selection", "us-zoom", "us-dirty", "us-title-change", "us-step", "us-playback-end"]) el.addEventListener(t2, resync, { signal });
    el.addEventListener("us-present-end", () => {
      if (this.viewMode === "reading") this.setView("normal");
      this.sync();
    }, { signal });
    el.addEventListener("us-theme-change", () => {
      this.el.appHost?.setTitleTheme?.(this.el.effectiveTheme === "dark");
      this.thumbs?.invalidate();
      this.sync();
    }, { signal });
    this.el.appHost?.setTitleTheme?.(this.el.effectiveTheme === "dark");
    const off = FontResolver.shared().onChange(() => {
      this.thumbs?.invalidate();
      this.sorter?.invalidate();
    });
    signal.addEventListener("abort", off);
    const ro = new ResizeObserver(() => {
      this.anim?.place();
      this.thumbs?.invalidate();
    });
    ro.observe(this.center);
    signal.addEventListener("abort", () => ro.disconnect());
  }
  /** Atalhos, área de transferência e arrastar e soltar (só com a barra superior). */
  bindDocumentFeatures() {
    const { el } = this;
    const signal = this.ac.signal;
    const byShortcut = /* @__PURE__ */ new Map();
    for (const id of this.reg.ids()) {
      const sc = this.reg.get(id).shortcut;
      if (sc && !NATIVE_KEYS.has(sc)) byShortcut.set(sc, id);
    }
    const run = (e, id) => {
      e.preventDefault();
      e.stopPropagation();
      void this.reg.run(id);
    };
    el.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || el.isPresenting() || el.isPlaying()) return;
      const combo = comboOf(e);
      const field2 = isField(e.composedPath()[0]);
      if (combo === "Ctrl+D" && !field2) {
        e.preventDefault();
        if (el.getShapeInfo()) el.duplicateShape();
        else void this.reg.run("slide:duplicate");
        this.after();
        return;
      }
      if (combo === "Escape" && this.viewMode === "sorter") {
        e.preventDefault();
        this.setView("normal");
        return;
      }
      const id = byShortcut.get(combo);
      if (!id || !this.reg.supported(id)) return;
      if (field2 && !APP_SHORTCUTS.has(id)) return;
      run(e, id);
    }, { signal });
    el.addEventListener("focusin", () => {
      lastFocused = new WeakRef(el);
    }, { signal });
    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented) return;
      const path = e.composedPath();
      if (path.some((n) => n instanceof HTMLElement && n.localName === "universal-slides")) return;
      if (isField(path[0])) return;
      const id = byShortcut.get(comboOf(e));
      if (!id || !APP_SHORTCUTS.has(id) || !this.reg.supported(id)) return;
      const last = lastFocused?.deref();
      const mine = last?.isConnected ? last === el : document.querySelectorAll("universal-slides[topbar]").length === 1;
      if (mine) run(e, id);
    }, { signal });
    const inField = (e) => isField(e.composedPath()[0]);
    el.addEventListener("copy", (e) => {
      if (inField(e) || el.getEditingShape() !== null) return;
      const clip = el.copyShape();
      if (!clip) return;
      shapeClipboard = clip;
      e.clipboardData?.setData("text/plain", clip.text);
      e.preventDefault();
    }, { signal });
    el.addEventListener("cut", (e) => {
      if (inField(e) || el.getEditingShape() !== null) return;
      const clip = el.copyShape();
      if (!clip) return;
      shapeClipboard = clip;
      e.clipboardData?.setData("text/plain", clip.text);
      e.preventDefault();
      el.deleteShape();
      this.after();
    }, { signal });
    el.addEventListener("paste", (e) => {
      if (inField(e) || el.getEditingShape() !== null) return;
      const data = e.clipboardData;
      const text = data?.getData("text/plain") ?? "";
      const img = Array.from(data?.files ?? []).find((f) => /^image\//.test(f.type));
      e.preventDefault();
      if (img) {
        void img.arrayBuffer().then((b) => el.insertImage(new Uint8Array(b), img.type)).then(() => this.after());
        return;
      }
      if (shapeClipboard && text === shapeClipboard.text) {
        el.pasteShape(shapeClipboard);
        this.after();
        return;
      }
      if (text.trim()) {
        el.insertTextBox(text.replace(/\r\n?/g, "\n"));
        this.after();
      }
    }, { signal });
    el.addEventListener("contextmenu", (e) => {
      const path = e.composedPath();
      if (path.some((n) => n === this.topEl || n === this.bottomEl || n === this.layer || n === this.thumbs?.el || n === this.sorter?.el || n === this.notes?.el)) return;
      if (path[0] !== el.chromeParts().canvas || el.isPresenting() || el.isPlaying()) return;
      e.preventDefault();
      const shape = el.getShapeInfo();
      const items = shape ? ["cut", "copy", "paste", "delete", "-", "link", "-", "arrange:front", "arrange:back", "shape:size"] : ["paste", "-", "slide:new", "slide:duplicate", "slide:delete", "slide:hide", "-", "textbox", "image"];
      openMenu(items, { x: e.clientX, y: e.clientY }, { lang: this.lang, registry: this.reg, layer: this.layer, onClose: () => this.after() });
    }, { signal });
    const overlay = document.createElement("div");
    overlay.className = "us-drop";
    overlay.hidden = true;
    overlay.textContent = this.L.dropHere;
    this.layer.appendChild(overlay);
    let depth = 0;
    const hasFiles = (e) => !!e.dataTransfer?.types?.includes("Files");
    const onlyImages = (e) => {
      const items = Array.from(e.dataTransfer?.items ?? []);
      return items.length > 0 && items.every((it) => it.kind === "file" && it.type.startsWith("image/"));
    };
    el.addEventListener("dragenter", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      overlay.hidden = onlyImages(e);
    }, { signal });
    el.addEventListener("dragleave", (e) => {
      if (!hasFiles(e)) return;
      if (--depth <= 0) {
        depth = 0;
        overlay.hidden = true;
      }
    }, { signal });
    el.addEventListener("dragover", (e) => {
      if (hasFiles(e)) e.preventDefault();
    }, { signal });
    el.addEventListener("drop", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      overlay.hidden = true;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.length) return;
      const ev = new CustomEvent("us-file-drop", { detail: { files }, cancelable: true });
      if (!el.dispatchEvent(ev)) return;
      void (async () => {
        const images = files.filter((f) => f.type.startsWith("image/"));
        if (images.length === files.length) {
          for (const f of images) await el.insertImage(new Uint8Array(await f.arrayBuffer()), f.type);
          this.after();
          return;
        }
        await this.app.openFile(files[0]);
        this.sync();
      })();
    }, { signal });
  }
};
var chromes = /* @__PURE__ */ new WeakMap();
function setupChrome(el, opts) {
  chromes.get(el)?.destroy();
  const c = new SlidesChrome(el, opts);
  chromes.set(el, c);
  return { sync: () => c.sync(), setNotice: (n, tone) => c.setNotice(n, tone) };
}
function teardownChrome(el) {
  chromes.get(el)?.destroy();
  chromes.delete(el);
}
export {
  CHROME_CSS,
  barKit,
  setupChrome,
  teardownChrome
};
