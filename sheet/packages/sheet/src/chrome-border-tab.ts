// Format Cells › Border: Excel's Border tab. A line style and colour (the pen), the None / Outline / Inside presets, a
// toggle per edge (the range's four sides, the lines inside it, the two diagonals) and a preview. Only the edges the user
// changed are applied; the engine draws them (`setBorderEdges`), this file only shows the state it reads (`getBorderState`).
import { symbol } from '@universal-office/ui';
import {
  BORDER_EDGE_KEYS, BORDER_LINE_STYLES, type BorderEdgeKey, type BorderEdges, type BorderLineStyle, type BorderPen, type BorderState,
  type UniversalSheetElement,
} from './universal-sheet.js';

type Lbl = { en: string; pt: string; es: string };
type Edge = BorderPen | null | 'mixed';

const SVG = 'http://www.w3.org/2000/svg';

/** Stroke width and dash of each line style in the previews (screen pixels, close to Excel's drawing). */
const LOOK: Record<BorderLineStyle, { w: number; dash?: string; double?: boolean }> = {
  hair: { w: 1, dash: '1 1' },
  dotted: { w: 1, dash: '2 2' },
  dashDotDot: { w: 1, dash: '6 2 2 2 2 2' },
  dashDot: { w: 1, dash: '6 2 2 2' },
  dashed: { w: 1, dash: '4 2' },
  thin: { w: 1 },
  mediumDashDotDot: { w: 2, dash: '6 2 2 2 2 2' },
  slantDashDot: { w: 2, dash: '8 2 3 2' },
  mediumDashDot: { w: 2, dash: '8 3 3 3' },
  mediumDashed: { w: 2, dash: '6 3' },
  medium: { w: 2 },
  thick: { w: 3 },
  double: { w: 1, double: true },
};

const STYLE_LABEL: Record<BorderLineStyle, Lbl> = {
  hair: { en: 'Hairline', pt: 'Linha fina', es: 'Línea fina' },
  dotted: { en: 'Dotted', pt: 'Pontilhada', es: 'Punteada' },
  dashDotDot: { en: 'Dash dot dot', pt: 'Traço ponto ponto', es: 'Guion punto punto' },
  dashDot: { en: 'Dash dot', pt: 'Traço ponto', es: 'Guion punto' },
  dashed: { en: 'Dashed', pt: 'Tracejada', es: 'Discontinua' },
  thin: { en: 'Thin', pt: 'Fina', es: 'Delgada' },
  mediumDashDotDot: { en: 'Medium dash dot dot', pt: 'Traço ponto ponto média', es: 'Guion punto punto mediana' },
  slantDashDot: { en: 'Slanted dash dot', pt: 'Traço ponto inclinada', es: 'Guion punto inclinada' },
  mediumDashDot: { en: 'Medium dash dot', pt: 'Traço ponto média', es: 'Guion punto mediana' },
  mediumDashed: { en: 'Medium dashed', pt: 'Tracejada média', es: 'Discontinua mediana' },
  medium: { en: 'Medium', pt: 'Média', es: 'Mediana' },
  thick: { en: 'Thick', pt: 'Espessa', es: 'Gruesa' },
  double: { en: 'Double', pt: 'Dupla', es: 'Doble' },
};

const EDGE_LABEL: Record<BorderEdgeKey, Lbl> = {
  top: { en: 'Top border', pt: 'Borda superior', es: 'Borde superior' },
  insideH: { en: 'Inside horizontal border', pt: 'Borda horizontal interna', es: 'Borde horizontal interior' },
  bottom: { en: 'Bottom border', pt: 'Borda inferior', es: 'Borde inferior' },
  left: { en: 'Left border', pt: 'Borda esquerda', es: 'Borde izquierdo' },
  insideV: { en: 'Inside vertical border', pt: 'Borda vertical interna', es: 'Borde vertical interior' },
  right: { en: 'Right border', pt: 'Borda direita', es: 'Borde derecho' },
  diagUp: { en: 'Diagonal up border', pt: 'Borda diagonal para cima', es: 'Borde diagonal ascendente' },
  diagDown: { en: 'Diagonal down border', pt: 'Borda diagonal para baixo', es: 'Borde diagonal descendente' },
};

const EDGE_ICON: Record<BorderEdgeKey, string> = {
  top: 'border_top', insideH: 'border_horizontal', bottom: 'border_bottom', left: 'border_left', insideV: 'border_vertical',
  right: 'border_right', diagUp: '╱', diagDown: '╲',
};

const same = (a: Edge, b: Edge): boolean =>
  a === b || (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null && a.style === b.style && a.color.toUpperCase() === b.color.toUpperCase());

