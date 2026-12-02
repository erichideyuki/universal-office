// Types of js/pdf-task.mjs (gate W5: the cancellable PDF with progress).

/** What the options of every PDF entry point add (gate W5). */
export interface PdfProgressOptions {
  /** aborts the PDF: the promise rejects with `signal.reason` */
  signal?: AbortSignal | null;
  /** called synchronously, once, with an `EventTarget` that dispatches `progress` events (`ProgressEvent`: pages done / pages) */
  monitor?: ((monitor: EventTarget) => void) | null;
}

/** `runPdf`'s options: also a reporter made earlier by `createMonitor` (a caller whose entry is before an await). */
export interface PdfRunOptions extends PdfProgressOptions {
  report?: ((loaded: number, total: number) => void) | null;
}

/** A PDF written page by page on the calling thread (`WriteLayout.pdfJob`, the converter's export handle). */
export interface PdfSteps {
  readonly pages: number;
  readonly done: number;
  /** paints the next page; the pages done */
  step(): number;
  /** writes the rest (every page done) */
  finish(): { chunks: Uint8Array[]; length: number } | Uint8Array;
  /** drops an unfinished job (nothing after `finish`) */
  free(): void;
}

/** The request of js/pdf-worker.mjs. */
export interface PdfWorkerRequest {
  module: WebAssembly.Module;
  docx: Uint8Array;
  ops: unknown[];
  layout?: unknown;
  pdf?: { compress?: boolean; untrusted?: boolean };
}

/** What `prepare` gives `runPdf`. */
export interface PdfPlan {
  /** the worker's request; null: the calling thread only */
  request: PdfWorkerRequest | null;
  /** the calling thread's job (made only when the worker is not used) */
  main(): PdfSteps;
  /** called once when the work ends (frees what `main` made) */
  release?(): void;
}

/** The part of a `Worker` the runner uses (a test passes its own). */
export interface PdfWorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: Event) => void) | null;
}

/** Where the worker comes from: a URL (module worker), a factory, or `false` (always the calling thread). */
export type PdfWorkerSource = string | URL | false | (() => PdfWorkerLike | null);

/** The reason of an aborted signal (old engines without `reason`: an `AbortError`). */
export declare function abortReason(signal: AbortSignal): unknown;

/** Calls `monitor(target)` now and answers the reporter of its `progress` events (forward only). */
export declare function createMonitor(monitor?: ((m: EventTarget) => void) | null): (loaded: number, total: number) => void;

/** Writes a PDF with the abort and progress of `o`: in the worker of `worker` when the plan has a request, else page by page. */
export declare function runPdf(o: PdfRunOptions | undefined, prepare: () => PdfPlan | Promise<PdfPlan>, worker?: PdfWorkerSource | null): Promise<Uint8Array>;

/** The page count of a PDF written by uo-pdf (a progress figure). */
export declare function pdfPageCount(pdf: Uint8Array): number;

/** Gate W5 for a PDF written in ONE engine call: the entry rules of `runPdf`, an abort rejects at once, one `progress` at the end. */
export declare function runOneCallPdf(o: PdfRunOptions | undefined, work: () => Promise<Uint8Array> | Uint8Array): Promise<Uint8Array>;
