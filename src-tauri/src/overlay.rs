//! The small advice window on top of the game.
//!
//! It is an ordinary window of this app that other windows can't cover. Clicks go through it and
//! it never takes the focus, so it doesn't get in the way of the game or interact with it.

use std::{
    sync::atomic::{AtomicU64, Ordering},
    thread,
    time::Duration,
};

use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use crate::error::Result;

pub const LABEL: &str = "overlay";
const WIDTH: f64 = 340.0;
const HEIGHT: f64 = 140.0;
/// Distance from the mouse pointer, so the item's own tooltip stays readable.
const GAP: f64 = 24.0;
const VISIBLE_FOR: Duration = Duration::from_secs(6);

/// Counts the times the overlay was shown, so an old timer can't hide newer advice.
#[derive(Default)]
pub struct Shown(AtomicU64);

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("PoE2 Loot Advisor overlay")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()?;
    Ok(())
}

/// Where the overlay goes on one axis: after the pointer, or before it when there is no room.
fn place(pointer: f64, size: f64, gap: f64, start: f64, end: f64) -> f64 {
    let after = pointer + gap;
    let position = if after + size <= end {
        after
    } else {
        pointer - gap - size
    };
    position.clamp(start, (end - size).max(start))
}

fn move_to_pointer(window: &WebviewWindow) -> tauri::Result<()> {
    let pointer = window.cursor_position()?;
    let Some(monitor) = window.monitor_from_point(pointer.x, pointer.y)? else {
        return Ok(());
    };
    let scale = monitor.scale_factor();
    let (start, size) = (monitor.position(), monitor.size());
    let (left, top) = (f64::from(start.x), f64::from(start.y));
    let x = place(
        pointer.x,
        WIDTH * scale,
        GAP * scale,
        left,
        left + f64::from(size.width),
    );
    let y = place(
        pointer.y,
        HEIGHT * scale,
        GAP * scale,
        top,
        top + f64::from(size.height),
    );
    window.set_position(PhysicalPosition::new(x, y))
}

/// Shows advice next to the mouse pointer for a few seconds.
#[tauri::command]
pub async fn show_overlay(app: AppHandle, advice: serde_json::Value) -> Result<()> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    app.emit_to(LABEL, "advice", advice)?;
    move_to_pointer(&window)?;
    window.show()?;
    // On Linux this needs a window that has been shown.
    window.set_ignore_cursor_events(true)?;

    let count = app.state::<Shown>().0.fetch_add(1, Ordering::Relaxed) + 1;
    thread::spawn(move || {
        thread::sleep(VISIBLE_FOR);
        if app.state::<Shown>().0.load(Ordering::Relaxed) == count {
            let _ = window.hide();
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::place;

    #[test]
    fn stays_on_the_screen_and_off_the_pointer() {
        assert_eq!(place(100.0, 300.0, 20.0, 0.0, 1000.0), 120.0);
        assert_eq!(place(900.0, 300.0, 20.0, 0.0, 1000.0), 580.0);
        // A second screen on the left has negative positions.
        assert_eq!(place(-50.0, 300.0, 20.0, -1000.0, 0.0), -370.0);
        // Too small for either side.
        assert_eq!(place(100.0, 300.0, 20.0, 0.0, 310.0), 0.0);
    }
}
