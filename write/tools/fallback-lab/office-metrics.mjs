// The vertical metrics of the Microsoft fonts Word falls back to (and of the CJK/Indic fonts a document names), read
// from the font files of this machine (C:\Windows\Fonts and the Office cloud font cache): the numbers of
// `core/crates/uo-fonts/src/catalog/office_metrics.rs`, printed as its table rows. Reads NUMBERS only (head, hhea,
// OS/2): no font file is copied anywhere.
//
//   node write/tools/fallback-lab/office-metrics.mjs
//   node write/tools/fallback-lab/office-metrics.mjs --faces   the rows of office_faces.rs: the four faces of the families
//                                                              that have an open metric twin, with their VDMX
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const WIN = join(process.env.SystemRoot ?? 'C:\\Windows', 'Fonts');
const CLOUD = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'FontCache', '4', 'CloudFonts');
// family -> where its file is (a Windows font file, or the cloud cache folder of the family)
const FAMILIES = [
  ['MS Mincho', 'cloud'], ['MS PMincho', 'cloud'], ['MS Gothic', 'msgothic.ttc'], ['MS PGothic', 'msgothic.ttc'],
  ['MS UI Gothic', 'msgothic.ttc'], ['Yu Gothic', 'YuGothR.ttc'], ['Yu Mincho', 'cloud'], ['Meiryo', 'cloud'],
  ['SimSun', 'simsun.ttc'], ['NSimSun', 'simsun.ttc'], ['SimHei', 'cloud'], ['DengXian', 'cloud'],
  ['Microsoft YaHei', 'msyh.ttc'], ['Microsoft YaHei UI', 'msyh.ttc'], ['PMingLiU', 'cloud'], ['MingLiU', 'cloud'],
  ['Microsoft JhengHei', 'msjh.ttc'], ['Microsoft JhengHei UI', 'msjh.ttc'], ['MingLiU-ExtB', 'mingliub.ttc'],
  ['PMingLiU-ExtB', 'mingliub.ttc'], ['MingLiU_HKSCS-ExtB', 'mingliub.ttc'], ['Batang', 'cloud'], ['BatangChe', 'cloud'],
  ['Gulim', 'cloud'], ['Dotum', 'cloud'], ['Malgun Gothic', 'malgun.ttf'], ['Segoe UI Symbol', 'seguisym.ttf'],
  ['Segoe UI Emoji', 'seguiemj.ttf'], ['Segoe UI Historic', 'seguihis.ttf'], ['Cambria Math', 'cambria.ttc'],
  ['Nirmala UI', 'Nirmala.ttc'], ['Leelawadee UI', 'LeelawUI.ttf'], ['Leelawadee', 'LEELAWAD.TTF'], ['Tahoma', 'tahoma.ttf'],
  ['Arial', 'arial.ttf'], ['Times New Roman', 'times.ttf'], ['Sylfaen', 'sylfaen.ttf'], ['Ebrima', 'ebrima.ttf'],
  ['Gadugi', 'gadugi.ttf'], ['Microsoft Himalaya', 'himalaya.ttf'], ['Myanmar Text', 'mmrtext.ttf'], ['MV Boli', 'mvboli.ttf'],
  ['Mongolian Baiti', 'monbaiti.ttf'], ['Microsoft Yi Baiti', 'msyi.ttf'], ['Mangal', 'cloud'], ['Vrinda', 'cloud'],
  ['Raavi', 'cloud'], ['Shruti', 'cloud'], ['Kalinga', 'cloud'], ['Latha', 'cloud'], ['Gautami', 'cloud'], ['Tunga', 'cloud'],
  ['Kartika', 'cloud'], ['Iskoola Pota', 'cloud'], ['Angsana New', 'cloud'], ['Cordia New', 'cloud'],
  ['Browallia New', 'cloud'], ['DokChampa', 'cloud'], ['DaunPenh', 'cloud'], ['Khmer UI', 'cloud'],
];

