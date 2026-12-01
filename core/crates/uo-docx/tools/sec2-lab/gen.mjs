// SEC2 lab: one small .docx per sanitizer finding (S1-S5, S7, S8), to see what Word does with each.
// Nothing here runs code: the hyperlink targets are inert (alert/void), the fields are inert (QUOTE, MACROBUTTON NoMacro).
import fs from 'node:fs';
import path from 'node:path';
import { zip } from '../../../../../write/tools/hyphen-lab/zip.mjs';

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const HL = `${R}/hyperlink`;
const ns = `xmlns:w="${W}" xmlns:r="${R}" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"`;
const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
const ct = (extra = '') => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${extra}</Types>`;
const rels = (list) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PR}">${list}</Relationships>`;
const pkgRels = (extra = '') => rels(`<Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/>${extra}`);
const doc = (body, decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>') => `${decl}<w:document ${ns}><w:body>${body}${sect}</w:body></w:document>`;
const p = (inner) => `<w:p>${inner}</w:p>`;
const r = (t) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

function write(name, files) {
  fs.writeFileSync(path.join(out, `${name}.docx`), zip(files));
}

// S1: hyperlink relationships whose target is javascript:, internal (no TargetMode) and external
const s1 = (mode) => ({
  '[Content_Types].xml': ct(),
  '_rels/.rels': pkgRels(),
  'word/document.xml': doc(p(`<w:hyperlink r:id="rId90">${r('js link')}</w:hyperlink>`) + p(`<w:hyperlink r:id="rId93">${r('file link')}</w:hyperlink>`) + p(`<w:hyperlink r:id="rId94">${r('custom scheme')}</w:hyperlink>`) + p(`<w:hyperlink r:id="rId95">${r('https link')}</w:hyperlink>`)),
  'word/_rels/document.xml.rels': rels(
    `<Relationship Id="rId90" Type="${HL}" Target="javascript:void(0)"${mode}/>` +
    `<Relationship Id="rId93" Type="${HL}" Target="file:///C:/Windows/win.ini"${mode}/>` +
    `<Relationship Id="rId94" Type="${HL}" Target="uo-lab-scheme:x"${mode}/>` +
    `<Relationship Id="rId95" Type="${HL}" Target="https://example.com/"${mode}/>`),
});
write('s1-internal', s1(''));
write('s1-external', s1(' TargetMode="External"'));

// S2: package-level relationships (an external hyperlink and an external relationship of an unknown type)
write('s2-package', {
  '[Content_Types].xml': ct(),
  '_rels/.rels': pkgRels(`<Relationship Id="rId91" Type="${HL}" Target="javascript:void(0)" TargetMode="External"/><Relationship Id="rId96" Type="http://example.com/uo-lab/unknown" Target="https://example.com/x" TargetMode="External"/><Relationship Id="rId97" Type="${HL}" Target="javascript:void(1)"/>`),
  'word/document.xml': doc(p(r('package rels'))),
});

// S3: VML shapes with href (inline in a pict; one with o:href too)
write('s3-vml', {
  '[Content_Types].xml': ct(),
  '_rels/.rels': pkgRels(),
  'word/document.xml': doc(
    p(`<w:r><w:pict><v:rect id="s1" href="javascript:void(0)" style="width:20pt;height:20pt" fillcolor="red"/></w:pict></w:r>`) +
    p(`<w:r><w:pict><v:rect id="s2" href="https://example.com/vml" style="width:20pt;height:20pt" fillcolor="blue"/></w:pict></w:r>`) +
    p(`<w:r><w:pict><v:rect id="s3" o:href="javascript:void(2)" style="width:20pt;height:20pt" fillcolor="green"/></w:pict></w:r>`)),
});

// S4: glossary part with an OLE object element and an active-looking field (inert instruction)
const GL = `${R}/glossaryDocument`;
write('s4-glossary', {
  '[Content_Types].xml': ct('<Override PartName="/word/glossary/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.glossary+xml"/>'),
  '_rels/.rels': pkgRels(),
  'word/document.xml': doc(p(r('glossary host'))),
  'word/_rels/document.xml.rels': rels(`<Relationship Id="rId92" Type="${GL}" Target="glossary/document.xml"/>`),
  'word/glossary/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:glossaryDocument ${ns}><w:docParts><w:docPart><w:docPartPr><w:name w:val="UoLabPart"/><w:category><w:name w:val="General"/><w:gallery w:val="autoTxt"/></w:category><w:behaviors><w:behavior w:val="content"/></w:behaviors><w:guid w:val="{11111111-2222-3333-4444-555555555555}"/></w:docPartPr><w:docPartBody><w:p><w:r><w:object/></w:r><w:fldSimple w:instr=" MACROBUTTON NoMacro glossaryfield "><w:r><w:t>glossaryfield</w:t></w:r></w:fldSimple><w:hyperlink r:id="rId1"><w:r><w:t>gl link</w:t></w:r></w:hyperlink></w:p></w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>`,
  'word/glossary/_rels/document.xml.rels': rels(`<Relationship Id="rId1" Type="${HL}" Target="javascript:void(3)" TargetMode="External"/>`),
});

// S5: unterminated complex field (begin + instr, no separate/end), then text; and one with separate but no end
write('s5-openfield', {
  '[Content_Types].xml': ct(),
  '_rels/.rels': pkgRels(),
  'word/document.xml': doc(
    p(`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> QUOTE "open-quote" </w:instrText></w:r>${r('after begin')}`) +
    p(r('second paragraph')) +
    p(`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> MACROBUTTON NoMacro sep </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r('cached result')}`) +
    p(r('last paragraph'))),
});

// S7: big flat structures (runs in one paragraph; paragraphs) to time Word's open
for (const n of [10000, 100000]) {
  let runs = '';
  for (let i = 0; i < n; i++) runs += `<w:r><w:rPr><w:b w:val="${i % 2}"/></w:rPr><w:t>a</w:t></w:r>`;
  write(`s7-runs-${n}`, { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(), 'word/document.xml': doc(p(runs)) });
}

// S8: a part declared windows-1252 with Latin-1 bytes (é = 0xE9, € = 0x80 in 1252), and one declared ISO-8859-1
const latin = (decl) => {
  const head = Buffer.from(doc(p(r('XX')), decl).split('XX')[0], 'latin1');
  const tail = Buffer.from(doc(p(r('XX')), decl).split('XX')[1], 'latin1');
  return Buffer.concat([head, Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x80, 0x20, 0x9c]), tail]);
};
write('s8-1252', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(), 'word/document.xml': latin('<?xml version="1.0" encoding="windows-1252" standalone="yes"?>') });
write('s8-8859', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(), 'word/document.xml': latin('<?xml version="1.0" encoding="ISO-8859-1" standalone="yes"?>') });
// control: the same bytes declared UTF-8 (invalid UTF-8)
write('s8-utf8-invalid', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(), 'word/document.xml': latin('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>') });
// control: a valid document
write('ok', { '[Content_Types].xml': ct(), '_rels/.rels': pkgRels(), 'word/document.xml': doc(p(r('ok'))) });
console.log(fs.readdirSync(out).join('\n'));
