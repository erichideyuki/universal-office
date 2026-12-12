// Comparison of the bidi oracle with unicode-bidi 0.3.18 (gate-1 rule of core/docs/modules/uo-text-bidi.md).
//
//   node write/tools/bidi-lab/compare.mjs [--app word|ppt|xl] [--verbose] [--case name]
//
// For each fixture core/tests/fixtures/bidi-oracle/<case>.<app>.json, the case text runs through the throwaway harness
// uax9/ (unicode-bidi over UTF-16, explicit paragraph level, our L1, the crate's L2) with the app's own line ranges,
// and what is observable is compared: per line, the visual order of the units the app drew and the direction parity of
// each. Every mismatch is then retried under pre-processing VARIANTS, alone and in combinations of up to three:
//   class (a): paragraph level, the line step (L1) — outside the crate's resolution → wrap is fine;
//   class (b): a copy of the text with controls inserted or a neutral/weak unit swapped for a strong one of the same
//              UTF-16 length (U+05D0 for R, 'a' for L), or brackets swapped for a non-bracket ON → wrap with pre-processing;
//   class (c): nothing matches → resolution the crate cannot express → own port. A variant of class x is a probe of a
//              hypothesis that needs resolution the crate keeps private (our own BD16 pairing and weak types): a case
//              it fixes is class (c) with the rule identified.
// The PRESET of an app (what its BidiRules would be) is the one combination that matches the most of its cases: the
// best of up to three variants, extended greedily and pruned by leave-one-out. The cases it misses are classified by
// the variants that, added to it, make them match. A tab draws no ink: its position is compared, not its parity
// (Excel draws a tab as a zero-width glyph at no meaningful place: its tabs leave the comparison).
//   --try "<v> + <v>": the diffs of one combination; --app, --case: filters. Output: .out/compare.json.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const fixDir = join(repo, 'core', 'tests', 'fixtures', 'bidi-oracle');
const outDir = join(here, '.out');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const appFilter = opt('--app');
const caseFilter = opt('--case');
const verbose = argv.includes('--verbose');

// ---------------------------------------------------------------- harness
const targetDir = join(tmpdir(), 'uo-bidi', 'target');
const exe = join(targetDir, 'release', process.platform === 'win32' ? 'bidi-lab-uax9.exe' : 'bidi-lab-uax9');
{
  const r = spawnSync('cargo', ['build', '--release', '--offline', '--quiet'], { cwd: join(here, 'uax9'), stdio: 'inherit',
    env: { ...process.env, CARGO_TARGET_DIR: targetDir } });
  if (r.status !== 0) throw new Error('cargo build of uax9 failed');
}
function runJobs(jobs) {
  mkdirSync(outDir, { recursive: true });
  const f = join(outDir, 'jobs.json');
  writeFileSync(f, JSON.stringify(jobs));
  const r = spawnSync(exe, [f], { maxBuffer: 1 << 30, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
}

// ---------------------------------------------------------------- fixtures
const fixtures = readdirSync(fixDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(fixDir, f), 'utf8')))
  .filter((x) => (!appFilter || x.app === appFilter || (appFilter === 'xl' && x.app === 'xl-context')) && (!caseFilter || x.case === caseFilter));
const codeUnits = (s) => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i));
const baseLevel = (fx) => fx.base === 'rtl' ? 1 : fx.base === 'ltr' ? 0 : null;
// classes of the plain text (one harness pass)
{
  const res = runJobs(fixtures.map((fx) => ({ text: codeUnits(fx.text), para: baseLevel(fx), lines: [], l1: 'uax9' })));
  fixtures.forEach((fx, i) => { fx.classes = res[i].classes; });
}

