"""Hyphenation lab: the words of a folder of real .docx documents, with the language Word would hyphenate them in
(the run's w:lang, else the document defaults'), counted. Approximate (styles other than the defaults are not
resolved): only to pick FREQUENT real words for the Word measurement.

    python -I write/tools/hyphen-lab/corpus_words.py <docs dir> <out.tsv>

Writes `lang<TAB>word<TAB>count`, words of 5+ letters (any case, as written).
"""
import collections
import os
import re
import sys
import zipfile

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
WORD = re.compile(r'[^\W\d_]{5,}')


def default_lang(z):
    try:
        s = z.read('word/styles.xml').decode('utf8', 'replace')
    except KeyError:
        return 'en-US'
    m = re.search(r'<w:rPrDefault>.*?<w:lang w:val="([^"]+)"', s, re.S)
    return m.group(1) if m else 'en-US'


def main():
    src, out = sys.argv[1], sys.argv[2]
    counts = collections.Counter()
    for root, _, files in os.walk(src):
        for f in files:
            if not f.lower().endswith('.docx'):
                continue
            try:
                z = zipfile.ZipFile(os.path.join(root, f))
                xml = z.read('word/document.xml').decode('utf8', 'replace')
                dl = default_lang(z)
            except Exception:  # noqa: BLE001 - a broken package is skipped
                continue
            for run in re.finditer(r'<w:r[ >](.*?)</w:r>', xml, re.S):
                body = run.group(1)
                m = re.search(r'<w:lang w:val="([^"]+)"', body)
                lang = m.group(1) if m else dl
                text = ''.join(re.findall(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', body))
                for w in WORD.findall(text):
                    counts[(lang, w)] += 1
    with open(out, 'w', encoding='utf8', newline='\n') as fh:
        for (lang, w), c in counts.most_common():
            fh.write(f'{lang}\t{w}\t{c}\n')
    print(len(counts), 'words')


if __name__ == '__main__':
    main()
