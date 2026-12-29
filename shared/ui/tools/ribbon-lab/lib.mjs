// What the labs of the painted ribbon share: a server, a Chrome without a window, and how to find what is drawn. A tool that the
// engine paints has an element over it (the mirror for screen readers), with data-n; what is a DOM control has the data-a of always.
//
// Needs Playwright (it is not a dependency of this repository): NODE_PATH=<node_modules that has @playwright/test>, and Chrome.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };

/**
 * Serves `folders` one over the other: a file is of the first that has it, so a build in DEMO_OUT stands over the demo it is of.
 * The first one may be `{ port }`. `ask` is what a test changes: `block` (a RegExp of addresses that answer 404) and `policy` (the Content-Security-Policy of the pages).
 */
export async function serve(...folders) {
  const port = typeof folders[0] === 'object' ? folders.shift().port : 0;
  const ask = { block: null, policy: null };
  const server = createServer((request, answer) => {
    let { pathname } = new URL(request.url, 'http://x');
    if (pathname.endsWith('/')) pathname += 'index.html';
    pathname = decodeURIComponent(pathname);
    if (pathname === '/favicon.ico') { answer.writeHead(204).end(); return; } // Chrome asks for it by itself, once
    const file = ask.block?.test(pathname) ? undefined
      : folders.map((f) => path.resolve(path.join(f, pathname))).find((f) => folders.some((d) => f.startsWith(path.resolve(d))) && existsSync(f) && statSync(f).isFile());
    if (!file) { answer.writeHead(404).end(); return; }
    const type = path.extname(file);
    answer.writeHead(200, {
      'content-type': TYPES[type] ?? 'application/octet-stream', 'cache-control': 'no-store',
      ...(ask.policy && type === '.html' ? { 'content-security-policy': ask.policy } : {}),
    }).end(readFileSync(file));
  });
  await new Promise((ready) => server.listen(port, '127.0.0.1', ready));
  return { address: `http://127.0.0.1:${server.address().port}/`, ask, close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }) };
}

const browsers = new Map();
/** A Chrome whose display has a scale, as the system gives it: that of Playwright only makes the picture larger. */
export async function chrome(scale = 1, args = []) {
  const { chromium } = createRequire(import.meta.url)('@playwright/test');
  const key = `${scale} ${args}`;
  if (!browsers.has(key)) browsers.set(key, await chromium.launch({ channel: 'chrome', headless: true, args: [`--force-device-scale-factor=${scale}`, '--window-size=1280,900', '--hide-scrollbars', ...args] }));
  return browsers.get(key);
}
export async function closeAll() { for (const b of browsers.values()) await b.close(); browsers.clear(); }

