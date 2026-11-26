// Parity of <universal-write-diff> 0.10 (the Rust diff view, uo-compare.wasm) against the FROZEN TS element (the 0.9
// element over docx-core, outside the repository: UO_TS_ROOT, default the clickcompliance-docx worktree) over the D5a
// compare corpus (core/crates/uo-docx/js/capture-compare.mjs: every oracle document and docx-core fixture with itself,
// with the next one and one in five with the seventh after it, plus the 292 generated pairs of quirk-d5a.mjs). Both
// elements render each pair on the Write fake DOM; the whole shadow tree is serialised (tags, classes, attributes,
// inline styles, dataset, element properties, text, the images by their bytes) in the `all` view, again in the
// `diffs` view, after expanding the first band, and the `ready` stats and `JSON.stringify(diff)` are compared. Pairs
// above the capture's sizes (3,000 blocks together, 4,000 for a document with itself) are skipped as the capture
// skips them. Off unless UO_COMPARE_PARITY=1 (record: core/docs/modules/uo-bindings.md "Diff on Rust (as built)").
//
//   UO_COMPARE_PARITY=1 [UO_TS_ROOT=<frozen checkout>] [UO_COMPARE_PARITY_ONLY=<key prefix>] vitest run test/ts-parity.test.ts
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolveObjectURL } from 'node:buffer';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installFakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
import { configureCompare } from '../src/compare.js';
import { wasmBytes } from './docx.js';

const ON = process.env['UO_COMPARE_PARITY'] === '1';
const TS_ROOT = process.env['UO_TS_ROOT'] ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx';
const ONLY = process.env['UO_COMPARE_PARITY_ONLY'];
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const MAX_PAIR = 3000;
const MAX_SELF = 4000;

type AnyEl = HTMLElement & Record<string, unknown>;

/** Lone surrogates as U+FFFD (named acceptance A3 of uo-opc: the TS keeps them, the Rust reader writes U+FFFD). */
const fffd = (s: string): string => s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');

async function blobKey(url: string): Promise<string> {
  const b = resolveObjectURL(url);
  if (!b) return `blob:?`;
  return `blob:${b.type}:${createHash('sha1').update(new Uint8Array(await b.arrayBuffer())).digest('hex')}`;
}

/** The serialised shadow tree (async: the images are resolved to their bytes). */
async function serialise(root: Node): Promise<string> {
  const out: string[] = [];
  const walk = async (n: Node, depth: number): Promise<void> => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) { out.push(`${depth}#${JSON.stringify(fffd((c as Text).data))}`); continue; }
      const el = c as unknown as AnyEl & { __el: { tag: string; attrs: Map<string, string>; props: Record<string, unknown>; style: Record<string, unknown>; dataset: Record<string, string> } };
      const st = el.__el;
      const attrs = [...st.attrs].sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => `${k}=${JSON.stringify(fffd(v))}`);
      const style = Object.keys(st.style).filter((k) => typeof st.style[k] !== 'function').sort().map((k) => `${k}:${fffd(String(st.style[k]))}`);
      const data = Object.keys(st.dataset).sort().map((k) => `${k}=${st.dataset[k]}`);
      const props: string[] = [];
      for (const k of Object.keys(st.props).sort()) {
        if (k === 'shadowRoot') continue;
        let v = st.props[k];
        if (k === 'src' && typeof v === 'string' && v.startsWith('blob:')) v = await blobKey(v);
        props.push(`${k}=${typeof v === 'number' && Number.isNaN(v) ? 'NaN' : JSON.stringify(typeof v === 'string' ? fffd(v) : v)}`);
      }
      for (const k of Object.keys(el).sort()) {
        const v = el[k];
        if (k.startsWith('_') || k === 'nodeType' || (v !== null && typeof v === 'object') || typeof v === 'function') continue;
        props.push(`own.${k}=${typeof v === 'number' && Number.isNaN(v) ? 'NaN' : JSON.stringify(v)}`);
      }
      // the fake DOM keeps an element's own text (`textContent = …`) outside its children
      const own = (el as unknown as { __text: string }).__text;
      out.push(`${depth}<${st.tag} ${attrs.join(' ')} {${style.join(';')}} [${data.join(' ')}] (${props.join(' ')})${own ? ` ${JSON.stringify(fffd(own))}` : ''}`);
      if (st.tag === 'style') { out.push(`${depth}css=${createHash('sha1').update(c.textContent ?? '').digest('hex')}`); continue; }
      await walk(c, depth + 1);
    }
  };
  await walk(root, 0);
  return out.join('\n');
}

