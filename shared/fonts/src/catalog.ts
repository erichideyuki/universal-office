import type { FontVariant } from './types.js';

/** Fonte padrão (fallback final): aberta (OFL) e métrico-compatível com Arial. */
export const DEFAULT_FAMILY = 'Liberation Sans';

/**
 * Famílias ABERTAS embarcadas (shared/fonts/files): servidas pelo host na base
 * `baseUrl` como `<arquivo>-<variante>.ttf` (variante em minúsculas:
 * regular/bold/italic/bolditalic). A Liberation Sans já mora em todas as bases
 * de fontes dos apps; as demais vêm de `npm run fonts:sync`. A variant a family
 * lacks (the script faces have no italic) is a 404: the regular face stands in.
 */
export const BUNDLED: Readonly<Record<string, { family: string; file: string }>> = {
  'liberation sans': { family: 'Liberation Sans', file: 'liberationsans' },
  'liberation serif': { family: 'Liberation Serif', file: 'liberationserif' },
  'liberation mono': { family: 'Liberation Mono', file: 'liberationmono' },
  carlito: { family: 'Carlito', file: 'carlito' },
  caladea: { family: 'Caladea', file: 'caladea' },
  // --- symbol fonts (plan A5): only `-regular.ttf`, symbol-encoded (cmap 3,0), from open-metric-fonts
  // (tools/fonts/symbols/fetch.mjs; measured by tools/fonts/symbols/measure.py)
  shearwater: { family: 'Shearwater', file: 'shearwater' },
  'shearwater 2': { family: 'Shearwater 2', file: 'shearwater2' },
  'shearwater 3': { family: 'Shearwater 3', file: 'shearwater3' },
  skein: { family: 'Skein', file: 'skein' },
  countersign: { family: 'Countersign', file: 'countersign' },
  // --- the open substitutes of Office's script fallback fonts outside CJK (SCRIPT_SUBSTITUTES below; plan A3): static
  // TrueType faces of google/fonts, `-regular.ttf` and `-bold.ttf` (regular only for Noto Sans NKo, Tifinagh, Mongolian,
  // Yi and Math), made by `npm run fonts:scripts` (tools/fonts/scripts) and shipped in font-files. The CJK
  // families are sliced and served from `<base>/cjk/` instead (tools/fonts/cjk, @universal-office/font-files-cjk).
  'noto sans arabic': { family: 'Noto Sans Arabic', file: 'notosansarabic' },
  'noto naskh arabic': { family: 'Noto Naskh Arabic', file: 'notonaskharabic' },
  'noto sans hebrew': { family: 'Noto Sans Hebrew', file: 'notosanshebrew' },
  'noto serif hebrew': { family: 'Noto Serif Hebrew', file: 'notoserifhebrew' },
  'noto sans syriac': { family: 'Noto Sans Syriac', file: 'notosanssyriac' },
  'noto sans thaana': { family: 'Noto Sans Thaana', file: 'notosansthaana' },
  'noto sans devanagari': { family: 'Noto Sans Devanagari', file: 'notosansdevanagari' },
  'noto sans bengali': { family: 'Noto Sans Bengali', file: 'notosansbengali' },
  'noto sans gurmukhi': { family: 'Noto Sans Gurmukhi', file: 'notosansgurmukhi' },
  'noto sans gujarati': { family: 'Noto Sans Gujarati', file: 'notosansgujarati' },
  'noto sans oriya': { family: 'Noto Sans Oriya', file: 'notosansoriya' },
  'noto sans tamil': { family: 'Noto Sans Tamil', file: 'notosanstamil' },
  'noto sans telugu': { family: 'Noto Sans Telugu', file: 'notosanstelugu' },
  'noto sans kannada': { family: 'Noto Sans Kannada', file: 'notosanskannada' },
  'noto sans malayalam': { family: 'Noto Sans Malayalam', file: 'notosansmalayalam' },
  'noto sans sinhala': { family: 'Noto Sans Sinhala', file: 'notosanssinhala' },
  'noto sans thai': { family: 'Noto Sans Thai', file: 'notosansthai' },
  'noto serif thai': { family: 'Noto Serif Thai', file: 'notoserifthai' },
  'noto sans lao': { family: 'Noto Sans Lao', file: 'notosanslao' },
  'noto sans khmer': { family: 'Noto Sans Khmer', file: 'notosanskhmer' },
  'noto sans myanmar': { family: 'Noto Sans Myanmar', file: 'notosansmyanmar' },
  'noto serif tibetan': { family: 'Noto Serif Tibetan', file: 'notoseriftibetan' },
  'noto serif georgian': { family: 'Noto Serif Georgian', file: 'notoserifgeorgian' },
  'noto serif armenian': { family: 'Noto Serif Armenian', file: 'notoserifarmenian' },
  'noto sans ethiopic': { family: 'Noto Sans Ethiopic', file: 'notosansethiopic' },
  'noto sans nko': { family: 'Noto Sans NKo', file: 'notosansnko' },
  'noto sans tifinagh': { family: 'Noto Sans Tifinagh', file: 'notosanstifinagh' },
  'noto sans cherokee': { family: 'Noto Sans Cherokee', file: 'notosanscherokee' },
  'noto sans canadian aboriginal': { family: 'Noto Sans Canadian Aboriginal', file: 'notosanscanadianaboriginal' },
  'noto sans mongolian': { family: 'Noto Sans Mongolian', file: 'notosansmongolian' },
  'noto sans yi': { family: 'Noto Sans Yi', file: 'notosansyi' },
  // Segoe UI Symbol's metric-compatible stand-in (open-metric-fonts, OFL; its advances and line height): the same
  // pipeline, regular only
  'casement signs': { family: 'Casement Signs', file: 'casementsigns' },
  'noto sans math': { family: 'Noto Sans Math', file: 'notosansmath' },
  'noto emoji': { family: 'Noto Emoji', file: 'notoemoji' },
};

