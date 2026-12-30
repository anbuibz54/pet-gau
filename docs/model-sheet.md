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

## Owner feedback round 3 (docs/owner-feedback-3.png): three more bugs, all found by rendering

Freezing the old `FOOT` ellipse in place (previous round) was not enough — the owner's screenshot
still showed a flat bar instead of two round feet, plus an extra arm-like bump on each side and a
smeared brown eating mouth. Rendering the actual current code at 5-6x zoom (not just reasoning about
it) found three separate, concrete bugs:

* **Feet**: the `FOOT` ellipse was *always* drawn on top of `bodyShape()`'s own feet, in every pose,
  not just the gait — idle included. The two shapes never lined up exactly, and depending on the
  pose that mismatch read as a flat bar (idle) or a curled leg (gait). Fix: deleted `FOOT`/`foot`
  entirely. `bodyShape()` alone, with no ellipse on top, already draws two rounded bumps — confirmed
  by rendering `bodyShape(B)` on its own and comparing it pixel-for-pixel against the rice GIF's own
  feet (both: a round bump near each outer edge, with the belly arching a little higher in between).
* **Extra arm-like bump**: specific to `walk`/`trot` (new in this redo) — the stub arm's resting
  "tucked" position was still a visible ~6-8 unit round nub even at the bottom of the bounce, so two
  arm-like shapes were visible per side for most of the cycle (a tiny one always there, a bigger one
  at the peak). Fixed by lerping `armOut`/`armDown` from 0 instead of 6/8: at the body's own width at
  arm height (`B.hw` is at its widest right there), a stub rooted 10 units in from the edge with 0
  reach sits fully inside the body fill, so at rest there is no separate arm shape at all — only the
  one clear pair that appears as the arm swings out toward the peak.
* **Eating mouth**: `MOUTH.open` (the only mouth used for the `chew` pose's open half) was a 10x9
  unit oval sitting 8 units under the nose — almost touching it. Measuring the actual ink blob on
  the rice GIF's own biting frames (6-8) gives **~21x29 units**, not 10x9: more than double the
  width and triple the height. At the old size the mouth nearly merged with the nose into one small
  dark smudge with no visible tongue; resized to `w:17,h:18,tw:10,th:10,me:0.18` it reads as a clear
  open mouth with a visible tongue, separate from the nose.
* Also removed the hungry/idle `beg` clasped-hands gesture (`HANDS.shut`/`mid`, reused from the Clap
  GIF): mirrored both sides under the chin, it produced a tangled trident of lines that the owner's
  screenshot circled as part of the same confusion. Hungry idle now just shows the sad mouth, no
  hand gesture — simpler, and there was no begging reference GIF to trace it from anyway.

Two follow-ups once the `FOOT` ellipse was gone:

* `bodyShape()`'s own feet, with nothing drawn over them, were correct but noticeably flatter than
  the GIF's (`inner_path`'s erosion rounds off the sharpest part of a foot bump more than the belly
  between them). Added `footWeight(x,y)` — ⁠weight 1 right at each foot (low, away from the centre),
  0 past the belly's flat middle or anywhere higher up the body — and nudged just those points
  4.5 units lower inside `bodyShape()` itself, so it is still one shape, traced from the same data,
  just locally deeper. Compared side by side against the rice GIF's own feet afterwards (both: two
  round bumps near the outer edges, belly arching clearly higher in between) before moving on.
