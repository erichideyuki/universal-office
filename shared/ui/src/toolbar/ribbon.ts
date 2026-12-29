// RIBBON: a de DOM (ribbon-dom.ts) ou, quando o app traz um motor de desenho em
// `ctx.ribbonEngine`, a dele. O motor pode falhar ao criar (a fábrica lança) ou
// depois (chama `lost`): nos dois casos a ribbon de DOM entra no mesmo lugar, com a
// mesma configuração e o mesmo aviso, e quem chamou continua com o mesmo handle.
import { createDomRibbon } from './ribbon-dom.js';
import type { BarContext, BarHandle, BarNoticeTone, RibbonConfig, RibbonFactory } from './types.js';

export function createRibbon(container: HTMLElement, cfg: RibbonConfig, ctx: BarContext): BarHandle {
  return ctx.ribbonEngine ? engineRibbon(ctx.ribbonEngine, container, cfg, ctx) : createDomRibbon(container, cfg, ctx);
}

function engineRibbon(factory: RibbonFactory, container: HTMLElement, cfg: RibbonConfig, ctx: BarContext): BarHandle {
  let state: 'starting' | 'engine' | 'dom' | 'gone' = 'starting';
  let failure: { why: unknown } | null = null;
  let notice: { content: HTMLElement; tone: BarNoticeTone | undefined } | null = null;
  let bar: BarHandle;

  const warn = (why: unknown): void => console.warn('[universal-office] The ribbon engine failed; the DOM ribbon takes its place.', why);

  const lost = (why?: unknown): void => {
    // ainda dentro da fábrica: quem decide é o fim da criação, abaixo
    if (state === 'starting') { failure ??= { why }; return; }
    if (state !== 'engine') return;
    state = 'dom';
    warn(why);
    const old = bar;
    const root = old.el.getRootNode() as Document | ShadowRoot;
    const focused = root.activeElement;
    // marca o lugar entre os irmãos (barra de fórmulas, régua…); o motor sai ANTES
    // de a nova nascer: um widget pode devolver sempre o mesmo elemento
    const mark = document.createComment('');
    old.el.before(mark);
    discard(old);
    bar = createDomRibbon(container, cfg, ctx);
    mark.replaceWith(bar.el);
    if (notice) bar.setNotice(notice.content, notice.tone);
    // o foco estava na faixa ou numa camada dela e saiu junto: volta ao documento
    if (focused && (!focused.isConnected || root.activeElement !== focused)) ctx.after();
  };

  // o que uma fábrica que falha no meio deixou pendurado sai junto
  const parents = [container, ctx.layer];
  const before = new Set<Node>(parents.flatMap((p) => [...p.childNodes]));
  let made: BarHandle | null = null;
  try {
    made = factory(container, cfg, ctx, lost);
  } catch (why) {
    failure = { why };
  }
  if (made && !failure) {
    bar = made;
    state = 'engine';
  } else {
    state = 'dom';
    warn(failure?.why);
    if (made) discard(made);
    for (const p of parents) for (const n of [...p.childNodes]) if (!before.has(n)) p.removeChild(n);
    bar = createDomRibbon(container, cfg, ctx);
  }

  return {
    get el() { return bar.el; },
    sync: () => bar.sync(),
    relayout: () => bar.relayout(),
    setNotice: (content, tone) => {
      notice = content ? { content, tone } : null;
      bar.setNotice(content, tone);
    },
    destroy: () => { state = 'gone'; bar.destroy(); },
  };
}

/** Desmonta a barra de um motor que já falhou: o destroy dele também pode falhar. */
function discard(bar: BarHandle): void {
  try { bar.destroy(); } catch { /* o motor já não responde */ }
  bar.el.remove();
}
