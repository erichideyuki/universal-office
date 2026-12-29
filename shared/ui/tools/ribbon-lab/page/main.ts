// A small editor with every kind of item a bar may have, for the tests and for somebody to look at (../page.mjs).
import { ThemeBuilder } from '@universal-material/web/theme/index.js';
import {
  CommandRegistry, closeMenus, closePopover, colorGrid, createRibbon, ensureBarStyles, isMenuOpen, prepareRibbon, ribbonLookCommands, spinField,
  OFFICE_COLORS, RIBBON_FORM_ID, RIBBON_LOOK_IDS,
  type BarContext, type BarHandle, type BarItem, type BarPrefs, type GalleryConfig, type RibbonConfig, type UiLang,
} from '../../../src/index.js';

// the palette of an editor of ours (tokens=none: a page without any)
const PALETTE = (): string => ThemeBuilder.create(asked.get('accent') ?? '#1A73E8').build().replace(/:root\b/g, ':host');

const asked = new URLSearchParams(location.search);
document.documentElement.classList.toggle('dark', asked.get('theme') === 'dark');

const CSS = `
:host { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; background: var(--u-color-surface-container-low, light-dark(#f5f3f7, #1b1b1f)); color: light-dark(#1b1b1f, #e3e2e6); }
.top { flex: none; }
.top > .uo-bar { background: transparent; }
.layer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 60; }
.page { flex: 1; overflow: auto; }
.doc { width: 600px; min-height: 900px; margin: 24px auto; padding: 48px; background: #fff; color: #222; font: 16px Georgia, serif; outline: none; box-shadow: 0 1px 4px #0004; }
`;

type State = { bold: boolean; italic: boolean; underline: boolean; align: string; ink: string; zoom: number; size: string; font: string; style: string; shape: string; indent: number; table: boolean; busy: boolean; long: boolean; plugin: boolean };

class RibbonLab extends HTMLElement {
  readonly root = this.attachShadow({ mode: 'open' });
  readonly log: string[] = [];
  readonly state: State = { bold: false, italic: true, underline: false, align: 'left', ink: '#c00000', zoom: 100, size: '11', font: 'Calibri', style: 's1', shape: 'a', indent: 0, table: false, busy: false, long: false, plugin: true };
  readonly store = new Map<string, string>();
  bar!: BarHandle;
  reg!: CommandRegistry;
  ctx!: BarContext;
  doc!: HTMLElement;
  syncs = 0;
  /** what the page took to make the bar and to say a change, in ms */
  readonly times: Record<string, number> = {};

  readonly prefs: BarPrefs = {
    get: (k) => (this.keep ? localStorage.getItem(`lab:${k}`) : null) ?? this.store.get(k) ?? null,
    set: (k, v) => { this.store.set(k, v); if (this.keep) localStorage.setItem(`lab:${k}`, v); this.log.push(`pref:${k}=${v}`); },
  };
  private readonly keep = asked.has('keep');

  connectedCallback(): void {
    if (this.root.firstChild) return;
    this.root.innerHTML = `${asked.get('tokens') === 'none' ? '' : `<style class="palette">${PALETTE()}</style>`}<style>${CSS}</style><div class="top"></div><div class="page"><div class="doc" contenteditable="true" tabindex="0">The quick brown fox jumps over the lazy dog. Type here while the ribbon is used.</div></div><div class="layer"></div>`;
    ensureBarStyles(this.root);
    this.doc = this.root.querySelector<HTMLElement>('.doc')!;
    if (asked.get('look')) this.store.set('ribbonLook', asked.get('look')!);
    if (asked.get('form')) this.store.set('ribbonForm', asked.get('form')!);
    if (asked.get('engine')) this.setAttribute('ribbon-engine', asked.get('engine')!);
    void this.start();
  }

  private async start(): Promise<void> {
    const t0 = performance.now();
    const ribbonEngine = await prepareRibbon(this);
    this.times['load'] = performance.now() - t0;
    this.make(ribbonEngine);
    this.doc.addEventListener('input', () => this.changed());
    this.dataset['ready'] = '';
  }

  make(ribbonEngine: BarContext['ribbonEngine']): void {
    const lang = (asked.get('lang') ?? 'en') as UiLang;
    const layer = this.root.querySelector<HTMLElement>('.layer')!;
    this.reg = new CommandRegistry(lang);
    this.ctx = { registry: this.reg, lang, layer, after: () => this.after(), ribbonEngine, prefs: this.prefs };
    this.commands();
    const t = performance.now();
    this.bar = createRibbon(this.root.querySelector<HTMLElement>('.top')!, this.layout(), this.ctx);
    this.times['make'] = performance.now() - t;
  }

  /** What the three editors do after a command. */
  after(): void {
    const a = this.root.activeElement;
    const inLayer = !!a && this.ctx.layer.contains(a);
    const inField = !!a && this.root.querySelector('.top')!.contains(a) && a.tagName === 'INPUT';
    if (!isMenuOpen()) closePopover();
    if (!inLayer && !inField && !isMenuOpen()) this.doc.focus();
    this.changed();
  }

