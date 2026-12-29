// SPDX-License-Identifier: MPL-2.0
// The tape: what the page tells the module, as bytes. Version 1, little endian, no padding. A number after a name is its op.

export const ABI = 1;

const DESCRIPTION = 1, STATE = 2, MENU = 3;
const RIBBON = 1, WORD = 2, TAB = 3, GROUP = 4, LARGE = 5, ROWS = 6, ROW = 7, TOOL = 8, SLOT = 9, SEPARATOR = 10, LAUNCHER = 11, TITLE_COLOR = 12, KEEP = 13, NAMES = 14;
const ENABLED = 32, ON = 33, SWATCH = 34, SHOW_TAB = 35, SHOW_GROUP = 36, SHOW_TOOL = 37, LABEL = 38, SET_SLOT = 39, SET_TAB = 40, FORM = 41, LOCK = 42, PLACES = 43, TAB_COLOR = 44;
const ENTRY = 64, ENTRY_SEPARATOR = 65, END = 66;

const KINDS = ['button', 'toggle', 'check', 'drop', 'split'];
const DOCKS = { top: 1, bottom: 2, start: 4, end: 8 };
const HIDDEN = 4, CONTEXTUAL = 8;

const utf8 = new TextEncoder();

/** `#rrggbb` as a number, or -1 for none and for what is not one. */
export const color = (text) => (/^#[0-9a-f]{6}$/i.test(text || '') ? parseInt(text.slice(1), 16) : -1);

class Tape {
  constructor(kind) {
    this.bytes = [ABI & 255, ABI >> 8, kind];
  }
  u8(v) {
    this.bytes.push(v & 255);
    return this;
  }
  // also i32: the bytes are the same
  u32(v) {
    this.bytes.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255);
    return this;
  }
  str(text) {
    const bytes = utf8.encode(text || '');
    this.u32(bytes.length);
    for (const b of bytes) this.bytes.push(b);
    return this;
  }
  done() {
    return Uint8Array.from(this.bytes);
  }
}

const spaces = (t, s) => t.u32(Math.round(s.base)).u32(Math.round(s.step)).u32(s.least).u32(s.most).u32(Math.round(s.small));

function item(t, it, icon) {
  if (it === 'separator') return t.u8(SEPARATOR);
  if ('place' in it) return spaces(t.u8(SLOT).u32(it.place).str(it.label).u8(it.tall ? 1 : 0), it).u8(it.hidden ? HIDDEN : 0);
  const kind = KINDS.indexOf(it.kind);
  if (kind < 0) throw new RangeError('uui: no kind of tool is called ' + it.kind);
  const flags = (it.enabled === false ? 0 : 1) | (it.on ? 2 : 0) | (it.hidden ? HIDDEN : 0);
  t.u8(TOOL).u32(it.n).u8(kind).u32(it.menu || 0).u8(it.size).u32(icon(it.icon)).str(it.label).str(it.tip).str(it.shortcut).u8(flags).u32(color(it.swatch));
  return it.entryLabel || it.menuLabel ? t.u8(NAMES).str(it.entryLabel).str(it.menuLabel) : t;
}

/** What a ribbon has. `icon` gives the number of an icon by its name, 0 for none. */
export function describe(d, words, icon) {
  const t = new Tape(DESCRIPTION);
  t.u8(RIBBON).str(d.name).u8(d.form).u8(d.locked ? 1 : 0).str(d.tab).str(d.places).str(d.firstPlaces);
  t.u8(d.docks.reduce((all, side) => all | DOCKS[side], 0)).u8(d.loose ? 1 : 0);
  for (const field in words) t.u8(WORD).str(field).str(words[field]);
  for (const tab of d.tabs) {
    t.u8(TAB).str(tab.id).str(tab.label).u32(tab.menu || 0).u8((tab.hidden ? HIDDEN : 0) | (tab.contextual ? CONTEXTUAL : 0));
    if (tab.color) t.u8(TITLE_COLOR).u32(color(tab.color));
    for (const g of tab.groups || []) {
      t.u8(GROUP).str(g.id).str(g.label).u32(icon(g.icon)).u32(g.launcher || 0).u8(g.hidden ? HIDDEN : 0);
      if (g.launcher && (g.launcherTip || g.launcherShortcut)) t.u8(LAUNCHER).str(g.launcherTip).str(g.launcherShortcut);
      if (g.keep) t.u8(KEEP).u8(g.keep);
      for (const cell of g.cells) {
        if (cell.large) {
          if (cell.large === 'separator') throw new RangeError('uui: a separator is not a large cell');
          item(t.u8(LARGE), cell.large, icon);
        } else cell.rows.forEach((row, i) => { t.u8(i ? ROW : ROWS); row.forEach((it) => item(t, it, icon)); });
      }
    }
  }
  return t.done();
}

/** What changed, in the order it is applied. */
export function state(ops) {
  const t = new Tape(STATE);
  const flag = (op, o) => t.u8(op).u32(o.n).u8(o.v ? 1 : 0);
  for (const o of ops) {
    switch (o.op) {
      case 'enabled': flag(ENABLED, o); break;
      case 'on': flag(ON, o); break;
      case 'toolShown': flag(SHOW_TOOL, o); break;
      case 'swatch': t.u8(SWATCH).u32(o.n).u32(color(o.v)); break;
      case 'tabShown': t.u8(SHOW_TAB).str(o.id).u8(o.v ? 1 : 0); break;
      case 'groupShown': t.u8(SHOW_GROUP).str(o.id).u8(o.v ? 1 : 0); break;
      case 'label': t.u8(LABEL).u32(o.n).str(o.label).str(o.tip); break;
      case 'slot': spaces(t.u8(SET_SLOT).u32(o.place), o); break;
      case 'tab': t.u8(SET_TAB).str(o.id); break;
      case 'form': t.u8(FORM).u8(o.v); break;
      case 'lock': t.u8(LOCK).u8(o.v ? 1 : 0); break;
      case 'tabColor': t.u8(TAB_COLOR).str(o.id).u32(color(o.v)); break;
      case 'places': t.u8(PLACES).str(o.v); break;
      default: throw new RangeError('uui: there is no change called ' + o.op);
    }
  }
  return t.done();
}

/** The entries of a menu, with those of its submenus. */
export function menu(lines, icon) {
  const t = new Tape(MENU);
  const write = (list) => {
    for (const l of list) {
      if (l.sep) {
        t.u8(ENTRY_SEPARATOR);
        continue;
      }
      const flags = (l.enabled ? 1 : 0) | (l.checked === undefined ? 0 : 2) | (l.checked ? 4 : 0) | (l.submenu ? 8 : 0) | (l.beside ? 16 : 0);
      t.u8(ENTRY).u32(l.n).u8(flags).u32(icon(l.icon)).u32(color(l.swatch)).str(l.label).str(l.shortcut);
      if (l.submenu) {
        write(l.submenu);
        t.u8(END);
      }
    }
  };
  write(lines);
  return t.done();
}
