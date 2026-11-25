# The drawings print oracle, compared locally (record core/docs/modules/uo-xlsx.md "Drawings on paper — Excel measured
# (as built)"): Excel's PDFs (core/target/excel-print/dr/pdf, never committed) against the Rust PDFs of the same cases
# (examples/print_oracle), both read by pdfium (pypdfium2) and pdfminer.six. Per case and page:
#   - pages: count and media boxes;
#   - pictures: every image XObject placed (bounds of its matrix, points from the top) and its decoded pixels (sha256 of the
#     RGB samples pdfium decodes, the same decoder on both sides); matched within 0.5 pt;
#   - the drawings' raster: both pages rendered at 144 dpi; inside the union of the Rust drawing boxes of the page
#     (`<id>.runs.json` "drawings") a pixel differs when no pixel of the other image within 1 px is within 40 on every
#     channel (the Slides oracle's rule); the score is 1 - differing / region pixels;
#   - drawing texts: the Excel runs no Rust cell run explains (charts, shapes) matched by text against the Rust PDF's runs
#     outside its cell runs; |dx|, |dy| reported.
#
#   python -I core/crates/uo-xlsx/tools/print-draw-compare.py <excel pdf dir> <rust dir> [<out.json>]
import hashlib
import json
import os
import sys

import numpy as np
import pypdfium2 as pdfium
import pypdfium2.raw as raw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def images(path):
    out = []
    doc = pdfium.PdfDocument(path)
    for page in doc:
        w, h = page.get_size()
        imgs = []
        for o in page.get_objects(max_depth=4):
            if o.type == raw.FPDF_PAGEOBJ_IMAGE:
                l, b, r, t = o.get_bounds()
                try:
                    bm = o.get_bitmap(render=False).to_pil().convert('RGB')
                    hsh = hashlib.sha256(bm.tobytes()).hexdigest()[:16]
                    size = bm.size
                except Exception:  # noqa: BLE001
                    hsh, size = '', (0, 0)
                imgs.append([round(l, 2), round(h - t, 2), round(r, 2), round(h - b, 2), size[0], size[1], hsh])
            elif o.type == raw.FPDF_PAGEOBJ_FORM:
                l, b, r, t = o.get_bounds()
                imgs.append([round(l, 2), round(h - t, 2), round(r, 2), round(h - b, 2), 0, 0, 'form'])
        out.append({'w': round(w, 2), 'h': round(h, 2), 'images': imgs})
    return out


def render(path, scale=2.0):
    doc = pdfium.PdfDocument(path)
    return [np.asarray(p.render(scale=scale).to_pil().convert('RGB')).astype(np.int16) for p in doc]


def differs(a, b, tol=40):
    """Pixels of a with no pixel of b within 1 px whose channels are all within tol."""
    h, w, _ = a.shape
    pad = np.pad(b, ((1, 1), (1, 1), (0, 0)), mode='edge')
    ok = np.zeros((h, w), dtype=bool)
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            ok |= (np.abs(a - pad[dy:dy + h, dx:dx + w]) <= tol).all(axis=2)
    return ~ok


def runs(path):
    import subprocess
    r = subprocess.run([sys.executable, '-I', os.path.join(HERE, 'pdf-geom.py'), path], capture_output=True, text=True, encoding='utf-8')
    return json.loads(r.stdout.splitlines()[0])['pages']


