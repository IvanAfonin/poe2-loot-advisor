# PoE2 Loot Advisor

A desktop app for Path of Exile 2. Hover over an item, press Ctrl+C, and it tells you whether to trade it, keep it for a popular build, or skip it. It also builds a loot filter from the builds and resources you pick, and AI apps such as Claude can edit that filter and manage your sell list for you.

## Run it

You need [Bun](https://bun.sh), [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/). On Windows that means the Microsoft C++ Build Tools.

```sh
bun install
bun run app              # run in development
bun run tauri build      # make an installer
```

The Build workflow on GitHub also makes a Windows installer for every push to `main`. Download it from the run's artifacts.

| Command | What it does |
| --- | --- |
| `bun run test` | Tests for the parser, advice and filter |
| `cargo test --lib` (in `src-tauri`) | Tests for the desktop side |
| `bun run lint` | Lints the TypeScript |
| `bun run data` | Updates item data and NeverSink's filter. Run it after a game patch. |

## First start

A short guide helps you pick builds and a stage, save the filter, and test one copied item. You can skip it, and open it again from Settings.

## How it decides

- **Uniques, currency, gems and runes** use poe.ninja prices. Your trade limits are in Settings. Without prices, it falls back to the value tiers in NeverSink's filter.
- **Rare and magic gear** has no public price list. The app scores its modifiers from 0 to 100 instead. The score is an estimate, so check the trade site before you sell. "Find similar on the trade site" opens it with the item's best modifiers filled in. The weights are in [`src/lib/item/stats.ts`](src/lib/item/stats.ts).
- **Builds** are listed in [`src/data/builds.json`](src/data/builds.json), with the guide each one is based on. Ladder shares there are a snapshot, so update them as the meta moves. You can add your own builds in the app: paste a guide, and it picks out the gear, stats and uniques that the text names.

## Live screen

The Live screen is for a second monitor. It shows the last item you copied, what to sell now, exchange rates with their 7-day trend, the most valuable drops, and what you found and sold this session. It also tells you when to reload the filter in the game. "Choose blocks" switches blocks on and off, including a shopping list with your builds' uniques. Text grows with the window. The window opens again where you left it.

Prices load again as soon as they are an hour old, because poe.ninja updates PoE2 prices about once an hour.

## Selling

Items that say Trade go on the sell list, with a total. You can add other items, type your own price, and mark items as sold. When a price has moved by 5% or more since you copied the item, the app shows by how much. Items worth a Divine Orb or more are compared in Divine Orbs, so a change in the exchange rate doesn't count as a price change.

Copying the same item again doesn't add it twice. For a stack such as Divine Orbs, the last copied size counts. Two identical items count as one, because the game's text for them is the same.

## The loot filter

Pick a stage (levelling, early maps or endgame) and your builds, choose Show, Valuable or Hide for each resource, and add rules for single items. The preview shows how sample drops will look. The app puts these rules in front of an unmodified copy of NeverSink's filter, which handles everything else. "Valuable" never hides an item without a reliable price.

With "Save every change" on, the app rewrites the filter file as you edit. The game doesn't notice that by itself, so reload the filter in the game's options. The app reminds you when that's needed.

### Connect an AI app

"Connect an AI app" on the filter screen and in the setup guide shows the setup for Claude Code, Claude Desktop and other apps that support [MCP](https://modelcontextprotocol.io). The AI app starts this program with `--mcp` and talks to it directly, so no network port is open. It can change the filter, its rules and your own builds, and look up item names and prices. It can also read the items you copied with their advice, set asking prices, mark items as sold and change the sell list. It can't control the game or see items you haven't copied. Changes show in the app right away with an Undo button. Invalid names are refused, because the game rejects a filter that has them.

## Limits

- The app can't read your stash. Grinding Gear Games [isn't accepting new API apps](https://www.pathofexile.com/developer/docs), and its stash endpoints cover PoE1 only.
- It reads the clipboard once each time you press Ctrl+C while Path of Exile 2 is the active window, to follow [GGG's rule](https://www.pathofexile.com/developer/docs) of one read per key press. It never reads it at startup, in other programs, or when "Read copied items" is off. Text that isn't an item is dropped.
- After Ctrl+C, the advice appears in a small window on top of the game for a few seconds. GGG's rules allow overlays. This one is a plain Windows window without a browser in it, so that it costs the game as little as possible. The app draws its own window without the graphics card for the same reason. Clicks pass through the advice, and it can't show over exclusive fullscreen. You can turn it off in Settings.
- It never sends keys to the game or changes its install files.
- Reading copied items works on Windows only. If the game runs as administrator, the app must too. Elsewhere, use "Paste items".
- It doesn't call the trade site's API, because GGG doesn't allow that. It opens the site in your browser with the search in the link.
- poe.ninja asks apps with many users to [fetch prices through their own server](https://poe.ninja/docs/api). This app calls it directly, at most once an hour per league. Add a server before you share the app widely.

## Credits

Item data comes from [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) and the base filter from [NeverSink](https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2). Both are MIT licensed. See [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
