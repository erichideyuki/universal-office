// Cases of the bidi oracle (round 1). One paragraph per case, measured in Word (every case), PowerPoint and Excel (the
// cases with `apps`), each in a document of its own. Hypotheses: core/docs/modules/uo-text-bidi.md ("Where Word may
// override UAX #9"). Item shapes:
//   'text'                         a plain run (no w:rtl)
//   { t, rtl, cs }                 a run with w:rtl / w:cs
//   { dir: 'rtl'|'ltr', items }    w:dir (embedding span)        { bdo: 'rtl'|'ltr', items }  w:bdo (override span)
//   { field: 'PAGE', result: '1' } a simple field (H7): its result is the text the case compares
// In run text '\t' is a w:tab and '\n' a w:br (U+2028 LINE SEPARATOR in the case text, class WS).
// Controls are written as \u escapes so the file stays readable.

const LRE = '\u202A', RLE = '\u202B', PDF = '\u202C', LRO = '\u202D', RLO = '\u202E';
const LRM = '\u200E', RLM = '\u200F', ALM = '\u061C', LRI = '\u2066', RLI = '\u2067', FSI = '\u2068', PDI = '\u2069';
const ZWJ = '\u200D', ZWNJ = '\u200C', SHY = '\u00AD';

const R = (t) => ({ t, rtl: true });
const NUMBERS = [['comma-dot', '1,234.56'], ['time', '10:30'], ['date', '12/05/2026'], ['percent', '5%'],
  ['dollar', '$5'], ['phone', '+972-3-555-1234'], ['minus', '-5']];
const PPXL = ['ppt', 'xl'];

