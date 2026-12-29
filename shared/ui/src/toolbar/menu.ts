// Menu flutuante (Material Design 3) das barras, da barra de menus e do menu
// de contexto — um só motor (antes: menu.ts e context-menu.ts copiados nos
// demos do Write e do Sheet). Submenus, teclado (setas, Enter, Esc) e um menu
// aberto por vez. Funciona dentro de shadow root: o "clique fora" usa
// composedPath(), não contains() (o alvo chega retargetado ao host).
import type { UiLang } from '../i18n.js';
import { DEFAULT_UI_LANG, pickLabels } from '../i18n.js';
import type { CommandRegistry } from './commands.js';
import { symbol } from './icons.js';
import type { Lbl, MenuEntry, MenuItem, MenuSource } from './types.js';

export type MenuAt = { x: number; y: number } | { anchor: HTMLElement; side?: 'below' | 'right' };

export interface MenuOptions {
  lang?: UiLang;
  /** resolve ids de comando e separadores '-' */
  registry?: CommandRegistry;
  /** onde pendurar o menu (padrão: document.body); precisa do CSS das barras */
  layer?: HTMLElement;
  /** chamado quando o menu raiz fecha (por ação, Esc ou clique fora) */
  onClose?: () => void;
  /** foca o 1º item (aberto pelo teclado) */
  focus?: boolean;
  /** setas ←/→ no nível 0 (barra de menus troca de menu) */
  onNavigate?: (dir: -1 | 1) => void;
  /** abre ao lado de um item de um menu do motor, que continua aberto: ele fecha junto só
   *  quando algo é escolhido, e um aperto nele não fecha este (o motor avisa quando) */
  beside?: boolean;
}

/** `drill`: o submenu abriu NO LUGAR do menu pai (tela estreita), que fica oculto */
interface Level { el: HTMLElement; items: MenuItem[]; parentBtn?: HTMLElement; drill?: boolean }

/** Abaixo desta largura (px) não cabe submenu ao lado: ele abre no lugar do pai,
 *  com "← voltar" no topo (como os apps do Google no celular). */
const DRILL_BELOW = 600;

let stack: Level[] = [];
let rootOpts: MenuOptions | null = null;
let rootAnchor: HTMLElement | null = null;
let detach: (() => void) | null = null;
let hoverTimer = 0;

/** Menus e painéis que não são destes módulos (os de um motor que desenha a barra). */
export interface FloatingLayers {
  menuOpen(): boolean;
  closeMenus(): void;
  /** fecha o que faz o papel do popover (grupo recolhido, "⋮"); sem nada aberto, não faz nada */
  closePanels(): void;
}

const floating = new Set<FloatingLayers>();

/** Faz isMenuOpen, closeMenus e closePopover valerem também para estas camadas;
 *  devolve a função que as retira. */
export function registerFloating(layers: FloatingLayers): () => void {
  floating.add(layers);
  return () => { floating.delete(layers); };
}

// fechar pode chamar de volta quem mandou fechar (o after() do app): uma volta por vez
let closingMenus = false, closingPanels = false;

function closeFloatingMenus(): void {
  if (closingMenus) return;
  closingMenus = true;
  try { for (const f of [...floating]) if (f.menuOpen()) f.closeMenus(); } finally { closingMenus = false; }
}

/** Uso do popover.ts (closePopover). */
export function closeFloatingPanels(): void {
  if (closingPanels) return;
  closingPanels = true;
  try { for (const f of [...floating]) f.closePanels(); } finally { closingPanels = false; }
}

/** Um controle em DOM pode estar DENTRO de um menu do motor (o painel ao lado do menu
 *  de uma aba): fechá-lo tiraria da tela o botão que está abrindo algo. A camada do
 *  motor é .uo-eng-layer (css.ts). */
const inFloatingLayer = (anchor: HTMLElement | null): boolean => !!anchor?.closest('.uo-eng-layer');

/** Fecha os menus do motor em que está este controle, se está em algum. */
export function closeMenusAround(el: HTMLElement): void { if (inFloatingLayer(el)) closeFloatingMenus(); }

export function isMenuOpen(): boolean { return stack.length > 0 || [...floating].some((f) => f.menuOpen()); }

