//! A Model Context Protocol server, so that Claude and other AI apps can edit the loot filter.
//!
//! The AI app starts this program with `--mcp` and talks to it over stdin and stdout. No network
//! port is open. Changes go to the recipe file, and the running app picks them up from there.

use std::{collections::BTreeMap, path::PathBuf};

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
    prices,
    recipe::{self, CATALOG, OwnBuild, Recipe, Rule, Strictness, Visibility},
};

const INSTRUCTIONS: &str = "Edits the player's Path of Exile 2 loot filter. Call get_filter first \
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

#[derive(Clone)]
struct FilterServer {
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

#[tool_router]
impl FilterServer {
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