  private raf = 0;
  changed(): void {
    this.raf ||= requestAnimationFrame(() => {
      this.raf = 0;
      const t = performance.now();
      this.bar.sync();
      this.times['sync'] = performance.now() - t;
      this.syncs++;
    });
  }

  private commands(): void {
    const { reg, state } = this;
    const did = (id: string, f?: () => void) => () => { f?.(); this.log.push(`run:${id}`); };
    const add = (id: string, label: string, icon?: string, more: object = {}, f?: () => void): void => { reg.add({ id, label, ...(icon ? { icon } : {}), run: did(id, f), ...more }); };
    add('save', 'Save', 'save', { shortcut: 'Ctrl+S' });
    add('undo', 'Undo', 'undo');
    add('new', 'New', 'description');
    add('paste', 'Paste', 'content_paste', { shortcut: 'Ctrl+V' });
    add('cut', 'Cut', 'content_cut', { isEnabled: () => !state.busy });
    add('copy', 'Copy', 'content_copy');
    add('painter', 'Format Painter', 'format_paint', { isEnabled: () => false });
    add('bold', 'Bold', 'format_bold', { shortcut: 'Ctrl+B', isChecked: () => state.bold }, () => { state.bold = !state.bold; });
    add('italic', 'Italic', 'format_italic', { isChecked: () => state.italic }, () => { state.italic = !state.italic; });
    add('underline', 'Underline', 'format_underlined', { isChecked: () => state.underline }, () => { state.underline = !state.underline; });
    // refuses: the engine turns it over, and the document says no
    add('strike', 'Strikethrough', 'format_strikethrough', { isChecked: () => false });
    add('ink', 'Font Color', 'format_color_text', { color: () => state.ink });
    for (const [id, icon] of [['left', 'format_align_left'], ['center', 'format_align_center'], ['right', 'format_align_right']] as const) {
      add(`align:${id}`, `Align ${id}`, icon, { isChecked: () => state.align === id }, () => { state.align = id; });
    }
    add('plain', 'No icon here');
    add('raw', 'Strokes', '<path d="M160-160 800-800" stroke="red" stroke-width="80"/>');
    add('soon', 'Not made yet', 'star', { supports: () => false });
    add('table', 'Table', 'table_view', {}, () => { state.table = !state.table; });
    add('picture', 'Picture', 'image');
    add('find', 'Find', 'search');
    add('dlg:font', 'Font settings', 'tune');
    add('dlg:page', 'Page setup', 'tune', { isEnabled: () => false });
    add('merge', 'Merge Cells', 'table_rows');
    add('zoom100', '100%', 'zoom_in', {}, () => { state.zoom = 100; });
    reg.add(...ribbonLookCommands(this.prefs, () => this.bar));
    reg.afterRun = () => this.after();
  }

  private gallery(id: string, rows: number, w: number, h: number, count: number, key: 'style' | 'shape'): GalleryConfig {
    const { state } = this;
    return {
      id, label: id === 'styles' ? 'Styles' : 'Shapes', rows, tile: { w, h }, minCols: 2, maxCols: 6,
      items: () => Array.from({ length: count }, (_, i) => ({ id: `${key === 'style' ? 's' : ''}${i + 1}`, label: `${key} ${i + 1}` })),
      selected: () => state[key],
      onPick: (v) => { state[key] = v; this.log.push(`pick:${id}:${v}`); },
      footer: ['find', 'dlg:font'],
      context: (it) => [{ label: `Change ${it.id}`, onClick: () => { this.log.push(`context:${it.id}`); } }],
      render: (tile, it) => {
        const c = document.createElement('canvas');
        c.width = w - 8; c.height = h - 8;
        const p = c.getContext('2d')!;
        // painted later, as the styles of Write are: it has to be in the page by then
        setTimeout(() => {
          if (!c.isConnected) { this.log.push('thumb:lost'); return; }
          p.fillStyle = `hsl(${parseInt(it.id.replace(/\D/g, ''), 10) * 40} 60% 55%)`;
          p.fillRect(0, 0, c.width, c.height);
        }, 30);
        tile.appendChild(c);
      },
    };
  }

