"""What Excel printed, as text: the `!print` record of the sheet area (core/crates/uo-conformance/src/sheet/print.rs).

    python -I excel-pages.py <out dir> <file.pdf> [...]     <out dir>/<name>.print each

Reads the PDFs of Workbook.ExportAsFixedFormat (Excel 365, "Microsoft Print to PDF"), with what Excel's own files show:
the text of cells is marked /P, the one of shapes /Span with a language, the one of charts /Artifact inside the box of the
chart, headers and footers /Artifact in a box that reaches into the margins; the cells are painted before the first
drawing, which starts with a /P that clips to the panes; an edge is a filled strip (and a hairline over it, not written
here). Every run on the page is written: nothing is sampled. Left out: a run that is whole beside the page (Excel writes the
text that overflows a cell on every page of its columns; `sparse` has three such characters), the fonts, the form of an
outline.

Needs pdfminer.six and pypdfium2.
"""
import math
import os
import sys

import pypdfium2 as pdfium
import pypdfium2.raw as raw
from pdfminer.pdfdevice import PDFTextDevice
from pdfminer.pdfinterp import PDFPageInterpreter, PDFResourceManager
from pdfminer.pdfpage import PDFPage
from pdfminer.utils import apply_matrix_pt, mult_matrix

# a strip up to this wide (pt) is an edge, a wider one a fill
EDGE = 3.1
# pieces of an edge this near (pt) are one line: the dashes of a dashed one
GAP = 3.6
# a piece as long as it is wide goes across, whatever a rounding makes of it
SQUARE = 0.02
# the hairline Excel draws over the strip of every edge
HAIRLINE = 0.15


def r2(x):
    return round(x * 100) / 100


def text_number(x):
    s = f'{x:.2f}'.rstrip('0').rstrip('.')
    return '0' if s == '-0' else s


def hexa(c):
    """A colour as rrggbb; `g` for a gradient or a pattern."""
    c = [c] if isinstance(c, (int, float)) else list(c or [0]) if isinstance(c, (tuple, list, type(None))) else ['g']
    if not all(isinstance(v, (int, float)) for v in c):
        return 'g'
    return '%02x%02x%02x' % tuple(round(max(0, min(1, v)) * 255) for v in (c * 3 if len(c) == 1 else c[:3]))


class Block:
    """A marked piece of the content."""

    def __init__(self, tag):
        self.tag, self.text, self.hairline, self.clips, self.paints, self.drawing = tag, False, None, False, False, False


def classify(blocks):
    """Tells the blocks of the drawings from the ones of the cells: every pane has its cells, their edges, its drawings."""
    # what comes before the first text is the fills of the cells, unless no cell has a text
    cells = not any(b.tag == 'P' and b.text for b in blocks)
    drawing = not any(b.tag == 'P' for b in blocks) or cells and any(b.text for b in blocks)
    for b in blocks:
        cells = cells or b.tag == 'P' and b.text or b.hairline
        if b.tag == 'P':
            # not an underline nor a data bar (a pattern), which are the cells'
            drawing = cells and not b.text and (b.clips or b.paints or drawing)
        # the frame of the gridlines comes last
        b.drawing = b.tag == 'S' or drawing and not (b.tag == 'A' and b.hairline)


class Device(PDFTextDevice):
    """Glyphs, paths and what they are inside of, in the order of the content."""

    def __init__(self, rsrc):
        super().__init__(rsrc)
        self.bt, self.clip = 0, None
        self.start()

    def start(self):
        self.glyphs, self.paths, self.blocks = [], [], [Block('A')]

    def begin_tag(self, tag, props=None):
        name = tag.name if hasattr(tag, 'name') else str(tag)
        self.blocks.append(Block('S' if name == 'Span' and props and 'Lang' in props else 'A' if name == 'Artifact' else 'P'))

    def end_tag(self):
        self.blocks.append(Block('A'))

    def do_tag(self, tag, props=None):
        pass

    def render_char(self, matrix, font, fontsize, scaling, rise, cid, ncs, graphicstate):
        try:
            text = font.to_unichr(cid)
        except Exception:  # noqa: BLE001 - no /ToUnicode for the glyph
            text = f'(cid:{cid})'
        adv = font.char_width(cid) * fontsize * scaling
        self.glyphs.append((self.bt, text, matrix, adv, fontsize, font.fontname.split('+', 1)[-1], hexa(graphicstate.ncolor),
                            self.blocks[-1].tag, self.clip))
        self.blocks[-1].text = True
        return adv

    def paint_path(self, gstate, stroke, fill, evenodd, path):
        parts = []
        for op, *p in path:
            if op == 'h':
                continue
            points = [apply_matrix_pt(self.ctm, p[i:i + 2]) for i in range(0, len(p), 2)]
            if op == 'm' or not parts:
                parts.append([])
            if op == 'c' and parts[-1]:
                points = curve(parts[-1][-1][1][-1], *points)
            parts[-1].append((op, points))
        block = self.blocks[-1]
        if stroke:  # the edges of cells have no other stroke
            block.hairline = block.hairline is not False and not fill and gstate.linewidth < HAIRLINE
        block.paints |= stroke or hexa(gstate.ncolor) != 'g' and any(
            min(b[2] - b[0], b[3] - b[1]) > EDGE for b in (box([p for _, ps in part for p in ps]) for part in parts))
        self.paths.append((parts, hexa(gstate.scolor) if stroke else None, hexa(gstate.ncolor) if fill else None,
                           gstate.linewidth, self.clip, block, self.pen(gstate)))

    def pen(self, gstate):
        """The width of a line on the page, and the lengths of its dashes and gaps when it has them."""
        a, b, c, d = self.ctm[:4]
        scale = abs(a * d - b * c) ** .5
        return ' '.join(text_number(v * scale) for v in (gstate.linewidth, *(gstate.dash[0] if gstate.dash else ())))


