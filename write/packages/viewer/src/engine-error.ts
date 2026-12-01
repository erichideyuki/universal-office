// The engine could not start (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"): the Write components run
// on WebAssembly only (no TS engine, no fallback), so without it — or when the module cannot be loaded — they show this
// message where the pages would be and dispatch their `*-engine-error` event. Shared by <universal-document-viewer> and
// <universal-write> (the editor imports it from here). The texts follow the interface language (`shared/ui` i18n).
import { pickLabels, type UiLang } from '@universal-office/ui';

/** Why the engine did not start: no WebAssembly in this browser, or its module could not be loaded/instantiated. */
export type EngineFailureReason = 'no-webassembly' | 'load';

/** The error of a failed engine start (the `error` of the `*-engine-error` event; `reason` says which). */
export class EngineStartError extends Error {
  constructor(readonly reason: EngineFailureReason, message: string, options?: { cause?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'EngineStartError';
  }
}

const TEXTS: Record<UiLang, Record<EngineFailureReason, { title: string; body: string }>> = {
  en: {
    'no-webassembly': {
      title: 'This document cannot be shown',
      body: 'The document engine needs WebAssembly, which this browser does not support or does not allow on this page.',
    },
    load: {
      title: 'This document cannot be shown',
      body: 'The document engine could not be loaded. Check the connection and reload the page.',
    },
  },
  pt: {
    'no-webassembly': {
      title: 'Não é possível mostrar este documento',
      body: 'O motor de documentos precisa de WebAssembly, que este navegador não suporta ou não permite nesta página.',
    },
    load: {
      title: 'Não é possível mostrar este documento',
      body: 'Não foi possível carregar o motor de documentos. Verifique a conexão e recarregue a página.',
    },
  },
  es: {
    'no-webassembly': {
      title: 'No se puede mostrar este documento',
      body: 'El motor de documentos necesita WebAssembly, que este navegador no admite o no permite en esta página.',
    },
    load: {
      title: 'No se puede mostrar este documento',
      body: 'No se pudo cargar el motor de documentos. Comprueba la conexión y vuelve a cargar la página.',
    },
  },
};

/** The message's text in the interface language. */
export function engineErrorText(lang: UiLang, reason: EngineFailureReason): { title: string; body: string } {
  return pickLabels(lang, TEXTS)[reason];
}

/**
 * Shows the message inside `host` (the pages' container), replacing an earlier one; `role="alert"` so assistive technology
 * announces it. Styled inline (the components' style sheets need no rule): the surface colours of the theme tokens.
 */
export function showEngineError(host: HTMLElement, lang: UiLang, reason: EngineFailureReason): HTMLElement {
  host.querySelector(':scope > [data-uo-engine-error]')?.remove();
  const t = engineErrorText(lang, reason);
  const box = document.createElement('div');
  box.setAttribute('data-uo-engine-error', reason);
  box.setAttribute('role', 'alert');
  box.setAttribute('part', 'engine-error');
  box.style.cssText = 'box-sizing:border-box;max-width:36em;margin:48px auto;padding:16px 20px;border-radius:8px;'
    + 'background:var(--u-color-error-container, light-dark(#ffdad6, #93000a));color:var(--u-color-on-error-container, light-dark(#410002, #ffdad6));'
    + 'font:14px/1.5 var(--uo-font, system-ui, sans-serif);text-align:start;';
  const title = document.createElement('strong');
  title.style.cssText = 'display:block;font-size:15px;margin-bottom:4px;';
  title.textContent = t.title;
  const body = document.createElement('div');
  body.textContent = t.body;
  box.append(title, body);
  host.append(box);
  return box;
}
