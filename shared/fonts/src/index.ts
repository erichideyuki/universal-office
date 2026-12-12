export { FontResolver, type FontResolverOptions } from './resolver.js';
export { browserEnvironment, type FontEnvironment } from './environment.js';
export {
  BUNDLED, CJK_SLICED, CJK_SLICE_TABLE, DEFAULT_FAMILY, METRIC_SUBSTITUTES, PROBE_FAMILIES, SCRIPT_SUBSTITUTES, bundledFileName,
  isScriptSubstituteFamily, parseSliceFamily, scriptSubstitute, sliceFileName,
} from './catalog.js';
export { isEmbeddable, isFontFile, standaloneFace } from './sfnt.js';
export {
  VARIANTS, faceDescriptors, isBoldVariant, isItalicVariant, variantOf, variantOfStyle,
  type FontSource, type FontVariant, type HostFontFace, type HostFontProvider, type LocalFontData, type ResolvedFont,
} from './types.js';
export { COMMON_FONTS, DEFAULT_EMBEDDING, type EmbeddingApp, type EmbeddingSkipReason, type FontEmbeddingSettings } from './embedding.js';
