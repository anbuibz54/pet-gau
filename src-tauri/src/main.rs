#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;
mod platform;
mod scenes;
mod sim;

use std::{
    path::PathBuf,
    sync::{mpsc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use config::{Files, Saved};
use serde::Serialize;
use sim::{Monitor, Scene, Sim};
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, RunEvent, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, Wry,
};

/// Shown in the tray, so a bear that looks old can be told apart from an old process still running.
/// CI sets PETGAU_BUILD to the run number and commit.
const BUILD: &str = match option_env!("PETGAU_BUILD") {
    Some(b) => b,
    None => "local",
};

fn version() -> String {
    format!("{} · build {BUILD}", env!("CARGO_PKG_VERSION"))
}

/// Tray and editor requests, handled by the life loop.
enum Cmd {
    TogglePause,
    ToggleHide,
    Unhide,
    Sign(Option<String>),
    /// Play one of the GIF scenes now (tray menu).
    Clip(String),
    Quit,
}

struct Shared {
    files: Files,
    size: f64,
    scene: Mutex<Option<Scene>>,
    monitors: Mutex<Vec<Monitor>>,
    tx: Mutex<mpsc::Sender<Cmd>>,
}

impl Shared {
    fn send(&self, c: Cmd) {
        let _ = self.tx.lock().unwrap().send(c);
    }
}

struct Tray {
    status: MenuItem<Wry>,
    pause: CheckMenuItem<Wry>,
    hide: CheckMenuItem<Wry>,
}

// ---------- commands for the pages ----------

#[derive(Serialize)]
struct Init {
    monitor: Monitor,
    size: f64,
    scene: Scene,
}

#[tauri::command]
fn init(window: WebviewWindow, shared: State<Shared>) -> Option<Init> {
    let i: usize = window.label().strip_prefix("overlay-")?.parse().ok()?;
    let monitor = *shared.monitors.lock().unwrap().get(i)?;
    let scene = shared.scene.lock().unwrap().clone()?;
    Some(Init { monitor, size: shared.size, scene })
}

#[tauri::command]
fn get_messages(shared: State<Shared>) -> Vec<String> {
    shared.files.messages()
}

#[tauri::command]
fn save_messages(list: Vec<String>, shared: State<Shared>) -> Result<Vec<String>, String> {
    shared.files.save_messages(&list).map_err(|e| e.to_string())
}

#[tauri::command]
fn try_sign(text: String, shared: State<Shared>) {
    shared.send(Cmd::Sign(Some(text.chars().take(config::MESSAGE_MAX).collect())));
}

// ---------- windows ----------

/// Every page of the app must use the same WebView2 arguments and data folder.
/// The switches turn off the browser's own background traffic; the proxy that
/// does not exist stops whatever is left. The app's pages never use the network.
fn page<'a>(app: &'a AppHandle, label: &str, file: &str) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    WebviewWindowBuilder::new(app, label, WebviewUrl::App(file.into()))
        .data_directory(app.state::<Shared>().files.dir.join("webview"))
        .additional_browser_args(
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,Translate,OptimizationHints,MediaRouter,\
             DnsOverHttps,DnsOverHttpsUpgrade,AsyncDns \
             --disable-background-networking --disable-component-update --disable-sync --disable-domain-reliability \
             --no-pings --no-first-run --proxy-server=127.0.0.1:9 --host-resolver-rules=\"MAP * ~NOTFOUND\"",
        )
}

fn read_monitors(app: &AppHandle) -> Vec<Monitor> {
    let mut list: Vec<Monitor> = app
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let a = m.work_area();
            // One pixel short of a full screen, or Windows takes the overlay
            // for a full-screen app and hides the taskbar and notifications.
            let full = a.size == *m.size();
            Monitor {
                x: a.position.x as f64,
                y: a.position.y as f64,
                w: a.size.width as f64,
                h: a.size.height as f64 - if full { 1.0 } else { 0.0 },
                scale: m.scale_factor(),
            }
        })
        .filter(|m| m.w > 200.0 && m.h > 200.0)
        .collect();
    if let Ok(Some(p)) = app.primary_monitor() {
        let p = p.position();
        list.sort_by_key(|m| (m.x as i32 != p.x) as i32 + (m.y as i32 - p.y).abs().min(1));
    }
    list
}

fn close_overlays(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if label.starts_with("overlay-") {
            let _ = w.destroy();
        }
    }
}