export const cases = [
  // ---- pure and mixed scripts (H1)
  { name: 'heb-rtl', base: 'rtl', hyp: 'H1', apps: PPXL, xlContext: true, items: ['שלום עולם, זה טקסט בעברית.'] },
  { name: 'ara-rtl', base: 'rtl', hyp: 'H1', apps: PPXL, items: ['مرحبا بالعالم، هذا نص عربي.'] },
  { name: 'heb-in-ltr', base: 'ltr', hyp: 'H1', apps: PPXL, xlContext: true, items: ['The word שלום עולם is Hebrew.'] },
  { name: 'ara-in-ltr', base: 'ltr', hyp: 'H1', items: ['The words مرحبا بالعالم are Arabic.'] },
  { name: 'en-in-heb-rtl', base: 'rtl', hyp: 'H1', apps: PPXL, xlContext: true, items: ['זה English phrase בתוך משפט.'] },
  { name: 'en-in-ara-rtl', base: 'rtl', hyp: 'H1', items: ['هذا English phrase في جملة.'] },
  { name: 'heb-only-ltr', base: 'ltr', hyp: 'H1', items: ['שלום עולם.'] },
  { name: 'en-only-rtl', base: 'rtl', hyp: 'H1', apps: PPXL, xlContext: true, items: ['Hello world.'] },
  { name: 'en-end-rtl', base: 'rtl', hyp: 'H1', items: ['שלום world!'] },
  { name: 'heb-end-ltr', base: 'ltr', hyp: 'H1', items: ['Hello שלום!'] },

  // ---- numbers (H6)
  ...NUMBERS.map(([k, n], i) => ({ name: `num-heb-rtl-${k}`, base: 'rtl', hyp: 'H6',
    apps: [0, 2, 3, 5, 6].includes(i) ? PPXL : undefined, items: [`המחיר ${n} היום`] })),
  ...NUMBERS.map(([k, n], i) => ({ name: `num-ara-rtl-${k}`, base: 'rtl', hyp: 'H6',
    apps: i === 0 ? PPXL : undefined, items: [`السعر ${n} اليوم`] })),
  { name: 'num-heb-ltr-mixed', base: 'ltr', hyp: 'H6', items: ['שלום 1,234.56 ו 10:30 עולם'] },
  { name: 'num-heb-ltr-date-end', base: 'ltr', hyp: 'H6', items: ['שלום 12/05/2026'] },
  { name: 'num-heb-ltr-phone', base: 'ltr', hyp: 'H6', items: ['שלום +972-3-555-1234 abc'] },
  { name: 'digits-arabic-indic-sep', base: 'rtl', hyp: 'H6', apps: PPXL, items: ['السعر ١٬٢٣٤٫٥٦ ريال'] },
  { name: 'digits-arabic-indic-cs', base: 'rtl', hyp: 'H6', items: ['السعر ١,٢٣٤.٥٦ ريال'] },
  { name: 'digits-persian', base: 'rtl', hyp: 'H6', apps: PPXL, items: ['قیمت ۱,۲۳۴.۵۶ ریال'] },
  { name: 'digits-arabic-indic-ltr', base: 'ltr', hyp: 'H6', items: ['abc ١٢٣ def'] },
  { name: 'digits-persian-ltr', base: 'ltr', hyp: 'H6', items: ['abc ۱۲۳ def'] },
  { name: 'en-after-al-ltr', base: 'ltr', hyp: 'H6', items: ['abc ب 123, 45 def'] },

  // ---- brackets (H3, H9)
  { name: 'br-latin-in-heb-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: ['שלום (abc) עולם'] },
  { name: 'br-heb-in-latin-rtl', base: 'rtl', hyp: 'H3', items: ['abc (שלום) def'] },
  { name: 'br-heb-in-latin-ltr', base: 'ltr', hyp: 'H3', items: ['abc (שלום) def'] },
  { name: 'br-latin-in-heb-ltr', base: 'ltr', hyp: 'H3', items: ['שלום (abc) עולם'] },
  { name: 'br-crossed-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: ['x [א(ב]ג) y'] },
  { name: 'br-crossed-ltr', base: 'ltr', hyp: 'H3', items: ['x [א(ב]ג) y'] },
  { name: 'br-unmatched-open-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: ['שלום (abc עולם'] },
  { name: 'br-unmatched-close-rtl', base: 'rtl', hyp: 'H3', items: ['שלום abc) עולם'] },
  { name: 'br-guillemets-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: ['שלום «abc» עולם ‹x› סוף'] },
  { name: 'br-angle-curly-rtl', base: 'rtl', hyp: 'H3', items: ['א <b> ג {c} ד [e] ה'] },
  { name: 'br-nested-rtl', base: 'rtl', hyp: 'H3', items: ['שלום (a [ב] c) עולם'] },
  // after br-crossed: does Word's pair take the direction of the strong AFTER the closing bracket? (UAX #9 N0: before)
  { name: 'br-next-strong-ltr', base: 'ltr', hyp: 'H3', apps: PPXL, items: ['x (א) ב y'] },
  { name: 'br-next-strong-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: [R('א (b) c ד')] },
  // the text of the feasibility probe, where Word and Excel drew '(' at level 0 and PowerPoint at level 1
  { name: 'br-probe-heb-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: [R('המחיר הוא 1,234.56 ש"ח (abc) English 5% סוף.')] },
  { name: 'br-next-strong-digits-rtl', base: 'rtl', hyp: 'H3', apps: PPXL, items: [R('א (b) 12 ד')] },
  { name: 'br-latin-only-rtl', base: 'rtl', hyp: 'H3', items: ['abc (def) שלום'] },

  // ---- neutrals at boundaries, with and without w:rtl on the neutral run (H2)
  { name: 'nb-dash-ltr', base: 'ltr', hyp: 'H2', items: ['שלום', ' - ', 'abc'] },
  { name: 'nb-dash-ltr-rtlrun', base: 'ltr', hyp: 'H2', items: [R('שלום'), R(' - '), 'abc'] },
  { name: 'nb-comma-rtl', base: 'rtl', hyp: 'H2', items: ['abc', ', ', 'def', ' שלום'] },
  { name: 'nb-comma-rtl-rtlrun', base: 'rtl', hyp: 'H2', items: ['abc', R(', '), 'def', R(' שלום')] },
  { name: 'nb-final-ltr', base: 'ltr', hyp: 'H2', items: ['abc ', 'שלום', '!'] },
  { name: 'nb-final-ltr-rtlrun', base: 'ltr', hyp: 'H2', items: ['abc ', R('שלום'), R('!')] },
  { name: 'nb-space-rtl-plain', base: 'rtl', hyp: 'H2', items: ['שלום', ' ', 'abc', ' ', 'def'] },
  { name: 'nb-space-rtl-rtlrun', base: 'rtl', hyp: 'H2', items: ['שלום', R(' '), 'abc', R(' '), 'def'] },

  // ---- w:rtl runs that hold only digits, Latin or punctuation; w:cs (H2)
  { name: 'rtlrun-digits-ltr', base: 'ltr', hyp: 'H2', items: ['Total ', R('123'), ' items'] },
  { name: 'rtlrun-digits-rtl', base: 'rtl', hyp: 'H2', items: [R('שלום '), R('123'), R(' עולם')] },
  { name: 'rtlrun-latin-ltr', base: 'ltr', hyp: 'H2', items: ['abc ', R('xyz'), ' def'] },
  { name: 'rtlrun-latin-rtl', base: 'rtl', hyp: 'H2', items: ['שלום ', R('xyz'), ' עולם'] },
  { name: 'rtlrun-punct-ltr', base: 'ltr', hyp: 'H2', items: ['abc', R('!?'), 'def'] },
  { name: 'rtlrun-number-ltr', base: 'ltr', hyp: 'H2', items: ['Total: ', R('1,234.56'), ' USD'] },
  { name: 'csrun-digits-ltr', base: 'ltr', hyp: 'H2', items: ['abc ', { t: '123', cs: true }, ' def'] },
  // as Word writes typed text: Hebrew/Arabic keyboard runs (with their spaces, digits and punctuation) carry w:rtl
  { name: 'typed-heb-rtl', base: 'rtl', hyp: 'H2', items: [R('המחיר הוא '), R('1,234.56'), R(' ש"ח '), '(VAT)', R(' סוף.')] },
  { name: 'typed-ara-rtl', base: 'rtl', hyp: 'H2', items: [R('السعر '), R('10:30'), R(' '), 'English', R(' نهاية.')] },
  { name: 'typed-heb-in-ltr', base: 'ltr', hyp: 'H2', items: ['The price ', R('המחיר 5% '), 'is final.'] },

  // ---- explicit controls (H4, H8)
  { name: 'ctl-lre', base: 'rtl', hyp: 'H4', apps: PPXL, items: [`שלום ${LRE}abc, def${PDF} עולם`] },
  { name: 'ctl-rle', base: 'ltr', hyp: 'H4', items: [`abc ${RLE}שלום, 123${PDF} def`] },
  { name: 'ctl-lro', base: 'ltr', hyp: 'H4', items: [`abc ${LRO}שלום עולם${PDF} def`] },
  { name: 'ctl-rlo', base: 'ltr', hyp: 'H4', apps: PPXL, items: [`abc ${RLO}xyz 123${PDF} def`] },
  { name: 'ctl-lrm', base: 'rtl', hyp: 'H4', apps: PPXL, items: [`שלום abc!${LRM} עולם`] },
  { name: 'ctl-rlm', base: 'ltr', hyp: 'H4', items: [`abc שלום!${RLM} def`] },
  { name: 'ctl-alm', base: 'ltr', hyp: 'H4', items: [`abc ${ALM}1,234 def`] },
  { name: 'ctl-lri', base: 'rtl', hyp: 'H4', apps: PPXL, items: [`שלום ${LRI}abc, def${PDI} עולם`] },
  { name: 'ctl-rli', base: 'ltr', hyp: 'H4', items: [`abc ${RLI}שלום, 123${PDI} def`] },
  { name: 'ctl-fsi-r', base: 'ltr', hyp: 'H4', apps: PPXL, items: [`abc ${FSI}שלום abc${PDI} def`] },
  { name: 'ctl-fsi-l', base: 'rtl', hyp: 'H4', items: [`שלום ${FSI}abc גדול${PDI} עולם`] },
  { name: 'ctl-unmatched', base: 'ltr', hyp: 'H4', items: [`abc ${PDI} שלום ${PDF} def`] },
  { name: 'ctl-nested', base: 'ltr', hyp: 'H4', items: [`abc ${RLE}שלום ${LRE}def ${RLE}גדה${PDF}${PDF}${PDF} xyz`] },
  { name: 'ctl-depth-overflow', base: 'ltr', hyp: 'H8', items: [`a ${(RLE + LRE).repeat(65)}שלום abc${PDF.repeat(130)} end`] },
  { name: 'ctl-isolate-in-embed', base: 'rtl', hyp: 'H4', items: [`שלום ${LRE}abc ${RLI}גדה${PDI} def${PDF} עולם`] },

  // ---- w:dir and w:bdo spans
  { name: 'dir-rtl-in-ltr', base: 'ltr', hyp: 'spans', items: ['abc ', { dir: 'rtl', items: ['xyz, 123'] }, ' def'] },
  { name: 'dir-ltr-in-rtl', base: 'rtl', hyp: 'spans', items: ['שלום ', { dir: 'ltr', items: ['עולם, abc'] }, ' סוף'] },
  { name: 'bdo-rtl-in-ltr', base: 'ltr', hyp: 'spans', items: ['abc ', { bdo: 'rtl', items: ['xyz'] }, ' def'] },
  { name: 'bdo-ltr-in-rtl', base: 'rtl', hyp: 'spans', items: ['שלום ', { bdo: 'ltr', items: ['עולם'] }, ' סוף'] },

  // ---- tabs (H5)
  { name: 'tab-rtl', base: 'rtl', hyp: 'H5', apps: PPXL, items: ['שלום\tabc\t123'] },
  { name: 'tab-ltr-heb', base: 'ltr', hyp: 'H5', items: ['abc\tשלום עולם\tdef'] },
  { name: 'tab-rtl-latin', base: 'rtl', hyp: 'H5', items: ['abc\tdef'] },

  // ---- long paragraphs wrapping 3–5 lines (H5)
  { name: 'wrap-heb-rtl', base: 'rtl', hyp: 'H5', apps: PPXL, items: [
    'זהו משפט ארוך מאוד בעברית שכולל מילים באנגלית like this example ומספרים כמו 1,234.56 ו 10:30 כדי לבדוק את שבירת השורות. '
    + 'המשפט ממשיך עם עוד מילים (and some English in brackets) ועוד טקסט בעברית עד שהפסקה מתפרשת על כמה שורות בדף. '
    + 'עוד משפט אחד קצר בסוף, with a final English clause that wraps.'] },
  { name: 'wrap-ara-rtl', base: 'rtl', hyp: 'H5', items: [
    'هذه جملة طويلة جدا باللغة العربية تحتوي على كلمات باللغة الإنجليزية like this example وأرقام مثل 1,234.56 و 10:30 لاختبار تقسيم الأسطر. '
    + 'وتستمر الجملة بكلمات أخرى (and some English in brackets) ونص عربي آخر حتى تمتد الفقرة على عدة أسطر في الصفحة. '
    + 'وجملة أخيرة قصيرة في النهاية، with a final English clause that wraps.'] },
  { name: 'wrap-ltr-heb', base: 'ltr', hyp: 'H5', items: [
    'This is a long English paragraph that quotes Hebrew phrases such as שלום עולם וכל הטוב and keeps going with more text '
    + 'so that a Hebrew phrase like זהו משפט עברי ארוך שנמשך מעבר לסוף השורה crosses the end of a line, with numbers 1,234.56 '
    + 'and dates 12/05/2026 in between, until the paragraph spans several lines of the page.'] },
  { name: 'wrap-rtl-english-span', base: 'rtl', hyp: 'H5', items: [
    'פתיחה קצרה בעברית ואחריה ביטוי ארוך באנגלית this English phrase is deliberately long so that it runs across the end of '
    + 'the line and continues on the next line before it returns ושוב עברית עד הסוף, עם עוד מילים כדי למלא את השורה האחרונה.'] },
  { name: 'wrap-rtl-spaces', base: 'rtl', hyp: 'H5', items: [
    'אחד  שתיים  שלוש  abc  def  ארבע  חמש  שש  ghi  jkl  שבע  שמונה  תשע  עשר  mno  pqr  אדום  כחול  ירוק  '
    + 'צהוב  לבן  stu  vwx  שחור  ורוד  סגול  כתום  חום  yz  אפור  סוף.'] },

  // ---- w:br inside mixed text
  { name: 'br-rtl', base: 'rtl', hyp: 'H5', items: ['שלום abc\ndef עולם'] },
  { name: 'br-ltr', base: 'ltr', hyp: 'H5', items: ['abc שלום\nעולם def'] },

  // ---- NSM, ZWJ/ZWNJ, soft hyphen (BN)
  { name: 'nsm-after-bracket-rtl', base: 'rtl', hyp: 'W1', apps: PPXL, items: ['שלום (abc)\u05BC עולם'] },
  { name: 'nsm-after-neutral-ltr', base: 'ltr', hyp: 'W1', items: ['abc !\u05B8 def שלום'] },
  { name: 'nsm-pointed-rtl', base: 'rtl', hyp: 'W1', items: ['ש\u05B8ׁלוֹם עוֹל\u05B8ם abc'] },
  { name: 'zwj-ara-rtl', base: 'rtl', hyp: 'BN', items: [`ب${ZWJ} abc ${ZWJ}ب نهاية`] },
  { name: 'zwnj-persian-rtl', base: 'rtl', hyp: 'BN', items: [`می${ZWNJ}خواهم abc`] },
  { name: 'shy-mixed-ltr', base: 'ltr', hyp: 'BN', items: [`abc${SHY}def שלום${SHY}עולם`] },

  // ---- fields (H7)
  { name: 'field-page-rtl', base: 'rtl', hyp: 'H7', items: ['עמוד ', { field: 'PAGE', result: '1' }, ' מתוך abc'] },
  { name: 'field-page-ltr', base: 'ltr', hyp: 'H7', items: ['Page ', { field: 'PAGE', result: '1' }, ' שלום'] },
];

// Twins with every run marked w:rtl (what Word writes for text typed with a Hebrew/Arabic keyboard): the first runs
// showed that Word orders a run WITHOUT w:rtl in an RTL paragraph as an LTR embedding, so each text is measured both ways
const RTL_TWINS = ['heb-rtl', 'ara-rtl', 'en-in-heb-rtl', 'heb-in-ltr', 'num-heb-rtl-comma-dot', 'num-ara-rtl-comma-dot',
  'num-heb-rtl-phone', 'br-latin-in-heb-rtl', 'br-crossed-rtl', 'br-unmatched-open-rtl', 'ctl-lre', 'ctl-lri', 'br-rtl',
  'tab-rtl', 'wrap-heb-rtl', 'br-guillemets-rtl', 'br-angle-curly-rtl'];
const allRtl = (items) => items.map((it) => typeof it === 'string' ? { t: it, rtl: true }
  : it.t !== undefined ? { ...it, rtl: true } : it.items ? { ...it, items: allRtl(it.items) } : it);
for (const name of RTL_TWINS) {
  const c = cases.find((x) => x.name === name);
  cases.push({ ...c, name: `${name}-rtlrun`, apps: undefined, xlContext: undefined, items: allRtl(c.items) });
}

// ---- the case text and its runs: the logical UTF-16 text every app draws and every comparison indexes
export function flatten(c) {
  let text = '';
  const runs = [];  // { start, end, rtl, cs }
  const spans = []; // { start, end, kind: 'dir'|'bdo', dir }
  const walk = (items, inherited) => {
    for (const it of items) {
      if (typeof it === 'string' || it.t !== undefined) {
        const t = (typeof it === 'string' ? it : it.t).replace(/\n/g, '\u2028');
        runs.push({ start: text.length, end: text.length + t.length, rtl: !!it.rtl, cs: !!it.cs });
        text += t;
      } else if (it.field) {
        runs.push({ start: text.length, end: text.length + it.result.length, rtl: false, cs: false, field: it.field });
        text += it.result;
      } else {
        const kind = it.dir ? 'dir' : 'bdo';
        const start = text.length;
        walk(it.items, inherited);
        spans.push({ start, end: text.length, kind, dir: it.dir ?? it.bdo });
      }
    }
  };
  walk(c.items);
  return { text, runs, spans };
}
