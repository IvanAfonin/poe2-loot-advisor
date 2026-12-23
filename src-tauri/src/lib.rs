mod clipboard;
mod error;
mod filter;
mod prices;

use std::sync::atomic::AtomicBool;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(clipboard::Watching(AtomicBool::new(false)))
        .setup(|app| {
            #[cfg(windows)]
            clipboard::spawn(app.handle().clone());
            #[cfg(not(windows))]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            clipboard::set_watching,
            filter::save_filter,
            prices::fetch_leagues,
            prices::fetch_prices,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
