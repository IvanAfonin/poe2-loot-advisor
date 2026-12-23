import { describe, expect, test } from "bun:test";
import { BUILDS } from "@/lib/builds";
import { evaluate } from "@/lib/evaluate";
import { isUnique } from "@/lib/gameData";
import { parseItem } from "@/lib/item/parse";
import { PriceBook, type Price } from "@/lib/prices";
import * as items from "./items";

const price = (name: string, divine: number, extra: Partial<Price> = {}): Price => ({
  name, divine, category: "Currency", unique: false, baseType: null, variant: null, corrupted: false, listings: null, ...extra,
});
const book = new PriceBook({
  league: "Test", fetchedAt: 0, exaltedPerDivine: 300, chaosPerDivine: 26, missing: [],
  prices: [
    price("Divine Orb", 1),
    price("Uncut Skill Gem (Level 19)", 0.001),
    price("Omen of the Hunt", 15, { thin: true }),
    price("Mageblood", 80, { unique: true, baseType: "Utility Belt" }),
    price("The Eternal Spark", 0.002, { unique: true, baseType: "Crystal Focus" }),
    price("Greentusk", 0.1, { unique: true, baseType: "Sanctuary Sword" }),
  ],
});
const rules = { tradeAt: 5, sellAnywayAt: 300 };
const run = (text: string, builds = BUILDS, prices: PriceBook | null = book) => evaluate(parseItem(text)!, builds, prices, rules);
const greentusk = "Item Class: Two Hand Swords\nRarity: Unique\nGreentusk\nSanctuary Sword\n--------\nItem Level: 70";

describe("evaluate", () => {
  test("prices the whole stack", () => {
    expect(run(items.divines)).toMatchObject({ verdict: "trade", value: { low: 900, high: 900 } });
  });

  test("separates valuable and cheap uniques", () => {
    expect(run(items.mageblood).verdict).toBe("trade");
    expect(run(items.uniqueFocus).verdict).toBe("skip");
  });

  test("keeps a unique for a build unless it is worth too much", () => {
    expect(run(greentusk)).toMatchObject({ verdict: "keep" });
    expect(run(greentusk, [])).toMatchObject({ verdict: "trade" });
    expect(evaluate(parseItem(greentusk)!, BUILDS, book, { tradeAt: 5, sellAnywayAt: 20 }).verdict).toBe("trade");
  });

  test("keeps cheap currency instead of skipping it", () => {
    expect(run(items.uncutGem).verdict).toBe("keep");
  });

  test("ranks strong rares above weak ones", () => {
    expect(run(items.strongRingPlain, []).verdict).toBe("trade");
    expect(run(items.weakRing, []).verdict).toBe("skip");
    expect(run(items.rareBow, []).verdict).toBe("skip");
    expect(run(items.strongBody, []).verdict).toBe("check");
    expect(run(items.strongBow, []).score!).toBeGreaterThan(run(items.rareBow, []).score!);
  });

  test("matches rares to the builds that can use them", () => {
    const names = run(items.strongBow).builds.map((match) => match.build.ascendancy);
    expect(names).toContain("Deadeye");
    expect(names).not.toContain("Titan");
  });

  test("does not trust a price with almost no trades", () => {
    expect(run("Item Class: Omen\nRarity: Currency\nOmen of the Hunt\n--------\nStack Size: 1/10").verdict).toBe("check");
  });

  test("asks to identify first", () => {
    expect(run(items.unidentifiedRing).verdict).toBe("identify");
  });

  test("falls back to NeverSink tiers without prices", () => {
    expect(run(items.divines, [], null)).toMatchObject({ verdict: "trade", value: null });
    expect(run(items.mageblood, [], null).verdict).toBe("check");
  });

  test("never invents a price for a rare", () => {
    expect(run(items.strongRingPlain).value).toBeNull();
  });

  test("every unique in the build list exists", () => {
    const missing = BUILDS.flatMap((build) => build.uniques).filter((name) => !isUnique(name));
    expect(missing).toEqual([]);
  });
});
