"""The Excel runs of the repository as documents of the conformance corpus (core/tests/corpus/sheet/*.uoc).

    python -I tools/conformance/xlsx-corpus.py [group ...]      writes the groups (none: all of them)
    python -I tools/conformance/xlsx-corpus.py why              writes only the `@ why` of the documents, from the table below
    python -I tools/conformance/xlsx-corpus.py answer <folder>  puts a new print of sheet/print in the group (below)
    cargo conformance pack sheet/<group> <an empty folder>      shortens a group (parts that repeat become references)

The sources are what the Excel labs left (core/docs/modules/uo-xlsx.md); a group whose source is gone is left as it is.
The records are described in core/crates/uo-conformance/src/sheet.rs. Nothing here runs Excel: a new run of a lab
(core/crates/uo-xlsx/tools/excel-*.ps1) is converted by the same functions.

Printing sheet/print again, all of it, also the documents that print the date or their folder (office.mjs refuses those):

    cargo conformance unpack sheet/print/ C:/docs/in            a folder that may be in a public repository
    in C:/docs: cases.json, the list of the names without .xlsx; then, through tools/parallel/word-lock.mjs,
    powershell -NoProfile -ExecutionPolicy Bypass -File <repo>/core/crates/uo-xlsx/tools/excel-print.ps1 -Dir . -Out . > excel.jsonl
    python -I tools/conformance/excel-pages.py C:/docs/rec C:/docs/pdf/*.pdf
    python -I tools/conformance/xlsx-corpus.py answer C:/docs

then `pack` as above, and delete the folder: the PDFs have Office's fonts in them.
"""
import base64
import datetime
import json
import os
import re
import sys
import zipfile
import zlib

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'core/tests/corpus/sheet')
XLSX = os.path.join(ROOT, 'core/crates/uo-xlsx/tests')
M3 = os.path.join(XLSX, 'oracle/excel-m3')
FIXTURES = os.path.join(ROOT, 'core/tests/fixtures')
FONT = re.compile(r'\.(odttf|fntdata|ttf|otf|ttc|woff2?)$', re.I)


# ---------------------------------------------------------------- the corpus format (uo_testkit::corpus)

def escape(line):
    out = line.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r')
    if out.endswith('\t'):
        out = out[:-1] + '\\t'
    if out.endswith(' '):
        out = out[:-1] + '\\s'
    return '\\' + out if out[:1] in tuple('-=@#') else out


def deflate(data):
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    return z.compress(data) + z.flush()


def neutral(name, data):
    """The part without who saved it and in which folder: the repository is public. The rest is byte for byte the file's."""
    if name == 'xl/workbook.xml':
        return re.sub(rb'(<x15ac:absPath url=")[^"]*', rb'\1C:\\docs\\', data)
    if name == 'docProps/core.xml':
        return re.sub(rb'(<(dc:creator|cp:lastModifiedBy)>)[^<]+', rb'\1Author', data)
    return re.sub(rb'(<author>)[^<]+', rb'\1Author', data) if re.fullmatch(r'xl/comments\d*\.xml', name) else data


class Case:
    def __init__(self, name, path=None, props=(), base=None):
        self.name, self.props, self.parts, self.base = name, dict(props), [], base
        if path:
            self.read(path)

    def read(self, path):
        ext = os.path.splitext(path)[1][1:]
        self.props['ext'] = ext
        if ext == 'xls':
            self.parts.append(('!raw.deflate', deflate(open(path, 'rb').read())))
            return
        with zipfile.ZipFile(path) as z:
            for i in z.infolist():
                if FONT.search(i.filename):
                    raise SystemExit(f'{path} embeds the font {i.filename}')
                if not i.is_dir():
                    self.parts.append((i.filename, neutral(i.filename, z.read(i))))

    def record(self, name, lines):
        self.parts.append(('!' + name, ''.join(l + '\n' for l in lines)))
        return self

    def has(self, text):
        return any(isinstance(d, bytes) and text in d for _, d in self.parts)

    def text(self):
        out = [f'\n=== {self.name}'] + [f'@ {k} {v}' for k, v in self.props.items()]
        if self.base:
            out += [f'--- {n} = {self.base.name}' for n, _ in self.base.parts if n[0] != '!']
        for name, data in self.parts:
            if isinstance(data, bytes):
                try:
                    text = data.decode('utf-8')
                except UnicodeDecodeError:
                    text = '\0'
                if '\0' in text or name == '!raw.deflate':
                    b = base64.b64encode(data).decode()
                    out += [f'--- {name} : base64'] + [b[i:i + 116] for i in range(0, len(b), 116)]
                    continue
                lines = re.split(r'(?<=>)(?=<)|(?<=\n)', text)
                out += [f'--- {name}'] + [escape(l) for l in lines if l]
            else:
                out += [f'--- {name}'] + [escape(l) if l else '\\e' for l in data.split('\n')[:-1]]
        return '\n'.join(out) + '\n'