export function bundledFileName(file: string, v: FontVariant): string {
  return `${file}-${v.toLowerCase()}.ttf`;
}

/**
 * Substitutas MÉTRICO-COMPATÍVEIS (mesmos advances da original: a quebra de
 * linha não muda) para quando a original não está disponível. Chaves em
 * minúsculas.
 */
export const METRIC_SUBSTITUTES: Readonly<Record<string, string>> = {
  calibri: 'Carlito',
  cambria: 'Caladea',
  arial: 'Liberation Sans',
  'arial mt': 'Liberation Sans',
  // ausente, o PowerPoint a desenha com as métricas da Arial (oráculo syn-b-e29:
  // "Arial Unicode MS" mede 354,01 pt = Arial; família desconhecida = Calibri)
  'arial unicode ms': 'Liberation Sans',
  helvetica: 'Liberation Sans',
  arimo: 'Liberation Sans',
  'times new roman': 'Liberation Serif',
  times: 'Liberation Serif',
  tinos: 'Liberation Serif',
  'courier new': 'Liberation Mono',
  courier: 'Liberation Mono',
  cousine: 'Liberation Mono',
  // --- symbol fonts (plan A5): every code 0x20-0xFF at the original's advance and line height, drawn
  // through the symbol cmap, so a document's codes stay what they are (the Microsoft names are trademarks)
  wingdings: 'Shearwater',
  'wingdings 2': 'Shearwater 2',
  'wingdings 3': 'Shearwater 3',
  webdings: 'Skein',
  symbol: 'Countersign',
};

/**
 * Famílias que valem a pena SONDAR quando o navegador não enumera as fontes
 * instaladas (Firefox, Safari, Chromium sem permissão): só se descobre que uma
 * fonte existe perguntando pelo nome. Fontes comuns do Windows, do Office, do
 * macOS e do Linux.
 */
