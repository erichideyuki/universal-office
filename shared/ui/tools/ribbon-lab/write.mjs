// The painted ribbon in the whole <universal-write>, with a real document, in Chrome without a window.
//
//   DEMO_OUT=<dir> node write/packages/editor/demo/build.mjs        first: the demo, in a folder outside git
//   node shared/ui/tools/ribbon-lab/write.mjs <dir>                 the tests ([LAB_ONLY=<part of a name>])
//   node shared/ui/tools/ribbon-lab/write.mjs <dir> --shots <out>   pictures of the editor
//   node shared/ui/tools/ribbon-lab/write.mjs <dir> --serve 8791    to look at it: http://127.0.0.1:8791/?look=winui&theme=dark&form=toolbars
//
// Playwright by NODE_PATH, as in lib.mjs. The page made in <dir> opens the sample of the site by itself.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeAll, open, run, serve } from './lib.mjs';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const [dir, mode, value] = process.argv.slice(2);
if (!dir) throw new Error('write.mjs <the folder of DEMO_OUT>');

/** The page of the demo with the ribbon, the document, and what the address asks for. */
function makePage() {
  mkdirSync(join(dir, 'samples'), { recursive: true });
  cpSync(join(root, 'site/assets/samples/demo.docx'), join(dir, 'samples/demo.docx'));
  const page = readFileSync(join(root, 'write/packages/editor/demo/index.html'), 'utf8');
  const asked = `<script>
    // ?look=winui&form=toolbars&theme=dark&lang=pt&engine=dom: the look and the form stay, as when they are chosen in the View menu
    (() => {
      const asked = new URLSearchParams(location.search), wn = document.getElementById('wn');
      const keep = (name, value) => { if (value) localStorage.setItem('uw:write-ribbon:' + name, value); };
      keep('ribbonLook', asked.get('look')); keep('ribbonForm', asked.get('form'));
      for (const [name, to] of [['theme', 'theme'], ['lang', 'lang'], ['engine', 'ribbon-engine']]) if (asked.get(name)) wn.setAttribute(to, asked.get(name));
    })();
  </script>
  `;
  writeFileSync(join(dir, 'index.html'), page
    .replace('height: 100vh', 'height: 100%')
    .replace('storage-key="write-demo"', 'storage-key="write-ribbon" toolbar="ribbon" data-sample="./samples/demo.docx"')
    .replace('<script type="module"', () => `${asked}<script type="module"`));
}

const READY = () => {
  const wn = document.querySelector('universal-write');
  return !!wn?.shadowRoot?.querySelector('.uo-ribbon') && !!wn.shadowRoot.querySelector('.pages canvas') && document.title.startsWith('demo');
};

makePage();
const server = await serve({ port: mode === '--serve' ? +(value ?? 8791) : 0 }, dir);
const start = async (query = '', options = {}) => {
  const lab = await open(`${server.address}?${query}&lang=en&theme=light`, { host: 'universal-write', size: [1260, 780], ready: READY, ...options });
  await lab.settle(400);
  return lab;
};

