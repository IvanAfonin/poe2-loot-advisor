mod clipboard;
mod error;
mod filter;
mod items;
pub mod mcp;
mod overlay;
mod paths;
mod prices;
mod recipe;

use std::sync::atomic::AtomicBool;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // Reopens the window where it was, such as on a second monitor.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::POSITION | StateFlags::SIZE | StateFlags::MAXIMIZED)
                .with_denylist(&[overlay::LABEL])
                .build(),
        )
        .manage(clipboard::Watching(AtomicBool::new(false)))
        .manage(recipe::LastKnown::default())
        .manage(overlay::Shown::default())
        .manage(items::Taking::default())
        .setup(|app| {
            overlay::create(app.handle())?;
            items::watch(app.handle().clone());
            recipe::watch(app.handle().clone());
            #[cfg(windows)]
            clipboard::spawn(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // The hidden overlay would otherwise keep the app running.
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            clipboard::set_watching,
            items::publish_items,
            items::take_item_changes,
            overlay::show_overlay,
            filter::save_filter,
            prices::fetch_leagues,
            prices::fetch_prices,
            recipe::load_recipe,
            recipe::save_recipe,
            mcp::mcp_program,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
