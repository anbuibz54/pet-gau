"""Measures the Chaamna bear (GIF frames) and the drawn bear (a gallery screenshot) with the same ruler.

    set PYTHONIOENCODING=utf-8
    python tools/model_sheet.py <Chaamna dir> [drawn.png ...]      # GIF numbers, then each drawn render

All numbers are in bear units (1 unit = 0.766 GIF pixel at the 360 px GIFs). A drawn render is a
screenshot of one cell of tools/gallery.html at 1:1 on white. See docs/model-sheet.md.
"""
import glob
import os
import sys
from collections import Counter

import cv2
import numpy as np
from PIL import Image

U = 0.766
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Downloads/Chaamna')
WANT = {'jump': 'Jump', 'go': 'Go Sticker.gif', 'smile': 'Smile', 'clap': 'Clap', 'belly': '\ubc43\uc0b4', 'rice': '\ubc25'}


def first_frame(prefix):
    path = next(p for p in sorted(glob.glob(os.path.join(SRC, '*.gif'))) if os.path.basename(p).startswith(prefix))
    im = Image.open(path)
    out = []
    for i in range(min(im.n_frames, 6)):
        im.seek(i)
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im.convert('RGBA'))
        out.append(np.array(bg.convert('RGB')).astype(int))
    return out


def measure(a, scale):
    """a: HxWx3 on white. Returns a dict of numbers in units (scale = units per pixel)."""
    solid = a.sum(2) < 740
    ink = a.sum(2) < 150
    ys, xs = np.nonzero(solid)
    out = {'height': (ys.max() - ys.min() + 1) * scale, 'width': (xs.max() - xs.min() + 1) * scale}
    # stroke width: twice the distance to the nearest non-ink pixel, read on the ridge of the ink
    d = cv2.distanceTransform(ink.astype(np.uint8), cv2.DIST_L2, 3)
    ridge = (d >= cv2.dilate(d, np.ones((3, 3))) - 1e-6) & (d > 0.9)
    out['stroke'] = float(np.median(2 * d[ridge])) * scale
    # eyes: ink blobs that do not touch the outline, i.e. enclosed by cream
    filled = cv2.morphologyEx(solid.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5)))
    inner = cv2.erode(filled, np.ones((9, 9)))
    n, lab, st, cen = cv2.connectedComponentsWithStats((ink & (inner > 0)).astype(np.uint8))
    blobs = sorted([(st[i, 4], st[i]) for i in range(1, n) if 20 < st[i, 4] < 900], key=lambda b: -b[0])
    if blobs:
        out['eye_w'] = float(np.mean([b[1][2] for b in blobs[:2]])) * scale
        out['eye_h'] = float(np.mean([b[1][3] for b in blobs[:2]])) * scale
    tan = (np.abs(a - np.array([215, 199, 154])).sum(2) < 40)
    n, lab, st, cen = cv2.connectedComponentsWithStats(tan.astype(np.uint8))
    if n > 1:
        i = 1 + int(np.argmax(st[1:, 4]))
        out['muzzle_w'], out['muzzle_h'] = st[i, 2] * scale, st[i, 3] * scale
    # feet: silhouette in the lowest 12% of the height, how wide each separate piece is
    low = solid[ys.max() - int((ys.max() - ys.min()) * .12):ys.max() + 1]
    n, lab, st, cen = cv2.connectedComponentsWithStats(low.astype(np.uint8))
    out['bottom_pieces'] = int(sum(1 for i in range(1, n) if st[i, 4] > 30))
    q = (a[solid] // 24 * 24 + 12)
    out['palette'] = [('#%02X%02X%02X' % tuple(c), round(k / len(q), 3)) for c, k in Counter(map(tuple, q)).most_common(5)]
    return out


def show(name, m):
    print(f'{name:12} ' + ' '.join(f'{k}={v:.1f}' if isinstance(v, float) else f'{k}={v}' for k, v in m.items() if k != 'palette'))
    print('             palette ' + ' '.join(f'{c}:{p}' for c, p in m['palette']))


if __name__ == '__main__':
    for key, prefix in WANT.items():
        fr = first_frame(prefix)
        ms = [measure(f, U) for f in fr[:3]]
        mean = {k: (float(np.mean([m[k] for m in ms if k in m])) if isinstance(ms[0].get(k), (int, float)) else ms[0][k]) for k in ms[0]}
        show('GIF ' + key, mean)
    for p in sys.argv[2:]:
        a = np.array(Image.open(p).convert('RGB')).astype(int)
        show('drawn ' + os.path.basename(p), measure(a, 1.0))
