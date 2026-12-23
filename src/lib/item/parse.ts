import { findBaseIn } from "@/lib/gameData";
import type { Item, Mod, ModSource, Rarity } from "./types";

const SEPARATOR = /^-{8}$/;
const RARITIES: Rarity[] = ["Normal", "Magic", "Rare", "Unique", "Currency", "Gem"];
const CANNOT_USE = "You cannot use this item";
/** `{ Prefix Modifier "Crackling" (Tier: 7) — Damage, Attack }` */
const MOD_HEADER = /^\{\s*(.*?)\s*\}$/;
/** The possible range after a rolled value: `103(101-110)%`. */
const ROLL_RANGE = /(\d)\((?:-?[\d.]+(?:-{1,2}[\d.]+)?|\.\.\.)\)/g;
const SUFFIX_TAG = /\s*\((rune|enchant|implicit|desecrated|fractured|crafted|augmented)\)\s*$/;
const NUMBER = /[+-]?\d+(?:\.\d+)?/g;

/** Splits text that holds several copied items. */
export function splitItems(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/^(?=Item Class: )/m)
    .map((part) => part.trim())
    .filter((part) => part.startsWith("Item Class: "));
}

function toSections(raw: string): string[][] {
  const sections: string[][] = [[]];
  for (const line of raw.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = line.trim();
    if (SEPARATOR.test(trimmed)) sections.push([]);
    else if (trimmed) sections[sections.length - 1].push(trimmed);
  }
  return sections.filter((section) => section.length > 0);
}

function parseMod(line: string, source: ModSource, tier?: number): Mod {
  let text = line.replace(/ — Unscalable Value$/, "").replace(ROLL_RANGE, "$1");
  let tag: string | undefined;
  for (let match = text.match(SUFFIX_TAG); match; match = text.match(SUFFIX_TAG)) {
    tag = match[1];
    text = text.slice(0, match.index);
  }
  if (tag === "rune" || tag === "enchant" || tag === "implicit") source = tag;
  const values = (text.match(NUMBER) ?? []).map(Number);
  return { text, template: text.replace(NUMBER, "#"), values, source, tier };
}

function sourceOf(header: string): ModSource {
  if (/Implicit/.test(header)) return "implicit";
  if (/Unique/.test(header)) return "unique";
  if (/Prefix/.test(header)) return "prefix";
  if (/Suffix/.test(header)) return "suffix";
  if (/Enhancement/.test(header)) return "enchant";
  return "explicit";
}

/** Property lines such as `Armour: 174 (augmented)`. */
const PROPERTY = /^([A-Z][A-Za-z' ]+): (.+)$/;

function isModSection(section: string[]): boolean {
  return section.some((line) => MOD_HEADER.test(line) || SUFFIX_TAG.test(line));
}

/** Without modifier details, mods are the plain lines that contain a number or a known shape. */
function looksLikeMod(line: string): boolean {
  return /\d/.test(line) && !PROPERTY.test(line) && !/^(Right[- ]?click|Place|Travel|Can be)/i.test(line);
}

function parseMods(sections: string[][]): Mod[] {
  const mods: Mod[] = [];
  const detailed = sections.some((section) => section.some((line) => MOD_HEADER.test(line)));
  for (const section of sections) {
    if (section[0].startsWith("Grants Skill:")) continue;
    if (detailed) {
      if (!isModSection(section)) continue;
      let source: ModSource = "explicit";
      let tier: number | undefined;
      for (const line of section) {
        const header = line.match(MOD_HEADER)?.[1];
        if (header) {
          source = sourceOf(header);
          const found = header.match(/\(Tier: (\d+)\)/);
          tier = found ? Number(found[1]) : undefined;
        } else {
          mods.push(parseMod(line, source, tier));
        }
      }
    } else {
      for (const line of section) {
        if (looksLikeMod(line)) mods.push(parseMod(line, "explicit"));
      }
    }
  }
  return mods;
}

function averageDamage(value: string | undefined): number {
  if (!value) return 0;
  let total = 0;
  for (const [, low, high] of value.matchAll(/(\d+)-(\d+)/g)) total += (Number(low) + Number(high)) / 2;
  return total;
}

function number(value: string | undefined): number | undefined {
  const match = value?.replace(/(\d),(?=\d{3})/g, "$1").match(/[+-]?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : undefined;
}

/** Reads one item copied with Ctrl+C. Returns null when the text is not an item. */
export function parseItem(raw: string): Item | null {
  const sections = toSections(raw);
  const header = sections.shift();
  if (!header?.[0].startsWith("Item Class: ")) return null;

  const itemClass = header[0].slice("Item Class: ".length);
  const rarityText = header.find((line) => line.startsWith("Rarity: "))?.slice("Rarity: ".length);
  const rarity = RARITIES.find((value) => value === rarityText) ?? "Other";

  let names = header.filter((line) => !/^(Item Class|Rarity): /.test(line) && !line.startsWith(CANNOT_USE));
  // The "You cannot use this item" notice can push the name into the next section.
  if (names.length === 0) names = sections.shift() ?? [];
  if (names.length === 0) return null;

  const properties = new Map<string, string>();
  for (const section of sections) {
    for (const line of section) {
      const match = line.match(PROPERTY);
      if (match && !properties.has(match[1])) properties.set(match[1], match[2]);
    }
  }

  const flags = sections.filter((section) => section.length === 1).map(([line]) => line);
  const identified = !flags.some((line) => /^Unidentified\b/.test(line));
  const clean = (name: string) => name.replace(/^(Superior|Exceptional) /, "");
  const name = clean(names[0]);
  const baseLine = clean(names[1] ?? names[0]);

  const speed = number(properties.get("Attacks per Second"));
  const physical = averageDamage(properties.get("Physical Damage"));
  const elemental = ["Elemental", "Fire", "Cold", "Lightning", "Chaos"].reduce(
    (sum, type) => sum + averageDamage(properties.get(`${type} Damage`)),
    0,
  );

  return {
    raw,
    itemClass,
    rarity,
    name,
    baseType: findBaseIn(baseLine),
    itemLevel: number(properties.get("Item Level")),
    waystoneTier: itemClass === "Waystones" ? number(name.match(/Tier (\d+)/)?.[1] ?? names.join(" ").match(/Tier (\d+)/)?.[1]) : undefined,
    stackSize: number(properties.get("Stack Size")) ?? 1,
    quality: number(properties.get("Quality")) ?? 0,
    sockets: properties.get("Sockets")?.match(/S/g)?.length ?? 0,
    identified,
    corrupted: flags.some((line) => /^(Twice )?Corrupted$/.test(line)),
    mirrored: flags.includes("Mirrored"),
    exceptional: names.some((line) => line.startsWith("Exceptional ")),
    ...(speed && {
      dps: {
        physical: physical * speed,
        elemental: elemental * speed,
        total: (physical + elemental) * speed,
      },
    }),
    mods: identified || rarity === "Unique" ? parseMods(sections) : [],
  };
}
