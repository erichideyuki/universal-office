// ../../../sheet/packages/sheet/src/refs.ts
var COL_RE = /([A-Z]+)(\d+)/;
function refToRowCol(ref) {
  const m = COL_RE.exec(ref);
  if (!m) throw new Error(`Refer\xEAncia de c\xE9lula inv\xE1lida: ${ref}`);
  const col = m[1].split("").reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
  return { col, row: parseInt(m[2], 10) };
}
function rowColToRef(col, row) {
  let c = col;
  let letters = "";
  while (c > 0) {
    const rem = (c - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    c = Math.floor((c - 1) / 26);
  }
  return `${letters}${row}`;
}
var CFB_SIGNATURE = [208, 207, 17, 224, 161, 177, 26, 225];
function isCompoundBytes(bytes) {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== CFB_SIGNATURE[i]) return false;
  return true;
}

export {
  refToRowCol,
  rowColToRef,
  isCompoundBytes
};