def write(group, cases):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, group + '.uoc')
    for c in cases:
        reason = why(c.name, ''.join(d for _, d in c.parts if isinstance(d, str)))
        if reason:
            c.props['why'] = reason
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('uo-corpus 1\n' + ''.join(c.text() for c in cases))
    print(f'{group}: {len(cases)} documents, {os.path.getsize(path)} bytes')


# ---------------------------------------------------------------- records

def field(s):
    """A field of a record: the tabs and newlines of a text are escaped; half a surrogate pair is what Excel shows for it."""
    s = str(s).encode('utf-16-le', 'surrogatepass').decode('utf-16-le', 'replace')
    return s.replace('\\', '\\\\').replace('\t', '\\t').replace('\n', '\\n').replace('\r', '\\r')


def line(*fields):
    return '\t'.join(field(f) for f in fields).rstrip('\t') if fields[-1] == '' else '\t'.join(field(f) for f in fields)


def number(s):
    x = float(s)
    return str(int(x)) if x == int(x) and abs(x) < 1e15 else repr(x)


def results(mode):
    with open(f'{M3}/results/{mode}.jsonl', encoding='utf-8') as f:
        return [json.loads(l) for l in f if l.startswith('{')][1:]


def value(ty, v):
    if ty == 'empty' or v is None:
        return ''
    if ty == 'n':
        return number(v)
    if ty == 'b':
        return 'TRUE' if v else 'FALSE'
    return v if ty == 'e' else "'" + str(v)


def typed(v, formula=''):
    """The value of a run that kept no type: a text that is an error only where a formula gave it."""
    if isinstance(v, bool):
        return value('b', v)
    if isinstance(v, (int, float)):
        return number(v)
    return v if v and v.startswith('#') and formula.startswith('=') else value('empty' if v is None else 's', v)


# ---------------------------------------------------------------- groups

