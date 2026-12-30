// Draws the bear and its food in the style of the Chaamna GIFs: cream fur, a thin rough ink line,
// a tan muzzle with a red tongue. x is counted from the middle of the head, y from the ground upwards
// as negative numbers. Only the body and shorts change with fullness; the head is the same in every state.
// Scenes with costumes and props (pose 'clip', and the sleeping pose) are the GIFs' own frames: see scenes.js.
import { drawClip } from './scenes.js';

export const C = {
  cream: '#FFF3D1', ink: '#000000', blue: '#9BC2EF', blueDark: '#6F9FD6',
  tan: '#D7C79A', white: '#FFFFFF', mouth: '#CF6553',
};
const LW = 3.1;
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------- wobbly ink line ----------
let seed = 0;      // changes a few times a second: the line "boils" like the GIF
let shapeNo = 0;   // so that each shape in a frame gets its own wobble

function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function wobble(pts, closed, amp = 1.25) {
  const id = ++shapeNo;
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    // mostly fixed roughness, with a smaller part that changes per frame
    const k = ((hash(i, id, 7) - 0.5) * 1.9 + (hash(i, id, 100 + seed) - 0.5) * 0.35) * amp;
    return [p[0] - (dy / d) * k, p[1] + (dx / d) * k];
  });
}

function trace(ctx, pts, closed) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (closed) ctx.closePath();
}

function ellipse(cx, cy, rx, ry, rot = 0, shape) {
  const n = Math.max(16, Math.round((Math.PI * (rx + ry)) / 4));
  const c = Math.cos(rot), s = Math.sin(rot), out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    let x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    if (shape) [x, y] = shape(x, y, a);
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
}

