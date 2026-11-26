// Drift check of the editor's ambient declaration `slides/packages/slides/src/slides-export-engine.d.ts` against the real module
// (`./slides-export-engine.ts`): compiled with the core's strict tsc line together with that file; never imported.
import type * as Declared from '@universal-office/slides-export-engine';
import * as Real from './slides-export-engine.ts';

export const functions: Pick<typeof Declared, 'exportPresentation'> = Real;
export const types = {
  options: null as unknown as Declared.SlidesExportOptions satisfies Real.SlidesExportOptions,
  optionsBack: null as unknown as Real.SlidesExportOptions satisfies Declared.SlidesExportOptions,
  font: null as unknown as Declared.SlidesPdfFont satisfies Real.SlidesPdfFont,
  error: null as unknown as Real.SlidesExportError satisfies Declared.SlidesExportError,
};
