// The records of a group of the conformance corpus (core/tests/corpus, written by uo-testkit `corpus.rs`): only what a
// record needs — whole, `= document`, and `< document` with `@@ line count` and `@+ line count`.
import { readFileSync } from 'node:fs';

const unescape = (l) => l.replace(/\\(.)/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', s: ' ', e: '' })[c] ?? c);

/** `[{ name, props, lines }]` of the record `!<record>` of the documents of a `.uoc` file that have it. */
export function records(path, record) {
  const docs = [], by = new Map();
  let doc = null, part = null;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/).slice(1)) {
    if (line.startsWith('#')) continue;
    if (line.startsWith('=== ')) {
      doc = { name: line.slice(4).trim(), props: {}, lines: null };
      docs.push(doc); by.set(doc.name, doc); part = null;
    } else if (line.startsWith('--- ')) {
      const m = /^--- (\S+)(?: ([=<:]) (.*))?$/.exec(line);
      part = null;
      if (m?.[1] !== `!${record}`) continue;
      const base = m[2] ? by.get(m[3])?.lines : [];
      if (!base || m[2] === ':') throw new Error(`${path}: ${line}`);
      if (m[2] === '=') doc.lines = base;
      else doc.lines = part = Object.assign([], { base, at: m[2] ? 0 : null });
    } else if (part) {
      const h = /^@([@+]) (\d+) (\d+)$/.exec(line);
      if (h && h[1] === '@') {
        part.push(...part.base.slice(part.at, h[2] - 1));
        part.at = h[2] - 1 + Number(h[3]);
      } else if (h) part.push(...(part.at === null ? [...part] : part.base).slice(h[2] - 1, h[2] - 1 + Number(h[3])));
      else if (line) part.push(unescape(line));
    } else if (doc && line.startsWith('@ ')) {
      const [, k, v] = /^@ (\S+) ?(.*)$/.exec(line);
      doc.props[k] = v;
    }
  }
  for (const d of docs) if (d.lines?.at) d.lines.push(...d.lines.base.slice(d.lines.at));
  return docs.filter((d) => d.lines);
}
