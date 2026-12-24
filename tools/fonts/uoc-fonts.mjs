// The fonts inside a conformance group (.uoc, core/tests/corpus/README.md): Office documents kept as text, whose binary
// parts are base64 (a name that ends in `.deflate`: deflated first). Used by check-fonts.mjs, so that a font cannot enter the repository as text.
import { inflateRawSync, inflateSync } from 'node:zlib';
import { FONT_EXT, embeddedFontParts, pdfFontPrograms } from './font-license.mjs';

export const UOC_EXT = /\.uoc$/i;
/** The parts a group keeps as files: judged by content, whatever the extension. */
export const UOC_FILES = /(^|\/)core\/tests\/corpus\/files\//;

const TAGS = /^(cmap|head|hhea|hmtx|maxp|name|OS\/2|post|cvt |fpgm|glyf|loca|prep|CFF |CFF2|VORG|gasp|hdmx|kern|LTSH|PCLT|VDMX|vhea|vmtx|BASE|GDEF|GPOS|GSUB|JSTF|MATH|DSIG|FFTM|meta|EBDT|EBLC|EBSC|COLR|CPAL|SVG )$/;

/** The kind of font the bytes are, or null. An obfuscated font (.odttf) has its first 32 bytes scrambled: the table
 *  directory after them still names the tables. */
export function fontKind(b) {
  if (b.length < 44) return null;
  const tag = (o) => b.toString('latin1', o, o + 4);
  const sig = tag(0);
  if (sig === 'wOFF' || sig === 'wOF2') return sig;
  if (sig === 'ttcf' && b.readUInt32BE(8) > 0 && b.readUInt32BE(8) < 1000) return sig;
  const tables = b.readUInt16BE(4);
  if ((sig === '\0\x01\0\0' || sig === 'OTTO' || sig === 'true') && tables > 0 && tables < 100) return 'sfnt';
  if (b.readUInt16LE(34) === 0x504c && [0x00010000, 0x00020001, 0x00020002].includes(b.readUInt32LE(8))) return 'EOT';
  if (b.length > 92 && [44, 60, 76].every((o) => TAGS.test(tag(o)))) return 'obfuscated';
  return null;
}

/** The parts of a group: [{ document, name, base64, text }], `text` the lines as written. */
function* parts(text) {
  let document = '', part = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('#')) continue;
    const next = line.startsWith('=== ') || line.startsWith('--- ');
    if (!next) { part?.lines.push(line); continue; }
    if (part) yield part;
    part = null;
    if (line.startsWith('=== ')) { document = line.slice(4).trim(); continue; }
    const head = line.slice(4).trimEnd();
    const base64 = / : base64$/.test(head);
    part = { document, name: head.replace(/ : (base64|file .*)$| [=<] \S+$/, ''), base64, lines: [] };
  }
  if (part) yield part;
}

/** Fonts written as base64 inside a text part (a data: URI, office:binary-data). A line starts at a tag, so the text of
 *  one value may take several lines. */
const INLINE = /(?<![A-Za-z0-9+/])(?:AAEAA|T1RUT|dHJ1Z|dHRjZ|d09GR|d09GM)[A-Za-z0-9+/\s]{80,}/g;

/** The font programs in the bytes of a part: itself, or those of a PDF or of a document inside the document. */
function inside(name, data) {
  if (FONT_EXT.test(name) || fontKind(data)) return [{ name, data }];
  if (data.toString('latin1', 0, 5) === '%PDF-') return pdfFontPrograms(data).map((d) => ({ name: `${name} (PDF)`, data: Buffer.from(d) }));
  if (data.toString('latin1', 0, 4) === 'PK\x03\x04') {
    let list = [];
    try { list = embeddedFontParts(data); } catch { /* not a readable zip */ }
    // only the names are read: the document is judged by its own hash
    return list.length ? [{ name: `${name} (${list.slice(0, 6).join(', ')})`, data }] : [];
  }
  return [];
}

/** The bytes of a `.deflate` part, with or without the zlib header. */
function inflated(data) {
  for (const f of [inflateRawSync, inflateSync]) {
    try { return f(data); } catch { /* the other form */ }
  }
  return data;
}

/** Every font of a group: [{ name: 'document/part', data }]. */
export function uocFonts(bytes) {
  const out = [];
  for (const p of parts(bytes.toString('utf8'))) {
    const at = `${p.document}/${p.name}`;
    if (p.base64) {
      const data = Buffer.from(p.lines.join(''), 'base64');
      out.push(...(p.name.endsWith('.deflate') ? inside(at.slice(0, -8), inflated(data)) : inside(at, data)));
    } else {
      // `\n`, `\r`: the line breaks of the value, as the format writes them
      const text = p.lines.join('\n').replace(/\\[nrts]/g, ' ');
      for (const m of text.matchAll(INLINE)) {
        const data = Buffer.from(m[0], 'base64');
        if (fontKind(data)) out.push({ name: `${at} (inline)`, data });
      }
      // a font part written as text is still a font part
      if (/\.(odttf|fntdata)$/i.test(p.name) && p.lines.some((l) => l)) out.push({ name: at, data: Buffer.from(text) });
    }
  }
  return out;
}
