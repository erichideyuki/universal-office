// The menu of a place as lines the engine draws, or null when it is a menu of ours: one with free content (a grid of colours, a
// gallery), an icon that is not a shape, or a window so narrow that the submenus open in the place of their parent. A submenu that is
// so opens beside its entry, and the menu it is in is drawn all the same.
// It runs inside a call of the module, so it never throws: what fails is a menu of ours too, where the failure is seen as today.
import type { CommandRegistry } from '../commands.js';
import type { MenuItem, MenuSource } from '../types.js';
import type { MenuLine } from './contract.js';
import { iconPath } from './icon-path.js';
import type { Numbers } from './numbers.js';
import { hexColor } from './state.js';

/** Below this width (px) the submenus of menu.ts open in the place of their parent, with a way back. */
export const DRILL_BELOW = 600;

export interface MenuLinesOptions {
  registry: CommandRegistry;
  numbers: Numbers;
  /** whose menu it is: its entries are numbered again */
  place: number;
  /** width of the window, in CSS pixels */
  width: number;
  /** a CSS colour as #rrggbb, or null (see StateHooks.color) */
  color?: (css: string) => string | null;
}

/** Can the engine draw these lines? What their submenus have is asked of each. */
function drawable(items: readonly MenuItem[]): boolean {
  return items.every((it) => it.sep || (!it.content && !(it.icon?.startsWith('<') && it.swatch === undefined && iconPath(it.icon) === null)));
}

/** null also when nothing is left to show: an empty box would be painted, and menu.ts opens none. */
export function menuLines(source: MenuSource, o: MenuLinesOptions): MenuLine[] | null {
  if (o.width < DRILL_BELOW) return null;
  try {
    const items = o.registry.resolve(typeof source === 'function' ? source() : source);
    if (!items.length || !drawable(items)) return null;
    const number = o.numbers.openMenu(o.place);
    const color = o.color ?? hexColor;
    const lines = (list: readonly MenuItem[]): MenuLine[] => list.map((it) => {
      if (it.sep) return { sep: true };
      // a colour takes the place of the icon, as in menu.ts; "no colour" ('') has no mark in the engine
      const swatch = it.swatch ? color(it.swatch) : null;
      const icon = it.swatch === undefined && iconPath(it.icon) !== null ? it.icon : undefined;
      // the items come resolved, so a submenu is a list
      const sub = it.submenu as MenuItem[] | undefined;
      const ours = !!sub && !drawable(sub);
      return {
        n: number(() => { if (!sub) it.onClick?.(); }, ours ? sub : undefined),
        label: o.registry.text(it.label),
        ...(icon ? { icon } : {}),
        ...(it.shortcut && !sub ? { shortcut: it.shortcut } : {}),
        enabled: !it.disabled,
        ...(it.checked === undefined ? {} : { checked: it.checked }),
        ...(swatch ? { swatch } : {}),
        ...(ours ? { beside: true } : sub ? { submenu: lines(sub) } : {}),
      };
    });
    return lines(items);
  } catch {
    return null;
  }
}
