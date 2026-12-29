// The lab of the painted ribbon in <universal-slides>: the demo with a presentation of the samples, tested and photographed.
//
//   DEMO_OUT=<folder> node slides/packages/slides/demo/build.mjs                                      the demo, outside git
//   NODE_PATH=<node_modules with @playwright/test> node shared/ui/tools/ribbon-lab/slides.mjs <folder>   the tests
//   … slides.mjs <folder> --shots <folder of the pictures> [--all]                                    pictures, to be looked at (all: every look)
//   LAB_ONLY=<part of a name>   only those tests
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../../../tools/lib/engine-wasm.mjs';
import { closeAll, open as openPage, run, serve } from './lib.mjs';

const args = process.argv.slice(2);
const out = args[0] && !args[0].startsWith('--') ? path.resolve(args[0]) : null;
if (!out || !existsSync(path.join(out, 'bundle.js'))) { console.error('usage: slides.mjs <folder of DEMO_OUT> [--shots <folder>]'); process.exit(2); }

let site;
const contexts = [];
/** `attrs` are of the component; the page is the one of the demo, in Portuguese unless a test says another language. */
async function open(attrs = {}, more = {}) {
  const all = { toolbar: 'ribbon', theme: 'light', lang: 'pt', ...attrs };
  const init = `addEventListener('DOMContentLoaded', () => { const el = document.querySelector('universal-slides'); for (const [k, v] of Object.entries(${JSON.stringify(all)})) if (v === null) el.removeAttribute(k); else el.setAttribute(k, v); });`;
  const { init: also = '', ...rest } = more;
  const t = await openPage(site.address, {
    host: 'universal-slides', size: [1264, 780], init: init + also,
    ready: () => { const el = document.querySelector('universal-slides'); return el?.shadowRoot?.querySelector('.uo-bar') && el.getSlideCount() > 1; }, ...rest,
  });
  contexts.push(t);
  // the demo is as tall as the window; here it is as tall as the picture
  await t.page.addStyleTag({ content: 'universal-slides { height: 100% !important; }' });
  await t.settle(300);
  return Object.assign(t, {
    /** A shape of the slide, by where it is: a click of the pointer, as a person does. */
    async clickShape(name) {
      const at = await t.run((el, name) => {
        let info = null;
        for (let i = 0; i < 40 && !info; i++) { const s = el.getShapeInfo(i); if (s?.frame && (name ? s.name === name : s.text)) info = s; }
        const c = el.shadowRoot.querySelector('.us-wrap canvas').getBoundingClientRect(), size = el.getSlideSize();
        return { info, c: { left: c.left, top: c.top, width: c.width, height: c.height }, size };
      }, name);
      // the slide is fitted and centred in the canvas
      const scale = await t.run((el) => el.getZoom()) * 96 / 914400;
      const left = at.c.left + (at.c.width - at.size.width * scale) / 2, top = at.c.top + (at.c.height - at.size.height * scale) / 2;
      const f = at.info.frame;
      await t.page.mouse.click(left + (f.x + f.cx / 2) * scale, top + (f.y + f.cy / 2) * scale);
      await t.settle();
      assert.equal(await t.run((el) => el.getShapeInfo()?.name), at.info.name, 'the shape is selected');
      return at.info;
    },
    async leaveShape() { await t.press('Escape'); assert.equal(await t.run((el) => el.getShapeInfo()), null); },
    chosen: () => t.run((el) => [...el.shadowRoot.querySelectorAll('.uo-eng-strip [data-tab]:not([role=tabpanel])')].find((e) => e.getAttribute('aria-selected') === 'true')?.dataset.tab),
    focus: () => t.run((el) => { const a = el.shadowRoot.activeElement; return !a ? '' : a.tagName === 'CANVAS' ? 'slide' : a.classList.contains('us-notes-text') ? 'notes' : a.dataset.a || a.className || a.tagName; }),
    line: (name) => t.run((el, name) => {
      const e = [...el.shadowRoot.querySelectorAll('.uo-eng [role]')].find((e) => e.getAttribute('aria-label') === name);
      return e && { pressed: e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked'), disabled: e.getAttribute('aria-disabled') };
    }, name),
    surfaces: () => t.run((el) => el.shadowRoot.querySelectorAll('.uo-eng-layer > *').length),
    pref: (name) => t.run((el, name) => localStorage.getItem(`us:slides-demo:${name}`), name),
  });
}

/** Takes the toolbar of a group by its handle and leaves it at a place. */
async function drag(t, name, x, y) {
  const h = await t.there(`name:Mover ${name}`).catch(() => t.there(`name:${name}`));
  await t.page.mouse.move(h.x, h.y);
  await t.page.mouse.down();
  await t.page.mouse.move(x - 40, y - 60, { steps: 8 });
  await t.page.mouse.move(x, y, { steps: 6 });
  await t.page.mouse.up();
  await t.settle();
}

async function shots(folder) {
  mkdirSync(folder, { recursive: true });
  const shoot = async (t, name) => {
    await t.settle(700);
    await t.shot(path.join(folder, `slides-${name}.png`));
    console.log(`slides-${name}.png ${await t.kind()}${[...t.errors, ...t.warnings].map((e) => `\n  ${e}`).join('')}`);
  };
  for (const [look, theme] of [['material', 'light'], ['winui', 'light'], ['material', 'dark'], ['winui', 'dark'], ...(args.includes('--all') ? [['w10', 'light'], ['7-like', 'light'], ['xp-like', 'light'], ['w9x', 'light'], ['w311', 'light'], ['macos', 'light'], ['ios', 'light']] : [])]) {
    const t = await open({ 'ribbon-look': look, theme });
    await t.run((el) => el.selectSlide(3));
    await t.settle(300);
    await shoot(t, `${look}-${theme}-ribbon`);
    await t.clickShape();
    await shoot(t, `${look}-${theme}-shape`);
    await t.click('tab:home');
    await shoot(t, `${look}-${theme}-home-shape`);
    await t.click('name:Organizar');
    await shoot(t, `${look}-${theme}-menu`);
    await t.press('Escape');
    await t.click('name:Formas');
    await shoot(t, `${look}-${theme}-shapes`);
    await t.press('Escape');
    await t.click('tab:transitions');
    await shoot(t, `${look}-${theme}-transitions`);
    await t.click('.uo-gal [data-gal=more], .uo-gal-nav-btn:last-child');
    await shoot(t, `${look}-${theme}-gallery`);
    await t.press('Escape');
    await t.click('tab:view');
    await t.click('name:Barra');
    await t.hover('name:Aparência da faixa');
    await t.settle(400);
    await shoot(t, `${look}-${theme}-looks`);
    await t.press('Escape', 'Escape');
    await t.press('Control+F1');
    await shoot(t, `${look}-${theme}-toolbars`);
    await drag(t, 'Fonte', 620, 430);
    await shoot(t, `${look}-${theme}-toolbars-loose`);
    await t.close();
    const narrow = await open({ 'ribbon-look': look, theme }, { size: [640, 780] });
    await narrow.clickShape();
    await narrow.click('tab:home');
    await shoot(narrow, `${look}-${theme}-narrow`);
    await narrow.close();
  }
}

const clean = (t) => assert.deepEqual([...t.errors, ...t.warnings], []);
const TABS = ['file', 'home', 'insert', 'design', 'transitions', 'animations', 'slideshow', 'view'];
/** The Content-Security-Policy of the desktop app, from its source. */
const desktopPolicy = () => [...readFileSync(path.join(ROOT, 'desktop/main.cjs'), 'utf8').match(/EDITOR_CSP = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).join('; ');
const domTabs = (t) => t.run((el) => [...el.shadowRoot.querySelectorAll('.uo-tabs .uo-tab')].filter((e) => !e.hidden).map((e) => e.dataset.tab));

const tests = {
  async 'the presentation opens with the painted ribbon and its tabs'() {
    const t = await open();
    assert.equal(await t.kind(), 'engine');
    assert.deepEqual(await t.run((el) => [...new Set([...el.shadowRoot.querySelectorAll('.uo-eng-strip [data-tab]:not([role=tabpanel])')].map((e) => e.dataset.tab))]), TABS);
    assert.equal(await t.chosen(), 'home');
    // the slide starts where the strip ends
    const strip = await t.there('.uo-eng-strip'), stage = await t.there('.us-stage');
    assert.ok(Math.abs(stage.top - strip.bottom) < 2, JSON.stringify([strip.bottom, stage.top]));
    clean(t);
  },
  async 'nothing of the ribbon is over what is below it'() {
    for (const form of ['ribbon', 'toolbars']) {
      const t = await open({}, { init: `localStorage.setItem('us:slides-demo:ribbonForm', '${form}');` });
      const over = await t.run((el) => {
        const root = el.shadowRoot, strip = root.querySelector('.uo-eng-strip'), below = strip.getBoundingClientRect().bottom + 1, box = el.getBoundingClientRect(), bad = [];
        for (let y = below; y < box.bottom; y += 9) for (let x = 2; x < box.right; x += 23) if (strip.contains(root.elementFromPoint(x, y))) bad.push([x, y]);
        return bad.length;
      });
      assert.equal(over, 0, `${form}: ${over} places are covered`);
    }
  },
  async 'a shape brings Shape Format, and when it is left the first tab is chosen'() {
    const t = await open();
    assert.equal(await t.at('tab:shape-format'), null);
    await t.clickShape();
    assert.equal(await t.chosen(), 'shape-format');
    await t.click('name:Excluir');
    assert.equal(await t.run((el) => el.getShapeInfo()), null, 'deleted');
    assert.equal(await t.at('tab:shape-format'), null);
    assert.equal(await t.chosen(), 'home');
    await t.press('Control+z');
    await t.clickShape();
    await t.leaveShape();
    assert.equal(await t.chosen(), 'home');
    clean(t);
  },
  async 'bold: what the text is, one press, and the slide keeps the keyboard'() {
    const t = await open();
    await t.clickShape();
    await t.click('tab:home');
    const is = () => t.run((el) => el.getTextFormat().bold);
    const was = await is();
    assert.equal((await t.line('Negrito')).pressed, String(was));
    await t.click('name:Negrito');
    assert.equal(await is(), !was);
    assert.equal((await t.line('Negrito')).pressed, String(!was));
    assert.equal(await t.focus(), 'slide');
    await t.press('Control+z');
    assert.equal(await is(), was);
    assert.equal((await t.line('Negrito')).pressed, String(was));
    await t.leaveShape();
    assert.equal((await t.line('Negrito')).disabled, 'true');
    clean(t);
  },
  async 'the font: size typed, size and family from their lists'() {
    const t = await open();
    await t.clickShape();
    await t.click('tab:home');
    const font = () => t.run((el) => { const f = el.getTextFormat(); return [f.font, f.size]; });
    await t.click('[data-a=size]', { clickCount: 3 });
    await t.page.keyboard.type('47');
    await t.press('Enter');
    assert.equal((await font())[1], 47);
    assert.equal(await t.focus(), 'slide', 'Enter gives the keyboard back');
    // and it is one change: it is undone at once
    await t.press('Control+z');
    assert.notEqual((await font())[1], 47);
    await t.click('[data-a="size:menu"]');
    await t.click('name:28');
    assert.equal((await font())[1], 28);
    await t.click('[data-a=font]');
    // the list is long and scrolls
    await t.run((el) => [...el.shadowRoot.querySelectorAll('.uo-menu .uo-menu-item')].find((e) => e.dataset.a === 'font:Liberation Sans').scrollIntoView({ block: 'center' }));
    await t.click('.uo-menu [data-a="font:Liberation Sans"]');
    assert.equal((await font())[0], 'Liberation Sans');
    assert.equal(await t.run((el) => el.shadowRoot.querySelector('[data-a=font]').textContent.trim().startsWith('Liberation Sans')), true);
    clean(t);
  },
  async 'colours and shapes open their grids, and a pick is done'() {
    const t = await open();
    await t.clickShape();
    await t.click('name:Preenchimento da Forma');
    const swatch = await t.at('.uo-menu .uo-colors button:nth-child(5)');
    assert.ok(swatch, 'the grid of colours is there');
    await t.click('.uo-menu .uo-colors button:nth-child(5)');
    assert.equal(await t.at('.uo-menu'), null);
    assert.equal(await t.run((el) => el.canUndo()), true);
    await t.click('tab:insert');
    const shapes = () => t.run((el) => { let n = 0; while (n < 200 && el.getShapeInfo(n)) n++; return n; });
    const n = await shapes();
    await t.click('name:Formas');
    await t.click('.uo-menu [data-a="shape:heart"]');
    assert.ok(await shapes() > n, 'a heart is in the slide');
    assert.equal(await t.focus(), 'slide');
    clean(t);
  },
  async 'a transition from the gallery, its options, and the seconds typed'() {
    const t = await open();
    await t.click('tab:transitions');
    const now = () => t.run((el) => el.getSlideTransition());
    await t.click('.uo-gal-tile[data-id=push]');
    assert.equal((await now()).type, 'push');
    assert.ok(await t.at('.uo-gal-tile.uo-on[data-id=push]'), 'its tile is the chosen one');
    await t.click('name:Opções de Efeito');
    await t.click('name:Da Esquerda');
    assert.equal((await now()).dir, 'r');
    await t.click('.uo-gal [data-gal=more], .uo-gal-nav-btn:last-child');
    await t.click('.uo-gal-pop .uo-gal-tile[data-id=wheel]');
    assert.equal((await now()).type, 'wheel');
    assert.equal(await t.at('.uo-gal-pop'), null);
    await t.click('[data-a="transition:afterSeconds"]', { clickCount: 3 });
    await t.page.keyboard.type('2,5');
    assert.equal(await t.focus(), 'transition:afterSeconds');
    await t.press('Enter');
    assert.equal((await now()).advanceAfterMs, 2500);
    await t.click('[data-a="transition:afterCheck"]');
    assert.equal((await now()).advanceAfterMs, undefined);
    await t.click('name:Ao clicar com o mouse');
    assert.equal((await now()).advanceOnClick, false);
    clean(t);
  },
  async 'toolbars: the row of a shape does not move the slide below a double click or a drag, and the text being edited goes with the slide'() {
    for (const look of ['material', 'w9x']) {
      const t = await open({ 'ribbon-look': look }, { init: `localStorage.setItem('us:slides-demo:ribbonForm', 'toolbars');` });
      /** The middle of a shape in the window, and where it is in the slide. */
      const where = (i) => t.run((el, i) => {
        const c = el.shadowRoot.querySelector('.us-wrap canvas').getBoundingClientRect(), size = el.getSlideSize(), f = el.getShapeInfo(i).frame, scale = el.getZoom() * 96 / 914400;
        return { x: c.left + (c.width - size.width * scale) / 2 + (f.x + f.cx / 2) * scale, y: c.top + (c.height - size.height * scale) / 2 + (f.y + f.cy / 2) * scale, top: c.top, emu: f.x, scale };
      }, i);
      const [text, dot] = await t.run((el) => ['Text 2', 'Shape 4'].map((name) => { for (let i = 0; i < 40; i++) if (el.getShapeInfo(i)?.name === name) return i; }));
      const at = await where(text);
      await t.page.mouse.click(at.x, at.y);
      await t.page.waitForTimeout(150);
      await t.page.mouse.click(at.x, at.y, { clickCount: 2 });
      assert.equal(await t.run((el) => el.getEditingShape()), text, `${look}: the text that was pressed`);
      // nor after it: its row has its place already, or goes in what is left of the last one
      await t.settle(900);
      assert.deepEqual([(await where(text)).top, (await where(text)).scale], [at.top, at.scale], look);
      assert.ok(await t.at('name:Mover Estilos de Forma'), look);
      // another window is another fit, and the text goes with it
      await t.page.addStyleTag({ content: 'html, body { height: 640px !important; }' });
      await t.settle(300);
      assert.notEqual((await where(text)).scale, at.scale);
      assert.equal(await t.run((el) => el.shadowRoot.querySelector('.us-zoom-pct').textContent), `${Math.round(await t.run((el) => el.getZoom()) * 100)}%`, 'the zoom that is told is that of now');
      const now = await where(text), box = await t.there('.us-wrap [contenteditable]');
      assert.ok(Math.abs(box.x - now.x) < 2 && Math.abs(box.y - now.y) < 2, `${look}: ${JSON.stringify([box, now])}`);
      await t.press('Escape', 'Escape');
      await t.settle(700);
      const from = await where(dot);
      await t.page.mouse.move(from.x, from.y);
      await t.page.mouse.down();
      await t.page.mouse.move(from.x + 100, from.y, { steps: 10 });
      await t.page.mouse.up();
      await t.settle();
      assert.ok(Math.abs(((await where(dot)).emu - from.emu) * from.scale - 100) < 1, `${look}: it goes as far as the pointer`);
      clean(t);
    }
  },
  async 'the notes keep the keyboard while a command runs'() {
    const t = await open();
    await t.click('.us-notes-text');
    assert.equal(await t.focus(), 'notes');
    await t.page.keyboard.type('Olá ');
    await t.click('name:Duplicar slide');
    assert.equal(await t.run((el) => el.getSlideCount()), 13);
    assert.equal(await t.focus(), 'notes');
    clean(t);
  },
  async 'the reading view and the slide sorter, there and back'() {
    const t = await open();
    await t.click('tab:view');
    await t.click('name:Classificação de Slides');
    assert.ok(await t.at('.us-sorter'));
    assert.equal((await t.line('Classificação de Slides')).pressed, 'true');
    await t.click('name:Modo de Exibição de Leitura');
    await t.settle(300);
    assert.equal(await t.at('.uo-eng-strip'), null, 'the bars are out of sight');
    await t.press('Escape');
    await t.settle(300);
    assert.equal(await t.kind(), 'engine');
    assert.ok((await t.there('.uo-eng-strip')).height > 80);
    assert.equal(await t.chosen(), 'view');
    await t.click('tab:home');
    assert.ok(await t.at('name:Colar'));
    clean(t);
  },
  async 'the pill starts the show, and its end gives the ribbon back'() {
    const t = await open();
    await t.click('.us-show-main');
    await t.settle(300);
    assert.equal(await t.run((el) => el.isPresenting()), true);
    await t.press('Escape');
    await t.settle(300);
    assert.equal(await t.run((el) => el.isPresenting()), false);
    await t.click('tab:insert');
    assert.equal(await t.chosen(), 'insert');
    clean(t);
  },
  async 'the File menu is drawn, with its submenu, and Properties opens its dialog'() {
    const t = await open();
    await t.click('tab:file');
    assert.equal(await t.at('.uo-menu'), null);
    await t.hover('name:Baixar');
    await t.settle(500);
    assert.ok(await t.at('name:Documento PDF (.pdf)'));
    await t.click('name:Propriedades…');
    await t.settle(200);
    assert.equal(await t.surfaces(), 0);
    assert.ok(await t.at('dialog[open]'));
    clean(t);
  },
  async 'toolbars: one is loose over the slide, stays there after a reload, and goes with its shape'() {
    const t = await open();
    await t.clickShape();
    await t.press('Control+F1');
    assert.equal(await t.pref('ribbonForm'), 'toolbars');
    assert.equal(await t.focus(), 'slide');
    await drag(t, 'Fonte', 620, 430);
    const was = await t.there('name:Negrito');
    assert.ok(was.top > 380, `loose: ${was.top}`);
    await t.click('name:Itálico');
    assert.equal(await t.run((el) => el.getTextFormat().italic), true);
    await t.click('[data-a=size]', { clickCount: 3 });
    await t.page.keyboard.type('31');
    await t.press('Enter');
    assert.equal(await t.run((el) => el.getTextFormat().size), 31);
    assert.ok(await t.at('name:Avançar'), 'the toolbars of Shape Format are there');
    await t.leaveShape();
    assert.equal(await t.at('name:Avançar'), null, 'and go with the shape');
    await t.load(t.page.url());
    await t.page.addStyleTag({ content: 'universal-slides { height: 100% !important; }' });
    await t.settle(500);
    const again = await t.there('name:Negrito');
    assert.ok(Math.abs(again.top - was.top) < 3 && Math.abs(again.left - was.left) < 3, JSON.stringify([was, again]));
    clean(t);
  },
  async 'a loose toolbar goes neither below the status bar nor out of the component'() {
    const t = await open();
    await t.press('Control+F1');
    await drag(t, 'Edição', 1250, 775);
    const find = await t.there('name:Localizar…'), status = await t.there('.us-bottom');
    assert.ok(find.bottom <= status.top + 1 && find.right <= 1264, JSON.stringify([find, status.top]));
    clean(t);
  },
  async 'the look and the form are chosen in the View tab, and kept'() {
    const t = await open();
    await t.click('tab:view');
    await t.click('name:Barra');
    await t.hover('name:Aparência da faixa');
    await t.settle(500);
    await t.click('name:Windows (WinUI)');
    assert.equal(await t.pref('ribbonLook'), 'winui');
    await t.click('name:Barra');
    await t.click('name:Barras de ferramentas no lugar da faixa');
    assert.equal(await t.pref('ribbonForm'), 'toolbars');
    const high = (await t.there('.uo-eng-strip')).height;
    assert.ok(high < 110, `${high}`);
    // the attribute wins, and the bar is not built again for it
    await t.run((el) => { el.shadowRoot.querySelector('.uo-eng').kept = true; el.setAttribute('ribbon-look', 'w9x'); });
    await t.settle();
    assert.equal(await t.run((el) => { const b = el.shadowRoot.querySelector('.uo-eng'); return `${b.kept} ${getComputedStyle(b).backgroundColor}`; }), 'true rgb(192, 192, 192)');
    clean(t);
  },
  async 'Compact and back: the painted ribbon comes again'() {
    const t = await open();
    await t.run((el) => el.setAttribute('toolbar', 'compact'));
    await t.settle(300);
    assert.equal(await t.kind(), 'none');
    await t.click('.uo-mbtn[data-menu=view]');
    assert.equal(await t.run((el) => [...el.shadowRoot.querySelectorAll('.uo-menu [data-a^="ribbon"]')].length), 0);
    await t.press('Escape');
    await t.run((el) => el.setAttribute('toolbar', 'ribbon'));
    await t.settle(300);
    assert.equal(await t.kind(), 'engine');
    clean(t);
  },
  async 'a plugin, hidden commands, a notice and another language'() {
    const t = await open();
    await t.run((el) => {
      el.use({ id: 'acme', toolbar: () => ({
        commands: [{ id: 'acme:hi', label: { en: 'Hello', pt: 'Olá' }, icon: 'send', run: () => { window.hi = (window.hi ?? 0) + 1; } }],
        ribbon: { tabs: [{ id: 'acme', label: 'Acme', groups: [{ id: 'g', label: 'G', cells: [{ cmd: 'acme:hi', size: 'large' }] }] }] },
      }) });
      el.setAttribute('hidden-commands', 'slide:duplicate design');
      const p = document.createElement('p'); p.textContent = 'Um aviso'; p.className = 'told'; el.setNotice(p, { tone: 'warning' });
    });
    await t.settle(400);
    assert.equal(await t.kind(), 'engine');
    assert.ok(await t.at('.told'));
    assert.equal(await t.at('tab:design'), null);
    assert.equal(await t.at('name:Duplicar slide'), null);
    await t.click('tab:acme');
    await t.click('name:Olá');
    assert.equal(await t.run(() => window.hi), 1);
    await t.run((el) => el.setAttribute('lang', 'es'));
    await t.settle(400);
    assert.ok(await t.at('name:Hello') === null && await t.at('name:Nueva diapositiva'));
    assert.ok(await t.at('.told'), 'the notice is there again');
    clean(t);
  },
  async 'narrow, 600 px: the groups close and their panels work'() {
    const t = await open({}, { size: [600, 760] });
    await t.clickShape();
    await t.click('tab:home');
    if (!await t.at('name:Negrito')) await t.click('name:Fonte');
    const was = await t.run((el) => el.getTextFormat().italic);
    await t.click('name:Itálico');
    assert.equal(await t.run((el) => el.getTextFormat().italic), !was);
    const out = await t.run((el) => el.shadowRoot.querySelector('.us-shell').scrollWidth - el.clientWidth);
    assert.ok(out <= 0, `${out} px out of the component`);
    clean(t);
  },
  async 'dark and light, from the menu: the drawing follows'() {
    const t = await open({ theme: null });
    const strip = () => t.run((el) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.drawImage(el.shadowRoot.querySelector('.uo-eng-strip canvas'), 0, 0); return c.getImageData(3, 3, 1, 1).data[0]; });
    await t.click('tab:view');
    await t.click('name:Tema');
    await t.click('name:Escuro');
    await t.settle(200);
    assert.ok(await strip() < 70);
    await t.click('name:Tema');
    await t.click('name:Claro');
    await t.settle(200);
    assert.ok(await strip() > 200);
    clean(t);
  },
  async 'the policy of the desktop app lets it run'() {
    site.ask.policy = desktopPolicy();
    try {
      // the page of the folder may have a script of its own inside, which that policy refuses: only the ribbon counts here
      const t = await open();
      assert.equal(await t.kind(), 'engine');
    } finally { site.ask.policy = null; }
  },
  async 'without the module, or asked for: the DOM ribbon, with everything in it'() {
    const asked = await open({ 'ribbon-engine': 'dom' });
    assert.equal(await asked.kind(), 'dom');
    assert.deepEqual(await domTabs(asked), TABS);
    clean(asked);
    site.ask.block = /uui-web\.wasm$/;
    try {
      const t = await open();
      assert.equal(await t.kind(), 'dom');
      await t.clickShape();
      assert.ok((await domTabs(t)).includes('shape-format'));
      assert.equal(t.warnings.length, 1);
    } finally { site.ask.block = null; }
  },
  async 'what a sync costs, painted and in the DOM (told, never a failure)'() {
    const init = `window.spent = 0; { const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((now) => { const a = performance.now(); try { f(now); } finally { window.spent += performance.now() - a; } }); }`;
    for (const engine of [null, 'dom']) {
      const t = await open({ 'ribbon-engine': engine }, { init });
      await t.run((el) => el.selectSlide(3));
      await t.settle(300);
      const measure = (what) => t.page.evaluate(async (what) => {
        const el = document.querySelector('universal-slides'), all = [];
        const next = () => new Promise((f) => setTimeout(f, 24));
        for (let i = 0; i < 60; i++) {
          window.spent = 0;
          if (what === 'shape') el.selectShape(i % 2 ? 1 : null); else el.dispatchEvent(new CustomEvent('us-zoom'));
          await next(); await next();
          all.push(window.spent);
        }
        all.sort((a, b) => a - b);
        return `${all[30].toFixed(2)} ms (95%: ${all[57].toFixed(2)})`;
      }, what);
      console.log(`     ${engine ?? 'engine'}: nothing changed ${await measure('none')}, a shape chosen and left ${await measure('shape')}`);
    }
  },
};

const demo = path.join(ROOT, 'slides/packages/slides/demo');
site = await serve(out, demo, path.join(ROOT, 'slides'));
let failed = 0;
try {
  const at = args.indexOf('--shots');
  if (at >= 0) await shots(path.resolve(args[at + 1]));
  else failed = await run(tests);
} finally {
  for (const c of contexts) await c.close().catch(() => {});
  await closeAll();
  await site.close();
}
process.exitCode = failed ? 1 : 0;
