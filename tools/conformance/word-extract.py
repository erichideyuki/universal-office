"""What Word drew: the `!office` record (core/crates/uo-conformance/src/office.rs) of each PDF of Word.

    python -I tools/conformance/word-extract.py <pdf or folder> <out folder> [--vlines]
        writes <name>.office, which `conformance office <group> <out folder>` stores in the group
    python -I tools/conformance/word-extract.py --keep <pdf folder> <record folder> <out folder>
        the same for the documents that already have a record: written only when the PDF gives the text, the places and the
        objects of <record folder>/<name>.office, with the colours and styles added; the others are listed

A line is the characters, in the order of the PDF, on one baseline with a growing x; its text has no spaces (Word places
words without a glyph for the space). `--vlines`: the rotated text apart, as `v` lines. The colour of the text, bold and
italic (of the font name; text drawn with an outline of its own colour is Word's synthetic bold), the fill, stroke and
dashes of the paths, and the place of the metafiles (the bounds of a form are only of what it paints) are recorded. The font
names, the pixels of the pictures and the paint of the shadings are not.

Python with pypdfium2.
"""
import ctypes
import glob
import os
import re
import sys
import unicodedata

import pypdfium2 as pdfium
import pypdfium2.raw as raw

BULLETS = {0x2022, 0x25AA, 0x25CF, 0x25E6, 0x2023, 0x2043, 0x25A0, 0x25A1, 0x2219, 0x00B7, 0x27A2, 0x2713, 0x2714, 0x25C6, 0x25C7,
           0x2756, 0x00A7, 0x2192, 0x27A4}
KINDS = {raw.FPDF_PAGEOBJ_PATH: 'path', raw.FPDF_PAGEOBJ_IMAGE: 'image', raw.FPDF_PAGEOBJ_SHADING: 'shading', raw.FPDF_PAGEOBJ_FORM: 'form'}
SAME = {0xA0: ' ', 0x2007: ' ', 0x202F: ' ', 0xAD: '', 0x2026: '...', 0xFB01: 'fi', 0xFB02: 'fl',
        **{c: '-' for c in (0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2212)},
        **{c: "'" for c in (0x2018, 0x2019, 0x201A, 0x2032)}, **{c: '"' for c in (0x201C, 0x201D, 0x201E, 0x2033)}}


def norm(cp):
    """The character as it is compared (`norm_char` of src/word/lines.rs): a symbol of a private code is a bullet."""
    if cp in BULLETS or 0xF020 <= cp <= 0xF0FF:
        return '•'
    return SAME.get(cp, chr(cp))


def rgb(get, *at):
    c = [ctypes.c_uint() for _ in range(4)]
    if not get(*at, *c):
        return '000000', 255
    return '%02X%02X%02X' % tuple(v.value for v in c[:3]), c[3].value


def look_of(tp, i, m):
    """`b`, `i`, `#RRGGBB` of a character with the matrix `m`; '' is black and regular."""
    name, flags = ctypes.create_string_buffer(256), ctypes.c_int()
    raw.FPDFText_GetFontInfo(tp, i, name, 256, flags)
    name = name.value.decode('utf8', 'replace')
    colour, _ = rgb(raw.FPDFText_GetFillColor, tp, i)
    obj = raw.FPDFText_GetTextObject(tp, i)
    outlined = obj and raw.FPDFTextObj_GetTextRenderMode(obj) == 2 and rgb(raw.FPDFText_GetStrokeColor, tp, i)[0] == colour
    # a slanted matrix; a rotated one has b = -c
    slant = abs(m.c + m.b) > 0.1 * max(abs(m.a), abs(m.d), abs(m.b))
    out = 'b' if outlined or re.search('bold|black|heavy', name, re.I) else ''
    out += 'i' if slant or re.search('italic|oblique', name, re.I) else ''
    return out + ('' if colour == '000000' else '#' + colour)