def main():
    exdir, rsdir = sys.argv[1], sys.argv[2]
    out_path = sys.argv[3] if len(sys.argv) > 3 else None
    ids = json.load(open(os.path.join(HERE, '..', 'tests', 'oracle', 'excel-print', 'dr', 'cases.json'), encoding='utf-8'))
    report = {}
    tot = {'img': 0, 'img_ok': 0, 'img_hash': 0, 'px': 0, 'px_diff': 0, 'runs': 0, 'runs_ok': 0}
    for cid in ids:
        ep, rp = os.path.join(exdir, cid + '.pdf'), os.path.join(rsdir, cid + '.pdf')
        if not (os.path.exists(ep) and os.path.exists(rp)):
            report[cid] = {'error': 'missing pdf'}
            continue
        side = json.load(open(os.path.join(rsdir, cid + '.runs.json'), encoding='utf-8'))
        ei, ri = images(ep), images(rp)
        rec = {'pages': [len(ei), len(ri)], 'size_ok': [(a['w'], a['h']) == (b['w'], b['h']) for a, b in zip(ei, ri)], 'pg': []}
        er, rr = render(ep), render(rp)
        egeo, rgeo = runs(ep), runs(rp)
        for k in range(min(len(ei), len(ri))):
            pg = {}
            # pictures (forms: EMF/WMF played as vector)
            used = set()
            matches = []
            for a in ei[k]['images']:
                best = None
                for j, b in enumerate(ri[k]['images']):
                    if j in used:
                        continue
                    d = max(abs(a[i] - b[i]) for i in range(4))
                    if best is None or d < best[0]:
                        best = (d, j, b)
                if best is not None:
                    used.add(best[1])
                    matches.append([a, best[2], round(best[0], 2)])
                    tot['img'] += 1
                    tot['img_ok'] += best[0] <= 0.5
                    tot['img_hash'] += a[6] == best[2][6]
                else:
                    matches.append([a, None, None])
                    tot['img'] += 1
            pg['images'] = matches
            pg['rust_extra_images'] = [b for j, b in enumerate(ri[k]['images']) if j not in used]
            # raster inside the drawing boxes
            boxes = side[k].get('drawings', []) if k < len(side) else []
            if boxes and er[k].shape == rr[k].shape:
                mask = np.zeros(er[k].shape[:2], dtype=bool)
                for b in boxes:
                    x0, y0, x1, y1 = (int(v * 2) for v in b)
                    mask[max(0, y0):max(0, y1), max(0, x0):max(0, x1)] = True
                d = (differs(er[k], rr[k]) | differs(rr[k], er[k])) & mask
                n, nd = int(mask.sum()), int(d.sum())
                pg['raster'] = [n, nd, round(1 - nd / max(1, n), 4)]
                tot['px'] += n
                tot['px_diff'] += nd
            # drawing texts: Excel runs inside a drawing box, matched to Rust runs inside one
            def inside(r):
                return any(b[0] - 3 <= r[1] <= b[2] + 3 and b[1] - 3 <= r[2] <= b[3] + 3 for b in boxes)
            ex = [r for r in egeo[k]['runs'] if inside(r) and r[0].strip()]
            rs = [r for r in rgeo[k]['runs'] if inside(r) and r[0].strip()] if k < len(rgeo) else []
            tm = []
            taken = set()
            for r in ex:
                cand = [(abs(r[1] - q[1]) + abs(r[2] - q[2]), j, q) for j, q in enumerate(rs) if q[0].strip() == r[0].strip() and j not in taken]
                if cand:
                    c = min(cand)
                    taken.add(c[1])
                    tm.append([r[0], round(c[2][1] - r[1], 2), round(c[2][2] - r[2], 2), r[3], c[2][3], r[4], c[2][4]])
                else:
                    tm.append([r[0], None, None, r[3], None, r[4], None])
                tot['runs'] += 1
                tot['runs_ok'] += bool(cand) and abs(tm[-1][1]) <= 2 and abs(tm[-1][2]) <= 2
            pg['texts'] = tm
            pg['rust_extra_texts'] = [q[0] for j, q in enumerate(rs) if j not in taken]
            rec['pg'].append(pg)
        report[cid] = rec
    report['_total'] = tot
    s = json.dumps(report, ensure_ascii=False)
    if out_path:
        open(out_path, 'w', encoding='utf-8').write(s)
    print(json.dumps(tot))


main()
