# What PowerPoint does when a presentation plays by itself, as text: the `!office` record of the documents of
# core/tests/corpus/playback (its format is described in core/crates/uo-conformance/src/playback.rs).
#
# Usage: python tools/conformance/playback.py <folder with ppt.mp4> <deck.pptx> <out>/<name>.office
#
# `ppt-2.mp4` and `ppt-3.mp4` in the folder are the same deck exported two times more: what two of the three show is taken.
# The export also stops now and then: for up to 30 frames it draws none of the effects of a slide, in the same frames each time it
# is made of the same slides, and not when a slide before is left out. `ppt-part.txt` (`first last film.mp4 at`) then says which
# frames are of the film of a part of the deck (`capture-ppt.ps1 -Slides 4,5`), whose other frames have to be the same.
#
# The folder is what slides/tools/ppt-lab/playback/capture-ppt.ps1 leaves: ppt.mp4 (Presentation.CreateVideo, 30 frames a
# second), ppt-manifest.json (the transitions and effects as PowerPoint's object model names them) and ppt-slides/slideN.png
# (every slide with all its shapes). ours-timeline.json, of capture-ours.mjs next to it, only says WHERE to look: which frames
# belong to which slide and which shapes move. Every number written is read from the pixels of ppt.mp4 or from the manifest.
# `cargo conformance timeline <deck> <folder>/ours-timeline.json` writes it too. The deck is only read for the boxes of the shapes (the .pptx twin of a .ppt).
#
# Needs numpy, pillow, ffmpeg and ffprobe. It does not start PowerPoint.
import json
import math
import os
import re
import subprocess
import sys
import zipfile
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image

W, H = 320, 180  # the frames are read at this size: 3 pt a pixel
STEP = 33  # ms a frame (the clock of the export)
CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'  # 0 to 61: a level of the picture, or a part of a whole
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'


def frames(path):
    """The frames at 1000/33 a second: the file has holes in its time stamps, where the last frame stays."""
    vf = f'fps=1000/{STEP},scale={W}:{H}:flags=area:in_color_matrix=bt709:in_range=tv'
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-threads', '2', '-i', path, '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    size = W * H * 3
    out = []
    while True:
        b = p.stdout.read(size)
        if len(b) < size:
            break
        out.append(np.frombuffer(b, np.uint8).reshape(H, W, 3))
    p.wait()
    return out


def agreed(films):
    """Of three films of one deck, each frame of the one that is nearest to the other two: the export draws a frame of another time
    now and then, and not the same one twice."""
    if len(films) < 3 or len({len(f) for f in films}) > 1:
        return films[0]
    out = []
    for same in zip(*films):
        v = [f.astype(np.int16) for f in same]
        off = [sum(int(np.abs(a - b).sum()) for b in v) for a in v]
        out.append(same[off.index(min(off))])
    return out


def count(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets',
                          '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    return int(re.search(r'\d+', out).group())


def key_frames(path):
    """The frames the film holds whole."""
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', path],
                         capture_output=True, text=True, check=True).stdout.split()
    return {round(float(p.split(',')[0]) * 1000 / STEP) for p in out if 'K' in p.split(',')[1]}


def load(path):
    text = open(path, encoding='utf-8-sig').read()
    return json.loads(re.sub(r':\s*-?(Infinity|NaN)\b', ': null', text))


def boxes(deck):
    """Per slide: shape id -> box in points (a child of a group keeps the box of its group)."""
    z = zipfile.ZipFile(deck)
    pres = ET.fromstring(z.read('ppt/presentation.xml'))
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('ppt/_rels/presentation.xml.rels'))}
    rid = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    out = []
    for s in pres.iter(P + 'sldId'):
        tree = ET.fromstring(z.read('ppt/' + rels[s.get(rid)].lstrip('/').removeprefix('ppt/')))
        found = {}
        for el in tree.iter():
            nv = next((c for c in el if c.tag.endswith(('nvSpPr', 'nvPicPr', 'nvGrpSpPr', 'nvGraphicFramePr', 'nvCxnSpPr'))), None)
            if nv is None:
                continue
            x = el.find(f'{P}xfrm')
            x = x if x is not None else el.find(f'*/{A}xfrm')
            if x is None or x.find(A + 'off') is None:
                continue
            off, ext = x.find(A + 'off'), x.find(A + 'ext')
            found[nv.find(P + 'cNvPr').get('id')] = [int(v) / 12700 for v in (off.get('x'), off.get('y'), ext.get('cx'), ext.get('cy'))]
        out.append(found)
    return out