class Line:
    def __init__(self, ch, look, **at):
        self.chars, self.looks = [ch], [look]
        self.__dict__.update(at)

    def push(self, ch, look):
        self.chars.append(ch)
        self.looks.append(look)

    def text(self):
        """The text (NFC) and, after a space, its looks: `COUNT LOOK` of each stretch, joined by commas; the last has no
        count, and is left out when it is black and regular."""
        chars, looks = [], []
        for ch, look in zip(self.chars, self.looks):
            if chars and all(unicodedata.combining(c) for c in ch):
                chars[-1] = unicodedata.normalize('NFC', chars[-1] + ch)
            else:
                chars.append(ch)
                looks.append(look)
        text = ''.join(chars)
        whole = unicodedata.normalize('NFC', text)
        if whole != text:  # Hangul letters, marks written before their base: too few to follow
            return whole
        runs = []
        for ch, look in zip(chars, looks):
            if runs and runs[-1][1] == look:
                runs[-1][0] += len(ch)
            else:
                runs.append([len(ch), look])
        last = runs.pop()[1]
        out = [f'{n}{look}' for n, look in runs] + ([last] if last else [])
        return whole + (' ' + ','.join(out) if out else '')


def drop_layers(page):
    """Emboss, imprint and shadow draw each piece of text two or three times, moved along a diagonal: only the piece in the
    place of the text stays, the last of two (shadow) or the one of another colour of three (emboss, imprint)."""
    groups = []
    for i in range(raw.FPDFPage_CountObjects(page.raw)):
        obj = raw.FPDFPage_GetObject(page.raw, i)
        if raw.FPDFPageObj_GetType(obj) != raw.FPDF_PAGEOBJ_TEXT:
            continue
        m, b = raw.FS_MATRIX(), [ctypes.c_float() for _ in range(4)]
        raw.FPDFPageObj_GetMatrix(obj, m)
        raw.FPDFPageObj_GetBounds(obj, *b)
        colour = rgb(raw.FPDFPageObj_GetFillColor, obj)
        size = (b[2].value - b[0].value, b[3].value - b[1].value)
        if groups:
            _, x, y, was, _ = groups[-1][-1]
            dx, dy = abs(m.e - x), abs(m.f - y)
            if 0.1 < dx < 2.5 and abs(dx - dy) < 0.05 and max(abs(size[0] - was[0]), abs(size[1] - was[1])) < 0.05:
                groups[-1].append((obj, m.e, m.f, size, colour))
                continue
        groups.append([(obj, m.e, m.f, size, colour)])
    for g in groups:
        colours = [p[4] for p in g]
        text = next((k for k, c in enumerate(colours) if len(g) == 3 and colours.count(c) == 1), len(g) - 1)
        for k, piece in enumerate(g):
            if k != text:
                raw.FPDFPage_RemoveObject(page.raw, piece[0])


