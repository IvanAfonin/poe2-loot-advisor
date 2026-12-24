import { describe, expect, test } from "bun:test";
import { addItems, type SavedItem, sellNow, sessionTotals, toEntry } from "@/lib/entries";
import { formatExalted, parseExalted, type Price, PriceBook, priceChange } from "@/lib/prices";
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

  test("copying a stack again updates its size instead of adding a second one", () => {
    const six = items.divines.replace("Stack Size: 3/", "Stack Size: 6/");
    const old = [saved(items.divines, { price: 900, first: { exalted: 903, rate: 301 } }), saved(items.normalHelmet, { id: "b" })];
    const next = addItems(old, [six]);
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ id: "a", raw: six, price: 1800, first: { exalted: 1806, rate: 301 } });
    expect(addItems([saved(items.divines, { soldAt: 1 })], [six])).toHaveLength(2);
  });

  test("a repeat copy counts once in the session", () => {
    const list = addItems(addItems([], [items.divines]), [items.divines]);
    const entries = list.map((item) => toEntry(item, [], null, rules)!);
    expect(sessionTotals(entries, 0).items).toBe(1);
  });
});

describe("the live screen", () => {
  const book = new PriceBook({
    league: "Test", fetchedAt: 0, exaltedPerDivine: 300, chaosPerDivine: 26, missing: [],
    prices: [{ name: "Divine Orb", divine: 1, category: "Currency", unique: false, baseType: null, variant: null, corrupted: false, listings: null }],
  });
  const entry = (more: Partial<SavedItem>) => toEntry(saved(items.divines, more), [], book, rules)!;

  test("suggests selling what moved most", () => {
    const up = entry({ id: "up", first: { exalted: 600, rate: 300 } });
    const down = entry({ id: "down", first: { exalted: 990, rate: 300 } });
    expect(sellNow([down, up], 300)).toMatchObject({ entry: { id: "up" }, change: 0.5 });
    expect(sellNow([down], 300)?.change).toBeLessThan(0);
    expect(sellNow([entry({ first: { exalted: 900, rate: 300 } })], 300)).toBeNull();
    expect(sellNow([], undefined)).toBeNull();
  });

  test("counts only what happened in this session", () => {
    const list = [entry({ copiedAt: 5 }), entry({ copiedAt: 20 }), entry({ copiedAt: 5, soldAt: 30, soldFor: 40 })];
    expect(sessionTotals(list, 10)).toEqual({ found: 900, items: 1, sold: 40 });
  });
});

describe("weekly changes", () => {
  const price = (name: string, divine: number, change: number, traded = 1000): Price => ({
    name, divine, trend: [0, change], traded, category: "Currency", unique: false, baseType: null, variant: null, corrupted: false, listings: null,
  });
  const book = new PriceBook({
    league: "Test", fetchedAt: 0, exaltedPerDivine: 300, chaosPerDivine: 26, missing: [],
    prices: [price("Divine Orb", 1, -19), price("Exalted Orb", 0.0033, -20), price("Chaos Orb", 0.04, 20), price("Mirror of Kalandra", 2000, 100), price("Rare Thing", 5, 900, 3)],
  });
  const change = (name: string) => book.change(book.listing(name)!);

  test("use the currency that the price is shown in", () => {
    expect(change("Divine Orb")).toBeCloseTo(25);
    expect(change("Chaos Orb")).toBeCloseTo(50);
    expect(change("Mirror of Kalandra")).toBe(100);
  });

  test("line up days when some are missing", () => {
    expect(book.trend({ ...book.listing("Chaos Orb")!, trend: [20] })).toHaveLength(1);
    expect(book.trend({ ...book.listing("Chaos Orb")!, trend: [] })).toEqual([]);
  });

  test("the most valuable drops leave out what nobody buys", () => {
    expect(book.mostValuable(false, 2).map(({ name }) => name)).toEqual(["Mirror of Kalandra", "Divine Orb"]);
  });

  test("leave out items that hardly trade", () => {
    expect(book.movers(2).map(({ name }) => name)).toEqual(["Mirror of Kalandra", "Chaos Orb"]);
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
