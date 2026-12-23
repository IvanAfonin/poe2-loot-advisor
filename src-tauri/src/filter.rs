//! Writes the generated loot filter into the game's filter folder.

use std::{fs, path::PathBuf};

use tauri::{AppHandle, Manager};

use crate::error::{Error, Result};

/// First line of every filter we generate. A file without it belongs to the user.
const MARKER: &str = "# PoE2 Loot Advisor filter";

fn folder(app: &AppHandle) -> Result<PathBuf> {
    Ok(app
        .path()
        .document_dir()
        .map_err(|_| Error::Message("Your Documents folder couldn't be found.".into()))?
        .join("My Games")
        .join("Path of Exile 2"))
}

fn file_name(name: &str) -> Result<String> {
    let name = name.trim().trim_end_matches(".filter").trim_end();
    let valid = !name.is_empty()
        && name.len() <= 60
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_'));
    if valid {
        Ok(format!("{name}.filter"))
    } else {
        Err(Error::Message(
            "Use only letters, numbers, spaces, - and _ in the filter name.".into(),
        ))
    }
}

#[tauri::command]
pub fn save_filter(app: AppHandle, name: String, contents: String) -> Result<String> {
    if !contents.starts_with(MARKER) {
        return Err(Error::Message("This is not a generated filter.".into()));
    }
    let folder = folder(&app)?;
    fs::create_dir_all(&folder)?;
    let path = folder.join(file_name(&name)?);

    if path.exists() && !fs::read_to_string(&path)?.starts_with(MARKER) {
        return Err(Error::Message(format!(
            "{} already exists and was not made by this app. Pick another name.",
            path.display()
        )));
    }

    // Write next to the target and rename, so the game never reads half a filter.
    let temporary = path.with_extension("filter.tmp");
    fs::write(&temporary, contents)?;
    fs::rename(&temporary, &path)?;
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cannot_leave_the_folder() {
        assert_eq!(file_name("Loot Advisor").unwrap(), "Loot Advisor.filter");
        assert_eq!(file_name("mine.filter").unwrap(), "mine.filter");
        for bad in ["", "../x", "a/b", "a\\b", "C:x", ".."] {
            assert!(file_name(bad).is_err(), "{bad}");
        }
    }
}
