import {
  styleKey
} from "./chunk-3YUDTD4S.js";

// src/formatting-policy.ts
var TEMPLATE_DOCUMENT_POLICY = Object.freeze({
  paragraphStyles: Object.freeze(["Normal", "Heading1", "Heading2", "Heading3", "Title", "Subtitle"]),
  characterStyles: Object.freeze([]),
  lists: Object.freeze({ kinds: Object.freeze(["bullet", "decimal"]), levels: 9 }),
  character: Object.freeze(["bold", "italic", "underline", "strike", "color", "highlight", "link"]),
  font: false,
  fontSize: false,
  alignment: true,
  indentation: "steps",
  spacing: false,
  borders: false,
  shading: false,
  tabs: false,
  styleEditing: false,
  formatPainter: false,
  pageSetup: false,
  pageBackground: false,
  headersFooters: false,
  columns: true,
  pageBreaks: true,
  sectionBreaks: false,
  tables: true,
  images: true,
  imageFormatting: false,
  shapes: false
});
var FORMATTING_POLICY_PRESETS = Object.freeze({
  "template-document": TEMPLATE_DOCUMENT_POLICY
});
function resolvePolicy(p) {
  if (!p) return null;
  const styles = p.paragraphStyles ? new Set(p.paragraphStyles.map(styleKey)) : null;
  const charStyles = p.characterStyles ? new Set(p.characterStyles.map(styleKey)) : styles ? /* @__PURE__ */ new Set() : null;
  const lists = p.lists ? {
    bullet: p.lists.kinds.includes("bullet"),
    decimal: p.lists.kinds.includes("decimal"),
    levels: Math.max(1, Math.min(9, Math.floor(p.lists.levels ?? 9)))
  } : null;
  const chars = p.character ? new Set(p.character) : null;
  return {
    source: p,
    styles,
    charStyles,
    lists,
    chars,
    indentation: p.indentation ?? true,
    allows: (flag2) => p[flag2] !== false,
    char: (f) => !chars || chars.has(f)
  };
}
function styleAllowed(rp, key) {
  return !rp?.styles || rp.styles.has(key);
}
var CHAR_IDS = {
  bold: ["bold"],
  italic: ["italic"],
  underline: ["underline", "underlineMenu"],
  underlineStyles: ["underlineMenu", "underline:more", "underline:color"],
  strike: ["strike"],
  doubleStrike: ["doubleStrike"],
  superscript: ["sup"],
  subscript: ["sub"],
  color: ["color", "color:gradient"],
  highlight: ["highlight", "highlightMenu"],
  link: ["link"],
  caps: ["allCaps", "smallCaps"],
  hidden: ["hidden"],
  charSpacing: ["charSpacing"],
  textEffects: ["fx:menu", "fx:pane"]
};
var FLAG_IDS = {
  font: ["font:family", "dlg:font", "fontAccess"],
  fontSize: ["font:size", "grow", "shrink", "dlg:font"],
  alignment: ["align:left", "align:center", "align:right", "align:both"],
  spacing: [
    "spacing",
    "pspacing",
    "spacing:before",
    "spacing:after",
    "spacing:caption",
    "spaceBefore:add",
    "spaceBefore:remove",
    "spaceAfter:add",
    "spaceAfter:remove",
    "dlg:paragraph"
  ],
  borders: ["home:borders", "homeBorders", "dlg:borders", "home:hrule"],
  shading: ["shading", "shadingMenu"],
  tabs: ["dlg:tabs"],
  styleEditing: [
    "styles:pane",
    "styles:paneFoot",
    "style:inspector",
    "styleInspector",
    "style:new",
    "style:create",
    "style:modify",
    "style:modifyCurrent",
    "style:update",
    "style:updateCurrent",
    "style:rename",
    "style:delete",
    "style:togallery",
    "style:ungallery",
    "list:defineStyle"
  ],
  formatPainter: ["painter"],
  pageSetup: [
    "page",
    "margins",
    "orientation",
    "pageSize",
    "dlg:page",
    "view:ruler",
    "lineNumbers",
    "hyphenation",
    "dlg:lineNumbers",
    "dlg:hyphenation"
  ],
  pageBackground: ["background", "watermark:menu", "pageColor:menu", "dlg:pageBorders", "dlg:pageFill", "dlg:watermark"],
  headersFooters: ["hf", "hf:headerMenu", "hf:footerMenu", "hf:pgnumMenu", "hf:editHeader", "hf:editFooter", "hf-tools", "dlg:hfOptions", "dlg:alignTab"],
  columns: ["columns", "dlg:columns", "columnbreak"],
  pageBreaks: ["pagebreak", "blankPage", "columnbreak"],
  sectionBreaks: ["sectionbreak", "sectionbreak:continuous", "sectionbreak:evenPage", "sectionbreak:oddPage"],
  tables: ["table", "tableMenu", "table:menu", "table:insertDlg", "table:fromText", "table:draw", "table:excel", "table:quickMenu"],
  images: ["image"],
  imageFormatting: ["picture", "pic:menu", "image-tools", "pic:ctx:wrap", "pic:ctx:front", "pic:ctx:back"],
  shapes: ["textbox:sub", "textbox:menu", "textbox:draw", "textbox:drawVertical", "shape", "shp:menu", "shape-tools", "cover:menu"]
};
function policyHiddenIds(rp) {
  if (!rp) return [];
  const out = /* @__PURE__ */ new Set();
  const add = (ids) => {
    for (const id of ids) out.add(id);
  };
  for (const f of Object.keys(CHAR_IDS)) if (!rp.char(f)) add(CHAR_IDS[f]);
  for (const f of Object.keys(FLAG_IDS)) if (!rp.allows(f)) add(FLAG_IDS[f]);
  if (rp.indentation !== true) add(["specialIndent", "indent:left", "indent:right", "indent:caption", "list:indents", "dlg:paragraph", "view:ruler"]);
  if (rp.indentation === false) add(["indent", "outdent"]);
  if (rp.styles) {
    for (const [id, key] of [["style:normal", "normal"], ["style:h1", "heading1"], ["style:h2", "heading2"], ["style:h3", "heading3"]]) {
      if (!rp.styles.has(key)) out.add(id);
    }
    add(["toc", "toc:sub", "toc:menu", "toc:addText", "toc:mark", "caption", "tof", "tof:update", "dlg:format:para"]);
  }
  if (rp.lists) {
    add([
      "list:multi",
      "list:multiMenu",
      "list:bulletMenu",
      "list:numberMenu",
      "list:defineBullet",
      "list:defineNumber",
      "list:defineMultilevel",
      "list:defineStyle",
      "list:setValue",
      "list:indents"
    ]);
    if (!rp.lists.bullet) out.add("list:bullet");
    if (!rp.lists.decimal) out.add("list:decimal");
    if (rp.lists.levels <= 1) out.add("list:levelMenu");
  }
  if (!rp.allows("styleEditing") || rp.styles) out.add("styleTools");
  if (!rp.char("underline") && !rp.char("underlineStyles")) out.add("underlineMenu");
  return [...out];
}
function policySplitsToPlain(rp) {
  const out = /* @__PURE__ */ new Set();
  if (!rp) return out;
  if (rp.lists) {
    out.add("list:bullet");
    out.add("list:decimal");
  }
  if (!rp.char("underlineStyles")) out.add("underline");
  return out;
}
var flag = (f) => (rp) => rp.allows(f);
var ch = (f) => (rp) => rp.char(f);
var indentAll = (rp) => rp.indentation === true;
var listsFree = (rp) => !rp.lists;
var stylesFree = (rp) => !rp.styles;
var RUN_PROP = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  strike: "strike",
  doubleStrike: "doubleStrike",
  allCaps: "caps",
  smallCaps: "caps",
  hidden: "hidden"
};
var POLICY_GUARDS = {
  // caractere
  toggleRunProp: (rp, [prop]) => {
    const f = RUN_PROP[String(prop)];
    return !f || rp.char(f);
  },
  toggleUnderline: (rp, [style]) => rp.char("underline") && (style === void 0 || style === "single" || rp.char("underlineStyles")),
  setUnderline: (rp, [style]) => style === "none" || rp.char("underline") && (style === "single" || style === void 0 || rp.char("underlineStyles")),
  setUnderlineColor: ch("underlineStyles"),
  toggleVertAlign: (rp, [kind]) => rp.char(kind === "subscript" ? "subscript" : "superscript"),
  setFontFamily: flag("font"),
  setDefaultFont: flag("font"),
  setFontSize: flag("fontSize"),
  growFont: flag("fontSize"),
  setFontFormat: (rp) => rp.allows("font") && rp.allows("fontSize") && !rp.chars,
  setColor: ch("color"),
  setHighlight: ch("highlight"),
  setLink: ch("link"),
  insertHyperlink: ch("link"),
  setCharSpacing: ch("charSpacing"),
  setOpenType: ch("textEffects"),
  setTextEffects: ch("textEffects"),
  setTextGradient: ch("textEffects"),
  applyTextEffectPreset: ch("textEffects"),
  copyFormat: flag("formatPainter"),
  // parágrafo
  setAlignment: flag("alignment"),
  indent: (rp) => rp.indentation !== false,
  setSpecialIndent: indentAll,
  setIndentRight: indentAll,
  setParagraphIndents: indentAll,
  setParagraphLayout: (rp, [o]) => {
    const v = o ?? {};
    return (!("left" in v || "right" in v) || rp.indentation === true) && (!("before" in v || "after" in v) || rp.allows("spacing"));
  },
  setLineSpacing: flag("spacing"),
  setSpaceBefore: flag("spacing"),
  setSpaceAfter: flag("spacing"),
  setParagraphFlow: flag("spacing"),
  setShading: flag("shading"),
  toggleBorder: flag("borders"),
  setParagraphBorders: flag("borders"),
  insertHorizontalLine: flag("borders"),
  setTabStops: flag("tabs"),
  setDefaultTabStop: flag("tabs"),
  // estilos
  applyStyle: (rp, [id], host) => !rp.styles || styleAllowed(rp, id === void 0 || id === null ? "normal" : host.styleKeyOf(String(id))),
  createStyle: flag("styleEditing"),
  modifyStyle: flag("styleEditing"),
  renameStyle: flag("styleEditing"),
  deleteStyle: flag("styleEditing"),
  updateStyleFromSelection: flag("styleEditing"),
  setStyleInGallery: flag("styleEditing"),
  createListStyle: (rp) => rp.allows("styleEditing") && !rp.lists,
  modifyListStyle: (rp) => rp.allows("styleEditing") && !rp.lists,
  // listas
  toggleList: (rp, [kind]) => !rp.lists || (kind === "bullet" ? rp.lists.bullet : rp.lists.decimal),
  applyListLibrary: (rp, [kind, index]) => !rp.lists || index === null || index === 0 && (kind === "bullet" ? rp.lists.bullet : rp.lists.decimal),
  applyMultilevelLibrary: (rp, [index]) => !rp.lists || index === null,
  applyListLevels: listsFree,
  applyListStyle: listsFree,
  defineListLevel: listsFree,
  defineMultilevelList: listsFree,
  setNumberingValue: listsFree,
  setListLevel: (rp, [lvl]) => !rp.lists || Number(lvl) < rp.lists.levels,
  // página, seções e quebras
  insertPageBreak: flag("pageBreaks"),
  insertBlankPage: flag("pageBreaks"),
  insertColumnBreak: (rp) => rp.allows("pageBreaks") && rp.allows("columns"),
  insertSectionBreak: (rp, [kind]) => rp.allows("sectionBreaks") || kind === "nextColumn" && rp.allows("columns"),
  setColumns: flag("columns"),
  setPageSetup: flag("pageSetup"),
  setSectionStart: flag("pageSetup"),
  setVerticalAlignment: flag("pageSetup"),
  setLineNumbering: flag("pageSetup"),
  setLineNumberingOptions: flag("pageSetup"),
  toggleLineNumberSuppression: flag("pageSetup"),
  setHyphenation: flag("pageSetup"),
  setHyphenationOptions: flag("pageSetup"),
  applyManualHyphenation: flag("pageSetup"),
  setPageColor: flag("pageBackground"),
  setPageFill: flag("pageBackground"),
  setWatermark: flag("pageBackground"),
  setPageBorders: flag("pageBackground"),
  enterHeaderFooter: flag("headersFooters"),
  insertHeaderFooterTemplate: flag("headersFooters"),
  setDifferentFirstPage: flag("headersFooters"),
  setDifferentOddEven: flag("headersFooters"),
  setHeaderFooterDistance: flag("headersFooters"),
  setPageNumberFormat: flag("headersFooters"),
  // objetos
  insertTable: flag("tables"),
  convertTextToTable: flag("tables"),
  insertImage: flag("images"),
  setImageFormat: flag("imageFormatting"),
  setImageBorder: flag("imageFormatting"),
  setImageCrop: flag("imageFormatting"),
  setImageRecolor: flag("imageFormatting"),
  setImageTransparency: flag("imageFormatting"),
  setImageTransparentColor: flag("imageFormatting"),
  setImageLayout: flag("imageFormatting"),
  setImageWrap: flag("imageFormatting"),
  setImagePosition: flag("imageFormatting"),
  setImageRotation: flag("imageFormatting"),
  insertTextbox: flag("shapes"),
  drawTextbox: flag("shapes"),
  insertCoverPage: flag("shapes"),
  setShapeFill: flag("shapes"),
  setShapeOutline: flag("shapes"),
  setShapeEffect: flag("shapes"),
  setShapeStyle: flag("shapes"),
  setShapeFormat: flag("shapes"),
  // conteúdo que aplica estilos próprios (TOC N, Legenda)
  insertTableOfContents: stylesFree,
  insertTocTemplate: stylesFree,
  insertTableOfFigures: stylesFree,
  insertCaption: stylesFree
};

