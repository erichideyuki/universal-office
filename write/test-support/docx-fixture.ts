// A minimal .docx for the Write package tests, written by hand (record core/docs/modules/uo-bindings.md "Write Rust-only (as
// built)"): the tests built their documents with docx-core's `blankDocxPackage()`, which goes with the TS engine. The parts are
// the ones Word needs to open a document (content types, the package and document relationships, the body; styles and settings
// when given); everything else is the engine's defaults, as for a document without those parts.
import { strToU8, zipSync } from 'fflate';

export const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

const CT = (styles: boolean, settings: boolean): string => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
  + '<Default Extension="xml" ContentType="application/xml"/>'
  + '<Default Extension="png" ContentType="image/png"/>'
  + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
  + (styles ? '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' : '')
  + (settings ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' : '')
  + '</Types>';
const RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
  + '</Relationships>';
const DOC_RELS = (styles: boolean, settings: boolean, extra = ''): string => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + (styles ? '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' : '')
  + extra
  + (settings ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : '')
  + '</Relationships>';

/** The A4 section of the tests' documents (margins of Word's pt-BR Normal template). */
export const SECT_PR = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';

/** A .docx whose body is `body` (the section appended), with `styles`/`settings` parts when given (whole XML documents) and
 *  `rels`: more `<Relationship>` elements of the document part (hyperlinks…; ids other than rId1/rId2). */
export function docxOf(body: string, opts: { styles?: string; settings?: string; sectPr?: string; rels?: string } = {}): Uint8Array {
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W_NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}${opts.sectPr ?? SECT_PR}</w:body></w:document>`;
  const parts: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(CT(!!opts.styles, !!opts.settings)),
    '_rels/.rels': strToU8(RELS),
    'word/document.xml': strToU8(document),
    'word/_rels/document.xml.rels': strToU8(DOC_RELS(!!opts.styles, !!opts.settings, opts.rels)),
  };
  if (opts.styles) parts['word/styles.xml'] = strToU8(opts.styles);
  if (opts.settings) parts['word/settings.xml'] = strToU8(opts.settings);
  return zipSync(parts, { level: 6 });
}

/** The styles part of `blankPackage()` when a test sets none: the defaults and Normal. */
const MIN_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles ${W_NS}><w:docDefaults><w:rPrDefault><w:rPr>`
  + '<w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault></w:docDefaults>'
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';

/**
 * What the tests used of docx-core's `blankDocxPackage()`: parts set by hand (`setPartText`, whole XML documents) over a
 * minimal package (content types, relationships, a styles part with Normal, an empty body), zipped by `save()`.
 */
export function blankPackage(): { setPartText(name: string, text: string): void; save(): Uint8Array } {
  const parts: Record<string, string> = {
    'word/styles.xml': MIN_STYLES,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W_NS}><w:body><w:p/>${SECT_PR}</w:body></w:document>`,
  };
  return {
    setPartText: (name, text) => { parts[name] = text; },
    save: () => {
      const settings = parts['word/settings.xml'] !== undefined;
      const files: Record<string, Uint8Array> = {
        '[Content_Types].xml': strToU8(CT(true, settings)),
        '_rels/.rels': strToU8(RELS),
        'word/_rels/document.xml.rels': strToU8(DOC_RELS(true, settings)),
      };
      for (const [n, t] of Object.entries(parts)) files[n] = strToU8(t);
      return zipSync(files, { level: 6 });
    },
  };
}
