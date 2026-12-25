"""The formulas of core/tests/corpus/calc against Excel (the text is described in core/crates/uo-conformance/src/calc.rs).

    node tools/parallel/word-lock.mjs -- python tools/conformance/calc-cases.py excel <group> [--all]

asks the Excel of this machine (365, pt-BR) for the formulas of core/tests/corpus/calc/<group>.uoc whose value is `?`
(--all: every formula again) and writes its answers there; then `cargo conformance fmt`.

    node tools/parallel/word-lock.mjs -- python tools/conformance/calc-cases.py readback <group> …

asks only how Excel gives the formulas back, in English and in Portuguese, and leaves the values as they are. `=?` and `~?`
are formulas nobody asked about.

    python tools/conformance/calc-cases.py pack --oracle <folder> --structref <jsonl> --numfmt <json> …

is how the first corpus was made, from the JSON of tag v0.9.2 (the oracle folder of its calc package, <area>.cases.json with the
formulas and <area>.excel.json with the answers, and numfmt-oracle.json of its charts package).
"""
import argparse
import collections
import glob
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
from decimal import Decimal

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
CORPUS = os.path.join(ROOT, 'core', 'tests', 'corpus', 'calc')

# Why a formula is known to differ (<area>.known.json, in Portuguese): the start of the reason there -> here.
REASONS = [
    ('último dígito', 'last digits: Excel computes the series, the continued fraction or the iteration in an order that was not identified'),
    ('iterativa', 'iteration: Excel stops before full convergence, with a method that was not identified; 11 to 14 digits agree'),
    ('modelo ETS', "Excel's ETS AAA model (initial states, optimiser of alpha, beta and gamma) is not documented: exact series agree, noisy ones do not"),
    ('diferença de 1–4 ulps', 'rounding of the 15th digit: 1 to 4 ulps, the order of the operations or an extreme rate'),
    ('diferença de 1–3 ulps', "rounding of the 15th digit: 1 to 3 ulps (order of the operations, or Excel's exp/cos/cosh)"),
    ('borda do arredondamento', 'edge of the rounding of seconds (x*86400 within 1E-6 s of .5): Excel decides with a precision that was not identified'),
    ('cancelamento', "cancellation with a small y: the result depends on the last bit of Excel's exp/cos; differs from the 11th to 13th digit"),
    ('liquidação na série 0', 'settlement on serial 0 (an empty cell): Excel gives meaningless values in the COUP* functions'),
    ('contrato', 'an omitted argument and an empty cell: Excel uses the default (1) for the first and 0 for the second'),
    ('o MULTINOMIAL', "Excel's MULTINOMIAL is inexact (MULTINOMIAL(10) = 0.99999999999999933); ours is the exact product"),
    ('algoritmo do COMBIN', "Excel's COMBIN is not rounded (COMBIN(40,20) = 137846528819.99997); its method was not identified"),
    ('meio par substituto', "half a surrogate pair: the oracle's JSON replaced it with U+FFFD"),
    ('CELL("address")', "CELL(\"address\") of another sheet names the oracle's workbook ([Pasta3])"),
    ('idem: nome da pasta', "CELL(\"address\") of another sheet names the oracle's workbook ([Pasta3])"),
    ('meio segundo exato', 'exactly half a second: Excel rounds 2.5 to 2, 1.5 to 2 and 5.5 to 5; the rule was not identified'),
    ('IMCSCH', 'IMCSCH(700+i): Excel gives the opposite sign, a defect of Excel'),
    ('VDB com valor residual', 'VDB with a salvage above the cost: Excel depreciates the whole negative difference in the first period'),
    ('COUPDAYS', 'COUPDAYS on basis 1, settled on a month-end coupon: Excel uses another period (92, not 91)'),
    ('ACCRINT', 'ACCRINT with calc_method FALSE settled after the first coupon: Excel does not follow its documented formula'),
    ('ODDFPRICE', 'ODDFPRICE, quarterly on basis 3 with a long first coupon: differs in the 6th digit'),
    ('#OCUPADO!', 'STOCKHISTORY is pending in Excel and its #BUSY! spreads to the whole formula; the engine does not calculate asynchronously'),
    ('idem fix-cube-64', 'STOCKHISTORY is pending in Excel and its #BUSY! spreads to the whole formula; the engine does not calculate asynchronously'),
    ('\'"de":,0-\'', "'\"de\":,0-' with 3.75: Excel shows the literals only, as if the \":\" made a time section"),
    ('matriz mal condicionada', "an ill-conditioned matrix: 4 elements differ in the 15th digit (Excel's order of operations was not found)"),
    ('limite: o double', 'the largest number: Excel writes 9.99999999999999E+307 as 1E+308'),
]


