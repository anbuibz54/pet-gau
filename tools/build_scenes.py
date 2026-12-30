"""Builds the scene sprite sheets from the Chaamna GIFs.

    python tools/build_scenes.py <Chaamna dir> <Chaamna-smooth dir>

Writes ui/scenes/<id>.png (frames on a grid, flat colours), ui/scenes.js (manifest used by the
overlay and the gallery) and src-tauri/src/scenes.rs (ids, lengths and moods used by the simulation).
A scene uses the smoothed GIF when there is one, else the original. The two duplicated GIFs of the
original set are left out. Set PYTHONIOENCODING=utf-8: the file names are Korean.
"""
import json
import math
import os
import sys

from PIL import Image

UNIT = 0.766          # GIF pixels -> bear units, the same scale as ui/bear.js
MAX_W, MAX_H = 340, 300
COLORS = 32
ALPHA_CUT = 110
MIN_SECONDS = 3.0

# id, GIF file, label shown in the gallery, moods in which the pet may pick it
# moods: hungry, mid, happy, pet (when petted), sleep
SCENES = [
    ('chu', 'Chu \ubf40\ubf40 Sticker.gif', 'Chu 뽀뽀 - nhắm mắt chu môi', ['pet', 'happy']),
    ('clap', 'Clap Wow Sticker.gif', 'Clap Wow - chắp tay', ['happy', 'pet']),
    ('couple', 'Couple Sticker.gif', 'Couple - ôm gấu trắng', ['pet']),
    ('couple_scarf', 'Couple \ud558\ud2b8 Sticker.gif', 'Couple 하트 - hai gấu chung khăn đỏ', ['pet']),
    ('drunk', 'Drunk Sticker.gif', 'Drunk - khăn đầu, chai, má đỏ', ['mid']),
    ('go_lie', 'Go Sticker (1).gif', 'Go (1) - nằm sấp, mũ xám', ['mid']),
    ('go_wave', 'Go Sticker.gif', 'Go - vẫy tay', ['happy']),
    ('jump', 'Jump \uc2e0\ub098 Sticker.gif', 'Jump 신나 - nhảy', ['happy']),
    ('smile', 'Smile Sticker.gif', 'Smile - hai tay ôm má', ['happy', 'pet']),
    ('thinking', 'Thinking Sticker.gif', 'Thinking - chống cằm', ['hungry', 'mid']),
    ('winter', 'Winter Sticker.gif', 'Winter - áo phao xám', ['mid']),
    ('work', 'Work \uc77c Sticker.gif', 'Work 일 - laptop', ['mid']),
    ('zzz', 'Zzz \uac15\uc544\uc9c0 Sticker.gif', 'Zzz 강아지 - ngủ gối, chăn xanh', ['sleep']),
    ('shiver', '\u3137\u3137 Sticker.gif', 'ㄷㄷ - run, bong bóng nước mắt', ['hungry']),
    ('glance', '\ub208\uce58 Sticker.gif', '눈치 - liếc nhìn', ['hungry', 'mid']),
    ('blanket', '\ub614\uac00\ub098\uc9c0 Sticker (1).gif', '띠가나지 (1) - chăn đỏ cuộn', ['mid']),
    ('blanket_still', '\ub614\uac00\ub098\uc9c0 Sticker (2).gif', '띠가나지 (2) - tĩnh', ['mid']),
    ('bat', '\ub614\uac00\ub098\uc9c0 Sticker.gif', '띠가나지 - gậy bóng chày', ['mid']),
    ('drool', '\ubc14\ubcf4 Sticker.gif', '바보 - chảy nước dãi', ['hungry']),
    ('rice', '\ubc25 Sticker.gif', '밥 - cơm, thìa', ['hungry']),
    ('belly', '\ubc43\uc0b4 Sticker.gif', '뱃살 - ôm bụng, quần xanh', ['happy']),
    ('taiyaki', '\ubd95\uc5b4\ube75 Sticker.gif', '붕어빵 - nghĩ tới bánh cá', ['hungry']),
    ('vsign', '\ube0c\uc774 Sticker.gif', '브이 - dấu V', ['happy']),
    ('despair', '\uc808\ub9dd Sticker (1).gif', '절망 - tuyệt vọng', ['hungry']),
    ('sparkle', '\ucd08\ub871\ucd08\ub871 Sticker (1).gif', '초롱초롱 - mắt long lanh, má đỏ', ['pet']),
    ('dance', '\ucda4 Sticker.gif', '춤 - nhảy múa mũ Santa', ['happy']),
    ('love', '\ud558\ud2b8 Love Sticker.gif', '하트 Love - bóng bay tim', ['pet']),
]


