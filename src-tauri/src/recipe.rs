//! The loot filter as a short list of choices, stored in `filter.json`.
//!
//! The app and the MCP server both edit this file. Every change goes through [`Recipe::check`].
//! `src/lib/filter/recipe.ts` has the same shape and turns it into filter rules.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    thread,
    time::Duration,
};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::{
    error::{Error, Result},
    paths,
};

const MAX_RULES: usize = 100;
const MAX_NAMES: usize = 200;
const MAX_BUILDS: usize = 30;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Recipe {
    pub name: String,
    pub strictness: Strictness,
    /// Ids of the built-in and own builds that are on.
    pub builds: Vec<String>,
    pub own_builds: Vec<OwnBuild>,
    pub highlight_at: f64,
    pub min_item_level: u32,
    pub resources: BTreeMap<String, Visibility>,
    pub rules: Vec<Rule>,
    pub auto_save: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum Strictness {
    Soft,
    Regular,
    SemiStrict,
    Strict,
    VeryStrict,
    UberStrict,
    UberPlusStrict,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum Visibility {
    /// Show everything NeverSink's filter shows.
    Show,
    /// Hide items worth less than highlightAt.
    Valuable,
    Hide,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum Action {
    Highlight,
    Show,
    Hide,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
pub enum Rarity {
    Normal,
    Magic,
    Rare,
    Unique,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum Color {
    #[default]
    Gold,
    Teal,
    Red,
    Blue,
    Purple,
    White,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Defence {
    /// Armour
    Ar,
    /// Evasion
    Ev,
    /// Energy shield
    Es,
}

/// A build the player or an AI app added.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OwnBuild {
    /// Leave empty for a new build. To change a build, use its id.
    #[serde(default)]
    pub id: String,
    /// A short name, such as "Lightning Spear Amazon".
    pub name: String,
    /// Weapon and off-hand classes it uses, from the options in get_filter.
    #[serde(default)]
    pub gear: Vec<String>,
    /// Defences it wears. Armour that has any other defence doesn't fit the build.
    #[serde(default)]
    pub defences: Vec<Defence>,
    /// Ids of the stats that matter most to it, from the options in get_filter.
    #[serde(default)]
    pub stats: Vec<String>,
    /// Exact names of the uniques it uses.
    #[serde(default)]
    pub uniques: Vec<String>,
}

/// A rule matches a drop when every condition that is set matches.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Rule {
    /// Leave empty when adding a rule. The app sets it.
    #[serde(default)]
    pub id: String,
    /// A few words for the player on what the rule is for.
    #[serde(default)]
    pub note: String,
    pub action: Action,
    /// Exact item names, from search_items. For a unique, use its base type and rarity Unique.
    #[serde(default)]
    pub items: Vec<String>,
    /// Exact item classes, such as "Rings".
    #[serde(default)]
    pub classes: Vec<String>,
    #[serde(default)]
    pub rarities: Vec<Rarity>,
    #[serde(default)]
    pub min_item_level: Option<u32>,
    #[serde(default)]
    pub min_stack_size: Option<u32>,
    #[serde(default)]
    pub min_quality: Option<u32>,
    #[serde(default)]
    pub min_sockets: Option<u32>,
    /// Used by highlight rules.
    #[serde(default)]
    pub color: Color,
    /// Play a sound. Used by highlight rules.
    #[serde(default)]
    pub sound: bool,
}

#[derive(Deserialize, Serialize)]
pub struct Resource {
    pub id: String,
    pub label: String,
    pub priced: bool,
}

#[derive(Deserialize)]
pub struct Gear {
    pub weapons: Vec<String>,
    pub offhands: Vec<String>,
}

/// Settings for a part of the game.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stage {
    pub id: String,
    pub strictness: Strictness,
    pub highlight_at: f64,
    pub min_item_level: u32,
}

#[derive(Deserialize, Serialize)]
pub struct Build {
    pub id: String,
    pub name: String,
    pub ascendancy: String,
}

/// Names and choices the filter can use, from the data files the UI uses too.
pub struct Catalog {
    pub builds: Vec<Build>,
    pub resources: Vec<Resource>,
    pub classes: Vec<String>,
    pub stages: Vec<Stage>,
    /// Stats a build can look for, by id.
    pub stats: BTreeMap<String, String>,
    pub gear: Gear,
    pub uniques: BTreeSet<String>,
    /// Item names the game accepts in a filter.
    pub names: BTreeSet<String>,
}

pub static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    #[derive(Deserialize)]
    struct Tiers {
        #[serde(rename = "filterTypes")]
        filter_types: BTreeSet<String>,
    }
    #[derive(Deserialize)]
    struct Base {
        /// Set when the base may not be in the game yet.
        u: Option<u8>,
    }
    fn read<T: serde::de::DeserializeOwned>(json: &str) -> T {
        serde_json::from_str(json).expect("bundled data is valid")
    }

    // The same rule as `isFilterType` in src/lib/gameData.ts.
    let tiers: Tiers = read(include_str!("../../src/data/tiers.json"));
    let bases: BTreeMap<String, Base> = read(include_str!("../../src/data/bases.json"));
    let mut names = tiers.filter_types;
    names.extend(bases.into_iter().filter_map(|(name, base)| {
        let crafted = name.starts_with("Runeforged ") || name.starts_with("Runemastered ");
        (base.u.is_none() && !crafted).then_some(name)
    }));
    Catalog {
        builds: read(include_str!("../../src/data/builds.json")),
        resources: read(include_str!("../../src/data/resources.json")),
        classes: read(include_str!("../../src/data/item-classes.json")),
        stages: read(include_str!("../../src/data/stages.json")),
        stats: read(include_str!("../../src/data/stats.json")),
        gear: read(include_str!("../../src/data/gear.json")),
        uniques: read::<BTreeMap<String, Vec<String>>>(include_str!("../../src/data/uniques.json"))
            .into_keys()
            .collect(),
        names,
    }
});

impl Default for Recipe {
    fn default() -> Self {
        Self {
            name: "Loot Advisor".into(),
            strictness: Strictness::SemiStrict,
            builds: CATALOG
                .builds
                .iter()
                .map(|build| build.id.clone())
                .collect(),
            own_builds: Vec::new(),
            highlight_at: 10.0,
            min_item_level: 75,
            resources: BTreeMap::new(),
            rules: Vec::new(),
            auto_save: false,
        }
    }
}

fn fail<T>(message: impl Into<String>) -> Result<T> {
    Err(Error::Message(message.into()))
}

impl Rule {
    fn check(&self) -> Result<()> {
        let id = &self.id;
        for name in &self.items {
            if !CATALOG.names.contains(name) {
                return fail(format!(
                    "{id}: the filter can't match an item called \"{name}\". Use an exact name from search_items."
                ));
            }
        }
        for class in &self.classes {
            if !CATALOG.classes.contains(class) {
                return fail(format!(
                    "{id}: \"{class}\" is not an item class. Classes: {}.",
                    CATALOG.classes.join(", ")
                ));
            }
        }
        if self.items.len() > MAX_NAMES {
            return fail(format!("{id}: a rule can name at most {MAX_NAMES} items."));
        }
        if self.items.is_empty() && self.classes.is_empty() {
            return fail(format!(
                "{id}: name at least one item or item class, so the rule doesn't match every drop."
            ));
        }
        if self.note.chars().count() > 120 || self.note.chars().any(char::is_control) {
            return fail(format!(
                "{id}: keep the note to one line of up to 120 characters."
            ));
        }
        Ok(())
    }
}

impl OwnBuild {
    fn check(&self) -> Result<()> {
        let name = &self.name;
        if name.trim().is_empty() || name.chars().count() > 60 || name.chars().any(char::is_control)
        {
            return fail("Give the build a name of up to 60 characters, on one line.");
        }
        for class in &self.gear {
            let gear = &CATALOG.gear;
            if !gear.weapons.contains(class) && !gear.offhands.contains(class) {
                return fail(format!(
                    "{name}: \"{class}\" is not a weapon or off-hand class. Classes: {}, {}.",
                    gear.weapons.join(", "),
                    gear.offhands.join(", ")
                ));
            }
        }
        for stat in &self.stats {
            if !CATALOG.stats.contains_key(stat) {
                return fail(format!("{name}: there is no stat with the id \"{stat}\"."));
            }
        }
        for unique in &self.uniques {
            if !CATALOG.uniques.contains(unique) {
                return fail(format!("{name}: there is no unique called \"{unique}\"."));
            }
        }
        if self.gear.is_empty() && self.stats.is_empty() && self.uniques.is_empty() {
            return fail(format!(
                "{name}: choose at least one weapon, stat or unique."
            ));
        }
        Ok(())
    }
}

impl Recipe {
    fn has_build(&self, id: &str) -> bool {
        CATALOG.builds.iter().any(|build| build.id == id)
            || self.own_builds.iter().any(|build| build.id == id)
    }

    pub fn check(&self) -> Result<()> {
        if self.own_builds.len() > MAX_BUILDS {
            return fail(format!("You can add at most {MAX_BUILDS} builds."));
        }
        let mut own = BTreeSet::new();
        for build in &self.own_builds {
            // The prefix keeps own ids apart from those of the built-in builds.
            if !build.id.starts_with("own-") || !own.insert(&build.id) {
                return fail("Every own build needs its own id, starting with \"own-\".");
            }
            build.check()?;
        }
        for id in &self.builds {
            if !self.has_build(id) {
                return fail(format!("There is no build with the id \"{id}\"."));
            }
        }
        for (id, visibility) in &self.resources {
            let Some(resource) = CATALOG.resources.iter().find(|resource| resource.id == *id)
            else {
                return fail(format!("There is no resource with the id \"{id}\"."));
            };
            if *visibility == Visibility::Valuable && !resource.priced {
                return fail(format!(
                    "{} have no prices. Use show or hide.",
                    resource.label
                ));
            }
        }
        if !(self.highlight_at.is_finite() && self.highlight_at >= 0.01) {
            return fail("highlightAt must be at least 0.01 exalted.");
        }
        if !(1..=100).contains(&self.min_item_level) {
            return fail("minItemLevel must be from 1 to 100.");
        }
        if self.rules.len() > MAX_RULES {
            return fail(format!(
                "The filter can have at most {MAX_RULES} own rules."
            ));
        }
        let mut ids = BTreeSet::new();
        for rule in &self.rules {
            if rule.id.is_empty() || !ids.insert(&rule.id) {
                return fail("Every rule needs its own id.");
            }
            rule.check()?;
        }
        Ok(())
    }

    /// Adds a rule in front of the others, so it wins over them, and returns its id.
    pub fn add_rule(&mut self, mut rule: Rule) -> String {
        let last = self
            .rules
            .iter()
            .filter_map(|rule| rule.id.strip_prefix("rule-")?.parse::<u32>().ok())
            .max()
            .unwrap_or(0);
        rule.id = format!("rule-{}", last + 1);
        let id = rule.id.clone();
        self.rules.insert(0, rule);
        id
    }

    /// Adds a build and turns it on, or replaces the one with the same id.
    pub fn put_build(&mut self, mut build: OwnBuild) -> Result<()> {
        if build.id.is_empty() {
            let slug = build
                .name
                .to_lowercase()
                .split(|letter: char| !letter.is_ascii_alphanumeric())
                .filter(|word| !word.is_empty())
                .collect::<Vec<_>>()
                .join("-");
            let slug = if slug.is_empty() { "build" } else { &slug };
            build.id = (1..)
                .map(|count| match count {
                    1 => format!("own-{slug}"),
                    _ => format!("own-{slug}-{count}"),
                })
                .find(|id| !self.has_build(id))
                .expect("a free id exists");
            self.builds.push(build.id.clone());
            self.own_builds.push(build);
            return Ok(());
        }
        match self.own_builds.iter_mut().find(|old| old.id == build.id) {
            Some(old) => *old = build,
            None => {
                return fail(format!(
                    "There is no own build with the id \"{}\". Built-in builds can't be changed.",
                    build.id
                ));
            }
        }
        Ok(())
    }

    pub fn remove_build(&mut self, id: &str) -> Result<()> {
        let before = self.own_builds.len();
        self.own_builds.retain(|build| build.id != id);
        if self.own_builds.len() == before {
            return fail(format!(
                "There is no own build with the id \"{id}\". To turn off a built-in build, use update_filter."
            ));
        }
        self.builds.retain(|other| other != id);
        Ok(())
    }

    pub fn load_from(path: &Path) -> Result<Self> {
        match fs::read_to_string(path) {
            Ok(text) => Ok(serde_json::from_str(&text)?),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Self::default()),
            Err(error) => Err(error.into()),
        }
    }

    /// Checks and stores the recipe. Returns the text that was written.
    pub fn save_to(&self, path: &Path) -> Result<String> {
        self.check()?;
        if let Some(folder) = path.parent() {
            fs::create_dir_all(folder)?;
        }
        let text = serde_json::to_string_pretty(self)?;
        // The other program may read at any time, so replace the file in one step.
        let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
        fs::write(&temporary, &text)?;
        fs::rename(&temporary, path)?;
        Ok(text)
    }
}

