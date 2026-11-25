# The page geometry of a PDF for the Excel print-layout oracle (record core/docs/modules/uo-xlsx.md "Print pagination —
# Excel measured (as built)"): per page the media box, the text runs (consecutive glyphs on one baseline with one font
# and size: text, origin x of the first glyph, baseline from the TOP of the page, size, font name without the subset
# tag) and the painted rectangles/lines (fill/stroke, bounds from the top). pdfminer.six, no layout analysis: glyphs
# in content-stream order. Usage:
#
#   python -I core/crates/uo-xlsx/tools/pdf-geom.py <in.pdf> [<in2.pdf> ...] > out.json   (one JSON object per file)
import json
import sys

from pdfminer.converter import PDFPageAggregator
from pdfminer.layout import LTChar, LTCurve, LTFigure, LTLine, LTRect
from pdfminer.pdfinterp import PDFPageInterpreter, PDFResourceManager
from pdfminer.pdfpage import PDFPage


class Dev(PDFPageAggregator):
    """Tags every glyph with the text object (BT … ET) it was shown in: a run never spans two text objects."""
    bt = 0

    def render_char(self, *a, **k):
        adv = super().render_char(*a, **k)
        self.cur_item._objs[-1].bt = self.bt
        return adv


class Interp(PDFPageInterpreter):
    def do_BT(self):
        self.device.bt += 1
        super().do_BT()


def r2(x):
    return round(x * 100) / 100


def walk(objs):
    for o in objs:
        if isinstance(o, LTFigure):
            yield from walk(o)
        else:
            yield o


def page_geom(page, h):
    runs = []
    shapes = []
    cur = None
    for o in walk(page):
        if isinstance(o, LTChar):
            m = o.matrix
            size = r2(o.size)
            font = o.fontname.split('+', 1)[-1]
            x, base = m[4], h - m[5]
            if cur and cur['bt'] == o.bt and cur['font'] == font and cur['size'] == size and abs(cur['base'] - base) < 0.05 and abs(cur['end'] - x) < max(0.6, size * 0.2):
                cur['text'] += o.get_text()
                cur['end'] = x + o.adv * (m[0] if m[0] else 1)
            else:
                if cur:
                    runs.append(cur)
                cur = {'bt': o.bt, 'text': o.get_text(), 'x': x, 'base': base, 'size': size, 'font': font, 'end': x + o.adv * (m[0] if m[0] else 1)}
        elif isinstance(o, (LTRect, LTLine, LTCurve)):
            shapes.append([r2(o.x0), r2(h - o.y1), r2(o.x1), r2(h - o.y0), r2(o.linewidth) if o.stroke else None,
                           (list(o.non_stroking_color) if isinstance(o.non_stroking_color, (list, tuple)) else o.non_stroking_color) if o.fill else None])
    if cur:
        runs.append(cur)
    return [[r['text'], r2(r['x']), r2(r['base']), r['size'], r['font'], r2(r['end'])] for r in runs], shapes


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    for path in sys.argv[1:]:
        pages = []
        rsrc = PDFResourceManager()
        dev = Dev(rsrc, laparams=None)
        interp = Interp(rsrc, dev)
        with open(path, 'rb') as f:
            for p in PDFPage.get_pages(f):
                box = p.mediabox
                interp.process_page(p)
                runs, shapes = page_geom(dev.get_result(), box[3])
                pages.append({'w': r2(box[2] - box[0]), 'h': r2(box[3] - box[1]), 'runs': runs, 'shapes': shapes})
        print(json.dumps({'file': path.replace('\\', '/').rsplit('/', 1)[-1], 'pages': pages}, ensure_ascii=False))


main()
