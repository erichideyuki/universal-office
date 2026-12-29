// The ribbon painted by universal-ui in the real <universal-sheet>, with a workbook of the repository.
//
//   DEMO_OUT=<folder> node sheet/packages/sheet/demo/build.mjs                                          the build, apart from that of the demo
//   NODE_PATH=<node_modules with @playwright/test> node shared/ui/tools/ribbon-lab/sheet.mjs <folder>   the tests
//   … sheet.mjs <folder> --shots <folder>                                                               pictures, to be looked at
//   … sheet.mjs <folder> --cost                                                                         the cost of a refresh of the bar, engine and DOM
//   LAB_ONLY=<part of a name>   only those tests
//
// Without a folder it is the build of the demo itself (npm run build:demo in sheet/packages/sheet).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../../../tools/lib/engine-wasm.mjs';
import { closeAll, open as openPage, run, serve } from './lib.mjs';

const demo = path.join(ROOT, 'sheet/packages/sheet/demo');
const args = process.argv.slice(2);
const out = args[0] && !args[0].startsWith('--') ? path.resolve(args.shift()) : demo;
/** The policy of the editor pages of the desktop app (desktop/main.cjs, EDITOR_CSP). */
const DESKTOP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'";

/** Runs in the page before its scripts: the attributes and the preferences are there when the component comes. */
function before({ attributes, prefs }) {
  for (const [k, v] of Object.entries(prefs)) if (localStorage.getItem(`us:lab:${k}`) === null) localStorage.setItem(`us:lab:${k}`, v);
  new MutationObserver((_, watch) => {
    const us = document.querySelector('universal-sheet');
    if (!us) return;
    watch.disconnect();
    us.setAttribute('storage-key', 'lab');
    for (const [k, v] of Object.entries(attributes)) if (v === null) us.removeAttribute(k); else us.setAttribute(k, v);
  }).observe(document, { childList: true, subtree: true });
}

const site = await serve(out, demo, path.join(ROOT, 'sheet'));
const SIZE = [1440, 860];
/** `attributes` go in the component (null takes one away), `prefs` in what it remembers. */
async function open(attributes = {}, prefs = {}, { size = SIZE, ...more } = {}) {
  const t = await openPage(site.address, {
    host: 'universal-sheet', size, context: { viewport: { width: size[0], height: size[1] } },
    init: `(${before})(${JSON.stringify({ attributes: { toolbar: 'ribbon', lang: 'en', theme: 'light', ...attributes }, prefs })})`,
    ready: () => { const us = document.querySelector('universal-sheet'); return !!us?.shadowRoot?.querySelector('.us-topbar .uo-bar') && us.getSheetNames().length > 1; },
    ...more,
  });
  await t.settle(300);
  return Object.assign(t, {
    format: () => t.run((us) => us.getCellFormat()),
    select: async (ref) => { await t.run((us, ref) => { us.selectRange(ref); us.focus(); }, ref); await t.settle(); },
    /** Where the keys go: '' is the grid. */
    focus: () => t.run((us) => { const a = us.shadowRoot.activeElement; return !a || a.closest('.us-grid') ? '' : a.dataset.a || a.className || a.tagName; }),
    /** The two halves of a split tool have the same name: the one that runs, and the one that opens. */
    main: (name) => t.click(`.uo-eng-strip [role=button][aria-label="${name}"]:not([aria-haspopup])`),
    arrow: (name) => t.click(`.uo-eng-strip [role=button][aria-label="${name}"][aria-haspopup]`),
    /** What the engine tells a screen reader of a tool. */
    line: (name) => t.run((us, name) => {
      const el = [...us.shadowRoot.querySelectorAll('.uo-eng [role], .uo-eng-layer [role]')].find((e) => e.getAttribute('aria-label') === name);
      return el ? { pressed: el.getAttribute('aria-pressed'), disabled: el.getAttribute('aria-disabled') === 'true' } : null;
    }, name),
    surfaces: () => t.run((us) => us.shadowRoot.querySelectorAll('.uo-eng-layer > *').length),
    box: (selector) => t.run((us, s) => { const r = us.shadowRoot.querySelector(s).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; }, selector),
    waitFor: (f) => t.page.waitForFunction(f, null, { timeout: 15000 }),
    /** Takes a toolbar by its handle to a place over the grid. */
    async carry(name, x, y) {
      const h = await t.there(`name:Move ${name}`).catch(() => t.there(`name:Mover ${name}`));
      await t.page.mouse.move(h.x, h.y);
      await t.page.mouse.down();
      await t.page.mouse.move((h.x + x) / 2, (h.y + y) / 2, { steps: 6 });
      await t.page.mouse.move(x, y, { steps: 6 });
      await t.page.mouse.up();
      await t.settle();
    },
  });
}

