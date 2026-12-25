// The Node side of uo-testkit (core/crates/uo-testkit): the canonical stream encoding (the same
// bytes as src/stream.rs, hashed with SHA-256), the capture file writer (format in
// src/capture.rs) and helpers to load the frozen TS engine from a built checkout of main.
//
// The checkout comes from UO_TS_ROOT or --ts-root <dir>, never from a path written in the repo.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHUNK = 1 << 16;

/** Lone surrogates → U+FFFD, the UTF-8 encoding of a JS string (TextEncoder, Buffer). */
export const fffd = (s) => s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '�');

const hex = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('hex');

/** A hashed canonical stream (see src/stream.rs for the encoding). */
export class Stream {
  constructor({ trace = false } = {}) {
    this.hash = createHash('sha256');
    this.buf = Buffer.allocUnsafe(CHUNK);
    this.at = 0;
    this.items = 0;
    this.lines = trace ? [] : null;
  }
  #room(n) {
    if (this.at + n > CHUNK) { this.hash.update(this.buf.subarray(0, this.at)); this.at = 0; }
  }
  #raw(u8) {
    if (u8.length > CHUNK) { this.hash.update(this.buf.subarray(0, this.at)); this.at = 0; this.hash.update(u8); return; }
    this.#room(u8.length);
    this.buf.set(u8, this.at);
    this.at += u8.length;
  }
  #note(line) { this.items++; if (this.lines) this.lines.push(line); }
  tag(c) { this.#room(1); this.buf[this.at++] = c.charCodeAt(0); this.#note(`tag ${c}`); return this; }
  u32(v) { this.#room(4); this.buf.writeUInt32LE(v >>> 0, this.at); this.at += 4; this.#note(`u32 ${v >>> 0}`); return this; }
  u64(v) { const b = BigInt(v); this.#room(8); this.buf.writeBigUInt64LE(b, this.at); this.at += 8; this.#note(`u64 ${b}`); return this; }
  i64(v) { const b = BigInt(v); this.#room(8); this.buf.writeBigInt64LE(b, this.at); this.at += 8; this.#note(`i64 ${b}`); return this; }
  f64(v) {
    this.#room(8); this.buf.writeDoubleLE(v, this.at);
    const bits = this.lines ? this.buf.readBigUInt64LE(this.at).toString(16).padStart(16, '0') : '';
    this.at += 8; this.#note(`f64 ${bits}`); return this;
  }
  bool(v) { this.#room(1); this.buf[this.at++] = v ? 1 : 0; this.#note(`bool ${v ? 1 : 0}`); return this; }
  str(s) {
    const u8 = Buffer.from(s, 'utf8');
    this.#room(4); this.buf.writeUInt32LE(u8.length, this.at); this.at += 4;
    this.#raw(u8);
    this.#note(this.lines ? `str ${JSON.stringify(fffd(s))}` : '');
    return this;
  }
  bytes(u8) {
    this.#room(8); this.buf.writeBigUInt64LE(BigInt(u8.length), this.at); this.at += 8;
    this.#raw(u8);
    this.#note(this.lines ? `bytes ${u8.length} ${hex(u8.subarray(0, 32))}` : '');
    return this;
  }
  /** Length and SHA-256 of a payload (part bytes and the like). */
  digestOf(u8) {
    const d = createHash('sha256').update(u8).digest();
    this.#room(8); this.buf.writeBigUInt64LE(BigInt(u8.length), this.at); this.at += 8;
    this.#raw(d);
    this.#note(this.lines ? `digest ${u8.length} ${d.subarray(0, 16).toString('hex')}` : '');
    return this;
  }
  /** { hex, short } of everything written so far; the stream stays usable (the `digest()` of src/stream.rs). */
  digest() {
    const h = this.hash.copy();
    h.update(this.buf.subarray(0, this.at));
    const hex = h.digest('hex');
    return { hex, short: hex.slice(0, 32) };
  }
  /** { hex, short } of everything written; the stream must not be used afterwards. */
  finish() {
    this.hash.update(this.buf.subarray(0, this.at));
    const h = this.hash.digest('hex');
    return { hex: h, short: h.slice(0, 32) };
  }
  trace() { return this.lines ? this.lines.join('\n') + '\n' : ''; }
}

/**
 * The platform line of a capture (`@platform`, parsed by `Platform::parse` in src/capture.rs):
 * `key=value` pairs without spaces. Math functions are not the same bits on every platform, so a
 * capture records where it was taken and the replay checks it (`Capture::require_platform`).
 */
export function platform() {
  const clean = (v) => String(v).trim().replace(/\s+/g, '_') || 'none';
  let glibc = 'none';
  let features = 'n/a';
  if (process.platform === 'linux') {
    glibc = process.report?.getReport?.().header?.glibcVersionRuntime ?? 'none';
    try {
      const flags = new Set((readFileSync('/proc/cpuinfo', 'utf8').match(/^flags\s*:\s*(.*)$/m)?.[1] ?? '').split(/\s+/));
      features = ['fma', 'avx2', 'avx512f'].filter((f) => flags.has(f)).join('+') || 'none';
    } catch { features = 'unknown'; }
  }
  return Object.entries({
    node: process.version,
    v8: process.versions.v8,
    os: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model ?? 'unknown',
    features,
    glibc,
    tunables: process.env.GLIBC_TUNABLES ?? 'none',
    flags: process.execArgv.join(',') || 'none',
  }).map(([k, v]) => `${k}=${clean(v)}`).join(' ');
}

/** Writer of a capture file (format in src/capture.rs): records in insertion order; the first line is `@platform` unless `platform: false`. */
export class CaptureWriter {
  constructor(header = [], { platform: withPlatform = true } = {}) {
    this.header = header; this.metas = []; this.records = new Map();
    if (withPlatform) this.meta('platform', platform());
  }
  meta(name, value) { this.metas.push([name, String(value)]); }
  set(key, facet, value) {
    if (/[\t\n\r]/.test(key) || /[\t\n\r=]/.test(facet) || /[\t\n\r]/.test(String(value))) throw new Error(`bad capture field ${key} ${facet}`);
    let r = this.records.get(key);
    if (!r) { r = []; this.records.set(key, r); }
    r.push([facet, String(value)]);
  }
  text() {
    const lines = this.header.map((h) => `# ${h}`);
    for (const [k, v] of this.metas) lines.push(`@${k} ${v}`);
    for (const [key, facets] of this.records) lines.push([key, ...facets.map(([f, v]) => `${f}=${v}`)].join('\t'));
    return lines.join('\n') + '\n';
  }
  write(path) { writeFileSync(path, this.text()); }
}

/** Reader of a capture file (the inverse of `CaptureWriter`): `{ header: string[], metas: Map<name, value>, records: Map<key, Map<facet, value>> }`. */
export function readCapture(path) {
  const header = [], metas = new Map(), records = new Map();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue;
    if (line.startsWith('# ')) { header.push(line.slice(2)); continue; }
    if (line.startsWith('@')) { const i = line.indexOf(' '); metas.set(line.slice(1, i), line.slice(i + 1)); continue; }
    const [key, ...facets] = line.split('\t');
    const m = new Map();
    for (const f of facets) { const i = f.indexOf('='); m.set(f.slice(0, i), f.slice(i + 1)); }
    records.set(key, m);
  }
  return { header, metas, records };
}

/** The built checkout of main: --ts-root <dir> or UO_TS_ROOT. */
export function tsRoot(argv = process.argv.slice(2)) {
  const i = argv.indexOf('--ts-root');
  const root = i >= 0 ? argv[i + 1] : process.env.UO_TS_ROOT;
  if (!root) throw new Error('set UO_TS_ROOT (or pass --ts-root) to a built checkout of main (dist/ and node_modules)');
  return resolve(root);
}

/** import() of a module of the checkout, by path relative to its root. */
export const importFrom = (root, rel) => import(pathToFileURL(join(root, rel)).href);

/** Files under `dir` (recursive, sorted by path) for which `pred(path)` holds. */
export function walk(dir, pred = () => true) {
  const out = [];
  const go = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) go(p);
      else if (pred(p)) out.push(p);
    }
  };
  go(dir);
  return out.sort();
}