pub fn file() -> Result<PathBuf> {
    Ok(paths::config()?.join("filter.json"))
}

/// What the app itself last read or wrote, to tell its own changes from outside ones.
#[derive(Default)]
pub struct LastKnown(Mutex<Option<String>>);

#[tauri::command]
pub fn load_recipe(last: tauri::State<'_, LastKnown>) -> Result<Recipe> {
    let path = file()?;
    let mut last = last.0.lock().expect("not poisoned");
    *last = fs::read_to_string(&path).ok();
    Recipe::load_from(&path)
}

#[tauri::command]
pub fn save_recipe(recipe: Recipe, last: tauri::State<'_, LastKnown>) -> Result<()> {
    // Held while writing, so the watcher can't see the file before `last` is up to date.
    let mut last = last.0.lock().expect("not poisoned");
    *last = Some(recipe.save_to(&file()?)?);
    Ok(())
}

/// Tells the UI when another program changes the recipe.
pub fn watch(app: AppHandle) {
    thread::spawn(move || {
        let Ok(path) = file() else { return };
        loop {
            thread::sleep(Duration::from_millis(300));
            let state = app.state::<LastKnown>();
            let mut last = state.0.lock().expect("not poisoned");
            let Ok(text) = fs::read_to_string(&path) else {
                continue;
            };
            if last.as_ref() == Some(&text) {
                continue;
            }
            // Leave a file alone that someone broke by hand. The app keeps its last good recipe.
            let recipe = serde_json::from_str::<Recipe>(&text)
                .ok()
                .filter(|recipe| recipe.check().is_ok());
            *last = Some(text);
            drop(last);
            if let Some(recipe) = recipe {
                let _ = app.emit("recipe-changed", recipe);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rule(json: &str) -> Rule {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn the_default_recipe_is_valid() {
        Recipe::default().check().unwrap();
        assert_eq!(
            serde_json::from_str::<Recipe>("{}").unwrap(),
            Recipe::default()
        );
    }

    #[test]
    fn new_rules_go_first_with_a_fresh_id() {
        let mut recipe = Recipe::default();
        recipe.add_rule(rule(r#"{"action":"hide","classes":["Rings"]}"#));
        let id = recipe.add_rule(rule(
            r#"{"id":"rule-1","action":"highlight","items":["Divine Orb"]}"#,
        ));
        assert_eq!(id, "rule-2");
        assert_eq!(recipe.rules[0].id, "rule-2");
        recipe.check().unwrap();
    }

    #[test]
    fn rejects_what_would_break_the_filter() {
        for (json, reason) in [
            (
                r#"{"action":"hide","items":["Divine Orbb"]}"#,
                "Divine Orbb",
            ),
            (r#"{"action":"hide","items":["\"\nHide"]}"#, "can't match"),
            (
                r#"{"action":"hide","classes":["Ring"]}"#,
                "not an item class",
            ),
            (r#"{"action":"hide"}"#, "every drop"),
            (
                r#"{"action":"hide","classes":["Rings"],"note":"a\nHide"}"#,
                "one line",
            ),
        ] {
            let mut recipe = Recipe::default();
            recipe.add_rule(rule(json));
            let error = recipe.check().unwrap_err().to_string();
            assert!(error.contains(reason), "{error}");
        }
    }

    #[test]
    fn own_builds_can_be_added_changed_and_removed() {
        let build = |json: &str| serde_json::from_str::<OwnBuild>(json).unwrap();
        let mut recipe = Recipe::default();
        let spear = r#"{"name":"Spear Amazon","gear":["Spears"],"stats":["attackSpeed"]}"#;
        recipe.put_build(build(spear)).unwrap();
        recipe.put_build(build(spear)).unwrap();
        let ids: Vec<_> = recipe.own_builds.iter().map(|build| &build.id).collect();
        assert_eq!(ids, ["own-spear-amazon", "own-spear-amazon-2"]);
        assert!(recipe.builds.contains(&"own-spear-amazon".to_string()));
        recipe.check().unwrap();
        recipe
            .put_build(build(
                r#"{"id":"own-spear-amazon","name":"Amazon","uniques":["Mageblood"]}"#,
            ))
            .unwrap();
        assert_eq!(recipe.own_builds[0].name, "Amazon");
        recipe.remove_build("own-spear-amazon").unwrap();
        recipe.check().unwrap();
        assert!(recipe.remove_build("acolyte-ice-shot").is_err());
        for bad in [
            r#"{"name":"A","gear":["Rings"]}"#,
            r#"{"name":"A","stats":["nope"]}"#,
            r#"{"name":"A","uniques":["Magebloood"]}"#,
            r#"{"name":"A\nHide","gear":["Spears"]}"#,
            r#"{"name":"A"}"#,
        ] {
            let mut recipe = Recipe::default();
            recipe.put_build(build(bad)).unwrap();
            assert!(recipe.check().is_err(), "{bad}");
        }
    }

    #[test]
    fn the_default_is_the_endgame_stage() {
        let recipe = Recipe::default();
        let stage = CATALOG.stages.iter().find(|s| s.id == "endgame").unwrap();
        assert_eq!(stage.strictness, recipe.strictness);
        assert_eq!(stage.highlight_at, recipe.highlight_at);
        assert_eq!(stage.min_item_level, recipe.min_item_level);
    }

    #[test]
    fn checks_builds_resources_and_numbers() {
        let mut recipe = Recipe {
            builds: vec!["nope".into()],
            ..Recipe::default()
        };
        assert!(recipe.check().is_err());
        recipe = Recipe::default();
        recipe.resources.insert("gold".into(), Visibility::Valuable);
        assert!(recipe.check().is_err());
        recipe = Recipe {
            highlight_at: f64::NAN,
            ..Recipe::default()
        };
        assert!(recipe.check().is_err());
    }

    #[test]
    fn survives_a_round_trip_and_keeps_a_broken_file() {
        let folder = std::env::temp_dir().join(format!("poe2-recipe-{}", std::process::id()));
        let path = folder.join("filter.json");
        assert_eq!(Recipe::load_from(&path).unwrap(), Recipe::default());
        let mut recipe = Recipe::default();
        recipe.add_rule(rule(
            r#"{"action":"highlight","items":["Divine Orb"],"minStackSize":2}"#,
        ));
        recipe.save_to(&path).unwrap();
        assert_eq!(Recipe::load_from(&path).unwrap(), recipe);
        fs::write(&path, "{oops").unwrap();
        assert!(Recipe::load_from(&path).is_err());
        fs::remove_dir_all(folder).unwrap();
    }
}
