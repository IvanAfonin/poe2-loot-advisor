import { describe, expect, test } from "bun:test";
import { BUILDS } from "@/lib/builds";
import { assembleFilter, generateRules, MARKER } from "@/lib/filter/generate";
import { collectBaseTypes } from "@/lib/filter/neversink";
import { previewDrops } from "@/lib/filter/preview";
import { itemRule, nextRuleId, type Recipe, RESOURCES } from "@/lib/filter/recipe";
import { type Drop, lookOf, parseFilter } from "@/lib/filter/simulate";
import { isFilterType } from "@/lib/gameData";
import { PriceBook } from "@/lib/prices";

const base = await Bun.file("src/assets/filters/semi-strict.filter").text();
const entry = (name: string, divine: number, more = {}) => ({
  name, divine, unique: false, baseType: null, category: "Currency", variant: null, corrupted: false, listings: null, thin: false, ...more,
});
const prices = new PriceBook({
  league: "Test", fetchedAt: 0, exaltedPerDivine: 300, chaosPerDivine: 26, missing: [],
  prices: [
    entry("Divine Orb", 1),
    entry("Orb of Transmutation", 0.0001),
    entry("Orb of Augmentation", 0.0001, { thin: true }),
    entry("Not A Real Orb", 5),
    entry("Mageblood", 80, { unique: true, baseType: "Utility Belt" }),
  ],
});
const recipe: Recipe = {
  name: "Test", strictness: "semi-strict", builds: [], ownBuilds: [], highlightAt: 10, minItemLevel: 75, resources: {}, rules: [], autoSave: false,
};
const rulesFor = (change: Partial<Recipe> = {}, builds = BUILDS, book: PriceBook | null = prices) => generateRules({ ...recipe, ...change }, builds, book);
const drop = (baseType: string, itemClass = "Stackable Currency", more: Partial<Drop> = {}): Drop => ({
  baseType, itemClass, rarity: "Normal", ...more, properties: { AreaLevel: 80, ItemLevel: 80, StackSize: 1, Height: 1, Width: 1, ...more.properties },
});
const look = (item: Drop, rules: string) => lookOf(item, [...parseFilter(rules), ...parseFilter(base)]);
const resources = (value: "hide" | "valuable") => Object.fromEntries(RESOURCES.filter(({ priced }) => priced || value === "hide").map(({ id }) => [id, value]));

describe("generateRules", () => {
  test("highlights what is worth it and drops names the game would reject", () => {
    const rules = rulesFor();
    expect(look(drop("Divine Orb"), rules).rule).toContain("Worth 10+");
    expect(look(drop("Utility Belt", "Belts", { rarity: "Unique" }), rules).rule).toContain("can be worth");
    expect(rules).not.toContain("Not A Real Orb");
  });

  test("uses only syntax and names that NeverSink's filter uses", () => {
    const rules = rulesFor({
      resources: resources("hide"),
      rules: [{ ...itemRule("rule-1", "Exalted Orb", "highlight"), minStackSize: 5, minItemLevel: 1, minQuality: 1, minSockets: 1, rarities: ["Normal"] }],
    });
    const keywords = new Set(base.match(/^\s*[A-Z][A-Za-z]+/gm)!.map((word) => word.trim()));
    for (const line of rules.split("\n").filter((text) => text.startsWith("\t"))) expect(keywords).toContain(line.trim().split(" ")[0]);
    for (const type of collectBaseTypes(rules)) expect(isFilterType(type) || type.startsWith("Uncut ")).toBe(true);
  });

  test("hides nothing until the player asks for it", () => {
    expect(rulesFor()).not.toMatch(/^Hide/m);
  });

  test("hides a whole resource", () => {
    const rules = rulesFor({ resources: { currency: "hide" } });
    expect(look(drop("Orb of Transmutation"), rules).visible).toBe(false);
    expect(look(drop("Waystone (Tier 15)", "Waystones", { properties: { WaystoneTier: 15 } }), rules).visible).toBe(true);
  });

  test("“valuable” hides cheap items but keeps those without a trusted price", () => {
    const rules = rulesFor({ resources: { currency: "valuable" } });
    expect(look(drop("Orb of Transmutation"), rules).visible).toBe(false);
    expect(look(drop("Divine Orb"), rules).visible).toBe(true);
    expect(rules).not.toContain("Orb of Augmentation");
    expect(rulesFor({ resources: { currency: "valuable" } }, BUILDS, null)).not.toMatch(/^Hide/m);
  });

  test("the player's own rules win", () => {
    const rules = rulesFor({ resources: { currency: "hide" }, rules: [itemRule("rule-1", "Orb of Transmutation", "highlight")] });
    expect(look(drop("Orb of Transmutation"), rules)).toMatchObject({ visible: true, fontSize: 45 });
  });

  test("a rule whose only item is unknown does nothing", () => {
    expect(rulesFor({ rules: [itemRule("rule-1", "Not A Real Orb", "hide")] })).not.toMatch(/^Hide/m);
  });

  test("works without prices or builds", () => {
    expect(rulesFor({}, [], null)).toBe("");
  });
});

test("the file keeps NeverSink's filter unchanged below our rules", () => {
  const text = assembleFilter(rulesFor(), base, recipe, BUILDS, prices);
  expect(text.startsWith(MARKER)).toBe(true);
  expect(text.endsWith(base)).toBe(true);
});

test("rule ids stay unique after a removal", () => {
  const rules = [itemRule("rule-3", "Divine Orb", "show"), itemRule("rule-1", "Exalted Orb", "show")];
  expect(rules.map(({ id }) => id)).not.toContain(nextRuleId(rules));
});

describe("the preview", () => {
  test("follows Continue, first match and the default", () => {
    const blocks = parseFilter('Show\n\tClass == "Rings"\n\tSetFontSize 20\n\tContinue\nHide # rings\n\tBaseType "Ring"\nShow\n');
    expect(lookOf(drop("Gold Ring", "Rings"), blocks)).toMatchObject({ visible: false, fontSize: 20, rule: "rings" });
    expect(lookOf(drop("Orb"), parseFilter("")).visible).toBe(true);
  });

  test("only shows drops that exist, and shows Divine Orbs at every strictness", async () => {
    for (const { drop: item } of previewDrops(BUILDS, [])) {
      expect([item.baseType, isFilterType(item.baseType) || /^(Uncut|Waystone|Gold)/.test(item.baseType)]).toEqual([item.baseType, true]);
    }
    for (const file of new Bun.Glob("*.filter").scanSync("src/assets/filters")) {
      const blocks = parseFilter(await Bun.file(`src/assets/filters/${file}`).text());
      expect(lookOf(drop("Divine Orb"), blocks).visible).toBe(true);
    }
  });
});
