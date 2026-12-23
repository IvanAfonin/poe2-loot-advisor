import builds from "@/data/builds.json";
import gear from "@/data/gear.json";
import { type Defence, isUnique, uniqueNames } from "@/lib/gameData";
import { STATS, type StatKey } from "@/lib/item/stats";

export interface Build {
  id: string;
  name: string;
  /** Empty for the player's own builds. */
  ascendancy: string;
  /** Share of level 90+ softcore trade characters playing this ascendancy, in percent. */
  share?: number;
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
  guide?: { label: string; url: string; note?: string };
}

/** A build the player or an AI app added. `src-tauri/src/recipe.rs` has the same shape. */
export interface OwnBuild {
  id: string;
  name: string;
  /** Weapon and off-hand item classes. */
  gear: string[];
  defences: Defence[];
  stats: StatKey[];
  uniques: string[];
}

/** When and where the ladder shares below were read. */
export const LADDER = {
  date: "2026-12-21",
  source: "https://mgn.gg/poe2/meta-movers",
};

/** The list lives in JSON because the MCP server, written in Rust, reads it too. */
export const BUILDS = builds as Build[];
export const WEAPONS = gear.weapons;
export const OFFHANDS = gear.offhands;
export const DEFENCES: { id: Defence; label: string }[] = [
  { id: "ar", label: "Armour" },
  { id: "ev", label: "Evasion" },
  { id: "es", label: "Energy shield" },
];

export const buildTitle = (build: Build) => [build.ascendancy, build.name].filter(Boolean).join(" ");
/** The shortest name that still says which build it is. */
export const buildLabel = (build: Build) => build.ascendancy || build.name;

const WEAPON_DAMAGE: StatKey[] = ["meleeLevels", "projectileLevels", "trapLevels", "attackSpeed", "flatPhysical", "flatElemental", "bowArrows"];
const CASTER: StatKey[] = ["spellLevels", "minionLevels", "castSpeed", "spellDamage", "minionDamage"];

/** Fills in what the player doesn't have to choose. */
export function fromOwn(own: OwnBuild): Build {
  const casts = own.stats.some((key) => CASTER.includes(key)) && !own.stats.some((key) => WEAPON_DAMAGE.includes(key));
  return {
    id: own.id,
    name: own.name.replace(/\s+/g, " "),
    ascendancy: "",
    summary: [...own.gear, ...own.defences.map((id) => DEFENCES.find((defence) => defence.id === id)!.label)].join(", "),
    weapons: own.gear.filter((name) => WEAPONS.includes(name)),
    offhands: own.gear.filter((name) => OFFHANDS.includes(name)),
    defences: own.defences,
    usesWeaponDamage: !casts,
    // The same range as the weights of the built-in builds.
    stats: Object.fromEntries(own.stats.map((key) => [key, Math.min(36, Math.max(16, Math.round(STATS[key].weight * 1.4)))])),
    uniques: own.uniques,
  };
}

/** Words in build guides that point at a stat, besides the stat's own label. */
const HINTS: Partial<Record<StatKey, RegExp>> = {
  life: /\b(max(imum)? )?life\b/i,
  energyShield: /\benergy shield\b|\bES\b/,
  chaosRes: /\bchaos res/i,
  allRes: /\ball (elemental )?res/i,
  movementSpeed: /\bmove(ment)? speed\b/i,
  spirit: /\bspirit\b/i,
  rarity: /\b(item )?rarity\b|\bmagic find\b/i,
  meleeLevels: /\blevels? (of|to) (all )?(melee|attack) skills?\b|\bmelee (skill )?levels?\b/i,
  projectileLevels: /\blevels? (of|to) (all )?(projectile|attack) skills?\b|\bprojectile (skill )?levels?\b/i,
  spellLevels: /\blevels? (of|to) (all )?(\w+ )?spell skills?\b|\bspell (skill )?levels?\b/i,
  minionLevels: /\blevels? (of|to) (all )?minion skills?\b|\bminion (skill )?levels?\b/i,
  trapLevels: /\blevels? (of|to) (all )?trap skills?\b|\btrap (skill )?levels?\b/i,
  attackSpeed: /\battack speed\b/i,
  castSpeed: /\bcast speed\b/i,
  critChance: /\bcrit(ical)?( hit| strike)? chance\b/i,
  critDamage: /\bcrit(ical)? (damage|multi)/i,
  flatPhysical: /\b(flat|added) phys/i,
  flatElemental: /\b(flat|added) (elemental|fire|cold|lightning)/i,
  spellDamage: /\bspell damage\b/i,
  extraDamage: /\bas extra\b/i,
  minionDamage: /\bminion damage\b|\bminions deal\b/i,
  bowArrows: /\badditional (arrow|projectile)s?\b/i,
};
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Reads a build guide or a list of stats, and picks out the gear it names. */
export function readGuide(text: string): Pick<OwnBuild, "gear" | "defences" | "stats" | "uniques"> {
  // "Two Hand Swords" is also written "two-handed sword".
  const mentions = (itemClass: string) => {
    const singular = itemClass === "Staves" ? "sta(?:ff|ves)" : itemClass === "Quarterstaves" ? "quartersta(?:ff|ves)" : itemClass === "Foci" ? "foc(?:us|i)" : `${escape(itemClass.replace(/s$/, ""))}s?`;
    return new RegExp(`\\b${singular.replace(" Hand ", " hand(?:ed)? ").replace(/ /g, "[ -]")}\\b`, "i").test(text);
  };
  return {
    gear: [...WEAPONS, ...OFFHANDS].filter(mentions),
    defences: DEFENCES.filter(({ id }) => (id === "ar" ? /\barmou?r\b(?! (piece|slot|set)s?)/i : id === "ev" ? /\bevasion\b/i : /\benergy shield\b|\bES\b/).test(text)).map(({ id }) => id),
    stats: (Object.keys(STATS) as StatKey[]).filter((key) => HINTS[key]?.test(text) ?? new RegExp(`\\b${escape(STATS[key].label)}\\b`, "i").test(text)),
    // Case matters here, because some uniques are named like ordinary words.
    uniques: uniqueNames().filter((name) => isUnique(name) && new RegExp(`(^|[^\\w])${escape(name)}($|[^\\w])`).test(text)),
  };
}

export function ownBuildId(name: string, taken: string[]): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "build";
  let id = `own-${slug}`;
  for (let count = 2; taken.includes(id); count++) id = `own-${slug}-${count}`;
  return id;
}