def page_text(page, apart):
    """The lines and, with `apart`, the rotated ones."""
    tp = page.get_textpage()
    lines, rotated = [], []
    cur = turned = before = None
    h = page.get_height()
    ox, oy = ctypes.c_double(), ctypes.c_double()
    box = [ctypes.c_double() for _ in range(4)]
    try:
        for i in range(tp.count_chars()):
            if raw.FPDFText_IsGenerated(tp.raw, i) == 1:
                continue
            cp = raw.FPDFText_GetUnicode(tp.raw, i)
            ch = norm(cp)
            if not ch or ch.isspace() or cp < 32:
                continue
            angle = raw.FPDFText_GetCharAngle(tp.raw, i)
            deg = round(angle * 180 / 3.141592653589793) % 360 if angle >= 0 else 0
            raw.FPDFText_GetCharOrigin(tp.raw, i, ox, oy)
            x, y = ox.value, h - oy.value
            tol = max(1.0, 0.3 * (raw.FPDFText_GetFontSize(tp.raw, i) or 10))
            m = raw.FS_MATRIX()
            raw.FPDFText_GetMatrix(tp.raw, i, m)
            # the height on the page: the text of a metafile is scaled (w:w is only in the width)
            scale = (m.c * m.c + m.d * m.d) ** 0.5
            size = raw.FPDFText_GetFontSize(tp.raw, i) * (scale if abs(scale - 1) > 0.001 else 1)
            look = look_of(tp.raw, i, m)
            if apart:
                if deg == 0 and not (turned and abs(x - turned.x) < 0.5 and y > turned.y1):
                    turned = None
                elif turned and turned.angle == deg and abs(x - turned.x) <= tol:
                    turned.push(ch, look)
                    turned.y0, turned.y1 = min(turned.y0, y), max(turned.y1, y)
                else:
                    turned = Line(ch, look, x=x, y0=y, y1=y, angle=deg, size=size)
                    rotated.append(turned)
                if abs(angle) > 0.01:
                    continue
            if 0xD800 <= cp <= 0xDFFF:  # half of a surrogate pair (emoji)
                continue
            raw.FPDFText_GetCharBox(tp.raw, i, *box)
            right = max(box[1].value, x)
            # a mark is one glyph with its base, and the characters of a ligature have one origin
            joined = (len(ch) == 1 and unicodedata.combining(ch) != 0) or (before is not None and abs(x - before) < 0.01)
            before = x
            if cur and abs(y - cur.y) <= tol and (joined or x >= cur.x1 - tol * 2):
                cur.push(ch, look)
                cur.x1, cur.size = max(cur.x1, right), max(cur.size, size)
            else:
                cur = Line(ch, look, y=y, x0=x, x1=right, size=size)
                lines.append(cur)
    finally:
        tp.close()
    return lines, [r for r in rotated if r.angle != 0 or len(''.join(r.chars)) > 1]


def paint_of(obj):
    """`FILL`, `/STROKE`, `FILL/STROKE` or `-` (nothing) of a path, `~A:B…` its dashes (pt), `%N` its opacity (of 255);
    '' is filled with black."""
    fill, stroke = ctypes.c_int(), ctypes.c_int()
    raw.FPDFPath_GetDrawMode(obj, fill, stroke)
    out, opaque = '', 255
    if fill.value:
        out, opaque = rgb(raw.FPDFPageObj_GetFillColor, obj)
    if stroke.value:
        c, a = rgb(raw.FPDFPageObj_GetStrokeColor, obj)
        out += '/' + c
        opaque = opaque if fill.value else a
        n = raw.FPDFPageObj_GetDashCount(obj)
        if n > 0:
            dashes = (ctypes.c_float * n)()
            raw.FPDFPageObj_GetDashArray(obj, dashes, n)
            m = raw.FS_MATRIX()
            raw.FPDFPageObj_GetMatrix(obj, m)
            scale = max(abs(m.a), abs(m.b)) or 1
            out += '~' + ':'.join(number(d * scale) for d in dashes)
    out = out or '-'
    if opaque != 255:
        out += f'%{opaque}'
    return '' if out == '000000' else out


def frame_of(obj, h):
    """` X0:Y0:X1:Y1` of a metafile, the place of its picture: Word scales its form to 72 pt and the matrix to the picture."""
    m = raw.FS_MATRIX()
    raw.FPDFPageObj_GetMatrix(obj, m)
    return ' ' + ':'.join(number(v) for v in (m.e, h - m.f - 72 * m.d, m.e + 72 * m.a, h - m.f))


def unseen(pdf, page, obj):
    """Whether every pixel of a picture is transparent: Word makes one of the shadow of an empty paragraph's mark."""
    bitmap = raw.FPDFImageObj_GetRenderedBitmap(pdf.raw, page.raw, obj)
    if not bitmap:
        return False
    try:
        if raw.FPDFBitmap_GetFormat(bitmap) != raw.FPDFBitmap_BGRA:
            return False
        size = raw.FPDFBitmap_GetStride(bitmap) * raw.FPDFBitmap_GetHeight(bitmap)
        return not any(ctypes.string_at(raw.FPDFBitmap_GetBuffer(bitmap), size)[3::4])
    finally:
        raw.FPDFBitmap_Destroy(bitmap)


