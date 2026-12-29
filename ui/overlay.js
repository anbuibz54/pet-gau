// Draws the scene sent by the Rust side. One page per screen; scene positions
// are physical pixels and are turned into this screen's own CSS pixels here.
import { BEAR, PAT_EVERY, PAT_LASTS, drawBear, drawFood } from './bear.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

// Frames per second for each pose: hand-drawn animation needs few.
const FPS = { idle: 3, walk: 11, trot: 20, chew: 14, swell: 24, pat: 24, lie: 20, scratch: 16, burp: 16, sleep: 10, wake: 14, sign: 6, pet: 12, clip: 30 };
const W = BEAR.w, H = BEAR.h, GROUND = BEAR.ground;

const bear = document.getElementById('bear');
const ctx = bear.getContext('2d');
const foods = new Map();
let mon, size, scene, since = 0, painted = 0, frame = 0, timer = 0, dpr = 0;

const css = (x, y) => [(x - mon.x) / mon.scale, (y - mon.y) / mon.scale];

function fit() {
  if (dpr === devicePixelRatio) return;
  dpr = devicePixelRatio;
  bear.width = Math.ceil(W * size * dpr); bear.height = Math.ceil(H * size * dpr);
  bear.style.width = `${bear.width / dpr}px`; bear.style.height = `${bear.height / dpr}px`;
}

function onThisScreen() {
  const [x, y] = css(scene.x, scene.y), r = (W / 2) * size;
  return x > -r && x < mon.w / mon.scale + r && y > 0 && y < mon.h / mon.scale + H * size;
}

function paint() {
  clearTimeout(timer);
  const seen = onThisScreen();
  bear.style.display = seen ? '' : 'none';
  if (!seen) return;
  fit();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bear.width, bear.height);
  ctx.setTransform(size * dpr, 0, 0, size * dpr, (W / 2) * size * dpr, GROUND * size * dpr);
  const fps = FPS[scene.pose] ?? 8, t = (performance.now() - since) / 1000;
  painted = performance.now();
  const calm = scene.pose === 'idle' || scene.pose === 'sleep';
  drawBear(ctx, {
    pose: scene.pose, f: scene.fullness, from: scene.from, t, dir: scene.dir,
    text: scene.text, food: scene.food, clip: scene.clip, frame: calm ? 0 : Math.floor(++frame / Math.max(1, fps / 4)),
  });
  if (scene.paused) return;
  let wait = 1000 / fps;
  if (scene.pose === 'idle' && scene.fullness >= 0.6) {   // still between two belly pats, like the GIF
    const p = t % PAT_EVERY;
    wait = p < PAT_LASTS ? 70 : (PAT_EVERY - p) * 1000 + 5;
  }
  timer = setTimeout(paint, wait);
}

function place() {
  const [x, y] = css(scene.x, scene.y);
  // whole physical pixels keep the outline crisp
  const snap = (v) => Math.round(v * mon.scale) / mon.scale;
  bear.style.transform = `translate(${snap(x - (W / 2) * size)}px, ${snap(y - GROUND * size)}px)`;
  const now = new Set(scene.foods.map((f) => f.id));
  for (const [id, el] of foods) if (!now.has(id)) { el.remove(); foods.delete(id); }
  for (const f of scene.foods) if (!foods.has(f.id)) {
    const c = document.createElement('canvas'), w = 64 * size, [fx, fy] = css(f.x, f.y);
    c.className = 'food';
    c.width = c.height = Math.ceil(w * devicePixelRatio);
    c.style.cssText = `width:${w}px;height:${w}px;left:${snap(fx - w / 2)}px;top:${snap(fy - w * 0.92)}px`;
    const k = c.getContext('2d');
    k.scale(size * devicePixelRatio, size * devicePixelRatio); k.translate(32, 57);
    drawFood(k, f.kind, false, f.id);
    foods.set(f.id, c); document.body.append(c);
  }
}

function show(next) {
  const fresh = !scene || next.turn !== scene.turn || next.paused !== scene.paused;
  if (!scene || next.turn !== scene.turn) since = performance.now();
  const grew = scene && next.fullness !== scene.fullness && performance.now() - painted > 90;
  const hiddenNow = bear.style.display === 'none';
  scene = next;
  place();
  if (fresh || hiddenNow || (grew && !next.paused)) paint();
}

await document.fonts.load('600 20px Mali', 'aạơz');
let early = null;
await listen('scene', (e) => { if (mon) show(e.payload); else early = e.payload; });
const start = await invoke('init');
({ monitor: mon, size } = start);
show(early ?? start.scene);
