// Pure rules of the editor SHELL that the Rust path calls (wave B, W3; record core/docs/modules/uo-bindings.md "Write editor chrome
// without the TS engine (as built)"): MOVED CODE, verbatim, from the editor's own modules that are typed on the TS engine's
// model (references.ts, navigation.ts, text-layout.ts, formatting-policy.ts), with local structural types for the model
// members they read. Those modules re-export them (the TS path is unchanged). Imports nothing.

/** Nome válido na interface do Word: começa com letra, depois letras, dígitos ou
 *  `_`, até 40 caracteres (o Word trunca o resto; `_` no começo é dos ocultos). */
export function validBookmarkName(name: string): boolean {
  return name.length > 0 && name.length <= 40 && /^\p{L}[\p{L}\p{N}_]*$/u.test(name);
}

// ── navigation.ts ──

/** `TabLeader` of docx-core. */
export type TabLeader = 'dot' | 'hyphen' | 'underscore' | 'heavy' | 'middleDot';
/** The members of docx-core's `TabSpec` that `tabInfo` reads. */
export interface TabSpecLike { pos: number; val: string; leader?: TabLeader | 'none' }

/** Tabulação efetiva de um parágrafo (o que a régua mostra e o diálogo lista). */
export interface TabStopInfo {
  /** posição em twips a partir da borda esquerda do quadro do parágrafo */
  pos: number;
  align: 'left' | 'center' | 'right' | 'decimal' | 'bar';
  leader?: TabLeader;
}

/** Tabulação do pPr tipado → a da régua (num vira esquerda; clear não chega aqui). */
export function tabInfo(t: TabSpecLike): TabStopInfo {
  const align = t.val === 'center' || t.val === 'right' || t.val === 'decimal' || t.val === 'bar' ? t.val : 'left';
  return { pos: Math.round(t.pos), align, ...(t.leader && t.leader !== 'none' ? { leader: t.leader } : {}) };
}

/** Uma tabulação por posição (a última vence), em ordem. */
export function dedupeTabs(tabs: readonly TabStopInfo[]): TabStopInfo[] {
  const m = new Map<number, TabStopInfo>();
  for (const t of tabs) m.set(Math.round(t.pos), { ...t, pos: Math.round(t.pos) });
  return [...m.values()].sort((a, b) => a.pos - b.pos);
}

// ── text-layout.ts ──

/** `LineNumbering` of docx-core (`w:lnNumType`). */
export interface LineNumbering { countBy?: number; start?: number; distance?: number; restart?: 'newSection' | 'continuous' }

/** Item do menu Números de Linha (Nenhum, Contínuo, Reiniciar a Cada Página/Seção). */
export type LineNumberMode = 'none' | 'continuous' | 'page' | 'section';

/** Numeração de linhas da seção, como o diálogo a mostra. */
export interface LineNumberingInfo {
  mode: LineNumberMode;
  /** "Iniciar em" (o 1º número) */
  startAt: number;
  /** "Contar por" */
  countBy: number;
  /** "Do texto" em twips; 0 = Automático */
  distanceTwips: number;
}

/** A numeração está ligada? (sem countBy, ou 0, o Word não numera — oráculo lnnum3) */
export const lineNumberingOn = (ln: LineNumbering | undefined): ln is LineNumbering => !!ln && (ln.countBy ?? 0) >= 1;

export function lineNumberingInfo(sp: { lnNumType?: LineNumbering }): LineNumberingInfo {
  const ln = sp.lnNumType;
  const on = lineNumberingOn(ln);
  return {
    mode: !on ? 'none' : ln.restart === 'continuous' ? 'continuous' : ln.restart === 'newSection' ? 'section' : 'page',
    startAt: (ln?.start ?? 0) + 1,
    countBy: on ? ln.countBy! : 1,
    distanceTwips: ln?.distance ?? 0,
  };
}

// ── formatting-policy.ts ──

/** Chave de comparação de um estilo: minúsculas, sem espaços/hífens/sublinhados ("heading 1" = "Heading1"). */
export function styleKey(nameOrId: string): string {
  return nameOrId.toLowerCase().replace(/[\s_-]+/g, '');
}