/** O menu aberto saiu deste gatilho? (para o gatilho alternar abrir/fechar) */
export function isMenuOpenFor(anchor: HTMLElement): boolean { return stack.length > 0 && rootAnchor === anchor; }

export function closeMenus(): void { closeMenusFor(null); }

/** closeMenus para quem vai abrir algo neste gatilho: o menu do motor que o contém fica. */
export function closeMenusFor(anchor: HTMLElement | null): void {
  window.clearTimeout(hoverTimer);
  for (const l of stack) l.el.remove();
  stack = [];
  rootAnchor = null;
  detach?.();
  detach = null;
  const o = rootOpts;
  rootOpts = null;
  if (!inFloatingLayer(anchor)) closeFloatingMenus();
  o?.onClose?.();
}

/** Fecha o menu aberto ao lado de um item do motor (MenuOptions.beside); o do motor fica. */
export function closeMenuBeside(): void { if (rootOpts?.beside) closeOwnMenus(); }

/** Fecha só os menus em DOM. */
function closeOwnMenus(): void {
  const was = closingMenus;
  closingMenus = true;
  try { closeMenus(); } finally { closingMenus = was; }
}

const labelText = (l: Lbl | undefined, lang: UiLang): string =>
  l === undefined ? '' : typeof l === 'string' ? l : pickLabels(lang, l);

function resolveItems(src: MenuSource | MenuItem[], opts: MenuOptions): MenuItem[] {
  const entries: MenuEntry[] = typeof src === 'function' ? src() : src;
  if (opts.registry) return opts.registry.resolve(entries);
  return entries.filter((e): e is MenuItem => typeof e !== 'string' && !e.hidden);
}

function closeFrom(level: number): void {
  while (stack.length > level) {
    const l = stack.pop()!;
    l.el.remove();
    if (l.drill) stack[stack.length - 1]?.el.style.removeProperty('visibility');
  }
}

const isRtl = (el: Element): boolean => getComputedStyle(el).direction === 'rtl';

function place(menu: HTMLElement, at: MenuAt): void {
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  const vw = window.innerWidth, vh = window.innerHeight;
  // da direita para a esquerda, "ao lado" é à esquerda, e "abaixo" alinha pela direita
  const rtl = isRtl(menu);
  let x: number, y: number;
  if ('anchor' in at) {
    const r = at.anchor.getBoundingClientRect();
    if (at.side === 'right') {
      const after = r.right - 2, before = r.left - mw + 2;
      x = rtl ? before : after; y = r.top - (menu.classList.contains('uo-menu-beside') ? 0 : 5);
      if (rtl ? x < 8 : x + mw > vw - 8) x = rtl ? Math.min(after, vw - mw - 8) : Math.max(8, before);
      if (y + mh > vh - 8) y = Math.max(8, vh - mh - 8);
    } else {
      x = rtl ? r.right - mw : r.left; y = r.bottom + 4;
      if (y + mh > vh - 8) y = r.top - mh - 4 >= 8 ? r.top - mh - 4 : Math.max(8, vh - mh - 8);
    }
  } else {
    x = at.x; y = at.y;
    if (y + mh > vh - 8) y = Math.max(8, y - mh);
  }
  if (x + mw > vw - 8) x = Math.max(8, vw - mw - 8);
  menu.style.left = `${Math.max(8, x)}px`;
  menu.style.top = `${Math.max(8, y)}px`;
}

function focusables(el: HTMLElement): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>(':scope > .uo-menu-item:not([disabled])')];
}

