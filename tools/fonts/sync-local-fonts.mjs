#!/usr/bin/env node
// Fontes PROPRIETÁRIAS que os demos, labs e testes de fidelidade usam (Aptos,
// Aptos Narrow/Display, Calibri, Arial) NÃO ficam no repositório — a licença
// ("Microsoft supplied font") só permite usá-las no produto em que vieram.
// Este script as copia das fontes INSTALADAS nesta máquina (Windows\Fonts,
// fontes do usuário e o cache CloudFonts do Office 365, onde moram as Aptos)
// para os caminhos que os demos/labs esperam — todos ignorados pelo git.
//
//   npm run fonts:sync              # copia o que falta
//   npm run fonts:sync -- --force   # recopia tudo
//
// Sem a fonte na máquina, o caminho fica vazio e o app cai na substituta
// aberta (Liberation Sans) — renderiza, mas sem fidelidade de métricas.
import { readdirSync, readFileSync, statSync, mkdirSync, copyFileSync, existsSync, linkSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontMeta } from './font-license.mjs';
import { CJK_FILE, CJK_OUT, SCRIPT_FILE, SCRIPT_FONTS_OUT } from '../lib/generated-fonts.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const force = process.argv.includes('--force');

/** Destino (relativo à raiz) → família/peso/itálico. */
const four = (dir, family, name) => [
  [`${dir}/${name}-regular.ttf`, family, 400, false],
  [`${dir}/${name}-bold.ttf`, family, 700, false],
  [`${dir}/${name}-italic.ttf`, family, 400, true],
  [`${dir}/${name}-bolditalic.ttf`, family, 700, true],
];
const MANIFEST = [
  // slides: demo (index.html) e lab de fidelidade (harness.html)
  ...four('slides/packages/slides/demo/fonts', 'Aptos', 'aptos'),
  ...four('slides/tools/ppt-lab/fonts', 'Aptos', 'aptos'),
  ...four('slides/packages/slides/demo/fonts/os', 'Arial', 'arial'),
  ...four('slides/packages/slides/demo/fonts/os', 'Calibri', 'calibri'),
  // sheet: demo, lab do Excel e testes de PDF (sheet/export, dotnet)
  ...four('sheet/packages/sheet/demo/fonts', 'Aptos Narrow', 'aptos-narrow'),
  ...four('sheet/tools/excel-lab/fonts', 'Aptos Narrow', 'aptos-narrow'),
  // site (universal-office.js carrega por nome)
  ...four('site/assets/fonts', 'Aptos', 'aptos'),
  ['site/assets/fonts/aptos-display.ttf', 'Aptos Display', 400, false],
  ['site/assets/fonts/calibri.ttf', 'Calibri', 400, false],
  ['site/assets/fonts/calibrib.ttf', 'Calibri', 700, false],
  ['site/assets/fonts/calibrii.ttf', 'Calibri', 400, true],
  ['site/assets/fonts/calibriz.ttf', 'Calibri', 700, true],
  // write: lab do Word e testes de paridade de PDF do dotnet
  ...four('write/tools/word-lab/fonts', 'Aptos', 'aptos'),
  ['write/tools/word-lab/fonts/aptos-display.ttf', 'Aptos Display', 400, false],
];

const ROOTS = [
  join(process.env.WINDIR ?? 'C:/Windows', 'Fonts'),
  join(process.env.LOCALAPPDATA ?? '', 'Microsoft/Windows/Fonts'),
  join(process.env.LOCALAPPDATA ?? '', 'Microsoft/FontCache/4/CloudFonts'),
  '/Library/Fonts', join(process.env.HOME ?? '', 'Library/Fonts'), // macOS (Office instala aqui)
  '/usr/share/fonts', join(process.env.HOME ?? '', '.local/share/fonts'),
].filter((p) => p && existsSync(p));

const wanted = new Set(MANIFEST.map(([, fam]) => fam.toLowerCase()));
const index = new Map(); // `${família}|${itálico}` → [{ peso, caminho }]
for (const r of ROOTS) {
  const stack = [r];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { stack.push(p); continue; }
      if (!/\.(ttf|otf)$/i.test(e.name)) continue;
      let m;
      try { m = fontMeta(readFileSync(p)); } catch { continue; }
      const fam = m?.[1];
      if (!fam || !wanted.has(fam.toLowerCase())) continue;
      const key = `${fam.toLowerCase()}|${!!m.italic}`;
      const list = index.get(key) ?? [];
      let mtime = 0;
      try { mtime = statSync(p).mtimeMs; } catch { /* segue */ }
      list.push({ weight: m.weight ?? 400, path: p, mtime });
      index.set(key, list);
    }
  }
}

/**
 * Face da família com o peso EXATO (Bold = 700, não SemiBold/ExtraBold); senão
 * a mais próxima. Empate (o cache do Office guarda versões antigas da mesma
 * face): a mais recente.
 */
function pick(fam, weight, italic) {
  const list = index.get(`${fam.toLowerCase()}|${italic}`) ?? [];
  let best;
  for (const f of list) {
    const d = Math.abs(f.weight - weight), bd = best ? Math.abs(best.weight - weight) : Infinity;
    if (d < bd || (d === bd && f.mtime > best.mtime)) best = f;
  }
  return best && Math.abs(best.weight - weight) <= 100 ? best.path : undefined;
}

