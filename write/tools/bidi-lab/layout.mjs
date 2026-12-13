// Bidi oracle, round 2 — Write layout (section C of the "every script" plan): paragraph direction (jc, indents, tabs,
// lists), justification, shaping (glyph ids, advances, mark offsets) and line breaks of complex scripts, caret positions.
// Each case is its own .docx, exported by Word to XPS (Office COM through the global lock, tools/parallel/word-lock.mjs);
// the caret cases also get Word's insertion-point positions per UTF-16 offset (COM `Range(i,i).Information`).
//
//   node write/tools/bidi-lab/layout.mjs [--only a,b] [--no-export]
//
// Committed (numbers and text only): core/tests/fixtures/bidi-oracle/layout/<case>.json — per XPS <Glyphs> element:
// page, x (OriginX in pt — Word writes its XPS page content in points; the RIGHT edge of an RTL element), y (baseline), bidi (0/1), text (logical), font (index of the
// embedded font part within the case), em (size, pt), glyphs [gid, advance (1/100 em), u, v (1/100 em), cluster
// chars, cluster glyphs]. The XPS and the generated .docx stay in .out/layout (git-ignored): the XPS embeds Microsoft fonts.
import { writeFileSync, mkdirSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildDocx, docDefaults, sectPr, esc } from '../layout-oracle/docx-builder.mjs';
import { readXps } from './xps.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const outDir = join(here, '.out', 'layout');
const fixDir = join(repo, 'core', 'tests', 'fixtures', 'bidi-oracle', 'layout');
const argv = process.argv.slice(2);
const onlyIdx = argv.indexOf('--only');
const only = onlyIdx >= 0 ? new Set(argv[onlyIdx + 1].split(',')) : null;
const doExport = !argv.includes('--no-export');

const TNR = 'Times New Roman';
const HEB = 'זהו משפט בעברית שממשיך עוד ועוד כדי למלא כמה שורות בדף, עם מילים רבות נוספות שמאריכות את הפסקה עד שהיא נשברת לשלוש שורות לפחות בעמוד.';
const ARA = 'هذه جملة طويلة باللغة العربية تستمر وتستمر لكي تملأ عدة أسطر في الصفحة، مع كلمات كثيرة إضافية تطيل الفقرة حتى تنكسر إلى ثلاثة أسطر على الأقل في الصفحة.';

// run: { t, rtl?, font?, size?, color?, b? }; '\t' = w:tab, '\n' = w:br
const R = (t, o = {}) => ({ t, rtl: true, ...o });
function runXml(it) {
  const f = it.font ?? TNR;
  const size = it.size ?? 14;
  const rPr = `<w:rFonts w:ascii="${esc(f)}" w:hAnsi="${esc(f)}" w:cs="${esc(f)}"/>${it.b ? '<w:b/><w:bCs/>' : ''}`
    + `${it.color ? `<w:color w:val="${it.color}"/>` : ''}<w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/>`
    + `${it.rtl ? '<w:rtl/>' : ''}${it.lang ? `<w:lang w:val="${it.lang}" w:bidi="${it.lang}"/>` : ''}`;
  const parts = it.t.split(/(\t|\n)/).map((s) => s === '\t' ? '<w:tab/>' : s === '\n' ? '<w:br/>'
    : s ? `<w:t xml:space="preserve">${esc(s)}</w:t>` : '');
  return `<w:r><w:rPr>${rPr}</w:rPr>${parts.join('')}</w:r>`;
}

// paragraph: { rtl, ppr (extra pPr xml), runs }
const para = ({ rtl = true, ppr = '', runs }) => `<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}${ppr}</w:pPr>${runs.map(runXml).join('')}</w:p>`;

const NUMBERING = `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/>
<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="${TNR}" w:hAnsi="${TNR}" w:cs="${TNR}"/></w:rPr></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/><w:lvlJc w:val="left"/>
<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="${TNR}" w:hAnsi="${TNR}" w:cs="${TNR}"/></w:rPr></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>`;

