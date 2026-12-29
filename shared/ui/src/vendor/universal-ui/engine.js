// SPDX-License-Identifier: MPL-2.0
// The module uui-web.wasm: loads it, gives it what it imports, and is the only one that calls it.
import { ABI, menu } from './tape.js';
import { createText } from './text.js';
import { Ribbon } from './ribbon.js';

const ICON = 0xe000, LAST_ICON = 0xf8ff; // the characters of the icons

/** An error of the app, or of something that goes on without it: told to the page, as any that nobody caught. */
export function report(why) {
  if (typeof reportError === 'function') reportError(why);
  else setTimeout(() => { throw why; });
}

async function instantiate(source, imports) {
  let bytes = source;
  if (typeof source === 'string' || source instanceof URL) {
    const answer = await fetch(source);
    if (!answer.ok) throw new Error('uui: ' + source + ' answered ' + answer.status);
    // with anything after the type, as a set of characters, the browser refuses to read it as it comes
    if ((answer.headers.get('content-type') || '').trim().toLowerCase() === 'application/wasm') return (await WebAssembly.instantiateStreaming(answer, imports)).instance.exports;
    bytes = await answer.arrayBuffer();
  }
  return (await WebAssembly.instantiate(bytes, imports)).instance.exports;
}

/** Starts an engine. `make` gives the functions of the module, from its source and what it imports. */
export async function start(source, make = instantiate) {
  const engine = new Engine();
  engine.begin(await make(source, engine.imports));
  return engine;
}

export class Engine {
  constructor() {
    this.dead = false;
    this.themes = [];
    this.ex = null;
    this.busy = false; // the module is running
    this.views = new Map(); // the ribbons, by their number
    this.heirs = new Set(); // who is told when it dies
    this.canvas = null; // the one being painted
    this.menu = null; // the last menu the app gave
    this.icons = new Map(); // the number of each icon, by its path
    this.paths = [];
    this.beating = 0;
    this.utf8 = new TextDecoder();
    this.text = createText(() => this.ex.memory, (code) => this.paths[code - ICON]);
    this.imports = {
      text: this.text.functions,
      page: {
        put: (at, x, y, width, height) => {
          this.canvas.putImageData(new ImageData(new Uint8ClampedArray(this.ex.memory.buffer, at, width * height * 4), width, height), x, y);
        },
      },
      app: {
        ask: (id, place) => {
          this.menu = null;
          // An error of the app here would break the module: then the app opens its own menu, as when it has none for us.
          try {
            const view = this.views.get(id), lines = view && view.options.ask(place >>> 0);
            if (lines) this.menu = menu(lines, view.icon);
          } catch (why) {
            report(why);
          }
          return this.menu ? this.menu.length : -1;
        },
        take: (at) => new Uint8Array(this.ex.memory.buffer, at, this.menu.length).set(this.menu),
      },
    };
  }

  begin(ex) {
    this.ex = ex;
    const abi = this.call('uui_abi');
    if (abi !== ABI) throw new Error('uui: the module has version ' + abi + ' of the contract, and this package version ' + ABI);
    this.themes = this.json('uui_themes') || [];
  }

  /** Every call of the module. After an exception in one there is no other: they do nothing and answer 0. */
  call(name, ...values) {
    if (this.dead) return 0;
    if (this.busy) throw new Error('uui: ' + name + ' was called from inside a call of the module');
    this.busy = true;
    try {
      return this.ex[name](...values);
    } catch (why) {
      this.die(why);
      return 0;
    } finally {
      this.busy = false;
    }
  }

  die(why) {
    this.dead = true;
    for (const view of this.views.values()) view.died();
    for (const f of this.heirs) this.tell(f, why);
  }

  tell(f, ...values) {
    try {
      f(...values);
    } catch (why) {
      report(why);
    }
  }

  onDead(f) {
    this.heirs.add(f);
    return () => { this.heirs.delete(f); };
  }

  /** The text a call answered with, by its length. */
  read(len) {
    const at = len > 0 ? this.call('uui_out') : 0; // before the buffer: a call may make the memory grow, which leaves the old one empty
    return at ? this.utf8.decode(new Uint8Array(this.ex.memory.buffer, at, len)) : '';
  }

  json(name, ...values) {
    const text = this.read(this.call(name, ...values));
    return text ? JSON.parse(text) : null;
  }

  /** Puts a text or a tape where the next call finds it. */
  give(what) {
    const bytes = typeof what === 'string' ? new TextEncoder().encode(what) : what, at = this.call('uui_input', bytes.length);
    if (at) new Uint8Array(this.ex.memory.buffer, at, bytes.length).set(bytes);
  }

  /** The character of an icon, by its path; 0 when there is none, or no more numbers. */
  iconOf(path) {
    if (!path) return 0;
    let code = this.icons.get(path);
    if (!code) {
      code = ICON + this.paths.length;
      if (code > LAST_ICON) return 0;
      this.paths.push(path);
      this.icons.set(path, code);
    }
    return code;
  }

  themeOf(id) {
    const at = this.themes.findIndex((t) => t.id === id);
    if (at < 0) throw new RangeError('uui: there is no theme ' + id);
    return at;
  }

  createRibbon(options) {
    if (this.dead) throw new Error('uui: the module stopped');
    return new Ribbon(this, options);
  }

  fontsChanged() {
    if (this.dead) return;
    this.text.forget();
    for (const view of Array.from(this.views.values())) view.fonts();
  }

  /** Has the canvas get what `uui_paint` gives. */
  paint(canvas, id, surface, whole) {
    this.canvas = canvas.getContext('2d');
    this.call('uui_paint', id, surface, whole ? 1 : 0);
    this.canvas = null;
  }

  // The module says which ribbons are painted in each picture of the browser: they share the time there is, and what moves leaves
  // half of it to the page.
  beat() {
    if (!this.beating && this.call('uui_request', performance.now())) this.beating = requestAnimationFrame(() => this.picture());
  }

  picture() {
    this.beating = 0;
    if (this.call('uui_picture', performance.now())) {
      for (let id = this.call('uui_next'); id >= 0 && !this.dead; id = this.call('uui_next')) {
        const view = this.views.get(id);
        if (view) view.picture();
      }
      this.call('uui_end', performance.now());
    }
    this.beat();
  }
}
