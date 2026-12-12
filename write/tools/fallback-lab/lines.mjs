// Fallback-font oracle, part 2 (2026-12): what a character drawn by a FALLBACK face does to the line, and which face
// draws Han characters a Japanese font lacks.
//
//   node write/tools/fallback-lab/lines.mjs [lines|han|all] [--no-export]
//
// lines  per run font (Calibri, Times New Roman), slot set-up (unset: w:ascii/w:hAnsi only; theme: Word's docDefaults
//        and theme) and line spacing (single, 1.15, exactly 15 pt, at least 14 pt), the baselines of a plain line, then
//        of each test line (`#n Abc <T> def`) followed by a plain line. From them: the test line's height above and below
//        the baseline (the plain line's split is the first line's baseline minus the top margin) and the face Word drew T
//        with. The explicit lines name the fallback family itself, to compare.
// han    per run font, one paragraph per configuration (language, eastAsia slot) holding simplified-only,
//        traditional-only and extension A/B ideographs: the face of every character, and the ones drawn as .notdef.
//
// Committed (JSON only): core/tests/fixtures/fallback-oracle/word-lines.json, word-han.json. The XPS EMBED Microsoft
// fonts: they stay in %TEMP%/uo-fallback-lab (never in the repository).
import { writeFileSync, mkdirSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildDocx, sectPr, esc } from '../layout-oracle/docx-builder.mjs';
import { readXps } from '../bidi-lab/xps.mjs';
import { familyOf } from './extract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const outRoot = join(tmpdir(), 'uo-fallback-lab');
const fixDir = join(repo, 'core', 'tests', 'fixtures', 'fallback-oracle');
const THEME = join(repo, 'sheet', 'tools', 'excel-lab', 'fonts', '_embed', 'word', 'theme', 'theme1.xml');
const argv = process.argv.slice(2);
const which = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'all';
const doExport = !argv.includes('--no-export');
const PT = 1; // Word writes its XPS pages under a 4/3 RenderTransform: the Glyphs origins are in pt
const TOP_TW = 720;
const SIZE = 11;

