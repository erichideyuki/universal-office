// Nosso PDF de um .docx num modo de exibição de revisões (para comparar com o
// PDF "com marcação" do Word de revisions-render.ps1):
//   node write/tools/revisions-oracle/render-ours.mjs <entrada.docx> <saída.pdf> [all|simple|final|original]
import { readFileSync, writeFileSync } from 'node:fs';
import { createNodeFontProvider } from '../corpus-lab/node-fonts.mjs';
import { frozenUrl } from '../../../tools/lib/frozen-ts.mjs';

const core = await import(frozenUrl('write/packages/docx-core/dist/index.js'));
const eng = await import(frozenUrl('write/packages/docx-layout/dist/index.js'));
const [input, output, mode = 'all'] = process.argv.slice(2);
if (!input || !output) { console.error('uso: render-ours.mjs <entrada.docx> <saída.pdf> [modo]'); process.exit(1); }
const provider = await createNodeFontProvider({ missing: [] });
const full = core.readFullDocument(core.DocxPackage.load(new Uint8Array(readFileSync(input))));
const res = eng.layoutDocument(full, provider, { revisions: { mode } });
writeFileSync(output, eng.renderPdf(res));
console.log(`${res.pages.length} página(s)`);
