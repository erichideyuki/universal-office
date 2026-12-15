import {
  blankPresentation, blankPresentationSync, editorReady, openEditSession, openEditSessionSync, preloadEditor,
  type BlankDeckOptions, type EditResult, type LoadSlidesOptions, type Op, type ShapeClip as WireClip, type SlidesEditSession,
} from '@universal-office/slides-editor-engine';
import type { FontResolver } from '@universal-office/font-resolver';
import type { ShapeClip } from './edit-types.js';

/**
 * The engine side of <universal-slides> (record core/docs/modules/uo-bindings.md "Slides Rust-only (as built)"), loaded ONLY through
 * a dynamic `import()` (the element's main entry imports no engine code; it loads this module and the .wasm when it connects).
 *
 * The package, the operations, undo/redo, the save (with fonts) and EVERYTHING the element reads (the slides for selection,
 * handles, hit tests and the bars, layouts, properties, find) belong to the engine (`SlidesEditSession`: the editor over THE SAME
 * deck the viewer paints, which emits the display lists and gives the accessible text). No copy of the package: the answers only
 * name the parts that changed.
 */

export type { SlidesEditSession, EditResult, LoadSlidesOptions, Op };

/** O .wasm do editor (as exportações do viewer + a edição): ao lado deste módulo no pacote publicado. */
const WASM_FILE = 'uo-slides-editor.wasm';
const PPT_FILE = 'uo-slides-ppt.wasm';

/** De onde vem o motor: o configurado (`configureEngine`), senão os arquivos do pacote. */
export function engineSource(s: LoadSlidesOptions | undefined): LoadSlidesOptions {
  return { ...s, wasm: s?.wasm ?? new URL(WASM_FILE, import.meta.url), ppt: s?.ppt ?? new URL(PPT_FILE, import.meta.url) };
}

export async function openSession(bytes: Uint8Array, source: LoadSlidesOptions | undefined): Promise<SlidesEditSession> {
  return openEditSession(bytes, engineSource(source));
}

/** Instancia o módulo do editor antes de haver apresentação (as aberturas ficam síncronas). */
export async function preload(source: LoadSlidesOptions | undefined): Promise<void> {
  await preloadEditor(engineSource(source));
}

/** O módulo do editor já está instanciado. */
export function ready(source: LoadSlidesOptions | undefined): boolean { return editorReady(engineSource(source)); }

/** Abre agora (módulo pronto); null para um .ppt (conversor assíncrono). Lança para um arquivo inválido. */
export function openSessionSync(bytes: Uint8Array, source: LoadSlidesOptions | undefined): SlidesEditSession | null {
  return openEditSessionSync(bytes, engineSource(source));
}

/** Os bytes de uma apresentação em branco, agora (módulo pronto). */
export function blankBytesSync(opts: BlankDeckOptions, source: LoadSlidesOptions | undefined): Uint8Array {
  return blankPresentationSync(opts, engineSource(source));
}

export async function blankBytes(opts: BlankDeckOptions, source: LoadSlidesOptions | undefined): Promise<Uint8Array> {
  return blankPresentation(opts, engineSource(source));
}

/** Marca dos recortes que vieram do motor Rust: os bytes do `Clip` (colam em qualquer editor Rust da página). */
const RUST_CLIP = Symbol('uo-rust-clip');
type TaggedClip = ShapeClip & { [RUST_CLIP]?: Uint8Array };

/** The clip of `copyShape` in the public form (`ShapeClip`) with the engine's bytes attached. `source` = the session it came from. */
export function clipFromRust(bytes: Uint8Array, s: SlidesEditSession, source: object): ShapeClip {
  const c = s.decodeClip(bytes);
  const clip: TaggedClip = {
    xml: c.xml,
    rels: c.rels.map((r) => ({
      id: r.id, type: r.type, target: r.target, external: !!r.external,
      ...(r.bytes ? { bytes: r.bytes } : {}), ...(r.contentType !== undefined ? { contentType: r.contentType } : {}),
    })),
    text: c.text,
    source,
    slidePath: c.slidePath,
  };
  clip[RUST_CLIP] = bytes;
  return clip;
}

/**
 * The clip for `pasteShape` in the engine's form. `same`: the clip was copied in this presentation (in session `s`, or in one a
 * trap recovery replaced): it carries the identity of `s` and the paste shares the parts (and moves off the original on the same
 * slide); otherwise identity 0, a clip from ANOTHER presentation (the parts go with the bytes it carries).
 */
export function clipToWire(clip: ShapeClip, s: SlidesEditSession, same: boolean): WireClip {
  const raw = (clip as TaggedClip)[RUST_CLIP];
  const sourceId = same ? s.id : 0;
  if (raw) return { ...s.decodeClip(raw), sourceId };
  return {
    xml: clip.xml,
    rels: clip.rels.map((r) => ({
      id: r.id, type: r.type, target: r.target, external: r.external,
      ...(r.bytes ? { bytes: r.bytes } : {}), ...(r.contentType !== undefined ? { contentType: r.contentType } : {}),
    })),
    text: clip.text,
    sourceId,
    slidePath: clip.slidePath,
  };
}

/**
 * Phase 2 of the save with fonts: the answer to each request of the engine with the font's file, by the rule of
 * `planFontEmbedding` (the resolver resolves the families; only a font with its own file — from the host, the Local Font Access
 * or bundled — goes into the file; a missing variant is loaded).
 */
export async function answerFontRequests(resolver: FontResolver, requests: { family: string; variant: string }[]): Promise<(Uint8Array | undefined)[]> {
  if (!requests.length) return [];
  const families = [...new Map(requests.map((r) => [r.family.toLowerCase(), r.family])).values()];
  const resolved = new Map((await resolver.resolve(families)).map((r) => [r.family.toLowerCase(), r]));
  const out: (Uint8Array | undefined)[] = [];
  for (const q of requests) {
    const r = resolved.get(q.family.toLowerCase());
    const own = r && (r.source === 'host' || r.source === 'local-access' || r.source === 'bundled');
    const v = q.variant as keyof NonNullable<typeof r>['faces'];
    let bytes: Uint8Array | undefined;
    try { bytes = own ? r.faces[v] ?? (await resolver.loadFace(r, v)) : undefined; } catch { bytes = undefined; }
    out.push(bytes ?? undefined);
  }
  return out;
}
