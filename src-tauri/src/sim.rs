//! The bear's life. No windows, no OS calls: give it time and a pointer
//! position, read back a scene. All positions are physical screen pixels.

use crate::scenes::CLIPS;
use serde::Serialize;

use crate::config::Tuning;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Monitor {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub scale: f64,
}

impl Monitor {
    fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.w && y >= self.y && y < self.y + self.h
    }
    fn distance2(&self, x: f64, y: f64) -> f64 {
        let dx = (self.x - x).max(0.0).max(x - (self.x + self.w));
        let dy = (self.y - y).max(0.0).max(y - (self.y + self.h));
        dx * dx + dy * dy
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Phase {
    Idle,
    /// Slow stroll. `then_sign` holds the sign up on arrival, `then_lie` lies down.
    Walk { to: (f64, f64), then: Then },
    Trot { food: u32 },
    Chew { kind: &'static str },
    /// The belly grows to its next size, with a wind-up and an overshoot.
    Swell,
    /// The paw pats the new belly, then the bear settles back.
    Pat,
    Lie,
    Scratch { next_burp: f64 },
    Burp { scratched: f64 },
    Sleep,
    Wake,
    Sign { text: String },
    Pet,
    /// One of the Chaamna GIF scenes (ui/scenes/), for as long as the scene runs.
    Clip { id: &'static str, seconds: f64 },
}

#[derive(Clone, Debug, PartialEq)]
pub enum Then {
    Rest,
    Sign(String),
    Lie,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Food {
    pub id: u32,
    pub kind: &'static str,
    pub x: f64,
    pub y: f64,
    #[serde(skip)]
    age: f64,
}

/// What the overlays draw.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Scene {
    pub x: f64,
    pub y: f64,
    pub pose: &'static str,
    /// Which scene to draw while pose is clip.
    pub clip: &'static str,
    /// Goes up with every new phase, so two chews in a row restart the animation.
    pub turn: u32,
    pub dir: i8,
    pub fullness: f64,
    /// Belly size before the current swell; only meaningful while swelling.
    pub from: f64,
    pub food: &'static str,
    pub text: String,
    pub foods: Vec<Food>,
    pub paused: bool,
}

pub const FOODS: [&str; 7] = ["bun", "fish", "strawberry", "honey", "cookie", "sushi", "boba"];
const LIE_SECONDS: f64 = 0.9;
const BURP_SECONDS: f64 = 1.4;
const WAKE_SECONDS: f64 = 1.8;
const PET_SECONDS: f64 = 2.6;
const SWELL_SECONDS: f64 = 0.9;
const PAT_SECONDS: f64 = 1.1;
/// Time standing still before the next move, so clips never cut into each other.
const SETTLE_SECONDS: f64 = 0.2;
/// How fast the pointer the bear reacts to follows the real one, per second.
const POINTER_LAG: f64 = 9.0;

/// The belly is drawn in four sizes; a bigger one is reached with a swell.
fn belly(fullness: f64) -> f64 {
    (fullness * 4.0 - 1e-9).ceil().clamp(0.0, 4.0) / 4.0 + 0.0
}

/// Half width and height of the drawings in `ui/bear.js`.
const UPRIGHT: (f64, f64) = (118.0, 218.0);
const LYING: (f64, f64) = (172.0, 218.0);
const SIGN: (f64, f64) = (145.0, 342.0);
/// Scene sprites are at most 340 wide and 300 tall.
const CLIP_ROOM: (f64, f64) = (172.0, 300.0);

pub struct Sim {
    tune: Tuning,
    monitors: Vec<Monitor>,
    pub x: f64,
    pub y: f64,
    dir: i8,
    pub phase: Phase,
    t: f64,
    turn: u32,
    pub fullness: f64,
    /// Drawn fullness: follows the real one, so each gulp is seen to go down.
    shown: f64,
    swell_from: f64,
    /// The last gulp filled the bear: it lies down once the swell and pat are done.
    sated: bool,
    queued_sign: Option<String>,
    smooth: Option<(f64, f64)>,
    foods: Vec<Food>,
    next_food: u32,
    travel: f64,
    rub: f64,
    pointer: Option<(f64, f64)>,
    sign_in: f64,
    /// Life seconds until the pet may act out a scene by itself.
    clip_in: f64,
    last_clip: &'static str,
    pub paused: bool,
    rng: u64,
}

impl Sim {
    pub fn new(tune: Tuning, monitors: Vec<Monitor>, fullness: f64, resting: bool, seed: u64) -> Self {
        let fullness = if fullness.is_finite() { fullness.clamp(0.0, 1.0) } else { 0.0 };
        let mut s = Sim {
            tune,
            monitors,
            x: 0.0,
            y: 0.0,
            dir: -1,
            phase: if resting { Phase::Sleep } else { Phase::Idle },
            t: 0.0,
            turn: 0,
            fullness,
            shown: belly(fullness),
            swell_from: belly(fullness),
            sated: false,
            queued_sign: None,
            smooth: None,
            foods: vec![],
            next_food: 1,
            travel: 0.0,
            rub: 0.0,
            pointer: None,
            sign_in: 0.0,
            clip_in: 0.0,
            last_clip: "",
            paused: false,
            rng: seed | 1,
        };
        s.sign_in = s.next_sign();
        s.clip_in = s.next_clip();
        if let Some(m) = s.monitors.first().copied() {
            s.x = m.x + m.w * 0.7;
            s.y = m.y + m.h - 12.0 * m.scale;
        }
        s
    }

    /// True from lying down until waking up; saved so a restart does not wake it.
    pub fn resting(&self) -> bool {
        matches!(self.phase, Phase::Lie | Phase::Scratch { .. } | Phase::Burp { .. } | Phase::Sleep)
            || matches!(self.phase, Phase::Walk { then: Then::Lie, .. })
    }

    /// Milliseconds until the next tick is worth it: fast only while running.
    pub fn pace(&self) -> u64 {
        match self.phase {
            _ if self.paused => 1000,
            Phase::Trot { .. } => 33,
            Phase::Walk { .. } => 66,
            _ if self.resting() => 200,
            _ => 100,
        }
    }

    pub fn wants_pointer(&self) -> bool {
        !self.paused && !self.resting()
    }

    pub fn set_monitors(&mut self, monitors: Vec<Monitor>) {
        if monitors.is_empty() {
            return;
        }
        self.monitors = monitors;
        let (x, y) = self.keep_in(self.x, self.y, UPRIGHT);
        (self.x, self.y) = (x, y);
        let ms = &self.monitors;
        self.foods.retain(|f| ms.iter().any(|m| m.contains(f.x, f.y)));
        if matches!(self.phase, Phase::Walk { .. }) {
            self.enter(Phase::Idle);
        }
    }

    fn rand(&mut self) -> f64 {
        self.rng ^= self.rng << 13;
        self.rng ^= self.rng >> 7;
        self.rng ^= self.rng << 17;
        (self.rng >> 11) as f64 / (1u64 << 53) as f64
    }

    fn next_sign(&mut self) -> f64 {
        self.tune.sign_every_minutes * 60.0 * (0.6 + 0.8 * self.rand())
    }

    fn next_clip(&mut self) -> f64 {
        self.tune.clip_every_seconds * (0.5 + self.rand())
    }

    /// A scene that fits how the bear feels: hungry, in between, or full and happy.
    fn pick_clip(&mut self, moods: &[&str]) -> Option<&'static str> {
        let all: Vec<&'static str> = CLIPS
            .iter()
            .filter(|c| c.id != self.last_clip && c.moods.iter().any(|m| moods.contains(m)))
            .map(|c| c.id)
            .collect();
        if all.is_empty() {
            return None;
        }
        Some(all[(self.rand() * all.len() as f64) as usize % all.len()])
    }

    /// Plays a scene now, wherever the bear is (tray menu and petting).
    pub fn play(&mut self, id: &str) {
        let Some(c) = CLIPS.iter().find(|c| c.id == id) else { return };
        let (x, y) = self.keep_in(self.x, self.y, CLIP_ROOM);
        (self.x, self.y) = (x, y);
        self.last_clip = c.id;
        self.enter(Phase::Clip { id: c.id, seconds: c.seconds });
    }

    fn next_burp(&mut self) -> f64 {
        self.tune.burp_every_seconds * (0.5 + self.rand())
    }

    fn enter(&mut self, p: Phase) {
        self.phase = p;
        self.t = 0.0;
        self.turn = self.turn.wrapping_add(1);
    }

    fn monitor_at(&self, x: f64, y: f64) -> Monitor {
        *self
            .monitors
            .iter()
            .min_by(|a, b| a.distance2(x, y).total_cmp(&b.distance2(x, y)))
            .expect("at least one monitor")
    }

    /// Nearest spot where the drawing, `room` around the feet, is on one screen.
    fn keep_in(&self, x: f64, y: f64, (side, top): (f64, f64)) -> (f64, f64) {
        let m = self.monitor_at(x, y);
        let u = self.tune.size * m.scale;
        let side = (side * u).min(m.w / 2.0);
        let top = (top * u).min(m.h);
        let low = m.y + m.h - 6.0 * m.scale;
        (x.clamp(m.x + side, m.x + m.w - side), y.clamp((m.y + top).min(low), low))
    }

    /// Somewhere along the bottom of the current screen, out of the way of work.
    fn stroll_target(&mut self) -> (f64, f64) {
        let m = self.monitor_at(self.x, self.y);
        let (a, b) = (self.rand(), self.rand());
        let x = self.x + (a - 0.5) * 500.0 * m.scale;
        self.keep_in(x, m.y + m.h - (8.0 + 60.0 * b) * m.scale, UPRIGHT)
    }

    pub fn show_sign(&mut self, text: String) {
        let text = text.trim().to_string();
        if text.is_empty() || self.paused {
            return;
        }
        if matches!(self.phase, Phase::Chew { .. } | Phase::Swell | Phase::Pat | Phase::Pet) {
            self.queued_sign = Some(text); // wait for the clip to finish
            return;
        }
        let to = self.keep_in(self.x, self.y, SIGN);
        self.enter(Phase::Walk { to, then: Then::Sign(text) });
    }

    /// Advances by `dt` real seconds. `message` is asked for a text when a sign is due.
    pub fn tick(&mut self, dt: f64, pointer: Option<(f64, f64)>, message: &mut dyn FnMut(f64) -> Option<String>) {
        if self.paused {
            self.pointer = pointer;
            return;
        }
        let dt = dt.clamp(0.0, 1.0); // after the PC sleeps, carry on from where it was
        let life = dt * self.tune.speed;
        self.t += dt;
        self.fullness = (self.fullness - life / (self.tune.hunger_minutes * 60.0)).max(0.0);
        let target = belly(self.fullness);
        self.shown += (target - self.shown) * (1.0 - (-dt * 2.5).exp());
        if (self.shown - target).abs() < 0.002 {
            self.shown = target;
        }
        for f in &mut self.foods {
            f.age += dt;
        }
        let (life_max, eating) = (self.tune.food_lifetime_seconds, match self.phase { Phase::Trot { food } => food, _ => 0 });
        self.foods.retain(|f| f.age < life_max || f.id == eating);

        // the bear reacts to a slightly late pointer, so its moves start softly
        self.smooth = match (self.smooth, pointer) {
            (Some((sx, sy)), Some((x, y))) => {
                let k = 1.0 - (-dt * POINTER_LAG).exp();
                Some((sx + (x - sx) * k, sy + (y - sy) * k))
            }
            (_, p) => p,
        };
        self.follow_pointer(self.smooth, dt);
        self.sign_in -= life;
        self.clip_in -= life;
        self.act(dt, life, message);
    }

    fn follow_pointer(&mut self, pointer: Option<(f64, f64)>, dt: f64) {
        let before = std::mem::replace(&mut self.pointer, pointer);
        self.rub = (self.rub - dt * 260.0).max(0.0);
        let (Some((x0, y0)), Some((x, y))) = (before, pointer) else { return };
        if !self.wants_pointer() {
            return;
        }
        let m = self.monitor_at(x, y);
        let moved = (x - x0).hypot(y - y0) / m.scale;
        if moved == 0.0 {
            return;
        }
        // Rubbing the bear itself pets it instead of dropping food on it.
        let u = self.tune.size * m.scale;
        if (x - self.x).abs() < 90.0 * u && y < self.y && y > self.y - 190.0 * u {
            self.rub += moved;
            if self.rub > 420.0 && self.phase == Phase::Idle {
                self.rub = 0.0;
                match self.pick_clip(&["pet"]) {
                    Some(id) if self.rand() < 0.7 => self.play(id),
                    _ => self.enter(Phase::Pet),
                }
            }
            return;
        }
        self.travel += moved.min(self.tune.travel_per_food);
        if self.travel < self.tune.travel_per_food {
            return;
        }
        self.travel -= self.tune.travel_per_food;
        if self.foods.len() >= self.tune.max_foods {
            return;
        }
        let kind = FOODS[(self.rand() * FOODS.len() as f64) as usize % FOODS.len()];
        let pad = 26.0 * m.scale;
        self.foods.push(Food {
            id: self.next_food,
            kind,
            x: x.clamp(m.x + pad, m.x + m.w - pad),
            y: (y + 34.0 * m.scale).clamp(m.y + 2.0 * pad, m.y + m.h - 4.0 * m.scale),
            age: 0.0,
        });
        self.next_food += 1;
    }

    /// Where the bear stands to eat this food: beside it, on the side it came from.
    fn eating_spot(&self, f: &Food) -> (f64, f64) {
        let m = self.monitor_at(f.x, f.y);
        let off = 34.0 * self.tune.size * m.scale * if self.x < f.x { -1.0 } else { 1.0 };
        self.keep_in(f.x + off, f.y + 4.0 * m.scale, UPRIGHT)
    }

    /// Moves towards `to`; true on arrival.
    fn step_to(&mut self, to: (f64, f64), speed: f64, dt: f64) -> bool {
        let (dx, dy) = (to.0 - self.x, to.1 - self.y);
        let d = dx.hypot(dy);
        let step = speed * self.monitor_at(self.x, self.y).scale * dt;
        if dx.abs() > 2.0 {
            self.dir = if dx < 0.0 { -1 } else { 1 };
        }
        if d <= step {
            (self.x, self.y) = to;
            return true;
        }
        self.x += dx / d * step;
        self.y += dy / d * step;
        false
    }

    fn nearest_food(&self) -> Option<u32> {
        let d = |f: &Food| (f.x - self.x).hypot(f.y - self.y);
        self.foods.iter().filter(|f| f.age > 0.45).min_by(|a, b| d(a).total_cmp(&d(b))).map(|f| f.id)
    }

    fn act(&mut self, dt: f64, life: f64, message: &mut dyn FnMut(f64) -> Option<String>) {
        match self.phase.clone() {
            Phase::Idle => {
                if self.t < SETTLE_SECONDS {
                    return;
                }
                if let Some(text) = self.queued_sign.take() {
                    self.show_sign(text);
                } else if let Some(food) = self.nearest_food() {
                    self.enter(Phase::Trot { food });
                } else if self.sign_in <= 0.0 {
                    self.sign_in = self.next_sign();
                    let r = self.rand();
                    if let Some(text) = message(r) {
                        self.show_sign(text);
                    }
                } else if self.clip_in <= 0.0 {
                    self.clip_in = self.next_clip();
                    let moods: &[&str] = if self.fullness < 0.3 { &["hungry"] } else if self.fullness < 0.6 { &["mid", "hungry"] } else { &["happy", "mid"] };
                    if let Some(id) = self.pick_clip(moods) {
                        self.play(id);
                    }
                } else if self.t > 5.0 && self.rand() < dt / 20.0 {
                    let to = self.stroll_target();
                    self.enter(Phase::Walk { to, then: Then::Rest });
                }
            }
            Phase::Walk { to, then } => {
                if then == Then::Rest {
                    if let Some(food) = self.nearest_food() {
                        return self.enter(Phase::Trot { food });
                    }
                }
                let speed = self.tune.walk_speed * if then == Then::Rest { 1.0 } else { 2.2 };
                if self.step_to(to, speed, dt) {
                    match then {
                        Then::Rest => self.enter(Phase::Idle),
                        Then::Sign(text) => self.enter(Phase::Sign { text }),
                        Then::Lie => self.enter(Phase::Lie),
                    }
                }
            }
            Phase::Trot { food } => {
                let Some(f) = self.foods.iter().find(|f| f.id == food).cloned() else {
                    return self.enter(Phase::Idle);
                };
                // a rounder bear is a slower bear
                let speed = self.tune.trot_speed * (1.0 - 0.45 * self.fullness);
                let spot = self.eating_spot(&f);
                if self.step_to(spot, speed, dt) {
                    self.dir = if f.x < self.x { -1 } else { 1 };
                    self.foods.retain(|g| g.id != food);
                    self.enter(Phase::Chew { kind: f.kind });
                }
            }
            Phase::Chew { .. } => {
                if self.t >= self.tune.chew_seconds {
                    let before = belly(self.fullness);
                    self.fullness = (self.fullness + 1.0 / self.tune.foods_to_full).min(1.0);
                    let full = self.fullness >= 0.995;
                    if full {
                        self.fullness = 1.0;
                        self.foods.clear();
                        self.travel = 0.0;
                        self.sated = true;
                    }
                    if full || belly(self.fullness) > before {
                        self.swell_from = before;
                        self.shown = belly(self.fullness);
                        self.enter(Phase::Swell);
                    } else {
                        self.enter(Phase::Idle);
                    }
                }
            }
            Phase::Swell if self.t >= SWELL_SECONDS => self.enter(Phase::Pat),
            Phase::Pat => {
                if self.t >= PAT_SECONDS {
                    if std::mem::take(&mut self.sated) {
                        let m = self.monitor_at(self.x, self.y);
                        let to = self.keep_in(self.x, m.y + m.h, LYING);
                        self.enter(Phase::Walk { to, then: Then::Lie });
                    } else {
                        self.enter(Phase::Idle);
                    }
                }
            }
            Phase::Lie => {
                if self.t >= LIE_SECONDS {
                    let next_burp = self.next_burp().min(4.0) * self.tune.speed.max(1.0);
                    self.enter(Phase::Scratch { next_burp });
                    self.t = 0.0;
                }
            }
            Phase::Scratch { next_burp } => {
                // `t` counts scratching time in life seconds, burps included
                self.t += life - dt;
                if self.t >= self.tune.scratch_seconds {
                    self.enter(Phase::Sleep);
                } else if self.t >= next_burp {
                    let scratched = self.t;
                    self.enter(Phase::Burp { scratched });
                }
            }
            Phase::Burp { scratched } => {
                if self.t >= BURP_SECONDS {
                    // burps keep their real spacing when time is sped up
                    let speed = self.tune.speed.max(1.0);
                    let scratched = scratched + BURP_SECONDS * speed;
                    let next_burp = scratched + self.next_burp() * speed;
                    self.enter(Phase::Scratch { next_burp });
                    self.t = scratched;
                }
            }
            Phase::Sleep => {
                if self.fullness <= self.tune.wake_at {
                    self.enter(Phase::Wake);
                }
            }
            Phase::Wake if self.t >= WAKE_SECONDS => self.enter(Phase::Idle),
            Phase::Sign { .. } if self.t >= self.tune.sign_seconds => self.enter(Phase::Idle),
            Phase::Pet if self.t >= PET_SECONDS => self.enter(Phase::Idle),
            Phase::Clip { seconds, .. } => {
                if let Some(food) = self.nearest_food() {
                    self.enter(Phase::Trot { food });
                } else if self.t >= seconds {
                    self.enter(Phase::Idle);
                }
            }
            _ => {}
        }
    }

    pub fn scene(&self) -> Scene {
        let mut clip = "";
        let (pose, food, text) = match &self.phase {
            Phase::Idle => ("idle", "", ""),
            Phase::Walk { .. } => ("walk", "", ""),
            Phase::Trot { .. } => ("trot", "", ""),
            Phase::Chew { kind } => ("chew", *kind, ""),
            Phase::Swell => ("swell", "", ""),
            Phase::Pat => ("pat", "", ""),
            Phase::Lie => ("lie", "", ""),
            Phase::Scratch { .. } => ("scratch", "", ""),
            Phase::Burp { .. } => ("burp", "", ""),
            Phase::Sleep => ("sleep", "", ""),
            Phase::Wake => ("wake", "", ""),
            Phase::Sign { text } => ("sign", "", text.as_str()),
            Phase::Pet => ("pet", "", ""),
            Phase::Clip { id, .. } => {
                clip = *id;
                ("clip", "", "")
            }
        };
        Scene {
            x: self.x.round(),
            y: self.y.round(),
            pose,
            clip,
            turn: self.turn,
            dir: self.dir,
            fullness: (self.shown * 1000.0).round() / 1000.0,
            from: self.swell_from,
            food,
            text: text.to_string(),
            foods: self.foods.clone(),
            paused: self.paused,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ONE: Monitor = Monitor { x: 0.0, y: 0.0, w: 1920.0, h: 1140.0, scale: 1.25 };

    fn sim(fullness: f64, resting: bool) -> Sim {
        Sim::new(Tuning::defaults(), vec![ONE], fullness, resting, 42)
    }

    /// Runs with the pointer sweeping back and forth across the top half.
    fn run(s: &mut Sim, seconds: f64, moving: bool, mut each: impl FnMut(&Sim)) {
        let dt = 1.0 / 30.0;
        for i in 0..(seconds / dt) as usize {
            let k = (i % 240) as f64 / 120.0;
            let x = if k < 1.0 { k } else { 2.0 - k } * 1500.0 + 200.0;
            s.tick(dt, Some((if moving { x } else { 200.0 }, 300.0)), &mut |_| None);
            each(s);
        }
    }

    #[test]
    fn whole_loop_skinny_to_full_to_skinny() {
        let mut s = sim(0.0, false);
        let mut poses: Vec<&str> = vec![];
        let mut sizes = std::collections::BTreeSet::new();
        run(&mut s, 900.0, true, |s| {
            let p = s.scene();
            if poses.last() != Some(&p.pose) {
                poses.push(p.pose);
            }
            sizes.insert((p.fullness * 10.0) as i32);
        });
        for p in ["trot", "chew", "swell", "pat", "lie", "scratch", "burp", "sleep"] {
            assert!(poses.contains(&p), "never saw {p}");
        }
        assert!(sizes.len() >= 4, "belly sizes: {sizes:?}");
        assert_eq!(s.phase, Phase::Sleep);
        run(&mut s, 25.0 * 60.0, false, |_| {});
        assert!(!s.resting());
        assert!(s.fullness < 0.1);
    }

    #[test]
    fn every_scene_has_a_sprite_and_plays_to_the_end() {
        let ui = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/scenes");
        for c in CLIPS.iter() {
            assert!(ui.join(format!("{}.png", c.id)).exists(), "no sprite for {}", c.id);
            let mut s = sim(0.5, false);
            s.play(c.id);
            assert_eq!(s.scene().pose, "clip");
            assert_eq!(s.scene().clip, c.id);
            run(&mut s, c.seconds + 1.0, false, |_| {});
            assert!(!matches!(s.phase, Phase::Clip { .. }), "{} never ended", c.id);
        }
    }

    #[test]
    fn unknown_scene_is_ignored() {
        let mut s = sim(0.5, false);
        s.play("nope");
        assert!(!matches!(s.phase, Phase::Clip { .. }));
    }

    #[test]
    fn size_never_jumps() {
        let mut s = sim(0.0, false);
        let mut last = 0.0;
        let mut turn = s.scene().turn;
        run(&mut s, 600.0, true, |s| {
            let p = s.scene();
            // a bigger belly only ever comes from a swell, drawn from the old size
            if p.pose == "swell" {
                if p.turn != turn {
                    assert!(p.fullness >= p.from && p.fullness - p.from <= 0.25 + 1e-9, "{last} -> {} from {}", p.fullness, p.from);
                }
            } else {
                assert!((p.fullness - last as f64).abs() < 0.03, "{last} -> {}", p.fullness);
            }
            (last, turn) = (p.fullness, p.turn);
        });
    }

    #[test]
    fn swell_and_pat_run_to_the_end_in_order() {
        let mut s = sim(0.0, false);
        let (mut prev, mut prev_t, mut swells) = ("idle", 0.0, 0);
        run(&mut s, 300.0, true, |s| {
            let pose = s.scene().pose;
            if pose != prev {
                match prev {
                    "swell" => assert!(prev_t + 0.05 >= SWELL_SECONDS && pose == "pat", "swell -> {pose} at {prev_t}"),
                    "pat" => assert!(prev_t + 0.05 >= PAT_SECONDS, "pat cut short at {prev_t}"),
                    _ => {}
                }
                swells += (pose == "swell") as i32;
            }
            (prev, prev_t) = (pose, s.t);
        });
        assert!(swells >= 2, "{swells} swells");
    }

    #[test]
    fn no_food_without_pointer_movement_or_while_resting() {
        let mut s = sim(0.5, false);
        run(&mut s, 60.0, false, |s| assert!(s.foods.is_empty()));
        let mut s = sim(0.9, true);
        run(&mut s, 30.0, true, |s| assert!(s.foods.is_empty() && s.phase == Phase::Sleep));
    }

    #[test]
    fn restart_keeps_fullness_and_sleep() {
        let s = sim(0.63, true);
        assert_eq!((s.fullness, s.resting()), (0.63, true));
        assert_eq!(sim(f64::NAN, false).fullness, 0.0);
        assert_eq!(sim(7.0, false).fullness, 1.0);
    }

    #[test]
    fn pausing_freezes_everything() {
        let mut s = sim(0.5, false);
        s.paused = true;
        let before = s.scene();
        run(&mut s, 120.0, true, |_| {});
        assert_eq!(before, s.scene());
    }

    #[test]
    fn stays_on_a_screen_with_mixed_scaling_and_negative_origin() {
        let left = Monitor { x: -2560.0, y: -300.0, w: 2560.0, h: 1400.0, scale: 1.5 };
        let mut s = Sim::new(Tuning::defaults(), vec![ONE, left], 0.0, false, 7);
        let mut on_left = false;
        for i in 0..30 * 240 {
            let k = (i % 300) as f64 / 300.0;
            s.tick(1.0 / 30.0, Some((-2400.0 + 2200.0 * k, 500.0)), &mut |_| None);
            on_left |= s.x < -400.0;
            assert!(ONE.contains(s.x, s.y) || left.contains(s.x, s.y), "lost at {},{}", s.x, s.y);
            assert!(s.foods.iter().all(|f| left.contains(f.x, f.y) || ONE.contains(f.x, f.y)));
        }
        assert!(on_left, "never followed the pointer to the second screen");
        s.set_monitors(vec![ONE]); // unplugged
        assert!(ONE.contains(s.x, s.y));
    }

    #[test]
    fn sign_has_room_and_ends() {
        let mut s = sim(0.4, false);
        s.y = 205.0;
        s.show_sign("  Yêu vợ  ".into());
        let mut seen = false;
        run(&mut s, 30.0, false, |s| {
            let p = s.scene();
            if p.pose == "sign" {
                seen = true;
                assert_eq!(p.text, "Yêu vợ");
                assert!(p.y >= 342.0 * 0.8 * 1.25 - 1.0);
            }
        });
        assert!(seen && !matches!(s.phase, Phase::Sign { .. }));
    }

    #[test]
    fn falls_asleep_even_when_sped_up() {
        let tune = Tuning::from_layers("", &["speed=30".into(), "scratch_seconds=450".into(), "burp_every_seconds=3".into()]);
        let mut s = Sim::new(tune, vec![ONE], 1.0, false, 5);
        s.enter(Phase::Lie);
        let (mut burps, mut slept) = (0, false);
        run(&mut s, 25.0, false, |s| {
            burps += (matches!(s.phase, Phase::Burp { .. }) && s.t == 0.0) as i32;
            slept |= s.phase == Phase::Sleep;
        });
        assert!(burps >= 2 && slept, "{burps} burps, slept: {slept}");
    }

    #[test]
    fn petting() {
        let mut s = sim(0.4, false);
        let (x, y) = (s.x, s.y - 60.0);
        for i in 0..90 {
            s.tick(1.0 / 30.0, Some((x + if i / 3 % 2 == 0 { 60.0 } else { -60.0 }, y)), &mut |_| None);
        }
        assert!(matches!(s.phase, Phase::Pet | Phase::Clip { .. }), "{:?}", s.phase);
        assert!(s.foods.is_empty());
    }
}
