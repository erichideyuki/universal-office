// The engine side of the Slides EDITOR <universal-slides> (the only engine since the Rust-only step; records
// core/docs/modules/uo-bindings.md "Slides editor (B8 routing)", "Slides Rust-only (as built)"). One wasm module per page, the editor build
// `uo-slides-editor.wasm` (the viewer's exports + `slides-edit`), loaded through the viewer's loader (`slides-engine.ts`), so
// a viewer and an editor of the same page share the instance. One `SlidesEditSession` per open document: the viewer's
// `SlidesDocument` (emission and painting of the slides, stills and stage) and the `SlidesEditor` over THE SAME wasm deck.
// No DOM element logic here: that is `slides/packages/slides/src/rust-editor.ts`, which reaches this module through the alias
// `@universal-office/slides-editor-engine` (typed there by `slides/packages/slides/src/slides-editor-engine.d.ts`;
// `slides-editor-engine.check.ts` fails tsc when the two drift).
//
// A call that traps the module (`WebAssembly.RuntimeError`) marks the session dead (every call throws); the element recovers
// from its journal on a fresh instance (record "Slides Rust-only (as built)"), as the viewer reopens its documents.
//
// Erasable TypeScript only.

import { currentSlidesModule, loadSlidesModule, type LoadSlidesOptions, type SlidesDocument, type SlidesModule } from './slides-engine.ts';
import { bindSlidesEditor, hasEditorExports, SlidesEditError } from './slides-editor.mjs';
import type { EditResult, FontRequests, Op, QueryAnswer, QueryOp, SaveResult, ShapeClip, SlidesEditor, SlidesEditorBinding } from './slides-editor.mjs';
import type { BlankDeckOptions } from './gen/slides-edit.ts';

export { SlidesEditError };
export type { EditResult, FontRequests, Op, QueryAnswer, QueryOp, SaveResult, ShapeClip, BlankDeckOptions };

const STOPPED = 'uo-wasm: the Slides editor instance stopped after a trap; open the presentation again';
const NO_EDITOR = 'uo-wasm: the Slides module of this page has no editor exports (a viewer loaded uo-slides.wasm first: configure uo-slides-editor.wasm)';

const bindings = new WeakMap<WebAssembly.Exports, SlidesEditorBinding>();
let liveSessions = 0;

function bind(mod: SlidesModule): SlidesEditorBinding {
  const ex = mod.exports;
  if (!hasEditorExports(ex)) throw new SlidesEditError(11, NO_EDITOR, 'load');
  let b = bindings.get(ex);
  if (!b) {
    b = bindSlidesEditor(ex, null);
    bindings.set(ex, b);
  }
  return b;
}

/** Instantiates the module (once per page) before a presentation arrives: the element's opens are then synchronous. */
export async function preloadEditor(source: LoadSlidesOptions): Promise<void> {
  bind(await loadSlidesModule(source));
}

/** The module is instantiated and has the editor exports (`openEditSessionSync`, `blankPresentationSync` work now). */
export function editorReady(source: LoadSlidesOptions): boolean {
  const mod = currentSlidesModule(source);
  return mod !== null && hasEditorExports(mod.exports);
}

/** `blankPresentation` with the module already instantiated (`editorReady`); throws otherwise. */
export function blankPresentationSync(opts: BlankDeckOptions, source: LoadSlidesOptions): Uint8Array {
  const mod = currentSlidesModule(source);
  if (!mod) throw new SlidesEditError(11, 'the Slides module is not instantiated yet', 'blank');
  return bind(mod).blank(opts);
}

/**
 * `openEditSession` with the module already instantiated: null when it is not (or the file is a `.ppt`, whose converter
 * module loads asynchronously). Throws `SlidesError` for a file the engine refuses (nothing stays open).
 */
export function openEditSessionSync(bytes: Uint8Array, source: LoadSlidesOptions): SlidesEditSession | null {
  const mod = currentSlidesModule(source);
  if (!mod || (bytes.length > 3 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0)) return null;
  const b = bind(mod);
  const doc = mod.openSync(bytes);
  return session(doc, b);
}

function session(doc: SlidesDocument, b: SlidesEditorBinding): SlidesEditSession {
  let ed: SlidesEditor;
  try {
    ed = b.newEditor(doc.deckPtr);
  } catch (e) {
    doc.free();
    throw e;
  }
  return new SlidesEditSession(doc, ed, b);
}

async function binding(opts: LoadSlidesOptions): Promise<{ b: SlidesEditorBinding; open(bytes: Uint8Array): Promise<SlidesDocument> }> {
  const mod = await loadSlidesModule(opts);
  return { b: bind(mod), open: (bytes) => mod.open(bytes) };
}

