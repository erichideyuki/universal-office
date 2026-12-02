// Gate W5: the progress dialog of a long PDF (export, download or print) started from a component's own bar. The work gets an
// `AbortSignal` and a `monitor` (the options of every PDF entry point); when it takes longer than `delayMs` (0.5 s by default) a
// modal native <dialog> shows the pages done and a Cancel button, which aborts it. Self-contained styles (the viewers have no
// toolbar CSS), so it works inside any shadow root. The texts come in en/pt/es (i18n.ts).
import { pickLabels, type UiLang } from './i18n.js';

const LABELS = {
  en: { pdf: 'Creating PDF…', print: 'Preparing to print…', page: (n: number, t: number) => `Page ${n} of ${t}`, cancel: 'Cancel' },
  pt: { pdf: 'Gerando o PDF…', print: 'Preparando a impressão…', page: (n: number, t: number) => `Página ${n} de ${t}`, cancel: 'Cancelar' },
  es: { pdf: 'Generando el PDF…', print: 'Preparando la impresión…', page: (n: number, t: number) => `Página ${n} de ${t}`, cancel: 'Cancelar' },
};

const CSS = `
.uo-progress-dialog { border: none; border-radius: 16px; padding: 20px 24px 16px; min-width: 280px; max-width: 90vw;
  color: var(--u-color-on-surface, light-dark(#1d1b20, #e6e0e9)); background: var(--u-color-surface-container-high, light-dark(#ece6f0, #2b2930));
  box-shadow: 0 4px 16px rgba(0,0,0,.25); font: 14px/1.4 var(--uo-font, system-ui, sans-serif); }
.uo-progress-dialog::backdrop { background: rgba(0,0,0,.32); }
.uo-progress-dialog h2 { margin: 0 0 12px; font-size: 18px; font-weight: 500; }
.uo-progress-dialog progress { width: 100%; height: 6px; accent-color: var(--u-color-primary, light-dark(#6750a4, #d0bcff)); }
.uo-progress-dialog .uo-progress-text { margin: 6px 0 0; min-height: 1.4em; font-size: 13px; opacity: .8; font-variant-numeric: tabular-nums; }
.uo-progress-dialog .uo-progress-actions { display: flex; justify-content: flex-end; margin-top: 16px; }
.uo-progress-dialog button { border: none; border-radius: 20px; padding: 8px 16px; font: inherit; font-weight: 500; cursor: pointer;
  color: var(--u-color-primary, light-dark(#6750a4, #d0bcff)); background: transparent; }
.uo-progress-dialog button:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
`;

export interface ProgressTaskOptions {
  /** where the dialog goes (the component's shadow root, or an element in it); default `document.body` */
  layer?: HTMLElement | ShadowRoot | null;
  lang?: UiLang;
  /** the title: a PDF (default) or a print */
  kind?: 'pdf' | 'print';
  /** shown only when the work lasts longer (ms; default 500) */
  delayMs?: number;
}

/** The options a progress task hands its work (those of every PDF entry point). */
export interface ProgressTaskSignal {
  signal: AbortSignal;
  monitor: (m: EventTarget) => void;
}

/**
 * Runs `work` with an `AbortSignal` and a `monitor`; after `delayMs` without an answer, a modal dialog shows the progress and a
 * Cancel button that aborts the work (Esc too). Resolves with the work's value, `undefined` when the user cancelled; rejects with
 * any other error of the work.
 */
export async function runWithProgress<T>(work: (o: ProgressTaskSignal) => Promise<T>, opts: ProgressTaskOptions = {}): Promise<T | undefined> {
  const L = pickLabels(opts.lang ?? 'en', LABELS);
  const ac = new AbortController();
  let loaded = 0;
  let total = 0;
  let dlg: HTMLDialogElement | null = null;
  let bar: HTMLProgressElement | null = null;
  let text: HTMLElement | null = null;
  const paint = (): void => {
    if (!bar || !text) return;
    if (total > 0) { bar.max = total; bar.value = loaded; text.textContent = L.page(Math.min(total, loaded + (loaded < total ? 1 : 0)), total); } else bar.removeAttribute('value');
  };
  const show = (): void => {
    if (typeof document === 'undefined' || ac.signal.aborted) return;
    dlg = document.createElement('dialog');
    dlg.className = 'uo-progress-dialog';
    dlg.setAttribute('part', 'progress-dialog');
    dlg.setAttribute('aria-live', 'polite');
    const style = document.createElement('style');
    style.textContent = CSS;
    const h = document.createElement('h2');
    h.textContent = opts.kind === 'print' ? L.print : L.pdf;
    bar = document.createElement('progress');
    text = document.createElement('p');
    text.className = 'uo-progress-text';
    const actions = document.createElement('div');
    actions.className = 'uo-progress-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = L.cancel;
    cancel.addEventListener('click', () => ac.abort());
    actions.appendChild(cancel);
    dlg.append(style, h, bar, text, actions);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); ac.abort(); });
    (opts.layer ?? document.body).appendChild(dlg);
    paint();
    try { dlg.showModal(); } catch { dlg.show(); }
    cancel.focus();
  };
  const timer = setTimeout(show, opts.delayMs ?? 500);
  try {
    return await work({
      signal: ac.signal,
      monitor: (m) => m.addEventListener('progress', (e) => {
        const p = e as ProgressEvent;
        loaded = p.loaded;
        total = p.total;
        paint();
      }),
    });
  } catch (e) {
    if (ac.signal.aborted && e === ac.signal.reason) return undefined;
    throw e;
  } finally {
    clearTimeout(timer);
    const d = dlg as HTMLDialogElement | null; // assigned by `show` (TS does not see the timer's closure)
    if (d) { if (d.open) d.close(); d.remove(); }
  }
}
