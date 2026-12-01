// Word lists for the hyphenation lab: every lower-case word form (stems + Hunspell affix expansion, one level of
// continuation suffixes) of the repository's open spelling dictionaries (shared/spell/src/dicts: pt-BR VERO, en-US
// SCOWL, es RLA-ES), letters only, at least 5 letters (Word's minimums 2/3 leave no point in shorter words).
// The lists are an INPUT of the measurement only (which words Word is asked to hyphenate); nothing here is shipped.
//
//   node write/tools/hyphen-lab/words.mjs <pt-BR|en-US|es> <out.txt>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DICTS = new URL('../../../shared/spell/src/dicts/', import.meta.url);

export function readDict(id) {
  const s = readFileSync(new URL(`${id}.ts`, DICTS), 'utf8');
  const g = (k) => {
    const tag = `export const ${k} = \``;
    const b = s.slice(s.indexOf(tag) + tag.length);
    return b.slice(0, b.indexOf('`'));
  };
  return { aff: g('aff'), dic: g('dic') };
}

/** Hunspell flags of a string (FLAG char / UTF-8: one code point each; long: two; num: comma list). */
function splitFlags(s, mode) {
  if (!s) return [];
  if (mode === 'long') return s.match(/../g) ?? [];
  if (mode === 'num') return s.split(',');
  return [...s];
}

export function parseAff(aff) {
  const mode = /^FLAG\s+long/m.test(aff) ? 'long' : /^FLAG\s+num/m.test(aff) ? 'num' : 'char';
  const rules = new Map(); // flag -> { kind, cross, entries: [{ strip, add, cont, re }] }
  const lines = aff.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(SFX|PFX)\s+(\S+)\s+([YN])\s+(\d+)/);
    if (!m) continue;
    const [, kind, flag, cross, count] = m;
    const entries = [];
    for (let k = 1; k <= +count; k++) {
      const f = (lines[i + k] ?? '').trim().split(/\s+/);
      if (f[0] !== kind || f[1] !== flag) continue;
      const strip = f[2] === '0' ? '' : f[2];
      const [addRaw, contRaw] = (f[3] ?? '').split('/');
      const add = addRaw === '0' ? '' : addRaw;
      const cond = f[4] ?? '.';
      let re;
      try { re = new RegExp(kind === 'SFX' ? `${cond}$` : `^${cond}`, 'u'); } catch { re = null; }
      entries.push({ strip, add, cont: splitFlags(contRaw, mode), re });
    }
    i += +count;
    rules.set(flag, { kind, cross: cross === 'Y', entries });
  }
  return { mode, rules };
}

function applySfx(w, e) {
  if (e.re && !e.re.test(w)) return null;
  if (e.strip && !w.endsWith(e.strip)) return null;
  return w.slice(0, w.length - e.strip.length) + e.add;
}
function applyPfx(w, e) {
  if (e.re && !e.re.test(w)) return null;
  if (e.strip && !w.startsWith(e.strip)) return null;
  return e.add + w.slice(e.strip.length);
}

/** Every form of the dictionary (stems and affixed forms). */
export function forms(id) {
  const { aff, dic } = readDict(id);
  const { mode, rules } = parseAff(aff);
  const out = new Set();
  for (const line of dic.split('\n').slice(1)) {
    const t = line.trim().split(/\s+/)[0];
    if (!t) continue;
    const slash = t.search(/(?<!\\)\//);
    const stem = slash < 0 ? t : t.slice(0, slash);
    const flags = slash < 0 ? [] : splitFlags(t.slice(slash + 1), mode);
    out.add(stem);
    const sfx = [];
    for (const f of flags) {
      const r = rules.get(f);
      if (!r || r.kind !== 'SFX') continue;
      for (const e of r.entries) {
        const w = applySfx(stem, e);
        if (w === null) continue;
        out.add(w);
        sfx.push([w, r.cross]);
        for (const c of e.cont) {
          const r2 = rules.get(c);
          if (!r2 || r2.kind !== 'SFX') continue;
          for (const e2 of r2.entries) { const w2 = applySfx(w, e2); if (w2 !== null) out.add(w2); }
        }
      }
    }
    for (const f of flags) {
      const r = rules.get(f);
      if (!r || r.kind !== 'PFX') continue;
      for (const e of r.entries) {
        const w = applyPfx(stem, e);
        if (w === null) continue;
        out.add(w);
        if (r.cross) for (const [s, cross] of sfx) if (cross) { const w2 = applyPfx(s, e); if (w2 !== null) out.add(w2); }
      }
    }
  }
  return [...out].filter((w) => /^\p{Ll}+$/u.test(w) && [...w].length >= 5).sort();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [id, out] = process.argv.slice(2);
  const list = forms(id);
  writeFileSync(out, `${list.join('\n')}\n`);
  console.log(`${id}: ${list.length} forms`);
}
