/**
 * The worksheet functions in the formula language (Insert Function, the formula autocomplete) without the engine packages: the
 * catalogue is generated data (`function-names-data.ts`, written from the Rust calc catalogue by
 * `core/crates/uo-wasm/js/sheet-gen-function-names.mjs`; `tests/sheet_edit.test.mjs` checks it against the module), sorted here
 * as the TS `functionNames` sorts (`Intl.Collator` of the language).
 */
import { FUNCTION_CATALOG } from './function-names-data.js';

export interface FunctionName {
  readonly name: string;
  readonly canonical: string;
  readonly minArgs: number;
  readonly maxArgs: number;
}

const SORTED = new Map<string, FunctionName[]>();

/** The language of a tag as the calc resolves it (pt* → pt-BR, anything else en-US). */
function langOf(lang?: string): 'pt-BR' | 'en-US' {
  return lang && /^pt\b/i.test(lang) ? 'pt-BR' : 'en-US';
}

/** The functions in the language, in its alphabetical order (the TS `functionNames`). */
export function functionNames(lang?: string): FunctionName[] {
  const id = langOf(lang);
  let l = SORTED.get(id);
  if (!l) {
    const coll = new Intl.Collator(id);
    l = FUNCTION_CATALOG[id].map(([canonical, name, minArgs, maxArgs]) => ({ name, canonical, minArgs, maxArgs })).sort((a, b) => coll.compare(a.name, b.name));
    SORTED.set(id, l);
  }
  return l;
}

