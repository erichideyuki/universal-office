import type { FontVariant } from './types.js';

/** Fonte padrão (fallback final): aberta (OFL) e métrico-compatível com Arial. */
export const DEFAULT_FAMILY = 'Liberation Sans';

/**
 * Famílias ABERTAS embarcadas (shared/fonts/files): servidas pelo host na base
 * `baseUrl` como `<arquivo>-<variante>.ttf` (variante em minúsculas:
 * regular/bold/italic/bolditalic). A Liberation Sans já mora em todas as bases
 * de fontes dos apps; as demais vêm de `npm run fonts:sync`.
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
  ['segoe ui symbol', '', 'Noto Sans Symbols 2'],
  ['cambria math', '', 'Noto Sans Math'],
  ['segoe ui emoji', '', 'Noto Emoji'],
];

/** The open substitute of a fallback font for a script (`SCRIPT_SUBSTITUTES`; `family` and `script` in any case). */
export function scriptSubstitute(family: string, script: string): string | undefined {
  const f = family.toLowerCase(), s = script.toLowerCase();
  return SCRIPT_SUBSTITUTES.find(([k, sc]) => k === f && sc === s)?.[2]
    ?? SCRIPT_SUBSTITUTES.find(([k, sc]) => k === f && sc === '')?.[2];
}