def number(v):
    s = repr(round(v, 2))
    return s[:-2] if s.endswith('.0') else s


def record(path, apart):
    """The record of a PDF. Its first line, `look`, says that the colours and styles were recorded."""
    out, last = ['look'], {}

    def n(kind, i, v):
        s = number(v)
        same = last.get((kind, i)) == s
        last[kind, i] = s
        return '=' if same else s

    pdf = pdfium.PdfDocument(path)
    try:
        for page in pdf:
            w, h = page.get_size()
            drop_layers(page)
            out.append(f'page {number(w)} {number(h)}')
            lines, rotated = page_text(page, apart)
            for l in lines:
                out.append(f"l {' '.join(n('l', i, v) for i, v in enumerate((l.y, l.x0, l.x1, l.size)))} {l.text()}")
            for l in rotated:
                out.append(f"v {' '.join(number(v) for v in (l.x, l.y0, l.y1, l.angle, l.size))} {l.text()}")
            b = [ctypes.c_float() for _ in range(4)]
            paint = ''
            for i in range(raw.FPDFPage_CountObjects(page.raw)):
                obj = raw.FPDFPage_GetObject(page.raw, i)
                kind = KINDS.get(raw.FPDFPageObj_GetType(obj))
                if not kind or not raw.FPDFPageObj_GetBounds(obj, *b):
                    continue
                if kind == 'image' and unseen(pdf, page, obj):
                    continue
                at = (b[0].value, h - b[3].value, b[2].value, h - b[1].value)
                line = f"o {kind} {' '.join(n('o', i + 1, v) for i, v in enumerate(at))}"
                if kind == 'path':
                    was, paint = paint, paint_of(obj)
                    line += '' if not paint else ' =' if paint == was else f' {paint}'
                elif kind == 'form':
                    line += frame_of(obj, h)
                out.append(line)
            page.close()
    finally:
        pdf.close()
    return '\n'.join(out) + '\n'


def plain(text):
    """A record without the colours, the styles and the sizes, to compare it with one that has none (or has the sizes that
    the text of a metafile had before it was scaled)."""
    out = []
    for l in text.splitlines():
        f = l.split(' ')
        if f[0] in 'lv':
            f[{'l': 4, 'v': 5}[f[0]]] = ''
        keep = {'l': 6, 'v': 7, 'o': 6}.get(f[0], len(f))
        if l != 'look':
            out.append(' '.join(f[:keep]))
    return out


def main():
    args = sys.argv[1:]
    if args[:1] == ['--keep'] and len(args) == 4:
        pdfs, old, dst = args[1:]
        os.makedirs(dst, exist_ok=True)
        done, other = 0, []
        for f in sorted(glob.glob(os.path.join(old, '*.office'))):
            name = os.path.basename(f)
            pdf = os.path.join(pdfs, name[:-7] + '.pdf')
            if not os.path.exists(pdf):
                continue
            with open(f, encoding='utf8') as fh:
                was = fh.read()
            new = record(pdf, any(l.startswith('v ') for l in was.splitlines()))
            if plain(new) != plain(was):
                other.append(name[:-7])
                continue
            with open(os.path.join(dst, name), 'w', encoding='utf8', newline='\n') as fh:
                fh.write(new)
            done += 1
        print(f'{done} with colours and styles; {len(other)} are not the PDF of their record: {" ".join(other)}')
        return
    paths = [a for a in args if not a.startswith('--')]
    if len(paths) != 2 or set(args) - set(paths) > {'--vlines'}:
        sys.exit(__doc__)
    src, dst = paths
    os.makedirs(dst, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(src, '*.pdf'))) if os.path.isdir(src) else [src]:
        with open(os.path.join(dst, os.path.basename(f)[:-4] + '.office'), 'w', encoding='utf8', newline='\n') as fh:
            fh.write(record(f, '--vlines' in args))


if __name__ == '__main__':
    main()
