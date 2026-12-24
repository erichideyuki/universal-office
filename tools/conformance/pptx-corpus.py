"""Writes the decks PowerPoint exported and their records where `conformance pack` takes them from, and the references.

    python -I pptx-corpus.py <pdf dir> <work dir>

`<pdf dir>` has PowerPoint's `<id>.pdf` of the decks of `core/crates/uo-pptx/tests/oracle_ppt/decks.tsv` (a run of
`slides/tools/ppt-lab/pdf-oracle.mjs ppt`). Writes `<work dir>/<group>/<name>.pptx` with `<name>.office` next to it, for
`conformance pack slides/<group> <work dir>/<group>`, and `core/tests/corpus/slides/ppt.uoc` with the binary decks: a
`.ppt` stays a file of `slides/samples` (`@ file`), only PowerPoint's answer is kept.
"""
import hashlib
import importlib.util
import io
import os
import re
import struct
import subprocess
import sys
import zipfile
import zlib
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
spec = importlib.util.spec_from_file_location('extract', os.path.join(HERE, 'pptx-extract.py'))
extract = importlib.util.module_from_spec(spec)
spec.loader.exec_module(extract)

# nothing of these is drawn: sounds, films, the workbooks behind the charts (a chart has its values cached) and the
# thumbnail of the package become empty parts
EMPTY = ('.wav', '.mp4', '.mp3', '.m4a', '.avi', '.wmv', '.xlsx')
# a picture of more bytes than this becomes a mosaic of `CELLS` x `CELLS` colours of the same size in pixels and the
# same resolution: what is compared of a picture is its place and the mean colour of its quarters, also when the
# deck crops or flips it
PLAIN = 6000
CELLS = 16


def mosaic(data, cells):
    """The mean colours of the picture, row by row, as `(r, g, b, a)`; the colours count by their alpha."""
    im = Image.open(io.BytesIO(data)).convert('RGBA').convert('RGBa').resize((cells, cells), Image.BOX).convert('RGBA')
    raw = im.tobytes()
    return [tuple(raw[i:i + 4]) for i in range(0, len(raw), 4)]


def plain(data):
    if data[:8] == b'\x89PNG\r\n\x1a\n':
        def chunk(kind, body):
            return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))

        w, h = struct.unpack('>II', data[16:24])
        i, keep = 8, b''
        while i < len(data):
            n = struct.unpack('>I', data[i:i + 4])[0]
            if data[i + 4:i + 8] == b'pHYs':
                keep = data[i:i + 12 + n]
            i += 12 + n
        colors = mosaic(data, CELLS)
        table = sorted(set(colors))
        rows, before = b'', None
        for y in range(h):
            row = bytes(table.index(colors[y * CELLS // h * CELLS + x * CELLS // w]) for x in range(w))
            # filter 2: the difference from the row above
            rows += b'\2' + bytes(w) if row == before else b'\0' + row
            before = row
        clear = chunk(b'tRNS', bytes(c[3] for c in table)) if any(c[3] < 255 for c in table) else b''
        return (data[:8] + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 3, 0, 0, 0)) + keep + chunk(b'PLTE', b''.join(bytes(c[:3]) for c in table))
                + clear + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))
    if data[:4] == b'GIF8':
        colors = mosaic(data, CELLS)
        im = Image.new('P', (CELLS, CELLS))
        table = sorted(set(colors))
        im.putpalette([v for c in table for v in c[:3]])
        im.putdata([table.index(c) for c in colors])
        out = io.BytesIO()
        im.resize(struct.unpack('<HH', data[6:10]), Image.NEAREST).save(out, 'GIF')
        return out.getvalue()
    return data


def neutral(name, part):
    """The part without the folder and the name of who made the deck: the repository is public."""
    if name.endswith('.rels'):
        return re.sub(rb'Target="file:///[^"]*[\\/]([^"\\/]*)"', rb'Target="file:///C:\\docs\\\1"', part)
    if name == 'docProps/core.xml':
        return re.sub(rb'(<(dc:creator|cp:lastModifiedBy)>)[^<]+', rb'\1Author', part)
    return part


def lighter(data):
    src, out = zipfile.ZipFile(io.BytesIO(data)), io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in src.namelist():
            if n.endswith('/'):
                continue
            part = neutral(n, src.read(n))
            if n.lower().endswith(EMPTY) or n.startswith('docProps/thumbnail'):
                part = b''
            elif n.startswith('ppt/media/') and len(part) > PLAIN:
                small = plain(part)
                part = small if len(small) < len(part) else part
            z.writestr(n, part)
    return out.getvalue()


def escaped(line):
    return ('\\' if line[:1] in '-=@#' else '') + line.replace('\\', '\\\\')


def answer(pdf):
    return extract.record(pdf)


def main(pdfs, work):
    tracked = set(subprocess.check_output(['git', '-C', ROOT, 'ls-files'], text=True, encoding='utf-8').splitlines())
    refs = ['uo-corpus 1']
    with open(os.path.join(ROOT, 'core/crates/uo-pptx/tests/oracle_ppt/decks.tsv'), encoding='utf-8') as f:
        rows = [l.rstrip('\n').split('\t') for l in f if l.strip() and l[0] != '#']
    rows = [r for r in rows if os.path.exists(os.path.join(pdfs, r[0] + '.pdf'))]
    n = 0
    with ProcessPoolExecutor(6) as pool:
        records = list(pool.map(answer, [os.path.join(pdfs, r[0] + '.pdf') for r in rows]))
    for (key, path, group, sha, *_), record in zip(rows, records):
        assert path in tracked, f'{path} is not in the repository'
        with open(os.path.join(ROOT, path), 'rb') as f:
            data = f.read()
        if hashlib.sha256(data).hexdigest()[:16] != sha:
            print(f'{key}: the deck changed since PowerPoint exported it: skipped')
            continue
        name = os.path.splitext(os.path.basename(path))[0]
        n += 1
        if path.endswith('.ppt'):
            refs += [f'=== {name}', '@ ext ppt', f'@ file {path}', '--- !office'] + [escaped(l) for l in record.splitlines()]
            continue
        out = os.path.join(work, 'samples' if group == 'playback' else group)
        os.makedirs(out, exist_ok=True)
        with open(os.path.join(out, name + '.pptx'), 'wb') as f:
            f.write(lighter(data))
        with open(os.path.join(out, name + '.office'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(record)
    with open(os.path.join(ROOT, 'core/tests/corpus/slides/ppt.uoc'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(refs) + '\n')
    print(f'{n} decks')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
