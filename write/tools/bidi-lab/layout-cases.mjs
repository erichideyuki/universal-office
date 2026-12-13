// Front D layout cases (right-to-left paragraphs in PowerPoint, reading order and right-to-left sheets in Excel): what
// the bidi round 1 did not measure — alignment, indents, bullets, columns, run direction, wrapping, justification and
// tabs in RTL paragraphs (PowerPoint); alignment, indents, overflow side, wrapping and the mirrored grid (Excel).
// Fonts: Liberation Serif (OFL, installed on the lab machine and in the repository, metric-compatible with Times New Roman)
// for Latin and Hebrew, so the engine replays the same advances; Times New Roman for the Arabic shaping check (local only).
//
// PowerPoint: one slide per group, one text box per case, boxes stacked at a 70 pt pitch. Units: pt (EMU = pt × 12700).
// Excel: one sheet per group, one case per row.

export const HEB = 'שלום עולם';
export const HEB_LONG = 'שלום עולם זה טקסט ארוך בעברית שעובר לשורה הבאה בתוך התיבה הצרה מאוד';
export const ARA = 'مرحبا بالعالم';
export const FONT = 'Liberation Serif';

// a text box: x, y, w, h in pt; body = bodyPr attributes (EMU); paras = [{ ppr: {attrs}, pprInner: xml, runs: [{ t, b, rtl, font, sz }] }]
const box = (id, y, paras, o = {}) => ({ id, x: o.x ?? 60, y, w: o.w ?? 600, h: o.h ?? 60,
  body: { lIns: 91440, rIns: 182880, tIns: 0, bIns: 0, ...(o.body ?? {}) }, paras });
const p = (runs, ppr = {}, pprInner = '') => ({ ppr, pprInner, runs: (Array.isArray(runs) ? runs : [runs]).map((r) => (typeof r === 'string' ? { t: r } : r)) });
const BU = '<a:buFont typeface="Arial"/><a:buChar char="•"/>';
const NUM = (s) => `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="${s}"/>`;
const pitch = (i) => 30 + i * 70;

