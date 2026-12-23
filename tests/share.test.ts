import { expect, test } from "bun:test";
import { type SavedItem, toEntry } from "@/lib/entries";
import { applyChanges, shareItems } from "@/lib/share";
import * as items from "./items";

const saved: SavedItem[] = [{ id: "a", raw: items.divines, copiedAt: 0 }, { id: "b", raw: items.strongRingPlain }];
const prices = new Map([["a", 900], ["b", null]]);
const apply = (...changes: Parameters<typeof applyChanges>[1]) => applyChanges(saved, changes, prices, 50);

test("shares items with their advice", () => {
  const entries = saved.map((item) => toEntry(item, [], null, { tradeAt: 5, sellAnywayAt: 300 })!);
  const shared = JSON.parse(JSON.stringify(shareItems(entries, null)));
  expect(shared.items[0]).toMatchObject({ id: "a", name: "Divine Orb", stackSize: 3, advice: "trade", onSellList: true, soldAt: null });
  expect(shared.items[1].modifiers).toContain("+148 to maximum Life");
});

test("applies prices and sales", () => {
  expect(apply({ id: "b", priceExalted: 20, selling: true })[1]).toMatchObject({ price: 20, selling: true });
  expect(apply({ id: "b", priceExalted: 20 }, { id: "b", priceExalted: 0 })[1].price).toBeUndefined();
  expect(apply({ id: "a", sold: true })[0]).toMatchObject({ soldAt: 50, soldFor: 900 });
  expect(apply({ id: "a", sold: true, soldForExalted: 700 })[0].soldFor).toBe(700);
  expect(apply({ id: "a", sold: true }, { id: "a", sold: false })[0]).toMatchObject({ selling: true, soldAt: undefined });
  expect(apply({ id: "gone", sold: true })).toEqual(saved);
});
