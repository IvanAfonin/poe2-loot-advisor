//! A Model Context Protocol server, so that Claude and other AI apps can edit the loot filter
//! and work with the items the player copied.
//!
//! The AI app starts this program with `--mcp` and talks to it over stdin and stdout. No network
//! port is open. Changes go to the recipe file, and the running app picks them up from there.

use std::{collections::BTreeMap, path::PathBuf, time::Duration};

use rmcp::{
    ServerHandler, ServiceExt,
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock, Implementation, ServerCapabilities, ServerConfig},
    tool, tool_handler, tool_router,
    transport::stdio,
};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    error::{Error, Result as AppResult},
    items::{ItemChange, Shared},
    prices,
    recipe::{self, CATALOG, OwnBuild, Recipe, Rule, Strictness, Visibility},
};

const INSTRUCTIONS: &str = "Edits the player's Path of Exile 2 loot filter, and works with the items \
they copied from the game. get_items shows those items with the app's advice. It is not their \
whole inventory: only items they pressed Ctrl+C on. Rare items have a score, not a price, so tell \
the player to check the trade site. For the filter, call get_filter first \
to see the current filter and the ids you can use. Prefer builds, resources and highlightAt, and \
add rules only for what those can't express. When the player names a build or shares a guide \
that isn't in the list, add it with save_build. For a stage such as levelling, use the values in \
options.stages. Find exact item names and prices with search_items. \
Our rules run before NeverSink's filter, which handles everything else. Changes show in the app \
right away. In the game, the player has to reload the filter in the options.";

