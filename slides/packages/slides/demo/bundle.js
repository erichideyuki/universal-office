import {
  onBrowserLangChange,
  pickLabels,
  reportRecovery,
  uiLang,
  uiLocale
} from "./chunks/chunk-ES5UAS3F.js";
import {
  DEFAULT_EMBEDDING,
  FontResolver,
  variantOf
} from "./chunks/chunk-AKENYVP7.js";

// ../viewer/src/media-math.ts
function mediaFadeAlpha(fade, playedMs, lenMs) {
  if (!fade) return 1;
  let a = 1;
  if (fade.inMs > 0) a = Math.min(a, Math.max(0, playedMs / fade.inMs));
  if (fade.outMs > 0 && lenMs !== void 0 && Number.isFinite(lenMs)) a = Math.min(a, Math.max(0, (lenMs - playedMs) / fade.outMs));
  return a;
}
function gifFrameAt(delaysMs, elapsedMs, repeat = Infinity) {
  const n = delaysMs.length;
  if (n <= 1 || !(elapsedMs > 0)) return 0;
  const d = delaysMs.map((x) => x > 10 ? x : 100);
  const total = d.reduce((a, b) => a + b, 0);
  const round = Math.floor(elapsedMs / total);
  if (round > repeat) return n - 1;
  let t = elapsedMs - round * total;
  for (let i = 0; i < n; i++) {
    if (t < d[i]) return i;
    t -= d[i];
  }
  return n - 1;
}

// ../viewer/src/media-player.ts
var MediaPlayer = class {
  constructor(repaint) {
    this.repaint = repaint;
  }
  repaint;
  mode = "realtime";
  els = /* @__PURE__ */ new Map();
  urls = [];
  gifs = /* @__PURE__ */ new Map();
  gifJobs = /* @__PURE__ */ new Map();
  /** Posições pedidas no último quadro pintado (elemento → estado). */
  wanted = /* @__PURE__ */ new Map();
  /** Quadros de GIF mostrados no último quadro (parte → índice). */
  gifShown = /* @__PURE__ */ new Map();
  /** Relógio da mídia (export emulado: 2 ticks de latência, 1/30 s por quadro). */
  clock = {};
  /** Vídeo em TELA CHEIA tocando no quadro em curso (a pintura cobre o slide com ele). */
  fullScreen = null;
  /** Mudo geral (botão de som dos controles): vale por cima do volume gravado no arquivo. */
  muted = false;
  /** Elemento (criado sob demanda) de uma mídia (a do modelo de leitura do motor). */
  elementOf(media, bytes) {
    const k = media.part ?? media.url;
    if (!k) return null;
    let el = this.els.get(k);
    if (el) return el;
    let src;
    if (media.part) {
      const b = bytes(media.part);
      if (!b) return null;
      src = URL.createObjectURL(new Blob([new Uint8Array(b)], { type: media.mime }));
      this.urls.push(src);
    } else src = media.url;
    if (!src) return null;
    el = document.createElement(media.kind === "audio" ? "audio" : "video");
    el.preload = "auto";
    el.muted = this.mode === "seek";
    el.playsInline = true;
    el.addEventListener("loadeddata", () => this.repaint());
    el.src = src;
    this.els.set(k, el);
    return el;
  }
  /** Geração do deck: decodificação que termina depois de `dispose()` é de outro deck. */
  gen = 0;
  /** Decodifica (uma vez) o GIF animado da parte `part` (os bytes do pacote no motor). */
  warmGif(part, bytes) {
    if (this.gifs.has(part) || this.gifJobs.has(part)) return;
    const b = bytes();
    if (!b) return;
    const gen = this.gen;
    this.gifJobs.set(part, this.decodeGif(part, b).then((g) => {
      if (gen !== this.gen) {
        g?.frames.forEach((f) => f.close());
        return;
      }
      this.gifs.set(part, g);
      this.gifJobs.delete(part);
      if (g) this.repaint();
    }));
  }
  async decodeGif(part, bytes) {
    const Ctor = globalThis.ImageDecoder;
    if (!Ctor) return null;
    try {
      const dec = new Ctor({ data: new Uint8Array(bytes), type: "image/gif" });
      await dec.tracks.ready;
      const tr = dec.tracks.selectedTrack;
      if (!tr || tr.frameCount <= 1) {
        dec.close();
        return null;
      }
      const frames = [], delays = [];
      for (let i = 0; i < tr.frameCount; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        delays.push((image.duration ?? 0) / 1e3);
        frames.push(await createImageBitmap(image));
        image.close();
      }
      const repeat = Number.isFinite(tr.repetitionCount) ? tr.repetitionCount : Infinity;
      dec.close();
      void part;
      return { frames, delays, repeat };
    } catch {
      return null;
    }
  }
  /**
   * O quadro de um vídeo/áudio no estado `st` (o do motor, `SlidesDocument.mediaStates`): pede a
   * posição ao elemento e devolve o vídeo (com o esmaecer) ou null (a capa).
   */
  mediaFrame(media, st, bytes, info) {
    {
      const el = this.elementOf(media, bytes);
      if (!el || el.error) return null;
      const trimSt = (media.trim?.startMs ?? 0) / 1e3;
      const trimEnd = (media.trim?.endMs ?? 0) / 1e3;
      const fileDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : void 0;
      const lenSec = fileDur !== void 0 ? Math.max(0, fileDur - trimSt - trimEnd) : (st.durMs ?? Infinity) / 1e3;
      let t = st.timeSec;
      if (info?.loop && this.mode === "realtime" && lenSec > 0 && Number.isFinite(lenSec)) t %= lenSec;
      const played = Math.max(0, Math.min(t, Math.max(0, lenSec - 1e-3)));
      if (st.started) {
        this.wanted.set(el, {
          time: trimSt + played,
          playing: st.playing && t < lenSec,
          volume: info?.vol ?? 1,
          muted: info?.mute ?? false
        });
      }
      if (media.kind !== "video" || !st.started) return null;
      if (st.ended && info?.rewind) return null;
      if (el.readyState < 2) return null;
      const video = el;
      if (info?.fullScreen && st.playing) this.fullScreen = video;
      const alpha = st.ended && media.fade?.outMs ? 0 : mediaFadeAlpha(media.fade, played * 1e3, lenSec * 1e3);
      if (alpha <= 0) return null;
      return alpha >= 1 ? video : { image: video, alpha };
    }
  }
  /** O quadro do GIF animado `part` em `t` ms desde o início das animações do slide (no estado final, a duração do slide). */
  gifFrame(part, t) {
    const g = this.gifs.get(part);
    if (!g) return null;
    const elapsed = Math.max(0, t) * (this.clock.scale ?? 1);
    const i = gifFrameAt(g.delays, elapsed, g.repeat);
    this.gifShown.set(part, i);
    return g.frames[i] ?? null;
  }
  /** `play()` em andamento (a promessa ainda não resolveu): não buscar de novo a cada quadro. */
  starting = /* @__PURE__ */ new WeakSet();
  /** Autoplay recusado (sem gesto do usuário): tentou mudo; se nem assim, fica parado. */
  forcedMute = /* @__PURE__ */ new WeakSet();
  blocked = /* @__PURE__ */ new WeakSet();
  start(el, time) {
    el.currentTime = time;
    this.starting.add(el);
    el.play().then(() => this.starting.delete(el), (err) => {
      this.starting.delete(el);
      if (err?.name === "NotAllowedError" && !this.forcedMute.has(el)) {
        this.forcedMute.add(el);
        el.muted = true;
        this.starting.add(el);
        el.play().then(() => this.starting.delete(el), () => {
          this.starting.delete(el);
          this.blocked.add(el);
        });
      } else this.blocked.add(el);
    });
  }
  /** Modo tempo real: toca/pausa/corrige os elementos conforme o último quadro. */
  syncRealtime() {
    for (const [, el] of this.els) {
      const w = this.wanted.get(el);
      if (!w) {
        if (!el.paused) el.pause();
        continue;
      }
      el.volume = Math.max(0, Math.min(1, w.volume));
      el.muted = this.muted || w.muted || this.forcedMute.has(el);
      if (w.playing) {
        if (this.starting.has(el)) continue;
        if (this.blocked.has(el)) {
          if (Math.abs(el.currentTime - w.time) > 0.3) el.currentTime = w.time;
          continue;
        }
        if (el.paused) this.start(el, w.time);
        else if (Math.abs(el.currentTime - w.time) > 0.3) el.currentTime = w.time;
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - w.time) > 0.05) el.currentTime = w.time;
      }
    }
    this.wanted.clear();
  }
  /** Liga/desliga o mudo geral já (o desmudo volta no próximo quadro, com o volume do arquivo). */
  setMuted(muted) {
    this.muted = muted;
    if (muted) for (const [, el] of this.els) el.muted = true;
  }
  /** Esquece as posições pedidas (antes de recalcular um quadro). */
  resetWanted() {
    this.wanted.clear();
    this.gifShown.clear();
  }
  /** Assinatura das posições do último quadro (vídeo em ms, quadro de GIF). */
  signature() {
    const parts = [];
    for (const [el, w] of this.wanted) parts.push(`${el.currentSrc.slice(-12)}@${Math.round(w.time * 1e3)}`);
    for (const [k, i] of this.gifShown) parts.push(`${k}#${i}`);
    return parts.join("|");
  }
  /**
   * Modo busca: posiciona cada vídeo pedido no instante exato e espera o
   * quadro decodificado (+ GIFs pendentes). Chamar após um quadro "seco"
   * (que registra as posições) e antes do quadro definitivo.
   */
  async seekAll(timeoutMs = 3e3) {
    const jobs = [...this.gifJobs.values()];
    for (const [el, w] of this.wanted) {
      if (!(el instanceof HTMLVideoElement)) continue;
      jobs.push(seekTo(el, w.time + 1 / 60, timeoutMs));
    }
    await Promise.all(jobs);
  }
  /** Para tudo (fim da reprodução). */
  stop() {
    for (const [, el] of this.els) if (!el.paused) el.pause();
    this.wanted.clear();
  }
  /** Libera elementos/URLs/quadros (troca de deck). */
  dispose() {
    this.gen++;
    this.stop();
    for (const [, el] of this.els) {
      el.removeAttribute("src");
      el.load();
    }
    this.els.clear();
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
    for (const [, g] of this.gifs) g?.frames.forEach((f) => f.close());
    this.gifs.clear();
    this.gifJobs.clear();
  }
};
async function seekTo(el, time, timeoutMs) {
  if (el.error || el.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) return;
  const wait = (ev) => new Promise((res) => {
    const t = setTimeout(res, timeoutMs);
    const done = () => {
      clearTimeout(t);
      el.removeEventListener(ev, done);
      el.removeEventListener("error", done);
      res();
    };
    el.addEventListener(ev, done, { once: true });
    el.addEventListener("error", done, { once: true });
  });
  if (el.readyState < 1) await wait("loadedmetadata");
  if (el.error) return;
  const target = Math.max(0, Math.min(time, Number.isFinite(el.duration) ? Math.max(0, el.duration - 1e-3) : time));
  if (Math.abs(el.currentTime - target) > 5e-4 || el.readyState < 2) {
    const done = wait("seeked");
    el.currentTime = target;
    await done;
  }
  if (el.readyState < 2) await wait("loadeddata");
}

// ../../../shared/ui/src/viewer-controls.ts
var SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
var ICONS = {
  // navegação
  "skip-prev": '<path d="M5 5v14"/><path d="M19 5v14L8 12z" fill="currentColor"/>',
  "skip-next": '<path d="M19 5v14"/><path d="M5 5v14l11-7z" fill="currentColor"/>',
  "chevron-up": '<path d="M6 15l6-6 6 6"/>',
  "chevron-down": '<path d="M6 9l6 6 6-6"/>',
  // reprodução e som
  play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>',
  muted: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  // painéis
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  notes: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  outline: '<path d="M9 6h11M12 12h8M12 18h8"/><circle cx="5" cy="6" r="1.2" fill="currentColor"/><circle cx="8" cy="12" r="1.2" fill="currentColor"/><circle cx="8" cy="18" r="1.2" fill="currentColor"/>',
  comment: '<path d="M4 5h16v11H10l-4.5 3.5V16H4z"/><path d="M8 9h8M8 12.5h5"/>',
  // modos de exibição (documento)
  "view-read": '<path d="M3 5.5c3-1 6-1 9 1.2 3-2.2 6-2.2 9-1.2v13c-3-1-6-1-9 1.2-3-2.2-6-2.2-9-1.2z"/><path d="M12 6.7v13.2"/>',
  "view-print": '<path d="M6 3h8.5L19 7.5V21H6z"/><path d="M14 3v5h5M9 12h7M9 15.5h7"/>',
  "view-web": '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17"/>',
  // zoom
  "zoom-out": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M7.5 10.5h6M20 20l-4.8-4.8"/>',
  "zoom-in": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M7.5 10.5h6M10.5 7.5v6M20 20l-4.8-4.8"/>',
  // arquivo
  download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  print: '<path d="M7 9V4h10v5"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
  // apresentação e tela cheia
  present: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M10.5 7.5v5l4-2.5z" fill="currentColor"/>',
  unpresent: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M10 8l4 4M14 8l-4 4"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  unfullscreen: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'
};
var icon = (name) => `<svg ${SVG_ATTRS}>${ICONS[name] ?? ""}</svg>`;
var cssVar = (prefix, name, def) => `var(--${prefix}-${name}, var(--uo-${name}, ${def}))`;
function controlsCss(prefix, defaults = {}) {
  const v = (name, def) => cssVar(prefix, name, def);
  return `
:host {
  --uoc-c: ${v("controls-color", defaults.color ?? "#fff")};
  --uoc-s: ${v("controls-size", "22px")};
  --uoc-hover: ${v("controls-hover-bg", defaults.hoverBg ?? "rgba(255,255,255,.16)")};
  --uoc-progress: ${v("progress-color", defaults.progressColor ?? "#fff")};
}
.uoc-ui [hidden] { display: none !important; }
.uoc-ui { position: absolute; left: 0; top: 0; right: 0; bottom: 0; pointer-events: none; overflow: hidden; }
.uoc-bar {
  position: absolute; left: 0; right: 0; bottom: 0; pointer-events: auto;
  display: flex; align-items: center; gap: 2px;
  padding: calc(var(--uoc-s) * 1.9) 10px 6px;
  background: ${v("controls-bg", defaults.bg ?? "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,.35) 40%, rgba(0,0,0,.8))")};
  color: var(--uoc-c); font: 400 calc(var(--uoc-s) * .6)/1 system-ui, "Segoe UI", sans-serif;
  /* aparecer: vis\xEDvel J\xC1 (o Tab precisa achar os bot\xF5es no mesmo instante); sumir: esmaece e s\xF3 ent\xE3o esconde */
  transition: opacity .25s, visibility 0s;
}
.uoc-hidden .uoc-bar { opacity: 0; visibility: hidden; transition: opacity .25s, visibility 0s .25s; }
.uoc-btn {
  all: unset; box-sizing: border-box; flex: none; cursor: pointer; color: inherit;
  width: calc(var(--uoc-s) * 1.8); height: calc(var(--uoc-s) * 1.8);
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: calc(var(--uoc-s) * .35); opacity: .9;
}
.uoc-btn:hover, .uoc-btn[aria-pressed="true"], .uoc-btn[aria-expanded="true"] { background: var(--uoc-hover); opacity: 1; }
.uoc-btn:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: -2px; }
.uoc-btn svg { width: var(--uoc-s); height: var(--uoc-s); display: block; }
.uoc-counter { padding: 0 8px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.uoc-spacer { flex: 1; }
.uoc-progress {
  position: absolute; left: 12px; right: 12px; top: calc(var(--uoc-s) * 1.9 - 10px);
  height: 14px; cursor: pointer; display: flex; align-items: center;
}
.uoc-track { position: relative; width: 100%; height: ${v("progress-height", "3px")}; background: ${v("progress-track", defaults.progressTrack ?? "rgba(255,255,255,.28)")}; transition: height .1s; }
.uoc-progress:hover .uoc-track { height: calc(${v("progress-height", "3px")} + 2px); }
.uoc-progress:focus-visible { outline: 2px solid var(--uoc-c); outline-offset: 2px; border-radius: 2px; }
.uoc-value { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: var(--uoc-progress); }
`;
}
var SR_ONLY = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;";
var LiveRegion = class {
  el = document.createElement("div");
  timer = 0;
  constructor() {
    this.el.setAttribute("role", "status");
    this.el.setAttribute("aria-live", "polite");
    this.el.setAttribute("aria-atomic", "true");
    this.el.setAttribute("part", "live");
    this.el.style.cssText = SR_ONLY;
  }
  /** Anuncia `text` (o mesmo texto de novo também é anunciado). */
  announce(text) {
    clearTimeout(this.timer);
    this.el.textContent = "";
    this.timer = window.setTimeout(() => {
      this.el.textContent = text;
    }, 60);
  }
};
var IDLE_MS = 2500;
var ControlBar = class {
  constructor(o) {
    this.o = o;
    this.ui.className = "uoc-ui";
    this.bar.className = "uoc-bar";
    this.bar.setAttribute("part", "controls");
    this.bar.setAttribute("role", "toolbar");
    this.progress.className = "uoc-progress";
    this.progress.setAttribute("part", "progress");
    this.progress.setAttribute("role", "slider");
    this.progress.setAttribute("aria-orientation", "horizontal");
    this.progress.tabIndex = 0;
    this.progress.dataset["item"] = o.progressItem;
    this.progress.addEventListener("keydown", (e) => {
      const step = {
        ArrowRight: "next",
        ArrowUp: "next",
        ArrowLeft: "prev",
        ArrowDown: "prev",
        PageUp: "pagenext",
        PageDown: "pageprev",
        Home: "home",
        End: "end"
      }[e.key];
      if (!step || !o.onStep) return;
      e.preventDefault();
      e.stopPropagation();
      o.onStep(step);
      this.wake();
    });
    const track = document.createElement("div");
    track.className = "uoc-track";
    this.value.className = "uoc-value";
    this.value.setAttribute("part", "progress-value");
    track.appendChild(this.value);
    this.progress.appendChild(track);
    this.progress.addEventListener("click", (e) => {
      const r = this.progress.getBoundingClientRect();
      o.onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))));
      this.wake();
    });
    this.bar.appendChild(this.progress);
    this.counter.className = "uoc-counter";
    this.counter.setAttribute("part", "counter");
    this.counter.dataset["item"] = o.counterItem;
    for (const s of o.start) this.bar.appendChild(s === "counter" ? this.counter : this.button(s));
    const spacer = document.createElement("span");
    spacer.className = "uoc-spacer";
    this.bar.appendChild(spacer);
    for (const s of o.end) this.bar.appendChild(this.button(s));
    this.ui.appendChild(this.bar);
    this.bar.addEventListener("click", (e) => e.stopPropagation());
    this.bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.bar.addEventListener("pointerenter", () => {
      this.pointerInBar = true;
      this.wake();
    });
    this.bar.addEventListener("pointerleave", () => {
      this.pointerInBar = false;
      this.wake();
    });
    this.bar.addEventListener("focusin", () => this.wake());
    o.wrap.addEventListener("keydown", (e) => {
      if (e.key === "Tab" || e.key === "F6") this.wake();
    }, true);
    o.wrap.addEventListener("focusin", () => this.wake());
  }
  o;
  ui = document.createElement("div");
  bar = document.createElement("div");
  progress = document.createElement("div");
  value = document.createElement("div");
  counter = document.createElement("span");
  buttons = /* @__PURE__ */ new Map();
  removed = /* @__PURE__ */ new Set();
  enabledFlag = false;
  hideTimer = 0;
  pointerInBar = false;
  button(s) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = s.className ? `uoc-btn ${s.className}` : "uoc-btn";
    b.setAttribute("part", `button button-${s.name}`);
    b.dataset["item"] = s.item;
    if (s.icon) {
      b.innerHTML = icon(s.icon);
      b.dataset["icon"] = s.icon;
    }
    b.addEventListener("click", () => {
      s.run();
      this.wake();
    });
    this.buttons.set(s.name, b);
    return b;
  }
  get enabled() {
    return this.enabledFlag;
  }
  /** Liga/desliga a barra e guarda os itens tirados (`no<item>`). Devolve true se mudou de ligada↔desligada. */
  configure(enabled, removed) {
    this.removed = new Set(removed);
    if (enabled === this.enabledFlag && enabled === this.ui.isConnected) return false;
    this.enabledFlag = enabled;
    if (enabled) {
      this.o.wrap.appendChild(this.ui);
      this.wake();
    } else {
      clearTimeout(this.hideTimer);
      this.ui.remove();
    }
    return true;
  }
  isRemoved(item) {
    return this.removed.has(item);
  }
  /** Atividade do usuário: mostra a barra e reagenda o sumiço. */
  wake = () => {
    if (!this.enabledFlag) return;
    this.o.wrap.classList.remove("uoc-hidden");
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(this.idle, IDLE_MS);
  };
  /** O ponteiro saiu do viewer: some já (se nada prende a barra). */
  leave = () => {
    if (this.enabledFlag) this.idle();
  };
  idle = () => {
    clearTimeout(this.hideTimer);
    if (this.pointerInBar || this.o.keepVisible?.() || this.bar.contains(this.o.root.activeElement)) return;
    this.o.wrap.classList.add("uoc-hidden");
  };
  /**
   * Visibilidade dos itens: o atributo `no<item>` tira; `available(item)`
   * esconde o que não se aplica agora (sem mídia, sem anotações, deck vazio…).
   */
  applyVisibility(available) {
    for (const el of this.bar.querySelectorAll("[data-item]")) {
      const it = el.dataset["item"];
      el.hidden = this.removed.has(it) || !available(it);
    }
  }
  /** Nome da barra (role=toolbar) para o leitor de tela. */
  setLabel(label) {
    this.bar.setAttribute("aria-label", label);
  }
  setProgress(fraction, aria) {
    this.value.style.width = `${(Math.max(0, Math.min(1, fraction)) * 100).toFixed(2)}%`;
    this.progress.setAttribute("aria-label", aria.label);
    this.progress.setAttribute("aria-valuemin", String(aria.min));
    this.progress.setAttribute("aria-valuemax", String(aria.max));
    this.progress.setAttribute("aria-valuenow", String(aria.now));
    if (aria.text) this.progress.setAttribute("aria-valuetext", aria.text);
    else this.progress.removeAttribute("aria-valuetext");
  }
  setCounter(text) {
    this.counter.textContent = text;
  }
  setButton(name, st) {
    const b = this.buttons.get(name);
    if (!b) return;
    b.setAttribute("aria-label", st.label);
    b.title = st.label;
    if (st.icon && b.dataset["icon"] !== st.icon) {
      b.innerHTML = icon(st.icon);
      b.dataset["icon"] = st.icon;
    }
    if (st.text !== void 0) b.textContent = st.text;
    if (st.pressed !== void 0) b.setAttribute("aria-pressed", String(st.pressed));
    if (st.expanded !== void 0) b.setAttribute("aria-expanded", String(st.expanded));
  }
  buttonEl(name) {
    return this.buttons.get(name);
  }
  dispose() {
    clearTimeout(this.hideTimer);
  }
};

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

