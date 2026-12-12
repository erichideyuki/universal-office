"""Cuts one CJK family at one weight into TrueType slices (fontTools; driven by fonts-cjk.mjs, run with `python -I`).

    python -I slice_cjk.py --source <NotoSansJP[wght].ttf> --sha256 <hex> --plan plans/notosansjp.json
        --sibling <NotoSerifJP[wght].ttf> --file notosansjp --weight 400 --cache <dir> --out <dir>

1. The variable source (google/fonts, glyf outlines) is checked against its pinned sha256 and instanced at the weight
   (fontTools.varLib.instancer, names from STAT; usWeightClass, fsSelection and macStyle set for 400/700). Overlapping
   contours are kept (the painters fill nonzero; PDF viewers fill TrueType nonzero). The instance is cached.
2. Each slice of Google's plan becomes `<file>-<weight>-<id>.ttf`: the plan's code points the font has, with the layout
   closure (GSUB alternates such as `vert`, `locl`), .notdef with its outline, every name record (licence ID 13/14
   included: the slices declare OFL), hinting tables, vhea/vmtx and the whole instance's head bbox, hhea and OS/2
   vertical metrics and code page ranges (loaded with recalcBBoxes off and the ranges not pruned, so every slice of a font
   measures the same: the layout reads the East Asian code page bits).
3. The code points the plan leaves out (Google drops them: rare hanzi of SC/TC, old Hangul jamo, Greek) that the font
   or its sibling (Sans <-> Serif of the same region, which share Google's plan) has become extra slices `x0`, `x1`… of
   at most EXTRA_SLICE code points of that union in code point order, so nothing the fonts cover is lost and both
   families of a region have the same slice ids (the engine keeps one table per region). Each family's extra slice
   holds the chunk's code points it has; a chunk it has none of gives no file.

Prints one JSON object: {file, weight, slices: [{id, ranges, file, bytes, sha256, glyphs}]} with `ranges` the slice's
cmap coverage as compact hex ranges ("4e00-4e05 4e0a"). The output is deterministic (no timestamps written).
"""

import argparse
import hashlib
import io
import json
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

EXTRA_SLICE = 256


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def parse_ranges(text):
    out = set()
    for item in text.split():
        a, _, b = item.partition('-')
        lo = int(a, 16)
        hi = int(b, 16) if b else lo
        out.update(range(lo, hi + 1))
    return out


def compact(cps):
    out = []
    run = None
    for cp in sorted(cps):
        if run and cp == run[1] + 1:
            run[1] = cp
        else:
            if run:
                out.append(run)
            run = [cp, cp]
    if run:
        out.append(run)
    return ' '.join('%x' % a if a == b else '%x-%x' % (a, b) for a, b in out)


def instance(source, weight, cache):
    path = os.path.join(cache, '%s-%d.ttf' % (os.path.basename(source).split('[')[0], weight))
    if os.path.exists(path):
        return path
    font = TTFont(source, recalcTimestamp=False)
    instancer.instantiateVariableFont(font, {'wght': weight}, inplace=True, updateFontNames=True)
    os2 = font['OS/2']
    os2.usWeightClass = weight
    bold = weight >= 700
    sel = os2.fsSelection & ~((1 << 0) | (1 << 5) | (1 << 6))
    os2.fsSelection = sel | ((1 << 5) if bold else (1 << 6))
    font['head'].macStyle = (font['head'].macStyle & ~3) | (1 if bold else 0)
    tmp = path + '.part'
    font.save(tmp)
    os.replace(tmp, path)
    return path


def cut(data, cps):
    font = TTFont(io.BytesIO(data), recalcBBoxes=False, recalcTimestamp=False)
    opts = subset.Options()
    opts.layout_features = ['*']
    opts.layout_scripts = ['*']
    opts.name_IDs = ['*']
    opts.name_languages = ['*']
    opts.name_legacy = True
    opts.notdef_glyph = True
    opts.notdef_outline = True
    opts.glyph_names = False
    opts.hinting = True
    opts.recalc_bounds = False
    opts.recalc_timestamp = False
    opts.prune_unicode_ranges = True
    # the whole font's code page ranges stay: the layout reads its East Asian bits (the 1.3x line rule of Word's
    # DirectWrite metrics), so every slice must measure as the whole font (pruned, most slices kept only Latin 1)
    opts.prune_codepage_ranges = False
    opts.drop_tables = [t for t in opts.drop_tables if t not in ('BASE',)]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=sorted(cps))
    sub.subset(font)
    buf = io.BytesIO()
    font.save(buf)
    glyphs = font['maxp'].numGlyphs
    return buf.getvalue(), glyphs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--source', required=True)
    ap.add_argument('--sha256', required=True)
    ap.add_argument('--plan', required=True)
    ap.add_argument('--sibling', required=True)
    ap.add_argument('--file', required=True)
    ap.add_argument('--weight', type=int, required=True)
    ap.add_argument('--cache', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    got = sha256_of(a.source)
    if got != a.sha256:
        sys.exit('%s: sha256 %s, expected %s' % (a.source, got, a.sha256))
    os.makedirs(a.cache, exist_ok=True)
    os.makedirs(a.out, exist_ok=True)

    inst = instance(a.source, a.weight, a.cache)
    with open(inst, 'rb') as f:
        data = f.read()
    cmap = set(TTFont(io.BytesIO(data), lazy=True).getBestCmap())

    with open(a.plan, encoding='utf-8') as f:
        plan = json.load(f)
    slices = []
    planned = set()
    for s in plan['slices']:
        cps = parse_ranges(s['ranges'])
        planned |= cps
        slices.append((s['id'], cps & cmap))
    sibling = set(TTFont(a.sibling, lazy=True).getBestCmap())
    rest = sorted((cmap | sibling) - planned)
    for i in range(0, len(rest), EXTRA_SLICE):
        slices.append(('x%d' % (i // EXTRA_SLICE), set(rest[i:i + EXTRA_SLICE]) & cmap))

    out = []
    for sid, cps in slices:
        if not cps:
            continue
        name = '%s-%d-%s.ttf' % (a.file, a.weight, sid)
        blob, glyphs = cut(data, cps)
        with open(os.path.join(a.out, name), 'wb') as f:
            f.write(blob)
        out.append({
            'id': sid,
            'ranges': compact(cps),
            'file': name,
            'bytes': len(blob),
            'sha256': hashlib.sha256(blob).hexdigest(),
            'glyphs': glyphs,
        })
    json.dump({'file': a.file, 'weight': a.weight, 'slices': out}, sys.stdout)


if __name__ == '__main__':
    main()
