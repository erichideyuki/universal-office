"""The decks of the small PowerPoint oracles, with PowerPoint's answers as `!office` records (`pptx-extract.py`).

    python -I pptx-oracles.py <work dir>

Writes `<work dir>/{links,fallback,rtl,bidi,dates}/<name>.pptx` and `.office` for `conformance pack slides/<group>` from the
measurements kept as JSON and TSV: `core/tests/fixtures/{rtl-layout,bidi,fallback}-oracle` (labs `write/tools/bidi-lab` and
`fallback-lab`), `core/crates/uo-pptx/tests/oracle_ppt/synthetic` and
`core/crates/uo-dml-render/tests/data/ppt_datetime_fields.tsv`. The decks are rebuilt here as those labs wrote them, on
the master, layouts and theme of `pp-fallback.pptx`. Two more lines of a record:

    only links | only faces | only dates  nothing else of the deck was measured
    hidden omit                           PowerPoint left the hidden slides out
    x LANG CHARS FAMILY                   the font (spaces as `_`) of characters the run's font lacks
    d TYPE TEXT                           a date field and its text, with its spaces
    without FAMILY [CHARS]                a font this machine did not have (a cloud font of Office, which loads only for the
                                          runs that name it), or that has no glyph for these characters

and `?` is a number that was not measured.
"""
import importlib.util
import json
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
CORE = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'core')
FIX = os.path.join(CORE, 'tests', 'fixtures')
SYN = os.path.join(CORE, 'crates', 'uo-pptx', 'tests', 'oracle_ppt', 'synthetic')
spec = importlib.util.spec_from_file_location('corpus', os.path.join(HERE, 'pptx-corpus.py'))
corpus = importlib.util.module_from_spec(spec)
spec.loader.exec_module(corpus)
extract = corpus.extract
num = extract.num

NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"')


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def attrs(d):
    return ''.join(f' {k}="{v}"' for k, v in d.items())


def box(n, name, x, y, w, h, body, paras):
    emu = [round(v * 12700) for v in (x, y, w, h)]
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{n}" name="{esc(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm>'
            f'<a:off x="{emu[0]}" y="{emu[1]}"/><a:ext cx="{emu[2]}" cy="{emu[3]}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/>'
            f'</a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr{attrs(body)} anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>'
            f'{paras}</p:txBody></p:sp>')


def deck(path, slides):
    """The package of `pp-fallback.pptx` with these slides (the shapes of each)."""
    src = zipfile.ZipFile(os.path.join(SYN, 'pp-fallback.pptx'))
    parts = {n: corpus.neutral(n, src.read(n)) for n in src.namelist()}
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    rel = parts['ppt/slides/_rels/slide1.xml.rels']
    for i, shapes in enumerate(slides, 1):
        parts[f'ppt/slides/slide{i}.xml'] = (
            f'{head}<p:sld {NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
            f'{shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>').encode()
        parts[f'ppt/slides/_rels/slide{i}.xml.rels'] = rel

    def more(name, pattern, each):
        text = parts[name].decode()
        one = re.search(pattern, text)[0]
        parts[name] = text.replace(one, ''.join(each(one, i) for i in range(1, len(slides) + 1))).encode()

    more('ppt/presentation.xml', r'<p:sldId id="256" r:id="rS1"/>', lambda s, i: f'<p:sldId id="{255 + i}" r:id="rS{i}"/>')
    more('ppt/_rels/presentation.xml.rels', r'<Relationship Id="rS1"[^>]*/>', lambda s, i: s.replace('rS1', f'rS{i}').replace('slide1.', f'slide{i}.'))
    more('[Content_Types].xml', r'<Override PartName="/ppt/slides/slide1.xml"[^>]*/>', lambda s, i: s.replace('slide1.', f'slide{i}.'))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, d in parts.items():
            z.writestr(n, d)


def record(path, lines):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines) + '\n')


def load(*path):
    with open(os.path.join(FIX, *path), encoding='utf-8') as f:
        return json.load(f)