/** Nothing was told in the console, but the files a checkout may not have (a font of the system, the icon of the page). */
const clean = (t) => assert.deepEqual([...t.errors, ...t.warnings].filter((e) => !e.includes('404')), []);

const tests = {
  async 'the ribbon is painted, the formula bar is below it and the grid has the rest'() {
    const t = await open();
    assert.equal(await t.kind(), 'engine');
    const bar = await t.box('.uo-eng'), formula = await t.box('.us-formula'), grid = await t.box('.us-grid'), bottom = await t.box('.us-bottombar');
    assert.ok(Math.abs(bar.bottom - formula.top) < 1 && formula.bottom <= grid.top + 1 && Math.abs(grid.bottom - bottom.top) < 1, JSON.stringify([bar, formula, grid, bottom]));
    assert.equal(await t.run((us) => us.shadowRoot.querySelectorAll('.uo-eng-strip [role=tab]').length), 9);
    clean(t);
  },
  async 'Bold: once, pressed in the bar, by its shortcut too, and the keys are of the grid'() {
    const t = await open();
    await t.select('D5');
    await t.click('name:Bold');
    assert.equal((await t.format()).bold, true);
    assert.equal((await t.line('Bold')).pressed, 'true');
    assert.equal(await t.focus(), '');
    await t.press('Control+b');
    assert.equal((await t.format()).bold, false);
    assert.equal((await t.line('Bold')).pressed, 'false');
    await t.page.keyboard.type('12');
    await t.press('Enter');
    await t.select('D5');
    assert.equal(await t.run((us) => us.shadowRoot.querySelector('.us-fx').value), '12');
    clean(t);
  },
  async 'the bar follows the cell: what is on, the font, the size and the format of the number'() {
    const t = await open();
    await t.select('A1');
    assert.equal((await t.line('Bold')).pressed, 'true');
    await t.select('B4');
    assert.equal((await t.line('Bold')).pressed, 'false');
    assert.equal(await t.run((us) => us.shadowRoot.querySelector('.uo-eng-strip [data-a=size]').value), String((await t.format()).fontSize));
    assert.equal(await t.run((us) => us.shadowRoot.querySelector('.uo-eng-strip [data-a=numfmt]').textContent.trim()), 'General');
    clean(t);
  },
  async 'Borders: the button draws, and its arrow has a drawn menu, with the colours of the DOM beside their entry'() {
    const t = await open();
    await t.select('D5');
    await t.main('Bottom border');
    assert.ok(await t.run((us) => us.canUndo()));
    await t.arrow('Bottom border');
    assert.deepEqual([await t.surfaces(), await t.at('.uo-menu')], [1, null], 'drawn, though one of its submenus is of the DOM');
    await t.hover('name:Line color');
    await t.settle(200);
    const grid = await t.there('.uo-menu .uo-colors'), entry = await t.there('name:Line color');
    assert.ok(grid.left > entry.left + 100 && await t.surfaces() === 1, 'beside the entry, and the menu stays');
    await t.click('.uo-menu .uo-colors button:nth-child(5)');
    assert.deepEqual([await t.surfaces(), await t.at('.uo-menu')], [0, null], 'a colour closes both');
    await t.arrow('Bottom border');
    await t.click('name:All borders');
    assert.deepEqual([await t.surfaces(), await t.at('.uo-menu')], [0, null]);
    assert.equal(await t.focus(), '');
    clean(t);
  },
  async 'Fill color: a colour of the grid goes in the cell and in the strip of the button'() {
    const t = await open();
    await t.select('D5');
    await t.arrow('Fill color');
    await t.click('.uo-menu .uo-colors button:nth-child(5)');
    const { fill } = await t.format();
    assert.match(fill, /^#[0-9A-F]{6}$/i);
    await t.select('D6');
    await t.main('Fill color');
    assert.equal((await t.format()).fill, fill);
    clean(t);
  },
  async 'Number format: the box and its list, and the buttons'() {
    const t = await open();
    await t.select('D5');
    await t.click('[data-a=numfmt]');
    await t.click('.uo-menu [data-a="numfmt:percent"]');
    assert.match((await t.format()).numFmtCode, /%/);
    assert.equal(await t.run((us) => us.shadowRoot.querySelector('.uo-eng-strip [data-a=numfmt]').textContent.trim()), 'Percentage');
    const { numFmtCode } = await t.format();
    await t.click('name:Decrease decimal');
    assert.notEqual((await t.format()).numFmtCode, numFmtCode);
    clean(t);
  },
  async 'the size typed, and the font of the list'() {
    const t = await open();
    await t.select('D5');
    await t.click('.uo-eng-strip [data-a=size]', { clickCount: 3 });
    await t.page.keyboard.type('23');
    assert.equal(await t.focus(), 'size');
    await t.press('Enter');
    assert.equal((await t.format()).fontSize, 23);
    assert.equal(await t.focus(), '');
    await t.press('Control+z');
    assert.notEqual((await t.format()).fontSize, 23, 'one change, undone at once');
    await t.click('.uo-eng-strip [data-a=font]');
    const name = await t.run((us) => [...us.shadowRoot.querySelectorAll('.uo-menu .uo-menu-item')].map((e) => e.dataset.a).find((a) => a !== `font:${us.getCellFormat().fontName}`).slice(5));
    await t.click(`.uo-menu [data-a="font:${name}"]`);
    assert.equal((await t.format()).fontName, name);
    clean(t);
  },
  async 'a menu of the engine: Merge, AutoSum and the submenus of Format'() {
    const t = await open();
    await t.select('D5:E6');
    await t.arrow('Merge & center');
    assert.equal(await t.at('.uo-menu'), null, 'drawn');
    await t.click('name:Merge cells');
    assert.equal((await t.format()).merged, true);
    assert.equal((await t.line('Merge & center')).pressed, 'true');
    assert.equal(await t.surfaces(), 0);
    assert.equal(await t.focus(), '');
    await t.arrow('Paste');
    await t.click('name:Paste values');
    clean(t);
  },
  async 'the settings of a group open its dialog, and Page Setup too'() {
    const t = await open();
    await t.select('B4');
    await t.click('name:Font: Settings…');
    assert.ok(await t.at('.uo-dialog, dialog[open]'));
    await t.press('Escape');
    await t.click('tab:pageLayout');
    await t.click('name:Page Setup: Settings…');
    assert.ok(await t.at('dialog[open]'));
    await t.press('Escape');
    assert.equal(await t.at('dialog[open]'), null);
    await t.click('name:Margins');
    await t.click('name:Wide');
    assert.deepEqual(await t.run((us) => us.getPageSetup().margins.slice(0, 2)), [1, 1]);
    clean(t);
  },
  async 'the File menu and its Download'() {
    const t = await open();
    await t.click('tab:file');
    assert.ok(await t.at('name:Save as…'));
    await t.hover('name:Download');
    await t.settle(500);
    assert.ok(await t.at('name:PDF document (.pdf)'));
    await t.click('name:Properties');
    assert.ok(await t.at('dialog[open]'));
    await t.press('Escape');
    clean(t);
  },
  async 'every tab has its groups, and nothing is out of the strip'() {
    const t = await open();
    for (const tab of ['insert', 'pageLayout', 'formulas', 'data', 'review', 'view', 'help', 'home']) {
      await t.click(`tab:${tab}`);
      const { groups, right } = await t.run((us) => {
        const g = [...us.shadowRoot.querySelectorAll('.uo-eng-strip [role=group][data-g]')];
        return { groups: g.length, right: Math.max(...g.map((e) => e.getBoundingClientRect().right)) };
      });
      assert.ok(groups > 0 && right <= SIZE[0], `${tab}: ${groups} groups, to ${right}`);
    }
    clean(t);
  },
  async 'toolbars: what opens from the menu bar has names, and the bars and dialogs of the app have the corners of the look'() {
    const t = await open({ 'ribbon-look': 'w9x' }, { ribbonForm: 'toolbars' });
    await t.select('D5');
    await t.click('tab:home');
    await t.click('name:Font');
    await t.click('name:Borders');
    await t.settle(300);
    const count = (name) => t.run((us, name) => [...us.shadowRoot.querySelectorAll('.uo-eng-layer [role^=menuitem]')].filter((e) => e.getAttribute('aria-label') === name).length, name);
    assert.equal(await count('Bottom border'), 1, 'once, and not as the name of all of them');
    await t.click('name:Fill color');
    await t.hover('name:Colors');
    await t.settle(300);
    assert.ok(await t.at('.uo-menu .uo-colors'));
    await t.press('Escape', 'Escape', 'Escape', 'Escape');
    await t.press('Control+f');
    const corners = await t.run((us) => ['.uo-dialog', '.uo-dialog .uo-pill', '.uo-dialog input', '.us-namebox', '.us-fx', '.us-tab'].map((s) => getComputedStyle(us.shadowRoot.querySelector(s)).borderTopLeftRadius));
    assert.deepEqual([...new Set(corners)], ['0px']);
    clean(t);
  },
  async 'one tool beside a large one is on the first line'() {
    const t = await open();
    await t.click('tab:formulas');
    const alone = await t.there('name:Define Name...').catch(() => t.there('name:Define Name…')), large = await t.there('name:Name Manager...').catch(() => t.there('name:Name Manager…'));
    assert.ok(Math.abs(alone.top - large.top) < 6 && alone.height < large.height / 2, JSON.stringify([alone, large]));
  },
  async 'at 700 px the font is the group that stays, and at 420 it is a button that opens it, where the field works'() {
    const wide = await open({}, {}, { size: [700, 760] });
    for (const name of ['Bold', 'Italic']) await wide.there(`name:${name}`);
    await wide.there('name:Alignment'); // the button of a group that closed
    const t = await open({}, {}, { size: [420, 760] });
    await t.select('D5');
    await t.click('name:Font');
    assert.ok(await t.surfaces() > 0);
    await t.click('.uo-eng-layer [data-a=size]', { clickCount: 3 });
    await t.page.keyboard.type('31');
    await t.press('Enter');
    assert.equal((await t.format()).fontSize, 31);
    if (!await t.surfaces()) await t.click('name:Font');
    await t.click('name:Italic');
    assert.equal((await t.format()).italic, true);
    clean(t);
  },
  async 'toolbars: Ctrl+F1 from the grid, one of them over the cells, there again after the page is loaded'() {
    const t = await open();
    await t.select('D5');
    const high = (await t.box('.uo-eng')).height;
    await t.press('Control+F1');
    assert.ok((await t.box('.uo-eng')).height < high, 'the bar is lower');
    assert.equal(await t.focus(), '');
    const grid = await t.box('.us-grid'), formula = await t.box('.us-formula');
    assert.ok(formula.bottom <= grid.top + 1, 'the grid took the room');
    await t.carry('Number', 700, 480);
    const loose = await t.there('name:Percent style');
    assert.ok(loose.top > grid.top + 50, `over the cells: ${loose.top}`);
    await t.click('name:Percent style');
    assert.match((await t.format()).numFmtCode, /%/);
    // a press on the cells beside it is of the grid
    await t.page.mouse.click(grid.left + 70, grid.top + 60);
    await t.settle();
    assert.ok(await t.at('name:Percent style'), 'it stays');
    await t.load(t.page.url());
    await t.settle(300);
    const again = await t.there('name:Percent style');
    assert.ok(Math.abs(again.left - loose.left) < 3 && Math.abs(again.top - loose.top) < 3, JSON.stringify([loose, again]));
    await t.press('Control+F1');
    assert.equal((await t.box('.uo-eng')).height, high);
    assert.equal(await t.surfaces(), 0);
    clean(t);
  },
  async 'the dialog to find is over a loose toolbar'() {
    const t = await open({}, { ribbonForm: 'toolbars' });
    await t.carry('Font', 760, 300);
    await t.press('Control+f');
    const d = await t.there('.uo-dialog'), bar = await t.there('.uo-eng-layer > *');
    const x = (Math.max(d.left, bar.left) + Math.min(d.right, bar.right)) / 2, y = (Math.max(d.top, bar.top) + Math.min(d.bottom, bar.bottom)) / 2;
    assert.ok(d.left < bar.right && bar.left < d.right && d.top < bar.bottom && bar.top < d.bottom, `they are to meet: ${JSON.stringify([d, bar])}`);
    assert.ok(await t.run((us, [x, y]) => !!us.shadowRoot.elementFromPoint(x, y).closest('.uo-dialog'), [x, y]));
    clean(t);
  },
  async 'the menu Toolbar: the form, the looks and the simplified bar, which has none of them'() {
    const t = await open({ toolbar: null }, { toolbar: 'ribbon' });
    assert.equal(await t.kind(), 'engine', 'the preference is enough');
    await t.click('tab:view');
    await t.click('name:Toolbar');
    await t.hover('name:Ribbon look');
    await t.settle(500);
    await t.click('name:Windows 95 style');
    assert.equal(await t.run((us) => getComputedStyle(us.shadowRoot.querySelector('.uo-eng')).backgroundColor), 'rgb(192, 192, 192)');
    assert.equal(await t.run(() => localStorage.getItem('us:lab:ribbonLook')), 'w9x');
    await t.click('name:Toolbar');
    await t.click('name:Simplified toolbar');
    await t.waitFor(() => document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-compact'));
    await t.click('[data-menu=view]');
    await t.click('.uo-menu [data-a=toolbar]');
    await t.settle(400);
    assert.ok(await t.at('.uo-menu [data-a="toolbar:ribbon"]'));
    assert.equal(await t.at('.uo-menu [data-a="ribbonLook"]'), null);
    assert.equal(await t.at('.uo-menu [data-a="ribbon:form"]'), null);
    await t.click('.uo-menu [data-a="toolbar:ribbon"]');
    await t.waitFor(() => document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng'));
    clean(t);
  },
  async 'ribbon-look: the attribute wins, changes without a new bar, and the menu takes it along'() {
    const t = await open({ 'ribbon-look': 'winui' }, { ribbonLook: 'w9x' });
    const mark = await t.run((us) => { us.shadowRoot.querySelector('.uo-eng').mark = 1; return us.shadowRoot.querySelector('.uo-eng-strip canvas').toDataURL().length; });
    await t.run((us) => us.setAttribute('ribbon-look', 'w9x'));
    await t.settle();
    const now = await t.run((us) => ({ mark: us.shadowRoot.querySelector('.uo-eng').mark, bar: getComputedStyle(us.shadowRoot.querySelector('.uo-eng')).backgroundColor, picture: us.shadowRoot.querySelector('.uo-eng-strip canvas').toDataURL().length }));
    assert.equal(now.mark, 1);
    assert.equal(now.bar, 'rgb(192, 192, 192)');
    assert.notEqual(now.picture, mark);
    await t.click('tab:view');
    await t.click('name:Toolbar');
    await t.hover('name:Ribbon look');
    await t.settle(500);
    await t.click('name:Material');
    assert.equal(await t.run((us) => us.getAttribute('ribbon-look')), 'material');
    clean(t);
  },
  async 'light and dark, by the attribute of the component and by the page, in Material and in WinUI'() {
    for (const look of ['material', 'winui']) {
      const t = await open({ 'ribbon-look': look });
      const corner = () => t.run((us) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.drawImage(us.shadowRoot.querySelector('.uo-eng-strip canvas'), -3, -3); return c.getImageData(0, 0, 1, 1).data[0]; });
      assert.ok(await corner() > 200, look);
      await t.run((us) => us.setAttribute('theme', 'dark'));
      await t.settle(200);
      assert.ok(await corner() < 70, `${look}, dark`);
      await t.run((us) => { document.documentElement.style.colorScheme = 'light'; us.removeAttribute('theme'); });
      await t.settle(200);
      assert.ok(await corner() > 200, `${look}, light with the page`);
      clean(t);
    }
  },
  async 'the bars of the sheet beside the ribbon take its look, and give it back'() {
    const t = await open({ theme: 'dark' });
    const seen = () => t.run((us) => ['.us-formula', '.us-bottombar'].map((s) => { const c = getComputedStyle(us.shadowRoot.querySelector(s)); return `${c.backgroundColor} ${c.color}`; }));
    const own = await seen();
    await t.run((us) => us.setAttribute('ribbon-look', 'w9x'));
    await t.settle();
    assert.deepEqual(await seen(), Array(2).fill('rgb(192, 192, 192) rgb(0, 0, 0)'));
    assert.deepEqual(await t.run((us) => { const c = getComputedStyle(us.shadowRoot.querySelector('.us-fx')); return [c.backgroundColor, c.color]; }), ['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
    await t.run((us) => us.setAttribute('ribbon-look', 'material'));
    await t.settle();
    assert.deepEqual(await seen(), own);
    // the DOM ribbon has the colours of the page only
    await t.run((us) => us.setAttribute('ribbon-look', 'w9x'));
    await t.settle();
    await t.run((us) => us.setAttribute('ribbon-engine', 'dom'));
    await t.waitFor(() => !document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng'));
    await t.settle();
    assert.deepEqual(await seen(), own);
    clean(t);
  },
  async 'the language changes: the bar is made again, with the same workbook'() {
    const t = await open();
    await t.run((us) => us.setAttribute('lang', 'pt'));
    await t.waitFor(() => document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng-strip [data-tab=home]')?.textContent.includes('Página')
      || document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng-strip [role=tab][data-tab=home]')?.getAttribute('aria-label') === 'Página Inicial');
    await t.settle();
    assert.ok(await t.at('name:Negrito'));
    assert.equal(await t.run((us) => us.shadowRoot.querySelectorAll('.uo-eng, .us-formula').length), 2);
    assert.equal(await t.run((us) => us.shadowRoot.querySelectorAll('.uo-eng-layer').length), 1);
    clean(t);
  },
  async 'a plugin: its tab, its command in a group of ours, and it goes'() {
    const t = await open();
    await t.run((us) => {
      window.ran = 0;
      us.use({ id: 'lab', toolbar: () => ({
        commands: [{ id: 'lab:go', label: 'Lab command', icon: 'palette', run: () => { window.ran++; } }],
        ribbon: { tabs: [{ id: 'lab', label: 'Lab', groups: [{ id: 'g', label: 'Group', cells: [{ cmd: 'lab:go', size: 'large' }] }], before: 'help' }], groups: [{ tab: 'home', id: 'labHome', label: 'Lab too', before: 'font', cells: [{ rows: [['lab:go']] }] }] },
      }) });
    });
    await t.waitFor(() => document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng-strip [data-tab=lab]'));
    await t.settle();
    await t.click('name:Lab command');
    await t.click('tab:lab');
    await t.click('name:Lab command');
    assert.equal(await t.run(() => window.ran), 2);
    await t.run((us) => us.unuse('lab'));
    await t.waitFor(() => !document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng-strip [data-tab=lab]'));
    clean(t);
  },
  async 'hidden-commands: a command, a group and a tab are not there'() {
    const t = await open({ 'hidden-commands': 'bold number review' });
    for (const what of ['name:Bold', 'name:Percent style', 'tab:review']) assert.equal(await t.at(what), null, what);
    assert.ok(await t.at('name:Italic'));
    clean(t);
  },
  async 'the notice of the host is above the tabs, and stays when the look changes'() {
    const t = await open();
    await t.run((us) => { const n = document.createElement('div'); n.textContent = 'Read this'; us.setNotice(n, { tone: 'warning' }); });
    await t.settle();
    const notice = await t.box('.uo-notice'), tab = await t.there('tab:home');
    assert.ok(notice.height > 10 && notice.bottom <= tab.top + 1, JSON.stringify([notice, tab]));
    await t.run((us) => us.setAttribute('ribbon-look', 'winui'));
    await t.settle();
    assert.ok((await t.box('.uo-notice')).height > 10);
    // what is pressed after the strip moved is where it is seen
    await t.select('D5');
    await t.click('name:Bold');
    assert.equal((await t.format()).bold, true);
    clean(t);
  },
  async 'the DOM ribbon: asked for, and back; and when the module does not come'() {
    const t = await open({ 'ribbon-engine': 'dom' });
    assert.equal(await t.kind(), 'dom');
    await t.select('D5');
    await t.click('[data-a=bold]');
    assert.equal((await t.format()).bold, true);
    await t.run((us) => us.removeAttribute('ribbon-engine'));
    await t.waitFor(() => document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng'));
    clean(t);
    site.ask.block = /uui-web\.wasm$/;
    try {
      const blocked = await open();
      assert.equal(await blocked.kind(), 'dom');
      assert.equal(blocked.warnings.filter((w) => w.includes('did not load')).length, 1);
    } finally { site.ask.block = null; }
  },
  async 'the policy of the desktop app lets it be painted'() {
    site.ask.policy = DESKTOP;
    try {
      const t = await open();
      assert.equal(await t.kind(), 'engine');
      await t.select('D5');
      await t.click('name:Bold');
      assert.equal((await t.format()).bold, true);
      assert.deepEqual(t.warnings, []);
    } finally { site.ask.policy = null; }
  },
  async 'without the ribbon nothing of the engine is loaded'() {
    const t = await open({ toolbar: 'compact' });
    assert.equal(await t.run((us) => !!us.shadowRoot.querySelector('.uo-compact')), true);
    assert.equal(await t.run(() => performance.getEntriesByType('resource').some((r) => r.name.includes('uui-web'))), false);
    clean(t);
  },
  async 'the bars go, and nothing of them stays'() {
    const t = await open();
    await t.click('tab:file');
    await t.run((us) => { us.removeAttribute('topbar'); us.removeAttribute('bottombar'); });
    await t.waitFor(() => !document.querySelector('universal-sheet').shadowRoot.querySelector('.uo-eng'));
    await t.settle();
    assert.deepEqual(await t.run((us) => [us.shadowRoot.querySelector('.us-topbar').childElementCount, us.shadowRoot.querySelector('.us-layer').childElementCount]), [0, 0]);
    await t.press('Control+F1');
    clean(t);
  },
};

/** The time of the refresh of the bars while the selection goes over cells, in ms: median and 95 %. */
async function cost() {
  for (const [name, attributes, prefs] of [['engine, ribbon', {}, {}], ['engine, toolbars', {}, { ribbonForm: 'toolbars' }], ['DOM', { 'ribbon-engine': 'dom' }, {}]]) {
    const t = await open(attributes, prefs);
    const times = await t.run(async (us) => {
      const all = [];
      // the refresh is what the component asks of the next picture: the callbacks of that frame are timed together
      const ask = window.requestAnimationFrame;
      let sum = 0;
      window.requestAnimationFrame = (f) => ask.call(window, (now) => { const a = performance.now(); f(now); sum += performance.now() - a; });
      const next = () => new Promise((f) => ask.call(window, f));
      for (let i = 0; i < 300; i++) {
        us.selectRange(`${'ABCD'[i % 4]}${1 + (i % 18)}`);
        await next();
        await next();
        if (i >= 50) all.push(sum);
        sum = 0;
      }
      window.requestAnimationFrame = ask;
      return all.sort((a, b) => a - b);
    });
    const at = (p) => times[Math.floor(times.length * p)].toFixed(2);
    console.log(`${name.padEnd(18)} ${await t.kind()}  median ${at(0.5)} ms, 95 % ${at(0.95)} ms, over ${times.length} moves`);
    await t.close();
  }
}

async function shots(folder) {
  mkdirSync(folder, { recursive: true });
  const shot = async (t, name) => { await t.settle(300); await t.shot(path.join(folder, `sheet-${name}.png`)); for (const e of [...t.errors, ...t.warnings]) if (!e.includes('404')) console.log(`${name}: ${e}`); };
  for (const [look, theme] of [['material', 'light'], ['winui', 'light'], ['material', 'dark'], ['winui', 'dark']]) {
    const t = await open({ lang: 'pt', theme, 'ribbon-look': look });
    await t.run((us) => us.selectSheet(us.getSheetNames().indexOf('Formatacao')));
    await t.select('B4');
    await shot(t, `${look}-${theme}`);
    if (theme === 'light') {
      await t.arrow('Mesclar e centralizar');
      await shot(t, `${look}-${theme}-menu`);
      await t.press('Escape');
      await t.arrow('Cor de preenchimento');
      await shot(t, `${look}-${theme}-colors`);
      await t.press('Escape');
      await t.click('tab:file');
      await shot(t, `${look}-${theme}-file`);
    }
    await t.close();
    const b = await open({ lang: 'pt', theme, 'ribbon-look': look }, { ribbonForm: 'toolbars' });
    await b.run((us) => us.selectSheet(us.getSheetNames().indexOf('Tabela')));
    await b.select('B4');
    await b.carry('Número', 760, 470);
    await shot(b, `${look}-${theme}-toolbars`);
    await b.close();
  }
}

try {
  if (args[0] === '--shots') await shots(path.resolve(args[1] ?? path.join(out, 'shots')));
  else if (args[0] === '--cost') await cost();
  else process.exitCode = (await run(tests)) ? 1 : 0;
} finally {
  await closeAll();
  await site.close();
}