* Both of the above changes make `bodyShape()`'s own lowest point sit lower than before (y=-1.5 →
  y=3.0), but `LEG` (how far the ground sits below the body's drawn coordinates) was still tuned for
  the old `FOOT` ellipse's bottom (y=7, with `LEG=6`). Left alone, the whole bear would float ~5
  units above where it used to sit. Recalibrated `LEG` to 2.0 so the new lowest point lands at the
  same place the old one did — checked by rendering the same `idle` cell through the old and new
  code side by side at identical scale and confirming the two line up.

## Owner feedback round 4 (docs/owner-feedback-4-pants.png): pants looked stuck on, and the walk

### Pants, traced technique instead of a scaled sticker

`shorts()` used to draw `SHORTS_ROUND` — a shape traced once from the belly GIF — as its own fully
outlined, independently scaled piece on top of the body (`group(ctx, [...], C.blue)`, which strokes
*and* fills). Opening the belly GIF's own frames (`뱃살 Sticker.gif`) and zooming in on the blue
region shows it is **not** a separate outlined shape at all: it is a colour fill bounded above by the
waistband seam (its own ink line) and below/to the sides by the body's *own* silhouette — the same
ink line that bounds the whole bear is what shows at the hem, there is no second line drawn around
the shorts, the same way the tan muzzle patch has no outline of its own.

Rebuilt `shorts()` to match that construction directly:

* the hem (bottom and sides) is a slice of **this frame's own `bodyShape()` points**
  (`WAIST_L`..`WAIST_R`, the two hips through the feet) — not a separately traced/scaled copy — so
  the shorts deform with the body automatically: belly breathing, gait bounce, lean, all of it, for
  free, instead of only being scaled by two scalars (`sx`, growth `k`) the way the old shape was.
* only the waistband is a new curve (hip to hip); it gets the only ink stroke the shorts have.
* the fill itself is **not wobbled**: wobbling it independently from the body's own already-wobbled
  outline (or from the waistband's own `line()` wobble) means the two edges disagree frame to frame,
  which showed up as a stray sliver of blue poking past the ink line that was supposed to cover it.
  A smooth fill sitting under two already-wobbled, reasonably wide strokes reads as flush; found this
  by rendering the growth/reveal animation at many intermediate steps and a belly-bounce sweep across
  fullness levels and gait frames, not just the one screenshot in the feedback.
* a second version of the same bug: the waistband's "rise from the hem" reveal (`k`) was applied to
  the waist curve's anchors but not to the hem slice next to it, so at partial reveal the hem still
  reached the true (un-revealed) hip height while the waistband sat lower — the gap between the two
  showed as the same kind of stray wedge. Fixed by pulling *every* hem point toward the hidden height
  by the same `k`, not just the two ends, so hem and waistband always meet exactly.

### Walk gait: a weight shift, not just a bounce

The gait rewrite in the previous round borrowed Jump's bounce (vertical only, never rotates) for both
`walk` and `trot`. That is right for `trot` (built from Jump directly), but on its own a walk that
only bobs up and down with no alternation reads as hopping in place, not walking — there is no literal
walking reference to measure (Go and 춤 are held poses, not strides, see above), so this one is tuned
by eye against the energy of Go/Jump/춤 rather than traced.

Added a side-to-side rock (`lean`, walk only, `trot`'s stays 0 — the Jump GIF it is built from never
tilts) at **half the hop's frequency**: one hop is one footfall, and a real step-step cadence sways
toward whichever foot just took the weight for a full left-right cycle every *two* hops, not one.
`GAIT.walk.hz` dropped 1.4 → 1.3 and `hop`/`out` eased back slightly (6→5, 10→9) per "làm chậm và nhẹ
hơn" (slower, lighter — an actual walk, not a jump); the pants and the rest of the body pick up the
rock for free since they are the same transformed points.

## Owner feedback round 5 (docs/owner-feedback-5-lying.png): the lying pose's "neck"

Opened the screenshot first: a long curved double-line between the head and body, and what reads
as an overlong arm. Checked whether `lying()`'s head-to-body connection was actually the problem by
rendering the pose with the arm's `group()` call removed entirely — the head (the real, traced
`headShapes()`, just rotated/scaled/positioned by `tip()`) and the chest/belly (hand-built ellipses,
there being no "lying on its back" reference frame to trace one from — the owner's two suggested
GIFs, Zzz 강아지 and 절망, are a close-up sleeping-on-a-pillow shot and a sitting/wailing pose, neither
shows the belly) already meet with **no gap at all**. The "neck" was never a body-shape problem:

* The arm is drawn as its own `group()` call (its own ink stroke, same as the body's), separately
  from the body — fine for a short stub (see the standing arms, same technique), but this one
  reached from the shoulder up to `py = -H*0.76` — *above* shoulder height, toward where the head
  sits — at 1.0 fullness that is root-to-paw ~48 units, versus the standing stubs' "about as thick
  as long" (model-sheet, Look table). A long, thin, independently-outlined shape reaching toward the
  head reads exactly like a second neck tube.
* Fixed by having the arm reach *down and across the belly* instead of up past the shoulder
  (`py = -H*0.22 - lift*8`, root unchanged) — a scratching/resting gesture instead of a reach toward
  the chin — which also shortens it to ~26 units, matching the standing stubs' proportions.
* `lie`/`scratch`/`burp`/`sleep` all call the same `lying()`, so this one fix covers all of them —
  rendered a decade of frames across fullness, scratch phase and the burp squash/sway envelope to
  confirm none of them show the arm crossing the head or stretching unnaturally; see
  docs/owner-feedback-5-fixed.png for the before/after next to the closest available reference frame.

**Pose with no matching GIF to trace**: "lying on its back, belly up, legs in the air" has no source
frame at all — Go Sticker (1) (`go_lie`) is lying curled up/prone with a blanket over its back, Zzz
is a close sleeping-on-a-pillow shot, 절망 is sitting. The chest/belly shape stays hand-built for this
reason; what was traceable (the head) already was, and is what's reused here unchanged. If a future
GIF turns up showing the back-lying pose directly, that would be the thing to re-trace the belly
against — nothing currently in `~/Downloads/Chaamna` shows it.
