// SPDX-License-Identifier: MPL-2.0

/** The version of the contract between this package and the module. */
export const ABI: 1;

/**
 * Loads the module; by default the file uui-web.wasm beside this one. There is one for the page: a second call answers with the
 * first engine, whatever its source. It rejects when the network, the policy of the page or the version refuses it, and may then be
 * asked again.
 */
export function load(source?: string | URL | BufferSource): Promise<Engine>;

export interface Engine {
  readonly themes: readonly { id: string; name: string; dark: boolean }[];
  /** The module had an error. Nothing of it works in this page any more, and every call does nothing. */
  readonly dead: boolean;
  /** Tells when it dies. Answers a function that takes the listener away. */
  onDead(f: (why: unknown) => void): () => void;
  /** A font of the page arrived: texts are measured and drawn again. */
  fontsChanged(): void;
  /** Painted and measured when it returns: `onHeight` and `slotShown` are called before that. Throws when it is refused. */
  createRibbon(o: RibbonOptions): RibbonView;
}

/** Colours are `#rrggbb`. The tokens are those of docs/tokens.md. */
export interface Look {
  theme: string;
  dark: boolean;
  /** From right to left, as the page around it: everything but the pictures and the texts themselves is turned over. */
  rtl?: boolean;
  accent?: string;
  tokens?: Record<string, string>;
  /**
   * The font of the interface of the app, as `font-family` has it: `Inter, "Open Sans", sans-serif`. It is for the themes with no font
   * of their own, which are those of Material; one that looks like a system has the font of that system. Those of the theme come after
   * it. `inherit` and variables are not families: give what `getComputedStyle` answers.
   */
  family?: string;
}

export interface RibbonOptions {
  /** The strip is put at the end of it. */
  container: HTMLElement;
  /** Where what is over the page goes: menus, panels and loose toolbars, in `position: fixed`. It may be in the same shadow root. */
  layer: HTMLElement;
  /** The area of the editor in the viewport: its width and its bottom count. Its top is that of the strip. */
  area(): DOMRect;
  look: Look;
  lang: string;
  /** The texts of the library, by the names of `Words`. The ones that are missing are in English. */
  words: Record<string, string>;
  description: Description;
  /** The path of an icon, in the box 0 -960 960 960. */
  iconPath(name: string): string | null;
  /**
   * The entries of a menu, as it opens. `null`: the app opens its own, which `onOpen` asks for. It runs inside the module: it may
   * read, and to change the ribbon there is an error, after which the menu is the one of the app.
   */
  ask(place: number): MenuLine[] | null;
  /** The element of a slot, asked for once. The box it goes in has the size of the place, and stretches it. */
  slot(place: number): HTMLElement;
  /** A slot is seen, changed, or (`null`) is out of sight: its element leaves the page unless the app takes it elsewhere. */
  slotShown(place: number, how: { small: boolean; count: number } | null): void;
  onRun(command: number): void;
  onPick(entry: number): void;
  /**
   * Call {@link RibbonView.hostClosed} when that menu closes, also when nothing opened. The anchor is the same element for each place.
   * The document hears the `mousedown` of a press on the ribbon before this, for the menus that are open to close by it.
   *
   * `beside`: it goes at the side of the anchor, which is an entry of a menu of the ribbon that stays open below it, also when the pointer only
   * came to it. `place` is that of a tool, or the number of the entry when that was told with `beside`. A press on the ribbon is not to close
   * it: {@link RibbonOptions.onShut} says when. When it closes for something that was chosen, call `dismiss('menus')` too.
   */
  onOpen(place: number, anchor: HTMLElement, keyboard: boolean, beside: boolean): void;
  /** What was opened beside an entry of a menu is to close: another entry is the open one, or the menu closed. */
  onShut?(place: number): void;
  onTab(id: string): void;
  onForm(form: 0 | 1): void;
  onLock(on: boolean): void;
  /** The user moved, showed or hid a toolbar. The text is never empty: with all of them hidden it is `none`. */
  onPlaces(text: string): void;
  /**
   * What the strip takes, and the row of its tabs, in CSS pixels. `most` is what it would take, at most, with one more of the `contextual` tabs: where
   * that is more than `height`, a page that fits its document in what is left may keep that room, for the document not to move with what is chosen in it.
   */
  onHeight(height: number, tabs: number, most: number): void;
}

/** `family` is ready for CSS, with every face that is looked for; `size` and `line` are in CSS pixels. */
export interface Font { family: string; faces: string[]; size: number; line: number; weight: number }

