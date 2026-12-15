export { UniversalSlidesViewerElement } from './universal-slides-viewer.js';
export type {
  PlayOptions, PresentOptions, PlaybackOptions, PlaybackTimeline, PlaybackSlide, SlideShowAction,
} from './universal-slides-viewer.js';
// types only (erased): the main entry imports no engine code; the element loads it by loadRustEngine()
export type { RustSlides, RustSlidesHost } from './rust-engine.js';
export { CONTROL_ITEMS, type ControlItem } from './controls.js';
// resolvedor de fontes único dos apps: o host configura base/fontes do SO nele
export { FontResolver, type HostFontFace, type HostFontProvider } from '@universal-office/font-resolver';
