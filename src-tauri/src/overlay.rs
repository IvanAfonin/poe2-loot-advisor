//! The small advice window on top of the game.
//!
//! It is a plain Windows window without a browser in it, so it needs no graphics card time while
//! the game runs. Clicks go through it and it never takes the focus, so it doesn't get in the way
//! of the game or interact with it.

use serde::Deserialize;

use crate::error::Result;

#[cfg(windows)]
mod window;

#[cfg(windows)]
pub use window::spawn;

/// What the overlay shows. The UI works it out.
#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Debug, Clone, Deserialize)]
pub struct Advice {
    pub verdict: String,
    /// The verdict as the player reads it.
    pub label: String,
    pub name: String,
    pub rarity: String,
    pub value: Option<String>,
    pub reason: String,
}

/// Where the overlay goes on one axis: after the pointer, or before it when there is no room.
#[cfg(any(windows, test))]
fn place(pointer: i32, size: i32, gap: i32, start: i32, end: i32) -> i32 {
    let after = pointer + gap;
    let position = if after + size <= end {
        after
    } else {
        pointer - gap - size
    };
    position.clamp(start, (end - size).max(start))
}

/// Shows advice next to the mouse pointer for a few seconds.
#[tauri::command]
pub fn show_overlay(advice: Advice) -> Result<()> {
    #[cfg(windows)]
    window::show(advice);
    #[cfg(not(windows))]
    drop(advice);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::place;

    #[test]
    fn stays_on_the_screen_and_off_the_pointer() {
        assert_eq!(place(100, 300, 20, 0, 1000), 120);
        assert_eq!(place(900, 300, 20, 0, 1000), 580);
        // A second screen on the left has negative positions.
        assert_eq!(place(-50, 300, 20, -1000, 0), -370);
        // Too small for either side.
        assert_eq!(place(100, 300, 20, 0, 310), 0);
    }
}