function build(items: MenuItem[], level: number, opts: MenuOptions): HTMLElement {
  const lang = opts.lang ?? DEFAULT_UI_LANG;
  const menu = document.createElement('div');
  menu.className = 'uo-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('part', 'menu');
  for (const it of items) {
    if (it.sep) {
      const s = document.createElement('div');
      s.className = 'uo-menu-sep';
      s.setAttribute('role', 'separator');
      menu.appendChild(s);
      continue;
    }
    if (it.content) {
      const box = document.createElement('div');
      box.className = 'uo-menu-content';
      box.appendChild(it.content(closeMenus));
      menu.appendChild(box);
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uo-menu-item';
    if (it.id) b.dataset['a'] = it.id;
    b.setAttribute('role', it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem');
    if (it.checked !== undefined) b.setAttribute('aria-checked', String(!!it.checked));
    if (it.disabled) b.disabled = true;
    if (it.checked) b.classList.add('checked');
    const lead = document.createElement('span');
    lead.className = 'lead';
    if (it.swatch !== undefined) {
      const sw = document.createElement('span');
      sw.className = 'sw';
      if (it.swatch) sw.style.background = it.swatch;
      else sw.style.borderStyle = 'dashed';
      lead.appendChild(sw);
    } else if (it.icon) lead.innerHTML = symbol(it.icon);
    else if (it.checked) lead.innerHTML = symbol('check');
    const lb = document.createElement('span');
    lb.className = 'lb';
    lb.textContent = labelText(it.label, lang);
    b.append(lead, lb);
    if (it.submenu) {
      b.setAttribute('aria-haspopup', 'menu');
      const ar = document.createElement('span');
      ar.className = 'sc';
      ar.innerHTML = symbol('chevron_right');
      b.appendChild(ar);
    } else if (it.shortcut) {
      const sc = document.createElement('span');
      sc.className = 'sc';
      sc.textContent = it.shortcut;
      b.appendChild(sc);
    }
    if (customElements.get('u-ripple') && !it.disabled) b.appendChild(document.createElement('u-ripple'));
    b.addEventListener('mousedown', (e) => e.preventDefault());
    const openSub = (focus: boolean): void => {
      window.clearTimeout(hoverTimer);
      if (stack[level + 1]?.parentBtn === b) return;
      closeFrom(level + 1);
      const sub = resolveItems(it.submenu as MenuSource, opts);
      if (!sub.length) return;
      const el = build(sub, level + 1, opts);
      const parent = stack[level]?.el;
      const drill = !!parent && window.innerWidth < DRILL_BELOW;
      if (drill) {
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'uo-menu-item uo-menu-back';
        back.innerHTML = `<span class="lead">${symbol('arrow_back')}</span>`;
        const lb = document.createElement('span');
        lb.className = 'lb';
        lb.textContent = labelText(it.label, lang);
        back.appendChild(lb);
        back.addEventListener('mousedown', (e) => e.preventDefault());
        back.addEventListener('click', (e) => { e.stopPropagation(); closeFrom(level + 1); b.focus(); });
        el.prepend(back);
      }
      (opts.layer ?? document.body).appendChild(el);
      if (drill) {
        el.style.minWidth = `${parent.offsetWidth}px`;
        place(el, { x: parent.getBoundingClientRect().left, y: parent.getBoundingClientRect().top });
        parent.style.visibility = 'hidden';
      } else place(el, { anchor: b, side: 'right' });
      stack.push({ el, items: sub, parentBtn: b, drill });
      if (focus) focusables(el)[0]?.focus();
    };
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (it.submenu) { openSub(false); return; }
      closeMenus();
      it.onClick?.();
    });
    b.addEventListener('mouseenter', () => {
      window.clearTimeout(hoverTimer);
      // tela estreita: o submenu toma o lugar do menu — só abre com clique/toque
      if (it.submenu) { if (window.innerWidth >= DRILL_BELOW) hoverTimer = window.setTimeout(() => openSub(false), 160); }
      else if (stack.length > level + 1) hoverTimer = window.setTimeout(() => closeFrom(level + 1), 220);
    });
    (b as HTMLButtonElement & { _openSub?: (f: boolean) => void })._openSub = it.submenu ? openSub : undefined;
    menu.appendChild(b);
  }
  return menu;
}

