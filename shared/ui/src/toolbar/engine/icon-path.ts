// The icons of the bars as path data, which is what the engine paints: one shape in the colour of the text, in the box
// 0 -960 960 960 of the Material Symbols. An icon with strokes, colours or other shapes is not one, and its item stays in the DOM.
import { SYMBOLS } from '../symbols.js';

const DATA = /^[\sMmZzLlHhVvCcSsQqTtAa0-9eE.,+-]+$/;
const PATH = /\s*<path((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(?:\/>|>\s*<\/path\s*>)\s*/y;
const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** One path of a set. Its first point is absolute even when written `m`, and it would not be after another path. */
function absolute(d: string): string | null {
  const t = d.trim();
  if (!DATA.test(t)) return null;
  if (t.startsWith('M')) return t;
  return t.startsWith('m') ? `M0 0${t}` : null;
}

/** The data of raw markup, when it is only paths filled with the colour of the text; null otherwise. */
function rawPath(markup: string): string | null {
  const out: string[] = [];
  PATH.lastIndex = 0;
  while (PATH.lastIndex < markup.length) {
    const m = PATH.exec(markup);
    if (!m) return null;
    let d: string | null = null;
    for (const [, name, a, b] of m[1]!.matchAll(ATTR)) {
      const value = (a ?? b)!;
      if (name === 'd') d = absolute(value);
      else if (name !== 'fill' || value !== 'currentColor') return null;
    }
    if (d === null) return null;
    out.push(d);
  }
  return out.length ? out.join('') : null;
}

/** Path data of a Material Symbol by name, or of raw markup (`<path…>`); null when the engine cannot paint it. */
export function iconPath(name: string | undefined): string | null {
  if (!name) return null;
  if (name.startsWith('<')) return rawPath(name);
  return Object.hasOwn(SYMBOLS, name) ? SYMBOLS[name]! : null;
}
