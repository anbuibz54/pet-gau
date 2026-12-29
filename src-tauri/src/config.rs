//! Files the owner can edit, in the app's data folder:
//! `tinh-chinh.toml` (tuning), `loi-nhan.txt` (one message per line) and
//! `trang-thai.json` (saved by the app).

use std::{fs, io, path::{Path, PathBuf}};

use serde::{Deserialize, Serialize};

const TUNING: &str = include_str!("../tinh-chinh.toml");
const MESSAGES: &str = include_str!("../loi-nhan.txt");
pub const MESSAGE_MAX: usize = 90;

/// Meanings and default values are in `src-tauri/tinh-chinh.toml`.
#[derive(Clone, Debug, Deserialize)]
pub struct Tuning {
    pub foods_to_full: f64,
    pub hunger_minutes: f64,
    pub speed: f64,
    pub wake_at: f64,
    pub scratch_seconds: f64,
    pub burp_every_seconds: f64,
    pub travel_per_food: f64,
    pub max_foods: usize,
    pub food_lifetime_seconds: f64,
    pub chew_seconds: f64,
    pub walk_speed: f64,
    pub trot_speed: f64,
    pub sign_every_minutes: f64,
    pub sign_seconds: f64,
    pub clip_every_seconds: f64,
    pub size: f64,
}

impl Tuning {
    #[cfg(test)]
    pub fn defaults() -> Self {
        Self::from_layers("", &[])
    }

    /// Defaults, then the user's file, then `key=value` overrides. A wrong
    /// line or value is skipped, never fatal.
    pub fn from_layers(user: &str, overrides: &[String]) -> Self {
        let mut table: toml::Table = TUNING.parse().expect("built-in tuning is valid");
        let mut put = |line: &str| {
            let Ok(t) = line.parse::<toml::Table>() else { return };
            for (k, v) in t {
                let n = v.as_float().or(v.as_integer().map(|i| i as f64));
                if let (Some(old), Some(n)) = (table.get(&k), n.filter(|n| n.is_finite())) {
                    let new = if old.is_integer() && n.fract() == 0.0 { toml::Value::Integer(n as i64) } else { toml::Value::Float(n) };
                    table.insert(k, new);
                }
            }
        };
        user.trim_start_matches('\u{feff}').lines().for_each(&mut put);
        overrides.iter().for_each(|o| put(o));
        let max_foods = table.get("max_foods").and_then(|v| v.as_float().or(v.as_integer().map(|i| i as f64))).unwrap_or(5.0);
        table.insert("max_foods".into(), toml::Value::Integer(max_foods.clamp(1.0, 30.0) as i64));
        let mut t: Tuning = table.try_into().expect("all keys are numbers");
        t.foods_to_full = t.foods_to_full.clamp(1.0, 10_000.0);
        t.hunger_minutes = t.hunger_minutes.clamp(0.1, 100_000.0);
        t.speed = t.speed.clamp(0.0, 1000.0);
        t.wake_at = t.wake_at.clamp(0.0, 0.95);
        t.scratch_seconds = t.scratch_seconds.max(1.0);
        t.burp_every_seconds = t.burp_every_seconds.max(2.0);
        t.travel_per_food = t.travel_per_food.max(50.0);
        t.food_lifetime_seconds = t.food_lifetime_seconds.max(2.0);
        t.chew_seconds = t.chew_seconds.clamp(0.2, 30.0);
        t.walk_speed = t.walk_speed.clamp(5.0, 2000.0);
        t.trot_speed = t.trot_speed.clamp(5.0, 4000.0);
        t.sign_every_minutes = t.sign_every_minutes.max(0.1);
        t.sign_seconds = t.sign_seconds.clamp(1.0, 600.0);
        t.clip_every_seconds = t.clip_every_seconds.max(5.0);
        t.size = t.size.clamp(0.4, 2.0);
        t
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Saved {
    pub fullness: f64,
    pub resting: bool,
}

pub struct Files {
    pub dir: PathBuf,
}

impl Files {
    /// Creates the folder and any missing file with its defaults.
    pub fn open(dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&dir)?;
        let f = Files { dir };
        for (path, text) in [(f.tuning_path(), TUNING), (f.messages_path(), MESSAGES)] {
            if !path.exists() {
                // CRLF so that every Windows editor shows it well
                fs::write(path, text.replace("\r\n", "\n").replace('\n', if cfg!(windows) { "\r\n" } else { "\n" }))?;
            }
        }
        Ok(f)
    }

    pub fn tuning_path(&self) -> PathBuf {
        self.dir.join("tinh-chinh.toml")
    }
    pub fn messages_path(&self) -> PathBuf {
        self.dir.join("loi-nhan.txt")
    }
    fn state_path(&self) -> PathBuf {
        self.dir.join("trang-thai.json")
    }

    pub fn tuning(&self, overrides: &[String]) -> Tuning {
        Tuning::from_layers(&fs::read_to_string(self.tuning_path()).unwrap_or_default(), overrides)
    }

    /// Read on every use, so edits show up without a restart.
    pub fn messages(&self) -> Vec<String> {
        clean_messages(fs::read_to_string(self.messages_path()).unwrap_or_default().lines())
    }

    pub fn save_messages(&self, list: &[String]) -> io::Result<Vec<String>> {
        let list = clean_messages(list.iter().map(String::as_str));
        write_whole(&self.messages_path(), &(list.join("\r\n") + "\r\n"))?;
        Ok(list)
    }

    pub fn load_state(&self) -> Saved {
        fs::read_to_string(self.state_path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
    }

    pub fn save_state(&self, s: Saved) -> io::Result<()> {
        write_whole(&self.state_path(), &serde_json::to_string(&s).expect("plain numbers"))
    }
}

fn clean_messages<'a>(lines: impl Iterator<Item = &'a str>) -> Vec<String> {
    lines
        .map(|l| l.trim_start_matches('\u{feff}').split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.is_empty())
        .map(|l| l.chars().take(MESSAGE_MAX).collect())
        .collect()
}

/// Replaces the file in one step, so a crash never leaves half of it.
fn write_whole(path: &Path, text: &str) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, text)?;
    fs::rename(tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layers_and_bad_values() {
        let t = Tuning::from_layers("\u{feff}foods_to_full = 12\r\nspeed = nhanh\nsize = -4\nlạ = 3\nmax_foods = 2.5", &["speed=30".into(), "rác".into()]);
        assert_eq!((t.foods_to_full, t.speed, t.size, t.max_foods, t.wake_at), (12.0, 30.0, 0.4, 2, 0.1));
    }

    #[test]
    fn files_round_trip() {
        let dir = std::env::temp_dir().join(format!("pet-gau-test-{}", std::process::id()));
        let f = Files::open(dir.clone()).unwrap();
        assert_eq!(f.messages(), ["iu vợ nhìu", "vợ iu dễ huông", "siu iu vợ nuôn"]);
        assert_eq!(f.load_state(), Saved::default());
        assert_eq!(f.save_messages(&["  Nhớ   em\n".into(), " ".into(), "ạ".repeat(200)]).unwrap()[0], "Nhớ em");
        assert_eq!(f.messages().len(), 2);
        assert_eq!(f.messages()[1].chars().count(), MESSAGE_MAX);
        let s = Saved { fullness: 0.42, resting: true };
        f.save_state(s).unwrap();
        assert_eq!(Files::open(dir.clone()).unwrap().load_state(), s);
        fs::write(f.state_path(), "hỏng").unwrap();
        assert_eq!(f.load_state(), Saved::default());
        fs::remove_dir_all(dir).unwrap();
    }
}
