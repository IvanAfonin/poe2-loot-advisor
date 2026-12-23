import { type Build, buildLabel, buildTitle } from "@/lib/builds";
import { groupNames, isFilterType, resourceGroup, uniqueBases } from "@/lib/gameData";
import type { PriceBook } from "@/lib/prices";
import { describeRule, type Recipe, RESOURCES, type Resource, type Rule, type RuleColor } from "./recipe";

/** The desktop side only overwrites files that start with this line. */
export const MARKER = "# PoE2 Loot Advisor filter";
/** Everything below this line is NeverSink's. */
export const DIVIDER = "#==== NeverSink's filter starts here ====";

const ARMOUR = ["Body Armours", "Boots", "Gloves", "Helmets"];
const DEFENCE_CONDITION = { ar: "BaseArmour", ev: "BaseEvasion", es: "BaseEnergyShield" } as const;
const UNCUT = /^(Uncut (?:Skill|Spirit|Support) Gem)(?: \(Level (\d+)\))?$/;

const COLORS: Record<RuleColor, { border: string; background: string; icon: string }> = {
  gold: { border: "255 214 90", background: "122 62 0", icon: "Yellow" },
  teal: { border: "90 220 200", background: "0 74 74", icon: "Cyan" },
  red: { border: "255 130 120", background: "120 16 16", icon: "Red" },
  blue: { border: "130 180 255", background: "16 44 120", icon: "Blue" },
  purple: { border: "210 150 255", background: "72 20 110", icon: "Purple" },
  white: { border: "255 255 255", background: "70 70 70", icon: "White" },
};

function highlight(color: RuleColor, sound: boolean): string[] {
  const { border, background, icon } = COLORS[color];
  return [
    "SetFontSize 45",
    "SetTextColor 255 255 255 255",
    `SetBorderColor ${border} 255`,
    `SetBackgroundColor ${background} 255`,
    ...(sound ? ["PlayAlertSound 6 300"] : []),
    `PlayEffect ${icon}`,
    `MinimapIcon 0 ${icon} Star`,
  ];
}

/** Keeps the item's normal text colour, so rares still look like rares. */
const BUILD_GEAR = ["SetFontSize 42", "SetBorderColor 90 220 200 255", "SetBackgroundColor 0 50 52 235", "PlayEffect Cyan Temp", "MinimapIcon 1 Cyan Diamond"];

const quote = (values: string[]) => values.map((value) => `"${value}"`).join(" ");
const unique = (values: string[]) => [...new Set(values)].sort();

function block(kind: "Show" | "Hide", comment: string, conditions: string[], style: string[] = []): string {
  return [`${kind} # ${comment}`, ...[...conditions, ...style].map((line) => `\t${line}`)].join("\n");
}

/** Conditions for a list of names. Uncut gems need their own form, so this can give several sets. */
function nameConditions(names: string[]): string[][] {
  const exact = unique(names.filter((name) => !UNCUT.test(name) && isFilterType(name)));
  const uncut = unique(names.filter((name) => UNCUT.test(name))).map((name) => {
    const [, gem, level] = name.match(UNCUT)!;
    return [`BaseType "${gem}"`, ...(level ? [`GemLevel ${level}`] : [])];
  });
  return [...(exact.length > 0 ? [[`BaseType == ${quote(exact)}`]] : []), ...uncut];
}

function customRule(rule: Rule): string[] {
  const shared = [
    ...(rule.classes.length > 0 ? [`Class == ${quote(rule.classes)}`] : []),
    ...(rule.rarities.length > 0 ? [`Rarity ${rule.rarities.join(" ")}`] : []),
    ...(rule.minItemLevel !== null ? [`ItemLevel >= ${rule.minItemLevel}`] : []),
    ...(rule.minStackSize !== null ? [`StackSize >= ${rule.minStackSize}`] : []),
    ...(rule.minQuality !== null ? [`Quality >= ${rule.minQuality}`] : []),
    ...(rule.minSockets !== null ? [`Sockets >= ${rule.minSockets}`] : []),
  ];
  const named = nameConditions(rule.items);
  // Names that no longer exist must not turn "hide this item" into "hide everything".
  if (rule.items.length > 0 && named.length === 0) return [];
  const sets = named.length > 0 ? named : [[]];
  const style = rule.action === "highlight" ? highlight(rule.color, rule.sound) : rule.action === "show" ? ["SetFontSize 40"] : [];
  const comment = `${rule.id}: ${(rule.note || describeRule(rule)).replace(/\s+/g, " ")}`;
  return sets.flatMap((names) => {
    const conditions = [...names, ...shared];
    return conditions.length > 0 ? [block(rule.action === "hide" ? "Hide" : "Show", comment, conditions, style)] : [];
  });
}

/** Every item in a resource, from NeverSink's filter and from poe.ninja. */
function resourceNames(resource: Resource, prices: PriceBook | null): string[] {
  const priced = (prices?.source.prices ?? [])
    .filter((price) => !price.unique && !resourceGroup(price.name) && resource.categories.includes(price.category))
    .map((price) => price.name);
  return unique([...resource.names, ...groupNames(resource.id), ...priced.filter((name) => !UNCUT.test(name))]);
}