// ---------------------------------------------------------------- variants
// a working copy: [{ u: code unit, o: original offset | -1 (inserted) }], plus para and l1
const LRE = 0x202a, RLE = 0x202b, PDF = 0x202c, LRO = 0x202d, RLO = 0x202e, LRI = 0x2066, RLI = 0x2067, FSI = 0x2068, PDI = 0x2069;
const ALEF = 0x05d0, LATIN_A = 0x61, BANG = 0x21, ZWSP = 0x200b;
const isRtlRun = (fx, o) => fx.runs.some((r) => r.rtl && o >= r.start && o < r.end);
const isCsRun = (fx, o) => fx.runs.some((r) => r.cs && o >= r.start && o < r.end);
const swapIn = (pred, classes, to) => (fx, st) => {
  for (const x of st.units) if (x.o >= 0 && pred(fx, x.o) && classes.includes(fx.classes[x.o])) x.u = to;
};
// wraps maximal groups of consecutive runs of the same direction (rtl → R, else L); `all` also wraps the groups
// that have the paragraph's direction
const wrapRuns = (isolate, all) => (fx, st) => {
  const para = fx.base === 'rtl' ? 'R' : 'L';
  const dirOf = (o) => (isRtlRun(fx, o) ? 'R' : 'L');
  const out = [];
  let cur = null;
  const close = () => { if (cur) out.push({ u: isolate ? PDI : PDF, o: -1 }); cur = null; };
  for (const x of st.units) {
    if (x.o < 0) { out.push(x); continue; }
    const d = dirOf(x.o);
    if (d !== cur?.d) {
      close();
      if (all || d !== para) {
        cur = { d };
        out.push({ u: isolate ? (d === 'R' ? RLI : LRI) : (d === 'R' ? RLE : LRE), o: -1 });
      }
    }
    out.push(x);
  }
  close();
  st.units = out;
};
const isoAs = (mode) => (fx, st) => {
  const u = st.units;
  for (let i = 0; i < u.length; i++) {
    const c = u[i].u;
    if (u[i].o < 0 || ![LRI, RLI, FSI, PDI].includes(c)) continue;
    if (mode === 'bn') { u[i].u = ZWSP; continue; }
    if (c === PDI) { u[i].u = PDF; continue; }
    if (c === LRI) { u[i].u = LRE; continue; }
    if (c === RLI) { u[i].u = RLE; continue; }
    // FSI: first strong before the matching PDI
    let d = LRE;
    for (let j = i + 1, depth = 0; j < u.length; j++) {
      const cj = u[j].u;
      if ([LRI, RLI, FSI].includes(cj)) depth++;
      else if (cj === PDI) { if (depth-- === 0) break; }
      else if (depth === 0 && u[j].o >= 0) {
        const k = fx.classes[u[j].o];
        if (k === 'L') { d = LRE; break; }
        if (k === 'R' || k === 'AL') { d = RLE; break; }
      }
    }
    u[i].u = d;
  }
};
// FSI (and its matching PDI) replaced
function fsiPdi(st, open, close) {
  const u = st.units, stack = [];
  for (let i = 0; i < u.length; i++) {
    if (u[i].u === LRI || u[i].u === RLI) stack.push(null);
    else if (u[i].u === FSI && u[i].o >= 0) { stack.push(i); u[i].u = open; }
    else if (u[i].u === PDI && stack.length) { if (stack.pop() !== null) u[i].u = close; }
  }
}
// PowerPoint's apparent N1/N2: a neutral (WS, ON) takes the direction of the strong character before it (sos at the
// start), swapped in a copy for a strong unit of that direction
// (CS/ES/ET count as neutrals unless W4/W5 keep them with a number: next to EN/AN)
const prevStrong = (numR) => (fx, st) => {
  let prev = fx.base === 'rtl' ? 'R' : 'L';
  const cls = (o) => (o >= 0 && o < fx.classes.length ? fx.classes[o] : null);
  const num = (k) => k === 'EN' || k === 'AN';
  for (const x of st.units) {
    if (x.o < 0) continue;
    const k = x.u === ALEF ? 'R' : fx.classes[x.o];
    if (k === 'L') prev = 'L';
    else if (k === 'R' || k === 'AL' || (numR && num(k))) prev = 'R';
    else if (k === 'WS' || k === 'ON' || (['CS', 'ES', 'ET'].includes(k) && !num(cls(x.o - 1)) && !num(cls(x.o + 1)))) {
      x.u = prev === 'R' ? ALEF : LATIN_A;
    }
  }
};
// Hypothesis probe for Word's bracket pairs (class x: it needs our own BD16 pairing and an approximation of the weak
// types, i.e. resolution the crate keeps private): N0 as UAX #9, except that when the pair encloses only the strong
// direction opposite to the embedding, the context that decides is the first strong AFTER the closing bracket (UAX
// #9 c.1 looks BEFORE the opening one). Strong: L; R, AL, EN, AN as R (EN after L as L, W7). The brackets are swapped
// in the copy for a strong unit of the decided direction.
function n0After(fx, st) {
  const u = st.units;
  const lvl = [];
  const stack = [fx.base === 'rtl' ? 1 : 0];
  for (const x of u) {
    const top = stack[stack.length - 1];
    if (x.u === LRE || x.u === LRO || x.u === LRI) { lvl.push(top); stack.push(top % 2 ? top + 1 : top + 2); continue; }
    if (x.u === RLE || x.u === RLO || x.u === RLI) { lvl.push(top); stack.push(top % 2 ? top + 2 : top + 1); continue; }
    if (x.u === PDF || x.u === PDI) { if (stack.length > 1) stack.pop(); lvl.push(stack[stack.length - 1]); continue; }
    lvl.push(top);
  }
  let lastStrong = null;
  const strongAt = u.map((x, i) => {
    if (x.o < 0) return null;
    const k = fx.classes[x.o];
    if (k === 'L') { lastStrong = 'L'; return 'L'; }
    if (k === 'R' || k === 'AL') { lastStrong = 'R'; return 'R'; }
    if (k === 'AN') return 'R';
    if (k === 'EN') return lastStrong === 'L' ? 'L' : 'R';
    return null;
  });
  const OPEN = { 0x28: 0x29, 0x5b: 0x5d, 0x7b: 0x7d };
  const pairs = [], st2 = [];
  u.forEach((x, i) => {
    if (x.o < 0) return;
    if (OPEN[x.u]) { if (st2.length < 63) st2.push({ i, close: OPEN[x.u] }); return; }
    if ([0x29, 0x5d, 0x7d].includes(x.u)) {
      for (let k = st2.length - 1; k >= 0; k--) {
        if (st2[k].close === x.u && lvl[st2[k].i] === lvl[i]) { pairs.push([st2[k].i, i]); st2.length = k; break; }
      }
    }
  });
  for (const [a, b] of pairs) {
    const e = lvl[a] % 2 ? 'R' : 'L';
    const inside = new Set();
    for (let i = a + 1; i < b; i++) if (lvl[i] === lvl[a] && strongAt[i]) inside.add(strongAt[i]);
    if (!inside.size) continue;
    let d = e;
    if (!inside.has(e)) {
      d = e;
      for (let i = b + 1; i < u.length; i++) {
        if (lvl[i] < lvl[a]) break;
        if (lvl[i] === lvl[a] && strongAt[i]) { d = strongAt[i]; break; }
      }
    }
    u[a].u = u[b].u = d === 'R' ? ALEF : LATIN_A;
  }
  // the brackets left (unpaired, or a pair without a strong inside) stay neutral, so the crate cannot pair them anew
  for (const x of u) if (x.o >= 0 && BRACKETS.has(x.u)) x.u = BANG;
}
const BRACKETS = new Set([0x28, 0x29, 0x5b, 0x5d, 0x7b, 0x7d]);
const NEUTRAL = ['WS', 'ON'];
const WEAK = ['WS', 'ON', 'CS', 'ES', 'ET'];
const NONSTRONG = ['WS', 'ON', 'CS', 'ES', 'ET', 'EN', 'AN', 'NSM'];

