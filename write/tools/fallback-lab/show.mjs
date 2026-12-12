// Prints the measured faces of an app as a table: one row per sample (script, language), one column per configuration.
//   node write/tools/fallback-lab/show.mjs word|ppt|xl [--script hani]
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = process.argv[2] ?? 'word';
const si = process.argv.indexOf('--script');
const only = si > 0 ? process.argv[si + 1] : null;
const j = JSON.parse(readFileSync(join(here, '..', '..', '..', 'core', 'tests', 'fixtures', 'fallback-oracle', `${app}.json`), 'utf8'));
const abbrev = { Calibri: 'Cal', 'Times New Roman': 'TNR', Arial: 'Ari', Aptos: 'Apt', Cambria: 'Cam', Georgia: 'Geo' };
const cell = (s, font) => {
  const f = s.faces.map((x) => `${x.family === font ? '=' : x.family}${x.notdef ? '(notdef)' : ''}${x.chars.length < [...s.text].length ? `[${x.chars}]` : ''}`);
  return f.join('+') + (s.missing ? ` -${s.missing}` : '');
};
const cols = j.configs.map((c) => `${c.config}/${abbrev[c.font] ?? c.font}`);
console.log(['sample', ...cols].join(' | '));
for (const [i, s] of j.configs[0].samples.entries()) {
  if (only && s.script !== only) continue;
  const row = j.configs.map((c) => cell(c.samples[i], c.font));
  const same = row.every((x) => x === row[0]);
  console.log(`${s.script}${s.lang ? `/${s.lang}` : ''} | ${same ? `ALL: ${row[0]}` : row.join(' | ')}`);
}