def reason(text):
    return next((en for start, en in REASONS if text.startswith(start)), None) or sys.exit(f'no English for: {text}')


# ───────────── values ─────────────

def number(x):
    """A number as JavaScript writes it (the engine's own reading), with the capital E of Excel."""
    if isinstance(x, int) and abs(x) < 10**21:
        return str(x)
    x = float(x)
    if x == 0:
        return '0'
    a = abs(x)
    if 1e-6 <= a < 1e21:
        s = format(Decimal(repr(x)), 'f')
        return s[:-2] if s.endswith('.0') else s
    m, e = format(Decimal(repr(x)), 'e').split('e')
    if '.' in m:
        m = m.rstrip('0').rstrip('.')
    return f'{m}E{int(e):+d}'


def visible(s):
    """Control characters as their pictures (a line of the record has no other way to hold them)."""
    return re.sub(r'[\x00-\x1f]', lambda m: chr(0x2400 + ord(m[0])), s)


def scalar(x):
    if x is None:
        return ''
    if isinstance(x, bool):
        return 'TRUE' if x else 'FALSE'
    if isinstance(x, (int, float)):
        return number(x)
    if isinstance(x, dict):
        if 'e' in x:
            return x['e']
        x = x['s']
    return '"' + visible(x).replace('"', '""') + '"'


def array(rows):
    return ';'.join(','.join(map(scalar, r)) for r in rows)


def formula(c):
    """The formula Excel was given."""
    if 'f' in c:
        return c['f'] if c['f'].startswith('=') else '=' + c['f']

    def arg(a):
        if isinstance(a, dict):
            if 'omit' in a:
                return ''
            if 'arr' in a:
                return '{' + array(a['arr']) + '}'
            for k in ('ref', 'lambda'):
                if k in a:
                    return a[k]
        return scalar(a)
    return '=%s(%s)' % (c['fn'], ','.join(map(arg, c['args'])))


# ───────────── cells ─────────────

def col(n):
    s = ''
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def cell(a1):
    m = re.fullmatch(r'([A-Z]+)(\d+)', a1)
    c = 0
    for ch in m[1]:
        c = c * 26 + ord(ch) - 64
    return int(m[2]), c


def blocks(cells):
    """{(row, col): text} as `range<TAB>values` pairs: rectangles of values, one by one the formulas."""
    left, out = dict(cells), []
    for r, c in sorted(cells):
        if (r, c) not in left:
            continue
        v = left[r, c]
        if v.startswith('='):
            del left[r, c]
            out += [f'{col(c)}{r}', v]
            continue
        ok = lambda p: p in left and not left[p].startswith('=')
        c2 = c
        while ok((r, c2 + 1)):
            c2 += 1
        r2 = r
        while all(ok((r2 + 1, k)) for k in range(c, c2 + 1)):
            r2 += 1
        rows = [[left.pop((i, k)) for k in range(c, c2 + 1)] for i in range(r, r2 + 1)]
        end = '' if (r, c) == (r2, c2) else f':{col(c2)}{r2}'
        out += [f'{col(c)}{r}{end}', ';'.join(map(','.join, rows))]
    return out


def cell_texts(cells, formulas=None):
    out = {}
    for k, v in (cells or {}).items():
        out[cell(k)] = visible(v['f']) if isinstance(v, dict) and 'f' in v else scalar(v)
    for k, f in (formulas or {}).items():
        out[cell(k)] = visible(f)
    return out


