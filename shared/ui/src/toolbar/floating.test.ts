// Ganchos de um motor que desenha a ribbon: menus e painéis dele contam em
// isMenuOpen/closeMenus/closePopover, e a ribbon de DOM entra no lugar quando o
// motor falha — ao criar ou depois —, com os irmãos, a configuração e o aviso.
// O DOM é o falso do Write (sem layout): a aparência fica para os testes no navegador.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom, mouseEvent, type FakeDom, type FakeElement } from '../../../../write/test-support/fake-dom.js';
import { CommandRegistry } from './commands.js';
import { BAR_CSS } from './css.js';
import { closeGallery, renderGallery, type GalleryConfig } from './gallery.js';
import { closeMenuBeside, closeMenus, isMenuOpen, isMenuOpenFor, openMenu, registerFloating, type FloatingLayers } from './menu.js';
import { closePopover, isPopoverOpenFor, openPopover } from './popover.js';
import { createRibbonHead } from './ribbon-head.js';
import { createRibbon } from './ribbon.js';
import type { BarContext, BarHandle, RibbonConfig, RibbonFactory } from './types.js';

let dom: FakeDom;
let undo: (() => void)[] = [];
const el = (tag = 'div'): HTMLElement => document.createElement(tag);
type Fake = FakeElement & { hidden: boolean };
const fake = (e: Node): Fake => e as unknown as Fake;