// src/page-design.ts
var GRADIENT_VARIANTS = {
  horizontal: 4,
  vertical: 4,
  diagonalUp: 4,
  diagonalDown: 4,
  fromCorner: 4,
  fromCenter: 2
};
function gradientGeometry(style, variant) {
  const v = Math.max(1, Math.min(GRADIENT_VARIANTS[style], Math.round(variant))) - 1;
  const pick = (arr) => arr[v];
  switch (style) {
    case "horizontal":
      return { type: "gradient", focus: pick([100, 0, 50, -50]) };
    case "vertical":
      return { type: "gradient", angle: -90, focus: pick([100, 0, -50, 50]) };
    case "diagonalUp":
      return { type: "gradient", angle: -135, focus: pick([100, 0, -50, 50]) };
    case "diagonalDown":
      return { type: "gradient", angle: -45, focus: pick([0, 100, -50, 50]) };
    case "fromCorner": {
      const fp = pick([void 0, [1, 0], [0, 1], [1, 1]]);
      return { type: "gradientRadial", focus: 100, gradientCenter: true, ...fp ? { focusPosition: fp } : {} };
    }
    case "fromCenter":
      return { type: "gradientRadial", focusPosition: [0.5, 0.5], focus: pick([100, 0]) };
  }
}
var GRADIENT_PRESETS = [
  { id: "mist", name: { en: "Mist", pt: "N\xE9voa", es: "Niebla" }, stops: [{ pos: 0, color: "EEF2F7" }, { pos: 1, color: "B8C6D9" }] },
  { id: "sand", name: { en: "Sand", pt: "Areia", es: "Arena" }, stops: [{ pos: 0, color: "FBF3E4" }, { pos: 0.6, color: "EAD6B0" }, { pos: 1, color: "C9A66B" }] },
  { id: "lavender", name: { en: "Lavender", pt: "Lavanda", es: "Lavanda" }, stops: [{ pos: 0, color: "F4EEFB" }, { pos: 1, color: "B9A2DD" }] },
  { id: "mint", name: { en: "Mint", pt: "Menta", es: "Menta" }, stops: [{ pos: 0, color: "EAF8F1" }, { pos: 1, color: "8FD3B6" }] },
  { id: "coral", name: { en: "Coral", pt: "Coral", es: "Coral" }, stops: [{ pos: 0, color: "FFF1EC" }, { pos: 0.5, color: "FFB49A" }, { pos: 1, color: "E8735A" }] },
  { id: "slate", name: { en: "Slate", pt: "Ard\xF3sia", es: "Pizarra" }, stops: [{ pos: 0, color: "5B6B7F" }, { pos: 1, color: "1F2A38" }] },
  { id: "aurora", name: { en: "Aurora", pt: "Aurora", es: "Aurora" }, stops: [{ pos: 0, color: "163A5F" }, { pos: 0.45, color: "1D8C82" }, { pos: 1, color: "B9E77A" }] },
  { id: "citrus", name: { en: "Citrus", pt: "C\xEDtrico", es: "C\xEDtrico" }, stops: [{ pos: 0, color: "FFF9C4" }, { pos: 0.5, color: "FFD54F" }, { pos: 1, color: "FF9F43" }] }
];