class Interpreter(PDFPageInterpreter):
    """Follows the clip, which pdfminer leaves out."""

    def init_state(self, ctm):
        super().init_state(ctm)
        self.clips, self.clipping = [], False
        self.device.clip = None
        # a line is 1 wide until the page says otherwise; pdfminer begins with 0
        self.graphicstate.linewidth = 1

    def do_BT(self):
        self.device.bt += 1
        super().do_BT()

    def do_q(self):
        self.clips.append(self.device.clip)
        super().do_q()

    def do_Q(self):
        self.device.clip = self.clips.pop() if self.clips else None
        super().do_Q()

    def do_W(self):
        self.clipping = True

    def do_W_a(self):
        self.clipping = True

    def do_n(self):
        if self.clipping and self.curpath:
            p = [apply_matrix_pt(self.ctm, s[i:i + 2]) for s in self.curpath for i in range(1, len(s) - 1, 2)]
            b = [min(x for x, _ in p), min(y for _, y in p), max(x for x, _ in p), max(y for _, y in p)]
            c = self.device.clip
            self.device.clip = b if c is None else [max(b[0], c[0]), max(b[1], c[1]), min(b[2], c[2]), min(b[3], c[3])]
            self.device.blocks[-1].clips = True
        self.clipping = False
        super().do_n()


def curve(*p):
    """Where a cubic turns back, in x or in y, and its end: its box is theirs, not the one of the points that steer it."""
    turns = []
    for a, b, c, d in zip(*p):
        i, j, k = -a + 3 * b - 3 * c + d, 2 * (a - 2 * b + c), b - a
        if abs(i) < 1e-9:
            turns += [-k / j] if abs(j) > 1e-9 else []
        elif j * j >= 4 * i * k:
            turns += [(-j + sign * (j * j - 4 * i * k) ** .5) / (2 * i) for sign in (1, -1)]
    at = [((1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3) for t in sorted(turns) if 0 < t < 1]
    return [tuple(sum(m * q[i] for m, q in zip(ms, p)) for i in (0, 1)) for ms in at] + [p[3]]


def box(points):
    return [min(p[0] for p in points), min(p[1] for p in points), max(p[0] for p in points), max(p[1] for p in points)]


def runs(glyphs, h):
    """Consecutive glyphs of one text object on one baseline in one font: [text, x, base, size, style, tag, clip, end]."""
    out = []
    for bt, text, m, adv, size, font, color, tag, clip in glyphs:
        a, b, _, d, x, y = m
        size = r2(abs(d * size) if not b else size * (a * a + b * b) ** .5)
        angle = 0 if not b and a > 0 else 1
        style = ''.join(('b' if 'bold' in font.lower() else '', 'i' if 'italic' in font.lower() or 'oblique' in font.lower() else ''))
        turn = '' if not angle else 'r%d' % (round(math.degrees(math.atan2(-b, a))) % 360)
        base = h - y
        end = (x + adv * a, base - adv * b)
        l = out[-1] if out else None
        near = l and l['id'] == (bt, font, size, turn) and abs(l['end'][0] - x) + abs(l['end'][1] - base) < max(.6, size * .2)
        if near and (turn or abs(l['base'] - base) < .05):
            l['text'] += text
            l['end'] = end
        else:
            out.append({'id': (bt, font, size, turn), 'text': text, 'x': x, 'base': base, 'size': size, 'end': end, 'tag': tag,
                        'clip': clip, 'style': ' '.join(s for s in (style, turn, '' if color == '000000' else color) if s)})
    return out


def of_drawing(run, w, h, cells):
    """Whether Excel wrote the text for a shape or a chart (see the module)."""
    if run['tag'] != 'A':
        return run['tag'] == 'S'
    c = run['clip']
    if c is None or not cells:
        return not (c and c[0] <= .01 and c[1] <= .01 and c[2] >= w - .01)
    # a header or footer: its box holds the ones of the cells whole, the box of a chart does not
    return not (c[1] <= min(k[1] for k in cells) and c[3] >= max(k[3] for k in cells) and c[3] - c[1] > h * .8)


def in_clip(run):
    c = run['clip']
    a, b = sorted((run['x'], run['end'][0]))
    turned = run['size'] if abs(run['end'][1] - run['base']) > .1 else 0
    return c is None or a - turned < c[2] and b + turned > c[0]


def merge(spans, gap):
    """(start, end) joined: [start, end, whether it is dashed]: more gaps than one for each 12 pt, where Excel draws an
    edge cell by cell and pane by pane."""
    out = []
    for a, b in sorted(spans):
        if out and a - out[-1][1] <= gap:
            out[-1][2] += a - out[-1][1] > .3
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b, 0])
    return [[a, b, gaps > 1 and gaps * 12 > b - a] for a, b, gaps in out]


