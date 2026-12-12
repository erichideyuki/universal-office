// The layout of cjk-slices.json: ordinary JSON, one slice per line so a regeneration diffs line by line.
//
// {
//   note, googleFontsCommit, fonttools, fileName: "<file>-<weight>-<id>.ttf",
//   families: [{
//     family: "Noto Sans JP", file: "notosansjp", region: "jp", license: {spdx, file, sha256}, source: {url, sha256}, plan,
//     slices: [{id, ranges}],                      // the cmap coverage of each slice, compact hex ranges, the SAME for
//                                                  // every weight (checked); stylesheet order, then the extra slices x0…;
//                                                  // a slice the family has no code point of is left out
//     weights: [{weight: 400, files: [{id, file, bytes, sha256, glyphs}]}, {weight: 700, …}]
//   }]
// }
//
// A code point in several slices (Google's alphabetic slices overlap the numbered ones) belongs to the LAST one, as a
// browser picks the last-declared @font-face whose unicode-range matches (gen-table.mjs applies the same rule).
import { writeFileSync } from 'node:fs';

export function writeManifest(path, m) {
  const j = (v) => JSON.stringify(v);
  const lines = ['{'];
  for (const k of ['note', 'googleFontsCommit', 'fonttools', 'fileName']) lines.push(` ${j(k)}: ${j(m[k])},`);
  lines.push(' "families": [');
  m.families.forEach((f, fi) => {
    lines.push('  {');
    for (const k of ['family', 'file', 'region', 'license', 'source', 'plan']) lines.push(`   ${j(k)}: ${j(f[k])},`);
    lines.push('   "slices": [');
    f.slices.forEach((s, i) => lines.push(`    ${j(s)}${i + 1 < f.slices.length ? ',' : ''}`));
    lines.push('   ],');
    lines.push('   "weights": [');
    f.weights.forEach((w, wi) => {
      lines.push(`    { "weight": ${w.weight}, "files": [`);
      w.files.forEach((s, i) => lines.push(`     ${j(s)}${i + 1 < w.files.length ? ',' : ''}`));
      lines.push(`    ] }${wi + 1 < f.weights.length ? ',' : ''}`);
    });
    lines.push('   ]');
    lines.push(`  }${fi + 1 < m.families.length ? ',' : ''}`);
  });
  lines.push(' ]', '}', '');
  writeFileSync(path, lines.join('\n'));
}
