// The chrome kit of the TS engine (record core/docs/modules/uo-bindings.md "Write editor chrome without the TS engine (as
// built)"): the helpers the bars called directly before wave B, behind the kit interface of chrome-kit.ts. Loaded only by a
// TS editor (`prepareChromeKit`); deleted with the TS engine (Step 3 of the Rust-only plan).
import { applyBlipFx, formatNumber, gradientTileRgba, paintPicture, patternRgba, type PageFillPaint, type PictureLook } from '@universal-office/docx-layout';
import { isOdt, oneColorGradientColor2, patchTableStyleXml, readStyleSheet, resolveColor2, retitleTableStyleXml, type InlineImage, type PicBlipFx, type TableCondFormat, type TableStyleCond } from '@universal-office/docx-core';
import { adjustBrightnessContrast, adjustSaturation, adjustSharpen, adjustTemperature, patternRows, presetOutline, PRESET_PATTERNS, SHAPE_STYLE_PRESETS } from '@universal-office/drawingml';
import type { ChromeKit, KitOutline } from './chrome-kit.js';
import { RECOLOR_PRESETS } from './picture-ops.js';

/** the effect thumbnails' image object (the bitmap comes with the call) */
const THUMB_IMG = { data: new Uint8Array(0), ext: 'png', widthTwips: 0, heightTwips: 0 } as unknown as InlineImage;

export const TS_KIT: ChromeKit = {
  formatNumber: (n, fmt, lang) => formatNumber(n, fmt, lang),
  gradientTile: (f, w, h) => gradientTileRgba(f as PageFillPaint, w, h),
  patternTile: (prst, fg, bg) => patternRgba({ type: 'pattern', c1: fg, c2: bg, angle: 0, focus: 0, pattern: patternRows(prst) ?? [] }),
  resolveColor2: (c2, c1) => resolveColor2(c2, c1),
  oneColorGradientColor2: (degree) => oneColorGradientColor2(degree),
  presetOutline: (prst, w, h) => presetOutline(prst, w, h) as KitOutline,
  adjust(kind, d, w, h, a, b = 0) {
    if (kind === 'saturation') adjustSaturation(d, a);
    else if (kind === 'temperature') adjustTemperature(d, a);
    else if (kind === 'brightContrast') adjustBrightnessContrast(d, a, b);
    else adjustSharpen(d, w, h, a);
  },
  blipPreview(fx, colors, d) {
    const b: PicBlipFx | undefined = 'recolor' in fx ? RECOLOR_PRESETS.find((x) => x.id === fx.recolor)?.fx : { alphaModFix: fx.alphaModFix };
    if (!b) return false;
    applyBlipFx(d, b, { major: { scripts: {} }, minor: { scripts: {} }, colors });
    return true;
  },
  paintPicturePreview(ctx, it, bmp) {
    paintPicture(ctx, { t: 'image', x: it.x, y: it.y, w: it.w, h: it.h, image: THUMB_IMG, pic: it.pic as PictureLook }, bmp);
  },
  isOdt: (b) => isOdt(b),
  shapeStylePresets: () => SHAPE_STYLE_PRESETS,
  presetPatternNames: () => Object.keys(PRESET_PATTERNS),
  readStyleSheet: (xml) => readStyleSheet(xml),
  patchTableStyleXml: (xml, cond, f) => patchTableStyleXml(xml, cond as TableStyleCond, f as TableCondFormat),
  retitleTableStyleXml: (xml, h) => retitleTableStyleXml(xml, h),
};
