"""What PowerPoint drew, as text: the `!office` record of the slides area of the conformance corpus.

    python -I pptx-extract.py record <file.pdf> [...]              the record on stdout
    python -I pptx-extract.py records <out dir> <file.pdf> [...]   <out dir>/<name>.office each

A content stream interpreter over pypdf: no pixels, no font files. `core/crates/uo-conformance/src/slides.rs` reads the
UniversalOffice PDF by the same rules, and the comparison is between the two readings.

    page W H [PAINT]                      a page, in points, and its background when it is not plain white
    clock YYYYMMDDHHMMSS                  when PowerPoint wrote the file (its automatic dates)
    n N NAME                              a font: its number in the lines below
    w N CHARS WIDTHS                      the advances (1/1000 em) of the characters drawn with a font of no open twin, so
                                          the text can be laid out without it (`\u2423` is the space); of a font with one,
                                          only of the characters the twin may lack. An Arabic letter also has its
                                          presentation forms: the width it has at the start, inside or at the end of a word
    c N CLUSTERS WIDTHS                   the same for the clusters of the Indic scripts (`,` between them), whose glyphs are
                                          not one for each character
    k N PAIRS VALUES                      its pair kerning (1/1000 em, closer is negative), from where it put the glyphs; the
                                          pairs with a space, the ones it did not always put alike
                                          and the scripts from Hebrew on are left out
    t Y X0 X1 SIZE PAINTS FONTS TEXT      a line of text: baseline, pen at its start and end, without spaces, left to right
                                          (`?`: it ends with a symbol that is a picture, whose advance is not known)
    r ANGLE X Y LEN SIZE PAINTS FONTS TEXT   a turned line: its angle (degrees, clockwise), where the baseline starts
    f X0 Y0 X1 Y1 PAINT [SHAPE]           a filled path: its box, cut to the clip
    s X0 Y0 X1 Y1 PAINT WIDTH [SHAPE]     a stroked path: the box of its geometry; `d` after the width: dashed
    i X0 Y0 X1 Y1 COLOURS [SHAPE]         a picture, or a path filled with one
    F, S, I                               the same for the shapes the letters of the line before are drawn with
    m X0 Y0 X1 Y1                         a picture of the text: an emoji
    e I N X0 X1                           the characters I to I+N of the line before, measured on their own (the oracles)
    a X0 Y0 X1 Y1 TARGET                  a link: `uri:<address>` or `page:<index>`

Numbers are from the top left of the page. PAINT is `rrggbb`, `g:<five colours>` (a gradient: what it is a
tenth inside the corners of the box and at its centre, in reading order), `g` (of a text), `tile` or `mesh`, with
`@<alpha %>` when it is not opaque. `-` as the paint of a text: it is drawn as shapes. PowerPoint draws the letters with a
gradient, an outline or an effect as filled paths, and a symbol of a font it does not embed as a picture, and writes the text
itself over them, transparent. The shapes of the letters follow the line (`F`, `S`, `I`), the pictures of the symbols are not
in the record. PAINTS and FONTS are one value, or
`value*count,...` over the characters; a font the file emboldens or slants by itself (fill and stroke, a skewed matrix) has
that in its name, as `Name,BoldItalic`. `=` stands for the value at the same place of the line of the same kind before it,
and `\=` is the text `=` itself (one more `\` when the text already has them). A mark (an accent, a vowel sign) is written
after the letter it is drawn on.

SHAPE is what is inside the box, `M,X,Y,C`, all in %: M the area of the path over the area of the box (of a stroke, its
length over the perimeter of the box), X and Y the mean place of that ink in the box, and C how far it follows the
diagonal (100: from the top left to the bottom right, -100: the other one). A plain rectangle, `100,50,50,0`, is not
written, nor is the shape of a box thinner than 2 pt. The clip counts: a picture cut to an ellipse has the shape of the
ellipse. COLOURS is the mean colour of a picture in the four quarters of its box, `rrggbb-rrggbb-rrggbb-rrggbb` in reading
order (one value when they are equal, `?` when the picture is not made of pixels), seen over magenta (`GROUND`) so that the
transparent parts count too and a white icon is not nothing. The matrix, the crop and the alpha are not written one by one:
PowerPoint crops, recolours and often flips the pixels themselves before it writes them, so only the result can be compared.
"""
import collections
import io
import math
import os
import re
import statistics
import sys
import unicodedata

import pypdf
from PIL import Image, ImageChops
from pypdf.generic import ArrayObject

IDENT = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)


def mul(m, n):
    """`m` first, then `n`."""
    a, b, c, d, e, f = m
    g, h, i, j, k, l = n
    return (a * g + b * i, a * h + b * j, c * g + d * i, c * h + d * j, e * g + f * i + k, e * h + f * j + l)


def at(m, x, y):
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


def cut(a, b):
    return (max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3]))


TOKEN = re.compile(rb"""\s+|%[^\r\n]*|(?P<num>[+-]?(?:\d+\.?\d*|\.\d+))(?=[\s\[\]()<>/%]|$)|(?P<name>/[^\s\[\]()<>/%{}]*)|(?P<dict><<|>>)|(?P<hex><[0-9A-Fa-f\s]*>)|(?P<arr>[\[\]])|(?P<str>\()|(?P<op>[^\s\[\]()<>/%]+)""")
ESC = {ord('n'): 10, ord('r'): 13, ord('t'): 9, ord('b'): 8, ord('f'): 12}


def literal(s, i):
    """The string that starts after the `(` at `i - 1`, and where it ends."""
    out, depth = bytearray(), 1
    while i < len(s):
        c = s[i]
        i += 1
        if c == 92:
            c = s[i]
            i += 1
            if c in ESC:
                out.append(ESC[c])
            elif 48 <= c < 56:
                v, k = c - 48, 0
                while k < 2 and 48 <= s[i] < 56:
                    v, i, k = v * 8 + s[i] - 48, i + 1, k + 1
                out.append(v & 255)
            elif c == 13:
                i += s[i] == 10
            elif c != 10:
                out.append(c)
            continue
        if c == 40:
            depth += 1
        elif c == 41:
            depth -= 1
            if not depth:
                break
        out.append(c)
    return bytes(out), i


def operations(s):
    """`(operator, operands)` of a content stream; dictionaries are `None`, an inline picture is `BI`."""
    stack, arr, i, depth = [], None, 0, 0
    while i < len(s):
        m = TOKEN.match(s, i)
        if not m:
            i += 1
            continue
        i, k = m.end(), m.lastgroup
        if k is None:
            continue
        v = m.group(k)
        if k == 'dict':
            depth += 1 if v == b'<<' else -1
            if v == b'>>' and not depth:
                stack.append(None)
            continue
        if k == 'str':
            v, i = literal(s, i)
        elif k == 'num':
            v = float(v)
        elif k == 'hex':
            h = re.sub(rb'\s', b'', v[1:-1])
            v = bytes.fromhex((h + b'0' * (len(h) % 2)).decode())
        elif k == 'name':
            v = '/' + re.sub(r'#([0-9A-Fa-f]{2})', lambda x: chr(int(x[1], 16)), v[1:].decode('latin1'))
        if depth:
            continue
        if k == 'arr':
            if v == b'[':
                arr = []
            else:
                stack.append(arr or [])
                arr = None
        elif k == 'op':
            v = v.decode('latin1')
            if v == 'BI':
                e = re.compile(rb'\sEI(?=\s|$)').search(s, i)
                i = e.end() if e else len(s)
            yield v, stack
            stack = []
        else:
            (stack if arr is None else arr).append(v)