export const pptSlides = [
  { name: 'align', boxes: [
    box('rtl-algn-none', pitch(0), [p(HEB, { rtl: 1 })]),
    box('rtl-algn-l', pitch(1), [p(HEB, { rtl: 1, algn: 'l' })]),
    box('rtl-algn-ctr', pitch(2), [p(HEB, { rtl: 1, algn: 'ctr' })]),
    box('rtl-algn-r', pitch(3), [p(HEB, { rtl: 1, algn: 'r' })]),
    box('ltr-algn-r', pitch(4), [p(HEB, { algn: 'r' })]),
    box('ltr-algn-l', pitch(5), [p(HEB, { algn: 'l' })]),
    box('rtl-latin-algn-none', pitch(6), [p('Hello world.', { rtl: 1 })]),
  ] },
  { name: 'indent', boxes: [
    box('rtl-r-marL', pitch(0), [p(HEB, { rtl: 1, algn: 'r', marL: 914400 })]),
    box('rtl-r-marR', pitch(1), [p(HEB, { rtl: 1, algn: 'r', marR: 914400 })]),
    box('rtl-l-marL', pitch(2), [p(HEB, { rtl: 1, algn: 'l', marL: 914400 })]),
    box('ltr-l-marL', pitch(3), [p(HEB, { algn: 'l', marL: 914400 })]),
    box('rtl-r-hang', pitch(4), [p(HEB_LONG, { rtl: 1, algn: 'r', marL: 914400, indent: -457200 })], { w: 360, h: 66 }),
    box('rtl-r-first', pitch(5), [p(HEB_LONG, { rtl: 1, algn: 'r', indent: 457200 })], { w: 360, h: 66 }),
    box('rtl-l-first', pitch(6), [p(HEB_LONG, { rtl: 1, algn: 'l', indent: 457200 })], { w: 360, h: 66 }),
  ] },
  { name: 'bullets', boxes: [
    box('rtl-bu-char', pitch(0), [p(HEB, { rtl: 1, algn: 'r', marL: 342900, indent: -342900 }, BU)]),
    box('ltr-bu-char', pitch(1), [p(HEB, { algn: 'l', marL: 342900, indent: -342900 }, BU)]),
    box('rtl-bu-num', pitch(2), [p(HEB, { rtl: 1, algn: 'r', marL: 457200, indent: -457200 }, NUM('arabicPeriod'))]),
    box('rtl-bu-paren', pitch(3), [p(HEB, { rtl: 1, algn: 'r', marL: 457200, indent: -457200 }, NUM('arabicParenR'))]),
    box('rtl-bu-alpha', pitch(4), [p(HEB, { rtl: 1, algn: 'r', marL: 457200, indent: -457200 }, NUM('alphaLcPeriod'))]),
    box('rtl-bu-char-l', pitch(5), [p(HEB, { rtl: 1, algn: 'l', marL: 342900, indent: -342900 }, BU)]),
    box('rtl-bu-wrap', pitch(6), [p(HEB_LONG, { rtl: 1, algn: 'r', marL: 342900, indent: -342900 }, BU)], { w: 360, h: 66 }),
  ] },
  { name: 'columns', boxes: [
    box('rtlcol-1-rtl', pitch(0), [p(HEB_LONG + ' ' + HEB_LONG, { rtl: 1, algn: 'r' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200, rtlCol: 1 } }),
    box('rtlcol-0-rtl', pitch(1) + 20, [p(HEB_LONG + ' ' + HEB_LONG, { rtl: 1, algn: 'r' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200, rtlCol: 0 } }),
    box('rtlcol-1-ltr', pitch(2) + 40, [p('Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam', { algn: 'l' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200, rtlCol: 1 } }),
  ] },
  { name: 'rundir', boxes: [
    box('ltr-run-rtl-brackets', pitch(0), [p(['abc', { t: ' (x) ', rtl: 1 }, 'def'], { algn: 'l' })]),
    box('ltr-run-rtl-all', pitch(1), [p([{ t: 'abc (x) def.', rtl: 1 }], { algn: 'l' })]),
    box('rtl-run-ltr-brackets', pitch(2), [p(['שלום', { t: ' (x) ', rtl: 0 }, 'עולם'], { rtl: 1, algn: 'r' })]),
    box('rtl-run-plain-brackets', pitch(3), [p(['שלום', ' (x) ', 'עולם'], { rtl: 1, algn: 'r' })]),
    box('ltr-run-rtl-heb', pitch(4), [p(['abc ', { t: 'שלום !', rtl: 1 }, ' def'], { algn: 'l' })]),
    box('ltr-run-plain-heb', pitch(5), [p(['abc ', 'שלום !', ' def'], { algn: 'l' })]),
    box('rtl-run-ltr-latin', pitch(6), [p(['שלום ', { t: 'xyz!', rtl: 0 }, ' עולם'], { rtl: 1, algn: 'r' })]),
  ] },
  { name: 'mixed', boxes: [
    box('rtl-mixed-runs', pitch(0), [p(['שלום ', { t: 'abc 123', b: 1 }, ' עולם.'], { rtl: 1, algn: 'r' })]),
    box('rtl-mixed-one', pitch(1), [p(['שלום abc 123 עולם.'], { rtl: 1, algn: 'r' })]),
    box('rtl-wrap-r', pitch(2), [p(HEB_LONG, { rtl: 1, algn: 'r' })], { w: 300, h: 66 }),
    box('rtl-wrap-just', pitch(3), [p(HEB_LONG, { rtl: 1, algn: 'just' })], { w: 300, h: 66 }),
    box('rtl-dist', pitch(4), [p('שלום', { rtl: 1, algn: 'dist' })]),
    box('rtl-tab', pitch(5), [p(['אב\tגד'], { rtl: 1, algn: 'r', defTabSz: 914400 })]),
    box('rtl-wrap-mixed', pitch(6), [p('שלום abc def ghi 1,234.56 עולם זה טקסט (בעברית) ארוך מאוד ועוד', { rtl: 1, algn: 'r' })], { w: 300, h: 66 }),
  ] },
  // round 2: what decides a run's direction (its lang, its content), and the rules inside one run
  { name: 'runlang', boxes: [
    box('ltr-lat-in-he-run', pitch(0), [p(['abc ', { t: 'def !', lang: 'he-IL' }, ' ghi'], { algn: 'l' })]),
    box('ltr-heb-in-en-run', pitch(1), [p(['abc ', { t: 'שלום !', lang: 'en-US' }, ' def'], { algn: 'l' })]),
    box('ltr-heb-nolang-run', pitch(2), [p([{ t: 'abc ', lang: null }, { t: 'שלום !', lang: null }, { t: ' def', lang: null }], { algn: 'l' })]),
    box('rtl-lat-he-run', pitch(3), [p([{ t: 'Hello world.', lang: 'he-IL' }], { rtl: 1, algn: 'r' })]),
    box('rtl-lat-ar-run', pitch(4), [p([{ t: 'Hello world.', lang: 'ar-SA' }], { rtl: 1, algn: 'r' })]),
    box('rtl-lat-nolang', pitch(5), [p([{ t: 'Hello world.', lang: null }], { rtl: 1, algn: 'r' })]),
    box('rtl-heb-en-runs', pitch(6), [p([{ t: 'שלום ', lang: 'en-US' }, { t: 'abc', lang: 'en-US' }, { t: '!', lang: 'he-IL' }, { t: ' עולם', lang: 'en-US' }], { rtl: 1, algn: 'r' })]),
  ] },
  { name: 'onerun', boxes: [
    box('rtl-one-bang', pitch(0), [p([{ t: 'שלום abc! עולם', lang: 'he-IL' }], { rtl: 1, algn: 'r' })]),
    box('rtl-one-brackets', pitch(1), [p([{ t: 'שלום (abc) עולם', lang: 'he-IL' }], { rtl: 1, algn: 'r' })]),
    box('rtl-one-next-strong', pitch(2), [p([{ t: 'א (b) c ד', lang: 'he-IL' }], { rtl: 1, algn: 'r' })]),
    box('ltr-one-next-strong', pitch(3), [p([{ t: 'x (א) ב y', lang: 'en-US' }], { algn: 'l' })]),
    box('rtl-one-digits-latin', pitch(4), [p([{ t: 'שלום abc 123 def עולם', lang: 'he-IL' }], { rtl: 1, algn: 'r' })]),
    box('rtl-one-digits-latin-en', pitch(5), [p([{ t: 'שלום abc 123 def עולם', lang: 'en-US' }], { rtl: 1, algn: 'r' })]),
    box('rtl-one-percent', pitch(6), [p([{ t: 'שלום abc 5% 1+2 עולם', lang: 'he-IL' }], { rtl: 1, algn: 'r' })]),
  ] },
  { name: 'columns2', boxes: [
    box('rtlcol-none-rtl', pitch(0), [p(HEB_LONG + ' ' + HEB_LONG, { rtl: 1, algn: 'r' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200 } }),
    box('rtlcol-0-ltr-first', pitch(2), [p('Lorem ipsum dolor sit amet consectetur adipiscing elit', { algn: 'l' }), p(HEB_LONG, { rtl: 1, algn: 'r' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200, rtlCol: 0 } }),
    box('rtlcol-none-ltr', pitch(4), [p('Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam', { algn: 'l' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200 } }),
    box('rtlcol-0-rtl-second', pitch(6), [p(HEB, { algn: 'l' }), p(HEB_LONG + ' ' + HEB_LONG, { rtl: 1, algn: 'r' })],
      { w: 600, h: 58, body: { numCol: 2, spcCol: 457200, rtlCol: 0 } }),
  ] },
  { name: 'arabic', boxes: [
    box('ara-tnr', pitch(0), [p([{ t: ARA, font: 'Times New Roman' }], { rtl: 1, algn: 'r' })]),
    box('ara-tnr-bold-mid', pitch(1), [p([{ t: 'مرح', font: 'Times New Roman' }, { t: 'با', font: 'Times New Roman', b: 1 }], { rtl: 1, algn: 'r' })]),
    box('ara-tnr-lamalef', pitch(2), [p([{ t: 'السلام لا', font: 'Times New Roman' }], { rtl: 1, algn: 'r' })]),
    box('ara-tnr-spc', pitch(3), [p([{ t: ARA, font: 'Times New Roman', spc: 500 }], { rtl: 1, algn: 'r' })]),
  ] },
];

// ------------------------------------------------------------------------------------------------ Excel
// A case: { id, v: text | number, h: horizontal, ro: readingOrder (0 context, 1 LTR, 2 RTL), indent, wrap }
// Columns: A 12, B 12, C 30 (the case cell), D 12, E 12 (in characters of the default font).
const X = (id, v, o = {}) => ({ id, v, h: o.h, ro: o.ro ?? 0, indent: o.indent, wrap: o.wrap });
const xlRows = [
  X('heb-ctx', HEB), X('heb-rtl', HEB, { ro: 2 }), X('heb-ltr', HEB, { ro: 1 }),
  X('lat-rtl', 'Hello world', { ro: 2 }), X('lat-ctx', 'Hello world'), X('num-rtl', 12345, { ro: 2 }), X('num-ctx', 12345),
  X('heb-rtl-left', HEB, { h: 'left', ro: 2 }), X('heb-ltr-right', HEB, { h: 'right', ro: 1 }),
  X('heb-rtl-left-ind', HEB, { h: 'left', ro: 2, indent: 2 }), X('heb-rtl-right-ind', HEB, { h: 'right', ro: 2, indent: 2 }),
  X('heb-ctx-gen-ind', HEB, { h: 'left', ro: 0, indent: 2 }),
  X('long-heb-rtl', HEB_LONG, { ro: 2 }), X('long-heb-ctx', HEB_LONG), X('long-heb-ltr', HEB_LONG, { ro: 1 }),
  X('long-lat-rtl', 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do', { ro: 2 }),
  X('long-lat-ctx', 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do'),
  X('mixed-rtl', 'שלום abc 123 (x).', { ro: 2 }), X('mixed-ctx', 'שלום abc 123 (x).'), X('mixed-ltr', 'שלום abc 123 (x).', { ro: 1 }),
  X('lat-bang-rtl', 'abc!', { ro: 2 }), X('lat-paren-ctx', 'abc (x) def.'), X('num-first-ctx', '123 abc'),
  X('wrap-heb-rtl', HEB_LONG, { ro: 2, wrap: true }), X('wrap-heb-ctx', HEB_LONG, { wrap: true }),
  X('heb-rtl-center', HEB, { h: 'center', ro: 2 }), X('heb-rtl-right', HEB, { h: 'right', ro: 2 }),
  X('ref-left', 'X', { h: 'left', ro: 1 }), X('ref-right', 'X', { h: 'right', ro: 1 }),
  X('num-rtl-left', 12345, { h: 'left', ro: 2 }), X('neg-num-rtl', -5.5, { ro: 2 }),
  // round 2: what the general alignment follows (first strong, or any RTL character), and the order of mixed text
  X('lat-then-heb-ctx', 'abc שלום'), X('lat-then-heb-rtl', 'abc שלום', { ro: 2 }), X('heb-then-lat-ltr', 'שלום abc', { ro: 1 }),
  X('digits-then-heb-ctx', '123 שלום'), X('punct-then-heb-ctx', '(שלום)'), X('lat-bang-ctx', 'abc!'),
  X('mixed-ltr-ro', 'abc שלום!', { ro: 1 }), X('mixed-rtl-ro', 'abc שלום!', { ro: 2 }), X('mixed-ctx-ro', 'abc שלום!'),
];
export const xlSheets = [
  { name: 'ltr', rtl: false, rows: xlRows },
  { name: 'rtl', rtl: true, rows: xlRows },
];
export const XL_COLS = [12, 12, 30, 12, 12];
export const XL_FONT_SZ = 14;
