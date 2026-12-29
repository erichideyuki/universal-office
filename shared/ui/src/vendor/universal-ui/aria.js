// SPDX-License-Identifier: MPL-2.0
// What WAI-ARIA lets each role have, and the role of a line of the engine by what is around it. Tables and pure functions: the
// documentation page (docs/site) and the ribbon share them.

// Roles whose current item is told with aria-activedescendant: their items come and go as they scroll. In the others
// the DOM focus goes to the item, which every screen reader follows, on touch screens too.
export const KEEPS_FOCUS = /^(listbox|tree|grid|treegrid|table|textbox|searchbox|spinbutton|combobox)$/;
export const FIELD = /^(textbox|searchbox)$/;
// Can have the focus when it is not one of the stops of Tab: a screen reader puts it on the item it reads.
export const INTERACTIVE = /^(button|link|checkbox|radio|switch|slider|tab|menuitem|menuitemcheckbox|combobox|textbox|searchbox|spinbutton)$/;
// What WAI-ARIA lets each of these have inside. The engine also has the buttons of a calendar and the page of a tab
// there: they go next to it.
export const OWNS = { listbox: /^option$/, list: /^listitem$/, tree: /^treeitem$/, tablist: /^tab$/, grid: /^row$/, treegrid: /^row$/, table: /^row$/, menu: /^menuitem/, menubar: /^menuitem/ };
// The name is the text inside; the others have aria-label.
export const TEXT = /^(|heading|status|alert|tooltip|cell|gridcell|columnheader)$/;
// Where WAI-ARIA 1.2 allows a property that is not for every role.
export const ALLOWED = {
  'aria-expanded': /^(button|checkbox|combobox|gridcell|link|listbox|menuitem|menuitemcheckbox|row|columnheader|switch|tab|treeitem)$/,
  'aria-selected': /^(gridcell|option|row|tab|columnheader|treeitem)$/,
  'aria-checked': /^(checkbox|menuitemcheckbox|option|radio|switch|treeitem)$/,
  'aria-level': /^(heading|row|treeitem)$/,
  'aria-posinset': /^(listitem|menuitem|menuitemcheckbox|option|radio|row|tab|treeitem)$/,
  'aria-invalid': /^(checkbox|combobox|gridcell|listbox|radiogroup|slider|spinbutton|textbox|tree|searchbox|switch)$/,
  'aria-required': /^(checkbox|combobox|gridcell|listbox|radiogroup|spinbutton|textbox|tree|searchbox|switch)$/,
  'aria-readonly': /^(checkbox|combobox|grid|treegrid|gridcell|listbox|radiogroup|slider|spinbutton|textbox|searchbox|switch|columnheader)$/,
  'aria-orientation': /^(listbox|menu|menubar|radiogroup|tree|slider|tablist|toolbar|separator)$/,
  'aria-multiselectable': /^(grid|treegrid|listbox|tablist|tree)$/,
  'aria-haspopup': /^(button|combobox|gridcell|columnheader|link|menuitem|menuitemcheckbox|slider|tab|textbox|searchbox|treeitem)$/,
  'aria-valuenow': /^(progressbar|slider|spinbutton|separator)$/,
  'aria-rowcount': /^(grid|treegrid|table)$/,
  'aria-rowindex': /^(row|cell|gridcell|columnheader)$/,
  'aria-colindex': /^(row|cell|gridcell|columnheader)$/,
};
ALLOWED['aria-setsize'] = ALLOWED['aria-posinset'];
ALLOWED['aria-colcount'] = ALLOWED['aria-rowcount'];
ALLOWED['aria-valuemin'] = ALLOWED['aria-valuemax'] = ALLOWED['aria-valuetext'] = ALLOWED['aria-valuenow'];

// The names of keys that aria-keyshortcuts takes; "Ctrl+Shift+S" is what the engine shows.
const SHORT = { ctrl: 'Control', cmd: 'Meta', win: 'Meta', '⌘': 'Meta', '⌃': 'Control', '⌥': 'Alt', '⇧': 'Shift', option: 'Alt', alt: 'Alt', shift: 'Shift', del: 'Delete', ins: 'Insert', esc: 'Escape', space: 'Space', plus: 'Plus', left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', pgup: 'PageUp', pgdn: 'PageDown' };
export const shortcut = (shown) => (/[⌘⌃⌥⇧]/.test(shown) ? shown.replace(/[⌘⌃⌥⇧]/g, '$&+') : shown).split('+').map((k) => SHORT[k.trim().toLowerCase()] || k.trim()).filter(Boolean).join('+');

// What the element of a line is. Fields and sliders are the browser's own, so that input methods, virtual keyboards,
// magnifiers and the gestures of a touch screen reader work in them.
export function kindOf(n) {
  if (n.text || FIELD.test(n.role)) return n.multiline ? 'textarea' : n.password ? 'password' : 'text';
  return n.role === 'slider' && n.range ? 'range' : 'div';
}

// The role by what is around it: the engine has one for the items of any component.
export function roleOf(n, parent, next) {
  const inside = parent ? parent.role : '';
  switch (n.role || '') {
    case 'group': return next && next.depth > n.depth && next.item !== undefined && next.role === 'radio' ? 'radiogroup' : 'group';
    case 'menuitem': return n.checked ? 'menuitemcheckbox' : 'menuitem';
    case 'cell': return parent && parent.parent && /^(tree)?grid$/.test(parent.parent.role) ? 'gridcell' : 'cell';
    // a list of places to go to is links; a list box chooses a value
    case 'option': return inside === 'navigation' ? 'link' : parent && parent.kind !== 'div' ? 'listitem' : 'option';
    case 'img': return n.name ? 'img' : '';
    default: return n.role || '';
  }
}

// A grid whose rows have levels is a tree grid: only there may a row open and close.
export function hasLevels(lines, line) {
  for (let i = line + 1; i < lines.length && lines[i].depth > lines[line].depth; i++) if (lines[i].role === 'row' && lines[i].level) return true;
  return false;
}