class Font:
    def __init__(self, d):
        self.name = re.sub(r'^[A-Z]{6}\+', '', str(d.get('/BaseFont', '/?'))[1:]).replace(' ', '')
        self.wide = d.get('/Subtype') == '/Type0'
        self.map = cmap(d['/ToUnicode'].get_object().get_data()) if '/ToUnicode' in d else {}
        self.widths = {}
        if self.wide:
            c = d['/DescendantFonts'].get_object()[0].get_object()
            self.dw = float(c.get('/DW', 1000))
            w, i = [x.get_object() for x in c.get('/W', [])], 0
            while i < len(w):
                if isinstance(w[i + 1], ArrayObject):
                    self.widths.update({int(w[i]) + k: float(x.get_object()) for k, x in enumerate(w[i + 1])})
                    i += 2
                else:
                    self.widths.update({g: float(w[i + 2]) for g in range(int(w[i]), int(w[i + 1]) + 1)})
                    i += 3
        else:
            self.dw = 0.0
            first = int(d.get('/FirstChar', 0))
            self.widths = {first + k: float(x.get_object()) for k, x in enumerate(d['/Widths'].get_object())} if '/Widths' in d else {}

    def glyphs(self, s):
        """`(code, text, width in ems, is a one byte space)`."""
        for g in ([s[i] << 8 | s[i + 1] for i in range(0, len(s) - 1, 2)] if self.wide else s):
            text = self.map.get(g)
            if text is None:
                text = '\ufffd' if self.wide else bytes([g]).decode('cp1252', 'replace')
            yield g, text, self.widths.get(g, self.dw) / 1000, not self.wide and g == 32


def cmap(data):
    out = {}
    u16 = lambda h: bytes.fromhex(h.decode()).decode('utf-16-be', 'replace')
    for sect in re.findall(rb'beginbfchar(.*?)endbfchar', data, re.S):
        for a, b in re.findall(rb'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>', sect):
            out[int(a, 16)] = u16(b)
    for sect in re.findall(rb'beginbfrange(.*?)endbfrange', data, re.S):
        for a, b, one, many in re.findall(rb'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]*)>|\[(.*?)\])', sect, re.S):
            lo, hi = int(a, 16), int(b, 16)
            if many:
                for k, h in enumerate(re.findall(rb'<([0-9A-Fa-f]*)>', many)):
                    out[lo + k] = u16(h)
            else:
                t = u16(one)
                for g in range(lo, hi + 1):
                    out[g] = t[:-1] + chr(ord(t[-1]) + g - lo) if t else ''
    return out


def function(f, t):
    """A function of one input at `t`."""
    f = f.get_object()
    if isinstance(f, ArrayObject):
        return [function(x, t)[0] for x in f]
    kind = f['/FunctionType']
    if kind == 2:
        c0, c1, n = f.get('/C0', [0]), f.get('/C1', [1]), float(f['/N'])
        return [float(a) + t ** n * (float(b) - float(a)) for a, b in zip(c0, c1)]
    if kind == 3:
        lo, hi = map(float, f['/Domain'])
        bounds, enc = [float(x) for x in f['/Bounds']], [float(x) for x in f['/Encode']]
        k = sum(t >= b for b in bounds) if t < hi else len(bounds)
        a, b = ([lo] + bounds)[k], (bounds + [hi])[k]
        u = enc[2 * k] + (t - a) / (b - a) * (enc[2 * k + 1] - enc[2 * k]) if b > a else enc[2 * k]
        return function(f['/Functions'][k], u)
    if kind == 0:
        n, bits, rng = int(f['/Size'][0]), int(f['/BitsPerSample']), [float(x) for x in f['/Range']]
        lo, hi = map(float, f['/Domain'])
        k, m = round((t - lo) / (hi - lo) * (n - 1)), len(rng) // 2
        data, dec = f.get_data(), [float(x) for x in f.get('/Decode', rng)]
        size = bits // 8
        v = [int.from_bytes(data[(k * m + j) * size:(k * m + j + 1) * size], 'big') / ((1 << bits) - 1) for j in range(m)]
        return [dec[2 * j] + x * (dec[2 * j + 1] - dec[2 * j]) for j, x in enumerate(v)]
    raise ValueError(f'function type {kind}')


def rgb(c):
    if len(c) == 1:
        c = c * 3
    elif len(c) == 4:
        c = [(1 - x) * (1 - c[3]) for x in c[:3]]
    return ''.join('%02x' % int(min(1, max(0, x)) * 255 + 0.5) for x in c[:3])


def alpha(paint, a):
    p = int(a * 100 + 0.5)
    return paint if p >= 100 else f'{paint}@{p}'


class State:
    ctm, clip, fill, stroke, fa, sa, width, dash = IDENT, None, '000000', '000000', 1.0, 1.0, 1.0, False
    font, size, tc, tw, tz, tl, rise, mode = None, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0
    # the clips that are not a rectangle, as `Ink.edges`
    clips = ()


