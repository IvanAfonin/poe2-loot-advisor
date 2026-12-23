//! Reads items that the player copies from Path of Exile 2 with Ctrl+C.
//!
//! GGG allows one clipboard read per manual key press, so the clipboard is read once after the
//! player presses Ctrl+C while the game is the active window, and at no other time. Text that is
//! not an item is dropped here.

use std::sync::atomic::{AtomicBool, Ordering};

/// Whether "Read copied items" is on. Starts off until the UI sends the saved setting.
pub struct Watching(pub AtomicBool);

#[tauri::command]
pub fn set_watching(enabled: bool, state: tauri::State<'_, Watching>) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[cfg(windows)]
pub use watcher::spawn;

#[cfg(any(windows, test))]
fn is_item_text(text: &str) -> bool {
    text.trim_start().starts_with("Item Class:")
}

/// Decides when to read. Kept apart from the Windows calls so it can be tested anywhere.
#[cfg(any(windows, test))]
mod trigger {
    /// How many ticks the game gets to fill the clipboard after a key press.
    const PATIENCE: u32 = 20;

    #[derive(Clone, Copy)]
    pub struct Tick {
        /// Ctrl+C is down, or went down since the last tick.
        pub copy_pressed: bool,
        /// Windows' count of clipboard changes. Asking for it does not read the clipboard.
        pub sequence: u32,
    }

    #[derive(Default)]
    pub struct Trigger {
        last: Option<Tick>,
        /// The change count from before the key press, and the ticks left to wait.
        waiting: Option<(u32, u32)>,
        ready: bool,
    }

    impl Trigger {
        /// Call when the switch is off or another window is active.
        pub fn reset(&mut self) {
            *self = Self::default();
        }

        /// Returns true when the clipboard should be read, at most once per key press.
        pub fn step(&mut self, tick: Tick) -> bool {
            // The first tick after a reset only records the state. A key that was already down
            // was pressed in another window.
            let Some(last) = self.last.replace(tick) else {
                return false;
            };
            if tick.copy_pressed && !last.copy_pressed {
                self.waiting = Some((last.sequence, PATIENCE));
                self.ready = false;
            }
            if self.ready {
                self.ready = false;
                return true;
            }
            if let Some((before, ticks)) = self.waiting {
                if tick.sequence != before {
                    // Read on the next tick, when the game has finished writing.
                    self.waiting = None;
                    self.ready = true;
                } else {
                    self.waiting = ticks.checked_sub(1).map(|left| (before, left));
                }
            }
            false
        }
    }
}

#[cfg(windows)]
mod watcher {
    use std::{sync::atomic::Ordering, thread, time::Duration};

    use tauri::{AppHandle, Emitter, Manager};
    use windows_sys::Win32::{
        System::DataExchange::GetClipboardSequenceNumber,
        UI::{
            Input::KeyboardAndMouse::{GetAsyncKeyState, VK_CONTROL},
            WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW},
        },
    };

    use super::{
        Watching, is_item_text,
        trigger::{Tick, Trigger},
    };

    const TICK: Duration = Duration::from_millis(25);
    const GAME_TITLE: &str = "Path of Exile 2";
    const VK_C: i32 = b'C' as i32;

    fn game_is_active() -> bool {
        let mut title = [0u16; 64];
        // SAFETY: the buffer outlives the call and its length is passed along. A null window
        // handle is allowed and gives an empty title.
        let length = unsafe {
            GetWindowTextW(
                GetForegroundWindow(),
                title.as_mut_ptr(),
                title.len() as i32,
            )
        };
        String::from_utf16_lossy(&title[..length.max(0) as usize]) == GAME_TITLE
    }

    fn tick() -> Tick {
        // SAFETY: neither function has preconditions.
        unsafe {
            // Any set bit means the key is down or was pressed since the last call.
            let copy = GetAsyncKeyState(VK_C) != 0;
            let control = GetAsyncKeyState(i32::from(VK_CONTROL)) != 0;
            Tick {
                copy_pressed: copy && control,
                sequence: GetClipboardSequenceNumber(),
            }
        }
    }

    pub fn spawn(app: AppHandle) {
        thread::spawn(move || {
            let mut trigger = Trigger::default();
            loop {
                thread::sleep(TICK);
                let on = app.state::<Watching>().0.load(Ordering::Relaxed);
                if !on || !game_is_active() {
                    trigger.reset();
                    continue;
                }
                if !trigger.step(tick()) {
                    continue;
                }
                let text = arboard::Clipboard::new().and_then(|mut clipboard| clipboard.get_text());
                if let Ok(text) = text
                    && is_item_text(&text)
                {
                    let _ = app.emit("item-copied", text);
                }
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::{
        is_item_text,
        trigger::{Tick, Trigger},
    };

    /// Runs (Ctrl+C pressed, clipboard change count) ticks and counts the reads.
    fn reads(trigger: &mut Trigger, ticks: &[(bool, u32)]) -> usize {
        ticks
            .iter()
            .filter(|(copy_pressed, sequence)| {
                trigger.step(Tick {
                    copy_pressed: *copy_pressed,
                    sequence: *sequence,
                })
            })
            .count()
    }

    #[test]
    fn reads_once_per_key_press() {
        let mut trigger = Trigger::default();
        let press = [
            (false, 1),
            (true, 1),
            (true, 2),
            (true, 2),
            (true, 2),
            (false, 2),
            (false, 2),
        ];
        assert_eq!(reads(&mut trigger, &press), 1);
        // The same item again: only the change count tells the two copies apart.
        assert_eq!(
            reads(
                &mut trigger,
                &[(true, 2), (false, 3), (false, 3), (false, 3)]
            ),
            1
        );
    }

    #[test]
    fn reads_when_the_game_is_faster_than_a_tick() {
        assert_eq!(
            reads(
                &mut Trigger::default(),
                &[(false, 1), (true, 2), (false, 2), (false, 2)]
            ),
            1
        );
    }

    #[test]
    fn holding_the_keys_or_several_writes_still_reads_once() {
        let held = [
            (false, 1),
            (true, 2),
            (true, 3),
            (true, 4),
            (true, 5),
            (true, 6),
        ];
        assert_eq!(reads(&mut Trigger::default(), &held), 1);
    }

    #[test]
    fn never_reads_without_a_key_press() {
        let changes = [(false, 1), (false, 2), (false, 3), (false, 4)];
        assert_eq!(reads(&mut Trigger::default(), &changes), 0);
    }

    #[test]
    fn ignores_keys_pressed_before_the_game_was_active() {
        let mut trigger = Trigger::default();
        assert_eq!(
            reads(&mut trigger, &[(true, 1), (true, 2), (true, 2), (false, 2)]),
            0
        );
        reads(&mut trigger, &[(true, 2), (true, 3)]);
        trigger.reset();
        assert_eq!(
            reads(&mut trigger, &[(false, 3), (false, 3), (false, 3)]),
            0
        );
    }

    #[test]
    fn gives_up_when_nothing_was_copied() {
        let mut trigger = Trigger::default();
        reads(&mut trigger, &[(false, 1), (true, 1)]);
        reads(&mut trigger, &[(false, 1); 30]);
        assert_eq!(
            reads(&mut trigger, &[(false, 2), (false, 2), (false, 2)]),
            0
        );
    }

    #[test]
    fn only_item_text_passes() {
        assert!(is_item_text("Item Class: Rings\r\nRarity: Rare"));
        assert!(!is_item_text("my password"));
        assert!(!is_item_text("look: Item Class: Rings"));
    }
}
