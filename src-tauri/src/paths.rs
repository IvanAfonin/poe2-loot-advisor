//! Where the app keeps its files. The MCP server runs without a Tauri app, so these paths come
//! from the system directly.

use std::path::PathBuf;

use crate::error::{Error, Result};

const APP_ID: &str = "com.ivanafonin.poe2lootadvisor";

pub fn config() -> Result<PathBuf> {
    folder(dirs::config_dir())
}

pub fn cache() -> Result<PathBuf> {
    folder(dirs::cache_dir())
}

fn folder(base: Option<PathBuf>) -> Result<PathBuf> {
    base.map(|path| path.join(APP_ID))
        .ok_or_else(|| Error::Message("This computer has no folder for app data.".into()))
}
