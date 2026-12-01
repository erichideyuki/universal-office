// Hyphenation lab (W14): WHEN Word hyphenates the word that does not fit (the line-fit rule, not the points). Each
// paragraph is `<prefix> <target> fim fim …` with the line width set so that the gap left by the prefix (line width −
// prefix − its trailing space) is g twips; the first line of Word's PDF tells whether the target was hyphenated and where.
// Variables: g, font size, the prefix (one word / several), the target (first point after 2 or 3 letters), alignment
// (left / justified), compatibility mode (15 / 14 with zones). Widths from Liberation Sans's advances (font units; Word's
// own rounding is within ~1 tw).
//
//   node write/tools/hyphen-lab/rules.mjs <outDir>     → <outDir>/<case>.docx + <case>.json (the paragraphs' parameters)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { docx, esc } from './zip.mjs';

const FONT = new URL('../../../site/assets/fonts/liberationsans-regular.ttf', import.meta.url);

/** advance widths (font units) of a TrueType font: cmap format 4 + hmtx */
function metrics(buf) {
  const u16 = (o) => buf.readUInt16BE(o);
  const u32 = (o) => buf.readUInt32BE(o);
  const tables = {};
  for (let i = 0; i < u16(4); i++) { const o = 12 + 16 * i; tables[buf.toString('latin1', o, o + 4)] = u32(o + 8); }
  const upm = u16(tables.head + 18);
  const nh = u16(tables.hhea + 34);
  const cmap = tables.cmap;
  let sub = 0;
  for (let i = 0; i < u16(cmap + 2); i++) {
    const o = cmap + 4 + 8 * i;
    if (u16(o) === 3 && u16(o + 2) === 1) sub = cmap + u32(o + 4);
  }
  const seg = u16(sub + 6) / 2;
  const ends = sub + 14, starts = ends + 2 * seg + 2, deltas = starts + 2 * seg, ranges = deltas + 2 * seg;
  const gid = (cp) => {
    for (let i = 0; i < seg; i++) {
      if (cp > u16(ends + 2 * i)) continue;
      if (cp < u16(starts + 2 * i)) return 0;
      const ro = u16(ranges + 2 * i);
      if (!ro) return (cp + u16(deltas + 2 * i)) & 0xffff;
      const g = u16(ranges + 2 * i + ro + 2 * (cp - u16(starts + 2 * i)));
      return g ? (g + u16(deltas + 2 * i)) & 0xffff : 0;
    }
    return 0;
  };
  const adv = (g) => u16(tables.hmtx + 4 * Math.min(g, nh - 1));
  return { upm, width: (s, pt) => [...s].reduce((a, c) => a + adv(gid(c.codePointAt(0))), 0) * pt * 20 / upm };
}

const M = metrics(readFileSync(FONT));
const FONTS = {
  'Liberation Sans': M,
  'Liberation Serif': metrics(readFileSync(new URL('../../../shared/fonts/files/liberationserif-regular.ttf', import.meta.url))),
  Carlito: metrics(readFileSync(new URL('../../../shared/fonts/files/carlito-regular.ttf', import.meta.url))),
  'Liberation Mono': metrics(readFileSync(new URL('../../../shared/fonts/files/liberationmono-regular.ttf', import.meta.url))),
};
const TEXTW = 11906 - 2 * 1134;
const A4 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';

const PREFIXES = { one: 'casa', many: 'a casa de um bom amigo meu' };
const TARGETS = ['paralelepípedo', 'responsabilidade'];

