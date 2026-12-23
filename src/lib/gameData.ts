import bases from "@/data/bases.json";
import tiers from "@/data/tiers.json";
import uniques from "@/data/uniques.json";
import type { Tier } from "@/lib/filter/neversink";

export type Defence = "ar" | "ev" | "es";

const baseMap = new Map(
  Object.entries(bases as Record<string, { c: string; d?: string }>).map(([name, base]) => [
    name,
    { category: base.c, defences: (base.d?.split("+") ?? []) as Defence[] },
  ]),
);
const uniqueMap = new Map(Object.entries(uniques as Record<string, string[]>));

const uniquesByBase = new Map<string, string[]>();
for (const [name, list] of uniqueMap) {
  for (const base of list) {
    uniquesByBase.set(base, [...(uniquesByBase.get(base) ?? []), name]);
  }
}

export const baseInfo = (name: string) => baseMap.get(name);
export const isUnique = (name: string) => uniqueMap.has(name);
export const uniquesOnBase = (base: string) => uniquesByBase.get(base) ?? [];
export const uniqueBases = (name: string) => uniqueMap.get(name) ?? [];

export const economyVersion = tiers.version;
export const economyTier = (name: string) => (tiers.names as Record<string, Tier>)[name];
export const uniqueBaseTier = (base: string) => (tiers.uniqueBases as Record<string, Tier>)[base];

const filterTypes = new Set(tiers.filterTypes);
/** True when NeverSink's filter names this base type, so the game is known to accept it. */
export const isFilterType = (name: string) => filterTypes.has(name);

/** Finds the base inside a magic item's name, such as "Crackling Temple Maul of the Brute". */
export function findBaseIn(name: string): string | null {
  const words = name.split(" ");
  for (let length = words.length; length > 0; length--) {
    for (let start = 0; start + length <= words.length; start++) {
      const candidate = words.slice(start, start + length).join(" ");
      if (baseMap.has(candidate)) return candidate;
    }
  }
  return null;
}
