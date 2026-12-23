//! Shares the player's copied items with AI apps.
//!
//! The UI owns the items. It publishes a readable copy to `items.json`, which the MCP server reads.
//! Changes go the other way as small request files, which the UI picks up, applies and publishes.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter};

use crate::{
    error::{Error, Result},
    paths,
};

/// A change to one item. Only the fields that are set change.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemChange {
    /// The item's id, from get_items.
    pub id: String,
    /// Put it on the sell list, or take it off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selling: Option<bool>,
    /// The player's own asking price in Exalted Orbs, for the whole stack. 0 removes it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub price_exalted: Option<f64>,
    /// Mark it as sold, or as not sold after all.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sold: Option<bool>,
    /// What it sold for in Exalted Orbs. Without it, the asking price counts.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sold_for_exalted: Option<f64>,
}

impl ItemChange {
    pub fn check(&self) -> Result<()> {
        for amount in [self.price_exalted, self.sold_for_exalted]
            .into_iter()
            .flatten()
        {
            if !amount.is_finite() || amount < 0.0 {
                return Err(Error::Message("Prices can't be negative.".into()));
            }
        }
        if self.sold_for_exalted.is_some() && self.sold != Some(true) {
            return Err(Error::Message(
                "Set sold to true to record what it sold for.".into(),
            ));
        }
        if self.selling.is_none() && self.price_exalted.is_none() && self.sold.is_none() {
            return Err(Error::Message("There is nothing to change.".into()));
        }
        Ok(())
    }
}

/// The files the app and the MCP server share.
#[derive(Clone)]
pub struct Shared {
    folder: PathBuf,
}

impl Shared {
    pub fn new() -> Result<Self> {
        Ok(Self {
            folder: paths::config()?,
        })
    }

    #[cfg(test)]
    pub fn at(folder: PathBuf) -> Self {
        Self { folder }
    }

    fn requests(&self) -> PathBuf {
        self.folder.join("item-requests")
    }

    /// What the app published last. None when it never ran.
    pub fn read(&self) -> Result<Option<Value>> {
        match fs::read_to_string(self.folder.join("items.json")) {
            Ok(text) => Ok(Some(serde_json::from_str(&text)?)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    pub fn publish(&self, items: &Value) -> Result<()> {
        write(&self.folder.join("items.json"), &items.to_string())
    }

    /// Leaves a change for the app. The file disappears when the app takes it.
    pub fn request(&self, change: &ItemChange) -> Result<PathBuf> {
        change.check()?;
        let time = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_nanos());
        let path = self
            .requests()
            .join(format!("{time:030}-{}.json", std::process::id()));
        write(&path, &serde_json::to_string(change)?)?;
        Ok(path)
    }

    fn waiting(&self) -> Vec<PathBuf> {
        let mut files: Vec<_> = fs::read_dir(self.requests())
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                path.extension()
                    .is_some_and(|extension| extension == "json")
            })
            .collect();
        files.sort();
        files
    }

    /// Takes all waiting changes, oldest first. Broken files are dropped.
    pub fn take(&self) -> Vec<ItemChange> {
        self.waiting()
            .into_iter()
            .filter_map(|path| {
                let text = fs::read_to_string(&path);
                fs::remove_file(&path).ok()?;
                serde_json::from_str::<ItemChange>(&text.ok()?)
                    .ok()
                    .filter(|change| change.check().is_ok())
            })
            .collect()
    }
}

/// Replaces the file in one step, because the other program may read at any time.
fn write(path: &Path, text: &str) -> Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&temporary, text)?;
    fs::rename(&temporary, path)?;
    Ok(())
}

/// Keeps two calls from taking the same change.
#[derive(Default)]
pub struct Taking(Mutex<()>);

#[tauri::command]
pub fn publish_items(items: Value) -> Result<()> {
    Shared::new()?.publish(&items)
}

#[tauri::command]
pub fn take_item_changes(taking: tauri::State<'_, Taking>) -> Result<Vec<ItemChange>> {
    let _guard = taking.0.lock().expect("not poisoned");
    Ok(Shared::new()?.take())
}

/// Tells the UI when changes are waiting. It repeats until the UI has taken them.
pub fn watch(app: AppHandle) {
    thread::spawn(move || {
        let Ok(shared) = Shared::new() else { return };
        loop {
            thread::sleep(Duration::from_millis(300));
            if !shared.waiting().is_empty() {
                let _ = app.emit("item-changes", ());
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(json: &str) -> ItemChange {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn changes_arrive_once_and_in_order() {
        let folder = std::env::temp_dir().join(format!("poe2-items-{}", std::process::id()));
        let shared = Shared::at(folder.clone());
        assert!(shared.read().unwrap().is_none());
        assert!(shared.take().is_empty());
        let first = change(r#"{"id":"a","priceExalted":5}"#);
        let second = change(r#"{"id":"a","sold":true}"#);
        let file = shared.request(&first).unwrap();
        thread::sleep(Duration::from_millis(1));
        shared.request(&second).unwrap();
        fs::write(folder.join("item-requests/broken.json"), "{").unwrap();
        assert_eq!(shared.take(), [first, second]);
        assert!(!file.exists());
        assert!(shared.take().is_empty());
        shared.publish(&serde_json::json!({"items": []})).unwrap();
        assert!(shared.read().unwrap().is_some());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn refuses_changes_that_make_no_sense() {
        for json in [
            r#"{"id":"a"}"#,
            r#"{"id":"a","priceExalted":-1}"#,
            r#"{"id":"a","soldForExalted":5}"#,
        ] {
            assert!(change(json).check().is_err(), "{json}");
        }
    }
}