/** Draws one border line on `svg` (grey and thin when the edge is mixed). */
function stroke(svg: SVGSVGElement, x1: number, y1: number, x2: number, y2: number, e: Edge): void {
  if (!e) return;
  const look = e === 'mixed' ? { w: 1 } : LOOK[e.style] ?? { w: 1 };
  const color = e === 'mixed' ? '#9e9e9e' : e.color;
  const one = (dx: number, dy: number): void => {
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(x1 + dx));
    l.setAttribute('y1', String(y1 + dy));
    l.setAttribute('x2', String(x2 + dx));
    l.setAttribute('y2', String(y2 + dy));
    l.setAttribute('stroke', color);
    l.setAttribute('stroke-width', String(look.w));
    if ('dash' in look && look.dash) l.setAttribute('stroke-dasharray', look.dash);
    svg.appendChild(l);
  };
  if ('double' in look && look.double) {
    // two thin lines 1.5 px each side of the edge, across its direction
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = (-(y2 - y1) / len) * 1.5;
    const ny = ((x2 - x1) / len) * 1.5;
    one(nx, ny);
    one(-nx, -ny);
  } else one(0, 0);
}

function svgBox(w: number, h: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}

/**
 * The Border tab of Format Cells. `tx` translates a label. `changes()` gives the edges the user changed (empty: nothing to do).
 */
