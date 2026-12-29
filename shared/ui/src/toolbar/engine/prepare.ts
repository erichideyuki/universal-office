// Decides whether the ribbon of a component is painted by universal-ui, and loads what paints it. Everything heavy is behind the
// one dynamic import below; what comes back goes in BarContext.ribbonEngine, and null there means the DOM ribbon.
import type { RibbonFactory } from '../types.js';

/** Can this page run it, and does it want it? `ribbon-engine="dom"` in the component asks for the DOM ribbon. */
function wanted(host: Element): boolean {
  if (host.getAttribute('ribbon-engine') === 'dom') return false;
  if (typeof WebAssembly !== 'object' || typeof Path2D !== 'function' || typeof matchMedia !== 'function') return false;
  // forced colours (high contrast of Windows) only reach what is DOM
  if (matchMedia('(forced-colors: active)').matches) return false;
  try { return !!document.createElement('canvas').getContext('2d'); } catch { return false; }
}

/**
 * The factory of the painted ribbon, or null for the DOM one: not wanted, not possible here, or it did not load, which is told once
 * in the console. It never rejects. Later calls get what the first one loaded; after a failure each one tries again.
 */
export async function prepareRibbon(host: Element, load: () => Promise<RibbonFactory> = loadEngine): Promise<RibbonFactory | null> {
  if (!wanted(host)) return null;
  try {
    return await load();
  } catch (why) {
    if (!told) console.warn('[universal-office] The ribbon engine did not load; the DOM ribbon is used.', why);
    told = true;
    return null;
  }
}

let told = false;

async function loadEngine(): Promise<RibbonFactory> {
  return (await import('./index.js')).loadRibbon();
}