// group: at most one variant per group in a combination; word: needs run properties (Word only)
const VARIANTS = [
  { id: 'para-auto', cls: 'a', group: 'para', para: () => null },
  { id: 'para-flip', cls: 'a', group: 'para', para: (fx) => (fx.base === 'rtl' ? 0 : 1) },
  { id: 'l1-none', cls: 'a', group: 'l1', l1: 'none' },
  { id: 'l1-seg-only', cls: 'a', group: 'l1', l1: 'seg' },
  { id: 'l1-trail-only', cls: 'a', group: 'l1', l1: 'trail' },
  { id: 'per-line', cls: 'b', group: 'line', perLine: true },
  { id: 'rtlrun-neutral→R', cls: 'b', group: 'rtlrun', word: true, f: swapIn(isRtlRun, NEUTRAL, ALEF) },
  { id: 'rtlrun-weak→R', cls: 'b', group: 'rtlrun', word: true, f: swapIn(isRtlRun, WEAK, ALEF) },
  { id: 'rtlrun-nonstrong→R', cls: 'b', group: 'rtlrun', word: true, f: swapIn(isRtlRun, NONSTRONG, ALEF) },
  { id: 'rtlrun-all→R', cls: 'b', group: 'rtlrun', word: true, f: swapIn(isRtlRun, [...NONSTRONG, 'L'], ALEF) },
  { id: 'ltrrun-neutral→L', cls: 'b', group: 'ltrrun', word: true, f: swapIn((fx, o) => !isRtlRun(fx, o), NEUTRAL, LATIN_A) },
  { id: 'ltrrun-weak→L', cls: 'b', group: 'ltrrun', word: true, f: swapIn((fx, o) => !isRtlRun(fx, o), WEAK, LATIN_A) },
  { id: 'csrun-weak→R', cls: 'b', group: 'csrun', word: true, f: swapIn(isCsRun, WEAK, ALEF) },
  { id: 'runs-embed', cls: 'b', group: 'runwrap', word: true, f: wrapRuns(false, false) },
  { id: 'runs-isolate', cls: 'b', group: 'runwrap', word: true, f: wrapRuns(true, false) },
  { id: 'runs-embed-all', cls: 'b', group: 'runwrap', word: true, f: wrapRuns(false, true) },
  { id: 'N0-after-context', cls: 'x', group: 'brackets', f: n0After },
  { id: 'brackets→ON', cls: 'b', group: 'brackets', f: (fx, st) => { for (const x of st.units) if (BRACKETS.has(x.u)) x.u = BANG; } },
  { id: 'isolates→embeddings', cls: 'b', group: 'iso', f: isoAs('embed') },
  { id: 'isolates→BN', cls: 'b', group: 'iso', f: isoAs('bn') },
  { id: 'isolates→L', cls: 'b', group: 'iso', f: (fx, st) => { for (const x of st.units) if (x.o >= 0 && [LRI, RLI, FSI, PDI].includes(x.u)) x.u = LATIN_A; } },
  { id: 'isolates→ON', cls: 'b', group: 'iso', f: (fx, st) => { for (const x of st.units) if (x.o >= 0 && [LRI, RLI, FSI, PDI].includes(x.u)) x.u = BANG; } },
  { id: 'FSI→BN', cls: 'b', group: 'iso', f: (fx, st) => { fsiPdi(st, ZWSP, ZWSP); } },
  { id: 'FSI→LRI', cls: 'b', group: 'iso', f: (fx, st) => { fsiPdi(st, LRI, PDI); } },
  { id: 'overrides→BN', cls: 'b', group: 'ovr', f: (fx, st) => { for (const x of st.units) if (x.o >= 0 && (x.u === LRO || x.u === RLO)) x.u = ZWSP; } },
  { id: 'NSM→R', cls: 'b', group: 'nsm', f: (fx, st) => { for (const x of st.units) if (x.o >= 0 && fx.classes[x.o] === 'NSM') x.u = ALEF; } },
  { id: 'neutral→prev-strong', cls: 'b', group: 'n2', f: prevStrong(false) },
  { id: 'neutral→prev-strong(num=R)', cls: 'b', group: 'n2', f: prevStrong(true) },
];

