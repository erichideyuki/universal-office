// The commands that choose how the ribbon is drawn, once for the three editors: they go in the View menu, by the ids of
// RIBBON_LOOK_IDS and RIBBON_FORM_ID. They only write the preference and ask the bar to lay itself out again, which reads it.
import { schemeFromProbeColor } from '../../color-scheme.js';
import type { BarHandle, BarPrefs, Command, LabelTable } from '../types.js';

/** What the bar keeps in BarContext.prefs. */
export const PREF = { form: 'ribbonForm', places: 'ribbonPlaces', locked: 'ribbonLocked', look: 'ribbonLook' } as const;

export const DEFAULT_LOOK = 'material';

const same = (name: string): LabelTable => ({ en: name, pt: name, es: name });

/** The looks a person chooses from; the engine has a few more, which are variants of these. `light`: it has no dark form. */
export const RIBBON_LOOKS: readonly { id: string; label: LabelTable; light?: true }[] = [
  { id: 'material', label: same('Material') },
  { id: 'material-dense', label: { en: 'Material, dense', pt: 'Material denso', es: 'Material denso' } },
  { id: 'winui', label: same('Windows (WinUI)') },
  { id: 'w10', label: same('Windows 10/11'), light: true },
  { id: '7-like', label: { en: 'Windows 7 style', pt: 'Estilo Windows 7', es: 'Estilo Windows 7' }, light: true },
  { id: 'xp-like', label: { en: 'Windows XP style', pt: 'Estilo Windows XP', es: 'Estilo Windows XP' }, light: true },
  { id: 'w9x', label: { en: 'Windows 95 style', pt: 'Estilo Windows 95', es: 'Estilo Windows 95' }, light: true },
  { id: 'w311', label: { en: 'Windows 3.11 style', pt: 'Estilo Windows 3.11', es: 'Estilo Windows 3.11' }, light: true },
  { id: 'macos', label: { en: 'macOS style', pt: 'Estilo macOS', es: 'Estilo macOS' } },
  { id: 'ios', label: { en: 'iOS style', pt: 'Estilo iOS', es: 'Estilo iOS' } },
];

export const RIBBON_LOOK_IDS: readonly string[] = RIBBON_LOOKS.map((l) => `ribbon:look:${l.id}`);
export const RIBBON_FORM_ID = 'ribbon:form';

/** What was chosen in each component. It is made again with another language or plugin, and without a place to keep things nothing else remembers. */
const chosen = new WeakMap<Element, Map<string, string>>();

/**
 * What the ribbon of a component remembers: `kept` is where the app stores it, which may be nowhere. The attribute `ribbon-look` wins
 * over what was kept, as `toolbar` does, and a look chosen in the menu goes to it.
 */
export function ribbonPrefs(host: Element, kept: BarPrefs): BarPrefs {
  let own = chosen.get(host);
  if (!own) chosen.set(host, own = new Map());
  const now = own;
  return {
    get: (key) => {
      const look = key === PREF.look ? host.getAttribute('ribbon-look') : null;
      return look !== null && RIBBON_LOOKS.some((l) => l.id === look) ? look : now.get(key) ?? kept.get(key);
    },
    set: (key, value) => {
      now.set(key, value);
      kept.set(key, value);
      if (key === PREF.look && host.hasAttribute('ribbon-look')) host.setAttribute('ribbon-look', value);
    },
  };
}

const LIGHT_ONLY: LabelTable = { en: 'light only', pt: 'só claro', es: 'solo claro' };

/** Is it dark where this element is? */
function isDark(at: Element | null | undefined): boolean {
  if (!at) return false;
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:light-dark(rgb(0, 0, 1), rgb(0, 0, 2))';
  at.appendChild(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return schemeFromProbeColor(color) === 'dark';
}

/** `bar` is the one on the screen. The commands are there only while the engine draws it: the DOM ribbon has one look and one form. */
export function ribbonLookCommands(prefs: BarPrefs, bar: () => BarHandle | null | undefined): Command[] {
  const supports = (): boolean => !!bar()?.el.classList.contains('uo-eng');
  const set = (key: string, value: string): void => {
    prefs.set(key, value);
    bar()?.relayout();
  };
  const known = (id: string | null): string => (RIBBON_LOOKS.some((l) => l.id === id) ? id! : DEFAULT_LOOK);
  return [
    ...RIBBON_LOOKS.map(({ id, label, light }): Command => ({
      id: `ribbon:look:${id}`, supports,
      // in a dark editor the menu says which ones stay light
      get label() {
        if (!light || !isDark(bar()?.el.parentElement)) return label;
        const say = (lang: keyof LabelTable): string => `${label[lang] ?? label.en} (${LIGHT_ONLY[lang] ?? LIGHT_ONLY.en})`;
        return { en: say('en'), pt: say('pt'), es: say('es') };
      },
      isChecked: () => known(prefs.get(PREF.look)) === id,
      run: () => set(PREF.look, id),
    })),
    {
      id: RIBBON_FORM_ID, icon: 'toolbar', shortcut: 'Ctrl+F1', supports,
      label: { en: 'Toolbars instead of the ribbon', pt: 'Barras de ferramentas no lugar da faixa', es: 'Barras de herramientas en lugar de la cinta' },
      isChecked: () => prefs.get(PREF.form) === 'toolbars',
      run: () => set(PREF.form, prefs.get(PREF.form) === 'toolbars' ? 'ribbon' : 'toolbars'),
    },
  ];
}
