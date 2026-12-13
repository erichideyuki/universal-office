// O que o <universal-slides> lê de um slide para editar (seleção, alças, testes de clique, a barra, os avisos dos
// placeholders vazios, a caixa de texto no lugar, ocultar/fundo/transição/animações): um SUBCONJUNTO do modelo do slide,
// com os nomes de campo do modelo TS da 0.9. O elemento o lê da sessão de edição do motor (`QueryOp` `slide`,
// `core/crates/uo-wasm/src/slides_edit/read.rs`). Registros: core/docs/modules/uo-bindings.md "Slides without the TS model (as built)",
// "Slides Rust-only (as built)".
import type { EdSlide as WireSlide } from '@universal-office/slides-editor-engine';

export interface EdRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** pontos */
  sz?: number;
  font?: string;
  color?: string;
  hyperlink?: string;
}

export interface EdParagraph {
  runs: EdRun[];
  align?: string;
  endSz?: number;
  bullet?: boolean;
  bulletAutoNum?: string;
  /** `a:pPr rtl` (front D): a right-to-left paragraph */
  rtl?: boolean;
}

export interface EdTextBody {
  paragraphs: EdParagraph[];
  anchor?: string;
  fontScale?: number;
}

export interface EdShape {
  id: string;
  name: string;
  inherited?: boolean;
  isTextBox?: boolean;
  /** só a presença conta (vídeo/áudio, imagem, tabela, gráfico) */
  media?: unknown;
  image?: unknown;
  table?: unknown;
  chartXml?: string;
  phType?: string;
  phIdx?: string;
  geom?: string;
  dgmId?: string;
  dgmTextOf?: string;
  groupIds?: string[];
  /** EMU; `rot` em 1/60000 grau */
  xfrm?: { x: number; y: number; cx: number; cy: number; rot?: number };
  txBody?: EdTextBody;
  /** oculta (`cNvPr hidden`, Painel de Seleção do app): não é pintada nem selecionada pelo clique */
  hidden?: boolean;
}

export interface EdEffect {
  nodeType?: string;
  presetClass: string;
  presetId: number;
  durMs: number;
  startMs: number;
  target?: { spid: string };
}

export interface EdTiming {
  hidden: boolean;
  transition?: { type: string; attrs: Record<string, string>; durMs: number; advTmMs?: number; advClick: boolean };
  steps: { auto: boolean; effects: EdEffect[] }[];
}

export interface EdSlide {
  shapes: EdShape[];
  bg?: { type: string; color?: string };
  timing?: EdTiming;
}

/** O slide como o Rust o lê, nos nomes do modelo TS (null = não há esse slide). */
export function slideFromWire(s: WireSlide): EdSlide | null {
  if (!s.exists) return null;
  const shapes: EdShape[] = s.shapes.map((w) => {
    const sh: EdShape = { id: w.id, name: w.name };
    if (w.inherited) sh.inherited = true;
    if (w.hidden) sh.hidden = true;
    if (w.textBox) sh.isTextBox = true;
    if (w.media) sh.media = true;
    if (w.image) sh.image = true;
    if (w.table) sh.table = true;
    if (w.chart) sh.chartXml = 'chart';
    if (w.phType !== undefined) sh.phType = w.phType;
    if (w.phIdx !== undefined) sh.phIdx = w.phIdx;
    if (w.geom !== undefined) sh.geom = w.geom;
    if (w.dgmId !== undefined) sh.dgmId = w.dgmId;
    if (w.dgmTextOf !== undefined) sh.dgmTextOf = w.dgmTextOf;
    if (w.groupIds.length) sh.groupIds = w.groupIds;
    if (w.xfrm) sh.xfrm = { x: w.xfrm.x, y: w.xfrm.y, cx: w.xfrm.cx, cy: w.xfrm.cy, ...(w.xfrm.rot !== undefined ? { rot: w.xfrm.rot } : {}) };
    if (w.body) {
      const b = w.body;
      sh.txBody = {
        paragraphs: b.paragraphs.map((p) => {
          const para: EdParagraph = {
            runs: p.runs.map((r) => {
              const run: EdRun = { text: r.text };
              if (r.bold) run.bold = true;
              if (r.italic) run.italic = true;
              if (r.underline) run.underline = true;
              if (r.strike) run.strike = true;
              if (r.sz !== undefined) run.sz = r.sz;
              if (r.font !== undefined) run.font = r.font;
              if (r.color !== undefined) run.color = r.color;
              if (r.hyperlink !== undefined) run.hyperlink = r.hyperlink;
              return run;
            }),
          };
          if (p.align !== undefined) para.align = p.align;
          if (p.endSz !== undefined) para.endSz = p.endSz;
          if (p.bullet) para.bullet = true;
          if (p.bulletAutoNum !== undefined) para.bulletAutoNum = p.bulletAutoNum;
          if (p.rtl) para.rtl = true;
          return para;
        }),
      };
      if (b.anchor !== undefined) sh.txBody.anchor = b.anchor;
      if (b.fontScale !== undefined) sh.txBody.fontScale = b.fontScale;
    }
    return sh;
  });
  const out: EdSlide = { shapes };
  if (s.bgColor !== undefined) out.bg = { type: 'solid', color: s.bgColor };
  const t = s.transition;
  out.timing = {
    hidden: !!s.hidden,
    steps: s.steps.map((st) => ({
      auto: !!st.auto,
      effects: st.effects.map((e) => ({
        presetClass: e.presetClass, presetId: e.presetId, durMs: e.durMs, startMs: e.startMs,
        ...(e.nodeType !== undefined ? { nodeType: e.nodeType } : {}), ...(e.spid !== undefined ? { target: { spid: e.spid } } : {}),
      })),
    })),
    ...(t ? {
      transition: {
        type: t.kind, attrs: t.dir !== undefined ? { dir: t.dir } : {}, durMs: t.durMs, advClick: !!t.advClick,
        ...(t.advTmMs !== undefined ? { advTmMs: t.advTmMs } : {}),
      },
    } : {}),
  };
  return out;
}