// ../viewer/src/controls.ts
var CONTROL_ITEMS = ["nav", "counter", "play", "mute", "thumbnails", "notes", "download", "present", "fullscreen", "progress"];
var CSS = controlsCss("upv") + `
.upv-notes[hidden] { display: none !important; }
.upv-notes-open .uoc-ui { bottom: var(--upv-notes-height, 28%); }
.upv-notes-open > canvas { height: calc(100% - var(--upv-notes-height, 28%)) !important; }
.uoc-hidden .upv-thumbs { opacity: 0; visibility: hidden; transition: opacity .25s, visibility 0s .25s; }
.uoc-hidden.upv-presenting { cursor: none; }
.upv-thumbs {
  position: absolute; left: 0; right: 0; pointer-events: auto;
  bottom: calc(var(--uoc-s) * 3.9 + 6px);
  display: flex; gap: 8px; padding: 8px 12px; overflow-x: auto; scrollbar-width: thin;
  background: var(--upv-thumbnails-bg, rgba(0,0,0,.6));
  transition: opacity .25s, visibility 0s;
}
.upv-thumb {
  all: unset; flex: none; cursor: pointer; position: relative; border-radius: 3px;
  outline: 2px solid transparent; outline-offset: 1px; background: #444;
}
.upv-thumb canvas { display: block; width: 100%; height: 100%; border-radius: 3px; }
.upv-thumb[aria-current="true"] { outline-color: ${cssVar("upv", "progress-color", "#fff")}; }
.upv-thumb:focus-visible { outline-color: var(--uoc-c); }
.upv-thumb span {
  position: absolute; left: 4px; bottom: 3px; padding: 0 4px; border-radius: 3px;
  background: rgba(0,0,0,.6); color: #fff; font: 11px/1.4 system-ui, sans-serif;
}
.upv-notes {
  position: absolute; left: 0; right: 0; bottom: 0; height: var(--upv-notes-height, 28%);
  box-sizing: border-box; overflow: auto; padding: 10px 16px; white-space: pre-wrap;
  background: #1e1e1e; color: #e6e6e6; border-top: 1px solid #333;
  font: 14px/1.5 system-ui, "Segoe UI", sans-serif;
}
.upv-notes:empty::before { content: attr(data-empty); color: #9a9a9a; }
`;
var LABELS = {
  pt: {
    prev: "Slide anterior",
    next: "Pr\xF3ximo slide",
    play: "Reproduzir",
    pause: "Pausar",
    mute: "Desativar som",
    unmute: "Ativar som",
    thumbnails: "Miniaturas",
    notes: "Anota\xE7\xF5es",
    download: "Baixar",
    present: "Apresentar",
    unpresent: "Encerrar apresenta\xE7\xE3o",
    fullscreen: "Tela cheia",
    unfullscreen: "Sair da tela cheia",
    progress: "Progresso",
    slide: "Slide",
    noNotes: "Sem anota\xE7\xF5es neste slide.",
    toolbar: "Controles da apresenta\xE7\xE3o",
    slideOf: (n, m) => `Slide ${n} de ${m}`
  },
  es: {
    prev: "Diapositiva anterior",
    next: "Diapositiva siguiente",
    play: "Reproducir",
    pause: "Pausar",
    mute: "Silenciar",
    unmute: "Activar sonido",
    thumbnails: "Miniaturas",
    notes: "Notas",
    download: "Descargar",
    present: "Presentar",
    unpresent: "Finalizar presentaci\xF3n",
    fullscreen: "Pantalla completa",
    unfullscreen: "Salir de pantalla completa",
    progress: "Progreso",
    slide: "Diapositiva",
    noNotes: "No hay notas en esta diapositiva.",
    toolbar: "Controles de la presentaci\xF3n",
    slideOf: (n, m) => `Diapositiva ${n} de ${m}`
  },
  en: {
    prev: "Previous slide",
    next: "Next slide",
    play: "Play",
    pause: "Pause",
    mute: "Mute",
    unmute: "Unmute",
    thumbnails: "Thumbnails",
    notes: "Notes",
    download: "Download",
    present: "Present",
    unpresent: "End presentation",
    fullscreen: "Full screen",
    unfullscreen: "Exit full screen",
    progress: "Progress",
    slide: "Slide",
    noNotes: "No notes on this slide.",
    toolbar: "Presentation controls",
    slideOf: (n, m) => `Slide ${n} of ${m}`
  }
};
var ViewerControls = class {
  constructor(host, root, wrap) {
    this.host = host;
    this.root = root;
    this.wrap = wrap;
    this.style.textContent = CSS;
    const r = (f) => () => {
      f();
      this.sync();
    };
    this.bar = new ControlBar({
      root,
      wrap,
      counterItem: "counter",
      progressItem: "progress",
      start: [
        { name: "prev", item: "nav", icon: "skip-prev", run: r(() => host.prev()) },
        { name: "play", item: "play", icon: "play", run: r(() => host.togglePlay()) },
        { name: "next", item: "nav", icon: "skip-next", run: r(() => host.next()) },
        { name: "mute", item: "mute", icon: "volume", run: r(() => host.setMuted(!host.isMuted())) },
        "counter"
      ],
      end: [
        { name: "thumbnails", item: "thumbnails", icon: "grid", run: r(() => this.setThumbsOpen(!this.thumbsOpen)) },
        { name: "notes", item: "notes", icon: "notes", run: r(() => this.setNotesOpen(!this.notesOpen)) },
        { name: "download", item: "download", icon: "download", run: r(() => host.download()) },
        { name: "present", item: "present", icon: "present", run: r(() => host.togglePresent()) },
        { name: "fullscreen", item: "fullscreen", icon: "fullscreen", run: r(() => host.toggleFullscreen()) }
      ],
      onStep: (st) => {
        const n = host.count(), i = host.index();
        const to = st === "home" ? 0 : st === "end" ? n - 1 : st === "next" ? i + 1 : st === "prev" ? i - 1 : st === "pagenext" ? i + 5 : i - 5;
        if (n) host.goTo(Math.max(0, Math.min(n - 1, to)));
        this.sync();
      },
      onSeek: (f) => {
        if (host.isPlaying()) host.playFrom(f);
        else {
          const n = host.count();
          if (n) host.goTo(Math.min(n - 1, Math.floor(f * n)));
        }
      },
      keepVisible: () => this.thumbsOpen
    });
    this.thumbs.className = "upv-thumbs";
    this.thumbs.setAttribute("part", "thumbnails");
    this.thumbs.hidden = true;
    this.thumbs.addEventListener("click", (e) => {
      const b = e.target.closest(".upv-thumb");
      if (b) host.goTo(Number(b.dataset["i"]));
    });
    this.notesEl.className = "upv-notes";
    this.notesEl.setAttribute("part", "notes");
    this.notesEl.setAttribute("role", "note");
    this.notesEl.hidden = true;
    this.bar.ui.insertBefore(this.thumbs, this.bar.bar);
    for (const el of [this.thumbs, this.notesEl]) {
      el.addEventListener("click", (e) => e.stopPropagation());
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
    }
  }
  host;
  root;
  wrap;
  bar;
  thumbs = document.createElement("div");
  notesEl = document.createElement("div");
  style = document.createElement("style");
  thumbsOpen = false;
  notesOpen = false;
  labels = LABELS.en;
  /** Último estado aplicado (evita mexer no DOM a cada quadro da reprodução). */
  last = "";
  thumbsKey = "";
  /** Monta (ou desmonta) a barra conforme `nocontrols` e os `no<item>`. */
  configure(enabled, removed, lang) {
    this.labels = pickLabels(lang, LABELS);
    this.bar.setLabel(this.labels.toolbar);
    this.notesEl.dataset["empty"] = this.labels.noNotes;
    if (enabled && !this.style.isConnected) this.root.appendChild(this.style);
    if (!enabled) {
      this.setThumbsOpen(false);
      this.setNotesOpen(false);
    }
    if (this.bar.configure(enabled, removed)) {
      if (enabled) this.wrap.appendChild(this.notesEl);
      else this.notesEl.remove();
    }
    if (this.bar.isRemoved("thumbnails")) this.setThumbsOpen(false);
    if (this.bar.isRemoved("notes")) this.setNotesOpen(false);
    this.last = "";
    this.sync();
  }
  wake = () => this.bar.wake();
  leave = () => this.bar.leave();
  setThumbsOpen(open) {
    this.thumbsOpen = open;
    this.thumbs.hidden = !open;
    if (open) {
      this.thumbsKey = "";
      this.renderThumbs();
    }
    this.last = "";
  }
  setNotesOpen(open) {
    if (open === this.notesOpen) return;
    this.notesOpen = open;
    this.notesEl.hidden = !open;
    this.wrap.classList.toggle("upv-notes-open", open);
    this.last = "";
  }
  /** Miniaturas (re)pintadas: ao abrir, ao trocar de deck e quando imagens chegam. */
  renderThumbs() {
    if (!this.thumbsOpen) return;
    const n = this.host.count();
    const h = Math.max(48, Math.min(96, Math.round(this.wrap.clientHeight * 0.14)));
    const w = Math.round(h * this.host.slideAspect());
    const key = `${n}:${w}x${h}`;
    if (key !== this.thumbsKey) {
      this.thumbsKey = key;
      this.thumbs.textContent = "";
      for (let i = 0; i < n; i++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "upv-thumb";
        b.setAttribute("part", "thumbnail");
        b.dataset["i"] = String(i);
        b.style.width = `${w}px`;
        b.style.height = `${h}px`;
        b.setAttribute("aria-label", `${this.labels.slide} ${i + 1}`);
        const cv = document.createElement("canvas");
        const tag = document.createElement("span");
        tag.textContent = String(i + 1);
        b.append(cv, tag);
        this.thumbs.appendChild(b);
      }
    }
    for (const cv of this.thumbs.querySelectorAll("canvas")) {
      this.host.renderThumbnail(Number(cv.parentElement.dataset["i"]), cv);
    }
    this.last = "";
    this.sync();
  }
  /** Reflete o estado do viewer (chamado a cada pintura; só mexe no DOM quando muda). */
  sync() {
    if (!this.bar.enabled) return;
    const h = this.host, L = this.labels, b = this.bar;
    const n = h.count(), i = h.index();
    const playing = h.isPlaying(), presenting = h.isPresenting(), full = h.isFullscreen();
    const frac = h.playbackFraction();
    b.setProgress(n ? frac ?? (i + 1) / n : 0, { label: L.progress, min: 1, max: n, now: i + 1, text: n ? L.slideOf(i + 1, n) : "" });
    const muted = h.isMuted(), media = h.hasMedia(), notes = h.hasNotes();
    const state = [
      n,
      i,
      playing,
      presenting,
      full,
      muted,
      media,
      notes,
      this.thumbsOpen,
      this.notesOpen,
      CONTROL_ITEMS.filter((it) => b.isRemoved(it)).join()
    ].join("|");
    if (state === this.last) return;
    this.last = state;
    b.applyVisibility((it) => n > 0 && (it === "mute" ? media : it === "notes" ? notes : true));
    b.setCounter(n ? `${i + 1} / ${n}` : "");
    b.setButton("prev", { label: L.prev });
    b.setButton("next", { label: L.next });
    b.setButton("play", { label: playing ? L.pause : L.play, icon: playing ? "pause" : "play" });
    b.setButton("mute", { label: muted ? L.unmute : L.mute, icon: muted ? "muted" : "volume" });
    b.setButton("thumbnails", { label: L.thumbnails, pressed: this.thumbsOpen });
    b.setButton("notes", { label: L.notes, pressed: this.notesOpen });
    b.setButton("download", { label: L.download });
    b.setButton("present", { label: presenting ? L.unpresent : L.present, icon: presenting ? "unpresent" : "present" });
    b.setButton("fullscreen", { label: full ? L.unfullscreen : L.fullscreen, icon: full ? "unfullscreen" : "fullscreen" });
    this.wrap.classList.toggle("upv-presenting", presenting);
    if (this.notesOpen) this.notesEl.textContent = h.notes(i);
    for (const t of this.thumbs.children) {
      const cur = Number(t.dataset["i"]) === i;
      t.setAttribute("aria-current", String(cur));
      if (cur && this.thumbsOpen) {
        const s = this.thumbs, l = t.offsetLeft, rr = l + t.offsetWidth;
        if (l < s.scrollLeft) s.scrollLeft = l - 12;
        else if (rr > s.scrollLeft + s.clientWidth) s.scrollLeft = rr - s.clientWidth + 12;
      }
    }
  }
  dispose() {
    this.bar.dispose();
  }
};

// ../viewer/src/a11y.ts
var LABELS2 = {
  pt: {
    slide: (n, m) => `Slide ${n} de ${m}`,
    untitled: "Sem t\xEDtulo",
    presentation: "Apresenta\xE7\xE3o",
    content: "Conte\xFAdo do slide",
    roledesc: "slide",
    image: "Imagem"
  },
  es: {
    slide: (n, m) => `Diapositiva ${n} de ${m}`,
    untitled: "Sin t\xEDtulo",
    presentation: "Presentaci\xF3n",
    content: "Contenido de la diapositiva",
    roledesc: "diapositiva",
    image: "Imagen"
  },
  en: {
    slide: (n, m) => `Slide ${n} of ${m}`,
    untitled: "Untitled",
    presentation: "Presentation",
    content: "Slide content",
    roledesc: "slide",
    image: "Image"
  }
};
var TITLE_PH = /* @__PURE__ */ new Set(["title", "ctrTitle"]);
var SKIP_PH = /* @__PURE__ */ new Set(["sldNum", "dt", "ftr", "hdr"]);
var usefulAlt = (d) => d && !/^[\w .()-]+\.(png|jpe?g|gif|svg|emf|wmf|bmp|tiff?|webp)$/i.test(d.trim()) ? d.trim() : void 0;
var norm = (t) => t.replace(/\s+/g, " ").trim();
function slideTitle(shapes) {
  if (!shapes) return "";
  const own = shapes.filter((s) => !s.inherited && !s.hidden);
  const t = own.find((s) => s.phType && TITLE_PH.has(s.phType) && s.hasText);
  const text = t?.paragraphs.map(norm).filter(Boolean).join(" ");
  if (text) return text;
  for (const s of own) for (const p of s.paragraphs) {
    const x = norm(p);
    if (x) return x;
  }
  return "";
}
var SlideA11y = class {
  constructor(canvas, wrap) {
    this.canvas = canvas;
    this.wrap = wrap;
    this.content.style.cssText = SR_ONLY;
    this.content.setAttribute("role", "group");
    this.content.setAttribute("part", "slide-text");
    canvas.setAttribute("role", "img");
    wrap.setAttribute("role", "region");
    wrap.append(this.content, this.live.el);
  }
  canvas;
  wrap;
  /** conteúdo do slide em cena (oculto, na árvore de acessibilidade) */
  content = document.createElement("div");
  live = new LiveRegion();
  labels = LABELS2.en;
  shown = -1;
  skipText = null;
  count = 0;
  setLang(lang) {
    this.labels = pickLabels(lang, LABELS2);
    this.canvas.setAttribute("aria-roledescription", this.labels.roledesc);
    this.shown = -1;
  }
  /** Nome da região do viewer (o arquivo, quando houver). */
  setName(fileName) {
    this.wrap.setAttribute("aria-label", fileName ? `${this.labels.presentation}: ${fileName}` : this.labels.presentation);
  }
  /**
   * Slide em cena mudou (ou o deck): refaz o texto e, se `announce`, anuncia. `shapesOf(i)` dá as formas do slide `i` (do modelo
   * de leitura do motor); só é chamado quando o slide ou a contagem mudou.
   */
  show(count, index, shapesOf, announce) {
    if (index === this.shown && count === this.count) return;
    const first = this.shown < 0;
    this.shown = index;
    this.count = count;
    const L = this.labels;
    const slide = index >= 0 && index < count ? shapesOf(index) : void 0;
    if (!slide) {
      this.canvas.setAttribute("aria-label", L.presentation);
      this.content.textContent = "";
      return;
    }
    const title = slideTitle(slide);
    const where = L.slide(index + 1, count);
    const label = `${where}: ${title || L.untitled}`;
    this.canvas.setAttribute("aria-label", label);
    this.content.setAttribute("aria-label", `${L.content} \u2014 ${where}`);
    this.content.textContent = "";
    const h = document.createElement("h2");
    h.textContent = label;
    this.content.appendChild(h);
    this.skipText = slide.some((s) => !s.inherited && !s.hidden && s.phType && TITLE_PH.has(s.phType) && s.hasText) ? null : title;
    for (const s of slide) this.appendShape(s);
    if (announce && !first) this.live.announce(label);
  }
  appendShape(s) {
    if (s.inherited || s.hidden || s.phType && (SKIP_PH.has(s.phType) || TITLE_PH.has(s.phType))) return;
    const alt = usefulAlt(s.descr);
    if (alt && (s.image || s.media || !s.paragraphs.some((p) => norm(p)))) {
      const img = document.createElement("div");
      img.setAttribute("role", "img");
      img.setAttribute("aria-label", alt);
      this.content.appendChild(img);
    }
    for (const p of s.paragraphs) {
      const t = norm(p);
      if (!t) continue;
      if (t === this.skipText) {
        this.skipText = null;
        continue;
      }
      const el = document.createElement("p");
      el.textContent = t;
      this.content.appendChild(el);
    }
    if (s.table) {
      const table = document.createElement("table");
      for (const row of s.table) {
        const tr = document.createElement("tr");
        for (const cell of row) {
          if (cell.hMerge || cell.vMerge) continue;
          const td = document.createElement("td");
          td.textContent = cell.paragraphs.map(norm).filter(Boolean).join(" ");
          tr.appendChild(td);
        }
        table.appendChild(tr);
      }
      this.content.appendChild(table);
    }
  }
};

