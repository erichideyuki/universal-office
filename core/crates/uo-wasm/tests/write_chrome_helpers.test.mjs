// The chrome helpers of the editor module (src/session/shell_chrome.rs, src/session/shell_table_style.rs; js/session-chrome.mjs)
// against the FROZEN TS helpers they replace on `<universal-write engine="rust">` (record core/docs/modules/uo-bindings.md
// "Write editor chrome without the TS engine (as built)"), over generated inputs: every answer byte-equal / deep-equal.
// The effect thumbnails (`paintPicturePreview`, canvas compositing) are compared in Chromium by
// `tests/browser/editor_switch_completion.mjs --mode gallery`.
//
//   UO_WASM_PATH=<session build> [UO_TS_ROOT=<frozen checkout>] node --test crates/uo-wasm/tests/write_chrome_helpers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadModule, repo } from './session_support.mjs';
import { bindChrome } from '../js/session-chrome.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = (process.env.UO_TS_ROOT ?? 'D:/Projects/OfficeNext/.claude/worktrees/clickcompliance-docx').replace(/\\/g, '/');
const { has, w, uo } = await loadModule();
const skip = has && typeof w.uo_shell_format_number === 'function' ? false : 'this build has no chrome exports (--features session)';
const k = skip ? null : bindChrome(w, uo);

// the frozen TS helpers, bundled once by the frozen esbuild
const esbuild = createRequire(join(root, 'write/package.json'))('esbuild');
const tmp = join(here, '../../../target/tmp/write-chrome-helpers');
mkdirSync(tmp, { recursive: true });
const S = (p) => join(root, p).replace(/\\/g, '/');
const entry = join(tmp, 'entry.mjs');
const { writeFileSync } = await import('node:fs');
writeFileSync(entry, [
  `export { formatNumber, gradientTileRgba, patternRgba, imagePixelInfo, applyBlipFx, resolveDrawingColor, emptyFormatting, SfntFont } from '${S('write/packages/docx-layout/src/index.ts')}';`,
  `export { resolveColor2, oneColorGradientColor2, isOdt, readStyleSheet, patchTableStyleXml, retitleTableStyleXml, dmlColorSpec } from '${S('write/packages/docx-core/src/index.ts')}';`,
  `export { adjustBrightnessContrast, adjustSaturation, adjustSharpen, adjustTemperature, patternRows, presetOutline, PRESET_PATTERNS, SHAPE_STYLE_PRESETS, PRESET_DEFS } from '${S('shared/drawingml/src/index.ts')}';`,
  `export { RECOLOR_PRESETS } from '${S('write/packages/editor/src/picture-ops.ts')}';`,
].join('\n'));
const alias = {
  '@universal-office/docx-core': S('write/packages/docx-core/src/index.ts'),
  '@universal-office/docx-layout': S('write/packages/docx-layout/src/index.ts'),
  '@universal-office/drawingml': S('shared/drawingml/src/index.ts'),
  '@universal-office/font-resolver': S('shared/fonts/src/index.ts'),
  '@universal-office/ui': S('shared/ui/src/index.ts'),
};
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'ts.mjs'), alias, nodePaths: [join(root, 'write/node_modules')], logLevel: 'error' });
const T = await import(pathToFileURL(join(tmp, 'ts.mjs')).href);
const { zipSync } = createRequire(join(root, 'write/package.json'))('fflate');

/** a seeded xorshift */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const r = rng(7);
const pick = (a) => a[Math.floor(r() * a.length)];
const hex = () => Math.floor(r() * 0x1000000).toString(16).padStart(6, '0').toUpperCase();
const counts = {};
const count = (k2, n = 1) => { counts[k2] = (counts[k2] ?? 0) + n; };
/** the TS answer, or undefined when the TS throws for the input (counted: an input no gallery produces, skipped) */
const ts = (what, f) => { try { return { v: f() }; } catch { count(`tsThrows:${what}`); return undefined; } };