# Why a document differs from Excel (`@ why`; the distances are in expected.tsv)
CHART = "the axes, labels and plot area of a chart are up to 3 pt from Excel's"
NARROW = 'Excel interrupts the gridlines where a text overflows its column'
HEADS = 'Excel prints the headings with lines of 8 dots'
SLICES = 'the labels of the slices are up to 23 pt away'
XLFN = 'a function newer than Excel 97 is read from a .xls as _xludf._xlfn.NAME and gives #NAME?'
SPACES = 'a stored text result loses its outer spaces'
ZERO = 'a formula without a stored value whose result is 0 is empty, also on the painted grid; Excel shows 0'
CIRCULAR = 'a circular reference with iteration moves on at every calculation: Excel would not give its value twice'
WHY = {
    'papers': 'the printer scales the Letter page to A4, and puts its header where the one of A4 is',
    'fonts': 'Aptos Narrow has no metric twin: right and centred texts move; Excel prints no gridlines under a filled cell',
    'fonts-cal': 'Excel prints no gridlines under a filled cell',
    'overflow': 'Aptos Narrow has no metric twin: right and centred texts move',
    'hf-styles': 'Excel writes "a&B" for "a&&b"; Aptos Narrow has no metric twin',
    'hf-codes': 'Arial bold 14 in a header: the GDI ascent of VDMX (6 dots more)',
    'numbers-hash': 'General numbers in narrow columns: Excel shortens the decimals before ####',
    's-smoke': 'where Excel puts the hashes of ####',
    's-showcase': 'booleans and errors centred by Excel, dates 2-6 pt off, wrapped text in a merged cell; the print has neither the '
                  'style of a table nor data bars, and other widths for underlines and double borders; ' + CHART,
    's-gaps-smoke': 'rich text is painted as one run; a gradient is printed in one colour',
    's-demo': 'accounting format: GDI advances of the padded number (0.56 pt)',
    'cal-calibri16': 'a 55.7-character column of a 16 pt Normal font: 6 dots; ' + NARROW,
    **dict.fromkeys(('cal-arial10', 'cal-aptosn', 'cal-liberation', 'cal-calibri'), NARROW),
    'nf-calibri-20': 'Excel cuts the last column of a page at the right margin',
    'merge-break': 'Excel prints no gridlines inside a merged cell',
    **dict.fromkeys(('headings', 'grid-head', 'dr-center-head'), HEADS),
    'bw-draft': 'black and white: Excel prints the texts in black and no fill, and in draft no gridlines',
    'dr-draft': 'Excel prints no gridlines in draft',
    'dr-pic-offsets': 'an offset past its cell: Excel prints a sliver of the first pixel column; it resamples a 10 px high picture',
    'dr-widths': 'General numbers in a column of half a character',
    'dr-crop-rot': 'Excel embeds the cropped pixels, the engine clips the whole picture',
    'dr-shapes': 'Excel rasterizes the shadow of the shape and of its text at its own resolution; a line of 0.75 pt is 1 pt here',
    'dr-group-cxn': 'Excel fills the outline of a connector, the engine strokes it; the turned shape of the group is 2 pt off',
    'dr-formats': 'the shapes of the metafile have a black outline here and none in Excel',
    'dr-hf-text-image': 'Excel lays the picture of a header inline, the engine at the edge of the section',
    'dr-rich': 'rich text is painted as one run, and its row has another height',
    **dict.fromkeys(('dr-chart-one', 'dr-chart-col', 'dr-chart-bar', 'dr-chart-stacked', 'dr-chart-line', 'dr-chart-area', 'dr-break-row',
                     'dr-break-col', 'dr-titlecols', 'dr-scale50', 'dr-scale150', 'dr-fit', 'dr-land', 'dr-outside-chart', 'dr-chartsheet',
                     'dr-chartsheet-default'), CHART),
    **dict.fromkeys(('dr-chart-pie', 'dr-chart-doughnut'), CHART + '; ' + SLICES),
    'dr-chart-scatter': CHART + '; the horizontal axis is wider in Excel, and its markers with it',
    'dr-chartsheet-p': CHART + '; Excel cuts a chart wider than the page at the margin and lays it out in what is left',
    'undo-restore': 'Fill Down writes a number of 17 digits with 15',
    **dict.fromkeys(('find-part', 'find-whole'), 'for a lone ~ Excel stops at the cell the search starts from'),
    'right-to-left': 'the print has no cell indent yet; a line past the left edge of the page starts where it is cut',
    'a-cells': 'Excel stored #NAME? for TRANSPOSE and an array SUM, which is not explained; PMT differs in the last bit',
    'b-book': CIRCULAR,
    'xls1-0040': XLFN + '; ' + SPACES,
    **dict.fromkeys(('xls1-0058', 'xls1-0073'), XLFN),
    'biff5-demo': 'the five formulas of a BIFF5 file are read as their values',
}
FRAME = 'Excel frames the printed gridlines with a line of 8 dots, the engine with one of 1'


def why(name, records):
    """The cause for a document, from its name and from what its records show."""
    out = [WHY[name]] if name in WHY else []
    if re.search(r'^h 0\.1\t', records, re.M) and re.search(r'^h 1\t', records, re.M) and WHY.get(name) != HEADS:
        out.append(FRAME)
    if re.search(r'^[A-Z]+\d+\t0\tf:=.*\tt:0$', records, re.M) and name.startswith('sh'):
        out.append(ZERO)
    return '; '.join(out) or None


# Letter on the A4 of Microsoft Print to PDF: the scale and the place of the page (`@ printer`, sheet/print.rs)
PRINTER = {'letter-land': '0.95193 0.9506 42.99 2.763', 'land-nopaper': '0.95193 0.9506 42.99 2.763',
           'papers': '0.95218 0.9506 2.405 43.45'}