class Page:
    def __init__(self, page):
        self.box = [float(x) for x in page.mediabox]
        self.w, self.h = self.box[2] - self.box[0], self.box[3] - self.box[1]
        self.objects, self.chars, self.fonts, self.back, self.used, self.pairs = [], [], {}, None, {}, {}
        s = State()
        s.clip = tuple(self.box)
        s.ctm = IDENT
        self.pend, self.pixels = None, {}
        # the marked contents: the number of the current one, of the last that drew something, and of the one before that
        self.block, self.drew, self.before, self.span = 0, 0, 0, {}
        # of each object, the marked content it is in; the texts drawn as shapes, by where they are cut
        self.of, self.outlined, self.emoji = [], {}, []
        c = page.get_contents()
        if c is not None:
            self.run(c.get_data(), page['/Resources'].get_object() if '/Resources' in page else {}, s, 0)
        # a picture among the text that no text was written for
        for i in reversed(range(len(self.objects))):
            if self.objects[i][0] == 'i' and self.span.get(self.of[i]):
                self.emoji.insert(0, ('m',) + self.objects.pop(i)[1:5])

    def edges(self, b):
        return (b[0] - self.box[0], self.box[3] - b[3], b[2] - self.box[0], self.box[3] - b[1])

    def draw(self, kind, b, clip, *rest, seen=None):
        """`seen(b)`: the fields that depend on the visible box."""
        self.draws()
        b = cut(b, clip)
        if b[2] < b[0] or b[3] < b[1] or (b[2] - b[0] < 0.05 and b[3] - b[1] < 0.05):
            return
        x0, y0, x1, y1 = self.edges(b)
        if kind == 'f' and x0 < 0.5 and y0 < 0.5 and x1 > self.w - 0.5 and y1 > self.h - 0.5 and not self.chars and not self.objects:
            self.back = rest[0]
            return
        self.objects.append((kind, x0, y0, x1, y1) + rest + (seen(b) if seen else ()))
        self.of.append(self.block)

    def draws(self):
        if self.block != self.drew:
            self.before, self.drew = self.drew, self.block

    def letters(self, s, m, x, y):
        """How the transparent text that starts at the pen `x y` is drawn: `ink`, as the shapes of its letters, `sign`, as the
        picture of a symbol, or not at all, and those shapes. They are taken out of the objects. PowerPoint draws them in the marked
        content just before the one of the text: the letters lie in the box the text is cut to (which is not exact when the
        text is turned), the pen of the symbol in its picture. The text of a link that is turned is written a second time,
        at the top left of its box, without a drawing."""
        key = (self.block, s.clip)
        if key not in self.outlined:
            box, found, shapes = self.edges(s.clip), None, []
            room = 2 * math.hypot(m[2], m[3]) if min(abs(m[0]), abs(m[1])) > 0.01 * max(abs(m[0]), abs(m[1])) else INK
            whole = box[0] < 0.5 and box[1] < 0.5 and box[2] > self.w - 0.5 and box[3] > self.h - 0.5
            for i in reversed(range(len(self.objects))):
                if self.of[i] != self.before:
                    break
                kind, x0, y0, x1, y1 = self.objects[i][:5]
                if kind == 'i' and self.span.get(self.before):
                    u, v = min(max(x, box[0]), box[2]), min(max(y, box[1]), box[3])
                    how = 'sign' if x0 - 0.1 <= u <= x1 + 0.1 and y0 - 0.1 <= v <= y1 + 0.1 else None
                else:
                    inside = x0 >= box[0] - room and y0 >= box[1] - room and x1 <= box[2] + room and y1 <= box[3] + room
                    how = 'ink' if inside and not whole else None
                if how:
                    del self.of[i]
                    shapes.insert(0, self.objects.pop(i))
                    found = how
            self.outlined[key] = found, shapes
        return self.outlined[key]

    def picture(self, tiles, b, clips, a, cell=None):
        """COLOURS and SHAPE of a picture in the box `b`: `tiles` are `(matrix, pixels)`, repeated by `cell` (a pattern)."""
        spans = [cross([[(0.0, 1.0)]] + [spans_at(c, b, k) for c in clips]) for k in range(ROWS)]
        shape = ink(spans, b)
        if any(px is None for _, px in tiles) or not tiles:
            return ('?',) + shape
        back = [(inverse(m), px) for m, px in tiles]
        sums = [[0.0, 0.0, 0.0] for _ in range(4)]
        for k in range(ROWS):
            for i in range(ROWS):
                f = (i + 0.5) / ROWS
                color = None
                if any(x0 <= f < x1 for x0, x1 in spans[k]):
                    x, y = b[0] + f * (b[2] - b[0]), b[3] - (k + 0.5) / ROWS * (b[3] - b[1])
                    if cell:
                        m, box, dx, dy = cell
                        x, y = at(m, x, y)
                        x, y = box[0] + (x - box[0]) % dx, box[1] + (y - box[1]) % dy
                    for m, (w, h, px) in back:
                        u, v = at(m, x, y)
                        if 0 <= u < 1 and 0 < v <= 1:
                            color = px[int((1 - v) * h) * w + int(u * w)]
                s = sums[k // (ROWS // 2) * 2 + i // (ROWS // 2)]
                for j in range(3):
                    s[j] += GROUND[j] if color is None else color[j] * a + GROUND[j] * (1 - a)
        n = ROWS * ROWS / 4
        out = [''.join('%02x' % int(v / n + 0.5) for v in s) for s in sums]
        return (out[0] if len(set(out)) == 1 else '-'.join(out),) + shape

    def image(self, x):
        """The pixels of a picture over `GROUND`, at most `SIDE` a side: `(w, h, [(r, g, b)])`."""
        key = id(x)
        if key not in self.pixels:
            self.pixels[key] = (x, pixels(x))
        return self.pixels[key][1]

    def shading(self, sh, m, b):
        """The colours a gradient has at five points of the box `b`; `g` alone without a box (text)."""
        sh = sh.get_object()
        kind = sh['/ShadingType']
        if kind not in (2, 3):
            return 'mesh'
        if b is None:
            return 'g'
        lo, hi = [float(x) for x in sh.get('/Domain', [0, 1])]
        c = [float(x) for x in sh['/Coords']]
        det = m[0] * m[3] - m[1] * m[2]
        out = []
        for fx, fy in ((0.1, 0.9), (0.9, 0.9), (0.5, 0.5), (0.1, 0.1), (0.9, 0.1)):
            x, y = b[0] + (b[2] - b[0]) * fx - m[4], b[1] + (b[3] - b[1]) * fy - m[5]
            x, y = ((x * m[3] - y * m[2]) / det, (y * m[0] - x * m[1]) / det) if det else (0, 0)
            if kind == 2:
                dx, dy = c[2] - c[0], c[3] - c[1]
                t = ((x - c[0]) * dx + (y - c[1]) * dy) / ((dx * dx + dy * dy) or 1)
            else:
                t = (math.hypot(x - c[3], y - c[4]) - c[2]) / ((c[5] - c[2]) or 1)
            out.append(rgb(function(sh['/Function'], lo + min(1, max(0, t)) * (hi - lo))))
        return 'g:' + '-'.join(out)

    def pattern(self, name, res, base):
        """`base`: the space of the content that uses it."""
        p = res['/Pattern'][name].get_object()
        if p['/PatternType'] == 2:
            return p['/Shading'], tuple(float(x) for x in p.get('/Matrix', IDENT))
        x = p.get('/Resources', {}).get('/XObject', {})
        if not x:
            return 'tile'
        tiles, m, stack = [], IDENT, []
        for op, a in operations(p.get_data()):
            if op == 'q':
                stack.append(m)
            elif op == 'Q' and stack:
                m = stack.pop()
            elif op == 'cm':
                m = mul(tuple(a), m)
            elif op == 'Do':
                o = x[a[0]].get_object()
                tiles.append((m, self.image(o) if o.get('/Subtype') == '/Image' else None))
        box = [float(v) for v in p['/BBox']]
        return Tile(tiles, (inverse(mul(tuple(float(v) for v in p.get('/Matrix', IDENT)), base)), box, abs(float(p['/XStep'])), abs(float(p['/YStep']))))

    def paint(self, p, a, b):
        return alpha(self.shading(*p, b) if isinstance(p, tuple) else 'tile' if isinstance(p, Tile) else p, a)

    def color(self, a, res, base):
        if a and isinstance(a[-1], str):
            return self.pattern(a[-1], res, base)
        return rgb(a)

    def show(self, s, tm, data, res):
        self.draws()
        for g, text, w, space in s.font.glyphs(data):
            # a symbol goes by several names: the letter it is typed with, its place in the font, its Unicode
            text = '\u2022' if text.strip() and SYMBOLS.match(s.font.name) else text
            m = mul((s.size * s.tz, 0, 0, s.size, 0, s.rise), mul(tm, s.ctm))
            x, y = at(m, 0, 0)
            ex, ey = at(m, w, 0)
            if len(text) == 1:
                wide = 0.0 if unicodedata.category(text) == 'Mn' else w * 1000
                seen = self.used.setdefault(s.font.name, {}).setdefault('\u2423' if text in ' \xa0' else text, collections.Counter())
                seen[wide] += 1
            opaque = (s.sa if s.mode == 1 else s.fa) >= 0.005
            how, shapes = ('', None) if opaque else self.letters(s, m, x - self.box[0], self.box[3] - y)
            if s.mode != 3 and how is not None:
                paint = SHAPES if not opaque else self.paint(s.stroke, s.sa, None) if s.mode == 1 else self.paint(s.fill, s.fa, None)
                c = [x - self.box[0], self.box[3] - y, ex - self.box[0], self.box[3] - ey, math.hypot(m[2], m[3]),
                     math.degrees(math.atan2(-m[1], m[0])) % 360, paint, styled(s, m), text, how == 'sign', shapes]
                if s.mode == 7:
                    self.pend = (self.pend or []) + [c]
                else:
                    self.chars.append(c)
            adv = (w * s.size + s.tc + (s.tw if space else 0)) * s.tz
            tm = mul((1, 0, 0, 1, adv, 0), tm)
        return tm

    def kern(self, s, items):
        """The pairs of glyphs shown next to each other in a `TJ`, with the distance between them."""
        before, gap = None, 0.0
        for v in items:
            if not isinstance(v, bytes):
                gap -= v
                continue
            for _, text, _, _ in s.font.glyphs(v):
                if before and len(text) == 1:
                    self.pairs.setdefault(s.font.name, {}).setdefault(before + text, []).append(gap)
                before, gap = text if len(text) == 1 else None, 0.0

    def run(self, data, res, s, depth):
        stack, path, tm, tlm, cp, clip, odd = [], [], IDENT, IDENT, (0, 0), None, False

        base = s.ctm

        def res_of(kind, name):
            return res[kind][name].get_object()

        def close():
            if path and path[-1]:
                path[-1].append(path[-1][0])

        def paint_path(fill, stroke, odd=False):
            nonlocal path, clip
            path = [p for p in path if p]
            if path:
                b = hull([p for sub in path for p in sub])
                flat = is_box(path)
                own = [] if flat else [edges(path, odd)]
                if fill:
                    if isinstance(s.fill, Tile):
                        t = s.fill
                        if s.fa > 0:
                            self.draw('i', b, s.clip, seen=lambda v, c=own + list(s.clips): self.picture(t.tiles, v, c, s.fa, t.cell))
                    elif s.fa > 0:
                        for x in apart(path, b) if isinstance(s.fill, str) else [b]:
                            self.draw('f', x, s.clip, self.paint(s.fill, s.fa, x), seen=lambda v, c=own + list(s.clips): filled(c, v))
                if stroke and s.sa > 0:
                    k = math.sqrt(abs(s.ctm[0] * s.ctm[3] - s.ctm[1] * s.ctm[2]))
                    for x in [[p] for p in path if len(p) > 1] if len(path) <= MANY else [path]:
                        self.draw('s', hull([v for p in x for v in p]), s.clip, self.paint(s.stroke, s.sa, b),
                                  '%s%s' % (num(s.width * k), 'd' if s.dash else ''), seen=lambda v, x=x: stroked(x, v))
                if clip:
                    s.clip = cut(s.clip, b)
                    s.clips += tuple(own)
            path, clip = [], None

        def add(*xy):
            if not path:
                path.append([])
            path[-1].extend(at(s.ctm, xy[i], xy[i + 1]) for i in range(0, len(xy), 2))

        for op, a in operations(data):
            if op == 'q':
                t = State()
                t.__dict__.update(s.__dict__)
                stack.append((t, self.pend))
            elif op == 'Q':
                if stack:
                    s, self.pend = stack.pop()
            elif op == 'cm':
                s.ctm = mul(tuple(a), s.ctm)
            elif op in ('m', 'l'):
                if op == 'm':
                    path.append([])
                add(*a)
                cp = a
            elif op == 'c':
                add(*bezier(cp, a[:2], a[2:4], a[4:]))
                cp = a[4:]
            elif op == 'v':
                add(*bezier(cp, cp, a[:2], a[2:]))
                cp = a[2:]
            elif op == 'y':
                add(*bezier(cp, a[:2], a[2:], a[2:]))
                cp = a[2:]
            elif op == 're':
                x, y, w, h = a
                path.append([])
                add(x, y, x + w, y, x + w, y + h, x, y + h)
                close()
                cp = [x, y]
            elif op == 'h':
                close()
            elif op in ('W', 'W*'):
                clip, odd = True, op == 'W*'
            elif op in ('f', 'f*', 'F'):
                paint_path(True, False, op == 'f*')
            elif op in ('B', 'B*', 'b', 'b*'):
                if op[0] == 'b':
                    close()
                paint_path(True, True, op[-1] == '*')
            elif op in ('S', 's'):
                if op == 's':
                    close()
                paint_path(False, True)
            elif op == 'n':
                paint_path(False, False, clip and odd)
            elif op == 'sh':
                sh = (res['/Shading'][a[0]], s.ctm)
                if self.pend:
                    for c in self.pend:
                        c[6] = self.paint(sh, s.fa, None)
                    self.chars += self.pend
                    self.pend = None
                else:
                    self.draw('f', s.clip, s.clip, self.paint(sh, s.fa, s.clip), seen=lambda v: filled(s.clips, v))
            elif op == 'w':
                s.width = a[0]
            elif op == 'd':
                s.dash = bool(a[0])
            elif op in ('g', 'rg', 'k'):
                s.fill = rgb(a)
            elif op in ('G', 'RG', 'K'):
                s.stroke = rgb(a)
            elif op in ('sc', 'scn'):
                s.fill = self.color(a, res, base)
            elif op in ('SC', 'SCN'):
                s.stroke = self.color(a, res, base)
            elif op == 'gs':
                g = res_of('/ExtGState', a[0])
                s.fa, s.sa = float(g.get('/ca', s.fa)), float(g.get('/CA', s.sa))
            elif op == 'Do':
                x = res_of('/XObject', a[0])
                if x.get('/Subtype') == '/Image':
                    own = [[at(s.ctm, *p) for p in ((0, 0), (1, 0), (1, 1), (0, 1))]]
                    # a turned picture is not a box
                    clips = list(s.clips) + ([] if is_box(own) else [edges(own, False)])
                    if s.fa > 0:
                        self.draw('i', hull(own[0]), s.clip, seen=lambda v: self.picture([(s.ctm, self.image(x))], v, clips, s.fa))
                elif depth < 12:
                    t = State()
                    t.__dict__.update(s.__dict__)
                    t.ctm = mul(tuple(float(v) for v in x.get('/Matrix', IDENT)), s.ctm)
                    b = [float(v) for v in x['/BBox']]
                    pts = [at(t.ctm, *p) for p in ((b[0], b[1]), (b[2], b[1]), (b[0], b[3]), (b[2], b[3]))]
                    t.clip = cut(s.clip, (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)))
                    self.run(x.get_data(), x['/Resources'].get_object() if '/Resources' in x else res, t, depth + 1)
            elif op in ('BMC', 'BDC', 'EMC'):
                self.block += 1
                self.span[self.block] = op == 'BDC' and a[0] == '/Span'
            elif op == 'BI':
                raise ValueError('an inline picture')
            elif op == 'BT':
                tm = tlm = IDENT
            elif op == 'Tf':
                s.size = a[1]
                key = (id(res), a[0])
                if key not in self.fonts:
                    self.fonts[key] = Font(res_of('/Font', a[0]))
                s.font = self.fonts[key]
            elif op == 'Tc':
                s.tc = a[0]
            elif op == 'Tw':
                s.tw = a[0]
            elif op == 'Tz':
                s.tz = a[0] / 100
            elif op == 'TL':
                s.tl = a[0]
            elif op == 'Ts':
                s.rise = a[0]
            elif op == 'Tr':
                s.mode = int(a[0])
            elif op == 'Tm':
                tm = tlm = tuple(a)
            elif op in ('Td', 'TD', 'T*'):
                if op == 'TD':
                    s.tl = -a[1]
                x, y = a if op != 'T*' else (0, -s.tl)
                tm = tlm = mul((1, 0, 0, 1, x, y), tlm)
            elif op == 'Tj':
                tm = self.show(s, tm, a[0], res)
            elif op == 'TJ':
                self.kern(s, a[0])
                for v in a[0]:
                    if isinstance(v, bytes):
                        tm = self.show(s, tm, v, res)
                    else:
                        tm = mul((1, 0, 0, 1, -v / 1000 * s.size * s.tz, 0), tm)
            elif op in ("'", '"'):
                raise ValueError(f'operator {op}')


