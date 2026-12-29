// Draws the bear and its food. The figure is built on measurements of
// reference/bear.gif (frame 0): x is counted from its middle, y from the ground
// upwards as negative numbers, one unit is one pixel of the GIF. Only the body
// and shorts change with fullness; head and face are the GIF's in every state.

export const C = {
  cream: '#FFF3D1', ink: '#000000', blue: '#9BC2EF', blueDark: '#6F9FD6',
  tan: '#D7C79A', white: '#FFFFFF', mouth: '#C9705F',
};
const LW = 4.4;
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
function group(ctx, shapes, fill, lw = LW) {
  const w = shapes.map((s) => wobble(s, true, lw < 3 ? 0.6 : 1.7));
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

// ---------- the GIF's figure ----------
const SKULL = [
  [-66, -53], [-74, -61], [-78.5, -74], [-80, -86], [-78, -98], [-74.5, -110], [-71, -122], [-67, -138], [-61, -149],
  [-54, -155], [-46, -161], [-39, -166], [-26, -172], [-8, -176], [12, -177], [32, -173], [42, -166], [51, -159.5], [58, -153], [65, -144],
  [71, -130], [73, -116], [76, -108], [76.5, -98], [77, -86], [75, -74], [72, -66], [64, -58], [57, -52],
  [38, -43], [0, -38], [-42, -43],
];
const EAR_L = [[-57, -144], [-64, -149], [-74, -147], [-80, -140], [-84, -133], [-86.5, -127], [-82, -122.5], [-71, -121], [-58, -129]];
const EAR_R = [[62, -145], [73, -149], [80, -145], [85, -137], [88, -129], [87, -122], [81, -119], [72, -119], [58, -128]];
const BODY = [
  [-62, -58], [-69.5, -49], [-69.5, -38], [-66, -28], [-59, -19], [-48, -12], [0, -9], [46, -13],
  [56, -24], [60.5, -34], [61.5, -44], [58, -51], [50, -58],
];
const BODY_CX = -4;
// Shorts at both ends, same points: waist left to right, right leg, crotch, left leg.
const SHORTS = {
  thin: [[-43, -47], [-22, -42], [0, -41], [20, -43], [41, -48], [46, -31], [50, -16], [46, -12], [10, -12], [4, -22], [-7, -22], [-13, -12], [-49, -12], [-53, -16], [-49, -31]],
  gif: [[-50, -16], [-20, -15], [8, -16], [30, -19], [57, -25], [53, -17], [41, -10], [35, -4], [25, -4], [21, -10.5], [-28, -10.5], [-32, -7], [-37, -4], [-47, -4], [-48, -10]],
};
// The figure is drawn from a belly size `f`: 0 is skinny, GIF_F is the bear in
// the GIF. That is as round as it gets, so a full bear looks exactly like it.
const GIF_F = 0.5;
const key = (f, skinny, gif) => lerp(skinny, gif, f / GIF_F);

function size(f) {
  return {
    f, hw: key(f, 26, 66), top: key(f, -84, -58), bottom: key(f, -34, -9),
    rise: key(f, -29, 0),        // the head sits higher on a thin body
    arm: key(f, -55, -44), aw: key(f, 5.5, 7),
  };
}

function bodyShape(B) {
  const k = B.hw / 66;
  return curve(BODY.map(([x, y]) => [BODY_CX * (1 - B.f * 0.4) + (x - BODY_CX) * k, lerp(B.top, B.bottom, (y + 58) / 49)]), true);
}

const move = (pts, dx, dy) => pts.map(([x, y]) => [x + dx, y + dy]);

function headShapes(puff = 0) {
  const out = [curve(SKULL, true), curve(EAR_L, true), curve(EAR_R, true)];
  if (puff > 0) out.push(ellipse(-68, -68, 17 + puff * 5, 17 + puff * 3), ellipse(62, -67, 17 + puff * 5, 17 + puff * 3));
  return out;
}

function oval(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
}

function face(ctx, { eyes = 'dot', mouth = 'smile', t = 0, puff = 0, ticks = 2, lift = 0 }) {
  ctx.save(); ctx.translate(0, -lift);
  const out = puff * 5;
  line(ctx, [[-63 - out, -75], [-59 - out, -77], [-56 - out, -74.5], [-52 - out, -76.5]], 5.4, C.tan);
  line(ctx, [[36 + out, -73.5], [40 + out, -76.5], [43 + out, -73.5], [48 + out, -77]], 5.4, C.tan);
  for (const [x, s] of [[-45, -1], [25.5, 1]]) {
    const y = -89;
    if (eyes === 'dot') oval(ctx, x, y, 6.6, 5.4, C.ink);
    else if (eyes === 'plead') {   // the same dots, grown and wet
      const q = Math.sin(t * 8) > 0 ? 0.6 : 0;
      oval(ctx, x, y - 1, 8.4, 8.8, C.ink);
      oval(ctx, x - 2.6 + q, y - 4, 3, 3.2, C.white); oval(ctx, x + 3 + q, y + 3, 1.6, 1.6, C.white);
      line(ctx, [[x - s * 5, y - 18], [x + s * 1, y - 16.5], [x + s * 7, y - 13]], 3.2);
    } else if (eyes === 'happy') line(ctx, [[x - 7, y + 2], [x, y - 4], [x + 7, y + 2]], 4);
    else if (eyes === 'closed') line(ctx, [[x - 7, y - 1], [x, y + 3], [x + 7, y - 1]], 4);
    else if (eyes === 'squeeze') line(ctx, [[x + s * 6, y - 5], [x - s * 5, y], [x + s * 6, y + 5]], 4);
  }
  ctx.restore();
  if (ticks) {   // short strokes where the ears join
    line(ctx, [[-61.5, -150], [-62.5, -144]], 4); line(ctx, [[64, -149], [71, -151]], 4);
    if (ticks > 1) line(ctx, [[-73, -117], [-67, -123]], 4);
    line(ctx, [[66, -118.5], [74, -117.5]], 4);
  }
  ctx.save(); ctx.translate(0, -lift);
  oval(ctx, -11, mouth === 'yawn' ? -61 : -64, 16, mouth === 'yawn' ? 16 : 13.5, C.tan);
  oval(ctx, -15.2, -69, 6, 4.6, C.ink);
  const at = (x, y) => [x, y];
  if (mouth === 'smile') line(ctx, [at(-17, -60.5), at(-13, -57.5), at(-9, -59.3), at(-5, -58.7), at(-1, -61), at(0, -64)], 3.8);
  else if (mouth === 'sad') line(ctx, [at(-16, -56), at(-11, -60), at(-5, -58), at(-2, -55)], 3.6);
  else if (mouth === 'open') { oval(ctx, -9, -59, 5.5, 4.8, C.ink); oval(ctx, -9, -57.5, 3, 2.2, C.mouth); }
  else if (mouth === 'burp') { oval(ctx, -9, -58, 7, 6.4, C.ink); oval(ctx, -9, -56, 4, 3.2, C.mouth); }
  else if (mouth === 'yawn') { oval(ctx, -10, -56, 8, 8.5, C.ink); oval(ctx, -10, -53, 5, 4.4, C.mouth); }
  else if (mouth === 'chew') {
    const k = Math.sin(t * 13) > 0 ? 1.6 : -0.6;
    line(ctx, [at(-16, -59 + k), at(-10, -58 - k), at(-3, -60 + k)], 3.6);
  }
  ctx.restore();
}

const FLIPPER = [[-60, -53], [-72, -52.5], [-82, -51], [-83, -47], [-76, -41], [-62, -38]];   // left paw, lifted

// The belly pat of the GIF: its paw lines at rest, half way and lifted.
const PAW = {
  rest: [[30, -37], [27, -30], [17.5, -25], [20, -19.5], [31, -18], [42, -24]],
  half: [[27, -43], [20, -42], [13, -38], [17, -31], [25, -28], [33, -28]],
  lift: [[38, -46], [31, -50], [24, -46], [24, -38], [29, -32], [37, -29]],
};
const PAT = ['rest', 'rest', 'rest', 'half', 'lift', 'lift', 'lift', 'rest', 'rest', 'rest', 'rest'];  // 70 ms each
export const PAT_EVERY = 5, PAT_LASTS = PAT.length * 0.07;

function shorts(ctx, B, step) {
  const { thin, gif } = SHORTS;
  const pts = gif.map((g, i) => [0, 1].map((j) => key(B.f, thin[i][j], g[j])));
  const lift = key(B.f, 5, 4);
  pts.forEach((p, i) => {
    if (i >= 6 && i <= 8) p[1] -= Math.max(0, step) * lift;
    if (i >= 11 && i <= 13) p[1] -= Math.max(0, -step) * lift;
  });
  group(ctx, [curve(pts, true)], C.blue);
  if (B.f < 0.22) {
    line(ctx, [[-2, -38], [-5, -30]], 2.6, C.white); line(ctx, [[1, -38], [4, -28]], 2.6, C.white);
  }
}

// o.arms: 'pat' | 'swing' | 'beg' | 'hold' | 'stretch' | 'pole'
function upright(ctx, o) {
  const { f, t, arms = 'pat', step = 0, bob = 0, lean = 0, puff = 0, jiggle = 0, item = null, patFrame = null } = o;
  const B = size(f);
  B.hw *= 1 + jiggle * 0.03;
  const up = B.rise - bob, cx = BODY_CX * (1 - f * 0.4), S = [-1, 1];

  ctx.save(); ctx.rotate(lean);
  // thin legs show under shorts that are too big; later they disappear into them
  if (f < 0.18) {
    const h = lerp(1, 0, f / 0.35);
    for (const [s, x] of [[-1, -30], [1, 27]]) {
      const l = Math.max(0, s * step) * 5;
      group(ctx, [limb([x, -24], [x, -14], [x, -5 - l + (1 - h) * -6], 5, 5), ellipse(x - 2, -4.5 - l - (1 - h) * 3, 8.5, 4)], C.cream);
    }
  }
  if (f < 0.3) group(ctx, [curve([[-43, -47], [-20, -54], [0, -55], [20, -54], [41, -48], [0, -38]], true)], C.blueDark);

  const side = (s, out, down, w = B.aw) => {
    const rx = cx + s * (B.hw - 6), ry = B.arm - bob * 0.5;
    return limb([rx - s * 4, ry], [rx + s * (6 + out * 0.5), ry + down * 0.35], [rx + s * (6 + out), ry + down], w, w * 0.9);
  };
  const nubs = [];
  // a clip can name the paw shape itself, even on a belly too small to pat by itself
  const patting = arms === 'pat' && (f >= 0.3 || (patFrame && patFrame !== 'rest'));
  const pat = patFrame ?? (patting ? PAT[Math.floor((t % PAT_EVERY) / 0.07)] ?? 'rest' : 'rest');
  if (patting && pat !== 'rest') nubs.push(curve(move(FLIPPER, 66 - B.hw + (pat === 'half' ? 4 : 0), B.arm + 44), true));
  if (arms === 'pat' && !patting) nubs.push(side(-1, 4, 9), side(1, 4, 9));
  if (arms === 'swing') for (const s of S) nubs.push(side(s, key(f, 12, 7), 6 - s * step * 8));
  if (arms === 'stretch') for (const s of S) nubs.push(side(s, key(f, 32, 16), key(f, -9, -14)));
  if (arms === 'pole') nubs.push(side(-1, 4, 9));
  group(ctx, [...nubs, bodyShape(B), ...headShapes(puff).map((h) => move(h, 0, up))], C.cream);
  shorts(ctx, B, step);
  ctx.save(); ctx.translate(0, up); face(ctx, { t, puff, ...o.face }); ctx.restore();
  if (patting) {
    const k = (B.hw - 66) * 0.55, pts = move(PAW[pat], k, key(f, -10, 0));
    ctx.fillStyle = C.cream; trace(ctx, curve(pts, true), true); ctx.fill();
    line(ctx, pts, 4.2);
  }
  if (arms === 'pat' && pat === 'rest' && f > 0.3) {
    const x = 66 - B.hw, y = B.arm + 44;   // left paw tucked in: one small stroke
    line(ctx, [[x - 63, y - 48], [x - 67, y - 42], [x - 68, y - 36]], 4);
  }
  if (arms === 'beg' || arms === 'hold') {
    const y = arms === 'beg' ? -55 + (Math.sin(t * 5) > 0 ? 1 : 0) : key(f, -56, -36), gap = arms === 'beg' ? 6 : 17;
    const w = Math.max(B.aw, 6), root = Math.min(B.hw - 1, gap + 17);
    if (item) item(ctx, -8, y - 4);
    for (const s of S) {
      group(ctx, [limb([-8 + s * root, y + 6], [-8 + s * (gap + root) / 2, y + 6], [-8 + s * gap, y], w, w)], C.cream);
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

  // arm and paw
  const px = bx - 17 + rake * 12, py = -H * 0.76 - lift * 7;
  const [ax, ay] = jelly([px, py]), root = jelly([bx - rx * 0.62, -H * 0.34], 0.6);
  const elbow = [(root[0] + ax) / 2 - 9, (root[1] + ay) / 2 - 5];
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

// ---------- entry points ----------
// pose, fullness 0..1, t = seconds in this pose, dir = -1 left / 1 right
function pose(ctx, { pose, f, t, dir = -1, text = '', food = 'bun', from = f }) {
  const hungry = f < 0.3;
  f = clamp01(f) * GIF_F;   // from fullness to belly size
  const mood = hungry ? { eyes: 'plead', mouth: 'sad' } : { eyes: 'dot', mouth: 'smile' };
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
    case 'walk': {   // slow shuffle; a side-to-side waddle when round
      const s = Math.sin(t * lerp(5, 6.5, f));
      return facing(() => upright(ctx, { ...w, step: s, bob: Math.abs(s) * 1.5, lean: s * lerp(0.025, 0.06, f), arms: 'swing', face: mood }));
    }
    case 'trot': {
      const s = Math.sin(t * 15);
      return facing(() => upright(ctx, { ...w, step: s, bob: Math.abs(s) * 5, lean: -0.05 + s * 0.02, jiggle: s * f, arms: 'swing', face: { eyes: hungry ? 'plead' : 'dot', mouth: 'open' } }));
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
      upright(ctx, { ...w, bob: Math.sin(k * Math.PI) * 5, arms: 'stretch', face: { eyes: 'squeeze', mouth: 'yawn' } });
    });
    case 'sign': {
      const B = size(f), top = -181 + B.rise, bob = Math.sin(t * 4) > 0 ? 1 : 0, rise = clamp01(t / 0.35);
      const x = Math.min(104, Math.max(B.hw + 10, 60 + B.hw * 0.45));
      facing(() => {
        line(ctx, [[x, -14], [x + 1, -100], [x, top - 6 + (1 - rise) * 30]], 11);
        line(ctx, [[x, -14], [x + 1, -100], [x, top - 6 + (1 - rise) * 30]], 4, '#DDAE72');
        upright(ctx, { ...w, bob, arms: 'pole', face: hungry ? { eyes: 'plead', mouth: 'smile' } : { eyes: 'dot', mouth: 'smile' } });
        const y = B.arm - 3;
        group(ctx, [limb([BODY_CX + B.hw - 5, y + 2], [(B.hw + x) / 2, y], [x + 2, y - 1], B.aw, B.aw)], C.cream);
        ctx.fillStyle = C.cream; trace(ctx, ellipse(BODY_CX + B.hw - 8, y + 2, B.aw + 2, B.aw + 1), true); ctx.fill();
      });
      return sign(ctx, text, rise, top);
    }
    case 'pet': {
      facing(() => upright(ctx, { ...w, bob: Math.sin(t * 6), lean: Math.sin(t * 6) * 0.04, arms: hungry ? 'beg' : 'pat', face: { eyes: 'happy', mouth: 'smile' } }));
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.6 + i / 3) % 1;
        if (p > 0.08 && p < 0.92) heart(ctx, (i - 1) * 46 + Math.sin(p * 8 + i) * 6, -196 + size(f).rise - p * 36, 8 + p * 3);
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
