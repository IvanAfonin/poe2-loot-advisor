import type { Build } from "@/lib/builds";
import { baseInfo, isFilterType, uniqueBases } from "@/lib/gameData";
import type { PriceBook } from "@/lib/prices";

export const STRICTNESS = [
  { id: "soft", label: "Soft", hint: "Shows almost everything. Good for the campaign." },
  { id: "regular", label: "Regular", hint: "Hides only clear junk. Good for early maps." },
  { id: "semi-strict", label: "Semi-strict", hint: "Good for steady mapping." },
  { id: "strict", label: "Strict", hint: "Hides most rare gear on weak bases." },
  { id: "very-strict", label: "Very strict", hint: "For fast farming." },
  { id: "uber-strict", label: "Uber strict", hint: "Only valuable drops." },
  { id: "uber-plus-strict", label: "Uber plus strict", hint: "Only very valuable drops." },
] as const;
export type Strictness = (typeof STRICTNESS)[number]["id"];

export interface FilterOptions {
  strictness: Strictness;
  /** Highlight items worth at least this many Exalted Orbs. */
  highlightAt: number;
  /** Lowest item level of rare gear to highlight for builds. */
  minItemLevel: number;
  builds: Build[];
  prices: PriceBook | null;
}

export interface GeneratedFilter {
  text: string;
  /** What our rules cover, for the summary in the UI. */
  valuable: string[];
  valuableUniqueBases: string[];
  buildUniqueBases: string[];
}

/** The desktop side only overwrites files that start with this line. */
export const MARKER = "# PoE2 Loot Advisor filter";

const ARMOUR = ["Body Armours", "Boots", "Gloves", "Helmets"];
const DEFENCE_CONDITION = { ar: "BaseArmour", ev: "BaseEvasion", es: "BaseEnergyShield" } as const;

const STYLE = {
  valuable: ["SetFontSize 45", "SetTextColor 255 255 255 255", "SetBorderColor 255 214 90 255", "SetBackgroundColor 122 62 0 255", "PlayAlertSound 6 300", "PlayEffect Yellow", "MinimapIcon 0 Yellow Star"],
  buildUnique: ["SetFontSize 45", "SetTextColor 255 255 255 255", "SetBorderColor 90 220 200 255", "SetBackgroundColor 0 74 74 255", "PlayAlertSound 3 300", "PlayEffect Cyan", "MinimapIcon 0 Cyan Star"],
  buildGear: ["SetFontSize 42", "SetBorderColor 90 220 200 255", "SetBackgroundColor 0 50 52 235", "PlayEffect Cyan Temp", "MinimapIcon 1 Cyan Diamond"],
};

const quote = (values: string[]) => values.map((value) => `"${value}"`).join(" ");
const unique = (values: string[]) => [...new Set(values)].sort();

function block(comment: string, conditions: string[], style: string[]): string {
  return [`Show # ${comment}`, ...[...conditions, ...style].map((line) => `\t${line}`)].join("\n");
}

/** Armour rules, one per distinct set of defences the chosen builds wear. */
function armourRules(builds: Build[], minItemLevel: number): string[] {
  const sets = new Map<string, Build[]>();
  for (const build of builds) {
    const key = [...build.defences].sort().join("+");
    sets.set(key, [...(sets.get(key) ?? []), build]);
  }
  return [...sets.values()].map((group) => {
    const allowed = group[0].defences;
    const banned = (["ar", "ev", "es"] as const).filter((defence) => !allowed.includes(defence));
    return block(
      `Rare armour for ${group.map((build) => build.ascendancy).join(", ")}`,
      ["Rarity Rare", `ItemLevel >= ${minItemLevel}`, `Class == ${quote(ARMOUR)}`, ...banned.map((defence) => `${DEFENCE_CONDITION[defence]} 0`)],
      STYLE.buildGear,
    );
  });
}

/**
 * Puts our rules in front of an unmodified NeverSink filter. The game uses the first rule that
 * matches, so ours win and NeverSink handles everything else.
 */
export function generateFilter(base: string, options: FilterOptions, now: Date): GeneratedFilter {
  const { prices, builds, highlightAt, minItemLevel, strictness } = options;
  // One unknown base type can make the game reject the whole filter. A name is used only when
  // NeverSink's filter has it, or when it is both in the game data and traded in this league.
  // Runeforged and Runemastered bases are upgrades that players make, so they are left out.
  const traded = (name: string) => baseInfo(name) !== undefined && !/^Rune(forged|mastered) /.test(name);
  const known = (names: string[]) => unique(names.filter((name) => isFilterType(name) || traded(name)));

  const all = prices?.source.prices ?? [];
  const worth = all.filter((price) => prices!.toExalted(price.divine) >= highlightAt);
  const valuable = known(worth.filter((price) => !price.unique).map((price) => price.name));
  const valuableUniqueBases = known(worth.flatMap((price) => (price.unique ? (price.baseType ? [price.baseType] : uniqueBases(price.name)) : [])));
  const buildUniqueBases = unique(builds.flatMap((build) => build.uniques.flatMap(uniqueBases)).filter(isFilterType)).filter(
    (name) => !valuableUniqueBases.includes(name),
  );

  const rules: string[] = [];
  if (valuable.length > 0) {
    rules.push(block(`Worth ${highlightAt}+ exalted each`, [`BaseType == ${quote(valuable)}`], STYLE.valuable));
  }
  if (valuableUniqueBases.length > 0) {
    rules.push(block(`Uniques that can be worth ${highlightAt}+ exalted`, ["Rarity Unique", `BaseType == ${quote(valuableUniqueBases)}`], STYLE.valuable));
  }
  if (buildUniqueBases.length > 0) {
    rules.push(block("Uniques your builds use", ["Rarity Unique", `BaseType == ${quote(buildUniqueBases)}`], STYLE.buildUnique));
  }
  if (builds.length > 0) {
    const weapons = unique(builds.flatMap((build) => [...build.weapons, ...build.offhands]));
    rules.push(
      block(`Rare weapons for ${builds.map((build) => build.ascendancy).join(", ")}`, ["Rarity Rare", `ItemLevel >= ${minItemLevel}`, `Class == ${quote(weapons)}`], STYLE.buildGear),
      ...armourRules(builds, minItemLevel),
    );
  }

  const header = [
    MARKER,
    `# Generated ${now.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    prices ? `# Prices: poe.ninja, ${prices.source.league}` : "# Prices: none loaded",
    `# Builds: ${builds.map((build) => `${build.ascendancy} ${build.name}`).join(", ") || "none"}`,
    `# Base: NeverSink's filter (${strictness}), unmodified, below the line. Get the original at https://www.filterblade.xyz`,
    "",
    "",
  ].join("\n");
  const divider = "\n#==== NeverSink's filter starts here ====\n\n";

  return {
    text: header + rules.join("\n\n") + "\n" + divider + base,
    valuable,
    valuableUniqueBases,
    buildUniqueBases,
  };
}