beforeEach(() => { dom = installFakeDom(); });
afterEach(() => {
  closeGallery();
  closeMenus();
  closePopover();
  for (const f of undo) f();
  undo = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Camadas de um motor de mentira: um menu e um painel que abrem e fecham. */
function layers(over: Partial<FloatingLayers> = {}): { menu: boolean; panel: boolean; calls: string[]; remove: () => void } {
  const s = { menu: false, panel: false, calls: [] as string[], remove: () => {} };
  s.remove = registerFloating({
    menuOpen: () => s.menu,
    closeMenus: () => { s.calls.push('menus'); s.menu = false; },
    closePanels: () => { s.calls.push('panels'); s.panel = false; },
    ...over,
  });
  undo.push(s.remove);
  return s;
}

describe('registerFloating', () => {
  it('o menu do motor conta em isMenuOpen e fecha com closeMenus; fechado, não é chamado', () => {
    const a = layers(), b = layers();
    expect(isMenuOpen()).toBe(false);
    b.menu = true;
    expect(isMenuOpen()).toBe(true);
    closeMenus();
    expect(isMenuOpen()).toBe(false);
    expect(a.calls).toEqual([]);
    expect(b.calls).toEqual(['menus']);
  });

  it('abrir um menu de DOM fecha o do motor; o painel dele fica', () => {
    const f = layers();
    f.menu = f.panel = true;
    const anchor = el('button');
    openMenu([{ label: 'A', onClick: () => {} }], { anchor }, { layer: document.body });
    expect(f.calls).toEqual(['menus']);
    expect(f.panel).toBe(true);
    expect(isMenuOpenFor(anchor)).toBe(true);
  });

  it('ao lado de um item do motor: o menu dele fica, um aperto nele não fecha este, e escolher fecha os dois', () => {
    const f = layers(), run = vi.fn(), closed = vi.fn(), anchor = el('div'), page = el(), layer = el();
    layer.className = 'uo-eng-layer';
    document.body.append(layer, page);
    f.menu = true;
    const open = (): HTMLElement => openMenu([{ label: 'A', onClick: run }], { anchor, side: 'right' }, { layer: document.body, beside: true, onClose: closed })!;
    vi.useFakeTimers();
    open();
    vi.runAllTimers();
    expect([f.menu, f.calls]).toEqual([true, []]);
    fake(layer).dispatchEvent(mouseEvent('mousedown'));
    expect(isMenuOpenFor(anchor)).toBe(true);
    // outro item tem o seu: o motor continua aberto
    open();
    vi.runAllTimers();
    expect([f.menu, closed.mock.calls.length]).toEqual([true, 1]);
    closeMenuBeside();
    expect([isMenuOpenFor(anchor), f.menu, closed.mock.calls.length]).toEqual([false, true, 2]);
    (open().querySelector('.uo-menu-item') as HTMLElement).click();
    expect(run).toHaveBeenCalledTimes(1);
    expect([isMenuOpenFor(anchor), f.menu, f.calls]).toEqual([false, false, ['menus']]);
    // um que não abriu ao lado de nada não é dele
    openMenu([{ label: 'A', onClick: run }], { anchor }, { layer: document.body });
    closeMenuBeside();
    expect(isMenuOpenFor(anchor)).toBe(true);
  });

  it('o que abre de um controle DENTRO de um menu do motor não o fecha: o botão sairia da tela', () => {
    const layer = el(), slot = el(), anchor = el('button');
    layer.className = 'uo-eng-layer';
    document.body.appendChild(layer).appendChild(slot).appendChild(anchor);
    const f = layers({ closeMenus: () => { f.calls.push('menus'); f.menu = false; slot.remove(); } });
    f.menu = true;
    openMenu([{ label: 'A', onClick: () => {} }], { anchor }, { layer: document.body });
    expect([f.calls, anchor.isConnected, isMenuOpenFor(anchor)]).toEqual([[], true, true]);
    // escolher, ou clicar fora, fecha os dois
    closeMenus();
    expect([f.calls, isMenuOpen()]).toEqual([['menus'], false]);
  });

  it('um aperto fora do menu de DOM fecha só ele: o do motor, que contém o gatilho, ouve o mesmo aperto e decide por si', () => {
    vi.useFakeTimers();
    const heard = vi.spyOn(document, 'addEventListener');
    const press = (): void => { for (const [type, f] of heard.mock.calls) if (type === 'mousedown') (f as (e: Event) => void)(mouseEvent('mousedown') as unknown as Event); };
    const layer = el(), inside = el('button'), f = layers();
    layer.className = 'uo-eng-layer';
    document.body.appendChild(layer).appendChild(inside);
    f.menu = true;
    openMenu([{ label: 'A', onClick: () => {} }], { anchor: inside }, { layer: document.body });
    vi.runAllTimers();
    press();
    expect([document.body.querySelector('.uo-menu'), f.calls]).toEqual([null, []]);
    // de um botão da página não há menu do motor em volta: fecha tudo
    heard.mockClear();
    f.menu = false;
    openMenu([{ label: 'A', onClick: () => {} }], { anchor: el('button') }, { layer: document.body });
    vi.runAllTimers();
    f.menu = true;
    press();
    expect([document.body.querySelector('.uo-menu'), f.calls]).toEqual([null, ['menus']]);
  });

  it('a grade de uma galeria também: abre no botão dela, e escolher fecha o menu do motor', () => {
    const layer = el(), slot = el(), picked: string[] = [];
    layer.className = 'uo-eng-layer';
    document.body.appendChild(layer).appendChild(slot);
    const f = layers({ closeMenus: () => { f.calls.push('menus'); f.menu = false; } });
    const registry = new CommandRegistry('en');
    const gal = renderGallery({
      id: 'g', label: 'G', tile: { w: 10, h: 10 }, items: () => [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], render: () => {}, onPick: (id) => { picked.push(id); },
    }, { registry, lang: 'en', layer: document.body, after: () => {} } as unknown as BarContext, true);
    slot.appendChild(gal.el);
    f.menu = true;
    fake(gal.el).querySelectorAll<Fake>('.uo-gal-nav-btn')[2]!.click();
    const pop = document.body.querySelector('.uo-gal-pop');
    expect([f.calls, pop !== null]).toEqual([[], true]);
    fake(pop!).querySelector<Fake>('.uo-gal-tile')!.click();
    expect([picked, f.calls, document.body.querySelector('.uo-gal-pop')]).toEqual([['a'], ['menus'], null]);
  });

  it('closePopover fecha os painéis do motor, com e sem popover de DOM aberto', () => {
    const f = layers();
    f.panel = true;
    closePopover();
    expect(f.panel).toBe(false);

    const anchor = el('button'), home = el(), group = el();
    home.appendChild(group);
    openPopover(anchor, [{ el: group, label: '', home }], document.body);
    f.panel = true;
    closePopover();
    expect(isPopoverOpenFor(anchor)).toBe(false);
    expect(group.parentElement).toBe(home);
    expect(f.panel).toBe(false);
  });

  it('retirado, não conta nem é chamado', () => {
    const f = layers();
    f.menu = true;
    f.remove();
    expect(isMenuOpen()).toBe(false);
    closeMenus();
    closePopover();
    expect(f.calls).toEqual([]);
  });

  it('fechar que chama de volta (o after() do app) não entra em laço e ainda fecha os painéis', () => {
    let n = 0;
    const f = layers({
      closeMenus: () => {
        if (++n > 5) throw new Error('laço');
        closeMenus();
        f.menu = false;
        if (!isMenuOpen()) closePopover();
      },
      closePanels: () => { f.calls.push('panels'); closePopover(); },
    });
    f.menu = true;
    closeMenus();
    expect(n).toBe(1);
    expect(f.calls).toEqual(['panels']);
  });

  it('o menu de DOM que fecha avisa o app já com o menu do motor fechado', () => {
    const f = layers();
    let open: boolean | null = null;
    openMenu([{ label: 'A', onClick: () => {} }], { anchor: el('button') }, { layer: document.body, onClose: () => { open = isMenuOpen(); } });
    f.menu = true;
    closeMenus();
    expect(open).toBe(false);
  });
});

// ───────── createRibbon com motor ─────────

interface Bench { ctx: BarContext; container: HTMLElement; layer: HTMLElement; after: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.spyOn>; cfg: RibbonConfig; ran: string[] }

function bench(ribbonEngine?: RibbonFactory): Bench {
  const ran: string[] = [];
  const registry = new CommandRegistry('en').add({ id: 'bold', label: 'Bold', icon: 'format_bold', run: () => ran.push('bold') });
  const container = el(), layer = el();
  document.body.append(container, layer);
  const after = vi.fn();
  const cfg: RibbonConfig = { qat: ['bold'], tabs: [{ id: 'home', label: 'Home', groups: [{ id: 'font', label: 'Font', items: ['bold'] }] }] };
  return {
    ctx: { registry, lang: 'en', layer, after, ...(ribbonEngine ? { ribbonEngine } : {}) }, container, layer, after, cfg, ran,
    warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
  };
}

/** Motor de mentira: a linha de título de verdade, uma faixa e uma camada. */
function engine(over: Partial<BarHandle> = {}): { factory: RibbonFactory; lost: (why?: unknown) => void; el: HTMLElement; surface: HTMLElement; log: string[] } {
  const e = { log: [] as string[], el: el(), surface: el('canvas'), lost: (() => {}) as (why?: unknown) => void, factory: null as unknown as RibbonFactory };
  e.factory = (container, cfg, ctx, lost) => {
    e.lost = lost;
    const head = createRibbonHead(cfg, ctx);
    e.el.className = 'uo-bar uo-ribbon uo-eng';
    e.el.append(head.titlebar, head.notice);
    container.appendChild(e.el);
    ctx.layer.appendChild(e.surface);
    return {
      el: e.el,
      sync: () => { e.log.push('sync'); head.sync(); },
      relayout: () => { e.log.push('relayout'); },
      setNotice: head.setNotice,
      destroy: () => { e.log.push('destroy'); e.surface.remove(); e.el.remove(); },
      ...over,
    };
  };
  return e;
}

const isDomRibbon = (e: Element): boolean => fake(e).classList.contains('uo-ribbon') && !!fake(e).querySelector('.uo-tabs');
const noticeOf = (e: Element): Fake => fake(e).querySelector<Fake>('.uo-notice')!;

describe('createRibbon', () => {
  it('sem motor é a ribbon de DOM: título, aviso, guias e faixa, nesta ordem', () => {
    const b = bench();
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    expect(fake(bar.el).children.map((c) => c.className)).toEqual(['uo-titlebar', 'uo-notice', 'uo-tabs', 'uo-ribbon-body']);
    expect(b.warn).not.toHaveBeenCalled();
  });

  it('com motor, o handle é o dele e nada da ribbon de DOM é criado', () => {
    const e = engine(), b = bench(e.factory);
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    expect(bar.el).toBe(e.el);
    expect(b.container.children).toHaveLength(1);
    bar.sync();
    bar.relayout();
    const n = el();
    bar.setNotice(n);
    expect(noticeOf(e.el).children).toEqual([n]);
    bar.destroy();
    expect(e.log).toEqual(['sync', 'relayout', 'destroy']);
    expect(b.container.children).toHaveLength(0);
    expect(b.warn).not.toHaveBeenCalled();
  });

  it('a fábrica que lança: entra a de DOM e o que ela deixou pela metade sai', () => {
    const b = bench((container, _cfg, ctx) => {
      container.appendChild(el());
      ctx.layer.appendChild(el('canvas'));
      throw new Error('sem canvas');
    });
    const kept = el();
    b.layer.appendChild(kept);
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    expect(isDomRibbon(bar.el)).toBe(true);
    expect([...b.container.children]).toEqual([bar.el]);
    expect([...b.layer.children]).toEqual([kept]);
    expect(b.warn).toHaveBeenCalledTimes(1);
    expect(b.after).not.toHaveBeenCalled();
  });

  it('lost() ainda dentro da fábrica: a de DOM também', () => {
    const e = engine();
    const b = bench((container, cfg, ctx, lost) => { lost(new Error('trap')); return e.factory(container, cfg, ctx, lost); });
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    expect(isDomRibbon(bar.el)).toBe(true);
    expect([...b.container.children]).toEqual([bar.el]);
    expect(b.layer.children).toHaveLength(0);
    expect(e.log).toEqual(['destroy']);
    expect(b.warn).toHaveBeenCalledTimes(1);
  });

  it('lost() depois: o mesmo handle, o lugar entre os irmãos e o aviso (com o tom)', () => {
    const e = engine(), b = bench(e.factory);
    const first = el(), last = el();
    b.container.appendChild(first);
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    b.container.appendChild(last);
    const msg = el();
    bar.setNotice(msg, 'warning');

    e.lost(new Error('trap'));
    expect(bar.el).not.toBe(e.el);
    expect(isDomRibbon(bar.el)).toBe(true);
    expect([...b.container.childNodes]).toEqual([first, bar.el, last]);
    expect(b.layer.children).toHaveLength(0);
    expect(noticeOf(bar.el).children).toEqual([msg]);
    expect(noticeOf(bar.el).dataset['tone']).toBe('warning');
    expect(noticeOf(bar.el).hidden).toBe(false);
    expect(e.log).toEqual(['destroy']);

    // daqui em diante o handle fala com a ribbon de DOM, e ela funciona
    bar.sync();
    fake(bar.el).querySelector('.uo-rgroup .uo-btn')!.click();
    expect(b.ran).toEqual(['bold']);
    bar.setNotice(null);
    expect(noticeOf(bar.el).hidden).toBe(true);
    bar.destroy();
    expect([...b.container.childNodes]).toEqual([first, last]);
    expect(b.warn).toHaveBeenCalledTimes(1);
  });

  it('um aviso já fechado não volta com a ribbon de DOM', () => {
    const e = engine(), b = bench(e.factory);
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    bar.setNotice(el());
    bar.setNotice(null);
    e.lost();
    expect(noticeOf(bar.el).hidden).toBe(true);
    expect(noticeOf(bar.el).children).toEqual([]);
  });

  it('o widget que devolve sempre o mesmo elemento passa para a ribbon de DOM', () => {
    const e = engine(), b = bench(e.factory);
    const title = el('input');
    b.cfg.title = { widget: () => ({ el: title }) };
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    expect(e.el.contains(title)).toBe(true);
    e.lost();
    expect(bar.el.contains(title)).toBe(true);
  });

  it('o motor que falha no meio de um sync, e cujo destroy também falha', () => {
    const e = engine({ sync: () => e.lost(new Error('trap')), destroy: () => { throw new Error('morto'); } });
    const b = bench(e.factory);
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    expect(() => bar.sync()).not.toThrow();
    expect([...b.container.childNodes]).toEqual([bar.el]);
    expect(isDomRibbon(bar.el)).toBe(true);
  });

  it('o foco que estava no motor volta ao documento; o de fora fica onde está', () => {
    const e = engine(), b = bench(e.factory);
    createRibbon(b.container, b.cfg, b.ctx);
    e.surface.focus();
    e.lost();
    expect(b.after).toHaveBeenCalledTimes(1);

    const e2 = engine(), b2 = bench(e2.factory);
    createRibbon(b2.container, b2.cfg, b2.ctx);
    const outside = el('input');
    document.body.appendChild(outside);
    outside.focus();
    e2.lost();
    expect(b2.after).not.toHaveBeenCalled();
    expect(dom.document.activeElement).toBe(outside);
  });

  it('lost() repetido, ou depois de destroy(), não faz nada', () => {
    const e = engine(), b = bench(e.factory);
    const bar = createRibbon(b.container, b.cfg, b.ctx);
    e.lost();
    const now = bar.el;
    e.lost();
    expect(bar.el).toBe(now);
    expect(b.warn).toHaveBeenCalledTimes(1);

    const e2 = engine(), b2 = bench(e2.factory);
    createRibbon(b2.container, b2.cfg, b2.ctx).destroy();
    e2.lost();
    expect(b2.container.children).toHaveLength(0);
    expect(b2.warn).not.toHaveBeenCalled();
  });
});

// ───────── galeria comandada de fora ─────────

describe('renderGallery: setCols e setSmall', () => {
  const cfg = (over: Partial<GalleryConfig> = {}): GalleryConfig => ({
    id: 'styles', label: 'Styles', items: () => Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, label: `Style ${i}` })),
    render: () => {}, onPick: () => {}, selected: () => 's7', tile: { w: 80, h: 60 }, maxCols: 7, minCols: 3, ...over,
  });
  const columns = (g: { el: HTMLElement }): unknown => fake(g.el).querySelector('.uo-gal-grid')!.style.gridTemplateColumns;
  const trigger = (g: { el: HTMLElement }): Fake | null => fake(g.el).querySelector('.uo-gal-trigger');

  it('setCols fica entre o mínimo e o máximo e concorda com fit', () => {
    const g = renderGallery(cfg(), bench().ctx, true);
    g.sync();
    expect(columns(g)).toBe('repeat(7, 80px)');
    g.setCols(5);
    expect(columns(g)).toBe('repeat(5, 80px)');
    g.setCols(1);
    expect(columns(g)).toBe('repeat(3, 80px)');
    g.setCols(99);
    expect(columns(g)).toBe('repeat(7, 80px)');
    g.fit(82); // uma miniatura e o vão
    expect(columns(g)).toBe('repeat(6, 80px)');
  });

  it('setSmall troca a faixa pelo botão com o item atual, no mesmo elemento, e volta', () => {
    const g = renderGallery(cfg(), bench().ctx, true);
    g.sync();
    expect(trigger(g)).toBeNull(); // só nasce se alguém pedir
    const root = fake(g.el), view = root.querySelector<Fake>('.uo-gal-view')!, nav = root.querySelector<Fake>('.uo-gal-nav')!;
    g.setSmall(true);
    expect([view.hidden, nav.hidden, trigger(g)!.hidden]).toEqual([true, true, false]);
    expect(trigger(g)!.getAttribute('aria-haspopup')).toBe('listbox');
    expect(root.hasAttribute('role')).toBe(false);
    g.setSmall(false);
    expect([view.hidden, nav.hidden, trigger(g)!.hidden]).toEqual([false, false, true]);
    expect(root.getAttribute('role')).toBe('listbox');
    expect(root.getAttribute('aria-label')).toBe('Styles');
    g.setSmall(true);
    expect(root.querySelectorAll('.uo-gal-trigger')).toHaveLength(1);
  });

  it('o botão da forma pequena abre a grade, e a troca de forma a fecha', () => {
    const b = bench();
    const g = renderGallery(cfg(), b.ctx, true);
    g.sync();
    g.setSmall(true);
    trigger(g)!.dispatchEvent(mouseEvent('click'));
    expect(fake(b.layer).querySelectorAll('.uo-gal-pop')).toHaveLength(1);
    g.setSmall(false);
    expect(fake(b.layer).querySelectorAll('.uo-gal-pop')).toHaveLength(0);
  });

  it('desabilitada, o botão não abre', () => {
    const b = bench();
    let on = false;
    const g = renderGallery(cfg({ isEnabled: () => on }), b.ctx, true);
    g.sync();
    g.setSmall(true);
    trigger(g)!.click();
    expect(fake(b.layer).querySelector('.uo-gal-pop')).toBeNull();
    on = true;
    g.sync();
    trigger(g)!.click();
    expect(fake(b.layer).querySelector('.uo-gal-pop')).not.toBeNull();
  });

  it('na barra compacta (já pequena) os dois não mudam nada', () => {
    const g = renderGallery(cfg(), bench().ctx, false);
    g.sync();
    const cls = g.el.className;
    g.setSmall(false);
    g.setCols(4);
    expect(g.el.className).toBe(cls);
    expect(g.el.hidden).toBe(false);
  });
});

it('o CSS das barras tem a faixa, a camada e os slots do motor', () => {
  for (const s of ['.uo-eng-strip', '.uo-eng-layer', '.uo-eng-slot', '--uo-ctl-h', '.uo-gal-small']) expect(BAR_CSS).toContain(s);
});