# the paint of the text that is drawn as shapes
SHAPES = '-'
# a letter drawn as a shape is inside the box of its text within this (pt)
INK = 0.6
# a path of more parts than this is one box
MANY = 64


def hull(p):
    return (min(x for x, _ in p), min(y for _, y in p), max(x for x, _ in p), max(y for _, y in p))


def apart(path, whole):
    """The boxes of a filled path: one per part that lies apart from the others (the bars of a series in one path)."""
    if len(path) > MANY:
        return [whole]
    out = []
    for b in map(hull, path):
        i = 0
        while i < len(out):
            o = out[i]
            if b[0] < o[2] and o[0] < b[2] and b[1] < o[3] and o[1] < b[3]:
                b, i = (min(b[0], o[0]), min(b[1], o[1]), max(b[2], o[2]), max(b[3], o[3])), -1
                out.remove(o)
            i += 1
        out.append(b)
    return out


def bezier(p0, p1, p2, p3):
    """A cubic as eight pieces, with its extremes."""
    out = []
    for t in sorted(roots(p0[0], p1[0], p2[0], p3[0]) + roots(p0[1], p1[1], p2[1], p3[1]) + [k / 8 for k in range(1, 8)]):
        u = 1 - t
        out += [u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i] for i in (0, 1)]
    return out + list(p3)


