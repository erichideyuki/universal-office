// The look of the engine, from the page and back. Material takes the colours of the page (the tokens --u-color-* and the --uo-* that
// a host sets), whatever they are made of: a probe has the browser resolve them. The other looks have their own colours, which go to
// the DOM beside the drawing (menus, fields, title row) as --uo-*.
import { schemeFromProbeColor } from '../../color-scheme.js';
import type { Font, Look } from './contract.js';
import { hexColor } from './state.js';

/** Colour roles of Material 3, and the --uo-* that stands before the token of the page, as in css.ts. */
const ROLES: Record<string, string | null> = {
  primary: 'accent', 'on-primary': null, 'primary-container': null, 'on-primary-container': null,
  secondary: null, 'on-secondary': null, 'secondary-container': null, 'on-secondary-container': null,
  tertiary: 'contextual', 'on-tertiary': null, 'tertiary-container': null, 'on-tertiary-container': null,
  error: null, 'on-error': null, 'error-container': null, 'on-error-container': null,
  surface: 'bar-bg', 'on-surface': 'bar-color', 'surface-variant': null, 'on-surface-variant': 'bar-color-2',
  outline: null, 'outline-variant': 'bar-divider', 'inverse-surface': null, 'inverse-on-surface': null, 'inverse-primary': null,
  'surface-container-lowest': null, 'surface-container-low': 'menu-bg', 'surface-container': 'bar-container',
  'surface-container-high': 'menu-bg', 'surface-container-highest': 'hover-bg', 'surface-dim': null, 'surface-bright': null,
};
/** What the page calls it, when it is another name. */
const PAGE_NAME: Record<string, string> = { 'inverse-on-surface': 'on-inverse-surface' };
/**
 * The role of the page that goes in the place of another. The engine marks what is open with the tertiary, a colour that the editor has nowhere else
 * even when the page has it; and its menus are those of the page, not one step nearer of what is behind.
 */
const INSTEAD: Record<string, string> = { 'tertiary-container': 'secondary-container', 'on-tertiary-container': 'on-secondary-container', 'surface-container-low': 'surface-container-high' };
const ABSENT = 'rgba(1, 2, 3, 0)';
const SCHEME = 'light-dark(rgb(0, 0, 1), rgb(0, 0, 2))';
/** The colours whose change is noticed at once: the probe has them as properties with a transition. */
const WATCHED = ['border-top-color:var(--uo-accent,var(--u-color-primary,#005bc0))', 'border-right-color:var(--uo-bar-bg,var(--u-color-surface,#fdfbff))',
  'border-bottom-color:var(--uo-bar-container,var(--u-color-surface-container,#eef0f4))', 'border-left-color:var(--uo-bar-color,var(--u-color-on-surface,#1b1b1f))',
  `background-color:${SCHEME}`];

/** From the names of the engine to those of the DOM (css.ts). */
const TO_DOM: [string, string][] = [
  ['--uo-bar-bg', 'uui.color.window'], ['--uo-bar-container', 'uui.color.window'], ['--uo-menu-bg', 'uui.color.view'],
  ['--uo-bar-color', 'uui.color.text'], ['--uo-bar-color-2', 'uui.color.text-dim'], ['--uo-bar-divider', 'uui.color.line'],
  ['--uo-accent', 'uui.color.accent'],
  // these have no --uo-* before them: inside the bar the token of the page is another
  ['--u-color-surface-container-lowest', 'uui.color.view'], ['--u-color-outline', 'uui.color.line'], ['--u-color-on-primary', 'uui.color.on-accent'],
  // and the bars of the app beside this one only know those of the page
  ['--u-color-on-surface', 'uui.color.text'], ['--u-color-on-surface-variant', 'uui.color.text-dim'], ['--u-color-outline-variant', 'uui.color.line'],
  ['--u-color-primary', 'uui.color.accent'],
  ['--uo-ctl-r', 'uui.corner.field'],
];

/** The colour behind the tools where it is not that of the window: the windows of 3.11 are white and its bars grey, which no token of the engine says. */
const BAR_BG: Record<string, string> = { w311: '#c0c0c0' };

/** The colour behind a chosen tab where it is not that of the window: a segment of the dark forms. */
const CHOSEN_TAB: Record<string, string> = { macos: '#636366', ios: '#636366' };

