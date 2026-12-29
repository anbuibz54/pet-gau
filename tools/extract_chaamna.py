"""Measures the Chaamna GIFs and writes the numbers that live in ui/bear.js.

The GIFs are not in the repo. Point the script at the folder that has them:

    set PYTHONIOENCODING=utf-8
    python tools/extract_chaamna.py "C:\\Users\\me\\Downloads\\Chaamna" [debug_dir]

Frames are put on white and cut by colour: ink #000000, cream #FFF3D1, muzzle tan
#D7C79A, tongue #CF6553, shorts blue #9BC2EF. Silhouettes are traced and pulled in by
the width of the ink; thin ink (hands) is skeletonised into strokes. Each GIF is
scaled and moved so that its eyes land where the eyes of the standing "rice" frame
are, so poses from different GIFs share one coordinate system: x from the middle of
the head, y negative upwards from the ground, one unit = 0.766 pixel of the 360 GIF.
The result replaces the block between the CHAAMNA markers in ui/bear.js.
"""
import glob
import json
import os
import re
import sys

import cv2
import numpy as np
from PIL import Image
from skimage.morphology import skeletonize

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
SRC = ARGS[0] if ARGS else os.path.expanduser('~/Downloads/Chaamna')
DBG = ARGS[1] if len(ARGS) > 1 else None
KOREAN = {'bap': '\ubc25', 'belly': '\ubc43\uc0b4', 'fish': '\ubd95\uc5b4\ube75'}
SCALE = 0.766        # the head with its ears is 174 units wide
EYE_Y = -101.0       # where the eyes sit on the standing bear
CUT = -53.0          # the row where head ends and body begins
INK = 3              # the outline is drawn outside its path: the path sits on the inner edge of the ink


def frames(prefix):
    path = next(p for p in sorted(glob.glob(os.path.join(SRC, '*.gif'))) if os.path.basename(p).startswith(prefix))
    im = Image.open(path)
    out = []
    for i in range(im.n_frames):
        im.seek(i)
        c = im.convert('RGBA')
        bg = Image.new('RGBA', c.size, (255, 255, 255, 255))
        bg.alpha_composite(c)
        out.append(np.array(bg.convert('RGB')).astype(int))
    return out


def near(a, hex_, tol=30):
    c = np.array([int(hex_[i:i + 2], 16) for i in (1, 3, 5)])
    return np.abs(a - c).sum(2) < tol


def ink(a):
    return a.sum(2) < 150


def solid(a):
    return (a.sum(2) < 740).astype(np.uint8)


def comps(mask, min_area=20):
    n, lab, st, cen = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    return [dict(area=int(st[i][4]), c=cen[i], box=tuple(int(v) for v in st[i][:4]), id=i) for i in range(1, n) if st[i][4] >= min_area], lab


def outline(mask, eps=0.6):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)
    return cv2.approxPolyDP(c, eps, True)[:, 0, :].astype(float)


def inner_path(a, eps=0.6):
    m = cv2.morphologyEx(solid(a), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    m = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (INK * 2 + 1,) * 2))
    return outline(m, eps)


def resample(pts, n, closed=False):
    pts = np.asarray(pts, float)
    if closed:
        pts = np.vstack([pts, pts[:1]])
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    t = np.linspace(0, d[-1], n, endpoint=not closed)
    return np.c_[np.interp(t, d, pts[:, 0]), np.interp(t, d, pts[:, 1])]


class Space:
    """Maps one GIF's pixels onto bear units by its two eyes."""

    def __init__(self, a, ref=None):
        eyes = self.eyes(a)
        self.dist = float(np.hypot(*(eyes[1] - eyes[0])))
        self.mid = (eyes[0] + eyes[1]) / 2
        self.k = SCALE * (ref.dist / self.dist if ref else 1)

    @staticmethod
    def eyes(a):
        cs, _ = comps(ink(a), 100)
        cand = [c for c in cs if 100 <= c['area'] <= 1200 and 0.7 < c['box'][2] / c['box'][3] < 1.4 and c['area'] < 0.8 * c['box'][2] * c['box'][3] * 1.3]
        best = None
        for i, p in enumerate(cand):
            for q in cand[i + 1:]:
                dx = abs(p['c'][0] - q['c'][0])
                if abs(p['c'][1] - q['c'][1]) < 5 and dx > 50 and abs(p['area'] - q['area']) < 0.3 * p['area']:
                    if best is None or p['c'][1] < best[2]:
                        best = (p, q, p['c'][1])
        l, r = sorted(best[:2], key=lambda c: c['c'][0])
        return np.array([l['c'], r['c']])

    def __call__(self, pts):
        p = np.asarray(pts, float)
        return np.c_[(p[:, 0] - self.mid[0]) * self.k, (p[:, 1] - self.mid[1]) * self.k + EYE_Y]