def widths(ranges, values):
    chars = [chr(c) for lo, hi in ranges for c in range(lo, hi + 1)]
    values = [int(v) for v in values.split()]
    assert len(chars) == len(values)
    return dict(zip(chars, values))


# the advances (1/1000 em) of Times New Roman, and of its bold, for the letters Liberation Serif has others for or lacks: the
# Hebrew ones, the Arabic ones and their forms, the digits, the isolates (PowerPoint leaves their room)
TIMES = widths([(0x5D0, 0x5EA), (0x60C, 0x60C), (0x621, 0x63A), (0x641, 0x64A), (0x660, 0x66C), (0x6CC, 0x6CC), (0x6F0, 0x6F9), (0x2066, 0x2069), (0xFBFC, 0xFBFF), (0xFE80, 0xFEFC)], (
    '481 455 335 419 471 279 286 477 476 267 452 433 432 507 485 274 305 475 454 454 440 482 460 474 469 610 500 319 413 '
    '207 207 432 207 638 207 713 282 713 713 563 563 563 337 337 489 489 821 821 1098 1098 582 582 544 544 789 582 601 506 '
    '338 526 282 432 638 638 526 526 526 526 526 526 526 526 526 526 526 319 319 638 526 526 526 526 526 526 526 526 526 '
    '526 1000 1000 1000 1000 638 588 244 244 413 207 229 207 229 432 432 207 229 638 588 244 244 207 229 713 713 244 244 '
    '282 375 713 713 244 244 713 713 244 244 563 526 530 530 563 526 530 530 563 526 530 530 337 337 337 337 489 489 489 '
    '489 821 821 531 531 821 821 531 531 1098 1098 846 846 1098 1098 846 846 582 582 582 582 582 582 582 582 544 450 526 '
    '394 544 450 526 394 789 789 268 263 582 582 268 263 601 601 394 394 506 506 207 207 338 338 394 394 526 526 244 244 '
    '282 375 450 394 432 432 638 588 638 588 244 244 544 601 544 601 544 601 544 601 '))
TIMES_BOLD = widths([(0x627, 0x628), (0xFE8D, 0xFE92)], (
    '217 649 217 234 649 649 271 271 '))


def times(n, name, table, text):
    """The font `n` and the widths of the characters of `text`, with every form of its Arabic letters."""
    plain = lambda c: extract.unicodedata.normalize('NFKC', c)
    have = sorted(c for c in table if set(plain(c)) <= set(text))
    return [f'n {n} {name}'] + ([f"w {n} {''.join(have)} {','.join(str(table[c]) for c in have)}"] if have else [])


def lacking(lang, chars, family):
    """A run without a language has the one of the presentation; a mark follows its base."""
    chars = ''.join(c for c in chars if not c.isspace() and extract.unicodedata.category(c)[0] != 'M')
    return f"x {lang or 'pt-BR'} {chars} {family.replace(' ', '_')}"


def links(out):
    for name in ('pp-clicks', 'pp-jumps', 'pp-rules'):
        with open(os.path.join(SYN, name + '.links.tsv'), encoding='utf-8') as f:
            rows = [l.rstrip('\n').split('\t') for l in f if l.strip() and l[0] != '#']
        lines = ['only links', 'hidden omit']
        for page in range(max(int(r[0]) for r in rows) + 1):
            lines.append('page 960 540')
            lines += ['a %s %s' % (' '.join(num(float(v)) for v in r[2:6]), r[1]) for r in rows if int(r[0]) == page]
        os.makedirs(out, exist_ok=True)
        with open(os.path.join(SYN, name + '.pptx'), 'rb') as a, open(os.path.join(out, name + '.pptx'), 'wb') as b:
            b.write(corpus.lighter(a.read()))
        record(os.path.join(out, name + '.office'), lines)


