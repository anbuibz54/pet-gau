//! Everything that differs per operating system. A new platform implements the
//! same two functions; nothing else in the app calls the OS directly.
//!
//! - `pointer(app)`: pointer position in physical pixels, without reading keys
//!   or installing an input hook.
//! - `prepare_overlay(window)`: last touches so the overlay never takes focus.

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(not(windows))]
mod other;
#[cfg(not(windows))]
pub use other::*;
