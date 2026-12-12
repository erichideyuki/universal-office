export { FontResolver, type FontResolverOptions } from './resolver.js';
export { browserEnvironment, type DeclaredFace, type FontEnvironment } from './environment.js';
export {
  ScriptFaces, decodeCjkSliceTable, scriptFallbackFamilies, withFallbacks, type CjkTableFamily, type OfficeFallbackApp,
} from './script-faces.js';
export { CJK_RANGES, OFFICE_FALLBACKS, SCRIPT_FACE_RANGES } from './office-fallbacks.js';
export { PdfScriptFonts, type PdfScriptFace, type WantedFace } from './pdf-fonts.js';
export {
  BUNDLED, CJK_SLICED, CJK_SLICE_TABLE, DEFAULT_FAMILY, METRIC_SUBSTITUTES, PROBE_FAMILIES, SCRIPT_REGULAR_ONLY, SCRIPT_SUBSTITUTES,
  bundledFileName, isScriptSubstituteFamily, parseSliceFamily, scriptSubstitute, sliceFileName, substitutesOf,
} from './catalog.js';
export { isEmbeddable, isFontFile, panoseSerif, standaloneFace } from './sfnt.js';
export {
  VARIANTS, faceDescriptors, isBoldVariant, isItalicVariant, variantOf, variantOfStyle,
  type FontSource, type FontVariant, type HostFontFace, type HostFontProvider, type LocalFontData, type ResolvedFont,
} from './types.js';
export { COMMON_FONTS, DEFAULT_EMBEDDING, type EmbeddingApp, type EmbeddingSkipReason, type FontEmbeddingSettings } from './embedding.js';