export const PROBE_FAMILIES: readonly string[] = [
  // Windows
  'Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Calibri Light', 'Cambria', 'Cambria Math', 'Candara',
  'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Ebrima', 'Franklin Gothic Medium',
  'Gabriola', 'Gadugi', 'Georgia', 'Impact', 'Ink Free', 'Javanese Text', 'Leelawadee UI', 'Lucida Console',
  'Lucida Sans Unicode', 'Malgun Gothic', 'Microsoft Himalaya', 'Microsoft JhengHei', 'Microsoft New Tai Lue',
  'Microsoft PhagsPa', 'Microsoft Sans Serif', 'Microsoft Tai Le', 'Microsoft YaHei', 'Microsoft Yi Baiti',
  'MingLiU-ExtB', 'Mongolian Baiti', 'MS Gothic', 'MV Boli', 'Myanmar Text', 'Nirmala UI', 'Palatino Linotype',
  'Segoe Print', 'Segoe Script', 'Segoe UI', 'Segoe UI Black', 'Segoe UI Emoji', 'Segoe UI Historic',
  'Segoe UI Light', 'Segoe UI Semibold', 'Segoe UI Semilight', 'Segoe UI Symbol', 'SimSun', 'Sitka Text',
  'Sylfaen', 'Symbol', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Webdings', 'Wingdings',
  'Yu Gothic',
  // instaladas pelo Office (pasta de fontes do Windows)
  'Agency FB', 'Algerian', 'Arial Narrow', 'Arial Rounded MT Bold', 'Baskerville Old Face', 'Bauhaus 93',
  'Bell MT', 'Berlin Sans FB', 'Bernard MT Condensed', 'Book Antiqua', 'Bookman Old Style', 'Bradley Hand ITC',
  'Britannic Bold', 'Broadway', 'Brush Script MT', 'Californian FB', 'Calisto MT', 'Castellar', 'Centaur',
  'Century', 'Century Gothic', 'Century Schoolbook', 'Chiller', 'Colonna MT', 'Cooper Black',
  'Copperplate Gothic Bold', 'Curlz MT', 'Edwardian Script ITC', 'Elephant', 'Engravers MT', 'Eras Medium ITC',
  'Felix Titling', 'Footlight MT Light', 'Forte', 'Franklin Gothic Book', 'Freestyle Script', 'French Script MT',
  'Garamond', 'Gigi', 'Gill Sans MT', 'Gloucester MT Extra Condensed', 'Goudy Old Style', 'Haettenschweiler',
  'Harlow Solid Italic', 'Harrington', 'High Tower Text', 'Imprint MT Shadow', 'Informal Roman', 'Jokerman',
  'Juice ITC', 'Kristen ITC', 'Kunstler Script', 'Lucida Bright', 'Lucida Calligraphy', 'Lucida Fax',
  'Lucida Handwriting', 'Lucida Sans', 'Lucida Sans Typewriter', 'Magneto', 'Maiandra GD', 'Matura MT Script Capitals',
  'Mistral', 'Modern No. 20', 'Monotype Corsiva', 'Niagara Engraved', 'Old English Text MT', 'Onyx',
  'Palace Script MT', 'Papyrus', 'Parchment', 'Perpetua', 'Playbill', 'Poor Richard', 'Pristina', 'Rage Italic',
  'Ravie', 'Rockwell', 'Script MT Bold', 'Showcard Gothic', 'Snap ITC', 'Stencil', 'Tempus Sans ITC',
  'Tw Cen MT', 'Viner Hand ITC', 'Vivaldi', 'Vladimir Script', 'Wide Latin',
  // macOS
  'American Typewriter', 'Andale Mono', 'Apple Chancery', 'Avenir', 'Avenir Next', 'Baskerville', 'Big Caslon',
  'Chalkboard', 'Charter', 'Cochin', 'Copperplate', 'Didot', 'Futura', 'Geneva', 'Gill Sans', 'Helvetica',
  'Helvetica Neue', 'Hoefler Text', 'Lucida Grande', 'Marker Felt', 'Menlo', 'Monaco', 'Optima', 'Palatino',
  'Rockwell', 'SF Pro', 'Skia', 'Snell Roundhand', 'Times', 'Trattatello', 'Zapfino',
  // Linux / abertas comuns
  'Cantarell', 'DejaVu Sans', 'DejaVu Sans Mono', 'DejaVu Serif', 'Droid Sans', 'Fira Sans', 'Fira Mono',
  'Inter', 'Lato', 'Montserrat', 'Noto Sans', 'Noto Serif', 'Noto Sans Mono', 'Open Sans', 'Oswald', 'Poppins',
  'PT Sans', 'PT Serif', 'Raleway', 'Roboto', 'Roboto Mono', 'Source Sans Pro', 'Source Serif Pro', 'Ubuntu',
  'Ubuntu Mono',
];

