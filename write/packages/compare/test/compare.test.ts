// compareDocx / diffDocx (0.10): two .docx as bytes, the Rust diff (uo-compare.wasm) and both final views. The diff's
// semantics are the TS diffDocuments' (uo-docx `compare` parity: core/docs/modules/uo-docx-d5/D5a.md); these tests
// check the API, the view's fields and the element's interactions over small packages.
import { beforeAll, describe, expect, it } from 'vitest';
import { installFakeDom, type FakeDom, type FakeNode } from '../../../test-support/fake-dom.js';
// the API module, not the index: the element must load after the fake DOM is installed
import { CompareError, compareDocx, configureCompare, DEFAULT_DOC_DIFF_OPTIONS, diffDocx, loadCompareModule } from '../src/compare.js';
import type { DiffParagraph, DiffTable } from '../src/view.js';
import { docx, HAS_WASM, p, tbl, wasmBytes } from './docx.js';

let dom: FakeDom;

beforeAll(async () => {
  dom = installFakeDom();
  await import('../src/universal-write-diff.js');
  if (HAS_WASM) configureCompare(wasmBytes());
}, 60_000);

const kinds = (d: { edits: { kind: string }[] }): string[] => d.edits.map((e) => e.kind);

describe.skipIf(!HAS_WASM)('compareDocx', () => {
  it('loads the module once and compares identical documents as one equal edit', async () => {
    await loadCompareModule();
    const a = docx(p('Alpha') + p('Beta'));
    const v = await compareDocx(a, a.slice().buffer);
    expect(kinds(v.diff)).toEqual(['equal']);
    expect(v.diff.stats).toEqual({ inserted: 0, deleted: 0, changed: 0, formatOnly: 0, equal: 2 });
    expect(v.limited).toBe(false);
    expect(v.a.blocks.map((b) => (b as DiffParagraph).runs.map((r) => r.text).join(''))).toEqual(['Alpha', 'Beta']);
  });

  it('an inserted paragraph, a changed word (intra marks) and the TS object shape', async () => {
    const a = docx(p('one two three') + p('x') + p('tail'));
    const b = docx(p('one TWO three') + p('x') + p('new') + p('tail'));
    const d = await diffDocx(a, b);
    expect(kinds(d)).toEqual(['change', 'equal', 'insert', 'equal']);
    expect(d.edits[2]).toEqual({ kind: 'insert', a: { start: 3, end: 2 }, b: { start: 3, end: 3 }, aBlocks: [], bBlocks: [2] });
    const change = d.edits[0]!;
    expect(Object.keys(change)).toEqual(['kind', 'a', 'b', 'aBlocks', 'bBlocks', 'intra']);
    expect(change.intra).toEqual([
      { kind: 'delete', side: 'a', pairOffset: 0, startCh: 4, endCh: 7 },
      { kind: 'insert', side: 'b', pairOffset: 0, startCh: 4, endCh: 7 },
    ]);
    const noIntra = await diffDocx(a, b, { intraWord: false });
    expect(noIntra.edits[0]!.intra).toBeUndefined();
    const myers = await diffDocx(a, b, { algorithm: 'myers' });
    expect(kinds(myers)).toEqual(['change', 'equal', 'insert', 'equal']);
  });

  it('format-only changes and the run props of the view', async () => {
    const a = docx(p('same'));
    const b = docx(p('same', '<w:b/><w:color w:val="FF0000"/><w:sz w:val="28"/>', '<w:jc w:val="center"/><w:ind w:left="720"/>'));
    const v = await compareDocx(a, b);
    expect(v.diff.edits[0]).toMatchObject({ kind: 'change', formatOnly: true, importance: 'minor' });
    const para = v.b.blocks[0] as DiffParagraph;
    expect(para.props).toMatchObject({ alignment: 'center', indentLeftTwips: 720 });
    expect(para.runs[0]!.props).toMatchObject({ bold: true, color: 'FF0000', szHalfPt: 28, italic: false });
  });

  it('tables: a row inserted is a change with a nested row diff', async () => {
    const a = docx(tbl([['a', 'b'], ['c', 'd']]));
    const b = docx(tbl([['a', 'b'], ['x', 'y'], ['c', 'd']]));
    const v = await compareDocx(a, b);
    expect(kinds(v.diff)).toEqual(['change']);
    expect(v.diff.edits[0]!.tableRows).toEqual([[
      { kind: 'equal', aRows: [0], bRows: [0] },
      { kind: 'insert', aRows: [], bRows: [1] },
      { kind: 'equal', aRows: [1], bRows: [2] },
    ]]);
    const t = v.b.blocks[0] as DiffTable;
    expect(t.type).toBe('table');
    expect(t.rows.map((r) => r.cells.map((c) => c.paragraphs[0]!.runs[0]!.text))).toEqual([['a', 'b'], ['x', 'y'], ['c', 'd']]);
  });

  it('an unreadable document rejects with a CompareError that names the side', async () => {
    const ok = docx(p('x'));
    const e = await compareDocx(ok, new Uint8Array([1, 2, 3])).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CompareError);
    expect((e as CompareError).status).toBe(5);
    expect((e as CompareError).side).toBe('b');
    expect(DEFAULT_DOC_DIFF_OPTIONS).toEqual({ algorithm: 'histogram', intraWord: true });
  });
});