def saved_lines(xml):
    """`!saved`: the <sheetData> Excel wrote (see sheet/saved.rs)."""
    out = []
    data = re.search(r'<sheetData>(.*?)</sheetData>', xml, re.S)
    for tag, body in re.findall(r'<row([^>]*?)(?:/>|>(.*?)</row>)', data[1] if data else '', re.S):
        a = dict(re.findall(r' (\w+)="([^"]*)"', tag))
        row = [f'row {a["r"]}'] + [f'{k}={a[k]}' for k in ('customHeight', 'hidden', 's', 'customFormat') if k in a]
        out.append(' '.join(row + [f'ht={a[k]}' for k in ('ht',) if k in a]))
        for ctag, cbody in re.findall(r'<c ([^>]*?)(?:/>|>(.*?)</c>)', body, re.S):
            c = dict(re.findall(r'(\w+)="([^"]*)"', ctag))
            f, v = (re.search(rf'<{k}[^>]*>(.*?)</{k}>', cbody, re.S) for k in 'fv')
            out.append(f'{c["r"]}\t{c.get("s", "")}\t{"=" + f[1] if f else v[1] if v else ""}'.rstrip('\t'))
    return out


def group_open():
    """What Excel makes of malformed and stale workbooks: the cells, the repair, the file it saves (modes files, sh3)."""
    out = []
    ops = {c['id']: c['ops'] or [] for c in json.load(open(f'{M3}/cases.json', encoding='utf-8'))}
    for o in results('files'):
        c = Case(o['id'], f'{M3}/in/{o["id"]}.xlsx', {'repaired': 'yes' if o['repaired'] else 'no'})
        steps = ['> open']
        for x in o['before']['cells']:
            f = x['f'] if x['f'].startswith('=') else ''
            steps.append(line(x['a'], typed(x['v'], f), 'f:' + f, 't:' + x['t']))
        for op in ops[o['id']]:
            kind, ref = op.split(':')
            # Excel's file is the answer: it was not asked for the cells again
            steps.append(line('>? ' + kind, ref))
        c.record('steps', steps)
        out.append(c.record('saved', saved_lines(open(f'{M3}/saved/{o["id"]}.sheet1.xml', encoding='utf-8').read())))
    for o in results('sh3'):
        # opened with the calculation set to manual, Excel shows the stored values: the engine has no such setting
        if o['mode'] == 'automatic':
            b = o['B1']
            out.append(Case(o['id'], f'{M3}/in/{o["id"]}.xlsx').record('steps', ['> open', line('B1', typed(b['v'], b['f']), 'f:' + b['f'])]))
    return out


ACTION = {'ClearAll': 'clearall', 'ClearContents': 'clear', 'ClearFormats': 'clearformats', 'FillDown': 'filldown'}


def undo():
    """Mode `restore`: every cell after an undo is the one of the open."""
    spec = json.load(open(f'{M3}/undo-restore.json', encoding='utf-8'))
    formulas = {c[0] for c in spec['cells'] if c[1] in 'fa'} | {'C6'}

    def cell(x):
        f = x['f2'] if x['a'] in formulas else ''
        return line(x['a'], value(x['ty'], x['v']), 'f:' + f, 'a:' + x['arr'], 't:' + x['t'])

    steps, first = [], {}
    for o in results('restore'):
        if o['step'] == 'open':
            first = {x['a']: cell(x) for x in o['cells']}
            steps += ['> open', *first.values()]
            continue
        op, at = o['step'].split()
        mid, cells = o['afterOp'], o.get('cells') or [o['cell'], o['C2'], o['C6']]
        if o.get('cells') and steps[-1] != '> open':
            steps.append('> open')
            steps += first.values()
        steps.append(line('>? ' + ACTION[op], at))
        for a, v in ({k: mid[k] for k in ('A1', 'A9')} if isinstance(mid, dict) else {at: mid}).items():
            steps.append(line(a, value('empty' if v in (None, '') else 'n', v)))
        steps.append('> undo')
        steps += [cell(x) for x in cells if cell(x) != first[x['a']]]
    return Case('undo-restore', f'{M3}/in/undo-restore.xlsx').record('steps', steps)


def arrays():
    """Mode `cleararrays`: a clear over whole arrays, its undo (and the redo, which has to give the clear again)."""
    def cell(x):
        a = x['a']
        out = [a, value(x['ty'], x['v'])]
        if not (a[0] == 'O' and a != 'O10'):
            # not for the data table, whose formula Excel gives in its language; the cells of a spill show the anchor's
            if not (a[0] == 'K' and a != 'K1'):
                out.append('f:' + (x['f2'] if x['f2'].startswith('=') else ''))
            out.append('a:' + x['arr'])
        return line(*out, 's:' + str(int(x['nf'] != 'Geral')))

    out, first = [], {}
    for o in results('cleararrays'):
        if o['step'] == 'open':
            first = {x['a']: cell(x) for x in o['cells']}
            continue
        op, at = o['step'].split()
        steps = ['> open', *first.values(), line('> ' + ACTION[op], at)]
        steps += [cell(x) for x in o['after'] if cell(x) != first[x['a']]]
        steps.append('> undo')
        steps += [cell(x) for x in o['cells'] if cell(x) != first[x['a']]]
        steps.append('> redo')
        out.append(Case(f'{ACTION[op]}-{at.replace(":", "-").lower()}', f'{M3}/in/clear-arrays.xlsx').record('steps', steps))
    return out


