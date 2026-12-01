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
      console.warn(`[${this.hooks.name}] plugin "${plugin.id}": ${what === "install" ? "instala\xE7\xE3o" : "remo\xE7\xE3o"} falhou`, e);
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

export {
  PluginRegistry,
  themeMode,
  forceColorScheme,
  ColorSchemeWatcher
};
