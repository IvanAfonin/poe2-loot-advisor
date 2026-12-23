/**
 * Regenerates src/data/*.json and src/assets/filters/* from two MIT-licensed projects:
 *   - Exiled Exchange 2 (item bases, uniques and trade site stat ids)
 *   - NeverSink's PoE2 filter (economy tiers and the base filters)
 *
 * Usage: bun run data
 */
import { mkdir, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { $ } from "bun";
import { collectBaseTypes, extractGroups, extractTiers } from "../src/lib/filter/neversink";

const root = path.resolve(import.meta.dir, "..");
const work = path.join(tmpdir(), `poe2-data-${Date.now()}`);
await mkdir(work, { recursive: true });

await $`git clone -q --depth 1 https://github.com/Kvan7/Exiled-Exchange-2 ${work}/ee2`;
await $`git clone -q --depth 1 https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2 ${work}/ns`;

interface RawItem {
  name?: string;
  namespace: string;
  icon: string;
  unique?: { base: string };
  craftable?: { category: string };
  armour?: { ar?: unknown; ev?: unknown; es?: unknown };
}

const lines = (await Bun.file(`${work}/ee2/renderer/public/data/en/items.ndjson`).text())
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line) as RawItem);

/** `u` marks bases without a trade site icon. They may not be in the game yet. */
const bases: Record<string, { c: string; d?: string; u?: 1 }> = {};
const uniques: Record<string, string[]> = {};
for (const item of lines) {
  if (!item.name) continue;
  if (item.namespace === "UNIQUE" && item.unique) {
    const list = (uniques[item.name] ??= []);
    if (!list.includes(item.unique.base)) list.push(item.unique.base);
  } else if (item.namespace === "ITEM") {
    const defences = (["ar", "ev", "es"] as const).filter((key) => item.armour?.[key]).join("+");
    const unconfirmed = item.icon === "%NOT_FOUND%";
    bases[item.name] = {
      c: item.craftable?.category ?? "Other",
      ...(defences && { d: defences }),
      ...(unconfirmed && { u: 1 as const }),
    };
  }
}

interface RawStat {
  ref: string;
  id?: string;
  matchers: { string: string; negate?: boolean; value?: number }[];
  trade: { ids: { explicit?: string[] } | null };
}
/**
 * Trade site ids by modifier text. Weapons and armour have "local" versions of some modifiers
 * with the same text, so those entries are `[local, global]`.
 */
const tradeStats: Record<string, string | [local: string, global: string]> = {};
for (const line of (await Bun.file(`${work}/ee2/renderer/public/data/en/stats.ndjson`).text()).split("\n").filter(Boolean)) {
  const entry = JSON.parse(line) as RawStat & { resolve?: { strat: string }; stats?: RawStat[] };
  const stats = (entry.stats ?? [entry]).filter((stat) => stat.trade.ids?.explicit);
  // These need the item's name or type to tell apart, and none of them set prices.
  if (stats.length === 0 || entry.resolve?.strat === "filter" || entry.resolve?.strat === "with-ref") continue;
  const id = (stat: RawStat) => stat.trade.ids!.explicit![0].replace("explicit.", "");
  const local = stats.find((stat) => stat.id?.startsWith("local_"));
  const global = stats.filter((stat) => !stat.id?.startsWith("local_")).at(-1) ?? stats[0];
  for (const { string, negate, value } of global.matchers) {
    if (!negate && value === undefined) tradeStats[string] = local && local !== global ? [id(local), id(global)] : id(global);
  }
}
await Bun.write(path.join(root, "src/data/trade-stats.json"), JSON.stringify(tradeStats));

const filterDir = path.join(root, "src/assets/filters");
await mkdir(filterDir, { recursive: true });
for (const old of await readdir(filterDir)) await rm(path.join(filterDir, old));

const names = (await readdir(`${work}/ns`)).filter((name) => name.endsWith(".filter")).sort();
const filterTypes = new Set<string>();
const texts: string[] = [];
let softest = "";
for (const name of names) {
  const text = await Bun.file(`${work}/ns/${name}`).text();
  texts.push(text);
  if (name.includes("0-SOFT")) softest = text;
  for (const type of collectBaseTypes(text)) filterTypes.add(type);
  const slug = name.match(/- \d-(.+)\.filter$/)![1].toLowerCase();
  await Bun.write(path.join(filterDir, `${slug}.filter`), text);
}

const version = softest.match(/# VERSION:\s+(\S+)/)?.[1] ?? "unknown";
await Bun.write(path.join(root, "src/data/bases.json"), JSON.stringify(bases));
await Bun.write(path.join(root, "src/data/uniques.json"), JSON.stringify(uniques));
await Bun.write(
  path.join(root, "src/data/tiers.json"),
  JSON.stringify({ version, ...extractTiers(softest), groups: extractGroups(texts), filterTypes: [...filterTypes].sort() }),
);
await rm(work, { recursive: true });
console.log(
  `NeverSink ${version}: ${Object.keys(bases).length} bases, ${Object.keys(uniques).length} uniques, ${filterTypes.size} filter base types`,
);
