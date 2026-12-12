"""Measures open stand-ins for the Office symbol fonts against the Microsoft files of this machine.

    python -I tools/fonts/symbols/measure.py --ms C:/Windows/Fonts --out tools/fonts/out \
        Wingdings=<candidate.ttf> [Wingdings=<other.ttf>] Wingdings2=... Wingdings3=... Webdings=... Symbol=...

For each pair (Microsoft font, candidate): which of the codes 0x20..0xFF the candidate maps (cmap 3,0 at U+F0xx and/or
3,1 at U+F0xx), how many advances equal the Microsoft ones (scaled to the Microsoft unitsPerEm, exact and within one
unit), the vertical metrics (usWinAscent/Descent, hhea, typo) per em, the outline format, fsType, the name and licence
fields and the file size. Writes `symbol-candidates.json` and a side-by-side image per pair (`symbol-<font>.png`: the
Microsoft glyph and the candidate's of each code, drawn by PIL) into `--out`. The Microsoft files are only READ, for
numbers and for the comparison picture, which stays outside git (`tools/fonts/out/` is ignored).
"""
import argparse
import hashlib
import json
import os

from fontTools.ttLib import TTFont

MS_FILES = {
    'Wingdings': 'wingding.ttf',
    'Wingdings2': 'WINGDNG2.TTF',
    'Wingdings3': 'WINGDNG3.TTF',
    'Webdings': 'webdings.ttf',
    'Symbol': 'symbol.ttf',
}


def sub_cmap(font, plat, enc):
    out = {}
    for t in font['cmap'].tables:
        if t.platformID == plat and t.platEncID == enc:
            out.update(t.cmap)
    return out


def name(font, nid):
    n = font['name'].getName(nid, 3, 1, 0x409) or font['name'].getName(nid, 3, 0, 0x409) or font['name'].getName(nid, 1, 0, 0)
    return str(n) if n else None


def vmetrics(font):
    upem = font['head'].unitsPerEm
    os2, hhea = font['OS/2'], font['hhea']
    r = lambda v: round(v / upem, 4)
    return {
        'upem': upem,
        'winAscent': r(os2.usWinAscent), 'winDescent': r(os2.usWinDescent),
        'hheaAscender': r(hhea.ascent), 'hheaDescender': r(hhea.descent), 'hheaLineGap': r(hhea.lineGap),
        'typoAscender': r(os2.sTypoAscender), 'typoDescender': r(os2.sTypoDescender), 'typoLineGap': r(os2.sTypoLineGap),
        'useTypo': bool(os2.fsSelection & (1 << 7)),
    }


def has_outline(font, gname):
    if 'glyf' in font:
        g = font['glyf'][gname]
        return g.numberOfContours != 0
    gs = font.getGlyphSet()
    from fontTools.pens.boundsPen import BoundsPen
    bp = BoundsPen(gs)
    gs[gname].draw(bp)
    return bp.bounds is not None


def measure(ms, cand_path):
    cand = TTFont(cand_path)
    ms_sym = sub_cmap(ms, 3, 0)
    c30, c31 = sub_cmap(cand, 3, 0), sub_cmap(cand, 3, 1)
    ms_upem, c_upem = ms['head'].unitsPerEm, cand['head'].unitsPerEm
    codes = [c for c in range(0x20, 0x100) if 0xF000 + c in ms_sym]
    rows, covered30, covered31, eq, near, drawn_ms, drawn_c = [], 0, 0, 0, 0, 0, 0
    for c in codes:
        ms_g = ms_sym[0xF000 + c]
        ms_adv = ms['hmtx'][ms_g][0]
        g30, g31 = c30.get(0xF000 + c), c31.get(0xF000 + c)
        cg = g30 or g31
        covered30 += g30 is not None
        covered31 += g31 is not None
        row = {'code': c, 'msAdvance': ms_adv, 'msDrawn': has_outline(ms, ms_g)}
        drawn_ms += row['msDrawn']
        if cg is not None:
            adv = cand['hmtx'][cg][0] * ms_upem / c_upem
            row['advance'] = round(adv, 2)
            row['drawn'] = has_outline(cand, cg)
            drawn_c += row['drawn']
            eq += abs(adv - ms_adv) < 0.5
            near += abs(adv - ms_adv) <= 1.0
        rows.append(row)
    outline = 'glyf' if 'glyf' in cand else 'CFF2' if 'CFF2' in cand else 'CFF' if 'CFF ' in cand else '?'
    return cand, {
        'file': os.path.basename(cand_path),
        'sha256': hashlib.sha256(open(cand_path, 'rb').read()).hexdigest(),
        'bytes': os.path.getsize(cand_path),
        'family': name(cand, 1), 'version': name(cand, 5), 'trademark': name(cand, 7),
        'copyright': name(cand, 0), 'license': name(cand, 13), 'licenseUrl': name(cand, 14),
        'fsType': cand['OS/2'].fsType, 'outlines': outline,
        'codes': len(codes), 'cmap30': covered30, 'cmap31AtF0xx': covered31,
        'advancesEqual': eq, 'advancesWithin1': near,
        'msDrawn': drawn_ms, 'candidateDrawn': drawn_c,
        'missing': [f'{r["code"]:02X}' for r in rows if 'advance' not in r],
        'advanceDiffs': [f'{r["code"]:02X}:{r["msAdvance"]}/{r["advance"]}' for r in rows if 'advance' in r and abs(r['advance'] - r['msAdvance']) >= 0.5][:40],
        'blankWhereMsDraws': [f'{r["code"]:02X}' for r in rows if r['msDrawn'] and 'advance' in r and not r['drawn']],
        'vertical': vmetrics(cand),
    }