// Smooth curve through control points.
function curve(ctrl, closed = false) {
  const n = ctrl.length, out = [];
  const at = (i) => (closed ? ctrl[(i + n) % n] : ctrl[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 4));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t +
        (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
        (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  if (!closed) out.push(ctrl[n - 1]);
  return out;
}

// A limb: a bent tube through a, b, c with a round end.
function limb(a, b, c, w0, w1 = w0) {
  const mid = curve([a, b, c]), n = mid.length, L = [], R = [];
  mid.forEach((p, i) => {
    const q = mid[Math.min(n - 1, i + 1)], o = mid[Math.max(0, i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1;
    const w = lerp(w0, w1, i / (n - 1));
    L.push([p[0] - (dy / d) * w, p[1] + (dx / d) * w]);
    R.push([p[0] + (dy / d) * w, p[1] - (dx / d) * w]);
  });
  const e = mid[n - 1], o = mid[n - 2], ang = Math.atan2(e[1] - o[1], e[0] - o[0]);
  const cap = [-1, -0.5, 0, 0.5, 1].map((k) =>
    [e[0] + Math.cos(ang - k * 1.35) * w1, e[1] + Math.sin(ang - k * 1.35) * w1]);
  return [...L, ...cap, ...R.reverse()];
}

// Several shapes of one colour that read as one body: a single outline around all.
function group(ctx, shapes, fill, lw = LW, amp = lw < 3 ? 0.6 : 1.2) {
  const w = shapes.map((s) => wobble(s, true, amp));
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = C.ink; ctx.lineWidth = lw * 2;
  for (const s of w) { trace(ctx, s, true); ctx.stroke(); }
  ctx.fillStyle = fill;
  for (const s of w) { trace(ctx, s, true); ctx.fill(); }
}

function line(ctx, ctrl, lw = LW, color = C.ink) {
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  trace(ctx, wobble(curve(ctrl), false, 0.6), false); ctx.stroke();
}

function dab(ctx, cx, cy, rx, ry, color, rot = 0) {
  ctx.fillStyle = color;
  trace(ctx, wobble(ellipse(cx, cy, rx, ry, rot), true, 0.5), true); ctx.fill();
}

// Words are kept aside and written after the drawing has been turned into pixels.
let words = [];
const word = (ctx, text, x, y, size, alpha = 1, rot = 0) => words.push({ text, x, y, size, alpha, rot });

function write(ctx, { text, x, y, size, alpha, rot, plain }) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot || 0); ctx.globalAlpha = Math.max(0, alpha ?? 1);
  ctx.font = `600 ${size}px Mali, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!plain) { ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = C.white; ctx.strokeText(text, 0, 0); }
  ctx.fillStyle = C.ink; ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ---------- the Chaamna figure ----------
// The head, the two bodies (skinny and round), the face parts and the shorts are traced from the
// GIFs by tools/extract_chaamna.py; hands and mouths below are keyframes measured on the same frames.
// <chaamna> generated by tools/extract_chaamna.py from the Chaamna GIFs; edit the script, not this
const HEAD = [[61.4,-49.0],[61.4,-54.4],[69.0,-60.5],[69.8,-64.3],[72.8,-68.1],[72.8,-69.7],[74.4,-71.2],[74.4,-72.7],[75.9,-75.0],[75.9,-78.1],[77.4,-81.9],[77.4,-89.6],[75.9,-93.4],[75.9,-100.3],[76.7,-101.9],[75.1,-103.4],[75.1,-104.9],[73.6,-107.2],[73.6,-110.3],[72.8,-111.0],[72.8,-118.7],[75.9,-121.0],[81.3,-121.8],[83.6,-123.3],[85.1,-125.6],[84.3,-131.7],[82.8,-133.3],[82.8,-134.8],[80.5,-138.6],[80.5,-141.7],[77.4,-144.7],[76.7,-147.8],[73.6,-149.3],[71.3,-149.3],[68.2,-151.6],[64.4,-152.4],[62.1,-153.9],[58.3,-153.9],[55.2,-155.5],[53.7,-157.0],[53.7,-158.5],[49.9,-163.1],[47.6,-163.9],[44.5,-167.0],[41.4,-167.7],[37.6,-170.0],[35.3,-170.0],[33.0,-171.6],[30.7,-171.6],[26.9,-173.9],[20.8,-173.1],[20.0,-173.9],[17.7,-173.9],[11.6,-176.2],[3.1,-176.2],[2.4,-176.9],[-0.7,-176.9],[-4.5,-175.4],[-20.6,-174.6],[-26.0,-171.6],[-29.8,-171.6],[-32.9,-169.3],[-43.6,-164.7],[-45.9,-163.1],[-47.4,-160.8],[-52.0,-159.3],[-54.3,-157.0],[-54.3,-155.5],[-57.4,-152.4],[-58.9,-151.6],[-66.6,-152.4],[-68.9,-150.1],[-77.3,-145.5],[-77.3,-142.4],[-83.4,-135.6],[-83.4,-134.0],[-84.2,-133.3],[-84.2,-129.4],[-85.0,-128.7],[-85.0,-125.6],[-80.4,-121.8],[-73.5,-121.0],[-70.4,-118.7],[-71.2,-108.7],[-72.7,-107.2],[-73.5,-97.3],[-75.0,-94.2],[-75.0,-84.2],[-73.5,-81.9],[-73.5,-72.7],[-72.7,-72.0],[-72.7,-68.1],[-71.2,-66.6],[-70.4,-64.3],[-65.0,-60.5],[-60.4,-55.1],[-60.4,-49.8],[-65.8,-44.4]];
const BODY_THIN = [[-60.4,-55.1],[-60.4,-51.1],[-62.3,-47.9],[-65.1,-45.1],[-66.2,-41.6],[-68.3,-38.2],[-69.5,-34.6],[-72.5,-32.1],[-72.7,-28.4],[-69.2,-26.6],[-65.4,-26.0],[-61.7,-26.8],[-58.0,-25.8],[-55.4,-22.9],[-53.6,-19.3],[-50.3,-17.3],[-47.9,-14.1],[-45.9,-10.8],[-45.9,-6.8],[-46.7,-3.2],[-43.9,-1.5],[-39.9,-1.5],[-35.9,-1.5],[-30.4,-6.1],[-23.8,-8.4],[-17.0,-8.4],[-9.5,-8.4],[-2.4,-7.6],[5.0,-7.6],[12.5,-7.6],[19.6,-6.9],[26.8,-8.4],[33.5,-6.4],[39.0,-2.4],[46.1,-1.9],[50.6,-6.1],[50.0,-13.1],[54.6,-19.0],[56.8,-25.7],[62.9,-29.1],[70.2,-29.9],[72.0,-36.0],[66.6,-41.1],[62.5,-47.3],[61.4,-54.4]];
const BODY_ROUND = [[-64.6,-48.9],[-65.1,-46.8],[-64.6,-44.1],[-64.6,-41.4],[-64.0,-38.9],[-63.5,-36.4],[-61.6,-34.4],[-60.2,-32.2],[-59.7,-29.5],[-59.3,-26.8],[-57.3,-24.8],[-55.4,-22.9],[-54.0,-21.0],[-51.5,-19.8],[-49.4,-18.0],[-47.5,-16.1],[-45.6,-14.1],[-43.6,-12.2],[-42.4,-9.9],[-42.4,-7.2],[-42.4,-4.4],[-41.6,-2.6],[-39.3,-1.5],[-32.3,-2.6],[-26.3,-6.0],[-20.1,-9.2],[-13.4,-8.9],[-6.2,-8.9],[0.3,-8.9],[7.5,-8.9],[14.3,-7.8],[21.1,-8.9],[28.3,-8.9],[34.6,-6.4],[38.2,-1.5],[45.4,-1.5],[49.5,-5.9],[54.1,-11.5],[60.9,-13.4],[66.8,-16.9],[71.9,-22.0],[74.0,-27.9],[74.6,-35.1],[76.7,-41.8],[73.5,-47.9]];
const DROP = 9.0;
const SHORTS_ROUND = [[72.5,-25.7],[62.4,-22.0],[51.9,-20.7],[43.3,-15.5],[33.8,-14.1],[25.3,-19.0],[15.5,-16.5],[6.2,-15.9],[-4.0,-13.1],[-13.7,-13.9],[-23.8,-13.4],[-34.3,-14.1],[-39.3,-9.8],[-38.6,-1.8],[-30.1,-5.7],[-22.0,-10.6],[-11.9,-10.9],[-1.6,-9.9],[8.3,-9.9],[19.1,-9.9],[29.7,-10.3],[37.7,-7.8],[43.2,-2.3],[49.3,-8.7],[57.7,-14.1],[66.4,-18.7]];
const EYES = [[-37.0,-101.0],[37.0,-101.0]];
const EYE_R = [7.7,6.5];
const MUZZLE = [[13.9,-64.3],[11.2,-61.2],[8.6,-58.1],[5.9,-55.0],[2.5,-53.3],[-1.5,-52.8],[-5.6,-52.8],[-9.6,-52.8],[-13.6,-53.4],[-17.2,-55.3],[-20.6,-57.5],[-22.6,-61.0],[-23.7,-64.9],[-23.4,-68.9],[-23.0,-73.0],[-21.5,-76.7],[-19.1,-80.0],[-16.3,-82.9],[-12.5,-84.4],[-8.7,-85.8],[-4.7,-85.8],[-0.6,-85.8],[3.2,-84.4],[6.6,-82.3],[9.5,-79.4],[11.8,-76.1],[13.4,-72.4],[13.9,-68.4]];
const NOSE = [-6.3,-76.1,6.1,4.6];
const BLUSH = [[[-49.7,-89.6],[-53.3,-89.0],[-54.5,-91.9],[-57.6,-91.0],[-60.7,-90.1],[-63.7,-90.8],[-65.0,-87.3],[-62.7,-86.1],[-59.4,-87.6],[-58.1,-85.1],[-54.4,-85.0],[-51.2,-86.9]],[[49.9,-85.0],[53.6,-85.0],[56.8,-86.5],[60.1,-85.0],[63.7,-85.6],[66.0,-88.3],[63.5,-89.5],[61.4,-89.5],[58.4,-90.4],[55.4,-89.5],[53.2,-91.1],[50.6,-88.7]]];
const FOLDS = [[[75.1,-121.8],[72.1,-121.8],[70.6,-123.8],[70.5,-121.3],[71.3,-118.6],[71.3,-115.6]],[[-65.8,-122.5],[-69.0,-121.2],[-72.6,-121.8],[-69.0,-121.1],[-68.9,-118.4],[-69.6,-114.9]]];
// </chaamna>

// The figure is drawn from a belly size `f`: 0 is the skinny bear of the rice GIF, GIF_F is the round
// bear of the belly GIF. The head is the same in every state; it only sinks a little into a round body.
const GIF_F = 0.5;
const key = (f, skinny, round) => lerp(skinny, round, f / GIF_F);
const BODY_CX = 0;
const BODY_HW = [BODY_THIN, BODY_ROUND].map((b) => Math.max(...b.map((p) => Math.abs(p[0]))));

function size(f) {
  const u = clamp01(f / GIF_F);
  return { f, u, hw: lerp(BODY_HW[0], BODY_HW[1], u), rise: DROP * u, arm: key(f, -32, -44), aw: 6.5 };
}

// The traced body's own two feet (same points as the rest of the outline, not a separate shape —
// see docs/model-sheet.md) read a little flat next to the GIF: `inner_path`'s erosion rounds off
// the sharpest part of each foot bump more than the belly in between. Nudge just those points
// (low and wide: near the ground, away from the centre) a few units lower, so the two feet read as
// clearly round and the belly arch between them reads clearly higher — same outline, no new shape.
const footWeight = (x, y) => clamp01((Math.abs(x) - 28) / 14) * clamp01((y + 10) / 7);

// Each point of the skinny body glides to its partner on the round body.
function bodyShape(B) {
  const k = B.hw / lerp(BODY_HW[0], BODY_HW[1], B.u);
  return BODY_THIN.map(([x, y], i) => {
    const lx = lerp(x, BODY_ROUND[i][0], B.u) * k, ly = lerp(y, BODY_ROUND[i][1], B.u);
    return [lx, ly + footWeight(lx, ly) * 4.5];
  });
}

const move = (pts, dx, dy) => pts.map(([x, y]) => [x + dx, y + dy]);

// ---------- feet and gait ----------
// The GIF bear stands on two small round feet, baked into the same traced outline as the body
// (see docs/model-sheet.md: every GIF, including mid-run, measures as a single silhouette piece
// at the feet, never two independently-moving parts) — bodyShape() already draws them, nothing
// else needs to. A second, separately-positioned foot ellipse used to be drawn over that same
// traced shape: anywhere it didn't line up exactly it read as a flat bar or a curled/bent leg
// (idle included, not just the gait), so it has been removed rather than repositioned. All the
// gait's motion instead comes from what the Jump GIF actually measures: a big whole-body bounce
// (no rotation, ever), both stub arms swinging out together at the peak, and only a small
// squash/stretch (the source art barely squashes, under 5%).
// bodyShape()'s own lowest point, after the foot nudge above, sits at y=3.0 (both thin and round:
// extract_chaamna.py aligns their ground contact so belly growth never changes where the feet touch
// down). The old FOOT ellipse's bottom (y=7, with LEG=6) was the real ground reference the rest of
// the app was tuned against; keep that same reference now that the feet come only from bodyShape().
const LEG = 2.0;
const GAIT = {
  walk: { hz: 1.3, hop: 5, sq: 0.018, out: 9, down: -3, ear: 0.3, lean: 0.07 },
  trot: { hz: 2.6, hop: 22, sq: 0.045, out: 26, down: -14, ear: 0.5, lean: 0 },
};
const bounce = (p) => (1 - Math.cos(p * TAU)) / 2;   // 0 at ground contact, 1 at the peak
const cyc01 = (p) => ((p % 1) + 1) % 1;
/** The numbers for one frame of a gait; amp eases it in so that idle -> walk -> trot has no jump. */
export function gait(kind, t, amp = 1) {
  const G = GAIT[kind], p = cyc01(t * G.hz), b = bounce(p);
  const hop = b * G.hop * amp, hopLag = bounce(cyc01(p - 1.5 / 8)) * G.hop * amp;
  // one hop is one footfall; the body rocks toward whichever foot just took the weight, so the
  // rock is half the hop's frequency — one full left-right sway spans two hops, the way a real
  // step-step cadence does. Trot's lean is 0 (the Jump GIF it's built from never tilts, see below).
  const stride = cyc01(t * G.hz / 2);
  return {
    hop, sq: Math.cos(p * TAU) * G.sq * amp,
    armOut: lerp(0, G.out, b * amp), armDown: lerp(0, G.down, b * amp),
    ear: (hop - hopLag) * G.ear, reach: b * amp,
    lean: Math.sin(stride * TAU) * G.lean * amp,
  };
}

// The ears are the points of the head outline that are high and wide: they hang from their roots.
function ears(pts, dy) {
  if (!dy) return pts;
  return pts.map(([x, y]) => {
    const w = clamp01((Math.abs(x) - 56) / 10) * clamp01((-106 - y) / 35);
    return [x, y + dy * w];
  });
}

function headShapes(puff = 0, ear = 0) {
  const out = [ears(HEAD, ear)];
  if (puff > 0) out.push(ellipse(-64, -76, 13 + puff * 5, 12 + puff * 3), ellipse(64, -76, 13 + puff * 5, 12 + puff * 3));
  return out;
}

function oval(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
}

// ---------- mouths ----------
// Measured under the nose on the GIFs. w, h: the ink opening; c: depth of a closed smile (negative: a
// frown); dy, dx: where it starts below the nose; tw, th: the tongue; me: how far the muzzle stretches.
const mouth = (o) => ({ w: 0, h: 0, c: 0, dy: 8, dx: 0, tw: 0, th: 0, me: 0, ...o });
export const MOUTH = {
  smile: mouth({ w: 19, c: 4.5, dy: 9 }),                                   // belly GIF
  sad: mouth({ w: 13, c: -3.5, dy: 12 }),
  tongue: mouth({ w: 12, h: 7, dx: 3, dy: 8, tw: 11, th: 5.5 }),            // rice and jump GIFs
  open: mouth({ w: 17, h: 18, dy: 7, tw: 10, th: 10, me: 0.18 }),         // rice GIF mid-bite: measured ~21x29, not 10x9
  oh: mouth({ w: 14, h: 22, dy: 8, tw: 8.5, th: 16, me: 0.3 }),             // clap GIF
  burp: mouth({ w: 14, h: 13, dy: 8, tw: 8, th: 6, me: 0.1 }),
  yawn: mouth({ w: 15, h: 17, dy: 8, tw: 9.5, th: 8, me: 0.2 }),
  run: { ...mouth({ me: 0.08 }), run: true },   // the Go GIF's open grin, traced whole (see below)
};
const blend = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, lerp(a[n], b[n], k)]));
// a mouth is a name, or [from, to, how far between them]
const mouthOf = (m) => (Array.isArray(m) ? blend(MOUTH[m[0]], MOUTH[m[1]], clamp01(m[2])) : MOUTH[m]);

// Traced from the Go GIF frame 0 (ink outline and tongue, relative to NOSE): a round, open grin with
// a cat-like "w" notch at the top, not the plain centred oval the first two redraws used — see
// docs/model-sheet.md ("Mouth, traced instead of guessed"). Used only for the running pose.
const MOUTH_RUN_INK = [[-9.3, 9.3], [-6.9, 13.4], [-4.2, 16.4], [-3.7, 21.1], [-0.6, 24.6], [4.1, 25.3], [8.1, 23.3], [10.7, 19.7], [10.9, 15.2], [12.5, 12.2], [14.1, 8.1], [10.3, 9.6], [5.7, 9.4], [2.2, 7.4], [-1.6, 10.1], [-5.9, 9.2]];
const MOUTH_RUN_TONGUE = [[2.8, 11.7], [-0.1, 12.9], [-0.8, 15.3], [-0.1, 18.4], [1.1, 21.1], [3.8, 21.8], [6.1, 20.0], [6.4, 17.0], [7.0, 14.5], [5.2, 13.0]];

function drawMouth(ctx, m) {
  if (m.run) {
    const at = (pts) => pts.map(([x, y]) => [NOSE[0] + x, NOSE[1] + y]);
    ctx.fillStyle = C.ink; trace(ctx, curve(at(MOUTH_RUN_INK), true), true); ctx.fill();
    ctx.fillStyle = C.mouth; trace(ctx, curve(at(MOUTH_RUN_TONGUE), true), true); ctx.fill();
    return;
  }
  const x = NOSE[0] + m.dx, y = NOSE[1] + m.dy, w = m.w / 2;
  if (m.h < 2.5) {
    line(ctx, [[x - w, y], [x - w / 2, y + m.c], [x, y + m.c * 0.15], [x + w / 2, y + m.c], [x + w, y]], 3);
    return;
  }
  oval(ctx, x, y + m.h / 2, w + 0.5, m.h / 2 + 0.5, C.ink);
  if (m.th > 1) oval(ctx, x, y + m.h - m.th / 2 - 1.6, m.tw / 2, m.th / 2, C.mouth);
}

// ---------- hands ----------
// Clapping hands of the Clap Wow GIF, left hand from the wrist up and out along the fingers; the right
// hand is the mirror image about the nose. Frames in between are made by lerp.
const HANDS = {
  shut: [[-9, -20], [-6, -33], [-1, -47], [-11, -47], [-22, -38]],
  mid: [[-11, -20], [-8, -32], [-3, -46], [-13, -47], [-24, -37]],
  open: [[-16, -21], [-11, -28], [-7, -38], [-12, -46], [-23, -42]],
};
// Hands that hold the cheeks (Smile GIF): an outer arc and the fingers along the muzzle.
const CHEEKS = [[[-44, -52], [-42, -62], [-35, -71], [-27, -76]], [[-24, -70], [-27, -62], [-30, -55], [-34, -50]]];

function hands(ctx, [a, b, k = 0]) {
  const cx = NOSE[0];
  if (a === 'cheeks') {
    for (const s of [-1, 1]) for (const st of CHEEKS) line(ctx, st.map(([x, y]) => [cx + s * x + (s < 0 ? 0 : 0), y]), 3);
    return;
  }
  const pts = HANDS[a].map((p, i) => [lerp(p[0], HANDS[b][i][0], k), lerp(p[1], HANDS[b][i][1], k)]);
  for (const s of [-1, 1]) line(ctx, pts.map(([x, y]) => [cx + s * x, y]), 3);
}

function face(ctx, { eyes = 'dot', mouth = 'tongue', t = 0, puff = 0, lift = 0, hold = null, ear = 0, look = 0 }) {
  const m = mouthOf(mouth === 'chew' ? ['smile', 'open', Math.sin(t * 13) > 0 ? 1 : 0] : mouth), out = puff * 5;
  ctx.save(); ctx.translate(0, -lift);
  for (const st of FOLDS) line(ctx, st.map(([x, y]) => [x, y + ear * clamp01((-106 - y) / 35)]), 2.6);
  ctx.translate(look, 0);   // the face turns a little the way the bear goes, like the head in the jump GIF
  ctx.fillStyle = C.tan;
  for (const b of BLUSH) { trace(ctx, b.map(([x, y]) => [x + Math.sign(x) * out, y]), true); ctx.fill(); }
  EYES.forEach(([x, y], i) => {
    const s = i ? 1 : -1;
    if (eyes === 'dot') oval(ctx, x, y, EYE_R[0], EYE_R[1], C.ink);
    else if (eyes === 'plead') {   // the same dots, grown and wet
      const q = Math.sin(t * 8) > 0 ? 0.6 : 0;
      oval(ctx, x, y - 1, EYE_R[0] + 1.4, EYE_R[1] + 3, C.ink);
      oval(ctx, x - 2.6 + q, y - 4, 3, 3.2, C.white); oval(ctx, x + 3 + q, y + 3, 1.6, 1.6, C.white);
      line(ctx, [[x - s * 5, y - 18], [x + s * 1, y - 16.5], [x + s * 7, y - 13]], 3.2);
    } else if (eyes === 'happy') line(ctx, [[x - 7, y + 2], [x, y - 4], [x + 7, y + 2]], 3.4);
    else if (eyes === 'closed') line(ctx, [[x - 7, y - 1], [x, y + 3], [x + 7, y - 1]], 3.4);
    else if (eyes === 'squeeze') line(ctx, [[x + s * 6, y - 5], [x - s * 5, y], [x + s * 6, y + 5]], 3.4);
  });
  const top = Math.min(...MUZZLE.map((p) => p[1]));
  ctx.fillStyle = C.tan; trace(ctx, curve(MUZZLE.map(([x, y]) => [x, top + (y - top) * (1 + m.me)]), true), true); ctx.fill();
  oval(ctx, NOSE[0], NOSE[1], NOSE[2], NOSE[3], C.ink);
  drawMouth(ctx, m);
  if (hold) hands(ctx, hold);
  ctx.restore();
}

const FLIPPER = [[-60, -53], [-72, -52.5], [-82, -51], [-83, -47], [-76, -41], [-62, -38]];   // left paw, lifted

// The belly pat: its paw lines at rest, half way and lifted.
const PAW = {
  rest: [[30, -37], [27, -30], [17.5, -25], [20, -19.5], [31, -18], [42, -24]],
  half: [[27, -43], [20, -42], [13, -38], [17, -31], [25, -28], [33, -28]],
  lift: [[38, -46], [31, -50], [24, -46], [24, -38], [29, -32], [37, -29]],
};
const PAT = ['rest', 'rest', 'rest', 'half', 'lift', 'lift', 'lift', 'rest', 'rest', 'rest', 'rest'];  // 70 ms each
export const PAT_EVERY = 5, PAT_LASTS = PAT.length * 0.07;

// ---------- arms ----------
// [how far out, how far down] of the flipper: the stubs of the rice GIF, the open arms of the jump GIF, arms up.
const ARM = { rest: [5, 10], out: [26, -4], up: [17, -30], hug: [2, 4] };
const armOf = (a) => (Array.isArray(a) ? [0, 1].map((i) => lerp(ARM[a[0]][i], ARM[a[1]][i], clamp01(a[2]))) : ARM[a]);

// Only the belly GIF wears shorts, so the skinny bear has none; they rise from the hem as the belly
// grows. In the GIF the blue is just a colour fill between the waistband seam and the body's own
// outline below it — the same ink line that bounds the whole body is what shows at the hem, there
// is no second outline drawn around the shorts. Built here the same way, from this frame's own
// bodyShape() points (indices WAIST_L..WAIST_R run along the body's own silhouette from one hip,
// through the feet, to the other), so the shorts deform with the body automatically — belly
// breathing, gait bounce, lean, all of it — instead of being a separately scaled, separately
// outlined shape stuck on top.
const WAIST_L = 9, WAIST_R = 38;   // BODY_THIN/BODY_ROUND indices: where the waistband meets the body, each side
function shorts(ctx, body, B) {
  const k = clamp01((B.u - 0.3) / 0.25);
  if (k <= 0) return;
  const hidden = -4;                               // near the feet: where the waistband starts out, before it grows in
  // Every hem point is pulled toward `hidden` by the same k as the waist anchors below (not just
  // the two ends): at k=0 the whole hem reads as a flat sliver at the hem height and at k=1 it is
  // the body's true contour, with the anchors always landing exactly where the waist curve starts,
  // instead of the waist curve being reveal-animated while the hem stayed at full height — the gap
  // between those two was showing as a stray wedge of blue above the waistband.
  const raw = body.slice(WAIST_L, WAIST_R + 1);
  const hem = raw.map(([x, y]) => [x, lerp(hidden, y, k)]);
  const left = hem[0], right = hem[hem.length - 1];
  const rawMid = (raw[0][1] + raw[raw.length - 1][1]) / 2 - 3;
  const mid = [(left[0] + right[0]) / 2, lerp(hidden, rawMid, k)];
  const waistCtrl = [right, mid, left];
  // Not wobbled here: the hem would then disagree with the body's own independently-wobbled ink
  // line right next to it, and the waist edge would disagree with its own seam line below (line()
  // wobbles that separately) — both would occasionally show a sliver of blue poking past a black
  // line that was supposed to cover it. A smooth fill under two already-wobbled, fairly wide
  // strokes (the body's and the seam's) reads as flush; it does not need its own jitter too.
  ctx.fillStyle = C.blue;
  trace(ctx, [...hem, ...curve(waistCtrl)], true);
  ctx.fill();
  line(ctx, waistCtrl, LW, C.ink);   // only the waistband seam gets its own ink line
}

// o.arms: 'pat' | 'swing' | 'beg' | 'hold' | 'stretch' | 'pole' | 'out' | [from, to, k] of ARM keys
function upright(ctx, o) {
  const { f, t, arms = 'pat', step = 0, bob = 0, lean = 0, puff = 0, jiggle = 0, item = null, patFrame = null } = o;
  const { hop = 0, armSwing = null, armOut = null, armDown = null, ear = 0, look = 0 } = o;
  const B = size(f);
  B.hw *= 1 + jiggle * 0.03;
  const up = B.rise - bob, S = [-1, 1];

  ctx.save(); ctx.rotate(lean); ctx.translate(0, -(LEG + hop));
  const side = (s, out, down, w = B.aw) => {
    const rx = s * (B.hw - 9), ry = B.arm - bob * 0.5;
    return limb([rx - s * 4, ry], [rx + s * (5 + out * 0.5), ry + down * 0.35], [rx + s * (5 + out), ry + down], w, w * 0.9);
  };
  // the stub arms of the jump GIF: short, as thick as they are long, round at the tip
  const stub = (s, out, down) => {
    const rx = s * (B.hw - 10), ry = B.arm - 4;
    return limb([rx, ry], [rx + s * out * 0.5, ry + down * 0.5], [rx + s * out, ry + down], 6, 6);
  };
  const nubs = [];
  // a clip can name the paw shape itself, even on a belly too small to pat by itself
  const patting = arms === 'pat' && (f >= 0.3 || (patFrame && patFrame !== 'rest'));
  const pat = patFrame ?? (patting ? PAT[Math.floor((t % PAT_EVERY) / 0.07)] ?? 'rest' : 'rest');
  if (patting && pat !== 'rest') nubs.push(curve(move(FLIPPER, 66 - B.hw + (pat === 'half' ? 4 : 0), B.arm + 44), true));
  if (arms === 'swing' || arms === 'out') {
    for (const s of S) {
      const raise = armSwing ? armSwing[s < 0 ? 0 : 1] : s * step * 7;
      nubs.push(stub(s, armOut ?? (arms === 'out' ? 19 : key(f, 15, 12)), armDown ?? (arms === 'out' ? 3 : 9) - raise));
    }
  }
  if (arms === 'stretch') for (const s of S) nubs.push(side(s, ...ARM.up));
  if (Array.isArray(arms)) for (const s of S) nubs.push(side(s, ...armOf(arms)));
  if (arms === 'pole') nubs.push(side(-1, ...ARM.rest));
  const bodyPts = bodyShape(B);
  group(ctx, [...nubs, bodyPts, ...headShapes(puff, ear).map((h) => move(h, 0, up))], C.cream, LW, 0.5);
  shorts(ctx, bodyPts, B);
  ctx.save(); ctx.translate(0, up);
  face(ctx, { t, puff, ear, look, ...o.face });
  ctx.restore();
  if (patting) {
    const k = (B.hw - 66) * 0.55, pts = move(PAW[pat], k, key(f, -10, 0));
    ctx.fillStyle = C.cream; trace(ctx, curve(pts, true), true); ctx.fill();
    line(ctx, pts, 3.2);
  }
  if (arms === 'pat' && pat === 'rest' && f > 0.3) {
    const x = 66 - B.hw, y = B.arm + 44;   // left paw tucked in: one small stroke
    line(ctx, [[x - 63, y - 48], [x - 67, y - 42], [x - 68, y - 36]], 3.2);
  }
  if (arms === 'hold') {
    const y = key(f, -44, -32), gap = 17, w = Math.max(B.aw, 6), root = Math.min(B.hw - 1, gap + 17);
    if (item) item(ctx, -8, y - 4);
    for (const s of S) {
      group(ctx, [limb([-8 + s * root, y + 6], [-8 + s * (gap + root) / 2, y + 6], [-8 + s * gap, y], w, w)], C.cream, LW, 0.5);
      if (B.hw > 36) { ctx.fillStyle = C.cream; trace(ctx, ellipse(-8 + s * (root + 1), y + 6, w + 1, w + 1.5), true); ctx.fill(); }
    }
  }
  ctx.restore();
}

// ---------- jelly ----------
// Each push sets the belly swinging; the swing overshoots a few times and dies
// away. `pushes` are [time, strength]; strength is signed: which way it goes.
function wobbleOf(t, pushes) {
  let sway = 0, squash = 0;
  for (const [at, power] of pushes) {
    const d = t - at;
    if (d <= 0 || d > 1.6) continue;
    const fade = Math.exp(-3.4 * d);
    sway += power * fade * Math.sin(15 * d);
    squash -= Math.abs(power) * fade * Math.sin(16 * d);   // pressed in first, then springs up
  }
  return { sway, squash };
}

// The scratching of the GIF, lying down: three strokes, then the belly settles.
const STROKES = [0.12, 0.47, 0.82], SCRATCH_EVERY = 2.5;
function scratching(t) {
  const c = t % SCRATCH_EVERY, pushes = [];
  for (const back of [0, 1]) for (const at of STROKES) if (t >= back * SCRATCH_EVERY) pushes.push([at - back * SCRATCH_EVERY, 1]);
  // the paw rakes across during each push and lifts on its way back
  let rake = 0, lift = 0;
  for (const at of STROKES) {
    const d = c - at + 0.06;
    if (d >= 0 && d < 0.35) {
      if (d < 0.15) rake = -1 + 2 * (d / 0.15); else { rake = 1 - 2 * ((d - 0.15) / 0.2); lift = Math.sin(((d - 0.15) / 0.2) * Math.PI); }
      return { ...wobbleOf(c, pushes), rake, lift, busy: true };
    }
  }
  return { ...wobbleOf(c, pushes), rake: -1, lift: 0, busy: false };
}

// ---------- lying on its back ----------
function lying(ctx, o) {
  const { f, sleeping, burp, eyes = 'happy', mouth = 'smile', sway = 0, squash = 0, rake = -1, lift = 0, busy = false, breath = 0, puff = 0 } = o;
  const u = f / GIF_F;
  const tilt = -0.3, k = 0.9, hx = lerp(-72, -80, u), hy = -61;
  const bx = lerp(24, 50, u), rx = lerp(44, 65, u), H = lerp(44, 112, u);

  // everything on the belly goes through this: higher parts swing further
  const jelly = ([x, y], hold = 1) => {
    const h = Math.max(0, -y) / H, q = squash * 0.13 * hold + breath * 0.055;
    return [bx + (x - bx) * (1 - q * 0.75) + sway * 12 * Math.pow(h, 1.3) * hold, y * (1 + q)];
  };
  const J = (pts, hold) => pts.map((p) => jelly(p, hold));

  const nod = -sway * 0.012, c = Math.cos(tilt + nod) * k, n = Math.sin(tilt + nod) * k;
  const tip = (pts) => pts.map(([x, y]) => { const v0 = x + 2, v1 = y + 110; return [hx + v0 * c - v1 * n, Math.min(-3.5, hy + v0 * n + v1 * c)]; });
  const belly = J(ellipse(bx, -H / 2, rx, H / 2, 0, (x, y) => [x * (y > 0 ? 1.04 : 1), y > 0 ? y * 0.95 : y]));
  const chest = J(ellipse(-26, -lerp(20, 27, u), 46, lerp(16, 25, u)), 0.5);

  // legs: the far one kicks up in the air, the near one rests
  const ex = bx + rx * 0.66, kick = squash * 5;
  const foot = (x, y, r) => ellipse(x, y, 7.5, 11, r);
  group(ctx, [J(foot(ex + 46, -62 - kick, 0.55), 0.7)], C.cream);
  group(ctx, [J(limb([ex + 6, -36], [ex + 22, -44], [ex + 36, -55 - kick], 13, 11.5), 0.7)], C.blue);

  group(ctx, [chest, belly, ...headShapes().map(tip)], C.cream);

  group(ctx, [J(foot(ex + 56, -15, 0.05), 0.7)], C.cream);
  group(ctx, [J(curve([
    [ex + lerp(8, 18, u), -H * lerp(0.85, 0.67, u)], [ex + lerp(17, 24, u), -H * lerp(0.8, 0.52, u)], [ex + 29, -34], [ex + 48, -27], [ex + 51, -8], [ex + 45, -3.5], [ex, -3.5], [ex - 22, -4],
    [ex - 7, -H * 0.32],
  ], true), 0.7)], C.blue);

  // arm and paw: a short stub resting on (and raking across) the belly, not reaching up toward the
  // head — the old py (-H*0.76, above the shoulder) is what read as a long neck/arm in owner
  // feedback; root to paw is now ~26 units at rest, in keeping with the standing arms ("short round
  // stubs, about as thick as long" — model-sheet.md), not the ~48 it was.
  const px = bx - 8 + rake * 10, py = -H * 0.22 - lift * 8;
  const [ax, ay] = jelly([px, py]), root = jelly([bx - rx * 0.62, -H * 0.34], 0.6);
  const elbow = [(root[0] + ax) / 2 - 6, (root[1] + ay) / 2 + 2];
  group(ctx, [limb(root, elbow, [ax, ay], 10, 9)], C.cream);
  ctx.fillStyle = C.cream; trace(ctx, ellipse(root[0] - 3, root[1] + 3, 12, 11), true); ctx.fill();
  if (busy) for (const i of [0, 1, 2]) line(ctx, [[ax + 14 + i * 4, ay - 9 + i * 8], [ax + 23 + i * 4, ay - 11 + i * 9]], 3.2);
  const [nx, ny] = jelly([bx + rx * 0.47, -H * lerp(0.9, 0.79, u)]);
  line(ctx, [[nx - 3.5, ny - 2], [nx, ny + 1.5], [nx + 3.5, ny - 2]], 3.4);

  ctx.save(); ctx.translate(hx, hy); ctx.rotate(tilt + nod); ctx.scale(k, k); ctx.translate(2, 110);
  face(ctx, { t: o.t, puff, lift: 12, eyes, mouth });
  ctx.restore();
}

// Between standing and lying: the standing bear tips over backwards.
const FALL = 0.3, BURP_AT = 0.35;
function tipping(ctx, f, p, mood) {
  const a = p * p * 0.95;
  ctx.save(); ctx.translate(p * p * 30, -46 * Math.sin(a)); ctx.rotate(-a);   // pivots on the seat of the shorts
  upright(ctx, { f, t: 0, arms: 'swing', step: 1 - 2 * p, face: mood });
  ctx.restore();
}

function snooze(ctx, t, breath) {
  const r = 6 + breath * 2.5;
  group(ctx, [ellipse(-77, -41 - r, r, r)], '#DDEEFF', 2.6);   // nose bubble
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.28 + i / 3) % 1;
    word(ctx, 'z', -26 + p * 30 + Math.sin(p * 9) * 5, -138 - p * 52, 17 + p * 13, Math.min(1, (1 - p) * 2.2, p * 6), 0.15);
  }
}

function burpCloud(ctx, p) {
  const x = -54 + p * 34, y = -52 - p * 88;
  group(ctx, [ellipse(x, y, 8 + p * 6, 7 + p * 5), ellipse(x + 13, y - 8, 10 + p * 7, 9 + p * 5)], C.white, 2.8);
  word(ctx, 'Ợ~', 34 + p * 6, -146 - p * 22, 30, 1 - p * 0.4, 0.1);
}

// ---------- sign ----------
export function wrapText(ctx, text, max) {
  const lines = [];
  let cur = '';
  for (const w of text.trim().split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > max) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

// Same number of lines, but of similar length: no lonely last word.
function balance(ctx, text, max) {
  let best = wrapText(ctx, text, max);
  for (let m = max - 12; m > 60; m -= 12) {
    const l = wrapText(ctx, text, m);
    if (l.length > best.length || l.some((x) => ctx.measureText(x).width > m)) break;
    best = l;
  }
  return best;
}

const measure = document.createElement('canvas').getContext('2d');

// A board on a pole: the arms are far too short to hold it over that head.
function sign(ctx, text, rise, headTop) {
  let size = 26, lines;
  for (; size >= 13; size -= 1) {   // shrink until the message fits the board
    measure.font = `600 ${size}px Mali, "Segoe UI", sans-serif`;
    lines = balance(measure, text, 226);
    if (lines.length * size * 1.3 <= 100 && lines.every((l) => measure.measureText(l).width <= 230)) break;
  }
  const w = Math.max(190, ...lines.map((l) => measure.measureText(l).width)) / 2 + 18;
  const h = Math.max(48, lines.length * size * 1.3 + 22), base = headTop - 8 + (1 - rise) * 30, cy = base - h / 2;
  const r = 8;
  group(ctx, [curve([
    [-w + r, cy - h / 2], [0, cy - h / 2 - 1], [w - r, cy - h / 2], [w, cy - h / 2 + r], [w, cy + h / 2 - r],
    [w - r, cy + h / 2], [0, cy + h / 2 + 1], [-w + r, cy + h / 2], [-w, cy + h / 2 - r], [-w, cy - h / 2 + r],
  ], true)], C.white);
  lines.forEach((l, i) => words.push({ text: l, x: 0, y: cy + (i - (lines.length - 1) / 2) * size * 1.3 + 1, size, plain: true }));
  heart(ctx, w - 3, cy - h / 2 + 2, 9);
  return base;
}

function heart(ctx, x, y, r, alpha = 1) {
  ctx.globalAlpha = alpha;
  group(ctx, [curve([[x, y + r], [x - r * 1.05, y], [x - r * 0.75, y - r * 0.8], [x, y - r * 0.35], [x + r * 0.75, y - r * 0.8], [x + r * 1.05, y]], true)], '#F58A8A', 2.8);
  ctx.globalAlpha = 1;
}

// ---------- the belly grows, then gets patted ----------
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));
// [time, growth] with growth 0 = old belly, 1 = new belly: breathes in first,
// reaches 110%, springs back to 95% and settles at 100%.
const SWELL = [[0, 0], [0.15, -0.12], [0.5, 1.1], [0.72, 0.95], [1, 1]];
export const SWELL_LASTS = 0.9, PAT_CLIP = 1.1;
function growth(u) {
  for (let i = 1; i < SWELL.length; i++) {
    const [t1, g1] = SWELL[i], [t0, g0] = SWELL[i - 1];
    if (u <= t1) return lerp(g0, g1, ease((u - t0) / (t1 - t0)));
  }
  return 1;
}
// two pats; each frame names the paw shape. The belly answers 1-2 frames after the paw lands.
const PAT_FRAMES = [[0, 'rest'], [0.12, 'half'], [0.2, 'lift'], [0.34, 'half'], [0.4, 'rest'], [0.58, 'half'], [0.66, 'lift'], [0.8, 'half'], [0.86, 'rest']];
const PAT_HITS = [0.38, 0.84], BELLY_LAG = 0.07;
function pawAt(t) {
  let name = 'rest';
  for (const [at, n] of PAT_FRAMES) if (t >= at) name = n;
  return name;
}
function bellyBounce(t) {
  let s = 0;
  for (const hit of PAT_HITS) {
    const d = t - hit - BELLY_LAG;
    if (d > 0) s += Math.exp(-7 * d) * Math.sin(24 * d);
  }
  return s * 0.07;
}

// Petted: the clap of the Clap Wow GIF (hands shut -> half -> open -> half), then the hands of the
// Smile GIF cup the cheeks while the eyes close. Every frame is a lerp between two keyframes.
const CLAP = [[0, 'shut'], [0.12, 'mid'], [0.3, 'open'], [0.46, 'mid'], [0.6, 'shut']];
function petting(t) {
  const c = t % 2.4, bob = Math.sin(t * 6);
  if (c > 1.8) {
    const k = ease((c - 1.8) / 0.12);
    return { bob: bob * 0.4, lean: 0, face: { eyes: 'happy', mouth: ['tongue', 'smile', k], hold: ['cheeks'] } };
  }
  const p = c % 0.6;
  let i = 0;
  while (i < CLAP.length - 2 && p >= CLAP[i + 1][0]) i++;
  const [t0, a] = CLAP[i], [t1, b] = CLAP[i + 1], k = ease((p - t0) / (t1 - t0));
  return { bob, lean: bob * 0.04, face: { eyes: 'dot', mouth: ['tongue', 'oh', ease(c / 0.2)], hold: [a, b, k] } };
}

// ---------- entry points ----------
// pose, fullness 0..1, t = seconds in this pose, dir = -1 left / 1 right
function pose(ctx, { pose, f, t, dir = -1, text = '', food = 'bun', from = f }) {
  const hungry = f < 0.3;
  f = clamp01(f) * GIF_F;   // from fullness to belly size
  const mood = hungry ? { eyes: 'dot', mouth: 'sad' } : { eyes: 'dot', mouth: 'tongue' };   // plain dot eyes like every GIF
  const w = { f, t };
  // the GIF looks left; to look right the whole bear is mirrored
  const facing = (draw) => {
    ctx.save(); if (dir > 0) ctx.scale(-1, 1); draw(); ctx.restore();
    if (dir > 0) for (const o of words) { o.x = -o.x; o.rot = -o.rot; }   // moved to the other side, still readable
  };
  // squash and stretch about the feet; area stays about the same
  const squashed = (q, draw) => { ctx.save(); ctx.scale(1 + q, 1 - q * 0.8); draw(); ctx.restore(); };
  switch (pose) {
    case 'swell': {
      const u = clamp01(t / SWELL_LASTS), g = growth(u);
      const to = clamp01(f / GIF_F), start = Math.min(clamp01(from), to - 0.06);   // a full bear still gets a little puff
      const fs = (to + (start - to) * (1 - g)) * GIF_F;
      const q = g > 1 ? (g - 1) * 0.5 : g < 0 ? g * 0.4 : 0;
      const settle = u >= 0.8;   // hands let go of the food and drop to the belly
      return facing(() => squashed(q, () => upright(ctx, {
        f: fs, t, bob: Math.sin(clamp01(u / 0.5) * Math.PI) * 2, puff: 0.75 * (1 - ease(u / 0.5)),
        arms: settle ? 'pat' : 'hold', patFrame: 'rest',
        face: { eyes: 'happy', mouth: u < 0.25 ? 'chew' : 'smile' },
      })));
    }
    case 'pat': {
      const q = bellyBounce(t), lift = pawAt(t) === 'lift';
      return facing(() => squashed(q, () => upright(ctx, {
        ...w, lean: lift ? -0.02 : 0, bob: lift ? 1 : 0, jiggle: q * 4, arms: 'pat', patFrame: pawAt(t),
        face: { eyes: 'happy', mouth: 'smile' },
      })));
    }
    case 'walk': {   // a calm version of the Jump GIF's bounce: feet untouched, a gentle hop, a side-to-side rock
      const g = gait('walk', t, ease(clamp01(t / 0.2)));
      return facing(() => squashed(g.sq, () => upright(ctx, { ...w, hop: g.hop, lean: g.lean, armOut: g.armOut, armDown: g.armDown, ear: g.ear, jiggle: g.reach * 2 * f, look: -3, arms: 'out', face: mood })));
    }
    case 'trot': {   // the Jump GIF's bounce at full size and speed: big hop, arms flung out together at the peak
      const g = gait('trot', t, ease(clamp01(t / 0.25)));
      return facing(() => squashed(g.sq, () => upright(ctx, { ...w, hop: g.hop, armOut: g.armOut, armDown: g.armDown, ear: g.ear, jiggle: g.reach * 6 * f, look: -4, arms: 'out', face: { eyes: 'dot', mouth: 'run' } })));
    }
    case 'chew': {
      const k = Math.sin(t * 13);
      return facing(() => upright(ctx, {
        ...w, bob: k, puff: 0.75 + k * 0.25, jiggle: k * f, arms: 'hold', face: { eyes: 'happy', mouth: 'chew' },
        item: t < 1 ? (c, x, y) => { c.save(); c.translate(x, y); c.scale(0.95 - t * 0.5, 0.95 - t * 0.5); foodShape(c, food); c.restore(); } : null,
      }));
    }
    case 'lie': {   // tips over backwards, lands, and the belly catches up
      if (t < FALL) return facing(() => tipping(ctx, f, t / FALL, mood));
      return facing(() => lying(ctx, { f, t, ...wobbleOf(t, [[FALL, 1.7]]), eyes: 'squeeze' }));
    }
    case 'scratch': return facing(() => lying(ctx, { f, t, ...scratching(t) }));
    case 'burp': return facing(() => {
      const fill = clamp01(t / BURP_AT), out = t - BURP_AT, wob = wobbleOf(t, [[BURP_AT, 2.3]]);
      lying(ctx, {
        f, t, ...(out < 0 ? { sway: -0.5 * fill, squash: 0.9 * fill } : wob), puff: out < 0 ? fill : 0,
        eyes: 'squeeze', mouth: out > 0 && out < 0.75 ? 'burp' : 'smile',
      });
      if (out > 0) burpCloud(ctx, clamp01(out / 1));
    });
    case 'sleep': return facing(() => {
      const breath = Math.sin(t * 1.5);
      lying(ctx, { f, t, breath, eyes: 'closed' });
      snooze(ctx, t, breath);
    });
    case 'wake': return facing(() => {   // rolls up again, then stretches
      if (t < FALL) return tipping(ctx, f, 1 - t / FALL, { eyes: 'squeeze', mouth: 'smile' });
      const k = clamp01((t - FALL) / (1.8 - FALL));
      upright(ctx, { ...w, bob: Math.sin(k * Math.PI) * 5, arms: ['rest', 'up', ease(Math.min(1, k * 3))], face: { eyes: 'squeeze', mouth: ['smile', 'yawn', ease(Math.min(1, k * 3))] } });
    });
    case 'sign': {
      const B = size(f), top = -181 - LEG + B.rise, bob = Math.sin(t * 4) > 0 ? 1 : 0, rise = clamp01(t / 0.35);
      const x = Math.min(104, Math.max(B.hw + 10, 60 + B.hw * 0.45));
      facing(() => {
        line(ctx, [[x, -14], [x + 1, -100], [x, top - 6 + (1 - rise) * 30]], 11);
        line(ctx, [[x, -14], [x + 1, -100], [x, top - 6 + (1 - rise) * 30]], 4, '#DDAE72');
        upright(ctx, { ...w, bob, arms: 'pole', face: hungry ? { eyes: 'dot', mouth: 'sad' } : { eyes: 'dot', mouth: 'smile' } });
        const y = B.arm - 3;
        group(ctx, [limb([BODY_CX + B.hw - 5, y + 2], [(B.hw + x) / 2, y], [x + 2, y - 1], B.aw, B.aw)], C.cream);
        ctx.fillStyle = C.cream; trace(ctx, ellipse(BODY_CX + B.hw - 8, y + 2, B.aw + 2, B.aw + 1), true); ctx.fill();
      });
      return sign(ctx, text, rise, top);
    }
    case 'pet': {
      facing(() => upright(ctx, { ...w, ...petting(t), arms: 'pat' }));
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.6 + i / 3) % 1;
        if (p > 0.08 && p < 0.92) heart(ctx, (i - 1) * 46 + Math.sin(p * 8 + i) * 6, -196 - LEG + size(f).rise - p * 36, 8 + p * 3);
      }
      return;
    }
    default: {
      facing(() => upright(ctx, { ...w, bob: hungry && Math.sin(t * 2.2) > 0 ? 1 : 0, arms: hungry ? 'beg' : 'pat', face: mood }));
      if (hungry && t % 7 > 4.6) {
        const p = (t % 7 - 4.6) / 2.4;
        word(ctx, 'ọt ọt…', 78 + Math.sin(t * 16) * 1.5, -50 - p * 8, 19, Math.min(1, (1 - p) * 3), 0.08);
      }
    }
  }
}

// ---------- pixels ----------
// Everything is drawn on the GIF's pixel grid with hard edges and flat colours.
const grid = document.createElement('canvas');
const g = grid.getContext('2d', { willReadFrequently: true });
const FLAT = [
  C.cream, C.ink, C.blue, C.blueDark, C.tan, C.white, C.mouth, '#DDEEFF', '#F58A8A', '#A9C9DC', '#F07C7C', '#9CCB86',
  '#F5BE55', '#C98A4B', '#DDAE72', '#6E4630', '#F7A072', '#DDB892',
].map((h) => { const n = parseInt(h.slice(1), 16); return (255 << 24 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16) >>> 0; });
const isFlat = new Set(FLAT);

function pixels(w, h, ox, oy, draw) {
  if (grid.width !== w || grid.height !== h) { grid.width = w; grid.height = h; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.translate(ox, oy);
  words = [];
  draw(g);
  const img = g.getImageData(0, 0, w, h), px = new Uint32Array(img.data.buffer), src = px.slice();
  let near = FLAT[1];
  const beside = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1, -2, 2, -2 * w, 2 * w];
  for (let i = 0; i < px.length; i++) {
    const v = px[i];
    if (v === 0 || isFlat.has(v)) continue;
    if (v >>> 24 < 128) { px[i] = 0; continue; }
    // a blend along an edge becomes the closest colour that is really next to it
    let best = 1e9;
    for (const step of beside) {
      const c = src[i + step];
      if (!isFlat.has(c)) continue;
      const r = (v & 255) - (c & 255), gg = (v >> 8 & 255) - (c >> 8 & 255), b = (v >> 16 & 255) - (c >> 16 & 255);
      const d = r * r + gg * gg + b * b;
      if (d < best) { best = d; near = c; }
    }
    px[i] = near;
  }
  g.putImageData(img, 0, 0);
}

export const BEAR = { w: 344, h: 350, ground: 340 };

/** Paints onto `ctx`, whose transform puts one unit = one GIF pixel at the bear's feet. */
export function drawBear(ctx, o) {
  const clip = o.pose === 'clip' ? o.clip : o.pose === 'sleep' && !o.drawn ? 'zzz' : null;
  if (clip && drawClip(ctx, clip, o.t, o.clipFrame)) return;
  if (o.pose === 'clip') o = { ...o, pose: 'idle' };   // the sheet is still loading
  seed = (o.frame || 0) % 3; shapeNo = 0;
  // only the sign and the hearts need the full height; the rest is cheaper without it
  const above = o.pose === 'sign' || o.pose === 'pet' ? BEAR.ground : 240;
  pixels(BEAR.w, above + BEAR.h - BEAR.ground, BEAR.w / 2, above, (c) => pose(c, o));
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(grid, -BEAR.w / 2, -above);
  for (const w of words) write(ctx, w);
}

export const FOODS = ['bun', 'fish', 'strawberry', 'honey', 'cookie', 'sushi', 'boba'];

// Food is about 40 units wide and rests on the origin.
export function drawFood(ctx, kind) {
  seed = 0; shapeNo = 50;
  pixels(64, 64, 32, 39, (c) => foodShape(c, kind));
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(grid, -32, -57);
}

function foodShape(ctx, kind) {
  ctx.save();
  const lw = 3.4;
  switch (kind) {
    case 'bun':
      group(ctx, [ellipse(0, 1, 20, 16, 0, (x, y) => [x, y > 0 ? y * 0.8 : y])], C.white, lw);
      line(ctx, [[-7, -6], [0, -11], [7, -6]], 2.6); line(ctx, [[0, -11], [0, -4]], 2.6);
      break;
    case 'fish':
      group(ctx, [curve([[12, 0], [24, -10], [22, 0], [24, 10]], true), ellipse(-3, 0, 18, 11)], '#A9C9DC', lw);
      dab(ctx, -13, -2, 2.4, 2.4, C.ink); line(ctx, [[-5, -6], [-3, 0], [-5, 6]], 2.4);
      break;
    case 'strawberry':
      group(ctx, [curve([[0, 17], [-14, 3], [-13, -9], [0, -10], [13, -9], [14, 3]], true)], '#F07C7C', lw);
      group(ctx, [curve([[-11, -11], [-4, -8], [0, -4], [4, -8], [11, -11], [0, -16]], true)], '#9CCB86', 2.4);
      for (const [x, y] of [[-6, 0], [5, 1], [0, 8]]) dab(ctx, x, y, 1.5, 2, C.white);
      break;
    case 'honey':
      group(ctx, [ellipse(0, 3, 17, 14)], '#F5BE55', lw);
      group(ctx, [ellipse(0, -11, 13, 4)], '#C98A4B', 2.8);
      dab(ctx, 0, 4, 9, 6, C.white); line(ctx, [[-4, 4], [0, 6], [4, 3]], 2.2, '#C98A4B');
      break;
    case 'cookie':
      group(ctx, [ellipse(0, 0, 17, 16)], '#DDAE72', lw);
      for (const [x, y] of [[-6, -5], [5, -7], [7, 4], [-3, 6], [-10, 3]]) dab(ctx, x, y, 2.5, 2.3, '#6E4630');
      break;
    case 'sushi':
      group(ctx, [ellipse(0, 7, 19, 9)], C.white, lw);
      group(ctx, [curve([[-21, 2], [-14, -10], [6, -12], [21, -3], [18, 4], [0, 1]], true)], '#F7A072', lw);
      line(ctx, [[-8, -8], [-5, -2]], 2.4, C.white); line(ctx, [[4, -9], [7, -3]], 2.4, C.white);
      break;
    case 'boba':
      line(ctx, [[3, -14], [7, -25]], 4.4, C.ink);
      group(ctx, [curve([[-13, -12], [13, -12], [10, 16], [-10, 16]], true)], '#DDB892', lw);
      for (const [x, y] of [[-5, 11], [1, 12], [6, 9], [-2, 6]]) dab(ctx, x, y, 2.6, 2.6, C.ink);
      break;
  }
  ctx.restore();
}