function firstDiff(x: string, y: string): string {
  const a = x.split('\n');
  const b = y.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return `line ${i}:\n  ts:   ${a[i]}\n  rust: ${b[i]}`;
  return 'equal';
}

describe.skipIf(!ON)('<universal-write-diff>: Rust view vs frozen TS element', () => {
  it('renders every corpus pair identically', async () => {
    const dom = installFakeDom();
    // the frozen element and docx-core, bundled from the frozen checkout's dist (bare imports through its node_modules)
    const req = createRequire(join(TS_ROOT, 'write', 'package.json'));
    const esbuild = req('esbuild') as typeof import('esbuild');
    const out = join(REPO, 'core', 'target', 'tmp', 'w5', 'frozen-diff.mjs');
    await esbuild.build({
      stdin: {
        contents: `export { DocxPackage, readFullDocument } from '@universal-office/docx-core';\nexport { UniversalWriteDiffElement } from './packages/compare/dist/universal-write-diff.js';\n`,
        resolveDir: join(TS_ROOT, 'write'), loader: 'js',
      },
      bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    });
    const frozen = await import(pathToFileURL(out).href) as { DocxPackage: { load(b: Uint8Array): unknown; empty(): { setPartText(p: string, t: string): void; save(): Uint8Array } }; readFullDocument(p: unknown): { blocks: unknown[] } };
    const TsCtor = dom.customElements.get('universal-write-diff')!;
    const { UniversalWriteDiffElement } = await import('../src/universal-write-diff.js');
    dom.customElements.define('universal-write-diff-rust', UniversalWriteDiffElement as unknown as CustomElementConstructor);
    configureCompare(wasmBytes());
    const testkit = await import(pathToFileURL(join(REPO, 'core/crates/uo-testkit/js/testkit.mjs')).href);
    const { quirkPairs } = await import(pathToFileURL(join(REPO, 'core/crates/uo-docx/js/quirk-d5a.mjs')).href);

    // the corpus of capture-compare.mjs, in its order
    const files: { rel: string; file: string }[] = [
      ...testkit.walk(testkit.fixtureDir(REPO, 'write/packages/docx-layout/test/oracle'), (f: string) => f.endsWith('.docx')),
      ...testkit.walk(testkit.fixtureDir(REPO, 'write/packages/docx-core/test/fixtures'), (f: string) => f.endsWith('.docx')),
    ].map((file: string) => ({ rel: testkit.corpusKey(REPO, file), file }));
    const docs = files.map(({ rel, file }) => {
      const bytes: Uint8Array = new Uint8Array(readFileSync(file));
      try { return { rel, bytes, full: frozen.readFullDocument(frozen.DocxPackage.load(bytes)) }; } catch { return { rel, bytes, full: null }; }
    });
    const pairs: { key: string; a: (typeof docs)[number]; b: (typeof docs)[number]; self: boolean }[] = [];
    docs.forEach((d, i) => {
      if (!d.full) return;
      pairs.push({ key: `${d.rel}|${d.rel}#diff`, a: d, b: d, self: true });
      const next = docs[i + 1];
      if (next?.full) pairs.push({ key: `${d.rel}|${next.rel}#diff`, a: d, b: next, self: false });
      const far = docs[i + 7];
      if (i % 5 === 0 && far?.full) pairs.push({ key: `${d.rel}|${far.rel}#diff`, a: d, b: far, self: false });
    });
    for (const { key, a, b } of quirkPairs() as { key: string; a: [string, string][]; b: [string, string][] }[]) {
      const pkg = (parts: [string, string][]) => { const p = frozen.DocxPackage.empty(); for (const [path, data] of parts) p.setPartText(path, data); return p.save(); };
      const ab = pkg(a), bb = pkg(b);
      const side = (bytes: Uint8Array) => { try { return { rel: key, bytes, full: frozen.readFullDocument(frozen.DocxPackage.load(bytes)) }; } catch { return { rel: key, bytes, full: null }; } };
      pairs.push({ key: `${key}#diff`, a: side(ab), b: side(bb), self: false });
    }

    const settle = async (): Promise<void> => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
    const shadow = (el: AnyEl): ShadowRoot => el['shadowRoot'] as ShadowRoot;
    const firstBand = (r: ShadowRoot): HTMLElement | null => {
      const go = (n: Node): HTMLElement | null => {
        for (const c of Array.from(n.childNodes)) {
          if ((c as Element).getAttribute?.('class') === 'uwd-band') return c as HTMLElement;
          const x = go(c);
          if (x) return x;
        }
        return null;
      };
      return go(r);
    };
    const views = async (el: AnyEl): Promise<string[]> => {
      await settle();
      const out = [await serialise(shadow(el))];
      el.setAttribute('view', 'diffs');
      await settle();
      out.push(await serialise(shadow(el)));
      const band = firstBand(shadow(el));
      if (band) { band.click(); await settle(); out.push(await serialise(shadow(el))); }
      return out;
    };

    let compared = 0, skipped = 0, bothFail = 0, limited = 0, blocks = 0, nodes = 0;
    const mismatches: string[] = [];
    for (const pr of pairs) {
      if (ONLY && !pr.key.startsWith(ONLY)) continue;
      if (!pr.a.full || !pr.b.full) { // the capture's `error` facet: the TS could not read; the Rust must refuse too
        const el = new (dom.customElements.get('universal-write-diff-rust')!)() as AnyEl;
        dom.document.body.appendChild(el as unknown as FakeNode);
        const ok = await (el['loadPair'] as (a: Uint8Array, b: Uint8Array) => Promise<void>)(pr.a.bytes, pr.b.bytes).then(() => true, () => false);
        (el as unknown as FakeNode).remove();
        if (ok) mismatches.push(`${pr.key}: the TS refuses, the Rust reads`); else bothFail++;
        continue;
      }
      const n = pr.a.full.blocks.length + pr.b.full.blocks.length;
      if (pr.self ? pr.a.full.blocks.length > MAX_SELF : n > MAX_PAIR) { skipped++; continue; }
      const ts = new TsCtor() as AnyEl;
      const rs = new (dom.customElements.get('universal-write-diff-rust')!)() as AnyEl;
      for (const el of [ts, rs]) { el.setAttribute('lang', 'en'); el.setAttribute('left-label', 'A'); el.setAttribute('right-label', 'B'); dom.document.body.appendChild(el as unknown as FakeNode); }
      const readies: unknown[] = [];
      ts.addEventListener('ready', (e) => readies[0] = (e as CustomEvent).detail);
      rs.addEventListener('ready', (e) => readies[1] = (e as CustomEvent).detail);
      let tsErr = false, rsErr = false;
      try { (ts['loadDocuments'] as (a: unknown, b: unknown) => void)(pr.a.full, pr.b.full); } catch { tsErr = true; }
      try { await (rs['loadPair'] as (a: Uint8Array, b: Uint8Array) => Promise<void>)(pr.a.bytes, pr.b.bytes); } catch { rsErr = true; }
      if (tsErr || rsErr) {
        if (tsErr !== rsErr) mismatches.push(`${pr.key}: error ts=${tsErr} rust=${rsErr}`); else bothFail++;
      } else {
        const view = rs['_view'] as { limited: boolean; diff: unknown };
        if (view.limited) limited++;
        const [tv, rv] = [await views(ts), await views(rs)];
        if (process.env['UO_COMPARE_PARITY_DUMP'] === pr.key) console.log(`ts:
${tv[0]}
rust:
${rv[0]}`);
        const tsDiff = JSON.stringify(ts['_diff']);
        const rsDiff = JSON.stringify(view.diff);
        if (tsDiff !== rsDiff) mismatches.push(`${pr.key}: DocDiff differs${view.limited ? ' (Rust limited)' : ''}`);
        else if (JSON.stringify(readies[0]) !== JSON.stringify(readies[1])) mismatches.push(`${pr.key}: ready ${JSON.stringify(readies)}`);
        else {
          for (let i = 0; i < Math.max(tv.length, rv.length); i++) {
            if (tv[i] !== rv[i]) { mismatches.push(`${pr.key}: view ${i} ${firstDiff(tv[i] ?? '', rv[i] ?? '')}`); break; }
          }
        }
        compared++;
        blocks += n;
        nodes += rv[0]!.split('\n').length;
      }
      (ts as unknown as FakeNode).remove();
      (rs as unknown as FakeNode).remove();
    }
    console.log(`compare parity: ${compared} pairs compared (${blocks} blocks, ${nodes} serialised nodes in the 'all' view), ${bothFail} refused by both, ${skipped} skipped (capture sizes), ${limited} Rust-limited, ${mismatches.length} mismatches`);
    for (const m of mismatches.slice(0, 20)) console.log(m);
    expect(mismatches).toEqual([]);
  }, 6 * 3600_000);
});