def roots(a, b, c, d):
    qa, qb, qc = -a + 3 * b - 3 * c + d, 2 * (a - 2 * b + c), b - a
    if abs(qa) < 1e-9:
        r = [-qc / qb] if abs(qb) > 1e-9 else []
    else:
        q = qb * qb - 4 * qa * qc
        r = [(-qb + k * math.sqrt(q)) / (2 * qa) for k in (1, -1)] if q >= 0 else []
    return [t for t in r if 0 < t < 1]


# ---------------------------------------------------------------------------------------------- shapes and pictures

# a shape is read along this many rows of its box, a picture at as many points a side
ROWS = 32
# what is under a picture
GROUND = (255, 0, 255)
# a picture is averaged down to at most this many pixels a side
SIDE = 64


class Tile:
    """A pattern of pictures: `(matrix, pixels)` each, and `(page to pattern, box, step x, step y)`."""

    def __init__(self, tiles, cell):
        self.tiles, self.cell = tiles, cell


def styled(s, m):
    """The font, with the weight and the slant the page adds to it."""
    name = s.font.name
    bold = s.mode == 2 and s.fill == s.stroke and 'Bold' not in name
    slope = (m[0] * m[2] + m[1] * m[3]) / ((math.hypot(m[0], m[1]) * math.hypot(m[2], m[3])) or 1)
    slant = abs(slope) > 0.1 and not re.search('Italic|Oblique', name)
    return name if not (bold or slant) else name + (',' if ',' not in name else '') + 'Bold' * bold + 'Italic' * slant


def inverse(m):
    det = m[0] * m[3] - m[1] * m[2]
    if not det:
        return (0.0, 0.0, 0.0, 0.0, -1.0, -1.0)
    a, b, c, d = m[3] / det, -m[1] / det, -m[2] / det, m[0] / det
    return (a, b, c, d, -m[4] * a - m[5] * c, -m[4] * b - m[5] * d)


def gray(x):
    """A picture of one channel, black to white."""
    bits, size, data = int(x['/BitsPerComponent']), (int(x['/Width']), int(x['/Height'])), x.get_data()
    if bits == 1:
        return Image.frombytes('1', size, data).convert('L')
    assert bits == 8, x
    return Image.frombytes('L', size, data)


def pixels(x):
    """`Page.image` of the picture `x`."""
    w, h, data = int(x['/Width']), int(x['/Height']), x.get_data()
    if '/DCTDecode' in str(x.get('/Filter')):
        im = Image.open(io.BytesIO(data)).convert('RGB')
    else:
        space, bits = x['/ColorSpace'].get_object(), int(x['/BitsPerComponent'])
        if isinstance(space, ArrayObject):
            assert space[0] == '/Indexed' and space[1] == '/DeviceRGB' and bits in (1, 8), space
            table = space[3].get_object()
            table = table.get_data() if hasattr(table, 'get_data') else table.original_bytes if hasattr(table, 'original_bytes') else bytes(table)
            im = gray(x)
            table = table.ljust(768, b'\0')
            colour = [table[:3]] * 128 + [table[3:6]] * 128 if bits == 1 else [table[i:i + 3] for i in range(0, 768, 3)]
            im = Image.merge('RGB', [im.point([c[j] for c in colour]) for j in range(3)])
        else:
            assert bits == 8 and space in ('/DeviceRGB', '/DeviceGray'), space
            im = Image.frombytes('RGB' if space == '/DeviceRGB' else 'L', (w, h), data).convert('RGB')
    assert '/Decode' not in x
    size = (min(w, SIDE), min(h, SIDE))
    if '/SMask' in x:
        m = x['/SMask'].get_object()
        mask = gray(m)
        if '/Decode' in m:
            lo, hi = (float(v) for v in m['/Decode'])
            mask = mask.point([int(255 * lo + a * (hi - lo) + 0.5) for a in range(256)])
        if mask.size != im.size:
            # the mask of a picture of one colour is the larger one
            size = (min(max(mask.width, w), SIDE), min(max(mask.height, h), SIDE))
            big = (max(mask.width, w), max(mask.height, h))
            im, mask = im.resize(big, Image.NEAREST), mask.resize(big, Image.NEAREST)
        # /Matte (black): the colours are already multiplied by the alpha
        ground = Image.new('RGB', im.size, GROUND)
        if '/Matte' in m:
            assert not any(float(v) for v in m['/Matte']), m['/Matte']
            im = ImageChops.add(im, ImageChops.multiply(ground, Image.merge('RGB', [ImageChops.invert(mask)] * 3)))
        else:
            ground.paste(im, (0, 0), mask)
            im = ground
    im = im.resize(size, Image.BOX)
    raw = im.tobytes()
    return size[0], size[1], [tuple(raw[i:i + 3]) for i in range(0, len(raw), 3)]


def is_box(path):
    """One rectangle along the axes."""
    p = path[0]
    if len(path) > 1 or len(p) not in (4, 5) or (len(p) == 5 and p[4] != p[0]):
        return False
    near = lambda a, b: abs(a - b) < 0.02
    return all(near(p[i][0], p[(i + 1) % 4][0]) if (i + k) % 2 else near(p[i][1], p[(i + 1) % 4][1]) for i in range(4) for k in [0]) \
        or all(near(p[i][1], p[(i + 1) % 4][1]) if i % 2 else near(p[i][0], p[(i + 1) % 4][0]) for i in range(4))


def edges(path, odd):
    """The sides of a path that are not level, and its rule of filling."""
    out = []
    for p in path:
        for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1]):
            if y0 != y1:
                out.append((y0, y1, x0, (x1 - x0) / (y1 - y0)))
    return out, odd