// fonts of Word that are not in the repository: the demo asks for them and goes on with its own
const clean = (lab) => assert.deepEqual([...lab.errors.filter((e) => !/status of 404/.test(e)), ...lab.warnings], []);
/** How the engine tells a tool to a screen reader. */
const line = (lab, name) => lab.run((wn, name) => {
  const el = [...wn.shadowRoot.querySelectorAll('.uo-eng [role]')].find((e) => e.getAttribute('aria-label') === name);
  return el ? { on: (el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked')) === 'true', off: el.getAttribute('aria-disabled') === 'true' } : null;
}, name);
const layers = (lab) => lab.run((wn) => wn.shadowRoot.querySelectorAll('.uo-eng-layer > *').length);
const chosen = (lab) => lab.run((wn) => wn.shadowRoot.querySelector('.uo-eng-strip [role=tab][aria-selected=true]')?.dataset.tab);
const runProps = (lab) => lab.run((wn) => wn.getSelectionState().run);
/** Selects a text of the document, with the focus in it. */
const select = async (lab, text) => {
  await lab.run((wn, text) => { wn.focusEditor(); if (!wn.findNext(text)) throw new Error(`${text} is not in the document`); }, text);
  await lab.settle(200);
};
/** Chooses a look in the View menu. */
const look = async (lab, name) => {
  await lab.click('tab:view');
  await lab.click('name:Toolbar');
  await lab.click('name:Ribbon look');
  await lab.click(`name:${name}`);
  await lab.settle(300);
};
/** Puts the caret in the title of the document, with the pointer. */
const toTitle = async (lab) => {
  await lab.run((wn) => { wn.scrollTop = 0; });
  await lab.settle();
  const p = await rect(lab, '.page');
  await lab.page.mouse.click(p.left + 300, p.top + 115);
  await lab.settle(300);
};
/** Presses the button of a split tool: its arrow has the same name, and comes after it. */
const half = async (lab, name) => {
  const at = await lab.run((wn, name) => {
    const r = [...wn.shadowRoot.querySelectorAll('.uo-eng-strip [role]')].find((e) => e.getAttribute('aria-label') === name).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, name);
  await lab.page.mouse.click(...at);
  await lab.settle();
};
/** Presses the arrow beside a split tool. */
const arrow = async (lab, name) => {
  const at = await lab.run((wn, name) => {
    const all = [...wn.shadowRoot.querySelectorAll('.uo-eng-strip [role]')], i = all.findIndex((e) => e.getAttribute('aria-label') === name);
    const r = all.slice(i + 1).find((e) => e.getAttribute('aria-haspopup')).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, name);
  await lab.page.mouse.click(...at);
  await lab.settle();
};
/** The keyboard is in the document: what is typed is in its text. */
const typesInTheDocument = async (lab) => {
  await lab.page.keyboard.type('Zq9 ');
  await lab.settle(200);
  assert.match(await lab.run((wn) => wn.exportMarkdown('', { images: 'omit' })), /Zq9/);
};
const rect = (lab, what) => lab.run((wn, what) => { const e = what === 'host' ? wn : wn.shadowRoot.querySelector(what); const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }, what);

const tests = {
  async 'the ribbon is the painted one, and bold of its button is that of the document'() {
    const lab = await start();
    assert.equal(await lab.kind(), 'engine');
    await select(lab, 'typographic');
    assert.equal((await line(lab, 'Bold')).on, false);
    await lab.click('name:Bold');
    assert.equal((await runProps(lab)).bold, true);
    assert.equal((await line(lab, 'Bold')).on, true);
    await lab.press('Control+b');
    assert.equal((await line(lab, 'Bold')).on, false, 'the shortcut of the document too');
    await lab.press('ArrowRight');
    await typesInTheDocument(lab);
    clean(lab);
  },
  async 'the underline is shown pressed, and its menu changes it'() {
    const lab = await start();
    await select(lab, 'typographic');
    await half(lab, 'Underline');
    assert.ok((await runProps(lab)).underline);
    assert.equal((await line(lab, 'Underline')).on, true);
    await arrow(lab, 'Underline');
    assert.ok(await lab.at('.uo-menu') || await layers(lab) > 0, 'a menu is open');
    await lab.press('Escape');
    assert.equal(await lab.at('.uo-menu'), null);
    assert.equal(await layers(lab), 0);
    clean(lab);
  },
  async 'the colour of the font, from the grid of the DOM menu, goes to the text and to the button'() {
    const lab = await start();
    await select(lab, 'typographic');
    const before = (await runProps(lab)).color;
    await arrow(lab, 'Font color');
    await lab.click('.uo-menu .uo-colors button:nth-child(8)');
    assert.equal(await lab.at('.uo-menu'), null);
    assert.notDeepEqual((await runProps(lab)).color, before);
    await lab.press('ArrowRight');
    await typesInTheDocument(lab);
    clean(lab);
  },
  async 'a style from the gallery, and from the open gallery'() {
    const lab = await start();
    // a word selected takes the character half of a linked style, as in Word: here it is the paragraph of the caret
    await select(lab, 'typographic');
    await lab.press('ArrowRight');
    await lab.click('.uo-eng-strip .uo-gal-tile[data-id=NoSpacing]');
    assert.equal(await lab.run((wn) => wn.currentStyles().paragraph), 'NoSpacing');
    await lab.click('.uo-eng-strip .uo-gal-nav-btn:last-child');
    await lab.click('.uo-gal-pop .uo-gal-tile[data-id=Heading1]');
    assert.equal(await lab.run((wn) => wn.currentStyles().paragraph), 'Heading1');
    assert.equal(await lab.at('.uo-gal-pop'), null);
    clean(lab);
  },
  async 'the size and the font: typed, and chosen from the list'() {
    const lab = await start();
    await select(lab, 'typographic');
    await lab.click('.uo-eng-strip input', { clickCount: 3 });
    await lab.page.keyboard.type('33');
    await lab.press('Enter');
    assert.equal((await runProps(lab)).szHalfPt, 66);
    // Enter gives the keyboard back, and is one change
    await lab.press('Control+z');
    assert.notEqual((await runProps(lab)).szHalfPt, 66);
    await lab.press('Control+y', 'ArrowRight');
    await typesInTheDocument(lab);
    await lab.click('.uo-eng-strip [data-a="font:family"], .uo-eng-strip [data-a=font]');
    assert.ok(await lab.at('.uo-menu'), 'the list of the fonts');
    await lab.press('Escape');
    clean(lab);
  },
  async 'the grid of the table menu, and its tabs come and go with the caret'() {
    const lab = await start();
    await select(lab, 'typographic');
    await lab.press('ArrowRight');
    await lab.click('tab:insert');
    await lab.click('name:Table');
    assert.ok(await lab.at('.uo-menu'), 'the DOM menu with the grid');
    await lab.press('Escape');
    assert.equal(await lab.at('tab:table-layout'), null);
    await lab.run((wn) => wn.insertTable(2, 3));
    await lab.settle(300);
    assert.ok(await lab.at('tab:table-design') && await lab.at('tab:table-layout'));
    assert.equal(await chosen(lab), 'table-layout', 'the last of those that come, as in the DOM ribbon');
    await lab.click('tab:table-design');
    await lab.click('tab:table-layout');
    await lab.settle(200);
    // with a menu open the document changes: the menu goes, the tab stays
    const menu = await lab.at('name:Select');
    if (menu) { await lab.click('name:Select'); await lab.press('Escape'); }
    await toTitle(lab);
    assert.equal(await lab.at('tab:table-layout'), null);
    assert.equal(await chosen(lab), 'home', 'the first tab when the chosen one goes');
    clean(lab);
  },
  async 'a command of a drawn menu, by the keyboard, gives the keys back to the document'() {
    for (const [query, open] of [['', 'name:Change case'], ['form=toolbars', 'tab:insert']]) {
      const lab = await start(query);
      await select(lab, 'typographic');
      const tool = await lab.there(open);
      await lab.page.mouse.move(tool.x, tool.y);
      await lab.run((wn, what) => {
        const root = wn.shadowRoot, el = what.startsWith('tab:') ? root.querySelector(`.uo-eng-strip [data-tab="${what.slice(4)}"]`) : [...root.querySelectorAll('.uo-eng-strip [role]')].find((e) => e.getAttribute('aria-label') === what.slice(5));
        el.focus();
      }, open);
      await lab.settle();
      await lab.press('Enter', 'ArrowDown', 'ArrowDown', 'Enter');
      await lab.settle(300);
      assert.equal(await layers(lab), 0);
      await typesInTheDocument(lab);
      clean(lab);
    }
  },
  async 'toolbars: the menu of a tab has the table beside its entry, by the pointer and by the keyboard'() {
    const lab = await start('form=toolbars');
    await select(lab, 'typographic');
    await lab.click('tab:insert');
    await lab.hover('name:Table');
    await lab.settle(200);
    const entry = await lab.there('name:Table');
    assert.ok((await lab.there('.uo-menu')).left > entry.right - 10 && await layers(lab) === 1);
    // a press on the entry is not one outside
    await lab.click('name:Table');
    assert.ok(await lab.at('.uo-menu'));
    await lab.hover('name:Breaks');
    await lab.settle(200);
    assert.deepEqual([await lab.at('.uo-menu'), await layers(lab)], [null, 2], 'another entry has its own');
    await lab.press('Escape', 'Escape');
    await lab.run((wn) => wn.shadowRoot.querySelector('.uo-eng-strip [data-tab="insert"]').focus());
    await lab.press('Enter');
    for (let i = 0; i < 20 && !/Table/.test(await lab.run((wn) => wn.shadowRoot.activeElement?.textContent ?? '')); i++) await lab.press('ArrowDown');
    await lab.press('ArrowRight');
    await lab.settle(200);
    assert.ok(await lab.at('.uo-menu'));
    await lab.press('ArrowLeft');
    assert.deepEqual([await lab.at('.uo-menu'), await layers(lab)], [null, 1], 'one step back');
    await lab.press('ArrowRight');
    await lab.settle(200);
    await lab.click('.uo-menu > .uo-menu-item:not([aria-haspopup])');
    assert.deepEqual([await lab.at('.uo-menu'), await layers(lab)], [null, 0], 'what is chosen closes both');
  },
  async 'toolbars: Enter in a field of a menu applies it, closes the menus and gives the keys back to the document'() {
    for (const look of ['material', 'w9x']) {
      const lab = await start(`form=toolbars&look=${look}`);
      await select(lab, 'typographic');
      await lab.click('tab:layout');
      await lab.hover('name:Paragraph');
      await lab.settle(300);
      await lab.click('.uo-eng-layer [data-a="indent:left"] input', { clickCount: 3 });
      await lab.page.keyboard.type('2');
      await lab.press('Enter');
      await lab.settle(300);
      assert.deepEqual([await layers(lab), await lab.at('.uo-menu')], [0, null]);
      await lab.press('ArrowRight');
      await typesInTheDocument(lab);
      await select(lab, 'typographic');
      await lab.click('tab:home');
      await lab.click('name:Font');
      await lab.click('name:Font size');
      await lab.settle(300);
      await lab.click('.uo-eng-layer [data-a=size]', { clickCount: 3 });
      await lab.page.keyboard.type('31');
      await lab.press('Enter');
      await lab.settle(300);
      assert.deepEqual([(await runProps(lab)).szHalfPt, await layers(lab)], [62, 0]);
      await lab.press('ArrowRight');
      await lab.page.keyboard.type('Wq8 ');
      await lab.settle(200);
      assert.match(await lab.run((wn) => wn.exportMarkdown('', { images: 'omit' })), /Wq8/);
      clean(lab);
    }
  },
  async 'toolbars: going into a table and out of it leaves the text where it is'() {
    for (const [look, width] of [['material', 1366], ['w9x', 1000]]) {
      const lab = await start(`form=toolbars&look=${look}`, { size: [width, 700], context: { viewport: { width, height: 700 } } });
      await select(lab, 'typographic');
      await lab.press('ArrowRight');
      const at = () => lab.run((wn) => ({ page: wn.shadowRoot.querySelector('.page').getBoundingClientRect().top, strip: wn.shadowRoot.querySelector('.uo-eng-strip').getBoundingClientRect().height }));
      const before = await at();
      await lab.run((wn) => wn.insertTable(3, 3));
      await lab.settle(300);
      const inside = await at();
      assert.ok(inside.strip > before.strip, 'its toolbars came');
      assert.equal(inside.page, before.page, look);
      await lab.press('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp');
      await lab.settle(300);
      assert.deepEqual(await at(), before);
      // also when the document is not at its top, where a browser may do it by itself
      await lab.run((wn) => { wn.scrollTop = 40; });
      await lab.settle();
      const lower = await at();
      for (let i = 0; i < 8 && !await lab.run((wn) => wn.editingTableCell()); i++) await lab.press('ArrowDown');
      await lab.settle(300);
      assert.equal((await at()).page, lower.page, look);
      for (let i = 0; i < 8 && await lab.run((wn) => wn.editingTableCell()); i++) await lab.press('ArrowUp');
      await lab.settle(300);
      // with the caret at the top of what is seen, the text comes down as far as it has to
      await lab.run((wn) => { const top = (s) => wn.shadowRoot.querySelector(s).getBoundingClientRect(); wn.scrollTop += top('.proxy').top - top('.uw-topbar').bottom - 30; });
      await lab.settle();
      for (let i = 0; i < 8 && !await lab.run((wn) => wn.editingTableCell()); i++) await lab.press('ArrowDown');
      await lab.settle(300);
      assert.ok(await lab.run((wn) => wn.editingTableCell() && wn.shadowRoot.querySelector('.proxy').getBoundingClientRect().top >= wn.shadowRoot.querySelector('.uw-topbar').getBoundingClientRect().bottom), 'the caret is in sight');
      clean(lab);
    }
  },
  async 'toolbars: one that is let go where it was was not moved'() {
    const lab = await start('form=toolbars', { size: [1366, 768], context: { viewport: { width: 1366, height: 768 } } });
    const kept = () => lab.run(() => localStorage.getItem('uw:write-ribbon:ribbonPlaces'));
    for (const name of ['Move Editing', 'Move Clipboard', 'Move Styles']) {
      const h = await lab.there(`name:${name}`);
      await drag(lab, h, [h.x + 5, h.y + 2]);
      assert.equal(await kept(), null, name);
    }
    await drag(lab, await lab.there('name:Move Font'), [500, 300], [640, 520]);
    assert.match(await kept(), /loose=home%2Ffont/);
    clean(lab);
  },
  async 'a submenu stays while the pointer goes to its lower lines, over the entries below'() {
    for (const [query, tab, name] of [['', 'file', 'Download'], ['form=toolbars&look=w9x', 'file', 'Download'], ['form=toolbars', 'insert', 'Table']]) {
      const lab = await start(query);
      await lab.click(`tab:${tab}`);
      await lab.hover(`name:${name}`);
      await lab.settle(300);
      const count = () => lab.run((wn) => wn.shadowRoot.querySelectorAll('.uo-eng-layer > *, .uo-menu').length), open = await count();
      const from = await lab.there(`name:${name}`), to = await lab.run((wn) => { const r = [...wn.shadowRoot.querySelectorAll('.uo-eng-layer > *, .uo-menu')].pop().getBoundingClientRect(); return { x: r.x + 60, y: r.bottom - 14 }; });
      for (const ms of [12, 28]) {
        await lab.page.mouse.move(from.right - 40, from.y);
        await lab.settle(200);
        for (let i = 1; i <= 10; i++) {
          await lab.page.mouse.move(from.right - 40 + (to.x - from.right + 40) * i / 10, from.y + (to.y - from.y) * i / 10);
          await lab.page.waitForTimeout(ms);
        }
        await lab.settle();
        assert.ok(await count() >= open, `${query} ${name}, ${ms} ms`); // the last line may have its own
      }
      clean(lab);
    }
  },
  async 'toolbars: at first every tool is in sight, in as many rows as they need'() {
    for (const [width, rows] of [[1366, 2], [700, 3]]) {
      const lab = await start('form=toolbars', { size: [width, 768], context: { viewport: { width, height: 768 } } });
      const tops = [];
      for (const name of ['Move Clipboard', 'Move Font', 'Move Paragraph', 'Move Styles', 'Move Editing']) tops.push((await lab.there(`name:${name}`)).top);
      assert.equal(new Set(tops).size, rows, `${width}: ${tops}`);
      for (const name of ['Bold', 'Italic', 'Underline']) await lab.there(`name:${name}`);
      // where they are now is of this width, and is not kept
      assert.equal(await lab.run(() => localStorage.getItem('uw:write-ribbon:ribbonPlaces')), null);
      clean(lab);
    }
  },
  async 'the picture and the header have their tabs, also when they come under an open menu'() {
    const lab = await start();
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    await lab.run(async (wn, png) => { wn.focusEditor(); await wn.insertImage(new Uint8Array(png), 'png'); }, [...png]);
    await lab.settle(200);
    await lab.click('tab:file');
    assert.ok(await layers(lab) > 0);
    await lab.run((wn) => { const it = wn.selectionPaneItems().find((x) => x.kind === 'image'); wn.selectPaneItem(it.key); });
    await lab.settle(400);
    assert.ok(await lab.at('tab:image-tools'), 'Picture Format');
    await lab.press('Escape');
    if (await layers(lab)) await lab.press('Escape');
    assert.equal(await layers(lab), 0);
    await toTitle(lab);
    assert.equal(await lab.at('tab:image-tools'), null);
    await lab.run((wn) => wn.enterHeaderFooter('header'));
    await lab.settle(300);
    assert.equal(await chosen(lab), 'hf-tools');
    await lab.run((wn) => wn.exitHeaderFooter());
    await lab.settle(300);
    assert.equal(await lab.at('tab:hf-tools'), null);
    clean(lab);
  },
  async 'the number fields of Layout: the arrows, and a value typed'() {
    const lab = await start();
    await select(lab, 'typographic');
    await lab.click('tab:layout');
    const field = (id) => lab.run((wn, id) => wn.shadowRoot.querySelector(`.uo-eng-strip [data-a="${id}"]`)?.value ?? wn.shadowRoot.querySelector(`.uo-eng-strip [data-a="${id}"] input`)?.value, id);
    const input = '.uo-eng-strip .uo-spin[data-a="spacing:after"] input, .uo-eng-strip input[data-a="spacing:after"]';
    await lab.click(input, { clickCount: 3 });
    await lab.page.keyboard.type('18 pt');
    await lab.press('Enter');
    assert.equal(await field('spacing:after'), '18 pt');
    await lab.click('.uo-eng-strip .uo-spin[data-a="spacing:after"] .uo-spin-arrow:first-child');
    assert.equal(await field('spacing:after'), '24 pt');
    await lab.press('ArrowRight');
    await typesInTheDocument(lab);
    clean(lab);
  },
  async 'read view keeps only the row of the tabs, and print view gives the ribbon back'() {
    const lab = await start();
    const high = (await rect(lab, '.uo-eng-strip')).height;
    await lab.run((wn) => wn.setView('read'));
    await lab.settle(300);
    const low = (await rect(lab, '.uo-eng-strip')).height;
    assert.ok(low > 20 && low < high / 2, `${low} of ${high}`);
    assert.equal(await lab.at('.uo-eng-strip .uo-gal') && await lab.run((wn) => {
      const g = wn.shadowRoot.querySelector('.uo-eng-strip .uo-gal').getBoundingClientRect(), s = wn.shadowRoot.querySelector('.uo-eng-strip').getBoundingClientRect();
      return g.top < s.bottom;
    }), false, 'no field is in what is left');
    await lab.run((wn) => wn.setView('print'));
    await lab.settle(300);
    assert.equal((await rect(lab, '.uo-eng-strip')).height, high);
    clean(lab);
  },
  async 'Protected View has its bar below the ribbon, and the tools wait for its button'() {
    const lab = await start();
    await lab.run(async (wn) => wn.load(new Uint8Array(await (await fetch('./samples/demo.docx')).arrayBuffer()), 'auto', { protected: true }));
    await lab.settle(500);
    const strip = await rect(lab, '.uo-eng-strip'), bar = await rect(lab, '.uw-protbar');
    assert.ok(bar.height > 0 && bar.top >= strip.bottom - 1);
    assert.equal((await line(lab, 'Bold')).off, true);
    await lab.click('.uw-protbar .uo-pill');
    await lab.settle(300);
    assert.equal((await line(lab, 'Bold')).off, false);
    clean(lab);
  },
  async 'the ruler and the panes are placed below the bar in both forms'() {
    const lab = await start();
    await lab.click('tab:view');
    await lab.click('name:Ruler');
    await lab.click('name:Navigation Pane');
    await lab.settle(400);
    const below = async () => {
      const top = await rect(lab, '.uw-topbar'), host = await rect(lab, 'host');
      const pane = await rect(lab, '.uo-pane');
      assert.ok(Math.abs(pane.top - top.bottom) < 14, `the pane at ${pane.top}, the bar ends at ${top.bottom}`);
      assert.ok(pane.left >= host.left && pane.bottom <= host.bottom + 1);
      return top.bottom;
    };
    const ribbon = await below();
    await lab.run((wn) => wn.focusEditor());
    await lab.press('Control+F1');
    await lab.settle(300);
    const toolbars = await below();
    assert.ok(toolbars < ribbon - 20, `${toolbars} and ${ribbon}`);
    clean(lab);
  },
  async 'a toolbar loose over the document works, and is there again after the page is loaded'() {
    const lab = await start('form=toolbars');
    await drag(lab, await lab.there('name:Move Font'), [500, 300], [640, 520]);
    const bold = await lab.there('name:Bold');
    assert.ok(bold.top > 400, `loose at ${bold.top}`);
    await select(lab, 'typographic');
    await lab.click('name:Bold');
    assert.equal((await runProps(lab)).bold, true);
    await lab.press('ArrowRight');
    await typesInTheDocument(lab);
    await lab.load(`${server.address}?lang=en&theme=light`);
    await lab.settle(400);
    const again = await lab.there('name:Bold');
    assert.ok(Math.abs(again.top - bold.top) < 3 && Math.abs(again.left - bold.left) < 3, JSON.stringify([bold, again]));
    clean(lab);
  },
  async 'the View menu changes the look and the form, and goes to the compact bar and back'() {
    const lab = await start();
    await look(lab, 'Windows 95 style');
    assert.equal(await lab.run((wn) => getComputedStyle(wn.shadowRoot.querySelector('.uo-eng')).backgroundColor), 'rgb(192, 192, 192)');
    // 3.11 has white windows and grey bars: the title row is of the bar, and the status bar stays that of the window
    await look(lab, 'Windows 3.11 style');
    assert.deepEqual(await lab.run((wn) => ['.uo-eng', '.uw-bottombar'].map((s) => getComputedStyle(wn.shadowRoot.querySelector(s)).backgroundColor)), ['rgb(192, 192, 192)', 'rgb(255, 255, 255)']);
    await look(lab, 'Material');
    await lab.click('name:Toolbar');
    await lab.click('name:Compact toolbar');
    await lab.settle(300);
    assert.equal(await lab.kind(), 'none');
    assert.equal(await layers(lab), 0);
    await lab.run((wn) => wn.setAttribute('toolbar', 'ribbon'));
    await lab.settle(400);
    assert.equal(await lab.kind(), 'engine');
    clean(lab);
  },
  async 'the attribute ribbon-look commands what is stored, and the menu changes it'() {
    const lab = await start('look=winui');
    const bar = () => lab.run((wn) => getComputedStyle(wn.shadowRoot.querySelector('.uo-eng')).backgroundColor);
    await lab.run((wn) => wn.setAttribute('ribbon-look', 'w9x'));
    await lab.settle(300);
    assert.equal(await bar(), 'rgb(192, 192, 192)');
    await look(lab, 'Windows (WinUI)');
    assert.equal(await lab.run((wn) => wn.getAttribute('ribbon-look')), 'winui');
    assert.notEqual(await bar(), 'rgb(192, 192, 192)');
    clean(lab);
  },
  async 'the policy of the host, its hidden commands, a plugin, a notice and another language'() {
    const lab = await start();
    const count = () => lab.run((wn) => wn.shadowRoot.querySelectorAll('.uo-eng-strip [data-n]').length);
    const all = await count();
    await lab.run((wn) => { wn.setAttribute('formatting-policy', 'template-document'); });
    await lab.settle(500);
    assert.equal(await lab.kind(), 'engine');
    assert.ok(await count() < all, 'fewer tools');
    assert.equal(await line(lab, 'Superscript'), null);
    assert.ok(await line(lab, 'Bold'));
    await lab.run((wn) => { wn.removeAttribute('formatting-policy'); wn.hiddenCommands = ['bold']; });
    await lab.settle(500);
    assert.equal(await line(lab, 'Bold'), null);
    await lab.run((wn) => {
      wn.hiddenCommands = [];
      wn.use({ id: 'lab', toolbar: () => ({ commands: [{ id: 'lab:go', label: { en: 'Go there', pt: 'Ir' }, icon: 'link', run: () => { window.went = true; } }],
        ribbon: { tabs: [{ id: 'lab', label: { en: 'Lab', pt: 'Lab' }, groups: [{ id: 'g', label: { en: 'Group', pt: 'Grupo' }, icon: 'link', prio: 1, cells: [{ cmd: 'lab:go', size: 'large' }] }] }] } }) });
      const n = document.createElement('div'); n.textContent = 'A notice of the host'; wn.setNotice(n, { tone: 'warning' });
    });
    await lab.settle(500);
    await lab.click('tab:lab');
    if (process.env.LAB_SEE) await lab.shot(process.env.LAB_SEE);
    await lab.click('name:Go there');
    assert.equal(await lab.page.evaluate(() => window.went), true);
    assert.ok((await rect(lab, '.uo-notice')).height > 0);
    await lab.run((wn) => wn.setAttribute('lang', 'pt'));
    await lab.settle(500);
    assert.ok(await line(lab, 'Negrito'));
    assert.ok((await rect(lab, '.uo-notice')).height > 0, 'the notice stays');
    clean(lab);
  },
  async 'narrow: a group closes to a button, and its panel has its tools'() {
    const lab = await start('', { size: [560, 780] });
    assert.equal(await lab.kind(), 'engine');
    await lab.click('name:Font');
    assert.ok(await layers(lab) > 0, 'the panel of the group');
    await lab.click('name:Italic');
    await lab.settle();
    clean(lab);
  },
  async 'in a low window a long menu stays inside and its last entry is reached'() {
    const lab = await start('', { size: [1260, 420], context: { viewport: { width: 1260, height: 420 } } });
    await lab.click('tab:file');
    await lab.press('End');
    await lab.settle(200);
    const menu = await rect(lab, '.uo-eng-layer > *'), last = await lab.there('name:Autosave');
    assert.ok(menu.bottom <= 421 && last.bottom <= 421, JSON.stringify([menu, last]));
    clean(lab);
  },
  async 'ribbon-engine="dom", and the module blocked: the DOM ribbon'() {
    const asked = await start('engine=dom');
    assert.equal(await asked.kind(), 'dom');
    await asked.run((wn) => wn.removeAttribute('ribbon-engine'));
    await asked.settle(500);
    assert.equal(await asked.kind(), 'engine', 'the attribute is observed');
    server.ask.block = /uui-web/;
    const blocked = await start().finally(() => { server.ask.block = null; });
    assert.equal(await blocked.kind(), 'dom');
    await blocked.click('.uo-ribbon [data-a=bold]');
  },
  async 'typing costs the same as with the DOM ribbon'() {
    const cost = async (query) => {
      const lab = await start(query);
      await select(lab, 'typographic');
      await lab.press('ArrowRight');
      const session = await lab.context.newCDPSession(lab.page);
      await session.send('Performance.enable');
      const read = async () => Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
      const type = async (text) => { for (const c of text) { await lab.page.keyboard.type(c); await lab.page.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)))); } };
      await type('warm up the engine ');
      const a = await read(), text = 'the quick brown fox jumps over the lazy dog ';
      await type(text);
      const b = await read();
      const ms = (name) => +((b[name] - a[name]) * 1000 / text.length).toFixed(2);
      const r = { kind: await lab.kind(), task: ms('TaskDuration'), script: ms('ScriptDuration'), layout: ms('LayoutDuration'), style: ms('RecalcStyleDuration') };
      await lab.close();
      return r;
    };
    const rounds = { engine: [], dom: [] };
    for (let i = 0; i < 3; i++) for (const k of ['engine', 'dom']) rounds[k].push(await cost(k === 'dom' ? 'engine=dom' : ''));
    const best = (k) => rounds[k].sort((x, y) => x.task - y.task)[1];
    const [engine, dom] = [best('engine'), best('dom')];
    console.log(`     ms for a key, middle of 3: engine ${JSON.stringify(engine)}, DOM ${JSON.stringify(dom)}`);
    assert.ok(engine.task < dom.task * 1.5 + 2, 'the engine is much slower');
  },
};