/** Opens a page and gives the tools to use it. `host` is the selector of the component; its shadow root is searched. */
export async function open(address, { host, scale = 1, size = [1200, 760], context: options = {}, init, ready } = {}) {
  const browser = await chrome(scale);
  const context = await browser.newContext({ viewport: null, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  const errors = [], warnings = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); if (m.type() === 'error') errors.push(m.text()); });
  if (init) await page.addInitScript(init);
  /** Loads an address in the page: here again when the test does it, for what a component keeps from one visit to the next. */
  const load = async (address) => {
    await page.goto(address);
    await page.addStyleTag({ content: `html, body { width: ${size[0]}px !important; height: ${size[1]}px !important; }` });
    if (ready) await page.waitForFunction(ready, null, { timeout: 30000 });
  };
  await load(address);
  /** The drawing is of the next picture, and the elements over it may come 100 ms later (ribbon.js, TELL_EACH). */
  const settle = async (ms = 130) => {
    await page.evaluate(async (ms) => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      await new Promise((f) => setTimeout(f, ms));
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    }, ms);
  };
  /**
   * Where something is, in the viewport: `tab:<id>`, `name:<text>` (a line of the engine or a DOM control that is called so), or a
   * selector in the shadow root. The last one is taken, which is the one in front.
   */
  const at = (what) => page.evaluate(([host, what]) => {
    const root = document.querySelector(host).shadowRoot;
    const seen = (el) => { const r = el.getBoundingClientRect(), v = getComputedStyle(el).visibility; return r.width > 0 && r.height > 0 && v !== 'hidden'; };
    let found;
    if (what.startsWith('tab:')) found = [...root.querySelectorAll(`.uo-eng-strip [data-tab="${what.slice(4)}"]:not([role=tabpanel]), .uo-tabs [data-tab="${what.slice(4)}"]`)];
    else if (what.startsWith('name:')) {
      const name = what.slice(5);
      found = [...root.querySelectorAll('.uo-eng-strip [role], .uo-eng-layer [role], .uo-menu [role]')].filter((el) => {
        const own = el.getAttribute('aria-label') ?? (el.querySelector('.lb') ?? el).textContent;
        return own?.trim() === name && !/^(group|tabpanel|toolbar|menu)$/.test(el.getAttribute('role'));
      });
    } else found = [...root.querySelectorAll(what)];
    const el = found.filter(seen).pop();
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, [host, what]);
  const there = async (what) => {
    const r = await at(what);
    if (!r) throw new Error(`${what} is not to be seen`);
    return r;
  };
  return {
    page, context, errors, warnings, settle, at, there, load,
    async click(what, options) { const r = await there(what); await page.mouse.click(r.x, r.y, options); await settle(); },
    async hover(what) { const r = await there(what); await page.mouse.move(r.x, r.y); await settle(); },
    async press(...keys) { for (const k of keys) await page.keyboard.press(k); await settle(); },
    /** Runs a function in the page with the component. */
    run: (f, arg) => page.evaluate(`(${f})(document.querySelector(${JSON.stringify(host)}), ${JSON.stringify(arg) ?? 'undefined'})`),
    /** Is the ribbon the painted one, the DOM one, or is there none? */
    kind: () => page.evaluate((host) => { const r = document.querySelector(host).shadowRoot; return r.querySelector('.uo-eng') ? 'engine' : r.querySelector('.uo-ribbon') ? 'dom' : 'none'; }, host),
    shot: (file) => page.screenshot({ path: file, clip: { x: 0, y: 0, width: size[0], height: size[1] } }),
    close: () => context.close(),
  };
}

/** Runs in the page before its scripts: notes every font a canvas is given, so what paints the letters of the ribbon is known. */
export function noteFonts() {
  const { set, get } = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font');
  window.canvasFonts = [];
  Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', { get, set(font) { window.canvasFonts.push(font); set.call(this, font); } });
}
/** Runs in the page: the families of the letters under `roots`, each with one of its texts, written as in familiesOf. */
export function families(roots) {
  const plain = (f) => f.replace(/["']/g, '').replace(/\s*,\s*/g, ',');
  const found = {};
  for (const root of roots) for (const el of [root, ...root.querySelectorAll('*')]) {
    const said = el.matches('input:not([type=checkbox])') ? el.value || ' ' : [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).join('');
    if (said && !/^(STYLE|SCRIPT|OPTION)$/.test(el.tagName)) found[plain(getComputedStyle(el).fontFamily)] ??= said;
  }
  return found;
}

/** The families in what noteFonts noted. */
export const familiesOf = (fonts) => [...new Set(fonts.map((f) => f.replace(/^.*?px\s*/, '').replace(/["']/g, '').replace(/\s*,\s*/g, ',')))];

/** Runs the tests in order, each told in a line; `only` (LAB_ONLY) has a part of the names. Answers how many failed. */
export async function run(tests, only = process.env.LAB_ONLY) {
  let bad = 0, done = 0;
  for (const [name, f] of Object.entries(tests)) {
    if (only && !name.includes(only)) continue;
    done++;
    try { await f(); console.log(`ok   ${name}`); } catch (e) { bad++; console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n     ')}`); }
  }
  console.log(`${done - bad} ok, ${bad} failed`);
  return bad;
}