function hideResource(resource: Resource, prices: PriceBook | null): string[] {
  const comment = `${resource.label}: hidden`;
  return [
    ...(resource.classes.length > 0 ? [block("Hide", comment, [`Class == ${quote(resource.classes)}`])] : []),
    ...nameConditions(resourceNames(resource, prices)).map((conditions) => block("Hide", comment, conditions)),
  ];
}

/** Hides items with a trusted price below the limit. Items without one stay visible. */
function hideCheap(resource: Resource, prices: PriceBook, limit: number): string[] {
  const members = new Set(resourceNames(resource, prices));
  const cheap = prices.source.prices.filter(
    (price) =>
      !price.unique &&
      !price.thin &&
      (members.has(price.name) || (UNCUT.test(price.name) && resource.categories.includes(price.category))) &&
      prices.toExalted(price.divine) < limit,
  );
  return nameConditions(cheap.map((price) => price.name)).map((conditions) =>
    block("Hide", `${resource.label}: worth less than ${limit} exalted`, conditions),
  );
}

/** Armour rules, one per distinct set of defences the chosen builds wear. */
function armourRules(builds: Build[], minItemLevel: number): string[] {
  const sets = new Map<string, Build[]>();
  for (const build of builds) {
    const key = [...build.defences].sort().join("+");
    sets.set(key, [...(sets.get(key) ?? []), build]);
  }
  return [...sets.values()].map((group) => {
    const banned = (["ar", "ev", "es"] as const).filter((defence) => !group[0].defences.includes(defence));
    return block(
      "Show",
      `Rare armour for ${group.map((build) => buildLabel(build)).join(", ")}`,
      ["Rarity Rare", `ItemLevel >= ${minItemLevel}`, `Class == ${quote(ARMOUR)}`, ...banned.map((defence) => `${DEFENCE_CONDITION[defence]} 0`)],
      BUILD_GEAR,
    );
  });
}

/**
 * Turns a recipe into the rules that go in front of NeverSink's filter. The game uses the first
 * rule that matches, so the order here is the order of importance.
 */
export function generateRules(recipe: Recipe, builds: Build[], prices: PriceBook | null): string {
  const { highlightAt, minItemLevel } = recipe;
  const worth = (prices?.source.prices ?? []).filter((price) => prices!.toExalted(price.divine) >= highlightAt);
  const valuable = worth.filter((price) => !price.unique).map((price) => price.name);
  const valuableUniqueBases = unique(
    worth.flatMap((price) => (price.unique ? (price.baseType ? [price.baseType] : uniqueBases(price.name)) : [])).filter(isFilterType),
  );
  const buildUniqueBases = unique(builds.flatMap((build) => build.uniques.flatMap(uniqueBases)).filter(isFilterType)).filter(
    (name) => !valuableUniqueBases.includes(name),
  );
  const weapons = unique(builds.flatMap((build) => [...build.weapons, ...build.offhands]));
  const visibility = (resource: Resource) => recipe.resources[resource.id] ?? "show";

  return [
    ...recipe.rules.flatMap(customRule),
    ...RESOURCES.filter((resource) => visibility(resource) === "hide").flatMap((resource) => hideResource(resource, prices)),
    ...nameConditions(valuable).map((conditions) => block("Show", `Worth ${highlightAt}+ exalted each`, conditions, highlight("gold", true))),
    ...(valuableUniqueBases.length > 0
      ? [block("Show", `Uniques that can be worth ${highlightAt}+ exalted`, ["Rarity Unique", `BaseType == ${quote(valuableUniqueBases)}`], highlight("gold", true))]
      : []),
    ...(buildUniqueBases.length > 0
      ? [block("Show", "Uniques your builds use", ["Rarity Unique", `BaseType == ${quote(buildUniqueBases)}`], highlight("teal", true))]
      : []),
    ...(prices
      ? RESOURCES.filter((resource) => resource.priced && visibility(resource) === "valuable").flatMap((resource) => hideCheap(resource, prices, highlightAt))
      : []),
    ...(weapons.length > 0
      ? [
          block("Show", `Rare weapons for ${builds.map((build) => buildLabel(build)).join(", ")}`, ["Rarity Rare", `ItemLevel >= ${minItemLevel}`, `Class == ${quote(weapons)}`], BUILD_GEAR),
          ...armourRules(builds, minItemLevel),
        ]
      : []),
  ].join("\n\n");
}

/** The complete filter file. */
export function assembleFilter(rules: string, base: string, recipe: Recipe, builds: Build[], prices: PriceBook | null): string {
  return [
    MARKER,
    "# Edit it in the app. Changes made here are replaced the next time the app saves.",
    prices ? `# Prices: poe.ninja, ${prices.source.league}` : "# Prices: none loaded",
    `# Builds: ${builds.map((build) => buildTitle(build)).join(", ") || "none"}`,
    `# Base: NeverSink's filter (${recipe.strictness}), unmodified, below the line. Get the original at https://www.filterblade.xyz`,
    "",
    rules,
    "",
    DIVIDER,
    "",
    base,
  ].join("\n");
}
