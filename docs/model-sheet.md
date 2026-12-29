# Chaamna bear: model sheet

Measured straight off the Chaamna GIFs (`~/Downloads/Chaamna`, not in the repo) with
`tools/model_sheet.py` and `tools/extract_chaamna.py`, plus one-off probe scripts used while
redoing the gait (frames dumped to PNG, then measured with `cv2`/`numpy`; see history for the
scripts, they are not kept in the repo). `set PYTHONIOENCODING=utf-8` before running either tool.
Units are bear units; 1 unit = 0.766 GIF pixel. Comparison picture: `docs/gait-vs-gif.png` and
`docs/compare-gallery.png` (gallery `tools/gallery.html?set=gait`).

## Look

| | GIFs (Jump, Go, Smile, 밥, 뱃살) | drawn bear |
|---|---|---|
| line thickness | 3.1 - 5.7 px (rice/standing GIF: 3.1, matches `LW`) | 3.1 |
| palette (quantised) | cream `#FCFCCC` 73-84%, ink `#0C0C0C` 9-16%, tan `#CCCC9C` 3-5%, tongue `#CC6C54` ~0.2-0.3%, shorts `#9CCCE4` 3% (뱃살 only) | cream `#FFF3D1`, ink `#000`, tan `#D7C79A`, tongue `#CF6553`, shorts `#9BC2EF` — same colours, the quantiser just buckets them |
| eyes | plain black dots, no highlight, ~22x16-30x18 px (jump/rice/go), bigger on 뱃살/smile (close-up) | plain black dots, `EYE_R` traced from the rice GIF |
| muzzle (tan patch) | ~37-39 wide x 31-42 tall on jump/go/rice | traced `MUZZLE`, unchanged |
| arms | short round stubs, about as thick as long; **tucked flush against the body at rest, both swing out to the sides together (not alternating) when the body is active** — see Running pose below | `stub()`/`side()` limbs, 6 thick |
| feet | two small round bumps, baked into the *same* traced body silhouette (`BODY_THIN`/`BODY_ROUND`), not separate pieces — `bottom_pieces` measures 1 in every GIF, including mid-run | separate `FOOT` ellipses merged on top of the traced body — **this is the bug**: the traced body already has correctly-shaped feet, and animating a second, independently-moving ellipse over them is what produced the curled/bent look. Fixed by leaving feet untouched (same as idle) in every gait frame |
| shorts | only the belly GIF | only from belly size ~0.3 up |
| head and body | one blob, ears are part of the head outline | same traced outline |
| mouth (open, energetic) | **not a round hole with a centred tongue**: the Go GIF's open mouth has a cat-like notch at the top (two small peaks — the "w"/"m" mouth the owner pointed at), flares at the corners, with a round tongue sitting inside, off-centre; the Jump GIF holds a sideways tongue-loll the whole time | previously a plain oval (`MOUTH.tongue`/`open`), half the real size (see below) — fixed with a literal traced shape, `MOUTH_RUN` |

### Mouth, traced instead of guessed

The old `tongue`/`open` presets were ovals roughly 10-14 units across. Measuring the actual ink
blob under the nose (not just the muzzle bbox) on Jump/Go frame 0 gives a mouth opening **27-30
units wide, 17-20 tall** — more than double. Traced directly (ink outline + tongue outline, both
relative to `NOSE`) from the Go GIF frame 0 (the clean centred version, not Jump's sideways loll)
and stored as `MOUTH_RUN_INK` / `MOUTH_RUN_TONGUE` in `ui/bear.js`, drawn as filled polygons
instead of the parametric oval. Used for `trot`/running only; the oval presets are untouched and
still used by eat/swell/pat/sleep etc., which the owner has not flagged as wrong.

### Running pose (Go/Jump), measured

The Go sticker ("running away", leaves a dust/poop trail) and the Jump sticker ("신나", 9 frames)
were measured in raw pixels (not the eye-normalised bear space, which hides real size changes):

* **Go is a single held pose**, not a stride: bbox stays ~192x177 across all 7 frames (the only
  thing that changes frame to frame is the dust/poop prop growing behind it). One arm is thrown up
  and out by the head, clenched; the other is tucked flush against the body. Mouth: the traced
  "w" grin above. This is a *pose* to hold, not a cycle to loop on its own.
* **Jump is a real bounce cycle**, and this is what the walk/trot gait is now built from:
  raw silhouette bbox top/bottom moves from y=338 (frame 0, "squat", arms tucked) up to y≈287
  (frames 3/7, peak/airborne, arms flung out to the sides) and back — a **~51 px (≈39 bear unit)
  vertical bounce**, far bigger than any previous gait's hop.
  Bbox width/height barely change (≤5%, e.g. 233x236 at the squat vs 230x241 at the peak) — the
  squash/stretch in the source art is subtle, not dramatic.
  **The body never rotates/tilts** in any frame — head and eyes stay level throughout; the only
  horizontal motion is the whole figure translating sideways as it bounces.
  Legs/feet: a single small, close pair of nubs in every frame (`bottom_pieces == 1` throughout),
  a little more spread at the squat than at the peak, never lifted clear of the body silhouette.
  Arm reach: tucked flush with the body at the squat, reaching to about **27 units beyond the body
  edge** at the peak (measured on Go frame 0's raised arm, cross-checked against Jump).

## Gait (`gait()` in `ui/bear.js`)

Rewritten after two failed attempts that only re-tuned amplitudes on the old 8-keyframe-array
design; both looked wrong because the design itself was wrong (see the feet row above) rather than
under-tuned. The new gait is a continuous bounce cycle instead of 8 discrete keyframes, built from
the Jump measurements:

* **feet never move** — no lift, no spread, exactly the idle/traced shape in every frame. This is
  the one non-negotiable: it is what "legs straight and round, never curled" means in code.
* a whole-body **hop** (vertical translate only, no rotation): walk ≈ 6 units at 1.4 Hz, trot ≈ 22
  units at 2.6 Hz, eased with `(1-cos(2πp))/2` so it is 0 at ground contact and peaks mid-air.
* **squash at ground contact, stretch at the peak**, `cos(2πp)` in phase with the hop, small
  (±0.02 walk, ±0.045 trot) to match the measured ≤5% bbox change — not the ±0.1-0.14 the second
  attempt used.
* **both stub arms swing out together** (not alternating left/right), tucked at ground contact and
  reaching out+up at the peak — walk reaches ~10 units out, trot ~26, matching the Go/Jump reach.
* no body rotation/lean at all (the source art never tilts).
* the ears still lag the hop by ~1.5 frames' worth of phase, scaled to the new hop size.
* trot's mouth is the traced `MOUTH_RUN` grin (see above), stable for the whole pose, not flickering;
  walk keeps the normal idle mouth (walking is calm, running is the one that gets the open grin).
* amplitude still eases in over the first ~0.2-0.3s so idle → walk → trot has no jump. Facing right
  is the mirror image, same as before.
