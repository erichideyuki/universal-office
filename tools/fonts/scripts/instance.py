"""One static TrueType face of a font (fontTools; driven by fonts-scripts.mjs, run with `python -I`).

    python -I instance.py --source <NotoSansArabic[wdth,wght].ttf> --sha256 <hex> --weight 700 --out <file>

The source is checked against its pinned sha256 and must have TrueType (glyf) outlines: the painters draw TrueType
quadratic outlines only and uo-pdf embeds FontFile2 only, so a CFF/CFF2 source is refused.
- A variable source is instanced at `wght` = the weight and every other axis (wdth...) at its default
  (fontTools.varLib.instancer, names from STAT); usWeightClass, fsSelection and macStyle are set for 400/700. Overlapping
  contours are kept (the painters fill nonzero; PDF viewers fill TrueType nonzero). A weight outside the wght axis fails.
- A static source is written unchanged, and only at its own weight (usWeightClass).
The result has no fvar/gvar. Prints one JSON object {bytes, sha256, glyphs}. Deterministic (no timestamps written).
"""

import argparse
import hashlib
import io
import os
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--source', required=True)
    ap.add_argument('--sha256', required=True)
    ap.add_argument('--weight', type=int, required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    with open(a.source, 'rb') as f:
        data = f.read()
    got = hashlib.sha256(data).hexdigest()
    if got != a.sha256:
        sys.exit('%s: sha256 %s, expected %s' % (a.source, got, a.sha256))

    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    if 'glyf' not in font or 'CFF ' in font or 'CFF2' in font:
        sys.exit('%s: not a TrueType (glyf) font' % a.source)

    if 'fvar' in font:
        axes = {ax.axisTag: ax for ax in font['fvar'].axes}
        w = axes.get('wght')
        if w is None or not (w.minValue <= a.weight <= w.maxValue):
            sys.exit('%s: no weight %d on the wght axis' % (a.source, a.weight))
        location = {tag: (a.weight if tag == 'wght' else ax.defaultValue) for tag, ax in axes.items()}
        instancer.instantiateVariableFont(font, location, inplace=True, updateFontNames=True)
        os2 = font['OS/2']
        os2.usWeightClass = a.weight
        bold = a.weight >= 700
        sel = os2.fsSelection & ~((1 << 0) | (1 << 5) | (1 << 6))
        os2.fsSelection = sel | ((1 << 5) if bold else (1 << 6))
        font['head'].macStyle = (font['head'].macStyle & ~3) | (1 if bold else 0)
        for t in ('fvar', 'gvar', 'avar', 'cvar', 'HVAR', 'VVAR', 'MVAR'):
            if t in font:
                sys.exit('%s: %s left after instancing' % (a.source, t))
        buf = io.BytesIO()
        font.save(buf)
        blob = buf.getvalue()
    else:
        if font['OS/2'].usWeightClass != a.weight:
            sys.exit('%s: a static font of weight %d has no weight %d' % (a.source, font['OS/2'].usWeightClass, a.weight))
        blob = data

    glyphs = TTFont(io.BytesIO(blob), lazy=True)['maxp'].numGlyphs
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    tmp = a.out + '.part'
    with open(tmp, 'wb') as f:
        f.write(blob)
    os.replace(tmp, a.out)
    sys.stdout.write('{"bytes": %d, "sha256": "%s", "glyphs": %d}' % (len(blob), hashlib.sha256(blob).hexdigest(), glyphs))


if __name__ == '__main__':
    main()
