// The chrome kit of `engine="rust"` (wave B, W3; record core/docs/modules/uo-bindings.md "Write editor chrome without the TS
// engine (as built)"): the kit of chrome-kit.ts over the editor's wasm module — `bindChrome` of
// core/crates/uo-wasm/js/session-chrome.mjs (src/session/shell_chrome.rs, the Rust ports of the TS helpers). Loaded only under
// `engine="rust"`; imports no TS engine package. The Rust path's own files (rust-objects-page.ts, rust-completion-objects.ts)
// take the binding itself through `chromeBinding(ed)`.
import { bindChrome, type ChromeBinding } from '@universal-office/write-session';
import type { ChromeKit, KitOutline } from './chrome-kit.js';

interface ModuleOwner { readonly engine: 'ts' | 'rust' }
interface FrontModule { exports: WebAssembly.Exports; binding: unknown }

/** one binding per module (one module per page; the binding holds no per-editor state) */
const bindings = new WeakMap<object, ChromeBinding>();
const kits = new WeakMap<ChromeBinding, ChromeKit>();

/** The module of a Rust editor (`RustEditor.frontApi().module`), or null before the engine started. */
function moduleOf(ed: ModuleOwner): FrontModule | null {
  const rust = (ed as unknown as { rust?: { frontApi?: () => { module?: FrontModule } } | null }).rust;
  return rust?.frontApi?.().module ?? null;
}

/** The chrome binding of a Rust editor's module (null before the engine started). */
export function chromeBinding(ed: ModuleOwner): ChromeBinding | null {
  const mod = moduleOf(ed);
  return mod ? moduleChromeBinding(mod) : null;
}

/** The chrome binding of an editor module (`frontApi().module`). */
export function moduleChromeBinding(mod: FrontModule): ChromeBinding {
  let b = bindings.get(mod);
  if (!b) {
    b = bindChrome(mod.exports, mod.binding);
    bindings.set(mod, b);
  }
  return b;
}

/** The chrome kit of a Rust editor (null before the engine started). */
export function rustChromeKit(ed: ModuleOwner): ChromeKit | null {
  const b = chromeBinding(ed);
  if (!b) return null;
  let k = kits.get(b);
  if (!k) {
    k = {
      formatNumber: (n, fmt, lang) => b.formatNumber(n, fmt, lang),
      gradientTile: (f, w, h) => b.gradientTile(f, w, h),
      patternTile: (prst, fg, bg) => b.patternTile(prst, fg, bg),
      resolveColor2: (c2, c1) => b.resolveColor2(c2, c1),
      oneColorGradientColor2: (degree) => b.oneColorGradientColor2(degree),
      presetOutline: (prst, w, h) => b.presetOutline(prst, w, h) as KitOutline,
      adjust: (kind, d, w, h, a, x) => b.adjust(kind, d, w, h, a, x),
      blipPreview: (fx, colors, d) => b.blipPreview(fx, colors, d),
      paintPicturePreview: (ctx, it, bmp) => { b.paintPicturePreview(ctx, it, bmp); },
      isOdt: (bytes) => b.isOdt(bytes),
      shapeStylePresets: () => b.shapeStylePresets(),
      presetPatternNames: () => b.presetPatternNames(),
      readStyleSheet: (xml) => b.readStyleSheet(xml),
      patchTableStyleXml: (xml, cond, f) => b.patchTableStyleXml(xml, cond, f),
      retitleTableStyleXml: (xml, h) => b.retitleTableStyleXml(xml, h),
    };
    kits.set(b, k);
  }
  return k;
}
