// Fallback-font oracle: which font Word, PowerPoint and Excel draw a character with when the run's font lacks it, per
// script and East Asian language (cases.mjs). Generates the documents, has the apps export them to XPS through Office
// COM (always under the global lock, tools/parallel/word-lock.mjs) and reads the face of every sample from the fonts
// the XPS embeds (extract.mjs).
//
//   node write/tools/fallback-lab/run.mjs [word|ppt|xl|all] [--no-export]
//
// Committed (JSON only): core/tests/fixtures/fallback-oracle/<app>.json. The XPS files EMBED Microsoft fonts and the
// generated .docx/.pptx/.xlsx are regenerated from cases.mjs: all of them stay in %TEMP%/uo-fallback-lab (never in
// the repository).
import { writeFileSync, mkdirSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { FONTS, WORD_CONFIGS, PPT_CONFIGS, samples, marker } from './cases.mjs';
import { configDocx } from './docx.mjs';
import { observeXps } from './extract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const outRoot = join(tmpdir(), 'uo-fallback-lab');
const fixDir = join(repo, 'core', 'tests', 'fixtures', 'fallback-oracle');
const argv = process.argv.slice(2);
const which = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'all';
const doExport = !argv.includes('--no-export');
const SAMPLES = samples();
mkdirSync(fixDir, { recursive: true });

function office(args) {
  const r = spawnSync('node', [join(repo, 'tools', 'parallel', 'word-lock.mjs'), '--', 'powershell', '-NoProfile',
    '-ExecutionPolicy', 'Bypass', '-File', join(here, 'office-export.ps1'), ...args], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error(`office-export ${args.join(' ')} failed`);
}

const slug = (f) => f.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** One configuration's observation: per sample the faces, the characters not drawn at all. */
function observe(file, extra = () => ({})) {
  const faces = observeXps(file, SAMPLES);
  return SAMPLES.map((s) => {
    const f = faces.get(s.n);
    const drawn = new Set((f ?? []).flatMap((x) => [...x.chars]));
    const missing = [...s.text].filter((c) => !drawn.has(c)).join('');
    return { n: s.n, script: s.script, lang: s.lang, text: s.text, faces: f ?? [], ...(missing ? { missing } : {}), ...extra(s) };
  });
}

function info(file) {
  try { return JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

function write(app, appInfo, configs) {
  const json = { app, measured: new Date().toLocaleDateString('sv'), office: appInfo, fonts: FONTS, configs };
  writeFileSync(join(fixDir, `${app}.json`), `${JSON.stringify(json, null, 1)}\n`);
  console.log(`${app}: ${configs.length} configuration(s) -> ${join(fixDir, `${app}.json`)}`);
}

// ---------------------------------------------------------------- Word
if (which === 'word' || which === 'all') {
  const docxDir = join(outRoot, 'word', 'docx'), xpsDir = join(outRoot, 'word', 'xps');
  if (doExport) {
    rmSync(docxDir, { recursive: true, force: true });
    mkdirSync(docxDir, { recursive: true });
    for (const config of WORD_CONFIGS) {
      for (const font of FONTS) writeFileSync(join(docxDir, `${config}--${slug(font)}.docx`), configDocx(config, font));
    }
    office(['-App', 'word', '-InDir', docxDir, '-OutDir', xpsDir]);
  }
  const configs = [];
  for (const config of WORD_CONFIGS) {
    for (const font of FONTS) {
      const file = join(xpsDir, `${config}--${slug(font)}.xps`);
      if (!existsSync(file)) { console.log(`missing ${file}`); continue; }
      configs.push({ config, font, samples: observe(file) });
    }
  }
  write('word', info(join(xpsDir, 'word-info.json')), configs);
}

// ---------------------------------------------------------------- PowerPoint
// The decks: PowerPoint makes the base deck (its blank presentation and Office theme, the lines in text boxes); each
// configuration is a copy whose sample paragraphs are rewritten here as ONE run with exactly the properties measured
// (PowerPoint's own language detection would otherwise split the runs and change their lang), then PowerPoint exports
// it. The run properties PowerPoint read are taken back from its own copy of the deck (<name>.back.pptx).
const escXml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unescXml = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function pptDeck(base, config, font, keep) {
  const byN = new Map(SAMPLES.map((s) => [s.n, s]));
  const out = {};
  for (const [k, v] of Object.entries(base)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(k)) { out[k] = v; continue; }
    const xml = strFromU8(v).replace(/<a:p>(.*?)<\/a:p>/gs, (whole, inner) => {
      const text = [...inner.matchAll(/<a:t>(.*?)<\/a:t>/gs)].map((m) => unescXml(m[1])).join('');
      const m = /^#(\d+) /.exec(text);
      const s = m && byN.get(+m[1]);
      if (!s) return whole;
      if (!keep(s)) return '';
      const f = escXml(font);
      const faces = `<a:latin typeface="${f}"/>${config === 'set' ? `<a:ea typeface="${f}"/><a:cs typeface="${f}"/>` : ''}`;
      return `<a:p><a:r><a:rPr${s.lang ? ` lang="${s.lang}"` : ''} sz="1400" dirty="0">${faces}</a:rPr><a:t>${escXml(text)}</a:t></a:r></a:p>`;
    }).replace(/<a:lstStyle\/><\/p:txBody>/g, '<a:lstStyle/><a:p/></p:txBody>');
    out[k] = strToU8(xml);
  }
  return zipSync(out, { level: 6 });
}

// the run properties of each sample line as PowerPoint saved them back: every run's lang and faces
function pptRunProps(file) {
  const z = unzipSync(readFileSync(file));
  const out = new Map();
  for (const k of Object.keys(z).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x))) {
    for (const p of strFromU8(z[k]).matchAll(/<a:p>(.*?)<\/a:p>/gs)) {
      const runs = [...p[1].matchAll(/<a:r>(.*?)<\/a:r>/gs)].map((r) => {
        const rpr = /<a:rPr\b([^>]*?)(?:\/>|>(.*?)<\/a:rPr>)/s.exec(r[1]);
        const t = (/<a:t>(.*?)<\/a:t>/s.exec(r[1]) ?? [])[1] ?? '';
        const face = (tag) => { const f = rpr?.[2] && new RegExp(`<a:${tag} typeface="([^"]*)"`).exec(rpr[2]); return f ? f[1] : null; };
        const lang = rpr && /\blang="([^"]*)"/.exec(rpr[1]);
        return { t: unescXml(t), lang: lang ? lang[1] : null, latin: face('latin'), ea: face('ea'), cs: face('cs') };
      });
      const m = /^#(\d+) /.exec(runs.map((r) => r.t).join(''));
      if (m) out.set(+m[1], runs.map(({ t, ...rest }) => rest).filter((r, i, a) => a.findIndex((x) => JSON.stringify(x) === JSON.stringify(r)) === i));
    }
  }
  return out;
}

