// O topo da RIBBON: a linha de título (acesso rápido, título, ações à direita) e
// a faixa de aviso. É o mesmo DOM nas duas faixas de opções — a de DOM
// (ribbon-dom.ts) e a desenhada por um motor (BarContext.ribbonEngine) —, para o
// campo do título, o setNotice e a área de arrastar da janela (.uo-wco) valerem igual.
import { renderItem, titleClass, type RenderedItem } from './items.js';
import { createNoticeRegion } from './notice.js';
import type { BarContext, BarHandle, RibbonConfig } from './types.js';

export interface RibbonHead {
  titlebar: HTMLElement;
  /** a faixa de aviso (oculta até ter conteúdo), logo abaixo da linha de título */
  notice: HTMLElement;
  sync(): void;
  setNotice: BarHandle['setNotice'];
}

export function createRibbonHead(cfg: Pick<RibbonConfig, 'title' | 'qat' | 'trailing'>, ctx: BarContext): RibbonHead {
  const titlebar = document.createElement('div');
  titlebar.className = 'uo-titlebar';
  titlebar.setAttribute('part', 'titlebar');
  const synced: RenderedItem[] = [];
  const qat = document.createElement('div');
  qat.className = 'uo-qat';
  for (const it of cfg.qat ?? []) {
    const r = renderItem(it, ctx);
    qat.appendChild(r.el);
    synced.push(r);
  }
  titlebar.appendChild(qat);
  if (cfg.title) {
    const t = renderItem(cfg.title, ctx);
    const cls = titleClass(t.el);
    if (cls) t.el.classList.add(cls);
    titlebar.appendChild(t.el);
    synced.push(t);
  }
  const sp = document.createElement('span');
  sp.className = 'uo-spacer';
  titlebar.appendChild(sp);
  for (const it of cfg.trailing ?? []) {
    const r = renderItem(it, ctx);
    titlebar.appendChild(r.el);
    synced.push(r);
  }
  const notice = createNoticeRegion();
  return {
    titlebar,
    notice: notice.el,
    sync: () => { for (const r of synced) r.sync(); },
    setNotice: notice.set,
  };
}
