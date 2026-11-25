# Builds the committed Excel print oracle (record core/docs/modules/uo-xlsx.md "Print pagination — Excel measured (as
# built)") from a run of tools/excel-print.ps1 + tools/pdf-geom.py: per case the pages (size) and the VISIBLE text runs
# of Excel's PDF (origin inside the page, non-blank), as a gzip TSV with a fixed mtime (deterministic bytes). Excel's
# PDFs embed proprietary fonts and are never stored; only these numbers are.
#
#   python -I core/crates/uo-xlsx/tools/build-print-oracle.py <excel jsonl>... -- <geom jsonl>... > (writes tests/oracle/excel-print/excel.tsv.gz)
#
# The drawings set (record "Drawings on paper — Excel measured (as built)"): `--dir tests/oracle/excel-print/dr --pdfs
# core/target/excel-print/dr/pdf` writes <dir>/excel.tsv.gz with, per page, also the pictures Excel placed (`img`: the
# bounds of the image matrix, points from the top, and the pixel size; a vector metafile picture is a form, size 0 x 0),
# read by pdfium (pypdfium2).
import datetime
import gzip
import io
import json
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
oracle_dir = os.path.join(here, '..', 'tests', 'oracle', 'excel-print')


def page_images(path):
    """Per page: [x0, y0, x1, y1, w px, h px] of every image XObject and form (0 x 0) pdfium places."""
    import pypdfium2 as pdfium
    import pypdfium2.raw as raw
    out = []
    for page in pdfium.PdfDocument(path):
        h = page.get_size()[1]
        imgs = []
        for o in page.get_objects(max_depth=4):
            if o.type not in (raw.FPDF_PAGEOBJ_IMAGE, raw.FPDF_PAGEOBJ_FORM):
                continue
            l, b, r, t = o.get_bounds()
            size = (0, 0)
            if o.type == raw.FPDF_PAGEOBJ_IMAGE:
                md = o.get_metadata()
                size = (md.width, md.height)
            imgs.append([round(l, 2), round(h - t, 2), round(r, 2), round(h - b, 2), size[0], size[1]])
        out.append(imgs)
    return out


def esc(s):
    return s.replace('\\', '\\\\').replace('\t', '\\t').replace('\n', '\\n').replace('\r', '\\r')


def serial(iso):
    # local wall-clock time of the export -> a 1900-system serial (what &D/&T show)
    d = datetime.datetime.fromisoformat(iso[:26])
    base = datetime.datetime(1899, 12, 30)
    return (d - base).total_seconds() / 86400.0


def main():
    args = sys.argv[1:]
    global oracle_dir
    pdfs = None
    while args and args[0] in ('--dir', '--pdfs'):
        if args[0] == '--dir':
            oracle_dir = args[1]
        else:
            pdfs = args[1]
        args = args[2:]
    out_path = os.path.join(oracle_dir, 'excel.tsv.gz')
    k = args.index('--')
    excel, geoms = args[:k], args[k + 1:]
    meta = {}
    head = None
    for fn in excel:
        for line in open(fn, encoding='utf-8'):
            o = json.loads(line)
            if 'excel' in o and head is None:
                head = o
            if 'id' in o and o.get('pdf') is True:
                meta[o['id']] = o
    pages_of = {}
    for fn in geoms:
        for line in open(fn, encoding='utf-8'):
            d = json.loads(line)
            name = d['file'][:-4]
            if '.s' in name:
                continue
            pages_of[name] = d['pages']
    ids = json.load(open(os.path.join(oracle_dir, 'cases.json'), encoding='utf-8'))
    buf = io.StringIO()
    # the folder Excel printed the cases from (&Z of hf-codes)
    buf.write('#path\t%s\n' % (os.path.abspath(os.path.join(oracle_dir, 'in')) + os.sep))
    buf.write('#excel\t%s\t%s\tlang %s\tprinter %s\n' % (head['excel'], head['build'], head['lang'], head['activePrinter']))
    for cid in ids:
        if cid not in pages_of or cid not in meta:
            continue
        m = meta[cid]
        # &Z: the folder Excel printed from (as it wrote it)
        buf.write('case\t%s\t%.8f\n' % (cid, serial(m['exportAt'])))
        imgs = page_images(os.path.join(pdfs, cid + '.pdf')) if pdfs else []
        for n, p in enumerate(pages_of[cid]):
            vis = [r for r in p['runs'] if r[0].strip() and r[1] < p['w'] and r[5] > 0]
            # a dense page keeps its count and a deterministic sample (the first and last 100, every 25th)
            keep = vis if len(vis) <= 250 else [r for i, r in enumerate(vis) if i < 100 or i >= len(vis) - 100 or i % 25 == 0]
            buf.write('page\t%s\t%s\t%d\n' % (p['w'], p['h'], len(vis)))
            for r in keep:
                buf.write('run\t%s\t%s\t%s\t%s\n' % (r[1], r[2], r[3], esc(r[0])))
            for i in (imgs[n] if n < len(imgs) else []):
                buf.write('img\t%s\t%s\t%s\t%s\t%d\t%d\n' % tuple(i))
    data = buf.getvalue().encode('utf-8')
    with open(out_path, 'wb') as f:
        with gzip.GzipFile(filename='', mode='wb', fileobj=f, mtime=0, compresslevel=9) as g:
            g.write(data)
    print('%d cases, %d bytes (%d raw)' % (len([1 for c in ids if c in pages_of and c in meta]), os.path.getsize(out_path), len(data)))


main()