/** How a menu of a look is drawn where its tokens do not say it: these are the colours the engine paints them with, so that ours beside them are the same. */
interface MenuDrawing { face?: string; edge: string; shadow: string; lit: string; ink?: string; ring?: string }
const LIFT = '0 4px 14px rgba(0,0,0,.22)', RAISED = 'inset -1px -1px #808080, inset 1px 1px #ffffff';
const MENUS: Record<string, (dark: boolean) => MenuDrawing> = {
  material: () => ({ edge: '0 solid', shadow: '0 1px 2px rgba(0,0,0,.3), 0 2px 6px 2px rgba(0,0,0,.15)', lit: 'color-mix(in srgb, var(--uo-bar-color, var(--u-color-on-surface, #1b1b1f)) 8%, transparent)' }),
  winui: (dark) => ({ face: dark ? '#2c2c2c' : '#f9f9f9', edge: `1px solid ${dark ? '#232323' : '#eaeaea'}`, shadow: '0 8px 16px rgba(0,0,0,.14)', lit: dark ? '#383838' : '#f0f0f0' }),
  w10: () => ({ face: '#f9f9f9', edge: '1px solid #dcdcdc', shadow: LIFT, lit: '#95cdfb' }),
  '7-like': () => ({ face: '#ffffff', edge: '1px solid #8692a3', shadow: 'none', lit: '#ebf3fc', ring: '#9cc4ef' }),
  'xp-like': () => ({ face: '#ffffff', edge: '1px solid #a9b2c0', shadow: 'none', lit: '#dee8f9', ring: '#729ddf' }),
  w9x: () => ({ face: '#c0c0c0', edge: '1px solid #000000', shadow: RAISED, lit: '#000080', ink: '#ffffff' }),
  w311: () => ({ face: '#ffffff', edge: '1px solid #000000', shadow: '1px 1px #000000', lit: '#000080', ink: '#ffffff' }),
  macos: (dark) => ({ face: dark ? '#2f2f31' : '#f1f1f1', edge: `1px solid ${dark ? '#505053' : '#c9c9c9'}`, shadow: '0 5px 16px rgba(0,0,0,.2)', lit: 'var(--uo-accent)', ink: 'var(--u-color-on-primary)' }),
  ios: (dark) => ({ face: dark ? '#212122' : '#f1f1f1', edge: `1px solid ${dark ? '#404042' : '#dcdcde'}`, shadow: '0 8px 28px rgba(0,0,0,.16)', lit: dark ? '#323232' : '#e3e3e3' }),
};

/** The edge of a field beside those of the engine: [the line, what is inside of it]. The other looks have the line of the page. */
const FIELDS: Record<string, (dark: boolean) => [string, string]> = {
  winui: (dark) => [`1px solid ${dark ? '#4a4a4a' : '#d0d0d0'}`, `inset 0 -1px ${dark ? '#9a9a9a' : '#868686'}`],
  w10: () => ['1px solid #a0a0a0', 'none'],
  '7-like': () => ['1px solid #a3b1c2', 'none'],
  'xp-like': () => ['1px solid #93a7c4', 'none'],
  w9x: () => ['1px solid #808080', 'inset 1px 1px #000000, inset -1px -1px #dfdfdf'],
  w311: () => ['1px solid #000000', 'none'],
  macos: (dark) => [`1px solid ${dark ? '#59595c' : '#c6c6c6'}`, 'none'],
  ios: (dark) => [`1px solid ${dark ? '#4a4a4d' : '#c7c7c9'}`, 'none'],
};

/** A check box beside those of the engine: its edge, what is in it, and the same with a mark, whose colour is the last. */
interface CheckDrawing { edge: string; face: string; onEdge?: string; onFace?: string; ink: string; inside?: string; cross?: true }
const ACCENT = 'var(--uo-accent, var(--u-color-primary, #005bc0))', ON_ACCENT = 'var(--u-color-on-primary, #ffffff)';
const filled = (edge: string, face: string): CheckDrawing => ({ edge: `1px solid ${edge}`, face, onEdge: `1px solid ${ACCENT}`, onFace: ACCENT, ink: ON_ACCENT });
const CHECKS: Record<string, (dark: boolean) => CheckDrawing> = {
  material: () => ({ ...filled('', 'transparent'), edge: '2px solid var(--uo-bar-color-2, var(--u-color-on-surface-variant, #44474f))', onEdge: `2px solid ${ACCENT}` }),
  winui: (dark) => filled(dark ? '#9a9a9a' : '#8b8b8b', dark ? '#272727' : '#f5f5f5'),
  w10: () => filled('#626262', '#f3f3f3'),
  '7-like': () => filled('#8692a3', '#ffffff'),
  'xp-like': () => ({ edge: '1px solid #6b83a8', face: '#ffffff', ink: '#2b52b5' }),
  w9x: () => ({ edge: '1px solid #808080', face: '#ffffff', ink: '#000000', inside: 'inset 1px 1px #000000, inset -1px -1px #dfdfdf, 1px 1px #ffffff' }),
  w311: () => ({ edge: '1px solid #000000', face: '#ffffff', ink: '#000000', cross: true }),
  macos: (dark) => filled(dark ? '#6a6a6d' : '#c2c2c4', dark ? '#303032' : '#ffffff'),
  ios: (dark) => filled(dark ? '#5a5a5e' : '#d8d8da', dark ? 'linear-gradient(#3a3a3c, #6a6a6d)' : '#ffffff'),
};
const TICK = 'polygon(14% 47%, 24% 37%, 42% 56%, 77% 20%, 87% 30%, 42% 76%)';
const CROSS = 'polygon(8% 0, 50% 42%, 92% 0, 100% 8%, 58% 50%, 100% 92%, 92% 100%, 50% 58%, 8% 100%, 0 92%, 42% 50%, 0 8%)';

