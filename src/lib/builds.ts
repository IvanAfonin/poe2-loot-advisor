import type { StatKey } from "@/lib/item/stats";
import type { Defence } from "@/lib/gameData";

export interface Build {
  id: string;
  name: string;
  ascendancy: string;
  /** Share of level 90+ softcore trade characters playing this ascendancy, in percent. */
  share: number;
  summary: string;
  /** Item classes this build wields, exactly as the game names them. */
  weapons: string[];
  offhands: string[];
  /** Armour made only of these defences fits the build. */
  defences: Defence[];
  /** Whether weapon damage per second matters. */
  usesWeaponDamage: boolean;
  /** Stats that make an item interesting to this build in particular, with their weight. */
  stats: Partial<Record<StatKey, number>>;
  uniques: string[];
  guide: { label: string; url: string; note?: string };
}

/** When and where the ladder shares below were read. */
export const LADDER = {
  date: "2026-12-21",
  source: "https://mgn.gg/poe2/meta-movers",
};

export const BUILDS: Build[] = [
  {
    id: "master-at-arms-charged-slash",
    name: "Charged Slash",
    ascendancy: "Master at Arms",
    share: 23.52,
    summary: "Two-handed swords, armour, physical damage and melee skill levels.",
    weapons: ["Two Hand Swords"],
    offhands: [],
    defences: ["ar"],
    usesWeaponDamage: true,
    stats: { meleeLevels: 36, flatPhysical: 24, attackSpeed: 22, armourToElemental: 18, strength: 12, spirit: 20, flatElemental: 10 },
    uniques: ["Greentusk", "Blood Price", "Constricting Command", "Chernobog's Pillar", "Heart of the Well", "Beira's Anguish", "Sanguis Heroum", "Valako's Roar", "For Utopia"],
    guide: { label: "Conquest Capped", url: "https://conquestcapped.com/guides/path-of-exile-2/charged-slash-master-at-arms-build/" },
  },
  {
    id: "acolyte-ice-shot",
    name: "Ice Shot",
    ascendancy: "Acolyte of Chayula",
    share: 14.13,
    summary: "Bow and quiver, evasion, projectile skill levels and flat damage.",
    weapons: ["Bows"],
    offhands: ["Quivers"],
    defences: ["ev", "es"],
    usesWeaponDamage: true,
    stats: { projectileLevels: 36, bowArrows: 30, flatElemental: 20, attackSpeed: 22, flatPhysical: 14, rarity: 16 },
    uniques: ["Cadiro's Gambit", "Yoke of Suffering", "Coward's Legacy", "The Fall of the Axe", "Rite of Passage"],
    guide: { label: "Conquest Capped", url: "https://conquestcapped.com/guides/path-of-exile-2/ice-shot-acolyte-of-chayula-build/" },
  },
  {
    id: "infiltrator-traps",
    name: "Traps",
    ascendancy: "Infiltrator",
    share: 8.92,
    summary: "Traps with a dagger on swap, evasion and energy shield.",
    weapons: ["Traps", "Daggers"],
    offhands: [],
    defences: ["ev", "es"],
    usesWeaponDamage: true,
    stats: { trapLevels: 36, trapDamage: 24, flatElemental: 18, flatPhysical: 18, attackSpeed: 18, spirit: 18, allAttributes: 14 },
    uniques: ["Nightwalker", "Goldrim", "Foxshade"],
    guide: { label: "Conquest Capped", url: "https://conquestcapped.com/guides/path-of-exile-2/trap-infiltrator-build/" },
  },
  {
    id: "deadeye-lightning-arrow",
    name: "Lightning Arrow",
    ascendancy: "Deadeye",
    share: 5.85,
    summary: "Bow and quiver, hybrid evasion and energy shield, lightning damage and rarity.",
    weapons: ["Bows"],
    offhands: ["Quivers"],
    defences: ["ev", "es"],
    usesWeaponDamage: true,
    stats: { projectileLevels: 36, bowArrows: 30, flatElemental: 22, attackSpeed: 20, critDamage: 16, critChance: 14, rarity: 20, spirit: 26, dexterity: 12 },
    uniques: [],
    guide: { label: "Mobalytics", url: "https://mobalytics.gg/poe-2/builds/budget-optimized-lightning-arrow-deadeye", note: "Written for patch 0.3, before 1.0." },
  },
  {
    id: "infernalist-minions",
    name: "Minion army",
    ascendancy: "Infernalist",
    share: 5.64,
    summary: "Sceptre and wand, armour, minion skill levels and spirit.",
    weapons: ["Sceptres", "Wands"],
    offhands: [],
    defences: ["ar", "es"],
    usesWeaponDamage: false,
    stats: { minionLevels: 45, spirit: 34, spiritPercent: 34, minionDamage: 22 },
    uniques: [],
    guide: { label: "Mobalytics", url: "https://mobalytics.gg/poe-2/builds/p4wnyhof-minion-witch", note: "The author marks it as work in progress." },
  },
  {
    id: "titan-earthshatter",
    name: "Earthshatter",
    ascendancy: "Titan",
    share: 4.55,
    summary: "Maces, armour, attack speed and flat damage.",
    weapons: ["One Hand Maces", "Two Hand Maces"],
    offhands: [],
    defences: ["ar"],
    usesWeaponDamage: true,
    stats: { attackSpeed: 30, flatPhysical: 18, flatElemental: 16, strength: 10 },
    uniques: [],
    guide: { label: "Mobalytics", url: "https://mobalytics.gg/poe-2/builds/circus-circle-games-earthshatter-titan", note: "The author marks it as work in progress." },
  },
  {
    id: "assassin-daggers",
    name: "Dual daggers",
    ascendancy: "Assassin",
    share: 4.32,
    summary: "Two daggers, evasion and energy shield, melee skill levels.",
    weapons: ["Daggers"],
    offhands: [],
    defences: ["ev", "es"],
    usesWeaponDamage: true,
    stats: { meleeLevels: 36, flatPhysical: 24, flatElemental: 16, attackSpeed: 20, spirit: 18 },
    uniques: ["Viper's Pledge", "Belmund's Bane", "Sorrowshroud", "Gloomform", "Pale Sovereign's Demand", "Seske's Spoon"],
    guide: { label: "Mobalytics", url: "https://mobalytics.gg/poe-2/builds/scorpius-shadow-league-starter" },
  },
];