if (mode === '--serve') {
  console.log(server.address);
} else if (mode === '--shots') {
  mkdirSync(value, { recursive: true });
  await shots(value);
  await closeAll();
  await server.close();
} else {
  const bad = await run(tests);
  await closeAll();
  await server.close();
  process.exitCode = bad ? 1 : 0;
}

/** Drags with the main button, in the steps a hand would make. */
async function drag(lab, from, ...through) {
  await lab.page.mouse.move(from.x, from.y);
  await lab.page.mouse.down();
  for (const [x, y] of through) await lab.page.mouse.move(x, y, { steps: 8 });
  await lab.page.mouse.up();
  await lab.settle();
}

async function shots(out) {
  const picture = async (name, query, act) => {
    if (process.env.LAB_ONLY && !name.includes(process.env.LAB_ONLY)) return;
    const lab = await start(query);
    if (act) await act(lab);
    await lab.shot(join(out, `write-${name}.png`));
    const said = [...lab.errors, ...lab.warnings];
    console.log(name, await lab.kind(), said.length ? said : '');
    await lab.close();
  };
  const loose = async (lab) => drag(lab, await lab.there('name:Move Font'), [500, 300], [640, 520]);
  await picture('material-light', 'look=material');
  await picture('winui-light', 'look=winui');
  await picture('material-dark', 'look=material&theme=dark');
  await picture('winui-dark', 'look=winui&theme=dark');
  await picture('material-toolbars', 'look=material&form=toolbars', loose);
  await picture('winui-toolbars', 'look=winui&form=toolbars', loose);
  await picture('material-menu', 'look=material', async (lab) => { await lab.click('tab:file'); await lab.hover('name:Download'); await lab.settle(500); });
  await picture('winui-menu', 'look=winui', async (lab) => { await lab.click('tab:file'); await lab.hover('name:Download'); await lab.settle(500); });
  await picture('material-gallery', 'look=material', async (lab) => { await lab.click('.uo-gal-nav-btn:last-child'); await lab.settle(400); });
  await picture('winui-gallery', 'look=winui', async (lab) => { await lab.click('.uo-gal-nav-btn:last-child'); await lab.settle(400); });
  for (const look of ['material-dense', 'w10', '7-like', 'xp-like', 'w9x', 'w311', 'macos', 'ios']) await picture(`look-${look}`, `look=${look}`);
  await picture('winui-insert', 'look=winui', (lab) => lab.click('tab:insert'));
  await picture('material-table-pt', 'look=material&lang=pt', async (lab) => { await select(lab, 'typographic'); await lab.run((wn) => wn.insertTable(3, 3)); await lab.settle(300); await lab.click('tab:table-design'); });
  await picture('material-view-looks', 'look=material', async (lab) => { await lab.click('tab:view'); await lab.click('name:Toolbar'); await lab.click('name:Ribbon look'); await lab.settle(500); });
}