describe.skipIf(!HAS_WASM)('<universal-write-diff> on the Rust diff', () => {
  type El = HTMLElement & {
    loadPair(a: Uint8Array, b: Uint8Array, o?: { leftLabel?: string; rightLabel?: string }): Promise<void>;
    stats: unknown; view: 'all' | 'diffs';
  };
  const make = (): El => {
    const Ctor = dom.customElements.get('universal-write-diff')!;
    const el = new Ctor() as El;
    el.setAttribute('lang', 'en');
    dom.document.body.appendChild(el as unknown as FakeNode);
    return el;
  };
  const settle = async (): Promise<void> => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
  const shadow = (el: HTMLElement): ShadowRoot => (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot;
  const all = (n: Node, cls: string, out: Element[] = []): Element[] => {
    for (const c of Array.from(n.childNodes)) {
      if ((c as Element).getAttribute?.('class')?.split(' ').includes(cls)) out.push(c as Element);
      all(c, cls, out);
    }
    return out;
  };

  it('renders the cells, the intra marks, the stats; ready and block-click fire; bands collapse', async () => {
    const el = make();
    let ready: unknown = null;
    el.addEventListener('ready', (e) => { ready = (e as CustomEvent).detail; });
    const a = docx(p('keep 1') + p('keep 2') + p('one two'));
    const b = docx(p('keep 1') + p('keep 2') + p('one three'));
    await el.loadPair(a, b, { leftLabel: 'v1', rightLabel: 'v2' });
    await settle();
    expect(ready).toEqual({ stats: { inserted: 0, deleted: 0, changed: 1, formatOnly: 0, equal: 2 } });
    const root = shadow(el);
    expect(all(root, 'uwd-cell').length).toBe(6);
    expect(all(root, 'uwd-intra--del').map((x) => x.textContent)).toEqual(['two']);
    expect(all(root, 'uwd-intra--ins').map((x) => x.textContent)).toEqual(['three']);
    expect(all(root, 'uwd-stat').map((x) => x.textContent)).toEqual(['1 changed']);
    expect(all(root, 'uwd-pane-header').map((x) => x.textContent)).toEqual(['v1', 'v2']);
    let click: unknown = null;
    el.addEventListener('block-click', (e) => { click = (e as CustomEvent).detail; });
    (all(root, 'uwd-cell')[5] as HTMLElement).click();
    expect(click).toEqual({ editIndex: 1, side: 'b', blockIndex: 2 });
    el.view = 'diffs';
    await settle();
    const bands = all(shadow(el), 'uwd-band');
    expect(bands.map((x) => x.textContent)).toEqual(['… 2 unchanged blocks …']);
    (bands[0] as HTMLElement).click();
    await settle();
    expect(all(shadow(el), 'uwd-band').length).toBe(0);
    (el as unknown as FakeNode).remove();
  });

  it('a newer loadPair wins and a failed one keeps the previous comparison', async () => {
    const el = make();
    const one = docx(p('one'));
    const two = docx(p('two'));
    const first = el.loadPair(one, two);
    const second = el.loadPair(one, one);
    await Promise.all([first, second]);
    await settle();
    expect(el.stats).toEqual({ inserted: 0, deleted: 0, changed: 0, formatOnly: 0, equal: 1 });
    await expect(el.loadPair(one, new Uint8Array(4))).rejects.toBeInstanceOf(CompareError);
    expect(el.stats).toEqual({ inserted: 0, deleted: 0, changed: 0, formatOnly: 0, equal: 1 });
    (el as unknown as FakeNode).remove();
  });
});
