// The open script substitutes of the Slides and Sheet PDFs in the browser (record core/docs/modules/uo-pdf.md "Script
// substitutes in the Slides and Sheet PDFs"). The exporters run in the engine with the fonts given as bytes; after a run they
// list the families they asked for and lacked (`wanted()`: PowerPoint's or Excel's fallback of a script, then its open
// substitute). `PdfScriptFonts.more` answers that list with the faces to add before the export runs again: the bundled script
// substitutes (Noto Sans Arabic…, from the fonts base), and for a sliced CJK substitute (Noto Sans JP…) first the slice table
// (`cjk-slices.bin`, so the engine asks for the slice of each character) and then the slices it asks for ("Noto Sans JP#12"),
// as the Write engine does. Only open script substitutes are fetched; the document's own families stay the caller's.
import { BUNDLED, CJK_SLICED, isScriptSubstituteFamily, parseSliceFamily } from './catalog.js';
import type { FontResolver } from './resolver.js';

/** A family an export asked for and lacked (bold: the bold variant was asked for). */
export interface WantedFace { family: string; bold: boolean }

/** A face to add to the export: `family` is the name the engine asks for (`name` too, for the Sheet export's PDF font name). */
export interface PdfScriptFace { bytes: Uint8Array; family: string; name: string; bold?: boolean }

/** The faces of one export (a new one per export: it remembers what it already gave). */
export class PdfScriptFonts {
  private tried = new Set<string>();
  private tableGiven = false;

  constructor(private readonly resolver: FontResolver) {}

  /**
   * What to add for `wanted` before the export runs again: faces of the open script substitutes it lacked and, the first time a
   * sliced CJK family is wanted, the slice table. null: nothing new (the export is final).
   */
  async more(wanted: readonly WantedFace[]): Promise<{ fonts: PdfScriptFace[]; cjkSlices?: Uint8Array } | null> {
    const fonts: PdfScriptFace[] = [];
    let cjkSlices: Uint8Array | undefined;
    for (const w of wanted) {
      const key = `${w.family.toLowerCase()}|${w.bold ? 1 : 0}`;
      if (this.tried.has(key) || !isScriptSubstituteFamily(w.family)) continue;
      this.tried.add(key);
      const slice = parseSliceFamily(w.family);
      if (!slice && CJK_SLICED[w.family.toLowerCase()]) {
        // a sliced family as a whole: the engine asks for its slices once it has the table
        if (this.tableGiven) continue;
        this.tableGiven = true;
        cjkSlices = await this.resolver.cjkSliceTable().catch(() => undefined);
        continue;
      }
      const face = slice ? await this.sliceFace(w) : await this.bundledFace(w);
      if (face) fonts.push(face);
    }
    return fonts.length || cjkSlices ? { fonts, ...(cjkSlices ? { cjkSlices } : {}) } : null;
  }

  /** One slice's 400 (regular) or 700 (bold) file. */
  private async sliceFace(w: WantedFace): Promise<PdfScriptFace | undefined> {
    const [r] = await this.resolver.resolve([w.family]).catch(() => [undefined]);
    if (!r || r.source !== 'bundled') return undefined;
    const bytes = w.bold ? await this.resolver.loadFace(r, 'bold').catch(() => undefined) : r.faces.regular;
    return bytes ? { bytes, family: w.family, name: w.family, ...(w.bold ? { bold: true } : {}) } : undefined;
  }

  /** A bundled script substitute; a family without a bold face gives its regular one for the bold (once). */
  private async bundledFace(w: WantedFace): Promise<PdfScriptFace | undefined> {
    const b = BUNDLED[w.family.toLowerCase()];
    if (!b) return undefined;
    const faces: Partial<Record<string, Uint8Array>> = await this.resolver
      .bundledFaces(b.family, w.bold ? ['regular', 'bold'] : ['regular'])
      .catch(() => ({}));
    const bold = w.bold ? faces.bold : undefined;
    const bytes = bold ?? faces.regular;
    const given = `${b.file}|${bold ? 'bold' : 'regular'}`;
    if (!bytes || this.given.has(given)) return undefined;
    this.given.add(given);
    return { bytes, family: b.family, name: b.family, ...(bold ? { bold: true } : {}) };
  }

  /** The bundled files given (`file|variant`). */
  private given = new Set<string>();
}
