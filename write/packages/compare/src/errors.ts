/**
 * An error of a comparison: `status` 5 a document is not a readable .docx (`side` says which: `'a'` or `'b'`),
 * 7 the comparison is too large for the view buffer, 14 the compare module (`uo-compare.wasm`) could not be loaded.
 */
export class CompareError extends Error {
  readonly status: number;
  readonly side: 'a' | 'b' | null;
  readonly detail: string;

  constructor(status: number, message: string, detail = '', side: 'a' | 'b' | null = null) {
    super(message);
    this.name = 'CompareError';
    this.status = status;
    this.detail = detail;
    this.side = side;
  }
}
