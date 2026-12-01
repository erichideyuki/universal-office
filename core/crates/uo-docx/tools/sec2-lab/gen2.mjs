// SEC2 lab, round 2: the cases Word refused, one relationship per document; a clean glossary.
import fs from 'node:fs';
import path from 'node:path';
import { zip } from '../../../../../write/tools/hyphen-lab/zip.mjs';
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const HL = `${R}/hyperlink`;
const ns = `xmlns:w="${W}" xmlns:r="${R}"`;
const ct = (extra = '') => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${extra}</Types>`;
const rels = (l) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PR}">${l}</Relationships>`;
const pkgRels = (x = '') => rels(`<Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/>${x}`);
const doc = (body) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body}<w:sectPr/></w:body></w:document>`;
const w = (name, files) => fs.writeFileSync(path.join(out, `${name}.docx`), zip(files));
const link = (id) => `<w:p><w:hyperlink r:id="${id}"><w:r><w:t>link</w:t></w:r></w:hyperlink></w:p>`;
for (const [n, t] of [['js', 'javascript:void(0)'], ['https', 'https://example.com/'], ['file', 'file:///C:/Windows/win.ini'], ['custom', 'uo-lab-scheme:x'], ['relative', 'other.xml']]) {
  w(`s1i-${n}`, { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(), 'word/document.xml': doc(link('rId90')), 'word/_rels/document.xml.rels': rels(`<Relationship Id="rId90" Type="${HL}" Target="${t}"/>`) });
}
w('s2-ext-js', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(`<Relationship Id="rId91" Type="${HL}" Target="javascript:void(0)" TargetMode="External"/>`), 'word/document.xml': doc('<w:p/>') });
w('s2-ext-unknown', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(`<Relationship Id="rId96" Type="http://example.com/uo-lab/unknown" Target="https://example.com/x" TargetMode="External"/>`), 'word/document.xml': doc('<w:p/>') });
w('s2-int-js', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(`<Relationship Id="rId97" Type="${HL}" Target="javascript:void(1)"/>`), 'word/document.xml': doc('<w:p/>') });
const GL = `${R}/glossaryDocument`;
w('s4b-glossary', {
  '[Content_Types].xml': ct('<Override PartName="/word/glossary/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.glossary+xml"/>'),
  '_rels/.rels': pkgRels(), 'word/document.xml': doc('<w:p><w:r><w:t>host</w:t></w:r></w:p>'),
  'word/_rels/document.xml.rels': rels(`<Relationship Id="rId92" Type="${GL}" Target="glossary/document.xml"/>`),
  'word/glossary/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:glossaryDocument ${ns}><w:docParts><w:docPart><w:docPartPr><w:name w:val="UoLabPart"/><w:style w:val="Normal"/><w:category><w:name w:val="Geral"/><w:gallery w:val="docParts"/></w:category><w:behaviors><w:behavior w:val="content"/></w:behaviors><w:guid w:val="{11111111-2222-3333-4444-555555555555}"/></w:docPartPr><w:docPartBody><w:p><w:fldSimple w:instr=" MACROBUTTON NoMacro glossaryfield "><w:r><w:t>glossaryfield</w:t></w:r></w:fldSimple><w:hyperlink r:id="rId1"><w:r><w:t>gl link</w:t></w:r></w:hyperlink></w:p></w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>`,
  'word/glossary/_rels/document.xml.rels': rels(`<Relationship Id="rId1" Type="${HL}" Target="javascript:void(3)" TargetMode="External"/>`),
});
console.log(fs.readdirSync(out).join(' '));
