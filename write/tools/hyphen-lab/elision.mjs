// Hyphenation lab (W14b): the points of a word after an elision ("l'", "d'", "dell'"…) in French and Italian. Measured:
// Word hyphenates "l'" + word with the word's own points shifted, except — Italian: the word's point after ONE letter
// (which a word alone never uses) is used ("all'a-dul-te-ra-ti-ve-le", 1,146 of 3,600 elided forms); French: the
// word's point after TWO letters is used for some words and not for others ("d'ex-trapolera" but "d'ammo-cète"), the
// same whatever the elided word (l', d', qu', j', n', s'). One paragraph per word gives that point: "l'" + word alone at
// the start of a line whose first line holds 3 (Italian: l'a-) or 4 (French: l'am-) characters.
//
//   node write/tools/hyphen-lab/elision.mjs gen <fr|it> <outDir>   (every word of the capture) → docx + manifest (lang fr-FR/it-IT)
//        then: measure.mjs <fr-FR|it-IT> <words> <outDir> --no-gen
//   node write/tools/hyphen-lab/elision.mjs merge <fr|it> <outDir>/<lang>.points.tsv <out.tsv>
//        → `'word<TAB>points` lines (the apostrophe + the word, points counted from the apostrophe) for captures.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { docx } from './zip.mjs';
import { itemPara, sect, MAX_LEN } from './gen.mjs';
import { readPoints } from './compare.mjs';

const PER = 6000;
const LANG = { fr: 'fr-FR', it: 'it-IT' };
const I = { fr: 4, it: 3 }; // "l'" + 2 letters (French) / 1 letter (Italian)

function capture(id) {
  const out = new Map();
  const file = new URL(`../../../core/tools/hyphen/word-points/${id}.txt.gz`, import.meta.url);
  for (const l of gunzipSync(readFileSync(file)).toString('utf8').split('\n')) {
    if (!l) continue;
    const p = [];
    let k = 0;
    for (const c of l) { if (c === '-') p.push(k); else k++; }
    out.set(l.replace(/-/g, ''), p);
  }
  return out;
}

const [cmd, id, a, b] = process.argv.slice(2);
if (cmd === 'gen') {
  const words = [...capture(id).keys()].filter((w) => [...w].length + 2 <= MAX_LEN && [...w].length >= 4);
  mkdirSync(join(a, 'docx'), { recursive: true });
  mkdirSync(join(a, 'manifest'), { recursive: true });
  const items = words.map((w) => ({ w: `l'${w}`, i: I[id] }));
  for (let k = 0; k * PER < items.length; k++) {
    const chunk = items.slice(k * PER, (k + 1) * PER);
    const name = `${LANG[id]}-el-${String(k).padStart(3, '0')}`;
    writeFileSync(join(a, 'docx', `${name}.docx`), docx({ body: chunk.map((it) => itemPara(it.w, it.i, LANG[id])).join(''), sect: sect(), font: 'Liberation Mono', sizePt: 10, lang: LANG[id], compat: 15 }));
    writeFileSync(join(a, 'manifest', `${name}.json`), JSON.stringify({ lang: LANG[id], mode: 15, items: chunk }));
  }
  console.log(`${id}: ${items.length} elided words`);
} else if (cmd === 'merge') {
  const cap = capture(id);
  const rows = [];
  let used = 0;
  for (const [t, p] of readPoints(a)) {
    const w = t.slice(2);
    const base = cap.get(w);
    // only the words an elision comes before (a vowel or h)
    if (!base || !/^[aeiouyhàâäéèêëîïôöûùüœæáíóú]/u.test(w)) continue;
    // the apostrophe + the word: base point k → k + 1; Italian: the point after one letter as measured; French: the
    // point after two letters as measured (the base's other points are the same, measured on 3,600 forms)
    const has = p.includes(I[id]);
    if (has) used++;
    const pts = base.filter((k) => k >= (id === 'fr' ? 3 : 2)).map((k) => k + 1);
    if (has) pts.push(id === 'fr' ? 3 : 2);
    rows.push(`'${w}\t${pts.sort((x, y) => x - y).join(',')}`);
  }
  writeFileSync(b, `${rows.join('\n')}\n`);
  console.log(`${id}: ${rows.length} elided forms, ${used} with the measured point`);
}