// the model every case starts from: w:dir/w:bdo spans as embedding/override controls (ECMA-376), in a copy
function baseState(fx) {
  const st = { units: codeUnits(fx.text).map((u, o) => ({ u, o })), para: baseLevel(fx), l1: 'uax9' };
  if (fx.spans?.length) {
    const ins = new Map(); // original offset -> [before units], end -> after
    for (const s of fx.spans) {
      const open = s.kind === 'dir' ? (s.dir === 'rtl' ? RLE : LRE) : (s.dir === 'rtl' ? RLO : LRO);
      (ins.get(`b${s.start}`) ?? ins.set(`b${s.start}`, []).get(`b${s.start}`)).push(open);
      (ins.get(`a${s.end - 1}`) ?? ins.set(`a${s.end - 1}`, []).get(`a${s.end - 1}`)).push(PDF);
    }
    const out = [];
    for (const x of st.units) {
      for (const u of ins.get(`b${x.o}`) ?? []) out.push({ u, o: -1 });
      out.push(x);
      for (const u of ins.get(`a${x.o}`) ?? []) out.push({ u, o: -1 });
    }
    st.units = out;
  }
  return st;
}

function applyCombo(fx, combo) {
  const st = baseState(fx);
  for (const v of [...combo].sort((p, q) => VARIANTS.indexOf(p) - VARIANTS.indexOf(q))) {
    if (v.para) st.para = v.para(fx);
    if (v.l1) st.l1 = v.l1;
    if (v.perLine) st.perLine = true;
    if (v.f) v.f(fx, st);
  }
  return st;
}

const keyOf = (st) => `${st.para}|${st.l1}|${st.perLine ? 1 : 0}|${st.units.map((x) => x.u).join(',')}`;

