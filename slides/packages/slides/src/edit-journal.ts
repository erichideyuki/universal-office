// The editor's recovery journal (record core/docs/modules/uo-bindings.md "Slides Rust-only (as built)", "Trap recovery").
//
// A trap of the wasm module kills every handle of the instance, the editing session included, and with it the package and the undo
// history: the module's memory is gone. There is no other engine to fall back to, so the element keeps what it needs to rebuild the
// session on a fresh instance: the BASE bytes the session was opened from (the loaded file, the blank deck, or the last checkpoint)
// and the JOURNAL of every call that changed the session's state since then (editing commands that succeeded, undo/redo, the UI
// state each command recorded in its undo step, "mark clean", the font option), with the random seed and the text language the
// session was given. The session is deterministic (no clock, no imports; ids from the seed): replaying the journal on the base in a
// fresh session gives the same package, the same undo/redo history and the same dirty state. The call that met the dead module is
// not in the journal (it never completed), so the state comes back as it was BEFORE the failing operation.
//
// The journal is bounded: past `maxBytes` of recorded payload (inserted pictures and pasted clips carry their bytes) or `maxEntries`
// calls, the element folds it into a new base (the session's `save()`) — a recovery after that point restores the package and the
// dirty flag, and the undo history from that point on.
import type { Op, SlidesEditSession } from './rust-editor.js';

/** One recorded call. `same`: a paste whose clip was copied in this session (the replay gives it the fresh session's identity). */
export type JournalEntry =
  | { k: 'op'; op: Op; same?: boolean }
  | { k: 'undo' }
  | { k: 'redo' }
  | { k: 'ui'; index: number; shape: string | null }
  | { k: 'clean' }
  | { k: 'fonts'; o: { embed?: boolean; subset?: boolean } }
  | { k: 'levels'; n: number };

/** The calls of the session the journal replays (the `SlidesEditSession` surface). */
export type JournalSession = Pick<SlidesEditSession, 'apply' | 'undo' | 'redo' | 'setUi' | 'markClean' | 'setFontEmbedding' | 'setUndoLevels' | 'id'>;

export interface JournalLimits {
  /** recorded payload (bytes of pictures and clips, UTF-16 of the text) before a checkpoint */
  maxBytes: number;
  /** recorded calls before a checkpoint */
  maxEntries: number;
}

export const JOURNAL_LIMITS: JournalLimits = { maxBytes: 64 * 1024 * 1024, maxEntries: 4096 };

/** The approximate payload of a recorded value: the bytes it keeps alive. */
function weight(v: unknown, depth = 0): number {
  if (v instanceof Uint8Array) return v.byteLength;
  if (typeof v === 'string') return v.length * 2;
  if (depth > 8 || v === null || typeof v !== 'object') return 8;
  let n = 16;
  for (const x of Object.values(v as Record<string, unknown>)) n += weight(x, depth + 1);
  return n;
}

/** A replay that failed at entry `at` (the entries before it were applied). */
export class JournalReplayError extends Error {
  constructor(readonly at: number, readonly cause: unknown) {
    super(`uo-slides: the recovery replay failed at call ${at} (${cause instanceof Error ? cause.message : String(cause)})`);
  }
}

export class EditJournal {
  /** the bytes the session was opened from (or the last checkpoint) */
  base: Uint8Array;
  /** the session was dirty at the checkpoint (a fresh session opens clean) */
  baseDirty = false;
  /** the "Maximum number of undos" in force at the base (the replay sets it before the recorded calls) */
  baseLevels: number | null = null;
  readonly entries: JournalEntry[] = [];
  private payload = 0;

  constructor(base: Uint8Array, readonly seed: number, readonly lang: string, private readonly limits: JournalLimits = JOURNAL_LIMITS) {
    this.base = base;
  }

  /** Recorded payload (bytes). */
  get bytes(): number { return this.payload; }

  /** Records a completed call. Consecutive UI states fold into the last one (only the one before a command matters). */
  record(e: JournalEntry): void {
    const last = this.entries[this.entries.length - 1];
    if (e.k === 'ui' && last?.k === 'ui') { this.entries[this.entries.length - 1] = e; return; }
    if (e.k === 'clean') this.baseDirty = false;
    this.entries.push(e);
    this.payload += weight(e);
  }

  /** The journal grew past its limits: the element folds it into a new base (`checkpoint`). */
  get full(): boolean { return this.payload > this.limits.maxBytes || this.entries.length > this.limits.maxEntries; }

  /** A new base: the session's package now (`save()`), and whether it was dirty; the recorded calls go. */
  checkpoint(base: Uint8Array, dirty: boolean, levels: number | null = this.baseLevels): void {
    this.base = base;
    this.baseDirty = dirty;
    this.baseLevels = levels;
    this.entries.length = 0;
    this.payload = 0;
  }

  /** Keeps only the first `n` entries (a replay that failed at `n`: the rest cannot be rebuilt). */
  truncate(n: number): void {
    if (n >= this.entries.length) return;
    this.entries.length = n;
    this.payload = this.entries.reduce((s, e) => s + weight(e), 0);
  }

  /**
   * Replays the first `count` entries on `s` (a session freshly opened on `base`, given `seed` and `lang`). Throws
   * `JournalReplayError` with the index of the call that failed.
   */
  replay(s: JournalSession, count = this.entries.length): void {
    let sid = -1;
    if (this.baseLevels !== null) {
      try { s.setUndoLevels(this.baseLevels); } catch (cause) { throw new JournalReplayError(0, cause); }
    }
    for (let i = 0; i < count; i++) {
      const e = this.entries[i]!;
      try {
        switch (e.k) {
          case 'op': {
            let op = e.op;
            if (op.t === 'pasteShape') {
              // the clip's identity: the fresh session's own for a clip copied in the lost session, none (0) for a foreign one
              if (e.same && sid < 0) sid = s.id;
              op = { ...op, clip: { ...op.clip, sourceId: e.same ? sid : 0 } };
            }
            s.apply(op);
            break;
          }
          case 'undo': s.undo(); break;
          case 'redo': s.redo(); break;
          case 'ui': s.setUi(e.index, e.shape); break;
          case 'clean': s.markClean(); break;
          case 'fonts': s.setFontEmbedding(e.o); break;
          case 'levels': s.setUndoLevels(e.n); break;
        }
      } catch (cause) {
        throw new JournalReplayError(i, cause);
      }
    }
  }
}
