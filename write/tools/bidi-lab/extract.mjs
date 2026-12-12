// Extractor of the bidi lab: from an app's XPS page to the observable of a case — per line, the drawn units in visual
// order with the direction parity of each (BidiLevel is 0/1 only, see core/docs/modules/uo-text-bidi.md), plus the
// units not drawn, the elements whose text is not in the case text, and the glyph of every mirrorable character.
import { fontCmap } from './xps.mjs';

// Units a line never shows as a glyph of their own: explicit bidi controls, marks, BN (ZWJ, ZWNJ, soft hyphen, ZWSP,
// BOM), the w:br stand-in U+2028 and the tab (a gap, not a glyph).
export const IGNORABLE = new Set([0x200e, 0x200f, 0x061c, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067,
  0x2068, 0x2069, 0x200b, 0x200c, 0x200d, 0x00ad, 0xfeff, 0x2028, 0x0009]);

// The mirrorable characters the cases use (Bidi_Mirroring_Glyph pairs)
export const MIRROR = new Map([['(', ')'], [')', '('], ['[', ']'], [']', '['], ['{', '}'], ['}', '{'], ['<', '>'],
  ['>', '<'], ['«', '»'], ['»', '«'], ['‹', '›'], ['›', '‹']].map(([a, b]) => [a.charCodeAt(0), b.charCodeAt(0)]));

const EPS = 0.5; // pt: an RTL element whose right edge touches an LTR element's left edge is to its left

// a drawn unit stands for a source unit: itself; a hyphen for a soft hyphen (line end); a space for a tab or for the
// w:br stand-in U+2028 (Word draws both as a space element)
const same = (s, e) => s === e || (s === 0xad && (e === 0x2d || e === 0x2010)) || ((s === 0x09 || s === 0x2028) && e === 0x20);

// matches the element text E against the case text S from p (first unit exact); ignorable source units may be skipped
function tryAt(E, S, claimed, p) {
  if (claimed[p]) return null;
  const offs = [];
  let j = p;
  for (let i = 0; i < E.length; i++) {
    const e = E.charCodeAt(i);
    while (j < S.length && !claimed[j] && !same(S.charCodeAt(j), e) && IGNORABLE.has(S.charCodeAt(j))) j++;
    if (j >= S.length || claimed[j] || !same(S.charCodeAt(j), e)) return null;
    offs.push(j);
    j++;
  }
  return offs;
}

function candidates(E, S, claimed) {
  const out = [];
  if (!E.length) return out;
  for (let p = 0; p < S.length; p++) {
    if (!same(S.charCodeAt(p), E.charCodeAt(0))) continue;
    const m = tryAt(E, S, claimed, p);
    if (m) out.push(m);
  }
  return out;
}

// char index -> glyph id (null = the font's cmap glyph) from the XPS cluster map
function glyphPerChar(text, glyphs) {
  const out = new Array(text.length).fill(null);
  let ci = 0;
  for (let gi = 0; gi < glyphs.length && ci < text.length;) {
    const g = glyphs[gi];
    const c = g.clusterChars ?? 1, n = g.clusterGlyphs ?? 1;
    for (let k = 0; k < c && ci + k < text.length; k++) out[ci + k] = c === 1 && n === 1 ? g.gid : (k === 0 ? g.gid : null);
    ci += c;
    gi += n;
  }
  return out;
}

function visualSort(els) {
  // left edge of an LTR element = OriginX; right edge of an RTL element = OriginX (non-overlapping elements)
  const before = (a, b) => {
    if (a.bidi % 2 === b.bidi % 2) return a.bidi % 2 ? a.x < b.x : a.x < b.x;
    if (a.bidi % 2) return a.x <= b.x + EPS; // a RTL (right edge), b LTR (left edge)
    return !(b.x <= a.x + EPS);
  };
  const out = [];
  for (const e of els) {
    let i = out.length;
    while (i > 0 && before(e, out[i - 1])) i--;
    out.splice(i, 0, e);
  }
  return out;
}

/**
 * @param text   the case text (logical UTF-16)
 * @param elements the page's Glyphs (document order)
 * @param skipEl predicate for elements that are not case text (Word's paragraph mark)
 */
