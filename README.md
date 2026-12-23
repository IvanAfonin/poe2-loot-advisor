# PoE2 Loot Advisor

A desktop app for Path of Exile 2. Hover over an item, press Ctrl+C, and it tells you whether to trade it, keep it for a popular build, or skip it. It can also save a loot filter based on the same advice.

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

## How it decides

- **Uniques, currency, gems and runes** use poe.ninja prices. Your trade limits are in Settings. Without prices, it falls back to the value tiers in NeverSink's filter.
- **Rare and magic gear** has no public price list. The app scores its modifiers from 0 to 100 instead. The score is an estimate, so check the trade site before you sell. The weights are in [`src/lib/item/stats.ts`](src/lib/item/stats.ts).
- **Builds** are listed in [`src/lib/builds.ts`](src/lib/builds.ts), with the guide each one is based on. Ladder shares there are a snapshot, so update them as the meta moves.

The loot filter puts a few highlight rules in front of an unmodified copy of NeverSink's filter. It never hides anything on its own.

## Limits

- The app can't read your stash. Grinding Gear Games [isn't accepting new API apps](https://www.pathofexile.com/developer/docs), and its stash endpoints cover PoE1 only.
- It reads clipboard text only when it starts with `Item Class:`. It never sends keys to the game or reads game files.
- It doesn't call the trade site's API, because GGG doesn't allow that. It opens the site in your browser.
- poe.ninja asks apps with many users to [fetch prices through their own server](https://poe.ninja/docs/api). This app calls it directly, at most once an hour per league. Add a server before you share the app widely.

## Credits

Item data comes from [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) and the base filter from [NeverSink](https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2). Both are MIT licensed. See [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
