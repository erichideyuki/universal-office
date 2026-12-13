// XPS reader of the bidi lab: the <Glyphs> elements of every page (position, BidiLevel, logical UnicodeString, glyph
// ids) and the embedded fonts' cmap, so a mirrored character can be told from the plain one by its glyph id. The XPS
// and its .odttf fonts EMBED Microsoft fonts: they are read in memory and stay in .out/ (never committed).
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

const decodeXml = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');

const text = (b) => (b[0] === 0xff && b[1] === 0xfe ? Buffer.from(b).toString('utf16le') : strFromU8(b)).replace(/^﻿/, '');

// Indices="gid,adv,uOff,vOff;(c:g)gid,..." — glyph ids, advances and the cluster map (c chars -> g glyphs)
function parseIndices(s) {
  if (!s) return [];
  return s.split(';').map((p) => {
    const cm = /^\((\d+)(?::(\d+))?\)/.exec(p);
    const q = cm ? p.slice(cm[0].length) : p;
    const [g, a, u, v] = q.split(',');
    return { gid: g === '' || g === undefined ? null : +g, adv: a === undefined || a === '' ? null : +a,
      u: u === undefined || u === '' ? 0 : +u, v: v === undefined || v === '' ? 0 : +v,
      clusterChars: cm ? +cm[1] : undefined, clusterGlyphs: cm ? +(cm[2] ?? 1) : undefined };
  });
}

/** Pages in document order: [{ index, elements: [{ name, x, y, bidi, text, em, font, glyphs }] }] */
export function readXps(file) {
  const z = unzipSync(readFileSync(file));
  const pages = Object.keys(z).filter((k) => /\/Pages\/\d+\.fpage$/.test(k))
    .sort((a, b) => {
      const da = a.split('/'), db = b.split('/');
      return (+da[1] - +db[1]) || (parseInt(da.at(-1), 10) - parseInt(db.at(-1), 10));
    });
  const out = [];
  for (const [index, p] of pages.entries()) {
    const xml = text(z[p]);
    const elements = [];
    for (const m of xml.matchAll(/<Glyphs\b([^>]*)>/gs)) {
      const attrs = {};
      for (const a of m[1].matchAll(/([\w:.]+)="([^"]*)"/g)) attrs[a[1]] = decodeXml(a[2]);
      if (attrs.UnicodeString === undefined) continue;
      elements.push({
        name: attrs.Name ?? null,
        x: +attrs.OriginX,
        y: +attrs.OriginY,
        bidi: attrs.BidiLevel === undefined ? 0 : +attrs.BidiLevel,
        text: attrs.UnicodeString.replace(/^\{\}/, ''),
        em: +attrs.FontRenderingEmSize,
        font: attrs.FontUri,
        sideways: attrs.IsSideways === 'true',
        glyphs: parseIndices(attrs.Indices ?? ''),
      });
    }
    out.push({ index, elements });
  }
  return { pages: out, zip: z };
}

// ---- fonts: .odttf deobfuscation (first 32 bytes XOR the GUID of the file name) and a cmap (3,1)/(3,10)/(0,x) lookup
const cmapCache = new Map();
export function fontCmap(zip, uri) {
  if (cmapCache.has(uri)) return cmapCache.get(uri);
  const key = uri.replace(/^\//, '');
  const raw = zip[key];
  let map = null;
  if (raw) {
    const b = Buffer.from(raw);
    if (/\.odttf$/i.test(key)) {
      const guid = key.split('/').pop().replace(/\.odttf$/i, '').replace(/[{}-]/g, '');
      const k = [];
      for (let i = 0; i < 16; i++) k.push(parseInt(guid.substr(i * 2, 2), 16));
      k.reverse();
      for (let i = 0; i < 32; i++) b[i] ^= k[i % 16];
    }
    try { map = parseCmap(b); } catch { map = null; }
  }
  cmapCache.set(uri, map);
  return map;
}

function parseCmap(b) {
  const n = b.readUInt16BE(4);
  let cmapOff = -1;
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    if (b.toString('latin1', r, r + 4) === 'cmap') cmapOff = b.readUInt32BE(r + 8);
  }
  if (cmapOff < 0) return null;
  const nt = b.readUInt16BE(cmapOff + 2);
  let best = null;
  for (let i = 0; i < nt; i++) {
    const r = cmapOff + 4 + i * 8;
    const pid = b.readUInt16BE(r), eid = b.readUInt16BE(r + 2), off = cmapOff + b.readUInt32BE(r + 4);
    const fmt = b.readUInt16BE(off);
    const score = fmt === 12 ? 3 : fmt === 4 && (pid === 3 && eid === 1) ? 2 : fmt === 4 ? 1 : 0;
    if (score && (!best || score > best.score)) best = { off, fmt, score };
  }
  if (!best) return null;
  const m = new Map();
  const { off, fmt } = best;
  if (fmt === 4) {
    const segX2 = b.readUInt16BE(off + 6);
    const ends = off + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = b.readUInt16BE(ends + s * 2), start = b.readUInt16BE(starts + s * 2);
      const delta = b.readInt16BE(deltas + s * 2), ro = b.readUInt16BE(ranges + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const gi = ranges + s * 2 + ro + (c - start) * 2;
          g = b.readUInt16BE(gi);
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) m.set(c, g);
      }
    }
  } else {
    const ng = b.readUInt32BE(off + 12);
    for (let i = 0; i < ng; i++) {
      const r = off + 16 + i * 12;
      const s = b.readUInt32BE(r), e = b.readUInt32BE(r + 4), g = b.readUInt32BE(r + 8);
      for (let c = s; c <= e; c++) m.set(c, g + c - s);
    }
  }
  return m;
}