/** The buttons of the dialogs in the looks where a button is grey and in relief, and not of the accent. */
const BUTTONS: Record<string, { face: string; edge: string; raised: string }> = {
  w9x: { face: '#c0c0c0', edge: '1px solid #000000', raised: RAISED },
  w311: { face: '#c0c0c0', edge: '1px solid #000000', raised: RAISED },
};
/** A corner as CSS has it. */
const corner = (v: string | undefined): string | undefined => (v === 'full' ? '999px' : v);

const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string): number => {
  const [r, g, b] = channels(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** How much two colours differ, from 1 to 21 (WCAG 2). Both as #rrggbb. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `color`, or as near of it as can be read on each of `backs` (4.5 to 1), which are all light or all dark. */
export function readable(color: string, ...backs: string[]): string {
  const to = Math.min(...backs.map(luminance)) > 0.18 ? 0 : 255, from = channels(color);
  for (let share = 0; share <= 20; share++) {
    const c = `#${from.map((v) => Math.round(v + ((to - v) * share) / 20).toString(16).padStart(2, '0')).join('')}`;
    if (backs.every((back) => contrast(c, back) >= 4.5)) return c;
  }
  return to ? '#ffffff' : '#000000';
}

export const isMaterial = (theme: string): boolean => theme.startsWith('material');

export class LookReader {
  readonly probe = document.createElement('div');
  private readonly spans = new Map<string, HTMLElement>();
  private readonly scheme: HTMLElement;
  private readonly any: HTMLElement;
  private readonly known = new Map<string, string | null>();
  private pen: CanvasRenderingContext2D | null = null;
  private given: { el: HTMLElement; names: string[] }[] = [];

  /** `changed` is told when the page has other colours. */
  constructor(changed: () => void) {
    this.probe.setAttribute('aria-hidden', 'true');
    this.probe.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);pointer-events:none;'
      + `border:0 solid;${WATCHED.join(';')};transition:border-color 1ms,background-color 1ms;`;
    const span = (color: string): HTMLElement => {
      const el = this.probe.appendChild(document.createElement('span'));
      el.style.color = color;
      return el;
    };
    this.scheme = span(SCHEME);
    this.any = span('');
    for (const [role, uo] of Object.entries(ROLES)) {
      const page = `var(--u-color-${INSTEAD[role] ?? PAGE_NAME[role] ?? role}, ${ABSENT})`;
      // the groups stand on the next role in the dark, as in the bars of the three editors: this one is too near of what is behind
      // and the menus one step further there, or they would have the colour of the groups below them
      const dark = role === 'surface-container' ? 'surface-container-high' : role === 'surface-container-low' ? 'surface-container-highest' : null;
      const own = dark ? `light-dark(${page}, var(--u-color-${dark}, ${ABSENT}))` : page;
      this.spans.set(role, span(uo ? `var(--uo-${uo}, ${own})` : own));
    }
    this.probe.addEventListener('transitionend', (e) => { if (e.target === this.probe) changed(); });
  }

  /** A CSS colour as #rrggbb, with what it means in this page; null for none, and for one nobody sees. */
  readonly color = (css: string): string | null => {
    const plain = hexColor(css);
    if (plain) return plain;
    this.any.style.color = '';
    this.any.style.color = css;
    return this.any.style.color ? this.hex(getComputedStyle(this.any).color) : null;
  };

  /** The look with an id, as this page has it. `dark` is false in the themes that have no dark form. */
  read(theme: string, hasDark: boolean, bar: HTMLElement): Look {
    this.release();
    const dark = hasDark && schemeFromProbeColor(getComputedStyle(this.scheme).color) === 'dark';
    const colors = new Map<string, string>();
    for (const [role, el] of this.spans) {
      const c = this.hex(getComputedStyle(el).color);
      if (c) colors.set(role, c);
    }
    const accent = colors.get('primary');
    // the letters of the page; a look that is of a system has the font of that system, and leaves these alone
    const { fontFamily: family, direction } = getComputedStyle(bar);
    const look: Look = { theme, dark, ...(direction === 'rtl' ? { rtl: true } : {}), ...(accent ? { accent } : {}), family };
    if (!isMaterial(theme)) {
      // these two write in white over any accent: over that of a dark page, which is light, nobody would read it
      if (!accent || !/^(macos|ios)$/.test(theme) || contrast('#ffffff', accent) >= 3) return look;
      const page = colors.get('on-primary');
      const ink = page && contrast(page, accent) >= 4.5 ? page : '#000000';
      return { ...look, tokens: { 'uui.color.on-accent': ink, 'uui.color.on-selection': ink } };
    }
    const tokens: Record<string, string> = {};
    for (const [role, c] of colors) tokens[`md.sys.color.${role}`] = c;
    // the rows of toolbars stand on the surface, which here is what the page has behind the bar
    const window = this.behind(bar);
    if (window) tokens['uui.color.window'] = tokens['md.sys.color.surface'] = window;
    return { ...look, tokens };
  }

  /** The colour of the title of a tab that is only there with what is chosen, as it can be read on what is behind it: that of the bar, and of the chosen tab. */
  contextual(look: Look, tokens: Record<string, string>): string | null {
    const c = this.color('var(--uo-contextual, var(--u-color-tertiary, #7d5260))');
    const backs = [BAR_BG[look.theme] ?? tokens['uui.color.window'], look.dark ? CHOSEN_TAB[look.theme] : undefined].map((b) => (b ? hexColor(b) : null)).filter((b) => b !== null);
    return c && backs.length ? readable(c, ...backs) : c;
  }

  /**
   * Gives the colours, sizes and letters of the engine to the DOM around it: the bar, with its title row and its fields, and what
   * is beside it (the layer of the menus, the other bars of the app). `tokens` and `font` are those of the present look.
   */
  give(look: Look, tokens: Record<string, string>, font: Font, bar: HTMLElement, beside: HTMLElement[]): void {
    this.release();
    const { family } = font;
    const menu = MENUS[isMaterial(look.theme) ? 'material' : look.theme]?.(look.dark);
    const field = FIELDS[look.theme]?.(look.dark);
    const check = CHECKS[isMaterial(look.theme) ? 'material' : look.theme]?.(look.dark), button = BUTTONS[look.theme];
    for (const el of [bar, ...beside]) {
      const names: string[] = [];
      this.given.push({ el, names });
      const set = (name: string, value: string | undefined): void => {
        if (!value) return;
        el.style.setProperty(name, value);
        names.push(name);
      };
      // for the rules of css.ts that are only for what has a look
      el.dataset['uoLook'] = look.theme;
      set('--uo-font', family);
      set('--uo-ctl-h', tokens['uui.size.tool']);
      if (font.size) set('--uo-ctl-fs', `${font.size}px`);
      if (font.weight && font.weight !== 400) set('--uo-ctl-fw', String(font.weight));
      if (field) {
        set('--uo-ctl-edge', field[0]);
        set('--uo-ctl-inside', field[1]);
      }
      if (check) {
        set('--uo-check-size', tokens['uui.size.check']);
        set('--uo-check-gap', tokens['uui.size.label-gap']);
        set('--uo-check-r', corner(tokens['uui.corner.check']));
        set('--uo-check-edge', check.edge);
        set('--uo-check-face', check.face);
        set('--uo-check-on-edge', check.onEdge ?? check.edge);
        set('--uo-check-on', check.onFace ?? check.face);
        set('--uo-check-ink', check.ink);
        set('--uo-check-inside', check.inside);
        set('--uo-check-mark', check.cross ? CROSS : TICK);
      }
      // the dialogs and the bars of the app are beside what is drawn too
      if (!isMaterial(look.theme)) {
        set('--uo-dialog-r', corner(tokens['uui.corner.dialog']));
        set('--uo-dialog-edge', menu?.edge);
        set('--uo-pill-r', corner(tokens['uui.corner.button']));
        set('--uo-tab-r', corner(tokens['uui.corner.button']));
        if (button) {
          set('--uo-dialog-raised', button.raised);
          set('--uo-pill-bg', button.face);
          set('--uo-pill-ink', 'var(--uo-bar-color)');
          set('--uo-pill-edge', button.edge);
          set('--uo-pill-raised', button.raised);
        }
      }
      // a menu of ours opens beside those of the engine, and is of the same kind
      set('--uo-menu-row', tokens['uui.size.menu-item']);
      set('--uo-menu-pad', [tokens['uui.size.menu-pad'], tokens['uui.size.menu-pad-x']].filter(Boolean).join(' '));
      set('--uo-menu-lead', tokens['uui.size.menu-lead']);
      set('--uo-menu-line', tokens['uui.size.menu-separator']);
      set('--uo-menu-gap', tokens['uui.size.gap']);
      set('--uo-menu-icon', tokens['uui.size.icon']);
      set('--uo-menu-r', corner(tokens['uui.corner.menu']));
      set('--uo-menu-item-r', corner(tokens['uui.corner.menu-item']));
      set('--uo-menu-fs', tokens['uui.text.menu.size']);
      // there the icons have the colour of the text, the shortcuts its size, and what is chosen has only its mark
      set('--uo-menu-sc', tokens['uui.text.menu.size']);
      set('--uo-menu-sc-o', '1');
      set('--uo-menu-ic', 'var(--uo-bar-color, var(--u-color-on-surface, #1b1b1f))');
      set('--uo-menu-chosen', 'transparent');
      set('--uo-menu-fw', tokens['uui.text.menu.weight']);
      if (menu) {
        set('--uo-menu-edge', menu.edge);
        set('--uo-menu-shadow', menu.shadow);
        set('--uo-menu-lit', menu.lit);
        set('--uo-menu-ink', menu.ink);
        if (menu.ring) set('--uo-menu-ring', `inset 0 0 0 1px ${menu.ring}`);
      }
      // the ink that grows from a press is of Material alone
      if (!isMaterial(look.theme)) set('--uo-ink', 'none');
      // the menus of the engine are of this colour in Material, and so are ours
      set('--uo-menu-bg', look.tokens?.['md.sys.color.surface-container-low']);
      // the page has its colours, and Material took them; a page with none gets those of the engine too
      if (look.tokens?.['md.sys.color.primary']) continue;
      for (const [name, token] of TO_DOM) set(name, tokens[token]);
      if (menu?.face) set('--uo-menu-bg', menu.face);
      const own = el === bar ? BAR_BG[look.theme] : undefined;
      if (own) for (const name of ['--uo-bar-bg', '--uo-bar-container']) set(name, own);
      const text = tokens['uui.color.text'], window = own ?? tokens['uui.color.window'];
      if (text && window) set('--uo-hover-bg', `color-mix(in srgb, ${text} 9%, ${window})`);
      set('color-scheme', look.dark ? 'dark' : 'light');
      if (!isMaterial(look.theme)) {
        set('background', 'var(--uo-bar-bg)');
        set('color', 'var(--uo-bar-color)');
      }
    }
  }

  /** Takes back what was given. */
  release(): void {
    for (const { el, names } of this.given) {
      for (const n of names) el.style.removeProperty(n);
      delete el.dataset['uoLook'];
    }
    this.given = [];
  }

  /** What is seen behind the drawing: the first background on the way out of the bar. */
  private behind(bar: HTMLElement): string | null {
    for (let at: Node | null = bar; at; at = (at as Element).assignedSlot ?? at.parentNode ?? (at as ShadowRoot).host ?? null) {
      if (!(at instanceof Element)) continue;
      const c = this.hex(getComputedStyle(at).backgroundColor);
      if (c) return c;
    }
    return null;
  }

  /** What getComputedStyle answers as #rrggbb. Colours of a wide or perceptual space come as color(), oklch(): painted, they are bytes. */
  private hex(css: string): string | null {
    let c = this.known.get(css);
    if (c !== undefined) return c;
    c = hexColor(css);
    if (c === null && !/^(rgba?\(|transparent)/.test(css)) {
      this.pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (this.pen) {
        this.pen.clearRect(0, 0, 1, 1);
        this.pen.fillStyle = css;
        this.pen.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = this.pen.getImageData(0, 0, 1, 1).data;
        c = a ? hexColor(`rgb(${r}, ${g}, ${b})`) : null;
      }
    }
    if (this.known.size > 500) this.known.clear();
    this.known.set(css, c);
    return c;
  }
}
