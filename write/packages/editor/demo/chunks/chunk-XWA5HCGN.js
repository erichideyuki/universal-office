import {
  DEFAULT_LIMITS,
  DecodeError,
  EncodeError,
  Reader,
  SymTable,
  Writer,
  bitAt,
  tagIndex
} from "./chunk-7RQDFV5K.js";
import {
  __export
} from "./chunk-WSFCRVEQ.js";

// ../../../core/crates/uo-wasm/js/gen/session.ts
var session_exports = {};
__export(session_exports, {
  DEFAULT_LIMITS: () => DEFAULT_LIMITS,
  DecodeError: () => DecodeError,
  EncodeError: () => EncodeError,
  MAGIC: () => MAGIC,
  MSG_CARET: () => MSG_CARET,
  MSG_COMPLETE: () => MSG_COMPLETE,
  MSG_EXEC: () => MSG_EXEC,
  MSG_EXEC_RESULT: () => MSG_EXEC_RESULT,
  MSG_FONT_FACES: () => MSG_FONT_FACES,
  MSG_FONT_REQUESTS: () => MSG_FONT_REQUESTS,
  MSG_HIT: () => MSG_HIT,
  MSG_QUERY: () => MSG_QUERY,
  MSG_QUERY_RESULT: () => MSG_QUERY_RESULT,
  MSG_SAVE_RESULT: () => MSG_SAVE_RESULT,
  MSG_SEL_RECTS: () => MSG_SEL_RECTS,
  MSG_SESSION_OPEN: () => MSG_SESSION_OPEN,
  MSG_SHELL_LINES: () => MSG_SHELL_LINES,
  NAME: () => NAME,
  SCHEMA_HASH: () => SCHEMA_HASH,
  SymTable: () => SymTable,
  decodeCaret: () => decodeCaret,
  decodeComplete: () => decodeComplete,
  decodeExec: () => decodeExec,
  decodeExecResult: () => decodeExecResult,
  decodeFontFaces: () => decodeFontFaces,
  decodeFontRequests: () => decodeFontRequests,
  decodeHit: () => decodeHit,
  decodeQuery: () => decodeQuery,
  decodeQueryResult: () => decodeQueryResult,
  decodeSaveResult: () => decodeSaveResult,
  decodeSelRects: () => decodeSelRects,
  decodeSessionOpen: () => decodeSessionOpen,
  decodeShellLines: () => decodeShellLines,
  encodeCaret: () => encodeCaret,
  encodeComplete: () => encodeComplete,
  encodeExec: () => encodeExec,
  encodeExecResult: () => encodeExecResult,
  encodeFontFaces: () => encodeFontFaces,
  encodeFontRequests: () => encodeFontRequests,
  encodeHit: () => encodeHit,
  encodeQuery: () => encodeQuery,
  encodeQueryResult: () => encodeQueryResult,
  encodeSaveResult: () => encodeSaveResult,
  encodeSelRects: () => encodeSelRects,
  encodeSessionOpen: () => encodeSessionOpen,
  encodeShellLines: () => encodeShellLines,
  newEncodeState: () => newEncodeState,
  newTables: () => newTables,
  readA14Props: () => readA14Props,
  readAAutoCaption: () => readAAutoCaption,
  readACaptionTarget: () => readACaptionTarget,
  readAEditingNote: () => readAEditingNote,
  readAFindQueryError: () => readAFindQueryError,
  readAFloatSelection: () => readAFloatSelection,
  readAHfPartOfRef: () => readAHfPartOfRef,
  readALastPasteRange: () => readALastPasteRange,
  readALinkSourceName: () => readALinkSourceName,
  readAManualHyphenationFrom: () => readAManualHyphenationFrom,
  readAManualHyphenationState: () => readAManualHyphenationState,
  readANavigationResult: () => readANavigationResult,
  readAPasteSpecialFormats: () => readAPasteSpecialFormats,
  readAPreviewFormula: () => readAPreviewFormula,
  readARefSeed: () => readARefSeed,
  readAReferencesResult: () => readAReferencesResult,
  readASelectedObjectState: () => readASelectedObjectState,
  readAStyleLook: () => readAStyleLook,
  readATableOfContentsOptions: () => readATableOfContentsOptions,
  readATableOfFiguresOptions: () => readATableOfFiguresOptions,
  readATableSelection: () => readATableSelection,
  readAWatermark: () => readAWatermark,
  readAdjustArg: () => readAdjustArg,
  readAlignKind: () => readAlignKind,
  readApplyTo: () => readApplyTo,
  readArrangeOp: () => readArrangeOp,
  readAutoCaption: () => readAutoCaption,
  readAutoCaptionCfg: () => readAutoCaptionCfg,
  readAutoFit: () => readAutoFit,
  readAutoFitMode: () => readAutoFitMode,
  readBalloons: () => readBalloons,
  readBevel: () => readBevel,
  readBlipLum: () => readBlipLum,
  readBlockSdt: () => readBlockSdt,
  readBookmarkCmd: () => readBookmarkCmd,
  readBookmarkCmdDelete: () => readBookmarkCmdDelete,
  readBookmarkCmdInsert: () => readBookmarkCmdInsert,
  readBookmarkCmdSetLink: () => readBookmarkCmdSetLink,
  readBookmarkInfo: () => readBookmarkInfo,
  readBorderEdge: () => readBorderEdge,
  readBorderKind: () => readBorderKind,
  readBorderPreset: () => readBorderPreset,
  readBorderSpec: () => readBorderSpec,
  readCamera: () => readCamera,
  readCaptionChapter: () => readCaptionChapter,
  readCaptionFormat: () => readCaptionFormat,
  readCaptionLabelInfo: () => readCaptionLabelInfo,
  readCaptionNumbering: () => readCaptionNumbering,
  readCaptionOptions: () => readCaptionOptions,
  readCaptionPosition: () => readCaptionPosition,
  readCaptionSettings: () => readCaptionSettings,
  readCaptionTarget: () => readCaptionTarget,
  readCaret: () => readCaret,
  readCaseMode: () => readCaseMode,
  readCellHop: () => readCellHop,
  readCellRect: () => readCellRect,
  readCellStep: () => readCellStep,
  readCellTab: () => readCellTab,
  readCellsPasteMode: () => readCellsPasteMode,
  readChBool: () => readChBool,
  readChF64: () => readChF64,
  readChUtf16: () => readChUtf16,
  readChangeSet: () => readChangeSet,
  readChapterSeparator: () => readChapterSeparator,
  readCharacterFormat: () => readCharacterFormat,
  readClipImage: () => readClipImage,
  readClipItem: () => readClipItem,
  readClipItems: () => readClipItems,
  readClipboardCmd: () => readClipboardCmd,
  readClipboardCmdAddLinkSource: () => readClipboardCmdAddLinkSource,
  readClipboardCmdPaste: () => readClipboardCmdPaste,
  readClipboardCmdPasteAllClipboardItems: () => readClipboardCmdPasteAllClipboardItems,
  readClipboardCmdPasteCells: () => readClipboardCmdPasteCells,
  readClipboardCmdPasteClipboardItem: () => readClipboardCmdPasteClipboardItem,
  readClipboardCmdPasteData: () => readClipboardCmdPasteData,
  readClipboardCmdPasteLinkWith: () => readClipboardCmdPasteLinkWith,
  readClipboardCmdPasteSpecial: () => readClipboardCmdPasteSpecial,
  readClipboardCmdPasteText: () => readClipboardCmdPasteText,
  readClipboardCmdRemoveClipboardItem: () => readClipboardCmdRemoveClipboardItem,
  readClipboardCmdRepaste: () => readClipboardCmdRepaste,
  readClipboardCmdSetDocumentPath: () => readClipboardCmdSetDocumentPath,
  readClipboardCmdSetInlineTypes: () => readClipboardCmdSetInlineTypes,
  readClipboardCmdSetPasteDefaults: () => readClipboardCmdSetPasteDefaults,
  readClrChange: () => readClrChange,
  readColWidth: () => readColWidth,
  readColorArg: () => readColorArg,
  readCols: () => readCols,
  readColumnPreset: () => readColumnPreset,
  readColumnSpec: () => readColumnSpec,
  readColumnsArg: () => readColumnsArg,
  readColumnsArgSpec: () => readColumnsArgSpec,
  readCommand: () => readCommand,
  readCommandError: () => readCommandError,
  readCommandStoryChange: () => readCommandStoryChange,
  readCommentCmd: () => readCommentCmd,
  readCommentCmdAdd: () => readCommentCmdAdd,
  readCommentCmdRemove: () => readCommentCmdRemove,
  readComplete: () => readComplete,
  readContextCmd: () => readContextCmd,
  readContextCmdEnterCell: () => readContextCmdEnterCell,
  readContextCmdEnterHeaderFooter: () => readContextCmdEnterHeaderFooter,
  readContextCmdEnterNote: () => readContextCmdEnterNote,
  readContextCmdEnterTextbox: () => readContextCmdEnterTextbox,
  readContextCmdEnterTextboxAt: () => readContextCmdEnterTextboxAt,
  readConvertMode: () => readConvertMode,
  readCreateStyleSpec: () => readCreateStyleSpec,
  readCrossRefItem: () => readCrossRefItem,
  readCrossRefKind: () => readCrossRefKind,
  readCrossRefOptions: () => readCrossRefOptions,
  readCrossRefType: () => readCrossRefType,
  readDateParts: () => readDateParts,
  readDefaultFont: () => readDefaultFont,
  readDeleteCellsShift: () => readDeleteCellsShift,
  readDirection: () => readDirection,
  readDist: () => readDist,
  readDocInfoKind: () => readDocInfoKind,
  readDocPosition: () => readDocPosition,
  readDocPr: () => readDocPr,
  readDocRange: () => readDocRange,
  readDocumentComment: () => readDocumentComment,
  readDrawingCmd: () => readDrawingCmd,
  readDrawingCmdAlignObjects: () => readDrawingCmdAlignObjects,
  readDrawingCmdChangeShape: () => readDrawingCmdChangeShape,
  readDrawingCmdCreateDrawnTextbox: () => readDrawingCmdCreateDrawnTextbox,
  readDrawingCmdEditSelectedTextbox: () => readDrawingCmdEditSelectedTextbox,
  readDrawingCmdInsertTextbox: () => readDrawingCmdInsertTextbox,
  readDrawingCmdLinkTextboxTo: () => readDrawingCmdLinkTextboxTo,
  readDrawingCmdPlaceAt: () => readDrawingCmdPlaceAt,
  readDrawingCmdRenamePaneItem: () => readDrawingCmdRenamePaneItem,
  readDrawingCmdSelectInline: () => readDrawingCmdSelectInline,
  readDrawingCmdSelectObject: () => readDrawingCmdSelectObject,
  readDrawingCmdSelectPaneItem: () => readDrawingCmdSelectPaneItem,
  readDrawingCmdSelectPaneItems: () => readDrawingCmdSelectPaneItems,
  readDrawingCmdSetPaneItemHidden: () => readDrawingCmdSetPaneItemHidden,
  readDrawingCmdSetShapeEffect: () => readDrawingCmdSetShapeEffect,
  readDrawingCmdSetShapeFill: () => readDrawingCmdSetShapeFill,
  readDrawingCmdSetShapeFormat: () => readDrawingCmdSetShapeFormat,
  readDrawingCmdSetShapeOutline: () => readDrawingCmdSetShapeOutline,
  readDrawingCmdSetShapePictureFill: () => readDrawingCmdSetShapePictureFill,
  readDrawingCmdSetShapeStyle: () => readDrawingCmdSetShapeStyle,
  readDrawingCmdSetTextboxOptions: () => readDrawingCmdSetTextboxOptions,
  readEffectKind: () => readEffectKind,
  readEmbeddingPatch: () => readEmbeddingPatch,
  readEmbeddingSettings: () => readEmbeddingSettings,
  readEvent: () => readEvent,
  readEventBlocked: () => readEventBlocked,
  readEventCellMode: () => readEventCellMode,
  readEventCustomInlineInserted: () => readEventCustomInlineInserted,
  readEventDirtyChange: () => readEventDirtyChange,
  readEventFontEmbedding: () => readEventFontEmbedding,
  readEventHfMode: () => readEventHfMode,
  readEventInput: () => readEventInput,
  readEventNoteMode: () => readEventNoteMode,
  readEventProtected: () => readEventProtected,
  readEventSortError: () => readEventSortError,
  readEventTbMode: () => readEventTbMode,
  readEventTrackChanges: () => readEventTrackChanges,
  readExec: () => readExec,
  readExecOp: () => readExecOp,
  readExecOutcome: () => readExecOutcome,
  readExecResult: () => readExecResult,
  readF10Result: () => readF10Result,
  readF9Result: () => readF9Result,
  readFaceAnswer: () => readFaceAnswer,
  readFaceRequest: () => readFaceRequest,
  readFieldKind: () => readFieldKind,
  readFieldScopeSel: () => readFieldScopeSel,
  readFillRect: () => readFillRect,
  readFillTile: () => readFillTile,
  readFindCmd: () => readFindCmd,
  readFindCmdFindNext: () => readFindCmdFindNext,
  readFindCmdGoTo: () => readFindCmdGoTo,
  readFindCmdGoToBookmark: () => readFindCmdGoToBookmark,
  readFindCmdGoToComment: () => readFindCmdGoToComment,
  readFindCmdHighlightMatches: () => readFindCmdHighlightMatches,
  readFindCmdReplaceAll: () => readFindCmdReplaceAll,
  readFindCmdReplaceMatch: () => readFindCmdReplaceMatch,
  readFindCmdSelectAllMatches: () => readFindCmdSelectAllMatches,
  readFindFormat: () => readFindFormat,
  readFindOptions: () => readFindOptions,
  readFindOutcome: () => readFindOutcome,
  readFindQuery: () => readFindQuery,
  readFlag: () => readFlag,
  readFlowArgs: () => readFlowArgs,
  readFontFaces: () => readFontFaces,
  readFontFormat: () => readFontFormat,
  readFontRequests: () => readFontRequests,
  readFontUse: () => readFontUse,
  readFontVariant: () => readFontVariant,
  readFormatArg: () => readFormatArg,
  readFormatCmd: () => readFormatCmd,
  readFormatCmdApplyTextEffectPreset: () => readFormatCmdApplyTextEffectPreset,
  readFormatCmdChangeCase: () => readFormatCmdChangeCase,
  readFormatCmdGrowFont: () => readFormatCmdGrowFont,
  readFormatCmdSetCharSpacing: () => readFormatCmdSetCharSpacing,
  readFormatCmdSetColor: () => readFormatCmdSetColor,
  readFormatCmdSetFontFamily: () => readFormatCmdSetFontFamily,
  readFormatCmdSetFontFormat: () => readFormatCmdSetFontFormat,
  readFormatCmdSetFontSize: () => readFormatCmdSetFontSize,
  readFormatCmdSetHighlight: () => readFormatCmdSetHighlight,
  readFormatCmdSetOpenType: () => readFormatCmdSetOpenType,
  readFormatCmdSetTextEffects: () => readFormatCmdSetTextEffects,
  readFormatCmdSetTextGradient: () => readFormatCmdSetTextGradient,
  readFormatCmdSetUnderline: () => readFormatCmdSetUnderline,
  readFormatCmdSetUnderlineColor: () => readFormatCmdSetUnderlineColor,
  readFormatCmdToggleRunProp: () => readFormatCmdToggleRunProp,
  readFormatCmdToggleUnderline: () => readFormatCmdToggleUnderline,
  readFormatCmdToggleVertAlign: () => readFormatCmdToggleVertAlign,
  readFormattingPolicy: () => readFormattingPolicy,
  readFxColor: () => readFxColor,
  readFxFill: () => readFxFill,
  readFxGlow: () => readFxGlow,
  readFxGradStop: () => readFxGradStop,
  readFxLin: () => readFxLin,
  readFxOutline: () => readFxOutline,
  readFxPart: () => readFxPart,
  readFxPath: () => readFxPath,
  readFxReflection: () => readFxReflection,
  readFxShadow: () => readFxShadow,
  readGalleryBox: () => readGalleryBox,
  readGoToWhat: () => readGoToWhat,
  readGradientArg: () => readGradientArg,
  readGradientFill: () => readGradientFill,
  readGradientStop: () => readGradientStop,
  readGradientStyle: () => readGradientStyle,
  readHeaderFooterCmd: () => readHeaderFooterCmd,
  readHeaderFooterCmdCreateHeaderFooterPart: () => readHeaderFooterCmdCreateHeaderFooterPart,
  readHeaderFooterCmdInsertTemplate: () => readHeaderFooterCmdInsertTemplate,
  readHeaderFooterCmdRemoveHeaderFooter: () => readHeaderFooterCmdRemoveHeaderFooter,
  readHeaderFooterCmdRemovePageNumbers: () => readHeaderFooterCmdRemovePageNumbers,
  readHeaderFooterCmdSetDifferentFirstPage: () => readHeaderFooterCmdSetDifferentFirstPage,
  readHeaderFooterCmdSetDifferentOddEven: () => readHeaderFooterCmdSetDifferentOddEven,
  readHeaderFooterCmdSetHeaderFooterDistance: () => readHeaderFooterCmdSetHeaderFooterDistance,
  readHeaderFooterCmdSetLinkToPrevious: () => readHeaderFooterCmdSetLinkToPrevious,
  readHeaderFooterCmdSetPageNumberFormat: () => readHeaderFooterCmdSetPageNumberFormat,
  readHeaderFooterOptions: () => readHeaderFooterOptions,
  readHeadingInfo: () => readHeadingInfo,
  readHeadingWhere: () => readHeadingWhere,
  readHfAt: () => readHfAt,
  readHfEnter: () => readHfEnter,
  readHfGallery: () => readHfGallery,
  readHfKind: () => readHfKind,
  readHfReenter: () => readHfReenter,
  readHfReenterCreate: () => readHfReenterCreate,
  readHfRefEdit: () => readHfRefEdit,
  readHfSlot: () => readHfSlot,
  readHit: () => readHit,
  readHyperlinkOptions: () => readHyperlinkOptions,
  readHyphenationInfo: () => readHyphenationInfo,
  readHyphenationPatch: () => readHyphenationPatch,
  readHyphenationSettings: () => readHyphenationSettings,
  readIndentInfo: () => readIndentInfo,
  readIndentPatch: () => readIndentPatch,
  readIndentation: () => readIndentation,
  readInsertCellsShift: () => readInsertCellsShift,
  readJob: () => readJob,
  readJobDecodeImage: () => readJobDecodeImage,
  readJobEncodeImage: () => readJobEncodeImage,
  readJobList: () => readJobList,
  readJobReadClipboard: () => readJobReadClipboard,
  readJobRenderClip: () => readJobRenderClip,
  readJobResult: () => readJobResult,
  readJobResultClipboard: () => readJobResultClipboard,
  readJobResultImage: () => readJobResultImage,
  readJobResultRendered: () => readJobResultRendered,
  readLayoutArgs: () => readLayoutArgs,
  readLayoutError: () => readLayoutError,
  readLayoutErrorKind: () => readLayoutErrorKind,
  readLayoutInput: () => readLayoutInput,
  readLayoutPos: () => readLayoutPos,
  readLightRig: () => readLightRig,
  readLineNumberMode: () => readLineNumberMode,
  readLineNumbering: () => readLineNumbering,
  readLineNumberingOptions: () => readLineNumberingOptions,
  readLineRestart: () => readLineRestart,
  readListCmd: () => readListCmd,
  readListCmdApplyListLevels: () => readListCmdApplyListLevels,
  readListCmdApplyListLibrary: () => readListCmdApplyListLibrary,
  readListCmdApplyListStyle: () => readListCmdApplyListStyle,
  readListCmdApplyMultilevelLibrary: () => readListCmdApplyMultilevelLibrary,
  readListCmdChangeListLevel: () => readListCmdChangeListLevel,
  readListCmdCreateListStyle: () => readListCmdCreateListStyle,
  readListCmdDefineListLevel: () => readListCmdDefineListLevel,
  readListCmdDefineMultilevelList: () => readListCmdDefineMultilevelList,
  readListCmdModifyListStyle: () => readListCmdModifyListStyle,
  readListCmdRestartNumbering: () => readListCmdRestartNumbering,
  readListCmdSetListLevel: () => readListCmdSetListLevel,
  readListCmdSetNumberingValue: () => readListCmdSetNumberingValue,
  readListCmdToggleList: () => readListCmdToggleList,
  readListLevelFormat: () => readListLevelFormat,
  readListLevelSpec: () => readListLevelSpec,
  readListPasteMode: () => readListPasteMode,
  readLocalNow: () => readLocalNow,
  readLtrb: () => readLtrb,
  readManualHyphState: () => readManualHyphState,
  readManualHyphWord: () => readManualHyphWord,
  readManualHyphenation: () => readManualHyphenation,
  readMarginPreset: () => readMarginPreset,
  readMarginsIn: () => readMarginsIn,
  readMarkStory: () => readMarkStory,
  readMarkupMode: () => readMarkupMode,
  readMarkupOptions: () => readMarkupOptions,
  readMarkupPatch: () => readMarkupPatch,
  readModifyStyleSpec: () => readModifyStyleSpec,
  readNavigationCmd: () => readNavigationCmd,
  readNavigationCmdDeleteHeading: () => readNavigationCmdDeleteHeading,
  readNavigationCmdDemoteHeading: () => readNavigationCmdDemoteHeading,
  readNavigationCmdGoToHeading: () => readNavigationCmdGoToHeading,
  readNavigationCmdGoToSearchResult: () => readNavigationCmdGoToSearchResult,
  readNavigationCmdInsertHeading: () => readNavigationCmdInsertHeading,
  readNavigationCmdMoveHeading: () => readNavigationCmdMoveHeading,
  readNavigationCmdPromoteHeading: () => readNavigationCmdPromoteHeading,
  readNavigationCmdSearch: () => readNavigationCmdSearch,
  readNavigationCmdSelectHeading: () => readNavigationCmdSelectHeading,
  readNavigationCmdSetSelectionRanges: () => readNavigationCmdSetSelectionRanges,
  readNoteCmd: () => readNoteCmd,
  readNoteCmdConvert: () => readNoteCmdConvert,
  readNoteCmdGoToRef: () => readNoteCmdGoToRef,
  readNoteCmdInsert: () => readNoteCmdInsert,
  readNoteCmdNext: () => readNoteCmdNext,
  readNoteCmdOpen: () => readNoteCmdOpen,
  readNoteCmdSetOptions: () => readNoteCmdSetOptions,
  readNoteCmdShow: () => readNoteCmdShow,
  readNoteOptions: () => readNoteOptions,
  readNoteOptionsPatch: () => readNoteOptionsPatch,
  readNoteProps: () => readNoteProps,
  readNoteRefLoc: () => readNoteRefLoc,
  readNoteScope: () => readNoteScope,
  readNullableBoxPageBorders: () => readNullableBoxPageBorders,
  readNullableBoxPicLine: () => readNullableBoxPicLine,
  readNullableF64: () => readNullableF64,
  readNullablePic3D: () => readNullablePic3D,
  readNullablePicColor: () => readNullablePicColor,
  readNullablePicGlow: () => readNullablePicGlow,
  readNullablePicLine: () => readNullablePicLine,
  readNullablePicReflection: () => readNullablePicReflection,
  readNullablePicShadow: () => readNullablePicShadow,
  readNumberingProps: () => readNumberingProps,
  readObjFacts: () => readObjFacts,
  readObjFrame: () => readObjFrame,
  readObjRect: () => readObjRect,
  readObjectState: () => readObjectState,
  readOleArg: () => readOleArg,
  readOpenTypeProps: () => readOpenTypeProps,
  readOptBool: () => readOptBool,
  readOptColorArg: () => readOptColorArg,
  readOptF64: () => readOptF64,
  readOptFxFill: () => readOptFxFill,
  readOptFxGlow: () => readOptFxGlow,
  readOptFxOutline: () => readOptFxOutline,
  readOptFxReflection: () => readOptFxReflection,
  readOptFxShadow: () => readOptFxShadow,
  readOptListf64: () => readOptListf64,
  readOptListutf16: () => readOptListutf16,
  readOptManualHyphenation: () => readOptManualHyphenation,
  readOptMarginsIn: () => readOptMarginsIn,
  readOptTupF64Utf16: () => readOptTupF64Utf16,
  readOptTupUtf16F64: () => readOptTupUtf16F64,
  readOptUtf16: () => readOptUtf16,
  readOptWidthSpec: () => readOptWidthSpec,
  readOrientation: () => readOrientation,
  readOtPart: () => readOtPart,
  readPageBorders: () => readPageBorders,
  readPageCmd: () => readPageCmd,
  readPageCmdInsertCoverPage: () => readPageCmdInsertCoverPage,
  readPageCmdRemoveWatermark: () => readPageCmdRemoveWatermark,
  readPageCmdSetPageColor: () => readPageCmdSetPageColor,
  readPageCmdSetPageFill: () => readPageCmdSetPageFill,
  readPageCmdSetWatermark: () => readPageCmdSetWatermark,
  readPageFillInput: () => readPageFillInput,
  readPageFillInputGradientOne: () => readPageFillInputGradientOne,
  readPageFillInputGradientPreset: () => readPageFillInputGradientPreset,
  readPageFillInputGradientTwo: () => readPageFillInputGradientTwo,
  readPageFillInputPattern: () => readPageFillInputPattern,
  readPageFillInputPicture: () => readPageFillInputPicture,
  readPageLang: () => readPageLang,
  readPageNumberFormat: () => readPageNumberFormat,
  readPageNumberFormatPatch: () => readPageNumberFormatPatch,
  readPageSetup: () => readPageSetup,
  readPageSize: () => readPageSize,
  readPaneItem: () => readPaneItem,
  readPaneKind: () => readPaneKind,
  readParaBorderSide: () => readParaBorderSide,
  readParaProps: () => readParaProps,
  readParaTabStop: () => readParaTabStop,
  readParagraphBorders: () => readParagraphBorders,
  readParagraphCmd: () => readParagraphCmd,
  readParagraphCmdIndent: () => readParagraphCmdIndent,
  readParagraphCmdParagraphBorderPreset: () => readParagraphCmdParagraphBorderPreset,
  readParagraphCmdSetAlignment: () => readParagraphCmdSetAlignment,
  readParagraphCmdSetIndentRight: () => readParagraphCmdSetIndentRight,
  readParagraphCmdSetLineSpacing: () => readParagraphCmdSetLineSpacing,
  readParagraphCmdSetParagraphBorders: () => readParagraphCmdSetParagraphBorders,
  readParagraphCmdSetParagraphFlow: () => readParagraphCmdSetParagraphFlow,
  readParagraphCmdSetParagraphIndents: () => readParagraphCmdSetParagraphIndents,
  readParagraphCmdSetParagraphLayout: () => readParagraphCmdSetParagraphLayout,
  readParagraphCmdSetShading: () => readParagraphCmdSetShading,
  readParagraphCmdSetSpaceAfter: () => readParagraphCmdSetSpaceAfter,
  readParagraphCmdSetSpaceBefore: () => readParagraphCmdSetSpaceBefore,
  readParagraphCmdSetSpecialIndent: () => readParagraphCmdSetSpecialIndent,
  readParagraphCmdSetTabStops: () => readParagraphCmdSetTabStops,
  readPasteDefaults: () => readPasteDefaults,
  readPasteLayoutIn: () => readPasteLayoutIn,
  readPasteMode: () => readPasteMode,
  readPasteOptions: () => readPasteOptions,
  readPasteRange: () => readPasteRange,
  readPasteSpecialFormat: () => readPasteSpecialFormat,
  readPic3D: () => readPic3D,
  readPicBlipFx: () => readPicBlipFx,
  readPicColor: () => readPicColor,
  readPicEffects: () => readPicEffects,
  readPicGlow: () => readPicGlow,
  readPicLine: () => readPicLine,
  readPicPos: () => readPicPos,
  readPicReflection: () => readPicReflection,
  readPicShadow: () => readPicShadow,
  readPicWrapKind: () => readPicWrapKind,
  readPictureCmd: () => readPictureCmd,
  readPictureCmdAlign: () => readPictureCmdAlign,
  readPictureCmdArrange: () => readPictureCmdArrange,
  readPictureCmdChange: () => readPictureCmdChange,
  readPictureCmdCompress: () => readPictureCmdCompress,
  readPictureCmdCropFillFit: () => readPictureCmdCropFillFit,
  readPictureCmdCropToAspect: () => readPictureCmdCropToAspect,
  readPictureCmdCropToShape: () => readPictureCmdCropToShape,
  readPictureCmdFlip: () => readPictureCmdFlip,
  readPictureCmdInsert: () => readPictureCmdInsert,
  readPictureCmdReset: () => readPictureCmdReset,
  readPictureCmdRotate: () => readPictureCmdRotate,
  readPictureCmdSetAdjust: () => readPictureCmdSetAdjust,
  readPictureCmdSetAlignTo: () => readPictureCmdSetAlignTo,
  readPictureCmdSetAltText: () => readPictureCmdSetAltText,
  readPictureCmdSetBorder: () => readPictureCmdSetBorder,
  readPictureCmdSetCrop: () => readPictureCmdSetCrop,
  readPictureCmdSetEffect: () => readPictureCmdSetEffect,
  readPictureCmdSetFormat: () => readPictureCmdSetFormat,
  readPictureCmdSetLayout: () => readPictureCmdSetLayout,
  readPictureCmdSetLockAnchor: () => readPictureCmdSetLockAnchor,
  readPictureCmdSetMoveWithText: () => readPictureCmdSetMoveWithText,
  readPictureCmdSetPosition: () => readPictureCmdSetPosition,
  readPictureCmdSetRecolor: () => readPictureCmdSetRecolor,
  readPictureCmdSetRotation: () => readPictureCmdSetRotation,
  readPictureCmdSetSize: () => readPictureCmdSetSize,
  readPictureCmdSetTransparency: () => readPictureCmdSetTransparency,
  readPictureCmdSetTransparentColor: () => readPictureCmdSetTransparentColor,
  readPictureCmdSetWrap: () => readPictureCmdSetWrap,
  readPictureFormat: () => readPictureFormat,
  readPolicyListKind: () => readPolicyListKind,
  readQAuthorColorOf: () => readQAuthorColorOf,
  readQBookmarks: () => readQBookmarks,
  readQCanonPos: () => readQCanonPos,
  readQCaptionNumbering: () => readQCaptionNumbering,
  readQCountMatches: () => readQCountMatches,
  readQCoverPages: () => readQCoverPages,
  readQCrossReferenceItems: () => readQCrossReferenceItems,
  readQCrossReferenceKinds: () => readQCrossReferenceKinds,
  readQDateTimeFormats: () => readQDateTimeFormats,
  readQFindQueryError: () => readQFindQueryError,
  readQHasBookmark: () => readQHasBookmark,
  readQHeaderFooterOptions: () => readQHeaderFooterOptions,
  readQHeaderFooterTemplates: () => readQHeaderFooterTemplates,
  readQHfPartOfRef: () => readQHfPartOfRef,
  readQNextCaptionNumber: () => readQNextCaptionNumber,
  readQNoteCount: () => readQNoteCount,
  readQNoteOptions: () => readQNoteOptions,
  readQNoteRefs: () => readQNoteRefs,
  readQPageNumberFormat: () => readQPageNumberFormat,
  readQParaPropsAt: () => readQParaPropsAt,
  readQParaRuns: () => readQParaRuns,
  readQPreviewFormula: () => readQPreviewFormula,
  readQRunPropsAt: () => readQRunPropsAt,
  readQSelectedObjectState: () => readQSelectedObjectState,
  readQStyleLook: () => readQStyleLook,
  readQWatermark: () => readQWatermark,
  readQWatermarkGalleryEntries: () => readQWatermarkGalleryEntries,
  readQWatermarkTexts: () => readQWatermarkTexts,
  readQuery: () => readQuery,
  readQueryAnswer: () => readQueryAnswer,
  readQueryError: () => readQueryError,
  readQueryOp: () => readQueryOp,
  readQueryResult: () => readQueryResult,
  readRecolorArg: () => readRecolorArg,
  readReferenceCmd: () => readReferenceCmd,
  readReferenceCmdAddCaptionLabel: () => readReferenceCmdAddCaptionLabel,
  readReferenceCmdApplyManualHyphenation: () => readReferenceCmdApplyManualHyphenation,
  readReferenceCmdDeleteCaptionLabel: () => readReferenceCmdDeleteCaptionLabel,
  readReferenceCmdInsertAlignmentTab: () => readReferenceCmdInsertAlignmentTab,
  readReferenceCmdInsertDateTime: () => readReferenceCmdInsertDateTime,
  readReferenceCmdInsertDocumentInfo: () => readReferenceCmdInsertDocumentInfo,
  readReferenceCmdInsertField: () => readReferenceCmdInsertField,
  readReferenceCmdInsertTableOfContents: () => readReferenceCmdInsertTableOfContents,
  readReferenceCmdInsertTocTemplate: () => readReferenceCmdInsertTocTemplate,
  readReferenceCmdMarkTocEntry: () => readReferenceCmdMarkTocEntry,
  readReferenceCmdSetAutoCaption: () => readReferenceCmdSetAutoCaption,
  readReferenceCmdSetCaptionNumbering: () => readReferenceCmdSetCaptionNumbering,
  readReferenceCmdSetTocLevel: () => readReferenceCmdSetTocLevel,
  readReferenceCmdUpdateFields: () => readReferenceCmdUpdateFields,
  readReferenceCmdUpdateToc: () => readReferenceCmdUpdateToc,
  readReplaceOutcome: () => readReplaceOutcome,
  readRevisionCmd: () => readRevisionCmd,
  readRevisionCmdAccept: () => readRevisionCmdAccept,
  readRevisionCmdAcceptAll: () => readRevisionCmdAcceptAll,
  readRevisionCmdAcceptAt: () => readRevisionCmdAcceptAt,
  readRevisionCmdReject: () => readRevisionCmdReject,
  readRevisionCmdRejectAll: () => readRevisionCmdRejectAll,
  readRevisionCmdRejectAt: () => readRevisionCmdRejectAt,
  readRevisionCmdSelectRevision: () => readRevisionCmdSelectRevision,
  readRevisionEntry: () => readRevisionEntry,
  readRevisionInfo: () => readRevisionInfo,
  readRevisionSpan: () => readRevisionSpan,
  readRevisionStory: () => readRevisionStory,
  readRichPick: () => readRichPick,
  readRot3: () => readRot3,
  readRowTab: () => readRowTab,
  readRunProps: () => readRunProps,
  readRunSpan: () => readRunSpan,
  readRunToggle: () => readRunToggle,
  readSaveResult: () => readSaveResult,
  readSdtKey: () => readSdtKey,
  readSearchLoc: () => readSearchLoc,
  readSearchLocBody: () => readSearchLocBody,
  readSearchLocCell: () => readSearchLocCell,
  readSearchResult: () => readSearchResult,
  readSectPr: () => readSectPr,
  readSectionApplyTo: () => readSectionApplyTo,
  readSectionBreak: () => readSectionBreak,
  readSectionCmd: () => readSectionCmd,
  readSectionCmdInsertSectionBreak: () => readSectionCmdInsertSectionBreak,
  readSectionCmdSetLineNumbering: () => readSectionCmdSetLineNumbering,
  readSectionCmdSetLineNumberingOptions: () => readSectionCmdSetLineNumberingOptions,
  readSectionCmdSetPageBorders: () => readSectionCmdSetPageBorders,
  readSectionCmdSetSectionStart: () => readSectionCmdSetSectionStart,
  readSectionCmdSetVerticalAlignment: () => readSectionCmdSetVerticalAlignment,
  readSectionType: () => readSectionType,
  readSelKey: () => readSelKey,
  readSelRect: () => readSelRect,
  readSelRects: () => readSelRects,
  readSelection: () => readSelection,
  readSessionOpen: () => readSessionOpen,
  readSettingsCmd: () => readSettingsCmd,
  readSettingsCmdSetAuthor: () => readSettingsCmdSetAuthor,
  readSettingsCmdSetLinkSchemes: () => readSettingsCmdSetLinkSchemes,
  readSettingsCmdSetMarkup: () => readSettingsCmdSetMarkup,
  readSettingsCmdSetPolicy: () => readSettingsCmdSetPolicy,
  readSettingsCmdSetProtected: () => readSettingsCmdSetProtected,
  readSettingsCmdSetReadView: () => readSettingsCmdSetReadView,
  readSettingsCmdSetTracking: () => readSettingsCmdSetTracking,
  readShadeColor: () => readShadeColor,
  readShadeColorTheme: () => readShadeColorTheme,
  readShadePattern: () => readShadePattern,
  readShapeFill: () => readShapeFill,
  readShapeFillPattern: () => readShapeFillPattern,
  readShapeFillPicture: () => readShapeFillPicture,
  readShellLine: () => readShellLine,
  readShellLines: () => readShellLines,
  readSizeRel: () => readSizeRel,
  readSnippet: () => readSnippet,
  readSortRequest: () => readSortRequest,
  readSortSeparator: () => readSortSeparator,
  readSortType: () => readSortType,
  readSourceKey: () => readSourceKey,
  readSpacingArg: () => readSpacingArg,
  readSpanProps: () => readSpanProps,
  readSpecialFormats: () => readSpecialFormats,
  readSpecialIndent: () => readSpecialIndent,
  readStoryKey: () => readStoryKey,
  readStoryLoc: () => readStoryLoc,
  readStoryLocNote: () => readStoryLocNote,
  readStyleCmd: () => readStyleCmd,
  readStyleCmdApplyStyle: () => readStyleCmdApplyStyle,
  readStyleCmdCreateStyle: () => readStyleCmdCreateStyle,
  readStyleCmdDeleteStyle: () => readStyleCmdDeleteStyle,
  readStyleCmdModifyStyle: () => readStyleCmdModifyStyle,
  readStyleCmdRenameStyle: () => readStyleCmdRenameStyle,
  readStyleCmdSetDefaultFont: () => readStyleCmdSetDefaultFont,
  readStyleCmdSetStyleInGallery: () => readStyleCmdSetStyleInGallery,
  readStyleCmdUpdateStyleFromSelection: () => readStyleCmdUpdateStyleFromSelection,
  readStyleFormat: () => readStyleFormat,
  readStyleListItem: () => readStyleListItem,
  readStyleLookW: () => readStyleLookW,
  readStyleOptions: () => readStyleOptions,
  readTabOnly: () => readTabOnly,
  readTabStopInfo: () => readTabStopInfo,
  readTableCmd: () => readTableCmd,
  readTableCmdAutoFitTable: () => readTableCmdAutoFitTable,
  readTableCmdConvertTableToText: () => readTableCmdConvertTableToText,
  readTableCmdConvertTextToTable: () => readTableCmdConvertTextToTable,
  readTableCmdDeleteCells: () => readTableCmdDeleteCells,
  readTableCmdDistributeRows: () => readTableCmdDistributeRows,
  readTableCmdInsertCells: () => readTableCmdInsertCells,
  readTableCmdInsertFormula: () => readTableCmdInsertFormula,
  readTableCmdInsertTable: () => readTableCmdInsertTable,
  readTableCmdMoveTableRow: () => readTableCmdMoveTableRow,
  readTableCmdResizeTableColumn: () => readTableCmdResizeTableColumn,
  readTableCmdResizeTableRow: () => readTableCmdResizeTableRow,
  readTableCmdSaveTableStyle: () => readTableCmdSaveTableStyle,
  readTableCmdSetCellAlignment: () => readTableCmdSetCellAlignment,
  readTableCmdSetCellBorders: () => readTableCmdSetCellBorders,
  readTableCmdSetCellShading: () => readTableCmdSetCellShading,
  readTableCmdSetColumnWidth: () => readTableCmdSetColumnWidth,
  readTableCmdSetRowHeight: () => readTableCmdSetRowHeight,
  readTableCmdSetTableBorderSides: () => readTableCmdSetTableBorderSides,
  readTableCmdSetTableCellMargins: () => readTableCmdSetTableCellMargins,
  readTableCmdSetTableProperties: () => readTableCmdSetTableProperties,
  readTableCmdSetTableSelection: () => readTableCmdSetTableSelection,
  readTableCmdSetTableStyle: () => readTableCmdSetTableStyle,
  readTableCmdSetTextDirection: () => readTableCmdSetTextDirection,
  readTableCmdSplitCell: () => readTableCmdSplitCell,
  readTableCmdTableSelArrow: () => readTableCmdTableSelArrow,
  readTableCmdTableSelDelete: () => readTableCmdTableSelDelete,
  readTableLayoutIn: () => readTableLayoutIn,
  readTableOfContentsOptions: () => readTableOfContentsOptions,
  readTableOfFiguresOptions: () => readTableOfFiguresOptions,
  readTablePropertiesInput: () => readTablePropertiesInput,
  readTableSel: () => readTableSel,
  readTableTab: () => readTableTab,
  readTblpPr: () => readTblpPr,
  readTextCmd: () => readTextCmd,
  readTextCmdSetSelection: () => readTextCmdSetSelection,
  readTextCmdType: () => readTextCmdType,
  readTextEffects: () => readTextEffects,
  readTextLayoutCmd: () => readTextLayoutCmd,
  readTextLayoutCmdSetDefaultTabStop: () => readTextLayoutCmdSetDefaultTabStop,
  readTextLayoutCmdSetHyphenation: () => readTextLayoutCmdSetHyphenation,
  readTextLayoutCmdSetHyphenationOptions: () => readTextLayoutCmdSetHyphenationOptions,
  readTextSeparator: () => readTextSeparator,
  readTextState: () => readTextState,
  readTextboxOptions: () => readTextboxOptions,
  readThemeColorAttrs: () => readThemeColorAttrs,
  readThemeColorRef: () => readThemeColorRef,
  readTocFormat: () => readTocFormat,
  readTocMode: () => readTocMode,
  readTocStyle: () => readTocStyle,
  readTocTemplateId: () => readTocTemplateId,
  readTofFormat: () => readTofFormat,
  readTupBoolF64: () => readTupBoolF64,
  readTupF64Bool: () => readTupF64Bool,
  readTupF64F64: () => readTupF64F64,
  readTupF64Utf16: () => readTupF64Utf16,
  readTupHfKindHfSlot: () => readTupHfKindHfSlot,
  readTupI32I32: () => readTupI32I32,
  readTupI32SortTypeBool: () => readTupI32SortTypeBool,
  readTupListPolicyListKindOptF64: () => readTupListPolicyListKindOptF64,
  readTupParaBorderSideOptBorderSpec: () => readTupParaBorderSideOptBorderSpec,
  readTupPasteModeOptListPasteMode: () => readTupPasteModeOptListPasteMode,
  readTupPicColorPicColor: () => readTupPicColorPicColor,
  readTupSearchLocU32U32: () => readTupSearchLocU32U32,
  readTupTocTemplateIdUtf16: () => readTupTocTemplateIdUtf16,
  readTupU32CellHop: () => readTupU32CellHop,
  readTupUtf16CaptionNumbering: () => readTupUtf16CaptionNumbering,
  readTupUtf16CaptionPosition: () => readTupUtf16CaptionPosition,
  readTupUtf16F64: () => readTupUtf16F64,
  readTupUtf16OptBorderSpec: () => readTupUtf16OptBorderSpec,
  readTupUtf16OptFillRect: () => readTupUtf16OptFillRect,
  readTupUtf16Utf16: () => readTupUtf16Utf16,
  readTupWatermarkInfoOptBytes: () => readTupWatermarkInfoOptBytes,
  readUiLang: () => readUiLang,
  readVertKind: () => readVertKind,
  readVerticalAlignment: () => readVerticalAlignment,
  readWatermarkArg: () => readWatermarkArg,
  readWatermarkArgPicture: () => readWatermarkArgPicture,
  readWatermarkArgText: () => readWatermarkArgText,
  readWatermarkBox: () => readWatermarkBox,
  readWatermarkGalleryEntry: () => readWatermarkGalleryEntry,
  readWatermarkGalleryItem: () => readWatermarkGalleryItem,
  readWatermarkInfo: () => readWatermarkInfo,
  readWatermarkLayout: () => readWatermarkLayout,
  readWatermarkPictureInfo: () => readWatermarkPictureInfo,
  readWatermarkPictureSpec: () => readWatermarkPictureSpec,
  readWatermarkTextInfo: () => readWatermarkTextInfo,
  readWatermarkTextSpec: () => readWatermarkTextSpec,
  readWidthSpec: () => readWidthSpec,
  readWithin: () => readWithin,
  readWrapPolygon: () => readWrapPolygon,
  tableLens: () => tableLens,
  writeA14Props: () => writeA14Props,
  writeAAutoCaption: () => writeAAutoCaption,
  writeACaptionTarget: () => writeACaptionTarget,
  writeAEditingNote: () => writeAEditingNote,
  writeAFindQueryError: () => writeAFindQueryError,
  writeAFloatSelection: () => writeAFloatSelection,
  writeAHfPartOfRef: () => writeAHfPartOfRef,
  writeALastPasteRange: () => writeALastPasteRange,
  writeALinkSourceName: () => writeALinkSourceName,
  writeAManualHyphenationFrom: () => writeAManualHyphenationFrom,
  writeAManualHyphenationState: () => writeAManualHyphenationState,
  writeANavigationResult: () => writeANavigationResult,
  writeAPasteSpecialFormats: () => writeAPasteSpecialFormats,
  writeAPreviewFormula: () => writeAPreviewFormula,
  writeARefSeed: () => writeARefSeed,
  writeAReferencesResult: () => writeAReferencesResult,
  writeASelectedObjectState: () => writeASelectedObjectState,
  writeAStyleLook: () => writeAStyleLook,
  writeATableOfContentsOptions: () => writeATableOfContentsOptions,
  writeATableOfFiguresOptions: () => writeATableOfFiguresOptions,
  writeATableSelection: () => writeATableSelection,
  writeAWatermark: () => writeAWatermark,
  writeAdjustArg: () => writeAdjustArg,
  writeAlignKind: () => writeAlignKind,
  writeApplyTo: () => writeApplyTo,
  writeArrangeOp: () => writeArrangeOp,
  writeAutoCaption: () => writeAutoCaption,
  writeAutoCaptionCfg: () => writeAutoCaptionCfg,
  writeAutoFit: () => writeAutoFit,
  writeAutoFitMode: () => writeAutoFitMode,
  writeBalloons: () => writeBalloons,
  writeBevel: () => writeBevel,
  writeBlipLum: () => writeBlipLum,
  writeBlockSdt: () => writeBlockSdt,
  writeBookmarkCmd: () => writeBookmarkCmd,
  writeBookmarkCmdDelete: () => writeBookmarkCmdDelete,
  writeBookmarkCmdInsert: () => writeBookmarkCmdInsert,
  writeBookmarkCmdSetLink: () => writeBookmarkCmdSetLink,
  writeBookmarkInfo: () => writeBookmarkInfo,
  writeBorderEdge: () => writeBorderEdge,
  writeBorderKind: () => writeBorderKind,
  writeBorderPreset: () => writeBorderPreset,
  writeBorderSpec: () => writeBorderSpec,
  writeCamera: () => writeCamera,
  writeCaptionChapter: () => writeCaptionChapter,
  writeCaptionFormat: () => writeCaptionFormat,
  writeCaptionLabelInfo: () => writeCaptionLabelInfo,
  writeCaptionNumbering: () => writeCaptionNumbering,
  writeCaptionOptions: () => writeCaptionOptions,
  writeCaptionPosition: () => writeCaptionPosition,
  writeCaptionSettings: () => writeCaptionSettings,
  writeCaptionTarget: () => writeCaptionTarget,
  writeCaret: () => writeCaret,
  writeCaseMode: () => writeCaseMode,
  writeCellHop: () => writeCellHop,
  writeCellRect: () => writeCellRect,
  writeCellStep: () => writeCellStep,
  writeCellTab: () => writeCellTab,
  writeCellsPasteMode: () => writeCellsPasteMode,
  writeChBool: () => writeChBool,
  writeChF64: () => writeChF64,
  writeChUtf16: () => writeChUtf16,
  writeChangeSet: () => writeChangeSet,
  writeChapterSeparator: () => writeChapterSeparator,
  writeCharacterFormat: () => writeCharacterFormat,
  writeClipImage: () => writeClipImage,
  writeClipItem: () => writeClipItem,
  writeClipItems: () => writeClipItems,
  writeClipboardCmd: () => writeClipboardCmd,
  writeClipboardCmdAddLinkSource: () => writeClipboardCmdAddLinkSource,
  writeClipboardCmdPaste: () => writeClipboardCmdPaste,
  writeClipboardCmdPasteAllClipboardItems: () => writeClipboardCmdPasteAllClipboardItems,
  writeClipboardCmdPasteCells: () => writeClipboardCmdPasteCells,
  writeClipboardCmdPasteClipboardItem: () => writeClipboardCmdPasteClipboardItem,
  writeClipboardCmdPasteData: () => writeClipboardCmdPasteData,
  writeClipboardCmdPasteLinkWith: () => writeClipboardCmdPasteLinkWith,
  writeClipboardCmdPasteSpecial: () => writeClipboardCmdPasteSpecial,
  writeClipboardCmdPasteText: () => writeClipboardCmdPasteText,
  writeClipboardCmdRemoveClipboardItem: () => writeClipboardCmdRemoveClipboardItem,
  writeClipboardCmdRepaste: () => writeClipboardCmdRepaste,
  writeClipboardCmdSetDocumentPath: () => writeClipboardCmdSetDocumentPath,
  writeClipboardCmdSetInlineTypes: () => writeClipboardCmdSetInlineTypes,
  writeClipboardCmdSetPasteDefaults: () => writeClipboardCmdSetPasteDefaults,
  writeClrChange: () => writeClrChange,
  writeColWidth: () => writeColWidth,
  writeColorArg: () => writeColorArg,
  writeCols: () => writeCols,
  writeColumnPreset: () => writeColumnPreset,
  writeColumnSpec: () => writeColumnSpec,
  writeColumnsArg: () => writeColumnsArg,
  writeColumnsArgSpec: () => writeColumnsArgSpec,
  writeCommand: () => writeCommand,
  writeCommandError: () => writeCommandError,
  writeCommandStoryChange: () => writeCommandStoryChange,
  writeCommentCmd: () => writeCommentCmd,
  writeCommentCmdAdd: () => writeCommentCmdAdd,
  writeCommentCmdRemove: () => writeCommentCmdRemove,
  writeComplete: () => writeComplete,
  writeContextCmd: () => writeContextCmd,
  writeContextCmdEnterCell: () => writeContextCmdEnterCell,
  writeContextCmdEnterHeaderFooter: () => writeContextCmdEnterHeaderFooter,
  writeContextCmdEnterNote: () => writeContextCmdEnterNote,
  writeContextCmdEnterTextbox: () => writeContextCmdEnterTextbox,
  writeContextCmdEnterTextboxAt: () => writeContextCmdEnterTextboxAt,
  writeConvertMode: () => writeConvertMode,
  writeCreateStyleSpec: () => writeCreateStyleSpec,
  writeCrossRefItem: () => writeCrossRefItem,
  writeCrossRefKind: () => writeCrossRefKind,
  writeCrossRefOptions: () => writeCrossRefOptions,
  writeCrossRefType: () => writeCrossRefType,
  writeDateParts: () => writeDateParts,
  writeDefaultFont: () => writeDefaultFont,
  writeDeleteCellsShift: () => writeDeleteCellsShift,
  writeDirection: () => writeDirection,
  writeDist: () => writeDist,
  writeDocInfoKind: () => writeDocInfoKind,
  writeDocPosition: () => writeDocPosition,
  writeDocPr: () => writeDocPr,
  writeDocRange: () => writeDocRange,
  writeDocumentComment: () => writeDocumentComment,
  writeDrawingCmd: () => writeDrawingCmd,
  writeDrawingCmdAlignObjects: () => writeDrawingCmdAlignObjects,
  writeDrawingCmdChangeShape: () => writeDrawingCmdChangeShape,
  writeDrawingCmdCreateDrawnTextbox: () => writeDrawingCmdCreateDrawnTextbox,
  writeDrawingCmdEditSelectedTextbox: () => writeDrawingCmdEditSelectedTextbox,
  writeDrawingCmdInsertTextbox: () => writeDrawingCmdInsertTextbox,
  writeDrawingCmdLinkTextboxTo: () => writeDrawingCmdLinkTextboxTo,
  writeDrawingCmdPlaceAt: () => writeDrawingCmdPlaceAt,
  writeDrawingCmdRenamePaneItem: () => writeDrawingCmdRenamePaneItem,
  writeDrawingCmdSelectInline: () => writeDrawingCmdSelectInline,
  writeDrawingCmdSelectObject: () => writeDrawingCmdSelectObject,
  writeDrawingCmdSelectPaneItem: () => writeDrawingCmdSelectPaneItem,
  writeDrawingCmdSelectPaneItems: () => writeDrawingCmdSelectPaneItems,
  writeDrawingCmdSetPaneItemHidden: () => writeDrawingCmdSetPaneItemHidden,
  writeDrawingCmdSetShapeEffect: () => writeDrawingCmdSetShapeEffect,
  writeDrawingCmdSetShapeFill: () => writeDrawingCmdSetShapeFill,
  writeDrawingCmdSetShapeFormat: () => writeDrawingCmdSetShapeFormat,
  writeDrawingCmdSetShapeOutline: () => writeDrawingCmdSetShapeOutline,
  writeDrawingCmdSetShapePictureFill: () => writeDrawingCmdSetShapePictureFill,
  writeDrawingCmdSetShapeStyle: () => writeDrawingCmdSetShapeStyle,
  writeDrawingCmdSetTextboxOptions: () => writeDrawingCmdSetTextboxOptions,
  writeEffectKind: () => writeEffectKind,
  writeEmbeddingPatch: () => writeEmbeddingPatch,
  writeEmbeddingSettings: () => writeEmbeddingSettings,
  writeEvent: () => writeEvent,
  writeEventBlocked: () => writeEventBlocked,
  writeEventCellMode: () => writeEventCellMode,
  writeEventCustomInlineInserted: () => writeEventCustomInlineInserted,
  writeEventDirtyChange: () => writeEventDirtyChange,
  writeEventFontEmbedding: () => writeEventFontEmbedding,
  writeEventHfMode: () => writeEventHfMode,
  writeEventInput: () => writeEventInput,
  writeEventNoteMode: () => writeEventNoteMode,
  writeEventProtected: () => writeEventProtected,
  writeEventSortError: () => writeEventSortError,
  writeEventTbMode: () => writeEventTbMode,
  writeEventTrackChanges: () => writeEventTrackChanges,
  writeExec: () => writeExec,
  writeExecOp: () => writeExecOp,
  writeExecOutcome: () => writeExecOutcome,
  writeExecResult: () => writeExecResult,
  writeF10Result: () => writeF10Result,
  writeF9Result: () => writeF9Result,
  writeFaceAnswer: () => writeFaceAnswer,
  writeFaceRequest: () => writeFaceRequest,
  writeFieldKind: () => writeFieldKind,
  writeFieldScopeSel: () => writeFieldScopeSel,
  writeFillRect: () => writeFillRect,
  writeFillTile: () => writeFillTile,
  writeFindCmd: () => writeFindCmd,
  writeFindCmdFindNext: () => writeFindCmdFindNext,
  writeFindCmdGoTo: () => writeFindCmdGoTo,
  writeFindCmdGoToBookmark: () => writeFindCmdGoToBookmark,
  writeFindCmdGoToComment: () => writeFindCmdGoToComment,
  writeFindCmdHighlightMatches: () => writeFindCmdHighlightMatches,
  writeFindCmdReplaceAll: () => writeFindCmdReplaceAll,
  writeFindCmdReplaceMatch: () => writeFindCmdReplaceMatch,
  writeFindCmdSelectAllMatches: () => writeFindCmdSelectAllMatches,
  writeFindFormat: () => writeFindFormat,
  writeFindOptions: () => writeFindOptions,
  writeFindOutcome: () => writeFindOutcome,
  writeFindQuery: () => writeFindQuery,
  writeFlag: () => writeFlag,
  writeFlowArgs: () => writeFlowArgs,
  writeFontFaces: () => writeFontFaces,
  writeFontFormat: () => writeFontFormat,
  writeFontRequests: () => writeFontRequests,
  writeFontUse: () => writeFontUse,
  writeFontVariant: () => writeFontVariant,
  writeFormatArg: () => writeFormatArg,
  writeFormatCmd: () => writeFormatCmd,
  writeFormatCmdApplyTextEffectPreset: () => writeFormatCmdApplyTextEffectPreset,
  writeFormatCmdChangeCase: () => writeFormatCmdChangeCase,
  writeFormatCmdGrowFont: () => writeFormatCmdGrowFont,
  writeFormatCmdSetCharSpacing: () => writeFormatCmdSetCharSpacing,
  writeFormatCmdSetColor: () => writeFormatCmdSetColor,
  writeFormatCmdSetFontFamily: () => writeFormatCmdSetFontFamily,
  writeFormatCmdSetFontFormat: () => writeFormatCmdSetFontFormat,
  writeFormatCmdSetFontSize: () => writeFormatCmdSetFontSize,
  writeFormatCmdSetHighlight: () => writeFormatCmdSetHighlight,
  writeFormatCmdSetOpenType: () => writeFormatCmdSetOpenType,
  writeFormatCmdSetTextEffects: () => writeFormatCmdSetTextEffects,
  writeFormatCmdSetTextGradient: () => writeFormatCmdSetTextGradient,
  writeFormatCmdSetUnderline: () => writeFormatCmdSetUnderline,
  writeFormatCmdSetUnderlineColor: () => writeFormatCmdSetUnderlineColor,
  writeFormatCmdToggleRunProp: () => writeFormatCmdToggleRunProp,
  writeFormatCmdToggleUnderline: () => writeFormatCmdToggleUnderline,
  writeFormatCmdToggleVertAlign: () => writeFormatCmdToggleVertAlign,
  writeFormattingPolicy: () => writeFormattingPolicy,
  writeFxColor: () => writeFxColor,
  writeFxFill: () => writeFxFill,
  writeFxGlow: () => writeFxGlow,
  writeFxGradStop: () => writeFxGradStop,
  writeFxLin: () => writeFxLin,
  writeFxOutline: () => writeFxOutline,
  writeFxPart: () => writeFxPart,
  writeFxPath: () => writeFxPath,
  writeFxReflection: () => writeFxReflection,
  writeFxShadow: () => writeFxShadow,
  writeGalleryBox: () => writeGalleryBox,
  writeGoToWhat: () => writeGoToWhat,
  writeGradientArg: () => writeGradientArg,
  writeGradientFill: () => writeGradientFill,
  writeGradientStop: () => writeGradientStop,
  writeGradientStyle: () => writeGradientStyle,
  writeHeaderFooterCmd: () => writeHeaderFooterCmd,
  writeHeaderFooterCmdCreateHeaderFooterPart: () => writeHeaderFooterCmdCreateHeaderFooterPart,
  writeHeaderFooterCmdInsertTemplate: () => writeHeaderFooterCmdInsertTemplate,
  writeHeaderFooterCmdRemoveHeaderFooter: () => writeHeaderFooterCmdRemoveHeaderFooter,
  writeHeaderFooterCmdRemovePageNumbers: () => writeHeaderFooterCmdRemovePageNumbers,
  writeHeaderFooterCmdSetDifferentFirstPage: () => writeHeaderFooterCmdSetDifferentFirstPage,
  writeHeaderFooterCmdSetDifferentOddEven: () => writeHeaderFooterCmdSetDifferentOddEven,
  writeHeaderFooterCmdSetHeaderFooterDistance: () => writeHeaderFooterCmdSetHeaderFooterDistance,
  writeHeaderFooterCmdSetLinkToPrevious: () => writeHeaderFooterCmdSetLinkToPrevious,
  writeHeaderFooterCmdSetPageNumberFormat: () => writeHeaderFooterCmdSetPageNumberFormat,
  writeHeaderFooterOptions: () => writeHeaderFooterOptions,
  writeHeadingInfo: () => writeHeadingInfo,
  writeHeadingWhere: () => writeHeadingWhere,
  writeHfAt: () => writeHfAt,
  writeHfEnter: () => writeHfEnter,
  writeHfGallery: () => writeHfGallery,
  writeHfKind: () => writeHfKind,
  writeHfReenter: () => writeHfReenter,
  writeHfReenterCreate: () => writeHfReenterCreate,
  writeHfRefEdit: () => writeHfRefEdit,
  writeHfSlot: () => writeHfSlot,
  writeHit: () => writeHit,
  writeHyperlinkOptions: () => writeHyperlinkOptions,
  writeHyphenationInfo: () => writeHyphenationInfo,
  writeHyphenationPatch: () => writeHyphenationPatch,
  writeHyphenationSettings: () => writeHyphenationSettings,
  writeIndentInfo: () => writeIndentInfo,
  writeIndentPatch: () => writeIndentPatch,
  writeIndentation: () => writeIndentation,
  writeInsertCellsShift: () => writeInsertCellsShift,
  writeJob: () => writeJob,
  writeJobDecodeImage: () => writeJobDecodeImage,
  writeJobEncodeImage: () => writeJobEncodeImage,
  writeJobList: () => writeJobList,
  writeJobReadClipboard: () => writeJobReadClipboard,
  writeJobRenderClip: () => writeJobRenderClip,
  writeJobResult: () => writeJobResult,
  writeJobResultClipboard: () => writeJobResultClipboard,
  writeJobResultImage: () => writeJobResultImage,
  writeJobResultRendered: () => writeJobResultRendered,
  writeLayoutArgs: () => writeLayoutArgs,
  writeLayoutError: () => writeLayoutError,
  writeLayoutErrorKind: () => writeLayoutErrorKind,
  writeLayoutInput: () => writeLayoutInput,
  writeLayoutPos: () => writeLayoutPos,
  writeLightRig: () => writeLightRig,
  writeLineNumberMode: () => writeLineNumberMode,
  writeLineNumbering: () => writeLineNumbering,
  writeLineNumberingOptions: () => writeLineNumberingOptions,
  writeLineRestart: () => writeLineRestart,
  writeListCmd: () => writeListCmd,
  writeListCmdApplyListLevels: () => writeListCmdApplyListLevels,
  writeListCmdApplyListLibrary: () => writeListCmdApplyListLibrary,
  writeListCmdApplyListStyle: () => writeListCmdApplyListStyle,
  writeListCmdApplyMultilevelLibrary: () => writeListCmdApplyMultilevelLibrary,
  writeListCmdChangeListLevel: () => writeListCmdChangeListLevel,
  writeListCmdCreateListStyle: () => writeListCmdCreateListStyle,
  writeListCmdDefineListLevel: () => writeListCmdDefineListLevel,
  writeListCmdDefineMultilevelList: () => writeListCmdDefineMultilevelList,
  writeListCmdModifyListStyle: () => writeListCmdModifyListStyle,
  writeListCmdRestartNumbering: () => writeListCmdRestartNumbering,
  writeListCmdSetListLevel: () => writeListCmdSetListLevel,
  writeListCmdSetNumberingValue: () => writeListCmdSetNumberingValue,
  writeListCmdToggleList: () => writeListCmdToggleList,
  writeListLevelFormat: () => writeListLevelFormat,
  writeListLevelSpec: () => writeListLevelSpec,
  writeListPasteMode: () => writeListPasteMode,
  writeLocalNow: () => writeLocalNow,
  writeLtrb: () => writeLtrb,
  writeManualHyphState: () => writeManualHyphState,
  writeManualHyphWord: () => writeManualHyphWord,
  writeManualHyphenation: () => writeManualHyphenation,
  writeMarginPreset: () => writeMarginPreset,
  writeMarginsIn: () => writeMarginsIn,
  writeMarkStory: () => writeMarkStory,
  writeMarkupMode: () => writeMarkupMode,
  writeMarkupOptions: () => writeMarkupOptions,
  writeMarkupPatch: () => writeMarkupPatch,
  writeModifyStyleSpec: () => writeModifyStyleSpec,
  writeNavigationCmd: () => writeNavigationCmd,
  writeNavigationCmdDeleteHeading: () => writeNavigationCmdDeleteHeading,
  writeNavigationCmdDemoteHeading: () => writeNavigationCmdDemoteHeading,
  writeNavigationCmdGoToHeading: () => writeNavigationCmdGoToHeading,
  writeNavigationCmdGoToSearchResult: () => writeNavigationCmdGoToSearchResult,
  writeNavigationCmdInsertHeading: () => writeNavigationCmdInsertHeading,
  writeNavigationCmdMoveHeading: () => writeNavigationCmdMoveHeading,
  writeNavigationCmdPromoteHeading: () => writeNavigationCmdPromoteHeading,
  writeNavigationCmdSearch: () => writeNavigationCmdSearch,
  writeNavigationCmdSelectHeading: () => writeNavigationCmdSelectHeading,
  writeNavigationCmdSetSelectionRanges: () => writeNavigationCmdSetSelectionRanges,
  writeNoteCmd: () => writeNoteCmd,
  writeNoteCmdConvert: () => writeNoteCmdConvert,
  writeNoteCmdGoToRef: () => writeNoteCmdGoToRef,
  writeNoteCmdInsert: () => writeNoteCmdInsert,
  writeNoteCmdNext: () => writeNoteCmdNext,
  writeNoteCmdOpen: () => writeNoteCmdOpen,
  writeNoteCmdSetOptions: () => writeNoteCmdSetOptions,
  writeNoteCmdShow: () => writeNoteCmdShow,
  writeNoteOptions: () => writeNoteOptions,
  writeNoteOptionsPatch: () => writeNoteOptionsPatch,
  writeNoteProps: () => writeNoteProps,
  writeNoteRefLoc: () => writeNoteRefLoc,
  writeNoteScope: () => writeNoteScope,
  writeNullableBoxPageBorders: () => writeNullableBoxPageBorders,
  writeNullableBoxPicLine: () => writeNullableBoxPicLine,
  writeNullableF64: () => writeNullableF64,
  writeNullablePic3D: () => writeNullablePic3D,
  writeNullablePicColor: () => writeNullablePicColor,
  writeNullablePicGlow: () => writeNullablePicGlow,
  writeNullablePicLine: () => writeNullablePicLine,
  writeNullablePicReflection: () => writeNullablePicReflection,
  writeNullablePicShadow: () => writeNullablePicShadow,
  writeNumberingProps: () => writeNumberingProps,
  writeObjFacts: () => writeObjFacts,
  writeObjFrame: () => writeObjFrame,
  writeObjRect: () => writeObjRect,
  writeObjectState: () => writeObjectState,
  writeOleArg: () => writeOleArg,
  writeOpenTypeProps: () => writeOpenTypeProps,
  writeOptBool: () => writeOptBool,
  writeOptColorArg: () => writeOptColorArg,
  writeOptF64: () => writeOptF64,
  writeOptFxFill: () => writeOptFxFill,
  writeOptFxGlow: () => writeOptFxGlow,
  writeOptFxOutline: () => writeOptFxOutline,
  writeOptFxReflection: () => writeOptFxReflection,
  writeOptFxShadow: () => writeOptFxShadow,
  writeOptListf64: () => writeOptListf64,
  writeOptListutf16: () => writeOptListutf16,
  writeOptManualHyphenation: () => writeOptManualHyphenation,
  writeOptMarginsIn: () => writeOptMarginsIn,
  writeOptTupF64Utf16: () => writeOptTupF64Utf16,
  writeOptTupUtf16F64: () => writeOptTupUtf16F64,
  writeOptUtf16: () => writeOptUtf16,
  writeOptWidthSpec: () => writeOptWidthSpec,
  writeOrientation: () => writeOrientation,
  writeOtPart: () => writeOtPart,
  writePageBorders: () => writePageBorders,
  writePageCmd: () => writePageCmd,
  writePageCmdInsertCoverPage: () => writePageCmdInsertCoverPage,
  writePageCmdRemoveWatermark: () => writePageCmdRemoveWatermark,
  writePageCmdSetPageColor: () => writePageCmdSetPageColor,
  writePageCmdSetPageFill: () => writePageCmdSetPageFill,
  writePageCmdSetWatermark: () => writePageCmdSetWatermark,
  writePageFillInput: () => writePageFillInput,
  writePageFillInputGradientOne: () => writePageFillInputGradientOne,
  writePageFillInputGradientPreset: () => writePageFillInputGradientPreset,
  writePageFillInputGradientTwo: () => writePageFillInputGradientTwo,
  writePageFillInputPattern: () => writePageFillInputPattern,
  writePageFillInputPicture: () => writePageFillInputPicture,
  writePageLang: () => writePageLang,
  writePageNumberFormat: () => writePageNumberFormat,
  writePageNumberFormatPatch: () => writePageNumberFormatPatch,
  writePageSetup: () => writePageSetup,
  writePageSize: () => writePageSize,
  writePaneItem: () => writePaneItem,
  writePaneKind: () => writePaneKind,
  writeParaBorderSide: () => writeParaBorderSide,
  writeParaProps: () => writeParaProps,
  writeParaTabStop: () => writeParaTabStop,
  writeParagraphBorders: () => writeParagraphBorders,
  writeParagraphCmd: () => writeParagraphCmd,
  writeParagraphCmdIndent: () => writeParagraphCmdIndent,
  writeParagraphCmdParagraphBorderPreset: () => writeParagraphCmdParagraphBorderPreset,
  writeParagraphCmdSetAlignment: () => writeParagraphCmdSetAlignment,
  writeParagraphCmdSetIndentRight: () => writeParagraphCmdSetIndentRight,
  writeParagraphCmdSetLineSpacing: () => writeParagraphCmdSetLineSpacing,
  writeParagraphCmdSetParagraphBorders: () => writeParagraphCmdSetParagraphBorders,
  writeParagraphCmdSetParagraphFlow: () => writeParagraphCmdSetParagraphFlow,
  writeParagraphCmdSetParagraphIndents: () => writeParagraphCmdSetParagraphIndents,
  writeParagraphCmdSetParagraphLayout: () => writeParagraphCmdSetParagraphLayout,
  writeParagraphCmdSetShading: () => writeParagraphCmdSetShading,
  writeParagraphCmdSetSpaceAfter: () => writeParagraphCmdSetSpaceAfter,
  writeParagraphCmdSetSpaceBefore: () => writeParagraphCmdSetSpaceBefore,
  writeParagraphCmdSetSpecialIndent: () => writeParagraphCmdSetSpecialIndent,
  writeParagraphCmdSetTabStops: () => writeParagraphCmdSetTabStops,
  writePasteDefaults: () => writePasteDefaults,
  writePasteLayoutIn: () => writePasteLayoutIn,
  writePasteMode: () => writePasteMode,
  writePasteOptions: () => writePasteOptions,
  writePasteRange: () => writePasteRange,
  writePasteSpecialFormat: () => writePasteSpecialFormat,
  writePic3D: () => writePic3D,
  writePicBlipFx: () => writePicBlipFx,
  writePicColor: () => writePicColor,
  writePicEffects: () => writePicEffects,
  writePicGlow: () => writePicGlow,
  writePicLine: () => writePicLine,
  writePicPos: () => writePicPos,
  writePicReflection: () => writePicReflection,
  writePicShadow: () => writePicShadow,
  writePicWrapKind: () => writePicWrapKind,
  writePictureCmd: () => writePictureCmd,
  writePictureCmdAlign: () => writePictureCmdAlign,
  writePictureCmdArrange: () => writePictureCmdArrange,
  writePictureCmdChange: () => writePictureCmdChange,
  writePictureCmdCompress: () => writePictureCmdCompress,
  writePictureCmdCropFillFit: () => writePictureCmdCropFillFit,
  writePictureCmdCropToAspect: () => writePictureCmdCropToAspect,
  writePictureCmdCropToShape: () => writePictureCmdCropToShape,
  writePictureCmdFlip: () => writePictureCmdFlip,
  writePictureCmdInsert: () => writePictureCmdInsert,
  writePictureCmdReset: () => writePictureCmdReset,
  writePictureCmdRotate: () => writePictureCmdRotate,
  writePictureCmdSetAdjust: () => writePictureCmdSetAdjust,
  writePictureCmdSetAlignTo: () => writePictureCmdSetAlignTo,
  writePictureCmdSetAltText: () => writePictureCmdSetAltText,
  writePictureCmdSetBorder: () => writePictureCmdSetBorder,
  writePictureCmdSetCrop: () => writePictureCmdSetCrop,
  writePictureCmdSetEffect: () => writePictureCmdSetEffect,
  writePictureCmdSetFormat: () => writePictureCmdSetFormat,
  writePictureCmdSetLayout: () => writePictureCmdSetLayout,
  writePictureCmdSetLockAnchor: () => writePictureCmdSetLockAnchor,
  writePictureCmdSetMoveWithText: () => writePictureCmdSetMoveWithText,
  writePictureCmdSetPosition: () => writePictureCmdSetPosition,
  writePictureCmdSetRecolor: () => writePictureCmdSetRecolor,
  writePictureCmdSetRotation: () => writePictureCmdSetRotation,
  writePictureCmdSetSize: () => writePictureCmdSetSize,
  writePictureCmdSetTransparency: () => writePictureCmdSetTransparency,
  writePictureCmdSetTransparentColor: () => writePictureCmdSetTransparentColor,
  writePictureCmdSetWrap: () => writePictureCmdSetWrap,
  writePictureFormat: () => writePictureFormat,
  writePolicyListKind: () => writePolicyListKind,
  writeQAuthorColorOf: () => writeQAuthorColorOf,
  writeQBookmarks: () => writeQBookmarks,
  writeQCanonPos: () => writeQCanonPos,
  writeQCaptionNumbering: () => writeQCaptionNumbering,
  writeQCountMatches: () => writeQCountMatches,
  writeQCoverPages: () => writeQCoverPages,
  writeQCrossReferenceItems: () => writeQCrossReferenceItems,
  writeQCrossReferenceKinds: () => writeQCrossReferenceKinds,
  writeQDateTimeFormats: () => writeQDateTimeFormats,
  writeQFindQueryError: () => writeQFindQueryError,
  writeQHasBookmark: () => writeQHasBookmark,
  writeQHeaderFooterOptions: () => writeQHeaderFooterOptions,
  writeQHeaderFooterTemplates: () => writeQHeaderFooterTemplates,
  writeQHfPartOfRef: () => writeQHfPartOfRef,
  writeQNextCaptionNumber: () => writeQNextCaptionNumber,
  writeQNoteCount: () => writeQNoteCount,
  writeQNoteOptions: () => writeQNoteOptions,
  writeQNoteRefs: () => writeQNoteRefs,
  writeQPageNumberFormat: () => writeQPageNumberFormat,
  writeQParaPropsAt: () => writeQParaPropsAt,
  writeQParaRuns: () => writeQParaRuns,
  writeQPreviewFormula: () => writeQPreviewFormula,
  writeQRunPropsAt: () => writeQRunPropsAt,
  writeQSelectedObjectState: () => writeQSelectedObjectState,
  writeQStyleLook: () => writeQStyleLook,
  writeQWatermark: () => writeQWatermark,
  writeQWatermarkGalleryEntries: () => writeQWatermarkGalleryEntries,
  writeQWatermarkTexts: () => writeQWatermarkTexts,
  writeQuery: () => writeQuery,
  writeQueryAnswer: () => writeQueryAnswer,
  writeQueryError: () => writeQueryError,
  writeQueryOp: () => writeQueryOp,
  writeQueryResult: () => writeQueryResult,
  writeRecolorArg: () => writeRecolorArg,
  writeReferenceCmd: () => writeReferenceCmd,
  writeReferenceCmdAddCaptionLabel: () => writeReferenceCmdAddCaptionLabel,
  writeReferenceCmdApplyManualHyphenation: () => writeReferenceCmdApplyManualHyphenation,
  writeReferenceCmdDeleteCaptionLabel: () => writeReferenceCmdDeleteCaptionLabel,
  writeReferenceCmdInsertAlignmentTab: () => writeReferenceCmdInsertAlignmentTab,
  writeReferenceCmdInsertDateTime: () => writeReferenceCmdInsertDateTime,
  writeReferenceCmdInsertDocumentInfo: () => writeReferenceCmdInsertDocumentInfo,
  writeReferenceCmdInsertField: () => writeReferenceCmdInsertField,
  writeReferenceCmdInsertTableOfContents: () => writeReferenceCmdInsertTableOfContents,
  writeReferenceCmdInsertTocTemplate: () => writeReferenceCmdInsertTocTemplate,
  writeReferenceCmdMarkTocEntry: () => writeReferenceCmdMarkTocEntry,
  writeReferenceCmdSetAutoCaption: () => writeReferenceCmdSetAutoCaption,
  writeReferenceCmdSetCaptionNumbering: () => writeReferenceCmdSetCaptionNumbering,
  writeReferenceCmdSetTocLevel: () => writeReferenceCmdSetTocLevel,
  writeReferenceCmdUpdateFields: () => writeReferenceCmdUpdateFields,
  writeReferenceCmdUpdateToc: () => writeReferenceCmdUpdateToc,
  writeReplaceOutcome: () => writeReplaceOutcome,
  writeRevisionCmd: () => writeRevisionCmd,
  writeRevisionCmdAccept: () => writeRevisionCmdAccept,
  writeRevisionCmdAcceptAll: () => writeRevisionCmdAcceptAll,
  writeRevisionCmdAcceptAt: () => writeRevisionCmdAcceptAt,
  writeRevisionCmdReject: () => writeRevisionCmdReject,
  writeRevisionCmdRejectAll: () => writeRevisionCmdRejectAll,
  writeRevisionCmdRejectAt: () => writeRevisionCmdRejectAt,
  writeRevisionCmdSelectRevision: () => writeRevisionCmdSelectRevision,
  writeRevisionEntry: () => writeRevisionEntry,
  writeRevisionInfo: () => writeRevisionInfo,
  writeRevisionSpan: () => writeRevisionSpan,
  writeRevisionStory: () => writeRevisionStory,
  writeRichPick: () => writeRichPick,
  writeRot3: () => writeRot3,
  writeRowTab: () => writeRowTab,
  writeRunProps: () => writeRunProps,
  writeRunSpan: () => writeRunSpan,
  writeRunToggle: () => writeRunToggle,
  writeSaveResult: () => writeSaveResult,
  writeSdtKey: () => writeSdtKey,
  writeSearchLoc: () => writeSearchLoc,
  writeSearchLocBody: () => writeSearchLocBody,
  writeSearchLocCell: () => writeSearchLocCell,
  writeSearchResult: () => writeSearchResult,
  writeSectPr: () => writeSectPr,
  writeSectionApplyTo: () => writeSectionApplyTo,
  writeSectionBreak: () => writeSectionBreak,
  writeSectionCmd: () => writeSectionCmd,
  writeSectionCmdInsertSectionBreak: () => writeSectionCmdInsertSectionBreak,
  writeSectionCmdSetLineNumbering: () => writeSectionCmdSetLineNumbering,
  writeSectionCmdSetLineNumberingOptions: () => writeSectionCmdSetLineNumberingOptions,
  writeSectionCmdSetPageBorders: () => writeSectionCmdSetPageBorders,
  writeSectionCmdSetSectionStart: () => writeSectionCmdSetSectionStart,
  writeSectionCmdSetVerticalAlignment: () => writeSectionCmdSetVerticalAlignment,
  writeSectionType: () => writeSectionType,
  writeSelKey: () => writeSelKey,
  writeSelRect: () => writeSelRect,
  writeSelRects: () => writeSelRects,
  writeSelection: () => writeSelection,
  writeSessionOpen: () => writeSessionOpen,
  writeSettingsCmd: () => writeSettingsCmd,
  writeSettingsCmdSetAuthor: () => writeSettingsCmdSetAuthor,
  writeSettingsCmdSetLinkSchemes: () => writeSettingsCmdSetLinkSchemes,
  writeSettingsCmdSetMarkup: () => writeSettingsCmdSetMarkup,
  writeSettingsCmdSetPolicy: () => writeSettingsCmdSetPolicy,
  writeSettingsCmdSetProtected: () => writeSettingsCmdSetProtected,
  writeSettingsCmdSetReadView: () => writeSettingsCmdSetReadView,
  writeSettingsCmdSetTracking: () => writeSettingsCmdSetTracking,
  writeShadeColor: () => writeShadeColor,
  writeShadeColorTheme: () => writeShadeColorTheme,
  writeShadePattern: () => writeShadePattern,
  writeShapeFill: () => writeShapeFill,
  writeShapeFillPattern: () => writeShapeFillPattern,
  writeShapeFillPicture: () => writeShapeFillPicture,
  writeShellLine: () => writeShellLine,
  writeShellLines: () => writeShellLines,
  writeSizeRel: () => writeSizeRel,
  writeSnippet: () => writeSnippet,
  writeSortRequest: () => writeSortRequest,
  writeSortSeparator: () => writeSortSeparator,
  writeSortType: () => writeSortType,
  writeSourceKey: () => writeSourceKey,
  writeSpacingArg: () => writeSpacingArg,
  writeSpanProps: () => writeSpanProps,
  writeSpecialFormats: () => writeSpecialFormats,
  writeSpecialIndent: () => writeSpecialIndent,
  writeStoryKey: () => writeStoryKey,
  writeStoryLoc: () => writeStoryLoc,
  writeStoryLocNote: () => writeStoryLocNote,
  writeStyleCmd: () => writeStyleCmd,
  writeStyleCmdApplyStyle: () => writeStyleCmdApplyStyle,
  writeStyleCmdCreateStyle: () => writeStyleCmdCreateStyle,
  writeStyleCmdDeleteStyle: () => writeStyleCmdDeleteStyle,
  writeStyleCmdModifyStyle: () => writeStyleCmdModifyStyle,
  writeStyleCmdRenameStyle: () => writeStyleCmdRenameStyle,
  writeStyleCmdSetDefaultFont: () => writeStyleCmdSetDefaultFont,
  writeStyleCmdSetStyleInGallery: () => writeStyleCmdSetStyleInGallery,
  writeStyleCmdUpdateStyleFromSelection: () => writeStyleCmdUpdateStyleFromSelection,
  writeStyleFormat: () => writeStyleFormat,
  writeStyleListItem: () => writeStyleListItem,
  writeStyleLookW: () => writeStyleLookW,
  writeStyleOptions: () => writeStyleOptions,
  writeTabOnly: () => writeTabOnly,
  writeTabStopInfo: () => writeTabStopInfo,
  writeTableCmd: () => writeTableCmd,
  writeTableCmdAutoFitTable: () => writeTableCmdAutoFitTable,
  writeTableCmdConvertTableToText: () => writeTableCmdConvertTableToText,
  writeTableCmdConvertTextToTable: () => writeTableCmdConvertTextToTable,
  writeTableCmdDeleteCells: () => writeTableCmdDeleteCells,
  writeTableCmdDistributeRows: () => writeTableCmdDistributeRows,
  writeTableCmdInsertCells: () => writeTableCmdInsertCells,
  writeTableCmdInsertFormula: () => writeTableCmdInsertFormula,
  writeTableCmdInsertTable: () => writeTableCmdInsertTable,
  writeTableCmdMoveTableRow: () => writeTableCmdMoveTableRow,
  writeTableCmdResizeTableColumn: () => writeTableCmdResizeTableColumn,
  writeTableCmdResizeTableRow: () => writeTableCmdResizeTableRow,
  writeTableCmdSaveTableStyle: () => writeTableCmdSaveTableStyle,
  writeTableCmdSetCellAlignment: () => writeTableCmdSetCellAlignment,
  writeTableCmdSetCellBorders: () => writeTableCmdSetCellBorders,
  writeTableCmdSetCellShading: () => writeTableCmdSetCellShading,
  writeTableCmdSetColumnWidth: () => writeTableCmdSetColumnWidth,
  writeTableCmdSetRowHeight: () => writeTableCmdSetRowHeight,
  writeTableCmdSetTableBorderSides: () => writeTableCmdSetTableBorderSides,
  writeTableCmdSetTableCellMargins: () => writeTableCmdSetTableCellMargins,
  writeTableCmdSetTableProperties: () => writeTableCmdSetTableProperties,
  writeTableCmdSetTableSelection: () => writeTableCmdSetTableSelection,
  writeTableCmdSetTableStyle: () => writeTableCmdSetTableStyle,
  writeTableCmdSetTextDirection: () => writeTableCmdSetTextDirection,
  writeTableCmdSplitCell: () => writeTableCmdSplitCell,
  writeTableCmdTableSelArrow: () => writeTableCmdTableSelArrow,
  writeTableCmdTableSelDelete: () => writeTableCmdTableSelDelete,
  writeTableLayoutIn: () => writeTableLayoutIn,
  writeTableOfContentsOptions: () => writeTableOfContentsOptions,
  writeTableOfFiguresOptions: () => writeTableOfFiguresOptions,
  writeTablePropertiesInput: () => writeTablePropertiesInput,
  writeTableSel: () => writeTableSel,
  writeTableTab: () => writeTableTab,
  writeTblpPr: () => writeTblpPr,
  writeTextCmd: () => writeTextCmd,
  writeTextCmdSetSelection: () => writeTextCmdSetSelection,
  writeTextCmdType: () => writeTextCmdType,
  writeTextEffects: () => writeTextEffects,
  writeTextLayoutCmd: () => writeTextLayoutCmd,
  writeTextLayoutCmdSetDefaultTabStop: () => writeTextLayoutCmdSetDefaultTabStop,
  writeTextLayoutCmdSetHyphenation: () => writeTextLayoutCmdSetHyphenation,
  writeTextLayoutCmdSetHyphenationOptions: () => writeTextLayoutCmdSetHyphenationOptions,
  writeTextSeparator: () => writeTextSeparator,
  writeTextState: () => writeTextState,
  writeTextboxOptions: () => writeTextboxOptions,
  writeThemeColorAttrs: () => writeThemeColorAttrs,
  writeThemeColorRef: () => writeThemeColorRef,
  writeTocFormat: () => writeTocFormat,
  writeTocMode: () => writeTocMode,
  writeTocStyle: () => writeTocStyle,
  writeTocTemplateId: () => writeTocTemplateId,
  writeTofFormat: () => writeTofFormat,
  writeTupBoolF64: () => writeTupBoolF64,
  writeTupF64Bool: () => writeTupF64Bool,
  writeTupF64F64: () => writeTupF64F64,
  writeTupF64Utf16: () => writeTupF64Utf16,
  writeTupHfKindHfSlot: () => writeTupHfKindHfSlot,
  writeTupI32I32: () => writeTupI32I32,
  writeTupI32SortTypeBool: () => writeTupI32SortTypeBool,
  writeTupListPolicyListKindOptF64: () => writeTupListPolicyListKindOptF64,
  writeTupParaBorderSideOptBorderSpec: () => writeTupParaBorderSideOptBorderSpec,
  writeTupPasteModeOptListPasteMode: () => writeTupPasteModeOptListPasteMode,
  writeTupPicColorPicColor: () => writeTupPicColorPicColor,
  writeTupSearchLocU32U32: () => writeTupSearchLocU32U32,
  writeTupTocTemplateIdUtf16: () => writeTupTocTemplateIdUtf16,
  writeTupU32CellHop: () => writeTupU32CellHop,
  writeTupUtf16CaptionNumbering: () => writeTupUtf16CaptionNumbering,
  writeTupUtf16CaptionPosition: () => writeTupUtf16CaptionPosition,
  writeTupUtf16F64: () => writeTupUtf16F64,
  writeTupUtf16OptBorderSpec: () => writeTupUtf16OptBorderSpec,
  writeTupUtf16OptFillRect: () => writeTupUtf16OptFillRect,
  writeTupUtf16Utf16: () => writeTupUtf16Utf16,
  writeTupWatermarkInfoOptBytes: () => writeTupWatermarkInfoOptBytes,
  writeUiLang: () => writeUiLang,
  writeVertKind: () => writeVertKind,
  writeVerticalAlignment: () => writeVerticalAlignment,
  writeWatermarkArg: () => writeWatermarkArg,
  writeWatermarkArgPicture: () => writeWatermarkArgPicture,
  writeWatermarkArgText: () => writeWatermarkArgText,
  writeWatermarkBox: () => writeWatermarkBox,
  writeWatermarkGalleryEntry: () => writeWatermarkGalleryEntry,
  writeWatermarkGalleryItem: () => writeWatermarkGalleryItem,
  writeWatermarkInfo: () => writeWatermarkInfo,
  writeWatermarkLayout: () => writeWatermarkLayout,
  writeWatermarkPictureInfo: () => writeWatermarkPictureInfo,
  writeWatermarkPictureSpec: () => writeWatermarkPictureSpec,
  writeWatermarkTextInfo: () => writeWatermarkTextInfo,
  writeWatermarkTextSpec: () => writeWatermarkTextSpec,
  writeWidthSpec: () => writeWidthSpec,
  writeWithin: () => writeWithin,
  writeWrapPolygon: () => writeWrapPolygon
});
var NAME = "write_session";
var MAGIC = new Uint8Array([85, 79, 87, 83]);
var SCHEMA_HASH = new Uint8Array([228, 120, 165, 48, 220, 188, 250, 133]);
var MSG_EXEC = 0;
var MSG_COMPLETE = 1;
var MSG_EXEC_RESULT = 2;
var MSG_QUERY = 3;
var MSG_QUERY_RESULT = 4;
var MSG_SESSION_OPEN = 5;
var MSG_FONT_REQUESTS = 6;
var MSG_FONT_FACES = 7;
var MSG_SAVE_RESULT = 8;
var MSG_CARET = 9;
var MSG_HIT = 10;
var MSG_SHELL_LINES = 11;
var MSG_SEL_RECTS = 12;
function writeExec(w, v, t) {
  void t;
  writeExecOp(w, v.op, t);
}
function readExec(r, t) {
  void t;
  const f_op = readExecOp(r, t);
  const o = { op: f_op };
  return o;
}
function writeComplete(w, v, t) {
  void t;
  w.u32(v.job);
  writeJobResult(w, v.result, t);
}
function readComplete(r, t) {
  void t;
  const f_job = r.u32();
  const f_result = readJobResult(r, t);
  const o = { job: f_job, result: f_result };
  return o;
}
function writeExecResult(w, v, t) {
  void t;
  writeExecOutcome(w, v.outcome, t);
}
function readExecResult(r, t) {
  void t;
  const f_outcome = readExecOutcome(r, t);
  const o = { outcome: f_outcome };
  return o;
}
function writeQuery(w, v, t) {
  void t;
  writeQueryOp(w, v.q, t);
}
function readQuery(r, t) {
  void t;
  const f_q = readQueryOp(r, t);
  const o = { q: f_q };
  return o;
}
function writeQueryResult(w, v, t) {
  void t;
  writeQueryAnswer(w, v.r, t);
}
function readQueryResult(r, t) {
  void t;
  const f_r = readQueryAnswer(r, t);
  const o = { r: f_r };
  return o;
}
function writeSessionOpen(w, v, t) {
  void t;
  w.bitmap([!!v.protected, v.author !== void 0, v.tracking !== void 0, v.markup !== void 0, v.lang !== void 0, v.clock !== void 0, v.maxHistorySteps !== void 0, v.sessionId !== void 0]);
  if (v.author !== void 0) {
    w.utf16(v.author);
  }
  if (v.tracking !== void 0) {
    w.bool(v.tracking);
  }
  if (v.markup !== void 0) {
    writeMarkupMode(w, v.markup, t);
  }
  if (v.lang !== void 0) {
    w.utf16(v.lang);
  }
  if (v.clock !== void 0) {
    writeLocalNow(w, v.clock, t);
  }
  w.u32(v.seed);
  if (v.maxHistorySteps !== void 0) {
    w.u32(v.maxHistorySteps);
  }
  if (v.sessionId !== void 0) {
    w.u32(v.sessionId);
  }
}
function readSessionOpen(r, t) {
  void t;
  const bm = r.bitmap(8);
  const f_protected = bitAt(bm, 0);
  let f_author;
  if (bitAt(bm, 1)) f_author = r.utf16();
  let f_tracking;
  if (bitAt(bm, 2)) f_tracking = r.bool();
  let f_markup;
  if (bitAt(bm, 3)) f_markup = readMarkupMode(r, t);
  let f_lang;
  if (bitAt(bm, 4)) f_lang = r.utf16();
  let f_clock;
  if (bitAt(bm, 5)) f_clock = readLocalNow(r, t);
  const f_seed = r.u32();
  let f_max_history_steps;
  if (bitAt(bm, 6)) f_max_history_steps = r.u32();
  let f_session_id;
  if (bitAt(bm, 7)) f_session_id = r.u32();
  const o = { protected: f_protected, seed: f_seed };
  if (f_author !== void 0) o.author = f_author;
  if (f_tracking !== void 0) o.tracking = f_tracking;
  if (f_markup !== void 0) o.markup = f_markup;
  if (f_lang !== void 0) o.lang = f_lang;
  if (f_clock !== void 0) o.clock = f_clock;
  if (f_max_history_steps !== void 0) o.maxHistorySteps = f_max_history_steps;
  if (f_session_id !== void 0) o.sessionId = f_session_id;
  return o;
}
function writeFontRequests(w, v, t) {
  void t;
  writeEmbeddingSettings(w, v.settings, t);
  w.len(v.requests.length);
  for (const e0 of v.requests) {
    writeFaceRequest(w, e0, t);
  }
}
function readFontRequests(r, t) {
  void t;
  const f_settings = readEmbeddingSettings(r, t);
  const f_requests = r.list(16, () => readFaceRequest(r, t));
  const o = { settings: f_settings, requests: f_requests };
  return o;
}
function writeFontFaces(w, v, t) {
  void t;
  w.len(v.faces.length);
  for (const e0 of v.faces) {
    writeFaceAnswer(w, e0, t);
  }
  w.bytes(v.guids);
}
function readFontFaces(r, t) {
  void t;
  const f_faces = r.list(8, () => readFaceAnswer(r, t));
  const f_guids = r.bytes();
  const o = { faces: f_faces, guids: f_guids };
  return o;
}
function writeSaveResult(w, v, t) {
  void t;
  w.bytes(v.bytes);
  w.len(v.events.length);
  for (const e0 of v.events) {
    writeEvent(w, e0, t);
  }
}
function readSaveResult(r, t) {
  void t;
  const f_bytes = r.bytes();
  const f_events = r.list(8, () => readEvent(r, t));
  const o = { bytes: f_bytes, events: f_events };
  return o;
}
function writeCaret(w, v, t) {
  void t;
  w.bitmap([v.xf !== void 0]);
  w.u32(v.page);
  w.f64(v.x);
  w.f64(v.y);
  w.f64(v.h);
  if (v.xf !== void 0) {
    w.len(v.xf.length);
    for (const e0 of v.xf) {
      w.f64(e0);
    }
  }
}
function readCaret(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_page = r.u32();
  const f_x = r.f64();
  const f_y = r.f64();
  const f_h = r.f64();
  let f_xf;
  if (bitAt(bm, 0)) f_xf = r.list(64, () => r.f64());
  const o = { page: f_page, x: f_x, y: f_y, h: f_h };
  if (f_xf !== void 0) o.xf = f_xf;
  return o;
}
function writeHit(w, v, t) {
  void t;
  w.u32(v.para);
  w.u32(v.offset);
}
function readHit(r, t) {
  void t;
  const f_para = r.u32();
  const f_offset = r.u32();
  const o = { para: f_para, offset: f_offset };
  return o;
}
function writeShellLines(w, v, t) {
  void t;
  w.len(v.lines.length);
  for (const e0 of v.lines) {
    writeShellLine(w, e0, t);
  }
}
function readShellLines(r, t) {
  void t;
  const f_lines = r.list(384, () => readShellLine(r, t));
  const o = { lines: f_lines };
  return o;
}
function writeSelRects(w, v, t) {
  void t;
  w.len(v.rects.length);
  for (const e0 of v.rects) {
    writeSelRect(w, e0, t);
  }
}
function readSelRects(r, t) {
  void t;
  const f_rects = r.list(264, () => readSelRect(r, t));
  const o = { rects: f_rects };
  return o;
}
function writeExecOp(w, v, t) {
  void t;
  switch (v.t) {
    case "command":
      w.u32(0);
      writeCommand(w, v.v, t);
      break;
    case "undo":
      w.u32(1);
      break;
    case "redo":
      w.u32(2);
      break;
    case "cancelPending":
      w.u32(3);
      break;
    case "setDirty":
      w.u32(4);
      w.bool(v.v);
      break;
    case "applyPainter":
      w.u32(5);
      break;
    case "setFontEmbedding":
      w.u32(6);
      writeEmbeddingPatch(w, v, t);
      break;
    case "setClock":
      w.u32(7);
      writeLocalNow(w, v, t);
      break;
    case "setUiLang":
      w.u32(8);
      writeUiLang(w, v.v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ExecOp`);
  }
}
function readExecOp(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "command", v: readCommand(r, t) };
      break;
    case 1:
      out = { t: "undo" };
      break;
    case 2:
      out = { t: "redo" };
      break;
    case 3:
      out = { t: "cancelPending" };
      break;
    case 4:
      out = { t: "setDirty", v: r.bool() };
      break;
    case 5:
      out = { t: "applyPainter" };
      break;
    case 6:
      out = Object.assign(readEmbeddingPatch(r, t), { t: "setFontEmbedding" });
      break;
    case 7:
      out = Object.assign(readLocalNow(r, t), { t: "setClock" });
      break;
    case 8:
      out = { t: "setUiLang", v: readUiLang(r, t) };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ExecOp`);
  }
  return out;
}
function writeExecOutcome(w, v, t) {
  void t;
  switch (v.t) {
    case "done":
      w.u32(0);
      writeChangeSet(w, v, t);
      break;
    case "jobs":
      w.u32(1);
      writeJobList(w, v, t);
      break;
    case "error":
      w.u32(2);
      writeCommandError(w, v.v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ExecOutcome`);
  }
}
function readExecOutcome(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readChangeSet(r, t), { t: "done" });
      break;
    case 1:
      out = Object.assign(readJobList(r, t), { t: "jobs" });
      break;
    case 2:
      out = { t: "error", v: readCommandError(r, t) };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ExecOutcome`);
  }
  return out;
}
function writeJobList(w, v, t) {
  void t;
  w.len(v.jobs.length);
  for (const e0 of v.jobs) {
    writeJob(w, e0, t);
  }
}
function readJobList(r, t) {
  void t;
  const f_jobs = r.list(16, () => readJob(r, t));
  const o = { jobs: f_jobs };
  return o;
}
function writeEmbeddingSettings(w, v, t) {
  void t;
  w.bitmap([!!v.embed, !!v.subset, !!v.skipCommonFonts]);
}
function readEmbeddingSettings(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_embed = bitAt(bm, 0);
  const f_subset = bitAt(bm, 1);
  const f_skip_common_fonts = bitAt(bm, 2);
  const o = { embed: f_embed, subset: f_subset, skipCommonFonts: f_skip_common_fonts };
  return o;
}
function writeEmbeddingPatch(w, v, t) {
  void t;
  w.bitmap([v.embed !== void 0, v.subset !== void 0, v.skipCommonFonts !== void 0]);
  if (v.embed !== void 0) {
    w.bool(v.embed);
  }
  if (v.subset !== void 0) {
    w.bool(v.subset);
  }
  if (v.skipCommonFonts !== void 0) {
    w.bool(v.skipCommonFonts);
  }
}
function readEmbeddingPatch(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_embed;
  if (bitAt(bm, 0)) f_embed = r.bool();
  let f_subset;
  if (bitAt(bm, 1)) f_subset = r.bool();
  let f_skip_common_fonts;
  if (bitAt(bm, 2)) f_skip_common_fonts = r.bool();
  const o = {};
  if (f_embed !== void 0) o.embed = f_embed;
  if (f_subset !== void 0) o.subset = f_subset;
  if (f_skip_common_fonts !== void 0) o.skipCommonFonts = f_skip_common_fonts;
  return o;
}
var FONT_VARIANT_TAGS = ["regular", "bold", "italic", "boldItalic"];
var FONT_VARIANT_INDEX = new Map(FONT_VARIANT_TAGS.map((s, i) => [s, i]));
function writeFontVariant(w, v, t) {
  void t;
  w.u32(tagIndex("FontVariant", FONT_VARIANT_INDEX, v));
}
function readFontVariant(r, t) {
  void t;
  return FONT_VARIANT_TAGS[r.tag("FontVariant", FONT_VARIANT_TAGS.length)];
}
function writeFaceRequest(w, v, t) {
  void t;
  w.utf16(v.family);
  writeFontVariant(w, v.variant, t);
}
function readFaceRequest(r, t) {
  void t;
  const f_family = r.utf16();
  const f_variant = readFontVariant(r, t);
  const o = { family: f_family, variant: f_variant };
  return o;
}
function writeFaceAnswer(w, v, t) {
  void t;
  w.bitmap([v.bytes !== void 0]);
  if (v.bytes !== void 0) {
    w.bytes(v.bytes);
  }
}
function readFaceAnswer(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_bytes;
  if (bitAt(bm, 0)) f_bytes = r.bytes();
  const o = {};
  if (f_bytes !== void 0) o.bytes = f_bytes;
  return o;
}
function writeSelRect(w, v, t) {
  void t;
  w.bitmap([v.xf !== void 0]);
  w.f64(v.x);
  w.f64(v.y);
  w.f64(v.w);
  w.f64(v.h);
  if (v.xf !== void 0) {
    w.len(v.xf.length);
    for (const e0 of v.xf) {
      w.f64(e0);
    }
  }
}
function readSelRect(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  let f_xf;
  if (bitAt(bm, 0)) f_xf = r.list(64, () => r.f64());
  const o = { x: f_x, y: f_y, w: f_w, h: f_h };
  if (f_xf !== void 0) o.xf = f_xf;
  return o;
}
function writeClipItem(w, v, t) {
  void t;
  w.u32(v.id);
  w.utf16(v.text);
  writeLocalNow(w, v.at, t);
}
function readClipItem(r, t) {
  void t;
  const f_id = r.u32();
  const f_text = r.utf16();
  const f_at = readLocalNow(r, t);
  const o = { id: f_id, text: f_text, at: f_at };
  return o;
}
function writeClipItems(w, v, t) {
  void t;
  w.u32(v.version);
  w.len(v.items.length);
  for (const e0 of v.items) {
    writeClipItem(w, e0, t);
  }
}
function readClipItems(r, t) {
  void t;
  const f_version = r.u32();
  const f_items = r.list(96, () => readClipItem(r, t));
  const o = { version: f_version, items: f_items };
  return o;
}
function writeFontUse(w, v, t) {
  void t;
  w.utf16(v.family);
  writeFontVariant(w, v.variant, t);
  w.utf16(v.text);
}
function readFontUse(r, t) {
  void t;
  const f_family = r.utf16();
  const f_variant = readFontVariant(r, t);
  const f_text = r.utf16();
  const o = { family: f_family, variant: f_variant, text: f_text };
  return o;
}
function writeQueryOp(w, v, t) {
  void t;
  switch (v.t) {
    case "selection":
      w.u32(0);
      break;
    case "tableSelection":
      w.u32(1);
      break;
    case "revisionAuthors":
      w.u32(2);
      break;
    case "isDirty":
      w.u32(3);
      break;
    case "canUndo":
      w.u32(4);
      break;
    case "canRedo":
      w.u32(5);
      break;
    case "editsSinceLoad":
      w.u32(6);
      break;
    case "markStories":
      w.u32(7);
      break;
    case "hasBookmark":
      w.u32(8);
      writeQHasBookmark(w, v, t);
      break;
    case "bookmarks":
      w.u32(9);
      writeQBookmarks(w, v, t);
      break;
    case "canInsertField":
      w.u32(10);
      break;
    case "pasteOptions":
      w.u32(11);
      break;
    case "pasteSpecialFormats":
      w.u32(12);
      break;
    case "lastPasteRange":
      w.u32(13);
      break;
    case "linkSourceName":
      w.u32(14);
      break;
    case "pasteDefaults":
      w.u32(15);
      break;
    case "selectedText":
      w.u32(16);
      break;
    case "comments":
      w.u32(17);
      break;
    case "paneKeys":
      w.u32(18);
      break;
    case "floatSelection":
      w.u32(19);
      break;
    case "selectedObjectCount":
      w.u32(20);
      break;
    case "selectionPaneItems":
      w.u32(21);
      break;
    case "selectedObjectState":
      w.u32(22);
      writeQSelectedObjectState(w, v, t);
      break;
    case "findQueryError":
      w.u32(23);
      writeQFindQueryError(w, v, t);
      break;
    case "highlightSpans":
      w.u32(24);
      break;
    case "evenOddHeaders":
      w.u32(25);
      break;
    case "headerFooterOptions":
      w.u32(26);
      writeQHeaderFooterOptions(w, v, t);
      break;
    case "pageNumberFormat":
      w.u32(27);
      writeQPageNumberFormat(w, v, t);
      break;
    case "hfPartOfRef":
      w.u32(28);
      writeQHfPartOfRef(w, v, t);
      break;
    case "headerFooterTemplates":
      w.u32(29);
      writeQHeaderFooterTemplates(w, v, t);
      break;
    case "navigationResult":
      w.u32(30);
      break;
    case "selectionRanges":
      w.u32(31);
      break;
    case "headings":
      w.u32(32);
      break;
    case "currentHeading":
      w.u32(33);
      break;
    case "searchResults":
      w.u32(34);
      break;
    case "editingNote":
      w.u32(35);
      break;
    case "lastConvertedNotes":
      w.u32(36);
      break;
    case "canInsertNote":
      w.u32(37);
      break;
    case "noteRefs":
      w.u32(38);
      writeQNoteRefs(w, v, t);
      break;
    case "noteCount":
      w.u32(39);
      writeQNoteCount(w, v, t);
      break;
    case "noteOptions":
      w.u32(40);
      writeQNoteOptions(w, v, t);
      break;
    case "coverPages":
      w.u32(41);
      writeQCoverPages(w, v, t);
      break;
    case "hasCoverPage":
      w.u32(42);
      break;
    case "coverParaIndexes":
      w.u32(43);
      break;
    case "watermark":
      w.u32(44);
      writeQWatermark(w, v, t);
      break;
    case "watermarkTexts":
      w.u32(45);
      writeQWatermarkTexts(w, v, t);
      break;
    case "watermarkGalleryEntries":
      w.u32(46);
      writeQWatermarkGalleryEntries(w, v, t);
      break;
    case "paragraphBorderSides":
      w.u32(47);
      break;
    case "paragraphIndents":
      w.u32(48);
      break;
    case "paragraphTabStops":
      w.u32(49);
      break;
    case "compressResult":
      w.u32(50);
      break;
    case "referencesResult":
      w.u32(51);
      break;
    case "refSeed":
      w.u32(52);
      break;
    case "captionSettings":
      w.u32(53);
      break;
    case "captionLabels":
      w.u32(54);
      break;
    case "captionNumbering":
      w.u32(55);
      writeQCaptionNumbering(w, v, t);
      break;
    case "autoCaption":
      w.u32(56);
      break;
    case "captionTarget":
      w.u32(57);
      break;
    case "crossReferenceKinds":
      w.u32(58);
      writeQCrossReferenceKinds(w, v, t);
      break;
    case "crossReferenceItems":
      w.u32(59);
      writeQCrossReferenceItems(w, v, t);
      break;
    case "nextCaptionNumber":
      w.u32(60);
      writeQNextCaptionNumber(w, v, t);
      break;
    case "dateTimeFormats":
      w.u32(61);
      writeQDateTimeFormats(w, v, t);
      break;
    case "manualHyphenationState":
      w.u32(62);
      break;
    case "manualHyphenationFrom":
      w.u32(63);
      break;
    case "tableOfFiguresOptions":
      w.u32(64);
      break;
    case "hasTableOfContents":
      w.u32(65);
      break;
    case "inTableOfContents":
      w.u32(66);
      break;
    case "tocTemplates":
      w.u32(67);
      break;
    case "tableOfContentsOptions":
      w.u32(68);
      break;
    case "tocLevel":
      w.u32(69);
      break;
    case "revisionEntries":
      w.u32(70);
      break;
    case "revisionCount":
      w.u32(71);
      break;
    case "revisionAuthorsNow":
      w.u32(72);
      break;
    case "authorColorOf":
      w.u32(73);
      writeQAuthorColorOf(w, v, t);
      break;
    case "markupOptions":
      w.u32(74);
      break;
    case "suggestFormula":
      w.u32(75);
      break;
    case "previewFormula":
      w.u32(76);
      writeQPreviewFormula(w, v, t);
      break;
    case "hasSelection":
      w.u32(77);
      break;
    case "range":
      w.u32(78);
      break;
    case "canonPos":
      w.u32(79);
      writeQCanonPos(w, v, t);
      break;
    case "hyphenationSettings":
      w.u32(80);
      break;
    case "hyphenation":
      w.u32(81);
      break;
    case "clipboardItems":
      w.u32(82);
      break;
    case "copyFormat":
      w.u32(83);
      break;
    case "fontUsage":
      w.u32(84);
      break;
    case "fontEmbedding":
      w.u32(85);
      break;
    case "tracking":
      w.u32(86);
      break;
    case "markupMode":
      w.u32(87);
      break;
    case "paraRuns":
      w.u32(88);
      writeQParaRuns(w, v, t);
      break;
    case "listStyles":
      w.u32(89);
      break;
    case "styleLook":
      w.u32(90);
      writeQStyleLook(w, v, t);
      break;
    case "defaultParagraphStyle":
      w.u32(91);
      break;
    case "runPropsAt":
      w.u32(92);
      writeQRunPropsAt(w, v, t);
      break;
    case "stylesVersion":
      w.u32(93);
      break;
    case "defaultCharacterStyle":
      w.u32(94);
      break;
    case "paraPropsAt":
      w.u32(95);
      writeQParaPropsAt(w, v, t);
      break;
    case "countMatches":
      w.u32(96);
      writeQCountMatches(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of QueryOp`);
  }
}
function readQueryOp(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "selection" };
      break;
    case 1:
      out = { t: "tableSelection" };
      break;
    case 2:
      out = { t: "revisionAuthors" };
      break;
    case 3:
      out = { t: "isDirty" };
      break;
    case 4:
      out = { t: "canUndo" };
      break;
    case 5:
      out = { t: "canRedo" };
      break;
    case 6:
      out = { t: "editsSinceLoad" };
      break;
    case 7:
      out = { t: "markStories" };
      break;
    case 8:
      out = Object.assign(readQHasBookmark(r, t), { t: "hasBookmark" });
      break;
    case 9:
      out = Object.assign(readQBookmarks(r, t), { t: "bookmarks" });
      break;
    case 10:
      out = { t: "canInsertField" };
      break;
    case 11:
      out = { t: "pasteOptions" };
      break;
    case 12:
      out = { t: "pasteSpecialFormats" };
      break;
    case 13:
      out = { t: "lastPasteRange" };
      break;
    case 14:
      out = { t: "linkSourceName" };
      break;
    case 15:
      out = { t: "pasteDefaults" };
      break;
    case 16:
      out = { t: "selectedText" };
      break;
    case 17:
      out = { t: "comments" };
      break;
    case 18:
      out = { t: "paneKeys" };
      break;
    case 19:
      out = { t: "floatSelection" };
      break;
    case 20:
      out = { t: "selectedObjectCount" };
      break;
    case 21:
      out = { t: "selectionPaneItems" };
      break;
    case 22:
      out = Object.assign(readQSelectedObjectState(r, t), { t: "selectedObjectState" });
      break;
    case 23:
      out = Object.assign(readQFindQueryError(r, t), { t: "findQueryError" });
      break;
    case 24:
      out = { t: "highlightSpans" };
      break;
    case 25:
      out = { t: "evenOddHeaders" };
      break;
    case 26:
      out = Object.assign(readQHeaderFooterOptions(r, t), { t: "headerFooterOptions" });
      break;
    case 27:
      out = Object.assign(readQPageNumberFormat(r, t), { t: "pageNumberFormat" });
      break;
    case 28:
      out = Object.assign(readQHfPartOfRef(r, t), { t: "hfPartOfRef" });
      break;
    case 29:
      out = Object.assign(readQHeaderFooterTemplates(r, t), { t: "headerFooterTemplates" });
      break;
    case 30:
      out = { t: "navigationResult" };
      break;
    case 31:
      out = { t: "selectionRanges" };
      break;
    case 32:
      out = { t: "headings" };
      break;
    case 33:
      out = { t: "currentHeading" };
      break;
    case 34:
      out = { t: "searchResults" };
      break;
    case 35:
      out = { t: "editingNote" };
      break;
    case 36:
      out = { t: "lastConvertedNotes" };
      break;
    case 37:
      out = { t: "canInsertNote" };
      break;
    case 38:
      out = Object.assign(readQNoteRefs(r, t), { t: "noteRefs" });
      break;
    case 39:
      out = Object.assign(readQNoteCount(r, t), { t: "noteCount" });
      break;
    case 40:
      out = Object.assign(readQNoteOptions(r, t), { t: "noteOptions" });
      break;
    case 41:
      out = Object.assign(readQCoverPages(r, t), { t: "coverPages" });
      break;
    case 42:
      out = { t: "hasCoverPage" };
      break;
    case 43:
      out = { t: "coverParaIndexes" };
      break;
    case 44:
      out = Object.assign(readQWatermark(r, t), { t: "watermark" });
      break;
    case 45:
      out = Object.assign(readQWatermarkTexts(r, t), { t: "watermarkTexts" });
      break;
    case 46:
      out = Object.assign(readQWatermarkGalleryEntries(r, t), { t: "watermarkGalleryEntries" });
      break;
    case 47:
      out = { t: "paragraphBorderSides" };
      break;
    case 48:
      out = { t: "paragraphIndents" };
      break;
    case 49:
      out = { t: "paragraphTabStops" };
      break;
    case 50:
      out = { t: "compressResult" };
      break;
    case 51:
      out = { t: "referencesResult" };
      break;
    case 52:
      out = { t: "refSeed" };
      break;
    case 53:
      out = { t: "captionSettings" };
      break;
    case 54:
      out = { t: "captionLabels" };
      break;
    case 55:
      out = Object.assign(readQCaptionNumbering(r, t), { t: "captionNumbering" });
      break;
    case 56:
      out = { t: "autoCaption" };
      break;
    case 57:
      out = { t: "captionTarget" };
      break;
    case 58:
      out = Object.assign(readQCrossReferenceKinds(r, t), { t: "crossReferenceKinds" });
      break;
    case 59:
      out = Object.assign(readQCrossReferenceItems(r, t), { t: "crossReferenceItems" });
      break;
    case 60:
      out = Object.assign(readQNextCaptionNumber(r, t), { t: "nextCaptionNumber" });
      break;
    case 61:
      out = Object.assign(readQDateTimeFormats(r, t), { t: "dateTimeFormats" });
      break;
    case 62:
      out = { t: "manualHyphenationState" };
      break;
    case 63:
      out = { t: "manualHyphenationFrom" };
      break;
    case 64:
      out = { t: "tableOfFiguresOptions" };
      break;
    case 65:
      out = { t: "hasTableOfContents" };
      break;
    case 66:
      out = { t: "inTableOfContents" };
      break;
    case 67:
      out = { t: "tocTemplates" };
      break;
    case 68:
      out = { t: "tableOfContentsOptions" };
      break;
    case 69:
      out = { t: "tocLevel" };
      break;
    case 70:
      out = { t: "revisionEntries" };
      break;
    case 71:
      out = { t: "revisionCount" };
      break;
    case 72:
      out = { t: "revisionAuthorsNow" };
      break;
    case 73:
      out = Object.assign(readQAuthorColorOf(r, t), { t: "authorColorOf" });
      break;
    case 74:
      out = { t: "markupOptions" };
      break;
    case 75:
      out = { t: "suggestFormula" };
      break;
    case 76:
      out = Object.assign(readQPreviewFormula(r, t), { t: "previewFormula" });
      break;
    case 77:
      out = { t: "hasSelection" };
      break;
    case 78:
      out = { t: "range" };
      break;
    case 79:
      out = Object.assign(readQCanonPos(r, t), { t: "canonPos" });
      break;
    case 80:
      out = { t: "hyphenationSettings" };
      break;
    case 81:
      out = { t: "hyphenation" };
      break;
    case 82:
      out = { t: "clipboardItems" };
      break;
    case 83:
      out = { t: "copyFormat" };
      break;
    case 84:
      out = { t: "fontUsage" };
      break;
    case 85:
      out = { t: "fontEmbedding" };
      break;
    case 86:
      out = { t: "tracking" };
      break;
    case 87:
      out = { t: "markupMode" };
      break;
    case 88:
      out = Object.assign(readQParaRuns(r, t), { t: "paraRuns" });
      break;
    case 89:
      out = { t: "listStyles" };
      break;
    case 90:
      out = Object.assign(readQStyleLook(r, t), { t: "styleLook" });
      break;
    case 91:
      out = { t: "defaultParagraphStyle" };
      break;
    case 92:
      out = Object.assign(readQRunPropsAt(r, t), { t: "runPropsAt" });
      break;
    case 93:
      out = { t: "stylesVersion" };
      break;
    case 94:
      out = { t: "defaultCharacterStyle" };
      break;
    case 95:
      out = Object.assign(readQParaPropsAt(r, t), { t: "paraPropsAt" });
      break;
    case 96:
      out = Object.assign(readQCountMatches(r, t), { t: "countMatches" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of QueryOp`);
  }
  return out;
}
function writeQueryAnswer(w, v, t) {
  void t;
  switch (v.t) {
    case "selection":
      w.u32(0);
      writeSelection(w, v, t);
      break;
    case "tableSelection":
      w.u32(1);
      writeATableSelection(w, v, t);
      break;
    case "revisionAuthors":
      w.u32(2);
      w.len(v.v.length);
      for (const e0 of v.v) {
        w.utf16(e0);
      }
      break;
    case "isDirty":
      w.u32(3);
      w.bool(v.v);
      break;
    case "canUndo":
      w.u32(4);
      w.bool(v.v);
      break;
    case "canRedo":
      w.u32(5);
      w.bool(v.v);
      break;
    case "editsSinceLoad":
      w.u32(6);
      w.u32(v.v);
      break;
    case "markStories":
      w.u32(7);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeMarkStory(w, e0, t);
      }
      break;
    case "hasBookmark":
      w.u32(8);
      w.bool(v.v);
      break;
    case "bookmarks":
      w.u32(9);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeBookmarkInfo(w, e0, t);
      }
      break;
    case "canInsertField":
      w.u32(10);
      w.bool(v.v);
      break;
    case "pasteOptions":
      w.u32(11);
      writePasteOptions(w, v, t);
      break;
    case "pasteSpecialFormats":
      w.u32(12);
      writeAPasteSpecialFormats(w, v, t);
      break;
    case "lastPasteRange":
      w.u32(13);
      writeALastPasteRange(w, v, t);
      break;
    case "linkSourceName":
      w.u32(14);
      writeALinkSourceName(w, v, t);
      break;
    case "pasteDefaults":
      w.u32(15);
      writePasteDefaults(w, v, t);
      break;
    case "selectedText":
      w.u32(16);
      w.utf16(v.v);
      break;
    case "comments":
      w.u32(17);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeDocumentComment(w, e0, t);
      }
      break;
    case "paneKeys":
      w.u32(18);
      w.len(v.v.length);
      for (const e0 of v.v) {
        w.utf16(e0);
      }
      break;
    case "floatSelection":
      w.u32(19);
      writeAFloatSelection(w, v, t);
      break;
    case "selectedObjectCount":
      w.u32(20);
      w.u32(v.v);
      break;
    case "selectionPaneItems":
      w.u32(21);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writePaneItem(w, e0, t);
      }
      break;
    case "selectedObjectState":
      w.u32(22);
      writeASelectedObjectState(w, v, t);
      break;
    case "findQueryError":
      w.u32(23);
      writeAFindQueryError(w, v, t);
      break;
    case "highlightSpans":
      w.u32(24);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeTupSearchLocU32U32(w, e0, t);
      }
      break;
    case "evenOddHeaders":
      w.u32(25);
      w.bool(v.v);
      break;
    case "headerFooterOptions":
      w.u32(26);
      writeHeaderFooterOptions(w, v, t);
      break;
    case "pageNumberFormat":
      w.u32(27);
      writePageNumberFormat(w, v, t);
      break;
    case "hfPartOfRef":
      w.u32(28);
      writeAHfPartOfRef(w, v, t);
      break;
    case "headerFooterTemplates":
      w.u32(29);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeTupUtf16Utf16(w, e0, t);
      }
      break;
    case "navigationResult":
      w.u32(30);
      writeANavigationResult(w, v, t);
      break;
    case "selectionRanges":
      w.u32(31);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeDocRange(w, e0, t);
      }
      break;
    case "headings":
      w.u32(32);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeHeadingInfo(w, e0, t);
      }
      break;
    case "currentHeading":
      w.u32(33);
      w.i32(v.v);
      break;
    case "searchResults":
      w.u32(34);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeSearchResult(w, e0, t);
      }
      break;
    case "editingNote":
      w.u32(35);
      writeAEditingNote(w, v, t);
      break;
    case "lastConvertedNotes":
      w.u32(36);
      w.u32(v.v);
      break;
    case "canInsertNote":
      w.u32(37);
      w.bool(v.v);
      break;
    case "noteRefs":
      w.u32(38);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeNoteRefLoc(w, e0, t);
      }
      break;
    case "noteCount":
      w.u32(39);
      w.u32(v.v);
      break;
    case "noteOptions":
      w.u32(40);
      writeNoteOptions(w, v, t);
      break;
    case "coverPages":
      w.u32(41);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeTupUtf16Utf16(w, e0, t);
      }
      break;
    case "hasCoverPage":
      w.u32(42);
      w.bool(v.v);
      break;
    case "coverParaIndexes":
      w.u32(43);
      w.len(v.v.length);
      for (const e0 of v.v) {
        w.u32(e0);
      }
      break;
    case "watermark":
      w.u32(44);
      writeAWatermark(w, v, t);
      break;
    case "watermarkTexts":
      w.u32(45);
      w.len(v.v.length);
      for (const e0 of v.v) {
        w.utf16(e0);
      }
      break;
    case "watermarkGalleryEntries":
      w.u32(46);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeWatermarkGalleryEntry(w, e0, t);
      }
      break;
    case "paragraphBorderSides":
      w.u32(47);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeParaBorderSide(w, e0, t);
      }
      break;
    case "paragraphIndents":
      w.u32(48);
      writeIndentInfo(w, v, t);
      break;
    case "paragraphTabStops":
      w.u32(49);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeTabStopInfo(w, e0, t);
      }
      break;
    case "compressResult":
      w.u32(50);
      w.u32(v.v);
      break;
    case "referencesResult":
      w.u32(51);
      writeAReferencesResult(w, v, t);
      break;
    case "refSeed":
      w.u32(52);
      writeARefSeed(w, v, t);
      break;
    case "captionSettings":
      w.u32(53);
      writeCaptionSettings(w, v, t);
      break;
    case "captionLabels":
      w.u32(54);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeCaptionLabelInfo(w, e0, t);
      }
      break;
    case "captionNumbering":
      w.u32(55);
      writeCaptionNumbering(w, v, t);
      break;
    case "autoCaption":
      w.u32(56);
      writeAAutoCaption(w, v, t);
      break;
    case "captionTarget":
      w.u32(57);
      writeACaptionTarget(w, v, t);
      break;
    case "crossReferenceKinds":
      w.u32(58);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeCrossRefKind(w, e0, t);
      }
      break;
    case "crossReferenceItems":
      w.u32(59);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeCrossRefItem(w, e0, t);
      }
      break;
    case "nextCaptionNumber":
      w.u32(60);
      w.utf16(v.v);
      break;
    case "dateTimeFormats":
      w.u32(61);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeTupUtf16Utf16(w, e0, t);
      }
      break;
    case "manualHyphenationState":
      w.u32(62);
      writeAManualHyphenationState(w, v, t);
      break;
    case "manualHyphenationFrom":
      w.u32(63);
      writeAManualHyphenationFrom(w, v, t);
      break;
    case "tableOfFiguresOptions":
      w.u32(64);
      writeATableOfFiguresOptions(w, v, t);
      break;
    case "hasTableOfContents":
      w.u32(65);
      w.bool(v.v);
      break;
    case "inTableOfContents":
      w.u32(66);
      w.bool(v.v);
      break;
    case "tocTemplates":
      w.u32(67);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeTupTocTemplateIdUtf16(w, e0, t);
      }
      break;
    case "tableOfContentsOptions":
      w.u32(68);
      writeATableOfContentsOptions(w, v, t);
      break;
    case "tocLevel":
      w.u32(69);
      w.f64(v.v);
      break;
    case "revisionEntries":
      w.u32(70);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeRevisionEntry(w, e0, t);
      }
      break;
    case "revisionCount":
      w.u32(71);
      w.u32(v.v);
      break;
    case "revisionAuthorsNow":
      w.u32(72);
      w.len(v.v.length);
      for (const e0 of v.v) {
        w.utf16(e0);
      }
      break;
    case "authorColorOf":
      w.u32(73);
      w.utf16(v.v);
      break;
    case "markupOptions":
      w.u32(74);
      writeMarkupOptions(w, v, t);
      break;
    case "suggestFormula":
      w.u32(75);
      w.utf16(v.v);
      break;
    case "previewFormula":
      w.u32(76);
      writeAPreviewFormula(w, v, t);
      break;
    case "hasSelection":
      w.u32(77);
      w.bool(v.v);
      break;
    case "range":
      w.u32(78);
      writeDocRange(w, v, t);
      break;
    case "canonPos":
      w.u32(79);
      writeDocPosition(w, v, t);
      break;
    case "hyphenationSettings":
      w.u32(80);
      writeHyphenationSettings(w, v, t);
      break;
    case "hyphenation":
      w.u32(81);
      writeHyphenationInfo(w, v, t);
      break;
    case "clipboardItems":
      w.u32(82);
      writeClipItems(w, v, t);
      break;
    case "copyFormat":
      w.u32(83);
      w.bool(v.v);
      break;
    case "fontUsage":
      w.u32(84);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeFontUse(w, e0, t);
      }
      break;
    case "fontEmbedding":
      w.u32(85);
      writeEmbeddingSettings(w, v, t);
      break;
    case "tracking":
      w.u32(86);
      w.bool(v.v);
      break;
    case "markupMode":
      w.u32(87);
      writeMarkupMode(w, v.v, t);
      break;
    case "paraRuns":
      w.u32(88);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeRunSpan(w, e0, t);
      }
      break;
    case "listStyles":
      w.u32(89);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeStyleListItem(w, e0, t);
      }
      break;
    case "styleLook":
      w.u32(90);
      writeAStyleLook(w, v, t);
      break;
    case "defaultParagraphStyle":
      w.u32(91);
      w.utf16(v.v);
      break;
    case "runPropsAt":
      w.u32(92);
      writeRunProps(w, v, t);
      break;
    case "stylesVersion":
      w.u32(93);
      w.u32(v.v);
      break;
    case "defaultCharacterStyle":
      w.u32(94);
      w.utf16(v.v);
      break;
    case "paraPropsAt":
      w.u32(95);
      writeParaProps(w, v, t);
      break;
    case "countMatches":
      w.u32(96);
      w.u32(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of QueryAnswer`);
  }
}
function readQueryAnswer(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readSelection(r, t), { t: "selection" });
      break;
    case 1:
      out = Object.assign(readATableSelection(r, t), { t: "tableSelection" });
      break;
    case 2:
      out = { t: "revisionAuthors", v: r.list(8, () => r.utf16()) };
      break;
    case 3:
      out = { t: "isDirty", v: r.bool() };
      break;
    case 4:
      out = { t: "canUndo", v: r.bool() };
      break;
    case 5:
      out = { t: "canRedo", v: r.bool() };
      break;
    case 6:
      out = { t: "editsSinceLoad", v: r.u32() };
      break;
    case 7:
      out = { t: "markStories", v: r.list(80, () => readMarkStory(r, t)) };
      break;
    case 8:
      out = { t: "hasBookmark", v: r.bool() };
      break;
    case 9:
      out = { t: "bookmarks", v: r.list(24, () => readBookmarkInfo(r, t)) };
      break;
    case 10:
      out = { t: "canInsertField", v: r.bool() };
      break;
    case 11:
      out = Object.assign(readPasteOptions(r, t), { t: "pasteOptions" });
      break;
    case 12:
      out = Object.assign(readAPasteSpecialFormats(r, t), { t: "pasteSpecialFormats" });
      break;
    case 13:
      out = Object.assign(readALastPasteRange(r, t), { t: "lastPasteRange" });
      break;
    case 14:
      out = Object.assign(readALinkSourceName(r, t), { t: "linkSourceName" });
      break;
    case 15:
      out = Object.assign(readPasteDefaults(r, t), { t: "pasteDefaults" });
      break;
    case 16:
      out = { t: "selectedText", v: r.utf16() };
      break;
    case 17:
      out = { t: "comments", v: r.list(80, () => readDocumentComment(r, t)) };
      break;
    case 18:
      out = { t: "paneKeys", v: r.list(8, () => r.utf16()) };
      break;
    case 19:
      out = Object.assign(readAFloatSelection(r, t), { t: "floatSelection" });
      break;
    case 20:
      out = { t: "selectedObjectCount", v: r.u32() };
      break;
    case 21:
      out = { t: "selectionPaneItems", v: r.list(32, () => readPaneItem(r, t)) };
      break;
    case 22:
      out = Object.assign(readASelectedObjectState(r, t), { t: "selectedObjectState" });
      break;
    case 23:
      out = Object.assign(readAFindQueryError(r, t), { t: "findQueryError" });
      break;
    case 24:
      out = { t: "highlightSpans", v: r.list(32, () => readTupSearchLocU32U32(r, t)) };
      break;
    case 25:
      out = { t: "evenOddHeaders", v: r.bool() };
      break;
    case 26:
      out = Object.assign(readHeaderFooterOptions(r, t), { t: "headerFooterOptions" });
      break;
    case 27:
      out = Object.assign(readPageNumberFormat(r, t), { t: "pageNumberFormat" });
      break;
    case 28:
      out = Object.assign(readAHfPartOfRef(r, t), { t: "hfPartOfRef" });
      break;
    case 29:
      out = { t: "headerFooterTemplates", v: r.list(16, () => readTupUtf16Utf16(r, t)) };
      break;
    case 30:
      out = Object.assign(readANavigationResult(r, t), { t: "navigationResult" });
      break;
    case 31:
      out = { t: "selectionRanges", v: r.list(32, () => readDocRange(r, t)) };
      break;
    case 32:
      out = { t: "headings", v: r.list(88, () => readHeadingInfo(r, t)) };
      break;
    case 33:
      out = { t: "currentHeading", v: r.i32() };
      break;
    case 34:
      out = { t: "searchResults", v: r.list(80, () => readSearchResult(r, t)) };
      break;
    case 35:
      out = Object.assign(readAEditingNote(r, t), { t: "editingNote" });
      break;
    case 36:
      out = { t: "lastConvertedNotes", v: r.u32() };
      break;
    case 37:
      out = { t: "canInsertNote", v: r.bool() };
      break;
    case 38:
      out = { t: "noteRefs", v: r.list(96, () => readNoteRefLoc(r, t)) };
      break;
    case 39:
      out = { t: "noteCount", v: r.u32() };
      break;
    case 40:
      out = Object.assign(readNoteOptions(r, t), { t: "noteOptions" });
      break;
    case 41:
      out = { t: "coverPages", v: r.list(16, () => readTupUtf16Utf16(r, t)) };
      break;
    case 42:
      out = { t: "hasCoverPage", v: r.bool() };
      break;
    case 43:
      out = { t: "coverParaIndexes", v: r.list(8, () => r.u32()) };
      break;
    case 44:
      out = Object.assign(readAWatermark(r, t), { t: "watermark" });
      break;
    case 45:
      out = { t: "watermarkTexts", v: r.list(8, () => r.utf16()) };
      break;
    case 46:
      out = { t: "watermarkGalleryEntries", v: r.list(88, () => readWatermarkGalleryEntry(r, t)) };
      break;
    case 47:
      out = { t: "paragraphBorderSides", v: r.list(8, () => readParaBorderSide(r, t)) };
      break;
    case 48:
      out = Object.assign(readIndentInfo(r, t), { t: "paragraphIndents" });
      break;
    case 49:
      out = { t: "paragraphTabStops", v: r.list(80, () => readTabStopInfo(r, t)) };
      break;
    case 50:
      out = { t: "compressResult", v: r.u32() };
      break;
    case 51:
      out = Object.assign(readAReferencesResult(r, t), { t: "referencesResult" });
      break;
    case 52:
      out = Object.assign(readARefSeed(r, t), { t: "refSeed" });
      break;
    case 53:
      out = Object.assign(readCaptionSettings(r, t), { t: "captionSettings" });
      break;
    case 54:
      out = { t: "captionLabels", v: r.list(24, () => readCaptionLabelInfo(r, t)) };
      break;
    case 55:
      out = Object.assign(readCaptionNumbering(r, t), { t: "captionNumbering" });
      break;
    case 56:
      out = Object.assign(readAAutoCaption(r, t), { t: "autoCaption" });
      break;
    case 57:
      out = Object.assign(readACaptionTarget(r, t), { t: "captionTarget" });
      break;
    case 58:
      out = { t: "crossReferenceKinds", v: r.list(8, () => readCrossRefKind(r, t)) };
      break;
    case 59:
      out = { t: "crossReferenceItems", v: r.list(16, () => readCrossRefItem(r, t)) };
      break;
    case 60:
      out = { t: "nextCaptionNumber", v: r.utf16() };
      break;
    case 61:
      out = { t: "dateTimeFormats", v: r.list(16, () => readTupUtf16Utf16(r, t)) };
      break;
    case 62:
      out = Object.assign(readAManualHyphenationState(r, t), { t: "manualHyphenationState" });
      break;
    case 63:
      out = Object.assign(readAManualHyphenationFrom(r, t), { t: "manualHyphenationFrom" });
      break;
    case 64:
      out = Object.assign(readATableOfFiguresOptions(r, t), { t: "tableOfFiguresOptions" });
      break;
    case 65:
      out = { t: "hasTableOfContents", v: r.bool() };
      break;
    case 66:
      out = { t: "inTableOfContents", v: r.bool() };
      break;
    case 67:
      out = { t: "tocTemplates", v: r.list(16, () => readTupTocTemplateIdUtf16(r, t)) };
      break;
    case 68:
      out = Object.assign(readATableOfContentsOptions(r, t), { t: "tableOfContentsOptions" });
      break;
    case 69:
      out = { t: "tocLevel", v: r.f64() };
      break;
    case 70:
      out = { t: "revisionEntries", v: r.list(240, () => readRevisionEntry(r, t)) };
      break;
    case 71:
      out = { t: "revisionCount", v: r.u32() };
      break;
    case 72:
      out = { t: "revisionAuthorsNow", v: r.list(8, () => r.utf16()) };
      break;
    case 73:
      out = { t: "authorColorOf", v: r.utf16() };
      break;
    case 74:
      out = Object.assign(readMarkupOptions(r, t), { t: "markupOptions" });
      break;
    case 75:
      out = { t: "suggestFormula", v: r.utf16() };
      break;
    case 76:
      out = Object.assign(readAPreviewFormula(r, t), { t: "previewFormula" });
      break;
    case 77:
      out = { t: "hasSelection", v: r.bool() };
      break;
    case 78:
      out = Object.assign(readDocRange(r, t), { t: "range" });
      break;
    case 79:
      out = Object.assign(readDocPosition(r, t), { t: "canonPos" });
      break;
    case 80:
      out = Object.assign(readHyphenationSettings(r, t), { t: "hyphenationSettings" });
      break;
    case 81:
      out = Object.assign(readHyphenationInfo(r, t), { t: "hyphenation" });
      break;
    case 82:
      out = Object.assign(readClipItems(r, t), { t: "clipboardItems" });
      break;
    case 83:
      out = { t: "copyFormat", v: r.bool() };
      break;
    case 84:
      out = { t: "fontUsage", v: r.list(24, () => readFontUse(r, t)) };
      break;
    case 85:
      out = Object.assign(readEmbeddingSettings(r, t), { t: "fontEmbedding" });
      break;
    case 86:
      out = { t: "tracking", v: r.bool() };
      break;
    case 87:
      out = { t: "markupMode", v: readMarkupMode(r, t) };
      break;
    case 88:
      out = { t: "paraRuns", v: r.list(24, () => readRunSpan(r, t)) };
      break;
    case 89:
      out = { t: "listStyles", v: r.list(112, () => readStyleListItem(r, t)) };
      break;
    case 90:
      out = Object.assign(readAStyleLook(r, t), { t: "styleLook" });
      break;
    case 91:
      out = { t: "defaultParagraphStyle", v: r.utf16() };
      break;
    case 92:
      out = Object.assign(readRunProps(r, t), { t: "runPropsAt" });
      break;
    case 93:
      out = { t: "stylesVersion", v: r.u32() };
      break;
    case 94:
      out = { t: "defaultCharacterStyle", v: r.utf16() };
      break;
    case 95:
      out = Object.assign(readParaProps(r, t), { t: "paraPropsAt" });
      break;
    case 96:
      out = { t: "countMatches", v: r.u32() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of QueryAnswer`);
  }
  return out;
}
function writeQCountMatches(w, v, t) {
  void t;
  writeFindQuery(w, v.query, t);
  writeWithin(w, v.within, t);
}
function readQCountMatches(r, t) {
  void t;
  const f_query = readFindQuery(r, t);
  const f_within = readWithin(r, t);
  const o = { query: f_query, within: f_within };
  return o;
}
function writeQParaRuns(w, v, t) {
  void t;
  w.u32(v.para);
  w.utf16(v.fallback);
}
function readQParaRuns(r, t) {
  void t;
  const f_para = r.u32();
  const f_fallback = r.utf16();
  const o = { para: f_para, fallback: f_fallback };
  return o;
}
function writeRunSpan(w, v, t) {
  void t;
  w.bitmap([v.link !== void 0, v.linkTip !== void 0, !!v.field, v.commentIds !== void 0, !!v.del, !!v.spell, v.charStyle !== void 0]);
  w.u32(v.len);
  if (v.link !== void 0) {
    w.utf16(v.link);
  }
  if (v.linkTip !== void 0) {
    w.utf16(v.linkTip);
  }
  if (v.commentIds !== void 0) {
    w.len(v.commentIds.length);
    for (const e0 of v.commentIds) {
      w.f64(e0);
    }
  }
  w.utf16(v.lang);
  if (v.charStyle !== void 0) {
    w.utf16(v.charStyle);
  }
}
function readRunSpan(r, t) {
  void t;
  const bm = r.bitmap(7);
  const f_len = r.u32();
  let f_link;
  if (bitAt(bm, 0)) f_link = r.utf16();
  let f_link_tip;
  if (bitAt(bm, 1)) f_link_tip = r.utf16();
  const f_field = bitAt(bm, 2);
  let f_comment_ids;
  if (bitAt(bm, 3)) f_comment_ids = r.list(64, () => r.f64());
  const f_del = bitAt(bm, 4);
  const f_spell = bitAt(bm, 5);
  const f_lang = r.utf16();
  let f_char_style;
  if (bitAt(bm, 6)) f_char_style = r.utf16();
  const o = { len: f_len, field: f_field, del: f_del, spell: f_spell, lang: f_lang };
  if (f_link !== void 0) o.link = f_link;
  if (f_link_tip !== void 0) o.linkTip = f_link_tip;
  if (f_comment_ids !== void 0) o.commentIds = f_comment_ids;
  if (f_char_style !== void 0) o.charStyle = f_char_style;
  return o;
}
function writeStyleListItem(w, v, t) {
  void t;
  w.bitmap([!!v.builtIn, !!v.defined, !!v.quick, !!v.hidden, !!v.inUse, !!v.isDefault, v.basedOn !== void 0, v.next !== void 0, v.link !== void 0, v.linkName !== void 0, !!v.autoUpdate]);
  w.utf16(v.id);
  w.utf16(v.name);
  w.utf16(v.rawName);
  w.utf16(v.kind);
  w.f64(v.priority);
  if (v.basedOn !== void 0) {
    w.utf16(v.basedOn);
  }
  if (v.next !== void 0) {
    w.utf16(v.next);
  }
  if (v.link !== void 0) {
    w.utf16(v.link);
  }
  if (v.linkName !== void 0) {
    w.utf16(v.linkName);
  }
}
function readStyleListItem(r, t) {
  void t;
  const bm = r.bitmap(11);
  const f_id = r.utf16();
  const f_name = r.utf16();
  const f_raw_name = r.utf16();
  const f_kind = r.utf16();
  const f_built_in = bitAt(bm, 0);
  const f_defined = bitAt(bm, 1);
  const f_quick = bitAt(bm, 2);
  const f_hidden = bitAt(bm, 3);
  const f_priority = r.f64();
  const f_in_use = bitAt(bm, 4);
  const f_is_default = bitAt(bm, 5);
  let f_based_on;
  if (bitAt(bm, 6)) f_based_on = r.utf16();
  let f_next;
  if (bitAt(bm, 7)) f_next = r.utf16();
  let f_link;
  if (bitAt(bm, 8)) f_link = r.utf16();
  let f_link_name;
  if (bitAt(bm, 9)) f_link_name = r.utf16();
  const f_auto_update = bitAt(bm, 10);
  const o = { id: f_id, name: f_name, rawName: f_raw_name, kind: f_kind, builtIn: f_built_in, defined: f_defined, quick: f_quick, hidden: f_hidden, priority: f_priority, inUse: f_in_use, isDefault: f_is_default, autoUpdate: f_auto_update };
  if (f_based_on !== void 0) o.basedOn = f_based_on;
  if (f_next !== void 0) o.next = f_next;
  if (f_link !== void 0) o.link = f_link;
  if (f_link_name !== void 0) o.linkName = f_link_name;
  return o;
}
function writeQStyleLook(w, v, t) {
  void t;
  w.utf16(v.id);
}
function readQStyleLook(r, t) {
  void t;
  const f_id = r.utf16();
  const o = { id: f_id };
  return o;
}
function writeAStyleLook(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeStyleLookW(w, v.value, t);
  }
}
function readAStyleLook(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readStyleLookW(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeStyleLookW(w, v, t) {
  void t;
  w.bitmap([!!v.bold, !!v.italic, !!v.underline, !!v.strike, !!v.allCaps, !!v.smallCaps, v.color !== void 0, v.lineTwentieths !== void 0, v.shadingHex !== void 0, v.borderTop !== void 0, v.borderBottom !== void 0]);
  w.utf16(v.fontFamily);
  w.f64(v.sizePt);
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
  w.f64(v.charSpacingTwips);
  w.utf16(v.alignment);
  w.f64(v.spaceBeforeTwips);
  w.f64(v.spaceAfterTwips);
  if (v.lineTwentieths !== void 0) {
    w.f64(v.lineTwentieths);
  }
  w.f64(v.indentLeftTwips);
  w.f64(v.indentRightTwips);
  w.f64(v.indentFirstLineTwips);
  if (v.shadingHex !== void 0) {
    w.utf16(v.shadingHex);
  }
  if (v.borderTop !== void 0) {
    w.utf16(v.borderTop);
  }
  if (v.borderBottom !== void 0) {
    w.utf16(v.borderBottom);
  }
}
function readStyleLookW(r, t) {
  void t;
  const bm = r.bitmap(11);
  const f_font_family = r.utf16();
  const f_size_pt = r.f64();
  const f_bold = bitAt(bm, 0);
  const f_italic = bitAt(bm, 1);
  const f_underline = bitAt(bm, 2);
  const f_strike = bitAt(bm, 3);
  const f_all_caps = bitAt(bm, 4);
  const f_small_caps = bitAt(bm, 5);
  let f_color;
  if (bitAt(bm, 6)) f_color = r.utf16();
  const f_char_spacing_twips = r.f64();
  const f_alignment = r.utf16();
  const f_space_before_twips = r.f64();
  const f_space_after_twips = r.f64();
  let f_line_twentieths;
  if (bitAt(bm, 7)) f_line_twentieths = r.f64();
  const f_indent_left_twips = r.f64();
  const f_indent_right_twips = r.f64();
  const f_indent_first_line_twips = r.f64();
  let f_shading_hex;
  if (bitAt(bm, 8)) f_shading_hex = r.utf16();
  let f_border_top;
  if (bitAt(bm, 9)) f_border_top = r.utf16();
  let f_border_bottom;
  if (bitAt(bm, 10)) f_border_bottom = r.utf16();
  const o = { fontFamily: f_font_family, sizePt: f_size_pt, bold: f_bold, italic: f_italic, underline: f_underline, strike: f_strike, allCaps: f_all_caps, smallCaps: f_small_caps, charSpacingTwips: f_char_spacing_twips, alignment: f_alignment, spaceBeforeTwips: f_space_before_twips, spaceAfterTwips: f_space_after_twips, indentLeftTwips: f_indent_left_twips, indentRightTwips: f_indent_right_twips, indentFirstLineTwips: f_indent_first_line_twips };
  if (f_color !== void 0) o.color = f_color;
  if (f_line_twentieths !== void 0) o.lineTwentieths = f_line_twentieths;
  if (f_shading_hex !== void 0) o.shadingHex = f_shading_hex;
  if (f_border_top !== void 0) o.borderTop = f_border_top;
  if (f_border_bottom !== void 0) o.borderBottom = f_border_bottom;
  return o;
}
function writeQRunPropsAt(w, v, t) {
  void t;
  writeDocPosition(w, v.pos, t);
}
function readQRunPropsAt(r, t) {
  void t;
  const f_pos = readDocPosition(r, t);
  const o = { pos: f_pos };
  return o;
}
function writeQParaPropsAt(w, v, t) {
  void t;
  w.u32(v.para);
}
function readQParaPropsAt(r, t) {
  void t;
  const f_para = r.u32();
  const o = { para: f_para };
  return o;
}
function writeShellLine(w, v, t) {
  void t;
  w.bitmap([v.xf !== void 0]);
  w.u32(v.para);
  w.u32(v.page);
  w.f64(v.x);
  w.f64(v.y);
  w.f64(v.height);
  w.f64(v.baseline);
  w.f64(v.width);
  w.u32(v.start);
  w.u32(v.end);
  if (v.xf !== void 0) {
    w.len(v.xf.length);
    for (const e0 of v.xf) {
      w.f64(e0);
    }
  }
  w.len(v.o.length);
  for (const e0 of v.o) {
    w.u32(e0);
  }
  w.len(v.cx.length);
  for (const e0 of v.cx) {
    w.f64(e0);
  }
  w.len(v.cw.length);
  for (const e0 of v.cw) {
    w.f64(e0);
  }
}
function readShellLine(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_para = r.u32();
  const f_page = r.u32();
  const f_x = r.f64();
  const f_y = r.f64();
  const f_height = r.f64();
  const f_baseline = r.f64();
  const f_width = r.f64();
  const f_start = r.u32();
  const f_end = r.u32();
  let f_xf;
  if (bitAt(bm, 0)) f_xf = r.list(64, () => r.f64());
  const f_o = r.list(8, () => r.u32());
  const f_cx = r.list(64, () => r.f64());
  const f_cw = r.list(64, () => r.f64());
  const o = { para: f_para, page: f_page, x: f_x, y: f_y, height: f_height, baseline: f_baseline, width: f_width, start: f_start, end: f_end, o: f_o, cx: f_cx, cw: f_cw };
  if (f_xf !== void 0) o.xf = f_xf;
  return o;
}
function writeATableSelection(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTableSel(w, v.value, t);
  }
}
function readATableSelection(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTableSel(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQHasBookmark(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readQHasBookmark(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeQBookmarks(w, v, t) {
  void t;
  w.bitmap([!!v.hidden, !!v.byLocation]);
}
function readQBookmarks(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_hidden = bitAt(bm, 0);
  const f_by_location = bitAt(bm, 1);
  const o = { hidden: f_hidden, byLocation: f_by_location };
  return o;
}
function writeAPasteSpecialFormats(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeSpecialFormats(w, v.value, t);
  }
}
function readAPasteSpecialFormats(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readSpecialFormats(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeALastPasteRange(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writePasteRange(w, v.value, t);
  }
}
function readALastPasteRange(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readPasteRange(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeALinkSourceName(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.utf16(v.value);
  }
}
function readALinkSourceName(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.utf16();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeAFloatSelection(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.u32(v.value);
  }
}
function readAFloatSelection(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.u32();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQSelectedObjectState(w, v, t) {
  void t;
  w.bitmap([!!v.wantImage]);
}
function readQSelectedObjectState(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_want_image = bitAt(bm, 0);
  const o = { wantImage: f_want_image };
  return o;
}
function writeASelectedObjectState(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeObjectState(w, v.value, t);
  }
}
function readASelectedObjectState(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readObjectState(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQFindQueryError(w, v, t) {
  void t;
  writeFindQuery(w, v.q, t);
}
function readQFindQueryError(r, t) {
  void t;
  const f_q = readFindQuery(r, t);
  const o = { q: f_q };
  return o;
}
function writeAFindQueryError(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeQueryError(w, v.value, t);
  }
}
function readAFindQueryError(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readQueryError(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQHeaderFooterOptions(w, v, t) {
  void t;
  writeHfAt(w, v.at, t);
}
function readQHeaderFooterOptions(r, t) {
  void t;
  const f_at = readHfAt(r, t);
  const o = { at: f_at };
  return o;
}
function writeQPageNumberFormat(w, v, t) {
  void t;
  writeHfAt(w, v.at, t);
}
function readQPageNumberFormat(r, t) {
  void t;
  const f_at = readHfAt(r, t);
  const o = { at: f_at };
  return o;
}
function writeQHfPartOfRef(w, v, t) {
  void t;
  writeHfKind(w, v.kind, t);
  w.utf16(v.rid);
}
function readQHfPartOfRef(r, t) {
  void t;
  const f_kind = readHfKind(r, t);
  const f_rid = r.utf16();
  const o = { kind: f_kind, rid: f_rid };
  return o;
}
function writeAHfPartOfRef(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.u32(v.value);
  }
}
function readAHfPartOfRef(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.u32();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQHeaderFooterTemplates(w, v, t) {
  void t;
  writeHfGallery(w, v.gallery, t);
  writePageLang(w, v.lang, t);
}
function readQHeaderFooterTemplates(r, t) {
  void t;
  const f_gallery = readHfGallery(r, t);
  const f_lang = readPageLang(r, t);
  const o = { gallery: f_gallery, lang: f_lang };
  return o;
}
function writeANavigationResult(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeF9Result(w, v.value, t);
  }
}
function readANavigationResult(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readF9Result(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeAEditingNote(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTupBoolF64(w, v.value, t);
  }
}
function readAEditingNote(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTupBoolF64(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQNoteRefs(w, v, t) {
  void t;
  w.bitmap([v.kind !== void 0]);
  if (v.kind !== void 0) {
    w.bool(v.kind);
  }
}
function readQNoteRefs(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_kind;
  if (bitAt(bm, 0)) f_kind = r.bool();
  const o = {};
  if (f_kind !== void 0) o.kind = f_kind;
  return o;
}
function writeQNoteCount(w, v, t) {
  void t;
  w.bitmap([!!v.footnote]);
}
function readQNoteCount(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_footnote = bitAt(bm, 0);
  const o = { footnote: f_footnote };
  return o;
}
function writeQNoteOptions(w, v, t) {
  void t;
  w.bitmap([!!v.footnote]);
}
function readQNoteOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_footnote = bitAt(bm, 0);
  const o = { footnote: f_footnote };
  return o;
}
function writeQCoverPages(w, v, t) {
  void t;
  writePageLang(w, v.lang, t);
}
function readQCoverPages(r, t) {
  void t;
  const f_lang = readPageLang(r, t);
  const o = { lang: f_lang };
  return o;
}
function writeQWatermark(w, v, t) {
  void t;
  writeHfAt(w, v.at, t);
}
function readQWatermark(r, t) {
  void t;
  const f_at = readHfAt(r, t);
  const o = { at: f_at };
  return o;
}
function writeAWatermark(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTupWatermarkInfoOptBytes(w, v.value, t);
  }
}
function readAWatermark(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTupWatermarkInfoOptBytes(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQWatermarkTexts(w, v, t) {
  void t;
  writePageLang(w, v.lang, t);
}
function readQWatermarkTexts(r, t) {
  void t;
  const f_lang = readPageLang(r, t);
  const o = { lang: f_lang };
  return o;
}
function writeQWatermarkGalleryEntries(w, v, t) {
  void t;
  writePageLang(w, v.lang, t);
}
function readQWatermarkGalleryEntries(r, t) {
  void t;
  const f_lang = readPageLang(r, t);
  const o = { lang: f_lang };
  return o;
}
function writeAReferencesResult(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeF10Result(w, v.value, t);
  }
}
function readAReferencesResult(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readF10Result(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeARefSeed(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.f64(v.value);
  }
}
function readARefSeed(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.f64();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQCaptionNumbering(w, v, t) {
  void t;
  w.utf16(v.label);
}
function readQCaptionNumbering(r, t) {
  void t;
  const f_label = r.utf16();
  const o = { label: f_label };
  return o;
}
function writeAAutoCaption(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeAutoCaptionCfg(w, v.value, t);
  }
}
function readAAutoCaption(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readAutoCaptionCfg(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeACaptionTarget(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeCaptionTarget(w, v.value, t);
  }
}
function readACaptionTarget(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readCaptionTarget(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQCrossReferenceKinds(w, v, t) {
  void t;
  writeCrossRefType(w, v.ty, t);
}
function readQCrossReferenceKinds(r, t) {
  void t;
  const f_ty = readCrossRefType(r, t);
  const o = { ty: f_ty };
  return o;
}
function writeQCrossReferenceItems(w, v, t) {
  void t;
  w.bitmap([v.label !== void 0]);
  writeCrossRefType(w, v.ty, t);
  if (v.label !== void 0) {
    w.utf16(v.label);
  }
}
function readQCrossReferenceItems(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_ty = readCrossRefType(r, t);
  let f_label;
  if (bitAt(bm, 0)) f_label = r.utf16();
  const o = { ty: f_ty };
  if (f_label !== void 0) o.label = f_label;
  return o;
}
function writeQNextCaptionNumber(w, v, t) {
  void t;
  w.utf16(v.label);
}
function readQNextCaptionNumber(r, t) {
  void t;
  const f_label = r.utf16();
  const o = { label: f_label };
  return o;
}
function writeQDateTimeFormats(w, v, t) {
  void t;
  w.bitmap([v.lang !== void 0]);
  if (v.lang !== void 0) {
    writeUiLang(w, v.lang, t);
  }
}
function readQDateTimeFormats(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_lang;
  if (bitAt(bm, 0)) f_lang = readUiLang(r, t);
  const o = {};
  if (f_lang !== void 0) o.lang = f_lang;
  return o;
}
function writeAManualHyphenationState(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeManualHyphState(w, v.value, t);
  }
}
function readAManualHyphenationState(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readManualHyphState(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeAManualHyphenationFrom(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeDocRange(w, v.value, t);
  }
}
function readAManualHyphenationFrom(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readDocRange(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeATableOfFiguresOptions(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTableOfFiguresOptions(w, v.value, t);
  }
}
function readATableOfFiguresOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTableOfFiguresOptions(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeATableOfContentsOptions(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTableOfContentsOptions(w, v.value, t);
  }
}
function readATableOfContentsOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTableOfContentsOptions(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQAuthorColorOf(w, v, t) {
  void t;
  w.utf16(v.author);
}
function readQAuthorColorOf(r, t) {
  void t;
  const f_author = r.utf16();
  const o = { author: f_author };
  return o;
}
function writeQPreviewFormula(w, v, t) {
  void t;
  w.bitmap([v.numberFormat !== void 0]);
  w.utf16(v.formula);
  if (v.numberFormat !== void 0) {
    w.utf16(v.numberFormat);
  }
}
function readQPreviewFormula(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_formula = r.utf16();
  let f_number_format;
  if (bitAt(bm, 0)) f_number_format = r.utf16();
  const o = { formula: f_formula };
  if (f_number_format !== void 0) o.numberFormat = f_number_format;
  return o;
}
function writeAPreviewFormula(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.utf16(v.value);
  }
}
function readAPreviewFormula(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.utf16();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeQCanonPos(w, v, t) {
  void t;
  writeDocPosition(w, v.pos, t);
}
function readQCanonPos(r, t) {
  void t;
  const f_pos = readDocPosition(r, t);
  const o = { pos: f_pos };
  return o;
}
function writeCommand(w, v, t) {
  void t;
  switch (v.t) {
    case "text":
      w.u32(0);
      writeTextCmd(w, v.v, t);
      break;
    case "context":
      w.u32(1);
      writeContextCmd(w, v.v, t);
      break;
    case "settings":
      w.u32(2);
      writeSettingsCmd(w, v.v, t);
      break;
    case "format":
      w.u32(3);
      writeFormatCmd(w, v.v, t);
      break;
    case "paragraph":
      w.u32(4);
      writeParagraphCmd(w, v.v, t);
      break;
    case "list":
      w.u32(5);
      writeListCmd(w, v.v, t);
      break;
    case "style":
      w.u32(6);
      writeStyleCmd(w, v.v, t);
      break;
    case "table":
      w.u32(7);
      writeTableCmd(w, v.v, t);
      break;
    case "section":
      w.u32(8);
      writeSectionCmd(w, v.v, t);
      break;
    case "headerFooter":
      w.u32(9);
      writeHeaderFooterCmd(w, v.v, t);
      break;
    case "note":
      w.u32(10);
      writeNoteCmd(w, v.v, t);
      break;
    case "revision":
      w.u32(11);
      writeRevisionCmd(w, v.v, t);
      break;
    case "comment":
      w.u32(12);
      writeCommentCmd(w, v.v, t);
      break;
    case "bookmark":
      w.u32(13);
      writeBookmarkCmd(w, v.v, t);
      break;
    case "drawing":
      w.u32(14);
      writeDrawingCmd(w, v.v, t);
      break;
    case "picture":
      w.u32(15);
      writePictureCmd(w, v.v, t);
      break;
    case "page":
      w.u32(16);
      writePageCmd(w, v.v, t);
      break;
    case "textLayout":
      w.u32(17);
      writeTextLayoutCmd(w, v.v, t);
      break;
    case "clipboard":
      w.u32(18);
      writeClipboardCmd(w, v.v, t);
      break;
    case "find":
      w.u32(19);
      writeFindCmd(w, v.v, t);
      break;
    case "navigation":
      w.u32(20);
      writeNavigationCmd(w, v.v, t);
      break;
    case "reference":
      w.u32(21);
      writeReferenceCmd(w, v.v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of Command`);
  }
}
function readCommand(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "text", v: readTextCmd(r, t) };
      break;
    case 1:
      out = { t: "context", v: readContextCmd(r, t) };
      break;
    case 2:
      out = { t: "settings", v: readSettingsCmd(r, t) };
      break;
    case 3:
      out = { t: "format", v: readFormatCmd(r, t) };
      break;
    case 4:
      out = { t: "paragraph", v: readParagraphCmd(r, t) };
      break;
    case 5:
      out = { t: "list", v: readListCmd(r, t) };
      break;
    case 6:
      out = { t: "style", v: readStyleCmd(r, t) };
      break;
    case 7:
      out = { t: "table", v: readTableCmd(r, t) };
      break;
    case 8:
      out = { t: "section", v: readSectionCmd(r, t) };
      break;
    case 9:
      out = { t: "headerFooter", v: readHeaderFooterCmd(r, t) };
      break;
    case 10:
      out = { t: "note", v: readNoteCmd(r, t) };
      break;
    case 11:
      out = { t: "revision", v: readRevisionCmd(r, t) };
      break;
    case 12:
      out = { t: "comment", v: readCommentCmd(r, t) };
      break;
    case 13:
      out = { t: "bookmark", v: readBookmarkCmd(r, t) };
      break;
    case 14:
      out = { t: "drawing", v: readDrawingCmd(r, t) };
      break;
    case 15:
      out = { t: "picture", v: readPictureCmd(r, t) };
      break;
    case 16:
      out = { t: "page", v: readPageCmd(r, t) };
      break;
    case 17:
      out = { t: "textLayout", v: readTextLayoutCmd(r, t) };
      break;
    case 18:
      out = { t: "clipboard", v: readClipboardCmd(r, t) };
      break;
    case 19:
      out = { t: "find", v: readFindCmd(r, t) };
      break;
    case 20:
      out = { t: "navigation", v: readNavigationCmd(r, t) };
      break;
    case 21:
      out = { t: "reference", v: readReferenceCmd(r, t) };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Command`);
  }
  return out;
}
function writeJobResultImage(w, v, t) {
  void t;
  w.bitmap([v.rgba !== void 0]);
  w.u32(v.width);
  w.u32(v.height);
  if (v.rgba !== void 0) {
    w.bytes(v.rgba);
  }
}
function readJobResultImage(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_width = r.u32();
  const f_height = r.u32();
  let f_rgba;
  if (bitAt(bm, 0)) f_rgba = r.bytes();
  const o = { width: f_width, height: f_height };
  if (f_rgba !== void 0) o.rgba = f_rgba;
  return o;
}
function writeJobResultClipboard(w, v, t) {
  void t;
  w.bitmap([v.text !== void 0, v.htmlTree !== void 0, v.fragment !== void 0, v.image !== void 0]);
  if (v.text !== void 0) {
    w.utf16(v.text);
  }
  if (v.htmlTree !== void 0) {
    w.bytes(v.htmlTree);
  }
  if (v.fragment !== void 0) {
    w.bytes(v.fragment);
  }
  if (v.image !== void 0) {
    writeClipImage(w, v.image, t);
  }
}
function readJobResultClipboard(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_text;
  if (bitAt(bm, 0)) f_text = r.utf16();
  let f_html_tree;
  if (bitAt(bm, 1)) f_html_tree = r.bytes();
  let f_fragment;
  if (bitAt(bm, 2)) f_fragment = r.bytes();
  let f_image;
  if (bitAt(bm, 3)) f_image = readClipImage(r, t);
  const o = {};
  if (f_text !== void 0) o.text = f_text;
  if (f_html_tree !== void 0) o.htmlTree = f_html_tree;
  if (f_fragment !== void 0) o.fragment = f_fragment;
  if (f_image !== void 0) o.image = f_image;
  return o;
}
function writeJobResultRendered(w, v, t) {
  void t;
  w.bytes(v.png);
  w.f64(v.widthTwips);
  w.f64(v.heightTwips);
}
function readJobResultRendered(r, t) {
  void t;
  const f_png = r.bytes();
  const f_width_twips = r.f64();
  const f_height_twips = r.f64();
  const o = { png: f_png, widthTwips: f_width_twips, heightTwips: f_height_twips };
  return o;
}
function writeJobResult(w, v, t) {
  void t;
  switch (v.t) {
    case "image":
      w.u32(0);
      writeJobResultImage(w, v, t);
      break;
    case "bytes":
      w.u32(1);
      w.bytes(v.v);
      break;
    case "clipboard":
      w.u32(2);
      writeJobResultClipboard(w, v, t);
      break;
    case "rendered":
      w.u32(3);
      writeJobResultRendered(w, v, t);
      break;
    case "failed":
      w.u32(4);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of JobResult`);
  }
}
function readJobResult(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readJobResultImage(r, t), { t: "image" });
      break;
    case 1:
      out = { t: "bytes", v: r.bytes() };
      break;
    case 2:
      out = Object.assign(readJobResultClipboard(r, t), { t: "clipboard" });
      break;
    case 3:
      out = Object.assign(readJobResultRendered(r, t), { t: "rendered" });
      break;
    case 4:
      out = { t: "failed" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of JobResult`);
  }
  return out;
}
function writeLocalNow(w, v, t) {
  void t;
  writeDateParts(w, v.local, t);
  writeDateParts(w, v.utc, t);
}
function readLocalNow(r, t) {
  void t;
  const f_local = readDateParts(r, t);
  const f_utc = readDateParts(r, t);
  const o = { local: f_local, utc: f_utc };
  return o;
}
function writeTextCmdType(w, v, t) {
  void t;
  w.utf16(v.text);
}
function readTextCmdType(r, t) {
  void t;
  const f_text = r.utf16();
  const o = { text: f_text };
  return o;
}
function writeTextCmdSetSelection(w, v, t) {
  void t;
  writeDocPosition(w, v.anchor, t);
  writeDocPosition(w, v.focus, t);
}
function readTextCmdSetSelection(r, t) {
  void t;
  const f_anchor = readDocPosition(r, t);
  const f_focus = readDocPosition(r, t);
  const o = { anchor: f_anchor, focus: f_focus };
  return o;
}
function writeTextCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "type":
      w.u32(0);
      writeTextCmdType(w, v, t);
      break;
    case "enter":
      w.u32(1);
      break;
    case "backspace":
      w.u32(2);
      break;
    case "delete":
      w.u32(3);
      break;
    case "setSelection":
      w.u32(4);
      writeTextCmdSetSelection(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of TextCmd`);
  }
}
function readTextCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readTextCmdType(r, t), { t: "type" });
      break;
    case 1:
      out = { t: "enter" };
      break;
    case 2:
      out = { t: "backspace" };
      break;
    case 3:
      out = { t: "delete" };
      break;
    case 4:
      out = Object.assign(readTextCmdSetSelection(r, t), { t: "setSelection" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of TextCmd`);
  }
  return out;
}
function writeContextCmdEnterCell(w, v, t) {
  void t;
  w.bitmap([v.caret !== void 0]);
  w.u32(v.anchor);
  w.len(v.hops.length);
  for (const e0 of v.hops) {
    writeCellHop(w, e0, t);
  }
  if (v.caret !== void 0) {
    writeDocPosition(w, v.caret, t);
  }
}
function readContextCmdEnterCell(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_anchor = r.u32();
  const f_hops = r.list(24, () => readCellHop(r, t));
  let f_caret;
  if (bitAt(bm, 0)) f_caret = readDocPosition(r, t);
  const o = { anchor: f_anchor, hops: f_hops };
  if (f_caret !== void 0) o.caret = f_caret;
  return o;
}
function writeContextCmdEnterNote(w, v, t) {
  void t;
  w.bitmap([!!v.footnote, v.caret !== void 0, !!v.atEnd]);
  w.f64(v.id);
  if (v.caret !== void 0) {
    writeDocPosition(w, v.caret, t);
  }
}
function readContextCmdEnterNote(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_footnote = bitAt(bm, 0);
  const f_id = r.f64();
  let f_caret;
  if (bitAt(bm, 1)) f_caret = readDocPosition(r, t);
  const f_at_end = bitAt(bm, 2);
  const o = { footnote: f_footnote, id: f_id, atEnd: f_at_end };
  if (f_caret !== void 0) o.caret = f_caret;
  return o;
}
function writeContextCmdEnterHeaderFooter(w, v, t) {
  void t;
  w.u32(v.part);
  w.u32(v.page);
}
function readContextCmdEnterHeaderFooter(r, t) {
  void t;
  const f_part = r.u32();
  const f_page = r.u32();
  const o = { part: f_part, page: f_page };
  return o;
}
function writeContextCmdEnterTextbox(w, v, t) {
  void t;
  w.u32(v.para);
  w.u32(v.run);
  w.u32(v.host);
  w.u32(v.focus);
  w.u32(v.page);
}
function readContextCmdEnterTextbox(r, t) {
  void t;
  const f_para = r.u32();
  const f_run = r.u32();
  const f_host = r.u32();
  const f_focus = r.u32();
  const f_page = r.u32();
  const o = { para: f_para, run: f_run, host: f_host, focus: f_focus, page: f_page };
  return o;
}
function writeContextCmdEnterTextboxAt(w, v, t) {
  void t;
  w.u32(v.focus);
  w.u32(v.page);
}
function readContextCmdEnterTextboxAt(r, t) {
  void t;
  const f_focus = r.u32();
  const f_page = r.u32();
  const o = { focus: f_focus, page: f_page };
  return o;
}
function writeContextCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "enterCell":
      w.u32(0);
      writeContextCmdEnterCell(w, v, t);
      break;
    case "exitCell":
      w.u32(1);
      break;
    case "enterNote":
      w.u32(2);
      writeContextCmdEnterNote(w, v, t);
      break;
    case "exitNote":
      w.u32(3);
      break;
    case "enterHeaderFooter":
      w.u32(4);
      writeContextCmdEnterHeaderFooter(w, v, t);
      break;
    case "exitHeaderFooter":
      w.u32(5);
      break;
    case "enterTextbox":
      w.u32(6);
      writeContextCmdEnterTextbox(w, v, t);
      break;
    case "exitTextbox":
      w.u32(7);
      break;
    case "enterTextboxAt":
      w.u32(8);
      writeContextCmdEnterTextboxAt(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ContextCmd`);
  }
}
function readContextCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readContextCmdEnterCell(r, t), { t: "enterCell" });
      break;
    case 1:
      out = { t: "exitCell" };
      break;
    case 2:
      out = Object.assign(readContextCmdEnterNote(r, t), { t: "enterNote" });
      break;
    case 3:
      out = { t: "exitNote" };
      break;
    case 4:
      out = Object.assign(readContextCmdEnterHeaderFooter(r, t), { t: "enterHeaderFooter" });
      break;
    case 5:
      out = { t: "exitHeaderFooter" };
      break;
    case 6:
      out = Object.assign(readContextCmdEnterTextbox(r, t), { t: "enterTextbox" });
      break;
    case 7:
      out = { t: "exitTextbox" };
      break;
    case 8:
      out = Object.assign(readContextCmdEnterTextboxAt(r, t), { t: "enterTextboxAt" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ContextCmd`);
  }
  return out;
}
function writeSettingsCmdSetTracking(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
}
function readSettingsCmdSetTracking(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const o = { on: f_on };
  return o;
}
function writeSettingsCmdSetAuthor(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readSettingsCmdSetAuthor(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeSettingsCmdSetProtected(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
}
function readSettingsCmdSetProtected(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const o = { on: f_on };
  return o;
}
function writeSettingsCmdSetReadView(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
}
function readSettingsCmdSetReadView(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const o = { on: f_on };
  return o;
}
function writeSettingsCmdSetMarkup(w, v, t) {
  void t;
  writeMarkupMode(w, v.mode, t);
}
function readSettingsCmdSetMarkup(r, t) {
  void t;
  const f_mode = readMarkupMode(r, t);
  const o = { mode: f_mode };
  return o;
}
function writeSettingsCmdSetPolicy(w, v, t) {
  void t;
  w.bitmap([v.policy !== void 0]);
  if (v.policy !== void 0) {
    writeFormattingPolicy(w, v.policy, t);
  }
}
function readSettingsCmdSetPolicy(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_policy;
  if (bitAt(bm, 0)) f_policy = readFormattingPolicy(r, t);
  const o = {};
  if (f_policy !== void 0) o.policy = f_policy;
  return o;
}
function writeSettingsCmdSetLinkSchemes(w, v, t) {
  void t;
  w.bitmap([v.schemes !== void 0]);
  if (v.schemes !== void 0) {
    w.len(v.schemes.length);
    for (const e0 of v.schemes) {
      w.utf16(e0);
    }
  }
}
function readSettingsCmdSetLinkSchemes(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_schemes;
  if (bitAt(bm, 0)) f_schemes = r.list(8, () => r.utf16());
  const o = {};
  if (f_schemes !== void 0) o.schemes = f_schemes;
  return o;
}
function writeSettingsCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "setTracking":
      w.u32(0);
      writeSettingsCmdSetTracking(w, v, t);
      break;
    case "setAuthor":
      w.u32(1);
      writeSettingsCmdSetAuthor(w, v, t);
      break;
    case "setProtected":
      w.u32(2);
      writeSettingsCmdSetProtected(w, v, t);
      break;
    case "setReadView":
      w.u32(3);
      writeSettingsCmdSetReadView(w, v, t);
      break;
    case "setMarkup":
      w.u32(4);
      writeSettingsCmdSetMarkup(w, v, t);
      break;
    case "setPolicy":
      w.u32(5);
      writeSettingsCmdSetPolicy(w, v, t);
      break;
    case "setLinkSchemes":
      w.u32(6);
      writeSettingsCmdSetLinkSchemes(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of SettingsCmd`);
  }
}
function readSettingsCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readSettingsCmdSetTracking(r, t), { t: "setTracking" });
      break;
    case 1:
      out = Object.assign(readSettingsCmdSetAuthor(r, t), { t: "setAuthor" });
      break;
    case 2:
      out = Object.assign(readSettingsCmdSetProtected(r, t), { t: "setProtected" });
      break;
    case 3:
      out = Object.assign(readSettingsCmdSetReadView(r, t), { t: "setReadView" });
      break;
    case 4:
      out = Object.assign(readSettingsCmdSetMarkup(r, t), { t: "setMarkup" });
      break;
    case 5:
      out = Object.assign(readSettingsCmdSetPolicy(r, t), { t: "setPolicy" });
      break;
    case 6:
      out = Object.assign(readSettingsCmdSetLinkSchemes(r, t), { t: "setLinkSchemes" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SettingsCmd`);
  }
  return out;
}
function writeFormatCmdToggleRunProp(w, v, t) {
  void t;
  writeRunToggle(w, v.key, t);
  w.utf16(v.button);
}
function readFormatCmdToggleRunProp(r, t) {
  void t;
  const f_key = readRunToggle(r, t);
  const f_button = r.utf16();
  const o = { key: f_key, button: f_button };
  return o;
}
function writeFormatCmdToggleUnderline(w, v, t) {
  void t;
  w.bitmap([v.style !== void 0]);
  if (v.style !== void 0) {
    w.utf16(v.style);
  }
  w.utf16(v.button);
}
function readFormatCmdToggleUnderline(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_style;
  if (bitAt(bm, 0)) f_style = r.utf16();
  const f_button = r.utf16();
  const o = { button: f_button };
  if (f_style !== void 0) o.style = f_style;
  return o;
}
function writeFormatCmdSetUnderline(w, v, t) {
  void t;
  w.utf16(v.style);
}
function readFormatCmdSetUnderline(r, t) {
  void t;
  const f_style = r.utf16();
  const o = { style: f_style };
  return o;
}
function writeFormatCmdSetUnderlineColor(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  if (v.color !== void 0) {
    writeColorArg(w, v.color, t);
  }
  w.utf16(v.button);
}
function readFormatCmdSetUnderlineColor(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_color;
  if (bitAt(bm, 0)) f_color = readColorArg(r, t);
  const f_button = r.utf16();
  const o = { button: f_button };
  if (f_color !== void 0) o.color = f_color;
  return o;
}
function writeFormatCmdSetTextEffects(w, v, t) {
  void t;
  w.len(v.patch.length);
  for (const e0 of v.patch) {
    writeFxPart(w, e0, t);
  }
}
function readFormatCmdSetTextEffects(r, t) {
  void t;
  const f_patch = r.list(16, () => readFxPart(r, t));
  const o = { patch: f_patch };
  return o;
}
function writeFormatCmdApplyTextEffectPreset(w, v, t) {
  void t;
  w.bitmap([v.index !== void 0]);
  if (v.index !== void 0) {
    w.f64(v.index);
  }
}
function readFormatCmdApplyTextEffectPreset(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_index;
  if (bitAt(bm, 0)) f_index = r.f64();
  const o = {};
  if (f_index !== void 0) o.index = f_index;
  return o;
}
function writeFormatCmdSetOpenType(w, v, t) {
  void t;
  w.len(v.patch.length);
  for (const e0 of v.patch) {
    writeOtPart(w, e0, t);
  }
}
function readFormatCmdSetOpenType(r, t) {
  void t;
  const f_patch = r.list(16, () => readOtPart(r, t));
  const o = { patch: f_patch };
  return o;
}
function writeFormatCmdSetTextGradient(w, v, t) {
  void t;
  w.bitmap([v.v !== void 0]);
  if (v.v !== void 0) {
    writeGradientArg(w, v.v, t);
  }
}
function readFormatCmdSetTextGradient(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_v;
  if (bitAt(bm, 0)) f_v = readGradientArg(r, t);
  const o = {};
  if (f_v !== void 0) o.v = f_v;
  return o;
}
function writeFormatCmdSetFontFormat(w, v, t) {
  void t;
  writeFontFormat(w, v.f, t);
}
function readFormatCmdSetFontFormat(r, t) {
  void t;
  const f_f = readFontFormat(r, t);
  const o = { f: f_f };
  return o;
}
function writeFormatCmdToggleVertAlign(w, v, t) {
  void t;
  writeVertKind(w, v.kind, t);
}
function readFormatCmdToggleVertAlign(r, t) {
  void t;
  const f_kind = readVertKind(r, t);
  const o = { kind: f_kind };
  return o;
}
function writeFormatCmdSetFontSize(w, v, t) {
  void t;
  w.f64(v.pt);
}
function readFormatCmdSetFontSize(r, t) {
  void t;
  const f_pt = r.f64();
  const o = { pt: f_pt };
  return o;
}
function writeFormatCmdGrowFont(w, v, t) {
  void t;
  w.f64(v.delta);
}
function readFormatCmdGrowFont(r, t) {
  void t;
  const f_delta = r.f64();
  const o = { delta: f_delta };
  return o;
}
function writeFormatCmdSetFontFamily(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readFormatCmdSetFontFamily(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeFormatCmdSetColor(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  if (v.color !== void 0) {
    writeColorArg(w, v.color, t);
  }
}
function readFormatCmdSetColor(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_color;
  if (bitAt(bm, 0)) f_color = readColorArg(r, t);
  const o = {};
  if (f_color !== void 0) o.color = f_color;
  return o;
}
function writeFormatCmdSetHighlight(w, v, t) {
  void t;
  w.bitmap([v.name !== void 0]);
  if (v.name !== void 0) {
    w.utf16(v.name);
  }
}
function readFormatCmdSetHighlight(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_name;
  if (bitAt(bm, 0)) f_name = r.utf16();
  const o = {};
  if (f_name !== void 0) o.name = f_name;
  return o;
}
function writeFormatCmdChangeCase(w, v, t) {
  void t;
  writeCaseMode(w, v.mode, t);
}
function readFormatCmdChangeCase(r, t) {
  void t;
  const f_mode = readCaseMode(r, t);
  const o = { mode: f_mode };
  return o;
}
function writeFormatCmdSetCharSpacing(w, v, t) {
  void t;
  w.bitmap([v.twips !== void 0]);
  if (v.twips !== void 0) {
    w.f64(v.twips);
  }
}
function readFormatCmdSetCharSpacing(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_twips;
  if (bitAt(bm, 0)) f_twips = r.f64();
  const o = {};
  if (f_twips !== void 0) o.twips = f_twips;
  return o;
}
function writeFormatCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "toggleRunProp":
      w.u32(0);
      writeFormatCmdToggleRunProp(w, v, t);
      break;
    case "toggleUnderline":
      w.u32(1);
      writeFormatCmdToggleUnderline(w, v, t);
      break;
    case "setUnderline":
      w.u32(2);
      writeFormatCmdSetUnderline(w, v, t);
      break;
    case "setUnderlineColor":
      w.u32(3);
      writeFormatCmdSetUnderlineColor(w, v, t);
      break;
    case "setTextEffects":
      w.u32(4);
      writeFormatCmdSetTextEffects(w, v, t);
      break;
    case "applyTextEffectPreset":
      w.u32(5);
      writeFormatCmdApplyTextEffectPreset(w, v, t);
      break;
    case "setOpenType":
      w.u32(6);
      writeFormatCmdSetOpenType(w, v, t);
      break;
    case "setTextGradient":
      w.u32(7);
      writeFormatCmdSetTextGradient(w, v, t);
      break;
    case "setFontFormat":
      w.u32(8);
      writeFormatCmdSetFontFormat(w, v, t);
      break;
    case "toggleVertAlign":
      w.u32(9);
      writeFormatCmdToggleVertAlign(w, v, t);
      break;
    case "setFontSize":
      w.u32(10);
      writeFormatCmdSetFontSize(w, v, t);
      break;
    case "growFont":
      w.u32(11);
      writeFormatCmdGrowFont(w, v, t);
      break;
    case "setFontFamily":
      w.u32(12);
      writeFormatCmdSetFontFamily(w, v, t);
      break;
    case "setColor":
      w.u32(13);
      writeFormatCmdSetColor(w, v, t);
      break;
    case "setHighlight":
      w.u32(14);
      writeFormatCmdSetHighlight(w, v, t);
      break;
    case "clearFormatting":
      w.u32(15);
      break;
    case "changeCase":
      w.u32(16);
      writeFormatCmdChangeCase(w, v, t);
      break;
    case "setCharSpacing":
      w.u32(17);
      writeFormatCmdSetCharSpacing(w, v, t);
      break;
    case "selectSimilarFormatting":
      w.u32(18);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of FormatCmd`);
  }
}
function readFormatCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readFormatCmdToggleRunProp(r, t), { t: "toggleRunProp" });
      break;
    case 1:
      out = Object.assign(readFormatCmdToggleUnderline(r, t), { t: "toggleUnderline" });
      break;
    case 2:
      out = Object.assign(readFormatCmdSetUnderline(r, t), { t: "setUnderline" });
      break;
    case 3:
      out = Object.assign(readFormatCmdSetUnderlineColor(r, t), { t: "setUnderlineColor" });
      break;
    case 4:
      out = Object.assign(readFormatCmdSetTextEffects(r, t), { t: "setTextEffects" });
      break;
    case 5:
      out = Object.assign(readFormatCmdApplyTextEffectPreset(r, t), { t: "applyTextEffectPreset" });
      break;
    case 6:
      out = Object.assign(readFormatCmdSetOpenType(r, t), { t: "setOpenType" });
      break;
    case 7:
      out = Object.assign(readFormatCmdSetTextGradient(r, t), { t: "setTextGradient" });
      break;
    case 8:
      out = Object.assign(readFormatCmdSetFontFormat(r, t), { t: "setFontFormat" });
      break;
    case 9:
      out = Object.assign(readFormatCmdToggleVertAlign(r, t), { t: "toggleVertAlign" });
      break;
    case 10:
      out = Object.assign(readFormatCmdSetFontSize(r, t), { t: "setFontSize" });
      break;
    case 11:
      out = Object.assign(readFormatCmdGrowFont(r, t), { t: "growFont" });
      break;
    case 12:
      out = Object.assign(readFormatCmdSetFontFamily(r, t), { t: "setFontFamily" });
      break;
    case 13:
      out = Object.assign(readFormatCmdSetColor(r, t), { t: "setColor" });
      break;
    case 14:
      out = Object.assign(readFormatCmdSetHighlight(r, t), { t: "setHighlight" });
      break;
    case 15:
      out = { t: "clearFormatting" };
      break;
    case 16:
      out = Object.assign(readFormatCmdChangeCase(r, t), { t: "changeCase" });
      break;
    case 17:
      out = Object.assign(readFormatCmdSetCharSpacing(r, t), { t: "setCharSpacing" });
      break;
    case 18:
      out = { t: "selectSimilarFormatting" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of FormatCmd`);
  }
  return out;
}
function writeParagraphCmdSetAlignment(w, v, t) {
  void t;
  w.utf16(v.alignment);
}
function readParagraphCmdSetAlignment(r, t) {
  void t;
  const f_alignment = r.utf16();
  const o = { alignment: f_alignment };
  return o;
}
function writeParagraphCmdIndent(w, v, t) {
  void t;
  w.i32(v.delta);
}
function readParagraphCmdIndent(r, t) {
  void t;
  const f_delta = r.i32();
  const o = { delta: f_delta };
  return o;
}
function writeParagraphCmdSetLineSpacing(w, v, t) {
  void t;
  w.f64(v.line);
}
function readParagraphCmdSetLineSpacing(r, t) {
  void t;
  const f_line = r.f64();
  const o = { line: f_line };
  return o;
}
function writeParagraphCmdSetSpaceAfter(w, v, t) {
  void t;
  w.bitmap([v.twips !== void 0]);
  if (v.twips !== void 0) {
    w.f64(v.twips);
  }
}
function readParagraphCmdSetSpaceAfter(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_twips;
  if (bitAt(bm, 0)) f_twips = r.f64();
  const o = {};
  if (f_twips !== void 0) o.twips = f_twips;
  return o;
}
function writeParagraphCmdSetSpaceBefore(w, v, t) {
  void t;
  w.bitmap([v.twips !== void 0]);
  if (v.twips !== void 0) {
    w.f64(v.twips);
  }
}
function readParagraphCmdSetSpaceBefore(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_twips;
  if (bitAt(bm, 0)) f_twips = r.f64();
  const o = {};
  if (f_twips !== void 0) o.twips = f_twips;
  return o;
}
function writeParagraphCmdSetShading(w, v, t) {
  void t;
  w.bitmap([v.hex !== void 0]);
  if (v.hex !== void 0) {
    w.utf16(v.hex);
  }
}
function readParagraphCmdSetShading(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_hex;
  if (bitAt(bm, 0)) f_hex = r.utf16();
  const o = {};
  if (f_hex !== void 0) o.hex = f_hex;
  return o;
}
function writeParagraphCmdSetSpecialIndent(w, v, t) {
  void t;
  writeSpecialIndent(w, v.kind, t);
}
function readParagraphCmdSetSpecialIndent(r, t) {
  void t;
  const f_kind = readSpecialIndent(r, t);
  const o = { kind: f_kind };
  return o;
}
function writeParagraphCmdSetIndentRight(w, v, t) {
  void t;
  w.bitmap([v.twips !== void 0]);
  if (v.twips !== void 0) {
    w.f64(v.twips);
  }
}
function readParagraphCmdSetIndentRight(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_twips;
  if (bitAt(bm, 0)) f_twips = r.f64();
  const o = {};
  if (f_twips !== void 0) o.twips = f_twips;
  return o;
}
function writeParagraphCmdSetParagraphIndents(w, v, t) {
  void t;
  writeIndentPatch(w, v.ind, t);
}
function readParagraphCmdSetParagraphIndents(r, t) {
  void t;
  const f_ind = readIndentPatch(r, t);
  const o = { ind: f_ind };
  return o;
}
function writeParagraphCmdSetTabStops(w, v, t) {
  void t;
  w.bitmap([v.only !== void 0]);
  w.len(v.tabs.length);
  for (const e0 of v.tabs) {
    writeTabStopInfo(w, e0, t);
  }
  if (v.only !== void 0) {
    writeTabOnly(w, v.only, t);
  }
}
function readParagraphCmdSetTabStops(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_tabs = r.list(80, () => readTabStopInfo(r, t));
  let f_only;
  if (bitAt(bm, 0)) f_only = readTabOnly(r, t);
  const o = { tabs: f_tabs };
  if (f_only !== void 0) o.only = f_only;
  return o;
}
function writeParagraphCmdSetParagraphFlow(w, v, t) {
  void t;
  writeFlowArgs(w, v.f, t);
}
function readParagraphCmdSetParagraphFlow(r, t) {
  void t;
  const f_f = readFlowArgs(r, t);
  const o = { f: f_f };
  return o;
}
function writeParagraphCmdSetParagraphLayout(w, v, t) {
  void t;
  writeLayoutArgs(w, v.v, t);
}
function readParagraphCmdSetParagraphLayout(r, t) {
  void t;
  const f_v = readLayoutArgs(r, t);
  const o = { v: f_v };
  return o;
}
function writeTupParaBorderSideOptBorderSpec(w, v, t) {
  void t;
  w.bitmap([v.f1 !== void 0]);
  writeParaBorderSide(w, v.f0, t);
  if (v.f1 !== void 0) {
    writeBorderSpec(w, v.f1, t);
  }
}
function readTupParaBorderSideOptBorderSpec(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = readParaBorderSide(r, t);
  let f_f1;
  if (bitAt(bm, 0)) f_f1 = readBorderSpec(r, t);
  const o = { f0: f_f0 };
  if (f_f1 !== void 0) o.f1 = f_f1;
  return o;
}
function writeParagraphCmdSetParagraphBorders(w, v, t) {
  void t;
  w.bitmap([v.sides !== void 0]);
  if (v.sides !== void 0) {
    w.len(v.sides.length);
    for (const e0 of v.sides) {
      writeTupParaBorderSideOptBorderSpec(w, e0, t);
    }
  }
}
function readParagraphCmdSetParagraphBorders(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_sides;
  if (bitAt(bm, 0)) f_sides = r.list(16, () => readTupParaBorderSideOptBorderSpec(r, t));
  const o = {};
  if (f_sides !== void 0) o.sides = f_sides;
  return o;
}
function writeParagraphCmdParagraphBorderPreset(w, v, t) {
  void t;
  writeBorderPreset(w, v.kind, t);
}
function readParagraphCmdParagraphBorderPreset(r, t) {
  void t;
  const f_kind = readBorderPreset(r, t);
  const o = { kind: f_kind };
  return o;
}
function writeParagraphCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "setAlignment":
      w.u32(0);
      writeParagraphCmdSetAlignment(w, v, t);
      break;
    case "indent":
      w.u32(1);
      writeParagraphCmdIndent(w, v, t);
      break;
    case "setLineSpacing":
      w.u32(2);
      writeParagraphCmdSetLineSpacing(w, v, t);
      break;
    case "setSpaceAfter":
      w.u32(3);
      writeParagraphCmdSetSpaceAfter(w, v, t);
      break;
    case "setSpaceBefore":
      w.u32(4);
      writeParagraphCmdSetSpaceBefore(w, v, t);
      break;
    case "setShading":
      w.u32(5);
      writeParagraphCmdSetShading(w, v, t);
      break;
    case "setSpecialIndent":
      w.u32(6);
      writeParagraphCmdSetSpecialIndent(w, v, t);
      break;
    case "setIndentRight":
      w.u32(7);
      writeParagraphCmdSetIndentRight(w, v, t);
      break;
    case "setParagraphIndents":
      w.u32(8);
      writeParagraphCmdSetParagraphIndents(w, v, t);
      break;
    case "setTabStops":
      w.u32(9);
      writeParagraphCmdSetTabStops(w, v, t);
      break;
    case "setParagraphFlow":
      w.u32(10);
      writeParagraphCmdSetParagraphFlow(w, v, t);
      break;
    case "setParagraphLayout":
      w.u32(11);
      writeParagraphCmdSetParagraphLayout(w, v, t);
      break;
    case "setParagraphBorders":
      w.u32(12);
      writeParagraphCmdSetParagraphBorders(w, v, t);
      break;
    case "paragraphBorderPreset":
      w.u32(13);
      writeParagraphCmdParagraphBorderPreset(w, v, t);
      break;
    case "toggleBorder":
      w.u32(14);
      break;
    case "insertHorizontalLine":
      w.u32(15);
      break;
    case "clearParagraphFormatting":
      w.u32(16);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ParagraphCmd`);
  }
}
function readParagraphCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readParagraphCmdSetAlignment(r, t), { t: "setAlignment" });
      break;
    case 1:
      out = Object.assign(readParagraphCmdIndent(r, t), { t: "indent" });
      break;
    case 2:
      out = Object.assign(readParagraphCmdSetLineSpacing(r, t), { t: "setLineSpacing" });
      break;
    case 3:
      out = Object.assign(readParagraphCmdSetSpaceAfter(r, t), { t: "setSpaceAfter" });
      break;
    case 4:
      out = Object.assign(readParagraphCmdSetSpaceBefore(r, t), { t: "setSpaceBefore" });
      break;
    case 5:
      out = Object.assign(readParagraphCmdSetShading(r, t), { t: "setShading" });
      break;
    case 6:
      out = Object.assign(readParagraphCmdSetSpecialIndent(r, t), { t: "setSpecialIndent" });
      break;
    case 7:
      out = Object.assign(readParagraphCmdSetIndentRight(r, t), { t: "setIndentRight" });
      break;
    case 8:
      out = Object.assign(readParagraphCmdSetParagraphIndents(r, t), { t: "setParagraphIndents" });
      break;
    case 9:
      out = Object.assign(readParagraphCmdSetTabStops(r, t), { t: "setTabStops" });
      break;
    case 10:
      out = Object.assign(readParagraphCmdSetParagraphFlow(r, t), { t: "setParagraphFlow" });
      break;
    case 11:
      out = Object.assign(readParagraphCmdSetParagraphLayout(r, t), { t: "setParagraphLayout" });
      break;
    case 12:
      out = Object.assign(readParagraphCmdSetParagraphBorders(r, t), { t: "setParagraphBorders" });
      break;
    case 13:
      out = Object.assign(readParagraphCmdParagraphBorderPreset(r, t), { t: "paragraphBorderPreset" });
      break;
    case 14:
      out = { t: "toggleBorder" };
      break;
    case 15:
      out = { t: "insertHorizontalLine" };
      break;
    case 16:
      out = { t: "clearParagraphFormatting" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ParagraphCmd`);
  }
  return out;
}
function writeListCmdToggleList(w, v, t) {
  void t;
  w.bitmap([!!v.bullet]);
}
function readListCmdToggleList(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_bullet = bitAt(bm, 0);
  const o = { bullet: f_bullet };
  return o;
}
function writeListCmdApplyListLibrary(w, v, t) {
  void t;
  w.bitmap([!!v.bullet, v.index !== void 0]);
  if (v.index !== void 0) {
    w.u32(v.index);
  }
}
function readListCmdApplyListLibrary(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_bullet = bitAt(bm, 0);
  let f_index;
  if (bitAt(bm, 1)) f_index = r.u32();
  const o = { bullet: f_bullet };
  if (f_index !== void 0) o.index = f_index;
  return o;
}
function writeListCmdApplyMultilevelLibrary(w, v, t) {
  void t;
  w.bitmap([v.index !== void 0]);
  if (v.index !== void 0) {
    w.u32(v.index);
  }
}
function readListCmdApplyMultilevelLibrary(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_index;
  if (bitAt(bm, 0)) f_index = r.u32();
  const o = {};
  if (f_index !== void 0) o.index = f_index;
  return o;
}
function writeListCmdApplyListLevels(w, v, t) {
  void t;
  w.len(v.levels.length);
  for (const e0 of v.levels) {
    writeListLevelSpec(w, e0, t);
  }
}
function readListCmdApplyListLevels(r, t) {
  void t;
  const f_levels = r.list(224, () => readListLevelSpec(r, t));
  const o = { levels: f_levels };
  return o;
}
function writeListCmdSetListLevel(w, v, t) {
  void t;
  w.f64(v.ilvl);
}
function readListCmdSetListLevel(r, t) {
  void t;
  const f_ilvl = r.f64();
  const o = { ilvl: f_ilvl };
  return o;
}
function writeListCmdChangeListLevel(w, v, t) {
  void t;
  w.i32(v.delta);
}
function readListCmdChangeListLevel(r, t) {
  void t;
  const f_delta = r.i32();
  const o = { delta: f_delta };
  return o;
}
function writeListCmdRestartNumbering(w, v, t) {
  void t;
  w.bitmap([v.start !== void 0]);
  if (v.start !== void 0) {
    w.f64(v.start);
  }
}
function readListCmdRestartNumbering(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_start;
  if (bitAt(bm, 0)) f_start = r.f64();
  const o = {};
  if (f_start !== void 0) o.start = f_start;
  return o;
}
function writeListCmdSetNumberingValue(w, v, t) {
  void t;
  w.bitmap([!!v.newList, v.value !== void 0]);
  if (v.value !== void 0) {
    w.f64(v.value);
  }
}
function readListCmdSetNumberingValue(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_new_list = bitAt(bm, 0);
  let f_value;
  if (bitAt(bm, 1)) f_value = r.f64();
  const o = { newList: f_new_list };
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeListCmdDefineListLevel(w, v, t) {
  void t;
  writeListLevelFormat(w, v.format, t);
}
function readListCmdDefineListLevel(r, t) {
  void t;
  const f_format = readListLevelFormat(r, t);
  const o = { format: f_format };
  return o;
}
function writeListCmdDefineMultilevelList(w, v, t) {
  void t;
  w.bitmap([!!v.forward]);
  w.len(v.levels.length);
  for (const e0 of v.levels) {
    writeListLevelSpec(w, e0, t);
  }
}
function readListCmdDefineMultilevelList(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_levels = r.list(224, () => readListLevelSpec(r, t));
  const f_forward = bitAt(bm, 0);
  const o = { levels: f_levels, forward: f_forward };
  return o;
}
function writeListCmdCreateListStyle(w, v, t) {
  void t;
  w.bitmap([!!v.apply]);
  w.utf16(v.name);
  w.len(v.levels.length);
  for (const e0 of v.levels) {
    writeListLevelSpec(w, e0, t);
  }
}
function readListCmdCreateListStyle(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_name = r.utf16();
  const f_levels = r.list(224, () => readListLevelSpec(r, t));
  const f_apply = bitAt(bm, 0);
  const o = { name: f_name, levels: f_levels, apply: f_apply };
  return o;
}
function writeListCmdApplyListStyle(w, v, t) {
  void t;
  w.utf16(v.styleId);
}
function readListCmdApplyListStyle(r, t) {
  void t;
  const f_style_id = r.utf16();
  const o = { styleId: f_style_id };
  return o;
}
function writeListCmdModifyListStyle(w, v, t) {
  void t;
  w.utf16(v.styleId);
  w.len(v.levels.length);
  for (const e0 of v.levels) {
    writeListLevelSpec(w, e0, t);
  }
}
function readListCmdModifyListStyle(r, t) {
  void t;
  const f_style_id = r.utf16();
  const f_levels = r.list(224, () => readListLevelSpec(r, t));
  const o = { styleId: f_style_id, levels: f_levels };
  return o;
}
function writeListCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "toggleList":
      w.u32(0);
      writeListCmdToggleList(w, v, t);
      break;
    case "applyListLibrary":
      w.u32(1);
      writeListCmdApplyListLibrary(w, v, t);
      break;
    case "removeList":
      w.u32(2);
      break;
    case "applyMultilevelLibrary":
      w.u32(3);
      writeListCmdApplyMultilevelLibrary(w, v, t);
      break;
    case "applyListLevels":
      w.u32(4);
      writeListCmdApplyListLevels(w, v, t);
      break;
    case "setListLevel":
      w.u32(5);
      writeListCmdSetListLevel(w, v, t);
      break;
    case "changeListLevel":
      w.u32(6);
      writeListCmdChangeListLevel(w, v, t);
      break;
    case "restartNumbering":
      w.u32(7);
      writeListCmdRestartNumbering(w, v, t);
      break;
    case "continueNumbering":
      w.u32(8);
      break;
    case "setNumberingValue":
      w.u32(9);
      writeListCmdSetNumberingValue(w, v, t);
      break;
    case "defineListLevel":
      w.u32(10);
      writeListCmdDefineListLevel(w, v, t);
      break;
    case "defineMultilevelList":
      w.u32(11);
      writeListCmdDefineMultilevelList(w, v, t);
      break;
    case "createListStyle":
      w.u32(12);
      writeListCmdCreateListStyle(w, v, t);
      break;
    case "applyListStyle":
      w.u32(13);
      writeListCmdApplyListStyle(w, v, t);
      break;
    case "modifyListStyle":
      w.u32(14);
      writeListCmdModifyListStyle(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ListCmd`);
  }
}
function readListCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readListCmdToggleList(r, t), { t: "toggleList" });
      break;
    case 1:
      out = Object.assign(readListCmdApplyListLibrary(r, t), { t: "applyListLibrary" });
      break;
    case 2:
      out = { t: "removeList" };
      break;
    case 3:
      out = Object.assign(readListCmdApplyMultilevelLibrary(r, t), { t: "applyMultilevelLibrary" });
      break;
    case 4:
      out = Object.assign(readListCmdApplyListLevels(r, t), { t: "applyListLevels" });
      break;
    case 5:
      out = Object.assign(readListCmdSetListLevel(r, t), { t: "setListLevel" });
      break;
    case 6:
      out = Object.assign(readListCmdChangeListLevel(r, t), { t: "changeListLevel" });
      break;
    case 7:
      out = Object.assign(readListCmdRestartNumbering(r, t), { t: "restartNumbering" });
      break;
    case 8:
      out = { t: "continueNumbering" };
      break;
    case 9:
      out = Object.assign(readListCmdSetNumberingValue(r, t), { t: "setNumberingValue" });
      break;
    case 10:
      out = Object.assign(readListCmdDefineListLevel(r, t), { t: "defineListLevel" });
      break;
    case 11:
      out = Object.assign(readListCmdDefineMultilevelList(r, t), { t: "defineMultilevelList" });
      break;
    case 12:
      out = Object.assign(readListCmdCreateListStyle(r, t), { t: "createListStyle" });
      break;
    case 13:
      out = Object.assign(readListCmdApplyListStyle(r, t), { t: "applyListStyle" });
      break;
    case 14:
      out = Object.assign(readListCmdModifyListStyle(r, t), { t: "modifyListStyle" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ListCmd`);
  }
  return out;
}
function writeStyleCmdApplyStyle(w, v, t) {
  void t;
  w.bitmap([v.styleId !== void 0]);
  if (v.styleId !== void 0) {
    w.utf16(v.styleId);
  }
}
function readStyleCmdApplyStyle(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_style_id;
  if (bitAt(bm, 0)) f_style_id = r.utf16();
  const o = {};
  if (f_style_id !== void 0) o.styleId = f_style_id;
  return o;
}
function writeStyleCmdCreateStyle(w, v, t) {
  void t;
  writeCreateStyleSpec(w, v.spec, t);
}
function readStyleCmdCreateStyle(r, t) {
  void t;
  const f_spec = readCreateStyleSpec(r, t);
  const o = { spec: f_spec };
  return o;
}
function writeStyleCmdModifyStyle(w, v, t) {
  void t;
  w.utf16(v.id);
  writeModifyStyleSpec(w, v.spec, t);
}
function readStyleCmdModifyStyle(r, t) {
  void t;
  const f_id = r.utf16();
  const f_spec = readModifyStyleSpec(r, t);
  const o = { id: f_id, spec: f_spec };
  return o;
}
function writeStyleCmdSetDefaultFont(w, v, t) {
  void t;
  writeDefaultFont(w, v.font, t);
}
function readStyleCmdSetDefaultFont(r, t) {
  void t;
  const f_font = readDefaultFont(r, t);
  const o = { font: f_font };
  return o;
}
function writeStyleCmdUpdateStyleFromSelection(w, v, t) {
  void t;
  w.bitmap([v.id !== void 0]);
  if (v.id !== void 0) {
    w.utf16(v.id);
  }
}
function readStyleCmdUpdateStyleFromSelection(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_id;
  if (bitAt(bm, 0)) f_id = r.utf16();
  const o = {};
  if (f_id !== void 0) o.id = f_id;
  return o;
}
function writeStyleCmdRenameStyle(w, v, t) {
  void t;
  w.utf16(v.id);
  w.utf16(v.name);
}
function readStyleCmdRenameStyle(r, t) {
  void t;
  const f_id = r.utf16();
  const f_name = r.utf16();
  const o = { id: f_id, name: f_name };
  return o;
}
function writeStyleCmdDeleteStyle(w, v, t) {
  void t;
  w.utf16(v.id);
}
function readStyleCmdDeleteStyle(r, t) {
  void t;
  const f_id = r.utf16();
  const o = { id: f_id };
  return o;
}
function writeStyleCmdSetStyleInGallery(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
  w.utf16(v.id);
}
function readStyleCmdSetStyleInGallery(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_id = r.utf16();
  const f_on = bitAt(bm, 0);
  const o = { id: f_id, on: f_on };
  return o;
}
function writeStyleCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "applyStyle":
      w.u32(0);
      writeStyleCmdApplyStyle(w, v, t);
      break;
    case "createStyle":
      w.u32(1);
      writeStyleCmdCreateStyle(w, v, t);
      break;
    case "modifyStyle":
      w.u32(2);
      writeStyleCmdModifyStyle(w, v, t);
      break;
    case "setDefaultFont":
      w.u32(3);
      writeStyleCmdSetDefaultFont(w, v, t);
      break;
    case "updateStyleFromSelection":
      w.u32(4);
      writeStyleCmdUpdateStyleFromSelection(w, v, t);
      break;
    case "renameStyle":
      w.u32(5);
      writeStyleCmdRenameStyle(w, v, t);
      break;
    case "deleteStyle":
      w.u32(6);
      writeStyleCmdDeleteStyle(w, v, t);
      break;
    case "setStyleInGallery":
      w.u32(7);
      writeStyleCmdSetStyleInGallery(w, v, t);
      break;
    case "clearParagraphStyle":
      w.u32(8);
      break;
    case "clearParagraphFormatting":
      w.u32(9);
      break;
    case "clearCharacterStyle":
      w.u32(10);
      break;
    case "clearCharacterFormatting":
      w.u32(11);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of StyleCmd`);
  }
}
function readStyleCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readStyleCmdApplyStyle(r, t), { t: "applyStyle" });
      break;
    case 1:
      out = Object.assign(readStyleCmdCreateStyle(r, t), { t: "createStyle" });
      break;
    case 2:
      out = Object.assign(readStyleCmdModifyStyle(r, t), { t: "modifyStyle" });
      break;
    case 3:
      out = Object.assign(readStyleCmdSetDefaultFont(r, t), { t: "setDefaultFont" });
      break;
    case 4:
      out = Object.assign(readStyleCmdUpdateStyleFromSelection(r, t), { t: "updateStyleFromSelection" });
      break;
    case 5:
      out = Object.assign(readStyleCmdRenameStyle(r, t), { t: "renameStyle" });
      break;
    case 6:
      out = Object.assign(readStyleCmdDeleteStyle(r, t), { t: "deleteStyle" });
      break;
    case 7:
      out = Object.assign(readStyleCmdSetStyleInGallery(r, t), { t: "setStyleInGallery" });
      break;
    case 8:
      out = { t: "clearParagraphStyle" };
      break;
    case 9:
      out = { t: "clearParagraphFormatting" };
      break;
    case 10:
      out = { t: "clearCharacterStyle" };
      break;
    case 11:
      out = { t: "clearCharacterFormatting" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of StyleCmd`);
  }
  return out;
}
function writeTableCmdInsertTable(w, v, t) {
  void t;
  w.bitmap([v.autofit !== void 0, v.colWidthTwips !== void 0]);
  w.f64(v.rows);
  w.f64(v.cols);
  if (v.autofit !== void 0) {
    writeAutoFit(w, v.autofit, t);
  }
  if (v.colWidthTwips !== void 0) {
    w.f64(v.colWidthTwips);
  }
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdInsertTable(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_rows = r.f64();
  const f_cols = r.f64();
  let f_autofit;
  if (bitAt(bm, 0)) f_autofit = readAutoFit(r, t);
  let f_col_width_twips;
  if (bitAt(bm, 1)) f_col_width_twips = r.f64();
  const f_layout = readTableLayoutIn(r, t);
  const o = { rows: f_rows, cols: f_cols, layout: f_layout };
  if (f_autofit !== void 0) o.autofit = f_autofit;
  if (f_col_width_twips !== void 0) o.colWidthTwips = f_col_width_twips;
  return o;
}
function writeTableCmdInsertCells(w, v, t) {
  void t;
  writeInsertCellsShift(w, v.shift, t);
}
function readTableCmdInsertCells(r, t) {
  void t;
  const f_shift = readInsertCellsShift(r, t);
  const o = { shift: f_shift };
  return o;
}
function writeTableCmdDeleteCells(w, v, t) {
  void t;
  writeDeleteCellsShift(w, v.shift, t);
}
function readTableCmdDeleteCells(r, t) {
  void t;
  const f_shift = readDeleteCellsShift(r, t);
  const o = { shift: f_shift };
  return o;
}
function writeTableCmdSplitCell(w, v, t) {
  void t;
  w.bitmap([!!v.mergeFirst]);
  w.f64(v.cols);
  w.f64(v.rows);
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdSplitCell(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_cols = r.f64();
  const f_rows = r.f64();
  const f_merge_first = bitAt(bm, 0);
  const f_layout = readTableLayoutIn(r, t);
  const o = { cols: f_cols, rows: f_rows, mergeFirst: f_merge_first, layout: f_layout };
  return o;
}
function writeTupI32I32(w, v, t) {
  void t;
  w.i32(v.f0);
  w.i32(v.f1);
}
function readTupI32I32(r, t) {
  void t;
  const f_f0 = r.i32();
  const f_f1 = r.i32();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeTableCmdSetTableSelection(w, v, t) {
  void t;
  w.u32(v.anchor);
  w.len(v.path.length);
  for (const e0 of v.path) {
    writeCellHop(w, e0, t);
  }
  writeCellRect(w, v.rect, t);
  writeTupI32I32(w, v.origin, t);
}
function readTableCmdSetTableSelection(r, t) {
  void t;
  const f_anchor = r.u32();
  const f_path = r.list(24, () => readCellHop(r, t));
  const f_rect = readCellRect(r, t);
  const f_origin = readTupI32I32(r, t);
  const o = { anchor: f_anchor, path: f_path, rect: f_rect, origin: f_origin };
  return o;
}
function writeTableCmdTableSelArrow(w, v, t) {
  void t;
  w.bitmap([!!v.shift]);
  writeSelKey(w, v.key, t);
}
function readTableCmdTableSelArrow(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_key = readSelKey(r, t);
  const f_shift = bitAt(bm, 0);
  const o = { key: f_key, shift: f_shift };
  return o;
}
function writeTableCmdTableSelDelete(w, v, t) {
  void t;
  w.bitmap([!!v.backspace]);
}
function readTableCmdTableSelDelete(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_backspace = bitAt(bm, 0);
  const o = { backspace: f_backspace };
  return o;
}
function writeTableCmdDistributeRows(w, v, t) {
  void t;
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdDistributeRows(r, t) {
  void t;
  const f_layout = readTableLayoutIn(r, t);
  const o = { layout: f_layout };
  return o;
}
function writeTableCmdSetRowHeight(w, v, t) {
  void t;
  w.bitmap([!!v.exact]);
  w.f64(v.twips);
}
function readTableCmdSetRowHeight(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_twips = r.f64();
  const f_exact = bitAt(bm, 0);
  const o = { twips: f_twips, exact: f_exact };
  return o;
}
function writeTableCmdSetColumnWidth(w, v, t) {
  void t;
  w.f64(v.twips);
}
function readTableCmdSetColumnWidth(r, t) {
  void t;
  const f_twips = r.f64();
  const o = { twips: f_twips };
  return o;
}
function writeTableCmdAutoFitTable(w, v, t) {
  void t;
  writeAutoFitMode(w, v.mode, t);
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdAutoFitTable(r, t) {
  void t;
  const f_mode = readAutoFitMode(r, t);
  const f_layout = readTableLayoutIn(r, t);
  const o = { mode: f_mode, layout: f_layout };
  return o;
}
function writeTableCmdSetCellAlignment(w, v, t) {
  void t;
  w.utf16(v.horizontal);
  w.utf16(v.vertical);
}
function readTableCmdSetCellAlignment(r, t) {
  void t;
  const f_horizontal = r.utf16();
  const f_vertical = r.utf16();
  const o = { horizontal: f_horizontal, vertical: f_vertical };
  return o;
}
function writeTableCmdSetTextDirection(w, v, t) {
  void t;
  w.utf16(v.dir);
}
function readTableCmdSetTextDirection(r, t) {
  void t;
  const f_dir = r.utf16();
  const o = { dir: f_dir };
  return o;
}
function writeTableCmdSetTableCellMargins(w, v, t) {
  void t;
  w.bitmap([v.spacingTwips !== void 0, v.autoResize !== void 0]);
  writeMarginsIn(w, v.margins, t);
  if (v.spacingTwips !== void 0) {
    w.f64(v.spacingTwips);
  }
  if (v.autoResize !== void 0) {
    w.bool(v.autoResize);
  }
}
function readTableCmdSetTableCellMargins(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_margins = readMarginsIn(r, t);
  let f_spacing_twips;
  if (bitAt(bm, 0)) f_spacing_twips = r.f64();
  let f_auto_resize;
  if (bitAt(bm, 1)) f_auto_resize = r.bool();
  const o = { margins: f_margins };
  if (f_spacing_twips !== void 0) o.spacingTwips = f_spacing_twips;
  if (f_auto_resize !== void 0) o.autoResize = f_auto_resize;
  return o;
}
function writeTableCmdConvertTableToText(w, v, t) {
  void t;
  writeTextSeparator(w, v.separator, t);
}
function readTableCmdConvertTableToText(r, t) {
  void t;
  const f_separator = readTextSeparator(r, t);
  const o = { separator: f_separator };
  return o;
}
function writeTableCmdConvertTextToTable(w, v, t) {
  void t;
  w.bitmap([v.separator !== void 0, v.cols !== void 0, v.autofit !== void 0, v.colWidthTwips !== void 0]);
  if (v.separator !== void 0) {
    writeTextSeparator(w, v.separator, t);
  }
  if (v.cols !== void 0) {
    w.f64(v.cols);
  }
  if (v.autofit !== void 0) {
    writeAutoFit(w, v.autofit, t);
  }
  if (v.colWidthTwips !== void 0) {
    w.f64(v.colWidthTwips);
  }
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdConvertTextToTable(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_separator;
  if (bitAt(bm, 0)) f_separator = readTextSeparator(r, t);
  let f_cols;
  if (bitAt(bm, 1)) f_cols = r.f64();
  let f_autofit;
  if (bitAt(bm, 2)) f_autofit = readAutoFit(r, t);
  let f_col_width_twips;
  if (bitAt(bm, 3)) f_col_width_twips = r.f64();
  const f_layout = readTableLayoutIn(r, t);
  const o = { layout: f_layout };
  if (f_separator !== void 0) o.separator = f_separator;
  if (f_cols !== void 0) o.cols = f_cols;
  if (f_autofit !== void 0) o.autofit = f_autofit;
  if (f_col_width_twips !== void 0) o.colWidthTwips = f_col_width_twips;
  return o;
}
function writeTableCmdSetTableStyle(w, v, t) {
  void t;
  w.bitmap([v.name !== void 0]);
  if (v.name !== void 0) {
    w.utf16(v.name);
  }
}
function readTableCmdSetTableStyle(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_name;
  if (bitAt(bm, 0)) f_name = r.utf16();
  const o = {};
  if (f_name !== void 0) o.name = f_name;
  return o;
}
function writeTableCmdSaveTableStyle(w, v, t) {
  void t;
  w.bitmap([!!v.apply, v.basedOnName !== void 0]);
  w.utf16(v.xml);
  if (v.basedOnName !== void 0) {
    w.utf16(v.basedOnName);
  }
}
function readTableCmdSaveTableStyle(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_xml = r.utf16();
  const f_apply = bitAt(bm, 0);
  let f_based_on_name;
  if (bitAt(bm, 1)) f_based_on_name = r.utf16();
  const o = { xml: f_xml, apply: f_apply };
  if (f_based_on_name !== void 0) o.basedOnName = f_based_on_name;
  return o;
}
function writeTableCmdSetCellShading(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0, v.pattern !== void 0, v.applyTo !== void 0]);
  if (v.color !== void 0) {
    writeShadeColor(w, v.color, t);
  }
  if (v.pattern !== void 0) {
    writeShadePattern(w, v.pattern, t);
  }
  if (v.applyTo !== void 0) {
    writeApplyTo(w, v.applyTo, t);
  }
}
function readTableCmdSetCellShading(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_color;
  if (bitAt(bm, 0)) f_color = readShadeColor(r, t);
  let f_pattern;
  if (bitAt(bm, 1)) f_pattern = readShadePattern(r, t);
  let f_apply_to;
  if (bitAt(bm, 2)) f_apply_to = readApplyTo(r, t);
  const o = {};
  if (f_color !== void 0) o.color = f_color;
  if (f_pattern !== void 0) o.pattern = f_pattern;
  if (f_apply_to !== void 0) o.applyTo = f_apply_to;
  return o;
}
function writeTupUtf16OptBorderSpec(w, v, t) {
  void t;
  w.bitmap([v.f1 !== void 0]);
  w.utf16(v.f0);
  if (v.f1 !== void 0) {
    writeBorderSpec(w, v.f1, t);
  }
}
function readTupUtf16OptBorderSpec(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = r.utf16();
  let f_f1;
  if (bitAt(bm, 0)) f_f1 = readBorderSpec(r, t);
  const o = { f0: f_f0 };
  if (f_f1 !== void 0) o.f1 = f_f1;
  return o;
}
function writeTableCmdSetTableBorderSides(w, v, t) {
  void t;
  w.len(v.sides.length);
  for (const e0 of v.sides) {
    writeTupUtf16OptBorderSpec(w, e0, t);
  }
  writeApplyTo(w, v.applyTo, t);
}
function readTableCmdSetTableBorderSides(r, t) {
  void t;
  const f_sides = r.list(16, () => readTupUtf16OptBorderSpec(r, t));
  const f_apply_to = readApplyTo(r, t);
  const o = { sides: f_sides, applyTo: f_apply_to };
  return o;
}
function writeTableCmdSetCellBorders(w, v, t) {
  void t;
  w.bitmap([v.spec !== void 0]);
  writeBorderKind(w, v.kind, t);
  if (v.spec !== void 0) {
    writeBorderSpec(w, v.spec, t);
  }
}
function readTableCmdSetCellBorders(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = readBorderKind(r, t);
  let f_spec;
  if (bitAt(bm, 0)) f_spec = readBorderSpec(r, t);
  const o = { kind: f_kind };
  if (f_spec !== void 0) o.spec = f_spec;
  return o;
}
function writeTableCmdSetTableProperties(w, v, t) {
  void t;
  writeTablePropertiesInput(w, v.input, t);
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdSetTableProperties(r, t) {
  void t;
  const f_input = readTablePropertiesInput(r, t);
  const f_layout = readTableLayoutIn(r, t);
  const o = { input: f_input, layout: f_layout };
  return o;
}
function writeTableCmdInsertFormula(w, v, t) {
  void t;
  w.bitmap([v.formula !== void 0, v.numberFormat !== void 0]);
  if (v.formula !== void 0) {
    w.utf16(v.formula);
  }
  if (v.numberFormat !== void 0) {
    w.utf16(v.numberFormat);
  }
}
function readTableCmdInsertFormula(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_formula;
  if (bitAt(bm, 0)) f_formula = r.utf16();
  let f_number_format;
  if (bitAt(bm, 1)) f_number_format = r.utf16();
  const o = {};
  if (f_formula !== void 0) o.formula = f_formula;
  if (f_number_format !== void 0) o.numberFormat = f_number_format;
  return o;
}
function writeTableCmdMoveTableRow(w, v, t) {
  void t;
  w.i32(v.dir);
}
function readTableCmdMoveTableRow(r, t) {
  void t;
  const f_dir = r.i32();
  const o = { dir: f_dir };
  return o;
}
function writeTableCmdResizeTableColumn(w, v, t) {
  void t;
  w.i32(v.boundary);
  w.f64(v.deltaTwips);
}
function readTableCmdResizeTableColumn(r, t) {
  void t;
  const f_boundary = r.i32();
  const f_delta_twips = r.f64();
  const o = { boundary: f_boundary, deltaTwips: f_delta_twips };
  return o;
}
function writeTableCmdResizeTableRow(w, v, t) {
  void t;
  w.i32(v.row);
  w.f64(v.deltaTwips);
  writeTableLayoutIn(w, v.layout, t);
}
function readTableCmdResizeTableRow(r, t) {
  void t;
  const f_row = r.i32();
  const f_delta_twips = r.f64();
  const f_layout = readTableLayoutIn(r, t);
  const o = { row: f_row, deltaTwips: f_delta_twips, layout: f_layout };
  return o;
}
function writeTableCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "insertTable":
      w.u32(0);
      writeTableCmdInsertTable(w, v, t);
      break;
    case "insertRowAbove":
      w.u32(1);
      break;
    case "insertRowBelow":
      w.u32(2);
      break;
    case "insertColumnLeft":
      w.u32(3);
      break;
    case "insertColumnRight":
      w.u32(4);
      break;
    case "insertCells":
      w.u32(5);
      writeTableCmdInsertCells(w, v, t);
      break;
    case "deleteRow":
      w.u32(6);
      break;
    case "deleteColumn":
      w.u32(7);
      break;
    case "deleteTable":
      w.u32(8);
      break;
    case "deleteCells":
      w.u32(9);
      writeTableCmdDeleteCells(w, v, t);
      break;
    case "mergeCells":
      w.u32(10);
      break;
    case "splitCell":
      w.u32(11);
      writeTableCmdSplitCell(w, v, t);
      break;
    case "splitTable":
      w.u32(12);
      break;
    case "selectCell":
      w.u32(13);
      break;
    case "selectRow":
      w.u32(14);
      break;
    case "selectColumn":
      w.u32(15);
      break;
    case "selectTable":
      w.u32(16);
      break;
    case "setTableSelection":
      w.u32(17);
      writeTableCmdSetTableSelection(w, v, t);
      break;
    case "clearTableSelection":
      w.u32(18);
      break;
    case "tableSelArrow":
      w.u32(19);
      writeTableCmdTableSelArrow(w, v, t);
      break;
    case "tableSelDelete":
      w.u32(20);
      writeTableCmdTableSelDelete(w, v, t);
      break;
    case "clearSelectedCells":
      w.u32(21);
      break;
    case "distributeRows":
      w.u32(22);
      writeTableCmdDistributeRows(w, v, t);
      break;
    case "distributeColumns":
      w.u32(23);
      break;
    case "setRowHeight":
      w.u32(24);
      writeTableCmdSetRowHeight(w, v, t);
      break;
    case "setColumnWidth":
      w.u32(25);
      writeTableCmdSetColumnWidth(w, v, t);
      break;
    case "autoFitTable":
      w.u32(26);
      writeTableCmdAutoFitTable(w, v, t);
      break;
    case "setCellAlignment":
      w.u32(27);
      writeTableCmdSetCellAlignment(w, v, t);
      break;
    case "setTextDirection":
      w.u32(28);
      writeTableCmdSetTextDirection(w, v, t);
      break;
    case "cycleTextDirection":
      w.u32(29);
      break;
    case "toggleRepeatHeaderRows":
      w.u32(30);
      break;
    case "setTableCellMargins":
      w.u32(31);
      writeTableCmdSetTableCellMargins(w, v, t);
      break;
    case "sort":
      w.u32(32);
      writeSortRequest(w, v, t);
      break;
    case "convertTableToText":
      w.u32(33);
      writeTableCmdConvertTableToText(w, v, t);
      break;
    case "convertTextToTable":
      w.u32(34);
      writeTableCmdConvertTextToTable(w, v, t);
      break;
    case "setTableStyle":
      w.u32(35);
      writeTableCmdSetTableStyle(w, v, t);
      break;
    case "setTableStyleOptions":
      w.u32(36);
      writeStyleOptions(w, v, t);
      break;
    case "saveTableStyle":
      w.u32(37);
      writeTableCmdSaveTableStyle(w, v, t);
      break;
    case "setCellShading":
      w.u32(38);
      writeTableCmdSetCellShading(w, v, t);
      break;
    case "setTableBorderSides":
      w.u32(39);
      writeTableCmdSetTableBorderSides(w, v, t);
      break;
    case "setCellBorders":
      w.u32(40);
      writeTableCmdSetCellBorders(w, v, t);
      break;
    case "setTableProperties":
      w.u32(41);
      writeTableCmdSetTableProperties(w, v, t);
      break;
    case "insertFormula":
      w.u32(42);
      writeTableCmdInsertFormula(w, v, t);
      break;
    case "tabNewRow":
      w.u32(43);
      break;
    case "moveTableRow":
      w.u32(44);
      writeTableCmdMoveTableRow(w, v, t);
      break;
    case "resizeTableColumn":
      w.u32(45);
      writeTableCmdResizeTableColumn(w, v, t);
      break;
    case "resizeTableRow":
      w.u32(46);
      writeTableCmdResizeTableRow(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of TableCmd`);
  }
}
function readTableCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readTableCmdInsertTable(r, t), { t: "insertTable" });
      break;
    case 1:
      out = { t: "insertRowAbove" };
      break;
    case 2:
      out = { t: "insertRowBelow" };
      break;
    case 3:
      out = { t: "insertColumnLeft" };
      break;
    case 4:
      out = { t: "insertColumnRight" };
      break;
    case 5:
      out = Object.assign(readTableCmdInsertCells(r, t), { t: "insertCells" });
      break;
    case 6:
      out = { t: "deleteRow" };
      break;
    case 7:
      out = { t: "deleteColumn" };
      break;
    case 8:
      out = { t: "deleteTable" };
      break;
    case 9:
      out = Object.assign(readTableCmdDeleteCells(r, t), { t: "deleteCells" });
      break;
    case 10:
      out = { t: "mergeCells" };
      break;
    case 11:
      out = Object.assign(readTableCmdSplitCell(r, t), { t: "splitCell" });
      break;
    case 12:
      out = { t: "splitTable" };
      break;
    case 13:
      out = { t: "selectCell" };
      break;
    case 14:
      out = { t: "selectRow" };
      break;
    case 15:
      out = { t: "selectColumn" };
      break;
    case 16:
      out = { t: "selectTable" };
      break;
    case 17:
      out = Object.assign(readTableCmdSetTableSelection(r, t), { t: "setTableSelection" });
      break;
    case 18:
      out = { t: "clearTableSelection" };
      break;
    case 19:
      out = Object.assign(readTableCmdTableSelArrow(r, t), { t: "tableSelArrow" });
      break;
    case 20:
      out = Object.assign(readTableCmdTableSelDelete(r, t), { t: "tableSelDelete" });
      break;
    case 21:
      out = { t: "clearSelectedCells" };
      break;
    case 22:
      out = Object.assign(readTableCmdDistributeRows(r, t), { t: "distributeRows" });
      break;
    case 23:
      out = { t: "distributeColumns" };
      break;
    case 24:
      out = Object.assign(readTableCmdSetRowHeight(r, t), { t: "setRowHeight" });
      break;
    case 25:
      out = Object.assign(readTableCmdSetColumnWidth(r, t), { t: "setColumnWidth" });
      break;
    case 26:
      out = Object.assign(readTableCmdAutoFitTable(r, t), { t: "autoFitTable" });
      break;
    case 27:
      out = Object.assign(readTableCmdSetCellAlignment(r, t), { t: "setCellAlignment" });
      break;
    case 28:
      out = Object.assign(readTableCmdSetTextDirection(r, t), { t: "setTextDirection" });
      break;
    case 29:
      out = { t: "cycleTextDirection" };
      break;
    case 30:
      out = { t: "toggleRepeatHeaderRows" };
      break;
    case 31:
      out = Object.assign(readTableCmdSetTableCellMargins(r, t), { t: "setTableCellMargins" });
      break;
    case 32:
      out = Object.assign(readSortRequest(r, t), { t: "sort" });
      break;
    case 33:
      out = Object.assign(readTableCmdConvertTableToText(r, t), { t: "convertTableToText" });
      break;
    case 34:
      out = Object.assign(readTableCmdConvertTextToTable(r, t), { t: "convertTextToTable" });
      break;
    case 35:
      out = Object.assign(readTableCmdSetTableStyle(r, t), { t: "setTableStyle" });
      break;
    case 36:
      out = Object.assign(readStyleOptions(r, t), { t: "setTableStyleOptions" });
      break;
    case 37:
      out = Object.assign(readTableCmdSaveTableStyle(r, t), { t: "saveTableStyle" });
      break;
    case 38:
      out = Object.assign(readTableCmdSetCellShading(r, t), { t: "setCellShading" });
      break;
    case 39:
      out = Object.assign(readTableCmdSetTableBorderSides(r, t), { t: "setTableBorderSides" });
      break;
    case 40:
      out = Object.assign(readTableCmdSetCellBorders(r, t), { t: "setCellBorders" });
      break;
    case 41:
      out = Object.assign(readTableCmdSetTableProperties(r, t), { t: "setTableProperties" });
      break;
    case 42:
      out = Object.assign(readTableCmdInsertFormula(r, t), { t: "insertFormula" });
      break;
    case 43:
      out = { t: "tabNewRow" };
      break;
    case 44:
      out = Object.assign(readTableCmdMoveTableRow(r, t), { t: "moveTableRow" });
      break;
    case 45:
      out = Object.assign(readTableCmdResizeTableColumn(r, t), { t: "resizeTableColumn" });
      break;
    case 46:
      out = Object.assign(readTableCmdResizeTableRow(r, t), { t: "resizeTableRow" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of TableCmd`);
  }
  return out;
}
function writeSectionCmdSetPageBorders(w, v, t) {
  void t;
  w.bitmap([v.borders !== void 0, !!v.documentWide]);
  if (v.borders !== void 0) {
    writePageBorders(w, v.borders, t);
  }
}
function readSectionCmdSetPageBorders(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_borders;
  if (bitAt(bm, 0)) f_borders = readPageBorders(r, t);
  const f_document_wide = bitAt(bm, 1);
  const o = { documentWide: f_document_wide };
  if (f_borders !== void 0) o.borders = f_borders;
  return o;
}
function writeSectionCmdInsertSectionBreak(w, v, t) {
  void t;
  writeSectionType(w, v.kind, t);
}
function readSectionCmdInsertSectionBreak(r, t) {
  void t;
  const f_kind = readSectionType(r, t);
  const o = { kind: f_kind };
  return o;
}
function writeSectionCmdSetSectionStart(w, v, t) {
  void t;
  w.bitmap([v.hfSection !== void 0]);
  writeSectionType(w, v.kind, t);
  writeSectionApplyTo(w, v.applyTo, t);
  if (v.hfSection !== void 0) {
    w.u32(v.hfSection);
  }
}
function readSectionCmdSetSectionStart(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = readSectionType(r, t);
  const f_apply_to = readSectionApplyTo(r, t);
  let f_hf_section;
  if (bitAt(bm, 0)) f_hf_section = r.u32();
  const o = { kind: f_kind, applyTo: f_apply_to };
  if (f_hf_section !== void 0) o.hfSection = f_hf_section;
  return o;
}
function writeSectionCmdSetVerticalAlignment(w, v, t) {
  void t;
  w.bitmap([v.hfSection !== void 0]);
  writeVerticalAlignment(w, v.v, t);
  writeSectionApplyTo(w, v.applyTo, t);
  if (v.hfSection !== void 0) {
    w.u32(v.hfSection);
  }
}
function readSectionCmdSetVerticalAlignment(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_v = readVerticalAlignment(r, t);
  const f_apply_to = readSectionApplyTo(r, t);
  let f_hf_section;
  if (bitAt(bm, 0)) f_hf_section = r.u32();
  const o = { v: f_v, applyTo: f_apply_to };
  if (f_hf_section !== void 0) o.hfSection = f_hf_section;
  return o;
}
function writeSectionCmdSetLineNumbering(w, v, t) {
  void t;
  w.bitmap([v.hfSection !== void 0]);
  writeLineNumberMode(w, v.mode, t);
  if (v.hfSection !== void 0) {
    w.u32(v.hfSection);
  }
}
function readSectionCmdSetLineNumbering(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_mode = readLineNumberMode(r, t);
  let f_hf_section;
  if (bitAt(bm, 0)) f_hf_section = r.u32();
  const o = { mode: f_mode };
  if (f_hf_section !== void 0) o.hfSection = f_hf_section;
  return o;
}
function writeSectionCmdSetLineNumberingOptions(w, v, t) {
  void t;
  w.bitmap([v.hfSection !== void 0]);
  writeLineNumberingOptions(w, v.o, t);
  writeSectionApplyTo(w, v.applyTo, t);
  if (v.hfSection !== void 0) {
    w.u32(v.hfSection);
  }
}
function readSectionCmdSetLineNumberingOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_o = readLineNumberingOptions(r, t);
  const f_apply_to = readSectionApplyTo(r, t);
  let f_hf_section;
  if (bitAt(bm, 0)) f_hf_section = r.u32();
  const o = { o: f_o, applyTo: f_apply_to };
  if (f_hf_section !== void 0) o.hfSection = f_hf_section;
  return o;
}
function writeSectionCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "setPageSetup":
      w.u32(0);
      writePageSetup(w, v, t);
      break;
    case "setPageBorders":
      w.u32(1);
      writeSectionCmdSetPageBorders(w, v, t);
      break;
    case "insertSectionBreak":
      w.u32(2);
      writeSectionCmdInsertSectionBreak(w, v, t);
      break;
    case "insertColumnBreak":
      w.u32(3);
      break;
    case "insertPageBreak":
      w.u32(4);
      break;
    case "insertBlankPage":
      w.u32(5);
      break;
    case "setColumns":
      w.u32(6);
      writeColumnsArg(w, v.v, t);
      break;
    case "setSectionStart":
      w.u32(7);
      writeSectionCmdSetSectionStart(w, v, t);
      break;
    case "setVerticalAlignment":
      w.u32(8);
      writeSectionCmdSetVerticalAlignment(w, v, t);
      break;
    case "setLineNumbering":
      w.u32(9);
      writeSectionCmdSetLineNumbering(w, v, t);
      break;
    case "setLineNumberingOptions":
      w.u32(10);
      writeSectionCmdSetLineNumberingOptions(w, v, t);
      break;
    case "toggleLineNumberSuppression":
      w.u32(11);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of SectionCmd`);
  }
}
function readSectionCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPageSetup(r, t), { t: "setPageSetup" });
      break;
    case 1:
      out = Object.assign(readSectionCmdSetPageBorders(r, t), { t: "setPageBorders" });
      break;
    case 2:
      out = Object.assign(readSectionCmdInsertSectionBreak(r, t), { t: "insertSectionBreak" });
      break;
    case 3:
      out = { t: "insertColumnBreak" };
      break;
    case 4:
      out = { t: "insertPageBreak" };
      break;
    case 5:
      out = { t: "insertBlankPage" };
      break;
    case 6:
      out = { t: "setColumns", v: readColumnsArg(r, t) };
      break;
    case 7:
      out = Object.assign(readSectionCmdSetSectionStart(r, t), { t: "setSectionStart" });
      break;
    case 8:
      out = Object.assign(readSectionCmdSetVerticalAlignment(r, t), { t: "setVerticalAlignment" });
      break;
    case 9:
      out = Object.assign(readSectionCmdSetLineNumbering(r, t), { t: "setLineNumbering" });
      break;
    case 10:
      out = Object.assign(readSectionCmdSetLineNumberingOptions(r, t), { t: "setLineNumberingOptions" });
      break;
    case 11:
      out = { t: "toggleLineNumberSuppression" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SectionCmd`);
  }
  return out;
}
function writeHeaderFooterCmdSetDifferentFirstPage(w, v, t) {
  void t;
  w.bitmap([!!v.on, v.reenter !== void 0]);
  writeHfAt(w, v.at, t);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readHeaderFooterCmdSetDifferentFirstPage(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_on = bitAt(bm, 0);
  const f_at = readHfAt(r, t);
  let f_reenter;
  if (bitAt(bm, 1)) f_reenter = readHfReenter(r, t);
  const o = { on: f_on, at: f_at };
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writeHeaderFooterCmdSetDifferentOddEven(w, v, t) {
  void t;
  w.bitmap([!!v.on, v.reenter !== void 0]);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readHeaderFooterCmdSetDifferentOddEven(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_on = bitAt(bm, 0);
  let f_reenter;
  if (bitAt(bm, 1)) f_reenter = readHfReenter(r, t);
  const o = { on: f_on };
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writeHeaderFooterCmdSetHeaderFooterDistance(w, v, t) {
  void t;
  w.bitmap([v.header !== void 0, v.footer !== void 0, v.reenter !== void 0]);
  if (v.header !== void 0) {
    w.f64(v.header);
  }
  if (v.footer !== void 0) {
    w.f64(v.footer);
  }
  writeHfAt(w, v.at, t);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readHeaderFooterCmdSetHeaderFooterDistance(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_header;
  if (bitAt(bm, 0)) f_header = r.f64();
  let f_footer;
  if (bitAt(bm, 1)) f_footer = r.f64();
  const f_at = readHfAt(r, t);
  let f_reenter;
  if (bitAt(bm, 2)) f_reenter = readHfReenter(r, t);
  const o = { at: f_at };
  if (f_header !== void 0) o.header = f_header;
  if (f_footer !== void 0) o.footer = f_footer;
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writeHeaderFooterCmdSetLinkToPrevious(w, v, t) {
  void t;
  w.bitmap([!!v.on, v.kind !== void 0, v.reenter !== void 0]);
  if (v.kind !== void 0) {
    writeHfKind(w, v.kind, t);
  }
  writeHfAt(w, v.at, t);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readHeaderFooterCmdSetLinkToPrevious(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_on = bitAt(bm, 0);
  let f_kind;
  if (bitAt(bm, 1)) f_kind = readHfKind(r, t);
  const f_at = readHfAt(r, t);
  let f_reenter;
  if (bitAt(bm, 2)) f_reenter = readHfReenter(r, t);
  const o = { on: f_on, at: f_at };
  if (f_kind !== void 0) o.kind = f_kind;
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writeHeaderFooterCmdRemoveHeaderFooter(w, v, t) {
  void t;
  writeHfKind(w, v.kind, t);
  writeHfAt(w, v.at, t);
}
function readHeaderFooterCmdRemoveHeaderFooter(r, t) {
  void t;
  const f_kind = readHfKind(r, t);
  const f_at = readHfAt(r, t);
  const o = { kind: f_kind, at: f_at };
  return o;
}
function writeHeaderFooterCmdRemovePageNumbers(w, v, t) {
  void t;
  writeHfAt(w, v.at, t);
}
function readHeaderFooterCmdRemovePageNumbers(r, t) {
  void t;
  const f_at = readHfAt(r, t);
  const o = { at: f_at };
  return o;
}
function writeHeaderFooterCmdSetPageNumberFormat(w, v, t) {
  void t;
  w.bitmap([v.reenter !== void 0]);
  writePageNumberFormatPatch(w, v.f, t);
  writeHfAt(w, v.at, t);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readHeaderFooterCmdSetPageNumberFormat(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f = readPageNumberFormatPatch(r, t);
  const f_at = readHfAt(r, t);
  let f_reenter;
  if (bitAt(bm, 0)) f_reenter = readHfReenter(r, t);
  const o = { f: f_f, at: f_at };
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writeHeaderFooterCmdCreateHeaderFooterPart(w, v, t) {
  void t;
  writeHfKind(w, v.kind, t);
  w.u32(v.section);
  writeHfSlot(w, v.slot, t);
}
function readHeaderFooterCmdCreateHeaderFooterPart(r, t) {
  void t;
  const f_kind = readHfKind(r, t);
  const f_section = r.u32();
  const f_slot = readHfSlot(r, t);
  const o = { kind: f_kind, section: f_section, slot: f_slot };
  return o;
}
function writeTupF64F64(w, v, t) {
  void t;
  w.f64(v.f0);
  w.f64(v.f1);
}
function readTupF64F64(r, t) {
  void t;
  const f_f0 = r.f64();
  const f_f1 = r.f64();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeHeaderFooterCmdInsertTemplate(w, v, t) {
  void t;
  w.bitmap([v.enter !== void 0, v.pageNumbers !== void 0]);
  writeHfGallery(w, v.gallery, t);
  w.utf16(v.id);
  writePageLang(w, v.lang, t);
  if (v.enter !== void 0) {
    writeHfEnter(w, v.enter, t);
  }
  if (v.pageNumbers !== void 0) {
    writeTupF64F64(w, v.pageNumbers, t);
  }
}
function readHeaderFooterCmdInsertTemplate(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_gallery = readHfGallery(r, t);
  const f_id = r.utf16();
  const f_lang = readPageLang(r, t);
  let f_enter;
  if (bitAt(bm, 0)) f_enter = readHfEnter(r, t);
  let f_page_numbers;
  if (bitAt(bm, 1)) f_page_numbers = readTupF64F64(r, t);
  const o = { gallery: f_gallery, id: f_id, lang: f_lang };
  if (f_enter !== void 0) o.enter = f_enter;
  if (f_page_numbers !== void 0) o.pageNumbers = f_page_numbers;
  return o;
}
function writeHeaderFooterCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "setDifferentFirstPage":
      w.u32(0);
      writeHeaderFooterCmdSetDifferentFirstPage(w, v, t);
      break;
    case "setDifferentOddEven":
      w.u32(1);
      writeHeaderFooterCmdSetDifferentOddEven(w, v, t);
      break;
    case "setHeaderFooterDistance":
      w.u32(2);
      writeHeaderFooterCmdSetHeaderFooterDistance(w, v, t);
      break;
    case "setLinkToPrevious":
      w.u32(3);
      writeHeaderFooterCmdSetLinkToPrevious(w, v, t);
      break;
    case "removeHeaderFooter":
      w.u32(4);
      writeHeaderFooterCmdRemoveHeaderFooter(w, v, t);
      break;
    case "removePageNumbers":
      w.u32(5);
      writeHeaderFooterCmdRemovePageNumbers(w, v, t);
      break;
    case "setPageNumberFormat":
      w.u32(6);
      writeHeaderFooterCmdSetPageNumberFormat(w, v, t);
      break;
    case "createHeaderFooterPart":
      w.u32(7);
      writeHeaderFooterCmdCreateHeaderFooterPart(w, v, t);
      break;
    case "insertTemplate":
      w.u32(8);
      writeHeaderFooterCmdInsertTemplate(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of HeaderFooterCmd`);
  }
}
function readHeaderFooterCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readHeaderFooterCmdSetDifferentFirstPage(r, t), { t: "setDifferentFirstPage" });
      break;
    case 1:
      out = Object.assign(readHeaderFooterCmdSetDifferentOddEven(r, t), { t: "setDifferentOddEven" });
      break;
    case 2:
      out = Object.assign(readHeaderFooterCmdSetHeaderFooterDistance(r, t), { t: "setHeaderFooterDistance" });
      break;
    case 3:
      out = Object.assign(readHeaderFooterCmdSetLinkToPrevious(r, t), { t: "setLinkToPrevious" });
      break;
    case 4:
      out = Object.assign(readHeaderFooterCmdRemoveHeaderFooter(r, t), { t: "removeHeaderFooter" });
      break;
    case 5:
      out = Object.assign(readHeaderFooterCmdRemovePageNumbers(r, t), { t: "removePageNumbers" });
      break;
    case 6:
      out = Object.assign(readHeaderFooterCmdSetPageNumberFormat(r, t), { t: "setPageNumberFormat" });
      break;
    case 7:
      out = Object.assign(readHeaderFooterCmdCreateHeaderFooterPart(r, t), { t: "createHeaderFooterPart" });
      break;
    case 8:
      out = Object.assign(readHeaderFooterCmdInsertTemplate(r, t), { t: "insertTemplate" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of HeaderFooterCmd`);
  }
  return out;
}
function writeNoteCmdInsert(w, v, t) {
  void t;
  w.bitmap([!!v.footnote, v.mark !== void 0]);
  if (v.mark !== void 0) {
    w.utf16(v.mark);
  }
}
function readNoteCmdInsert(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_footnote = bitAt(bm, 0);
  let f_mark;
  if (bitAt(bm, 1)) f_mark = r.utf16();
  const o = { footnote: f_footnote };
  if (f_mark !== void 0) o.mark = f_mark;
  return o;
}
function writeNoteCmdSetOptions(w, v, t) {
  void t;
  w.bitmap([!!v.footnote]);
  writeNoteOptionsPatch(w, v.patch, t);
  writeNoteScope(w, v.scope, t);
}
function readNoteCmdSetOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_footnote = bitAt(bm, 0);
  const f_patch = readNoteOptionsPatch(r, t);
  const f_scope = readNoteScope(r, t);
  const o = { footnote: f_footnote, patch: f_patch, scope: f_scope };
  return o;
}
function writeTupBoolF64(w, v, t) {
  void t;
  w.bitmap([!!v.f0]);
  w.f64(v.f1);
}
function readTupBoolF64(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = bitAt(bm, 0);
  const f_f1 = r.f64();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeNoteCmdConvert(w, v, t) {
  void t;
  w.bitmap([v.only !== void 0]);
  writeConvertMode(w, v.mode, t);
  if (v.only !== void 0) {
    writeTupBoolF64(w, v.only, t);
  }
}
function readNoteCmdConvert(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_mode = readConvertMode(r, t);
  let f_only;
  if (bitAt(bm, 0)) f_only = readTupBoolF64(r, t);
  const o = { mode: f_mode };
  if (f_only !== void 0) o.only = f_only;
  return o;
}
function writeNoteCmdOpen(w, v, t) {
  void t;
  w.bitmap([!!v.footnote]);
  w.f64(v.id);
}
function readNoteCmdOpen(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_footnote = bitAt(bm, 0);
  const f_id = r.f64();
  const o = { footnote: f_footnote, id: f_id };
  return o;
}
function writeNoteCmdGoToRef(w, v, t) {
  void t;
  w.bitmap([!!v.footnote]);
  w.f64(v.id);
}
function readNoteCmdGoToRef(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_footnote = bitAt(bm, 0);
  const f_id = r.f64();
  const o = { footnote: f_footnote, id: f_id };
  return o;
}
function writeNoteCmdNext(w, v, t) {
  void t;
  w.bitmap([!!v.footnote, !!v.forward]);
}
function readNoteCmdNext(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_footnote = bitAt(bm, 0);
  const f_forward = bitAt(bm, 1);
  const o = { footnote: f_footnote, forward: f_forward };
  return o;
}
function writeNoteCmdShow(w, v, t) {
  void t;
  w.bitmap([v.footnote !== void 0]);
  if (v.footnote !== void 0) {
    w.bool(v.footnote);
  }
}
function readNoteCmdShow(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_footnote;
  if (bitAt(bm, 0)) f_footnote = r.bool();
  const o = {};
  if (f_footnote !== void 0) o.footnote = f_footnote;
  return o;
}
function writeNoteCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "insert":
      w.u32(0);
      writeNoteCmdInsert(w, v, t);
      break;
    case "setOptions":
      w.u32(1);
      writeNoteCmdSetOptions(w, v, t);
      break;
    case "convert":
      w.u32(2);
      writeNoteCmdConvert(w, v, t);
      break;
    case "open":
      w.u32(3);
      writeNoteCmdOpen(w, v, t);
      break;
    case "goToRef":
      w.u32(4);
      writeNoteCmdGoToRef(w, v, t);
      break;
    case "next":
      w.u32(5);
      writeNoteCmdNext(w, v, t);
      break;
    case "show":
      w.u32(6);
      writeNoteCmdShow(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NoteCmd`);
  }
}
function readNoteCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readNoteCmdInsert(r, t), { t: "insert" });
      break;
    case 1:
      out = Object.assign(readNoteCmdSetOptions(r, t), { t: "setOptions" });
      break;
    case 2:
      out = Object.assign(readNoteCmdConvert(r, t), { t: "convert" });
      break;
    case 3:
      out = Object.assign(readNoteCmdOpen(r, t), { t: "open" });
      break;
    case 4:
      out = Object.assign(readNoteCmdGoToRef(r, t), { t: "goToRef" });
      break;
    case 5:
      out = Object.assign(readNoteCmdNext(r, t), { t: "next" });
      break;
    case 6:
      out = Object.assign(readNoteCmdShow(r, t), { t: "show" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NoteCmd`);
  }
  return out;
}
function writeRevisionCmdAcceptAt(w, v, t) {
  void t;
  w.u32(v.index);
}
function readRevisionCmdAcceptAt(r, t) {
  void t;
  const f_index = r.u32();
  const o = { index: f_index };
  return o;
}
function writeRevisionCmdRejectAt(w, v, t) {
  void t;
  w.u32(v.index);
}
function readRevisionCmdRejectAt(r, t) {
  void t;
  const f_index = r.u32();
  const o = { index: f_index };
  return o;
}
function writeRevisionCmdAccept(w, v, t) {
  void t;
  w.bitmap([!!v.moveNext]);
}
function readRevisionCmdAccept(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_move_next = bitAt(bm, 0);
  const o = { moveNext: f_move_next };
  return o;
}
function writeRevisionCmdReject(w, v, t) {
  void t;
  w.bitmap([!!v.moveNext]);
}
function readRevisionCmdReject(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_move_next = bitAt(bm, 0);
  const o = { moveNext: f_move_next };
  return o;
}
function writeRevisionCmdAcceptAll(w, v, t) {
  void t;
  w.bitmap([!!v.shown, !!v.stopTracking]);
}
function readRevisionCmdAcceptAll(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_shown = bitAt(bm, 0);
  const f_stop_tracking = bitAt(bm, 1);
  const o = { shown: f_shown, stopTracking: f_stop_tracking };
  return o;
}
function writeRevisionCmdRejectAll(w, v, t) {
  void t;
  w.bitmap([!!v.shown, !!v.stopTracking]);
}
function readRevisionCmdRejectAll(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_shown = bitAt(bm, 0);
  const f_stop_tracking = bitAt(bm, 1);
  const o = { shown: f_shown, stopTracking: f_stop_tracking };
  return o;
}
function writeRevisionCmdSelectRevision(w, v, t) {
  void t;
  w.u32(v.index);
}
function readRevisionCmdSelectRevision(r, t) {
  void t;
  const f_index = r.u32();
  const o = { index: f_index };
  return o;
}
function writeRevisionCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "acceptAt":
      w.u32(0);
      writeRevisionCmdAcceptAt(w, v, t);
      break;
    case "rejectAt":
      w.u32(1);
      writeRevisionCmdRejectAt(w, v, t);
      break;
    case "accept":
      w.u32(2);
      writeRevisionCmdAccept(w, v, t);
      break;
    case "reject":
      w.u32(3);
      writeRevisionCmdReject(w, v, t);
      break;
    case "acceptAll":
      w.u32(4);
      writeRevisionCmdAcceptAll(w, v, t);
      break;
    case "rejectAll":
      w.u32(5);
      writeRevisionCmdRejectAll(w, v, t);
      break;
    case "nextChange":
      w.u32(6);
      break;
    case "previousChange":
      w.u32(7);
      break;
    case "selectRevision":
      w.u32(8);
      writeRevisionCmdSelectRevision(w, v, t);
      break;
    case "setMarkupOptions":
      w.u32(9);
      writeMarkupPatch(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of RevisionCmd`);
  }
}
function readRevisionCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readRevisionCmdAcceptAt(r, t), { t: "acceptAt" });
      break;
    case 1:
      out = Object.assign(readRevisionCmdRejectAt(r, t), { t: "rejectAt" });
      break;
    case 2:
      out = Object.assign(readRevisionCmdAccept(r, t), { t: "accept" });
      break;
    case 3:
      out = Object.assign(readRevisionCmdReject(r, t), { t: "reject" });
      break;
    case 4:
      out = Object.assign(readRevisionCmdAcceptAll(r, t), { t: "acceptAll" });
      break;
    case 5:
      out = Object.assign(readRevisionCmdRejectAll(r, t), { t: "rejectAll" });
      break;
    case 6:
      out = { t: "nextChange" };
      break;
    case 7:
      out = { t: "previousChange" };
      break;
    case 8:
      out = Object.assign(readRevisionCmdSelectRevision(r, t), { t: "selectRevision" });
      break;
    case 9:
      out = Object.assign(readMarkupPatch(r, t), { t: "setMarkupOptions" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of RevisionCmd`);
  }
  return out;
}
function writeCommentCmdAdd(w, v, t) {
  void t;
  w.bitmap([v.author !== void 0]);
  w.utf16(v.text);
  if (v.author !== void 0) {
    w.utf16(v.author);
  }
}
function readCommentCmdAdd(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_text = r.utf16();
  let f_author;
  if (bitAt(bm, 0)) f_author = r.utf16();
  const o = { text: f_text };
  if (f_author !== void 0) o.author = f_author;
  return o;
}
function writeCommentCmdRemove(w, v, t) {
  void t;
  w.f64(v.id);
}
function readCommentCmdRemove(r, t) {
  void t;
  const f_id = r.f64();
  const o = { id: f_id };
  return o;
}
function writeCommentCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "add":
      w.u32(0);
      writeCommentCmdAdd(w, v, t);
      break;
    case "remove":
      w.u32(1);
      writeCommentCmdRemove(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of CommentCmd`);
  }
}
function readCommentCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readCommentCmdAdd(r, t), { t: "add" });
      break;
    case 1:
      out = Object.assign(readCommentCmdRemove(r, t), { t: "remove" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of CommentCmd`);
  }
  return out;
}
function writeBookmarkCmdInsert(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readBookmarkCmdInsert(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeBookmarkCmdDelete(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readBookmarkCmdDelete(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeBookmarkCmdSetLink(w, v, t) {
  void t;
  w.bitmap([v.url !== void 0, v.text !== void 0]);
  if (v.url !== void 0) {
    w.utf16(v.url);
  }
  if (v.text !== void 0) {
    w.utf16(v.text);
  }
}
function readBookmarkCmdSetLink(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_url;
  if (bitAt(bm, 0)) f_url = r.utf16();
  let f_text;
  if (bitAt(bm, 1)) f_text = r.utf16();
  const o = {};
  if (f_url !== void 0) o.url = f_url;
  if (f_text !== void 0) o.text = f_text;
  return o;
}
function writeBookmarkCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "insert":
      w.u32(0);
      writeBookmarkCmdInsert(w, v, t);
      break;
    case "delete":
      w.u32(1);
      writeBookmarkCmdDelete(w, v, t);
      break;
    case "insertHyperlink":
      w.u32(2);
      writeHyperlinkOptions(w, v, t);
      break;
    case "setLink":
      w.u32(3);
      writeBookmarkCmdSetLink(w, v, t);
      break;
    case "removeLink":
      w.u32(4);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of BookmarkCmd`);
  }
}
function readBookmarkCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readBookmarkCmdInsert(r, t), { t: "insert" });
      break;
    case 1:
      out = Object.assign(readBookmarkCmdDelete(r, t), { t: "delete" });
      break;
    case 2:
      out = Object.assign(readHyperlinkOptions(r, t), { t: "insertHyperlink" });
      break;
    case 3:
      out = Object.assign(readBookmarkCmdSetLink(r, t), { t: "setLink" });
      break;
    case 4:
      out = { t: "removeLink" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of BookmarkCmd`);
  }
  return out;
}
function writeDrawingCmdSelectObject(w, v, t) {
  void t;
  w.bitmap([v.index !== void 0]);
  if (v.index !== void 0) {
    w.u32(v.index);
  }
}
function readDrawingCmdSelectObject(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_index;
  if (bitAt(bm, 0)) f_index = r.u32();
  const o = {};
  if (f_index !== void 0) o.index = f_index;
  return o;
}
function writeDrawingCmdSelectInline(w, v, t) {
  void t;
  w.u32(v.para);
  w.u32(v.run);
}
function readDrawingCmdSelectInline(r, t) {
  void t;
  const f_para = r.u32();
  const f_run = r.u32();
  const o = { para: f_para, run: f_run };
  return o;
}
function writeDrawingCmdSelectPaneItem(w, v, t) {
  void t;
  w.bitmap([!!v.add]);
  w.utf16(v.key);
}
function readDrawingCmdSelectPaneItem(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_key = r.utf16();
  const f_add = bitAt(bm, 0);
  const o = { key: f_key, add: f_add };
  return o;
}
function writeDrawingCmdSelectPaneItems(w, v, t) {
  void t;
  w.len(v.keys.length);
  for (const e0 of v.keys) {
    w.utf16(e0);
  }
}
function readDrawingCmdSelectPaneItems(r, t) {
  void t;
  const f_keys = r.list(8, () => r.utf16());
  const o = { keys: f_keys };
  return o;
}
function writeDrawingCmdRenamePaneItem(w, v, t) {
  void t;
  w.utf16(v.key);
  w.utf16(v.name);
}
function readDrawingCmdRenamePaneItem(r, t) {
  void t;
  const f_key = r.utf16();
  const f_name = r.utf16();
  const o = { key: f_key, name: f_name };
  return o;
}
function writeDrawingCmdSetPaneItemHidden(w, v, t) {
  void t;
  w.bitmap([v.key !== void 0, !!v.hidden]);
  if (v.key !== void 0) {
    w.utf16(v.key);
  }
}
function readDrawingCmdSetPaneItemHidden(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_key;
  if (bitAt(bm, 0)) f_key = r.utf16();
  const f_hidden = bitAt(bm, 1);
  const o = { hidden: f_hidden };
  if (f_key !== void 0) o.key = f_key;
  return o;
}
function writeDrawingCmdSetShapeFill(w, v, t) {
  void t;
  w.bitmap([v.fill !== void 0]);
  if (v.fill !== void 0) {
    writeShapeFill(w, v.fill, t);
  }
}
function readDrawingCmdSetShapeFill(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_fill;
  if (bitAt(bm, 0)) f_fill = readShapeFill(r, t);
  const o = {};
  if (f_fill !== void 0) o.fill = f_fill;
  return o;
}
function writeDrawingCmdSetShapePictureFill(w, v, t) {
  void t;
  w.bitmap([!!v.tile]);
  w.bytes(v.data);
  w.utf16(v.ext);
}
function readDrawingCmdSetShapePictureFill(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_data = r.bytes();
  const f_ext = r.utf16();
  const f_tile = bitAt(bm, 0);
  const o = { data: f_data, ext: f_ext, tile: f_tile };
  return o;
}
function writeNullablePicColor(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePicColor(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullablePicColor`);
  }
}
function readNullablePicColor(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPicColor(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullablePicColor`);
  }
  return out;
}
function writeDrawingCmdSetShapeOutline(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0, v.weightPt !== void 0, v.dash !== void 0, v.compound !== void 0]);
  if (v.color !== void 0) {
    writeNullablePicColor(w, v.color, t);
  }
  if (v.weightPt !== void 0) {
    w.f64(v.weightPt);
  }
  if (v.dash !== void 0) {
    w.utf16(v.dash);
  }
  if (v.compound !== void 0) {
    w.utf16(v.compound);
  }
}
function readDrawingCmdSetShapeOutline(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_color;
  if (bitAt(bm, 0)) f_color = readNullablePicColor(r, t);
  let f_weight_pt;
  if (bitAt(bm, 1)) f_weight_pt = r.f64();
  let f_dash;
  if (bitAt(bm, 2)) f_dash = r.utf16();
  let f_compound;
  if (bitAt(bm, 3)) f_compound = r.utf16();
  const o = {};
  if (f_color !== void 0) o.color = f_color;
  if (f_weight_pt !== void 0) o.weightPt = f_weight_pt;
  if (f_dash !== void 0) o.dash = f_dash;
  if (f_compound !== void 0) o.compound = f_compound;
  return o;
}
function writeDrawingCmdSetShapeFormat(w, v, t) {
  void t;
  writeFormatArg(w, v.fmt, t);
}
function readDrawingCmdSetShapeFormat(r, t) {
  void t;
  const f_fmt = readFormatArg(r, t);
  const o = { fmt: f_fmt };
  return o;
}
function writeDrawingCmdSetShapeStyle(w, v, t) {
  void t;
  w.f64(v.n);
}
function readDrawingCmdSetShapeStyle(r, t) {
  void t;
  const f_n = r.f64();
  const o = { n: f_n };
  return o;
}
function writeDrawingCmdChangeShape(w, v, t) {
  void t;
  w.utf16(v.prst);
}
function readDrawingCmdChangeShape(r, t) {
  void t;
  const f_prst = r.utf16();
  const o = { prst: f_prst };
  return o;
}
function writeDrawingCmdSetTextboxOptions(w, v, t) {
  void t;
  writeTextboxOptions(w, v.o, t);
}
function readDrawingCmdSetTextboxOptions(r, t) {
  void t;
  const f_o = readTextboxOptions(r, t);
  const o = { o: f_o };
  return o;
}
function writeDrawingCmdSetShapeEffect(w, v, t) {
  void t;
  w.bitmap([v.preset !== void 0]);
  writeEffectKind(w, v.kind, t);
  if (v.preset !== void 0) {
    w.utf16(v.preset);
  }
}
function readDrawingCmdSetShapeEffect(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = readEffectKind(r, t);
  let f_preset;
  if (bitAt(bm, 0)) f_preset = r.utf16();
  const o = { kind: f_kind };
  if (f_preset !== void 0) o.preset = f_preset;
  return o;
}
function writeDrawingCmdLinkTextboxTo(w, v, t) {
  void t;
  w.utf16(v.key);
}
function readDrawingCmdLinkTextboxTo(r, t) {
  void t;
  const f_key = r.utf16();
  const o = { key: f_key };
  return o;
}
function writeDrawingCmdInsertTextbox(w, v, t) {
  void t;
  w.bitmap([v.page !== void 0, v.themeAccent1 !== void 0, v.user !== void 0]);
  w.utf16(v.id);
  if (v.page !== void 0) {
    w.u32(v.page);
  }
  if (v.themeAccent1 !== void 0) {
    w.utf16(v.themeAccent1);
  }
  w.utf16(v.lang);
  if (v.user !== void 0) {
    writeGalleryBox(w, v.user, t);
  }
}
function readDrawingCmdInsertTextbox(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_id = r.utf16();
  let f_page;
  if (bitAt(bm, 0)) f_page = r.u32();
  let f_theme_accent1;
  if (bitAt(bm, 1)) f_theme_accent1 = r.utf16();
  const f_lang = r.utf16();
  let f_user;
  if (bitAt(bm, 2)) f_user = readGalleryBox(r, t);
  const o = { id: f_id, lang: f_lang };
  if (f_page !== void 0) o.page = f_page;
  if (f_theme_accent1 !== void 0) o.themeAccent1 = f_theme_accent1;
  if (f_user !== void 0) o.user = f_user;
  return o;
}
function writeDrawingCmdCreateDrawnTextbox(w, v, t) {
  void t;
  w.bitmap([!!v.vertical, v.anchorPara !== void 0]);
  w.u32(v.page);
  writeObjRect(w, v.rect, t);
  if (v.anchorPara !== void 0) {
    w.u32(v.anchorPara);
  }
  w.utf16(v.lang);
}
function readDrawingCmdCreateDrawnTextbox(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_page = r.u32();
  const f_rect = readObjRect(r, t);
  const f_vertical = bitAt(bm, 0);
  let f_anchor_para;
  if (bitAt(bm, 1)) f_anchor_para = r.u32();
  const f_lang = r.utf16();
  const o = { page: f_page, rect: f_rect, vertical: f_vertical, lang: f_lang };
  if (f_anchor_para !== void 0) o.anchorPara = f_anchor_para;
  return o;
}
function writeDrawingCmdPlaceAt(w, v, t) {
  void t;
  writeObjFrame(w, v.frame, t);
  w.f64(v.x);
  w.f64(v.y);
}
function readDrawingCmdPlaceAt(r, t) {
  void t;
  const f_frame = readObjFrame(r, t);
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { frame: f_frame, x: f_x, y: f_y };
  return o;
}
function writeDrawingCmdAlignObjects(w, v, t) {
  void t;
  writeAlignKind(w, v.kind, t);
  w.len(v.rects.length);
  for (const e0 of v.rects) {
    writeObjFacts(w, e0, t);
  }
}
function readDrawingCmdAlignObjects(r, t) {
  void t;
  const f_kind = readAlignKind(r, t);
  const f_rects = r.list(8, () => readObjFacts(r, t));
  const o = { kind: f_kind, rects: f_rects };
  return o;
}
function writeDrawingCmdEditSelectedTextbox(w, v, t) {
  void t;
  w.u32(v.page);
}
function readDrawingCmdEditSelectedTextbox(r, t) {
  void t;
  const f_page = r.u32();
  const o = { page: f_page };
  return o;
}
function writeDrawingCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "selectObject":
      w.u32(0);
      writeDrawingCmdSelectObject(w, v, t);
      break;
    case "selectInline":
      w.u32(1);
      writeDrawingCmdSelectInline(w, v, t);
      break;
    case "selectPaneItem":
      w.u32(2);
      writeDrawingCmdSelectPaneItem(w, v, t);
      break;
    case "selectPaneItems":
      w.u32(3);
      writeDrawingCmdSelectPaneItems(w, v, t);
      break;
    case "renamePaneItem":
      w.u32(4);
      writeDrawingCmdRenamePaneItem(w, v, t);
      break;
    case "setPaneItemHidden":
      w.u32(5);
      writeDrawingCmdSetPaneItemHidden(w, v, t);
      break;
    case "setShapeFill":
      w.u32(6);
      writeDrawingCmdSetShapeFill(w, v, t);
      break;
    case "setShapePictureFill":
      w.u32(7);
      writeDrawingCmdSetShapePictureFill(w, v, t);
      break;
    case "setShapeOutline":
      w.u32(8);
      writeDrawingCmdSetShapeOutline(w, v, t);
      break;
    case "setShapeFormat":
      w.u32(9);
      writeDrawingCmdSetShapeFormat(w, v, t);
      break;
    case "setShapeStyle":
      w.u32(10);
      writeDrawingCmdSetShapeStyle(w, v, t);
      break;
    case "changeShape":
      w.u32(11);
      writeDrawingCmdChangeShape(w, v, t);
      break;
    case "setTextboxOptions":
      w.u32(12);
      writeDrawingCmdSetTextboxOptions(w, v, t);
      break;
    case "onShape":
      w.u32(13);
      writePictureCmd(w, v.v, t);
      break;
    case "setShapeEffect":
      w.u32(14);
      writeDrawingCmdSetShapeEffect(w, v, t);
      break;
    case "deleteSelectedShape":
      w.u32(15);
      break;
    case "linkTextboxTo":
      w.u32(16);
      writeDrawingCmdLinkTextboxTo(w, v, t);
      break;
    case "breakTextboxLink":
      w.u32(17);
      break;
    case "insertTextbox":
      w.u32(18);
      writeDrawingCmdInsertTextbox(w, v, t);
      break;
    case "createDrawnTextbox":
      w.u32(19);
      writeDrawingCmdCreateDrawnTextbox(w, v, t);
      break;
    case "placeAt":
      w.u32(20);
      writeDrawingCmdPlaceAt(w, v, t);
      break;
    case "setAsDefaultTextbox":
      w.u32(21);
      break;
    case "alignObjects":
      w.u32(22);
      writeDrawingCmdAlignObjects(w, v, t);
      break;
    case "editSelectedTextbox":
      w.u32(23);
      writeDrawingCmdEditSelectedTextbox(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of DrawingCmd`);
  }
}
function readDrawingCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readDrawingCmdSelectObject(r, t), { t: "selectObject" });
      break;
    case 1:
      out = Object.assign(readDrawingCmdSelectInline(r, t), { t: "selectInline" });
      break;
    case 2:
      out = Object.assign(readDrawingCmdSelectPaneItem(r, t), { t: "selectPaneItem" });
      break;
    case 3:
      out = Object.assign(readDrawingCmdSelectPaneItems(r, t), { t: "selectPaneItems" });
      break;
    case 4:
      out = Object.assign(readDrawingCmdRenamePaneItem(r, t), { t: "renamePaneItem" });
      break;
    case 5:
      out = Object.assign(readDrawingCmdSetPaneItemHidden(r, t), { t: "setPaneItemHidden" });
      break;
    case 6:
      out = Object.assign(readDrawingCmdSetShapeFill(r, t), { t: "setShapeFill" });
      break;
    case 7:
      out = Object.assign(readDrawingCmdSetShapePictureFill(r, t), { t: "setShapePictureFill" });
      break;
    case 8:
      out = Object.assign(readDrawingCmdSetShapeOutline(r, t), { t: "setShapeOutline" });
      break;
    case 9:
      out = Object.assign(readDrawingCmdSetShapeFormat(r, t), { t: "setShapeFormat" });
      break;
    case 10:
      out = Object.assign(readDrawingCmdSetShapeStyle(r, t), { t: "setShapeStyle" });
      break;
    case 11:
      out = Object.assign(readDrawingCmdChangeShape(r, t), { t: "changeShape" });
      break;
    case 12:
      out = Object.assign(readDrawingCmdSetTextboxOptions(r, t), { t: "setTextboxOptions" });
      break;
    case 13:
      out = { t: "onShape", v: readPictureCmd(r, t) };
      break;
    case 14:
      out = Object.assign(readDrawingCmdSetShapeEffect(r, t), { t: "setShapeEffect" });
      break;
    case 15:
      out = { t: "deleteSelectedShape" };
      break;
    case 16:
      out = Object.assign(readDrawingCmdLinkTextboxTo(r, t), { t: "linkTextboxTo" });
      break;
    case 17:
      out = { t: "breakTextboxLink" };
      break;
    case 18:
      out = Object.assign(readDrawingCmdInsertTextbox(r, t), { t: "insertTextbox" });
      break;
    case 19:
      out = Object.assign(readDrawingCmdCreateDrawnTextbox(r, t), { t: "createDrawnTextbox" });
      break;
    case 20:
      out = Object.assign(readDrawingCmdPlaceAt(r, t), { t: "placeAt" });
      break;
    case 21:
      out = { t: "setAsDefaultTextbox" };
      break;
    case 22:
      out = Object.assign(readDrawingCmdAlignObjects(r, t), { t: "alignObjects" });
      break;
    case 23:
      out = Object.assign(readDrawingCmdEditSelectedTextbox(r, t), { t: "editSelectedTextbox" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of DrawingCmd`);
  }
  return out;
}
function writePictureCmdSetWrap(w, v, t) {
  void t;
  writePicWrapKind(w, v.kind, t);
}
function readPictureCmdSetWrap(r, t) {
  void t;
  const f_kind = readPicWrapKind(r, t);
  const o = { kind: f_kind };
  return o;
}
function writePictureCmdSetPosition(w, v, t) {
  void t;
  w.utf16(v.preset);
  writeObjFacts(w, v.facts, t);
}
function readPictureCmdSetPosition(r, t) {
  void t;
  const f_preset = r.utf16();
  const f_facts = readObjFacts(r, t);
  const o = { preset: f_preset, facts: f_facts };
  return o;
}
function writePictureCmdSetMoveWithText(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
  writeObjFacts(w, v.facts, t);
}
function readPictureCmdSetMoveWithText(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const f_facts = readObjFacts(r, t);
  const o = { on: f_on, facts: f_facts };
  return o;
}
function writePictureCmdSetLockAnchor(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
}
function readPictureCmdSetLockAnchor(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const o = { on: f_on };
  return o;
}
function writePictureCmdSetAlignTo(w, v, t) {
  void t;
  w.bitmap([!!v.page]);
}
function readPictureCmdSetAlignTo(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_page = bitAt(bm, 0);
  const o = { page: f_page };
  return o;
}
function writePictureCmdAlign(w, v, t) {
  void t;
  w.bitmap([v.relativeTo !== void 0]);
  writeAlignKind(w, v.kind, t);
  if (v.relativeTo !== void 0) {
    w.utf16(v.relativeTo);
  }
  w.len(v.rects.length);
  for (const e0 of v.rects) {
    writeObjFacts(w, e0, t);
  }
}
function readPictureCmdAlign(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = readAlignKind(r, t);
  let f_relative_to;
  if (bitAt(bm, 0)) f_relative_to = r.utf16();
  const f_rects = r.list(8, () => readObjFacts(r, t));
  const o = { kind: f_kind, rects: f_rects };
  if (f_relative_to !== void 0) o.relativeTo = f_relative_to;
  return o;
}
function writePictureCmdSetSize(w, v, t) {
  void t;
  w.bitmap([v.widthPt !== void 0, v.heightPt !== void 0, v.lockAspect !== void 0]);
  if (v.widthPt !== void 0) {
    w.f64(v.widthPt);
  }
  if (v.heightPt !== void 0) {
    w.f64(v.heightPt);
  }
  if (v.lockAspect !== void 0) {
    w.bool(v.lockAspect);
  }
}
function readPictureCmdSetSize(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_width_pt;
  if (bitAt(bm, 0)) f_width_pt = r.f64();
  let f_height_pt;
  if (bitAt(bm, 1)) f_height_pt = r.f64();
  let f_lock_aspect;
  if (bitAt(bm, 2)) f_lock_aspect = r.bool();
  const o = {};
  if (f_width_pt !== void 0) o.widthPt = f_width_pt;
  if (f_height_pt !== void 0) o.heightPt = f_height_pt;
  if (f_lock_aspect !== void 0) o.lockAspect = f_lock_aspect;
  return o;
}
function writePictureCmdSetRotation(w, v, t) {
  void t;
  w.f64(v.deg);
}
function readPictureCmdSetRotation(r, t) {
  void t;
  const f_deg = r.f64();
  const o = { deg: f_deg };
  return o;
}
function writePictureCmdRotate(w, v, t) {
  void t;
  w.f64(v.deg);
}
function readPictureCmdRotate(r, t) {
  void t;
  const f_deg = r.f64();
  const o = { deg: f_deg };
  return o;
}
function writePictureCmdFlip(w, v, t) {
  void t;
  w.bitmap([!!v.vertical]);
}
function readPictureCmdFlip(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_vertical = bitAt(bm, 0);
  const o = { vertical: f_vertical };
  return o;
}
function writePictureCmdSetAltText(w, v, t) {
  void t;
  w.bitmap([v.text !== void 0, v.title !== void 0, v.decorative !== void 0]);
  if (v.text !== void 0) {
    w.utf16(v.text);
  }
  if (v.title !== void 0) {
    w.utf16(v.title);
  }
  if (v.decorative !== void 0) {
    w.bool(v.decorative);
  }
}
function readPictureCmdSetAltText(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_text;
  if (bitAt(bm, 0)) f_text = r.utf16();
  let f_title;
  if (bitAt(bm, 1)) f_title = r.utf16();
  let f_decorative;
  if (bitAt(bm, 2)) f_decorative = r.bool();
  const o = {};
  if (f_text !== void 0) o.text = f_text;
  if (f_title !== void 0) o.title = f_title;
  if (f_decorative !== void 0) o.decorative = f_decorative;
  return o;
}
function writePictureCmdArrange(w, v, t) {
  void t;
  writeArrangeOp(w, v.op, t);
}
function readPictureCmdArrange(r, t) {
  void t;
  const f_op = readArrangeOp(r, t);
  const o = { op: f_op };
  return o;
}
function writePictureCmdSetLayout(w, v, t) {
  void t;
  writeLayoutInput(w, v.o, t);
  writeObjFacts(w, v.facts, t);
}
function readPictureCmdSetLayout(r, t) {
  void t;
  const f_o = readLayoutInput(r, t);
  const f_facts = readObjFacts(r, t);
  const o = { o: f_o, facts: f_facts };
  return o;
}
function writePictureCmdSetBorder(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0, v.weightPt !== void 0, v.dash !== void 0]);
  if (v.color !== void 0) {
    writeNullablePicColor(w, v.color, t);
  }
  if (v.weightPt !== void 0) {
    w.f64(v.weightPt);
  }
  if (v.dash !== void 0) {
    w.utf16(v.dash);
  }
}
function readPictureCmdSetBorder(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_color;
  if (bitAt(bm, 0)) f_color = readNullablePicColor(r, t);
  let f_weight_pt;
  if (bitAt(bm, 1)) f_weight_pt = r.f64();
  let f_dash;
  if (bitAt(bm, 2)) f_dash = r.utf16();
  const o = {};
  if (f_color !== void 0) o.color = f_color;
  if (f_weight_pt !== void 0) o.weightPt = f_weight_pt;
  if (f_dash !== void 0) o.dash = f_dash;
  return o;
}
function writePictureCmdSetFormat(w, v, t) {
  void t;
  writeFormatArg(w, v.fmt, t);
}
function readPictureCmdSetFormat(r, t) {
  void t;
  const f_fmt = readFormatArg(r, t);
  const o = { fmt: f_fmt };
  return o;
}
function writePictureCmdSetEffect(w, v, t) {
  void t;
  w.bitmap([v.preset !== void 0]);
  writeEffectKind(w, v.kind, t);
  if (v.preset !== void 0) {
    w.utf16(v.preset);
  }
}
function readPictureCmdSetEffect(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = readEffectKind(r, t);
  let f_preset;
  if (bitAt(bm, 0)) f_preset = r.utf16();
  const o = { kind: f_kind };
  if (f_preset !== void 0) o.preset = f_preset;
  return o;
}
function writePictureCmdCropFillFit(w, v, t) {
  void t;
  w.bitmap([!!v.fill, v.naturalPt !== void 0]);
  if (v.naturalPt !== void 0) {
    writeTupF64F64(w, v.naturalPt, t);
  }
}
function readPictureCmdCropFillFit(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_fill = bitAt(bm, 0);
  let f_natural_pt;
  if (bitAt(bm, 1)) f_natural_pt = readTupF64F64(r, t);
  const o = { fill: f_fill };
  if (f_natural_pt !== void 0) o.naturalPt = f_natural_pt;
  return o;
}
function writePictureCmdCropToAspect(w, v, t) {
  void t;
  w.f64(v.w);
  w.f64(v.h);
}
function readPictureCmdCropToAspect(r, t) {
  void t;
  const f_w = r.f64();
  const f_h = r.f64();
  const o = { w: f_w, h: f_h };
  return o;
}
function writePictureCmdCropToShape(w, v, t) {
  void t;
  w.utf16(v.prst);
}
function readPictureCmdCropToShape(r, t) {
  void t;
  const f_prst = r.utf16();
  const o = { prst: f_prst };
  return o;
}
function writePictureCmdSetTransparency(w, v, t) {
  void t;
  w.f64(v.pct);
}
function readPictureCmdSetTransparency(r, t) {
  void t;
  const f_pct = r.f64();
  const o = { pct: f_pct };
  return o;
}
function writePictureCmdSetRecolor(w, v, t) {
  void t;
  writeRecolorArg(w, v.arg, t);
}
function readPictureCmdSetRecolor(r, t) {
  void t;
  const f_arg = readRecolorArg(r, t);
  const o = { arg: f_arg };
  return o;
}
function writePictureCmdSetTransparentColor(w, v, t) {
  void t;
  w.bitmap([v.hex !== void 0]);
  if (v.hex !== void 0) {
    w.utf16(v.hex);
  }
}
function readPictureCmdSetTransparentColor(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_hex;
  if (bitAt(bm, 0)) f_hex = r.utf16();
  const o = {};
  if (f_hex !== void 0) o.hex = f_hex;
  return o;
}
function writePictureCmdSetCrop(w, v, t) {
  void t;
  w.f64(v.l);
  w.f64(v.t);
  w.f64(v.r);
  w.f64(v.b);
}
function readPictureCmdSetCrop(r, t) {
  void t;
  const f_l = r.f64();
  const f_t = r.f64();
  const f_r = r.f64();
  const f_b = r.f64();
  const o = { l: f_l, t: f_t, r: f_r, b: f_b };
  return o;
}
function writePictureCmdReset(w, v, t) {
  void t;
  w.bitmap([!!v.size, v.naturalPt !== void 0]);
  if (v.naturalPt !== void 0) {
    writeTupF64F64(w, v.naturalPt, t);
  }
}
function readPictureCmdReset(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_size = bitAt(bm, 0);
  let f_natural_pt;
  if (bitAt(bm, 1)) f_natural_pt = readTupF64F64(r, t);
  const o = { size: f_size };
  if (f_natural_pt !== void 0) o.naturalPt = f_natural_pt;
  return o;
}
function writePictureCmdInsert(w, v, t) {
  void t;
  w.bitmap([v.ole !== void 0, v.maxWidthTwips !== void 0]);
  w.bytes(v.data);
  w.utf16(v.ext);
  if (v.ole !== void 0) {
    writeOleArg(w, v.ole, t);
  }
  if (v.maxWidthTwips !== void 0) {
    w.f64(v.maxWidthTwips);
  }
}
function readPictureCmdInsert(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_data = r.bytes();
  const f_ext = r.utf16();
  let f_ole;
  if (bitAt(bm, 0)) f_ole = readOleArg(r, t);
  let f_max_width_twips;
  if (bitAt(bm, 1)) f_max_width_twips = r.f64();
  const o = { data: f_data, ext: f_ext };
  if (f_ole !== void 0) o.ole = f_ole;
  if (f_max_width_twips !== void 0) o.maxWidthTwips = f_max_width_twips;
  return o;
}
function writePictureCmdSetAdjust(w, v, t) {
  void t;
  writeAdjustArg(w, v.o, t);
}
function readPictureCmdSetAdjust(r, t) {
  void t;
  const f_o = readAdjustArg(r, t);
  const o = { o: f_o };
  return o;
}
function writePictureCmdChange(w, v, t) {
  void t;
  w.bytes(v.data);
  w.utf16(v.ext);
}
function readPictureCmdChange(r, t) {
  void t;
  const f_data = r.bytes();
  const f_ext = r.utf16();
  const o = { data: f_data, ext: f_ext };
  return o;
}
function writePictureCmdCompress(w, v, t) {
  void t;
  w.bitmap([!!v.deleteCropped, !!v.all]);
  w.f64(v.ppi);
}
function readPictureCmdCompress(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_ppi = r.f64();
  const f_delete_cropped = bitAt(bm, 0);
  const f_all = bitAt(bm, 1);
  const o = { ppi: f_ppi, deleteCropped: f_delete_cropped, all: f_all };
  return o;
}
function writePictureCmd(w, v, t) {
  void t;
  switch (v.$t) {
    case "setWrap":
      w.u32(0);
      writePictureCmdSetWrap(w, v, t);
      break;
    case "setPosition":
      w.u32(1);
      writePictureCmdSetPosition(w, v, t);
      break;
    case "setMoveWithText":
      w.u32(2);
      writePictureCmdSetMoveWithText(w, v, t);
      break;
    case "setLockAnchor":
      w.u32(3);
      writePictureCmdSetLockAnchor(w, v, t);
      break;
    case "setAlignTo":
      w.u32(4);
      writePictureCmdSetAlignTo(w, v, t);
      break;
    case "align":
      w.u32(5);
      writePictureCmdAlign(w, v, t);
      break;
    case "setSize":
      w.u32(6);
      writePictureCmdSetSize(w, v, t);
      break;
    case "setRotation":
      w.u32(7);
      writePictureCmdSetRotation(w, v, t);
      break;
    case "rotate":
      w.u32(8);
      writePictureCmdRotate(w, v, t);
      break;
    case "flip":
      w.u32(9);
      writePictureCmdFlip(w, v, t);
      break;
    case "setAltText":
      w.u32(10);
      writePictureCmdSetAltText(w, v, t);
      break;
    case "arrange":
      w.u32(11);
      writePictureCmdArrange(w, v, t);
      break;
    case "setLayout":
      w.u32(12);
      writePictureCmdSetLayout(w, v, t);
      break;
    case "setBorder":
      w.u32(13);
      writePictureCmdSetBorder(w, v, t);
      break;
    case "setFormat":
      w.u32(14);
      writePictureCmdSetFormat(w, v, t);
      break;
    case "setEffect":
      w.u32(15);
      writePictureCmdSetEffect(w, v, t);
      break;
    case "cropFillFit":
      w.u32(16);
      writePictureCmdCropFillFit(w, v, t);
      break;
    case "cropToAspect":
      w.u32(17);
      writePictureCmdCropToAspect(w, v, t);
      break;
    case "cropToShape":
      w.u32(18);
      writePictureCmdCropToShape(w, v, t);
      break;
    case "setTransparency":
      w.u32(19);
      writePictureCmdSetTransparency(w, v, t);
      break;
    case "setRecolor":
      w.u32(20);
      writePictureCmdSetRecolor(w, v, t);
      break;
    case "setTransparentColor":
      w.u32(21);
      writePictureCmdSetTransparentColor(w, v, t);
      break;
    case "setCrop":
      w.u32(22);
      writePictureCmdSetCrop(w, v, t);
      break;
    case "reset":
      w.u32(23);
      writePictureCmdReset(w, v, t);
      break;
    case "deleteSelectedImage":
      w.u32(24);
      break;
    case "insert":
      w.u32(25);
      writePictureCmdInsert(w, v, t);
      break;
    case "setAdjust":
      w.u32(26);
      writePictureCmdSetAdjust(w, v, t);
      break;
    case "change":
      w.u32(27);
      writePictureCmdChange(w, v, t);
      break;
    case "compress":
      w.u32(28);
      writePictureCmdCompress(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.$t)}" is not a variant of PictureCmd`);
  }
}
function readPictureCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPictureCmdSetWrap(r, t), { $t: "setWrap" });
      break;
    case 1:
      out = Object.assign(readPictureCmdSetPosition(r, t), { $t: "setPosition" });
      break;
    case 2:
      out = Object.assign(readPictureCmdSetMoveWithText(r, t), { $t: "setMoveWithText" });
      break;
    case 3:
      out = Object.assign(readPictureCmdSetLockAnchor(r, t), { $t: "setLockAnchor" });
      break;
    case 4:
      out = Object.assign(readPictureCmdSetAlignTo(r, t), { $t: "setAlignTo" });
      break;
    case 5:
      out = Object.assign(readPictureCmdAlign(r, t), { $t: "align" });
      break;
    case 6:
      out = Object.assign(readPictureCmdSetSize(r, t), { $t: "setSize" });
      break;
    case 7:
      out = Object.assign(readPictureCmdSetRotation(r, t), { $t: "setRotation" });
      break;
    case 8:
      out = Object.assign(readPictureCmdRotate(r, t), { $t: "rotate" });
      break;
    case 9:
      out = Object.assign(readPictureCmdFlip(r, t), { $t: "flip" });
      break;
    case 10:
      out = Object.assign(readPictureCmdSetAltText(r, t), { $t: "setAltText" });
      break;
    case 11:
      out = Object.assign(readPictureCmdArrange(r, t), { $t: "arrange" });
      break;
    case 12:
      out = Object.assign(readPictureCmdSetLayout(r, t), { $t: "setLayout" });
      break;
    case 13:
      out = Object.assign(readPictureCmdSetBorder(r, t), { $t: "setBorder" });
      break;
    case 14:
      out = Object.assign(readPictureCmdSetFormat(r, t), { $t: "setFormat" });
      break;
    case 15:
      out = Object.assign(readPictureCmdSetEffect(r, t), { $t: "setEffect" });
      break;
    case 16:
      out = Object.assign(readPictureCmdCropFillFit(r, t), { $t: "cropFillFit" });
      break;
    case 17:
      out = Object.assign(readPictureCmdCropToAspect(r, t), { $t: "cropToAspect" });
      break;
    case 18:
      out = Object.assign(readPictureCmdCropToShape(r, t), { $t: "cropToShape" });
      break;
    case 19:
      out = Object.assign(readPictureCmdSetTransparency(r, t), { $t: "setTransparency" });
      break;
    case 20:
      out = Object.assign(readPictureCmdSetRecolor(r, t), { $t: "setRecolor" });
      break;
    case 21:
      out = Object.assign(readPictureCmdSetTransparentColor(r, t), { $t: "setTransparentColor" });
      break;
    case 22:
      out = Object.assign(readPictureCmdSetCrop(r, t), { $t: "setCrop" });
      break;
    case 23:
      out = Object.assign(readPictureCmdReset(r, t), { $t: "reset" });
      break;
    case 24:
      out = { $t: "deleteSelectedImage" };
      break;
    case 25:
      out = Object.assign(readPictureCmdInsert(r, t), { $t: "insert" });
      break;
    case 26:
      out = Object.assign(readPictureCmdSetAdjust(r, t), { $t: "setAdjust" });
      break;
    case 27:
      out = Object.assign(readPictureCmdChange(r, t), { $t: "change" });
      break;
    case 28:
      out = Object.assign(readPictureCmdCompress(r, t), { $t: "compress" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of PictureCmd`);
  }
  return out;
}
function writePageCmdSetPageColor(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  if (v.color !== void 0) {
    writeColorArg(w, v.color, t);
  }
}
function readPageCmdSetPageColor(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_color;
  if (bitAt(bm, 0)) f_color = readColorArg(r, t);
  const o = {};
  if (f_color !== void 0) o.color = f_color;
  return o;
}
function writePageCmdSetPageFill(w, v, t) {
  void t;
  w.bitmap([v.fill !== void 0]);
  if (v.fill !== void 0) {
    writePageFillInput(w, v.fill, t);
  }
  writePageLang(w, v.lang, t);
}
function readPageCmdSetPageFill(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_fill;
  if (bitAt(bm, 0)) f_fill = readPageFillInput(r, t);
  const f_lang = readPageLang(r, t);
  const o = { lang: f_lang };
  if (f_fill !== void 0) o.fill = f_fill;
  return o;
}
function writePageCmdSetWatermark(w, v, t) {
  void t;
  w.bitmap([v.reenter !== void 0]);
  writeWatermarkArg(w, v.spec, t);
  writeHfAt(w, v.at, t);
  writePageLang(w, v.lang, t);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readPageCmdSetWatermark(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_spec = readWatermarkArg(r, t);
  const f_at = readHfAt(r, t);
  const f_lang = readPageLang(r, t);
  let f_reenter;
  if (bitAt(bm, 0)) f_reenter = readHfReenter(r, t);
  const o = { spec: f_spec, at: f_at, lang: f_lang };
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writePageCmdRemoveWatermark(w, v, t) {
  void t;
  w.bitmap([v.reenter !== void 0]);
  if (v.reenter !== void 0) {
    writeHfReenter(w, v.reenter, t);
  }
}
function readPageCmdRemoveWatermark(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_reenter;
  if (bitAt(bm, 0)) f_reenter = readHfReenter(r, t);
  const o = {};
  if (f_reenter !== void 0) o.reenter = f_reenter;
  return o;
}
function writePageCmdInsertCoverPage(w, v, t) {
  void t;
  w.utf16(v.id);
  writePageLang(w, v.lang, t);
}
function readPageCmdInsertCoverPage(r, t) {
  void t;
  const f_id = r.utf16();
  const f_lang = readPageLang(r, t);
  const o = { id: f_id, lang: f_lang };
  return o;
}
function writePageCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "setPageColor":
      w.u32(0);
      writePageCmdSetPageColor(w, v, t);
      break;
    case "setPageFill":
      w.u32(1);
      writePageCmdSetPageFill(w, v, t);
      break;
    case "setWatermark":
      w.u32(2);
      writePageCmdSetWatermark(w, v, t);
      break;
    case "removeWatermark":
      w.u32(3);
      writePageCmdRemoveWatermark(w, v, t);
      break;
    case "insertCoverPage":
      w.u32(4);
      writePageCmdInsertCoverPage(w, v, t);
      break;
    case "removeCoverPage":
      w.u32(5);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of PageCmd`);
  }
}
function readPageCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPageCmdSetPageColor(r, t), { t: "setPageColor" });
      break;
    case 1:
      out = Object.assign(readPageCmdSetPageFill(r, t), { t: "setPageFill" });
      break;
    case 2:
      out = Object.assign(readPageCmdSetWatermark(r, t), { t: "setWatermark" });
      break;
    case 3:
      out = Object.assign(readPageCmdRemoveWatermark(r, t), { t: "removeWatermark" });
      break;
    case 4:
      out = Object.assign(readPageCmdInsertCoverPage(r, t), { t: "insertCoverPage" });
      break;
    case 5:
      out = { t: "removeCoverPage" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of PageCmd`);
  }
  return out;
}
function writeTextLayoutCmdSetDefaultTabStop(w, v, t) {
  void t;
  w.f64(v.twips);
}
function readTextLayoutCmdSetDefaultTabStop(r, t) {
  void t;
  const f_twips = r.f64();
  const o = { twips: f_twips };
  return o;
}
function writeTextLayoutCmdSetHyphenation(w, v, t) {
  void t;
  w.bitmap([!!v.auto]);
}
function readTextLayoutCmdSetHyphenation(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_auto = bitAt(bm, 0);
  const o = { auto: f_auto };
  return o;
}
function writeTextLayoutCmdSetHyphenationOptions(w, v, t) {
  void t;
  writeHyphenationPatch(w, v.o, t);
}
function readTextLayoutCmdSetHyphenationOptions(r, t) {
  void t;
  const f_o = readHyphenationPatch(r, t);
  const o = { o: f_o };
  return o;
}
function writeTextLayoutCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "setDefaultTabStop":
      w.u32(0);
      writeTextLayoutCmdSetDefaultTabStop(w, v, t);
      break;
    case "setHyphenation":
      w.u32(1);
      writeTextLayoutCmdSetHyphenation(w, v, t);
      break;
    case "setHyphenationOptions":
      w.u32(2);
      writeTextLayoutCmdSetHyphenationOptions(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of TextLayoutCmd`);
  }
}
function readTextLayoutCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readTextLayoutCmdSetDefaultTabStop(r, t), { t: "setDefaultTabStop" });
      break;
    case 1:
      out = Object.assign(readTextLayoutCmdSetHyphenation(r, t), { t: "setHyphenation" });
      break;
    case 2:
      out = Object.assign(readTextLayoutCmdSetHyphenationOptions(r, t), { t: "setHyphenationOptions" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of TextLayoutCmd`);
  }
  return out;
}
function writeClipboardCmdPaste(w, v, t) {
  void t;
  w.bitmap([v.mode !== void 0]);
  if (v.mode !== void 0) {
    writePasteMode(w, v.mode, t);
  }
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPaste(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_mode;
  if (bitAt(bm, 0)) f_mode = readPasteMode(r, t);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { layout: f_layout };
  if (f_mode !== void 0) o.mode = f_mode;
  return o;
}
function writeClipboardCmdPasteData(w, v, t) {
  void t;
  w.bitmap([v.html !== void 0, v.image !== void 0, v.mode !== void 0, v.list !== void 0]);
  w.utf16(v.text);
  if (v.html !== void 0) {
    w.bytes(v.html);
  }
  if (v.image !== void 0) {
    writeClipImage(w, v.image, t);
  }
  writeRichPick(w, v.rich, t);
  if (v.mode !== void 0) {
    writePasteMode(w, v.mode, t);
  }
  if (v.list !== void 0) {
    writeListPasteMode(w, v.list, t);
  }
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPasteData(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_text = r.utf16();
  let f_html;
  if (bitAt(bm, 0)) f_html = r.bytes();
  let f_image;
  if (bitAt(bm, 1)) f_image = readClipImage(r, t);
  const f_rich = readRichPick(r, t);
  let f_mode;
  if (bitAt(bm, 2)) f_mode = readPasteMode(r, t);
  let f_list;
  if (bitAt(bm, 3)) f_list = readListPasteMode(r, t);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { text: f_text, rich: f_rich, layout: f_layout };
  if (f_html !== void 0) o.html = f_html;
  if (f_image !== void 0) o.image = f_image;
  if (f_mode !== void 0) o.mode = f_mode;
  if (f_list !== void 0) o.list = f_list;
  return o;
}
function writeClipboardCmdPasteText(w, v, t) {
  void t;
  w.utf16(v.text);
}
function readClipboardCmdPasteText(r, t) {
  void t;
  const f_text = r.utf16();
  const o = { text: f_text };
  return o;
}
function writeClipboardCmdRepaste(w, v, t) {
  void t;
  w.bitmap([v.list !== void 0]);
  writePasteMode(w, v.mode, t);
  if (v.list !== void 0) {
    writeListPasteMode(w, v.list, t);
  }
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdRepaste(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_mode = readPasteMode(r, t);
  let f_list;
  if (bitAt(bm, 0)) f_list = readListPasteMode(r, t);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { mode: f_mode, layout: f_layout };
  if (f_list !== void 0) o.list = f_list;
  return o;
}
function writeClipboardCmdPasteCells(w, v, t) {
  void t;
  writeCellsPasteMode(w, v.mode, t);
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPasteCells(r, t) {
  void t;
  const f_mode = readCellsPasteMode(r, t);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { mode: f_mode, layout: f_layout };
  return o;
}
function writeClipboardCmdPasteSpecial(w, v, t) {
  void t;
  w.bitmap([!!v.link]);
  writePasteSpecialFormat(w, v.format, t);
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPasteSpecial(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_format = readPasteSpecialFormat(r, t);
  const f_link = bitAt(bm, 0);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { format: f_format, link: f_link, layout: f_layout };
  return o;
}
function writeClipboardCmdPasteClipboardItem(w, v, t) {
  void t;
  w.bitmap([v.mode !== void 0]);
  w.u32(v.id);
  if (v.mode !== void 0) {
    writePasteMode(w, v.mode, t);
  }
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPasteClipboardItem(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_id = r.u32();
  let f_mode;
  if (bitAt(bm, 0)) f_mode = readPasteMode(r, t);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { id: f_id, layout: f_layout };
  if (f_mode !== void 0) o.mode = f_mode;
  return o;
}
function writeClipboardCmdPasteAllClipboardItems(w, v, t) {
  void t;
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPasteAllClipboardItems(r, t) {
  void t;
  const f_layout = readPasteLayoutIn(r, t);
  const o = { layout: f_layout };
  return o;
}
function writeClipboardCmdRemoveClipboardItem(w, v, t) {
  void t;
  w.u32(v.id);
}
function readClipboardCmdRemoveClipboardItem(r, t) {
  void t;
  const f_id = r.u32();
  const o = { id: f_id };
  return o;
}
function writeClipboardCmdSetDocumentPath(w, v, t) {
  void t;
  w.bitmap([v.path !== void 0]);
  if (v.path !== void 0) {
    w.utf16(v.path);
  }
}
function readClipboardCmdSetDocumentPath(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_path;
  if (bitAt(bm, 0)) f_path = r.utf16();
  const o = {};
  if (f_path !== void 0) o.path = f_path;
  return o;
}
function writeClipboardCmdSetPasteDefaults(w, v, t) {
  void t;
  writePasteDefaults(w, v.defaults, t);
}
function readClipboardCmdSetPasteDefaults(r, t) {
  void t;
  const f_defaults = readPasteDefaults(r, t);
  const o = { defaults: f_defaults };
  return o;
}
function writeClipboardCmdSetInlineTypes(w, v, t) {
  void t;
  w.len(v.types.length);
  for (const e0 of v.types) {
    w.utf16(e0);
  }
}
function readClipboardCmdSetInlineTypes(r, t) {
  void t;
  const f_types = r.list(8, () => r.utf16());
  const o = { types: f_types };
  return o;
}
function writeClipboardCmdAddLinkSource(w, v, t) {
  void t;
  w.bitmap([v.item !== void 0]);
  if (v.item !== void 0) {
    w.u32(v.item);
  }
}
function readClipboardCmdAddLinkSource(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_item;
  if (bitAt(bm, 0)) f_item = r.u32();
  const o = {};
  if (f_item !== void 0) o.item = f_item;
  return o;
}
function writeClipboardCmdPasteLinkWith(w, v, t) {
  void t;
  w.bitmap([v.item !== void 0, !!v.text]);
  w.utf16(v.name);
  if (v.item !== void 0) {
    w.u32(v.item);
  }
  writePasteLayoutIn(w, v.layout, t);
}
function readClipboardCmdPasteLinkWith(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_name = r.utf16();
  let f_item;
  if (bitAt(bm, 0)) f_item = r.u32();
  const f_text = bitAt(bm, 1);
  const f_layout = readPasteLayoutIn(r, t);
  const o = { name: f_name, text: f_text, layout: f_layout };
  if (f_item !== void 0) o.item = f_item;
  return o;
}
function writeClipboardCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "copy":
      w.u32(0);
      break;
    case "cut":
      w.u32(1);
      break;
    case "paste":
      w.u32(2);
      writeClipboardCmdPaste(w, v, t);
      break;
    case "pasteData":
      w.u32(3);
      writeClipboardCmdPasteData(w, v, t);
      break;
    case "pasteText":
      w.u32(4);
      writeClipboardCmdPasteText(w, v, t);
      break;
    case "repaste":
      w.u32(5);
      writeClipboardCmdRepaste(w, v, t);
      break;
    case "pasteCells":
      w.u32(6);
      writeClipboardCmdPasteCells(w, v, t);
      break;
    case "pasteSpecialFormats":
      w.u32(7);
      break;
    case "pasteSpecial":
      w.u32(8);
      writeClipboardCmdPasteSpecial(w, v, t);
      break;
    case "pasteClipboardItem":
      w.u32(9);
      writeClipboardCmdPasteClipboardItem(w, v, t);
      break;
    case "pasteAllClipboardItems":
      w.u32(10);
      writeClipboardCmdPasteAllClipboardItems(w, v, t);
      break;
    case "removeClipboardItem":
      w.u32(11);
      writeClipboardCmdRemoveClipboardItem(w, v, t);
      break;
    case "clearClipboardItems":
      w.u32(12);
      break;
    case "setDocumentPath":
      w.u32(13);
      writeClipboardCmdSetDocumentPath(w, v, t);
      break;
    case "setPasteDefaults":
      w.u32(14);
      writeClipboardCmdSetPasteDefaults(w, v, t);
      break;
    case "setInlineTypes":
      w.u32(15);
      writeClipboardCmdSetInlineTypes(w, v, t);
      break;
    case "addLinkSource":
      w.u32(16);
      writeClipboardCmdAddLinkSource(w, v, t);
      break;
    case "pasteLinkWith":
      w.u32(17);
      writeClipboardCmdPasteLinkWith(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ClipboardCmd`);
  }
}
function readClipboardCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "copy" };
      break;
    case 1:
      out = { t: "cut" };
      break;
    case 2:
      out = Object.assign(readClipboardCmdPaste(r, t), { t: "paste" });
      break;
    case 3:
      out = Object.assign(readClipboardCmdPasteData(r, t), { t: "pasteData" });
      break;
    case 4:
      out = Object.assign(readClipboardCmdPasteText(r, t), { t: "pasteText" });
      break;
    case 5:
      out = Object.assign(readClipboardCmdRepaste(r, t), { t: "repaste" });
      break;
    case 6:
      out = Object.assign(readClipboardCmdPasteCells(r, t), { t: "pasteCells" });
      break;
    case 7:
      out = { t: "pasteSpecialFormats" };
      break;
    case 8:
      out = Object.assign(readClipboardCmdPasteSpecial(r, t), { t: "pasteSpecial" });
      break;
    case 9:
      out = Object.assign(readClipboardCmdPasteClipboardItem(r, t), { t: "pasteClipboardItem" });
      break;
    case 10:
      out = Object.assign(readClipboardCmdPasteAllClipboardItems(r, t), { t: "pasteAllClipboardItems" });
      break;
    case 11:
      out = Object.assign(readClipboardCmdRemoveClipboardItem(r, t), { t: "removeClipboardItem" });
      break;
    case 12:
      out = { t: "clearClipboardItems" };
      break;
    case 13:
      out = Object.assign(readClipboardCmdSetDocumentPath(r, t), { t: "setDocumentPath" });
      break;
    case 14:
      out = Object.assign(readClipboardCmdSetPasteDefaults(r, t), { t: "setPasteDefaults" });
      break;
    case 15:
      out = Object.assign(readClipboardCmdSetInlineTypes(r, t), { t: "setInlineTypes" });
      break;
    case 16:
      out = Object.assign(readClipboardCmdAddLinkSource(r, t), { t: "addLinkSource" });
      break;
    case 17:
      out = Object.assign(readClipboardCmdPasteLinkWith(r, t), { t: "pasteLinkWith" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ClipboardCmd`);
  }
  return out;
}
function writeFindCmdFindNext(w, v, t) {
  void t;
  writeFindQuery(w, v.query, t);
  writeDirection(w, v.direction, t);
}
function readFindCmdFindNext(r, t) {
  void t;
  const f_query = readFindQuery(r, t);
  const f_direction = readDirection(r, t);
  const o = { query: f_query, direction: f_direction };
  return o;
}
function writeFindCmdReplaceMatch(w, v, t) {
  void t;
  w.bitmap([v.replaceFormat !== void 0]);
  writeFindQuery(w, v.query, t);
  w.utf16(v.replacement);
  writeDirection(w, v.direction, t);
  if (v.replaceFormat !== void 0) {
    writeFindFormat(w, v.replaceFormat, t);
  }
}
function readFindCmdReplaceMatch(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_query = readFindQuery(r, t);
  const f_replacement = r.utf16();
  const f_direction = readDirection(r, t);
  let f_replace_format;
  if (bitAt(bm, 0)) f_replace_format = readFindFormat(r, t);
  const o = { query: f_query, replacement: f_replacement, direction: f_direction };
  if (f_replace_format !== void 0) o.replaceFormat = f_replace_format;
  return o;
}
function writeFindCmdReplaceAll(w, v, t) {
  void t;
  w.bitmap([v.replaceFormat !== void 0]);
  writeFindQuery(w, v.query, t);
  w.utf16(v.replacement);
  writeWithin(w, v.within, t);
  if (v.replaceFormat !== void 0) {
    writeFindFormat(w, v.replaceFormat, t);
  }
}
function readFindCmdReplaceAll(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_query = readFindQuery(r, t);
  const f_replacement = r.utf16();
  const f_within = readWithin(r, t);
  let f_replace_format;
  if (bitAt(bm, 0)) f_replace_format = readFindFormat(r, t);
  const o = { query: f_query, replacement: f_replacement, within: f_within };
  if (f_replace_format !== void 0) o.replaceFormat = f_replace_format;
  return o;
}
function writeFindCmdSelectAllMatches(w, v, t) {
  void t;
  writeFindQuery(w, v.query, t);
  writeWithin(w, v.within, t);
}
function readFindCmdSelectAllMatches(r, t) {
  void t;
  const f_query = readFindQuery(r, t);
  const f_within = readWithin(r, t);
  const o = { query: f_query, within: f_within };
  return o;
}
function writeFindCmdHighlightMatches(w, v, t) {
  void t;
  writeFindQuery(w, v.query, t);
  writeWithin(w, v.within, t);
}
function readFindCmdHighlightMatches(r, t) {
  void t;
  const f_query = readFindQuery(r, t);
  const f_within = readWithin(r, t);
  const o = { query: f_query, within: f_within };
  return o;
}
function writeFindCmdGoTo(w, v, t) {
  void t;
  writeGoToWhat(w, v.what, t);
  w.utf16(v.target);
}
function readFindCmdGoTo(r, t) {
  void t;
  const f_what = readGoToWhat(r, t);
  const f_target = r.utf16();
  const o = { what: f_what, target: f_target };
  return o;
}
function writeFindCmdGoToBookmark(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readFindCmdGoToBookmark(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeFindCmdGoToComment(w, v, t) {
  void t;
  w.f64(v.id);
}
function readFindCmdGoToComment(r, t) {
  void t;
  const f_id = r.f64();
  const o = { id: f_id };
  return o;
}
function writeFindCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "findNext":
      w.u32(0);
      writeFindCmdFindNext(w, v, t);
      break;
    case "replaceMatch":
      w.u32(1);
      writeFindCmdReplaceMatch(w, v, t);
      break;
    case "replaceAll":
      w.u32(2);
      writeFindCmdReplaceAll(w, v, t);
      break;
    case "selectAllMatches":
      w.u32(3);
      writeFindCmdSelectAllMatches(w, v, t);
      break;
    case "highlightMatches":
      w.u32(4);
      writeFindCmdHighlightMatches(w, v, t);
      break;
    case "goTo":
      w.u32(5);
      writeFindCmdGoTo(w, v, t);
      break;
    case "goToBookmark":
      w.u32(6);
      writeFindCmdGoToBookmark(w, v, t);
      break;
    case "goToComment":
      w.u32(7);
      writeFindCmdGoToComment(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of FindCmd`);
  }
}
function readFindCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readFindCmdFindNext(r, t), { t: "findNext" });
      break;
    case 1:
      out = Object.assign(readFindCmdReplaceMatch(r, t), { t: "replaceMatch" });
      break;
    case 2:
      out = Object.assign(readFindCmdReplaceAll(r, t), { t: "replaceAll" });
      break;
    case 3:
      out = Object.assign(readFindCmdSelectAllMatches(r, t), { t: "selectAllMatches" });
      break;
    case 4:
      out = Object.assign(readFindCmdHighlightMatches(r, t), { t: "highlightMatches" });
      break;
    case 5:
      out = Object.assign(readFindCmdGoTo(r, t), { t: "goTo" });
      break;
    case 6:
      out = Object.assign(readFindCmdGoToBookmark(r, t), { t: "goToBookmark" });
      break;
    case 7:
      out = Object.assign(readFindCmdGoToComment(r, t), { t: "goToComment" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of FindCmd`);
  }
  return out;
}
function writeNavigationCmdSetSelectionRanges(w, v, t) {
  void t;
  w.len(v.ranges.length);
  for (const e0 of v.ranges) {
    writeDocRange(w, e0, t);
  }
}
function readNavigationCmdSetSelectionRanges(r, t) {
  void t;
  const f_ranges = r.list(32, () => readDocRange(r, t));
  const o = { ranges: f_ranges };
  return o;
}
function writeNavigationCmdMoveHeading(w, v, t) {
  void t;
  w.i32(v.index);
  w.i32(v.before);
}
function readNavigationCmdMoveHeading(r, t) {
  void t;
  const f_index = r.i32();
  const f_before = r.i32();
  const o = { index: f_index, before: f_before };
  return o;
}
function writeNavigationCmdPromoteHeading(w, v, t) {
  void t;
  w.i32(v.index);
}
function readNavigationCmdPromoteHeading(r, t) {
  void t;
  const f_index = r.i32();
  const o = { index: f_index };
  return o;
}
function writeNavigationCmdDemoteHeading(w, v, t) {
  void t;
  w.i32(v.index);
}
function readNavigationCmdDemoteHeading(r, t) {
  void t;
  const f_index = r.i32();
  const o = { index: f_index };
  return o;
}
function writeNavigationCmdInsertHeading(w, v, t) {
  void t;
  w.i32(v.index);
  writeHeadingWhere(w, v.at, t);
}
function readNavigationCmdInsertHeading(r, t) {
  void t;
  const f_index = r.i32();
  const f_at = readHeadingWhere(r, t);
  const o = { index: f_index, at: f_at };
  return o;
}
function writeNavigationCmdDeleteHeading(w, v, t) {
  void t;
  w.i32(v.index);
}
function readNavigationCmdDeleteHeading(r, t) {
  void t;
  const f_index = r.i32();
  const o = { index: f_index };
  return o;
}
function writeNavigationCmdSelectHeading(w, v, t) {
  void t;
  w.i32(v.index);
}
function readNavigationCmdSelectHeading(r, t) {
  void t;
  const f_index = r.i32();
  const o = { index: f_index };
  return o;
}
function writeNavigationCmdGoToHeading(w, v, t) {
  void t;
  w.i32(v.index);
}
function readNavigationCmdGoToHeading(r, t) {
  void t;
  const f_index = r.i32();
  const o = { index: f_index };
  return o;
}
function writeNavigationCmdSearch(w, v, t) {
  void t;
  w.utf16(v.text);
  writeFindOptions(w, v.opts, t);
}
function readNavigationCmdSearch(r, t) {
  void t;
  const f_text = r.utf16();
  const f_opts = readFindOptions(r, t);
  const o = { text: f_text, opts: f_opts };
  return o;
}
function writeNavigationCmdGoToSearchResult(w, v, t) {
  void t;
  w.i32(v.index);
}
function readNavigationCmdGoToSearchResult(r, t) {
  void t;
  const f_index = r.i32();
  const o = { index: f_index };
  return o;
}
function writeNavigationCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "selectAll":
      w.u32(0);
      break;
    case "setSelectionRanges":
      w.u32(1);
      writeNavigationCmdSetSelectionRanges(w, v, t);
      break;
    case "moveHeading":
      w.u32(2);
      writeNavigationCmdMoveHeading(w, v, t);
      break;
    case "promoteHeading":
      w.u32(3);
      writeNavigationCmdPromoteHeading(w, v, t);
      break;
    case "demoteHeading":
      w.u32(4);
      writeNavigationCmdDemoteHeading(w, v, t);
      break;
    case "insertHeading":
      w.u32(5);
      writeNavigationCmdInsertHeading(w, v, t);
      break;
    case "deleteHeading":
      w.u32(6);
      writeNavigationCmdDeleteHeading(w, v, t);
      break;
    case "selectHeading":
      w.u32(7);
      writeNavigationCmdSelectHeading(w, v, t);
      break;
    case "goToHeading":
      w.u32(8);
      writeNavigationCmdGoToHeading(w, v, t);
      break;
    case "search":
      w.u32(9);
      writeNavigationCmdSearch(w, v, t);
      break;
    case "clearSearch":
      w.u32(10);
      break;
    case "goToSearchResult":
      w.u32(11);
      writeNavigationCmdGoToSearchResult(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NavigationCmd`);
  }
}
function readNavigationCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "selectAll" };
      break;
    case 1:
      out = Object.assign(readNavigationCmdSetSelectionRanges(r, t), { t: "setSelectionRanges" });
      break;
    case 2:
      out = Object.assign(readNavigationCmdMoveHeading(r, t), { t: "moveHeading" });
      break;
    case 3:
      out = Object.assign(readNavigationCmdPromoteHeading(r, t), { t: "promoteHeading" });
      break;
    case 4:
      out = Object.assign(readNavigationCmdDemoteHeading(r, t), { t: "demoteHeading" });
      break;
    case 5:
      out = Object.assign(readNavigationCmdInsertHeading(r, t), { t: "insertHeading" });
      break;
    case 6:
      out = Object.assign(readNavigationCmdDeleteHeading(r, t), { t: "deleteHeading" });
      break;
    case 7:
      out = Object.assign(readNavigationCmdSelectHeading(r, t), { t: "selectHeading" });
      break;
    case 8:
      out = Object.assign(readNavigationCmdGoToHeading(r, t), { t: "goToHeading" });
      break;
    case 9:
      out = Object.assign(readNavigationCmdSearch(r, t), { t: "search" });
      break;
    case 10:
      out = { t: "clearSearch" };
      break;
    case 11:
      out = Object.assign(readNavigationCmdGoToSearchResult(r, t), { t: "goToSearchResult" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NavigationCmd`);
  }
  return out;
}
function writeReferenceCmdInsertField(w, v, t) {
  void t;
  writeFieldKind(w, v.kind, t);
}
function readReferenceCmdInsertField(r, t) {
  void t;
  const f_kind = readFieldKind(r, t);
  const o = { kind: f_kind };
  return o;
}
function writeReferenceCmdInsertDateTime(w, v, t) {
  void t;
  w.bitmap([!!v.update, v.lang !== void 0]);
  w.utf16(v.pattern);
  if (v.lang !== void 0) {
    writeUiLang(w, v.lang, t);
  }
}
function readReferenceCmdInsertDateTime(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_pattern = r.utf16();
  const f_update = bitAt(bm, 0);
  let f_lang;
  if (bitAt(bm, 1)) f_lang = readUiLang(r, t);
  const o = { pattern: f_pattern, update: f_update };
  if (f_lang !== void 0) o.lang = f_lang;
  return o;
}
function writeReferenceCmdInsertDocumentInfo(w, v, t) {
  void t;
  writeDocInfoKind(w, v.kind, t);
  w.utf16(v.fileName);
}
function readReferenceCmdInsertDocumentInfo(r, t) {
  void t;
  const f_kind = readDocInfoKind(r, t);
  const f_file_name = r.utf16();
  const o = { kind: f_kind, fileName: f_file_name };
  return o;
}
function writeReferenceCmdInsertAlignmentTab(w, v, t) {
  void t;
  w.utf16(v.alignment);
  w.utf16(v.relativeTo);
  w.utf16(v.leader);
}
function readReferenceCmdInsertAlignmentTab(r, t) {
  void t;
  const f_alignment = r.utf16();
  const f_relative_to = r.utf16();
  const f_leader = r.utf16();
  const o = { alignment: f_alignment, relativeTo: f_relative_to, leader: f_leader };
  return o;
}
function writeReferenceCmdUpdateFields(w, v, t) {
  void t;
  writeFieldScopeSel(w, v.scope, t);
  writeTocMode(w, v.toc, t);
}
function readReferenceCmdUpdateFields(r, t) {
  void t;
  const f_scope = readFieldScopeSel(r, t);
  const f_toc = readTocMode(r, t);
  const o = { scope: f_scope, toc: f_toc };
  return o;
}
function writeReferenceCmdUpdateToc(w, v, t) {
  void t;
  writeTocMode(w, v.mode, t);
}
function readReferenceCmdUpdateToc(r, t) {
  void t;
  const f_mode = readTocMode(r, t);
  const o = { mode: f_mode };
  return o;
}
function writeReferenceCmdInsertTocTemplate(w, v, t) {
  void t;
  writeTocTemplateId(w, v.id, t);
}
function readReferenceCmdInsertTocTemplate(r, t) {
  void t;
  const f_id = readTocTemplateId(r, t);
  const o = { id: f_id };
  return o;
}
function writeReferenceCmdInsertTableOfContents(w, v, t) {
  void t;
  w.bitmap([v.replace !== void 0]);
  writeTableOfContentsOptions(w, v.opts, t);
  if (v.replace !== void 0) {
    w.bool(v.replace);
  }
}
function readReferenceCmdInsertTableOfContents(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_opts = readTableOfContentsOptions(r, t);
  let f_replace;
  if (bitAt(bm, 0)) f_replace = r.bool();
  const o = { opts: f_opts };
  if (f_replace !== void 0) o.replace = f_replace;
  return o;
}
function writeReferenceCmdSetTocLevel(w, v, t) {
  void t;
  w.f64(v.level);
}
function readReferenceCmdSetTocLevel(r, t) {
  void t;
  const f_level = r.f64();
  const o = { level: f_level };
  return o;
}
function writeReferenceCmdMarkTocEntry(w, v, t) {
  void t;
  w.bitmap([v.identifier !== void 0, v.level !== void 0]);
  w.utf16(v.text);
  if (v.identifier !== void 0) {
    w.utf16(v.identifier);
  }
  if (v.level !== void 0) {
    w.f64(v.level);
  }
}
function readReferenceCmdMarkTocEntry(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_text = r.utf16();
  let f_identifier;
  if (bitAt(bm, 0)) f_identifier = r.utf16();
  let f_level;
  if (bitAt(bm, 1)) f_level = r.f64();
  const o = { text: f_text };
  if (f_identifier !== void 0) o.identifier = f_identifier;
  if (f_level !== void 0) o.level = f_level;
  return o;
}
function writeReferenceCmdAddCaptionLabel(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readReferenceCmdAddCaptionLabel(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeReferenceCmdDeleteCaptionLabel(w, v, t) {
  void t;
  w.utf16(v.name);
}
function readReferenceCmdDeleteCaptionLabel(r, t) {
  void t;
  const f_name = r.utf16();
  const o = { name: f_name };
  return o;
}
function writeReferenceCmdSetCaptionNumbering(w, v, t) {
  void t;
  w.utf16(v.label);
  writeCaptionNumbering(w, v.numbering, t);
}
function readReferenceCmdSetCaptionNumbering(r, t) {
  void t;
  const f_label = r.utf16();
  const f_numbering = readCaptionNumbering(r, t);
  const o = { label: f_label, numbering: f_numbering };
  return o;
}
function writeTupUtf16CaptionPosition(w, v, t) {
  void t;
  w.utf16(v.f0);
  writeCaptionPosition(w, v.f1, t);
}
function readTupUtf16CaptionPosition(r, t) {
  void t;
  const f_f0 = r.utf16();
  const f_f1 = readCaptionPosition(r, t);
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeReferenceCmdSetAutoCaption(w, v, t) {
  void t;
  w.bitmap([v.auto !== void 0]);
  if (v.auto !== void 0) {
    writeTupUtf16CaptionPosition(w, v.auto, t);
  }
}
function readReferenceCmdSetAutoCaption(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_auto;
  if (bitAt(bm, 0)) f_auto = readTupUtf16CaptionPosition(r, t);
  const o = {};
  if (f_auto !== void 0) o.auto = f_auto;
  return o;
}
function writeReferenceCmdApplyManualHyphenation(w, v, t) {
  void t;
  w.f64(v.letters);
}
function readReferenceCmdApplyManualHyphenation(r, t) {
  void t;
  const f_letters = r.f64();
  const o = { letters: f_letters };
  return o;
}
function writeReferenceCmd(w, v, t) {
  void t;
  switch (v.t) {
    case "insertField":
      w.u32(0);
      writeReferenceCmdInsertField(w, v, t);
      break;
    case "insertDateTime":
      w.u32(1);
      writeReferenceCmdInsertDateTime(w, v, t);
      break;
    case "insertDocumentInfo":
      w.u32(2);
      writeReferenceCmdInsertDocumentInfo(w, v, t);
      break;
    case "insertAlignmentTab":
      w.u32(3);
      writeReferenceCmdInsertAlignmentTab(w, v, t);
      break;
    case "updateFields":
      w.u32(4);
      writeReferenceCmdUpdateFields(w, v, t);
      break;
    case "insertCrossReference":
      w.u32(5);
      writeCrossRefOptions(w, v, t);
      break;
    case "insertTableOfFigures":
      w.u32(6);
      writeTableOfFiguresOptions(w, v, t);
      break;
    case "updateTableOfFigures":
      w.u32(7);
      break;
    case "updateToc":
      w.u32(8);
      writeReferenceCmdUpdateToc(w, v, t);
      break;
    case "insertTocTemplate":
      w.u32(9);
      writeReferenceCmdInsertTocTemplate(w, v, t);
      break;
    case "insertTableOfContents":
      w.u32(10);
      writeReferenceCmdInsertTableOfContents(w, v, t);
      break;
    case "removeTableOfContents":
      w.u32(11);
      break;
    case "setTocLevel":
      w.u32(12);
      writeReferenceCmdSetTocLevel(w, v, t);
      break;
    case "markTocEntry":
      w.u32(13);
      writeReferenceCmdMarkTocEntry(w, v, t);
      break;
    case "setCaptionSettings":
      w.u32(14);
      writeCaptionSettings(w, v, t);
      break;
    case "addCaptionLabel":
      w.u32(15);
      writeReferenceCmdAddCaptionLabel(w, v, t);
      break;
    case "deleteCaptionLabel":
      w.u32(16);
      writeReferenceCmdDeleteCaptionLabel(w, v, t);
      break;
    case "setCaptionNumbering":
      w.u32(17);
      writeReferenceCmdSetCaptionNumbering(w, v, t);
      break;
    case "setAutoCaption":
      w.u32(18);
      writeReferenceCmdSetAutoCaption(w, v, t);
      break;
    case "insertCaption":
      w.u32(19);
      writeCaptionOptions(w, v, t);
      break;
    case "nextManualHyphenation":
      w.u32(20);
      break;
    case "applyManualHyphenation":
      w.u32(21);
      writeReferenceCmdApplyManualHyphenation(w, v, t);
      break;
    case "skipManualHyphenation":
      w.u32(22);
      break;
    case "endManualHyphenation":
      w.u32(23);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ReferenceCmd`);
  }
}
function readReferenceCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readReferenceCmdInsertField(r, t), { t: "insertField" });
      break;
    case 1:
      out = Object.assign(readReferenceCmdInsertDateTime(r, t), { t: "insertDateTime" });
      break;
    case 2:
      out = Object.assign(readReferenceCmdInsertDocumentInfo(r, t), { t: "insertDocumentInfo" });
      break;
    case 3:
      out = Object.assign(readReferenceCmdInsertAlignmentTab(r, t), { t: "insertAlignmentTab" });
      break;
    case 4:
      out = Object.assign(readReferenceCmdUpdateFields(r, t), { t: "updateFields" });
      break;
    case 5:
      out = Object.assign(readCrossRefOptions(r, t), { t: "insertCrossReference" });
      break;
    case 6:
      out = Object.assign(readTableOfFiguresOptions(r, t), { t: "insertTableOfFigures" });
      break;
    case 7:
      out = { t: "updateTableOfFigures" };
      break;
    case 8:
      out = Object.assign(readReferenceCmdUpdateToc(r, t), { t: "updateToc" });
      break;
    case 9:
      out = Object.assign(readReferenceCmdInsertTocTemplate(r, t), { t: "insertTocTemplate" });
      break;
    case 10:
      out = Object.assign(readReferenceCmdInsertTableOfContents(r, t), { t: "insertTableOfContents" });
      break;
    case 11:
      out = { t: "removeTableOfContents" };
      break;
    case 12:
      out = Object.assign(readReferenceCmdSetTocLevel(r, t), { t: "setTocLevel" });
      break;
    case 13:
      out = Object.assign(readReferenceCmdMarkTocEntry(r, t), { t: "markTocEntry" });
      break;
    case 14:
      out = Object.assign(readCaptionSettings(r, t), { t: "setCaptionSettings" });
      break;
    case 15:
      out = Object.assign(readReferenceCmdAddCaptionLabel(r, t), { t: "addCaptionLabel" });
      break;
    case 16:
      out = Object.assign(readReferenceCmdDeleteCaptionLabel(r, t), { t: "deleteCaptionLabel" });
      break;
    case 17:
      out = Object.assign(readReferenceCmdSetCaptionNumbering(r, t), { t: "setCaptionNumbering" });
      break;
    case 18:
      out = Object.assign(readReferenceCmdSetAutoCaption(r, t), { t: "setAutoCaption" });
      break;
    case 19:
      out = Object.assign(readCaptionOptions(r, t), { t: "insertCaption" });
      break;
    case 20:
      out = { t: "nextManualHyphenation" };
      break;
    case 21:
      out = Object.assign(readReferenceCmdApplyManualHyphenation(r, t), { t: "applyManualHyphenation" });
      break;
    case 22:
      out = { t: "skipManualHyphenation" };
      break;
    case 23:
      out = { t: "endManualHyphenation" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ReferenceCmd`);
  }
  return out;
}
function writeClipImage(w, v, t) {
  void t;
  w.utf16(v.ext);
  w.bytes(v.data);
}
function readClipImage(r, t) {
  void t;
  const f_ext = r.utf16();
  const f_data = r.bytes();
  const o = { ext: f_ext, data: f_data };
  return o;
}
function writeDateParts(w, v, t) {
  void t;
  w.i32(v.year);
  w.u32(v.month);
  w.u32(v.day);
  w.u32(v.hour);
  w.u32(v.minute);
}
function readDateParts(r, t) {
  void t;
  const f_year = r.i32();
  const f_month = r.u32();
  const f_day = r.u32();
  const f_hour = r.u32();
  const f_minute = r.u32();
  const o = { year: f_year, month: f_month, day: f_day, hour: f_hour, minute: f_minute };
  return o;
}
function writeDocPosition(w, v, t) {
  void t;
  w.u32(v.para);
  w.u32(v.offset);
}
function readDocPosition(r, t) {
  void t;
  const f_para = r.u32();
  const f_offset = r.u32();
  const o = { para: f_para, offset: f_offset };
  return o;
}
function writeCellHop(w, v, t) {
  void t;
  w.bitmap([v.block !== void 0]);
  w.u32(v.row);
  w.u32(v.col);
  if (v.block !== void 0) {
    w.u32(v.block);
  }
}
function readCellHop(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_row = r.u32();
  const f_col = r.u32();
  let f_block;
  if (bitAt(bm, 0)) f_block = r.u32();
  const o = { row: f_row, col: f_col };
  if (f_block !== void 0) o.block = f_block;
  return o;
}
var MARKUP_MODE_TAGS = ["all", "simple", "none", "original"];
var MARKUP_MODE_INDEX = new Map(MARKUP_MODE_TAGS.map((s, i) => [s, i]));
function writeMarkupMode(w, v, t) {
  void t;
  w.u32(tagIndex("MarkupMode", MARKUP_MODE_INDEX, v));
}
function readMarkupMode(r, t) {
  void t;
  return MARKUP_MODE_TAGS[r.tag("MarkupMode", MARKUP_MODE_TAGS.length)];
}
function writeTupListPolicyListKindOptF64(w, v, t) {
  void t;
  w.bitmap([v.f1 !== void 0]);
  w.len(v.f0.length);
  for (const e0 of v.f0) {
    writePolicyListKind(w, e0, t);
  }
  if (v.f1 !== void 0) {
    w.f64(v.f1);
  }
}
function readTupListPolicyListKindOptF64(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = r.list(8, () => readPolicyListKind(r, t));
  let f_f1;
  if (bitAt(bm, 0)) f_f1 = r.f64();
  const o = { f0: f_f0 };
  if (f_f1 !== void 0) o.f1 = f_f1;
  return o;
}
function writeFormattingPolicy(w, v, t) {
  void t;
  w.bitmap([v.paragraphStyles !== void 0, v.characterStyles !== void 0, v.lists !== void 0, v.character !== void 0, v.indentation !== void 0]);
  if (v.paragraphStyles !== void 0) {
    w.len(v.paragraphStyles.length);
    for (const e0 of v.paragraphStyles) {
      w.utf16(e0);
    }
  }
  if (v.characterStyles !== void 0) {
    w.len(v.characterStyles.length);
    for (const e0 of v.characterStyles) {
      w.utf16(e0);
    }
  }
  if (v.lists !== void 0) {
    writeTupListPolicyListKindOptF64(w, v.lists, t);
  }
  if (v.character !== void 0) {
    w.len(v.character.length);
    for (const e0 of v.character) {
      writeCharacterFormat(w, e0, t);
    }
  }
  if (v.indentation !== void 0) {
    writeIndentation(w, v.indentation, t);
  }
  w.len(v.denied.length);
  for (const e0 of v.denied) {
    writeFlag(w, e0, t);
  }
}
function readFormattingPolicy(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_paragraph_styles;
  if (bitAt(bm, 0)) f_paragraph_styles = r.list(8, () => r.utf16());
  let f_character_styles;
  if (bitAt(bm, 1)) f_character_styles = r.list(8, () => r.utf16());
  let f_lists;
  if (bitAt(bm, 2)) f_lists = readTupListPolicyListKindOptF64(r, t);
  let f_character;
  if (bitAt(bm, 3)) f_character = r.list(8, () => readCharacterFormat(r, t));
  let f_indentation;
  if (bitAt(bm, 4)) f_indentation = readIndentation(r, t);
  const f_denied = r.list(8, () => readFlag(r, t));
  const o = { denied: f_denied };
  if (f_paragraph_styles !== void 0) o.paragraphStyles = f_paragraph_styles;
  if (f_character_styles !== void 0) o.characterStyles = f_character_styles;
  if (f_lists !== void 0) o.lists = f_lists;
  if (f_character !== void 0) o.character = f_character;
  if (f_indentation !== void 0) o.indentation = f_indentation;
  return o;
}
var RUN_TOGGLE_TAGS = ["bold", "italic", "underline", "strike", "doubleStrike", "allCaps", "smallCaps", "hidden"];
var RUN_TOGGLE_INDEX = new Map(RUN_TOGGLE_TAGS.map((s, i) => [s, i]));
function writeRunToggle(w, v, t) {
  void t;
  w.u32(tagIndex("RunToggle", RUN_TOGGLE_INDEX, v));
}
function readRunToggle(r, t) {
  void t;
  return RUN_TOGGLE_TAGS[r.tag("RunToggle", RUN_TOGGLE_TAGS.length)];
}
function writeColorArg(w, v, t) {
  void t;
  switch (v.t) {
    case "hex":
      w.u32(0);
      w.utf16(v.v);
      break;
    case "theme":
      w.u32(1);
      writeThemeColorRef(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ColorArg`);
  }
}
function readColorArg(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "hex", v: r.utf16() };
      break;
    case 1:
      out = Object.assign(readThemeColorRef(r, t), { t: "theme" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ColorArg`);
  }
  return out;
}
function writeOptFxFill(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeFxFill(w, v.value, t);
  }
}
function readOptFxFill(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readFxFill(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptFxOutline(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeFxOutline(w, v.value, t);
  }
}
function readOptFxOutline(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readFxOutline(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptFxShadow(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeFxShadow(w, v.value, t);
  }
}
function readOptFxShadow(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readFxShadow(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptFxReflection(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeFxReflection(w, v.value, t);
  }
}
function readOptFxReflection(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readFxReflection(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptFxGlow(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeFxGlow(w, v.value, t);
  }
}
function readOptFxGlow(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readFxGlow(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptUtf16(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.utf16(v.value);
  }
}
function readOptUtf16(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.utf16();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeFxPart(w, v, t) {
  void t;
  switch (v.t) {
    case "fill":
      w.u32(0);
      writeOptFxFill(w, v, t);
      break;
    case "outline":
      w.u32(1);
      writeOptFxOutline(w, v, t);
      break;
    case "shadow":
      w.u32(2);
      writeOptFxShadow(w, v, t);
      break;
    case "reflection":
      w.u32(3);
      writeOptFxReflection(w, v, t);
      break;
    case "glow":
      w.u32(4);
      writeOptFxGlow(w, v, t);
      break;
    case "scene3d":
      w.u32(5);
      writeOptUtf16(w, v, t);
      break;
    case "props3d":
      w.u32(6);
      writeOptUtf16(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of FxPart`);
  }
}
function readFxPart(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readOptFxFill(r, t), { t: "fill" });
      break;
    case 1:
      out = Object.assign(readOptFxOutline(r, t), { t: "outline" });
      break;
    case 2:
      out = Object.assign(readOptFxShadow(r, t), { t: "shadow" });
      break;
    case 3:
      out = Object.assign(readOptFxReflection(r, t), { t: "reflection" });
      break;
    case 4:
      out = Object.assign(readOptFxGlow(r, t), { t: "glow" });
      break;
    case 5:
      out = Object.assign(readOptUtf16(r, t), { t: "scene3d" });
      break;
    case 6:
      out = Object.assign(readOptUtf16(r, t), { t: "props3d" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of FxPart`);
  }
  return out;
}
function writeOptListf64(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.len(v.value.length);
    for (const e0 of v.value) {
      w.f64(e0);
    }
  }
}
function readOptListf64(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.list(64, () => r.f64());
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptBool(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.bool(v.value);
  }
}
function readOptBool(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.bool();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOtPart(w, v, t) {
  void t;
  switch (v.t) {
    case "ligatures":
      w.u32(0);
      writeOptUtf16(w, v, t);
      break;
    case "numForm":
      w.u32(1);
      writeOptUtf16(w, v, t);
      break;
    case "numSpacing":
      w.u32(2);
      writeOptUtf16(w, v, t);
      break;
    case "stylisticSets":
      w.u32(3);
      writeOptListf64(w, v, t);
      break;
    case "cntxtAlts":
      w.u32(4);
      writeOptBool(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of OtPart`);
  }
}
function readOtPart(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readOptUtf16(r, t), { t: "ligatures" });
      break;
    case 1:
      out = Object.assign(readOptUtf16(r, t), { t: "numForm" });
      break;
    case 2:
      out = Object.assign(readOptUtf16(r, t), { t: "numSpacing" });
      break;
    case 3:
      out = Object.assign(readOptListf64(r, t), { t: "stylisticSets" });
      break;
    case 4:
      out = Object.assign(readOptBool(r, t), { t: "cntxtAlts" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of OtPart`);
  }
  return out;
}
function writeGradientArg(w, v, t) {
  void t;
  w.bitmap([!!v.light]);
  w.f64(v.angleDeg);
}
function readGradientArg(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_angle_deg = r.f64();
  const f_light = bitAt(bm, 0);
  const o = { angleDeg: f_angle_deg, light: f_light };
  return o;
}
function writeOptColorArg(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeColorArg(w, v.value, t);
  }
}
function readOptColorArg(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readColorArg(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeFontFormat(w, v, t) {
  void t;
  w.bitmap([v.fontFamily !== void 0, v.sizePt !== void 0, v.bold !== void 0, v.italic !== void 0, v.underline !== void 0, v.underlineColor !== void 0, v.color !== void 0, v.strike !== void 0, v.doubleStrike !== void 0, v.superscript !== void 0, v.subscript !== void 0, v.smallCaps !== void 0, v.allCaps !== void 0, v.hidden !== void 0, v.scalePct !== void 0, v.spacingTwips !== void 0, v.positionHalfPt !== void 0, v.kernMinHalfPt !== void 0]);
  if (v.fontFamily !== void 0) {
    w.utf16(v.fontFamily);
  }
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  if (v.bold !== void 0) {
    w.bool(v.bold);
  }
  if (v.italic !== void 0) {
    w.bool(v.italic);
  }
  if (v.underline !== void 0) {
    w.utf16(v.underline);
  }
  if (v.underlineColor !== void 0) {
    writeOptColorArg(w, v.underlineColor, t);
  }
  if (v.color !== void 0) {
    writeOptColorArg(w, v.color, t);
  }
  if (v.strike !== void 0) {
    w.bool(v.strike);
  }
  if (v.doubleStrike !== void 0) {
    w.bool(v.doubleStrike);
  }
  if (v.superscript !== void 0) {
    w.bool(v.superscript);
  }
  if (v.subscript !== void 0) {
    w.bool(v.subscript);
  }
  if (v.smallCaps !== void 0) {
    w.bool(v.smallCaps);
  }
  if (v.allCaps !== void 0) {
    w.bool(v.allCaps);
  }
  if (v.hidden !== void 0) {
    w.bool(v.hidden);
  }
  if (v.scalePct !== void 0) {
    w.f64(v.scalePct);
  }
  if (v.spacingTwips !== void 0) {
    w.f64(v.spacingTwips);
  }
  if (v.positionHalfPt !== void 0) {
    w.f64(v.positionHalfPt);
  }
  if (v.kernMinHalfPt !== void 0) {
    w.f64(v.kernMinHalfPt);
  }
}
function readFontFormat(r, t) {
  void t;
  const bm = r.bitmap(18);
  let f_font_family;
  if (bitAt(bm, 0)) f_font_family = r.utf16();
  let f_size_pt;
  if (bitAt(bm, 1)) f_size_pt = r.f64();
  let f_bold;
  if (bitAt(bm, 2)) f_bold = r.bool();
  let f_italic;
  if (bitAt(bm, 3)) f_italic = r.bool();
  let f_underline;
  if (bitAt(bm, 4)) f_underline = r.utf16();
  let f_underline_color;
  if (bitAt(bm, 5)) f_underline_color = readOptColorArg(r, t);
  let f_color;
  if (bitAt(bm, 6)) f_color = readOptColorArg(r, t);
  let f_strike;
  if (bitAt(bm, 7)) f_strike = r.bool();
  let f_double_strike;
  if (bitAt(bm, 8)) f_double_strike = r.bool();
  let f_superscript;
  if (bitAt(bm, 9)) f_superscript = r.bool();
  let f_subscript;
  if (bitAt(bm, 10)) f_subscript = r.bool();
  let f_small_caps;
  if (bitAt(bm, 11)) f_small_caps = r.bool();
  let f_all_caps;
  if (bitAt(bm, 12)) f_all_caps = r.bool();
  let f_hidden;
  if (bitAt(bm, 13)) f_hidden = r.bool();
  let f_scale_pct;
  if (bitAt(bm, 14)) f_scale_pct = r.f64();
  let f_spacing_twips;
  if (bitAt(bm, 15)) f_spacing_twips = r.f64();
  let f_position_half_pt;
  if (bitAt(bm, 16)) f_position_half_pt = r.f64();
  let f_kern_min_half_pt;
  if (bitAt(bm, 17)) f_kern_min_half_pt = r.f64();
  const o = {};
  if (f_font_family !== void 0) o.fontFamily = f_font_family;
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  if (f_bold !== void 0) o.bold = f_bold;
  if (f_italic !== void 0) o.italic = f_italic;
  if (f_underline !== void 0) o.underline = f_underline;
  if (f_underline_color !== void 0) o.underlineColor = f_underline_color;
  if (f_color !== void 0) o.color = f_color;
  if (f_strike !== void 0) o.strike = f_strike;
  if (f_double_strike !== void 0) o.doubleStrike = f_double_strike;
  if (f_superscript !== void 0) o.superscript = f_superscript;
  if (f_subscript !== void 0) o.subscript = f_subscript;
  if (f_small_caps !== void 0) o.smallCaps = f_small_caps;
  if (f_all_caps !== void 0) o.allCaps = f_all_caps;
  if (f_hidden !== void 0) o.hidden = f_hidden;
  if (f_scale_pct !== void 0) o.scalePct = f_scale_pct;
  if (f_spacing_twips !== void 0) o.spacingTwips = f_spacing_twips;
  if (f_position_half_pt !== void 0) o.positionHalfPt = f_position_half_pt;
  if (f_kern_min_half_pt !== void 0) o.kernMinHalfPt = f_kern_min_half_pt;
  return o;
}
var VERT_KIND_TAGS = ["superscript", "subscript"];
var VERT_KIND_INDEX = new Map(VERT_KIND_TAGS.map((s, i) => [s, i]));
function writeVertKind(w, v, t) {
  void t;
  w.u32(tagIndex("VertKind", VERT_KIND_INDEX, v));
}
function readVertKind(r, t) {
  void t;
  return VERT_KIND_TAGS[r.tag("VertKind", VERT_KIND_TAGS.length)];
}
var CASE_MODE_TAGS = ["upper", "lower", "sentence", "title", "toggle", "next"];
var CASE_MODE_INDEX = new Map(CASE_MODE_TAGS.map((s, i) => [s, i]));
function writeCaseMode(w, v, t) {
  void t;
  w.u32(tagIndex("CaseMode", CASE_MODE_INDEX, v));
}
function readCaseMode(r, t) {
  void t;
  return CASE_MODE_TAGS[r.tag("CaseMode", CASE_MODE_TAGS.length)];
}
var SPECIAL_INDENT_TAGS = ["none", "firstLine", "hanging"];
var SPECIAL_INDENT_INDEX = new Map(SPECIAL_INDENT_TAGS.map((s, i) => [s, i]));
function writeSpecialIndent(w, v, t) {
  void t;
  w.u32(tagIndex("SpecialIndent", SPECIAL_INDENT_INDEX, v));
}
function readSpecialIndent(r, t) {
  void t;
  return SPECIAL_INDENT_TAGS[r.tag("SpecialIndent", SPECIAL_INDENT_TAGS.length)];
}
function writeIndentPatch(w, v, t) {
  void t;
  w.bitmap([v.left !== void 0, v.right !== void 0, v.firstLine !== void 0]);
  if (v.left !== void 0) {
    w.f64(v.left);
  }
  if (v.right !== void 0) {
    w.f64(v.right);
  }
  if (v.firstLine !== void 0) {
    w.f64(v.firstLine);
  }
}
function readIndentPatch(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_left;
  if (bitAt(bm, 0)) f_left = r.f64();
  let f_right;
  if (bitAt(bm, 1)) f_right = r.f64();
  let f_first_line;
  if (bitAt(bm, 2)) f_first_line = r.f64();
  const o = {};
  if (f_left !== void 0) o.left = f_left;
  if (f_right !== void 0) o.right = f_right;
  if (f_first_line !== void 0) o.firstLine = f_first_line;
  return o;
}
function writeTabStopInfo(w, v, t) {
  void t;
  w.bitmap([v.leader !== void 0]);
  w.f64(v.pos);
  w.utf16(v.align);
  if (v.leader !== void 0) {
    w.utf16(v.leader);
  }
}
function readTabStopInfo(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_pos = r.f64();
  const f_align = r.utf16();
  let f_leader;
  if (bitAt(bm, 0)) f_leader = r.utf16();
  const o = { pos: f_pos, align: f_align };
  if (f_leader !== void 0) o.leader = f_leader;
  return o;
}
function writeTabOnly(w, v, t) {
  void t;
  w.bitmap([v.add !== void 0, v.remove !== void 0]);
  if (v.add !== void 0) {
    w.len(v.add.length);
    for (const e0 of v.add) {
      writeTabStopInfo(w, e0, t);
    }
  }
  if (v.remove !== void 0) {
    w.len(v.remove.length);
    for (const e0 of v.remove) {
      w.f64(e0);
    }
  }
}
function readTabOnly(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_add;
  if (bitAt(bm, 0)) f_add = r.list(80, () => readTabStopInfo(r, t));
  let f_remove;
  if (bitAt(bm, 1)) f_remove = r.list(64, () => r.f64());
  const o = {};
  if (f_add !== void 0) o.add = f_add;
  if (f_remove !== void 0) o.remove = f_remove;
  return o;
}
function writeFlowArgs(w, v, t) {
  void t;
  w.bitmap([v.widowControl !== void 0, v.keepNext !== void 0, v.keepLines !== void 0, v.pageBreakBefore !== void 0, v.suppressLineNumbers !== void 0, v.suppressAutoHyphens !== void 0, v.textboxTightWrap !== void 0]);
  if (v.widowControl !== void 0) {
    w.bool(v.widowControl);
  }
  if (v.keepNext !== void 0) {
    w.bool(v.keepNext);
  }
  if (v.keepLines !== void 0) {
    w.bool(v.keepLines);
  }
  if (v.pageBreakBefore !== void 0) {
    w.bool(v.pageBreakBefore);
  }
  if (v.suppressLineNumbers !== void 0) {
    w.bool(v.suppressLineNumbers);
  }
  if (v.suppressAutoHyphens !== void 0) {
    w.bool(v.suppressAutoHyphens);
  }
  if (v.textboxTightWrap !== void 0) {
    w.utf16(v.textboxTightWrap);
  }
}
function readFlowArgs(r, t) {
  void t;
  const bm = r.bitmap(7);
  let f_widow_control;
  if (bitAt(bm, 0)) f_widow_control = r.bool();
  let f_keep_next;
  if (bitAt(bm, 1)) f_keep_next = r.bool();
  let f_keep_lines;
  if (bitAt(bm, 2)) f_keep_lines = r.bool();
  let f_page_break_before;
  if (bitAt(bm, 3)) f_page_break_before = r.bool();
  let f_suppress_line_numbers;
  if (bitAt(bm, 4)) f_suppress_line_numbers = r.bool();
  let f_suppress_auto_hyphens;
  if (bitAt(bm, 5)) f_suppress_auto_hyphens = r.bool();
  let f_textbox_tight_wrap;
  if (bitAt(bm, 6)) f_textbox_tight_wrap = r.utf16();
  const o = {};
  if (f_widow_control !== void 0) o.widowControl = f_widow_control;
  if (f_keep_next !== void 0) o.keepNext = f_keep_next;
  if (f_keep_lines !== void 0) o.keepLines = f_keep_lines;
  if (f_page_break_before !== void 0) o.pageBreakBefore = f_page_break_before;
  if (f_suppress_line_numbers !== void 0) o.suppressLineNumbers = f_suppress_line_numbers;
  if (f_suppress_auto_hyphens !== void 0) o.suppressAutoHyphens = f_suppress_auto_hyphens;
  if (f_textbox_tight_wrap !== void 0) o.textboxTightWrap = f_textbox_tight_wrap;
  return o;
}
function writeLayoutArgs(w, v, t) {
  void t;
  w.bitmap([v.left !== void 0, v.right !== void 0, v.before !== void 0, v.after !== void 0]);
  if (v.left !== void 0) {
    w.f64(v.left);
  }
  if (v.right !== void 0) {
    w.f64(v.right);
  }
  if (v.before !== void 0) {
    writeSpacingArg(w, v.before, t);
  }
  if (v.after !== void 0) {
    writeSpacingArg(w, v.after, t);
  }
}
function readLayoutArgs(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_left;
  if (bitAt(bm, 0)) f_left = r.f64();
  let f_right;
  if (bitAt(bm, 1)) f_right = r.f64();
  let f_before;
  if (bitAt(bm, 2)) f_before = readSpacingArg(r, t);
  let f_after;
  if (bitAt(bm, 3)) f_after = readSpacingArg(r, t);
  const o = {};
  if (f_left !== void 0) o.left = f_left;
  if (f_right !== void 0) o.right = f_right;
  if (f_before !== void 0) o.before = f_before;
  if (f_after !== void 0) o.after = f_after;
  return o;
}
var PARA_BORDER_SIDE_TAGS = ["top", "left", "bottom", "right", "between", "bar"];
var PARA_BORDER_SIDE_INDEX = new Map(PARA_BORDER_SIDE_TAGS.map((s, i) => [s, i]));
function writeParaBorderSide(w, v, t) {
  void t;
  w.u32(tagIndex("ParaBorderSide", PARA_BORDER_SIDE_INDEX, v));
}
function readParaBorderSide(r, t) {
  void t;
  return PARA_BORDER_SIDE_TAGS[r.tag("ParaBorderSide", PARA_BORDER_SIDE_TAGS.length)];
}
function writeBorderSpec(w, v, t) {
  void t;
  w.bitmap([v.sz !== void 0, v.space !== void 0, v.color !== void 0, v.themeColor !== void 0, v.themeTint !== void 0, v.themeShade !== void 0, v.shadow !== void 0, v.frame !== void 0]);
  w.utf16(v.val);
  if (v.sz !== void 0) {
    w.f64(v.sz);
  }
  if (v.space !== void 0) {
    w.f64(v.space);
  }
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
  if (v.themeColor !== void 0) {
    w.utf16(v.themeColor);
  }
  if (v.themeTint !== void 0) {
    w.utf16(v.themeTint);
  }
  if (v.themeShade !== void 0) {
    w.utf16(v.themeShade);
  }
  if (v.shadow !== void 0) {
    w.bool(v.shadow);
  }
  if (v.frame !== void 0) {
    w.bool(v.frame);
  }
}
function readBorderSpec(r, t) {
  void t;
  const bm = r.bitmap(8);
  const f_val = r.utf16();
  let f_sz;
  if (bitAt(bm, 0)) f_sz = r.f64();
  let f_space;
  if (bitAt(bm, 1)) f_space = r.f64();
  let f_color;
  if (bitAt(bm, 2)) f_color = r.utf16();
  let f_theme_color;
  if (bitAt(bm, 3)) f_theme_color = r.utf16();
  let f_theme_tint;
  if (bitAt(bm, 4)) f_theme_tint = r.utf16();
  let f_theme_shade;
  if (bitAt(bm, 5)) f_theme_shade = r.utf16();
  let f_shadow;
  if (bitAt(bm, 6)) f_shadow = r.bool();
  let f_frame;
  if (bitAt(bm, 7)) f_frame = r.bool();
  const o = { val: f_val };
  if (f_sz !== void 0) o.sz = f_sz;
  if (f_space !== void 0) o.space = f_space;
  if (f_color !== void 0) o.color = f_color;
  if (f_theme_color !== void 0) o.themeColor = f_theme_color;
  if (f_theme_tint !== void 0) o.themeTint = f_theme_tint;
  if (f_theme_shade !== void 0) o.themeShade = f_theme_shade;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_frame !== void 0) o.frame = f_frame;
  return o;
}
var BORDER_PRESET_TAGS = ["bottom", "top", "left", "right", "none", "all", "outside", "inside", "insideH", "insideV"];
var BORDER_PRESET_INDEX = new Map(BORDER_PRESET_TAGS.map((s, i) => [s, i]));
function writeBorderPreset(w, v, t) {
  void t;
  w.u32(tagIndex("BorderPreset", BORDER_PRESET_INDEX, v));
}
function readBorderPreset(r, t) {
  void t;
  return BORDER_PRESET_TAGS[r.tag("BorderPreset", BORDER_PRESET_TAGS.length)];
}
function writeListLevelSpec(w, v, t) {
  void t;
  w.bitmap([v.font !== void 0, !!v.bold, !!v.italic, v.sizePt !== void 0, v.color !== void 0, v.start !== void 0, v.pStyle !== void 0, v.jc !== void 0, v.suff !== void 0, v.tabPos !== void 0, !!v.isLgl, v.lvlRestart !== void 0]);
  w.f64(v.ilvl);
  w.utf16(v.numFmt);
  w.utf16(v.lvlText);
  if (v.font !== void 0) {
    w.utf16(v.font);
  }
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
  if (v.start !== void 0) {
    w.f64(v.start);
  }
  if (v.pStyle !== void 0) {
    w.utf16(v.pStyle);
  }
  w.f64(v.indLeft);
  w.f64(v.hanging);
  if (v.jc !== void 0) {
    w.utf16(v.jc);
  }
  if (v.suff !== void 0) {
    w.utf16(v.suff);
  }
  if (v.tabPos !== void 0) {
    w.f64(v.tabPos);
  }
  if (v.lvlRestart !== void 0) {
    w.f64(v.lvlRestart);
  }
}
function readListLevelSpec(r, t) {
  void t;
  const bm = r.bitmap(12);
  const f_ilvl = r.f64();
  const f_num_fmt = r.utf16();
  const f_lvl_text = r.utf16();
  let f_font;
  if (bitAt(bm, 0)) f_font = r.utf16();
  const f_bold = bitAt(bm, 1);
  const f_italic = bitAt(bm, 2);
  let f_size_pt;
  if (bitAt(bm, 3)) f_size_pt = r.f64();
  let f_color;
  if (bitAt(bm, 4)) f_color = r.utf16();
  let f_start;
  if (bitAt(bm, 5)) f_start = r.f64();
  let f_p_style;
  if (bitAt(bm, 6)) f_p_style = r.utf16();
  const f_ind_left = r.f64();
  const f_hanging = r.f64();
  let f_jc;
  if (bitAt(bm, 7)) f_jc = r.utf16();
  let f_suff;
  if (bitAt(bm, 8)) f_suff = r.utf16();
  let f_tab_pos;
  if (bitAt(bm, 9)) f_tab_pos = r.f64();
  const f_is_lgl = bitAt(bm, 10);
  let f_lvl_restart;
  if (bitAt(bm, 11)) f_lvl_restart = r.f64();
  const o = { ilvl: f_ilvl, numFmt: f_num_fmt, lvlText: f_lvl_text, bold: f_bold, italic: f_italic, indLeft: f_ind_left, hanging: f_hanging, isLgl: f_is_lgl };
  if (f_font !== void 0) o.font = f_font;
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  if (f_color !== void 0) o.color = f_color;
  if (f_start !== void 0) o.start = f_start;
  if (f_p_style !== void 0) o.pStyle = f_p_style;
  if (f_jc !== void 0) o.jc = f_jc;
  if (f_suff !== void 0) o.suff = f_suff;
  if (f_tab_pos !== void 0) o.tabPos = f_tab_pos;
  if (f_lvl_restart !== void 0) o.lvlRestart = f_lvl_restart;
  return o;
}
function writeListLevelFormat(w, v, t) {
  void t;
  w.bitmap([v.bullet !== void 0, v.numFmt !== void 0, v.lvlText !== void 0, v.start !== void 0, v.align !== void 0, v.font !== void 0, !!v.bold, !!v.italic, v.sizePt !== void 0, v.color !== void 0]);
  if (v.bullet !== void 0) {
    w.utf16(v.bullet);
  }
  if (v.numFmt !== void 0) {
    w.utf16(v.numFmt);
  }
  if (v.lvlText !== void 0) {
    w.utf16(v.lvlText);
  }
  if (v.start !== void 0) {
    w.f64(v.start);
  }
  if (v.align !== void 0) {
    w.utf16(v.align);
  }
  if (v.font !== void 0) {
    w.utf16(v.font);
  }
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
}
function readListLevelFormat(r, t) {
  void t;
  const bm = r.bitmap(10);
  let f_bullet;
  if (bitAt(bm, 0)) f_bullet = r.utf16();
  let f_num_fmt;
  if (bitAt(bm, 1)) f_num_fmt = r.utf16();
  let f_lvl_text;
  if (bitAt(bm, 2)) f_lvl_text = r.utf16();
  let f_start;
  if (bitAt(bm, 3)) f_start = r.f64();
  let f_align;
  if (bitAt(bm, 4)) f_align = r.utf16();
  let f_font;
  if (bitAt(bm, 5)) f_font = r.utf16();
  const f_bold = bitAt(bm, 6);
  const f_italic = bitAt(bm, 7);
  let f_size_pt;
  if (bitAt(bm, 8)) f_size_pt = r.f64();
  let f_color;
  if (bitAt(bm, 9)) f_color = r.utf16();
  const o = { bold: f_bold, italic: f_italic };
  if (f_bullet !== void 0) o.bullet = f_bullet;
  if (f_num_fmt !== void 0) o.numFmt = f_num_fmt;
  if (f_lvl_text !== void 0) o.lvlText = f_lvl_text;
  if (f_start !== void 0) o.start = f_start;
  if (f_align !== void 0) o.align = f_align;
  if (f_font !== void 0) o.font = f_font;
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  if (f_color !== void 0) o.color = f_color;
  return o;
}
function writeCreateStyleSpec(w, v, t) {
  void t;
  w.bitmap([v.kind !== void 0, v.basedOn !== void 0, v.next !== void 0, v.quick !== void 0, !!v.autoUpdate, v.format !== void 0, v.fromSelection !== void 0, v.apply !== void 0]);
  w.utf16(v.name);
  if (v.kind !== void 0) {
    w.utf16(v.kind);
  }
  if (v.basedOn !== void 0) {
    w.utf16(v.basedOn);
  }
  if (v.next !== void 0) {
    w.utf16(v.next);
  }
  if (v.quick !== void 0) {
    w.bool(v.quick);
  }
  if (v.format !== void 0) {
    writeStyleFormat(w, v.format, t);
  }
  if (v.fromSelection !== void 0) {
    w.bool(v.fromSelection);
  }
  if (v.apply !== void 0) {
    w.bool(v.apply);
  }
}
function readCreateStyleSpec(r, t) {
  void t;
  const bm = r.bitmap(8);
  const f_name = r.utf16();
  let f_kind;
  if (bitAt(bm, 0)) f_kind = r.utf16();
  let f_based_on;
  if (bitAt(bm, 1)) f_based_on = r.utf16();
  let f_next;
  if (bitAt(bm, 2)) f_next = r.utf16();
  let f_quick;
  if (bitAt(bm, 3)) f_quick = r.bool();
  const f_auto_update = bitAt(bm, 4);
  let f_format;
  if (bitAt(bm, 5)) f_format = readStyleFormat(r, t);
  let f_from_selection;
  if (bitAt(bm, 6)) f_from_selection = r.bool();
  let f_apply;
  if (bitAt(bm, 7)) f_apply = r.bool();
  const o = { name: f_name, autoUpdate: f_auto_update };
  if (f_kind !== void 0) o.kind = f_kind;
  if (f_based_on !== void 0) o.basedOn = f_based_on;
  if (f_next !== void 0) o.next = f_next;
  if (f_quick !== void 0) o.quick = f_quick;
  if (f_format !== void 0) o.format = f_format;
  if (f_from_selection !== void 0) o.fromSelection = f_from_selection;
  if (f_apply !== void 0) o.apply = f_apply;
  return o;
}
function writeModifyStyleSpec(w, v, t) {
  void t;
  w.bitmap([v.name !== void 0, v.basedOn !== void 0, v.quick !== void 0, v.autoUpdate !== void 0]);
  if (v.name !== void 0) {
    w.utf16(v.name);
  }
  if (v.basedOn !== void 0) {
    w.utf16(v.basedOn);
  }
  writeChUtf16(w, v.next, t);
  if (v.quick !== void 0) {
    w.bool(v.quick);
  }
  if (v.autoUpdate !== void 0) {
    w.bool(v.autoUpdate);
  }
  writeStyleFormat(w, v.format, t);
}
function readModifyStyleSpec(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_name;
  if (bitAt(bm, 0)) f_name = r.utf16();
  let f_based_on;
  if (bitAt(bm, 1)) f_based_on = r.utf16();
  const f_next = readChUtf16(r, t);
  let f_quick;
  if (bitAt(bm, 2)) f_quick = r.bool();
  let f_auto_update;
  if (bitAt(bm, 3)) f_auto_update = r.bool();
  const f_format = readStyleFormat(r, t);
  const o = { next: f_next, format: f_format };
  if (f_name !== void 0) o.name = f_name;
  if (f_based_on !== void 0) o.basedOn = f_based_on;
  if (f_quick !== void 0) o.quick = f_quick;
  if (f_auto_update !== void 0) o.autoUpdate = f_auto_update;
  return o;
}
function writeDefaultFont(w, v, t) {
  void t;
  w.bitmap([v.fontFamily !== void 0, v.sizePt !== void 0, v.bold !== void 0, v.italic !== void 0, v.underline !== void 0, v.strike !== void 0, v.allCaps !== void 0, v.smallCaps !== void 0, v.spacingTwips !== void 0]);
  if (v.fontFamily !== void 0) {
    w.utf16(v.fontFamily);
  }
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  if (v.bold !== void 0) {
    w.bool(v.bold);
  }
  if (v.italic !== void 0) {
    w.bool(v.italic);
  }
  if (v.underline !== void 0) {
    w.bool(v.underline);
  }
  if (v.strike !== void 0) {
    w.bool(v.strike);
  }
  if (v.allCaps !== void 0) {
    w.bool(v.allCaps);
  }
  if (v.smallCaps !== void 0) {
    w.bool(v.smallCaps);
  }
  writeChUtf16(w, v.color, t);
  if (v.spacingTwips !== void 0) {
    w.f64(v.spacingTwips);
  }
}
function readDefaultFont(r, t) {
  void t;
  const bm = r.bitmap(9);
  let f_font_family;
  if (bitAt(bm, 0)) f_font_family = r.utf16();
  let f_size_pt;
  if (bitAt(bm, 1)) f_size_pt = r.f64();
  let f_bold;
  if (bitAt(bm, 2)) f_bold = r.bool();
  let f_italic;
  if (bitAt(bm, 3)) f_italic = r.bool();
  let f_underline;
  if (bitAt(bm, 4)) f_underline = r.bool();
  let f_strike;
  if (bitAt(bm, 5)) f_strike = r.bool();
  let f_all_caps;
  if (bitAt(bm, 6)) f_all_caps = r.bool();
  let f_small_caps;
  if (bitAt(bm, 7)) f_small_caps = r.bool();
  const f_color = readChUtf16(r, t);
  let f_spacing_twips;
  if (bitAt(bm, 8)) f_spacing_twips = r.f64();
  const o = { color: f_color };
  if (f_font_family !== void 0) o.fontFamily = f_font_family;
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  if (f_bold !== void 0) o.bold = f_bold;
  if (f_italic !== void 0) o.italic = f_italic;
  if (f_underline !== void 0) o.underline = f_underline;
  if (f_strike !== void 0) o.strike = f_strike;
  if (f_all_caps !== void 0) o.allCaps = f_all_caps;
  if (f_small_caps !== void 0) o.smallCaps = f_small_caps;
  if (f_spacing_twips !== void 0) o.spacingTwips = f_spacing_twips;
  return o;
}
var AUTO_FIT_TAGS = ["fixed", "content", "window"];
var AUTO_FIT_INDEX = new Map(AUTO_FIT_TAGS.map((s, i) => [s, i]));
function writeAutoFit(w, v, t) {
  void t;
  w.u32(tagIndex("AutoFit", AUTO_FIT_INDEX, v));
}
function readAutoFit(r, t) {
  void t;
  return AUTO_FIT_TAGS[r.tag("AutoFit", AUTO_FIT_TAGS.length)];
}
function writeTableLayoutIn(w, v, t) {
  void t;
  w.bitmap([v.contentWidthTwips !== void 0]);
  if (v.contentWidthTwips !== void 0) {
    w.f64(v.contentWidthTwips);
  }
  w.len(v.rowHeights.length);
  for (const e0 of v.rowHeights) {
    w.f64(e0);
  }
}
function readTableLayoutIn(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_content_width_twips;
  if (bitAt(bm, 0)) f_content_width_twips = r.f64();
  const f_row_heights = r.list(64, () => r.f64());
  const o = { rowHeights: f_row_heights };
  if (f_content_width_twips !== void 0) o.contentWidthTwips = f_content_width_twips;
  return o;
}
var INSERT_CELLS_SHIFT_TAGS = ["right", "down", "row", "column"];
var INSERT_CELLS_SHIFT_INDEX = new Map(INSERT_CELLS_SHIFT_TAGS.map((s, i) => [s, i]));
function writeInsertCellsShift(w, v, t) {
  void t;
  w.u32(tagIndex("InsertCellsShift", INSERT_CELLS_SHIFT_INDEX, v));
}
function readInsertCellsShift(r, t) {
  void t;
  return INSERT_CELLS_SHIFT_TAGS[r.tag("InsertCellsShift", INSERT_CELLS_SHIFT_TAGS.length)];
}
var DELETE_CELLS_SHIFT_TAGS = ["left", "up", "row", "column"];
var DELETE_CELLS_SHIFT_INDEX = new Map(DELETE_CELLS_SHIFT_TAGS.map((s, i) => [s, i]));
function writeDeleteCellsShift(w, v, t) {
  void t;
  w.u32(tagIndex("DeleteCellsShift", DELETE_CELLS_SHIFT_INDEX, v));
}
function readDeleteCellsShift(r, t) {
  void t;
  return DELETE_CELLS_SHIFT_TAGS[r.tag("DeleteCellsShift", DELETE_CELLS_SHIFT_TAGS.length)];
}
function writeCellRect(w, v, t) {
  void t;
  w.i32(v.r1);
  w.i32(v.c1);
  w.i32(v.r2);
  w.i32(v.c2);
}
function readCellRect(r, t) {
  void t;
  const f_r1 = r.i32();
  const f_c1 = r.i32();
  const f_r2 = r.i32();
  const f_c2 = r.i32();
  const o = { r1: f_r1, c1: f_c1, r2: f_r2, c2: f_c2 };
  return o;
}
var SEL_KEY_TAGS = ["left", "right", "up", "down"];
var SEL_KEY_INDEX = new Map(SEL_KEY_TAGS.map((s, i) => [s, i]));
function writeSelKey(w, v, t) {
  void t;
  w.u32(tagIndex("SelKey", SEL_KEY_INDEX, v));
}
function readSelKey(r, t) {
  void t;
  return SEL_KEY_TAGS[r.tag("SelKey", SEL_KEY_TAGS.length)];
}
var AUTO_FIT_MODE_TAGS = ["content", "window", "fixed"];
var AUTO_FIT_MODE_INDEX = new Map(AUTO_FIT_MODE_TAGS.map((s, i) => [s, i]));
function writeAutoFitMode(w, v, t) {
  void t;
  w.u32(tagIndex("AutoFitMode", AUTO_FIT_MODE_INDEX, v));
}
function readAutoFitMode(r, t) {
  void t;
  return AUTO_FIT_MODE_TAGS[r.tag("AutoFitMode", AUTO_FIT_MODE_TAGS.length)];
}
function writeMarginsIn(w, v, t) {
  void t;
  w.bitmap([v.top !== void 0, v.left !== void 0, v.bottom !== void 0, v.right !== void 0]);
  if (v.top !== void 0) {
    w.f64(v.top);
  }
  if (v.left !== void 0) {
    w.f64(v.left);
  }
  if (v.bottom !== void 0) {
    w.f64(v.bottom);
  }
  if (v.right !== void 0) {
    w.f64(v.right);
  }
}
function readMarginsIn(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_top;
  if (bitAt(bm, 0)) f_top = r.f64();
  let f_left;
  if (bitAt(bm, 1)) f_left = r.f64();
  let f_bottom;
  if (bitAt(bm, 2)) f_bottom = r.f64();
  let f_right;
  if (bitAt(bm, 3)) f_right = r.f64();
  const o = {};
  if (f_top !== void 0) o.top = f_top;
  if (f_left !== void 0) o.left = f_left;
  if (f_bottom !== void 0) o.bottom = f_bottom;
  if (f_right !== void 0) o.right = f_right;
  return o;
}
function writeTupI32SortTypeBool(w, v, t) {
  void t;
  w.bitmap([!!v.f2]);
  w.i32(v.f0);
  writeSortType(w, v.f1, t);
}
function readTupI32SortTypeBool(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = r.i32();
  const f_f1 = readSortType(r, t);
  const f_f2 = bitAt(bm, 0);
  const o = { f0: f_f0, f1: f_f1, f2: f_f2 };
  return o;
}
function writeSortRequest(w, v, t) {
  void t;
  w.bitmap([!!v.header, !!v.caseSensitive, v.separator !== void 0]);
  w.len(v.keys.length);
  for (const e0 of v.keys) {
    writeTupI32SortTypeBool(w, e0, t);
  }
  if (v.separator !== void 0) {
    writeSortSeparator(w, v.separator, t);
  }
}
function readSortRequest(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_keys = r.list(24, () => readTupI32SortTypeBool(r, t));
  const f_header = bitAt(bm, 0);
  const f_case_sensitive = bitAt(bm, 1);
  let f_separator;
  if (bitAt(bm, 2)) f_separator = readSortSeparator(r, t);
  const o = { keys: f_keys, header: f_header, caseSensitive: f_case_sensitive };
  if (f_separator !== void 0) o.separator = f_separator;
  return o;
}
function writeTextSeparator(w, v, t) {
  void t;
  switch (v.t) {
    case "paragraph":
      w.u32(0);
      break;
    case "tab":
      w.u32(1);
      break;
    case "semicolon":
      w.u32(2);
      break;
    case "comma":
      w.u32(3);
      break;
    case "char":
      w.u32(4);
      w.utf16(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of TextSeparator`);
  }
}
function readTextSeparator(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "paragraph" };
      break;
    case 1:
      out = { t: "tab" };
      break;
    case 2:
      out = { t: "semicolon" };
      break;
    case 3:
      out = { t: "comma" };
      break;
    case 4:
      out = { t: "char", v: r.utf16() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of TextSeparator`);
  }
  return out;
}
function writeStyleOptions(w, v, t) {
  void t;
  w.bitmap([v.headerRow !== void 0, v.totalRow !== void 0, v.bandedRows !== void 0, v.firstColumn !== void 0, v.lastColumn !== void 0, v.bandedColumns !== void 0]);
  if (v.headerRow !== void 0) {
    w.bool(v.headerRow);
  }
  if (v.totalRow !== void 0) {
    w.bool(v.totalRow);
  }
  if (v.bandedRows !== void 0) {
    w.bool(v.bandedRows);
  }
  if (v.firstColumn !== void 0) {
    w.bool(v.firstColumn);
  }
  if (v.lastColumn !== void 0) {
    w.bool(v.lastColumn);
  }
  if (v.bandedColumns !== void 0) {
    w.bool(v.bandedColumns);
  }
}
function readStyleOptions(r, t) {
  void t;
  const bm = r.bitmap(6);
  let f_header_row;
  if (bitAt(bm, 0)) f_header_row = r.bool();
  let f_total_row;
  if (bitAt(bm, 1)) f_total_row = r.bool();
  let f_banded_rows;
  if (bitAt(bm, 2)) f_banded_rows = r.bool();
  let f_first_column;
  if (bitAt(bm, 3)) f_first_column = r.bool();
  let f_last_column;
  if (bitAt(bm, 4)) f_last_column = r.bool();
  let f_banded_columns;
  if (bitAt(bm, 5)) f_banded_columns = r.bool();
  const o = {};
  if (f_header_row !== void 0) o.headerRow = f_header_row;
  if (f_total_row !== void 0) o.totalRow = f_total_row;
  if (f_banded_rows !== void 0) o.bandedRows = f_banded_rows;
  if (f_first_column !== void 0) o.firstColumn = f_first_column;
  if (f_last_column !== void 0) o.lastColumn = f_last_column;
  if (f_banded_columns !== void 0) o.bandedColumns = f_banded_columns;
  return o;
}
function writeShadeColorTheme(w, v, t) {
  void t;
  w.bitmap([v.tint !== void 0, v.shade !== void 0]);
  w.utf16(v.themeColor);
  if (v.tint !== void 0) {
    w.utf16(v.tint);
  }
  if (v.shade !== void 0) {
    w.utf16(v.shade);
  }
}
function readShadeColorTheme(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_theme_color = r.utf16();
  let f_tint;
  if (bitAt(bm, 0)) f_tint = r.utf16();
  let f_shade;
  if (bitAt(bm, 1)) f_shade = r.utf16();
  const o = { themeColor: f_theme_color };
  if (f_tint !== void 0) o.tint = f_tint;
  if (f_shade !== void 0) o.shade = f_shade;
  return o;
}
function writeShadeColor(w, v, t) {
  void t;
  switch (v.t) {
    case "hex":
      w.u32(0);
      w.utf16(v.v);
      break;
    case "theme":
      w.u32(1);
      writeShadeColorTheme(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ShadeColor`);
  }
}
function readShadeColor(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "hex", v: r.utf16() };
      break;
    case 1:
      out = Object.assign(readShadeColorTheme(r, t), { t: "theme" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ShadeColor`);
  }
  return out;
}
function writeShadePattern(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  w.utf16(v.val);
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
}
function readShadePattern(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_val = r.utf16();
  let f_color;
  if (bitAt(bm, 0)) f_color = r.utf16();
  const o = { val: f_val };
  if (f_color !== void 0) o.color = f_color;
  return o;
}
var APPLY_TO_TAGS = ["cell", "table"];
var APPLY_TO_INDEX = new Map(APPLY_TO_TAGS.map((s, i) => [s, i]));
function writeApplyTo(w, v, t) {
  void t;
  w.u32(tagIndex("ApplyTo", APPLY_TO_INDEX, v));
}
function readApplyTo(r, t) {
  void t;
  return APPLY_TO_TAGS[r.tag("ApplyTo", APPLY_TO_TAGS.length)];
}
var BORDER_KIND_TAGS = ["bottom", "top", "left", "right", "none", "all", "outside", "inside", "insideH", "insideV", "tl2br", "tr2bl"];
var BORDER_KIND_INDEX = new Map(BORDER_KIND_TAGS.map((s, i) => [s, i]));
function writeBorderKind(w, v, t) {
  void t;
  w.u32(tagIndex("BorderKind", BORDER_KIND_INDEX, v));
}
function readBorderKind(r, t) {
  void t;
  return BORDER_KIND_TAGS[r.tag("BorderKind", BORDER_KIND_TAGS.length)];
}
function writeOptWidthSpec(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeWidthSpec(w, v.value, t);
  }
}
function readOptWidthSpec(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readWidthSpec(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeTablePropertiesInput(w, v, t) {
  void t;
  w.bitmap([v.table !== void 0, v.row !== void 0, v.columnWidth !== void 0, v.cell !== void 0]);
  if (v.table !== void 0) {
    writeTableTab(w, v.table, t);
  }
  if (v.row !== void 0) {
    writeRowTab(w, v.row, t);
  }
  if (v.columnWidth !== void 0) {
    writeOptWidthSpec(w, v.columnWidth, t);
  }
  if (v.cell !== void 0) {
    writeCellTab(w, v.cell, t);
  }
}
function readTablePropertiesInput(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_table;
  if (bitAt(bm, 0)) f_table = readTableTab(r, t);
  let f_row;
  if (bitAt(bm, 1)) f_row = readRowTab(r, t);
  let f_column_width;
  if (bitAt(bm, 2)) f_column_width = readOptWidthSpec(r, t);
  let f_cell;
  if (bitAt(bm, 3)) f_cell = readCellTab(r, t);
  const o = {};
  if (f_table !== void 0) o.table = f_table;
  if (f_row !== void 0) o.row = f_row;
  if (f_column_width !== void 0) o.columnWidth = f_column_width;
  if (f_cell !== void 0) o.cell = f_cell;
  return o;
}
function writePageSetup(w, v, t) {
  void t;
  w.bitmap([v.orientation !== void 0, v.size !== void 0, v.margins !== void 0, v.customMargins !== void 0, v.sectionStart !== void 0, v.verticalAlignment !== void 0, v.lineNumbering !== void 0, v.applyTo !== void 0]);
  if (v.orientation !== void 0) {
    writeOrientation(w, v.orientation, t);
  }
  if (v.size !== void 0) {
    writePageSize(w, v.size, t);
  }
  if (v.margins !== void 0) {
    writeMarginPreset(w, v.margins, t);
  }
  if (v.customMargins !== void 0) {
    w.len(v.customMargins.length);
    for (const e0 of v.customMargins) {
      w.f64(e0);
    }
  }
  if (v.sectionStart !== void 0) {
    writeSectionType(w, v.sectionStart, t);
  }
  if (v.verticalAlignment !== void 0) {
    writeVerticalAlignment(w, v.verticalAlignment, t);
  }
  if (v.lineNumbering !== void 0) {
    writeLineNumberingOptions(w, v.lineNumbering, t);
  }
  if (v.applyTo !== void 0) {
    writeSectionApplyTo(w, v.applyTo, t);
  }
}
function readPageSetup(r, t) {
  void t;
  const bm = r.bitmap(8);
  let f_orientation;
  if (bitAt(bm, 0)) f_orientation = readOrientation(r, t);
  let f_size;
  if (bitAt(bm, 1)) f_size = readPageSize(r, t);
  let f_margins;
  if (bitAt(bm, 2)) f_margins = readMarginPreset(r, t);
  let f_custom_margins;
  if (bitAt(bm, 3)) f_custom_margins = r.list(64, () => r.f64());
  let f_section_start;
  if (bitAt(bm, 4)) f_section_start = readSectionType(r, t);
  let f_vertical_alignment;
  if (bitAt(bm, 5)) f_vertical_alignment = readVerticalAlignment(r, t);
  let f_line_numbering;
  if (bitAt(bm, 6)) f_line_numbering = readLineNumberingOptions(r, t);
  let f_apply_to;
  if (bitAt(bm, 7)) f_apply_to = readSectionApplyTo(r, t);
  const o = {};
  if (f_orientation !== void 0) o.orientation = f_orientation;
  if (f_size !== void 0) o.size = f_size;
  if (f_margins !== void 0) o.margins = f_margins;
  if (f_custom_margins !== void 0) o.customMargins = f_custom_margins;
  if (f_section_start !== void 0) o.sectionStart = f_section_start;
  if (f_vertical_alignment !== void 0) o.verticalAlignment = f_vertical_alignment;
  if (f_line_numbering !== void 0) o.lineNumbering = f_line_numbering;
  if (f_apply_to !== void 0) o.applyTo = f_apply_to;
  return o;
}
function writePageBorders(w, v, t) {
  void t;
  w.bitmap([v.offsetFrom !== void 0, v.display !== void 0, v.zOrder !== void 0, v.top !== void 0, v.left !== void 0, v.bottom !== void 0, v.right !== void 0]);
  if (v.offsetFrom !== void 0) {
    w.utf16(v.offsetFrom);
  }
  if (v.display !== void 0) {
    w.utf16(v.display);
  }
  if (v.zOrder !== void 0) {
    w.utf16(v.zOrder);
  }
  if (v.top !== void 0) {
    writeBorderSpec(w, v.top, t);
  }
  if (v.left !== void 0) {
    writeBorderSpec(w, v.left, t);
  }
  if (v.bottom !== void 0) {
    writeBorderSpec(w, v.bottom, t);
  }
  if (v.right !== void 0) {
    writeBorderSpec(w, v.right, t);
  }
}
function readPageBorders(r, t) {
  void t;
  const bm = r.bitmap(7);
  let f_offset_from;
  if (bitAt(bm, 0)) f_offset_from = r.utf16();
  let f_display;
  if (bitAt(bm, 1)) f_display = r.utf16();
  let f_z_order;
  if (bitAt(bm, 2)) f_z_order = r.utf16();
  let f_top;
  if (bitAt(bm, 3)) f_top = readBorderSpec(r, t);
  let f_left;
  if (bitAt(bm, 4)) f_left = readBorderSpec(r, t);
  let f_bottom;
  if (bitAt(bm, 5)) f_bottom = readBorderSpec(r, t);
  let f_right;
  if (bitAt(bm, 6)) f_right = readBorderSpec(r, t);
  const o = {};
  if (f_offset_from !== void 0) o.offsetFrom = f_offset_from;
  if (f_display !== void 0) o.display = f_display;
  if (f_z_order !== void 0) o.zOrder = f_z_order;
  if (f_top !== void 0) o.top = f_top;
  if (f_left !== void 0) o.left = f_left;
  if (f_bottom !== void 0) o.bottom = f_bottom;
  if (f_right !== void 0) o.right = f_right;
  return o;
}
var SECTION_TYPE_TAGS = ["nextPage", "continuous", "nextColumn", "evenPage", "oddPage"];
var SECTION_TYPE_INDEX = new Map(SECTION_TYPE_TAGS.map((s, i) => [s, i]));
function writeSectionType(w, v, t) {
  void t;
  w.u32(tagIndex("SectionType", SECTION_TYPE_INDEX, v));
}
function readSectionType(r, t) {
  void t;
  return SECTION_TYPE_TAGS[r.tag("SectionType", SECTION_TYPE_TAGS.length)];
}
function writeColumnsArgSpec(w, v, t) {
  void t;
  w.bitmap([v.applyTo !== void 0, !!v.startNewColumn]);
  writeColumnSpec(w, v.spec, t);
  if (v.applyTo !== void 0) {
    writeSectionApplyTo(w, v.applyTo, t);
  }
}
function readColumnsArgSpec(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_spec = readColumnSpec(r, t);
  let f_apply_to;
  if (bitAt(bm, 0)) f_apply_to = readSectionApplyTo(r, t);
  const f_start_new_column = bitAt(bm, 1);
  const o = { spec: f_spec, startNewColumn: f_start_new_column };
  if (f_apply_to !== void 0) o.applyTo = f_apply_to;
  return o;
}
function writeColumnsArg(w, v, t) {
  void t;
  switch (v.t) {
    case "preset":
      w.u32(0);
      writeColumnPreset(w, v.v, t);
      break;
    case "spec":
      w.u32(1);
      writeColumnsArgSpec(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ColumnsArg`);
  }
}
function readColumnsArg(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "preset", v: readColumnPreset(r, t) };
      break;
    case 1:
      out = Object.assign(readColumnsArgSpec(r, t), { t: "spec" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ColumnsArg`);
  }
  return out;
}
var SECTION_APPLY_TO_TAGS = ["section", "document", "forward", "selection"];
var SECTION_APPLY_TO_INDEX = new Map(SECTION_APPLY_TO_TAGS.map((s, i) => [s, i]));
function writeSectionApplyTo(w, v, t) {
  void t;
  w.u32(tagIndex("SectionApplyTo", SECTION_APPLY_TO_INDEX, v));
}
function readSectionApplyTo(r, t) {
  void t;
  return SECTION_APPLY_TO_TAGS[r.tag("SectionApplyTo", SECTION_APPLY_TO_TAGS.length)];
}
var VERTICAL_ALIGNMENT_TAGS = ["top", "center", "both", "bottom"];
var VERTICAL_ALIGNMENT_INDEX = new Map(VERTICAL_ALIGNMENT_TAGS.map((s, i) => [s, i]));
function writeVerticalAlignment(w, v, t) {
  void t;
  w.u32(tagIndex("VerticalAlignment", VERTICAL_ALIGNMENT_INDEX, v));
}
function readVerticalAlignment(r, t) {
  void t;
  return VERTICAL_ALIGNMENT_TAGS[r.tag("VerticalAlignment", VERTICAL_ALIGNMENT_TAGS.length)];
}
var LINE_NUMBER_MODE_TAGS = ["none", "continuous", "page", "section"];
var LINE_NUMBER_MODE_INDEX = new Map(LINE_NUMBER_MODE_TAGS.map((s, i) => [s, i]));
function writeLineNumberMode(w, v, t) {
  void t;
  w.u32(tagIndex("LineNumberMode", LINE_NUMBER_MODE_INDEX, v));
}
function readLineNumberMode(r, t) {
  void t;
  return LINE_NUMBER_MODE_TAGS[r.tag("LineNumberMode", LINE_NUMBER_MODE_TAGS.length)];
}
function writeLineNumberingOptions(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
  w.f64(v.startAt);
  w.f64(v.countBy);
  w.f64(v.distanceTwips);
  writeLineRestart(w, v.restart, t);
}
function readLineNumberingOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const f_start_at = r.f64();
  const f_count_by = r.f64();
  const f_distance_twips = r.f64();
  const f_restart = readLineRestart(r, t);
  const o = { on: f_on, startAt: f_start_at, countBy: f_count_by, distanceTwips: f_distance_twips, restart: f_restart };
  return o;
}
function writeHfAt(w, v, t) {
  void t;
  w.u32(v.section);
  writeHfSlot(w, v.slot, t);
}
function readHfAt(r, t) {
  void t;
  const f_section = r.u32();
  const f_slot = readHfSlot(r, t);
  const o = { section: f_section, slot: f_slot };
  return o;
}
function writeHfReenterCreate(w, v, t) {
  void t;
  writeHfKind(w, v.kind, t);
  w.u32(v.section);
  writeHfSlot(w, v.slot, t);
}
function readHfReenterCreate(r, t) {
  void t;
  const f_kind = readHfKind(r, t);
  const f_section = r.u32();
  const f_slot = readHfSlot(r, t);
  const o = { kind: f_kind, section: f_section, slot: f_slot };
  return o;
}
function writeHfReenter(w, v, t) {
  void t;
  switch (v.t) {
    case "part":
      w.u32(0);
      w.u32(v.v);
      break;
    case "create":
      w.u32(1);
      writeHfReenterCreate(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of HfReenter`);
  }
}
function readHfReenter(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "part", v: r.u32() };
      break;
    case 1:
      out = Object.assign(readHfReenterCreate(r, t), { t: "create" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of HfReenter`);
  }
  return out;
}
var HF_KIND_TAGS = ["header", "footer"];
var HF_KIND_INDEX = new Map(HF_KIND_TAGS.map((s, i) => [s, i]));
function writeHfKind(w, v, t) {
  void t;
  w.u32(tagIndex("HfKind", HF_KIND_INDEX, v));
}
function readHfKind(r, t) {
  void t;
  return HF_KIND_TAGS[r.tag("HfKind", HF_KIND_TAGS.length)];
}
function writeTupF64Utf16(w, v, t) {
  void t;
  w.f64(v.f0);
  w.utf16(v.f1);
}
function readTupF64Utf16(r, t) {
  void t;
  const f_f0 = r.f64();
  const f_f1 = r.utf16();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeOptTupF64Utf16(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTupF64Utf16(w, v.value, t);
  }
}
function readOptTupF64Utf16(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTupF64Utf16(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeOptF64(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.f64(v.value);
  }
}
function readOptF64(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.f64();
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writePageNumberFormatPatch(w, v, t) {
  void t;
  w.bitmap([v.format !== void 0, v.chapter !== void 0, v.start !== void 0]);
  if (v.format !== void 0) {
    w.utf16(v.format);
  }
  if (v.chapter !== void 0) {
    writeOptTupF64Utf16(w, v.chapter, t);
  }
  if (v.start !== void 0) {
    writeOptF64(w, v.start, t);
  }
}
function readPageNumberFormatPatch(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_format;
  if (bitAt(bm, 0)) f_format = r.utf16();
  let f_chapter;
  if (bitAt(bm, 1)) f_chapter = readOptTupF64Utf16(r, t);
  let f_start;
  if (bitAt(bm, 2)) f_start = readOptF64(r, t);
  const o = {};
  if (f_format !== void 0) o.format = f_format;
  if (f_chapter !== void 0) o.chapter = f_chapter;
  if (f_start !== void 0) o.start = f_start;
  return o;
}
var HF_SLOT_TAGS = ["default", "first", "even"];
var HF_SLOT_INDEX = new Map(HF_SLOT_TAGS.map((s, i) => [s, i]));
function writeHfSlot(w, v, t) {
  void t;
  w.u32(tagIndex("HfSlot", HF_SLOT_INDEX, v));
}
function readHfSlot(r, t) {
  void t;
  return HF_SLOT_TAGS[r.tag("HfSlot", HF_SLOT_TAGS.length)];
}
var HF_GALLERY_TAGS = ["header", "footer", "pageTop", "pageBottom", "pageMargin", "pageCurrent"];
var HF_GALLERY_INDEX = new Map(HF_GALLERY_TAGS.map((s, i) => [s, i]));
function writeHfGallery(w, v, t) {
  void t;
  w.u32(tagIndex("HfGallery", HF_GALLERY_INDEX, v));
}
function readHfGallery(r, t) {
  void t;
  return HF_GALLERY_TAGS[r.tag("HfGallery", HF_GALLERY_TAGS.length)];
}
var PAGE_LANG_TAGS = ["en", "pt", "es"];
var PAGE_LANG_INDEX = new Map(PAGE_LANG_TAGS.map((s, i) => [s, i]));
function writePageLang(w, v, t) {
  void t;
  w.u32(tagIndex("PageLang", PAGE_LANG_INDEX, v));
}
function readPageLang(r, t) {
  void t;
  return PAGE_LANG_TAGS[r.tag("PageLang", PAGE_LANG_TAGS.length)];
}
function writeHfEnter(w, v, t) {
  void t;
  writeHfReenter(w, v.part, t);
  w.u32(v.page);
}
function readHfEnter(r, t) {
  void t;
  const f_part = readHfReenter(r, t);
  const f_page = r.u32();
  const o = { part: f_part, page: f_page };
  return o;
}
function writeNoteOptionsPatch(w, v, t) {
  void t;
  w.bitmap([v.position !== void 0, v.numberFormat !== void 0, v.startAt !== void 0, v.restart !== void 0, v.columns !== void 0]);
  if (v.position !== void 0) {
    w.utf16(v.position);
  }
  if (v.numberFormat !== void 0) {
    w.utf16(v.numberFormat);
  }
  if (v.startAt !== void 0) {
    w.f64(v.startAt);
  }
  if (v.restart !== void 0) {
    w.utf16(v.restart);
  }
  if (v.columns !== void 0) {
    w.f64(v.columns);
  }
}
function readNoteOptionsPatch(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_position;
  if (bitAt(bm, 0)) f_position = r.utf16();
  let f_number_format;
  if (bitAt(bm, 1)) f_number_format = r.utf16();
  let f_start_at;
  if (bitAt(bm, 2)) f_start_at = r.f64();
  let f_restart;
  if (bitAt(bm, 3)) f_restart = r.utf16();
  let f_columns;
  if (bitAt(bm, 4)) f_columns = r.f64();
  const o = {};
  if (f_position !== void 0) o.position = f_position;
  if (f_number_format !== void 0) o.numberFormat = f_number_format;
  if (f_start_at !== void 0) o.startAt = f_start_at;
  if (f_restart !== void 0) o.restart = f_restart;
  if (f_columns !== void 0) o.columns = f_columns;
  return o;
}
var NOTE_SCOPE_TAGS = ["section", "document"];
var NOTE_SCOPE_INDEX = new Map(NOTE_SCOPE_TAGS.map((s, i) => [s, i]));
function writeNoteScope(w, v, t) {
  void t;
  w.u32(tagIndex("NoteScope", NOTE_SCOPE_INDEX, v));
}
function readNoteScope(r, t) {
  void t;
  return NOTE_SCOPE_TAGS[r.tag("NoteScope", NOTE_SCOPE_TAGS.length)];
}
var CONVERT_MODE_TAGS = ["toEndnotes", "toFootnotes", "swap"];
var CONVERT_MODE_INDEX = new Map(CONVERT_MODE_TAGS.map((s, i) => [s, i]));
function writeConvertMode(w, v, t) {
  void t;
  w.u32(tagIndex("ConvertMode", CONVERT_MODE_INDEX, v));
}
function readConvertMode(r, t) {
  void t;
  return CONVERT_MODE_TAGS[r.tag("ConvertMode", CONVERT_MODE_TAGS.length)];
}
function writeOptListutf16(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    w.len(v.value.length);
    for (const e0 of v.value) {
      w.utf16(e0);
    }
  }
}
function readOptListutf16(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = r.list(8, () => r.utf16());
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeMarkupPatch(w, v, t) {
  void t;
  w.bitmap([v.insDel !== void 0, v.formatting !== void 0, v.comments !== void 0, v.balloons !== void 0, v.authors !== void 0]);
  if (v.insDel !== void 0) {
    w.bool(v.insDel);
  }
  if (v.formatting !== void 0) {
    w.bool(v.formatting);
  }
  if (v.comments !== void 0) {
    w.bool(v.comments);
  }
  if (v.balloons !== void 0) {
    writeBalloons(w, v.balloons, t);
  }
  if (v.authors !== void 0) {
    writeOptListutf16(w, v.authors, t);
  }
}
function readMarkupPatch(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_ins_del;
  if (bitAt(bm, 0)) f_ins_del = r.bool();
  let f_formatting;
  if (bitAt(bm, 1)) f_formatting = r.bool();
  let f_comments;
  if (bitAt(bm, 2)) f_comments = r.bool();
  let f_balloons;
  if (bitAt(bm, 3)) f_balloons = readBalloons(r, t);
  let f_authors;
  if (bitAt(bm, 4)) f_authors = readOptListutf16(r, t);
  const o = {};
  if (f_ins_del !== void 0) o.insDel = f_ins_del;
  if (f_formatting !== void 0) o.formatting = f_formatting;
  if (f_comments !== void 0) o.comments = f_comments;
  if (f_balloons !== void 0) o.balloons = f_balloons;
  if (f_authors !== void 0) o.authors = f_authors;
  return o;
}
function writeHyperlinkOptions(w, v, t) {
  void t;
  w.bitmap([v.address !== void 0, v.anchor !== void 0, v.tip !== void 0, v.text !== void 0]);
  if (v.address !== void 0) {
    w.utf16(v.address);
  }
  if (v.anchor !== void 0) {
    w.utf16(v.anchor);
  }
  if (v.tip !== void 0) {
    w.utf16(v.tip);
  }
  if (v.text !== void 0) {
    w.utf16(v.text);
  }
}
function readHyperlinkOptions(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_address;
  if (bitAt(bm, 0)) f_address = r.utf16();
  let f_anchor;
  if (bitAt(bm, 1)) f_anchor = r.utf16();
  let f_tip;
  if (bitAt(bm, 2)) f_tip = r.utf16();
  let f_text;
  if (bitAt(bm, 3)) f_text = r.utf16();
  const o = {};
  if (f_address !== void 0) o.address = f_address;
  if (f_anchor !== void 0) o.anchor = f_anchor;
  if (f_tip !== void 0) o.tip = f_tip;
  if (f_text !== void 0) o.text = f_text;
  return o;
}
function writeShapeFillPattern(w, v, t) {
  void t;
  w.utf16(v.prst);
  writePicColor(w, v.fg, t);
  writePicColor(w, v.bg, t);
}
function readShapeFillPattern(r, t) {
  void t;
  const f_prst = r.utf16();
  const f_fg = readPicColor(r, t);
  const f_bg = readPicColor(r, t);
  const o = { prst: f_prst, fg: f_fg, bg: f_bg };
  return o;
}
function writeShapeFillPicture(w, v, t) {
  void t;
  w.bitmap([v.tile !== void 0, v.alpha !== void 0]);
  w.utf16(v.embed);
  if (v.tile !== void 0) {
    writeFillTile(w, v.tile, t);
  }
  if (v.alpha !== void 0) {
    w.f64(v.alpha);
  }
}
function readShapeFillPicture(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_embed = r.utf16();
  let f_tile;
  if (bitAt(bm, 0)) f_tile = readFillTile(r, t);
  let f_alpha;
  if (bitAt(bm, 1)) f_alpha = r.f64();
  const o = { embed: f_embed };
  if (f_tile !== void 0) o.tile = f_tile;
  if (f_alpha !== void 0) o.alpha = f_alpha;
  return o;
}
function writeShapeFill(w, v, t) {
  void t;
  switch (v.t) {
    case "none":
      w.u32(0);
      break;
    case "style":
      w.u32(1);
      break;
    case "solid":
      w.u32(2);
      writePicColor(w, v, t);
      break;
    case "gradient":
      w.u32(3);
      writeGradientFill(w, v, t);
      break;
    case "pattern":
      w.u32(4);
      writeShapeFillPattern(w, v, t);
      break;
    case "picture":
      w.u32(5);
      writeShapeFillPicture(w, v, t);
      break;
    case "raw":
      w.u32(6);
      w.utf16(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ShapeFill`);
  }
}
function readShapeFill(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "none" };
      break;
    case 1:
      out = { t: "style" };
      break;
    case 2:
      out = Object.assign(readPicColor(r, t), { t: "solid" });
      break;
    case 3:
      out = Object.assign(readGradientFill(r, t), { t: "gradient" });
      break;
    case 4:
      out = Object.assign(readShapeFillPattern(r, t), { t: "pattern" });
      break;
    case 5:
      out = Object.assign(readShapeFillPicture(r, t), { t: "picture" });
      break;
    case 6:
      out = { t: "raw", v: r.utf16() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ShapeFill`);
  }
  return out;
}
function writeTupUtf16F64(w, v, t) {
  void t;
  w.utf16(v.f0);
  w.f64(v.f1);
}
function readTupUtf16F64(r, t) {
  void t;
  const f_f0 = r.utf16();
  const f_f1 = r.f64();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writePicColor(w, v, t) {
  void t;
  w.bitmap([v.lastClr !== void 0, v.mods !== void 0]);
  w.utf16(v.kind);
  w.utf16(v.val);
  if (v.lastClr !== void 0) {
    w.utf16(v.lastClr);
  }
  if (v.mods !== void 0) {
    w.len(v.mods.length);
    for (const e0 of v.mods) {
      writeTupUtf16F64(w, e0, t);
    }
  }
}
function readPicColor(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_kind = r.utf16();
  const f_val = r.utf16();
  let f_last_clr;
  if (bitAt(bm, 0)) f_last_clr = r.utf16();
  let f_mods;
  if (bitAt(bm, 1)) f_mods = r.list(72, () => readTupUtf16F64(r, t));
  const o = { kind: f_kind, val: f_val };
  if (f_last_clr !== void 0) o.lastClr = f_last_clr;
  if (f_mods !== void 0) o.mods = f_mods;
  return o;
}
function writeNullablePicLine(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePicLine(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullablePicLine`);
  }
}
function readNullablePicLine(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPicLine(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullablePicLine`);
  }
  return out;
}
function writeNullablePicShadow(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePicShadow(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullablePicShadow`);
  }
}
function readNullablePicShadow(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPicShadow(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullablePicShadow`);
  }
  return out;
}
function writeNullablePicReflection(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePicReflection(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullablePicReflection`);
  }
}
function readNullablePicReflection(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPicReflection(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullablePicReflection`);
  }
  return out;
}
function writeNullablePicGlow(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePicGlow(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullablePicGlow`);
  }
}
function readNullablePicGlow(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPicGlow(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullablePicGlow`);
  }
  return out;
}
function writeNullableF64(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      w.f64(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullableF64`);
  }
}
function readNullableF64(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = { t: "val", v: r.f64() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullableF64`);
  }
  return out;
}
function writeNullablePic3D(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePic3D(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullablePic3D`);
  }
}
function readNullablePic3D(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPic3D(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullablePic3D`);
  }
  return out;
}
function writeFormatArg(w, v, t) {
  void t;
  w.bitmap([v.line !== void 0, v.shadow !== void 0, v.reflection !== void 0, v.glow !== void 0, v.softEdge !== void 0, v.threeD !== void 0]);
  if (v.line !== void 0) {
    writeNullablePicLine(w, v.line, t);
  }
  if (v.shadow !== void 0) {
    writeNullablePicShadow(w, v.shadow, t);
  }
  if (v.reflection !== void 0) {
    writeNullablePicReflection(w, v.reflection, t);
  }
  if (v.glow !== void 0) {
    writeNullablePicGlow(w, v.glow, t);
  }
  if (v.softEdge !== void 0) {
    writeNullableF64(w, v.softEdge, t);
  }
  if (v.threeD !== void 0) {
    writeNullablePic3D(w, v.threeD, t);
  }
}
function readFormatArg(r, t) {
  void t;
  const bm = r.bitmap(6);
  let f_line;
  if (bitAt(bm, 0)) f_line = readNullablePicLine(r, t);
  let f_shadow;
  if (bitAt(bm, 1)) f_shadow = readNullablePicShadow(r, t);
  let f_reflection;
  if (bitAt(bm, 2)) f_reflection = readNullablePicReflection(r, t);
  let f_glow;
  if (bitAt(bm, 3)) f_glow = readNullablePicGlow(r, t);
  let f_soft_edge;
  if (bitAt(bm, 4)) f_soft_edge = readNullableF64(r, t);
  let f_three_d;
  if (bitAt(bm, 5)) f_three_d = readNullablePic3D(r, t);
  const o = {};
  if (f_line !== void 0) o.line = f_line;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_reflection !== void 0) o.reflection = f_reflection;
  if (f_glow !== void 0) o.glow = f_glow;
  if (f_soft_edge !== void 0) o.softEdge = f_soft_edge;
  if (f_three_d !== void 0) o.threeD = f_three_d;
  return o;
}
function writeTextboxOptions(w, v, t) {
  void t;
  w.bitmap([v.marginLPt !== void 0, v.marginTPt !== void 0, v.marginRPt !== void 0, v.marginBPt !== void 0, v.anchor !== void 0, v.direction !== void 0, v.wrap !== void 0, v.autofit !== void 0, v.upright !== void 0]);
  if (v.marginLPt !== void 0) {
    w.f64(v.marginLPt);
  }
  if (v.marginTPt !== void 0) {
    w.f64(v.marginTPt);
  }
  if (v.marginRPt !== void 0) {
    w.f64(v.marginRPt);
  }
  if (v.marginBPt !== void 0) {
    w.f64(v.marginBPt);
  }
  if (v.anchor !== void 0) {
    w.utf16(v.anchor);
  }
  if (v.direction !== void 0) {
    w.utf16(v.direction);
  }
  if (v.wrap !== void 0) {
    w.bool(v.wrap);
  }
  if (v.autofit !== void 0) {
    w.utf16(v.autofit);
  }
  if (v.upright !== void 0) {
    w.bool(v.upright);
  }
}
function readTextboxOptions(r, t) {
  void t;
  const bm = r.bitmap(9);
  let f_margin_l_pt;
  if (bitAt(bm, 0)) f_margin_l_pt = r.f64();
  let f_margin_t_pt;
  if (bitAt(bm, 1)) f_margin_t_pt = r.f64();
  let f_margin_r_pt;
  if (bitAt(bm, 2)) f_margin_r_pt = r.f64();
  let f_margin_b_pt;
  if (bitAt(bm, 3)) f_margin_b_pt = r.f64();
  let f_anchor;
  if (bitAt(bm, 4)) f_anchor = r.utf16();
  let f_direction;
  if (bitAt(bm, 5)) f_direction = r.utf16();
  let f_wrap;
  if (bitAt(bm, 6)) f_wrap = r.bool();
  let f_autofit;
  if (bitAt(bm, 7)) f_autofit = r.utf16();
  let f_upright;
  if (bitAt(bm, 8)) f_upright = r.bool();
  const o = {};
  if (f_margin_l_pt !== void 0) o.marginLPt = f_margin_l_pt;
  if (f_margin_t_pt !== void 0) o.marginTPt = f_margin_t_pt;
  if (f_margin_r_pt !== void 0) o.marginRPt = f_margin_r_pt;
  if (f_margin_b_pt !== void 0) o.marginBPt = f_margin_b_pt;
  if (f_anchor !== void 0) o.anchor = f_anchor;
  if (f_direction !== void 0) o.direction = f_direction;
  if (f_wrap !== void 0) o.wrap = f_wrap;
  if (f_autofit !== void 0) o.autofit = f_autofit;
  if (f_upright !== void 0) o.upright = f_upright;
  return o;
}
var EFFECT_KIND_TAGS = ["shadow", "reflection", "glow", "softEdge", "bevel", "rotation"];
var EFFECT_KIND_INDEX = new Map(EFFECT_KIND_TAGS.map((s, i) => [s, i]));
function writeEffectKind(w, v, t) {
  void t;
  w.u32(tagIndex("EffectKind", EFFECT_KIND_INDEX, v));
}
function readEffectKind(r, t) {
  void t;
  return EFFECT_KIND_TAGS[r.tag("EffectKind", EFFECT_KIND_TAGS.length)];
}
function writeGalleryBox(w, v, t) {
  void t;
  w.utf16(v.xml);
}
function readGalleryBox(r, t) {
  void t;
  const f_xml = r.utf16();
  const o = { xml: f_xml };
  return o;
}
function writeObjRect(w, v, t) {
  void t;
  w.f64(v.x);
  w.f64(v.y);
  w.f64(v.w);
  w.f64(v.h);
}
function readObjRect(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const o = { x: f_x, y: f_y, w: f_w, h: f_h };
  return o;
}
function writeObjFrame(w, v, t) {
  void t;
  w.f64(v.pageW);
  w.f64(v.pageH);
  w.f64(v.marL);
  w.f64(v.marR);
  w.f64(v.marT);
  w.f64(v.marB);
  w.f64(v.colX);
  w.f64(v.colW);
  w.f64(v.bodyTop);
  w.f64(v.paraTop);
}
function readObjFrame(r, t) {
  void t;
  const f_page_w = r.f64();
  const f_page_h = r.f64();
  const f_mar_l = r.f64();
  const f_mar_r = r.f64();
  const f_mar_t = r.f64();
  const f_mar_b = r.f64();
  const f_col_x = r.f64();
  const f_col_w = r.f64();
  const f_body_top = r.f64();
  const f_para_top = r.f64();
  const o = { pageW: f_page_w, pageH: f_page_h, marL: f_mar_l, marR: f_mar_r, marT: f_mar_t, marB: f_mar_b, colX: f_col_x, colW: f_col_w, bodyTop: f_body_top, paraTop: f_para_top };
  return o;
}
var ALIGN_KIND_TAGS = ["left", "center", "right", "top", "middle", "bottom", "distributeH", "distributeV"];
var ALIGN_KIND_INDEX = new Map(ALIGN_KIND_TAGS.map((s, i) => [s, i]));
function writeAlignKind(w, v, t) {
  void t;
  w.u32(tagIndex("AlignKind", ALIGN_KIND_INDEX, v));
}
function readAlignKind(r, t) {
  void t;
  return ALIGN_KIND_TAGS[r.tag("AlignKind", ALIGN_KIND_TAGS.length)];
}
function writeObjFacts(w, v, t) {
  void t;
  w.bitmap([v.rect !== void 0, v.frame !== void 0]);
  if (v.rect !== void 0) {
    writeObjRect(w, v.rect, t);
  }
  if (v.frame !== void 0) {
    writeObjFrame(w, v.frame, t);
  }
}
function readObjFacts(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_rect;
  if (bitAt(bm, 0)) f_rect = readObjRect(r, t);
  let f_frame;
  if (bitAt(bm, 1)) f_frame = readObjFrame(r, t);
  const o = {};
  if (f_rect !== void 0) o.rect = f_rect;
  if (f_frame !== void 0) o.frame = f_frame;
  return o;
}
var PIC_WRAP_KIND_TAGS = ["inline", "square", "tight", "through", "topAndBottom", "behind", "front"];
var PIC_WRAP_KIND_INDEX = new Map(PIC_WRAP_KIND_TAGS.map((s, i) => [s, i]));
function writePicWrapKind(w, v, t) {
  void t;
  w.u32(tagIndex("PicWrapKind", PIC_WRAP_KIND_INDEX, v));
}
function readPicWrapKind(r, t) {
  void t;
  return PIC_WRAP_KIND_TAGS[r.tag("PicWrapKind", PIC_WRAP_KIND_TAGS.length)];
}
var ARRANGE_OP_TAGS = ["front", "back", "forward", "backward", "frontOfText", "behindText"];
var ARRANGE_OP_INDEX = new Map(ARRANGE_OP_TAGS.map((s, i) => [s, i]));
function writeArrangeOp(w, v, t) {
  void t;
  w.u32(tagIndex("ArrangeOp", ARRANGE_OP_INDEX, v));
}
function readArrangeOp(r, t) {
  void t;
  return ARRANGE_OP_TAGS[r.tag("ArrangeOp", ARRANGE_OP_TAGS.length)];
}
function writeOptTupUtf16F64(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeTupUtf16F64(w, v.value, t);
  }
}
function readOptTupUtf16F64(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readTupUtf16F64(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeLayoutInput(w, v, t) {
  void t;
  w.bitmap([v.wrap !== void 0, v.wrapText !== void 0, v.distPt !== void 0, v.posH !== void 0, v.posV !== void 0, v.moveWithText !== void 0, v.lockAnchor !== void 0, v.allowOverlap !== void 0, v.layoutInCell !== void 0, v.widthPt !== void 0, v.heightPt !== void 0, v.relWidth !== void 0, v.relHeight !== void 0, v.lockAspect !== void 0, v.rotation !== void 0]);
  if (v.wrap !== void 0) {
    writePicWrapKind(w, v.wrap, t);
  }
  if (v.wrapText !== void 0) {
    w.utf16(v.wrapText);
  }
  if (v.distPt !== void 0) {
    w.len(v.distPt.length);
    for (const e0 of v.distPt) {
      writeOptF64(w, e0, t);
    }
  }
  if (v.posH !== void 0) {
    writeLayoutPos(w, v.posH, t);
  }
  if (v.posV !== void 0) {
    writeLayoutPos(w, v.posV, t);
  }
  if (v.moveWithText !== void 0) {
    w.bool(v.moveWithText);
  }
  if (v.lockAnchor !== void 0) {
    w.bool(v.lockAnchor);
  }
  if (v.allowOverlap !== void 0) {
    w.bool(v.allowOverlap);
  }
  if (v.layoutInCell !== void 0) {
    w.bool(v.layoutInCell);
  }
  if (v.widthPt !== void 0) {
    w.f64(v.widthPt);
  }
  if (v.heightPt !== void 0) {
    w.f64(v.heightPt);
  }
  if (v.relWidth !== void 0) {
    writeOptTupUtf16F64(w, v.relWidth, t);
  }
  if (v.relHeight !== void 0) {
    writeOptTupUtf16F64(w, v.relHeight, t);
  }
  if (v.lockAspect !== void 0) {
    w.bool(v.lockAspect);
  }
  if (v.rotation !== void 0) {
    w.f64(v.rotation);
  }
}
function readLayoutInput(r, t) {
  void t;
  const bm = r.bitmap(15);
  let f_wrap;
  if (bitAt(bm, 0)) f_wrap = readPicWrapKind(r, t);
  let f_wrap_text;
  if (bitAt(bm, 1)) f_wrap_text = r.utf16();
  let f_dist_pt;
  if (bitAt(bm, 2)) f_dist_pt = r.list(8, () => readOptF64(r, t));
  let f_pos_h;
  if (bitAt(bm, 3)) f_pos_h = readLayoutPos(r, t);
  let f_pos_v;
  if (bitAt(bm, 4)) f_pos_v = readLayoutPos(r, t);
  let f_move_with_text;
  if (bitAt(bm, 5)) f_move_with_text = r.bool();
  let f_lock_anchor;
  if (bitAt(bm, 6)) f_lock_anchor = r.bool();
  let f_allow_overlap;
  if (bitAt(bm, 7)) f_allow_overlap = r.bool();
  let f_layout_in_cell;
  if (bitAt(bm, 8)) f_layout_in_cell = r.bool();
  let f_width_pt;
  if (bitAt(bm, 9)) f_width_pt = r.f64();
  let f_height_pt;
  if (bitAt(bm, 10)) f_height_pt = r.f64();
  let f_rel_width;
  if (bitAt(bm, 11)) f_rel_width = readOptTupUtf16F64(r, t);
  let f_rel_height;
  if (bitAt(bm, 12)) f_rel_height = readOptTupUtf16F64(r, t);
  let f_lock_aspect;
  if (bitAt(bm, 13)) f_lock_aspect = r.bool();
  let f_rotation;
  if (bitAt(bm, 14)) f_rotation = r.f64();
  const o = {};
  if (f_wrap !== void 0) o.wrap = f_wrap;
  if (f_wrap_text !== void 0) o.wrapText = f_wrap_text;
  if (f_dist_pt !== void 0) o.distPt = f_dist_pt;
  if (f_pos_h !== void 0) o.posH = f_pos_h;
  if (f_pos_v !== void 0) o.posV = f_pos_v;
  if (f_move_with_text !== void 0) o.moveWithText = f_move_with_text;
  if (f_lock_anchor !== void 0) o.lockAnchor = f_lock_anchor;
  if (f_allow_overlap !== void 0) o.allowOverlap = f_allow_overlap;
  if (f_layout_in_cell !== void 0) o.layoutInCell = f_layout_in_cell;
  if (f_width_pt !== void 0) o.widthPt = f_width_pt;
  if (f_height_pt !== void 0) o.heightPt = f_height_pt;
  if (f_rel_width !== void 0) o.relWidth = f_rel_width;
  if (f_rel_height !== void 0) o.relHeight = f_rel_height;
  if (f_lock_aspect !== void 0) o.lockAspect = f_lock_aspect;
  if (f_rotation !== void 0) o.rotation = f_rotation;
  return o;
}
function writeRecolorArg(w, v, t) {
  void t;
  switch (v.t) {
    case "preset":
      w.u32(0);
      w.utf16(v.v);
      break;
    case "color":
      w.u32(1);
      writePicColor(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of RecolorArg`);
  }
}
function readRecolorArg(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "preset", v: r.utf16() };
      break;
    case 1:
      out = Object.assign(readPicColor(r, t), { t: "color" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of RecolorArg`);
  }
  return out;
}
function writeOleArg(w, v, t) {
  void t;
  w.utf16(v.progId);
  w.bytes(v.data);
  w.utf16(v.ext);
  w.f64(v.widthTwips);
  w.f64(v.heightTwips);
}
function readOleArg(r, t) {
  void t;
  const f_prog_id = r.utf16();
  const f_data = r.bytes();
  const f_ext = r.utf16();
  const f_width_twips = r.f64();
  const f_height_twips = r.f64();
  const o = { progId: f_prog_id, data: f_data, ext: f_ext, widthTwips: f_width_twips, heightTwips: f_height_twips };
  return o;
}
function writeAdjustArg(w, v, t) {
  void t;
  w.bitmap([v.sharpen !== void 0, v.bright !== void 0, v.contrast !== void 0, v.saturation !== void 0, v.temperature !== void 0]);
  if (v.sharpen !== void 0) {
    w.f64(v.sharpen);
  }
  if (v.bright !== void 0) {
    w.f64(v.bright);
  }
  if (v.contrast !== void 0) {
    w.f64(v.contrast);
  }
  if (v.saturation !== void 0) {
    w.f64(v.saturation);
  }
  if (v.temperature !== void 0) {
    w.f64(v.temperature);
  }
}
function readAdjustArg(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_sharpen;
  if (bitAt(bm, 0)) f_sharpen = r.f64();
  let f_bright;
  if (bitAt(bm, 1)) f_bright = r.f64();
  let f_contrast;
  if (bitAt(bm, 2)) f_contrast = r.f64();
  let f_saturation;
  if (bitAt(bm, 3)) f_saturation = r.f64();
  let f_temperature;
  if (bitAt(bm, 4)) f_temperature = r.f64();
  const o = {};
  if (f_sharpen !== void 0) o.sharpen = f_sharpen;
  if (f_bright !== void 0) o.bright = f_bright;
  if (f_contrast !== void 0) o.contrast = f_contrast;
  if (f_saturation !== void 0) o.saturation = f_saturation;
  if (f_temperature !== void 0) o.temperature = f_temperature;
  return o;
}
function writePageFillInputGradientOne(w, v, t) {
  void t;
  w.utf16(v.color);
  w.f64(v.degree);
  writeGradientStyle(w, v.style, t);
  w.f64(v.variant);
}
function readPageFillInputGradientOne(r, t) {
  void t;
  const f_color = r.utf16();
  const f_degree = r.f64();
  const f_style = readGradientStyle(r, t);
  const f_variant = r.f64();
  const o = { color: f_color, degree: f_degree, style: f_style, variant: f_variant };
  return o;
}
function writePageFillInputGradientTwo(w, v, t) {
  void t;
  w.utf16(v.color);
  w.utf16(v.color2);
  writeGradientStyle(w, v.style, t);
  w.f64(v.variant);
}
function readPageFillInputGradientTwo(r, t) {
  void t;
  const f_color = r.utf16();
  const f_color2 = r.utf16();
  const f_style = readGradientStyle(r, t);
  const f_variant = r.f64();
  const o = { color: f_color, color2: f_color2, style: f_style, variant: f_variant };
  return o;
}
function writePageFillInputGradientPreset(w, v, t) {
  void t;
  w.utf16(v.preset);
  writeGradientStyle(w, v.style, t);
  w.f64(v.variant);
}
function readPageFillInputGradientPreset(r, t) {
  void t;
  const f_preset = r.utf16();
  const f_style = readGradientStyle(r, t);
  const f_variant = r.f64();
  const o = { preset: f_preset, style: f_style, variant: f_variant };
  return o;
}
function writePageFillInputPattern(w, v, t) {
  void t;
  w.utf16(v.pattern);
  w.utf16(v.color);
  w.utf16(v.background);
}
function readPageFillInputPattern(r, t) {
  void t;
  const f_pattern = r.utf16();
  const f_color = r.utf16();
  const f_background = r.utf16();
  const o = { pattern: f_pattern, color: f_color, background: f_background };
  return o;
}
function writePageFillInputPicture(w, v, t) {
  void t;
  w.bitmap([!!v.texture]);
  w.bytes(v.data);
  w.utf16(v.ext);
  w.utf16(v.name);
}
function readPageFillInputPicture(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_texture = bitAt(bm, 0);
  const f_data = r.bytes();
  const f_ext = r.utf16();
  const f_name = r.utf16();
  const o = { texture: f_texture, data: f_data, ext: f_ext, name: f_name };
  return o;
}
function writePageFillInput(w, v, t) {
  void t;
  switch (v.t) {
    case "gradientOne":
      w.u32(0);
      writePageFillInputGradientOne(w, v, t);
      break;
    case "gradientTwo":
      w.u32(1);
      writePageFillInputGradientTwo(w, v, t);
      break;
    case "gradientPreset":
      w.u32(2);
      writePageFillInputGradientPreset(w, v, t);
      break;
    case "pattern":
      w.u32(3);
      writePageFillInputPattern(w, v, t);
      break;
    case "picture":
      w.u32(4);
      writePageFillInputPicture(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of PageFillInput`);
  }
}
function readPageFillInput(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPageFillInputGradientOne(r, t), { t: "gradientOne" });
      break;
    case 1:
      out = Object.assign(readPageFillInputGradientTwo(r, t), { t: "gradientTwo" });
      break;
    case 2:
      out = Object.assign(readPageFillInputGradientPreset(r, t), { t: "gradientPreset" });
      break;
    case 3:
      out = Object.assign(readPageFillInputPattern(r, t), { t: "pattern" });
      break;
    case 4:
      out = Object.assign(readPageFillInputPicture(r, t), { t: "picture" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of PageFillInput`);
  }
  return out;
}
function writeWatermarkArgText(w, v, t) {
  void t;
  w.bitmap([v.measuredBox !== void 0]);
  writeWatermarkTextSpec(w, v.spec, t);
  if (v.measuredBox !== void 0) {
    writeWatermarkBox(w, v.measuredBox, t);
  }
}
function readWatermarkArgText(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_spec = readWatermarkTextSpec(r, t);
  let f_measured_box;
  if (bitAt(bm, 0)) f_measured_box = readWatermarkBox(r, t);
  const o = { spec: f_spec };
  if (f_measured_box !== void 0) o.measuredBox = f_measured_box;
  return o;
}
function writeWatermarkArgPicture(w, v, t) {
  void t;
  w.bitmap([v.pixelInfo !== void 0]);
  writeWatermarkPictureSpec(w, v.spec, t);
  if (v.pixelInfo !== void 0) {
    w.len(v.pixelInfo.length);
    for (const e0 of v.pixelInfo) {
      w.f64(e0);
    }
  }
}
function readWatermarkArgPicture(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_spec = readWatermarkPictureSpec(r, t);
  let f_pixel_info;
  if (bitAt(bm, 0)) f_pixel_info = r.list(64, () => r.f64());
  const o = { spec: f_spec };
  if (f_pixel_info !== void 0) o.pixelInfo = f_pixel_info;
  return o;
}
function writeWatermarkArg(w, v, t) {
  void t;
  switch (v.t) {
    case "gallery":
      w.u32(0);
      w.utf16(v.v);
      break;
    case "text":
      w.u32(1);
      writeWatermarkArgText(w, v, t);
      break;
    case "picture":
      w.u32(2);
      writeWatermarkArgPicture(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of WatermarkArg`);
  }
}
function readWatermarkArg(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "gallery", v: r.utf16() };
      break;
    case 1:
      out = Object.assign(readWatermarkArgText(r, t), { t: "text" });
      break;
    case 2:
      out = Object.assign(readWatermarkArgPicture(r, t), { t: "picture" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of WatermarkArg`);
  }
  return out;
}
function writeHyphenationPatch(w, v, t) {
  void t;
  w.bitmap([v.auto !== void 0, v.caps !== void 0, v.zoneTwips !== void 0, v.limit !== void 0]);
  if (v.auto !== void 0) {
    w.bool(v.auto);
  }
  if (v.caps !== void 0) {
    w.bool(v.caps);
  }
  if (v.zoneTwips !== void 0) {
    w.f64(v.zoneTwips);
  }
  if (v.limit !== void 0) {
    w.f64(v.limit);
  }
}
function readHyphenationPatch(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_auto;
  if (bitAt(bm, 0)) f_auto = r.bool();
  let f_caps;
  if (bitAt(bm, 1)) f_caps = r.bool();
  let f_zone_twips;
  if (bitAt(bm, 2)) f_zone_twips = r.f64();
  let f_limit;
  if (bitAt(bm, 3)) f_limit = r.f64();
  const o = {};
  if (f_auto !== void 0) o.auto = f_auto;
  if (f_caps !== void 0) o.caps = f_caps;
  if (f_zone_twips !== void 0) o.zoneTwips = f_zone_twips;
  if (f_limit !== void 0) o.limit = f_limit;
  return o;
}
var PASTE_MODE_TAGS = ["keep", "merge", "text", "picture", "default"];
var PASTE_MODE_INDEX = new Map(PASTE_MODE_TAGS.map((s, i) => [s, i]));
function writePasteMode(w, v, t) {
  void t;
  w.u32(tagIndex("PasteMode", PASTE_MODE_INDEX, v));
}
function readPasteMode(r, t) {
  void t;
  return PASTE_MODE_TAGS[r.tag("PasteMode", PASTE_MODE_TAGS.length)];
}
function writePasteLayoutIn(w, v, t) {
  void t;
  w.bitmap([v.contentWidthTwips !== void 0]);
  if (v.contentWidthTwips !== void 0) {
    w.f64(v.contentWidthTwips);
  }
}
function readPasteLayoutIn(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_content_width_twips;
  if (bitAt(bm, 0)) f_content_width_twips = r.f64();
  const o = {};
  if (f_content_width_twips !== void 0) o.contentWidthTwips = f_content_width_twips;
  return o;
}
var RICH_PICK_TAGS = ["withRich", "none"];
var RICH_PICK_INDEX = new Map(RICH_PICK_TAGS.map((s, i) => [s, i]));
function writeRichPick(w, v, t) {
  void t;
  w.u32(tagIndex("RichPick", RICH_PICK_INDEX, v));
}
function readRichPick(r, t) {
  void t;
  return RICH_PICK_TAGS[r.tag("RichPick", RICH_PICK_TAGS.length)];
}
var LIST_PASTE_MODE_TAGS = ["continue", "new", "merge", "noMerge"];
var LIST_PASTE_MODE_INDEX = new Map(LIST_PASTE_MODE_TAGS.map((s, i) => [s, i]));
function writeListPasteMode(w, v, t) {
  void t;
  w.u32(tagIndex("ListPasteMode", LIST_PASTE_MODE_INDEX, v));
}
function readListPasteMode(r, t) {
  void t;
  return LIST_PASTE_MODE_TAGS[r.tag("ListPasteMode", LIST_PASTE_MODE_TAGS.length)];
}
var CELLS_PASTE_MODE_TAGS = ["overwrite", "rows", "nest", "text"];
var CELLS_PASTE_MODE_INDEX = new Map(CELLS_PASTE_MODE_TAGS.map((s, i) => [s, i]));
function writeCellsPasteMode(w, v, t) {
  void t;
  w.u32(tagIndex("CellsPasteMode", CELLS_PASTE_MODE_INDEX, v));
}
function readCellsPasteMode(r, t) {
  void t;
  return CELLS_PASTE_MODE_TAGS[r.tag("CellsPasteMode", CELLS_PASTE_MODE_TAGS.length)];
}
var PASTE_SPECIAL_FORMAT_TAGS = ["rtf", "text", "picture", "html", "unicode", "image"];
var PASTE_SPECIAL_FORMAT_INDEX = new Map(PASTE_SPECIAL_FORMAT_TAGS.map((s, i) => [s, i]));
function writePasteSpecialFormat(w, v, t) {
  void t;
  w.u32(tagIndex("PasteSpecialFormat", PASTE_SPECIAL_FORMAT_INDEX, v));
}
function readPasteSpecialFormat(r, t) {
  void t;
  return PASTE_SPECIAL_FORMAT_TAGS[r.tag("PasteSpecialFormat", PASTE_SPECIAL_FORMAT_TAGS.length)];
}
function writePasteDefaults(w, v, t) {
  void t;
  writePasteMode(w, v.within, t);
  writePasteMode(w, v.between, t);
  writePasteMode(w, v.other, t);
}
function readPasteDefaults(r, t) {
  void t;
  const f_within = readPasteMode(r, t);
  const f_between = readPasteMode(r, t);
  const f_other = readPasteMode(r, t);
  const o = { within: f_within, between: f_between, other: f_other };
  return o;
}
function writeFindQuery(w, v, t) {
  void t;
  w.bitmap([!!v.matchCase, !!v.wholeWord, !!v.wildcards, !!v.soundsLike, !!v.allForms, !!v.prefix, !!v.suffix, !!v.ignorePunct, !!v.ignoreSpace, v.format !== void 0]);
  w.utf16(v.text);
  if (v.format !== void 0) {
    writeFindFormat(w, v.format, t);
  }
}
function readFindQuery(r, t) {
  void t;
  const bm = r.bitmap(10);
  const f_text = r.utf16();
  const f_match_case = bitAt(bm, 0);
  const f_whole_word = bitAt(bm, 1);
  const f_wildcards = bitAt(bm, 2);
  const f_sounds_like = bitAt(bm, 3);
  const f_all_forms = bitAt(bm, 4);
  const f_prefix = bitAt(bm, 5);
  const f_suffix = bitAt(bm, 6);
  const f_ignore_punct = bitAt(bm, 7);
  const f_ignore_space = bitAt(bm, 8);
  let f_format;
  if (bitAt(bm, 9)) f_format = readFindFormat(r, t);
  const o = { text: f_text, matchCase: f_match_case, wholeWord: f_whole_word, wildcards: f_wildcards, soundsLike: f_sounds_like, allForms: f_all_forms, prefix: f_prefix, suffix: f_suffix, ignorePunct: f_ignore_punct, ignoreSpace: f_ignore_space };
  if (f_format !== void 0) o.format = f_format;
  return o;
}
var DIRECTION_TAGS = ["down", "up", "all"];
var DIRECTION_INDEX = new Map(DIRECTION_TAGS.map((s, i) => [s, i]));
function writeDirection(w, v, t) {
  void t;
  w.u32(tagIndex("Direction", DIRECTION_INDEX, v));
}
function readDirection(r, t) {
  void t;
  return DIRECTION_TAGS[r.tag("Direction", DIRECTION_TAGS.length)];
}
function writeFindFormat(w, v, t) {
  void t;
  w.bitmap([v.bold !== void 0, v.italic !== void 0, v.underline !== void 0, v.strike !== void 0, v.doubleStrike !== void 0, v.allCaps !== void 0, v.smallCaps !== void 0, v.hidden !== void 0, v.vertAlign !== void 0, v.font !== void 0, v.sizePt !== void 0, v.color !== void 0, v.highlight !== void 0, v.charStyle !== void 0, v.paraStyle !== void 0]);
  if (v.bold !== void 0) {
    w.bool(v.bold);
  }
  if (v.italic !== void 0) {
    w.bool(v.italic);
  }
  if (v.underline !== void 0) {
    w.bool(v.underline);
  }
  if (v.strike !== void 0) {
    w.bool(v.strike);
  }
  if (v.doubleStrike !== void 0) {
    w.bool(v.doubleStrike);
  }
  if (v.allCaps !== void 0) {
    w.bool(v.allCaps);
  }
  if (v.smallCaps !== void 0) {
    w.bool(v.smallCaps);
  }
  if (v.hidden !== void 0) {
    w.bool(v.hidden);
  }
  if (v.vertAlign !== void 0) {
    writeOptUtf16(w, v.vertAlign, t);
  }
  if (v.font !== void 0) {
    w.utf16(v.font);
  }
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
  if (v.highlight !== void 0) {
    w.bool(v.highlight);
  }
  if (v.charStyle !== void 0) {
    w.utf16(v.charStyle);
  }
  if (v.paraStyle !== void 0) {
    w.utf16(v.paraStyle);
  }
}
function readFindFormat(r, t) {
  void t;
  const bm = r.bitmap(15);
  let f_bold;
  if (bitAt(bm, 0)) f_bold = r.bool();
  let f_italic;
  if (bitAt(bm, 1)) f_italic = r.bool();
  let f_underline;
  if (bitAt(bm, 2)) f_underline = r.bool();
  let f_strike;
  if (bitAt(bm, 3)) f_strike = r.bool();
  let f_double_strike;
  if (bitAt(bm, 4)) f_double_strike = r.bool();
  let f_all_caps;
  if (bitAt(bm, 5)) f_all_caps = r.bool();
  let f_small_caps;
  if (bitAt(bm, 6)) f_small_caps = r.bool();
  let f_hidden;
  if (bitAt(bm, 7)) f_hidden = r.bool();
  let f_vert_align;
  if (bitAt(bm, 8)) f_vert_align = readOptUtf16(r, t);
  let f_font;
  if (bitAt(bm, 9)) f_font = r.utf16();
  let f_size_pt;
  if (bitAt(bm, 10)) f_size_pt = r.f64();
  let f_color;
  if (bitAt(bm, 11)) f_color = r.utf16();
  let f_highlight;
  if (bitAt(bm, 12)) f_highlight = r.bool();
  let f_char_style;
  if (bitAt(bm, 13)) f_char_style = r.utf16();
  let f_para_style;
  if (bitAt(bm, 14)) f_para_style = r.utf16();
  const o = {};
  if (f_bold !== void 0) o.bold = f_bold;
  if (f_italic !== void 0) o.italic = f_italic;
  if (f_underline !== void 0) o.underline = f_underline;
  if (f_strike !== void 0) o.strike = f_strike;
  if (f_double_strike !== void 0) o.doubleStrike = f_double_strike;
  if (f_all_caps !== void 0) o.allCaps = f_all_caps;
  if (f_small_caps !== void 0) o.smallCaps = f_small_caps;
  if (f_hidden !== void 0) o.hidden = f_hidden;
  if (f_vert_align !== void 0) o.vertAlign = f_vert_align;
  if (f_font !== void 0) o.font = f_font;
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  if (f_color !== void 0) o.color = f_color;
  if (f_highlight !== void 0) o.highlight = f_highlight;
  if (f_char_style !== void 0) o.charStyle = f_char_style;
  if (f_para_style !== void 0) o.paraStyle = f_para_style;
  return o;
}
var WITHIN_TAGS = ["document", "selection"];
var WITHIN_INDEX = new Map(WITHIN_TAGS.map((s, i) => [s, i]));
function writeWithin(w, v, t) {
  void t;
  w.u32(tagIndex("Within", WITHIN_INDEX, v));
}
function readWithin(r, t) {
  void t;
  return WITHIN_TAGS[r.tag("Within", WITHIN_TAGS.length)];
}
var GO_TO_WHAT_TAGS = ["page", "section", "line", "bookmark", "comment", "footnote", "endnote", "field", "table", "graphic", "equation", "object", "heading"];
var GO_TO_WHAT_INDEX = new Map(GO_TO_WHAT_TAGS.map((s, i) => [s, i]));
function writeGoToWhat(w, v, t) {
  void t;
  w.u32(tagIndex("GoToWhat", GO_TO_WHAT_INDEX, v));
}
function readGoToWhat(r, t) {
  void t;
  return GO_TO_WHAT_TAGS[r.tag("GoToWhat", GO_TO_WHAT_TAGS.length)];
}
function writeDocRange(w, v, t) {
  void t;
  writeDocPosition(w, v.start, t);
  writeDocPosition(w, v.end, t);
}
function readDocRange(r, t) {
  void t;
  const f_start = readDocPosition(r, t);
  const f_end = readDocPosition(r, t);
  const o = { start: f_start, end: f_end };
  return o;
}
var HEADING_WHERE_TAGS = ["before", "after", "sub"];
var HEADING_WHERE_INDEX = new Map(HEADING_WHERE_TAGS.map((s, i) => [s, i]));
function writeHeadingWhere(w, v, t) {
  void t;
  w.u32(tagIndex("HeadingWhere", HEADING_WHERE_INDEX, v));
}
function readHeadingWhere(r, t) {
  void t;
  return HEADING_WHERE_TAGS[r.tag("HeadingWhere", HEADING_WHERE_TAGS.length)];
}
function writeFindOptions(w, v, t) {
  void t;
  w.bitmap([!!v.matchCase, !!v.wholeWord]);
}
function readFindOptions(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_match_case = bitAt(bm, 0);
  const f_whole_word = bitAt(bm, 1);
  const o = { matchCase: f_match_case, wholeWord: f_whole_word };
  return o;
}
var FIELD_KIND_TAGS = ["page", "numPages", "date"];
var FIELD_KIND_INDEX = new Map(FIELD_KIND_TAGS.map((s, i) => [s, i]));
function writeFieldKind(w, v, t) {
  void t;
  w.u32(tagIndex("FieldKind", FIELD_KIND_INDEX, v));
}
function readFieldKind(r, t) {
  void t;
  return FIELD_KIND_TAGS[r.tag("FieldKind", FIELD_KIND_TAGS.length)];
}
var UI_LANG_TAGS = ["en", "pt", "es"];
var UI_LANG_INDEX = new Map(UI_LANG_TAGS.map((s, i) => [s, i]));
function writeUiLang(w, v, t) {
  void t;
  w.u32(tagIndex("UiLang", UI_LANG_INDEX, v));
}
function readUiLang(r, t) {
  void t;
  return UI_LANG_TAGS[r.tag("UiLang", UI_LANG_TAGS.length)];
}
var DOC_INFO_KIND_TAGS = ["author", "title", "fileName", "filePath"];
var DOC_INFO_KIND_INDEX = new Map(DOC_INFO_KIND_TAGS.map((s, i) => [s, i]));
function writeDocInfoKind(w, v, t) {
  void t;
  w.u32(tagIndex("DocInfoKind", DOC_INFO_KIND_INDEX, v));
}
function readDocInfoKind(r, t) {
  void t;
  return DOC_INFO_KIND_TAGS[r.tag("DocInfoKind", DOC_INFO_KIND_TAGS.length)];
}
var FIELD_SCOPE_SEL_TAGS = ["selection", "all"];
var FIELD_SCOPE_SEL_INDEX = new Map(FIELD_SCOPE_SEL_TAGS.map((s, i) => [s, i]));
function writeFieldScopeSel(w, v, t) {
  void t;
  w.u32(tagIndex("FieldScopeSel", FIELD_SCOPE_SEL_INDEX, v));
}
function readFieldScopeSel(r, t) {
  void t;
  return FIELD_SCOPE_SEL_TAGS[r.tag("FieldScopeSel", FIELD_SCOPE_SEL_TAGS.length)];
}
var TOC_MODE_TAGS = ["pages", "all"];
var TOC_MODE_INDEX = new Map(TOC_MODE_TAGS.map((s, i) => [s, i]));
function writeTocMode(w, v, t) {
  void t;
  w.u32(tagIndex("TocMode", TOC_MODE_INDEX, v));
}
function readTocMode(r, t) {
  void t;
  return TOC_MODE_TAGS[r.tag("TocMode", TOC_MODE_TAGS.length)];
}
function writeCrossRefOptions(w, v, t) {
  void t;
  w.bitmap([v.label !== void 0, v.hyperlink !== void 0, v.position !== void 0, v.separator !== void 0]);
  writeCrossRefType(w, v.ty, t);
  if (v.label !== void 0) {
    w.utf16(v.label);
  }
  w.utf16(v.item);
  writeCrossRefKind(w, v.kind, t);
  if (v.hyperlink !== void 0) {
    w.bool(v.hyperlink);
  }
  if (v.position !== void 0) {
    w.bool(v.position);
  }
  if (v.separator !== void 0) {
    w.utf16(v.separator);
  }
}
function readCrossRefOptions(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_ty = readCrossRefType(r, t);
  let f_label;
  if (bitAt(bm, 0)) f_label = r.utf16();
  const f_item = r.utf16();
  const f_kind = readCrossRefKind(r, t);
  let f_hyperlink;
  if (bitAt(bm, 1)) f_hyperlink = r.bool();
  let f_position;
  if (bitAt(bm, 2)) f_position = r.bool();
  let f_separator;
  if (bitAt(bm, 3)) f_separator = r.utf16();
  const o = { ty: f_ty, item: f_item, kind: f_kind };
  if (f_label !== void 0) o.label = f_label;
  if (f_hyperlink !== void 0) o.hyperlink = f_hyperlink;
  if (f_position !== void 0) o.position = f_position;
  if (f_separator !== void 0) o.separator = f_separator;
  return o;
}
function writeTableOfFiguresOptions(w, v, t) {
  void t;
  w.bitmap([v.includeLabel !== void 0, v.pageNumbers !== void 0, v.rightAlign !== void 0, v.leader !== void 0, v.hyperlinks !== void 0, v.format !== void 0]);
  w.utf16(v.label);
  if (v.includeLabel !== void 0) {
    w.bool(v.includeLabel);
  }
  if (v.pageNumbers !== void 0) {
    w.bool(v.pageNumbers);
  }
  if (v.rightAlign !== void 0) {
    w.bool(v.rightAlign);
  }
  if (v.leader !== void 0) {
    w.utf16(v.leader);
  }
  if (v.hyperlinks !== void 0) {
    w.bool(v.hyperlinks);
  }
  if (v.format !== void 0) {
    writeTofFormat(w, v.format, t);
  }
}
function readTableOfFiguresOptions(r, t) {
  void t;
  const bm = r.bitmap(6);
  const f_label = r.utf16();
  let f_include_label;
  if (bitAt(bm, 0)) f_include_label = r.bool();
  let f_page_numbers;
  if (bitAt(bm, 1)) f_page_numbers = r.bool();
  let f_right_align;
  if (bitAt(bm, 2)) f_right_align = r.bool();
  let f_leader;
  if (bitAt(bm, 3)) f_leader = r.utf16();
  let f_hyperlinks;
  if (bitAt(bm, 4)) f_hyperlinks = r.bool();
  let f_format;
  if (bitAt(bm, 5)) f_format = readTofFormat(r, t);
  const o = { label: f_label };
  if (f_include_label !== void 0) o.includeLabel = f_include_label;
  if (f_page_numbers !== void 0) o.pageNumbers = f_page_numbers;
  if (f_right_align !== void 0) o.rightAlign = f_right_align;
  if (f_leader !== void 0) o.leader = f_leader;
  if (f_hyperlinks !== void 0) o.hyperlinks = f_hyperlinks;
  if (f_format !== void 0) o.format = f_format;
  return o;
}
var TOC_TEMPLATE_ID_TAGS = ["auto1", "auto2", "manual"];
var TOC_TEMPLATE_ID_INDEX = new Map(TOC_TEMPLATE_ID_TAGS.map((s, i) => [s, i]));
function writeTocTemplateId(w, v, t) {
  void t;
  w.u32(tagIndex("TocTemplateId", TOC_TEMPLATE_ID_INDEX, v));
}
function readTocTemplateId(r, t) {
  void t;
  return TOC_TEMPLATE_ID_TAGS[r.tag("TocTemplateId", TOC_TEMPLATE_ID_TAGS.length)];
}
function writeTableOfContentsOptions(w, v, t) {
  void t;
  w.bitmap([v.pageNumbers !== void 0, v.rightAlign !== void 0, v.leader !== void 0, v.hyperlinks !== void 0, v.format !== void 0, v.levels !== void 0, v.useStyles !== void 0, v.styles !== void 0, v.outlineLevels !== void 0, v.fields !== void 0, v.fieldId !== void 0]);
  if (v.pageNumbers !== void 0) {
    w.bool(v.pageNumbers);
  }
  if (v.rightAlign !== void 0) {
    w.bool(v.rightAlign);
  }
  if (v.leader !== void 0) {
    w.utf16(v.leader);
  }
  if (v.hyperlinks !== void 0) {
    w.bool(v.hyperlinks);
  }
  if (v.format !== void 0) {
    writeTocFormat(w, v.format, t);
  }
  if (v.levels !== void 0) {
    w.f64(v.levels);
  }
  if (v.useStyles !== void 0) {
    w.bool(v.useStyles);
  }
  if (v.styles !== void 0) {
    w.len(v.styles.length);
    for (const e0 of v.styles) {
      writeTocStyle(w, e0, t);
    }
  }
  if (v.outlineLevels !== void 0) {
    w.bool(v.outlineLevels);
  }
  if (v.fields !== void 0) {
    w.bool(v.fields);
  }
  if (v.fieldId !== void 0) {
    w.utf16(v.fieldId);
  }
}
function readTableOfContentsOptions(r, t) {
  void t;
  const bm = r.bitmap(11);
  let f_page_numbers;
  if (bitAt(bm, 0)) f_page_numbers = r.bool();
  let f_right_align;
  if (bitAt(bm, 1)) f_right_align = r.bool();
  let f_leader;
  if (bitAt(bm, 2)) f_leader = r.utf16();
  let f_hyperlinks;
  if (bitAt(bm, 3)) f_hyperlinks = r.bool();
  let f_format;
  if (bitAt(bm, 4)) f_format = readTocFormat(r, t);
  let f_levels;
  if (bitAt(bm, 5)) f_levels = r.f64();
  let f_use_styles;
  if (bitAt(bm, 6)) f_use_styles = r.bool();
  let f_styles;
  if (bitAt(bm, 7)) f_styles = r.list(72, () => readTocStyle(r, t));
  let f_outline_levels;
  if (bitAt(bm, 8)) f_outline_levels = r.bool();
  let f_fields;
  if (bitAt(bm, 9)) f_fields = r.bool();
  let f_field_id;
  if (bitAt(bm, 10)) f_field_id = r.utf16();
  const o = {};
  if (f_page_numbers !== void 0) o.pageNumbers = f_page_numbers;
  if (f_right_align !== void 0) o.rightAlign = f_right_align;
  if (f_leader !== void 0) o.leader = f_leader;
  if (f_hyperlinks !== void 0) o.hyperlinks = f_hyperlinks;
  if (f_format !== void 0) o.format = f_format;
  if (f_levels !== void 0) o.levels = f_levels;
  if (f_use_styles !== void 0) o.useStyles = f_use_styles;
  if (f_styles !== void 0) o.styles = f_styles;
  if (f_outline_levels !== void 0) o.outlineLevels = f_outline_levels;
  if (f_fields !== void 0) o.fields = f_fields;
  if (f_field_id !== void 0) o.fieldId = f_field_id;
  return o;
}
function writeTupUtf16CaptionNumbering(w, v, t) {
  void t;
  w.utf16(v.f0);
  writeCaptionNumbering(w, v.f1, t);
}
function readTupUtf16CaptionNumbering(r, t) {
  void t;
  const f_f0 = r.utf16();
  const f_f1 = readCaptionNumbering(r, t);
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeCaptionSettings(w, v, t) {
  void t;
  w.bitmap([v.auto !== void 0]);
  w.len(v.labels.length);
  for (const e0 of v.labels) {
    w.utf16(e0);
  }
  w.len(v.numbering.length);
  for (const e0 of v.numbering) {
    writeTupUtf16CaptionNumbering(w, e0, t);
  }
  if (v.auto !== void 0) {
    writeAutoCaptionCfg(w, v.auto, t);
  }
}
function readCaptionSettings(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_labels = r.list(8, () => r.utf16());
  const f_numbering = r.list(24, () => readTupUtf16CaptionNumbering(r, t));
  let f_auto;
  if (bitAt(bm, 0)) f_auto = readAutoCaptionCfg(r, t);
  const o = { labels: f_labels, numbering: f_numbering };
  if (f_auto !== void 0) o.auto = f_auto;
  return o;
}
function writeCaptionNumbering(w, v, t) {
  void t;
  w.bitmap([v.chapter !== void 0]);
  writeCaptionFormat(w, v.format, t);
  if (v.chapter !== void 0) {
    writeCaptionChapter(w, v.chapter, t);
  }
}
function readCaptionNumbering(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_format = readCaptionFormat(r, t);
  let f_chapter;
  if (bitAt(bm, 0)) f_chapter = readCaptionChapter(r, t);
  const o = { format: f_format };
  if (f_chapter !== void 0) o.chapter = f_chapter;
  return o;
}
var CAPTION_POSITION_TAGS = ["above", "below"];
var CAPTION_POSITION_INDEX = new Map(CAPTION_POSITION_TAGS.map((s, i) => [s, i]));
function writeCaptionPosition(w, v, t) {
  void t;
  w.u32(tagIndex("CaptionPosition", CAPTION_POSITION_INDEX, v));
}
function readCaptionPosition(r, t) {
  void t;
  return CAPTION_POSITION_TAGS[r.tag("CaptionPosition", CAPTION_POSITION_TAGS.length)];
}
function writeCaptionOptions(w, v, t) {
  void t;
  w.bitmap([v.title !== void 0, v.position !== void 0, v.excludeLabel !== void 0, v.numbering !== void 0]);
  w.utf16(v.label);
  if (v.title !== void 0) {
    w.utf16(v.title);
  }
  if (v.position !== void 0) {
    writeCaptionPosition(w, v.position, t);
  }
  if (v.excludeLabel !== void 0) {
    w.bool(v.excludeLabel);
  }
  if (v.numbering !== void 0) {
    writeCaptionNumbering(w, v.numbering, t);
  }
}
function readCaptionOptions(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_label = r.utf16();
  let f_title;
  if (bitAt(bm, 0)) f_title = r.utf16();
  let f_position;
  if (bitAt(bm, 1)) f_position = readCaptionPosition(r, t);
  let f_exclude_label;
  if (bitAt(bm, 2)) f_exclude_label = r.bool();
  let f_numbering;
  if (bitAt(bm, 3)) f_numbering = readCaptionNumbering(r, t);
  const o = { label: f_label };
  if (f_title !== void 0) o.title = f_title;
  if (f_position !== void 0) o.position = f_position;
  if (f_exclude_label !== void 0) o.excludeLabel = f_exclude_label;
  if (f_numbering !== void 0) o.numbering = f_numbering;
  return o;
}
var POLICY_LIST_KIND_TAGS = ["bullet", "decimal"];
var POLICY_LIST_KIND_INDEX = new Map(POLICY_LIST_KIND_TAGS.map((s, i) => [s, i]));
function writePolicyListKind(w, v, t) {
  void t;
  w.u32(tagIndex("PolicyListKind", POLICY_LIST_KIND_INDEX, v));
}
function readPolicyListKind(r, t) {
  void t;
  return POLICY_LIST_KIND_TAGS[r.tag("PolicyListKind", POLICY_LIST_KIND_TAGS.length)];
}
var CHARACTER_FORMAT_TAGS = ["bold", "italic", "underline", "underlineStyles", "strike", "doubleStrike", "superscript", "subscript", "color", "highlight", "link", "caps", "hidden", "charSpacing", "textEffects"];
var CHARACTER_FORMAT_INDEX = new Map(CHARACTER_FORMAT_TAGS.map((s, i) => [s, i]));
function writeCharacterFormat(w, v, t) {
  void t;
  w.u32(tagIndex("CharacterFormat", CHARACTER_FORMAT_INDEX, v));
}
function readCharacterFormat(r, t) {
  void t;
  return CHARACTER_FORMAT_TAGS[r.tag("CharacterFormat", CHARACTER_FORMAT_TAGS.length)];
}
var INDENTATION_TAGS = ["all", "steps", "none"];
var INDENTATION_INDEX = new Map(INDENTATION_TAGS.map((s, i) => [s, i]));
function writeIndentation(w, v, t) {
  void t;
  w.u32(tagIndex("Indentation", INDENTATION_INDEX, v));
}
function readIndentation(r, t) {
  void t;
  return INDENTATION_TAGS[r.tag("Indentation", INDENTATION_TAGS.length)];
}
var FLAG_TAGS = ["font", "fontSize", "alignment", "spacing", "borders", "shading", "tabs", "styleEditing", "formatPainter", "pageSetup", "pageBackground", "headersFooters", "columns", "pageBreaks", "sectionBreaks", "tables", "images", "imageFormatting", "shapes"];
var FLAG_INDEX = new Map(FLAG_TAGS.map((s, i) => [s, i]));
function writeFlag(w, v, t) {
  void t;
  w.u32(tagIndex("Flag", FLAG_INDEX, v));
}
function readFlag(r, t) {
  void t;
  return FLAG_TAGS[r.tag("Flag", FLAG_TAGS.length)];
}
function writeThemeColorRef(w, v, t) {
  void t;
  w.bitmap([v.tint !== void 0, v.shade !== void 0]);
  w.utf16(v.themeColor);
  if (v.tint !== void 0) {
    w.f64(v.tint);
  }
  if (v.shade !== void 0) {
    w.f64(v.shade);
  }
}
function readThemeColorRef(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_theme_color = r.utf16();
  let f_tint;
  if (bitAt(bm, 0)) f_tint = r.f64();
  let f_shade;
  if (bitAt(bm, 1)) f_shade = r.f64();
  const o = { themeColor: f_theme_color };
  if (f_tint !== void 0) o.tint = f_tint;
  if (f_shade !== void 0) o.shade = f_shade;
  return o;
}
function writeFxFill(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0, v.stops !== void 0, v.lin !== void 0, v.path !== void 0]);
  w.utf16(v.type);
  if (v.color !== void 0) {
    writeFxColor(w, v.color, t);
  }
  if (v.stops !== void 0) {
    w.len(v.stops.length);
    for (const e0 of v.stops) {
      writeFxGradStop(w, e0, t);
    }
  }
  if (v.lin !== void 0) {
    writeFxLin(w, v.lin, t);
  }
  if (v.path !== void 0) {
    writeFxPath(w, v.path, t);
  }
}
function readFxFill(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_type = r.utf16();
  let f_color;
  if (bitAt(bm, 0)) f_color = readFxColor(r, t);
  let f_stops;
  if (bitAt(bm, 1)) f_stops = r.list(72, () => readFxGradStop(r, t));
  let f_lin;
  if (bitAt(bm, 2)) f_lin = readFxLin(r, t);
  let f_path;
  if (bitAt(bm, 3)) f_path = readFxPath(r, t);
  const o = { type: f_type };
  if (f_color !== void 0) o.color = f_color;
  if (f_stops !== void 0) o.stops = f_stops;
  if (f_lin !== void 0) o.lin = f_lin;
  if (f_path !== void 0) o.path = f_path;
  return o;
}
function writeFxOutline(w, v, t) {
  void t;
  w.bitmap([v.w !== void 0, v.cap !== void 0, v.cmpd !== void 0, v.algn !== void 0, v.fill !== void 0, v.dash !== void 0, v.join !== void 0, v.miterLim !== void 0]);
  if (v.w !== void 0) {
    w.f64(v.w);
  }
  if (v.cap !== void 0) {
    w.utf16(v.cap);
  }
  if (v.cmpd !== void 0) {
    w.utf16(v.cmpd);
  }
  if (v.algn !== void 0) {
    w.utf16(v.algn);
  }
  if (v.fill !== void 0) {
    writeFxFill(w, v.fill, t);
  }
  if (v.dash !== void 0) {
    w.utf16(v.dash);
  }
  if (v.join !== void 0) {
    w.utf16(v.join);
  }
  if (v.miterLim !== void 0) {
    w.f64(v.miterLim);
  }
}
function readFxOutline(r, t) {
  void t;
  const bm = r.bitmap(8);
  let f_w;
  if (bitAt(bm, 0)) f_w = r.f64();
  let f_cap;
  if (bitAt(bm, 1)) f_cap = r.utf16();
  let f_cmpd;
  if (bitAt(bm, 2)) f_cmpd = r.utf16();
  let f_algn;
  if (bitAt(bm, 3)) f_algn = r.utf16();
  let f_fill;
  if (bitAt(bm, 4)) f_fill = readFxFill(r, t);
  let f_dash;
  if (bitAt(bm, 5)) f_dash = r.utf16();
  let f_join;
  if (bitAt(bm, 6)) f_join = r.utf16();
  let f_miter_lim;
  if (bitAt(bm, 7)) f_miter_lim = r.f64();
  const o = {};
  if (f_w !== void 0) o.w = f_w;
  if (f_cap !== void 0) o.cap = f_cap;
  if (f_cmpd !== void 0) o.cmpd = f_cmpd;
  if (f_algn !== void 0) o.algn = f_algn;
  if (f_fill !== void 0) o.fill = f_fill;
  if (f_dash !== void 0) o.dash = f_dash;
  if (f_join !== void 0) o.join = f_join;
  if (f_miter_lim !== void 0) o.miterLim = f_miter_lim;
  return o;
}
function writeFxShadow(w, v, t) {
  void t;
  w.f64(v.blurRad);
  w.f64(v.dist);
  w.f64(v.dir);
  w.f64(v.sx);
  w.f64(v.sy);
  w.f64(v.kx);
  w.f64(v.ky);
  w.utf16(v.algn);
  writeFxColor(w, v.color, t);
}
function readFxShadow(r, t) {
  void t;
  const f_blur_rad = r.f64();
  const f_dist = r.f64();
  const f_dir = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_kx = r.f64();
  const f_ky = r.f64();
  const f_algn = r.utf16();
  const f_color = readFxColor(r, t);
  const o = { blurRad: f_blur_rad, dist: f_dist, dir: f_dir, sx: f_sx, sy: f_sy, kx: f_kx, ky: f_ky, algn: f_algn, color: f_color };
  return o;
}
function writeFxReflection(w, v, t) {
  void t;
  w.f64(v.blurRad);
  w.f64(v.stA);
  w.f64(v.stPos);
  w.f64(v.endA);
  w.f64(v.endPos);
  w.f64(v.dist);
  w.f64(v.dir);
  w.f64(v.fadeDir);
  w.f64(v.sx);
  w.f64(v.sy);
  w.f64(v.kx);
  w.f64(v.ky);
  w.utf16(v.algn);
}
function readFxReflection(r, t) {
  void t;
  const f_blur_rad = r.f64();
  const f_st_a = r.f64();
  const f_st_pos = r.f64();
  const f_end_a = r.f64();
  const f_end_pos = r.f64();
  const f_dist = r.f64();
  const f_dir = r.f64();
  const f_fade_dir = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_kx = r.f64();
  const f_ky = r.f64();
  const f_algn = r.utf16();
  const o = { blurRad: f_blur_rad, stA: f_st_a, stPos: f_st_pos, endA: f_end_a, endPos: f_end_pos, dist: f_dist, dir: f_dir, fadeDir: f_fade_dir, sx: f_sx, sy: f_sy, kx: f_kx, ky: f_ky, algn: f_algn };
  return o;
}
function writeFxGlow(w, v, t) {
  void t;
  w.f64(v.rad);
  writeFxColor(w, v.color, t);
}
function readFxGlow(r, t) {
  void t;
  const f_rad = r.f64();
  const f_color = readFxColor(r, t);
  const o = { rad: f_rad, color: f_color };
  return o;
}
function writeSpacingArg(w, v, t) {
  void t;
  switch (v.t) {
    case "auto":
      w.u32(0);
      break;
    case "twips":
      w.u32(1);
      w.f64(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of SpacingArg`);
  }
}
function readSpacingArg(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "auto" };
      break;
    case 1:
      out = { t: "twips", v: r.f64() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SpacingArg`);
  }
  return out;
}
function writeStyleFormat(w, v, t) {
  void t;
  writeChUtf16(w, v.fontAscii, t);
  writeChF64(w, v.szHalfPt, t);
  writeChBool(w, v.bold, t);
  writeChBool(w, v.italic, t);
  writeChBool(w, v.underline, t);
  writeChBool(w, v.strike, t);
  writeChBool(w, v.allCaps, t);
  writeChBool(w, v.smallCaps, t);
  writeChUtf16(w, v.color, t);
  writeChF64(w, v.charSpacingTwips, t);
  writeChUtf16(w, v.alignment, t);
  writeChF64(w, v.spaceBeforeTwips, t);
  writeChF64(w, v.spaceAfterTwips, t);
  writeChF64(w, v.lineTwentieths, t);
  writeChF64(w, v.indentLeftTwips, t);
  writeChF64(w, v.indentRightTwips, t);
  writeChF64(w, v.indentFirstLineTwips, t);
}
function readStyleFormat(r, t) {
  void t;
  const f_font_ascii = readChUtf16(r, t);
  const f_sz_half_pt = readChF64(r, t);
  const f_bold = readChBool(r, t);
  const f_italic = readChBool(r, t);
  const f_underline = readChBool(r, t);
  const f_strike = readChBool(r, t);
  const f_all_caps = readChBool(r, t);
  const f_small_caps = readChBool(r, t);
  const f_color = readChUtf16(r, t);
  const f_char_spacing_twips = readChF64(r, t);
  const f_alignment = readChUtf16(r, t);
  const f_space_before_twips = readChF64(r, t);
  const f_space_after_twips = readChF64(r, t);
  const f_line_twentieths = readChF64(r, t);
  const f_indent_left_twips = readChF64(r, t);
  const f_indent_right_twips = readChF64(r, t);
  const f_indent_first_line_twips = readChF64(r, t);
  const o = { fontAscii: f_font_ascii, szHalfPt: f_sz_half_pt, bold: f_bold, italic: f_italic, underline: f_underline, strike: f_strike, allCaps: f_all_caps, smallCaps: f_small_caps, color: f_color, charSpacingTwips: f_char_spacing_twips, alignment: f_alignment, spaceBeforeTwips: f_space_before_twips, spaceAfterTwips: f_space_after_twips, lineTwentieths: f_line_twentieths, indentLeftTwips: f_indent_left_twips, indentRightTwips: f_indent_right_twips, indentFirstLineTwips: f_indent_first_line_twips };
  return o;
}
function writeChUtf16(w, v, t) {
  void t;
  switch (v.t) {
    case "keep":
      w.u32(0);
      break;
    case "null":
      w.u32(1);
      break;
    case "val":
      w.u32(2);
      w.utf16(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ChUtf16`);
  }
}
function readChUtf16(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "keep" };
      break;
    case 1:
      out = { t: "null" };
      break;
    case 2:
      out = { t: "val", v: r.utf16() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ChUtf16`);
  }
  return out;
}
var SORT_TYPE_TAGS = ["text", "number", "date"];
var SORT_TYPE_INDEX = new Map(SORT_TYPE_TAGS.map((s, i) => [s, i]));
function writeSortType(w, v, t) {
  void t;
  w.u32(tagIndex("SortType", SORT_TYPE_INDEX, v));
}
function readSortType(r, t) {
  void t;
  return SORT_TYPE_TAGS[r.tag("SortType", SORT_TYPE_TAGS.length)];
}
function writeSortSeparator(w, v, t) {
  void t;
  switch (v.t) {
    case "tab":
      w.u32(0);
      break;
    case "comma":
      w.u32(1);
      break;
    case "char":
      w.u32(2);
      w.utf16(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of SortSeparator`);
  }
}
function readSortSeparator(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "tab" };
      break;
    case 1:
      out = { t: "comma" };
      break;
    case 2:
      out = { t: "char", v: r.utf16() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SortSeparator`);
  }
  return out;
}
function writeTableTab(w, v, t) {
  void t;
  w.bitmap([v.width !== void 0, v.align !== void 0, v.indentTwips !== void 0, v.wrap !== void 0, v.position !== void 0, v.overlap !== void 0, v.title !== void 0, v.description !== void 0]);
  if (v.width !== void 0) {
    writeOptWidthSpec(w, v.width, t);
  }
  if (v.align !== void 0) {
    w.utf16(v.align);
  }
  if (v.indentTwips !== void 0) {
    w.f64(v.indentTwips);
  }
  if (v.wrap !== void 0) {
    w.utf16(v.wrap);
  }
  if (v.position !== void 0) {
    writeTblpPr(w, v.position, t);
  }
  if (v.overlap !== void 0) {
    w.bool(v.overlap);
  }
  if (v.title !== void 0) {
    w.utf16(v.title);
  }
  if (v.description !== void 0) {
    w.utf16(v.description);
  }
}
function readTableTab(r, t) {
  void t;
  const bm = r.bitmap(8);
  let f_width;
  if (bitAt(bm, 0)) f_width = readOptWidthSpec(r, t);
  let f_align;
  if (bitAt(bm, 1)) f_align = r.utf16();
  let f_indent_twips;
  if (bitAt(bm, 2)) f_indent_twips = r.f64();
  let f_wrap;
  if (bitAt(bm, 3)) f_wrap = r.utf16();
  let f_position;
  if (bitAt(bm, 4)) f_position = readTblpPr(r, t);
  let f_overlap;
  if (bitAt(bm, 5)) f_overlap = r.bool();
  let f_title;
  if (bitAt(bm, 6)) f_title = r.utf16();
  let f_description;
  if (bitAt(bm, 7)) f_description = r.utf16();
  const o = {};
  if (f_width !== void 0) o.width = f_width;
  if (f_align !== void 0) o.align = f_align;
  if (f_indent_twips !== void 0) o.indentTwips = f_indent_twips;
  if (f_wrap !== void 0) o.wrap = f_wrap;
  if (f_position !== void 0) o.position = f_position;
  if (f_overlap !== void 0) o.overlap = f_overlap;
  if (f_title !== void 0) o.title = f_title;
  if (f_description !== void 0) o.description = f_description;
  return o;
}
function writeRowTab(w, v, t) {
  void t;
  w.bitmap([v.height !== void 0, v.allowBreak !== void 0, v.header !== void 0]);
  if (v.height !== void 0) {
    writeOptTupF64Utf16(w, v.height, t);
  }
  if (v.allowBreak !== void 0) {
    w.bool(v.allowBreak);
  }
  if (v.header !== void 0) {
    w.bool(v.header);
  }
}
function readRowTab(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_height;
  if (bitAt(bm, 0)) f_height = readOptTupF64Utf16(r, t);
  let f_allow_break;
  if (bitAt(bm, 1)) f_allow_break = r.bool();
  let f_header;
  if (bitAt(bm, 2)) f_header = r.bool();
  const o = {};
  if (f_height !== void 0) o.height = f_height;
  if (f_allow_break !== void 0) o.allowBreak = f_allow_break;
  if (f_header !== void 0) o.header = f_header;
  return o;
}
function writeWidthSpec(w, v, t) {
  void t;
  w.f64(v.w);
  w.utf16(v.type);
}
function readWidthSpec(r, t) {
  void t;
  const f_w = r.f64();
  const f_type = r.utf16();
  const o = { w: f_w, type: f_type };
  return o;
}
function writeOptMarginsIn(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeMarginsIn(w, v.value, t);
  }
}
function readOptMarginsIn(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readMarginsIn(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeCellTab(w, v, t) {
  void t;
  w.bitmap([v.width !== void 0, v.vAlign !== void 0, v.margins !== void 0, v.wrap !== void 0, v.fitText !== void 0]);
  if (v.width !== void 0) {
    writeOptWidthSpec(w, v.width, t);
  }
  if (v.vAlign !== void 0) {
    w.utf16(v.vAlign);
  }
  if (v.margins !== void 0) {
    writeOptMarginsIn(w, v.margins, t);
  }
  if (v.wrap !== void 0) {
    w.bool(v.wrap);
  }
  if (v.fitText !== void 0) {
    w.bool(v.fitText);
  }
}
function readCellTab(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_width;
  if (bitAt(bm, 0)) f_width = readOptWidthSpec(r, t);
  let f_v_align;
  if (bitAt(bm, 1)) f_v_align = r.utf16();
  let f_margins;
  if (bitAt(bm, 2)) f_margins = readOptMarginsIn(r, t);
  let f_wrap;
  if (bitAt(bm, 3)) f_wrap = r.bool();
  let f_fit_text;
  if (bitAt(bm, 4)) f_fit_text = r.bool();
  const o = {};
  if (f_width !== void 0) o.width = f_width;
  if (f_v_align !== void 0) o.vAlign = f_v_align;
  if (f_margins !== void 0) o.margins = f_margins;
  if (f_wrap !== void 0) o.wrap = f_wrap;
  if (f_fit_text !== void 0) o.fitText = f_fit_text;
  return o;
}
var ORIENTATION_TAGS = ["portrait", "landscape"];
var ORIENTATION_INDEX = new Map(ORIENTATION_TAGS.map((s, i) => [s, i]));
function writeOrientation(w, v, t) {
  void t;
  w.u32(tagIndex("Orientation", ORIENTATION_INDEX, v));
}
function readOrientation(r, t) {
  void t;
  return ORIENTATION_TAGS[r.tag("Orientation", ORIENTATION_TAGS.length)];
}
var PAGE_SIZE_TAGS = ["a4", "letter"];
var PAGE_SIZE_INDEX = new Map(PAGE_SIZE_TAGS.map((s, i) => [s, i]));
function writePageSize(w, v, t) {
  void t;
  w.u32(tagIndex("PageSize", PAGE_SIZE_INDEX, v));
}
function readPageSize(r, t) {
  void t;
  return PAGE_SIZE_TAGS[r.tag("PageSize", PAGE_SIZE_TAGS.length)];
}
var MARGIN_PRESET_TAGS = ["normal", "narrow", "wide"];
var MARGIN_PRESET_INDEX = new Map(MARGIN_PRESET_TAGS.map((s, i) => [s, i]));
function writeMarginPreset(w, v, t) {
  void t;
  w.u32(tagIndex("MarginPreset", MARGIN_PRESET_INDEX, v));
}
function readMarginPreset(r, t) {
  void t;
  return MARGIN_PRESET_TAGS[r.tag("MarginPreset", MARGIN_PRESET_TAGS.length)];
}
var COLUMN_PRESET_TAGS = ["one", "two", "three", "left", "right"];
var COLUMN_PRESET_INDEX = new Map(COLUMN_PRESET_TAGS.map((s, i) => [s, i]));
function writeColumnPreset(w, v, t) {
  void t;
  w.u32(tagIndex("ColumnPreset", COLUMN_PRESET_INDEX, v));
}
function readColumnPreset(r, t) {
  void t;
  return COLUMN_PRESET_TAGS[r.tag("ColumnPreset", COLUMN_PRESET_TAGS.length)];
}
function writeColumnSpec(w, v, t) {
  void t;
  w.bitmap([v.spaceTwips !== void 0, v.widths !== void 0, !!v.sep]);
  w.f64(v.count);
  if (v.spaceTwips !== void 0) {
    w.f64(v.spaceTwips);
  }
  if (v.widths !== void 0) {
    w.len(v.widths.length);
    for (const e0 of v.widths) {
      writeTupF64F64(w, e0, t);
    }
  }
}
function readColumnSpec(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_count = r.f64();
  let f_space_twips;
  if (bitAt(bm, 0)) f_space_twips = r.f64();
  let f_widths;
  if (bitAt(bm, 1)) f_widths = r.list(128, () => readTupF64F64(r, t));
  const f_sep = bitAt(bm, 2);
  const o = { count: f_count, sep: f_sep };
  if (f_space_twips !== void 0) o.spaceTwips = f_space_twips;
  if (f_widths !== void 0) o.widths = f_widths;
  return o;
}
var LINE_RESTART_TAGS = ["page", "section", "continuous"];
var LINE_RESTART_INDEX = new Map(LINE_RESTART_TAGS.map((s, i) => [s, i]));
function writeLineRestart(w, v, t) {
  void t;
  w.u32(tagIndex("LineRestart", LINE_RESTART_INDEX, v));
}
function readLineRestart(r, t) {
  void t;
  return LINE_RESTART_TAGS[r.tag("LineRestart", LINE_RESTART_TAGS.length)];
}
var BALLOONS_TAGS = ["revisions", "inline", "mixed"];
var BALLOONS_INDEX = new Map(BALLOONS_TAGS.map((s, i) => [s, i]));
function writeBalloons(w, v, t) {
  void t;
  w.u32(tagIndex("Balloons", BALLOONS_INDEX, v));
}
function readBalloons(r, t) {
  void t;
  return BALLOONS_TAGS[r.tag("Balloons", BALLOONS_TAGS.length)];
}
function writeTupF64Bool(w, v, t) {
  void t;
  w.bitmap([!!v.f1]);
  w.f64(v.f0);
}
function readTupF64Bool(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = r.f64();
  const f_f1 = bitAt(bm, 0);
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeTupUtf16OptFillRect(w, v, t) {
  void t;
  w.bitmap([v.f1 !== void 0]);
  w.utf16(v.f0);
  if (v.f1 !== void 0) {
    writeFillRect(w, v.f1, t);
  }
}
function readTupUtf16OptFillRect(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = r.utf16();
  let f_f1;
  if (bitAt(bm, 0)) f_f1 = readFillRect(r, t);
  const o = { f0: f_f0 };
  if (f_f1 !== void 0) o.f1 = f_f1;
  return o;
}
function writeGradientFill(w, v, t) {
  void t;
  w.bitmap([v.lin !== void 0, v.path !== void 0, v.rotWithShape !== void 0, v.flip !== void 0, !!v.tileRect]);
  w.len(v.stops.length);
  for (const e0 of v.stops) {
    writeGradientStop(w, e0, t);
  }
  if (v.lin !== void 0) {
    writeTupF64Bool(w, v.lin, t);
  }
  if (v.path !== void 0) {
    writeTupUtf16OptFillRect(w, v.path, t);
  }
  if (v.rotWithShape !== void 0) {
    w.bool(v.rotWithShape);
  }
  if (v.flip !== void 0) {
    w.utf16(v.flip);
  }
}
function readGradientFill(r, t) {
  void t;
  const bm = r.bitmap(5);
  const f_stops = r.list(88, () => readGradientStop(r, t));
  let f_lin;
  if (bitAt(bm, 0)) f_lin = readTupF64Bool(r, t);
  let f_path;
  if (bitAt(bm, 1)) f_path = readTupUtf16OptFillRect(r, t);
  let f_rot_with_shape;
  if (bitAt(bm, 2)) f_rot_with_shape = r.bool();
  let f_flip;
  if (bitAt(bm, 3)) f_flip = r.utf16();
  const f_tile_rect = bitAt(bm, 4);
  const o = { stops: f_stops, tileRect: f_tile_rect };
  if (f_lin !== void 0) o.lin = f_lin;
  if (f_path !== void 0) o.path = f_path;
  if (f_rot_with_shape !== void 0) o.rotWithShape = f_rot_with_shape;
  if (f_flip !== void 0) o.flip = f_flip;
  return o;
}
function writeFillTile(w, v, t) {
  void t;
  w.f64(v.tx);
  w.f64(v.ty);
  w.f64(v.sx);
  w.f64(v.sy);
  w.utf16(v.flip);
  w.utf16(v.algn);
}
function readFillTile(r, t) {
  void t;
  const f_tx = r.f64();
  const f_ty = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_flip = r.utf16();
  const f_algn = r.utf16();
  const o = { tx: f_tx, ty: f_ty, sx: f_sx, sy: f_sy, flip: f_flip, algn: f_algn };
  return o;
}
function writePicLine(w, v, t) {
  void t;
  w.bitmap([v.w !== void 0, v.cap !== void 0, v.cmpd !== void 0, v.algn !== void 0, v.fill !== void 0, v.fillRaw !== void 0, v.dash !== void 0, v.join !== void 0, v.miterLim !== void 0, v.tailRaw !== void 0]);
  if (v.w !== void 0) {
    w.f64(v.w);
  }
  if (v.cap !== void 0) {
    w.utf16(v.cap);
  }
  if (v.cmpd !== void 0) {
    w.utf16(v.cmpd);
  }
  if (v.algn !== void 0) {
    w.utf16(v.algn);
  }
  if (v.fill !== void 0) {
    writeNullablePicColor(w, v.fill, t);
  }
  if (v.fillRaw !== void 0) {
    w.utf16(v.fillRaw);
  }
  if (v.dash !== void 0) {
    w.utf16(v.dash);
  }
  if (v.join !== void 0) {
    w.utf16(v.join);
  }
  if (v.miterLim !== void 0) {
    w.f64(v.miterLim);
  }
  if (v.tailRaw !== void 0) {
    w.utf16(v.tailRaw);
  }
}
function readPicLine(r, t) {
  void t;
  const bm = r.bitmap(10);
  let f_w;
  if (bitAt(bm, 0)) f_w = r.f64();
  let f_cap;
  if (bitAt(bm, 1)) f_cap = r.utf16();
  let f_cmpd;
  if (bitAt(bm, 2)) f_cmpd = r.utf16();
  let f_algn;
  if (bitAt(bm, 3)) f_algn = r.utf16();
  let f_fill;
  if (bitAt(bm, 4)) f_fill = readNullablePicColor(r, t);
  let f_fill_raw;
  if (bitAt(bm, 5)) f_fill_raw = r.utf16();
  let f_dash;
  if (bitAt(bm, 6)) f_dash = r.utf16();
  let f_join;
  if (bitAt(bm, 7)) f_join = r.utf16();
  let f_miter_lim;
  if (bitAt(bm, 8)) f_miter_lim = r.f64();
  let f_tail_raw;
  if (bitAt(bm, 9)) f_tail_raw = r.utf16();
  const o = {};
  if (f_w !== void 0) o.w = f_w;
  if (f_cap !== void 0) o.cap = f_cap;
  if (f_cmpd !== void 0) o.cmpd = f_cmpd;
  if (f_algn !== void 0) o.algn = f_algn;
  if (f_fill !== void 0) o.fill = f_fill;
  if (f_fill_raw !== void 0) o.fillRaw = f_fill_raw;
  if (f_dash !== void 0) o.dash = f_dash;
  if (f_join !== void 0) o.join = f_join;
  if (f_miter_lim !== void 0) o.miterLim = f_miter_lim;
  if (f_tail_raw !== void 0) o.tailRaw = f_tail_raw;
  return o;
}
function writePicShadow(w, v, t) {
  void t;
  w.bitmap([v.blurRad !== void 0, v.dist !== void 0, v.dir !== void 0, v.sx !== void 0, v.sy !== void 0, v.kx !== void 0, v.ky !== void 0, v.algn !== void 0, v.rotWithShape !== void 0, v.prst !== void 0]);
  w.utf16(v.kind);
  if (v.blurRad !== void 0) {
    w.f64(v.blurRad);
  }
  if (v.dist !== void 0) {
    w.f64(v.dist);
  }
  if (v.dir !== void 0) {
    w.f64(v.dir);
  }
  if (v.sx !== void 0) {
    w.f64(v.sx);
  }
  if (v.sy !== void 0) {
    w.f64(v.sy);
  }
  if (v.kx !== void 0) {
    w.f64(v.kx);
  }
  if (v.ky !== void 0) {
    w.f64(v.ky);
  }
  if (v.algn !== void 0) {
    w.utf16(v.algn);
  }
  if (v.rotWithShape !== void 0) {
    w.bool(v.rotWithShape);
  }
  if (v.prst !== void 0) {
    w.utf16(v.prst);
  }
  writePicColor(w, v.color, t);
}
function readPicShadow(r, t) {
  void t;
  const bm = r.bitmap(10);
  const f_kind = r.utf16();
  let f_blur_rad;
  if (bitAt(bm, 0)) f_blur_rad = r.f64();
  let f_dist;
  if (bitAt(bm, 1)) f_dist = r.f64();
  let f_dir;
  if (bitAt(bm, 2)) f_dir = r.f64();
  let f_sx;
  if (bitAt(bm, 3)) f_sx = r.f64();
  let f_sy;
  if (bitAt(bm, 4)) f_sy = r.f64();
  let f_kx;
  if (bitAt(bm, 5)) f_kx = r.f64();
  let f_ky;
  if (bitAt(bm, 6)) f_ky = r.f64();
  let f_algn;
  if (bitAt(bm, 7)) f_algn = r.utf16();
  let f_rot_with_shape;
  if (bitAt(bm, 8)) f_rot_with_shape = r.bool();
  let f_prst;
  if (bitAt(bm, 9)) f_prst = r.utf16();
  const f_color = readPicColor(r, t);
  const o = { kind: f_kind, color: f_color };
  if (f_blur_rad !== void 0) o.blurRad = f_blur_rad;
  if (f_dist !== void 0) o.dist = f_dist;
  if (f_dir !== void 0) o.dir = f_dir;
  if (f_sx !== void 0) o.sx = f_sx;
  if (f_sy !== void 0) o.sy = f_sy;
  if (f_kx !== void 0) o.kx = f_kx;
  if (f_ky !== void 0) o.ky = f_ky;
  if (f_algn !== void 0) o.algn = f_algn;
  if (f_rot_with_shape !== void 0) o.rotWithShape = f_rot_with_shape;
  if (f_prst !== void 0) o.prst = f_prst;
  return o;
}
function writePicReflection(w, v, t) {
  void t;
  w.bitmap([v.blurRad !== void 0, v.stA !== void 0, v.stPos !== void 0, v.endA !== void 0, v.endPos !== void 0, v.dist !== void 0, v.dir !== void 0, v.fadeDir !== void 0, v.sx !== void 0, v.sy !== void 0, v.kx !== void 0, v.ky !== void 0, v.algn !== void 0, v.rotWithShape !== void 0]);
  if (v.blurRad !== void 0) {
    w.f64(v.blurRad);
  }
  if (v.stA !== void 0) {
    w.f64(v.stA);
  }
  if (v.stPos !== void 0) {
    w.f64(v.stPos);
  }
  if (v.endA !== void 0) {
    w.f64(v.endA);
  }
  if (v.endPos !== void 0) {
    w.f64(v.endPos);
  }
  if (v.dist !== void 0) {
    w.f64(v.dist);
  }
  if (v.dir !== void 0) {
    w.f64(v.dir);
  }
  if (v.fadeDir !== void 0) {
    w.f64(v.fadeDir);
  }
  if (v.sx !== void 0) {
    w.f64(v.sx);
  }
  if (v.sy !== void 0) {
    w.f64(v.sy);
  }
  if (v.kx !== void 0) {
    w.f64(v.kx);
  }
  if (v.ky !== void 0) {
    w.f64(v.ky);
  }
  if (v.algn !== void 0) {
    w.utf16(v.algn);
  }
  if (v.rotWithShape !== void 0) {
    w.bool(v.rotWithShape);
  }
}
function readPicReflection(r, t) {
  void t;
  const bm = r.bitmap(14);
  let f_blur_rad;
  if (bitAt(bm, 0)) f_blur_rad = r.f64();
  let f_st_a;
  if (bitAt(bm, 1)) f_st_a = r.f64();
  let f_st_pos;
  if (bitAt(bm, 2)) f_st_pos = r.f64();
  let f_end_a;
  if (bitAt(bm, 3)) f_end_a = r.f64();
  let f_end_pos;
  if (bitAt(bm, 4)) f_end_pos = r.f64();
  let f_dist;
  if (bitAt(bm, 5)) f_dist = r.f64();
  let f_dir;
  if (bitAt(bm, 6)) f_dir = r.f64();
  let f_fade_dir;
  if (bitAt(bm, 7)) f_fade_dir = r.f64();
  let f_sx;
  if (bitAt(bm, 8)) f_sx = r.f64();
  let f_sy;
  if (bitAt(bm, 9)) f_sy = r.f64();
  let f_kx;
  if (bitAt(bm, 10)) f_kx = r.f64();
  let f_ky;
  if (bitAt(bm, 11)) f_ky = r.f64();
  let f_algn;
  if (bitAt(bm, 12)) f_algn = r.utf16();
  let f_rot_with_shape;
  if (bitAt(bm, 13)) f_rot_with_shape = r.bool();
  const o = {};
  if (f_blur_rad !== void 0) o.blurRad = f_blur_rad;
  if (f_st_a !== void 0) o.stA = f_st_a;
  if (f_st_pos !== void 0) o.stPos = f_st_pos;
  if (f_end_a !== void 0) o.endA = f_end_a;
  if (f_end_pos !== void 0) o.endPos = f_end_pos;
  if (f_dist !== void 0) o.dist = f_dist;
  if (f_dir !== void 0) o.dir = f_dir;
  if (f_fade_dir !== void 0) o.fadeDir = f_fade_dir;
  if (f_sx !== void 0) o.sx = f_sx;
  if (f_sy !== void 0) o.sy = f_sy;
  if (f_kx !== void 0) o.kx = f_kx;
  if (f_ky !== void 0) o.ky = f_ky;
  if (f_algn !== void 0) o.algn = f_algn;
  if (f_rot_with_shape !== void 0) o.rotWithShape = f_rot_with_shape;
  return o;
}
function writePicGlow(w, v, t) {
  void t;
  w.f64(v.rad);
  writePicColor(w, v.color, t);
}
function readPicGlow(r, t) {
  void t;
  const f_rad = r.f64();
  const f_color = readPicColor(r, t);
  const o = { rad: f_rad, color: f_color };
  return o;
}
function writePic3D(w, v, t) {
  void t;
  w.bitmap([v.camera !== void 0, v.lightRig !== void 0, v.bevelT !== void 0, v.bevelB !== void 0, v.extrusionH !== void 0, v.contourW !== void 0, v.z !== void 0, v.prstMaterial !== void 0, v.extrusionClr !== void 0, v.contourClr !== void 0]);
  if (v.camera !== void 0) {
    writeCamera(w, v.camera, t);
  }
  if (v.lightRig !== void 0) {
    writeLightRig(w, v.lightRig, t);
  }
  if (v.bevelT !== void 0) {
    writeBevel(w, v.bevelT, t);
  }
  if (v.bevelB !== void 0) {
    writeBevel(w, v.bevelB, t);
  }
  if (v.extrusionH !== void 0) {
    w.f64(v.extrusionH);
  }
  if (v.contourW !== void 0) {
    w.f64(v.contourW);
  }
  if (v.z !== void 0) {
    w.f64(v.z);
  }
  if (v.prstMaterial !== void 0) {
    w.utf16(v.prstMaterial);
  }
  if (v.extrusionClr !== void 0) {
    writePicColor(w, v.extrusionClr, t);
  }
  if (v.contourClr !== void 0) {
    writePicColor(w, v.contourClr, t);
  }
}
function readPic3D(r, t) {
  void t;
  const bm = r.bitmap(10);
  let f_camera;
  if (bitAt(bm, 0)) f_camera = readCamera(r, t);
  let f_light_rig;
  if (bitAt(bm, 1)) f_light_rig = readLightRig(r, t);
  let f_bevel_t;
  if (bitAt(bm, 2)) f_bevel_t = readBevel(r, t);
  let f_bevel_b;
  if (bitAt(bm, 3)) f_bevel_b = readBevel(r, t);
  let f_extrusion_h;
  if (bitAt(bm, 4)) f_extrusion_h = r.f64();
  let f_contour_w;
  if (bitAt(bm, 5)) f_contour_w = r.f64();
  let f_z;
  if (bitAt(bm, 6)) f_z = r.f64();
  let f_prst_material;
  if (bitAt(bm, 7)) f_prst_material = r.utf16();
  let f_extrusion_clr;
  if (bitAt(bm, 8)) f_extrusion_clr = readPicColor(r, t);
  let f_contour_clr;
  if (bitAt(bm, 9)) f_contour_clr = readPicColor(r, t);
  const o = {};
  if (f_camera !== void 0) o.camera = f_camera;
  if (f_light_rig !== void 0) o.lightRig = f_light_rig;
  if (f_bevel_t !== void 0) o.bevelT = f_bevel_t;
  if (f_bevel_b !== void 0) o.bevelB = f_bevel_b;
  if (f_extrusion_h !== void 0) o.extrusionH = f_extrusion_h;
  if (f_contour_w !== void 0) o.contourW = f_contour_w;
  if (f_z !== void 0) o.z = f_z;
  if (f_prst_material !== void 0) o.prstMaterial = f_prst_material;
  if (f_extrusion_clr !== void 0) o.extrusionClr = f_extrusion_clr;
  if (f_contour_clr !== void 0) o.contourClr = f_contour_clr;
  return o;
}
function writeLayoutPos(w, v, t) {
  void t;
  w.bitmap([v.align !== void 0, v.offsetPt !== void 0, v.pct !== void 0]);
  w.utf16(v.relativeFrom);
  if (v.align !== void 0) {
    w.utf16(v.align);
  }
  if (v.offsetPt !== void 0) {
    w.f64(v.offsetPt);
  }
  if (v.pct !== void 0) {
    w.f64(v.pct);
  }
}
function readLayoutPos(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_relative_from = r.utf16();
  let f_align;
  if (bitAt(bm, 0)) f_align = r.utf16();
  let f_offset_pt;
  if (bitAt(bm, 1)) f_offset_pt = r.f64();
  let f_pct;
  if (bitAt(bm, 2)) f_pct = r.f64();
  const o = { relativeFrom: f_relative_from };
  if (f_align !== void 0) o.align = f_align;
  if (f_offset_pt !== void 0) o.offsetPt = f_offset_pt;
  if (f_pct !== void 0) o.pct = f_pct;
  return o;
}
var GRADIENT_STYLE_TAGS = ["horizontal", "vertical", "diagonalUp", "diagonalDown", "fromCorner", "fromCenter"];
var GRADIENT_STYLE_INDEX = new Map(GRADIENT_STYLE_TAGS.map((s, i) => [s, i]));
function writeGradientStyle(w, v, t) {
  void t;
  w.u32(tagIndex("GradientStyle", GRADIENT_STYLE_INDEX, v));
}
function readGradientStyle(r, t) {
  void t;
  return GRADIENT_STYLE_TAGS[r.tag("GradientStyle", GRADIENT_STYLE_TAGS.length)];
}
function writeWatermarkTextSpec(w, v, t) {
  void t;
  w.bitmap([v.sizePt !== void 0, !!v.semitransparent, v.lang !== void 0]);
  w.utf16(v.text);
  w.utf16(v.font);
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  w.utf16(v.color);
  writeWatermarkLayout(w, v.layout, t);
  if (v.lang !== void 0) {
    w.utf16(v.lang);
  }
}
function readWatermarkTextSpec(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_text = r.utf16();
  const f_font = r.utf16();
  let f_size_pt;
  if (bitAt(bm, 0)) f_size_pt = r.f64();
  const f_color = r.utf16();
  const f_semitransparent = bitAt(bm, 1);
  const f_layout = readWatermarkLayout(r, t);
  let f_lang;
  if (bitAt(bm, 2)) f_lang = r.utf16();
  const o = { text: f_text, font: f_font, color: f_color, semitransparent: f_semitransparent, layout: f_layout };
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  if (f_lang !== void 0) o.lang = f_lang;
  return o;
}
function writeWatermarkBox(w, v, t) {
  void t;
  w.f64(v.widthPt);
  w.f64(v.heightPt);
}
function readWatermarkBox(r, t) {
  void t;
  const f_width_pt = r.f64();
  const f_height_pt = r.f64();
  const o = { widthPt: f_width_pt, heightPt: f_height_pt };
  return o;
}
function writeWatermarkPictureSpec(w, v, t) {
  void t;
  w.bitmap([v.scale !== void 0, !!v.washout]);
  w.bytes(v.data);
  w.utf16(v.ext);
  w.utf16(v.title);
  if (v.scale !== void 0) {
    w.f64(v.scale);
  }
}
function readWatermarkPictureSpec(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_data = r.bytes();
  const f_ext = r.utf16();
  const f_title = r.utf16();
  let f_scale;
  if (bitAt(bm, 0)) f_scale = r.f64();
  const f_washout = bitAt(bm, 1);
  const o = { data: f_data, ext: f_ext, title: f_title, washout: f_washout };
  if (f_scale !== void 0) o.scale = f_scale;
  return o;
}
var CROSS_REF_TYPE_TAGS = ["numbered", "heading", "bookmark", "footnote", "endnote", "caption"];
var CROSS_REF_TYPE_INDEX = new Map(CROSS_REF_TYPE_TAGS.map((s, i) => [s, i]));
function writeCrossRefType(w, v, t) {
  void t;
  w.u32(tagIndex("CrossRefType", CROSS_REF_TYPE_INDEX, v));
}
function readCrossRefType(r, t) {
  void t;
  return CROSS_REF_TYPE_TAGS[r.tag("CrossRefType", CROSS_REF_TYPE_TAGS.length)];
}
var CROSS_REF_KIND_TAGS = ["text", "page", "number", "numberNoContext", "numberFullContext", "position", "noteNumber", "noteNumberFormatted", "captionEntire", "captionLabel", "captionText"];
var CROSS_REF_KIND_INDEX = new Map(CROSS_REF_KIND_TAGS.map((s, i) => [s, i]));
function writeCrossRefKind(w, v, t) {
  void t;
  w.u32(tagIndex("CrossRefKind", CROSS_REF_KIND_INDEX, v));
}
function readCrossRefKind(r, t) {
  void t;
  return CROSS_REF_KIND_TAGS[r.tag("CrossRefKind", CROSS_REF_KIND_TAGS.length)];
}
var TOF_FORMAT_TAGS = ["template", "classic", "distinctive", "centered", "formal", "simple"];
var TOF_FORMAT_INDEX = new Map(TOF_FORMAT_TAGS.map((s, i) => [s, i]));
function writeTofFormat(w, v, t) {
  void t;
  w.u32(tagIndex("TofFormat", TOF_FORMAT_INDEX, v));
}
function readTofFormat(r, t) {
  void t;
  return TOF_FORMAT_TAGS[r.tag("TofFormat", TOF_FORMAT_TAGS.length)];
}
var TOC_FORMAT_TAGS = ["template", "classic", "distinctive", "fancy", "modern", "formal", "simple"];
var TOC_FORMAT_INDEX = new Map(TOC_FORMAT_TAGS.map((s, i) => [s, i]));
function writeTocFormat(w, v, t) {
  void t;
  w.u32(tagIndex("TocFormat", TOC_FORMAT_INDEX, v));
}
function readTocFormat(r, t) {
  void t;
  return TOC_FORMAT_TAGS[r.tag("TocFormat", TOC_FORMAT_TAGS.length)];
}
function writeTocStyle(w, v, t) {
  void t;
  w.utf16(v.style);
  w.f64(v.level);
}
function readTocStyle(r, t) {
  void t;
  const f_style = r.utf16();
  const f_level = r.f64();
  const o = { style: f_style, level: f_level };
  return o;
}
function writeAutoCaptionCfg(w, v, t) {
  void t;
  w.bitmap([v.table !== void 0]);
  if (v.table !== void 0) {
    writeAutoCaption(w, v.table, t);
  }
}
function readAutoCaptionCfg(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_table;
  if (bitAt(bm, 0)) f_table = readAutoCaption(r, t);
  const o = {};
  if (f_table !== void 0) o.table = f_table;
  return o;
}
var CAPTION_FORMAT_TAGS = ["arabic", "alphabeticUpper", "alphabeticLower", "romanUpper", "romanLower"];
var CAPTION_FORMAT_INDEX = new Map(CAPTION_FORMAT_TAGS.map((s, i) => [s, i]));
function writeCaptionFormat(w, v, t) {
  void t;
  w.u32(tagIndex("CaptionFormat", CAPTION_FORMAT_INDEX, v));
}
function readCaptionFormat(r, t) {
  void t;
  return CAPTION_FORMAT_TAGS[r.tag("CaptionFormat", CAPTION_FORMAT_TAGS.length)];
}
function writeCaptionChapter(w, v, t) {
  void t;
  w.f64(v.level);
  writeChapterSeparator(w, v.separator, t);
}
function readCaptionChapter(r, t) {
  void t;
  const f_level = r.f64();
  const f_separator = readChapterSeparator(r, t);
  const o = { level: f_level, separator: f_separator };
  return o;
}
function writeFxColor(w, v, t) {
  void t;
  w.bitmap([v.rgb !== void 0, v.scheme !== void 0, v.mods !== void 0]);
  if (v.rgb !== void 0) {
    w.utf16(v.rgb);
  }
  if (v.scheme !== void 0) {
    w.utf16(v.scheme);
  }
  if (v.mods !== void 0) {
    w.len(v.mods.length);
    for (const e0 of v.mods) {
      writeTupUtf16F64(w, e0, t);
    }
  }
}
function readFxColor(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_rgb;
  if (bitAt(bm, 0)) f_rgb = r.utf16();
  let f_scheme;
  if (bitAt(bm, 1)) f_scheme = r.utf16();
  let f_mods;
  if (bitAt(bm, 2)) f_mods = r.list(72, () => readTupUtf16F64(r, t));
  const o = {};
  if (f_rgb !== void 0) o.rgb = f_rgb;
  if (f_scheme !== void 0) o.scheme = f_scheme;
  if (f_mods !== void 0) o.mods = f_mods;
  return o;
}
function writeFxGradStop(w, v, t) {
  void t;
  w.f64(v.pos);
  writeFxColor(w, v.color, t);
}
function readFxGradStop(r, t) {
  void t;
  const f_pos = r.f64();
  const f_color = readFxColor(r, t);
  const o = { pos: f_pos, color: f_color };
  return o;
}
function writeFxLin(w, v, t) {
  void t;
  w.bitmap([!!v.scaled]);
  w.f64(v.ang);
}
function readFxLin(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_ang = r.f64();
  const f_scaled = bitAt(bm, 0);
  const o = { ang: f_ang, scaled: f_scaled };
  return o;
}
function writeFxPath(w, v, t) {
  void t;
  w.utf16(v.kind);
  w.f64(v.l);
  w.f64(v.t);
  w.f64(v.r);
  w.f64(v.b);
}
function readFxPath(r, t) {
  void t;
  const f_kind = r.utf16();
  const f_l = r.f64();
  const f_t = r.f64();
  const f_r = r.f64();
  const f_b = r.f64();
  const o = { kind: f_kind, l: f_l, t: f_t, r: f_r, b: f_b };
  return o;
}
function writeChF64(w, v, t) {
  void t;
  switch (v.t) {
    case "keep":
      w.u32(0);
      break;
    case "null":
      w.u32(1);
      break;
    case "val":
      w.u32(2);
      w.f64(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ChF64`);
  }
}
function readChF64(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "keep" };
      break;
    case 1:
      out = { t: "null" };
      break;
    case 2:
      out = { t: "val", v: r.f64() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ChF64`);
  }
  return out;
}
function writeChBool(w, v, t) {
  void t;
  switch (v.t) {
    case "keep":
      w.u32(0);
      break;
    case "null":
      w.u32(1);
      break;
    case "val":
      w.u32(2);
      w.bool(v.v);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of ChBool`);
  }
}
function readChBool(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "keep" };
      break;
    case 1:
      out = { t: "null" };
      break;
    case 2:
      out = { t: "val", v: r.bool() };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ChBool`);
  }
  return out;
}
function writeTblpPr(w, v, t) {
  void t;
  w.bitmap([v.leftFromText !== void 0, v.rightFromText !== void 0, v.topFromText !== void 0, v.bottomFromText !== void 0, v.vertAnchor !== void 0, v.horzAnchor !== void 0, v.tblpXSpec !== void 0, v.tblpX !== void 0, v.tblpYSpec !== void 0, v.tblpY !== void 0]);
  if (v.leftFromText !== void 0) {
    w.f64(v.leftFromText);
  }
  if (v.rightFromText !== void 0) {
    w.f64(v.rightFromText);
  }
  if (v.topFromText !== void 0) {
    w.f64(v.topFromText);
  }
  if (v.bottomFromText !== void 0) {
    w.f64(v.bottomFromText);
  }
  if (v.vertAnchor !== void 0) {
    w.utf16(v.vertAnchor);
  }
  if (v.horzAnchor !== void 0) {
    w.utf16(v.horzAnchor);
  }
  if (v.tblpXSpec !== void 0) {
    w.utf16(v.tblpXSpec);
  }
  if (v.tblpX !== void 0) {
    w.f64(v.tblpX);
  }
  if (v.tblpYSpec !== void 0) {
    w.utf16(v.tblpYSpec);
  }
  if (v.tblpY !== void 0) {
    w.f64(v.tblpY);
  }
}
function readTblpPr(r, t) {
  void t;
  const bm = r.bitmap(10);
  let f_left_from_text;
  if (bitAt(bm, 0)) f_left_from_text = r.f64();
  let f_right_from_text;
  if (bitAt(bm, 1)) f_right_from_text = r.f64();
  let f_top_from_text;
  if (bitAt(bm, 2)) f_top_from_text = r.f64();
  let f_bottom_from_text;
  if (bitAt(bm, 3)) f_bottom_from_text = r.f64();
  let f_vert_anchor;
  if (bitAt(bm, 4)) f_vert_anchor = r.utf16();
  let f_horz_anchor;
  if (bitAt(bm, 5)) f_horz_anchor = r.utf16();
  let f_tblp_x_spec;
  if (bitAt(bm, 6)) f_tblp_x_spec = r.utf16();
  let f_tblp_x;
  if (bitAt(bm, 7)) f_tblp_x = r.f64();
  let f_tblp_y_spec;
  if (bitAt(bm, 8)) f_tblp_y_spec = r.utf16();
  let f_tblp_y;
  if (bitAt(bm, 9)) f_tblp_y = r.f64();
  const o = {};
  if (f_left_from_text !== void 0) o.leftFromText = f_left_from_text;
  if (f_right_from_text !== void 0) o.rightFromText = f_right_from_text;
  if (f_top_from_text !== void 0) o.topFromText = f_top_from_text;
  if (f_bottom_from_text !== void 0) o.bottomFromText = f_bottom_from_text;
  if (f_vert_anchor !== void 0) o.vertAnchor = f_vert_anchor;
  if (f_horz_anchor !== void 0) o.horzAnchor = f_horz_anchor;
  if (f_tblp_x_spec !== void 0) o.tblpXSpec = f_tblp_x_spec;
  if (f_tblp_x !== void 0) o.tblpX = f_tblp_x;
  if (f_tblp_y_spec !== void 0) o.tblpYSpec = f_tblp_y_spec;
  if (f_tblp_y !== void 0) o.tblpY = f_tblp_y;
  return o;
}
function writeGradientStop(w, v, t) {
  void t;
  w.f64(v.pos);
  writePicColor(w, v.color, t);
}
function readGradientStop(r, t) {
  void t;
  const f_pos = r.f64();
  const f_color = readPicColor(r, t);
  const o = { pos: f_pos, color: f_color };
  return o;
}
function writeFillRect(w, v, t) {
  void t;
  w.f64(v.l);
  w.f64(v.t);
  w.f64(v.r);
  w.f64(v.b);
}
function readFillRect(r, t) {
  void t;
  const f_l = r.f64();
  const f_t = r.f64();
  const f_r = r.f64();
  const f_b = r.f64();
  const o = { l: f_l, t: f_t, r: f_r, b: f_b };
  return o;
}
function writeCamera(w, v, t) {
  void t;
  w.bitmap([v.fov !== void 0, v.zoom !== void 0, v.rot !== void 0]);
  w.utf16(v.prst);
  if (v.fov !== void 0) {
    w.f64(v.fov);
  }
  if (v.zoom !== void 0) {
    w.f64(v.zoom);
  }
  if (v.rot !== void 0) {
    writeRot3(w, v.rot, t);
  }
}
function readCamera(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_prst = r.utf16();
  let f_fov;
  if (bitAt(bm, 0)) f_fov = r.f64();
  let f_zoom;
  if (bitAt(bm, 1)) f_zoom = r.f64();
  let f_rot;
  if (bitAt(bm, 2)) f_rot = readRot3(r, t);
  const o = { prst: f_prst };
  if (f_fov !== void 0) o.fov = f_fov;
  if (f_zoom !== void 0) o.zoom = f_zoom;
  if (f_rot !== void 0) o.rot = f_rot;
  return o;
}
function writeLightRig(w, v, t) {
  void t;
  w.bitmap([v.rot !== void 0]);
  w.utf16(v.rig);
  w.utf16(v.dir);
  if (v.rot !== void 0) {
    writeRot3(w, v.rot, t);
  }
}
function readLightRig(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_rig = r.utf16();
  const f_dir = r.utf16();
  let f_rot;
  if (bitAt(bm, 0)) f_rot = readRot3(r, t);
  const o = { rig: f_rig, dir: f_dir };
  if (f_rot !== void 0) o.rot = f_rot;
  return o;
}
function writeBevel(w, v, t) {
  void t;
  w.bitmap([v.w !== void 0, v.h !== void 0, v.prst !== void 0]);
  if (v.w !== void 0) {
    w.f64(v.w);
  }
  if (v.h !== void 0) {
    w.f64(v.h);
  }
  if (v.prst !== void 0) {
    w.utf16(v.prst);
  }
}
function readBevel(r, t) {
  void t;
  const bm = r.bitmap(3);
  let f_w;
  if (bitAt(bm, 0)) f_w = r.f64();
  let f_h;
  if (bitAt(bm, 1)) f_h = r.f64();
  let f_prst;
  if (bitAt(bm, 2)) f_prst = r.utf16();
  const o = {};
  if (f_w !== void 0) o.w = f_w;
  if (f_h !== void 0) o.h = f_h;
  if (f_prst !== void 0) o.prst = f_prst;
  return o;
}
var WATERMARK_LAYOUT_TAGS = ["diagonal", "horizontal"];
var WATERMARK_LAYOUT_INDEX = new Map(WATERMARK_LAYOUT_TAGS.map((s, i) => [s, i]));
function writeWatermarkLayout(w, v, t) {
  void t;
  w.u32(tagIndex("WatermarkLayout", WATERMARK_LAYOUT_INDEX, v));
}
function readWatermarkLayout(r, t) {
  void t;
  return WATERMARK_LAYOUT_TAGS[r.tag("WatermarkLayout", WATERMARK_LAYOUT_TAGS.length)];
}
function writeAutoCaption(w, v, t) {
  void t;
  w.utf16(v.label);
  writeCaptionPosition(w, v.position, t);
}
function readAutoCaption(r, t) {
  void t;
  const f_label = r.utf16();
  const f_position = readCaptionPosition(r, t);
  const o = { label: f_label, position: f_position };
  return o;
}
var CHAPTER_SEPARATOR_TAGS = ["hyphen", "period", "colon", "emDash", "enDash"];
var CHAPTER_SEPARATOR_INDEX = new Map(CHAPTER_SEPARATOR_TAGS.map((s, i) => [s, i]));
function writeChapterSeparator(w, v, t) {
  void t;
  w.u32(tagIndex("ChapterSeparator", CHAPTER_SEPARATOR_INDEX, v));
}
function readChapterSeparator(r, t) {
  void t;
  return CHAPTER_SEPARATOR_TAGS[r.tag("ChapterSeparator", CHAPTER_SEPARATOR_TAGS.length)];
}
function writeRot3(w, v, t) {
  void t;
  w.f64(v.lat);
  w.f64(v.lon);
  w.f64(v.rev);
}
function readRot3(r, t) {
  void t;
  const f_lat = r.f64();
  const f_lon = r.f64();
  const f_rev = r.f64();
  const o = { lat: f_lat, lon: f_lon, rev: f_rev };
  return o;
}
function writeChangeSet(w, v, t) {
  void t;
  w.bitmap([!!v.dirty, !!v.canUndo, !!v.canRedo, !!v.formatting]);
  w.len(v.stories.length);
  for (const e0 of v.stories) {
    writeCommandStoryChange(w, e0, t);
  }
  writeSelection(w, v.selection, t);
  w.len(v.events.length);
  for (const e0 of v.events) {
    writeEvent(w, e0, t);
  }
}
function readChangeSet(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_stories = r.list(24, () => readCommandStoryChange(r, t));
  const f_selection = readSelection(r, t);
  const f_events = r.list(8, () => readEvent(r, t));
  const f_dirty = bitAt(bm, 0);
  const f_can_undo = bitAt(bm, 1);
  const f_can_redo = bitAt(bm, 2);
  const f_formatting = bitAt(bm, 3);
  const o = { stories: f_stories, selection: f_selection, events: f_events, dirty: f_dirty, canUndo: f_can_undo, canRedo: f_can_redo, formatting: f_formatting };
  return o;
}
function writeJobDecodeImage(w, v, t) {
  void t;
  w.u32(v.id);
  w.bytes(v.bytes);
  w.utf16(v.ext);
}
function readJobDecodeImage(r, t) {
  void t;
  const f_id = r.u32();
  const f_bytes = r.bytes();
  const f_ext = r.utf16();
  const o = { id: f_id, bytes: f_bytes, ext: f_ext };
  return o;
}
function writeJobEncodeImage(w, v, t) {
  void t;
  w.bitmap([v.quality !== void 0]);
  w.u32(v.id);
  w.u32(v.width);
  w.u32(v.height);
  w.bytes(v.rgba);
  w.utf16(v.mime);
  if (v.quality !== void 0) {
    w.f64(v.quality);
  }
}
function readJobEncodeImage(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_id = r.u32();
  const f_width = r.u32();
  const f_height = r.u32();
  const f_rgba = r.bytes();
  const f_mime = r.utf16();
  let f_quality;
  if (bitAt(bm, 0)) f_quality = r.f64();
  const o = { id: f_id, width: f_width, height: f_height, rgba: f_rgba, mime: f_mime };
  if (f_quality !== void 0) o.quality = f_quality;
  return o;
}
function writeJobReadClipboard(w, v, t) {
  void t;
  w.u32(v.id);
}
function readJobReadClipboard(r, t) {
  void t;
  const f_id = r.u32();
  const o = { id: f_id };
  return o;
}
function writeJobRenderClip(w, v, t) {
  void t;
  w.u32(v.id);
}
function readJobRenderClip(r, t) {
  void t;
  const f_id = r.u32();
  const o = { id: f_id };
  return o;
}
function writeJob(w, v, t) {
  void t;
  switch (v.t) {
    case "decodeImage":
      w.u32(0);
      writeJobDecodeImage(w, v, t);
      break;
    case "encodeImage":
      w.u32(1);
      writeJobEncodeImage(w, v, t);
      break;
    case "readClipboard":
      w.u32(2);
      writeJobReadClipboard(w, v, t);
      break;
    case "renderClip":
      w.u32(3);
      writeJobRenderClip(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of Job`);
  }
}
function readJob(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readJobDecodeImage(r, t), { t: "decodeImage" });
      break;
    case 1:
      out = Object.assign(readJobEncodeImage(r, t), { t: "encodeImage" });
      break;
    case 2:
      out = Object.assign(readJobReadClipboard(r, t), { t: "readClipboard" });
      break;
    case 3:
      out = Object.assign(readJobRenderClip(r, t), { t: "renderClip" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Job`);
  }
  return out;
}
function writeCommandError(w, v, t) {
  void t;
  switch (v.t) {
    case "locked":
      w.u32(0);
      break;
    case "position":
      w.u32(1);
      break;
    case "notPorted":
      w.u32(2);
      w.utf16(v.v);
      break;
    case "layout":
      w.u32(3);
      writeLayoutError(w, v, t);
      break;
    case "unknownJob":
      w.u32(4);
      break;
    case "busy":
      w.u32(5);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of CommandError`);
  }
}
function readCommandError(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "locked" };
      break;
    case 1:
      out = { t: "position" };
      break;
    case 2:
      out = { t: "notPorted", v: r.utf16() };
      break;
    case 3:
      out = Object.assign(readLayoutError(r, t), { t: "layout" });
      break;
    case 4:
      out = { t: "unknownJob" };
      break;
    case 5:
      out = { t: "busy" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of CommandError`);
  }
  return out;
}
function writeCommandStoryChange(w, v, t) {
  void t;
  w.bitmap([!!v.structure]);
  writeStoryKey(w, v.story, t);
  w.len(v.changed.length);
  for (const e0 of v.changed) {
    w.u32(e0);
  }
}
function readCommandStoryChange(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_story = readStoryKey(r, t);
  const f_changed = r.list(8, () => r.u32());
  const f_structure = bitAt(bm, 0);
  const o = { story: f_story, changed: f_changed, structure: f_structure };
  return o;
}
function writeSelection(w, v, t) {
  void t;
  writeDocPosition(w, v.anchor, t);
  writeDocPosition(w, v.focus, t);
}
function readSelection(r, t) {
  void t;
  const f_anchor = readDocPosition(r, t);
  const f_focus = readDocPosition(r, t);
  const o = { anchor: f_anchor, focus: f_focus };
  return o;
}
function writeEventDirtyChange(w, v, t) {
  void t;
  w.bitmap([!!v.dirty]);
}
function readEventDirtyChange(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_dirty = bitAt(bm, 0);
  const o = { dirty: f_dirty };
  return o;
}
function writeEventInput(w, v, t) {
  void t;
  w.utf16(v.text);
}
function readEventInput(r, t) {
  void t;
  const f_text = r.utf16();
  const o = { text: f_text };
  return o;
}
function writeEventProtected(w, v, t) {
  void t;
  w.bitmap([!!v.active, !!v.hasFields]);
}
function readEventProtected(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_active = bitAt(bm, 0);
  const f_has_fields = bitAt(bm, 1);
  const o = { active: f_active, hasFields: f_has_fields };
  return o;
}
function writeEventCellMode(w, v, t) {
  void t;
  w.bitmap([!!v.active]);
}
function readEventCellMode(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_active = bitAt(bm, 0);
  const o = { active: f_active };
  return o;
}
function writeEventNoteMode(w, v, t) {
  void t;
  w.bitmap([!!v.active, !!v.footnote]);
  w.f64(v.id);
}
function readEventNoteMode(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_active = bitAt(bm, 0);
  const f_footnote = bitAt(bm, 1);
  const f_id = r.f64();
  const o = { active: f_active, footnote: f_footnote, id: f_id };
  return o;
}
function writeEventHfMode(w, v, t) {
  void t;
  w.bitmap([!!v.active]);
}
function readEventHfMode(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_active = bitAt(bm, 0);
  const o = { active: f_active };
  return o;
}
function writeEventTbMode(w, v, t) {
  void t;
  w.bitmap([!!v.active]);
}
function readEventTbMode(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_active = bitAt(bm, 0);
  const o = { active: f_active };
  return o;
}
function writeEventTrackChanges(w, v, t) {
  void t;
  w.bitmap([!!v.on]);
}
function readEventTrackChanges(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_on = bitAt(bm, 0);
  const o = { on: f_on };
  return o;
}
function writeEventSortError(w, v, t) {
  void t;
  w.utf16(v.message);
}
function readEventSortError(r, t) {
  void t;
  const f_message = r.utf16();
  const o = { message: f_message };
  return o;
}
function writeEventCustomInlineInserted(w, v, t) {
  void t;
  w.utf16(v.type);
}
function readEventCustomInlineInserted(r, t) {
  void t;
  const f_type = r.utf16();
  const o = { type: f_type };
  return o;
}
function writeEventBlocked(w, v, t) {
  void t;
  w.utf16(v.command);
}
function readEventBlocked(r, t) {
  void t;
  const f_command = r.utf16();
  const o = { command: f_command };
  return o;
}
function writeEventFontEmbedding(w, v, t) {
  void t;
  w.len(v.embedded.length);
  for (const e0 of v.embedded) {
    w.utf16(e0);
  }
  w.len(v.skipped.length);
  for (const e0 of v.skipped) {
    w.utf16(e0);
  }
}
function readEventFontEmbedding(r, t) {
  void t;
  const f_embedded = r.list(8, () => r.utf16());
  const f_skipped = r.list(8, () => r.utf16());
  const o = { embedded: f_embedded, skipped: f_skipped };
  return o;
}
function writeEvent(w, v, t) {
  void t;
  switch (v.t) {
    case "uw-change":
      w.u32(0);
      break;
    case "uw-dirty-change":
      w.u32(1);
      writeEventDirtyChange(w, v, t);
      break;
    case "uw-input":
      w.u32(2);
      writeEventInput(w, v, t);
      break;
    case "uw-protected":
      w.u32(3);
      writeEventProtected(w, v, t);
      break;
    case "uw-cellmode":
      w.u32(4);
      writeEventCellMode(w, v, t);
      break;
    case "uw-notemode":
      w.u32(5);
      writeEventNoteMode(w, v, t);
      break;
    case "uw-hfmode":
      w.u32(6);
      writeEventHfMode(w, v, t);
      break;
    case "uw-tbmode":
      w.u32(7);
      writeEventTbMode(w, v, t);
      break;
    case "uw-track-changes":
      w.u32(8);
      writeEventTrackChanges(w, v, t);
      break;
    case "uw-revisions-changed":
      w.u32(9);
      break;
    case "uw-comments-changed":
      w.u32(10);
      break;
    case "uw-bookmarks-change":
      w.u32(11);
      break;
    case "uw-styles-change":
      w.u32(12);
      break;
    case "uw-theme-change":
      w.u32(13);
      break;
    case "uw-caption-settings":
      w.u32(14);
      break;
    case "uw-sort-error":
      w.u32(15);
      writeEventSortError(w, v, t);
      break;
    case "uw-pasted":
      w.u32(16);
      break;
    case "uw-custom-inline-inserted":
      w.u32(17);
      writeEventCustomInlineInserted(w, v, t);
      break;
    case "uw-blocked":
      w.u32(18);
      writeEventBlocked(w, v, t);
      break;
    case "uw-font-embedding":
      w.u32(19);
      writeEventFontEmbedding(w, v, t);
      break;
    case "uw-toc-update":
      w.u32(20);
      break;
    case "uw-formatting-policy-change":
      w.u32(21);
      break;
    case "uw-markup":
      w.u32(22);
      break;
    case "uw-paste-options":
      w.u32(23);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of Event`);
  }
}
function readEvent(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "uw-change" };
      break;
    case 1:
      out = Object.assign(readEventDirtyChange(r, t), { t: "uw-dirty-change" });
      break;
    case 2:
      out = Object.assign(readEventInput(r, t), { t: "uw-input" });
      break;
    case 3:
      out = Object.assign(readEventProtected(r, t), { t: "uw-protected" });
      break;
    case 4:
      out = Object.assign(readEventCellMode(r, t), { t: "uw-cellmode" });
      break;
    case 5:
      out = Object.assign(readEventNoteMode(r, t), { t: "uw-notemode" });
      break;
    case 6:
      out = Object.assign(readEventHfMode(r, t), { t: "uw-hfmode" });
      break;
    case 7:
      out = Object.assign(readEventTbMode(r, t), { t: "uw-tbmode" });
      break;
    case 8:
      out = Object.assign(readEventTrackChanges(r, t), { t: "uw-track-changes" });
      break;
    case 9:
      out = { t: "uw-revisions-changed" };
      break;
    case 10:
      out = { t: "uw-comments-changed" };
      break;
    case 11:
      out = { t: "uw-bookmarks-change" };
      break;
    case 12:
      out = { t: "uw-styles-change" };
      break;
    case 13:
      out = { t: "uw-theme-change" };
      break;
    case 14:
      out = { t: "uw-caption-settings" };
      break;
    case 15:
      out = Object.assign(readEventSortError(r, t), { t: "uw-sort-error" });
      break;
    case 16:
      out = { t: "uw-pasted" };
      break;
    case 17:
      out = Object.assign(readEventCustomInlineInserted(r, t), { t: "uw-custom-inline-inserted" });
      break;
    case 18:
      out = Object.assign(readEventBlocked(r, t), { t: "uw-blocked" });
      break;
    case 19:
      out = Object.assign(readEventFontEmbedding(r, t), { t: "uw-font-embedding" });
      break;
    case 20:
      out = { t: "uw-toc-update" };
      break;
    case 21:
      out = { t: "uw-formatting-policy-change" };
      break;
    case 22:
      out = { t: "uw-markup" };
      break;
    case 23:
      out = { t: "uw-paste-options" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Event`);
  }
  return out;
}
function writeLayoutError(w, v, t) {
  void t;
  writeLayoutErrorKind(w, v.kind, t);
  w.utf16(v.detail);
}
function readLayoutError(r, t) {
  void t;
  const f_kind = readLayoutErrorKind(r, t);
  const f_detail = r.utf16();
  const o = { kind: f_kind, detail: f_detail };
  return o;
}
var STORY_KEY_TAGS = ["body", "context", "all"];
var STORY_KEY_INDEX = new Map(STORY_KEY_TAGS.map((s, i) => [s, i]));
function writeStoryKey(w, v, t) {
  void t;
  w.u32(tagIndex("StoryKey", STORY_KEY_INDEX, v));
}
function readStoryKey(r, t) {
  void t;
  return STORY_KEY_TAGS[r.tag("StoryKey", STORY_KEY_TAGS.length)];
}
var LAYOUT_ERROR_KIND_TAGS = ["limit", "budget", "internal"];
var LAYOUT_ERROR_KIND_INDEX = new Map(LAYOUT_ERROR_KIND_TAGS.map((s, i) => [s, i]));
function writeLayoutErrorKind(w, v, t) {
  void t;
  w.u32(tagIndex("LayoutErrorKind", LAYOUT_ERROR_KIND_INDEX, v));
}
function readLayoutErrorKind(r, t) {
  void t;
  return LAYOUT_ERROR_KIND_TAGS[r.tag("LayoutErrorKind", LAYOUT_ERROR_KIND_TAGS.length)];
}
function writeTableSel(w, v, t) {
  void t;
  w.u32(v.anchor);
  w.len(v.path.length);
  for (const e0 of v.path) {
    writeCellHop(w, e0, t);
  }
  w.u32(v.row0);
  w.u32(v.col0);
  w.u32(v.row1);
  w.u32(v.col1);
  w.u32(v.originRow);
  w.u32(v.originCol);
}
function readTableSel(r, t) {
  void t;
  const f_anchor = r.u32();
  const f_path = r.list(24, () => readCellHop(r, t));
  const f_row0 = r.u32();
  const f_col0 = r.u32();
  const f_row1 = r.u32();
  const f_col1 = r.u32();
  const f_origin_row = r.u32();
  const f_origin_col = r.u32();
  const o = { anchor: f_anchor, path: f_path, row0: f_row0, col0: f_col0, row1: f_row1, col1: f_col1, originRow: f_origin_row, originCol: f_origin_col };
  return o;
}
function writeMarkStory(w, v, t) {
  void t;
  w.bitmap([!!v.body]);
  writeStoryLoc(w, v.loc, t);
  w.f64(v.key);
}
function readMarkStory(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_loc = readStoryLoc(r, t);
  const f_key = r.f64();
  const f_body = bitAt(bm, 0);
  const o = { loc: f_loc, key: f_key, body: f_body };
  return o;
}
function writeStoryLocNote(w, v, t) {
  void t;
  w.bitmap([!!v.footnote]);
  w.f64(v.id);
}
function readStoryLocNote(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_footnote = bitAt(bm, 0);
  const f_id = r.f64();
  const o = { footnote: f_footnote, id: f_id };
  return o;
}
function writeStoryLoc(w, v, t) {
  void t;
  switch (v.t) {
    case "body":
      w.u32(0);
      break;
    case "cell":
      w.u32(1);
      w.len(v.v.length);
      for (const e0 of v.v) {
        writeCellStep(w, e0, t);
      }
      break;
    case "hf":
      w.u32(2);
      w.u32(v.v);
      break;
    case "note":
      w.u32(3);
      writeStoryLocNote(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of StoryLoc`);
  }
}
function readStoryLoc(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "body" };
      break;
    case 1:
      out = { t: "cell", v: r.list(24, () => readCellStep(r, t)) };
      break;
    case 2:
      out = { t: "hf", v: r.u32() };
      break;
    case 3:
      out = Object.assign(readStoryLocNote(r, t), { t: "note" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of StoryLoc`);
  }
  return out;
}
function writeCellStep(w, v, t) {
  void t;
  w.u32(v.table);
  w.u32(v.row);
  w.u32(v.cell);
}
function readCellStep(r, t) {
  void t;
  const f_table = r.u32();
  const f_row = r.u32();
  const f_cell = r.u32();
  const o = { table: f_table, row: f_row, cell: f_cell };
  return o;
}
function writeBookmarkInfo(w, v, t) {
  void t;
  w.bitmap([!!v.hidden]);
  w.utf16(v.name);
  w.utf16(v.text);
}
function readBookmarkInfo(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_name = r.utf16();
  const f_hidden = bitAt(bm, 0);
  const f_text = r.utf16();
  const o = { name: f_name, hidden: f_hidden, text: f_text };
  return o;
}
function writeTupPasteModeOptListPasteMode(w, v, t) {
  void t;
  w.bitmap([v.f1 !== void 0]);
  writePasteMode(w, v.f0, t);
  if (v.f1 !== void 0) {
    writeListPasteMode(w, v.f1, t);
  }
}
function readTupPasteModeOptListPasteMode(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = readPasteMode(r, t);
  let f_f1;
  if (bitAt(bm, 0)) f_f1 = readListPasteMode(r, t);
  const o = { f0: f_f0 };
  if (f_f1 !== void 0) o.f1 = f_f1;
  return o;
}
function writePasteOptions(w, v, t) {
  void t;
  w.bitmap([v.current !== void 0]);
  w.len(v.modes.length);
  for (const e0 of v.modes) {
    writePasteMode(w, e0, t);
  }
  w.len(v.list.length);
  for (const e0 of v.list) {
    writeListPasteMode(w, e0, t);
  }
  if (v.current !== void 0) {
    writeTupPasteModeOptListPasteMode(w, v.current, t);
  }
}
function readPasteOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_modes = r.list(8, () => readPasteMode(r, t));
  const f_list = r.list(8, () => readListPasteMode(r, t));
  let f_current;
  if (bitAt(bm, 0)) f_current = readTupPasteModeOptListPasteMode(r, t);
  const o = { modes: f_modes, list: f_list };
  if (f_current !== void 0) o.current = f_current;
  return o;
}
function writeSpecialFormats(w, v, t) {
  void t;
  w.bitmap([!!v.link]);
  w.len(v.formats.length);
  for (const e0 of v.formats) {
    writePasteSpecialFormat(w, e0, t);
  }
  w.utf16(v.source);
}
function readSpecialFormats(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_formats = r.list(8, () => readPasteSpecialFormat(r, t));
  const f_link = bitAt(bm, 0);
  const f_source = r.utf16();
  const o = { formats: f_formats, link: f_link, source: f_source };
  return o;
}
function writePasteRange(w, v, t) {
  void t;
  writeDocPosition(w, v.start, t);
  writeDocPosition(w, v.end, t);
  w.u32(v.first);
  w.u32(v.last);
  w.len(v.marked.length);
  for (const e0 of v.marked) {
    w.u32(e0);
  }
}
function readPasteRange(r, t) {
  void t;
  const f_start = readDocPosition(r, t);
  const f_end = readDocPosition(r, t);
  const f_first = r.u32();
  const f_last = r.u32();
  const f_marked = r.list(8, () => r.u32());
  const o = { start: f_start, end: f_end, first: f_first, last: f_last, marked: f_marked };
  return o;
}
function writeDocumentComment(w, v, t) {
  void t;
  w.bitmap([v.author !== void 0]);
  w.f64(v.id);
  if (v.author !== void 0) {
    w.utf16(v.author);
  }
  w.utf16(v.text);
}
function readDocumentComment(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_id = r.f64();
  let f_author;
  if (bitAt(bm, 0)) f_author = r.utf16();
  const f_text = r.utf16();
  const o = { id: f_id, text: f_text };
  if (f_author !== void 0) o.author = f_author;
  return o;
}
function writePaneItem(w, v, t) {
  void t;
  w.bitmap([!!v.hidden, !!v.selected]);
  w.utf16(v.key);
  w.utf16(v.name);
  writePaneKind(w, v.kind, t);
}
function readPaneItem(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_key = r.utf16();
  const f_name = r.utf16();
  const f_hidden = bitAt(bm, 0);
  const f_selected = bitAt(bm, 1);
  const f_kind = readPaneKind(r, t);
  const o = { key: f_key, name: f_name, hidden: f_hidden, selected: f_selected, kind: f_kind };
  return o;
}
var PANE_KIND_TAGS = ["image", "textbox", "shape", "group"];
var PANE_KIND_INDEX = new Map(PANE_KIND_TAGS.map((s, i) => [s, i]));
function writePaneKind(w, v, t) {
  void t;
  w.u32(tagIndex("PaneKind", PANE_KIND_INDEX, v));
}
function readPaneKind(r, t) {
  void t;
  return PANE_KIND_TAGS[r.tag("PaneKind", PANE_KIND_TAGS.length)];
}
function writeObjectState(w, v, t) {
  void t;
  w.bitmap([!!v.inline, !!v.flipH, !!v.flipV, !!v.lockAspect, !!v.moveWithText, !!v.lockAnchor, !!v.decorative, !!v.editingText, v.text !== void 0, !!v.linkNext, !!v.linkPrevious]);
  writePaneKind(w, v.kind, t);
  w.utf16(v.wrap);
  w.f64(v.cx);
  w.f64(v.cy);
  w.f64(v.rot);
  w.utf16(v.name);
  w.utf16(v.altText);
  w.utf16(v.geometry);
  w.u32(v.styleIndex);
  if (v.text !== void 0) {
    writeTextState(w, v.text, t);
  }
  writePictureFormat(w, v.format, t);
}
function readObjectState(r, t) {
  void t;
  const bm = r.bitmap(11);
  const f_kind = readPaneKind(r, t);
  const f_inline = bitAt(bm, 0);
  const f_wrap = r.utf16();
  const f_cx = r.f64();
  const f_cy = r.f64();
  const f_rot = r.f64();
  const f_flip_h = bitAt(bm, 1);
  const f_flip_v = bitAt(bm, 2);
  const f_lock_aspect = bitAt(bm, 3);
  const f_move_with_text = bitAt(bm, 4);
  const f_lock_anchor = bitAt(bm, 5);
  const f_name = r.utf16();
  const f_alt_text = r.utf16();
  const f_decorative = bitAt(bm, 6);
  const f_geometry = r.utf16();
  const f_style_index = r.u32();
  const f_editing_text = bitAt(bm, 7);
  let f_text;
  if (bitAt(bm, 8)) f_text = readTextState(r, t);
  const f_link_next = bitAt(bm, 9);
  const f_link_previous = bitAt(bm, 10);
  const f_format = readPictureFormat(r, t);
  const o = { kind: f_kind, inline: f_inline, wrap: f_wrap, cx: f_cx, cy: f_cy, rot: f_rot, flipH: f_flip_h, flipV: f_flip_v, lockAspect: f_lock_aspect, moveWithText: f_move_with_text, lockAnchor: f_lock_anchor, name: f_name, altText: f_alt_text, decorative: f_decorative, geometry: f_geometry, styleIndex: f_style_index, editingText: f_editing_text, linkNext: f_link_next, linkPrevious: f_link_previous, format: f_format };
  if (f_text !== void 0) o.text = f_text;
  return o;
}
function writeTextState(w, v, t) {
  void t;
  w.bitmap([!!v.wrap, !!v.upright]);
  w.len(v.marginsEmu.length);
  for (const e0 of v.marginsEmu) {
    w.f64(e0);
  }
  w.utf16(v.anchor);
  w.utf16(v.direction);
  w.utf16(v.autofit);
}
function readTextState(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_margins_emu = r.list(64, () => r.f64());
  const f_anchor = r.utf16();
  const f_direction = r.utf16();
  const f_wrap = bitAt(bm, 0);
  const f_autofit = r.utf16();
  const f_upright = bitAt(bm, 1);
  const o = { marginsEmu: f_margins_emu, anchor: f_anchor, direction: f_direction, wrap: f_wrap, autofit: f_autofit, upright: f_upright };
  return o;
}
function writeNullableBoxPicLine(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePicLine(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullableBoxPicLine`);
  }
}
function readNullableBoxPicLine(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPicLine(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullableBoxPicLine`);
  }
  return out;
}
function writePictureFormat(w, v, t) {
  void t;
  w.bitmap([!!v.inline, v.posH !== void 0, v.posV !== void 0, v.sizeRelH !== void 0, v.sizeRelV !== void 0, !!v.locked, !!v.layoutInCell, !!v.allowOverlap, !!v.behindDoc, v.relativeHeight !== void 0, v.polygon !== void 0, !!v.noChangeAspect, !!v.flipH, !!v.flipV, v.adj !== void 0, v.custGeom !== void 0, v.line !== void 0, v.threeD !== void 0, v.embed !== void 0]);
  w.utf16(v.wrap);
  w.utf16(v.wrapText);
  writeDist(w, v.dist, t);
  if (v.posH !== void 0) {
    writePicPos(w, v.posH, t);
  }
  if (v.posV !== void 0) {
    writePicPos(w, v.posV, t);
  }
  w.f64(v.cx);
  w.f64(v.cy);
  if (v.sizeRelH !== void 0) {
    writeSizeRel(w, v.sizeRelH, t);
  }
  if (v.sizeRelV !== void 0) {
    writeSizeRel(w, v.sizeRelV, t);
  }
  writeLtrb(w, v.effectExtent, t);
  if (v.relativeHeight !== void 0) {
    w.f64(v.relativeHeight);
  }
  if (v.polygon !== void 0) {
    writeWrapPolygon(w, v.polygon, t);
  }
  writeDocPr(w, v.docPr, t);
  w.f64(v.rot);
  writeLtrb(w, v.srcRect, t);
  w.utf16(v.geom);
  if (v.adj !== void 0) {
    w.len(v.adj.length);
    for (const e0 of v.adj) {
      writeTupUtf16F64(w, e0, t);
    }
  }
  if (v.custGeom !== void 0) {
    w.bool(v.custGeom);
  }
  if (v.line !== void 0) {
    writeNullableBoxPicLine(w, v.line, t);
  }
  writePicEffects(w, v.effects, t);
  if (v.threeD !== void 0) {
    writePic3D(w, v.threeD, t);
  }
  writePicBlipFx(w, v.blip, t);
  if (v.embed !== void 0) {
    w.utf16(v.embed);
  }
}
function readPictureFormat(r, t) {
  void t;
  const bm = r.bitmap(19);
  const f_inline = bitAt(bm, 0);
  const f_wrap = r.utf16();
  const f_wrap_text = r.utf16();
  const f_dist = readDist(r, t);
  let f_pos_h;
  if (bitAt(bm, 1)) f_pos_h = readPicPos(r, t);
  let f_pos_v;
  if (bitAt(bm, 2)) f_pos_v = readPicPos(r, t);
  const f_cx = r.f64();
  const f_cy = r.f64();
  let f_size_rel_h;
  if (bitAt(bm, 3)) f_size_rel_h = readSizeRel(r, t);
  let f_size_rel_v;
  if (bitAt(bm, 4)) f_size_rel_v = readSizeRel(r, t);
  const f_effect_extent = readLtrb(r, t);
  const f_locked = bitAt(bm, 5);
  const f_layout_in_cell = bitAt(bm, 6);
  const f_allow_overlap = bitAt(bm, 7);
  const f_behind_doc = bitAt(bm, 8);
  let f_relative_height;
  if (bitAt(bm, 9)) f_relative_height = r.f64();
  let f_polygon;
  if (bitAt(bm, 10)) f_polygon = readWrapPolygon(r, t);
  const f_doc_pr = readDocPr(r, t);
  const f_no_change_aspect = bitAt(bm, 11);
  const f_rot = r.f64();
  const f_flip_h = bitAt(bm, 12);
  const f_flip_v = bitAt(bm, 13);
  const f_src_rect = readLtrb(r, t);
  const f_geom = r.utf16();
  let f_adj;
  if (bitAt(bm, 14)) f_adj = r.list(72, () => readTupUtf16F64(r, t));
  let f_cust_geom;
  if (bitAt(bm, 15)) f_cust_geom = r.bool();
  let f_line;
  if (bitAt(bm, 16)) f_line = readNullableBoxPicLine(r, t);
  const f_effects = readPicEffects(r, t);
  let f_three_d;
  if (bitAt(bm, 17)) f_three_d = readPic3D(r, t);
  const f_blip = readPicBlipFx(r, t);
  let f_embed;
  if (bitAt(bm, 18)) f_embed = r.utf16();
  const o = { inline: f_inline, wrap: f_wrap, wrapText: f_wrap_text, dist: f_dist, cx: f_cx, cy: f_cy, effectExtent: f_effect_extent, locked: f_locked, layoutInCell: f_layout_in_cell, allowOverlap: f_allow_overlap, behindDoc: f_behind_doc, docPr: f_doc_pr, noChangeAspect: f_no_change_aspect, rot: f_rot, flipH: f_flip_h, flipV: f_flip_v, srcRect: f_src_rect, geom: f_geom, effects: f_effects, blip: f_blip };
  if (f_pos_h !== void 0) o.posH = f_pos_h;
  if (f_pos_v !== void 0) o.posV = f_pos_v;
  if (f_size_rel_h !== void 0) o.sizeRelH = f_size_rel_h;
  if (f_size_rel_v !== void 0) o.sizeRelV = f_size_rel_v;
  if (f_relative_height !== void 0) o.relativeHeight = f_relative_height;
  if (f_polygon !== void 0) o.polygon = f_polygon;
  if (f_adj !== void 0) o.adj = f_adj;
  if (f_cust_geom !== void 0) o.custGeom = f_cust_geom;
  if (f_line !== void 0) o.line = f_line;
  if (f_three_d !== void 0) o.threeD = f_three_d;
  if (f_embed !== void 0) o.embed = f_embed;
  return o;
}
function writeDist(w, v, t) {
  void t;
  w.f64(v.t);
  w.f64(v.b);
  w.f64(v.l);
  w.f64(v.r);
}
function readDist(r, t) {
  void t;
  const f_t = r.f64();
  const f_b = r.f64();
  const f_l = r.f64();
  const f_r = r.f64();
  const o = { t: f_t, b: f_b, l: f_l, r: f_r };
  return o;
}
function writePicPos(w, v, t) {
  void t;
  w.bitmap([v.align !== void 0, v.offset !== void 0, v.pct !== void 0, v.fallback !== void 0]);
  w.utf16(v.relativeFrom);
  if (v.align !== void 0) {
    w.utf16(v.align);
  }
  if (v.offset !== void 0) {
    w.f64(v.offset);
  }
  if (v.pct !== void 0) {
    w.f64(v.pct);
  }
  if (v.fallback !== void 0) {
    w.f64(v.fallback);
  }
}
function readPicPos(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_relative_from = r.utf16();
  let f_align;
  if (bitAt(bm, 0)) f_align = r.utf16();
  let f_offset;
  if (bitAt(bm, 1)) f_offset = r.f64();
  let f_pct;
  if (bitAt(bm, 2)) f_pct = r.f64();
  let f_fallback;
  if (bitAt(bm, 3)) f_fallback = r.f64();
  const o = { relativeFrom: f_relative_from };
  if (f_align !== void 0) o.align = f_align;
  if (f_offset !== void 0) o.offset = f_offset;
  if (f_pct !== void 0) o.pct = f_pct;
  if (f_fallback !== void 0) o.fallback = f_fallback;
  return o;
}
function writeSizeRel(w, v, t) {
  void t;
  w.utf16(v.relativeFrom);
  w.f64(v.pct);
}
function readSizeRel(r, t) {
  void t;
  const f_relative_from = r.utf16();
  const f_pct = r.f64();
  const o = { relativeFrom: f_relative_from, pct: f_pct };
  return o;
}
function writeLtrb(w, v, t) {
  void t;
  w.f64(v.l);
  w.f64(v.t);
  w.f64(v.r);
  w.f64(v.b);
}
function readLtrb(r, t) {
  void t;
  const f_l = r.f64();
  const f_t = r.f64();
  const f_r = r.f64();
  const f_b = r.f64();
  const o = { l: f_l, t: f_t, r: f_r, b: f_b };
  return o;
}
function writeWrapPolygon(w, v, t) {
  void t;
  w.bitmap([!!v.edited]);
  w.len(v.pts.length);
  for (const e0 of v.pts) {
    writeTupF64F64(w, e0, t);
  }
}
function readWrapPolygon(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_edited = bitAt(bm, 0);
  const f_pts = r.list(128, () => readTupF64F64(r, t));
  const o = { edited: f_edited, pts: f_pts };
  return o;
}
function writeDocPr(w, v, t) {
  void t;
  w.bitmap([v.id !== void 0, v.name !== void 0, v.descr !== void 0, v.title !== void 0, v.hidden !== void 0, v.decorative !== void 0]);
  if (v.id !== void 0) {
    w.utf16(v.id);
  }
  if (v.name !== void 0) {
    w.utf16(v.name);
  }
  if (v.descr !== void 0) {
    w.utf16(v.descr);
  }
  if (v.title !== void 0) {
    w.utf16(v.title);
  }
  if (v.hidden !== void 0) {
    w.bool(v.hidden);
  }
  if (v.decorative !== void 0) {
    w.bool(v.decorative);
  }
}
function readDocPr(r, t) {
  void t;
  const bm = r.bitmap(6);
  let f_id;
  if (bitAt(bm, 0)) f_id = r.utf16();
  let f_name;
  if (bitAt(bm, 1)) f_name = r.utf16();
  let f_descr;
  if (bitAt(bm, 2)) f_descr = r.utf16();
  let f_title;
  if (bitAt(bm, 3)) f_title = r.utf16();
  let f_hidden;
  if (bitAt(bm, 4)) f_hidden = r.bool();
  let f_decorative;
  if (bitAt(bm, 5)) f_decorative = r.bool();
  const o = {};
  if (f_id !== void 0) o.id = f_id;
  if (f_name !== void 0) o.name = f_name;
  if (f_descr !== void 0) o.descr = f_descr;
  if (f_title !== void 0) o.title = f_title;
  if (f_hidden !== void 0) o.hidden = f_hidden;
  if (f_decorative !== void 0) o.decorative = f_decorative;
  return o;
}
function writePicEffects(w, v, t) {
  void t;
  w.bitmap([v.shadow !== void 0, v.reflection !== void 0, v.glow !== void 0, v.softEdge !== void 0, v.otherRaw !== void 0]);
  if (v.shadow !== void 0) {
    writePicShadow(w, v.shadow, t);
  }
  if (v.reflection !== void 0) {
    writePicReflection(w, v.reflection, t);
  }
  if (v.glow !== void 0) {
    writePicGlow(w, v.glow, t);
  }
  if (v.softEdge !== void 0) {
    w.f64(v.softEdge);
  }
  if (v.otherRaw !== void 0) {
    w.len(v.otherRaw.length);
    for (const e0 of v.otherRaw) {
      w.utf16(e0);
    }
  }
}
function readPicEffects(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_shadow;
  if (bitAt(bm, 0)) f_shadow = readPicShadow(r, t);
  let f_reflection;
  if (bitAt(bm, 1)) f_reflection = readPicReflection(r, t);
  let f_glow;
  if (bitAt(bm, 2)) f_glow = readPicGlow(r, t);
  let f_soft_edge;
  if (bitAt(bm, 3)) f_soft_edge = r.f64();
  let f_other_raw;
  if (bitAt(bm, 4)) f_other_raw = r.list(8, () => r.utf16());
  const o = {};
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_reflection !== void 0) o.reflection = f_reflection;
  if (f_glow !== void 0) o.glow = f_glow;
  if (f_soft_edge !== void 0) o.softEdge = f_soft_edge;
  if (f_other_raw !== void 0) o.otherRaw = f_other_raw;
  return o;
}
function writeTupPicColorPicColor(w, v, t) {
  void t;
  writePicColor(w, v.f0, t);
  writePicColor(w, v.f1, t);
}
function readTupPicColorPicColor(r, t) {
  void t;
  const f_f0 = readPicColor(r, t);
  const f_f1 = readPicColor(r, t);
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writePicBlipFx(w, v, t) {
  void t;
  w.bitmap([v.alphaModFix !== void 0, v.lum !== void 0, v.grayscl !== void 0, v.biLevel !== void 0, v.duotone !== void 0, v.clrChange !== void 0, v.a14 !== void 0]);
  if (v.alphaModFix !== void 0) {
    w.f64(v.alphaModFix);
  }
  if (v.lum !== void 0) {
    writeBlipLum(w, v.lum, t);
  }
  if (v.grayscl !== void 0) {
    w.bool(v.grayscl);
  }
  if (v.biLevel !== void 0) {
    w.f64(v.biLevel);
  }
  if (v.duotone !== void 0) {
    writeTupPicColorPicColor(w, v.duotone, t);
  }
  if (v.clrChange !== void 0) {
    writeClrChange(w, v.clrChange, t);
  }
  if (v.a14 !== void 0) {
    writeA14Props(w, v.a14, t);
  }
}
function readPicBlipFx(r, t) {
  void t;
  const bm = r.bitmap(7);
  let f_alpha_mod_fix;
  if (bitAt(bm, 0)) f_alpha_mod_fix = r.f64();
  let f_lum;
  if (bitAt(bm, 1)) f_lum = readBlipLum(r, t);
  let f_grayscl;
  if (bitAt(bm, 2)) f_grayscl = r.bool();
  let f_bi_level;
  if (bitAt(bm, 3)) f_bi_level = r.f64();
  let f_duotone;
  if (bitAt(bm, 4)) f_duotone = readTupPicColorPicColor(r, t);
  let f_clr_change;
  if (bitAt(bm, 5)) f_clr_change = readClrChange(r, t);
  let f_a14;
  if (bitAt(bm, 6)) f_a14 = readA14Props(r, t);
  const o = {};
  if (f_alpha_mod_fix !== void 0) o.alphaModFix = f_alpha_mod_fix;
  if (f_lum !== void 0) o.lum = f_lum;
  if (f_grayscl !== void 0) o.grayscl = f_grayscl;
  if (f_bi_level !== void 0) o.biLevel = f_bi_level;
  if (f_duotone !== void 0) o.duotone = f_duotone;
  if (f_clr_change !== void 0) o.clrChange = f_clr_change;
  if (f_a14 !== void 0) o.a14 = f_a14;
  return o;
}
function writeBlipLum(w, v, t) {
  void t;
  w.bitmap([v.bright !== void 0, v.contrast !== void 0]);
  if (v.bright !== void 0) {
    w.f64(v.bright);
  }
  if (v.contrast !== void 0) {
    w.f64(v.contrast);
  }
}
function readBlipLum(r, t) {
  void t;
  const bm = r.bitmap(2);
  let f_bright;
  if (bitAt(bm, 0)) f_bright = r.f64();
  let f_contrast;
  if (bitAt(bm, 1)) f_contrast = r.f64();
  const o = {};
  if (f_bright !== void 0) o.bright = f_bright;
  if (f_contrast !== void 0) o.contrast = f_contrast;
  return o;
}
function writeClrChange(w, v, t) {
  void t;
  w.bitmap([v.useA !== void 0]);
  writePicColor(w, v.from, t);
  writePicColor(w, v.to, t);
  if (v.useA !== void 0) {
    w.bool(v.useA);
  }
}
function readClrChange(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_from = readPicColor(r, t);
  const f_to = readPicColor(r, t);
  let f_use_a;
  if (bitAt(bm, 0)) f_use_a = r.bool();
  const o = { from: f_from, to: f_to };
  if (f_use_a !== void 0) o.useA = f_use_a;
  return o;
}
function writeA14Props(w, v, t) {
  void t;
  w.bitmap([v.layerRid !== void 0, v.saturation !== void 0, v.colorTemp !== void 0, v.sharpen !== void 0, v.bright !== void 0, v.contrast !== void 0, v.otherRaw !== void 0]);
  if (v.layerRid !== void 0) {
    w.utf16(v.layerRid);
  }
  if (v.saturation !== void 0) {
    w.f64(v.saturation);
  }
  if (v.colorTemp !== void 0) {
    w.f64(v.colorTemp);
  }
  if (v.sharpen !== void 0) {
    w.f64(v.sharpen);
  }
  if (v.bright !== void 0) {
    w.f64(v.bright);
  }
  if (v.contrast !== void 0) {
    w.f64(v.contrast);
  }
  if (v.otherRaw !== void 0) {
    w.len(v.otherRaw.length);
    for (const e0 of v.otherRaw) {
      w.utf16(e0);
    }
  }
}
function readA14Props(r, t) {
  void t;
  const bm = r.bitmap(7);
  let f_layer_rid;
  if (bitAt(bm, 0)) f_layer_rid = r.utf16();
  let f_saturation;
  if (bitAt(bm, 1)) f_saturation = r.f64();
  let f_color_temp;
  if (bitAt(bm, 2)) f_color_temp = r.f64();
  let f_sharpen;
  if (bitAt(bm, 3)) f_sharpen = r.f64();
  let f_bright;
  if (bitAt(bm, 4)) f_bright = r.f64();
  let f_contrast;
  if (bitAt(bm, 5)) f_contrast = r.f64();
  let f_other_raw;
  if (bitAt(bm, 6)) f_other_raw = r.list(8, () => r.utf16());
  const o = {};
  if (f_layer_rid !== void 0) o.layerRid = f_layer_rid;
  if (f_saturation !== void 0) o.saturation = f_saturation;
  if (f_color_temp !== void 0) o.colorTemp = f_color_temp;
  if (f_sharpen !== void 0) o.sharpen = f_sharpen;
  if (f_bright !== void 0) o.bright = f_bright;
  if (f_contrast !== void 0) o.contrast = f_contrast;
  if (f_other_raw !== void 0) o.otherRaw = f_other_raw;
  return o;
}
function writeQueryError(w, v, t) {
  void t;
  switch (v.t) {
    case "pattern":
      w.u32(0);
      break;
    case "special":
      w.u32(1);
      w.utf16(v.v);
      break;
    case "syntax":
      w.u32(2);
      w.utf16(v.v);
      break;
    case "unsupported":
      w.u32(3);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of QueryError`);
  }
}
function readQueryError(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "pattern" };
      break;
    case 1:
      out = { t: "special", v: r.utf16() };
      break;
    case 2:
      out = { t: "syntax", v: r.utf16() };
      break;
    case 3:
      out = { t: "unsupported" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of QueryError`);
  }
  return out;
}
function writeTupSearchLocU32U32(w, v, t) {
  void t;
  writeSearchLoc(w, v.f0, t);
  w.u32(v.f1);
  w.u32(v.f2);
}
function readTupSearchLocU32U32(r, t) {
  void t;
  const f_f0 = readSearchLoc(r, t);
  const f_f1 = r.u32();
  const f_f2 = r.u32();
  const o = { f0: f_f0, f1: f_f1, f2: f_f2 };
  return o;
}
function writeSearchLocBody(w, v, t) {
  void t;
  w.u32(v.para);
}
function readSearchLocBody(r, t) {
  void t;
  const f_para = r.u32();
  const o = { para: f_para };
  return o;
}
function writeSearchLocCell(w, v, t) {
  void t;
  w.u32(v.anchor);
  w.len(v.hops.length);
  for (const e0 of v.hops) {
    writeCellHop(w, e0, t);
  }
  w.u32(v.para);
}
function readSearchLocCell(r, t) {
  void t;
  const f_anchor = r.u32();
  const f_hops = r.list(24, () => readCellHop(r, t));
  const f_para = r.u32();
  const o = { anchor: f_anchor, hops: f_hops, para: f_para };
  return o;
}
function writeSearchLoc(w, v, t) {
  void t;
  switch (v.t) {
    case "body":
      w.u32(0);
      writeSearchLocBody(w, v, t);
      break;
    case "cell":
      w.u32(1);
      writeSearchLocCell(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of SearchLoc`);
  }
}
function readSearchLoc(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readSearchLocBody(r, t), { t: "body" });
      break;
    case 1:
      out = Object.assign(readSearchLocCell(r, t), { t: "cell" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SearchLoc`);
  }
  return out;
}
function writeTupHfKindHfSlot(w, v, t) {
  void t;
  writeHfKind(w, v.f0, t);
  writeHfSlot(w, v.f1, t);
}
function readTupHfKindHfSlot(r, t) {
  void t;
  const f_f0 = readHfKind(r, t);
  const f_f1 = readHfSlot(r, t);
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeHeaderFooterOptions(w, v, t) {
  void t;
  w.bitmap([v.part !== void 0, !!v.differentFirstPage, !!v.differentOddEven, !!v.linkToPrevious]);
  w.u32(v.section);
  w.u32(v.sectionCount);
  if (v.part !== void 0) {
    writeTupHfKindHfSlot(w, v.part, t);
  }
  w.f64(v.headerDistance);
  w.f64(v.footerDistance);
}
function readHeaderFooterOptions(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_section = r.u32();
  const f_section_count = r.u32();
  let f_part;
  if (bitAt(bm, 0)) f_part = readTupHfKindHfSlot(r, t);
  const f_different_first_page = bitAt(bm, 1);
  const f_different_odd_even = bitAt(bm, 2);
  const f_header_distance = r.f64();
  const f_footer_distance = r.f64();
  const f_link_to_previous = bitAt(bm, 3);
  const o = { section: f_section, sectionCount: f_section_count, differentFirstPage: f_different_first_page, differentOddEven: f_different_odd_even, headerDistance: f_header_distance, footerDistance: f_footer_distance, linkToPrevious: f_link_to_previous };
  if (f_part !== void 0) o.part = f_part;
  return o;
}
function writePageNumberFormat(w, v, t) {
  void t;
  w.bitmap([v.chapter !== void 0, v.start !== void 0]);
  w.utf16(v.format);
  if (v.chapter !== void 0) {
    writeTupF64Utf16(w, v.chapter, t);
  }
  if (v.start !== void 0) {
    w.f64(v.start);
  }
}
function readPageNumberFormat(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_format = r.utf16();
  let f_chapter;
  if (bitAt(bm, 0)) f_chapter = readTupF64Utf16(r, t);
  let f_start;
  if (bitAt(bm, 1)) f_start = r.f64();
  const o = { format: f_format };
  if (f_chapter !== void 0) o.chapter = f_chapter;
  if (f_start !== void 0) o.start = f_start;
  return o;
}
function writeTupUtf16Utf16(w, v, t) {
  void t;
  w.utf16(v.f0);
  w.utf16(v.f1);
}
function readTupUtf16Utf16(r, t) {
  void t;
  const f_f0 = r.utf16();
  const f_f1 = r.utf16();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeF9Result(w, v, t) {
  void t;
  switch (v.t) {
    case "bool":
      w.u32(0);
      w.bool(v.v);
      break;
    case "count":
      w.u32(1);
      w.u32(v.v);
      break;
    case "find":
      w.u32(2);
      writeFindOutcome(w, v, t);
      break;
    case "replace":
      w.u32(3);
      writeReplaceOutcome(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of F9Result`);
  }
}
function readF9Result(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "bool", v: r.bool() };
      break;
    case 1:
      out = { t: "count", v: r.u32() };
      break;
    case 2:
      out = Object.assign(readFindOutcome(r, t), { t: "find" });
      break;
    case 3:
      out = Object.assign(readReplaceOutcome(r, t), { t: "replace" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of F9Result`);
  }
  return out;
}
function writeFindOutcome(w, v, t) {
  void t;
  w.bitmap([!!v.found, !!v.wrapped, v.error !== void 0, !!v.budget]);
  if (v.error !== void 0) {
    writeQueryError(w, v.error, t);
  }
}
function readFindOutcome(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_found = bitAt(bm, 0);
  const f_wrapped = bitAt(bm, 1);
  let f_error;
  if (bitAt(bm, 2)) f_error = readQueryError(r, t);
  const f_budget = bitAt(bm, 3);
  const o = { found: f_found, wrapped: f_wrapped, budget: f_budget };
  if (f_error !== void 0) o.error = f_error;
  return o;
}
function writeReplaceOutcome(w, v, t) {
  void t;
  w.bitmap([!!v.replaced]);
  writeFindOutcome(w, v.find, t);
  w.u32(v.count);
}
function readReplaceOutcome(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_find = readFindOutcome(r, t);
  const f_replaced = bitAt(bm, 0);
  const f_count = r.u32();
  const o = { find: f_find, replaced: f_replaced, count: f_count };
  return o;
}
function writeHeadingInfo(w, v, t) {
  void t;
  w.u32(v.index);
  w.f64(v.level);
  w.utf16(v.text);
  w.u32(v.para);
}
function readHeadingInfo(r, t) {
  void t;
  const f_index = r.u32();
  const f_level = r.f64();
  const f_text = r.utf16();
  const f_para = r.u32();
  const o = { index: f_index, level: f_level, text: f_text, para: f_para };
  return o;
}
function writeSearchResult(w, v, t) {
  void t;
  w.bitmap([!!v.inTable]);
  w.u32(v.index);
  w.u32(v.start);
  w.u32(v.end);
  writeSnippet(w, v.snippet, t);
  w.i32(v.heading);
  writeSearchLoc(w, v.loc, t);
}
function readSearchResult(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_index = r.u32();
  const f_start = r.u32();
  const f_end = r.u32();
  const f_snippet = readSnippet(r, t);
  const f_heading = r.i32();
  const f_in_table = bitAt(bm, 0);
  const f_loc = readSearchLoc(r, t);
  const o = { index: f_index, start: f_start, end: f_end, snippet: f_snippet, heading: f_heading, inTable: f_in_table, loc: f_loc };
  return o;
}
function writeSnippet(w, v, t) {
  void t;
  w.utf16(v.before);
  w.utf16(v.match);
  w.utf16(v.after);
}
function readSnippet(r, t) {
  void t;
  const f_before = r.utf16();
  const f_match = r.utf16();
  const f_after = r.utf16();
  const o = { before: f_before, match: f_match, after: f_after };
  return o;
}
function writeTupU32CellHop(w, v, t) {
  void t;
  w.u32(v.f0);
  writeCellHop(w, v.f1, t);
}
function readTupU32CellHop(r, t) {
  void t;
  const f_f0 = r.u32();
  const f_f1 = readCellHop(r, t);
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeNoteRefLoc(w, v, t) {
  void t;
  w.bitmap([!!v.footnote, v.cell !== void 0]);
  w.f64(v.id);
  w.u32(v.para);
  if (v.cell !== void 0) {
    writeTupU32CellHop(w, v.cell, t);
  }
  w.u32(v.offset);
  w.len(v.key.length);
  for (const e0 of v.key) {
    w.f64(e0);
  }
}
function readNoteRefLoc(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_footnote = bitAt(bm, 0);
  const f_id = r.f64();
  const f_para = r.u32();
  let f_cell;
  if (bitAt(bm, 1)) f_cell = readTupU32CellHop(r, t);
  const f_offset = r.u32();
  const f_key = r.list(64, () => r.f64());
  const o = { footnote: f_footnote, id: f_id, para: f_para, offset: f_offset, key: f_key };
  if (f_cell !== void 0) o.cell = f_cell;
  return o;
}
function writeNoteOptions(w, v, t) {
  void t;
  w.bitmap([v.columns !== void 0]);
  w.utf16(v.position);
  w.utf16(v.numberFormat);
  w.f64(v.startAt);
  w.utf16(v.restart);
  if (v.columns !== void 0) {
    w.f64(v.columns);
  }
}
function readNoteOptions(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_position = r.utf16();
  const f_number_format = r.utf16();
  const f_start_at = r.f64();
  const f_restart = r.utf16();
  let f_columns;
  if (bitAt(bm, 0)) f_columns = r.f64();
  const o = { position: f_position, numberFormat: f_number_format, startAt: f_start_at, restart: f_restart };
  if (f_columns !== void 0) o.columns = f_columns;
  return o;
}
function writeTupWatermarkInfoOptBytes(w, v, t) {
  void t;
  w.bitmap([v.f1 !== void 0]);
  writeWatermarkInfo(w, v.f0, t);
  if (v.f1 !== void 0) {
    w.bytes(v.f1);
  }
}
function readTupWatermarkInfoOptBytes(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_f0 = readWatermarkInfo(r, t);
  let f_f1;
  if (bitAt(bm, 0)) f_f1 = r.bytes();
  const o = { f0: f_f0 };
  if (f_f1 !== void 0) o.f1 = f_f1;
  return o;
}
function writeWatermarkInfo(w, v, t) {
  void t;
  switch (v.t) {
    case "text":
      w.u32(0);
      writeWatermarkTextInfo(w, v, t);
      break;
    case "picture":
      w.u32(1);
      writeWatermarkPictureInfo(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of WatermarkInfo`);
  }
}
function readWatermarkInfo(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readWatermarkTextInfo(r, t), { t: "text" });
      break;
    case 1:
      out = Object.assign(readWatermarkPictureInfo(r, t), { t: "picture" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of WatermarkInfo`);
  }
  return out;
}
function writeWatermarkTextInfo(w, v, t) {
  void t;
  w.bitmap([v.sizePt !== void 0, !!v.semitransparent]);
  w.utf16(v.kind);
  w.utf16(v.text);
  w.utf16(v.font);
  if (v.sizePt !== void 0) {
    w.f64(v.sizePt);
  }
  w.utf16(v.color);
  w.utf16(v.layout);
  w.f64(v.widthPt);
  w.f64(v.heightPt);
}
function readWatermarkTextInfo(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_kind = r.utf16();
  const f_text = r.utf16();
  const f_font = r.utf16();
  let f_size_pt;
  if (bitAt(bm, 0)) f_size_pt = r.f64();
  const f_color = r.utf16();
  const f_semitransparent = bitAt(bm, 1);
  const f_layout = r.utf16();
  const f_width_pt = r.f64();
  const f_height_pt = r.f64();
  const o = { kind: f_kind, text: f_text, font: f_font, color: f_color, semitransparent: f_semitransparent, layout: f_layout, widthPt: f_width_pt, heightPt: f_height_pt };
  if (f_size_pt !== void 0) o.sizePt = f_size_pt;
  return o;
}
function writeWatermarkPictureInfo(w, v, t) {
  void t;
  w.bitmap([!!v.washout]);
  w.utf16(v.kind);
  w.utf16(v.rid);
  w.utf16(v.title);
  w.f64(v.widthPt);
  w.f64(v.heightPt);
}
function readWatermarkPictureInfo(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = r.utf16();
  const f_rid = r.utf16();
  const f_title = r.utf16();
  const f_washout = bitAt(bm, 0);
  const f_width_pt = r.f64();
  const f_height_pt = r.f64();
  const o = { kind: f_kind, rid: f_rid, title: f_title, washout: f_washout, widthPt: f_width_pt, heightPt: f_height_pt };
  return o;
}
function writeWatermarkGalleryEntry(w, v, t) {
  void t;
  writeWatermarkGalleryItem(w, v.item, t);
  w.utf16(v.label);
  w.utf16(v.categoryLabel);
}
function readWatermarkGalleryEntry(r, t) {
  void t;
  const f_item = readWatermarkGalleryItem(r, t);
  const f_label = r.utf16();
  const f_category_label = r.utf16();
  const o = { item: f_item, label: f_label, categoryLabel: f_category_label };
  return o;
}
function writeWatermarkGalleryItem(w, v, t) {
  void t;
  w.utf16(v.id);
  w.utf16(v.category);
  w.utf16(v.textPt);
  w.utf16(v.textEn);
  w.utf16(v.textEs);
  writeWatermarkLayout(w, v.layout, t);
  w.len(v.boxPt.length);
  for (const e0 of v.boxPt) {
    w.f64(e0);
  }
  w.len(v.boxEn.length);
  for (const e0 of v.boxEn) {
    w.f64(e0);
  }
  w.len(v.boxEs.length);
  for (const e0 of v.boxEs) {
    w.f64(e0);
  }
}
function readWatermarkGalleryItem(r, t) {
  void t;
  const f_id = r.utf16();
  const f_category = r.utf16();
  const f_text_pt = r.utf16();
  const f_text_en = r.utf16();
  const f_text_es = r.utf16();
  const f_layout = readWatermarkLayout(r, t);
  const f_box_pt = r.list(64, () => r.f64());
  const f_box_en = r.list(64, () => r.f64());
  const f_box_es = r.list(64, () => r.f64());
  const o = { id: f_id, category: f_category, textPt: f_text_pt, textEn: f_text_en, textEs: f_text_es, layout: f_layout, boxPt: f_box_pt, boxEn: f_box_en, boxEs: f_box_es };
  return o;
}
function writeIndentInfo(w, v, t) {
  void t;
  w.f64(v.left);
  w.f64(v.right);
  w.f64(v.firstLine);
}
function readIndentInfo(r, t) {
  void t;
  const f_left = r.f64();
  const f_right = r.f64();
  const f_first_line = r.f64();
  const o = { left: f_left, right: f_right, firstLine: f_first_line };
  return o;
}
function writeOptManualHyphenation(w, v, t) {
  void t;
  w.bitmap([v.value !== void 0]);
  if (v.value !== void 0) {
    writeManualHyphenation(w, v.value, t);
  }
}
function readOptManualHyphenation(r, t) {
  void t;
  const bm = r.bitmap(1);
  let f_value;
  if (bitAt(bm, 0)) f_value = readManualHyphenation(r, t);
  const o = {};
  if (f_value !== void 0) o.value = f_value;
  return o;
}
function writeF10Result(w, v, t) {
  void t;
  switch (v.t) {
    case "unit":
      w.u32(0);
      break;
    case "bool":
      w.u32(1);
      w.bool(v.v);
      break;
    case "count":
      w.u32(2);
      w.u32(v.v);
      break;
    case "hyphenation":
      w.u32(3);
      writeOptManualHyphenation(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of F10Result`);
  }
}
function readF10Result(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "unit" };
      break;
    case 1:
      out = { t: "bool", v: r.bool() };
      break;
    case 2:
      out = { t: "count", v: r.u32() };
      break;
    case 3:
      out = Object.assign(readOptManualHyphenation(r, t), { t: "hyphenation" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of F10Result`);
  }
  return out;
}
function writeManualHyphenation(w, v, t) {
  void t;
  w.utf16(v.word);
  w.utf16(v.lang);
  w.len(v.points.length);
  for (const e0 of v.points) {
    w.u32(e0);
  }
  w.u32(v.suggested);
  w.u32(v.limit);
}
function readManualHyphenation(r, t) {
  void t;
  const f_word = r.utf16();
  const f_lang = r.utf16();
  const f_points = r.list(8, () => r.u32());
  const f_suggested = r.u32();
  const f_limit = r.u32();
  const o = { word: f_word, lang: f_lang, points: f_points, suggested: f_suggested, limit: f_limit };
  return o;
}
function writeCaptionLabelInfo(w, v, t) {
  void t;
  w.bitmap([!!v.builtIn]);
  w.utf16(v.name);
  writeCaptionPosition(w, v.position, t);
}
function readCaptionLabelInfo(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_name = r.utf16();
  const f_built_in = bitAt(bm, 0);
  const f_position = readCaptionPosition(r, t);
  const o = { name: f_name, builtIn: f_built_in, position: f_position };
  return o;
}
var CAPTION_TARGET_TAGS = ["table", "image"];
var CAPTION_TARGET_INDEX = new Map(CAPTION_TARGET_TAGS.map((s, i) => [s, i]));
function writeCaptionTarget(w, v, t) {
  void t;
  w.u32(tagIndex("CaptionTarget", CAPTION_TARGET_INDEX, v));
}
function readCaptionTarget(r, t) {
  void t;
  return CAPTION_TARGET_TAGS[r.tag("CaptionTarget", CAPTION_TARGET_TAGS.length)];
}
function writeCrossRefItem(w, v, t) {
  void t;
  w.utf16(v.id);
  w.utf16(v.text);
}
function readCrossRefItem(r, t) {
  void t;
  const f_id = r.utf16();
  const f_text = r.utf16();
  const o = { id: f_id, text: f_text };
  return o;
}
function writeManualHyphState(w, v, t) {
  void t;
  w.bitmap([v.to !== void 0, v.cur !== void 0]);
  writeDocPosition(w, v.from, t);
  if (v.to !== void 0) {
    writeDocPosition(w, v.to, t);
  }
  if (v.cur !== void 0) {
    writeManualHyphWord(w, v.cur, t);
  }
  w.u32(v.skipped);
}
function readManualHyphState(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_from = readDocPosition(r, t);
  let f_to;
  if (bitAt(bm, 0)) f_to = readDocPosition(r, t);
  let f_cur;
  if (bitAt(bm, 1)) f_cur = readManualHyphWord(r, t);
  const f_skipped = r.u32();
  const o = { from: f_from, skipped: f_skipped };
  if (f_to !== void 0) o.to = f_to;
  if (f_cur !== void 0) o.cur = f_cur;
  return o;
}
function writeManualHyphWord(w, v, t) {
  void t;
  w.u32(v.para);
  w.u32(v.start);
  w.u32(v.end);
  w.len(v.points.length);
  for (const e0 of v.points) {
    w.u32(e0);
  }
  w.u32(v.limit);
}
function readManualHyphWord(r, t) {
  void t;
  const f_para = r.u32();
  const f_start = r.u32();
  const f_end = r.u32();
  const f_points = r.list(8, () => r.u32());
  const f_limit = r.u32();
  const o = { para: f_para, start: f_start, end: f_end, points: f_points, limit: f_limit };
  return o;
}
function writeTupTocTemplateIdUtf16(w, v, t) {
  void t;
  writeTocTemplateId(w, v.f0, t);
  w.utf16(v.f1);
}
function readTupTocTemplateIdUtf16(r, t) {
  void t;
  const f_f0 = readTocTemplateId(r, t);
  const f_f1 = r.utf16();
  const o = { f0: f_f0, f1: f_f1 };
  return o;
}
function writeRevisionEntry(w, v, t) {
  void t;
  writeRevisionSpan(w, v.span, t);
  writeRevisionStory(w, v.story, t);
  writeStoryLoc(w, v.loc, t);
}
function readRevisionEntry(r, t) {
  void t;
  const f_span = readRevisionSpan(r, t);
  const f_story = readRevisionStory(r, t);
  const f_loc = readStoryLoc(r, t);
  const o = { span: f_span, story: f_story, loc: f_loc };
  return o;
}
function writeRevisionSpan(w, v, t) {
  void t;
  w.bitmap([v.date !== void 0, v.dateUtc !== void 0, v.move !== void 0, v.mark !== void 0, v.endPara !== void 0, v.old !== void 0, v.now !== void 0]);
  w.utf16(v.kind);
  w.utf16(v.author);
  if (v.date !== void 0) {
    w.utf16(v.date);
  }
  if (v.dateUtc !== void 0) {
    w.utf16(v.dateUtc);
  }
  if (v.move !== void 0) {
    w.bool(v.move);
  }
  if (v.mark !== void 0) {
    w.bool(v.mark);
  }
  w.f64(v.para);
  if (v.endPara !== void 0) {
    w.f64(v.endPara);
  }
  w.f64(v.start);
  w.f64(v.end);
  w.utf16(v.text);
  if (v.old !== void 0) {
    writeSpanProps(w, v.old, t);
  }
  if (v.now !== void 0) {
    writeSpanProps(w, v.now, t);
  }
}
function readRevisionSpan(r, t) {
  void t;
  const bm = r.bitmap(7);
  const f_kind = r.utf16();
  const f_author = r.utf16();
  let f_date;
  if (bitAt(bm, 0)) f_date = r.utf16();
  let f_date_utc;
  if (bitAt(bm, 1)) f_date_utc = r.utf16();
  let f_move;
  if (bitAt(bm, 2)) f_move = r.bool();
  let f_mark;
  if (bitAt(bm, 3)) f_mark = r.bool();
  const f_para = r.f64();
  let f_end_para;
  if (bitAt(bm, 4)) f_end_para = r.f64();
  const f_start = r.f64();
  const f_end = r.f64();
  const f_text = r.utf16();
  let f_old;
  if (bitAt(bm, 5)) f_old = readSpanProps(r, t);
  let f_now;
  if (bitAt(bm, 6)) f_now = readSpanProps(r, t);
  const o = { kind: f_kind, author: f_author, para: f_para, start: f_start, end: f_end, text: f_text };
  if (f_date !== void 0) o.date = f_date;
  if (f_date_utc !== void 0) o.dateUtc = f_date_utc;
  if (f_move !== void 0) o.move = f_move;
  if (f_mark !== void 0) o.mark = f_mark;
  if (f_end_para !== void 0) o.endPara = f_end_para;
  if (f_old !== void 0) o.old = f_old;
  if (f_now !== void 0) o.now = f_now;
  return o;
}
var REVISION_STORY_TAGS = ["body", "table", "header", "footer", "footnote", "endnote"];
var REVISION_STORY_INDEX = new Map(REVISION_STORY_TAGS.map((s, i) => [s, i]));
function writeRevisionStory(w, v, t) {
  void t;
  w.u32(tagIndex("RevisionStory", REVISION_STORY_INDEX, v));
}
function readRevisionStory(r, t) {
  void t;
  return REVISION_STORY_TAGS[r.tag("RevisionStory", REVISION_STORY_TAGS.length)];
}
function writeSpanProps(w, v, t) {
  void t;
  switch (v.t) {
    case "run":
      w.u32(0);
      writeRunProps(w, v, t);
      break;
    case "para":
      w.u32(1);
      writeParaProps(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of SpanProps`);
  }
}
function readSpanProps(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readRunProps(r, t), { t: "run" });
      break;
    case 1:
      out = Object.assign(readParaProps(r, t), { t: "para" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of SpanProps`);
  }
  return out;
}
function writeRunProps(w, v, t) {
  void t;
  w.bitmap([v.bold !== void 0, v.italic !== void 0, v.underline !== void 0, v.strike !== void 0, v.allCaps !== void 0, v.smallCaps !== void 0, v.underlineStyle !== void 0, v.underlineColor !== void 0, v.underlineTheme !== void 0, v.colorTheme !== void 0, v.hidden !== void 0, v.scalePct !== void 0, v.positionHalfPt !== void 0, v.kernHalfPt !== void 0, v.doubleStrike !== void 0, v.vertAlign !== void 0, v.szHalfPt !== void 0, v.color !== void 0, v.highlight !== void 0, v.fontAscii !== void 0, v.charSpacingTwips !== void 0, v.charStyle !== void 0, v.textFx !== void 0, v.openType !== void 0, v.link !== void 0, v.linkTip !== void 0, v.noProof !== void 0, v.webHidden !== void 0, v.isMath !== void 0, v.commentIds !== void 0, v.ins !== void 0, v.del !== void 0, v.src !== void 0]);
  if (v.bold !== void 0) {
    w.bool(v.bold);
  }
  if (v.italic !== void 0) {
    w.bool(v.italic);
  }
  if (v.underline !== void 0) {
    w.bool(v.underline);
  }
  if (v.strike !== void 0) {
    w.bool(v.strike);
  }
  if (v.allCaps !== void 0) {
    w.bool(v.allCaps);
  }
  if (v.smallCaps !== void 0) {
    w.bool(v.smallCaps);
  }
  if (v.underlineStyle !== void 0) {
    w.utf16(v.underlineStyle);
  }
  if (v.underlineColor !== void 0) {
    w.utf16(v.underlineColor);
  }
  if (v.underlineTheme !== void 0) {
    writeThemeColorAttrs(w, v.underlineTheme, t);
  }
  if (v.colorTheme !== void 0) {
    writeThemeColorAttrs(w, v.colorTheme, t);
  }
  if (v.hidden !== void 0) {
    w.bool(v.hidden);
  }
  if (v.scalePct !== void 0) {
    w.f64(v.scalePct);
  }
  if (v.positionHalfPt !== void 0) {
    w.f64(v.positionHalfPt);
  }
  if (v.kernHalfPt !== void 0) {
    w.f64(v.kernHalfPt);
  }
  if (v.doubleStrike !== void 0) {
    w.bool(v.doubleStrike);
  }
  if (v.vertAlign !== void 0) {
    w.utf16(v.vertAlign);
  }
  if (v.szHalfPt !== void 0) {
    w.f64(v.szHalfPt);
  }
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
  if (v.highlight !== void 0) {
    w.utf16(v.highlight);
  }
  if (v.fontAscii !== void 0) {
    w.utf16(v.fontAscii);
  }
  if (v.charSpacingTwips !== void 0) {
    w.f64(v.charSpacingTwips);
  }
  if (v.charStyle !== void 0) {
    w.utf16(v.charStyle);
  }
  if (v.textFx !== void 0) {
    writeTextEffects(w, v.textFx, t);
  }
  if (v.openType !== void 0) {
    writeOpenTypeProps(w, v.openType, t);
  }
  if (v.link !== void 0) {
    w.utf16(v.link);
  }
  if (v.linkTip !== void 0) {
    w.utf16(v.linkTip);
  }
  if (v.noProof !== void 0) {
    w.bool(v.noProof);
  }
  if (v.webHidden !== void 0) {
    w.bool(v.webHidden);
  }
  if (v.isMath !== void 0) {
    w.bool(v.isMath);
  }
  if (v.commentIds !== void 0) {
    w.len(v.commentIds.length);
    for (const e0 of v.commentIds) {
      w.f64(e0);
    }
  }
  if (v.ins !== void 0) {
    writeRevisionInfo(w, v.ins, t);
  }
  if (v.del !== void 0) {
    writeRevisionInfo(w, v.del, t);
  }
  if (v.src !== void 0) {
    writeSourceKey(w, v.src, t);
  }
}
function readRunProps(r, t) {
  void t;
  const bm = r.bitmap(33);
  let f_bold;
  if (bitAt(bm, 0)) f_bold = r.bool();
  let f_italic;
  if (bitAt(bm, 1)) f_italic = r.bool();
  let f_underline;
  if (bitAt(bm, 2)) f_underline = r.bool();
  let f_strike;
  if (bitAt(bm, 3)) f_strike = r.bool();
  let f_all_caps;
  if (bitAt(bm, 4)) f_all_caps = r.bool();
  let f_small_caps;
  if (bitAt(bm, 5)) f_small_caps = r.bool();
  let f_underline_style;
  if (bitAt(bm, 6)) f_underline_style = r.utf16();
  let f_underline_color;
  if (bitAt(bm, 7)) f_underline_color = r.utf16();
  let f_underline_theme;
  if (bitAt(bm, 8)) f_underline_theme = readThemeColorAttrs(r, t);
  let f_color_theme;
  if (bitAt(bm, 9)) f_color_theme = readThemeColorAttrs(r, t);
  let f_hidden;
  if (bitAt(bm, 10)) f_hidden = r.bool();
  let f_scale_pct;
  if (bitAt(bm, 11)) f_scale_pct = r.f64();
  let f_position_half_pt;
  if (bitAt(bm, 12)) f_position_half_pt = r.f64();
  let f_kern_half_pt;
  if (bitAt(bm, 13)) f_kern_half_pt = r.f64();
  let f_double_strike;
  if (bitAt(bm, 14)) f_double_strike = r.bool();
  let f_vert_align;
  if (bitAt(bm, 15)) f_vert_align = r.utf16();
  let f_sz_half_pt;
  if (bitAt(bm, 16)) f_sz_half_pt = r.f64();
  let f_color;
  if (bitAt(bm, 17)) f_color = r.utf16();
  let f_highlight;
  if (bitAt(bm, 18)) f_highlight = r.utf16();
  let f_font_ascii;
  if (bitAt(bm, 19)) f_font_ascii = r.utf16();
  let f_char_spacing_twips;
  if (bitAt(bm, 20)) f_char_spacing_twips = r.f64();
  let f_char_style;
  if (bitAt(bm, 21)) f_char_style = r.utf16();
  let f_text_fx;
  if (bitAt(bm, 22)) f_text_fx = readTextEffects(r, t);
  let f_open_type;
  if (bitAt(bm, 23)) f_open_type = readOpenTypeProps(r, t);
  let f_link;
  if (bitAt(bm, 24)) f_link = r.utf16();
  let f_link_tip;
  if (bitAt(bm, 25)) f_link_tip = r.utf16();
  let f_no_proof;
  if (bitAt(bm, 26)) f_no_proof = r.bool();
  let f_web_hidden;
  if (bitAt(bm, 27)) f_web_hidden = r.bool();
  let f_is_math;
  if (bitAt(bm, 28)) f_is_math = r.bool();
  let f_comment_ids;
  if (bitAt(bm, 29)) f_comment_ids = r.list(64, () => r.f64());
  let f_ins;
  if (bitAt(bm, 30)) f_ins = readRevisionInfo(r, t);
  let f_del;
  if (bitAt(bm, 31)) f_del = readRevisionInfo(r, t);
  let f_src;
  if (bitAt(bm, 32)) f_src = readSourceKey(r, t);
  const o = {};
  if (f_bold !== void 0) o.bold = f_bold;
  if (f_italic !== void 0) o.italic = f_italic;
  if (f_underline !== void 0) o.underline = f_underline;
  if (f_strike !== void 0) o.strike = f_strike;
  if (f_all_caps !== void 0) o.allCaps = f_all_caps;
  if (f_small_caps !== void 0) o.smallCaps = f_small_caps;
  if (f_underline_style !== void 0) o.underlineStyle = f_underline_style;
  if (f_underline_color !== void 0) o.underlineColor = f_underline_color;
  if (f_underline_theme !== void 0) o.underlineTheme = f_underline_theme;
  if (f_color_theme !== void 0) o.colorTheme = f_color_theme;
  if (f_hidden !== void 0) o.hidden = f_hidden;
  if (f_scale_pct !== void 0) o.scalePct = f_scale_pct;
  if (f_position_half_pt !== void 0) o.positionHalfPt = f_position_half_pt;
  if (f_kern_half_pt !== void 0) o.kernHalfPt = f_kern_half_pt;
  if (f_double_strike !== void 0) o.doubleStrike = f_double_strike;
  if (f_vert_align !== void 0) o.vertAlign = f_vert_align;
  if (f_sz_half_pt !== void 0) o.szHalfPt = f_sz_half_pt;
  if (f_color !== void 0) o.color = f_color;
  if (f_highlight !== void 0) o.highlight = f_highlight;
  if (f_font_ascii !== void 0) o.fontAscii = f_font_ascii;
  if (f_char_spacing_twips !== void 0) o.charSpacingTwips = f_char_spacing_twips;
  if (f_char_style !== void 0) o.charStyle = f_char_style;
  if (f_text_fx !== void 0) o.textFx = f_text_fx;
  if (f_open_type !== void 0) o.openType = f_open_type;
  if (f_link !== void 0) o.link = f_link;
  if (f_link_tip !== void 0) o.linkTip = f_link_tip;
  if (f_no_proof !== void 0) o.noProof = f_no_proof;
  if (f_web_hidden !== void 0) o.webHidden = f_web_hidden;
  if (f_is_math !== void 0) o.isMath = f_is_math;
  if (f_comment_ids !== void 0) o.commentIds = f_comment_ids;
  if (f_ins !== void 0) o.ins = f_ins;
  if (f_del !== void 0) o.del = f_del;
  if (f_src !== void 0) o.src = f_src;
  return o;
}
function writeParaProps(w, v, t) {
  void t;
  w.bitmap([v.alignment !== void 0, v.styleId !== void 0, v.numbering !== void 0, v.indentLeftTwips !== void 0, v.indentRightTwips !== void 0, v.indentFirstLineTwips !== void 0, v.lineTwentieths !== void 0, v.spaceAfterTwips !== void 0, v.spaceBeforeTwips !== void 0, v.spaceBeforeAuto !== void 0, v.spaceAfterAuto !== void 0, v.shadingHex !== void 0, v.tabStops !== void 0, v.boxBorder !== void 0, v.borders !== void 0, v.pageBreakBefore !== void 0, v.keepNext !== void 0, v.keepLines !== void 0, v.widowControl !== void 0, v.suppressLineNumbers !== void 0, v.suppressAutoHyphens !== void 0, v.textboxTightWrap !== void 0, v.outlineLvl !== void 0, v.dropCap !== void 0, v.markIns !== void 0, v.markDel !== void 0, v.tocInstr !== void 0, v.tocEntry !== void 0, v.src !== void 0, v.blockSdt !== void 0, v.fmtSrc !== void 0, v.sectionBreak !== void 0]);
  if (v.alignment !== void 0) {
    w.utf16(v.alignment);
  }
  if (v.styleId !== void 0) {
    w.utf16(v.styleId);
  }
  if (v.numbering !== void 0) {
    writeNumberingProps(w, v.numbering, t);
  }
  if (v.indentLeftTwips !== void 0) {
    w.f64(v.indentLeftTwips);
  }
  if (v.indentRightTwips !== void 0) {
    w.f64(v.indentRightTwips);
  }
  if (v.indentFirstLineTwips !== void 0) {
    w.f64(v.indentFirstLineTwips);
  }
  if (v.lineTwentieths !== void 0) {
    w.f64(v.lineTwentieths);
  }
  if (v.spaceAfterTwips !== void 0) {
    w.f64(v.spaceAfterTwips);
  }
  if (v.spaceBeforeTwips !== void 0) {
    w.f64(v.spaceBeforeTwips);
  }
  if (v.spaceBeforeAuto !== void 0) {
    w.bool(v.spaceBeforeAuto);
  }
  if (v.spaceAfterAuto !== void 0) {
    w.bool(v.spaceAfterAuto);
  }
  if (v.shadingHex !== void 0) {
    w.utf16(v.shadingHex);
  }
  if (v.tabStops !== void 0) {
    w.len(v.tabStops.length);
    for (const e0 of v.tabStops) {
      writeParaTabStop(w, e0, t);
    }
  }
  if (v.boxBorder !== void 0) {
    w.bool(v.boxBorder);
  }
  if (v.borders !== void 0) {
    writeParagraphBorders(w, v.borders, t);
  }
  if (v.pageBreakBefore !== void 0) {
    w.bool(v.pageBreakBefore);
  }
  if (v.keepNext !== void 0) {
    w.bool(v.keepNext);
  }
  if (v.keepLines !== void 0) {
    w.bool(v.keepLines);
  }
  if (v.widowControl !== void 0) {
    w.bool(v.widowControl);
  }
  if (v.suppressLineNumbers !== void 0) {
    w.bool(v.suppressLineNumbers);
  }
  if (v.suppressAutoHyphens !== void 0) {
    w.bool(v.suppressAutoHyphens);
  }
  if (v.textboxTightWrap !== void 0) {
    w.utf16(v.textboxTightWrap);
  }
  if (v.outlineLvl !== void 0) {
    w.f64(v.outlineLvl);
  }
  if (v.dropCap !== void 0) {
    w.bool(v.dropCap);
  }
  if (v.markIns !== void 0) {
    writeRevisionInfo(w, v.markIns, t);
  }
  if (v.markDel !== void 0) {
    writeRevisionInfo(w, v.markDel, t);
  }
  if (v.tocInstr !== void 0) {
    w.utf16(v.tocInstr);
  }
  if (v.tocEntry !== void 0) {
    w.bool(v.tocEntry);
  }
  if (v.src !== void 0) {
    writeSourceKey(w, v.src, t);
  }
  if (v.blockSdt !== void 0) {
    writeBlockSdt(w, v.blockSdt, t);
  }
  if (v.fmtSrc !== void 0) {
    writeSourceKey(w, v.fmtSrc, t);
  }
  if (v.sectionBreak !== void 0) {
    writeSectionBreak(w, v.sectionBreak, t);
  }
}
function readParaProps(r, t) {
  void t;
  const bm = r.bitmap(32);
  let f_alignment;
  if (bitAt(bm, 0)) f_alignment = r.utf16();
  let f_style_id;
  if (bitAt(bm, 1)) f_style_id = r.utf16();
  let f_numbering;
  if (bitAt(bm, 2)) f_numbering = readNumberingProps(r, t);
  let f_indent_left_twips;
  if (bitAt(bm, 3)) f_indent_left_twips = r.f64();
  let f_indent_right_twips;
  if (bitAt(bm, 4)) f_indent_right_twips = r.f64();
  let f_indent_first_line_twips;
  if (bitAt(bm, 5)) f_indent_first_line_twips = r.f64();
  let f_line_twentieths;
  if (bitAt(bm, 6)) f_line_twentieths = r.f64();
  let f_space_after_twips;
  if (bitAt(bm, 7)) f_space_after_twips = r.f64();
  let f_space_before_twips;
  if (bitAt(bm, 8)) f_space_before_twips = r.f64();
  let f_space_before_auto;
  if (bitAt(bm, 9)) f_space_before_auto = r.bool();
  let f_space_after_auto;
  if (bitAt(bm, 10)) f_space_after_auto = r.bool();
  let f_shading_hex;
  if (bitAt(bm, 11)) f_shading_hex = r.utf16();
  let f_tab_stops;
  if (bitAt(bm, 12)) f_tab_stops = r.list(80, () => readParaTabStop(r, t));
  let f_box_border;
  if (bitAt(bm, 13)) f_box_border = r.bool();
  let f_borders;
  if (bitAt(bm, 14)) f_borders = readParagraphBorders(r, t);
  let f_page_break_before;
  if (bitAt(bm, 15)) f_page_break_before = r.bool();
  let f_keep_next;
  if (bitAt(bm, 16)) f_keep_next = r.bool();
  let f_keep_lines;
  if (bitAt(bm, 17)) f_keep_lines = r.bool();
  let f_widow_control;
  if (bitAt(bm, 18)) f_widow_control = r.bool();
  let f_suppress_line_numbers;
  if (bitAt(bm, 19)) f_suppress_line_numbers = r.bool();
  let f_suppress_auto_hyphens;
  if (bitAt(bm, 20)) f_suppress_auto_hyphens = r.bool();
  let f_textbox_tight_wrap;
  if (bitAt(bm, 21)) f_textbox_tight_wrap = r.utf16();
  let f_outline_lvl;
  if (bitAt(bm, 22)) f_outline_lvl = r.f64();
  let f_drop_cap;
  if (bitAt(bm, 23)) f_drop_cap = r.bool();
  let f_mark_ins;
  if (bitAt(bm, 24)) f_mark_ins = readRevisionInfo(r, t);
  let f_mark_del;
  if (bitAt(bm, 25)) f_mark_del = readRevisionInfo(r, t);
  let f_toc_instr;
  if (bitAt(bm, 26)) f_toc_instr = r.utf16();
  let f_toc_entry;
  if (bitAt(bm, 27)) f_toc_entry = r.bool();
  let f_src;
  if (bitAt(bm, 28)) f_src = readSourceKey(r, t);
  let f_block_sdt;
  if (bitAt(bm, 29)) f_block_sdt = readBlockSdt(r, t);
  let f_fmt_src;
  if (bitAt(bm, 30)) f_fmt_src = readSourceKey(r, t);
  let f_section_break;
  if (bitAt(bm, 31)) f_section_break = readSectionBreak(r, t);
  const o = {};
  if (f_alignment !== void 0) o.alignment = f_alignment;
  if (f_style_id !== void 0) o.styleId = f_style_id;
  if (f_numbering !== void 0) o.numbering = f_numbering;
  if (f_indent_left_twips !== void 0) o.indentLeftTwips = f_indent_left_twips;
  if (f_indent_right_twips !== void 0) o.indentRightTwips = f_indent_right_twips;
  if (f_indent_first_line_twips !== void 0) o.indentFirstLineTwips = f_indent_first_line_twips;
  if (f_line_twentieths !== void 0) o.lineTwentieths = f_line_twentieths;
  if (f_space_after_twips !== void 0) o.spaceAfterTwips = f_space_after_twips;
  if (f_space_before_twips !== void 0) o.spaceBeforeTwips = f_space_before_twips;
  if (f_space_before_auto !== void 0) o.spaceBeforeAuto = f_space_before_auto;
  if (f_space_after_auto !== void 0) o.spaceAfterAuto = f_space_after_auto;
  if (f_shading_hex !== void 0) o.shadingHex = f_shading_hex;
  if (f_tab_stops !== void 0) o.tabStops = f_tab_stops;
  if (f_box_border !== void 0) o.boxBorder = f_box_border;
  if (f_borders !== void 0) o.borders = f_borders;
  if (f_page_break_before !== void 0) o.pageBreakBefore = f_page_break_before;
  if (f_keep_next !== void 0) o.keepNext = f_keep_next;
  if (f_keep_lines !== void 0) o.keepLines = f_keep_lines;
  if (f_widow_control !== void 0) o.widowControl = f_widow_control;
  if (f_suppress_line_numbers !== void 0) o.suppressLineNumbers = f_suppress_line_numbers;
  if (f_suppress_auto_hyphens !== void 0) o.suppressAutoHyphens = f_suppress_auto_hyphens;
  if (f_textbox_tight_wrap !== void 0) o.textboxTightWrap = f_textbox_tight_wrap;
  if (f_outline_lvl !== void 0) o.outlineLvl = f_outline_lvl;
  if (f_drop_cap !== void 0) o.dropCap = f_drop_cap;
  if (f_mark_ins !== void 0) o.markIns = f_mark_ins;
  if (f_mark_del !== void 0) o.markDel = f_mark_del;
  if (f_toc_instr !== void 0) o.tocInstr = f_toc_instr;
  if (f_toc_entry !== void 0) o.tocEntry = f_toc_entry;
  if (f_src !== void 0) o.src = f_src;
  if (f_block_sdt !== void 0) o.blockSdt = f_block_sdt;
  if (f_fmt_src !== void 0) o.fmtSrc = f_fmt_src;
  if (f_section_break !== void 0) o.sectionBreak = f_section_break;
  return o;
}
function writeThemeColorAttrs(w, v, t) {
  void t;
  w.bitmap([v.tint !== void 0, v.shade !== void 0]);
  w.utf16(v.themeColor);
  if (v.tint !== void 0) {
    w.utf16(v.tint);
  }
  if (v.shade !== void 0) {
    w.utf16(v.shade);
  }
}
function readThemeColorAttrs(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_theme_color = r.utf16();
  let f_tint;
  if (bitAt(bm, 0)) f_tint = r.utf16();
  let f_shade;
  if (bitAt(bm, 1)) f_shade = r.utf16();
  const o = { themeColor: f_theme_color };
  if (f_tint !== void 0) o.tint = f_tint;
  if (f_shade !== void 0) o.shade = f_shade;
  return o;
}
function writeTextEffects(w, v, t) {
  void t;
  w.bitmap([v.fill !== void 0, v.outline !== void 0, v.shadow !== void 0, v.reflection !== void 0, v.glow !== void 0, v.scene3d !== void 0, v.props3d !== void 0]);
  if (v.fill !== void 0) {
    writeFxFill(w, v.fill, t);
  }
  if (v.outline !== void 0) {
    writeFxOutline(w, v.outline, t);
  }
  if (v.shadow !== void 0) {
    writeFxShadow(w, v.shadow, t);
  }
  if (v.reflection !== void 0) {
    writeFxReflection(w, v.reflection, t);
  }
  if (v.glow !== void 0) {
    writeFxGlow(w, v.glow, t);
  }
  if (v.scene3d !== void 0) {
    w.utf16(v.scene3d);
  }
  if (v.props3d !== void 0) {
    w.utf16(v.props3d);
  }
}
function readTextEffects(r, t) {
  void t;
  const bm = r.bitmap(7);
  let f_fill;
  if (bitAt(bm, 0)) f_fill = readFxFill(r, t);
  let f_outline;
  if (bitAt(bm, 1)) f_outline = readFxOutline(r, t);
  let f_shadow;
  if (bitAt(bm, 2)) f_shadow = readFxShadow(r, t);
  let f_reflection;
  if (bitAt(bm, 3)) f_reflection = readFxReflection(r, t);
  let f_glow;
  if (bitAt(bm, 4)) f_glow = readFxGlow(r, t);
  let f_scene3d;
  if (bitAt(bm, 5)) f_scene3d = r.utf16();
  let f_props3d;
  if (bitAt(bm, 6)) f_props3d = r.utf16();
  const o = {};
  if (f_fill !== void 0) o.fill = f_fill;
  if (f_outline !== void 0) o.outline = f_outline;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_reflection !== void 0) o.reflection = f_reflection;
  if (f_glow !== void 0) o.glow = f_glow;
  if (f_scene3d !== void 0) o.scene3d = f_scene3d;
  if (f_props3d !== void 0) o.props3d = f_props3d;
  return o;
}
function writeOpenTypeProps(w, v, t) {
  void t;
  w.bitmap([v.ligatures !== void 0, v.numForm !== void 0, v.numSpacing !== void 0, v.stylisticSets !== void 0, v.cntxtAlts !== void 0]);
  if (v.ligatures !== void 0) {
    w.utf16(v.ligatures);
  }
  if (v.numForm !== void 0) {
    w.utf16(v.numForm);
  }
  if (v.numSpacing !== void 0) {
    w.utf16(v.numSpacing);
  }
  if (v.stylisticSets !== void 0) {
    w.len(v.stylisticSets.length);
    for (const e0 of v.stylisticSets) {
      w.f64(e0);
    }
  }
  if (v.cntxtAlts !== void 0) {
    w.bool(v.cntxtAlts);
  }
}
function readOpenTypeProps(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_ligatures;
  if (bitAt(bm, 0)) f_ligatures = r.utf16();
  let f_num_form;
  if (bitAt(bm, 1)) f_num_form = r.utf16();
  let f_num_spacing;
  if (bitAt(bm, 2)) f_num_spacing = r.utf16();
  let f_stylistic_sets;
  if (bitAt(bm, 3)) f_stylistic_sets = r.list(64, () => r.f64());
  let f_cntxt_alts;
  if (bitAt(bm, 4)) f_cntxt_alts = r.bool();
  const o = {};
  if (f_ligatures !== void 0) o.ligatures = f_ligatures;
  if (f_num_form !== void 0) o.numForm = f_num_form;
  if (f_num_spacing !== void 0) o.numSpacing = f_num_spacing;
  if (f_stylistic_sets !== void 0) o.stylisticSets = f_stylistic_sets;
  if (f_cntxt_alts !== void 0) o.cntxtAlts = f_cntxt_alts;
  return o;
}
function writeRevisionInfo(w, v, t) {
  void t;
  w.bitmap([v.date !== void 0, v.dateUtc !== void 0, v.move !== void 0]);
  w.utf16(v.author);
  if (v.date !== void 0) {
    w.utf16(v.date);
  }
  if (v.dateUtc !== void 0) {
    w.utf16(v.dateUtc);
  }
  if (v.move !== void 0) {
    w.bool(v.move);
  }
}
function readRevisionInfo(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_author = r.utf16();
  let f_date;
  if (bitAt(bm, 0)) f_date = r.utf16();
  let f_date_utc;
  if (bitAt(bm, 1)) f_date_utc = r.utf16();
  let f_move;
  if (bitAt(bm, 2)) f_move = r.bool();
  const o = { author: f_author };
  if (f_date !== void 0) o.date = f_date;
  if (f_date_utc !== void 0) o.dateUtc = f_date_utc;
  if (f_move !== void 0) o.move = f_move;
  return o;
}
function writeSourceKey(w, v, t) {
  void t;
  w.u32(v.value);
}
function readSourceKey(r, t) {
  void t;
  const f_value = r.u32();
  const o = { value: f_value };
  return o;
}
function writeNumberingProps(w, v, t) {
  void t;
  w.bitmap([v.numId !== void 0]);
  w.utf16(v.kind);
  w.f64(v.ilvl);
  if (v.numId !== void 0) {
    w.f64(v.numId);
  }
}
function readNumberingProps(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_kind = r.utf16();
  const f_ilvl = r.f64();
  let f_num_id;
  if (bitAt(bm, 0)) f_num_id = r.f64();
  const o = { kind: f_kind, ilvl: f_ilvl };
  if (f_num_id !== void 0) o.numId = f_num_id;
  return o;
}
function writeParaTabStop(w, v, t) {
  void t;
  w.bitmap([v.leader !== void 0]);
  w.f64(v.posTwips);
  w.utf16(v.align);
  if (v.leader !== void 0) {
    w.utf16(v.leader);
  }
}
function readParaTabStop(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_pos_twips = r.f64();
  const f_align = r.utf16();
  let f_leader;
  if (bitAt(bm, 0)) f_leader = r.utf16();
  const o = { posTwips: f_pos_twips, align: f_align };
  if (f_leader !== void 0) o.leader = f_leader;
  return o;
}
function writeParagraphBorders(w, v, t) {
  void t;
  w.bitmap([v.top !== void 0, v.left !== void 0, v.bottom !== void 0, v.right !== void 0, v.between !== void 0, v.bar !== void 0]);
  if (v.top !== void 0) {
    writeBorderEdge(w, v.top, t);
  }
  if (v.left !== void 0) {
    writeBorderEdge(w, v.left, t);
  }
  if (v.bottom !== void 0) {
    writeBorderEdge(w, v.bottom, t);
  }
  if (v.right !== void 0) {
    writeBorderEdge(w, v.right, t);
  }
  if (v.between !== void 0) {
    writeBorderEdge(w, v.between, t);
  }
  if (v.bar !== void 0) {
    writeBorderEdge(w, v.bar, t);
  }
}
function readParagraphBorders(r, t) {
  void t;
  const bm = r.bitmap(6);
  let f_top;
  if (bitAt(bm, 0)) f_top = readBorderEdge(r, t);
  let f_left;
  if (bitAt(bm, 1)) f_left = readBorderEdge(r, t);
  let f_bottom;
  if (bitAt(bm, 2)) f_bottom = readBorderEdge(r, t);
  let f_right;
  if (bitAt(bm, 3)) f_right = readBorderEdge(r, t);
  let f_between;
  if (bitAt(bm, 4)) f_between = readBorderEdge(r, t);
  let f_bar;
  if (bitAt(bm, 5)) f_bar = readBorderEdge(r, t);
  const o = {};
  if (f_top !== void 0) o.top = f_top;
  if (f_left !== void 0) o.left = f_left;
  if (f_bottom !== void 0) o.bottom = f_bottom;
  if (f_right !== void 0) o.right = f_right;
  if (f_between !== void 0) o.between = f_between;
  if (f_bar !== void 0) o.bar = f_bar;
  return o;
}
function writeBlockSdt(w, v, t) {
  void t;
  w.bitmap([v.gallery !== void 0, v.pr !== void 0]);
  writeSdtKey(w, v.key, t);
  if (v.gallery !== void 0) {
    w.utf16(v.gallery);
  }
  if (v.pr !== void 0) {
    w.utf16(v.pr);
  }
}
function readBlockSdt(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_key = readSdtKey(r, t);
  let f_gallery;
  if (bitAt(bm, 0)) f_gallery = r.utf16();
  let f_pr;
  if (bitAt(bm, 1)) f_pr = r.utf16();
  const o = { key: f_key };
  if (f_gallery !== void 0) o.gallery = f_gallery;
  if (f_pr !== void 0) o.pr = f_pr;
  return o;
}
function writeSectionBreak(w, v, t) {
  void t;
  w.bitmap([v.raw !== void 0, v.id !== void 0]);
  writeSectPr(w, v.sectPr, t);
  w.len(v.headerRefs.length);
  for (const e0 of v.headerRefs) {
    writeHfRefEdit(w, e0, t);
  }
  w.len(v.footerRefs.length);
  for (const e0 of v.footerRefs) {
    writeHfRefEdit(w, e0, t);
  }
  if (v.raw !== void 0) {
    w.utf16(v.raw);
  }
  if (v.id !== void 0) {
    w.f64(v.id);
  }
}
function readSectionBreak(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_sect_pr = readSectPr(r, t);
  const f_header_refs = r.list(24, () => readHfRefEdit(r, t));
  const f_footer_refs = r.list(24, () => readHfRefEdit(r, t));
  let f_raw;
  if (bitAt(bm, 0)) f_raw = r.utf16();
  let f_id;
  if (bitAt(bm, 1)) f_id = r.f64();
  const o = { sectPr: f_sect_pr, headerRefs: f_header_refs, footerRefs: f_footer_refs };
  if (f_raw !== void 0) o.raw = f_raw;
  if (f_id !== void 0) o.id = f_id;
  return o;
}
function writeBorderEdge(w, v, t) {
  void t;
  w.bitmap([v.color !== void 0]);
  w.utf16(v.style);
  w.f64(v.sizeEighthPt);
  if (v.color !== void 0) {
    w.utf16(v.color);
  }
  w.f64(v.spacePt);
}
function readBorderEdge(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_style = r.utf16();
  const f_size_eighth_pt = r.f64();
  let f_color;
  if (bitAt(bm, 0)) f_color = r.utf16();
  const f_space_pt = r.f64();
  const o = { style: f_style, sizeEighthPt: f_size_eighth_pt, spacePt: f_space_pt };
  if (f_color !== void 0) o.color = f_color;
  return o;
}
function writeSdtKey(w, v, t) {
  void t;
  w.utf16(v.value);
}
function readSdtKey(r, t) {
  void t;
  const f_value = r.utf16();
  const o = { value: f_value };
  return o;
}
function writeNullableBoxPageBorders(w, v, t) {
  void t;
  switch (v.t) {
    case "null":
      w.u32(0);
      break;
    case "val":
      w.u32(1);
      writePageBorders(w, v, t);
      break;
    default:
      throw new EncodeError(`"${String(v.t)}" is not a variant of NullableBoxPageBorders`);
  }
}
function readNullableBoxPageBorders(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { t: "null" };
      break;
    case 1:
      out = Object.assign(readPageBorders(r, t), { t: "val" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of NullableBoxPageBorders`);
  }
  return out;
}
function writeSectPr(w, v, t) {
  void t;
  w.bitmap([v.type !== void 0, v.cols !== void 0, v.titlePg !== void 0, v.headerDistanceTwips !== void 0, v.footerDistanceTwips !== void 0, v.pgNumStart !== void 0, v.pgNumFmt !== void 0, v.pgNumChapStyle !== void 0, v.pgNumChapSep !== void 0, v.pgBorders !== void 0, v.footnotePr !== void 0, v.endnotePr !== void 0, v.footnoteColumns !== void 0, v.lnNumType !== void 0, v.vAlign !== void 0]);
  w.f64(v.pageWidthTwips);
  w.f64(v.pageHeightTwips);
  w.f64(v.marginLeftTwips);
  w.f64(v.marginRightTwips);
  w.f64(v.marginTopTwips);
  w.f64(v.marginBottomTwips);
  if (v.type !== void 0) {
    w.utf16(v.type);
  }
  if (v.cols !== void 0) {
    writeCols(w, v.cols, t);
  }
  if (v.titlePg !== void 0) {
    w.bool(v.titlePg);
  }
  if (v.headerDistanceTwips !== void 0) {
    w.f64(v.headerDistanceTwips);
  }
  if (v.footerDistanceTwips !== void 0) {
    w.f64(v.footerDistanceTwips);
  }
  if (v.pgNumStart !== void 0) {
    w.f64(v.pgNumStart);
  }
  if (v.pgNumFmt !== void 0) {
    w.utf16(v.pgNumFmt);
  }
  if (v.pgNumChapStyle !== void 0) {
    w.f64(v.pgNumChapStyle);
  }
  if (v.pgNumChapSep !== void 0) {
    w.utf16(v.pgNumChapSep);
  }
  if (v.pgBorders !== void 0) {
    writeNullableBoxPageBorders(w, v.pgBorders, t);
  }
  if (v.footnotePr !== void 0) {
    writeNoteProps(w, v.footnotePr, t);
  }
  if (v.endnotePr !== void 0) {
    writeNoteProps(w, v.endnotePr, t);
  }
  if (v.footnoteColumns !== void 0) {
    w.f64(v.footnoteColumns);
  }
  if (v.lnNumType !== void 0) {
    writeLineNumbering(w, v.lnNumType, t);
  }
  if (v.vAlign !== void 0) {
    w.utf16(v.vAlign);
  }
}
function readSectPr(r, t) {
  void t;
  const bm = r.bitmap(15);
  const f_page_width_twips = r.f64();
  const f_page_height_twips = r.f64();
  const f_margin_left_twips = r.f64();
  const f_margin_right_twips = r.f64();
  const f_margin_top_twips = r.f64();
  const f_margin_bottom_twips = r.f64();
  let f_type;
  if (bitAt(bm, 0)) f_type = r.utf16();
  let f_cols;
  if (bitAt(bm, 1)) f_cols = readCols(r, t);
  let f_title_pg;
  if (bitAt(bm, 2)) f_title_pg = r.bool();
  let f_header_distance_twips;
  if (bitAt(bm, 3)) f_header_distance_twips = r.f64();
  let f_footer_distance_twips;
  if (bitAt(bm, 4)) f_footer_distance_twips = r.f64();
  let f_pg_num_start;
  if (bitAt(bm, 5)) f_pg_num_start = r.f64();
  let f_pg_num_fmt;
  if (bitAt(bm, 6)) f_pg_num_fmt = r.utf16();
  let f_pg_num_chap_style;
  if (bitAt(bm, 7)) f_pg_num_chap_style = r.f64();
  let f_pg_num_chap_sep;
  if (bitAt(bm, 8)) f_pg_num_chap_sep = r.utf16();
  let f_pg_borders;
  if (bitAt(bm, 9)) f_pg_borders = readNullableBoxPageBorders(r, t);
  let f_footnote_pr;
  if (bitAt(bm, 10)) f_footnote_pr = readNoteProps(r, t);
  let f_endnote_pr;
  if (bitAt(bm, 11)) f_endnote_pr = readNoteProps(r, t);
  let f_footnote_columns;
  if (bitAt(bm, 12)) f_footnote_columns = r.f64();
  let f_ln_num_type;
  if (bitAt(bm, 13)) f_ln_num_type = readLineNumbering(r, t);
  let f_v_align;
  if (bitAt(bm, 14)) f_v_align = r.utf16();
  const o = { pageWidthTwips: f_page_width_twips, pageHeightTwips: f_page_height_twips, marginLeftTwips: f_margin_left_twips, marginRightTwips: f_margin_right_twips, marginTopTwips: f_margin_top_twips, marginBottomTwips: f_margin_bottom_twips };
  if (f_type !== void 0) o.type = f_type;
  if (f_cols !== void 0) o.cols = f_cols;
  if (f_title_pg !== void 0) o.titlePg = f_title_pg;
  if (f_header_distance_twips !== void 0) o.headerDistanceTwips = f_header_distance_twips;
  if (f_footer_distance_twips !== void 0) o.footerDistanceTwips = f_footer_distance_twips;
  if (f_pg_num_start !== void 0) o.pgNumStart = f_pg_num_start;
  if (f_pg_num_fmt !== void 0) o.pgNumFmt = f_pg_num_fmt;
  if (f_pg_num_chap_style !== void 0) o.pgNumChapStyle = f_pg_num_chap_style;
  if (f_pg_num_chap_sep !== void 0) o.pgNumChapSep = f_pg_num_chap_sep;
  if (f_pg_borders !== void 0) o.pgBorders = f_pg_borders;
  if (f_footnote_pr !== void 0) o.footnotePr = f_footnote_pr;
  if (f_endnote_pr !== void 0) o.endnotePr = f_endnote_pr;
  if (f_footnote_columns !== void 0) o.footnoteColumns = f_footnote_columns;
  if (f_ln_num_type !== void 0) o.lnNumType = f_ln_num_type;
  if (f_v_align !== void 0) o.vAlign = f_v_align;
  return o;
}
function writeHfRefEdit(w, v, t) {
  void t;
  w.utf16(v.kind);
  w.utf16(v.type);
  w.utf16(v.rid);
}
function readHfRefEdit(r, t) {
  void t;
  const f_kind = r.utf16();
  const f_type = r.utf16();
  const f_rid = r.utf16();
  const o = { kind: f_kind, type: f_type, rid: f_rid };
  return o;
}
function writeCols(w, v, t) {
  void t;
  w.bitmap([!!v.sep, v.widths !== void 0]);
  w.f64(v.count);
  w.f64(v.spaceTwips);
  if (v.widths !== void 0) {
    w.len(v.widths.length);
    for (const e0 of v.widths) {
      writeColWidth(w, e0, t);
    }
  }
}
function readCols(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_count = r.f64();
  const f_space_twips = r.f64();
  const f_sep = bitAt(bm, 0);
  let f_widths;
  if (bitAt(bm, 1)) f_widths = r.list(128, () => readColWidth(r, t));
  const o = { count: f_count, spaceTwips: f_space_twips, sep: f_sep };
  if (f_widths !== void 0) o.widths = f_widths;
  return o;
}
function writeNoteProps(w, v, t) {
  void t;
  w.bitmap([v.pos !== void 0, v.numFmt !== void 0, v.numStart !== void 0, v.numRestart !== void 0]);
  if (v.pos !== void 0) {
    w.utf16(v.pos);
  }
  if (v.numFmt !== void 0) {
    w.utf16(v.numFmt);
  }
  if (v.numStart !== void 0) {
    w.f64(v.numStart);
  }
  if (v.numRestart !== void 0) {
    w.utf16(v.numRestart);
  }
}
function readNoteProps(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_pos;
  if (bitAt(bm, 0)) f_pos = r.utf16();
  let f_num_fmt;
  if (bitAt(bm, 1)) f_num_fmt = r.utf16();
  let f_num_start;
  if (bitAt(bm, 2)) f_num_start = r.f64();
  let f_num_restart;
  if (bitAt(bm, 3)) f_num_restart = r.utf16();
  const o = {};
  if (f_pos !== void 0) o.pos = f_pos;
  if (f_num_fmt !== void 0) o.numFmt = f_num_fmt;
  if (f_num_start !== void 0) o.numStart = f_num_start;
  if (f_num_restart !== void 0) o.numRestart = f_num_restart;
  return o;
}
function writeLineNumbering(w, v, t) {
  void t;
  w.bitmap([v.countBy !== void 0, v.start !== void 0, v.distance !== void 0, v.restart !== void 0]);
  if (v.countBy !== void 0) {
    w.f64(v.countBy);
  }
  if (v.start !== void 0) {
    w.f64(v.start);
  }
  if (v.distance !== void 0) {
    w.f64(v.distance);
  }
  if (v.restart !== void 0) {
    w.utf16(v.restart);
  }
}
function readLineNumbering(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_count_by;
  if (bitAt(bm, 0)) f_count_by = r.f64();
  let f_start;
  if (bitAt(bm, 1)) f_start = r.f64();
  let f_distance;
  if (bitAt(bm, 2)) f_distance = r.f64();
  let f_restart;
  if (bitAt(bm, 3)) f_restart = r.utf16();
  const o = {};
  if (f_count_by !== void 0) o.countBy = f_count_by;
  if (f_start !== void 0) o.start = f_start;
  if (f_distance !== void 0) o.distance = f_distance;
  if (f_restart !== void 0) o.restart = f_restart;
  return o;
}
function writeColWidth(w, v, t) {
  void t;
  w.f64(v.widthTwips);
  w.f64(v.spaceTwips);
}
function readColWidth(r, t) {
  void t;
  const f_width_twips = r.f64();
  const f_space_twips = r.f64();
  const o = { widthTwips: f_width_twips, spaceTwips: f_space_twips };
  return o;
}
function writeMarkupOptions(w, v, t) {
  void t;
  w.bitmap([!!v.insDel, !!v.formatting, !!v.comments, v.authors !== void 0]);
  writeBalloons(w, v.balloons, t);
  if (v.authors !== void 0) {
    w.len(v.authors.length);
    for (const e0 of v.authors) {
      w.utf16(e0);
    }
  }
}
function readMarkupOptions(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_ins_del = bitAt(bm, 0);
  const f_formatting = bitAt(bm, 1);
  const f_comments = bitAt(bm, 2);
  const f_balloons = readBalloons(r, t);
  let f_authors;
  if (bitAt(bm, 3)) f_authors = r.list(8, () => r.utf16());
  const o = { insDel: f_ins_del, formatting: f_formatting, comments: f_comments, balloons: f_balloons };
  if (f_authors !== void 0) o.authors = f_authors;
  return o;
}
function writeHyphenationSettings(w, v, t) {
  void t;
  w.bitmap([!!v.auto, !!v.caps, v.zone !== void 0]);
  if (v.zone !== void 0) {
    w.f64(v.zone);
  }
  w.f64(v.limit);
}
function readHyphenationSettings(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_auto = bitAt(bm, 0);
  const f_caps = bitAt(bm, 1);
  let f_zone;
  if (bitAt(bm, 2)) f_zone = r.f64();
  const f_limit = r.f64();
  const o = { auto: f_auto, caps: f_caps, limit: f_limit };
  if (f_zone !== void 0) o.zone = f_zone;
  return o;
}
function writeHyphenationInfo(w, v, t) {
  void t;
  w.bitmap([!!v.auto, !!v.caps]);
  w.f64(v.zoneTwips);
  w.f64(v.limit);
}
function readHyphenationInfo(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_auto = bitAt(bm, 0);
  const f_caps = bitAt(bm, 1);
  const f_zone_twips = r.f64();
  const f_limit = r.f64();
  const o = { auto: f_auto, caps: f_caps, zoneTwips: f_zone_twips, limit: f_limit };
  return o;
}
function newTables() {
  return { generation: void 0 };
}
function tableLens(t) {
  void t;
  return [];
}
function newEncodeState(generation, tables = newTables()) {
  return { generation, tables, sent: new Array(0).fill(0) };
}
function decodeExec(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_EXEC) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_EXEC}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readExec(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeExec(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeExec(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_EXEC, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeComplete(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_COMPLETE) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_COMPLETE}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readComplete(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeComplete(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeComplete(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_COMPLETE, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeExecResult(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_EXEC_RESULT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_EXEC_RESULT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readExecResult(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeExecResult(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeExecResult(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_EXEC_RESULT, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeQuery(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_QUERY) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_QUERY}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readQuery(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeQuery(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeQuery(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_QUERY, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeQueryResult(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_QUERY_RESULT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_QUERY_RESULT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readQueryResult(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeQueryResult(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeQueryResult(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_QUERY_RESULT, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeSessionOpen(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_SESSION_OPEN) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SESSION_OPEN}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readSessionOpen(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeSessionOpen(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeSessionOpen(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_SESSION_OPEN, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeFontRequests(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_FONT_REQUESTS) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_FONT_REQUESTS}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readFontRequests(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeFontRequests(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeFontRequests(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_FONT_REQUESTS, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeFontFaces(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_FONT_FACES) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_FONT_FACES}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readFontFaces(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeFontFaces(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeFontFaces(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_FONT_FACES, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeSaveResult(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_SAVE_RESULT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SAVE_RESULT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readSaveResult(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeSaveResult(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeSaveResult(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_SAVE_RESULT, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeCaret(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_CARET) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_CARET}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readCaret(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeCaret(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeCaret(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_CARET, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeHit(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_HIT) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_HIT}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readHit(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeHit(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeHit(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_HIT, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeShellLines(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_SHELL_LINES) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SHELL_LINES}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readShellLines(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeShellLines(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeShellLines(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_SHELL_LINES, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}
function decodeSelRects(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC, SCHEMA_HASH);
  if (head.message !== MSG_SEL_RECTS) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_SEL_RECTS}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation } : void 0;
  if (reset) Object.assign(tables, newTables());
  try {
    const msg = readSelRects(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    }
    throw e;
  }
}
function encodeSelRects(msg, state) {
  const t = state.tables;
  const entries = new Writer();
  const body = new Writer();
  writeSelRects(body, msg, t);
  const w = new Writer();
  w.header(MAGIC, SCHEMA_HASH, MSG_SEL_RECTS, state.generation);
  w.raw(entries);
  w.raw(body);
  state.sent = tableLens(t);
  return w.finish();
}

// ../../../core/crates/uo-docx/js/paste-tree.mjs
var ATTRS = ["style", "class", "align", "face", "color", "size", "href", "src", "width", "height"];
var CSS = ["fontWeight", "fontStyle", "textDecorationLine", "textDecoration", "color", "fontFamily", "fontSize", "verticalAlign", "textTransform", "fontVariant", "fontVariantCaps", "display", "textAlign"];
var Enc = class {
  constructor() {
    this.buf = new Uint8Array(1024);
    this.n = 0;
  }
  grow(k) {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const b = new Uint8Array(size);
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
  }
  u8(x) {
    this.grow(1);
    this.buf[this.n++] = x & 255;
  }
  u16(x) {
    this.grow(2);
    this.buf[this.n++] = x & 255;
    this.buf[this.n++] = x >>> 8 & 255;
  }
  u32(x) {
    this.grow(4);
    for (let i = 0; i < 4; i++) this.buf[this.n++] = x >>> 8 * i & 255;
  }
  str(s) {
    this.u32(s.length);
    this.grow(2 * s.length);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      this.buf[this.n++] = c & 255;
      this.buf[this.n++] = c >>> 8;
    }
  }
  bytes() {
    return this.buf.slice(0, this.n);
  }
};
var KIND = { 1: 1, 3: 3, 4: 4, 8: 8 };
function fragmentNodes(body) {
  const nodes = [];
  const stack = [body];
  while (stack.length) {
    const x = stack.pop();
    if (typeof x === "number") {
      nodes[x].size = nodes.length - x;
      continue;
    }
    const i = nodes.length;
    nodes.push({ node: x, size: 1 });
    if (x.nodeType !== 1) continue;
    stack.push(i);
    const kids = [];
    for (let c = x.firstChild; c; c = c.nextSibling) if (KIND[c.nodeType]) kids.push(c);
    for (let k = kids.length - 1; k >= 0; k--) stack.push(kids[k]);
  }
  return nodes;
}
function tablesDom(html) {
  let doc;
  try {
    doc = new DOMParser().parseFromString(html, "text/html");
  } catch {
    return [];
  }
  const out = [];
  for (const tbl of [...doc.querySelectorAll("table")].filter((x) => !x.parentElement?.closest("table"))) {
    const trs = [...tbl.querySelectorAll(":scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr")];
    out.push(trs.map((tr) => [...tr.children].filter((x) => x.tagName === "TD" || x.tagName === "TH").map((td) => {
      const blocks = [...td.querySelectorAll("p, div, li")];
      const paras = blocks.length ? blocks.map((b) => b.textContent ?? "") : td.innerHTML.split(/<br\s*\/?>/i).map((h) => {
        const d = doc.createElement("div");
        d.innerHTML = h;
        return d.textContent ?? "";
      });
      return { th: td.tagName === "TH", colspan: td.getAttribute("colspan"), rowspan: td.getAttribute("rowspan"), paras };
    })));
  }
  return out;
}
function encodePaste(html, fragmentOf) {
  const e = new Enc();
  for (const c of "UOPT") e.u8(c.charCodeAt(0));
  e.u16(1);
  e.u16(0);
  e.str(html);
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${fragmentOf(html)}</body></html>`, "text/html");
  const nodes = fragmentNodes(doc.body);
  e.u32(nodes.length);
  for (const { node, size } of nodes) {
    e.u8(KIND[node.nodeType]);
    e.u32(size);
    if (node.nodeType !== 1) {
      e.str(node.nodeValue ?? "");
      continue;
    }
    e.str(node.tagName);
    const attrs = ATTRS.map((a) => node.getAttribute(a)).map((v) => v ? v : null);
    let mask = 0;
    attrs.forEach((v, i) => {
      if (v !== null) mask |= 1 << i;
    });
    e.u16(mask);
    for (const v of attrs) if (v !== null) e.str(v);
    const st = node.style;
    const css = CSS.map((k) => st && st[k] ? st[k] : null);
    mask = 0;
    css.forEach((v, i) => {
      if (v !== null) mask |= 1 << i;
    });
    e.u16(mask);
    for (const v of css) if (v !== null) e.str(v);
  }
  const tables = tablesDom(html);
  e.u32(tables.length);
  for (const rows of tables) {
    e.u32(rows.length);
    for (const row of rows) {
      e.u32(row.length);
      for (const c of row) {
        const cs = c.colspan ? c.colspan : null, rs = c.rowspan ? c.rowspan : null;
        e.u8((c.th ? 1 : 0) | (cs !== null ? 2 : 0) | (rs !== null ? 4 : 0));
        if (cs !== null) e.str(cs);
        if (rs !== null) e.str(rs);
        e.u32(c.paras.length);
        for (const p of c.paras) e.str(p);
      }
    }
  }
  return { bytes: e.bytes(), nodes: nodes.length, depth: depthOf(nodes) };
}
function depthOf(nodes) {
  let max = 0;
  const ends = [];
  nodes.forEach((n, i) => {
    while (ends.length && ends[ends.length - 1] <= i) ends.pop();
    ends.push(i + n.size);
    if (ends.length > max) max = ends.length;
  });
  return max;
}

// ../../../core/crates/uo-wasm/js/session-stories.mjs
var enc = new TextEncoder();
var dec = new TextDecoder();
var DIRS = { left: 0, right: 1, up: 2, down: 3 };
function bindStories(w, uo) {
  const { Buf, put } = uo.render;
  const raw = (what, f) => {
    let ptr;
    try {
      ptr = f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, what);
      throw e;
    }
    return new Buf(ptr).take();
  };
  const json = (what, f) => {
    const { status, data } = raw(what, f);
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec.decode(data), what);
    return JSON.parse(dec.decode(data));
  };
  const outcome = (what, f) => {
    const { status, data } = raw(what, f);
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec.decode(data), what);
    return decodeExecResult(data, newTables()).outcome;
  };
  const quads = (what, f) => {
    const { status, data } = raw(what, f);
    if (status !== 0) throw new SessionError(status, "", what);
    const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out = [];
    for (let i = 0; i + 32 <= data.length; i += 32) out.push({ x: d.getFloat64(i, true), y: d.getFloat64(i + 8, true), w: d.getFloat64(i + 16, true), h: d.getFloat64(i + 24, true) });
    return out;
  };
  const text = (s) => {
    const b = enc.encode(s ?? "");
    return b.length === 0 ? [0, 0] : [put(b), b.length];
  };
  const sepText = (sep) => sep === void 0 || sep === null ? "" : typeof sep === "object" ? `char:${sep.char}` : String(sep);
  return {
    /** `{ ctx: { kind, ... }, tableSel, locked }` */
    storyContext(s) {
      return json("storyContext", () => w.uo_shell_story_context(s.ptr));
    },
    /** the line under page twips `(x, y)` of `page` and where it is (`engLineAt` + `locateRef`), or null */
    locateAt(s, layout, page, x, y) {
      return json("locateAt", () => w.uo_shell_locate_at(s.ptr, layout.ptr, page >>> 0, x, y));
    },
    /** the innermost table cell box under `(x, y)` (`cellBoxAtPoint`), or null */
    cellAt(s, layout, page, x, y) {
      return json("cellAt", () => w.uo_shell_cell_at(s.ptr, layout.ptr, page >>> 0, x, y));
    },
    /** `getTableState()` (+ `anchor`, `path`, `layoutIn`), or null */
    tableState(s, layout) {
      return json("tableState", () => w.uo_shell_table_state(s.ptr, layout ? layout.ptr : 0));
    },
    /** the boxes of the selection of cells on `page` */
    tableSelRects(s, layout, page) {
      return quads("tableSelRects", () => w.uo_shell_table_sel_rects(s.ptr, layout.ptr, page >>> 0));
    },
    /** every placed cell box on `page` (gridlines) */
    cellBoxes(layout, page) {
      return quads("cellBoxes", () => w.uo_shell_cell_boxes(layout.ptr, page >>> 0));
    },
    /** `tableNavigate(dir, extend)`: an ExecOutcome when the key is handled, null for the default move */
    tableNavigate(s, layout, dir, extend = false) {
      const d = DIRS[dir];
      if (d === void 0) return null;
      return outcome("tableNavigate", () => w.uo_shell_table_navigate(s.ptr, layout.ptr, d, extend ? 1 : 0));
    },
    /** `moveCell(dir)` (Tab, Shift+Tab): an ExecOutcome, or null when nothing moves */
    moveCell(s, layout, dir) {
      return outcome("moveCell", () => w.uo_shell_move_cell(s.ptr, layout.ptr, dir < 0 ? -1 : 1));
    },
    /** the drag of a selection of cells from the cell being edited (`dragCellSel`): an ExecOutcome when it changed, else null */
    dragCellSel(s, layout, page, x, y) {
      return outcome("dragCellSel", () => w.uo_shell_drag_cell_sel(s.ptr, layout.ptr, page >>> 0, x, y));
    },
    /** the header and footer facts of `page`, or null */
    hfPage(s, layout, page) {
      return json("hfPage", () => w.uo_shell_hf_page(s.ptr, layout.ptr, page >>> 0));
    },
    /** the note run at a position of the edited story (`noteRunAt`), or null */
    noteAt(s, para, offset) {
      return json("noteAt", () => w.uo_shell_note_at(s.ptr, para >>> 0, offset >>> 0));
    },
    /** the text box under `(x, y)` (`hitTextbox`; `tol` twips of border), or null */
    textboxAt(s, layout, page, x, y, tol) {
      return json("textboxAt", () => w.uo_shell_textbox_at(s.ptr, layout.ptr, page >>> 0, x, y, tol));
    },
    /** `sortInfo(separator)`, or null */
    sortInfo(s, separator) {
      const ch = separator === "comma" ? "," : separator && typeof separator === "object" ? separator.char : "";
      return json("sortInfo", () => w.uo_shell_sort_info(s.ptr, ...text(ch)));
    },
    /** `textToTableGuess(separator, cols)`, or null */
    textToTableGuess(s, separator, cols) {
      return json("textToTableGuess", () => w.uo_shell_text_to_table_guess(s.ptr, ...text(sepText(separator)), cols ?? 0));
    }
  };
}

// ../../../core/crates/uo-wasm/js/session-completion.mjs
var enc2 = new TextEncoder();
var dec2 = new TextDecoder();
function bindCompletion(w, uo) {
  const { Buf, put } = uo.render;
  const raw = (what, f) => {
    let ptr;
    try {
      ptr = f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, what);
      throw e;
    }
    return new Buf(ptr).take();
  };
  const json = (what, f) => {
    const { status, data } = raw(what, f);
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec2.decode(data), what);
    return JSON.parse(dec2.decode(data));
  };
  const outcome = (what, f) => {
    const { status, data } = raw(what, f);
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec2.decode(data), what);
    return decodeExecResult(data, newTables()).outcome;
  };
  const text = (s) => {
    const b = enc2.encode(s ?? "");
    return b.length === 0 ? [0, 0] : [put(b), b.length];
  };
  const text_ = text;
  const hops = (path) => JSON.stringify((path ?? []).map((h) => [h.r, h.c, h.b ?? -1]));
  return {
    /** `listInfo()` + `canContinue`, or null outside a list */
    listInfo(s) {
      return json("listInfo", () => w.uo_shell_list_info(s.ptr));
    },
    /** `documentLists()` */
    documentLists(s) {
      return json("documentLists", () => w.uo_shell_document_lists(s.ptr)) ?? [];
    },
    /** `listStylesInDocument()` */
    listStyles(s) {
      return json("listStyles", () => w.uo_shell_list_styles(s.ptr)) ?? [];
    },
    /** `numberingValueInfo()`, or null */
    numberingValue(s) {
      return json("numberingValue", () => w.uo_shell_numbering_value(s.ptr));
    },
    /** `listLibrary(kind)` in the session's language of the interface */
    listLibrary(s, kind) {
      const k = kind === "bullet" ? 0 : kind === "number" ? 1 : 2;
      return json("listLibrary", () => w.uo_shell_list_library(s.ptr, k)) ?? [];
    },
    /** the table style gallery's entries before the shell's sort */
    tableStyles(s) {
      return json("tableStyles", () => w.uo_shell_table_styles(s.ptr)) ?? [];
    },
    /** `tableStyleXml(nameOrId)`, or null */
    tableStyleXml(s, nameOrId) {
      return json("tableStyleXml", () => w.uo_shell_table_style_xml(s.ptr, ...text(nameOrId)));
    },
    /** `tableStyleBases()` */
    tableStyleBases(s) {
      return json("tableStyleBases", () => w.uo_shell_table_style_bases(s.ptr)) ?? [];
    },
    /** `newTableStyleId(name)` */
    newTableStyleId(s, name) {
      return json("newTableStyleId", () => w.uo_shell_new_table_style_id(s.ptr, ...text(name)));
    },
    /** the grid column widths of the table at `anchor`/`path`, or null */
    tableGrid(s, anchor, path) {
      return json("tableGrid", () => w.uo_shell_table_grid(s.ptr, anchor >>> 0, ...text(hops(path))));
    },
    /** `hasCellsClip()` of the page's ring */
    hasCellsClip() {
      return !!json("hasCellsClip", () => w.uo_shell_has_cells_clip());
    },
    /** the kind of each ring item by id */
    clipboardKinds() {
      return new Map(json("clipboardKinds", () => w.uo_shell_clipboard_kinds()) ?? []);
    },
    /**
     * the layout of a preview mini-document (a WriteLayout: free it): `kind` 'cover' `{ id, lang }`, 'watermark'
     * `{ id, lang }`, 'tableStyleXml' `{ xml, look, lang }`, 'tableStyle' `{ name, look }`, 'renderClip' (the pending
     * Paste as Picture), 'headerFooter' `{ gallery, id, lang, section }`; throws the last error when there is nothing to show
     */
    preview(s, env, kind, args = {}, now = Date.now()) {
      const k = { cover: 0, watermark: 1, tableStyleXml: 2, tableStyle: 3, renderClip: 4, headerFooter: 5 }[kind];
      if (k === void 0) throw new SessionError(5, `preview kind ${kind}`, "preview");
      const t = now instanceof Date ? now.getTime() : now;
      let p;
      try {
        p = w.uo_shell_preview(s.ptr, env.ptr, k, ...text(JSON.stringify(args ?? {})), t, -new Date(t).getTimezoneOffset());
      } catch (e) {
        if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, "preview");
        throw e;
      }
      if (!p) throw uo.lastError("preview");
      return uo.wrapLayout(p);
    },
    /** `watermarkTextBox(text, font, sizePt)` over the page's fonts `env`: `{ widthPt, heightPt }` */
    watermarkTextBox(s, env, text2, font, sizePt) {
      return json("watermarkTextBox", () => w.uo_shell_watermark_text_box(s.ptr, env.ptr, ...text_(JSON.stringify({ text: text2, font, sizePt }))));
    },
    /** `defineListLevel({ ..., picture })`: the level's format and the picture (`{ data, ext, wPt, hPt, name }`): an ExecOutcome */
    defineListLevelPicture(s, format, pic) {
      const d = pic.data.length ? [put(pic.data), pic.data.length] : [0, 0];
      const j = text(JSON.stringify({ format, ext: pic.ext, wPt: pic.wPt, hPt: pic.hPt, name: pic.name }));
      return outcome("defineListLevelPicture", () => w.uo_shell_define_list_level_picture(s.ptr, ...j, ...d));
    },
    /** the shape parts of `selectedShape().format` (ED-213): `{ fill, style?, textbox, body?, story? }`, or null */
    shapeParts(s) {
      return json("shapeParts", () => w.uo_shell_shape_parts(s.ptr));
    },
    /** the clip identities of a Paste Link between two sessions: `{ me, clip, link }` */
    linkOrigin(s) {
      return json("linkOrigin", () => w.uo_shell_link_origin(s.ptr));
    },
    /** `sectPrAt(section)`: the body section's properties (the TS SectPr object) */
    sectPrAt(s, section) {
      return json("sectPrAt", () => w.uo_shell_sect_pr_at(s.ptr, Math.max(0, Math.trunc(section) || 0) >>> 0));
    },
    /** `headerFooterTemplateXml(gallery, id)` in the language `lang`, or null */
    hfTemplateXml(s, gallery, id, lang) {
      return json("hfTemplateXml", () => w.uo_shell_hf_template_xml(s.ptr, ...text(JSON.stringify({ gallery, id, lang }))));
    },
    /** the page margins of the pending Paste as Picture (`{ left, right }` twips), or null */
    renderClipMargins(s) {
      return json("renderClipMargins", () => w.uo_shell_render_clip_margins(s.ptr));
    },
    /** `saveSelectionToTextboxGallery`'s item: `{ xml, name }` (the box's docPr name or null), or null */
    textboxGalleryItem(s) {
      return json("textboxGalleryItem", () => w.uo_shell_textbox_gallery_item(s.ptr));
    },
    /** the embedded object at the body position (`oleRunAt`): `{ para, run, progId, ext }` or null */
    oleAt(s, para, offset) {
      return json("oleAt", () => w.uo_shell_ole_at(s.ptr, para >>> 0, offset >>> 0));
    },
    /** the bytes of the embedded package at the body position, or null */
    oleData(s, para, offset) {
      const { status, data } = raw("oleData", () => w.uo_shell_ole_data(s.ptr, para >>> 0, offset >>> 0));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, dec2.decode(data), "oleData");
      return data;
    },
    /** `editEmbeddedObject`'s commit: the package and the preview of the body run `(para, run)`: an ExecOutcome */
    replaceOle(s, para, run, data, png, widthTwips, heightTwips) {
      const d = data.length ? [put(data), data.length] : [0, 0];
      const p = png.length ? [put(png), png.length] : [0, 0];
      return outcome("replaceOle", () => w.uo_shell_replace_ole(s.ptr, para >>> 0, run >>> 0, ...d, ...p, widthTwips, heightTwips));
    },
    /** a shell edit (`{ t, ... }`; the hops of `path` as StoryHop): an ExecOutcome */
    edit(s, e) {
      const v = e.path ? { ...e, path: (e.path ?? []).map((h) => [h.r, h.c, h.b ?? -1]) } : e;
      return outcome("edit", () => w.uo_shell_edit(s.ptr, ...text(JSON.stringify(v))));
    }
  };
}

// ../../../core/crates/uo-wasm/js/session-format.mjs
var dec3 = new TextDecoder();
var enc3 = new TextEncoder();
function packStrings(list) {
  let n = 4;
  for (const s of list) n += 4 + s.length * 2;
  const out = new Uint8Array(n);
  const d = new DataView(out.buffer);
  d.setUint32(0, list.length, true);
  let at = 4;
  for (const s of list) {
    d.setUint32(at, s.length, true);
    at += 4;
    for (let i = 0; i < s.length; i++) {
      d.setUint16(at, s.charCodeAt(i), true);
      at += 2;
    }
  }
  return out;
}
function bindFormat(w, uo) {
  const { Buf, put } = uo.render;
  const raw = (what, f) => {
    let ptr;
    try {
      ptr = f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, what);
      throw e;
    }
    return new Buf(ptr).take();
  };
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const strs = (list) => arg(list.length ? packStrings(list) : new Uint8Array(0));
  const strsAlways = (list) => arg(packStrings(list));
  const utf162 = (data) => {
    const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let s = "";
    const CH = 8192;
    for (let i = 0; i + 1 < data.length; i += CH * 2) {
      const units = [];
      for (let k = i; k < Math.min(data.length - 1, i + CH * 2); k += 2) units.push(d.getUint16(k, true));
      s += String.fromCharCode(...units);
    }
    return s;
  };
  return {
    /** a JSON read (`what` as `uo_shell_fmt_json`), `args` strings; null for status 1 */
    json(session, what, args = []) {
      const { status, data } = raw("fmtJson", () => w.uo_shell_fmt_json(session.ptr, what >>> 0, ...strs(args.map(String))));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "fmtJson");
      return JSON.parse(dec3.decode(data));
    },
    /** a native-only command: an ExecOutcome */
    exec(session, what, args = []) {
      const { status, data } = raw("fmtExec", () => w.uo_shell_fmt_exec(session.ptr, what >>> 0, ...strsAlways(args.map(String))));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "fmtExec");
      return decodeExecResult(data, newTables()).outcome;
    },
    /** the environment's hyphenation patterns for the Manual Hyphenation (null env: none) */
    hyphenation(session, env) {
      raw("fmtHyphenation", () => {
        w.uo_shell_fmt_hyphenation(session.ptr, env ? env.ptr : 0);
        return 0;
      });
    },
    /** `exportOdt({ images })`: the .odt bytes */
    exportOdt(session, omitImages = false) {
      const { status, data } = raw("exportOdt", () => w.uo_shell_fmt_export(session.ptr, 0, ...strsAlways([omitImages ? "omit" : "embed"])));
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "exportOdt");
      return data;
    },
    /** `exportHtml`/`exportMarkdown`: `uris` [drawing id, data URI][] */
    exportText(session, markdown, title, omit, uris = []) {
      const list = [title === void 0 || title === null ? "" : String(title), omit ? "omit" : "data"];
      for (const [id, u] of uris) list.push(String(id), u);
      const { status, data } = raw("exportText", () => w.uo_shell_fmt_export(session.ptr, markdown ? 2 : 1, ...strsAlways(list)));
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "exportText");
      return utf162(data);
    },
    /** the images the HTML/Markdown export resolves: `[{ id, ext, data }]` (`collectImages()`) */
    images(session) {
      const { status, data } = raw("images", () => w.uo_shell_fmt_export(session.ptr, 3, 0, 0));
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "images");
      const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const n = d.getUint32(0, true);
      const out = [];
      let at = 4;
      for (let i = 0; i < n; i++) {
        const id = d.getUint32(at, true);
        at += 4;
        const el = d.getUint32(at, true);
        at += 4;
        const ext = dec3.decode(data.subarray(at, at + el));
        at += el;
        const bl = d.getUint32(at, true);
        at += 4;
        out.push({ id, ext, data: data.slice(at, at + bl) });
        at += bl;
      }
      return out;
    },
    /**
     * `loadOdt(bytes)`: the session handle of an .odt (a `WriteSession` of `ss`, the binding of `bindSession`), `o` as
     * `ss.open`'s options. Throws the module's last error when the document does not open.
     */
    openOdt(ss, bytes, o = {}) {
      const m = { protected: o.protected ?? false, seed: o.seed ?? 1 };
      if (o.author !== void 0) m.author = o.author;
      if (o.lang !== void 0) m.lang = o.lang;
      if (o.clock !== void 0) m.clock = o.clock instanceof Date ? localNow(o.clock) : o.clock;
      const opts = encodeSessionOpen(m, newEncodeState(0));
      let p;
      try {
        p = w.uo_shell_open_odt(o.env ? o.env.ptr : 0, ...arg(opts), ...arg(bytes));
      } catch (e) {
        if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, "openOdt");
        throw e;
      }
      if (!p) throw uo.lastError("openOdt");
      return new ss.WriteSession(p);
    },
    /** the engine line of the focus for the ruler: `{ page, x, y, frame, pfmt }` or null */
    ruler(session, layout) {
      const { status, data } = raw("ruler", () => w.uo_shell_fmt_ruler(session.ptr, layout.ptr));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "ruler");
      return JSON.parse(dec3.decode(data));
    },
    /** the view the shell engine lays out: 0 print, 1 web (`widthTw`), 2 draft, 3 outline */
    setView(engine, kind, widthTw = 0) {
      raw("setView", () => {
        w.uo_shell_engine_set_view(engine.ptr, kind >>> 0, widthTw);
        return 0;
      });
    },
    /** wave 7c (V): the editor's continuous view (1 Web, 2 Draft, 3 Outline, 0 Print): one sheet, the TS margin, Word's
     *  content (`tsStrict`: the frozen TS's rules where Word differs) */
    setContinuous(engine, kind, widthTw = 0, marginTw = 600, tsStrict = false) {
      raw("setContinuous", () => {
        w.uo_shell_engine_set_continuous(engine.ptr, kind >>> 0, widthTw, marginTw, tsStrict ? 1 : 0);
        return 0;
      });
    },
    /** the layout of the TOC gallery preview `id` (0 auto1, 1 auto2, 2 manual): a WriteLayout (free it) */
    tocTemplate(session, env, id, now = Date.now()) {
      let p;
      try {
        p = w.uo_shell_fmt_toc_template(session.ptr, env.ptr, id >>> 0, now instanceof Date ? now.getTime() : now, -new Date(now).getTimezoneOffset());
      } catch (e) {
        if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, "tocTemplate");
        throw e;
      }
      if (!p) throw uo.lastError("tocTemplate");
      return uo.wrapLayout(p);
    },
    /** the crop of the TOC preview `id`: `{ cropLeft, marginRight }` or null */
    tocCrop(session, id) {
      const { status, data } = raw("tocCrop", () => w.uo_shell_fmt_toc_crop(session.ptr, id >>> 0));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "tocCrop");
      return JSON.parse(dec3.decode(data));
    },
    /** File > Save as XPS (fix round 2, D-A1-2): the XPS package of a layout's pages, written in Rust (uo-pdf `xps`) */
    xps(layout) {
      const { status, data } = raw("xps", () => w.uo_shell_fmt_xps(layout.ptr));
      if (status !== 0) throw new SessionError(status, dec3.decode(data), "xps");
      return data.slice();
    },
    /** `TextEncoder` helper for the shell (UTF-8 lengths of the image ext) */
    utf8: (s) => enc3.encode(s)
  };
}

// ../../../core/crates/uo-wasm/js/gen/render.ts
var MAGIC2 = new Uint8Array([85, 79, 82, 80]);
var SCHEMA_HASH2 = new Uint8Array([8, 54, 199, 42, 227, 157, 58, 89]);
var MSG_PAGE = 0;
function readFace(r, t) {
  void t;
  const bm = r.bitmap(6);
  const f_key = t.sym.list[r.ref(0, "sym")];
  const f_family = t.sym.list[r.ref(0, "sym")];
  const f_bold = bitAt(bm, 0);
  const f_italic = bitAt(bm, 1);
  const f_synth_bold = bitAt(bm, 2);
  const f_synth_italic = bitAt(bm, 3);
  const f_stand_in = bitAt(bm, 4);
  const f_has_bytes = bitAt(bm, 5);
  const f_upem = r.u32();
  const o = { key: f_key, family: f_family, bold: f_bold, italic: f_italic, synthBold: f_synth_bold, synthItalic: f_synth_italic, standIn: f_stand_in, hasBytes: f_has_bytes, upem: f_upem };
  return o;
}
function readImage(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_ext = t.sym.list[r.ref(0, "sym")];
  const f_byte_len = r.u32();
  const f_has_svg = bitAt(bm, 0);
  const f_width_twips = r.f64();
  const f_height_twips = r.f64();
  let f_natural;
  if (bitAt(bm, 1)) f_natural = readPxSize(r, t);
  let f_effects;
  if (bitAt(bm, 2)) f_effects = readImageEffects(r, t);
  const o = { ext: f_ext, byteLength: f_byte_len, hasSvg: f_has_svg, widthTwips: f_width_twips, heightTwips: f_height_twips };
  if (f_natural !== void 0) o.natural = f_natural;
  if (f_effects !== void 0) o.effects = f_effects;
  return o;
}
function readPxSize(r, t) {
  void t;
  const f_w = r.u32();
  const f_h = r.u32();
  const o = { w: f_w, h: f_h };
  return o;
}
function readImageEffects(r, t) {
  void t;
  const bm = r.bitmap(5);
  const f_gray = bitAt(bm, 0);
  let f_gain;
  if (bitAt(bm, 1)) f_gain = r.f64();
  let f_bright;
  if (bitAt(bm, 2)) f_bright = r.f64();
  const f_floor = bitAt(bm, 3);
  let f_bi_level;
  if (bitAt(bm, 4)) f_bi_level = r.f64();
  const o = { gray: f_gray, floor: f_floor };
  if (f_gain !== void 0) o.gain = f_gain;
  if (f_bright !== void 0) o.bright = f_bright;
  if (f_bi_level !== void 0) o.biLevel = f_bi_level;
  return o;
}
function readPage(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_w = r.f64();
  const f_h = r.f64();
  let f_background;
  if (bitAt(bm, 0)) f_background = t.sym.list[r.ref(0, "sym")];
  let f_background_fill;
  if (bitAt(bm, 1)) f_background_fill = r.ref(4, "page_fills");
  const f_background_show = bitAt(bm, 2);
  const f_items = r.list(24, () => readItem(r, t));
  const f_app = r.bytes();
  const o = { widthTw: f_w, heightTw: f_h, backgroundShow: f_background_show, items: f_items, app: f_app };
  if (f_background !== void 0) o.background = f_background;
  if (f_background_fill !== void 0) o.backgroundFill = f_background_fill;
  return o;
}
function readItem(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readGlyphRun(r, t), { t: "glyphs" });
      break;
    case 1:
      out = Object.assign(readRect(r, t), { t: "rect" });
      break;
    case 2:
      out = Object.assign(readLine(r, t), { t: "line" });
      break;
    case 3:
      out = Object.assign(readImageItem(r, t), { t: "image" });
      break;
    case 4:
      out = Object.assign(readShapeItem(r, t), { t: "shape" });
      break;
    case 5:
      out = Object.assign(readPathItem(r, t), { t: "path" });
      break;
    case 6:
      out = Object.assign(readClip(r, t), { t: "clip" });
      break;
    case 7:
      out = Object.assign(readXform(r, t), { t: "xform" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of Item`);
  }
  return out;
}
function readGlyphRun(r, t) {
  void t;
  const bm = r.bitmap(14);
  const f_face = r.ref(1, "faces");
  const f_size_pt = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_y = r.f64();
  const f_glyphs = readGlyphColumns(r, t);
  let f_scale_x;
  if (bitAt(bm, 0)) f_scale_x = r.f64();
  const f_synth_bold = bitAt(bm, 1);
  const f_synth_italic = bitAt(bm, 2);
  let f_alpha;
  if (bitAt(bm, 3)) f_alpha = r.f64();
  const f_as_path = bitAt(bm, 4);
  const f_colr = bitAt(bm, 5);
  let f_fx;
  if (bitAt(bm, 6)) f_fx = r.ref(3, "text_fx");
  let f_text;
  if (bitAt(bm, 7)) f_text = r.utf16();
  let f_joins;
  if (bitAt(bm, 8)) f_joins = r.bitList();
  let f_remap;
  if (bitAt(bm, 9)) f_remap = r.list(16, () => readCpRemap(r, t));
  let f_outlines;
  if (bitAt(bm, 10)) f_outlines = r.list(16, () => readGlyphOutline(r, t));
  let f_box;
  if (bitAt(bm, 11)) f_box = readBox(r, t);
  let f_fx_fill_geom;
  if (bitAt(bm, 12)) f_fx_fill_geom = readGradGeom(r, t);
  let f_fx_outline_geom;
  if (bitAt(bm, 13)) f_fx_outline_geom = readGradGeom(r, t);
  const o = { face: f_face, sizePt: f_size_pt, color: f_color, y: f_y, glyphs: f_glyphs, synthBold: f_synth_bold, synthItalic: f_synth_italic, asPath: f_as_path, colr: f_colr };
  if (f_scale_x !== void 0) o.scaleX = f_scale_x;
  if (f_alpha !== void 0) o.alpha = f_alpha;
  if (f_fx !== void 0) o.fx = f_fx;
  if (f_text !== void 0) o.text = f_text;
  if (f_joins !== void 0) o.joins = f_joins;
  if (f_remap !== void 0) o.remap = f_remap;
  if (f_outlines !== void 0) o.outlines = f_outlines;
  if (f_box !== void 0) o.box = f_box;
  if (f_fx_fill_geom !== void 0) o.fxFillGeom = f_fx_fill_geom;
  if (f_fx_outline_geom !== void 0) o.fxOutlineGeom = f_fx_outline_geom;
  return o;
}
function readGlyphColumns(r, t) {
  void t;
  const n = r.listLen(73);
  const out = [];
  for (let i = 0; i < n; i++) out.push({});
  for (let i = 0; i < n; i++) out[i].cp = r.u32();
  for (let i = 0; i < n; i++) out[i].x = r.f64();
  const present_gid = r.bits(n);
  for (let i = 0; i < n; i++) {
    if (bitAt(present_gid, i)) out[i].gid = r.u32();
  }
  return out;
}
function readCpRemap(r, t) {
  void t;
  const f_index = r.u32();
  const f_cp = r.u32();
  const o = { index: f_index, cp: f_cp };
  return o;
}
function readGlyphOutline(r, t) {
  void t;
  const f_index = r.u32();
  const f_cmds = r.list(8, () => readOutlineCmd(r, t));
  const o = { index: f_index, cmds: f_cmds };
  return o;
}
function readOutlineCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPt(r, t), { op: "M" });
      break;
    case 1:
      out = Object.assign(readPt(r, t), { op: "L" });
      break;
    case 2:
      out = Object.assign(readQuad(r, t), { op: "Q" });
      break;
    case 3:
      out = Object.assign(readCubic(r, t), { op: "C" });
      break;
    case 4:
      out = { op: "Z" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of OutlineCmd`);
  }
  return out;
}
function readPt(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { x: f_x, y: f_y };
  return o;
}
function readQuad(r, t) {
  void t;
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { x1: f_x1, y1: f_y1, x: f_x, y: f_y };
  return o;
}
function readCubic(r, t) {
  void t;
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x2 = r.f64();
  const f_y2 = r.f64();
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { x1: f_x1, y1: f_y1, x2: f_x2, y2: f_y2, x: f_x, y: f_y };
  return o;
}
function readBox(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const o = { x: f_x, y: f_y, w: f_w, h: f_h };
  return o;
}
function readRect(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_fill = t.sym.list[r.ref(0, "sym")];
  let f_alpha;
  if (bitAt(bm, 0)) f_alpha = r.f64();
  const o = { x: f_x, y: f_y, w: f_w, h: f_h, fill: f_fill };
  if (f_alpha !== void 0) o.alpha = f_alpha;
  return o;
}
var LINE_DASH_TAGS = ["dotted", "dashed", "dashDot", "dashDotDot", "bdrDot", "bdrDash", "bdrDashDot", "bdrDashDotDot", "bdrDashSmall"];
var LINE_DASH_INDEX = new Map(LINE_DASH_TAGS.map((s, i) => [s, i]));
function readLineDash(r, t) {
  void t;
  return LINE_DASH_TAGS[r.tag("LineDash", LINE_DASH_TAGS.length)];
}
function readLine(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x2 = r.f64();
  const f_y2 = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_width_pt = r.f64();
  let f_dash;
  if (bitAt(bm, 0)) f_dash = readLineDash(r, t);
  const o = { x1: f_x1, y1: f_y1, x2: f_x2, y2: f_y2, color: f_color, widthPt: f_width_pt };
  if (f_dash !== void 0) o.dash = f_dash;
  return o;
}
function readLtrb2(r, t) {
  void t;
  const f_l = r.f64();
  const f_t = r.f64();
  const f_r = r.f64();
  const f_b = r.f64();
  const o = { l: f_l, t: f_t, r: f_r, b: f_b };
  return o;
}
function readImageItem(r, t) {
  void t;
  const bm = r.bitmap(5);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_image = r.ref(2, "images");
  let f_crop;
  if (bitAt(bm, 0)) f_crop = readLtrb2(r, t);
  let f_rot;
  if (bitAt(bm, 1)) f_rot = r.f64();
  const f_flip_h = bitAt(bm, 2);
  const f_flip_v = bitAt(bm, 3);
  let f_pic;
  if (bitAt(bm, 4)) f_pic = readPictureLook(r, t);
  const o = { x: f_x, y: f_y, w: f_w, h: f_h, image: f_image, flipH: f_flip_h, flipV: f_flip_v };
  if (f_crop !== void 0) o.crop = f_crop;
  if (f_rot !== void 0) o.rot = f_rot;
  if (f_pic !== void 0) o.pic = f_pic;
  return o;
}
function readAdjValue(r, t) {
  void t;
  const f_name = t.sym.list[r.ref(0, "sym")];
  const f_value = r.f64();
  const o = { name: f_name, value: f_value };
  return o;
}
function readPresetSpec(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_prst = t.sym.list[r.ref(0, "sym")];
  let f_adj;
  if (bitAt(bm, 0)) f_adj = r.list(72, () => readAdjValue(r, t));
  const o = { prst: f_prst };
  if (f_adj !== void 0) o.adj = f_adj;
  return o;
}
function readPicLine2(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const f_width_pt = r.f64();
  let f_dash;
  if (bitAt(bm, 0)) f_dash = t.sym.list[r.ref(0, "sym")];
  let f_cmpd;
  if (bitAt(bm, 1)) f_cmpd = t.sym.list[r.ref(0, "sym")];
  let f_cap;
  if (bitAt(bm, 2)) f_cap = t.sym.list[r.ref(0, "sym")];
  let f_join;
  if (bitAt(bm, 3)) f_join = t.sym.list[r.ref(0, "sym")];
  const o = { color: f_color, alpha: f_alpha, widthPt: f_width_pt };
  if (f_dash !== void 0) o.dash = f_dash;
  if (f_cmpd !== void 0) o.cmpd = f_cmpd;
  if (f_cap !== void 0) o.cap = f_cap;
  if (f_join !== void 0) o.join = f_join;
  return o;
}
var SHADOW_KIND_TAGS = ["outer", "inner"];
var SHADOW_KIND_INDEX = new Map(SHADOW_KIND_TAGS.map((s, i) => [s, i]));
function readShadowKind(r, t) {
  void t;
  return SHADOW_KIND_TAGS[r.tag("ShadowKind", SHADOW_KIND_TAGS.length)];
}
function readPicShadow2(r, t) {
  void t;
  const bm = r.bitmap(6);
  const f_kind = readShadowKind(r, t);
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const f_blur_pt = r.f64();
  const f_dist_pt = r.f64();
  const f_dir_deg = r.f64();
  let f_sx;
  if (bitAt(bm, 0)) f_sx = r.f64();
  let f_sy;
  if (bitAt(bm, 1)) f_sy = r.f64();
  let f_kx_deg;
  if (bitAt(bm, 2)) f_kx_deg = r.f64();
  let f_ky_deg;
  if (bitAt(bm, 3)) f_ky_deg = r.f64();
  let f_algn;
  if (bitAt(bm, 4)) f_algn = t.sym.list[r.ref(0, "sym")];
  const f_rot_with_shape = bitAt(bm, 5);
  const o = { kind: f_kind, color: f_color, alpha: f_alpha, blurPt: f_blur_pt, distPt: f_dist_pt, dirDeg: f_dir_deg, rotWithShape: f_rot_with_shape };
  if (f_sx !== void 0) o.sx = f_sx;
  if (f_sy !== void 0) o.sy = f_sy;
  if (f_kx_deg !== void 0) o.kxDeg = f_kx_deg;
  if (f_ky_deg !== void 0) o.kyDeg = f_ky_deg;
  if (f_algn !== void 0) o.algn = f_algn;
  return o;
}
function readPicGlow2(r, t) {
  void t;
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const f_rad_pt = r.f64();
  const o = { color: f_color, alpha: f_alpha, radPt: f_rad_pt };
  return o;
}
function readPicBevel(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_w_pt = r.f64();
  const f_h_pt = r.f64();
  let f_prst;
  if (bitAt(bm, 0)) f_prst = t.sym.list[r.ref(0, "sym")];
  let f_rig;
  if (bitAt(bm, 1)) f_rig = t.sym.list[r.ref(0, "sym")];
  let f_dir;
  if (bitAt(bm, 2)) f_dir = t.sym.list[r.ref(0, "sym")];
  let f_material;
  if (bitAt(bm, 3)) f_material = t.sym.list[r.ref(0, "sym")];
  const o = { wPt: f_w_pt, hPt: f_h_pt };
  if (f_prst !== void 0) o.prst = f_prst;
  if (f_rig !== void 0) o.rig = f_rig;
  if (f_dir !== void 0) o.dir = f_dir;
  if (f_material !== void 0) o.material = f_material;
  return o;
}
function readPicReflection2(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_blur_pt = r.f64();
  const f_st_a = r.f64();
  const f_st_pos = r.f64();
  const f_end_a = r.f64();
  const f_end_pos = r.f64();
  const f_dist_pt = r.f64();
  const f_dir_deg = r.f64();
  const f_sy = r.f64();
  let f_algn;
  if (bitAt(bm, 0)) f_algn = t.sym.list[r.ref(0, "sym")];
  const f_rot_with_shape = bitAt(bm, 1);
  const o = { blurPt: f_blur_pt, stA: f_st_a, stPos: f_st_pos, endA: f_end_a, endPos: f_end_pos, distPt: f_dist_pt, dirDeg: f_dir_deg, sy: f_sy, rotWithShape: f_rot_with_shape };
  if (f_algn !== void 0) o.algn = f_algn;
  return o;
}
function readClrChange2(r, t) {
  void t;
  const f_from = t.sym.list[r.ref(0, "sym")];
  const f_to = t.sym.list[r.ref(0, "sym")];
  const f_to_alpha = r.f64();
  const o = { from: f_from, to: f_to, toAlpha: f_to_alpha };
  return o;
}
function readDuotone(r, t) {
  void t;
  const f_first = t.sym.list[r.ref(0, "sym")];
  const f_second = t.sym.list[r.ref(0, "sym")];
  const o = { "0": f_first, "1": f_second };
  return o;
}
function readPictureLook(r, t) {
  void t;
  const bm = r.bitmap(10);
  let f_geom;
  if (bitAt(bm, 0)) f_geom = readPresetSpec(r, t);
  let f_line;
  if (bitAt(bm, 1)) f_line = readPicLine2(r, t);
  let f_shadow;
  if (bitAt(bm, 2)) f_shadow = readPicShadow2(r, t);
  let f_glow;
  if (bitAt(bm, 3)) f_glow = readPicGlow2(r, t);
  let f_soft_edge_pt;
  if (bitAt(bm, 4)) f_soft_edge_pt = r.f64();
  let f_bevel;
  if (bitAt(bm, 5)) f_bevel = readPicBevel(r, t);
  let f_reflection;
  if (bitAt(bm, 6)) f_reflection = readPicReflection2(r, t);
  let f_alpha;
  if (bitAt(bm, 7)) f_alpha = r.f64();
  let f_duotone;
  if (bitAt(bm, 8)) f_duotone = readDuotone(r, t);
  let f_clr_change;
  if (bitAt(bm, 9)) f_clr_change = readClrChange2(r, t);
  const o = {};
  if (f_geom !== void 0) o.geom = f_geom;
  if (f_line !== void 0) o.line = f_line;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_glow !== void 0) o.glow = f_glow;
  if (f_soft_edge_pt !== void 0) o.softEdgePt = f_soft_edge_pt;
  if (f_bevel !== void 0) o.bevel = f_bevel;
  if (f_reflection !== void 0) o.reflection = f_reflection;
  if (f_alpha !== void 0) o.alpha = f_alpha;
  if (f_duotone !== void 0) o.duotone = f_duotone;
  if (f_clr_change !== void 0) o.clrChange = f_clr_change;
  return o;
}
function readStroke(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_color = t.sym.list[r.ref(0, "sym")];
  const f_width_pt = r.f64();
  let f_dash;
  if (bitAt(bm, 0)) f_dash = t.sym.list[r.ref(0, "sym")];
  const o = { color: f_color, widthPt: f_width_pt };
  if (f_dash !== void 0) o.dash = f_dash;
  return o;
}
function readGradStop(r, t) {
  void t;
  const f_pos = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  const o = { pos: f_pos, color: f_color };
  return o;
}
function readGradFill(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_stops = r.list(72, () => readGradStop(r, t));
  const f_angle_deg = r.f64();
  const f_scaled = bitAt(bm, 0);
  const f_rot_with_shape = bitAt(bm, 1);
  let f_path;
  if (bitAt(bm, 2)) f_path = t.sym.list[r.ref(0, "sym")];
  let f_fill_to;
  if (bitAt(bm, 3)) f_fill_to = readLtrb2(r, t);
  const o = { stops: f_stops, angleDeg: f_angle_deg, scaled: f_scaled, rotWithShape: f_rot_with_shape };
  if (f_path !== void 0) o.path = f_path;
  if (f_fill_to !== void 0) o.fillTo = f_fill_to;
  return o;
}
function readShapeShadow(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_dx = r.f64();
  const f_dy = r.f64();
  const f_color = t.sym.list[r.ref(0, "sym")];
  let f_alpha;
  if (bitAt(bm, 0)) f_alpha = r.f64();
  let f_blur;
  if (bitAt(bm, 1)) f_blur = r.f64();
  const o = { dx: f_dx, dy: f_dy, color: f_color };
  if (f_alpha !== void 0) o.alpha = f_alpha;
  if (f_blur !== void 0) o.blur = f_blur;
  return o;
}
function readPattern(r, t) {
  void t;
  const f_prst = t.sym.list[r.ref(0, "sym")];
  const f_fg = t.sym.list[r.ref(0, "sym")];
  const f_bg = t.sym.list[r.ref(0, "sym")];
  const o = { prst: f_prst, fg: f_fg, bg: f_bg };
  return o;
}
function readBlipTile(r, t) {
  void t;
  const f_tx = r.f64();
  const f_ty = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_algn = t.sym.list[r.ref(0, "sym")];
  const f_flip = t.sym.list[r.ref(0, "sym")];
  const o = { tx: f_tx, ty: f_ty, sx: f_sx, sy: f_sy, algn: f_algn, flip: f_flip };
  return o;
}
function readBlip(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_image = r.ref(2, "images");
  let f_tile;
  if (bitAt(bm, 0)) f_tile = readBlipTile(r, t);
  let f_alpha;
  if (bitAt(bm, 1)) f_alpha = r.f64();
  const o = { image: f_image };
  if (f_tile !== void 0) o.tile = f_tile;
  if (f_alpha !== void 0) o.alpha = f_alpha;
  return o;
}
function readShapeFx(r, t) {
  void t;
  const bm = r.bitmap(4);
  let f_shadow;
  if (bitAt(bm, 0)) f_shadow = readPicShadow2(r, t);
  let f_glow;
  if (bitAt(bm, 1)) f_glow = readPicGlow2(r, t);
  let f_soft_edge_pt;
  if (bitAt(bm, 2)) f_soft_edge_pt = r.f64();
  let f_reflection;
  if (bitAt(bm, 3)) f_reflection = readPicReflection2(r, t);
  const o = {};
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_glow !== void 0) o.glow = f_glow;
  if (f_soft_edge_pt !== void 0) o.softEdgePt = f_soft_edge_pt;
  if (f_reflection !== void 0) o.reflection = f_reflection;
  return o;
}
function readShapeGeom(r, t) {
  void t;
  const bm = r.bitmap(7);
  const f_geom = t.sym.list[r.ref(0, "sym")];
  let f_adj;
  if (bitAt(bm, 0)) f_adj = r.list(72, () => readAdjValue(r, t));
  let f_cust;
  if (bitAt(bm, 1)) f_cust = r.ref(5, "cust");
  const f_flip_h = bitAt(bm, 2);
  const f_flip_v = bitAt(bm, 3);
  let f_rot;
  if (bitAt(bm, 4)) f_rot = r.f64();
  let f_fill_alpha;
  if (bitAt(bm, 5)) f_fill_alpha = r.f64();
  let f_line_alpha;
  if (bitAt(bm, 6)) f_line_alpha = r.f64();
  const o = { geom: f_geom, flipH: f_flip_h, flipV: f_flip_v };
  if (f_adj !== void 0) o.adj = f_adj;
  if (f_cust !== void 0) o.cust = f_cust;
  if (f_rot !== void 0) o.rot = f_rot;
  if (f_fill_alpha !== void 0) o.fillAlpha = f_fill_alpha;
  if (f_line_alpha !== void 0) o.lineAlpha = f_line_alpha;
  return o;
}
function readShapePart(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_cmds = r.list(8, () => readPathCmd(r, t));
  const f_fill = bitAt(bm, 0);
  const f_stroke = bitAt(bm, 1);
  const f_even_odd = bitAt(bm, 2);
  const o = { cmds: f_cmds, fill: f_fill, stroke: f_stroke, evenOdd: f_even_odd };
  return o;
}
function readGradGeom(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readAxialGeom(r, t), { kind: "axial" });
      break;
    case 1:
      out = Object.assign(readRadialGeom(r, t), { kind: "radial" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of GradGeom`);
  }
  return out;
}
function readAxialGeom(r, t) {
  void t;
  const f_x0 = r.f64();
  const f_y0 = r.f64();
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const o = { x0: f_x0, y0: f_y0, x1: f_x1, y1: f_y1 };
  return o;
}
function readRadialGeom(r, t) {
  void t;
  const f_x0 = r.f64();
  const f_y0 = r.f64();
  const f_r = r.f64();
  const o = { x0: f_x0, y0: f_y0, r: f_r };
  return o;
}
function readSegment(r, t) {
  void t;
  const f_x1 = r.f64();
  const f_y1 = r.f64();
  const f_x2 = r.f64();
  const f_y2 = r.f64();
  const o = { x1: f_x1, y1: f_y1, x2: f_x2, y2: f_y2 };
  return o;
}
function readShapeItem(r, t) {
  void t;
  const bm = r.bitmap(10);
  const f_x = r.f64();
  const f_y = r.f64();
  const f_w = r.f64();
  const f_h = r.f64();
  const f_style = readShapeGeom(r, t);
  let f_fill;
  if (bitAt(bm, 0)) f_fill = t.sym.list[r.ref(0, "sym")];
  let f_stroke;
  if (bitAt(bm, 1)) f_stroke = readStroke(r, t);
  let f_line;
  if (bitAt(bm, 2)) f_line = readSegment(r, t);
  let f_grad;
  if (bitAt(bm, 3)) f_grad = readGradFill(r, t);
  let f_shadow;
  if (bitAt(bm, 4)) f_shadow = readShapeShadow(r, t);
  let f_pattern;
  if (bitAt(bm, 5)) f_pattern = readPattern(r, t);
  let f_blip;
  if (bitAt(bm, 6)) f_blip = readBlip(r, t);
  let f_fx;
  if (bitAt(bm, 7)) f_fx = readShapeFx(r, t);
  const f_parts = r.list(16, () => readShapePart(r, t));
  let f_grad_geom;
  if (bitAt(bm, 8)) f_grad_geom = readGradGeom(r, t);
  let f_grad_samples;
  if (bitAt(bm, 9)) f_grad_samples = r.bytes();
  const o = { x: f_x, y: f_y, w: f_w, h: f_h, style: f_style, parts: f_parts };
  if (f_fill !== void 0) o.fill = f_fill;
  if (f_stroke !== void 0) o.stroke = f_stroke;
  if (f_line !== void 0) o.line = f_line;
  if (f_grad !== void 0) o.grad = f_grad;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_pattern !== void 0) o.pattern = f_pattern;
  if (f_blip !== void 0) o.blip = f_blip;
  if (f_fx !== void 0) o.fx = f_fx;
  if (f_grad_geom !== void 0) o.gradGeom = f_grad_geom;
  if (f_grad_samples !== void 0) o.gradSamples = f_grad_samples;
  return o;
}
function readPathCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPt(r, t), { op: "M" });
      break;
    case 1:
      out = Object.assign(readPt(r, t), { op: "L" });
      break;
    case 2:
      out = Object.assign(readCubic(r, t), { op: "C" });
      break;
    case 3:
      out = { op: "Z" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of PathCmd`);
  }
  return out;
}
function readPathItem(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_cmds = r.list(8, () => readPathCmd(r, t));
  let f_fill;
  if (bitAt(bm, 0)) f_fill = t.sym.list[r.ref(0, "sym")];
  let f_stroke;
  if (bitAt(bm, 1)) f_stroke = readStroke(r, t);
  const f_even_odd = bitAt(bm, 2);
  const o = { cmds: f_cmds, evenOdd: f_even_odd };
  if (f_fill !== void 0) o.fill = f_fill;
  if (f_stroke !== void 0) o.stroke = f_stroke;
  return o;
}
var STACK_OP_TAGS = ["push", "pop"];
var STACK_OP_INDEX = new Map(STACK_OP_TAGS.map((s, i) => [s, i]));
function readStackOp(r, t) {
  void t;
  return STACK_OP_TAGS[r.tag("StackOp", STACK_OP_TAGS.length)];
}
function readClip(r, t) {
  void t;
  const bm = r.bitmap(4);
  const f_op = readStackOp(r, t);
  let f_x;
  if (bitAt(bm, 0)) f_x = r.f64();
  let f_y;
  if (bitAt(bm, 1)) f_y = r.f64();
  let f_w;
  if (bitAt(bm, 2)) f_w = r.f64();
  let f_h;
  if (bitAt(bm, 3)) f_h = r.f64();
  const o = { op: f_op };
  if (f_x !== void 0) o.x = f_x;
  if (f_y !== void 0) o.y = f_y;
  if (f_w !== void 0) o.w = f_w;
  if (f_h !== void 0) o.h = f_h;
  return o;
}
function readXform(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_op = readStackOp(r, t);
  let f_m;
  if (bitAt(bm, 0)) f_m = r.list(64, () => r.f64());
  const o = { op: f_op };
  if (f_m !== void 0) o.m = f_m;
  return o;
}
function readResolvedFill(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = { kind: "none" };
      break;
    case 1:
      out = Object.assign(readSolidFill(r, t), { kind: "solid" });
      break;
    case 2:
      out = Object.assign(readGradTextFill(r, t), { kind: "grad" });
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of ResolvedFill`);
  }
  return out;
}
function readSolidFill(r, t) {
  void t;
  const f_hex = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const o = { hex: f_hex, alpha: f_alpha };
  return o;
}
function readFxStop(r, t) {
  void t;
  const f_pos = r.f64();
  const f_hex = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const o = { pos: f_pos, hex: f_hex, alpha: f_alpha };
  return o;
}
function readGradTextFill(r, t) {
  void t;
  const bm = r.bitmap(3);
  const f_stops = r.list(136, () => readFxStop(r, t));
  const f_angle_deg = r.f64();
  const f_scaled = bitAt(bm, 0);
  let f_path;
  if (bitAt(bm, 1)) f_path = t.sym.list[r.ref(0, "sym")];
  let f_fill_to;
  if (bitAt(bm, 2)) f_fill_to = readLtrb2(r, t);
  const o = { stops: f_stops, angleDeg: f_angle_deg, scaled: f_scaled };
  if (f_path !== void 0) o.path = f_path;
  if (f_fill_to !== void 0) o.fillTo = f_fill_to;
  return o;
}
var LINE_CAP_TAGS = ["butt", "round", "square"];
var LINE_CAP_INDEX = new Map(LINE_CAP_TAGS.map((s, i) => [s, i]));
function readLineCap(r, t) {
  void t;
  return LINE_CAP_TAGS[r.tag("LineCap", LINE_CAP_TAGS.length)];
}
var LINE_JOIN_TAGS = ["miter", "round", "bevel"];
var LINE_JOIN_INDEX = new Map(LINE_JOIN_TAGS.map((s, i) => [s, i]));
function readLineJoin(r, t) {
  void t;
  return LINE_JOIN_TAGS[r.tag("LineJoin", LINE_JOIN_TAGS.length)];
}
function readFxOutline2(r, t) {
  void t;
  const bm = r.bitmap(1);
  const f_width_pt = r.f64();
  const f_fill = readResolvedFill(r, t);
  let f_dash;
  if (bitAt(bm, 0)) f_dash = t.sym.list[r.ref(0, "sym")];
  const f_cap = readLineCap(r, t);
  const f_join = readLineJoin(r, t);
  const o = { widthPt: f_width_pt, fill: f_fill, cap: f_cap, join: f_join };
  if (f_dash !== void 0) o.dash = f_dash;
  return o;
}
function readFxShadow2(r, t) {
  void t;
  const f_blur_pt = r.f64();
  const f_dist_pt = r.f64();
  const f_dir_deg = r.f64();
  const f_sx = r.f64();
  const f_sy = r.f64();
  const f_kx_deg = r.f64();
  const f_ky_deg = r.f64();
  const f_algn = t.sym.list[r.ref(0, "sym")];
  const f_hex = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const o = { blurPt: f_blur_pt, distPt: f_dist_pt, dirDeg: f_dir_deg, sx: f_sx, sy: f_sy, kxDeg: f_kx_deg, kyDeg: f_ky_deg, algn: f_algn, hex: f_hex, alpha: f_alpha };
  return o;
}
function readFxGlow2(r, t) {
  void t;
  const f_rad_pt = r.f64();
  const f_hex = t.sym.list[r.ref(0, "sym")];
  const f_alpha = r.f64();
  const o = { radPt: f_rad_pt, hex: f_hex, alpha: f_alpha };
  return o;
}
function readFxReflection2(r, t) {
  void t;
  const f_blur_pt = r.f64();
  const f_st_a = r.f64();
  const f_st_pos = r.f64();
  const f_end_a = r.f64();
  const f_end_pos = r.f64();
  const f_dist_pt = r.f64();
  const f_dir_deg = r.f64();
  const f_algn = t.sym.list[r.ref(0, "sym")];
  const o = { blurPt: f_blur_pt, stA: f_st_a, stPos: f_st_pos, endA: f_end_a, endPos: f_end_pos, distPt: f_dist_pt, dirDeg: f_dir_deg, algn: f_algn };
  return o;
}
function readTextFx(r, t) {
  void t;
  const bm = r.bitmap(5);
  let f_fill;
  if (bitAt(bm, 0)) f_fill = readResolvedFill(r, t);
  let f_outline;
  if (bitAt(bm, 1)) f_outline = readFxOutline2(r, t);
  let f_shadow;
  if (bitAt(bm, 2)) f_shadow = readFxShadow2(r, t);
  let f_glow;
  if (bitAt(bm, 3)) f_glow = readFxGlow2(r, t);
  let f_reflection;
  if (bitAt(bm, 4)) f_reflection = readFxReflection2(r, t);
  const o = {};
  if (f_fill !== void 0) o.fill = f_fill;
  if (f_outline !== void 0) o.outline = f_outline;
  if (f_shadow !== void 0) o.shadow = f_shadow;
  if (f_glow !== void 0) o.glow = f_glow;
  if (f_reflection !== void 0) o.reflection = f_reflection;
  return o;
}
var PAGE_FILL_KIND_TAGS = ["gradient", "gradientRadial", "pattern", "frame", "tile"];
var PAGE_FILL_KIND_INDEX = new Map(PAGE_FILL_KIND_TAGS.map((s, i) => [s, i]));
function readPageFillKind(r, t) {
  void t;
  return PAGE_FILL_KIND_TAGS[r.tag("PageFillKind", PAGE_FILL_KIND_TAGS.length)];
}
function readImagePx(r, t) {
  void t;
  const f_w = r.f64();
  const f_h = r.f64();
  const f_dpi = r.f64();
  const o = { w: f_w, h: f_h, dpi: f_dpi };
  return o;
}
function readFocusPosition(r, t) {
  void t;
  const f_x = r.f64();
  const f_y = r.f64();
  const o = { "0": f_x, "1": f_y };
  return o;
}
function readPageFill(r, t) {
  void t;
  const bm = r.bitmap(6);
  const f_kind = readPageFillKind(r, t);
  const f_c1 = t.sym.list[r.ref(0, "sym")];
  const f_c2 = t.sym.list[r.ref(0, "sym")];
  let f_stops;
  if (bitAt(bm, 0)) f_stops = r.list(72, () => readGradStop(r, t));
  const f_angle = r.f64();
  const f_focus = r.f64();
  let f_focus_position;
  if (bitAt(bm, 1)) f_focus_position = readFocusPosition(r, t);
  const f_gradient_center = bitAt(bm, 2);
  let f_image;
  if (bitAt(bm, 3)) f_image = r.ref(2, "images");
  let f_image_px;
  if (bitAt(bm, 4)) f_image_px = readImagePx(r, t);
  let f_pattern;
  if (bitAt(bm, 5)) f_pattern = r.list(64, () => r.f64());
  const o = { type: f_kind, c1: f_c1, c2: f_c2, angle: f_angle, focus: f_focus, gradientCenter: f_gradient_center };
  if (f_stops !== void 0) o.stops = f_stops;
  if (f_focus_position !== void 0) o.focusPosition = f_focus_position;
  if (f_image !== void 0) o.image = f_image;
  if (f_image_px !== void 0) o.imagePx = f_image_px;
  if (f_pattern !== void 0) o.pattern = f_pattern;
  return o;
}
function readCustCmd(r, t) {
  void t;
  const tag = r.u32();
  let out;
  switch (tag) {
    case 0:
      out = Object.assign(readPt(r, t), { op: "M" });
      break;
    case 1:
      out = Object.assign(readPt(r, t), { op: "L" });
      break;
    case 2:
      out = Object.assign(readCustPts(r, t), { op: "C" });
      break;
    case 3:
      out = Object.assign(readCustPts(r, t), { op: "Q" });
      break;
    case 4:
      out = Object.assign(readCustArc(r, t), { op: "A" });
      break;
    case 5:
      out = { op: "Z" };
      break;
    default:
      throw new DecodeError("BadTag", `${tag} is not a variant of CustCmd`);
  }
  return out;
}
function readCustPts(r, t) {
  void t;
  const f_pts = r.list(128, () => readPt(r, t));
  const o = { pts: f_pts };
  return o;
}
function readCustArc(r, t) {
  void t;
  const f_w_r = r.f64();
  const f_h_r = r.f64();
  const f_st = r.f64();
  const f_sw = r.f64();
  const o = { wR: f_w_r, hR: f_h_r, st: f_st, sw: f_sw };
  return o;
}
function readCustPath(r, t) {
  void t;
  const bm = r.bitmap(2);
  const f_w = r.f64();
  const f_h = r.f64();
  const f_fill = bitAt(bm, 0);
  const f_stroke = bitAt(bm, 1);
  const f_cmds = r.list(8, () => readCustCmd(r, t));
  const o = { w: f_w, h: f_h, fill: f_fill, stroke: f_stroke, cmds: f_cmds };
  return o;
}
function readCustGeom(r, t) {
  void t;
  const f_paths = r.list(144, () => readCustPath(r, t));
  const o = { paths: f_paths };
  return o;
}
function newTables2() {
  return { generation: void 0, sym: new SymTable(), faces: [], images: [], textFx: [], pageFills: [], cust: [] };
}
function tableLens2(t) {
  return [t.sym.length, t.faces.length, t.images.length, t.textFx.length, t.pageFills.length, t.cust.length];
}
function decodePage(buf, tables, limits = DEFAULT_LIMITS) {
  const r = new Reader(buf, limits);
  const head = r.header(MAGIC2, SCHEMA_HASH2);
  if (head.message !== MSG_PAGE) throw new DecodeError("WrongMessage", `message id ${head.message}, expected ${MSG_PAGE}`);
  const reset = tables.generation !== head.generation;
  const saved = reset ? { generation: tables.generation, sym: tables.sym, faces: tables.faces, images: tables.images, textFx: tables.textFx, pageFills: tables.pageFills, cust: tables.cust } : void 0;
  if (reset) Object.assign(tables, newTables2());
  const lens = tableLens2(tables);
  try {
    const n_sym = r.tableHeader(0, "sym", tables.sym.length, 8);
    const n_faces = r.tableHeader(1, "faces", tables.faces.length, 32);
    const n_images = r.tableHeader(2, "images", tables.images.length, 152);
    const n_textFx = r.tableHeader(3, "text_fx", tables.textFx.length, 8);
    const n_pageFills = r.tableHeader(4, "page_fills", tables.pageFills.length, 160);
    const n_cust = r.tableHeader(5, "cust", tables.cust.length, 8);
    for (let i = 0; i < n_sym; i++) tables.sym.push(r.utf16());
    for (let i = 0; i < n_faces; i++) tables.faces.push(readFace(r, tables));
    for (let i = 0; i < n_images; i++) tables.images.push(readImage(r, tables));
    for (let i = 0; i < n_textFx; i++) tables.textFx.push(readTextFx(r, tables));
    for (let i = 0; i < n_pageFills; i++) tables.pageFills.push(readPageFill(r, tables));
    for (let i = 0; i < n_cust; i++) tables.cust.push(readCustGeom(r, tables));
    const msg = readPage(r, tables);
    r.end();
    tables.generation = head.generation;
    return msg;
  } catch (e) {
    if (saved) {
      Object.assign(tables, saved);
    } else {
      tables.sym.truncate(lens[0]);
      tables.faces.length = lens[1];
      tables.images.length = lens[2];
      tables.textFx.length = lens[3];
      tables.pageFills.length = lens[4];
      tables.cust.length = lens[5];
    }
    throw e;
  }
}

// ../../../core/crates/uo-wasm/js/picture.ts
function canvas(w, h) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
var ctx2d = (c) => c.getContext("2d");
function needsPicturePainter(it, tables) {
  return !!it.pic || !!tables.images[it.image]?.effects || !!(it.crop && (it.crop.l || it.crop.t || it.crop.r || it.crop.b) && (it.rot || it.flipH || it.flipV));
}
function tracePath(c, polys) {
  c.beginPath();
  for (const p of polys) {
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath();
  }
}
function maskToCanvas(p, m, w, h, hex, alpha) {
  const c = canvas(w, h);
  const x = ctx2d(c);
  const img = x.createImageData(w, h);
  const rgba = p.rasters.coloredMask(m, w, h, hex, alpha);
  if (rgba) img.data.set(rgba);
  x.putImageData(img, 0, 0);
  return c;
}
var asBytes = (d) => d;
function adjustedBitmap(p, index, it, bmp, caches) {
  const look = it.pic, fx = p.tables.images[it.image]?.effects;
  if (!fx && look?.alpha === void 0 && !look?.duotone && !look?.clrChange) return bmp;
  const key = JSON.stringify([fx, look?.alpha, look?.duotone, look?.clrChange]);
  const oc = caches.of(p.owner);
  let m = oc.adjusted.get(it.image);
  if (!m) {
    m = /* @__PURE__ */ new Map();
    oc.adjusted.set(it.image, m);
  }
  const hit = m.get(key);
  if (hit) return hit;
  const c = canvas(Math.max(1, bmp.width), Math.max(1, bmp.height));
  const x = ctx2d(c);
  x.drawImage(bmp, 0, 0);
  const img = x.getImageData(0, 0, c.width, c.height);
  const out = p.rasters.pictureAdjust(p.index, index, asBytes(img.data));
  if (out) img.data.set(out);
  x.putImageData(img, 0, 0);
  if (m.size >= caches.capAdjustedPerImage) m.clear();
  m.set(key, c);
  return c;
}
function buildLayer(p, index, it, bmp, ppt0, caches) {
  const look = it.pic;
  const R = p.rasters;
  const w = it.w / 20, h = it.h / 20;
  const bb = R.pictureBounds(p.index, index) ?? { x0: 0, y0: 0, x1: w, y1: h };
  let ppt = ppt0;
  const area = (bb.x1 - bb.x0) * (bb.y1 - bb.y0) * ppt * ppt;
  if (area > 12e6) ppt *= Math.sqrt(12e6 / area);
  const W = Math.max(1, Math.ceil((bb.x1 - bb.x0) * ppt)), H = Math.max(1, Math.ceil((bb.y1 - bb.y0) * ppt));
  const ox = -bb.x0 * ppt, oy = -bb.y0 * ppt;
  const polys = R.picturePolys(p.index, index, ppt, ox, oy) ?? [];
  const pic = canvas(W, H);
  const pc = ctx2d(pic);
  pc.save();
  tracePath(pc, polys);
  pc.clip();
  const crop = it.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const fw = w / Math.max(0.01, 1 - crop.l - crop.r), fh = h / Math.max(0.01, 1 - crop.t - crop.b);
  pc.translate(ox + w / 2 * ppt, oy + h / 2 * ppt);
  pc.scale(it.flipH ? -1 : 1, it.flipV ? -1 : 1);
  const src = adjustedBitmap(p, index, it, bmp, caches);
  pc.imageSmoothingEnabled = true;
  pc.imageSmoothingQuality = "high";
  pc.drawImage(src, (-w / 2 - crop.l * fw) * ppt, (-h / 2 - crop.t * fh) * ppt, fw * ppt, fh * ppt);
  pc.restore();
  if (look?.bevel) {
    const img = pc.getImageData(0, 0, W, H);
    const shaded = R.pictureBevel(p.index, index, ppt, ox, oy, W, H, asBytes(img.data));
    if (shaded) img.data.set(shaded);
    pc.putImageData(img, 0, 0);
  }
  const sil = R.pictureSilhouette(p.index, index, ppt, ox, oy, W, H) ?? new Float32Array(W * H);
  if (look?.softEdgePt || look?.shadow || look?.glow) {
    const a = pc.getImageData(0, 0, W, H).data;
    for (let i = 0; i < sil.length; i++) sil[i] = Math.min(sil[i], a[i * 4 + 3] / 255 / (look?.alpha ?? 1));
  }
  const box = { x: ox, y: oy, w: w * ppt, h: h * ppt };
  const shape = canvas(W, H);
  const sc = ctx2d(shape);
  sc.drawImage(pic, 0, 0);
  if (look?.shadow?.kind === "inner") {
    const s2 = look.shadow;
    const m = R.innerShadow(sil, W, H, s2.blurPt, s2.distPt, s2.dirDeg, ppt);
    if (m) sc.drawImage(maskToCanvas(p, m, W, H, s2.color, s2.alpha), 0, 0);
  }
  if (look?.line && look.line.widthPt > 0) {
    const ln = look.line;
    const lc = canvas(W, H), lx = ctx2d(lc);
    tracePath(lx, polys);
    lx.lineWidth = 2 * ln.widthPt * ppt;
    lx.lineJoin = ln.join === "round" ? "round" : ln.join === "bevel" ? "bevel" : "miter";
    lx.lineCap = ln.cap === "rnd" ? "round" : ln.cap === "sq" ? "square" : "butt";
    const dash = ln.dash ? R.dash(ln.dash) : void 0;
    if (dash) lx.setLineDash(dash.map((v) => v * ln.widthPt * ppt));
    lx.strokeStyle = `#${ln.color}`;
    lx.globalAlpha = ln.alpha;
    lx.stroke();
    lx.globalAlpha = 1;
    lx.globalCompositeOperation = "destination-out";
    tracePath(lx, polys);
    lx.fill();
    sc.drawImage(lc, 0, 0);
  }
  if (look?.softEdgePt) {
    const m = R.softEdge(sil, W, H, look.softEdgePt, ppt);
    const img = sc.getImageData(0, 0, W, H);
    if (m) for (let i = 0; i < m.length; i++) img.data[i * 4 + 3] = Math.round(img.data[i * 4 + 3] * m[i]);
    sc.putImageData(img, 0, 0);
  }
  const out = canvas(W, H);
  const o = ctx2d(out);
  const s = look?.shadow;
  if (s?.kind === "outer") {
    const dir = s.rotWithShape === false || s.rotWithShape === void 0 ? s.dirDeg - (it.rot ?? 0) : s.dirDeg;
    const m = R.outerShadow(p.index, index, sil, W, H, box, dir, ppt);
    if (m) o.drawImage(maskToCanvas(p, m, W, H, s.color, s.alpha), 0, 0);
  }
  if (look?.glow) {
    const m = R.glow(sil, W, H, look.glow.radPt, ppt);
    if (m) o.drawImage(maskToCanvas(p, m, W, H, look.glow.color, look.glow.alpha), 0, 0);
  }
  const r = look?.reflection;
  if (r) {
    const rc = canvas(W, H), rx = ctx2d(rc);
    const a = r.dirDeg * Math.PI / 180;
    const dx = r.distPt * Math.cos(a) * ppt, dy = r.distPt * Math.sin(a) * ppt;
    rx.translate(dx, 2 * (oy + h * ppt) + dy);
    rx.scale(1, -1);
    rx.drawImage(shape, 0, 0);
    const img = rx.getImageData(0, 0, W, H);
    const top = oy + h * ppt + dy;
    reflect(p, index, img, W, H, top, h * ppt, r.blurPt, ppt);
    rx.setTransform(1, 0, 0, 1, 0, 0);
    rx.putImageData(img, 0, 0);
    o.drawImage(rc, 0, 0);
  }
  o.drawImage(shape, 0, 0);
  return { c: out, x0: bb.x0, y0: bb.y0, ppt };
}
function reflect(p, index, img, W, H, top, hPpt, blurPt, ppt) {
  const alphas = p.rasters.reflectionAlphas(p.index, index, top, hPpt, H);
  for (let y = 0; y < H; y++) {
    const al = alphas ? alphas[y] : 0;
    for (let x = 0; x < W; x++) img.data[(y * W + x) * 4 + 3] = Math.round(img.data[(y * W + x) * 4 + 3] * al);
  }
  if (blurPt > 0) {
    const ch = [0, 1, 2, 3].map((k) => {
      const m = new Float32Array(W * H);
      for (let i = 0; i < m.length; i++) m[i] = (k === 3 ? img.data[i * 4 + 3] : img.data[i * 4 + k] * img.data[i * 4 + 3] / 255) / 255;
      return p.rasters.gaussianBlur(m, W, H, blurPt / 3 * ppt);
    });
    if (ch.every((c) => c)) {
      for (let i = 0; i < W * H; i++) {
        const al = ch[3][i];
        img.data[i * 4 + 3] = Math.round(al * 255);
        for (let k = 0; k < 3; k++) img.data[i * 4 + k] = al > 0 ? Math.round(ch[k][i] / al * 255) : 0;
      }
    }
  }
}
function paintShapeEffects(ctx, p, index, it, caches, drawBody) {
  const fx = it.fx ?? {};
  const R = p.rasters;
  const m0 = ctx.getTransform();
  let ppt = Math.max(0.5, Math.min(8, Math.hypot(m0.a, m0.b) * 20));
  const w = it.w / 20, h = it.h / 20;
  const { cust, ...styleRest } = it.style;
  const style = { ...styleRest, cust: cust === void 0 ? void 0 : p.tables.cust[cust] };
  const key = JSON.stringify([style, it.fill, it.stroke, it.grad, it.pattern, fx, it.w, it.h, it.blip ? p.tables.images[it.blip.image]?.byteLength ?? 0 : 0, Math.round(ppt * 50)]);
  let layer = caches.shape.get(key);
  if (!layer) {
    const bb = R.pictureBounds(p.index, index) ?? { x0: 0, y0: 0, x1: w, y1: h };
    const area = (bb.x1 - bb.x0) * (bb.y1 - bb.y0) * ppt * ppt;
    if (area > 8e6) ppt *= Math.sqrt(8e6 / area);
    const W = Math.max(1, Math.ceil((bb.x1 - bb.x0) * ppt)), H = Math.max(1, Math.ceil((bb.y1 - bb.y0) * ppt));
    const ox = -bb.x0 * ppt, oy = -bb.y0 * ppt;
    const body = canvas(W, H);
    const bc = ctx2d(body);
    bc.translate(ox, oy);
    drawBody(bc, ppt / 20);
    bc.setTransform(1, 0, 0, 1, 0, 0);
    const sil = new Float32Array(W * H);
    {
      const d = bc.getImageData(0, 0, W, H).data;
      for (let i = 0; i < sil.length; i++) sil[i] = d[i * 4 + 3] / 255;
    }
    const box = { x: ox, y: oy, w: w * ppt, h: h * ppt };
    const s = fx.shadow;
    if (s?.kind === "inner" && (it.fill || it.grad || it.pattern || it.blip)) {
      const m = R.innerShadow(sil, W, H, s.blurPt, s.distPt, s.dirDeg, ppt);
      bc.globalCompositeOperation = "source-atop";
      if (m) bc.drawImage(maskToCanvas(p, m, W, H, s.color, s.alpha), 0, 0);
      bc.globalCompositeOperation = "source-over";
    }
    if (fx.softEdgePt) {
      const m = R.softEdge(sil, W, H, fx.softEdgePt, ppt);
      const img = bc.getImageData(0, 0, W, H);
      if (m) for (let i = 0; i < m.length; i++) img.data[i * 4 + 3] = Math.round(img.data[i * 4 + 3] * m[i]);
      bc.putImageData(img, 0, 0);
    }
    const out = canvas(W, H);
    const o = ctx2d(out);
    if (s?.kind === "outer") {
      const dir = s.rotWithShape === false || s.rotWithShape === void 0 ? s.dirDeg - (it.style.rot ?? 0) : s.dirDeg;
      const m = R.outerShadow(p.index, index, sil, W, H, box, dir, ppt);
      if (m) o.drawImage(maskToCanvas(p, m, W, H, s.color, s.alpha), 0, 0);
    }
    if (fx.glow) {
      const m = R.glow(sil, W, H, fx.glow.radPt, ppt);
      if (m) o.drawImage(maskToCanvas(p, m, W, H, fx.glow.color, fx.glow.alpha), 0, 0);
    }
    const r = fx.reflection;
    if (r) {
      const rc = canvas(W, H), rx = ctx2d(rc);
      const a = r.dirDeg * Math.PI / 180;
      const dx = r.distPt * Math.cos(a) * ppt, dy = r.distPt * Math.sin(a) * ppt;
      rx.translate(dx, 2 * (oy + h * ppt) + dy);
      rx.scale(1, -1);
      rx.drawImage(body, 0, 0);
      rx.setTransform(1, 0, 0, 1, 0, 0);
      const img = rx.getImageData(0, 0, W, H);
      const top = oy + h * ppt + dy;
      reflect(p, index, img, W, H, top, h * ppt, r.blurPt, ppt);
      rx.putImageData(img, 0, 0);
      o.drawImage(rc, 0, 0);
    }
    o.drawImage(body, 0, 0);
    layer = { c: out, x0: bb.x0, y0: bb.y0, ppt };
    if (caches.shape.size > caches.capShape) caches.shape.clear();
    caches.shape.set(key, layer);
  }
  ctx.save();
  ctx.translate(it.x + it.w / 2, it.y + it.h / 2);
  if (it.style.rot) ctx.rotate(it.style.rot * Math.PI / 180);
  const sc = 20 / layer.ppt;
  ctx.drawImage(layer.c, layer.x0 * 20 - it.w / 2, layer.y0 * 20 - it.h / 2, layer.c.width * sc, layer.c.height * sc);
  ctx.restore();
}
function paintPicture(ctx, p, index, it, bmp, caches) {
  const b = bmp;
  const m = ctx.getTransform();
  const ppt = Math.max(0.5, Math.min(12, Math.hypot(m.a, m.b) * 20));
  const key = JSON.stringify([it.pic, it.crop, it.flipH, it.flipV, it.w, it.h, it.rot ?? 0, Math.round(ppt * 50)]);
  const oc = caches.of(p.owner);
  let byImg = oc.layers.get(it.image);
  if (!byImg) {
    if (oc.layers.size >= caches.capPictureImages) oc.layers.clear();
    byImg = /* @__PURE__ */ new Map();
    oc.layers.set(it.image, byImg);
  }
  let layer = byImg.get(key);
  if (!layer) {
    if (byImg.size > caches.capPicturePerImage) byImg.clear();
    layer = buildLayer(p, index, it, b, ppt, caches);
    byImg.set(key, layer);
  }
  ctx.save();
  ctx.translate(it.x + it.w / 2, it.y + it.h / 2);
  if (it.rot) ctx.rotate(it.rot * Math.PI / 180);
  const s = 20 / layer.ppt;
  ctx.drawImage(layer.c, layer.x0 * 20 - it.w / 2, layer.y0 * 20 - it.h / 2, layer.c.width * s, layer.c.height * s);
  ctx.restore();
}

// ../../../core/crates/uo-wasm/js/paint.ts
var HEX6 = /^[0-9A-Fa-f]{6}$/;
var BORDER_DASHES = {
  bdrDot: (w) => [w, w],
  bdrDash: (w) => [3 * w, w],
  bdrDashDot: (w) => [3 * w, w, w, w],
  bdrDashDotDot: (w) => [3 * w, w, w, w, w, w],
  bdrDashSmall: (w) => [25 * w / 6, 5 * w / 6]
};
function dashPattern(dash) {
  switch (dash) {
    case "dot":
      return [1, 1];
    case "sysDot":
      return [1, 1];
    case "sysDash":
      return [3, 1];
    case "dash":
      return [4, 3];
    case "dashDot":
      return [4, 3, 1, 3];
    case "lgDash":
      return [8, 3];
    case "lgDashDot":
      return [8, 3, 1, 3];
    case "lgDashDotDot":
      return [8, 3, 1, 3, 1, 3];
    case "sysDashDot":
      return [3, 1, 1, 1];
    case "sysDashDotDot":
      return [3, 1, 1, 1, 1, 1];
    default:
      return [];
  }
}
var OwnerCaches = class {
  /** text-effect layers by `page:item` */
  fx = /* @__PURE__ */ new Map();
  /** the pixels of the layers in `fx` (for `capFxPx`) */
  fxPx = 0;
  /** picture layers by image id, then the TS key */
  layers = /* @__PURE__ */ new Map();
  /** colour-adjusted bitmaps by image id, then the TS key */
  adjusted = /* @__PURE__ */ new Map();
};
var PaintCaches = class {
  capFillTiles;
  capShape;
  capFx;
  /** gate W5: the pixels the effect layers of one layout may hold together (a page of 600 runs is about 10^6) */
  capFxPx;
  capPictureImages;
  capPicturePerImage;
  capAdjustedPerImage;
  /** page-fill source tiles by fill key (canvas.ts `fillTiles`: cleared when over 32) */
  fillTiles = /* @__PURE__ */ new Map();
  /** shape-effect layers by the TS key (canvas-picture.ts `shapeCache`: cleared when over 32) */
  shape = /* @__PURE__ */ new Map();
  #owners = /* @__PURE__ */ new WeakMap();
  constructor(caps = {}) {
    this.capFillTiles = caps.fillTiles ?? 32;
    this.capShape = caps.shape ?? 32;
    this.capFx = caps.fx ?? 4096;
    this.capFxPx = caps.fxPx ?? 16e6;
    this.capPictureImages = caps.pictureImages ?? 64;
    this.capPicturePerImage = caps.picturePerImage ?? 8;
    this.capAdjustedPerImage = caps.adjustedPerImage ?? 16;
  }
  /** the caches of one layout */
  of(owner) {
    let o = this.#owners.get(owner);
    if (!o) {
      o = new OwnerCaches();
      this.#owners.set(owner, o);
    }
    return o;
  }
  /**
   * Wave 7 (A2): the picture layers and colour-adjusted bitmaps of the images layout `to` shares with `from` (`shared`: the
   * same bytes at the same index) are `from`'s — the TS keeps them on the image object, which a relayout does not replace,
   * so a layer built at the screen's resolution is the one a later paint with the same TS key reuses (the page thumbnail
   * of a relaid-out page painted the picture from a fresh layer before: blank|objects).
   */
  inherit(from, to, shared) {
    const f = this.#owners.get(from);
    if (!f || from === to) return;
    const t = this.of(to);
    for (const [id, m] of f.layers) if (!t.layers.has(id) && shared(id)) t.layers.set(id, m);
    for (const [id, m] of f.adjusted) if (!t.adjusted.has(id) && shared(id)) t.adjusted.set(id, m);
  }
  /** drops every entry (the global ones and every layout's) */
  clear() {
    this.fillTiles.clear();
    this.shape.clear();
    this.#owners = /* @__PURE__ */ new WeakMap();
  }
  /** the number of entries: the global caches and, with `owner`, that layout's */
  sizes(owner) {
    const o = owner ? this.#owners.get(owner) : void 0;
    let picture = 0, adjusted = 0;
    if (o) {
      for (const m of o.layers.values()) picture = Math.max(picture, m.size);
      for (const m of o.adjusted.values()) adjusted = Math.max(adjusted, m.size);
    }
    return { fillTiles: this.fillTiles.size, shape: this.shape.size, fx: o?.fx.size ?? 0, pictureImages: o?.layers.size ?? 0, picture, adjusted };
  }
};
var defaultCaches = new PaintCaches();
function rgbaCanvas(rgba, w, h) {
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : null;
  const x = c?.getContext("2d");
  if (!c || !x) return null;
  const id = x.createImageData(w, h);
  id.data.set(rgba);
  x.putImageData(id, 0, 0);
  return c;
}
function gradKey(f) {
  return `g|${JSON.stringify([f.type, f.c1, f.c2, f.stops, f.angle, f.focus, f.focusPosition, f.gradientCenter])}`;
}
function paintPageBackground(ctx, p, env, opts, caches = defaultCaches) {
  const page = p.page;
  const show = !opts.screen || !!page.backgroundShow;
  const f = show && page.backgroundFill !== void 0 ? p.tables.pageFills[page.backgroundFill] : void 0;
  const framed = !!f && (f.type === "frame" || f.type === "tile");
  const solid = show && page.background && !framed ? `#${page.background}` : framed ? "#ffffff" : opts.paper;
  ctx.fillStyle = solid;
  ctx.fillRect(0, 0, page.widthTw, page.heightTw);
  if (!f) return;
  const tile = p.rasters.pageFillTileTw(p.index, opts.devicePxTw);
  if (!tile) return;
  let src = null;
  let srcW = 1, srcH = 1;
  if (f.type === "gradient" || f.type === "gradientRadial") {
    const key = gradKey(f);
    const r = caches.fillTiles.get(key) ? null : p.rasters.pageFillRaster(p.index);
    src = caches.fillTiles.get(key) ?? null;
    if (!src && r) {
      src = rgbaCanvas(r.data, r.w, r.h);
      if (src) caches.fillTiles.set(key, src);
    }
    srcW = r ? r.w : tilePx(src, 1);
    srcH = r ? r.h : tilePx(src, 0);
  } else if (f.type === "pattern") {
    const key = `p|${f.c1}|${f.c2}|${f.pattern?.join(",")}`;
    src = caches.fillTiles.get(key) ?? null;
    if (!src) {
      const r = p.rasters.pageFillRaster(p.index);
      if (r) {
        src = rgbaCanvas(r.data, r.w, r.h);
        if (src) caches.fillTiles.set(key, src);
      }
    }
    srcW = 8;
    srcH = 8;
  } else if (f.image !== void 0) {
    src = env.image(f.image);
    srcW = f.imagePx?.w ?? 1;
    srcH = f.imagePx?.h ?? 1;
  }
  if (!src) return;
  if (caches.fillTiles.size > caches.capFillTiles) caches.fillTiles.clear();
  const pat = ctx.createPattern(src, "repeat");
  if (!pat) return;
  pat.setTransform(new DOMMatrix([tile.w / srcW, 0, 0, tile.h / srcH, 0, 0]));
  ctx.save();
  if (f.type === "pattern") ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, page.widthTw, page.heightTw);
  ctx.restore();
}
function tilePx(src, which) {
  const c = src;
  return (which === 1 ? c?.width : c?.height) ?? 1;
}
function paintItems(ctx, p, env, opts = {}, caches = defaultCaches) {
  const items = p.page.items;
  const from = opts.from ?? 0;
  const to = Math.min(items.length, opts.to ?? items.length);
  const base = opts.alpha ?? 1;
  let depth = 0;
  ctx.save();
  ctx.globalAlpha = base;
  for (let i = from; i < to; i++) {
    const it = items[i];
    switch (it.t) {
      case "glyphs":
        if (it.fx !== void 0) {
          paintGlyphsFx(ctx, p, i, it, env, base, caches);
          break;
        }
        if (it.alpha !== void 0) ctx.globalAlpha = base * it.alpha;
        paintGlyphs(ctx, p, it, env);
        ctx.globalAlpha = base;
        break;
      case "rect": {
        if (!HEX6.test(it.fill)) break;
        let w = it.w;
        while (i + 1 < to) {
          const n = items[i + 1];
          if (n.t !== "rect" || n.fill !== it.fill || n.alpha !== it.alpha || n.y !== it.y || n.h !== it.h || Math.abs(n.x - (it.x + w)) > 0.5) break;
          w = n.x + n.w - it.x;
          i++;
        }
        let x = it.x, y = it.y, h = it.h;
        const m = ctx.getTransform();
        if (m.b === 0 && m.c === 0 && m.a > 0 && m.d > 0) {
          [x, w] = snapThin(x, w, m.a, m.e);
          [y, h] = snapThin(y, h, m.d, m.f);
        }
        ctx.globalAlpha = base * (it.alpha ?? 1);
        ctx.fillStyle = env.color(it.fill);
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = base;
        break;
      }
      case "line": {
        if (!HEX6.test(it.color)) break;
        const w = it.widthPt;
        const dash = it.dash === "dotted" ? [w, w * 2] : it.dash === "dashed" ? [w * 4, w * 3] : it.dash === "dashDot" ? [w * 4, w * 2, w, w * 2] : it.dash === "dashDotDot" ? [w * 4, w * 2, w, w * 2, w, w * 2] : it.dash ? BORDER_DASHES[it.dash](w) : [];
        let { x1, y1, x2, y2 } = it;
        let lw = w * 20;
        const m = ctx.getTransform();
        if (m.b === 0 && m.c === 0) {
          const horiz = Math.abs(y1 - y2) < 0.01, vert = Math.abs(x1 - x2) < 0.01;
          const dev = lw * (horiz ? m.d : m.a);
          if ((horiz || vert) && dev < 3 && dev > 0) {
            const dw = Math.max(1, Math.round(dev));
            const snap = (v, s, o) => {
              const d = v * s + o;
              return ((dw % 2 ? Math.floor(d) + 0.5 : Math.round(d)) - o) / s;
            };
            if (horiz) {
              y1 = y2 = snap(y1, m.d, m.f);
              lw = dw / m.d;
            } else {
              x1 = x2 = snap(x1, m.a, m.e);
              lw = dw / m.a;
            }
          }
        }
        ctx.strokeStyle = env.color(it.color);
        ctx.lineWidth = lw;
        ctx.lineCap = "butt";
        ctx.setLineDash(dash.map((d) => d * 20));
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      }
      case "image": {
        const bmp = env.image(it.image);
        if (!bmp) break;
        if (needsPicturePainter(it, p.tables)) {
          paintPicture(ctx, p, i, it, bmp, caches);
          break;
        }
        paintPlainImage(ctx, it, bmp);
        break;
      }
      case "shape":
        paintShape(ctx, p, i, it, env, base, caches, false);
        break;
      case "path": {
        const fill = it.fill && HEX6.test(it.fill) ? env.color(it.fill) : void 0;
        const stroke = it.stroke && HEX6.test(it.stroke.color) ? it.stroke : void 0;
        if (!fill && !stroke) break;
        ctx.beginPath();
        tracePath2(ctx, it.cmds);
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill("nonzero");
        }
        if (stroke) strokeWith(ctx, env.color(stroke.color), stroke.widthPt, stroke.dash);
        break;
      }
      case "clip":
        if (it.op === "push") {
          ctx.save();
          depth++;
          ctx.beginPath();
          ctx.rect(it.x ?? 0, it.y ?? 0, it.w ?? 0, it.h ?? 0);
          ctx.clip();
        } else if (depth > 0) {
          ctx.restore();
          depth--;
        }
        break;
      case "xform": {
        if (it.op === "push" && it.m) {
          ctx.save();
          depth++;
          ctx.transform(it.m[0], it.m[1], it.m[2], it.m[3], it.m[4], it.m[5]);
        } else if (depth > 0) {
          ctx.restore();
          depth--;
        }
        break;
      }
      default:
        break;
    }
  }
  while (depth-- > 0) ctx.restore();
  ctx.restore();
}
function paintPlainImage(ctx, it, bmp) {
  let x = it.x, y = it.y, w = it.w, h = it.h;
  const crop = it.crop;
  const cropped = !!crop && !!(crop.l || crop.t || crop.r || crop.b);
  ctx.save();
  if (cropped) {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const fw = w / Math.max(0.01, 1 - crop.l - crop.r);
    const fh = h / Math.max(0.01, 1 - crop.t - crop.b);
    x -= crop.l * fw;
    y -= crop.t * fh;
    w = fw;
    h = fh;
  }
  if (it.rot || it.flipH || it.flipV) {
    ctx.translate(x + w / 2, y + h / 2);
    if (it.rot) ctx.rotate(it.rot * Math.PI / 180);
    ctx.scale(it.flipH ? -1 : 1, it.flipV ? -1 : 1);
    ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  } else ctx.drawImage(bmp, x, y, w, h);
  ctx.restore();
}
function snapThin(v, len, s, o) {
  const dev = len * s;
  if (!(dev > 0 && dev < 3)) return [v, len];
  const dw = Math.max(1, Math.round(dev));
  const start = Math.round((v + len / 2) * s + o - dw / 2);
  return [(start - o) / s, dw / s];
}
function paintGlyphsFx(ctx, p, index, it, env, base, caches) {
  const fx = p.tables.textFx[it.fx];
  if (!fx) return;
  if (!it.glyphs.length) return;
  const m = ctx.getTransform();
  const ppt = Math.max(0.5, Math.hypot(m.a, m.b) * 20);
  if (fx.shadow || fx.glow || fx.reflection) {
    const oc = caches.of(p.owner);
    const key = `${p.index}:${index}`;
    let c = oc.fx.get(key);
    if (!c || Math.abs(c.ppt - ppt) > 0.01) {
      const set = p.rasters.fxLayerSet ? p.rasters.fxLayerSet(p.index, index, ppt) : null;
      const one = p.rasters.fxLayerSet ? null : p.rasters.fxLayer(p.index, index, ppt);
      const ls = set ?? (one ? [{ ...one, ppt }] : []);
      const layers = [];
      for (const L of ls) {
        const img = rgbaCanvas(L.data, L.w, L.h);
        if (img) layers.push({ ppt: L.ppt, img, x0: L.x0, y0: L.y0, w: L.w, h: L.h });
      }
      c = { ppt, px: layers.reduce((n, l) => n + l.w * l.h, 0), layers };
      const prev = oc.fx.get(key);
      if (prev) {
        oc.fx.delete(key);
        oc.fxPx -= prev.px;
      }
      if (oc.fx.size >= caches.capFx || oc.fxPx + c.px > caches.capFxPx) {
        oc.fx.clear();
        oc.fxPx = 0;
      }
      oc.fx.set(key, c);
      oc.fxPx += c.px;
    }
    if (c.layers.length) {
      ctx.globalAlpha = base;
      for (const l of c.layers) {
        if (l.ppt === ppt) {
          ctx.drawImage(l.img, l.x0, l.y0, l.w / l.ppt * 20, l.h / l.ppt * 20);
          continue;
        }
        const smooth = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(l.img, l.x0, l.y0, l.w / l.ppt * 20, l.h / l.ppt * 20);
        ctx.imageSmoothingEnabled = smooth;
      }
    }
  }
  const paintOf = (f, geom) => {
    if (f.kind === "none") return null;
    if (f.kind === "solid") return env.color(f.hex);
    if (!geom) return null;
    const cg = geom.kind === "axial" ? ctx.createLinearGradient(geom.x0, geom.y0, geom.x1, geom.y1) : ctx.createRadialGradient(geom.x0, geom.y0, 0, geom.x0, geom.y0, geom.r);
    for (const st of f.stops) cg.addColorStop(Math.max(0, Math.min(1, st.pos)), env.color(st.hex));
    return cg;
  };
  const fill = fx.fill ? paintOf(fx.fill, it.fxFillGeom) : HEX6.test(it.color) ? env.color(it.color) : null;
  const fillAlpha = fx.fill?.kind === "solid" ? fx.fill.alpha : fx.fill?.kind === "grad" ? fx.fill.stops[0]?.alpha ?? 1 : it.alpha ?? 1;
  if (fill && fillAlpha > 0) {
    ctx.globalAlpha = base * fillAlpha;
    paintGlyphs(ctx, p, it, env, { fill });
  }
  const o = fx.outline;
  if (o) {
    const stroke = paintOf(o.fill, it.fxOutlineGeom);
    const a = o.fill.kind === "solid" ? o.fill.alpha : 1;
    if (stroke && a > 0) {
      ctx.globalAlpha = base * a;
      const w = Math.max(o.widthPt * 20, 1 / Math.max(1e-6, Math.hypot(m.a, m.b)));
      paintGlyphs(ctx, p, it, env, { stroke: { style: stroke, width: w, dash: dashPattern(o.dash).map((d) => d * w), cap: o.cap, join: o.join } });
    }
  }
  ctx.globalAlpha = base;
}
function batchable(cp) {
  return cp >= 32 && cp < 768 || cp >= 880 && cp < 1424 || cp >= 8192 && cp < 8304 && cp !== 8204 && cp !== 8205 || cp >= 8352 && cp < 8400;
}
function paintGlyphs(ctx, p, it, env, mode) {
  if (!it.glyphs.length || !mode && !HEX6.test(it.color)) return;
  const face = p.tables.faces[it.face];
  if (!face) return;
  const f = env.fontOf(face);
  ctx.font = `${f.italic ? "italic " : ""}${f.weight} ${it.sizePt * 20}px ${f.family}`;
  const color = mode?.fill ?? (mode?.stroke ? "transparent" : env.color(it.color));
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  if (it.synthBold) {
    ctx.strokeStyle = color;
    ctx.lineWidth = it.sizePt / 35 * 20;
    ctx.lineJoin = "miter";
  }
  if (mode?.stroke) {
    ctx.strokeStyle = mode.stroke.style;
    ctx.lineWidth = mode.stroke.width;
    ctx.lineJoin = mode.stroke.join;
    ctx.lineCap = mode.stroke.cap;
    ctx.setLineDash(mode.stroke.dash);
  }
  const sx = it.scaleX ?? 1;
  const skew = it.synthItalic ? -0.21 : 0;
  const plain = sx === 1 && skew === 0;
  const gl = it.glyphs;
  const batch = plain && "fontKerning" in ctx;
  if (batch) ctx.fontKerning = "none";
  const upem = face.upem;
  const outlines = it.outlines && it.outlines.length ? new Map(it.outlines.map((o) => [o.index, o.cmds])) : void 0;
  const remap = it.remap && it.remap.length ? new Map(it.remap.map((r) => [r.index, r.cp])) : void 0;
  const joins = it.joins;
  for (let i = 0; i < gl.length; i++) {
    const g = gl[i];
    const ol = outlines?.get(i);
    if (ol) {
      const s = it.sizePt * 20 / upem, gx = s * sx;
      const k = it.synthItalic ? 0.21 : 0;
      ctx.beginPath();
      for (const c of ol) {
        if (c.op === "M") ctx.moveTo(g.x + c.x * gx + k * c.y * s, it.y - c.y * s);
        else if (c.op === "L") ctx.lineTo(g.x + c.x * gx + k * c.y * s, it.y - c.y * s);
        else if (c.op === "Q") ctx.quadraticCurveTo(g.x + c.x1 * gx + k * c.y1 * s, it.y - c.y1 * s, g.x + c.x * gx + k * c.y * s, it.y - c.y * s);
        else ctx.closePath();
      }
      if (mode?.stroke) ctx.stroke();
      else ctx.fill();
      continue;
    }
    const cp = remap?.get(i) ?? g.cp;
    let ch = String.fromCodePoint(cp);
    if (batch && batchable(cp)) {
      while (joins?.[i + 1]) {
        ch += "\u200C" + String.fromCodePoint(gl[i + 1].cp);
        i++;
      }
    }
    const sk = mode?.stroke;
    if (plain) {
      if (!sk) ctx.fillText(ch, g.x, it.y);
      if (it.synthBold || sk) ctx.strokeText(ch, g.x, it.y);
    } else {
      ctx.save();
      ctx.translate(g.x, it.y);
      ctx.transform(sx, 0, skew, 1, 0, 0);
      if (!sk) ctx.fillText(ch, 0, 0);
      if (it.synthBold || sk) ctx.strokeText(ch, 0, 0);
      ctx.restore();
    }
  }
  if (mode?.stroke) ctx.setLineDash([]);
}
function strokeWith(ctx, color, widthPt, dash) {
  const w = Math.max(0.25, widthPt);
  ctx.strokeStyle = color;
  const m = ctx.getTransform();
  const px = Math.hypot(m.a, m.b) || 1;
  ctx.lineWidth = Math.max(w * 20, 1 / px);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.setLineDash(dash ? [w * 3 * 20, w * 2 * 20] : []);
  ctx.stroke();
  ctx.setLineDash([]);
}
function tracePath2(ctx, cmds) {
  for (const c of cmds) {
    if (c.op === "M") ctx.moveTo(c.x, c.y);
    else if (c.op === "L") ctx.lineTo(c.x, c.y);
    else if (c.op === "C") ctx.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
    else ctx.closePath();
  }
}
var hex2 = (n) => n.toString(16).padStart(2, "0").toUpperCase();
function rgbaCanvasThemed(data, w, h, env, pat) {
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const x = c.getContext("2d");
  if (!x) return null;
  const img = x.createImageData(w, h);
  img.data.set(data);
  const fg = pat ? env.color(pat.fg) : "", bg = pat ? env.color(pat.bg) : "";
  if (pat && (fg !== `#${pat.fg}` || bg !== `#${pat.bg}`)) {
    const parse = (s) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(s);
      return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
    };
    const f = parse(fg), b = parse(bg), f0 = parse(pat.fg);
    if (f && b) for (let i = 0; i < img.data.length; i += 4) {
      const on = img.data[i] === f0[0] && img.data[i + 1] === f0[1] && img.data[i + 2] === f0[2];
      const c2 = on ? f : b;
      img.data[i] = c2[0];
      img.data[i + 1] = c2[1];
      img.data[i + 2] = c2[2];
    }
  }
  x.putImageData(img, 0, 0);
  return c;
}
function paintShape(ctx, p, index, it, env, base, caches, local) {
  const st = it.style;
  if (!local && it.fx && st.geom !== "line") {
    paintShapeEffects(ctx, p, index, it, caches, (c, s) => {
      c.scale(s, s);
      paintShape(c, p, index, it, env, 1, caches, true);
    });
    return;
  }
  const fill = it.fill && HEX6.test(it.fill) ? env.color(it.fill) : void 0;
  const stroke = it.stroke && HEX6.test(it.stroke.color) ? it.stroke : void 0;
  if (!fill && !stroke && !it.grad && !it.pattern && !it.blip) return;
  const x = local ? 0 : it.x, y = local ? 0 : it.y, w = it.w, h = it.h;
  const rot = local ? 0 : st.rot ?? 0;
  const parts = it.parts;
  const fillPart = (pt) => {
    ctx.beginPath();
    tracePath2(ctx, pt.cmds);
    ctx.fill(pt.evenOdd ? "evenodd" : "nonzero");
  };
  const strokePart = (pt) => {
    ctx.beginPath();
    tracePath2(ctx, pt.cmds);
    strokeWith(ctx, env.color(stroke.color), stroke.widthPt, stroke.dash);
  };
  if (!local && it.shadow && HEX6.test(it.shadow.color)) {
    ctx.save();
    ctx.translate(it.shadow.dx, it.shadow.dy);
    ctx.globalAlpha = base * (it.shadow.alpha ?? 1);
    ctx.fillStyle = env.color(it.shadow.color);
    for (const pt of parts) {
      if (pt.fill && (fill || it.grad || it.pattern || it.blip)) fillPart(pt);
      if (pt.stroke && stroke) {
        ctx.beginPath();
        tracePath2(ctx, pt.cmds);
        strokeWith(ctx, env.color(it.shadow.color), stroke.widthPt, stroke.dash);
      }
    }
    ctx.restore();
  }
  ctx.globalAlpha = base * (st.fillAlpha ?? 1);
  if (it.pattern || it.blip) {
    for (const pt of parts) {
      if (!pt.fill) continue;
      ctx.save();
      ctx.beginPath();
      tracePath2(ctx, pt.cmds);
      ctx.clip(pt.evenOdd ? "evenodd" : "nonzero");
      if (it.pattern) {
        const pr = p.rasters.pattern(p.index, index);
        if (pr) {
          const c = rgbaCanvasThemed(pr.data, pr.w, pr.h, env, it.pattern);
          ctx.imageSmoothingEnabled = false;
          if (c) ctx.drawImage(c, pr.x, pr.y, pr.cellsW * 15, pr.cellsH * 15);
        }
      } else if (it.blip) {
        const bmp = env.image(it.blip.image);
        if (bmp) {
          ctx.globalAlpha = base * (it.blip.alpha ?? 1);
          for (const t of p.rasters.blipTiles(p.index, index) ?? []) ctx.drawImage(bmp, t.x, t.y, t.w, t.h);
        }
      }
      ctx.restore();
    }
  } else if (it.grad && !it.gradGeom) {
    const r = p.rasters.rectGradient(p.index, index);
    const c = r ? rgbaCanvasThemed(r.data, r.w, r.h, env, null) : null;
    for (const pt of parts) {
      if (!pt.fill || !c) continue;
      ctx.save();
      ctx.beginPath();
      tracePath2(ctx, pt.cmds);
      ctx.clip(pt.evenOdd ? "evenodd" : "nonzero");
      ctx.translate(x + w / 2, y + h / 2);
      if (rot) ctx.rotate(rot * Math.PI / 180);
      ctx.scale(st.flipH ? -1 : 1, st.flipV ? -1 : 1);
      ctx.drawImage(c, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  } else if (it.grad) {
    const g = it.gradGeom;
    const smp = it.gradSamples;
    const cg = g.kind === "axial" ? ctx.createLinearGradient(g.x0, g.y0, g.x1, g.y1) : ctx.createRadialGradient(g.x0, g.y0, 0, g.x0, g.y0, g.r);
    if (smp) for (let i = 0; i < 64; i++) cg.addColorStop(i / 63, env.color(hex2(smp[i * 3] ?? 0) + hex2(smp[i * 3 + 1] ?? 0) + hex2(smp[i * 3 + 2] ?? 0)));
    ctx.fillStyle = cg;
    for (const pt of parts) if (pt.fill) fillPart(pt);
  } else if (fill) {
    ctx.fillStyle = fill;
    for (const pt of parts) if (pt.fill) fillPart(pt);
  }
  if (stroke) {
    ctx.globalAlpha = base * (st.lineAlpha ?? 1);
    for (const pt of parts) if (pt.stroke) strokePart(pt);
  }
  ctx.globalAlpha = base;
}

// ../../../core/crates/uo-wasm/js/session-chrome.mjs
var enc4 = new TextEncoder();
var dec4 = new TextDecoder();
function utf16(d) {
  const n = d.length >> 1;
  let s = "";
  for (let i = 0; i < n; i += 4096) {
    const u = new Uint16Array(Math.min(4096, n - i));
    for (let k = 0; k < u.length; k++) u[k] = d[(i + k) * 2] | d[(i + k) * 2 + 1] << 8;
    s += String.fromCharCode.apply(null, u);
  }
  return s;
}
function bindChrome(w, uo) {
  const { Buf, put, RenderView, rasters } = uo.render;
  const call = (what, f) => {
    try {
      return f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, what);
      throw e;
    }
  };
  const take = (what, f) => {
    const { status, data } = new Buf(call(what, f)).take();
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec4.decode(data), what);
    return data;
  };
  const bytes = (b) => b.length === 0 ? [0, 0] : [put(b), b.length];
  const text = (s) => bytes(enc4.encode(s ?? ""));
  const pixels = (d) => bytes(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
  let shapeStyles = null;
  let patternNames = null;
  const caches = new PaintCaches({ pictureImages: 4, picturePerImage: 4 });
  return {
    /** `formatNumber(n, fmt, lang)` of docx-layout */
    formatNumber(n, fmt, lang) {
      const d = take("formatNumber", () => w.uo_shell_format_number(n, fmt === void 0 ? 0 : 1, ...text(fmt ?? ""), ...text(lang)));
      return d ? utf16(d) : "";
    },
    /** `gradientTileRgba(f, w, h)` of docx-layout (screen) */
    gradientTile(f, width, height) {
      return take("gradientTile", () => w.uo_shell_gradient_tile(...text(JSON.stringify(f)), width >>> 0, height >>> 0));
    },
    /** `patternRgba({ c1: fg, c2: bg, pattern: patternRows(prst) ?? [] })` (8 × 8 RGBA) */
    patternTile(prst, fg, bg) {
      return take("patternTile", () => w.uo_shell_pattern_tile(...text(prst), ...text(fg), ...text(bg)));
    },
    /** `resolveColor2(color2, color1)` of docx-core */
    resolveColor2(c2, c1) {
      return utf16(take("resolveColor2", () => w.uo_shell_resolve_color2(c2 === void 0 ? 0 : 1, ...text(c2 ?? ""), ...text(c1))) ?? new Uint8Array(0));
    },
    /** `oneColorGradientColor2(degree)` of docx-core */
    oneColorGradientColor2(degree) {
      return utf16(take("oneColorGradientColor2", () => w.uo_shell_one_color_gradient_color2(degree)) ?? new Uint8Array(0));
    },
    /** `presetOutline(prst, w, h)` of drawingml: `{ subs, fill, stroke }` */
    presetOutline(prst, width, height) {
      const d = take("presetOutline", () => w.uo_shell_preset_outline(prst === void 0 ? 0 : 1, ...text(prst ?? ""), width, height));
      const v = new Float64Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      let i = 0;
      const n = v[i++];
      const subs = [], fill = [], stroke = [];
      for (let s = 0; s < n; s++) {
        fill.push(v[i++] === 1);
        stroke.push(v[i++] === 1);
        const m = v[i++];
        const sub = [];
        for (let k = 0; k < m; k++) {
          const c = v[i++];
          if (c === 0) sub.push({ c: "M", x: v[i++], y: v[i++] });
          else if (c === 1) sub.push({ c: "L", x: v[i++], y: v[i++] });
          else if (c === 2) sub.push({ c: "C", x1: v[i++], y1: v[i++], x2: v[i++], y2: v[i++], x: v[i++], y: v[i++] });
          else if (c === 3) sub.push({ c: "Q", x1: v[i++], y1: v[i++], x: v[i++], y: v[i++] });
          else if (c === 4) sub.push({ c: "E", cx: v[i++], cy: v[i++], rx: v[i++], ry: v[i++], a0: v[i++], a1: v[i++], ccw: v[i++] === 1 });
          else sub.push({ c: "Z" });
        }
        subs.push(sub);
      }
      return { subs, fill, stroke };
    },
    /** the picture adjustments over RGBA pixels, in place: 'saturation' (a), 'temperature' (a), 'brightContrast' (a, b),
     *  'sharpen' (a) — `adjustSaturation`… of drawingml */
    adjust(kind, d, width, height, a, b = 0) {
      const k = ["saturation", "temperature", "brightContrast", "sharpen"].indexOf(kind);
      const out = take("adjust", () => w.uo_shell_adjust(k < 0 ? 99 : k, ...pixels(d), width >>> 0, height >>> 0, a, b));
      d.set(out);
    },
    /** `applyBlipFx(d, fx, { colors })` of docx-layout for a Recolor preset (`{ recolor: id }`) or a transparency
     *  (`{ alphaModFix }`), in place; false for an unknown preset (nothing applied) */
    blipPreview(fx, colors, d) {
      const out = take("blipPreview", () => w.uo_shell_blip_preview(...text(JSON.stringify({ ...fx, colors })), ...pixels(d)));
      if (!out) return false;
      d.set(out);
      return true;
    },
    /** the element's `resolveDmlColor(c)` with the theme colours `colors` (`documentThemeColors()`) */
    resolveDmlColor(c, colors) {
      const d = take("resolveDmlColor", () => w.uo_shell_resolve_dml_color(...text(JSON.stringify({ color: c, colors }))));
      return d ? utf16(d) : void 0;
    },
    /** `paintPicture(ctx, { t: 'image', x, y, w, h, pic }, bmp)` of docx-layout (an effect thumbnail; `ctx` in twips) */
    paintPicturePreview(ctx, it, bmp) {
      const ptr = call("picturePreview", () => w.uo_shell_picture_preview(...text(JSON.stringify(it))));
      if (!ptr) return false;
      const view = new RenderView(ptr);
      try {
        const tables = newTables2();
        const page = decodePage(take("picturePreview", () => w.uo_render_encode_page(view.ptr, 0)), tables);
        const item = page.items[0];
        if (!item || item.t !== "image") return false;
        paintPicture(ctx, { page, tables, index: 0, rasters: rasters(view.paint), owner: view }, 0, item, bmp, caches);
        return true;
      } finally {
        view.free();
      }
    },
    /** `imagePixelInfo(bytes)` of docx-layout */
    imagePixelInfo(b) {
      const d = take("imagePixelInfo", () => w.uo_shell_image_pixel_info(...bytes(b)));
      if (!d) return null;
      const v = new Float64Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      return { w: v[0], h: v[1], dpi: v[2] };
    },
    /** `isOdt(bytes)` of docx-core */
    isOdt(b) {
      return call("isOdt", () => w.uo_shell_is_odt(...bytes(b))) === 1;
    },
    /** `SHAPE_STYLE_PRESETS` of drawingml (`[spPr, style][]`, gallery order) */
    shapeStylePresets() {
      return shapeStyles ??= Object.freeze(JSON.parse(dec4.decode(take("chromeData", () => w.uo_shell_chrome_data(0)))).map((p) => Object.freeze(p)));
    },
    /** `new SfntFont(bytes).glyphId(cp)` per code point (the shell's font registry: shell-font.ts); null for bytes the parser refuses */
    glyphIds(b, cps) {
      const c = new Uint8Array(cps.length * 4);
      const dv = new DataView(c.buffer);
      cps.forEach((cp, i) => dv.setUint32(i * 4, cp >>> 0, true));
      const d = take("glyphIds", () => w.uo_shell_glyph_ids(...bytes(b), ...bytes(c)));
      if (!d) return null;
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
      return Array.from({ length: d.byteLength >> 2 }, (_, i) => v.getUint32(i * 4, true));
    },
    /** `readStyleSheet(xml)` of docx-core (the TS object, from its JSON) */
    readStyleSheet(xml) {
      return JSON.parse(dec4.decode(take("readStyleSheet", () => w.uo_shell_read_style_sheet(...text(xml)))));
    },
    /** `patchTableStyleXml(xml, cond, f)` of docx-core */
    patchTableStyleXml(xml, cond, f) {
      return dec4.decode(take("patchTableStyleXml", () => w.uo_shell_table_style_edit(0, ...text(JSON.stringify({ xml, cond, f })))));
    },
    /** `retitleTableStyleXml(xml, h)` of docx-core */
    retitleTableStyleXml(xml, h) {
      return dec4.decode(take("retitleTableStyleXml", () => w.uo_shell_table_style_edit(1, ...text(JSON.stringify({ xml, h })))));
    },
    /** `Object.keys(PRESET_PATTERNS)` of drawingml */
    presetPatternNames() {
      return patternNames ??= Object.freeze(JSON.parse(dec4.decode(take("chromeData", () => w.uo_shell_chrome_data(1)))));
    }
  };
}

// ../../../core/crates/uo-wasm/js/session.mjs
var enc5 = new TextEncoder();
var dec5 = new TextDecoder();
var STATUS = { 1: "none", 2: "no pending font save", 3: "the save failed", 5: "invalid message or argument", 11: "null handle" };
var SessionError = class extends Error {
  constructor(code, detail, what) {
    super(`${what}: ${STATUS[code] ?? code}${detail ? ` (${detail})` : ""}`);
    this.code = code;
    this.detail = detail;
  }
};
var DIRS2 = ["left", "right", "up", "down", "home", "end", "wordLeft", "wordRight", "docStart", "docEnd"];
function localNow(d) {
  return {
    local: { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() },
    utc: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() }
  };
}
function bindSession(w, uo) {
  const { Buf, put } = uo.render;
  const registry = new FinalizationRegistry((ptr) => w.uo_session_free(ptr));
  let dead = false;
  const call = (what, f) => {
    if (dead) throw new SessionError("trap", "the module trapped before", what);
    try {
      return f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) {
        dead = true;
        throw new SessionError("trap", e.message, what);
      }
      throw e;
    }
  };
  const arg = (bytes) => bytes.length === 0 ? [0, 0] : [put(bytes), bytes.length];
  const text = (s) => arg(enc5.encode(s ?? ""));
  const message = (encodeFn, msg) => encodeFn(msg, newEncodeState(0));
  const take = (ptr) => new Buf(ptr).take();
  const answer = (ptr, decodeFn, what) => {
    const { status, data } = take(ptr);
    if (status === 1) return null;
    if (status !== 0) throw new SessionError(status, dec5.decode(data), what);
    return decodeFn(data, newTables());
  };
  const outcome = (ptr, what) => answer(ptr, decodeExecResult, what)?.outcome ?? null;
  const openOptions = (o = {}) => {
    const m = { protected: o.protected ?? false, seed: o.seed ?? 1 };
    if (o.author !== void 0) m.author = o.author;
    if (o.tracking !== void 0) m.tracking = o.tracking;
    if (o.markup !== void 0) m.markup = o.markup;
    if (o.lang !== void 0) m.lang = o.lang;
    if (o.clock !== void 0) m.clock = o.clock instanceof Date ? localNow(o.clock) : o.clock;
    if (o.maxHistorySteps !== void 0) m.maxHistorySteps = o.maxHistorySteps;
    if (o.sessionId !== void 0) m.sessionId = o.sessionId;
    return message(encodeSessionOpen, m);
  };
  class WriteSession {
    #ptr;
    constructor(ptr) {
      this.#ptr = ptr;
      registry.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    #live() {
      if (!this.#ptr) throw new SessionError(11, "session freed", "session");
      return this.#ptr;
    }
    free() {
      if (!this.#ptr) return;
      registry.unregister(this);
      if (!dead) w.uo_session_free(this.#ptr);
      this.#ptr = 0;
    }
    /** the font environment (a WriteEnv of write.mjs, or null) of the layout family and the layouts */
    setEnv(env) {
      call("setEnv", () => w.uo_session_set_env(this.#live(), env ? env.ptr : 0));
    }
    // ── hot paths: each answers an ExecOutcome ──
    type(s) {
      const u = new Uint8Array(s.length * 2);
      const d = new DataView(u.buffer);
      for (let i = 0; i < s.length; i++) d.setUint16(i * 2, s.charCodeAt(i), true);
      return call("type", () => outcome(w.uo_session_type(this.#live(), ...arg(u)), "type"));
    }
    enter() {
      return call("enter", () => outcome(w.uo_session_enter(this.#live()), "enter"));
    }
    backspace() {
      return call("backspace", () => outcome(w.uo_session_backspace(this.#live()), "backspace"));
    }
    delete() {
      return call("delete", () => outcome(w.uo_session_delete(this.#live()), "delete"));
    }
    setSelection(anchor, focus = anchor) {
      return call("setSelection", () => outcome(w.uo_session_set_selection(this.#live(), anchor.para, anchor.offset, focus.para, focus.offset), "setSelection"));
    }
    /** `dir`: left | right | up | down | home | end | wordLeft | wordRight | docStart | docEnd; `layout` (a WriteLayout) for up/down/home/end */
    moveCaret(dir, extend = false, layout = null) {
      const d = DIRS2.indexOf(dir);
      return call("moveCaret", () => outcome(w.uo_session_move_caret(this.#live(), layout ? layout.ptr : 0, d < 0 ? 99 : d, extend ? 1 : 0), "moveCaret"));
    }
    /** `{ para, offset }` at page twips `(x, y)` of `page`, or null */
    hitTest(layout, page, x, y) {
      return call("hitTest", () => answer(w.uo_session_hit_test(this.#live(), layout.ptr, page, x, y), decodeHit, "hitTest"));
    }
    /** `{ page, x, y, h, xf? }` of the focus, or null */
    caretRect(layout) {
      return call("caretRect", () => answer(w.uo_session_caret_rect(this.#live(), layout.ptr), decodeCaret, "caretRect"));
    }
    /** `[{ x, y, w, h, xf? }]` of the selection on `page` */
    selectionRects(layout, page) {
      return call("selectionRects", () => answer(w.uo_session_selection_rects(this.#live(), layout.ptr, page), decodeSelRects, "selectionRects")?.rects ?? []);
    }
    // ── everything else ──
    /** an ExecOp (`{ t: 'command', v }`, `{ t: 'undo' }`, ...) */
    exec(op) {
      return call("exec", () => outcome(w.uo_session_exec(this.#live(), ...arg(message(encodeExec, { op }))), "exec"));
    }
    /** a Command (`{ t: 'format', v: { t: 'toggleRunProp', ... } }`) */
    command(cmd) {
      return this.exec({ t: "command", v: cmd });
    }
    undo() {
      return this.exec({ t: "undo" });
    }
    redo() {
      return this.exec({ t: "redo" });
    }
    cancelPending() {
      return this.exec({ t: "cancelPending" });
    }
    setDirty(dirty) {
      return this.exec({ t: "setDirty", v: dirty });
    }
    applyPainter() {
      return this.exec({ t: "applyPainter" });
    }
    /** `{ embed?, subset?, skipCommonFonts? }` */
    setFontEmbedding(patch) {
      return this.exec({ t: "setFontEmbedding", ...patch });
    }
    setClock(date) {
      return this.exec({ t: "setClock", ...date instanceof Date ? localNow(date) : date });
    }
    /** the interface language of the style names and galleries: 'en' | 'pt' | 'es' */
    setUiLang(lang) {
      return this.exec({ t: "setUiLang", v: lang });
    }
    /** the answer to job `job` of the pending command (a JobResult) */
    complete(job, result) {
      return call("complete", () => outcome(w.uo_session_complete(this.#live(), ...arg(message(encodeComplete, { job, result }))), "complete"));
    }
    /** a QueryOp (`{ t: 'headings' }`, `{ t: 'bookmarks', hidden, byLocation }`): the QueryAnswer */
    query(q) {
      return call("query", () => answer(w.uo_session_query(this.#live(), ...arg(message(encodeQuery, { q }))), decodeQueryResult, "query").r);
    }
    // ── layouts ──
    /** the layout of the session's view (a WriteLayout: free it); `o` as `WriteDocument.layout` (no cancelCheck) */
    layout(env, o = {}) {
      const p = call("layout", () => w.uo_session_layout(this.#live(), env.ptr, ...layoutArgs(o)));
      if (!p) throw uo.lastError("layout");
      return uo.wrapLayout(p);
    }
    // ── save ──
    save() {
      const { status, data } = call("save", () => take(w.uo_session_save(this.#live())));
      if (status !== 0) throw uo.lastError("save");
      return data;
    }
    /** phase 1: `{ settings, requests: [{ family, variant }] }` */
    fontRequests() {
      const { status, data } = call("fontRequests", () => take(w.uo_session_font_requests(this.#live())));
      if (status !== 0) throw uo.lastError("fontRequests");
      return decodeFontRequests(data, newTables());
    }
    /** phase 2: `faces[i]` the bytes of request i (or undefined), 16 random bytes per request: `{ bytes, events }` */
    saveWithFonts(faces, guids = crypto.getRandomValues(new Uint8Array(16 * faces.length))) {
      const m = message(encodeFontFaces, { faces: faces.map((b) => b ? { bytes: b } : {}), guids });
      return call("saveWithFonts", () => answer(w.uo_session_save_with_fonts(this.#live(), ...arg(m)), decodeSaveResult, "saveWithFonts"));
    }
    clearCaches() {
      call("clearCaches", () => w.uo_session_clear_caches(this.#live()));
    }
    // ── the editor shell (src/session/shell.rs; record "Milestone 2: the editor switch") ──
    /** `{ paras, lastLength }` of the edit story */
    storyInfo() {
      const { status, data } = call("storyInfo", () => take(w.uo_shell_story_info(this.#live())));
      if (status !== 0) throw new SessionError(status, "", "storyInfo");
      const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
      return { paras: d.getUint32(0, true), lastLength: d.getUint32(4, true) };
    }
    /** the text of paragraph `i` of the edit story, or null */
    paraText(i) {
      const { status, data } = call("paraText", () => take(w.uo_shell_para_text(this.#live(), i >>> 0)));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, "", "paraText");
      return utf162(data, 0, data.length);
    }
    /** the toolbar state at the selection: `{ run, para, pending }` (`getSelectionState()` without view, marks, table) */
    selectionState() {
      const { status, data } = call("selectionState", () => take(w.uo_shell_selection_state(this.#live())));
      if (status !== 0) throw new SessionError(status, dec5.decode(data), "selectionState");
      const n = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true);
      const run = readRunProps(new Reader(data.subarray(4, 4 + n)), newTables());
      const para = readParaProps(new Reader(data.subarray(4 + n, data.length - 1)), newTables());
      return { run, para, pending: (data[data.length - 1] & 1) === 1 };
    }
    /** the hyphenation pattern ids the document needs and `env` lacks (the viewer's `hyphenationPatterns`) */
    hyphenationPatterns(env, langs = [], o = {}) {
      const flags = o.tsHyphenation ? 1 << 16 : 0;
      const { status, data } = call("hyphenationPatterns", () => take(w.uo_shell_hyphenation_patterns(this.#live(), env.ptr, ...text(langs.join("\n")), flags)));
      if (status !== 0) throw new SessionError(status, "", "hyphenationPatterns");
      const s = dec5.decode(data);
      return s ? s.split("\n") : [];
    }
    /** `{ text, html }` of the last copy or cut, or null */
    copied() {
      const { status, data } = call("copied", () => take(w.uo_shell_copied(this.#live())));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, "", "copied");
      const n = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true);
      return { text: utf162(data, 4, 4 + n * 2), html: dec5.decode(data.subarray(4 + n * 2)) };
    }
    // ── wave 5, frontier R (src/session/shell_review.rs; record uo-bindings.md "Wave 5 — R") ──
    /** the lines of the edit scope on `page` of `layout`: `[{ para, page, x, y, height, baseline, width, start, end, xf?, o, cx, cw }]` */
    pageLines(layout, page) {
      return call("pageLines", () => answer(w.uo_shell_page_lines(this.#live(), layout.ptr, page >>> 0), decodeShellLines, "pageLines")?.lines ?? []);
    }
    /** the lines of paragraph `para` of the edit scope in `layout` (same shape) */
    paraLines(layout, para) {
      return call("paraLines", () => answer(w.uo_shell_para_lines(this.#live(), layout.ptr, para >>> 0), decodeShellLines, "paraLines")?.lines ?? []);
    }
    /** `[{ x, y, w, h, xf? }]` of the range `a`–`f` (either direction) on `page` */
    rangeRects(layout, page, a, f) {
      return call("rangeRects", () => answer(w.uo_shell_range_rects(this.#live(), layout.ptr, page >>> 0, a.para, a.offset, f.para, f.offset), decodeSelRects, "rangeRects")?.rects ?? []);
    }
    /** wave 7c (V, ED-304): the lines of EVERY story on `page` (the TS `eng.lines`: body, cells, headers/footers, notes;
     *  then the text boxes' content in their frame) with their paragraphs: `{ lines: [{ p, kind, x, y, height, baseline,
     *  width, start, end, xf?, o, cx, cw }], paras: [{ key, text, runs: [{ n, f, c, sp, lang }], bm: [{ at, end, id,
     *  hidden }] }] }` (`fallback`: the spelling language of a run without one) */
    storyLines(layout, page, fallback = "pt-BR") {
      const { status, data } = call("storyLines", () => take(w.uo_shell_story_lines(this.#live(), layout.ptr, page >>> 0, ...text(fallback))));
      if (status === 1) return { lines: [], paras: [] };
      if (status !== 0) throw new SessionError(status, "", "storyLines");
      return JSON.parse(dec5.decode(data));
    }
    /** the families of the document's embedded fonts */
    embeddedFamilies() {
      const { status, data } = call("embeddedFamilies", () => take(w.uo_shell_embedded_families(this.#live())));
      if (status !== 0) throw new SessionError(status, "", "embeddedFamilies");
      const s = dec5.decode(data);
      return s ? s.split("\n") : [];
    }
  }
  const utf162 = (data, from, to) => {
    const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let s = "";
    for (let i = from; i + 1 < to; i += 2) s += String.fromCharCode(d.getUint16(i, true));
    return s;
  };
  const layoutArgs = (o) => {
    const now = o.now instanceof Date ? o.now.getTime() : o.now ?? Date.now();
    const tz = o.tzOffsetMin ?? -new Date(now).getTimezoneOffset();
    let flags = ["on", "off", "force"].indexOf(o.hyphenation ?? "on");
    flags |= [void 0, "final", "simple", "all", "original"].indexOf(o.revisions) << 4;
    if (o.hyphenationLanguages) flags |= 1 << 8;
    return [now, tz, flags, ...text(o.lang), ...text((o.hyphenationLanguages ?? []).join("\n")), o.maxPages ?? 0];
  };
  const REASONS = [
    "noBase",
    "disabled",
    "view",
    "options",
    "provider",
    "document",
    "context",
    "chains",
    "shape",
    "prologue",
    "noCheckpoint",
    "passInput",
    "unstable",
    "tables",
    "balancing",
    "memory",
    "failed",
    "lent"
  ];
  const engines = new FinalizationRegistry((ptr) => {
    if (!dead) w.uo_shell_engine_free(ptr);
  });
  class ShellEngine {
    #ptr;
    constructor(ptr) {
      this.#ptr = ptr;
      engines.register(this, ptr, this);
    }
    get ptr() {
      return this.#ptr;
    }
    #live() {
      if (!this.#ptr) throw new SessionError(11, "engine freed", "engine");
      return this.#ptr;
    }
    /** the layout of `session`'s view (a WriteLayout: free it); `o` as `WriteSession.layout` */
    relayout(session, env, o = {}) {
      if ("prev" in o) {
        const prev = o.prev ?? null;
        const p2 = call("relayout", () => w.uo_shell_relayout2(this.#live(), prev ? prev.ptr : 0, session.ptr, env.ptr, ...layoutArgs(o)));
        if (prev && w.uo_layout_page_count(prev.ptr) === 0) prev.stale = true;
        if (!p2) throw uo.lastError("relayout");
        const l = uo.wrapLayout(p2);
        const { status, data } = take(w.uo_layout_shared_resources(p2));
        if (status === 0) {
          const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
          const nf = d.getUint32(0, true), ni = d.getUint32(4 + nf, true);
          l.shared = { faces: Array.from(data.subarray(4, 4 + nf), (x) => x === 1), images: Array.from(data.subarray(8 + nf, 8 + nf + ni), (x) => x === 1) };
        }
        return l;
      }
      const p = call("relayout", () => w.uo_shell_relayout(this.#live(), session.ptr, env.ptr, ...layoutArgs(o)));
      if (!p) throw uo.lastError("relayout");
      return uo.wrapLayout(p);
    }
    /** what the last relayout did, or null before the first */
    report() {
      const { status, data } = call("report", () => take(w.uo_shell_relayout_report(this.#live())));
      if (status === 1) return null;
      if (status !== 0) throw new SessionError(status, "", "report");
      const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
      return {
        path: d.getUint8(0) === 1 ? "incremental" : "full",
        reason: d.getUint8(1) === 255 ? null : REASONS[d.getUint8(1)] ?? d.getUint8(1),
        relaid: [d.getUint32(2, true), d.getUint32(6, true)],
        passes: d.getUint32(10, true),
        lineShift: d.getInt32(14, true),
        memoHits: d.getUint32(18, true),
        memoMisses: d.getUint32(22, true),
        // wave 6 (L): the relaid pages whose page changed (the shell repaints only those)
        changed: data.byteLength >= 30 ? Array.from({ length: d.getUint32(26, true) }, (_, i) => d.getUint32(30 + 4 * i, true)) : null
      };
    }
    /** drops the incremental state (the next relayout is a full one) */
    clear() {
      call("clear", () => w.uo_shell_engine_clear(this.#live()));
    }
    free() {
      if (!this.#ptr) return;
      engines.unregister(this);
      if (!dead) w.uo_shell_engine_free(this.#ptr);
      this.#ptr = 0;
    }
  }
  return {
    WriteSession,
    SessionError,
    codec: session_exports,
    /** opens docx bytes; `o`: `{ protected, author, tracking, markup, lang, clock, seed, maxHistorySteps, sessionId, env }` */
    open(bytes, o = {}) {
      const opts = openOptions(o);
      const p = call("open", () => w.uo_session_open(o.env ? o.env.ptr : 0, ...arg(opts), ...arg(bytes)));
      if (!p) throw uo.lastError("open");
      return new WriteSession(p);
    },
    /** a new document (`newDocument()`) */
    newBlank(o = {}) {
      const opts = openOptions(o);
      const p = call("newBlank", () => w.uo_session_new_blank(o.env ? o.env.ptr : 0, ...arg(opts)));
      if (!p) throw uo.lastError("newBlank");
      return new WriteSession(p);
    },
    /** empties the Office Clipboard of the instance */
    clipboardClear() {
      call("clipboardClear", () => w.uo_session_clipboard_clear());
    },
    /** a new incremental layout engine for one edited document (the editor shell) */
    newShellEngine() {
      return new ShellEngine(call("newShellEngine", () => w.uo_shell_engine_new()));
    },
    ShellEngine,
    get dead() {
      return dead;
    }
  };
}
function bindObjects(w, uo) {
  const { Buf } = uo.render;
  const json = (what, f) => {
    let ptr;
    try {
      ptr = f();
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw new SessionError("trap", e.message, what);
      throw e;
    }
    const { status, data } = new Buf(ptr).take();
    if (status !== 0) throw new SessionError(status, "", what);
    return JSON.parse(dec5.decode(data));
  };
  return {
    objects(session, layout, activePage = -1, inTextbox = false) {
      return json("objects", () => w.uo_shell_objects(session.ptr, layout.ptr, activePage | 0, inTextbox ? 1 : 0));
    },
    sectionInfo(session, hfSection = -1) {
      return json("sectionInfo", () => w.uo_shell_section_info(session.ptr, hfSection | 0));
    }
  };
}

// src/rust-chrome-kit.ts
var bindings = /* @__PURE__ */ new WeakMap();
var kits = /* @__PURE__ */ new WeakMap();
function moduleOf(ed) {
  const rust = ed.rust;
  return rust?.frontApi?.().module ?? null;
}
function chromeBinding(ed) {
  const mod = moduleOf(ed);
  return mod ? moduleChromeBinding(mod) : null;
}
function moduleChromeBinding(mod) {
  let b = bindings.get(mod);
  if (!b) {
    b = bindChrome(mod.exports, mod.binding);
    bindings.set(mod, b);
  }
  return b;
}
function rustChromeKit(ed) {
  const b = chromeBinding(ed);
  if (!b) return null;
  let k = kits.get(b);
  if (!k) {
    k = {
      formatNumber: (n, fmt, lang) => b.formatNumber(n, fmt, lang),
      gradientTile: (f, w, h) => b.gradientTile(f, w, h),
      patternTile: (prst, fg, bg) => b.patternTile(prst, fg, bg),
      resolveColor2: (c2, c1) => b.resolveColor2(c2, c1),
      oneColorGradientColor2: (degree) => b.oneColorGradientColor2(degree),
      presetOutline: (prst, w, h) => b.presetOutline(prst, w, h),
      adjust: (kind, d, w, h, a, x) => b.adjust(kind, d, w, h, a, x),
      blipPreview: (fx, colors, d) => b.blipPreview(fx, colors, d),
      paintPicturePreview: (ctx, it, bmp) => {
        b.paintPicturePreview(ctx, it, bmp);
      },
      isOdt: (bytes) => b.isOdt(bytes),
      shapeStylePresets: () => b.shapeStylePresets(),
      presetPatternNames: () => b.presetPatternNames(),
      readStyleSheet: (xml) => b.readStyleSheet(xml),
      patchTableStyleXml: (xml, cond, f) => b.patchTableStyleXml(xml, cond, f),
      retitleTableStyleXml: (xml, h) => b.retitleTableStyleXml(xml, h)
    };
    kits.set(b, k);
  }
  return k;
}

export {
  newTables2 as newTables,
  decodePage,
  defaultCaches,
  paintPageBackground,
  paintItems,
  encodePaste,
  bindStories,
  bindCompletion,
  bindFormat,
  bindSession,
  bindObjects,
  chromeBinding,
  moduleChromeBinding,
  rustChromeKit
};
