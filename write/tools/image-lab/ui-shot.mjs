// Conferência da frente Imagem no navegador (Chromium headless, sem janela):
// abre o demo do editor (servidor do demo no ar, porta 8099 — launch.json
// "write-demo"), carrega um .docx do oráculo, roda um cenário e grava capturas
// em %TEMP%/pic-shots.
//
//   node tools/image-lab/ui-shot.mjs <cenário> [--doc inline] [--lang en|pt] [--width 1440] [--toolbar ribbon|compact]
//
// Cenários: select, wrap, rotate, resize, layout, alt, context, drag.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { chromium } = createRequire(path.join(ROOT, 'slides', 'package.json'))('playwright');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const scenario = args[0] ?? 'select';
const lang = opt('--lang', 'pt');
const width = Number(opt('--width', 1440));
const toolbar = opt('--toolbar', 'ribbon');
const doc = opt('--doc', 'inline');
const out = path.join(tmpdir(), 'pic-shots');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1, locale: lang === 'pt' ? 'pt-BR' : 'en-US' });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) logs.push(m.text()); });
page.on('pageerror', (e) => logs.push(String(e.stack ?? e)));
await page.addInitScript(([tb]) => { localStorage.setItem('uw:write-demo:toolbar', tb); }, [toolbar]);
await page.goto(`http://localhost:8099/packages/editor/demo/index.html?lang=${lang}`);
await page.waitForFunction(() => document.title.includes('Catalogo'), null, { timeout: 30000 });
// o documento do oráculo, fora do Modo Protegido
await page.evaluate(async (name) => {
  const wn = document.querySelector('universal-write');
  wn.setAttribute('ribbon-engine', 'dom'); // the scenarios press what is DOM
  const r = await fetch(`/tools/image-lab/.out/${name}.docx`);
  await wn.loadDocx(new Uint8Array(await r.arrayBuffer()), { protected: false });
}, doc);
await page.waitForTimeout(1200);
const shot = async (name) => {
  const f = path.join(out, `${scenario}-${name}-${lang}-${toolbar}.png`);
  await page.screenshot({ path: f });
  console.log('captura', f);
};
/** Centro (px da janela) da 1ª imagem do motor (itens de imagem da página). */
const picCenter = () => page.evaluate(() => {
  const wn = document.querySelector('universal-write');
  const eng = wn.eng;
  const scale = 96 / 1440 * wn.zoom;
  for (let pg = 0; pg < eng.result.pages.length; pg++) {
    const it = eng.result.pages[pg].items.find((i) => i.t === 'image');
    if (!it) continue;
    const r = wn.canvases[pg].getBoundingClientRect();
    return { x: r.left + (it.x + it.w / 2) * scale, y: r.top + (it.y + it.h / 2) * scale, w: it.w * scale, h: it.h * scale };
  }
  return null;
});
const state = () => page.evaluate(() => {
  const s = document.querySelector('universal-write').selectedImage();
  return s && { inline: s.inline, wrap: s.wrap, w: s.widthPt, h: s.heightPt, rot: s.rotation, alt: s.altText };
});