/**
 * OPEN substitutes of the fonts Word, PowerPoint and Excel fall back to for a script their run's font lacks (the
 * chains are the engine's: `uo_fonts::catalog::script_fallbacks`, measured in Office 365 in 2026-12, record
 * `core/docs/modules/uo-fonts.md` "Script fallbacks measured in Office (2026-12)"): `[Microsoft family (lower case),
 * ISO 15924 script in lower case ('' = any script), open family]`. Not metric-compatible (the lines move): they draw
 * the script where the Microsoft font is absent. Only TrueType-outline (glyf) fonts qualify — the painters and the PDF
 * embed TrueType only — so the Noto builds are Google Fonts' TTF ones, never the CFF Noto CJK OTFs. A family+script
 * pair is looked up first, then the family with ''.
 */
export const SCRIPT_SUBSTITUTES: readonly (readonly [string, string, string])[] = [
  // Japanese
  ['ms mincho', '', 'Noto Serif JP'],
  ['ms pmincho', '', 'Noto Serif JP'],
  ['yu mincho', '', 'Noto Serif JP'],
  ['ms gothic', '', 'Noto Sans JP'],
  ['ms pgothic', '', 'Noto Sans JP'],
  ['ms ui gothic', '', 'Noto Sans JP'],
  ['yu gothic', '', 'Noto Sans JP'],
  ['yu gothic ui', '', 'Noto Sans JP'],
  ['meiryo', '', 'Noto Sans JP'],
  ['meiryo ui', '', 'Noto Sans JP'],
  // Simplified Chinese
  ['simsun', '', 'Noto Serif SC'],
  ['nsimsun', '', 'Noto Serif SC'],
  ['microsoft yahei', '', 'Noto Sans SC'],
  ['microsoft yahei ui', '', 'Noto Sans SC'],
  ['dengxian', '', 'Noto Sans SC'],
  ['simhei', '', 'Noto Sans SC'],
  // Traditional Chinese
  ['pmingliu', '', 'Noto Serif TC'],
  ['mingliu', '', 'Noto Serif TC'],
  ['mingliu_hkscs', '', 'Noto Serif TC'],
  ['mingliu-extb', '', 'Noto Serif TC'],
  ['pmingliu-extb', '', 'Noto Serif TC'],
  ['mingliu_hkscs-extb', '', 'Noto Serif TC'],
  ['microsoft jhenghei', '', 'Noto Sans TC'],
  ['microsoft jhenghei ui', '', 'Noto Sans TC'],
  // Korean
  ['batang', '', 'Noto Serif KR'],
  ['batangche', '', 'Noto Serif KR'],
  ['gungsuh', '', 'Noto Serif KR'],
  ['malgun gothic', '', 'Noto Sans KR'],
  ['gulim', '', 'Noto Sans KR'],
  ['gulimche', '', 'Noto Sans KR'],
  ['dotum', '', 'Noto Sans KR'],
  ['dotumche', '', 'Noto Sans KR'],
  // Arabic and Hebrew: Arial (sans) and Times New Roman (serif) carry them; their metric substitutes do not
  ['arial', 'arab', 'Noto Sans Arabic'],
  ['times new roman', 'arab', 'Noto Naskh Arabic'],
  ['arial', 'hebr', 'Noto Sans Hebrew'],
  ['times new roman', 'hebr', 'Noto Serif Hebrew'],
  ['segoe ui historic', 'syrc', 'Noto Sans Syriac'],
  ['mv boli', 'thaa', 'Noto Sans Thaana'],
  // Indic: Nirmala UI (Word, Excel, PowerPoint without a language) and the theme faces of PowerPoint's languages
  ['nirmala ui', 'deva', 'Noto Sans Devanagari'],
  ['nirmala ui', 'beng', 'Noto Sans Bengali'],
  ['nirmala ui', 'guru', 'Noto Sans Gurmukhi'],
  ['nirmala ui', 'gujr', 'Noto Sans Gujarati'],
  ['nirmala ui', 'orya', 'Noto Sans Oriya'],
  ['nirmala ui', 'taml', 'Noto Sans Tamil'],
  ['nirmala ui', 'telu', 'Noto Sans Telugu'],
  ['nirmala ui', 'knda', 'Noto Sans Kannada'],
  ['nirmala ui', 'mlym', 'Noto Sans Malayalam'],
  ['nirmala ui', 'sinh', 'Noto Sans Sinhala'],
  ['mangal', '', 'Noto Sans Devanagari'],
  ['vrinda', '', 'Noto Sans Bengali'],
  ['raavi', '', 'Noto Sans Gurmukhi'],
  ['shruti', '', 'Noto Sans Gujarati'],
  ['kalinga', '', 'Noto Sans Oriya'],
  ['latha', '', 'Noto Sans Tamil'],
  ['gautami', '', 'Noto Sans Telugu'],
  ['tunga', '', 'Noto Sans Kannada'],
  ['kartika', '', 'Noto Sans Malayalam'],
  ['iskoola pota', '', 'Noto Sans Sinhala'],
  // Southeast Asian
  ['leelawadee ui', 'thai', 'Noto Sans Thai'],
  ['leelawadee ui', 'laoo', 'Noto Sans Lao'],
  ['leelawadee ui', 'khmr', 'Noto Sans Khmer'],
  ['leelawadee', 'thai', 'Noto Sans Thai'],
  ['tahoma', 'thai', 'Noto Sans Thai'],
  ['angsana new', '', 'Noto Serif Thai'],
  ['cordia new', '', 'Noto Sans Thai'],
  ['browallia new', '', 'Noto Sans Thai'],
  ['dokchampa', '', 'Noto Sans Lao'],
  ['lao ui', '', 'Noto Sans Lao'],
  ['daunpenh', '', 'Noto Sans Khmer'],
  ['khmer ui', '', 'Noto Sans Khmer'],
  ['myanmar text', '', 'Noto Sans Myanmar'],
  ['microsoft himalaya', '', 'Noto Serif Tibetan'],
  // the rest of the scripts
  ['sylfaen', 'geor', 'Noto Serif Georgian'],
  ['sylfaen', 'armn', 'Noto Serif Armenian'],
  ['ebrima', 'ethi', 'Noto Sans Ethiopic'],
  ['ebrima', 'nkoo', 'Noto Sans NKo'],
  ['ebrima', 'tfng', 'Noto Sans Tifinagh'],
  ['gadugi', 'cher', 'Noto Sans Cherokee'],
  ['gadugi', 'cans', 'Noto Sans Canadian Aboriginal'],
  ['mongolian baiti', '', 'Noto Sans Mongolian'],
  ['microsoft yi baiti', '', 'Noto Sans Yi'],
  // symbols, mathematics, emoji
  ['segoe ui symbol', '', 'Casement Signs'],
  ['cambria math', '', 'Noto Sans Math'],
  ['segoe ui emoji', '', 'Noto Emoji'],
];