test('formatNumber: every format of the TS table × numbers × languages', { skip }, () => {
  const fmts = ['decimal', 'decimalZero', 'upperRoman', 'lowerRoman', 'upperLetter', 'lowerLetter', 'ordinal', 'cardinalText', 'ordinalText', 'bullet', 'none',
    'hex', 'chicago', 'decimalEnclosedCircle', 'decimalFullWidth', 'ideographDigital', 'japaneseCounting', 'aiueo', 'iroha', 'decimalEnclosedParen',
    'decimalEnclosedFullstop', 'numberInDash', 'taiwaneseCounting', 'chineseCounting', 'koreanDigital', 'hebrew1', 'arabicAlpha', 'hindiNumbers', 'thaiLetters', 'russianLower', 'russianUpper', 'unknownFmt', undefined];
  const nums = [0, 1, 2, 3, 4, 9, 10, 11, 12, 19, 20, 21, 26, 27, 39, 40, 49, 50, 99, 100, 101, 399, 400, 999, 1000, 1999, 3999, 4000, 32767, -1, 1.5];
  for (const lang of ['pt-BR', 'en-US', 'es-ES', 'en', 'pt', 'es']) for (const f of fmts) for (const n of nums) {
    const want = ts('formatNumber', () => T.formatNumber(n, f, lang));
    if (!want) continue;
    assert.equal(k.formatNumber(n, f, lang), want.v, `${n} ${f} ${lang}`);
    count('formatNumber');
  }
});

test('gradientTileRgba: the dialog swatches over generated fills', { skip }, () => {
  const types = ['gradient', 'gradientRadial'];
  for (let i = 0; i < 300; i++) {
    const f = { type: pick(types), c1: hex(), c2: hex(), angle: pick([0, 45, 90, 135, 180, 225, 270, 315, 30, 10]), focus: pick([0, 50, 100, -50, 25]) };
    if (r() < 0.3) { const m = 2 + Math.floor(r() * 4); f.stops = Array.from({ length: m }, (_, j) => ({ pos: j / (m - 1), color: hex() })); }
    if (r() < 0.3) f.focusPosition = [pick([0, 0.5, 1]), pick([0, 0.5, 1])];
    if (r() < 0.3) f.gradientCenter = true;
    const [W, H] = pick([[64, 48], [96, 72], [1, 1], [7, 3]]);
    assert.deepEqual(k.gradientTile(f, W, H), T.gradientTileRgba(f, W, H), JSON.stringify(f));
    count('gradientTile');
  }
});

test('patternRgba(patternRows(prst)): every preset and unknown names × colours', { skip }, () => {
  for (const prst of [...Object.keys(T.PRESET_PATTERNS), 'nope', '', 'constructor']) for (let i = 0; i < 6; i++) {
    const fg = hex(), bg = hex();
    let rows; try { rows = T.patternRows(prst) ?? []; } catch { rows = []; }
    assert.deepEqual(k.patternTile(prst, fg, bg), T.patternRgba({ type: 'pattern', c1: fg, c2: bg, angle: 0, focus: 0, pattern: rows }), prst);
    count('patternTile');
  }
});

test('resolveColor2 and oneColorGradientColor2', { skip }, () => {
  for (let i = 0; i <= 200; i++) {
    const d = i / 200;
    assert.equal(k.oneColorGradientColor2(d), T.oneColorGradientColor2(d));
    count('oneColorGradientColor2');
  }
  const c2s = [undefined, '', 'fill', 'fill darken(118)', 'fill lighten(51)', 'FILL Darken(0)', 'fill lighten(255)', 'fill darken(300)', 'red', '#00ff00', '#abc', 'navy', '#123456 [4]', 'bogus', ' fill '];
  for (const c2 of c2s) for (let i = 0; i < 8; i++) {
    const c1 = hex();
    assert.equal(k.resolveColor2(c2, c1), T.resolveColor2(c2, c1), `${c2} ${c1}`);
    count('resolveColor2');
  }
});

test('presetOutline: every preset × sizes', { skip }, () => {
  const names = Object.keys(T.PRESET_DEFS);
  assert.ok(names.length > 150, 'the preset list');
  for (const prst of [...names, 'nope', undefined]) for (const [W, H] of [[23, 19], [27, 21], [100, 40], [1, 1]]) {
    const a = k.presetOutline(prst, W, H), b = T.presetOutline(prst, W, H);
    assert.deepEqual(a, JSON.parse(JSON.stringify(b)), `${prst} ${W}x${H}`);
    count('presetOutline');
  }
});