def frames(path):
    im = Image.open(path)
    out = []
    for i in range(im.n_frames):
        im.seek(i)
        out.append((im.convert('RGBA'), max(20, im.info.get('duration', 100))))
    return out


def build(src, smooth, out_dir):
    scenes = []
    for sid, name, label, moods in SCENES:
        p = os.path.join(smooth, name)
        if not os.path.exists(p):
            p = os.path.join(src, name)
        fr = frames(p)
        box = None
        for im, _ in fr:
            b = im.getchannel('A').point(lambda a: 255 if a > ALPHA_CUT else 0).getbbox()
            if b:
                box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
        bw, bh = box[2] - box[0], box[3] - box[1]
        k = min(UNIT, MAX_W / bw, MAX_H / bh)
        w, h = math.ceil(bw * k) + 2, math.ceil(bh * k) + 2
        cols = min(len(fr), 6)
        rows = math.ceil(len(fr) / cols)
        sheet = Image.new('RGBA', (cols * w, rows * h), (255, 0, 255, 0))
        for i, (im, _) in enumerate(fr):
            c = im.crop(box).resize((round(bw * k), round(bh * k)), Image.LANCZOS)
            a = c.getchannel('A').point(lambda v: 255 if v > ALPHA_CUT else 0)
            flat = Image.new('RGB', c.size, (0, 0, 0))
            flat.paste(c.convert('RGB'), mask=a)
            flat = Image.composite(flat, Image.new('RGB', c.size, (255, 0, 255)), a)
            sheet.paste(flat.convert('RGBA'), ((i % cols) * w + 1, (i // cols) * h + 1))
        rgb = Image.new('RGB', sheet.size, (255, 0, 255))
        rgb.paste(sheet.convert('RGB'), mask=sheet.getchannel('A').point(lambda v: 255 if v else 0))
        pal = rgb.quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        hole = pal.getpixel((0, 0)) if sheet.getpixel((0, 0))[3] == 0 else None
        if hole is None:
            hole = pal.getpixel((cols * w - 1, rows * h - 1))
        pal.save(os.path.join(out_dir, sid + '.png'), optimize=True, transparency=hole)
        durs = [d for _, d in fr]
        total = sum(durs)
        seconds = max(MIN_SECONDS, math.ceil(MIN_SECONDS / (total / 1000)) * total / 1000) if len(fr) > 1 else MIN_SECONDS
        scenes.append({
            'id': sid, 'label': label, 'gif': name, 'w': w, 'h': h, 'cols': cols, 'n': len(fr),
            'durs': durs, 'seconds': round(seconds, 2), 'moods': moods,
        })
        print(f"{sid:14} {len(fr):3} frames {w}x{h} {os.path.getsize(os.path.join(out_dir, sid + '.png')) // 1024:4} KB")
    return scenes


def main():
    src, smooth = sys.argv[1], sys.argv[2]
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    out_dir = os.path.join(root, 'ui', 'scenes')
    os.makedirs(out_dir, exist_ok=True)
    scenes = build(src, smooth, out_dir)
    with open(os.path.join(root, 'ui', 'scenes.js.json'), 'w', encoding='utf-8') as f:
        json.dump(scenes, f, ensure_ascii=False)
    js = json.dumps(scenes, ensure_ascii=False, separators=(',', ':')).replace('},{', '},\n{')
    with open(os.path.join(root, 'ui', 'scenes.data.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Generated by tools/build_scenes.py from the Chaamna GIFs; do not edit.\n')
        f.write('export const CLIPS = ' + js + ';\n')
    os.remove(os.path.join(root, 'ui', 'scenes.js.json'))
    rs = ['// Generated by tools/build_scenes.py; do not edit. Lengths match ui/scenes.data.js.', '',
          'pub struct Clip {', '    pub id: &\'static str,', '    pub label: &\'static str,', '    pub seconds: f64,', '    pub moods: &\'static [&\'static str],', '}', '',
          f'pub const CLIPS: [Clip; {len(scenes)}] = [']
    for s in scenes:
        moods = ', '.join(f'"{m}"' for m in s['moods'])
        rs.append(f'    Clip {{ id: "{s["id"]}", label: "{s["label"]}", seconds: {s["seconds"]:.2f}, moods: &[{moods}] }},')
    rs.append('];')
    with open(os.path.join(root, 'src-tauri', 'src', 'scenes.rs'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(rs) + '\n')


main()
