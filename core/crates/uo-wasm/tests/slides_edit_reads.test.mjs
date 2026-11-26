// "Slides without the TS model" (P1): the read queries of the Slides EDITOR session (`uo_slides_editor_query`: `slide`,
// `findShapes`, `layouts`, `slideLayout`, `properties`; src/slides_edit/read.rs) against what `<universal-slides>` read from the
// frozen TS model before (the editing surface's fields of `readSlide`, `findText`, and `listLayouts`/`layoutOf`/`readProperties`
// of the frozen editor's `deck-edit.ts`), over the tracked samples and the committed generated decks; then the same after a few
// edits (the session's own model after the package changed). Node only (it imports the frozen TS).
//
//   cargo build -p uo-wasm --no-default-features --features count,slides-edit --target wasm32-unknown-unknown --profile wasm
//   UO_WASM_PATH=<that .wasm> [UO_PPT_WASM_PATH=<uo-slides-ppt.wasm>] [UO_TS_ROOT=<frozen checkout>] [UO_ER_DECKS=<n per group, default 60>]
//     node --test crates/uo-wasm/tests/slides_edit_reads.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bindSlides, bindSlidesPpt } from '../js/slides.mjs';
import { bindSlidesEditor } from '../js/slides-editor.mjs';
import { loadSlidesCore, readSample, trackedSamples, tsRoot } from '../../uo-pptx/js/lib/common.mjs';

