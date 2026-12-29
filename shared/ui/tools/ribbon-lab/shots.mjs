// Pictures of the painted ribbon in the three editors: one for each editor, form and look, for somebody to look at. They pass or
// fail nothing: what the labs beside this one test is behaviour.
//
//   for each of write, sheet and slides:  DEMO_OUT=<folder>/write node write/packages/editor/demo/build.mjs
//   NODE_PATH=<node_modules with @playwright/test> node shared/ui/tools/ribbon-lab/shots.mjs <folder> <pictures>
//   … shots.mjs <folder> --table                                what the engine weighs in each editor, as a table for a document
//   LAB_ONLY=<part of a name>   only those, as in LAB_ONLY=write-w311        LAB_LANG=pt   the language (en)
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from '../../../../tools/lib/engine-wasm.mjs';
import { closeAll, open as openPage, serve } from './lib.mjs';

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error('usage: shots.mjs <folder with write, sheet and slides> <folder of the pictures> | --table'); process.exit(2); }
const SIZE = [1440, 860];
/** The looks, each with its dark form if it has one. */
const LOOKS = ['material', 'material dark', 'material-dense', 'winui', 'winui dark', 'w10', '7-like', 'xp-like', 'w9x', 'w311', 'macos', 'macos dark', 'ios', 'ios dark'];
/** The page of each demo, the prefix of what the component keeps, and when its document is on the screen. */
const EDITORS = {
  write: {
    tag: 'universal-write', keeps: 'uw', page: 'write/packages/editor/demo', attributes: { 'data-sample': './samples/demo.docx' },
    prepare: (dir) => { mkdirSync(path.join(dir, 'samples'), { recursive: true }); copyFileSync(path.join(ROOT, 'site/assets/samples/demo.docx'), path.join(dir, 'samples/demo.docx')); },
    ready: () => document.title.startsWith('demo') && !!document.querySelector('universal-write').shadowRoot.querySelector('.pages canvas'),
  },
  sheet: { tag: 'universal-sheet', keeps: 'us', page: 'sheet/packages/sheet/demo', beside: 'sheet', ready: () => document.querySelector('universal-sheet').getSheetNames().length > 1 },
  slides: { tag: 'universal-slides', keeps: 'us', page: 'slides/packages/slides/demo', beside: 'slides', ready: () => document.querySelector('universal-slides').getSlideCount() > 1 },
};

/** Runs in the page before its scripts: what is asked of the component is there when it comes. */
function before({ tag, keeps, attributes, prefs }) {
  for (const [k, v] of Object.entries(prefs)) localStorage.setItem(`${keeps}:shots:${k}`, v);
  new MutationObserver((_, watch) => {
    const el = document.querySelector(tag);
    if (!el) return;
    watch.disconnect();
    for (const [k, v] of Object.entries({ ...attributes, 'storage-key': 'shots', toolbar: 'ribbon' })) el.setAttribute(k, v);
  }).observe(document, { childList: true, subtree: true });
  // for the table: when the module was asked for, when its first picture was there, and its memory
  const seen = window.uuiSeen = {};
  const real = WebAssembly.instantiateStreaming;
  WebAssembly.instantiateStreaming = async (...a) => {
    const made = await real(...a);
    if (made.instance.exports.uui_abi) seen.memory = made.instance.exports.memory;
    return made;
  };
  const look = () => {
    if (document.querySelector(tag)?.shadowRoot?.querySelector('.uo-eng-strip canvas')) seen.picture = performance.now();
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

async function open(site, { tag, keeps, attributes = {}, ready }, { look = 'material', form = 'ribbon' } = {}) {
  const [theme, dark] = look.split(' '), told = { tag, keeps, attributes: { ...attributes, 'ribbon-look': theme, theme: dark ? 'dark' : 'light', lang: process.env.LAB_LANG ?? 'en' }, prefs: { ribbonForm: form } };
  const t = await openPage(site.address, { host: tag, size: SIZE, context: { viewport: { width: SIZE[0], height: SIZE[1] } }, init: `(${before})(${JSON.stringify(told)})`, ready: `!!document.querySelector('${tag}')?.shadowRoot?.querySelector('.uo-eng') && (${ready})()` });
  await t.page.addStyleTag({ content: `${tag} { height: 100% !important; }` });
  await t.settle(600);
  return t;
}

async function pictures(site, name, editor) {
  mkdirSync(to, { recursive: true });
  for (const look of LOOKS) for (const form of ['ribbon', 'toolbars']) {
    const file = `${name}-${look.replace(' ', '-')}-${form}.png`;
    if (process.env.LAB_ONLY && !file.includes(process.env.LAB_ONLY)) continue;
    const t = await open(site, editor, { look, form });
    await t.shot(path.join(to, file));
    const said = [...t.errors, ...t.warnings].filter((e) => !e.includes('404'));
    console.log(file, await t.kind(), said.length ? said : '');
    await t.close();
  }
}

/** The middle of five: from asking for the module to its first picture, with nothing in the cache of the browser, and its memory then. */
async function weigh(site, name, editor) {
  const all = [];
  for (let i = 0; i < 5; i++) {
    const t = await open(site, editor);
    all.push(await t.page.evaluate(() => {
      const { startTime, responseEnd } = performance.getEntriesByType('resource').find((r) => r.name.endsWith('uui-web.wasm'));
      return { load: responseEnd - startTime, picture: window.uuiSeen.picture - startTime, memory: window.uuiSeen.memory.buffer.byteLength / 1048576 };
    }));
    await t.close();
  }
  const { load, picture, memory } = all.sort((a, b) => a.picture - b.picture)[2];
  console.log(`| ${name} | ${load.toFixed(0)} ms | ${picture.toFixed(0)} ms | ${memory.toFixed(1)} MB |`);
}

if (to === '--table') {
  const wasm = readFileSync(path.join(ROOT, 'shared/ui/src/vendor/universal-ui/uui-web.wasm'));
  console.log(`uui-web.wasm: ${(wasm.length / 1024).toFixed(0)} KB, ${(gzipSync(wasm, { level: 9 }).length / 1024).toFixed(0)} KB with gzip\n\n| editor | module here | first picture | memory of the module |\n|---|---|---|---|`);
}
try {
  for (const [name, editor] of Object.entries(EDITORS)) {
    const dir = path.join(from, name);
    if (!existsSync(path.join(dir, 'bundle.js'))) { console.log(`${name}: no build in ${dir}`); continue; }
    editor.prepare?.(dir);
    const site = await serve(...[dir, path.join(ROOT, editor.page), editor.beside && path.join(ROOT, editor.beside)].filter(Boolean));
    try { await (to === '--table' ? weigh : pictures)(site, name, editor); } finally { await site.close(); }
  }
} finally { await closeAll(); }
