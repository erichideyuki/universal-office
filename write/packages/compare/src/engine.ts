// The compare module in the page: `uo-compare.wasm` compiled once per source (streaming when the server says
// `application/wasm`), one instance reused across comparisons (each call releases what it allocated: M4 of the record),
// dropped after a trap, and the call retried once on a fresh instance with the heap reserved first. Loaded only through
// a dynamic `import()` (compare.ts), so it is a chunk of `chunks/`, next to the .wasm.
import {
  bindCompare,
  CompareError as ModuleError,
  type CompareBinding,
  type CompareCallOptions,
  type DiffView,
} from '../../../../core/crates/uo-wasm/js/compare.mjs';
import { CompareError } from './errors.js';
import { compareSource, type CompareWasmSource } from './source.js';

/** The module's file: next to this chunk in the published package (`chunks/`). */
const WASM_FILE = 'uo-compare.wasm';

let compiled: { generation: number; module: Promise<WebAssembly.Module> } | null = null;
let live: { generation: number; binding: CompareBinding } | null = null;

async function compileOf(src: CompareWasmSource): Promise<WebAssembly.Module> {
  const s = await src;
  if (typeof s === 'string' || s instanceof URL || (typeof Response !== 'undefined' && s instanceof Response)) {
    const res = typeof s === 'string' || s instanceof URL ? await fetch(s) : s;
    if (!res.ok) throw new Error(`${res.url || WASM_FILE}: HTTP ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
    if (typeof WebAssembly.compileStreaming === 'function' && type === 'application/wasm') return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(s as BufferSource);
}

function moduleOf(): Promise<WebAssembly.Module> {
  const { source, generation } = compareSource();
  if (compiled && compiled.generation === generation) return compiled.module;
  const module = compileOf(source ?? new URL(WASM_FILE, import.meta.url));
  const entry = { generation, module };
  compiled = entry;
  // a failure is forgotten, so a later call retries
  module.catch(() => { if (compiled === entry) compiled = null; });
  return module;
}

async function bindingOf(): Promise<CompareBinding> {
  const { generation } = compareSource();
  if (live && live.generation === generation) return live.binding;
  let binding: CompareBinding;
  try {
    binding = bindCompare((await WebAssembly.instantiate(await moduleOf(), {})).exports);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new CompareError(14, `compare: the compare module is not available (${why})`, why);
  }
  live = { generation, binding };
  return binding;
}

/** Compiles and instantiates the module now (a later comparison then starts at once). */
export async function load(): Promise<void> {
  await bindingOf();
}

/** The heap reserved before the retry after a trap (bytes): the packages, both models and the view, generously. */
const reserveFor = (n: number): number => Math.min(1024 << 20, (32 << 20) + 32 * n);

const own = (e: unknown): unknown =>
  e instanceof ModuleError ? new CompareError(e.status, e.message, e.detail, e.side) : e;

/** One comparison of two .docx. */
export async function compareView(a: Uint8Array, b: Uint8Array, opts: CompareCallOptions): Promise<DiffView> {
  for (let attempt = 0; ; attempt++) {
    const binding = await bindingOf();
    try {
      return binding.compare(a, b, opts);
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 1) throw own(e);
      // a trap (out of memory, or iOS 15.4's memory.grow inside a call): a fresh instance with the heap reserved first
      live = null;
      (await bindingOf()).reserve(reserveFor(a.length + b.length));
    }
  }
}