const short = [R('שלום עולם')];
const jc = (v) => `<w:jc w:val="${v}"/>`;
export const cases = [
  // ---- paragraph alignment in an RTL paragraph (one short line)
  ...['', 'left', 'right', 'center', 'start', 'end', 'both', 'distribute'].map((v) => ({
    name: `jc-${v || 'none'}-rtl`, paras: [{ ppr: v ? jc(v) : '', runs: short }] })),
  { name: 'jc-left-ltr-heb', paras: [{ rtl: false, ppr: jc('right'), runs: short }] },
  // ---- justification (3+ lines)
  { name: 'jc-both-heb-rtl', paras: [{ ppr: jc('both'), runs: [R(HEB)] }] },
  { name: 'jc-both-ara-rtl', paras: [{ ppr: jc('both'), runs: [R(ARA)] }] },
  { name: 'jc-low-kashida-ara-rtl', paras: [{ ppr: jc('lowKashida'), runs: [R(ARA)] }] },
  { name: 'jc-none-ara-rtl', paras: [{ runs: [R(ARA)] }] },
  // ---- indents (3+ lines, so the first and the following lines show)
  { name: 'ind-left-rtl', paras: [{ ppr: '<w:ind w:left="1440"/>', runs: [R(HEB)] }] },
  { name: 'ind-right-rtl', paras: [{ ppr: '<w:ind w:right="2880"/>', runs: [R(HEB)] }] },
  { name: 'ind-first-rtl', paras: [{ ppr: '<w:ind w:firstLine="720"/>', runs: [R(HEB)] }] },
  { name: 'ind-hang-rtl', paras: [{ ppr: '<w:ind w:left="1440" w:hanging="720"/>', runs: [R(HEB)] }] },
  { name: 'ind-start-rtl', paras: [{ ppr: '<w:ind w:start="1440" w:end="720"/>', runs: [R(HEB)] }] },
  // ---- tabs
  { name: 'tab-default-rtl', paras: [{ runs: [R('א\tבב\tגגג\tסוף')] }] },
  { name: 'tab-left-rtl', paras: [{ ppr: '<w:tabs><w:tab w:val="left" w:pos="2880"/></w:tabs>', runs: [R('אבג\tדהו')] }] },
  { name: 'tab-right-rtl', paras: [{ ppr: '<w:tabs><w:tab w:val="right" w:pos="5760"/></w:tabs>', runs: [R('אבג\tדהו')] }] },
  { name: 'tab-center-rtl', paras: [{ ppr: '<w:tabs><w:tab w:val="center" w:pos="4320"/></w:tabs>', runs: [R('אבג\tדהו זחט')] }] },
  { name: 'tab-decimal-rtl', paras: [{ ppr: '<w:tabs><w:tab w:val="decimal" w:pos="4320"/></w:tabs>', runs: [R('אבג\t'), R('123.45')] }] },
  { name: 'tab-latin-rtl', paras: [{ ppr: '<w:tabs><w:tab w:val="left" w:pos="2880"/></w:tabs>', runs: [{ t: 'abc\tdef' }] }] },
  // ---- lists
  { name: 'list-num-rtl', numbering: true, paras: [
    { ppr: '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>', runs: [R('פריט ראשון')] },
    { ppr: '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>', runs: [R('פריט שני')] }] },
  { name: 'list-bullet-rtl', numbering: true, paras: [
    { ppr: '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>', runs: [R('פריט ראשון')] }] },
  { name: 'list-num-wrap-rtl', numbering: true, paras: [
    { ppr: '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>', runs: [R(HEB)] }] },
  // ---- mixed text: visual order and x on one line and across lines
  { name: 'mixed-rtl', paras: [{ runs: [R('שלום '), { t: 'abc def' }, R(' עולם 123 סוף')] }] },
  { name: 'mixed-ltr', paras: [{ rtl: false, runs: [{ t: 'abc ' }, R('שלום עולם'), { t: ' def' }] }] },
  { name: 'mixed-brackets-rtl', paras: [{ runs: [R('שלום (עולם) [א] סוף.')] }] },
  { name: 'mixed-wrap-rtl', paras: [{ ppr: jc('both'), runs: [R('פתיחה בעברית '), { t: 'and a long English phrase that keeps going across the end of the line and on' }, R(' ושוב עברית עד הסוף של הפסקה הזאת, עם עוד מילים.')] }] },
  // ---- shaping (glyph ids, advances, mark offsets)
  { name: 'shape-ara-arial', paras: [{ runs: [R('بسم الله الرحمن الرحيم لا إله سلام عليكم', { font: 'Arial' })] }] },
  { name: 'shape-ara-tnr', paras: [{ runs: [R('بسم الله الرحمن الرحيم لا إله سلام عليكم')] }] },
  { name: 'shape-ara-tashkeel-arial', paras: [{ runs: [R('مُحَمَّدٌ رَسُولُ اللَّهِ', { font: 'Arial' })] }] },
  { name: 'shape-ara-split-run', paras: [{ runs: [R('سل', { font: 'Arial' }), R('ا', { font: 'Arial', color: 'FF0000' }), R('م', { font: 'Arial' })] }] },
  { name: 'shape-ara-big', paras: [{ runs: [R('بسم لا مُحَمَّد', { font: 'Arial', size: 200 })] }] },
  { name: 'shape-fa-zwnj', paras: [{ runs: [R('می‌خواهم کتاب', { font: 'Arial', lang: 'fa-IR' })] }] },
  { name: 'shape-heb-points', paras: [{ runs: [R('בְּרֵאשִׁית בָּרָא אֱלֹהִים')] }] },
  { name: 'shape-deva', paras: [{ rtl: false, runs: [{ t: 'क्षत्रिय हिन्दी किताब कर्म', font: 'Nirmala UI', lang: 'hi-IN' }] }] },
  { name: 'shape-thai', paras: [{ rtl: false, runs: [{ t: 'สวัสดีครับ ภาษาไทย น้ำ', font: 'Leelawadee UI', lang: 'th-TH' }] }] },
  { name: 'wrap-thai', paras: [{ rtl: false, runs: [{ t: 'ภาษาไทยเป็นภาษาที่ไม่มีการเว้นวรรคระหว่างคำซึ่งทำให้การตัดบรรทัดต้องใช้พจนานุกรมเพื่อหาขอบเขตของคำในประโยคที่ยาวมากและต่อเนื่องไปเรื่อยๆจนกว่าจะขึ้นบรรทัดใหม่หลายครั้งในย่อหน้านี้', font: 'Leelawadee UI', lang: 'th-TH' }] }] },
  { name: 'wrap-deva', paras: [{ rtl: false, runs: [{ t: 'यह एक लंबा हिन्दी वाक्य है जो कई पंक्तियों में फैला हुआ है ताकि हम देख सकें कि शब्दों के बीच पंक्ति कहाँ टूटती है और संयुक्ताक्षर क्षत्रिय तथा कर्म कैसे दिखते हैं।', font: 'Nirmala UI', lang: 'hi-IN' }] }] },
  // ---- caret positions (COM, per UTF-16 offset)
  { name: 'caret-mixed-rtl', caret: true, paras: [{ runs: [R('שלום '), { t: 'abc' }, R(' 123 עולם')] }] },
  { name: 'caret-mixed-ltr', caret: true, paras: [{ rtl: false, runs: [{ t: 'ab ' }, R('שלום עולם'), { t: ' cd' }] }] },
  { name: 'caret-ara-rtl', caret: true, paras: [{ runs: [R('سلام لا عليكم', { font: 'Arial' })] }] },
];

