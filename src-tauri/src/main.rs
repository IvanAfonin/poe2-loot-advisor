// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // AI apps start the program this way to edit the loot filter. No window opens.
    if std::env::args().nth(1).as_deref() == Some("--mcp") {
        if let Err(error) = poe2_loot_advisor_lib::mcp::run() {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
    poe2_loot_advisor_lib::run()
}
