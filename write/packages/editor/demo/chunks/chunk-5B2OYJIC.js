// ../../../sheet/packages/sheet/src/format-numeric.ts
var source = null;
function registerRustFormatter(f) {
  source = f;
}
function formatNumeric(value, code) {
  const f = source?.();
  if (!f) throw new Error("formatNumeric: no sheet module is loaded \u2014 await loadFormatNumeric() first");
  return f.formatNumeric(value, code);
}
async function loadFormatNumeric(wasm) {
  const m = await import("./rust-engine-LZA4YCON.js");
  await m.loadNumericFormatter(wasm);
}

export {
  registerRustFormatter,
  formatNumeric,
  loadFormatNumeric
};
