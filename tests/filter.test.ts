import { describe, expect, test } from "bun:test";
import { BUILDS } from "@/lib/builds";
import { generateFilter, MARKER } from "@/lib/filter/generate";
import { collectBaseTypes } from "@/lib/filter/neversink";
import { baseInfo, isFilterType } from "@/lib/gameData";
import { PriceBook } from "@/lib/prices";

const base = await Bun.file("src/assets/filters/semi-strict.filter").text();
const entry = (name: string, divine: number, unique = false, baseType: string | null = null) => ({
  name, divine, unique, baseType, category: "x", variant: null, corrupted: false, listings: null,
});
const prices = new PriceBook({
  league: "Test", fetchedAt: 0, exaltedPerDivine: 300, chaosPerDivine: 26, missing: [],
  prices: [entry("Divine Orb", 1), entry("Orb of Alchemy", 0.004), entry("Not A Real Orb", 5), entry("Omen of Chaotic Rarity", 31), entry("Mjölner", 5, true, "Runemastered Torment Club"), entry("Mageblood", 80, true, "Utility Belt")],
});
const options = { strictness: "semi-strict" as const, highlightAt: 10, minItemLevel: 75, builds: BUILDS, prices };
const filter = generateFilter(base, options, new Date("2026-12-23T12:00:00Z"));
const ours = filter.text.slice(0, filter.text.indexOf("#==== NeverSink"));

describe("generateFilter", () => {
  test("highlights what is worth it and drops names the game would reject", () => {
    expect(filter.valuable).toEqual(["Divine Orb", "Omen of Chaotic Rarity"]);
    expect(filter.valuableUniqueBases).toEqual(["Utility Belt"]);
    expect(filter.text).not.toContain("Not A Real Orb");
  });

  test("keeps NeverSink's filter unchanged below our rules", () => {
    expect(filter.text.startsWith(MARKER)).toBe(true);
    expect(filter.text.endsWith(base)).toBe(true);
  });

  test("uses only syntax and names that NeverSink's filter uses", () => {
    const keywords = new Set(base.match(/^\s*[A-Z][A-Za-z]+/gm)!.map((word) => word.trim()));
    const classes = new Set([...base.matchAll(/^\s*Class == (.+)$/gm)].flatMap(([, list]) => list.match(/"[^"]+"/g)!));
    for (const line of ours.split("\n").filter((text) => text.startsWith("\t"))) {
      const [keyword] = line.trim().split(" ");
      expect(keywords).toContain(keyword);
      if (keyword === "Class") for (const name of line.match(/"[^"]+"/g)!) expect(classes).toContain(name);
    }
    for (const type of collectBaseTypes(ours)) expect(isFilterType(type) || baseInfo(type) !== undefined).toBe(true);
  });

  test("never hides anything itself", () => {
    expect(ours).not.toMatch(/^Hide/m);
  });

  test("works without prices or builds", () => {
    const empty = generateFilter(base, { ...options, prices: null, builds: [] }, new Date());
    expect(empty.text.endsWith(base)).toBe(true);
    expect(empty.valuable).toEqual([]);
  });
});
