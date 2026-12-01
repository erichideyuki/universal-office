// Parity capture of the link-address rule of 0.9.4 (`shared/ui/src/link-address.ts`, the `link-schemes` attribute of
// <universal-write>): V8 (the TS function, verbatim below, and the WHATWG `URL` of Node) against
// `uo_docx::session::link_address::normalize_link_address`, which the session applies to what is pasted.
//
//   node core/crates/uo-docx/js/capture-link-address.mjs
//
// Writes `tests/parity/link-address.tsv`: one line per (input, scheme list): the input as a JSON string, the list
// (`-` = none, else the schemes joined by `,`) and the result (`ok <address as JSON>` or `err <reason>`). The inputs are
// the cases of the TS unit test, hand-written edge cases of the URL host parser (user info, ports, percent-encoding,
// IPv4/IPv6, `xn--` labels) and seeded combinations of schemes, hosts, ports, paths, e-mails and domains. Inputs with a
// lone surrogate are left out (a Rust `str` cannot hold one; the links of the model never do).

import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// ── link-address.ts (0.9.4), verbatim but for the types ──
const MAX_LINK_ADDRESS_LENGTH = 2048;
const MAX_INPUT_LENGTH = MAX_LINK_ADDRESS_LENGTH * 4;
const BLOCKED_SCHEMES = new Set(['javascript', 'vbscript', 'data', 'blob']);
const TLD = [
  'com|org|net|gov|edu|mil|int|info|biz|io|dev|app|ai|co|me|tv|eu',
  'br|pt|us|uk|de|fr|es|it|nl|be|ch|at|ie|pl|se|no|dk|fi|ru',
  'mx|ar|cl|pe|uy|py|bo|ec|ve|gt|cr|pa|do|hn|sv|ni|cu|pr|ca',
  'jp|cn|in|kr|au|nz|za',
].join('|');
const SCHEME_RE = /^([a-z][a-z0-9+.-]+):(.?)/i;
const WEB_RE = /^https?:\/\/[^\s/?#\\]+(?:[/?#]\S*)?$/i;
const MAILTO_RE = /^mailto:[^\s?@]+@[^\s?@]+(?:\?\S*)?$/i;
const EMAIL_RE = /^[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u;
const WWW_RE = /^www\.\S+$/i;
const DOMAIN_RE = new RegExp(String.raw`^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:${TLD})(?::\d{1,5})?(?:[/?#]\S*)?$`, 'iu');
const NEWLINE_TAB_RE = /[\t\n\r]/g;
const CONTROL_RE = /[\u0000-\u001F\u007F]/;
const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const accepted = (address) => ({ ok: true, address });
const rejected = (reason) => ({ ok: false, reason });
function trimEdges(input) {
  let start = 0;
  let end = input.length;
  while (start < end && input.charCodeAt(start) <= 0x20) start++;
  while (end > start && input.charCodeAt(end - 1) <= 0x20) end--;
  return input.slice(start, end);
}
function clean(input) { return trimEdges(input).replace(NEWLINE_TAB_RE, ''); }
function validWeb(address) {
  if (!WEB_RE.test(address)) return false;
  try { return new URL(address).hostname.length > 0; } catch { return false; }
}
function wellFormed(address) {
  return address.length <= MAX_LINK_ADDRESS_LENGTH && !CONTROL_RE.test(address) && !LONE_SURROGATE_RE.test(address);
}
function schemeOf(address) {
  const m = SCHEME_RE.exec(address);
  if (!m) return undefined;
  const [, scheme = '', next = ''] = m;
  return scheme.includes('.') && /\d/.test(next) ? undefined : scheme.toLowerCase();
}
function withScheme(address, scheme, schemes) {
  if (BLOCKED_SCHEMES.has(scheme)) return rejected('scheme');
  if (!schemes) return accepted(address);
  if (!schemes.includes(scheme)) return rejected('scheme');
  if (scheme === 'http' || scheme === 'https') return validWeb(address) ? accepted(address) : rejected('invalid');
  if (scheme === 'mailto') return MAILTO_RE.test(address) ? accepted(address) : rejected('invalid');
  return accepted(address);
}
function withoutScheme(address, schemes) {
  if (!schemes) return accepted(WWW_RE.test(address) ? `http://${address}` : address);
  if (EMAIL_RE.test(address)) return schemes.includes('mailto') ? accepted(`mailto:${address}`) : rejected('scheme');
  if (!WWW_RE.test(address) && !DOMAIN_RE.test(address)) return rejected('invalid');
  const web = schemes.includes('http') ? 'http' : schemes.includes('https') ? 'https' : null;
  if (!web) return rejected('scheme');
  const full = `${web}://${address}`;
  return validWeb(full) ? accepted(full) : rejected('invalid');
}
function normalizeLinkAddress(input, schemes) {
  if (input.length > MAX_INPUT_LENGTH) return rejected('invalid');
  const address = clean(input);
  if (!address) return rejected('empty');
  if (!wellFormed(address)) return rejected('invalid');
  if (address.startsWith('#')) return address.length > 1 && !/\s/.test(address) ? accepted(address) : rejected('invalid');
  const scheme = schemeOf(address);
  return scheme ? withScheme(address, scheme, schemes) : withoutScheme(address, schemes);
}

// ── the inputs ──
const UNIT = [
  'https://example.com/a?b=c', 'HTTP://EXAMPLE.COM', 'mailto:compliance@example.com', 'mailto:a@b.com?subject=Ol%C3%A1',
  'ftp://example.com', 'file:///C:/a.docx', 'tel:+5511999999999', 'javascript:alert(1)', 'JavaScript:alert(1)',
  'vbscript:msgbox(1)', 'data:text/html,<b>x</b>', 'blob:https://x/1', '  https://example.com  ', 'https://exam\tple.com/a\nb',
  ' java\tscript:alert(1)', 'https://example.com/\u0000', 'https://exa\u0001mple.com', 'fulano@example.com', 'www.example.com',
  'WWW.Example.com/a', 'exemplo.com.br/página?q=1', 'exemplo.com:8080', 'ação.com.br', 'relatorio.pdf', 'contrato.docx',
  'http://example.com', '', '   ', 'abc invalido', 'foo bar', 'mailto:', 'mailto:fulano', 'http:/x', 'http://',
  'https:// example.com', 'http://exa mple.com', 'http:\\\\example.com', '/relativo', '..\\a.docx', 'C:\\docs\\a.docx', '#',
  `https://example.com/${'a'.repeat(2048)}`, 'https://exemplo.com:8443/a', 'https://exemplo.com:99999', 'http://:80',
  'http://user@', 'http://%zz', 'exemplo.com:99999', 'empresa.com.mx', 'gob.ar', 'empresa.cl', 'empresa.com.pe', 'empresa.ca',
  'empresa.nl', '#_Toc123', '#marcador', 'file:///C:/Windows/win.ini', 'ftp://example.com/file', 'www.example.com',
  'exemplo com espaço', 'outro.docx',
];
const HOSTS = [
  'example.com', 'EXAMPLE.com', 'a', 'localhost', '127.0.0.1', '1.2.3.4.5', '256.1.1.1', '0x7f.1', '0x', '08.1.1.1', '999',
  '4294967295', '4294967296', '1.2.3', '1.2.3.', '1..2', 'a..b', '.a', 'a.', '[::1]', '[::1', '[1:2:3:4:5:6:7:8]', '[::ffff:1.2.3.4]',
  '[g::1]', 'user:pass@example.com', 'a@b@c.com', '@example.com', 'user@', 'exa%41mple.com', '%41', '%2F', '%00x', '%20a', '%zz',
  'a%', 'xn--nxasmq6b', 'xn--', 'xn--a', 'xn--abc-', 'xn--ls8h', 'XN--NXASMQ6B', 'ação.com', 'münchen.de', '日本.jp', 'a<b', 'a>b',
  'a^b', 'a|b', 'a"b', "a'b", 'a{b}', 'a`b', 'a~b', 'a!b', 'a$b', 'a&b', 'a(b)', 'a*b', 'a+b', 'a,b', 'a;b', 'a=b', 'a_b', 'a-b',
  '-a', 'a-', '1a.com', 'example.c0m', '\u212Aiwi.uk', 'ex\u017Fample.se', 'ＥＸＡＭＰＬＥ.com', '１２３', 'a\u00ADb.com',
];
const PORTS = ['', ':', ':0', ':80', ':65535', ':65536', ':99999', ':008080', ':0000000000080', ':8a', ':-1', ':+80', '::80'];
const PATHS = ['', '/', '/a/b', '?q=1', '#x', '/a b', '/\u00e7', '?', '#', '/a?b#c', '\\x'];
const SCHEMES = ['http://', 'https://', 'HTTPS://', 'mailto:', 'ftp://', 'news:', 'x.y:', 'a1:', 'a:', ''];
const LISTS = [null, ['http', 'https', 'mailto'], ['https'], ['http'], ['mailto'], [], ['ftp', 'news', 'http']];

let seed = 0x9e3779b9;
const rnd = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
const pick = (a) => a[rnd(a.length)];

const inputs = new Set(UNIT);
for (const s of SCHEMES) for (const h of HOSTS) inputs.add(`${s}${h}`);
for (const h of HOSTS) for (const p of PORTS) inputs.add(`https://${h}${p}/x`);
for (const h of HOSTS) for (const p of PATHS) inputs.add(`http://${h}${p}`);
for (const h of HOSTS) { inputs.add(`www.${h}`); inputs.add(`${h}:80`); inputs.add(`user@${h}`); inputs.add(`mailto:user@${h}`); inputs.add(`${h}/path`); }
const EMAILS = ['a@b.co', 'a.b+c%d_e-f@x-y.com', 'ação@exemplo.com.br', 'a@b', 'a@@b.com', 'a b@c.com', '@b.com', 'a@.com', 'a@b..com', 'a@b.c-'];
for (const e of EMAILS) { inputs.add(e); inputs.add(`mailto:${e}`); inputs.add(`mailto:${e}?subject=x y`); inputs.add(`MAILTO:${e}?subject=x`); }
const PIECES = ['www.', 'http', ':', '//', '/', '@', '.', 'com', 'br', 'uk', 'x', 'é', '1', '0x', '%', '#', '?', '[', ']', ' ', '\t', '-', '_', '\u00a0', '\u3000', 'mailto', 'javascript', ':8080', 'xn--'];
for (let i = 0; i < 1500; i++) {
  let s = '';
  for (let k = 0, n = 1 + rnd(8); k < n; k++) s += pick(PIECES);
  inputs.add(s);
}

const lines = ['# input (JSON)\tschemes (- = none)\tresult (generated by js/capture-link-address.mjs; the TS of 0.9.4)'];
let n = 0;
for (const input of inputs) {
  if (/[\uD800-\uDFFF]/.test(input.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ''))) continue;
  for (const list of LISTS) {
    const r = normalizeLinkAddress(input, list);
    lines.push(`${JSON.stringify(input)}\t${list ? list.join(',') : '-'}\t${r.ok ? `ok ${JSON.stringify(r.address)}` : `err ${r.reason}`}`);
    n++;
  }
}
writeFileSync(join(here, '..', 'tests', 'parity', 'link-address.tsv'), `${lines.join('\n')}\n`);
console.log(`link-address: ${n} cases`);
