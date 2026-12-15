/**
 * Gate Safari run (2026-12-01): `uo-wasm: hyphenation patterns not registered` was reported with `session: null handle
 * (session freed)` — `RustSession.prepare` awaited the font assets, the editor replaced its blank document meanwhile
 * (`load()` → `adoptDocument` frees the old one) and the patterns were then asked of the freed session. A document that
 * went away during an await is skipped silently; a real failure is still reported. Also: only the families that have an
 * advance table (Aptos, Calibri) ask for one (`liberationsans-*-advances.json` was a 404 on every page). No wasm: fake
 * module, environment, resolver and documents.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FontResolver } from '@universal-office/font-resolver';
import { RustSession, type EngineDocument } from '../src/rust-engine.js';

let base = 0;

function setup(opts: { patternText?: () => Promise<string | null>; patterns?: string[] } = {}) {
  const fontsBase = `https://fonts.test/b${base++}`;
  const requested: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  // the font files: a valid TrueType header so they count as fonts; held until `release()`
  vi.stubGlobal('fetch', async (url: string) => {
    requested.push(url.slice(fontsBase.length + 1));
    await gate;
    if (url.endsWith('.json')) return { ok: true, text: async () => '{}' };
    return { ok: true, arrayBuffer: async () => new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer };
  });
  const env = {
    freed: false, inner: {},
    pushFamily() {}, pushAsset() {}, registerHyphenation() {},
    takeMissing: () => [],
  };
  const resolver = { suggestBaseUrl() {}, getWithFile: () => null, resolveWithFile: async () => [], loadFace: async () => null } as unknown as FontResolver;
  const doc = (name: string, log: string[]): EngineDocument & { freed: boolean } => {
    const d = {
      freed: false,
      layout: () => ({ free() {}, pages: [] }) as never,
      hyphenationPatterns: () => {
        log.push(name);
        if (d.freed) throw new Error('session: null handle (session freed)');
        return opts.patterns ?? ['pt'];
      },
      free() { d.freed = true; },
      links: () => [], customInlines: () => [], bookmarkBlock: () => null,
    };
    return d;
  };
  const mod = { dead: false, newEnv: () => env, patternText: opts.patternText ?? (async () => 'patterns'), stats: () => null };
  const host = { fontsBase: () => fontsBase, resolver, repaint() {}, source: () => undefined };
  const rs = new RustSession(host);
  return { rs, mod, doc, release, requested };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('gate Safari run: hyphenation patterns of a document that went away', () => {
  it('a document replaced while the assets were fetched is skipped silently (no false warning)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = setup();
    const asked: string[] = [];
    const blank = f.doc('blank', asked);
    f.rs.adoptDocument(f.mod as never, blank);
    const layouts: number[] = [];
    const first = f.rs.relayout(() => false, { view: 'print', webWidthTw: 0 }, (_dl, pass) => layouts.push(pass));
    // load(): the blank document is freed and replaced while the first relayout awaits the font assets
    f.rs.adoptDocument(f.mod as never, f.doc('loaded', asked));
    expect(blank.freed).toBe(true);
    f.release();
    await first;
    expect(asked).toEqual([]); // the freed session was never asked
    expect(layouts).toEqual([]); // the stale relayout stopped
    expect(warn).not.toHaveBeenCalled();
  });

  it('a real registration failure is still reported', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = setup({ patternText: async () => { throw new Error('patterns fetch failed'); }, patterns: ['xx'] });
    const asked: string[] = [];
    f.rs.adoptDocument(f.mod as never, f.doc('doc', asked));
    f.release();
    await f.rs.relayout(() => false, { view: 'print', webWidthTw: 0 }, () => {});
    expect(asked).toEqual(['doc']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('hyphenation patterns not registered');
  });

  it('asks for advance tables only where they exist (Aptos, Calibri), never liberationsans-*-advances.json', async () => {
    const f = setup();
    f.rs.adoptDocument(f.mod as never, f.doc('doc', []));
    f.release();
    await f.rs.relayout(() => false, { view: 'print', webWidthTw: 0 }, () => {});
    const tables = f.requested.filter((u) => u.endsWith('-advances.json'));
    expect(tables.some((u) => u.startsWith('liberationsans'))).toBe(false);
    expect(tables.sort()).toEqual([
      'aptos-advances.json', 'aptos-bold-advances.json', 'aptos-bolditalic-advances.json', 'aptos-italic-advances.json',
      'calibri-advances.json', 'calibri-bold-advances.json', 'calibri-bolditalic-advances.json', 'calibri-italic-advances.json',
    ]);
  });
});
