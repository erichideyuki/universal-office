// The recovery journal of <universal-slides> (edit-journal.ts) over a fake session: what it records, the folding of UI states, the
// limits and the checkpoint, and the replay (in order, the clip identity of a paste, the index of a call that fails). The recovery
// itself (a real trap, a fresh instance, parity after it) is in core/crates/uo-wasm/tests/browser/slides_edit_switch.mjs --mode faults.
import { describe, expect, it } from 'vitest';
import { EditJournal, JournalReplayError, type JournalSession } from './edit-journal.js';

type Call = [string, unknown?];

function fakeSession(id = 7, failAt = -1): JournalSession & { calls: Call[] } {
  const calls: Call[] = [];
  const ok = { outcome: { t: 'ok', v: { t: 'nothing' } }, state: { index: 0, slides: 1 }, changes: [] } as never;
  const call = (c: Call) => {
    if (calls.length === failAt) throw new Error('trap');
    calls.push(c);
    return ok;
  };
  return {
    calls,
    id,
    apply: (op) => call(['apply', op]),
    undo: () => call(['undo']),
    redo: () => call(['redo']),
    setUi: (index, selected) => call(['ui', [index, selected]]),
    markClean: () => call(['clean']),
    setFontEmbedding: (o) => call(['fonts', o]),
    setUndoLevels: (n) => call(['levels', n]),
  };
}

const clip = (sourceId: number) => ({ xml: '<p:sp/>', rels: [], text: '', sourceId, slidePath: 'ppt/slides/slide1.xml' });

describe('EditJournal', () => {
  it('records the calls in order and folds consecutive UI states', () => {
    const j = new EditJournal(new Uint8Array(3), 42, 'pt-BR');
    j.record({ k: 'ui', index: 0, shape: null });
    j.record({ k: 'ui', index: 1, shape: '4' });
    j.record({ k: 'op', op: { t: 'addSlide' } });
    j.record({ k: 'undo' });
    j.record({ k: 'ui', index: 0, shape: null });
    j.record({ k: 'redo' });
    expect(j.entries.map((e) => e.k)).toEqual(['ui', 'op', 'undo', 'ui', 'redo']);
    expect(j.entries[0]).toEqual({ k: 'ui', index: 1, shape: '4' });
    expect(j.seed).toBe(42);
    expect(j.lang).toBe('pt-BR');
  });

  it('counts the payload (pictures and clips keep their bytes) and is full past its limits', () => {
    const j = new EditJournal(new Uint8Array(0), 1, 'en-US', { maxBytes: 1000, maxEntries: 3 });
    j.record({ k: 'op', op: { t: 'insertImage', bytes: new Uint8Array(600), mime: 'image/png' } });
    expect(j.bytes).toBeGreaterThan(600);
    expect(j.full).toBe(false);
    j.record({ k: 'op', op: { t: 'insertImage', bytes: new Uint8Array(600), mime: 'image/png' } });
    expect(j.full).toBe(true);
    const k = new EditJournal(new Uint8Array(0), 1, 'en-US', { maxBytes: 1 << 20, maxEntries: 3 });
    for (let i = 0; i < 4; i++) k.record({ k: 'undo' });
    expect(k.full).toBe(true);
  });

  it('a checkpoint is the new base: the calls go, the dirty flag stays until a "mark clean"', () => {
    const j = new EditJournal(new Uint8Array([1]), 1, 'en-US');
    j.record({ k: 'op', op: { t: 'addSlide' } });
    j.checkpoint(new Uint8Array([2, 2]), true);
    expect(j.entries).toHaveLength(0);
    expect(j.bytes).toBe(0);
    expect([...j.base]).toEqual([2, 2]);
    expect(j.baseDirty).toBe(true);
    j.record({ k: 'clean' });
    expect(j.baseDirty).toBe(false);
  });

  it('replays every call in order on a fresh session', () => {
    const j = new EditJournal(new Uint8Array(0), 1, 'en-US');
    j.record({ k: 'ui', index: 2, shape: '9' });
    j.record({ k: 'op', op: { t: 'setShapeFill', shape: '9', color: '#FF0000' } });
    j.record({ k: 'undo' });
    j.record({ k: 'redo' });
    j.record({ k: 'fonts', o: { embed: true } });
    j.record({ k: 'clean' });
    const s = fakeSession();
    j.replay(s);
    expect(s.calls).toEqual([
      ['ui', [2, '9']], ['apply', { t: 'setShapeFill', shape: '9', color: '#FF0000' }], ['undo'], ['redo'], ['fonts', { embed: true }], ['clean'],
    ]);
  });

  it('the undo levels: the base value first, then each change in order (gate P1)', () => {
    const j = new EditJournal(new Uint8Array(0), 1, 'en-US');
    j.baseLevels = 40;
    j.record({ k: 'op', op: { t: 'addSlide' } });
    j.record({ k: 'levels', n: 5 });
    const s = fakeSession();
    j.replay(s);
    expect(s.calls).toEqual([['levels', 40], ['apply', { t: 'addSlide' }], ['levels', 5]]);
    j.checkpoint(new Uint8Array([1]), false, 5);
    const t = fakeSession();
    j.replay(t);
    expect(t.calls).toEqual([['levels', 5]]);
  });

  it('a paste of a clip of the lost session gets the fresh session identity; a foreign clip identity 0', () => {
    const j = new EditJournal(new Uint8Array(0), 1, 'en-US');
    j.record({ k: 'op', op: { t: 'pasteShape', clip: clip(3) }, same: true });
    j.record({ k: 'op', op: { t: 'pasteShape', clip: clip(5) }, same: false });
    const s = fakeSession(11);
    j.replay(s);
    expect((s.calls[0]![1] as { clip: { sourceId: number } }).clip.sourceId).toBe(11);
    expect((s.calls[1]![1] as { clip: { sourceId: number } }).clip.sourceId).toBe(0);
    // the recorded call is not changed by the replay
    expect((j.entries[0] as { op: { clip: { sourceId: number } } }).op.clip.sourceId).toBe(3);
  });

  it('a failing call stops the replay with its index; truncate keeps the calls before it', () => {
    const j = new EditJournal(new Uint8Array(0), 1, 'en-US');
    for (let i = 0; i < 5; i++) j.record({ k: 'op', op: { t: 'addSlide' } });
    const s = fakeSession(1, 3);
    let err: unknown = null;
    try { j.replay(s); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(JournalReplayError);
    expect((err as JournalReplayError).at).toBe(3);
    j.truncate(3);
    expect(j.entries).toHaveLength(3);
    const again = fakeSession();
    j.replay(again);
    expect(again.calls).toHaveLength(3);
  });
});
