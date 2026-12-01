// src/chrome-kit.ts
var rustKitOf = null;
function kitOf(ed) {
  const k = rustKitOf?.(ed);
  if (!k) throw new Error("chrome kit not loaded (prepareChromeKit), or the engine not started");
  return k;
}
async function prepareChromeKit(ed) {
  if (!rustKitOf) rustKitOf = (await import("./rust-chrome-kit-WHT5OP3I.js")).rustChromeKit;
  return kitOf(ed);
}

export {
  kitOf,
  prepareChromeKit
};