function tables(b, off) {
  const n = b.readUInt16BE(off + 4), t = {};
  for (let i = 0; i < n; i++) { const r = off + 12 + i * 16; t[b.toString('latin1', r, r + 4)] = b.readUInt32BE(r + 8); }
  return t;
}
function names(b, off) {
  const count = b.readUInt16BE(off + 2), strings = off + b.readUInt16BE(off + 4), out = {};
  for (let i = 0; i < count; i++) {
    const r = off + 6 + i * 12;
    const pid = b.readUInt16BE(r), eid = b.readUInt16BE(r + 2), lid = b.readUInt16BE(r + 4), nid = b.readUInt16BE(r + 6);
    const len = b.readUInt16BE(r + 8), so = b.readUInt16BE(r + 10);
    if (pid !== 3 || (eid !== 1 && eid !== 10)) continue;
    const s = Buffer.from(b.subarray(strings + so, strings + so + len)).swap16().toString('utf16le');
    if (lid === 0x409 || out[nid] === undefined) out[nid] = s;
  }
  return out;
}
/** The regular face of `family` in the file: its vertical numbers. */
function read(file, family) {
  const b = readFileSync(file);
  const offs = b.toString('latin1', 0, 4) === 'ttcf' ? Array.from({ length: b.readUInt32BE(8) }, (_, i) => b.readUInt32BE(12 + i * 4)) : [0];
  for (const off of offs) {
    const t = tables(b, off);
    const nm = names(b, t.name);
    if ((nm[1] ?? '') !== family || !/^(Regular|Normal|Book)?$/i.test(nm[2] ?? '')) continue;
    const head = t.head, hhea = t.hhea, os2 = t['OS/2'];
    const ver = b.readUInt16BE(os2);
    return { upm: b.readUInt16BE(head + 18), asc: b.readInt16BE(hhea + 4), desc: b.readInt16BE(hhea + 6), gap: b.readInt16BE(hhea + 8),
      winAsc: b.readUInt16BE(os2 + 74), winDesc: b.readUInt16BE(os2 + 76), typoAsc: b.readInt16BE(os2 + 68),
      typoDesc: b.readInt16BE(os2 + 70), typoGap: b.readInt16BE(os2 + 72), fsSel: b.readUInt16BE(os2 + 62),
      cp1: ver >= 1 ? b.readUInt32BE(os2 + 78) >>> 0 : 0 };
  }
  return null;
}
function files(family, where) {
  if (where !== 'cloud') return [join(WIN, where)];
  const d = join(CLOUD, family);
  return existsSync(d) ? readdirSync(d).map((f) => join(d, f)) : [];
}
/** The four faces of a family with a metric twin: also the lines (post, OS/2), the average width and the VDMX. */
const TWINS = [
  ['Calibri', ['calibri.ttf', 'calibrib.ttf', 'calibrii.ttf', 'calibriz.ttf']],
  ['Cambria', ['cambria.ttc', 'cambriab.ttf', 'cambriai.ttf', 'cambriaz.ttf']],
  ['Arial', ['arial.ttf', 'arialbd.ttf', 'ariali.ttf', 'arialbi.ttf']],
  ['Times New Roman', ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf']],
  ['Courier New', ['cour.ttf', 'courbd.ttf', 'couri.ttf', 'courbi.ttf']],
];
/** The yMax and -yMin (px) that the VDMX of a square device gives the sizes 1, 1.5 … 30.5 pt at 600 dpi, each as its
 *  distance from usWinAscent and usWinDescent at that size, 'm' for 0. */
function device(b, o, upm, win) {
  if (o === undefined) return ['', ''];
  const ratios = b.readUInt16BE(o + 4);
  for (let i = 0; i < ratios; i++) {
    const [x, y0, y1] = [1, 2, 3].map((k) => b[o + 6 + i * 4 + k]);
    if (x !== 0 && !(y0 <= x && x <= y1)) continue;
    const g = o + b.readUInt16BE(o + 6 + ratios * 4 + i * 2), at = new Map();
    for (let k = 0; k < b.readUInt16BE(g); k++) at.set(b.readUInt16BE(g + 4 + k * 6), [b.readInt16BE(g + 6 + k * 6), -b.readInt16BE(g + 8 + k * 6)]);
    return [0, 1].map((side) => Array.from({ length: 60 }, (_, k) => {
      const ppem = Math.round(((k + 2) * 25) / 6);
      return String.fromCharCode(109 + at.get(ppem)[side] - Math.round((win[side] * ppem) / upm));
    }).join(''));
  }
  return ['', ''];
}
if (process.argv.includes('--faces')) {
  for (const [family, list] of TWINS) {
    list.forEach((file, i) => {
      const b = readFileSync(join(WIN, file));
      const t = tables(b, b.toString('latin1', 0, 4) === 'ttcf' ? b.readUInt32BE(12) : 0);
      const os2 = t['OS/2'], i16 = (at) => b.readInt16BE(at), u16 = (at) => b.readUInt16BE(at);
      const upm = u16(t.head + 18), win = [u16(os2 + 74), u16(os2 + 76)];
      const [up, down] = device(b, t.VDMX, upm, win);
      console.log(`    face(\n        row("${family.toLowerCase()}", ${upm}, (${[4, 6, 8].map((k) => i16(t.hhea + k)).join(', ')}), (${[68, 70, 72].map((k) => i16(os2 + k)).join(', ')}), (${win.join(', ')}), 0x${u16(os2 + 62).toString(16).padStart(4, '0')}, 0x${b.readUInt32BE(os2 + 78).toString(16).padStart(8, '0')}),`);
      console.log(`        ${i},\n        ${i16(os2 + 2)},\n        (${i16(os2 + 28)}, ${i16(os2 + 26)}),\n        (${i16(t.post + 8)}, ${i16(t.post + 10)}),\n        ${i16(os2 + 24)},\n        "${up}",\n        "${down}",\n    ),`);
    });
  }
  process.exit(0);
}
const hex = (n, w) => `0x${n.toString(16).padStart(w, '0')}`;
for (const [family, where] of FAMILIES) {
  let m = null;
  for (const f of files(family, where)) { if (existsSync(f)) m = m ?? read(f, family); }
  if (!m) { console.log(`    // ${family}: not on this machine`); continue; }
  console.log(`    row("${family.toLowerCase()}", ${m.upm}, (${m.asc}, ${m.desc}, ${m.gap}), (${m.typoAsc}, ${m.typoDesc}, ${m.typoGap}), (${m.winAsc}, ${m.winDesc}), ${hex(m.fsSel, 4)}, ${hex(m.cp1, 8)}),`);
}
