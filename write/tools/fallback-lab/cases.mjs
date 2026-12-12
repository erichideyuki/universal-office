// Fallback-font oracle: the samples (one per script / East Asian language) and the configurations each Office app is
// measured in. A sample is a short text of ONE script; `lang` is the BCP 47 tag of the language variant (`null` = the
// sample with no language at all). The question per sample: which font does the app draw it with when the run's font
// is a Latin-only font (Calibri, Times New Roman, Arial, Aptos)?

/** Latin-only run fonts (Calibri and Times New Roman carry Cyrillic/Greek and some Hebrew/Arabic: the answer says);
 * Cambria and Georgia are two more serif faces, to tell a serif rule from a per-font one. */
export const FONTS = ['Calibri', 'Times New Roman', 'Arial', 'Aptos', 'Cambria', 'Georgia'];

// kind: ea = East Asian (w:lang/@w:eastAsia, a:ea), cs = complex script (w:lang/@w:bidi, a:cs), other (w:lang/@w:val)
export const SCRIPTS = [
  { id: 'latn', kind: 'other', text: 'Abc', langs: [] },
  { id: 'cyrl', kind: 'other', text: 'Жизнь', langs: ['ru-RU'] },
  { id: 'grek', kind: 'other', text: 'Ωμέγα', langs: ['el-GR'] },
  { id: 'arab', kind: 'cs', text: 'عربي', langs: ['ar-SA', 'fa-IR', 'ur-PK'] },
  { id: 'hebr', kind: 'cs', text: 'עברית', langs: ['he-IL'] },
  { id: 'syrc', kind: 'cs', text: 'ܣܘܪܝܝܐ', langs: ['syr-SY'] },
  { id: 'thaa', kind: 'cs', text: 'ދިވެހި', langs: ['dv-MV'] },
  { id: 'deva', kind: 'cs', text: 'हिन्दी', langs: ['hi-IN', 'mr-IN', 'ne-NP'] },
  { id: 'beng', kind: 'cs', text: 'বাংলা', langs: ['bn-IN', 'bn-BD'] },
  { id: 'guru', kind: 'cs', text: 'ਪੰਜਾਬੀ', langs: ['pa-IN'] },
  { id: 'gujr', kind: 'cs', text: 'ગુજરાતી', langs: ['gu-IN'] },
  { id: 'orya', kind: 'cs', text: 'ଓଡ଼ିଆ', langs: ['or-IN'] },
  { id: 'taml', kind: 'cs', text: 'தமிழ்', langs: ['ta-IN'] },
  { id: 'telu', kind: 'cs', text: 'తెలుగు', langs: ['te-IN'] },
  { id: 'knda', kind: 'cs', text: 'ಕನ್ನಡ', langs: ['kn-IN'] },
  { id: 'mlym', kind: 'cs', text: 'മലയാളം', langs: ['ml-IN'] },
  { id: 'sinh', kind: 'cs', text: 'සිංහල', langs: ['si-LK'] },
  { id: 'thai', kind: 'cs', text: 'ภาษาไทย', langs: ['th-TH'] },
  { id: 'laoo', kind: 'cs', text: 'ພາສາລາວ', langs: ['lo-LA'] },
  { id: 'tibt', kind: 'cs', text: 'བོད་ཡིག', langs: ['bo-CN'] },
  { id: 'mymr', kind: 'cs', text: 'မြန်မာ', langs: ['my-MM'] },
  { id: 'khmr', kind: 'cs', text: 'ភាសាខ្មែរ', langs: ['km-KH'] },
  { id: 'geor', kind: 'other', text: 'ქართული', langs: ['ka-GE'] },
  { id: 'armn', kind: 'other', text: 'Հայերեն', langs: ['hy-AM'] },
  { id: 'ethi', kind: 'other', text: 'አማርኛ', langs: ['am-ET'] },
  { id: 'cher', kind: 'other', text: 'ᏣᎳᎩ', langs: ['chr-Cher-US'] },
  { id: 'cans', kind: 'other', text: 'ᐃᓄᒃᑎᑐᑦ', langs: ['iu-Cans-CA'] },
  { id: 'mong', kind: 'other', text: 'ᠮᠣᠩᠭᠣᠯ', langs: ['mn-Mong-CN'] },
  { id: 'yiii', kind: 'ea', text: 'ꆈꌠꉙ', langs: ['ii-CN'] },
  { id: 'hani', kind: 'ea', text: '漢字中文', langs: ['ja-JP', 'zh-CN', 'zh-TW', 'zh-HK', 'ko-KR', 'en-US'] },
  { id: 'kana', kind: 'ea', text: 'ひらがなカタカナ', langs: ['ja-JP', 'zh-CN', 'ko-KR'] },
  { id: 'hang', kind: 'ea', text: '한국어', langs: ['ko-KR', 'ja-JP'] },
  { id: 'bopo', kind: 'ea', text: 'ㄅㄆㄇ', langs: ['zh-TW', 'zh-CN'] },
  { id: 'cjkp', kind: 'ea', text: '，。「」', langs: ['ja-JP', 'zh-CN'] },
  { id: 'fwid', kind: 'ea', text: 'ＡＢＣ', langs: ['ja-JP'] },
  { id: 'emoj', kind: 'other', text: '😀🎉', langs: [] },
  { id: 'symb', kind: 'other', text: '★☎✓♠', langs: ['ja-JP'] },
  { id: 'arrw', kind: 'other', text: '←→⇒', langs: [] },
  { id: 'math', kind: 'other', text: '∑∫≤√', langs: [] },
  { id: 'mabc', kind: 'other', text: '𝐀𝑥𝔸', langs: [] },
];

/** Every sample of the oracle: each script without a language, then with each of its languages. */
export function samples() {
  const out = [];
  for (const s of SCRIPTS) {
    for (const lang of [null, ...s.langs]) out.push({ n: out.length, script: s.id, kind: s.kind, lang, text: s.text });
  }
  return out;
}

/** The marker that starts every sample's line (ASCII, drawn in the run's own font): `#<n> `. */
export const marker = (n) => `#${n} `;

/**
 * Word configurations:
 *  unset  the runs name the font in w:ascii/w:hAnsi only; no docDefaults fonts, no theme (the other slots are Word's own)
 *  set    the runs name the font in every slot (w:ascii, w:hAnsi, w:eastAsia, w:cs)
 *  theme  a Word 365 theme (Aptos, the `a:font script` list) and Word's own docDefaults (asciiTheme/eastAsiaTheme/
 *         cstheme), the runs name the font in w:ascii/w:hAnsi: the slots of a document made in Word
 */
export const WORD_CONFIGS = ['unset', 'set', 'theme'];

/**
 * PowerPoint configurations (a deck from PowerPoint's own blank presentation, Office theme with its script list):
 *  unset  Font.Name only (a:latin; a:ea/a:cs inherit +mn-ea/+mn-cs)
 *  set    Font.Name, NameFarEast and NameComplexScript (a:latin, a:ea, a:cs)
 */
export const PPT_CONFIGS = ['unset', 'set'];