CYCLES = {'iter1': 'cy-iter1', 'iter5': 'cy-iter5', 'converge100': 'cy-iter100', 'converge1': 'cy-iter1', 'lag1': 'cy-iter1',
          'lag5': 'cy-iter5', 'noiter': 'cy-noiter', 'noiter2': 'cy-noiter'}


def cycles():
    """Mode `cycles`: circular references through entries and recalculations."""
    out = []
    for name, book in CYCLES.items():
        steps, now = ['> open'], {}
        for o in results('cycles'):
            if o['scenario'] != name:
                continue
            step = o['step']
            if step.startswith('enter '):
                _, ref, text = step.split(' ', 2)
                steps.append(line('> set', ref, text.replace('RAND()', 'ALEATÓRIO()')))
            else:
                op, *args = step.split('|')
                if op == 'iterate':
                    break  # Excel's option: the setting of the engine is the one of the file
                if op in ('value', 'formula'):
                    steps.append(line('> set', *args))
                elif op == 'clear':
                    steps.append(line('> clear', *args))
                else:
                    steps.append(line('> calc', step))
            for a, v in o.items():
                if re.fullmatch(r'[A-Z]\d+', a) and now.get(a, '') != (v or ''):
                    now[a] = v or ''
                    steps.append(line(a, number(v) if v else ''))
        out.append(Case('cycle-' + name, f'{M3}/in/{book}.xlsx').record('steps', steps))
    return out


def counters():
    """Mode `multi`: a circular volatile counter moves by one for each operation, however many cells it writes."""
    g = [o['G1'] for o in results('multi')]
    assert all(b - a == 1 for a, b in zip(g, g[1:])), 'Excel moved the counter by one for each operation'
    ops = [('set', 'C1', '5'), ('paste', 'C1', '5\r\n' * 10), ('copy', 'C1:C10'), ('paste', 'D1'), ('set', 'E1', '=C1*2'),
           ('filldown', 'E1:E10'), ('clear', 'D1:D10'), ('clearall', 'E1:E10'), ('calc',)]
    steps = ['> open']
    for op in ops:
        steps.append(line('> ' + op[0], *op[1:]))
        if op[0] != 'copy':
            steps.append('G1\t+1')
    return Case('one-calculation', f'{M3}/in/mc-counters.xlsx').record('steps', steps)


def group_edit():
    return [undo(), *arrays(), *cycles(), counters()]