/** Abre um menu (fecha qualquer outro). Devolve o elemento do menu raiz. */
export function openMenu(src: MenuSource | MenuItem[], at: MenuAt, opts: MenuOptions = {}): HTMLElement | null {
  // o menu do motor de onde este sai fica
  if (opts.beside) closeOwnMenus();
  else closeMenusFor('anchor' in at ? at.anchor : null);
  const items = resolveItems(src, opts);
  if (!items.length) return null;
  const el = build(items, 0, opts);
  if (opts.beside) el.classList.add('uo-menu-beside');
  (opts.layer ?? document.body).appendChild(el);
  place(el, at);
  stack = [{ el, items }];
  rootOpts = opts;
  rootAnchor = 'anchor' in at ? at.anchor : null;
  if (opts.focus) focusables(el)[0]?.focus();

  const inMenus = (e: Event): boolean => {
    const path = e.composedPath();
    return stack.some((l) => path.includes(l.el)) || (!!rootAnchor && path.includes(rootAnchor));
  };
  // só este menu: o do motor que contém o gatilho recebe o mesmo aperto e decide por si
  const onDown = (e: Event): void => {
    if (inMenus(e)) return;
    if (opts.beside && e.composedPath().some((n) => n instanceof Element && n.classList.contains('uo-eng-layer'))) return;
    closeMenusFor(rootAnchor);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!stack.length) return;
    const top = stack[stack.length - 1]!;
    const items = focusables(top.el);
    const active = top.el.getRootNode() instanceof ShadowRoot
      ? (top.el.getRootNode() as ShadowRoot).activeElement
      : document.activeElement;
    const i = items.indexOf(active as HTMLButtonElement);
    const handled = (): void => { e.preventDefault(); e.stopPropagation(); };
    const back = isRtl(top.el) ? 'ArrowRight' : 'ArrowLeft';
    switch (e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? (e.key === back ? 'ArrowLeft' : 'ArrowRight') : e.key) {
      case 'Escape':
        handled();
        if (stack.length > 1) { const p = top.parentBtn; closeFrom(stack.length - 1); p?.focus(); } else if (opts.beside) closeMenuBeside(); else closeMenus();
        break;
      case 'ArrowDown': handled(); items[(i + 1) % items.length]?.focus(); break;
      case 'ArrowUp': handled(); items[(i - 1 + items.length) % items.length]?.focus(); break;
      case 'Home': handled(); items[0]?.focus(); break;
      case 'End': handled(); items[items.length - 1]?.focus(); break;
      case 'ArrowRight': {
        handled();
        const open = (items[i] as HTMLButtonElement & { _openSub?: (f: boolean) => void } | undefined)?._openSub;
        if (open) open(true);
        else rootOpts?.onNavigate?.(1);
        break;
      }
      case 'ArrowLeft':
        handled();
        if (stack.length > 1) { const p = top.parentBtn; closeFrom(stack.length - 1); p?.focus(); } else if (opts.beside) closeMenuBeside(); else rootOpts?.onNavigate?.(-1);
        break;
      case 'Enter': case ' ':
        if (i >= 0) { handled(); items[i]!.click(); }
        break;
      case 'Tab': handled(); closeMenus(); break;
    }
  };
  const onBlur = (): void => closeMenus();
  // O menu acompanha o botão: no celular a janela muda de altura o tempo todo (teclado
  // virtual, barras do navegador aparecendo) e as barras sticky se mexem junto; só a
  // LARGURA mudando, ou o botão saindo da tela, fecha.
  const width0 = window.innerWidth;
  const follow = (): void => {
    if (!rootAnchor || !stack.length) return;
    const r = rootAnchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || (!r.width && !r.height)) { closeMenus(); return; }
    const root = stack[0]!.el;
    place(root, at);
    for (const l of stack.slice(1)) {
      if (l.drill) { l.el.style.left = root.style.left; l.el.style.top = root.style.top; }
      else if (l.parentBtn) place(l.el, { anchor: l.parentBtn, side: 'right' });
    }
  };
  const onResize = (): void => { if (Math.abs(window.innerWidth - width0) > 1) closeMenus(); else follow(); };
  // menu de contexto (num ponto, sem botão): a página rolando o deixaria solto, então fecha —
  // menos a rolagem logo depois de abrir (o caret revelado)
  const openedAt = performance.now();
  const onScroll = (e: Event): void => {
    if (inMenus(e)) return;
    if (!rootAnchor) { if (performance.now() - openedAt > 400) closeMenus(); return; }
    follow();
  };
  const t = window.setTimeout(() => {
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('contextmenu', onDown, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
  }, 0);
  document.addEventListener('keydown', onKey, true);
  detach = () => {
    window.clearTimeout(t);
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('contextmenu', onDown, true);
    document.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('blur', onBlur);
  };
  return el;
}