def picture(ms_path, cand_path, title, out_png, cand_cmap30):
    from PIL import Image, ImageDraw, ImageFont
    cell, cols, size = 56, 16, 30
    msf = ImageFont.truetype(ms_path, size, encoding='symb')
    try:
        cf = ImageFont.truetype(cand_path, size, encoding='symb' if cand_cmap30 else 'unic')
    except OSError:
        cf = ImageFont.truetype(cand_path, size)
    label = ImageFont.load_default()
    rows = 224 // cols
    img = Image.new('RGB', (cols * cell + 40, rows * cell * 2 + 60), 'white')
    d = ImageDraw.Draw(img)
    d.text((8, 8), f'{title}: upper = Microsoft file (reference), lower = candidate', fill='black', font=label)
    for i in range(224):
        code = 0x20 + i
        x, y = 40 + (i % cols) * cell, 30 + (i // cols) * cell * 2
        d.rectangle([x, y, x + cell - 2, y + cell * 2 - 4], outline=(220, 220, 220))
        d.text((x + 2, y + 1), f'{code:02X}', fill=(150, 150, 150), font=label)
        ch = chr(0xF000 + code)
        d.text((x + 10, y + 10), ch, font=msf, fill='black')
        d.text((x + 10, y + cell + 4), ch, font=cf, fill=(0, 70, 160))
    img.save(out_png)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ms', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('pairs', nargs='+')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    result = {}
    for pair in a.pairs:
        key, path = pair.split('=', 1)
        ms_path = os.path.join(a.ms, MS_FILES[key])
        ms = TTFont(ms_path)
        cand, m = measure(ms, path)
        m['msVertical'] = vmetrics(ms)
        result.setdefault(key, []).append(m)
        stem = os.path.splitext(os.path.basename(path))[0]
        picture(ms_path, path, f'{key} vs {m["family"]}', os.path.join(a.out, f'symbol-{key}-{stem}.png'), m['cmap30'] > 0)
        print(f'{key:10} {m["family"]!s:28} codes {m["codes"]} 3,0 {m["cmap30"]} 3,1@F0 {m["cmap31AtF0xx"]} '
              f'adv= {m["advancesEqual"]} (±1 {m["advancesWithin1"]}) drawn {m["candidateDrawn"]}/{m["msDrawn"]} '
              f'{m["outlines"]} fsType {m["fsType"]} {m["bytes"]} B')
        v, mv = m['vertical'], m['msVertical']
        print(f'           win {v["winAscent"]}/{v["winDescent"]} (ms {mv["winAscent"]}/{mv["winDescent"]}) '
              f'hhea {v["hheaAscender"]}/{v["hheaDescender"]}/{v["hheaLineGap"]} (ms {mv["hheaAscender"]}/{mv["hheaDescender"]}/{mv["hheaLineGap"]}) '
              f'typo {v["typoAscender"]}/{v["typoDescender"]}/{v["typoLineGap"]} (ms {mv["typoAscender"]}/{mv["typoDescender"]}/{mv["typoLineGap"]})')
        if m['missing']:
            print('           missing', ' '.join(m['missing'][:40]))
        if m['advanceDiffs']:
            print('           adv diffs', ' '.join(m['advanceDiffs'][:16]))
        if m['blankWhereMsDraws']:
            print('           blank where MS draws', ' '.join(m['blankWhereMsDraws'][:40]))
    with open(os.path.join(a.out, 'symbol-candidates.json'), 'w', encoding='utf-8') as f:
        json.dump(result, f, indent=1)


if __name__ == '__main__':
    main()
