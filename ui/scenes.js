// The scenes of the Chaamna GIFs, as sprite sheets in ui/scenes/ (see tools/build_scenes.py).
// Sheets are loaded when a scene is wanted and only the latest few are kept, so a screen
// never holds all of them decoded at once.
import { CLIPS } from './scenes.data.js';

export { CLIPS };
export const clipById = (id) => CLIPS.find((c) => c.id === id);

const KEEP = 3;
const sheets = new Map();   // id -> { img, ready }

export function loadClip(id) {
  let s = sheets.get(id);
  if (s) { sheets.delete(id); sheets.set(id, s); return s.done; }   // most recently used goes last
  const img = new Image();
  s = { img, ready: false };
  s.done = new Promise((ok) => {
    img.onload = async () => { try { await img.decode(); } catch {} s.ready = true; ok(true); };
    img.onerror = () => ok(false);
  });
  img.src = new URL(`./scenes/${id}.png`, import.meta.url).href;
  sheets.set(id, s);
  while (sheets.size > KEEP) sheets.delete(sheets.keys().next().value);
  return s.done;
}

export function clipFrame(c, t) {
  if (c.n < 2) return 0;
  const total = c.durs.reduce((a, b) => a + b, 0);
  let ms = (t * 1000) % total;
  for (let i = 0; i < c.n; i++) { if (ms < c.durs[i]) return i; ms -= c.durs[i]; }
  return c.n - 1;
}

/** Draws scene `id` `t` seconds in, feet centred on the origin. False while the sheet is still loading. */
export function drawClip(ctx, id, t, frame = null) {
  const c = clipById(id);
  if (!c) return false;
  loadClip(id);
  const s = sheets.get(id);
  if (!s || !s.ready) return false;
  const i = frame ?? clipFrame(c, t);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  let breath = 0;
  if (c.n < 2) breath = Math.sin(t * 2.4) * 0.012;   // a still picture still breathes a little
  ctx.scale(1 - breath * 0.5, 1 + breath);
  ctx.drawImage(s.img, (i % c.cols) * c.w, Math.floor(i / c.cols) * c.h, c.w, c.h, -c.w / 2, -c.h, c.w, c.h);
  ctx.restore();
  return true;
}