export function borderPane(el: UniversalSheetElement, tx: (l: Lbl) => string, initialColor: string): { el: HTMLElement; changes(): BorderEdges } {
  const start: BorderState = el.getBorderState();
  const now: Record<BorderEdgeKey, Edge> = Object.fromEntries(BORDER_EDGE_KEYS.map((k) => [k, start[k]])) as Record<BorderEdgeKey, Edge>;
  // the engine's range (cut at the used area; one merged cell is one cell) says whether there are inside lines
  const oneRow = !start.multiRow;
  const oneCol = !start.multiCol;
  const disabled = (k: BorderEdgeKey): boolean => (k === 'insideH' && oneRow) || (k === 'insideV' && oneCol);
  let style: BorderLineStyle = 'thin';
  let color = /^#[0-9a-f]{6}$/i.test(initialColor) ? initialColor.toUpperCase() : '#000000';
  const pen = (): BorderPen => ({ style, color });

  const pane = document.createElement('div');
  pane.className = 'us-fmt-pane us-bd';

  // Line: style list and colour
  const linePart = document.createElement('div');
  linePart.className = 'us-bd-line';
  const styleHead = document.createElement('div');
  styleHead.className = 'us-bd-head';
  styleHead.textContent = tx({ en: 'Style:', pt: 'Estilo:', es: 'Estilo:' });
  const list = document.createElement('div');
  list.className = 'us-bd-styles';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', tx({ en: 'Line style', pt: 'Estilo da linha', es: 'Estilo de línea' }));
  const styleButtons = new Map<BorderLineStyle, HTMLButtonElement>();
  const syncStyles = (): void => { for (const [k, b] of styleButtons) b.setAttribute('aria-selected', String(k === style)); };
  for (const s of BORDER_LINE_STYLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'us-bd-style';
    b.setAttribute('role', 'option');
    b.title = tx(STYLE_LABEL[s]);
    b.setAttribute('aria-label', b.title);
    const sv = svgBox(64, 10);
    stroke(sv, 2, 5, 62, 5, { style: s, color: 'currentColor' });
    b.appendChild(sv);
    b.addEventListener('click', () => { style = s; syncStyles(); });
    styleButtons.set(s, b);
    list.appendChild(b);
  }
  syncStyles();
  const colorIn = document.createElement('input');
  colorIn.type = 'color';
  colorIn.value = color.toLowerCase();
  colorIn.setAttribute('aria-label', tx({ en: 'Line color', pt: 'Cor da linha', es: 'Color de línea' }));
  colorIn.addEventListener('input', () => { color = colorIn.value.toUpperCase(); });
  const colorHead = document.createElement('div');
  colorHead.className = 'us-bd-head';
  colorHead.textContent = tx({ en: 'Color:', pt: 'Cor:', es: 'Color:' });
  linePart.append(styleHead, list, colorHead, colorIn);

  // Presets, edge toggles and preview
  const right = document.createElement('div');
  right.className = 'us-bd-right';
  const presets = document.createElement('div');
  presets.className = 'us-bd-presets';
  const preview = svgBox(160, 110);
  preview.classList.add('us-bd-preview');
  const toggles = new Map<BorderEdgeKey, HTMLButtonElement>();

  const redraw = (): void => {
    preview.replaceChildren();
    const [x1, y1, x2, y2] = [20, 15, 140, 95];
    const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
    // grey corner marks where the cells are, as Excel's preview
    const marks: [number, number][] = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]];
    if (!oneCol) marks.push([mx, y1], [mx, y2]);
    if (!oneRow) marks.push([x1, my], [x2, my]);
    for (const [x, y] of marks) {
      const c = document.createElementNS(SVG, 'path');
      c.setAttribute('d', `M${x - 4} ${y}H${x + 4}M${x} ${y - 4}V${y + 4}`);
      c.setAttribute('stroke', '#bdbdbd');
      c.setAttribute('stroke-width', '1');
      preview.appendChild(c);
    }
    stroke(preview, x1, y1, x2, y1, now.top);
    stroke(preview, x1, y2, x2, y2, now.bottom);
    stroke(preview, x1, y1, x1, y2, now.left);
    stroke(preview, x2, y1, x2, y2, now.right);
    if (!oneRow) stroke(preview, x1, my, x2, my, now.insideH);
    if (!oneCol) stroke(preview, mx, y1, mx, y2, now.insideV);
    const xs = oneCol ? [x1, x2] : [x1, mx, x2];
    const ys = oneRow ? [y1, y2] : [y1, my, y2];
    for (let i = 0; i + 1 < xs.length; i++) {
      for (let j = 0; j + 1 < ys.length; j++) {
        const [l, r, t, b] = [xs[i]!, xs[i + 1]!, ys[j]!, ys[j + 1]!];
        stroke(preview, l, b, r, t, now.diagUp);
        stroke(preview, l, t, r, b, now.diagDown);
      }
    }
    for (const [k, b] of toggles) {
      const v = now[k];
      b.setAttribute('aria-pressed', v === 'mixed' ? 'mixed' : String(v !== null));
    }
  };

  const preset = (id: string, label: Lbl, icon: string, run: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'us-bd-preset';
    b.dataset.preset = id;
    const ic = document.createElement('span');
    ic.innerHTML = symbol(icon);
    const tl = document.createElement('span');
    tl.textContent = tx(label);
    b.append(ic, tl);
    b.addEventListener('click', () => { run(); redraw(); });
    return b;
  };
  presets.append(
    preset('none', { en: 'None', pt: 'Nenhuma', es: 'Ninguno' }, 'border_clear', () => { for (const k of BORDER_EDGE_KEYS) now[k] = null; }),
    preset('outline', { en: 'Outline', pt: 'Contorno', es: 'Contorno' }, 'border_outer', () => { for (const k of ['top', 'bottom', 'left', 'right'] as const) now[k] = pen(); }),
    preset('inside', { en: 'Inside', pt: 'Interna', es: 'Interior' }, 'border_inner', () => { if (!oneRow) now.insideH = pen(); if (!oneCol) now.insideV = pen(); }),
  );
  presets.lastElementChild!.toggleAttribute('disabled', oneRow && oneCol);

  const edgeRow = document.createElement('div');
  edgeRow.className = 'us-bd-edges';
  for (const k of ['top', 'insideH', 'bottom', 'diagUp', 'left', 'insideV', 'right', 'diagDown'] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'us-bd-edge';
    b.dataset.edge = k;
    b.title = tx(EDGE_LABEL[k]);
    b.setAttribute('aria-label', b.title);
    const ic = document.createElement('span');
    if (k.startsWith('diag')) { ic.className = 'us-bd-diag'; ic.textContent = EDGE_ICON[k]; } else ic.innerHTML = symbol(EDGE_ICON[k]);
    b.appendChild(ic);
    b.disabled = disabled(k);
    // as Excel: an edge already drawn with the current pen is cleared, any other state takes the pen
    b.addEventListener('click', () => {
      now[k] = same(now[k], pen()) ? null : pen();
      // the file keeps one diagonal line for both directions: a drawn diagonal gives its pen to the other one
      const other = k === 'diagUp' ? 'diagDown' : k === 'diagDown' ? 'diagUp' : null;
      if (other && now[k] && now[other] && now[other] !== 'mixed') now[other] = pen();
      redraw();
    });
    toggles.set(k, b);
    edgeRow.appendChild(b);
  }
  const note = document.createElement('div');
  note.className = 'us-bd-note';
  note.textContent = tx({
    en: 'Pick a style and a color, then click a preset or an edge.',
    pt: 'Escolha um estilo e uma cor e clique em uma predefinição ou em uma borda.',
    es: 'Elija un estilo y un color y haga clic en un preajuste o en un borde.',
  });
  right.append(presets, preview, edgeRow, note);
  pane.append(linePart, right);
  redraw();

  return {
    el: pane,
    changes: () => {
      const out: BorderEdges = {};
      for (const k of BORDER_EDGE_KEYS) {
        const v = now[k];
        if (v === 'mixed' || same(v, start[k]) || disabled(k)) continue;
        out[k] = v;
      }
      return out;
    },
  };
}
