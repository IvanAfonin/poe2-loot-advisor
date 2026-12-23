import { baseInfo, isFilterType, resourceGroup } from "@/lib/gameData";
import type { Build } from "@/lib/builds";
import type { Rule } from "./recipe";
import type { Drop } from "./simulate";

export interface PreviewDrop {
  label: string;
  drop: Drop;
}

/** Game data categories and the item classes the filter knows them by. */
const CLASS_OF: Record<string, string> = {
  Amulet: "Amulets", Belt: "Belts", "Body Armour": "Body Armours", Boots: "Boots", Bow: "Bows", Buckler: "Bucklers", Charm: "Charms",
  CrestShield: "Crest Shields", Crossbow: "Crossbows", Currency: "Stackable Currency", Dagger: "Daggers", Focus: "Foci", Gloves: "Gloves",
  Helmet: "Helmets", Jewel: "Jewels", Omen: "Omen", "One Hand Mace": "One Hand Maces", "One Hand Sword": "One Hand Swords", Quiver: "Quivers",
  Ring: "Rings", Sceptre: "Sceptres", Shield: "Tower Shields", SoulCore: "Augment", Spear: "Spears", Staff: "Staves", Talisman: "Talismans",
  Targe: "Targes", TrapTool: "Traps", "Two Hand Mace": "Two Hand Maces", "Two Hand Sword": "Two Hand Swords", Wand: "Wands", Warstaff: "Quarterstaves",
};
/** One ordinary base per weapon class, for rare drops in the preview. */
const SAMPLE_WEAPONS: Record<string, string> = {
  "Two Hand Swords": "Regalia Longsword", Bows: "Rider Bow", Quivers: "Primed Quiver", Traps: "Amphora Trap", Daggers: "Obsidian Dagger",
  Sceptres: "Shrine Sceptre", Wands: "Withered Wand", "One Hand Maces": "Torment Club", "Two Hand Maces": "Temple Maul",
  Crossbows: "Bombard Crossbow", "One Hand Swords": "Gothic Sword", Quarterstaves: "Sinister Quarterstaff", Spears: "Hunting Spear",
  Staves: "Chiming Staff", Talismans: "Changeling Talisman", Bucklers: "Ornate Buckler", "Crest Shields": "Deified Crest Shield",
  Foci: "Crystal Focus", Targes: "Mammoth Targe", "Tower Shields": "Vaal Tower Shield",
};
const MAPPING = { AreaLevel: 80, ItemLevel: 80, Height: 1, Width: 1, Identified: false };

function stackable(name: string, itemClass: string, properties: Drop["properties"] = {}): PreviewDrop {
  return { label: name, drop: { baseType: name, itemClass, rarity: "Normal", properties: { ...MAPPING, StackSize: 1, ...properties } } };
}

function gear(baseType: string, itemClass: string, rarity: Drop["rarity"], properties: Drop["properties"] = {}): PreviewDrop {
  const defences = baseInfo(baseType)?.defences ?? [];
  return {
    label: baseType,
    drop: {
      baseType,
      itemClass,
      rarity,
      properties: {
        ...MAPPING,
        Height: 3,
        Width: 2,
        BaseArmour: defences.includes("ar") ? 100 : 0,
        BaseEvasion: defences.includes("ev") ? 100 : 0,
        BaseEnergyShield: defences.includes("es") ? 100 : 0,
        ...properties,
      },
    },
  };
}

const COMMON: PreviewDrop[] = [
  stackable("Divine Orb", "Stackable Currency"),
  stackable("Exalted Orb", "Stackable Currency"),
  stackable("Chaos Orb", "Stackable Currency"),
  stackable("Orb of Transmutation", "Stackable Currency"),
  stackable("Adept Rune", "Augment"),
  stackable("Zalatl's Soul Core of Insulation", "Augment"),
  { ...stackable("Uncut Skill Gem", "Uncut Skill Gems", { GemLevel: 19 }), label: "Uncut Skill Gem (Level 19)" },
  { ...stackable("Uncut Skill Gem", "Uncut Skill Gems", { GemLevel: 14 }), label: "Uncut Skill Gem (Level 14)" },
  stackable("Perfect Essence of the Body", "Stackable Currency"),
  stackable("Omen of Whittling", "Omen"),
  stackable("Omen of Refreshment", "Omen"),
  stackable("Xesht's Reliquary Key", "Vault Keys"),
  stackable("Potent Liquid Ferocity", "Stackable Currency"),
  stackable("Flesh Catalyst", "Stackable Currency"),
  stackable("Waystone (Tier 15)", "Waystones", { WaystoneTier: 15 }),
  stackable("Waystone (Tier 5)", "Waystones", { WaystoneTier: 5 }),
  { ...stackable("Gold", "Gold", { StackSize: 120 }), label: "120 Gold" },
  gear("Ultimate Life Flask", "Life Flasks", "Normal", { Height: 2, Width: 1 }),
  gear("Utility Belt", "Belts", "Unique", { Height: 1 }),
  gear("Crystal Focus", "Foci", "Unique"),
  gear("Prismatic Ring", "Rings", "Rare", { Height: 1, Width: 1 }),
  gear("Soldier Cuirass", "Body Armours", "Rare"),
  gear("Waxed Jacket", "Body Armours", "Rare"),
  gear("Divine Crown", "Helmets", "Normal", { Height: 2 }),
];

function ruleDrops(rule: Rule): PreviewDrop[] {
  return rule.items.slice(0, 3).flatMap((name) => {
    if (!isFilterType(name)) return [];
    const itemClass = CLASS_OF[baseInfo(name)?.category ?? ""] ?? (resourceGroup(name) === "gems" ? "Support Gems" : "Stackable Currency");
    const limits = {
      ...(rule.minItemLevel !== null && { ItemLevel: Math.max(80, rule.minItemLevel) }),
      ...(rule.minStackSize !== null && { StackSize: rule.minStackSize }),
      ...(rule.minQuality !== null && { Quality: rule.minQuality }),
      ...(rule.minSockets !== null && { Sockets: rule.minSockets }),
    };
    const equipment = baseInfo(name)?.defences.length || /Swords|Maces|Bows|Rings|Amulets|Belts/.test(itemClass);
    return [equipment ? gear(name, itemClass, rule.rarities[0] ?? "Rare", limits) : stackable(name, itemClass, limits)];
  });
}

/** Drops for the preview: the player's own rules first, then gear for their builds, then common drops. */
export function previewDrops(builds: Build[], rules: Rule[], level = 80): PreviewDrop[] {
  const weapons = [...new Set(builds.flatMap((build) => [...build.weapons, ...build.offhands]))].flatMap((itemClass) =>
    SAMPLE_WEAPONS[itemClass] ? [gear(SAMPLE_WEAPONS[itemClass], itemClass, "Rare")] : [],
  );
  const seen = new Set<string>();
  return [...rules.flatMap(ruleDrops), ...COMMON, ...weapons].filter(({ label, drop }) => {
    const key = `${drop.rarity} ${label}`;
    return !seen.has(key) && seen.add(key);
  }).map(({ label, drop }) => {
    // A rule with a higher item level limit keeps its own level, so that its drop still matches.
    const itemLevel = Number(drop.properties?.ItemLevel ?? 80);
    return { label, drop: { ...drop, properties: { ...drop.properties, AreaLevel: level, ItemLevel: itemLevel > 80 ? itemLevel : level } } };
  });
}