/// One overlay per screen: each then has a single scale factor.
fn open_overlays(app: &AppHandle, monitors: &[Monitor]) -> tauri::Result<()> {
    for (i, m) in monitors.iter().enumerate() {
        let w = page(app, &format!("overlay-{i}"), "overlay.html")
            .title("Pet Gấu")
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .focusable(false)
            .visible(false)
            .build()?;
        let (pos, size) = (PhysicalPosition::new(m.x as i32, m.y as i32), PhysicalSize::new(m.w as u32, m.h as u32));
        // Moving to a screen with another scale resizes the window, so size comes last.
        w.set_position(pos)?;
        w.set_size(size)?;
        w.set_position(pos)?;
        w.set_ignore_cursor_events(true)?;
        platform::prepare_overlay(&w);
        w.show()?;
        platform::prepare_overlay(&w);
    }
    Ok(())
}

fn open_messages(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("messages") {
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    // Building a window inside a menu handler can deadlock on Windows.
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = page(&app, "messages", "messages.html")
            .title("Lời nhắn của gấu")
            .inner_size(480.0, 600.0)
            .min_inner_size(380.0, 420.0)
            .center()
            .build();
    });
}

// ---------- life loop ----------

fn live(app: AppHandle, rx: mpsc::Receiver<Cmd>, tune: config::Tuning) {
    let shared = app.state::<Shared>();
    let tray = app.state::<Tray>();
    let mut monitors = read_monitors(&app);
    while monitors.is_empty() {
        std::thread::sleep(Duration::from_secs(1));
        monitors = read_monitors(&app);
    }
    let saved = shared.files.load_state();
    let seed = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(1);
    let mut sim = Sim::new(tune, monitors.clone(), saved.fullness, saved.resting, seed);

    *shared.monitors.lock().unwrap() = monitors.clone();
    let mut last = sim.scene();
    *shared.scene.lock().unwrap() = Some(last.clone());
    let mut hidden = false;
    let _ = open_overlays(&app, &monitors);

    let mut last_message = String::new();
    let mut status = String::new();
    let mut written = saved;
    let (mut clock, mut checked, mut stored) = (Instant::now(), Instant::now(), Instant::now());
    loop {
        let wait = if hidden { 1000 } else { sim.pace() };
        let cmd = match rx.recv_timeout(Duration::from_millis(wait)) {
            Ok(c) => Some(c),
            Err(mpsc::RecvTimeoutError::Timeout) => None,
            Err(mpsc::RecvTimeoutError::Disconnected) => return,
        };
        let dt = clock.elapsed().as_secs_f64();
        clock = Instant::now();

        let mut pick = |r: f64| {
            let mut all = shared.files.messages();
            if all.len() > 1 {
                all.retain(|m| *m != last_message);
            }
            let m = all.get((r * all.len() as f64) as usize)?.clone();
            last_message = m.clone();
            Some(m)
        };

        let was_hidden = hidden;
        let asked = cmd.is_some();
        let quit = matches!(cmd, Some(Cmd::Quit));
        match cmd {
            Some(Cmd::TogglePause) => sim.paused = !sim.paused,
            Some(Cmd::ToggleHide) => hidden = !hidden,
            Some(Cmd::Unhide) => hidden = false,
            Some(Cmd::Clip(id)) => {
                (hidden, sim.paused) = (false, false);
                sim.play(&id);
            }
            Some(Cmd::Sign(text)) => {
                // asking for a sign means wanting to see it
                (hidden, sim.paused) = (false, false);
                if let Some(t) = text.or_else(|| pick(clock.elapsed().subsec_nanos() as f64 % 97.0 / 97.0)) {
                    sim.show_sign(t);
                }
            }
            _ => {}
        }
        if asked {
            let _ = tray.pause.set_checked(sim.paused);
            let _ = tray.hide.set_checked(hidden);
        }

        if !hidden && !was_hidden {
            let pointer = if sim.wants_pointer() { platform::pointer(&app) } else { None };
            sim.tick(dt, pointer, &mut pick);
        }

        let changed = checked.elapsed() > Duration::from_secs(2) && {
            checked = Instant::now();
            let now = read_monitors(&app);
            let changed = !now.is_empty() && now != monitors;
            if changed {
                monitors = now;
                sim.set_monitors(monitors.clone());
                *shared.monitors.lock().unwrap() = monitors.clone();
            }
            changed
        };

        let scene = sim.scene();
        if scene != last {
            *shared.scene.lock().unwrap() = Some(scene.clone());
            if !hidden {
                let _ = app.emit("scene", &scene);
            }
            last = scene;
        }
        if hidden != was_hidden || (changed && !hidden) {
            close_overlays(&app); // hidden means gone: no web view left running
            if !hidden {
                let _ = open_overlays(&app, &monitors);
            }
        }

        let text = format!("Độ no: {}%", (sim.fullness * 100.0).round());
        if text != status {
            let _ = tray.status.set_text(&text);
            status = text;
        }
        let state = Saved { fullness: sim.fullness, resting: sim.resting() };
        if quit || (state != written && stored.elapsed() > Duration::from_secs(10)) {
            stored = Instant::now();
            if shared.files.save_state(state).is_ok() {
                written = state;
            }
        }
        if quit {
            app.exit(0);
            return;
        }
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<Tray> {
    let status = MenuItem::with_id(app, "status", "Độ no: …", false, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", "Tạm dừng", true, false, None::<&str>)?;
    let hide = CheckMenuItem::with_id(app, "hide", "Ẩn gấu", true, false, None::<&str>)?;
    let sign = MenuItem::with_id(app, "sign", "Giơ bảng ngay", true, None::<&str>)?;
    let edit = MenuItem::with_id(app, "edit", "Sửa lời nhắn…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Thoát", true, None::<&str>)?;
    let version_item = MenuItem::with_id(app, "version", format!("Pet Gấu {}", version()), false, None::<&str>)?;
    let clips = scenes::CLIPS
        .iter()
        .map(|c| MenuItem::with_id(app, format!("clip:{}", c.id), c.label, true, None::<&str>))
        .collect::<tauri::Result<Vec<_>>>()?;
    let items: Vec<&dyn IsMenuItem<Wry>> = clips.iter().map(|i| i as &dyn IsMenuItem<Wry>).collect();
    let scenes_menu = Submenu::with_items(app, "Xem cảnh trong GIF", true, &items)?;
    let line = || PredefinedMenuItem::separator(app);
    let menu = Menu::with_items(app, &[&status, &line()?, &sign, &scenes_menu, &edit, &line()?, &pause, &hide, &line()?, &version_item, &quit])?;
    TrayIconBuilder::with_id("tray")
        .icon(app.default_window_icon().expect("icon is built in").clone())
        .tooltip(format!("Pet Gấu {}", version()))
        .menu(&menu)
        .on_menu_event(|app, e| {
            let shared = app.state::<Shared>();
            let id = e.id().as_ref();
            if let Some(clip) = id.strip_prefix("clip:") {
                return shared.send(Cmd::Clip(clip.to_string()));
            }
            match id {
                "pause" => shared.send(Cmd::TogglePause),
                "hide" => shared.send(Cmd::ToggleHide),
                "sign" => shared.send(Cmd::Sign(None)),
                "edit" => open_messages(app),
                "quit" => shared.send(Cmd::Quit),
                _ => {}
            }
        })
        .build(app)?;
    Ok(Tray { status, pause, hide })
}

fn main() {
    // --data-dir=<folder>  use another data folder (for testing)
    // --set=<key>=<value>  override a value of tinh-chinh.toml, repeatable
    let args: Vec<String> = std::env::args().skip(1).collect();
    let get = |p: &str| args.iter().filter_map(|a| a.strip_prefix(p).map(String::from)).collect::<Vec<_>>();
    let (data_dir, overrides) = (get("--data-dir=").pop(), get("--set="));

    tauri::Builder::default()
        // opening the app again brings a hidden bear back instead of adding a second one
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(s) = app.try_state::<Shared>() {
                s.send(Cmd::Unhide);
            }
        }))
        .invoke_handler(tauri::generate_handler![init, get_messages, save_messages, try_sign])
        .setup(move |app| {
            let dir = match data_dir {
                Some(d) => PathBuf::from(d),
                None => app.path().app_data_dir()?,
            };
            let files = Files::open(dir)?;
            let tune = files.tuning(&overrides);
            let (tx, rx) = mpsc::channel();
            app.manage(Shared {
                files,
                size: tune.size,
                scene: Mutex::new(None),
                monitors: Mutex::new(vec![]),
                tx: Mutex::new(tx),
            });
            let tray = build_tray(app)?;
            app.manage(tray);
            let handle = app.handle().clone();
            std::thread::spawn(move || live(handle, rx, tune));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Pet Gấu could not start")
        .run(|_, e| {
            // closing the editor, or hiding the bear, must not end the app
            if let RunEvent::ExitRequested { code: None, api, .. } = e {
                api.prevent_exit();
            }
        });
}
