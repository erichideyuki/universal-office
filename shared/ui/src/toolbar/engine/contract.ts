// The contract with the JavaScript package of universal-ui ("part B", version 1): what the adapter of the ribbon gives it and
// what it gives back. The types are written here, and not imported from the vendored build, so that everything but the loading
// itself compiles and is tested without it. Whoever changes one side changes the contract first.

/** The version of the contract; `Engine` comes from a module that answers the same number. */
export const ABI = 1;

/** Where each kind of number begins. Icons and the numbers of the library itself are not ours. */
export const FIRST_COMMAND = 1;
export const LAST_COMMAND = 0x0fffffff;
export const FIRST_PLACE = 0x10000000;
export const LAST_PLACE = 0x1fffffff;
export const FIRST_ENTRY = 0x40000000;
export const LAST_ENTRY = 0x4fffffff;

export interface Engine {
  readonly themes: readonly { id: string; name: string; dark: boolean }[];
  readonly dead: boolean;
  onDead(f: (why: unknown) => void): () => void;
  fontsChanged(): void;
  /** Synchronous: painted and measured when it returns; throws when the description is refused. */
  createRibbon(o: RibbonOptions): RibbonView;
}

/** Colours as #rrggbb. `rtl` turns all of it over, as the page around it. `family` is the font of the page, as `font-family` has it, for the themes with no font of their own (Material). */
export interface Look { theme: string; dark: boolean; rtl?: boolean; accent?: string; tokens?: Record<string, string>; family?: string }

/** `family` is ready for CSS and `faces` are its names; `size` and `line` are in CSS pixels. */
export interface Font { family: string; faces: string[]; size: number; line: number; weight: number }

export interface RibbonOptions {
  /** the strip is appended here */
  container: HTMLElement;
  /** popups and loose bars (position: fixed); may be in the same shadow root */
  layer: HTMLElement;
  /** width and bottom of the editor area, in the viewport; the top is that of the strip */
  area(): DOMRect;
  look: Look;
  lang: string;
  words: Record<string, string>;
  description: Description;
  /** path data in the box 0 -960 960 960 */
  iconPath(name: string): string | null;
  /** null: the app opens its own menu, told by onOpen. It runs inside the module: it must not call it back nor throw. */
  ask(place: number): MenuLine[] | null;
  /** the live element */
  slot(place: number): HTMLElement;
  slotShown(place: number, how: { small: boolean; count: number } | null): void;
  onRun(command: number): void;
  onPick(entry: number): void;
  /**
   * the anchor is the same element for each place. `beside`: at the side of the anchor, an entry of a menu of the engine that stays open; `place` is
   * then that of a tool, or the number of an entry told with `beside`
   */
  onOpen(place: number, anchor: HTMLElement, keyboard: boolean, beside: boolean): void;
  /** what opened beside an entry is to close */
  onShut?(place: number): void;
  onTab(id: string): void;
  onForm(form: 0 | 1): void;
  onLock(on: boolean): void;
  onPlaces(text: string): void;
  /** CSS pixels; `most` is the height with one more of the contextual tabs, at most */
  onHeight(height: number, tabs: number, most: number): void;
}

export interface RibbonView {
  readonly el: HTMLElement;
  /** one call to the module; an empty list makes none */
  update(ops: readonly StateOp[]): void;
  setLook(look: Look): void;
  /** the colours and sizes of the present look, by name; lengths in CSS pixels */
  tokens(): Record<string, string>;
  /** the font of the labels in the present look */
  font(): Font;
  relayout(): void;
  layers(): { menu: boolean; panel: boolean };
  dismiss(what: 'menus' | 'panels' | 'all'): void;
  hostClosed(): void;
  /** Ctrl+F1 heard elsewhere */
  key(e: KeyboardEvent): boolean;
  destroy(): void;
}

export type DockSide = 'top' | 'bottom' | 'start' | 'end';

export interface Description {
  name: string;
  /** 0 the ribbon, 1 the toolbars */
  form: 0 | 1;
  locked: boolean;
  /** the first tab; '' the first one with groups */
  tab: string;
  /** the arrangement the user left; '' is that none was kept, and 'none' that every toolbar was hidden */
  places: string;
  firstPlaces: string;
  docks: DockSide[];
  loose: boolean;
  tabs: Tab[];
}

/** `color` is that of the title, for a tab that is not as the others; `contextual` is one that is only there with what is chosen */
export type Tab = { id: string; label: string; hidden?: boolean; contextual?: boolean; color?: string } & ({ menu: number } | { groups: Group[] });

/** `id` is "tab/group". The launcher is named after the group and the engine's word for settings; `launcherTip` is what it shows. */
export interface Group {
  id: string;
  label: string;
  icon?: string;
  launcher?: number;
  launcherTip?: string;
  launcherShortcut?: string;
  /** without room, the groups with less of it give way first */
  keep?: number;
  hidden?: boolean;
  cells: Cell[];
}

export type Cell = { large: Item } | { rows: Item[][] };
export type Item = Tool | Slot | 'separator';

export interface Tool {
  n: number;
  kind: 'button' | 'toggle' | 'check' | 'drop' | 'split';
  menu?: number;
  /** 0 the icon, 1 the icon and the text, 2 large */
  size: 0 | 1 | 2;
  /** '' for none: it is then always shown with its text */
  icon: string;
  label: string;
  tip?: string;
  /** of a split tool in the menu of a tab: the name of its entry, and that of what its arrow opens when that is a menu of ours */
  entryLabel?: string;
  menuLabel?: string;
  shortcut?: string;
  enabled?: boolean;
  on?: boolean;
  hidden?: boolean;
  swatch?: string | null;
}

/** Room for an element of ours, in CSS pixels: `base + n * step` wide, with n from `least` to `most`; `small` in a toolbar. */
export interface Slot {
  place: number;
  label: string;
  tall: boolean;
  base: number;
  step: number;
  least: number;
  most: number;
  small: number;
  hidden?: boolean;
}

export type SlotSize = Pick<Slot, 'base' | 'step' | 'least' | 'most' | 'small'>;

export type StateOp =
  | { op: 'enabled' | 'on'; n: number; v: boolean }
  | { op: 'swatch'; n: number; v: string | null }
  | { op: 'tabShown' | 'groupShown'; id: string; v: boolean }
  | { op: 'toolShown'; n: number; v: boolean }
  | { op: 'label'; n: number; label: string; tip?: string }
  | ({ op: 'slot' } & Omit<Slot, 'label' | 'tall' | 'hidden'>)
  | { op: 'tabColor'; id: string; v: string | null }
  | { op: 'tab'; id: string }
  | { op: 'form'; v: 0 | 1 }
  | { op: 'lock'; v: boolean }
  | { op: 'places'; v: string };

export type MenuLine =
  | { sep: true }
  | {
      n: number;
      label: string;
      icon?: string;
      shortcut?: string;
      enabled: boolean;
      checked?: boolean;
      swatch?: string;
      submenu?: MenuLine[];
      /** what it opens is a menu of ours, asked for by onOpen with this number */
      beside?: boolean;
    };