/// Only the fields you send change.
#[derive(Debug, Default, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Changes {
    /// How much NeverSink's filter hides, from soft to uber-plus-strict.
    strictness: Option<Strictness>,
    /// Ids of all builds to highlight gear for. Replaces the current list.
    builds: Option<Vec<String>>,
    /// Highlight items worth at least this many Exalted Orbs.
    highlight_at: Option<f64>,
    /// Lowest item level of rare gear to highlight for builds, from 1 to 100.
    min_item_level: Option<u32>,
    /// What to do with each resource, by id. Resources you leave out stay as they are.
    resources: Option<BTreeMap<String, Visibility>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct Id {
    /// The id, as get_filter shows it.
    id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Search {
    /// Part of the item name. Leave it out to list items by price.
    query: Option<String>,
    /// Only items worth at least this many Exalted Orbs.
    min_exalted: Option<f64>,
    /// At most this many results, up to 200. The default is 50.
    limit: Option<usize>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
enum Which {
    /// Everything that isn't sold.
    #[default]
    Unsold,
    /// Only the sell list.
    SellList,
    /// Only sold items.
    Sold,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ItemQuery {
    #[serde(default)]
    which: Which,
    /// Part of the item's name, base or class.
    query: Option<String>,
    /// At most this many items, newest first, up to 300. The default is 50.
    limit: Option<usize>,
}

/// How long to wait for the app to apply a change.
const APPLY_WITHIN: Duration = Duration::from_secs(3);

#[derive(Clone)]
struct FilterServer {
    shared: Shared,
    file: PathBuf,
}

fn answer(result: AppResult<Value>) -> CallToolResult {
    match result {
        Ok(value) => CallToolResult::success(vec![ContentBlock::text(value.to_string())]),
        // A tool error rather than a protocol error, so the model can read it and try again.
        Err(error) => CallToolResult::error(vec![ContentBlock::text(error.to_string())]),
    }
}

impl FilterServer {
    fn edit(&self, change: impl FnOnce(&mut Recipe) -> AppResult<()>) -> AppResult<Value> {
        let mut recipe = Recipe::load_from(&self.file)?;
        change(&mut recipe)?;
        recipe.save_to(&self.file)?;
        let next = if recipe.auto_save {
            "Saved. If the app is open, it updates the game's filter file by itself. The player then reloads the filter in the game's options."
        } else {
            "Saved. The app shows the change. The player still has to press Save filter in the app, then reload the filter in the game's options."
        };
        Ok(json!({ "filter": recipe, "next": next }))
    }
}

fn text<'a>(item: &'a Value, key: &str) -> &'a str {
    item[key].as_str().unwrap_or_default()
}

impl ItemQuery {
    fn matches(&self, item: &Value) -> bool {
        let sold = !item["soldAt"].is_null();
        let wanted = match self.which {
            Which::Unsold => !sold,
            Which::SellList => item["onSellList"] == true,
            Which::Sold => sold,
        };
        let query = self.query.as_deref().unwrap_or_default().to_lowercase();
        wanted
            && ["name", "base", "class"]
                .iter()
                .any(|key| text(item, key).to_lowercase().contains(&query))
    }

    fn run(&self, published: Option<Value>) -> AppResult<Value> {
        let Some(mut published) = published else {
            return Err(Error::Message(
                "The app hasn't shared any items yet. Ask the player to open PoE2 Loot Advisor."
                    .into(),
            ));
        };
        let mut items: Vec<Value> = published["items"].as_array().cloned().unwrap_or_default();
        items.retain(|item| self.matches(item));
        let total = items.len();
        items.truncate(self.limit.unwrap_or(50).clamp(1, 300));
        published["total"] = total.into();
        published["items"] = items.into();
        Ok(published)
    }
}

impl FilterServer {
    async fn change(&self, change: ItemChange) -> AppResult<Value> {
        let find = || -> AppResult<Option<Value>> {
            Ok(self.shared.read()?.and_then(|published| {
                published["items"]
                    .as_array()?
                    .iter()
                    .find(|item| text(item, "id") == change.id)
                    .cloned()
            }))
        };
        if find()?.is_none() {
            return Err(Error::Message(format!(
                "There is no item with the id \"{}\". Use an id from get_items.",
                change.id
            )));
        }
        let request = self.shared.request(&change)?;
        let step = Duration::from_millis(100);
        for _ in 0..APPLY_WITHIN.as_millis() / step.as_millis() {
            tokio::time::sleep(step).await;
            if !request.exists() {
                // The app publishes the new state shortly after it takes the change.
                tokio::time::sleep(Duration::from_millis(600)).await;
                return Ok(json!({ "item": find()? }));
            }
        }
        Ok(json!({ "waiting": "The app isn't open. The change is made when the player opens it." }))
    }
}

#[tool_router]
impl FilterServer {
    #[tool(
        description = "Get the items the player copied from the game, with the app's advice, value, score, modifiers and sell list status. Newest first.",
        annotations(read_only_hint = true)
    )]
    fn get_items(&self, Parameters(query): Parameters<ItemQuery>) -> CallToolResult {
        answer(self.shared.read().and_then(|items| query.run(items)))
    }

    #[tool(
        description = "Change one copied item in the app: put it on the sell list or take it off, set the asking price, or mark it as sold. This changes the app only, not the game.",
        annotations(destructive_hint = false, idempotent_hint = true)
    )]
    async fn change_item(&self, Parameters(change): Parameters<ItemChange>) -> CallToolResult {
        answer(self.change(change).await)
    }

    #[tool(
        description = "Get the current loot filter, and every build, resource and item class it can use.",
        annotations(read_only_hint = true)
    )]
    fn get_filter(&self) -> CallToolResult {
        answer(Recipe::load_from(&self.file).map(|recipe| {
            json!({
                "filter": recipe,
                "options": {
                    "builds": CATALOG.builds,
                    "resources": CATALOG.resources,
                    "classes": CATALOG.classes,
                    "stages": CATALOG.stages,
                    "stats": CATALOG.stats,
                    "gear": CATALOG.gear.weapons.iter().chain(&CATALOG.gear.offhands).collect::<Vec<_>>(),
                },
            })
        }))
    }

    #[tool(
        description = "Change the filter's builds, resources, strictness or limits. Returns the new filter.",
        annotations(destructive_hint = false, idempotent_hint = true)
    )]
    fn update_filter(&self, Parameters(changes): Parameters<Changes>) -> CallToolResult {
        answer(self.edit(|recipe| {
            if let Some(strictness) = changes.strictness {
                recipe.strictness = strictness;
            }
            if let Some(builds) = changes.builds {
                recipe.builds = builds;
            }
            if let Some(value) = changes.highlight_at {
                recipe.highlight_at = value;
            }
            if let Some(level) = changes.min_item_level {
                recipe.min_item_level = level;
            }
            recipe
                .resources
                .extend(changes.resources.unwrap_or_default());
            Ok(())
        }))
    }

    #[tool(
        description = "Add a rule that highlights, shows or hides certain drops. It wins over all other rules. Returns the new filter.",
        annotations(destructive_hint = false)
    )]
    fn add_rule(&self, Parameters(rule): Parameters<Rule>) -> CallToolResult {
        answer(self.edit(|recipe| {
            recipe.add_rule(rule);
            Ok(())
        }))
    }

    #[tool(
        description = "Remove one rule by its id. Returns the new filter.",
        annotations(destructive_hint = true, idempotent_hint = true)
    )]
    fn remove_rule(&self, Parameters(Id { id }): Parameters<Id>) -> CallToolResult {
        answer(self.edit(|recipe| {
            let before = recipe.rules.len();
            recipe.rules.retain(|rule| rule.id != id);
            if recipe.rules.len() == before {
                return Err(Error::Message(format!("There is no rule \"{id}\".")));
            }
            Ok(())
        }))
    }

    #[tool(
        description = "Add a build that isn't in the list and turn it on, or change one that was added before. The app then keeps and highlights gear for it. Returns the new filter.",
        annotations(destructive_hint = false)
    )]
    fn save_build(&self, Parameters(build): Parameters<OwnBuild>) -> CallToolResult {
        answer(self.edit(|recipe| recipe.put_build(build)))
    }

    #[tool(
        description = "Remove one build that was added before, by its id. Returns the new filter.",
        annotations(destructive_hint = true, idempotent_hint = true)
    )]
    fn remove_build(&self, Parameters(Id { id }): Parameters<Id>) -> CallToolResult {
        answer(self.edit(|recipe| recipe.remove_build(&id)))
    }

    #[tool(
        description = "Find exact item names for rules, with prices in Exalted Orbs when known, most valuable first.",
        annotations(read_only_hint = true)
    )]
    fn search_items(&self, Parameters(search): Parameters<Search>) -> CallToolResult {
        let query = search.query.unwrap_or_default().to_lowercase();
        let latest = prices::latest_cached();
        let mut known: BTreeMap<&str, f64> = BTreeMap::new();
        if let Some(prices) = &latest {
            for price in prices.prices.iter().filter(|price| !price.unique) {
                known.insert(&price.name, price.divine * prices.exalted_per_divine);
            }
        }
        let mut found: Vec<(&str, Option<f64>)> = CATALOG
            .names
            .iter()
            .filter(|name| name.to_lowercase().contains(&query))
            .map(|name| (name.as_str(), known.get(name.as_str()).copied()))
            .filter(|(_, price)| {
                search
                    .min_exalted
                    .is_none_or(|min| price.is_some_and(|price| price >= min))
            })
            .collect();
        found.sort_by(|a, b| b.1.unwrap_or(-1.0).total_cmp(&a.1.unwrap_or(-1.0)));
        let total = found.len();
        found.truncate(search.limit.unwrap_or(50).clamp(1, 200));
        answer(Ok(json!({
            "total": total,
            "items": found.iter().map(|(name, price)| json!({
                "name": name,
                "exalted": price.map(|price| (price * 100.0).round() / 100.0),
            })).collect::<Vec<_>>(),
            "prices": latest.map(|prices| json!({ "league": prices.league, "unixTime": prices.fetched_at })),
        })))
    }
}

