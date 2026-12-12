#!/usr/bin/env node
// The open stand-ins of the Office symbol fonts (record core/docs/modules/uo-fonts.md, "Symbol font substitutes"):
// downloads them from open-metric-fonts at a pinned commit, checks each file against its sha256 and writes it into
// shared/fonts/files (the base package @universal-office/font-files, and the native library through the `symbol-fonts`
// feature of uo-fonts) with its licence: the project's OFL.txt (copyright lines + SIL OFL 1.1) followed by its FONTLOG.
//
//   node tools/fonts/symbols/fetch.mjs            write the files (fails on a hash that differs)
//   node tools/fonts/symbols/fetch.mjs --check    compare the files in shared/fonts/files with the pinned hashes
//
// Chosen by measurement (tools/fonts/symbols/measure.py against the Microsoft files of a Windows machine, 2026-12-11):
// every code 0x20-0xFF of the original in the symbol cmap (3,0), every advance equal, the same usWinAscent/Descent,
// hhea and typo metrics, TrueType outlines, fsType 0, OFL 1.1 with no Reserved Font Name of their own. They keep their
// names (the Microsoft names are trademarks); the catalog maps the requested family to them (shared/fonts/src/catalog.ts).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OUT = join(root, 'shared', 'fonts', 'files');
const REPO = 'open-metric-fonts/open-metric-fonts';
const COMMIT = '8a53bd180cb72578a98c09ebd993f8da9e95d7d3';

/** stands in for → [folder in the repository, file there, our file stem, sha256 of the TTF] */
export const SYMBOL_FONTS = [
  ['Wingdings', 'shearwater', 'Shearwater-Regular.ttf', 'shearwater', 'c03392a070cf122ab056c1e0e27125599bca3d630e98a2d32843f809ed42da24'],
  ['Wingdings 2', 'shearwater-2', 'Shearwater2.ttf', 'shearwater2', 'cb888762f02f9be9891b448b18b089fb8b6cc9e1a9ae3c77e94ad2bdced41b55'],
  ['Wingdings 3', 'shearwater-3', 'Shearwater3.ttf', 'shearwater3', '1454265cf370bfaeb155145352c2265fc6499a8a1c5a3565f30e7efc7d8aa3c2'],
  ['Webdings', 'skein', 'Skein.ttf', 'skein', '6cecd527641e149a1278d13374549b42ff01af5eb311da57229b03ad3beb298d'],
  ['Symbol', 'countersign', 'CountersignMT.ttf', 'countersign', 'aa4eaa80cecd88ab1d49617d0fdb16a5b497b2034b41422f6661a75045928204'],
];

const sha = (b) => createHash('sha256').update(b).digest('hex');
const raw = (folder, file) => `https://raw.githubusercontent.com/${REPO}/${COMMIT}/fonts/${folder}/${file}`;

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

if (process.argv.includes('--check')) {
  let bad = 0;
  for (const [, , , stem, hash] of SYMBOL_FONTS) {
    const got = sha(readFileSync(join(OUT, `${stem}-regular.ttf`)));
    if (got !== hash) { console.error(`${stem}-regular.ttf: ${got} != ${hash}`); bad++; }
  }
  if (bad) process.exit(1);
  console.log(`symbol fonts: ${SYMBOL_FONTS.length} files match the pinned hashes`);
} else {
  for (const [stands, folder, file, stem, hash] of SYMBOL_FONTS) {
    const ttf = await get(raw(folder, file));
    if (sha(ttf) !== hash) throw new Error(`${folder}/${file}: sha256 ${sha(ttf)}, expected ${hash}`);
    const ofl = (await get(raw(folder, 'OFL.txt'))).toString('utf8').replace(/\r\n/g, '\n');
    const log = (await get(raw(folder, 'FONTLOG.txt'))).toString('utf8').replace(/\r\n/g, '\n');
    writeFileSync(join(OUT, `${stem}-regular.ttf`), ttf);
    writeFileSync(join(OUT, `LICENSE-${stem}.txt`), [
      `${stem}-regular.ttf — the open stand-in for ${stands} (same codes, advances and line height; its own glyphs)`,
      `From https://github.com/${REPO} (fonts/${folder}/${file}), commit ${COMMIT}, sha256 ${hash}.`,
      'Licensed under the SIL Open Font License 1.1 (below), followed by the FONTLOG of the font.',
      '',
      ofl.trimEnd(),
      '',
      '----------------------------------------------------------------------------------------------------',
      '',
      log.trimEnd(),
      '',
    ].join('\n'));
    console.log(`${stem}-regular.ttf (${ttf.length} bytes) — ${stands}`);
  }
}