export function observe(text, elements, zip, skipEl = () => false) {
  const claimed = new Uint8Array(text.length);
  const used = [], extra = [], marks = [], ambiguous = [];
  // Elements are matched to the case text one at a time: an element with a single possible place first; otherwise the
  // most constrained one, at the place nearest (in the text) to the elements drawn next to it on the line, which are
  // already placed (XPS document order is sometimes logical, sometimes visual, so it only breaks the last ties).
  const els = elements.filter((el) => {
    if (!skipEl(el)) return true;
    marks.push({ text: el.text, bidi: el.bidi, x: el.x, y: el.y });
    return false;
  });
  for (const el of els) {
    let w = 0;
    const known = el.glyphs.filter((g) => g.adv !== null);
    w = known.reduce((s, g) => s + g.adv, 0) / 100 * el.em + Math.max(0, el.text.length - known.length) * 0.5 * el.em;
    el.l = el.bidi % 2 ? el.x - w : el.x;
    el.r = el.bidi % 2 ? el.x : el.x + w;
  }
  const found = new Array(els.length).fill(null);
  const open = new Set(els.keys());
  const gap = (a, b) => Math.max(0, b[0] - a[a.length - 1], a[0] - b[b.length - 1]);
  const score = (i, offs) => {
    const el = els[i];
    // neighbours by centre (widths are estimates: a glyph without an advance counts half an em)
    const mid = (e) => (e.l + e.r) / 2;
    let left = null, right = null;
    for (const k of els.keys()) {
      if (!found[k] || Math.abs(els[k].y - el.y) > 1) continue;
      const e = els[k];
      if (mid(e) < mid(el) && (left === null || mid(e) > mid(els[left]))) left = k;
      if (mid(e) > mid(el) && (right === null || mid(e) < mid(els[right]))) right = k;
    }
    let s = 0, n = 0;
    for (const k of [left, right]) if (k !== null) { s += gap(offs, found[k]); n++; }
    if (n) return s;
    // no placed neighbour: document order
    let cursor = 0;
    for (let k = i - 1; k >= 0; k--) if (found[k]) { cursor = found[k][found[k].length - 1] + 1; break; }
    return 1000 + (offs[0] >= cursor ? offs[0] - cursor : 500 + cursor - offs[0]);
  };
  while (open.size) {
    let pick = null;
    for (const i of open) {
      const cands = candidates(els[i].text, text, claimed);
      if (!cands.length) continue;
      const key = [cands.length, -els[i].text.length];
      if (!pick || key[0] < pick.key[0] || (key[0] === pick.key[0] && key[1] < pick.key[1])) pick = { i, cands, key };
    }
    if (!pick) break;
    const ranked = pick.cands.map((c) => ({ c, s: score(pick.i, c) })).sort((a, b) => a.s - b.s);
    const best = ranked[0].c;
    if (ranked.length > 1 && ranked[1].s === ranked[0].s && /\S/.test(els[pick.i].text)) ambiguous.push(els[pick.i].text);
    for (const o of best) claimed[o] = 1;
    found[pick.i] = best;
    open.delete(pick.i);
  }
  els.forEach((el, i) => {
    if (found[i]) used.push({ ...el, offsets: found[i] });
    else extra.push({ text: el.text, bidi: el.bidi, x: +el.x.toFixed(2), y: +el.y.toFixed(2) });
  });
  // lines by baseline
  const ys = [...new Set(used.map((e) => Math.round(e.y * 10) / 10))].sort((a, b) => a - b);
  const lineYs = [];
  for (const y of ys) if (!lineYs.length || y - lineYs[lineYs.length - 1] > 1) lineYs.push(y);
  const lineOf = (y) => {
    let best = 0;
    for (let i = 0; i < lineYs.length; i++) if (Math.abs(lineYs[i] - y) < Math.abs(lineYs[best] - y)) best = i;
    return best;
  };
  const lines = lineYs.map((y) => ({ y, els: [] }));
  for (const e of used) lines[lineOf(e.y)].els.push(e);
  const mirrors = [];
  const outLines = lines.map((ln) => {
    const vis = visualSort(ln.els);
    const visual = [];
    const elements = [];
    for (const e of vis) {
      const gpc = glyphPerChar(e.text, e.glyphs);
      const order = e.bidi % 2 ? [...e.offsets.keys()].reverse() : [...e.offsets.keys()];
      for (const k of order) {
        const o = e.offsets[k];
        if (!IGNORABLE.has(text.charCodeAt(o)) || text.charCodeAt(o) === 0x09) visual.push([o, e.bidi % 2]);
      }
      e.offsets.forEach((o, k) => {
        const cp = text.charCodeAt(o);
        if (!MIRROR.has(cp)) return;
        const cmap = fontCmap(zip, e.font);
        const plain = cmap?.get(cp) ?? null, mirror = cmap?.get(MIRROR.get(cp)) ?? null;
        const gid = gpc[k] ?? plain;
        mirrors.push({ offset: o, ch: text[o], parity: e.bidi % 2, gid, plain, mirror,
          mirrored: gid === null || plain === null ? null : mirror !== null ? gid === mirror && gid !== plain : gid !== plain });
      });
      elements.push({ text: e.text, bidi: e.bidi, x: +e.x.toFixed(2), offsets: e.offsets });
    }
    return { y: ln.y, elements, visual };
  });
  // line ranges in the case text: each line starts at its first drawn (or claimed) unit; units between belong to the
  // line before (trailing spaces, controls)
  const starts = outLines.map((l) => Math.min(...l.elements.flatMap((e) => e.offsets)));
  starts[0] = 0;
  const ranges = starts.map((s, i) => [s, i + 1 < starts.length ? starts[i + 1] : text.length]);
  const undrawn = [];
  for (let i = 0; i < text.length; i++) {
    if (!claimed[i] || (IGNORABLE.has(text.charCodeAt(i)) && text.charCodeAt(i) !== 0x09)) undrawn.push(i);
  }
  return {
    lines: outLines.map((l, i) => ({ range: ranges[i], y: l.y, visual: l.visual, elements: l.elements })),
    undrawn, extra, marks, mirrors, ambiguous,
  };
}
