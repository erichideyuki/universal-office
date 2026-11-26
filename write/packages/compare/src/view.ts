// The types of a comparison (`DiffView`), decoded from the view buffer of `uo-compare.wasm` (record
// core/docs/modules/uo-bindings.md "Diff on Rust (as built)"). Type-only: the decoder is loaded with the module.
export type {
  BlockRange,
  CompareCallOptions,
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
} from '../../../../core/crates/uo-wasm/js/compare.mjs';
