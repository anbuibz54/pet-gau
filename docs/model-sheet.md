# Chaamna bear: model sheet

Measured with `tools/model_sheet.py` (`set PYTHONIOENCODING=utf-8`, then `python tools/model_sheet.py <Chaamna dir> [drawn.png]`).
Units are bear units; 1 unit = 0.766 GIF pixel. Comparison picture: `docs/gait-vs-gif.png`
(gallery `tools/gallery.html?set=gait`: GIF frames first, then idle, walk and run, left and right).

## Look

| | GIFs (Jump, Go, Smile, 밥, 뱃살) | drawn bear (walk frame) |
|---|---|---|
| line thickness | 3.1 - 4.4 (a few GIFs are drawn on a larger canvas) | 3.8 |
| palette | cream `#FFF3D1` 81%, ink `#000` 12-16%, tan `#D7C79A` 3-5%, tongue `#CF6553`, blue shorts `#9BC2EF` (뱃살 only) | cream 85%, ink 10%, tan 4% |
| eyes | plain black dots, no highlight | plain black dots (the old wet eyes are gone) |
| arms | short round stubs, about as thick as long, pointing out and down | stubs 6 thick, ~12-19 long |
| feet | two small round bumps under the body | two ellipses 21 x 10, in the same outline as the body |
| shorts | only the belly GIF | only from belly size ~0.3 up |
| head and body | one blob, ears are part of the head outline | same traced outline |

## Gait (`gait()` in `ui/bear.js`)

Eight keyframes per cycle, joined by a cyclic Catmull-Rom curve, then drawn on the pixel grid (edges stay hard).

* walk, 1.25 cycles/s: one foot lifts at a time, the body bobs and sways with a visible waddle, the stub arms swing against the feet.
* run, 2.4 cycles/s: both feet are in the air in frames 2, 3, 6 and 7, the body squashes hard on landing and stretches in flight, leans forward into the run, and the arms pump out to the side like the Jump and Go GIFs.
* the ears hang from their roots and follow the head 1.5 frames late; the face looks a little toward the direction of travel.
* the amplitude eases in over the first 0.2 s, so idle -> walk -> run has no jump. Facing right is the mirror image.