// ../viewer/src/universal-slides-viewer.ts
var SAFE_LINK = /^(https?:|mailto:)/i;
var HAS_WASM = typeof WebAssembly === "object" && WebAssembly !== null && typeof WebAssembly.instantiate === "function";
var TEXT = {
  en: {
    endOfShow: "End of slide show, click to exit.",
    empty: "No .pptx loaded",
    noWasm: "This presentation cannot be shown: the browser does not allow WebAssembly.",
    loadFailed: "This presentation cannot be shown: the presentation engine could not be loaded."
  },
  pt: {
    endOfShow: "Fim da apresenta\xE7\xE3o de slides. Clique para sair.",
    empty: "Nenhum .pptx carregado",
    noWasm: "N\xE3o \xE9 poss\xEDvel mostrar a apresenta\xE7\xE3o: o navegador n\xE3o permite WebAssembly.",
    loadFailed: "N\xE3o \xE9 poss\xEDvel mostrar a apresenta\xE7\xE3o: o mecanismo de apresenta\xE7\xF5es n\xE3o p\xF4de ser carregado."
  },
  es: {
    endOfShow: "Fin de la presentaci\xF3n. Haz clic para salir.",
    empty: "No se ha cargado ning\xFAn .pptx",
    noWasm: "No se puede mostrar la presentaci\xF3n: el explorador no permite WebAssembly.",
    loadFailed: "No se puede mostrar la presentaci\xF3n: no se pudo cargar el motor de presentaciones."
  }
};
var ShowMachine = class {
  constructor(h, now) {
    this.h = h;
    this.f = h.frame(now);
  }
  h;
  f;
  after(now, a) {
    this.f = this.h.frame(now);
    return a;
  }
  get index() {
    return this.f.index;
  }
  get step() {
    return this.f.step;
  }
  get steps() {
    return this.f.steps;
  }
  get ended() {
    return this.f.ended;
  }
  next(now, mouse = false) {
    return this.after(now, this.h.next(now, mouse));
  }
  prev(now) {
    return this.after(now, this.h.prev(now));
  }
  goTo(index, now) {
    return this.after(now, this.h.goTo(index, now));
  }
  first(now) {
    return this.after(now, this.h.first(now));
  }
  last(now) {
    return this.after(now, this.h.last(now));
  }
  update(now) {
    return this.after(now, this.h.update(now));
  }
  wakeAt(now) {
    return this.h.wakeAt(now);
  }
  frame(now) {
    this.f = this.h.frame(now);
    return this.f;
  }
};
var MISSING_FONT_FALLBACKS = ["Calibri", "Aptos"];
var NEXT_KEYS = /* @__PURE__ */ new Set(["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"]);
var PREV_KEYS = /* @__PURE__ */ new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"]);
var stopped = () => new Error("uo-slides: the engine instance stopped");
var UniversalSlidesViewerElement = class _UniversalSlidesViewerElement extends HTMLElement {
  host = this.attachShadow({ mode: "open" });
  canvas = document.createElement("canvas");
  badge = document.createElement("div");
  /** Wrapper hosting canvas + badge (+ overlays of subclasses). */
  wrap = document.createElement("div");
  index = 0;
  /**
   * The clickable areas of the last frame painted on the canvas (0.9.4 `linkAreas`): each text hyperlink where it was drawn
   * (rotated, animated…) and the boxes of the shapes that take the click, which hide the links under them. Canvas pixels.
   */
  linkAreas = [];
  /**
   * Decoded pictures (`<p:pic>`, backgrounds, fills…). Key = the part name. Shared between slides (a logo on every slide decodes
   * ONCE); a paint never waits: a picture still decoding is skipped and its `onload` paints again.
   */
  imageCache = /* @__PURE__ */ new Map();
  /** Automatic playback in progress (`play()`): the engine's timeline + the clock. `null` = none. */
  auto = null;
  /** Presentation in progress (`present()`): the engine's show machine + the schedule of the next frame. `null` = none. */
  show = null;
  /** the engine session (loaded on demand) and the module that defines it */
  rust = null;
  /** the session came from the editor (`adoptRust`): it survives `disconnectedCallback` (moving the element keeps the history) */
  rustAdopted = false;
  /** the open of the deck in progress or done (`rustReady`) */
  rustOpening = Promise.resolve();
  rustSeq = 0;
  static engineSource;
  /** the engine code (one per page, shared by every element): the load in progress, and the module once loaded (the synchronous
   *  open of `loadPptx` needs it) */
  static rustMod = null;
  static rustModShared = null;
  get rustModLoaded() {
    return _UniversalSlidesViewerElement.rustModShared;
  }
  /** identity of the loaded deck: what finishes later (embedded fonts, an asynchronous open) for an older deck does not count */
  deckToken = {};
  /** the visible error box (no WebAssembly, the module could not be loaded) */
  errorBox = null;
  errorKind = null;
  /**
   * Where the engine comes from: the viewer's .wasm and the `.ppt` converter's (bytes, URL or Response). Without it, the package's
   * (`chunks/uo-slides.wasm`, `chunks/uo-slides-ppt.wasm`, next to the engine code). ONE module per page: the first load wins.
   */
  static configureEngine(source) {
    _UniversalSlidesViewerElement.engineSource = source;
  }
  /**
   * The TS-parity harnesses' mode (`configureEngine({ tsStrict: true })`, every `SlidesRules::ts_*` switch): the viewer also
   * keeps the frozen 0.9.2 TS viewer's rules of 0.9.4's changes — every slide (no hidden one skipped) and the shape-wide link
   * hit-test of the read model. No product path sets it.
   */
  static tsStrict() {
    return _UniversalSlidesViewerElement.engineSource?.tsStrict === true;
  }
  /** Resolves when the open of the deck in the engine finished (with or without success: `us-loaded` / `us-engine-error`). */
  rustReady() {
    return this.rustOpening;
  }
  /** The engine's JS side (imported on demand, shared with the editor). */
  loadRustEngine() {
    const V = _UniversalSlidesViewerElement;
    return V.rustMod ??= import("./chunks/rust-engine-KJGQGGXF.js").then(
      (m) => {
        V.rustModShared = m;
        return m;
      },
      (e) => {
        V.rustMod = null;
        throw e;
      }
    );
  }
  /** The viewer opens its own decks (`loadPptx`, `src`, the reopen after a trap); the editor opens them in its session. */
  opensOwnDecks() {
    return true;
  }
  /** Loads the engine code and instantiates the .wasm before the deck arrives (the open is then synchronous). */
  preloadRust() {
    if (!HAS_WASM) return Promise.resolve();
    return this.loadRustEngine().then((m) => m.preloadSlidesEngine(_UniversalSlidesViewerElement.engineSource));
  }
  /** WebAssembly is available (the element can show presentations). */
  wasmAvailable() {
    return HAS_WASM;
  }
  /**
   * The engine cannot run: no WebAssembly, or the module could not be loaded (network, CSP). A visible message in the element and
   * `us-engine-error` (`reason` `no-webassembly` | `load`).
   */
  engineUnavailable(kind, error) {
    this.errorKind = kind;
    if (!this.errorBox) {
      const d = document.createElement("div");
      d.setAttribute("role", "alert");
      d.setAttribute("part", "error");
      d.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center;font:14px/1.5 system-ui,"Segoe UI",Arial,sans-serif;color:#fff;background:rgba(40,40,40,.94);z-index:6;';
      this.wrap.appendChild(d);
      this.errorBox = d;
    }
    this.errorBox.textContent = pickLabels(this, TEXT)[kind];
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", reason: kind === "noWasm" ? "no-webassembly" : "load", error } }));
  }
  /** The module loaded after all (a later open succeeded): the error box goes. */
  clearEngineError() {
    this.errorKind = null;
    this.errorBox?.remove();
    this.errorBox = null;
  }
  /** What the session asks of the element: the font stack, decoded pictures, the .wasm and the notice of a prepared picture. */
  rustHost() {
    return {
      fontStack: this.fontStackFor,
      image: (part) => {
        const e = this.imageCache.get(part);
        return e?.ready ? e.img : null;
      },
      source: () => _UniversalSlidesViewerElement.engineSource,
      prepared: () => {
        if (this.isConnected) {
          this.paint();
          this.controls?.renderThumbs();
        }
      }
    };
  }
  /**
   * Opens the deck now, the module being ready. null = it cannot open like this (the code or the .wasm is not loaded yet, a `.ppt`:
   * the converter is asynchronous); throws when the engine refuses the file.
   */
  openRustOnly(bytes) {
    const mod = this.rustModLoaded;
    if (!mod || !mod.slidesEngineReady()) return null;
    const rs = new mod.RustSlides(this.rustHost());
    try {
      if (!rs.openSync(bytes)) {
        rs.dispose();
        return null;
      }
    } catch (e) {
      rs.dispose();
      throw e;
    }
    return rs;
  }
  /** The open document (or null). */
  rustDoc() {
    const d = this.rust?.document;
    return d && !d.freed ? d : null;
  }
  /** Number of slides of the open deck. */
  slideCount() {
    this.healRust();
    return this.rustDoc()?.count ?? 0;
  }
  /** Slide size in EMU, or null without a deck. */
  slideSize() {
    this.healRust();
    const d = this.rustDoc();
    return d ? { w: d.slideW, h: d.slideH } : null;
  }
  /** The module died (a trap) under the open deck: the notice goes out at once, before any count or size question. */
  healRust() {
    if (!this.rust || this.rustDoc() || !this.rust.document) return;
    this.rustFailed(stopped());
  }
  /** automatic reopens after a trap on this deck (one: a deck that kills the module every time does not loop) */
  healTries = 0;
  /**
   * The module failed (a trap): a presentation or playback in progress stops, the notice goes out once and the viewer reopens the
   * file in a fresh instance (`us-engine-recovered` when it is back). A session adopted from the editor is the editor's to recover.
   */
  rustFailed(error) {
    if (this.rustAdopted) {
      this.rustStopped(error);
      return;
    }
    this.stopStageLater();
    this.disposeRust();
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
    if (this.opensOwnDecks() && this.fileBytes && this.healTries < 1) {
      this.healTries++;
      this.openRust(this.fileBytes, true);
    }
  }
  /** an exception of the engine code that did not stop the module was reported for this deck (once) */
  faultReported = false;
  /**
   * An exception from an engine call. The module stopped (a trap: the document is gone) → `rustFailed`; otherwise a bug of the
   * call (the deck goes on): `us-engine-error` with `fatal: false`, once per deck.
   */
  engineFault(error) {
    if (!this.rustDoc()) {
      this.rustFailed(error);
      return;
    }
    if (this.faultReported) return;
    this.faultReported = true;
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error, fatal: false } }));
  }
  /** The presentation / playback of a deck whose engine stopped end (outside the paint that found it). */
  stopStageLater() {
    const s = this.show, a = this.auto;
    if (s) queueMicrotask(() => {
      if (this.show === s) this.stopPresentation();
    });
    if (a) queueMicrotask(() => {
      if (this.auto === a) this.stopPlayback();
    });
  }
  /**
   * The engine stopped under a session the editor gave (`adoptRust`). The viewer's part: the stage stops and the session goes; the
   * editor overrides this with its own recovery.
   */
  rustStopped(error) {
    this.stopStageLater();
    this.disposeRust();
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
  }
  /**
   * The module not ready (or a `.ppt`): the deck opens when the module arrives; the current deck stays until then. A file the
   * engine refuses is `us-engine-error`; a module that cannot load shows the error box too.
   */
  openRustLater(bytes) {
    const seq = ++this.rustSeq;
    const load = ++this.loadSeq;
    this.rustOpening = (async () => {
      let mod;
      try {
        mod = await this.loadRustEngine();
        await mod.preloadSlidesEngine(_UniversalSlidesViewerElement.engineSource);
      } catch (error) {
        if (seq === this.rustSeq) this.engineUnavailable("loadFailed", error);
        return;
      }
      try {
        const rs = new mod.RustSlides(this.rustHost());
        try {
          await rs.open(bytes);
        } catch (e) {
          rs.dispose();
          throw e;
        }
        if (seq !== this.rustSeq || load !== this.loadSeq) {
          rs.dispose();
          return;
        }
        this.installDeck(bytes, rs);
      } catch (error) {
        if (seq !== this.rustSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
      }
    })();
  }
  /** Reopens the current file in the engine (a fresh instance after a trap, or after a reconnection): index and caches stay. */
  openRust(bytes, recovered = false) {
    const seq = ++this.rustSeq;
    const tok = this.deckToken;
    this.disposeRust();
    this.rustOpening = (async () => {
      try {
        const mod = await this.loadRustEngine();
        const rs = new mod.RustSlides(this.rustHost());
        await rs.open(bytes);
        if (seq !== this.rustSeq || this.deckToken !== tok) {
          rs.dispose();
          return;
        }
        this.rust = rs;
        this.notesCache = [];
        this.clearEngineError();
        this.index = Math.max(0, Math.min(this.index, rs.count - 1));
        this.paint();
        this.controls?.renderThumbs();
        if (recovered) this.dispatchEvent(new CustomEvent("us-engine-recovered", { detail: { engine: "rust" } }));
      } catch (error) {
        if (seq !== this.rustSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
      }
    })();
  }
  /** The editor (subclass) hands its session over: the viewer paints through it (stills, thumbnails, notes, show, playback). */
  adoptRust(rs) {
    this.rustSeq++;
    this.disposeRust();
    this.rust = rs;
    this.rustAdopted = rs !== null;
    this.notesCache = [];
    this.paint();
    this.controls?.renderThumbs();
  }
  /** The engine session in use (or null). */
  rustSession() {
    return this.rust;
  }
  /**
   * The editor opened a presentation in its own session: the viewer shows it as a deck opened by `loadPptx`; the session is the
   * editor's (it survives `disconnectedCallback`). `quiet` (a recovery): no `us-loaded`, the slide `index` is kept.
   */
  installRustDeck(bytes, rs, quiet = false, index = 0) {
    this.installDeck(bytes, rs, quiet, index);
    this.rustAdopted = true;
  }
  /** The editor changed the package in its session: notes and pictures are read again, `index` becomes the current slide. */
  rustDeckChanged(index) {
    this.notesCache = [];
    this.anyNotes = null;
    this.warmAllImages();
    this.index = Math.max(0, Math.min(index, this.slideCount() - 1));
    this.resize();
    this.paint();
    this.controls?.renderThumbs();
  }
  disposeRust() {
    if (this.show) {
      this.show.ss.h.free();
    }
    if (this.auto) {
      this.auto.rtl?.free();
      this.auto.rtl = null;
    }
    this.rust?.dispose();
    this.rust = null;
    this.rustAdopted = false;
  }
  /** A font loaded or the font stack changed: the engine asks for the measurements again; paint. */
  fontsChanged() {
    this.rust?.fontsChanged();
    this.paint();
    this.remeasureLater();
  }
  /**
   * A face added to `document.fonts` may reach canvas text only in a later rendering update (Safari): what is measured and painted
   * now (in the task of the `add`) can still come out with the substitute, and no event comes later. The engine KEEPS its
   * measurements: for 1 s it measures at every paint (`RustSlides.fontSettleUntil`), and after two frames and again at the end
   * of that window the measurements are asked again and the screen painted (seen on Safari 26.4/iOS 26.5).
   */
  remeasureFrame = 0;
  remeasureTimer = 0;
  remeasureLater() {
    const again = () => {
      if (this.isConnected) {
        this.rust?.fontsChanged();
        this.paint();
      }
    };
    if (!this.remeasureFrame && typeof requestAnimationFrame === "function") {
      this.remeasureFrame = requestAnimationFrame(() => {
        this.remeasureFrame = requestAnimationFrame(() => {
          this.remeasureFrame = 0;
          again();
        });
      });
    }
    clearTimeout(this.remeasureTimer);
    this.remeasureTimer = window.setTimeout(() => {
      this.remeasureTimer = 0;
      again();
    }, 1100);
  }
  /**
   * Paints the STILL slide `i` (navigation, thumbnail, export). The inline text editor's shape (`suppress`) goes to the engine; a
   * stopped module is the trap path (`rustFailed`).
   */
  paintStill(ctx, i, scale, ox, oy, suppress, linkAreas) {
    const rs = this.rust;
    if (!rs) return;
    try {
      const r = rs.paint(ctx, i, scale, ox, oy, suppress, linkAreas);
      if (r.status === 11) this.rustFailed(stopped());
    } catch (error) {
      this.engineFault(error);
    }
  }
  /** The text of the end screen of the show (PowerPoint's, in the interface language). */
  get endOfShowText() {
    return pickLabels(this, TEXT).endOfShow;
  }
  /** Work canvases of the transition (origin/destination). */
  fromCanvas = null;
  toCanvas = null;
  fromKey = "";
  /** Video/audio/GIF of the stage. */
  media = new MediaPlayer(() => this.paint());
  static get observedAttributes() {
    return ["src", "nocontrols", ...CONTROL_ITEMS.map((it) => `no${it}`), "lang", "link-schemes"];
  }
  /** Built-in control bar. The editor (subclass) has its own interface: off, keeping the "n / N" badge. */
  controlsBuiltIn() {
    return true;
  }
  controls = null;
  /** Accessible text of the slide on screen + announcements (screen readers). */
  a11y = null;
  /** Bytes of the loaded file (download button, the reopen after a trap). */
  fileBytes = null;
  notesCache = [];
  anyNotes = null;
  constructor() {
    super();
    this.canvas.style.cssText = "display:block;width:100%;height:100%;outline:none;background:#3c3c3c;";
    this.canvas.tabIndex = 0;
    this.badge.style.cssText = "position:absolute;right:10px;bottom:8px;padding:2px 8px;border-radius:10px;background:rgba(0,0,0,.55);color:#fff;font:600 12px/1.4 Segoe UI,Arial;pointer-events:none;";
    this.wrap.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden;";
    this.wrap.appendChild(this.canvas);
    this.wrap.appendChild(this.badge);
    this.host.appendChild(this.wrap);
    this.canvas.addEventListener("keydown", this.onKeyDown);
    this.canvas.addEventListener("click", this.onClick);
    this.canvas.addEventListener("mousemove", this.onMouseMove);
    if (this.controlsBuiltIn()) {
      this.badge.style.display = "none";
      this.canvas.style.background = "var(--upv-background, var(--uo-background, #000))";
      this.controls = new ViewerControls(this.controlsHost(), this.host, this.wrap);
      this.a11y = new SlideA11y(this.canvas, this.wrap);
      this.canvas.style.outline = "";
      const focusCss = document.createElement("style");
      focusCss.textContent = "canvas:focus-visible { outline: 2px solid var(--upv-focus-color, var(--uo-focus-color, #4ea1ff)); outline-offset: -3px; }";
      this.host.appendChild(focusCss);
      this.wrap.addEventListener("pointermove", () => this.controls?.wake());
      this.wrap.addEventListener("pointerdown", () => this.controls?.wake());
      this.wrap.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "mouse") this.controls?.leave();
      });
      this.addEventListener("us-image", () => this.controls?.renderThumbs());
    }
  }
  /** Configures the bar from the attributes (on connect and when they change). */
  configureControls() {
    const lang = uiLang(this);
    this.a11y?.setLang(lang);
    this.a11y?.setName(this.fileName());
    this.controls?.configure(!this.hasAttribute("nocontrols"), CONTROL_ITEMS.filter((it) => this.hasAttribute(`no${it}`)), lang);
    if (this.errorBox && this.errorKind) this.errorBox.textContent = pickLabels(this, TEXT)[this.errorKind];
  }
  /** The control bar's bridge to the public API. */
  controlsHost() {
    return {
      count: () => this.slideCount(),
      index: () => this.index,
      goTo: (i) => this.selectSlide(i),
      next: () => this.next(),
      prev: () => this.prev(),
      isPlaying: () => this.isPlaying(),
      playbackFraction: () => {
        const a = this.auto;
        if (!a || a.ended || a.tl.durationMs <= 0) return null;
        return Math.max(0, Math.min(1, (this.now() - a.t0) / a.tl.durationMs));
      },
      togglePlay: () => {
        if (this.isPlaying()) {
          this.stopPlayback();
          return;
        }
        this.play({ from: this.index >= this.slideCount() - 1 ? 0 : this.index });
      },
      playFrom: (f) => {
        const a = this.auto;
        if (!a || a.ended) return;
        a.t0 = this.now() - f * a.tl.durationMs;
        a.pos = -1;
        this.fromKey = "";
      },
      hasMedia: () => this.deckHasMedia(),
      isMuted: () => this.media.muted,
      setMuted: (m) => {
        this.media.setMuted(m);
        this.paint();
      },
      notes: (i) => this.slideNotes(i),
      hasNotes: () => this.anyNotes ??= Array.from({ length: this.slideCount() }, (_, i) => i).some((i) => this.slideNotes(i) !== ""),
      download: () => this.downloadFile(),
      isPresenting: () => this.isPresenting(),
      togglePresent: () => this.show ? this.stopPresentation() : this.present(this.index),
      isFullscreen: () => this.host.fullscreenElement === this.wrap,
      toggleFullscreen: () => this.toggleFullscreen(),
      renderThumbnail: (i, c) => this.renderThumbnail(i, c),
      slideAspect: () => {
        const z = this.slideSize();
        return z ? z.w / z.h : 16 / 9;
      }
    };
  }
  /** Speaker notes of slide `i` (plain text; read on demand). */
  getSlideNotes(i) {
    return this.slideNotes(i);
  }
  /** Some slide has video/audio (the sound button). */
  deckHasMedia() {
    const doc = this.rustDoc();
    if (!doc) return false;
    for (let i = 0; i < doc.count; i++) {
      try {
        if (doc.assets(i).media.some((m) => m.media)) return true;
      } catch {
      }
    }
    return false;
  }
  slideNotes(i) {
    let t = this.notesCache[i];
    if (t === void 0) {
      try {
        t = this.rust?.document ? this.rust.notes(i) : "";
      } catch {
        t = "";
      }
      this.notesCache[i] = t;
    }
    return t;
  }
  /** Full screen of the viewer (without presenting). During the presentation, leaving it ends it. */
  toggleFullscreen() {
    if (this.host.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {
    });
    else if (document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {
    });
  }
  /** Download button: `us-download` (cancelable, with the bytes and the name); if nobody cancels, downloads the original file. */
  downloadFile() {
    const bytes = this.fileBytes;
    if (!bytes) return;
    const ole = bytes[0] === 208 && bytes[1] === 207;
    const src = this.getAttribute("src");
    let name = "";
    try {
      name = src ? decodeURIComponent(src.split(/[?#]/)[0].split("/").pop() ?? "") : "";
    } catch {
    }
    if (!/\.(pptx|pptm|ppsx|ppsm|potx|ppt|pps)$/i.test(name)) name = `apresentacao.${ole ? "ppt" : "pptx"}`;
    const ev = new CustomEvent("us-download", { cancelable: true, detail: { bytes, filename: name } });
    if (!this.dispatchEvent(ev)) return;
    const type = ole ? "application/vnd.ms-powerpoint" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  onAnyFullscreenChange = () => {
    this.controls?.wake();
    this.paint();
  };
  /** `document.fonts` finished loading faces (the engine's measurements depend on them). */
  onFontsDone = () => {
    if (this.isConnected) this.fontsChanged();
  };
  resizeObs = null;
  /** devicePixelRatio change (window moved to another monitor): the CSS size does not change, the backing store does. */
  dprWatch = null;
  /** Load generation: an old `src` answer does not overwrite a newer deck. */
  loadSeq = 0;
  /** `src` already loaded/requested (the element's upgrade fires attributeChanged AND connected). */
  srcUrl = null;
  connectedCallback() {
    this.resizeObs ??= new ResizeObserver(() => {
      this.resize();
      this.paint();
    });
    this.resizeObs.observe(this.canvas);
    this.watchDpr();
    this.restoreParkedFonts();
    this.unsubscribeFonts ??= this.fontResolver.onChange(() => this.fontsChanged());
    document.fonts?.addEventListener?.("loadingdone", this.onFontsDone);
    this.unsubscribeLang ??= onBrowserLangChange(() => {
      this.configureControls();
      this.paint();
    });
    this.configureControls();
    document.addEventListener("fullscreenchange", this.onAnyFullscreenChange);
    this.resize();
    this.paint();
    document.fonts?.ready.then(() => this.fontsChanged()).catch(() => {
    });
    if (!HAS_WASM) {
      if (!this.errorKind) this.engineUnavailable("noWasm", new Error("WebAssembly is not available"));
      return;
    }
    void this.preloadRust().catch(() => {
    });
    if (this.opensOwnDecks() && this.fileBytes && !this.rust) {
      let rs = null;
      try {
        rs = this.openRustOnly(this.fileBytes);
      } catch {
        rs = null;
      }
      if (rs) {
        this.rust = rs;
        this.rustOpening = Promise.resolve();
        this.notesCache = [];
      } else this.openRust(this.fileBytes);
    }
    const src = this.getAttribute("src");
    if (src && src !== this.srcUrl) void this.loadSrc(src);
  }
  /**
   * Left the document: nothing may keep running — frame loops, timers, audio/video, media URLs, observers and the embedded fonts
   * THIS viewer registered.
   */
  disconnectedCallback() {
    this.resizeObs?.disconnect();
    this.unwatchDpr();
    document.removeEventListener("fullscreenchange", this.onAnyFullscreenChange);
    this.controls?.dispose();
    this.stopPresentation();
    this.stopPlayback();
    this.media.dispose();
    this.parkFonts();
    document.fonts?.removeEventListener?.("loadingdone", this.onFontsDone);
    if (!this.rustAdopted) this.disposeRust();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
  }
  attributeChangedCallback(name, oldV, newV) {
    if (name === "src" && newV && newV !== oldV && this.isConnected && newV !== this.srcUrl) void this.loadSrc(newV);
    else if (name !== "src" && name !== "link-schemes" && this.isConnected) {
      this.configureControls();
      if (name === "lang") this.paint();
    }
  }
  /**
   * Loads a .pptx by URL (same origin or CORS). Only the MOST RECENT load counts. Failure → `us-error`.
   */
  async loadSrc(url) {
    const seq = ++this.loadSeq;
    this.srcUrl = url;
    try {
      const [res] = await Promise.all([fetch(url), this.preloadRust().catch(() => {
      })]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (seq !== this.loadSeq) return;
      this.loadPptx(bytes);
    } catch (error) {
      if (seq !== this.loadSeq) return;
      this.dispatchEvent(new CustomEvent("us-error", { detail: { src: url, error } }));
    }
  }
  watchDpr() {
    this.unwatchDpr();
    const mq = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    if (!mq) return;
    const onChange = () => {
      this.resize();
      this.paint();
      this.watchDpr();
    };
    mq.addEventListener("change", onChange);
    this.dprWatch = { mq, onChange };
  }
  unwatchDpr() {
    if (!this.dprWatch) return;
    this.dprWatch.mq.removeEventListener("change", this.dprWatch.onChange);
    this.dprWatch = null;
  }
  // ───────────────────────── FONTS ─────────────────────────
  // Fonts EMBEDDED in the file (p:embeddedFontLst) are this viewer's (life cycle of the deck); everything else — the default
  // (Liberation Sans, the base of the `fonts` attribute), host/system fonts, installed, open substitutes — comes from the apps'
  // ONE resolver (shared/fonts), the same as Write and Sheet.
  /** Families with a loaded FontFace (embedded/system/default). */
  loadedFamilyNames = /* @__PURE__ */ new Set();
  defaultFontsInstalled = false;
  /** The default font (Liberation Sans) from the base of the `fonts` attribute, through the one resolver. */
  async installDefaultFonts() {
    if (this.defaultFontsInstalled) return;
    this.defaultFontsInstalled = true;
    this.fontResolver.suggestBaseUrl(this.getAttribute("fonts"));
    const faces = await this.fontResolver.bundledFaces();
    if (!Object.keys(faces).length) return;
    this.loadedFamilyNames.add("Liberation Sans");
    this.fontsChanged();
  }
  /** Loads of the embedded fonts of the current deck (see `fontsReady`). */
  embeddedFontLoads = [];
  /** Decoding/registering the embedded fonts (deferred until after the first paint). */
  embeddedFontsTask = Promise.resolve();
  /** The resolution of the families the deck names (the resolver: host, installed, open substitutes…). */
  deckFontsTask = Promise.resolve();
  /** EMBEDDED faces this viewer put in `document.fonts` (of the current deck): out on a deck change and on disconnection. */
  ownFaces = /* @__PURE__ */ new Set();
  embeddedFamilies = /* @__PURE__ */ new Set();
  parkedFaces = [];
  /** Registers embedded fonts; `tok` = their deck (a face that loads after a deck change is stale). */
  registerFontList(fonts, tok) {
    this.embeddedFontLoads = [];
    for (const f of fonts) {
      const weight2 = f.weight !== void 0 ? String(f.weight) : f.variant === "bold" || f.variant === "boldItalic" ? "700" : "400";
      const style = f.italic ?? (f.variant === "italic" || f.variant === "boldItalic") ? "italic" : "normal";
      try {
        const buf = f.data.slice().buffer;
        const face = new FontFace(f.family, buf, { weight: weight2, style });
        this.embeddedFontLoads.push(face.load().then(() => {
          if (this.deckToken !== tok) return;
          document.fonts.add(face);
          this.ownFaces.add(face);
          this.embeddedFamilies.add(f.family);
          this.loadedFamilyNames.add(f.family);
          this.fontsChanged();
        }).catch(() => {
        }));
      } catch {
      }
    }
  }
  /** Removes this viewer's embedded faces from the document (deck change). */
  releaseFonts() {
    for (const f of this.ownFaces) document.fonts.delete(f);
    this.ownFaces.clear();
    for (const fam of this.embeddedFamilies) this.loadedFamilyNames.delete(fam);
    this.embeddedFamilies.clear();
    this.parkedFaces = [];
  }
  /** Disconnected: the faces leave the document, kept for a reconnection. */
  parkFonts() {
    for (const f of this.ownFaces) document.fonts.delete(f);
    this.parkedFaces = [...this.ownFaces];
  }
  restoreParkedFonts() {
    for (const f of this.parkedFaces) document.fonts.add(f);
    this.parkedFaces = [];
  }
  /** The apps' ONE font resolver (shared/fonts): host, Local Font Access, installed by name, open substitutes, default. */
  fontResolver = FontResolver.shared();
  unsubscribeFonts = null;
  unsubscribeLang = null;
  /** CSS stack of a text family: the one EMBEDDED in the deck, if any; else the one the resolver chose. */
  fontStackFor = (family, bold = false, italic = false) => this.embeddedFamilies.has(family) ? `"${family.replace(/["\\]/g, "\\$&")}", "Liberation Sans", sans-serif` : this.fontResolver.cssStack(family, MISSING_FONT_FALLBACKS, variantOf(bold, italic));
  /**
   * Resolves when the families the deck names are resolved, its EMBEDDED fonts finished loading (or failed) and the document's
   * font set settled — before that the text comes out in the substitute (thumbnails, export, capture).
   */
  async fontsReady() {
    await this.embeddedFontsTask;
    await this.deckFontsTask;
    await Promise.allSettled(this.embeddedFontLoads);
    await document.fonts?.ready;
  }
  async ensureFamilies(families, tok) {
    const wanted = families.filter((fam) => !this.embeddedFamilies.has(fam));
    if (!wanted.length) return;
    await this.fontResolver.resolve(wanted);
    if (this.deckToken === tok) this.fontsChanged();
  }
  /** True while a subclass has inline editing open (viewer: never). */
  isEditing() {
    return false;
  }
  /** Index of the shape whose text must NOT be painted (inline editing). */
  suppressTextIdx() {
    return void 0;
  }
  /**
   * Loads .pptx (or .ppt) bytes. With the module ready the deck opens at once, and an invalid file THROWS (the current deck stays);
   * before that, or for a `.ppt`, it opens when the module arrives (`rustReady()`, `us-loaded` or `us-engine-error`).
   */
  loadPptx(bytes) {
    if (!HAS_WASM) {
      this.engineUnavailable("noWasm", new Error("WebAssembly is not available"));
      return;
    }
    const rs = this.openRustOnly(bytes);
    if (rs) {
      this.installDeck(bytes, rs);
      return;
    }
    this.openRustLater(bytes);
  }
  /**
   * Hidden slides (`show="0"`) stay out of the viewer: navigation, counter, thumbnails, screen-reader text, `getSlideCount()` and
   * `us-loaded` see only the visible ones (as PowerPoint's slide show; every slide hidden = all shown). The slide-show range
   * (`sldRg`) still counts by the position in the file. The editor keeps them all (`false`).
   */
  skipHiddenSlides() {
    return true;
  }
  /** Switches the state to the new deck, already open in `rs`. `quiet` (an editor's recovery): no `us-loaded`, `index` kept. */
  installDeck(bytes, rs, quiet = false, index = 0) {
    if (this.skipHiddenSlides() && !_UniversalSlidesViewerElement.tsStrict()) {
      try {
        rs.document?.setSkipHidden(true);
      } catch {
      }
    }
    this.loadSeq++;
    this.srcUrl = this.getAttribute("src");
    this.stopPresentation();
    this.stopPlayback();
    this.media.dispose();
    this.releaseFonts();
    this.clearEngineError();
    const tok = this.deckToken = {};
    this.notesCache = [];
    this.anyNotes = null;
    this.fileBytes = bytes;
    this.healTries = 0;
    this.faultReported = false;
    this.rustSeq++;
    this.disposeRust();
    this.rust = rs;
    this.rustOpening = Promise.resolve();
    void this.installDefaultFonts();
    this.embeddedFontsTask = new Promise((resolve) => setTimeout(() => {
      try {
        if (this.deckToken === tok) this.registerFontList(this.rustDoc()?.fonts() ?? [], tok);
      } catch {
      } finally {
        resolve();
      }
    }, 0));
    this.deckFontsTask = this.ensureFamilies(this.deckFamilies(), tok).catch(() => {
    });
    this.imageCache.clear();
    this.warmAllImages();
    this.index = Math.max(0, Math.min(index, this.slideCount() - 1));
    this.resize();
    this.paint();
    this.controls?.renderThumbs();
    this.a11y?.setName(this.fileName());
    if (!quiet) {
      try {
        this.recoveredParts = this.rustDoc()?.replacedTextParts() ?? [];
      } catch {
        this.recoveredParts = [];
      }
      reportRecovery(this, this.recoveredParts, "us-text-recovered");
    }
    if (!quiet) this.dispatchEvent(new CustomEvent("us-loaded", { detail: { count: this.slideCount() } }));
  }
  /**
   * The parts of the open presentation whose damaged text (invalid UTF-8) is read with U+FFFD; [] for a sound file. Word and
   * System.Xml refuse such a file; the component opens it and dispatches `us-text-recovered` (`detail: { parts }`); the
   * editor (`<universal-slides>`) also shows the recovery notice in its notice band.
   */
  recoveredParts = [];
  /** The open presentation had damaged text that was recovered ({@link recoveredParts}). */
  get recovered() {
    return this.recoveredParts.length > 0;
  }
  /** The families the deck names. */
  deckFamilies() {
    try {
      return this.rustDoc()?.typefaces() ?? [];
    } catch {
      return [];
    }
  }
  /** The pictures of every slide in the cache. */
  warmAllImages() {
    const n = this.slideCount();
    for (let i = 0; i < n; i++) this.warmRustSlide(i);
  }
  /** The pictures of slide `i` the browser decodes (metafiles, PICT and TIFF the engine rasterizes by itself). */
  warmRustSlide(i) {
    const doc = this.rustDoc();
    if (!doc) return;
    let a;
    try {
      a = doc.assets(i);
    } catch {
      return;
    }
    for (const im of a.images) if (!im.special) this.warmPart(im.part, im.mime, () => doc.part(im.part));
  }
  /** The animated GIFs of slide `i` into the media player. */
  warmGifsOf(i) {
    const doc = this.rustDoc();
    if (!doc) return;
    let a;
    try {
      a = doc.assets(i);
    } catch {
      return;
    }
    for (const m of a.media) {
      const gp = m.gifPart;
      if (gp) this.media.warmGif(gp, () => doc.part(gp));
    }
  }
  /** Desk colour around the slide in editing mode (a themed subclass changes it). */
  deskColor() {
    return "#3c3c3c";
  }
  // ───────────────────────── PRESENTATION ─────────────────────────
  /**
   * PRESENTATION — PowerPoint's F5: full screen, black background, the same animations and transitions as the playback, but the
   * presenter advances (the engine's show machine):
   *  - click / Space / → / ↓ / Enter / PageDown / N (and `next()`): the next "on click" step; without one, the next slide; during a
   *    transition, completes it;
   *  - ← / ↑ / PageUp / Backspace / P (and `prev()`): undoes the last step; at the start of the slide, the previous one in its
   *    final state;
   *  - Home/End (and `selectSlide(i)`): jumps; Esc (or leaving full screen): leaves;
   *  - a slide with a recorded timing (`useTimings`): steps and advance by themselves;
   *  - after the last slide, the end screen; the next command leaves.
   * `from` = first slide: an index (a hidden one too, if asked), `'start'` = the F5 "from the beginning" (first VISIBLE slide of the
   * range) or absent = the current one. Emits `us-slide` per slide, `us-step` per step and `us-present-end` when it ends. Call it
   * from a user gesture (full screen needs one).
   */
  present(from, opts = {}) {
    if (!this.slideCount()) return;
    this.stopPlayback();
    const full = opts.fullscreen ?? true;
    const already = this.host.fullscreenElement === this.wrap;
    this.endShow(full && already);
    const doc = this.rustDoc();
    if (!doc || !this.rust) return;
    const cfg = doc.showSettings() ?? {};
    const range = cfg.range;
    const kiosk = opts.kiosk ?? cfg.kiosk ?? false;
    const now = this.now();
    const rs = this.rust.newShow({
      from: from === "start" ? -1 : from ?? this.index,
      now,
      useTimings: opts.useTimings ?? cfg.useTimings ?? true,
      loop: opts.loop ?? (cfg.loop || kiosk || false),
      animations: opts.animations ?? cfg.showAnimation ?? true,
      range: range ? [range[0], range[1]] : null
    });
    if (!rs) return;
    this.media.mode = "realtime";
    this.media.clock = {};
    for (let i = 0; i < this.slideCount(); i++) this.warmGifsOf(i);
    this.show = { ss: new ShowMachine(rs, now), rafId: 0, timer: 0, fullscreen: full, kiosk };
    this.fromKey = "";
    this.badge.style.display = "none";
    if (full) {
      document.addEventListener("fullscreenchange", this.onFullscreenChange);
      if (!already && document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {
      });
    }
    this.canvas.focus();
    this.afterShowCommand(-1, -1);
  }
  /** Ends the presentation (leaves full screen); the viewer stays on the slide on screen. */
  stopPresentation() {
    this.endShow(false);
  }
  /** Ends the presentation; `keepFullscreen` = another one starts next (no flicker). */
  endShow(keepFullscreen) {
    const s = this.show;
    if (!s) return;
    if (s.rafId) cancelAnimationFrame(s.rafId);
    if (s.timer) clearTimeout(s.timer);
    try {
      s.ss.h.free();
    } catch {
    }
    this.show = null;
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    if (!keepFullscreen && this.host.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {
    });
    this.media.stop();
    if (!this.controls) this.badge.style.display = "";
    this.paint();
    this.dispatchEvent(new CustomEvent("us-present-end", { detail: { index: this.index } }));
  }
  isPresenting() {
    return this.show !== null;
  }
  /** Left full screen (the browser's Esc…) → the presentation ends with it. */
  onFullscreenChange = () => {
    if (this.show?.fullscreen && this.host.fullscreenElement !== this.wrap) this.stopPresentation();
  };
  now() {
    return (window.performance ?? Date).now();
  }
  /** Applies a presenter command and emits the events of what changed. */
  showCommand(cmd) {
    const s = this.show;
    if (!s) return;
    const index = s.ss.index, step = s.ss.step;
    let action;
    try {
      action = cmd(s.ss, this.now());
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (action === "exit") {
      this.stopPresentation();
      return;
    }
    this.afterShowCommand(index, step);
  }
  /** `us-slide`/`us-step` (against the state before) and the next frame. */
  afterShowCommand(index, step) {
    const s = this.show;
    if (!s) return;
    const ss = s.ss;
    const detail = { index: ss.index, step: ss.step, steps: ss.steps };
    if (ss.index !== index) {
      if (ss.index >= 0) {
        this.index = ss.index;
        this.dispatchEvent(new CustomEvent("us-slide", { detail }));
      }
    } else if (ss.step !== step) {
      this.dispatchEvent(new CustomEvent("us-step", { detail }));
    }
    this.wakeShow();
  }
  /** Paints in the next frame (cancels the scheduled wait). */
  wakeShow() {
    const s = this.show;
    if (!s || s.rafId) return;
    if (s.timer) {
      clearTimeout(s.timer);
      s.timer = 0;
    }
    s.rafId = requestAnimationFrame(this.showTick);
  }
  /**
   * A frame of the presentation: a due automatic advance, the paint and the next schedule — every frame while something animates
   * (transition, effect, media), a timer until the next scheduled change, or nothing (still).
   */
  showTick = () => {
    const s = this.show;
    if (!s) return;
    s.rafId = 0;
    const now = this.now();
    const index = s.ss.index, step = s.ss.step;
    try {
      s.ss.update(now);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (s.ss.index !== index || s.ss.step !== step) {
      this.afterShowCommand(index, step);
      return;
    }
    this.paint();
    if (this.show !== s) return;
    const media = this.slideHasMedia(s.ss.index);
    let at;
    try {
      at = media ? now : s.ss.wakeAt(now);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (at <= now) s.rafId = requestAnimationFrame(this.showTick);
    else if (Number.isFinite(at)) s.timer = window.setTimeout(() => {
      s.timer = 0;
      this.wakeShow();
    }, at - now);
  };
  /** Decodes a picture of the package and paints again when it loads. */
  warmPart(part, mime, bytes) {
    if (this.imageCache.has(part)) return;
    const b = bytes();
    if (!b) return;
    const img = new Image();
    const entry = { img, ready: false };
    this.imageCache.set(part, entry);
    const buf = new Uint8Array(b);
    const blob = new Blob([buf], { type: mime });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      entry.ready = true;
      this.rust?.imageReady(part, img);
      this.paint();
      URL.revokeObjectURL(url);
      this.dispatchEvent(new CustomEvent("us-image", { detail: { part } }));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }
  /** Slide `i` has video, audio or a GIF (the stage animates every frame). */
  slideHasMedia(i) {
    const doc = this.rustDoc();
    if (!doc || i < 0 || i >= doc.count) return false;
    try {
      return doc.assets(i).media.length > 0;
    } catch {
      return false;
    }
  }
  getSlideCount() {
    return this.slideCount();
  }
  getSlideIndex() {
    return this.index;
  }
  /** Goes to slide `i`. In the presentation it jumps (entering by the transition); in the playback it stops it; else switches. */
  selectSlide(i) {
    if (this.show) {
      this.showCommand((ss, now) => ss.goTo(i, now));
      return;
    }
    if (this.auto) this.stopPlayback();
    if (i < 0 || i >= this.slideCount() || i === this.index) return;
    this.index = i;
    this.paint();
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: i } }));
  }
  /** Next — in the presentation, the next "on click" step (or slide). */
  next() {
    if (this.show) this.showCommand((ss, now) => ss.next(now));
    else this.selectSlide(Math.min(this.slideCount() - 1, this.index + 1));
  }
  /** Previous — in the presentation, undoes the last step (or goes back one slide). */
  prev() {
    if (this.show) this.showCommand((ss, now) => ss.prev(now));
    else this.selectSlide(Math.max(0, this.index - 1));
  }
  // ───────────────────────── AUTOMATIC PLAYBACK ─────────────────────────
  /**
   * AUTOMATIC PLAYBACK (kiosk / "use timings"): the presentation plays by itself — entry transition, animations (click steps
   * fire at the times of the reference app's video export), advance by `advTm` (or `defaultSlideMs`), hidden slides skipped.
   * Paints in slide-show mode (black background, the slide fitted without margin, no badge). Every frame is a pure function of
   * `performance.now() − start` (the engine's timeline): deterministic under a virtual clock. Emits `us-slide` per change and
   * `us-playback-end` at the end. Returns the timeline (the times of each slide).
   */
  play(opts = {}) {
    this.stopPresentation();
    this.stopPlayback();
    const rtl = this.rust?.newTimeline(opts) ?? null;
    const info = rtl?.info() ?? { durationMs: 0, tickMs: 0, mediaClock: 1, slides: [] };
    const tl = { slides: info.slides, durationMs: info.durationMs, tickMs: info.tickMs, mediaClock: info.mediaClock };
    this.media.mode = opts.media ?? "realtime";
    this.media.clock = tl.tickMs > 0 ? { latencyMs: 2 * tl.tickMs, scale: tl.mediaClock } : {};
    for (let i = 0; i < this.slideCount(); i++) this.warmGifsOf(i);
    const from = opts.from ?? 0;
    const first = tl.slides.find((s) => s.index >= from);
    const now = (window.performance ?? Date).now();
    this.auto = { tl, t0: now - (first?.startMs ?? 0), loop: opts.loop ?? false, rafId: 0, pos: -1, ended: false, rtl };
    this.fromKey = "";
    this.badge.style.display = "none";
    const finish = (a) => {
      a.rafId = 0;
      a.ended = true;
      this.media.stop();
      this.dispatchEvent(new CustomEvent("us-playback-end"));
    };
    const tick = () => {
      const a = this.auto;
      if (!a) return;
      const t = (window.performance ?? Date).now() - a.t0;
      if (t >= a.tl.durationMs && a.loop && a.tl.durationMs > 0) a.t0 += a.tl.durationMs;
      this.paint();
      if (this.auto !== a) return;
      if (t >= a.tl.durationMs && (!a.loop || a.tl.durationMs <= 0)) {
        finish(a);
        return;
      }
      a.rafId = requestAnimationFrame(tick);
    };
    this.paint();
    if (tl.durationMs <= 0) {
      const a = this.auto;
      queueMicrotask(() => {
        if (this.auto === a) finish(a);
      });
      return tl;
    }
    this.auto.rafId = requestAnimationFrame(tick);
    return tl;
  }
  /** Stops the automatic playback; the viewer stays on the slide on screen. */
  stopPlayback() {
    if (!this.auto) return;
    if (this.auto.rafId) cancelAnimationFrame(this.auto.rafId);
    try {
      this.auto.rtl?.free();
    } catch {
    }
    this.auto = null;
    this.media.stop();
    if (!this.controls) this.badge.style.display = "";
    this.paint();
  }
  /** Playing now (after the end the last frame stays on the stage but this is false). */
  isPlaying() {
    return this.auto !== null && !this.auto.ended;
  }
  /** The timeline of the playback in progress (debug / the playback lab). */
  getPlaybackTimeline() {
    return this.auto?.tl ?? null;
  }
  /** Time (ms) of the playback in progress, or null. */
  getPlaybackTime() {
    return this.auto ? (window.performance ?? Date).now() - this.auto.t0 : null;
  }
  /**
   * `media: 'seek'` (capture): positions the videos/GIFs of the current frame at the exact instant and waits for the decoded
   * frames. Returns a signature of the positions (it changes when the media frame changes).
   */
  async syncMedia() {
    if (!this.auto) return "";
    this.media.resetWanted();
    this.paint();
    await this.media.seekAll();
    return this.media.signature();
  }
  /** A full-screen video playing: it covers the whole slide (black bars if the proportion differs). */
  paintFullScreenVideo(ctx, fit) {
    const v = this.media.fullScreen;
    const z = this.slideSize();
    if (!v || !z) return;
    const w = z.w * fit.scale, h = z.h * fit.scale;
    ctx.fillStyle = "#000";
    ctx.fillRect(fit.ox, fit.oy, w, h);
    const vw = v.videoWidth || w, vh = v.videoHeight || h;
    const k = Math.min(w / vw, h / vh);
    ctx.drawImage(v, fit.ox + (w - vw * k) / 2, fit.oy + (h - vh * k) / 2, vw * k, vh * k);
  }
  /** A work canvas of the main canvas's size. */
  workCanvas(c) {
    const cv = c ?? document.createElement("canvas");
    if (cv.width !== this.canvas.width) cv.width = this.canvas.width;
    if (cv.height !== this.canvas.height) cv.height = this.canvas.height;
    return cv;
  }
  /**
   * A stage frame of slide `index`: the slide's list with slots and the hooks evaluated in the engine, and the media player fed by
   * the read model (the shape's media, its timing entry) and by the media states the engine computes for the same instant.
   * `media = false`: video/GIF stay on their poster (frozen picture).
   */
  paintStageSlide(ctx, index, fit, media, stage, which, linkAreas) {
    const rs = this.rust, doc = this.rustDoc();
    if (!rs || !doc || !stage) return;
    let assets = null;
    try {
      assets = doc.assets(index);
    } catch {
      assets = null;
    }
    const hasMedia = media && !!assets && assets.media.length > 0;
    try {
      const ms = hasMedia ? doc.mediaStates(stage.h, stage.at, which, this.media.clock) : null;
      const byShape = new Map((assets?.media ?? []).map((m) => [m.shape, m]));
      const bytes = (part) => doc.part(part);
      const frameOf = (i) => {
        const m = byShape.get(i);
        if (!m || m.inherited) return null;
        let mf = null;
        if (m.media) {
          const st = ms?.states.get(m.shape);
          if (st) mf = this.media.mediaFrame(m.media, st, bytes, m.info);
        } else if (m.gifPart) mf = this.media.gifFrame(m.gifPart, ms?.gifMs ?? 0);
        return mf && typeof mf === "object" && "image" in mf && "alpha" in mf ? { image: mf.image, alpha: mf.alpha } : mf ? { image: mf, alpha: 1 } : null;
      };
      const r = rs.paintStage(ctx, stage.h, stage.at, which, fit.scale, fit.ox, fit.oy, {
        media: hasMedia,
        clock: this.media.clock,
        mediaFrame: (i) => hasMedia ? frameOf(i) : null,
        ...linkAreas ? { linkAreas } : {}
      });
      if (r.status === 11) this.rustFailed(stopped());
    } catch (error) {
      this.engineFault(error);
    }
  }
  /** A frame of the automatic playback: the timeline's current instant, on the stage. */
  paintPlayback(ctx) {
    const a = this.auto;
    const t = this.now() - a.t0;
    if (!a.rtl) {
      this.paintStage(ctx, null, 1, null);
      return;
    }
    let st;
    try {
      st = a.rtl.stateAt(t);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    if (st.index >= 0 && st.pos !== a.pos) {
      a.pos = st.pos;
      this.index = st.index;
      const detail = { index: st.index };
      queueMicrotask(() => this.dispatchEvent(new CustomEvent("us-slide", { detail })));
    }
    this.paintStage(
      ctx,
      st.index >= 0 ? { index: st.index, transition: st.transition } : null,
      st.transitionProgress,
      st.from >= 0 ? { slide: { index: st.from, transition: null }, key: `a${st.from}`, media: true } : null,
      { h: a.rtl, at: t }
    );
  }
  /** A frame of the presentation, on the stage; on the end screen, the notice over black. */
  paintShow(ctx) {
    const s = this.show;
    const now = this.now();
    let rf;
    try {
      rf = s.ss.frame(now);
    } catch (error) {
      this.engineFault(error);
      return;
    }
    const ro = rf.from;
    this.paintStage(
      ctx,
      rf.index >= 0 && !rf.ended ? { index: rf.index, transition: rf.transition } : null,
      rf.transitionProgress,
      ro ? { slide: { index: ro.index, transition: null }, key: `p${ro.key}`, media: false } : null,
      { h: s.ss.h, at: now }
    );
    if (rf.ended) this.paintEndOfShow(ctx);
  }
  /** The notice of the end screen of the show, over black. */
  paintEndOfShow(ctx) {
    const W = this.canvas.clientWidth;
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.font = '600 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(this.endOfShowText, W / 2, 5);
    ctx.restore();
    this.media.syncRealtime();
  }
  /**
   * The STAGE of the presentation and the playback: black background, the slide fitted without margin. During the transition it
   * composes ORIGIN (`from`; null = black) × DESTINATION. `from.key` identifies the origin picture (painted once per pass).
   */
  paintStage(ctx, slide, progress, from, rstage) {
    const dpr = window.devicePixelRatio || 1;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const fit = this.fit();
    const z = this.slideSize();
    if (!slide || !fit || !z) return;
    this.media.fullScreen = null;
    if (progress >= 1) {
      this.paintStageSlide(ctx, slide.index, fit, true, rstage, 0, this.linkAreas);
      this.paintFullScreenVideo(ctx, fit);
      if (this.media.mode === "realtime") this.media.syncRealtime();
      return;
    }
    const to = this.toCanvas = this.workCanvas(this.toCanvas);
    const tctx = to.getContext("2d");
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.fillStyle = "#000";
    tctx.fillRect(0, 0, W, H);
    this.paintStageSlide(tctx, slide.index, fit, true, rstage, 0);
    const fromCv = this.fromCanvas = this.workCanvas(this.fromCanvas);
    const key = `${from?.key ?? "black"}:${fromCv.width}x${fromCv.height}`;
    if (key !== this.fromKey) {
      const fctx = fromCv.getContext("2d");
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.fillStyle = "#000";
      fctx.fillRect(0, 0, W, H);
      if (from) this.paintStageSlide(fctx, from.slide.index, fit, from.media, rstage, 1);
      this.fromKey = key;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tr = slide.transition ?? { type: "fade", ns: "p", attrs: {}, durMs: 0, advClick: true };
    const rect = {
      x: fit.ox * dpr,
      y: fit.oy * dpr,
      w: z.w * fit.scale * dpr,
      h: z.h * fit.scale * dpr
    };
    this.rustModLoaded?.paintTransition(ctx, fromCv, to, tr, progress, rect, this.canvas.width, this.canvas.height);
    ctx.restore();
    if (this.media.mode === "realtime") this.media.syncRealtime();
  }
  /**
   * Paints slide `i` on an external canvas (the thumbnail pane) with the SAME engine paint as the main slide. Returns `false`
   * without a deck; a picture still decoding paints again on `us-image`.
   */
  renderThumbnail(i, target) {
    const z = this.slideSize();
    if (!z || i < 0 || i >= this.slideCount()) return false;
    const ctx = target.getContext("2d");
    if (!ctx) return false;
    const dpr = window.devicePixelRatio || 1;
    const cssW = target.clientWidth || 200;
    const cssH = target.clientHeight || Math.round(cssW * z.h / z.w);
    if (target.width !== Math.round(cssW * dpr)) target.width = Math.round(cssW * dpr);
    if (target.height !== Math.round(cssH * dpr)) target.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / z.w, cssH / z.h);
    const sw = z.w * scale, sh = z.h * scale;
    this.paintStill(ctx, i, scale, (cssW - sw) / 2, (cssH - sh) / 2);
    return true;
  }
  /**
   * Paints slide `i` on an external canvas at EXACT SIZE: the canvas becomes `pxWidth × (slide proportion)` and the slide fills it
   * (no margins/chrome). Use: export, 1:1 comparison with the reference app, printing.
   */
  renderSlideToCanvas(i, target, pxWidth = 1280) {
    const z = this.slideSize();
    if (!z || i < 0 || i >= this.slideCount()) return false;
    const ctx = target.getContext("2d");
    if (!ctx) return false;
    const pxHeight = Math.round(pxWidth * z.h / z.w);
    if (target.width !== pxWidth) target.width = pxWidth;
    if (target.height !== pxHeight) target.height = pxHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxWidth, pxHeight);
    this.paintStill(ctx, i, pxWidth / z.w, 0, 0);
    return true;
  }
  onKeyDown = (e) => {
    if (this.isEditing()) return;
    if (this.show) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === "Escape") this.stopPresentation();
      else if (k === "F5") {
      } else if (this.show.kiosk) return;
      else if (NEXT_KEYS.has(k)) this.next();
      else if (PREV_KEYS.has(k)) this.prev();
      else if (k === "Home") this.showCommand((ss, now) => ss.first(now));
      else if (k === "End") this.showCommand((ss, now) => ss.last(now));
      else return;
      e.preventDefault();
      return;
    }
    if (this.auto && e.key === "Escape") {
      this.stopPlayback();
      e.preventDefault();
      return;
    }
    if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.toggleFullscreen();
      e.preventDefault();
      return;
    }
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
      this.next();
      e.preventDefault();
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      this.prev();
      e.preventDefault();
    } else if (e.key === "Home") {
      this.selectSlide(0);
      e.preventDefault();
    } else if (e.key === "End") {
      this.selectSlide(this.slideCount() - 1);
      e.preventDefault();
    }
  };
  /**
   * A hyperlink the viewer does not open by itself (a scheme other than http/https/mailto, a file path): nothing here; the
   * editor hands it to its host's `openLink` (the desktop app shows Word's hyperlink security notice first).
   */
  openOtherLink(_url) {
  }
  /** A hyperlink at the position: opens the address, or jumps to the slide / the position of the show. */
  onClick = (e) => {
    if (this.isEditing()) return;
    const hit = this.hitTestLink(e);
    if (hit) {
      if ("url" in hit) {
        if (this.getAttribute("link-schemes") === "any") window.open(hit.url, "_blank", "noopener,noreferrer");
        else if (SAFE_LINK.test(hit.url.trim())) window.open(hit.url.trim(), "_blank", "noopener,noreferrer");
        else this.openOtherLink(hit.url.trim());
      } else this.followJump(hit);
      e.preventDefault();
      return;
    }
    if (this.show && !this.show.kiosk && e.button === 0) this.showCommand((ss, now) => ss.next(now, true));
  };
  onMouseMove = (e) => {
    if (this.isEditing()) return;
    this.canvas.style.cursor = this.hitTestLink(e) ? "pointer" : "default";
  };
  /** Follows a jump (`ppaction://hlinksldjump` / `hlinkshowjump`): in the presentation by `goTo`, outside it by changing slides. */
  followJump(t) {
    const n = this.slideCount();
    const cur = this.show ? this.show.ss.index : this.index;
    let to;
    if ("slide" in t) to = t.slide;
    else if (t.show === "end") {
      if (this.show) this.stopPresentation();
      return;
    } else to = t.show === "next" ? cur + 1 : t.show === "previous" ? cur - 1 : t.show === "first" ? 0 : n - 1;
    if (to < 0 || to >= n) return;
    this.selectSlide(to);
  }
  /** The address of the hyperlink under (clientX, clientY), or null (a jump is not an address). */
  hitTestHyperlink(e) {
    const h = this.hitTestLink(e);
    return h && "url" in h ? h.url : null;
  }
  /**
   * The hyperlink under the pointer (0.9.4): the clickable areas of the last frame painted (`linkAreas`) — each text hyperlink
   * where it was drawn, the area on top winning, so a shape that takes the click (a fill, a picture, a table, a chart) hides the
   * links under it and answers with its own click action, if any. Where no area is, the click action of a shape without a fill
   * (the read model's boxes, `SlidesDocument.links`).
   */
  hitTestLink(e) {
    if (this.show?.ss.ended) return null;
    const fit = this.fit();
    if (!fit || this.index < 0 || this.index >= this.slideCount()) return null;
    const doc = this.rustDoc();
    if (!doc) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let boxes;
    try {
      boxes = doc.links(this.index, fit.scale, fit.ox, fit.oy);
    } catch {
      boxes = [];
    }
    if (_UniversalSlidesViewerElement.tsStrict()) return this.hitModelBoxes(boxes, x, y);
    const dpr = window.devicePixelRatio || 1;
    const area = this.linkAreas.length ? this.rustModLoaded?.hitLinkArea(this.linkAreas, x * dpr, y * dpr) ?? null : null;
    if (area?.target) return this.linkHit(area.target);
    const clicks = boxes.filter((b) => b.source === "shape");
    if (area) {
      const own = clicks.find((b) => b.shape === area.shape);
      return own ? this.linkHit(own.target) : null;
    }
    for (let k = clicks.length - 1; k >= 0; k--) {
      const b = clicks[k];
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const hit = this.linkHit(b.target);
      if (hit) return hit;
    }
    return null;
  }
  /**
   * The TS-parity hit-test (`tsStrict`): the read model's boxes (the run's address, the shape's click and the jumps), from the
   * top shape down, the run's address first in a shape — the frozen 0.9.2 viewer's shape-wide rule.
   */
  hitModelBoxes(boxes, x, y) {
    let hit = null;
    for (let k = boxes.length - 1; k >= 0; k--) {
      const b = boxes[k];
      if (hit && b.shape !== hit.shape) break;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const t = b.target;
      if ("show" in t && (t.show === "lastViewed" || t.show === "end" && !this.show)) continue;
      hit = b;
    }
    return hit ? this.linkHit(hit.target) : null;
  }
  /** A link target the viewer follows: an address, a slide (-1: one the viewer does not show), or a show jump that means something here. */
  linkHit(t) {
    if ("url" in t) return { url: t.url };
    if ("slide" in t) return { slide: t.slide };
    if (t.show === "lastViewed" || t.show === "end" && !this.show) return null;
    return { show: t.show };
  }
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 800, h = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }
  /** The fit of the slide in the canvas (origin + EMU→px scale). On the stage (presentation/playback) the slide touches the edges. */
  fit() {
    const z = this.slideSize();
    if (!z) return null;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const margin = this.auto || this.show || this.controlsBuiltIn() ? 0 : 16;
    const aw = W - margin * 2, ah = H - margin * 2;
    if (aw <= 0 || ah <= 0) return null;
    const scale = Math.min(aw / z.w, ah / z.h);
    const sw = z.w * scale, sh = z.h * scale;
    return { ox: (W - sw) / 2, oy: (H - sh) / 2, scale, sw, sh };
  }
  paint() {
    this.paintFrame();
    this.controls?.sync();
    this.a11y?.show(this.slideCount(), this.index, (i) => this.a11yShapes(i), true);
  }
  /** The shapes of slide `i` for the accessible text (the engine's read model). */
  a11yShapes(i) {
    try {
      return this.rustDoc()?.outline(i);
    } catch {
      return void 0;
    }
  }
  /** The file name (from `src`), for the screen reader and the download. */
  fileName() {
    const src = this.getAttribute("src");
    try {
      return src ? decodeURIComponent(src.split(/[?#]/)[0].split("/").pop() ?? "") || null : null;
    } catch {
      return null;
    }
  }
  paintFrame() {
    this.linkAreas = [];
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    if (this.auto) {
      this.paintPlayback(ctx);
      return;
    }
    if (this.show) {
      this.paintShow(ctx);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (this.controlsBuiltIn()) ctx.clearRect(0, 0, W, H);
    else {
      ctx.fillStyle = this.deskColor();
      ctx.fillRect(0, 0, W, H);
    }
    const fit = this.fit();
    if (!fit || this.index < 0 || this.index >= this.slideCount()) {
      if (!this.errorKind) {
        ctx.fillStyle = "#bbb";
        ctx.font = "14px Segoe UI, Arial";
        ctx.fillText(pickLabels(this, TEXT).empty, 20, 30);
      }
      this.badge.textContent = "";
      return;
    }
    this.paintStill(ctx, this.index, fit.scale, fit.ox, fit.oy, this.suppressTextIdx(), this.linkAreas);
    if (!this.controlsBuiltIn()) {
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(fit.ox + 0.5, fit.oy + 0.5, fit.sw - 1, fit.sh - 1);
    }
    this.badge.textContent = `${this.index + 1} / ${this.slideCount()}`;
  }
};
customElements.define("universal-slides-viewer", UniversalSlidesViewerElement);

// src/edit-surface.ts
function shapeRect(sh, fit) {
  const x = sh.xfrm;
  if (!x) return null;
  return { x: fit.ox + x.x * fit.scale, y: fit.oy + x.y * fit.scale, w: x.cx * fit.scale, h: x.cy * fit.scale, rot: (x.rot ?? 0) / 6e4 };
}
function unrotate(r, px, py) {
  if (!r.rot) return [px, py];
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const a = -r.rot * Math.PI / 180;
  const dx = px - cx, dy = py - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}
function selectable(sh) {
  return !sh.inherited && !sh.hidden && !sh.dgmId && !sh.dgmTextOf && !!sh.xfrm;
}
function hitShape(slide, px, py, fit) {
  for (let i = slide.shapes.length - 1; i >= 0; i--) {
    const sh = slide.shapes[i];
    if (!selectable(sh)) continue;
    const r = shapeRect(sh, fit);
    const [x, y] = unrotate(r, px, py);
    const pad = 4;
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) return i;
  }
  return -1;
}
var HANDLES = [["nw", 0, 0], ["n", 0.5, 0], ["ne", 1, 0], ["e", 1, 0.5], ["se", 1, 1], ["s", 0.5, 1], ["sw", 0, 1], ["w", 0, 0.5]];
var HANDLE_CURSOR = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };
function hitHandle(r, px, py) {
  if (r.rot) return null;
  for (const [h, fx, fy] of HANDLES) {
    if (Math.abs(px - (r.x + r.w * fx)) <= 6 && Math.abs(py - (r.y + r.h * fy)) <= 6) return h;
  }
  return null;
}
function resizeFrame(f, h, dx, dy, keepRatio) {
  let { x, y, cx, cy } = f;
  const min = 12700 * 4;
  if (h.includes("w")) {
    x += dx;
    cx -= dx;
  }
  if (h.includes("e")) cx += dx;
  if (h.includes("n")) {
    y += dy;
    cy -= dy;
  }
  if (h.includes("s")) cy += dy;
  if (keepRatio && f.cx > 0 && f.cy > 0 && h.length === 2) {
    const k = Math.max(cx / f.cx, cy / f.cy);
    const ncx = f.cx * k, ncy = f.cy * k;
    if (h.includes("w")) x = f.x + f.cx - ncx;
    if (h.includes("n")) y = f.y + f.cy - ncy;
    cx = ncx;
    cy = ncy;
  }
  if (cx < min) {
    if (h.includes("w")) x -= min - cx;
    cx = min;
  }
  if (cy < min) {
    if (h.includes("n")) y -= min - cy;
    cy = min;
  }
  return { x, y, cx, cy };
}
function drawSelection(ctx, r, color, handles) {
  ctx.save();
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate(r.rot * Math.PI / 180);
  ctx.translate(-cx, -cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.strokeRect(Math.round(r.x) + 0.5, Math.round(r.y) + 0.5, Math.round(r.w), Math.round(r.h));
  if (handles && !r.rot) {
    for (const [, fx, fy] of HANDLES) {
      const hx = r.x + r.w * fx, hy = r.y + r.h * fy;
      ctx.beginPath();
      ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
var TEXT_TYPES = /* @__PURE__ */ new Set([void 0, "title", "ctrTitle", "subTitle", "body", "obj"]);
var FOOTER_TYPES = /* @__PURE__ */ new Set(["dt", "ftr", "sldNum", "hdr"]);
function isEmptyPlaceholder(sh) {
  if (sh.inherited || sh.hidden || sh.phType === void 0 && sh.phIdx === void 0 || FOOTER_TYPES.has(sh.phType ?? "")) return false;
  if (sh.image || sh.table || sh.chartXml) return false;
  return !(sh.txBody?.paragraphs ?? []).some((p) => p.runs.some((r) => r.text.trim() !== ""));
}
function drawPrompts(ctx, slide, fit, L, fontStack, skip) {
  slide.shapes.forEach((sh, i) => {
    if (i === skip || !isEmptyPlaceholder(sh)) return;
    const r = shapeRect(sh, fit);
    if (!r || r.w < 4 || r.h < 4) return;
    ctx.save();
    ctx.strokeStyle = "rgba(128,128,128,.85)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(Math.round(r.x) + 0.5, Math.round(r.y) + 0.5, Math.round(r.w), Math.round(r.h));
    const t = sh.phType;
    const text = t === "title" || t === "ctrTitle" ? L.title : t === "subTitle" ? L.subtitle : TEXT_TYPES.has(t) ? t === void 0 && !sh.txBody ? L.object : L.text : t === "pic" ? L.picture : L.object;
    const p = sh.txBody?.paragraphs[0];
    const pt = p?.endSz ?? (t === "title" || t === "ctrTitle" ? 44 : 24);
    const px = Math.max(6, Math.min(r.h * 0.8, pt * 12700 * fit.scale * (sh.txBody?.fontScale ?? 1)));
    ctx.font = `${px}px ${fontStack}`;
    ctx.fillStyle = "rgba(110,110,110,.95)";
    const algn = p?.align ?? (t === "ctrTitle" || t === "subTitle" ? "ctr" : "l");
    ctx.textAlign = algn === "ctr" ? "center" : algn === "r" ? "right" : "left";
    const anchor = sh.txBody?.anchor ?? (t === "ctrTitle" ? "b" : t === "title" ? "ctr" : "t");
    ctx.textBaseline = anchor === "b" ? "bottom" : anchor === "ctr" ? "middle" : "top";
    const pad = 0.1 * 914400 * fit.scale;
    const tx = algn === "ctr" ? r.x + r.w / 2 : algn === "r" ? r.x + r.w - pad : r.x + pad;
    const ty = anchor === "b" ? r.y + r.h - pad / 2 : anchor === "ctr" ? r.y + r.h / 2 : r.y + pad / 2;
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.fillText(text, tx, ty, Math.max(10, r.w - pad * 2));
    ctx.restore();
  });
}

// src/ed-model.ts
function slideFromWire(s) {
  if (!s.exists) return null;
  const shapes = s.shapes.map((w) => {
    const sh = { id: w.id, name: w.name };
    if (w.inherited) sh.inherited = true;
    if (w.hidden) sh.hidden = true;
    if (w.textBox) sh.isTextBox = true;
    if (w.media) sh.media = true;
    if (w.image) sh.image = true;
    if (w.table) sh.table = true;
    if (w.chart) sh.chartXml = "chart";
    if (w.phType !== void 0) sh.phType = w.phType;
    if (w.phIdx !== void 0) sh.phIdx = w.phIdx;
    if (w.geom !== void 0) sh.geom = w.geom;
    if (w.dgmId !== void 0) sh.dgmId = w.dgmId;
    if (w.dgmTextOf !== void 0) sh.dgmTextOf = w.dgmTextOf;
    if (w.groupIds.length) sh.groupIds = w.groupIds;
    if (w.xfrm) sh.xfrm = { x: w.xfrm.x, y: w.xfrm.y, cx: w.xfrm.cx, cy: w.xfrm.cy, ...w.xfrm.rot !== void 0 ? { rot: w.xfrm.rot } : {} };
    if (w.body) {
      const b = w.body;
      sh.txBody = {
        paragraphs: b.paragraphs.map((p) => {
          const para = {
            runs: p.runs.map((r) => {
              const run = { text: r.text };
              if (r.bold) run.bold = true;
              if (r.italic) run.italic = true;
              if (r.underline) run.underline = true;
              if (r.strike) run.strike = true;
              if (r.sz !== void 0) run.sz = r.sz;
              if (r.font !== void 0) run.font = r.font;
              if (r.color !== void 0) run.color = r.color;
              if (r.hyperlink !== void 0) run.hyperlink = r.hyperlink;
              return run;
            })
          };
          if (p.align !== void 0) para.align = p.align;
          if (p.endSz !== void 0) para.endSz = p.endSz;
          if (p.bullet) para.bullet = true;
          if (p.bulletAutoNum !== void 0) para.bulletAutoNum = p.bulletAutoNum;
          return para;
        })
      };
      if (b.anchor !== void 0) sh.txBody.anchor = b.anchor;
      if (b.fontScale !== void 0) sh.txBody.fontScale = b.fontScale;
    }
    return sh;
  });
  const out = { shapes };
  if (s.bgColor !== void 0) out.bg = { type: "solid", color: s.bgColor };
  const t = s.transition;
  out.timing = {
    hidden: !!s.hidden,
    steps: s.steps.map((st) => ({
      auto: !!st.auto,
      effects: st.effects.map((e) => ({
        presetClass: e.presetClass,
        presetId: e.presetId,
        durMs: e.durMs,
        startMs: e.startMs,
        ...e.nodeType !== void 0 ? { nodeType: e.nodeType } : {},
        ...e.spid !== void 0 ? { target: { spid: e.spid } } : {}
      }))
    })),
    ...t ? {
      transition: {
        type: t.kind,
        attrs: t.dir !== void 0 ? { dir: t.dir } : {},
        durMs: t.durMs,
        advClick: !!t.advClick,
        ...t.advTmMs !== void 0 ? { advTmMs: t.advTmMs } : {}
      }
    } : {}
  };
  return out;
}

// src/edit-journal.ts
var JOURNAL_LIMITS = { maxBytes: 64 * 1024 * 1024, maxEntries: 4096 };
function weight(v, depth = 0) {
  if (v instanceof Uint8Array) return v.byteLength;
  if (typeof v === "string") return v.length * 2;
  if (depth > 8 || v === null || typeof v !== "object") return 8;
  let n = 16;
  for (const x of Object.values(v)) n += weight(x, depth + 1);
  return n;
}
var JournalReplayError = class extends Error {
  constructor(at, cause) {
    super(`uo-slides: the recovery replay failed at call ${at} (${cause instanceof Error ? cause.message : String(cause)})`);
    this.at = at;
    this.cause = cause;
  }
  at;
  cause;
};
var EditJournal = class {
  constructor(base, seed, lang, limits = JOURNAL_LIMITS) {
    this.seed = seed;
    this.lang = lang;
    this.limits = limits;
    this.base = base;
  }
  seed;
  lang;
  limits;
  /** the bytes the session was opened from (or the last checkpoint) */
  base;
  /** the session was dirty at the checkpoint (a fresh session opens clean) */
  baseDirty = false;
  /** the "Maximum number of undos" in force at the base (the replay sets it before the recorded calls) */
  baseLevels = null;
  entries = [];
  payload = 0;
  /** Recorded payload (bytes). */
  get bytes() {
    return this.payload;
  }
  /** Records a completed call. Consecutive UI states fold into the last one (only the one before a command matters). */
  record(e) {
    const last = this.entries[this.entries.length - 1];
    if (e.k === "ui" && last?.k === "ui") {
      this.entries[this.entries.length - 1] = e;
      return;
    }
    if (e.k === "clean") this.baseDirty = false;
    this.entries.push(e);
    this.payload += weight(e);
  }
  /** The journal grew past its limits: the element folds it into a new base (`checkpoint`). */
  get full() {
    return this.payload > this.limits.maxBytes || this.entries.length > this.limits.maxEntries;
  }
  /** A new base: the session's package now (`save()`), and whether it was dirty; the recorded calls go. */
  checkpoint(base, dirty, levels = this.baseLevels) {
    this.base = base;
    this.baseDirty = dirty;
    this.baseLevels = levels;
    this.entries.length = 0;
    this.payload = 0;
  }
  /** Keeps only the first `n` entries (a replay that failed at `n`: the rest cannot be rebuilt). */
  truncate(n) {
    if (n >= this.entries.length) return;
    this.entries.length = n;
    this.payload = this.entries.reduce((s, e) => s + weight(e), 0);
  }
  /**
   * Replays the first `count` entries on `s` (a session freshly opened on `base`, given `seed` and `lang`). Throws
   * `JournalReplayError` with the index of the call that failed.
   */
  replay(s, count = this.entries.length) {
    let sid = -1;
    if (this.baseLevels !== null) {
      try {
        s.setUndoLevels(this.baseLevels);
      } catch (cause) {
        throw new JournalReplayError(0, cause);
      }
    }
    for (let i = 0; i < count; i++) {
      const e = this.entries[i];
      try {
        switch (e.k) {
          case "op": {
            let op = e.op;
            if (op.t === "pasteShape") {
              if (e.same && sid < 0) sid = s.id;
              op = { ...op, clip: { ...op.clip, sourceId: e.same ? sid : 0 } };
            }
            s.apply(op);
            break;
          }
          case "undo":
            s.undo();
            break;
          case "redo":
            s.redo();
            break;
          case "ui":
            s.setUi(e.index, e.shape);
            break;
          case "clean":
            s.markClean();
            break;
          case "fonts":
            s.setFontEmbedding(e.o);
            break;
          case "levels":
            s.setUndoLevels(e.n);
            break;
        }
      } catch (cause) {
        throw new JournalReplayError(i, cause);
      }
    }
  }
};

// src/universal-slides.ts
var EMU_PER_PX = 9525;
var PROMPTS = {
  en: { title: "Click to add title", subtitle: "Click to add subtitle", text: "Click to add text", picture: "Picture", object: "Content" },
  pt: { title: "Clique para adicionar um t\xEDtulo", subtitle: "Clique para adicionar um subt\xEDtulo", text: "Clique para adicionar texto", picture: "Imagem", object: "Conte\xFAdo" },
  es: { title: "Haz clic para agregar t\xEDtulo", subtitle: "Haz clic para agregar subt\xEDtulo", text: "Haz clic para agregar texto", picture: "Imagen", object: "Contenido" }
};
var CHROME_ATTRS = /* @__PURE__ */ new Set(["topbar", "bottombar", "toolbar", "hidden-commands"]);
var UniversalSlidesElement = class _UniversalSlidesElement extends UniversalSlidesViewerElement {
  /** Editor inline da shape de texto (criado em `beginEditShape`). */
  editor = null;
  editingShape = null;
  /** Opção "incorporar fontes no arquivo" desta apresentação (lida do
   *  presentation.xml ao abrir; padrões do PowerPoint num deck sem a opção). */
  fontEmbedding = { ...DEFAULT_EMBEDDING.slides };
  /** PowerPoint's "Maximum number of undos" (gate P1): 20 by default, 3 to 150. */
  undoLevelsValue = 20;
  /** Forma selecionada (índice no slide atual) — só com a interface embutida. */
  selected = null;
  /** Interface embutida ligada: seleção por clique, arrastar, alças, teclas. */
  interactive = false;
  /** Zoom (1 = tamanho real a 96 dpi); null = ajustar à janela. */
  zoomLevel = null;
  pan = { x: 0, y: 0 };
  deskCss = "#3c3c3c";
  /** Nome do documento (sem extensão) e onde o host o guarda. */
  docName = "";
  /** @internal onde o host guarda o arquivo (Electron: caminho) — volta no saveFile. */
  documentPath = null;
  /** Integração opcional com o app hospedeiro (Electron/PWA) — ver UniversalSlidesHost. */
  appHost = null;
  /** A link the viewer does not open itself (file:, paths, registered protocols): the host's openLink, else nothing. */
  openOtherLink(url) {
    const host = this.appHost;
    if (!host?.openLink || !url) return;
    try {
      void Promise.resolve(host.openLink(url)).catch(() => void 0);
    } catch {
    }
  }
  // ───────────────────────── the engine session ─────────────────────────
  // The PACKAGE is the engine's: every edit, undo/redo and the save (with fonts) go through the editing session of the wasm module
  // (`uo-slides-editor.wasm`) over the SAME deck the viewer paints (thumbnails, still slide, presentation). The answers name the
  // parts that changed (no copy of the package here); every read is a query of the session. Record: core/docs/modules/
  // uo-bindings.md "Slides Rust-only (as built)".
  /** the editing session (null while opening, recovering, or after a failure the journal could not repair) */
  rx = null;
  /** the editor's engine code (one per page, shared by every editor element): the load in progress and the loaded module */
  static rxMod = null;
  static rxLibShared = null;
  static rxVmShared = null;
  get rxLib() {
    return _UniversalSlidesElement.rxLibShared;
  }
  rxSeq = 0;
  rxOpening = Promise.resolve();
  /** the state the last answer gave (undo/redo, dirty, font option) */
  rxState = null;
  static editorSource;
  /** the recovery journal of the open session (`edit-journal.ts`) */
  journal = null;
  /** a recovery in progress (the session died: the journal replays on a fresh instance) */
  recovering = null;
  /** the sessions recoveries replaced for the open presentation: a clip copied in one of them is a clip of this presentation */
  pastSessions = /* @__PURE__ */ new WeakSet();
  /**
   * Where the engine comes from: with the editor on the page the configured .wasm must be the EDITOR's (`uo-slides-editor.wasm`,
   * which has everything of the viewer too — ONE module per page, the first load wins). Without it, the package's.
   */
  static configureEngine(source) {
    super.configureEngine(source);
    _UniversalSlidesElement.editorSource = source;
  }
  /**
   * Resolves when the open of the presentation in the engine finished (with or without success: `us-loaded` /
   * `us-engine-error`), or a recovery after a trap (`us-engine-recovered`).
   */
  rustReady() {
    return this.rxOpening;
  }
  /** The session in use, or null. A session the module took down with it (a trap) starts the recovery and answers null. */
  rxLive() {
    const s = this.rx;
    if (!s) return null;
    if (!s.freed) return s;
    this.rxStopped(new Error("uo-slides: the editor instance stopped"));
    return null;
  }
  /** A call into the session: a trap (or a module already dead) starts the recovery, then the error propagates. */
  rxCall(s, f) {
    try {
      return f();
    } catch (error) {
      if (s.freed && this.rx === s) this.rxStopped(error);
      throw error;
    }
  }
  /** the viewer's engine side (rust-engine.ts), loaded with the editor's; null until loaded */
  get rxVm() {
    return _UniversalSlidesElement.rxVmShared;
  }
  /** the slides read from the session (`slideAt`), by index; emptied at every answer that changed the package */
  rxSlides = [];
  /** The editor's and the viewer's engine code (dynamic import; once). */
  rxLoad() {
    const E = _UniversalSlidesElement;
    return E.rxMod ??= import("./chunks/rust-editor-Q2TGJXV2.js").then(async (lib) => {
      E.rxVmShared = await this.loadRustEngine();
      E.rxLibShared = lib;
      return lib;
    }).catch((e) => {
      E.rxMod = null;
      throw e;
    });
  }
  /** The editor's code and .wasm load now (`loadPptx`/`newPresentation` then open synchronously). */
  rxPreload() {
    if (!this.wasmAvailable()) return Promise.resolve();
    return this.rxLoad().then((lib) => lib.preload(_UniversalSlidesElement.editorSource)).catch(() => {
    });
  }
  /** The module is ready: opening and creating presentations is synchronous. */
  rxReadyNow() {
    return !!this.rxLib && !!this.rxVm && this.rxLib.ready(_UniversalSlidesElement.editorSource);
  }
  /**
   * Opens the presentation in the session. With the module ready, synchronously (throws for an invalid file, the current
   * presentation stays); before that (or a .ppt, whose converter is asynchronous) the open completes later: `rustReady()`
   * resolves, `us-loaded` goes out, a failure is `us-engine-error` (a module that cannot load shows the error box too).
   */
  loadRx(bytes) {
    if (this.rxReadyNow()) {
      const s = this.rxLib.openSessionSync(bytes, _UniversalSlidesElement.editorSource);
      if (s) {
        this.installRx(s, bytes);
        return;
      }
    }
    const seq = ++this.rxSeq;
    this.rxOpening = (async () => {
      let lib;
      try {
        lib = await this.rxLoad();
        await lib.preload(_UniversalSlidesElement.editorSource);
      } catch (error) {
        if (seq === this.rxSeq) this.engineUnavailable("loadFailed", error);
        return;
      }
      try {
        const s = await lib.openSession(bytes, _UniversalSlidesElement.editorSource);
        if (seq !== this.rxSeq) {
          s.free();
          return;
        }
        this.installRx(s, bytes);
      } catch (error) {
        if (seq !== this.rxSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
      }
    })();
  }
  /**
   * The open session becomes the element's presentation (the viewer paints through it). `journal`: a recovery (the session was
   * rebuilt from it): the slide, the selection and the font option stay, no `us-loaded`.
   */
  installRx(s, bytes, journal) {
    const vm = this.rxVm;
    s.setMirror(false);
    const lang = journal?.lang ?? this.textLang();
    const seed = journal?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
    if (!journal) {
      s.setTextLang(lang);
      s.setRandomSeed(seed);
      s.setUndoLevels(this.undoLevelsValue);
    }
    const rs = new vm.RustSlides({
      fontStack: this.fontStackFor,
      image: (part) => {
        const e = this.imageCache.get(part);
        return e?.ready ? e.img : null;
      },
      source: () => void 0,
      prepared: () => {
        if (this.isConnected) this.paint();
      }
    });
    rs.adopt(s.doc);
    const prev = this.rx;
    this.rxSeq++;
    this.rx = s;
    this.rxState = s.state().state;
    this.rxSlides = [];
    this.journal = journal ?? new EditJournal(bytes, seed, lang);
    if (!journal) this.journal.baseLevels = this.undoLevelsValue;
    if (!journal) {
      this.fontEmbedding = { ...DEFAULT_EMBEDDING.slides };
      this.selected = null;
      this.pan = { x: 0, y: 0 };
      this.pastSessions = /* @__PURE__ */ new WeakSet();
    }
    this.installRustDeck(bytes, rs, !!journal, this.rxState.index);
    if (journal) this.selectById(this.rxState.selected ?? null);
    prev?.free();
    this.notifyDirty();
  }
  /** Records a completed call in the journal; past its limits the journal folds into a new base (the session's package now). */
  journalRecord(e) {
    const j = this.journal, s = this.rx;
    if (!j || !s) return;
    j.record(e);
    if (!j.full) return;
    try {
      j.checkpoint(s.save(), !!this.rxState?.dirty, this.undoLevelsValue);
    } catch {
    }
  }
  /**
   * The module stopped under the session (a trap here, or in another element of the page: one module per page). The presentation
   * is rebuilt on a fresh instance from the journal: the base bytes reopened, the recorded calls replayed (the call that met the
   * dead module never completed, so the state is the one before it). `us-engine-error` (`recovering: true`) now,
   * `us-engine-recovered` (`replayed`, `dropped`) when it is back; `rustReady()` resolves then. A replay that fails again
   * keeps the calls before the failing one; without a journal (or when even the base cannot open) the presentation is gone.
   */
  rxStopped(error) {
    if (this.recovering || !this.rx) return;
    const journal = this.journal;
    this.pastSessions.add(this.rx);
    if (this.editor) this.cancelEditShape();
    this.stopStageLater();
    this.disposeRx();
    this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error, recovering: !!journal } }));
    if (!journal) return;
    const seq = this.rxSeq;
    const run = this.recovering = (async () => {
      const total = journal.entries.length;
      try {
        const lib = await this.rxLoad();
        for (let attempt = 0; attempt < 3; attempt++) {
          await lib.preload(_UniversalSlidesElement.editorSource);
          const s = await lib.openSession(journal.base, _UniversalSlidesElement.editorSource);
          if (seq !== this.rxSeq) {
            s.free();
            return;
          }
          s.setMirror(false);
          s.setTextLang(journal.lang);
          s.setRandomSeed(journal.seed);
          try {
            journal.replay(s);
          } catch (e) {
            s.free();
            if (!(e instanceof JournalReplayError) || attempt === 2) throw e;
            journal.truncate(e.at);
            continue;
          }
          this.installRx(s, journal.base, journal);
          this.dispatchEvent(new CustomEvent("us-engine-recovered", {
            detail: { engine: "rust", replayed: journal.entries.length, dropped: total - journal.entries.length }
          }));
          return;
        }
      } catch (e) {
        if (seq !== this.rxSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error: e, recovering: false } }));
      }
    })().finally(() => {
      if (this.recovering === run) this.recovering = null;
    });
    this.rxOpening = run;
  }
  /** Drops the session (the viewer drops the document; the session drops the editor). */
  disposeRx() {
    this.rxSeq++;
    const s = this.rx;
    this.rx = null;
    this.rxState = null;
    this.rxSlides = [];
    this.journal = null;
    if (s) {
      this.adoptRust(null);
      s.free();
    }
  }
  /** Slide `i` read from the session (kept until the next change of the package), or undefined. */
  rxSlide(i) {
    const s = this.rxLive();
    if (!s || i < 0) return void 0;
    let v = this.rxSlides[i];
    if (v === void 0) {
      try {
        const a = s.query({ t: "slide", i });
        v = a.t === "slide" ? slideFromWire(a) : null;
      } catch {
        v = null;
      }
      this.rxSlides[i] = v;
    }
    return v ?? void 0;
  }
  /** Slide `i` as the editor reads it. */
  slideAt(i) {
    return this.rxSlide(i);
  }
  /** Number of slides of the open presentation. */
  slideTotal() {
    return this.rx ? this.slideCount() : 0;
  }
  /** Slide `i` exists. */
  hasSlide(i) {
    return !!this.rx && i >= 0 && i < this.slideTotal();
  }
  /** A presentation is open. */
  hasDoc() {
    return this.rx !== null;
  }
  /** Width and height of the slide in EMU (16:9 without a presentation). */
  slideEmu() {
    return (this.rx ? this.slideSize() : null) ?? { w: 12192e3, h: 6858e3 };
  }
  /**
   * An answer: what changed in the package (names only) drops the slides read, the pictures of media parts and the notes; the
   * current slide and the selection come from the session; a command that failed THROWS after that (the package stayed).
   */
  rxSync(r, label) {
    const changed = r.changes.length > 0;
    this.rxState = r.state;
    if (changed) {
      for (const c of r.changes) if (c.name.startsWith("ppt/media/")) this.imageCache.delete(c.name);
      this.rxSlides = [];
      this.rustDeckChanged(r.state.index);
    } else {
      this.index = Math.max(0, Math.min(r.state.index, Math.max(0, this.slideTotal() - 1)));
    }
    this.selectById(r.state.selected ?? null);
    if (r.outcome.t === "err") {
      this.paint();
      throw new Error(r.outcome.v);
    }
    if (changed && label) this.afterEdit(label);
    return changed;
  }
  /** The UI state before a command (current slide, selected shape): the session keeps it in the undo step. */
  rxUi(s) {
    const ui = this.editState();
    const r = this.rxCall(s, () => s.setUi(this.index, ui.shapeId));
    this.rxState = r.state;
    this.journalRecord({ k: "ui", index: this.index, shape: ui.shapeId });
  }
  /** An editing command: the answer, already applied; throws when the command failed. */
  rxRun(s, op, label, record) {
    if (this.editor && label !== "typing") this.commitEditShape();
    this.rxUi(s);
    const r = this.rxCall(s, () => s.apply(op));
    if (r.outcome.t === "ok") this.journalRecord({ ...record, k: "op", op });
    this.rxSync(r, label);
    return r;
  }
  colorScheme;
  constructor() {
    super();
    this.canvas.addEventListener("dblclick", this.onDblClick);
    this.badge.classList.add("us-badge");
    this.colorScheme = new ColorSchemeWatcher(this.host, this, (theme) => {
      this.readDesk();
      this.paint();
      this.dispatchEvent(new CustomEvent("us-theme-change", { detail: { theme } }));
    });
    this.wrap.addEventListener("pointerdown", this.onSurfaceDown, true);
    this.wrap.addEventListener("mousemove", this.onSurfaceHover, true);
    this.wrap.addEventListener("click", this.onSurfaceClick, true);
    this.wrap.addEventListener("dblclick", this.onSurfaceDblClick, true);
    this.wrap.addEventListener("keydown", this.onSurfaceKey, true);
    this.wrap.addEventListener("wheel", this.onSurfaceWheel, { capture: true, passive: false });
  }
  // ───────────────────────── atributos e ciclo de vida ─────────────────────────
  static get observedAttributes() {
    return [...super.observedAttributes, ...CHROME_ATTRS, "theme"];
  }
  attributeChangedCallback(name, oldV, newV) {
    if (name === "theme") {
      this.applyColorScheme();
      return;
    }
    if (CHROME_ATTRS.has(name)) {
      if (this.isConnected) void this.updateChrome();
      return;
    }
    super.attributeChangedCallback(name, oldV, newV);
    if (name === "lang" && this.isConnected && this.chromeActive()) void this.updateChrome();
  }
  connectedCallback() {
    super.connectedCallback();
    _UniversalSlidesElement.registry.connect(this);
    this.applyColorScheme();
    this.unsubscribeChromeLang ??= onBrowserLangChange(() => {
      if (!this.hasAttribute("lang") && this.chromeActive()) void this.updateChrome();
    });
    if (this.chromeActive()) void this.updateChrome();
  }
  /** The editor's module (`uo-slides-editor.wasm`) loads when the element connects; `src` waits for it. */
  preloadRust() {
    return this.rxPreload();
  }
  /** The editor opens presentations in its own session (the viewer's loader stays out of it). */
  opensOwnDecks() {
    return false;
  }
  /** The module stopped under the session (seen by a paint or a count): the journal recovery. */
  rustStopped(error) {
    this.rxStopped(error);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    _UniversalSlidesElement.registry.disconnect(this);
    this.unsubscribeChromeLang?.();
    this.unsubscribeChromeLang = null;
    if (this.chromeLoaded) void import("./chunks/chrome-6ANCJREE.js").then((m) => {
      if (!this.isConnected) m.teardownChrome(this);
    });
  }
  unsubscribeChromeLang = null;
  /** Barra superior (menus/ferramentas, painel de miniaturas e anotações). */
  get topbar() {
    return this.hasAttribute("topbar");
  }
  set topbar(v) {
    this.toggleAttribute("topbar", v);
  }
  /** Barra de status (slide n de N, anotações, modos de exibição, zoom). */
  get bottombar() {
    return this.hasAttribute("bottombar");
  }
  set bottombar(v) {
    this.toggleAttribute("bottombar", v);
  }
  chromeActive() {
    return this.topbar || this.bottombar;
  }
  chromeReq = 0;
  chromeLoaded = false;
  chromeSync = null;
  /** (Re)monta as barras conforme os atributos (carregadas sob demanda). */
  async updateChrome() {
    const req = ++this.chromeReq;
    if (!this.chromeActive()) {
      if (!this.chromeLoaded) return;
      const m2 = await import("./chunks/chrome-6ANCJREE.js");
      if (req === this.chromeReq) m2.teardownChrome(this);
      return;
    }
    const m = await import("./chunks/chrome-6ANCJREE.js");
    if (req !== this.chromeReq || !this.isConnected) return;
    this.chromeLoaded = true;
    const lang = uiLang(this);
    const handle = m.setupChrome(this, {
      topbar: this.topbar,
      bottombar: this.bottombar,
      lang,
      contributions: this.toolbarContributions(lang, m.barKit)
    });
    this.chromeSync = handle.sync;
    this.chromeNotice = handle.setNotice;
    if (this.noticeState) handle.setNotice(this.noticeState.el, this.noticeState.tone);
  }
  chromeNotice = null;
  noticeState = null;
  /**
   * Faixa de aviso do hospedeiro, entre a linha de título/menus e as
   * ferramentas (como o <universal-write>). Sobrevive à troca de barra e de
   * idioma; só aparece com `topbar`. `null` tira o aviso.
   */
  setNotice(el, options = {}) {
    this.noticeState = el ? { el, tone: options.tone ?? "info" } : null;
    this.chromeNotice?.(el, options.tone);
  }
  /** Elemento do aviso atual (setNotice), ou null. */
  get notice() {
    return this.noticeState?.el ?? null;
  }
  /** @internal as barras montaram/desmontaram: superfície de edição e tema. */
  setChromeMounted(on) {
    this.interactive = on;
    if (on) {
      this.colorScheme.connect();
      this.readDesk();
    } else {
      this.colorScheme.disconnect();
      this.deskCss = "#3c3c3c";
      this.selected = null;
      this.chromeSync = null;
      this.chromeNotice = null;
      this.zoomLevel = null;
    }
    this.resize();
    this.paint();
  }
  /** @internal partes do shadow DOM que as barras rearranjam. */
  chromeParts() {
    return { root: this.host, wrap: this.wrap, canvas: this.canvas };
  }
  /** Lê a cor da mesa (fundo do palco, `--us-desk`) para o canvas. */
  readDesk() {
    if (!this.interactive || typeof getComputedStyle !== "function") return;
    const v = getComputedStyle(this.wrap).backgroundColor;
    if (v && v !== "rgba(0, 0, 0, 0)" && v !== "transparent") this.deskCss = v;
  }
  deskColor() {
    return this.interactive ? this.deskCss : super.deskColor();
  }
  // ───────────────────────── claro/escuro ─────────────────────────
  /** Tema efetivo da interface ('light' | 'dark'), pelo `color-scheme` do contexto ou `theme`. */
  get effectiveTheme() {
    return this.colorScheme.connected ? this.colorScheme.scheme : this.colorScheme.refresh();
  }
  uiColorMode = null;
  /** @internal barras: a escolha do menu Exibir › Tema (null = herdar o contexto). */
  setUiColorMode(mode) {
    this.uiColorMode = mode;
    this.applyColorScheme();
  }
  /** `theme` (ou a escolha do menu) → `color-scheme` no host; `auto`/ausente herda. */
  applyColorScheme() {
    const attr = this.getAttribute("theme");
    const m = attr !== null ? attr : this.uiColorMode;
    const t = themeMode(m);
    forceColorScheme(this.host, t === "auto" ? null : t);
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }
  // ───────────────────────── plugins ─────────────────────────
  static registry = new PluginRegistry({
    name: "universal-slides",
    install: (el, plugin) => {
      if (el.plugins.has(plugin.id)) return false;
      el.use(plugin);
      return true;
    },
    uninstall: (el, plugin) => {
      if (el.plugins.get(plugin.id) === plugin) el.unuse(plugin.id);
    }
  });
  /** Registra um plugin para TODAS as instâncias (como o `Quill.register`). */
  static register(plugin) {
    _UniversalSlidesElement.registry.register(plugin);
  }
  /** Tira um plugin do registro global e das instâncias que o receberam por ele. */
  static unregister(id) {
    return _UniversalSlidesElement.registry.unregister(id);
  }
  plugins = /* @__PURE__ */ new Map();
  pluginCleanups = /* @__PURE__ */ new Map();
  /** Instala um plugin nesta instância. */
  use(plugin) {
    if (!plugin.id.trim()) throw new Error("plugin.id is required");
    if (this.plugins.has(plugin.id)) throw new Error(`plugin already installed: ${plugin.id}`);
    this.plugins.set(plugin.id, plugin);
    try {
      const cleanup = plugin.setup?.({ editor: this });
      if (cleanup) this.pluginCleanups.set(plugin.id, cleanup);
    } catch (error) {
      this.plugins.delete(plugin.id);
      throw error;
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    this.dispatchEvent(new CustomEvent("us-plugin-added", { detail: { id: plugin.id } }));
  }
  /** Remove o plugin (e os itens dele nas barras). */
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
    this.dispatchEvent(new CustomEvent("us-plugin-removed", { detail: { id } }));
    return true;
  }
  pluginIds() {
    return [...this.plugins.keys()];
  }
  toolbarContributions(lang, ui) {
    const out = [];
    const kit = { ...ui, createBarButton: (o) => ui.createBarButton({ lang, ...o }) };
    for (const plugin of this.plugins.values()) {
      if (!plugin.toolbar) continue;
      try {
        out.push(plugin.toolbar({ editor: this, lang, theme: this.effectiveTheme, ui: kit }));
      } catch (e) {
        console.warn(`[universal-slides] plugin "${plugin.id}": toolbar failed`, e);
      }
    }
    return out;
  }
  hiddenCommandList = null;
  /**
   * Ids ocultos nas barras, menus e atalhos — comandos (`new`, `open`,
   * `print`…), menus (`file`), grupos e guias. Atributo `hidden-commands`
   * (vírgula ou espaço) ou esta propriedade.
   */
  get hiddenCommands() {
    return this.hiddenCommandList ?? (this.getAttribute("hidden-commands") ?? "").split(/[\s,]+/).filter(Boolean);
  }
  set hiddenCommands(ids) {
    this.hiddenCommandList = [...ids];
    if (this.chromeActive() && this.isConnected) void this.updateChrome();
  }
  // ───────────────────────── documento ─────────────────────────
  /**
   * Opens a presentation in the editing session. With the module ready it opens at once (a file the engine refuses THROWS and the
   * current presentation stays); before that, or for a `.ppt`, it opens when the module arrives (`rustReady()`, `us-loaded` or
   * `us-engine-error`).
   */
  loadPptx(bytes) {
    if (this.editor) this.cancelEditShape();
    if (!this.wasmAvailable()) {
      super.loadPptx(bytes);
      return;
    }
    this.loadRx(bytes);
  }
  /**
   * Abre uma apresentação como o Arquivo › Abrir das barras: carrega, dá o
   * nome (título) e guarda onde o host a mantém (`path`, para "Salvar").
   * .ppt é convertido para .pptx. Lança se os bytes não são uma apresentação.
   */
  openPresentation(bytes, opts = {}) {
    this.loadPptx(bytes);
    this.documentPath = opts.path ?? null;
    this.documentName = (opts.name ?? "").replace(/\.(pptx|pptm|ppsx|ppsm|potx|ppt|pps)$/i, "");
  }
  /**
   * A new blank presentation (one empty title slide): the engine's blank deck (`uo_slides_editor_blank`), at once with the module
   * ready, else when it arrives (`rustReady()`).
   */
  newPresentation(opts = {}) {
    this.documentPath = null;
    this.documentName = "";
    if (!this.wasmAvailable()) {
      this.engineUnavailable("noWasm", new Error("WebAssembly is not available"));
      return;
    }
    const o = { wide: (opts.aspect ?? "16:9") === "16:9", lang: this.textLang(), now: (/* @__PURE__ */ new Date()).toISOString().replace(/\.\d+Z$/, "Z") };
    if (this.rxReadyNow()) {
      this.loadRx(this.rxLib.blankBytesSync(o, _UniversalSlidesElement.editorSource));
      return;
    }
    const seq = ++this.rxSeq;
    this.rxOpening = (async () => {
      let lib;
      try {
        lib = await this.rxLoad();
        await lib.preload(_UniversalSlidesElement.editorSource);
      } catch (error) {
        if (seq === this.rxSeq) this.engineUnavailable("loadFailed", error);
        return;
      }
      try {
        const bytes = await lib.blankBytes(o, _UniversalSlidesElement.editorSource);
        if (seq !== this.rxSeq) return;
        const outer = this.rxOpening;
        this.loadRx(bytes);
        if (this.rxOpening !== outer) await this.rxOpening;
      } catch (error) {
        if (seq !== this.rxSeq) return;
        this.dispatchEvent(new CustomEvent("us-engine-error", { detail: { engine: "rust", error } }));
      }
    })();
  }
  /** Nome da apresentação (sem extensão) — o título das barras e o nome sugerido ao salvar. */
  get documentName() {
    return this.docName;
  }
  set documentName(v) {
    if (v === this.docName) return;
    this.docName = v;
    this.dispatchEvent(new CustomEvent("us-title-change", { detail: { name: v } }));
  }
  /** Há alterações não salvas (desde a abertura ou o último `markClean()`). */
  isDirty() {
    if (!this.rxLive() || !this.rxState) return false;
    return !!this.rxState.dirty || !!this.journal?.baseDirty;
  }
  /** O documento foi salvo pelo hospedeiro: o estado atual passa a ser o "limpo". */
  markClean() {
    const s = this.rxLive();
    if (s) {
      this.rxState = this.rxCall(s, () => s.markClean()).state;
      this.journalRecord({ k: "clean" });
    }
    this.notifyDirty();
  }
  lastDirty = false;
  notifyDirty() {
    const d = this.isDirty();
    if (d === this.lastDirty) return;
    this.lastDirty = d;
    this.dispatchEvent(new CustomEvent("us-dirty", { detail: { dirty: d } }));
  }
  /** Idioma gravado no texto novo (`lang` dos runs): o da interface. */
  textLang() {
    return uiLocale(uiLang(this));
  }
  /**
   * PowerPoint's "Maximum number of undos" (File > Options > Advanced): how many steps Undo can walk back. 20 by default, as
   * PowerPoint; clamped to PowerPoint's range 3-150. Lowering it drops the oldest steps at once. Kept across presentations.
   */
  get undoLevels() {
    return this.undoLevelsValue;
  }
  set undoLevels(n) {
    const v = Math.min(150, Math.max(3, Math.trunc(Number(n)) || 20));
    this.undoLevelsValue = v;
    const s = this.rxLive();
    if (s) {
      this.rxState = this.rxCall(s, () => s.setUndoLevels(v)).state;
      this.journalRecord({ k: "levels", n: v });
      this.notifyDirty();
    }
  }
  // ───────────────────────── fontes no arquivo ─────────────────────────
  /** Opção "incorporar fontes no arquivo" desta apresentação. */
  getFontEmbedding() {
    if (this.rx && this.rxState) return { ...this.fontEmbedding, embed: !!this.rxState.embed, subset: !!this.rxState.subset };
    return { ...this.fontEmbedding };
  }
  /** Muda a opção (vale no próximo `savePptx`). */
  setFontEmbedding(settings) {
    this.fontEmbedding = { ...this.fontEmbedding, ...settings };
    const s = this.rxLive();
    if (s) {
      const o = {};
      if (settings.embed !== void 0) o.embed = settings.embed;
      if (settings.subset !== void 0) o.subset = settings.subset;
      this.rxState = this.rxCall(s, () => s.setFontEmbedding(o)).state;
      this.journalRecord({ k: "fonts", o });
    }
    this.notifyDirty();
  }
  /**
   * The .pptx bytes with the font option applied: the engine plans and writes the embedded faces (the files come from the one
   * resolver, the rule of `planFontEmbedding`); the rest of the package byte for byte. On: adds the used families not yet in the
   * file (the 4 variants, as PowerPoint); off: removes the embedded ones. What was left out goes in `us-font-embedding`.
   */
  async savePptx() {
    if (!this.hasDoc()) throw new Error("No presentation loaded");
    if (this.editor) this.commitEditShape();
    const s = this.rxLive();
    if (!s) throw new Error(this.recovering ? "uo-slides: the presentation is being recovered after an engine failure" : "No presentation loaded");
    const req = this.rxCall(s, () => s.fontRequests());
    const faces = await this.rxLib.answerFontRequests(this.fontResolver, req.requests);
    if (this.rx !== s || s.freed) throw new Error("uo-slides: the presentation changed during the save");
    const out = this.rxCall(s, () => s.saveWithFonts(faces));
    this.dispatchEvent(new CustomEvent("us-font-embedding", {
      detail: {
        embedded: out.embedded,
        skipped: out.skipped.map((k) => ({ family: k.family, reason: k.reason === "alreadyEmbedded" ? "already-embedded" : k.reason }))
      }
    }));
    return out.bytes;
  }
  /** O editor tem a própria interface: sem a barra de controles do viewer. */
  controlsBuiltIn() {
    return false;
  }
  /** O editor mostra os slides ocultos (miniatura esmaecida, Slide › Mostrar). */
  skipHiddenSlides() {
    return false;
  }
  isEditing() {
    return this.editingShape !== null;
  }
  suppressTextIdx() {
    return this.editingShape && this.editingShape.slide === this.index ? this.editingShape.shapeIdx : void 0;
  }
  selectSlide(i) {
    if (this.editingShape) this.commitEditShape();
    if (i !== this.index) this.selected = null;
    super.selectSlide(i);
  }
  // ───────────────────────── edição: passo de desfazer ─────────────────────────
  editState() {
    const sh = this.selected !== null ? this.slideAt(this.index)?.shapes[this.selected] : void 0;
    return { index: this.index, shapeId: sh && !sh.inherited ? sh.id : null };
  }
  /** Seleciona pelo id da forma no slide atual (depois de reler o modelo). */
  selectById(id) {
    if (id === null) {
      this.selected = null;
      return;
    }
    const i = this.slideAt(this.index)?.shapes.findIndex((s) => !s.inherited && s.id === id) ?? -1;
    this.selected = i >= 0 ? i : null;
  }
  afterEdit(kind) {
    this.paint();
    this.dispatchEvent(new CustomEvent("us-change", { detail: { kind, index: this.index } }));
    this.notifyDirty();
  }
  canUndo() {
    return this.rxLive() && this.rxState ? !!this.rxState.canUndo : false;
  }
  canRedo() {
    return this.rxLive() && this.rxState ? !!this.rxState.canRedo : false;
  }
  /** motor Rust: desfazer/refazer na sessão; a resposta traz as partes de volta e o slide/seleção do passo. */
  rxHistory(s, redo) {
    if (this.editor) this.commitEditShape();
    this.rxUi(s);
    const r = this.rxCall(s, () => redo ? s.redo() : s.undo());
    this.journalRecord({ k: redo ? "redo" : "undo" });
    if (r.outcome.t === "ok" && r.outcome.v.t === "bool" && !r.outcome.v.v) {
      this.rxSync(r, null);
      return;
    }
    for (const c of r.changes) if (c.name.startsWith("ppt/media/")) this.imageCache.delete(c.name);
    this.rxState = r.state;
    this.rxSlides = [];
    this.rustDeckChanged(r.state.index);
    this.selectById(r.state.selected ?? null);
    this.afterEdit(redo ? "redo" : "undo");
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: this.index } }));
  }
  /** Desfaz a última edição. */
  undo() {
    const s = this.rxLive();
    if (s) this.rxHistory(s, false);
  }
  /** Refaz a edição desfeita. */
  redo() {
    const s = this.rxLive();
    if (s) this.rxHistory(s, true);
  }
  // ───────────────────────── slides ─────────────────────────
  /** Layouts da apresentação (de todos os masters). */
  getLayouts() {
    const rs = this.rxLive();
    if (!rs) return [];
    const a = this.rxCall(rs, () => rs.query({ t: "layouts" }));
    return a.t === "layouts" ? a.v.map((l) => ({ path: l.path, master: l.master, name: l.name, type: l.type })) : [];
  }
  /** Layout (caminho da parte) do slide `i`. */
  getSlideLayout(i = this.index) {
    const rs = this.rxLive();
    if (!rs) return void 0;
    const a = this.rxCall(rs, () => rs.query({ t: "slideLayout", i }));
    return a.t === "layout" ? a.value : void 0;
  }
  /**
   * Slide novo DEPOIS do atual, a partir de `layout` (caminho; padrão: o
   * layout do slide atual — depois de um Slide de Título, o "Título e
   * Conteúdo", como o app). Vira o slide atual; devolve o índice.
   */
  addSlide(layout) {
    if (!this.hasDoc()) {
      this.newPresentation();
      if (!this.hasDoc()) return -1;
    }
    const at = this.slideTotal() ? this.index + 1 : 0;
    const path = layout ?? this.defaultNewLayout();
    if (!path) return -1;
    const rs = this.rxLive();
    if (!rs) return -1;
    this.rxRun(rs, { t: "addSlide", layout: path }, "newSlide");
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: this.index } }));
    return at;
  }
  defaultNewLayout() {
    const layouts = this.getLayouts();
    const cur = this.getSlideLayout();
    const info = layouts.find((l) => l.path === cur);
    if (info?.type === "title") {
      const next = layouts.find((l) => l.master === info.master && l.type === "obj") ?? layouts.find((l) => l.master === info.master && l.type === "tx");
      if (next) return next.path;
    }
    return cur ?? layouts.find((l) => l.type === "obj")?.path ?? layouts[0]?.path;
  }
  /** Duplica o slide `i` (com as anotações) logo depois dele. Devolve o índice da cópia. */
  duplicateSlide(i = this.index) {
    if (!this.hasSlide(i)) return -1;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "duplicateSlide", i }, "duplicateSlide");
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: this.index } }));
    return i + 1;
  }
  /** Exclui o slide `i`. */
  deleteSlide(i = this.index) {
    if (!this.hasSlide(i)) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "deleteSlide", i }, "deleteSlide");
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: this.index } }));
  }
  /** Move o slide de `from` para `to`. */
  moveSlide(from, to) {
    if (from === to || !this.hasSlide(from) || to < 0 || to >= this.slideTotal()) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "moveSlide", from, to }, "moveSlide");
    this.dispatchEvent(new CustomEvent("us-slide", { detail: { index: this.index } }));
  }
  /** Slide oculto na apresentação? */
  isSlideHidden(i = this.index) {
    return !!this.slideAt(i)?.timing?.hidden;
  }
  /** Oculta/mostra o slide na apresentação. */
  setSlideHidden(hidden, i = this.index) {
    if (!this.hasSlide(i)) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setSlideHidden", i, hidden }, "hideSlide");
  }
  /** Troca o layout do slide. */
  setSlideLayout(layout, i = this.index) {
    if (!this.hasSlide(i)) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setSlideLayout", i, layout }, "layout");
  }
  /** Fundo sólido do slide (`null` volta a herdar). `'all'` aplica a todos. */
  setSlideBackground(color, i = this.index) {
    const rs = this.rxLive();
    if (rs) {
      this.rxRun(rs, { t: "setSlideBackground", target: i === "all" ? { t: "all" } : { t: "slide", v: i }, ...color !== null ? { color } : {} }, "background");
    }
  }
  /** Transição de entrada do slide `i` (null se não houver). */
  getSlideTransition(i = this.index) {
    const t = this.slideAt(i)?.timing?.transition;
    if (!t || t.type === "none" && t.advTmMs === void 0 && t.advClick) return null;
    const spec = { type: t.type, advanceOnClick: t.advClick };
    const dir = t.attrs["dir"];
    if (dir) spec.dir = dir;
    if (t.advTmMs !== void 0) spec.advanceAfterMs = t.advTmMs;
    spec.speed = t.durMs >= 1e3 ? "slow" : t.durMs >= 700 ? "med" : "fast";
    return spec;
  }
  /** Grava a transição (`null` tira) no slide `i` ou em todos (`'all'`). */
  setSlideTransition(t, i = this.index) {
    const rs = this.rxLive();
    if (rs) {
      this.rxRun(rs, { t: "setSlideTransition", target: i === "all" ? { t: "all" } : { t: "slide", v: i }, ...t ? { spec: t } : {} }, "transition");
    }
  }
  /** Tamanho do slide em EMU (16:9 padrão sem apresentação). */
  getSlideSize() {
    const s = this.slideEmu();
    return { width: s.w, height: s.h };
  }
  /** Largura ÷ altura do slide. */
  getSlideAspect() {
    const s = this.getSlideSize();
    return s.width / s.height;
  }
  /** Cor de fundo própria do slide (`null` = herda do layout/master ou não é cor sólida). */
  getSlideBackgroundColor(i = this.index) {
    const bg = this.slideAt(i)?.bg;
    return bg?.type === "solid" && bg.color ? bg.color : null;
  }
  /**
   * Animações do slide (sequência principal, em ordem), só para LEITURA: o
   * editor reproduz e visualiza as animações do arquivo, mas não as cria nem edita.
   */
  getSlideAnimations(i = this.index) {
    const timing = this.slideAt(i)?.timing;
    const shapes = this.slideAt(i)?.shapes ?? [];
    const out = [];
    timing?.steps.forEach((st, k) => st.effects.forEach((e, j) => {
      const sh = e.target ? shapes.find((s) => !s.inherited && s.id === e.target.spid) : void 0;
      const trigger = e.nodeType === "withEffect" ? "with" : e.nodeType === "afterEffect" ? "after" : e.nodeType === "clickEffect" ? "click" : j === 0 ? st.auto ? "after" : "click" : "with";
      out.push({
        step: k,
        trigger,
        presetClass: e.presetClass,
        presetId: e.presetId,
        durMs: Number.isFinite(e.durMs) ? e.durMs : -1,
        delayMs: e.startMs,
        ...e.target ? { shapeId: e.target.spid } : {},
        ...sh ? { shapeName: sh.name } : {}
      });
    }));
    return out;
  }
  /** "Configurar apresentação" gravado no arquivo. */
  getShowSettings() {
    const s = (this.rx ? this.rustSession()?.document?.showSettings() : null) ?? {};
    return { loop: !!s.loop, useTimings: s.useTimings ?? true, showAnimation: s.showAnimation ?? true, kiosk: !!s.kiosk };
  }
  setShowSettings(s) {
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setShowSettings", ...s }, "showSettings");
  }
  // ───────────────────────── seleção ─────────────────────────
  /** Forma selecionada (índice no slide atual) ou null. */
  getSelectedShape() {
    return this.selected;
  }
  /** Seleciona uma forma do slide atual (null tira a seleção). */
  selectShape(i) {
    if (this.editor) this.commitEditShape();
    const sh = i !== null ? this.slideAt(this.index)?.shapes[i] : void 0;
    const next = sh && selectable(sh) ? i : null;
    if (next === this.selected) return;
    this.selected = next;
    this.paint();
    this.dispatchEvent(new CustomEvent("us-selection", { detail: { index: this.index, shape: next } }));
  }
  /** Forma alvo das ações: a que está sendo editada ou a selecionada. */
  target(i) {
    const idx = i ?? this.editingShape?.shapeIdx ?? this.selected;
    if (idx === null || idx === void 0) return null;
    const shape = this.slideAt(this.index)?.shapes[idx];
    return shape && !shape.inherited ? { shape, index: idx } : null;
  }
  /** O que a forma `i` (padrão: a selecionada) é e o que dá para fazer com ela. */
  getShapeInfo(i) {
    const t = this.target(i);
    if (!t) return null;
    const sh = t.shape;
    const kind = sh.media ? "media" : sh.image && !sh.txBody ? "picture" : sh.table ? "table" : sh.chartXml ? "chart" : sh.geom === "line" || sh.geom?.startsWith("straightConnector") ? "line" : sh.txBody && (sh.isTextBox || sh.phType !== void 0 || sh.phIdx !== void 0) ? "text" : sh.dgmId ? "other" : "shape";
    const info = {
      index: t.index,
      id: sh.id,
      name: sh.name,
      kind,
      text: kind === "text" || kind === "shape",
      movable: !sh.groupIds?.length && !!sh.xfrm
    };
    if (sh.phType !== void 0 || sh.phIdx !== void 0) info.placeholder = sh.phType ?? "obj";
    if (sh.xfrm) info.frame = { x: sh.xfrm.x, y: sh.xfrm.y, cx: sh.xfrm.cx, cy: sh.xfrm.cy };
    return info;
  }
  /** Formatação do texto da forma (o 1º run com texto e o 1º parágrafo). */
  getTextFormat(i) {
    const t = this.target(i);
    const body = t?.shape.txBody;
    if (!body) return null;
    const para = body.paragraphs.find((p) => p.runs.some((r) => r.text)) ?? body.paragraphs[0];
    const run = para?.runs.find((r) => r.text && r.text !== "\n");
    return {
      bold: !!run?.bold,
      italic: !!run?.italic,
      underline: !!run?.underline,
      strike: !!run?.strike,
      size: run?.sz ?? para?.endSz,
      font: run?.font,
      color: run?.color,
      align: para?.align ?? "l",
      bullet: para?.bulletAutoNum ? "number" : para?.bullet ? "bullet" : "none"
    };
  }
  // ───────────────────────── texto e formatação ─────────────────────────
  /** Troca o texto da forma (uma linha por parágrafo; parágrafos iguais ficam como estavam). */
  setShapeText(text, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setShapeText", shape: t.shape.id, text }, "text");
  }
  /** Formatação de caractere em TODO o texto da forma (negrito, itálico, tamanho, fonte, cor…). */
  formatText(f, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "formatText", shape: t.shape.id, f }, "format");
  }
  /** Alterna negrito/itálico/sublinhado/tachado (pelo estado do 1º run, como o app). */
  toggleTextFormat(k, i) {
    const cur = this.getTextFormat(i);
    if (!cur) return;
    this.formatText({ [k]: !cur[k] }, i);
  }
  /** Aumentar/Diminuir Tamanho da Fonte (os degraus do app), em cada run. */
  growFont(dir = 1, i) {
    const t = this.target(i);
    if (!t) return;
    const base = this.getTextFormat(i)?.size ?? 18;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "growFont", shape: t.shape.id, dir, base }, "fontSize");
  }
  /** Alinhamento dos parágrafos da forma. */
  alignText(algn, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "alignText", shape: t.shape.id, algn }, "align");
  }
  /** Marcadores/numeração dos parágrafos da forma. */
  setBullets(kind, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setBullets", shape: t.shape.id, kind }, "bullets");
  }
  /** Limpar toda a formatação de caractere do texto da forma. */
  clearFormatting(i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "clearFormatting", shape: t.shape.id }, "clearFormat");
  }
  /** Hiperlink em todo o texto da forma (`null` tira). */
  setLink(url, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setLink", shape: t.shape.id, ...url !== null ? { url } : {} }, "link");
  }
  /** Hiperlink do texto da forma (o 1º run com link), ou null. */
  getLink(i) {
    const t = this.target(i);
    for (const p of t?.shape.txBody?.paragraphs ?? []) for (const r of p.runs) if (r.hyperlink) return r.hyperlink;
    return null;
  }
  // ───────────────────────── formas ─────────────────────────
  /** Retângulo padrão de uma forma nova: centralizado, `w`×`h` EMU (limitados ao slide). */
  centered(w, h) {
    const { w: W, h: H } = this.slideEmu();
    const cx = Math.min(w, W * 0.9), cy = Math.min(h, H * 0.9);
    return { x: (W - cx) / 2, y: (H - cy) / 2, cx, cy };
  }
  insertWith(label, op, record) {
    if (!this.slideTotal()) this.addSlide();
    const rs = this.rxLive();
    if (!rs) return -1;
    const r = this.rxRun(rs, op, label, record);
    const v = r.outcome.t === "ok" ? r.outcome.v : null;
    if (!v || v.t !== "shape" || v.value === void 0) return -1;
    this.selectById(v.value);
    this.paint();
    this.dispatchEvent(new CustomEvent("us-selection", { detail: { index: this.index, shape: this.selected } }));
    return this.selected ?? -1;
  }
  /** Caixa de texto nova (selecionada). Devolve o índice da forma. */
  insertTextBox(text = "", frame) {
    const W = this.slideEmu().w;
    const f = frame ?? this.centered(W * 0.4, 12700 * 40);
    return this.insertWith("textBox", { t: "insertTextBox", text, frame: f });
  }
  /** Forma predefinida nova (geometria do Office, ex. 'rect', 'ellipse', 'rightArrow'). */
  insertShape(prst, frame) {
    const side = Math.round(this.slideEmu().h * 0.3);
    const f = frame ?? (prst === "line" ? { ...this.centered(side * 1.5, 0), cy: 0 } : this.centered(prst === "rect" || prst === "roundRect" ? side * 1.5 : side, side));
    return this.insertWith("shape", { t: "insertShape", prst, frame: f });
  }
  /** Imagem nova (PNG/JPEG/GIF/BMP/WebP/SVG), no tamanho natural limitado ao slide. */
  async insertImage(bytes, mime, frame) {
    let f = frame;
    if (!f) {
      const size = await imageSize(bytes, mime);
      const { w: W, h: H } = this.slideEmu();
      let w = (size?.w ?? 640) * EMU_PER_PX, h = (size?.h ?? 480) * EMU_PER_PX;
      const k = Math.min(1, W * 0.8 / w, H * 0.8 / h);
      w *= k;
      h *= k;
      f = { x: (W - w) / 2, y: (H - h) / 2, cx: w, cy: h };
    }
    return this.insertWith("image", { t: "insertImage", bytes, mime, frame: f });
  }
  /** Posição/tamanho da forma (EMU). */
  setShapeFrame(frame, i) {
    const t = this.target(i);
    if (!t || t.shape.groupIds?.length) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setShapeFrame", shape: t.shape.id, frame }, "frame");
  }
  /** Preenchimento da forma (`null` = sem preenchimento). */
  setShapeFill(color, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setShapeFill", shape: t.shape.id, ...color !== null ? { color } : {} }, "fill");
  }
  /** Contorno da forma (`null` = sem contorno). */
  setShapeOutline(color, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setShapeOutline", shape: t.shape.id, ...color !== null ? { color } : {} }, "outline");
  }
  /** Trazer para a frente / Enviar para trás (um nível ou tudo). */
  arrangeShape(mode, i) {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "arrangeShape", shape: t.shape.id, mode }, "arrange");
  }
  /** Exclui a forma (e as animações dela). */
  deleteShape(i) {
    const t = this.target(i);
    if (!t) return;
    if (this.editor) this.cancelEditShape();
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "deleteShape", shape: t.shape.id }, "deleteShape");
    this.dispatchEvent(new CustomEvent("us-selection", { detail: { index: this.index, shape: null } }));
  }
  /**
   * Copia a forma (XML + relações; imagens com os bytes): o que `pasteShape`
   * cola neste ou em outro `<universal-slides>`. null = não dá para copiar
   * (forma dentro de grupo, decoração do layout).
   */
  copyShape(i) {
    const t = this.target(i);
    if (!t || !this.hasDoc() || t.shape.groupIds?.length) return null;
    const rs = this.rxLive();
    if (!rs) return null;
    this.rxUi(rs);
    const bytes = this.rxCall(rs, () => rs.copyShape(t.shape.id));
    return bytes ? this.rxLib.clipFromRust(bytes, rs, rs) : null;
  }
  /**
   * Cola uma forma copiada no slide atual (selecionada). Colada no MESMO
   * slide de onde veio, desloca um pouco (não fica por cima da original).
   * Devolve o índice, ou -1 (forma que depende de partes que não dá para levar).
   */
  pasteShape(clip) {
    if (!this.slideTotal()) this.addSlide();
    const rs = this.rxLive();
    if (!rs) return -1;
    const same = clip.source === rs || this.pastSessions.has(clip.source);
    const wire = this.rxCall(rs, () => this.rxLib.clipToWire(clip, rs, same));
    return this.insertWith("paste", { t: "pasteShape", clip: wire }, { same });
  }
  /** Duplica a forma no mesmo slide (Ctrl+D). Devolve o índice da cópia. */
  duplicateShape(i) {
    const clip = this.copyShape(i);
    return clip ? this.pasteShape(clip) : -1;
  }
  // ───────────────────────── anotações ─────────────────────────
  /** Dá para escrever anotações no slide (sem master de anotações, o primeiro registro cria um). */
  canEditNotes(i = this.index) {
    return this.hasDoc() && this.hasSlide(i);
  }
  /** Grava as anotações do orador do slide `i`. false = nada mudou (ou não há slide). */
  setSlideNotes(text, i = this.index) {
    if (!this.canEditNotes(i) || this.getSlideNotes(i) === text) return false;
    const rs = this.rxLive();
    if (!rs) return false;
    const r = this.rxRun(rs, { t: "setSlideNotes", i, text }, "notes");
    return r.outcome.t === "ok" && r.outcome.v.t === "bool" && r.outcome.v.v;
  }
  // ───────────────────────── propriedades ─────────────────────────
  getProperties() {
    const rs = this.rxLive();
    if (!rs) return {};
    const a = this.rxCall(rs, () => rs.query({ t: "properties" }));
    if (a.t !== "properties") return {};
    const out = {};
    for (const k of ["title", "subject", "author", "keywords", "description", "lastModifiedBy", "created", "modified"]) {
      const v = a[k];
      if (v !== void 0) out[k] = v;
    }
    return out;
  }
  setProperties(p) {
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "setProperties", ...p }, "properties");
  }
  // ───────────────────────── localizar e substituir ─────────────────────────
  /** Formas cujo texto contém `query` (slides em ordem, formas em ordem). */
  findText(query, opts = {}) {
    if (!query) return [];
    const rs = this.rxLive();
    if (!rs) return [];
    const a = this.rxCall(rs, () => rs.query({ t: "findShapes", query, matchCase: !!opts.matchCase }));
    return a.t === "found" ? a.v.map((h) => ({ slide: h.slide, shape: h.shape })) : [];
  }
  /**
   * Substitui no texto das formas (dentro de cada trecho de mesma formatação):
   * em `hit` (uma forma) ou em toda a apresentação. Devolve quantas trocas.
   */
  replaceText(query, replacement, opts = {}) {
    const hits = opts.hit ? [opts.hit] : this.findText(query, opts);
    if (!hits.length) return 0;
    const rs = this.rxLive();
    if (!rs) return 0;
    const id = opts.hit ? this.slideAt(opts.hit.slide)?.shapes[opts.hit.shape]?.id : void 0;
    if (opts.hit && id === void 0) return 0;
    const r = this.rxRun(rs, {
      t: "replaceText",
      query,
      replacement,
      matchCase: !!opts.matchCase,
      ...opts.hit && id !== void 0 ? { hit: { f0: opts.hit.slide, f1: id } } : {}
    }, "replace");
    return r.outcome.t === "ok" && r.outcome.v.t === "count" ? r.outcome.v.v : 0;
  }
  // ───────────────────────── visualizar ─────────────────────────
  /**
   * Visualizar a transição (`'transition'`) ou as animações (`'animations'`)
   * do slide atual, no próprio palco do editor; para sozinho no fim.
   */
  previewSlide(kind) {
    const i = this.index;
    if (!this.slideAt(i)) return;
    if (this.editor) this.commitEditShape();
    const tl = this.play({ from: i, defaultSlideMs: 6e5 });
    const ps = tl.slides.find((s) => s.index === i);
    if (!ps) {
      this.stopPlayback();
      return;
    }
    const end = kind === "animations" ? Math.max(ps.animStartMs, ps.animEndMs) : ps.animStartMs;
    const ms = Math.max(0, end - ps.startMs) + 400;
    const run = this.auto;
    window.setTimeout(() => {
      if (this.auto === run) {
        this.stopPlayback();
        this.selectSlide(i);
      }
    }, ms);
  }
  // ───────────────────────── zoom ─────────────────────────
  /** Zoom em uso (1 = 100%, tamanho real a 96 dpi), também com "ajustar à janela". */
  getZoom() {
    const f = this.fit();
    if (f) this.lastZoom = f.scale * EMU_PER_PX;
    return this.lastZoom;
  }
  lastZoom = 1;
  /** Zoom (1 = 100%) ou `'fit'` (ajustar à janela). */
  setZoom(z) {
    this.zoomLevel = z === "fit" ? null : Math.max(0.1, Math.min(4, z));
    this.pan = { x: 0, y: 0 };
    this.paint();
    this.dispatchEvent(new CustomEvent("us-zoom", { detail: { zoom: this.getZoom(), fit: this.zoomLevel === null } }));
  }
  /** Está em "ajustar à janela"? */
  isZoomFit() {
    return this.zoomLevel === null;
  }
  fit() {
    const base = super.fit();
    const size = this.slideSize();
    if (!base || this.zoomLevel === null || this.auto || this.show || !size) return base;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const scale = this.zoomLevel / EMU_PER_PX;
    const sw = size.w * scale, sh = size.h * scale;
    const m = 16;
    const maxX = Math.max(0, sw + 2 * m - W), maxY = Math.max(0, sh + 2 * m - H);
    this.pan.x = Math.max(0, Math.min(this.pan.x, maxX));
    this.pan.y = Math.max(0, Math.min(this.pan.y, maxY));
    const ox = maxX > 0 ? m - this.pan.x : (W - sw) / 2;
    const oy = maxY > 0 ? m - this.pan.y : (H - sh) / 2;
    return { ox, oy, scale, sw, sh };
  }
  // ───────────────────────── pintura da superfície ─────────────────────────
  paint() {
    super.paint();
    if (!this.interactive || this.auto || this.show) return;
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    const ctx = this.canvas.getContext("2d");
    if (!slide || !fit || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPrompts(ctx, slide, fit, pickLabels(this, PROMPTS), this.fontStackFor("Calibri"), this.editingShape?.shapeIdx);
    const sel = this.selected !== null ? slide.shapes[this.selected] : void 0;
    if (sel && !this.editor) {
      const r = shapeRect(sel, fit);
      if (r) drawSelection(ctx, r, "#2b7cd3", !sel.groupIds?.length);
    }
  }
  // ───────────────────────── superfície: mouse e teclado ─────────────────────────
  drag = null;
  surfaceActive(e) {
    return this.interactive && !this.auto && !this.show && e.composedPath()[0] === this.canvas;
  }
  canvasPoint(e) {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  onSurfaceDown = (e) => {
    if (!this.surfaceActive(e) || e.button !== 0) return;
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    if (this.editor) this.commitEditShape();
    const [x, y] = this.canvasPoint(e);
    const cur = this.selected !== null ? slide.shapes[this.selected] : void 0;
    if (cur?.xfrm && !cur.groupIds?.length) {
      const h = hitHandle(shapeRect(cur, fit), x, y);
      if (h) {
        this.startDrag(e, h, this.selected, cur);
        return;
      }
    }
    const hit = hitShape(slide, x, y, fit);
    if (hit < 0) {
      this.selectShape(null);
      return;
    }
    if (hit !== this.selected) this.selectShape(hit);
    const sh = slide.shapes[hit];
    if (sh.xfrm && !sh.groupIds?.length) this.startDrag(e, "move", hit, sh);
    this.canvas.focus();
  };
  startDrag(e, kind, id, sh) {
    const x = sh.xfrm;
    this.drag = { kind, id, startX: e.clientX, startY: e.clientY, orig: { x: x.x, y: x.y, cx: x.cx, cy: x.cy }, moved: false, pointer: e.pointerId };
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
    }
    this.canvas.addEventListener("pointermove", this.onDragMove);
    this.canvas.addEventListener("pointerup", this.onDragEnd);
    this.canvas.addEventListener("pointercancel", this.onDragEnd);
    e.preventDefault();
  }
  onDragMove = (e) => {
    const d = this.drag;
    const fit = this.fit();
    const sh = d ? this.slideAt(this.index)?.shapes[d.id] : void 0;
    if (!d || !fit || !sh?.xfrm) return;
    const dx = (e.clientX - d.startX) / fit.scale, dy = (e.clientY - d.startY) / fit.scale;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
    d.moved = true;
    const f = d.kind === "move" ? { ...d.orig, x: d.orig.x + (e.shiftKey && Math.abs(dy) > Math.abs(dx) ? 0 : dx), y: d.orig.y + (e.shiftKey && Math.abs(dx) >= Math.abs(dy) ? 0 : dy) } : resizeFrame(d.orig, d.kind, dx, dy, e.shiftKey || !!sh.image);
    sh.xfrm = { ...sh.xfrm, x: f.x, y: f.y, cx: f.cx, cy: f.cy };
    this.paint();
  };
  onDragEnd = (e) => {
    const d = this.drag;
    this.drag = null;
    this.canvas.removeEventListener("pointermove", this.onDragMove);
    this.canvas.removeEventListener("pointerup", this.onDragEnd);
    this.canvas.removeEventListener("pointercancel", this.onDragEnd);
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
    }
    if (!d?.moved) return;
    const sh = this.slideAt(this.index)?.shapes[d.id];
    if (!sh?.xfrm) return;
    const f = { x: sh.xfrm.x, y: sh.xfrm.y, cx: sh.xfrm.cx, cy: sh.xfrm.cy };
    sh.xfrm = { ...sh.xfrm, ...d.orig };
    if (e.type === "pointercancel") {
      this.paint();
      return;
    }
    this.setShapeFrame(f, d.id);
  };
  onSurfaceHover = (e) => {
    if (!this.surfaceActive(e) || this.drag) return;
    e.stopPropagation();
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const [x, y] = this.canvasPoint(e);
    const cur = this.selected !== null ? slide.shapes[this.selected] : void 0;
    const h = cur?.xfrm && !cur.groupIds?.length ? hitHandle(shapeRect(cur, fit), x, y) : null;
    const hit = h ? -1 : hitShape(slide, x, y, fit);
    const over = hit >= 0 ? slide.shapes[hit] : void 0;
    this.canvas.style.cursor = h ? HANDLE_CURSOR[h] : over ? over.groupIds?.length ? "default" : hit === this.selected ? "move" : "pointer" : "default";
  };
  onSurfaceClick = (e) => {
    if (!this.surfaceActive(e)) return;
    if (e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
  };
  onSurfaceDblClick = (e) => {
    if (!this.surfaceActive(e)) return;
    e.stopPropagation();
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const [x, y] = this.canvasPoint(e);
    const hit = hitShape(slide, x, y, fit);
    if (hit < 0) return;
    if (this.getShapeInfo(hit)?.text) {
      this.beginEditShape(hit);
      e.preventDefault();
    }
  };
  onSurfaceKey = (e) => {
    if (!this.surfaceActive(e) || e.defaultPrevented || this.editor) return;
    const k = e.key;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (this.selected === null) {
      if ((k === "f" || k === "F") && plain) e.stopPropagation();
      return;
    }
    const info = this.getShapeInfo();
    if (!info) return;
    const done = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (k.length === 1 && plain && info.text) {
      e.stopPropagation();
      this.beginEditShape(info.index);
      return;
    }
    if (k === "Escape") {
      this.selectShape(null);
      done();
      return;
    }
    if ((k === "Delete" || k === "Backspace") && !e.ctrlKey && !e.metaKey) {
      this.deleteShape();
      done();
      return;
    }
    if ((k === "Enter" || k === "F2") && info.text) {
      this.beginEditShape(info.index);
      done();
      return;
    }
    if (k === "Tab") {
      const slide = this.slideAt(this.index);
      const ids = slide.shapes.map((s, i) => selectable(s) ? i : -1).filter((i) => i >= 0);
      const pos = ids.indexOf(info.index);
      const next = ids[(pos + (e.shiftKey ? -1 : 1) + ids.length) % ids.length];
      if (next !== void 0) this.selectShape(next);
      done();
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const a = arrows[k];
    if (a && info.movable && info.frame && !e.altKey) {
      const step = e.ctrlKey || e.metaKey ? 12700 : 91440;
      this.setShapeFrame({ ...info.frame, x: info.frame.x + a[0] * step, y: info.frame.y + a[1] * step });
      done();
    }
  };
  wheelAt = 0;
  onSurfaceWheel = (e) => {
    if (!this.interactive || this.auto || this.show || e.composedPath()[0] !== this.canvas) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) {
      this.setZoom(Math.round(this.getZoom() * (e.deltaY < 0 ? 1.1 : 1 / 1.1) * 100) / 100);
      return;
    }
    const f = this.fit();
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const overflows = !!f && this.zoomLevel !== null && (f.sw + 32 > W || f.sh + 32 > H);
    if (overflows) {
      this.pan.x += e.shiftKey ? e.deltaY : e.deltaX;
      this.pan.y += e.shiftKey ? 0 : e.deltaY;
      this.paint();
      return;
    }
    const now = (window.performance ?? Date).now();
    if (now - this.wheelAt < 220 || Math.abs(e.deltaY) < 1) return;
    this.wheelAt = now;
    if (e.deltaY > 0) this.next();
    else this.prev();
  };
  onDblClick = (e) => {
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    for (let i = slide.shapes.length - 1; i >= 0; i--) {
      const sh = slide.shapes[i];
      if (!sh.txBody || !sh.xfrm || sh.inherited || sh.dgmId || sh.dgmTextOf) continue;
      const sx = fit.ox + sh.xfrm.x * fit.scale;
      const sy = fit.oy + sh.xfrm.y * fit.scale;
      const sw = sh.xfrm.cx * fit.scale;
      const sh2 = sh.xfrm.cy * fit.scale;
      if (x >= sx && x <= sx + sw && y >= sy && y <= sy + sh2) {
        this.beginEditShape(i);
        e.preventDefault();
        return;
      }
    }
  };
  // ───────────────────────── EDIÇÃO DE TEXTO ─────────────────────────
  /**
   * Entra em modo edição numa shape de texto. Cria um `<div contenteditable>`
   * sobre o `xfrm` da shape. Sem as barras: Enter (sem Shift) e Esc
   * commitam/cancelam; com as barras (como o app): Enter quebra o parágrafo e
   * Esc sai gravando. O commit grava no pacote: parágrafo que não mudou fica
   * como estava; o que mudou mantém o parágrafo (nível, marcador,
   * alinhamento) e a formatação do 1º run dele.
   */
  beginEditShape(shapeIdx) {
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const sh = slide.shapes[shapeIdx];
    if (!sh || !sh.xfrm || sh.inherited || !sh.txBody && !(this.interactive && this.getShapeInfo(shapeIdx)?.text)) return;
    if (this.editor) this.commitEditShape();
    this.editingShape = { slide: this.index, shapeIdx };
    this.selected = this.interactive ? shapeIdx : this.selected;
    const paragraphs = sh.txBody?.paragraphs ?? [];
    const initialText = paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n");
    const left = fit.ox + sh.xfrm.x * fit.scale;
    const top = fit.oy + sh.xfrm.y * fit.scale;
    const w = sh.xfrm.cx * fit.scale;
    const h = sh.xfrm.cy * fit.scale;
    const firstRun = paragraphs.find((p) => p.runs.length)?.runs[0];
    const pt = firstRun?.sz ?? paragraphs[0]?.endSz ?? (sh.phType === "title" || sh.phType === "ctrTitle" ? 40 : 18);
    const px = pt * 12700 * fit.scale;
    const color = firstRun?.color ?? "#000000";
    const font = firstRun?.font ?? "Calibri";
    const align = paragraphs[0]?.align;
    const div = document.createElement("div");
    div.contentEditable = "true";
    div.spellcheck = false;
    div.textContent = initialText;
    div.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${w}px;min-height:${h}px;padding:4px;border:2px dashed #ff7043;outline:none;background:rgba(255,255,255,.92);color:${color};font:${firstRun?.italic ? "italic " : ""}${firstRun?.bold ? "700 " : ""}${px}px ${this.fontStackFor(font, !!firstRun?.bold, !!firstRun?.italic)};text-align:${align === "ctr" ? "center" : align === "r" ? "right" : "left"};white-space:pre-wrap;z-index:5;box-sizing:border-box;`;
    this.wrap.appendChild(div);
    this.editor = div;
    div.focus();
    const range = document.createRange();
    range.selectNodeContents(div);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    const pptKeys = this.interactive;
    let suppressBlur = false;
    div.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !pptKeys) {
        ev.preventDefault();
        suppressBlur = true;
        this.commitEditShape();
        this.canvas.focus();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        suppressBlur = true;
        if (pptKeys) this.commitEditShape();
        else this.cancelEditShape();
        this.canvas.focus();
      }
    });
    div.addEventListener("blur", () => {
      if (suppressBlur || !this.editingShape) return;
      this.commitEditShape();
    });
    this.paint();
    this.dispatchEvent(new CustomEvent("us-selection", { detail: { index: this.index, shape: this.selected } }));
  }
  /** Commita a edição: grava o texto no pacote e relê o slide. */
  commitEditShape() {
    if (!this.editor || !this.editingShape) return;
    const text = this.editor.innerText.replace(/\r\n/g, "\n").replace(/\n$/, "");
    const { slide: slideIdx, shapeIdx } = this.editingShape;
    const sh = this.slideAt(slideIdx)?.shapes[shapeIdx];
    this.editor.remove();
    this.editor = null;
    this.editingShape = null;
    const before = sh ? (sh.txBody?.paragraphs ?? []).map((p) => p.runs.map((r) => r.text).join("")).join("\n") : "";
    if (!sh || !this.hasSlide(slideIdx) || !this.hasDoc() || text === before) {
      this.paint();
      return;
    }
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: "typing", slide: slideIdx, shape: sh.id, text }, "typing");
    this.dispatchEvent(new CustomEvent("us-shape-edit", {
      detail: { slide: slideIdx, shapeIdx, text }
    }));
    this.paint();
  }
  /** Descarta a edição em curso (texto original mantido). */
  cancelEditShape() {
    if (!this.editor) return;
    this.editor.remove();
    this.editor = null;
    this.editingShape = null;
    this.paint();
  }
  /** Forma em edição de texto (índice no slide atual) ou null. */
  getEditingShape() {
    return this.editingShape && this.editingShape.slide === this.index ? this.editingShape.shapeIdx : null;
  }
};
async function imageSize(bytes, mime) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (bytes[0] === 137 && bytes[1] === 80) return { w: dv.getUint32(16), h: dv.getUint32(20) };
    if (bytes[0] === 71 && bytes[1] === 73) return { w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
    if (bytes[0] === 66 && bytes[1] === 77) return { w: dv.getInt32(18, true), h: Math.abs(dv.getInt32(22, true)) };
    if (bytes[0] === 255 && bytes[1] === 216) {
      let p = 2;
      while (p < bytes.length - 8) {
        if (bytes[p] !== 255) {
          p++;
          continue;
        }
        const m = bytes[p + 1];
        if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) return { h: dv.getUint16(p + 5), w: dv.getUint16(p + 7) };
        p += 2 + dv.getUint16(p + 2);
      }
    }
  } catch {
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
      const s = { w: bmp.width, h: bmp.height };
      bmp.close();
      return s;
    } catch {
    }
  }
  return null;
}
customElements.define("universal-slides", UniversalSlidesElement);

