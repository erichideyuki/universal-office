"""Hyphenation lab: the text of Word's PDFs of the gen.mjs documents, in content order (Word writes page by page,
column by column, top to bottom).

    python -I write/tools/hyphen-lab/extract.py <pdfDir> <outDir>

Writes <outDir>/<name>.lines.json: a list of tokens (see lines_of; the automatic hyphen as '-').
"""
import json
import os
import sys

import pypdfium2 as pdfium

HYPHEN = '￾'  # pdfium's mark of a hyphen that ends a line (it joins the two lines)


def lines_of(path):
    """pdfium's text split at the line ends that are NOT hyphenated (CR LF); a hyphenated line end stays inside its
    token as '-'. Whitespace is dropped."""
    pdf = pdfium.PdfDocument(path)
    out = []
    for pi in range(len(pdf)):
        page = pdf[pi]
        tp = page.get_textpage()
        txt = tp.get_text_range(0, tp.count_chars())
        for t in txt.replace('\r\n', '\n').replace('\r', '\n').split('\n'):
            t = ''.join(t.split())
            if t:
                out.append(t.replace(HYPHEN, '-'))
        tp.close()
        page.close()
    pdf.close()
    return out


def main():
    src, dst = sys.argv[1], sys.argv[2]
    os.makedirs(dst, exist_ok=True)
    for f in sorted(os.listdir(src)):
        if not f.endswith('.pdf'):
            continue
        out = os.path.join(dst, f[:-4] + '.lines.json')
        pdf = os.path.join(src, f)
        if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(pdf):
            continue
        with open(out, 'w', encoding='utf8', newline='\n') as fh:
            json.dump(lines_of(pdf), fh, ensure_ascii=False)
        print('extracted', f)


if __name__ == '__main__':
    main()