def setup(c, prev):
    """The setup lines of a case (none when it has the workbook of the previous one) and its key for the next."""
    cells = cell_texts(c.get('cells'), c.get('formulas'))
    rest = []
    for n, cs in (c.get('sheets') or {}).items():
        rest.append('\t'.join([':sheet', n] + blocks(cell_texts(cs))))
    for n, f in (c.get('names') or {}).items():
        rest.append(f':name\t{n}\t{f}')
    for t in c.get('tables') or []:
        rest.append(f":table\t{t['name']}\t{t['ref']}" + ('\ttotals' if t.get('totals') else ''))
    for k, w in (('hiddenRows', ':hidden'), ('filteredRows', ':filtered')):
        if c.get(k):
            rest.append(w + '\t' + ','.join(map(str, c[k])))
    if c.get('date1904'):
        rest.append(':1904')
    if prev == (cells, rest) or (prev is None and not cells and not rest):
        return [], (cells, rest)
    whole = ['\t'.join([':cells'] + blocks(cells))] + rest
    if prev and prev[1] == rest:
        diff = {k: v for k, v in cells.items() if prev[0].get(k) != v}
        diff.update({k: '' for k in prev[0] if k not in cells})
        delta = '\t'.join([':cells+'] + blocks(diff))
        if len(delta) < sum(map(len, whole)):
            return [delta], (cells, rest)
    return whole, (cells, rest)


# ───────────── Excel's texts ─────────────

ERRORS = {'#NULL!': '#NULO!', '#VALUE!': '#VALOR!', '#NAME?': '#NOME?', '#NUM!': '#NÚM!', '#N/A': '#N/D', '#GETTING_DATA': '#OBTENDO_DADOS',
          '#SPILL!': '#DESPEJAR!', '#CONNECT!': '#CONECTAR!', '#BLOCKED!': '#BLOQUEADO!', '#FIELD!': '#CAMPO!'}
TOKEN = re.compile(r'''"(?:[^"]|"")*"|'(?:[^']|'')*'|\[[^\]]*\]|#[A-Z/0_]+[!?]?|\d+\.?\d*(?:E[+-]?\d+)?|\.\d+|[A-Z_a-z\\][\w.]*|.''', re.S)
FUNCTIONS = {}


def plain_text(v):
    """The displayed text that is not written: the value itself."""
    if isinstance(v, bool):
        return 'VERDADEIRO' if v else 'FALSO'
    if isinstance(v, (int, float)):
        return number(v).replace('.', ',')
    if isinstance(v, dict):
        return ERRORS.get(v['e'], v['e']) if 'e' in v else v['s']
    return v or ''


def plain_local(f):
    """The translation that is not written: function names, constants and separators."""
    out, depth, t = [], 0, TOKEN.findall(f)
    for i, k in enumerate(t):
        if k in '{}':
            depth += 1 if k == '{' else -1
        elif k == ',':
            k = '\\' if depth else ';'
        elif k[0].isdigit() or (k[0] == '.' and len(k) > 1):
            k = k.replace('.', ',')
        elif t[i + 1:i + 2] == ['(']:
            k = FUNCTIONS.get(k, k)
        else:
            k = {'TRUE': 'VERDADEIRO', 'FALSE': 'FALSO'}.get(k, ERRORS.get(k, k))
        out.append(k)
    return ''.join(out)


def answer(f, r):
    """The columns after the formula: the value, and what of the rest is not the plain form."""
    if r.get('err'):
        return ['refused']
    cols = ['{' + array(r['spill']) + '}' if r.get('spill') else scalar(r.get('v'))]
    if 'text' in r:
        t = r['text']
        if t and not t.strip('#'):
            cols.append("'#")
        elif t != plain_text(r.get('v')):
            cols.append("'" + visible(t))
    return cols + forms(f, r)


def forms(f, r):
    """The formula as Excel gives it back, and in Portuguese: nothing for the plain forms, `?` for what was not asked."""
    cols = []
    if r.get('f', '=?') != f:
        cols.append(visible(r.get('f', '=?')))
    if r.get('local') is None:
        cols.append('~?')
    elif r['local'] != plain_local(f):
        cols.append('~' + visible(r['local']))
    return cols


# ───────────── the group file ─────────────

def escape(line):
    if line == '':
        return '\\e'
    line = line.replace('\\', '\\\\')
    if line[0] in '-=@#':
        line = '\\' + line
    return line[:-1] + {' ': '\\s', '\t': '\\t'}[line[-1]] if line[-1] in ' \t' else line


