/**
 * A1 references and the Compound File signature, as the shell needs them without the engine packages (record
 * core/docs/modules/uo-xlsx.md "Sheet without the TS mirror (as built)"): the same rules as sheet-core's `refToRowCol` /
 * `rowColToRef` / `isXlsBytes`, so both engines of `<universal-sheet>` read a reference alike.
 */

const COL_RE = /([A-Z]+)(\d+)/;

/** "B3" → { col: 2, row: 3 } (1-based); throws on a text without a cell reference. */
export function refToRowCol(ref: string): { col: number; row: number } {
  const m = COL_RE.exec(ref);
  if (!m) throw new Error(`Referência de célula inválida: ${ref}`);
  const col = m[1]!.split('').reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
  return { col, row: parseInt(m[2]!, 10) };
}

/** { col: 1, row: 1 } → "A1". */
export function rowColToRef(col: number, row: number): string {
  let c = col;
  let letters = '';
  while (c > 0) {
    const rem = (c - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    c = Math.floor((c - 1) / 26);
  }
  return `${letters}${row}`;
}

const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** A Compound File (a `.xls`, or another legacy Office file). */
export function isCompoundBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== CFB_SIGNATURE[i]) return false;
  return true;
}
