import { describe, expect, test } from "bun:test";
import { addItems, type SavedItem, toEntry } from "@/lib/entries";
import { formatExalted, parseExalted, priceChange } from "@/lib/prices";
import * as items from "./items";

const rules = { tradeAt: 5, sellAnywayAt: 300 };
const saved = (raw: string, more: Partial<SavedItem> = {}): SavedItem => ({ id: "a", raw, ...more });

describe("the sell list", () => {
  test("follows the advice until the player decides", () => {
    // Without prices, NeverSink's tiers say that Divine Orbs are worth trading.
    expect(toEntry(saved(items.divines), [], null, rules)!.selling).toBe(true);
    expect(toEntry(saved(items.divines, { selling: false }), [], null, rules)!.selling).toBe(false);
    expect(toEntry(saved(items.normalHelmet), [], null, rules)!.selling).toBe(false);
    expect(toEntry(saved(items.normalHelmet, { selling: true }), [], null, rules)!.selling).toBe(true);
    expect(toEntry(saved(items.divines, { soldAt: 1 }), [], null, rules)!.selling).toBe(false);
  });

  test("copying an item again keeps its price, and a sold one counts as new", () => {
    const old = [saved("x"), saved("y", { id: "b", price: 7, hidden: true }), saved("z", { id: "c", soldAt: 1 })];
    const next = addItems(old, ["y", "z"]);
    expect(next.map(({ raw }) => raw)).toEqual(["y", "z", "x", "z"]);
    expect(next[0]).toMatchObject({ id: "b", price: 7, hidden: false });
    expect(next[1].id).not.toBe("c");
    expect(next[1].soldAt).toBeUndefined();
  });
});

describe("prices", () => {
  test("reads typed prices", () => {
    expect(parseExalted("12")).toBe(12);
    expect(parseExalted(" 1,5 Div ", 300)).toBe(450);
    expect(parseExalted("3ex", 300)).toBe(3);
    expect(parseExalted("1,234 div", 300)).toBe(370_200);
    expect(parseExalted("2 div")).toBeNull();
    expect(parseExalted("lots")).toBeNull();
    expect(parseExalted(formatExalted(450, 300), 300)).toBe(450);
  });

  test("compares expensive items in divines and ignores noise", () => {
    expect(priceChange({ exalted: 10, rate: 300 }, { exalted: 12, rate: 300 })).toBeCloseTo(0.2);
    expect(priceChange({ exalted: 10, rate: 300 }, { exalted: 10.2, rate: 300 })).toBeNull();
    // Still 2 divines, only the exchange rate moved.
    expect(priceChange({ exalted: 600, rate: 300 }, { exalted: 800, rate: 400 })).toBeNull();
    expect(priceChange({ exalted: 600, rate: 300 }, { exalted: 400, rate: 400 })).toBeCloseTo(-0.5);
  });
});