if (which === 'ppt' || which === 'all') {
  const dir = join(outRoot, 'ppt'), deckDir = join(dir, 'decks'), xpsDir = join(dir, 'xps');
  // a deck per configuration, font and part (the samples without a language, those with one), each exported by a FRESH
  // PowerPoint: a cloud font a run asks for by name (Mangal, Cordia New...) stays loaded for the rest of the session and
  // would answer the other samples' fallback (record uo-pdf.md "Fallback fonts")
  const parts = { nolang: (s) => s.lang === null, lang: (s) => s.lang !== null };
  const outs = PPT_CONFIGS.flatMap((config) => FONTS.map((font) => ({ out: `${config}--${slug(font)}`, config, font })));
  if (doExport) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(deckDir, { recursive: true });
    writeFileSync(join(dir, 'jobs.json'), JSON.stringify([{ out: 'base', samples: SAMPLES.map((s) => ({ n: s.n, line: marker(s.n) + s.text })) }]));
    office(['-App', 'ppt', '-Jobs', join(dir, 'jobs.json'), '-OutDir', dir]);
    const base = unzipSync(readFileSync(join(dir, 'base.pptx')));
    for (const o of outs) {
      for (const [part, keep] of Object.entries(parts)) {
        const one = join(deckDir, `${o.out}--${part}`);
        mkdirSync(one, { recursive: true });
        writeFileSync(join(one, `${o.out}--${part}.pptx`), pptDeck(base, o.config, o.font, keep));
        office(['-App', 'pptx', '-InDir', one, '-OutDir', xpsDir]);
      }
    }
  }
  const configs = [];
  for (const o of outs) {
    const got = new Map();
    for (const [part, keep] of Object.entries(parts)) {
      const file = join(xpsDir, `${o.out}--${part}.xps`);
      if (!existsSync(file)) { console.log(`missing ${file}`); continue; }
      const props = pptRunProps(join(xpsDir, `${o.out}--${part}.back.pptx`));
      for (const s of observe(file, (x) => ({ runs: props.get(x.n) ?? null }))) if (keep(s)) got.set(s.n, s);
    }
    configs.push({ config: o.config, font: o.font, samples: SAMPLES.map((s) => got.get(s.n)).filter(Boolean) });
  }
  write('ppt', info(join(dir, 'ppt-info.json')), configs);
}

// ---------------------------------------------------------------- Excel
if (which === 'xl' || which === 'all') {
  const dir = join(outRoot, 'xl');
  // a cell has one font and no language: the samples without a language only
  const cells = SAMPLES.filter((s) => s.lang === null);
  const jobs = FONTS.map((font) => ({ out: `cell--${slug(font)}`, font, config: 'cell',
    samples: cells.map((s) => ({ n: s.n, line: marker(s.n) + s.text })) }));
  if (doExport) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'jobs.json'), JSON.stringify(jobs));
    office(['-App', 'xl', '-Jobs', join(dir, 'jobs.json'), '-OutDir', dir]);
  }
  const configs = [];
  for (const j of jobs) {
    const file = join(dir, `${j.out}.xps`);
    if (!existsSync(file)) { console.log(`missing ${file}`); continue; }
    configs.push({ config: 'cell', font: j.font, samples: observe(file).filter((s) => s.lang === null) });
  }
  write('xl', info(join(dir, 'xl-info.json')), configs);
}
