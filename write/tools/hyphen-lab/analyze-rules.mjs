// Hyphenation lab: reads Word's first lines of the rules.mjs documents and prints, per document and (prefix, target),
// Word's outcome along the gap g: '.' = the target went down whole, a digit = hyphenated after that many letters.
//
//   node write/tools/hyphen-lab/analyze-rules.mjs <dir>
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const squash = (s) => [...s].filter((c) => !/\s/u.test(c) && c !== '-' && c !== '­').join('');

export function outcomes(dir, name, which = 'word') {
  const meta = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
  const w = JSON.parse(readFileSync(join(dir, `${name}.${which}.json`), 'utf8'));
  const lines = w.pages.flatMap((p) => p.lines.map((l) => squash(l.text)));
  let i = 0;
  const out = [];
  for (const p of meta.paras) {
    const prefix = { one: 'casa', many: 'a casa de um bom amigo meu' }[p.prefix] ?? p.prefix;
    const text = squash(p.tail !== undefined ? `${prefix} ${p.target}${p.tail}` : `${prefix} ${p.target} fim fim fim fim fim fim fim fim`);
    let acc = '';
    const ls = [];
    while (i < lines.length && acc.length < text.length) { acc += lines[i]; ls.push(lines[i]); i++; }
    if (acc !== text) { out.push({ ...p, k: null }); continue; }
    const first = ls[0];
    const sp = squash(prefix);
    let k;
    if (first === sp) k = 0;
    else if (first.startsWith(sp) && p.target.startsWith(first.slice(sp.length))) k = [...first.slice(sp.length)].length;
    else k = -1;
    out.push({ ...p, k });
  }
  return { meta, out };
}

if (process.argv[1]?.endsWith('analyze-rules.mjs')) {
  const dir = process.argv[2];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.word.json')).sort()) {
    const name = f.replace(/\.word\.json$/, '');
    if (!existsSync(join(dir, `${name}.json`))) continue;
    const { out } = outcomes(dir, name);
    const ours = existsSync(join(dir, `${name}.ours.json`)) ? outcomes(dir, name, 'ours').out : null;
    const groups = new Map();
    for (const o of out) {
      const key = `${o.prefix}/${o.target}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    console.log(name);
    for (const [key, os] of groups) {
      const first = os.find((o) => o.k > 0);
      const enc = (xs) => xs.map((o) => (o.k === null ? '?' : o.k === 0 ? '.' : o.k < 0 ? 'x' : o.k.toString(36))).join('');
      console.log(`  ${key.padEnd(28)} g ${os[0].g}…${os.at(-1).g}: ${os.map((o) => (o.k === null ? '?' : o.k === 0 ? '.' : o.k < 0 ? 'x' : o.k.toString(36))).join('')}  first hyphenation at g=${first?.g ?? '-'}`);
      if (ours) { const mine = enc(ours.filter((o) => `${o.prefix}/${o.target}` === key)); const w = enc(os); console.log(`  ${'ours'.padEnd(28)}            ${mine}${mine === w ? '  (equal)' : ''}`); }
    }
  }
}