def spans_at(area, b, k):
    """Where row `k` of the box `b` (from its top) is inside an area: `(from, to)`, 0 to 1."""
    sides, odd = area
    y, wide = b[3] - (k + 0.5) / ROWS * (b[3] - b[1]), (b[2] - b[0]) or 1
    hits = sorted((min(1.0, max(0.0, (x0 + (y - y0) * slope - b[0]) / wide)), 1 if y1 > y0 else -1)
                  for y0, y1, x0, slope in sides if min(y0, y1) <= y < max(y0, y1))
    out, turn = [], 0
    for i, (x, way) in enumerate(hits[:-1]):
        turn += way
        if (i % 2 == 0 if odd else turn) and hits[i + 1][0] > x:
            out.append((x, hits[i + 1][0]))
    return out


def cross(lists):
    """What is in every one of the lists of spans."""
    out = lists[0]
    for other in lists[1:]:
        out = [(max(a, c), min(b, d)) for a, b in out for c, d in other if max(a, c) < min(b, d)]
    return out


def shape(mass, x, y, xy):
    """SHAPE from the ink and its moments."""
    if mass <= 0:
        return ('0,50,50,0',)
    x, y = x / mass, y / mass
    out = ','.join('%d' % math.floor(100 * v + 0.5) for v in (mass, x, y, 12 * (xy / mass - x * y)))
    return () if out == '100,50,50,0' else (out,)


def ink(rows, b):
    if min(b[2] - b[0], b[3] - b[1]) < 2:
        return ()
    mass = x = y = xy = 0.0
    for k, spans in enumerate(rows):
        v = (k + 0.5) / ROWS
        for a, c in spans:
            w, m = (c - a) / ROWS, (a + c) / 2
            mass, x, y, xy = mass + w, x + w * m, y + w * v, xy + w * m * v
    return shape(mass, x, y, xy)


def filled(areas, b):
    """SHAPE of what is inside all the areas."""
    return ink([cross([[(0.0, 1.0)]] + [spans_at(a, b, k) for a in areas]) for k in range(ROWS)], b) if areas else ()


def stroked(path, b):
    """SHAPE of the lines of a path."""
    w, h = b[2] - b[0], b[3] - b[1]
    if min(w, h) < 2:
        return ()
    mass = x = y = xy = 0.0
    for p in path:
        for (x0, y0), (x1, y1) in zip(p, p[1:]):
            x0, y0, dx, dy = (x0 - b[0]) / w, (b[3] - y0) / h, (x1 - x0) / w, (y0 - y1) / h
            # the part inside the box
            lo, hi = 0.0, 1.0
            for v, d in ((x0, dx), (y0, dy)):
                if d:
                    s, t = sorted((-v / d, (1 - v) / d))
                    lo, hi = max(lo, s), min(hi, t)
                elif not -1e-6 <= v <= 1 + 1e-6:
                    hi = -1.0
            if hi <= lo:
                continue
            n = math.hypot(dx * w, dy * h) * (hi - lo) / (2 * (w + h))
            mx, my = x0 + dx * (lo + hi) / 2, y0 + dy * (lo + hi) / 2
            mass, x, y = mass + n, x + n * mx, y + n * my
            xy += n * (mx * my + dx * dy * (hi - lo) ** 2 / 12)
    return shape(mass, x, y, xy)


# ---------------------------------------------------------------------------------------------- lines

BULLETS = {0x2022, 0x25AA, 0x25CF, 0x25E6, 0x25A0, 0x25A1, 0x2219, 0x00B7, 0x27A2, 0x2713, 0x25C6, 0x2756, 0x00A7}
SAME = {0xA0: '', 0x2007: '', 0x202F: '', 0xAD: '', 0x2010: '-', 0x2011: '-', 0x2212: '-', 0xFFFD: '\ufffd'}


def norm(text):
    """The text of a glyph as both sides write it: no spaces, no marks of direction and no emoji (they are pictures, but
    for a few), one bullet, no ligatures."""
    out = ''
    for ch in text:
        c = ord(ch)
        if c in BULLETS or 0xF020 <= c <= 0xF0FF:
            out += '\u2022'
        elif c in SAME:
            out += SAME[c]
        elif ch.isspace() or c < 32 or 0x200B <= c <= 0x200F or 0x202A <= c <= 0x202E or 0x2066 <= c <= 0x2069 or 0xFE00 <= c <= 0xFE0F or c == 0xFEFF:
            continue
        elif c == 0x2764 or 0x1F1E6 <= c <= 0x1F6FF or 0x1F900 <= c <= 0x1FAFF:
            continue
        elif 0xFB00 <= c <= 0xFB06 or 0xFB50 <= c <= 0xFDFF or 0xFE70 <= c <= 0xFEFC:
            out += unicodedata.normalize('NFKC', ch)
        else:
            out += ch
    return out


def lines(chars, w, h):
    """Glyphs into lines: the ones near each other on a baseline, left to right. How far off it may be goes by the smallest
    size of the line: a bullet of four times the size of its text reaches over the next lines."""
    out, cur = [], None
    for x, y, ex, ey, size, ang, paint, font, text, sign, shapes in chars:
        text = norm(text)
        if not text or size < 0.01 or not (-1 <= x <= w + 1 and -1 <= y <= h + 1):
            continue
        ang = 0.0 if min(ang, 360 - ang) < 0.05 else ang
        c, d = math.cos(math.radians(ang)), math.sin(math.radians(ang))
        u, v, eu = x * c + y * d, -x * d + y * c, ex * c + ey * d
        if not (cur and abs(cur['ang'] - ang) < 0.05 and abs(cur['v'] - v) <= max(1.0, 0.3 * min(size, cur['least']))
                and cur['u0'] - 1.5 * size <= max(u, eu) and min(u, eu) <= cur['u1'] + 1.5 * size):
            cur = dict(ang=ang, v=v, u0=u, u1=eu, size=size, least=size, g=[], signs=[], shapes=[])
            out.append(cur)
        # the outline of a glyph already there, or the same glyph again
        if any(abs(g[0] - u) < 0.2 and abs(g[5] - v) < 0.2 and g[2] == text for g in cur['g']):
            continue
        cur['u0'], cur['u1'] = min(cur['u0'], u, eu), max(cur['u1'], u, eu)
        cur['size'], cur['least'] = max(cur['size'], size), min(cur['least'], size)
        cur['g'].append((u, len(cur['g']), text, paint, font, v, eu))
        if sign:
            cur['signs'].append(eu)
        elif shapes:
            # with the first line that has some of the text
            cur['shapes'] += shapes
            shapes.clear()
    for l in out:
        attach(l['g'], l['size'])
    # the pieces of a line drawn out of order (the runs of a right-to-left line, an effect of some words)
    i = 0
    while i < len(out):
        l = out[i]
        j = next((j for j in range(i + 1, len(out)) if joins(l, out[j])), None)
        if j is None:
            i += 1
            continue
        o = out.pop(j)
        l['g'] += [(g[0], g[1] + len(l['g'])) + g[2:-1] + (g[-1] + len(l['g']),) for g in o['g']]
        l['signs'] += o['signs']
        l['shapes'] += o['shapes']
        l['u0'], l['u1'], l['size'] = min(l['u0'], o['u0']), max(l['u1'], o['u1']), max(l['size'], o['size'])
        l['least'] = min(l['least'], o['least'])
    for l in out:
        base = {g[1]: g[0] for g in l['g']}
        l['g'].sort(key=lambda g: (int(base[g[7]] * 100 + 0.5), g[7], g[7] != g[1], g[1]))
        l['text'] = ''.join(g[2] for g in l['g'])
        c, d = math.cos(math.radians(l['ang'])), math.sin(math.radians(l['ang']))
        l['x'], l['y'] = l['u0'] * c - l['v'] * d, l['u0'] * d + l['v'] * c
    return out