const TS = { tsStrict: true };
const here = dirname(fileURLToPath(import.meta.url));
const wasmPath = process.env.UO_WASM_PATH ?? join(here, '../../../target/wasm32-unknown-unknown/wasm/uo_wasm.wasm');
const ex = (await WebAssembly.instantiate(readFileSync(wasmPath), {})).instance.exports;
const uo = bindSlides(ex);
const ue = bindSlidesEditor(ex, uo);
const pptPath = process.env.UO_PPT_WASM_PATH ?? join(here, '../../../target/b7/uo-slides-ppt.wasm');
const ppt = existsSync(pptPath) ? bindSlidesPpt((await WebAssembly.instantiate(readFileSync(pptPath), {})).instance.exports) : null;
const root = tsRoot({ opt: (_n, d) => d, has: () => false });
const core = await loadSlidesCore(root);
// the frozen editor's deck-edit.ts (TypeScript source): bundled once by the frozen esbuild, slides-core = the frozen dist
const esbuild = createRequire(join(root, 'write/package.json'))('esbuild');
const tmp = join(here, '../../../target/tmp/slides-edit-reads');
mkdirSync(tmp, { recursive: true });
await esbuild.build({
  entryPoints: [join(root, 'slides/packages/slides/src/deck-edit.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'deck-edit.mjs'),
  alias: { '@universal-office/slides-core': join(root, 'slides/packages/slides-core/dist/index.js') }, logLevel: 'warning',
  nodePaths: [join(root, 'slides/node_modules'), join(root, 'write/node_modules')],
});
const deckEdit = await import(pathToFileURL(join(tmp, 'deck-edit.mjs')).href);

const isCfb = (b) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
const DECKS_DIR = join(here, '../../uo-pptx/tests/captures/decks');
const N = Number(process.env.UO_ER_DECKS ?? 60);
const decks = [];
for (const rel of trackedSamples()) if (/\.(pptx|ppt)$/i.test(rel) && (!isCfb(readSample(rel)) || ppt)) decks.push([`samples/${rel}`, () => readSample(rel)]);
for (const g of ['b1a', 'b5b', 'b6a', 'c1d']) {
  const dir = join(DECKS_DIR, g);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.pptx')).sort().slice(0, N)) decks.push([`${g}/${f}`, () => new Uint8Array(readFileSync(join(dir, f)))]);
}

/** The editing read model of a slide, presence normalized as the element reads it (the same projection as slides_edit_switch.mjs). */
function view(s) {
  if (!s) return null;
  const tm = s.timing ?? { hidden: false, steps: [] };
  const tr = tm.transition;
  const body = (b) => (b ? [b.anchor ?? null, b.fontScale ?? null, b.paragraphs.map((p) => [p.align ?? null, p.endSz ?? null, !!p.bullet, p.bulletAutoNum ?? null,
    p.runs.map((r) => [r.text, !!r.bold, !!r.italic, !!r.underline, !!r.strike, r.sz ?? null, r.font ?? null, r.color ?? null, r.hyperlink ?? null])])] : null);
  return JSON.stringify({
    bg: s.bg?.type === 'solid' && s.bg.color ? s.bg.color : null,
    h: !!tm.hidden,
    tr: tr ? [tr.type, tr.attrs?.dir ?? null, tr.durMs, tr.advTmMs ?? null, !!tr.advClick] : null,
    st: tm.steps.map((st) => [!!st.auto, st.effects.map((e) => [e.nodeType ?? null, e.presetClass, e.presetId, String(e.durMs), e.startMs, e.target?.spid ?? null])]),
    sh: s.shapes.map((x) => [x.id, x.name, !!x.inherited, !!x.isTextBox, !!x.media, !!x.image, !!x.table, !!x.chartXml, x.phType ?? null, x.phIdx ?? null,
      x.geom ?? null, x.dgmId ?? null, x.dgmTextOf ?? null, x.groupIds?.length ? x.groupIds : null,
      x.xfrm ? [x.xfrm.x, x.xfrm.y, x.xfrm.cx, x.xfrm.cy, x.xfrm.rot ?? null] : null, body(x.txBody)]),
  });
}

/** The Rust answer in the element's names (ed-model.ts `slideFromWire`, restated here: the test reads the wire as the element does). */
function fromWire(w) {
  if (!w.exists) return null;
  return {
    shapes: w.shapes.map((x) => ({
      id: x.id, name: x.name, inherited: x.inherited, isTextBox: x.textBox, media: x.media, image: x.image, table: x.table, chartXml: x.chart ? 'chart' : undefined,
      phType: x.phType, phIdx: x.phIdx, geom: x.geom, dgmId: x.dgmId, dgmTextOf: x.dgmTextOf, groupIds: x.groupIds, xfrm: x.xfrm,
      txBody: x.body ? { anchor: x.body.anchor, fontScale: x.body.fontScale, paragraphs: x.body.paragraphs } : undefined,
    })),
    bg: w.bgColor !== undefined ? { type: 'solid', color: w.bgColor } : undefined,
    timing: {
      hidden: !!w.hidden,
      transition: w.transition ? { type: w.transition.kind, attrs: w.transition.dir !== undefined ? { dir: w.transition.dir } : {}, durMs: w.transition.durMs, advTmMs: w.transition.advTmMs, advClick: !!w.transition.advClick } : undefined,
      steps: w.steps.map((st) => ({ auto: !!st.auto, effects: st.effects.map((e) => ({ ...e, target: e.spid !== undefined ? { spid: e.spid } : undefined })) })),
    },
  };
}

/** The TS view of a package: the slides `<universal-slides>` read, or null when the TS refuses it. */
function tsDeck(bytes) {
  let pkg, pres;
  try { pkg = core.PptxPackage.load(bytes); pres = core.readPresentation(pkg); } catch { return null; }
  const slides = [], paths = [];
  for (const ref of pres.slides) {
    if (!ref.target) continue;
    paths.push(ref.target);
    try { slides.push(core.readSlide(pkg, ref.target)); } catch { slides.push({ shapes: [] }); }
  }
  return { pkg, pres, slides, paths };
}

/** `findText` of the element over the TS model. */
function tsFind(slides, query, matchCase) {
  if (!query) return [];
  const q = matchCase ? query : query.toLowerCase();
  const out = [];
  slides.forEach((s, si) => s.shapes.forEach((sh, i) => {
    if (sh.inherited || !sh.txBody) return;
    const text = sh.txBody.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
    if ((matchCase ? text : text.toLowerCase()).includes(q)) out.push({ slide: si, shape: i });
  }));
  return out;
}

const QUERIES = [['e', false], ['Line', true], ['the', false], ['ÇÃO', false], ['x', true]];
const PROPS = ['title', 'subject', 'author', 'keywords', 'description', 'lastModifiedBy', 'created', 'modified'];

/** Every read query against the TS over the package as it is now; returns the number of slides compared. */
function compare(key, ed, ts, tot) {
  const q = (o) => ed.query(o);
  const n = ts.slides.length;
  assert.equal(q({ t: 'slide', i: n }).exists, false, `${key}: slide past the end`);
  ts.slides.forEach((s, i) => {
    tot.slides++;
    const a = q({ t: 'slide', i });
    tot.shapes += s.shapes.length;
    const vr = view(fromWire(a)), vt = view(s);
    if (vr !== vt) tot.diff(`${key}#${i}`, `slide ${vr?.slice(0, 300)} != ${vt?.slice(0, 300)}`);
    const lr = q({ t: 'slideLayout', i }).value, lt = deckEdit.layoutOf(ts.pkg, ts.paths[i]);
    if (lr !== lt) tot.diff(`${key}#${i}`, `layout ${lr} != ${lt}`);
  });
  for (const [s, mc] of QUERIES) {
    tot.finds++;
    const fr = q({ t: 'findShapes', query: s, matchCase: mc }).v, ft = tsFind(ts.slides, s, mc);
    if (JSON.stringify(fr) !== JSON.stringify(ft)) tot.diff(key, `find ${s}: ${JSON.stringify(fr).slice(0, 200)} != ${JSON.stringify(ft).slice(0, 200)}`);
  }
  let lt;
  try { lt = deckEdit.listLayouts(ts.pkg); } catch { lt = []; }
  const lr = q({ t: 'layouts' }).v;
  tot.layouts += lt.length;
  if (JSON.stringify(lr.map((l) => [l.path, l.name, l.type, l.master])) !== JSON.stringify(lt.map((l) => [l.path, l.name, l.type, l.master]))) tot.diff(key, 'layouts');
  const pr = q({ t: 'properties' }), pt = deckEdit.readProperties(ts.pkg);
  const po = Object.fromEntries(PROPS.filter((k) => pr[k] !== undefined).map((k) => [k, pr[k]]));
  if (JSON.stringify(po) !== JSON.stringify(Object.fromEntries(PROPS.filter((k) => pt[k] !== undefined).map((k) => [k, pt[k]])))) tot.diff(key, `properties ${JSON.stringify(po)} != ${JSON.stringify(pt)}`);
}

test('the editor read queries equal the frozen TS reads (open, then after edits)', () => {
  const diffs = [];
  const tot = { decks: 0, slides: 0, shapes: 0, finds: 0, layouts: 0, edited: 0, diff: (w, m) => { if (diffs.length < 20) diffs.push(`${w}: ${m}`); else diffs.length++; } };
  for (const [key, get] of decks) {
    const raw = get();
    const bytes = isCfb(raw) ? ppt.convert(raw, TS) : raw;
    const ts = tsDeck(bytes);
    if (!ts) continue;
    const d = uo.open(bytes, TS);
    const ed = ue.newEditor(d.ptr);
    try {
      tot.decks++;
      compare(key, ed, ts, tot);
      // a few edits, then the session's model is compared with the TS reading the session's saved package
      if (ts.slides.length) {
        ed.setTextLang('pt-BR');
        ed.apply({ t: 'insertTextBox', text: 'Linha um\nLine two' });
        ed.apply({ t: 'setSlideTransition', target: { t: 'slide', v: 0 }, spec: { type: 'push', dir: 'u', speed: 'slow', advanceOnClick: false, advanceAfterMs: 1500 } });
        ed.apply({ t: 'setSlideBackground', target: { t: 'all' }, color: '#1F4E79' });
        ed.apply({ t: 'setProperties', title: 'T & <1>', author: 'Eric' });
        ed.apply({ t: 'addSlide' });
        ed.apply({ t: 'setSlideHidden', i: 0, hidden: true });
        const after = tsDeck(ed.save());
        if (after) { tot.edited++; compare(`${key} (edited)`, ed, after, tot); }
      }
    } finally {
      ed.free();
      d.free();
    }
  }
  console.log(`editor reads: ${tot.decks} decks (+${tot.edited} edited), ${tot.slides} slides, ${tot.shapes} shapes, ${tot.finds} finds, ${tot.layouts} layouts, ${diffs.length} differences`);
  assert.deepEqual(diffs, []);
});