export interface RibbonView {
  readonly el: HTMLElement;
  /** One call of the module; none for an empty list. Throws when it is refused, and then nothing of it was applied. */
  update(ops: readonly StateOp[]): void;
  setLook(look: Look): void;
  /**
   * The tokens of the present look with their values, by name, and with those that the app gave: for what the app shows beside the
   * drawing to have its colours and sizes. The lengths are in CSS pixels. Empty after the module died.
   */
  tokens(): Record<string, string>;
  /** The font of the labels in the present look. */
  font(): Font;
  /** The area of the editor changed. */
  relayout(): void;
  layers(): { menu: boolean; panel: boolean };
  dismiss(what: 'menus' | 'panels' | 'all'): void;
  /** The menu of the app that `onOpen` asked for closed. */
  hostClosed(): void;
  /** Ctrl+F1 that was heard elsewhere. True when it was used; any other key is not. */
  key(e: KeyboardEvent): boolean;
  destroy(): void;
}

export interface Description {
  name: string;
  /** 0 the ribbon, 1 the toolbars. */
  form: 0 | 1;
  locked: boolean;
  /** The tab at first; empty, the first one with groups. */
  tab: string;
  /** Where the toolbars are, as `onPlaces` gave it; empty, as in `firstPlaces`. It gives `none` when all of them are hidden. */
  places: string;
  /**
   * Where they are at first, one row after the other: `top=home%2Ftext,home%2Flooks/view%2Fshow`. In the id of a group each of
   * `, / ; = @ %` is `%` and its number in two hexadecimal digits. Empty, the groups of the first tab.
   */
  firstPlaces: string;
  docks: ('top' | 'bottom' | 'start' | 'end')[];
  loose: boolean;
  tabs: Tab[];
}

/** A tab with a menu has the place of it. */
export type Tab = {
  id: string;
  label: string;
  hidden?: boolean;
  /**
   * It is only there with what is chosen in the document. At first its toolbars go on after the others, in what is left of their last row, when they are a
   * row of their own in `firstPlaces`.
   */
  contextual?: boolean;
  /** The colour of the title and of the mark below it, for such a tab. Over the toolbars it is as the others. */
  color?: string;
} & ({ menu: number } | { groups: Group[] });

/**
 * The id is `tab/group`. `launcher` is the command of the button at its corner. Its name is that of the group and that these are its settings;
 * `launcherTip` is what it shows below the pointer, when that is another text. Where room is missing, the groups with less `keep` (0 to 255) give way
 * first, and those with as much from the last to the first.
 */
export interface Group { id: string; label: string; icon?: string; launcher?: number; launcherTip?: string; launcherShortcut?: string; keep?: number; hidden?: boolean; cells: Cell[] }
export type Cell = { large: Item } | { rows: Item[][] };
export type Item = Tool | Slot | 'separator';

export interface Tool {
  n: number;
  kind: 'button' | 'toggle' | 'check' | 'drop' | 'split';
  menu?: number;
  /** 0 the icon, 1 the icon and the text, 2 large. */
  size: 0 | 1 | 2;
  /** Without one (an empty text) it is never seen without its text. */
  icon: string;
  label: string;
  tip?: string;
  /**
   * For a split tool in the menu of a tab, where it is an entry with a menu of its own: `entryLabel` is the name of that entry, when `label` is only that of what
   * its button does, and `menuLabel` that of what its arrow opens, when that is a menu of the app. Without it that is the word `more`.
   */
  entryLabel?: string;
  menuLabel?: string;
  shortcut?: string;
  enabled?: boolean;
  on?: boolean;
  hidden?: boolean;
  swatch?: string | null;
}

/** A control of the app. Its width is `base` and from `least` to `most` times `step`, or `small` outside the ribbon. */
export interface Slot { place: number; label: string; tall: boolean; base: number; step: number; least: number; most: number; small: number; hidden?: boolean }

export type StateOp =
  | { op: 'enabled' | 'on'; n: number; v: boolean } | { op: 'swatch'; n: number; v: string | null }
  | { op: 'tabShown' | 'groupShown'; id: string; v: boolean } | { op: 'toolShown'; n: number; v: boolean }
  | { op: 'label'; n: number; label: string; tip?: string } | ({ op: 'slot' } & Omit<Slot, 'label' | 'tall' | 'hidden'>)
  | { op: 'tabColor'; id: string; v: string | null }
  | { op: 'tab'; id: string } | { op: 'form'; v: 0 | 1 } | { op: 'lock'; v: boolean } | { op: 'places'; v: string };

export type MenuLine =
  | { sep: true }
  | { n: number; label: string; icon?: string; shortcut?: string; enabled: boolean; checked?: boolean; swatch?: string; submenu?: MenuLine[];
      /** What it opens is of the app: `onOpen` asks for it, with the number of the entry, and `submenu` is not looked at. */
      beside?: boolean };