def edges(strips):
    """The edges of the cells: {(h|v, colour, width, dashed, start, end): [positions]}."""
    at = {}
    for kind, color, width, pos, a, b in strips:
        at.setdefault((kind, color, round(width, 1), round(pos, 1)), []).append((a, b, pos))
    out = {}
    for (kind, color, width, _), s in at.items():
        for a, b, dashed in merge([x[:2] for x in s], GAP):
            out.setdefault((kind, color, width, dashed, round(a, 1), round(b, 1)), set()).add(round(s[0][2], 1))
    return out


def paints(paths, w, h):
    """The cells' fills and edges, and the parts the drawings paint."""
    fills, strips, shapes = [], [], []
    for parts, stroke, fill, width, clip, block, pen in paths:
        for part in parts:
            points = [p for _, ps in part for p in ps]
            whole = box(points)
            b = whole
            if clip:
                b = [max(b[0], clip[0]), max(b[1], clip[1]), min(b[2], clip[2]), min(b[3], clip[3])]
            # outside of the clip, or only a sliver of it at the border
            if any(b[i + 2] - b[i] < min(.05, whole[i + 2] - whole[i]) for i in (0, 1)):
                continue
            b = [b[0], h - b[3], b[2], h - b[1]]
            if block.drawing:
                # the hairline is under the fill of a chart
                for kind, color in (('f', fill), ('s', stroke if width >= HAIRLINE else None)):
                    if color is not None:
                        shapes.append((kind, color if kind == 'f' else f'{color} {pen}', *b))
                continue
            dx, dy = b[2] - b[0], b[3] - b[1]
            if fill is not None:
                if min(dx, dy) < .03:
                    continue
                if min(dx, dy) > EDGE:
                    fills.append((fill, *b))
                elif dy <= dx + SQUARE:
                    strips.append(('h', fill, dy, (b[1] + b[3]) / 2, b[0], b[2]))
                else:
                    strips.append(('v', fill, dx, (b[0] + b[2]) / 2, b[1], b[3]))
            elif stroke is not None and width > HAIRLINE:
                strips.append(('h', stroke, width, b[1], b[0], b[2]) if dy <= dx else ('v', stroke, width, b[0], b[1], b[3]))
    return gradients(fills, strips), strips, shapes


def gradients(fills, strips):
    """Takes the gradients, which Excel paints in strips of one colour next to each other, out of the edges."""
    keep, one = [], []

    def flush():
        if len(one) < 8:
            keep.extend(one)
        else:
            side = sorted([one[0][3], one[-1][3]])
            box_ = (one[0][4], side[0], one[0][5], side[1])
            fills.append(('g', *(box_ if one[0][0] == 'h' else (side[0], one[0][4], side[1], one[0][5]))))
        one.clear()

    for s in strips:
        l = one[-1] if one else None
        if not (l and l[0] == s[0] and l[1] != s[1] and l[4:] == s[4:] and abs(abs(l[3] - s[3]) - (l[2] + s[2]) / 2) < .1):
            flush()
        one.append(s)
    flush()
    strips[:] = keep
    return fills


