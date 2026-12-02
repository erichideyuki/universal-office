// Gate W5 (2026-12-01): the cancellable PDF of the products, platform style (the WHATWG DOM "aborting ongoing activities"
// guidance; the `monitor` of `Summarizer.create`). Record: core/docs/modules/uo-bindings.md "Cancellable PDF (gate W5)".
// Plain ES module (the converter, the Node tests and the TS viewer import it); pdf-task.d.mts types it.
//
//   const pdf = await runPdf({ signal, monitor }, prepare, worker);
//
// - `signal` already aborted: the promise rejects at once with `signal.reason` (nothing is prepared). Aborted later: the work
//   stops (the worker is terminated, or the page-by-page job is dropped at the next page) and the promise rejects with
//   `signal.reason` (an `AbortError` DOMException by default, a `TimeoutError` from `AbortSignal.timeout()`, `x` from
//   `controller.abort(x)`). The listener is removed when the work ends.
// - `monitor(m)` is called synchronously, once, before `runPdf` returns, with an `EventTarget` that dispatches
//   `ProgressEvent('progress', { lengthComputable: true, loaded: pagesDone, total: pages })`: `loaded` 0 once the page count is
//   known, then after every page (monotonic, `total` constant).
// - The PDF is written in a dedicated Web Worker (js/pdf-worker.mjs) when the plan has a worker request and a worker starts:
//   the page stays responsive and an abort terminates the worker (a new one per PDF). Without a worker (no `Worker`, a CSP that
//   refuses it, a worker file that does not load, the wasm2js engine, Node.js) the PDF is written on the calling thread page by
//   page, giving the event loop a turn every few milliseconds, where the abort is seen between two pages.

/** The reason of an aborted signal (old engines without `reason`: an `AbortError`). */
export function abortReason(signal) {
  if (signal.reason !== undefined) return signal.reason;
  return typeof DOMException === 'function'
    ? new DOMException('The operation was aborted.', 'AbortError')
    : Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
}

function progressEvent(loaded, total) {
  if (typeof ProgressEvent === 'function') return new ProgressEvent('progress', { lengthComputable: true, loaded, total });
  // Node.js has no ProgressEvent: an Event with the same three fields
  const e = new Event('progress');
  Object.defineProperties(e, { lengthComputable: { value: true }, loaded: { value: loaded }, total: { value: total } });
  return e;
}

/**
 * The reporter of `monitor`: calls `monitor(target)` now (synchronously) and answers `report(loaded, total)`, which dispatches a
 * `progress` event when the numbers move forward (never backwards, never twice the same).
 */
export function createMonitor(monitor) {
  if (!monitor) return () => {};
  const target = new EventTarget();
  monitor(target);
  let last = -1;
  let lastTotal = -1;
  return (loaded, total) => {
    if (total === lastTotal && loaded <= last) return;
    last = loaded;
    lastTotal = total;
    target.dispatchEvent(progressEvent(loaded, total));
  };
}

const now = () => (typeof performance === 'object' ? performance.now() : Date.now());
/** A turn of the event loop (input, rendering, timers: `AbortSignal.timeout` and a Cancel button are seen there). */
const yieldToHost = () => new Promise((r) => setTimeout(r, 0));
/** Work between two turns on the calling thread (ms): the page stays usable, the overhead stays small. */
const SLICE_MS = 12;

/** The bytes of a finished job. */
function joined(out) {
  if (out instanceof Uint8Array) return out;
  if (out.chunks.length === 1 && out.chunks[0].length === out.length) return out.chunks[0];
  const bytes = new Uint8Array(out.length);
  let at = 0;
  for (const c of out.chunks) { bytes.set(c, at); at += c.length; }
  return bytes;
}

function workerOf(src) {
  if (src === false || src == null) return null;
  if (typeof src === 'function') {
    try { return src(); } catch { return null; }
  }
  if (typeof Worker !== 'function') return null;
  try {
    return new Worker(src, { type: 'module', name: 'universal-office-pdf' });
  } catch {
    return null; // a CSP without worker-src for it, an invalid URL
  }
}

/** An error the worker described. */
function workerError(m) {
  const e = new Error(m.message ?? 'the PDF worker failed');
  if (m.name && m.name !== 'Error') e.name = m.name;
  if (m.code !== undefined) e.code = m.code;
  if (m.stage !== undefined) e.stage = m.stage;
  return e;
}

/**
 * Writes a PDF with the abort and progress of `o` (module header). `prepare` runs after the entry checks (it may await: the
 * editor's pending relayout, a save) and answers the plan `{ request, main(), release?() }`; `worker` is where the worker comes
 * from (a URL, a factory; `null`/`false`: the calling thread).
 */