/** The open substitute of a fallback font for a script (`SCRIPT_SUBSTITUTES`; `family` and `script` in any case). */
export function scriptSubstitute(family: string, script: string): string | undefined {
  const f = family.toLowerCase(), s = script.toLowerCase();
  return SCRIPT_SUBSTITUTES.find(([k, sc]) => k === f && sc === s)?.[2]
    ?? SCRIPT_SUBSTITUTES.find(([k, sc]) => k === f && sc === '')?.[2];
}

/**
 * The CJK open substitutes delivered in SLICES like Google Fonts (tools/fonts/cjk, `@universal-office/font-files-cjk`,
 * served as `<base>/cjk/`): family (lower case) → its file stem. A slice is `<file>-<weight>-<id>.ttf`, weight 400 or
 * 700; the engine asks for the synthetic family `"<Family>#<id>"` of each slice the text needs (`parseSliceFamily`)
 * once it has the slice table `cjk-slices.bin` (record core/docs/modules/uo-fonts.md, "CJK slices in the browser").
 * The manifest tools/fonts/cjk/cjk-slices.json is the source (checked by catalog.test.ts).
 */
export const CJK_SLICED: Readonly<Record<string, { family: string; file: string }>> = {
  'noto sans jp': { family: 'Noto Sans JP', file: 'notosansjp' },
  'noto serif jp': { family: 'Noto Serif JP', file: 'notoserifjp' },
  'noto sans sc': { family: 'Noto Sans SC', file: 'notosanssc' },
  'noto serif sc': { family: 'Noto Serif SC', file: 'notoserifsc' },
  'noto sans tc': { family: 'Noto Sans TC', file: 'notosanstc' },
  'noto serif tc': { family: 'Noto Serif TC', file: 'notoseriftc' },
  'noto sans kr': { family: 'Noto Sans KR', file: 'notosanskr' },
  'noto serif kr': { family: 'Noto Serif KR', file: 'notoserifkr' },
};

