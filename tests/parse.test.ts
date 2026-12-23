import { describe, expect, test } from "bun:test";
import { parseItem, splitItems } from "@/lib/item/parse";
import { readStats } from "@/lib/item/stats";
import * as items from "./items";

const parse = (text: string) => parseItem(text)!;

describe("parseItem", () => {
  test("rejects text that is not an item", () => {
    expect(parseItem("hello")).toBeNull();
    expect(parseItem("")).toBeNull();
  });

  test("reads names, bases and item levels", () => {
    expect(parse(items.rareBow)).toMatchObject({ name: "Oblivion Strike", baseType: "Rider Bow", itemLevel: 80, rarity: "Rare" });
    expect(parse(items.normalHelmet)).toMatchObject({ name: "Divine Crown", baseType: "Divine Crown", quality: 9 });
    expect(parse(items.mageblood)).toMatchObject({ name: "Mageblood", baseType: "Utility Belt", rarity: "Unique" });
  });

  test("finds the base inside a magic name", () => {
    expect(parse(items.magicMaul).baseType).toBe("Temple Maul");
  });

  test("adds up weapon damage per second", () => {
    expect(parse(items.strongBow).dps!.total).toBeCloseTo(((381 + 705) / 2) * 1.15);
    const mixed = parse(items.rareBow).dps!;
    expect(mixed.elemental).toBeCloseTo((31.5 + 11 + 43.5) * 1.2);
  });

  test("strips roll ranges and keeps tiers", () => {
    const mod = parse(items.weakRing).mods.find((m) => m.text.includes("Evasion"))!;
    expect(mod).toMatchObject({ text: "+143 to Evasion Rating", template: "# to Evasion Rating", tier: 3, source: "prefix" });
  });

  test("marks runes so they do not count", () => {
    const runes = parse(items.strongBody).mods.filter((mod) => mod.source === "rune");
    expect(runes.map((mod) => mod.text)).toEqual(["54% increased Armour, Evasion and Energy Shield"]);
  });

  test("sees unidentified items, stacks and corruption", () => {
    expect(parse(items.unidentifiedRing)).toMatchObject({ identified: false, mods: [] });
    expect(parse(items.divines).stackSize).toBe(3);
    expect(parse(items.strongRingPlain).corrupted).toBe(true);
  });

  test("reads items copied without modifier details, with Windows line endings", () => {
    const item = parse(items.strongRingPlain.replaceAll("\n", "\r\n"));
    expect(readStats(item.mods).map((roll) => roll.key)).toEqual(["allRes", "life", "flatElemental", "fireRes", "lightningRes", "chaosRes"]);
  });

  test("finds the name after the cannot-use notice", () => {
    const text = items.rareBow.replace("Rarity: Rare\n", "Rarity: Rare\nYou cannot use this item. Its stats will be ignored\n--------\n");
    expect(parse(text)).toMatchObject({ name: "Oblivion Strike", baseType: "Rider Bow" });
  });

  test("splits several items", () => {
    expect(splitItems(`${items.rareBow}\r\n${items.divines}\nItem Class: x`)).toHaveLength(3);
  });
});