export function runPdf(o, prepare, worker) {
  const signal = o?.signal ?? null;
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  let report;
  try {
    report = o?.report ?? createMonitor(o?.monitor); // `report`: a reporter the caller made at its own entry (createMonitor)
  } catch (e) {
    return Promise.reject(e);
  }
  return new Promise((resolve, reject) => {
    let ended = false;
    let w = null;
    let plan = null;
    const end = () => {
      ended = true;
      signal?.removeEventListener('abort', onAbort);
      if (w) { w.onmessage = null; w.onerror = null; w.terminate(); w = null; }
      const p = plan;
      plan = null;
      try { p?.release?.(); } catch { /* the release of an aborted run */ }
    };
    const fail = (e) => { if (!ended) { end(); reject(e); } };
    const done = (bytes) => { if (!ended) { end(); resolve(bytes); } };
    function onAbort() { fail(abortReason(signal)); }
    signal?.addEventListener('abort', onAbort, { once: true });

    const onThread = async () => {
      const job = plan.main();
      try {
        report(0, job.pages);
        let slice = now();
        while (job.done < job.pages) {
          if (ended) return;
          report(job.step(), job.pages);
          if (now() - slice > SLICE_MS) {
            await yieldToHost();
            slice = now();
          }
        }
        if (ended) return;
        await yieldToHost(); // the last abort chance before the file is written
        if (ended) return;
        done(joined(job.finish()));
      } finally {
        job.free();
      }
    };

    const inWorker = (req) => {
      const ww = workerOf(worker);
      if (!ww) return false;
      w = ww;
      let heard = false;
      const drop = () => { w = null; ww.onmessage = null; ww.onerror = null; ww.terminate(); };
      ww.onmessage = (ev) => {
        if (ended || w !== ww) return;
        heard = true;
        const m = ev.data;
        if (m.t === 'pages') report(0, m.total);
        else if (m.t === 'page') report(m.done, m.total);
        else if (m.t === 'done') done(joined({ chunks: m.chunks, length: m.length }));
        else if (m.t === 'error') fail(workerError(m));
      };
      ww.onerror = (ev) => {
        ev?.preventDefault?.();
        if (ended || w !== ww) return;
        drop();
        // the worker did not start (its file did not load, a CSP refused it): the calling thread does the work
        if (!heard) onThread().catch(fail);
        else fail(new Error(`the PDF worker failed: ${ev?.message ?? 'error'}`));
      };
      try {
        ww.postMessage(req);
      } catch {
        drop(); // a request that cannot be cloned to a worker
        return false;
      }
      return true;
    };

    void (async () => {
      try {
        const p = await prepare();
        if (ended) { try { p.release?.(); } catch { /* aborted while preparing */ } return; }
        plan = p;
        if (p.request && inWorker(p.request)) return;
        await onThread();
      } catch (e) {
        fail(e);
      }
    })();
  });
}

/**
 * The page count of a PDF written by uo-pdf (its page objects are never in a compressed object stream): the `/Type /Page`
 * dictionaries. A progress figure only (0 for bytes that are not such a file).
 */
export function pdfPageCount(pdf) {
  let n = 0;
  const text = new TextDecoder('latin1').decode(pdf);
  const re = /\/Type\s*\/Page(?![A-Za-z])/g;
  while (re.exec(text)) n++;
  return n;
}

/**
 * Gate W5 for a PDF the engine writes in ONE call (the Sheet and Slides PDFs): the same entry rules as `runPdf` (an aborted
 * `signal` rejects at once with its reason; `monitor` called synchronously), an abort while it runs rejects at once (the call
 * itself cannot be interrupted: its result is dropped), and one `progress` event at the end (`loaded` = `total` = pages).
 */
export function runOneCallPdf(o, work) {
  const signal = o?.signal ?? null;
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  let report;
  try {
    report = o?.report ?? createMonitor(o?.monitor);
  } catch (e) {
    return Promise.reject(e);
  }
  return new Promise((resolve, reject) => {
    let ended = false;
    const onAbort = () => { if (!ended) { ended = true; reject(abortReason(signal)); } };
    signal?.addEventListener('abort', onAbort, { once: true });
    Promise.resolve().then(work).then((pdf) => {
      if (ended) return;
      ended = true;
      signal?.removeEventListener('abort', onAbort);
      const n = pdfPageCount(pdf);
      report(n, n);
      resolve(pdf);
    }, (e) => {
      if (ended) return;
      ended = true;
      signal?.removeEventListener('abort', onAbort);
      reject(e);
    });
  });
}