  private layout(): RibbonConfig {
    const { state, ctx } = this;
    const colors = (): { content: (close: () => void) => HTMLElement }[] => [{
      content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), columns: 10, selected: state.ink, close, onPick: (c) => { state.ink = c; this.log.push(`color:${c}`); ctx.after(); } }),
    }];
    const nested = [
      'copy', 'cut', 'painter', '-', 'bold', 'italic', '-',
      { label: 'More', submenu: [{ label: 'One', onClick: () => { this.log.push('sub:one'); } }, { label: 'Deep', submenu: ['find', { label: 'Two', swatch: '#1a73e8', onClick: () => { this.log.push('sub:two'); } }] }] },
    ];
    const size = (id: string): BarItem => ({
      id, widget: () => {
        const el = document.createElement('input');
        el.className = 'uo-num';
        el.dataset['a'] = id;
        el.setAttribute('aria-label', 'Font size');
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { state.size = el.value; this.log.push(`size:${el.value}`); ctx.after(); } });
        return { el, sync: () => { if (this.root.activeElement !== el) el.value = state.size; } };
      },
    });
    const font: BarItem = {
      id: 'font', label: 'Font', text: () => state.font, menu: () => ['Calibri', 'Georgia', 'A name that is much longer'].map((f) => ({ label: f, checked: state.font === f, onClick: () => { state.font = f; ctx.after(); } })),
    };
    const zoom: BarItem = {
      id: 'zoom', label: 'Zoom', text: () => `${state.zoom}%`, size: 'large', menu: () => [50, 100, 200].map((z) => ({ label: `${z}%`, checked: state.zoom === z, onClick: () => { state.zoom = z; ctx.after(); } })),
    };
    const seconds: BarItem = {
      id: 'seconds', widget: () => {
        const el = document.createElement('label');
        el.className = 'uo-check';
        el.innerHTML = '<input type="checkbox"> Plugin check';
        el.querySelector('input')!.addEventListener('change', () => { this.log.push('check'); ctx.after(); });
        return { el, visible: () => state.plugin };
      },
    };
    const looks = { id: 'looks', label: 'Look', icon: 'palette', menu: [...RIBBON_LOOK_IDS, '-', RIBBON_FORM_ID] };
    return {
      qat: ['save', 'undo'],
      title: { widget: () => { const el = document.createElement('input'); el.className = 'uo-title'; el.value = 'Ribbon lab'; return { el }; } },
      tabs: [
        { id: 'file', label: 'File', groups: [], menu: () => ['new', 'save', '-', ...nested] },
        { id: 'home', label: 'Home', groups: [
          { id: 'clipboard', label: 'Clipboard', icon: 'content_paste', cells: [{ split: 'paste', size: 'large', menu: nested }, { rows: [['cut'], ['copy'], ['painter']] }] },
          { id: 'text', label: 'Font', icon: 'text_format', launcher: 'dlg:font', cells: [{ rows: [
            [font, size('size'), 'soon'],
            ['bold', 'italic', { split: 'underline', menu: nested }, 'strike', { split: 'ink', menu: colors }],
          ] }] },
          { id: 'paragraph', label: 'Paragraph', icon: 'format_align_left', launcher: 'dlg:page', cells: [{ rows: [
            ['align:left', 'align:center', 'align:right'],
            [{ split: 'merge', menu: nested, label: true }],
            [{ menu: nested, id: 'fill', label: 'Fill', icon: 'arrow_forward', showLabel: true }],
          ] }] },
          { id: 'styles', label: 'Styles', icon: 'style', cells: [{ gallery: this.gallery('styles', 1, 84, 62, 14, 'style') }] },
          { id: 'edit', label: 'Editing', icon: 'search', cells: ['find', { ...looks, size: 'large' }] },
        ] },
        { id: 'insert', label: 'Insert', groups: [
          { id: 'things', label: 'Things', icon: 'add', cells: ['table', 'picture', { menu: colors, id: 'colors', label: 'Colors', icon: 'palette', size: 'large' }, 'plain', 'raw'] },
          { id: 'shapes', label: 'Shapes', icon: 'category', cells: [{ gallery: this.gallery('shapes', 3, 24, 20, 40, 'shape') }] },
          { id: 'measures', label: 'Measures', icon: 'straighten', cells: [{ rows: [
            [spinField({ id: 'left', label: 'Left:', icon: 'format_align_left', unit: 'cm', step: 142, min: 0, max: 9999, get: () => state.indent, set: (v) => { state.indent = v as number; this.log.push(`indent:${v}`); } })],
            [spinField({ id: 'right', label: 'Right side:', unit: 'cm', step: 142, min: 0, max: 9999, get: () => state.indent, set: () => {} })],
          ] }] },
          { id: 'plug', label: 'Plugin', icon: 'extension', cells: [seconds, zoom, { rows: [[seconds2(this)]] }] },
        ] },
        { id: 'view', label: 'View', groups: [{ id: 'look', label: 'Look', icon: 'palette', cells: [{ ...looks, id: 'looks2', size: 'large' }, 'zoom100'] }] },
        { id: 'tableTools', label: 'Table Design', contextual: () => state.table, groups: [{ id: 'cells', label: 'Cells', icon: 'table_view', cells: ['merge', { rows: [['table', 'bold']] }] }] },
      ],
      trailing: [{ cmd: 'save', label: true }],
    };
  }
}

/** A widget with nothing but text, as a caption of a plugin. */
function seconds2(lab: RibbonLab): BarItem {
  return { id: 'caption', widget: () => { const el = document.createElement('span'); el.className = 'uo-caption'; el.textContent = 'Caption'; return { el, visible: () => lab.state.plugin }; } };
}

customElements.define('ribbon-lab', RibbonLab);
Object.assign(window, { closeMenus });
