// Gate W5: the session's revision view as layout options, for the PDF of an edited document laid out from its saved bytes
// (the PDF worker, or the calling thread's fallback). No imports: the uo-wasm node tests import it as is.

/** `LayoutOptions.revisionView` of the engine's JS side (js/write.d.ts). */
export interface SessionRevisionView {
  mode: 'final' | 'simple' | 'all' | 'original';
  insDel: boolean;
  formatting: boolean;
  authors: string[] | null;
  order: string[];
}

/**
 * What the session's own layout uses (uo-wasm session/layout.rs `revision_view`): the Display for Review mode, the "Show Markup"
 * filters and the author order the tracked-change colours come from — the session's, which a saved and reopened document does
 * not keep — so the PDF has the screen's marks and colours.
 */
export function sessionRevisionView(session: { query(op: { t: string }): unknown }): SessionRevisionView {
  // an answer's `v`, else the answer without `t` (rust-review-core.ts `q`)
  const query = <T>(t: string): T | undefined => {
    try {
      const a = session.query({ t }) as Record<string, unknown>;
      if ('v' in a) return a['v'] as T;
      const { t: _t, ...rest } = a;
      return rest as T;
    } catch { return undefined; }
  };
  const mode = ({ all: 'all', simple: 'simple', none: 'final', original: 'original' } as const)[query<string>('markupMode') as 'all'] ?? 'all';
  const m = query<{ insDel?: boolean; formatting?: boolean; authors?: string[] | null }>('markupOptions');
  const order = query<string[]>('revisionAuthors');
  return {
    mode,
    insDel: m?.insDel !== false,
    formatting: m?.formatting !== false,
    authors: Array.isArray(m?.authors) ? [...m.authors] : null,
    order: Array.isArray(order) ? [...order] : [],
  };
}
