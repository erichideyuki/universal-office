import { describe, expect, it } from 'vitest';
import { galleryKind, hfBandLabel, hfTemplateXml, sameAsPreviousLabel } from './hf-templates.js';

// The parse of every template by the TS reader (docx-core) and the Date & Time pictures (docx-layout's formatWordDate) left with
// the TS engines (rust-only plan Step 3): the pictures' Word-measured results are a Rust test now (uo-docx tests/word_unit.rs).
const env = (lang: 'en' | 'pt' = 'pt') => {
  let n = 100;
  return { styleId: 'Cabealho', accent: '156082', lang, drawingId: () => n++ };
};

describe('modelos das galerias de cabeçalho/rodapé', () => {
  it('número de página com o campo PAGE do Word (\\* MERGEFORMAT) e o sdt da galeria', () => {
    const x = hfTemplateXml('pageBottom', 'pageXofY', env())!;
    expect(x).toContain('<w:docPartGallery w:val="Page Numbers (Bottom of Page)"/><w:docPartUnique/>');
    expect(x).toContain(' PAGE   \\* MERGEFORMAT ');
    expect(x).toContain(' NUMPAGES   \\* MERGEFORMAT ');
    expect(x).toContain('Página ');
    expect(hfTemplateXml('pageBottom', 'pageXofY', env('en'))).toContain('Page ');
    expect(hfTemplateXml('pageMargin', 'circle', env())).toContain('relativeFrom="rightMargin"');
  });

  it('três colunas por tabulação de alinhamento (segue a margem em qualquer papel)', () => {
    const x = hfTemplateXml('header', 'blank3', env())!;
    expect(x.match(/<w:ptab w:relativeTo="margin" w:alignment="(center|right)" w:leader="none"\/>/g)).toHaveLength(2);
    expect(x).toContain('[Digite aqui]');
    expect(hfTemplateXml('header', 'blank3', env('en'))).toContain('[Type here]');
  });

  it('galerias: Margens da Página no cabeçalho, Posição Atual no cursor', () => {
    expect(galleryKind('pageMargin')).toBe('header');
    expect(galleryKind('pageBottom')).toBe('footer');
    expect(galleryKind('pageCurrent')).toBeNull();
  });
});

describe('etiquetas das faixas (como o Word escreve)', () => {
  it('variante, seção e "Mesmo que o Anterior"', () => {
    expect(hfBandLabel('header', 'first', false, 1, 3, 'pt')).toBe('Cabeçalho da Primeira Página -Seção 2-');
    expect(hfBandLabel('footer', 'even', true, 0, 1, 'pt')).toBe('Rodapé de Página Par');
    expect(hfBandLabel('header', 'default', true, 0, 1, 'pt')).toBe('Cabeçalho de Página Ímpar');
    expect(hfBandLabel('header', 'default', false, 0, 1, 'pt')).toBe('Cabeçalho');
    expect(hfBandLabel('footer', 'first', false, 2, 3, 'en')).toBe('First Page Footer -Section 3-');
    expect(sameAsPreviousLabel('pt')).toBe('Mesmo que o Anterior');
    expect(sameAsPreviousLabel('en')).toBe('Same as Previous');
  });
});
