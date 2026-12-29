// node --test tools/uui/update.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VENDOR, adapterAbi, readBuild, update } from './update.mjs';

const here = path.join(fileURLToPath(new URL('../../', import.meta.url)), VENDOR);
let temp, build, to;

before(() => { temp = mkdtempSync(path.join(process.env.UO_TEMP ?? tmpdir(), 'uui-')); });
after(() => rmSync(temp, { recursive: true, force: true }));

/** A copy of the build that is here, to be spoiled, and an empty place for it. */
function fresh(name) {
  build = path.join(temp, name);
  to = path.join(temp, `${name}-to`);
  cpSync(here, build, { recursive: true });
}
const vendor = (change) => {
  const file = path.join(build, 'vendor.json'), v = JSON.parse(readFileSync(file, 'utf8'));
  change(v);
  writeFileSync(file, JSON.stringify(v));
};
const refused = (why) => {
  assert.throws(() => update(build, to), why);
  assert.equal(existsSync(to), false, 'nothing was written');
};

test('the build that is here agrees with its vendor.json and with the adapter', () => {
  const { vendor: v, exports } = readBuild(here);
  assert.equal(v.abi, adapterAbi());
  assert.ok(exports.includes('uui_new'));
});

test('takes a build, and what is not of it goes', () => {
  fresh('good');
  update(build, to);
  writeFileSync(path.join(to, 'old.js'), 'export {};');
  update(build, to);
  assert.deepEqual(readdirSync(to).sort(), readdirSync(build).sort());
  assert.equal(readBuild(to).vendor.abi, adapterAbi());
});

test('a changed byte is refused', () => {
  fresh('byte');
  const file = path.join(build, 'ribbon.js'), bytes = readFileSync(file);
  bytes[bytes.length - 2] ^= 1;
  writeFileSync(file, bytes);
  refused(/ribbon\.js.*sha256/);
});

test('another version of the contract is refused, said by vendor.json or by the module', () => {
  fresh('abi');
  vendor((v) => { v.abi = 2; });
  refused(/version 2 of the contract/);
  assert.throws(() => readBuild(here, 2), /version 1 of the contract/);
});

test('a missing licence, module or type is refused', () => {
  for (const name of ['LICENSE', 'licences.txt', 'uui-web.wasm', 'index.d.ts']) {
    fresh(`no-${name}`);
    rmSync(path.join(build, name));
    refused(/has no/);
    fresh(`untold-${name}`);
    vendor((v) => { delete v.files[name]; });
    refused(/has no/);
  }
});

test('a name outside the folder and a module that is another one are refused', () => {
  fresh('path');
  vendor((v) => { v.files['../x.js'] = v.files['index.js']; });
  refused(/not a file of the folder/);
  fresh('other');
  const empty = Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
  writeFileSync(path.join(build, 'uui-web.wasm'), empty);
  vendor((v) => { v.files['uui-web.wasm'] = createHash('sha256').update(empty).digest('hex'); });
  refused(/no uui_abi/);
});
