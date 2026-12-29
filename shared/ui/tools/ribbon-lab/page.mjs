// The page of the lab (page/): every kind of item of the bars in the ribbon painted by universal-ui, built, tested and photographed.
//
//   NODE_PATH=<node_modules with @playwright/test> node shared/ui/tools/ribbon-lab/page.mjs          the tests
//   … page.mjs --shots <folder>                                                                      pictures, to be looked at
//   node shared/ui/tools/ribbon-lab/page.mjs --serve [port]                                          the page, for a browser
//   LAB_ONLY=<part of a name>   only those tests        LAB_OUT=<folder>   where the page is built (else a temporary folder)
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, shipEngineModules, toolsRoot } from '../../../../tools/lib/engine-wasm.mjs';
import { closeAll, families, familiesOf, noteFonts, open as openPage, run, serve } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const out = process.env.LAB_OUT ? path.resolve(process.env.LAB_OUT) : mkdtempSync(path.join(tmpdir(), 'ribbon-lab-'));

async function build() {
  const esbuild = createRequire(path.join(toolsRoot(), 'shared/ui/package.json'))('esbuild');
  rmSync(path.join(out, 'chunks'), { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const built = await esbuild.build({
    entryPoints: { bundle: path.join(here, 'page/main.ts') }, outdir: out, bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
    splitting: true, chunkNames: 'chunks/[name]-[hash]', metafile: true, absWorkingDir: ROOT, logLevel: 'warning',
    nodePaths: [path.join(toolsRoot(), 'write/node_modules')],
    alias: { '@universal-office/font-resolver': path.join(ROOT, 'shared/fonts/src/index.ts') },
  });
  copyFileSync(path.join(here, 'page/index.html'), path.join(out, 'index.html'));
  shipEngineModules(built.metafile, ROOT, { label: 'ribbon lab', required: true });
}

const query = (o) => '?' + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)));
let site;
const contexts = [];
/** `page` goes in the address (look, form, theme, lang, engine, keep); the rest is of lib.mjs. */
async function open(page = {}, more = {}) {
  const t = await openPage(site.address + query(page), { host: 'ribbon-lab', ready: () => document.querySelector('ribbon-lab').dataset.ready === '', ...more });
  contexts.push(t);
  await t.settle();
  return Object.assign(t, {
    log: () => t.run((l) => l.log.splice(0)),
    state: () => t.run((l) => l.state),
    set: async (what) => { await t.run((l, what) => { Object.assign(l.state, what); l.changed(); }, what); await t.settle(); },
    toDoc: () => t.run((l) => { l.doc.focus(); getSelection().collapse(l.doc.firstChild, 4); }),
    focus: () => t.run((l) => { const a = l.root.activeElement; return !a ? '' : a === l.doc ? 'doc' : a.dataset.a || a.className || a.tagName; }),
    bar: () => t.run((l) => { const r = l.bar.el.getBoundingClientRect(); return { height: r.height, width: r.width }; }),
  });
}

async function shots(folder) {
  mkdirSync(folder, { recursive: true });
  const looks = (process.env.LAB_LOOKS ?? 'material,winui').split(',');
  for (const look of looks) for (const theme of look === 'material' || look === 'winui' || look === 'macos' || look === 'ios' || look === 'material-dense' ? ['light', 'dark'] : ['light']) {
    for (const form of ['ribbon', 'toolbars']) {
      const t = await open({ look, theme, form });
      const name = `lab-${look}-${theme}-${form}`;
      await t.shot(path.join(folder, `${name}.png`));
      if (form === 'ribbon') {
        await t.click('tab:insert');
        await t.shot(path.join(folder, `${name}-insert.png`));
        await t.click('tab:home');
        await t.click('name:Fill');
        await t.shot(path.join(folder, `${name}-menu.png`));
      } else {
        await t.click('tab:insert');
        await t.shot(path.join(folder, `${name}-menu.png`));
      }
      for (const e of [...t.errors, ...t.warnings]) console.log(`${name}: ${e}`);
      await t.close();
    }
  }
}