// demo/main.ts
var bridge = window.universalSlides;
FontResolver.shared().configure({
  baseUrl: "./fonts",
  host: bridge?.listFonts && bridge.resolveFonts ? { list: bridge.listFonts, resolve: bridge.resolveFonts } : null
});
var us = document.getElementById("us");
var setTitle = (t) => {
  document.title = `${t} \u2014 Universal Slides`;
};
if (bridge) {
  const enc = new TextEncoder();
  const host = {
    openFile: bridge.openPptx ? () => bridge.openPptx() : void 0,
    // o shell grava direto no caminho já conhecido e só pergunta no Salvar como
    saveFile: bridge.saveFile ? async (data, o) => bridge.saveFile({ suggestedName: o.name, bytes: data, ...o.path ? { path: o.path } : {} }) : void 0,
    exportFile: bridge.exportFile ? async (kind, name, data) => {
      const r = await bridge.exportFile({
        suggestedName: name,
        format: kind,
        bytes: async () => {
          const d = await data();
          return typeof d === "string" ? enc.encode(d) : d;
        }
      });
      return r?.name ?? null;
    } : void 0,
    print: bridge.print ? async (o) => {
      await bridge.print(o);
    } : void 0,
    setDirty: bridge.setDirty ? (d, n) => bridge.setDirty(d, n) : void 0,
    onSaveBeforeClose: bridge.onSaveBeforeClose ? (cb) => bridge.onSaveBeforeClose(cb) : void 0,
    closeWindow: bridge.closeWindow ? () => bridge.closeWindow() : void 0,
    // hyperlinks the component does not open itself: Word's hyperlink security notice in the main process
    openLink: bridge.openLink ? (u) => bridge.openLink(u) : void 0,
    setTitleTheme: bridge.setTitleTheme ? (d) => bridge.setTitleTheme(d) : void 0,
    setTitle,
    // janela sem moldura (titleBarOverlay): a linha de título reserva os controles e arrasta a janela
    windowControlsOverlay: true
  };
  us.appHost = host;
} else {
  us.appHost = { setTitle };
}
(async () => {
  let fromOs = false;
  if (bridge?.onOpenFile) {
    bridge.onOpenFile((doc) => {
      fromOs = true;
      try {
        us.openPresentation(new Uint8Array(doc.bytes), { name: doc.name, path: doc.path ?? null });
        return true;
      } catch (e) {
        console.error(e);
        return false;
      }
    });
    await new Promise((r) => setTimeout(r, 150));
    if (fromOs) return;
  }
  for (const [url, name] of [["/samples/showcase_animado.pptx", "showcase_animado.pptx"], ["/samples/reference.pptx", "reference.pptx"]]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      if (fromOs) return;
      us.openPresentation(new Uint8Array(await res.arrayBuffer()), { name });
      return;
    } catch {
    }
  }
  if (!fromOs) us.newPresentation();
})();
