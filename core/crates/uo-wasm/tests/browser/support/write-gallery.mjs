// The gallery routine of the Write editor harnesses (`editor_switch_completion.mjs --mode gallery`, part of `all`; wave B, W3;
// record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as built)"): with the ribbon mounted, a
// blank document with a numbered paragraph, a table, a picture and a text box, it opens EVERY menu of every ribbon tab (each
// trigger with `aria-haspopup="menu"`, each split arrow and each large ribbon trigger, and the first level of their submenus), the inline galleries, and
// the dialogs and panes whose previews the chrome draws with the engine's math (Fill Effects, Custom Watermark, Define New
// Number Format, New Table Style, Formula, Format Picture, Format Shape), and answers what they show: the hash of every canvas
// and the text of every gallery tile and list option. The TS run (the frozen element) and the Rust run must answer the same;
// with UO_ES_GUARD=1 the run also proves the Rust element's galleries use no TS engine export.

/** Page side: installs `window.__gallery(phase)` (`phase`: 'ribbon' crawls the tabs, 'dialogs' runs the dialogs). */
export const galleryPage = () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const fnv = (u8) => { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
  const deep = (root, sel, out = []) => {
    for (const n of root.querySelectorAll(sel)) out.push(n);
    for (const n of root.querySelectorAll('*')) if (n.shadowRoot) deep(n.shadowRoot, sel, out);
    return out;
  };
  const vis = (n) => n.isConnected && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const hashOf = (c) => {
    if (!c.width || !c.height) return 'empty';
    try { return `${c.width}x${c.height}:${fnv(new Uint8Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer))}`; } catch (e) { return `ERR ${e.message}`; }
  };
  const shotOf = (roots) => roots.flatMap((m) => [
    ...deep(m, 'canvas').map(hashOf),
    ...deep(m, '.uo-gal-tile, [role=option]').map((t) => `t:${t.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)}`),
    ...deep(m, 'select').map((s) => `s:${s.name}:${[...s.options].map((o) => o.value).join(',')}`),
    ...deep(m, 'datalist').map((s) => `d:${s.id}:${[...s.options].map((o) => o.value).join(',')}`),
  ]);
  const menus = () => deep(document, '.uo-menu').filter(vis);
  const press = (key) => { const t = document.activeElement ?? document.body; t.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true })); };
  const closeMenus = async () => {
    for (let i = 0; i < 6 && menus().length; i++) { press('Escape'); await sleep(40); }
    if (menus().length) { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true })); await sleep(60); }
  };
  const label = (n) => (n.getAttribute('aria-label') || n.getAttribute('title') || n.dataset?.a || n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);

  window.__gallery = async (phase) => {
    const es = window.__es, el = es.el, sr = el.shadowRoot;
    const out = {};
    if (phase === 'ribbon') {
      const tabs = deep(sr, '[role=tab]').filter(vis);
      for (const tab of tabs) {
        const tname = label(tab);
        tab.click();
        await sleep(120); await frame();
        const panel = deep(sr, '[role=tabpanel]').find(vis);
        if (!panel) continue;
        out[`${tname}|inline`] = shotOf([panel]);
        const triggers = deep(panel, '[aria-haspopup="menu"], .uo-split-arrow, .uo-rtrig').filter((t) => vis(t) && !t.disabled);
        for (let i = 0; i < triggers.length; i++) {
          const t = triggers[i];
          const tl = `${label(t)}#${i}`;
          t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
          t.click();
          await sleep(120); await frame();
          const top = menus();
          if (!top.length) continue;
          out[`${tname}|${tl}`] = shotOf(top);
          const subs = [...top[0].querySelectorAll(':scope > .uo-menu-item[aria-haspopup="menu"]:not([disabled])')];
          for (const sub of subs) {
            sub.click();
            await sleep(120); await frame();
            out[`${tname}|${tl}|${label(sub)}`] = shotOf(menus().slice(1));
          }
          await closeMenus();
        }
      }
      return out;
    }
    // the dialogs and panes (by command id, as the bars run them)
    const reg = es.reg;
    const openDialogs = () => [...deep(document, 'dialog'), ...deep(sr, 'dialog')].filter((d) => d.open);
    const panes = () => deep(sr, '.uo-pane').filter(vis);
    const tabsOf = (d) => deep(d, '[role=tab]').filter(vis);
    for (const [id, setup] of phase) {
      if (setup) await es.js(setup);
      await sleep(80);
      let ran = 'missing';
      try { if (reg?.enabled(id)) { const r = reg.run(id); ran = 'ran'; if (r && typeof r.then === 'function') void r.catch(() => {}); } else ran = 'disabled'; } catch (e) { ran = `threw ${e?.message}`; }
      await sleep(250); await frame();
      const ds = openDialogs();
      const shots = [ran, ...shotOf([...ds, ...panes()])];
      // every tab of the dialog (Fill Effects: Gradient, Texture, Pattern, Picture)
      for (const d of ds) for (const tb of tabsOf(d)) { tb.click(); await sleep(120); await frame(); shots.push(`tab:${label(tb)}`, ...shotOf([d])); }
      out[id] = shots;
      for (const d of openDialogs()) { const c = [...d.querySelectorAll('button')].find((b) => /cancel|cancelar|fechar|close/i.test(b.textContent ?? '') || b.dataset?.id === 'cancel'); if (c) c.click(); else d.close(); }
      for (const p of panes()) { const x = p.querySelector('.uo-pane-head button, [data-a="close"]'); if (x) x.click(); }
      await sleep(120);
    }
    return out;
  };
};

/** The dialogs and panes of the gallery routine: [command id, JS run before (over `el`, `es`)]. */
export const GALLERY_DIALOGS = [
  ['dlg:pageFill', null],
  ['dlg:watermark', null],
  ['list:defineNumber', 'el.setSelection({ para: 0, offset: 1 }); return null;'],
  ['list:defineMultilevel', 'el.setSelection({ para: 0, offset: 1 }); return null;'],
  ['table:style:new', null],
  ['table:formula', 'const t = el.getTableState?.(); return t;'],
  ['pic:format', null],
  ['shp:format', null],
];