/** The table of the slices (`<base>/cjk/cjk-slices.bin`), read by the engine (`uo_fonts::cjk_slices::CjkSliceTable`). */
export const CJK_SLICE_TABLE = 'cjk-slices.bin';

/** A synthetic slice family `"<Family>#<id>"` of a sliced CJK family (`uo_fonts::cjk_slices::split_slice_family`). */
export function parseSliceFamily(name: string): { family: string; file: string; id: string } | undefined {
  const at = name.lastIndexOf('#');
  if (at <= 0) return undefined;
  const id = name.slice(at + 1);
  const sliced = CJK_SLICED[name.slice(0, at).toLowerCase()];
  if (!sliced || !/^[A-Za-z0-9-]+$/.test(id)) return undefined;
  return { family: sliced.family, file: sliced.file, id };
}

/** `<file>-<weight>-<id>.ttf`: bold (and bold italic) is the 700 cut, the rest the 400 one (there is no italic cut). */
export function sliceFileName(file: string, id: string, v: FontVariant): string {
  return `${file}-${v === 'bold' || v === 'boldItalic' ? 700 : 400}-${id}.ttf`;
}

const SUBSTITUTE_ONLY = new Set(SCRIPT_SUBSTITUTES.map(([, , open]) => open.toLowerCase()));

/**
 * The family is one of the open script substitutes (the 34 bundled Noto families and the 8 sliced CJK ones) or a slice
 * of one: what the engine draws a script with where Office's font is absent, not a font the user picks.
 */
export function isScriptSubstituteFamily(family: string): boolean {
  const k = family.toLowerCase();
  return SUBSTITUTE_ONLY.has(k) || !!CJK_SLICED[k] || !!parseSliceFamily(family);
}

/** The bundled script substitutes with a regular face only (tools/fonts/scripts/script-fonts.json; checked by catalog.test.ts). */
export const SCRIPT_REGULAR_ONLY: ReadonlySet<string> = new Set([
  'noto sans nko', 'noto sans tifinagh', 'noto sans mongolian', 'noto sans yi', 'noto sans math', 'casement signs',
]);

/**
 * Every open substitute `SCRIPT_SUBSTITUTES` gives a Microsoft family, whatever the script, in table order (Arial → Noto Sans
 * Arabic, Noto Sans Hebrew): what a CSS stack lists after that family, where the browser picks per character — the scripts
 * of the substitutes do not overlap, so the per-script choice comes out the same.
 */
export function substitutesOf(family: string): string[] {
  const f = family.toLowerCase();
  const out: string[] = [];
  for (const [k, , open] of SCRIPT_SUBSTITUTES) if (k === f && !out.includes(open)) out.push(open);
  return out;
}
