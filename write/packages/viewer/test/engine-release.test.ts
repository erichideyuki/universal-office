/**
 * Gate W3 (2026-12-01): when no viewer of the page holds a document, the engine module is released (its WebAssembly memory
 * returned) and the next open instantiates a fresh one. `RustSession.dispose` asks the module (`releaseIfIdle`: nothing open,
 * no pin) and drops the page environments that belonged to it. No wasm: a fake module that counts handles like the real one.
 */
import { describe, expect, it } from 'vitest';
import type { FontResolver } from '@universal-office/font-resolver';
import { RustSession, type EngineDocument } from '../src/rust-engine.js';

function fakeModule() {
  const m = {
    dead: false, handles: 0, pins: 0, envs: 0, released: 0,
    newEnv() {
      m.envs++;
      const env = { inner: {}, get freed() { return m.dead; }, pushFamily() {}, pushAsset() {}, registerHyphenation() {}, takeMissing: () => [] };
      return env;
    },
    patternText: async () => null,
    stats: () => null,
    pin() { m.pins++; },
    releaseIfIdle() {
      if (m.dead || m.handles !== 0 || m.pins !== 0) return false;
      m.dead = true;
      m.released++;
      return true;
    },
  };
  return m;
}

function doc(m: ReturnType<typeof fakeModule>): EngineDocument {
  m.handles++;
  let freed = false;
  return {
    layout: () => ({ free() {}, pages: [] }) as never,
    hyphenationPatterns: () => [],
    free() { if (!freed) { freed = true; m.handles--; } },
    links: () => [], customInlines: () => [], bookmarkBlock: () => null,
  };
}

const resolver = { suggestBaseUrl() {}, getWithFile: () => null, resolveWithFile: async () => [], loadFace: async () => null } as unknown as FontResolver;
const session = () => new RustSession({ fontsBase: () => null, resolver, repaint() {}, source: () => undefined });

describe('gate W3: the module is released when no viewer holds a document', () => {
  it('the last viewer that closes releases the module; the page environment goes with it', async () => {
    const m = fakeModule();
    const a = session(), b = session();
    a.adoptDocument(m as never, doc(m));
    b.adoptDocument(m as never, doc(m));
    await a.relayout(() => false, { view: 'print', webWidthTw: 0 }, () => {});
    expect(m.envs).toBe(1); // one page environment for both
    a.dispose();
    expect(m.released).toBe(0); // b still holds its document
    expect(m.dead).toBe(false);
    b.dispose();
    expect(m.released).toBe(1);
    // a fresh module: the next session makes a new page environment on it (the old one was dropped)
    const m2 = fakeModule();
    const c = session();
    c.adoptDocument(m2 as never, doc(m2));
    await c.relayout(() => false, { view: 'print', webWidthTw: 0 }, () => {});
    expect(m2.envs).toBe(1);
    c.dispose();
    expect(m2.released).toBe(1);
  });

  it('a pinned module (an editor binds it) is never released', () => {
    const m = fakeModule();
    m.pin();
    const a = session();
    a.adoptDocument(m as never, doc(m));
    a.dispose();
    expect(m.handles).toBe(0);
    expect(m.released).toBe(0);
  });
});