const has = (log, entry) => assert.ok(log.includes(entry), `${entry} is not in ${JSON.stringify(log)}`);
/** No error, and no warning but those a test waits for. */
const clean = (t) => assert.deepEqual([...t.errors, ...t.warnings], []);
const typed = (t) => t.run((l) => l.doc.textContent.slice(0, 12));
const surfaces = (t) => t.run((l) => [...l.root.querySelectorAll('.uo-eng-layer > *')].length);
/** Turns the page of a tool over the document: how the engine tells it to a screen reader. */
const line = (t, name) => t.run((l, name) => {
  const el = [...l.root.querySelectorAll('.uo-eng [role]')].find((e) => e.getAttribute('aria-label') === name);
  return el && { pressed: el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked'), disabled: el.getAttribute('aria-disabled'), expanded: el.getAttribute('aria-expanded') };
}, name);

const tests = {
  async 'a command runs once, its state comes back and the focus stays in the document'() {
    const t = await open();
    await t.toDoc();
    await t.click('name:Bold');
    assert.deepEqual((await t.log()).filter((x) => x.startsWith('run')), ['run:bold']);
    assert.equal((await t.state()).bold, true);
    assert.equal((await line(t, 'Bold')).pressed, 'true');
    assert.equal(await t.focus(), 'doc');
    await t.page.keyboard.type('X');
    assert.match(await typed(t), /X/);
    await t.set({ bold: false });
    assert.equal((await line(t, 'Bold')).pressed, 'false');
    clean(t);
  },
  async 'a toggle the document refuses goes back'() {
    const t = await open();
    await t.click('name:Strikethrough');
    has(await t.log(), 'run:strike');
    assert.equal((await line(t, 'Strikethrough')).pressed, 'false');
    clean(t);
  },
  async 'what does not apply is disabled, and says nothing'() {
    const t = await open();
    assert.equal((await line(t, 'Format Painter')).disabled, 'true');
    assert.equal(await line(t, 'Not made yet'), null ?? undefined);
    await t.click('name:Format Painter');
    assert.deepEqual((await t.log()).filter((x) => x.startsWith('run')), []);
    await t.set({ busy: true });
    assert.equal((await line(t, 'Cut')).disabled, 'true');
    clean(t);
  },
  async 'a plain menu is drawn, with its submenus, and a pick runs'() {
    const t = await open();
    await t.toDoc();
    await t.click('name:Fill');
    assert.equal(await t.at('.uo-menu'), null, 'no DOM menu');
    assert.equal((await line(t, 'Italic')).pressed, 'true');
    await t.hover('name:More');
    await t.settle(500);
    await t.click('name:One');
    has(await t.log(), 'sub:one');
    assert.equal(await surfaces(t), 0);
    assert.equal(await t.focus(), 'doc');
    clean(t);
  },
  async 'a menu with a grid of colours is the DOM one, at the button, and the button closes it'() {
    const t = await open();
    await t.toDoc();
    const arrow = () => t.run((l) => { // the arrow of the split Font Color: the line after its button
      const all = [...l.root.querySelectorAll('.uo-eng-strip [role]')], i = all.findIndex((e) => e.getAttribute('aria-label') === 'Font Color');
      const r = all.slice(i + 1).find((e) => e.getAttribute('aria-haspopup')).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, bottom: r.bottom };
    });
    const a = await arrow();
    await t.page.mouse.click(a.x, a.y);
    await t.settle();
    const menu = await t.there('.uo-menu');
    assert.ok(Math.abs(menu.top - a.bottom) < 12 && menu.left <= a.left, 'below the button');
    await t.page.mouse.click(a.x, a.y);
    await t.settle();
    assert.equal(await t.at('.uo-menu'), null, 'the second press closes it');
    await t.page.mouse.click(a.x, a.y);
    await t.settle();
    // a press elsewhere on the drawing closes it too, and what that press opens stays
    await t.click('name:Fill');
    assert.equal(await t.at('.uo-menu'), null);
    assert.ok(await t.at('name:Format Painter') && await surfaces(t) > 0, 'the menu of the engine is open');
    await t.press('Escape');
    await t.page.mouse.click(a.x, a.y);
    await t.settle();
    await t.click('.uo-menu .uo-colors button:nth-child(5)');
    assert.ok((await t.log()).some((x) => x.startsWith('color:#')));
    assert.equal(await t.at('.uo-menu'), null);
    assert.equal(await t.focus(), 'doc');
    clean(t);
  },
  async 'typing in a field goes on while the bar is told of changes'() {
    const t = await open();
    await t.click('[data-a=size]', { clickCount: 3 });
    for (const c of '36') { await t.page.keyboard.type(c); await t.set({ bold: c === '3' }); }
    assert.equal(await t.focus(), 'size');
    assert.equal(await t.run((l) => l.root.querySelector('[data-a=size]').value), '36');
    await t.press('Enter');
    has(await t.log(), 'size:36');
    clean(t);
  },
  async 'a button with a text of its own is as wide as it'() {
    const t = await open();
    const before = await t.there('[data-a=font]');
    await t.click('[data-a=font]');
    await t.click('name:A name that is much longer');
    const after = await t.there('[data-a=font]'), size = await t.there('[data-a=size]');
    assert.ok(after.width > before.width + 50 && size.left >= after.right - 1, JSON.stringify([before, after, size]));
    clean(t);
  },
  async 'a narrow ribbon has its fields in the panel of a group, and what is pressed there works'() {
    const t = await open({}, { size: [430, 700] });
    await t.toDoc();
    await t.click('name:Font');
    assert.ok(await surfaces(t) > 0);
    await t.click('[data-a=size]', { clickCount: 3 });
    await t.page.keyboard.type('48');
    await t.press('Enter');
    has(await t.log(), 'size:48');
    if (!await surfaces(t)) await t.click('name:Font');
    await t.click('name:Bold');
    has(await t.log(), 'run:bold');
    assert.equal(await t.focus(), 'doc');
    await t.click('name:Font');
    await t.press('Escape');
    assert.equal(await surfaces(t), 0);
    clean(t);
  },
  async 'a command chosen by the keyboard in a panel gives the focus back'() {
    const t = await open({}, { size: [430, 700] });
    await t.toDoc();
    await t.run((l) => [...l.root.querySelectorAll('.uo-eng-strip [role]')].find((e) => e.getAttribute('aria-label') === 'Font').focus());
    await t.settle();
    await t.press('Enter');
    assert.ok(await surfaces(t) > 0, 'the panel opened');
    await t.press('Tab');
    await t.run((l) => [...l.root.querySelectorAll('.uo-eng-layer [role]')].find((e) => e.getAttribute('aria-label') === 'Bold').focus());
    await t.settle();
    await t.press('Enter');
    has(await t.log(), 'run:bold');
    assert.equal(await t.focus(), 'doc');
    clean(t);
  },
  async 'a gallery is picked from, has its menu and its commands, and its pictures are painted'() {
    const t = await open();
    await t.settle(120);
    await t.click('.uo-gal-tile[data-id=s2]');
    has(await t.log(), 'pick:styles:s2');
    await t.click('.uo-gal-tile[data-id=s3]', { button: 'right' });
    await t.click('name:Change s3');
    has(await t.log(), 'context:s3');
    await t.click('.uo-gal [data-gal=more], .uo-gal-nav-btn:last-child');
    await t.click('.uo-gal-pop .uo-menu-item, .uo-gal-foot button');
    const log = await t.log();
    has(log, 'run:dlg:font');
    await t.click('tab:insert');
    await t.settle(120);
    assert.ok(!(await t.log()).includes('thumb:lost'));
    assert.ok(await t.at('.uo-gal-tile[data-id="9"]'));
    clean(t);
  },
  async 'a gallery gives its tiles before a group closes'() {
    const wide = await open({}, { size: [1200, 700] }), less = await open({}, { size: [900, 700] });
    const tiles = (t) => t.run((l) => { const v = l.root.querySelector('.uo-eng-slot .uo-gal-view').getBoundingClientRect(); return Math.round(v.width / 86); });
    assert.equal(await tiles(wide), 6);
    const n = await tiles(less);
    assert.ok(n >= 2 && n < 6, `${n} tiles`);
    assert.ok(await less.at('name:Bold'), 'the group of the font is open');
  },
  async 'toolbars: moved, loose, locked, and there again after the page is loaded'() {
    const t = await open({ form: 'toolbars', keep: '' });
    const handle = async () => (await t.there('name:Move Clipboard').catch(() => t.there('name:Clipboard')));
    const h = await handle();
    await t.page.mouse.move(h.x, h.y);
    await t.page.mouse.down();
    await t.page.mouse.move(400, 300, { steps: 6 });
    await t.page.mouse.move(500, 420, { steps: 6 });
    await t.page.mouse.up();
    await t.settle();
    const paste = await t.there('name:Paste');
    assert.ok(paste.top > 300, `loose over the document: ${paste.top}`);
    assert.match(await t.run(() => localStorage.getItem('lab:ribbonPlaces')), /home%2Fclipboard/);
    await t.load(t.page.url());
    await t.settle();
    const again = await t.there('name:Paste');
    assert.ok(Math.abs(again.top - paste.top) < 3 && Math.abs(again.left - paste.left) < 3, JSON.stringify([paste, again]));
    await t.click('name:Copy');
    has(await t.log(), 'run:copy');
    // the field is in a toolbar too, and what it shows is right
    assert.equal(await t.run((l) => l.root.querySelector('[data-a=size]').value), '11');
    await t.click('name:Paste', { button: 'right' });
    await t.click('name:Lock the toolbars');
    assert.equal(await t.run(() => localStorage.getItem('lab:ribbonLocked')), '1');
    clean(t);
  },
  async 'Ctrl+F1 from the document changes the form, and so does the command of the menu'() {
    const t = await open();
    await t.toDoc();
    const high = (await t.bar()).height;
    await t.press('Control+F1');
    has(await t.log(), 'pref:ribbonForm=toolbars');
    assert.ok((await t.bar()).height < high);
    assert.equal(await t.focus(), 'doc');
    await t.press('Control+F1');
    has(await t.log(), 'pref:ribbonForm=ribbon');
    assert.equal((await t.bar()).height, high);
    await t.run((l) => l.reg.run('ribbon:form'));
    await t.settle();
    assert.ok((await t.bar()).height < high);
    clean(t);
  },
  async 'another look, by its command: the fields and the DOM menus go with it'() {
    const t = await open({ theme: 'dark' });
    await t.run((l) => l.reg.run('ribbon:look:w9x'));
    await t.settle();
    const at = () => t.run((l) => ({ bar: getComputedStyle(l.bar.el).backgroundColor, field: getComputedStyle(l.root.querySelector('[data-a=size]')).backgroundColor, radius: getComputedStyle(l.root.querySelector('[data-a=size]')).borderRadius, checked: l.reg.checked('ribbon:look:w9x') }));
    assert.deepEqual(await at(), { bar: 'rgb(192, 192, 192)', field: 'rgb(255, 255, 255)', radius: '0px', checked: true });
    await t.run((l) => l.reg.run('ribbon:look:material'));
    await t.settle();
    const back = await at();
    assert.equal(back.bar, 'rgba(0, 0, 0, 0)');
    assert.notEqual(back.field, 'rgb(255, 255, 255)');
    assert.equal(await t.run((l) => l.ctx.layer.getAttribute('style')?.includes('--uo-bar-bg') ?? false), false);
    clean(t);
  },
  async 'the letters are of one family in each look: drawn, in the title row, in the fields, in the menus and in the galleries'() {
    const own = { material: 'Segoe UI', 'material-dense': 'Segoe UI', winui: 'Segoe UI Variable Text', w10: 'Segoe UI', '7-like': 'Segoe UI', 'xp-like': 'Tahoma', w9x: 'MS Sans Serif', w311: 'Microsoft Sans Serif', macos: '-apple-system', ios: '-apple-system' };
    for (const [look, first] of Object.entries(own)) {
      const t = await open({ look }, { init: noteFonts });
      const seen = async (what) => {
        const dom = await t.run(`(l) => (${families})([l.bar.el.querySelector('.uo-titlebar'), ...l.root.querySelectorAll('.uo-eng-slot, .uo-menu, .uo-gal-pop')])`);
        assert.equal(Object.keys(dom).length, 1, `${look}, ${what}: ${JSON.stringify(dom)}`);
        return Object.keys(dom)[0];
      };
      const family = await seen('the bar');
      assert.equal(family.split(',')[0], first, look);
      // WinUI has another drawing of the same family for its small letters
      const drawn = familiesOf(await t.page.evaluate(() => window.canvasFonts)).map((f) => f.replace('Variable Small', 'Variable Text'));
      assert.deepEqual([...new Set(drawn)], [family], look);
      await t.click('[data-a=font]');
      assert.ok(await t.at('.uo-menu'));
      assert.equal(await seen('a menu of the DOM'), family);
      await t.press('Escape');
      await t.click('.uo-gal-nav-btn:last-child');
      assert.ok(await t.at('.uo-gal-pop'));
      assert.equal(await seen('an open gallery'), family);
      clean(t);
      await t.close();
    }
  },
  async 'a page with a font of its own has it in Material, also when it comes late; the font of a document changes nothing'() {
    const t = await open({}, { init: `(${noteFonts})(); addEventListener('DOMContentLoaded', () => document.querySelector('ribbon-lab').style.setProperty('--uo-font', '"Lab Face", "Segoe UI", sans-serif'))` });
    const picture = () => t.run((l) => l.root.querySelector('.uo-eng-strip canvas').toDataURL());
    const arrives = (name, file) => t.page.evaluate(async ([name, file]) => { const f = new FontFace(name, `url(/fonts/${file})`); document.fonts.add(f); await f.load(); }, [name, file]).then(() => t.settle());
    const families = familiesOf(await t.page.evaluate(() => window.canvasFonts));
    assert.deepEqual(families.map((f) => f.split(',')[0]), ['Lab Face']);
    const before = await picture();
    await t.page.evaluate(() => { window.canvasFonts.length = 0; });
    await arrives('Of A Document', 'caladea-bold.ttf');
    assert.deepEqual(await t.page.evaluate(() => window.canvasFonts), []);
    assert.equal(await picture(), before);
    await arrives('Lab Face', 'caladea-bold.ttf');
    assert.notEqual(await picture(), before);
    // a look of a system keeps the font of that system
    await t.run((l) => l.reg.run('ribbon:look:w9x'));
    await t.settle();
    assert.match(await t.run((l) => getComputedStyle(l.root.querySelector('.uo-title')).fontFamily), /^"?MS Sans Serif/);
    clean(t);
  },
  async 'in the look of 3.11 the title row has the grey of the bar, in both forms, and the menus stay white'() {
    for (const form of ['ribbon', 'toolbars']) {
      const t = await open({ look: 'w311', form });
      const seen = await t.run((l) => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        c.drawImage(l.root.querySelector('.uo-eng-strip canvas'), -3, -3);
        return { drawn: `rgb(${[...c.getImageData(0, 0, 1, 1).data].slice(0, 3).join(', ')})`, bar: getComputedStyle(l.bar.el).backgroundColor };
      });
      assert.deepEqual(seen, { drawn: 'rgb(192, 192, 192)', bar: 'rgb(192, 192, 192)' }, form);
      await t.click('[data-a=font]');
      assert.equal(await t.run((l) => getComputedStyle(l.root.querySelector('.uo-menu')).backgroundColor), 'rgb(255, 255, 255)');
      clean(t);
    }
  },
  async 'a control inside a menu of the engine opens its list, and a press on that menu closes the list and is not lost'() {
    const t = await open({ form: 'toolbars' });
    await t.toDoc();
    await t.click('tab:home');
    await t.click('name:Font');
    await t.settle(300);
    await t.click('name:Font'); // the one of the submenu, which has the control beside it
    await t.settle(300);
    await t.click('.uo-eng-layer [data-a=font]');
    assert.ok(await t.at('.uo-menu'), 'the list of the fonts');
    await t.click('name:Strikethrough');
    assert.equal(await t.at('.uo-menu'), null);
    has(await t.log(), 'run:strike');
    assert.equal(await surfaces(t), 0);
    assert.equal(await t.focus(), 'doc');
    clean(t);
  },
  async 'the menus and the check boxes of the DOM are as the drawn ones, and the mark of what is chosen is always seen'() {
    for (const look of ['material', 'winui', 'w10', '7-like', 'xp-like', 'w9x', 'w311', 'macos', 'ios']) for (const theme of look === 'macos' || look === 'winui' ? ['light', 'dark'] : ['light']) {
      const t = await open({ look, theme });
      await t.click('[data-a=font]');
      const row = await t.there('.uo-menu .checked');
      await t.page.mouse.move(5, 500);
      await t.settle();
      const of = () => t.run((l) => {
        const e = l.root.querySelector('.uo-menu .checked'), css = getComputedStyle(e);
        return { band: css.backgroundColor, mark: getComputedStyle(e.querySelector('.lead')).color, size: css.fontSize, text: css.color };
      });
      const rest = await of();
      assert.equal(rest.band, 'rgba(0, 0, 0, 0)', `${look}: no band`);
      await t.page.mouse.move(row.x, row.y);
      await t.settle();
      const lit = await of();
      assert.notEqual(lit.mark, lit.band, `${look} ${theme}: the mark over the highlight`);
      await t.press('Escape');
      // a shortcut and an icon, in a menu made for this
      const menu = await t.run((l) => { l.ctx.layer.insertAdjacentHTML('beforeend', '<div class="uo-menu"><button class="uo-menu-item"><span class="lead">i</span><span class="lb">x</span><span class="sc">Ctrl+V</span></button></div>'); const e = l.ctx.layer.lastChild, css = (s) => getComputedStyle(e.querySelector(s)); const r = [css('.sc').fontSize, css('.lb').fontSize, css('.lead').color, css('.lb').color]; e.remove(); return r; });
      assert.deepEqual([menu[0], menu[2]], [menu[1], menu[3]], look);
      await t.click('tab:insert');
      const box = await t.run((l) => { const e = l.root.querySelector('.uo-check input'), css = getComputedStyle(e); return [css.appearance, css.width, l.bar.el.style.getPropertyValue('--uo-check-size')]; });
      assert.deepEqual(box, ['none', box[2], box[2]], look);
      clean(t);
      await t.close();
    }
  },
  async 'the title of a contextual tab is read on what is behind it, chosen or not'() {
    for (const [look, theme] of [['w311', 'light'], ['macos', 'dark'], ['ios', 'dark'], ['winui', 'dark'], ['material', 'light']]) {
      const t = await open({ look, theme });
      await t.set({ table: true });
      for (const chosen of ['tableTools', 'home']) {
        await t.click(`tab:${chosen}`);
        await t.page.mouse.move(600, 600);
        await t.settle();
        const r = await t.there('tab:tableTools'), bar = await t.there('.uo-eng-strip');
        const ratio = await t.run((l, [x, y, w, h]) => {
          const c = document.createElement('canvas');
          [c.width, c.height] = [w, h];
          const pen = c.getContext('2d', { willReadFrequently: true });
          pen.drawImage(l.root.querySelector('.uo-eng-strip canvas'), -x, -y);
          const { data } = pen.getImageData(0, 0, w, h), light = (i) => [0, 1, 2].reduce((all, k) => { const v = data[i + k] / 255; return all + [0.2126, 0.7152, 0.0722][k] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
          // what there is most of is behind the letters, and what is the farthest from it is a letter
          const count = new Map();
          for (let i = 0; i < data.length; i += 4) { const k = data.slice(i, i + 3).join(); count.set(k, [(count.get(k)?.[0] ?? 0) + 1, i]); }
          const back = light([...count.values()].sort((a, b) => b[0] - a[0])[0][1]);
          let most = 1;
          for (let i = 0; i < data.length; i += 4) { const v = light(i); most = Math.max(most, (Math.max(v, back) + 0.05) / (Math.min(v, back) + 0.05)); }
          return most;
        }, [Math.round(r.left - bar.left + 10), Math.round(r.top - bar.top + 6), Math.round(r.width - 20), Math.round(r.height - 14)]);
        assert.ok(ratio >= 4.3, `${look} ${theme}, ${chosen}: ${ratio.toFixed(2)} to 1`);
      }
      clean(t);
      await t.close();
    }
  },
  async 'a font that comes while a menu is open leaves it open'() {
    const t = await open({ form: 'toolbars' }, { init: `addEventListener('DOMContentLoaded', () => document.querySelector('ribbon-lab').style.setProperty('--uo-font', '"Lab Face", "Segoe UI", sans-serif'))` });
    await t.click('tab:insert');
    await t.hover('name:Colors');
    await t.settle(200);
    assert.deepEqual([await surfaces(t), !!await t.at('.uo-menu')], [1, true]);
    await t.page.evaluate(async () => { const f = new FontFace('Lab Face', 'url(/fonts/caladea-bold.ttf)', { weight: '600' }); document.fonts.add(f); await f.load(); });
    await t.settle(300);
    assert.deepEqual([await surfaces(t), !!await t.at('.uo-menu')], [1, true]);
    clean(t);
  },
  async 'in a page from right to left the drawing is turned over too, and the menus open to the left'() {
    const t = await open({ form: 'toolbars' }, { init: `document.addEventListener('DOMContentLoaded', () => { document.documentElement.dir = 'rtl'; })` });
    const [file, view, bar] = [await t.there('tab:file'), await t.there('tab:view'), await t.bar()];
    assert.ok(file.left > view.right && file.right > bar.width - 30);
    await t.click('tab:insert');
    await t.hover('name:Colors');
    await t.settle(200);
    const [entry, menu] = [await t.there('name:Colors'), await t.there('.uo-menu')];
    assert.ok(menu.right < entry.left + 14 && menu.left > 0, JSON.stringify([entry, menu]));
    await t.press('Escape', 'Escape');
    // a DOM menu below its button ends where the button does
    await t.run((l) => l.reg.run('ribbon:form'));
    await t.settle();
    await t.click('[data-a=font]');
    const [button, list] = [await t.there('.uo-eng-strip [data-a=font]'), await t.there('.uo-menu')];
    assert.ok(Math.abs(list.right - button.right) < 3, JSON.stringify([button, list]));
    clean(t);
  },
  async 'below the strip every press is of the page'() {
    const t = await open();
    const bar = await t.bar();
    const on = await t.run((l, y) => [40, 300, 800, 1150].map((x) => l.root.elementFromPoint(x, y)?.closest('.uo-eng, .uo-eng-layer') === null), bar.height + 3);
    assert.deepEqual(on, [true, true, true, true]);
    await t.page.mouse.click(400, bar.height + 90);
    assert.equal(await t.focus(), 'doc');
    clean(t);
  },
  async 'the page changes its theme and its accent, and the drawing follows'() {
    const t = await open();
    const pixel = (x, y) => t.run((l, [x, y]) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.drawImage(l.root.querySelector('.uo-eng-strip canvas'), -x, -y); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }, [x, y]);
    const light = await pixel(4, 4);
    await t.page.evaluate(() => document.documentElement.classList.add('dark'));
    await t.settle(150);
    const dark = await pixel(4, 4);
    assert.ok(light[0] > 200 && dark[0] < 60, JSON.stringify([light, dark]));
    const page = await t.run((l) => getComputedStyle(l).backgroundColor.match(/\d+/g).map(Number));
    assert.deepEqual(dark, page.slice(0, 3), 'the strip is of the colour of the page');
    const token = () => t.run((l) => getComputedStyle(l.root.querySelector('.uo-eng-slot .uo-gal-tile.uo-on')).getPropertyValue('--u-color-primary'));
    const was = await token();
    const picture = () => t.run((l) => l.root.querySelector('.uo-eng-strip canvas').toDataURL());
    const a = await picture();
    await t.page.addStyleTag({ content: 'ribbon-lab { --u-color-primary: #c00000 !important; }' });
    await t.settle(150);
    assert.notEqual(await token(), was);
    assert.notEqual(await picture(), a);
    clean(t);
  },
  async 'a contextual tab comes chosen, and when it goes the first one is'() {
    const t = await open();
    assert.equal(await t.at('tab:tableTools'), null);
    await t.set({ table: true });
    assert.equal(await t.run((l) => l.root.querySelector('.uo-eng-strip [data-tab=tableTools]:not([role=tabpanel])').getAttribute('aria-selected')), 'true');
    await t.set({ table: false });
    assert.equal(await t.at('tab:tableTools'), null);
    assert.equal(await t.run((l) => l.root.querySelector('.uo-eng-strip [data-tab=home]:not([role=tabpanel])').getAttribute('aria-selected')), 'true');
    clean(t);
  },
  async 'the menu of a tab, a DOM menu from it, and the state of a widget that goes'() {
    const t = await open();
    await t.toDoc();
    await t.click('tab:file');
    await t.click('name:New');
    has(await t.log(), 'run:new');
    await t.click('tab:insert');
    const x = (await t.there('.uo-check')).left;
    await t.set({ plugin: false });
    assert.equal(await t.at('.uo-check'), null);
    await t.set({ plugin: true });
    assert.equal((await t.there('.uo-check')).left, x);
    clean(t);
  },
  async 'a page with no colours of its own has those of the engine in its fields'() {
    const t = await open({ tokens: 'none', theme: 'dark' });
    const [r] = await t.run((l) => getComputedStyle(l.root.querySelector('[data-a=size]')).backgroundColor.match(/\d+/g).map(Number));
    assert.ok(r < 90, `a dark field: ${r}`);
    clean(t);
  },
  async 'the DOM ribbon when it is asked for, with forced colours, without the module and with a policy that forbids it'() {
    const asked = await open({ engine: 'dom' });
    assert.equal(await asked.kind(), 'dom');
    assert.equal(await asked.run(() => performance.getEntriesByType('resource').some((r) => r.name.includes('uui-web'))), false, 'nothing was loaded');
    clean(asked);
    const forced = await open({}, { context: { forcedColors: 'active' } });
    assert.equal(await forced.kind(), 'dom');
    clean(forced);
    site.ask.block = /uui-web\.wasm$/;
    const blocked = await open();
    site.ask.block = null;
    assert.equal(await blocked.kind(), 'dom');
    assert.equal(blocked.warnings.filter((w) => w.includes('did not load')).length, 1);
    await blocked.click('[data-a=bold]');
    has(await blocked.log(), 'run:bold');
    site.ask.policy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'";
    const csp = await open();
    assert.equal(await csp.kind(), 'dom');
    assert.equal(csp.warnings.filter((w) => w.includes('did not load')).length, 1);
    site.ask.policy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval'";
    const allowed = await open();
    site.ask.policy = null;
    assert.equal(await allowed.kind(), 'engine', 'the policy of the desktop app');
    clean(allowed);
  },
  async 'the module stops: the DOM ribbon takes its place, with the notice'() {
    // the module with a trap that the test sets off
    const t = await open({}, { init: () => {
      const real = WebAssembly.instantiateStreaming;
      WebAssembly.instantiateStreaming = async (...a) => {
        const { exports } = (await real(...a)).instance;
        return { instance: { exports: { ...exports, uui_state: (id) => { if (window.trap) throw new WebAssembly.RuntimeError('unreachable'); return exports.uui_state(id); } } } };
      };
    } });
    await t.toDoc();
    await t.run((l) => { const n = document.createElement('div'); n.textContent = 'Notice here'; l.bar.setNotice(n, 'warning'); });
    await t.run((l) => { window.trap = true; l.state.bold = true; l.changed(); });
    await t.settle();
    assert.equal(await t.kind(), 'dom');
    assert.equal(t.warnings.filter((w) => w.includes('The ribbon engine failed')).length, 1);
    assert.ok(await t.run((l) => l.root.querySelector('.uo-notice').textContent.includes('Notice here') && !l.root.querySelector('.uo-notice').hidden));
    assert.equal(await surfaces(t), 0);
    await t.click('[data-a=italic]');
    has(await t.log(), 'run:italic');
    assert.equal(await t.focus(), 'doc');
    assert.deepEqual(t.errors, []);
  },
  async 'the fields are inside their rooms at the scales 1, 1.25 and 2'() {
    for (const scale of [1, 1.25, 2]) for (const look of ['material', 'winui']) {
      const t = await open({ look }, { scale });
      assert.equal(await t.page.evaluate(() => devicePixelRatio), scale);
      for (const tab of ['home', 'insert']) {
        await t.click(`tab:${tab}`);
        const over = await t.run((l) => [...l.root.querySelectorAll('.uo-eng-strip .uo-eng-slot')].flatMap((s) => {
          const r = s.getBoundingClientRect(), e = s.firstElementChild.getBoundingClientRect();
          return e.width > r.width + 1 || e.height > r.height + 1 ? [`${s.textContent.slice(0, 20)} ${e.width}x${e.height} in ${r.width}x${r.height}`] : [];
        }));
        assert.deepEqual(over, [], `${look} at ${scale}, ${tab}`);
      }
      const canvas = await t.run((l) => { const c = l.root.querySelector('.uo-eng-strip canvas'), r = c.getBoundingClientRect(); return [c.width, r.width * devicePixelRatio]; });
      assert.ok(Math.abs(canvas[0] - canvas[1]) < 1, `one pixel for one pixel: ${canvas}`);
      clean(t);
      await t.close();
    }
  },
  async 'the bar goes, and nothing of it stays'() {
    const t = await open();
    await t.click('name:Fill');
    await t.run((l) => l.bar.destroy());
    await t.settle();
    assert.equal(await t.kind(), 'none');
    assert.deepEqual(await t.run((l) => [l.root.querySelectorAll('.uo-eng-layer, .uo-eng-stash').length, l.ctx.layer.childElementCount, l.root.querySelector('.top').childElementCount]), [0, 0, 0]);
    await t.press('Control+F1');
    clean(t);
  },
};

try {
  await build();
  if (args[0] === '--serve') {
    site = await serve({ port: +(args[1] ?? 0) }, out);
    console.log(`ribbon lab: ${site.address} (look=, form=toolbars, theme=dark, lang=pt, engine=dom)`);
    await new Promise(() => {});
  }
  site = await serve(out, path.join(ROOT, 'write/packages/editor/demo'));
  if (args[0] === '--shots') await shots(path.resolve(args[1] ?? path.join(out, 'shots')));
  else process.exitCode = (await run(tests)) ? 1 : 0;
} finally {
  await closeAll();
  await site?.close();
  if (!process.env.LAB_OUT) rmSync(out, { recursive: true, force: true });
}