// line ranges of the copy: every original line [s, e) plus the inserted units between its originals
function jobOf(fx, st) {
  const pos = new Map();
  st.units.forEach((x, i) => { if (x.o >= 0) pos.set(x.o, i); });
  const starts = fx.lines.map((l, k) => (k === 0 ? 0 : pos.get(l.range[0])));
  const lines = starts.map((s, k) => [s, k + 1 < starts.length ? starts[k + 1] : st.units.length]);
  return { text: st.units.map((x) => x.u), para: st.para, lines, l1: st.l1, perLine: !!st.perLine };
}

function compareOne(fx, st, res, job) {
  const diffs = [];
  fx.lines.forEach((ln, k) => {
    const s = job.lines[k][0];
    const drop = (o) => fx.app.startsWith('xl') && fx.text.charCodeAt(o) === 9;
    const wantVis = ln.visual.filter(([o]) => !drop(o));
    const want = new Set(wantVis.map(([o]) => o));
    const got = [];
    for (const vi of res.lines[k].visual) {
      const o = st.units[vi].o;
      if (o >= 0 && want.has(o)) got.push([o, res.lines[k].levels[vi - s] % 2]);
    }
    const same = got.length === wantVis.length && got.every(([o, p], i) => o === wantVis[i][0] && (p === wantVis[i][1] || fx.text.charCodeAt(o) === 9));
    if (!same) diffs.push({ line: k, want: segs(wantVis), got: segs(got) });
  });
  return diffs;
}

// visual sequence as segments: L a..b (increasing offsets, parity 0) / R b..a (decreasing, parity 1)
function segs(vis) {
  const out = [];
  for (const [o, p] of vis) {
    const s = out[out.length - 1];
    if (s && s.p === p && ((p === 0 && o === s.e + 1) || (p === 1 && o === s.e - 1))) s.e = o;
    else out.push({ p, b: o, e: o });
  }
  return out.map((s) => `${s.p ? 'R' : 'L'}${s.b === s.e ? s.b : `${s.b}..${s.e}`}`).join(' ');
}

// ---------------------------------------------------------------- combinations
function combos(vs, max) {
  const out = [[]];
  const rec = (start, cur) => {
    for (let i = start; i < vs.length; i++) {
      if (cur.some((c) => c.group === vs[i].group)) continue;
      const next = [...cur, vs[i]];
      out.push(next);
      if (next.length < max) rec(i + 1, next);
    }
  };
  rec(0, []);
  return out;
}