def write(path, cases):
    """cases: [(name, [(prop, value)], [(record, lines)])]"""
    out = ['uo-corpus 1']
    for name, props, records in cases:
        out += ['', f'=== {name}'] + [f'@ {k} {v}' for k, v in props]
        for rec, lines in records:
            out += [f'--- !{rec}'] + [escape(x) for x in lines]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(out) + '\n')
    return os.path.getsize(path)


def short_ids(area, fn, ids):
    """The ids without what the group and the case already say."""
    for p in (f'{area}-{fn.lower()}-', f'{area}-'):
        if all(i.lower().startswith(p) and len(i) > len(p) for i in ids):
            ids = [i[len(p):] for i in ids]
            break
    seen, out = collections.Counter(), []
    for i in ids:
        seen[i] += 1
        out.append(i if seen[i] == 1 else f'{i}~{seen[i]}')
    return out


def pack_area(area, cases, excel, known):
    by = collections.OrderedDict()
    for c, r in zip(cases, excel, strict=True):
        assert c['id'] == r['id'], c['id']
        by.setdefault(c['fn'] or 'operators', []).append((c, r))
    out = []
    for fn, list_ in by.items():
        ids = short_ids(area, fn, [c['id'] for c, _ in list_])
        lines, prev, why = [], None, collections.OrderedDict()
        for i, (c, r) in zip(ids, list_):
            assert i[0] != ':' and not re.search(r'[\s=]', i), i
            s, prev = setup(c, prev)
            lines += s
            f = formula(c)
            head = ' '.join([i] + ([c['at']] if c.get('at') else []) + (['legacy'] if c.get('legacy') else []))
            lines.append('\t'.join([head, visible(f)] + answer(f, r)))
            if c['id'] in known:
                why.setdefault(reason(known[c['id']]), []).append(i)
        records = [('cases', lines)]
        if why:
            records.append(('known', [f'{w}\t{" ".join(i)}' for w, i in why.items()]))
        out.append((fn, [], records))
    return out


# Application.International: the settings the engine has
INTERNATIONAL = {'3': 'decimal', '4': 'group', '5': 'list', '6': 'row', '7': 'column', '14': 'array-column', '15': 'array-row', '17': 'date',
                 '18': 'time', '19': 'year', '20': 'month', '21': 'day', '22': 'hour', '23': 'minute', '24': 'second', '25': 'currency',
                 '26': 'general', '32': 'date-order'}


def pack_locale(load):
    lang = 'pt-BR'
    fns = [f"{f['name']}\t{f['canonical']}\t{f['local']}" for f in load(f'locale-{lang}.functions.json')['fns']]
    env = load(f'locale-{lang}.env.json')
    syntax = load(f'locale-{lang}.syntax.json')
    known = load(f'locale-{lang}.known.json')
    keys = ('canonical', 'local', 'r1c1', 'r1c1Local', 'file', 'fileShown', 'fileShownCanonical')
    same = dict(zip(keys, ('input', 'canonical', 'canonical', 'local', 'canonical', 'local', 'canonical')))
    lines = ['\t'.join(('id', 'set', 'input') + keys)]
    for c in syntax['cases']:
        row = [c['id'].removeprefix('locale-') + (f" {c['inTable']}" if 'inTable' in c else ''), c['set'], c['input']]
        row += ['-' if k not in c else '' if c[k] == c[same[k]] else c[k] for k in keys]
        lines.append('\t'.join(row).rstrip('\t'))
    why = "Excel shows the @ of a legacy formula of the file: a rule of the reader, not of the translation"
    assert all(k.startswith('file:locale-') for k in known)
    values = [dict(id=v['id'].removeprefix('locale-val-'), fn='values', f=v['formula']) for v in env['values']]
    return [
        ('functions', [], [('translations', fns)]),
        ('errors', [], [('translations', [f"{e['name']}\t{e['name']}\t{e['local']}" for e in env['errors'] if 'local' in e])]),
        ('separators', [], [('international', [f"{w}\t{env['international'][k]}" for k, w in INTERNATIONAL.items()])]),
        ('syntax', [('names', ' '.join(syntax['names']))],
         [('syntax', lines), ('known', [why + '\t' + ' '.join(k.removeprefix('file:locale-') + ':shown' for k in known)])]),
        *pack_area('locale', values, [dict(v, id=c['id']) for v, c in zip(env['values'], values)], {}),
    ]


