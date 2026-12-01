/**
 * The number formats of the bars (Excel's Home › Number list). The codes Excel writes for each item, and Increase/Decrease Decimal,
 * are the engine's (`uo-xlsx` session: `NumberFormatKind`, `adjust_decimals`), in the language of the FORMULAS (pt-BR "R$" and
 * dd/mm/yyyy; the rest en-US's).
 */
export type NumberFormatKind =
  | 'general' | 'number' | 'comma' | 'currency' | 'accounting' | 'shortDate' | 'longDate' | 'time'
  | 'percent' | 'percent0' | 'fraction' | 'scientific' | 'text';
