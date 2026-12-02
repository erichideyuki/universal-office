// Gate W5: the progress dialog of a long PDF started from a bar (runWithProgress): not shown for a quick job, shown after the
// delay with the pages done, Cancel aborts the job (the promise resolves undefined), other errors pass through.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runWithProgress } from './progress-dialog.js';

class El {
  className = '';
  textContent = '';
  type = '';
  open = false;
  removed = false;
  max = 1;
  value = 0;
  readonly attrs = new Map<string, string>();
  readonly children: El[] = [];
  readonly listeners = new Map<string, ((e: { preventDefault(): void }) => void)[]>();
  constructor(readonly tagName: string) {}
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  removeAttribute(k: string): void { this.attrs.delete(k); }
  append(...cs: El[]): void { this.children.push(...cs); }
  appendChild(c: El): El { this.children.push(c); return c; }
  addEventListener(t: string, f: (e: { preventDefault(): void }) => void): void { this.listeners.set(t, [...(this.listeners.get(t) ?? []), f]); }
  fire(t: string): void { for (const f of this.listeners.get(t) ?? []) f({ preventDefault() {} }); }
  focus(): void {}
  showModal(): void { this.open = true; }
  show(): void { this.open = true; }
  close(): void { this.open = false; }
  remove(): void { this.removed = true; }
  find(tag: string): El | undefined {
    for (const c of this.children) { if (c.tagName === tag) return c; const d = c.find(tag); if (d) return d; }
    return undefined;
  }
}

let body: El;
const progress = (target: EventTarget, loaded: number, total: number): void => {
  const e = new Event('progress');
  Object.assign(e, { lengthComputable: true, loaded, total });
  target.dispatchEvent(e);
};

beforeEach(() => {
  vi.useFakeTimers();
  body = new El('body');
  vi.stubGlobal('document', { body, createElement: (t: string) => new El(t) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('runWithProgress (gate W5)', () => {
  it('a job shorter than the delay shows nothing and resolves with its value', async () => {
    const r = await runWithProgress(async () => 42, { lang: 'en' });
    expect(r).toBe(42);
    vi.advanceTimersByTime(1000);
    expect(body.children).toHaveLength(0);
  });

  it('after the delay: the dialog with the page count; Cancel aborts the job and resolves undefined', async () => {
    let target: EventTarget | null = null;
    let signal: AbortSignal | null = null;
    const p = runWithProgress((o) => {
      signal = o.signal;
      target = new EventTarget();
      o.monitor(target);
      return new Promise<string>((_, reject) => o.signal.addEventListener('abort', () => reject(o.signal.reason)));
    }, { lang: 'pt', kind: 'pdf' });
    vi.advanceTimersByTime(499);
    expect(body.children).toHaveLength(0);
    vi.advanceTimersByTime(1);
    const dlg = body.children[0]!;
    expect(dlg.tagName).toBe('dialog');
    expect(dlg.open).toBe(true);
    expect(dlg.find('h2')!.textContent).toBe('Gerando o PDF…');
    progress(target!, 3, 10);
    expect(dlg.find('progress')!.max).toBe(10);
    expect(dlg.find('progress')!.value).toBe(3);
    expect(dlg.find('p')!.textContent).toBe('Página 4 de 10');
    const cancel = dlg.find('button')!;
    expect(cancel.textContent).toBe('Cancelar');
    cancel.fire('click');
    expect(signal!.aborted).toBe(true);
    await expect(p).resolves.toBeUndefined();
    expect(dlg.removed).toBe(true);
  });

  it('Esc (the dialog\'s cancel event) aborts too; an error of the job other than the abort is thrown', async () => {
    const p = runWithProgress((o) => new Promise((_, reject) => o.signal.addEventListener('abort', () => reject(o.signal.reason))), { lang: 'es', kind: 'print' });
    vi.advanceTimersByTime(600);
    const dlg = body.children[0]!;
    expect(dlg.find('h2')!.textContent).toBe('Preparando la impresión…');
    dlg.fire('cancel');
    await expect(p).resolves.toBeUndefined();
    const boom = new Error('boom');
    await expect(runWithProgress(async () => { throw boom; })).rejects.toBe(boom);
  });
});