def pack_implicit(pairs):
    lines = []
    for f, f2 in pairs:
        assert f2.replace('@', '') == f, f
        if f2 not in lines[-20:]:
            lines.append(f2)
    return [('catalogue', [], [('implicit', list(dict.fromkeys(lines)))])]


def pack_structref(path):
    rows = [json.loads(x) for x in open(path, encoding='utf-8-sig')]
    heads = rows[1]['headers']
    lines = [':cells\tA1:C4\t' + array([heads, [1, 2, 3], [4, 5, 6], [7, 8, 9]]), ':table\tTbl\tA1:C4']
    for n, r in enumerate(rows[2:], 1):
        head = f"{n} {r['at']}" if 'at' in r else str(n)
        tail = [scalar(r['v'])] + forms(r['in'], {'f': r['f2']}) if r['ok'] else ['refused']
        lines.append('\t'.join([head, r['in']] + tail))
    return [('colon', [], [('cases', lines)])]


def pack_numfmt(paths):
    notes, seen = collections.OrderedDict(), set()
    for p in paths:
        for c in json.load(open(p, encoding='utf-8-sig')):
            k = (c['fmt'], scalar(c['v']))
            # `*x` fills the column, and its width was not recorded
            if k not in seen and '*' not in c['fmt']:
                seen.add(k)
                notes.setdefault(c['note'] or 'basic', collections.OrderedDict()).setdefault(c['fmt'], []).append((k[1], c['text']))
    out = []
    for note, codes in notes.items():
        lines = []
        for n, (code, vs) in enumerate(codes.items(), 1):
            lines.append('\t'.join([str(n), visible(code)] + [visible(x) for v in vs for x in v]))
        out.append((re.sub(r'\W+', '-', note).strip('-'), [], [('formats', lines)]))
    names = [o[0] for o in out]
    assert len(names) == len(set(names)), names
    return out


def pack(o):
    load = lambda f: json.load(open(os.path.join(o.oracle, f), encoding='utf-8'))
    for f in load('locale-pt-BR.functions.json')['fns']:
        word(f['canonical'], f['local'])
    groups = {}
    for p in sorted(glob.glob(os.path.join(o.oracle, '*.cases.json'))):
        area = os.path.basename(p)[:-len('.cases.json')]
        known = load(f'{area}.known.json') if os.path.exists(p.replace('.cases.', '.known.')) else {}
        groups[area] = pack_area(area, load(f'{area}.cases.json'), load(f'{area}.excel.json'), known)
    groups['locale'] = pack_locale(load)
    groups['implicit'] = pack_implicit(load('implicit.f2.json')['pares'])
    groups['structref'] = pack_structref(o.structref)
    groups['numfmt'] = pack_numfmt(o.numfmt)
    for g, cases in groups.items():
        n = write(os.path.join(CORPUS, f'{g}.uoc'), cases)
        print(f'{g}: {len(cases)} cases, {sum(len(l) for c in cases for _, l in c[2])} lines, {n} bytes')


# ───────────── asking Excel ─────────────

def word(en, pt):
    en, pt = (re.match(r'=([\w.]+)\(', f) for f in (en, pt))
    if en and pt:
        FUNCTIONS[en[1]] = pt[1]


def unescape(line):
    real = {'n': '\n', 'r': '\r', 't': '\t', 's': ' ', 'e': ''}
    return re.sub(r'\\(.)', lambda m: real.get(m[1], m[1]), line)


