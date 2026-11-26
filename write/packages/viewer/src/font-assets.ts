import type { FontVariant } from '@universal-office/fonts';

/**
 * The optional font files of the `fonts` base and the name of their advance tables, shared by both engines: the TS
 * `ViewerFonts` (fonts.ts) and the Rust path (rust-engine.ts, wave B: this module has no import of the TS engine, so the
 * Rust path reaches no docx-layout module through it).
 */

/** Arquivos opcionais da base `fonts` — os mesmos que o editor procura
 *  (proprietárias só existem no dev local via `npm run fonts:sync`; 404 = pula). */
export const ASSET_FILES: [string, string, FontVariant][] = [
  ['Liberation Sans', 'liberationsans-regular.ttf', 'regular'],
  ['Liberation Sans', 'liberationsans-bold.ttf', 'bold'],
  ['Liberation Sans', 'liberationsans-italic.ttf', 'italic'],
  ['Liberation Sans', 'liberationsans-bolditalic.ttf', 'boldItalic'],
  ['Aptos', 'aptos-regular.ttf', 'regular'],
  ['Aptos', 'aptos-bold.ttf', 'bold'],
  ['Aptos', 'aptos-italic.ttf', 'italic'],
  ['Aptos', 'aptos-bolditalic.ttf', 'boldItalic'],
  ['Calibri', 'calibri.ttf', 'regular'],
  ['Calibri', 'calibrib.ttf', 'bold'],
  ['Calibri', 'calibrii.ttf', 'italic'],
  ['Calibri', 'calibriz.ttf', 'boldItalic'],
];

/** Nome do JSON de larguras de avanço de um arquivo de fonte (`liberationsans-bolditalic-advances.json`); o motor Rust usa o mesmo. */
export function advancesFile(family: string, variant: FontVariant): string {
  const prefix = family.toLowerCase().replace(/\s+/g, '');
  const suffix = variant === 'regular' ? '' : variant === 'boldItalic' ? '-bolditalic' : `-${variant}`;
  return `${prefix}${suffix}-advances.json`;
}