def is_mark(text):
    return bool(text) and all(unicodedata.category(c) == 'Mn' for c in text)


def attach(glyphs, size):
    """Adds to each glyph of a line, in the order they were drawn, the number of the one it is read with: a mark follows the
    letter it is drawn on, which is the nearest of the letters drawn just before and just after it (nearer than a tenth of the
    size of the font: the one before, or after it from right to left)."""
    solid = [not is_mark(g[2]) for g in glyphs]
    for i, g in enumerate(glyphs):
        near = []
        if not solid[i]:
            for way in (1, -1) if '\u0590' <= g[2][0] <= '\u08ff' else (-1, 1):
                j = i + way
                while 0 <= j < len(glyphs) and not solid[j]:
                    j += way
                if 0 <= j < len(glyphs):
                    lo, hi = sorted((glyphs[j][0], glyphs[j][6]))
                    near.append((max(lo - g[0], g[0] - hi, 0.1 * size), j))
        glyphs[i] = g + (min(near, key=lambda n: n[0])[1] if near else i,)


def joins(a, b):
    """Two pieces of one line: the same baseline, side by side and not over each other."""
    size = min(a['size'], b['size'])
    gap = max(a['u0'], b['u0']) - min(a['u1'], b['u1'])
    return abs(a['ang'] - b['ang']) < 0.05 and abs(a['v'] - b['v']) <= max(1.0, 0.3 * min(a['least'], b['least'])) and -0.3 * size <= gap <= 1.5 * size


def counted(l, i):
    runs = []
    for g in l['g']:
        if runs and runs[-1][0] == g[i]:
            runs[-1][1] += len(g[2])
        else:
            runs.append([g[i], len(g[2])])
    return str(runs[0][0]) if len(runs) == 1 else ','.join(f'{v}*{n}' for v, n in runs)