const FONTS = ['Calibri', 'Times New Roman'];
const slug = (f) => f.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function office(inDir, outDir) {
  const r = spawnSync('node', [join(repo, 'tools', 'parallel', 'word-lock.mjs'), '--', 'powershell', '-NoProfile',
    '-ExecutionPolicy', 'Bypass', '-File', join(here, 'office-export.ps1'), '-App', 'word', '-InDir', inDir, '-OutDir', outDir],
  { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error('office-export failed');
}

const fontsXml = (font, slots) => {
  const f = esc(font);
  return slots === 'all' ? `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`
    : `<w:rFonts w:ascii="${f}" w:hAnsi="${f}"/>`;
};

function defaults(config, pPr) {
  return config === 'theme'
    ? '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorEastAsia" '
      + `w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/><w:sz w:val="${SIZE * 2}"/><w:szCs w:val="${SIZE * 2}"/>`
      + '<w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>'
      + `<w:pPrDefault><w:pPr>${pPr}</w:pPr></w:pPrDefault></w:docDefaults>`
    : `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="${SIZE * 2}"/><w:szCs w:val="${SIZE * 2}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>`
      + `<w:pPrDefault><w:pPr>${pPr}</w:pPr></w:pPrDefault></w:docDefaults>`;
}

function docx(config, body, pPr) {
  return buildDocx({
    body,
    defaults: defaults(config, pPr),
    sect: sectPr({ w: 11906, h: 16838, top: TOP_TW, bottom: 720, left: 1440, right: 1440 }),
    extraParts: config === 'theme' ? { 'word/theme/theme1.xml': readFileSync(THEME) } : {},
  });
}

// ------------------------------------------------------------------------------------------------- lines
// a test: the text T between `Abc ` and ` def` (in the paragraph's font), or a run of its own font / a w:sym
const LINE_TESTS = [
  { id: 'box', t: '☐' }, { id: 'box-x', t: '☒' }, { id: 'arrow-2b9a', t: '⮚' }, { id: 'kata-dot', t: '・' },
  { id: 'han', t: '漢' }, { id: 'han-sc', t: '测' }, { id: 'han-sc-zhcn', t: '测', lang: 'zh-CN' }, { id: 'hira', t: 'あ' },
  { id: 'hang', t: '한' }, { id: 'thai', t: 'ก' }, { id: 'arab', t: 'ع' }, { id: 'hebr', t: 'א' }, { id: 'deva', t: 'ह' },
  { id: 'star', t: '★' }, { id: 'check', t: '✓' }, { id: 'dbl-arrow', t: '⇒' }, { id: 'math-a', t: '𝐀' }, { id: 'emoji', t: '😀' },
  { id: 'wd-run', t: 'l', font: 'Wingdings' }, { id: 'wd-run-bold', t: 'l', font: 'Wingdings', bold: true },
  { id: 'wd-sym', sym: ['Wingdings', 'F06C'] }, { id: 'sym-run', t: '-', font: 'Symbol' }, { id: 'sym-run-a', t: 'a', font: 'Symbol' },
  { id: 'sym-sym', sym: ['Symbol', 'F02D'] },
  { id: 'x-segoe-symbol', t: '☐', font: 'Segoe UI Symbol' }, { id: 'x-ms-gothic', t: '・', font: 'MS Gothic' },
  { id: 'x-ms-mincho', t: '・', font: 'MS Mincho' }, { id: 'x-cambria-math', t: '⇒', font: 'Cambria Math' },
];
const SPACINGS = {
  single: '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>',
  m115: '<w:spacing w:after="0" w:line="276" w:lineRule="auto"/>',
  exact15: '<w:spacing w:after="0" w:line="300" w:lineRule="exact"/>',
  atLeast14: '<w:spacing w:after="0" w:line="280" w:lineRule="atLeast"/>',
};
const LINE_CONFIGS = ['unset', 'theme'];
const PER_DOC = 10;

const run = (rPr, text) => `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;

function testPara(n, test, font) {
  const base = `${fontsXml(font, 'ascii')}<w:sz w:val="${SIZE * 2}"/><w:szCs w:val="${SIZE * 2}"/>`;
  if (!test) return `<w:p>${run(base, `#${n} Abc def`)}</w:p>`;
  let mid;
  if (test.sym) mid = `<w:r><w:rPr>${base}</w:rPr><w:sym w:font="${test.sym[0]}" w:char="${test.sym[1]}"/></w:r>`;
  else {
    const f = test.font ? fontsXml(test.font, 'all') : fontsXml(font, 'ascii');
    const lang = test.lang ? `<w:lang w:eastAsia="${test.lang}"/>` : '';
    mid = run(`${f}${test.bold ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${SIZE * 2}"/><w:szCs w:val="${SIZE * 2}"/>${lang}`, test.t);
  }
  return `<w:p>${run(base, `#${n} Abc `)}${mid}${run(base, ' def')}</w:p>`;
}

/** The documents of one font/config/spacing: chunks of PER_DOC tests, each `plain, plain, (test, plain)*`. */
function lineDocs(font, config, spacing) {
  const out = [];
  for (let i = 0; i < LINE_TESTS.length; i += PER_DOC) {
    const chunk = LINE_TESTS.slice(i, i + PER_DOC);
    let n = 0;
    const paras = [testPara(n++, null, font), testPara(n++, null, font)];
    const map = [];
    for (const t of chunk) {
      map.push({ id: t.id, test: n });
      paras.push(testPara(n++, t, font), testPara(n++, null, font));
    }
    out.push({ name: `${config}--${slug(font)}--${spacing}--${i / PER_DOC}`, xml: docx(config, paras.join(''), SPACINGS[spacing]), map });
  }
  return out;
}

/** The element's text cut in clusters with their glyphs: [{ text, notdef }] (no Indices: one cluster per character). */
function clusters(e) {
  if (!e.glyphs.length) return [...e.text].map((text) => ({ text, notdef: false }));
  const out = [];
  let ci = 0;
  for (let gi = 0; gi < e.glyphs.length && ci < e.text.length;) {
    const g = e.glyphs[gi];
    const c = g.clusterChars ?? (e.text.codePointAt(ci) > 0xffff ? 2 : 1);
    const ng = g.clusterGlyphs ?? 1;
    out.push({ text: e.text.slice(ci, ci + c), notdef: e.glyphs.slice(gi, gi + ng).some((x) => x.gid === 0) });
    ci += c;
    gi += ng;
  }
  if (ci < e.text.length) out.push({ text: e.text.slice(ci), notdef: false });
  return out;
}

/** Baselines (pt) of the `#n` lines: Map<n, { page, y, faces: [{ family, text }] }>. */
function baselines(file) {
  const { pages, zip } = readXps(file);
  const out = new Map();
  for (const p of pages) {
    const ys = [];
    for (const el of p.elements) if (!ys.some((y) => Math.abs(y - el.y) < 0.6)) ys.push(el.y);
    for (const y of ys) {
      const els = p.elements.filter((e) => Math.abs(e.y - y) < 0.6).sort((a, b) => a.x - b.x);
      const m = /#(\d+) /.exec(els.map((e) => e.text).join(''));
      if (!m) continue;
      out.set(+m[1], { page: p.index, y: y * PT, faces: els.map((e) => ({ family: familyOf(zip, e.font), text: e.text,
        notdef: e.glyphs.some((g) => g.gid === 0), clusters: clusters(e) })) });
    }
  }
  return out;
}

const r2 = (x) => (x === null ? null : Math.round(x * 1000) / 1000);

if (which === 'lines' || which === 'all') {
  const docxDir = join(outRoot, 'lines', 'docx'), xpsDir = join(outRoot, 'lines', 'xps');
  const plan = [];
  for (const font of FONTS) for (const config of LINE_CONFIGS) for (const spacing of Object.keys(SPACINGS)) {
    for (const d of lineDocs(font, config, spacing)) plan.push({ font, config, spacing, ...d });
  }
  if (doExport) {
    rmSync(docxDir, { recursive: true, force: true });
    mkdirSync(docxDir, { recursive: true });
    for (const d of plan) writeFileSync(join(docxDir, `${d.name}.docx`), d.xml);
    office(docxDir, xpsDir);
  }
  const results = [];
  const top = TOP_TW / 20;
  for (const d of plan) {
    const file = join(xpsDir, `${d.name}.xps`);
    if (!existsSync(file)) { console.log(`missing ${file}`); continue; }
    const b = baselines(file);
    const p0 = b.get(0), p1 = b.get(1);
    const pitch = p1.y - p0.y;
    const plainAbove = p0.y - top;
    const plainBelow = pitch - plainAbove;
    let set = results.find((x) => x.font === d.font && x.config === d.config && x.spacing === d.spacing);
    if (!set) {
      set = { font: d.font, config: d.config, spacing: d.spacing, plain: { above: r2(plainAbove), below: r2(plainBelow), height: r2(pitch) }, tests: [] };
      results.push(set);
    }
    for (const { id, test } of d.map) {
      const prev = b.get(test - 1), t = b.get(test), next = b.get(test + 1);
      const spec = LINE_TESTS.find((x) => x.id === id);
      const want = spec.t ?? null;
      const faces = (t?.faces ?? []).filter((f) => !/^#?\d* ?Abc ?$/.test(f.text) && f.text.trim() !== 'def' && f.text.trim() !== '')
        .map((f) => ({ family: f.family, text: f.text, ...(f.notdef ? { notdef: true } : {}) }));
      const above = t && prev && t.page === prev.page ? t.y - prev.y - plainBelow : (t ? t.y - top : null);
      const below = t && next && t.page === next.page ? next.y - t.y - plainAbove : null;
      set.tests.push({ id, text: want, ...(spec.font ? { font: spec.font } : {}), ...(spec.sym ? { sym: spec.sym } : {}),
        ...(spec.bold ? { bold: true } : {}), ...(spec.lang ? { lang: spec.lang } : {}),
        above: r2(above), below: r2(below), height: above !== null && below !== null ? r2(above + below) : null, faces });
    }
  }
  let info = null;
  try { info = JSON.parse(readFileSync(join(xpsDir, 'word-info.json'), 'utf8').replace(/^﻿/, '')); } catch { /* none */ }
  const json = { app: 'word', measured: new Date().toLocaleDateString('sv'), office: info, sizePt: SIZE,
    note: 'above/below: the test line\'s height over and under its baseline (pt), from the baselines of the plain lines around it', results };
  writeFileSync(join(fixDir, 'word-lines.json'), `${JSON.stringify(json, null, 1)}\n`);
  console.log(`lines: ${results.length} sets -> ${join(fixDir, 'word-lines.json')}`);
}

// ------------------------------------------------------------------------------------------------- han
const HAN_TEXT = { simplified: '测简试这们说门东车', traditional: '們這說爲會國', extA: '㐀㑇', extB: '𠀀𠂇', japanese: '漢字' };
// configurations: the eastAsia slot (null: not named), the run's eastAsia language
const HAN_CONFIGS = [
  { id: 'none', ea: null, lang: null }, { id: 'zh-CN', ea: null, lang: 'zh-CN' }, { id: 'zh-TW', ea: null, lang: 'zh-TW' },
  { id: 'ja-JP', ea: null, lang: 'ja-JP' }, { id: 'ko-KR', ea: null, lang: 'ko-KR' },
  { id: 'simsun', ea: 'SimSun', lang: null }, { id: 'simsun-zh-CN', ea: 'SimSun', lang: 'zh-CN' },
  { id: 'yahei', ea: 'Microsoft YaHei', lang: null }, { id: 'yahei-zh-CN', ea: 'Microsoft YaHei', lang: 'zh-CN' },
  { id: 'mincho', ea: 'MS Mincho', lang: null }, { id: 'mincho-zh-CN', ea: 'MS Mincho', lang: 'zh-CN' },
  { id: 'gothic-zh-CN', ea: 'MS Gothic', lang: 'zh-CN' }, { id: 'same-zh-CN', ea: 'self', lang: 'zh-CN' },
];
const HAN_DOC_CONFIGS = ['unset', 'theme'];

if (which === 'han' || which === 'all') {
  const docxDir = join(outRoot, 'han', 'docx'), xpsDir = join(outRoot, 'han', 'xps');
  const text = Object.values(HAN_TEXT).join('');
  const plan = [];
  for (const font of FONTS) for (const config of HAN_DOC_CONFIGS) {
    const paras = HAN_CONFIGS.map((c, n) => {
      const f = esc(font);
      const ea = c.ea === 'self' ? f : c.ea ? esc(c.ea) : null;
      const rf = `<w:rFonts w:ascii="${f}" w:hAnsi="${f}"${ea ? ` w:eastAsia="${ea}"` : ''}/>`;
      const lang = c.lang ? `<w:lang w:eastAsia="${c.lang}"/>` : '';
      return `<w:p>${run(`${rf}<w:sz w:val="${SIZE * 2}"/>${lang}`, `#${n} ${text}`)}</w:p>`;
    }).join('');
    plan.push({ font, config, name: `${config}--${slug(font)}`, xml: docx(config, paras, SPACINGS.single) });
  }
  if (doExport) {
    rmSync(docxDir, { recursive: true, force: true });
    mkdirSync(docxDir, { recursive: true });
    for (const d of plan) writeFileSync(join(docxDir, `${d.name}.docx`), d.xml);
    office(docxDir, xpsDir);
  }
  const results = [];
  for (const d of plan) {
    const file = join(xpsDir, `${d.name}.xps`);
    if (!existsSync(file)) { console.log(`missing ${file}`); continue; }
    const b = baselines(file);
    const rows = HAN_CONFIGS.map((c, n) => {
      const faces = [];
      for (const f of b.get(n)?.faces ?? []) {
        for (const cl of f.clusters) {
          if (!text.includes(cl.text)) continue;
          const key = `${f.family}${cl.notdef ? ' (notdef)' : ''}`;
          const prev = faces.find((x) => x.face === key);
          if (prev) prev.chars += cl.text; else faces.push({ face: key, chars: cl.text });
        }
      }
      return { ...c, faces };
    });
    results.push({ font: d.font, config: d.config, rows });
  }
  const json = { app: 'word', measured: new Date().toLocaleDateString('sv'), text: HAN_TEXT, results };
  writeFileSync(join(fixDir, 'word-han.json'), `${JSON.stringify(json, null, 1)}\n`);
  console.log(`han: ${results.length} sets -> ${join(fixDir, 'word-han.json')}`);
}