def r1(pts):
    return [[round(float(x), 1), round(float(y), 1)] for x, y in pts]


def split_body(path, cut):
    """From the silhouette: the part above `cut` as a closed head, the part below as a line from
    the left cut through the lowest point to the right cut."""
    n = len(path)
    below = path[:, 1] > cut
    start = next(i for i in range(n) if not below[i - 1] and below[i])
    rolled = np.roll(path, -start, 0)
    flag = np.roll(below, -start)
    end = next(i for i in range(len(rolled)) if not flag[i])
    run, rest = rolled[:end], rolled[end:]
    if run[0][0] > run[-1][0]:   # keep left to right
        run = run[::-1]
    return rest, run


def half_resample(run, n):
    low = int(np.argmax(run[:, 1] - 0.02 * abs(run[:, 0] - run[:, 0].mean())))
    a, b = run[:low + 1], run[low:]
    return np.vstack([resample(a, n // 2 + 1)[:-1], resample(b, n // 2 + 1)])


def blob_poly(mask, sp, n=12):
    return r1(sp(resample(outline(mask, 0.6), n, True)))


def strokes(mask, sp, n=8, min_len=8):
    sk = skeletonize(mask)
    k = cv2.connectedComponents(sk.astype(np.uint8), connectivity=8)
    out = []
    for i in range(1, k[0]):
        ys, xs = np.where(k[1] == i)
        if len(xs) < min_len:
            continue
        pts = np.c_[xs, ys].astype(float)
        # walk from the end that is furthest from the rest: a greedy nearest-neighbour chain
        d0 = np.argmax(np.hypot(pts[:, 0] - pts[0, 0], pts[:, 1] - pts[0, 1]))
        order, left = [d0], set(range(len(pts))) - {d0}
        while left:
            cur = pts[order[-1]]
            j = min(left, key=lambda q: (pts[q][0] - cur[0]) ** 2 + (pts[q][1] - cur[1]) ** 2)
            order.append(j)
            left.discard(j)
        line = pts[order]
        if line[0][1] > line[-1][1]:
            line = line[::-1]
        out.append(r1(sp(resample(line, n))))
    return sorted(out, key=lambda s: s[0][0])


def mouth(a, sp, ref):
    """Measures the opening: how wide and tall the ink mouth is, how much tongue, how deep a smile."""
    tan = near(a, '#D7C79A')
    cs, _ = comps(tan, 300)
    mz = max(cs, key=lambda c: c['area'])
    x0, y0, w, h = mz['box']
    nose = None
    inkm = ink(a)
    ic, lab = comps(inkm[y0:y0 + h + 8, x0:x0 + w], 12)
    ic.sort(key=lambda c: c['c'][1])
    return mz, ic


def main():
    bap, belly, clap, smile, jump = (frames(k) for k in (KOREAN['bap'], KOREAN['belly'], 'Clap', 'Smile', 'Jump'))
    ref = Space(bap[0])
    sp = {'bap': ref, 'belly': Space(belly[0], ref), 'clap': Space(clap[0], ref), 'smile': Space(smile[0], ref), 'jump': Space(jump[0], ref)}
    out = {}

    # ---- silhouettes ----
    thin_path = sp['bap'](inner_path(bap[0]))
    round_path = sp['belly'](inner_path(belly[0]))
    # head and body overlap, so the cream of one covers the outline of the other
    head, _ = split_body(thin_path, CUT + 10)
    _, body = split_body(thin_path, CUT - 6)
    _, body_round = split_body(round_path, CUT - 6)
    drop = float(body[:, 1].max() - body_round[:, 1].max())   # the round bear is shorter: its head sits lower
    body_round = body_round + [0, drop]
    out['head'] = r1(head)
    out['drop'] = round(drop, 1)
    out['thin'] = r1(half_resample(body, 44))
    out['round'] = r1(half_resample(body_round, 44))

    # shorts in the round GIF: the blue region
    blue = near(belly[0], '#9BC2EF', 60).astype(np.uint8)
    out['shorts'] = [[x, round(y + drop, 1)] for x, y in blob_poly(cv2.morphologyEx(blue, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)), sp['belly'], 26)]

    # ---- the face of the rice frame ----
    a = bap[0]
    eyes = Space.eyes(a)
    ec, _ = comps(ink(a), 100)
    out['eyes'] = [r1(sp['bap'](np.array([e]))) [0] for e in eyes]
    eye_sizes = [c['box'][2:] for c in ec if 100 <= c['area'] <= 400 and abs(c['c'][1] - eyes[0][1]) < 3]
    out['eyeR'] = [round(eye_sizes[0][0] / 2 * SCALE, 1), round(eye_sizes[0][1] / 2 * SCALE, 1)]
    tan = near(a, '#D7C79A')
    tc, tlab = comps(tan, 60)
    mz = max(tc, key=lambda c: c['area'])
    hull = cv2.convexHull(np.argwhere(tlab == mz['id'])[:, ::-1].astype(np.int32))[:, 0, :].astype(float)
    out['muzzle'] = r1(sp['bap'](resample(hull, 28, True)))
    out['blush'] = [blob_poly(tlab == c['id'], sp['bap'], 12) for c in sorted((c for c in tc if c is not mz), key=lambda c: c['c'][0])]
    # the nose: the ink blob at the top of the muzzle
    x0, y0, w, h = mz['box']
    ic, ilab = comps(ink(a)[y0:y0 + h, x0:x0 + w], 40)
    nose = min(ic, key=lambda c: c['c'][1])
    out['nose'] = r1(sp['bap'](np.array([[nose['c'][0] + x0, nose['c'][1] + y0]])))[0] + [round(nose['box'][2] / 2 * SCALE, 1), round(nose['box'][3] / 2 * SCALE, 1)]

    # ---- ears: thin ink that joins ear and head ----
    solid_in = cv2.erode(cv2.morphologyEx(solid(a), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)), np.ones((9, 9), np.uint8))
    folds = ink(a) & (solid_in > 0)
    fc, flab = comps(folds, 12)
    out['folds'] = [s for c in fc if c['c'][1] < eyes[0][1] + 10 and abs(c['c'][0] - ref.mid[0]) > 55 and c['box'][2] * c['box'][3] < 3000
                    for s in strokes(flab == c['id'], sp['bap'], 6)]

    # ---- mouths and hands per GIF frame ----
    probe = {}
    for name, fr, space in (('rice', bap, sp['bap']), ('belly', belly, sp['belly']), ('clap', clap, sp['clap']), ('smile', smile, sp['smile']), ('jump', jump, sp['jump'])):
        rows = []
        for i, f in enumerate(fr):
            try:
                mz, ic = mouth(f, space, ref)
                x0, y0, w, h = mz['box']
                tg, tl = comps(near(f, '#CF6553'), 8)
                row = dict(frame=i, muzzle=[round(v * space.k, 1) for v in (w, h)],
                           inks=[[round(c['c'][0] * space.k, 1), round((c['c'][1] + 0) * space.k, 1), c['box'][2] * round(space.k, 3), c['box'][3] * round(space.k, 3)] for c in ic],
                           tongue=[[round(c['box'][2] * space.k, 1), round(c['box'][3] * space.k, 1)] for c in tg])
            except Exception as e:  # frames without a muzzle (eyes shut, hands over it)
                row = dict(frame=i, err=str(e))
            rows.append(row)
        probe[name] = rows
    out['_probe'] = probe

    if DBG:
        os.makedirs(DBG, exist_ok=True)
        cv = np.full((520, 520, 3), 255, np.uint8)
        def pl(pts, col, closed=True):
            p = (np.asarray(pts) * 2.4 + [260, 440]).astype(np.int32)
            cv2.polylines(cv, [p], closed, col, 1)
        pl(out['head'], (0, 0, 0)); pl(out['thin'], (200, 0, 0), False); pl(out['round'], (0, 0, 200), False)
        pl(out['shorts'], (255, 120, 0)); pl(out['muzzle'], (0, 150, 0))
        for e in out['eyes']:
            cv2.circle(cv, (int(e[0] * 2.4 + 260), int(e[1] * 2.4 + 440)), 6, (0, 0, 0), 1)
        for b in out['blush']: pl(b, (0, 150, 150))
        for s in out['folds']: pl(s, (150, 0, 150), False)
        Image.fromarray(cv).save(os.path.join(DBG, 'silhouettes.png'))
    return out


def js(name, v):
    return f'const {name} = {json.dumps(v, separators=(",", ":"))};'


def block(res):
    rows = [
        '// <chaamna> generated by tools/extract_chaamna.py from the Chaamna GIFs; edit the script, not this',
        js('HEAD', res['head']), js('BODY_THIN', res['thin']), js('BODY_ROUND', res['round']),
        js('DROP', res['drop']), js('SHORTS_ROUND', res['shorts']),
        js('EYES', res['eyes']), js('EYE_R', res['eyeR']), js('MUZZLE', res['muzzle']), js('NOSE', res['nose']),
        js('BLUSH', res['blush']), js('FOLDS', res['folds']),
        '// </chaamna>',
    ]
    return '\n'.join(rows)


if __name__ == '__main__':
    res = main()
    if '--probe' in sys.argv:
        print(json.dumps(res['_probe'], indent=None)[:6000])
    elif '--write' in sys.argv:
        target = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ui', 'bear.js')
        src = open(target, encoding='utf-8').read()
        src = re.sub(r'// <chaamna>.*?// </chaamna>', lambda m: block(res), src, flags=re.S)
        open(target, 'w', encoding='utf-8', newline='\n').write(src)
        print('wrote', target)
    else:
        print(block(res))
