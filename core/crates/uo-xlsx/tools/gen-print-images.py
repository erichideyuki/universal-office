# The generated pictures of the drawings print oracle (record core/docs/modules/uo-xlsx.md "Drawings on paper — Excel
# measured (as built)"): small deterministic patterns, no third-party image. Pillow (installed locally) writes the
# formats Node has no encoder for. Usage (called by js/gen-print-drawings.mjs):
#
#   python -I core/crates/uo-xlsx/tools/gen-print-images.py <out dir>
import os
import struct
import sys

from PIL import Image


def pattern(w, h, a, b, alpha=False):
    img = Image.new('RGBA' if alpha else 'RGB', (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            c = a if ((x // 4) + (y // 4)) % 2 else b
            if alpha:
                # a horizontal alpha ramp (opaque on the left)
                c = c + (255 - (x * 255) // max(1, w - 1),)
            px[x, y] = c
    # a diagonal marker so a flipped or rotated placement shows
    for i in range(min(w, h)):
        px[i, i] = (0, 0, 0, 255) if alpha else (0, 0, 0)
    return img


def emf(path):
    """A tiny EMF: a red rectangle and a blue ellipse on a 100 x 60 frame (0.01 mm units)."""
    recs = []

    def rec(kind, body):
        recs.append(struct.pack('<II', kind, 8 + len(body)) + body)

    # EMR_CREATEBRUSHINDIRECT (39): ihBrush 1, style 0, colour, hatch
    rec(39, struct.pack('<IIII', 1, 0, 0x0000FF, 0))
    rec(37, struct.pack('<I', 1))  # EMR_SELECTOBJECT
    rec(43, struct.pack('<iiii', 5, 5, 60, 40))  # EMR_RECTANGLE
    rec(39, struct.pack('<IIII', 2, 0, 0xFF0000, 0))
    rec(37, struct.pack('<I', 2))
    rec(42, struct.pack('<iiii', 40, 20, 95, 55))  # EMR_ELLIPSE
    rec(14, struct.pack('<III', 0, 16, 20))  # EMR_EOF
    body = b''.join(recs)
    n = len(recs) + 1
    head_len = 108
    total = head_len + len(body)
    header = struct.pack('<II', 1, head_len)
    header += struct.pack('<iiii', 0, 0, 100, 60)  # bounds (device units)
    header += struct.pack('<iiii', 0, 0, 2646, 1588)  # frame (0.01 mm) = 100 x 60 px at 96 dpi
    header += struct.pack('<IIIIHHIII', 0x464D4520, 0x10000, total, n, 3, 0, 0, 0, 0)
    header += struct.pack('<ii', 1920, 1080)  # szlDevice px
    header += struct.pack('<ii', 508, 286)  # szlMillimeters
    header += struct.pack('<III', 0, 0, 0)  # cbPixelFormat, offPixelFormat, bOpenGL
    header += struct.pack('<ii', 508000, 286000)  # szlMicrometers
    assert len(header) == head_len, len(header)
    with open(path, 'wb') as f:
        f.write(header + body)


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    pattern(48, 32, (230, 80, 40), (40, 120, 220)).save(os.path.join(out, 'p1.png'), optimize=False)
    pattern(40, 40, (250, 200, 0), (20, 160, 90), alpha=True).save(os.path.join(out, 'p2.png'), optimize=False)
    pattern(64, 48, (200, 40, 160), (240, 240, 240)).save(os.path.join(out, 'j1.jpeg'), quality=90, optimize=False, progressive=False)
    pattern(32, 24, (0, 0, 0), (255, 255, 0)).convert('P', palette=Image.Palette.ADAPTIVE, colors=4).save(os.path.join(out, 'g1.gif'))
    pattern(30, 20, (120, 60, 20), (200, 230, 255)).save(os.path.join(out, 'b1.bmp'))
    pattern(60, 30, (90, 30, 200), (255, 255, 255)).save(os.path.join(out, 'hf.png'), optimize=False)
    emf(os.path.join(out, 'm1.emf'))


main()
