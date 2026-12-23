import tradeStats from "@/data/trade-stats.json";
import { STATS, type StatRoll } from "@/lib/item/stats";
import type { Item, Mod } from "@/lib/item/types";

/** Item classes and the trade site's names for them. */
const CATEGORIES: Record<string, string> = {
  Amulets: "accessory.amulet", Belts: "accessory.belt", Rings: "accessory.ring",
  "Body Armours": "armour.chest", Boots: "armour.boots", Gloves: "armour.gloves", Helmets: "armour.helmet",
  Quivers: "armour.quiver", Foci: "armour.focus", Bucklers: "armour.buckler", Targes: "armour.targe",
  "Tower Shields": "armour.towershield", "Crest Shields": "armour.crestshield",
  Bows: "weapon.bow", Crossbows: "weapon.crossbow", Daggers: "weapon.dagger", Flails: "weapon.flail",
  "One Hand Axes": "weapon.oneaxe", "One Hand Maces": "weapon.onemace", "One Hand Swords": "weapon.onesword",
  Quarterstaves: "weapon.warstaff", Sceptres: "weapon.sceptre", Spears: "weapon.spear", Staves: "weapon.staff",
  Talismans: "weapon.talisman", Traps: "weapon.trap", Wands: "weapon.wand",
  "Two Hand Axes": "weapon.twoaxe", "Two Hand Maces": "weapon.twomace", "Two Hand Swords": "weapon.twosword",
  Jewels: "jewel",
};
const STATS_BY_TEXT = tradeStats as unknown as Record<string, string | [local: string, global: string]>;
const ELEMENTAL = /^#% to (Fire|Cold|Lightning) Resistance$/;
const MAX_STATS = 4;
/** Slightly worse items still tell you what yours is worth. */
const TOLERANCE = 0.85;

export interface TradeSearch {
  url: string;
  /** What the search asks for, in words. Empty when it only looks for the name. */
  looksFor: string[];
}

interface Wanted {
  id: string;
  min: number;
  label: string;
}

const lower = (value: number) => (value >= 10 ? Math.floor(value * TOLERANCE) : Math.floor(value * TOLERANCE * 10) / 10);

function statId(mod: Mod, item: Item): string | null {
  const id = STATS_BY_TEXT[mod.template];
  if (!id) return null;
  if (typeof id === "string") return id;
  return /^(weapon|armour)\./.test(CATEGORIES[item.itemClass] ?? "") ? id[0] : id[1];
}

/** Picks the modifiers that set the price, best first. */
function wantedStats(item: Item, rolls: StatRoll[]): Wanted[] {
  const own = item.mods.filter((mod) => mod.source !== "implicit" && mod.source !== "rune" && mod.source !== "enchant");
  // Resistances are interchangeable for buyers, so two or more count together.
  const resistances = own.filter((mod) => ELEMENTAL.test(mod.template));
  const total = resistances.reduce((sum, mod) => sum + mod.values[0], 0);
  const together = resistances.length > 1;

  const value = new Map<string, number>();
  for (const roll of rolls) value.set(roll.text, Math.max(value.get(roll.text) ?? 0, STATS[roll.key].weight * roll.quality));
  const single = own
    .filter((mod) => !(together && ELEMENTAL.test(mod.template)))
    .flatMap((mod) => {
      const id = statId(mod, item);
      const average = mod.values.reduce((sum, number) => sum + number, 0) / mod.values.length;
      // Jewels aren't scored, so all of their modifiers count the same.
      const worth = value.get(mod.text) ?? (item.itemClass === "Jewels" ? 1 : 0);
      // Weapon damage per second covers these better than single modifiers do.
      const inDps = item.dps && /^(Adds # to # \w+ Damage|#% increased (Physical Damage|Attack Speed))$/i.test(mod.template);
      return id && average > 0 && worth > 0 && !inDps ? [{ worth, id: `explicit.${id}`, min: lower(average), label: mod.text }] : [];
    });
  const all = together
    ? [
        ...single,
        {
          worth: resistances.reduce((sum, mod) => sum + (value.get(mod.text) ?? 0), 0),
          id: "pseudo.pseudo_total_elemental_resistance",
          min: lower(total),
          label: `${total}% total elemental resistance`,
        },
      ]
    : single;
  // Two modifiers can give the same stat. The trade site compares their sum.
  const merged = new Map<string, Wanted & { worth: number }>();
  for (const stat of all) {
    const same = merged.get(stat.id);
    merged.set(stat.id, same ? { ...same, worth: same.worth + stat.worth, min: same.min + stat.min, label: `${same.label} and ${stat.label}` } : stat);
  }
  return [...merged.values()].sort((a, b) => b.worth - a.worth).slice(0, item.dps ? 2 : MAX_STATS);
}

/**
 * A link that opens the trade site with the search filled in, cheapest first. The app only opens
 * the page. It never calls the trade site itself, because GGG doesn't allow that.
 */
export function tradeSearch(item: Item, league: string, rolls: StatRoll[]): TradeSearch {
  const base = `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}`;
  const query: Record<string, unknown> = { status: { option: "available" }, stats: [{ type: "and", filters: [] }] };
  const looksFor: string[] = [];

  if (item.rarity === "Rare" || item.rarity === "Magic") {
    const category = CATEGORIES[item.itemClass];
    if (!category) return { url: base, looksFor };
    const wanted = wantedStats(item, rolls);
    const filters: Record<string, unknown> = { type_filters: { filters: { category: { option: category }, rarity: { option: "nonunique" } } } };
    if (item.dps && item.dps.total >= 1) {
      const min = lower(item.dps.total);
      filters.equipment_filters = { filters: { dps: { min } } };
      looksFor.push(`${min}+ DPS`);
    }
    query.filters = filters;
    query.stats = [{ type: "and", filters: wanted.map(({ id, min }) => ({ id, value: { min } })) }];
    looksFor.push(...wanted.map(({ label }) => label));
  } else if (item.rarity === "Unique") {
    if (item.identified) query.name = item.name;
    if (item.baseType) query.type = item.baseType;
  } else {
    const gem = item.name.match(/^(Uncut \w+ Gem) \(Level (\d+)\)$/);
    query.type = gem ? gem[1] : (item.baseType ?? item.name);
    if (gem) query.filters = { misc_filters: { filters: { gem_level: { min: Number(gem[2]) } } } };
  }
  return { url: `${base}?q=${encodeURIComponent(JSON.stringify({ query, sort: { price: "asc" } }))}`, looksFor };
}