let copied = 0, kept = 0;
const missing = [];
for (const [dest, fam, weight, italic] of MANIFEST) {
  const abs = join(root, dest);
  if (existsSync(abs) && !force) { kept++; continue; }
  const src = pick(fam, weight, italic);
  if (!src) { missing.push(`${dest} (${fam} ${weight}${italic ? ' itálico' : ''})`); continue; }
  mkdirSync(dirname(abs), { recursive: true });
  copyFileSync(src, abs);
  copied++;
}
console.log(`fonts:sync — ${copied} copiada(s), ${kept} já presente(s), ${missing.length} ausente(s) na máquina`);
if (missing.length) {
  console.log('  Ausentes (instale o Office 365 / a fonte no sistema; o app usa a substituta aberta):');
  for (const m of missing) console.log(`    ${m}`);
}
if (!ROOTS.length) console.log(`  nenhuma pasta de fontes do sistema encontrada (procurei: Windows\\Fonts, CloudFonts, ~/Library/Fonts…)`);

// Substitutas ABERTAS métrico-compatíveis (Carlito ↔ Calibri, Caladea ↔
// Cambria, Liberation Serif/Mono ↔ Times New Roman/Courier New): versionadas
// UMA vez em shared/fonts/files e copiadas para as bases de fontes dos demos e
// do site (cópias no .gitignore). O resolvedor de fontes busca lá; sem elas,
// cai na Liberation Sans.
const OPEN_SRC = join(root, 'shared/fonts/files');
const OPEN_DESTS = [
  'write/packages/editor/demo/fonts',
  'sheet/packages/sheet/demo/fonts',
  'slides/packages/slides/demo/fonts',
  'site/assets/fonts',
];
/** `dest` already holds `src`: the same file (a hard link) or the same bytes. A regenerated file of the same size (the
 * CJK slices, rebuilt with new tables) is NOT unchanged. */
function unchanged(src, dest) {
  if (!existsSync(dest)) return false;
  const a = statSync(src), b = statSync(dest);
  if (a.size !== b.size) return false;
  if (a.ino && a.ino === b.ino && a.dev === b.dev) return true;
  return readFileSync(src).equals(readFileSync(dest));
}

let openCopied = 0;
if (existsSync(OPEN_SRC)) {
  const files = readdirSync(OPEN_SRC).filter((f) => /\.ttf$|^LICENSE-/.test(f));
  for (const dir of OPEN_DESTS) {
    mkdirSync(join(root, dir), { recursive: true });
    for (const f of files) {
      const src = join(OPEN_SRC, f), dest = join(root, dir, f);
      if (!force && unchanged(src, dest)) continue;
      copyFileSync(src, dest);
      openCopied++;
    }
  }
}
console.log(`fonts:sync — substitutas abertas: ${openCopied} copiada(s) para ${OPEN_DESTS.length} base(s)`);

/**
 * Copies the files of `src` that pass `keep` into `<dest>/<sub>` of each base (hard link when the volume allows, else
 * a copy); an unchanged file (the same link, or the same bytes) stays. Returns how many were written, or -1 when `src` does not exist.
 */
function mirror(src, keep, sub = '') {
  if (!existsSync(src)) return -1;
  const files = readdirSync(src).filter(keep);
  let n = 0;
  for (const dir of OPEN_DESTS) {
    const to = join(root, dir, sub);
    mkdirSync(to, { recursive: true });
    for (const f of files) {
      const from = join(src, f), dest = join(to, f);
      if (!force && unchanged(from, dest)) continue;
      rmSync(dest, { force: true });
      try { linkSync(from, dest); } catch { copyFileSync(from, dest); }
      n++;
    }
  }
  return n;
}

// The open Noto faces of the script substitutes outside CJK (Arabic, Hebrew, Indic, Thai…: `npm run fonts:scripts`,
// tools/fonts/scripts/out, git-ignored): next to the other open fonts, as `<file>-regular|bold.ttf` (catalog BUNDLED).
const scripts = mirror(join(root, SCRIPT_FONTS_OUT), (f) => SCRIPT_FILE.test(f));
console.log(scripts < 0
  ? 'fonts:sync — script fonts: tools/fonts/scripts/out is missing (npm run fonts:scripts); without them Arabic, Hebrew, Indic, Thai… text falls back to Liberation Sans'
  : `fonts:sync — script fonts: ${scripts} copied to ${OPEN_DESTS.length} base(s)`);

// The CJK slices (`npm run fonts:cjk`, tools/fonts/cjk/out, git-ignored): in the `cjk/` subfolder of each base — the
// URL contract of @universal-office/font-files-cjk (`<fonts>/cjk/<file>-<weight>-<slice>.ttf`).
const cjk = mirror(join(root, CJK_OUT), (f) => CJK_FILE.test(f), 'cjk');
console.log(cjk < 0
  ? 'fonts:sync — CJK slices: tools/fonts/cjk/out is missing (npm run fonts:cjk); without them CJK text falls back to the machine\'s fonts'
  : `fonts:sync — CJK slices: ${cjk} copied to the cjk/ folder of ${OPEN_DESTS.length} base(s)`);
