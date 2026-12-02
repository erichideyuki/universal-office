// Document hyperlinks in the desktop app follow Word (gate SEC2, answer of
// 2026-12-01; record in core/docs/modules/uo-docx-d3.md §9 "SEC2 round 2").
//
// What Word does (measured in the first round and documented by Microsoft,
// "Enable or disable hyperlink warning messages in Office programs"):
// http/https/mailto open without asking; every other scheme (file:, UNC paths,
// registered protocols such as `xyz:`) goes through Office's hyperlink
// security notice ("Microsoft Office has identified a potential security
// concern. This location may be unsafe. <address> Hyperlinks can be harmful to
// your computer and data. To protect your computer, click only those
// hyperlinks from trusted sources. Do you want to continue?"), default No;
// a link to an executable file gets the "Opening "path"" form of the same
// notice and then Windows' own "Some files can contain viruses…" prompt.
// Yes → the system opens the target (ShellExecute = Electron's
// shell.openExternal).
//
// Refused outright (never offered): schemes that only mean something inside a
// browser or run script (javascript:, vbscript:, data:, blob:, about:,
// view-source:, the browser's internal ones) — Word has no script engine for
// them and the system has no legitimate handler; `ms-msdt:`, whose handler
// (the MSDT troubleshooter) Microsoft disabled after CVE-2022-30190; text that
// is not a URL (control characters, over-long, unparsable); a relative address
// when the window has no saved document to resolve it against.
//
// Pure module (no Electron): main.cjs asks `classifyLink` and builds the
// dialog with `linkPrompt`; the smoke run checks both without launching.
const { pathToFileURL, fileURLToPath } = require('node:url');
const { isAbsolute, resolve, extname, dirname } = require('node:path');

/** Opened without asking (as Word, and as the components do by themselves). */
const DIRECT = new Set(['http:', 'https:', 'mailto:']);
/** Never opened (see above). */
const REFUSED = new Set([
  'javascript:', 'vbscript:', 'livescript:', 'data:', 'blob:', 'about:', 'view-source:', 'filesystem:',
  'chrome:', 'chrome-extension:', 'chrome-untrusted:', 'devtools:', 'edge:', 'ms-msdt:',
]);
/** Longest address handed to the system (Windows' INTERNET_MAX_URL_LENGTH is 2,083; file paths up to 32 K). */
const MAX_LINK = 32 * 1024;
/**
 * Files that run code when opened (Windows Attachment Manager's high-risk types, Office's blocked
 * attachment list, and the script/app types of macOS and Linux): the notice says so, as Word's does.
 */
const EXECUTABLE = new Set([
  '.ade', '.adp', '.app', '.application', '.appref-ms', '.appx', '.appxbundle', '.bat', '.chm', '.cmd', '.com',
  '.command', '.cpl', '.desktop', '.diagcab', '.dll', '.dmg', '.exe', '.gadget', '.hta', '.img', '.inf', '.ins',
  '.iso', '.isp', '.jar', '.js', '.jse', '.library-ms', '.lnk', '.msc', '.msh', '.msi', '.msix', '.msixbundle',
  '.msp', '.mst', '.pif', '.pkg', '.ps1', '.ps1xml', '.ps2', '.psc1', '.psd1', '.psm1', '.reg', '.run', '.scf',
  '.scr', '.sct', '.search-ms', '.settingcontent-ms', '.sh', '.shb', '.shs', '.url', '.vb', '.vbe', '.vbs',
  '.vhd', '.vhdx', '.ws', '.wsc', '.wsf', '.wsh', '.xbap', '.appimage',
]);

// C0/C1 controls make the address ambiguous (and are not valid in a URL)
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// bidi controls and invisible formatting characters can make the address read differently from what it is
const DECEPTIVE = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/**
 * What to do with a document hyperlink.
 * @param {string} raw the address as the component reported it
 * @param {{ docPath?: string | null, platform?: string }} [ctx] the window's saved document (relative links)
 * @returns {{ action: 'open', url: string } | { action: 'ask', url: string, file: string | null, executable: boolean }
 *   | { action: 'refuse', reason: string }}
 */
function classifyLink(raw, ctx = {}) {
  if (typeof raw !== 'string') return { action: 'refuse', reason: 'not-text' };
  const text = raw.trim();
  if (!text) return { action: 'refuse', reason: 'empty' };
  if (text.length > MAX_LINK) return { action: 'refuse', reason: 'too-long' };
  if (CONTROL.test(text)) return { action: 'refuse', reason: 'control-characters' };
  const win = (ctx.platform ?? process.platform) === 'win32';
  let url;
  // a Windows path (C:\…, \\server\share\…) or an absolute POSIX path: a file link, as Word stores them
  if (/^[a-z]:[\\/]/i.test(text) || /^\\\\[^\\]/.test(text) || (!win && text.startsWith('/'))) {
    try { url = pathToFileURL(text); } catch { return { action: 'refuse', reason: 'unparsable' }; }
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    try { url = new URL(text); } catch { return { action: 'refuse', reason: 'unparsable' }; }
  } else {
    // relative: against the folder of the saved document (Word's hyperlink base), else nothing to resolve against
    if (!ctx.docPath) return { action: 'refuse', reason: 'relative-without-document' };
    const rel = text.split('#')[0];
    if (!rel) return { action: 'refuse', reason: 'anchor-only' };
    let decoded;
    try { decoded = decodeURIComponent(rel); } catch { decoded = rel; }
    const abs = isAbsolute(decoded) ? decoded : resolve(dirname(ctx.docPath), decoded);
    try { url = pathToFileURL(abs); } catch { return { action: 'refuse', reason: 'unparsable' }; }
  }
  const scheme = url.protocol.toLowerCase();
  if (REFUSED.has(scheme)) return { action: 'refuse', reason: `scheme ${scheme}` };
  if (DIRECT.has(scheme)) return { action: 'open', url: url.href };
  let file = null;
  if (scheme === 'file:') {
    try { file = fileURLToPath(url, { windows: win }); } catch { file = decodeURIComponent(url.pathname); }
  }
  const executable = !!file && EXECUTABLE.has(extname(file).toLowerCase());
  return { action: 'ask', url: url.href, file, executable };
}

/** The address as shown in the notice: deceptive characters made visible, long ones shortened. */
function displayAddress(s) {
  const shown = String(s).replace(DECEPTIVE, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return shown.length > 300 ? `${shown.slice(0, 200)}…${shown.slice(-90)}` : shown;
}

/**
 * The confirmation (Word's hyperlink security notice), for `dialog.showMessageBox`: buttons Yes / No,
 * default and cancel = No.
 * @param {{ url: string, file: string | null, executable: boolean }} c an `ask` result of classifyLink
 * @param {Record<string, string>} m the UI language's messages (i18n.cjs `link*`, `yes`, `no`)
 * @param {(s: string, vars: object) => string} fill
 */
function linkPrompt(c, m, fill) {
  const address = displayAddress(c.file ?? c.url);
  const message = c.executable ? fill(m.linkOpening, { path: address }) : m.linkConcern;
  const detail = c.executable
    ? `${m.linkHarmful}\n\n${m.linkVirus}`
    : `${m.linkUnsafe}\n\n${address}\n\n${m.linkHarmful}`;
  return { type: 'warning', title: m.linkTitle, message, detail, buttons: [m.yes, m.no], defaultId: 1, cancelId: 1, noLink: true };
}

module.exports = { classifyLink, linkPrompt, displayAddress, DIRECT, REFUSED, EXECUTABLE };