export function build(outDir) {
  mkdirSync(outDir, { recursive: true });
  const cases = [];
  for (const [mode, jc, zone] of [[15, 'left', undefined], [15, 'both', undefined], [14, 'left', undefined], [14, 'left', 720], [15, 'left', 1440]]) {
    for (const size of [8, 11, 16]) {
      const name = `rl-${mode}${jc}${zone ?? ''}-${size}`;
      const meta = [];
      const body = [];
      for (const [pk, prefix] of Object.entries(PREFIXES)) {
        for (const target of TARGETS) {
          for (let g = 60; g <= 900; g += 15) {
            const line = M.width(`${prefix} `, size) + g;
            if (line > TEXTW) continue;
            meta.push({ prefix: pk, target, g, size, line: Math.round(line) });
            body.push(`<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="${jc}"/><w:ind w:left="0" w:right="${Math.round(TEXTW - line)}"/></w:pPr><w:r><w:t xml:space="preserve">${esc(`${prefix} ${target} fim fim fim fim fim fim fim fim`)}</w:t></w:r></w:p>`);
          }
        }
      }
      const hyph = `<w:autoHyphenation/>${zone !== undefined ? `<w:hyphenationZone w:val="${zone}"/>` : ''}`;
      writeFileSync(join(outDir, `${name}.docx`), docx({ body: body.join(''), sect: A4, font: 'Liberation Sans', sizePt: size, lang: 'pt-BR', compat: mode, hyph }));
      writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ mode, jc, zone, size, paras: meta }));
      cases.push(name);
    }
  }
  return cases;
}

/** The floor of mode 15 (left): fine steps of G = the gap including the prefix's trailing space, per font and size. */
export function buildFloor(outDir, fine = false) {
  mkdirSync(outDir, { recursive: true });
  const names = [];
  for (const [font, m] of Object.entries(FONTS)) {
    for (const size of [8, 11, 14]) {
      const meta = [];
      const body = [];
      for (const target of fine ? ['filhotinho', 'responsabilidade'] : ['filhotinho', 'paralelepípedo']) {
        for (let G = fine ? 364 : 240; G <= (fine ? 392 : 560); G += fine ? 0.5 : 4) {
          const line = m.width('casa', size) + G;
          meta.push({ prefix: 'one', target, g: G, size, line: Math.round(line), piece: Math.round(m.width(target.slice(0, 2) + '-', size)), space: Math.round(m.width(' ', size)) });
          body.push(`<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="left"/><w:ind w:left="0" w:right="${Math.round(TEXTW - line)}"/></w:pPr><w:r><w:t xml:space="preserve">${esc(`casa ${target} fim fim fim fim fim fim fim fim`)}</w:t></w:r></w:p>`);
        }
      }
      const name = `${fine ? 'ff' : 'fl'}-${font.replace(/ /g, '')}-${size}`;
      writeFileSync(join(outDir, `${name}.docx`), docx({ body: body.join(''), sect: A4, font, sizePt: size, lang: 'pt-BR', compat: 15 }));
      writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ mode: 15, jc: 'left', size, font, paras: meta }));
      names.push(name);
    }
  }
  return names;
}

if (process.argv[1]?.endsWith('rules.mjs')) if (!['just', 'zone', 'tail'].includes(process.argv[3])) console.log((process.argv[3] === 'floor' ? buildFloor(process.argv[2]) : process.argv[3] === 'fine' ? buildFloor(process.argv[2], true) : build(process.argv[2])).length, 'documents');

/** Justified (mode 15): the prefix has n words ("casa" × n), G = the gap (line − prefix − its trailing space), steps of
 *  6 tw; Liberation Sans 11. */
export function buildJust(outDir) {
  mkdirSync(outDir, { recursive: true });
  const names = [];
  for (const n of [1, 2, 4, 8, 16, 24]) {
    const prefix = Array(n).fill('casa').join(' ');
    const meta = [];
    const body = [];
    for (const target of ['paralelepípedo', 'responsabilidade']) {
      for (let G = 30; G <= 1500; G += 6) {
        const line = M.width(`${prefix} `, 11) + G;
        if (line > TEXTW) continue;
        meta.push({ prefix: prefix, target, g: G, size: 11, line: Math.round(line), n });
        body.push(`<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="both"/><w:ind w:left="0" w:right="${Math.round(TEXTW - line)}"/></w:pPr><w:r><w:t xml:space="preserve">${esc(`${prefix} ${target} fim fim fim fim fim fim fim fim`)}</w:t></w:r></w:p>`);
      }
    }
    const name = `js-${n}`;
    writeFileSync(join(outDir, `${name}.docx`), docx({ body: body.join(''), sect: A4, font: 'Liberation Sans', sizePt: 11, lang: 'pt-BR', compat: 15 }));
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ mode: 15, jc: 'both', size: 11, paras: meta }));
    names.push(name);
  }
  return names;
}
if (process.argv[1]?.endsWith('rules.mjs') && process.argv[3] === 'just') console.log(buildJust(process.argv[2]).length, 'justified documents');