def read(path):
    """The cases of a group as `write` takes them; a record written as the changes of another is given whole."""
    cases, names, rec = [], {}, None
    for line in open(path, encoding='utf-8').read().split('\n')[1:]:
        if line == '' or line.startswith('#'):
            continue
        if line.startswith('=== '):
            cases.append((line[4:], [], []))
            names[line[4:]] = {}
        elif line.startswith('--- '):
            m = re.fullmatch(r'--- !(\w+)(?: ([=<]) (\S+))?', line)
            base = names[m[3]][m[1]] if m[2] else []
            rec = names[cases[-1][0]][m[1]] = list(base)
            cases[-1][2].append((m[1], rec))
            shift = 0 if m[2] == '<' else None
        elif line.startswith('@@ '):
            first, n = map(int, line[3:].split())
            at = first - 1 + shift
            del rec[at:at + n]
            shift -= n
        elif line.startswith('@+ '):
            first, n = map(int, line[3:].split())
            source = (base if shift is not None else rec)[first - 1:first - 1 + n]
            at = at if shift is not None else len(rec)
            rec[at:at] = source
            at += n
            shift = None if shift is None else shift + n
        elif line.startswith('@ '):
            cases[-1][1].append(tuple(line[2:].split(' ', 1)))
        elif shift is None:
            rec.append(unescape(line))
        else:
            rec.insert(at, unescape(line))
            at, shift = at + 1, shift + 1
    return cases


def control(s):
    return re.sub('[\u2400-\u241f]', lambda m: chr(ord(m[0]) - 0x2400), s)


def values(text):
    """The array constant as rows of what the script gives to Excel."""
    rows = [[]]
    for v, end in re.findall(r'("(?:[^"]|"")*"|[^,;]*)([,;]|$)', text):
        if v.startswith('"'):
            x = {'s': control(v[1:-1].replace('""', '"'))}
        elif v.startswith('#'):
            x = {'e': v}
        elif v in ('', 'TRUE', 'FALSE'):
            x = {'': None, 'TRUE': True, 'FALSE': False}[v]
        else:
            # the bits: PowerShell reads some decimals one ulp away
            x = {'b': struct.pack('>d', float(v)).hex()}
        rows[-1].append(x)
        if not end:
            return rows
        if end == ';':
            rows.append([])


def fill(cells, pairs):
    for a1, v in zip(pairs[::2], pairs[1::2]):
        r, c = cell(a1.split(':')[0])
        for i, row in enumerate([[{'f': control(v)}]] if v.startswith('=') else values(v)):
            for j, x in enumerate(row):
                k = f'{col(c + j)}{r + i}'
                cells.pop(k, None)
                if x is not None:
                    cells[k] = x


def excel(o):
    path = os.path.join(CORPUS, f'{o.group}.uoc')
    for _, _, records in read(os.path.join(CORPUS, 'locale.uoc')):
        for line in dict(records).get('translations', []):
            word(*line.split('\t')[1:])
    cases, asked, places = read(path), [], []
    for _, _, records in cases:
        book = {'cells': {}}
        for line in (lines := dict(records).get('cases', [])):
            c = line.split('\t')
            if c[0] == ':cells':
                book = {'cells': {}}
            if c[0].startswith(':cells'):
                book['cells'] = dict(book['cells'])
                fill(book['cells'], c[1:])
            elif c[0] == ':sheet':
                fill(book.setdefault('sheets', {}).setdefault(c[1], {}), c[2:])
            elif c[0] == ':name':
                book.setdefault('names', {})[c[1]] = c[2]
            elif c[0] == ':table':
                book.setdefault('tables', []).append({'name': c[1], 'ref': c[2], 'totals': len(c) > 3})
            elif c[0] in (':hidden', ':filtered'):
                book[c[0][1:] + 'Rows'] = list(map(int, c[1].split(',')))
            elif c[0] == ':1904':
                book['date1904'] = True
            elif o.all or c[2:] in ([], ['?']):
                words = c[0].split(' ')[1:]
                at = next((w for w in words if w != 'legacy'), 'Z100')
                asked.append(dict(book, id=len(asked), f=control(c[1]), at=at, legacy='legacy' in words))
                places.append((lines, line))
    if not asked:
        sys.exit(f'{path}: no formula with the value ?')
    with tempfile.TemporaryDirectory() as tmp:
        given, answers = os.path.join(tmp, 'in.json'), os.path.join(tmp, 'out.json')
        json.dump(asked, open(given, 'w', encoding='utf-8'))
        subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(HERE, 'calc-excel.ps1'),
                        '-In', given, '-Out', answers], check=True)
        got = json.load(open(answers, encoding='utf-8-sig'))
    for q, (lines, line), r in zip(asked, places, got if isinstance(got, list) else [got], strict=True):
        assert q['id'] == r['id']
        head, f = line.split('\t')[:2]
        lines[lines.index(line)] = '\t'.join([head, f] + answer(q['f'], r))
    write(path, cases)
    print(f'{len(asked)} formulas answered in {path}')