def num(v):
    v = int(abs(v) * 100 + 0.5) * (1 if v > 0 else -1)
    return str(v // 100) if v % 100 == 0 else re.sub(r'0+$', '', '%.2f' % (v / 100))


# the fonts with an open twin, or a stand-in for their symbols: of the others all the widths are kept
TWIN = re.compile(r'(Arial|TimesNewRoman|CourierNew|Calibri|Cambria(?!Math)|Liberation|Carlito|Caladea)')
SYMBOLS = re.compile(r'(Symbol|Wingdings|Webdings|Marlett)')

# the characters that are pictures in PowerPoint's file and text in ours: their advance in the font
PICTURED = {'Aptos,Bold': {'\u2197': 600, '\u2198': 600}}


def rare(c):
    """A character the open twin of a font may lack."""
    return ord(c) >= 0x0530 and c not in '–—‘’‚“”„†‡•…‰‹›€™−\ufb00\ufb01\ufb02\ufb03\ufb04'


def block(*offsets):
    """These places of each block from Devanagari to Malayalam, for a class of a regular expression."""
    return ''.join(f'{chr(b + lo)}-{chr(b + hi)}' for b in range(0x0900, 0x0D80, 0x80) for lo, hi in offsets)


# a syllable: letters joined by viramas, and their signs
LETTER, VIRAMA, NUKTA = block((0x05, 0x39), (0x58, 0x61)), block((0x4D, 0x4D)), block((0x3C, 0x3C))
SIGNS = block((0x00, 0x03), (0x3C, 0x3C), (0x3E, 0x4D), (0x51, 0x57), (0x62, 0x63))
INDIC = re.compile(f'[{LETTER}][{NUKTA}]?(?:[{VIRAMA}]\u200d?[{LETTER}][{NUKTA}]?)*[{SIGNS}]*')
# the presentation forms of the Arabic letters: (letters, joined to the one before, to the one after)
FORMS = {}
for _c in [*range(0xFB50, 0xFBC2), *range(0xFE80, 0xFEFD)]:
    _way, _, _text = unicodedata.decomposition(chr(_c)).partition(' ')
    if _text:
        FORMS[''.join(chr(int(v, 16)) for v in _text.split()), _way in ('<final>', '<medial>'), _way in ('<initial>', '<medial>')] = chr(_c)


def advance(c):
    return math.hypot(c[2] - c[0], c[3] - c[1]) / c[4] * 1000


def arabic(chars, seen):
    """Counts in `seen[font][form]` the widths of the Arabic letters by their place in the word: the glyphs are the forms, the
    text only the letters."""
    out, rows = [], {}
    for c in chars:
        if c[8] and c[4] >= 0.01 and not is_mark(c[8]):
            a = math.radians(c[5])
            u, v = c[0] * math.cos(a) + c[1] * math.sin(a), c[1] * math.cos(a) - c[0] * math.sin(a)
            rows.setdefault((c[7], round(c[5], 1), round(v, 1)), []).append((u, unicodedata.normalize('NFKC', c[8]), c))
    for (font, *_), row in rows.items():
        # from the right, as it is read
        row.sort(key=lambda g: -g[0])
        near = [a[0] - b[0] - advance(b[2]) * b[2][4] / 1000 < 0.2 * b[2][4] for a, b in zip(row, row[1:])]
        joined = lambda a, b: (a[-1], False, True) in FORMS and (b[0], True, False) in FORMS
        links = [n and joined(a[1], b[1]) for n, a, b in zip(near, row, row[1:])]
        for (_, text, c), before, after in zip(row, [False] + links, links + [False]):
            form = FORMS.get((text, before, after))
            if form:
                seen.setdefault(font, {}).setdefault(form, collections.Counter())[advance(c)] += 1


def clusters(chars, seen):
    """Counts in `seen[font][syllable]` the widths of the syllables of the Indic scripts, whose glyphs PowerPoint draws, or
    names, in another order than their characters; and of the Arabic words that are one glyph (the rial)."""
    for c in chars:
        if len(c[8]) > 2 and all('\u0620' <= v <= '\u06d3' for v in c[8]):
            seen.setdefault(c[7], {}).setdefault(c[8], collections.Counter())[advance(c)] += 1
    run = []
    for c in list(chars) + [None]:
        if c and (not run or c[7] == run[0][7]) and any('\u0900' <= v < '\u0d80' for v in c[8]):
            run.append(c)
            continue
        text, of = ''.join(g[8] for g in run), [g for g in run for _ in g[8]]
        for m in INDIC.finditer(text):
            glyphs = list({id(g): g for g in of[m.start():m.end()]}.values())
            if text[m.start() - 1:m.start()] and of[m.start() - 1] is glyphs[0] or m.end() < len(of) and of[m.end()] is glyphs[-1]:
                continue
            wide = [advance(g) for g in glyphs]
            # a sign that ends the syllable takes no room; drawn on its own it has a width of nothing in particular
            while len(wide) > 1 and is_mark(glyphs[len(wide) - 1][8]) and sum(wide[:-1]):
                wide.pop()
            # one that takes some (a visarga) may have none in the font of the file, and the glyph after it is moved
            after, end = of[m.end()] if m.end() < len(of) else c, glyphs[-1]
            if len(wide) == len(glyphs) and unicodedata.category(m[0][-1]) == 'Mc' and advance(end) == 0 and after:
                gap = math.hypot(after[0] - end[2], after[1] - end[3]) / end[4] * 1000
                wide[-1] = gap if gap < 600 else 0
            seen.setdefault(run[0][7], {}).setdefault(m[0], collections.Counter())[sum(wide)] += 1
        run = [c] if c and any('\u0900' <= v < '\u0d80' for v in c[8]) else []


def links(reader, page, h):
    index = {p.indirect_reference.idnum: i for i, p in enumerate(reader.pages)}
    for a in page.get('/Annots') or []:
        a = a.get_object()
        if a.get('/Subtype') != '/Link':
            continue
        x0, y0, x1, y1 = map(float, a['/Rect'])
        act, dest = a.get('/A', {}).get_object() if '/A' in a else {}, a.get('/Dest')
        if '/URI' in act:
            to = 'uri:' + str(act['/URI'])
        else:
            dest = act.get('/D') if dest is None else dest
            dest = dest.get_object() if dest is not None else None
            if isinstance(dest, (str, bytes)):
                n = reader.named_destinations.get(str(dest))
                to = 'page:%d' % reader.get_destination_page_number(n) if n else '?'
            else:
                to = 'page:%d' % index.get(dest.raw_get(0).idnum, -1) if dest else '?'
        yield 'a', min(x0, x1), h - max(y0, y1), max(x0, x1), h - min(y0, y1), to.replace(' ', '%20')


def steady(gaps):
    """Most of the distances of a pair are within 4/1000 em of the middle one (a text may also be drawn without kerning)."""
    middle = statistics.median(gaps)
    return sum(abs(g - middle) <= 4 for g in gaps) > 0.6 * len(gaps)


def escaped(field):
    """A field that would read as the repetition mark."""
    return '\\' + field if re.fullmatch(r'\\*=', field) else field


def record(path):
    reader = pypdf.PdfReader(path)
    out, last, fonts, used, pairs, forms, syllables = [], {}, {}, {}, {}, {}, {}
    pictured = False
    when = re.search(r'\d{14}', str((reader.metadata or {}).get('/CreationDate', '')))
    if when:
        out.append('clock ' + when[0])

    def put(kind, *fields):
        row = []
        for i, f in enumerate(fields):
            f = num(f) if isinstance(f, float) else str(f)
            row.append('=' if last.get((kind, i)) == f and len(f) > 1 else escaped(f))
            last[kind, i] = f
        out.append(' '.join([kind] + row))

    for page in reader.pages:
        p = Page(page)
        for name, w in p.used.items():
            for c, n in w.items():
                used.setdefault(name, {}).setdefault(c, collections.Counter()).update(n)
        arabic(p.chars, forms)
        clusters(p.chars, syllables)
        for name, found in p.pairs.items():
            for pair, gaps in found.items():
                pairs.setdefault(name, {}).setdefault(pair, []).extend(gaps)
        back = [p.back] if p.back and p.back != 'ffffff' else []
        out.append(' '.join(['page', num(p.w), num(p.h)] + back))
        drawn = lines(p.chars, p.w, p.h)
        # with the shapes of the letters that are in no line (the pen is off the page)
        for o in p.objects + [o for how, shapes in p.outlined.values() if how == 'ink' for o in shapes]:
            put(*o)
        for l in drawn:
            for g in l['g']:
                if g[4] not in fonts:
                    fonts[g[4]] = len(fonts) + 1
                    out.append(f'n {fonts[g[4]]} {g[4]}')
            l['g'] = [g[:4] + (fonts[g[4]],) + g[5:] for g in l['g']]
            # the advance of a symbol drawn as a picture is of another font: a line that ends with one has no known end
            open_end = l['u1'] in l['signs']
            tail = (counted(l, 3), counted(l, 4), l['text'])
            if l['ang'] == 0:
                put('t', l['v'], l['u0'], '?' if open_end else l['u1'], l['size'], *tail)
            else:
                put('r', l['ang'], l['x'], l['y'], '?' if open_end else l['u1'] - l['u0'], l['size'], *tail)
            for o in l['shapes']:
                put(o[0].upper(), *o[1:])
        pictured |= bool(p.emoji)
        for m in p.emoji:
            put(*m)
        for a in links(reader, page, p.h):
            put(*a)
    # the widths a font has with a weight or a slant the page adds are its own
    own = lambda name: name if name in used else name.split(',')[0]
    for found in (forms, syllables):
        for name in [n for n in found if own(n) != n]:
            for c, n in found.pop(name).items():
                found.setdefault(own(name), {}).setdefault(c, collections.Counter()).update(n)
    often = lambda n: max(n, key=lambda v: (n[v], v))
    for name in used:
        if SYMBOLS.match(name):
            continue
        twin = TWIN.match(name)
        wide = {c: often(n) for c, n in used[name].items() if ord(c) > 32 and c != '\ufffd' and (not twin or c != '\u2423' and rare(c))}
        wide.update({c: often(n) for c, n in forms.get(name, {}).items()})
        # the letter alone, not the form that was drawn most
        wide.update({unicodedata.normalize('NFKC', c): often(n) for c, n in forms.get(name, {}).items()
                     if len(unicodedata.normalize('NFKC', c)) == 1 and '<isolated>' in unicodedata.decomposition(c)})
        if pictured:
            wide.update(PICTURED.get(name, {}))
        # the hyphen that does not break has the same glyph, which goes by one name
        if '\u2010' in wide:
            wide.setdefault('\u2011', wide['\u2010'])
        whole = {c: often(n) for c, n in syllables.get(name, {}).items()}
        wide.update({c: v for c, v in whole.items() if len(c) == 1})
        whole = sorted((c, v) for c, v in whole.items() if len(c) > 1)
        if not wide:
            continue
        if name not in fonts:
            if not any(f.startswith(name + ',') for f in fonts):
                continue
            fonts[name] = len(fonts) + 1
            out.append(f'n {fonts[name]} {name}')
        wide = sorted(wide.items())
        out.append('w %d %s %s' % (fonts[name], ''.join(c for c, _ in wide), ','.join('%d' % (v + 0.5) for _, v in wide)))
        if whole:
            out.append('c %d %s %s' % (fonts[name], ','.join(c for c, _ in whole), ','.join('%d' % (v + 0.5) for _, v in whole)))
        # PowerPoint rounds the place of each glyph: small distances are that, not kerning, and so are the ones that change
        # from one place to another; there is none with a space, nor in the scripts whose signs it moves over the letters
        k = [] if twin else sorted((p, statistics.median(g)) for p, g in pairs.get(name, {}).items() if all(32 < ord(c) < 0x0530 and c != '\xa0' for c in p) and steady(g))
        k = [(p, v) for p, v in k if abs(v) >= 8 and v < 100]  # more is letter spacing
        if k:
            out.append('k %d %s %s' % (fonts[name], ''.join(p for p, _ in k), ','.join('%d' % math.floor(v + 0.5) for _, v in k)))
    return '\n'.join(out) + '\n'


def main(args):
    sys.stdout.reconfigure(encoding='utf-8')
    if len(args) > 1 and args[0] == 'record':
        for f in args[1:]:
            print(record(f), end='')
    elif len(args) > 2 and args[0] == 'records':
        os.makedirs(args[1], exist_ok=True)
        for f in args[2:]:
            name = os.path.splitext(os.path.basename(f))[0]
            with open(os.path.join(args[1], name + '.office'), 'w', encoding='utf-8', newline='\n') as o:
                o.write(record(f))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