test('the picture adjustments over random pixels', { skip }, () => {
  for (let i = 0; i < 120; i++) {
    const W = 1 + Math.floor(r() * 30), H = 1 + Math.floor(r() * 24);
    const px = new Uint8ClampedArray(W * H * 4).map(() => Math.floor(r() * 256));
    const cases = [
      ['saturation', pick([0, 0.33, 0.66, 1, 1.33, 2, 3, 4]), 0, (d) => T.adjustSaturation(d, cases[0][1])],
      ['temperature', pick([4700, 5300, 5900, 6500, 7200, 7800, 8800, 11500, 1500]), 0, (d) => T.adjustTemperature(d, cases[1][1])],
      ['brightContrast', pick([-0.4, -0.2, 0, 0.2, 0.4]), pick([-0.4, -0.2, 0, 0.2, 0.4]), (d) => T.adjustBrightnessContrast(d, cases[2][1], cases[2][2])],
      ['sharpen', pick([-0.5, -0.25, 0, 0.25, 0.5]), 0, (d, ww, hh) => T.adjustSharpen(d, ww, hh, cases[3][1])],
    ];
    for (const [kind, a, b, f] of cases) {
      const x = px.slice(), y = px.slice();
      k.adjust(kind, x, W, H, a, b);
      f(y, W, H);
      assert.deepEqual(x, y, `${kind} ${a} ${b} ${W}x${H}`);
      count(`adjust:${kind}`);
    }
  }
});

