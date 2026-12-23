export type Tier = "S" | "A" | "B" | "C" | "D" | "E";

/** Which NeverSink tier labels map to which of our tiers, per rule type. */
const NAME_TIERS: Record<string, Tier> = { s: "S", a: "A", b: "B", c: "C", d: "D", e: "E" };
const UNIQUE_TIERS: Record<string, Tier> = {
  t1: "S",
  t2: "A",
  multispecialhigh: "B",
  multispecial: "B",
  t3boss: "C",
  t3: "C",
  hideable: "E",
};
const NAME_RULES = /^(currency|sockets|gems->lineage|fragments|specialcurrency)/;

function quoted(line: string): string[] {
  return [...line.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

/** Every full base type the filter names. The game has accepted these, so they are safe to reuse. */
export function collectBaseTypes(filter: string): Set<string> {
  const types = new Set<string>();
  for (const line of filter.split(/\r?\n/)) {
    if (/^\s*BaseType ==/.test(line)) quoted(line).forEach((type) => types.add(type));
  }
  return types;
}

/** Reads the economy tiers NeverSink encodes in its rule comments. */
export function extractTiers(filter: string): {
  names: Record<string, Tier>;
  uniqueBases: Record<string, Tier>;
} {
  const names: Record<string, Tier> = {};
  const uniqueBases: Record<string, Tier> = {};
  let target: Record<string, Tier> | null = null;
  let tier: Tier | undefined;

  for (const line of filter.split(/\r?\n/)) {
    if (/^#?\s*(Show|Hide)\b/.test(line)) {
      target = null;
      const tag = line.match(/^Show.*\$type->(\S+) \$tier->(\S+)/);
      if (!tag) continue;
      const [, type, label] = tag;
      if (type === "uniques") {
        target = uniqueBases;
        tier = UNIQUE_TIERS[label];
      } else if (NAME_RULES.test(type)) {
        target = names;
        tier = NAME_TIERS[label];
      }
    } else if (target && tier && /^\s*BaseType\s/.test(line)) {
      for (const name of quoted(line)) target[name] ??= tier;
    }
  }
  return { names, uniqueBases };
}

/** Which resource (see src/data/resources.json) each NeverSink rule type belongs to. */
const GROUPS: [RegExp, string][] = [
  [/^currency->essence$/, "essences"],
  [/^currency->omen$/, "omens"],
  [/^currency->emotions$/, "delirium"],
  [/^currency->catalysts$/, "catalysts"],
  [/^(currency->splinter|fragments->|maplike->special|miscmapitemsextra)/, "fragments"],
  [/^currency(->leveling)?$/, "currency"],
  [/^sockets->general$/, "runes"],
  [/^gems->lineage$/, "gems"],
];

/** Sorts base types into resources, by the NeverSink rules that name them. */
export function extractGroups(filters: string[]): Record<string, string[]> {
  const groups = new Map<string, string>();
  for (const filter of filters) {
    let group: string | undefined;
    let unique = false;
    for (const line of filter.split(/\r?\n/)) {
      if (/^#?\s*(Show|Hide)\b/.test(line)) {
        const type = line.match(/^(?:Show|Hide).*\$type->(\S+)/)?.[1];
        group = type && GROUPS.find(([pattern]) => pattern.test(type))?.[1];
        unique = false;
      } else if (/^\s*Rarity Unique/.test(line)) {
        unique = true;
      } else if (group && !unique && /^\s*BaseType ==/.test(line)) {
        for (const name of quoted(line)) if (!groups.has(name)) groups.set(name, group);
      }
    }
  }
  const result: Record<string, string[]> = {};
  for (const [name, group] of groups) (result[group] ??= []).push(name);
  for (const names of Object.values(result)) names.sort();
  return result;
}
