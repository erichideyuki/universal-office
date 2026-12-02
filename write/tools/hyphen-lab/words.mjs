// Word lists for the hyphenation lab: every lower-case word form (stems + Hunspell affix expansion, one level of
// continuation suffixes) of the repository's open spelling dictionaries (shared/spell/src/dicts: pt-BR VERO, en-US
// SCOWL, es RLA-ES), letters only, at least 5 letters (Word's minimums 2/3 leave no point in shorter words).
// The lists are an INPUT of the measurement only (which words Word is asked to hyphenate); nothing here is shipped.
//
//   node write/tools/hyphen-lab/words.mjs <pt-BR|en-US|es> <out.txt>
//   node write/tools/hyphen-lab/words.mjs --aff <x.aff> --dic <x.dic> --out <out.txt> [--caps] [--no-cross]   (any Hunspell pair)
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
  return formsOf(aff, dic);
}

/** The text of a Hunspell file in its `SET` encoding (the .aff names it; UTF-8 when it does not). */
export function readHunspell(affPath, dicPath) {
  const raw = readFileSync(affPath);
  const set = (raw.toString('latin1').match(/^SET\s+(\S+)/m)?.[1] ?? 'UTF-8').toUpperCase();
  const enc = /^(ISO-?8859-1|ISO8859-15|ISO-8859-15|LATIN1|WINDOWS-1252|CP1252)$/.test(set) ? 'latin1' : 'utf8';
  if (enc === 'utf8' && set !== 'UTF-8') throw new Error(`unsupported SET ${set}`);
  return { aff: raw.toString(enc), dic: readFileSync(dicPath).toString(enc) };
}

const KEEP_LOWER = /^\p{Ll}+$/u;
const KEEP_CAPS = /^\p{L}\p{Ll}*$/u;

/** The forms of an .aff/.dic pair. Options (W14b, the downloaded LibreOffice dictionaries): `caps` also keeps forms
 *  with a capital first letter (German nouns), lower-cased; `flags` honours FORBIDDENWORD (stem and forms dropped),
 *  NEEDAFFIX and ONLYINCOMPOUND (the bare stem dropped, its affixed forms kept) and lets only the forms kept enter the
 *  set (the Italian dictionary's prefixes × clitic suffixes exceed a Set's size otherwise); `cross: false` skips the
 *  prefix × suffix cross product. Defaults: the original behaviour. */
export function formsOf(aff, dic, { caps = false, flags = false, cross = true } = {}) {
  const { mode, rules } = parseAff(aff);
  const flagOf = (k) => (flags ? (aff.match(new RegExp(`^${k}\\s+(\\S+)`, 'm'))?.[1] ?? null) : null);
  const forbidden = flagOf('FORBIDDENWORD');
  const needAffix = [flagOf('NEEDAFFIX'), flagOf('ONLYINCOMPOUND')].filter(Boolean);
  const keepRe = caps ? KEEP_CAPS : KEEP_LOWER;
  const out = new Set();
  const add = flags ? (w) => { if (keepRe.test(w) && w.length <= 48) out.add(w); } : (w) => out.add(w);
  for (const line of dic.split('\n').slice(1)) {
    const t = line.trim().split(/\s+/)[0];
    if (!t) continue;
    const slash = t.search(/(?<!\\)\//);
    const stem = (slash < 0 ? t : t.slice(0, slash)).replace(/\\\//g, '/');
    const flags_ = slash < 0 ? [] : splitFlags(t.slice(slash + 1), mode);
    if (forbidden && flags_.includes(forbidden)) continue;
    if (!needAffix.some((f) => flags_.includes(f))) add(stem);
    const sfx = [];
    for (const f of flags_) {
      const r = rules.get(f);
      if (!r || r.kind !== 'SFX') continue;
      for (const e of r.entries) {
        const w = applySfx(stem, e);
        if (w === null) continue;
        if (!(forbidden && e.cont.includes(forbidden))) add(w);
        sfx.push([w, r.cross]);
        for (const c of e.cont) {
          const r2 = rules.get(c);
          if (!r2 || r2.kind !== 'SFX') continue;
          for (const e2 of r2.entries) { const w2 = applySfx(w, e2); if (w2 !== null) add(w2); }
        }
      }
    }
    for (const f of flags_) {
      const r = rules.get(f);
      if (!r || r.kind !== 'PFX') continue;
      for (const e of r.entries) {
        const w = applyPfx(stem, e);
        if (w === null) continue;
        add(w);
        if (r.cross && cross) for (const [s, sCross] of sfx) if (sCross) { const w2 = applyPfx(s, e); if (w2 !== null) add(w2); }
      }
    }
  }
  const res = new Set();
  for (const w of out) if (keepRe.test(w) && [...w].length >= 5) res.add(caps ? w.toLowerCase() : w);
  return [...res].sort();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2);
  const ai = argv.indexOf('--aff');
  if (ai >= 0) {
    const di = argv.indexOf('--dic');
    const out = argv[argv.indexOf('--out') + 1];
    const { aff, dic } = readHunspell(argv[ai + 1], argv[di + 1]);
    const list = formsOf(aff, dic, { caps: argv.includes('--caps'), flags: true, cross: !argv.includes('--no-cross') });
    writeFileSync(out, `${list.join('\n')}\n`);
    console.log(`${argv[ai + 1]}: ${list.length} forms`);
    process.exit(0);
  }
  const [id, out] = argv;
  const list = forms(id);
  writeFileSync(out, `${list.join('\n')}\n`);
  console.log(`${id}: ${list.length} forms`);
}
