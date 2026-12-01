// ../../../core/crates/uo-codec/js/runtime.ts
var DEFAULT_LIMITS = { maxDepth: 64, maxListLen: 1 << 24, maxTotal: 1 << 26 };
var MAX_TABLES = 16;
var DecodeError = class extends Error {
  code;
  constructor(code, detail) {
    super(detail === void 0 ? code : `${code}: ${detail}`);
    this.name = "DecodeError";
    this.code = code;
  }
};
var EncodeError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "EncodeError";
  }
};
var SymTable = class {
  list = [];
  map = /* @__PURE__ */ new Map();
  get length() {
    return this.list.length;
  }
  /** Appends an entry; for a repeated string the first id stays the one `intern` answers. */
  push(s) {
    this.list.push(s);
    if (!this.map.has(s)) this.map.set(s, this.list.length - 1);
  }
  /** The id of `s`, appended when it is new. */
  intern(s) {
    let id = this.map.get(s);
    if (id === void 0) {
      id = this.list.length;
      this.push(s);
    }
    return id;
  }
  /** Drops the entries from `n` on. */
  truncate(n) {
    for (let i = this.list.length - 1; i >= n; i--) {
      const s = this.list[i];
      if (this.map.get(s) === i) this.map.delete(s);
    }
    this.list.length = n;
  }
};
function bitAt(bits, i) {
  const b = bits[i >> 3];
  return b !== void 0 && (b >> (i & 7) & 1) === 1;
}
function tagIndex(ty, tags, v) {
  const i = tags.get(v);
  if (i === void 0) throw new EncodeError(`"${String(v)}" is not a variant of ${ty}`);
  return i;
}
var Reader = class {
  buf;
  view;
  pos = 0;
  limits;
  depth = 0;
  total = 0;
  bounds = new Array(MAX_TABLES).fill(0);
  constructor(buf, limits = DEFAULT_LIMITS) {
    this.buf = buf;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.limits = limits;
  }
  remaining() {
    return this.buf.length - this.pos;
  }
  /** The message must end here. */
  end() {
    if (this.pos !== this.buf.length) throw new DecodeError("TrailingBytes");
  }
  take(n) {
    if (n > this.buf.length - this.pos) throw new DecodeError("Truncated");
    const at = this.pos;
    this.pos += n;
    return at;
  }
  u8() {
    if (this.pos >= this.buf.length) throw new DecodeError("Truncated");
    return this.buf[this.pos++];
  }
  bool() {
    const b = this.u8();
    if (b > 1) throw new DecodeError("BadBool");
    return b === 1;
  }
  /** LEB128 `u32`: at most 5 bytes, nothing over 2^32 - 1, shortest form only. */
  u32() {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.u8();
      if (i === 4 && (b & 240) !== 0) throw new DecodeError("BadVarint");
      value += (b & 127) * 2 ** (7 * i);
      if ((b & 128) === 0) {
        if (i > 0 && b === 0) throw new DecodeError("BadVarint");
        return value;
      }
    }
    throw new DecodeError("BadVarint");
  }
  u16() {
    const v = this.u32();
    if (v > 65535) throw new DecodeError("BadVarint");
    return v;
  }
  i32() {
    const z = this.u32();
    return z >>> 1 ^ -(z & 1);
  }
  /** 8 raw bytes; a NaN other than the canonical one is refused. */
  f64() {
    const at = this.take(8);
    const v = this.view.getFloat64(at, true);
    if (v !== v && (this.view.getUint32(at, true) !== 0 || this.view.getUint32(at + 4, true) !== 2146959360)) {
      throw new DecodeError("NonCanonicalNaN");
    }
    return v;
  }
  charge(n) {
    this.total += n;
    if (this.total > this.limits.maxTotal) throw new DecodeError("Limit", "total elements");
  }
  /** The count of a list or table whose elements take at least `minBits` bits each. */
  listLen(minBits) {
    const n = this.u32();
    if (n > this.limits.maxListLen) throw new DecodeError("Limit", "list length");
    if (n * minBits > this.remaining() * 8) throw new DecodeError("Truncated");
    this.charge(n);
    return n;
  }
  /** A list: the count (checked against `minBits` per element), then `read` for each element. */
  list(minBits, read) {
    const n = this.listLen(minBits);
    const out = [];
    for (let i = 0; i < n; i++) out.push(read());
    return out;
  }
  /** A string of UTF-16 code units (lone surrogates kept). */
  utf16() {
    const n = this.listLen(16);
    const at = this.take(n * 2);
    let out = "";
    const chunk = [];
    for (let i = 0; i < n; i++) {
      chunk.push(this.view.getUint16(at + i * 2, true));
      if (chunk.length === 4096) {
        out += String.fromCharCode.apply(null, chunk);
        chunk.length = 0;
      }
    }
    if (chunk.length > 0) out += String.fromCharCode.apply(null, chunk);
    return out;
  }
  /** An inline byte string (a copy). */
  bytes() {
    const n = this.listLen(8);
    const at = this.take(n);
    return this.buf.slice(at, at + n);
  }
  /** `n` bit-packed booleans: ceil(n/8) bytes whose padding bits are zero (read with `bitAt`). */
  bits(n) {
    const bytes = Math.ceil(n / 8);
    const at = this.take(bytes);
    const s = this.buf.subarray(at, at + bytes);
    if (n % 8 !== 0 && s[bytes - 1] >> n % 8 !== 0) throw new DecodeError("NonZeroPadding");
    return s;
  }
  /** The bitmap of a struct with `n` bit fields (read with `bitAt`). */
  bitmap(n) {
    return this.bits(n);
  }
  bitList() {
    const n = this.listLen(1);
    const bits = this.bits(n);
    const out = [];
    for (let i = 0; i < n; i++) out.push(bitAt(bits, i));
    return out;
  }
  enter() {
    if (++this.depth > this.limits.maxDepth) throw new DecodeError("Limit", "depth");
  }
  leave() {
    this.depth--;
  }
  /** An enum tag below `count`. */
  tag(ty, count) {
    const t = this.u32();
    if (t >= count) throw new DecodeError("BadTag", `${t} is not a variant of ${ty}`);
    return t;
  }
  /** Checks magic and schema hash; answers the message id and the generation. */
  header(magic, hash) {
    const m = this.take(4);
    for (let i = 0; i < 4; i++) if (this.buf[m + i] !== magic[i]) throw new DecodeError("BadMagic");
    const h = this.take(8);
    for (let i = 0; i < 8; i++) if (this.buf[h + i] !== hash[i]) throw new DecodeError("VersionMismatch");
    return { message: this.u32(), generation: this.u32() };
  }
  /** `from` and `count` of one table's entries; `from` must be the table's length. Sets the bound of ids into it. */
  tableHeader(table, name, len, minBits) {
    const from = this.u32();
    if (from !== len) throw new DecodeError("TableGap", `${name}: entries start at ${from}, expected ${len}`);
    const count = this.listLen(minBits);
    if (len + count > 4294967295) throw new DecodeError("Limit", "table length");
    this.bounds[table] = len + count;
    return count;
  }
  /** An id into table `table`, below the bound set by `tableHeader`. */
  ref(table, name) {
    const i = this.u32();
    const bound = this.bounds[table] ?? 0;
    if (i >= bound) throw new DecodeError("BadRef", `${name} id ${i} out of range (bound ${bound})`);
    return i;
  }
};
var Writer = class {
  buf;
  view;
  pos = 0;
  constructor(capacity = 256) {
    this.buf = new Uint8Array(capacity);
    this.view = new DataView(this.buf.buffer);
  }
  reserve(n) {
    const need = this.pos + n;
    if (need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < need) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v) {
    if (!Number.isInteger(v) || v < 0 || v > 255) throw new EncodeError(`${String(v)} is not a u8`);
    this.reserve(1);
    this.buf[this.pos++] = v;
  }
  bool(v) {
    this.reserve(1);
    this.buf[this.pos++] = v ? 1 : 0;
  }
  /** LEB128, shortest form. */
  u32(v) {
    if (!Number.isInteger(v) || v < 0 || v > 4294967295) throw new EncodeError(`${String(v)} is not a u32`);
    this.reserve(5);
    while (v > 127) {
      this.buf[this.pos++] = v & 127 | 128;
      v >>>= 7;
    }
    this.buf[this.pos++] = v;
  }
  u16(v) {
    if (!Number.isInteger(v) || v < 0 || v > 65535) throw new EncodeError(`${String(v)} is not a u16`);
    this.u32(v);
  }
  /** Zigzag, then LEB128. */
  i32(v) {
    if (!Number.isInteger(v) || v < -2147483648 || v > 2147483647) throw new EncodeError(`${String(v)} is not an i32`);
    this.u32((v << 1 ^ v >> 31) >>> 0);
  }
  /** 8 raw bytes; every NaN is written as the canonical quiet NaN. */
  f64(v) {
    if (typeof v !== "number") throw new EncodeError(`${String(v)} is not a number`);
    this.reserve(8);
    if (v !== v) {
      this.view.setUint32(this.pos, 0, true);
      this.view.setUint32(this.pos + 4, 2146959360, true);
    } else {
      this.view.setFloat64(this.pos, v, true);
    }
    this.pos += 8;
  }
  len(n) {
    this.u32(n);
  }
  /** UTF-16 code units: the count, then 2 bytes each. */
  utf16(s) {
    this.len(s.length);
    this.reserve(s.length * 2);
    for (let i = 0; i < s.length; i++) {
      this.view.setUint16(this.pos, s.charCodeAt(i), true);
      this.pos += 2;
    }
  }
  /** An inline byte string: the length, then the bytes. */
  bytes(b) {
    this.len(b.length);
    this.reserve(b.length);
    this.buf.set(b, this.pos);
    this.pos += b.length;
  }
  /** `n` bit-packed booleans, ceil(n/8) bytes (no count). */
  bits(n, at) {
    this.reserve(Math.ceil(n / 8));
    let byte = 0;
    for (let i = 0; i < n; i++) {
      if (at(i)) byte |= 1 << (i & 7);
      if ((i & 7) === 7) {
        this.buf[this.pos++] = byte;
        byte = 0;
      }
    }
    if ((n & 7) !== 0) this.buf[this.pos++] = byte;
  }
  /** The bitmap of a struct. */
  bitmap(bits) {
    this.bits(bits.length, (i) => bits[i]);
  }
  /** A `list<bool>`: the count, then the bits. */
  bitList(items) {
    this.len(items.length);
    this.bits(items.length, (i) => !!items[i]);
  }
  /** The message header: magic, schema hash, message id and generation. */
  header(magic, hash, message, generation) {
    this.reserve(12);
    this.buf.set(magic, this.pos);
    this.pos += 4;
    this.buf.set(hash, this.pos);
    this.pos += 8;
    this.u32(message);
    this.u32(generation);
  }
  /** Appends what another writer holds. */
  raw(other) {
    const b = other.finish();
    this.reserve(b.length);
    this.buf.set(b, this.pos);
    this.pos += b.length;
  }
  finish() {
    return this.buf.slice(0, this.pos);
  }
};

export {
  DEFAULT_LIMITS,
  DecodeError,
  EncodeError,
  SymTable,
  bitAt,
  tagIndex,
  Reader,
  Writer
};
