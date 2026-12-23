mod clipboard;
mod error;
mod filter;
pub mod mcp;
mod paths;
mod prices;
mod recipe;

use std::sync::atomic::AtomicBool;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(clipboard::Watching(AtomicBool::new(false)))
        .manage(recipe::LastKnown::default())
        .setup(|app| {
            recipe::watch(app.handle().clone());
            #[cfg(windows)]
            clipboard::spawn(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            clipboard::set_watching,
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