def joined(fills):
    """Boxes of one colour that share a whole side are one."""
    out = [list(f) for f in fills]
    for lo, hi, a, b in ((1, 3, 2, 4), (2, 4, 1, 3)):  # side by side, then one over the other
        done = {}
        for f in sorted(out, key=lambda f: f[lo]):
            last = done.setdefault((f[0], round(f[a], 1), round(f[b], 1)), [])
            if last and f[lo] - last[-1][hi] < .1:
                last[-1][hi] = max(last[-1][hi], f[hi])
            else:
                last.append(f)
        out = [f for l in done.values() for f in l]
    return out


def field(s):
    return s.replace('\\', '\\\\').replace('\t', '\\t').replace('\n', '\\n').replace('\r', '\\r')


def pictures(path):
    """Per page, the images and the forms (vector metafiles: 0 0 pixels) as `i` lines."""
    out = []
    pdf = pdfium.PdfDocument(path)
    try:
        for page in pdf:
            h, lines = page.get_size()[1], []
            for o in page.get_objects(max_depth=4):
                if o.type not in (raw.FPDF_PAGEOBJ_IMAGE, raw.FPDF_PAGEOBJ_FORM):
                    continue
                l, b, r, t = o.get_bounds()
                px = (0, 0)
                if o.type == raw.FPDF_PAGEOBJ_IMAGE:
                    m = o.get_metadata()
                    px = (m.width, m.height)
                lines.append(' '.join([*map(text_number, (l, h - t, r, h - b)), *map(str, px)]))
            out.append(['i ' + l for l in lines])
    finally:
        pdf.close()
    return out


def lines_of(found):
    """Runs as `BASE SIZE [STYLE]<tab>X TEXT …`; an X that the line above has at the same place is `=`."""
    at, out, above = {}, [], []
    for r in found:
        head = ' '.join(x for x in (text_number(r2(r['base'])), text_number(r['size']), r['style']) if x)
        at.setdefault(head, []).append((text_number(r2(r['x'])), field(r['text'])))
    for head, rs in at.items():
        out.append('\t'.join([head] + ['%s %s' % ('=' if k < len(above) and above[k] == x else x, t) for k, (x, t) in enumerate(rs)]))
        above = [x for x, _ in rs]
    return out


def record(path):
    out = []
    images = pictures(path)
    rsrc = PDFResourceManager()
    device = Device(rsrc)
    interpreter = Interpreter(rsrc, device)
    with open(path, 'rb') as f:
        for n, p in enumerate(PDFPage.get_pages(f)):
            box_ = p.mediabox
            w, h = box_[2] - box_[0], box_[3] - box_[1]
            device.start()
            interpreter.process_page(p)
            classify(device.blocks)
            out.append(f'page {text_number(w)} {text_number(h)}')
            found = [r for r in runs(device.glyphs, h) if r['text'].strip() and r['x'] < w and max(r['x'], r['end'][0]) > 0]
            cells = [r['clip'] for r in found if r['tag'] == 'P' and r['clip']]
            drawn = [r for r in found if of_drawing(r, w, h, cells)]
            out += lines_of([r for r in found if r not in drawn])
            # Excel also writes the texts of a chart next to the part of it that is on the page; the clip hides them
            out += ['d ' + l for l in lines_of([r for r in drawn if in_clip(r)])]
            fills, strips, shapes = paints(device.paths, w, h)
            by = {}
            for c, *b in joined(fills):
                by.setdefault(c, []).append(' '.join(text_number(round(v, 1)) for v in b))
            out += ['\t'.join(['f ' + c] + b) for c, b in by.items()]
            for (kind, color, width, dashed, a, b), pos in edges(strips).items():
                style = ' '.join(x for x in (kind, text_number(width), 'dashed' if dashed else '', '' if color == '000000' else color) if x)
                out.append(f'{style}\t{text_number(a)} {text_number(b)}\t' + ' '.join(text_number(v) for v in sorted(pos)))
            by = {}
            for kind, c, *b in shapes:
                by.setdefault((kind, c), []).append(' '.join(text_number(round(v, 1)) for v in b))
            out += ['\t'.join([f'p {k} {c}'] + b) for (k, c), b in by.items()]
            out += images[n]
    return '\n'.join(out) + '\n'


def main(args):
    if len(args) < 2:
        sys.exit(__doc__)
    for path in args[1:]:
        name = os.path.splitext(os.path.basename(path))[0]
        text = record(path)
        with open(os.path.join(args[0], name + '.print'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)


if __name__ == '__main__':
    main(sys.argv[1:])
