// The document API of <universal-write> on its engine (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"):
// every method of the element that calls the engine (`this.ex('name', …)` / `this.exq`) has an implementation — the handler
// of a front (rust-engine-<front>.ts) or a `RustEditor` method; without a session (before the first document) the handlers
// answer the neutral value and do not throw; the bars only call methods the element has. Replaces the route-table tests of
// wave 5–7 (engine-routes*.ts, engine-public.ts are gone with the TS engine). The parity itself is the Chromium harnesses
// (core/crates/uo-wasm/tests/browser/editor_switch*.mjs) against the frozen TS element.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { RustEditor } from './rust-engine.js';
import type { Ctx } from './rust-review-core.js';
import { authorSync } from './rust-review-revisions.js';
import { SessionSpell } from './rust-review-spell.js';
import type { SpellEngine } from './spell.js';

const src = readFileSync(join(__dirname, 'universal-write.ts'), 'utf8');
/** the names the element hands to the engine, public (`ex`) and its own (`exq`) */
const delegated = (call: 'ex' | 'exq'): string[] => [...new Set([...src.matchAll(new RegExp(`this\\.${call}\\('([A-Za-z]\\w*)', arguments\\)`, 'g'))].map((m) => m[1]!))];

/** A RustEditor without a session or module (the fronts answer their neutral values). */
const fake = (): RustEditor => ({
  el: { canvases: [], selection: { anchor: { para: 0, offset: 0 }, focus: { para: 0, offset: 0 } }, style: {}, classList: { add() {}, remove() {} } },
} as unknown as RustEditor);

async function frontHandlers(ed: RustEditor): Promise<Record<string, (...a: unknown[]) => unknown>> {
  const [{ storiesHandlers }, { objectsHandlers }, { reviewHandlers }, { completionHandlers }, { formatHandlers }] = await Promise.all([
    import('./rust-engine-stories.js'), import('./rust-engine-objects.js'), import('./rust-engine-review.js'), import('./rust-engine-completion.js'),
    import('./rust-engine-format.js'),
  ]);
  const fronts = { ...storiesHandlers(ed), ...objectsHandlers(ed), ...reviewHandlers(ed), ...completionHandlers(ed) } as Record<string, unknown>;
  Object.assign(fronts, formatHandlers(ed, { ...fronts }));
  return fronts as Record<string, (...a: unknown[]) => unknown>;
}

/** Um valor universal: chamável, toda propriedade é ele mesmo, vira 0/'' em contas. */
function universal(log: string[], prefix: string): unknown {
  const fn = function () { /* */ };
  const p: unknown = new Proxy(fn, {
    get(_t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      if (typeof k === 'symbol') return undefined;
      if (k === 'length') return 0;
      return new Proxy(fn, {
        apply() { log.push(`${prefix}${String(k)}`); return p; },
        get(_t2, k2) { if (k2 === 'apply' || k2 === 'call') return () => { log.push(`${prefix}${String(k)}`); return p; }; return (p as Record<string | symbol, unknown>)[k2]; },
      });
    },
    set() { return true; },
    apply() { return p; },
  });
  return p;
}

