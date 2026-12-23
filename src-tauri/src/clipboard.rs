//! Watches the clipboard for item text that Path of Exile 2 writes on Ctrl+C.
//!
//! Only text that starts with `Item Class:` is passed on. Everything else is dropped here.

use std::{
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::Duration,
};

use tauri::{AppHandle, Emitter, Manager};

const POLL: Duration = Duration::from_millis(250);
const ITEM_PREFIX: &str = "Item Class:";
pub const EVENT: &str = "item-copied";

pub struct Watching(pub AtomicBool);

pub fn is_item_text(text: &str) -> bool {
    text.trim_start().starts_with(ITEM_PREFIX)
}

/// Changes every time anything is copied, so copying an identical item twice still counts.
#[cfg(windows)]
fn sequence() -> Option<u32> {
    // SAFETY: takes no arguments and has no preconditions.
    Some(unsafe { windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber() })
}

#[cfg(not(windows))]
fn sequence() -> Option<u32> {
    None
}

pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        let Ok(mut clipboard) = arboard::Clipboard::new() else {
            eprintln!("clipboard is not available; paste items instead");
            return;
        };
        let mut last_sequence = sequence();
        let mut last_text = clipboard.get_text().unwrap_or_default();

        loop {
            thread::sleep(POLL);
            let now = sequence();
            if now.is_some() && now == last_sequence {
                continue;
            }
            // Another program can hold the clipboard open. Leave the sequence alone and retry.
            let text = match clipboard.get_text() {
                Ok(text) => text,
                Err(arboard::Error::ClipboardOccupied) => continue,
                Err(_) => {
                    last_sequence = now;
                    continue;
                }
            };
            last_sequence = now;
            if now.is_none() && text == last_text {
                continue;
            }
            last_text.clone_from(&text);

            let watching = app.state::<Watching>().0.load(Ordering::Relaxed);
            if watching && is_item_text(&text) {
                let _ = app.emit(EVENT, text);
            }
        }
    });
}

#[tauri::command]
pub fn set_watching(enabled: bool, state: tauri::State<'_, Watching>) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_item_text_passes() {
        assert!(is_item_text("Item Class: Rings\r\nRarity: Rare"));
        assert!(!is_item_text("my password"));
        assert!(!is_item_text("look: Item Class: Rings"));
    }
}
