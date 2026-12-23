import type { Mod } from "./types";

/**
 * The stats worth scoring. `top` is roughly what a best-tier roll looks like in PoE2 1.0. It is
 * used only when the copied text has no tier. `weight` is how much a top roll adds to a rare
 * item's market score, where about 70 points means "very likely worth selling". Both are
 * judgement calls: rare items have no public price feed, so tune them here.
 */
interface StatDefinition {
  label: string;
  pattern: RegExp;
  top: number;
  weight: number;
}

const stat = (label: string, pattern: RegExp, top: number, weight: number): StatDefinition => ({
  label,
  pattern,
  top,
  weight,
});

export const STATS = {
  life: stat("Life", /^# to maximum Life$/, 150, 25),
  energyShield: stat("Energy Shield", /^# to maximum Energy Shield$/, 80, 12),
  energyShieldPercent: stat("Increased Energy Shield", /^#% increased (maximum )?Energy Shield$/, 100, 14),
  defences: stat("Increased defences", /^#% increased (Armour|Evasion( Rating)?|Armour and Evasion|Armour and Energy Shield|Evasion and Energy Shield|Armour, Evasion and Energy Shield)$/, 100, 17),
  flatDefences: stat("Flat defences", /^# to (Armour|Evasion Rating)$/, 250, 10),
  armourToElemental: stat("Armour applies to elemental", /^#% of Armour also applies to Elemental Damage$/, 40, 12),
  deflection: stat("Deflection", /^Gain Deflection Rating equal to #% of Evasion Rating$/, 25, 14),
  fireRes: stat("Fire resistance", /^#% to Fire Resistance$/, 45, 13),
  coldRes: stat("Cold resistance", /^#% to Cold Resistance$/, 45, 13),
  lightningRes: stat("Lightning resistance", /^#% to Lightning Resistance$/, 45, 13),
  chaosRes: stat("Chaos resistance", /^#% to Chaos Resistance$/, 27, 15),
  allRes: stat("All elemental resistances", /^#% to all Elemental Resistances$/, 16, 16),
  movementSpeed: stat("Movement speed", /^#% increased Movement Speed$/, 35, 38),
  strength: stat("Strength", /^# to Strength$/, 33, 6),
  dexterity: stat("Dexterity", /^# to Dexterity$/, 33, 6),
  intelligence: stat("Intelligence", /^# to Intelligence$/, 33, 6),
  allAttributes: stat("All attributes", /^# to all Attributes$/, 20, 12),
  spirit: stat("Spirit", /^# to Spirit$/, 50, 26),
  spiritPercent: stat("Increased Spirit", /^#% increased Spirit$/, 60, 26),
  rarity: stat("Item rarity", /^#% increased Rarity of Items found$/, 25, 18),
  meleeLevels: stat("Melee skill levels", /^# to Level of all (Melee|Attack) Skills$/, 5, 34),
  projectileLevels: stat("Projectile skill levels", /^# to Level of all (Projectile|Attack) Skills$/, 5, 34),
  spellLevels: stat("Spell skill levels", /^# to Level of all ((Fire|Cold|Lightning|Chaos|Physical) )?Spell Skills$/, 5, 34),
  minionLevels: stat("Minion skill levels", /^# to Level of all Minion Skills$/, 5, 34),
  trapLevels: stat("Trap skill levels", /^# to Level of all Trap Skills$/, 5, 34),
  attackSpeed: stat("Attack speed", /^#% increased Attack Speed$/, 25, 18),
  castSpeed: stat("Cast speed", /^#% increased Cast Speed$/, 35, 18),
  critChance: stat("Critical chance", /^(#% to Critical Hit Chance|#% increased Critical Hit Chance( for (Attacks|Spells))?)$/, 5, 12),
  critDamage: stat("Critical damage", /^(#% to Critical Damage Bonus|#% increased Critical (Spell )?Damage Bonus)$/, 39, 15),
  flatPhysical: stat("Flat physical to attacks", /^Adds # to # Physical Damage to Attacks$/i, 16, 17),
  flatElemental: stat("Flat elemental to attacks", /^Adds # to # (Fire|Cold|Lightning) damage to Attacks$/i, 35, 14),
  spellDamage: stat("Spell damage", /^#% increased Spell Damage$/, 110, 20),
  extraDamage: stat("Damage gained as extra", /^Gain #% of Damage as Extra (Fire|Cold|Lightning|Chaos|Physical) Damage$/, 30, 20),
  trapDamage: stat("Trap damage", /^(#% increased Trap Damage|Traps deal #% increased Damage)$/, 100, 18),
  minionDamage: stat("Minion damage", /^Minions deal #% increased Damage$/, 100, 14),
  bowArrows: stat("Additional arrows", /^(Bow Attacks fire # additional Arrows?|(Bow Attacks have )?#% Surpassing chance to fire an additional (Projectile|Arrow))$/, 100, 28),
  charmSlots: stat("Charm slots", /^(Has )?# Charm Slots?$/, 3, 6),
} satisfies Record<string, StatDefinition>;

export type StatKey = keyof typeof STATS;

export interface StatRoll {
  key: StatKey;
  label: string;
  text: string;
  tier?: number;
  /** 0 is the worst roll and 1 the best. */
  quality: number;
}

const entries = Object.entries(STATS) as [StatKey, StatDefinition][];

function quality(mod: Mod, top: number): number {
  if (mod.tier) return Math.max(0.05, 1 - (mod.tier - 1) * 0.17);
  const average = mod.values.reduce((sum, value) => sum + value, 0) / Math.max(1, mod.values.length);
  return Math.min(1, Math.max(0, average / top));
}

/** Matches an item's own modifiers to known stats. Runes are ignored because anyone can add them. */
export function readStats(mods: Mod[]): StatRoll[] {
  const rolls: StatRoll[] = [];
  for (const mod of mods) {
    if (mod.source === "rune" || mod.source === "enchant") continue;
    for (const [key, definition] of entries) {
      if (!definition.pattern.test(mod.template)) continue;
      // An implicit belongs to the base, so every copy of the item has it.
      const share = mod.source === "implicit" ? 0.5 : 1;
      const q = mod.source === "implicit" ? quality({ ...mod, tier: undefined }, definition.top) : quality(mod, definition.top);
      rolls.push({ key, label: definition.label, text: mod.text, tier: mod.tier, quality: q * share });
    }
  }
  return rolls;
}