// src/shape-ops.ts
var T = (en, pt, es) => ({ en, pt, es });
var TEXTBOX_TEMPLATES = [
  { id: "simple", name: T("Simple text box", "Caixa de texto simples", "Cuadro de texto simple") },
  { id: "quote", name: T("Accent quote", "Cita\xE7\xE3o em destaque", "Cita destacada") },
  { id: "sidebarRight", name: T("Sidebar, right", "Barra lateral \xE0 direita", "Barra lateral a la derecha") },
  { id: "sidebarLeft", name: T("Sidebar, left", "Barra lateral \xE0 esquerda", "Barra lateral a la izquierda") },
  { id: "band", name: T("Title band", "Faixa com t\xEDtulo", "Banda con t\xEDtulo") },
  { id: "note", name: T("Note", "Nota", "Nota") }
];
var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
var run = (text, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
var para = (body, pPr = "", rPr = "") => `<w:p><w:pPr>${pPr}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}</w:pPr>${body}</w:p>`;
var sz = (half) => `<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`;
var accent = (k = 1) => ({ kind: "schemeClr", val: `accent${k}` });
var WHITE = '<w:color w:val="FFFFFF" w:themeColor="background1"/>';
var ACCENT = (hex) => `<w:color w:val="${hex}" w:themeColor="accent1"/>`;
function texts(lang) {
  if (lang === "es") {
    return {
      body: "[Usa este espacio para destacar un punto clave del documento. Para mover el cuadro de texto, arrastra su borde.]",
      quote: "[\u201CCapta la atenci\xF3n del lector con una cita destacada del documento.\u201D]",
      source: "[Cita la fuente aqu\xED.]",
      title: "[T\xEDtulo de la barra lateral]",
      side: "[La barra lateral es un buen lugar para informaci\xF3n complementaria: una lista de puntos, un resumen o una sugerencia. Se queda junto al margen y acompa\xF1a a la p\xE1gina.]",
      note: "[Nota]"
    };
  }
  return lang === "pt" ? {
    body: "[Use este espa\xE7o para destacar um ponto-chave do documento. Para mover a caixa de texto, arraste a borda dela.]",
    quote: "[\u201CChame a aten\xE7\xE3o do leitor com uma cita\xE7\xE3o marcante do documento.\u201D]",
    source: "[Cite a fonte aqui.]",
    title: "[T\xEDtulo da barra lateral]",
    side: "[A barra lateral \xE9 um bom lugar para informa\xE7\xF5es complementares: uma lista de pontos, um resumo ou uma dica. Ela fica junto \xE0 margem e acompanha a p\xE1gina.]",
    note: "[Nota]"
  } : {
    body: "[Use this space to highlight a key point from your document. To move this text box, drag its border.]",
    quote: "[\u201CGrab your reader\u2019s attention with a great quote from the document.\u201D]",
    source: "[Cite your source here.]",
    title: "[Sidebar title]",
    side: "[A sidebar is a good place for supporting information: a list of points, a summary or a tip. It sits by the margin and stays with the page.]",
    note: "[Note]"
  };
}
function textboxTemplateSpec(id, env) {
  const t = texts(env.lang);
  const pad = 0.1 * 914400;
  switch (id) {
    case "simple":
      return {
        cx: Math.round(2.5 * 914400),
        cy: Math.round(1 * 914400),
        posH: { relativeFrom: "margin", align: "center" },
        posV: { relativeFrom: "paragraph", offset: 0 },
        wrap: "square",
        fill: { kind: "solid", color: { kind: "schemeClr", val: "lt1" } },
        line: { w: 6350, fill: { kind: "prstClr", val: "black" } },
        body: { lIns: 91440, tIns: 45720, rIns: 91440, bIns: 45720, autofit: "shape" },
        content: para(run(t.body))
      };
    case "quote":
      return {
        cx: Math.round(3 * 914400),
        cy: Math.round(1.2 * 914400),
        sizeRelH: { relativeFrom: "margin", pct: 55e3 },
        posH: { relativeFrom: "margin", align: "right" },
        posV: { relativeFrom: "paragraph", offset: 0 },
        wrap: "square",
        fill: { kind: "none" },
        line: null,
        body: { lIns: 182880, tIns: 182880, rIns: 182880, bIns: 182880, autofit: "shape" },
        content: para(run(t.quote, `<w:i/><w:iCs/>${ACCENT(env.accent)}${sz(28)}`), `<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${env.accent}" w:themeColor="accent1"/></w:pBdr><w:spacing w:after="120"/>`, `<w:i/><w:iCs/>${ACCENT(env.accent)}${sz(28)}`) + para(run(t.source, sz(18)), `<w:jc w:val="right"/>`, sz(18))
      };
    case "sidebarRight":
    case "sidebarLeft": {
      const right = id === "sidebarRight";
      return {
        cx: Math.round(2.2 * 914400),
        cy: Math.round(9 * 914400),
        sizeRelH: { relativeFrom: "page", pct: 28e3 },
        sizeRelV: { relativeFrom: "page", pct: 1e5 },
        posH: { relativeFrom: "page", align: right ? "right" : "left" },
        posV: { relativeFrom: "page", align: "top" },
        wrap: "square",
        fill: { kind: "solid", color: accent() },
        line: null,
        body: { lIns: 228600, tIns: 914400, rIns: 228600, bIns: 457200, autofit: "none" },
        content: para(run(t.title, `<w:b/><w:bCs/>${WHITE}${sz(32)}`), '<w:spacing w:after="240"/>', `<w:b/><w:bCs/>${WHITE}${sz(32)}`) + para(run(t.side, `${WHITE}${sz(22)}`), "", `${WHITE}${sz(22)}`)
      };
    }
    case "band":
      return {
        cx: Math.round(6 * 914400),
        cy: Math.round(1.1 * 914400),
        sizeRelH: { relativeFrom: "margin", pct: 1e5 },
        posH: { relativeFrom: "margin", align: "center" },
        posV: { relativeFrom: "paragraph", offset: 0 },
        wrap: "topAndBottom",
        fill: { kind: "solid", color: { kind: "schemeClr", val: "accent1", mods: [["lumMod", 2e4], ["lumOff", 8e4]] } },
        line: null,
        body: { lIns: pad * 2, tIns: pad, rIns: pad * 2, bIns: pad, autofit: "shape" },
        content: para(run(t.title, `<w:b/><w:bCs/>${ACCENT(env.accent)}${sz(26)}`), '<w:spacing w:after="60"/>', `<w:b/><w:bCs/>${ACCENT(env.accent)}${sz(26)}`) + para(run(t.body))
      };
    case "note":
      return {
        cx: Math.round(2 * 914400),
        cy: Math.round(1.4 * 914400),
        posH: { relativeFrom: "margin", align: "right" },
        posV: { relativeFrom: "paragraph", offset: 0 },
        wrap: "square",
        fill: { kind: "solid", color: { kind: "schemeClr", val: "accent4", mods: [["lumMod", 2e4], ["lumOff", 8e4]] } },
        line: { w: 12700, fill: { kind: "schemeClr", val: "accent4" } },
        body: { lIns: 91440, tIns: 91440, rIns: 91440, bIns: 91440, autofit: "shape" },
        content: para(run(t.note, `<w:b/><w:bCs/>${sz(20)}`), '<w:spacing w:after="60"/>', `<w:b/><w:bCs/>${sz(20)}`) + para(run(t.body, sz(18)), "", sz(18))
      };
  }
  return null;
}
function gradientVariations(base) {
  const mod = (m) => ({ ...base, mods: [...base.mods ?? [], ...m] });
  const light = [mod([["tint", 66e3], ["satMod", 16e4]]), mod([["tint", 44500], ["satMod", 16e4]]), mod([["tint", 23500], ["satMod", 16e4]])];
  const dark = [mod([["shade", 3e4], ["satMod", 115e3]]), mod([["shade", 67500], ["satMod", 115e3]]), mod([["shade", 1e5], ["satMod", 115e3]])];
  const dirs = [["down", 54e5], ["right", 0], ["up", 162e5], ["left", 108e5]];
  const out = [];
  for (const [isDark, stops] of [[false, light], [true, dark]]) {
    for (const [d, ang] of dirs) {
      out.push({
        id: `${isDark ? "dark" : "light"}-${d}`,
        dark: isDark,
        fill: { kind: "gradient", stops: [{ pos: 0, color: stops[0] }, { pos: 5e4, color: stops[1] }, { pos: 1e5, color: stops[2] }], lin: { ang, scaled: true }, rotWithShape: true, flip: "none", tileRect: true }
      });
    }
  }
  return out;
}

export {
  FORMATTING_POLICY_PRESETS,
  resolvePolicy,
  policyHiddenIds,
  policySplitsToPlain,
  POLICY_GUARDS,
  GRADIENT_VARIANTS,
  gradientGeometry,
  GRADIENT_PRESETS,
  TEXTBOX_TEMPLATES,
  textboxTemplateSpec,
  gradientVariations
};
