//! Fallback through Tauri's own cross-platform calls. Not yet run on macOS;
//! see README, "macOS sau này".

use tauri::{AppHandle, WebviewWindow};

pub fn pointer(app: &AppHandle) -> Option<(f64, f64)> {
    app.cursor_position().ok().map(|p| (p.x, p.y))
}

pub fn prepare_overlay(_window: &WebviewWindow) {}
