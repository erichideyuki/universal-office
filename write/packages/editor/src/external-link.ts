// Ctrl+clique num hiperlink do documento: só http, https e mailto saem do
// editor, numa aba nova sem `window.opener` (tabnabbing) nem Referer (a URL da
// página do hospedeiro não vaza para o destino). O esquema não diferencia
// maiúsculas (RFC 3986; o Word abre `HTTPS://`); javascript:, file: e o resto
// não abrem (gate SEC2, core/docs/modules/uo-docx-d3.md §9).

/** Esquemas que o Ctrl+clique abre fora do editor. */
export const EXTERNAL_LINK = /^(https?|mailto):/i;

/** Recursos da janela nova: sem opener e sem Referer. */
export const EXTERNAL_LINK_FEATURES = 'noopener,noreferrer';

/** Abre o destino externo; falso (sem abrir) para qualquer outro esquema ou âncora interna. */
export function openExternalLink(
  url: string,
  open: (url: string, target: string, features: string) => unknown = (u, t, f) => window.open(u, t, f),
): boolean {
  if (!EXTERNAL_LINK.test(url)) return false;
  open(url, '_blank', EXTERNAL_LINK_FEATURES);
  return true;
}

/** The part of the host (`element.host`) that follows the other links. */
export interface LinkHost {
  /**
   * A document hyperlink the component does not open by itself (any scheme other than http/https/mailto, a file path,
   * a relative address): the host decides (the desktop app shows Word's hyperlink security notice first). Without it the
   * link does not open.
   */
  openLink?(url: string): unknown;
}

/** Ctrl+click on a link the editor does not open itself: handed to `host.openLink`; false = no host hook (nothing opens). */
export function openHostLink(host: LinkHost | null | undefined, url: string): boolean {
  const target = url.trim();
  if (!host?.openLink || !target || target.startsWith('#')) return false;
  try {
    // the host's answer (a promise in the desktop app) is not the editor's business
    void Promise.resolve(host.openLink(target)).catch(() => undefined);
  } catch { /* a throwing host does not break the click */ }
  return true;
}
