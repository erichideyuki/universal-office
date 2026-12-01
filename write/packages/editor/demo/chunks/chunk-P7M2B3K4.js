// src/hf-templates.ts
var T = (en, pt, es) => ({ en, pt, es });
var TEMPLATES = {
  header: [
    { id: "blank", name: T("Blank", "Em branco", "En blanco") },
    { id: "blank3", name: T("Blank (three columns)", "Em branco (tr\xEAs colunas)", "En blanco (tres columnas)") },
    { id: "title", name: T("Centered title", "T\xEDtulo centralizado", "T\xEDtulo centrado") },
    { id: "rule", name: T("Title and author", "T\xEDtulo e autor", "T\xEDtulo y autor") },
    { id: "band", name: T("Color band", "Faixa colorida", "Banda de color") },
    { id: "accent", name: T("Accent bar", "Barra de destaque", "Barra de \xE9nfasis") }
  ],
  footer: [
    { id: "blank", name: T("Blank", "Em branco", "En blanco") },
    { id: "blank3", name: T("Blank (three columns)", "Em branco (tr\xEAs colunas)", "En blanco (tres columnas)") },
    { id: "pageXofY", name: T("Page X of Y", "P\xE1gina X de Y", "P\xE1gina X de Y") },
    { id: "rule", name: T("Title and page", "T\xEDtulo e p\xE1gina", "T\xEDtulo y p\xE1gina") },
    { id: "band", name: T("Color band", "Faixa colorida", "Banda de color") },
    { id: "accent", name: T("Accent number", "N\xFAmero em destaque", "N\xFAmero destacado") }
  ],
  pageTop: [
    { id: "plainLeft", name: T("Plain number left", "N\xFAmero simples \xE0 esquerda", "N\xFAmero sin formato a la izquierda") },
    { id: "plainCenter", name: T("Plain number centered", "N\xFAmero simples centralizado", "N\xFAmero sin formato centrado") },
    { id: "plainRight", name: T("Plain number right", "N\xFAmero simples \xE0 direita", "N\xFAmero sin formato a la derecha") },
    { id: "pageXofY", name: T("Page X of Y", "P\xE1gina X de Y", "P\xE1gina X de Y") },
    { id: "accentRule", name: T("Accent rule", "Linha de destaque", "L\xEDnea de \xE9nfasis") },
    { id: "brackets", name: T("Brackets", "Colchetes", "Corchetes") }
  ],
  pageBottom: [
    { id: "plainLeft", name: T("Plain number left", "N\xFAmero simples \xE0 esquerda", "N\xFAmero sin formato a la izquierda") },
    { id: "plainCenter", name: T("Plain number centered", "N\xFAmero simples centralizado", "N\xFAmero sin formato centrado") },
    { id: "plainRight", name: T("Plain number right", "N\xFAmero simples \xE0 direita", "N\xFAmero sin formato a la derecha") },
    { id: "pageXofY", name: T("Page X of Y", "P\xE1gina X de Y", "P\xE1gina X de Y") },
    { id: "accentRule", name: T("Accent rule", "Linha de destaque", "L\xEDnea de \xE9nfasis") },
    { id: "brackets", name: T("Brackets", "Colchetes", "Corchetes") }
  ],
  pageMargin: [
    { id: "right", name: T("Right margin", "Margem direita", "Margen derecho") },
    { id: "left", name: T("Left margin", "Margem esquerda", "Margen izquierdo") },
    { id: "circle", name: T("Circle, right", "C\xEDrculo \xE0 direita", "C\xEDrculo a la derecha") }
  ],
  pageCurrent: [
    { id: "plain", name: T("Plain number", "N\xFAmero simples", "N\xFAmero sin formato") },
    { id: "pageXofY", name: T("Page X of Y", "P\xE1gina X de Y", "P\xE1gina X de Y") },
    { id: "brackets", name: T("Brackets", "Colchetes", "Corchetes") },
    { id: "dashes", name: T("Dashes", "Tra\xE7os", "Guiones") }
  ]
};
function hfTemplates(gallery) {
  return TEMPLATES[gallery];
}
function galleryKind(gallery) {
  return gallery === "footer" || gallery === "pageBottom" ? "footer" : gallery === "pageCurrent" ? null : "header";
}
var BAND = {
  en: { header: "Header", footer: "Footer", first: "First Page", even: "Even Page", odd: "Odd Page", section: "Section", same: "Same as Previous" },
  pt: { header: "Cabe\xE7alho", footer: "Rodap\xE9", first: "da Primeira P\xE1gina", even: "de P\xE1gina Par", odd: "de P\xE1gina \xCDmpar", section: "Se\xE7\xE3o", same: "Mesmo que o Anterior" },
  es: { header: "Encabezado", footer: "Pie de p\xE1gina", first: "de primera p\xE1gina", even: "de p\xE1gina par", odd: "de p\xE1gina impar", section: "Secci\xF3n", same: "Igual que el anterior" }
};
function hfBandLabel(kind, type, evenOdd, sec, count, lang) {
  const L = BAND[lang];
  const variant = type === "first" ? L.first : type === "even" ? L.even : evenOdd ? L.odd : "";
  const base = lang !== "en" ? `${L[kind]}${variant ? ` ${variant}` : ""}` : `${variant ? `${variant} ` : ""}${L[kind]}`;
  return count > 1 ? `${base} -${L.section} ${sec + 1}-` : base;
}
function sameAsPreviousLabel(lang) {
  return BAND[lang].same;
}

export {
  hfTemplates,
  galleryKind,
  hfBandLabel,
  sameAsPreviousLabel
};