const c = await picCenter();
if (!c) { console.log('sem imagem'); await browser.close(); process.exit(1); }
if (scenario === 'view') {
  // só o desenho da imagem (recorte da página em volta dela)
  const r = { x: Math.max(0, c.x - c.w), y: Math.max(0, c.y - c.h), width: c.w * 2, height: c.h * 2.4 };
  const f = path.join(out, `view-${doc}.png`);
  await page.screenshot({ path: f, clip: r });
  console.log('captura', f);
  if (logs.length) console.log(['ERROS:', ...logs].join('\n'));
  await browser.close();
  process.exit(0);
}
await page.mouse.click(c.x, c.y);
await page.waitForTimeout(400);
console.log('selecionada:', JSON.stringify(await state()));
if (scenario === 'select') await shot('selected');
if (scenario === 'wrap') {
  await page.evaluate(() => document.querySelector('universal-write').setImageWrap('square'));
  await page.waitForTimeout(500);
  console.log('depois:', JSON.stringify(await state()));
  await shot('square');
}
if (scenario === 'wrapkind') {
  const kind = opt('--kind', 'tight');
  await page.evaluate((k) => document.querySelector('universal-write').setImageWrap(k), kind);
  await page.waitForTimeout(500);
  console.log('polígono:', JSON.stringify(await page.evaluate(() => document.querySelector('universal-write').selectedImage()?.format.polygon)));
  await shot(kind);
}
if (scenario === 'wrappoints') {
  await page.evaluate(() => document.querySelector('universal-write').startEditWrapPoints());
  await page.waitForTimeout(400);
  await shot('mode');
  // arrasta o canto de cima à direita 60 px para dentro e para baixo
  const tr = await picCenter();
  const x0 = tr.x + tr.w / 2 - 1, y0 = tr.y - tr.h / 2 + 1;
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 - 60, y0 + 60, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('polígono:', JSON.stringify(await page.evaluate(() => document.querySelector('universal-write').selectedImage()?.format.polygon)));
  await shot('dragged');
}
if (scenario === 'selpane') {
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:selectionPane"]')?.click());
  await page.waitForTimeout(500);
  await shot('pane');
  console.log('itens:', JSON.stringify(await page.evaluate(() => document.querySelector('universal-write').selectionPaneItems())));
  // oculta o 2º da lista pelo olho
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelectorAll('.uo-sel-row button')[1]?.click());
  await page.waitForTimeout(500);
  await shot('hidden');
  console.log('avançar habilitado:', await page.evaluate(() => !document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:forward"]')?.disabled));
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:align"]')?.click());
  await page.waitForTimeout(400);
  await shot('align');
}
if (scenario === 'fmtpane') {
  const tab = opt('--tab', 'effects');
  await page.evaluate((t) => document.querySelector('universal-write').shadowRoot.querySelector(`[data-a="pic:format:${t}"]`)?.click(), tab);
  await page.waitForTimeout(500);
  if (tab === 'effects') {
    await page.evaluate(() => document.querySelector('universal-write').setImageEffect('shadow', 'outer-br'));
    await page.waitForTimeout(1500);
  }
  await shot(tab);
  console.log('formato:', JSON.stringify(await page.evaluate(() => document.querySelector('universal-write').selectedImage()?.format.effects)));
  console.log('item:', JSON.stringify(await page.evaluate(() => { const wn = document.querySelector('universal-write'); const it = wn.eng?.result.pages[0].items.find((i) => i.t === 'image'); return it ? { pic: it.pic, x: it.x, w: it.w, img: !!it.image } : 'sem motor'; })));
}
if (scenario === 'rotate') {
  // alça de girar: 22 px acima do meio da borda de cima
  const hx = c.x, hy = c.y - c.h / 2 - 22;
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx + 60, hy + 10, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('depois:', JSON.stringify(await state()));
  await shot('rotated');
}
if (scenario === 'resize') {
  const hx = c.x + c.w / 2, hy = c.y + c.h / 2;
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx + 50, hy + 50, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('depois:', JSON.stringify(await state()));
  await shot('resized');
}
if (scenario === 'layout') {
  await page.evaluate(() => {
    const wn = document.querySelector('universal-write');
    wn.shadowRoot.querySelector('[data-a="pic:layout"]')?.click();
  });
  await page.waitForTimeout(600);
  await shot('dialog');
}
if (scenario === 'alt') {
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:alt"]')?.click());
  await page.waitForTimeout(600);
  await shot('pane');
}
if (scenario === 'fxmenu' || scenario === 'border') {
  // Efeitos de Imagem › <submenu> (--sub shadow|reflection|glow|soft) ou Borda da Imagem
  const sub = opt('--sub', 'shadow');
  await page.evaluate((s) => document.querySelector('universal-write').shadowRoot.querySelector(`[data-a="${s === 'border' ? 'pic:border' : 'pic:effects'}"]`)?.click(), scenario);
  await page.waitForTimeout(400);
  if (scenario === 'fxmenu') {
    const box = await page.evaluate((s) => {
      const root = document.querySelector('universal-write').shadowRoot;
      const el = [...root.querySelectorAll('[data-id], [data-a]')].find((e) => (e.dataset.id ?? e.dataset.a) === `pic:fx:${s}`);
      const r = el?.getBoundingClientRect();
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    }, sub);
    if (box) { await page.mouse.move(box.x, box.y); await page.waitForTimeout(700); }
  }
  await shot(scenario === 'border' ? 'border' : sub);
}
if (scenario === 'adjust') {
  // Ajustar › Correções | Cor | Transparência (--sub corrections|color|transparency),
  // e com --pick <id da miniatura> aplica e captura a página
  const sub = opt('--sub', 'corrections');
  await page.evaluate((s) => document.querySelector('universal-write').shadowRoot.querySelector(`[data-a="pic:${s}"]`)?.click(), sub);
  await page.waitForTimeout(700);
  await shot(sub);
  const pick = opt('--pick');
  if (pick) {
    await page.evaluate((id) => {
      const root = document.querySelector('universal-write').shadowRoot;
      [...root.querySelectorAll('[data-id]')].find((e) => e.dataset.id === id)?.click();
    }, pick);
    await page.waitForTimeout(1500);
    console.log('a14:', JSON.stringify(await page.evaluate(() => document.querySelector('universal-write').selectedImage()?.format.blip)));
    await shot(`picked-${pick.replace(/[:.]/g, '_')}`);
  }
}
if (scenario === 'crop') {
  // botão Cortar → arrasta a alça do meio da direita 50 px para dentro e a de
  // baixo 30 px para cima; depois arrasta a imagem 20 px (move dentro do quadro)
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:crop:mode"]')?.click());
  await page.waitForTimeout(400);
  await shot('mode');
  const drag = async (x0, y0, dx, dy) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 + dx, y0 + dy, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400); };
  await drag(c.x + c.w / 2 - 2, c.y, -50, 0);
  await drag(c.x - 25, c.y + c.h / 2 - 2, 0, -30);
  await shot('cropped');
  await drag(c.x - 30, c.y - 10, 20, 0);
  await shot('panned');
  console.log('depois:', JSON.stringify(await state()), JSON.stringify(await page.evaluate(() => document.querySelector('universal-write').selectedImage()?.format.srcRect)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await shot('done');
}
if (scenario === 'shapecrop') {
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:crop:mode:menu"]')?.click());
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => {
    const el = [...document.querySelector('universal-write').shadowRoot.querySelectorAll('[data-id], [data-a]')].find((e) => (e.dataset.id ?? e.dataset.a) === 'pic:crop:shape');
    const r = el?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  });
  if (box) { await page.mouse.move(box.x, box.y); await page.waitForTimeout(700); }
  await shot('gallery');
  await page.evaluate(() => [...document.querySelector('universal-write').shadowRoot.querySelectorAll('[data-id]')].find((e) => e.dataset.id === 'ellipse')?.click());
  await page.waitForTimeout(600);
  await shot('ellipse');
}
if (scenario === 'compress') {
  await page.evaluate(() => document.querySelector('universal-write').shadowRoot.querySelector('[data-a="pic:compress"]')?.click());
  await page.waitForTimeout(600);
  await shot('dialog');
}
if (scenario === 'context') {
  await page.mouse.click(c.x, c.y, { button: 'right' });
  await page.waitForTimeout(500);
  await shot('menu');
}
if (scenario === 'drag') {
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 150, c.y + 120, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('depois:', JSON.stringify(await state()));
  await shot('dragged');
}
if (scenario === 'save') {
  // várias operações e a gravação: o .docx sai em .out/ui-saved.docx (para o Word abrir)
  const b64 = await page.evaluate(() => {
    const wn = document.querySelector('universal-write');
    wn.setImageWrap('square');
    wn.setImageAltText({ text: 'Quadrantes coloridos' });
    wn.setImageRotation(15);
    wn.setImagePosition('top-right');
    const bytes = wn.saveDocx();
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const { writeFileSync } = await import('node:fs');
  const f = path.join(ROOT, 'write', 'tools', 'image-lab', '.out', 'ui-saved.docx');
  writeFileSync(f, Buffer.from(b64, 'base64'));
  console.log('gravado', f);
}
if (logs.length) console.log('ERROS:\n' + logs.join('\n'));
await browser.close();
