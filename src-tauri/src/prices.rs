//! Economy data from poe.ninja's public API (https://poe.ninja/docs/api).
//!
//! PoE2 prices there refresh about once an hour, so results are cached on disk for an hour and
//! categories are requested one after another.

use std::{
    fs,
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use crate::{
    error::{Error, Result},
    paths,
};
use serde::{Deserialize, Serialize};

const BASE: &str = "https://poe.ninja/poe2/api/economy";
const MAX_AGE: Duration = Duration::from_secs(60 * 60);
const MIN_LISTINGS: u64 = 5;
const EXCHANGE: &[&str] = &[
    "Currency",
    "Fragments",
    "Abyss",
    "UncutGems",
    "LineageSupportGems",
    "Essences",
    "SoulCores",
    "Idols",
    "Runes",
    "Ritual",
    "Expedition",
    "Delirium",
    "Breach",
    "Verisium",
];
const UNIQUES: &[&str] = &[
    "UniqueWeapons",
    "UniqueArmours",
    "UniqueAccessories",
    "UniqueFlasks",
    "UniqueCharms",
    "UniqueJewels",
    "UniqueSanctumRelics",
    "UniqueTablets",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct League {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Price {
    pub name: String,
    pub category: String,
    pub unique: bool,
    /// Price of one item, in Divine Orbs.
    pub divine: f64,
    pub base_type: Option<String>,
    pub variant: Option<String>,
    pub corrupted: bool,
    pub listings: Option<u64>,
    /// Too few trades or listings to trust the price.
    #[serde(default)]
    pub thin: bool,
    /// Change since a week ago in percent, for each of the last 7 days. The newest comes last.
    #[serde(default)]
    pub trend: Vec<f64>,
    /// How much was traded, in Divine Orbs. Unknown for uniques.
    #[serde(default)]
    pub traded: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Prices {
    pub league: String,
    /// Unix time in seconds.
    pub fetched_at: u64,
    pub exalted_per_divine: f64,
    pub chaos_per_divine: f64,
    pub prices: Vec<Price>,
    /// Categories that failed to load.
    pub missing: Vec<String>,
}

#[derive(Deserialize)]
struct Overview {
    core: Core,
    #[serde(default)]
    items: Vec<ExchangeItem>,
    #[serde(default)]
    lines: Vec<Line>,
}

#[derive(Deserialize)]
struct Core {
    primary: String,
    #[serde(default)]
    rates: Rates,
}

#[derive(Deserialize, Default, Clone, Copy)]
struct Rates {
    divine: Option<f64>,
    exalted: Option<f64>,
    chaos: Option<f64>,
}

#[derive(Deserialize)]
struct ExchangeItem {
    id: String,
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Line {
    /// A string for exchange lines, a number for stash lines.
    #[serde(default)]
    id: serde_json::Value,
    primary_value: Option<f64>,
    volume_primary_value: Option<f64>,
    name: Option<String>,
    base_type: Option<String>,
    variant: Option<String>,
    corrupted: Option<bool>,
    listing_count: Option<u64>,
    /// Called `sparkLine` for uniques.
    #[serde(alias = "sparkLine")]
    sparkline: Option<Sparkline>,
}

#[derive(Deserialize)]
struct Sparkline {
    /// Empty for days without trades.
    #[serde(default)]
    data: Vec<Option<f64>>,
}

/// (exalted per divine, chaos per divine, divine per primary unit)
fn rates(core: &Core) -> Option<(f64, f64, f64)> {
    let Rates {
        divine,
        exalted,
        chaos,
    } = core.rates;
    // `rates` says how much of each currency one unit of the primary currency buys.
    let divine = if core.primary == "divine" {
        1.0
    } else {
        divine?
    };
    let exalted = if core.primary == "exalted" {
        1.0
    } else {
        exalted?
    };
    let chaos = if core.primary == "chaos" { 1.0 } else { chaos? };
    (divine > 0.0).then(|| (exalted / divine, chaos / divine, divine))
}

fn to_prices(overview: Overview, category: &str, unique: bool, divine_rate: f64) -> Vec<Price> {
    let names: std::collections::HashMap<_, _> = overview
        .items
        .into_iter()
        .map(|item| (item.id, item.name))
        .collect();
    overview
        .lines
        .into_iter()
        .filter_map(|line| {
            let name = line
                .name
                .or_else(|| names.get(line.id.as_str()?).cloned())?;
            let value = line.primary_value.filter(|value| *value > 0.0)?;
            let thin = match (line.volume_primary_value, line.listing_count) {
                // Less than one whole item changed hands.
                (Some(volume), _) => volume < value,
                (None, Some(listings)) => listings < MIN_LISTINGS,
                (None, None) => false,
            };
            Some(Price {
                name,
                category: category.to_string(),
                unique,
                divine: value * divine_rate,
                base_type: line.base_type,
                variant: line.variant,
                corrupted: line.corrupted.unwrap_or(false),
                listings: line.listing_count,
                thin,
                trend: line
                    .sparkline
                    .map_or_else(Vec::new, |line| line.data.into_iter().flatten().collect()),
                traded: line.volume_primary_value.map(|volume| volume * divine_rate),
            })
        })
        .collect()
}

fn client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent(concat!("poe2-loot-advisor/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(20))
        .build()?)
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs())
}

fn cache_file(league: &str) -> Result<PathBuf> {
    let slug: String = league
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    Ok(paths::cache()?.join(format!("prices-{slug}.json")))
}

fn read_cache(path: &PathBuf) -> Option<Prices> {
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

/// The newest prices on disk, for any league. Never downloads.
pub fn latest_cached() -> Option<Prices> {
    fs::read_dir(paths::cache().ok()?)
        .ok()?
        .flatten()
        .filter(|entry| entry.file_name().to_string_lossy().starts_with("prices-"))
        .filter_map(|entry| read_cache(&entry.path()))
        .max_by_key(|prices| prices.fetched_at)
}

async fn overview(
    client: &reqwest::Client,
    path: &str,
    league: &str,
    category: &str,
) -> Result<Overview> {
    Ok(client
        .get(format!("{BASE}/{path}"))
        .query(&[("league", league), ("type", category)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?)
}

async fn download(league: &str) -> Result<Prices> {
    let client = client()?;
    let mut result = Prices {
        league: league.to_string(),
        fetched_at: now(),
        exalted_per_divine: 0.0,
        chaos_per_divine: 0.0,
        prices: Vec::new(),
        missing: Vec::new(),
    };

    let sources = EXCHANGE
        .iter()
        .map(|category| ("exchange/current/overview", *category, false))
        .chain(
            UNIQUES
                .iter()
                .map(|category| ("stash/current/item/overview", *category, true)),
        );
    for (path, category, unique) in sources {
        match overview(&client, path, league, category).await {
            Ok(data) => {
                let Some((exalted, chaos, divine)) = rates(&data.core) else {
                    result.missing.push(category.to_string());
                    continue;
                };
                if result.exalted_per_divine == 0.0 {
                    result.exalted_per_divine = exalted;
                    result.chaos_per_divine = chaos;
                }
                // `rates` is per primary unit, so this turns primary units into divines.
                result
                    .prices
                    .extend(to_prices(data, category, unique, divine));
            }
            // Without the first category there are no exchange rates, so nothing can be priced.
            Err(error) if result.prices.is_empty() => return Err(error),
            Err(error) => {
                eprintln!("{category}: {error}");
                result.missing.push(category.to_string());
            }
        }
    }
    if result.prices.is_empty() {
        return Err(Error::Message(format!(
            "poe.ninja has no prices for {league}."
        )));
    }
    Ok(result)
}

#[tauri::command]
pub async fn fetch_leagues() -> Result<Vec<League>> {
    Ok(client()?
        .get(format!("{BASE}/leagues"))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?)
}

/// Returns prices for a league, from disk when they are less than an hour old. If the download
/// fails, older prices are returned instead, and `fetchedAt` tells the UI how old they are.
#[tauri::command]
pub async fn fetch_prices(league: String) -> Result<Prices> {
    let path = cache_file(&league)?;
    let cached = read_cache(&path);
    if let Some(prices) = &cached
        && now().saturating_sub(prices.fetched_at) < MAX_AGE.as_secs()
    {
        return Ok(prices.clone());
    }
    match download(&league).await {
        Ok(prices) => {
            if let Some(folder) = path.parent() {
                fs::create_dir_all(folder)?;
            }
            fs::write(&path, serde_json::to_string(&prices)?)?;
            Ok(prices)
        }
        Err(error) => cached.ok_or(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(json: &str) -> Overview {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn reads_exchange_lines() {
        let data = parse(
            r#"{"core":{"primary":"divine","secondary":"chaos","rates":{"exalted":300.2,"chaos":25.9},"items":[]},
                "items":[{"id":"alch","name":"Orb of Alchemy"}],
                "lines":[{"id":"alch","primaryValue":0.004,"volumePrimaryValue":472,"sparkline":{"totalChange":-28.3,"data":[null,-28.3]}},{"id":"unknown","primaryValue":1}]}"#,
        );
        let (exalted, chaos, divine) = rates(&data.core).unwrap();
        assert_eq!((exalted, chaos, divine), (300.2, 25.9, 1.0));
        let prices = to_prices(data, "Currency", false, divine);
        assert_eq!(prices.len(), 1);
        assert_eq!(prices[0].name, "Orb of Alchemy");
        assert_eq!(prices[0].divine, 0.004);
        assert!(!prices[0].thin);
        assert_eq!(prices[0].trend, [-28.3]);
        assert_eq!(prices[0].traded, Some(472.0));
    }

    #[test]
    fn marks_prices_with_almost_no_trades() {
        let data = parse(
            r#"{"core":{"primary":"divine","rates":{"exalted":300,"chaos":26}},
                "items":[{"id":"omen","name":"Omen of the Hunt"}],
                "lines":[{"id":"omen","primaryValue":15,"volumePrimaryValue":2.5}]}"#,
        );
        assert!(to_prices(data, "Ritual", false, 1.0)[0].thin);
    }

    #[test]
    fn reads_unique_lines() {
        let data = parse(
            r#"{"core":{"primary":"divine","rates":{"exalted":300,"chaos":26}},
                "lines":[{"id":12,"name":"Mageblood","baseType":"Utility Belt","primaryValue":90.5,"listingCount":40,"corrupted":false}]}"#,
        );
        let prices = to_prices(data, "UniqueAccessories", true, 1.0);
        assert_eq!(prices[0].base_type.as_deref(), Some("Utility Belt"));
        assert_eq!(prices[0].listings, Some(40));
    }

    #[test]
    fn converts_when_the_primary_currency_is_not_divine() {
        let data = parse(
            r#"{"core":{"primary":"exalted","rates":{"divine":0.005,"chaos":0.1}},"lines":[]}"#,
        );
        let (exalted, chaos, divine) = rates(&data.core).unwrap();
        assert_eq!(exalted.round(), 200.0);
        assert_eq!(chaos.round(), 20.0);
        assert_eq!(divine, 0.005);
    }
}
