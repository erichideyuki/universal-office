// Extractor of the fallback-font oracle: from an app's XPS to the face of every sample. Each sample line starts with
// the ASCII marker `#<n> `; the line's <Glyphs> share the marker's page and baseline. The family of an element comes
// from the font it embeds (FontUri: an .odttf, deobfuscated IN MEMORY with the GUID of its name — never written out),
// read from its `name` table (ID 16, else ID 1, Windows English). Glyph id 0 in `Indices` is the .notdef box.
import { strFromU8 } from 'fflate';
import { readXps } from '../bidi-lab/xps.mjs';

const nameCache = new Map();

function deobfuscated(zip, uri) {
  const key = uri.replace(/^\//, '');
  const raw = zip[key];
  if (!raw) return null;
  const b = Buffer.from(raw);
  if (/\.odttf$/i.test(key)) {
    const guid = key.split('/').pop().replace(/\.odttf$/i, '').replace(/[{}-]/g, '');
    const k = [];
    for (let i = 0; i < 16; i++) k.push(parseInt(guid.substr(i * 2, 2), 16));
    k.reverse();
    for (let i = 0; i < 32; i++) b[i] ^= k[i % 16];
  }
  return b;
}

function nameTable(b) {
  const n = b.readUInt16BE(4);
  let off = -1;
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    if (b.toString('latin1', r, r + 4) === 'name') off = b.readUInt32BE(r + 8);
  }
  if (off < 0) return {};
  const count = b.readUInt16BE(off + 2), strings = off + b.readUInt16BE(off + 4);
  const out = {};
  for (let i = 0; i < count; i++) {
    const r = off + 6 + i * 12;
    const pid = b.readUInt16BE(r), eid = b.readUInt16BE(r + 2), lid = b.readUInt16BE(r + 4), nid = b.readUInt16BE(r + 6);
    const len = b.readUInt16BE(r + 8), so = b.readUInt16BE(r + 10);
    if (pid !== 3 || (eid !== 1 && eid !== 10)) continue;
    const s = Buffer.from(b.subarray(strings + so, strings + so + len)).swap16().toString('utf16le');
    // English (US) wins; any other language only fills a gap
    if (lid === 0x409 || out[nid] === undefined) out[nid] = s;
  }
  return out;
}

/** The family name of an embedded font (`null` when the XPS has no such part). */
export function familyOf(zip, uri) {
  if (!uri) return null;
  if (nameCache.has(uri)) return nameCache.get(uri);
  let fam = null;
  const b = deobfuscated(zip, uri);
  if (b) {
    try {
      const t = nameTable(b);
      fam = t[16] ?? t[1] ?? null;
    } catch { fam = null; }
  }
  nameCache.set(uri, fam);
  return fam;
}

const cps = (s) => [...s];

// <Glyphs> without a UnicodeString (the layers of a colour emoji): [{ x, y, font }] per page, in readXps's page order
function glyphOnly(zip) {
  const pages = Object.keys(zip).filter((k) => /\/Pages\/\d+\.fpage$/.test(k))
    .sort((a, b) => {
      const da = a.split('/'), db = b.split('/');
      return (+da[1] - +db[1]) || (parseInt(da.at(-1), 10) - parseInt(db.at(-1), 10));
    });
  return pages.map((p) => {
    const b = zip[p];
    const xml = b[0] === 0xff && b[1] === 0xfe ? Buffer.from(b).toString('utf16le') : strFromU8(b);
    const out = [];
    for (const m of xml.matchAll(/<Glyphs\b([^>]*)>/gs)) {
      if (/UnicodeString=/.test(m[1])) continue;
      const a = (n) => (new RegExp(`\\b${n}="([^"]*)"`).exec(m[1]) ?? [])[1];
      out.push({ x: +a('OriginX'), y: +a('OriginY'), font: a('FontUri') });
    }
    return out;
  });
}

/**
 * The faces of every sample in one XPS: `Map<n, [{ family, chars, notdef }]>` in drawing order, plus the markers not
 * found. `samples` are the cases.mjs samples (`n`, `text`).
 */
export function observeXps(file, samples) {
  nameCache.clear();
  const { pages, zip } = readXps(file);
  // lines: the elements of a page sharing a baseline (PowerPoint splits the marker in two elements: `#`, `12 `)
  const lines = new Map();
  for (const p of pages) {
    const ys = [];
    for (const el of p.elements) if (!ys.some((y) => Math.abs(y - el.y) < 0.6)) ys.push(el.y);
    for (const y of ys) {
      // a complex-script language makes the line RTL: `#` then becomes an RTL element of its own, away from the
      // digits, and the space is not drawn — the number is the digits of the line's marker-only elements
      const els = p.elements.filter((e) => Math.abs(e.y - y) < 0.6).sort((a, b) => a.x - b.x);
      if (!els.some((e) => e.text.includes('#'))) continue;
      const m = /#(\d+) /.exec(els.map((e) => e.text).join(''));
      const digits = m ? m[1] : els.filter((e) => /^[#\d ]+$/.test(e.text)).map((e) => e.text.replace(/\D/g, '')).join('');
      if (digits) lines.set(+digits, { page: p.index, y });
    }
  }
  const layers = glyphOnly(zip);
  const out = new Map();
  for (const s of samples) {
    const at = lines.get(s.n);
    if (!at) { out.set(s.n, null); continue; }
    const els = pages[at.page].elements.filter((e) => Math.abs(e.y - at.y) < 0.6).sort((a, b) => a.x - b.x);
    const want = new Set(cps(s.text));
    const faces = [];
    for (const el of els) {
      const family = familyOf(zip, el.font);
      const chars = cps(el.text).filter((c) => want.has(c));
      if (!chars.length) continue;
      // .notdef: a glyph id 0 written for one of the element's characters (one glyph per character in these samples)
      const notdef = el.glyphs.some((g) => g.gid === 0);
      const prev = faces.find((f) => f.family === family && f.notdef === notdef);
      if (prev) prev.chars += chars.join('');
      else faces.push({ family, chars: chars.join(''), notdef });
    }
    // characters without a text element: drawn as glyph-only layers (colour emoji) in that font, if any
    const drawn = new Set(faces.flatMap((f) => cps(f.chars)));
    const rest = cps(s.text).filter((c) => !drawn.has(c));
    const lay = rest.length ? (layers[at.page] ?? []).filter((e) => Math.abs(e.y - at.y) < 0.6) : [];
    for (const family of new Set(lay.map((e) => familyOf(zip, e.font)))) faces.push({ family, chars: rest.join(''), notdef: false, layers: true });
    out.set(s.n, faces);
  }
  return out;
}