const report = {};
const idOf = (combo) => combo.map((v) => v.id).join(' + ') || 'plain';
// evaluates combinations on fixtures: returns, per fixture, the set of combination ids that match and the diffs
function evaluate(fxs, combosPerFx) {
  const jobs = [], index = new Map();
  const plan = fxs.map((fx, i) => combosPerFx(i).map((combo) => {
    const st = applyCombo(fx, combo);
    const key = `${i}#${keyOf(st)}`;
    if (!index.has(key)) { index.set(key, jobs.length); jobs.push(jobOf(fx, st)); }
    return { combo, st, job: index.get(key) };
  }));
  const res = runJobs(jobs.map((j) => ({ ...j, noClasses: true })));
  return fxs.map((fx, i) => plan[i].map((p) => ({ combo: p.combo, diffs: compareOne(fx, p.st, res[p.job], jobs[p.job]) })));
}
const apps = [...new Set(fixtures.map((f) => f.app))].sort();
for (const app of apps) {
  const fxs = fixtures.filter((f) => f.app === app);
  const vs = VARIANTS.filter((v) => app === 'word' || !v.word);
  // 1. the preset: the combination (up to three variants) that matches the most cases of the app
  const all = combos(vs, 3);
  const tries = evaluate(fxs, () => all);
  const score = all.map((combo, k) => ({ combo, id: idOf(combo), n: tries.filter((t) => !t[k].diffs.length).length }))
    .sort((x, y) => y.n - x.n || x.combo.length - y.combo.length);
  let preset = score[0];
  for (;;) {
    const rest = vs.filter((v) => !preset.combo.some((p) => p.group === v.group));
    const ext = combos(rest, 2).filter((c) => c.length).map((c) => [...preset.combo, ...c]);
    if (!ext.length) break;
    const t = evaluate(fxs, () => ext);
    const best = ext.map((combo, k) => ({ combo, id: idOf(combo), n: t.filter((r) => !r[k].diffs.length).length }))
      .sort((x, y) => y.n - x.n)[0];
    if (best.n <= preset.n) break;
    preset = best;
  }
  // drop the variants the preset does not need (leave-one-out)
  for (const v of [...preset.combo]) {
    const without = preset.combo.filter((p) => p !== v);
    const n = evaluate(fxs, () => [without]).filter((r) => !r[0].diffs.length).length;
    if (n >= preset.n) preset = { combo: without, id: idOf(without), n };
  }
  if (preset !== score[0]) { all.push(preset.combo); for (const [i, t] of evaluate(fxs, () => [preset.combo]).entries()) tries[i].push(t[0]); }
  const plainN = tries.filter((t) => !t[0].diffs.length).length;
  // 2. the cases the preset misses: the preset plus up to two more variants (other groups)
  const pk = all.findIndex((c) => idOf(c) === preset.id);
  const missed = fxs.map((fx, i) => ({ fx, i })).filter(({ i }) => tries[i][pk].diffs.length);
  const extra = vs.filter((v) => !preset.combo.some((p) => p.group === v.group));
  const extraCombos = combos(extra, 2).filter((c) => c.length).map((c) => [...preset.combo, ...c]);
  const retry = evaluate(missed.map((m) => m.fx), () => extraCombos);
  const residual = missed.map(({ fx, i }, k) => {
    const ok = retry[k].filter((t) => !t.diffs.length);
    const added = ok.map((t) => t.combo.slice(preset.combo.length));
    const minLen = added.length ? Math.min(...added.map((c) => c.length)) : 0;
    const fixes = added.filter((c) => c.length === minLen);
    const cls = !fixes.length ? 'c' : fixes.some((c) => c.every((v) => v.cls === 'a')) ? 'a' : fixes.some((c) => c.every((v) => v.cls !== 'x')) ? 'b' : 'c (hypothesis confirmed by a class-x probe)';
    return { case: fx.case, hyp: fx.hyp, base: fx.base, text: fx.text, cls, fixes: fixes.map(idOf),
      plainDiffs: tries[i][0].diffs, presetDiffs: tries[i][pk].diffs };
  });
  const counts = { total: fxs.length, plain: plainN, preset: preset.n, a: 0, b: 0, c: 0 };
  for (const r of residual) counts[r.cls]++;
  report[app] = { counts, preset: preset.id, ranking: score.slice(0, 12).map(({ id, n }) => ({ id, n })),
    plainMisses: fxs.filter((_, i) => tries[i][0].diffs.length).map((fx) => fx.case), residual };

  console.log(`\n=== ${app}: ${counts.total} cases — plain unicode-bidi ${plainN}; best preset [${preset.id}] ${preset.n}`);
  console.log(`ranking: ${score.slice(0, 8).map((x) => `[${x.id}] ${x.n}`).join('; ')}`);
  console.log(`plain misses: ${report[app].plainMisses.join(', ')}`);
  console.log(`missed by the preset: ${residual.length} — class a ${counts.a}, b ${counts.b}, c ${counts.c}`);
  for (const r of residual) {
    console.log(`- ${r.case} (${r.hyp}, ${r.base}) ${r.cls}${r.fixes.length ? ` — preset + ${r.fixes.slice(0, 5).join(' | ')}${r.fixes.length > 5 ? ' …' : ''}` : ''}`);
    if (verbose || r.cls !== 'a') for (const d of r.presetDiffs) console.log(`    line ${d.line}: app    ${d.want}\n            preset ${d.got}`);
  }
}
writeFileSync(join(outDir, 'compare.json'), JSON.stringify(report, (k, v) => (v instanceof Set ? [...v] : v), 1));

// --try "<variant> + <variant>": the diffs of one combination on the selected fixtures
const tryArg = opt('--try');
if (tryArg) {
  const combo = tryArg.split('+').map((t) => t.trim()).filter((t) => t && t !== 'plain').map((t) => {
    const v = VARIANTS.find((x) => x.id === t);
    if (!v) throw new Error(`unknown variant ${t}`);
    return v;
  });
  const res = evaluate(fixtures, () => [combo]);
  fixtures.forEach((fx, i) => {
    const d = res[i][0].diffs;
    console.log(`${fx.case}.${fx.app}: ${d.length ? 'MISMATCH' : 'match'}`);
    for (const x of d) console.log(`    line ${x.line}: app   ${x.want}\n            uax9  ${x.got}`);
  });
}
