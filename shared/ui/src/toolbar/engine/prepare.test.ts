// When the painted ribbon is used, and the commands that choose its look. What it draws is tested in a browser (tools/ribbon-lab).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { installFakeDom } from '../../../../../write/test-support/fake-dom.js';
import type { BarHandle, BarPrefs, RibbonFactory } from '../types.js';
import { CommandRegistry } from '../commands.js';
import { DEFAULT_LOOK, PREF, RIBBON_FORM_ID, RIBBON_LOOK_IDS, ribbonLookCommands, ribbonPrefs } from './looks.js';

const factory = (() => { throw new Error('not called'); }) as unknown as RibbonFactory;
let forced = false;
let prepareRibbon: typeof import('./prepare.js')['prepareRibbon'];
const host = (engine?: string): Element => {
  const el = document.createElement('div');
  if (engine) el.setAttribute('ribbon-engine', engine);
  return el;
};

beforeEach(async () => {
  installFakeDom();
  forced = false;
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('forced-colors') && forced }));
  vi.resetModules();
  ({ prepareRibbon } = await import('./prepare.js'));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('prepareRibbon', () => {
  it('gives what was loaded', async () => {
    expect(await prepareRibbon(host(), () => Promise.resolve(factory))).toBe(factory);
  });

  it('loads nothing when the DOM ribbon is asked for, or the page cannot run or show the other', async () => {
    const load = vi.fn(() => Promise.resolve(factory));
    expect(await prepareRibbon(host('dom'), load)).toBeNull();
    forced = true;
    expect(await prepareRibbon(host(), load)).toBeNull();
    forced = false;
    vi.stubGlobal('Path2D', undefined);
    expect(await prepareRibbon(host(), load)).toBeNull();
    vi.stubGlobal('Path2D', class {});
    vi.stubGlobal('WebAssembly', undefined);
    expect(await prepareRibbon(host(), load)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('a failure gives the DOM ribbon and one warning, and the next call tries again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = vi.fn(() => Promise.reject(new Error('CSP')));
    expect(await prepareRibbon(host(), bad)).toBeNull();
    expect(await prepareRibbon(host(), bad)).toBeNull();
    expect(bad).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await prepareRibbon(host(), () => Promise.resolve(factory))).toBe(factory);
  });

  it('nothing but the dynamic import reaches the engine: the barrel of the bars does not carry it', () => {
    const at = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(at('../index.ts')).not.toMatch(/from '\.\/engine\/(?!prepare|looks)/);
    expect(at('./prepare.ts').match(/import\('\.\/index\.js'\)/g)).toHaveLength(1);
    // color-scheme.ts is of every component already
    for (const file of ['./prepare.ts', './looks.ts']) expect(at(file)).not.toMatch(/^import (?!type|.*\/color-scheme\.js').*from/m);
  });
});

describe('ribbonLookCommands', () => {
  const bars: HTMLElement[] = [];
  function setup(engine = true): { reg: CommandRegistry; saved: Map<string, string>; relayout: ReturnType<typeof vi.fn> } {
    const saved = new Map<string, string>();
    const prefs: BarPrefs = { get: (k) => saved.get(k) ?? null, set: (k, v) => { saved.set(k, v); } };
    const el = document.createElement('div');
    el.className = engine ? 'uo-bar uo-ribbon uo-eng' : 'uo-bar uo-ribbon';
    bars.push(el);
    const relayout = vi.fn();
    const reg = new CommandRegistry('pt');
    reg.add(...ribbonLookCommands(prefs, () => ({ el, relayout }) as unknown as BarHandle));
    return { reg, saved, relayout };
  }

  it('one look is chosen, the first time and after a name nobody knows', () => {
    const { reg, saved, relayout } = setup();
    const chosen = (): string[] => RIBBON_LOOK_IDS.filter((id) => reg.checked(id));
    expect(chosen()).toEqual([`ribbon:look:${DEFAULT_LOOK}`]);
    reg.run('ribbon:look:winui');
    expect(saved.get(PREF.look)).toBe('winui');
    expect(relayout).toHaveBeenCalledTimes(1);
    expect(chosen()).toEqual(['ribbon:look:winui']);
    saved.set(PREF.look, 'gone');
    expect(chosen()).toEqual([`ribbon:look:${DEFAULT_LOOK}`]);
  });

  it('the form goes and comes back', () => {
    const { reg, saved } = setup();
    expect(reg.checked(RIBBON_FORM_ID)).toBe(false);
    reg.run(RIBBON_FORM_ID);
    expect(saved.get(PREF.form)).toBe('toolbars');
    expect(reg.checked(RIBBON_FORM_ID)).toBe(true);
    reg.run(RIBBON_FORM_ID);
    expect(saved.get(PREF.form)).toBe('ribbon');
  });

  it('in a dark page the menu says which looks stay light, and in a light one it says nothing', () => {
    const { reg } = setup();
    const label = (look: string): string => reg.label(`ribbon:look:${look}`);
    expect(label('w9x')).toBe('Estilo Windows 95');
    const real = globalThis.getComputedStyle;
    vi.stubGlobal('getComputedStyle', (el: Element) => (el.tagName === 'SPAN' ? { color: 'rgb(0, 0, 2)' } : real(el)));
    document.createElement('div').append(bars.at(-1)!);
    expect(['w9x', 'w10', 'winui', 'material'].map(label)).toEqual(['Estilo Windows 95 (só claro)', 'Windows 10/11 (só claro)', 'Windows (WinUI)', 'Material']);
    vi.unstubAllGlobals();
  });

  it('with the DOM ribbon they are nowhere, and every label is in the three languages', () => {
    const { reg } = setup(false);
    for (const id of [...RIBBON_LOOK_IDS, RIBBON_FORM_ID]) {
      expect(reg.supported(id)).toBe(false);
      const { label } = reg.get(id)!;
      expect(label).toMatchObject({ en: expect.any(String), pt: expect.any(String), es: expect.any(String) });
    }
  });
});

describe('ribbonPrefs', () => {
  function kept(saves = true): { prefs: BarPrefs; saved: Map<string, string> } {
    const saved = new Map<string, string>();
    return { saved, prefs: { get: (k) => saved.get(k) ?? null, set: (k, v) => { if (saves) saved.set(k, v); } } };
  }

  it('what was chosen goes to the store, and what is in the store counts until then', () => {
    const { prefs, saved } = kept();
    saved.set(PREF.form, 'toolbars');
    const p = ribbonPrefs(host(), prefs);
    expect([p.get(PREF.form), p.get(PREF.places)]).toEqual(['toolbars', null]);
    p.set(PREF.form, 'ribbon');
    expect([p.get(PREF.form), saved.get(PREF.form)]).toEqual(['ribbon', 'ribbon']);
  });

  it('without a place to keep it, it stays with the component while that is there, and only with it', () => {
    const { prefs } = kept(false), one = host();
    ribbonPrefs(one, prefs).set(PREF.places, 'none');
    // the bars are made again with another language
    expect(ribbonPrefs(one, prefs).get(PREF.places)).toBe('none');
    expect(ribbonPrefs(host(), prefs).get(PREF.places)).toBeNull();
  });

  it('ribbon-look wins when it is a look, and the menu changes it; without the attribute none is made', () => {
    const { prefs, saved } = kept(), el = host(), p = ribbonPrefs(el, prefs);
    p.set(PREF.look, 'w9x');
    expect(el.hasAttribute('ribbon-look')).toBe(false);
    el.setAttribute('ribbon-look', 'winui');
    expect(p.get(PREF.look)).toBe('winui');
    el.setAttribute('ribbon-look', 'no such look');
    expect(p.get(PREF.look)).toBe('w9x');
    p.set(PREF.look, 'macos');
    expect([el.getAttribute('ribbon-look'), saved.get(PREF.look)]).toEqual(['macos', 'macos']);
  });
});
