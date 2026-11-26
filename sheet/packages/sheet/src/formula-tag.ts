/**
 * The formula language and region of `<universal-sheet>` (attribute `formula-locale`) as the shell needs them: the language of
 * the names (pt-BR or en-US), the region's decimal and list separators. No engine package: the calc conventions of the region
 * (`values`) are the TS engine's (`formula-locale.ts`) or the Rust session's (it derives them from the same tag).
 *
 *   formula-locale="pt-BR" → =SOMA(A1;1,5)     formula-locale="en-US" → =SUM(A1,1.5)
 *   formula-locale="de-DE" → English names with the German region: =SUM(A1;1,5)
 * Without the attribute: the browser's language (pt* → pt-BR; else en-US).
 */

export type FormulaLang = 'pt-BR' | 'en-US';

export interface FormulaTag {
  /** Formula language (function names, errors, booleans, R1C1). */
  readonly lang: FormulaLang;
  /** BCP-47 region that decides the decimal separator (and with it the list separator). */
  readonly region: string;
  readonly decimal: string;
  readonly list: string;
}

/** The decimal separator of the two measured languages (`PT_BR.decimal`, `EN_US.decimal` of the calc). */
const LANG_DECIMAL: Record<FormulaLang, string> = { 'pt-BR': ',', 'en-US': '.' };

function regionalDecimal(tag: string): string | undefined {
  try {
    return new Intl.NumberFormat(tag).formatToParts(1.5).find((p) => p.type === 'decimal')?.value;
  } catch {
    return undefined;
  }
}

/** The browser's language (pt-BR outside a browser). */
function browserTag(): string {
  const nav = (globalThis as { navigator?: { language?: string } }).navigator;
  return nav?.language || 'pt-BR';
}

/**
 * The formula settings of a BCP-47 tag (the attribute's, or the browser's): pt-BR for any "pt*", en-US otherwise; the region's
 * decimal from Intl, the list separator ";" when the decimal is "," (else ",").
 */
export function formulaTag(tag?: string | null): FormulaTag {
  const region = (tag && tag.trim()) || browserTag();
  const lang: FormulaLang = /^pt\b/i.test(region) ? 'pt-BR' : 'en-US';
  const decimal = regionalDecimal(region) ?? LANG_DECIMAL[lang];
  const list = decimal === ',' ? ';' : ',';
  return { lang, region, decimal, list };
}
