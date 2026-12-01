// Embedding fonts in the document: since 0.10 the plan and the writing are in the Rust engine (uo-fonts); this module keeps
// only the settings and the measured lists that the font embedding dialog (shared/ui) and the components use. Rules measured
// in the reference programs of this machine:
//  - Word: "não incorporar fontes comuns do sistema" (padrão ligado) deixa de
//    fora SÓ Arial, Times New Roman e Courier New — Calibri, Cambria, Segoe UI,
//    Aptos (nuvem do Office) entram; incorpora as VARIANTES usadas; padrão:
//    todos os caracteres (SaveSubsetFonts = false).
//  - PowerPoint: nunca incorpora Arial, Times New Roman, Courier New, Calibri e
//    Aptos; incorpora as 4 variantes da família; padrão: só os caracteres
//    usados (saveSubsetFonts="1").
//  - Excel: o formato não tem fontes incorporadas (o app nem oferece a opção).
export type EmbeddingApp = 'write' | 'slides';

export interface FontEmbeddingSettings {
  /** Incorporar as fontes no arquivo. */
  embed: boolean;
  /** Só os caracteres usados (arquivo menor; editar com outros caracteres
   *  em outra máquina cai na substituta). */
  subset: boolean;
  /** Não incorporar as fontes comuns do sistema (Word: Arial, Times New
   *  Roman, Courier New). No Slides a lista do PowerPoint vale sempre. */
  skipCommonFonts: boolean;
}

/** Padrões de cada programa (a opção em si começa desligada, como no Office). */
export const DEFAULT_EMBEDDING: Readonly<Record<EmbeddingApp, FontEmbeddingSettings>> = {
  write: { embed: false, subset: false, skipCommonFonts: true },
  slides: { embed: false, subset: true, skipCommonFonts: true },
};

/** Fontes que cada programa não incorpora (medido). */
export const COMMON_FONTS: Readonly<Record<EmbeddingApp, readonly string[]>> = {
  write: ['Arial', 'Times New Roman', 'Courier New'],
  slides: ['Arial', 'Times New Roman', 'Courier New', 'Calibri', 'Aptos'],
};

export type EmbeddingSkipReason =
  /** fonte comum do sistema (regra do programa) */
  | 'common'
  /** a licença da fonte não permite incorporar */
  | 'license'
  /** sem o ARQUIVO da fonte (não instalada, ou o navegador não dá os bytes) */
  | 'unavailable'
  /** já está incorporada no arquivo (mantida como veio) */
  | 'already-embedded';
