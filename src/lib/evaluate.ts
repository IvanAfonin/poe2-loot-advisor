import type { Build } from "@/lib/builds";
import { baseInfo, economyTier, isUnique, uniqueBaseTier, uniquesOnBase } from "@/lib/gameData";
import { readStats, STATS, type StatRoll } from "@/lib/item/stats";
import type { Item } from "@/lib/item/types";
import type { PriceBook } from "@/lib/prices";

export type Verdict = "trade" | "check" | "keep" | "identify" | "skip";

export interface BuildMatch {
  build: Build;
  score: number;
  reason: string;
}

export interface Evaluation {
  verdict: Verdict;
  /** One sentence that explains the verdict. */
  reason: string;
  /** Value of the whole stack in Exalted Orbs. Null when there is no public price. */
  value: { low: number; high: number } | null;
  /** 0 to 100, for magic and rare gear only. An estimate from its modifiers, not a price. */
  score: number | null;
  stats: StatRoll[];
  builds: BuildMatch[];
}

export interface Rules {
  /** Trade items worth at least this many Exalted Orbs. */
  tradeAt: number;
  /** Sell instead of keeping for a build from this many Exalted Orbs. */
  sellAnywayAt: number;
}

export const WORTH_SELLING = 70;
export const WORTH_CHECKING = 45;
export const FITS_BUILD = 55;

const ARMOUR = new Set(["Body Armours", "Helmets", "Gloves", "Boots"]);
const ANY_BUILD = new Set(["Rings", "Amulets", "Belts"]);
const GEAR_WITHOUT_RARES = new Set(["Life Flasks", "Mana Flasks", "Charms"]);
/** Damage per second of a strong endgame weapon of each class. */
const STRONG_DPS: Record<string, number> = {
  Bows: 600,
  Crossbows: 650,
  Daggers: 350,
  Flails: 400,
  "One Hand Axes": 400,
  "One Hand Maces": 400,
  "One Hand Swords": 400,
  Quarterstaves: 550,
  Spears: 400,
  Talismans: 600,
  Traps: 400,
  "Two Hand Axes": 700,
  "Two Hand Maces": 700,
  "Two Hand Swords": 700,
};
const DPS_WEIGHT = 75;

function dpsScore(item: Item): number {
  const strong = STRONG_DPS[item.itemClass];
  if (!strong || !item.dps) return 0;
  // Damage gets exponentially more expensive, so half the damage is worth far less than half.
  return DPS_WEIGHT * Math.min(1, item.dps.total / strong) ** 2;
}

function marketScore(item: Item, stats: StatRoll[]): number {
  const total = stats.reduce((sum, roll) => sum + STATS[roll.key].weight * roll.quality, 0);
  return Math.min(100, Math.round(total + dpsScore(item)));
}

function canUse(build: Build, item: Item): boolean {
  if (build.weapons.includes(item.itemClass) || build.offhands.includes(item.itemClass)) return true;
  if (ANY_BUILD.has(item.itemClass)) return true;
  if (!ARMOUR.has(item.itemClass)) return false;
  const defences = item.baseType ? baseInfo(item.baseType)?.defences : undefined;
  return !!defences?.length && defences.every((defence) => build.defences.includes(defence));
}

function matchBuild(build: Build, item: Item, stats: StatRoll[]): BuildMatch | null {
  if (item.rarity === "Unique") {
    return build.uniques.includes(item.name)
      ? { build, score: 100, reason: "The build guide uses this unique." }
      : null;
  }
  if ((item.rarity !== "Rare" && item.rarity !== "Magic") || !canUse(build, item)) return null;

  let score = 0;
  const wanted: string[] = [];
  for (const roll of stats) {
    const special = build.stats[roll.key];
    score += (special ?? STATS[roll.key].weight) * roll.quality;
    if (special && roll.quality >= 0.3 && !wanted.includes(roll.label)) wanted.push(roll.label);
  }
  const isWeapon = build.weapons.includes(item.itemClass);
  const damage = isWeapon && build.usesWeaponDamage ? dpsScore(item) : 0;
  if (damage >= 25) wanted.unshift(`${Math.round(item.dps!.total)} DPS`);
  // Life and resistances help everyone. Without something this build looks for, it is no match.
  const generalArmour = ARMOUR.has(item.itemClass) && score >= FITS_BUILD;
  if (wanted.length === 0 && !generalArmour) return null;

  return {
    build,
    score: Math.min(100, Math.round(score + damage)),
    reason: wanted.length > 0 ? wanted.join(", ") : "Strong defensive stats on the right armour type",
  };
}

const names = (matches: BuildMatch[]) => {
  const list = matches.map(({ build }) => `${build.ascendancy} ${build.name}`);
  return list.length > 2 ? `${list.slice(0, 2).join(", ")} and ${list.length - 2} more` : list.join(" and ");
};