describe('the document API reaches the engine', () => {
  it('every delegated name has an implementation (a front handler or a RustEditor method)', { timeout: 60_000 }, async () => {
    const { RustEditor: Editor } = await import('./rust-engine.js');
    const fronts = await frontHandlers(fake());
    const own = new Set(Object.getOwnPropertyNames(Editor.prototype));
    const pub = delegated('ex'), priv = delegated('exq');
    expect(pub.length).toBeGreaterThan(400);
    const missing = [...pub, ...priv].filter((n) => typeof fronts[n] !== 'function' && !own.has(n));
    expect(missing).toEqual([]);
    // the element keeps no TS body of a delegated method under the same name
    for (const n of pub) expect(src.match(new RegExp(`\\n {2,4}(?:async )?${n}[<(]`, 'g'))?.length ?? 0, n).toBe(1);
    console.log(`[engine-impl] ${pub.length} public + ${priv.length} own calls; fronts ${Object.keys(fronts).length}, editor methods ${own.size}`);
  });

  it('without a session the front handlers do not throw', { timeout: 60_000 }, async () => {
    const h = await frontHandlers(fake());
    const ctx = { save() {}, restore() {}, fillRect() {}, stroke() {}, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, transform() {}, setLineDash() {}, rect() {}, fill() {}, strokeRect() {} };
    const ARGS: Record<string, unknown[]> = {
      setNumberingValue: [{ mode: 'new' }], defineListLevel: [{ bullet: '•' }], pasteData: [{ text: 'x' }], setColumns: ['two'],
      compressImages: [{ ppi: 150, deleteCropped: false }], sort: [{ keys: [{ column: 0, type: 'text' }] }], onClipboardChange: [() => {}],
    };
    const OBJ = /^set(PageSetup|ImageLayout|ShapeLayout|ImageSize|ShapeSize|ImageAltText|ShapeAltText|ImageFormat|ShapeFormat|ImageBorder|ShapeOutline|TextboxOptions|ImageAdjust|HyphenationOptions|LineNumberingOptions)$/;
    // handlers that take a required argument (the bars always pass it), and the exports that refuse without a document (as the TS)
    const NEEDS_ARGS = new Set(['setTableBorderSides', 'markTocEntry', 'insertCrossReference', 'modifyStyle', 'setDefaultFont', 'load', 'currentStyles']);
    const NEEDS_DOC = new Set(['save', 'exportOdt', 'exportHtml', 'exportMarkdown', 'exportXps']);
    const threw: string[] = [];
    for (const [n, f] of Object.entries(h)) {
      if (typeof f !== 'function' || /^paint|^(tocTabMouseDown|knownFontFamilies|markerPreview)$/.test(n) || NEEDS_ARGS.has(n) || NEEDS_DOC.has(n)) continue;
      const args = ARGS[n] ?? (OBJ.test(n) ? [{}] : []);
      try { const r = f(...args); if (r instanceof Promise) await r; } catch (e) { threw.push(`${n}: ${(e as Error).message}`); }
    }
    expect(threw).toEqual([]);
    // the paint hooks take a context and a page
    for (const n of Object.keys(h).filter((k) => /^paint/.test(k))) expect(() => h[n]!(ctx, 0, 1), n).not.toThrow();
  });

  it('without a session the queries answer the neutral value (the bars read these)', async () => {
    const h = await frontHandlers(fake());
    const neutral: Record<string, unknown> = {
      getComments: [], getRevisions: [], isTrackingChanges: false, getMarkupMode: 'all', revisionAuthors: [], revisionAnchors: [],
      revisionAtCaret: null, addComment: null, listStyles: [], paragraphStyles: [], styleFormatting: null, getBookmarks: [],
      getHeadings: [], currentHeading: -1, canInsertField: false, hasTableOfContents: false, inTableOfContents: false,
      getLink: null, clipboardItems: [], spellingAtCaret: null, acceptAllChanges: 0, rejectAllChanges: 0, updateFields: 0,
      findNextMatch: { found: false }, search: [], highlightMatches: 0, selectAllMatches: 0, getSelectionRanges: [],
      nextChange: false, previousChange: false, selectRevision: false, insertBookmark: false, deleteBookmark: false,
      createStyle: null, editingTableCell: false, editingHeaderFooter: null, editingTextbox: false, editingNote: null, getTableState: null,
      sortInfo: null, textToTableGuess: null, getHeaderFooterOptions: null, getPageNumberFormat: null, canInsertNote: false,
      suggestFormula: '=', insertFootnote: null, convertTextToTable: false, documentTextShown: true, paintHeaderFooterTemplate: false,
    };
    for (const [n, v] of Object.entries(neutral)) expect(h[n]!(), n).toEqual(v);
    expect(h['noteCount']!('footnote')).toBe(0);
    expect(h['previewFormula']!('=1')).toBe('');
    expect(h['openNote']!('footnote', 1)).toBe(false);
  });
});