function caseDocx(c) {
  const body = c.paras.map(para).join('');
  return buildDocx({
    body,
    defaults: docDefaults({ font: TNR, size: 14, lang: 'en-US' }),
    sect: sectPr({ w: 11906, h: 16838, top: 1440, bottom: 1440, left: 1440, right: 1440 }),
    numbering: c.numbering ? NUMBERING : undefined,
  });
}

function office(args) {
  const r = spawnSync('node', [join(repo, 'tools', 'parallel', 'word-lock.mjs'), '--', 'powershell', '-NoProfile',
    '-ExecutionPolicy', 'Bypass', '-File', join(here, 'office-export.ps1'), ...args], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error(`office-export ${args.join(' ')} failed`);
}

const selected = cases.filter((c) => !only || only.has(c.name));
const docxDir = join(outDir, 'docx'), xpsDir = join(outDir, 'xps');
if (doExport) {
  rmSync(docxDir, { recursive: true, force: true });
  mkdirSync(docxDir, { recursive: true });
  for (const c of selected) writeFileSync(join(docxDir, `${c.name}.docx`), caseDocx(c));
  office(['-App', 'word', '-InDir', docxDir, '-OutDir', xpsDir]);
  const carets = selected.filter((c) => c.caret).map((c) => join(docxDir, `${c.name}.docx`));
  if (carets.length) {
    writeFileSync(join(outDir, 'carets.json'), JSON.stringify(carets));
    office(['-App', 'word-caret', '-Cases', join(outDir, 'carets.json'), '-OutDir', xpsDir]);
  }
}
mkdirSync(fixDir, { recursive: true });
const r2 = (v) => Math.round(v * 100) / 100;
for (const c of selected) {
  const file = join(xpsDir, `${c.name}.xps`);
  if (!existsSync(file)) { console.log(`missing ${c.name}.xps`); continue; }
  const { pages } = readXps(file);
  const fonts = [];
  const elements = [];
  for (const p of pages) {
    for (const e of p.elements) {
      if (!e.text) continue;
      let fi = fonts.indexOf(e.font);
      if (fi < 0) { fonts.push(e.font); fi = fonts.length - 1; }
      elements.push({ page: p.index, x: r2(e.x), y: r2(e.y), bidi: e.bidi, em: r2(e.em), font: fi, text: e.text,
        glyphs: e.glyphs.map((g) => [g.gid, g.adv, g.u, g.v, g.clusterChars ?? null, g.clusterGlyphs ?? null]) });
    }
  }
  const json = { case: c.name, paras: c.paras.map((p) => ({ rtl: p.rtl ?? true, ppr: p.ppr ?? '',
    runs: p.runs.map((r) => ({ t: r.t, rtl: !!r.rtl, font: r.font ?? TNR, size: r.size ?? 14, color: r.color ?? null, lang: r.lang ?? null })) })),
  numbering: !!c.numbering, elements };
  const caretFile = join(xpsDir, `${c.name}.caret.json`);
  if (c.caret && existsSync(caretFile)) json.caret = JSON.parse(readFileSync(caretFile, 'utf8').replace(/^﻿/, ''));
  writeFileSync(join(fixDir, `${c.name}.json`), `${JSON.stringify(json, null, 1)}\n`);
}
console.log(`layout: ${selected.length} case(s)`);
