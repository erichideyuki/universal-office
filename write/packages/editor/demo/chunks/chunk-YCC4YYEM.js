// ../compare/src/errors.ts
var CompareError = class extends Error {
  status;
  side;
  detail;
  constructor(status, message, detail = "", side = null) {
    super(message);
    this.name = "CompareError";
    this.status = status;
    this.detail = detail;
    this.side = side;
  }
};

// ../compare/src/source.ts
var source;
var generation = 0;
function compareSource() {
  return { source, generation };
}
function setCompareSource(wasm) {
  source = wasm;
  generation++;
}

export {
  CompareError,
  compareSource,
  setCompareSource
};