def group_find():
    """Find and Replace: the wildcards (modes wild, wildx) and the case table (modes sh2, sh2pairs)."""
    wild = json.load(open(f'{M3}/wild.json', encoding='utf-8'))
    out = []

    def texts(name, texts, runs):
        steps = ['> open']
        for i, t in enumerate(texts):
            steps += [line('> set', f'A{i + 1}', t), line(f'A{i + 1}', "'" + t)]
        for o in runs:
            how = o['look'] + ' case' * bool(o.get('case'))
            if 'found' in o:
                steps.append(line('> find', how, f'A{len(texts)}', o['q']))
                steps.append('= ' + ' '.join(f'A{i + 1}' for i in o['found']))
            else:
                steps.append(line('> replace', how, o['q'], o.get('r', '{}')))
                steps += [line(f'A{h["i"] + 1}', "'" * bool(h['now']) + h['now']) for h in o['hits'] or []]
        out.append(Case(name).record('steps', steps))

    runs = results('wild')
    for look in ('part', 'whole'):
        for case in (False, True):
            texts(f'replace-{look}' + '-case' * case, wild['texts'],
                  [o for o in runs if o['kind'] == 'replace' and o['look'] == look and bool(o['case']) == case])
        # Excel stops at the cell the search starts from when the pattern is a lone ~, which its Replace does not find
        texts(f'find-{look}', wild['texts'], [o for o in runs if o['kind'] == 'find' and o['look'] == look])
    texts('replace-literal', wild['texts'], [dict(o, look=o.get('look', 'part')) for o in runs if o['kind'] == 'repl'])
    texts('replace-tilde', wild['x']['texts'], results('wildx'))
    texts('case', json.load(open(f'{M3}/sh2.json', encoding='utf-8'))['texts'], results('sh2'))

    typed_cells = ['1234,5', '15/01/2025', '=A1*2', '="abc"&"def"', '50%', 'VERDADEIRO', '=SOMA(A1;A3)', '12345', '1*5', '-7,25']
    # the run gave the date and the percent another format (`NumberFormat` is local through COM): their bar is not Excel's
    bar = lambda x: [] if x['a'] in ('A2', 'A5') else ['b:' + x['fl']]
    cells = {x['a']: line(x['a'], typed(x['v'], x['f']), *bar(x)) for x in next(o for o in runs if o['kind'] == 'vals-setup')['cells']}
    start = ['> open'] + [line('> set', f'A{i + 1}', t) for i, t in enumerate(typed_cells)] + list(cells.values())
    steps = list(start)
    for o in runs:
        if o['kind'] == 'vals-find':
            how = o['look'] + ' values' * (o['lookIn'] == 'values')
            # A1, A2 and A7 have those formats, A6 shows #### : not what the texts of the session are
            skip = ['A1', 'A2', 'A6', 'A7'] if o['lookIn'] == 'values' else []
            steps.append(line('> find', how, 'A10', o['q'], *([' '.join(skip)] if skip else [])))
            steps.append('= ' + ' '.join(a for a in o['found'] or [] if a not in skip))
    out.append(Case('find-values').record('steps', steps))
    steps = list(start)
    for o in runs:
        if o['kind'] == 'vals-replace':
            steps.append(line('> replace', o['look'], o['q'], o['r']))
            for x in o['changed']:
                f = x['f'].startswith('=')
                steps.append(line(x['a'], typed(x['v'], x['f']), *(['b:' + x['fl']] if f else [])))
    out.append(Case('replace-values').record('steps', steps))

    # one step for each query: the characters it finds and the ones it does not
    matched = set(results('sh2pairs')[0]['matched'])
    pairs = {}
    for i, (q, t) in enumerate(json.load(open(f'{M3}/sh2-pairs.json', encoding='utf-8'))['pairs']):
        pairs.setdefault(q, []).append(('+' if i in matched else '-') + f'{t:04X}')
    out.append(Case('case-pairs').record('steps', ['> open'] + [line('> fold', f'{q:04X}', ' '.join(t)) for q, t in pairs.items()]))
    return out


def stretches(units):
    """(offset, right to left) from left to right -> `L0..6 R14..7`."""
    out = []
    for o, r in units:
        if out and out[-1][0] == r and o == out[-1][2] + (-1 if r else 1):
            out[-1][2] = o
        else:
            out.append([r, o, o])
    return ' '.join(('R' if r else 'L') + (str(a) if a == b else f'{a}..{b}') for r, a, b in out)


def bidi():
    """The bidi lab: one case on each sheet, the visual order of the units Excel drew."""
    folder = f'{ROOT}/write/tools/bidi-lab/.out/xl'
    lines = []
    for n, c in enumerate(json.load(open(f'{folder}/cases.json', encoding='utf-8'))):
        x = json.load(open(f'{FIXTURES}/bidi-oracle/{c["name"]}.xl{"-context" * (c["order"] == "context")}.json', encoding='utf-8'))
        assert x['text'] == c['text'], c['name']
        for k, l in enumerate(x['lines']):
            f = [f'{n + 1}!A1', f'@{l["range"][0]} ' * bool(k) + stretches(l['visual'])]
            for tag, drawn in (('m', True), ('p', False)):
                on = [str(m['offset']) for m in x['mirrors'] if m['mirrored'] is drawn and m['offset'] in {v[0] for v in l['visual']}]
                f += [f'{tag}:{",".join(on)}'] if on else []
            lines.append(line(*f))
    return Case('bidi', f'{folder}/xl.xlsx').record('order', lines)