/** The bytes of a blank presentation (`newPresentation`): `{ wide, title?, lang, now }` (`now` = ISO date without ms). */
export async function blankPresentation(opts: BlankDeckOptions, source: LoadSlidesOptions): Promise<Uint8Array> {
  const { b } = await binding(source);
  return b.blank(opts);
}

/** Opens a presentation for editing: the viewer document and the editor over its deck. */
export async function openEditSession(bytes: Uint8Array, source: LoadSlidesOptions): Promise<SlidesEditSession> {
  const { b, open } = await binding(source);
  return session(await open(bytes), b);
}

/** Live editor sessions of the page (the M4 tests: 0 after everything was released). */
export function editSessions(): number { return liveSessions; }

/** One presentation open for editing (see the module comment). */
export class SlidesEditSession {
  readonly doc: SlidesDocument;
  #ed: SlidesEditor;
  #b: SlidesEditorBinding;
  #dead = false;
  #freed = false;

  constructor(doc: SlidesDocument, ed: SlidesEditor, b: SlidesEditorBinding) {
    this.doc = doc;
    this.#ed = ed;
    this.#b = b;
    liveSessions++;
  }

  get freed(): boolean { return this.#freed || this.#dead || this.doc.freed; }

  #call<T>(f: (ed: SlidesEditor) => T): T {
    if (this.#freed) throw new Error('uo-wasm: the Slides edit session was freed');
    if (this.#dead || this.doc.freed) throw new Error(STOPPED);
    try {
      return f(this.#ed);
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) this.#dead = true;
      throw e;
    }
  }

  /** An editing answer: the document re-reads its slide list when the package changed. */
  #edit(f: (ed: SlidesEditor) => EditResult): EditResult {
    const r = this.#call(f);
    if (r.changes.length > 0) this.doc.refresh();
    return r;
  }

  apply(op: Op): EditResult { return this.#edit((ed) => ed.apply(op)); }
  undo(): EditResult { return this.#edit((ed) => ed.undo()); }
  redo(): EditResult { return this.#edit((ed) => ed.redo()); }
  setUi(index: number, selected: string | null): EditResult { return this.#edit((ed) => ed.setUi(index, selected)); }
  state(): EditResult { return this.#edit((ed) => ed.state()); }
  markClean(): EditResult { return this.#edit((ed) => ed.markClean()); }
  setFontEmbedding(s: { embed?: boolean; subset?: boolean }): EditResult { return this.#edit((ed) => ed.setFontEmbedding(s)); }
  /** PowerPoint's "Maximum number of undos" (clamped to 3-150; default 20); lowering it drops the oldest steps */
  setUndoLevels(n: number): EditResult { return this.#edit((ed) => ed.setUndoLevels(n)); }
  get undoLevels(): number { return this.#call((ed) => ed.undoLevels()); }
  setRandomSeed(seed: number): void { this.#call((ed) => ed.setRandomSeed(seed)); }
  setTextLang(lang: string): void { this.#call((ed) => ed.setTextLang(lang)); }
  /** false: the answers name the changed parts without their bytes (the element without the TS model keeps no copy) */
  setMirror(on: boolean): void { this.#call((ed) => ed.setMirror(on)); }
  /** the identity of the editor: the `sourceId` of the clips it copies (a paste of one of them shares the parts) */
  get id(): number { return this.#call((ed) => ed.sessionId()); }
  /** the clip of a shape of the current slide (bytes that paste in any editor session of the page), or null */
  copyShape(id: string): Uint8Array | null { return this.#call((ed) => ed.copyShape(id)); }
  /** the shape clip inside clip bytes (its `text` is the plain text of the shape) */
  decodeClip(bytes: Uint8Array): ShapeClip { return this.#b.decodeClip(bytes); }
  query(q: QueryOp): QueryAnswer { return this.#call((ed) => ed.query(q)); }
  fontRequests(): FontRequests { return this.#call((ed) => ed.fontRequests()); }
  saveWithFonts(faces: (Uint8Array | undefined)[]): SaveResult { return this.#call((ed) => ed.saveWithFonts(faces)); }
  save(): Uint8Array { return this.#call((ed) => ed.save()); }

  /** Frees the editor, then the document (its deck). */
  free(): void {
    if (this.#freed) return;
    this.#freed = true;
    liveSessions--;
    try { if (!this.#dead) this.#ed.free(); } catch { /* the instance stopped: nothing to free */ }
    try { this.doc.free(); } catch { /* idem */ }
  }
}
