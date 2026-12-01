import { toUint8Array, type BinaryInput } from './binary.js';

export type SupportedFormat = 'docx' | 'xlsx' | 'pptx' | 'pdf';

function startsWith(bytes: Uint8Array, ascii: string): boolean {
  return ascii.length <= bytes.length && [...ascii].every((c, i) => bytes[i] === c.charCodeAt(0));
}

/**
 * The entry names of a ZIP file from its central directory (the end record searched backwards over the comment; ZIP64 end
 * records followed); nothing is inflated. Throws on a container without a readable directory.
 */
function zipNames(bytes: Uint8Array): Set<string> {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = (): never => { throw new Error('Invalid OOXML ZIP container'); };
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (d.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) fail();
  let count = d.getUint16(end + 10, true);
  let at = d.getUint32(end + 16, true);
  if ((count === 0xffff || at === 0xffffffff) && end >= 20 && d.getUint32(end - 20, true) === 0x07064b50) {
    const z = Number(d.getBigUint64(end - 12, true));
    if (z + 56 > bytes.length || d.getUint32(z, true) !== 0x06064b50) fail();
    count = Number(d.getBigUint64(z + 32, true));
    at = Number(d.getBigUint64(z + 48, true));
  }
  const names = new Set<string>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || d.getUint32(at, true) !== 0x02014b50) fail();
    const nameLen = d.getUint16(at + 28, true);
    const extra = d.getUint16(at + 30, true);
    const comment = d.getUint16(at + 32, true);
    if (at + 46 + nameLen > bytes.length) fail();
    names.add(dec.decode(bytes.subarray(at + 46, at + 46 + nameLen)).replace(/\\/g, '/'));
    at += 46 + nameLen + extra + comment;
  }
  return names;
}

/** Detects PDF and OOXML formats from their contents, never from a filename. */
export function detectFormat(input: BinaryInput): SupportedFormat {
  const bytes = toUint8Array(input);
  if (startsWith(bytes, '%PDF-')) return 'pdf';
  if (!startsWith(bytes, 'PK')) throw new Error('Unsupported input: expected PDF, DOCX, XLSX, or PPTX bytes');

  const names = zipNames(bytes);
  if (names.has('word/document.xml')) return 'docx';
  if (names.has('xl/workbook.xml')) return 'xlsx';
  if (names.has('ppt/presentation.xml')) return 'pptx';
  throw new Error('Unsupported ZIP container: no DOCX, XLSX, or PPTX main part found');
}
