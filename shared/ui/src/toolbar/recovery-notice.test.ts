// Gate SEC2 round 2: the recovery notice of a document whose damaged text (invalid UTF-8) was read with U+FFFD — the band
// of the component (unless the host has its own notice there), the event, cleared by a sound document or by Dismiss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecoveryNotice, recoveryNoticeText, reportRecovery, type RecoveryHost } from './recovery-notice.js';

class El {
  className = '';
  type = '';
  textContent = '';
  readonly dataset: Record<string, string> = {};
  readonly children: El[] = [];
  readonly listeners = new Map<string, () => void>();
  constructor(readonly tagName: string) {}
  append(...cs: El[]): void { this.children.push(...cs); }
  addEventListener(t: string, f: () => void): void { this.listeners.set(t, f); }
  click(): void { this.listeners.get('click')?.(); }
}

/** A component with a notice band (`setNotice`/`notice`, as the three editors) or without one (the viewers). */
class Host {
  notice: HTMLElement | null = null;
  tone: string | undefined;
  readonly events: { type: string; parts: string[] }[] = [];
  lang = 'en';
  constructor(readonly band: boolean) {}
  getAttribute(n: string): string | null { return n === 'lang' ? this.lang : null; }
  hasAttribute(n: string): boolean { return n === 'lang'; }
  setNotice?(el: HTMLElement | null, o?: { tone?: string }): void;
  dispatchEvent(e: Event): boolean {
    this.events.push({ type: e.type, parts: (e as CustomEvent<{ parts: string[] }>).detail.parts });
    return true;
  }
}

const withBand = (): Host => {
  const h = new Host(true);
  h.setNotice = (el, o) => { h.notice = el; h.tone = el ? o?.tone ?? 'info' : undefined; };
  return h;
};
const host = (h: Host) => h as unknown as RecoveryHost;
const body = (h: Host) => h.notice as unknown as El;

beforeEach(() => {
  vi.stubGlobal('document', { createElement: (t: string) => new El(t.toUpperCase()) });
  vi.stubGlobal('CustomEvent', class { constructor(readonly type: string, readonly init: { detail: unknown }) {} get detail() { return this.init.detail; } });
});
afterEach(() => vi.unstubAllGlobals());

describe('reportRecovery', () => {
  it('shows the warning notice and dispatches the event with the parts', () => {
    const h = withBand();
    reportRecovery(host(h), ['word/document.xml'], 'uw-text-recovered');
    expect(h.tone).toBe('warning');
    expect(body(h).dataset['notice']).toBe('recovered');
    expect(body(h).children[0]!.textContent).toBe(recoveryNoticeText('en'));
    expect(h.events).toEqual([{ type: 'uw-text-recovered', parts: ['word/document.xml'] }]);
  });

  it('a sound document clears its own notice, never the host\'s', () => {
    const h = withBand();
    reportRecovery(host(h), ['a.xml'], 'x');
    reportRecovery(host(h), [], 'x');
    expect(h.notice).toBeNull();
    expect(h.events).toHaveLength(1);
    const mine = {} as HTMLElement;
    h.setNotice!(mine, { tone: 'info' });
    reportRecovery(host(h), ['b.xml'], 'x');
    // the host's notice stays; the event still goes
    expect(h.notice).toBe(mine);
    expect(h.events).toHaveLength(2);
    reportRecovery(host(h), [], 'x');
    expect(h.notice).toBe(mine);
  });

  it('Dismiss clears the band; a component without a band only gets the event', () => {
    const h = withBand();
    reportRecovery(host(h), ['a.xml'], 'x');
    body(h).children[1]!.click();
    expect(h.notice).toBeNull();
    const v = new Host(false);
    reportRecovery(host(v), ['ppt/slides/slide1.xml'], 'us-text-recovered');
    expect(v.notice).toBeNull();
    expect(v.events).toEqual([{ type: 'us-text-recovered', parts: ['ppt/slides/slide1.xml'] }]);
  });

  it('speaks the three languages of the interface', () => {
    for (const lang of ['en', 'pt', 'es'] as const) {
      const t = recoveryNoticeText(lang);
      expect(t).toContain('\u{FFFD}');
      const el = createRecoveryNotice(lang, () => {}) as unknown as El;
      expect(el.children[1]!.textContent).toBe({ en: 'Dismiss', pt: 'Fechar', es: 'Cerrar' }[lang]);
    }
    expect(recoveryNoticeText('pt')).toMatch(/^Este arquivo tinha texto danificado/);
    expect(recoveryNoticeText('es')).toMatch(/^Este archivo tenía texto dañado/);
  });
});
