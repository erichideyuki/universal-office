// src/shell-rules.ts
function validBookmarkName(name) {
  return name.length > 0 && name.length <= 40 && /^\p{L}[\p{L}\p{N}_]*$/u.test(name);
}
function tabInfo(t) {
  const align = t.val === "center" || t.val === "right" || t.val === "decimal" || t.val === "bar" ? t.val : "left";
  return { pos: Math.round(t.pos), align, ...t.leader && t.leader !== "none" ? { leader: t.leader } : {} };
}
function dedupeTabs(tabs) {
  const m = /* @__PURE__ */ new Map();
  for (const t of tabs) m.set(Math.round(t.pos), { ...t, pos: Math.round(t.pos) });
  return [...m.values()].sort((a, b) => a.pos - b.pos);
}
var lineNumberingOn = (ln) => !!ln && (ln.countBy ?? 0) >= 1;
function lineNumberingInfo(sp) {
  const ln = sp.lnNumType;
  const on = lineNumberingOn(ln);
  return {
    mode: !on ? "none" : ln.restart === "continuous" ? "continuous" : ln.restart === "newSection" ? "section" : "page",
    startAt: (ln?.start ?? 0) + 1,
    countBy: on ? ln.countBy : 1,
    distanceTwips: ln?.distance ?? 0
  };
}
function styleKey(nameOrId) {
  return nameOrId.toLowerCase().replace(/[\s_-]+/g, "");
}

