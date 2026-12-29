// SPDX-License-Identifier: MPL-2.0
// The ribbon of universal-ui in a page. What everything is for is in index.d.ts.
import { start } from './engine.js';

export { ABI } from './tape.js';

let engine = null;

export function load(source) {
  if (!engine) {
    engine = start(source === undefined ? new URL('uui-web.wasm', import.meta.url) : source);
    // one that did not load may be asked for again
    engine.catch(() => { engine = null; });
  }
  return engine;
}
