// node --test tools/fonts/uoc-fonts.test.mjs — a font cannot enter the repository as the text of a .uoc group.
// The fonts are made here (a header and a `name` table): no real font is read or written.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { uocFonts } from './uoc-fonts.mjs';

const check = join(dirname(fileURLToPath(import.meta.url)), 'check-fonts.mjs');

/** An sfnt of four tables whose license (name ID 13) is `license`. */
function font(license) {
  const text = Buffer.from(license, 'utf16le').swap16();
  const name = Buffer.alloc(18);
  [0, 1, 18, 3, 1, 0x409, 13, text.length, 0].forEach((v, i) => name.writeUInt16BE(v, i * 2));
  const table = Buffer.concat([name, text]);
  const head = Buffer.alloc(12 + 5 * 16);
  head.writeUInt32BE(0x00010000, 0);
  head.writeUInt16BE(5, 4);
  ['cmap', 'glyf', 'head', 'hhea', 'name'].forEach((t, i) => {
    head.write(t, 12 + i * 16, 'latin1');
    head.writeUInt32BE(head.length, 12 + i * 16 + 8);
    head.writeUInt32BE(table.length, 12 + i * 16 + 12);
  });
  return Buffer.concat([head, table]);
}
const lines = (b) => b.toString('base64').replace(/.{116}/g, '$&\n');
const doc = (part) => `uo-corpus 1\n\n=== a\n@ ext pptx\n--- ppt/presentation.xml\n<p:presentation>\n</p:presentation>\n${part}\n`;
const names = (text) => uocFonts(Buffer.from(text)).map((f) => f.name);

test('a font is found whatever its part is called, and in every form', () => {
  const f = font('x');
  const eot = Buffer.alloc(120);
  eot.writeUInt32LE(0x00020001, 8);
  eot.writeUInt16LE(0x504c, 34);
  const scrambled = Buffer.from(f.map((v, i) => (i < 32 ? v ^ 0x5a : v)));
  for (const b of [f, eot, scrambled, Buffer.from('wOFF'.padEnd(60, '\0')), Buffer.from('wOF2'.padEnd(60, '\0'))]) {
    assert.deepEqual(names(doc(`--- ppt/media/image1.png : base64\n${lines(b)}`)), ['a/ppt/media/image1.png']);
  }
  assert.deepEqual(names(doc(`--- ppt/fonts/font1.fntdata : base64\n${lines(Buffer.from('anything'))}`)), ['a/ppt/fonts/font1.fntdata']);
  assert.deepEqual(names(doc(`--- a.bin.deflate : base64\n${lines(deflateRawSync(f))}`)), ['a/a.bin']);
  const css = `<style>@font-face{src:url(data:font/ttf;base64,${f.toString('base64')})}</style>`;
  assert.deepEqual(names(doc(`--- a.svg\n${css}`)), ['a/a.svg (inline)']);
});

test('images, text and references are not fonts', () => {
  const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(300, 7)]);
  assert.deepEqual(names(doc(`--- i.png : base64\n${lines(png)}\n--- b.xml = a\n--- word/fonts/f.odttf : file f.odttf`)), []);
});

test('check-fonts refuses the group of a proprietary font and takes an open one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'uoc-fonts-'));
  try {
    const run = (license) => {
      writeFileSync(join(dir, 'g.uoc'), doc(`--- ppt/media/x.bin : base64\n${lines(font(license))}`));
      return spawnSync(process.execPath, [check, dir], { encoding: 'utf8', windowsHide: true });
    };
    const bad = run('Microsoft supplied font. You may use this font…');
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /g\.uoc: a\/ppt\/media\/x\.bin/);
    assert.equal(run('nothing said').status, 1);
    assert.equal(run('This Font is licensed under the SIL Open Font License, Version 1.1.').status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