// src/shell-pure.ts
var WATERMARK_TEXTS = {
  en: ["ASAP", "CONFIDENTIAL", "COPY", "DO NOT COPY", "DRAFT", "ORIGINAL", "PERSONAL", "SAMPLE", "TOP SECRET", "URGENT"],
  pt: ["ASAP", "CONFIDENCIAL", "C\xD3PIA", "EXEMPLO", "N\xC3O COPIAR", "ORIGINAL", "PESSOAL", "RASCUNHO", "ULTRASSECRETO", "URGENTE"],
  es: ["ALTO SECRETO", "ASAP", "BORRADOR", "CONFIDENCIAL", "COPIA", "MUESTRA", "NO COPIAR", "ORIGINAL", "PERSONAL", "URGENTE"]
};
var FORMULA_FUNCTIONS = ["ABS", "AND", "AVERAGE", "COUNT", "DEFINED", "FALSE", "IF", "INT", "MAX", "MIN", "MOD", "NOT", "OR", "PRODUCT", "ROUND", "SIGN", "SUM", "TRUE"];
var WORD_PATTERNS = [
  { prst: "pct5", title: { pt: " 5%", en: "5%", es: "5%" } },
  { prst: "pct10", title: { pt: " 10%", en: "10%", es: "10%" } },
  { prst: "pct20", title: { pt: " 20%", en: "20%", es: "20%" } },
  { prst: "pct25", title: { pt: " 25%", en: "25%", es: "25%" } },
  { prst: "pct30", title: { pt: " 30%", en: "30%", es: "30%" } },
  { prst: "pct40", title: { pt: " 40%", en: "40%", es: "40%" } },
  { prst: "pct50", title: { pt: " 50%", en: "50%", es: "50%" } },
  { prst: "pct60", title: { pt: " 60%", en: "60%", es: "60%" } },
  { prst: "pct70", title: { pt: " 70%", en: "70%", es: "70%" } },
  { prst: "pct75", title: { pt: " 75%", en: "75%", es: "75%" } },
  { prst: "pct80", title: { pt: " 80%", en: "80%", es: "80%" } },
  { prst: "pct90", title: { pt: " 90%", en: "90%", es: "90%" } },
  { prst: "dkHorz", title: { pt: " Escuras", en: "Dark horizontal", es: "Horizontal oscura" } },
  { prst: "dkVert", title: { pt: " escura", en: "Dark vertical", es: "Vertical oscura" } },
  { prst: "dkDnDiag", title: { pt: " Escuras para baixo", en: "Dark downward diagonal", es: "Diagonal hacia abajo oscura" } },
  { prst: "dkUpDiag", title: { pt: " Escuras para cima", en: "Dark upward diagonal", es: "Diagonal hacia arriba oscura" } },
  { prst: "smCheck", title: { pt: "Quadriculado pequeno", en: "Small checker board", es: "Damero peque\xF1o" } },
  { prst: "trellis", title: { pt: "Treli\xE7a", en: "Trellis", es: "Enrejado" } },
  { prst: "ltHorz", title: { pt: " Claras", en: "Light horizontal", es: "Horizontal clara" } },
  { prst: "ltVert", title: { pt: " clara", en: "Light vertical", es: "Vertical clara" } },
  { prst: "ltDnDiag", title: { pt: " Claras para baixo", en: "Light downward diagonal", es: "Diagonal hacia abajo clara" } },
  { prst: "ltUpDiag", title: { pt: " Claras para cima", en: "Light upward diagonal", es: "Diagonal hacia arriba clara" } },
  { prst: "smGrid", title: { pt: "Grade fechada", en: "Small grid", es: "Cuadr\xEDcula peque\xF1a" } },
  { prst: "dotDmnd", title: { pt: "Losango pontilhado", en: "Dotted diamond", es: "Diamante punteado" } },
  { prst: "wdDnDiag", title: { pt: " Largas para baixo", en: "Wide downward diagonal", es: "Diagonal ancha hacia abajo" } },
  { prst: "wdUpDiag", title: { pt: " Largas para cima", en: "Wide upward diagonal", es: "Diagonal ancha hacia arriba" } },
  { prst: "dashUpDiag", title: { pt: " Barras", en: "Dashed upward diagonal", es: "Diagonal discontinua hacia arriba" } },
  { prst: "dashDnDiag", title: { pt: " Barras invertidas", en: "Dashed downward diagonal", es: "Diagonal discontinua hacia abajo" } },
  { prst: "narVert", title: { pt: " estreita", en: "Narrow vertical", es: "Vertical estrecha" } },
  { prst: "narHorz", title: { pt: " Estreitas", en: "Narrow horizontal", es: "Horizontal estrecha" } },
  { prst: "dashVert", title: { pt: " alternando linhas verticais", en: "Dashed vertical", es: "Vertical discontinua" } },
  { prst: "dashHorz", title: { pt: " alternando linhas horizontais", en: "Dashed horizontal", es: "Horizontal discontinua" } },
  { prst: "lgConfetti", title: { pt: "Confetes grandes", en: "Large confetti", es: "Confeti grande" } },
  { prst: "lgGrid", title: { pt: "Grade aberta", en: "Large grid", es: "Cuadr\xEDcula grande" } },
  { prst: "horzBrick", title: { pt: "Tijolo na horizontal", en: "Horizontal brick", es: "Ladrillo horizontal" } },
  { prst: "lgCheck", title: { pt: "Quadriculado grande", en: "Large checker board", es: "Damero grande" } },
  { prst: "smConfetti", title: { pt: "Confetes pequenos", en: "Small confetti", es: "Confeti peque\xF1o" } },
  { prst: "zigZag", title: { pt: "Ziguezague", en: "Zig zag", es: "Zigzag" } },
  { prst: "solidDmnd", title: { pt: "Losango s\xF3lido", en: "Solid diamond", es: "Diamante s\xF3lido" } },
  { prst: "diagBrick", title: { pt: "Tijolo na diagonal", en: "Diagonal brick", es: "Ladrillo diagonal" } },
  { prst: "openDmnd", title: { pt: "Contorno de losango", en: "Outlined diamond", es: "Diamante con contorno" } },
  { prst: "plaid", title: { pt: "Xadrez", en: "Plaid", es: "Tart\xE1n" } },
  { prst: "sphere", title: { pt: "Esfera", en: "Sphere", es: "Esfera" } },
  { prst: "weave", title: { pt: "Tran\xE7a", en: "Weave", es: "Trama" } },
  { prst: "dotGrid", title: { pt: "Grade pontilhada", en: "Dotted grid", es: "Cuadr\xEDcula de puntos" } },
  { prst: "divot", title: { pt: "Malha", en: "Divot", es: "Malla" } },
  { prst: "shingle", title: { pt: "Telhas", en: "Shingle", es: "Tejas" } },
  { prst: "wave", title: { pt: "Ondulado", en: "Wave", es: "Onda" } }
];
var DEFAULT_WRAP_POLYGON = [[0, 0], [0, 21300], [21375, 21300], [21375, 0], [0, 0]];
var TABLE_STYLE_CONDS = ["wholeTable", "firstRow", "lastRow", "firstCol", "lastCol", "band1Horz", "band2Horz", "band1Vert", "band2Vert", "nwCell", "neCell", "swCell", "seCell"];
var escAttr = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function newTableStyleXml(o) {
  return `<w:style w:type="table" w:customStyle="1" w:styleId="${escAttr(o.id)}"><w:name w:val="${escAttr(o.name)}"/>` + (o.basedOn ? `<w:basedOn w:val="${escAttr(o.basedOn)}"/>` : "") + '<w:uiPriority w:val="99"/></w:style>';
}
var LANG_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
function isLanguageTag(value) {
  return !!value && LANG_TAG.test(value);
}
var COLUMN_SPACE_DEFAULT = 708;
var COLUMN_MIN_WIDTH = 720;
var contentWidth = (sp) => sp.pageWidthTwips - sp.marginLeftTwips - sp.marginRightTwips;
var maxColumns = (sp) => Math.max(1, Math.floor(contentWidth(sp) / COLUMN_MIN_WIDTH));
function presetWidths(sp, preset) {
  const space = sp.cols?.spaceTwips ?? COLUMN_SPACE_DEFAULT;
  const W = contentWidth(sp);
  const narrow = Math.round((W - 2 * space) / 3);
  const wide = W - narrow - space;
  const ws = preset === "left" ? [narrow, wide] : [wide, narrow];
  return ws.map((w) => ({ widthTwips: w, spaceTwips: space }));
}
function columnsPresetOf(sp) {
  const c = sp.cols;
  if (!c || c.count < 2) return "one";
  if (!c.widths) return c.count === 2 ? "two" : c.count === 3 ? "three" : null;
  if (c.count !== 2) return null;
  for (const p of ["left", "right"]) {
    const ref = presetWidths(sp, p);
    if (ref.every((w, i) => Math.abs(w.widthTwips - c.widths[i].widthTwips) <= 20)) return p;
  }
  return null;
}
function columnWidths(sp) {
  const c = sp.cols;
  const W = contentWidth(sp);
  if (!c || c.count < 2) return [{ widthTwips: W, spaceTwips: 0 }];
  if (c.widths) return c.widths.map((w2) => ({ ...w2 }));
  const w = Math.round((W - c.spaceTwips * (c.count - 1)) / c.count);
  return Array.from({ length: c.count }, (_, i) => ({ widthTwips: w, spaceTwips: i < c.count - 1 ? c.spaceTwips : 0 }));
}

export {
  validBookmarkName,
  tabInfo,
  dedupeTabs,
  lineNumberingInfo,
  styleKey,
  WATERMARK_TEXTS,
  FORMULA_FUNCTIONS,
  WORD_PATTERNS,
  DEFAULT_WRAP_POLYGON,
  TABLE_STYLE_CONDS,
  newTableStyleXml,
  isLanguageTag,
  COLUMN_SPACE_DEFAULT,
  contentWidth,
  maxColumns,
  columnsPresetOf,
  columnWidths
};