def rtl():
    """Front D: the visual order and the left end of the lines of a left-to-right and a right-to-left sheet."""
    folder = f'{FIXTURES}/rtl-layout-oracle'
    out = []
    for n, sheet in enumerate(json.load(open(f'{folder}/xl.json', encoding='utf-8'))['sheets']):
        k = 0
        for r, row in enumerate(sheet['rows']):
            text = row['v'] if isinstance(row['v'], str) else None
            left = [True] * len(text or '')
            for i in range(3 if row.get('wrap') else 1):
                l = sheet['lines'][k]
                k += 1
                f = [f'{n + 1}!C{r + 1}', '']
                if text:
                    # where each piece Excel drew is in the text: the first place of it not taken yet
                    units = []
                    for e in sorted(l['els'], key=lambda e: e['l']):
                        t = e['text']
                        at = next(a for a in range(len(text)) if text.startswith(t, a) and all(left[a:a + len(t)]))
                        left[at:at + len(t)] = [False] * len(t)
                        o = [(a, e['rtl']) for a in range(at, at + len(t))]
                        units += o[::-1] if e['rtl'] else o
                    f[1] = f'@{min(u[0] for u in units)} ' * bool(i) + stretches(units)
                out.append(line(*f, f'x:{l["l"]}'))
    return Case('right-to-left', f'{folder}/xl.xlsx').record('order', out)


def formats():
    """The number formats of the format oracle: the text Excel shows for each value."""
    folder = f'{ROOT}/sheet/tools/excel-lab/results'
    shown = json.load(open(f'{folder}/oracle-format.json', encoding='utf-8-sig'))
    cells = [line(f'A{i + 1}', '?', 't:' + o['text']) for i, o in enumerate(shown)]
    return Case('formats', f'{folder}/oracle-src.xlsx').record('steps', ['> open'] + cells)


def faces():
    """The fallback lab: the font Excel drew each character with, where the cell's font lacks it."""
    serif = {'Times New Roman', 'Cambria', 'Georgia'}
    drawn = {}
    for c in json.load(open(f'{FIXTURES}/fallback-oracle/xl.json', encoding='utf-8'))['configs']:
        for s in c['samples']:
            for f in s['faces']:
                if f['family'] and f['family'] != c['font'] and not f['notdef']:
                    chars = drawn.setdefault((c['font'], f['family']), {})
                    chars.update(dict.fromkeys(f['chars']))
    lines = [line(font, 'serif' if font in serif else 'sans', family, ''.join(ch)) for (font, family), ch in drawn.items()]
    return Case('fallback-fonts').record('faces', lines)


def group_text():
    return [formats(), rtl(), bidi(), faces()]


def first_sheet(path, ansi):
    """The cells of the first sheet of a workbook as the lines of an `open`; `ansi`: as BIFF5 can store the texts."""
    from xml.etree import ElementTree
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    text = lambda e: ''.join(t.text or '' for t in e.iterfind('.//m:t', ns))
    with zipfile.ZipFile(path) as z:
        has = 'xl/sharedStrings.xml' in z.namelist()
        strings = [text(e) for e in ElementTree.fromstring(z.read('xl/sharedStrings.xml')).iterfind('m:si', ns)] if has else []
        sheet = ElementTree.fromstring(z.read('xl/worksheets/sheet1.xml'))
    out = ['> open']
    for c in sheet.iterfind('.//m:c', ns):
        t, v, f = c.get('t', 'n'), c.findtext('m:v', None, ns), c.find('m:f', ns)
        if t == 's':
            v = "'" + strings[int(v)]
        elif t == 'inlineStr':
            v = "'" + text(c)
        elif t == 'str':
            v = "'" + v
        elif t == 'b':
            v = 'TRUE' if v == '1' else 'FALSE'
        elif t == 'n':
            v = number(v) if v else ''
        if ansi:
            v = v and v.encode('cp1252', 'replace').decode('cp1252')
        if v or f is not None:
            # a cell that shares the formula of another one does not write it
            shown = ['f:'] if f is None else ['f:=' + f.text] if f.text else []
            out.append(line(c.get('r'), v or '', *shown))
    return out


# The samples Excel saved as .xls (SaveAs, BIFF8 and BIFF5): the cells have to be the ones of the sample
XLS_OF = {'biff5-demo': 'demo', 'biff5-gaps': 'gaps-smoke', 'biff5-merge': 'merge-smoke', 'biff5-smoke': 'smoke', 'smoke': 'smoke'}
# The .xls with formulas Excel calculated (without one, and with no .xlsx to compare with, a .xls has no answer here)
XLS = {'a-cells': {'now': '46350.35856597222'},  # what its =NOW() was
       'b-book': {}, 'd-sheet': {}, 'xls1-0040': {}, 'xls1-0058': {}, 'xls1-0073': {}}


