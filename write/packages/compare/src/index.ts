// @universal-office/compare 0.10: the comparison of two .docx on the Rust engine (`uo-compare.wasm`, loaded on demand)
// and the <universal-write-diff> element that shows it. No document model in JS (rust-only plan W5).
export {
  compareDocx,
  diffDocx,
  configureCompare,
  loadCompareModule,
  CompareError,
  DEFAULT_DOC_DIFF_OPTIONS,
  type CompareWasmSource,
  type DocxBytes,
} from './compare.js';
export type {
  BlockRange,
  DiffBlock,
  DiffCell,
  DiffDocument,
  DiffImage,
  DiffParagraph,
  DiffParaProps,
  DiffRun,
  DiffRunProps,
  DiffTable,
  DiffView,
  DocDiff,
  DocDiffOptions,
  DocDiffStats,
  DocEdit,
  DocEditKind,
  DocIntraEdit,
  TableRowEdit,
} from './view.js';
export {
  UniversalWriteDiffElement,
  type UniversalWriteDiffLoadOptions,
  type UniversalWriteDiffViewOptions,
} from './universal-write-diff.js';