# the effects that only uncover the shape where it stands
MASKS = {'Wipe', 'Split', 'Circle', 'Wheel', 'RandomBars', 'Blinds', 'Box', 'Checkerboard', 'Diamond', 'Dissolve', 'Plus', 'Strips', 'Wedge'}


def shrink(f, w, h):
    return f[:H // h * h, :W // w * w].reshape(h, H // h, w, W // w, 3).mean(axis=(1, 3))


def picture(f, w, h):
    """A small picture as text: three characters (red, green, blue) of 62 levels for each cell."""
    v = np.rint(shrink(f.astype(np.float32), w, h) * 61 / 255).astype(int)
    return ''.join(CODE[x] for x in v.reshape(-1))


def runs(ks):
    out = []
    for k in ks:
        if out and k - out[-1][1] <= 2:
            out[-1][1] = k
        else:
            out.append([k, k])
    return ' '.join(f'{a}-{b}' for a, b in out)


def ease(x):
    return 0.5 - 0.5 * math.cos(math.pi * min(1, max(0, x)))


def bars(f, box):
    """The number in the film of the media decks: each frame shows its own number + 1 in 8 bars, over 5/6 of its height."""
    x, y, w, h = [v / 3 for v in box]
    levels = []
    for b in range(8):
        cx, cy = x + (b + 0.5) * w / 8, y + h * 0.4
        levels.append(float(f[int(cy) - 5:int(cy) + 5, int(cx) - 3:int(cx) + 4].mean()))
    lo, hi = min(levels), max(levels)
    grey = f[int(y + h * 0.88):int(y + h * 0.96), int(x + w * 0.2):int(x + w * 0.8)]
    if abs(float(grey.mean()) - 128) > 14 or float(grey.std()) > 14:
        return None  # the film is not on the slide
    if hi - lo < 170:
        return -1  # two frames mixed (a fade)
    return sum(1 << b for b, v in enumerate(levels) if v > (lo + hi) / 2)


class Film:
    def __init__(self, folder, deck):
        self.dir = folder
        self.tl = load(folder + '/ours-timeline.json')
        # a film without what the object model says about its deck: only what is seen
        man = folder + '/ppt-manifest.json'
        self.man = load(man) if os.path.exists(man) else None
        self.f = agreed([frames(p) for p in (folder + n for n in ('/ppt.mp4', '/ppt-2.mp4', '/ppt-3.mp4')) if os.path.exists(p)])
        parts = folder + '/ppt-part.txt'
        for line in open(parts).read().splitlines() if os.path.exists(parts) else []:
            first, last, name, at = line.split()
            other = frames(f'{folder}/{name}')
            for k in range(int(first), int(last) + 1):
                self.f[k] = other[int(at) + k - int(first)]
        self.binary = folder.rstrip('/\\').endswith('ppt')
        if self.binary:
            self.twin_man = load(folder.rstrip('/\\')[:-3] + 'pptx/ppt-manifest.json')
        self.packets = count(folder + '/ppt.mp4')
        self.keys = key_frames(folder + '/ppt.mp4')
        self.colours = {}
        self.solid = {}
        self.boxes = boxes(deck)
        self.name = folder.replace('\\', '/').rstrip('/').split('/')[-2]

    def at(self, k):
        return self.f[min(max(0, int(k)), len(self.f) - 1)].astype(np.int16)

    def delta(self, a, b, region=None):
        d = np.abs(self.at(a) - self.at(b)).sum(axis=2)
        if region:
            x0, y0, x1, y1 = region
            d = d[y0:y1, x0:x1]
        return d

    def record(self):
        o = [f'clock {STEP}']
        if self.man and self.man['defaultSlideSec'] != 3:
            o.append(f"default {self.man['defaultSlideSec']:g}")
        o.append(f'frames {self.packets}')
        slides = self.man['slides'] if self.man else {t['index']: None for t in self.tl['slides']}
        for i, s in enumerate(slides if self.man else []):
            if s['hidden']:
                o.append(f'hidden {i + 1}')
        for n, t in enumerate(self.tl['slides']):
            o += self.slide(n, t, slides[t['index']])
        return '\n'.join(o) + '\n'

    def slide(self, n, t, m):
        tr = m['transition'] if m else None
        sec = (tr['duration'] or 0) if m else t['transitionMs'] / STEP / 30
        k0, ka, k1 = round(t['startMs'] / STEP), round(t['animStartMs'] / STEP), round(t['endMs'] / STEP)
        k1 = min(k1, len(self.f))
        length = max(0, math.ceil(sec * 30 - 0.5))
        o = [f"slide {t['index'] + 1}"]
        if m:
            advance = f"{tr['advanceTime']:g}" if tr['advanceOnTime'] else '-'
            o.append(f"enter {tr['effectName'].removeprefix('ppEffect')} {sec:g} advance {advance}")
        kind = (t.get('transition') or {}).get('type', 'none')
        attrs = (t.get('transition') or {}).get('attrs') or {}
        old, new = self.at(k0 - 1), self.at(ka - 1)
        if n == 0:
            old = np.zeros_like(new)
        o += self.begin(n, kind, attrs, k0, ka, k1, length, old, new)
        if t['transitionMs'] > 0 and kind != 'none' and (kind != 'cut' or attrs.get('thruBlk')):
            o += self.painting(kind, attrs, k0, t['transitionMs'], old, new)
        o += self.effects(t, m, ka, k1)
        return o

    def begin(self, n, kind, attrs, k0, ka, k1, length, old, new):
        """`start`: the frame the transition begins at, from the curve of a fade (a tenth of a frame) or the frame of a cut;
        `seen a b`: the first and the last frame in which any other transition changes the picture."""
        if n == 0:
            return []
        mask = np.abs(old - new).sum(axis=2) > 30
        if mask.sum() < 50:
            return []
        if kind == 'fade' and not attrs.get('thruBlk') and length:
            d = (new - old)[mask].astype(np.float64)
            ks = list(range(k0 - 2, min(k0 + length + 2, k1)))
            al = [float(((self.at(k) - old)[mask] * d).sum() / (d * d).sum()) for k in ks]
            cost, at = min((sum((a - ease((k - k0 - s) / length)) ** 2 for a, k in zip(al, ks)), s) for s in [x / 10 for x in range(-30, 61)])
            return [f'start {k0 + at:.1f} {length}'] if cost < 0.02 else []
        lo, hi = max(1, k0 - 6), min(max(ka + 6, k0 + length + 4), k1 - 1)
        if kind in ('none', 'cut') and not attrs.get('thruBlk'):
            k = self.switch(lo, hi)
            return [f'start {k - 1} 0'] if k else []  # as a fade: the frame of the old slide the new one follows
        moved = [k for k in range(lo, hi + 1) if self.delta(k, k - 1).mean() > 0.6 and not self.recoded(k)]
        # before the last frame of the old slide it is an effect of that slide, and so is a change after which the picture stands:
        # a transition does not stop once it has begun
        first = [k for k in moved if k >= k0 - 1]
        while first and first[0] <= k0 and self.delta(first[0] + 1, first[0]).mean() < 0.1:
            del first[0]
        return [f'seen {first[0]} {[k for k in moved if k <= max(ka, k0 + length)][-1]} {length}'] if first else []

    def switch(self, lo, hi):
        """The frame in which one slide gives way to the next at once: the one with the most points that stood still before it and
        stand still after it. The effects at the end of the old slide and at the start of the new one move their points for longer."""
        def points(k):
            still = (self.delta(k - 1, k - 2) < 24) & (self.delta(min(k + 1, len(self.f) - 1), k) < 24)
            return int((still & (self.delta(k, k - 1) > 60)).sum())
        n, k = max((points(k), -k) for k in range(max(lo, 3), hi + 1))
        return -k if n > 7 else None

    def recoded(self, k):
        """A key frame of the film codes the whole picture again: every point moves by a few levels, and no edge does."""
        return k in self.keys and self.delta(k, k - 1).max() < 90

    def changed(self, k):
        """The picture changes in this frame. What a key frame corrects in it and in the next five is not a change: some points of
        the edges of what stands still, by a few levels."""
        d = self.delta(k, k - 1)
        n = (d > 9).sum()
        noise = lambda i: d.max() < (60 if i < 2 else 30)
        return n > 11 and not (n < 150 and any(k - i in self.keys and noise(i) for i in range(6)))

    def painting(self, kind, attrs, k0, ms, old, new):
        """The picture at seven instants of the transition, in 16 x 9 cells, with the two slides in 32 x 18."""
        count_ = round(ms / STEP)
        ks = sorted({min(count_ - 1, max(1, round(count_ * q))) for q in (0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9)})
        if self.binary or kind == 'fade' and not attrs and not self.name.startswith('pb-transicoes'):
            # the pictures are in the decks of transitions (.pptx); here only how much of the way each instant is
            d = (new - old).astype(np.float64)
            den = max(1.0, (d * d).sum())
            a = ' '.join(f'{k}={v}' for k, v in attrs.items())
            return [f'way {kind} {count_} {a}'.rstrip() + ' | ' + ' '.join(f'{j}:{((self.at(k0 + j) - old) * d).sum() / den:.2f}' for j in ks)]
        a = ' '.join(f'{k}={v}' for k, v in attrs.items())
        o = [f'paint {kind} {count_} {a}'.rstrip(), 'from ' + picture(old, 32, 18), 'to ' + picture(new, 32, 18)]
        return o + [f'at {j} ' + picture(self.at(k0 + j), 16, 9) for j in ks]

    def effects(self, t, m, ka, k1):
        o = []
        for e in m['effects'] if m else []:
            flags = ''.join(c for c, on in (('x', e['exit']), ('r', e['autoReverse']), ('w', e['rewind']), ('s', e['smoothStart']), ('e', e['smoothEnd'])) if on)
            if e['typeName'].endswith('Custom'):
                continue  # not an effect of PowerPoint's gallery: the object model has its behaviours one by one
            num = lambda v: '-' if v is None or v > 1e6 else f'{v:g}'
            o.append(f"fx {e['typeName'].removeprefix('msoAnimEffect')} {e['trigger']} {num(e['duration'])} {num(e['delay'])} {num(e['repeat'])} {flags or '-'}")
        live = [e for e in t['effects'] if e['step'] != -2 and e.get('target')]
        films = [b for i, b in self.boxes[t['index']].items() if abs(b[2] - 640) < 1 and abs(b[3] - 360) < 1] if self.name in ('pb-midia-2', 'media-probe') else []
        for b in films:
            seq = [(k, bars(self.at(k), b)) for k in range(ka - 1, k1)]
            whole = [bars(self.at(k), [0, 0, 960, 540]) for k in range(ka - 1, k1)]
            seq = [(k, w if w and w > 0 and (v is None or v < 0) else v) for (k, v), w in zip(seq, whole)]
            o.append('film ' + film_runs(seq))
        for b in [b for b in self.boxes[t['index']].values() if self.name == 'media-probe' and abs(b[2] - 320) < 1 and abs(b[3] - 240) < 1]:
            o.append('gif ' + film_runs([(k, bars(self.at(k), b)) for k in range(ka - 1, k1)]))
        if not live:
            return o
        moves = [k for k in range(ka, k1) if self.changed(k)]
        o.append('moves ' + runs(moves))
        order = []
        for e in live:
            i = e['target']['spid']
            if i not in order:
                order.append(i)
        try:
            full = np.asarray(Image.open(f"{self.dir}/ppt-slides/slide{t['index'] + 1}.png").convert('RGB').resize((W, H), Image.BOX)).astype(np.int16)
        except OSError:
            return o
        bg = np.median(full[-6:, :].reshape(-1, 3), axis=0)
        self.boxes_by_id = self.boxes[t['index']]
        known = list(self.boxes[t['index']].items())
        if self.binary and m:
            m = self.twin_man['slides'][t['index']]
        for n, spid in enumerate(order):
            box = self.boxes[t['index']].get(spid)
            fx = [e for e in live if e['target']['spid'] == spid]
            if box is None and self.binary and known:
                # the ids of a .ppt are its own: the targets come in the order of the .pptx
                box = self.twin(t, n)
            if box is None or all(e['presetClass'] == 'mediacall' for e in fx) or any(e['target'].get('pRange') or e['target'].get('charRange') for e in fx):
                continue
            o += self.track(t, n, box, fx, full, bg, ka, k1, m['effects'] if m else [])
        o += self.ink(t, live, full, bg, ka, k1)
        return o

    def twin(self, t, n):
        try:
            other = load(self.dir.rstrip('/\\')[:-3] + 'pptx/ours-timeline.json')
        except OSError:
            return None
        s = next((x for x in other['slides'] if x['index'] == t['index']), None)
        order = []
        for e in (s or {}).get('effects', []):
            i = (e.get('target') or {}).get('spid')
            if e['step'] != -2 and i and i not in order:
                order.append(i)
        return self.boxes[t['index']].get(order[n]) if n < len(order) else None

    def track(self, t, n, box, fx, full, bg, ka, k1, named):
        """`track n`: how much of the shape is seen in every frame and, at some, the box around what is seen."""
        x, y, w, h = [v / 3 for v in box]
        names = {e['typeName'].removeprefix('msoAnimEffect') for e in named if self.boxes_by_id.get(str(e['shapeId'])) == box}
        masked = len(fx) == 1 and bool(names) and names <= MASKS
        inplace = masked or len(fx) == 1 and names == {'Peek'}
        strip = full[int(y + h * 0.3):max(int(y + h * 0.7), int(y + h * 0.3) + 1), int(x + w * 0.03) + 1:int(x + w * 0.08) + 2]
        if not strip.size:
            return []
        if any(o is not box and x < o[0] / 3 + o[2] / 3 and o[0] / 3 < x + w and y < o[1] / 3 + o[3] / 3 and o[1] / 3 < y + h for o in self.boxes_by_id.values()):
            return []  # something else is there
        fill = np.median(strip.reshape(-1, 3), axis=0)
        way = fill - bg
        if np.abs(way).sum() < 60 or np.abs(strip - fill).sum(axis=2).mean() > 12:
            return []  # not a box of one colour: only `moves` and `ink`
        # nor a line, nor a shape before a background of several colours, which would be a part of it while it is hidden
        if min(w, h) < 4 or fx[0]['presetClass'] == 'entr' and np.abs(self.at(ka - 1)[int(y):int(y + h) + 1, int(x):int(x + w) + 1] - bg).sum(axis=2).mean() > 12:
            return []
        inside = np.zeros((H, W), bool)
        inside[max(0, int(y) - 1):int(math.ceil(y + h)) + 1, max(0, int(x) - 1):int(math.ceil(x + w)) + 1] = True
        # while an effect moves the shape it is looked for on the whole slide, where the picture differs from the one without it
        # (what differs by less than the film's own noise is not seen; a pale shape differs less all the way)
        least = min(24.0, max(10.0, 0.08 * float(np.abs(way).sum())))
        spans = []
        for e in fx:
            at = t['animStartMs'] + e['t0']
            a, b = math.floor(at / STEP), min(k1 - 1, math.ceil((at + (e['durMs'] or 1e9)) / STEP))
            spans.append((a, b, {'entr': self.at(ka - 1 if spans else max(ka - 1, a - 1)), 'exit': self.at(b)}.get(e['presetClass'])))
        # the title and the other shapes where they stand, with the edges the film blurs
        ink = np.abs(full - bg).sum(axis=2) > 24
        for _ in range(3):
            ink[1:-1, 1:-1] |= ink[1:-1, :-2] | ink[1:-1, 2:] | ink[:-2, 1:-1] | ink[2:, 1:-1]
        # around the shape itself its own edge is not one of the others
        ink[max(0, int(y) - 5):int(math.ceil(y + h)) + 5, max(0, int(x) - 5):int(math.ceil(x + w)) + 5] = False
        title = ink.copy()
        title[24:] = False
        far = np.ones((H, W), bool)
        gx, gy = int(w * 0.6 + 4), int(h * 0.6 + 4)
        far[max(0, int(y) - gy):int(y + h) + gy, max(0, int(x) - gx):int(x + w) + gx] = False

        def part(f):
            v = f.astype(np.float32) - bg
            a = (v * way).sum(axis=2) / (way * way).sum()
            off = np.abs(v - a[..., None] * way).sum(axis=2)
            a[(off > 14 + 30 * np.clip(a, 0, 1)) | (a < 0.04)] = 0
            return np.clip(a, 0, 1)

        def others(f):
            """The points that are nearer to a mix of the background with the colour of another shape than with this one's."""
            v = f.astype(np.float32) - bg
            def off(to):
                a = np.clip((v * to).sum(axis=2) / (to * to).sum(), 0, 1)
                return np.abs(v - a[..., None] * to).sum(axis=2)
            mine = off(way)
            out = np.zeros((H, W), bool)
            for c in self.fills(t['index'], full, bg):
                if np.abs(c - fill).sum() > 24:
                    out |= off(c - bg) + 12 < mine
            return out

        emph = any(e['presetClass'] == 'emph' for e in fx)
        # where the strip is read the shape must stay
        still = emph and not any(e.get('motion') for e in fx) and not self.turns(box, named)
        whole = part(full)
        # a path is looked for by its exact colour, without the edges
        moving = any(e['presetClass'] == 'path' for e in fx)
        like = [c for c in self.fills(t['index'], full, bg) if np.abs(c - fill).max() > 4]

        def exact(f):
            d = np.abs(f - fill).max(axis=2)
            for c in like:
                d = np.where(np.abs(f - c).max(axis=2) < d, 99, d)
            return (d < 10).astype(np.float32)

        total = float((exact(full) if moving else whole)[inside].sum())
        if total < 40 or total < 0.6 * w * h * (inside.sum() / max(1.0, (w + 2) * (h + 2))):
            return []  # a drawing of one colour, but no box
        out, marks = [], []
        prev = None
        colour = None
        for k in range(ka - 1, k1):
            f = self.at(k)
            a = part(f)
            now = [s for s in spans if s[0] <= k <= s[1]]
            if inplace or not now:
                a = np.where(inside, exact(f) if moving else a, 0)
            elif now[0][2] is not None:
                a = np.where(np.abs(f - now[0][2]).sum(axis=2) > least, a, 0)
                # what stands where it ends, outside of the box of this shape, is another one, and so is what another colour explains better
                a[(np.abs(f - full).sum(axis=2) < 24) & ~inside] = 0
                a[others(f)] = 0
            elif still:
                a = np.where(inside, a, 0)
            elif emph:
                a[(ink | far) & ~inside] = 0
            else:
                a = exact(f)
            if still:
                c = f[int(y + h * 0.3):max(int(y + h * 0.7), int(y + h * 0.3) + 1), int(x + w * 0.03) + 1:int(x + w * 0.08) + 2].reshape(-1, 3)
                c = np.median(c, axis=0).astype(int)
                if colour is None or np.abs(c - colour).max() > 6:
                    colour = c
                    out.append(f"tone {k} {''.join(f'{v:02X}' for v in c)}")
            v = min(1.0, float(a.sum()) / total)
            marks.append(round(v * 61))
            if (k - ka) % 4 == 0 or (prev is not None and abs(marks[-1] - prev) > 12):
                solid = a > 0.12
                # a pixel alone is noise of the film or the edge of another shape
                near = solid[1:-1, :-2].astype(int) + solid[1:-1, 2:] + solid[:-2, 1:-1] + solid[2:, 1:-1]
                solid[1:-1, 1:-1] &= near > 1
                if now and not inplace:
                    solid = largest(solid)
                ys, xs = np.nonzero(solid)
                b = (xs.min() * 3, ys.min() * 3, (xs.max() + 1) * 3, (ys.max() + 1) * 3) if len(xs) > 4 and xs.max() > xs.min() and ys.max() > ys.min() else None  # one row or column is an edge
                out.append((k, b))
            prev = marks[-1]
        if not marks or max(marks) - min(marks) < 3 and len({b for x in out if isinstance(x, tuple) for b in [x[1]]}) < 3 and not emph:
            return []
        # `/ms`: how long each one is, and `!`: only a mask, for the painter's test
        kinds = ' '.join(e['presetClass'] + (f":{e['filter']}" if e.get('filter') else '') + (f"/{e['durMs']:g}" if e['durMs'] else '') for e in fx) + ('!' if masked else '')
        hexa = lambda c: ''.join(f'{int(v):02X}' for v in c)
        lines = [f'track {n} {ka - 1} {hexa(fill)} {hexa(bg)} {kinds}', 'part ' + squeeze(marks)]
        last = '?'
        for x in out:
            if isinstance(x, str):
                lines.append(x)
            elif x[1] != last:
                lines.append(f'box {x[0]} ' + (' '.join(str(int(v)) for v in x[1]) if x[1] else '-'))
                last = x[1]
        return lines

    def fills(self, index, full, bg):
        """The colours of the boxes of a slide of one colour each."""
        if index not in self.colours:
            out, self.solid[index] = [], []
            for x, y, w, h in self.boxes[index].values():
                s = full[int(y / 3 + h * 0.1):max(int(y / 3 + h * 0.23), int(y / 3 + h * 0.1) + 1), int(x / 3 + w * 0.01) + 1:int(x / 3 + w * 0.027) + 2]
                if s.size:
                    c = np.median(s.reshape(-1, 3), axis=0)
                    if np.abs(c - bg).sum() >= 60 and np.abs(s - c).sum(axis=2).mean() <= 12:
                        out.append(c)
                        self.solid[index].append((x, y, w, h))
            self.colours[index] = out
        return self.colours[index]

    def turns(self, box, named):
        names = {e['typeName'].removeprefix('msoAnimEffect') for e in named if self.boxes_by_id.get(str(e['shapeId'])) == box}
        return not names or bool(names & {'Spin', 'GrowShrink', 'Teeter', 'Wave', 'GrowWithColor', 'VerticalGrow', 'Shimmer', 'Flicker', 'Blast'})

    def ink(self, t, live, full, bg, ka, k1):
        """`ink`: how much of the text of the slide is seen in every frame (the slides whose text comes in pieces)."""
        if not any(e['target'].get('pRange') or e['target'].get('charRange') or e.get('iterate') for e in live) and not self.name.startswith('pb-texto'):
            return []
        area = (slice(26, H), slice(0, W))
        # the boxes of one colour are not text
        self.fills(t['index'], full, bg)
        text = np.ones((H, W), bool)
        for x, y, w, h in self.solid[t['index']]:
            text[max(0, int(y / 3) - 1):int((y + h) / 3) + 2, max(0, int(x / 3) - 1):int((x + w) / 3) + 2] = False

        def seen(f):
            d = np.abs(f[area] - bg).sum(axis=2) * text[area]
            return float(d[d > 24].sum())
        # when everything only comes in, the end of the slide has it all, as the film draws it: the edges of the letters are not
        # those of the picture of the slide (unless it dims or hides the text after its effect)
        total, end = seen(full), seen(self.at(k1 - 1))
        if all(e['presetClass'] == 'entr' for e in live) and end > 0.75 * total:
            total = end
        if total < 1000:
            return []
        marks = []
        for k in range(ka - 1, k1):
            marks.append(min(61, round(seen(self.at(k)) / total * 61)))
        return [f'ink {ka - 1} ' + squeeze(marks)]


def largest(mask):
    """The points of the largest piece, and of the ones of a quarter of it or more: a shape that moves is one, or a few when it
    passes behind others, and what is far smaller is the edge of another shape."""
    runs, parent = [], []

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    above = []
    for y in range(mask.shape[0]):
        d = np.flatnonzero(np.diff(np.concatenate(([0], mask[y].astype(np.int8), [0]))))
        row = []
        for x0, x1 in zip(d[::2], d[1::2]):
            i = len(runs)
            runs.append((y, x0, x1))
            parent.append(i)
            for j in above:
                if runs[j][1] < x1 and x0 < runs[j][2]:
                    parent[root(j)] = root(i)
            row.append(i)
        above = row
    size = {}
    for i, (_, x0, x1) in enumerate(runs):
        size[root(i)] = size.get(root(i), 0) + x1 - x0
    out = np.zeros_like(mask)
    most = max(size.values(), default=0)
    for i, (y, x0, x1) in enumerate(runs):
        if size[root(i)] * 4 >= most:
            out[y, x0:x1] = True
    return out


def film_runs(seq):
    """`first:number+` where the film goes on by one a frame, `first:number=` where it stands; `-` is no film, `?` a mix of
    two frames."""
    out = []
    i = 0
    while i < len(seq):
        k, v = seq[i]
        j = i + 1
        if v is None or v < 0:
            while j < len(seq) and seq[j][1] == v:
                j += 1
            out.append(f"{k}:{'-' if v is None else '?'}")
        else:
            step = 1 if j < len(seq) and seq[j][1] == v + 1 else 0
            while j < len(seq) and seq[j][1] == v + step * (j - i):
                j += 1
            out.append(f"{k}:{v}{'+' if step else '='}")
        i = j
    return ' '.join(out)


def squeeze(marks):
    """A character for each frame; four or more equal ones are `c*n;`."""
    out = ''
    i = 0
    while i < len(marks):
        j = i
        while j < len(marks) and marks[j] == marks[i]:
            j += 1
        c = CODE[marks[i]]
        out += f'{c}*{j - i};' if j - i > 3 else c * (j - i)
        i = j
    return out


if __name__ == '__main__':
    folder, deck, target = sys.argv[1:4]
    text = Film(folder, deck).record()
    open(target, 'w', encoding='utf-8', newline='\n').write(text)
    print(target, len(text))