test('applyBlipFx of the Recolor presets and the transparencies', { skip }, () => {
  const themes = [
    { dk1: '000000', lt1: 'FFFFFF', dk2: '0E2841', lt2: 'E8E8E8', accent1: '156082', accent2: 'E97132', accent3: '196B24', accent4: '0F9ED5', accent5: 'A02B93', accent6: '4EA72E', hlink: '467886', folHlink: '96607D' },
    { dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47' },
    {},
  ];
  for (const colors of themes) for (let i = 0; i < 4; i++) {
    const px = new Uint8ClampedArray(16 * 12 * 4).map(() => Math.floor(r() * 256));
    for (const p of [...T.RECOLOR_PRESETS, { id: 'nope' }]) {
      const x = px.slice(), y = px.slice();
      const ok = k.blipPreview({ recolor: p.id }, colors, x);
      if (p.fx) T.applyBlipFx(y, p.fx, { major: { scripts: {} }, minor: { scripts: {} }, colors });
      assert.equal(ok, !!p.fx, p.id);
      assert.deepEqual(x, y, `${p.id} ${JSON.stringify(colors).slice(0, 30)}`);
      count('blipPreview:recolor');
    }
    for (const t of [0, 15, 30, 50, 65, 80, 95, 100]) {
      const x = px.slice(), y = px.slice();
      k.blipPreview({ alphaModFix: (100 - t) * 1000 }, colors, x);
      T.applyBlipFx(y, { alphaModFix: (100 - t) * 1000 }, { major: { scripts: {} }, minor: { scripts: {} }, colors });
      assert.deepEqual(x, y, `t ${t}`);
      count('blipPreview:alpha');
    }
  }
});

test('resolveDmlColor: the element formula over generated colours', { skip }, () => {
  const colors = { dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72' };
  const kinds = ['srgbClr', 'schemeClr', 'prstClr', 'sysClr'];
  const vals = { srgbClr: () => pick([hex(), hex().toLowerCase(), 'zzzzzz', '']), schemeClr: () => pick(['accent1', 'accent6', 'tx1', 'bg1', 'tx2', 'bg2', 'dk1', 'lt2', 'hlink', 'phClr', 'nope']), prstClr: () => pick(['black', 'white', 'red', 'green', 'blue', 'yellow', 'gray', 'nope', 'toString']), sysClr: () => pick(['window', 'windowText', 'nope']) };
  const mods = ['lumMod', 'lumOff', 'tint', 'shade', 'alpha', 'satMod', 'hueOff', 'satOff'];
  const theme = { ...T.emptyFormatting().theme, colors };
  for (let i = 0; i < 2000; i++) {
    const kind = pick(kinds);
    const c = { kind, val: vals[kind]() };
    if (kind === 'sysClr' && r() < 0.5) c.lastClr = hex();
    if (r() < 0.6) c.mods = Array.from({ length: 1 + Math.floor(r() * 3) }, () => [pick(mods), Math.floor(r() * 100000)]);
    const want = ts('resolveDmlColor', () => T.resolveDrawingColor(T.dmlColorSpec(c).spec, theme));
    if (!want) continue;
    assert.equal(k.resolveDmlColor(c, colors), want.v, JSON.stringify(c));
    count('resolveDmlColor');
  }
});

test('imagePixelInfo and isOdt over real and synthetic files', { skip }, () => {
  const files = [];
  const jdir = join(repo, 'core/crates/uo-image/tests/data/jpeg');
  for (const f of readdirSync(jdir)) files.push(readFileSync(join(jdir, f)));
  const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  for (let i = 0; i < 40; i++) {
    const w0 = 1 + Math.floor(r() * 5000), h0 = 1 + Math.floor(r() * 5000), ppm = Math.floor(r() * 12000);
    // PNG: IHDR, pHYs (unit 1 = metre) sometimes, IEND
    const phys = r() < 0.5 ? [0, 0, 0, 9, 0x70, 0x48, 0x59, 0x73, ...be32(ppm), ...be32(ppm), r() < 0.8 ? 1 : 0, 0, 0, 0, 0] : [];
    files.push(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, ...be32(w0), ...be32(h0), 8, 6, 0, 0, 0, 0, 0, 0, 0, ...phys, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0]));
    files.push(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, w0 & 255, w0 >> 8, h0 & 255, h0 >> 8, 0, 0, 0]));
    const bmp = new Uint8Array(54);
    bmp[0] = 0x42; bmp[1] = 0x4d;
    bmp.set([w0 & 255, (w0 >> 8) & 255, (w0 >> 16) & 255], 18);
    const hh = r() < 0.5 ? -h0 : h0;
    bmp.set([hh & 255, (hh >> 8) & 255, (hh >> 16) & 255, (hh >> 24) & 255], 22);
    bmp.set([ppm & 255, (ppm >> 8) & 255, (ppm >> 16) & 255, (ppm >> 24) & 255], 38);
    files.push(bmp);
    files.push(new Uint8Array(Array.from({ length: Math.floor(r() * 40) }, () => Math.floor(r() * 256))));
  }
  for (const b of files) {
    assert.deepEqual(k.imagePixelInfo(b), T.imagePixelInfo(b));
    count('imagePixelInfo');
  }
  const enc = new TextEncoder();
  const zips = [
    zipSync({ mimetype: enc.encode('application/vnd.oasis.opendocument.text'), 'content.xml': enc.encode('<x/>') }, { level: 0 }),
    zipSync({ mimetype: enc.encode('application/vnd.oasis.opendocument.spreadsheet'), 'content.xml': enc.encode('<x/>') }, { level: 0 }),
    zipSync({ 'content.xml': enc.encode('<x/>') }, { level: 6 }),
    readFileSync(join(repo, 'core/crates/uo-docx-layout/tests/captures/f8/docs/f8__7__0.docx')),
    new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]),
    new Uint8Array(0),
  ];
  for (const b of [...zips, ...files.slice(0, 10)]) {
    assert.equal(k.isOdt(b), T.isOdt(b));
    count('isOdt');
  }
});

test('the data tables: SHAPE_STYLE_PRESETS and the pattern names', { skip }, () => {
  assert.deepEqual(k.shapeStylePresets().map((p) => [...p]), T.SHAPE_STYLE_PRESETS.map((p) => [...p]));
  assert.deepEqual([...k.presetPatternNames()], Object.keys(T.PRESET_PATTERNS));
  count('chromeData', 2);
});

