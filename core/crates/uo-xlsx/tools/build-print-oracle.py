# Builds the committed Excel print oracle (record core/docs/modules/uo-xlsx.md "Print pagination — Excel measured (as
# built)") from a run of tools/excel-print.ps1 + tools/pdf-geom.py: per case the pages (size) and the VISIBLE text runs
# of Excel's PDF (origin inside the page, non-blank), as a gzip TSV with a fixed mtime (deterministic bytes). Excel's
# PDFs embed proprietary fonts and are never stored; only these numbers are.
#
#   python -I core/crates/uo-xlsx/tools/build-print-oracle.py <excel jsonl>... -- <geom jsonl>... > (writes tests/oracle/excel-print/excel.tsv.gz)
import datetime
import gzip
import io
import json
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
out_path = os.path.join(here, '..', 'tests', 'oracle', 'excel-print', 'excel.tsv.gz')


def esc(s):
    return s.replace('\\', '\\\\').replace('\t', '\\t').replace('\n', '\\n').replace('\r', '\\r')


def serial(iso):
    # local wall-clock time of the export -> a 1900-system serial (what &D/&T show)
    d = datetime.datetime.fromisoformat(iso[:26])
    base = datetime.datetime(1899, 12, 30)
    return (d - base).total_seconds() / 86400.0


def main():
    args = sys.argv[1:]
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
    ids = json.load(open(os.path.join(here, '..', 'tests', 'oracle', 'excel-print', 'cases.json'), encoding='utf-8'))
    buf = io.StringIO()
    # the folder Excel printed the cases from (&Z of hf-codes)
    buf.write('#path\t%s\n' % (os.path.abspath(os.path.join(here, '..', 'tests', 'oracle', 'excel-print', 'in')) + os.sep))
    buf.write('#excel\t%s\t%s\tlang %s\tprinter %s\n' % (head['excel'], head['build'], head['lang'], head['activePrinter']))
    for cid in ids:
        if cid not in pages_of or cid not in meta:
            continue
        m = meta[cid]
        # &Z: the folder Excel printed from (as it wrote it)
        buf.write('case\t%s\t%.8f\n' % (cid, serial(m['exportAt'])))
        for p in pages_of[cid]:
            vis = [r for r in p['runs'] if r[0].strip() and r[1] < p['w'] and r[5] > 0]
            # a dense page keeps its count and a deterministic sample (the first and last 100, every 25th)
            keep = vis if len(vis) <= 250 else [r for i, r in enumerate(vis) if i < 100 or i >= len(vis) - 100 or i % 25 == 0]
            buf.write('page\t%s\t%s\t%d\n' % (p['w'], p['h'], len(vis)))
            for r in keep:
                buf.write('run\t%s\t%s\t%s\t%s\n' % (r[1], r[2], r[3], esc(r[0])))
    data = buf.getvalue().encode('utf-8')
    with open(out_path, 'wb') as f:
        with gzip.GzipFile(filename='', mode='wb', fileobj=f, mtime=0, compresslevel=9) as g:
            g.write(data)
    print('%d cases, %d bytes (%d raw)' % (len([1 for c in ids if c in pages_of and c in meta]), os.path.getsize(out_path), len(data)))


main()