/** Mode 15 (left): what moves the gap from ~376 to ~421 tw — the zone value (absent, 1, 200, 720), the prefix ("12",
 *  "casa", several words). Liberation Sans 11, "filhotinho", G in steps of 2 tw. */
export function buildZone(outDir) {
  mkdirSync(outDir, { recursive: true });
  const names = [];
  for (const zone of [undefined, 1, 100, 200, 360, 720]) {
    const meta = [];
    const body = [];
    for (const prefix of ['12', 'casa', 'casa casa casa casa']) {
      for (let G = 356; G <= 450; G += 2) {
        const line = M.width(prefix, 11) + G;
        meta.push({ prefix, target: 'filhotinho', g: G, size: 11, line: Math.round(line) });
        body.push(`<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="left"/><w:ind w:left="0" w:right="${Math.round(TEXTW - line)}"/></w:pPr><w:r><w:t xml:space="preserve">${esc(`${prefix} filhotinho fim fim fim fim fim fim fim fim`)}</w:t></w:r></w:p>`);
      }
    }
    const name = `zn-${zone ?? 'none'}`;
    const hyph = `<w:autoHyphenation/>${zone !== undefined ? `<w:hyphenationZone w:val="${zone}"/>` : ''}`;
    writeFileSync(join(outDir, `${name}.docx`), docx({ body: body.join(''), sect: A4, font: 'Liberation Sans', sizePt: 11, lang: 'pt-BR', compat: 15, hyph }));
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ mode: 15, jc: 'left', size: 11, zone, paras: meta }));
    names.push(name);
  }
  return names;
}
if (process.argv[1]?.endsWith('rules.mjs') && process.argv[3] === 'zone') console.log(buildZone(process.argv[2]).length, 'zone documents');

/** Mode 15 (left): does the text AFTER the word change Word's gap? "12 filhotinho" + tails, G in steps of 3 tw. */
export function buildTail(outDir) {
  mkdirSync(outDir, { recursive: true });
  const names = [];
  const tails = { none: '', fim: ' fim', fim2: ' fim fim', fim4: ' fim fim fim fim', fim8: ' fim fim fim fim fim fim fim fim', long: ' responsabilidade' };
  for (const [tk, tail] of Object.entries(tails)) {
    const meta = [];
    const body = [];
    for (const prefix of ['12', 'casa casa']) {
      for (let G = 340; G <= 520; G += 3) {
        const line = M.width(prefix, 11) + G;
        meta.push({ prefix, target: 'filhotinho', tail, g: G, size: 11, line: Math.round(line) });
        body.push(`<w:p><w:pPr><w:spacing w:after="80"/><w:jc w:val="left"/><w:ind w:left="0" w:right="${Math.round(TEXTW - line)}"/></w:pPr><w:r><w:t xml:space="preserve">${esc(`${prefix} filhotinho${tail}`)}</w:t></w:r></w:p>`);
      }
    }
    const name = `tl-${tk}`;
    writeFileSync(join(outDir, `${name}.docx`), docx({ body: body.join(''), sect: A4, font: 'Liberation Sans', sizePt: 11, lang: 'pt-BR', compat: 15 }));
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ mode: 15, jc: 'left', size: 11, paras: meta }));
    names.push(name);
  }
  return names;
}
if (process.argv[1]?.endsWith('rules.mjs') && process.argv[3] === 'tail') console.log(buildTail(process.argv[2]).length, 'tail documents');