def fallback(out):
    # `pp-fallback.pptx`: a line per script, `<code> <text>`
    with open(os.path.join(SYN, 'pp-fallback.faces.tsv'), encoding='utf-8') as f:
        faces = dict(l.rstrip('\n').split('\t') for l in f if l.strip() and l[0] != '#')
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(SYN, 'pp-fallback.pptx'), 'rb') as a, open(os.path.join(out, 'pp-fallback.pptx'), 'wb') as b:
        b.write(corpus.lighter(a.read()))
    xml = zipfile.ZipFile(os.path.join(SYN, 'pp-fallback.pptx')).read('ppt/slides/slide1.xml').decode()
    lines = ['only faces']
    for code, lang, text in re.findall(r'<a:t>(\w+) </a:t></a:r><a:r><a:rPr(?: lang="([^"]*)")?[^>]*>.*?<a:t>(.*?)</a:t>', xml):
        lines.append(lacking(lang, text, faces[code]))
    assert len(lines) == len(faces) + 1
    record(os.path.join(out, 'pp-fallback.office'), lines)
    for c in load('fallback-oracle', 'ppt.json')['configs']:
        font, name = c['font'], f"{c['config']}-{c['font'].lower().replace(' ', '-')}"
        # MS Mincho and PMingLiU are not on Windows by default; Yu Gothic has no Hangul and Times New Roman no U+21D2 (read in the font files)
        slides, shapes, lines = [], '', ['only faces', 'without MS_Mincho', 'without PMingLiU', 'without Yu_Gothic \ud55c\uad6d\uc5b4', 'without Times_New_Roman \u21d2']
        faces = f'<a:latin typeface="{font}"/>' + (f'<a:ea typeface="{font}"/><a:cs typeface="{font}"/>' if c['config'] == 'set' else '')
        for i, s in enumerate(c['samples']):
            lang = f' lang="{s["lang"]}"' if s['lang'] else ''
            para = f'<a:p><a:r><a:rPr{lang} sz="1400" dirty="0">{faces}</a:rPr><a:t>#{s["n"]} {esc(s["text"])}</a:t></a:r></a:p>'
            shapes += box(i % 30 + 2, f'#{s["n"]}', 40 + 300 * (i % 30 // 15), 20 + 33 * (i % 15), 290, 30, {'wrap': 'square'}, para)
            if i % 30 == 29 or i == len(c['samples']) - 1:
                slides.append(shapes)
                shapes = ''
            for f in s['faces']:
                if f['family'] != font and not f['notdef']:
                    lines.append(lacking(s['lang'], f['chars'], f['family']))
        deck(os.path.join(out, name + '.pptx'), slides)
        record(os.path.join(out, name + '.office'), lines)


def rtl(out):
    """The rules of `write/tools/bidi-lab/layout-gen.mjs`: one text box per case, Liberation Serif 24 pt."""
    def run(r):
        t, font = r['t'], r.get('font', 'Liberation Serif')
        lang = r['lang'] if 'lang' in r else 'he-IL' if re.search('[\u0590-\u05ff]', t) else 'ar-SA' if re.search('[\u0600-\u06ff]', t) else 'en-US'
        a = (f' lang="{lang}"' if lang else '') + ' sz="2400"' + (' b="1"' if r.get('b') else '') + (f' spc="{r["spc"]}"' if r.get('spc') else '')
        way = '' if 'rtl' not in r else f'<a:rtl val="{r["rtl"]}"/>'
        pr = (f'<a:rPr{a} dirty="0"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:latin typeface="{font}"/><a:cs typeface="{font}"/>{way}</a:rPr>')
        return ''.join((f'<a:r>{pr}<a:t>\t</a:t></a:r>' if i else '') + (f'<a:r>{pr}<a:t>{esc(p)}</a:t></a:r>' if p else '') for i, p in enumerate(t.split('\t')))

    groups = {}
    for c in load('rtl-layout-oracle', 'ppt.json')['cases']:
        groups.setdefault(c['slide'], []).append(c)
    for name, cases in groups.items():
        shapes, seen, bold = '', {}, set()
        for i, c in enumerate(cases):
            b = c['box']
            paras = ''.join(f"<a:p><a:pPr{attrs(p['ppr'])}>{p['pprInner']}</a:pPr>{''.join(map(run, p['runs']))}</a:p>" for p in c['paras'])
            shapes += box(i + 2, c['id'], b['x'], b['y'], b['w'], b['h'], {'wrap': 'square', **b['body']}, paras)
            # the lines next to a box were given to two cases: each element once
            seen.update({(e['y'], e['l'], e['r'], e['text']): e for l in c['lines'] for e in l['els']})
            # the lab has no font name; the widths of these elements are the ones of the bold font (the digits have the same)
            strong = [r['t'] for p in c['paras'] for r in p['runs'] if r.get('b')]
            bold.update((e['y'], e['l'], e['text']) for l in c['lines'] for e in l['els']
                        if b['y'] <= e['y'] <= b['y'] + b['h'] and any(e['text'].strip() in t for t in strong))
        glyphs, font = [], lambda text: 'TimesNewRoman' if re.search('[\u0600-\u06ff]', text) else 'LiberationSerif'
        for (y, l, r, text), e in sorted(seen.items(), key=lambda x: (x[0][0], x[0][1])):
            # one glyph per element, its text as it is seen; the space at the end of a line is not part of it
            shown = clusters(text)[::-1] if e['rtl'] else [text]
            space = 0.25 * e['em'] * (len(text) - len(text.rstrip()))
            at, l, r = l, *((l + space, r) if e['rtl'] else (l, r - space))
            glyphs.append([l, y, r, y, e['em'], 0.0, '000000', font(text) + '-Bold' * ((y, at, text) in bold), ''.join(shown), False])
        deck(os.path.join(out, name + '.pptx'), [shapes])
        lines, number = ['page 960 540'], {}
        for g in glyphs:
            if g[7] not in number:
                number[g[7]] = len(number) + 1
                table = {'TimesNewRoman': TIMES, 'TimesNewRoman-Bold': TIMES_BOLD}.get(g[7], {})
                lines += times(number[g[7]], g[7], table, ''.join(h[8] for h in glyphs if h[7] == g[7]))
        for l in extract.lines(glyphs, 960, 540):
            l['g'] = [g[:4] + (number[g[4]],) + g[5:] for g in l['g']]
            lines.append(f"t {num(l['v'])} {num(l['u0'])} {num(l['u1'])} {num(l['size'])} 000000 {extract.counted(l, 4)} {l['text']}")
            at = 0
            for g in l['g']:
                lines.append(f"e {at} {len(g[2])} {num(min(g[0], g[6]))} {num(max(g[0], g[6]))}")
                at += len(g[2])
        record(os.path.join(out, name + '.office'), lines)


def clusters(text):
    out = []
    for ch in text:
        # lam and alef are one glyph
        if out and (extract.unicodedata.combining(ch) or out[-1] == '\u0644' and ch == '\u0627'):
            out[-1] += ch
        else:
            out.append(ch)
    return out


def elements(c, all, part):
    """The measured edge of each element of `part` of a bidi line (its characters as they are seen)."""
    out, at, where = [], 0, {}
    for i in part:
        n = len(extract.norm(c['text'][i]))
        where[i] = (at, n)
        at += n
    for e in all:
        x, way = e['x'], -1 if e['bidi'] % 2 else 1
        offsets = [i for i in e['offsets'] if i in where]
        # the pen is before the spaces (and the isolates, one em each) the element starts with
        while offsets and c['text'][offsets[0]] in ' \xa0\u2066\u2067\u2068\u2069':
            x += way * (0.25 if c['text'][offsets[0]] in ' \xa0' else 1) * c['fontSizePt']
            offsets.pop(0)
        spots = sorted(where[i] for i in offsets if where[i][1])
        if not spots:
            continue
        first, n = spots[0][0], sum(s[1] for s in spots)
        assert spots[-1][0] + spots[-1][1] == first + n, (c['case'], e)
        out.append(f"e {first} {n} ? {num(x)}" if way < 0 else f"e {first} {n} {num(x)} ?")
    return out


def by_language(text, right):
    """The runs PowerPoint splits a typed text into: the language changes at a letter of the other direction, and what is no
    letter stays with the letters before it (read back from the deck the lab saved, `core/docs/modules/uo-text-bidi.md`)."""
    out = []
    lang = 'he-IL' if right else 'en-US'
    for ch in text:
        way = extract.unicodedata.bidirectional(ch)
        if '\u0591' <= ch <= '\u05ff':
            way = 'R'  # the points too
        lang = {'L': 'en-US', 'R': 'he-IL', 'AL': 'ar-SA'}.get(way if ch not in '\u200e\u200f\u061c' else '', lang)
        if out and out[-1][0] == lang:
            out[-1][1] += ch
        else:
            out.append([lang, ch])
    return out


def bidi(out):
    """The rules of `write/tools/bidi-lab/office-export.ps1`: a text box of 880 x 400 pt at (40, 60), Times New Roman 24 pt.

    The lab kept where the pen starts each element: the right edge of a right-to-left one, the left edge of another. Its other
    edge is where the next one starts; the end of the last one is not known."""
    for file in sorted(os.listdir(os.path.join(FIX, 'bidi-oracle'))):
        if not file.endswith('.ppt.json'):
            continue
        c = load('bidi-oracle', file)
        right = c['base'] == 'rtl'
        font = '<a:latin typeface="Times New Roman"/><a:cs typeface="Times New Roman"/>'
        run = ''.join(f'<a:r><a:rPr lang="{lang}" sz="2400" dirty="0">{font}</a:rPr><a:t>{esc(t)}</a:t></a:r>'
                      for lang, text in by_language(c['text'], right) for t in re.split('(\t)', text) if t)
        para = f'<a:p><a:pPr algn="{"r" if right else "l"}" rtl="{int(right)}"/>{run}</a:p>'
        lines = ['page 960 540'] + times(1, 'TimesNewRomanPSMT', TIMES, c['text'])
        for l in c['lines']:
            # a tab is a gap: a line on each side of it
            parts = [[]]
            for i, _ in l['visual']:
                if c['text'][i] == '\t':
                    parts.append([])
                else:
                    parts[-1].append(i)
            for part in parts:
                seen = extract.norm(''.join(c['text'][i] for i in part))
                if seen:
                    lines.append(f"t {num(l['y'])} ? ? {c['fontSizePt']} 000000 1 {seen}")
                    lines += elements(c, l['elements'], part)
        name = file[:-len('.ppt.json')]
        deck(os.path.join(out, name + '.pptx'), [box(2, name, 40, 60, 880, 400, {'wrap': 'square', 'rtlCol': int(right)}, para)])
        record(os.path.join(out, name + '.office'), lines)


def dates(out):
    """The 14 automatic dates of PowerPoint in 16 languages and without one (each language at the time it was measured)."""
    with open(os.path.join(CORE, 'crates', 'uo-dml-render', 'tests', 'data', 'ppt_datetime_fields.tsv'), encoding='utf-8') as f:
        rows = [l.rstrip('\n').split('\t') for l in f if l.strip()]
    clock = next(r for r in rows if r[0] == 'datetime11')
    for k, lang in enumerate(rows[0][1:], 1):
        shapes, lines = '', ['clock 20261118' + clock[k].replace(':', ''), 'only dates']
        for i, row in enumerate(rows[1:]):
            attr = '' if lang == 'none' else f' lang="{lang}"'
            # the text of the file is another one: the answer is what PowerPoint puts in its place
            field = f'<a:p><a:fld id="{{B5F6A4C1-0000-4000-8000-{i + 1:012X}}}" type="{row[0]}"><a:rPr{attr}/><a:t>x</a:t></a:fld></a:p>'
            shapes += box(i + 2, row[0], 40, 20 + 34 * i, 600, 30, {'wrap': 'square'}, field)
            lines.append(f'd {row[0]} {row[k]}')
        deck(os.path.join(out, lang + '.pptx'), [shapes])
        record(os.path.join(out, lang + '.office'), lines)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    for make in (links, fallback, rtl, bidi, dates):
        make(os.path.join(sys.argv[1], make.__name__))