export function evaluate(item: Item, builds: Build[], book: PriceBook | null, rules: Rules): Evaluation {
  const base: Omit<Evaluation, "verdict" | "reason"> = { value: null, score: null, stats: [], builds: [] };

  if (!item.identified) return unidentified(item, book, rules, base);

  if (item.rarity !== "Rare" && item.rarity !== "Magic") {
    const each = book?.forItem(item) ?? null;
    const value = each && { low: each.low * item.stackSize, high: each.high * item.stackSize };
    const matches = builds.flatMap((build) => matchBuild(build, item, []) ?? []);
    return priced(item, { ...base, value, builds: matches }, rules, book !== null, each?.thin ?? false);
  }

  if (item.itemClass === "Waystones") {
    return { ...base, verdict: "keep", reason: "Waystone: run it, or sell in bulk if you have spares." };
  }
  if (GEAR_WITHOUT_RARES.has(item.itemClass)) {
    return { ...base, verdict: "skip", reason: "Flasks and charms rarely sell. Keep it only if it beats yours." };
  }

  const stats = readStats(item.mods);
  const matches = builds
    .flatMap((build) => matchBuild(build, item, stats) ?? [])
    .filter((match) => match.score >= FITS_BUILD)
    .sort((a, b) => b.score - a.score);
  const score = marketScore(item, stats);
  const result = { ...base, stats, score, builds: matches };

  if (item.itemClass === "Jewels" || /Tablet/.test(item.itemClass)) {
    return { ...result, score: null, verdict: "check", reason: "The app can't score these yet. Search the trade site for its modifiers." };
  }
  if (matches.length > 0) {
    const also = score >= WORTH_SELLING ? " It may also sell well, so check the trade site." : "";
    return { ...result, verdict: "keep", reason: `Fits ${names(matches)}.${also}` };
  }
  if (score >= WORTH_SELLING) {
    return { ...result, verdict: "trade", reason: "Strong modifiers. Look up similar items to set a price." };
  }
  if (score >= WORTH_CHECKING) {
    return { ...result, verdict: "check", reason: "Decent modifiers. Worth a quick look on the trade site." };
  }
  return { ...result, verdict: "skip", reason: "Its modifiers are too weak to sell or keep." };
}

function unidentified(item: Item, book: PriceBook | null, rules: Rules, base: Omit<Evaluation, "verdict" | "reason">): Evaluation {
  if (item.rarity !== "Unique" || !item.baseType) {
    return { ...base, verdict: "identify", reason: "Identify it, then copy it again." };
  }
  const candidates = uniquesOnBase(item.baseType);
  const prices = candidates.flatMap((name) => book?.unique(name, item.baseType, item.corrupted) ?? []);
  const value =
    prices.length > 0
      ? { low: Math.min(...prices.map((p) => p.low)), high: Math.max(...prices.map((p) => p.high)) }
      : null;
  const list = candidates.length > 0 ? ` It could be ${candidates.join(" or ")}.` : "";
  const valuable = value && value.low >= rules.tradeAt ? " Every option is worth trading." : "";
  return { ...base, value, verdict: "identify", reason: `Identify it.${list}${valuable}` };
}

/** Uniques, currency, gems and other items with a public price. */
function priced(item: Item, result: Omit<Evaluation, "verdict" | "reason">, rules: Rules, hasPrices: boolean, thin: boolean): Evaluation {
  const { value, builds } = result;
  const unique = item.rarity === "Unique";
  // The lowest listing is what an average roll sells for.
  const worth = value?.low ?? null;

  if (thin && worth !== null && worth >= rules.tradeAt) {
    return { ...result, verdict: "check", reason: "Very few of these sell, so this price may be wrong. Compare it on the trade site." };
  }
  if (worth !== null && builds.length > 0 && worth >= rules.sellAnywayAt) {
    return { ...result, verdict: "trade", reason: `${names(builds)} uses it, but it is worth enough to sell.` };
  }
  if (builds.length > 0) return { ...result, verdict: "keep", reason: `${names(builds)} uses it.` };
  if (worth !== null) {
    if (worth >= rules.tradeAt) return { ...result, verdict: "trade", reason: "Worth more than your trade limit." };
    if (value!.high >= rules.tradeAt) return { ...result, verdict: "check", reason: "Some versions of this item are valuable. Compare yours on the trade site." };
    return unique
      ? { ...result, verdict: "skip", reason: "Sells for less than your trade limit." }
      : { ...result, verdict: "keep", reason: "Cheap one by one. Use it, or sell a full stack." };
  }

  // No price: fall back to the tiers in the bundled NeverSink filter.
  const tier = unique ? item.baseType && uniqueBaseTier(item.baseType) : economyTier(item.name);
  const why = hasPrices ? "No price listed." : "No prices loaded.";
  if (unique) {
    if (tier === "S" || tier === "A" || tier === "B") {
      return { ...result, verdict: "check", reason: `${why} Uniques on this base can be valuable, so check the trade site.` };
    }
    return isUnique(item.name) && tier
      ? { ...result, verdict: "skip", reason: `${why} Uniques on this base are usually cheap.` }
      : { ...result, verdict: "check", reason: `${why} The app doesn't know this unique.` };
  }
  if (tier === "S" || tier === "A") {
    return { ...result, verdict: "trade", reason: `${why} NeverSink's filter ranks it as high value.` };
  }
  if (tier) return { ...result, verdict: "keep", reason: `${why} NeverSink's filter ranks it as common. Use it, or sell a full stack.` };
  if (item.exceptional) return { ...result, verdict: "check", reason: "Exceptional bases can sell to crafters." };
  if (item.rarity === "Normal") {
    return item.itemClass === "Waystones"
      ? { ...result, verdict: "keep", reason: "Waystone: run it, or sell in bulk if you have spares." }
      : { ...result, verdict: "skip", reason: "A normal base with nothing special on it." };
  }
  return { ...result, verdict: "check", reason: `${why} The app doesn't know this item.` };
}