BATCH = 200


def readback(o):
    """The formula columns of the groups asked again, all in one Excel."""
    for _, _, records in read(os.path.join(CORPUS, 'locale.uoc')):
        for line in dict(records).get('translations', []):
            word(*line.split('\t')[1:])
    groups, asked = {}, collections.OrderedDict()
    for g in o.groups:
        groups[g] = read(os.path.join(CORPUS, f'{g}.uoc'))
        for _, _, records in groups[g]:
            book, cells = {}, {}
            lines = dict(records).get('cases', [])
            for n, line in enumerate(lines):
                c = line.split('\t')
                if c[0].startswith(':cells'):
                    if c[0] == ':cells':
                        book, cells = {}, {}
                    fill(cells, c[1:])
                elif c[0] == ':sheet':
                    book = dict(book, sheets=book.get('sheets', []) + [c[1]])
                elif c[0] == ':name':
                    book = dict(book, names=dict(book.get('names', {}), **{c[1]: c[2]}))
                elif c[0] == ':table':
                    (r, first), (_, last) = map(cell, c[2].split(':'))
                    heads = [cells.get(f'{col(k)}{r}') for k in range(first, last + 1)]
                    heads = [h['s'] if isinstance(h, dict) else plain_text(h) for h in heads]
                    book = dict(book, tables=book.get('tables', []) + [dict(name=c[1], ref=c[2], totals=len(c) > 3, headers=heads)])
                elif c[0][0] != ':' and c[2:3] != ['refused']:
                    words = c[0].split(' ')[1:]
                    at = next((w for w in words if w != 'legacy'), None)
                    key = json.dumps([book, 'legacy' in words, at], ensure_ascii=False)
                    asked.setdefault(key, []).append((g, lines, n, control(c[1])))
    batches = []
    for key, forms_ in sorted(asked.items()):
        book, legacy, at = json.loads(key)
        size = 1 if at else BATCH
        batches += [(dict(book, legacy=legacy, at=at), forms_[i:i + size]) for i in range(0, len(forms_), size)]
    with tempfile.TemporaryDirectory() as tmp:
        given, answers = os.path.join(tmp, 'in.json'), os.path.join(tmp, 'out.json')
        json.dump([dict(b, f=[x[3] for x in l]) for b, l in batches], open(given, 'w', encoding='utf-8'))
        subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(HERE, 'calc-readback.ps1'),
                        '-In', given, '-Out', answers], check=True)
        got = json.load(open(answers, encoding='utf-8-sig'))
    changed = collections.Counter()
    for (_, list_), answers in zip(batches, got, strict=True):
        for (g, lines, n, f), r in zip(list_, answers, strict=True):
            c = lines[n].split('\t')
            if 'err' in r:
                print(f'{g} {c[0]} {f}: refused now, and it has a value ({r["err"]})', file=sys.stderr)
                continue
            new = '\t'.join([x for i, x in enumerate(c) if i < 3 or x[0] == "'"] + forms(f, r))
            if new != lines[n]:
                changed[g] += 1
                if o.verbose:
                    print(f'{g}: {lines[n]}  ->  {new}')
                lines[n] = new
    for g, cases in groups.items():
        write(os.path.join(CORPUS, f'{g}.uoc'), cases)
        print(f'{g}: {changed[g]} lines changed')


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = a.add_subparsers(required=True)
    x = sub.add_parser('excel')
    x.add_argument('group')
    x.add_argument('--all', action='store_true')
    x.set_defaults(run=excel)
    b = sub.add_parser('readback')
    b.add_argument('groups', nargs='+')
    b.add_argument('--verbose', action='store_true')
    b.set_defaults(run=readback)
    p = sub.add_parser('pack')
    p.add_argument('--oracle', required=True)
    p.add_argument('--structref', required=True)
    p.add_argument('--numfmt', nargs='+', required=True)
    p.set_defaults(run=pack)
    o = a.parse_args()
    o.run(o)


if __name__ == '__main__':
    main()