describe('the names the engine reaches on the element', () => {
  it('the 0.9 routed private names, the overlays and the shell bodies are methods of the element', async () => {
    const proto = await elementProto() as Record<string, unknown>;
    const { OVERLAY_METHODS } = await import('./rust-review-overlays.js');
    const names = [
      // rust-review-clipboard.ts `call`, rust-completion-core.ts, the harness's wrappers
      'refreshView', 'refreshSelection', 'rebuildCanvases', 'paint', 'positionProxy', 'scrollCaretIntoView', 'onFontsResolved', 'queueRefresh',
      'type', 'moveCaret', 'moveWord', 'deleteWord', 'hitTest', 'hitTestRaw', 'popHistory', 'pressEnter', 'updateTouchHandles', 'layout',
      ...OVERLAY_METHODS,
      // through(…), proto lookups and the RustHostElement contract
      'applyResolvedFont', 'shellMarkerPreview', 'shellSetSelectObjectsMode', 'shellKnownFontFamilies', 'isSelectObjectsMode', 'getTableTool',
      'userTextboxes', 'storeUserTextboxes', 'getBorderPen', 'contMarginTwips', 'contGutterPx', 'paintTocControl', 'paintDocGrid',
      'ensureVisiblePainted', 'pagesViewportWidth', 'animateScrollTo', 'spellDefaultLang', 'cancelQueuedRefresh',
    ];
    expect(names.filter((n) => typeof proto[n] !== 'function')).toEqual([]);
  });
});