def group_values():
    """Workbooks Excel saved: the values they store are its answer."""
    folder = f'{XLSX}/captures/workbooks/xls'
    out = [Case(n, f'{folder}/{n}.xls', {'saved-by': 'Excel', **props}) for n, props in XLS.items()]
    for n, sample in XLS_OF.items():
        steps = first_sheet(f'{ROOT}/sheet/samples/{sample}.xlsx', n.startswith('biff5'))
        out.append(Case(n, f'{folder}/{n}.xls', {'saved-by': 'Excel'}).record('steps', steps))
    return out + [Case('formula', f'{ROOT}/sheet/tools/excel-lab/results/003-formula/after.xlsx')]


# ---------------------------------------------------------------- the documents already in the corpus

def explain():
    """Writes the `@ why` of the documents of every group; the rest of their text stays."""
    for group in (*GROUPS, 'print'):
        path = f'{OUT}/{group}.uoc'
        with open(path, encoding='utf-8') as f:
            head, *docs = re.split(r'^=== ', f.read(), flags=re.M)
        for i, doc in enumerate(docs):
            name, rest = doc.split('\n', 1)
            old = re.search(r'^@ why (.*)\n', rest, re.M)
            # a record that is written as its difference from another does not show the frame: what was written stays
            reason = why(name, rest) or (old and old[1])
            if FRAME in (old[1] if old else '') and FRAME not in reason:
                reason += '; ' + FRAME
            rest = re.sub(r'^@ why .*\n', '', rest, flags=re.M)
            docs[i] = f'{name}\n' + (f'@ why {reason}\n' if reason else '') + rest
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write('=== '.join([head, *docs]))

def answer(folder):
    """Puts a print of `sheet/print` (excel-print.ps1 + excel-pages.py, see the head) in the group: the pages, the
    time and the folder they were printed at. Nothing else of the group changes."""
    now = {}
    with open(f'{folder}/excel.jsonl', encoding='utf-8-sig') as f:
        for o in (json.loads(l) for l in f if l.startswith('{')):
            if o.get('pdf') is True:
                d = datetime.datetime.fromisoformat(o['exportAt'][:26]) - datetime.datetime(1899, 12, 30)
                now[o['id']] = f'{d.total_seconds() / 86400:.8f}'
    path = f'{OUT}/print.uoc'
    with open(path, encoding='utf-8') as f:
        head, *docs = re.split(r'^=== ', f.read(), flags=re.M)
    done = []
    for i, doc in enumerate(docs):
        name = doc.split('\n', 1)[0]
        file = f'{folder}/rec/{name}.print'
        if name not in now or not os.path.exists(file):
            continue
        done.append(name)
        with open(file, encoding='utf-8') as f:
            record = '!print\n' + ''.join(escape(l) + '\n' for l in f.read().split('\n')[:-1])
        props, *parts = re.split(r'^--- ', doc, flags=re.M)
        parts = [p for p in parts if not p.startswith('!print')]
        set_ = {'now': now[name], 'path': os.path.join(os.path.abspath(folder), 'in') + os.sep if '&amp;Z' in doc else None,
                'why': why(name, record), 'printer': PRINTER.get(name)}
        keep = [l for l in props.split('\n')[1:] if l and l.split(' ')[1] not in set_]
        props = [name] + keep + [f'@ {k} {v}' for k, v in set_.items() if v]
        docs[i] = '--- '.join(['\n'.join(props) + '\n', *[p.rstrip('\n') + '\n' for p in parts], record + '\n'])
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('=== '.join([head, *docs]))
    print(f'print: {len(done)} of {len(docs)} answered, {os.path.getsize(path)} bytes')


# `print` has no source but the corpus itself: its answers come through `answer`
GROUPS = {'open': group_open, 'edit': group_edit, 'find': group_find,
          'text': group_text, 'values': group_values}

if __name__ == '__main__':
    if sys.argv[1:] == ['why']:
        explain()
        sys.exit()
    if sys.argv[1:2] == ['answer']:
        answer(sys.argv[2])
        sys.exit()
    for g in sys.argv[1:] or GROUPS:
        try:
            write(g, GROUPS[g]())
        except FileNotFoundError as e:
            print(f'{g}: left as it is, no {e.filename}')
