// Notice of a document whose damaged text was recovered (gate SEC2 round 2): an XML part that was not valid UTF-8 was
// read with U+FFFD for the bytes that could not be decoded. Word refuses such a file ("Word found unreadable content…
// Do you want to recover the contents?"); the components open it — the replacement cannot change the structure, the
// links or what the sanitizers see, since it happens before the XML is parsed and only ever yields U+FFFD — and say so
// in the notice band of the bars (setNotice), plus a property and an event the host can read.
import { pickLabels, type UiLang } from '../i18n.js';

const LABELS: Record<UiLang, { text: string; close: string }> = {
  en: {
    text: 'This file had damaged text, which was recovered: characters that could not be read are shown as �. Check the document before saving it.',
    close: 'Dismiss',
  },
  pt: {
    text: 'Este arquivo tinha texto danificado, que foi recuperado: os caracteres que não puderam ser lidos aparecem como �. Confira o documento antes de salvá-lo.',
    close: 'Fechar',
  },
  es: {
    text: 'Este archivo tenía texto dañado, que se recuperó: los caracteres que no se pudieron leer aparecen como �. Revisa el documento antes de guardarlo.',
    close: 'Cerrar',
  },
};

/** The text of the recovery notice in a language (tests, hosts that show it themselves). */
export function recoveryNoticeText(lang: UiLang | Element | null | undefined): string {
  return pickLabels(lang, LABELS).text;
}

/**
 * The content of the recovery notice for a notice band: the text and a button that calls `onDismiss` (the component
 * clears the band when the notice is still its own). `lang`: the component (its `uiLang`) or a language.
 */
export function createRecoveryNotice(lang: UiLang | Element | null | undefined, onDismiss: () => void): HTMLElement {
  const l = pickLabels(lang, LABELS);
  const el = document.createElement('div');
  el.className = 'uo-notice-body';
  el.dataset['notice'] = 'recovered';
  const text = document.createElement('span');
  text.className = 'uo-notice-text';
  text.textContent = l.text;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'uo-notice-close';
  close.textContent = l.close;
  close.addEventListener('click', () => onDismiss());
  el.append(text, close);
  return el;
}

/** The component side of {@link reportRecovery}: its notice band (the editors) and its events. */
export interface RecoveryHost extends Element {
  readonly notice?: HTMLElement | null;
  setNotice?(el: HTMLElement | null, options?: { tone?: 'info' | 'warning' | 'error' }): void;
}

const shown = new WeakMap<RecoveryHost, HTMLElement>();

/**
 * After a document was opened: `parts` = the parts whose damaged text was recovered (empty for a sound file). With parts,
 * the component's notice band shows the recovery notice — unless the host has its own notice there — and the event
 * `eventName` (`detail: { parts }`) is dispatched; without, a recovery notice of a previous document is cleared.
 */
export function reportRecovery(host: RecoveryHost, parts: readonly string[], eventName: string): void {
  const mine = shown.get(host);
  const ownsBand = !!mine && host.notice === mine;
  if (!parts.length) {
    if (ownsBand) host.setNotice?.(null);
    shown.delete(host);
    return;
  }
  if (host.setNotice && (!host.notice || ownsBand)) {
    const el = createRecoveryNotice(host, () => {
      if (host.notice === el) host.setNotice?.(null);
      shown.delete(host);
    });
    shown.set(host, el);
    host.setNotice(el, { tone: 'warning' });
  }
  host.dispatchEvent(new CustomEvent(eventName, { detail: { parts: [...parts] } }));
}