test('the table style dialog: readStyleSheet, patchTableStyleXml, retitleTableStyleXml over generated edits', { skip }, () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const conds = ['wholeTable', 'firstRow', 'lastRow', 'firstCol', 'lastCol', 'band1Horz', 'band2Horz', 'band1Vert', 'band2Vert', 'nwCell', 'neCell', 'swCell', 'seCell'];
  const sides = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
  const fmt = () => {
    const f = {};
    if (r() < 0.3) f.bold = r() < 0.5;
    if (r() < 0.3) f.italic = r() < 0.5;
    if (r() < 0.2) f.underline = r() < 0.5;
    if (r() < 0.2) f.color = r() < 0.2 ? null : hex();
    if (r() < 0.2) f.szHalfPt = r() < 0.2 ? null : pick([16, 20, 22, 24, 28]);
    if (r() < 0.2) f.fontAscii = r() < 0.2 ? null : pick(['Calibri', 'Times & "New" <Roman>', 'Arial']);
    if (r() < 0.25) f.fill = r() < 0.3 ? null : hex();
    if (r() < 0.2) f.alignment = r() < 0.3 ? null : pick(['center', 'right', 'both']);
    if (r() < 0.2) f.vAlign = r() < 0.3 ? null : pick(['top', 'center', 'bottom']);
    if (r() < 0.3) {
      const pen = { val: pick(['single', 'double', 'dashed', 'thick']), sz: pick([4, 8, 12, 24]), color: hex() };
      const ss = r() < 0.4 ? sides : [pick(sides)];
      f.borders = Object.fromEntries(ss.map((s) => [s, r() < 0.3 ? null : pen]));
    }
    return f;
  };
  for (let n = 0; n < 60; n++) {
    let xmlK = `<w:style ${W} w:type="table" w:customStyle="1" w:styleId="S${n}"><w:name w:val="Style ${n}"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="99"/></w:style>`;
    let xmlT = xmlK;
    for (let step = 0; step < 15; step++) {
      if (r() < 0.15) {
        const h = r() < 0.5 ? { name: pick(['A', 'Novo & "estilo"', 'x<y']) } : { basedOn: pick([null, '', 'TableGrid', 'Light & Co']) };
        xmlK = k.retitleTableStyleXml(xmlK, h);
        xmlT = T.retitleTableStyleXml(xmlT, h);
        count('retitleTableStyleXml');
      } else {
        const cond = pick(conds), f = fmt();
        xmlK = k.patchTableStyleXml(xmlK, cond, f);
        xmlT = T.patchTableStyleXml(xmlT, cond, f);
        count('patchTableStyleXml');
      }
      assert.equal(xmlK, xmlT, `style ${n} step ${step}`);
      const wrap = `<w:styles ${W}>${xmlT.replace(` ${W}`, '')}</w:styles>`;
      assert.deepEqual(k.readStyleSheet(wrap), JSON.parse(JSON.stringify(T.readStyleSheet(wrap))), `sheet ${n} step ${step}`);
      count('readStyleSheet');
    }
  }
});

test('glyph ids of the open fonts (the shell font registry under engine="rust")', { skip }, () => {
  const dirs = [join(repo, 'shared/fonts/files'), join(repo, 'site/assets/fonts')];
  const cps = [0x20, 0x41, 0x61, 0xe9, 0x2022, 0x25cf, 0x25aa, 0xb7, 0xf0b7, 0xf0a7, 0xf076, 0xf0d8, 0x3042, 0x1f600, 0xffff, 0];
  for (let i = 0; i < 200; i++) cps.push(Math.floor(r() * 0x10000));
  let fonts = 0;
  for (const d of dirs) for (const f of readdirSync(d).filter((x) => /\.ttf$/i.test(x))) {
    const b = new Uint8Array(readFileSync(join(d, f)));
    const sf = new T.SfntFont(b);
    assert.deepEqual(k.glyphIds(b, cps), cps.map((c) => sf.glyphId(c)), f);
    fonts++;
    count('glyphIds', cps.length);
  }
  assert.ok(fonts >= 8, 'the open fonts');
  assert.equal(k.glyphIds(new Uint8Array([1, 2, 3]), [65]), null);
});

test('counts', { skip }, () => { console.log(`# equal: ${JSON.stringify(counts)}`); });