describe('the bars call only what the element has', () => {
  it('every `ed.X(` of the chrome is a method of the element', async () => {
    const proto = await elementProto();
    const bad = new Set<string>();
    for (const f of readdirSync(__dirname).filter((x) => /^chrome.*\.ts$/.test(x) && !x.endsWith('.test.ts'))) {
      const text = readFileSync(join(__dirname, f), 'utf8');
      for (const m of text.matchAll(/\bed\.([A-Za-z]\w*)\(/g)) if (!(m[1]! in proto)) bad.add(`${f}: ${m[1]}`);
    }
    expect([...bad]).toEqual([]);
  });

  it('every bar command runs into methods of the element', { timeout: 60_000 }, async () => {
    const proto = await elementProto();
    const cmds = new Map<string, { run: () => unknown }>();
    const reg = { add: (...cs: { id: string; run: () => unknown }[]) => { for (const c of cs) cmds.set(c.id, c); }, get: (id: string) => cmds.get(id) };
    const log: string[] = [];
    const { registerWriteCommands } = await import('./chrome-commands.js');
    registerWriteCommands(reg as never, universal(log, 'ed.') as never, universal(log, 'app.') as never, universal(log, 'ctl.') as never);
    expect(cmds.size).toBeGreaterThan(400);
    // the optional commands (`supports: has('X')`: hidden while the element has no such method) and the members of a returned
    // value the proxy also logs as `ed.` (an array's `find`…)
    const optional = new Set([...readFileSync(join(__dirname, 'chrome-commands.ts'), 'utf8').matchAll(/has\('([A-Za-z]\w*)'\)/g)].map((m) => m[1]!));
    const VALUE = new Set(['find', 'map', 'filter', 'some', 'every', 'includes', 'join', 'slice', 'forEach', 'indexOf', 'at', 'trim', 'toLowerCase']);
    const bad = new Set<string>();
    for (const [id, c] of cmds) {
      log.length = 0;
      try { const r = c.run(); void Promise.resolve(r).catch(() => undefined); } catch { /* what was called so far counts */ }
      for (const call of log) {
        const n = call.slice(3);
        if (call.startsWith('ed.') && !(n in proto) && !optional.has(n) && !VALUE.has(n)) bad.add(`${id}: ${call}`);
      }
    }
    expect([...bad]).toEqual([]);
  });
});

async function elementProto(): Promise<object> {
  const { installFakeDom } = await import('../../../test-support/fake-dom.js');
  installFakeDom();
  return (await import('./universal-write.js')).UniversalWriteElement.prototype;
}

describe('engine="rust", wave 5, frontier R: lifetimes (fix round 1)', () => {
  it('SessionSpell: after dispose no check reaches the shared checker and the listener is gone', async () => {
    let listeners = 0;
    const calls: string[] = [];
    let release: (() => void) | null = null;
    const engine: SpellEngine = {
      checkText: async (text) => { calls.push(text); await new Promise<void>((r) => { release = r; }); return []; },
      suggest: async () => [], add: async () => {}, ignore: () => {},
      resolve: (lang) => ({ id: lang, exact: true }),
      onChange: () => { listeners++; return () => { listeners--; }; },
      dispose: () => {},
    };
    const spell = new SessionSpell(engine, () => {}, 0);
    expect(listeners).toBe(1);
    // two languages: the second check would start after the first answers
    expect(spell.get([{ lang: 'pt-BR', text: 'um' }, { lang: 'en-US', text: 'two' }])).toBeUndefined();
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toEqual(['um']);
    spell.dispose();
    expect(listeners).toBe(0);
    release!();
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toEqual(['um']);
    expect(spell.get([{ lang: 'pt-BR', text: 'tres' }])).toBeUndefined();
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toEqual(['um']);
    expect(spell.pending).toBe(0);
  });

  it('authorSync: pushes the live author once per change (attribute observer, property, adopt)', async () => {
    const pushed: unknown[] = [];
    class Host extends EventTarget {
      private name = 'Ana';
      attr: string | null = null;
      get author(): string { return this.attr || this.name; }
      set author(v: string) { this.name = v; }
    }
    const el = new Host();
    const c = {
      el, s: {}, raw: (cmd: unknown) => { pushed.push(cmd); return null; },
    } as unknown as Ctx;
    const a = authorSync(c);
    a.install();
    a.adopt();
    a.sync();
    expect(pushed).toEqual([{ t: 'settings', v: { t: 'setAuthor', name: 'Ana' } }]);
    (el as unknown as { author: string }).author = 'Caio';
    expect(pushed.at(-1)).toEqual({ t: 'settings', v: { t: 'setAuthor', name: 'Caio' } });
    el.attr = 'Bia';
    a.sync();
    a.sync();
    expect(pushed.length).toBe(3);
    expect(pushed.at(-1)).toEqual({ t: 'settings', v: { t: 'setAuthor', name: 'Bia' } });
    // a new session: pushed again (decision 6)
    a.adopt();
    expect(pushed.length).toBe(4);
  });
});

describe('frontier O: wire conversions', () => {
  it('as conversões TS → fio (cores, Nullable, preenchimento) e de volta', async () => {
    const { wireColor, wireFormat, wireShapeFill, fromWire } = await import('./rust-objects-core.js');
    expect(wireColor({ kind: 'schemeClr', val: 'accent1', mods: [['lumMod', 75000]] })).toEqual({ kind: 'schemeClr', val: 'accent1', mods: [{ f0: 'lumMod', f1: 75000 }] });
    expect(wireFormat({ line: null, softEdge: 5, glow: { rad: 1, color: { kind: 'srgbClr', val: 'FF0000' } } })).toEqual({ line: { t: 'null' }, glow: { t: 'val', rad: 1, color: { kind: 'srgbClr', val: 'FF0000' } }, softEdge: { t: 'val', v: 5 } });
    expect(wireShapeFill({ kind: 'solid', color: { kind: 'srgbClr', val: '00FF00' } })).toEqual({ t: 'solid', kind: 'srgbClr', val: '00FF00' });
    expect(fromWire({ line: { t: 'null' }, adj: [{ f0: 'adj', f1: 5 }], polygon: { pts: [{ f0: 1, f1: 2 }] }, dist: { t: 0, b: 0, l: 1, r: 1 } }))
      .toEqual({ line: null, adj: { adj: 5 }, polygon: { pts: [[1, 2]] }, dist: { t: 0, b: 0, l: 1, r: 1 } });
  });
});
