// wasm32 full recalc of the engine (record core/docs/modules/uo-calc.md "Stage 5 — evaluator to Excel's speed"): loads the
// `recalc_wasm` example, builds each class in the module and times `Engine::recalc` from JS (one warm-up inside the setup,
// then the median and the minimum of `--rounds`).
//   cargo build -p uo-calc --example recalc_wasm --target wasm32-unknown-unknown --profile wasm
//   node core/crates/uo-calc/js/bench-wasm-recalc.mjs <target>/wasm32-unknown-unknown/wasm/examples/recalc_wasm.wasm [--rounds 7] [class...]
import { readFileSync } from 'node:fs';

const CLASSES = ['chain-100k', 'shared-1m', 'text-50k', 'text-ts-50k', 'text-fn-50k', 'volatile-10k', 'sum-ranges-100k'];
const args = process.argv.slice(2);
const path = args.shift();
if (!path) throw new Error('usage: node bench-wasm-recalc.mjs <recalc_wasm.wasm> [--rounds n] [class...]');
let rounds = 7;
const only = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--rounds') rounds = Number(args[++i]);
  else only.push(args[i]);
}
const { instance } = await WebAssembly.instantiate(readFileSync(path), {});
const w = instance.exports;
console.log('class | formulas | wasm recalc ms (median) | min | engine heap MB | wasm memory MB');
for (const [i, name] of CLASSES.entries()) {
  if (only.length && !only.includes(name)) continue;
  const n = w.recalc_setup(i);
  const ts = [];
  for (let k = 0; k < rounds; k++) {
    const t = performance.now();
    w.recalc_run();
    ts.push(performance.now() - t);
  }
  ts.sort((a, b) => a - b);
  console.log(`${name} | ${n} | ${ts[ts.length >> 1].toFixed(2)} | ${ts[0].toFixed(2)} | ${(w.recalc_heap() / 1048576).toFixed(2)} | ${(w.memory.buffer.byteLength / 1048576).toFixed(1)}`);
}