/** A path relative to `base` with `/` separators (keys of captures). */
export const relPath = (base, p) => relative(base, p).split(sep).join('/');

/**
 * The fixture trees moved out of the TS packages into core/tests/fixtures (rust-only plan step 0; the same table as
 * src/fixtures.rs): [key prefix = the old repository path, the directory under the repository root]. The captures keep
 * the old paths as keys (the frozen checkouts still have the files there).
 */
export const MOVED_FIXTURES = [
  ['write/packages/docx-layout/test/oracle', 'core/tests/fixtures/word-layout-oracle'],
  ['write/packages/docx-core/test/fixtures', 'core/tests/fixtures/docx'],
  ['sheet/packages/calc/test/oracle', 'core/tests/fixtures/calc-oracle'],
  ['slides/packages/slides-core/test/fixtures', 'core/tests/fixtures/slides'],
  ['dotnet/tests/fixtures', 'core/tests/fixtures/dotnet'],
  // rust-only plan Step 4: the converter's TS readers left the repository; their fixtures stayed for the Rust captures
  ['converter/packages/docs-processing/test/fixtures', 'core/tests/fixtures/converter-docs'],
  ['converter/packages/sheets-processing/test/fixtures', 'core/tests/fixtures/converter-sheets'],
  ['converter/packages/slides-processing/test/fixtures', 'core/tests/fixtures/converter-slides'],
  ['sheet/tools/excel-lab/results', 'core/tests/fixtures/excel-lab-images'],
  ['slides/tools/ppt-lab/results', 'core/tests/fixtures/ppt-lab-embeddings'],
];
const under = (p, prefix) => (p === prefix || p.startsWith(`${prefix}/`) ? p.slice(prefix.length) : null);