#[tool_handler]
impl ServerHandler for FilterServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(
                "poe2-loot-advisor",
                env!("CARGO_PKG_VERSION"),
            ))
            .with_instructions(INSTRUCTIONS.to_string())
    }
}

/// Runs until the AI app closes the connection.
pub fn run() -> Result<(), Box<dyn std::error::Error>> {
    let server = FilterServer {
        shared: Shared::new()?,
        file: recipe::file()?,
    };
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(async {
            server.serve(stdio()).await?.waiting().await?;
            Ok(())
        })
}

/// The program an AI app has to start, with the argument `--mcp`.
#[tauri::command]
pub fn mcp_program() -> AppResult<String> {
    Ok(std::env::current_exe()?.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_items_by_list_and_name() {
        let published = json!({"league": "Test", "items": [
            {"id": "a", "name": "Mageblood", "base": "Utility Belt", "class": "Belts", "onSellList": true, "soldAt": null},
            {"id": "b", "name": "Doom Loop", "base": "Ruby Ring", "class": "Rings", "onSellList": false, "soldAt": null},
            {"id": "c", "name": "Divine Orb", "base": null, "class": "Stackable Currency", "onSellList": false, "soldAt": "2026"},
        ]});
        let ids = |json: &str| {
            let query: ItemQuery = serde_json::from_str(json).unwrap();
            let found = query.run(Some(published.clone())).unwrap();
            let items = found["items"].as_array().unwrap().clone();
            items
                .iter()
                .map(|item| text(item, "id").to_string())
                .collect::<Vec<_>>()
        };
        assert_eq!(ids("{}"), ["a", "b"]);
        assert_eq!(ids(r#"{"which":"sell-list"}"#), ["a"]);
        assert_eq!(ids(r#"{"which":"sold"}"#), ["c"]);
        assert_eq!(ids(r#"{"query":"ring"}"#), ["b"]);
        assert_eq!(ids(r#"{"limit":1}"#), ["a"]);
        assert!(
            serde_json::from_str::<ItemQuery>("{}")
                .unwrap()
                .run(None)
                .is_err()
        );
    }
}