/** The directory of this checkout that holds a moved tree, by its old repository path (`repo` = the repository root). */
export function fixtureDir(repo, oldPath) {
  const hit = MOVED_FIXTURES.find(([old]) => old === oldPath);
  if (!hit) throw new Error(`not a moved fixture tree: ${oldPath}`);
  return join(repo, hit[1]);
}

/** The capture key of a file of this checkout under `repo` (a repository path, moved trees under their old path). */
export function corpusKey(repo, file) {
  const rel = relPath(repo, file);
  for (const [old, now] of MOVED_FIXTURES) {
    const rest = under(rel, now);
    if (rest !== null) return old + rest;
  }
  return rel;
}

/** The file of this checkout that a capture key names (the inverse of corpusKey). */
export function corpusPath(repo, key) {
  for (const [old, now] of MOVED_FIXTURES) {
    const rest = under(key, old);
    if (rest !== null) return join(repo, now + rest);
  }
  return join(repo, key);
}

/**
 * Maps UTF-16 indices of `s` to UTF-8 byte offsets (positions captured from the TS are UTF-16
 * indices; Rust offsets are bytes of the same text). Lone surrogates count 3 bytes (U+FFFD).
 */
export function utf8Offsets(s) {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(s)) return (i) => i;
  const table = new Float64Array(s.length + 1);
  let b = 0;
  for (let i = 0; i < s.length; i++) {
    table[i] = b;
    const c = s.charCodeAt(i);
    if (c < 0x80) b += 1;
    else if (c < 0x800) b += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) { table[i + 1] = b; b += 4; i++; }
    else b += 3;
  }
  table[s.length] = b;
  return (i) => table[i];
}

/** xorshift32, the PRNG of src/gen.rs (`Rng`). */
export class Rng {
  constructor(seed) { this.s = (seed >>> 0) || 0x9e3779b9; }
  next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s; }
  below(n) { const v = this.next(); return n === 0 ? 0 : v % n; }
}
